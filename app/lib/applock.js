// Generated from app/src/lib/applock.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const AppLockCore = (() => {
const KEY = "trellis-lock-v1";
const ITER = 600000;
const MIN_ITER = 310000;
const IDLE_CHOICES = [1, 5, 15, 60, 0];
const FREE = 3;
const STEP = 15000;
const CAP = 3600000;

function check(kind, s) {
  s = String(s == null ? "" : s);
  if (kind === "pin") return /^\d{4,12}$/.test(s) ? "" : "pin";
  if (kind === "pass") return s.trim().length >= 6 && s.length <= 128 ? "" : "pass";
  return "kind";
}
const b64 = ( u) => { let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
const unb64 = ( s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const subtle = () => { const c = globalThis.crypto; if (!c || !c.subtle) throw new Error("no_crypto"); return c.subtle; };
async function hashSecret(secret, salt, iter) {
  const n = Math.max(MIN_ITER, Math.floor(iter || ITER));
  const sb = salt ? unb64(salt) : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const key = await subtle().importKey("raw", new TextEncoder().encode(String(secret).normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sb, iterations: n }, key, 256);
  return { salt: b64(sb), hash: b64(new Uint8Array(bits)), kdf: { name: "PBKDF2", hash: "SHA-256", iter: n } };
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
async function verify(rec, secret) {
  const r = norm(rec); if (!r) return false;
  const h = await hashSecret(secret, r.salt, r.kdf.iter);
  return same(h.hash, r.hash);
}
const delayFor = fails => (!(fails > FREE) ? 0 : Math.min(CAP, STEP * Math.pow(2, Math.min(20, fails - FREE - 1))));
function norm(r) {
  if (!r || typeof r !== "object" || r.v !== 1 || typeof r.salt !== "string" || typeof r.hash !== "string") return null;
  const k = r.kdf || {}; if (k.name !== "PBKDF2" || k.hash !== "SHA-256" || !(k.iter >= MIN_ITER)) return null;
  return { v: 1, kind: r.kind === "pass" ? "pass" : "pin", kdf: { name: "PBKDF2", hash: "SHA-256", iter: Math.floor(k.iter) }, salt: r.salt, hash: r.hash,
    idle: IDLE_CHOICES.includes(r.idle) ? r.idle : 5, hide: r.hide !== false, fails: Math.max(0, Math.floor(+r.fails || 0)), until: Math.max(0, +r.until || 0), ...normPk(r.pk) };
}
function normPk(p) {
  if (!p || typeof p !== "object" || typeof p.id !== "string" || !/^[A-Za-z0-9_-]{16,1400}$/.test(p.id) || typeof p.spki !== "string" || !/^[A-Za-z0-9+/]{60,1200}={0,2}$/.test(p.spki) || (p.alg !== -7 && p.alg !== -257)) return {};
  return { pk: { id: p.id, spki: p.spki, alg: p.alg } };
}
const afterFail = (r, now) => { const fails = (r.fails || 0) + 1; return Object.assign({}, r, { fails, until: now + delayFor(fails) }); };
const afterOk = r => Object.assign({}, r, { fails: 0, until: 0 });
const waitLeft = (r, now) => Math.max(0, ((r && r.until) || 0) - now);

return { KEY, ITER, MIN_ITER, IDLE_CHOICES, FREE, check, hashSecret, verify, delayFor, norm, afterFail, afterOk, waitLeft, b64, unb64 };
})();
if (typeof module === "object" && module) module.exports = AppLockCore;
