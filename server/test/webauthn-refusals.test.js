"use strict";
/* Characterisation of src/webauthn.js's refusals (audit A7): one test per WebAuthnError code, each checking every place
   that code is thrown with its exact message, so a later refactor of the checks (their order included) shows up here.
   Driven by the software authenticator in test/webauthn-soft.js; no admin routes, no state files. The HTTP-level refusals
   (sessions, audit lines, lock-out) are in test/admin-webauthn.test.js MW-04 / MW-05.

   WAR-01 cbor              WAR-06 type               WAR-11 user_verification
   WAR-02 auth_data         WAR-07 challenge          WAR-12 attestation
   WAR-03 key               WAR-08 origin             WAR-13 signature
   WAR-04 format            WAR-09 rp_id              WAR-14 clone
   WAR-05 client_data       WAR-10 user_presence      WAR-15 the codes above are every code the module throws
   Run: cd server && node --test test/webauthn-refusals.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const W = require("../src/webauthn");
const { cbor, softKey } = require("./webauthn-soft");

const RP = "trellis.test", ORIGIN = "https://trellis.test";
const OPTS = { challenge: "c-" + "a".repeat(40), rp: { id: RP }, rpId: RP, user: { id: "dXNlcg" } };
const ES = softKey({ alg: -7 });
const sha = b => crypto.createHash("sha256").update(b).digest();
const b64u = b => Buffer.from(b).toString("base64url");

/** A registration as verifyRegistration takes it, from the soft key's create() with tweaks t; o: option overrides. */
const reg = (t = {}, o = {}) => { const c = ES.create(OPTS, ORIGIN, t); return Object.assign({ attestationObject: c.response.attestationObject, clientDataJSON: c.response.clientDataJSON, id: c.id, challenge: OPTS.challenge, origins: [ORIGIN], rpId: RP }, o); };
/** The stored credential of ES (as verifyRegistration returns it). */
const stored = () => { const r = W.verifyRegistration(reg()); return { spki: r.spki, alg: r.alg, signCount: r.signCount }; };
/** An assertion as verifyAssertion takes it. */
const asr = (t = {}, o = {}) => { const g = ES.get(OPTS, ORIGIN, t); return Object.assign({ authenticatorData: g.response.authenticatorData, clientDataJSON: g.response.clientDataJSON, signature: g.response.signature, challenge: OPTS.challenge, origins: [ORIGIN], rpId: RP, credential: stored() }, o); };
/** A clientDataJSON (base64url) from an object or raw text. */
const cdj = v => b64u(Buffer.from(typeof v === "string" ? v : JSON.stringify(v)));
/** Authenticator data bytes: RP hash, flags, counter, then extra bytes. */
const adOf = (flags, extra = Buffer.alloc(0), rp = RP) => Buffer.concat([sha(Buffer.from(rp)), Buffer.from([flags]), Buffer.alloc(4), extra]);
/** Assert fn throws WebAuthnError with this code and message. */
const refuses = (fn, code, message) => assert.throws(fn, e => { assert.ok(e instanceof W.WebAuthnError, "a WebAuthnError"); assert.equal(e.code, code); assert.equal(e.message, message); return true; });

test("WAR-01 cbor: every decoder refusal has code cbor; a bad attestation object reaches it", () => {
  const cases = [
    [Buffer.from([0x9f, 0xff]), "CBOR: indefinite lengths are not allowed"],
    [Buffer.from([0x1c]), "CBOR: reserved additional information"],
    [Buffer.from([0x19, 0x01]), "CBOR: truncated"],
    [Buffer.alloc(0), "CBOR: truncated"],
    [Buffer.from([0x1b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), "CBOR: integer too large"],
    [Buffer.from([0xf7]), "CBOR: unsupported simple value or float"],
    [Buffer.from([0xc0, 0x00]), "CBOR: tags are not allowed"],
    [Buffer.from([0x45, 0x00]), "CBOR: truncated string"],
    [Buffer.from([0x61, 0xff]), "CBOR: text is not UTF-8"],
    [Buffer.from([0x85, 0x00]), "CBOR: array longer than the input"],
    [Buffer.from([0xa2, 0x00, 0x00]), "CBOR: map longer than the input"],
    [Buffer.from([0xa1, 0x80, 0x00]), "CBOR: map keys must be integers or text"],
    [Buffer.from([0xa2, 0x01, 0x00, 0x01, 0x00]), "CBOR: duplicate map key"],
    [Buffer.from([0x00, 0x00]), "CBOR: bytes left after the item"],
    [Buffer.from(Array(18).fill(0x81).concat([0x00])), "CBOR: nested too deeply"],
  ];
  for (const [buf, msg] of cases) refuses(() => W.cborDecode(buf), "cbor", msg);
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: b64u(Buffer.from([0xc0, 0x00])) })), "cbor", "CBOR: tags are not allowed");
});

test("WAR-02 auth_data: short, malformed attested data or extensions, leftovers, BS without BE, no credential", () => {
  const cose = cbor(ES.cose), id = Buffer.alloc(16, 7), len = n => { const l = Buffer.alloc(2); l.writeUInt16BE(n); return l; };
  const at = (body) => adOf(0x45, body); // UP | UV | AT
  const cases = [
    [Buffer.alloc(36), "authenticator data: too short"],
    [at(Buffer.alloc(17)), "authenticator data: attested credential data is short"],
    [at(Buffer.concat([Buffer.alloc(16), len(0)])), "authenticator data: bad credential id length"],
    [at(Buffer.concat([Buffer.alloc(16), len(1024), Buffer.alloc(1024)])), "authenticator data: bad credential id length"],
    [at(Buffer.concat([Buffer.alloc(16), len(16), id, Buffer.from([0xc0])])), "authenticator data: the public key does not decode"],
    [at(Buffer.concat([Buffer.alloc(16), len(16), id, cbor([1])])), "authenticator data: the public key is not a COSE map"],
    [adOf(0x85, Buffer.from([0xc0])), "authenticator data: the extensions do not decode"],
    [adOf(0x85, cbor([1])), "authenticator data: the extensions are not a map"],
    [adOf(0x05, Buffer.from([0])), "authenticator data: bytes left over"],
    [at(Buffer.concat([Buffer.alloc(16), len(16), id, cose, Buffer.from([0])])), "authenticator data: bytes left over"],
  ];
  for (const [buf, msg] of cases) refuses(() => W.parseAuthData(buf), "auth_data", msg);
  // through the ceremonies: BS without BE (checkFlags), and a registration without attested credential data
  const noAt = cbor(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", adOf(0x05)]]));
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: b64u(noAt) })), "auth_data", "no attested credential data");
  const bs = cbor(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", adOf(0x15)]]));
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: b64u(bs) })), "auth_data", "backup state set without backup eligibility");
});

test("WAR-03 key: COSE keys outside ES256 / RS256, and a stored credential that cannot be used", () => {
  const xy = Buffer.alloc(32, 1);
  refuses(() => W.coseKey({}), "key", "public key: not a COSE map");
  refuses(() => W.coseKey(new Map([[1, 2], [3, -7], [-1, 2], [-2, xy], [-3, xy]])), "key", "public key: only P-256 EC2 keys are accepted");
  refuses(() => W.coseKey(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.alloc(31)], [-3, xy]])), "key", "public key: only P-256 EC2 keys are accepted");
  refuses(() => W.coseKey(new Map([[1, 3], [3, -257], [-1, Buffer.alloc(255, 1)], [-2, Buffer.from([1, 0, 1])]])), "key", "public key: RSA keys must be 2048 bits or more");
  refuses(() => W.coseKey(new Map([[1, 2], [3, -35]])), "key", "public key: only ES256 (EC2 P-256) and RS256 (RSA) keys are accepted");
  refuses(() => W.coseKey(new Map([[1, 2], [3, -7], [-1, 1], [-2, xy], [-3, xy]])), "key", "public key: it cannot be imported"); // not a point on the curve
  refuses(() => W.verifyAssertion(asr({}, { credential: null })), "key", "unknown credential algorithm");
  refuses(() => W.verifyAssertion(asr({}, { credential: { alg: -35, spki: "x" } })), "key", "unknown credential algorithm");
  refuses(() => W.verifyAssertion(asr({}, { credential: { alg: -7, spki: "AAAA" } })), "key", "the stored public key cannot be read");
});

test("WAR-04 format: fields that are not base64url, and a credential id that does not match", () => {
  refuses(() => W.verifyRegistration(reg({}, { clientDataJSON: "not base64!" })), "format", "clientDataJSON must be base64url");
  refuses(() => W.verifyRegistration(reg({}, { clientDataJSON: 42 })), "format", "clientDataJSON must be base64url");
  refuses(() => W.verifyRegistration(reg({}, { clientDataJSON: "A".repeat(65537) })), "format", "clientDataJSON must be base64url");
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: "%%" })), "format", "attestationObject must be base64url");
  refuses(() => W.verifyRegistration(reg({}, { id: "a b" })), "format", "id must be base64url");
  refuses(() => W.verifyRegistration(reg({}, { id: b64u(Buffer.alloc(32, 9)) })), "format", "the credential id does not match the authenticator data");
  refuses(() => W.verifyAssertion(asr({}, { authenticatorData: "**" })), "format", "authenticatorData must be base64url");
  refuses(() => W.verifyAssertion(asr({}, { signature: "**" })), "format", "signature must be base64url");
});

test("WAR-05 client_data: clientDataJSON that does not parse or is not an object", () => {
  refuses(() => W.verifyRegistration(reg({}, { clientDataJSON: cdj("{") })), "client_data", "clientDataJSON does not parse");
  refuses(() => W.verifyRegistration(reg({}, { clientDataJSON: b64u(Buffer.from([0xff, 0xfe])) })), "client_data", "clientDataJSON does not parse");
  refuses(() => W.verifyRegistration(reg({}, { clientDataJSON: cdj("null") })), "client_data", "clientDataJSON is not an object");
  refuses(() => W.verifyAssertion(asr({}, { clientDataJSON: cdj("7") })), "client_data", "clientDataJSON is not an object");
});

test("WAR-06 type: a get where a create is expected and the other way round", () => {
  refuses(() => W.verifyRegistration(reg({ type: "webauthn.get" })), "type", "clientDataJSON type must be webauthn.create");
  refuses(() => W.verifyAssertion(asr({ type: "webauthn.create" })), "type", "clientDataJSON type must be webauthn.get");
});

test("WAR-07 challenge: another challenge, a missing expected one, a longer one", () => {
  const msg = "the challenge does not match this request (expired, used, or from another session)";
  refuses(() => W.verifyRegistration(reg({ challenge: "c-" + "b".repeat(40) })), "challenge", msg);
  refuses(() => W.verifyRegistration(reg({}, { challenge: "" })), "challenge", msg);
  refuses(() => W.verifyRegistration(reg({}, { challenge: undefined })), "challenge", msg);
  refuses(() => W.verifyAssertion(asr({ challenge: OPTS.challenge + "x" })), "challenge", msg);
});

test("WAR-08 origin: an origin not allowed, no allowed origins, a cross-origin frame", () => {
  const msg = "the page's origin is not one this server accepts (TRELLIS_SYNC_ADMIN_ORIGIN)";
  refuses(() => W.verifyRegistration(reg({ origin: "https://evil.test" })), "origin", msg);
  refuses(() => W.verifyRegistration(reg({}, { origins: undefined })), "origin", msg);
  refuses(() => W.verifyAssertion(asr({ origin: "http://trellis.test" })), "origin", msg);
  const cross = cdj({ type: "webauthn.create", challenge: OPTS.challenge, origin: ORIGIN, crossOrigin: true });
  refuses(() => W.verifyRegistration(reg({}, { clientDataJSON: cross })), "origin", "a cross-origin frame is not accepted");
});

test("WAR-09 rp_id: a credential for another site", () => {
  refuses(() => W.verifyRegistration(reg({ rpId: "evil.test" })), "rp_id", "the credential is for another site (RP id)");
  refuses(() => W.verifyAssertion(asr({ rpId: "evil.test" })), "rp_id", "the credential is for another site (RP id)");
});

test("WAR-10 user_presence: UP not set", () => {
  refuses(() => W.verifyRegistration(reg({ up: false })), "user_presence", "the authenticator did not confirm a user was present");
  refuses(() => W.verifyAssertion(asr({ up: false })), "user_presence", "the authenticator did not confirm a user was present");
});

test("WAR-11 user_verification: UV not set while required (the default); accepted when not required", () => {
  const msg = "the authenticator did not verify the user (PIN or biometrics); this server requires it";
  refuses(() => W.verifyRegistration(reg({ uv: false })), "user_verification", msg);
  refuses(() => W.verifyAssertion(asr({ uv: false })), "user_verification", msg);
  assert.equal(W.verifyRegistration(reg({ uv: false }, { requireUv: false })).uv, false);
});

test("WAR-12 attestation: not a map, missing parts, a none statement that is not empty", () => {
  const att = m => b64u(cbor(m));
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: att([1]) })), "attestation", "the attestation object is not a map");
  const ad = ES.authData({ rpId: RP, attested: true });
  const lacks = "the attestation object lacks fmt, attStmt or authData";
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: att(new Map([["attStmt", new Map()], ["authData", ad]])) })), "attestation", lacks);
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: att(new Map([["fmt", ""], ["attStmt", new Map()], ["authData", ad]])) })), "attestation", lacks);
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: att(new Map([["fmt", "x".repeat(33)], ["attStmt", new Map()], ["authData", ad]])) })), "attestation", lacks);
  refuses(() => W.verifyRegistration(reg({}, { attestationObject: att(new Map([["fmt", "none"], ["attStmt", {}], ["authData", "text"]])) })), "attestation", lacks);
  refuses(() => W.verifyRegistration(reg({ attStmt: new Map([["x", 1]]) })), "attestation", "attestation \"none\" must have an empty statement");
});

test("WAR-13 signature: a broken signature, and a signature by another key", () => {
  refuses(() => W.verifyAssertion(asr({ badSig: true })), "signature", "the signature does not verify");
  const other = softKey({ alg: -7 }); const g = other.get(OPTS, ORIGIN);
  refuses(() => W.verifyAssertion(asr({}, { signature: g.response.signature })), "signature", "the signature does not verify");
});

test("WAR-14 clone: a counter that did not go up, with both counts non-zero; zero counters pass", () => {
  const cred = Object.assign(stored(), { signCount: 5 });
  assert.throws(() => W.verifyAssertion(asr({ count: 5 }, { credential: cred })), e => e.code === "clone" && e.message === "the authenticator's signature counter went backwards: the key may have been copied" && e.stored === 5 && e.got === 5);
  assert.throws(() => W.verifyAssertion(asr({ count: 3 }, { credential: cred })), e => e.code === "clone" && e.got === 3);
  assert.equal(W.verifyAssertion(asr({ count: 0 }, { credential: cred })).signCount, 0, "an authenticator without a counter");
  assert.equal(W.verifyAssertion(asr({ count: 6 }, { credential: cred })).signCount, 6);
});

test("WAR-15 every WebAuthnError code in src/webauthn.js has a test above", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "webauthn.js"), "utf8");
  const codes = new Set([...src.matchAll(/new WebAuthnError\("([a-z_]+)"/g)].map(m => m[1]));
  const tested = ["cbor", "auth_data", "key", "format", "client_data", "type", "challenge", "origin", "rp_id", "user_presence", "user_verification", "attestation", "signature", "clone"];
  assert.deepEqual([...codes].sort(), tested.slice().sort());
});
