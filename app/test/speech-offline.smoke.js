/* Wave H: the offline speech engine (js/ai/stt-local.js, js/ai/stt-whisper-worker.js, js/ai/stt-offline.js; prefix w13c).
   Run: NODE_PATH=<repo>/node_modules node app/test/speech-offline.smoke.js   (ONLY=HSP-03 runs one)
   The app is served over http from a small local server (the built-in engine is a module worker from the app's origin, which
   a file:// page can't start); the model files come from a second local server (another origin, CORS) and from the real
   Trellis Sync server (server/src, /v1/models). Every other request is aborted.
   What is real and what is not:
     - the runtime is the real whisper.cpp WebAssembly build (app/vendor/whisper-node.js + .wasm, pinned SHA-384s): it is
       loaded, its model loaded and a recording transcribed in the worker, through the same Download and transcribe calls as
       the app (HSP-03, HSP-04, HSP-06). The suite skips those checks (saying so) when app/vendor has no runtime.
     - the model is synthetic (test/fixtures/whisper-tiny-model.js, made in memory): a valid ggml "tiny" model that turns any
       audio into "hello world". No real speech model could be downloaded here, so recognition quality is not exercised.
     - the microphone is Chromium's fake device (a beep); the Ramble cancel check (HSP-05) uses a stub engine in
       window.TrellisSttEngines that waits until cancelled, so Cancel is clicked while it is surely running. In Firefox and
       WebKit (TRELLIS_BROWSER, test/browser-lib.js) there is no fake microphone: the Ramble parts of HSP-03 and HSP-05 are
       skipped with a "skip - <id>: needs Chromium" line; everything else runs.
     HSP-01 Features → AI off: no js/ai/ or vendor/whisper file loads, nothing is requested from the model address, no cache
            (and with AI on, nothing before Download; index.html names none of the new files)
     HSP-02 a model whose bytes don't match the manifest's SHA-256 is refused; nothing is kept
     HSP-03 Download from the model address: progress, the runtime checked against its pins, the model and runtime cached;
            the real runtime transcribes in its worker with progress and no network request; Ramble makes the task from it
     HSP-04 caching: after a reload the model is still ready and transcribing fetches nothing (model, runtime: from Cache Storage)
     HSP-05 cancel: a slow Download cancelled keeps nothing; a transcription cancelled stops the worker and the next one runs;
            Ramble's Cancel button during an offline transcription
     HSP-06 the sync server as the model source: an empty model address uses <server>/v1/models with the sync token (the
            Settings hint names it); without the token the server refuses
     HSP-07 the phone app (stub Capacitor + TrellisSpeech plugin): js/ai/stt-native.js offers and uses the on-device engine */
"use strict";
const { browserType, isChromium, launchOptions, skipChromiumOnly } = require("./browser-lib.js");
const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
const { lazyIdle, until } = require("./wait-lib");
const { makeModel, HELLO_WORLD } = require("./fixtures/whisper-tiny-model");
const APPDIR = path.resolve(__dirname, "..");
const HAVE_RT = fs.existsSync(path.join(APPDIR, "vendor", "whisper-node.wasm")) && fs.existsSync(path.join(APPDIR, "vendor", "whisper-node.js"));
let n = 0; const fails = []; let browser;
const sha = b => crypto.createHash("sha256").update(b).digest("hex");
const MODEL = makeModel(); const TAMPERED = Buffer.from(MODEL); TAMPERED[TAMPERED.length - 1] ^= 1;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

/** A local HTTP server: handler(req) → {status, headers, body, slow} (slow: stream body in chunks with pauses). CORS open. */
function serve(handler) {
  return new Promise(res => {
    const s = http.createServer(async (req, rsp) => {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization", "access-control-allow-methods": "GET, OPTIONS" };
      if (req.method === "OPTIONS") { rsp.writeHead(204, cors); rsp.end(); return; }
      s.hits.push(req.method + " " + req.url);
      const r = (await handler(req)) || { status: 404 };
      rsp.writeHead(r.status || 200, Object.assign({}, cors, r.headers || {}));
      if (!r.slow) { rsp.end(r.body == null ? "" : r.body); return; }
      for (let o = 0; o < r.body.length && !rsp.destroyed; o += 65536) { rsp.write(r.body.subarray(o, o + 65536)); await new Promise(z => setTimeout(z, 60)); }
      rsp.end();
    });
    s.hits = []; s.listen(0, "127.0.0.1", () => { s.base = "http://127.0.0.1:" + s.address().port; res(s); });
  });
}
/** The app/ folder over http (no CSP header: the page's own meta CSP applies to the page). */
const appSrv = () => serve(req => {
  const u = decodeURIComponent(req.url.split(/[?#]/)[0]); const f = path.join(APPDIR, u === "/" ? "index.html" : u);
  if (!f.startsWith(APPDIR + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return { status: 404 };
  return { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }, body: fs.readFileSync(f) };
});
const manifest = (o = {}) => JSON.stringify({ models: { tiny: { url: "tiny.bin", sha256: sha(MODEL), bytes: MODEL.length, language: o.language || "en" } } });

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const skip = m => console.log("  skip - " + id + ": " + m);
  const open = async (hash = "#inbox", init) => {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.reqs = []; p.on("request", r => p.reqs.push(r.url()));
    await p.route(/^https?:\/\//, r => (/^http:\/\/127\.0\.0\.1:\d+\//.test(r.request().url()) ? r.continue() : r.abort()));
    if (init) await p.addInitScript(init.fn, init.arg);
    await p.goto(app.base + "/index.html" + hash); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    p.ev = (f, a) => p.evaluate(f, a); p.wait = (ms = 150) => p.waitForTimeout(ms); p.go = r => p.ev(r => go(r), r).then(() => p.wait(250)).then(() => lazyIdle(p));
    p.sec = () => p.ev(() => (document.querySelector('[data-sec="w10a-voice"]') || {}).innerText || "");
    return p;
  };
  try { await fn({ ctx, ok, open, skip }); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const p of ctx.pages()) if (p.errs && p.errs.length) { fails.push(id + ": page errors " + p.errs.join(" | ")); console.log("FAIL " + id + ": page errors " + p.errs.join(" | ")); } await ctx.close(); }
};
/** A WAV recording (16-bit mono, 16 kHz) of a tone, made in the page. */
const wavIn = (p, sec = 2) => p.evaluateHandle(sec => {
  const rate = 16000, n = rate * sec, b = new ArrayBuffer(44 + n * 2), v = new DataView(b); const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(8000 * Math.sin(i * 0.06)), true);
  return new Blob([b], { type: "audio/wav" });
}, sec);
/** Settings → AI → Voice capture with "On this device (offline)" chosen. */
async function offlineSettings(p) { await p.go("settings/ai"); await p.wait(300); await p.selectOption('select[data-op="sttProv"]', "local"); await until(p, () => /Download|Ready offline/.test((document.querySelector('[data-sec="w10a-voice"]') || {}).innerText || "")); }
async function setSource(p, url) { await p.fill('input[data-op="sttSrc"]', url); await p.locator('input[data-op="sttSrc"]').dispatchEvent("change"); await p.wait(200); }

let app, models, sync;
(async () => {
  browser = await browserType.launch(launchOptions(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]));
  app = await appSrv();
  models = await serve(req => {
    const m = /^\/(good|bad|slow|multi)(\/.*)$/.exec(req.url); if (!m) return { status: 404 };
    if (m[2] === "/manifest.json") return { headers: { "content-type": "application/json" }, body: manifest({ language: m[1] === "multi" ? "multi" : "en" }) };
    if (m[2] === "/tiny.bin") return { headers: { "content-type": "application/octet-stream" }, body: m[1] === "bad" ? TAMPERED : MODEL, slow: m[1] === "slow" };
    return { status: 404 };
  });
  if (!HAVE_RT) console.log("  note: app/vendor has no whisper-node.js / .wasm (node scripts/build-web.js web vendors them): the real-runtime checks are skipped");

  /* HSP-01: Features → AI off: nothing of the speech engine loads or downloads */
  await T("HSP-01", async ({ ok, open }) => {
    const html = fs.readFileSync(path.join(APPDIR, "index.html"), "utf8");
    ok(!/stt-|whisper/.test(html), "index.html names none of the speech files (start-up weight unchanged: everything is lazy)");
    const pre = { fn: () => { if (!sessionStorage.getItem("h")) { sessionStorage.setItem("h", "1"); localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: {}, settings: { featAI: false } })); localStorage.setItem("trellis-layout-v1", JSON.stringify({ sttProvider: "local", sttLocalReady: "tiny", sttLocalModel: "tiny" })); }
      window.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => true, Plugins: { TrellisSpeech: { available: async () => ({ available: true, onDevice: true }), transcribe: async () => ({ text: "x" }) } } }; } };
    const p = await open("#inbox", pre);
    await p.wait(1500);
    for (const r of ["inbox", "settings", "settings/ai"]) { await p.ev(r => go(r), r); await p.wait(300); }
    const bad = p.reqs.filter(u => /\/js\/ai\/|vendor\/whisper|stt-/.test(u));
    ok(!bad.length, "no js/ai/ file, speech worker, native bridge or runtime is requested (even on a phone with the plugin): " + bad.join(", "));
    ok(!models.hits.length, "nothing is requested from any model address");
    ok(await p.ev(async () => !(await caches.keys()).includes("trellis-stt-v1") && !document.querySelector("#w13cMic, #w9aRambleBtn") && !window.TrellisSttLocal && !window.TrellisSttNative), "no speech cache is opened, no microphone or Ramble button, none of the speech code ran");
    await p.close();
    // AI on: Settings shows the offline choice, but nothing is fetched before Download
    const q = await open("#inbox"); await q.ev(() => localStorage.clear()); await q.reload(); await q.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await offlineSettings(q); await setSource(q, models.base + "/good");
    ok(!models.hits.length && !q.reqs.some(u => /vendor\/whisper|stt-whisper-worker/.test(u)), "with AI on, choosing offline and entering an address fetches nothing before Download");
    ok(/Audio never leaves this device|audio never leaves it/.test(await q.sec()), "the section says the audio never leaves the device");
  });

  /* HSP-02: a tampered model is refused */
  await T("HSP-02", async ({ ok, open }) => {
    const p = await open(); await offlineSettings(p); await setSource(p, models.base + "/bad");
    await p.click('button[data-op="sttDl"]');
    ok(await until(p, () => /checksum/.test(document.querySelector('[data-sec="w10a-voice"]').innerText), null, 15000), "the Settings section reports the checksum mismatch");
    ok(await p.ev(async () => !lpGet("sttLocalReady") && !(await (await caches.open("trellis-stt-v1")).keys()).length), "nothing is kept and the model isn't marked ready");
    ok(!p.reqs.some(u => /vendor\/whisper/.test(u)), "the runtime isn't fetched for a refused model");
  });

  /* HSP-03: Download, then the real runtime transcribes in its worker */
  await T("HSP-03", async ({ ctx, ok, open, skip }) => {
    if (!HAVE_RT) return skip("no runtime in app/vendor");
    if (isChromium) await ctx.grantPermissions(["microphone"]);
    const p = await open(); await offlineSettings(p); await setSource(p, models.base + "/good");
    models.hits.length = 0;
    await p.click('button[data-op="sttDl"]');
    ok(await until(p, () => !!document.querySelector('[data-sec="w10a-voice"] progress'), null, 5000), "a progress bar with Cancel shows while downloading");
    ok(await until(p, () => lpGet("sttLocalReady") === "tiny", null, 30000), "the download finishes and the model is ready");
    await until(p, () => /English only/.test(document.querySelector('[data-sec="w10a-voice"]').innerText), null, 5000);
    ok(/Ready offline/.test(await p.sec()) && /English only/.test(await p.sec()), "Settings shows “Ready offline” and the model's language from the manifest (English only)");
    ok(models.hits.join(",") === "GET /good/manifest.json,GET /good/tiny.bin", "the manifest and the model came from the model address: " + models.hits.join(", "));
    const keys = await p.ev(async () => (await (await caches.open("trellis-stt-v1")).keys()).map(r => r.url.replace("https://stt.trellis.invalid/", "")).sort());
    ok(JSON.stringify(keys) === JSON.stringify(["builtin/whisper-node.js", "builtin/whisper-node.wasm", "tiny/meta", "tiny/model"]), "Cache Storage keeps the model, its record and the built-in runtime: " + keys.join(", "));
    ok(await p.ev(async () => { const c = await caches.open("trellis-stt-v1"); const sri = async k => "sha384-" + btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-384", await (await c.match("https://stt.trellis.invalid/builtin/" + k)).arrayBuffer())))); return (await sri("whisper-node.js")) === TrellisSttLocal.BUILTIN.files[0].integrity && (await sri("whisper-node.wasm")) === TrellisSttLocal.BUILTIN.files[1].integrity; }), "the cached runtime is exactly the pinned build");
    const blob = await wavIn(p, 2); const mark = p.reqs.length;
    const r = await p.evaluate(async b => { const prog = []; const t0 = Date.now(); const text = await TrellisSttLocal.transcribe(b, { model: "tiny", lang: "de", onProgress: d => prog.push(d) }); return { text, prog, ms: Date.now() - t0 }; }, blob);
    ok(r.text === HELLO_WORLD, `the real whisper.cpp runtime loaded the model and transcribed in its worker: “${r.text}” (${r.ms} ms)`);
    ok(r.prog.length >= 1 && r.prog.every(x => x >= 0 && x <= 1), "progress came from the engine (" + r.prog.map(x => x.toFixed(2)).join(" ") + ")");
    const during = p.reqs.slice(mark);
    ok(during.every(u => u === app.base + "/js/ai/stt-whisper-worker.js"), "transcribing requested nothing but the app's own worker script: " + during.join(", "));
    // Ramble, end to end: microphone → stop → offline transcription → the task
    if (!isChromium) return skipChromiumOnly("HSP-03", "fake microphone: Ramble end to end");
    await p.go("inbox"); await p.wait(300);
    await p.click("#w13cMic"); await p.wait(300);
    await p.click('[data-act="w9a-rb-start"]'); await p.waitForTimeout(1200);
    await p.click('[data-act="w9a-rb-stop"]');
    ok(await until(p, () => !!document.querySelector('[data-act="w9a-rb-add"]'), null, 30000), "Ramble finished transcribing the recording and found a task");
    ok((await p.ev(() => document.querySelector("#w9aRbTx").value)) === HELLO_WORLD, "Ramble's transcript is the engine's text");
    await p.click('[data-act="w9a-rb-add"]'); await p.wait(300);
    ok(await p.ev(() => Object.values(S.tasks).some(x => x.title === "hello world")), "the recording became the task “hello world”");
  });

  /* HSP-04: after a reload, the cached model and runtime transcribe with nothing fetched */
  await T("HSP-04", async ({ ok, open, skip }) => {
    if (!HAVE_RT) return skip("no runtime in app/vendor");
    const p = await open(); await offlineSettings(p); await setSource(p, models.base + "/multi");
    await p.click('button[data-op="sttDl"]'); await until(p, () => lpGet("sttLocalReady") === "tiny", null, 30000);
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await offlineSettings(p);
    await until(p, () => /Many languages/.test(document.querySelector('[data-sec="w10a-voice"]').innerText), null, 5000);
    ok(/Ready offline/.test(await p.sec()) && /Many languages/.test(await p.sec()), "after a reload the model is still ready (a multilingual one)");
    models.hits.length = 0; const mark = p.reqs.length;
    const text = await p.evaluate(async b => TrellisSttLocal.transcribe(b, { model: "tiny" }), await wavIn(p, 1.5));
    ok(text === HELLO_WORLD, "transcribed after the reload: “" + text + "”");
    ok(!models.hits.length && !p.reqs.slice(mark).some(u => /vendor\/|tiny\.bin|manifest/.test(u)), "the model and the runtime came from Cache Storage: " + p.reqs.slice(mark).join(", "));
    await p.click('button[data-op="sttRm"]'); await p.wait(500);
    ok(await p.ev(async () => !lpGet("sttLocalReady") && !(await (await caches.open("trellis-stt-v1")).keys()).length), "Remove model empties the cache, runtime included");
  });

  /* HSP-05: cancel */
  await T("HSP-05", async ({ ctx, ok, open, skip }) => {
    if (isChromium) await ctx.grantPermissions(["microphone"]);
    const p = await open(); await offlineSettings(p); await setSource(p, models.base + "/slow");
    await p.click('button[data-op="sttDl"]');
    await until(p, () => { const pg = document.querySelector('[data-sec="w10a-voice"] progress'); return pg && pg.value > 0; }, null, 10000);
    await p.click('button[data-op="sttCancel"]');
    ok(await until(p, () => !document.querySelector('[data-sec="w10a-voice"] progress') && !!document.querySelector('button[data-op="sttDl"]'), null, 10000), "Cancel stops the download and offers Download again");
    ok(await p.ev(async () => !lpGet("sttLocalReady") && !(await (await caches.open("trellis-stt-v1")).keys()).length && !document.querySelector('[data-sec="w10a-voice"] .px-msg.err')), "nothing is kept and no error is shown");
    if (HAVE_RT) {
      await setSource(p, models.base + "/good"); await p.click('button[data-op="sttDl"]'); await until(p, () => lpGet("sttLocalReady") === "tiny", null, 30000);
      const r = await p.evaluate(async b => { const c = new AbortController(); const run = TrellisSttLocal.transcribe(b, { model: "tiny", signal: c.signal }); setTimeout(() => c.abort(), 0); try { await run; return "finished"; } catch (e) { return e.name + ": " + e.message; } }, await wavIn(p, 20));
      ok(r === "AbortError: Transcription cancelled.", "a transcription cancelled right away is rejected as cancelled: " + r);
      const again = await p.evaluate(async b => TrellisSttLocal.transcribe(b, { model: "tiny" }), await wavIn(p, 1.5));
      ok(again === HELLO_WORLD, "the next transcription starts the engine again and works");
    } else console.log("  skip - HSP-05: transcription cancel with the real runtime (no runtime in app/vendor)");
    // Ramble's Cancel button: a stub engine that runs until it is cancelled
    if (!isChromium) return skipChromiumOnly("HSP-05", "fake microphone: Ramble's Cancel button during a transcription");
    await p.ev(() => { window.__aborted = 0; window.TrellisSttEngines = [{ id: "slow", label: "Slow test engine", available: () => true, transcribe: (b, o) => new Promise((res, rej) => { o.onProgress && o.onProgress(0.3); o.signal.addEventListener("abort", () => { window.__aborted++; rej(Object.assign(new Error("Transcription cancelled."), { name: "AbortError" })); }); }) }]; lpSet("sttEngine", "slow"); lpSet("sttLocalReady", "tiny"); });
    await p.go("inbox"); await p.wait(300);
    await p.click("#w13cMic"); await p.wait(300);
    await p.click('[data-act="w9a-rb-start"]'); await p.waitForTimeout(800);
    await p.click('[data-act="w9a-rb-stop"]');
    ok(await until(p, () => !!document.querySelector('.w9a-rb [data-op="sttTxCancel"]'), null, 10000), "while transcribing, Ramble shows progress and a Cancel button");
    ok(await p.ev(() => document.querySelector(".w9a-rb .w13c-tx progress").value === 300 && /Audio never leaves this device/.test(document.querySelector(".w9a-rb").innerText)), "the progress follows the engine; Ramble says the audio stays on the device");
    await p.click('.w9a-rb [data-op="sttTxCancel"]');
    ok(await until(p, () => /Transcription cancelled/.test(document.querySelector(".w9a-rb").innerText) && !!document.querySelector('[data-act="w9a-rb-start"]'), null, 5000), "Cancel stops it: Ramble says so and can record again");
    ok(await p.ev(() => window.__aborted === 1), "the engine got the cancel signal once");
  });

  /* HSP-06: the sync server hosts the model */
  await T("HSP-06", async ({ ok, open, skip }) => {
    const { startApp, TOKEN_A } = require("../../server/test/helpers");
    sync = await startApp({ TRELLIS_SYNC_CORS_ORIGINS: app.base, TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
    fs.mkdirSync(path.join(sync.dataDir, "models")); fs.writeFileSync(path.join(sync.dataDir, "models", "ggml-tiny.en.bin"), MODEL);
    const p = await open();
    await offlineSettings(p); // stt-local.js loads on first use: the Settings section asks for it
    const noTok = await p.ev(async u => { try { await TrellisSttLocal.download("tiny", { source: u }); return "downloaded"; } catch (e) { return e.message; } }, sync.base + "/v1/models");
    ok(/refused access \(HTTP 401\)/.test(noTok), "without the sync token the server refuses: " + noTok);
    await p.ev(s => { TrellisStorage.meta.set("w5dServer", { url: s.url, token: s.token }); }, { url: sync.base, token: TOKEN_A });
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await offlineSettings(p);
    ok(await until(p, u => document.querySelector("[data-w13c-src]").innerText.includes(u + "/v1/models"), sync.base, 8000), "with the address empty, Settings says the sync server's /v1/models is used");
    if (!HAVE_RT) return skip("Download through the sync server needs the built-in runtime (no runtime in app/vendor)");
    await p.click('button[data-op="sttDl"]');
    ok(await until(p, () => lpGet("sttLocalReady") === "tiny", null, 30000), "Download with an empty address fetched the model from the sync server with the token");
    ok(/English only/.test(await p.sec()) || await until(p, () => /English only/.test(document.querySelector('[data-sec="w10a-voice"]').innerText), null, 5000), "the server's generated manifest gave the language (ggml-tiny.en.bin → English only)");
    const text = await p.evaluate(async b => TrellisSttLocal.transcribe(b, { model: "tiny" }), await wavIn(p, 1.5));
    ok(text === HELLO_WORLD, "the self-hosted model transcribes: “" + text + "”");
  });

  /* HSP-07: in the phone app (a stub Capacitor with the TrellisSpeech plugin) the on-device recogniser is offered and used */
  await T("HSP-07", async ({ ok, open }) => {
    const cap = { fn: () => { window.__plug = []; window.Capacitor = { isNativePlatform: () => true, isPluginAvailable: n => n === "TrellisSpeech", Plugins: { TrellisSpeech: {
      available: async () => { window.__plug.push("available"); return { available: true, onDevice: true }; },
      transcribe: async o => { window.__plug.push("transcribe " + o.sampleRate + " " + o.lang + " " + atob(o.audio).length); return { text: "call the dentist" }; },
      cancel: async () => { window.__plug.push("cancel"); return {}; } } } }; } };
    const p = await open("#inbox", cap); await offlineSettings(p);
    ok(await until(p, () => !!document.querySelector('select[data-op="sttEngine"] option[value="device"]'), null, 8000), "Settings offers “This phone's own recogniser (on-device)” as the speech engine");
    ok(p.reqs.some(u => u.endsWith("/js/ai/stt-native.js")) && await p.ev(() => window.__plug[0] === "available"), "js/ai/stt-native.js loaded on first use and asked the plugin whether on-device recognition runs");
    await p.selectOption('select[data-op="sttEngine"]', "device"); await p.wait(400);
    ok(/no model download is needed/.test(await p.sec()) && /Audio never leaves this device/.test(await p.sec()), "with the phone's engine: no download needed, and the audio stays on the device");
    const text = await p.evaluate(async b => W13CM.sttTranscribe(b), await wavIn(p, 1));
    const log = await p.ev(() => window.__plug.slice());
    ok(text === "call the dentist" && log.includes("transcribe 16000  32000"), "the recording went to the plugin as 16 kHz 16-bit PCM (1 s = 32,000 bytes) and its text came back: " + log.join(" | "));
    ok(!p.reqs.some(u => /vendor\/whisper|stt-whisper-worker/.test(u)), "the browser's engine wasn't loaded");
  });

  await browser.close(); app.close(); models.close(); if (sync) await sync.close();
  console.log(`${n} checks, ${fails.length} failed`); if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
