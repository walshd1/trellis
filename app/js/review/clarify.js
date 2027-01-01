/* Clarify (process inbox), prefix fl, data-do cl-*: the inbox and incubated items one at a time through Is it actionable?, the
   two-minute rule, project or single action, contexts and tags, energy and estimate, schedule, delegate, defer, someday or
   reference, or Quick mode's single screen (settings.clarifyMode); similar tasks, AI suggestions and the inbox-zero screen.
   Clean-room implementation from Mindwtr's user documentation (behaviour only).
   Loads lazily (lazy, loaded by js/review/flows.js Lazy.group("clarify")), not at start-up: on first use (ACT.process, a cl-*
   button) or when the browser is idle. Weekly Review and Mind Sweep start it through Flows.startClarify.
   Uses Flows (DO, U, b, mShow, plural, steps, …). Registers: ACT process, DO cl-*; sets Flows.clarifyStart.
   Settings read: clarifySteps (through Flows.steps), clarifyMode, contexts, people. Strings: I7 source strings.
   Markup is built with the html tag (js/core/html-tag.js); the shared helpers' markup (Flows b, ic, I7h) passes through raw().
   Tests: ui-flows.smoke.js, inbox-mode.smoke.js, mindwtr-gaps.smoke.js, parity2.smoke.js, wave9-ai.smoke.js, features.smoke.js,
   html-tag.smoke.js (HT-21: the same markup as the hand-escaped version before it). */
"use strict";
(() => {
  const F = Flows; // the eager core, js/review/flows.js
  const { DO, aiErr, b: btn, liveTasks, mShow, plural, steps, uniq } = F;
  const { html, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const b = rawOf(btn), icH = rawOf(ic), I7H = rawOf(I7h); // the shared helpers' markup, kept as it is in an html template
  const words = s => (String(s || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length > 2 && !STOP.has(w));
  const STOP = new Set("the and for with from that this into your you are was were about have has had our out not but all any can get got its it's then than them they their there what when where which who why how off per via let".split(" "));

  /* ---------- CLARIFY / PROCESS INBOX ---------- */
  let CL = null;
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
  const projOptions = (sel, label = "No project") => html`<option value="">${label}</option>${activeProjects().filter(p => p.status === "active" || p.id === sel).sort((a, c) => a.name.localeCompare(c.name)).map(p => html`<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${p.name}</option>`)}`;
  /** Area options for a select: none, then the visible areas. */
  const areaOptions = sel => html`<option value="">No area</option>${visibleAreas().map(a => html`<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${a.name}</option>`)}`;
  /** A Section select for project pid's sections in the Clarify draft, or "" when it has none. */
  function sectionSelect(pid, sel) {
    const p = S.projects[pid]; if (!p || !(p.sections || []).length) return "";
    return html`<label>Section<select class="ctl" data-fd="sectionId"><option value="">No section</option>${p.sections.map(s => html`<option value="${s.id}" ${s.id === sel ? "selected" : ""}>${s.title || s.name || "Section"}</option>`)}</select></label>`;
  }
  /** The Clarify draft's context and tag chips (known contexts, the 14 most used tags, the draft's own) to toggle, with boxes to add new ones. */
  function ctxChips() {
    const d = CL.draft;
    const known = uniq([...(S.settings.contexts || []), ...allContexts(), ...d.contexts]);
    const tags = uniq([...allTags().slice(0, 14), ...d.tags]);
    return html`<div class="fl-field">Contexts<div class="fl-chips">${known.map(c => html`<button type="button" class="chip btnchip ${d.contexts.includes(c) ? "on" : ""}" data-act="fl" data-do="cl-ctx" data-v="${c}">@${c}</button>`)}<input class="ctl" data-fd="newCtx" placeholder="${I7s("+ context")}" aria-label="New context" style="width:110px;flex:none;padding:2px 8px;border-radius:999px" value="${d.newCtx || ""}"></div></div>
      <div class="fl-field" style="margin-top:8px">Tags<div class="fl-chips">${tags.map(c => html`<button type="button" class="chip btnchip ${d.tags.includes(c) ? "on" : ""}" data-act="fl" data-do="cl-tag" data-v="${c}">#${c}</button>`)}<input class="ctl" data-fd="newTag" placeholder="${I7s("+ tag")}" aria-label="New tag" style="width:100px;flex:none;padding:2px 8px;border-radius:999px" value="${d.newTag || ""}"></div></div>`;
  }
  /** The Clarify draft's energy choice (low / medium / high) as a segmented control. */
  const energySeg = () => html`<div class="fl-field">${I7s("Energy")}<span class="seg">${["low", "medium", "high"].map(e => html`<button type="button" class="${CL.draft.energy === e ? "on" : ""}" data-act="fl" data-do="cl-energy" data-v="${e}">${e === "low" ? I7("enLow", "Low") : e === "high" ? I7("enHigh", "High") : I7("enMed", "Medium")}</button>`)}</span></div>`;
  /** The Clarify draft's time estimate select. */
  const estSelect = () => html`<label>${I7s("Time estimate")}<select class="ctl" data-fd="estimate"><option value="">None</option>${ESTIMATES.map(m => html`<option value="${m}" ${String(CL.draft.estimate) === String(m) ? "selected" : ""}>${fmtEst(m)}</option>`)}</select></label>`;
  /** A date field of the Clarify draft (key k), with a time field when timeK is given. */
  const dateField = (k, label, timeK) => html`<label>${I7H(label)}<span class="hstack"><input type="date" class="ctl" data-fd="${k}" value="${CL.draft[k] || ""}">${timeK ? html`<input type="time" class="ctl" data-fd="${timeK}" value="${CL.draft[timeK] || ""}" aria-label="${I7("fieldTime", "{label} time", { label: I7s(label) })}" style="flex:0 1 110px;min-width:96px">` : ""}</span></label>`;
  /** A big Clarify choice button (title, optional sub-line) with data-do and an optional data-v. */
  const choice = (doName, title, sub, v) => html`<button type="button" class="choice" data-act="fl" data-do="${doName}"${v ? html` data-v="${v}"` : ""}><b>${I7H(title)}</b>${sub ? html`<span>${I7H(sub)}</span>` : ""}</button>`;

  /** The body of the current Clarify step (Is it actionable?, What is it?, incubate, reference, start later, more than one step …), following Settings → Clarify steps. */
  function stepHTML(t) {
    const st = steps(); const d = CL.draft;
    switch (CL.step) {
      case "actionable": return html`<h3>${I7s("Is it actionable?")}</h3><p class="muted">${I7s("Decide whether this needs any action from you.")}</p><div class="choice-grid">
        ${choice("cl-go", "Yes, it's actionable", "Decide the next physical step", "yes")}
        ${st.schedule ? choice("cl-go", "Yes, but not yet", "Start later: a next action with a start date", "later") : ""}
        ${choice("cl-go", "No", "Trash, someday, reference or incubate", "no")}</div>`;
      case "no": return html`<h3>${I7s("What is it?")}</h3><p class="muted">${I7s("No action needed now. Choose where it goes.")}</p><div class="choice-grid">
        ${choice("cl-trash", "Trash", "Delete it; you can restore from Trash")}
        ${choice("cl-someday", "Someday / Maybe", "Park it with no date")}
        ${st.reference ? choice("cl-go", "Reference", "Keep it as information", "reference") : ""}
        ${choice("cl-go", "Incubate", "Someday until a review date, then back to clarify", "incubate")}</div>`;
      case "incubate": return html`<h3>${I7s("Incubate until when?")}</h3><p class="muted">${I7s("It stays in Someday / Maybe and comes back to this pass marked “Back to clarify” on that day.")}</p>
        <div class="fl-grid">${dateField("reviewAt", "Review date")}</div>
        <div class="fl-foot">${[[7, "In a week"], [30, I7s("In a month")], [90, I7s("In 3 months")]].map(([n, l]) => b("cl-incq", l, { cls: "sm", v: n }))}<span class="sp"></span>${b("cl-incubate", "Incubate", { cls: "primary", icon: "someday" })}</div>`;
      case "reference": return html`<h3>${I7s("File as reference")}</h3><p class="muted">${I7s("Pick where the note belongs. Choosing a project files it there, so the area isn't needed.")}</p>
        <div class="fl-grid"><label>Project<select class="ctl" data-act-change="fl-change" data-do="cl-refresh" data-fd="projectId">${projOptions(d.projectId)}</select></label>${d.projectId ? "" : html`<label>Area<select class="ctl" data-fd="areaId">${areaOptions(d.areaId)}</select></label>`}</div>
        <div class="fl-foot"><span class="sp"></span>${b("cl-reference", "Save as reference", { cls: "primary", icon: "ref" })}</div>`;
      case "later": return html`<h3>${I7s("Start later")}</h3><p class="muted">${I7s("It becomes a next action that stays hidden until its start date.")}</p>
        <div class="fl-grid">${dateField("start", "Start date", "startTime")}</div>
        <div class="fl-foot">${[[1, "Tomorrow"], [7, "Next week"], [30, "Next month"]].map(([n, l]) => b("cl-laterq", l, { cls: "sm", v: n }))}<span class="sp"></span>${b("cl-later", "Save as next action", { cls: "primary", icon: "next" })}</div>`;
      case "multi": return html`<h3>${I7s("More than one step?")}</h3><p class="muted">${I7s("If finishing it takes several actions, make it a project.")}</p><div class="choice-grid">
        ${choice("cl-go", "Yes, make it a project", "Name it and choose its next action", "project")}
        ${choice("cl-go", I7s("No, it's a single action"), "", "single")}</div>`;
      case "project": {
        const pr = CL.proj || { name: t.title, next: "" };
        return html`<h3>${I7s("Make it a project")}</h3><p class="muted">${I7s("Your capture becomes the project's first next action. Further actions go to the Inbox with the project attached, so each gets its own clarify pass.")}</p>
        <div class="stack"><label>${I7s("Project name")}<input class="ctl" id="flProjName" value="${pr.name}"></label>
        <label>${I7s("Next action")}<input class="ctl" id="flProjNext" value="${pr.next}" placeholder="${I7s("e.g. Call the dealer to book an appointment")}"></label>
        <div class="fl-lines">${CL.extra.map((x, i) => html`<input class="ctl" data-fl-line="${i}" value="${x}" placeholder="${I7s("Another action")}" aria-label="Another action">`)}</div>
        <div>${b("cl-addline", "+ Add another action", { cls: "sm" })}</div>
        <label>Area<select class="ctl" data-fd="areaId">${areaOptions(d.areaId)}</select></label></div>
        <div class="fl-foot"><span class="sp"></span>${b("cl-project", "Create project &amp; add next action", { cls: "primary", icon: "folder" })}</div>`;
      }
      case "twomin": return html`<h3>${I7s("Will it take less than 2 minutes?")}</h3><p class="muted">${I7s("If so, do it now and mark it done.")}</p><div class="choice-grid">
        ${choice("cl-donow", "Yes, I did it", "Mark it done now")}
        ${choice("cl-go", I7s("No, it takes longer"), "", "who")}</div>`;
      case "who": return html`<h3>${I7s("Who should do it?")}</h3><p class="muted">${I7s("Keep it, or hand it to someone and track it in Waiting For.")}</p><div class="choice-grid">
        ${choice("cl-go", "I'll do it", "Add contexts and file it under Next Actions", "me")}
        ${choice("cl-go", "Delegate it", "Pick a person and a follow-up date", "delegate")}</div>`;
      case "me": return html`<h3>${I7s("Organize the next action")}</h3><p class="muted">${I7s("Everything here is optional.")}</p>
        ${st.contexts ? ctxChips() : ""}
        <div class="fl-grid" style="margin-top:12px"><label>Project<select class="ctl" data-act-change="fl-change" data-do="cl-refresh" data-fd="projectId">${projOptions(d.projectId)}</select></label>${sectionSelect(d.projectId, d.sectionId)}
        ${estSelect()}${st.schedule ? dateField("due", "Due", "dueTime") : ""}</div>
        <div style="margin-top:10px">${energySeg()}</div>
        <div class="fl-foot"><span class="sp"></span>${b("cl-me", "Add to Next Actions", { cls: "primary", icon: "next" })}</div>`;
      case "delegate": {
        const people = S.settings.people || [];
        return html`<h3>Delegate it</h3><p class="muted">${I7s("It moves to Waiting For. Pick someone or type a new name.")}</p>
        <div class="fl-chips" style="margin-bottom:10px">${people.map(p => html`<button type="button" class="chip btnchip ${d.assignee.toLowerCase() === p.name.toLowerCase() ? "on" : ""}" data-act="fl" data-do="cl-person" data-v="${p.name}">${icH("person")}${p.name}</button>`)}</div>
        <div class="fl-grid"><label>Person<input class="ctl" data-fd="assignee" list="flPeople" value="${d.assignee}" placeholder="Name"><datalist id="flPeople">${people.map(p => html`<option value="${p.name}">`)}</datalist></label>
        ${dateField("reviewAt", I7s("Follow up on"))}</div>
        <label class="fl-field" style="margin-top:10px">${I7s("Waiting note")}<input class="ctl" data-fd="note" value="${d.note}" placeholder="${I7s("What are you waiting for?")}"></label>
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
    return html`<h3>${I7s("Process")}</h3><p class="muted">${I7s("Pick a destination and fill in what helps.")}</p>
      <div class="fl-field">${I7s("Destination")}<span class="seg" style="flex-wrap:wrap;width:auto">${opts.map(([k, l]) => html`<button type="button" class="${s === k ? "on" : ""}" data-act="fl" data-do="cl-qstatus" data-v="${k}">${I7H(l)}</button>`)}</span></div>
      ${st.contexts && s !== "reference" ? html`<div style="margin-top:10px">${ctxChips()}</div>` : ""}
      <div class="fl-grid" style="margin-top:12px"><label>Project<select class="ctl" data-act-change="fl-change" data-do="cl-refresh" data-fd="projectId">${projOptions(d.projectId)}</select></label>${sectionSelect(d.projectId, d.sectionId)}${d.projectId ? "" : html`<label>Area<select class="ctl" data-fd="areaId">${areaOptions(d.areaId)}</select></label>`}
      ${s === "next" || s === "waiting" ? estSelect() : ""}
      ${st.schedule && s === "next" ? html`${dateField("start", "Start", "startTime")}${dateField("due", "Due", "dueTime")}` : ""}
      ${s === "waiting" ? html`<label>Person<input class="ctl" data-fd="assignee" list="flPeople" value="${d.assignee}" placeholder="Name"><datalist id="flPeople">${(S.settings.people || []).map(p => html`<option value="${p.name}">`)}</datalist></label>` : ""}
      ${s === "waiting" || s === "someday" ? dateField("reviewAt", s === "waiting" ? I7s("Follow up on") : I7s("Review date (incubate)")) : ""}</div>
      ${s === "next" ? html`<div style="margin-top:10px">${energySeg()}</div>` : ""}
      <div class="fl-foot">${b("cl-trash", "Trash", { cls: "danger", icon: "trash" })}<span class="sp"></span>${b("cl-quick", "Save &amp; next", { cls: "primary", icon: "check" })}</div>`;
  }
  /** The whole Clarify dialog: the inbox zero screen (with Run a mind sweep), or the item (editable title, links, similar tasks, AI suggestion) with its step and Back / Skip for now. */
  function clHTML() {
    if (CL.step === "zero") {
      return html`<div class="fl-zero">${icH("inbox", "i")}<h2>${I7("inboxZero", "Inbox zero")}</h2><p class="sub">${CL.done ? html`${I7("youClarified", "You clarified {items}.", { items: plural(CL.done, "item") })} ` : ""}${I7s("Everything is out of your head and in the right place.")}</p>
        <div class="row-btns" style="justify-content:center">${b("sweep-open", "Run a mind sweep", { icon: "sweep" })}<button type="button" class="btn primary" data-act="fl" data-do="cl-close">Done</button></div></div>`;
    }
    const t = curTask(); const back = t.status === "someday";
    const sim = similarTasks(CL.title, t.id);
    return html`<div class="fl-top"><span>${I7("itemOf", "Item {n} of {total}", { n: CL.i + 1, total: CL.queue.length })}</span>${CL.quick ? html`<span>${I7s("Quick mode")}</span>` : ""}<button type="button" class="icon-btn fl-x" data-act="fl" data-do="cl-close" aria-label="Close">${icH("x")}</button></div>
      ${back ? html`<div class="fl-back">${icH("review")}${I7s("Back to clarify")}${t.reviewAt ? html` · ${I7("incubatedUntil", "incubated until {date}", { date: fmtDate(dateOf(t.reviewAt)) })}` : ""}</div>` : ""}
      <label class="fl-field">${I7s("Refine the task")}<input id="flClTitle" class="ctl fl-title" data-qa-suggest value="${CL.title}" autocomplete="off" aria-label="${I7s("Task title")}"></label>
      <div class="fl-hint">${I7s("Quick-add syntax works here. Contexts and tags you type are added to the ones already picked.")}</div>
      ${t.notes ? html`<div class="fl-box"><h4>Notes</h4><div style="white-space:pre-wrap;font-size:13px;max-height:90px;overflow:auto">${t.notes}</div></div>` : ""}
      <div class="fl-box fl-links"><h4>${I7s("Links")}</h4><div class="fl-linklist">${(t.links || []).map(l => html`<div><a ${safeUrl(l.url) ? html`href="${safeUrl(l.url)}"` : ""} target="_blank" rel="noopener noreferrer">${l.title || l.url}</a></div>`)}</div><div class="fl-inline" style="margin-top:6px"><input class="ctl sm" id="flClLink" type="url" placeholder="${I7s("Add a link (https://…)")}" aria-label="${I7s("Add a link")}" style="flex:1;min-width:0"><button type="button" class="btn sm" data-act="cl-add-link" data-id="${t.id}">${icH("link")}Add link</button></div></div>
      ${sim.length ? html`<div class="fl-box"><h4>${I7s("Similar tasks")}</h4>${sim.map(x => html`<div class="fl-sim"><span>${x.title}</span><span class="chip">${x.deletedAt ? "Trash" : STATUS[x.status] || x.status}</span></div>`)}</div>` : ""}
      ${CAP.sample && aiOn() ? (CL.ai ? html`<div class="fl-box"><h4>${I7s("AI suggestion")}</h4><div style="font-size:14px">${CL.ai.nextAction}</div><div class="fl-chips" style="margin-top:6px">${CL.ai.contexts.map(c => html`<span class="chip">@${c}</span>`)}${CL.ai.tags.map(c => html`<span class="chip">#${c}</span>`)}</div><div class="fl-foot" style="margin-top:8px">${b("cl-ai-apply", "Apply suggestion", { cls: "sm primary" })}${b("cl-ai-dismiss", "Dismiss", { cls: "sm" })}</div></div>` : html`<div style="margin-top:8px">${b("cl-ai", "Clarify with AI", { cls: "sm", icon: "spark" })}</div>`) : ""}
      <div class="fl-step">${stepHTML(t)}</div>
      <div class="fl-foot">${CL.hist.length ? b("cl-back", "Back", { cls: "sm" }) : ""}<span class="sp"></span>${b("cl-skip", "Skip for now", { cls: "sm" })}</div>`;
  }
  /** Draw the Clarify dialog (keeping the scroll unless the title gets the focus, with the caret at its end). */
  function renderCl(focusTitle) {
    mShow("clarify", String(clHTML()), { keepScroll: !focusTitle });
    if (focusTitle) { const ti = $("#flClTitle"); if (ti) { ti.focus(); const n = ti.value.length; try { ti.setSelectionRange(n, n); } catch (e) { /* this field has no text selection */ } } }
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
  /** Answer a Clarify question (data-v: yes, single, project, later, incubate or a step id): go to the step it leads to, given
   * the steps switched on, with a start date tomorrow or a review date in a week filled in. */
  DO["cl-go"] = (el) => {
    harvest(); const v = el.dataset.v; const st = steps();
    if (v === "yes") goStep(st.projectEarly ? "multi" : st.twoMin ? "twomin" : "who");
    else if (v === "single") goStep(st.twoMin ? "twomin" : "who");
    else if (v === "project") { CL.proj = CL.proj || { name: titlePatch(curTask()).title, next: "" }; goStep("project"); }
    else if (v === "later") { if (!CL.draft.start) CL.draft.start = addDays(today(), 1); goStep("later"); }
    else if (v === "incubate") { if (!CL.draft.reviewAt) CL.draft.reviewAt = addDays(today(), 7); goStep("incubate"); }
    else goStep(v);
  };
  /** Redraw Clarify after the project changed, clearing a section that isn't in the new project. */
  DO["cl-refresh"] = () => { harvest(); if (CL.draft.projectId && S.projects[CL.draft.projectId] && !(S.projects[CL.draft.projectId].sections || []).some(s => s.id === CL.draft.sectionId)) CL.draft.sectionId = ""; renderCl(); };
  /** Toggle a context (data-v) on the draft and redraw. */
  DO["cl-ctx"] = (el) => { harvest(); const v = el.dataset.v; const c = CL.draft.contexts; CL.draft.contexts = c.includes(v) ? c.filter(x => x !== v) : [...c, v]; renderCl(); };
  /** Toggle a tag (data-v) on the draft and redraw. */
  DO["cl-tag"] = (el) => { harvest(); const v = el.dataset.v; const c = CL.draft.tags; CL.draft.tags = c.includes(v) ? c.filter(x => x !== v) : [...c, v]; renderCl(); };
  DO["cl-energy"] = (el) => { harvest(); CL.draft.energy = CL.draft.energy === el.dataset.v ? null : el.dataset.v; renderCl(); };
  DO["cl-person"] = (el) => { harvest(); CL.draft.assignee = el.dataset.v; renderCl(); };
  DO["cl-qstatus"] = (el) => { harvest(); CL.draft.qstatus = el.dataset.v; renderCl(); };
  DO["cl-addline"] = () => { harvest(); CL.extra.push(""); renderCl(); const l = $$("#modalWrap [data-fl-line]").pop(); if (l) l.focus(); };
  DO["cl-incq"] = (el) => { harvest(); CL.draft.reviewAt = addDays(today(), +el.dataset.v); renderCl(); };
  DO["cl-laterq"] = (el) => { harvest(); CL.draft.start = addDays(today(), +el.dataset.v); renderCl(); };
  /** Trash the item (keeping an edited title first), count it done and go to the next one. */
  DO["cl-trash"] = () => { harvest(); const t = curTask(); if (!t) return; if (CL.title.trim() && CL.title.trim() !== t.title) updateTask(t.id, { title: titlePatch(t).title }); trashTask(t.id); CL.done++; nextItem(); };
  /** Move the item to Someday / Maybe with no review date, then the next item. */
  DO["cl-someday"] = () => { harvest(); const p = titlePatch(curTask()); applyAndNext(Object.assign(p, { status: "someday", reviewAt: null, incubated: false })); };
  /** Incubate the item: Someday with the chosen review date (toasts without one), then the next item. */
  DO["cl-incubate"] = () => {
    harvest(); const d = CL.draft.reviewAt;
    if (!d) { toast("Pick the date it should come back."); return; }
    applyAndNext(Object.assign(titlePatch(curTask()), { status: "someday", reviewAt: d, incubated: true }));
  };
  /** File the item as reference under the chosen project or area (out of Focus), then the next item. */
  DO["cl-reference"] = () => {
    harvest(); const d = CL.draft; const p = titlePatch(curTask());
    p.status = "reference"; p.projectId = d.projectId || p.projectId || null; p.areaId = p.projectId ? null : (d.areaId || p.areaId || null);
    p.sectionId = null; p.focused = false; applyAndNext(p);
  };
  /** Defer the item: a next action from the chosen start date and time (toasts without one), then the next item. */
  DO["cl-later"] = () => {
    harvest(); const d = CL.draft;
    if (!d.start) { toast("Pick a start date."); return; }
    applyAndNext(Object.assign(titlePatch(curTask()), { status: "next", start: withTime(d.start, d.startTime) }));
  };
  /** Two-minute rule, done now: save the title, complete the task (counted in this session) and go to the next item. */
  DO["cl-donow"] = () => {
    harvest(); const t = curTask();
    updateTask(t.id, Object.assign(titlePatch(t), { status: "next" }));
    completeTask(t.id); S.sessionDone = (S.sessionDone || []).concat(t.id);
    CL.done++; nextItem();
  };
  /** Make the item my next action with the draft's project, section, energy, estimate and due date, then the next item (a
   * section move after a project change is applied once saved). */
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
  /** Delegate the item: Waiting For on the named person (added to People), with a follow-up date and a note in the task's
   * notes; toasts without a name. */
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
  /** Turn the item into a project: create it (in the chosen area), make the typed next action (QuickAdd syntax) its first task
   * or keep the item as one, then the next item; toasts without a name. */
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
  /** Quick mode's Save: apply the chosen status (done, next, waiting, someday, reference) with the fields that status uses,
   * then the next item. */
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
  /** Ask the AI (CAP.sample) for one concrete next action and up to 3 contexts and tags for the item; shows them as a
   * suggestion, or toasts why it failed. */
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
  /** Use the AI suggestion: its next action as the title, its contexts and tags added to the draft. */
  DO["cl-ai-apply"] = () => { harvest(); const a = CL.ai; if (!a) return; CL.title = a.nextAction; CL.draft.contexts = uniq([...CL.draft.contexts, ...a.contexts]); CL.draft.tags = uniq([...CL.draft.tags, ...a.tags]); CL.ai = null; renderCl(true); };
  DO["cl-ai-dismiss"] = () => { harvest(); CL.ai = null; renderCl(); };
  F.clarifyStart = startClarify; // the core's startClarify (Weekly Review, Mind Sweep) runs this one
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/review/flows.js until 2026-12).
addStyle(`
  .fl-title{font-size:16px;font-weight:500;padding:9px 10px}
  .fl-back{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--warn);background:var(--surface-2);border-radius:999px;padding:3px 10px;margin-bottom:8px}
  .fl-sim{display:flex;gap:8px;align-items:baseline;justify-content:space-between;font-size:13px;padding:2px 0}
  .fl-sim span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .fl-step{margin-top:16px}
  .fl-step h3{font-family:var(--f-display);font-size:19px;margin:0 0 4px;letter-spacing:-.01em}
  .fl-lines{display:flex;flex-direction:column;gap:6px}
`);
