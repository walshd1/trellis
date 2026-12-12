/* Types for the Web Worker scripts (app/tsconfig.worker.json). Types only: nothing here exists at run time. */
interface WorkerGlobalScope {
  /** vendor/argon2.umd.min.js (hash-wasm's argon2 build), loaded by js/sync/kdf-worker.js with importScripts. */
  hashwasm?: { argon2id(o: { password: Uint8Array | string; salt: Uint8Array; iterations: number; memorySize: number; parallelism: number; hashLength: number; outputType: "binary" }): Promise<Uint8Array> };
}
