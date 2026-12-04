/* Fuzz target "webauthn": server/src/webauthn.js — the CBOR decoder, authenticator data, COSE keys and the registration
 * and assertion checks of the admin passkeys (package m-webauthn). A genuine registration ("none" and "packed") and a
 * genuine assertion (ES256 and RS256) are made once by the test suite's software authenticator (server/test/webauthn-soft.js);
 * each input tampers with one part (the attestation object, the authenticator data, clientDataJSON, the signature, or raw
 * CBOR) through the seeded byte / text mutators.
 * Inputs {k, part, alg} (k seeds the tampering); generated.
 * Properties: nothing throws but a WebAuthnError with a known code (never a TypeError or RangeError); the genuine inputs
 * verify; an accepted registration names the credential id and key its authenticator data carries; an accepted assertion
 * has exactly the genuine authenticator data and clientDataJSON (both are under the signature); decoded CBOR is plain data.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const crypto = require("node:crypto");
const WA = require("../../../server/src/webauthn.js");
const { softKey } = require("../../../server/test/webauthn-soft.js");
const M = require("../lib/mutate.js");
const { rngFor } = require("../lib/rng.js");
const { assert } = require("../lib/check.js");

const CODES = new Set(["cbor", "auth_data", "key", "format", "client_data", "type", "challenge", "origin", "rp_id", "user_presence", "user_verification", "attestation", "signature", "clone"]);
const RP = "sync.example", ORIGIN = "https://sync.example";
let READY = null;
/** Genuine ceremonies for one ES256 and one RS256 key: {reg, regPacked, asr, cred, opts} per alg. */
function setup() {
  const out = {};
  for (const alg of [-7, -257]) {
    const k = softKey({ alg });
    const ro = { rp: { id: RP }, user: { id: "dXNlcg" }, challenge: WA.challenge() };
    const reg = k.create(ro, ORIGIN), regPacked = k.create(ro, ORIGIN, { fmt: "packed", attStmt: new Map([["alg", alg], ["sig", Buffer.alloc(64, 3)]]) });
    const v = WA.verifyRegistration({ attestationObject: reg.response.attestationObject, clientDataJSON: reg.response.clientDataJSON, id: reg.rawId, challenge: ro.challenge, origins: [ORIGIN], rpId: RP });
    const ao = { rpId: RP, challenge: WA.challenge() };
    const asr = k.get(ao, ORIGIN);
    const cred = { spki: v.spki, alg: v.alg, signCount: 0 };
    WA.verifyAssertion({ authenticatorData: asr.response.authenticatorData, clientDataJSON: asr.response.clientDataJSON, signature: asr.response.signature, challenge: ao.challenge, origins: [ORIGIN], rpId: RP, credential: cred });
    out[alg] = { reg, regPacked, ro, asr, ao, cred, v };
  }
  return out;
}
const PARTS = ["att", "attPacked", "regCdj", "authData", "asrCdj", "sig", "cbor"];
const B = s => Buffer.from(s, "base64url");
const sha = b => crypto.createHash("sha256").update(b).digest();
const u = b => Buffer.from(b).toString("base64url");
/** A known refusal: a WebAuthnError with one of the documented codes. */
function refused(e) { assert(e instanceof WA.WebAuthnError && CODES.has(e.code), `only WebAuthnError with a known code is thrown, not ${e && e.name}: ${e && (e.code || e.message)}`); }
/** Decoded CBOR holds only numbers, strings, booleans, null, Buffers, arrays and Maps. */
function plainCbor(v, d = 0) {
  assert(d < 40, "CBOR nesting stays bounded");
  if (v === null || ["number", "string", "boolean"].includes(typeof v) || Buffer.isBuffer(v)) return;
  if (Array.isArray(v)) return v.forEach(x => plainCbor(x, d + 1));
  assert(v instanceof Map, "CBOR gives Maps, arrays and scalars only");
  for (const [k, x] of v) { assert(typeof k === "number" || typeof k === "string", "map keys are numbers or text"); plainCbor(x, d + 1); }
}

module.exports = {
  ci: 600,
  corpus: () => [],
  generate(rng) { return { k: rng.int(2 ** 31), part: rng.pick(PARTS), alg: rng.pick([-7, -257]) }; },
  run(x) {
    READY = READY || setup();
    const S = READY[x.alg], rng = rngFor(x.k, "webauthn", 0);
    const bytes = b => Buffer.from(M.mutateBytes(rng, new Uint8Array(b), [new Uint8Array(B(S.reg.response.attestationObject))]));
    if (x.part === "cbor") {
      const src = rng.pick([B(S.reg.response.attestationObject), B(S.asr.response.authenticatorData).subarray(37), Buffer.from("a3010203820405a1616166", "hex")]);
      let v; try { v = WA.cborDecode(bytes(src)); } catch (e) { return refused(e); }
      return plainCbor(v);
    }
    if (x.part === "att" || x.part === "attPacked" || x.part === "regCdj") {
      const reg = x.part === "attPacked" ? S.regPacked : S.reg;
      let att = B(reg.response.attestationObject), cdj = B(reg.response.clientDataJSON);
      if (x.part === "regCdj") cdj = rng.chance(0.5) ? bytes(cdj) : Buffer.from(M.mutateText(rng, cdj.toString("utf8"), [S.ro.challenge, ORIGIN, "webauthn.create"]));
      else att = bytes(att);
      let v;
      try { v = WA.verifyRegistration({ attestationObject: u(att), clientDataJSON: u(cdj), challenge: S.ro.challenge, origins: [ORIGIN], rpId: RP }); } catch (e) { return refused(e); }
      const ad = WA.parseAuthData(WA.cborDecode(att).get("authData"));
      assert(v.credId === u(ad.credId) && v.spki === WA.coseKey(ad.coseKey).spki, "an accepted registration names the credential its authenticator data carries");
      assert(v.attestation === (WA.cborDecode(att).get("fmt") === "none" ? "none" : "unverified"), "only fmt none counts as attestation none");
      return;
    }
    let ad = B(S.asr.response.authenticatorData), cdj = B(S.asr.response.clientDataJSON), sig = B(S.asr.response.signature);
    if (x.part === "authData") ad = bytes(ad);
    if (x.part === "asrCdj") cdj = rng.chance(0.5) ? bytes(cdj) : Buffer.from(M.mutateText(rng, cdj.toString("utf8"), [S.ao.challenge, ORIGIN, "webauthn.get"]));
    if (x.part === "sig") sig = bytes(sig);
    try { WA.verifyAssertion({ authenticatorData: u(ad), clientDataJSON: u(cdj), signature: u(sig), challenge: S.ao.challenge, origins: [ORIGIN], rpId: RP, credential: S.cred }); } catch (e) { return refused(e); }
    assert(crypto.timingSafeEqual(sha(ad), sha(B(S.asr.response.authenticatorData))) && crypto.timingSafeEqual(sha(cdj), sha(B(S.asr.response.clientDataJSON))), "an accepted assertion has the genuine signed data");
  },
};
