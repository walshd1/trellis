"use strict";
/* A software WebAuthn authenticator for tests and the fuzzer (package m-webauthn): node:crypto ES256 / RS256 keys building
 * authenticator data, attestation objects ("none" by default, any fmt / statement on request), clientDataJSON and
 * assertions, with per-call tweaks (origin, RP id, challenge, type, UP / UV flags, counter, a broken signature, another id).
 * Never a real authenticator or real credentials. API: cbor(value) -> Buffer (a minimal encoder: integers, byte and text
 * strings, arrays, maps, false / true / null); softKey({alg, be, counter}) -> {credId, cose, authData(), create(options,
 * origin, tweaks), get(options, origin, tweaks)}. Used by test/admin-webauthn.test.js and scripts/fuzz/targets/webauthn.js. */
const crypto = require("node:crypto");
const sha = b => crypto.createHash("sha256").update(b).digest();

/** CBOR for a value (test side only). */
function cbor(v) {
  const head = (major, n) => {
    if (n < 24) return Buffer.from([(major << 5) | n]);
    if (n < 256) return Buffer.from([(major << 5) | 24, n]);
    if (n < 65536) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b; }
    const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(n, 1); return b;
  };
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === "string") { const b = Buffer.from(v, "utf8"); return Buffer.concat([head(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(cbor)]);
  if (v === false) return Buffer.from([0xf4]); if (v === true) return Buffer.from([0xf5]); if (v === null) return Buffer.from([0xf6]);
  const entries = v instanceof Map ? [...v.entries()] : Object.entries(v);
  return Buffer.concat([head(5, entries.length), ...entries.flatMap(([k, x]) => [cbor(k), cbor(x)])]);
}

/** A WebAuthn authenticator in software: one credential (ES256 or RS256), its counter, flags chosen per call. */
function softKey({ alg = -7, be = false, counter = true } = {}) {
  const kp = alg === -7 ? crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }) : crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = kp.publicKey.export({ format: "jwk" });
  const cose = alg === -7 ? new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]) : new Map([[1, 3], [3, -257], [-1, Buffer.from(jwk.n, "base64url")], [-2, Buffer.from(jwk.e, "base64url")]]);
  const k = { alg, kp, cose, credId: crypto.randomBytes(32), count: 0, be, userHandle: null };
  /** Authenticator data: rpIdHash ‖ flags ‖ counter (‖ attested credential data). */
  k.authData = ({ rpId, up = true, uv = true, attested = false, count = 0, bs = false }) => {
    const flags = (up ? 1 : 0) | (uv ? 4 : 0) | (k.be ? 8 : 0) | (bs ? 16 : 0) | (attested ? 0x40 : 0);
    const c = Buffer.alloc(4); c.writeUInt32BE(count >>> 0);
    const parts = [sha(Buffer.from(rpId)), Buffer.from([flags]), c];
    if (attested) { const l = Buffer.alloc(2); l.writeUInt16BE(k.credId.length); parts.push(Buffer.alloc(16), l, k.credId, cbor(k.cose)); }
    return Buffer.concat(parts);
  };
  const cdj = (type, challenge, origin, extra = {}) => Buffer.from(JSON.stringify(Object.assign({ type, challenge, origin, crossOrigin: false }, extra)));
  /** navigator.credentials.create: the credential as the page sends it. o: the server's options; t: tweaks. */
  k.create = (o, origin, t = {}) => {
    k.userHandle = o.user && o.user.id;
    const ad = k.authData({ rpId: t.rpId || o.rp.id, uv: t.uv !== false, up: t.up !== false, attested: true, count: 0 });
    const att = cbor(new Map([["fmt", t.fmt || "none"], ["attStmt", t.attStmt || new Map()], ["authData", ad]]));
    return { id: k.credId.toString("base64url"), rawId: k.credId.toString("base64url"), type: "public-key", response: { clientDataJSON: cdj(t.type || "webauthn.create", t.challenge || o.challenge, t.origin || origin).toString("base64url"), attestationObject: att.toString("base64url"), transports: ["usb", "nfc"] } };
  };
  /** navigator.credentials.get: an assertion over the server's challenge. */
  k.get = (o, origin, t = {}) => {
    if (counter && t.count === undefined) k.count++;
    const ad = k.authData({ rpId: t.rpId || o.rpId, uv: t.uv !== false, up: t.up !== false, count: t.count !== undefined ? t.count : counter ? k.count : 0 });
    const c = cdj(t.type || "webauthn.get", t.challenge || o.challenge, t.origin || origin);
    const data = Buffer.concat([ad, sha(c)]);
    let sig = crypto.sign("sha256", data, k.alg === -7 ? { key: kp.privateKey, dsaEncoding: "der" } : kp.privateKey);
    if (t.badSig) { sig = Buffer.from(sig); sig[sig.length - 3] ^= 0x55; }
    return { id: (t.id || k.credId).toString("base64url"), rawId: k.credId.toString("base64url"), type: "public-key", response: { clientDataJSON: c.toString("base64url"), authenticatorData: ad.toString("base64url"), signature: sig.toString("base64url"), userHandle: k.userHandle } };
  };
  return k;
}

module.exports = { cbor, softKey };
