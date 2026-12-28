/* Argon2id in a dedicated worker for lib/kdf.js (package l-crypto): one derivation per worker, so the page stays
 * responsive while 64 MiB are hashed. Started as new Worker("js/sync/kdf-worker.js") from the app's own origin, so the
 * page's CSP (which does not allow WebAssembly compilation) does not apply here. It loads hash-wasm's argon2 build from
 * vendor/ (scripts/build-web.js VENDOR, pinned with SHA-384) and makes no other request.
 * Protocol: → {pass: Uint8Array, salt: Uint8Array, m, t, p}   ← {key: Uint8Array(32)} | {error}
 * lib/kdf.js checked the parameters (argonOf) before it started this worker. Tests: test/key-derivation.smoke.js. */
"use strict";
self.onmessage = async e => {
  const d = e.data || {};
  try {
    if (!self.hashwasm) importScripts("../../vendor/argon2.umd.min.js");
    const key = await self.hashwasm.argon2id({ password: d.pass, salt: d.salt, iterations: d.t, memorySize: d.m, parallelism: d.p, hashLength: 32, outputType: "binary" });
    self.postMessage({ key }, [key.buffer]);
  } catch (err) { self.postMessage({ error: String((err && err.message) || err).slice(0, 200) }); }
};
