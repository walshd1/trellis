"use strict";
/* Admin passkeys / security keys, the phishing-resistant policy and OIDC amr / acr (package m-webauthn; src/webauthn.js,
   src/admin.js, src/admin-cli.js, src/oidc.js; docs/SECURITY-MODEL.md §4 "Server administration").
   Real WebAuthn data from a software authenticator written here (node:crypto ES256 and RS256 keys building authenticator
   data, attestation objects "none" or "packed", clientDataJSON); never a real authenticator or real credentials.

   MW-01  CBOR: RFC 8949 appendix A vectors of the subset; indefinite lengths, tags, floats, duplicate keys, truncation,
          trailing bytes, deep nesting and huge lengths are refused with code "cbor"
   MW-02  authenticator data and COSE keys: flags, counter, attested data; leftover bytes, P-384, small RSA, alg mismatch refused
   MW-03  enrol a passkey at first sign-in (ES256) instead of TOTP: full session, recovery codes, setup key bootstrap-only;
          sign in with it (password → passkey): amr ["pwd", "hwk"] in the session, the Sessions list and the audit log;
          an RS256 key and a synced passkey (BE: "swk") added later with a step-up
   MW-04  refused: wrong origin, wrong RP id, wrong challenge, replayed challenge, UV missing when required (accepted and
          recorded when TRELLIS_SYNC_ADMIN_PASSKEY_UV=preferred), bad signature, wrong type, unknown credential, the same
          credential registered twice; other attestation formats are accepted as "unverified"
   MW-05  signature counter regression: refused, audited admin.passkey-clone-suspected; failures count toward the lock-out
   MW-06  policy (host variable): TOTP refused (403, audited) once a passkey exists; without one, TOTP gives an enrol-only
          session (pkenrol) until a passkey is added; enrolling TOTP first also ends in pkenrol
   MW-07  break-glass recovery under the policy: admin.recovery-used {bypass}, Account-only session, remove the lost passkey,
          add a new one, sign in with it to leave the limits; removing the last factor is refused; rename
   MW-08  the page's switch (server setting) and the per-administrator flag, audited; the step-up to add a passkey or make
          recovery codes refuses TOTP under the policy
   MW-09  the host's command line: list passkeys, remove one by id prefix / name / all (lost-key recovery), audited
   MW-10  OIDC amr / acr: amrCheck; with TRUST_MFA + the policy, amr without a phishing-resistant method is refused (audited
          reason "amr"), with hwk accepted (amr / acr in the session and the audit line); REQUIRE_AMR, REQUIRE_ACR (sent as
          acr_values)
   MW-11  backward compatibility: an _admin.json written by the base commit (373905c5) still works: its TOTP admin signs
          in, its live session keeps working, a passkey can be added; the admin without a factor enrols
   Run: cd server && node --test test/admin-webauthn.test.js */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, TOKEN_A } = require("./helpers");
const TOTP = require("../src/totp");
const WA = require("../src/webauthn");
const CLI = require("../src/admin-cli");
const { amrCheck } = require("../src/oidc");

const PW = "correct horse battery";
const sha = b => crypto.createHash("sha256").update(b).digest();
const hex = s => Buffer.from(s.replace(/\s+/g, ""), "hex");

const { softKey } = require("./webauthn-soft"); // the software authenticator

/** A server with a test clock; h.adm (bearer admin calls), h.code (TOTP), passkey helpers. */
async function start(env = {}, opts = {}) {
  const t = { now: opts.now || Date.UTC(2026, 11, 4, 12, 0, 0) };
  const h = await startApp(Object.assign({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }, env), Object.assign({ clock: () => new Date(t.now) }, opts.app || {}));
  h.t = t; h.tick = ms => { t.now += ms; }; h.dataDir = h.config.dataDir; // TRELLIS_SYNC_DATA_DIR may name another folder
  h.origin = h.base; // http://127.0.0.1:port: the request's own origin
  h.adm = (method, p, { body, session, headers = {} } = {}) => h.api(method, "/admin/api/" + p, { token: null, body, headers: Object.assign(session ? { Authorization: "Bearer " + session } : {}, body === undefined && method !== "GET" ? { "Content-Type": "application/json" } : {}, headers) });
  h.code = (secret, steps = 0) => TOTP.totp(TOTP.base32Decode(secret), t.now + steps * 30000);
  h.log = () => fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
  h.db = () => JSON.parse(fs.readFileSync(path.join(h.dataDir, "_admin.json"), "utf8"));
  /** Register key for session S (body: a step-up) → the verify answer {status, json}. */
  h.register = async (S, key, { body = {}, tweak = {}, name = "Key" } = {}) => {
    const o = await h.adm("POST", "webauthn/register/options", { session: S, body });
    assert.equal(o.status, 200, o.text);
    return h.adm("POST", "webauthn/register/verify", { session: S, body: { name, credential: key.create(o.json.publicKey, h.origin, tweak) } });
  };
  /** An assertion for session S with key → {status, json} of login/passkey (or the assertion only with {only: true}). */
  h.assert = async (S, key, tweak = {}, only = false) => {
    const o = await h.adm("POST", "webauthn/auth/options", { session: S, body: {} });
    assert.equal(o.status, 200, o.text);
    const a = key.get(o.json.publicKey, h.origin, tweak);
    return only ? a : h.adm("POST", "login/passkey", { session: S, body: { credential: a } });
  };
  /** Bootstrap the first admin (enrol stage) → its session. */
  h.boot = async (name = "alice") => { const b = await h.adm("POST", "bootstrap", { body: { setupKey: TOKEN_A, name, password: PW, bearer: true } }); assert.equal(b.status, 201, b.text); return b.json.token; };
  /** Bootstrap and enrol TOTP → {session, secret, codes}. */
  h.enrolTotp = async (name = "alice") => {
    const S = await h.boot(name);
    const n = await h.adm("POST", "totp/new", { session: S, body: {} });
    const c = await h.adm("POST", "totp/confirm", { session: S, body: { code: h.code(n.json.secret) } });
    assert.equal(c.status, 200, c.text);
    return { session: c.json.token, secret: n.json.secret, codes: c.json.recoveryCodes, stage: c.json.stage };
  };
  h.login = async (name = "alice", pw = PW) => { const l = await h.adm("POST", "login", { body: { name, password: pw, bearer: true } }); assert.equal(l.status, 200, l.text); return l.json; };
  return h;
}

test("MW-01 CBOR decoder: the WebAuthn subset, and refusals", () => {
  const ok = [["00", 0], ["17", 23], ["1818", 24], ["190100", 256], ["1a000f4240", 1000000], ["1b000000e8d4a51000", 1000000000000], ["20", -1], ["3863", -100], ["3903e7", -1000],
    ["40", Buffer.alloc(0)], ["4401020304", hex("01020304")], ["60", ""], ["6449455446", "IETF"], ["62c3bc", "ü"], ["80", []], ["83010203", [1, 2, 3]], ["8301820203820405", [1, [2, 3], [4, 5]]],
    ["f4", false], ["f5", true], ["f6", null]];
  for (const [h, want] of ok) assert.deepEqual(WA.cborDecode(hex(h)), want, h);
  const m = WA.cborDecode(hex("a201020304")); assert.ok(m instanceof Map); assert.deepEqual([...m], [[1, 2], [3, 4]]);
  const m2 = WA.cborDecode(hex("a26161016162820203")); assert.deepEqual([...m2], [["a", 1], ["b", [2, 3]]]);
  assert.deepEqual(WA.cborDecodeFirst(hex("0102"), 1), { value: 2, end: 2 });
  const bad = {
    "indefinite byte string": "5f42010243030405ff", "indefinite array": "9f018202039f0405ffff", "indefinite map": "bf61610161629f0203ffff", tag: "c074323031332d30332d32315432303a30343a30305a", "tag 2 (bignum)": "c249010000000000000000",
    "half float": "f93c00", "single float": "fa47c35000", "double float": "fb3ff199999999999a", undefined: "f7", "simple 16": "f0", "reserved ai 28": "1c", "duplicate key": "a201020103", "array key": "a1810102",
    "truncated string": "6361", "truncated head": "19ff", "truncated array": "830102", "trailing bytes": "0000", "empty input": "", "huge byte string": "5bffffffffffffffff", "huge array": "9b00000000ffffffff", "big integer": "1bffffffffffffffff",
    "bad UTF-8": "62c328", "map longer than input": "b9ffff",
  };
  for (const [name, h] of Object.entries(bad)) assert.throws(() => WA.cborDecode(hex(h)), e => e instanceof WA.WebAuthnError && e.code === "cbor", name);
  assert.throws(() => WA.cborDecode(Buffer.from("81".repeat(40) + "00", "hex")), e => e.code === "cbor", "nesting is capped");
  assert.deepEqual(WA.cborDecode(Buffer.from("81".repeat(10) + "00", "hex")).flat(20), [0], "shallow nesting decodes");
  // fuzz find (scripts/fuzz/corpus/cbor): a leading U+FEFF in a text string is part of the text, not dropped
  assert.equal(WA.cborDecode(hex("66efbbbf666d74")), "\uFEFFfmt");
  assert.deepEqual([...WA.cborDecode(hex("a263666d74646e6f6e6566efbbbf666d74646e6f6e65")).keys()], ["fmt", "\uFEFFfmt"], "two different keys, not a duplicate");
});

test("MW-02 authenticator data and COSE keys", () => {
  const k = softKey();
  const ad = WA.parseAuthData(k.authData({ rpId: "sync.example", attested: true, count: 7 }));
  assert.deepEqual(ad.rpIdHash, sha(Buffer.from("sync.example"))); assert.equal(ad.up, true); assert.equal(ad.uv, true); assert.equal(ad.be, false); assert.equal(ad.signCount, 7);
  assert.deepEqual(ad.credId, k.credId); assert.equal(ad.aaguid.length, 16);
  const ck = WA.coseKey(ad.coseKey); assert.equal(ck.alg, -7); assert.equal(crypto.createPublicKey({ key: Buffer.from(ck.spki, "base64url"), format: "der", type: "spki" }).asymmetricKeyType, "ec");
  const r = softKey({ alg: -257 }); const rk = WA.coseKey(WA.parseAuthData(r.authData({ rpId: "x", attested: true })).coseKey); assert.equal(rk.alg, -257); assert.equal(rk.key.asymmetricKeyType, "rsa");
  const plain = k.authData({ rpId: "x" }); assert.equal(WA.parseAuthData(plain).credId, undefined);
  for (const [name, buf] of Object.entries({ "short": plain.subarray(0, 36), "leftover bytes": Buffer.concat([plain, Buffer.from([0])]), "AT without data": Buffer.concat([plain.subarray(0, 32), Buffer.from([0x41]), plain.subarray(33)]) }))
    assert.throws(() => WA.parseAuthData(buf), e => e.code === "auth_data", name);
  const p384 = crypto.generateKeyPairSync("ec", { namedCurve: "P-384" }).publicKey.export({ format: "jwk" });
  const small = { n: Buffer.alloc(128, 0xff).toString("base64url"), e: "AQAB" }; // a 1024-bit modulus: the size alone is refused
  const keys = {
    "P-384": new Map([[1, 2], [3, -7], [-1, 2], [-2, Buffer.from(p384.x, "base64url")], [-3, Buffer.from(p384.y, "base64url")]]),
    "RSA 1024": new Map([[1, 3], [3, -257], [-1, Buffer.from(small.n, "base64url")], [-2, Buffer.from(small.e, "base64url")]]),
    "alg mismatch": new Map([...k.cose].map(([a, b]) => [a, a === 3 ? -257 : b])),
    "EdDSA": new Map([[1, 1], [3, -8], [-1, 6], [-2, Buffer.alloc(32)]]),
    "point not on the curve": new Map([...k.cose].map(([a, b]) => [a, a === -3 ? Buffer.alloc(32, 1) : b])),
  };
  for (const [name, m] of Object.entries(keys)) assert.throws(() => WA.coseKey(m), e => e.code === "key", name);
});

test("MW-03 a passkey at first enrolment, then sign-in with it; RS256 and synced passkeys added later", async () => {
  const h = await start();
  try {
    const S = await h.boot();
    const st0 = await h.adm("GET", "state", { session: S }); assert.equal(st0.json.session.stage, "enrol"); assert.deepEqual(st0.json.session.amr, ["pwd"]);
    const o = await h.adm("POST", "webauthn/register/options", { session: S, body: {} });
    const pk = o.json.publicKey;
    assert.equal(pk.rp.id, "127.0.0.1"); assert.equal(pk.attestation, "none"); assert.deepEqual(pk.pubKeyCredParams.map(p => p.alg), [-7, -257]);
    assert.equal(pk.authenticatorSelection.userVerification, "required"); assert.equal(pk.authenticatorSelection.residentKey, "preferred");
    assert.match(pk.challenge, /^[A-Za-z0-9_-]{43}$/); assert.match(pk.user.id, /^[A-Za-z0-9_-]{22}$/); assert.equal(pk.user.name, "alice");
    const key = softKey();
    const v = await h.adm("POST", "webauthn/register/verify", { session: S, body: { name: "Blue key", credential: key.create(pk, h.origin) } });
    assert.equal(v.status, 200, v.text); assert.equal(v.json.stage, "full"); assert.equal(v.json.recoveryCodes.length, 10, "a first factor brings recovery codes");
    assert.equal(v.json.passkey.name, "Blue key"); assert.equal(v.json.passkey.kind, "hwk"); assert.equal(v.json.passkey.attestation, "none"); assert.equal(v.json.passkey.spki, undefined, "no key material in answers");
    assert.equal((await h.adm("GET", "audit", { session: S })).status, 401, "the enrolment session is replaced");
    const F = v.json.token;
    const st = await h.adm("GET", "state", { session: F }); assert.equal(st.json.enrolled, true); assert.equal(st.json.session.passkeys, 1); assert.equal(st.json.session.totp, false); assert.deepEqual(st.json.session.amr, ["pwd", "hwk"]);
    assert.equal((await h.api("POST", "/v1/setup-key", { body: {} })).json.code, "admin_required", "a passkey makes the setup key bootstrap-only");
    const db = h.db(); const rec = Object.values(db.admins)[0].passkeys[0];
    assert.equal(rec.id, key.credId.toString("base64url")); assert.equal(rec.alg, -7); assert.ok(rec.spki.length > 80); assert.deepEqual(rec.transports, ["usb", "nfc"]); assert.equal(rec.signCount, 0);
    // sign in: password, then the passkey
    const l = await h.login(); assert.equal(l.stage, "mfa");
    const ao = await h.adm("POST", "webauthn/auth/options", { session: l.token, body: {} });
    assert.equal(ao.json.publicKey.rpId, "127.0.0.1"); assert.deepEqual(ao.json.publicKey.allowCredentials.map(c => c.id), [rec.id]); assert.equal(ao.json.publicKey.userVerification, "required");
    const r = await h.adm("POST", "login/passkey", { session: l.token, body: { credential: key.get(ao.json.publicKey, h.origin) } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.stage, "full");
    const F2 = r.json.token;
    assert.deepEqual((await h.adm("GET", "state", { session: F2 })).json.session.amr, ["pwd", "hwk"]);
    const sess = await h.adm("GET", "sessions", { session: F2 }); assert.deepEqual(sess.json.sessions.find(x => x.current).amr, ["pwd", "hwk"], "the Sessions list shows how");
    assert.equal(h.db().admins[Object.keys(h.db().admins)[0]].passkeys[0].signCount, 1, "the counter is stored");
    // add an RS256 key: a full session confirms with the current passkey first
    const rsa = softKey({ alg: -257 });
    assert.equal((await h.adm("POST", "webauthn/register/options", { session: F2, body: {} })).json.code, "bad_code", "adding a key needs a step-up");
    const step = await h.assert(F2, key, {}, true);
    const v2 = await h.register(F2, rsa, { body: { assertion: step }, name: "RSA key" });
    assert.equal(v2.status, 200, v2.text); assert.equal(v2.json.stage, "full"); assert.equal(v2.json.token, undefined, "no new session"); assert.equal(v2.json.recoveryCodes, undefined);
    const synced = softKey({ be: true, counter: false });
    const v3 = await h.register(F2, synced, { body: { assertion: await h.assert(F2, rsa, {}, true) }, name: "Phone" });
    assert.equal(v3.status, 200, v3.text); assert.equal(v3.json.passkey.kind, "swk");
    for (const [k, kind] of [[rsa, "hwk"], [synced, "swk"], [synced, "swk"]]) { // a synced passkey with counter 0 every time stays fine
      const l2 = await h.login(); const s2 = await h.assert(l2.token, k); assert.equal(s2.status, 200, s2.text);
      assert.deepEqual((await h.adm("GET", "state", { session: s2.json.token })).json.session.amr, ["pwd", kind]);
    }
    const list = await h.adm("GET", "passkeys", { session: F2 }); assert.deepEqual(list.json.passkeys.map(p => p.name), ["Blue key", "RSA key", "Phone"]); assert.ok(list.json.passkeys[0].lastUsedAt);
    const log = h.log();
    assert.ok(log.some(e => e.event === "admin.passkey-add" && e.name === "Blue key" && e.attestation === "none"), "passkey-add audited");
    assert.ok(log.some(e => e.event === "admin.mfa-enrol" && e.how === "passkey"));
    const si = log.filter(e => e.event === "admin.signin" && e.step === "passkey"); assert.equal(si.length, 4); assert.deepEqual(si[0].amr, ["pwd", "hwk"]);
    assert.ok(!JSON.stringify(log).includes(rec.spki), "no key material in the audit log");
  } finally { await h.close(); }
});

test("MW-04 bad registrations and assertions are refused", async () => {
  const h = await start();
  try {
    const S = await h.boot(); const key = softKey();
    const regBad = { "wrong origin": { origin: "https://evil.example" }, "wrong RP id": { rpId: "evil.example" }, "wrong challenge": { challenge: WA.challenge() }, "wrong type": { type: "webauthn.get" }, "UV missing": { uv: false }, "UP missing": { up: false }, "attestation none with a statement": { attStmt: new Map([["sig", Buffer.alloc(8)]]) } };
    for (const [name, tweak] of Object.entries(regBad)) { const r = await h.register(S, key, { tweak }); assert.equal(r.status, 400, name + ": " + r.text); assert.equal(r.json.code, "bad_passkey", name); }
    // a replayed registration: the challenge is used up
    const o = await h.adm("POST", "webauthn/register/options", { session: S, body: {} });
    const cred = key.create(o.json.publicKey, h.origin);
    const ok = await h.adm("POST", "webauthn/register/verify", { session: S, body: { name: "K", credential: cred } }); assert.equal(ok.status, 200, ok.text);
    const F = ok.json.token;
    assert.equal((await h.adm("POST", "webauthn/register/verify", { session: F, body: { name: "K", credential: cred } })).json.code, "bad_passkey", "a replayed registration finds no challenge");
    // the same credential twice; other attestation formats are accepted, unverified
    const step = async () => ({ assertion: await h.assert(F, key, {}, true) });
    assert.equal((await h.register(F, key, { body: await step() })).json.code, "passkey_exists");
    const packed = softKey(); const pr = await h.register(F, packed, { body: await step(), tweak: { fmt: "packed", attStmt: new Map([["alg", -7], ["sig", Buffer.alloc(70, 1)]]) } });
    assert.equal(pr.status, 200, pr.text); assert.equal(pr.json.passkey.attestation, "unverified");
    // assertions
    const fails = { "wrong origin": { origin: "http://localhost:1" }, "wrong RP id": { rpId: "localhost" }, "wrong challenge": { challenge: WA.challenge() }, "UV missing": { uv: false }, "bad signature": { badSig: true }, "wrong type": { type: "webauthn.create" }, "unknown credential": { id: crypto.randomBytes(32) } };
    for (const [name, tweak] of Object.entries(fails)) {
      const l = await h.login(); const r = await h.assert(l.token, key, tweak);
      assert.equal(r.status, 401, name + ": " + r.text); assert.equal(r.json.code, "bad_passkey", name);
      const l2 = await h.login(); assert.equal((await h.assert(l2.token, key)).status, 200, "the right key still works after: " + name); // resets the lock-out counter
    }
    // a replayed assertion: the challenge was used up
    const l = await h.login(); const a = await h.assert(l.token, key, {}, true);
    assert.equal((await h.adm("POST", "login/passkey", { session: l.token, body: { credential: a } })).status, 200);
    const l3 = await h.login(); await h.adm("POST", "webauthn/auth/options", { session: l3.token, body: {} });
    assert.equal((await h.adm("POST", "login/passkey", { session: l3.token, body: { credential: a } })).json.code, "bad_passkey", "an old assertion for another challenge");
    assert.equal((await h.adm("POST", "login/passkey", { session: l3.token, body: { credential: key.get({ challenge: "x", rpId: "127.0.0.1" }, h.origin) } })).json.code, "bad_passkey", "no live challenge after a try");
    // the challenge expires after 3 minutes
    const l4 = await h.login(); const o4 = await h.adm("POST", "webauthn/auth/options", { session: l4.token, body: {} }); h.tick(3 * 60e3 + 1000);
    assert.equal((await h.adm("POST", "login/passkey", { session: l4.token, body: { credential: key.get(o4.json.publicKey, h.origin) } })).json.code, "bad_passkey", "an expired challenge");
    const log = h.log(); assert.ok(log.filter(e => e.event === "admin.mfa" && e.how === "passkey" && e.result === "fail").length >= 9);
    assert.ok(log.some(e => e.event === "admin.passkey-add" && e.result === "fail" && e.reason === "origin"));
  } finally { await h.close(); }
  // preferred user verification: a key without UV is accepted and recorded
  const h2 = await start({ TRELLIS_SYNC_ADMIN_PASSKEY_UV: "preferred", TRELLIS_SYNC_ADMIN_RP_ID: "localhost", TRELLIS_SYNC_ADMIN_ORIGIN: "http://localhost:9999" });
  try {
    h2.origin = "http://localhost:9999";
    const S = await h2.boot(); const key = softKey();
    const o = await h2.adm("POST", "webauthn/register/options", { session: S, body: {} }); assert.equal(o.json.publicKey.rp.id, "localhost", "TRELLIS_SYNC_ADMIN_RP_ID"); assert.equal(o.json.publicKey.authenticatorSelection.userVerification, "preferred");
    const v = await h2.adm("POST", "webauthn/register/verify", { session: S, body: { credential: key.create(o.json.publicKey, h2.origin, { uv: false }) } });
    assert.equal(v.status, 200, v.text); assert.equal(v.json.passkey.uv, false, "UV recorded as missing"); assert.equal(v.json.passkey.name, "Passkey");
    const l = await h2.login(); assert.equal((await h2.assert(l.token, key, { uv: false })).status, 200, "sign-in without UV when preferred");
    const l2 = await h2.login(); h2.origin = h2.base; assert.equal((await h2.assert(l2.token, key)).json.code, "bad_passkey", "only the configured origin is accepted");
  } finally { await h2.close(); }
});

test("MW-05 a signature counter that goes backwards is refused and audited", async () => {
  const h = await start();
  try {
    const S = await h.boot(); const key = softKey();
    const F = (await h.register(S, key)).json.token; assert.ok(F);
    for (let i = 0; i < 3; i++) { const l = await h.login(); assert.equal((await h.assert(l.token, key)).status, 200); } // counter now 3
    const l = await h.login();
    const r = await h.assert(l.token, key, { count: 2 }); assert.equal(r.status, 401); assert.equal(r.json.code, "passkey_clone");
    const same = await h.assert(l.token, key, { count: 3 }); assert.equal(same.json.code, "passkey_clone", "an equal counter is refused too");
    const clone = h.log().filter(e => e.event === "admin.passkey-clone-suspected"); assert.equal(clone.length, 2); assert.equal(clone[0].result, "fail");
    assert.equal((await h.assert(l.token, key, { count: 10 })).status, 200, "a higher counter works");
    // failures count toward the lock-out of the second step (5 per 15 minutes)
    const l2 = await h.login();
    for (let i = 0; i < 5; i++) assert.equal((await h.assert(l2.token, key, { badSig: true })).status, 401);
    const o = await h.adm("POST", "webauthn/auth/options", { session: l2.token, body: {} });
    const locked = await h.adm("POST", "login/passkey", { session: l2.token, body: { credential: key.get(o.json.publicKey, h.origin) } });
    assert.equal(locked.status, 429); assert.equal(locked.json.code, "mfa_locked"); assert.ok(Number(locked.headers.get("retry-after")) > 0);
    assert.ok(h.log().some(e => e.event === "admin.lockout"));
  } finally { await h.close(); }
});

test("MW-06 policy from the host: TOTP refused with a passkey, enrol-only without one", async () => {
  const h = await start({ TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT: "1" });
  try {
    const e = await h.enrolTotp();
    assert.equal(e.stage, "pkenrol", "enrolling TOTP under the policy leads to passkey enrolment, not the console");
    assert.equal((await h.adm("GET", "audit", { session: e.session })).json.code, "passkey_required");
    assert.equal((await h.adm("GET", "state", { session: e.session })).json.session.phishingResistant, true);
    // sign in again with TOTP (no passkey yet): enrol-only
    h.tick(30000);
    const l = await h.login(); assert.equal(l.stage, "mfa");
    const m = await h.adm("POST", "login/mfa", { session: l.token, body: { code: h.code(e.secret) } });
    assert.equal(m.status, 200, m.text); assert.equal(m.json.stage, "pkenrol");
    const P = m.json.token;
    for (const p of ["audit", "libraries", "sessions", "admins", "passkeys", "settings"]) assert.equal((await h.adm("GET", p, { session: P })).status, 403, p);
    assert.equal((await h.adm("POST", "totp/new", { session: P, body: {} })).json.code, "wrong_stage");
    const key = softKey();
    const v = await h.register(P, key); assert.equal(v.status, 200, v.text); assert.equal(v.json.stage, "full"); assert.equal(v.json.recoveryCodes, undefined, "the TOTP enrolment's codes stay");
    assert.deepEqual((await h.adm("GET", "state", { session: v.json.token })).json.session.amr, ["pwd", "otp", "hwk"]);
    // now TOTP is refused (clear message, audited); the passkey works
    h.tick(30000);
    const l2 = await h.login();
    const st = await h.adm("GET", "state", { session: l2.token }); assert.equal(st.json.session.totpAllowed, false);
    const t = await h.adm("POST", "login/mfa", { session: l2.token, body: { code: h.code(e.secret) } });
    assert.equal(t.status, 403); assert.equal(t.json.code, "phishing_resistant_required"); assert.match(t.json.error, /passkey or security key/);
    assert.ok(h.log().some(x => x.event === "admin.mfa" && x.reason === "policy" && x.how === "totp"));
    assert.equal((await h.assert(l2.token, key)).status, 200);
    // the policy shows in the console; the host's variable cannot be switched off from the page
    const F = (await h.assert((await h.login()).token, key)).json.token;
    const pol = await h.adm("GET", "settings", { session: F }); assert.deepEqual(pol.json, { requirePhishingResistant: false, env: true, effective: true });
    assert.equal((await h.adm("PUT", "settings", { session: F, body: { requirePhishingResistant: false } })).json.effective, true, "the host's variable wins");
  } finally { await h.close(); }
});

test("MW-07 break-glass recovery codes under the policy", async () => {
  const h = await start({ TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT: "1" });
  try {
    const e = await h.enrolTotp(); const lost = softKey(), spare = softKey();
    const F = (await h.register(e.session, lost, { name: "Lost key" })).json.token; assert.ok(F);
    const l = await h.login();
    const r = await h.adm("POST", "login/mfa", { session: l.token, body: { recovery: e.codes[0] } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.stage, "recovery"); assert.equal(r.json.recoveryLeft, 9);
    const R = r.json.token;
    const ru = h.log().filter(x => x.event === "admin.recovery-used"); assert.equal(ru.length, 1); assert.equal(ru[0].bypass, "phishing-resistant");
    const st = await h.adm("GET", "state", { session: R }); assert.equal(st.json.session.limited, true); assert.deepEqual(st.json.session.amr, ["pwd", "rec"]);
    for (const p of ["audit", "libraries", "devices", "sessions", "settings"]) { const x = await h.adm("GET", p, { session: R }); assert.equal(x.status, 403, p); assert.equal(x.json.code, "recovery_limited", p); }
    assert.equal((await h.adm("POST", "admins", { session: R, body: { name: "mallory", password: "a long password here" } })).status, 403, "no new administrators from a recovery session");
    assert.equal((await h.adm("POST", "recovery-codes", { session: R, body: {} })).status, 403);
    assert.equal((await h.adm("GET", "admins", { session: R })).status, 200, "the Account tab's list works");
    const list = await h.adm("GET", "passkeys", { session: R }); assert.equal(list.json.passkeys.length, 1);
    // remove the lost key (TOTP remains), add a new one without a step-up, rename it, sign in with it to leave the limits
    assert.equal((await h.adm("DELETE", "passkeys/" + list.json.passkeys[0].id, { session: R })).status, 200);
    const v = await h.register(R, spare, { name: "Spare" }); assert.equal(v.status, 200, v.text); assert.equal(v.json.stage, "recovery", "registering does not lift the limits");
    assert.equal((await h.adm("GET", "audit", { session: R })).json.code, "recovery_limited");
    const id = v.json.passkey.id;
    assert.equal((await h.adm("PATCH", "passkeys/" + id, { session: R, body: { name: "Spare key" } })).status, 200);
    assert.equal((await h.adm("PATCH", "passkeys/" + id, { session: R, body: { name: " \u0001 " } })).json.reason, "control_char"); // refused by the inbound gate
    assert.equal((await h.adm("PATCH", "passkeys/" + id, { session: R, body: { name: "   " } })).json.code, "bad_name");
    const out = await h.assert(R, spare); assert.equal(out.status, 200, out.text); assert.equal(out.json.stage, "full");
    const F2 = out.json.token; assert.deepEqual((await h.adm("GET", "state", { session: F2 })).json.session.amr, ["pwd", "rec", "hwk"]);
    assert.equal((await h.adm("GET", "audit", { session: F2 })).status, 200);
    // the lost key no longer signs in
    const l2 = await h.login(); assert.equal((await h.assert(l2.token, lost)).json.code, "bad_passkey");
    // a passkey-only administrator cannot remove the last factor
    const b = await h.adm("POST", "admins", { session: F2, body: { name: "bob", password: "bob's long password" } }); assert.equal(b.status, 201);
    const bl = await h.login("bob", "bob's long password"); assert.equal(bl.stage, "enrol");
    const bk = softKey(); const bv = await h.register(bl.token, bk); assert.equal(bv.status, 200); assert.equal(bv.json.recoveryCodes.length, 10);
    // from a full session, removing a passkey needs a fresh factor first (a console left open can't strip the keys)
    const bare = await h.adm("DELETE", "passkeys/" + bv.json.passkey.id, { session: bv.json.token, body: {} }); assert.equal(bare.status, 403); assert.equal(bare.json.code, "phishing_resistant_required", "under the policy the fresh factor must be a passkey");
    const del = await h.adm("DELETE", "passkeys/" + bv.json.passkey.id, { session: bv.json.token, body: { assertion: await h.assert(bv.json.token, bk, {}, true) } }); assert.equal(del.status, 409); assert.equal(del.json.code, "last_factor");
    const log = h.log();
    assert.ok(log.some(x => x.event === "admin.passkey-remove" && x.name === "Lost key")); assert.ok(log.some(x => x.event === "admin.passkey-remove" && x.reason === "last_factor" && x.result === "fail"));
    assert.ok(log.some(x => x.event === "admin.passkey-rename" && x.name === "Spare key"));
  } finally { await h.close(); }
  // without the policy a recovery code still opens the console, as before
  const h2 = await start();
  try {
    const e = await h2.enrolTotp(); await h2.register(e.session, softKey(), { body: { code: h2.code(e.secret, 1) } });
    const l = await h2.login(); const r = await h2.adm("POST", "login/mfa", { session: l.token, body: { recovery: e.codes[1] } });
    assert.equal(r.json.stage, "full"); assert.equal(h2.log().find(x => x.event === "admin.recovery-used").bypass, undefined);
  } finally { await h2.close(); }
});

test("MW-08 the page's switch, the per-administrator flag, and step-ups under the policy", async () => {
  const h3 = await start();
  try {
    const e = await h3.enrolTotp(); const key = softKey();
    h3.tick(30000);
    const bad = await h3.adm("POST", "webauthn/register/options", { session: e.session, body: { code: "000000" } }); assert.equal(bad.json.code, "bad_code", "a wrong code is refused");
    const v = await h3.register(e.session, key, { body: { code: h3.code(e.secret) } }); assert.equal(v.status, 200, v.text);
    // the server setting: off by default, switched on from the page (audited)
    assert.deepEqual((await h3.adm("GET", "settings", { session: e.session })).json, { requirePhishingResistant: false, env: false, effective: false });
    assert.equal((await h3.adm("PUT", "settings", { session: e.session, body: { requirePhishingResistant: "yes" } })).status, 400);
    const on = await h3.adm("PUT", "settings", { session: e.session, body: { requirePhishingResistant: true } }); assert.equal(on.json.effective, true);
    assert.equal(h3.db().settings.requirePhishingResistant, true);
    assert.ok(h3.log().some(x => x.event === "admin.policy" && x.scope === "server" && x.value === true));
    // step-ups now refuse TOTP: new recovery codes and a new passkey need the passkey
    h3.tick(30000);
    const rc = await h3.adm("POST", "recovery-codes", { session: e.session, body: { code: h3.code(e.secret) } }); assert.equal(rc.status, 403); assert.equal(rc.json.code, "phishing_resistant_required");
    const rc2 = await h3.adm("POST", "recovery-codes", { session: e.session, body: { assertion: await h3.assert(e.session, key, {}, true) } }); assert.equal(rc2.status, 200, rc2.text); assert.equal(rc2.json.recoveryCodes.length, 10);
    const tn = await h3.adm("POST", "totp/new", { session: e.session, body: { code: h3.code(e.secret, 1) } }); assert.equal(tn.json.code, "phishing_resistant_required", "replacing TOTP too");
    // switched off again: TOTP signs in
    assert.equal((await h3.adm("PUT", "settings", { session: e.session, body: { requirePhishingResistant: false } })).json.effective, false);
    h3.tick(60000);
    const l = await h3.login(); assert.equal((await h3.adm("POST", "login/mfa", { session: l.token, body: { code: h3.code(e.secret) } })).json.stage, "full");
    // per administrator: only alice is required
    const admins = await h3.adm("GET", "admins", { session: e.session }); const me = admins.json.admins.find(x => x.you);
    assert.equal(me.passkeys, 1); assert.equal(me.requirePhishingResistant, false); assert.equal(admins.json.policy.effective, false);
    assert.equal((await h3.adm("POST", "admins/" + me.id + "/policy", { session: e.session, body: { requirePhishingResistant: true } })).status, 200);
    assert.equal((await h3.adm("POST", "admins/nobody/policy", { session: e.session, body: { requirePhishingResistant: true } })).status, 404);
    h3.tick(60000);
    const l2 = await h3.login(); assert.equal((await h3.adm("POST", "login/mfa", { session: l2.token, body: { code: h3.code(e.secret) } })).json.code, "phishing_resistant_required");
    assert.ok(h3.log().some(x => x.event === "admin.policy" && x.scope === "admin" && x.target === "admin:" + me.id));
  } finally { await h3.close(); }
});

test("MW-09 the host's command line lists and removes passkeys", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mw-cli-"));
  const io = () => { const o = { lines: [], errs: [] }; o.io = { env: {}, out: s => o.lines.push(s), err: s => o.errs.push(s), readSecret: async () => PW }; return o; };
  try {
    const h = await start({ TRELLIS_SYNC_DATA_DIR: dir });
    let keys;
    try {
      const S = await h.boot(); const a = softKey(), b = softKey(), c = softKey();
      const F = (await h.register(S, a, { name: "Desk key" })).json.token;
      await h.register(F, b, { name: "Travel key", body: { assertion: await h.assert(F, a, {}, true) } });
      await h.register(F, c, { name: "Phone", body: { assertion: await h.assert(F, a, {}, true) } });
      keys = [a, b, c].map(k => k.credId.toString("base64url"));
      let o = io(); assert.equal(await CLI.main(["admin", "list", "--data-dir", dir], o.io), 0); assert.match(o.lines[0], /^alice\t3 passkey\(s\)\t10 recovery codes/);
      o = io(); assert.equal(await CLI.main(["admin", "passkeys", "alice", "--data-dir", dir], o.io), 0);
      assert.equal(o.lines.length, 3); assert.match(o.lines[0], new RegExp("^" + keys[0] + "\\tDesk key\\tdevice-bound key\\tadded 2026-12-04\\tlast used 2026-12-04"));
      o = io(); assert.equal(await CLI.main(["admin", "remove-passkey", "alice", keys[1].slice(0, 8), "--data-dir", dir], o.io), 0, o.errs.join(""));
      assert.match(o.lines[0], /1 passkey\(s\) of alice removed/);
      assert.equal((await h.adm("GET", "passkeys", { session: F })).status, 401, "the administrator is signed out");
      const l = await h.login(); assert.equal((await h.assert(l.token, b)).json.code, "bad_passkey", "the removed key no longer signs in");
      o = io(); assert.equal(await CLI.main(["admin", "remove-passkey", "alice", "Phone", "--data-dir", dir], o.io), 0);
      o = io(); assert.equal(await CLI.main(["admin", "remove-passkey", "alice", "nope", "--data-dir", dir], o.io), 1);
      o = io(); assert.equal(await CLI.main(["admin", "remove-passkey", "alice", "--data-dir", dir], o.io), 2, "which key must be said");
      o = io(); assert.equal(await CLI.main(["admin", "remove-passkey", "alice", "all", "--data-dir", dir], o.io), 0);
      assert.match(o.lines[0], /no second factor now/); assert.match(o.lines[0], /setup key administers this server again/);
      o = io(); assert.equal(await CLI.main(["admin", "passkeys", "alice", "--data-dir", dir], o.io), 0); assert.match(o.lines[0], /no passkeys/);
      assert.equal((await h.login()).stage, "enrol", "with no factor left, the next sign-in enrols again");
      const cli = h.log().filter(x => x.event === "admin.passkey-remove" && x.actor === "cli"); assert.equal(cli.length, 3); assert.equal(cli[0].via, "cli");
      // reset-mfa drops passkeys too
      const S2 = (await h.login()).token; await h.register(S2, softKey());
      o = io(); assert.equal(await CLI.main(["admin", "reset-mfa", "alice", "--data-dir", dir], o.io), 0);
      assert.deepEqual(h.db().admins[Object.keys(h.db().admins)[0]].passkeys, []);
    } finally { await h.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/* ---------- OIDC amr / acr against a local fake provider (as test/admin-oidc.test.js) ---------- */
const b64u = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const rsaIdp = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const idp = { codes: new Map(), auth: [] };
let idpServer, ISS;
before(async () => {
  idpServer = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const json = (s, o) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (u.pathname === "/.well-known/openid-configuration") return json(200, { issuer: ISS, authorization_endpoint: ISS + "/authorize", token_endpoint: ISS + "/token", jwks_uri: ISS + "/jwks" });
    if (u.pathname === "/jwks") return json(200, { keys: [Object.assign(rsaIdp.publicKey.export({ format: "jwk" }), { kid: "k1", alg: "RS256", use: "sig" })] });
    if (u.pathname === "/token" && req.method === "POST") {
      let body = ""; req.on("data", c => { body += c; }); req.on("end", () => {
        const f = new URLSearchParams(body); const c = idp.codes.get(f.get("code")); idp.codes.delete(f.get("code"));
        if (!c) return json(400, { error: "invalid_grant" });
        const now = Math.floor(Date.now() / 1000);
        const claims = Object.assign({ iss: ISS, aud: "trellis-admin", sub: "user-1", nonce: c.nonce, iat: now, exp: now + 300 }, c.claims);
        const input = b64u({ alg: "RS256", kid: "k1" }) + "." + b64u(claims);
        json(200, { id_token: input + "." + crypto.sign("sha256", Buffer.from(input), rsaIdp.privateKey).toString("base64url") });
      });
      return;
    }
    json(404, {});
  });
  await new Promise(r => idpServer.listen(0, "127.0.0.1", r));
  ISS = `http://127.0.0.1:${idpServer.address().port}`;
});
after(() => new Promise(r => idpServer.close(r)));
/** One single sign-on with claims → {status, text, cookie (the admin session cookie, if any), q (the authorization request)}. */
async function sso(h, claims) {
  const s = await fetch(h.base + "/admin/oidc/start", { redirect: "manual" });
  const loc = new URL(s.headers.get("location")); const q = Object.fromEntries(loc.searchParams);
  const bind = /trellis-oidc=([^;]+)/.exec(s.headers.get("set-cookie"))[1];
  const code = "c-" + crypto.randomBytes(6).toString("hex"); idp.codes.set(code, { nonce: q.nonce, claims });
  const cb = await fetch(h.base + `/admin/oidc/callback?code=${code}&state=${q.state}`, { redirect: "manual", headers: { Cookie: "trellis-oidc=" + bind } });
  const sc = cb.headers.getSetCookie().find(c => c.startsWith("trellis-admin="));
  return { status: cb.status, text: await cb.text(), cookie: sc ? sc.split(";")[0] : null, q };
}
const OIDC = { TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis-admin", TRELLIS_SYNC_OIDC_ALLOWED: "user-1", TRELLIS_SYNC_OIDC_ALLOW_HOSTS: "127.0.0.1" };

test("MW-10 OIDC: amr and acr are checked", async () => {
  // the pure check
  assert.equal(amrCheck({ amr: ["pwd"] }, {}, false), null, "nothing required");
  assert.equal(amrCheck({ amr: ["pwd", "otp"] }, {}, true), "amr", "the phishing-resistant default");
  for (const m of ["hwk", "swk", "phr", "phrh", "HWK"]) assert.equal(amrCheck({ amr: ["pwd", m] }, {}, true), null, m);
  assert.equal(amrCheck({ amr: [] }, {}, true), "amr", "no amr at all");
  assert.equal(amrCheck({ amr: ["mfa"] }, { oidcRequireAmr: ["mfa"] }, true), null, "a configured list replaces the default");
  assert.equal(amrCheck({ amr: ["hwk"] }, { oidcRequireAmr: ["mfa"] }, false), "amr");
  assert.equal(amrCheck({ amr: [], acr: "gold" }, { oidcRequireAcr: ["gold", "platinum"] }, true), null, "an ACR list alone replaces the amr default");
  assert.equal(amrCheck({ amr: ["hwk"], acr: "bronze" }, { oidcRequireAcr: ["gold"] }, false), "acr");
  // the server: the provider's MFA trusted, phishing-resistant MFA required
  const h = await start(Object.assign({ TRELLIS_SYNC_OIDC_ISSUER: ISS, TRELLIS_SYNC_OIDC_TRUST_MFA: "1", TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT: "1" }, OIDC), { now: Date.now() });
  try {
    const no = await sso(h, { amr: ["pwd", "otp"], acr: "1" });
    assert.equal(no.status, 403); assert.match(no.text, /\(amr\)/); assert.equal(no.cookie, null, "no session");
    assert.equal(no.q.acr_values, undefined, "no acr_values without an ACR list");
    const fail = h.log().find(x => x.event === "admin.signin" && x.result === "fail" && x.reason === "amr"); assert.ok(fail); assert.deepEqual(fail.amr, ["pwd", "otp"]);
    assert.ok(!fs.existsSync(path.join(h.dataDir, "_admin.json")) || Object.keys(h.db().admins).length === 0, "no account made for a refused sign-in");
    const none = await sso(h, {}); assert.equal(none.status, 403, "a provider that sends no amr");
    const yes = await sso(h, { amr: ["hwk", "pwd"], acr: "urn:x:gold" });
    assert.equal(yes.status, 200, yes.text); assert.ok(yes.cookie);
    const st = await h.api("GET", "/admin/api/state", { token: null, headers: { Cookie: yes.cookie } });
    assert.equal(st.json.session.stage, "full"); assert.deepEqual(st.json.session.idp, { amr: ["hwk", "pwd"], acr: "urn:x:gold" }); assert.deepEqual(st.json.session.amr, ["oidc", "mfa"]);
    const ok = h.log().find(x => x.event === "admin.signin" && x.result === "ok" && x.step === "oidc"); assert.deepEqual(ok.amr, ["hwk", "pwd"]); assert.equal(ok.acr, "urn:x:gold");
  } finally { await h.close(); }
  // without TRUST_MFA the provider is step one only: the default does not apply (step two enforces the policy)
  const h2 = await start(Object.assign({ TRELLIS_SYNC_OIDC_ISSUER: ISS, TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT: "1" }, OIDC), { now: Date.now() });
  try {
    const r = await sso(h2, { amr: ["pwd"] }); assert.equal(r.status, 200, r.text);
    assert.equal((await h2.api("GET", "/admin/api/state", { token: null, headers: { Cookie: r.cookie } })).json.session.stage, "enrol");
  } finally { await h2.close(); }
  // configured lists: REQUIRE_AMR always applies; REQUIRE_ACR is sent as acr_values and checked
  const h3 = await start(Object.assign({ TRELLIS_SYNC_OIDC_ISSUER: ISS, TRELLIS_SYNC_OIDC_REQUIRE_AMR: "mfa", TRELLIS_SYNC_OIDC_REQUIRE_ACR: "urn:x:gold,urn:x:platinum" }, OIDC), { now: Date.now() });
  try {
    const a = await sso(h3, { amr: ["pwd"], acr: "urn:x:gold" }); assert.equal(a.status, 403); assert.match(a.text, /\(amr\)/);
    assert.equal(a.q.acr_values, "urn:x:gold urn:x:platinum");
    const b = await sso(h3, { amr: ["pwd", "mfa"], acr: "urn:x:bronze" }); assert.equal(b.status, 403); assert.match(b.text, /\(acr\)/);
    const c = await sso(h3, { amr: ["mfa"], acr: "urn:x:platinum" }); assert.equal(c.status, 200, c.text);
    assert.ok(h3.log().some(x => x.event === "admin.signin" && x.reason === "acr"));
  } finally { await h3.close(); }
});

test("MW-11 an _admin.json from the base commit keeps working", async () => {
  const FIX = path.join(__dirname, "fixtures", "m-webauthn");
  const meta = JSON.parse(fs.readFileSync(path.join(FIX, "admin-373905c5.meta.json"), "utf8"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mw-upgrade-"));
  fs.copyFileSync(path.join(FIX, "admin-373905c5.json"), path.join(dir, "_admin.json"));
  const h = await start({ TRELLIS_SYNC_DATA_DIR: dir }, { now: meta.clock + 60e3 });
  try {
    const st0 = await h.adm("GET", "state"); assert.equal(st0.json.enrolled, true); assert.equal(st0.json.policy.effective, false);
    const old = await h.adm("GET", "audit", { session: meta.session }); assert.equal(old.status, 200, "a session made by the old version still works");
    assert.deepEqual((await h.adm("GET", "sessions", { session: meta.session })).json.sessions[0].amr, [], "an old session has no amr");
    h.tick(60e3);
    const l = await h.login("alice", meta.password); assert.equal(l.stage, "mfa");
    const m = await h.adm("POST", "login/mfa", { session: l.token, body: { code: h.code(meta.secret) } }); assert.equal(m.status, 200, m.text); assert.equal(m.json.stage, "full");
    const F = m.json.token;
    const v = await h.register(F, softKey(), { body: { code: h.code(meta.secret, 1) } }); assert.equal(v.status, 200, v.text);
    const l2 = await h.login("alice", meta.password); const r = await h.adm("POST", "login/mfa", { session: l2.token, body: { recovery: meta.recovery } }); assert.equal(r.json.stage, "full", "old recovery codes work");
    const bob = await h.login("bob", "another long password"); assert.equal(bob.stage, "enrol", "the old admin without a factor enrols");
    const admins = await h.adm("GET", "admins", { session: F }); assert.deepEqual(admins.json.admins.map(x => [x.name, x.passkeys, x.totp]), [["alice", 1, true], ["bob", 0, false]]);
  } finally { await h.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
