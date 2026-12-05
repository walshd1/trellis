"use strict";
/* Abuse reports on published pages (package p-edge; src/edge-reports.js, src/publish.js lookup / adminUnpublish).
   AR-01  off by default: no "Report abuse" link, /p/<slug>/report answers 404, /admin/api/abuse/reports 404
   AR-02  on: the page links to its report form; the form is plain HTML (no script, form-action 'self', noindex, no-store)
   AR-03  a report is stored for the operator (form and JSON), validated, honeypot ignored; unknown pages 404
   AR-04  rate limits: the abuse controls' "report" window (or 5 an hour per address without them); per-item cap
   AR-05  the admin API: unauthenticated or a library token → 401; list, dismiss, unpublish (the link then 404s); audited;
          report text comes back as JSON data only
   Run: cd server && node --test test/p-abuse-reports.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { start, get } = require("./p-edge-helpers");

const publish = async (h, title = "Plan") => { const r = await h.api("POST", "/v1/publish", { body: { kind: "page", ref: "p1", title, doc: { md: "# Hello\n\nBody" } } }); assert.equal(r.status, 201, r.text); return r.json; };
const form = (h, p, f, headers = {}) => get(h, p, { method: "POST", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, headers), body: new URLSearchParams(f).toString() });

test("AR-01 off by default", async () => {
  const h = await start();
  try {
    const it = await publish(h);
    const page = await get(h, it.path);
    assert.equal(page.status, 200); assert.ok(!page.text.includes("Report abuse"));
    assert.equal((await get(h, it.path + "/report")).status, 404);
    assert.equal((await form(h, it.path + "/report", { reason: "spam" })).status, 404);
  } finally { await h.close(); }
});

test("AR-02 the page links to a plain report form", async () => {
  const h = await start({ TRELLIS_SYNC_ABUSE_REPORTS: "1" });
  try {
    const it = await publish(h, "Team <plan>");
    const page = await get(h, it.path);
    assert.ok(page.text.includes(`<a href="${it.path}/report" rel="nofollow">Report abuse</a></footer>`));
    const f = await get(h, it.path + "/report");
    assert.equal(f.status, 200);
    const csp = f.headers.get("content-security-policy");
    assert.match(csp, /form-action 'self'/); assert.match(csp, /default-src 'none'/); assert.doesNotMatch(csp, /script-src/);
    assert.equal(f.headers.get("cache-control"), "no-store"); assert.match(f.headers.get("x-robots-tag"), /noindex/);
    assert.ok(!/<script/i.test(f.text)); assert.match(f.text, /Team &lt;plan&gt;/); assert.match(f.text, /<select id="r" name="reason" required>/); assert.match(f.text, /<label for="d">/);
  } finally { await h.close(); }
});

test("AR-03 reports are stored and validated", async () => {
  const h = await start({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_LIMITS: "report:100/100/3600" });
  try {
    const it = await publish(h);
    const ok = await form(h, it.path + "/report", { reason: "phishing", details: "Asks for bank logins <b>now</b>", contact: "me@example.org" });
    assert.equal(ok.status, 200); assert.match(ok.text, /Your report was sent/);
    const j = await get(h, it.path + "/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "spam" }) });
    assert.equal(j.status, 201);
    assert.equal((await form(h, it.path + "/report", { reason: "boring" })).status, 400);
    assert.equal((await form(h, it.path + "/report", { reason: "spam", contact: "nope" })).status, 400);
    assert.equal((await get(h, it.path + "/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "x" }) })).status, 400);
    assert.equal((await get(h, it.path + "/report", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "reason=spam" })).status, 415);
    assert.equal((await form(h, it.path + "/report", { reason: "spam", details: "x".repeat(9000) })).status, 413);
    assert.equal((await form(h, it.path + "/report", { reason: "spam", website: "http://bot" })).status, 200, "honeypot: pretends");
    assert.equal((await get(h, "/p/" + "A".repeat(32) + "/report")).status, 404, "unknown link");
    const list = h.app.edge.reports.list();
    assert.equal(list.length, 2);
    assert.equal(list[0].reason, "phishing"); assert.equal(list[0].details, "Asks for bank logins <b>now</b>"); assert.equal(list[0].contact, "me@example.org");
    assert.equal(list[0].path, it.path); assert.match(list[0].ip, /\/24$|local|null/);
    assert.equal(h.audit().filter(e => e.event === "abuse.report-create").length, 2);
  } finally { await h.close(); }
});

test("AR-04 rate limits and the per-item cap", async () => {
  const h = await start({ TRELLIS_SYNC_ABUSE_REPORTS: "1" });
  try {
    const it = await publish(h);
    for (let i = 0; i < 5; i++) assert.equal((await form(h, it.path + "/report", { reason: "spam" })).status, 200);
    const r = await form(h, it.path + "/report", { reason: "spam" });
    assert.equal(r.status, 429); assert.ok(Number(r.headers.get("retry-after")) > 0);
  } finally { await h.close(); }
  const h2 = await start({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_LIMITS: "report:30/100/3600", TRELLIS_SYNC_ABUSE_POW: "always", TRELLIS_SYNC_ABUSE_POW_KINDS: "report" });
  try {
    const it = await publish(h2);
    for (let i = 0; i < 25; i++) assert.equal((await form(h2, it.path + "/report", { reason: "spam" })).status, 200, "a plain form is never asked for proof of work");
    assert.equal(h2.app.edge.reports.list().length, 20, "at most 20 open reports per page");
    const j = await get(h2, it.path + "/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.notEqual(j.status, 429);
    for (let i = 0; i < 6; i++) await form(h2, it.path + "/report", { reason: "spam" });
    const over = await get(h2, it.path + "/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "spam" }) });
    assert.equal(over.status, 429); assert.equal(JSON.parse(over.text).code, "rate_ip");
  } finally { await h2.close(); }
});

test("AR-05 the admin API", async () => {
  const h = await start({ TRELLIS_SYNC_ABUSE_REPORTS: "1" });
  try {
    const it = await publish(h); const other = await publish(h, "Other");
    await form(h, it.path + "/report", { reason: "malware", details: "<script>alert(1)</script>" });
    await form(h, it.path + "/report", { reason: "spam" });
    await form(h, other.path + "/report", { reason: "other" });
    assert.equal((await h.adm("GET", "abuse/reports")).status, 401);
    assert.equal((await h.api("GET", "/admin/api/abuse/reports")).status, 401, "a library token");
    assert.equal((await h.adm("POST", "abuse/reports/xxxxxxxxxxxx", { body: { action: "dismiss" } })).status, 401);
    const s = await h.enrol();
    const l = await h.adm("GET", "abuse/reports?status=open", { session: s });
    assert.equal(l.status, 200); assert.match(l.headers.get("content-type"), /^application\/json/);
    assert.equal(l.json.reports.length, 3);
    const mal = l.json.reports.find(r => r.reason === "malware");
    assert.equal(mal.details, "<script>alert(1)</script>", "kept as data; the admin page shows it as text");
    assert.equal((await h.adm("POST", "abuse/reports/" + mal.id, { body: { action: "explode" }, session: s })).status, 400);
    assert.equal((await h.adm("POST", "abuse/reports/nonexistent00", { body: { action: "dismiss" }, session: s })).status, 404);
    const oth = l.json.reports.find(r => r.reason === "other");
    const d = await h.adm("POST", "abuse/reports/" + oth.id, { body: { action: "dismiss" }, session: s });
    assert.equal(d.status, 200); assert.equal(d.json.report.status, "dismissed"); assert.equal(d.json.removed, false);
    assert.equal((await get(h, other.path)).status, 200, "dismiss leaves the page");
    const u = await h.adm("POST", "abuse/reports/" + mal.id, { body: { action: "unpublish" }, session: s });
    assert.equal(u.status, 200); assert.equal(u.json.removed, true);
    assert.equal((await get(h, it.path)).status, 404, "the link is gone");
    assert.equal((await h.api("GET", "/v1/publish")).json.items.length, 1);
    const all = (await h.adm("GET", "abuse/reports", { session: s })).json.reports;
    assert.deepEqual(all.map(r => r.status).sort(), ["dismissed", "unpublished", "unpublished"], "every open report of the page closes with it");
    assert.equal((await h.adm("GET", "abuse/reports?status=open", { session: s })).json.reports.length, 0);
    const ev = h.audit().map(e => e.event);
    assert.ok(ev.includes("abuse.report-dismiss") && ev.includes("abuse.report-unpublish"));
  } finally { await h.close(); }
});
