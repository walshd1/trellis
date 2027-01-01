/* Vendored from the Trellis app (lib/transport-sig.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/transport-sig.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisTransportSig = (() => {
const G = (globalThis);
const TE = new TextEncoder();
const enc = s => (s instanceof Uint8Array ? s : ArrayBuffer.isView(s) ? new Uint8Array(s.buffer, s.byteOffset, s.byteLength) : s instanceof ArrayBuffer ? new Uint8Array(s) : TE.encode(String(s == null ? "" : s)));
const subtle = () => { if (!G.crypto || !G.crypto.subtle) throw Object.assign(new Error("WebCrypto is unavailable"), { code: "no_crypto" }); return G.crypto.subtle; };
function b64u(b) { const u = enc(b); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); return (G.btoa ? G.btoa(s) : G.Buffer.from(s, "binary").toString("base64")).replace(/\+/g, "-").replace(/\//g, "_").replace(/(?<!=)=+$/, ""); }
function unb64u(v) {
  const s = String(v); if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new Error("not base64url");
  const t = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = G.atob ? G.atob(t) : G.Buffer.from(t, "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u;
}
const sha256 = async ( b) => new Uint8Array(await subtle().digest("SHA-256", enc(b)));
const hashB64u = async ( b) => b64u(await sha256(b));
const EMPTY = "47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU";
const B32 = "abcdefghijklmnopqrstuvwxyz234567";
const base32 = u => { let out = "", bits = 0, val = 0; for (const b of u) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
async function kidOf(spki) { return b64u((await sha256(typeof spki === "string" ? unb64u(spki) : spki)).slice(0, 16)); }
async function fingerprintOf(spki) { return fmtFingerprint(base32(await sha256(typeof spki === "string" ? unb64u(spki) : spki)).slice(0, 24)); }
const fmtFingerprint = ( s) => (String(s).replace(/\s+/g, "").match(/.{1,4}/g)).join(" ");
const RE = {
  nonce: /^[A-Za-z0-9_-]{16,64}$/, kid: /^[A-Za-z0-9_-]{22}$/, sig: /^[A-Za-z0-9_-]{86}$/, hash: /^[A-Za-z0-9_-]{43}$/,
  proof: /^v1;k=([A-Za-z0-9_-]{22});t=(\d{9,12});n=([A-Za-z0-9_-]{16,64});b=([A-Za-z0-9_-]{43});s=([A-Za-z0-9_-]{86})$/,
  resp: /^v([12]);k=([A-Za-z0-9_-]{22});t=(\d{9,12});n=([A-Za-z0-9_-]{16,64}|-);m=([bs]);s=([A-Za-z0-9_-]{86})$/,
  spki: /^[A-Za-z0-9_-]{80,200}$/,
};
const respText = o => ["trellis-sig-v" + (o.v === 2 ? 2 : 1), o.kid, String(o.status), String(o.method).toUpperCase(), o.target, o.nonce || "-", String(o.t), o.mode === "s" ? "s" : "b", o.mode === "s" ? "-" : o.bodyHash, o.etag || "-"].concat(o.v === 2 ? [o.cred || "-", o.epoch == null || o.epoch === "" ? "-" : String(o.epoch)] : []).join("\n");
const proofText = o => ["trellis-proof-v1", String(o.method).toUpperCase(), o.target, o.bodyHash, String(o.t), o.nonce, o.tokenHash].join("\n");
const sseText = o => ["trellis-sse-v1", o.kid, o.nonce || "-", String(o.seq), o.frameHash].join("\n");
const rotationText = r => ["trellis-rotate-v1", r.oldKid, r.newKid, r.newPublicKey, r.issuedAt, r.overlapUntil].join("\n");
function parseSig(h) { const m = RE.resp.exec(String(h || "").trim()); return m ? { v: Number(m[1]), kid: m[2], t: Number(m[3]), nonce: m[4] === "-" ? null : m[4], mode: m[5], sig: m[6] } : null; }
function parseProof(h) { const m = RE.proof.exec(String(h || "").trim()); return m ? { keyId: m[1], t: Number(m[2]), nonce: m[3], bodyHash: m[4], sig: m[5] } : null; }
const fmtSig = o => `v${o.v === 2 ? 2 : 1};k=${o.kid};t=${o.t};n=${o.nonce || "-"};m=${o.mode === "s" ? "s" : "b"};s=${o.sig}`;
const fmtProof = o => `v1;k=${o.keyId};t=${o.t};n=${o.nonce};b=${o.bodyHash};s=${o.sig}`;
const nonce = () => { const u = new Uint8Array(16); G.crypto.getRandomValues(u); return b64u(u); };
const keyCache = new Map();
async function verify(spki, text, sig) {
  try {
    if (!RE.sig.test(String(sig))) return false;
    let k = keyCache.get(spki);
    if (!k) { k = await subtle().importKey("spki", unb64u(spki), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]); if (keyCache.size > 64) keyCache.clear(); keyCache.set(spki, k); }
    return !!(await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, k, unb64u(sig), enc(text)));
  } catch (e) { return false; }
}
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
function splitFrames(buf) {
  const frames = ([]); let i;
  while ((i = buf.indexOf("\n\n")) >= 0) { frames.push(buf.slice(0, i)); buf = buf.slice(i + 2); }
  return { frames, rest: buf };
}
function frameSig(frame) {
  const lines = String(frame).split("\n"); const last = lines[lines.length - 1] || "";
  const m = /^sig: ?([A-Za-z0-9_-]{86})$/.exec(last);
  return m ? { body: lines.slice(0, -1).join("\n"), sig: m[1] } : { body: frame, sig: null };
}

return { b64u, unb64u, sha256, hashB64u, kidOf, fingerprintOf, fmtFingerprint, base32, respText, proofText, sseText, rotationText, parseSig, parseProof, fmtSig, fmtProof, verify, checkRotation, splitFrames, frameSig, nonce, EMPTY, RE };
})();
if (typeof module === "object" && module) module.exports = TrellisTransportSig;
