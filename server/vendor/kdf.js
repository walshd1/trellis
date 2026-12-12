/* Vendored from the Trellis app (lib/kdf.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/kdf.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisKdf = (() => {
const DEFAULT = Object.freeze({ name: "argon2id", m: 65536, t: 3, p: 1 });
const LIMITS = Object.freeze({ mMin: 19456, mMax: 262144, tMin: 2, tMax: 8, pMin: 1, pMax: 4 });
const CDN = "https://cdn.jsdelivr.net/npm/hash-wasm@4.12.0/dist/argon2.umd.min.js";
const SRI = "sha384-tP0Wy54CKmng7i9EoTlPySD0hBx6Octj0VS6MfwlnUu111MPa+JLm0CCbep6XJ1W";
const G = (globalThis);
const within = (k, x) => { const L = (LIMITS); return Number.isInteger(k[x]) && k[x] >= L[x + "Min"] && k[x] <= L[x + "Max"]; };
function argonOf(k) {
  if (!k || typeof k !== "object" || Array.isArray(k) || k.name !== "argon2id") return null;
  const keys = Object.keys(k); if (keys.length !== 4 || !["name", "m", "t", "p"].every(x => keys.includes(x))) return null;
  if (!["m", "t", "p"].every(x => within(k, x))) return null;
  return { name: "argon2id", m: k.m, t: k.t, p: k.p };
}
const unavailable = ( why) => ({ code: "kdf_unavailable", why, message: "This device can't run Argon2id, the key derivation the encrypted sync data uses (WebAssembly is unavailable or blocked here). Update Trellis, or open the library on another device." });
 let override = null; let last = "";
const run = (hw, pass, salt, prm) => hw.argon2id({ password: pass, salt, iterations: prm.t, memorySize: prm.m, parallelism: prm.p, hashLength: 32, outputType: "binary" });
function nodeLib() {
  const req = typeof require === "function" ? require : null; if (!req) return null;
  for (const p of ["../vendor/argon2.umd.min.js", "./argon2.umd.min.js", "hash-wasm/dist/argon2.umd.min.js", "../../server/vendor/argon2.umd.min.js"]) { try { const m = req(p); if (m && m.argon2id) return m; } catch (e) { } }
  return null;
}
function inWorker(pass, salt, prm) {
  return new Promise((resolve, reject) => {
    let w; try { w = new Worker(new URL("js/sync/kdf-worker.js", document.baseURI).href); } catch (e) { reject(e); return; }
    const end = ( f, v) => { try { w.terminate(); } catch (e) { } f(v); };
    w.onmessage = e => { const d = e.data || {}; if (d.key instanceof Uint8Array && d.key.length === 32) end(resolve, d.key); else end(reject, new Error(d.error || "kdf worker")); };
    w.onerror = e => { e.preventDefault(); end(reject, new Error("kdf worker failed")); };
    w.postMessage({ pass, salt, m: prm.m, t: prm.t, p: prm.p });
  });
}
const script = (src, integrity) => new Promise(res => {
  const s = document.createElement("script"); s.src = src; if (integrity) { s.integrity = integrity; s.crossOrigin = "anonymous"; }
  s.onload = () => res(true); s.onerror = () => { s.remove(); res(false); }; document.head.appendChild(s);
});
async function onMain( pass, salt, prm) {
  const loaded = () => !!(G.hashwasm && G.hashwasm.argon2id);
  if (!loaded() && !((await script("vendor/argon2.umd.min.js")) && loaded()) && !((await script(CDN, SRI)) && loaded())) throw unavailable("no_library");
  try { return await run(G.hashwasm, pass, salt, prm); } catch (e) { throw unavailable("no_wasm"); }
}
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
  if (typeof Worker === "function") { try { const out = await inWorker(pass, salt, k); last = "worker"; return out; } catch (e) { } }
  const out = await onMain(pass, salt, k); last = "main"; return out;
}
const setEngine = ( f) => { override = f || null; };
const lastEngine = () => last;

return { DEFAULT, LIMITS, argonOf, derive, setEngine, lastEngine };
})();
if (typeof module === "object" && module) module.exports = TrellisKdf;
else globalThis.TrellisKdf = TrellisKdf;
