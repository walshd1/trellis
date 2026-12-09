"use strict";
/* The admin page's hosted-service consoles (src/admin-page.js tabs Accounts, Billing, Abuse, Status; src/admin.js GET
 * /admin/api/features). The browser side runs in app/test/p-admin-console.smoke.js (Playwright); this checks the API the
 * tabs rely on. Local fakes only.
 *   PAC-01 features: a full admin session only; all off on a plain server; on with hosted accounts, billing, abuse controls,
 *          reports and the status page
 *   PAC-02 the page keeps its strict CSP (no inline script or style) and ships the new tabs as same-origin script
 *   PAC-03 the flows the tabs drive: account search data, deletion schedule / cancel, comp, ban add / lift, report list,
 *          incident post / update / resolve, each audited */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { start } = require("./p-edge-helpers");
const { startBilling } = require("./p-billing-helpers");

test("PAC-01 /admin/api/features says which consoles the server has", async () => {
  const h = await start();
  try {
    assert.equal((await h.adm("GET", "features")).status, 401);
    const s = await h.enrol();
    const f = await h.adm("GET", "features", { session: s });
    assert.equal(f.status, 200, f.text);
    const { serverKey, ...rest } = f.json;
    assert.match(serverKey.fingerprint, /^[a-z2-7]{4}( [a-z2-7]{4}){5}$/);
    assert.equal(serverKey.proofPolicy, "enrolled");
    assert.deepEqual(rest, { accounts: false, billing: false, abuse: false, reports: false, status: false, statusPath: null, cluster: false });
  } finally { await h.close(); }
  const b = await startBilling({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_STATUS_PAGE: "1" });
  try {
    const s = await b.enrol();
    const f = await b.adm("GET", "features", { session: s });
    delete f.json.serverKey;
    assert.deepEqual(f.json, { accounts: true, billing: true, abuse: true, reports: true, status: true, statusPath: "/status", cluster: false });
  } finally { await b.close(); }
});

test("PAC-02 the page keeps its CSP and serves the consoles as same-origin script", async () => {
  const h = await start();
  try {
    const page = await fetch(h.base + "/admin");
    const csp = page.headers.get("content-security-policy");
    assert.match(csp, /script-src 'self'/); assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    assert.doesNotMatch(await page.text(), /<script>(?!<\/script>)/, "no inline script");
    const js = await (await fetch(h.base + "/admin/app.js")).text();
    for (const fn of ["accountsTab", "billingTab", "abuseTab", "statusTab"]) assert.ok(js.includes("async function " + fn), fn);
    assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/, "text nodes only");
  } finally { await h.close(); }
});

test("PAC-03 the flows the consoles drive", async () => {
  const h = await startBilling({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_STATUS_PAGE: "1" });
  try {
    const c = await h.signup("console@example.org");
    const s = await h.enrol();
    const list = await h.adm("GET", "accounts?limit=1000", { session: s });
    assert.equal(list.json.accounts[0].email, "console@example.org");
    const one = await h.adm("GET", "accounts/" + c.account.id, { session: s });
    assert.equal(one.json.plan, "free"); assert.equal(one.json.limits.maxDevices, 2);
    assert.equal((await h.adm("POST", "accounts/" + c.account.id + "/delete", { session: s, body: { confirm: true } })).status, 202);
    assert.ok((await h.adm("GET", "accounts/" + c.account.id, { session: s })).json.deletion);
    assert.equal((await h.adm("POST", "accounts/" + c.account.id + "/delete/cancel", { session: s, body: {} })).status, 200);
    assert.equal((await h.adm("POST", "billing/accounts/" + c.account.id + "/plan", { session: s, body: { plan: "pro", note: "console" } })).status, 200);
    assert.equal((await h.adm("GET", "accounts/" + c.account.id, { session: s })).json.plan, "pro");
    assert.equal((await h.adm("POST", "abuse/bans", { session: s, body: { key: "ip:192.0.2.77", minutes: 5, reason: "console" } })).status, 201);
    assert.equal((await h.adm("DELETE", "abuse/bans/" + encodeURIComponent("ip:192.0.2.77"), { session: s, body: {} })).status, 200);
    assert.deepEqual((await h.adm("GET", "abuse/reports?status=open", { session: s })).json.reports, []);
    const inc = await h.adm("POST", "status/incidents", { session: s, body: { kind: "incident", title: "<b>Slow sync</b>", impact: "minor", status: "investigating", message: "Looking", components: ["api"] } });
    assert.equal(inc.status, 201, inc.text);
    assert.equal((await h.adm("POST", "status/incidents/" + inc.json.id + "/updates", { session: s, body: { status: "resolved", message: "Fixed" } })).json.open, false);
    const page = await fetch(h.base + "/status"); const html = await page.text();
    assert.ok(html.includes("&lt;b&gt;Slow sync&lt;/b&gt;") && !html.includes("<b>Slow sync"), "escaped on the public page too");
    const ev = h.audit().map(e => e.event);
    for (const e of ["account.delete-requested", "account.delete-cancelled", "billing.comp", "abuse.ban", "abuse.unban", "status.incident-create", "status.incident-update"]) assert.ok(ev.includes(e), e);
  } finally { await h.close(); }
});
