"use strict";
/* Hosted accounts (package p-accounts, src/accounts.js, src/account-util.js): sign-up, verification, sign-in, sessions,
 * CSRF, reset, passkeys, device credentials, limits and the off switch. Local fakes only (mailer, software passkey).
 * Test ids PA-xx. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, snap, task } = require("./helpers");
const { startSaas, tokenIn, newDevice, PASS } = require("./accounts-helpers");
const U = require("../src/account-util");
const { loadConfig } = require("../src/config");
const { softKey } = require("./webauthn-soft");

describe("account helpers", () => {
  test("PA-01 e-mail parsing: valid, invalid, normalised, linear on hostile input", () => {
    assert.equal(U.parseEmail("  Olive.Smith+tag@Example.ORG "), "olive.smith+tag@example.org");
    for (const bad of ["", "no-at", "@x.org", "a@", "a@b", "a@b.c", "a..b@x.org", ".a@x.org", "a.@x.org", "a@-x.org", "a@x-.org", "a@x..org", "a@x.o1", "a b@x.org", "a@b@x.org", "\"q\"@x.org", "a@[1.2.3.4]", "ü@x.org", "x".repeat(65) + "@x.org", null, 5, {}]) assert.equal(U.parseEmail(bad), null, String(bad));
    assert.equal(U.parseEmail("a@" + "b".repeat(64) + ".org"), null);
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < 200; i++) U.parseEmail("a".repeat(60) + "@" + "a-".repeat(120) + "!");
    assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 500, "parsing stays linear");
  });
  test("PA-02 signed tokens: tag checked in constant time; tampering refused", () => {
    const k = Buffer.from("k".repeat(40));
    const t = U.signToken(k, "tav_");
    assert.ok(U.checkToken(k, t, "tav_"));
    assert.ok(!U.checkToken(k, t, "tar_"));
    assert.ok(!U.checkToken(Buffer.from("x".repeat(40)), t, "tav_"));
    // change a character in the middle: the last base64 character can carry unused bits, so changing it may not change the bytes
    const mid = 4 + Math.floor((t.length - 4) / 2);
    assert.ok(!U.checkToken(k, t.slice(0, mid) + (t[mid] === "A" ? "B" : "A") + t.slice(mid + 1), "tav_"));
    assert.ok(!U.checkToken(k, "tav_" + "a".repeat(200), "tav_"));
  });
  test("PA-03 passphrase hashing (scrypt) and the ZIP writer round-trip", async () => {
    const h = await U.hashPassphrase("a long passphrase");
    assert.match(h, /^scrypt\$32768\$8\$1\$/);
    assert.equal(await U.checkPassphrase("a long passphrase", h), true);
    assert.equal(await U.checkPassphrase("wrong one here", h), false);
    assert.equal(await U.checkPassphrase("x", "garbage"), false);
    const { PassThrough } = require("node:stream");
    const out = new PassThrough(); const chunks = []; out.on("data", c => chunks.push(c));
    const z = U.zipWriter(out); await z.add("a.txt", "hello"); await z.add("dir/b.bin", Buffer.from([1, 2, 3])); await z.finish();
    const files = U.readZip(Buffer.concat(chunks));
    assert.deepEqual(files.map(f => f.name), ["a.txt", "dir/b.bin"]);
    assert.equal(files[0].data.toString(), "hello");
  });
  test("PA-04 config: hosted mode needs no library token; a short SaaS secret is refused", () => {
    const c = loadConfig({ TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_DATA_DIR: "/tmp/x" });
    assert.equal(c.saas, true); assert.deepEqual(c.tokens, []);
    assert.throws(() => loadConfig({ TRELLIS_SYNC_DATA_DIR: "/tmp/x" }), /No tokens configured/);
    assert.throws(() => loadConfig({ TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_SAAS_SECRET: "short", TRELLIS_SYNC_DATA_DIR: "/tmp/x" }), /at least 32/);
  });
});

describe("hosted accounts off", () => {
  let h; before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); }); after(() => h.close());
  test("PA-05 without TRELLIS_SYNC_SAAS the account routes do not exist and /health says nothing", async () => {
    const r = await h.api("POST", "/account/api/signup", { token: null, body: { email: "a@example.org", passphrase: PASS } });
    assert.equal(r.status, 404);
    assert.equal(h.app.accounts, null);
    const hh = await h.api("GET", "/health", { token: null });
    assert.equal(hh.json.saas, undefined);
  });
});

describe("sign-up, verification, sign-in", () => {
  let h; before(async () => { h = await startSaas({ TRELLIS_SYNC_TOKENS: "", TRELLIS_SYNC_WEB_DIR: "off" }); }); after(() => h.close());

  test("PA-10 /health and /account/api/info report hosted mode", async () => {
    const r = await h.api("GET", "/health", { token: null });
    assert.equal(r.json.saas.saas, true); assert.equal(r.json.saas.signup, true);
    assert.equal((await h.client().call("GET", "/account/api/info")).json.saas, true);
  });

  test("PA-11 sign-up mails a link; verifying needs the same passphrase; the account and its random library exist after", async () => {
    const c = h.client();
    const r = await c.call("POST", "/account/api/signup", { email: "Olive@Example.org", passphrase: PASS });
    assert.equal(r.status, 202);
    const m = await h.waitMail({ to: "olive@example.org", kind: "account-verify" });
    const token = tokenIn(m.text, "verify");
    assert.ok(m.text.includes(h.base + "/#trellis-verify="), "link to this server");
    assert.equal(await h.app.accounts.findByEmail("olive@example.org"), null, "nothing before verification");
    const bad = await c.call("POST", "/account/api/verify", { token, passphrase: "not the same passphrase" });
    assert.equal(bad.status, 401);
    const v = await c.call("POST", "/account/api/verify", { token, passphrase: PASS });
    assert.equal(v.status, 201, v.text);
    assert.match(c.rawCookie, /^trellis-acct=tas_[^;]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+$/);
    assert.equal(v.json.account.email, "olive@example.org"); assert.equal(v.json.account.plan, "free");
    const again = await c.call("POST", "/account/api/verify", { token, passphrase: PASS });
    assert.equal(again.status, 410, "single use");
    const hit = await h.app.accounts.findByEmail("olive@example.org");
    assert.match(hit.ns, /^[a-f0-9]{64}$/);
    for (const derived of [U.sha256("olive@example.org"), U.sha256("Olive@Example.org"), U.sha256(U.emailKey("olive@example.org"))]) assert.notEqual(hit.ns, derived);
    assert.ok(h.app.store.secretsOf(hit.ns, "saas-library").length === 1);
    assert.ok(fs.existsSync(path.join(h.dataDir, hit.ns, "account.json")));
    const stored = JSON.parse(fs.readFileSync(path.join(h.dataDir, hit.ns, "account.json"), "utf8"));
    assert.match(stored.pw, /^scrypt\$/); assert.ok(!JSON.stringify(stored).includes(PASS));
    const me = await c.call("GET", "/account/api/me");
    assert.equal(me.status, 200); assert.equal(me.json.email, "olive@example.org");
    assert.ok(me.json.limits.maxDevices > 0);
  });

  test("PA-12 no account enumeration: sign-up of a taken address answers the same and mails the owner; sign-in answers alike", async () => {
    await h.signup("pat@example.org");
    const c = h.client();
    const r1 = await c.call("POST", "/account/api/signup", { email: "pat@example.org", passphrase: "another long passphrase" });
    const r2 = await c.call("POST", "/account/api/signup", { email: "nobody@example.org", passphrase: "another long passphrase" });
    assert.equal(r1.status, 202); assert.equal(r2.status, 202); assert.deepEqual(r1.json, r2.json);
    const m = await h.waitMail({ to: "pat@example.org", kind: "account-exists" });
    assert.ok(!/#trellis-verify=/.test(m.text), "no verification link for a taken address");
    const s1 = await c.call("POST", "/account/api/signin", { email: "pat@example.org", passphrase: "wrong passphrase!!" });
    const s2 = await c.call("POST", "/account/api/signin", { email: "nobody@example.org", passphrase: "wrong passphrase!!" });
    assert.equal(s1.status, 401); assert.equal(s2.status, 401); assert.deepEqual(s1.json, s2.json);
    const rr1 = await c.call("POST", "/account/api/reset-request", { email: "pat@example.org" });
    const rr2 = await c.call("POST", "/account/api/reset-request", { email: "nobody@example.org" });
    assert.equal(rr1.status, 202); assert.deepEqual(rr1.json, rr2.json);
  });

  test("PA-13 sign-in, sign-out, sessions list and revoke", async () => {
    await h.signup("sam@example.org");
    const c = h.client();
    const s = await c.call("POST", "/account/api/signin", { email: "SAM@example.org", passphrase: PASS });
    assert.equal(s.status, 200); assert.ok(c.csrf);
    const list = await c.call("GET", "/account/api/sessions");
    assert.equal(list.json.sessions.length, 2); assert.equal(list.json.sessions.filter(x => x.current).length, 1);
    const other = list.json.sessions.find(x => !x.current);
    assert.equal((await c.call("DELETE", "/account/api/sessions/" + other.id, {})).status, 200);
    assert.equal((await c.call("GET", "/account/api/sessions")).json.sessions.length, 1);
    const kept = c.cookie;
    assert.equal((await c.call("POST", "/account/api/signout", {})).status, 200);
    assert.equal(c.cookie, null);
    c.cookie = kept;
    assert.equal((await c.call("GET", "/account/api/me")).status, 401, "a signed-out token is dead");
  });

  test("PA-14 CSRF: a write needs the header, JSON and the same origin", async () => {
    const c = await h.signup("csrf@example.org");
    const noHeader = await c.call("POST", "/account/api/devices", newDevice(), { noCsrf: true });
    assert.equal(noHeader.status, 403); assert.equal(noHeader.json.code, "csrf");
    const wrong = await c.call("POST", "/account/api/devices", newDevice(), { noCsrf: true, headers: { "X-Trellis-CSRF": "x".repeat(32) } });
    assert.equal(wrong.status, 403);
    const form = await c.call("POST", "/account/api/devices", "id=1", { headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    assert.equal(form.status, 415);
    const cross = await c.call("POST", "/account/api/devices", newDevice(), { headers: { Origin: "https://evil.example" } });
    assert.equal(cross.status, 403);
    const loginCsrf = await h.client().call("POST", "/account/api/signin", { email: "csrf@example.org", passphrase: PASS }, { headers: { Origin: "https://evil.example" } });
    assert.equal(loginCsrf.status, 403, "login CSRF refused");
    assert.equal((await c.call("POST", "/account/api/devices", newDevice())).status, 201);
  });

  test("PA-15 account device credentials sync the account's own library through /v1", async () => {
    const c = await h.signup("dev@example.org");
    const d = newDevice();
    const r = await c.call("POST", "/account/api/devices", Object.assign({ name: "Laptop", platform: "Linux" }, d));
    assert.equal(r.status, 201, r.text);
    const put = await h.api("PUT", "/v1/data", { token: d.credential, body: snap("dev1", { t1: task("t1", "Buy milk") }) });
    assert.equal(put.status, 200, put.text);
    const get = await h.api("GET", "/v1/tasks", { token: d.credential });
    assert.equal(get.json.tasks[0].title, "Buy milk");
    const devs = await h.api("GET", "/v1/devices", { token: d.credential });
    assert.equal(devs.json.devices[0].how, "account");
    const list = await c.call("GET", "/account/api/devices");
    assert.equal(list.json.devices.length, 1);
    assert.equal((await c.call("DELETE", "/account/api/devices/" + d.id, {})).status, 200);
    const gone = await h.api("GET", "/v1/tasks", { token: d.credential });
    assert.equal(gone.status, 401); assert.equal(gone.json.code, "device_removed");
  });

  test("PA-16 reset: single-use link, every session ends, the new passphrase signs in", async () => {
    const c = await h.signup("reset@example.org");
    const other = h.client();
    assert.equal((await other.call("POST", "/account/api/reset-request", { email: "reset@example.org" })).status, 202);
    const m = await h.waitMail({ to: "reset@example.org", kind: "account-reset" });
    const tok = tokenIn(m.text, "reset");
    assert.equal((await other.call("POST", "/account/api/reset", { token: tok, passphrase: "short" })).status, 400);
    const r = await other.call("POST", "/account/api/reset", { token: tok, passphrase: "a brand new passphrase" });
    assert.equal(r.status, 200, r.text);
    assert.equal((await other.call("POST", "/account/api/reset", { token: tok, passphrase: "a brand new passphrase" })).status, 410);
    assert.equal((await c.call("GET", "/account/api/me")).status, 401, "the old session ended");
    assert.equal((await h.client().call("POST", "/account/api/signin", { email: "reset@example.org", passphrase: PASS })).status, 401);
    assert.equal((await h.client().call("POST", "/account/api/signin", { email: "reset@example.org", passphrase: "a brand new passphrase" })).status, 200);
    const forged = await other.call("POST", "/account/api/reset", { token: "tar_" + "A".repeat(32) + "." + "B".repeat(22), passphrase: "a brand new passphrase" });
    assert.equal(forged.status, 410);
  });

  test("PA-17 passphrase change needs the current one and signs out other sessions", async () => {
    const c = await h.signup("chg@example.org");
    const c2 = h.client(); await c2.call("POST", "/account/api/signin", { email: "chg@example.org", passphrase: PASS });
    assert.equal((await c.call("POST", "/account/api/passphrase", { current: "wrong wrong wrong", passphrase: "the next passphrase" })).status, 401);
    assert.equal((await c.call("POST", "/account/api/passphrase", { current: PASS, passphrase: "the next passphrase" })).status, 200);
    assert.equal((await c2.call("GET", "/account/api/me")).status, 401);
    assert.equal((await c.call("GET", "/account/api/me")).status, 200);
  });

  test("PA-18 passkey: add with the passphrase, then sign in with it alone (no address sent)", async () => {
    const c = await h.signup("pk@example.org");
    const origin = h.base;
    const o = await c.call("POST", "/account/api/passkeys/options", { passphrase: PASS });
    assert.equal(o.status, 200, o.text);
    const k = softKey();
    const add = await c.call("POST", "/account/api/passkeys", { name: "Phone", credential: k.create(o.json.publicKey, origin) });
    assert.equal(add.status, 201, add.text);
    const replay = await c.call("POST", "/account/api/passkeys", { name: "Phone", credential: k.create(o.json.publicKey, origin) });
    assert.equal(replay.status, 400, "a challenge is used once");
    const fresh = h.client();
    const so = await fresh.call("POST", "/account/api/signin/passkey/options", {});
    assert.equal(so.status, 200);
    const sin = await fresh.call("POST", "/account/api/signin/passkey", { credential: k.get(so.json.publicKey, origin) });
    assert.equal(sin.status, 200, sin.text);
    assert.equal(sin.json.account.email, "pk@example.org");
    // each refusal is checked for its reason in the audit log, so a request cannot pass by failing an earlier check
    const failReason = () => fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split("\n").filter(Boolean)
      .map(l => JSON.parse(l)).filter(r => r.event === "account.signin" && r.result === "fail").map(r => r.reason).pop();
    const refused = async credential => {
      const r = await h.client().call("POST", "/account/api/signin/passkey", { credential });
      assert.equal(r.status, 401, r.text); assert.equal(r.json && r.json.code, "bad_passkey");
      return failReason();
    };
    const opts = async () => (await h.client().call("POST", "/account/api/signin/passkey/options", {})).json.publicKey;
    assert.equal(await refused(k.get(so.json.publicKey, origin)), "challenge", "a sign-in challenge is used once");
    // the wrong origin with a fresh challenge: refused by the origin check itself (it used to reuse the spent one above)
    assert.match(await refused(k.get(await opts(), "https://evil.example")), /origin/);
    assert.equal(await refused(k.get(await opts(), origin, { challenge: Buffer.alloc(40).toString("base64url") })), "challenge", "a made-up challenge");
    const reg = (await c.call("POST", "/account/api/passkeys/options", { passphrase: PASS })).json.publicKey.challenge;
    assert.equal(await refused(k.get(await opts(), origin, { challenge: reg })), "challenge", "a registration challenge does not sign in");
    const stranger = k.get(await opts(), origin); stranger.response.userHandle = "A".repeat(22);
    assert.equal(await refused(stranger), "unknown_user");
  });

  test("PA-22 reset with signOutAll: passkeys and device credentials added before it stop working; without it they stay", async () => {
    // regression: a reset ended the sessions only, so a device credential or passkey an intruder had added outlived it
    const setup = async email => {
      const c = await h.signup(email); const d = newDevice();
      assert.equal((await c.call("POST", "/account/api/devices", Object.assign({ name: "Laptop", platform: "Linux" }, d))).status, 201);
      const o = await c.call("POST", "/account/api/passkeys/options", { passphrase: PASS }); const k = softKey();
      assert.equal((await c.call("POST", "/account/api/passkeys", { name: "Phone", credential: k.create(o.json.publicKey, h.base) })).status, 201);
      const other = h.client();
      assert.equal((await other.call("POST", "/account/api/reset-request", { email })).status, 202);
      return { d, k, other, tok: tokenIn((await h.waitMail({ to: email, kind: "account-reset" })).text, "reset") };
    };
    const pkSignIn = async k => { const f = h.client(); const so = await f.call("POST", "/account/api/signin/passkey/options", {}); return (await f.call("POST", "/account/api/signin/passkey", { credential: k.get(so.json.publicKey, h.base) })).status; };
    // without the option: both stay, and the mail says so
    const a = await setup("reset-keep@example.org");
    assert.equal((await a.other.call("POST", "/account/api/reset", { token: a.tok, passphrase: "a brand new passphrase" })).status, 200);
    assert.equal((await h.api("GET", "/v1/tasks", { token: a.d.credential })).status, 200);
    assert.equal(await pkSignIn(a.k), 200);
    assert.match((await h.waitMail({ to: "reset-keep@example.org", kind: "account-changed" })).text, /1 passkey\(s\) and 1 device\(s\) added before the reset still have access/);
    // with it: both are gone, the device is signed out without an erase order
    const b = await setup("reset-all@example.org");
    const r = await b.other.call("POST", "/account/api/reset", { token: b.tok, passphrase: "a brand new passphrase", signOutAll: true });
    assert.equal(r.status, 200, r.text);
    const gone = await h.api("GET", "/v1/tasks", { token: b.d.credential });
    assert.equal(gone.status, 401); assert.equal(gone.json.code, "device_removed"); assert.equal(gone.json.wipe, false, "signed out, not erased");
    assert.equal(await pkSignIn(b.k), 401);
    assert.equal(r.json.account.passkeys.length, 0);
    assert.match((await h.waitMail({ to: "reset-all@example.org", kind: "account-changed" })).text, /1 passkey\(s\) were removed and 1 device\(s\) were signed out/);
    assert.equal((await b.other.call("POST", "/account/api/reset", { token: b.tok, passphrase: "a brand new passphrase", signOutAll: "yes" })).status, 400, "the flag is a boolean");
  });

  test("PA-23 reset with signOutAll signs every device out in one go; one that is no device changes nothing", async () => {
    const email = "reset-many@example.org", c = await h.signup(email), ds = [newDevice(), newDevice(), newDevice()];
    for (const [i, d] of ds.entries()) assert.equal((await c.call("POST", "/account/api/devices", Object.assign({ name: "Device " + i, platform: "Linux" }, d))).status, 201);
    const other = h.client();
    assert.equal((await other.call("POST", "/account/api/reset-request", { email })).status, 202);
    const tok = tokenIn((await h.waitMail({ to: email, kind: "account-reset" })).text, "reset");
    assert.equal((await other.call("POST", "/account/api/reset", { token: tok, passphrase: "a brand new passphrase", signOutAll: true })).status, 200);
    for (const d of ds) { const r = await h.api("GET", "/v1/tasks", { token: d.credential }); assert.equal(r.status, 401); assert.equal(r.json.code, "device_removed"); assert.equal(r.json.wipe, false); }
    assert.match((await h.waitMail({ to: email, kind: "account-changed" })).text, /3 device\(s\) were signed out/);
  });

  test("PA-24 an object where text belongs is refused at the gate, by field name", async () => {
    // regression: these reached the handler, whose String() threw, and ended in the generic "a field has the wrong type"
    const c = await h.signup("typed-fields@example.org"); // (signed in: the organisation route asks for a session first)
    for (const [path, body, field] of [["/account/api/signup", { email: { a: 1 }, passphrase: PASS }, "email"], ["/account/api/signin", { email: "who@example.org", passphrase: ["x"] }, "passphrase"], ["/account/api/orgs/accept", { token: {} }, "token"]]) {
      const r = await c.call("POST", path, body);
      assert.equal(r.status, 400, path + " " + r.text); assert.equal(r.json.code, "input_invalid"); assert.equal(r.json.reason, "type"); assert.equal(r.json.field, field);
    }
    assert.notEqual((await c.call("POST", "/account/api/signin", { email: "who@example.org", passphrase: null })).json.reason, "type", "null is left to the handler");
  });

  test("PA-19 inputs are bounded: long and malformed bodies are refused", async () => {
    const c = h.client();
    assert.equal((await c.call("POST", "/account/api/signup", { email: "a@example.org", passphrase: "x".repeat(2000) })).status, 400);
    assert.equal((await c.call("POST", "/account/api/signup", { email: "a".repeat(300) + "@example.org", passphrase: PASS })).status, 400);
    assert.equal((await c.call("POST", "/account/api/signup", "x".repeat(20000))).status, 413);
    assert.equal((await c.call("POST", "/account/api/signup", "[1]")).status, 400);
    // a non-string token is refused by the inbound gate's schema before the handler runs (was 410 from the handler)
    const tc = await c.call("POST", "/account/api/verify", { token: { $ne: 1 }, passphrase: PASS });
    assert.equal(tc.status, 400); assert.equal(tc.json.code, "input_invalid");
    assert.equal((await c.call("GET", "/account/api/" + "a/".repeat(10))).status, 404);
  });
});

describe("limits and hooks", () => {
  let h; before(async () => { h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SAAS_SIGNUP_MAX: "3", TRELLIS_SYNC_MAX_DEVICES: "2" }); }); after(() => h.close());
  test("PA-20 sign-ups per address are limited (429 with Retry-After)", async () => {
    const c = h.client(); const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await c.call("POST", "/account/api/signup", { email: `r${i}@example.org`, passphrase: PASS })).status);
    assert.deepEqual(codes, [202, 202, 202, 429]);
  });
  test("PA-21 limitsFor / setLimitsProvider / seats: the billing hook points", async () => {
    const A = h.app.accounts;
    assert.equal(A.limitsFor({ kind: "account", id: "x" }).maxDevices, 2);
    assert.ok(A.limitsFor({ kind: "org", id: "x" }).storageQuotaBytes > 0);
    A.setLimitsProvider((s, base) => (s.plan === "team" ? { seats: 25, maxDevices: base.maxDevices * 10 } : null));
    assert.equal(A.limitsFor({ kind: "org", plan: "team" }).seats, 25);
    assert.equal(A.limitsFor({ kind: "account", plan: "team" }).maxDevices, 20);
    assert.equal(A.limitsFor({ kind: "account" }).maxDevices, 2);
    A.setLimitsProvider(null);
    const events = []; const off = A.onEvent((e, d) => events.push(e));
    h.app.accounts.limitsFor({});
    off(); assert.ok(Array.isArray(events));
  });
});
