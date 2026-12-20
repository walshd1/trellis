/* Fuzz target "cbor": structured inputs for server/src/webauthn.js (admin passkeys), next to the byte-mutation target
 * "webauthn". Two kinds of input:
 *   - "item": a generated CBOR item (every major type, canonical and non-canonical heads, lengths and integers at every
 *     boundary up to 2^64 - 1, declared lengths far beyond the bytes present, indefinite and reserved heads, tags, floats and
 *     simple values, invalid and BOM-led UTF-8, duplicate and non-scalar map keys, nesting up to thousands of levels), as is
 *     or with byte edits and trailing bytes. A differential check against the small reference decoder below (the same
 *     documented subset, written independently): cborDecode accepts exactly what the reference accepts, gives the same
 *     value, and refuses everything else with WebAuthnError {code: "cbor"}; it never takes longer than a bound per kB, and
 *     the value it gives never holds more bytes than the input (no allocation from a declared length).
 *   - "forge": an assertion built field by field: authenticator data (RP id hash, every flag combination, counters around
 *     the stored one, extensions, trailing bytes), clientDataJSON (type, challenge, origin, crossOrigin, JSON shapes) and a
 *     signature from the genuine key, another key of the same or the other algorithm, over other data, truncated or empty.
 *     An oracle written from the WebAuthn rules says which check must refuse it (client data, then authenticator data,
 *     flags, signature, counter); verifyAssertion must refuse with exactly that code, or accept exactly when nothing is wrong.
 * Inputs {kind: "item", k, mutate?, tail?, bytes?} | {kind: "forge", k, alg}; generated (bytes: a fixture's own item).
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const crypto = require("node:crypto");
const WA = require("../../../server/src/webauthn.js");
const M = require("../lib/mutate.js");
const { Rng } = require("../lib/rng.js");
const { assert } = require("../lib/check.js");

/* ---------- a CBOR writer for generated items (any head, canonical or not) ---------- */
/** A head: major type and argument, with the argument's width chosen (canonical = the shortest). */
function head(major, n, width) {
  const big = typeof n === "bigint" ? n : BigInt(n);
  const w = width != null ? width : big < 24n ? 0 : big < 256n ? 1 : big < 65536n ? 2 : big < 4294967296n ? 4 : 8;
  if (w === 0) return Buffer.from([(major << 5) | Number(big)]);
  const b = Buffer.alloc(1 + w); b[0] = (major << 5) | { 1: 24, 2: 25, 4: 26, 8: 27 }[w];
  if (w === 8) b.writeBigUInt64BE(big, 1); else b.writeUIntBE(Number(big), 1, w);
  return b;
}
const BOUND = [0n, 1n, 23n, 24n, 255n, 256n, 65535n, 65536n, 4294967295n, 4294967296n, 9007199254740991n, 9007199254740992n, 18446744073709551615n];
/** A generated item's bytes (depth-limited by budget). */
function item(r, depth = 0) {
  const pick = r.int(depth > 6 ? 8 : 15);
  const canon = r.chance(0.8) ? null : r.pick([1, 2, 4, 8]); // a non-canonical head now and then: allowed by this decoder
  const fits = (n, w) => w == null || w === 8 || n < 2n ** BigInt(8 * w);
  const num = () => { const n = r.chance(0.5) ? BigInt(r.int(100000)) : r.pick(BOUND); return n; };
  const H = (major, n) => head(major, n, fits(n, canon) && !(canon == null) ? canon : null);
  switch (pick) {
    case 0: case 1: return H(0, num());
    case 2: return H(1, num());
    case 3: { const b = Buffer.from(Array.from({ length: r.pick([0, 1, 5, 32, 300]) }, () => r.int(256))); return Buffer.concat([H(2, BigInt(b.length)), b]); }
    case 4: { const t = r.pick(["", "fmt", "none", "authData", "﻿fmt", "﻿", "é", "😀", "a".repeat(300)]); const b = Buffer.from(t, "utf8"); return Buffer.concat([H(3, BigInt(b.length)), b]); }
    case 5: { const b = Buffer.from(r.pick([[0xff], [0xc0, 0x80], [0xed, 0xa0, 0x80], [0xe2, 0x82], [0xf4, 0x90, 0x80, 0x80], [0xef, 0xbb, 0xbf]])); return Buffer.concat([H(3, BigInt(b.length)), b]); } // invalid or BOM-only UTF-8
    case 6: return Buffer.from([r.pick([0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0x10, 0xf9, 0xfa, 0xfb, 0xfc, 0xfd, 0xfe, 0xff, 0x1c, 0x1f, 0x5f, 0x7f, 0x9f, 0xbf, 0xc1, 0xd8])].concat(Array.from({ length: r.int(9) }, () => r.int(256))));
    case 7: { const major = r.pick([2, 3, 4, 5]); return Buffer.concat([head(major, r.pick(BOUND.slice(7)), r.chance(0.5) ? null : 8), Buffer.alloc(r.int(16))]); } // a huge declared length
    case 8: case 9: { const n = r.int(5); return Buffer.concat([H(4, BigInt(n)), ...Array.from({ length: n }, () => item(r, depth + 1))]); }
    case 10: case 11: {
      const n = r.int(4), parts = [H(5, BigInt(n))], keys = [];
      for (let i = 0; i < n; i++) {
        const k = r.chance(0.15) && keys.length ? r.pick(keys) : r.chance(0.1) ? item(r, depth + 1) : r.chance(0.5) ? head(0, BigInt(r.int(30))) : Buffer.concat([head(3, 3n), Buffer.from(r.pick(["fmt", "alg", "sig", "x5c"]))]);
        keys.push(k); parts.push(k, item(r, depth + 1));
      }
      return Buffer.concat(parts);
    }
    case 12: { const d = r.pick([15, 16, 17, 18, 100, 5000]), open = r.chance(0.5) ? 0x81 : 0xa1; return Buffer.from(Array.from({ length: d }, () => (open === 0x81 ? [0x81] : [0xa1, 0x01])).flat().concat([0x00])); } // deep nesting
    case 13: return Buffer.concat([head(6, BigInt(r.int(30))), item(r, depth + 1)]); // a tag
    default: return Buffer.from([0xf6]);
  }
}

/* ---------- the reference decoder (the documented subset; independent of webauthn.js) ---------- */
class Refuse extends Error {}
const MAXD = 16;
/** Decode one item at o → [value, end]; throws Refuse outside the subset. */
function ref(b, o, d) {
  if (d > MAXD) throw new Refuse("deep");
  if (o >= b.length) throw new Refuse("eof");
  const ib = b[o], major = ib >> 5, ai = ib & 31; o++;
  if (major === 7) { if (ai === 20) return [false, o]; if (ai === 21) return [true, o]; if (ai === 22) return [null, o]; throw new Refuse("simple"); }
  if (major === 6) throw new Refuse("tag");
  let n;
  if (ai < 24) n = BigInt(ai);
  else if (ai <= 27) { const w = 1 << (ai - 24); if (o + w > b.length) throw new Refuse("eof"); n = 0n; for (let i = 0; i < w; i++) n = (n << 8n) | BigInt(b[o + i]); o += w; if (w === 8 && n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Refuse("big"); }
  else throw new Refuse("ai");
  if (major === 0) return [Number(n), o];
  if (major === 1) return [-1 - Number(n), o];
  if (n > BigInt(b.length - o)) throw new Refuse("len");
  const len = Number(n);
  if (major === 2) return [Buffer.from(b.subarray(o, o + len)), o + len];
  if (major === 3) { let s; try { s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b.subarray(o, o + len)); } catch (e) { throw new Refuse("utf8"); } return [s, o + len]; }
  if (major === 4) { const a = []; for (let i = 0; i < len; i++) { const [v, e] = ref(b, o, d + 1); a.push(v); o = e; } return [a, o]; }
  const m = new Map();
  for (let i = 0; i < len; i++) {
    const [k, e1] = ref(b, o, d + 1);
    if (typeof k !== "number" && typeof k !== "string") throw new Refuse("key");
    if (m.has(k)) throw new Refuse("dup");
    const [v, e2] = ref(b, e1, d + 1); m.set(k, v); o = e2;
  }
  return [m, o];
}
/** The reference's answer for a whole buffer: {ok, value} or {ok: false}. */
function refDecode(b) { try { const [v, e] = ref(b, 0, 0); if (e !== b.length) return { ok: false }; return { ok: true, value: v }; } catch (e) { if (e instanceof Refuse) return { ok: false }; throw e; } }
/** Deep equality of decoded values (Buffers, Maps in insertion order, arrays, scalars; -0 is 0). */
function same(a, b) {
  if (Buffer.isBuffer(a) || Buffer.isBuffer(b)) return Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.equals(b);
  if (a instanceof Map || b instanceof Map) { if (!(a instanceof Map && b instanceof Map) || a.size !== b.size) return false; const ea = [...a], eb = [...b]; return ea.every(([k, v], i) => k === eb[i][0] && same(v, eb[i][1])); }
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  return a === b;
}
/** Bytes held by a decoded value. */
const held = v => (Buffer.isBuffer(v) ? v.length : typeof v === "string" ? v.length : Array.isArray(v) ? v.reduce((n, x) => n + 1 + held(x), 0) : v instanceof Map ? [...v].reduce((n, [k, x]) => n + 1 + held(k) + held(x), 0) : 1);

/* ---------- forged assertions ---------- */
const RP = "sync.example", ORIGIN = "https://sync.example", CHAL = Buffer.alloc(32, 7).toString("base64url");
const sha = b => crypto.createHash("sha256").update(b).digest();
let KEYS = null;
/** The genuine ES256 and RS256 credentials and an attacker key of each kind (made once). */
function keys() {
  if (KEYS) return KEYS;
  const mk = alg => (alg === -7 ? crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }) : crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }));
  KEYS = {};
  for (const alg of [-7, -257]) { const kp = mk(alg); KEYS[alg] = { kp, other: mk(alg), cred: { alg, spki: kp.publicKey.export({ type: "spki", format: "der" }).toString("base64url") } }; }
  return KEYS;
}
const signWith = (kp, alg, data) => crypto.sign("sha256", data, alg === -7 ? { key: kp.privateKey, dsaEncoding: "der" } : kp.privateKey);
/** One forged assertion from a seed: its fields and the code the oracle expects (null: it must be accepted). */
function forge(x) {
  const r = Rng(x.k >>> 0), K = keys()[x.alg];
  const or = (good, bad) => (r.chance(0.88) ? good : r.pick(bad)); // mostly right, so that every later check is reached too
  // client data
  const type = or("webauthn.get", ["webauthn.create", "", "webauthn.get ", "WEBAUTHN.GET"]);
  const challenge = or(CHAL, [CHAL + "=", CHAL.slice(1), "", Buffer.alloc(32, 8).toString("base64url")]);
  const origin = or(ORIGIN, ["https://evil.example", ORIGIN + "/", "HTTPS://SYNC.EXAMPLE", "https://sync.example:443", "null"]);
  const cross = or(r.chance(0.5) ? undefined : false, [true, "true", 1]);
  const shape = or(9, [0, 1, 2, 3]);
  const obj = { type, challenge, origin }; if (cross !== undefined) obj.crossOrigin = cross;
  let cdjText = shape === 0 ? JSON.stringify([obj]) : shape === 1 ? JSON.stringify(obj).slice(0, -1) : shape === 2 ? "﻿" + JSON.stringify(obj) : JSON.stringify(obj);
  if (shape === 3) cdjText = JSON.stringify(Object.assign({ other: { deep: [1, 2, 3] }, tokenBinding: { status: "present" } }, obj));
  const cdj = Buffer.from(cdjText, "utf8");
  // authenticator data
  const rpId = or(RP, ["evil.example", "SYNC.EXAMPLE", RP + "."]);
  const flags = r.chance(0.5) ? 0x05 | (r.chance(0.3) ? 0x08 : 0) : r.chance(0.5) ? r.int(256) & 0x3f : r.int(256);
  const count = r.pick([0, 1, 4, 5, 6, 0xffffffff]);
  const stored = r.pick([0, 5]);
  const ed = flags & 0x80, at = flags & 0x40;
  const parts = [sha(Buffer.from(rpId)), Buffer.from([flags]), Buffer.alloc(4)]; parts[2].writeUInt32BE(count >>> 0);
  const extOk = r.chance(0.7);
  if (ed) parts.push(extOk ? Buffer.from([0xa1, 0x63, 0x66, 0x6f, 0x6f, 0xf5]) : Buffer.from([0x81])); // {"foo": true} or a broken one
  const trailing = r.chance(0.05); if (trailing) parts.push(Buffer.from([0x00]));
  const ad = Buffer.concat(parts);
  // signature
  const how = or("genuine", ["other", "otherAlg", "adOnly", "rawCdj", "truncated", "empty", "flipped"]);
  const data = Buffer.concat([ad, sha(cdj)]);
  let sig;
  if (how === "other") sig = signWith(K.other, x.alg, data);
  else if (how === "otherAlg") sig = signWith(keys()[x.alg === -7 ? -257 : -7].kp, x.alg === -7 ? -257 : -7, data);
  else if (how === "adOnly") sig = signWith(K.kp, x.alg, ad);
  else if (how === "rawCdj") sig = signWith(K.kp, x.alg, Buffer.concat([ad, cdj]));
  else { sig = signWith(K.kp, x.alg, data); if (how === "truncated") sig = sig.subarray(0, sig.length - 1 - r.int(8)); if (how === "empty") sig = Buffer.alloc(0); if (how === "flipped") { sig = Buffer.from(sig); sig[r.int(sig.length)] ^= 1 << r.int(8); } }
  // the oracle, in the order the WebAuthn rules (and the code) check things
  let want = null;
  let cd = null; const text = cdjText.replace(/^﻿/, ""); // a UTF-8 BOM before JSON is dropped by the decoder
  try { cd = JSON.parse(text); } catch (e) { cd = undefined; }
  if (cd === undefined) want = "client_data";
  else if (!cd || typeof cd !== "object") want = "client_data";
  else if (cd.type !== "webauthn.get") want = "type";
  else if (cd.challenge !== CHAL) want = "challenge";
  else if (cd.origin !== ORIGIN) want = "origin";
  else if (cd.crossOrigin === true) want = "origin";
  else if (at || (ed && !extOk) || trailing) want = "auth_data";
  else if (rpId !== RP) want = "rp_id";
  else if (!(flags & 1)) want = "user_presence";
  else if (!(flags & 4)) want = "user_verification";
  else if ((flags & 0x10) && !(flags & 0x08)) want = "auth_data";
  else if (how !== "genuine") want = "signature";
  else if (stored > 0 && count > 0 && count <= stored) want = "clone";
  return { ad, cdj, sig, want, stored, how };
}

module.exports = {
  ci: 800,
  corpus: () => [],
  generate(rng) { return rng.chance(0.65) ? { kind: "item", k: rng.int(2 ** 31), mutate: rng.chance(0.35), tail: rng.chance(0.1) } : { kind: "forge", k: rng.int(2 ** 31), alg: rng.pick([-7, -257]) }; },
  run(x) {
    if (x.kind === "forge") {
      const f = forge(x), K = keys()[x.alg];
      let got = null, res = null;
      try { res = WA.verifyAssertion({ authenticatorData: f.ad.toString("base64url"), clientDataJSON: f.cdj.toString("base64url"), signature: f.sig.toString("base64url"), challenge: CHAL, origins: [ORIGIN], rpId: RP, credential: Object.assign({ signCount: f.stored }, K.cred) }); } catch (e) {
        assert(e instanceof WA.WebAuthnError, `only WebAuthnError is thrown, not ${e && e.name}: ${e && e.message}`);
        got = e.code;
      }
      assert(got === f.want, `verifyAssertion ${got ? "refused with " + got : "accepted"} where the rules say ${f.want ? "refuse with " + f.want : "accept"} (signature ${f.how})`);
      if (!got) assert(res && res.signCount === f.ad.readUInt32BE(33), "an accepted assertion reports its counter");
      return;
    }
    const r = Rng(x.k >>> 0);
    let b = x.bytes ? Buffer.from(x.bytes) : item(r); // fixtures carry their bytes
    if (x.mutate) b = Buffer.from(M.mutateBytes(r, new Uint8Array(b), []));
    if (x.tail) b = Buffer.concat([b, Buffer.from([r.int(256)])]);
    const want = refDecode(b);
    const t0 = process.hrtime.bigint();
    let got, err = null;
    try { got = WA.cborDecode(b); } catch (e) { err = e; }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert(ms < 200 + b.length / 100, `cborDecode took ${Math.round(ms)} ms for ${b.length} bytes`);
    if (err) {
      assert(err instanceof WA.WebAuthnError && err.code === "cbor", `only WebAuthnError("cbor") is thrown, not ${err.name}: ${err.message}`);
      assert(!want.ok, `cborDecode refused (${err.message}) what the reference accepts\n${b.toString("hex").slice(0, 200)}`);
      return;
    }
    assert(want.ok, `cborDecode accepted what the reference refuses\n${b.toString("hex").slice(0, 200)}`);
    assert(same(got, want.value), `cborDecode gives another value than the reference\n${b.toString("hex").slice(0, 200)}`);
    assert(held(got) <= 2 * b.length + 1, "the decoded value holds no more than the input");
  },
};
module.exports.forge = forge; // the oracle, for checking the spread of verdicts by hand
