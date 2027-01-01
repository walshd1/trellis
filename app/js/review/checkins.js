/* Check-ins (prefix ckn, strings ckn.*): while the person works in Trellis, now and then one short question that keeps the
 * task list true, with the answer one press away ("All 3 steps are done. Mark the task done?"). Off by default.
 *
 * What it watches, all of it inside this page and only while check-ins are on: when a key or button was last pressed (the
 * time, never which key), minutes of writing, which tasks were opened how often, the timer, and events that ended. These are
 * kept in memory, except the time of the last activity (device preference "ckSeen"), which tells a break from a reload.
 * Nothing is sent or synced. Work in other programs: js/review/checkin-desktop.js. The rules are js/review/checkin-core.js.
 *
 * When: never while typing, in a dialog, in a focus session, with the app locked or out of sight; at a natural break (ten
 * seconds without a key, or after a change of page or a finished task).
 * Draws the Settings section "Check-ins and rewards" (both switches). ACT ckn-*, form:ckn-done, form:ckn-plan. Settings
 * written: checkinMode, checkins, rewardMode (none in SYNC_KEYS). An if-then plan goes into the task's notes and the coach's
 * record of techniques (settings.coach.log), as js/review/coach.js does it.
 * Loads lazily: with the Lazy group "checkins" (js/review/flows.js): when Settings draws the section, or at start
 * while check-ins are on. Tests: test/checkins.smoke.js (CKS-xx), test/checkin-core.test.js (CKC-xx). */
"use strict";
const Checkins = (() => {
  const C = CheckinCore, { html } = HtmlTag, IT = LXP("ckn."); const MIN = 6e4, CARD = "checkin";
  const act = { active: 0, writing: 0, opens: {}, away: 0 }; let lastInput = 0, lastKey = 0, lastWrite = 0, lastTick = 0, asked = null, timer = 0;
  const on = () => S.settings.checkinMode === true, cfg = () => S.settings.checkins || {};
  const save = c => setSetting("checkins", c);
  const title = id => (S.tasks[id] || {}).title || "";

  /* ----- what happened ----- */
  /** Note activity now; a long time since the last one counts as having been away. */
  function touch() {
    const t = Date.now(); const before = lastInput || +lpGet("ckSeen", 0) || 0;
    if (before && t - before >= 90 * MIN) { act.away = t - before; act.active = act.writing = 0; act.opens = {}; }
    lastInput = t;
  }
  const isWriting = el => !!el && (el.isContentEditable || el.tagName === "TEXTAREA") && el.id !== "qa" && !!el.closest("#view");
  document.addEventListener("keydown", e => { if (!on()) return; touch(); lastKey = lastInput; if (isWriting(e.target)) lastWrite = lastInput; }, true);
  document.addEventListener("pointerdown", () => { if (on()) touch(); }, true);
  Hooks.on("drawer:open", id => { if (on()) act.opens[id] = (act.opens[id] || 0) + 1; });
  Hooks.on("task:saved", ({ t }) => { act.active = act.writing = 0; if (t) delete act.opens[t.id]; if (on() && asked && about(asked).includes(t && t.id)) refresh(); });
  Hooks.on("task:completed", () => soon()); Hooks.on("route:changed", () => soon());
  const about = q => q.ids || (q.id ? [q.id] : []);
  /** The card on screen is about tasks that changed elsewhere: take it away once the question no longer stands. */
  function refresh() { const left = about(asked).filter(id => S.tasks[id] && isOpen(S.tasks[id])); if (!left.length && asked.kind !== "meeting") { asked = null; CueCard.close(CARD); } }

  /** Today's calendar events that have ended, with times in ms. */
  function ended() {
    try { const d = today(); return calEventsOn(d, listCalEvents(d, d)).filter(e => !e.allDay && String(e.start).length > 10 && e.end).map(e => ({ id: String(e.id || e.title + e.start), title: e.title || "", start: Date.parse(e.start), end: Date.parse(e.end) })); } catch (e) { return []; }
  }
  /** What the rules look at. */
  function state() {
    const d = new Date(), tr = S.settings.tracking;
    return { tasks: Object.values(S.tasks), now: d.getTime(), today: today(), hour: d.getHours(), act: { active: Math.floor(act.active), writing: Math.floor(act.writing), opens: act.opens, away: act.away }, timer: tr && tr.taskId ? { id: tr.taskId, since: +tr.since || d.getTime() } : null, events: ended(), cfg: cfg() };
  }
  /** Whether this is a bad moment for a question. */
  const busy = () => document.hidden || !mw.hidden || document.body.classList.contains("cap-open") || (POMO.running && POMO.mode === "work") || isLocked() || Date.now() - lastKey < 1e4 || !!CueCard.current();

  /** Ask the one question that is worth asking now, if any. → its kind, or "" */
  function check() {
    if (!on() || !S.ready || busy()) return "";
    const s = state(), q = C.next(s); if (!q) return "";
    asked = q; save(C.shown(cfg(), s)); if (q.kind === "back") act.away = 0;
    CueCard.show(card(q)); return q.kind;
  }
  /** Look again in a moment: a page change or a finished task is a natural break. */
  function soon() { if (!on()) return; clearTimeout(timer); timer = window.setTimeout(check, 1500); }
  /** Every 15 seconds: add to the minutes of work and writing, store the time of the last activity, and look for a question. */
  function tick() {
    const t = Date.now(), m = lastTick ? Math.min(1, (t - lastTick) / MIN) : 0; lastTick = t; if (!on()) return;
    if (!document.hidden && lastInput && t - lastInput < 2 * MIN) { act.active += m; if (lastWrite && t - lastWrite < 2 * MIN) act.writing += m; }
    if (lastInput && t - (+lpGet("ckSeen", 0) || 0) > MIN) lpSet("ckSeen", lastInput);
    check();
  }
  window.setInterval(tick, 15e3);

  /* ----- the questions ----- */
  const btn = (a, label, o = {}) => html`<button type="button" class="btn ${o.primary ? "primary" : ""}" data-act="${a}" data-v="${o.v || ""}">${label}</button>`;
  const many = (n, one, more) => (n === 1 ? one : more);
  const hours = m => (m < 120 ? IT("mins", "{n} minutes", { n: m }) : IT("hours", "{n} hours", { n: Math.round(m / 60) }));
  /** The tasks as tick boxes, with one button that finishes the ticked ones. */
  const tickList = q => html`<form data-form="ckn-done"><div class="cue-list">${q.ids.map(id => html`<label><input type="checkbox" name="id" value="${id}"><span>${title(id)}</span></label>`)}</div>
    <div class="cue-acts"><button type="submit" class="btn primary">${IT("markTicked", "Mark ticked as done")}</button>${btn("ckn-tomorrow", IT("restTomorrow", "Plan the rest for tomorrow"))}</div></form>`;
  /** kind → {title, text, acts} for the question q. */
  const ASK = {
    steps: q => ({ title: IT("stepsT", "All steps done. Is the task done?"), text: IT("stepsP", "“{title}”: all {n} steps are ticked.", q), acts: html`${btn("ckn-finish", IT("markDone", "Mark done"), { primary: true })}${btn("ckn-open", IT("addStep", "There is more to do"))}` }),
    timer: q => ({ title: IT("timerT", "Still working on this?"), text: IT("timerP", "The timer for “{title}” has run for {time}.", { title: q.title, time: hours(q.mins) }), acts: html`${btn("ckn-did", IT("still", "Yes, still on it"), { primary: true })}${btn("ckn-finish", IT("markDone", "Mark done"))}${btn("ckn-stop", IT("stop", "Stop the timer"))}` }),
    meeting: q => ({ title: IT("meetT", "Anything to do after that meeting?"), text: IT("meetP", "“{title}” has just ended.", q), acts: html`${btn("ckn-add", IT("addTask", "Add a task"), { primary: true })}${btn("ckn-did", IT("nothing", "Nothing to add"))}` }),
    back: q => ({ title: IT("backT", "Welcome back. Did any of these get done?"), text: many(q.n, IT("backOne", "This one was for today."), IT("backMany", "These were for today. Tick what is finished.")), acts: tickList(q) }),
    revisit: q => ({ title: IT("revT", "You keep coming back to this one"), text: IT("revP", "“{title}”: opened {n} times without a change. Deciding when and where you will do it is the best-tested way to get it done.", q), acts: html`${btn("ckn-plan", IT("planIt", "Decide when"), { primary: true })}${btn("ckn-finish", IT("already", "It is done"))}${btn("ckn-tomorrow", IT("tomorrow", "Plan for tomorrow"))}` }),
    writing: q => ({ title: IT("writeT", "Anything to do from what you wrote?"), text: IT("writeP", "You have been writing for {time} and no task was added.", { time: hours(q.mins) }), acts: html`${btn("ckn-add", IT("addTask", "Add a task"), { primary: true })}${btn("ckn-did", IT("nothing", "Nothing to add"))}` }),
    evening: q => ({ title: IT("eveT", "Before you stop: is today's list right?"), text: many(q.n, IT("eveOne", "One task is left. Unfinished is fine: it only needs a place."), IT("eveMany", "{n} tasks are left. Unfinished is fine: they only need a place.", q)), acts: tickList(q) }),
    stale: q => ({ title: IT("staleT", "Is the list still right?"), text: IT("staleP", "It has not changed in {time} of work.", { time: hours(q.mins) }), acts: html`${btn("ckn-list", IT("look", "Look at today's list"), { primary: true })}${btn("ckn-add", IT("addTask", "Add a task"))}${btn("ckn-did", IT("isRight", "It is right"))}` }),
  };
  /** The card for question q. */
  function card(q) {
    const a = ASK[q.kind](q);
    return { id: CARD, title: a.title, say: a.text, tone: "ask", onClose: () => answer("no"), body: html`<p>${a.text}</p>${q.ids ? a.acts : html`<div class="cue-acts">${a.acts}</div>`}<div class="cue-quiet"><button type="button" class="cue-link" data-act="cue-close">${IT("no", "Not now")}</button><button type="button" class="cue-link" data-act="ckn-never">${IT("never", "Stop asking this")}</button></div>` };
  }
  /** Store the answer how ("did", "no", "never") and take the card away. → the question */
  function answer(how) { const q = asked; if (!q) return null; asked = null; save(C.answered(cfg(), q, how, Date.now())); CueCard.close(CARD); return q; }

  /** Plan open tasks for tomorrow: planned (and My Day) move, a deadline stays. Undo puts them back. */
  function planTomorrow(ids) {
    const d = addDays(today(), 1); const old = ids.filter(id => S.tasks[id] && isOpen(S.tasks[id])).map(id => ({ id, planned: S.tasks[id].planned || null, myDay: S.tasks[id].myDay || null, focused: !!S.tasks[id].focused })); if (!old.length) return;
    old.forEach(o => updateTask(o.id, { planned: d, focused: false, myDay: null }));
    toast(many(old.length, IT("movedOne", "Planned for tomorrow. Its deadline did not change."), IT("moved", "{n} tasks planned for tomorrow. Their deadlines did not change.", { n: old.length })), () => { old.forEach(o => { if (S.tasks[o.id]) updateTask(o.id, { planned: o.planned, myDay: o.myDay, focused: o.focused }); }); render(); }); render();
  }
  ACT["ckn-did"] = () => { answer("did"); };
  ACT["ckn-never"] = () => { const before = cfg(), q = answer("never"); if (q) toast(IT("neverToast", "That question will not come back. Settings → Focus has the list."), () => save(before)); };
  ACT["ckn-finish"] = () => { const q = answer("did"); if (q && S.tasks[q.id]) { completeTask(q.id); render(); } };
  ACT["ckn-open"] = () => { const q = answer("did"); if (q && S.tasks[q.id]) openDrawer(q.id); };
  ACT["ckn-stop"] = () => { if (answer("did") && window.spStop) { window.spStop(); render(); } };
  ACT["ckn-add"] = () => { if (answer("did")) openCapture(""); };
  ACT["ckn-list"] = () => { if (answer("did")) go("focus"); };
  ACT["ckn-tomorrow"] = el => { const f = el.closest("form"), ticked = f ? [...f.querySelectorAll("input:checked")].map(x => x.value) : []; const q = answer("did"); if (!q) return; ticked.forEach(id => { if (S.tasks[id]) completeTask(id); }); planTomorrow(about(q).filter(id => !ticked.includes(id))); };
  ACT["form:ckn-done"] = f => { const ids = [...f.querySelectorAll("input:checked")].map(x => x.value); answer("did"); ids.forEach(id => { if (S.tasks[id]) completeTask(id); }); render(); };
  /* An if-then plan in two short fields: the technique with the strongest evidence (docs/MOTIVATION.md), made as short as it can be. */
  ACT["ckn-plan"] = () => {
    const q = asked; if (!q || !q.id) return;
    CueCard.show({ id: CARD, title: IT("planT", "When will you do it?"), tone: "ask", onClose: () => answer("no"), body: html`<form class="stack" data-form="ckn-plan"><p>${title(q.id)}</p><label class="lbl">${IT("planWhen", "If … (a time, a place or something that happens)")}<input class="ctl" name="when" maxlength="200" required autocomplete="off" placeholder="${IT("planWhenPh", "I have poured my morning coffee")}"></label>
      <label class="lbl">${IT("planWhat", "then I will … (the smallest first step)")}<input class="ctl" name="what" maxlength="200" required autocomplete="off" placeholder="${IT("planWhatPh", "open the document and write one line")}"></label><div class="cue-acts"><button type="submit" class="btn primary">${IT("planSave", "Save the plan")}</button></div></form>` });
    const f = document.querySelector("#cues input"); if (f) /** @type {HTMLInputElement} */ (f).focus();
  };
  ACT["form:ckn-plan"] = f => {
    const when = f.when.value.trim(), what = f.what.value.trim(); if (!when || !what) return; const q = answer("did"), t = q && S.tasks[q.id]; if (!t) return;
    updateTask(t.id, { notes: (t.notes ? t.notes.trimEnd() + "\n\n" : "") + IT("planLine", "If {when}, then I will {what}.", { when, what }) });
    const co = S.settings.coach || {}; setSetting("coach", Object.assign({}, co, { log: (Array.isArray(co.log) ? co.log : []).concat([{ at: Date.now(), tech: "ifThen", id: t.id }]).slice(-300) }));
    toast(IT("planSaved", "The plan is in the task's notes.")); render();
  };

  /* ----- Settings → Focus ----- */
  const NAMES = { steps: () => IT("kSteps", "All steps of a task are ticked"), timer: () => IT("kTimer", "A timer has been running for a long time"), meeting: () => IT("kMeeting", "A calendar event has just ended"), back: () => IT("kBack", "You come back after a break"), revisit: () => IT("kRevisit", "You open the same task again and again"), writing: () => IT("kWriting", "You have been writing for a while"), evening: () => IT("kEvening", "The end of the day"), stale: () => IT("kStale", "The list has not changed for a long time") };
  /** A switch: its change action a, its state, its label and the value it stands for. */
  const sw = (a, checked, label, v) => html`<label class="switch"><input type="checkbox" data-act-change="${a}" data-v="${v || ""}" ${checked ? "checked" : ""}><span>${label}</span></label>`;
  /** The list of the 24 hours for the setting k ("from", "to"), with v chosen. */
  const hourSel = (k, v) => html`<select class="ctl" data-act-change="ckn-hour" data-v="${k}">${Array.from({ length: 24 }, (_, h) => html`<option value="${h}" ${h === v ? "selected" : ""}>${String(h).padStart(2, "0")}:00</option>`)}</select>`;
  /** The Settings section "Check-ins and rewards". */
  function sectionHTML() {
    const c = cfg(), pace = C.PACES[c.pace] ? c.pace : "calm"; const PACE = { calm: IT("calm", "Calm: up to 3 a day"), normal: IT("normal", "Normal: up to 6 a day"), often: IT("often", "Often: up to 12 a day") };
    return String(html`<div class="stack">${sw("ckn-mode", on(), IT("mode", "Check in with me while I work"))}
      <p class="muted">${IT("modeP", "Now and then, one short question that keeps your list up to date. It never looks at what you type, and sends nothing.")}</p>
      ${on() ? html`<label class="lbl">${IT("pace", "How often")}<select class="ctl" data-act-change="ckn-pace">${Object.keys(PACE).map(k => html`<option value="${k}" ${k === pace ? "selected" : ""}>${PACE[k]}</option>`)}</select></label>
      <div class="hstack"><label class="lbl">${IT("from", "Quiet from")}${hourSel("from", Number.isInteger(c.from) ? c.from : 21)}</label><label class="lbl">${IT("to", "until")}${hourSel("to", Number.isInteger(c.to) ? c.to : 7)}</label></div>
      <fieldset class="ckn-kinds"><legend>${IT("kinds", "Ask me when…")}</legend>${C.KINDS.map(k => sw("ckn-kind", !(c.off && c.off[k]), NAMES[k](), k))}</fieldset>` : ""}
      ${on() ? CheckinDesktop.deskHTML() : ""}
      ${sw("ckn-rewards", S.settings.rewardMode === true, IT("rewards", "Rewards for finished tasks"))}
      <p class="muted">${IT("rewardsP", "Points, a garden that grows and hidden rewards to come across. Nothing is lost on a day off.")}</p>
      ${S.settings.rewardMode === true ? html`<div><button type="button" class="btn" data-act="nav" data-route="rewards">${IT("openGarden", "Open my garden")}</button></div>` : ""}</div>`);
  }
  Lazy.ctx("checkins")["ckn"] = sectionHTML;
  ACT["ckn-mode"] = el => { setSetting("checkinMode", !!el.checked); if (el.checked) touch(); else { asked = null; CueCard.close(CARD); } CheckinDesktop.follow(); refreshSettingsPage(); };
  ACT["ckn-rewards"] = el => { setSetting("rewardMode", !!el.checked); refreshSettingsPage(); renderSide(); };
  ACT["ckn-pace"] = el => { save(Object.assign({}, cfg(), { pace: el.value })); };
  ACT["ckn-hour"] = el => { save(Object.assign({}, cfg(), { [el.dataset.v === "from" ? "from" : "to"]: +el.value })); };
  ACT["ckn-kind"] = el => { const off = Object.assign({}, cfg().off); if (el.checked) delete off[el.dataset.v]; else off[el.dataset.v] = 1; save(Object.assign({}, cfg(), { off })); };
  addStyle(".ckn-kinds{border:1px solid var(--line);border-radius:10px;padding:8px 12px;display:flex;flex-direction:column;gap:4px}.ckn-kinds legend{padding:0 4px;font-weight:600}");
  return Object.freeze({ check, tick, act, state });
})();
