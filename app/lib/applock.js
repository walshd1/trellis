// @ts-check
/* Trellis app lock, pure part (CONTRACT.md "App lock"; docs/SECURITY-MODEL.md "App lock"). Clean room from the documented
 * behaviour of Anytype's PIN lock (an optional code asked on open and after a period of inactivity): no Anytype code read.
 *
 * A classic script in the page (loaded on demand by js/security/applock.js) and a CommonJS module in Node (test/applock.test.js).
 * WebCrypto only (globalThis.crypto.subtle, in browsers and in Node 22).
 *
 * The lock is per device: its record lives in localStorage under KEY and never syncs. The PIN itself is never stored; the
 * record holds a PBKDF2-SHA256 hash of it (ITER iterations, 16 random salt bytes, 32-byte output) and the wrong-attempt
 * counter, so a reload neither forgets the back-off nor resets it:
 *   {v: 1, kind: "pin" | "pass", kdf: {name: "PBKDF2", hash: "SHA-256", iter}, salt, hash (base64), idle (minutes, 0 = never),
 *    hide (lock when the page is hidden), fails, until (epoch ms before which no attempt is checked),
 *    pk? (round 10: a passkey that may open the lock too: {id: credential id (base64url), spki: its public key (base64 DER),
 *    alg: -7 ES256 | -257 RS256}; js/security/applock.js verifies each assertion against it)}
 * What it protects against, and what not: see docs/SECURITY-MODEL.md. In short, a privacy screen: it does not encrypt the
 * data on this device.
 *
 *   KEY, ITER, IDLE_CHOICES, check(kind, secret) → "" | error code, hashSecret(secret, salt?, iter?) → {salt, hash, kdf},
 *   verify(rec, secret) → boolean, delayFor(fails) → ms, norm(rec) → rec | null, afterFail(rec, now), afterOk(rec),
 *   waitLeft(rec, now) → ms, b64(u8) / unb64(text) (base64) */
"use strict";
const AppLockCore = (() => {
  const KEY = "trellis-lock-v1";
  const ITER = 600000; // OWASP's 2023 figure for PBKDF2-HMAC-SHA256 (the floor this feature promises is 310,000)
  const MIN_ITER = 310000;
  const IDLE_CHOICES = [1, 5, 15, 60, 0]; // minutes; 0 = never
  const FREE = 3; // wrong attempts before the back-off starts
  const STEP = 15000; // the first wait; it doubles with every further wrong attempt
  const CAP = 3600000; // never more than an hour between attempts

  /** Why a new PIN or passphrase is refused ("" when it is fine). A PIN is 4–12 digits; a passphrase 6–128 characters.
   * @param {string} kind @param {string} s */
  function check(kind, s) {
    s = String(s == null ? "" : s);
    if (kind === "pin") return /^\d{4,12}$/.test(s) ? "" : "pin";
    if (kind === "pass") return s.trim().length >= 6 && s.length <= 128 ? "" : "pass";
    return "kind";
  }
  const b64 = (/** @type {Uint8Array} */ u) => { let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
  const unb64 = (/** @type {string} */ s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const subtle = () => { const c = globalThis.crypto; if (!c || !c.subtle) throw new Error("no_crypto"); return c.subtle; };
  /** PBKDF2-SHA256 of the secret. @param {string} secret @param {string} [salt] base64 @param {number} [iter] */
  async function hashSecret(secret, salt, iter) {
    const n = Math.max(MIN_ITER, Math.floor(iter || ITER));
    const sb = salt ? unb64(salt) : globalThis.crypto.getRandomValues(new Uint8Array(16));
    const key = await subtle().importKey("raw", new TextEncoder().encode(String(secret).normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
    const bits = await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sb, iterations: n }, key, 256);
    return { salt: b64(sb), hash: b64(new Uint8Array(bits)), kdf: { name: "PBKDF2", hash: "SHA-256", iter: n } };
  }
  /** Constant-time comparison of two equal-length strings. @param {string} a @param {string} b */
  const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
  /** @param {any} rec @param {string} secret */
  async function verify(rec, secret) {
    const r = norm(rec); if (!r) return false;
    const h = await hashSecret(secret, r.salt, r.kdf.iter);
    return same(h.hash, r.hash);
  }
  /** Milliseconds to wait after `fails` wrong attempts in a row. @param {number} fails */
  const delayFor = fails => (!(fails > FREE) ? 0 : Math.min(CAP, STEP * Math.pow(2, Math.min(20, fails - FREE - 1))));
  /** A stored record, checked; null when it is not a usable lock (then there is no lock). @param {any} r */
  function norm(r) {
    if (!r || typeof r !== "object" || r.v !== 1 || typeof r.salt !== "string" || typeof r.hash !== "string") return null;
    const k = r.kdf || {}; if (k.name !== "PBKDF2" || k.hash !== "SHA-256" || !(k.iter >= MIN_ITER)) return null;
    return { v: 1, kind: r.kind === "pass" ? "pass" : "pin", kdf: { name: "PBKDF2", hash: "SHA-256", iter: Math.floor(k.iter) }, salt: r.salt, hash: r.hash,
      idle: IDLE_CHOICES.includes(r.idle) ? r.idle : 5, hide: r.hide !== false, fails: Math.max(0, Math.floor(+r.fails || 0)), until: Math.max(0, +r.until || 0), ...normPk(r.pk) };
  }
  /** A stored passkey, or nothing (round 10): {pk: {id, spki, alg}} when well formed. @param {any} p */
  function normPk(p) {
    if (!p || typeof p !== "object" || typeof p.id !== "string" || !/^[A-Za-z0-9_-]{16,1400}$/.test(p.id) || typeof p.spki !== "string" || !/^[A-Za-z0-9+/]{60,1200}={0,2}$/.test(p.spki) || (p.alg !== -7 && p.alg !== -257)) return {};
    return { pk: { id: p.id, spki: p.spki, alg: p.alg } };
  }
  /** The record after a wrong attempt at `now`. @param {any} r @param {number} now */
  const afterFail = (r, now) => { const fails = (r.fails || 0) + 1; return Object.assign({}, r, { fails, until: now + delayFor(fails) }); };
  /** @param {any} r */
  const afterOk = r => Object.assign({}, r, { fails: 0, until: 0 });
  /** @param {any} r @param {number} now */
  const waitLeft = (r, now) => Math.max(0, ((r && r.until) || 0) - now);
  return { KEY, ITER, MIN_ITER, IDLE_CHOICES, FREE, check, hashSecret, verify, delayFor, norm, afterFail, afterOk, waitLeft, b64, unb64 };
})();
if (typeof module === "object" && module) module.exports = AppLockCore;
