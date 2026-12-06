"use strict";
/* Hosted accounts behind the hosted-service abuse controls (src/accounts.js and src/account-orgs.js calling
 * app.edge.abuse, src/edge-abuse.js; TRELLIS_SYNC_SAAS=1 with TRELLIS_SYNC_ABUSE=1). Local fake mailer only.
 *   PAB-01 sign-up refuses disposable and denied e-mail domains (403) and sends no mail
 *   PAB-02 sign-up and reset requests over the per-address limit get 429 with Retry-After
 *   PAB-03 failed sign-ins are reported: after three the address waits (429 backoff); a success clears it
 *   PAB-04 proof of work: 401 with a challenge, then accepted with the solved X-Trellis-Pow header (as the app does)
 *   PAB-05 organisation invites count against the invite limit
 *   PAB-06 with TRELLIS_SYNC_ABUSE off nothing changes (the accounts' own limits only)
 * Run: cd server && node --test test/p-accounts-abuse.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startSaas, PASS } = require("./p-accounts-helpers");

const ON = { TRELLIS_SYNC_ABUSE: "1" };
/** The first counter whose SHA-256("<challenge>:<n>") has `bits` leading zero bits (what app/js/security/pow-solve.js does). */
function solve(ch, bits) {
  for (let i = 0; ; i++) {
    const h = crypto.createHash("sha256").update(ch + ":" + i).digest();
    let z = 0; for (const x of h) { if (x === 0) { z += 8; continue; } z += Math.clz32(x) - 24; break; }
    if (z >= bits) return ch + ":" + i;
  }
}

test("PAB-01 disposable and denied domains are refused at sign-up", async () => {
  const h = await startSaas(Object.assign({ TRELLIS_SYNC_ABUSE_EMAIL_DENY: "blocked.example" }, ON));
  try {
    const c = h.client();
    const d = await c.call("POST", "/account/api/signup", { email: "x@mailinator.com", passphrase: PASS });
    assert.equal(d.status, 403, d.text); assert.equal(d.json.code, "disposable_email");
    const b = await c.call("POST", "/account/api/signup", { email: "y@sub.blocked.example", passphrase: PASS });
    assert.equal(b.status, 403); assert.equal(b.json.code, "email_domain_denied");
    assert.equal(h.mails.length, 0, "no mail sent");
    assert.equal((await c.call("POST", "/account/api/signup", { email: "ok@example.org", passphrase: PASS })).status, 202);
  } finally { await h.close(); }
});

test("PAB-02 sign-up and reset limits per address", async () => {
  const h = await startSaas(Object.assign({ TRELLIS_SYNC_ABUSE_LIMITS: "signup:2/10/3600,reset:1/10/3600" }, ON));
  try {
    const c = h.client();
    for (const e of ["a@example.org", "b@example.org"]) assert.equal((await c.call("POST", "/account/api/signup", { email: e, passphrase: PASS })).status, 202);
    const r = await c.call("POST", "/account/api/signup", { email: "c@example.org", passphrase: PASS });
    assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "rate_ip"); assert.ok(Number(r.headers.get("retry-after")) > 0);
    assert.equal((await c.call("POST", "/account/api/reset-request", { email: "a@example.org" })).status, 202);
    const r2 = await c.call("POST", "/account/api/reset-request", { email: "a@example.org" });
    assert.equal(r2.status, 429); assert.equal(r2.json.code, "rate_ip");
  } finally { await h.close(); }
});

test("PAB-03 failed sign-ins are reported and back off; success clears", async () => {
  const h = await startSaas(ON);
  try {
    await h.signup("olive@example.org");
    const c = h.client();
    for (let i = 0; i < 3; i++) assert.equal((await c.call("POST", "/account/api/signin", { email: "olive@example.org", passphrase: "wrong passphrase " + i })).status, 401);
    const w = await c.call("POST", "/account/api/signin", { email: "olive@example.org", passphrase: PASS });
    assert.equal(w.status, 429, w.text); assert.equal(w.json.code, "backoff"); assert.ok(Number(w.headers.get("retry-after")) >= 1);
    // another address is not held back
    await h.signup("pat@example.org");
    assert.equal((await h.client().call("POST", "/account/api/signin", { email: "pat@example.org", passphrase: PASS })).status, 200);
    assert.equal(h.app.edge.abuse.check("signin", { ip: "203.0.113.9", email: "pat@example.org" }).action, "allow", "a success leaves no back-off");
  } finally { await h.close(); }
});

test("PAB-04 proof of work on sign-up", async () => {
  const h = await startSaas(Object.assign({ TRELLIS_SYNC_ABUSE_POW: "always", TRELLIS_SYNC_ABUSE_POW_BITS: "8" }, ON));
  try {
    const c = h.client();
    const body = { email: "pow@example.org", passphrase: PASS };
    const r = await c.call("POST", "/account/api/signup", body);
    assert.equal(r.status, 401, r.text); assert.equal(r.json.code, "pow_required"); assert.ok(r.json.challenge && r.json.challenge.challenge);
    assert.equal(h.mails.length, 0);
    const bad = await c.call("POST", "/account/api/signup", body, { headers: { "X-Trellis-Pow": r.json.challenge.challenge + ":x" } });
    assert.equal(bad.status, 401); assert.equal(bad.json.code, "pow_invalid");
    const ok = await c.call("POST", "/account/api/signup", body, { headers: { "X-Trellis-Pow": solve(bad.json.challenge.challenge, bad.json.challenge.bits) } });
    assert.equal(ok.status, 202, ok.text);
    await h.waitMail({ to: "pow@example.org", kind: "account-verify" });
  } finally { await h.close(); }
});

test("PAB-05 organisation invites count against the invite limit", async () => {
  const h = await startSaas(Object.assign({ TRELLIS_SYNC_ABUSE_LIMITS: "invite:1/10/86400" }, ON));
  try {
    const A = await h.signup("owner@example.org");
    const org = (await A.call("POST", "/account/api/orgs", { name: "Acme" })).json;
    assert.equal((await A.call("POST", `/account/api/orgs/${org.id}/invites`, { email: "b@example.org" })).status, 201);
    const r = await A.call("POST", `/account/api/orgs/${org.id}/invites`, { email: "c@example.org" });
    assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "rate_ip");
    const d = await A.call("POST", `/account/api/orgs/${org.id}/invites`, { email: "d@yopmail.com" });
    assert.equal(d.status, 403, "disposable invitees refused before the rate limit"); assert.equal(d.json.code, "disposable_email");
  } finally { await h.close(); }
});

test("PAB-06 abuse controls off: accounts behave as before", async () => {
  const h = await startSaas({});
  try {
    assert.equal((await h.client().call("POST", "/account/api/signup", { email: "z@mailinator.com", passphrase: PASS })).status, 202);
  } finally { await h.close(); }
});
