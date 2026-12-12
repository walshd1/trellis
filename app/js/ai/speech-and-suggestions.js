/* Dictation and AI suggestions in quick add (globals DICT, DICTATION_TARGETS, pxDict*, pxSuggest*, pxCopilotInput; strings
 * through I7s). Dictation: a microphone button in quick add and the notes (claude.ai's dictation, or the Web Speech engine that
 * js/ai/dictation.js sets up), live partial text, and DICTATION_TARGETS for other fields (CONTRACT.md section 5). Suggestions:
 * while typing in quick add (Settings → aiSuggest, inside claude.ai: CAP.sample) the model proposes project, contexts, tags and a
 * date as chips. Loads lazily (the "ai" Lazy group, js/settings/ai-switch.js). Registers: ACT px-dict, px-dict-smart, px-sugg; input / keydown / submit listeners.
 * Tests: test/parity.smoke.js, test/wave5-ui.smoke.js, test/extension-order.smoke.js. */
"use strict";
/* ======================================================================
   4. SPEECH CAPTURE (dictation capability)
   ====================================================================== */
const DICT = { ns: null, state: "idle", target: null, hidden: false, partial: "" };
if (typeof window !== "undefined" && window.claude && typeof window.claude.use === "function") {
  Promise.resolve(window.claude.use("dictation")).then(ns => {
    if (!ns) return;
    DICT.ns = ns;
    ns.onPartial(e => { DICT.partial = e.text || ""; pxDictLive(); });
    ns.onFinal(e => { DICT.partial = ""; pxDictAppend(e.text || ""); pxDictLive(); });
    ns.onState(e => {
      DICT.state = e.state;
      if (e.state === "idle") {
        if (e.reason === "not_granted" || e.reason === "unavailable") DICT.hidden = true;
        else if (e.reason === "rate_limited") toast("Too many dictations right now. Try again in a moment.");
        else if (e.reason === "upstream_error") toast("Dictation stopped: the microphone or speech service failed.");
        const tgt = DICT.target; DICT.target = null; DICT.partial = ""; pxDictLive();
        if (tgt === "qa" && S.settings.dictSmart && e.reason !== "not_granted") { const inp = $("#qa"); if (inp && inp.value.trim()) { if (typeof submitQuickAdd === "function") submitQuickAdd(); } }
      }
      pxDictButtons();
    });
    pxDictInject(); pxDictButtons(); if (S.openId && typeof renderDrawer === "function") renderDrawer();
  }, () => {});
}
/** The microphone button for a dictation target ("qa" or "notes"), pressed while dictating there; "" without a dictation engine. */
function dictationBtnHTML(target) {
  if (!DICT.ns || DICT.hidden) return "";
  const on = DICT.target === target && DICT.state !== "idle"; const m = pxDictMode();
  return `<button type="button" class="icon-btn dict-btn ${on ? "on" : ""}" data-act="px-dict" data-v="${target}" data-mode="${esc(m.mode)}" aria-pressed="${on}" aria-label="${on ? I7s("Stop dictation") : I7s("Dictate")}" title="${esc((on ? I7s("Stop dictation") : I7s("Dictate")) + m.tail)}">${pxIc(PX_MIC)}</button>`;
}
/** Where the engine recognises speech (js/ai/dictation.js: mode() "app" | "device" | "service", label()); {mode: "", tail: ""}
    for an engine that does not say (claude.ai's dictation). */
function pxDictMode() {
  const ns = DICT.ns; let mode = "", lbl = "";
  try { if (ns && typeof ns.mode === "function") { mode = String(ns.mode() || ""); lbl = String(ns.label(mode) || ""); } } catch (e) { mode = ""; }
  return { mode, tail: lbl ? " · " + lbl : "" };
}
/** Bring every microphone button's pressed state, label and mode up to date, and the live partial text. */
function pxDictButtons() { const m = pxDictMode(); $$(".dict-btn").forEach(b => { const on = DICT.target === b.dataset.v && DICT.state !== "idle"; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? I7s("Stop dictation") : I7s("Dictate")); b.title = (on ? I7s("Stop dictation") : I7s("Dictate")) + m.tail; b.dataset.mode = m.mode; }); if (DICT.hidden) $$(".dict-btn").forEach(b => b.remove()); }
/** Put the microphone button into the quick-add form (once, before the help button). */
function pxDictInject() {
  const f = $("#qaForm"); if (!f || f.querySelector(".dict-btn")) return;
  const html = dictationBtnHTML("qa"); if (!html) return;
  const help = f.querySelector('[data-act="qa-help"]'); const tmp = document.createElement("div"); tmp.innerHTML = html;
  f.insertBefore(tmp.firstChild, help || null);
}
/** Show the partial (not yet final) dictated text under the field being dictated into. */
function pxDictLive() {
  $$(".dict-live").forEach(x => x.remove());
  if (!DICT.partial || !DICT.target) return;
  const anchor = DICT.target === "qa" ? $("#qaForm") : ($("#d-notes") || $("#d-notes-preview"));
  if (!anchor) return;
  const el = document.createElement("div"); el.className = "dict-live"; el.setAttribute("aria-live", "polite"); el.textContent = DICT.partial;
  anchor.insertAdjacentElement("afterend", el);
}
/* DICTATION_TARGETS: {target, append(text)} for DICT.target, before the built-in ones (app/CONTRACT.md section 5). */
const DICTATION_TARGETS = [];
/** Add final dictated text to the current target: a DICTATION_TARGETS entry first, else quick add or the open task's notes. */
function pxDictAppend(text) {
  if (!text) return;
  const own = DICTATION_TARGETS.find(x => x.target === DICT.target);
  if (own) own.append(text);
  else if (DICT.target === "qa") {
    const inp = $("#qa"); if (!inp) return;
    inp.value = inp.value ? inp.value + text : text.replace(/^\s+/, "");
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  } else if (DICT.target === "notes") {
    const t = S.tasks[S.openId]; if (!t) return;
    const ta = $("#d-notes"); const cur = ta ? ta.value : t.notes || "";
    const v = cur ? cur + text : text.replace(/^\s+/, "");
    if (ta) ta.value = v;
    t.notes = v; saveTaskSoon(t);
  }
}
ACT["px-dict"] = (el, e, c) => {
  const ns = DICT.ns; if (!ns) return;
  if (DICT.state !== "idle" && DICT.target === c.v) { ns.stop().catch(() => {}); return; }
  if (DICT.state !== "idle") ns.stop().catch(() => {});
  DICT.target = c.v;
  const p = ns.start(); // straight from the click, before anything is awaited
  if (c.v === "notes") { (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = "edit"; if (!$("#d-notes") && typeof renderDrawer === "function") renderDrawer(); }
  pxDictButtons();
  Promise.resolve(p).catch(err => {
    const code = err && err.code;
    if (code === "not_granted" || code === "unavailable") { DICT.hidden = true; toast(code === "not_granted" ? I7s("Dictation is off for this page. You can turn it on from the page's permissions.") : I7s("Dictation isn't available here.")); }
    else if (code === "rate_limited") toast("Too many dictations right now. Try again in a moment.");
    else if (code === "upstream_error") toast("The microphone or speech service failed. Try again.");
    DICT.target = null; pxDictButtons();
  });
};
ACT["px-dict-smart"] = el => { S.settings.dictSmart = !!el.checked; saveSettings(); };

/* ======================================================================
   5. AI COPILOT (suggest contexts / tags / estimate while typing)
   ====================================================================== */
function pxTokenFor(kind, v) {
  const mode = S.settings.quickAddMode || "mindwtr"; const q = s => (/\s/.test(s) ? `"${s}"` : s);
  if (kind === "context") return mode === "trellis" || mode === "mindwtr" ? "@" + q(v) : null;
  if (kind === "tag") return { trellis: "+", mindwtr: "#", vikunja: "*", todoist: "@" }[mode] + q(v);
  if (kind === "estimate") { const s = v >= 60 ? (v % 60 ? `${Math.floor(v / 60)}h${v % 60}m` : `${v / 60}h`) : `${v}m`; return mode === "trellis" ? "~" + s : mode === "mindwtr" ? "/estimate:" + s : null; }
  return null;
}
/** Draw the AI suggestion chips under the quick-add preview (empty without suggestions). */
function pxSuggestRender() {
  const box = pxSuggestBox(); if (!box) return;
  const s = PX.ai.sugg; if (!s) { box.innerHTML = ""; return; }
  const chips = [];
  (s.contexts || []).forEach(v => { const tok = pxTokenFor("context", v); if (tok) chips.push([tok, `@${v}`]); });
  (s.tags || []).forEach(v => { const tok = pxTokenFor("tag", v); if (tok) chips.push([tok, `#${v}`]); });
  if (s.estimateMinutes) { const tok = pxTokenFor("estimate", s.estimateMinutes); if (tok) chips.push([tok, `~${fmtEst(s.estimateMinutes)}`]); }
  const fresh = chips.filter(([tok]) => !PX.ai.used[tok]);
  box.innerHTML = fresh.length ? `<span class="lbl">${ic("spark", "i mini")}Suggestions</span>${fresh.map(([tok, lbl]) => `<button type="button" class="chip btnchip px-sugg" data-act="px-sugg" data-v="${esc(tok)}" title="Add ${esc(tok)}">${esc(lbl)}</button>`).join("")}` : "";
}
/** The suggestion box under the quick-add preview, made on first use. → element or null */
function pxSuggestBox() {
  const pv = $("#qaPreview"); if (!pv) return null;
  let box = $("#qaSuggest"); if (!box) { box = document.createElement("div"); box.id = "qaSuggest"; box.className = "qa-preview px-suggest"; pv.insertAdjacentElement("afterend", box); }
  return box;
}
ACT["px-sugg"] = (el, e, c) => {
  const inp = $("#qa"); if (!inp) return;
  inp.value = inp.value.replace(/\s*$/, " ") + c.v + " "; PX.ai.used[c.v] = true;
  inp.dispatchEvent(new Event("input", { bubbles: true, cancelable: true })); inp.focus();
  pxSuggestRender();
};
/** On quick-add input: cancel the pending request and, after a pause, ask the model for suggestions for the text (single line,
    Settings → aiSuggest, claude.ai only); nothing once Features → AI is turned off (security review e-sec, ESEC-P2). */
function pxCopilotInput(v) {
  clearTimeout(PX.ai.timer); if (PX.ai.ctl) { try { PX.ai.ctl.abort(); } catch (e) {} PX.ai.ctl = null; }
  if (!v.trim()) { PX.ai.sugg = null; PX.ai.used = {}; pxSuggestRender(); return; }
  if (!aiOn() || !S.settings.aiSuggest || !CAP.sample || v.includes("\n") || v.trim().split(/\s+/).length < 3) return;
  PX.ai.timer = setTimeout(async () => {
    const ctxs = allContexts(), tags = allTags();
    if (!ctxs.length && !tags.length) return;
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null; PX.ai.ctl = ctl;
    const prompt = `You suggest metadata for a task in a Getting Things Done app. Pick contexts and tags ONLY from the lists below (at most 2 of each; use [] when nothing clearly fits) and estimate the minutes it takes (5, 10, 15, 30, 60, 120, 180 or 240; null if unclear). Reply with only JSON: {"contexts": [], "tags": [], "estimateMinutes": null}.
Task: ${v.slice(0, 300)}
Contexts: ${ctxs.join(", ") || "none"}
Tags: ${tags.join(", ") || "none"}`;
    try {
      const r = await CAP.sample.json(prompt, { modelTier: "quick", signal: ctl ? ctl.signal : undefined });
      if (ctl && ctl.signal.aborted) return;
      const parsed = parseQuick(v);
      const okC = new Set(ctxs), okT = new Set(tags);
      const have = new Set([...(parsed.contexts || []), ...(parsed.tags || [])].map(x => String(x).toLowerCase()));
      const contexts = (Array.isArray(r && r.contexts) ? r.contexts : []).map(x => String(x).replace(/^@/, "").toLowerCase()).filter(x => okC.has(x) && !have.has(x)).slice(0, 2);
      const tg = (Array.isArray(r && r.tags) ? r.tags : []).map(x => String(x).replace(/^[#+*]/, "").toLowerCase()).filter(x => okT.has(x) && !have.has(x)).slice(0, 2);
      let est = Number(r && r.estimateMinutes); est = isFinite(est) && est > 0 && !parsed.estimate ? ESTIMATES.reduce((a, b) => Math.abs(b - est) < Math.abs(a - est) ? b : a, ESTIMATES[0]) : null;
      if (est === 300) est = 240;
      PX.ai.sugg = { contexts, tags: tg, estimateMinutes: est };
      pxSuggestRender();
    } catch (e) { /* cancelled or unavailable: suggestions are optional, stay quiet */ }
    finally { if (PX.ai.ctl === ctl) PX.ai.ctl = null; }
  }, 1200);
}
document.addEventListener("input", e => { if (e.target && e.target.id === "qa") pxCopilotInput(e.target.value); });
document.addEventListener("submit", e => { if (e.target && e.target.id === "qaForm") setTimeout(() => { PX.ai.sugg = null; PX.ai.used = {}; pxSuggestRender(); }, 0); });
document.addEventListener("keydown", e => { if (e.target && e.target.id === "qa" && e.key === "Enter" && !e.shiftKey) setTimeout(() => { if (!$("#qa") || !$("#qa").value) { PX.ai.sugg = null; PX.ai.used = {}; pxSuggestRender(); } }, 0); });

addStyle(`
.dict-btn.on{color:var(--p1);background:color-mix(in srgb,var(--p1) 12%,transparent)}
.dict-btn.on svg{animation:pxPulse 1.2s ease-in-out infinite}
@keyframes pxPulse{50%{opacity:.45}}
@media (prefers-reduced-motion: reduce){.dict-btn.on svg{animation:none}}
.dict-live{font-size:13px;color:var(--muted);font-style:italic;margin:6px 4px 0;overflow-wrap:anywhere}
.px-suggest{align-items:center}
.px-suggest .lbl{display:inline-flex;align-items:center;gap:4px}
.px-sugg{border-style:dashed}
`);
