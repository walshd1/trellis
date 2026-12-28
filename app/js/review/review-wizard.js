/* Weekly and Daily Review, prefix fl, data-do rv-*, dv-*, rh-*, wf-*, sd-*: the step wizards (inbox, stale items, calendar,
   Waiting For, the optional Contexts step of js/review/contexts-step.js, projects, Someday / Maybe, the look back; today,
   inbox, Waiting For, focus) with progress, skipped steps and AI clean-up suggestions, and the review overview page
   (review-home: when each review last ran and the lists to look at). Clean-room implementation from Mindwtr's user
   documentation (behaviour only).
   Loads lazily (lazy, loaded by js/review/flows.js Lazy.group("review")), not at start-up: the first time a review route is
   drawn (its BODY stubs) or a review button is pressed, or when the browser is idle. The routes and the "Contexts step"
   switch stay in js/review/flows.js.
   Uses Flows (DO, U, b, plural, liveTasks, rvCtxSw, startClarify, …). Registers: BODY review, daily, review-home; DO
   rv-*, dv-*, rh-pick, wf-*, sd-*. Settings written: lastReview, lastDailyReview, reviewState, reviewNotes (not in SYNC_KEYS).
   Strings: nav.*, review.*, I7 source strings (i7.rv.<kind>.<step>.*).
   Markup is built with the html tag (js/core/html-tag.js); the shared helpers' markup (Flows b, ic, listHTML, groupHTML)
   passes through raw().
   Tests: ui-flows.smoke.js, w13-wave-e.smoke.js, fixes-ui.smoke.js, views-extra.smoke.js, parity.smoke.js, features.smoke.js,
   html-tag.smoke.js (HT-20: the same markup as the hand-escaped version before it). */
"use strict";
(() => {
  const F = Flows; // the eager core, js/review/flows.js
  const { DO, T0, U, aiErr, b: btn, liveTasks, plural, rvCtxSw, startClarify, uniq } = F;
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const b = rawOf(btn), icH = rawOf(ic), groupH = rawOf(groupHTML), listH = rawOf(listHTML); // the shared helpers' markup, kept as it is in an html template
  const nowMs = () => Date.now();
  const c0 = () => ctx();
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
  function weekStartDate() { const ws = calWeekStart(); const d = new Date(); d.setHours(0, 0, 0, 0); for (let i = 0; i < 7 && d.getDay() !== ws; i++) d.setDate(d.getDate() - 1); return d; }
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
    return html`<div class="fl-wiz" data-wiz="${kind}"><div class="fl-stepof"><button type="button" data-act="nav" data-route="review-home">${icH("back", "i mini")}${L("review.title")}</button><span aria-live="polite">${LX("review.stepOf", "Step {n} of {total}", { n: ci + 1, total: shown.length })}</span></div>
      <div class="fl-bar" role="progressbar" aria-label="${LX("review.progress", "Review progress")}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, pct)}"><i style="width:${Math.min(100, pct)}%"></i></div><ol class="fl-prog" aria-label="${I7("rvProgress", "Review progress")}">${shown.map((s, i) => html`<li class="${i < ci ? "done" : ""} ${i === ci ? "on" : ""}" ${i === ci ? html`aria-current="step"` : ""}><span>${i < ci ? "✓" : i + 1}</span><b>${rvT(kind, s, "label")}</b></li>`)}</ol>
      ${(u.skipped[kind] || []).map(m => html`<div class="fl-skip">${icH("arrowr")}${m}</div>`)}
      <section class="fl-sbody" data-step="${step.id}"><h2>${rvT(kind, step, "title")}</h2>${step.desc ? html`<p class="muted">${rvT(kind, step, "desc")}</p>` : ""}${raw(String(step.body()))}</section>
      <div class="fl-nav">${cur > 0 ? html`<button type="button" class="btn" data-act="fl" data-do="rv-nav" data-v="-1" data-k="${kind}">${I7("back", "Back")}</button>` : html`<span></span>`}
      ${step.last ? html`<button type="button" class="btn primary" data-act="fl" data-do="rv-finish" data-k="${kind}">${icH("check")}${I7("finishReview", "Finish review")}</button>` : html`<button type="button" class="btn primary" data-act="fl" data-do="rv-nav" data-v="1" data-k="${kind}">${I7("next", "Next")}${icH("arrowr")}</button>`}</div></div>`;
  }
  /** The screen after a weekly or daily review is complete. */
  function finishedHTML(kind) {
    const w = kind === "weekly";
    return html`<div class="fl-zero">${icH(w ? "review" : "sun", "i")}<h2>${w ? I7("weeklyDone", "Weekly review complete") : I7("dailyDone", "Daily review complete")}</h2><p class="sub">${w ? I7("weeklyDoneSub", "Your lists match reality again. Your next review is due in a week.") : I7("dailyDoneSub", "Your lists are current for today.")}</p>
      <div class="row-btns" style="justify-content:center"><button type="button" class="btn" data-act="fl" data-do="rv-restart" data-k="${kind}">${I7s("Start again")}</button><button type="button" class="btn primary" data-act="nav" data-route="focus">${I7s("Go to Focus")}</button></div></div>`;
  }
  BODY.review = () => String(wizardHTML("weekly"));
  BODY.daily = () => String(wizardHTML("daily"));
  /* Review overview (Mindwtr Review screen): Daily + Weekly cards with last-done dates, and status quick filters. */
  const lastLabel = d => d ? (diffDays(d, T0()) === 0 ? L("review.today") : LX("review.lastDone", "Last done {when}", { when: fmtDate(d) })) : LX("review.never", "Not done yet");
  const RH_FILTERS = [
    { id: "all", label: () => LX("r10v.rhAll", "All tasks"), list: () => liveTasks().filter(t => isOpen(t) && t.status !== "reference"), pills: true }, // Mindwtr review workspace (round 10)
    { id: "inbox", label: () => L("nav.inbox"), list: () => liveTasks().filter(t => t.status === "inbox"), route: "inbox" },
    { id: "next", label: () => L("nav.next"), list: () => { const c = c0(); const later = Engine.laterMap(S.projects, liveTasks()); return liveTasks().filter(t => Engine.isAvailable(t, c, later)); }, route: "next" },
    { id: "waiting", label: () => L("nav.waiting"), list: () => waitingAll(), route: "waiting" },
    { id: "someday", label: () => L("nav.someday"), list: () => somedayAll(), route: "someday" },
    { id: "noNext", label: () => LX("review.noNext", "Projects without a next action"), projects: () => activeOnly().filter(p => !Engine.projectHasNextAction(p, liveTasks())), warn: true },
    { id: "stale", label: () => LX("review.stale", "Stale"), list: () => stale().tasks, projects: () => stale().projects, warn: true },
  ];
  /** The review overview page: the Daily and Weekly cards (last run, due, continue), the Contexts-step switch, and filter pills
   * (all tasks with status pills — the default —, inbox, next, waiting, someday, projects without a next action, stale) with the list of the chosen one. */
  BODY["review-home"] = () => {
    const st = S.settings; const T = T0();
    const wDue = !st.lastReview || diffDays(st.lastReview, T) >= 7;
    const rs = st.reviewState || {}; const dIn = rs.daily && rs.daily.date === T; const wIn = !!rs.weekly;
    const card = (kind, icon, title, desc, last, due, inProg) => html`<div class="card rh-card"><h3>${icH(icon)}${title}</h3><p>${desc}</p><p>${due ? html`<span class="rh-due">${L("review.due")}</span> · ` : ""}${last}</p>
      <div class="hstack"><button type="button" class="btn primary" data-act="nav" data-route="${kind}">${icH(inProg ? "arrowr" : "play")}${inProg ? L("review.continue") : L("review.start")}</button></div></div>`;
    let h = "" + html`<div class="rh-cards">${card("daily", "sun", LX("review.daily", "Daily review"), LX("review.dailyDesc", "Today and calendar, new captures, waiting items, then today's focus."), lastLabel(st.lastDailyReview), false, dIn)}${card("review", "review", L("review.weekly"), LX("review.weeklyDesc", "Inbox, stale items, calendar, waiting, projects and someday, one step at a time."), lastLabel(st.lastReview), wDue, wIn)}</div>${raw(rvCtxSw())}`;
    const cur = U().rh || "all";
    const counts = RH_FILTERS.map(f => (f.list ? f.list().length : 0) + (f.projects ? f.projects().length : 0));
    h += html`<div class="rh-pills" role="tablist" aria-label="${L("review.filters")}">${RH_FILTERS.map((f, i) => html`<button type="button" role="tab" class="rh-pill ${cur === f.id ? "on" : ""} ${f.warn && counts[i] ? "warn" : ""}" aria-selected="${cur === f.id}" data-act="fl" data-do="rh-pick" data-v="${f.id}">${f.label()}<span class="n">${counts[i]}</span></button>`)}</div>`;
    const f = RH_FILTERS.find(x => x.id === cur) || RH_FILTERS[0];
    const ts = f.list ? f.list().sort(byDefault) : []; const ps = f.projects ? f.projects() : [];
    h += html`<div class="group"><div class="group-h">${f.label()}<span class="n">${ts.length + ps.length}</span>${f.route ? html`<button type="button" class="btn sm" style="margin-left:auto" data-act="nav" data-route="${f.route}">${L("review.openList")}${icH("arrowr")}</button>` : ""}</div>`;
    if (ps.length) h += html`<div class="list">${ps.map(p => html`<div class="row" data-act="nav" data-route="project-${p.id}"><span class="dot" style="background:${p.color || "var(--muted)"};margin-top:5px"></span><div class="row-main"><div class="row-title">${p.name}</div><div class="row-meta"><span>${f.id === "noNext" ? LX("review.needsNext", "Needs a next action") : LX("review.noActivity", "No recent activity")}</span></div></div></div>`)}</div>`;
    if (ts.length) h += listHTML(ts.slice(0, 50), { showStatus: f.pills ? "all" : f.id === "stale" }, esc(f.label())) + (ts.length > 50 ? html`<p class="muted">${L("review.more", { count: ts.length - 50 })}</p>` : "");
    if (!ts.length && !ps.length) h += html`<p class="muted pad">${LX("review.empty", "Nothing here right now.")}</p>`;
    return h + "</div>";
  };
  DO["rh-pick"] = el => { U().rh = el.dataset.v; renderBody(); };
  DO["rv-nav"] = (el) => { rvNav(el.dataset.k, +el.dataset.v); };
  DO["rv-restart"] = (el) => { const k = el.dataset.k; U().finished[k] = false; delete S.settings.reviewState[k]; U().skipped[k] = []; saveSettings(); };
  /** Finish a review (data-k weekly or daily): keep the weekly reflection note, stamp lastReview / lastDailyReview, clear its
   * saved step and show the finished screen; saves settings. */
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
    if (!q.length) return html`<div class="callout"><p><b>${I7s("Your inbox is empty.")}</b> ${I7s("Anything still on your mind? A mind sweep walks you through common areas to catch loose ends.")}</p>${b("sweep-open", "Mind sweep", { icon: "sweep" })}</div>`;
    return html`<div class="callout"><p><b>${back ? I7("inInboxBack", "{items} in your inbox, plus {back} back to clarify.", { items: plural(n, "item"), back }) : I7("inInbox", "{items} in your inbox.", { items: plural(n, "item") })}</b> ${I7s("Clarify them one at a time, then come back here.")}</p>${b("rv-process", "Process inbox", { cls: "primary", icon: "arrowr" })}</div>` + listHTML(q.slice(0, 8), { showStatus: true }) + (q.length > 8 ? html`<p class="muted">${I7("andMore", "and {n} more", { n: q.length - 8 })}</p>` : "");
  }
  DO["rv-process"] = () => startClarify({ onDone: () => scheduleRender() });
  /** The weekly review's stale step: tasks untouched for staleDays (Engine.staleItems) with Keep / Someday / Archive / Break down, quiet projects, and AI suggestions where available. */
  function rvStale() {
    const s = stale(); const ai = U().ai || {};
    if (!s.tasks.length && !s.projects.length) return html`<p class="muted">${I7s("Nothing left here. Everything stale has been handled.")}</p>`;
    let h = "" + (CAP.sample && aiOn() && s.tasks.length ? html`<div class="filters" style="margin:0 0 10px">${b("rv-ai", "Suggest with AI", { cls: "sm", icon: "spark" })}<span class="lbl">${I7s("AI suggests; nothing changes until you click.")}</span></div>` : "");
    if (s.tasks.length) h += html`${raw(listOpen())}${s.tasks.map((t, i, a) => {
      const sg = ai[t.id];
      const acts = html`<div class="fl-acts">${b("rv-keep", "Keep", { id: t.id })}${b("rv-someday", "Someday", { id: t.id })}${b("rv-archive", "Archive", { id: t.id })}${b("rv-break", "Break down", { id: t.id })}</div>`;
      return raw(rowHTML(t, { showStatus: true, actions: String(acts), ps: i + 1, sz: a.length, extra: String(html`<span>${I7("untouched", "Untouched {ago}", { ago: fmtAgo(t.updatedAt || t.createdAt) })}</span>`) }) + (sg ? html`<div class="fl-ai" role="listitem">${icH("spark")}<b>${I7s(AI_LABEL[sg.action])}</b>${sg.reason || ""}${b("rv-ai-apply", "Apply", { cls: "sm primary", id: t.id })}</div>` : ""));
    })}</div>`;
    if (s.projects.length) h += html`<h3 class="fl-h">${I7s("Quiet projects")}</h3>${s.projects.map(p => html`<div class="fl-card"><h4><span class="dot" style="background:${p.color || "var(--muted)"}"></span>${p.name}</h4><div class="meta">${I7s("No activity for 14 days or more")}</div><div class="fl-inline">${b("rv-pkeep", "Still active", { cls: "sm", id: p.id })}<button type="button" class="btn sm" data-act="nav" data-route="project-${p.id}">${I7s("Open project")}</button></div></div>`)}`;
    return h;
  }
  const AI_LABEL = { someday: I7s("Move to Someday"), archive: "Archive", breakdown: "Break down", keep: "Keep" };
  DO["rv-keep"] = (el) => { const t = S.tasks[el.dataset.id]; if (t) { delete (U().ai || {})[t.id]; saveTask(t); } };
  DO["rv-someday"] = (el) => { delete (U().ai || {})[el.dataset.id]; updateTask(el.dataset.id, { status: "someday", focused: false }); };
  DO["rv-archive"] = (el) => { delete (U().ai || {})[el.dataset.id]; archiveTask(el.dataset.id); toast("Archived"); };
  DO["rv-break"] = (el) => { openDrawer(el.dataset.id); };
  DO["rv-pkeep"] = (el) => { const p = S.projects[el.dataset.id]; if (p) saveProject(p); };
  /** Ask the AI (CAP.sample) for one action per stale task (someday, archive, break down, keep) with a reason; shows them
   * beside the tasks, or toasts why it failed. */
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
  /** Apply the AI suggestion for one task: Someday, archive, open it to break it down, or keep it (saved, so it is no longer
   * stale). */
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
    return html`<div class="fl-cols"><div>${groupH("Past 14 days", c.past, { always: true, emptyText: "Nothing in the past two weeks.", rowOpts: { showStatus: true } })}</div><div>${groupH("Next 14 days", c.next, { always: true, emptyText: "Nothing coming up in the next two weeks." })}</div></div>
      <p class="muted" style="font-size:12px">${I7s("Spot a follow-up or something to prepare? Capture it from the Inbox; it waits there for your next clarify pass.")}</p>`;
  }
  /** The Waiting for step: follow-ups due (done → review in a week, got it → next) and the ones not due yet. */
  function waitingStep(pfx) {
    const due = waitingDue(), notYet = waitingAll().filter(t => !Engine.followUpDue(t, c0()));
    let h = due.length ? listHTML(due.sort(byDefault), t => ({ actions: String(html`<div class="fl-acts">${b("wf-done", "Follow up done → review in 1 week", { id: t.id })}${b("wf-next", "Got it → Next", { id: t.id })}</div>`) })) : String(html`<p class="muted">${I7s("No follow-ups due right now.")}</p>`);
    h += groupHTML("Not due yet", notYet.sort((a, c) => (a.reviewAt || a.start || "").localeCompare(c.reviewAt || c.start || "")), { key: pfx + "-wait-notyet", collapsed: true });
    return h;
  }
  DO["wf-done"] = (el) => { updateTask(el.dataset.id, { reviewAt: addDays(T0(), 7) }); toast("Next follow-up in a week"); };
  DO["wf-next"] = (el) => { updateTask(el.dataset.id, { status: "next" }); };
  /** The weekly review's projects step: active projects, those without a next action first, each with a box to add one (Save & edit) and Complete project. */
  function rvProjects() {
    const ps = activeOnly().sort((a, c) => (Engine.projectHasNextAction(a, liveTasks()) - Engine.projectHasNextAction(c, liveTasks())) || a.name.localeCompare(c.name));
    if (!ps.length) return html`<p class="muted">${I7s("No active projects.")}</p>`;
    const ts = liveTasks(); const u = U();
    return html`${ps.map(p => {
      const has = Engine.projectHasNextAction(p, ts);
      const later = Engine.laterInSequence(p, ts);
      const open = ts.filter(t => t.projectId === p.id && isOpen(t) && t.status !== "reference");
      const nexts = open.filter(t => t.status === "next" && !later.has(t.id));
      const waiting = open.filter(t => t.status === "waiting").length;
      const conf = u.confirm === "cp-" + p.id;
      return html`<div class="fl-card ${has ? "" : "flag"}" data-proj="${p.id}"><h4><span class="dot" style="background:${p.color || "var(--muted)"}"></span><button type="button" class="nm" data-act="nav" data-route="project-${p.id}" style="font-weight:600">${p.name}</button>${has ? "" : html`<span class="fl-flag">${I7s("No next action")}</span>`}</h4>
        <div class="meta"><span>${plural(nexts.length, "next action")}</span>${later.size ? html`<span>${I7("laterSeq", "Later in sequence: {n}", { n: later.size })}</span>` : ""}${waiting ? html`<span>${I7("waitingN", "Waiting: {n}", { n: waiting })}</span>` : ""}<span>${plural(open.length, "open task")}</span></div>
        ${nexts.length ? html`<div class="row-meta" style="margin-top:4px">${nexts.slice(0, 3).map(t => html`<span>${icH("next")}${t.title}</span>`)}</div>` : ""}
        ${has ? "" : html`<form class="fl-inline" data-form="fl" data-do="rv-padd" data-id="${p.id}" autocomplete="off"><input class="ctl" name="text" placeholder="${I7s("Add the next action and press Enter")}" aria-label="${I7("nextActionFor", "Next action for {name}", { name: p.name })}"><button type="button" class="btn sm" data-act="fl" data-do="rv-paddedit" data-id="${p.id}">${I7s("Save & edit")}</button></form>`}
        <div class="fl-inline">${conf ? html`<span class="fl-flag">${I7("alsoCompletes", "Completing also completes {tasks}.", { tasks: plural(open.length, "open task") })}</span>${b("rv-pcomplete", "Confirm complete", { cls: "sm primary", id: p.id })}${b("rv-pcancel", "Cancel", { cls: "sm" })}` : b("rv-pcomplete", "Complete project", { cls: "sm", id: p.id, icon: "done" })}</div></div>`;
    })}`;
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
  /** Complete a project from the projects step; with open tasks the first press asks to confirm. */
  DO["rv-pcomplete"] = (el) => {
    const pid = el.dataset.id; const u = U();
    const open = projectTasks(pid, false).filter(t => t.status !== "reference").length;
    if (open && u.confirm !== "cp-" + pid) { u.confirm = "cp-" + pid; scheduleRender(); return; }
    u.confirm = null; completeProject(pid);
  };
  /** The Someday step: items ready for a look (promote, archive, delete) and those incubated until later. */
  function rvSomeday() {
    const ready = somedayReady(), notYet = somedayAll().filter(t => Engine.notDueYet(t, c0()));
    let h = ready.length ? listHTML(ready.sort((a, c) => (a.createdAt || 0) - (c.createdAt || 0)), t => ({ actions: String(html`<div class="fl-acts">${b("sd-promote", "Promote", { id: t.id })}${b("rv-archive", "Archive", { id: t.id })}${b("sd-delete", "Delete", { id: t.id, cls: "danger" })}</div>`) })) : String(html`<p class="muted">${I7s("Nothing left to review here.")}</p>`);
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
      h += html`<h3 class="fl-h" style="margin-top:4px">${I7("sinceDate", "Since {date}", { date: calLong(ymd(weekStartDate()), { weekday: "long", month: "short", day: "numeric" }) })}</h3><div class="fl-kpis">
        <div class="fl-kpi"><b>${done.length}</b><span>${I7("kpiActions", "{count, plural, one {action completed} other {actions completed}}", { count: done.length })}</span></div>
        <div class="fl-kpi"><b>${moved.length}</b><span>${I7("kpiProjects", "{count, plural, one {project moved forward} other {projects moved forward}}", { count: moved.length })}</span></div>
        ${withEst.length ? html`<div class="fl-kpi"><b>${fmtEst(estSum) || "0m"}</b><span>${I7("estAcross", "estimated across {tasks}", { tasks: plural(withEst.length, "task") })}</span></div>` : ""}
        ${spent ? html`<div class="fl-kpi"><b>${fmtEst(spent)}</b><span>${I7s("tracked on those tasks")}</span></div>` : ""}</div>${raw(w13h("recapHTML", done))}`;
    }
    h += html`<h3 class="fl-h">${I7s("Where your system stands")}</h3>`;
    h += html`<div class="fl-stat ${inboxN ? "warn" : ""}">${icH(inboxN ? "inbox" : "check")}<span>${inboxN ? I7("stillInbox", "{items} still in your inbox.", { items: plural(inboxN, "item") }) : I7s("Your inbox is empty.")}</span></div>`;
    if (activeOnly().length) h += html`<div class="fl-stat ${noNext.length ? "warn" : ""}">${icH(noNext.length ? "folder" : "check")}<span>${noNext.length ? I7("noNextList", "{projects} without a next action: {names}.", { projects: plural(noNext.length, "active project"), names: noNext.slice(0, 4).map(p => p.name).join(", ") + (noNext.length > 4 ? "…" : "") }) : I7s("Every active project has a next action.")}</span></div>`;
    if (oldWaiting) h += html`<div class="fl-stat warn">${icH("wait")}<span>${I7("oldWaiting", "{items} untouched for more than two weeks.", { items: plural(oldWaiting, "Waiting For item") })}</span></div>`;
    const prev = (S.settings.reviewNotes || {})[T0()] || "";
    h += html`<label class="fl-field fl-ref" style="margin-top:16px">${I7s("Reflection (optional, up to 140 characters)")}<textarea class="ctl" id="flReflect" maxlength="140" placeholder="${I7s("What would make next week great?")}">${prev}</textarea></label>`;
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
    if (!n) return html`<p class="muted">${I7s("Your inbox is clear.")}</p>`;
    return html`<div class="callout"><p><b>${I7("toClarify", "{items} to clarify.", { items: plural(n, "item") })}</b></p>${b("rv-process", "Process inbox", { cls: "primary", icon: "arrowr" })}</div>`;
  }
  /** The daily review's focus step: pick today's Focus (up to the focus limit) from the candidates. */
  function dvFocus() {
    const lim = Engine.focusLimit(S.settings); const f = focusCandidates();
    const star = t => String(html`<div class="fl-acts">${b("dv-focus", VS(t, "focused") ? I7s("Remove from focus") : "Focus", { id: t.id, cls: VS(t, "focused") ? "primary" : "", icon: "focus" })}</div>`);
    let h = "" + html`<p class="muted">${I7("pickUpTo", "Pick up to {n} tasks for Today's Focus.", { n: lim })} <b>${I7("nOfM", "{n} of {total}", { n: f.focus.length, total: lim })}</b> ${I7("chosen", "chosen.")}</p>`;
    if (f.focus.length) h += groupHTML("Today's Focus", f.focus, { rowOpts: t => ({ actions: star(t) }) });
    h += f.cand.length ? groupHTML("Candidates", f.cand, { rowOpts: t => ({ actions: star(t) }) }) : html`<p class="muted">${I7s("No available next actions right now.")}</p>`;
    return h;
  }
  /** Add a task to Today's Focus from the daily review, or remove it; toasts when Focus is full. */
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
    return html`<div class="fl-kpis"><div class="fl-kpi"><b>${f.focus.length}</b><span>${I7s("in Today's Focus")}</span></div><div class="fl-kpi"><b>${d.due.length}</b><span>${I7s("due or overdue")}</span></div><div class="fl-kpi"><b>${liveTasks().filter(t => t.status === "inbox").length}</b><span>${I7s("in the inbox")}</span></div></div>
      ${f.focus.length ? listH(f.focus) : html`<p class="muted">${I7s("No focus tasks picked. Focus still lists everything you can do now.")}</p>`}`;
  }
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/review/flows.js until 2026-12).
addStyle(`
  .fl-wiz{max-width:860px}
  .fl-skip{font-size:12px;color:var(--muted);background:var(--surface-2);border-radius:8px;padding:6px 10px;margin:0 0 10px;display:flex;gap:6px;align-items:center}
  .fl-sbody h2{font-family:var(--f-display);font-size:22px;margin:0 0 4px;letter-spacing:-.01em}
  .fl-nav{display:flex;gap:8px;justify-content:space-between;margin-top:22px;padding-top:14px;border-top:1px solid var(--line)}
  .fl-ai{font-size:12px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:4px 10px 8px 42px;color:var(--fg)}
  .fl-ai b{color:var(--accent)}
  .fl-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
  .fl-stat{display:flex;gap:10px;align-items:flex-start;padding:6px 0;font-size:14px}
  .fl-stat.warn .i{color:var(--warn)}
  .fl-ref textarea{width:100%;min-height:60px}
`);
