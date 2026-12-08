/* Vendored from the Trellis app (lib/kdf.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Argon2id passphrase stretching for end-to-end sync encryption (package l-crypto; docs/SECURITY-MODEL.md section 5 "KDF").
 * The sync key of a new salt is Argon2id(passphrase as UTF-8, salt, m, t, p) → 32 bytes → AES-256-GCM (js/sync/sync.js
 * deriveKey). The Argon2id code is hash-wasm's argon2 build (MIT, pinned 4.12.0 with its SHA-384 in scripts/build-web.js
 * VENDOR; THIRD_PARTY_NOTICES.md), WebAssembly with the binary embedded. It is never part of start-up: this file and the
 * library load on the first derivation only.
 *
 * Parameters (DEFAULT): m = 64 MiB, t = 3, p = 1. RFC 9106 section 4's second recommended setting (64 MiB, 3 passes) with
 * one lane, since WebAssembly runs one thread; above OWASP's minimum (19 MiB, 2 passes, 1 lane). About 0.25 s in Node on a
 * desktop and, by the usual ratio, around a second on a mid-range phone; a key is derived once per unlock and kept.
 * Read side (argonOf): an envelope's {name: "argon2id", m, t, p} is taken only with exactly those keys and integers in
 * m 19456…262144 KiB (19 MiB … 256 MiB), t 2…8, p 1…4; anything else is refused, never clamped, so a hostile server
 * cannot make a device allocate gigabytes or spin for minutes.
 *
 * Where it runs (engine): in Node, in-process (the `trellis` CLI, tests). In the page, in a dedicated worker
 * (js/sync/kdf-worker.js, same origin, so the page's CSP, which does not allow WebAssembly, does not apply and the UI does
 * not freeze); a fresh worker per derivation, ended afterwards, so its 64 MiB are returned. If the worker cannot start
 * or load the library, the page tries it on the main thread (vendor/ copy, then the CDN copy with SRI); if WebAssembly is
 * not allowed there either, derive() throws {code: "kdf_unavailable"}: js/sync/sync.js then makes new salts with PBKDF2
 * at 600,000 iterations instead (sync keeps working) and says it cannot open Argon2id data on this device.
 * API: TrellisKdf = {DEFAULT, LIMITS, argonOf(kdf) → {name, m, t, p} | null, derive(passphrase, saltBytes, prm) →
 *   Promise<Uint8Array(32)>, setEngine(fn | null) (tests: a stand-in, or "none" to simulate no WebAssembly), lastEngine()}.
 * Tests: test/l-crypto.test.js (LCR-xx), test/l-crypto.smoke.js. */
"use strict";
const TrellisKdf = (() => {
  const DEFAULT = Object.freeze({ name: "argon2id", m: 65536, t: 3, p: 1 });
  const LIMITS = Object.freeze({ mMin: 19456, mMax: 262144, tMin: 2, tMax: 8, pMin: 1, pMax: 4 });
  const CDN = "https://cdn.jsdelivr.net/npm/hash-wasm@4.12.0/dist/argon2.umd.min.js";
  const SRI = "sha384-tP0Wy54CKmng7i9EoTlPySD0hBx6Octj0VS6MfwlnUu111MPa+JLm0CCbep6XJ1W";
  const G = /** @type {any} */ (globalThis);
  /** Whether k[x] (x: "m", "t" or "p") is an integer inside LIMITS. @param {any} k @param {string} x */
  const within = (k, x) => { const L = /** @type {any} */ (LIMITS); return Number.isInteger(k[x]) && k[x] >= L[x + "Min"] && k[x] <= L[x + "Max"]; };
  /** The Argon2id parameters of an envelope's kdf field, strictly: exactly {name: "argon2id", m, t, p} with integers inside
   *  LIMITS, else null (refused, never clamped). @param {any} k @returns {{name: string, m: number, t: number, p: number} | null} */
  function argonOf(k) {
    if (!k || typeof k !== "object" || Array.isArray(k) || k.name !== "argon2id") return null;
    const keys = Object.keys(k); if (keys.length !== 4 || !["name", "m", "t", "p"].every(x => keys.includes(x))) return null;
    if (!["m", "t", "p"].every(x => within(k, x))) return null;

    return { name: "argon2id", m: k.m, t: k.t, p: k.p };
  }
  const unavailable = (/** @type {string} */ why) => ({ code: "kdf_unavailable", why, message: "This device can't run Argon2id, the key derivation the encrypted sync data uses (WebAssembly is unavailable or blocked here). Update Trellis, or open the library on another device." });
  /** @type {any} */ let override = null; let last = "";
  /** hash-wasm's argon2id over (pass, salt, prm) → 32 raw bytes. @param {any} hw @param {Uint8Array} pass @param {Uint8Array} salt @param {any} prm */
  const run = (hw, pass, salt, prm) => hw.argon2id({ password: pass, salt, iterations: prm.t, memorySize: prm.m, parallelism: prm.p, hashLength: 32, outputType: "binary" });
  /** Node: the library from app/vendor (or server/vendor next to the vendored copy of this file), else node_modules, else the
   *  repository's committed server/vendor copy (same pin: a checkout with no app/vendor and no install, as CI's server job). */
  function nodeLib() {
    const req = typeof require === "function" ? require : null; if (!req) return null;
    for (const p of ["../vendor/argon2.umd.min.js", "./argon2.umd.min.js", "hash-wasm/dist/argon2.umd.min.js", "../../server/vendor/argon2.umd.min.js"]) { try { const m = req(p); if (m && m.argon2id) return m; } catch (e) { /* next */ } }
    return null;
  }
  /** The page: one derivation in a fresh same-origin worker (js/sync/kdf-worker.js) → bytes; rejects when it can't start or
   *  load the library. @param {Uint8Array} pass @param {Uint8Array} salt @param {any} prm @returns {Promise<Uint8Array>} */
  function inWorker(pass, salt, prm) {
    return new Promise((resolve, reject) => {
      let w; try { w = new Worker(new URL("js/sync/kdf-worker.js", document.baseURI).href); } catch (e) { reject(e); return; }
      const end = (/** @type {Function} */ f, /** @type {any} */ v) => { try { w.terminate(); } catch (e) { /* gone */ } f(v); };
      w.onmessage = e => { const d = e.data || {}; if (d.key instanceof Uint8Array && d.key.length === 32) end(resolve, d.key); else end(reject, new Error(d.error || "kdf worker")); };
      w.onerror = e => { e.preventDefault(); end(reject, new Error("kdf worker failed")); };
      w.postMessage({ pass, salt, m: prm.m, t: prm.t, p: prm.p });
    });
  }
  /** Load a script (src, optional SRI) into the page → whether it ran. @param {string} src @param {string} [integrity] */
  const script = (src, integrity) => new Promise(res => {
    const s = document.createElement("script"); s.src = src; if (integrity) { s.integrity = integrity; s.crossOrigin = "anonymous"; }
    s.onload = () => res(true); s.onerror = () => { s.remove(); res(false); }; document.head.appendChild(s);
  });
  /** The page's main thread (the worker failed): hash-wasm from vendor/, else the CDN pin with its SRI. */
  async function onMain(/** @type {Uint8Array} */ pass, /** @type {Uint8Array} */ salt, /** @type {any} */ prm) {
    if (!(G.hashwasm && G.hashwasm.argon2id) && !((await script("vendor/argon2.umd.min.js")) && G.hashwasm && G.hashwasm.argon2id) && !((await script(CDN, SRI)) && G.hashwasm && G.hashwasm.argon2id)) throw unavailable("no_library");
    try { return await run(G.hashwasm, pass, salt, prm); } catch (e) { throw unavailable("no_wasm"); }
  }
  /** Argon2id of passphrase (a string, UTF-8 like the PBKDF2 path) and salt with prm (checked by argonOf) → 32 bytes.
   *  Throws {code: "bad_file"} for parameters outside LIMITS and {code: "kdf_unavailable"} where it can't run.
   *  @param {string} passphrase @param {Uint8Array} salt @param {any} prm @returns {Promise<Uint8Array>} */
  async function derive(passphrase, salt, prm) {
    const k = argonOf(prm); if (!k) throw { code: "bad_file", message: "The encrypted sync data uses key-derivation settings Trellis doesn't accept." };
    if (!(salt instanceof Uint8Array) || salt.length < 8) throw { code: "bad_file", message: "The encrypted sync data has no usable salt." };
    const pass = new TextEncoder().encode(String(passphrase));
    if (override === "none") throw unavailable("test");
    if (typeof override === "function") { last = "test"; return override(pass, salt, k); }
    if (typeof window === "undefined" || typeof document === "undefined") {
      const hw = nodeLib(); if (!hw) throw unavailable("no_library");
      last = "node"; return run(hw, pass, salt, k);
    }
    if (typeof Worker === "function") { try { const out = await inWorker(pass, salt, k); last = "worker"; return out; } catch (e) { /* the main thread next */ } }
    const out = await onMain(pass, salt, k); last = "main"; return out;
  }
  return { DEFAULT, LIMITS, argonOf, derive, setEngine: (/** @type {any} */ f) => { override = f || null; }, lastEngine: () => last };
})();
if (typeof module === "object" && module) module.exports = TrellisKdf;
else /** @type {any} */ (globalThis).TrellisKdf = TrellisKdf;
