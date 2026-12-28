// Generated from app/src/lib/atrest.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const AtRestCore = (() => {
const KEY = "trellis-atrest-v1";
const DB = "trellis-atrest";
const ITER = 600000;
const MIN_ITER = 310000;
const PREFIX = "tra1.";
const TE = new TextEncoder(), TD = new TextDecoder();
const WRAP_AAD = TE.encode("trellis-atrest-v1|data-key");
const subtle = () => { const c = globalThis.crypto; if (!c || !c.subtle) throw err("no_crypto"); return c.subtle; };
const rand = ( n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const err = code => Object.assign(new Error(code), { code });
const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, (u.subarray(i, i + 0x8000))); return btoa(s); };
const unb64 = ( s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aadOf = ( a) => TE.encode("trellis-atrest-v1|" + a);

const KDFS = {
  async PBKDF2(passphrase, kdf) {
    const base = await subtle().importKey("raw", TE.encode(String(passphrase).normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(kdf.salt), iterations: kdf.iter }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
  },
};
async function kek(passphrase, kdf) { const f = Object.prototype.hasOwnProperty.call(KDFS, kdf.name) ? KDFS[kdf.name] : null; if (!f) throw err("kdf_unavailable"); return f(passphrase, kdf); }
function norm(r) {
  if (!r || typeof r !== "object" || r.v !== 1 || !r.kdf || typeof r.kdf !== "object" || !r.wrap || typeof r.wrap.iv !== "string" || typeof r.wrap.ct !== "string") return null;
  const k = r.kdf; if (typeof k.name !== "string" || typeof k.salt !== "string") return null;
  if (k.name === "PBKDF2" && (k.hash !== "SHA-256" || !(k.iter >= MIN_ITER && k.iter <= 10000000))) return null;
  const wraps = normWraps(r.wraps);
  return Object.assign({ v: 1, kdf: Object.assign({}, k), wrap: { iv: r.wrap.iv, ct: r.wrap.ct }, state: ["enabling", "on", "disabling"].includes(r.state) ? r.state : "on", at: +r.at || 0 }, wraps.length ? { wraps } : {});
}
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const normWraps = list => (Array.isArray(list) ? list : []).filter(w => w && w.kind === "prf" && typeof w.id === "string" && /^[A-Za-z0-9_-]{16,1400}$/.test(w.id) && [w.salt, w.iv, w.ct].every(x => typeof x === "string" && x.length <= 200 && B64.test(x))).slice(0, 4).map(w => ({ kind: "prf", id: w.id, salt: w.salt, iv: w.iv, ct: w.ct }));
const unwrapWith = (w, k, extractable, aad = WRAP_AAD) => subtle().unwrapKey("raw", unb64(w.ct), k, { name: "AES-GCM", iv: unb64(w.iv), additionalData: aad }, { name: "AES-GCM", length: 256 }, extractable, ["encrypt", "decrypt"]);
async function openExtractable(r, passphrase) {
  try { return await unwrapWith(r.wrap, await kek(passphrase, r.kdf), true); } catch ( e) { throw err(e && e.code === "kdf_unavailable" ? e.code : "wrong"); }
}
async function wrapNew(dk, passphrase, iter) {
  const kdf = { name: "PBKDF2", hash: "SHA-256", iter: Math.max(MIN_ITER, Math.floor(iter || ITER)), salt: b64(rand(16)) };
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().wrapKey("raw", dk, await kek(passphrase, kdf), { name: "AES-GCM", iv, additionalData: WRAP_AAD }));
  return { kdf, wrap: { iv: b64(iv), ct: b64(ct) } };
}
async function create(passphrase, o = {}) {
  const dk = await subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const rec = Object.assign({ v: 1 }, await wrapNew(dk, passphrase, o.iter));
  return { rec, key: await unlock(rec, passphrase) };
}
const usable = rec => { const r = norm(rec); if (!r) throw err("bad_record"); return r; };
async function unlock(rec, passphrase) {
  const r = usable(rec);
  const k = await kek(passphrase, r.kdf);
  try { return await unwrapWith(r.wrap, k, false); } catch (e) { throw err("wrong"); }
}
async function rewrap(rec, oldP, newP) {
  const r = usable(rec);
  return Object.assign({}, rec, await wrapNew(await openExtractable(r, oldP), newP, r.kdf.iter));
}
const PRF_INFO = TE.encode("trellis-atrest-v1|prf-kek");
const prfAad = ( id) => TE.encode("trellis-atrest-v1|data-key|prf|" + id);
async function prfKek(out, salt) {
  if (!(out instanceof Uint8Array) || out.length < 32) throw err("wrong");
  const base = await subtle().importKey("raw", out, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt: unb64(salt), info: PRF_INFO }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
}
const prfSalt = () => b64(rand(32));
const prfWrap = (rec, id) => { const r = norm(rec); return (r && r.wraps && r.wraps.find(( w) => w.id === id)) || null; };
async function addPrf(rec, passphrase, p) {
  const r = usable(rec);
  const dk = await openExtractable(r, passphrase);
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().wrapKey("raw", dk, await prfKek(p.out, p.salt), { name: "AES-GCM", iv, additionalData: prfAad(p.id) }));
  const w = normWraps([{ kind: "prf", id: p.id, salt: p.salt, iv: b64(iv), ct: b64(ct) }]); if (!w.length) throw err("bad_record");
  return Object.assign({}, rec, { wraps: (r.wraps || []).filter(( x) => x.id !== p.id).concat(w).slice(-4) });
}
async function unlockPrf(rec, id, out) {
  usable(rec);
  const w = prfWrap(rec, id); if (!w) throw err("no_wrap");
  const k = await prfKek(out, w.salt);
  try { return await unwrapWith(w, k, false, prfAad(id)); } catch (e) { throw err("wrong"); }
}
const dropPrf = rec => { const r = Object.assign({}, rec); delete r.wraps; return r; };
async function sealBytes(key, aad, bytes) {
  const iv = rand(12); const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aadOf(aad) }, key, bytes));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12); return out;
}
async function openBytes(key, aad, u) { return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: u.subarray(0, 12), additionalData: aadOf(aad) }, key, u.subarray(12))); }
const seal = async (key, aad, text) => PREFIX + b64(await sealBytes(key, aad, TE.encode(text)));
async function open(key, aad, s) { if (!isSealed(s)) throw err("not_sealed"); return TD.decode(await openBytes(key, aad, unb64(s.slice(PREFIX.length)))); }
const isSealed = ( x) => typeof x === "string" && x.startsWith(PREFIX);
const bootPlan = r => (!r ? "plain" : r.state === "enabling" ? "interrupted" : "sealed");
const afterUnlock = r => (r && r.state === "disabling" ? Object.assign({}, r, { state: "on" }) : null);

return { KEY, DB, ITER, MIN_ITER, PREFIX, KDFS, create, unlock, rewrap, norm, seal, open, sealBytes, openBytes, isSealed, b64, unb64, prfSalt, prfWrap, addPrf, unlockPrf, dropPrf, bootPlan, afterUnlock };
})();
if (typeof module === "object" && module) module.exports = AtRestCore;
