/* Wave H (offline speech engine): the built-in recogniser for js/ai/stt-local.js, a module Web Worker around whisper.cpp
 * compiled to WebAssembly (the single-thread build of the npm package @fugood/node-whisper-wasm, MIT; scripts/build-web.js
 * vendors its whisper-node.js and whisper-node.wasm into vendor/ with pinned SHA-384s). Started by stt-local.js engine() as
 * new Worker("js/ai/stt-whisper-worker.js", {type: "module"}) from the app's own origin, so it is not under the page's CSP
 * (a blob: worker would be, and that CSP allows neither WebAssembly compilation nor the runtime's generated glue).
 * It makes no network request: stt-local.js fetched and checked every file and hands them over as ArrayBuffers.
 * Protocol (the one in stt-local.js's header, plus progress):
 *   → {type: "init", model: ArrayBuffer, files: {"whisper-node.js": ArrayBuffer, "whisper-node.wasm": ArrayBuffer}}
 *                                                   ← {type: "ready"} | {type: "error", message}
 *   → {type: "run", id, pcm: Float32Array (16 kHz mono), lang: "" | "en" | …}
 *                                                   ← {type: "progress", id, done: 0…1}* then {type: "text", id, text} | {type: "error", id, message}
 * Cancelling is stt-local.js terminating this worker (a running transcription can't be interrupted from a message: the
 * WebAssembly call holds the worker's thread). Tests: test/speech-offline.smoke.js (HSP-03 runs the real runtime). */
"use strict";
let rt = null, ctx = 0;
const say = m => self.postMessage(m);
const errText = e => String((e && e.message) || e || "error").slice(0, 300);
/** Start the runtime from the handed-over glue and binary, write the model into its in-memory file system and load it. */
async function init(d) {
  const f = d.files || {}; const glue = f["whisper-node.js"], wasm = f["whisper-node.wasm"];
  if (!glue || !wasm || !d.model) throw new Error("the speech runtime files are missing");
  const url = URL.createObjectURL(new Blob([glue], { type: "text/javascript" }));
  let mod; try { mod = await import(url); } finally { URL.revokeObjectURL(url); }
  const factory = mod.default || mod.createWhisperNodeModule;
  if (!(factory instanceof Function)) throw new Error("the speech runtime didn't load");
  rt = await factory({
    noInitialRun: true, print: () => {}, printErr: () => {}, locateFile: p => p,
    // the binary comes from memory: the glue's own fetch of whisper-node.wasm is never used
    instantiateWasm: (imports, done) => { WebAssembly.instantiate(wasm, imports).then(r => done(r.instance, r.module), e => say({ type: "error", message: errText(e) })); return {}; },
  });
  rt.FS.mkdir("/m"); rt.FS.writeFile("/m/model.bin", new Uint8Array(d.model));
  const r = await rt.__wasm_init_whisper("/m/model.bin", false, false);
  if (!r || r.ok === false) throw new Error((r && r.error) || "the speech model didn't load");
  try { rt.FS.unlink("/m/model.bin"); } catch (e) { /* loaded; the copy only takes memory */ }
  ctx = r.id;
}
/** Transcribe one recording; progress goes out as whisper.cpp reports it (percent → 0…1). → text */
async function run(d) {
  if (!rt) throw new Error("the speech engine isn't ready");
  const lang = /^[a-z]{2,3}$/.test(d.lang || "") ? d.lang : "auto";
  const r = await rt.__wasm_transcribe(ctx, d.pcm, { language: lang, maxThreads: 1, onProgress: p => say({ type: "progress", id: d.id, done: Math.max(0, Math.min(1, Number(p) / 100 || 0)) }) });
  if (!r || r.ok === false) throw new Error((r && r.error) || "transcription failed");
  return String(r.result || "").trim();
}
self.onmessage = async ev => {
  const d = ev.data || {};
  if (d.type === "init") { try { await init(d); say({ type: "ready" }); } catch (e) { say({ type: "error", message: errText(e) }); } }
  else if (d.type === "run") { try { say({ type: "text", id: d.id, text: await run(d) }); } catch (e) { say({ type: "error", id: d.id, message: errText(e) }); } }
};
