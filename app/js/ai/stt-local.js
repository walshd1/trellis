/* Wave 13 C, FULL-MINDWTR row 29: offline transcription ("On this device (offline)" in Settings → AI → Voice capture).
 * Loaded on first use by js/ai/stt-offline.js, never at start-up. Global TrellisSttLocal:
 *   MODELS {tiny, base}: label and approximate size;  support() → {ok, reason}
 *   download(id, {source, signal, onProgress(done, total)})  has(id)  remove(id)  transcribe(blob, {model, lang}) → text
 * Nothing is fetched until download(): it reads <source>/manifest.json, then every file it names, checks each file's
 * SHA-256 against the manifest (a mismatch is refused and nothing is kept) and stores them in the Cache API store
 * "trellis-stt-v1" (not localStorage). <source> is the address set in Settings, or the sync server's /v1/models.
 *   manifest.json: {"runtime": {"url", "sha256"}, "files": [{"name", "url", "sha256"}]?,
 *                   "models": {"tiny": {"url", "sha256", "bytes"?}, "base": {…}}}   (URLs relative to the manifest)
 * The runtime is the recogniser's Web Worker script. It runs from its verified bytes (a blob: URL, CSP worker-src) and gets
 * the model and the extra files as ArrayBuffers, so transcribing makes no network request:
 *   → {type: "init", model, files: {name: ArrayBuffer}}             ← {type: "ready"} | {type: "error", message}
 *   → {type: "run", id, pcm: Float32Array (16 kHz mono), lang}      ← {type: "text", id, text} | {type: "error", id, message}
 * Providing a real model: build a recogniser such as whisper.cpp for WebAssembly, wrap it in a worker that speaks this
 * protocol (its .wasm listed under "files"), and serve it with ggml tiny / base model files and the manifest from a CDN or
 * the sync server. Tests use a fake engine behind the same interface (test/w13-cal.smoke.js W13C-09). */
"use strict";
(function () {
  const W = window; const T = (k, fb, v) => LX("w13c." + k, fb, v);
  const CACHE = "trellis-stt-v1", KEY = k => "https://stt.trellis.invalid/" + k, HEX = /^[0-9a-f]{64}$/i;
  const MODELS = { tiny: { label: "tiny", bytes: 75 * 1048576 }, base: { label: "base", bytes: 145 * 1048576 } };
  /** Whether offline transcription can run in this browser (WebAssembly, workers, Cache API, audio decoding). → {ok, reason} */
  function support() {
    const lacks = what => ({ ok: false, reason: T("sttLacks", "this browser lacks {what}.", { what }) });
    if (!(W.WebAssembly && WebAssembly.validate)) return lacks("WebAssembly");
    if (!W.Worker) return lacks("Web Workers");
    if (!W.caches) return lacks("Cache Storage");
    if (!(W.OfflineAudioContext || W.webkitOfflineAudioContext)) return lacks("Web Audio");
    if (navigator.deviceMemory && navigator.deviceMemory < 2) return { ok: false, reason: T("sttMem", "this device has less than 2 GB of memory.") };
    return { ok: true };
  }
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  /** Fetch an http(s) URL as bytes, reporting progress per chunk (onChunk); no credentials, no cache. → Promise<Uint8Array> */
  async function bytesOf(url, signal, onChunk) {
    if (!/^https?:\/\//i.test(url)) throw new Error("refused: " + url);
    const r = await fetch(url, { signal, credentials: "omit", cache: "no-store" }); if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
    if (!r.body || !r.body.getReader) { const b = new Uint8Array(await r.arrayBuffer()); onChunk(b.length); return b; }
    const rd = r.body.getReader(); const parts = []; let n = 0;
    for (;;) { const { value, done } = await rd.read(); if (done) break; parts.push(value); n += value.length; onChunk(value.length); }
    const out = new Uint8Array(n); let o = 0; parts.forEach(p => { out.set(p, o); o += p.length; }); return out;
  }
  /** Download model id from o.source: the manifest, then each file, every one checked against its SHA-256 before it is cached. */
  async function download(id, o) {
    if (!MODELS[id]) throw new Error("unknown model " + id);
    const base = String(o.source || "").trim().replace(/\/+$/, "") + "/"; if (!/^https?:\/\//i.test(base)) throw new Error(T("sttNoSrc", "Enter the address the model files are served from (or connect a Trellis Sync server)."));
    const man = await (await fetch(base + "manifest.json", { signal: o.signal, credentials: "omit", cache: "no-store" })).json().catch(() => null);
    const mm = man && man.models && man.models[id];
    if (!mm || !HEX.test(mm.sha256 || "") || !man.runtime || !HEX.test(man.runtime.sha256 || "")) throw new Error(T("sttManifest", "The model address doesn't offer the {model} model.", { model: id }));
    const list = [[id + "/model", mm], ["runtime", man.runtime]].concat((Array.isArray(man.files) ? man.files : []).filter(f => f && /^[\w.-]{1,80}$/.test(f.name || "") && HEX.test(f.sha256 || "")).map(f => ["files/" + f.name, f]));
    const total = (+mm.bytes || MODELS[id].bytes) + list.slice(1).reduce((a, [, f]) => a + (+f.bytes || 0), 0); let done = 0;
    const got = [];
    for (const [key, f] of list) {
      const b = await bytesOf(new URL(f.url, base).href, o.signal, n => { done += n; if (o.onProgress) o.onProgress(Math.min(done, total), Math.max(done, total)); });
      if (hex(await crypto.subtle.digest("SHA-256", b)) !== String(f.sha256).toLowerCase()) throw new Error(T("sttHash", "A downloaded file ({name}) doesn't match its checksum, so it was refused.", { name: key }));
      got.push([key, b]);
    }
    const c = await caches.open(CACHE);
    for (const [key, b] of got) await c.put(KEY(key), new Response(b));
    await c.put(KEY(id + "/meta"), new Response(JSON.stringify({ files: got.map(g => g[0]).filter(k => k.startsWith("files/")), at: Date.now() }), { headers: { "Content-Type": "application/json" } }));
    if (eng) { eng.worker.terminate(); eng = null; }
    return true;
  }
  async function has(id) { try { return !!(await (await caches.open(CACHE)).match(KEY(id + "/meta"))); } catch (e) { return false; } }
  /** Delete model id from the cache (the shared runtime too once no model is left) and stop its engine. */
  async function remove(id) {
    const c = await caches.open(CACHE); await c.delete(KEY(id + "/meta")); await c.delete(KEY(id + "/model"));
    if (!(await Promise.all(Object.keys(MODELS).map(has))).some(Boolean)) { for (const k of await c.keys()) await c.delete(k); }
    if (eng && eng.id === id) { eng.worker.terminate(); eng = null; }
  }
  /** A recording → 16 kHz mono samples. */
  async function pcmOf(blob) {
    const AC = W.AudioContext || W.webkitAudioContext; const OAC = W.OfflineAudioContext || W.webkitOfflineAudioContext;
    const ctx = new AC(); let buf; try { buf = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { try { ctx.close(); } catch (e) { /* closed */ } }
    const off = new OAC(1, Math.max(1, Math.ceil(buf.duration * 16000)), 16000); const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    return (await off.startRendering()).getChannelData(0).slice();
  }
  let eng = null, seq = 0;
  /** The worker that runs model id, started from the cached runtime and model (one at a time). → Promise of the ready engine */
  async function engine(id) {
    if (eng && eng.id === id) return eng.ready;
    if (eng) { eng.worker.terminate(); eng = null; }
    const c = await caches.open(CACHE); const meta = await c.match(KEY(id + "/meta"));
    if (!meta) throw new Error(T("sttNotReady", "Download the speech model first (Settings → AI → Voice capture)."));
    const m = await meta.json(); const rt = await c.match(KEY("runtime")); const model = await c.match(KEY(id + "/model"));
    if (!rt || !model) throw new Error(T("sttNotReady", "Download the speech model first (Settings → AI → Voice capture)."));
    const files = {}; for (const k of m.files || []) { const r = await c.match(KEY(k)); if (r) files[k.slice(6)] = await r.arrayBuffer(); }
    const url = URL.createObjectURL(new Blob([await rt.arrayBuffer()], { type: "text/javascript" }));
    const worker = new Worker(url); const mb = await model.arrayBuffer(); const waits = new Map();
    const e = { id, worker, waits };
    e.ready = new Promise((res, rej) => {
      worker.onmessage = ev => { const d = ev.data || {}; if (d.type === "ready") { URL.revokeObjectURL(url); res(e); } else if (d.id != null && waits.has(d.id)) { const w = waits.get(d.id); waits.delete(d.id); if (d.type === "text") w.res(String(d.text || "")); else w.rej(new Error(d.message || "transcription failed")); } else if (d.type === "error") rej(new Error(d.message || "the speech engine didn't start")); };
      worker.onerror = ev => { rej(new Error(ev.message || "the speech engine didn't start")); waits.forEach(w => w.rej(new Error(ev.message || "error"))); waits.clear(); };
      worker.postMessage({ type: "init", model: mb, files }, [mb].concat(Object.values(files)));
    });
    eng = e; e.ready.catch(() => { if (eng === e) { worker.terminate(); eng = null; } });
    return e.ready;
  }
  /** Transcribe a recording offline with the chosen model (default tiny). → Promise<string> */
  async function transcribe(blob, o = {}) {
    const id = MODELS[o.model] ? o.model : "tiny"; const e = await engine(id); const pcm = await pcmOf(blob);
    return new Promise((res, rej) => { const k = ++seq; e.waits.set(k, { res, rej }); e.worker.postMessage({ type: "run", id: k, pcm, lang: o.lang || "" }, [pcm.buffer]); });
  }
  W.TrellisSttLocal = { MODELS, support, download, has, remove, transcribe, CACHE };
})();
