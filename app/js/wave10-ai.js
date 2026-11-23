/* Wave 10, builder C (prefix w10a): AI chat answers and saved chats, voice capture settings and Gemini speech to text,
 * a larger categorised template gallery, PDF export with Unicode text / images / table grid lines, PDF embeds by web
 * address and link preview cards in the desktop and mobile apps. Test ids W10A-xx (test/wave10-ai.smoke.js), cited in
 * docs/benchmarks/FULL-*.md.
 *   1. AI chat (FULL-APPFLOWY 169): every answer has Add to page, Copy, Make tasks and (the last one) Regenerate. Chats are
 *      saved on this device (localStorage "w10a-chats-v1": questions and answers only, never keys or settings) and listed
 *      beside the chat: open to continue, rename, delete. Per device on purpose: chats can quote private notes and are
 *      not worth a sync conflict. js/appflowy-ai.js exposes its chat state as AFA.chat for this.
 *   2. Voice capture (FULL-MINDWTR 29): Settings → AI → Voice capture sets the speech-to-text model and the audio
 *      language; Ramble now also works with Gemini (audio sent as inline data to generateContent; recordings in formats
 *      Gemini doesn't list are converted to 16 kHz WAV on the device); "Keep the recording" attaches the audio to every
 *      task Ramble creates. "On this device (offline)" (wave 13 C, row 29) transcribes with a local model: js/wave13-cal.js.
 *   3. Template gallery (FULL-TODOIST 147): 45 templates in 11 categories with search, category filters and a preview.
 *      Names, descriptions and categories are translated; the section and task names inside the 40 new templates are English (the
 *      five original templates keep their translated tasks).
 *   4. PDF export (FULL-APPFLOWY 125): wraps the wave-9 writer. Pages in the standard fonts' range stay small (Helvetica);
 *      other text embeds DejaVu Sans (jsDelivr, dejavu-fonts-ttf@2.37.3), subset on the device to the glyphs used, with a
 *      ToUnicode map so the text can be searched and copied. Images (attachments, data: and CORS-readable https) are
 *      embedded as JPEG; Markdown tables are drawn with grid lines. When the font can't load (offline, claude.ai CSP,
 *      desktop CSP) or the page uses scripts that need shaping (Arabic, Hebrew, Indic, Thai, CJK), the print dialog opens.
 *   5. PDF by web address (FULL-APPFLOWY 20) embeds where the page's Content Security Policy allows frames from other
 *      sites (PWA, browser, self-hosted, mobile); claude.ai and the desktop app keep the link. Link preview cards
 *      (FULL-APPFLOWY 21) in the desktop and mobile apps fetch the page through the platform HTTP layer (js/platform.js)
 *      when there is no sync server; private and loopback addresses are refused. */
"use strict";
const W10A = (() => {
  if (typeof window === "undefined") return {};
  const W = window;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w10a." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const cat = (id, c) => { if (typeof W.SETTINGS_CATEGORY_OF === "object" && W.SETTINGS_CATEGORY_OF) W.SETTINGS_CATEGORY_OF[id] = c; };
  const refreshSet = () => { if (typeof W.refreshSettings === "function") W.refreshSettings(); };
  const isHost = () => !!(W.claude && typeof W.claude.use === "function");
  const T = {}; // test hooks

  /* ======================================================================
     1. AI CHAT: ANSWER ACTIONS AND SAVED CHATS
     ====================================================================== */
  const CHAT_KEY = "w10a-chats-v1";
  const CS = { cur: null, ren: null, del: null, booted: false };
  const chA = () => (W.AFA && W.AFA.chat) || null;
  const chatsLoad = () => { const v = lsGet(CHAT_KEY, null); return v && v.v === 1 && Array.isArray(v.list) ? v.list : []; };
  const chatsSave = list => lsSet(CHAT_KEY, { v: 1, list: list.slice(0, 100) });
  const chatTitle = msgs => { const u = (msgs || []).find(m => m.role === "user"); return u ? String(u.content).replace(/\s+/g, " ").trim().slice(0, 60) : IT("chatUntitled", "New chat"); };
  const srcNow = () => (typeof lpGet === "function" ? lpGet("afaChatSrc", null) : null);
  /** Save the open conversation (creates an entry on its first message). Only roles and text are kept. */
  function persist() {
    const A = chA(); if (!A || !A.st.msgs.length) return null;
    const list = chatsLoad(); const now = Date.now(); let c = CS.cur && list.find(x => x.id === CS.cur);
    if (!c) { c = { id: "c" + now.toString(36) + Math.random().toString(36).slice(2, 6), title: chatTitle(A.st.msgs), created: now }; list.unshift(c); CS.cur = c.id; }
    c.msgs = A.st.msgs.slice(-200).map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 20000) }));
    c.src = srcNow(); c.at = now;
    list.sort((a, b) => (b.at || 0) - (a.at || 0)); chatsSave(list); return c;
  }
  const rerender = () => { const A = chA(); if (A && A.render) A.render(); else if (typeof renderBody === "function") renderBody(); };
  async function send(q) {
    const A = chA(); if (!A || !String(q || "").trim()) return;
    const p = A.send(q); persist(); await p; persist(); rerender();
  }
  function openChat(id) {
    const A = chA(); const c = chatsLoad().find(x => x.id === id); if (!A || !c) return;
    A.st.msgs = (c.msgs || []).map(m => ({ role: m.role, content: m.content })); A.st.error = ""; CS.cur = c.id; CS.ren = null; CS.del = null;
    if (c.src !== undefined && typeof lpSet === "function") lpSet("afaChatSrc", c.src || null);
    rerender();
  }
  function newChat() { const A = chA(); if (!A) return; if (A.st.busy) return; A.st.msgs = []; A.st.error = ""; CS.cur = null; CS.ren = null; CS.del = null; rerender(); }
  /** Answer text with [t:id] / [p:id] citations turned into page links (pages) or titles (plain text). */
  const citeTitle = (k, id) => { if (k === "t") { const t = S.tasks[id]; return t ? t.title : ""; } const p = W.AFP && W.AFP.get && W.AFP.get(id); return p ? (W.AFP.titleOf ? W.AFP.titleOf(p) : p.title) || "" : ""; };
  const toPlain = md => String(md || "").replace(/\[([tp]):([\w-]+)\]/g, (m, k, id) => { const t = citeTitle(k, id); return t ? "“" + t + "”" : ""; }).replace(/[ \t]+\n/g, "\n").trim();
  const toPageMd = md => String(md || "").replace(/\[([tp]):([\w-]+)\]/g, (m, k, id) => { const t = citeTitle(k, id); return t ? `[[${k === "t" ? "task" : "page"}:${id}|${t.replace(/[\]|\n]/g, " ")}]]` : ""; }).trim();
  const msgAt = i => { const A = chA(); const m = A && A.st.msgs[+i]; return m && m.role === "assistant" ? m : null; };
  function chatListHTML() {
    const list = chatsLoad(); const A = chA(); const busy = !!(A && A.st.busy);
    const fmt = at => { try { return new Date(at).toLocaleDateString(document.documentElement.lang || undefined, { month: "short", day: "numeric" }); } catch (e) { return ""; } };
    return `<aside class="w10a-chats" aria-label="${esc(IT("chats", "Saved chats"))}"><div class="w10a-chats-h"><b>${esc(IT("chats", "Saved chats"))}</b><button type="button" class="btn sm" data-act="w10a-chat-new" ${busy ? "disabled" : ""}>${ic("plus")}${esc(IT("newChat", "New chat"))}</button></div>
      ${list.length ? `<ul class="w10a-chat-list">${list.map(c => CS.ren === c.id
        ? `<li class="on"><form class="w10a-ren" data-form="w10a-chat-ren" data-id="${esc(c.id)}"><input class="ctl" name="t" value="${esc(c.title || "")}" maxlength="120" aria-label="${esc(IT("renameL", "Chat name"))}" autocomplete="off"><button class="btn sm primary">${esc(IT("save", "Save"))}</button></form></li>`
        : `<li class="${CS.cur === c.id ? "on" : ""}"><button type="button" class="w10a-chat-open" data-act="w10a-chat-open" data-v="${esc(c.id)}" ${busy ? "disabled" : ""} ${CS.cur === c.id ? 'aria-current="true"' : ""}><span class="w10a-ct">${esc(c.title || IT("chatUntitled", "New chat"))}</span><span class="muted w10a-small">${esc(fmt(c.at))} · ${esc(IT("msgN", "{count, plural, one {# message} other {# messages}}", { count: (c.msgs || []).length }))}</span></button>
          <button type="button" class="icon-btn sm" data-act="w10a-chat-ren" data-v="${esc(c.id)}" aria-label="${esc(IT("rename", "Rename"))}" title="${esc(IT("rename", "Rename"))}">${ic("edit")}</button>${CS.del === c.id
          ? `<button type="button" class="btn sm danger" data-act="w10a-chat-del" data-v="${esc(c.id)}">${esc(IT("confirmDel", "Confirm delete"))}</button>`
          : `<button type="button" class="icon-btn sm" data-act="w10a-chat-del" data-v="${esc(c.id)}" aria-label="${esc(IT("delete", "Delete"))}" title="${esc(IT("delete", "Delete"))}">${ic("trash")}</button>`}</li>`).join("")}</ul>`
        : `<p class="muted w10a-small">${esc(IT("chatsEmpty", "Your chats are saved here on this device. Open one to continue it."))}</p>`}</aside>`;
  }
  function actsHTML(i, last) {
    const b = (act, icon, label) => `<button type="button" class="btn sm" data-act="${act}" data-v="${i}">${ic(icon)}${esc(label)}</button>`;
    return `<div class="w10a-acts" role="group" aria-label="${esc(IT("ansActs", "Answer actions"))}">${W.AFP && W.AFP.create ? b("w10a-ans-page", "note", IT("toPage", "Add to page")) : ""}${b("w10a-ans-copy", "copy", IT("copy", "Copy"))}${b("w10a-ans-tasks", "done", IT("makeTasks", "Make tasks"))}${last ? b("w10a-ans-regen", "repeat", IT("regen", "Regenerate")) : ""}</div>`;
  }
  if (typeof BODY !== "undefined" && BODY["afa-chat"]) {
    const b0 = BODY["afa-chat"];
    BODY["afa-chat"] = function () {
      const A = chA();
      if (A && !CS.booted) { CS.booted = true; if (!A.st.msgs.length && !CS.cur) { const last = chatsLoad()[0]; if (last) { A.st.msgs = (last.msgs || []).map(m => ({ role: m.role, content: m.content })); CS.cur = last.id; } } }
      return `<div class="w10a-chatwrap"><div class="w10a-chatmain">${b0.apply(this, arguments)}</div>${chatListHTML()}</div>`;
    };
  }
  AFTER.push(m => {
    if (!m || m.kind !== "afa-chat") return; const A = chA(); if (!A) return;
    const idx = A.st.msgs.map((x, i) => (x.role === "assistant" ? i : -1)).filter(i => i >= 0);
    $all(".afa-chat-log .afa-msg.assistant:not(.muted)").forEach((el, k) => { const i = idx[k]; if (i == null || el.querySelector(".w10a-acts")) return; el.insertAdjacentHTML("beforeend", A.st.busy ? "" : actsHTML(i, i === A.st.msgs.length - 1)); });
  });
  ACT["form:afa-chat"] = f => { const q = f.q.value; f.q.value = ""; send(q); };
  ACT["afa-chat-clear"] = () => newChat();
  ACT["w10a-chat-new"] = () => newChat();
  ACT["w10a-chat-open"] = (el, e, c) => openChat(c.v);
  ACT["w10a-chat-ren"] = (el, e, c) => { CS.ren = c.v; CS.del = null; rerender(); setTimeout(() => { const i = $1(".w10a-ren input"); if (i) { i.focus(); i.select(); } }, 30); };
  ACT["form:w10a-chat-ren"] = f => { const list = chatsLoad(); const c = list.find(x => x.id === f.dataset.id); const v = f.t.value.replace(/\s+/g, " ").trim(); if (c && v) { c.title = v.slice(0, 120); chatsSave(list); } CS.ren = null; rerender(); };
  ACT["w10a-chat-del"] = (el, e, c) => {
    if (CS.del !== c.v) { CS.del = c.v; rerender(); return; }
    chatsSave(chatsLoad().filter(x => x.id !== c.v)); CS.del = null;
    if (CS.cur === c.v) { const A = chA(); if (A) { A.st.msgs = []; A.st.error = ""; } CS.cur = null; }
    rerender(); toast(IT("chatDeleted", "Chat deleted"));
  };
  ACT["w10a-ans-copy"] = (el, e, c) => {
    const m = msgAt(c.v); if (!m) return; const text = toPlain(m.content); T.lastCopy = text;
    const fallback = () => { try { const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast(IT("copied", "Copied")); } catch (x) { toast(IT("notCopied", "Couldn't copy. Select the text and copy it instead.")); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(IT("copied", "Copied")), fallback); else fallback();
  };
  ACT["w10a-ans-regen"] = () => {
    const A = chA(); if (!A || A.st.busy) return; const ms = A.st.msgs; const i = ms.length - 1;
    if (i < 1 || ms[i].role !== "assistant" || ms[i - 1].role !== "user") return;
    const q = ms[i - 1].content; ms.splice(i - 1, 2); send(q);
  };
  ACT["w10a-ans-tasks"] = (el, e, c) => { const m = msgAt(c.v); if (!m || !W.AFA || !W.AFA.openWriter) return; W.AFA.openWriter({ text: toPlain(m.content), sel: null, title: IT("chatName", "AI chat") }, "items"); };
  ACT["w10a-ans-page"] = (el, e, c) => {
    const m = msgAt(c.v); if (!m || !W.AFP) return; const A = chA();
    const pages = (W.AFP.pages ? W.AFP.pages() : []).filter(p => !p.deletedAt).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 200);
    const q = (A.st.msgs[+c.v - 1] || {}).content || "";
    openModal(`<h2>${esc(IT("toPageT", "Add the answer to a page"))}</h2><form class="stack" data-form="w10a-ans-page" data-i="${esc(String(c.v))}" autocomplete="off">
      <label class="lbl">${esc(IT("pageL", "Page"))}<select class="ctl" name="pg" data-act-change="w10a-pg-pick"><option value="__new">${esc(IT("newPage", "New page"))}</option>${pages.map(p => `<option value="${esc(p.id)}">${esc((W.AFP.titleOf ? W.AFP.titleOf(p) : p.title) || IT("untitled", "Untitled"))}</option>`).join("")}</select></label>
      <label class="lbl w10a-newtitle">${esc(IT("newPageTitle", "Title of the new page"))}<input class="ctl" name="title" value="${esc(String(q).replace(/\s+/g, " ").trim().slice(0, 80))}" maxlength="300"></label>
      <p class="muted w10a-small">${esc(IT("toPageSub", "Items the answer cites become links on the page. An existing page gets the answer at the end."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("toPage", "Add to page"))}</button></div></form>`);
  };
  ACT["w10a-pg-pick"] = el => { const l = $1("#modalWrap .w10a-newtitle"); if (l) l.hidden = el.value !== "__new"; };
  ACT["form:w10a-ans-page"] = f => {
    const m = msgAt(f.dataset.i); if (!m || !W.AFP) return closeModal(); const md = toPageMd(m.content); const id = f.pg.value; let p, undo;
    if (id === "__new") { p = W.AFP.create({ title: f.title.value.trim() || IT("chatName", "AI chat"), body: md }); undo = () => { W.AFP.trash(p.id); if (W.AFP.purge) W.AFP.purge(p.id); }; }
    else { const p0 = W.AFP.get(id); if (!p0) return closeModal(); const before = p0.body || ""; p = W.AFP.update(id, { body: (before.replace(/\s+$/, "") ? before.replace(/\s+$/, "") + "\n\n" : "") + md }); undo = () => W.AFP.update(id, { body: before }); }
    closeModal(); T.lastPageId = p && p.id;
    if (typeof toastActions === "function" && p) toastActions(IT("addedToPage", "Added to “{name}”", { name: (W.AFP.titleOf ? W.AFP.titleOf(p) : p.title) || "" }), [{ label: IT("openPage", "Open page"), run: () => go("page-" + p.id) }, { label: IT("undo", "Undo"), run: undo }]);
    else toast(IT("addedToPage", "Added to “{name}”", { name: (p && p.title) || "" }), undo);
  };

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
  async function tfetch(url, init) {
    const c = W.AFA.cfg(); const sec = Math.max(5, +c.timeout || 60); const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tm = ctl ? setTimeout(() => ctl.abort(), sec * 1000) : null;
    try { return await fetch(url, Object.assign({}, init, ctl ? { signal: ctl.signal } : {})); }
    catch (e) { throw verr(ctl && ctl.signal.aborted ? "timeout" : "network", ctl && ctl.signal.aborted ? LX("w9a.errTimeout", "The AI provider didn't answer within {s} seconds. Try again or raise the timeout in Settings → AI.", { s: sec }) : LX("afa.errNet", "Couldn't reach the AI provider. Check the address and your connection.")); }
    finally { if (tm) clearTimeout(tm); }
  }
  const httpErr = (r, j) => verr("http", (j && j.error && (j.error.message || j.error)) || LX("afa.errHttp", "The AI provider answered with an error (HTTP {status}).", { status: r.status }));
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
    if (W13C.localStt()) return W13C.stt(blob); // offline, on this device (js/w13-stt-local.js)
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
    const st0 = W.AFA.status;
    W.AFA.status = function () { const s = st0.apply(this, arguments); if (s && ((s.ok && s.kind === "web" && W.AFA.cfg().provider === "gemini") || (W13C.localStt() && lpGet("sttLocalReady", "")))) s.stt = true; return s; };
    W.AFA.transcribe = transcribe;
    const aj0 = W.AFA.askJSON; const rb = () => (W.W9A && W9A.test && W9A.test.RB) || {};
    W.AFA.askJSON = function () { return W13C.localStt() && rb().state === "extracting" ? W13C.call("rambleSplit", rb().transcript).then(r => r || aj0.apply(this, arguments)) : aj0.apply(this, arguments); }; // offline Ramble: quick-add rules
  }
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
  if (typeof SETTINGS_SECTIONS !== "undefined") { SETTINGS_SECTIONS.push({ id: "w10a-voice", title: () => IT("vTitle", "Voice capture"), html: voiceHTML }); cat("w10a-voice", "ai"); }
  ACT["w10a-v"] = el => { const k = el.dataset.k; if (k === "keep") lsSet(VC_KEY, Object.assign(vc(), { keep: el.checked })); else W.AFA.setCfg({ [k]: el.value.trim() }); refreshSet(); };
  /* "Keep the recording" in the Ramble review step; the audio goes to every task created */
  function keepInject() {
    const m = $1("#modalWrap:not([hidden]) .modal.w9a-rb"); if (!m || !T.lastRec || $1("#w10aKeep", m)) return;
    const add = $1('[data-act="w9a-rb-add"]', m); if (!add) return; const rb = add.closest(".row-btns");
    rb.insertAdjacentHTML("beforebegin", `<label class="switch w10a-keep"><input type="checkbox" id="w10aKeep" ${vc().keep ? "checked" : ""}><span>${esc(IT("keepRec", "Keep the recording as an attachment"))}</span></label>`);
  }
  try { new MutationObserver(() => keepInject()).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  async function attachRec(made, rec) {
    if (typeof uploadFiles !== "function") return 0;
    const ext = /ogg/.test(rec.type) ? "ogg" : /mp4|m4a|aac/.test(rec.type) ? "m4a" : /wav/.test(rec.type) ? "wav" : "webm";
    const d = new Date(); const pad = n => String(n).padStart(2, "0");
    const name = `${IT("recName", "Recording")} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${ext}`;
    let n = 0;
    for (const t of made) { const cur = S.tasks[t.id]; if (!cur) continue; await uploadFiles(cur, [new File([rec.blob], name, { type: rec.type.split(";")[0] || "audio/webm" })]); n++; }
    T.attached = n; return n;
  }
  if (ACT["w9a-rb-add"]) {
    const rb0 = ACT["w9a-rb-add"];
    ACT["w9a-rb-add"] = function () { const k = $1("#w10aKeep"); const keep = !!(k && k.checked); const rec = T.lastRec; const made = rb0.apply(this, arguments); if (keep && rec && Array.isArray(made) && made.length) T.attaching = attachRec(made, rec); return made; };
  }

  /* ======================================================================
     3. TEMPLATE GALLERY: 45 TEMPLATES IN 11 CATEGORIES, SEARCH, PREVIEW
     ====================================================================== */
  const GAL_CATS = [["work", "Work"], ["personal", "Personal"], ["home", "Home"], ["travel", "Travel"], ["study", "Study"], ["health", "Health"], ["events", "Events"], ["money", "Money"], ["writing", "Writing and content"], ["gtd", "GTD reviews"], ["zettel", "Zettelkasten"]];
  const catLabel = k => { const c = GAL_CATS.find(x => x[0] === k); return c ? IT("cat." + k, c[1]) : k; };
  const BASE_CAT = { "gallery-weekly": "gtd", "gallery-trip": "travel", "gallery-move": "home", "gallery-launch": "work", "gallery-reading": "study" };
  /* [id, category, name, description, sections, tasks: [section, title, due offset in days | null, checklist | null]]
     A template with due offsets asks for a start day; dates keep their spacing from it. */
  /*GAL*/
  const GAL = [
    ["meeting", "work", "Meeting agenda and follow-up", "Prepare, run and follow up on a meeting so decisions turn into actions.", ["Before", "During", "After"], [
      [0, "Set the goal of the meeting"], [0, "Draft and share the agenda", null, ["Topics", "Owner per topic", "Time per topic"]], [0, "Send pre-reads"],
      [1, "Take notes and record decisions"], [1, "Agree owners and dates for actions"], [2, "Send the summary"], [2, "Add the actions to the task list"], [2, "Book the next meeting if needed"]]],
    ["kickoff", "work", "Project kickoff", "Agree scope, roles and the first milestones before work starts.", ["Prepare", "Kickoff", "First week"], [
      [0, "Write a one-page project brief", 0], [0, "List stakeholders and their roles", 1], [0, "Draft the timeline and milestones", 2], [1, "Run the kickoff meeting", 4, ["Goals", "Scope and out of scope", "Roles", "Risks", "Next steps"]],
      [1, "Share the notes and the brief", 5], [2, "Set up the project channel and folders", 5], [2, "Schedule regular check-ins", 6], [2, "Confirm the first milestone owners", 7]]],
    ["onboard", "work", "New hire onboarding", "Everything a new teammate needs in the first weeks. Dates count from the day you start preparing.", ["Before day one", "First week", "First month"], [
      [0, "Prepare the laptop and accounts", 0], [0, "Send a welcome email with the first-day plan", 2], [0, "Pick an onboarding buddy", 2],
      [1, "Welcome meeting and team introductions", 5], [1, "Walk through tools and documentation", 6], [1, "Set goals for the first 30 days", 7], [1, "Hand over a small first task", 8],
      [2, "Two-week check-in", 19], [2, "Thirty-day review", 35]]],
    ["okr", "work", "Quarterly goals (OKRs)", "Set objectives and measurable key results, then review them each month.", ["Plan", "Track", "Review"], [
      [0, "Review last quarter's results", 0], [0, "Draft three objectives", 3], [0, "Write key results for each objective", 5, ["Measurable", "Owner", "Target value"]], [0, "Share and agree the goals", 7],
      [1, "Month 1 check-in", 30], [1, "Month 2 check-in", 60], [2, "Score the key results", 88], [2, "Write lessons for next quarter", 90]]],
    ["sprint", "work", "Two-week sprint", "Plan, build, review and look back over a two-week cycle.", ["Planning", "Sprint", "Close"], [
      [0, "Groom the backlog", 0], [0, "Sprint planning meeting", 1], [0, "Set the sprint goal", 1], [1, "Daily stand-up", 2], [1, "Mid-sprint check", 7],
      [2, "Sprint review and demo", 13], [2, "Retrospective", 14, ["What went well", "What to improve", "Actions"]]]],
    ["client", "work", "Client project", "From proposal to final invoice for a piece of client work.", ["Win", "Deliver", "Close"], [
      [0, "Discovery call", 0], [0, "Send the proposal and quote", 3], [0, "Sign the contract", 7], [0, "Send the deposit invoice", 7],
      [1, "First draft", 21], [1, "Client review", 25], [1, "Final version", 32], [2, "Hand over files", 33], [2, "Send the final invoice", 33], [2, "Ask for a testimonial", 40]]],
    ["goals", "personal", "New year goals", "Turn a few big goals for the year into a plan with check-ins.", ["Reflect", "Goals", "Check-ins"], [
      [0, "Write down what went well last year"], [0, "Write down what to leave behind"], [1, "Pick up to three goals"], [1, "Break each goal into first steps"], [1, "Put the first steps on the calendar"],
      [2, "Quarterly check-in: goal progress"], [2, "Adjust goals at mid-year"]]],
    ["habit", "personal", "30-day habit", "Start a new habit and stick with it for a month.", ["Set up", "30 days", "Wrap up"], [
      [0, "Choose one habit and a clear daily target", 0], [0, "Decide the time and place", 0], [0, "Remove obstacles", 1], [1, "Week 1 check-in", 7], [1, "Week 2 check-in", 14], [1, "Week 3 check-in", 21],
      [2, "Day 30: review and decide what's next", 30]]],
    ["job", "personal", "Job search", "Organise applications, interviews and follow-ups.", ["Prepare", "Apply", "Interview"], [
      [0, "Update the CV", null, ["Recent role", "Results with numbers", "Skills"]], [0, "Update the online profile"], [0, "List target companies"], [0, "Ask three people for referrals"],
      [1, "Apply to five roles this week"], [1, "Follow up on applications"], [2, "Prepare stories for common questions"], [2, "Research each company before interviews"], [2, "Send thank-you notes"]]],
    ["gifts", "personal", "Gift planning", "Keep track of gift ideas, budgets and deadlines for the people you buy for.", ["Ideas", "Buy", "Give"], [
      [0, "List the people and a budget for each"], [0, "Collect gift ideas"], [1, "Order gifts that need shipping"], [1, "Buy wrapping and cards"], [2, "Wrap and label the gifts"], [2, "Write the cards"]]],
    ["clean", "home", "Spring cleaning", "A room-by-room deep clean.", ["Kitchen", "Living areas", "Bedrooms and bath", "Outside"], [
      [0, "Clean the oven and fridge"], [0, "Clear out the pantry"], [1, "Wash windows and curtains"], [1, "Dust shelves and vents"], [1, "Deep clean floors and rugs"],
      [2, "Turn mattresses and wash bedding"], [2, "Sort the wardrobe and donate"], [2, "Descale the shower and taps"], [3, "Sweep the balcony or patio"], [3, "Clean gutters"]]],
    ["maint", "home", "Home maintenance", "Seasonal checks that keep the home in good shape.", ["Spring", "Summer", "Autumn", "Winter"], [
      [0, "Test smoke and CO alarms"], [0, "Service the air conditioning"], [1, "Check the roof and gutters"], [1, "Inspect outdoor wood and paint"], [2, "Bleed radiators and service the boiler"], [2, "Clear leaves from drains"],
      [3, "Check pipes for frost protection"], [3, "Replace filters"]]],
    ["garden", "home", "Garden plan", "Plan, plant and look after a garden through the season.", ["Plan", "Plant", "Care"], [
      [0, "Sketch the beds and what goes where"], [0, "Order seeds and plants"], [0, "Prepare the soil and compost"], [1, "Sow seeds indoors"], [1, "Plant out after the last frost"],
      [2, "Water and weed weekly"], [2, "Feed plants every two weeks"], [2, "Harvest and note what worked"]]],
    ["reno", "home", "Room renovation", "Budget, trades and finishing touches for redoing a room.", ["Plan", "Work", "Finish"], [
      [0, "Set the budget", 0], [0, "Collect ideas and measure the room", 2], [0, "Get three quotes", 10], [0, "Book the trades", 14], [1, "Clear the room", 27], [1, "Building work", 28],
      [1, "Paint and flooring", 35], [2, "Fit furniture and lights", 40], [2, "Snag list and final payment", 42]]],
    ["pack", "travel", "Packing list", "A reusable checklist so nothing is left behind.", ["Documents", "Clothes", "Gear", "Before leaving"], [
      [0, "Passport, ID and tickets"], [0, "Cards, cash and insurance details"], [1, "Clothes for each day", null, ["Tops", "Bottoms", "Underwear and socks", "Sleepwear", "Jacket"]], [1, "Toiletries"],
      [2, "Phone, chargers and adapters"], [2, "Medicine"], [3, "Water the plants and take out the bin"], [3, "Lock windows and doors"]]],
    ["weekend", "travel", "Weekend getaway", "A short trip, planned in a week.", ["Book", "Plan", "Go"], [
      [0, "Pick the destination", 0], [0, "Book transport", 1], [0, "Book a place to stay", 1], [1, "List things to see and eat", 3], [1, "Reserve a restaurant", 4], [2, "Pack a small bag", 6], [2, "Check the weather", 6]]],
    ["biztrip", "travel", "Business trip", "Travel, meetings and expenses for a work trip.", ["Before", "On the trip", "After"], [
      [0, "Confirm the meetings and agenda", 0], [0, "Book flights and hotel", 2], [0, "Prepare the presentation", 7], [1, "Keep receipts", 10], [1, "Write meeting notes each day", 10],
      [2, "Submit the expense report", 14], [2, "Send follow-ups", 14]]],
    ["exam", "study", "Exam preparation", "A study plan that counts down to exam day.", ["Plan", "Study", "Final days"], [
      [0, "List every topic on the syllabus", 0], [0, "Make a weekly study timetable", 1], [1, "Summarise topic notes", 7], [1, "Do past papers under timed conditions", 14], [1, "Review weak topics", 21],
      [2, "Light review and rest", 27], [2, "Pack pens, ID and calculator", 27], [2, "Exam day", 28]]],
    ["paper", "study", "Research paper", "From a research question to a submitted paper.", ["Research", "Write", "Submit"], [
      [0, "Define the research question", 0], [0, "Find and read sources", 7], [0, "Take literature notes", 10], [1, "Outline the paper", 14], [1, "Write the first draft", 28], [1, "Get feedback", 32],
      [1, "Revise", 38], [2, "Check citations and format", 41], [2, "Submit", 42]]],
    ["course", "study", "Online course", "Work through a course module by module.", ["Start", "Modules", "Finish"], [
      [0, "Block weekly study time"], [0, "Set up a notes folder"], [1, "Module 1"], [1, "Module 2"], [1, "Module 3"], [1, "Module 4"], [2, "Final project or exam"], [2, "Write a short summary of what you learned"]]],
    ["lang", "study", "Learn a language", "Daily practice, weekly speaking and monthly progress checks.", ["Daily", "Weekly", "Monthly"], [
      [0, "15 minutes of vocabulary"], [0, "Listen to a podcast or video"], [1, "Speak with a tutor or partner"], [1, "Write a short text and get it corrected"], [2, "Take a level test"], [2, "Read a short book or article"]]],
    ["fitness", "health", "Fitness plan", "A simple four-week plan to build an exercise routine.", ["Set up", "Weeks 1–2", "Weeks 3–4"], [
      [0, "Set a goal and measure the starting point", 0], [0, "Plan three workouts a week", 0], [1, "Week 1 workouts", 7], [1, "Week 2 workouts", 14], [2, "Week 3: increase the load", 21],
      [2, "Week 4 workouts", 28], [2, "Measure progress", 28]]],
    ["meals", "health", "Weekly meal prep", "Plan meals, shop once and cook ahead.", ["Plan", "Shop", "Cook"], [
      [0, "Plan meals for the week"], [0, "Check what's in the fridge and pantry"], [1, "Write the shopping list"], [1, "Do the shopping"], [2, "Batch cook lunches"], [2, "Prepare snacks"], [2, "Label and store portions"]]],
    ["health", "health", "Health check-ups", "Book and keep track of yearly check-ups.", ["Book", "Prepare", "After"], [
      [0, "Book the GP check-up"], [0, "Book the dentist"], [0, "Book the eye test"], [1, "Write down questions and symptoms"], [1, "List current medicines"], [2, "Note results and advice"], [2, "Set reminders for follow-ups"]]],
    ["wedding", "events", "Wedding planning", "The big pieces of a wedding, counting from the day you start planning.", ["Early", "Middle", "Final weeks"], [
      [0, "Set the budget and guest list", 0], [0, "Book the venue", 30], [0, "Book the photographer", 45], [1, "Send save-the-dates", 90], [1, "Choose outfits", 120], [1, "Book catering and music", 120],
      [2, "Send invitations", 240], [2, "Final numbers to the venue", 330], [2, "Seating plan", 335]]],
    ["party", "events", "Birthday party", "Plan a party in three weeks.", ["Plan", "Prepare", "Party day"], [
      [0, "Pick the date and guest list", 0], [0, "Book the place", 2], [0, "Send invitations", 3], [1, "Order the cake", 14], [1, "Buy decorations and drinks", 17], [1, "Plan games or music", 17],
      [2, "Set up the space", 21], [2, "Thank-you messages", 22]]],
    ["conf", "events", "Attend a conference", "Get the most out of a conference trip.", ["Before", "At the event", "After"], [
      [0, "Register and book travel", 0], [0, "Pick the talks to attend", 20], [0, "List people to meet", 21], [1, "Take notes in each talk", 28], [1, "Collect contacts", 28],
      [2, "Follow up with new contacts", 32], [2, "Share a summary with the team", 33]]],
    ["holiday", "events", "Holiday season", "Gifts, food, travel and cards for the end-of-year holidays.", ["Plan", "Prepare", "Celebrate"], [
      [0, "Decide who hosts and who visits", 0], [0, "Set a gift budget", 0], [1, "Send cards", 14], [1, "Order food and plan the menu", 18], [1, "Book travel", 7], [2, "Clean and decorate", 22], [2, "Cook and celebrate", 24]]],
    ["budget", "money", "Monthly budget", "Review spending and set next month's budget.", ["Review", "Plan"], [
      [0, "Download the bank statements"], [0, "Categorise spending"], [0, "Compare with last month's budget"], [1, "Set next month's limits"], [1, "Move money to savings"], [1, "Cancel subscriptions you don't use"]]],
    ["taxes", "money", "Tax return", "Gather documents and file the yearly tax return on time.", ["Gather", "File"], [
      [0, "Collect income statements", 0], [0, "Collect receipts for deductions", 7], [0, "Collect bank and pension statements", 7], [1, "Fill in the return", 21], [1, "Check and submit", 28], [1, "Pay or note the refund", 35]]],
    ["subs", "money", "Subscriptions review", "Find and cut subscriptions you no longer need.", ["Find", "Decide"], [
      [0, "List every subscription from statements"], [0, "Note price and renewal date"], [1, "Cancel the ones you don't use"], [1, "Switch plans where cheaper"], [1, "Set reminders before renewals"]]],
    ["blog", "writing", "Blog post", "From idea to published post and promotion.", ["Draft", "Edit", "Publish"], [
      [0, "Pick the topic and the reader"], [0, "Outline the post"], [0, "Write the first draft"], [1, "Edit for clarity and length"], [1, "Add images and links"], [2, "Write the title and summary"], [2, "Publish"], [2, "Share on social media"]]],
    ["news", "writing", "Newsletter issue", "Plan, write and send one issue of a newsletter.", ["Collect", "Write", "Send"], [
      [0, "Collect links and news", 0], [0, "Pick the main story", 2], [1, "Write the issue", 4], [1, "Proofread", 5], [2, "Send a test email", 6], [2, "Schedule the send", 6], [2, "Check open and click rates", 9]]],
    ["daily", "gtd", "Daily review", "Five minutes at the start or end of the day to stay on top of things.", ["Daily review"], [
      [0, "Process the inbox to zero"], [0, "Check today's calendar"], [0, "Pick the three most important tasks"], [0, "Check the Waiting list for anything due"], [0, "Note anything still on your mind"]]],
    ["monthly", "gtd", "Monthly review", "A higher-level look at goals, projects and areas each month.", ["Look back", "Look ahead"], [
      [0, "Review last month's completed projects"], [0, "Review areas of responsibility"], [0, "Clean up Someday / Maybe"], [1, "Check progress on yearly goals"], [1, "Pick projects to start or pause"], [1, "Plan the big rocks for next month"]]],
    ["sweep", "gtd", "Mind sweep", "Empty your head with a trigger list, then process what comes out.", ["Professional", "Personal", "Process"], [
      [0, "Projects started but not finished"], [0, "Commitments to colleagues"], [0, "Meetings and calls to arrange"], [1, "Home and errands"], [1, "Family and friends"], [1, "Health and money"],
      [2, "Clarify each item: is it actionable?"], [2, "Add next actions and projects"]]],
    ["horizons", "gtd", "Annual review (horizons of focus)", "Review purpose, vision, goals and areas once a year.", ["Purpose and vision", "Goals", "Areas", "Projects"], [
      [0, "Write what matters most to you"], [0, "Describe success three to five years from now"], [1, "Set goals for the next 12 months"], [2, "List areas of responsibility"], [2, "Note the standard for each area"],
      [3, "Check every project supports a goal or area"], [3, "Drop or pause what doesn't"]]],
    ["zklit", "zettel", "Literature notes from a book", "Read a book and turn it into permanent notes in the slip box.", ["Read", "Notes", "Connect"], [
      [0, "Read a chapter and mark key passages"], [1, "Write literature notes in your own words"], [1, "Record the source and page numbers"], [2, "Write permanent notes for ideas worth keeping"], [2, "Link each new note to existing ones"], [2, "Add notes to an index or hub"]]],
    ["zkproc", "zettel", "Slip box processing", "A regular session to turn fleeting notes into permanent ones.", ["Collect", "Process", "Link"], [
      [0, "Gather fleeting notes from the inbox"], [1, "Discard what's no longer useful"], [1, "Rewrite the rest as single-idea notes"], [2, "Link new notes to related notes"], [2, "Check orphan notes"], [2, "Update the hub notes"]]],
    ["zkwrite", "zettel", "From notes to a draft", "Use connected notes to write an article or chapter.", ["Gather", "Structure", "Write"], [
      [0, "Pick a topic with many linked notes"], [0, "Collect the notes on it"], [1, "Arrange notes into an outline"], [1, "Find gaps and write missing notes"], [2, "Write the draft from the outline"], [2, "Add references from the notes"]]],
  ];
  /*/GAL*/
  const D0 = "2000-01-03";
  const addD = (s, n) => (typeof Template !== "undefined" ? Template.pure.addD(s, n) : s);
  const dayOf = d => (typeof Template !== "undefined" && d ? Template.pure.diff(D0, d) : 0);
  const baseGallery = W.W7U && typeof W.W7U.galleryTemplates === "function" ? W.W7U.galleryTemplates : () => [];
  function extraTemplates() {
    return GAL.map(([id, catk, name, desc, sections, tasks]) => {
      const dated = tasks.some(x => x[2] != null);
      const secs = sections.map((s, i) => ({ key: "s" + i, name: s }));
      const ts = tasks.map((x, i) => ({ key: "k" + i, parent: null, section: x[0] != null ? "s" + x[0] : null, f: Object.assign({ title: x[1], status: "next" }, x[3] ? { steps: x[3].slice() } : {}, x[2] != null ? { due: addD(D0, x[2]) } : {}) }));
      const dues = ts.map(x => x.f.due).filter(Boolean).sort(); const nm = IT("g." + id, name);
      return { id: "gallery-" + id, gallery: true, cat: catk, kind: "project", name: nm, ref: dated ? { first: dues[0] || D0, lastDue: dues[dues.length - 1] || null } : { first: null, lastDue: null }, project: { name: nm, notes: IT("g." + id + "D", desc), flow: "parallel", tags: [], start: null, due: null, sections: secs }, tasks: ts };
    });
  }
  function allTemplates() { return baseGallery().map(t => Object.assign(t, { cat: BASE_CAT[t.id] || "personal" })).concat(extraTemplates()); }
  W.galleryTemplates = allTemplates; if (W.W7U) W.W7U.galleryTemplates = allTemplates;
  const galById = id => allTemplates().find(t => t.id === id);
  const gSum = t => { const s = typeof Template !== "undefined" ? Template.pure.summary(t) : { tasks: t.tasks.length, sections: 0 }; return LX("w7u.gSum", "{tasks} tasks · {sections} sections", { tasks: s.tasks, sections: s.sections }); };
  const GS = () => (S.ui.w10aGal = S.ui.w10aGal || { q: "", cat: "" });
  const galText = t => [t.name, t.project.notes, catLabel(t.cat), t.project.sections.map(s => s.name).join(" "), t.tasks.map(x => x.f.title).join(" ")].join(" ").toLowerCase();
  const galMatch = (t, st) => (!st.cat || t.cat === st.cat) && (!st.q || st.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => galText(t).includes(w)));
  function toolsHTML(where) {
    const st = GS(); const list = allTemplates();
    return `<div class="w10a-gal-tools"><input type="search" class="ctl w10a-gal-q" data-where="${where}" value="${esc(st.q)}" placeholder="${esc(IT("galSearch", "Search {count} templates", { count: list.length }))}" aria-label="${esc(IT("galSearchL", "Search templates"))}" autocomplete="off">
      <div class="filters w10a-gal-cats" role="group" aria-label="${esc(IT("galCats", "Categories"))}"><button type="button" class="chip btnchip ${st.cat ? "" : "on"}" data-act="w10a-gal-cat" data-v="" data-where="${where}">${esc(IT("galAll", "All"))}</button>${GAL_CATS.map(([k]) => `<button type="button" class="chip btnchip ${st.cat === k ? "on" : ""}" data-act="w10a-gal-cat" data-v="${k}" data-where="${where}">${esc(catLabel(k))} <span class="muted">${list.filter(t => t.cat === k).length}</span></button>`).join("")}</div></div>`;
  }
  const noneHTML = n => `<p class="muted w10a-gal-none" ${n ? "hidden" : ""}>${esc(IT("galNone", "No templates match. Try another word or category."))}</p>`;
  function galleryHTML() {
    const st = GS(); const list = allTemplates(); let shown = 0;
    const cards = list.map(t => { const on = galMatch(t, st); if (on) shown++; return `<div class="card w7u-gal-card" data-gal="${esc(t.id)}" data-cat="${esc(t.cat)}" data-q="${esc(galText(t))}" ${on ? "" : "hidden"}><span class="muted w10a-small w10a-gal-c">${esc(catLabel(t.cat))}</span><b>${esc(t.name)}</b><p class="muted w7u-small">${esc(t.project.notes)}</p><p class="muted w7u-small mono">${esc(gSum(t))}</p>
        <div class="w7u-gal-acts"><button type="button" class="btn sm primary" data-act="w7u-gal-use" data-v="${esc(t.id)}">${ic("plus")}${esc(LX("w7u.galUse", "Use template"))}</button><button type="button" class="btn sm" data-act="w10a-gal-prev" data-g="${esc(t.id)}">${ic("note")}${esc(IT("galPreview", "Preview"))}</button><button type="button" class="btn sm" data-act="w7u-gal-copy" data-v="${esc(t.id)}">${ic("copy")}${esc(LX("w7u.galCopy", "Save a copy"))}</button></div></div>`; }).join("");
    return `<section class="w7u-gal w10a-gal" aria-labelledby="w7u-gal-h"><h2 id="w7u-gal-h" class="w7u-gal-h">${esc(LX("w7u.galTitle", "Template gallery"))}</h2><p class="muted w7u-small">${esc(LX("w7u.galSub", "Ready-made projects. Use one as it is, or save a copy to your templates and change it."))}</p>
      ${toolsHTML("page")}<div class="w7u-gal-grid">${cards}</div>${noneHTML(shown)}</section>`;
  }
  W.galleryHTML = galleryHTML;
  if (typeof BODY !== "undefined" && BODY.templates) {
    const b0 = BODY.templates;
    BODY.templates = function () { const h = b0.apply(this, arguments); const g = galleryHTML(); return /<section class="w7u-gal"/.test(h) ? h.replace(/<section class="w7u-gal"[\s\S]*?<\/section>/, () => g) : h + g; };
  }
  function galModalHTML() {
    const st = GS(); const list = allTemplates(); let shown = 0;
    const rows = list.map(t => { const on = galMatch(t, st); if (on) shown++; return `<div class="w10a-gal-row" data-gal="${esc(t.id)}" data-cat="${esc(t.cat)}" data-q="${esc(galText(t))}" ${on ? "" : "hidden"}><button type="button" class="choice" data-act="w7u-gal-use" data-v="${esc(t.id)}"><b>${esc(t.name)}</b><span class="muted">${esc(catLabel(t.cat))} · ${esc(gSum(t))}</span></button><button type="button" class="icon-btn" data-act="w10a-gal-prev" data-g="${esc(t.id)}" aria-label="${esc(IT("galPreviewOf", "Preview {name}", { name: t.name }))}" title="${esc(IT("galPreview", "Preview"))}">${ic("note")}</button></div>`; }).join("");
    return `<h2>${esc(LX("w7u.galTitle", "Template gallery"))}</h2><p class="sub">${esc(LX("w7u.galPick", "Pick a ready-made project."))}</p>${toolsHTML("modal")}<div class="stack w7u-gal-pick">${rows}</div>${noneHTML(shown)}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("w7u.cancel", "Cancel"))}</button></div>`;
  }
  function galleryModal() { openModal(galModalHTML()); const m = $1("#modalWrap .modal"); if (m) m.classList.add("w10a-gal-modal"); }
  W.galleryModal = galleryModal;
  /* filter in place while typing (bodies don't re-render while the user types in #viewBody) */
  function galFilter(root) {
    const st = GS(); let n = 0;
    $all("[data-gal][data-q]", root).forEach(el => { const on = (!st.cat || el.dataset.cat === st.cat) && (!st.q || st.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => el.dataset.q.includes(w))); el.hidden = !on; if (on) n++; });
    const none = $1(".w10a-gal-none", root); if (none) none.hidden = n > 0; return n;
  }
  document.addEventListener("input", e => { const el = e.target; if (!el || !el.classList || !el.classList.contains("w10a-gal-q")) return; GS().q = el.value; galFilter(el.closest(".modal") || el.closest(".w10a-gal") || document); });
  ACT["w10a-gal-cat"] = el => {
    GS().cat = el.dataset.v || ""; const root = el.closest(".modal") || el.closest(".w10a-gal") || document;
    $all('[data-act="w10a-gal-cat"]', root).forEach(b => b.classList.toggle("on", (b.dataset.v || "") === GS().cat)); galFilter(root);
  };
  ACT["w7u-gallery"] = () => galleryModal();
  ACT["w10a-gal-prev"] = el => {
    const t = galById(el.dataset.g); if (!t) return; const dated = !!t.ref.first;
    const secs = t.project.sections.concat([{ key: null, name: "" }]);
    const body = secs.map(s => { const ts = t.tasks.filter(x => x.section === s.key); if (!ts.length) return ""; return `${s.name ? `<div class="lbl">${esc(s.name)}</div>` : ""}<ul class="w10a-prev-l">${ts.map(x => `<li>${esc(x.f.title)}${dated && x.f.due ? ` <span class="chip">${esc(IT("galDay", "Day {n}", { n: dayOf(x.f.due) - dayOf(t.ref.first) + 1 }))}</span>` : ""}${(x.f.steps || []).length ? ` <span class="muted w10a-small">${esc(IT("galSteps", "{count, plural, one {# checklist item} other {# checklist items}}", { count: x.f.steps.length }))}</span>` : ""}</li>`).join("")}</ul>`; }).join("");
    openModal(`<h2>${esc(t.name)}</h2><p class="sub">${esc(catLabel(t.cat))} · ${esc(gSum(t))}</p><p class="w10a-small">${esc(t.project.notes)}</p><div class="w10a-prev">${body}</div>${dated ? `<p class="muted w10a-small">${esc(IT("galDated", "Dates are set from the start day you choose."))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="w7u-gallery">${esc(IT("galBack", "Back to the gallery"))}</button><button type="button" class="btn" data-act="w7u-gal-copy" data-v="${esc(t.id)}">${esc(LX("w7u.galCopy", "Save a copy"))}</button><button type="button" class="btn primary" data-act="w7u-gal-use" data-v="${esc(t.id)}">${esc(LX("w7u.galUse", "Use template"))}</button></div>`);
    const m = $1("#modalWrap .modal"); if (m) m.classList.add("w10a-prev-modal");
  };
  ACT["w7u-gal-use"] = (el, e, c) => {
    const t = galById(c.v); if (!t) return; const dated = !!t.ref.first;
    openModal(`<h2>${esc(LX("w7u.galUseT", "Use “{name}”", { name: t.name }))}</h2><p class="sub">${esc(gSum(t))}</p><form class="stack" data-form="w7u-gal" data-id="${esc(t.id)}" autocomplete="off">
      <label class="lbl">${esc(LX("w7u.galName", "Project name"))}<input class="ctl" name="name" value="${esc(t.name)}" required maxlength="200"></label>
      ${dated ? `<label class="lbl">${esc(LX("w7u.galStart", "Start on"))}<input class="ctl" type="date" name="anchor" value="${esc(today())}" required></label><p class="muted w7u-small">${esc(LX("w7u.galDates", "Due dates keep their spacing from this day."))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("w7u.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("w7u.galCreate", "Create project"))}</button></div></form>`);
  };
  ACT["form:w7u-gal"] = f => {
    const t = galById(f.dataset.id); if (!t || typeof W.applyTemplate !== "function") return closeModal();
    const r = W.applyTemplate(t, { name: f.name.value.trim() || t.name, anchor: f.anchor ? f.anchor.value || null : null, kind: "start" }); closeModal();
    toast(LX("w7u.galMade", "Created “{name}” from the gallery", { name: r.project ? r.project.name : t.name }), () => { r.made.forEach(x => purgeTask(x.id)); if (r.project && typeof purgeProject === "function") purgeProject(r.project.id); });
    if (r.project) go("project-" + r.project.id);
  };
  ACT["w7u-gal-copy"] = (el, e, c) => {
    const t = galById(c.v); if (!t) return; const copy = JSON.parse(JSON.stringify(t)); delete copy.gallery; delete copy.cat; copy.id = newId(); copy.createdAt = copy.updatedAt = Date.now();
    S.settings.templates = (S.settings.templates || []).concat([copy]); saveSettings();
    if ($1("#modalWrap:not([hidden]) .w10a-prev-modal")) closeModal();
    scheduleRender(); toast(LX("w7u.galCopied", "Saved “{name}” to your templates", { name: t.name }));
  };

  /* ======================================================================
     4. PDF EXPORT: EMBEDDED UNICODE FONT, IMAGES, TABLE GRID LINES
     ====================================================================== */
  const FONT_URL = { R: "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf", B: "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf" };
  /* rtc (SUP-06): SRI of the pinned font files; a font that doesn't match is refused and the export uses the print dialog */
  const FONT_SRI = { R: "sha384-WWCI8RVJmiZvis8EpwnSyGn7cTtzGfshxkxsg5ZuL9AUFpzKg99zhn/2lkFh2+vG", B: "sha384-NaVuSXCZeye4QyXzNedGU5Jz3B9xbAydt90g8TJAfHeosmQCXUNytQnYH5ZzJgKv" };
  /* scripts that need shaping or right-to-left layout, which this writer doesn't do: these pages use the print dialog */
  const COMPLEX = /[֐-ࣿऀ-෿฀-࿿က-႟ក-៿ᄀ-ᇿ⺀-鿿가-힯豈-﫿יִ-﷿ﹰ-﻿\u{20000}-\u{3ffff}]/u;
  const DROP = /[​-‏⁠︎️⃣]|\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\u{1f1e6}-\u{1f1ff}]/gu;
  /** Parse the tables of a TrueType font this writer needs (metrics, glyph offsets, Unicode cmap). */
  function parseTTF(ab) {
    const dv = new DataView(ab), u8 = new Uint8Array(ab); const tag = o => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    const tb = {}; const n = dv.getUint16(4); for (let i = 0; i < n; i++) { const o = 12 + 16 * i; tb[tag(o)] = { off: dv.getUint32(o + 8), len: dv.getUint32(o + 12) }; }
    ["head", "hhea", "maxp", "hmtx", "loca", "glyf", "cmap"].forEach(t => { if (!tb[t]) throw new Error("font: missing " + t); });
    const hd = tb.head.off; const upm = dv.getUint16(hd + 18), locFmt = dv.getInt16(hd + 50);
    const bbox = [dv.getInt16(hd + 36), dv.getInt16(hd + 38), dv.getInt16(hd + 40), dv.getInt16(hd + 42)];
    const hh = tb.hhea.off; const asc = dv.getInt16(hh + 4), desc = dv.getInt16(hh + 6), nhm = dv.getUint16(hh + 34); const ng = dv.getUint16(tb.maxp.off + 4);
    const adv = new Uint16Array(ng); let last = 0; for (let g = 0; g < ng; g++) { if (g < nhm) last = dv.getUint16(tb.hmtx.off + 4 * g); adv[g] = last; }
    const loca = new Uint32Array(ng + 1); for (let g = 0; g <= ng; g++) loca[g] = locFmt ? dv.getUint32(tb.loca.off + 4 * g) : dv.getUint16(tb.loca.off + 2 * g) * 2;
    const cm = tb.cmap.off; let f12 = -1, f4 = -1;
    for (let i = 0; i < dv.getUint16(cm + 2); i++) { const pid = dv.getUint16(cm + 4 + 8 * i), eid = dv.getUint16(cm + 6 + 8 * i), o = cm + dv.getUint32(cm + 8 + 8 * i); const fmt = dv.getUint16(o); if (fmt === 12 && (pid === 0 || (pid === 3 && eid === 10))) f12 = o; else if (fmt === 4 && f4 < 0 && (pid === 0 || (pid === 3 && eid <= 1))) f4 = o; }
    const map = new Map();
    if (f12 >= 0) { for (let i = 0, k = dv.getUint32(f12 + 12); i < k; i++) { const o = f12 + 16 + 12 * i; const s = dv.getUint32(o), e = dv.getUint32(o + 4), g0 = dv.getUint32(o + 8); for (let c = s; c <= e && c - s < 70000; c++) map.set(c, g0 + c - s); } }
    else if (f4 >= 0) {
      const sx2 = dv.getUint16(f4 + 6); const ends = f4 + 14, starts = ends + sx2 + 2, deltas = starts + sx2, ros = deltas + sx2;
      for (let i = 0; i < sx2 / 2; i++) { const e = dv.getUint16(ends + 2 * i), s = dv.getUint16(starts + 2 * i), d = dv.getInt16(deltas + 2 * i), ro = dv.getUint16(ros + 2 * i);
        for (let c = s; c <= e && c !== 0xffff; c++) { let g; if (!ro) g = (c + d) & 0xffff; else { g = dv.getUint16(ros + 2 * i + ro + 2 * (c - s)); if (g) g = (g + d) & 0xffff; } if (g) map.set(c, g); } }
    }
    let name = "DejaVuSans";
    if (tb.name) { try { const no = tb.name.off; const cnt = dv.getUint16(no + 2), so = no + dv.getUint16(no + 4); for (let i = 0; i < cnt; i++) { const r = no + 6 + 12 * i; if (dv.getUint16(r + 6) !== 6) continue; const pid = dv.getUint16(r), len = dv.getUint16(r + 8), off = dv.getUint16(r + 10); let s = ""; if (pid === 1) for (let j = 0; j < len; j++) s += String.fromCharCode(u8[so + off + j]); else for (let j = 0; j < len; j += 2) s += String.fromCharCode(dv.getUint16(so + off + j)); s = s.replace(/[^A-Za-z0-9-]/g, ""); if (s) { name = s; break; } } } catch (e) {} }
    return { dv, u8, tb, upm, bbox, asc, desc, ng, adv, loca, map, name };
  }
  /** A TrueType file with only the glyphs used (glyph ids unchanged, other glyphs emptied; composites keep their parts). */
  function subsetTTF(f, used) {
    const gl = f.tb.glyf.off; const keep = new Set([0, ...used]); const stack = [...keep];
    while (stack.length) {
      const g = stack.pop(); const s = f.loca[g], e = f.loca[g + 1]; if (e <= s || f.dv.getInt16(gl + s) >= 0) continue;
      let p = gl + s + 10;
      for (let guard = 0; guard < 64; guard++) { const fl = f.dv.getUint16(p), cg = f.dv.getUint16(p + 2); if (cg < f.ng && !keep.has(cg)) { keep.add(cg); stack.push(cg); } p += 4 + (fl & 1 ? 4 : 2) + (fl & 8 ? 2 : fl & 0x40 ? 4 : fl & 0x80 ? 8 : 0); if (!(fl & 0x20)) break; }
    }
    let size = 0; keep.forEach(g => { size += (f.loca[g + 1] - f.loca[g] + 3) & ~3; });
    const glyf = new Uint8Array(size); const loca = new DataView(new ArrayBuffer(4 * (f.ng + 1))); let pos = 0;
    for (let g = 0; g < f.ng; g++) { loca.setUint32(4 * g, pos); if (keep.has(g)) { const s = f.loca[g], e = f.loca[g + 1]; if (e > s) { glyf.set(f.u8.subarray(gl + s, gl + e), pos); pos += (e - s + 3) & ~3; } } }
    loca.setUint32(4 * f.ng, pos);
    const sl = t => f.u8.slice(f.tb[t].off, f.tb[t].off + f.tb[t].len);
    const head = sl("head"); const hdv = new DataView(head.buffer); hdv.setUint32(8, 0); hdv.setInt16(50, 1);
    const tabs = { head, hhea: sl("hhea"), maxp: sl("maxp"), hmtx: sl("hmtx"), loca: new Uint8Array(loca.buffer), glyf: glyf.subarray(0, pos) };
    ["cvt ", "fpgm", "prep"].forEach(t => { if (f.tb[t]) tabs[t] = sl(t); });
    const tags = Object.keys(tabs).sort(); const nt = tags.length; let off = 12 + 16 * nt; const total = off + tags.reduce((a, t) => a + ((tabs[t].length + 3) & ~3), 0);
    const out = new Uint8Array(total); const o = new DataView(out.buffer); const es = Math.floor(Math.log2(nt));
    o.setUint32(0, 0x00010000); o.setUint16(4, nt); o.setUint16(6, 16 * (1 << es)); o.setUint16(8, es); o.setUint16(10, nt * 16 - 16 * (1 << es));
    tags.forEach((t, i) => {
      const d = tabs[t]; const r = 12 + 16 * i; for (let j = 0; j < 4; j++) out[r + j] = t.charCodeAt(j);
      const padded = new Uint8Array((d.length + 3) & ~3); padded.set(d); const pv = new DataView(padded.buffer); let sum = 0; for (let j = 0; j < padded.length; j += 4) sum = (sum + pv.getUint32(j)) >>> 0;
      o.setUint32(r + 4, sum); o.setUint32(r + 8, off); o.setUint32(r + 12, d.length); out.set(padded, off); off += padded.length;
    });
    return out;
  }
  const FONTS = {};
  function loadFont(k) {
    if (FONTS[k]) return FONTS[k];
    const p = (async () => {
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null; const tm = ctl ? setTimeout(() => ctl.abort(), 15000) : null;
      try { const r = await fetch(FONT_URL[k], Object.assign({ integrity: (T.fontSri && typeof T.fontSri[k] === "string" && /^sha384-/.test(T.fontSri[k]) ? T.fontSri[k] : FONT_SRI[k]), mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" }, ctl ? { signal: ctl.signal } : {})); if (!r.ok) throw new Error("HTTP " + r.status); return parseTTF(await r.arrayBuffer()); }
      finally { if (tm) clearTimeout(tm); }
    })().catch(() => { delete FONTS[k]; return null; });
    FONTS[k] = p; return p;
  }
  const bin = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
  const hex4 = n => n.toString(16).padStart(4, "0").toUpperCase();
  const utf16hex = ch => { const c = ch.codePointAt(0); return (c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 1023)] : [c]).map(hex4).join(""); };
  /* Font back ends: the standard Type 1 fonts (WinAnsi, the wave-9 writer's) or embedded DejaVu (Identity-H CID fonts). */
  function stdFonts() {
    const P = W.W9P.PDF; const FK = { R: "F1", B: "F2", I: "F3", M: "F4" }; const NAMES = { R: "Helvetica", B: "Helvetica-Bold", I: "Helvetica-Oblique", M: "Courier" };
    const lit = b => "(" + b.replace(/[\\()]/g, m => "\\" + m).replace(/\r/g, "\\r").replace(/\n/g, "\\n") + ")";
    return {
      kind: "standard",
      width: (t, f, size) => P.width(P.enc(t), f, size),
      show: (t, f, size, x, y) => { const b = P.enc(t).replace(/ +$/, ""); return b.trim() ? `BT /${FK[f]} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${lit(b)} Tj ET` : ""; },
      objects: add => { const ids = {}; Object.keys(NAMES).forEach(k => { ids[k] = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${NAMES[k]} /Encoding /WinAnsiEncoding >>`); }); return `/Font << ${Object.keys(NAMES).map(k => `/${FK[k]} ${ids[k]} 0 R`).join(" ")} >>`; },
    };
  }
  function uniFonts(fR, fB) {
    const used = { R: new Map(), B: new Map() }; const ttf = k => (k === "B" ? fB : fR); const keyOf = f => (f === "B" && fB ? "B" : "R");
    const gids = (t, f) => { const k = keyOf(f), font = ttf(k); const out = []; for (const ch of String(t).replace(DROP, "").replace(/\t/g, " ")) { const c = ch.codePointAt(0); if (c < 32) continue; const g = font.map.get(c === 0xa0 ? 32 : c) || 0; out.push(g); if (g) used[k].set(g, ch); } return { k, out, font }; };
    return {
      kind: "embedded",
      width: (t, f, size) => { const { out, font } = gids(t, f); let w = 0; out.forEach(g => { w += font.adv[g] || 0; }); return (w * size) / font.upm; },
      show: (t, f, size, x, y) => {
        const s = String(t).replace(/ +$/, ""); if (!s.trim()) return ""; const { k, out } = gids(s, f); const hex = out.map(hex4).join(""); const fn = k === "B" ? "U2" : "U1";
        if (f === "I") return `BT /${fn} ${size} Tf 1 0 0.2 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm <${hex}> Tj ET`;
        if (f === "B" && !fB) return `BT 2 Tr 0.3 w /${fn} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td <${hex}> Tj 0 Tr ET`;
        return `BT /${fn} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td <${hex}> Tj ET`;
      },
      objects: add => {
        const one = (k, fn) => {
          const font = ttf(k); const u = used[k]; const ff = subsetTTF(font, [...u.keys()]); const tagp = "TRL" + (k === "B" ? "B" : "R") + "AA+";
          const file = add(`<< /Length ${ff.length} /Length1 ${ff.length} >>\nstream\n${bin(ff)}\nendstream`);
          const sc = v => Math.round((v * 1000) / font.upm);
          const desc = add(`<< /Type /FontDescriptor /FontName /${tagp}${font.name} /Flags 32 /FontBBox [${font.bbox.map(sc).join(" ")}] /ItalicAngle 0 /Ascent ${sc(font.asc)} /Descent ${sc(font.desc)} /CapHeight ${sc(font.asc)} /StemV 80 /FontFile2 ${file} 0 R >>`);
          const gs = [...u.keys(), 0].filter((g, i, a) => a.indexOf(g) === i).sort((a, b) => a - b);
          const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${tagp}${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /DW 1000 /W [${gs.map(g => `${g} [${sc(font.adv[g] || 0)}]`).join(" ")}] /CIDToGIDMap /Identity >>`);
          const ent = [...u.entries()]; let cmap = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n";
          for (let i = 0; i < ent.length; i += 100) { const ch = ent.slice(i, i + 100); cmap += `${ch.length} beginbfchar\n${ch.map(([g, c]) => `<${hex4(g)}> <${utf16hex(c)}>`).join("\n")}\nendbfchar\n`; }
          cmap += "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
          const tu = add(`<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`);
          return `/${fn} ${add(`<< /Type /Font /Subtype /Type0 /BaseFont /${tagp}${font.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>`)} 0 R`;
        };
        return `/Font << ${one("R", "U1")}${fB && used.B.size ? " " + one("B", "U2") : ""} >>`;
      },
    };
  }
  /** Characters the embedded font can't draw (missing glyphs or scripts that need shaping). */
  function uniBad(font, text) { const bad = new Set(); for (const ch of String(text).replace(DROP, "")) { const c = ch.codePointAt(0); if (c < 32) continue; if (COMPLEX.test(ch) || !font.map.get(c === 0xa0 ? 32 : c)) bad.add(ch); } return bad; }
  const stripTok = (s, titleOf) => String(s || "").replace(/\[\[page:([A-Za-z0-9_-]+)(?:\|([^\]\n]*))?\]\]/g, (m, id, l) => (titleOf && titleOf(id)) || l || "").replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]\n]*))?\]\]/gi, (m, k, id, l) => l || "");
  /** Page Markdown → [{k: "md", text} | {k: "img", alt, src} | {k: "table", rows: [[cell]]}] (code fences stay Markdown). */
  function segment(md) {
    const L = String(md || "").replace(/\r\n?/g, "\n").split("\n"); const out = []; let buf = [], fence = null;
    const flush = () => { if (buf.length) { out.push({ k: "md", text: buf.join("\n") }); buf = []; } };
    for (let i = 0; i < L.length; i++) {
      const ln = L[i]; let m;
      if (fence) { buf.push(ln); if (new RegExp("^\\s*" + (fence[0] === "`" ? "`" : "~") + "{" + fence.length + ",}\\s*$").test(ln)) fence = null; continue; }
      if ((m = /^\s*(`{3,}|~{3,})/.exec(ln))) { fence = m[1]; buf.push(ln); continue; }
      if ((m = /^\s*!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)\s*$/.exec(ln))) { flush(); out.push({ k: "img", alt: m[1].split("|")[0].trim(), src: m[2] }); continue; }
      if (ln.includes("|") && i + 1 < L.length && /^\s*\|?\s*:?-{3,}/.test(L[i + 1])) {
        flush(); const rows = [ln]; let j = i + 2; while (j < L.length && L[j].includes("|") && L[j].trim()) rows.push(L[j++]); i = j - 1;
        out.push({ k: "table", rows: rows.map(r => r.replace(/^\s*\||\|\s*$/g, "").split(/(?<!\\)\|/).map(c => c.trim().replace(/<br\s*\/?>/gi, " ").replace(/\\\|/g, "|"))) }); continue;
      }
      buf.push(ln);
    }
    flush(); return out;
  }
  function attUrl(id) {
    const d = W.W5BRich && W.W5BRich.attData ? W.W5BRich.attData(id) : ""; if (d) return d;
    if (typeof attSrc !== "function") return "";
    for (const t of Object.values(S.tasks)) { const a = (t.attachments || []).find(x => x.id === id); if (a) return attSrc(a) || ""; }
    return "";
  }
  /** Image → {w, h, bin (JPEG bytes as a binary string)} or null (missing, unreadable, or a cross-origin image without CORS). */
  function loadImage(src) {
    src = String(src || ""); const url = src.startsWith("attachment:") ? attUrl(src.slice(11)) : /^(data:image\/|blob:|https?:\/\/)/i.test(src) ? src : "";
    if (!url) return Promise.resolve(null);
    return new Promise(res => {
      const im = new Image(); if (/^https?:/i.test(url)) im.crossOrigin = "anonymous"; const tm = setTimeout(() => res(null), 8000);
      im.onload = () => { clearTimeout(tm); try {
        const sc = Math.min(1, 1600 / (im.naturalWidth || 1)); const w = Math.max(1, Math.round(im.naturalWidth * sc)), h = Math.max(1, Math.round(im.naturalHeight * sc));
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
        res({ w, h, natW: im.naturalWidth, bin: atob(cv.toDataURL("image/jpeg", 0.88).split(",")[1]) });
      } catch (e) { res(null); } };
      im.onerror = () => { clearTimeout(tm); res(null); }; im.src = url;
    });
  }
  /** Lay out the page and serialise a PDF 1.4 file. FT: a font back end; segs: from segment(); imgs: loaded images by index. */
  function layout(FT, title, segs, o = {}) {
    const P = W.W9P.PDF; const PW = 595.28, PH = 841.89, M = 56, CW = PW - 2 * M;
    const pages = []; let ops = null, y = 0; const imgs = [];
    const newPage = () => { ops = []; pages.push(ops); y = PH - M; }; newPage();
    const need = h => { if (y - h < M + 18) newPage(); };
    function wrap(rs, size, maxW) {
      const lines = []; let cur = [], cw = 0; const words = [];
      rs.forEach(r => String(r.t).split(/([ \t\n]+)/).forEach(w => { if (w) words.push({ w, f: r.f }); }));
      words.forEach(({ w, f }) => {
        const space = /^[ \t\n]+$/.test(w); const t = space ? " " : w; const ww = FT.width(t, f, size);
        if (space) { if (cur.length) { cur.push({ t, f, w: ww }); cw += ww; } return; }
        if (cw + ww > maxW && cur.length) { while (cur.length && cur[cur.length - 1].t === " ") cw -= cur.pop().w; lines.push(cur); cur = []; cw = 0; }
        if (ww > maxW) { let part = ""; for (const ch of t) { const nx = part + ch; if (FT.width(nx, f, size) > maxW && part) { lines.push([{ t: part, f, w: FT.width(part, f, size) }]); part = ch; } else part = nx; } cur = [{ t: part, f, w: FT.width(part, f, size) }]; cw = cur[0].w; return; }
        cur.push({ t, f, w: ww }); cw += ww;
      });
      while (cur.length && cur[cur.length - 1].t === " ") cur.pop();
      if (cur.length || !lines.length) lines.push(cur);
      return lines;
    }
    function textLine(items, x, yy, size, gray) {
      let cx = x; const segs2 = [];
      items.forEach(it => { const l = segs2[segs2.length - 1]; if (l && (l.f === it.f || it.t === " ")) { l.t += it.t; } else segs2.push({ t: it.t, f: it.f, x: cx }); cx += it.w; });
      const parts = segs2.map(sg => FT.show(sg.t, sg.f, size, sg.x, yy)).filter(Boolean);
      if (parts.length) ops.push(`${gray || 0} g ${gray || 0} G ` + parts.join(" "));
    }
    function para(rs, size, lead, x, maxW, o2 = {}) {
      wrap(rs, size, maxW).forEach((ln, i) => { need(lead); y -= lead; if (i === 0 && o2.mark) ops.push(`0 g 0 G ${FT.show(o2.mark, "R", size, x - FT.width(o2.mark, "R", size) - 5, y)}`); textLine(ln, x, y, size, o2.gray); });
    }
    function block(b) {
      if (b.k === "h") { const size = [0, 18, 15, 13][b.level]; y -= b.level === 1 ? 10 : 7; need(size * 2.2); para(b.runs, size, size * 1.3, M, CW); y -= 3; }
      else if (b.k === "p") { para(b.runs, 11, 15, M, CW); y -= 6; }
      else if (b.k === "li") { const x = M + 16 + b.level * 16; para(b.runs, 11, 15, x, CW - (x - M), { mark: b.mark }); y -= 2; }
      else if (b.k === "quote") { const top = y; para(b.runs, 11, 15, M + 14, CW - 14, { gray: "0.25" }); ops.push(`0.75 G 2 w ${(M + 3).toFixed(2)} ${(top - 2).toFixed(2)} m ${(M + 3).toFixed(2)} ${(y - 4).toFixed(2)} l S`); y -= 8; }
      else if (b.k === "code") {
        y -= 4; (b.lines.length ? b.lines : [""]).forEach(l => wrap([{ t: l.replace(/\t/g, "    ").replace(/ /g, " "), f: "M" }], 9.5, CW - 16).forEach(s => { need(13); ops.push(`0.95 g ${M.toFixed(2)} ${(y - 16).toFixed(2)} ${CW.toFixed(2)} 13 re f`); y -= 13; textLine(s, M + 8, y, 9.5, "0.1"); }));
        y -= 10;
      } else if (b.k === "hr") { need(16); y -= 8; ops.push(`0.8 G 0.7 w ${M} ${y.toFixed(2)} m ${(M + CW).toFixed(2)} ${y.toFixed(2)} l S`); y -= 8; }
    }
    function table(rows) {
      const n = Math.max(...rows.map(r => r.length)); rows = rows.map(r => r.concat(Array(n - r.length).fill("")));
      const size = 10, lead = 13, pad = 4; const cellRuns = rows.map((r, ri) => r.map(c => P.runs(stripTok(c, o.titleOf), ri ? "R" : "B")));
      const nat = Array(n).fill(24); cellRuns.forEach(r => r.forEach((rs, i) => { nat[i] = Math.max(nat[i], Math.min(CW, rs.reduce((a, x) => a + FT.width(x.t, x.f, size), 0) + 2 * pad + 1)); }));
      const tot = nat.reduce((a, b) => a + b, 0); let cols = nat.slice();
      if (tot > CW) { const minW = Math.min(48, CW / n); const flex = nat.map(w => Math.max(0, w - minW)); const fl = flex.reduce((a, b) => a + b, 0) || 1; const room = CW - minW * n; cols = nat.map((w, i) => minW + (flex[i] / fl) * room); }
      const TW = cols.reduce((a, b) => a + b, 0); y -= 4;
      cellRuns.forEach((r, ri) => {
        const lines = r.map((rs, i) => wrap(rs, size, cols[i] - 2 * pad)); const h = Math.max(...lines.map(l => l.length)) * lead + 2 * pad;
        if (y - h < M + 18) newPage(); const top = y;
        if (ri === 0) ops.push(`0.93 g ${M.toFixed(2)} ${(top - h).toFixed(2)} ${TW.toFixed(2)} ${h.toFixed(2)} re f`);
        let x = M; lines.forEach((ls, i) => { let yy = top - pad; ls.forEach(ln => { yy -= lead; textLine(ln, x + pad, yy + 3, size); }); x += cols[i]; });
        let grid = `0.55 G 0.6 w ${M.toFixed(2)} ${(top - h).toFixed(2)} ${TW.toFixed(2)} ${h.toFixed(2)} re S`; x = M; cols.slice(0, -1).forEach(w => { x += w; grid += ` ${x.toFixed(2)} ${top.toFixed(2)} m ${x.toFixed(2)} ${(top - h).toFixed(2)} l S`; });
        ops.push(grid); y = top - h;
      });
      y -= 10; o.tables = (o.tables || 0) + 1;
    }
    function image(seg) {
      const im = seg.img;
      if (!im) { if (seg.alt) para([{ t: "[" + seg.alt + "]", f: "I" }], 10, 13, M, CW, { gray: "0.35" }); y -= 6; return; }
      const name = "Im" + (imgs.length + 1); imgs.push(Object.assign({ name }, im));
      let dw = Math.min(CW, (im.natW || im.w) * 0.75), dh = (dw * im.h) / im.w; const maxH = PH - 2 * M - 60; if (dh > maxH) { dh = maxH; dw = (dh * im.w) / im.h; }
      y -= 4; need(dh + 4); y -= dh; ops.push(`q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${M.toFixed(2)} ${y.toFixed(2)} cm /${name} Do Q`); y -= 6;
      if (seg.alt) para([{ t: seg.alt, f: "I" }], 9.5, 12, M, CW, { gray: "0.35" });
      y -= 8;
    }
    if (title) { para(P.runs(title, "B"), 22, 28, M, CW); y -= 10; }
    segs.forEach(s => { if (s.k === "md") P.blocks(s.text, { titleOf: o.titleOf }).forEach(b => (b.table ? para(b.runs, 11, 15, M, CW) : block(b))); else if (s.k === "table") table(s.rows); else if (s.k === "img") image(s); });
    pages.forEach((p, i) => { const t = `${i + 1} / ${pages.length}`; p.push(`0.5 g ${FT.show(t, "R", 9, PW / 2 - FT.width(t, "R", 9) / 2, M / 2)}`); });
    // serialise
    const objs = []; const add = s => { objs.push(s); return objs.length; };
    const catId = add(null), pagesId = add(null);
    const fontRes = FT.objects(add);
    imgs.forEach(im => { im.id = add(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bin.length} >>\nstream\n${im.bin}\nendstream`); });
    const res = `<< ${fontRes}${imgs.length ? ` /XObject << ${imgs.map(im => `/${im.name} ${im.id} 0 R`).join(" ")} >>` : ""} >>`;
    const kids = pages.map(p => { const st = p.join("\n"); const cid = add(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`); return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources ${res} /Contents ${cid} 0 R >>`); });
    objs[catId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
    const tt = String(title || ""); const info = add(`<< /Producer (Trellis) /Title ${/^[\x20-\x7e]*$/.test(tt) ? "(" + tt.replace(/[\\()]/g, m => "\\" + m) + ")" : "<FEFF" + [...tt].map(utf16hex).join("") + ">"}${o.date ? ` /CreationDate (D:${o.date})` : ""} >>`);
    let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const offs = [];
    objs.forEach((s, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${s}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(nn => String(nn).padStart(10, "0") + " 00000 n \n").join("");
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catId} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return { bytes, pages: pages.length, images: imgs.length, tables: o.tables || 0, font: FT.kind };
  }
  /** {bytes, pages, images, tables, font} or {fallback: [chars], reason: "font"|"chars"}. */
  async function exportPdf(title, md, o = {}) {
    const P = W.W9P && W.W9P.PDF; if (!P) return { fallback: [], reason: "writer" };
    const all = (String(title || "") + "\n" + stripTok(md, o.titleOf)).replace(/[\r\n\t]+/g, " "); const badStd = new Set(); P.enc(all, badStd);
    let FT;
    if (!badStd.size) FT = stdFonts();
    else {
      const [fR, fB] = await Promise.all([loadFont("R"), loadFont("B")]);
      if (!fR) return { fallback: [...badStd], reason: "font" };
      const bad = uniBad(fR, all); if (bad.size) return { fallback: [...bad], reason: "chars" };
      FT = uniFonts(fR, fB);
    }
    const segs = segment(md);
    for (const s of segs) if (s.k === "img") s.img = await loadImage(s.src);
    return layout(FT, title, segs, o);
  }
  function deliver(filename, bytes, type) {
    const W9 = W.W9P; if (W9) W9.lastFile = { filename, size: bytes.length, type, bytes };
    if (W9 && W9.test && W9.test.noDownload) return;
    const blob = new Blob([bytes], { type });
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) { Promise.resolve(CAP.downloads.save(new File([blob], filename, { type }))).then(() => toast(LX("w9p.saved", "Saved {name}", { name: filename })), () => toast(LX("w9p.notSaved", "The file wasn't saved."))); return; }
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast(LX("w9p.saved", "Saved {name}", { name: filename })); } catch (e) { toast(LX("w9p.notSaved", "The file wasn't saved.")); }
  }
  const safeName = s => String(s || "page").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "page";
  if (W.W9P && ACT["w9p-pdf"]) {
    ACT["w9p-pdf"] = async (el, e, c) => {
      const id = (c && c.v) || (el && el.dataset && el.dataset.v); if (typeof closeModal === "function") closeModal();
      const A = W.AFP; const p = A && A.get ? A.get(id) : null; if (!p) return;
      const d = new Date(); const pad = n => String(n).padStart(2, "0");
      const title = String(p.title || "").trim() || LX("w9p.untitled", "Untitled");
      let r; try { r = await exportPdf(title, p.body || "", { titleOf: pid => { const x = A.get(pid); return x ? A.titleOf(x) : ""; }, date: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}` }); }
      catch (x) { console.error(x); r = { fallback: [], reason: "error" }; }
      T.lastPdf = r;
      if (r.fallback) {
        W.W9P.pdfFallback = (W.W9P.pdfFallback || 0) + 1; const chars = r.fallback.slice(0, 6).join(" ");
        toast(r.reason === "font" ? IT("pdfNoFont", "The font for some characters on this page ({chars}) couldn't be loaded, so the print dialog opens instead: choose “Save as PDF” there.", { chars }) : LX("w9p.pdfFallback", "This page has characters the built-in PDF writer can't draw ({chars}), so the print dialog opens instead: choose “Save as PDF” there.", { chars }));
        if (ACT["afp-print"]) ACT["afp-print"](el, e, c); return;
      }
      deliver(safeName(A.titleOf(p)) + ".pdf", r.bytes, "application/pdf");
    };
  }

  /* ======================================================================
     5. PDF EMBEDS BY WEB ADDRESS, LINK PREVIEWS IN THE APPS
     ====================================================================== */
  let cspBlocked = false;
  /** Can a PDF from another site be shown in an <object> here? Not in claude.ai or the desktop app (their CSP), not after a
   *  CSP violation, and only when a page-level CSP (if any) allows other https origins for objects. */
  function pdfUrlOk(u) {
    u = String(u || ""); if (!/^https:\/\//i.test(u) && !(/^http:\/\//i.test(u) && location.protocol !== "https:")) return false;
    if (cspBlocked || isHost() || (W.__TAURI__ && W.__TAURI__.core)) return false;
    for (const meta of document.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]')) { // every policy must allow it (rtc: the page ships its own)
      const dir = {}; String(meta.content || "").split(";").forEach(p => { const a = p.trim().split(/\s+/); if (a[0]) dir[a[0].toLowerCase()] = a.slice(1); });
      const list = dir["object-src"] || dir["default-src"]; if (list && !list.some(s => s === "*" || s === "https:" || u.startsWith(s.replace(/\/?\*?$/, "")))) return false;
    }
    return true;
  }
  document.addEventListener("securitypolicyviolation", e => {
    if (!/^(object|frame|child|default)-src/.test(e.violatedDirective || e.effectiveDirective || "")) return;
    cspBlocked = true; $all(".afe-e-pdf object.w10a-pdf").forEach(o => o.remove());
  });

  const LP_KEY = "w10a-lp-v1", LP_TTL = 7 * 864e5; const lpMem = new Map();
  const appEnv = () => { try { return typeof TrellisPlatform !== "undefined" && TrellisPlatform.env().app; } catch (e) { return false; } };
  /** Refuse loopback, private, link-local and .local hosts (the request runs on the user's own device and network). */
  function hostOk(u) {
    let h; try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return false; h = x.hostname.toLowerCase().replace(/^\[|\]$/g, ""); } catch (e) { return false; }
    if (!h || h === "localhost" || /\.(localhost|local|internal|lan|home)$/.test(h) || !h.includes(".") && !h.includes(":")) return false;
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
    if (m) { const [a, b] = [+m[1], +m[2]]; if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224) return false; }
    if (h.includes(":") && (h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^::ffff:/.test(h))) return false;
    return true;
  }
  /** Open Graph / Twitter / <title> fields from an HTML document. */
  function ogFrom(html, url) {
    const doc = new DOMParser().parseFromString(String(html).slice(0, 600000), "text/html");
    const meta = (...ks) => { for (const k of ks) { const el = doc.querySelector(`meta[property="${k}"],meta[name="${k}"]`); const v = el && (el.getAttribute("content") || "").trim(); if (v) return v; } return ""; };
    let image = meta("og:image", "og:image:url", "twitter:image"); try { image = image ? new URL(image, url).href : ""; } catch (e) { image = ""; }
    return { title: (meta("og:title", "twitter:title") || ((doc.querySelector("title") || {}).textContent || "")).trim().slice(0, 300), description: meta("og:description", "twitter:description", "description").slice(0, 500), image: /^https:\/\/[^\s"'<>()]+$/i.test(image) ? image : "", siteName: meta("og:site_name").slice(0, 100) };
  }
  async function appPreview(url) {
    url = String(url || ""); if (!appEnv() || !hostOk(url)) return null;
    if (lpMem.has(url)) return lpMem.get(url);
    const cache = lsGet(LP_KEY, {}) || {}; const c = cache[url]; if (c && Date.now() - c.at < LP_TTL) { lpMem.set(url, c.v); return c.v; }
    const p = (async () => {
      try {
        const r = await TrellisPlatform.http(url, { headers: { Accept: "text/html,application/xhtml+xml" } });
        const ct = (r.headers && r.headers["content-type"]) || "";
        if (r.status < 200 || r.status >= 300 || (ct && !/html/i.test(ct))) return null;
        const v = ogFrom(r.text || "", url); if (!v.title && !v.description) return null;
        const cc = lsGet(LP_KEY, {}) || {}; cc[url] = { v, at: Date.now() }; Object.keys(cc).sort((a, b) => cc[b].at - cc[a].at).slice(150).forEach(k => delete cc[k]); lsSet(LP_KEY, cc);
        return v;
      } catch (e) { return null; }
    })();
    lpMem.set(url, p); const v = await p; lpMem.set(url, v); return v;
  }
  function fillCard(a, v) {
    if (!v || !a.isConnected) return; const tx = a.querySelector(".afe-card-tx"); if (!tx) return;
    const b = tx.querySelector("b"); if (b && v.title) b.textContent = v.title;
    if (v.description && !tx.querySelector(".w9p-lp-d")) { const d = document.createElement("span"); d.className = "w9p-lp-d"; d.textContent = v.description; tx.insertBefore(d, tx.lastElementChild); }
    const host = tx.lastElementChild; if (host && v.siteName && host.classList.contains("muted") && !host.dataset.w10a) { host.dataset.w10a = "1"; host.textContent = v.siteName + " · " + host.textContent; }
    if (v.image && !a.querySelector(".w9p-lp-img")) { const im = document.createElement("img"); im.className = "w9p-lp-img"; im.alt = ""; im.loading = "lazy"; im.referrerPolicy = "no-referrer"; im.src = v.image; im.onerror = () => im.remove(); a.appendChild(im); }
    a.classList.add("w9p-lp");
  }
  function enhanceCards(root) {
    if (!appEnv() || (W.W9P && W.W9P.previewOn && W.W9P.previewOn())) return 0; let n = 0;
    $all(".afe-e-card a.afe-card-a:not([data-w9p-lp]):not([data-w10a-lp])", root || document).forEach(a => {
      const url = a.getAttribute("href") || ""; if (!/^https?:\/\//i.test(url)) return;
      a.dataset.w10aLp = "1"; n++; appPreview(url).then(v => fillCard(a, v));
    });
    return n;
  }
  let lpTimer = null;
  try { new MutationObserver(() => { if (lpTimer || !appEnv()) return; lpTimer = setTimeout(() => { lpTimer = null; enhanceCards(); }, 150); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}

  addStyle(`
.w10a-small{font-size:12px}
.w10a-chatwrap{display:flex;gap:16px;align-items:flex-start;max-width:1120px}
.w10a-chatmain{flex:1;min-width:0}
.w10a-chatmain [data-act="afa-chat-clear"]{display:none}
.w10a-chats{flex:0 0 250px;display:flex;flex-direction:column;gap:8px;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--surface);max-height:75vh;overflow:auto;order:-1}
.w10a-chats-h{display:flex;align-items:center;justify-content:space-between;gap:8px}
.w10a-chat-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.w10a-chat-list li{display:flex;align-items:center;gap:2px;border-radius:8px}
.w10a-chat-list li.on{background:var(--accent-soft)}
.w10a-chat-open{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px;text-align:start;background:none;border:0;color:var(--fg);padding:6px 8px;border-radius:8px;cursor:pointer;font:inherit}
.w10a-chat-open:hover{background:var(--surface-2)}
.w10a-ct{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.w10a-ren{display:flex;gap:4px;width:100%;padding:4px}.w10a-ren .ctl{flex:1;min-width:0}
.w10a-acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;padding-top:6px;border-top:1px solid var(--line)}
.w10a-acts .btn{font-size:12px}
@media (max-width:760px){.w10a-chatwrap{flex-direction:column}.w10a-chats{flex:none;width:100%;max-height:none;order:0}}
.w10a-keep{margin:6px 0}
.w10a-gal-tools{display:flex;flex-direction:column;gap:6px;margin:8px 0}
.w10a-gal-q{max-width:420px;width:100%}
.w10a-gal-cats{flex-wrap:wrap}
.w10a-gal-c{text-transform:uppercase;letter-spacing:.04em;font-size:10.5px}
.w10a-gal-row{display:flex;gap:4px;align-items:stretch}.w10a-gal-row .choice{flex:1;min-width:0}
.w10a-gal-modal .w7u-gal-pick{max-height:52vh;overflow:auto}
.w10a-prev{max-height:52vh;overflow:auto}.w10a-prev .lbl{margin-top:8px}
.w10a-prev-l{margin:4px 0 6px;padding-left:20px}.w10a-prev-l li{margin:2px 0;overflow-wrap:anywhere}
.afe-e-pdf object.w10a-pdf{width:100%;height:520px;border:1px solid var(--line);border-radius:8px}
`);

  const api = { test: T, persist, chats: chatsLoad, openChat, newChat, transcribe, toWav, allTemplates, galleryHTML, galleryModal, exportPdf, parseTTF, subsetTTF, segment, pdfUrlOk, hostOk, ogFrom, appPreview, enhanceCards, GAL_CATS };
  W.W10A = api;
  return api;
})();
if (typeof module !== "undefined") module.exports = W10A;
