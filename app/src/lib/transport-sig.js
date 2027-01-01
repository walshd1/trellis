/* Transport signatures between Trellis clients and the Trellis Sync server (docs/SECURITY-MODEL.md "5h. Server identity,
 * signed answers and proof of possession"; server/src/transport-sec.js, server/src/server-key.js). Pure: canonical strings,
 * header formats, fingerprints and ECDSA P-256 verification through WebCrypto. A classic script in the page (Lazy group
 * "trust", TrellisTransportSig), a CommonJS module in Node (app/test/transport-sig.test.js), vendored to the server
 * (server/scripts/vendor.js → vendor/transport-sig.js), which builds and checks the same strings with node:crypto.
 *
 * Keys: ECDSA P-256 / SHA-256 ("ES256"), public keys as SPKI DER in base64url, signatures IEEE P1363 (r‖s, 64 bytes →
 * 86 base64url characters): the device identity's algorithm (§5a), the one curve WebCrypto verifies in every browser and
 * WebView Trellis ships in. kid = base64url(SHA-256(SPKI))[0..22] (16 bytes). Fingerprint (for people) = RFC 4648 base32 of
 * SHA-256(SPKI), 24 characters in 6 groups of 4 (120 bits).
 *
 *  - Server answer:  X-Trellis-Sig: v<1 | 2>;k=<kid>;t=<unix s>;n=<request nonce | ->;m=<b | s>;s=<sig>
 *      signed text   trellis-sig-v1 \n kid \n status \n METHOD \n target \n nonce \n t \n mode \n bodyHash | - \n etag | -
 *      v2 (asked for with X-Trellis-Sig-Version: 2, offered by a key document with sig: 2) is bound to the request's
 *      credential and carries the server's epoch: trellis-sig-v2 \n (the v1 fields) \n base64url SHA-256(bearer token) | - \n
 *      X-Trellis-Epoch | -
 *      target = path + query of the request relative to the server's base address; bodyHash = base64url SHA-256 of the
 *      answer body as received (mode b), "-" for a stream (mode s), whose frames are signed one by one:
 *  - Stream frame (Server-Sent Events): each frame ends with a line "sig: <sig>" over
 *      trellis-sse-v1 \n kid \n nonce \n seq \n base64url SHA-256(frame text without that line)   (seq 1, 2, … per answer)
 *  - Device proof:   X-Trellis-Proof: v1;k=<key id>;t=<unix s>;n=<nonce>;b=<bodyHash>;s=<sig>
 *      signed text   trellis-proof-v1 \n METHOD \n target \n bodyHash \n t \n nonce \n base64url SHA-256(bearer token)
 *  - Freshness:      X-Trellis-Challenge: <nonce> on every request; the answer echoes it (n=); with a proof both are equal.
 *  - Key rotation:   trellis-rotate-v1 \n oldKid \n newKid \n newPublicKey \n issuedAt \n overlapUntil, signed by the old key
 *      (sigOld) and the new key (sigNew).
 * API: TrellisTransportSig = {b64u, unb64u, sha256, hashB64u, kidOf, fingerprintOf, fmtFingerprint, respText, proofText,
 *   sseText, rotationText, parseSig, parseProof, fmtSig, fmtProof, verify, checkRotation, splitFrames, frameSig, nonce, EMPTY,
 *   RE}. */
/** @typedef {string | ArrayBufferView | ArrayBuffer | null | undefined} BytesLike text (UTF-8) or bytes */
const G = /** @type {any} */ (globalThis);
const TE = new TextEncoder();
/** Text or bytes → Uint8Array (text as UTF-8). @param {BytesLike} s @returns {Uint8Array} */
const enc = s => (s instanceof Uint8Array ? s : ArrayBuffer.isView(s) ? new Uint8Array(s.buffer, s.byteOffset, s.byteLength) : s instanceof ArrayBuffer ? new Uint8Array(s) : TE.encode(String(s == null ? "" : s)));
const subtle = () => { if (!G.crypto || !G.crypto.subtle) throw Object.assign(new Error("WebCrypto is unavailable"), { code: "no_crypto" }); return G.crypto.subtle; };
/** Bytes → base64url without padding. @param {BytesLike} b */
function b64u(b) { const u = enc(b); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); return (G.btoa ? G.btoa(s) : G.Buffer.from(s, "binary").toString("base64")).replace(/\+/g, "-").replace(/\//g, "_").replace(/(?<!=)=+$/, ""); }
/** base64url → bytes; throws on anything else. @param {unknown} v */
function unb64u(v) {
  const s = String(v); if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new Error("not base64url");
  const t = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = G.atob ? G.atob(t) : G.Buffer.from(t, "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u;
}
const sha256 = async (/** @type {BytesLike} */ b) => new Uint8Array(await subtle().digest("SHA-256", enc(b)));
const hashB64u = async (/** @type {BytesLike} */ b) => b64u(await sha256(b));
/** base64url SHA-256 of nothing: the body hash of an empty body. */
const EMPTY = "47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU";
const B32 = "abcdefghijklmnopqrstuvwxyz234567";
/** Bytes → RFC 4648 base32, lower case, no padding (fingerprints). @param {Uint8Array} u */
const base32 = u => { let out = "", bits = 0, val = 0; for (const b of u) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
/** kid of a public key (SPKI as base64url or bytes): 16 bytes of its SHA-256, base64url (22 characters). @param {string | Uint8Array} spki */
async function kidOf(spki) { return b64u((await sha256(typeof spki === "string" ? unb64u(spki) : spki)).slice(0, 16)); }
/** The fingerprint people compare: "abcd efgh ijkl mnop qrst uvwx" (base32 of SHA-256(SPKI), 120 bits). @param {string | Uint8Array} spki */
async function fingerprintOf(spki) { return fmtFingerprint(base32(await sha256(typeof spki === "string" ? unb64u(spki) : spki)).slice(0, 24)); }
const fmtFingerprint = (/** @type {string} */ s) => /** @type {string[]} */ (String(s).replace(/\s+/g, "").match(/.{1,4}/g)).join(" ");
const RE = {
  nonce: /^[A-Za-z0-9_-]{16,64}$/, kid: /^[A-Za-z0-9_-]{22}$/, sig: /^[A-Za-z0-9_-]{86}$/, hash: /^[A-Za-z0-9_-]{43}$/,
  proof: /^v1;k=([A-Za-z0-9_-]{22});t=(\d{9,12});n=([A-Za-z0-9_-]{16,64});b=([A-Za-z0-9_-]{43});s=([A-Za-z0-9_-]{86})$/,
  resp: /^v([12]);k=([A-Za-z0-9_-]{22});t=(\d{9,12});n=([A-Za-z0-9_-]{16,64}|-);m=([bs]);s=([A-Za-z0-9_-]{86})$/,
  spki: /^[A-Za-z0-9_-]{80,200}$/,
};
/** The text an answer's signature covers (see the header); v 2 adds the credential's hash (cred) and the epoch.
 *  @param {{v?: number, kid: string, status: number | string, method: string, target: string, nonce?: string | null, t: number | string, mode?: string, bodyHash?: string, etag?: string | null, cred?: string | null, epoch?: string | number | null}} o */
const respText = o => ["trellis-sig-v" + (o.v === 2 ? 2 : 1), o.kid, String(o.status), String(o.method).toUpperCase(), o.target, o.nonce || "-", String(o.t), o.mode === "s" ? "s" : "b", o.mode === "s" ? "-" : o.bodyHash, o.etag || "-"].concat(o.v === 2 ? [o.cred || "-", o.epoch == null || o.epoch === "" ? "-" : String(o.epoch)] : []).join("\n");
/** The text a device proof covers. @param {{method: string, target: string, bodyHash: string, t: number | string, nonce: string, tokenHash: string}} o */
const proofText = o => ["trellis-proof-v1", String(o.method).toUpperCase(), o.target, o.bodyHash, String(o.t), o.nonce, o.tokenHash].join("\n");
/** The text one stream frame's signature covers. @param {{kid: string, nonce?: string | null, seq: number | string, frameHash: string}} o */
const sseText = o => ["trellis-sse-v1", o.kid, o.nonce || "-", String(o.seq), o.frameHash].join("\n");
/** The text a rotation statement is signed over. @param {{oldKid: string, newKid: string, newPublicKey: string, issuedAt: string, overlapUntil: string}} r */
const rotationText = r => ["trellis-rotate-v1", r.oldKid, r.newKid, r.newPublicKey, r.issuedAt, r.overlapUntil].join("\n");
/** X-Trellis-Sig → {v, kid, t, nonce, mode, sig} or null (strict shape). @param {unknown} h */
function parseSig(h) { const m = RE.resp.exec(String(h || "").trim()); return m ? { v: Number(m[1]), kid: m[2], t: Number(m[3]), nonce: m[4] === "-" ? null : m[4], mode: m[5], sig: m[6] } : null; }
/** X-Trellis-Proof → {keyId, t, nonce, bodyHash, sig} or null. @param {unknown} h */
function parseProof(h) { const m = RE.proof.exec(String(h || "").trim()); return m ? { keyId: m[1], t: Number(m[2]), nonce: m[3], bodyHash: m[4], sig: m[5] } : null; }
/** @param {{v?: number, kid: string, t: number | string, nonce?: string | null, mode?: string, sig: string}} o */
const fmtSig = o => `v${o.v === 2 ? 2 : 1};k=${o.kid};t=${o.t};n=${o.nonce || "-"};m=${o.mode === "s" ? "s" : "b"};s=${o.sig}`;
/** @param {{keyId: string, t: number | string, nonce: string, bodyHash: string, sig: string}} o */
const fmtProof = o => `v1;k=${o.keyId};t=${o.t};n=${o.nonce};b=${o.bodyHash};s=${o.sig}`;
/** A fresh nonce: 16 random bytes, base64url (22 characters). */
const nonce = () => { const u = new Uint8Array(16); G.crypto.getRandomValues(u); return b64u(u); };
const keyCache = new Map();
/** Whether sig (base64url P1363) is an ES256 signature of text by the SPKI key spki (base64url). Never throws.
 *  @param {string} spki @param {BytesLike} text @param {unknown} sig */
async function verify(spki, text, sig) {
  try {
    if (!RE.sig.test(String(sig))) return false;
    let k = keyCache.get(spki);
    if (!k) { k = await subtle().importKey("spki", unb64u(spki), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]); if (keyCache.size > 64) keyCache.clear(); keyCache.set(spki, k); }
    return !!(await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, k, unb64u(sig), enc(text)));
  } catch (e) { return false; }
}
/**
 * Follow rotation statements from a pinned key to a newer one. pin {kid, publicKey}; list: statements from the server's
 * key document; now (ms). Each step must start at the key reached so far, be signed by it (sigOld) and by the key it names
 * (sigNew), name that key's true kid, and be inside its overlap window. → {kid, publicKey} of the last key reached (the pin
 * itself when nothing applies).
 * @param {{kid: string, publicKey: string}} pin @param {unknown} list @param {number} now
 * @returns {Promise<{kid: string, publicKey: string}>}
 */
async function checkRotation(pin, list, now) {
  let cur = { kid: pin.kid, publicKey: pin.publicKey };
  const todo = Array.isArray(list) ? list.slice(0, 16) : [];
  for (let guard = 0; guard < todo.length; guard++) {
    const r = todo.find(x => x && typeof x === "object" && x.oldKid === cur.kid);
    if (!r || typeof r.newPublicKey !== "string" || !RE.spki.test(r.newPublicKey) || !RE.kid.test(String(r.newKid))) break;
    const until = Date.parse(String(r.overlapUntil)), at = Date.parse(String(r.issuedAt));
    if (!Number.isFinite(until) || !Number.isFinite(at) || now > until || at > now + 10 * 60000) break;
    if ((await kidOf(r.newPublicKey)) !== r.newKid) break;
    const text = rotationText(r);
    if (!(await verify(cur.publicKey, text, r.sigOld)) || !(await verify(r.newPublicKey, text, r.sigNew))) break;
    cur = { kid: r.newKid, publicKey: r.newPublicKey };
  }
  return cur;
}
/** Split Server-Sent Events text into whole frames (each without its closing blank line) and the rest. @param {string} buf */
function splitFrames(buf) {
  const frames = /** @type {string[]} */ ([]); let i;
  while ((i = buf.indexOf("\n\n")) >= 0) { frames.push(buf.slice(0, i)); buf = buf.slice(i + 2); }
  return { frames, rest: buf };
}
/** One frame → {body (the frame without its sig line), sig} (sig null when the frame carries none). @param {string} frame */
function frameSig(frame) {
  const lines = String(frame).split("\n"); const last = lines[lines.length - 1] || "";
  const m = /^sig: ?([A-Za-z0-9_-]{86})$/.exec(last);
  return m ? { body: lines.slice(0, -1).join("\n"), sig: m[1] } : { body: frame, sig: null };
}
export { b64u, unb64u, sha256, hashB64u, kidOf, fingerprintOf, fmtFingerprint, base32, respText, proofText, sseText, rotationText, parseSig, parseProof, fmtSig, fmtProof, verify, checkRotation, splitFrames, frameSig, nonce, EMPTY, RE };
export default { b64u, unb64u, sha256, hashB64u, kidOf, fingerprintOf, fmtFingerprint, base32, respText, proofText, sseText, rotationText, parseSig, parseProof, fmtSig, fmtProof, verify, checkRotation, splitFrames, frameSig, nonce, EMPTY, RE };
