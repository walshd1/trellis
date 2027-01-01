/* Wave 13 C, FULL-MINDWTR row 29: offline transcription ("On this device (offline)" in Settings → AI → Voice capture).
 * Loaded on first use by js/ai/stt-offline.js, never at start-up (and never while Features → AI is off). Global TrellisSttLocal:
 *   MODELS {tiny, base}: label and approximate size;  support() → {ok, reason};  BUILTIN: the pinned built-in runtime files
 *   download(id, {source, token?, signal, onProgress(done, total)})  has(id)  info(id) → {language, runtime}  remove(id)
 *   transcribe(blob, {model, lang, signal, onProgress(done 0…1)}) → text   pcmOf(blob) → Float32Array (16 kHz mono)
 * Nothing is fetched until download(): it reads the manifest (<source>/manifest.json, or <source> itself when it ends in .json),
 * then every file it names, checks each file's SHA-256 against the manifest (a mismatch is refused and nothing is kept) and
 * stores them in the Cache API store "trellis-stt-v1" (not localStorage). <source> is the address set in Settings, or the sync
 * server's /v1/models (then token is the sync token, sent only to that address; server/src/models.js serves its models folder).
 *   manifest.json: {"runtime"?: {"url", "sha256"} | "builtin", "files"?: [{"name", "url", "sha256"}],
 *                   "models": {"tiny": {"url", "sha256", "bytes"?, "language"?: "en" | "multi"}, "base": {…}}}
 *   (URLs relative to the manifest; docs/native.md "Offline speech: hosting a model" has an example)
 * Runtimes:
 *   - built-in (no "runtime", or "builtin"): whisper.cpp for WebAssembly, the app's own vendor/whisper-node.js and
 *     vendor/whisper-node.wasm (scripts/build-web.js VENDOR, the same SHA-384s as BUILTIN below, checked again here), run by
 *     js/ai/stt-whisper-worker.js as a module worker from the app's origin; the model is a whisper.cpp ggml file.
 *   - your own ("runtime": {url, sha256}): a Web Worker script run from its verified bytes (a blob: URL, CSP worker-src),
 *     given its extra "files". Note the page's CSP applies to a blob: worker: it can't compile WebAssembly.
 * Either way the worker gets the model and the files as ArrayBuffers, so transcribing makes no network request:
 *   → {type: "init", model, files: {name: ArrayBuffer}}             ← {type: "ready"} | {type: "error", message}
 *   → {type: "run", id, pcm: Float32Array (16 kHz mono), lang}      ← {type: "progress", id, done}* then
 *                                                                     {type: "text", id, text} | {type: "error", id, message}
 * Cancel (transcribe's signal) terminates the worker; the next transcription starts it again from the cache.
 * Tests: test/w13-cal.smoke.js W13C-09 (a fake engine), test/speech-offline.smoke.js (the built-in runtime, server source, cancel). */
"use strict";
(function () {
  const W = window; const T = LXP("w13c.");
  const CACHE = "trellis-stt-v1", KEY = k => "https://stt.trellis.invalid/" + k, HEX = /^[0-9a-f]{64}$/i;
  const MODELS = { tiny: { label: "tiny", bytes: 75 * 1048576 }, base: { label: "base", bytes: 145 * 1048576 } };
  // The built-in runtime: @fugood/node-whisper-wasm 1.1.3 (MIT), single-thread build. Keep in step with scripts/build-web.js VENDOR.
  const BUILTIN = {
    worker: "js/ai/stt-whisper-worker.js",
    files: [{ name: "whisper-node.js", url: "vendor/whisper-node.js", integrity: "sha384-4Iz0U8DEMBL6VLa7e5ERJmTb6irmAiVTJ0prl9S6jV5Y/kFzNDxFMWuzVEZe8js0", bytes: 132873 },
      { name: "whisper-node.wasm", url: "vendor/whisper-node.wasm", integrity: "sha384-AmuUOHn1trScWnNak7XEPkGFocH5NYJoH/C4Uwumcvc280fhuq4I+hAOaXW6UQTb", bytes: 4112514 }],
  };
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
  /** Whether bytes b match an SRI pin ("sha384-<base64>"): the digest and the pin are compared as hex. */
  const sriOk = async (b, pin) => { const want = [...atob(String(pin).replace(/^sha384-/, ""))].map(c => c.charCodeAt(0).toString(16).padStart(2, "0")).join(""); return hex(await crypto.subtle.digest("SHA-384", b)) === want; };
  /** Fetch an http(s) URL as bytes, reporting progress per chunk (onChunk); no cookies, no cache; headers only when given. → Promise<Uint8Array> */
  async function bytesOf(url, signal, onChunk, headers) {
    if (!/^https?:\/\//i.test(url)) throw new Error("refused: " + url);
    const r = await fetch(url, { signal, credentials: "omit", cache: "no-store", headers: headers || {} }); if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
    if (!r.body || !r.body.getReader) { const b = new Uint8Array(await r.arrayBuffer()); onChunk(b.length); return b; }
    const rd = r.body.getReader(); const parts = []; let n = 0;
    for (;;) { const { value, done } = await rd.read(); if (done) break; parts.push(value); n += value.length; onChunk(value.length); }
    const out = new Uint8Array(n); let o = 0; parts.forEach(p => { out.set(p, o); o += p.length; }); return out;
  }
  /** The built-in runtime's files from the cache, else from the app's own vendor/ folder; each checked against its pinned
   *  SHA-384 (a copy that doesn't match is refused, a stale cached one replaced). → Promise<{name: ArrayBuffer}> */
  async function builtinFiles(signal, onChunk) {
    if (!/^https?:$/i.test(location.protocol) && !/^capacitor:$/i.test(location.protocol)) throw new Error(T("sttHttp", "The built-in speech engine needs the app opened from a web address (not a file on this computer)."));
    const c = await caches.open(CACHE); const out = {};
    for (const f of BUILTIN.files) {
      const hit = await c.match(KEY("builtin/" + f.name)); let b = hit ? new Uint8Array(await hit.arrayBuffer()) : null;
      if (b && !(await sriOk(b, f.integrity))) b = null;
      if (!b) {
        const r = await fetch(new URL(f.url, document.baseURI).href, { signal, credentials: "same-origin" }).catch(() => null);
        if (!r || !r.ok) throw new Error(T("sttNoEngine", "This copy of Trellis doesn't include the built-in speech engine ({name}).", { name: f.url }));
        b = new Uint8Array(await r.arrayBuffer()); if (onChunk) onChunk(b.length);
        if (!(await sriOk(b, f.integrity))) throw new Error(T("sttHash", "A downloaded file ({name}) doesn't match its checksum, so it was refused.", { name: f.url }));
        await c.put(KEY("builtin/" + f.name), new Response(b));
      }
      out[f.name] = b.buffer;
    }
    return out;
  }
  /** Where the manifest is and what its relative URLs resolve against, from the address in Settings. */
  function manifestAt(source) {
    const s = String(source || "").trim();
    if (/\.json(\?.*)?$/i.test(s)) return { manifest: s, base: new URL(".", s).href };
    const base = s.replace(/(?<!\/)\/+$/, "") + "/"; return { manifest: base + "manifest.json", base };
  }
  /** Download model id from o.source: the manifest, then each file, every one checked against its SHA-256 before it is cached. */
  async function download(id, o) {
    if (!MODELS[id]) throw new Error("unknown model " + id);
    const src = String(o.source || "").trim(); if (!/^https?:\/\//i.test(src)) throw new Error(T("sttNoSrc", "Enter the address the model files are served from (or connect a Trellis Sync server)."));
    const { manifest, base } = manifestAt(src); const origin = new URL(base).origin;
    const auth = u => (o.token && new URL(u).origin === origin ? { Authorization: "Bearer " + o.token } : {}); // the sync token goes to the sync server only
    const mr = await fetch(manifest, { signal: o.signal, credentials: "omit", cache: "no-store", headers: auth(manifest) });
    if (mr.status === 401 || mr.status === 403) throw new Error(T("sttDenied", "The model address refused access (HTTP {status}).", { status: mr.status }));
    const man = await TrellisInbound.answer("stt.models", mr);
    const mm = man && man.models && man.models[id];
    const builtin = !!man && (man.runtime == null || man.runtime === "builtin");
    if (!mm || !HEX.test(mm.sha256 || "") || !(builtin || (man.runtime && HEX.test(man.runtime.sha256 || "")))) throw new Error(T("sttManifest", "The model address doesn't offer the {model} model.", { model: id }));
    const list = [[id + "/model", mm]].concat(builtin ? [] : [["runtime", man.runtime]], builtin ? [] : (Array.isArray(man.files) ? man.files : []).filter(f => f && /^[\w.-]{1,80}$/.test(f.name || "") && HEX.test(f.sha256 || "")).map(f => ["files/" + f.name, f]));
    const total = (+mm.bytes || MODELS[id].bytes) + list.slice(1).reduce((a, [, f]) => a + (+f.bytes || 0), 0) + (builtin ? BUILTIN.files.reduce((a, f) => a + f.bytes, 0) : 0); let done = 0;
    const tick = n => { done += n; if (o.onProgress) o.onProgress(Math.min(done, total), Math.max(done, total)); };
    const got = [];
    for (const [key, f] of list) {
      const url = new URL(f.url, base).href; const b = await bytesOf(url, o.signal, tick, auth(url));
      if (hex(await crypto.subtle.digest("SHA-256", b)) !== String(f.sha256).toLowerCase()) throw new Error(T("sttHash", "A downloaded file ({name}) doesn't match its checksum, so it was refused.", { name: key }));
      got.push([key, b]);
    }
    if (builtin) await builtinFiles(o.signal, tick); // the app's own runtime, checked against its pins and kept with the model
    const c = await caches.open(CACHE);
    for (const [key, b] of got) await c.put(KEY(key), new Response(b));
    const language = /^[a-z]{2,3}$/.test(mm.language || "") ? mm.language : "multi";
    await c.put(KEY(id + "/meta"), new Response(JSON.stringify({ files: got.map(g => g[0]).filter(k => k.startsWith("files/")), at: Date.now(), runtime: builtin ? "builtin" : "custom", language }), { headers: { "Content-Type": "application/json" } }));
    stop();
    return true;
  }
  async function has(id) { try { return !!(await (await caches.open(CACHE)).match(KEY(id + "/meta"))); } catch (e) { return false; } }
  /** What was downloaded for model id: {language: "en" | "multi" | …, runtime: "builtin" | "custom"}, or null. */
  async function info(id) { try { const r = await (await caches.open(CACHE)).match(KEY(id + "/meta")); const m = r ? await r.json() : null; return m ? { language: m.language || "multi", runtime: m.runtime || "custom" } : null; } catch (e) { return null; } }
  /** Delete model id from the cache (the shared runtime too once no model is left) and stop its engine. */
  async function remove(id) {
    const c = await caches.open(CACHE); await c.delete(KEY(id + "/meta")); await c.delete(KEY(id + "/model"));
    if (!(await Promise.all(Object.keys(MODELS).map(has))).some(Boolean)) { for (const k of await c.keys()) await c.delete(k); }
    if (eng && eng.id === id) stop();
  }
  /** A recording → 16 kHz mono samples. */
  async function pcmOf(blob) {
    const AC = W.AudioContext || W.webkitAudioContext; const OAC = W.OfflineAudioContext || W.webkitOfflineAudioContext;
    const ctx = new AC(); let buf; try { buf = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { try { ctx.close(); } catch (e) { /* closed */ } }
    const off = new OAC(1, Math.max(1, Math.ceil(buf.duration * 16000)), 16000); const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    return (await off.startRendering()).getChannelData(0).slice();
  }
  let eng = null, seq = 0;
  /** Stop the running engine (if any): its worker ends and every transcription waiting on it fails with err. */
  function stop(err) {
    if (!eng) return; const e = eng; eng = null; e.worker.terminate();
    e.waits.forEach(w => w.rej(err || new Error("stopped"))); e.waits.clear();
  }
  /** The worker that runs model id, started from the cached runtime and model (one at a time). → Promise of the ready engine */
  async function engine(id) {
    if (eng && eng.id === id) return eng.ready;
    stop();
    const notReady = () => new Error(T("sttNotReady", "Download the speech model first (Settings → AI → Voice capture)."));
    const c = await caches.open(CACHE); const meta = await c.match(KEY(id + "/meta")); if (!meta) throw notReady();
    const m = await meta.json(); const model = await c.match(KEY(id + "/model")); if (!model) throw notReady();
    let worker, url = null, files = {};
    if (m.runtime === "builtin") { files = await builtinFiles(); worker = new Worker(new URL(BUILTIN.worker, document.baseURI).href, { type: "module" }); }
    else {
      const rt = await c.match(KEY("runtime")); if (!rt) throw notReady();
      for (const k of m.files || []) { const r = await c.match(KEY(k)); if (r) files[k.slice(6)] = await r.arrayBuffer(); }
      url = URL.createObjectURL(new Blob([await rt.arrayBuffer()], { type: "text/javascript" })); worker = new Worker(url);
    }
    const mb = await model.arrayBuffer(); const waits = new Map();
    const e = { id, worker, waits, language: m.language || "multi" };
    e.ready = new Promise((res, rej) => {
      worker.onmessage = ev => {
        const d = ev.data || {};
        if (d.type === "ready") { if (url) URL.revokeObjectURL(url); res(e); }
        else if (d.id != null && waits.has(d.id)) { const w = waits.get(d.id); if (d.type === "progress") { if (w.prog) w.prog(Math.max(0, Math.min(1, +d.done || 0))); return; } waits.delete(d.id); if (d.type === "text") w.res(String(d.text || "")); else w.rej(new Error(d.message || "transcription failed")); }
        else if (d.type === "error") rej(new Error(d.message || "the speech engine didn't start"));
      };
      worker.onerror = ev => { rej(new Error(ev.message || "the speech engine didn't start")); waits.forEach(w => w.rej(new Error(ev.message || "error"))); waits.clear(); };
      worker.postMessage({ type: "init", model: mb, files }, [mb].concat(Object.values(files)));
    });
    eng = e; e.ready.catch(() => { if (eng === e) stop(); });
    return e.ready;
  }
  /** Transcribe a recording offline with the chosen model (default tiny). o.signal cancels (the worker is stopped);
   *  o.onProgress(0…1) follows the engine. An English-only model always gets "en". → Promise<string> */
  async function transcribe(blob, o = {}) {
    const cancelled = () => Object.assign(new Error(T("sttCancelled", "Transcription cancelled.")), { name: "AbortError" });
    if (o.signal && o.signal.aborted) throw cancelled();
    const id = MODELS[o.model] ? o.model : "tiny"; const e = await engine(id); const pcm = await pcmOf(blob);
    if (o.signal && o.signal.aborted) throw cancelled();
    const lang = e.language !== "multi" ? e.language : o.lang || "";
    return new Promise((res, rej) => {
      const k = ++seq; e.waits.set(k, { res, rej, prog: o.onProgress });
      if (o.signal) o.signal.addEventListener("abort", () => { if (e.waits.has(k)) { e.waits.delete(k); rej(cancelled()); if (eng === e) stop(cancelled()); } }, { once: true });
      e.worker.postMessage({ type: "run", id: k, pcm, lang }, [pcm.buffer]);
    });
  }
  W.TrellisSttLocal = { MODELS, BUILTIN, support, download, has, info, remove, transcribe, pcmOf, CACHE };
})();
