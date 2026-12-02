/* Voice capture settings (W10A; prefix w10a, strings w10a.*): the speech model, the audio language, Gemini speech to text, the
 * offline choice (js/ai/stt-offline.js) and keeping the recording as an attachment of the tasks Ramble makes. Loads lazily, the
 * last file of the "ai" Lazy group (js/settings/ai-switch.js; it calls AiSwitch.ready()).
 * Registers: the Settings section slot "voice:settings" of js/settings/ai-switch-tail.js (Voice capture), ACT w10a-v, Layers afa:status, afa:askJSON and act:w9a-rb-add.
 * Tests: test/wave10-ai.smoke.js, test/net-sec.smoke.js, test/w13-cal.smoke.js. */
"use strict";
(() => {
  if (!W10A.test) return;
  const IT = LXP("w10a.");
  const W = window;
  const $1 = $; // js/core/core.js
  const lsGet = lsGetJSON, lsSet = lsSetJSON; // js/core/core.js
  const refreshSet = () => { if (typeof W.refreshSettings === "function") W.refreshSettings(); };
  const isHost = isClaudeHost; // js/core/core.js
  const T = W10A.test;

  /* ======================================================================
     2. VOICE CAPTURE: SPEECH MODEL, AUDIO LANGUAGE, GEMINI, KEEP THE RECORDING
     ====================================================================== */
  const VC_KEY = "w10a-voice-v1";
  const vc = () => Object.assign({ keep: false }, lsGet(VC_KEY, {}) || {});
  const STT_LANGS = ["en", "es", "fr", "de", "it", "pt", "nl", "pl", "ru", "uk", "tr", "ar", "fa", "he", "hi", "ja", "ko", "zh", "sv", "da", "fi", "no", "cs", "hu", "ro", "el", "bg", "th", "vi", "id"];
  const langName = (code, ui) => { try { return new Intl.DisplayNames([ui || "en"], { type: "language" }).of(code) || code; } catch (e) { return code; } };
  const STT_DEF = { openai: { base: "https://api.openai.com/v1", model: "whisper-1" }, gemini: { base: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash" } };
  const sttBase = c => (c.baseUrl || (STT_DEF[c.provider] || STT_DEF.openai).base).trim().replace(/\/+$/, "");
  const verr = (code, message) => Object.assign(new Error(message), { code });
  /** fetch with the AI settings' timeout (an AbortController aborts it after timeout seconds, at least 5). */
  async function tfetch(url, init) {
    const c = W.AFA.cfg(); const sec = Math.max(5, +c.timeout || 60); const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tm = ctl ? setTimeout(() => ctl.abort(), sec * 1000) : null;
    try { return await fetch(url, Object.assign({}, init, ctl ? { signal: ctl.signal } : {})); }
    catch (e) { throw verr(ctl && ctl.signal.aborted ? "timeout" : "network", ctl && ctl.signal.aborted ? LX("w9a.errTimeout", "The AI provider didn't answer within {s} seconds. Try again or raise the timeout in Settings → AI.", { s: sec }) : LX("afa.errNet", "Couldn't reach the AI provider. Check the address and your connection.")); }
    finally { if (tm) clearTimeout(tm); }
  }
  /** The error for a failed provider response: the provider's own message, else the generic HTTP one. */
  const httpErr = (r, j) => verr("http", (j && j.error && (j.error.message || j.error)) || LX("afa.errHttp", "The AI provider answered with an error (HTTP {status}).", { status: r.status }));
  /** A Blob as base64 (without the data: prefix). → Promise<string> */
  const blobB64 = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = () => rej(fr.error); fr.readAsDataURL(b); });
  /** Decode any recording the browser can play and re-encode it as 16 kHz mono 16-bit WAV. */
  async function toWav(blob) {
    const AC = W.AudioContext || W.webkitAudioContext; if (!AC || typeof OfflineAudioContext === "undefined") throw new Error("no audio");
    const ctx = new AC(); let buf; try { buf = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { try { ctx.close(); } catch (e) {} }
    const rate = 16000; const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * rate)), rate);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const dv = new DataView(new ArrayBuffer(44 + pcm.length * 2)); const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); dv.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, "data"); dv.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) { const s = Math.max(-1, Math.min(1, pcm[i])); dv.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return new Blob([dv.buffer], { type: "audio/wav" });
  }
  const GEM_AUDIO = ["audio/wav", "audio/mp3", "audio/mpeg", "audio/aiff", "audio/aac", "audio/ogg", "audio/flac"];
  /** Transcribe a recording with Gemini (audio re-encoded as WAV when Gemini can't read its type). → Promise<string> */
  async function geminiTranscribe(blob, c, key, lang) {
    let b = blob, mime = String(blob.type || "").split(";")[0].trim().toLowerCase();
    if (!GEM_AUDIO.includes(mime)) { try { b = await toWav(blob); mime = "audio/wav"; } catch (e) { mime = mime || "audio/webm"; } }
    const model = String(c.sttModel || c.model || STT_DEF.gemini.model).replace(/^models\//, "");
    const prompt = `Transcribe this recording word for word${lang ? ` (the speaker uses ${langName(lang)})` : ", in the language spoken"}. Reply with only the transcript text: no timestamps, speaker labels or comments. Reply with nothing if no speech is heard.`;
    T.lastSttPrompt = prompt;
    const body = { contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: await blobB64(b) } }] }] };
    const r = await tfetch(sttBase(c) + "/models/" + encodeURIComponent(model) + ":generateContent", { method: "POST", headers: Object.assign({ "content-type": "application/json" }, key ? { "x-goog-api-key": key } : {}), body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw httpErr(r, j);
    const cand = (j.candidates || [])[0] || {};
    return ((cand.content || {}).parts || []).filter(p => !p.thought).map(p => p.text || "").join("").trim();
  }
  /** Speech to text through the configured provider: OpenAI-compatible /audio/transcriptions or Gemini generateContent. */
  async function transcribe(blob, name) {
    T.lastRec = { blob, name: name || "audio.webm", type: blob.type || "audio/webm" };
    if (W13C.localStt()) return W13C.stt(blob); // offline, on this device (js/ai/stt-local.js)
    const A = W.AFA; const c = A.cfg(); const st = A.status();
    if (!st.stt) throw verr("unavailable", IT("noStt", "Speech to text needs an OpenAI-compatible or Gemini provider (Settings → AI)."));
    const key = await A.keyStore.get(); const lang = STT_LANGS.includes(c.sttLang) ? c.sttLang : "";
    if (c.provider === "gemini") return geminiTranscribe(blob, c, key, lang);
    const fd = new FormData(); fd.append("file", blob, name || "audio.webm"); fd.append("model", c.sttModel || STT_DEF.openai.model); if (lang) fd.append("language", lang);
    const r = await tfetch(sttBase(c) + "/audio/transcriptions", { method: "POST", headers: key ? { Authorization: "Bearer " + key } : {}, body: fd });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw httpErr(r, j);
    return String(j.text || "");
  }
  if (W.AFA && W.AFA.status) {
    Layers.add("afa:status", (args, inner) => { const s = inner(args); if (s && ((s.ok && s.kind === "web" && W.AFA.cfg().provider === "gemini") || (W13C.localStt() && (lpGet("sttLocalReady", "") || lpGet("sttEngine", ""))))) s.stt = true; return s; });
    W.AFA.transcribe = transcribe;
    const rb = () => (W.W9A && W9A.test && W9A.test.RB) || {};
    Layers.add("afa:askJSON", (args, inner) => (W13C.localStt() && rb().state === "extracting" ? W13C.call("rambleSplit", rb().transcript).then(r => r || inner(args)) : inner(args))); // offline Ramble: quick-add rules
  }
  /** The Voice capture Settings section: which engine transcribes, the speech model, audio language and keep-the-recording. */
  function voiceHTML() {
    const A = W.AFA; if (!A || !A.cfg) return "";
    const c = A.cfg(); const st = A.status(); const ui = document.documentElement.lang || "en"; const v = vc(); const loc = W13C.localStt();
    const pick = isHost() ? "" : `<label>${esc(LX("w13c.sttWith", "Transcribe with"))}<select class="ctl" data-act-change="w13c" data-op="sttProv"><option value="">${esc(LX("w13c.sttAi", "My AI provider"))}</option><option value="local" ${loc ? "selected" : ""}>${esc(LX("w13c.sttLocal", "On this device (offline)"))}</option></select></label>`;
    const lang = `<label>${esc(IT("vLang", "Audio language"))}<select class="ctl" data-act-change="w10a-v" data-k="sttLang"><option value="">${esc(IT("vAuto", "Detect automatically"))}</option>${STT_LANGS.map(l => `<option value="${l}" ${c.sttLang === l ? "selected" : ""}>${esc(langName(l, ui))}</option>`).join("")}</select></label>`;
    const keep = `<label class="switch"><input type="checkbox" data-act-change="w10a-v" data-k="keep" ${v.keep ? "checked" : ""}><span>${esc(IT("vKeep", "Keep recordings as attachments"))}<div class="sub">${esc(IT("vKeepSub", "Ramble attaches the audio to the tasks it creates. You can still change this in each recording."))}</div></span></label>`;
    const h = `<p class="muted w10a-small">${esc(IT("vSub", "Ramble (the microphone in Quick add) records you, turns speech into text with your AI provider and splits it into tasks."))}</p>` + pick;
    if (loc) return h + `<div class="fl-grid">${lang}</div>${keep}` + W13C.sttHTML();
    const app = !!(W.__TAURI__ && W.__TAURI__.core) || !!(W.Capacitor && typeof W.Capacitor.isNativePlatform === "function" && W.Capacitor.isNativePlatform());
    if (isHost() || app || (st.ok && st.kind !== "web")) return pick + `<p class="muted w10a-small">${esc(IT("vHost", "Here, speak into Quick add with your device's dictation. Ramble with a speech-to-text provider is available in the web and self-hosted Trellis, with your own AI provider."))}</p>`;
    if (!(st.ok && st.kind === "web")) return h + `<p class="muted w10a-small">${esc(IT("vNeedWeb", "Turn on “Use my own AI provider” above with an OpenAI-compatible endpoint or Gemini."))}</p>`;
    if (c.provider !== "openai" && c.provider !== "gemini") return h + `<p class="muted w10a-small">${esc(IT("vNoAnthropic", "Anthropic has no speech-to-text API. Choose an OpenAI-compatible endpoint or Gemini to use Ramble."))}</p>`;
    const ph = c.provider === "gemini" ? (c.model || STT_DEF.gemini.model) : STT_DEF.openai.model;
    return h + `<div class="fl-grid"><label>${esc(IT("vModel", "Speech-to-text model"))}<input class="ctl" data-act-change="w10a-v" data-k="sttModel" value="${esc(c.sttModel || "")}" placeholder="${esc(ph)}" autocomplete="off"></label>
      ${lang}</div>
      ${keep}
      <p class="muted w10a-small">${esc(c.provider === "gemini" ? IT("vGemini", "Gemini receives the audio inside the request (as WAV when the browser records another format).") : IT("vOpenAI", "The audio goes to the endpoint's /audio/transcriptions (Whisper API)."))}</p>`;
  }
  AiSwitch.set("voice:settings", voiceHTML);
  ACT["w10a-v"] = el => { const k = el.dataset.k; if (k === "keep") lsSet(VC_KEY, Object.assign(vc(), { keep: el.checked })); else W.AFA.setCfg({ [k]: el.value.trim() }); refreshSet(); };
  /* "Keep the recording" in the Ramble review step; the audio goes to every task created */
  function keepInject() {
    const m = $1("#modalWrap:not([hidden]) .modal.w9a-rb"); if (!m || !T.lastRec || $1("#w10aKeep", m)) return;
    const add = $1('[data-act="w9a-rb-add"]', m); if (!add) return; const rb = add.closest(".row-btns");
    rb.insertAdjacentHTML("beforebegin", `<label class="switch w10a-keep"><input type="checkbox" id="w10aKeep" ${vc().keep ? "checked" : ""}><span>${esc(IT("keepRec", "Keep the recording as an attachment"))}</span></label>`);
  }
  try { new MutationObserver(() => keepInject()).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  /** Attach the recording to the tasks Ramble made (when Keep the recording is on). → the count attached */
  async function attachRec(made, rec) {
    if (typeof uploadFiles !== "function") return 0;
    const ext = /ogg/.test(rec.type) ? "ogg" : /mp4|m4a|aac/.test(rec.type) ? "m4a" : /wav/.test(rec.type) ? "wav" : "webm";
    const d = new Date(); const pad = n => String(n).padStart(2, "0");
    const name = `${IT("recName", "Recording")} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${ext}`;
    let n = 0;
    for (const t of made) { const cur = S.tasks[t.id]; if (!cur) continue; await uploadFiles(cur, [new File([rec.blob], name, { type: rec.type.split(";")[0] || "audio/webm" })]); n++; }
    T.attached = n; return n;
  }
  if (ACT["w9a-rb-add"]) Layers.add("act:w9a-rb-add", (args, inner) => { const k = $1("#w10aKeep"); const keep = !!(k && k.checked); const rec = T.lastRec; const made = inner(args); if (keep && rec && Array.isArray(made) && made.length) T.attaching = attachRec(made, rec); return made; });
  Object.assign(W10A, { transcribe, toWav });
  AiSwitch.ready(); // the group is in: its slots fill in

  addStyle(`
.w10a-keep{margin:6px 0}
`);
})();
