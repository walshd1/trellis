/* Trellis UI flows: Clarify (process inbox), next-action prompt, Weekly / Daily Review,
   Mind Sweep, Paste list, Settings (incl. backup + importers), People, Contexts & Tags, Examples.
   Clean-room implementation from Mindwtr's user documentation (behaviour only).
   Loads at start-up (an index.html script).
   ACT handlers: fl-change, form:fl, tab-slot, nav-hide, about-update, fl, process, mindsweep, braindump, settings,
     examples. Registers: ROUTES ×3, BODY, Hooks: body:guard, Layer points: body:contexts. Settings written: areas,
     contexts, lastDailyReview (not in SYNC_KEYS), lastReview (not in SYNC_KEYS), people, pomo (not in SYNC_KEYS),
     quickAddModeChosen (not in SYNC_KEYS), reviewNotes (not in SYNC_KEYS), reviewState (not in SYNC_KEYS), tagColors,
     trashDaysSet (not in SYNC_KEYS). Stored: layout navHidden, layout tabSlot, layout theme, meta tombstones.
     Strings: cho.*, diag.*, nav.*, plx.*, pomo.*, review.*, settings.*, shell.*, w11x.*, w13e.*. Routes: review,
     daily, review-home, object, people, contexts.
   Tests: appflowy-ai.smoke.js, ui-flows.smoke.js, w13-wave-e.smoke.js, wave5-data.smoke.js, wave9-ai.smoke.js. */
"use strict";
(() => {
  /* ---------- small helpers ---------- */
  const DO = {};
  ACT.fl = (el, ev, c) => { const f = DO[el.dataset.do]; if (f) f(el, ev, c || {}); };
  ACT["fl-change"] = (el, ev, c) => { const f = DO[el.dataset.do]; if (f) f(el, ev, c || {}); };
  ACT["form:fl"] = (form, ev) => { if (ev && ev.preventDefault) ev.preventDefault(); const f = DO[form.dataset.do]; if (f) f(form, ev, {}); };
  const U = () => (S.ui.fl = S.ui.fl || { skipped: {}, confirm: null, ai: {}, finished: {}, peopleEdit: null, ctxEdit: null, tagEdit: null });
  const uniq = a => [...new Set(a.filter(Boolean))];
  const plural = (n, one, many) => (typeof I7p === "function" ? I7p(n, one, many) : `${n} ${n === 1 ? one : (many || one + "s")}`);
  /** A flows button: data-act="fl" with data-do=doName; o: {submit, cls, id, v, disabled, attrs, icon}. The label goes through I7h (translated, escaped). */
  const b = (doName, label, o = {}) => `<button type="${o.submit ? "submit" : "button"}" class="btn ${o.cls || ""}" data-act="fl" data-do="${doName}"${o.id ? ` data-id="${esc(o.id)}"` : ""}${o.v != null ? ` data-v="${esc(o.v)}"` : ""}${o.disabled ? " disabled" : ""}${o.attrs || ""}>${o.icon ? ic(o.icon) : ""}${I7h(label)}</button>`;
  const liveTasks = () => all();
  const nowMs = () => Date.now();
  const fv = (form, n) => form.querySelector(`[name="${n}"]`);
  /** Toast why AI suggestions failed (not allowed on this page, rate limited, or anything else). */
  function aiErr(e) {
    const c = e && e.code;
    toast(c === "not_granted" ? "AI suggestions are turned off for this page. You can allow them from the page's permissions." : c === "rate_limited" ? "Too many AI requests right now. Try again in a minute." : "Couldn't get suggestions this time. Try again.");
  }
  /** Search for q: setSearch where it is loaded, else S.search, the search box and a render. */
  function openSearch(q) {
    if (typeof setSearch === "function") { setSearch(q); return; }
    S.search = q; const i = $("#search"); if (i) i.value = q; scheduleRender();
  }
  const mwEl = () => $("#modalWrap");
  /** Show (or replace) one of this file's modals. */
  function mShow(kind, html, o = {}) {
    const mw = mwEl();
    const cur = mw && !mw.hidden ? mw.querySelector("[data-flm]") : null;
    const body = `<div data-flm="${kind}">${html}</div>`;
    let m;
    if (cur && cur.parentElement) { m = cur.parentElement; const st = m.scrollTop; m.innerHTML = body; m.scrollTop = o.keepScroll ? st : 0; }
    else { openModal(body); m = mw.querySelector(".modal"); }
    if (m) m.classList.toggle("fl-wide", !!o.wide);
    return m;
  }
  const modalKind = () => { const mw = mwEl(); const x = mw && !mw.hidden && mw.querySelector("[data-flm]"); return x ? x.dataset.flm : null; };
  const words = s => (String(s || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length > 2 && !STOP.has(w));
  const STOP = new Set("the and for with from that this into your you are was were about have has had our out not but all any can get got its it's then than them they their there what when where which who why how off per via let".split(" "));

  addStyle(`
.modal.fl-wide{width:min(760px,100%)}
.fl-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;font-size:12px;color:var(--muted)}
.fl-top .fl-x{margin-left:auto}
.fl-title{font-size:16px;font-weight:500;padding:9px 10px}
.fl-hint{font-size:12px;color:var(--muted);margin-top:4px}
.fl-back{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--warn);background:var(--surface-2);border-radius:999px;padding:3px 10px;margin-bottom:8px}
.fl-box{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--surface-2);margin-top:12px}
.fl-box h4{margin:0 0 6px;font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.fl-sim{display:flex;gap:8px;align-items:baseline;justify-content:space-between;font-size:13px;padding:2px 0}
.fl-sim span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fl-step{margin-top:16px}
.fl-step h3{font-family:var(--f-display);font-size:19px;margin:0 0 4px;letter-spacing:-.01em}
.fl-step>.muted{margin:0 0 12px}
.fl-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.fl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px 12px}
.fl-grid label,.fl-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);min-width:0}
.fl-foot{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:18px}
.fl-foot .sp{flex:1}
.fl-lines{display:flex;flex-direction:column;gap:6px}
.fl-lines .ctl{width:100%}
.choice.fl-on{border-color:var(--accent);background:var(--accent-soft)}
.fl-zero{text-align:center;padding:18px 6px}
.fl-zero svg{width:54px;height:54px;stroke:var(--accent);fill:none;stroke-width:1.4}
.fl-zero h2{margin-top:8px}
.fl-wiz{max-width:860px}
.fl-prog{list-style:none;display:flex;gap:4px;padding:0;margin:4px 0 16px;overflow-x:auto;scrollbar-width:thin}
.fl-prog li{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);padding:5px 10px 5px 5px;border-radius:999px;background:var(--surface-2);white-space:nowrap;flex:none}
.fl-prog li span{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--surface);font-weight:600;font-size:11px}
.fl-prog li.done span{background:var(--accent-soft);color:var(--accent)}
.fl-prog li.on{background:var(--accent);color:var(--accent-ink)}
.fl-prog li.on span{background:var(--accent-ink);color:var(--accent)}
@media (max-width:620px){.fl-prog li:not(.on) b{display:none}.fl-prog li:not(.on){padding-right:5px}}
.fl-skip{font-size:12px;color:var(--muted);background:var(--surface-2);border-radius:8px;padding:6px 10px;margin:0 0 10px;display:flex;gap:6px;align-items:center}
.fl-sbody h2{font-family:var(--f-display);font-size:22px;margin:0 0 4px;letter-spacing:-.01em}
.fl-sbody>.muted{margin:0 0 14px}
.fl-nav{display:flex;gap:8px;justify-content:space-between;margin-top:22px;padding-top:14px;border-top:1px solid var(--line)}
.fl-acts{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;align-self:center}
.fl-acts .btn{padding:3px 8px;font-size:12px}
.fl-card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px}
.fl-card.flag{border-color:var(--warn)}
.fl-card h4{margin:0;font-size:15px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fl-card .meta{font-size:12px;color:var(--muted);display:flex;gap:10px;flex-wrap:wrap;margin-top:3px}
.fl-flag{color:var(--warn);font-weight:600;font-size:12px}
.fl-inline{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px}
.fl-inline .ctl{flex:1;min-width:160px}
.fl-ai{font-size:12px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:4px 10px 8px 42px;color:var(--fg)}
.fl-ai b{color:var(--accent)}
.fl-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
.fl-stat{display:flex;gap:10px;align-items:flex-start;padding:6px 0;font-size:14px}
.fl-stat .i{color:var(--accent);margin-top:1px}
.fl-stat.warn .i{color:var(--warn)}
.fl-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:8px 0 14px}
.fl-kpi{background:var(--surface-2);border-radius:12px;padding:10px 12px}
.fl-kpi b{display:block;font-family:var(--f-display);font-size:24px}
.fl-kpi span{font-size:12px;color:var(--muted)}
.fl-sec{border-top:1px solid var(--line);padding:4px 0}
.fl-sec>summary{cursor:pointer;font-weight:600;padding:10px 2px;list-style:none;display:flex;justify-content:space-between;align-items:center}
.fl-sec>summary::-webkit-details-marker{display:none}
.fl-sec>summary::after{content:"+";color:var(--muted);font-weight:400;font-size:18px}
.fl-sec[open]>summary::after{content:"–"}
.fl-sec>.stack{padding:2px 2px 14px}
.fl-ex{font-family:var(--f-mono);font-size:12px;color:var(--muted);margin-top:2px;overflow-wrap:anywhere}
.fl-scroll{overflow-x:auto;max-width:100%;border:1px solid var(--line);border-radius:10px}
.fl-table{border-collapse:collapse;font-size:12px;width:100%}
.fl-table th,.fl-table td{padding:5px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis}
.fl-table th{background:var(--surface-2);font-weight:600}
.fl-table select{min-width:120px}
.fl-warn{background:var(--surface-2);border-left:3px solid var(--warn);border-radius:8px;padding:8px 12px;font-size:13px}
.fl-warn ul{margin:4px 0 0;padding-left:18px}
.fl-err{color:var(--p1);font-size:13px}
.fl-pv{display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto}
.fl-pv label{display:flex;gap:10px;align-items:flex-start;font-size:14px;color:var(--fg);cursor:pointer}
.fl-pv input{width:17px;height:17px;accent-color:var(--accent);margin-top:2px;flex:none}
.fl-pv .qa-preview{margin-top:3px;display:flex;flex-wrap:wrap;gap:4px}
.fl-sw textarea{width:100%;min-height:58px;resize:vertical}
.fl-sw .fl-field{margin-bottom:10px}
.fl-sw .fl-field b{color:var(--fg);font-size:14px;font-weight:500}
.fl-tree{display:flex;flex-direction:column}
.fl-node{display:flex;align-items:center;gap:8px;padding:6px 4px 6px calc(4px + var(--d,0) * 18px);border-bottom:1px solid var(--line);flex-wrap:wrap}
.fl-node .nm{font-weight:500;text-align:left;color:var(--fg)}
.fl-node .nm:hover{text-decoration:underline}
.fl-node .n{font-size:12px;color:var(--muted)}
.fl-node .sp{flex:1}
.fl-node input[type=color]{width:26px;height:22px;border:1px solid var(--line);border-radius:6px;padding:0;background:none;cursor:pointer}
.fl-person{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.fl-person .sp{flex:1}
.fl-note{font-size:13px;color:var(--muted);margin-top:4px;overflow-wrap:anywhere}
.fl-h{font-family:var(--f-display);font-size:17px;margin:22px 0 8px}
.fl-ref textarea{width:100%;min-height:60px}
`);

  /* ---------- 1. CLARIFY / PROCESS INBOX ---------- */
  let CL = null;
  const steps = () => Object.assign({ twoMin: true, projectEarly: true, contexts: true, schedule: true, reference: true }, S.settings.clarifySteps || {});
  /** Start Clarify (process inbox): the queue is Engine.clarifyQueue's inbox and incubated items; o.onDone runs at inbox zero. Opens the dialog at the first item, or at the inbox zero screen. */
  function startClarify(o = {}) {
    const q = Engine.clarifyQueue(liveTasks(), ctx()).map(t => t.id);
    CL = { queue: q, i: 0, step: null, hist: [], title: "", draft: null, done: 0, onDone: o.onDone || null, ai: null, proj: null, extra: [], quick: S.settings.clarifyMode === "quick" };
    if (!q.length) { CL.step = "zero"; renderCl(); return; }
    loadItem(); renderCl(true);
  }
  ACT.process = () => startClarify();
  function curTask() { return CL && S.tasks[CL.queue[CL.i]]; }
  /** Load the current queue item into the Clarify state: its title, a draft of its fields, and the first step (Quick mode's single screen, or Is it actionable?). */
  function loadItem() {
    const t = curTask();
    CL.title = t.title; CL.hist = []; CL.ai = null; CL.extra = []; CL.proj = null;
    CL.step = CL.quick ? "quick" : "actionable";
    CL.draft = { contexts: [...(t.contexts || [])], tags: [...(t.tags || [])], projectId: t.projectId || "", sectionId: t.sectionId || "", areaId: t.areaId || "", energy: t.energy || null, estimate: t.estimate || "",
      due: t.due ? dateOf(t.due) : "", dueTime: t.due && hasTime(t.due) ? t.due.slice(11, 16) : "", start: "", startTime: "", reviewAt: "", assignee: t.assignee || "", note: "", qstatus: "next", newCtx: "", newTag: "" };
  }
  /** Read what is typed in the Clarify dialog (title, draft fields, extra lines, new project name and area) back into the state before it redraws. */
  function harvest() {
    if (!CL) return;
    const ti = $("#flClTitle"); if (ti) CL.title = ti.value;
    $$("#modalWrap [data-fd]").forEach(el => { CL.draft[el.dataset.fd] = el.value; });
    $$("#modalWrap [data-fl-line]").forEach(el => { CL.extra[+el.dataset.flLine] = el.value; });
    const pn = $("#flProjName"), pa = $("#flProjNext"); if (pn) CL.proj = { name: pn.value, next: pa ? pa.value : "" };
  }
  function goStep(s) { CL.hist.push(CL.step); CL.step = s; renderCl(); }
  /** Up to three other tasks whose titles share words with title (at least half of the shorter title's words, or two words), best match first: Clarify's possible duplicates. */
  function similarTasks(title, selfId) {
    const w = new Set(words(title)); if (!w.size) return [];
    return Object.values(S.tasks).filter(t => t.id !== selfId && !t.deletedAt && t.title).map(t => {
      const o = new Set(words(t.title)); let shared = 0; w.forEach(x => { if (o.has(x)) shared++; });
      return { t, shared, score: o.size ? shared / Math.min(w.size, o.size) : 0 };
    }).filter(x => x.shared >= 1 && (x.score >= 0.5 || x.shared >= 2)).sort((a, c) => c.score - a.score || c.shared - a.shared || (c.t.updatedAt || 0) - (a.t.updatedAt || 0)).slice(0, 3).map(x => x.t);
  }
  /** Project options for a select: none, then the active projects (and sel, whatever its status) by name. */
  const projOptions = (sel, label = "No project") => `<option value="">${label}</option>` + activeProjects().filter(p => p.status === "active" || p.id === sel).sort((a, c) => a.name.localeCompare(c.name)).map(p => `<option value="${esc(p.id)}" ${p.id === sel ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  /** Area options for a select: none, then the visible areas. */
  const areaOptions = sel => `<option value="">No area</option>` + visibleAreas().map(a => `<option value="${esc(a.id)}" ${a.id === sel ? "selected" : ""}>${esc(a.name)}</option>`).join("");
  /** A Section select for project pid's sections in the Clarify draft, or "" when it has none. */
  function sectionSelect(pid, sel) {
    const p = S.projects[pid]; if (!p || !(p.sections || []).length) return "";
    return `<label>Section<select class="ctl" data-fd="sectionId"><option value="">No section</option>${p.sections.map(s => `<option value="${esc(s.id)}" ${s.id === sel ? "selected" : ""}>${esc(s.title || s.name || "Section")}</option>`).join("")}</select></label>`;
  }
  /** The Clarify draft's context and tag chips (known contexts, the 14 most used tags, the draft's own) to toggle, with boxes to add new ones. */
  function ctxChips() {
    const d = CL.draft;
    const known = uniq([...(S.settings.contexts || []), ...allContexts(), ...d.contexts]);
    const tags = uniq([...allTags().slice(0, 14), ...d.tags]);
    return `<div class="fl-field">Contexts<div class="fl-chips">${known.map(c => `<button type="button" class="chip btnchip ${d.contexts.includes(c) ? "on" : ""}" data-act="fl" data-do="cl-ctx" data-v="${esc(c)}">@${esc(c)}</button>`).join("")}<input class="ctl" data-fd="newCtx" placeholder="${esc(I7s("+ context"))}" aria-label="New context" style="width:110px;flex:none;padding:2px 8px;border-radius:999px" value="${esc(d.newCtx || "")}"></div></div>
      <div class="fl-field" style="margin-top:8px">Tags<div class="fl-chips">${tags.map(c => `<button type="button" class="chip btnchip ${d.tags.includes(c) ? "on" : ""}" data-act="fl" data-do="cl-tag" data-v="${esc(c)}">#${esc(c)}</button>`).join("")}<input class="ctl" data-fd="newTag" placeholder="${esc(I7s("+ tag"))}" aria-label="New tag" style="width:100px;flex:none;padding:2px 8px;border-radius:999px" value="${esc(d.newTag || "")}"></div></div>`;
  }
  /** The Clarify draft's energy choice (low / medium / high) as a segmented control. */
  const energySeg = () => `<div class="fl-field">${esc(I7s("Energy"))}<span class="seg">${["low", "medium", "high"].map(e => `<button type="button" class="${CL.draft.energy === e ? "on" : ""}" data-act="fl" data-do="cl-energy" data-v="${e}">${esc(e === "low" ? I7("enLow", "Low") : e === "high" ? I7("enHigh", "High") : I7("enMed", "Medium"))}</button>`).join("")}</span></div>`;
  /** The Clarify draft's time estimate select. */
  const estSelect = () => `<label>${esc(I7s("Time estimate"))}<select class="ctl" data-fd="estimate"><option value="">None</option>${ESTIMATES.map(m => `<option value="${m}" ${String(CL.draft.estimate) === String(m) ? "selected" : ""}>${fmtEst(m)}</option>`).join("")}</select></label>`;
  /** A date field of the Clarify draft (key k), with a time field when timeK is given. */
  const dateField = (k, label, timeK) => `<label>${I7h(label)}<span class="hstack"><input type="date" class="ctl" data-fd="${k}" value="${esc(CL.draft[k] || "")}">${timeK ? `<input type="time" class="ctl" data-fd="${timeK}" value="${esc(CL.draft[timeK] || "")}" aria-label="${esc(I7("fieldTime", "{label} time", { label: I7s(label) }))}" style="flex:0 1 110px;min-width:96px">` : ""}</span></label>`;
  /** A big Clarify choice button (title, optional sub-line) with data-do and an optional data-v. */
  const choice = (doName, title, sub, v) => `<button type="button" class="choice" data-act="fl" data-do="${doName}"${v ? ` data-v="${esc(v)}"` : ""}><b>${I7h(title)}</b>${sub ? `<span>${I7h(sub)}</span>` : ""}</button>`;

  /** The body of the current Clarify step (Is it actionable?, What is it?, incubate, reference, start later, more than one step …), following Settings → Clarify steps. */
  function stepHTML(t) {
    const st = steps(); const d = CL.draft;
    switch (CL.step) {
      case "actionable": return `<h3>${esc(I7s("Is it actionable?"))}</h3><p class="muted">${esc(I7s("Decide whether this needs any action from you."))}</p><div class="choice-grid">
        ${choice("cl-go", "Yes, it's actionable", "Decide the next physical step", "yes")}
        ${st.schedule ? choice("cl-go", "Yes, but not yet", "Start later: a next action with a start date", "later") : ""}
        ${choice("cl-go", "No", "Trash, someday, reference or incubate", "no")}</div>`;
      case "no": return `<h3>${esc(I7s("What is it?"))}</h3><p class="muted">${esc(I7s("No action needed now. Choose where it goes."))}</p><div class="choice-grid">
        ${choice("cl-trash", "Trash", "Delete it; you can restore from Trash")}
        ${choice("cl-someday", "Someday / Maybe", "Park it with no date")}
        ${st.reference ? choice("cl-go", "Reference", "Keep it as information", "reference") : ""}
        ${choice("cl-go", "Incubate", "Someday until a review date, then back to clarify", "incubate")}</div>`;
      case "incubate": return `<h3>${esc(I7s("Incubate until when?"))}</h3><p class="muted">${esc(I7s("It stays in Someday / Maybe and comes back to this pass marked “Back to clarify” on that day."))}</p>
        <div class="fl-grid">${dateField("reviewAt", "Review date")}</div>
        <div class="fl-foot">${[[7, "In a week"], [30, I7s("In a month")], [90, I7s("In 3 months")]].map(([n, l]) => b("cl-incq", l, { cls: "sm", v: n })).join("")}<span class="sp"></span>${b("cl-incubate", "Incubate", { cls: "primary", icon: "someday" })}</div>`;
      case "reference": return `<h3>${esc(I7s("File as reference"))}</h3><p class="muted">${esc(I7s("Pick where the note belongs. Choosing a project files it there, so the area isn't needed."))}</p>
        <div class="fl-grid"><label>Project<select class="ctl" data-act-change="fl-change" data-do="cl-refresh" data-fd="projectId">${projOptions(d.projectId)}</select></label>${d.projectId ? "" : `<label>Area<select class="ctl" data-fd="areaId">${areaOptions(d.areaId)}</select></label>`}</div>
        <div class="fl-foot"><span class="sp"></span>${b("cl-reference", "Save as reference", { cls: "primary", icon: "ref" })}</div>`;
      case "later": return `<h3>${esc(I7s("Start later"))}</h3><p class="muted">${esc(I7s("It becomes a next action that stays hidden until its start date."))}</p>
        <div class="fl-grid">${dateField("start", "Start date", "startTime")}</div>
        <div class="fl-foot">${[[1, "Tomorrow"], [7, "Next week"], [30, "Next month"]].map(([n, l]) => b("cl-laterq", l, { cls: "sm", v: n })).join("")}<span class="sp"></span>${b("cl-later", "Save as next action", { cls: "primary", icon: "next" })}</div>`;
      case "multi": return `<h3>${esc(I7s("More than one step?"))}</h3><p class="muted">${esc(I7s("If finishing it takes several actions, make it a project."))}</p><div class="choice-grid">
        ${choice("cl-go", "Yes, make it a project", "Name it and choose its next action", "project")}
        ${choice("cl-go", I7s("No, it's a single action"), "", "single")}</div>`;
      case "project": {
        const pr = CL.proj || { name: t.title, next: "" };
        return `<h3>${esc(I7s("Make it a project"))}</h3><p class="muted">${esc(I7s("Your capture becomes the project's first next action. Further actions go to the Inbox with the project attached, so each gets its own clarify pass."))}</p>
        <div class="stack"><label>${esc(I7s("Project name"))}<input class="ctl" id="flProjName" value="${esc(pr.name)}"></label>
        <label>${esc(I7s("Next action"))}<input class="ctl" id="flProjNext" value="${esc(pr.next)}" placeholder="${esc(I7s("e.g. Call the dealer to book an appointment"))}"></label>
        <div class="fl-lines">${CL.extra.map((x, i) => `<input class="ctl" data-fl-line="${i}" value="${esc(x)}" placeholder="${esc(I7s("Another action"))}" aria-label="Another action">`).join("")}</div>
        <div>${b("cl-addline", "+ Add another action", { cls: "sm" })}</div>
        <label>Area<select class="ctl" data-fd="areaId">${areaOptions(d.areaId)}</select></label></div>
        <div class="fl-foot"><span class="sp"></span>${b("cl-project", "Create project &amp; add next action", { cls: "primary", icon: "folder" })}</div>`;
      }
      case "twomin": return `<h3>${esc(I7s("Will it take less than 2 minutes?"))}</h3><p class="muted">${esc(I7s("If so, do it now and mark it done."))}</p><div class="choice-grid">
        ${choice("cl-donow", "Yes, I did it", "Mark it done now")}
        ${choice("cl-go", I7s("No, it takes longer"), "", "who")}</div>`;
      case "who": return `<h3>${esc(I7s("Who should do it?"))}</h3><p class="muted">${esc(I7s("Keep it, or hand it to someone and track it in Waiting For."))}</p><div class="choice-grid">
        ${choice("cl-go", "I'll do it", "Add contexts and file it under Next Actions", "me")}
        ${choice("cl-go", "Delegate it", "Pick a person and a follow-up date", "delegate")}</div>`;
      case "me": return `<h3>${esc(I7s("Organize the next action"))}</h3><p class="muted">${esc(I7s("Everything here is optional."))}</p>
        ${st.contexts ? ctxChips() : ""}
        <div class="fl-grid" style="margin-top:12px"><label>Project<select class="ctl" data-act-change="fl-change" data-do="cl-refresh" data-fd="projectId">${projOptions(d.projectId)}</select></label>${sectionSelect(d.projectId, d.sectionId)}
        ${estSelect()}${st.schedule ? dateField("due", "Due", "dueTime") : ""}</div>
        <div style="margin-top:10px">${energySeg()}</div>
        <div class="fl-foot"><span class="sp"></span>${b("cl-me", "Add to Next Actions", { cls: "primary", icon: "next" })}</div>`;
      case "delegate": {
        const people = S.settings.people || [];
        return `<h3>Delegate it</h3><p class="muted">${esc(I7s("It moves to Waiting For. Pick someone or type a new name."))}</p>
        <div class="fl-chips" style="margin-bottom:10px">${people.map(p => `<button type="button" class="chip btnchip ${d.assignee.toLowerCase() === p.name.toLowerCase() ? "on" : ""}" data-act="fl" data-do="cl-person" data-v="${esc(p.name)}">${ic("person")}${esc(p.name)}</button>`).join("")}</div>
        <div class="fl-grid"><label>Person<input class="ctl" data-fd="assignee" list="flPeople" value="${esc(d.assignee)}" placeholder="Name"><datalist id="flPeople">${people.map(p => `<option value="${esc(p.name)}">`).join("")}</datalist></label>
        ${dateField("reviewAt", I7s("Follow up on"))}</div>
        <label class="fl-field" style="margin-top:10px">${esc(I7s("Waiting note"))}<input class="ctl" data-fd="note" value="${esc(d.note)}" placeholder="${esc(I7s("What are you waiting for?"))}"></label>
        <div class="fl-foot"><span class="sp"></span>${b("cl-delegate", "Move to Waiting For", { cls: "primary", icon: "wait" })}</div>`;
      }
      case "quick": return quickHTML();
    }
    return "";
  }
  /** Clarify's Quick mode: one screen with the destination (status), the fields that help for it (follow-up or review date …), Trash and Save & next. */
  function quickHTML() {
    const st = steps(); const d = CL.draft; const s = d.qstatus;
    const opts = [["next", "Next action"], ["waiting", "Waiting for"], ["someday", "Someday"], ...(st.reference ? [["reference", "Reference"]] : []), ...(st.twoMin ? [["done", I7s("Done (2 min)")]] : [])];
    return `<h3>${esc(I7s("Process"))}</h3><p class="muted">${esc(I7s("Pick a destination and fill in what helps."))}</p>
      <div class="fl-field">${esc(I7s("Destination"))}<span class="seg" style="flex-wrap:wrap;width:auto">${opts.map(([k, l]) => `<button type="button" class="${s === k ? "on" : ""}" data-act="fl" data-do="cl-qstatus" data-v="${k}">${I7h(l)}</button>`).join("")}</span></div>
      ${st.contexts && s !== "reference" ? `<div style="margin-top:10px">${ctxChips()}</div>` : ""}
      <div class="fl-grid" style="margin-top:12px"><label>Project<select class="ctl" data-act-change="fl-change" data-do="cl-refresh" data-fd="projectId">${projOptions(d.projectId)}</select></label>${sectionSelect(d.projectId, d.sectionId)}${d.projectId ? "" : `<label>Area<select class="ctl" data-fd="areaId">${areaOptions(d.areaId)}</select></label>`}
      ${s === "next" || s === "waiting" ? estSelect() : ""}
      ${st.schedule && s === "next" ? dateField("start", "Start", "startTime") + dateField("due", "Due", "dueTime") : ""}
      ${s === "waiting" ? `<label>Person<input class="ctl" data-fd="assignee" list="flPeople" value="${esc(d.assignee)}" placeholder="Name"><datalist id="flPeople">${(S.settings.people || []).map(p => `<option value="${esc(p.name)}">`).join("")}</datalist></label>` : ""}
      ${s === "waiting" || s === "someday" ? dateField("reviewAt", s === "waiting" ? I7s("Follow up on") : I7s("Review date (incubate)")) : ""}</div>
      ${s === "next" ? `<div style="margin-top:10px">${energySeg()}</div>` : ""}
      <div class="fl-foot">${b("cl-trash", "Trash", { cls: "danger", icon: "trash" })}<span class="sp"></span>${b("cl-quick", "Save &amp; next", { cls: "primary", icon: "check" })}</div>`;
  }
  /** The whole Clarify dialog: the inbox zero screen (with Run a mind sweep), or the item (editable title, links, similar tasks, AI suggestion) with its step and Back / Skip for now. */
  function clHTML() {
    if (CL.step === "zero") {
      return `<div class="fl-zero">${ic("inbox", "i")}<h2>${esc(I7("inboxZero", "Inbox zero"))}</h2><p class="sub">${CL.done ? esc(I7("youClarified", "You clarified {items}.", { items: plural(CL.done, "item") })) + " " : ""}${esc(I7s("Everything is out of your head and in the right place."))}</p>
        <div class="row-btns" style="justify-content:center">${b("sweep-open", "Run a mind sweep", { icon: "sweep" })}<button type="button" class="btn primary" data-act="fl" data-do="cl-close">Done</button></div></div>`;
    }
    const t = curTask(); const back = t.status === "someday";
    const sim = similarTasks(CL.title, t.id);
    return `<div class="fl-top"><span>${esc(I7("itemOf", "Item {n} of {total}", { n: CL.i + 1, total: CL.queue.length }))}</span>${CL.quick ? `<span>${esc(I7s("Quick mode"))}</span>` : ""}<button type="button" class="icon-btn fl-x" data-act="fl" data-do="cl-close" aria-label="Close">${ic("x")}</button></div>
      ${back ? `<div class="fl-back">${ic("review")}${esc(I7s("Back to clarify"))}${t.reviewAt ? ` · ${esc(I7("incubatedUntil", "incubated until {date}", { date: fmtDate(dateOf(t.reviewAt)) }))}` : ""}</div>` : ""}
      <label class="fl-field">${esc(I7s("Refine the task"))}<input id="flClTitle" class="ctl fl-title" data-qa-suggest value="${esc(CL.title)}" autocomplete="off" aria-label="${esc(I7s("Task title"))}"></label>
      <div class="fl-hint">${esc(I7s("Quick-add syntax works here. Contexts and tags you type are added to the ones already picked."))}</div>
      ${t.notes ? `<div class="fl-box"><h4>Notes</h4><div style="white-space:pre-wrap;font-size:13px;max-height:90px;overflow:auto">${esc(t.notes)}</div></div>` : ""}
      <div class="fl-box fl-links"><h4>${esc(I7s("Links"))}</h4><div class="fl-linklist">${(t.links || []).map(l => `<div><a ${safeUrl(l.url) ? `href="${esc(safeUrl(l.url))}"` : ""} target="_blank" rel="noopener noreferrer">${esc(l.title || l.url)}</a></div>`).join("")}</div><div class="fl-inline" style="margin-top:6px"><input class="ctl sm" id="flClLink" type="url" placeholder="${esc(I7s("Add a link (https://…)"))}" aria-label="${esc(I7s("Add a link"))}" style="flex:1;min-width:0"><button type="button" class="btn sm" data-act="cl-add-link" data-id="${esc(t.id)}">${ic("link")}Add link</button></div></div>
      ${sim.length ? `<div class="fl-box"><h4>${esc(I7s("Similar tasks"))}</h4>${sim.map(x => `<div class="fl-sim"><span>${esc(x.title)}</span><span class="chip">${esc(x.deletedAt ? "Trash" : STATUS[x.status] || x.status)}</span></div>`).join("")}</div>` : ""}
      ${CAP.sample ? (CL.ai ? `<div class="fl-box"><h4>${esc(I7s("AI suggestion"))}</h4><div style="font-size:14px">${esc(CL.ai.nextAction)}</div><div class="fl-chips" style="margin-top:6px">${CL.ai.contexts.map(c => `<span class="chip">@${esc(c)}</span>`).join("")}${CL.ai.tags.map(c => `<span class="chip">#${esc(c)}</span>`).join("")}</div><div class="fl-foot" style="margin-top:8px">${b("cl-ai-apply", "Apply suggestion", { cls: "sm primary" })}${b("cl-ai-dismiss", "Dismiss", { cls: "sm" })}</div></div>` : `<div style="margin-top:8px">${b("cl-ai", "Clarify with AI", { cls: "sm", icon: "spark" })}</div>`) : ""}
      <div class="fl-step">${stepHTML(t)}</div>
      <div class="fl-foot">${CL.hist.length ? b("cl-back", "Back", { cls: "sm" }) : ""}<span class="sp"></span>${b("cl-skip", "Skip for now", { cls: "sm" })}</div>`;
  }
  /** Draw the Clarify dialog (keeping the scroll unless the title gets the focus, with the caret at its end). */
  function renderCl(focusTitle) {
    mShow("clarify", clHTML(), { keepScroll: !focusTitle });
    if (focusTitle) { const ti = $("#flClTitle"); if (ti) { ti.focus(); const n = ti.value.length; try { ti.setSelectionRange(n, n); } catch (e) {} } }
  }
  /** Keep an unknown "+Project"-style token in the title (clarify never creates projects). */
  function keepToken(raw, title, name) {
    const variants = [name, name.replace(/\s+/g, "_"), name.replace(/\s+/g, "-")];
    const lower = raw.toLowerCase();
    for (const v of variants) {
      const i = lower.indexOf(v.toLowerCase()); if (i < 0) continue;
      let s = i, e = i + v.length;
      if (s > 0 && /["']/.test(raw[s - 1])) { s--; if (/["']/.test(raw[e] || "")) e++; }
      if (s > 0 && /[+#*]/.test(raw[s - 1])) s--;
      const tok = raw.slice(s, e);
      return title.includes(tok) ? title : (title + " " + tok).trim();
    }
    return (title + " " + name).trim();
  }
  /** Fields from the (editable) title: contexts/tags ADD, status ignored, unknown project stays in the title. */
  function titlePatch(t, rawTitle) {
    const d = CL.draft;
    const raw = (rawTitle != null ? rawTitle : CL.title).trim() || t.title;
    const p = parseQuick(raw);
    let title = (p.title || "").trim();
    if (p.newProjectName) title = keepToken(raw, title, p.newProjectName);
    if (!title) title = raw;
    const extraCtx = (d.newCtx || "").split(/[\s,]+/).map(x => x.replace(/^@/, "")).filter(Boolean);
    const extraTag = (d.newTag || "").split(/[\s,]+/).map(x => x.replace(/^#/, "")).filter(Boolean);
    const patch = { title, incubated: false };
    patch.contexts = uniq([...d.contexts, ...extraCtx.map(ensureContext), ...(p.contexts || []).map(ensureContext)]);
    patch.tags = uniq([...d.tags, ...extraTag.map(ensureTag), ...(p.tags || []).map(ensureTag)]);
    ["projectId", "areaId", "priority", "energy", "estimate", "start", "due", "reviewAt", "recurrence"].forEach(k => { if (p[k] !== undefined && p[k] !== null && p[k] !== "") patch[k] = p[k]; });
    if (patch.recurrence && !patch.recurrence.ends) patch.recurrence.ends = { type: "never" };
    if (p.assignee) patch.assignee = ensurePerson(p.assignee);
    if (p.notes) patch.notes = t.notes ? t.notes + "\n\n" + p.notes : p.notes;
    if (p.links && p.links.length) patch.links = [...(t.links || []), ...p.links];
    if (p.reminders && p.reminders.length) patch.reminders = [...(t.reminders || []), ...p.reminders.map(r => Object.assign({ id: newId() }, r))];
    if (p.focused) patch.focused = true;
    if (p.starred) patch.starred = true;
    return patch;
  }
  const withTime = (dt, tm) => dt ? (tm ? `${dt}T${tm}` : dt) : null;
  /** Apply a patch to the current Clarify item, run after(t), count it and go to the next item. */
  function applyAndNext(patch, after) {
    const t = curTask(); if (!t) return;
    updateTask(t.id, patch);
    if (after) after(t);
    CL.done++; nextItem();
  }
  /** Move Clarify to the next queue item that is still in the inbox (or incubated); past the end, the inbox zero screen and onDone. */
  function nextItem() {
    CL.i++;
    while (CL.i < CL.queue.length) {
      const t = curTask();
      if (t && !t.deletedAt && (t.status === "inbox" || (t.status === "someday" && t.incubated))) break;
      CL.i++;
    }
    if (CL.i >= CL.queue.length) { CL.step = "zero"; renderCl(); if (CL.onDone) CL.onDone(); return; }
    loadItem(); renderCl(true);
  }
  DO["cl-close"] = () => { const cb = CL && CL.onDone; CL = null; closeModal(); if (cb) cb(); scheduleRender(); };
  DO["cl-skip"] = () => { harvest(); nextItem(); };
  DO["cl-back"] = () => { harvest(); if (CL.hist.length) { CL.step = CL.hist.pop(); renderCl(); } };
  DO["cl-go"] = (el) => {
    harvest(); const v = el.dataset.v; const st = steps();
    if (v === "yes") goStep(st.projectEarly ? "multi" : st.twoMin ? "twomin" : "who");
    else if (v === "single") goStep(st.twoMin ? "twomin" : "who");
    else if (v === "project") { CL.proj = CL.proj || { name: titlePatch(curTask()).title, next: "" }; goStep("project"); }
    else if (v === "later") { if (!CL.draft.start) CL.draft.start = addDays(today(), 1); goStep("later"); }
    else if (v === "incubate") { if (!CL.draft.reviewAt) CL.draft.reviewAt = addDays(today(), 7); goStep("incubate"); }
    else goStep(v);
  };
  DO["cl-refresh"] = () => { harvest(); if (CL.draft.projectId && S.projects[CL.draft.projectId] && !(S.projects[CL.draft.projectId].sections || []).some(s => s.id === CL.draft.sectionId)) CL.draft.sectionId = ""; renderCl(); };
  DO["cl-ctx"] = (el) => { harvest(); const v = el.dataset.v; const c = CL.draft.contexts; CL.draft.contexts = c.includes(v) ? c.filter(x => x !== v) : [...c, v]; renderCl(); };
  DO["cl-tag"] = (el) => { harvest(); const v = el.dataset.v; const c = CL.draft.tags; CL.draft.tags = c.includes(v) ? c.filter(x => x !== v) : [...c, v]; renderCl(); };
  DO["cl-energy"] = (el) => { harvest(); CL.draft.energy = CL.draft.energy === el.dataset.v ? null : el.dataset.v; renderCl(); };
  DO["cl-person"] = (el) => { harvest(); CL.draft.assignee = el.dataset.v; renderCl(); };
  DO["cl-qstatus"] = (el) => { harvest(); CL.draft.qstatus = el.dataset.v; renderCl(); };
  DO["cl-addline"] = () => { harvest(); CL.extra.push(""); renderCl(); const l = $$("#modalWrap [data-fl-line]").pop(); if (l) l.focus(); };
  DO["cl-incq"] = (el) => { harvest(); CL.draft.reviewAt = addDays(today(), +el.dataset.v); renderCl(); };
  DO["cl-laterq"] = (el) => { harvest(); CL.draft.start = addDays(today(), +el.dataset.v); renderCl(); };
  DO["cl-trash"] = () => { harvest(); const t = curTask(); if (!t) return; if (CL.title.trim() && CL.title.trim() !== t.title) updateTask(t.id, { title: titlePatch(t).title }); trashTask(t.id); CL.done++; nextItem(); };
  DO["cl-someday"] = () => { harvest(); const p = titlePatch(curTask()); applyAndNext(Object.assign(p, { status: "someday", reviewAt: null, incubated: false })); };
  DO["cl-incubate"] = () => {
    harvest(); const d = CL.draft.reviewAt;
    if (!d) { toast("Pick the date it should come back."); return; }
    applyAndNext(Object.assign(titlePatch(curTask()), { status: "someday", reviewAt: d, incubated: true }));
  };
  DO["cl-reference"] = () => {
    harvest(); const d = CL.draft; const p = titlePatch(curTask());
    p.status = "reference"; p.projectId = d.projectId || p.projectId || null; p.areaId = p.projectId ? null : (d.areaId || p.areaId || null);
    p.sectionId = null; p.focused = false; applyAndNext(p);
  };
  DO["cl-later"] = () => {
    harvest(); const d = CL.draft;
    if (!d.start) { toast("Pick a start date."); return; }
    applyAndNext(Object.assign(titlePatch(curTask()), { status: "next", start: withTime(d.start, d.startTime) }));
  };
  DO["cl-donow"] = () => {
    harvest(); const t = curTask();
    updateTask(t.id, Object.assign(titlePatch(t), { status: "next" }));
    completeTask(t.id); S.sessionDone = (S.sessionDone || []).concat(t.id);
    CL.done++; nextItem();
  };
  DO["cl-me"] = () => {
    harvest(); const d = CL.draft; const t = curTask(); const p = titlePatch(t);
    p.status = "next";
    if (d.projectId) { p.projectId = d.projectId; p.sectionId = d.sectionId || null; }
    if (p.projectId) p.areaId = null;
    if (d.energy) p.energy = d.energy;
    if (d.estimate) p.estimate = +d.estimate;
    if (d.due) p.due = withTime(d.due, d.dueTime);
    const sec = p.sectionId; const pid = p.projectId;
    applyAndNext(p, tt => { if (pid && sec && tt.projectId === pid && tt.sectionId !== sec) updateTask(tt.id, { sectionId: sec }); });
  };
  DO["cl-delegate"] = () => {
    harvest(); const d = CL.draft; const t = curTask();
    const who = (d.assignee || "").trim();
    if (!who) { toast("Add who you're waiting on."); return; }
    const p = titlePatch(t);
    p.status = "waiting"; p.assignee = ensurePerson(who); p.focused = false;
    if (d.reviewAt) p.reviewAt = d.reviewAt;
    if (d.note.trim()) p.notes = ((p.notes != null ? p.notes : t.notes) ? (p.notes != null ? p.notes : t.notes) + "\n\n" : "") + "Waiting for: " + d.note.trim();
    applyAndNext(p);
  };
  DO["cl-project"] = () => {
    harvest(); const t = curTask(); const d = CL.draft;
    const name = ((CL.proj && CL.proj.name) || "").trim();
    if (!name) { toast("Give the project a name."); return; }
    const nextText = ((CL.proj && CL.proj.next) || "").trim();
    const pr = createProject({ name, areaId: d.areaId || null });
    const p = titlePatch(t);
    if (nextText) {
      const pn = parseQuick(nextText);
      p.title = pn.newProjectName ? keepToken(nextText, (pn.title || "").trim(), pn.newProjectName) : ((pn.title || "").trim() || nextText);
      p.contexts = uniq([...p.contexts, ...(pn.contexts || []).map(ensureContext)]);
      p.tags = uniq([...p.tags, ...(pn.tags || []).map(ensureTag)]);
      ["due", "start", "energy", "estimate", "priority"].forEach(k => { if (pn[k] != null && pn[k] !== "") p[k] = pn[k]; });
    }
    Object.assign(p, { status: "next", projectId: pr.id, sectionId: null, areaId: null });
    const extras = CL.extra.map(x => x.trim()).filter(Boolean);
    applyAndNext(p, () => {
      extras.forEach(line => {
        const pl = parseQuick(line); delete pl.newProjectName;
        const f = fieldsFromParsed(Object.assign({}, pl, { status: undefined, projectId: undefined }), {});
        if (!f.title) f.title = line;
        const nt = createTask(Object.assign(f, { status: "inbox", projectId: pr.id, sectionId: null }));
        CL.queue.push(nt.id);
      });
      toast(`Created project “${pr.name}”${extras.length ? ` and sent ${plural(extras.length, "action")} to the Inbox` : ""}`);
    });
  };
  DO["cl-quick"] = () => {
    harvest(); const d = CL.draft; const t = curTask(); const p = titlePatch(t); const s = d.qstatus;
    if (d.projectId) { p.projectId = d.projectId; p.sectionId = d.sectionId || null; }
    if (p.projectId) p.areaId = null; else if (d.areaId) p.areaId = d.areaId;
    if (s === "done") { updateTask(t.id, Object.assign(p, { status: "next" })); completeTask(t.id); S.sessionDone = (S.sessionDone || []).concat(t.id); CL.done++; nextItem(); return; }
    p.status = s;
    if (s === "next") { if (d.energy) p.energy = d.energy; if (d.estimate) p.estimate = +d.estimate; if (d.start) p.start = withTime(d.start, d.startTime); if (d.due) p.due = withTime(d.due, d.dueTime); }
    if (s === "waiting") { if (!d.assignee.trim()) { toast("Add who you're waiting on."); return; } p.assignee = ensurePerson(d.assignee); if (d.reviewAt) p.reviewAt = d.reviewAt; if (d.estimate) p.estimate = +d.estimate; }
    if (s === "someday") { p.reviewAt = d.reviewAt || null; p.incubated = !!d.reviewAt; }
    if (s === "reference") p.focused = false;
    applyAndNext(p);
  };
  DO["cl-ai"] = async (el) => {
    harvest(); const t = curTask(); if (!CAP.sample || !t) return;
    el.disabled = true; el.innerHTML = `${ic("spark")}Thinking…`;
    try {
      const r = await CAP.sample.json(`You help someone clarify an inbox item with Getting Things Done. Rewrite it as one concrete, visible next physical action that starts with a verb (under 90 characters), and suggest up to 3 contexts and up to 3 tags. Prefer these existing contexts when they fit: ${(S.settings.contexts || []).join(", ")}. Reply with only JSON: {"nextAction": string, "contexts": string[], "tags": string[]} (no @ or # signs).\n\nItem: ${CL.title}${t.notes ? "\nNotes: " + t.notes.slice(0, 1200) : ""}`, { modelTier: "quick" });
      if (!r || typeof r.nextAction !== "string" || !r.nextAction.trim()) throw { code: "empty" };
      const clean = (a, sym) => (Array.isArray(a) ? a : []).filter(x => typeof x === "string").map(x => x.trim().replace(sym, "").toLowerCase().replace(/\s+/g, "-")).filter(Boolean).slice(0, 3);
      if (!CL) return;
      CL.ai = { nextAction: r.nextAction.trim().slice(0, 200), contexts: clean(r.contexts, /^@/), tags: clean(r.tags, /^#/) };
      renderCl();
    } catch (e) { aiErr(e); if (el.isConnected) { el.disabled = false; el.innerHTML = `${ic("spark")}Clarify with AI`; } }
  };
  DO["cl-ai-apply"] = () => { harvest(); const a = CL.ai; if (!a) return; CL.title = a.nextAction; CL.draft.contexts = uniq([...CL.draft.contexts, ...a.contexts]); CL.draft.tags = uniq([...CL.draft.tags, ...a.tags]); CL.ai = null; renderCl(true); };
  DO["cl-ai-dismiss"] = () => { harvest(); CL.ai = null; renderCl(); };

  /* ---------- 2. NEXT ACTION PROMPT (after a project's / section's last next action) ---------- */
  function nextActionPrompt(project, sectionId, now) {
    for (let i = NEXT_ACTION_SKIP.length - 1; i >= 0; i--) if (NEXT_ACTION_SKIP[i](project)) return;
    const p = project && (S.projects[project.id] || project); if (!p) return;
    const how = S.settings.nextActionPrompt; if (how === "off") return; // C12: unset = this dialog
    if (how === "toast" && !now) { toastActions(L("cho.napT", { name: p.name }), [{ label: I7s("Add next action"), fn: () => nextActionPrompt(p, sectionId, 1) }]); return; }
    const sec = sectionId && (p.sections || []).find(s => s.id === sectionId);
    mShow("nap", `<h2>What's the next action for ${esc(p.name)}?</h2>
      <p class="sub">${sec ? `The section “${esc(sec.title || sec.name || "")}” has no next action left.` : "This project has no next action left."} Quick-add syntax works.</p>
      <form data-form="fl" data-do="nap-add" data-id="${esc(p.id)}" data-sid="${esc(sectionId || "")}" autocomplete="off"><input class="ctl" id="flNap" name="text" placeholder="e.g. Call the supplier about delivery @phone" aria-label="Next action"></form>
      <div class="row-btns">${b("nap-complete", "Complete project", { id: p.id, icon: "done" })}<button type="button" class="btn" data-act="close-modal">Not now</button>${b("nap-edit", "Save &amp; edit", { id: p.id })}${b("nap-add-btn", "Add next action", { cls: "primary", id: p.id, icon: "plus" })}</div>`);
    const i = $("#flNap"); if (i) i.focus();
  }
  window.nextActionPrompt = nextActionPrompt;
  /** Create the next action typed in the next-action prompt (first line, quick-add syntax, in its project and section). → the task, or null with a toast when nothing is typed. */
  function napCreate(silent) {
    const f = $("#modalWrap form[data-do='nap-add']"); if (!f) return null;
    const text = f.querySelector("input").value.trim();
    if (!text) { toast("Type the next action first."); return null; }
    const t = quickAdd(text.split(/\r?\n/)[0], { status: "next", projectId: f.dataset.id, sectionId: f.dataset.sid || null }, { silent });
    if (t && f.dataset.sid && t.sectionId !== f.dataset.sid && t.projectId === f.dataset.id) updateTask(t.id, { sectionId: f.dataset.sid });
    return t;
  }
  DO["nap-add"] = () => { if (napCreate(false)) closeModal(); };
  DO["nap-add-btn"] = DO["nap-add"];
  DO["nap-edit"] = () => { const t = napCreate(true); if (t) { closeModal(); openDrawer(t.id); } };
  DO["nap-complete"] = (el) => { closeModal(); completeProject(el.dataset.id); };

  /* ---------- 3 + 4. WEEKLY AND DAILY REVIEW (route wizards) ---------- */
  ROUTES.push(route => route === "review" ? { kind: "review", get title() { return L("nav.weeklyReview"); }, noQuickAdd: true, get sub() { const l = S.settings.lastReview; return l ? I7("lastFinished", "Last finished {when}.", { when: fmtDate(l).toLowerCase() === "today" ? I7("todayLc", "today") : fmtDate(l) }) : I7("rvMotto", "Get clear, get current, get creative."); } }
    : route === "daily" ? { kind: "daily", get title() { return L("nav.dailyReview"); }, noQuickAdd: true, get sub() { return I7("dailySub", "A few minutes to get current for today."); } }
    : route === "review-home" ? { kind: "review-home", title: L("review.title"), sub: L("review.sub"), noQuickAdd: true } : null);
  const c0 = () => ctx();
  const T0 = () => today();
  const stale = () => Engine.staleItems(liveTasks(), S.projects, c0(), S.settings.staleDays || 14);
  const waitingAll = () => liveTasks().filter(t => t.status === "waiting");
  const waitingDue = () => waitingAll().filter(t => Engine.followUpDue(t, c0()));
  const activeOnly = () => activeProjects().filter(p => p.status === "active");
  const somedayAll = () => liveTasks().filter(t => t.status === "someday");
  const somedayReady = () => somedayAll().filter(t => !Engine.notDueYet(t, c0()));
  /** The weekly review's calendar step: open tasks with a due or start date in the past 14 days and in the next 14 days, by first date. */
  function calLists() {
    const T = T0(), past = addDays(T, -14), fut = addDays(T, 14);
    const ts = liveTasks().filter(t => t.status !== "reference");
    const keyIn = (t, lo, hi) => [t.due, t.start].filter(Boolean).map(dateOf).some(d => d >= lo && d <= hi);
    const firstDate = t => [t.due, t.start].filter(Boolean).sort()[0] || "";
    return {
      past: ts.filter(t => keyIn(t, past, addDays(T, -1))).sort((a, c) => firstDate(c).localeCompare(firstDate(a))),
      next: ts.filter(t => isOpen(t) && keyIn(t, T, fut)).sort((a, c) => firstDate(a).localeCompare(firstDate(c))),
    };
  }
  /** Midnight of the first day of this week (Settings → week start, Monday by default). */
  function weekStartDate() { const ws = S.settings.weekStart ?? 1; const d = new Date(); d.setHours(0, 0, 0, 0); for (let i = 0; i < 7 && d.getDay() !== ws; i++) d.setDate(d.getDate() - 1); return d; }
  /** The daily review's lists: open tasks due today or overdue, and tasks starting today. */
  function dailyToday() {
    const T = T0(); const ts = liveTasks().filter(t => isOpen(t) && !["someday", "reference"].includes(t.status));
    return { due: ts.filter(t => t.due && dateOf(t.due) <= T).sort((a, c) => a.due.localeCompare(c.due)), starting: ts.filter(t => t.start && dateOf(t.start) === T && !(t.due && dateOf(t.due) <= T)).sort((a, c) => a.start.localeCompare(c.start)) };
  }
  /** Today's Focus and up to 40 candidates for it (today, later today, next), from Engine.focusSections. */
  const focusCandidates = () => { const f = Engine.focusSections(liveTasks(), S.projects, c0()); return { focus: f.focus, cand: [...f.today, ...f.laterToday, ...f.next].slice(0, 40) }; };

  const WEEKLY = [
    { id: "inbox", label: "Inbox", title: "Process your inbox", desc: "Clarify every captured item until the inbox is empty.", empty: () => false, body: rvInbox },
    { id: "stale", label: "Stale items", title: "Catch what's drifting", desc: "Next actions and waiting items untouched for 14 days or more, and active projects with no recent activity.", empty: () => { const s = stale(); return !s.tasks.length && !s.projects.length; }, skip: "Nothing stale — skipped", body: rvStale },
    { id: "calendar", label: "Calendar", title: "Review your calendar", desc: "Look back two weeks for missed follow-ups and ahead two weeks for anything to prepare.", empty: () => { const c = calLists(); return !c.past.length && !c.next.length; }, skip: "Nothing on the calendar in the past or next 14 days — skipped", body: rvCalendar },
    { id: "waiting", label: "Waiting For", title: "Follow up on Waiting For", desc: "Have you received it? Do you need to send a reminder?", empty: () => !waitingDue().length, skip: "No Waiting For items due for follow-up — skipped", body: () => waitingStep("rv") },
    { id: "projects", label: "Projects", title: "Review your projects", desc: "Every active project needs at least one next action. Complete the ones that are finished.", empty: () => !activeOnly().length, skip: "No active projects — skipped", body: rvProjects },
    { id: "someday", label: "Someday/Maybe", title: "Review Someday / Maybe", desc: "Activate what you're ready for, and let go of what no longer matters.", empty: () => !somedayReady().length, skip: "Nothing in Someday / Maybe to review — skipped", body: rvSomeday },
    { id: "done", label: "Complete", title: "Review complete", desc: "A short look back, and where your system stands.", empty: () => false, body: rvComplete, last: true },
  ];
  const DAILY = [
    { id: "today", label: "Today", title: "Today and calendar", desc: "What's due, overdue, or starting today.", empty: () => { const d = dailyToday(); return !d.due.length && !d.starting.length; }, skip: "Nothing due or starting today — skipped", body: dvToday },
    { id: "inbox", label: "Inbox", title: "Clarify new captures", desc: "Process what landed in your inbox so it can compete for today's focus.", empty: () => !liveTasks().some(t => t.status === "inbox"), skip: "Inbox is empty — skipped", body: dvInbox },
    { id: "waiting", label: "Waiting For", title: "Waiting For", desc: "Anything unblocked? Move it to Next, or note a follow-up.", empty: () => !waitingDue().length, skip: "No Waiting For items due for follow-up — skipped", body: () => waitingStep("dv") },
    { id: "focus", label: "Focus", title: "Choose today's focus", desc: "", empty: () => S.settings.includeFocusStep === false, skip: "", body: dvFocus },
    { id: "done", label: "Complete", title: "You're set for today", desc: "", empty: () => false, body: dvComplete, last: true },
  ];
  /* Wave 13 E (E2): optional Contexts step after Waiting For (settings.reviewContexts, synced; body in js/review/contexts-step.js) */
  const CTX_STEP = { id: "contexts", label: "Contexts", title: "Review your contexts", desc: "Are these still the right next actions in each context?", empty: () => !liveTasks().some(t => t.status === "next" && (t.contexts || []).length), skip: "No next actions with a context — skipped", body: () => w13eh("ctxStep") };
  const STEPS = { get weekly() { return S.settings.reviewContexts ? WEEKLY.slice(0, 4).concat(CTX_STEP, WEEKLY.slice(4)) : WEEKLY; }, daily: DAILY };
  const rvCtxSw = () => swc("reviewContexts", esc(L("w13e.rvCtx")), esc(L("w13e.rvCtxSub")));
  /** The saved state of a review (settings.reviewState[kind]): its step, date and start time; a new review (or a daily review from another day) starts at its first non-empty step. */
  function rvState(kind) {
    S.settings.reviewState = S.settings.reviewState || {};
    let st = S.settings.reviewState[kind];
    const list = STEPS[kind];
    if (st && kind === "daily" && st.date !== T0()) st = null;
    if (!st || !list.some(s => s.id === st.step)) {
      const first = landFrom(kind, -1, 1);
      st = { step: list[first.i].id, date: T0(), started: Date.now() };
      U().skipped[kind] = first.skipped;
      S.settings.reviewState[kind] = st;
    }
    return st;
  }
  /** Review step texts in the UI language: i7.rv.<kind>.<step>.<label|title|desc|skip>. */
  const rvT = (kind, s, f) => (s && s[f] ? I7("rv." + kind + "." + s.id + "." + f, s[f]) : "");
  /** The review step to land on from step index from in direction dir, skipping empty steps (the skipped ones with a skip text are listed). → {i, skipped} */
  function landFrom(kind, from, dir) {
    const list = STEPS[kind]; const skipped = []; let i = from + dir;
    while (i >= 0 && i < list.length - 1 && list[i].empty()) { if (dir > 0 && list[i].skip) skipped.push(rvT(kind, list[i], "skip")); i += dir; }
    if (i < 0) i = 0;
    return { i, skipped };
  }
  /** Go to the next (dir 1) or previous (dir -1) review step, saving the state and noting the steps skipped on the way. */
  function rvNav(kind, dir) {
    const list = STEPS[kind]; const st = rvState(kind);
    const cur = list.findIndex(s => s.id === st.step);
    const r = landFrom(kind, cur, dir);
    U().skipped[kind] = dir > 0 ? r.skipped : [];
    U().confirm = null;
    S.settings.reviewState[kind] = Object.assign({}, st, { step: list[r.i].id });
    saveSettings();
    const sc = $("#scroll"); if (sc) sc.scrollTop = 0;
  }
  /** A review's wizard: the step list with progress, the current step's title, text and body, and Back / Next / Finish (or the finished screen). */
  function wizardHTML(kind) {
    const u = U();
    if (u.finished[kind]) return finishedHTML(kind);
    const list = STEPS[kind]; const st = rvState(kind);
    const cur = list.findIndex(s => s.id === st.step); const step = list[cur];
    const shown = list.filter(s => !(kind === "daily" && s.id === "focus" && S.settings.includeFocusStep === false));
    const ci = shown.findIndex(s => s.id === step.id);
    const pct = Math.round(ci / Math.max(1, shown.length - 1) * 100);
    return `<div class="fl-wiz" data-wiz="${kind}"><div class="fl-stepof"><button type="button" data-act="nav" data-route="review-home">${ic("back", "i mini")}${esc(L("review.title"))}</button><span aria-live="polite">${esc(L("review.stepOf", { n: ci + 1, total: shown.length }))}</span></div>
      <div class="fl-bar" role="progressbar" aria-label="${esc(L("review.progress"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, pct)}"><i style="width:${Math.min(100, pct)}%"></i></div><ol class="fl-prog" aria-label="${esc(I7("rvProgress", "Review progress"))}">${shown.map((s, i) => `<li class="${i < ci ? "done" : ""} ${i === ci ? "on" : ""}" ${i === ci ? 'aria-current="step"' : ""}><span>${i < ci ? "✓" : i + 1}</span><b>${esc(rvT(kind, s, "label"))}</b></li>`).join("")}</ol>
      ${(u.skipped[kind] || []).map(m => `<div class="fl-skip">${ic("arrowr")}${esc(m)}</div>`).join("")}
      <section class="fl-sbody" data-step="${step.id}"><h2>${esc(rvT(kind, step, "title"))}</h2>${step.desc ? `<p class="muted">${esc(rvT(kind, step, "desc"))}</p>` : ""}${step.body()}</section>
      <div class="fl-nav">${cur > 0 ? `<button type="button" class="btn" data-act="fl" data-do="rv-nav" data-v="-1" data-k="${kind}">${esc(I7("back", "Back"))}</button>` : "<span></span>"}
      ${step.last ? `<button type="button" class="btn primary" data-act="fl" data-do="rv-finish" data-k="${kind}">${ic("check")}${esc(I7("finishReview", "Finish review"))}</button>` : `<button type="button" class="btn primary" data-act="fl" data-do="rv-nav" data-v="1" data-k="${kind}">${esc(I7("next", "Next"))}${ic("arrowr")}</button>`}</div></div>`;
  }
  /** The screen after a weekly or daily review is complete. */
  function finishedHTML(kind) {
    const w = kind === "weekly";
    return `<div class="fl-zero">${ic(w ? "review" : "sun", "i")}<h2>${esc(w ? I7("weeklyDone", "Weekly review complete") : I7("dailyDone", "Daily review complete"))}</h2><p class="sub">${esc(w ? I7("weeklyDoneSub", "Your lists match reality again. Your next review is due in a week.") : I7("dailyDoneSub", "Your lists are current for today."))}</p>
      <div class="row-btns" style="justify-content:center"><button type="button" class="btn" data-act="fl" data-do="rv-restart" data-k="${kind}">${esc(I7s("Start again"))}</button><button type="button" class="btn primary" data-act="nav" data-route="focus">${esc(I7s("Go to Focus"))}</button></div></div>`;
  }
  BODY.review = () => wizardHTML("weekly");
  BODY.daily = () => wizardHTML("daily");
  /* Review overview (Mindwtr Review screen): Daily + Weekly cards with last-done dates, and status quick filters. */
  const lastLabel = d => d ? (diffDays(d, T0()) === 0 ? L("review.today") : L("review.lastDone", { when: fmtDate(d) })) : L("review.never");
  const RH_FILTERS = [
    { id: "inbox", label: () => L("nav.inbox"), list: () => liveTasks().filter(t => t.status === "inbox"), route: "inbox" },
    { id: "next", label: () => L("nav.next"), list: () => { const c = c0(); const later = Engine.laterMap(S.projects, liveTasks()); return liveTasks().filter(t => Engine.isAvailable(t, c, later)); }, route: "next" },
    { id: "waiting", label: () => L("nav.waiting"), list: () => waitingAll(), route: "waiting" },
    { id: "someday", label: () => L("nav.someday"), list: () => somedayAll(), route: "someday" },
    { id: "noNext", label: () => L("review.noNext"), projects: () => activeOnly().filter(p => !Engine.projectHasNextAction(p, liveTasks())), warn: true },
    { id: "stale", label: () => L("review.stale"), list: () => stale().tasks, projects: () => stale().projects, warn: true },
  ];
  BODY["review-home"] = () => {
    const st = S.settings; const T = T0();
    const wDue = !st.lastReview || diffDays(st.lastReview, T) >= 7;
    const rs = st.reviewState || {}; const dIn = rs.daily && rs.daily.date === T; const wIn = !!rs.weekly;
    const card = (kind, icon, title, desc, last, due, inProg) => `<div class="card rh-card"><h3>${ic(icon)}${esc(title)}</h3><p>${esc(desc)}</p><p>${due ? `<span class="rh-due">${esc(L("review.due"))}</span> · ` : ""}${esc(last)}</p>
      <div class="hstack"><button type="button" class="btn primary" data-act="nav" data-route="${kind}">${ic(inProg ? "arrowr" : "play")}${esc(inProg ? L("review.continue") : L("review.start"))}</button></div></div>`;
    let h = `<div class="rh-cards">${card("daily", "sun", L("review.daily"), L("review.dailyDesc"), lastLabel(st.lastDailyReview), false, dIn)}${card("review", "review", L("review.weekly"), L("review.weeklyDesc"), lastLabel(st.lastReview), wDue, wIn)}</div>${rvCtxSw()}`;
    const cur = U().rh || "inbox";
    const counts = RH_FILTERS.map(f => (f.list ? f.list().length : 0) + (f.projects ? f.projects().length : 0));
    h += `<div class="rh-pills" role="tablist" aria-label="${esc(L("review.filters"))}">${RH_FILTERS.map((f, i) => `<button type="button" role="tab" class="rh-pill ${cur === f.id ? "on" : ""} ${f.warn && counts[i] ? "warn" : ""}" aria-selected="${cur === f.id}" data-act="fl" data-do="rh-pick" data-v="${f.id}">${esc(f.label())}<span class="n">${counts[i]}</span></button>`).join("")}</div>`;
    const f = RH_FILTERS.find(x => x.id === cur) || RH_FILTERS[0];
    const ts = f.list ? f.list().sort(byDefault) : []; const ps = f.projects ? f.projects() : [];
    h += `<div class="group"><div class="group-h">${esc(f.label())}<span class="n">${ts.length + ps.length}</span>${f.route ? `<button type="button" class="btn sm" style="margin-left:auto" data-act="nav" data-route="${f.route}">${esc(L("review.openList"))}${ic("arrowr")}</button>` : ""}</div>`;
    if (ps.length) h += `<div class="list">${ps.map(p => `<div class="row" data-act="nav" data-route="project-${esc(p.id)}"><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin-top:5px"></span><div class="row-main"><div class="row-title">${esc(p.name)}</div><div class="row-meta"><span>${esc(f.id === "noNext" ? L("review.needsNext") : L("review.noActivity"))}</span></div></div></div>`).join("")}</div>`;
    if (ts.length) h += listHTML(ts.slice(0, 50), { showStatus: f.id === "stale" }) + (ts.length > 50 ? `<p class="muted">${esc(L("review.more", { count: ts.length - 50 }))}</p>` : "");
    if (!ts.length && !ps.length) h += `<p class="muted pad">${esc(L("review.empty"))}</p>`;
    return h + "</div>";
  };
  DO["rh-pick"] = el => { U().rh = el.dataset.v; renderBody(); };
  DO["rv-nav"] = (el) => { rvNav(el.dataset.k, +el.dataset.v); };
  DO["rv-restart"] = (el) => { const k = el.dataset.k; U().finished[k] = false; delete S.settings.reviewState[k]; U().skipped[k] = []; saveSettings(); };
  DO["rv-finish"] = (el) => {
    const k = el.dataset.k;
    if (k === "weekly") {
      const note = ($("#flReflect") || {}).value || "";
      if (note.trim()) { S.settings.reviewNotes = Object.assign({}, S.settings.reviewNotes || {}, { [T0()]: note.trim().slice(0, 140) }); }
      S.settings.lastReview = T0(); toast("Weekly review finished.");
    } else { S.settings.lastDailyReview = T0(); toast("Daily review finished."); }
    delete S.settings.reviewState[k]; U().finished[k] = true; U().skipped[k] = []; U().ai = {};
    saveSettings();
  };

  /* --- weekly steps --- */
  function rvInbox() {
    const q = Engine.clarifyQueue(liveTasks(), c0()); const n = q.filter(t => t.status === "inbox").length; const back = q.length - n;
    if (!q.length) return `<div class="callout"><p><b>${esc(I7s("Your inbox is empty."))}</b> ${esc(I7s("Anything still on your mind? A mind sweep walks you through common areas to catch loose ends."))}</p>${b("sweep-open", "Mind sweep", { icon: "sweep" })}</div>`;
    return `<div class="callout"><p><b>${esc(back ? I7("inInboxBack", "{items} in your inbox, plus {back} back to clarify.", { items: plural(n, "item"), back }) : I7("inInbox", "{items} in your inbox.", { items: plural(n, "item") }))}</b> ${esc(I7s("Clarify them one at a time, then come back here."))}</p>${b("rv-process", "Process inbox", { cls: "primary", icon: "arrowr" })}</div>` + listHTML(q.slice(0, 8), { showStatus: true }) + (q.length > 8 ? `<p class="muted">${esc(I7("andMore", "and {n} more", { n: q.length - 8 }))}</p>` : "");
  }
  DO["rv-process"] = () => startClarify({ onDone: () => scheduleRender() });
  DO["sweep-open"] = () => openSweep();
  /** The weekly review's stale step: tasks untouched for staleDays (Engine.staleItems) with Keep / Someday / Archive / Break down, quiet projects, and AI suggestions where available. */
  function rvStale() {
    const s = stale(); const ai = U().ai || {};
    if (!s.tasks.length && !s.projects.length) return `<p class="muted">${esc(I7s("Nothing left here. Everything stale has been handled."))}</p>`;
    let h = CAP.sample && s.tasks.length ? `<div class="filters" style="margin:0 0 10px">${b("rv-ai", "Suggest with AI", { cls: "sm", icon: "spark" })}<span class="lbl">${esc(I7s("AI suggests; nothing changes until you click."))}</span></div>` : "";
    if (s.tasks.length) h += `<div class="list">${s.tasks.map(t => {
      const sg = ai[t.id];
      const acts = `<div class="fl-acts">${b("rv-keep", "Keep", { id: t.id })}${b("rv-someday", "Someday", { id: t.id })}${b("rv-archive", "Archive", { id: t.id })}${b("rv-break", "Break down", { id: t.id })}</div>`;
      return rowHTML(t, { showStatus: true, actions: acts, extra: `<span>${esc(I7("untouched", "Untouched {ago}", { ago: fmtAgo(t.updatedAt || t.createdAt) }))}</span>` }) + (sg ? `<div class="fl-ai">${ic("spark")}<b>${esc(I7s(AI_LABEL[sg.action]))}</b>${esc(sg.reason || "")}${b("rv-ai-apply", "Apply", { cls: "sm primary", id: t.id })}</div>` : "");
    }).join("")}</div>`;
    if (s.projects.length) h += `<h3 class="fl-h">${esc(I7s("Quiet projects"))}</h3>` + s.projects.map(p => `<div class="fl-card"><h4><span class="dot" style="background:${esc(p.color || "var(--muted)")}"></span>${esc(p.name)}</h4><div class="meta">${esc(I7s("No activity for 14 days or more"))}</div><div class="fl-inline">${b("rv-pkeep", "Still active", { cls: "sm", id: p.id })}<button type="button" class="btn sm" data-act="nav" data-route="project-${esc(p.id)}">${esc(I7s("Open project"))}</button></div></div>`).join("");
    return h;
  }
  const AI_LABEL = { someday: I7s("Move to Someday"), archive: "Archive", breakdown: "Break down", keep: "Keep" };
  DO["rv-keep"] = (el) => { const t = S.tasks[el.dataset.id]; if (t) { delete (U().ai || {})[t.id]; saveTask(t); } };
  DO["rv-someday"] = (el) => { delete (U().ai || {})[el.dataset.id]; updateTask(el.dataset.id, { status: "someday", focused: false }); };
  DO["rv-archive"] = (el) => { delete (U().ai || {})[el.dataset.id]; archiveTask(el.dataset.id); toast("Archived"); };
  DO["rv-break"] = (el) => { openDrawer(el.dataset.id); };
  DO["rv-pkeep"] = (el) => { const p = S.projects[el.dataset.id]; if (p) saveProject(p); };
  DO["rv-ai"] = async (el) => {
    const s = stale(); if (!CAP.sample || !s.tasks.length) return;
    el.disabled = true; el.innerHTML = `${ic("spark")}Thinking…`;
    const items = s.tasks.slice(0, 40).map(t => ({ id: t.id, title: t.title, status: t.status, daysUntouched: Math.floor((nowMs() - (t.updatedAt || t.createdAt || 0)) / 864e5), project: (S.projects[t.projectId] || {}).name || null, hasSteps: (t.steps || []).length > 0 }));
    try {
      const r = await CAP.sample.json(`You help with a GTD weekly review. For each stale task, suggest exactly one action: "someday" (not committed now), "archive" (no longer relevant), "breakdown" (too vague or big to start), or "keep" (still a good next action). Give a reason under 80 characters. Reply with only a JSON array of {"id": string, "action": string, "reason": string}.\n\nTasks:\n${JSON.stringify(items)}`, { modelTier: "default" });
      const out = {}; (Array.isArray(r) ? r : []).forEach(x => { if (x && S.tasks[x.id] && AI_LABEL[x.action]) out[x.id] = { action: x.action, reason: typeof x.reason === "string" ? x.reason.slice(0, 120) : "" }; });
      if (!Object.keys(out).length) throw { code: "empty" };
      U().ai = out; scheduleRender();
    } catch (e) { aiErr(e); if (el.isConnected) { el.disabled = false; el.innerHTML = `${ic("spark")}Suggest with AI`; } }
  };
  DO["rv-ai-apply"] = (el) => {
    const id = el.dataset.id; const sg = (U().ai || {})[id]; if (!sg) return;
    delete U().ai[id];
    if (sg.action === "someday") updateTask(id, { status: "someday", focused: false });
    else if (sg.action === "archive") archiveTask(id);
    else if (sg.action === "breakdown") openDrawer(id);
    else { const t = S.tasks[id]; if (t) saveTask(t); }
    scheduleRender();
  };
  /** The weekly review's calendar step: the past and the next 14 days side by side. */
  function rvCalendar() {
    const c = calLists();
    return `<div class="fl-cols"><div>${groupHTML("Past 14 days", c.past, { always: true, emptyText: "Nothing in the past two weeks.", rowOpts: { showStatus: true } })}</div><div>${groupHTML("Next 14 days", c.next, { always: true, emptyText: "Nothing coming up in the next two weeks." })}</div></div>
      <p class="muted" style="font-size:12px">${esc(I7s("Spot a follow-up or something to prepare? Capture it from the Inbox; it waits there for your next clarify pass."))}</p>`;
  }
  /** The Waiting for step: follow-ups due (done → review in a week, got it → next) and the ones not due yet. */
  function waitingStep(pfx) {
    const due = waitingDue(), notYet = waitingAll().filter(t => !Engine.followUpDue(t, c0()));
    let h = due.length ? listHTML(due.sort(byDefault), t => ({ actions: `<div class="fl-acts">${b("wf-done", "Follow up done → review in 1 week", { id: t.id })}${b("wf-next", "Got it → Next", { id: t.id })}</div>` })) : `<p class="muted">${esc(I7s("No follow-ups due right now."))}</p>`;
    h += groupHTML("Not due yet", notYet.sort((a, c) => (a.reviewAt || a.start || "").localeCompare(c.reviewAt || c.start || "")), { key: pfx + "-wait-notyet", collapsed: true });
    return h;
  }
  DO["wf-done"] = (el) => { updateTask(el.dataset.id, { reviewAt: addDays(T0(), 7) }); toast("Next follow-up in a week"); };
  DO["wf-next"] = (el) => { updateTask(el.dataset.id, { status: "next" }); };
  /** The weekly review's projects step: active projects, those without a next action first, each with a box to add one (Save & edit) and Complete project. */
  function rvProjects() {
    const ps = activeOnly().sort((a, c) => (Engine.projectHasNextAction(a, liveTasks()) - Engine.projectHasNextAction(c, liveTasks())) || a.name.localeCompare(c.name));
    if (!ps.length) return `<p class="muted">${esc(I7s("No active projects."))}</p>`;
    const ts = liveTasks(); const u = U();
    return ps.map(p => {
      const has = Engine.projectHasNextAction(p, ts);
      const later = Engine.laterInSequence(p, ts);
      const open = ts.filter(t => t.projectId === p.id && isOpen(t) && t.status !== "reference");
      const nexts = open.filter(t => t.status === "next" && !later.has(t.id));
      const waiting = open.filter(t => t.status === "waiting").length;
      const conf = u.confirm === "cp-" + p.id;
      return `<div class="fl-card ${has ? "" : "flag"}" data-proj="${esc(p.id)}"><h4><span class="dot" style="background:${esc(p.color || "var(--muted)")}"></span><button type="button" class="nm" data-act="nav" data-route="project-${esc(p.id)}" style="font-weight:600">${esc(p.name)}</button>${has ? "" : `<span class="fl-flag">${esc(I7s("No next action"))}</span>`}</h4>
        <div class="meta"><span>${plural(nexts.length, "next action")}</span>${later.size ? `<span>${esc(I7("laterSeq", "Later in sequence: {n}", { n: later.size }))}</span>` : ""}${waiting ? `<span>${esc(I7("waitingN", "Waiting: {n}", { n: waiting }))}</span>` : ""}<span>${plural(open.length, "open task")}</span></div>
        ${nexts.length ? `<div class="row-meta" style="margin-top:4px">${nexts.slice(0, 3).map(t => `<span>${ic("next")}${esc(t.title)}</span>`).join("")}</div>` : ""}
        ${has ? "" : `<form class="fl-inline" data-form="fl" data-do="rv-padd" data-id="${esc(p.id)}" autocomplete="off"><input class="ctl" name="text" placeholder="${esc(I7s("Add the next action and press Enter"))}" aria-label="${esc(I7("nextActionFor", "Next action for {name}", { name: p.name }))}"><button type="button" class="btn sm" data-act="fl" data-do="rv-paddedit" data-id="${esc(p.id)}">${esc(I7s("Save & edit"))}</button></form>`}
        <div class="fl-inline">${conf ? `<span class="fl-flag">${esc(I7("alsoCompletes", "Completing also completes {tasks}.", { tasks: plural(open.length, "open task") }))}</span>${b("rv-pcomplete", "Confirm complete", { cls: "sm primary", id: p.id })}${b("rv-pcancel", "Cancel", { cls: "sm" })}` : b("rv-pcomplete", "Complete project", { cls: "sm", id: p.id, icon: "done" })}</div></div>`;
    }).join("");
  }
  /** Add the next action typed in a project's review box (quick-add syntax, status next); edit opens it afterwards. */
  function rvAddTo(pid, edit) {
    const f = $(`form[data-do='rv-padd'][data-id='${pid}']`); if (!f) return;
    const inp = f.querySelector("input"); const text = inp.value.trim();
    if (!text) { toast("Type the next action first."); return; }
    const t = quickAdd(text.split(/\r?\n/)[0], { status: "next", projectId: pid }, { silent: edit });
    inp.value = ""; inp.blur(); renderBody();
    if (edit && t) openDrawer(t.id);
  }
  DO["rv-padd"] = (form) => rvAddTo(form.dataset.id, false);
  DO["rv-paddedit"] = (el) => rvAddTo(el.dataset.id, true);
  DO["rv-pcancel"] = () => { U().confirm = null; scheduleRender(); };
  DO["rv-pcomplete"] = (el) => {
    const pid = el.dataset.id; const u = U();
    const open = projectTasks(pid, false).filter(t => t.status !== "reference").length;
    if (open && u.confirm !== "cp-" + pid) { u.confirm = "cp-" + pid; scheduleRender(); return; }
    u.confirm = null; completeProject(pid);
  };
  /** The Someday step: items ready for a look (promote, archive, delete) and those incubated until later. */
  function rvSomeday() {
    const ready = somedayReady(), notYet = somedayAll().filter(t => Engine.notDueYet(t, c0()));
    let h = ready.length ? listHTML(ready.sort((a, c) => (a.createdAt || 0) - (c.createdAt || 0)), t => ({ actions: `<div class="fl-acts">${b("sd-promote", "Promote", { id: t.id })}${b("rv-archive", "Archive", { id: t.id })}${b("sd-delete", "Delete", { id: t.id, cls: "danger" })}</div>` })) : `<p class="muted">${esc(I7s("Nothing left to review here."))}</p>`;
    h += groupHTML("Not due yet", notYet.sort((a, c) => (a.reviewAt || "").localeCompare(c.reviewAt || "")), { key: "rv-sd-notyet", collapsed: true });
    return h;
  }
  DO["sd-promote"] = (el) => { updateTask(el.dataset.id, { status: "next", incubated: false, reviewAt: null }); toast("Moved to Next Actions"); };
  DO["sd-delete"] = (el) => { trashTask(el.dataset.id); };
  /** The weekly review's last step: what was completed this week (and the time tracked on it), the projects that moved, where the system stands, and an optional reflection note. */
  function rvComplete() {
    const since = weekStartDate().getTime();
    const done = Object.values(S.tasks).filter(t => !t.deletedAt && (t.status === "done" || t.status === "archived") && !t.cancelled && !t.skipped && t.completedAt && t.completedAt >= since);
    const moved = uniq(done.map(t => t.projectId).filter(id => S.projects[id]));
    const withEst = done.filter(t => t.estimate);
    const estSum = withEst.reduce((n, t) => n + t.estimate, 0), spent = done.reduce((n, t) => n + (t.timeSpent || 0), 0);
    const ts = liveTasks();
    const inboxN = ts.filter(t => t.status === "inbox").length;
    const noNext = activeOnly().filter(p => !Engine.projectHasNextAction(p, ts));
    const oldWaiting = ts.filter(t => t.status === "waiting" && (t.updatedAt || t.createdAt || 0) < nowMs() - 14 * 864e5).length;
    let h = "";
    if (done.length) {
      h += `<h3 class="fl-h" style="margin-top:4px">${esc(I7("sinceDate", "Since {date}", { date: calLong(ymd(weekStartDate()), { weekday: "long", month: "short", day: "numeric" }) }))}</h3><div class="fl-kpis">
        <div class="fl-kpi"><b>${done.length}</b><span>${esc(I7("kpiActions", "{count, plural, one {action completed} other {actions completed}}", { count: done.length }))}</span></div>
        <div class="fl-kpi"><b>${moved.length}</b><span>${esc(I7("kpiProjects", "{count, plural, one {project moved forward} other {projects moved forward}}", { count: moved.length }))}</span></div>
        ${withEst.length ? `<div class="fl-kpi"><b>${esc(fmtEst(estSum) || "0m")}</b><span>${esc(I7("estAcross", "estimated across {tasks}", { tasks: plural(withEst.length, "task") }))}</span></div>` : ""}
        ${spent ? `<div class="fl-kpi"><b>${esc(fmtEst(spent))}</b><span>${esc(I7s("tracked on those tasks"))}</span></div>` : ""}</div>${w13h("recapHTML", done)}`;
    }
    h += `<h3 class="fl-h">${esc(I7s("Where your system stands"))}</h3>`;
    h += `<div class="fl-stat ${inboxN ? "warn" : ""}">${ic(inboxN ? "inbox" : "check")}<span>${esc(inboxN ? I7("stillInbox", "{items} still in your inbox.", { items: plural(inboxN, "item") }) : I7s("Your inbox is empty."))}</span></div>`;
    if (activeOnly().length) h += `<div class="fl-stat ${noNext.length ? "warn" : ""}">${ic(noNext.length ? "folder" : "check")}<span>${noNext.length ? esc(I7("noNextList", "{projects} without a next action: {names}.", { projects: plural(noNext.length, "active project"), names: noNext.slice(0, 4).map(p => p.name).join(", ") + (noNext.length > 4 ? "…" : "") })) : esc(I7s("Every active project has a next action."))}</span></div>`;
    if (oldWaiting) h += `<div class="fl-stat warn">${ic("wait")}<span>${esc(I7("oldWaiting", "{items} untouched for more than two weeks.", { items: plural(oldWaiting, "Waiting For item") }))}</span></div>`;
    const prev = (S.settings.reviewNotes || {})[T0()] || "";
    h += `<label class="fl-field fl-ref" style="margin-top:16px">${esc(I7s("Reflection (optional, up to 140 characters)"))}<textarea class="ctl" id="flReflect" maxlength="140" placeholder="${esc(I7s("What would make next week great?"))}">${esc(prev)}</textarea></label>`;
    return h;
  }

  /* --- daily steps --- */
  function dvToday() {
    const d = dailyToday();
    return groupHTML("Due and overdue", d.due, { always: true, emptyText: "Nothing due today." }) + groupHTML("Starting today", d.starting, { emptyText: "" });
  }
  /** The daily review's inbox step: how many items wait, with Process inbox, or that the inbox is clear. */
  function dvInbox() {
    const n = liveTasks().filter(t => t.status === "inbox").length;
    if (!n) return `<p class="muted">${esc(I7s("Your inbox is clear."))}</p>`;
    return `<div class="callout"><p><b>${esc(I7("toClarify", "{items} to clarify.", { items: plural(n, "item") }))}</b></p>${b("rv-process", "Process inbox", { cls: "primary", icon: "arrowr" })}</div>`;
  }
  /** The daily review's focus step: pick today's Focus (up to the focus limit) from the candidates. */
  function dvFocus() {
    const lim = Engine.focusLimit(S.settings); const f = focusCandidates();
    const star = t => `<div class="fl-acts">${b("dv-focus", VS(t, "focused") ? I7s("Remove from focus") : "Focus", { id: t.id, cls: VS(t, "focused") ? "primary" : "", icon: "focus" })}</div>`;
    let h = `<p class="muted">${esc(I7("pickUpTo", "Pick up to {n} tasks for Today's Focus.", { n: lim }))} <b>${esc(I7("nOfM", "{n} of {total}", { n: f.focus.length, total: lim }))}</b> ${esc(I7("chosen", "chosen."))}</p>`;
    if (f.focus.length) h += groupHTML("Today's Focus", f.focus, { rowOpts: t => ({ actions: star(t) }) });
    h += f.cand.length ? `<div class="group"><div class="group-h">${esc(I7s("Candidates"))}<span class="n">${f.cand.length}</span></div>${listHTML(f.cand, t => ({ actions: star(t) }))}</div>` : `<p class="muted">${esc(I7s("No available next actions right now."))}</p>`;
    return h;
  }
  DO["dv-focus"] = (el) => {
    const t = S.tasks[el.dataset.id]; if (!t) return;
    const lim = Engine.focusLimit(S.settings);
    if (!VS(t, "focused") && Engine.focusSections(liveTasks(), S.projects, c0()).focus.length >= lim) { toast(I7("focusFull", "Today's Focus is full ({n}). Remove one first.", { n: lim })); return; }
    updateTask(t.id, { focused: !VS(t, "focused") });
  };
  /** The daily review's last step: Focus, due and starting counts, and Finish. */
  function dvComplete() {
    const f = Engine.focusSections(liveTasks(), S.projects, c0());
    const d = dailyToday();
    return `<div class="fl-kpis"><div class="fl-kpi"><b>${f.focus.length}</b><span>${esc(I7s("in Today's Focus"))}</span></div><div class="fl-kpi"><b>${d.due.length}</b><span>${esc(I7s("due or overdue"))}</span></div><div class="fl-kpi"><b>${liveTasks().filter(t => t.status === "inbox").length}</b><span>${esc(I7s("in the inbox"))}</span></div></div>
      ${f.focus.length ? listHTML(f.focus) : `<p class="muted">${esc(I7s("No focus tasks picked. Focus still lists everything you can do now."))}</p>`}`;
  }

  /* ---------- 5. MIND SWEEP ---------- */
  const SWEEP = [
    { area: "Work", prompts: [I7s("Commitments to your boss or team"), I7s("Projects started but not finished"), I7s("Emails, calls or messages to return"), I7s("Meetings to prepare for or follow up"), I7s("Reports, budgets or admin coming due")] },
    { area: "Home", prompts: [I7s("Repairs and maintenance"), I7s("Bills, banking and paperwork"), I7s("Shopping and supplies to restock"), I7s("Chores and cleaning"), I7s("Car, garden or appliances")] },
    { area: "People", prompts: [I7s("Calls to return"), I7s("Promises to family or friends"), I7s("Birthdays, gifts and cards"), I7s("Things to ask or tell someone"), I7s("People to thank or reconnect with")] },
    { area: "Errands", prompts: [I7s("Pickups and drop-offs"), I7s("Appointments to book"), I7s("Returns and exchanges"), I7s("Things to buy in town")] },
    { area: "Someday", prompts: [I7s("Places to visit"), I7s("Skills to learn"), I7s("Books, films or courses"), I7s("Things to build or make"), I7s("Ideas you keep coming back to")] },
  ];
  let SW = null;
  function openSweep() { SW = { i: 0, vals: {}, made: null }; renderSweep(); }
  ACT.mindsweep = () => openSweep();
  const sweepLines = v => String(v || "").split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean);
  function sweepHarvest() { $$("#modalWrap [data-sw]").forEach(el => { SW.vals[el.dataset.sw] = el.value; }); }
  function sweepCount() { return Object.values(SW.vals).reduce((n, v) => n + sweepLines(v).length, 0); }
  /** Draw Mind Sweep: the trigger prompts page by page with a box for what they bring to mind (Back / Next / Add to inbox), or once done what was captured, with Process inbox now. */
  function renderSweep() {
    if (SW.made) {
      const by = SW.made;
      const total = Object.values(by).reduce((n, x) => n + x, 0);
      mShow("sweep", `<div class="fl-zero">${ic("sweep", "i")}<h2>${esc(I7s("Mind sweep done"))}</h2><p class="sub">${total ? esc(I7("captured", "Captured {items} to your inbox.", { items: plural(total, "item") })) : I7s("Nothing captured this time. That's a clear head.")}</p>
        ${total ? `<div class="fl-chips" style="justify-content:center;margin-bottom:8px">${Object.entries(by).filter(([, n]) => n).map(([a, n]) => `<span class="chip">${esc(I7s(a))}: ${n}</span>`).join("")}</div>` : ""}
        <div class="row-btns" style="justify-content:center"><button type="button" class="btn" data-act="close-modal">Done</button>${total ? b("sweep-process", "Process inbox now", { cls: "primary", icon: "arrowr" }) : ""}</div></div>`);
      return;
    }
    const a = SWEEP[SW.i];
    mShow("sweep", `<div class="fl-top"><span>${esc(I7("sweepOf", "Mind sweep · {n} of {total}", { n: SW.i + 1, total: SWEEP.length }))}</span><button type="button" class="icon-btn fl-x" data-act="close-modal" aria-label="Close">${ic("x")}</button></div>
      <ol class="fl-prog">${SWEEP.map((x, i) => `<li class="${i < SW.i ? "done" : ""} ${i === SW.i ? "on" : ""}"><span>${i < SW.i ? "✓" : i + 1}</span><b>${esc(I7s(x.area))}</b></li>`).join("")}</ol>
      <h2>${esc(I7s(a.area))}</h2><p class="sub">${esc(I7s("Write anything these bring to mind, one item per line. Don't organize yet; it all goes to your inbox."))}</p>
      <div class="fl-sw">${a.prompts.map((p, j) => `<label class="fl-field"><b>${esc(I7s(p))}</b><textarea class="ctl" data-sw="${SW.i}-${j}" rows="2" aria-label="${esc(I7s(p))}">${esc(SW.vals[`${SW.i}-${j}`] || "")}</textarea></label>`).join("")}</div>
      <div class="fl-foot">${SW.i ? b("sweep-nav", "Back", { v: -1 }) : ""}<span class="sp"></span><span class="muted" style="font-size:12px" id="flSwCount">${esc(I7("soFar", "{items} so far", { items: plural(sweepCount(), "item") }))}</span>${SW.i < SWEEP.length - 1 ? b("sweep-nav", "Next", { cls: "primary", v: 1 }) : b("sweep-finish", "Add to inbox", { cls: "primary", icon: "inbox" })}</div>`);
    const f = $("#modalWrap [data-sw]"); if (f) f.focus();
  }
  DO["sweep-nav"] = (el) => { sweepHarvest(); SW.i = Math.max(0, Math.min(SWEEP.length - 1, SW.i + +el.dataset.v)); renderSweep(); };
  DO["sweep-finish"] = () => {
    sweepHarvest(); const by = {};
    SWEEP.forEach((a, i) => a.prompts.forEach((p, j) => sweepLines(SW.vals[`${i}-${j}`]).forEach(line => {
      const t = quickAdd(line, { status: "inbox" }, { silent: true });
      if (t) by[a.area] = (by[a.area] || 0) + 1;
    })));
    SW.made = by; renderSweep();
  };
  DO["sweep-process"] = () => { closeModal(); startClarify(); };

  /* ---------- 6. PASTE LIST / BRAIN DUMP ---------- */
  let BD = null;
  /** Mindwtr paste rule: any blank line → one task (lines joined); otherwise one task per non-blank line. */
  function pasteSplit(text) {
    const t = String(text || "").replace(/\r\n?/g, "\n").replace(/^\s*\n|\n\s*$/g, "");
    const lines = t.split("\n").map(l => l.trim());
    if (!lines.some(Boolean)) return { single: false, items: [] };
    if (lines.some(l => !l)) return { single: true, items: [lines.filter(Boolean).join(" ")] };
    return { single: false, items: lines.filter(Boolean) };
  }
  /** Open Paste a list: a text box (or a .txt file) whose lines become tasks, or one task when the text has a blank line, with a live hint, Add each line and Sort it out with AI. */
  function openDump() {
    BD = { preview: null, source: null };
    mShow("dump", `<h2>${esc(I7s("Paste a list"))}</h2><p class="sub">${esc(I7s("Paste a list or type everything on your mind. With no blank lines, each line becomes its own task; if the text has a blank line, it's kept as one task. Quick-add syntax works on each line."))}</p>
      <div class="stack"><textarea class="ctl" id="flBdText" style="min-height:170px;font:inherit" aria-label="${esc(I7s("List to add"))}" placeholder="${esc(I7("bdPh", "Call plumber about the leak tomorrow\nBuy a birthday gift for Ana\nMaybe learn Spanish"))}"></textarea>
      <div class="fl-hint" id="flBdHint">${esc(I7s("Nothing to add yet."))}</div>
      <div id="flBdOut"></div>
      <div class="row-btns" id="flBdBtns" style="margin-top:0"><label class="btn" style="margin-right:auto;cursor:pointer">${ic("note")}${esc(I7s("Import .txt file"))}<input type="file" accept=".txt,text/plain" hidden data-act-change="fl-change" data-do="bd-file"></label><button type="button" class="btn" data-act="close-modal">Cancel</button>${b("bd-lines", "Add each line", { id: "x", attrs: ' id="flBdAdd"' })}${CAP.sample ? b("bd-ai", "Sort it out with AI", { cls: "primary", icon: "spark" }) : ""}</div></div>`);
    const ta = $("#flBdText");
    if (ta) { ta.focus(); ta.addEventListener("input", bdHint); }
  }
  /** Update Paste a list's hint: how many tasks the text adds, or that it becomes one task. */
  function bdHint() {
    const h = $("#flBdHint"); const add = $("#flBdAdd"); if (!h) return;
    const r = pasteSplit(($("#flBdText") || {}).value);
    h.textContent = !r.items.length ? "Nothing to add yet." : r.single ? I7s("This text has a blank line, so it will be added as one task.") : `This adds ${plural(r.items.length, "task")}, one per line.`;
    if (add) add.innerHTML = r.single ? I7s("Add as one task") : r.items.length > 1 ? `Add ${r.items.length} tasks` : "Add each line";
  }
  ACT.braindump = () => openDump();
  /** Add each line as a task through quick add (defaults: Inbox), with one undo toast. → the tasks made. */
  function addLines(items, defaults = { status: "inbox" }) {
    const made = [];
    items.forEach(line => { const t = quickAdd(line, defaults, { silent: true }); if (t) made.push(t); });
    if (made.length) toast(`Added ${plural(made.length, "task")}`, () => made.forEach(t => purgeTask(t.id)));
    return made;
  }
  DO["bd-lines"] = () => {
    const r = pasteSplit(($("#flBdText") || {}).value);
    if (!r.items.length) { toast("Type or paste something first."); return; }
    closeModal(); addLines(r.items);
  };
  /** Show the parsed preview of lines (title and chips, each with a box to leave it out) before adding them. */
  function bdPreview(lines, label) {
    BD.preview = lines;
    $("#flBdOut").innerHTML = `<div class="fl-box"><h4>${esc(label)}</h4><div class="fl-pv">${lines.map((l, i) => { const p = parseQuick(l); return `<label><input type="checkbox" checked data-bd="${i}"><span><span>${esc(p.title || l)}</span><span class="qa-preview">${previewChips(p)}</span></span></label>`; }).join("")}</div></div>`;
    $("#flBdBtns").innerHTML = `<button type="button" class="btn" data-act="close-modal">Cancel</button>${b("bd-add", `Add selected`, { cls: "primary", icon: "plus" })}`;
  }
  DO["bd-add"] = () => {
    const pick = $$("#modalWrap [data-bd]").filter(x => x.checked).map(x => BD.preview[+x.dataset.bd]);
    if (!pick.length) { toast("Select at least one task."); return; }
    closeModal(); addLines(pick);
  };
  DO["bd-file"] = async (el) => {
    const f = el.files && el.files[0]; if (!f) return;
    const text = await f.text(); el.value = "";
    const lines = text.replace(/\r\n?/g, "\n").split("\n").map(l => l.trim()).filter(Boolean).slice(0, 500);
    if (!lines.length) { toast("That file has no lines to add."); return; }
    bdPreview(lines, `${plural(lines.length, "task")} from ${f.name}`);
  };
  DO["bd-ai"] = async (el) => {
    const text = (($("#flBdText") || {}).value || "").trim(); if (!text) { toast("Type or paste something first."); return; }
    el.disabled = true; el.innerHTML = `${ic("spark")}Thinking…`;
    const mode = S.settings.quickAddMode || "mindwtr";
    const help = (typeof QuickAdd !== "undefined" && QuickAdd.help ? QuickAdd.help(mode) : []).map(([a, c]) => `- ${a}: ${c}`).join("\n");
    const prompt = `Turn this brain dump into separate tasks for a GTD task manager. Write each task as one line of quick-add text in the "${mode}" syntax below, adding tokens only when the text clearly implies them. Phrase each action so it starts with a verb. Merge duplicates. Reply with only a JSON array of strings.
Syntax:
${help || "- plain text titles"}
Existing projects: ${activeProjects().map(p => p.name).join(", ") || "none"}
Existing contexts: ${(S.settings.contexts || []).join(", ")}
People: ${(S.settings.people || []).map(p => p.name).join(", ") || "none"}

Brain dump:
${text.slice(0, 6000)}`;
    try {
      const arr = await CAP.sample.json(prompt, { modelTier: "default" });
      const lines = (Array.isArray(arr) ? arr : []).filter(x => typeof x === "string" && x.trim()).map(x => x.trim()).slice(0, 60);
      if (!lines.length) throw { code: "empty" };
      bdPreview(lines, I7s("Check the tasks to add"));
    } catch (e) { aiErr(e); if (el.isConnected) { el.disabled = false; el.innerHTML = `${ic("spark")}Sort it out with AI`; } }
  };

  /* ---------- 7. SETTINGS ---------- */
  const getK = (k, def) => { const v = k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), S.settings); return v === undefined ? def : v; };
  /** Set a dotted settings key ("a.b.c") in S.settings, copying each object on the way (not saved). */
  function setK(k, v) {
    const parts = k.split("."); let o = S.settings;
    for (let i = 0; i < parts.length - 1; i++) { o[parts[i]] = Object.assign({}, o[parts[i]] || {}); o = o[parts[i]]; }
    o[parts[parts.length - 1]] = v;
  }
  /** A Settings switch for dotted key k (data-do="set", boolean), with an optional sub-line. */
  const swc = (k, label, sub, def = false) => `<label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="bool" ${getK(k, def) ? "checked" : ""}><span>${I7h(label)}${sub ? `<div class="sub">${I7h(sub)}</div>` : ""}</span></label>`;
  /** A Settings select for dotted key k, its options [[value, label]], typed str / num / bool. */
  const selc = (k, label, opts, type = "str", def) => { const cur = getK(k, def); return `<label>${I7h(label)}<select class="ctl" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="${type}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(I7s(l))}</option>`).join("")}</select></label>`; };
  /** A Settings number field for dotted key k, between min and max. */
  const numc = (k, label, min, max, def) => `<label>${I7h(label)}<input class="ctl" type="number" min="${min}" max="${max}" value="${esc(getK(k, def) ?? "")}" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="num" data-min="${min}" data-max="${max}" style="max-width:140px"></label>`;
  /** A Settings time field for dotted key k (empty means none). */
  const timec = (k, label) => `<label>${I7h(label)}<input class="ctl" type="time" value="${esc(getK(k, "") || "")}" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="strnull" style="max-width:160px"></label>`;
  /* Settings is a routed page (#settings/<category>): category list on the left (a drill-in list on phones), sections on the right.
     Sections keep their ids; SEC_CAT maps each id (including SETTINGS_SECTIONS from other modules) to a category; unknown ids go to General. */
  const secBox = (id, title, body) => `<section class="fl-sec st-sec" data-sec="${id}"><h3>${title}</h3><div class="stack">${body}</div></section>`;
  const SETTINGS_CATS = [["general", "sliders"], ["choices", "gear"], ["appearance", "sun"], ["quickadd", "plus"], ["focus", "focus"], ["reminders", "bell"], ["time", "clock"], ["calendar", "cal"], ["sync", "repeat"], ["integrations", "link"], ["ai", "spark"], ["data", "archive"], ["keyboard", "list"], ["about", "note"]];
  const SEC_CAT = { home: "general", prio: "general", manage: "general", look: "appearance", appearance: "appearance", sidebar: "appearance", qa: "quickadd", focus: "focus", clarify: "focus", goal: "focus",
    rem: "reminders", pomo: "time", sp: "time", cal: "calendar", gcal: "calendar", sync: "sync", native: "sync", integrations: "integrations", email: "integrations", ai: "ai",
    life: "data", data: "data", import: "data", keys: "keyboard", about: "about", cho: "choices" };
  window.SETTINGS_CATEGORY_OF = SEC_CAT;
  const catOf = id => SETTINGS_CATS.some(c => c[0] === SEC_CAT[id]) ? SEC_CAT[id] : "general";
  const isSettingsRoute = () => /^settings(\/|$)/.test(S.route || "") && !S.search;
  const CAT_ALIAS = { import: "data", export: "data", backup: "data" }; // #settings/import etc. (js/io/import-ui.js) open Data
  const routeCat = () => { const c0 = String(S.route || "").split("/")[1]; const c = CAT_ALIAS[c0] || c0; return SETTINGS_CATS.some(x => x[0] === c) ? c : null; };
  ROUTES.push(route => /^settings(\/|$)/.test(route) ? { kind: "settings", title: L("settings.title"), sub: L("settings.sub"), noQuickAdd: true, headKey: route } : null);
  const QA_EX = {
    trellis: "Call Ana fri 3pm @phone +work #Launch p2",
    mindwtr: "Call Ana @phone #work +Launch /due:friday /priority:high",
    vikunja: "Call Ana friday at 15:00 *work +Launch !3",
    todoist: "Call Ana friday 3pm @work #Launch p2",
    ticktick: "Call Ana friday 3pm-4pm #work ~Launch !high", // js/tasks/todoist-ticktick-extras.js
    superprod: "Call Ana @friday 15:00 #work +Launch p2 30m",
  };
  const qaEx = m => (typeof W9A !== "undefined" && W9A.qaExample ? W9A.qaExample(QA_EX[m]) : QA_EX[m]); // localised example title (js/i18n/leftovers.js)
  /** A file picker button that runs data-do=doName on change (accept, multiple). */
  const fileBtn = (doName, label, accept, multi) => `<label class="btn" style="cursor:pointer">${ic("note")}${label}<input type="file" hidden accept="${accept}" ${multi ? "multiple" : ""} data-act-change="fl-change" data-do="${doName}"></label>`;
  /** HTML of the settings sections in one category (all categories when `only` is empty), in display order. */
  function settingsSections(only) {
    const st = S.settings; const o = () => false; const want = id => !only || catOf(id) === only;
    const sec = (id, title, body) => want(id) ? secBox(id, title, body) : "";
    let h = "";
    const mode = st.quickAddMode || "mindwtr";
    const exChips = m => { if (typeof QuickAdd === "undefined") return ""; try { const p = QuickAdd.parse(qaEx(m), Object.assign(qaOpts(), { mode: m })); return `<span class="qa-preview" style="display:inline-flex;flex-wrap:wrap;gap:4px;margin-left:6px">${previewChips(p)}</span>`; } catch (e) { return ""; } };
    const pomo = st.pomo || {}; const preset = pomo.preset || `${pomo.work || 25}/${pomo.brk || 5}`;
    const examples = liveTasks().filter(t => (t.tags || []).includes("example")).length;
    const homeOpts = [["focus", L("nav.focus")], ["inbox", L("nav.inbox")], ["next", L("nav.next")], ["myday", L("nav.myday")], ["today", L("nav.today")], ["calendar", L("nav.calendar")]];
    if (want("home")) h += sec("home", esc(L("settings.home")), `<div class="fl-grid">${selc("homeRoute", L("settings.homeRoute"), homeOpts.concat(homeOpts.some(x => x[0] === st.homeRoute) || !st.homeRoute ? [] : [[st.homeRoute, (routeMeta(st.homeRoute) || {}).title || st.homeRoute]]), "str", "focus")}</div>`);
    if (want("look")) h += sec("look", esc(L("settings.theme")), themeHTML());
    if (want("keys")) h += sec("keys", esc(L("settings.keys")), `<div class="fl-grid">${selc("keyPreset", L("settings.keyPreset"), [["standard", L("settings.keyStandard")], ["vim", L("settings.keyVim")], ["emacs", L("settings.keyEmacs")]].concat(typeof KEY_PRESET_LABELS !== "undefined" ? KEY_PRESET_IDS.filter(k => !["standard", "vim", "emacs"].includes(k)).map(k => [k, KEY_PRESET_LABELS[k] || k]) : []), "str", "standard")}</div><div><button type="button" class="btn" data-act="help">${ic("list")}${esc(L("settings.keyShow"))}</button></div>`);
    if (want("about")) h += sec("about", esc(L("settings.about")), aboutHTML());
    h += sec("qa", esc(L("settings.qa")), `<div class="fl-field">Syntax style${["mindwtr", "trellis", "vikunja", "todoist", "ticktick", "superprod"].map(m => `<label class="switch" style="margin-top:4px"><input type="radio" name="flQaMode" value="${m}" ${mode === m ? "checked" : ""} data-act-change="fl-change" data-do="set" data-k="quickAddMode" data-type="str"><span>${m === "superprod" ? "Super Productivity" : m[0].toUpperCase() + m.slice(1)}<div class="fl-ex">${esc(qaEx(m))}</div>${mode === m ? exChips(m) : ""}</span></label>`).join("")}</div>
      ${swc("detectDates", "Detect natural dates", "Words like “tomorrow” or “next fri 3pm” set the date.", true)}
      ${swc("cleanDates", "Clean up date text", "Remove recognised date words from the title.", true)}
      ${timec("defaultDueTime", "Default due time (leave empty for date-only)")}`, o("qa"));
    h += sec("prio", esc(L("settings.prio")), `${swc("priorities", "Show priorities", "Priority flags on tasks and in sorting.", true)}${swc("estimates", esc(L("settings.estimates")), esc(L("settings.estimatesSub")), true)}
      <div class="fl-grid">${selc("priorityStyle", "Style", [["todoist", "Todoist (P1–P4)"], ["mindwtr", "Mindwtr (Low–Urgent)"], ["vikunja", "Vikunja (1–5)"]])}
      ${selc("minPriorityBadge", "Show the badge from", [[1, "Low and up"], [2, "Medium and up"], [3, "High and up"], [4, "Urgent and up"]], "num", 1)}</div>`, o("prio"));
    h += sec("focus", esc(L("settings.focus")), `<div class="fl-grid">${numc("focusLimit", "Today's Focus limit", 1, 20, 5)}</div>
      ${swc("includeStartingToday", "Include tasks starting today in Today", "", true)}
      ${swc("includeFocusStep", "Include the Focus step in Daily Review", "", true)}${rvCtxSw()}`, o("focus"));
    const cs = steps();
    h += sec("clarify", esc(L("settings.clarify")), `<div class="fl-field">Mode<span class="seg">${[["guided", "Guided"], ["quick", "Quick"]].map(([v, l]) => `<button type="button" class="${(st.clarifyMode || "guided") === v ? "on" : ""}" data-act="fl" data-do="set-btn" data-k="clarifyMode" data-v="${v}">${l}</button>`).join("")}</span><div class="sub" style="margin-top:4px">Guided walks through each GTD question; Quick shows one compact screen.</div></div>
      ${[["twoMin", "Show the 2-minute question"], ["projectEarly", "Ask “More than one step?” early"], ["contexts", "Pick contexts and tags"], ["schedule", "Offer scheduling (start later, due dates)"], ["reference", "Offer Reference"]].map(([k, l]) => `<label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="clarifySteps.${k}" data-type="bool" ${cs[k] ? "checked" : ""}><span>${l}</span></label>`).join("")}`, o("clarify"));
    h += sec("life", esc(L("settings.life")), `<div class="fl-grid">${selc("autoArchiveDays", "Archive done tasks after", [["", "Never"], [1, "1 day"], [3, "3 days"], [7, "7 days"], [14, "14 days"], [30, "30 days"]], "numnull", 7)}
      ${numc("trashDays", "Keep trash for (days)", 1, 365, 90)}
      ${selc("archiveRetentionDays", "Delete archived tasks after", [["", "Never"], [30, "30 days"], [90, "90 days"], [180, "180 days"], [365, "1 year"]], "numnull", null)}</div>`, o("life"));
    const dg = st.digests || {};
    h += sec("rem", esc(L("settings.rem")), `${swc("remindAtStart", "Remind at a timed start", "", true)}${swc("remindAtDue", "Remind at a timed due date", "", true)}${swc("sound", "Play a chime", "", true)}
      ${swc("gcal", "Add reminders to Google Calendar", "New and changed reminders create calendar events.", false)}
      ${st.gcal && typeof gcalSyncAll === "function" ? `<div>${b("gcal-sync", "Sync existing reminders", { cls: "sm", icon: "cal" })}</div>` : ""}
      <div class="fl-grid">${timec("digests.morning", "Morning briefing")}${timec("digests.evening", "Evening review")}
      ${selc("digests.weeklyDay", "Weekly review reminder", [["", "Off"], [0, "Sunday"], [1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"]], "str", dg.weeklyDay ?? "")}
      ${dg.weeklyDay !== "" && dg.weeklyDay != null ? timec("digests.weeklyTime", "Weekly reminder time") : ""}</div>`, o("rem"));
    h += sec("pomo", esc(L("settings.pomo")), `${swc("pomo.enabled", "Enable the focus timer", "", true)}${swc("pomo.link", L("pomo.linkSetting"), L("pomo.linkSettingSub"), true)}${swc("pomo.alert", L("pomo.alertSetting"), L("pomo.alertSettingSub"), true)}
      <div class="fl-field">Work / break minutes<span class="seg">${["15/3", "25/5", "50/10", "custom"].map(v => `<button type="button" class="${preset === v ? "on" : ""}" data-act="fl" data-do="pomo" data-v="${v}">${v === "custom" ? "Custom" : v.replace("/", " / ")}</button>`).join("")}</span></div>
      ${preset === "custom" ? `<div class="fl-grid">${numc("pomo.custom.work", "Work minutes", 5, 180, 45)}${numc("pomo.custom.brk", "Break minutes", 1, 60, 10)}</div>` : ""}`, o("pomo"));
    h += sec("cal", esc(L("settings.cal")), `${swc("showFutureRecurrence", "Show future occurrences of repeating tasks", "", true)}
      <div class="fl-grid">${selc("weekStart", "Week starts on", [[1, "Monday"], [0, "Sunday"], [6, "Saturday"]], "num", 1)}</div>`, o("cal"));
    h += sec("manage", esc(L("settings.manage")), `<p class="muted" style="margin:0">Rename, merge, colour and delete them on their own pages.</p><div class="fl-inline"><button type="button" class="btn" data-act="nav" data-route="contexts">${ic("at")}Contexts &amp; tags</button><button type="button" class="btn" data-act="nav" data-route="people">${ic("people")}People</button><button type="button" class="btn" data-act="nav" data-route="projects">${ic("area")}${esc(L("settings.manageAreas"))}</button><button type="button" class="btn" data-act="nav" data-route="someday">${ic("someday")}${esc(L("settings.manageSomeday"))}</button></div>`, o("manage"));
    h += sec("goal", esc(L("settings.goal")), `<div class="fl-grid">${numc("dailyGoal", "Tasks completed per day", 1, 100, 5)}</div>`, o("goal"));
    h += sec("data", esc(L("settings.data")), `<div class="fl-inline">${b("export-json", "Export backup (JSON)", { icon: "archive" })}${fileBtn("restore-file", "Restore from backup", ".json,application/json")}</div>
      <p class="muted" style="margin:0;font-size:12px">Restore checks the file first, then lets you replace your data or merge it in. You can undo right after.</p>
      ${examples ? `<div>${U().confirm === "rm-examples" ? b("rm-examples", `Confirm: remove ${plural(examples, "example task")}`, { cls: "danger", icon: "trash" }) : b("rm-examples", "Remove example tasks", { icon: "trash" })}</div>` : `<div>${b("load-examples", "Load example tasks", { icon: "plus" })}</div>`}`, o("data"));
    h += sec("import", esc(L("settings.import")), `<p class="muted" style="margin:0;font-size:12px">Every import shows a preview with counts and warnings first, and can be undone afterwards.</p>
      <div class="fl-inline">${fileBtn("imp-todoist", "Todoist CSV or ZIP", ".csv,.zip,text/csv,application/zip", true)}${fileBtn("imp-ticktick", "TickTick CSV or ZIP", ".csv,.zip,text/csv,application/zip")}${fileBtn("imp-mindwtr", "Mindwtr CSV", ".csv,text/csv")}${fileBtn("imp-generic", "Other CSV…", ".csv,.tsv,.txt,text/csv")}${fileBtn("imp-dgt", "DGT GTD (JSON or ZIP)", ".json,.zip,application/json,application/zip")}</div>
      <p class="muted" style="margin:0;font-size:12px">Todoist: choose a backup ZIP, or one or more “Export as CSV” files (one per project). ZIP backups from TickTick and DGT GTD work too; they are unpacked on this device.</p>
      <div>${b("export-mwcsv", "Export Mindwtr CSV", { icon: "table" })}</div>`, o("import"));
    if (typeof Integrations !== "undefined" && Integrations.settingsHTML) h += sec("integrations", esc(L("settings.integrations")), Integrations.settingsHTML(), o("integrations"));
    if (typeof spSettingsHTML === "function") h += sec("sp", esc(L("settings.sp")), spSettingsHTML(), o("sp"));
    if (typeof SETTINGS_SECTIONS !== "undefined") SETTINGS_SECTIONS.forEach(x => { if (!want(x.id) || !lazyShown(x)) return; try { h += sec(x.id, esc(x.title()), x.html()); } catch (e) { console.error(e); } });
    if (want("sidebar")) h += sec("sidebar", esc(L("settings.sidebar")), sidebarHTML());
    return h;
  }
  /** Settings → Theme (System / Light / Dark) as a radio group. */
  function themeHTML() {
    const cur = lpGet("theme", "system");
    return `<div class="fl-field">${esc(L("settings.themeLabel"))}<span class="seg theme-seg" role="radiogroup" aria-label="${esc(L("settings.themeLabel"))}">${[["system", L("settings.themeSystem")], ["light", L("settings.themeLight")], ["dark", L("settings.themeDark")]].map(([v, l]) => `<button type="button" role="radio" aria-checked="${cur === v}" class="${cur === v ? "on" : ""}" data-act="set-theme" data-v="${v}">${esc(l)}</button>`).join("")}</span><div class="sub" style="margin-top:4px">${esc(L("settings.themeSub"))}</div></div>${typeof paletteHTML === "function" ? paletteHTML() : ""}`;
  }
  /** Settings → Sidebar: a switch per sidebar entry to show or hide it (navCatalog / navHidden). */
  function sidebarHTML() {
    if (typeof navCatalog !== "function") return "";
    const cat = navCatalog(); const hid = navHidden();
    const keys = [...cat.groups.top, ...cat.groups.lists, ...(cat.groups.smart || []), ...cat.groups.organize, ...(cat.groups.work || []), ...cat.groups.extras].filter(k => cat.items[k] && !cat.items[k].fixed);
    const slot = lpGet("tabSlot", "review");
    const slotKeys = Object.keys(cat.items).filter(k => !["inbox", "focus"].includes(k));
    const slotHTML = `<label class="fl-field">${esc(L("settings.tabSlot"))}<select class="ctl" data-act-change="tab-slot" style="max-width:240px">${slotKeys.map(k => `<option value="${esc(k)}" ${slot === k ? "selected" : ""}>${esc(cat.items[k].label)}</option>`).join("")}</select><span class="sub">${esc(L("settings.tabSlotSub"))}</span></label>`;
    return slotHTML + `<p class="muted" style="margin:0;font-size:12px">${esc(L("settings.sidebarSub"))}</p><div class="st-check">${keys.map(k => `<label class="switch"><input type="checkbox" data-act-change="nav-hide" data-v="${esc(k)}" ${hid.includes(k) ? "" : "checked"}><span>${esc(cat.items[k].label)}</span></label>`).join("")}</div>${typeof smartNavSettingsHTML === "function" ? smartNavSettingsHTML(cat) : ""}`;
  }
  ACT["tab-slot"] = el => { lpSet("tabSlot", el.value === "review" ? null : el.value); if (typeof renderTabbar === "function") renderTabbar(); };
  ACT["nav-hide"] = el => { const k = el.dataset.v; const hid = navHidden().filter(x => x !== k); if (!el.checked) hid.push(k); lpSet("navHidden", hid.length ? hid : null); renderSide(); };
  /** Settings → About: the version (and a check for a newer release), where the data is kept, the task count, keyboard shortcuts, diagnostics to copy, backup and report links. */
  function aboutHTML() {
    const b = window.TRELLIS_BUILD || {};
    const store = S.mode === "db" ? L("shell.synced") : S.mode === "device" ? L("shell.device") : S.mode === "local" ? L("shell.local") : L("shell.opening");
    const ver = b.version || (typeof TRELLIS_VERSION !== "undefined" ? TRELLIS_VERSION : "");
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null; const native = !!(P && P.env && P.env().app);
    const up = U().update;
    const upd = native ? `<button type="button" class="btn" data-act="about-update" ${up === "busy" ? "disabled" : ""}>${ic("review")}${esc(LX("settings.aboutCheck", "Check for updates"))}</button>`
      : `<a class="btn" href="${RELEASES_URL}" target="_blank" rel="noopener">${ic("review")}${esc(LX("settings.aboutReleases", "Releases and updates"))}</a>`;
    const upMsg = up && up !== "busy" ? `<p class="muted about-upd" role="status" style="margin:0;font-size:13px">${up.error ? esc(LX("settings.aboutCheckFail", "Couldn't check for updates: {msg}", { msg: up.error })) : up.newer ? `${esc(LX("settings.aboutNewer", "Version {v} is available.", { v: up.latest }))} <a href="${esc(up.url || RELEASES_URL)}" target="_blank" rel="noopener">${esc(LX("settings.aboutGet", "Get it"))}</a>` : esc(LX("settings.aboutLatest", "You have the latest version ({v}).", { v: ver }))}</p>` : "";
    return `<div class="px-kv"><span>${esc(L("settings.aboutApp"))}</span><b>Trellis Tasks</b><span>${esc(LX("settings.aboutVersion", "Version"))}</span><b class="mono about-ver">${esc(ver || "unknown")}</b><span>${esc(L("settings.aboutStorage"))}</span><b>${esc(store)}</b><span>${esc(L("settings.aboutTasks"))}</span><b>${all().length}</b></div>
      <p class="muted" style="margin:0;font-size:13px">${esc(L("settings.aboutText"))}</p><div class="fl-inline"><button type="button" class="btn" data-act="help">${ic("list")}${esc(L("settings.keyShow"))}</button>${ACT["px-diag"] ? `<button type="button" class="btn" data-act="px-diag" title="${esc(L("diag.sub"))}">${ic("copy")}${esc(L("diag.copy"))}</button>` : ""}<button type="button" class="btn" data-act="nav" data-route="settings/data">${ic("archive")}${esc(L("settings.aboutBackup"))}</button></div>
      <div class="fl-inline"><a class="btn about-issue" href="${ISSUES_URL}" target="_blank" rel="noopener">${ic("note")}${esc(LX("settings.aboutReport", "Report a problem"))}</a>${upd}</div>${upMsg}`;
  }
  const ISSUES_URL = "https://github.com/walshd1/trellis/issues", RELEASES_URL = "https://github.com/walshd1/trellis/releases";
  ACT["about-update"] = async () => {
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null; if (!P || !P.checkForUpdates) return;
    U().update = "busy"; refreshPage();
    try { U().update = await P.checkForUpdates(); } catch (e) { U().update = { error: (e && e.message) || String(e) }; }
    refreshPage();
  };
  /** The Settings page: the category list and the open category's sections (SETTINGS_SECTIONS filed under it by SETTINGS_CATEGORY_OF). */
  function settingsPage() {
    const cat = routeCat(); const shown = cat || "general";
    const label = c => L("settings.cat." + c);
    const nav = SETTINGS_CATS.map(([c, icon]) => `<button type="button" class="nav ${cat ? (c === cat ? "on" : "") : (c === "general" ? "on desk-on" : "")}" data-act="nav" data-route="settings/${c}" ${c === shown ? 'aria-current="page"' : ""}>${ic(icon)}<span class="t">${esc(label(c))}</span></button>`).join("");
    const secs = settingsSections(shown);
    return `<div class="st-page ${cat ? "has-cat" : ""}"><nav class="st-cats" aria-label="${esc(L("settings.cats"))}">${nav}</nav>
      <div class="st-pane" data-cat="${shown}" ${shown === "sync" ? 'data-flm="settings"' : ""}><button type="button" class="btn sm st-back" data-act="nav" data-route="settings">${ic("back")}${esc(L("settings.allSettings"))}</button><h2>${esc(label(shown))}</h2>${secs || `<p class="muted">${esc(L("settings.empty"))}</p>`}</div></div>`;
  }
  BODY.settings = () => settingsPage();
  function openSettings() { if (isSettingsRoute()) renderBody(); else go("settings"); }
  const refreshPage = () => { if (isSettingsRoute()) renderBody(); };
  ACT.settings = () => { U().confirm = null; go("settings"); };
  /* Async redraws of Settings wait while a field is being typed into, a choice in a form is not submitted yet, or a file
     picker is open (CONTRACT.md section 5, window.refreshSettings). */
  let typedIn = null, picked = null, picking = null, heldOn = "";
  const pickable = t => t && t.closest && t.closest("#viewBody") && (t.tagName === "SELECT" || /^(checkbox|radio|file)$/.test(t.type));
  const onCap = (n, f) => document.addEventListener(n, f, true);
  onCap("input", e => { const t = e.target; typedIn = t && t.closest && t.closest("#viewBody") ? t : null; });
  onCap("change", e => { const t = e.target; typedIn = null; if (t === picking) picking = null; if (pickable(t) && !t.dataset.actChange && t.closest("form[data-form]")) { picked = t.closest("form"); heldOn = S.route; } });
  ["submit", "reset"].forEach(n => onCap(n, e => { if (n === "submit") typedIn = null; if (e.target === picked) picked = null; }));
  onCap("click", e => { const t = e.target; if (pickable(t) && t.type === "file") { picking = t; heldOn = S.route; } });
  onCap("cancel", e => { if (e.target === picking) picking = null; });
  /** Whether the user is still typing into a Settings field (input since its last change, focus in it or its form): refreshSettings waits then. */
  const midEdit = () => { const ae = document.activeElement; return !!(typedIn && ae && typedIn.isConnected && (ae === typedIn || (ae.form && ae.form === typedIn.form)) && typingIn($("#viewBody"))); };
  const byUser = () => { const e = window.event; return !!(e && /^(click|dbl|submit|reset|input|change|key|pointer|mouse|touch|drop|paste|cut|hash|pop)/.test(e.type)); }; // not a script's load
  const held = () => !byUser() && isSettingsRoute() && S.route === heldOn && ((picked && picked.isConnected) || (picking && picking.isConnected));
  Hooks.on("body:guard", () => { if (!held()) return; bodyDeferred = true; return false; });
  window.refreshSettings = () => {
    if (renderOff) return;
    if (window.event == null && isSettingsRoute() && midEdit()) { bodyDeferred = true; return; }
    refreshPage();
  };
  window.openSettingsAt = id => { U().confirm = null; go("settings/" + catOf(id)); setTimeout(() => { const el = $(`#viewBody [data-sec="${id}"]`); if (el) el.scrollIntoView({ block: "start" }); }, 30); };
  DO["set"] = (el) => {
    const k = el.dataset.k, ty = el.dataset.type; let v;
    if (ty === "bool") v = el.checked;
    else if (ty === "num") { v = Number(el.value); if (!Number.isFinite(v) || el.value === "") v = Number(el.dataset.min || 0) || getK(k, 0); if (el.dataset.min) v = Math.max(+el.dataset.min, v); if (el.dataset.max) v = Math.min(+el.dataset.max, v); }
    else if (ty === "numnull") v = el.value === "" ? null : Number(el.value);
    else if (ty === "strnull") v = el.value || null;
    else v = el.value;
    // Mindwtr: turning on (or shortening) archive retention asks first, listing what would be deleted (js/io/recovery-snapshots.js).
    if (k === "archiveRetentionDays" && typeof confirmRetention === "function" && confirmRetention(v)) { refreshPage(); return; }
    setK(k, v);
    if (k === "quickAddMode") S.settings.quickAddModeChosen = true; // an explicit choice is never migrated (core.js migrateQuickAddMode)
    if (k === "trashDays") S.settings.trashDaysSet = true; // an explicit choice is never migrated to a new default
    if (k === "pomo.custom.work" || k === "pomo.custom.brk") { const p = S.settings.pomo; if (p.preset === "custom") { p.work = p.custom.work; p.brk = p.custom.brk; } }
    saveSettings();
    if (/^(autoArchiveDays|trashDays|archiveRetentionDays)$/.test(k) && typeof sweep === "function") sweep();
    headKey = null;
    refreshPage();
  };
  DO["set-btn"] = (el) => { setK(el.dataset.k, el.dataset.v); saveSettings(); refreshPage(); };
  DO["pomo"] = (el) => {
    const v = el.dataset.v; const p = Object.assign({ enabled: true, work: 25, brk: 5, custom: { work: 45, brk: 10 } }, S.settings.pomo || {});
    p.preset = v;
    if (v === "custom") { p.work = (p.custom || {}).work || 45; p.brk = (p.custom || {}).brk || 10; } else { const [w, r] = v.split("/").map(Number); p.work = w; p.brk = r; }
    S.settings.pomo = p; saveSettings(); refreshPage();
  };
  DO["gcal-sync"] = (el) => { if (typeof gcalSyncAll === "function") gcalSyncAll(el); };

  /* ---------- data: export / restore ---------- */
  const spx = d => (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(d) : d); // shared spaces only when chosen (js/spaces/spaces.js)
  const exportObj = () => { const d = spx(allWorkspacesData()); return { version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }; }; // every workspace (js/projects/workspaces.js)
  /** Save an export: claude.ai's downloads capability, else (outside claude.ai: browser, PWA, apps, file://) a download link
   *  (saveDownload), else a box to copy the text from. A failed claude.ai save toasts; a failed link opens the copy box. */
  function deliver(filename, data, type) {
    const cap = !!(CAP.downloads && CAP.downloads.save);
    if (cap || !(window.claude && window.claude.use)) return void saveDownload(filename, data, type).then(ok => (ok ? toast(I7("t.Saved", "Saved {filename}", { filename })) : cap ? toast("The file wasn't saved.") : copyBox(filename, data)));
    copyBox(filename, data);
  }
  /** The copy box: the export's text to select and save by hand, where nothing can download. */
  function copyBox(filename, data) {
    mShow("export", `<h2>${esc(I7s("Copy your export"))}</h2><p class="sub">${esc(I7s("Downloads aren't available on this page, so copy the text below and save it as"))} <span class="mono">${esc(filename)}</span>.</p>
      <textarea class="ctl mono" id="flExportText" readonly style="min-height:220px;font-size:12px">${esc(data)}</textarea>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">Close</button>${b("copy-export", "Copy text", { cls: "primary", icon: "copy" })}</div>`);
  }
  DO["copy-export"] = () => {
    const ta = $("#flExportText"); if (!ta) return;
    const fallback = () => { ta.focus(); ta.select(); toast("Text selected. Press Ctrl+C (or Cmd+C) to copy."); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(() => toast("Copied"), fallback); else fallback();
  };
  DO["export-json"] = () => deliver(`trellis-backup-${T0()}.json`, JSON.stringify(exportObj(), null, 2), "application/json");
  DO["export-mwcsv"] = async () => {
    await Lazy.use("importers"); // Importers (js/io/importers.js)
    const d = spx(allWorkspacesData()); // every workspace
    const csv = Importers.toMindwtrCSV({ tasks: d.tasks.filter(t => !t.deletedAt), projects: d.projects.filter(p => !p.deletedAt), areas: d.areas || [] });
    deliver(`trellis-mindwtr-${T0()}.csv`, csv, "text/csv");
  };
  const FL = { snapshot: null, restore: null, plan: null, lastImport: null, csv: null };
  function replaceState(tasks, projects, settings) { return Store.withOrigin("restore", () => replaceStateNow(tasks, projects, settings)); } // js/core/store.js origin
  /** Replace all data with a backup's tasks, projects and settings (other workspaces' records kept): records the backup lacks are deleted, then everything is saved, migrated and drawn. */
  function replaceStateNow(tasks, projects, settings) {
    tasks = keepOtherWorkspaces("tasks", tasks); projects = keepOtherWorkspaces("projects", projects); settings = keepOtherWorkspaces("settings", settings);
    ownRecords(S.tasks).forEach(t => { if (!tasks[t.id]) persistTask(t, true); }); // every workspace: a full backup replaces them all
    ownRecords(S.projects).forEach(p => { if (!projects[p.id]) persistProject(p, true); });
    Store.replaceAll({ tasks, projects, settings });
    Object.values(tasks).forEach(t => persistTask(t)); Object.values(projects).forEach(p => persistProject(p));
    if (typeof migrateIfNeeded === "function") migrateIfNeeded();
    persistSettings(); headKey = null; scheduleRender();
  }
  const byId = list => { const o = {}; (list || []).forEach(x => { o[x.id] = x; }); return o; };
  /* A restore must win over deletes made elsewhere: a task or page purged on another device after the backup leaves a
     sync tombstone newer than the backup's copy, which would delete the restored record again at the next sync. Restored
     records get a fresh updatedAt (so they are the newest operation everywhere) and this device forgets its own
     tombstones for them. */
  function freshen(...maps) {
    const now = Date.now(); const ids = [];
    maps.forEach(m => Object.keys(m || {}).forEach(id => { const r = m[id]; if (r && typeof r === "object") { r.updatedAt = Math.max(now, Number(r.updatedAt) || 0); ids.push(id); } }));
    const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null; const tb = TS && TS.meta.get("tombstones", null);
    if (tb && ids.some(id => id in tb)) { const o = Object.assign({}, tb); ids.forEach(id => { delete o[id]; }); TS.meta.set("tombstones", o); }
  }
  DO["restore-file"] = async (el) => {
    const f = el.files && el.files[0]; if (!f) return;
    const text = await f.text(); el.value = "";
    await Lazy.use("importers");
    const r = Importers.backup(text);
    if (!r.ok) { mShow("restore", `<h2>${esc(I7s("Can't restore this file"))}</h2><p class="fl-err">${esc(r.error)}</p><p class="sub">${esc(I7s("Your data hasn't changed."))}</p><div class="row-btns">${b("back-settings", "Back to settings")}</div>`); return; }
    FL.restore = r.data; const s = r.summary;
    mShow("restore", `<h2>Restore from backup</h2><p class="sub">${esc(f.name)}${s.exportedAt ? ` · exported ${esc(String(s.exportedAt).slice(0, 10))}` : ""}</p>
      <div class="fl-kpis"><div class="fl-kpi"><b>${s.tasks}</b><span>tasks (${s.doneTasks} done)</span></div><div class="fl-kpi"><b>${s.projects}</b><span>projects</span></div><div class="fl-kpi"><b>${s.areas}</b><span>areas</span></div><div class="fl-kpi" data-w11x="pages"><b>${s.pages || 0}</b><span>${esc(typeof LX === "function" ? LX("w11x.restorePages", "pages") : "pages")}</span></div><div class="fl-kpi" data-w11x="notes"><b>${s.notes || 0}</b><span>${esc(typeof LX === "function" ? LX("w11x.restoreNotes", "notes") : "notes")}</span></div></div>
      ${r.warnings.length ? `<div class="fl-warn">Check before you continue<ul>${r.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
      <p class="sub" style="margin-top:12px"><b>Replace</b> swaps everything on this page for the backup. <b>Merge</b> adds what's missing and keeps the newer copy of anything in both. Either way you can undo right after.</p>
      <div class="row-btns">${b("back-settings", "Cancel")}${b("restore-merge", "Merge")}${b("restore-replace", "Replace my data", { cls: "primary" })}</div>`);
  };
  DO["back-settings"] = () => { closeModal(); if (!isSettingsRoute()) go("settings/data"); };
  /** After a restore: a toast with Undo and a dialog that offers Undo restore. */
  function afterRestore(msg) {
    toast(msg, () => DO["restore-undo"]());
    mShow("restore", `<h2>${esc(msg)}</h2><p class="sub">${esc(I7s("Not what you expected? Undo puts your previous data back."))}</p><div class="row-btns">${b("restore-undo", "Undo restore", { icon: "history" })}<button type="button" class="btn primary" data-act="close-modal">Done</button></div>`);
  }
  DO["restore-replace"] = () => {
    const d = FL.restore; if (!d) return;
    if (typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before restore (replace)"));
    FL.snapshot = clone(Store.snapshot()); // every workspace (js/core/store.js)
    const settings = Object.assign(defaultSettings(), d.settings || clone(S.settings));
    if (Array.isArray(d.areas)) settings.areas = d.areas.filter(a => !a.deletedAt);
    // Document pages (js/notes/pages-store.js) live in S.pages; backups carry them as settings.pages. Replace must put the
    // backup's pages back exactly — the one-time migration would keep newer local copies and skip purged pages.
    const bPages = settings.pages && typeof settings.pages === "object" && window.W9P && W9P.replacePages ? clone(settings.pages) : null;
    if (bPages) settings.pages = {};
    const rTasks = byId(clone(d.tasks)), rProjects = byId(clone(d.projects || []));
    freshen(rTasks, rProjects, bPages);
    replaceState(rTasks, rProjects, settings);
    if (bPages) W9P.replacePages(bPages);
    afterRestore(`Restored ${plural(d.tasks.filter(t => !t.deletedAt).length, "task")} from the backup`);
  };
  DO["restore-merge"] = () => {
    const d = FL.restore; if (!d) return;
    if (typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before restore (merge)"));
    FL.snapshot = clone(Store.snapshot()); // every workspace (js/core/store.js)
    const r = Importers.mergeBackupWithStats(clone(exportObj()), clone(Object.assign({}, d, { settings: undefined })));
    const settings = clone(S.settings); if (Array.isArray(r.data.areas)) settings.areas = r.data.areas;
    replaceState(byId(r.data.tasks), byId(r.data.projects || []), settings);
    // Document pages (slip-box notes included) travel as settings.pages (S.pages since wave 9): merged page by page, newer copy wins
    const bp = d.settings && d.settings.pages && typeof d.settings.pages === "object" && !Array.isArray(d.settings.pages) ? d.settings.pages : Array.isArray(d.pages) ? byId(d.pages) : null;
    const ps = bp && window.W9P && W9P.mergePages ? W9P.mergePages(clone(bp)) : { added: 0, updated: 0 };
    afterRestore(`Merged: ${r.stats.added + ps.added} added, ${r.stats.updated + ps.updated} updated`);
  };
  DO["restore-undo"] = () => {
    const s = FL.snapshot; if (!s) return;
    FL.snapshot = null;
    freshen(s.tasks, s.projects, s.pages); // records the restore removed left tombstones; the undone state must win over them at the next sync
    replaceState(s.tasks, s.projects, s.settings);
    if (s.pages && window.W9P && W9P.replacePages) W9P.replacePages(s.pages); // undo puts document pages back too
    toast("Your previous data is back."); if (modalKind() === "restore") closeModal();
  };

  /* ---------- imports ---------- */
  // ZIP backups (Todoist, TickTick, DGT GTD) are unpacked in the browser (js/io/zip.js); each CSV/JSON entry becomes a file.
  const readFiles = async el => {
    const fs = [...(el.files || [])]; const out = []; el.value = "";
    for (const f of fs) {
      if (/\.zip$/i.test(f.name) && typeof Zip !== "undefined") { try { const inner = await Zip.textFiles(f); out.push(...(inner.length ? inner : [{ name: f.name, text: "", zipError: I7s("That ZIP file has no CSV or JSON files inside.") }])); } catch (e) { out.push({ name: f.name, text: "", zipError: String((e && e.message) || e) }); } }
      else out.push({ name: f.name, text: /\.zip$/i.test(f.name) ? "" : await f.text() });
    }
    if (out.length && typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before import"));
    return out;
  };
  const zipErr = files => (files.find(f => f.zipError) || {}).zipError;
  const pickFile = (files, re) => files.find(f => re.test(f.name) && !f.zipError) || files[0];
  DO["imp-todoist"] = async (el) => {
    const files = await readFiles(el); if (!files.length) return;
    const zerr = zipErr(files); const ok = files.filter(f => !f.zipError);
    if (!ok.length && zerr) return planError("Todoist", zerr);
    await Lazy.use("importers");
    const plan = Importers.todoist(ok, { now: new Date() });
    if (zerr) plan.warnings.unshift(zerr);
    showPlan(plan, "Todoist");
  };
  DO["imp-ticktick"] = async (el) => {
    const f = pickFile(await readFiles(el), /\.csv$/i); if (!f) return;
    if (f.zipError) return planError("TickTick", f.zipError);
    await Lazy.use("importers");
    const plan = Importers.ticktick(f.text, { now: new Date() });
    if (plan.error) return planError("TickTick", plan.error);
    showPlan(plan, "TickTick");
  };
  DO["imp-mindwtr"] = async (el) => {
    const [f] = await readFiles(el); if (!f) return;
    const existingIds = new Set(), existingFingerprints = new Set();
    allWorkspacesData().tasks.forEach(t => { if (!t.importId) return; /* dedupe across every workspace */ (t.importIdKind === "fingerprint" ? existingFingerprints : existingIds).add(t.importId); });
    await Lazy.use("importers");
    const plan = Importers.mindwtrCSV(f.text, { existingIds, existingFingerprints, fileName: f.name });
    if (plan.error) return planError("Mindwtr CSV", plan.error);
    showPlan(plan, "Mindwtr CSV");
  };
  DO["imp-dgt"] = async (el) => {
    const f = pickFile(await readFiles(el), /\.json$/i); if (!f) return;
    if (f.zipError) return planError("DGT GTD", f.zipError);
    const existingIds = new Set(allWorkspacesData().tasks.filter(t => t.importIdKind === "dgt" && t.importId).map(t => t.importId));
    await Lazy.use("importers");
    const plan = Importers.dgtGTD(f.text, { existingIds });
    if (plan.error) return planError("DGT GTD", plan.error);
    showPlan(plan, "DGT GTD");
  };
  /** Show why an import can't run (nothing imported). */
  function planError(src, msg) { mShow("import", `<h2>Can't import from ${esc(src)}</h2><p class="fl-err">${esc(msg)}</p><p class="sub">Nothing was imported.</p><div class="row-btns">${b("back-settings", "Back to settings")}</div>`, { wide: true }); }
  /** Show an import plan for review: counts, a sample of tasks with their projects, warnings, and Import / Cancel. */
  function showPlan(plan, src) {
    FL.plan = { plan, src };
    const c = plan.counts || {};
    const pname = {}; (plan.projects || []).forEach(p => { pname[p.key] = p.name; });
    const sample = (plan.tasks || []).slice(0, 10);
    mShow("import", `<h2>Import from ${esc(src)}</h2><p class="sub">${esc(I7s("Check the preview. Nothing is added until you confirm."))}</p>
      <div class="fl-kpis"><div class="fl-kpi"><b>${c.tasks || 0}</b><span>tasks</span></div><div class="fl-kpi"><b>${c.projects || 0}</b><span>projects</span></div>${c.sections ? `<div class="fl-kpi"><b>${c.sections}</b><span>sections</span></div>` : ""}${c.areas ? `<div class="fl-kpi"><b>${c.areas}</b><span>areas</span></div>` : ""}${c.steps ? `<div class="fl-kpi"><b>${c.steps}</b><span>checklist items</span></div>` : ""}</div>
      ${(plan.warnings || []).length ? `<div class="fl-warn">${plural(plan.warnings.length, "warning")}<ul>${plan.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
      ${sample.length ? `<div class="fl-scroll" style="margin-top:12px"><table class="fl-table"><thead><tr><th>Title</th><th>Project</th><th>Status</th><th>Due</th><th>Tags</th></tr></thead><tbody>${sample.map(t => `<tr><td>${esc(t.title)}</td><td>${esc(pname[t.projectKey] || "")}</td><td>${esc(STATUS[t.status] || t.status)}</td><td>${esc(t.due || "")}</td><td>${esc((t.tags || []).join(", "))}</td></tr>`).join("")}</tbody></table></div>${(plan.tasks || []).length > sample.length ? `<p class="muted" style="font-size:12px">and ${plan.tasks.length - sample.length} more</p>` : ""}` : `<p class="muted">${esc(I7s("No tasks found to import."))}</p>`}
      <div class="row-btns">${b("back-settings", "Cancel")}${b("imp-apply", `Import ${plural(c.tasks || 0, "task")}`, { cls: "primary", disabled: !(c.tasks || 0) })}</div>`, { wide: true });
  }
  /** Turn an importer plan into real projects/tasks. Returns created ids for undo. */
  function applyPlan(plan) {
    const made = { tasks: [], projects: [], areas: [] };
    const areaId = {}, projId = {}, secId = {}, taskId = {};
    S.settings.areas = S.settings.areas || [];
    (plan.areas || []).forEach(a => {
      let ex = visibleAreas().find(x => x.name.toLowerCase() === String(a.name).toLowerCase());
      if (!ex) { ex = { id: newId(), name: a.name, color: PALETTE[visibleAreas().length % PALETTE.length] }; S.settings.areas.push(ex); made.areas.push(ex.id); }
      areaId[a.key] = ex.id;
    });
    if (made.areas.length) saveSettings();
    const names = new Set(Object.values(S.projects).filter(p => !p.deletedAt).map(p => p.name.toLowerCase()));
    (plan.projects || []).forEach(pr => {
      let name = pr.name || "Imported";
      if (names.has(name.toLowerCase())) name += " (Imported)";
      names.add(name.toLowerCase());
      const sections = (pr.sections || []).map(s => { const id = newId(); secId[s.key] = id; return { id, title: s.title, flow: "parallel" }; });
      const p = createProject({ name, areaId: areaId[pr.areaKey] || null, sections, status: ["active", "someday", "waiting", "archived"].includes(pr.status) ? pr.status : "active" });
      projId[pr.key] = p.id; made.projects.push(p.id);
    });
    const batch = newId();
    (plan.tasks || []).forEach(pt => {
      const f = clone(pt);
      ["key", "projectKey", "sectionKey", "areaKey", "parentKey"].forEach(k => delete f[k]);
      f.projectId = projId[pt.projectKey] || null;
      f.sectionId = secId[pt.sectionKey] || null;
      f.areaId = f.projectId ? null : (areaId[pt.areaKey] || null);
      f.steps = (pt.steps || []).map(s => ({ id: newId(), text: s.text, done: !!s.done }));
      f.reminders = (pt.reminders || []).map(r => Object.assign({}, r, { id: newId() }));
      f.contexts = uniq((pt.contexts || []).map(ensureContext));
      f.tags = uniq((pt.tags || []).map(ensureTag));
      if (f.assignee) f.assignee = ensurePerson(f.assignee);
      ["createdAt", "completedAt", "archivedAt", "order"].forEach(k => { if (f[k] == null) delete f[k]; });
      if (!f.status) f.status = "inbox";
      f.importBatch = batch;
      const t = createTask(f);
      taskId[pt.key] = t.id; made.tasks.push(t.id);
    });
    (plan.tasks || []).forEach(pt => { if (pt.parentKey && taskId[pt.parentKey] && taskId[pt.key]) relateTasks(taskId[pt.parentKey], taskId[pt.key], "subtask"); });
    return made;
  }
  /** Undo an import: delete the tasks, projects and areas it made. */
  function undoImport(made) {
    if (!made) return;
    made.tasks.forEach(id => { if (S.tasks[id]) purgeTask(id); });
    made.projects.forEach(id => { const p = S.projects[id]; if (p) { delete S.projects[id]; persistProject(p, true); } });
    if (made.areas.length) { S.settings.areas = (S.settings.areas || []).filter(a => !made.areas.includes(a.id) || Object.values(S.projects).some(p => p.areaId === a.id)); saveSettings(); }
    scheduleRender();
  }
  DO["imp-apply"] = () => {
    if (!FL.plan) return;
    const { plan, src } = FL.plan; FL.plan = null;
    const made = applyPlan(plan); FL.lastImport = made;
    const msg = `Imported ${plural(made.tasks.length, "task")}${made.projects.length ? ` into ${plural(made.projects.length, "project")}` : ""} from ${src}`;
    toast(msg, () => { undoImport(made); if (FL.lastImport === made) FL.lastImport = null; });
    mShow("import", `<h2>${esc(msg)}</h2><p class="sub">Compare a project and a few tasks with the source. If the mapping looks wrong, undo the import, adjust the file and try again.</p>
      <div class="row-btns">${b("imp-undo", "Undo import", { icon: "history" })}<button type="button" class="btn primary" data-act="close-modal">Done</button></div>`, { wide: true });
  };
  DO["imp-undo"] = () => { const m = FL.lastImport; FL.lastImport = null; undoImport(m); toast("Import undone"); closeModal(); };

  /* --- generic CSV wizard --- */
  const CSV_FIELDS = [["ignore", I7s("Ignore")], ["title", "Title"], ["description", "Description"], ["due", "Due date"], ["start", "Start date"], ["end", I7s("End date")], ["priority", "Priority"], ["labels", I7s("Labels / tags")], ["project", "Project"], ["reminder", "Reminder"], ["assignee", LX("plx.assignee", "Assignee")], ["done", LX("plx.doneOrCompleted", "Done / completed date")]];
  DO["imp-generic"] = async (el) => {
    const [f] = await readFiles(el); if (!f) return;
    await Lazy.use("importers");
    const det = Importers.csvDetect(f.text);
    if (!det.headers.length) return planError("CSV", I7s("The file is empty."));
    FL.csv = { det, name: f.name, map: Object.assign({}, det.suggestedMap), skip: 0, fmt: det.dateFormat };
    renderCsv();
  };
  /** The import plan of the CSV being mapped (column map, date format, rows after the skipped ones). */
  function csvPlan() { const c = FL.csv; const rows = c.det.allRows.slice(c.skip); return Importers.csvBuild(rows, { map: c.map, dateFormat: c.fmt, hasHeader: true, now: new Date() }); }
  /** Draw the CSV import mapper: a field select per column with a sample value, the date format, rows to skip, and the plan's preview. */
  function renderCsv() {
    const c = FL.csv; const rows = c.det.allRows.slice(c.skip); const head = rows[0] || [];
    const plan = csvPlan(); const pname = {}; (plan.projects || []).forEach(p => { pname[p.key] = p.name; });
    const sampleVal = i => { const r = rows.slice(1).find(x => String(x[i] || "").trim()); return r ? String(r[i]).trim() : ""; };
    mShow("csv", `<h2>${esc(I7s("Import a CSV file"))}</h2><p class="sub">${esc(c.name)} · ${plural(Math.max(0, rows.length - 1), "row")}. Match each column to a task field.</p>
      <div class="fl-scroll"><table class="fl-table"><thead><tr><th>${esc(I7s("Column"))}</th><th>${esc(I7s("Example"))}</th><th>Field</th></tr></thead><tbody>${head.map((h, i) => `<tr><td>${esc(h || `Column ${i + 1}`)}</td><td>${esc(sampleVal(i))}</td><td><select class="ctl" data-act-change="fl-change" data-do="csv-map" data-i="${i}">${CSV_FIELDS.map(([v, l]) => `<option value="${v}" ${(c.map[i] || "ignore") === v ? "selected" : ""}>${l}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table></div>
      <div class="fl-grid" style="margin-top:12px"><label>${esc(I7s("Skip rows before the header"))}<input class="ctl" type="number" min="0" max="50" value="${c.skip}" data-act-change="fl-change" data-do="csv-skip"></label>
      <label>${esc(I7s("Date order"))}<select class="ctl" data-act-change="fl-change" data-do="csv-fmt">${[["YMD", "Year-Month-Day"], ["DMY", "Day/Month/Year"], ["MDY", "Month/Day/Year"]].map(([v, l]) => `<option value="${v}" ${c.fmt === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <h3 class="fl-h">Preview</h3>
      ${plan.error ? `<p class="fl-err">${esc(plan.error)}</p>` : `<div class="fl-scroll"><table class="fl-table"><thead><tr><th>Title</th><th>Project</th><th>Due</th><th>Start</th><th>Priority</th><th>Tags</th><th>${esc(LX("plx.assignee", "Assignee"))}</th><th>Done</th></tr></thead><tbody>${plan.tasks.slice(0, 10).map(t => `<tr><td>${esc(t.title)}</td><td>${esc(pname[t.projectKey] || "")}</td><td>${esc(t.due || "")}</td><td>${esc(t.start || "")}</td><td>${t.priority || ""}</td><td>${esc((t.tags || []).join(", "))}</td><td>${esc(t.assignee || "")}</td><td>${t.status === "done" ? "✓" : ""}</td></tr>`).join("")}</tbody></table></div>
      ${plan.warnings.length ? `<div class="fl-warn" style="margin-top:10px"><ul>${plan.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}`}
      <div class="row-btns">${b("back-settings", "Cancel")}${b("csv-next", "Continue", { cls: "primary", disabled: !!plan.error })}</div>`, { wide: true, keepScroll: true });
  }
  DO["csv-map"] = (el) => { FL.csv.map[el.dataset.i] = el.value; renderCsv(); };
  DO["csv-skip"] = (el) => { FL.csv.skip = Math.max(0, Math.min(50, +el.value || 0)); renderCsv(); };
  DO["csv-fmt"] = (el) => { FL.csv.fmt = el.value; renderCsv(); };
  DO["csv-next"] = () => { const plan = csvPlan(); if (plan.error) return; showPlan(plan, "CSV"); };

  /* ---------- 8. PEOPLE ---------- */
  ROUTES.push(route => route === "people" ? { kind: "people", title: "People", sub: "Reusable names for delegated and person-centred work.", noQuickAdd: true }
    : route === "contexts" ? { kind: "contexts", title: "Contexts & Tags", sub: "Rename, merge, colour or remove them everywhere at once.", noQuickAdd: true } : null);
  const sameName = (a, c) => String(a || "").toLowerCase() === String(c || "").toLowerCase();
  BODY.people = () => {
    const u = U(); const people = (S.settings.people || []).slice().sort((a, c) => a.name.localeCompare(c.name));
    let h = `<form class="fl-inline" data-form="fl" data-do="person-add" autocomplete="off" style="margin-bottom:14px"><input class="ctl" name="name" placeholder="${esc(I7s("Add a person"))}" aria-label="${esc(I7s("New person name"))}"><button type="submit" class="btn">${ic("plus")}Add</button></form>`;
    if (!people.length) return h + emptyHTML("people", "No people yet", "Add someone here, or type a name when you delegate a task.");
    h += people.map(p => {
      const open = liveTasks().filter(t => isOpen(t) && sameName(t.assignee, p.name));
      const waiting = open.filter(t => t.status === "waiting").length;
      if (u.peopleEdit === p.id) return `<div class="fl-card"><form class="stack" data-form="fl" data-do="person-save" data-id="${esc(p.id)}" autocomplete="off"><label>Name<input class="ctl" name="name" value="${esc(p.name)}" required></label><label>Note<input class="ctl" name="note" value="${esc(p.note || "")}" placeholder="${esc(I7s("Role, team, how to reach them"))}"></label><label>Link<input class="ctl" name="link" value="${esc(p.link || "")}" placeholder="https://…"></label><div class="fl-inline"><button type="submit" class="btn primary">Save</button>${b("person-cancel", "Cancel")}</div></form></div>`;
      const conf = u.confirm === "person-" + p.id;
      return `<div class="fl-card"><div class="fl-person">${ic("person")}<b>${esc(p.name)}</b><button type="button" class="chip btnchip" data-act="fl" data-do="search" data-v="${esc(`%"${p.name}"`)}">${plural(open.length, "task")}${waiting ? ` · ${esc(I7("nWaiting", "{n} waiting", { n: waiting }))}` : ""}</button><span class="sp"></span>
        ${b("person-edit", "Edit", { cls: "sm", id: p.id, icon: "edit" })}${conf ? b("person-del", "Confirm delete", { cls: "sm danger", id: p.id }) : b("person-del", "Delete", { cls: "sm", id: p.id, icon: "trash" })}</div>
        ${p.note ? `<div class="fl-note">${esc(p.note)}</div>` : ""}${p.link ? `<div class="fl-note"><a ${linkHref(p.link) ? `href="${esc(linkHref(p.link))}"` : ""} target="_blank" rel="noopener">${esc(p.link)}</a></div>` : ""}
        ${conf ? `<div class="fl-note">${esc(I7s("Their tasks stay; only the assignee is cleared."))}</div>` : ""}</div>`;
    }).join("");
    return h;
  };
  // Tag links search with the explicit tag: operator, which means the same in every quick-add mode ("#x" is a project
  // in the Trellis/Todoist dialects); contexts use context: for the same reason.
  const opQ = (op, v) => op + (/[\s"]/.test(v) ? `"${v.replace(/"/g, "")}"` : v);
  DO["search"] = (el) => { const v = el.dataset.v || ""; openSearch(v[0] === "#" && v.length > 1 ? opQ("tag:", v.slice(1)) : v[0] === "@" && v.length > 1 ? opQ("context:", v.slice(1)) : v); };
  DO["person-add"] = (form) => { const n = fv(form, "name").value.trim(); if (!n) return; if ((S.settings.people || []).some(p => sameName(p.name, n))) { toast(I7("t.isalreadyinyourlist", "{name} is already in your list.", { name: n })); return; } ensurePerson(n); fv(form, "name").value = ""; fv(form, "name").blur(); renderBody(); };
  DO["person-edit"] = (el) => { U().peopleEdit = el.dataset.id; renderBody(); };
  DO["person-cancel"] = () => { U().peopleEdit = null; renderBody(); };
  DO["person-save"] = (form) => {
    const p = (S.settings.people || []).find(x => x.id === form.dataset.id); if (!p) return;
    const name = fv(form, "name").value.trim(); if (!name) { toast("A person needs a name."); return; }
    if (!sameName(name, p.name) && S.settings.people.some(x => x.id !== p.id && sameName(x.name, name))) { toast(I7("t.isalreadyinyourlist", "{name} is already in your list.", { name: name })); return; }
    const old = p.name;
    if (name !== old) liveTasks().forEach(t => { if (sameName(t.assignee, old)) updateTask(t.id, { assignee: name }); });
    Object.assign(p, { name, note: fv(form, "note").value.trim(), link: fv(form, "link").value.trim() });
    U().peopleEdit = null; saveSettings();
    const ae = document.activeElement; if (ae && ae.blur) ae.blur(); renderBody();
  };
  DO["person-del"] = (el) => {
    const u = U(); const id = el.dataset.id;
    if (u.confirm !== "person-" + id) { u.confirm = "person-" + id; renderBody(); return; }
    u.confirm = null;
    const p = (S.settings.people || []).find(x => x.id === id); if (!p) return;
    liveTasks().forEach(t => { if (sameName(t.assignee, p.name)) updateTask(t.id, { assignee: "" }); });
    S.settings.people = S.settings.people.filter(x => x.id !== id); saveSettings();
    toast(I7("t.RemovedTheirtasksarekept", "Removed {name}. Their tasks are kept.", { name: p.name }));
  };

  /* ---------- 9. CONTEXTS & TAGS ---------- */
  const under = (c, root) => c === root || c.startsWith(root + "/");
  const remap = (c, from, to) => c === from ? to : c.startsWith(from + "/") ? to + c.slice(from.length) : c;
  BODY.contexts = () => {
    const u = U(); const ts = liveTasks().filter(isOpen);
    const ctxs = allContexts();
    let h = `<h3 class="fl-h" style="margin-top:4px">Contexts</h3><form class="fl-inline" data-form="fl" data-do="ctx-add" autocomplete="off"><input class="ctl" name="name" placeholder="Add a context, e.g. work/meetings" aria-label="New context"><button type="submit" class="btn">${ic("plus")}Add</button></form><div class="fl-tree" style="margin-top:8px">`;
    h += ctxs.length ? ctxs.map(c => {
      const depth = c.split("/").length - 1; const n = ts.filter(t => (t.contexts || []).some(x => under(x, c))).length;
      if (u.ctxEdit === c) return `<form class="fl-node" style="--d:${depth}" data-form="fl" data-do="ctx-rename" data-v="${esc(c)}" autocomplete="off"><input class="ctl" name="name" value="${esc(c)}" aria-label="${esc(I7s("Rename context"))}" style="flex:1;min-width:140px"><button type="submit" class="btn sm primary">Rename</button>${b("ctx-cancel", "Cancel", { cls: "sm" })}</form>`;
      const conf = u.confirm === "ctx-" + c;
      return `<div class="fl-node" style="--d:${depth}"><button type="button" class="nm" data-act="fl" data-do="search" data-v="@${esc(c)}">@${esc(depth ? c.split("/").pop() : c)}</button><span class="n">${n}</span><span class="sp"></span>${b("ctx-edit", "Rename", { cls: "sm", v: c })}${conf ? b("ctx-del", "Confirm delete", { cls: "sm danger", v: c }) : b("ctx-del", "Delete", { cls: "sm", v: c })}</div>`;
    }).join("") : `<p class="muted">${esc(I7s("No contexts yet."))}</p>`;
    h += `</div><h3 class="fl-h">Tags</h3><form class="fl-inline" data-form="fl" data-do="tag-add" autocomplete="off"><input class="ctl" name="name" placeholder="Add a tag" aria-label="New tag"><button type="submit" class="btn">${ic("plus")}Add</button></form><div class="fl-tree" style="margin-top:8px">`;
    const tags = allTags();
    h += tags.length ? tags.map(tg => {
      const n = ts.filter(t => (t.tags || []).includes(tg)).length; const col = (S.settings.tagColors || {})[tg];
      if (u.tagEdit === tg) return `<form class="fl-node" data-form="fl" data-do="tag-rename" data-v="${esc(tg)}" autocomplete="off"><input class="ctl" name="name" value="${esc(tg)}" aria-label="${esc(I7s("Rename tag"))}" style="flex:1;min-width:140px"><button type="submit" class="btn sm primary">Rename</button>${b("tag-cancel", "Cancel", { cls: "sm" })}</form>`;
      const conf = u.confirm === "tag-" + tg;
      return `<div class="fl-node"><input type="color" value="${esc(/^#[0-9a-f]{6}$/i.test(col || "") ? col : "#6B7A72")}" data-act-change="fl-change" data-do="tag-color" data-v="${esc(tg)}" aria-label="${esc(I7("colourForTag", "Colour for #{tag}", { tag: tg }))}"><button type="button" class="nm" data-act="fl" data-do="search" data-v="#${esc(tg)}" style="color:${esc(tagColor(tg))}">#${esc(tg)}</button><span class="n">${n}</span><span class="sp"></span>${b("tag-edit", "Rename", { cls: "sm", v: tg })}${conf ? b("tag-del", "Confirm delete", { cls: "sm danger", v: tg }) : b("tag-del", "Delete", { cls: "sm", v: tg })}</div>`;
    }).join("") : `<p class="muted">No tags yet.</p>`;
    return h + `</div>`;
  };
  bodyLayers("contexts");
  const cleanName = (s, sym) => String(s || "").trim().toLowerCase().replace(sym, "").replace(/\s+/g, "-").replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
  function blurRender() { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); renderBody(); }
  DO["ctx-add"] = (form) => { const n = cleanName(fv(form, "name").value, /^@/); if (!n) return; ensureContext(n); fv(form, "name").value = ""; blurRender(); };
  DO["ctx-edit"] = (el) => { U().ctxEdit = el.dataset.v; renderBody(); const i = $("form[data-do='ctx-rename'] input"); if (i) i.focus(); };
  DO["ctx-cancel"] = () => { U().ctxEdit = null; blurRender(); };
  DO["ctx-rename"] = (form) => {
    const from = form.dataset.v, to = cleanName(fv(form, "name").value, /^@/);
    U().ctxEdit = null;
    if (!to || to === from) { blurRender(); return; }
    let n = 0;
    liveTasks().forEach(t => { if ((t.contexts || []).some(c => under(c, from))) { updateTask(t.id, { contexts: uniq(t.contexts.map(c => remap(c, from, to))) }); n++; } });
    S.settings.contexts = uniq((S.settings.contexts || []).map(c => remap(c, from, to)));
    saveSettings(); toast(`Renamed @${from} to @${to}${n ? ` on ${plural(n, "task")}` : ""}`); blurRender();
  };
  DO["ctx-del"] = (el) => {
    const c = el.dataset.v; const u = U();
    if (u.confirm !== "ctx-" + c) { u.confirm = "ctx-" + c; renderBody(); return; }
    u.confirm = null;
    liveTasks().forEach(t => { if ((t.contexts || []).some(x => under(x, c))) updateTask(t.id, { contexts: t.contexts.filter(x => !under(x, c)) }); });
    S.settings.contexts = (S.settings.contexts || []).filter(x => !under(x, c)); saveSettings();
    toast(I7("t.RemovedCtx", "Removed @{c}", { c: c }));
  };
  DO["tag-add"] = (form) => { const n = cleanName(fv(form, "name").value, /^[#+*]/); if (!n || (globalThis.TW2 && TW2.refuseTag && TW2.refuseTag(n))) return; ensureTag(n); fv(form, "name").value = ""; blurRender(); };
  DO["tag-edit"] = (el) => { U().tagEdit = el.dataset.v; renderBody(); const i = $("form[data-do='tag-rename'] input"); if (i) i.focus(); };
  DO["tag-cancel"] = () => { U().tagEdit = null; blurRender(); };
  DO["tag-rename"] = (form) => {
    const from = form.dataset.v, to = cleanName(fv(form, "name").value, /^[#+*]/);
    U().tagEdit = null;
    if (!to || to === from) { blurRender(); return; }
    liveTasks().forEach(t => { if ((t.tags || []).includes(from)) updateTask(t.id, { tags: uniq(t.tags.map(x => x === from ? to : x)) }); });
    const tc = Object.assign({}, S.settings.tagColors || {}); if (tc[from] && !tc[to]) tc[to] = tc[from]; delete tc[from]; S.settings.tagColors = tc;
    saveSettings(); toast(I7("t.Renamedto", "Renamed #{from} to #{to}", { from: from, to: to })); blurRender();
  };
  DO["tag-del"] = (el) => {
    const tg = el.dataset.v; const u = U();
    if (u.confirm !== "tag-" + tg) { u.confirm = "tag-" + tg; renderBody(); return; }
    u.confirm = null;
    liveTasks().forEach(t => { if ((t.tags || []).includes(tg)) updateTask(t.id, { tags: t.tags.filter(x => x !== tg) }); });
    const tc = Object.assign({}, S.settings.tagColors || {}); delete tc[tg]; S.settings.tagColors = tc; saveSettings();
    toast(I7("t.RemovedTag", "Removed #{tg}", { tg: tg }));
  };
  DO["tag-color"] = (el) => { S.settings.tagColors = Object.assign({}, S.settings.tagColors || {}, { [el.dataset.v]: el.value }); saveSettings(); };

  /* ---------- 10. EXAMPLES ---------- */
  function loadExamples() {
    if (liveTasks().some(t => (t.tags || []).includes("example"))) { toast("Example tasks are already loaded. Remove them from Settings."); return; }
    const T = T0(), D = n => addDays(T, n);
    ensureTag("example");
    const tag = ["example"];
    S.settings.areas = S.settings.areas || [];
    const area = name => { let a = visibleAreas().find(x => sameName(x.name, name)); if (!a) { a = { id: newId(), name, color: PALETTE[visibleAreas().length % PALETTE.length], example: true }; S.settings.areas.push(a); } return a.id; };
    const home = area("Home"), work = area("Work");
    ["home", "computer", "phone", "errands"].forEach(ensureContext);
    const priya = ensurePerson("Priya");
    saveSettings();
    const secs = [{ id: newId(), title: "Plan", flow: "sequential" }, { id: newId(), title: "Buy", flow: "sequential" }, { id: newId(), title: "Paint", flow: "sequential" }];
    const kitchen = createProject({ name: "Refresh the kitchen", areaId: home, flow: "seq-section", sections: secs, notes: "Goal: lighter cabinets and new handles before the holidays.", example: true });
    const news = createProject({ name: "Launch the club newsletter", areaId: work, flow: "parallel", notes: "First issue out by the end of the month.", example: true });
    const mk = (f, implicit) => createTask(Object.assign({ tags: tag.slice() }, f), { implicitStatus: !!implicit });
    mk({ title: "Measure the cabinet doors", status: "next", projectId: kitchen.id, sectionId: secs[0].id, contexts: ["home"], estimate: 30, energy: "low" });
    mk({ title: "Choose a paint colour", status: "next", projectId: kitchen.id, sectionId: secs[0].id, contexts: ["home"], estimate: 15 });
    mk({ title: "Order paint, primer and brushes", status: "next", projectId: kitchen.id, sectionId: secs[1].id, contexts: ["computer"], estimate: 15 });
    mk({ title: "Pick up new cabinet handles", status: "next", projectId: kitchen.id, sectionId: secs[1].id, contexts: ["errands"] });
    mk({ title: "Paint the cabinet doors", status: "next", projectId: kitchen.id, sectionId: secs[2].id, contexts: ["home"], start: `${D(6)}T10:00`, end: `${D(6)}T13:00`, estimate: 180, energy: "high" });
    const tool = mk({ title: "Pick a newsletter tool", status: "next", projectId: news.id, contexts: ["computer"], estimate: 30, priority: 3, focused: true });
    const draft = mk({ title: "Draft the first issue", status: "next", projectId: news.id, contexts: ["computer"], due: `${D(3)}T17:00`, estimate: 60, priority: 2,
      reminders: [{ id: newId(), type: "rel", anchor: "due", offsetMin: -120 }], notes: "Sections: welcome, upcoming events, member spotlight." });
    relateTasks(tool.id, draft.id, "blocking");
    mk({ title: "Logo files for the masthead", status: "waiting", projectId: news.id, assignee: priya, reviewAt: D(2), notes: "Waiting for: the logo in SVG and PNG." });
    mk({ title: "Outline the newsletter", status: "next", projectId: news.id, contexts: ["computer"], start: `${D(1)}T09:00`, end: `${D(1)}T11:00`, estimate: 120 });
    // Example reminders never start in the past: after 14:30 the sync moves to tomorrow (it repeats on that weekday).
    const syncDay = nowStr() < `${T}T14:30` ? T : D(1);
    mk({ title: "Weekly team sync", status: "next", contexts: ["phone"], start: `${syncDay}T15:00`, end: `${syncDay}T15:30`, areaId: work,
      recurrence: { freq: "week", interval: 1, byDay: [parseYmd(syncDay).getDay()], strategy: "strict", ends: { type: "never" } }, reminders: [{ id: newId(), type: "rel", anchor: "start", offsetMin: -10 }] });
    mk({ title: "Water the plants", status: "next", contexts: ["home"], due: T, estimate: 5, areaId: home,
      recurrence: { freq: "week", interval: 1, byDay: [1, 4], strategy: "strict", ends: { type: "never" } } });
    const firstNext = (() => { const d = parseYmd(T); d.setMonth(d.getMonth() + 1, 1); return ymd(d); })();
    mk({ title: "Pay the rent", status: "next", due: firstNext, areaId: home, priority: 4, recurrence: { freq: "month", interval: 1, byMonthDay: [1], strategy: "strict", ends: { type: "never" } },
      reminders: [{ id: newId(), type: "abs", at: [`${addDays(firstNext, -1)}T09:00`, `${D(1)}T09:00`].sort()[1] }] });
    mk({ title: "Book a dentist check-up", status: "next", contexts: ["phone"], due: D(-1), estimate: 10, areaId: home });
    mk({ title: "Call the bank about the card fee", status: "inbox" });
    mk({ title: "Idea: a weekend bike route along the river", status: "inbox" });
    mk({ title: "Book flights for the March conference", status: "inbox", notes: "Check the early-bird deadline." });
    mk({ title: "Learn to bake sourdough", status: "someday", reviewAt: D(10), incubated: true });
    mk({ title: "Visit Lisbon in the spring", status: "someday" });
    mk({ title: "Cabin Wi-Fi details", status: "reference", areaId: home, notes: "Network: cabin-guest\nThe router is behind the bookshelf." });
    // Safety net: mark any example reminder moment that is already due as fired, so loading examples never raises "Missed" alerts.
    if (typeof activeReminderTimes === "function") { const now = nowStr(); liveTasks().filter(t => (t.tags || []).includes("example")).forEach(t => { const past = activeReminderTimes(t).filter(x => x.at <= now); if (!past.length) return; t.firedKeys = Object.assign({}, t.firedKeys); past.forEach(x => { t.firedKeys[`${x.key}@${x.at}`] = true; }); saveTask(t); }); }
    toast("Example tasks loaded. They're tagged #example.");
    refreshPage();
  }
  ACT.examples = () => loadExamples();
  DO["load-examples"] = () => loadExamples();
  DO["rm-examples"] = () => {
    const u = U();
    if (u.confirm !== "rm-examples") { u.confirm = "rm-examples"; refreshPage(); return; }
    u.confirm = null;
    Object.values(S.tasks).filter(t => (t.tags || []).includes("example")).forEach(t => purgeTask(t.id));
    Object.values(S.projects).filter(p => p.example).forEach(p => {
      if (Object.values(S.tasks).some(t => t.projectId === p.id)) return;
      delete S.projects[p.id]; persistProject(p, true);
    });
    S.settings.areas = (S.settings.areas || []).filter(a => !a.example || !Store.visible("areas", a) || Object.values(S.projects).some(p => p.areaId === a.id)); // the open workspace's example areas
    saveSettings(); toast("Example tasks removed."); refreshPage();
  };
})();
