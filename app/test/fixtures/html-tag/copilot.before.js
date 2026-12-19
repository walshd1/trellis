/* Fixture for app/test/html-tag.smoke.js (HT-72): js/ai/copilot.js exactly as it was before its markup moved to the html tag
 * (hand-escaped template literals); the test runs it in the same page after the current file and requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Copilot in the task editor (W9A; prefix w9a, strings w9a.*): while the open task's title is typed, the model suggests contexts,
 * tags and a time estimate, shown as chips under the title in the drawer; a chip adds its value. Only with an AI provider set up
 * and the copilot switched on. Loads lazily, in the "ai" Lazy group (js/settings/ai-switch.js), after js/ai/ai-writer.js.
 * Registers: ACT w9a-cop, w9a-cop-go; the DRAWER_AFTER slot "copilot:drawer" of js/settings/ai-switch.js (the chips); an input listener on the title. Tests: test/wave9-ai.smoke.js. */
"use strict";
(() => {
  if (!W9A.test) return;
  const IT = LXP("w9a.");
  const T = W9A.test;

  /* ======================================================================
     COPILOT IN THE TASK EDITOR
     ====================================================================== */
  const COP = { id: null, sugg: null, busy: false, timer: null, seq: 0, err: "" };
  const copOn = () => !!(S.settings.aiSuggest && typeof CAP !== "undefined" && CAP.sample);
  /** Ask the model for contexts, tags and an estimate for task id's title (existing names preferred); a newer request wins. Fills COP and repaints. */
  async function copSuggest(id) {
    const t = S.tasks[id]; if (!t || !copOn()) return;
    const ctxs = allContexts(), tags = allTags(); const seq = ++COP.seq;
    COP.id = id; COP.busy = true; COP.err = ""; COP.sugg = null; copPaint();
    const prompt = `You suggest metadata for a task in a Getting Things Done app. Pick contexts and tags ONLY from the lists below (at most 2 of each; use [] when nothing clearly fits) and estimate the minutes it takes (5, 10, 15, 30, 60, 120, 180 or 240; null if unclear). Reply with only JSON: {"contexts": [], "tags": [], "estimateMinutes": null}.
Task: ${t.title.slice(0, 300)}${t.notes ? "\nNotes: " + t.notes.slice(0, 500) : ""}
Contexts: ${ctxs.join(", ") || "none"}
Tags: ${tags.join(", ") || "none"}`;
    T.lastCopPrompt = prompt;
    try {
      const r = await CAP.sample.json(prompt, { modelTier: "quick" });
      if (seq !== COP.seq) return;
      const cur = S.tasks[id] || t; const okC = new Set(ctxs), okT = new Set(tags);
      const haveC = new Set((cur.contexts || []).map(x => x.toLowerCase())), haveT = new Set((cur.tags || []).map(x => x.toLowerCase()));
      const pick = (arr, ok, have, strip) => (Array.isArray(arr) ? arr : []).map(x => String(x).replace(strip, "")).map(x => [...ok].find(o => o.toLowerCase() === x.toLowerCase())).filter(x => x && !have.has(x.toLowerCase())).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2);
      let est = Number(r && r.estimateMinutes); est = isFinite(est) && est > 0 && !cur.estimate ? ESTIMATES.filter(m => m !== 300).reduce((a, b) => (Math.abs(b - est) < Math.abs(a - est) ? b : a), 5) : null;
      COP.sugg = { contexts: pick(r && r.contexts, okC, haveC, /^@/), tags: pick(r && r.tags, okT, haveT, /^[#+*]/), estimate: est };
    } catch (e) { if (seq === COP.seq) COP.err = e && e.code === "rate_limited" ? IT("copRate", "Too many suggestions right now. Try again in a minute.") : IT("copErr", "No suggestions this time."); }
    if (seq === COP.seq) { COP.busy = false; copPaint(); }
  }
  /** The copilot chips for task t: suggested contexts, tags and estimate, each a button that adds it. */
  function copHTML(t) {
    const s = COP.id === t.id ? COP.sugg : null;
    const chips = [];
    if (s) { s.contexts.forEach(v => chips.push(["context", v, "@" + v])); s.tags.forEach(v => chips.push(["tag", v, "#" + v])); if (s.estimate) chips.push(["estimate", s.estimate, "~" + fmtEst(s.estimate)]); }
    const busy = COP.id === t.id && COP.busy; const err = COP.id === t.id && COP.err;
    return `<span class="lbl">${ic("spark", "i mini")}${esc(IT("copTitle", "Suggestions"))}</span>${chips.map(([k, v, l]) => `<button type="button" class="chip btnchip w9a-sugg" data-act="w9a-cop" data-k="${k}" data-v="${esc(String(v))}" title="${esc(IT("copAdd", "Add {what}", { what: l }))}">${esc(l)}</button>`).join("")}${busy ? `<span class="muted w9a-small">${esc(IT("copBusy", "Thinking…"))}</span>` : err ? `<span class="muted w9a-small">${esc(err)}</span>` : s && !chips.length ? `<span class="muted w9a-small">${esc(IT("copNone", "Nothing to add"))}</span>` : ""}${busy ? "" : `<button type="button" class="btn sm w9a-cop-go" data-act="w9a-cop-go">${esc(s ? IT("copAgain", "Suggest again") : IT("copGo", "Suggest contexts, tags and time"))}</button>`}`;
  }
  /** Draw, update or remove the copilot box in the open drawer (none for done, archived or reference tasks, or with the copilot off). */
  function copPaint() {
    const dr = $("#drawer"); const t = S.openId && S.tasks[S.openId];
    let box = dr && $("#w9aCop", dr);
    if (!t || !copOn() || t.completedAt || t.deletedAt || t.status === "archived" || t.status === "reference") { if (box) box.remove(); return; }
    const anchor = dr && $(".d-title", dr); if (!anchor) return;
    if (!box) { box = document.createElement("div"); box.id = "w9aCop"; box.className = "w9a-cop"; box.setAttribute("aria-live", "polite"); anchor.insertAdjacentElement("afterend", box); }
    box.innerHTML = copHTML(t);
  }
  AiSwitch.set("copilot:drawer", () => { if (COP.id && COP.id !== S.openId) { COP.id = null; COP.sugg = null; COP.seq++; } copPaint(); });
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "d-title" || !copOn()) return;
    const id = S.openId; clearTimeout(COP.timer);
    if (String(e.target.value || "").trim().split(/\s+/).length < 2) return;
    COP.timer = setTimeout(() => { if (S.openId === id) copSuggest(id); }, 1200);
  });
  ACT["w9a-cop-go"] = () => { if (S.openId) copSuggest(S.openId); };
  ACT["w9a-cop"] = (el, e, c) => {
    const t = S.tasks[S.openId]; if (!t || !COP.sugg) return; const k = el.dataset.k, v = el.dataset.v;
    if (k === "context") { updateTask(t.id, { contexts: [...new Set([...(t.contexts || []), v])] }); COP.sugg.contexts = COP.sugg.contexts.filter(x => x !== v); }
    else if (k === "tag") { updateTask(t.id, { tags: [...new Set([...(t.tags || []), v])] }); COP.sugg.tags = COP.sugg.tags.filter(x => x !== v); }
    else if (k === "estimate") { updateTask(t.id, { estimate: +v }); COP.sugg.estimate = null; }
    if (typeof renderDrawer === "function") renderDrawer();
  };
  W9A.copSuggest = copSuggest;

  addStyle(`
.w9a-cop{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 16px 0 44px;font-size:12px}
.w9a-cop .lbl{display:inline-flex;align-items:center;gap:4px;margin:0}
.w9a-sugg{border-style:dashed}
`);
})();
