"use strict";
/**
 * WebAuthn (passkeys and security keys) for the server administrator's second factor (package m-webauthn; src/admin.js
 * uses it; docs/SECURITY-MODEL.md §4 "Server administration"; docs/OPERATIONS.md "Admin passkeys"). Node built-ins only:
 * node:crypto for hashes, key import and signature checks. No attestation trust store: attestation "none" is asked for.
 *
 * What is here, and only what WebAuthn needs:
 *  - a small CBOR decoder (RFC 8949): unsigned and negative integers, byte and text strings, arrays, maps (integer or text
 *    keys, no duplicates), false / true / null. Definite lengths only (CTAP2 canonical CBOR has no indefinite ones); tags,
 *    floats, undefined and reserved values are refused; nesting is capped at 16 levels and lengths are checked against the
 *    bytes left before anything is allocated. Errors are WebAuthnError {code: "cbor"}.
 *  - authenticator data (WebAuthn §6.1): RP id hash, flags (UP 0x01, UV 0x04, BE 0x08, BS 0x10, AT 0x40, ED 0x80), the
 *    signature counter, and when AT is set the attested credential data (AAGUID, credential id, COSE public key); the bytes
 *    must be used up exactly.
 *  - COSE keys (RFC 9053): EC2 P-256 with ES256 (-7), RSA (2048 bits or more) with RS256 (-257); anything else is refused.
 *  - verifyRegistration(): the attestation object (fmt "none" with an empty statement; any other fmt is accepted but its
 *    statement is not checked: the result says attestation "unverified"), clientDataJSON (type webauthn.create, the
 *    challenge, an allowed origin, never crossOrigin), the RP id hash, UP, UV when required, the credential id.
 *  - verifyAssertion(): clientDataJSON (type webauthn.get, challenge, origin), the RP id hash, UP, UV when required, the
 *    signature over authenticatorData ‖ SHA-256(clientDataJSON) with the stored key, and the signature counter (both counts
 *    non-zero and the new one not above the stored one: code "clone").
 *
 * API: cborDecode(buf) (whole buffer), cborDecodeFirst(buf, offset) → {value, end}, parseAuthData(buf), coseKey(map) →
 * {key, alg, spki}, verifyRegistration(opts), verifyAssertion(opts), challenge(), WebAuthnError, ALGS. Values are Buffers
 * (byte strings), strings, numbers, booleans, null, arrays and Maps. Tests: test/admin-webauthn.test.js (a software
 * authenticator), test/webauthn-refusals.test.js (every refusal code and message), fuzz target scripts/fuzz/targets/webauthn.js.
 */
const crypto = require("node:crypto");
const { safeJsonParse } = require("./security");

class WebAuthnError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
const ALGS = { ES256: -7, RS256: -257 };
const MAX_DEPTH = 16;
const sha256 = b => crypto.createHash("sha256").update(b).digest();
const b64u = b => Buffer.from(b).toString("base64url");
const FLAGS = { UP: 0x01, UV: 0x04, BE: 0x08, BS: 0x10, AT: 0x40, ED: 0x80 };
const utf8 = new TextDecoder("utf-8", { fatal: true });
// CBOR text strings decode to exactly their characters: a leading U+FEFF is kept (the default decoder drops it, so the text
// "\uFEFFfmt" read as "fmt"; found by the fuzz target scripts/fuzz/targets/cbor.js)
const utf8Exact = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/* ---------- CBOR ---------- */
/** One CBOR item of buf at offset → {value, end}; throws WebAuthnError("cbor") on anything outside the subset above. */
function cborDecodeFirst(buf, offset = 0, depth = 0) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const fail = m => { throw new WebAuthnError("cbor", "CBOR: " + m); };
  if (depth > MAX_DEPTH) fail("nested too deeply");
  let o = offset;
  if (o >= b.length) fail("truncated");
  const ib = b[o++], major = ib >> 5, ai = ib & 31;
  /** The head's argument (a length or a value) as a safe integer. */
  const arg = () => {
    if (ai < 24) return ai;
    const n = ai === 24 ? 1 : ai === 25 ? 2 : ai === 26 ? 4 : ai === 27 ? 8 : 0;
    if (!n) fail(ai === 31 ? "indefinite lengths are not allowed" : "reserved additional information");
    if (o + n > b.length) fail("truncated");
    let v;
    if (n === 8) { const big = b.readBigUInt64BE(o); if (big > BigInt(Number.MAX_SAFE_INTEGER)) fail("integer too large"); v = Number(big); }
    else v = b.readUIntBE(o, n);
    o += n; return v;
  };
  if (major === 7) {
    if (ai === 20) return { value: false, end: o };
    if (ai === 21) return { value: true, end: o };
    if (ai === 22) return { value: null, end: o };
    fail("unsupported simple value or float");
  }
  if (major === 6) fail("tags are not allowed");
  const n = arg();
  if (major === 0) return { value: n, end: o };
  if (major === 1) return { value: -1 - n, end: o };
  if (major === 2 || major === 3) {
    if (o + n > b.length) fail("truncated string");
    const raw = b.subarray(o, o + n); o += n;
    if (major === 2) return { value: Buffer.from(raw), end: o };
    let s; try { s = utf8Exact.decode(raw); } catch (e) { fail("text is not UTF-8"); }
    return { value: s, end: o };
  }
  if (major === 4) {
    if (n > b.length - o) fail("array longer than the input"); // each item takes at least one byte
    const out = [];
    for (let i = 0; i < n; i++) { const r = cborDecodeFirst(b, o, depth + 1); out.push(r.value); o = r.end; }
    return { value: out, end: o };
  }
  // major 5: a map
  if (n * 2 > b.length - o) fail("map longer than the input");
  const m = new Map();
  for (let i = 0; i < n; i++) {
    const k = cborDecodeFirst(b, o, depth + 1); o = k.end;
    if (typeof k.value !== "number" && typeof k.value !== "string") fail("map keys must be integers or text");
    if (m.has(k.value)) fail("duplicate map key");
    const v = cborDecodeFirst(b, o, depth + 1); o = v.end;
    m.set(k.value, v.value);
  }
  return { value: m, end: o };
}
/** A whole buffer holding exactly one CBOR item → its value. */
function cborDecode(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const r = cborDecodeFirst(b, 0, 0);
  if (r.end !== b.length) throw new WebAuthnError("cbor", "CBOR: bytes left after the item");
  return r.value;
}

/* ---------- authenticator data and COSE keys ---------- */
/**
 * Authenticator data → {rpIdHash, flags, up, uv, be, bs, signCount, aaguid?, credId?, coseKey? (Map), extensions?}.
 * Throws WebAuthnError("auth_data") when it is short, has bytes left over, or its parts do not decode.
 */
function parseAuthData(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const fail = m => { throw new WebAuthnError("auth_data", "authenticator data: " + m); };
  if (b.length < 37) fail("too short");
  const flags = b[32];
  const out = { rpIdHash: Buffer.from(b.subarray(0, 32)), flags, up: !!(flags & FLAGS.UP), uv: !!(flags & FLAGS.UV), be: !!(flags & FLAGS.BE), bs: !!(flags & FLAGS.BS), signCount: b.readUInt32BE(33) };
  let o = 37;
  if (flags & FLAGS.AT) {
    if (b.length < o + 18) fail("attested credential data is short");
    out.aaguid = Buffer.from(b.subarray(o, o + 16)); o += 16;
    const len = b.readUInt16BE(o); o += 2;
    if (len < 1 || len > 1023 || o + len > b.length) fail("bad credential id length");
    out.credId = Buffer.from(b.subarray(o, o + len)); o += len;
    let r; try { r = cborDecodeFirst(b, o); } catch (e) { fail("the public key does not decode"); }
    if (!(r.value instanceof Map)) fail("the public key is not a COSE map");
    out.coseKey = r.value; o = r.end;
  }
  if (flags & FLAGS.ED) {
    let r; try { r = cborDecodeFirst(b, o); } catch (e) { fail("the extensions do not decode"); }
    if (!(r.value instanceof Map)) fail("the extensions are not a map");
    out.extensions = r.value; o = r.end;
  }
  if (o !== b.length) fail("bytes left over");
  return out;
}
/** A COSE public key (Map) → {key: KeyObject, alg (-7 | -257), spki (DER, base64url)}; WebAuthnError("key") otherwise. */
function coseKey(m) {
  const fail = msg => { throw new WebAuthnError("key", "public key: " + msg); };
  if (!(m instanceof Map)) fail("not a COSE map");
  const kty = m.get(1), alg = m.get(3);
  let jwk;
  if (kty === 2 && alg === ALGS.ES256) {
    const x = m.get(-2), y = m.get(-3);
    if (m.get(-1) !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) fail("only P-256 EC2 keys are accepted");
    jwk = { kty: "EC", crv: "P-256", x: b64u(x), y: b64u(y) };
  } else if (kty === 3 && alg === ALGS.RS256) {
    const n = m.get(-1), e = m.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e) || n.length < 256 || n.length > 1024 || e.length < 1 || e.length > 8) fail("RSA keys must be 2048 bits or more");
    jwk = { kty: "RSA", n: b64u(n), e: b64u(e) };
  } else fail("only ES256 (EC2 P-256) and RS256 (RSA) keys are accepted");
  let key; try { key = crypto.createPublicKey({ key: jwk, format: "jwk" }); } catch (e) { fail("it cannot be imported"); }
  return { key, alg, spki: key.export({ type: "spki", format: "der" }).toString("base64url") };
}

/* ---------- ceremonies ---------- */
/** A fresh 32-byte challenge, base64url. */
const challenge = () => b64u(crypto.randomBytes(32));
/** Bytes from a base64url string (or a Buffer) → Buffer; WebAuthnError("format") when it is not one. */
function bytes(v, what) {
  if (Buffer.isBuffer(v)) return v;
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]*={0,2}$/.test(v) || v.length > 65536) throw new WebAuthnError("format", what + " must be base64url");
  return Buffer.from(v, "base64url");
}
/** clientDataJSON (bytes) checked for type, challenge and origin → the parsed object. */
function checkClientData(cdjBuf, { type, challenge: want, origins }) {
  let cd; try { cd = safeJsonParse(utf8.decode(cdjBuf)); } catch (e) { throw new WebAuthnError("client_data", "clientDataJSON does not parse"); }
  if (!cd || typeof cd !== "object") throw new WebAuthnError("client_data", "clientDataJSON is not an object");
  if (cd.type !== type) throw new WebAuthnError("type", `clientDataJSON type must be ${type}`);
  const got = Buffer.from(String(cd.challenge || "")), exp = Buffer.from(String(want || ""));
  if (!want || got.length !== exp.length || !crypto.timingSafeEqual(got, exp)) throw new WebAuthnError("challenge", "the challenge does not match this request (expired, used, or from another session)");
  if (typeof cd.origin !== "string" || !(origins || []).includes(cd.origin)) throw new WebAuthnError("origin", "the page's origin is not one this server accepts (TRELLIS_SYNC_ADMIN_ORIGIN)");
  if (cd.crossOrigin === true) throw new WebAuthnError("origin", "a cross-origin frame is not accepted");
  return cd;
}
/** The flags every ceremony needs: the RP id hash, user present, user verified when required, BS only with BE. */
function checkFlags(ad, rpId, requireUv) {
  const want = sha256(Buffer.from(String(rpId)));
  if (!crypto.timingSafeEqual(ad.rpIdHash, want)) throw new WebAuthnError("rp_id", "the credential is for another site (RP id)");
  if (!ad.up) throw new WebAuthnError("user_presence", "the authenticator did not confirm a user was present");
  if (requireUv && !ad.uv) throw new WebAuthnError("user_verification", "the authenticator did not verify the user (PIN or biometrics); this server requires it");
  if (ad.bs && !ad.be) throw new WebAuthnError("auth_data", "backup state set without backup eligibility");
}

/**
 * Check a registration (navigator.credentials.create). opts: {attestationObject, clientDataJSON, id? (the credential's
 * id as the browser gave it), challenge, origins: [...], rpId, requireUv}. → {credId (base64url), spki, alg, signCount,
 * uv, be, bs, fmt, attestation: "none" | "unverified", aaguid (hex)}.
 */
function verifyRegistration({ attestationObject, clientDataJSON, id, challenge: want, origins, rpId, requireUv = true }) {
  const cdj = bytes(clientDataJSON, "clientDataJSON");
  checkClientData(cdj, { type: "webauthn.create", challenge: want, origins });
  const att = cborDecode(bytes(attestationObject, "attestationObject"));
  if (!(att instanceof Map)) throw new WebAuthnError("attestation", "the attestation object is not a map");
  const fmt = att.get("fmt"), stmt = att.get("attStmt"), authData = att.get("authData");
  if (typeof fmt !== "string" || !fmt || fmt.length > 32 || !(stmt instanceof Map) || !Buffer.isBuffer(authData)) throw new WebAuthnError("attestation", "the attestation object lacks fmt, attStmt or authData");
  if (fmt === "none" && stmt.size !== 0) throw new WebAuthnError("attestation", "attestation \"none\" must have an empty statement");
  const ad = parseAuthData(authData);
  checkFlags(ad, rpId, requireUv);
  if (!ad.credId || !ad.coseKey) throw new WebAuthnError("auth_data", "no attested credential data");
  if (id != null && !crypto.timingSafeEqual(sha256(bytes(id, "id")), sha256(ad.credId))) throw new WebAuthnError("format", "the credential id does not match the authenticator data");
  const k = coseKey(ad.coseKey);
  return { credId: b64u(ad.credId), spki: k.spki, alg: k.alg, signCount: ad.signCount, uv: ad.uv, be: ad.be, bs: ad.bs, fmt, attestation: fmt === "none" ? "none" : "unverified", aaguid: ad.aaguid.toString("hex") };
}

/**
 * Check an assertion (navigator.credentials.get). opts: {authenticatorData, clientDataJSON, signature, challenge, origins,
 * rpId, requireUv, credential: {spki, alg, signCount}}. → {signCount, uv, be, bs}. A counter that did not go up (both
 * non-zero) throws WebAuthnError("clone") with .stored and .got.
 */
function verifyAssertion({ authenticatorData, clientDataJSON, signature, challenge: want, origins, rpId, requireUv = true, credential }) {
  const cdj = bytes(clientDataJSON, "clientDataJSON");
  checkClientData(cdj, { type: "webauthn.get", challenge: want, origins });
  const adBuf = bytes(authenticatorData, "authenticatorData");
  const ad = parseAuthData(adBuf);
  checkFlags(ad, rpId, requireUv);
  if (!credential || (credential.alg !== ALGS.ES256 && credential.alg !== ALGS.RS256)) throw new WebAuthnError("key", "unknown credential algorithm");
  let key; try { key = crypto.createPublicKey({ key: Buffer.from(String(credential.spki), "base64url"), format: "der", type: "spki" }); } catch (e) { throw new WebAuthnError("key", "the stored public key cannot be read"); }
  const sig = bytes(signature, "signature");
  const data = Buffer.concat([adBuf, sha256(cdj)]);
  let ok = false;
  try { ok = crypto.verify("sha256", data, credential.alg === ALGS.ES256 ? { key, dsaEncoding: "der" } : key, sig); } catch (e) { ok = false; }
  if (!ok) throw new WebAuthnError("signature", "the signature does not verify");
  const stored = Number(credential.signCount) || 0;
  if (stored > 0 && ad.signCount > 0 && ad.signCount <= stored) { const e = new WebAuthnError("clone", "the authenticator's signature counter went backwards: the key may have been copied"); e.stored = stored; e.got = ad.signCount; throw e; }
  return { signCount: ad.signCount, uv: ad.uv, be: ad.be, bs: ad.bs };
}

module.exports = { cborDecode, cborDecodeFirst, parseAuthData, coseKey, verifyRegistration, verifyAssertion, challenge, WebAuthnError, ALGS, FLAGS };
