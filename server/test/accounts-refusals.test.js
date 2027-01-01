"use strict";
/* Hosted accounts: one case per refusal code of src/accounts.js (clean code audit A7 step 6), each asserting the status
 * and the code the client reads, against a local server with a fake mailer (test/accounts-helpers.js).
 *   PAR-01 sign-up: signup_closed, bad_email, weak_passphrase; verify: link_expired, bad_passphrase, exists
 *   PAR-02 sign-in: bad_login; ten wrong passphrases for one address → locked; the per-address limit → throttled
 *   PAR-03 reset: bad_email, link_expired (a made-up link and a used one), weak_passphrase
 *   PAR-04 signed in: signed_out without a session; the passphrase change refuses a wrong current passphrase
 *          (bad_passphrase), a weak new one (weak_passphrase) and, after ten wrong tries, answers locked; deletion:
 *          deleting (a new device while it waits), not_deleting (cancel without one); setPlan refuses bad_plan
 *   PAR-05 mail links: public_url_required on a host that is neither loopback nor configured
 *   PAR-06 an account holds at most ten passkeys: the eleventh is refused with passkeys_max
 *   PAR-07 every code accounts.js and account-routes.js throw is asserted by some server test (as WAR-15 does for webauthn.js)
 * Other suites cover the rest: csrf (PA-xx), https_required (L-admin), passkey codes (PA-18, m-webauthn), devices_max,
 * account_changed, passkeys_unconfigured (w4-auth), owns_orgs (p-accounts-tenant), passkeys_origin (cross-origin). */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { startSaas, tokenIn, newDevice, PASS } = require("./accounts-helpers");
const { softKey } = require("./webauthn-soft");

const refused = (r, status, code) => { assert.equal(r.status, status, r.text); assert.equal(r.json && r.json.code, code, r.text); };
const WEAK = "short";

test("PAR-01 sign-up and verify refusals", async () => {
  const closed = await startSaas({ TRELLIS_SYNC_SAAS_SIGNUP: "0" });
  try { refused(await closed.client().call("POST", "/account/api/signup", { email: "a@example.org", passphrase: PASS }), 403, "signup_closed"); } finally { await closed.close(); }
  const h = await startSaas();
  try {
    const c = h.client();
    refused(await c.call("POST", "/account/api/signup", { email: "not an address", passphrase: PASS }), 400, "bad_email");
    refused(await c.call("POST", "/account/api/signup", { email: "b@example.org", passphrase: WEAK }), 400, "weak_passphrase");
    refused(await c.call("POST", "/account/api/verify", { token: "made-up-token", passphrase: PASS }), 410, "link_expired");
    // two sign-ups for one address: the first link verified, the second finds the account
    const c1 = h.client(), c2 = h.client();
    assert.equal((await c1.call("POST", "/account/api/signup", { email: "twice@example.org", passphrase: PASS })).status, 202);
    const m1 = await h.waitMail({ to: "twice@example.org", kind: "account-verify" });
    assert.equal((await c2.call("POST", "/account/api/signup", { email: "twice@example.org", passphrase: PASS })).status, 202);
    const m2 = await h.waitMail({ to: "twice@example.org", kind: "account-verify" });
    refused(await c1.call("POST", "/account/api/verify", { token: tokenIn(m1.text, "verify"), passphrase: PASS + " wrong" }), 401, "bad_passphrase");
    assert.equal((await c1.call("POST", "/account/api/verify", { token: tokenIn(m1.text, "verify"), passphrase: PASS })).status, 201);
    refused(await c2.call("POST", "/account/api/verify", { token: tokenIn(m2.text, "verify"), passphrase: PASS }), 409, "exists");
  } finally { await h.close(); }
});

test("PAR-02 sign-in refusals: bad_login, locked per address, throttled per client", async () => {
  const h = await startSaas();
  try {
    await h.signup("ann@example.org");
    const c = h.client();
    refused(await c.call("POST", "/account/api/signin", { email: "ann@example.org", passphrase: PASS + " wrong" }), 401, "bad_login");
    for (let i = 1; i < 10; i++) await c.call("POST", "/account/api/signin", { email: "ann@example.org", passphrase: PASS + " wrong" });
    const r = await c.call("POST", "/account/api/signin", { email: "ann@example.org", passphrase: PASS });
    refused(r, 429, "locked");
    assert.ok(Number(r.headers.get("retry-after")) >= 1);
  } finally { await h.close(); }
  const t = await startSaas({ TRELLIS_SYNC_SAAS_SIGNIN_MAX: "2" });
  try {
    const c = t.client();
    for (const e of ["x1@example.org", "x2@example.org"]) await c.call("POST", "/account/api/signin", { email: e, passphrase: PASS });
    refused(await c.call("POST", "/account/api/signin", { email: "x3@example.org", passphrase: PASS }), 429, "throttled");
  } finally { await t.close(); }
});

test("PAR-03 reset refusals: bad_email, link_expired, weak_passphrase", async () => {
  const h = await startSaas();
  try {
    await h.signup("rae@example.org");
    const c = h.client();
    refused(await c.call("POST", "/account/api/reset-request", { email: "nope" }), 400, "bad_email");
    refused(await c.call("POST", "/account/api/reset", { token: "made-up-token", passphrase: PASS + " new" }), 410, "link_expired");
    assert.equal((await c.call("POST", "/account/api/reset-request", { email: "rae@example.org" })).status, 202);
    const token = tokenIn((await h.waitMail({ to: "rae@example.org", kind: "account-reset" })).text, "reset");
    refused(await c.call("POST", "/account/api/reset", { token, passphrase: WEAK }), 400, "weak_passphrase");
    assert.equal((await c.call("POST", "/account/api/reset", { token, passphrase: PASS + " new" })).status, 200);
    refused(await c.call("POST", "/account/api/reset", { token, passphrase: PASS + " again" }), 410, "link_expired");
  } finally { await h.close(); }
});

test("PAR-04 signed-in refusals: signed_out, step-up, deletion, plans", async () => {
  const h = await startSaas();
  try {
    refused(await h.client().call("GET", "/account/api/me"), 401, "signed_out");
    const c = await h.signup("sam@example.org");
    refused(await c.call("POST", "/account/api/passphrase", { current: PASS, passphrase: WEAK }), 400, "weak_passphrase");
    refused(await c.call("POST", "/account/api/passphrase", { current: "wrong " + PASS, passphrase: PASS + " new" }), 401, "bad_passphrase");
    refused(await c.call("POST", "/account/api/delete/cancel", {}), 409, "not_deleting");
    assert.equal((await c.call("POST", "/account/api/delete", { passphrase: PASS })).status, 202);
    refused(await c.call("POST", "/account/api/devices", Object.assign({ name: "Laptop", platform: "test" }, newDevice())), 409, "deleting");
    await assert.rejects(h.app.accounts.setPlan({ kind: "account", ns: c.ns }, "Bad Plan!", { by: "test" }), e => e.status === 400 && e.extra && e.extra.code === "bad_plan");
    // ten wrong current passphrases: the eleventh try is refused even with the right one
    const d = await h.signup("dee@example.org");
    for (let i = 1; i < 10; i++) await d.call("POST", "/account/api/passphrase", { current: "wrong " + PASS, passphrase: PASS + " new" });
    refused(await d.call("POST", "/account/api/passphrase", { current: "wrong " + PASS, passphrase: PASS + " new" }), 401, "bad_passphrase");
    refused(await d.call("POST", "/account/api/passphrase", { current: PASS, passphrase: PASS + " new" }), 429, "locked");
  } finally { await h.close(); }
});

test("PAR-05 a mail link needs a known address: public_url_required off loopback without a public URL", async () => {
  const h = await startSaas({ TRELLIS_SYNC_SAAS_ALLOW_HTTP: "1" });
  try {
    const port = new URL(h.base).port; const body = JSON.stringify({ email: "far@example.org", passphrase: PASS });
    const r = await new Promise((resolve, reject) => {
      const q = http.request({ host: "127.0.0.1", port, method: "POST", path: "/account/api/signup", headers: { Host: "sync.example.org", "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } }, res => {
        let t = ""; res.on("data", c => { t += c; }); res.on("end", () => { let json = null; try { json = JSON.parse(t); } catch { json = null; } resolve({ status: res.statusCode, json, text: t }); });
      });
      q.on("error", reject); q.end(body);
    });
    refused(r, 503, "public_url_required");
  } finally { await h.close(); }
});

test("PAR-06 at most ten passkeys: passkeys_max", async () => {
  const h = await startSaas();
  try {
    const c = await h.signup("keys@example.org");
    for (let i = 0; i < 10; i++) {
      const o = await c.call("POST", "/account/api/passkeys/options", { passphrase: PASS });
      assert.equal(o.status, 200, o.text);
      const add = await c.call("POST", "/account/api/passkeys", { name: "Key " + i, credential: softKey().create(o.json.publicKey, h.base) });
      assert.equal(add.status, 201, add.text);
    }
    refused(await c.call("POST", "/account/api/passkeys/options", { passphrase: PASS }), 409, "passkeys_max");
  } finally { await h.close(); }
});

test("PAR-07 every refusal code of accounts.js is asserted by a server test", () => {
  const src = ["accounts.js", "account-routes.js"].map(f => fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8")).join("\n");
  const codes = new Set([...src.matchAll(/\bcode: "([a-z_]+)"/g)].map(m => m[1]));
  for (const m of src.matchAll(/tooMany\([^)]*"([a-z_]+)"\)/g)) codes.add(m[1]);
  // passkey_<webauthn code> is built from webauthn.js's codes (WAR-15 covers each); node_down is a cluster peer that
  // does not answer, covered by the cluster suites through the HTTP status
  const elsewhere = new Set(["passkey_", "node_down"]);
  const tests = fs.readdirSync(__dirname).filter(f => f.endsWith(".js")).map(f => fs.readFileSync(path.join(__dirname, f), "utf8")).join("\n");
  const missing = [...codes].filter(c => !elsewhere.has(c) && !tests.includes(`"${c}"`));
  assert.ok(codes.size >= 20, "found the codes: " + [...codes].join(", "));
  assert.deepEqual(missing, [], "add a test that asserts these codes: " + missing.join(", "));
});
