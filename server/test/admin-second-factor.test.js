"use strict";
/* Server administration with a second factor (package l-auth; src/admin.js, src/totp.js, src/admin-cli.js;
   docs/SECURITY-MODEL.md §4 "Server administration").

   LA-01  TOTP: the RFC 4226 HOTP and RFC 6238 TOTP (SHA-1) test vectors, base32, the ±1 step window, replay (lastStep)
   LA-02  recovery codes: 10, distinct, 50 bits, kept as SHA-256 only; normalised when typed
   LA-03  an upgrade without an administrator: the start-up warning is logged, the setup key still rotates
   LA-04  bootstrap with the setup key → enrol-only session; admin routes refused until TOTP is confirmed; wrong code;
          10 recovery codes; the console works
   LA-05  after enrolment the setup key is bootstrap-only: bootstrap 409, POST /v1/setup-key 403 admin_required (the
          token still syncs), the admin rotates it instead
   LA-06  sign-in: wrong password 401 (unknown names too), code step required, a used code is refused (replay), the next
          step's code works
   LA-07  lock-out: 5 wrong codes lock the code step (429 + Retry-After, even with the right code) until the window ends
   LA-08  recovery codes sign in once each; making new ones needs a current code
   LA-09  sessions: idle expiry (12 h), absolute expiry (7 d), revoke, sign out; stored hashed
   LA-10  cookies and CSRF: HttpOnly + SameSite=Strict, __Host- + Secure over https, X-Trellis-CSRF and Origin on writes,
          JSON only; no CORS on /admin
   LA-11  plain http to a non-loopback host is refused for sign-in unless TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1
   LA-12  route gating: library tokens never reach /admin/api; the admin lists libraries, revokes a token, removes a device;
          spaces listed read-only
   LA-13  the host's command line: create, list, reset-mfa (the setup key administers again), password, delete
   LA-14  the password hash runs off the event loop, and 15 wrong passwords sent at once still meet the lock-out: at
          most 10 are checked, the rest are refused as locked, and the right password is then refused too
   LA-15  one clock: the failed-sign-in limit's window ends when the app's clock moves past it, and the audit log
          stamps the app's time
   Run: cd server && node --test test/admin-second-factor.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, TOKEN_A, TOKEN_B } = require("./helpers");
const TOTP = require("../src/totp");
const { createLogger } = require("../src/log");
const CLI = require("../src/admin-cli");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const PW = "correct horse battery";

/** A server with a clock the test moves (opts.at ms), no per-IP / per-token limits unless env says. */
async function start(env = {}, opts = {}) {
  const t = { now: Date.UTC(2026, 11, 4, 12, 0, 0) };
  const h = await startApp(Object.assign({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, env), Object.assign({ clock: () => new Date(t.now) }, opts));
  h.t = t;
  h.tick = ms => { t.now += ms; };
  /** Call /admin/api/<p> with a bearer admin session (or none) → {status, json, headers}. */
  h.adm = (method, p, { body, session, headers = {} } = {}) => h.api(method, "/admin/api/" + p, { token: null, body, headers: Object.assign(session ? { Authorization: "Bearer " + session } : {}, headers) });
  /** The TOTP code of secret at the test clock (+ offset steps). */
  h.code = (secret, steps = 0) => TOTP.totp(TOTP.base32Decode(secret), t.now + steps * 30000);
  /** Bootstrap the first admin and enrol TOTP → {session, secret, codes}. */
  h.enrol = async (name = "alice") => {
    const b = await h.adm("POST", "bootstrap", { body: { setupKey: TOKEN_A, name, password: PW, bearer: true } });
    assert.equal(b.status, 201, b.text);
    const n = await h.adm("POST", "totp/new", { session: b.json.token, body: {} });
    const c = await h.adm("POST", "totp/confirm", { session: b.json.token, body: { code: h.code(n.json.secret) } });
    assert.equal(c.status, 200, c.text);
    return { session: c.json.token, secret: n.json.secret, codes: c.json.recoveryCodes };
  };
  /** Sign in with password and the code (the clock moved a step first, so the code is fresh) → the full session. */
  h.signin = async (secret, name = "alice") => {
    const l = await h.adm("POST", "login", { body: { name, password: PW, bearer: true } });
    assert.equal(l.status, 200, l.text); assert.equal(l.json.stage, "mfa");
    h.tick(30000);
    const m = await h.adm("POST", "login/mfa", { session: l.json.token, body: { code: h.code(secret) } });
    assert.equal(m.status, 200, m.text);
    return m.json.token;
  };
  return h;
}

test("LA-01 TOTP: RFC 4226 / RFC 6238 vectors, base32, window and replay", () => {
  const key = Buffer.from("12345678901234567890");
  const hotp = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
  hotp.forEach((c, i) => assert.equal(TOTP.hotp(key, i), c, "HOTP counter " + i));
  const rfc6238 = [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"], [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"]];
  for (const [s, c] of rfc6238) assert.equal(TOTP.totp(key, s * 1000, { digits: 8 }), c, "TOTP at " + s);
  assert.equal(TOTP.base32Encode(key), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.deepEqual(TOTP.base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq"), key);
  assert.throws(() => TOTP.base32Decode("not!base32"));
  const t = 1700000000000, now = TOTP.totp(key, t);
  const step = Math.floor(t / 30000);
  assert.equal(TOTP.verifyTotp(key, now, t), step);
  assert.equal(TOTP.verifyTotp(key, TOTP.totp(key, t - 30000), t), step - 1, "one step back accepted");
  assert.equal(TOTP.verifyTotp(key, TOTP.totp(key, t + 30000), t), step + 1, "one step ahead accepted");
  assert.equal(TOTP.verifyTotp(key, TOTP.totp(key, t - 60000), t), -1, "two steps back refused");
  assert.equal(TOTP.verifyTotp(key, TOTP.totp(key, t + 60000), t), -1, "two steps ahead refused");
  assert.equal(TOTP.verifyTotp(key, now, t, { lastStep: step }), -1, "a used step is refused (replay)");
  assert.equal(TOTP.verifyTotp(key, TOTP.totp(key, t - 30000), t, { lastStep: step - 1 }), -1, "an older step after a newer one is refused");
  assert.equal(TOTP.verifyTotp(key, "12345", t), -1); assert.equal(TOTP.verifyTotp(key, "abcdef", t), -1);
  assert.equal(TOTP.verifyTotp(key, now.slice(0, 3) + " " + now.slice(3), t), step, "spaces are ignored");
  const sec = TOTP.newSecret(); assert.equal(TOTP.base32Decode(sec).length, 20, "160-bit secrets");
  assert.match(TOTP.otpauthUri({ secret: sec, account: "alice", issuer: "Trellis sync" }), /^otpauth:\/\/totp\/Trellis%20sync:alice\?secret=[A-Z2-7]+&issuer=Trellis%20sync&algorithm=SHA1&digits=6&period=30$/);
});

test("LA-02 recovery codes: 10 distinct codes, hashed, normalised", () => {
  const codes = TOTP.newRecoveryCodes(10);
  assert.equal(codes.length, 10); assert.equal(new Set(codes).size, 10);
  for (const c of codes) assert.match(c, /^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
  assert.equal(TOTP.recoveryHash(codes[0]), TOTP.recoveryHash(codes[0].toLowerCase().replace("-", " ")), "typed in any case, with any separator");
  assert.notEqual(TOTP.recoveryHash(codes[0]), TOTP.recoveryHash(codes[1]));
  assert.match(TOTP.recoveryHash(codes[0]), /^[a-f0-9]{64}$/);
});

test("LA-03 upgrade without an administrator: warning at start, the setup key still administers", async () => {
  const lines = [];
  const h = await start({}, { logger: createLogger("info", l => lines.push(JSON.parse(l))) });
  try {
    const w = lines.find(l => l.level === "warn" && l.code === "admin_not_enrolled");
    assert.ok(w, "a start-up warning recommends enrolling an administrator"); assert.match(w.msg, /\/admin/); assert.match(w.msg, /admin create/);
    const s = await h.adm("GET", "state"); assert.equal(s.json.bootstrap, true); assert.equal(s.json.enrolled, false); assert.equal(s.json.session, null);
    const r = await h.api("POST", "/v1/setup-key", { body: {} });
    assert.equal(r.status, 201, "rotation with the configured token works as before"); assert.match(r.json.key, /^tsk_/);
    assert.equal((await h.api("GET", "/v1/data", { token: r.json.key })).status, 200);
  } finally { await h.close(); }
});

test("LA-04 bootstrap and TOTP enrolment", async () => {
  const h = await start();
  try {
    assert.equal((await h.adm("POST", "bootstrap", { body: { setupKey: "not-a-setup-key-0123456789", name: "alice", password: PW } })).status, 401);
    assert.equal((await h.adm("POST", "bootstrap", { body: { setupKey: TOKEN_A, name: "alice", password: "short" } })).json.code, "weak_password");
    assert.equal((await h.adm("POST", "bootstrap", { body: { setupKey: TOKEN_A, name: "bad name!", password: PW } })).json.code, "bad_name");
    const b = await h.adm("POST", "bootstrap", { body: { setupKey: TOKEN_A, name: "alice", password: PW, bearer: true } });
    assert.equal(b.status, 201); assert.equal(b.json.stage, "enrol"); assert.match(b.json.token, /^tads_/);
    const S = b.json.token;
    for (const p of ["audit", "libraries", "sessions", "devices", "admins"]) { const r = await h.adm("GET", p, { session: S }); assert.equal(r.status, 403, p); assert.equal(r.json.code, "enrol_required"); }
    assert.equal((await h.adm("POST", "login/mfa", { session: S, body: { code: "123456" } })).json.code, "wrong_stage");
    assert.equal((await h.adm("POST", "totp/confirm", { session: S, body: { code: "123456" } })).json.code, "no_pending");
    const n = await h.adm("POST", "totp/new", { session: S, body: {} });
    assert.equal(n.status, 200); assert.match(n.json.secret, /^[A-Z2-7]{32}$/); assert.match(n.json.uri, /^otpauth:\/\/totp\//); assert.match(n.json.qr, /^<svg /);
    const Q = require("../vendor/qr.js"); // the QR code holds the otpauth URI (decoded back from the SVG's module grid is overkill: re-encode and compare)
    assert.equal(Q.toSvg(Q.encode(n.json.uri, { ecl: "M" }), { border: 4, scale: 5 }), n.json.qr);
    const bad = await h.adm("POST", "totp/confirm", { session: S, body: { code: h.code(n.json.secret, 3) } });
    assert.equal(bad.status, 401); assert.equal(bad.json.code, "bad_code");
    const ok = await h.adm("POST", "totp/confirm", { session: S, body: { code: h.code(n.json.secret) } });
    assert.equal(ok.status, 200); assert.equal(ok.json.stage, "full"); assert.equal(ok.json.recoveryCodes.length, 10);
    assert.equal((await h.adm("GET", "audit", { session: S })).status, 401, "the enrolment session is replaced");
    const F = ok.json.token;
    assert.equal((await h.adm("GET", "audit", { session: F })).status, 200);
    const st = await h.adm("GET", "state", { session: F }); assert.equal(st.json.enrolled, true); assert.equal(st.json.session.stage, "full"); assert.equal(st.json.session.recoveryLeft, 10);
    const db = JSON.parse(fs.readFileSync(path.join(h.dataDir, "_admin.json"), "utf8"));
    const a = Object.values(db.admins)[0];
    assert.match(a.pw, /^scrypt\$32768\$8\$1\$/); assert.ok(!JSON.stringify(db).includes(PW), "no plain password");
    assert.equal(a.recovery.length, 10); for (const c of ok.json.recoveryCodes) assert.ok(!JSON.stringify(db).includes(c) && !JSON.stringify(db).includes(c.replace("-", "")), "recovery codes hashed");
    assert.ok(!JSON.stringify(db).includes(F) && Object.keys(db.sessions).includes(sha(F)), "the session token is stored as its SHA-256");
    if (process.platform !== "win32") assert.equal(fs.statSync(path.join(h.dataDir, "_admin.json")).mode & 0o077, 0, "mode 0600");
  } finally { await h.close(); }
});

test("LA-05 after enrolment the setup key is bootstrap-only", async () => {
  const h = await start();
  try {
    const { session } = await h.enrol();
    const again = await h.adm("POST", "bootstrap", { body: { setupKey: TOKEN_A, name: "mallory", password: PW } });
    assert.equal(again.status, 409); assert.equal(again.json.code, "admin_exists");
    const r = await h.api("POST", "/v1/setup-key", { body: {} });
    assert.equal(r.status, 403); assert.equal(r.json.code, "admin_required"); assert.match(r.json.error, /\/admin/);
    assert.equal((await h.api("GET", "/v1/setup-key")).status, 200, "reading whether one is set still works");
    assert.equal((await h.api("GET", "/v1/data")).status, 200, "the library token still syncs");
    assert.equal((await h.api("POST", "/v1/api-tokens", { body: { label: "x", scopes: ["read"] } })).status, 201, "and manages its own library's tokens");
    const ns = sha(TOKEN_A);
    assert.equal((await h.adm("POST", `libraries/${ns}/setup-key`, { session, body: {} })).json.code, "confirm");
    const k = await h.adm("POST", `libraries/${ns.slice(0, 12)}/setup-key`, { session, body: { confirm: true } });
    assert.equal(k.status, 201); assert.match(k.json.key, /^tsk_/);
    assert.equal((await h.api("GET", "/v1/data")).status, 401, "the configured token is retired");
    assert.equal((await h.api("GET", "/v1/data", { token: k.json.key })).status, 200, "the new key works");
    assert.equal((await h.api("GET", "/v1/data", { token: TOKEN_B })).status, 200, "other libraries untouched");
    const log = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    assert.match(log, /"event":"setup-key.rotate","actor":"admin:/);
    assert.match(log, /"event":"setup-key.rotate","actor":"token:[0-9a-f]{12}"[^\n]*"result":"fail"[^\n]*admin_required/);
  } finally { await h.close(); }
});

test("LA-06 sign-in: password, then a fresh code; replay refused", async () => {
  const h = await start();
  try {
    const { secret } = await h.enrol();
    assert.equal((await h.adm("POST", "login", { body: { name: "alice", password: "wrong password!" } })).status, 401);
    const unk = await h.adm("POST", "login", { body: { name: "nobody", password: PW } }); assert.equal(unk.status, 401); assert.equal(unk.json.error, "wrong name or password");
    const l = await h.adm("POST", "login", { body: { name: "ALICE", password: PW, bearer: true } });
    assert.equal(l.status, 200); assert.equal(l.json.stage, "mfa");
    const M = l.json.token;
    const g = await h.adm("GET", "audit", { session: M }); assert.equal(g.status, 403); assert.equal(g.json.code, "mfa_required");
    assert.equal((await h.adm("POST", "totp/new", { session: M, body: {} })).json.code, "wrong_stage", "no re-enrolment from the code step");
    const used = await h.adm("POST", "login/mfa", { session: M, body: { code: h.code(secret) } });
    assert.equal(used.status, 401, "the code used for enrolment in this step is refused (replay)");
    h.tick(30000);
    const ok = await h.adm("POST", "login/mfa", { session: M, body: { code: h.code(secret) } });
    assert.equal(ok.status, 200); assert.equal(ok.json.stage, "full");
    const l2 = await h.adm("POST", "login", { body: { name: "alice", password: PW, bearer: true } });
    assert.equal((await h.adm("POST", "login/mfa", { session: l2.json.token, body: { code: h.code(secret) } })).status, 401, "the same code again, another session: refused");
    h.tick(6 * 60000);
    assert.equal((await h.adm("POST", "login/mfa", { session: l2.json.token, body: { code: h.code(secret) } })).status, 401, "the code step session lasts 5 minutes");
  } finally { await h.close(); }
});

test("LA-07 lock-out after 5 wrong codes", async () => {
  const h = await start({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
  try {
    const { secret } = await h.enrol();
    const l = await h.adm("POST", "login", { body: { name: "alice", password: PW, bearer: true } });
    h.tick(30000);
    for (let i = 0; i < 5; i++) assert.equal((await h.adm("POST", "login/mfa", { session: l.json.token, body: { code: "000000" } })).status, 401);
    const locked = await h.adm("POST", "login/mfa", { session: l.json.token, body: { code: h.code(secret) } });
    assert.equal(locked.status, 429); assert.equal(locked.json.code, "mfa_locked"); assert.ok(Number(locked.headers.get("retry-after")) > 0);
    h.tick(15 * 60000);
    const l2 = await h.adm("POST", "login", { body: { name: "alice", password: PW, bearer: true } });
    assert.equal((await h.adm("POST", "login/mfa", { session: l2.json.token, body: { code: h.code(secret) } })).status, 200, "the lock ends with its window");
    assert.match(fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8"), /"event":"admin.lockout"/);
    for (let i = 0; i < 10; i++) await h.adm("POST", "login", { body: { name: "alice", password: "wrong password" + i } });
    const pl = await h.adm("POST", "login", { body: { name: "alice", password: PW } });
    assert.equal(pl.status, 429, "10 wrong passwords lock the name for a while"); assert.equal(pl.json.code, "locked");
  } finally { await h.close(); }
  const h2 = await start({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "3" });
  try {
    for (let i = 0; i < 3; i++) await h2.adm("POST", "login", { body: { name: "x", password: "wrong password" } });
    assert.equal((await h2.adm("POST", "login", { body: { name: "x", password: "wrong password" } })).status, 429, "wrong passwords count in the server's per-IP limit");
  } finally { await h2.close(); }
});

test("LA-08 recovery codes", async () => {
  const h = await start();
  try {
    const { secret, codes } = await h.enrol();
    const l = await h.adm("POST", "login", { body: { name: "alice", password: PW, bearer: true } });
    const r = await h.adm("POST", "login/mfa", { session: l.json.token, body: { recovery: codes[3].toLowerCase() } });
    assert.equal(r.status, 200); assert.equal(r.json.recoveryLeft, 9);
    const l2 = await h.adm("POST", "login", { body: { name: "alice", password: PW, bearer: true } });
    assert.equal((await h.adm("POST", "login/mfa", { session: l2.json.token, body: { recovery: codes[3] } })).status, 401, "single use");
    assert.equal((await h.adm("POST", "login/mfa", { session: l2.json.token, body: { recovery: "AAAAA-AAAAA" } })).status, 401);
    assert.match(fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8"), /"event":"admin.recovery-used"[^\n]*"left":9/);
    const F = r.json.token;
    assert.equal((await h.adm("POST", "recovery-codes", { session: F, body: { code: "000000" } })).status, 401, "new codes need a current code");
    h.tick(30000);
    const n = await h.adm("POST", "recovery-codes", { session: F, body: { code: h.code(secret) } });
    assert.equal(n.status, 200); assert.equal(n.json.recoveryCodes.length, 10);
    const l3 = await h.adm("POST", "login", { body: { name: "alice", password: PW, bearer: true } });
    assert.equal((await h.adm("POST", "login/mfa", { session: l3.json.token, body: { recovery: codes[0] } })).status, 401, "the old codes are gone");
    h.tick(15 * 60000); // five wrong codes so far: the code step's lock-out window passes
    // a new authenticator needs the current one's code; the old secret stops working
    h.tick(30000);
    const nn = await h.adm("POST", "totp/new", { session: F, body: { code: h.code(secret) } }); assert.equal(nn.status, 200);
    h.tick(30000);
    assert.equal((await h.adm("POST", "totp/confirm", { session: F, body: { code: h.code(nn.json.secret) } })).status, 200);
    h.tick(30000);
    const l4 = await h.adm("POST", "login", { body: { name: "alice", password: PW, bearer: true } });
    assert.equal((await h.adm("POST", "login/mfa", { session: l4.json.token, body: { code: h.code(secret) } })).status, 401, "the replaced authenticator no longer works");
    assert.equal((await h.adm("POST", "login/mfa", { session: l4.json.token, body: { code: h.code(nn.json.secret) } })).status, 200);
  } finally { await h.close(); }
});

test("LA-09 sessions: idle and absolute expiry, revoke, sign out", async () => {
  const h = await start();
  try {
    const { secret, session } = await h.enrol();
    h.tick(11 * 3600e3); assert.equal((await h.adm("GET", "audit", { session })).status, 200, "11 h idle: still on");
    h.tick(12 * 3600e3 + 60e3); assert.equal((await h.adm("GET", "audit", { session })).status, 401, "12 h idle: ended");
    const S = await h.signin(secret);
    let alive = 0;
    for (let i = 0; i < 20; i++) { h.tick(10 * 3600e3); if ((await h.adm("GET", "audit", { session: S })).status === 200) alive++; else break; }
    assert.equal(alive, 16, "used every 10 hours it lasts 7 days (16 × 10 h < 168 h < 17 × 10 h)");
    const A = await h.signin(secret), B = await h.signin(secret);
    const list = await h.adm("GET", "sessions", { session: A });
    assert.equal(list.json.sessions.length, 2); const mine = list.json.sessions.find(s => s.current), other = list.json.sessions.find(s => !s.current);
    assert.ok(mine && other); assert.equal(mine.ip, "127.0.0.0/24");
    assert.equal((await h.adm("DELETE", "sessions/" + other.id, { session: A, headers: { "Content-Type": "application/json" } })).status, 200);
    assert.equal((await h.adm("GET", "audit", { session: B })).status, 401, "a revoked session ends at once");
    assert.equal((await h.adm("POST", "logout", { session: A, body: {} })).status, 200);
    assert.equal((await h.adm("GET", "audit", { session: A })).status, 401, "signed out");
  } finally { await h.close(); }
});

test("LA-10 cookies, CSRF and no CORS", async () => {
  const h = await start({ TRELLIS_SYNC_CORS_ORIGINS: "https://app.example", TRELLIS_SYNC_TRUST_PROXY: "1" });
  try {
    const { secret } = await h.enrol();
    const l = await h.api("POST", "/admin/api/login", { token: null, body: { name: "alice", password: PW } });
    const sc = l.headers.get("set-cookie");
    assert.match(sc, /^trellis-admin=tads_[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+$/, "plain http on loopback: no Secure, no __Host-");
    assert.equal(l.json.token, undefined, "a cookie session's token is not in the JSON");
    const ck = sc.split(";")[0];
    h.tick(30000);
    const csrf0 = l.json.csrf;
    assert.equal((await h.api("POST", "/admin/api/login/mfa", { token: null, body: { code: h.code(secret) }, headers: { Cookie: ck } })).json.code, "csrf", "no CSRF header");
    const m = await h.api("POST", "/admin/api/login/mfa", { token: null, body: { code: h.code(secret) }, headers: { Cookie: ck, "X-Trellis-CSRF": csrf0 } });
    assert.equal(m.status, 200, m.text);
    const ck2 = m.headers.get("set-cookie").split(";")[0]; const csrf = m.json.csrf;
    assert.equal((await h.api("GET", "/admin/api/audit", { token: null, headers: { Cookie: ck2 } })).status, 200, "reads need no CSRF header");
    assert.equal((await h.api("GET", "/admin/api/audit", { token: null, headers: { Cookie: ck } })).status, 401, "the code-step cookie is spent");
    const w = (headers, body = { code: "000000" }) => h.api("POST", "/admin/api/recovery-codes", { token: null, body, headers: Object.assign({ Cookie: ck2 }, headers) });
    assert.equal((await w({})).json.code, "csrf");
    assert.equal((await w({ "X-Trellis-CSRF": "x".repeat(32) })).json.code, "csrf");
    assert.equal((await w({ "X-Trellis-CSRF": csrf, Origin: "https://evil.example" })).json.code, "csrf", "a foreign Origin is refused");
    assert.equal((await w({ "X-Trellis-CSRF": csrf, "Content-Type": "application/x-www-form-urlencoded" }, "code=000000")).status, 415, "form posts refused");
    assert.equal((await w({ "X-Trellis-CSRF": csrf, Origin: h.base })).json.code, "bad_code", "same origin + header: through to the code check");
    assert.equal((await h.api("POST", "/admin/api/login", { token: null, body: { name: "alice", password: PW }, headers: { Origin: "https://evil.example" } })).json.code, "csrf", "login CSRF");
    // the Origin's scheme counts: over TLS (here: said by the trusted proxy) a plain-http page of the same host is refused
    const overTls = Origin => h.api("POST", "/admin/api/login", { token: null, body: { name: "alice", password: "wrong password here" }, headers: { Origin, "X-Forwarded-Proto": "https" } });
    assert.equal((await overTls(h.base)).json.code, "csrf", "http://<this host> on a request that came over https");
    assert.notEqual((await overTls(h.base.replace("http:", "https:"))).json.code, "csrf", "https://<this host> passes the Origin check");
    const cors = await h.api("GET", "/admin/api/state", { token: null, headers: { Origin: "https://app.example" } });
    assert.equal(cors.headers.get("access-control-allow-origin"), null, "no CORS on /admin even for an allowed origin");
    const opt = await fetch(h.base + "/admin/api/login", { method: "OPTIONS", headers: { Origin: "https://app.example", "Access-Control-Request-Method": "POST" } });
    assert.equal(opt.headers.get("access-control-allow-origin"), null);
    const tls = await h.api("POST", "/admin/api/login", { token: null, body: { name: "alice", password: PW }, headers: { "X-Forwarded-Proto": "https", Host: "sync.example" } });
    assert.match(tls.headers.get("set-cookie"), /^__Host-trellis-admin=tads_[^;]+; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=\d+$/, "over https: __Host- prefix and Secure");
    // over https only the __Host- cookie is read: an unprefixed one (which a sibling host under the same domain could set)
    // is ignored, also when it stands first
    const tok = /^__Host-trellis-admin=(tads_[^;]+)/.exec(tls.headers.get("set-cookie"))[1]; const viaTls = { "X-Forwarded-Proto": "https", Host: "sync.example" };
    const stateOf = Cookie => h.api("GET", "/admin/api/state", { token: null, headers: Object.assign({ Cookie }, viaTls) }).then(r => !!(r.json && r.json.session));
    assert.equal(await stateOf("__Host-trellis-admin=" + tok), true);
    assert.equal(await stateOf("trellis-admin=" + tok), false, "the unprefixed name is not a session over https");
    assert.equal(await stateOf("trellis-admin=tads_" + "A".repeat(43) + "; __Host-trellis-admin=" + tok), true, "a planted unprefixed cookie does not shadow the real one");
    const page = await fetch(h.base + "/admin");
    assert.equal(page.status, 200); assert.match(page.headers.get("content-security-policy"), /script-src 'self'; style-src 'self'/); assert.doesNotMatch(page.headers.get("content-security-policy"), /unsafe/);
    assert.equal(page.headers.get("x-frame-options"), "DENY"); assert.equal(page.headers.get("cache-control"), "no-store");
    const html = await page.text(); assert.doesNotMatch(html, /<script>(?!<)/, "no inline script"); assert.match(html, /<script src="\/admin\/app.js">/);
  } finally { await h.close(); }
});

/** POST JSON with a chosen Host header (fetch does not let a caller set Host) → {status, json}. */
function postHost(base, p, host, body) {
  const u = new URL(base + p); const data = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const r = require("node:http").request({ hostname: u.hostname, port: u.port, path: u.pathname, method: "POST", headers: { Host: host, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } }, res => {
      let t = ""; res.on("data", c => { t += c; }); res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(t || "null") }));
    });
    r.on("error", reject); r.end(data);
  });
}
test("LA-11 sign-in over plain http to another host needs TRELLIS_SYNC_ADMIN_ALLOW_HTTP", async () => {
  const h = await start();
  try {
    const r = await postHost(h.base, "/admin/api/bootstrap", "sync.lan:8787", { setupKey: TOKEN_A, name: "alice", password: PW });
    assert.equal(r.status, 403); assert.equal(r.json.code, "https_required");
    assert.equal((await postHost(h.base, "/admin/api/login", "sync.lan", { name: "alice", password: PW })).json.code, "https_required");
  } finally { await h.close(); }
  const h2 = await start({ TRELLIS_SYNC_ADMIN_ALLOW_HTTP: "1" });
  try { assert.equal((await postHost(h2.base, "/admin/api/bootstrap", "sync.lan:8787", { setupKey: TOKEN_A, name: "alice", password: PW })).status, 201); }
  finally { await h2.close(); }
});

test("LA-12 route gating and library administration", async () => {
  const h = await start({ TRELLIS_SYNC_SPACES: "1" });
  try {
    for (const tok of [TOKEN_A, "tsk_" + "x".repeat(43)]) assert.equal((await h.api("GET", "/admin/api/libraries", { token: tok })).status, 401, "library tokens never reach admin routes");
    const { session } = await h.enrol();
    const id = crypto.randomBytes(16).toString("base64url"), cred = "tdv_" + crypto.randomBytes(32).toString("base64url");
    assert.equal((await h.api("POST", "/v1/devices", { body: { id, credential: cred, name: "Phone", platform: "android" } })).status, 201, "the library token still registers a device (it already reads everything)");
    const tok = await h.api("POST", "/v1/api-tokens", { body: { label: "bot", scopes: ["read"] } });
    await h.api("POST", "/v1/calendar-feed");
    const sp = await h.api("POST", "/v1/spaces", { body: { name: "Family", node: "n1", memberName: "Olive" } }); assert.equal(sp.status, 201);
    const libs = await h.adm("GET", "libraries", { session });
    const A = libs.json.libraries.find(l => l.ns === sha(TOKEN_A));
    assert.equal(libs.json.libraries.length, 2); assert.equal(A.devices, 1); assert.equal(A.tokens, 2); assert.equal(A.retired, false);
    const lib = await h.adm("GET", "libraries/" + sha(TOKEN_A).slice(0, 10), { session });
    assert.deepEqual(lib.json.tokens.map(t => t.kind).sort(), ["api", "calendar"]); assert.equal(lib.json.devices[0].name, "Phone");
    assert.ok(!JSON.stringify(lib.json).includes(tok.json.token), "no secret in the listing");
    assert.equal((await h.adm("GET", "libraries/0000000000", { session })).status, 404);
    const all = await h.adm("GET", "devices", { session }); assert.equal(all.json.devices.length, 1); assert.equal(all.json.devices[0].library, sha(TOKEN_A).slice(0, 12));
    const sps = await h.adm("GET", "spaces", { session }); assert.equal(sps.json.enabled, true); assert.equal(sps.json.spaces.length, 1); assert.equal(sps.json.spaces[0].name, "Family"); assert.equal(sps.json.spaces[0].members, 1);
    assert.equal((await h.adm("DELETE", `libraries/${sha(TOKEN_A)}/tokens/setup/x`, { session, headers: { "Content-Type": "application/json" } })).json.code, "bad_kind");
    const rv = await h.adm("DELETE", `libraries/${sha(TOKEN_A)}/tokens/api/${tok.json.id}`, { session, headers: { "Content-Type": "application/json" } });
    assert.equal(rv.status, 200); assert.equal((await h.api("GET", "/v1/tasks", { token: tok.json.token })).status, 401, "a revoked token stops at once");
    const rd = await h.adm("DELETE", `libraries/${sha(TOKEN_A)}/devices/${id}?wipe=0`, { session, headers: { "Content-Type": "application/json" } });
    assert.equal(rd.status, 200);
    const gone = await h.api("GET", "/v1/data", { token: cred }); assert.equal(gone.status, 401); assert.equal(gone.json.code, "device_removed"); assert.equal(gone.json.wipe, false);
    const log = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    assert.match(log, /"event":"secret.revoke","actor":"admin:[^"]+"[^\n]*"target":"api:/); assert.match(log, /"event":"device.remove","actor":"admin:[^"]+"/);
    assert.match(log, /"event":"device.add","actor":"token:[0-9a-f]{12}"/);
  } finally { await h.close(); }
});

test("LA-13 the host's command line", async () => {
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "trellis-admin-cli-"));
  const io = (pw = PW) => { const o = { lines: [], errs: [] }; o.io = { env: {}, out: s => o.lines.push(s), err: s => o.errs.push(s), readSecret: async () => pw }; return o; };
  try {
    let o = io(); assert.equal(await CLI.main(["admin", "list", "--data-dir", dir], o.io), 0); assert.match(o.lines.join("\n"), /no administrators yet/);
    o = io("short"); assert.equal(await CLI.main(["admin", "create", "bob", "--data-dir", dir], o.io), 1);
    o = io(); assert.equal(await CLI.main(["admin", "create", "bob", "--data-dir", dir], o.io), 0);
    o = io(); assert.equal(await CLI.main(["admin", "create", "bob", "--data-dir", dir], o.io), 1, "taken");
    o = io(); assert.equal(await CLI.main(["admin", "nonsense", "--data-dir", dir], o.io), 2);
    // the server sees the account at once; bob signs in and enrols
    const h = await startApp({ TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
    try {
      const l = await h.api("POST", "/admin/api/login", { token: null, body: { name: "bob", password: PW, bearer: true } });
      assert.equal(l.json.stage, "enrol", "an account made on the host enrols at its first sign-in");
      const n = await h.api("POST", "/admin/api/totp/new", { token: l.json.token, body: {} });
      const c = await h.api("POST", "/admin/api/totp/confirm", { token: l.json.token, body: { code: TOTP.totp(TOTP.base32Decode(n.json.secret), Date.now()) } });
      assert.equal(c.status, 200);
      assert.equal((await h.api("POST", "/v1/setup-key", { body: {} })).json.code, "admin_required");
      o = io(); assert.equal(await CLI.main(["admin", "reset-mfa", "bob", "--data-dir", dir], o.io), 0); assert.match(o.lines[0], /setup key administers this server again/);
      assert.equal((await h.api("GET", "/admin/api/audit", { token: c.json.token })).status, 401, "emergency reset ends the sessions");
      assert.equal((await h.api("POST", "/v1/setup-key", { body: {} })).status, 201, "with nobody enrolled the setup key administers again");
      o = io("another password"); assert.equal(await CLI.main(["admin", "password", "bob", "--data-dir", dir], o.io), 0);
      assert.equal((await h.api("POST", "/admin/api/login", { token: null, body: { name: "bob", password: "another password" } })).status, 200);
      o = io(); assert.equal(await CLI.main(["admin", "list", "--data-dir", dir], o.io), 0); assert.match(o.lines[0], /^bob\tno second factor yet/);
      o = io(); assert.equal(await CLI.main(["admin", "sign-out-all", "--data-dir", dir], o.io), 0);
      o = io(); assert.equal(await CLI.main(["admin", "delete", "bob", "--data-dir", dir], o.io), 0);
      o = io(); assert.equal(await CLI.main(["admin", "delete", "bob", "--data-dir", dir], o.io), 1);
      const log = fs.readFileSync(path.join(dir, "_audit.log"), "utf8");
      for (const ev of ["admin.create", "admin.mfa-reset", "admin.password", "admin.delete", "admin.session-revoke"]) assert.match(log, new RegExp(`"event":"${ev.replace(".", "\\.")}","actor":"cli"`), ev);
      o = io(); assert.equal(await CLI.main(["audit", "verify", "--data-dir", dir], o.io), 0, o.errs.join("\n")); assert.match(o.lines.join("\n"), /OK: the chain is intact/);
    } finally { await new Promise(r => h.app.server.close(r)); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("LA-14 concurrent wrong passwords meet the lock-out; the hash does not hold the event loop", async () => {
  const stored = require("../src/admin").hashPassword(PW);
  let ticks = 0; const iv = setInterval(() => ticks++, 1);
  const ok = await require("../src/admin").checkPassword(PW, stored);
  clearInterval(iv);
  assert.equal(ok, true); assert.equal(await require("../src/admin").checkPassword("not it", stored), false);
  assert.ok(ticks > 0, "timers ran while the hash was computed");
  const h = await start({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
  try {
    await h.enrol();
    const all = await Promise.all(Array.from({ length: 15 }, (_, i) => h.adm("POST", "login", { body: { name: "alice", password: "wrong password" + i } })));
    const st = all.map(r => r.status);
    assert.equal(st.filter(x => x === 401).length, 10, "10 wrong passwords are checked: " + st);
    assert.equal(st.filter(x => x === 429).length, 5, "the others are refused as locked: " + st);
    assert.ok(all.filter(r => r.status === 429).every(r => r.json.code === "locked"));
    const pl = await h.adm("POST", "login", { body: { name: "alice", password: PW } });
    assert.equal(pl.status, 429, "the right password waits for the window too"); assert.equal(pl.json.code, "locked");
  } finally { await h.close(); }
});

test("LA-15 one clock: the failed-sign-in limit's window and the audit log's time follow the app's clock (SRV-22)", async () => {
  const h = await start({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "3" });
  try {
    for (let i = 0; i < 3; i++) await h.adm("POST", "login", { body: { name: "x", password: "wrong password" } });
    assert.equal((await h.adm("POST", "login", { body: { name: "x", password: "wrong password" } })).status, 429, "the per-IP limit is reached");
    h.tick(60000 + 1000); // TRELLIS_SYNC_RATE_WINDOW_MS default
    assert.equal((await h.adm("POST", "login", { body: { name: "x", password: "wrong password" } })).status, 401, "the window ended on the app's clock");
    const last = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").trim().split("\n").pop();
    assert.equal(JSON.parse(last).t, new Date(h.t.now).toISOString(), "the audit line carries the app's time");
  } finally { await h.close(); }
});
