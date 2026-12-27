/* The Coach page (prefix coach, strings coach.*): help with doing, not only with sorting. BODY.coach draws
 *   - "Do this now": one task picked by CoachCore.whatNow with the reasons for it, Start for five minutes (the focus
 *     timer of js/views/views.js on that task), Something else, and I'm stuck on this;
 *   - one suggestion about the list (CoachCore.observations) with the numbers behind it and Not now (hidden for a week);
 *   - guided sessions: Unstick a task (why it is stuck, then a first step, an if-then plan, Waiting or Someday), Build a
 *     habit (a small action tied to something done every day, saved as a habit counter of js/tasks/time-tracking.js),
 *     Plan the day (1-3-5, six in order, or a frog and two more, with a check against the hours the day has), Sort by
 *     importance (the tags urgent and important, as the Eisenhower board reads them), The vital few (a fifth of a list)
 *     and Quick wins;
 *   - what the history says (estimates against tracked time, the hours most work is finished in, where finished work went);
 *   - the methods, each with when it fits, when it backfires and how well it is studied; and a three-question quiz.
 *   - Hand to AI: which tasks an assistant could draft, which it can only prepare and which need a person, with a prompt
 *     to copy (nothing is sent);
 * Coaching mode (settings.coachMode) is a switch, off by default, at the top of the page: off, the page shows the switch and
 * the methods as reading matter and nothing is suggested anywhere; on, it also puts the one task at the top of the Focus
 * page (Layers "body:focus"), with Turn off on that card.
 * ACT coach-* and form:coach-*. Settings written: coach (not in SYNC_KEYS), coachMode (not in SYNC_KEYS), counters, tagColors.
 * English strings of lazy code are formatted by LX's plain fallback, which fills {name} only: no ICU plurals here.
 * The wording never counts missed days or broken streaks, and every suggestion can be turned down.
 * Loads lazily: the last file of the Lazy group "coach" registered by js/review/flows.js (first visit of the Coach page, or
 * when the browser is idle while Coaching mode is on). Tests: test/coach.smoke.js (COS-xx); the rules: test/coach-core.test.js. */
"use strict";
(() => {
  const C = CoachCore; const IT = LXP("coach.");
  const { html, raw } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const U = () => (S.ui.coach = S.ui.coach || { skip: [] });
  const co = () => S.settings.coach || {};
  /** Merge patch into settings.coach (tidied: entries for closed tasks and past days dropped) and save. */
  const saveCo = patch => setSetting("coach", C.tidy(Object.assign({}, co(), patch), S.tasks, today()));
  const tasks = () => Object.values(S.tasks);
  const hourOf = at => new Date(at).getHours();
  const mins = m => { const h = Math.floor(m / 60), r = Math.round(m % 60); return (h ? h + "h" : "") + (r || !h ? r + "m" : ""); }; // exact, where fmtEst rounds to its steps
  /** A button for ACT[act]; o: {primary, sm, id (data-id), v (data-v)}. */
  const btn = (act, label, o = {}) => html`<button type="button" class="btn ${o.primary ? "primary" : ""} ${o.sm ? "sm" : ""}" data-act="${act}" data-id="${o.id || ""}" data-v="${o.v || ""}">${label}</button>`;
  /** A task's project, due date and estimate on one line. */
  const meta = t => { const p = S.projects[t.projectId]; return [p && !p.inbox ? p.name : "", t.due ? IT("due", "due {when}", { when: fmtDate(t.due) }) : "", t.estimate ? mins(t.estimate) : ""].filter(Boolean).join(" · "); };
  const session = (kind, more) => { U().s = Object.assign({ kind }, more); renderBody(); };

  /* ----- do this now ----- */
  const WHY = { overdue: () => IT("whyOverdue", "it is overdue"), soon: () => IT("whySoon", "it is due soon"), important: () => IT("whyImportant", "you marked it important"), priority: () => IT("whyPriority", "it has a high priority"), postponed: () => IT("whyPostponed", "it has been put off several times"), focused: () => IT("whyFocused", "it is in Today's Focus"), quick: () => IT("whyQuick", "it takes five minutes or less") };
  /** Start the focus timer on task id for five minutes and open the Focus page: a start small enough to say yes to. */
  function startFive(id) {
    if (!S.tasks[id]) return;
    if (POMO.running) { toast(IT("timerBusy", "A focus session is already running.")); go("focus"); return; }
    S.ui.focusTask = id;
    Object.assign(POMO, { kind: "countdown", cycle: 0, mode: "work", over: false, base: 0, running: true, startedAt: Date.now(), sessionStart: Date.now(), endsAt: Date.now() + 5 * 60000 });
    pomoTrack(true); go("focus");
    toast(IT("fiveStarted", "Five minutes on this one task. Stopping after five is fine; most people keep going."));
  }
  /** The "Do this now" card: one task, why, and the ways to start it. compact: the Focus page's shorter form. */
  function nowCard(compact) {
    const pick = C.whatNow(tasks(), today(), U().skip);
    if (!pick) return compact ? "" : html`<section class="card coach-now"><h3>${IT("nowT", "Do this now")}</h3><p class="muted">${U().skip.length ? IT("nowNoMore", "That was every task that is ready. Start over to see them again.") : IT("nowEmpty", "Nothing is waiting to be done. Add a task, or enjoy the gap.")}</p>${U().skip.length ? btn("coach-again", IT("startOver", "Start over")) : ""}</section>`;
    const t = pick.t; const why = pick.reasons.map(r => WHY[r]()).join(", ");
    return html`<section class="card coach-now" aria-label="${IT("nowT", "Do this now")}"><h3>${IT("nowT", "Do this now")}</h3>
      <p class="coach-task"><button type="button" class="coach-name" data-act="open" data-id="${t.id}">${t.title || IT("untitled", "Untitled")}</button></p>
      <p class="muted">${meta(t)}${why ? html`${meta(t) ? " · " : ""}${IT("because", "Suggested because {why}.", { why })}` : ""}</p>
      <div class="hstack">${btn("coach-five", IT("five", "Start for 5 minutes"), { primary: true, id: t.id })}${pick.left ? btn("coach-skip", IT("else", "Something else"), { id: t.id }) : ""}${btn("coach-stuck", IT("stuckBtn", "I'm stuck on this"), { id: t.id })}${compact ? html`<button type="button" class="btn sm" data-act="nav" data-route="coach">${IT("openCoach", "Coach")}</button>${btn("coach-off", IT("turnOff", "Turn off"), { sm: true })}` : ""}</div>
      ${compact ? "" : html`<p class="muted coach-fine">${IT("nowWhy", "One task instead of a list: choosing is often the hard part. Five minutes is enough to count as started.")}</p>`}</section>`;
  }
  ACT["coach-five"] = (el, e, c) => startFive(c.id);
  ACT["coach-skip"] = (el, e, c) => { U().skip.push(c.id); renderBody(); };
  ACT["coach-again"] = () => { U().skip = []; renderBody(); };
  ACT["coach-stuck"] = (el, e, c) => { if (S.route !== "coach") go("coach"); session("unstick", { id: c.id }); };

  /* ----- one suggestion ----- */
  const OBS = {
    inbox: o => IT("oInbox", "{n} items are waiting in your Inbox. Clearing it takes a few minutes and empties your head.", o),
    overdue: o => IT("oOverdue", "{n} tasks are past their date, the oldest by {oldest} days. Old dates stop meaning anything: give each a new date or let it go.", o),
    unsorted: o => IT("oUnsorted", "{n} of your {of} open tasks have never been sorted by importance, so the list cannot tell you what matters.", o),
    noPlan: o => IT("oNoPlan", "{n} tasks are marked urgent and none is marked important but not urgent. Urgent things crowd out the ones that matter later.", o),
    stuck: o => IT("oStuck", "\"{title}\" has been put off {pushed} times. That usually means something about the task is in the way, not that you are lazy.", o),
    noPlanToday: o => IT("oNoPlanToday", "Nothing is chosen for today yet, out of {n} open tasks. Two minutes of planning saves the choosing later.", o),
    tooMuch: o => IT("oTooMuch", "Today holds {n} tasks, about {real} of work for a day with {room}. Something will not fit: choose what now.", { n: o.n, real: mins(o.real), room: mins(o.room) }),
    estimates: o => IT("oEstimates", "Your finished tasks took about {ratio} times their estimate ({n} tasks). The day plan now counts with that.", o),
    quick: o => IT("oQuick", "{n} tasks take five minutes or less. Doing them in one go clears the list quickly.", o),
    review: o => (o.days == null ? IT("oReviewNever", "You have not done a weekly review yet. It keeps the list something you can trust.") : IT("oReview", "Your last weekly review was {days} days ago. It keeps the list something you can trust.", o)),
    waiting: o => IT("oWaiting", "{n} things you are waiting for have not moved in two weeks. A short reminder to the other person often does it.", o),
    vital: o => IT("oVital", "{share}% of what you finished this month came from {top} of your {of} projects.", o),
  };
  const SESSIONS = { ai: () => IT("sAi", "Hand to AI"), sort: () => IT("sSort", "Sort by importance"), unstick: () => IT("sUnstick", "Unstick a task"), plan: () => IT("sPlan", "Plan the day"), quick: () => IT("sQuick", "Quick wins"), vital: () => IT("sVital", "The vital few"), habit: () => IT("sHabit", "Build a habit") };
  const ROUTE_LABEL = { inbox: () => IT("goInbox", "Open the Inbox"), review: () => IT("goReview", "Open Review"), waiting: () => IT("goWaiting", "Open Waiting For") };
  const obsList = () => C.observations({ tasks: tasks(), today: today(), now: Date.now(), settings: S.settings });
  /** The button an observation offers: its session, or the page it points to. */
  const obsAction = o => (o.session ? btn("coach-session", SESSIONS[o.session](), { primary: true, v: o.session, id: o.id0 }) : o.route ? html`<button type="button" class="btn primary" data-act="nav" data-route="${o.route}">${ROUTE_LABEL[o.route]()}</button>` : "");
  /** The "One suggestion" card: the heaviest observation, Not now, and the others on request. */
  function obsCard() {
    const list = obsList(); if (!list.length) return html`<section class="card"><h3>${IT("obsT", "One suggestion")}</h3><p class="muted">${IT("obsNone", "Nothing stands out in your list right now.")}</p></section>`;
    const o = list[0]; const rest = list.slice(1);
    return html`<section class="card coach-obs" aria-label="${IT("obsT", "One suggestion")}"><h3>${IT("obsT", "One suggestion")}</h3><p>${OBS[o.id](o)}</p>
      <div class="hstack">${obsAction(o)}${btn("coach-hide", IT("notNow", "Not now"), { v: o.id })}${rest.length ? btn("coach-more", U().more ? IT("fewer", "Show fewer") : IT("others", "{n} more", { n: rest.length })) : ""}</div>
      ${U().more ? html`<ul class="coach-rest">${rest.map(x => html`<li>${OBS[x.id](x)} ${x.session ? btn("coach-session", SESSIONS[x.session](), { sm: true, v: x.session, id: x.id0 }) : ""}${btn("coach-hide", IT("notNow", "Not now"), { sm: true, v: x.id })}</li>`)}</ul>` : ""}</section>`;
  }
  ACT["coach-hide"] = (el, e, c) => { saveCo({ hide: Object.assign({}, co().hide, { [c.v]: addDays(today(), 7) }) }); renderBody(); };
  ACT["coach-more"] = () => { U().more = !U().more; renderBody(); };
  ACT["coach-session"] = (el, e, c) => session(c.v, c.id ? { id: c.id } : {});
  ACT["coach-home"] = () => { U().s = null; renderBody(); };

  /* ----- sessions ----- */
  const head = (title, text) => html`<div class="coach-head"><button type="button" class="btn sm" data-act="coach-home">‹ ${IT("back", "Coach")}</button><h3>${title}</h3></div><p class="muted">${text}</p>`;
  /** A task as a line: its title (opens the task) and meta(). */
  const taskLine = t => html`<p class="coach-task"><button type="button" class="coach-name" data-act="open" data-id="${t.id}">${t.title || IT("untitled", "Untitled")}</button><span class="muted"> ${meta(t)}</span></p>`;
  const SES = {};

  /* Unstick a task: why it is stuck decides what helps. */
  const REASON = {
    big: () => [IT("rBig", "It is too big"), IT("rBigHelp", "Big tasks have no obvious place to begin. Name the first thing you could do in five minutes; it becomes the first step of the task's checklist.")],
    unclear: () => [IT("rUnclear", "I don't know what done looks like"), IT("rUnclearHelp", "A task you cannot picture finished is hard to start. Write what done means, then the first step.")],
    dread: () => [IT("rDread", "I dread it"), IT("rDreadHelp", "Putting off something unpleasant is a way of avoiding the feeling, and it is very common. Agree with yourself on five minutes only, and decide when: a plan tied to a moment is much more likely to happen.")],
    dull: () => [IT("rDull", "It is boring"), IT("rDullHelp", "Tie it to a moment that happens anyway, and pair it with something you like (music, a coffee). Five minutes is enough to count.")],
    blocked: () => [IT("rBlocked", "I am waiting for someone or something"), IT("rBlockedHelp", "Then it is not yours to do right now. Move it to Waiting For so it stops looking like a failure on your list.")],
    unneeded: () => [IT("rUnneeded", "It may not need doing"), IT("rUnneededHelp", "Letting a task go is a decision, not a defeat. Someday keeps it without the weight; archiving removes it from sight.")],
  };
  SES.unstick = s => {
    const t = S.tasks[s.id];
    if (!t || !C.active(t)) {
      const list = C.stuck(tasks(), today(), Date.now());
      return html`${head(SESSIONS.unstick(), IT("unstickPick", "Pick the task that keeps not happening."))}${list.length ? html`<div class="coach-list">${list.map(x => html`<div class="coach-row">${taskLine(x.t)}<span class="muted">${x.pushed ? IT("pushedN", "put off {n} times", { n: x.pushed }) : IT("ageN", "{n} days old", { n: x.age })}</span>${btn("coach-session", IT("thisOne", "This one"), { sm: true, v: "unstick", id: x.t.id })}</div>`)}</div>` : html`<p class="muted">${IT("unstickNone", "No task looks stuck. Use \"I'm stuck on this\" on any task the coach suggests.")}</p>`}`;
    }
    if (!s.reason) return html`${head(SESSIONS.unstick(), IT("unstickWhy", "What is in the way? There is no wrong answer."))}${taskLine(t)}<div class="coach-choices">${C.REASONS.map(r => btn("coach-reason", REASON[r]()[0], { v: r }))}</div>`;
    const [label, help] = REASON[s.reason](); const r = s.reason;
    const ends = r === "blocked" ? html`${btn("coach-apply", IT("toWaiting", "Move to Waiting For"), { primary: true, v: "waiting", id: t.id })}` : r === "unneeded" ? html`${btn("coach-apply", IT("toSomeday", "Move to Someday"), { primary: true, v: "someday", id: t.id })}${btn("coach-apply", IT("archive", "Archive it"), { v: "archive", id: t.id })}` : "";
    const form = ends ? "" : html`<form class="stack coach-form" data-form="coach-unstick" data-id="${t.id}">
      ${r === "unclear" ? html`<label class="lbl">${IT("fDone", "Done means")}<input class="ctl" name="done" maxlength="300" autocomplete="off"></label>` : ""}
      <label class="lbl">${IT("fStep", "The first small step (five minutes or less)")}<input class="ctl" name="step" maxlength="300" autocomplete="off" placeholder="${IT("fStepPh", "Open the file and write the heading")}"></label>
      <fieldset class="coach-if"><legend>${IT("fPlan", "When will you do it? (optional)")}</legend><label class="lbl">${IT("fIf", "If / when")}<input class="ctl" name="when" maxlength="200" autocomplete="off" placeholder="${IT("fIfPh", "I have finished my morning coffee")}"></label><label class="lbl">${IT("fThen", "then I will")}<input class="ctl" name="what" maxlength="200" autocomplete="off" placeholder="${IT("fThenPh", "work on it for five minutes")}"></label></fieldset>
      <div class="hstack"><button class="btn primary" name="go" value="five">${IT("saveFive", "Save and start for 5 minutes")}</button><button class="btn" name="go" value="save">${IT("save", "Save")}</button></div></form>`;
    return html`${head(SESSIONS.unstick(), label)}${taskLine(t)}<p>${help}</p>${form}<div class="hstack">${ends}${btn("coach-reason", IT("otherReason", "It is something else"), { v: "" })}</div>`;
  };
  ACT["coach-reason"] = (el, e, c) => { U().s.reason = c.v || null; renderBody(); };
  /** Move a task out of the way (Waiting For, Someday or the archive) with an Undo, then leave the session. */
  ACT["coach-apply"] = (el, e, c) => {
    const t = S.tasks[c.id]; if (!t) return; const prev = { status: t.status, focused: !!t.focused };
    if (c.v === "archive") archiveTask(t.id); else updateTask(t.id, { status: c.v, focused: false });
    toast(c.v === "waiting" ? IT("movedWaiting", "Moved to Waiting For.") : c.v === "someday" ? IT("movedSomeday", "Moved to Someday.") : IT("archived", "Archived."), () => { const x = S.tasks[t.id]; if (!x) return; Object.assign(x, { status: prev.status, focused: prev.focused, archivedAt: null }); saveTask(x); render(); });
    if (U().s && U().s.kind === "sort") nextSort(); else { U().s = null; render(); }
  };
  ACT["form:coach-unstick"] = (f, e) => {
    const t = S.tasks[f.dataset.id]; if (!t) return;
    const v = n => (f[n] ? f[n].value.trim() : ""); const patch = {}; const notes = [];
    if (v("done")) notes.push(IT("doneMeans", "Done means: {text}", { text: v("done") }));
    const plan = C.ifThen(v("when"), v("what"), [IT("ifWord", "If"), IT("thenWord", "then I will")]); if (plan) notes.push(plan);
    if (notes.length) patch.notes = (t.notes ? t.notes.replace(/\s+$/, "") + "\n\n" : "") + notes.join("\n");
    if (v("step")) patch.steps = [{ id: newId(), text: v("step"), done: false }].concat(t.steps || []);
    if (Object.keys(patch).length) updateTask(t.id, patch);
    const sub = e && /** @type {any} */ (e).submitter; const five = !!sub && sub.value === "five";
    U().s = null;
    if (five) startFive(t.id); else { toast(IT("saved", "Saved on the task.")); render(); }
  };

  /* Build a habit: small, and tied to something that already happens. */
  SES.habit = s => (s.made
    ? html`${head(SESSIONS.habit(), IT("habitMadeT", "Your habit is set up."))}<p class="coach-task">${s.made}</p><p>${IT("habitMade", "Mark it on the Habits page each time. A missed day changes nothing: studies of habit formation found that skipping one does not undo the progress. It takes weeks, not days, to feel automatic.")}</p><div class="hstack"><button type="button" class="btn primary" data-act="nav" data-route="habits">${IT("goHabits", "Open Habits")}</button>${btn("coach-home", IT("done", "Done"))}</div>`
    : html`${head(SESSIONS.habit(), IT("habitIntro", "A habit sticks when it is small enough to do on a bad day and has a clear cue. Tie it to something you already do every day."))}
    <form class="stack coach-form" data-form="coach-habit">
      <label class="lbl">${IT("hWant", "The habit you want")}<input class="ctl" name="want" maxlength="120" required autocomplete="off" placeholder="${IT("hWantPh", "Read more")}"></label>
      <label class="lbl">${IT("hTiny", "The two-minute version (what you will really do)")}<input class="ctl" name="tiny" maxlength="120" required autocomplete="off" placeholder="${IT("hTinyPh", "read one page")}"></label>
      <label class="lbl">${IT("hAnchor", "After I … (something you already do every day)")}<input class="ctl" name="anchor" maxlength="120" required autocomplete="off" placeholder="${IT("hAnchorPh", "brush my teeth in the evening")}"></label>
      <label class="lbl">${IT("hRemind", "Remind me at (optional)")}<input class="ctl" type="time" name="at"></label>
      <label class="coach-toggle"><input type="checkbox" name="streak"> ${IT("hStreak", "Count streaks (off by default: a streak can turn one missed day into a reason to stop)")}</label>
      <div class="hstack"><button class="btn primary">${IT("hCreate", "Create the habit")}</button></div></form>`);
  ACT["form:coach-habit"] = f => {
    const v = n => f[n].value.trim(); if (!v("tiny") || !v("anchor")) return;
    const title = IT("habitTitle", "After I {anchor}, I will {tiny}", { anchor: v("anchor"), tiny: v("tiny") }).slice(0, 200);
    S.settings.counters = (S.settings.counters || []).concat([{ id: newId(), countOnDay: {}, isOn: false, title, type: "click", icon: "", color: "", countdownMin: 30, trackStreaks: f.streak.checked, streakMin: 1, streakMode: "days", weeklyTarget: 3, streakWeekDays: [0, 1, 2, 3, 4, 5, 6], unit: "", remindAt: v("at") || null, note: v("want") }]);
    saveSettings(); U().s.made = title; renderBody();
  };

  /* Plan the day. */
  const SHAPE = { 135: () => IT("shape135", "1-3-5"), six: () => IT("shapeSix", "Six in order"), frog: () => IT("shapeFrog", "One frog, then two") };
  const SLOT = { big: () => IT("slotBig", "1 big"), medium: () => IT("slotMedium", "3 medium"), small: () => IT("slotSmall", "5 small"), ranked: () => IT("slotRanked", "Six, most important first"), frog: () => IT("slotFrog", "The frog: the one you least want to do"), after: () => IT("slotAfter", "Then two more") };
  SES.plan = s => {
    const shape = s.shape || co().shape || "135"; const T = today();
    if (!s.picks || s.shape !== shape) { s.shape = shape; s.picks = C.propose(shape, tasks(), T); }
    const slots = C.slots(shape); const used = new Set(slots.flatMap(x => s.picks[x.slot] || []));
    const picked = [...used].map(id => S.tasks[id]).filter(Boolean); const cal = C.calibration(tasks());
    const cap = C.capacity(picked, co().hours, cal.ratio || 1);
    const pool = C.candidates(tasks(), T, 30).filter(t => !used.has(t.id));
    return html`${head(SESSIONS.plan(), IT("planIntro", "A short list you can finish beats a long one you cannot. Pick a shape, adjust the proposal, and stop when the day is full."))}
      <div class="tabbar" role="tablist">${Object.keys(SHAPE).map(k => html`<button type="button" role="tab" aria-selected="${k === shape}" class="${k === shape ? "on" : ""}" data-act="coach-shape" data-v="${k}">${SHAPE[k]()}</button>`)}</div>
      ${slots.map(({ slot, n }) => html`<div class="group"><div class="group-h">${SLOT[slot]()}<span class="n">${(s.picks[slot] || []).length} / ${n}</span></div><div class="coach-list">${(s.picks[slot] || []).map(id => S.tasks[id]).filter(Boolean).map(t => html`<div class="coach-row">${taskLine(t)}${btn("coach-unpick", IT("remove", "Remove"), { sm: true, id: t.id })}</div>`)}${(s.picks[slot] || []).length ? "" : html`<p class="muted pad">${IT("slotEmpty", "Empty. Add a task from the list below, or leave it empty.")}</p>`}</div></div>`)}
      <p class="${cap.over ? "coach-warn" : "muted"}" role="status">${cap.over ? IT("capOver", "About {real} of work for a day with {room}. Remove something, or it will roll over.", { real: mins(cap.real), room: mins(cap.room) }) : IT("capOk", "About {real} of work for a day with {room}.", { real: mins(cap.real), room: mins(cap.room) })}${cal.ratio ? " " + IT("capRatio", "Counted at {ratio} times your estimates, which is how long your tasks have taken.", { ratio: cal.ratio }) : ""}${cap.unknown ? " " + IT("capUnknown", "{n} have no estimate.", { n: cap.unknown }) : ""}</p>
      <div class="hstack">${btn("coach-plan-apply", IT("planApply", "Make this today's plan"), { primary: true })}<label class="lbl coach-hours">${IT("hours", "Hours for tasks in a day")}<input class="ctl sm" type="number" min="1" max="16" step="0.5" value="${co().hours || 6}" data-act-change="coach-hours"></label></div>
      <div class="group"><div class="group-h">${IT("poolT", "Other tasks that are ready")}<span class="n">${pool.length}</span></div><div class="coach-list">${pool.map(t => html`<div class="coach-row">${taskLine(t)}<span class="hstack">${slots.filter(x => (s.picks[x.slot] || []).length < x.n).map(x => btn("coach-pick", slots.length > 1 ? IT("addTo", "Add: {slot}", { slot: SLOT[x.slot]() }) : IT("add", "Add"), { sm: true, id: t.id, v: x.slot }))}</span></div>`)}</div></div>`;
  };
  ACT["coach-shape"] = (el, e, c) => { U().s.shape = c.v; U().s.picks = null; saveCo({ shape: c.v }); renderBody(); };
  ACT["coach-pick"] = (el, e, c) => { const p = U().s.picks; (p[c.v] = p[c.v] || []).push(c.id); renderBody(); };
  ACT["coach-unpick"] = (el, e, c) => { const p = U().s.picks; Object.keys(p).forEach(k => { p[k] = p[k].filter(id => id !== c.id); }); renderBody(); };
  ACT["coach-hours"] = el => { saveCo({ hours: Math.max(1, Math.min(16, +el.value || 6)) }); renderBody(); };
  /** Make the picks today's plan: each gets My Day = today; as many as Today's Focus has room for are focused, in order. */
  ACT["coach-plan-apply"] = () => {
    const s = U().s; const T = today(); const ids = C.slots(s.shape).flatMap(x => s.picks[x.slot] || []).filter(id => S.tasks[id]);
    if (!ids.length) { toast(IT("planNone", "Add at least one task first.")); return; }
    const before = ids.map(id => ({ id, myDay: VS(S.tasks[id], "myDay") || null, focused: !!VS(S.tasks[id], "focused"), focusOrder: S.tasks[id].focusOrder }));
    const c = ctx(); let room = Engine.focusLimit(S.settings) - all().filter(x => VS(x, "focused") && isOpen(x) && Engine.startDayArrived(x, c) && !ids.includes(x.id)).length;
    ids.forEach((id, i) => { const focus = room-- > 0; updateTask(id, Object.assign({ myDay: T }, focus ? { focused: true, focusOrder: Date.now() + i } : {})); });
    saveCo({ planned: T }); U().s = null;
    toast(ids.length === 1 ? IT("planDone1", "1 task is planned for today.") : IT("planDoneN", "{n} tasks are planned for today.", { n: ids.length }), () => { before.forEach(b => { if (S.tasks[b.id]) updateTask(b.id, { myDay: b.myDay, focused: b.focused, focusOrder: b.focusOrder }); }); render(); });
    go("focus");
  };

  /* Sort by importance (Eisenhower), a few tasks at a time. Importance is asked; urgency is read from the dates. */
  const Q = { do: () => [IT("qDo", "Important and urgent: do it"), IT("qDoHelp", "This is today's kind of work.")], plan: () => [IT("qPlan", "Important, not urgent: give it a day"), IT("qPlanHelp", "These are the tasks that change things, and the easiest to keep postponing. A date protects them.")], delegate: () => [IT("qDelegate", "Urgent, not important: hand it on or keep it short"), IT("qDelegateHelp", "A deadline makes a task feel important even when it is not. Can someone else do it, or can it take ten minutes?")], drop: () => [IT("qDrop", "Neither: let it go"), IT("qDropHelp", "If it does not matter and nothing depends on it, it is allowed to leave the list.")] };
  const URG = { overdue: u => IT("uOverdue", "It was due {n} days ago.", { n: -u.days }), soon: u => (u.days ? IT("uSoon", "It is due in {n} days.", { n: u.days }) : IT("uToday", "It is due today.")), later: u => IT("uLater", "It is due in {n} days: there is time.", { n: u.days }), none: () => IT("uNone", "It has no due date: nothing outside makes it urgent.") };
  function nextSort() { const s = U().s; s.i++; s.imp = null; s.q = null; renderBody(); }
  SES.sort = s => {
    if (!s.ids) { s.ids = C.unsorted(tasks(), co().sorted, 12).map(t => t.id); s.i = 0; s.n = { do: 0, plan: 0, delegate: 0, drop: 0 }; }
    const t = S.tasks[s.ids[s.i]]; const T = today();
    if (!t) {
      const left = C.unsorted(tasks(), co().sorted).length; const did = Object.values(s.n).reduce((a, b) => a + b, 0);
      return html`${head(SESSIONS.sort(), did ? (did === 1 ? IT("sortDone1", "Sorted 1 task.") : IT("sortDoneN", "Sorted {n} tasks.", { n: did })) : IT("sortNone", "Every open task is sorted."))}${did ? html`<ul class="coach-rest">${C.QUADRANTS.filter(q => s.n[q]).map(q => html`<li>${Q[q]()[0]}: ${s.n[q]}</li>`)}</ul>` : ""}
        <div class="hstack">${left ? btn("coach-session", IT("sortMore", "Sort {n} more", { n: Math.min(12, left) }), { primary: true, v: "sort" }) : ""}<button type="button" class="btn" data-act="nav" data-route="boards">${IT("goBoards", "Open Boards (Eisenhower matrix)")}</button>${btn("coach-home", IT("done", "Done"))}</div>`;
    }
    const u = C.urgency(t, T); const progress = IT("progress", "{i} of {n}", { i: s.i + 1, n: s.ids.length });
    if (s.q) {
      const [label, help] = Q[s.q](); const tomorrow = addDays(T, 1), week = addDays(T, 7);
      const acts = s.q === "do" ? html`${btn("coach-sort-do", IT("toFocus", "Add to Today's Focus"), { primary: true, id: t.id, v: "focus" })}` : s.q === "plan" ? html`${btn("coach-sort-do", IT("planTomorrow", "Plan for tomorrow"), { primary: true, id: t.id, v: tomorrow })}${btn("coach-sort-do", IT("planWeek", "Plan for next week"), { id: t.id, v: week })}` : s.q === "delegate" ? html`${btn("coach-apply", IT("toWaiting", "Move to Waiting For"), { id: t.id, v: "waiting" })}` : html`${btn("coach-apply", IT("toSomeday", "Move to Someday"), { primary: true, id: t.id, v: "someday" })}${btn("coach-apply", IT("archive", "Archive it"), { id: t.id, v: "archive" })}`;
      return html`${head(SESSIONS.sort(), progress)}${taskLine(t)}<p><strong>${label}</strong></p><p class="muted">${help}</p><div class="hstack">${acts}${btn("coach-sort-next", IT("next", "Next task"))}</div>`;
    }
    return html`${head(SESSIONS.sort(), progress)}${taskLine(t)}
      ${s.imp == null ? html`<p><strong>${IT("askImp", "Would it matter in a month if this never got done?")}</strong></p><p class="muted">${URG[u.kind](u)}</p><div class="hstack">${btn("coach-imp", IT("yesMatters", "Yes, it matters"), { primary: true, v: "1" })}${btn("coach-imp", IT("noMatters", "Not really"), { v: "0" })}${btn("coach-sort-next", IT("skip", "Skip"))}</div>`
      : html`<p><strong>${IT("askUrg", "Does someone need it in the next few days?")}</strong></p><p class="muted">${URG[u.kind](u)}</p><div class="hstack">${btn("coach-urg", IT("yes", "Yes"), { v: "1" })}${btn("coach-urg", IT("no", "No"), { primary: true, v: "0" })}</div>`}`;
  };
  /** Record the answers on the task (the tags urgent and important) and show what its quadrant suggests. */
  function sorted(t, important, urgent) {
    const s = U().s; ["urgent", "important"].forEach(ensureTag);
    updateTask(t.id, { tags: C.sortTags(t, important, urgent) });
    if (!important && !urgent) saveCo({ sorted: Object.assign({}, co().sorted, { [t.id]: today() }) });
    s.q = C.quadrant(S.tasks[t.id]); s.n[s.q]++; renderBody();
  }
  ACT["coach-imp"] = (el, e, c) => { const s = U().s; const t = S.tasks[s.ids[s.i]]; if (!t) return; s.imp = c.v === "1"; const u = C.urgency(t, today()); if (u.kind === "overdue" || u.kind === "soon") sorted(t, s.imp, true); else renderBody(); };
  ACT["coach-urg"] = (el, e, c) => { const s = U().s; const t = S.tasks[s.ids[s.i]]; if (t) sorted(t, !!s.imp, c.v === "1"); };
  ACT["coach-sort-next"] = () => nextSort();
  ACT["coach-sort-do"] = (el, e, c) => { if (c.v === "focus") toggleFocus(c.id); else updateTask(c.id, { planned: c.v }); nextSort(); };

  /* The vital few (Pareto): a fifth of a list, chosen on purpose. */
  SES.vital = s => {
    const scope = s.scope || ""; const pool = C.candidates(tasks(), today(), 60).filter(t => !scope || t.projectId === scope);
    const quota = C.vitalQuota(pool.length); s.picks = (s.picks || []).filter(id => pool.some(t => t.id === id));
    const vp = C.vitalProjects(tasks(), Date.now()); const projects = Object.values(S.projects).filter(p => !p.deletedAt && !p.inbox && p.status !== "archived" && tasks().some(t => C.active(t) && t.projectId === p.id));
    return html`${head(SESSIONS.vital(), IT("vitalIntro", "A few tasks usually carry most of the result. Which ones would make the rest easier or unnecessary? Pick at most {quota} of these {n}.", { quota, n: pool.length }))}
      <label class="lbl">${IT("scope", "Look at")}<select class="ctl sm" data-act-change="coach-scope"><option value="">${IT("scopeAll", "Everything that is ready")}</option>${projects.map(p => html`<option value="${p.id}" ${p.id === scope ? "selected" : ""}>${p.name}</option>`)}</select></label>
      ${vp.total >= 15 && vp.projects.length >= 2 ? html`<p class="muted">${IT("vitalHist", "In the last 30 days, {share}% of what you finished came from {top} of {of} projects.", { share: Math.round(vp.share * 100), top: vp.top, of: vp.projects.length })}</p>` : ""}
      <div class="coach-list">${pool.map(t => html`<label class="coach-row coach-check"><input type="checkbox" data-act-change="coach-vpick" data-id="${t.id}" ${s.picks.includes(t.id) ? "checked" : ""} ${!s.picks.includes(t.id) && s.picks.length >= quota ? "disabled" : ""}><span>${t.title || IT("untitled", "Untitled")}<span class="muted"> ${meta(t)}</span></span></label>`)}</div>
      <p class="muted" role="status">${IT("vitalCount", "{n} of {quota} chosen.", { n: s.picks.length, quota })}</p>
      <div class="hstack">${btn("coach-vital-apply", IT("vitalApply", "Mark them important"), { primary: true })}</div>`;
  };
  ACT["coach-scope"] = el => { U().s.scope = el.value; U().s.picks = []; renderBody(); };
  ACT["coach-vpick"] = (el, e, c) => { const s = U().s; s.picks = el.checked ? s.picks.concat([c.id]) : s.picks.filter(id => id !== c.id); renderBody(); };
  ACT["coach-vital-apply"] = () => {
    const ids = (U().s.picks || []).filter(id => S.tasks[id]); if (!ids.length) { toast(IT("vitalNone", "Choose at least one task first.")); return; }
    ensureTag("important"); const before = ids.map(id => ({ id, tags: (S.tasks[id].tags || []).slice() }));
    ids.forEach(id => { const t = S.tasks[id]; updateTask(id, { tags: C.sortTags(t, true, (t.tags || []).includes("urgent")) }); });
    U().s = null; toast(ids.length === 1 ? IT("vitalDone1", "1 task marked important. It now comes first in the coach's suggestions.") : IT("vitalDoneN", "{n} tasks marked important. They now come first in the coach's suggestions.", { n: ids.length }), () => { before.forEach(b => { if (S.tasks[b.id]) updateTask(b.id, { tags: b.tags }); }); render(); });
    renderBody();
  };

  /* Hand to AI: what an assistant can draft, what it can only prepare, what stays with a person. */
  const AI_WHY = { draft: () => IT("aiDraft", "text or information work: an assistant can give you a first draft to check"), human: () => IT("aiHuman", "it needs you: being there, a relationship, a signature or a decision you answer for"), private: () => IT("aiPrivate", "it may involve private material: leave names, numbers and documents out of what you paste") };
  const AI_GROUP = { good: () => [IT("aiGood", "Good to hand over"), IT("aiGoodH", "Ask for a draft, then check it. You stay responsible for what goes out.")], partly: () => [IT("aiPartly", "An assistant can prepare it"), IT("aiPartlyH", "Have it draft the words, the agenda or the questions; the doing is yours.")], poor: () => [IT("aiPoor", "Better kept by you"), IT("aiPoorH", "An assistant cannot do these, and should not decide them.")] };
  SES.ai = () => {
    const sp = C.aiSplit(tasks(), today()); const any = sp.good.length + sp.partly.length + sp.poor.length;
    return html`${head(SESSIONS.ai(), IT("aiIntro", "A guess from the words of each task's title (English words only), to help you decide. Copy a prompt copies text to your clipboard; nothing leaves this device until you paste it somewhere."))}
      ${any ? "" : html`<p class="muted pad">${IT("aiNone", "No task's title says clearly what kind of work it is.")}</p>`}
      ${["good", "partly", "poor"].filter(k => sp[k].length).map(k => html`<div class="group"><div class="group-h">${AI_GROUP[k]()[0]}<span class="n">${sp[k].length}</span></div><p class="muted">${AI_GROUP[k]()[1]}</p><div class="coach-list">${sp[k].map(t => { const f = C.aiFit(t); return html`<div class="coach-row"><div class="coach-ai">${taskLine(t)}<span class="muted">${f.why.map(w => AI_WHY[w]()).join("; ")}</span></div>${k === "poor" ? "" : btn("coach-ai-copy", IT("aiCopy", "Copy a prompt"), { sm: true, id: t.id })}</div>`; })}</div></div>`)}`;
  };
  ACT["coach-ai-copy"] = (el, e, c) => {
    const t = S.tasks[c.id]; if (!t) return;
    const text = C.aiPrompt(t, [IT("aiP1", "Help me with this task:"), IT("aiP2", "What I know so far:"), IT("aiP3", "Give me a first draft I can check and edit. If something important is missing, ask me before assuming it.")]);
    navigator.clipboard.writeText(text).then(() => toast(IT("aiCopied", "Prompt copied. Check it for private details before you paste it.")), () => toast(IT("aiCopyFail", "The prompt could not be copied.")));
  };

  /* Quick wins. */
  SES.quick = () => {
    const list = C.quickWins(tasks(), today());
    return html`${head(SESSIONS.quick(), IT("quickIntro", "Tasks with an estimate of five minutes or less. Do them in one go; small finishes make the next start easier."))}${list.length ? raw(listHTML(list)) : html`<p class="muted pad">${IT("quickNone", "No task has an estimate of five minutes or less. Give short tasks a small estimate and they will show up here.")}</p>`}`;
  };

  /* ----- what the history says ----- */
  function historyCard() {
    const ts = tasks(); const cal = C.calibration(ts); const pk = C.peakHours(ts, Date.now(), hourOf); const vp = C.vitalProjects(ts, Date.now());
    const lines = [];
    if (cal.ratio) lines.push(IT("hCal", "Tasks took about {ratio} times their estimate ({n} finished tasks with both numbers; {over}% ran over). Nearly everyone underestimates their own tasks.", { ratio: cal.ratio, n: cal.n, over: Math.round(cal.over * 100) }));
    if (pk) { const hh = h => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" }); lines.push(IT("hPeak", "{share}% of your tasks are finished between {from} and {to}. That may be your best time for the hard one.", { share: Math.round(pk.share * 100), from: hh(pk.from), to: hh(pk.from + 3) })); }
    if (vp.total >= 15 && vp.projects.length >= 2) lines.push(IT("vitalHist", "In the last 30 days, {share}% of what you finished came from {top} of {of} projects.", { share: Math.round(vp.share * 100), top: vp.top, of: vp.projects.length }));
    return html`<section class="card"><h3>${IT("histT", "What your history says")}</h3>${lines.length ? html`<ul class="coach-rest">${lines.map(l => html`<li>${l}</li>`)}</ul>` : html`<p class="muted">${IT("histNone", "Not enough finished tasks yet. Estimates and tracked time on tasks make this useful.")}</p>`}</section>`;
  }

  /* ----- methods and the quiz ----- */
  const EV = { well: () => IT("evWell", "Well studied"), some: () => IT("evSome", "Some evidence"), lore: () => IT("evLore", "Tradition; little research") };
  /* id → [evidence, name, the rule, fits, backfires, session or route to try it] */
  const METHOD = {
    ifthen: () => ["well", IT("mIfthen", "If-then plans"), IT("mIfthenR", "Decide in advance: \"If it is X, then I will do Y.\" The moment then starts the action, so you do not have to."), IT("mIfthenF", "Starting, and anything you keep meaning to do."), IT("mIfthenB", "Vague cues (\"when I have time\") do nothing."), "s:unstick"],
    fivemin: () => ["lore", IT("mFive", "The five-minute start"), IT("mFiveR", "Agree to work on it for five minutes only. Starting is the hard part; continuing is easier."), IT("mFiveF", "Dread, boredom, a task that feels too big."), IT("mFiveB", "Rarely; it just may not be enough for deep work."), ""],
    habit: () => ["some", IT("mHabit", "Tiny habits tied to a cue"), IT("mHabitR", "Make the action small and attach it to something you already do. Repetition in the same context makes it automatic over weeks."), IT("mHabitF", "Anything you want to do regularly."), IT("mHabitB", "Starting too big, or counting streaks so strictly that one miss ends it."), "s:habit"],
    eisenhower: () => ["lore", IT("mEis", "Eisenhower matrix"), IT("mEisR", "Sort by importance and urgency: do, schedule, hand on, drop."), IT("mEisF", "An overloaded list where everything feels pressing."), IT("mEisB", "People overrate urgency (this part is well studied), so ask about importance first."), "s:sort"],
    pareto: () => ["lore", IT("mPareto", "Pareto (80/20)"), IT("mParetoR", "A few tasks produce most of the result. Find them and do them first."), IT("mParetoF", "Bloated projects and long lists."), IT("mParetoB", "As an excuse to skip chores that still have to happen."), "s:vital"],
    frog: () => ["lore", IT("mFrog", "Eat the frog"), IT("mFrogR", "Do the task you least want to do first."), IT("mFrogF", "Procrastination on one known task."), IT("mFrogB", "If mornings are not your best hours: do it at your peak instead."), "s:plan"],
    135: () => ["lore", IT("m135", "1-3-5"), IT("m135R", "One big, three medium and five small tasks a day."), IT("m135F", "As a limit on how much a day can hold."), IT("m135B", "Days full of meetings: shrink it."), "s:plan"],
    six: () => ["lore", IT("mSix", "Six in order (Ivy Lee)"), IT("mSixR", "Each evening, write six tasks for tomorrow in order of importance; work down the list."), IT("mSixF", "People who want the simplest possible system."), IT("mSixB", "When interruptions decide your day."), "s:plan"],
    timebox: () => ["some", IT("mTimebox", "Timeboxing"), IT("mTimeboxR", "Give each task a slot in the calendar."), IT("mTimeboxF", "Days you control."), IT("mTimeboxB", "Days with many interruptions: leave gaps and plan for them."), "r:calendar"],
    pomodoro: () => ["some", IT("mPomo", "Pomodoro"), IT("mPomoR", "Work 25 minutes on one task, rest 5, repeat."), IT("mPomoF", "Staying on one task; taking breaks before you are worn out."), IT("mPomoB", "Work that needs long unbroken stretches."), "r:focus"],
    twomin: () => ["lore", IT("mTwo", "The two-minute rule"), IT("mTwoR", "If it takes two minutes, do it now."), IT("mTwoF", "Clearing an Inbox."), IT("mTwoB", "As a way to stay busy and avoid the big task."), "s:quick"],
    review: () => ["some", IT("mReview", "Weekly review"), IT("mReviewR", "Once a week: empty the Inbox, update the lists, choose next week."), IT("mReviewF", "Keeping a list you trust; a made plan stops unfinished things from nagging."), IT("mReviewB", "When it grows into a long ritual you start to avoid."), "r:review"],
  };
  /** A method's Try it button; go is "s:<session>" or "r:<route>". */
  const tryBtn = go => (!go ? "" : go[0] === "s" ? btn("coach-session", IT("try", "Try it"), { sm: true, v: go.slice(2) }) : html`<button type="button" class="btn sm" data-act="nav" data-route="${go.slice(2)}">${IT("try", "Try it")}</button>`);
  /** One method, folded: name, evidence label, the rule, where it fits and backfires. plain: no Try it. */
  const methodHTML = (id, plain) => { const [ev, name, rule, fits, bad, go0] = METHOD[id](); const go = plain ? "" : go0; return html`<details class="coach-method"><summary>${name} <span class="coach-ev coach-ev-${ev}">${EV[ev]()}</span></summary><p>${rule}</p><p><strong>${IT("fits", "Fits")}:</strong> ${fits}</p><p><strong>${IT("backfires", "Backfires")}:</strong> ${bad}</p>${tryBtn(go)}</details>`; };
  const QUIZ_Q = { trouble: () => [IT("zTrouble", "What is hardest?"), { choosing: IT("zChoosing", "Choosing what to do"), starting: IT("zStarting", "Getting started"), finishing: IT("zFinishing", "Staying on it"), toomuch: IT("zTooMuch", "There is too much"), forgetting: IT("zForgetting", "Things slip through") }], day: () => [IT("zDay", "What are your days like?"), { meetings: IT("zMeetings", "Full of meetings"), open: IT("zOpen", "Mostly my own"), interrupted: IT("zInterrupted", "Often interrupted") }], style: () => [IT("zStyle", "What do you like?"), { simple: IT("zSimple", "As simple as possible"), structured: IT("zStructured", "A clear structure"), flexible: IT("zFlexible", "Room to move") }] };
  /** The quiz and the methods. plain: Coaching mode is off, so the methods are reading matter only (no quiz, no Try it). */
  function methodsCard(plain) {
    const a = U().quiz || {}; const rec = C.recommend(a); const all3 = Object.keys(QUIZ_Q).every(q => a[q]);
    return html`${plain ? "" : html`<section class="card"><h3>${IT("quizT", "Which method suits me?")}</h3><div class="coach-quiz">${Object.keys(QUIZ_Q).map(q => { const [label, opts] = QUIZ_Q[q](); return html`<label class="lbl">${label}<select class="ctl sm" data-act-change="coach-quiz" data-v="${q}"><option value="">${IT("choose", "Choose…")}</option>${Object.keys(opts).map(k => html`<option value="${k}" ${a[q] === k ? "selected" : ""}>${opts[k]}</option>`)}</select></label>`; })}</div>
      ${all3 && rec.length ? html`<p>${IT("quizRec", "Try these, one at a time. A method is a tool: keep what helps and drop the rest.")}</p>${rec.map(r => (METHOD[r.id] ? methodHTML(r.id) : ""))}` : ""}</section>`}
      <section class="card"><h3>${IT("methodsT", "The methods")}</h3><p class="muted">${IT("methodsNote", "Most productivity methods are tradition, not science. The labels say how well each is studied.")}</p>${Object.keys(METHOD).sort((x, y) => ["well", "some", "lore"].indexOf(METHOD[x]()[0]) - ["well", "some", "lore"].indexOf(METHOD[y]()[0])).map(id => methodHTML(id, plain))}</section>`;
  }
  ACT["coach-quiz"] = (el, e, c) => { U().quiz = Object.assign({}, U().quiz, { [c.v]: el.value }); if (Object.keys(QUIZ_Q).every(q => U().quiz[q])) saveCo({ method: (C.recommend(U().quiz)[0] || {}).id || null }); renderBody(); };
  ACT["coach-mode"] = el => { setSetting("coachMode", !!el.checked); U().s = null; renderBody(); };
  ACT["coach-off"] = () => { setSetting("coachMode", false); toast(IT("offToast", "Coaching mode is off. Turn it on again on the Coach page."), () => { setSetting("coachMode", true); render(); }); render(); };

  /* ----- the page ----- */
  const CARDS = ["unstick", "habit", "plan", "ai", "sort", "vital", "quick"];
  const CARD_TEXT = { unstick: () => IT("cUnstick", "For the task that keeps not happening: find what is in the way and a first step."), habit: () => IT("cHabit", "Turn something you want to do regularly into a small action with a cue."), plan: () => IT("cPlan", "Choose a short list for today and check it fits the day."), sort: () => IT("cSort", "Mark what matters and what is merely urgent, a few tasks at a time."), vital: () => IT("cVital", "Find the fifth of a list that carries most of the result."), quick: () => IT("cQuick", "Clear the five-minute tasks in one go."), ai: () => IT("cAi", "See which tasks an AI assistant could draft for you, and which are better kept by you.") };
  /** The Coaching mode switch: on or off at any time; off is the default and suggests nothing anywhere. */
  const switchCard = () => html`<section class="card coach-switch"><label class="coach-toggle"><input type="checkbox" role="switch" data-act-change="coach-mode" ${S.settings.coachMode ? "checked" : ""}> <strong>${IT("mode", "Coaching mode")}</strong></label><p class="muted coach-fine">${S.settings.coachMode ? IT("modeOn", "On: this page suggests one task and one thing about your list, and \"Do this now\" shows at the top of Focus. Turn it off here or on that card at any time.") : IT("modeOff", "Off: nothing is suggested anywhere. Turn it on for one task to do now, guided sessions for getting unstuck, building habits and planning the day, and what your own history says.")} ${IT("modeNote", "The coach works from your tasks on this device. It sends nothing anywhere and needs no AI.")}</p></section>`;
  BODY.coach = () => {
    const s = U().s;
    if (!S.settings.coachMode) return String(html`<div class="coach">${switchCard()}${methodsCard(true)}</div>`);
    if (s && SES[s.kind]) return String(html`<div class="coach coach-session">${SES[s.kind](s)}</div>`);
    return String(html`<div class="coach">${switchCard()}${nowCard(false)}${obsCard()}
      <section aria-label="${IT("sessionsT", "Guided sessions")}"><h3 class="group-h">${IT("sessionsT", "Guided sessions")}</h3><div class="rh-cards">${CARDS.map(k => html`<div class="card rh-card"><h3>${SESSIONS[k]()}</h3><p>${CARD_TEXT[k]()}</p><div class="hstack">${btn("coach-session", IT("start", "Start"), { v: k })}</div></div>`)}</div></section>
      ${historyCard()}${methodsCard(false)}</div>`);
  };
  Layers.add("body:focus", (a, inner) => (S.settings.coachMode && !(POMO.running && POMO.mode === "work") ? String(html`<div class="coach coach-inline">${nowCard(true)}</div>`) : "") + inner(a));

  addStyle(`
  .coach{display:flex;flex-direction:column;gap:14px}.coach h3{margin:0 0 6px}.coach-now{border-left:4px solid var(--accent)}.coach-task{margin:4px 0;font-size:17px}
  .coach-name{font-weight:600;background:none;border:0;padding:0;color:var(--fg);cursor:pointer;text-align:left;font-size:inherit;overflow-wrap:anywhere}.coach-name:hover{text-decoration:underline}
  .coach-fine{font-size:12px;margin:8px 0 0}.coach-rest{margin:8px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:6px}.coach-head{display:flex;align-items:center;gap:10px}.coach-head h3{margin:0}
  .coach-list{display:flex;flex-direction:column}.coach-row{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:6px 4px;border-bottom:1px solid var(--line);flex-wrap:wrap}.coach-row .coach-task{font-size:15px;margin:0;flex:1;min-width:180px}
  .coach-check{justify-content:flex-start;cursor:pointer}.coach-choices{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.coach-form{max-width:560px}.coach-if{border:1px solid var(--line);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:8px}
  .coach-warn{color:var(--warn);font-weight:600}.coach-hours{display:flex;align-items:center;gap:6px;margin-left:auto}.coach-hours input{width:70px}.coach-quiz{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:8px}
  .coach-method{border-bottom:1px solid var(--line);padding:6px 0}.coach-method summary{cursor:pointer;font-weight:600}.coach-method p{margin:6px 0}.coach-ev{font-size:11px;font-weight:500;padding:1px 7px;border-radius:999px;border:1px solid var(--line);margin-left:6px;white-space:nowrap}
  .coach-ai{flex:1;min-width:200px;display:flex;flex-direction:column;gap:2px}.coach-toggle{display:flex;gap:8px;align-items:baseline;cursor:pointer}.coach-toggle input{flex:none}.coach-ev-well{border-color:var(--ok);color:var(--ok)}.coach-inline{margin-bottom:12px}
  `);
})();
