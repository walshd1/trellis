/* Trellis views: Focus (Mindwtr) + Pomodoro, History, Trash, Progress, Board
 * Loads at start-up (an index.html script).
 * ACT handlers: pomo-toggle, pomo-reset, pomo-skip, pomo-stop, pomo-kind, pomo-preset, pomo-cd-min, pomo-link,
 *   pomo-done, pomo-slim, pomo-link-sel, focus-group, focus-range, focus-only, focus-timer, form:ff-save, ff-all,
 *   ff-apply, ff-del, mark-reviewed, review-week, hist-tab, hist-restore, hist-trash, proj-reactivate, trash-tab,
 *   trash-selall, trash-restore, trash-purge, trash-prestore, trash-ppurge, trash-empty, board-clear. Registers:
 *   AFTER ×2, Layer points: body:focus, body:trash, act:trash-empty, body:progress. Settings written: countdownLast
 *   (not in SYNC_KEYS), focusFilters (not in SYNC_KEYS), metrics, pomo (not in SYNC_KEYS). Stored: layout focusOnly,
 *   layout group:focus, layout pomoSlim, layout sort:focus, layout timer. Strings: board.*, filters.*, focus.*,
 *   pomo.*, trash.*.
 * Tests: ui-sp.smoke.js.
 */
"use strict";
/* ---------- Focus timer: Pomodoro / Flowtime / Countdown ----------
   Modes and defaults follow Super Productivity's focus mode (MIT, © Johannes Millan; behaviour only):
   Pomodoro 25/5 with a 15 min long break every 4 sessions (optional overtime), Flowtime (open-ended
   stopwatch, optional break of 20% of the worked time or rule ranges), Countdown (custom minutes,
   remembered). A work phase starts time tracking on the linked task (js/tasks/time-tracking.js); breaks pause it when
   "Pause tracking during breaks" is on. Completed sessions go to S.settings.metrics[day].focusSessions. */
const POMO = { kind: "pomodoro", mode: "work", running: false, endsAt: 0, remaining: null, startedAt: 0, cycle: 0, over: false, workedMin: 0, brkLen: null };
let wakeLock = null;
/** Seconds as m:ss, or h:mm:ss from an hour up. */
const mmss = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600); return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
const pomoCfg = () => Object.assign({ enabled: true, work: 25, brk: 5, long: 15, cycles: 4, overtime: false, custom: { work: 45, brk: 10 } }, S.settings.pomo || {});
const flowCfg = () => Object.assign({ breakEnabled: false, mode: "ratio", pct: 20, rules: [] }, S.settings.flowtime || {});
const pomoPauseOnBreak = () => ((S.settings.sp || {}).pauseOnBreak !== false);
/** Flowtime break minutes for `worked` minutes: ratio (default 20%) or the first matching rule {upTo, brk}. */
function flowBreakMin(worked, cfg = flowCfg()) {
  if (cfg.mode === "rules" && (cfg.rules || []).length) { const r = cfg.rules.slice().sort((a, b) => a.upTo - b.upTo).find(x => worked <= x.upTo) || cfg.rules[cfg.rules.length - 1]; return Math.max(1, r.brk); }
  return Math.max(1, Math.round(worked * (cfg.pct || 20) / 100));
}
/** The current focus timer phase's length in seconds (work, short or long break, countdown). */
function pomoLen() {
  const p = pomoCfg();
  if (POMO.mode !== "work") return (POMO.brkLen != null ? POMO.brkLen : POMO.mode === "long" ? p.long : p.brk) * 60;
  if (POMO.kind === "countdown") return (S.settings.countdownLast || 25) * 60;
  if (POMO.kind === "flowtime") return 0;
  return p.work * 60;
}
/** Seconds left (countdown phases) or elapsed (flowtime work / overtime). */
const pomoElapsed = () => POMO.running ? (Date.now() - POMO.startedAt) / 1000 + (POMO.base || 0) : (POMO.base || 0);
const pomoRemaining = () => POMO.running ? Math.max(0, (POMO.endsAt - Date.now()) / 1000) : (POMO.remaining ?? pomoLen());
const pomoCountsUp = () => POMO.mode === "work" && (POMO.kind === "flowtime" || POMO.over);
function pomoDisplay() { if (pomoCountsUp()) return (POMO.over ? "+" : "") + mmss(POMO.over ? pomoElapsed() : pomoElapsed()); return mmss(pomoRemaining()); }
/** Record a finished focus session of minutes in today's metrics (focusSessions, with its task). */
function pomoLog(minutes) {
  if (minutes < 1) return;
  const d = typeof spDay === "function" ? spDay() : today();
  S.settings.metrics = S.settings.metrics || {};
  const m = S.settings.metrics[d] = Object.assign({}, S.settings.metrics[d]);
  m.focusSessions = (m.focusSessions || []).concat([{ start: POMO.sessionStart || Date.now() - minutes * 60000, minutes: Math.round(minutes), mode: POMO.kind, taskId: S.ui.focusTask || null }]);
  saveSettings();
  if (typeof spStart !== "function") { const t = S.tasks[S.ui.focusTask]; if (t) { t.timeSpent = (t.timeSpent || 0) + Math.round(minutes); saveTask(t); } }
}
/** Start time tracking on the focus task when a session starts (on), or stop it when it ends. */
function pomoTrack(on) {
  if (typeof spStart !== "function") return;
  if (on && S.ui.focusTask && S.tasks[S.ui.focusTask]) { const tr = S.settings.tracking; if (!tr || tr.taskId !== S.ui.focusTask) spStart(S.ui.focusTask, { silent: true }); }
  else if (!on && pomoPauseOnBreak() && S.settings.tracking) spStop({ silent: true, reason: "break" });
}
/** Start a focus timer phase (work or break): its end time, the session start, tracking and the tick. */
function pomoRun(mode) {
  POMO.mode = mode; POMO.over = false; POMO.base = 0; POMO.running = true; POMO.startedAt = Date.now(); POMO.remaining = null;
  if (mode === "work") POMO.sessionStart = Date.now();
  POMO.endsAt = Date.now() + pomoLen() * 1000;
  try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then(l => { wakeLock = l; }, () => {}); } catch (e) {}
  pomoTrack(mode === "work");
}
/** End the current phase (skipped: the user skipped it), between Hooks "pomo:finish" / "pomo:finished" ({skipped}). */
function pomoFinish(skipped) { const c = { skipped }; Hooks.emit("pomo:finish", c); pomoFinishNow(skipped); Hooks.emit("pomo:finished", c); }
/** End the current focus phase (skipped or done): log a work session, chime and notify where alerts are on, and start the next phase or stop. */
function pomoFinishNow(skipped) {
  const p = pomoCfg(); const alertOn = p.alert !== false; const chime = alertOn ? window.chime : () => {}; const sysNotify = alertOn ? window.sysNotify : () => {}; const wasWork = POMO.mode === "work";
  if (wasWork) {
    const worked = POMO.kind === "flowtime" || POMO.over ? (pomoElapsed() + (POMO.over ? pomoLen() : 0)) / 60 : (pomoLen() - pomoRemaining()) / 60;
    if (POMO.kind === "pomodoro" && p.overtime && !skipped && !POMO.over) { POMO.over = true; POMO.base = 0; POMO.startedAt = Date.now(); chime(); toast("Session time is up. Keep going, or start your break."); if (S.route === "focus") renderBody(); return; }
    if (!skipped || POMO.kind === "flowtime" || POMO.over) pomoLog(worked);
    POMO.brkLen = null;
    if (POMO.kind === "pomodoro") {
      POMO.cycle = (POMO.cycle || 0) + 1;
      const long = POMO.cycle % (p.cycles || 4) === 0;
      if (!skipped) { chime(); sysNotify("Focus session done", `Take a ${long ? p.long : p.brk} minute break.`); toast(I7("t.SessiondoneTakeaminutebreak", "Session done. Take a {v} minute break.", { v: long ? p.long : p.brk })); }
      pomoRun(long ? "long" : "brk");
    } else if (POMO.kind === "flowtime" && flowCfg().breakEnabled) {
      POMO.brkLen = flowBreakMin(worked); chime(); toast(I7("t.YoufocusedforminTakeaminutebreak", "You focused for {v} min. Take a {brkLen} minute break.", { v: Math.round(worked), brkLen: POMO.brkLen })); pomoRun("brk");
    } else {
      if (!skipped) { chime(); sysNotify("Focus session done", "Nice work."); toast(POMO.kind === "flowtime" ? `Logged ${Math.round(worked)} minutes of focus.` : "Countdown finished."); }
      POMO.running = false; POMO.remaining = null; POMO.over = false; POMO.base = 0; releaseWake();
    }
  } else {
    if (!skipped) { chime(); sysNotify("Break's over", "Ready for the next session?"); toast("Break's over. Ready when you are."); }
    POMO.mode = "work"; POMO.running = false; POMO.remaining = null; POMO.brkLen = null; releaseWake();
  }
  if (S.route === "focus") renderBody();
}
function releaseWake() { try { if (wakeLock) wakeLock.release(); } catch (e) {} wakeLock = null; }
/** The focus timer's tick: update the time shown and end the phase when it runs out. */
function pomoTick() {
  if (!POMO.running) return;
  const el = $("#pomoTime"); if (el) el.textContent = pomoDisplay();
  if (!pomoCountsUp() && pomoRemaining() <= 0) pomoFinish(false);
}
/** Start a focus session for a task (drawer button). Countdown uses min(remaining estimate, last countdown length). */
function pomoStartFor(id, kind = "countdown") {
  const t = S.tasks[id]; if (!t) return;
  S.ui.focusTask = id; POMO.kind = kind; POMO.cycle = 0;
  if (kind === "countdown") {
    const spent = typeof spTotalSec === "function" ? spTotalSec(t) / 60 : (t.timeSpent || 0);
    const left = t.estimate ? Math.max(1, Math.round(t.estimate - spent)) : null;
    POMO.cdOverride = left ? Math.min(left, S.settings.countdownLast || 25) : null;
  }
  if (POMO.cdOverride) { POMO.mode = "work"; POMO.over = false; POMO.base = 0; POMO.running = true; POMO.startedAt = Date.now(); POMO.sessionStart = Date.now(); POMO.endsAt = Date.now() + POMO.cdOverride * 60000; pomoTrack(true); POMO.cdOverride = null; }
  else pomoRun("work");
}
ACT["pomo-toggle"] = () => {
  if (POMO.running) {
    if (pomoCountsUp()) POMO.base = pomoElapsed(); else POMO.remaining = pomoRemaining();
    POMO.running = false; releaseWake(); if (POMO.mode === "work") pomoTrack(false);
  } else if (POMO.remaining != null || POMO.base) {
    POMO.running = true; POMO.startedAt = Date.now(); if (POMO.remaining != null) POMO.endsAt = Date.now() + POMO.remaining * 1000; POMO.remaining = null; pomoTrack(POMO.mode === "work");
  } else pomoRun(POMO.mode);
  renderBody();
};
ACT["pomo-reset"] = () => { const wasRun = POMO.running && POMO.mode === "work"; Object.assign(POMO, { running: false, remaining: null, mode: "work", over: false, base: 0, cycle: 0, brkLen: null }); releaseWake(); if (wasRun) pomoTrack(false); renderBody(); };
ACT["pomo-skip"] = () => pomoFinish(true);
ACT["pomo-stop"] = () => pomoFinish(false);
ACT["pomo-kind"] = (el, e, c) => { if (POMO.running) { toast("Stop the current session before switching modes."); return; } POMO.kind = c.v; POMO.mode = "work"; POMO.remaining = null; POMO.base = 0; POMO.cycle = 0; renderBody(); };
ACT["pomo-preset"] = (el, e, c) => { const [w, b] = c.v.split("/").map(Number); S.settings.pomo = Object.assign({}, pomoCfg(), { work: w, brk: b }); saveSettings(); if (!POMO.running) POMO.remaining = null; renderBody(); };
ACT["pomo-cd-min"] = el => { const v = Math.max(1, Math.min(600, Math.round(+el.value || 25))); S.settings.countdownLast = v; saveSettings(); if (!POMO.running) POMO.remaining = null; renderBody(); };
ACT["pomo-link"] = (el, e, c) => { S.ui.focusTask = c.v || null; renderBody(); };
ACT["pomo-done"] = () => { const t = S.tasks[S.ui.focusTask]; if (t) { if (POMO.running && POMO.mode === "work") pomoFinish(true); completeTask(t.id); updateTask(t.id, { focused: false }); S.ui.focusTask = null; } };
/** The focus timer panel on Focus: the linked task, the time, start / pause, stop, skip, reset, done, the timer kind and presets, and a slim mode. */
function pomoPanel(focusList) {
  const p = pomoCfg(); if (p.enabled === false) return "";
  const linked = S.tasks[S.ui.focusTask];
  const opts = focusList.concat(all().filter(t => t.status === "next" && !focusList.includes(t)).slice(0, 20));
  if (linked && !opts.includes(linked)) opts.unshift(linked);
  const phase = POMO.mode === "work" ? (POMO.over ? I7s("Overtime") : POMO.kind === "flowtime" ? "Flow" : POMO.kind === "countdown" ? I7s("Countdown") : "Focus") : POMO.mode === "long" ? I7s("Long break") : I7s("Break");
  const idle = !POMO.running && POMO.remaining == null && !POMO.base;
  const main = POMO.mode === "work" && POMO.kind === "flowtime" ? `<button class="btn primary" data-act="${POMO.running || POMO.base ? "pomo-stop" : "pomo-toggle"}">${ic(POMO.running || POMO.base ? "check" : "play")}${POMO.running || POMO.base ? I7s("Stop and log") : I7s("Start flow")}</button>${POMO.running ? `<button class="btn" data-act="pomo-toggle">${ic("pause")}${esc(I7s("Pause"))}</button>` : ""}`
    : POMO.over ? `<button class="btn primary" data-act="pomo-stop">${ic("check")}Start break</button>`
    : `<button class="btn primary" data-act="pomo-toggle">${ic(POMO.running ? "pause" : "play")}${POMO.running ? I7s("Pause") : idle ? "Start" : I7s("Resume")}</button>`;
  // Collapsible (Mindwtr): a slim row with the phase, time and start/pause; remembered per device.
  if (lpGet("pomoSlim", false)) return `<div class="card pomo pomo-slim" style="margin-top:8px"><span class="section-t" style="margin:0">${phase}</span><span class="timer" id="pomoTime">${pomoDisplay()}</span>${linked && p.link !== false ? `<span class="muted pomo-slim-t">${esc(linked.title.slice(0, 40))}</span>` : ""}<span class="sp" style="flex:1"></span>${main}<button class="icon-btn" data-act="pomo-slim" aria-expanded="false" aria-label="${esc(L("pomo.expand"))}" title="${esc(L("pomo.expand"))}">${ic("arrowr")}</button></div>`;
  return `<div class="card pomo" style="margin-top:8px"><button class="icon-btn pomo-fold" data-act="pomo-slim" aria-expanded="true" aria-label="${esc(L("pomo.collapse"))}" title="${esc(L("pomo.collapse"))}">${ic("x")}</button><div><div class="section-t" style="margin:0">${phase}${POMO.kind === "pomodoro" && POMO.mode === "work" ? ` <span class="muted mono" style="font-size:11px">${(POMO.cycle % (p.cycles || 4)) + 1}/${p.cycles || 4}</span>` : ""}</div><span class="timer" id="pomoTime">${pomoDisplay()}</span></div>
    <div class="hstack"><span class="seg sm" role="group" aria-label="${esc(I7s("Timer mode"))}">${[["pomodoro", "Pomodoro"], ["flowtime", I7s("Flowtime")], ["countdown", I7s("Countdown")]].map(([k, l]) => `<button class="${POMO.kind === k ? "on" : ""}" data-act="pomo-kind" data-v="${k}" aria-pressed="${POMO.kind === k}">${l}</button>`).join("")}</span></div>
    <div class="hstack">${main}<button class="btn" data-act="pomo-reset">Reset</button>${POMO.kind !== "flowtime" || POMO.mode !== "work" ? `<button class="btn" data-act="pomo-skip">${POMO.mode === "work" ? (POMO.kind === "pomodoro" ? I7s("Skip to break") : I7s("Finish now")) : I7s("Skip break")}</button>` : ""}</div>
    <div class="hstack">${POMO.kind === "pomodoro" ? `<span class="seg sm">${[[15, 3], [25, 5], [50, 10], [p.custom ? p.custom.work : 45, p.custom ? p.custom.brk : 10]].map(([w, b], i) => `<button class="${p.work === w && p.brk === b ? "on" : ""}" data-act="pomo-preset" data-v="${w}/${b}">${i === 3 ? I7s("Custom ") : ""}${w}/${b}</button>`).join("")}</span>` : ""}
    ${POMO.kind === "countdown" ? `<label class="lbl">Minutes <input type="number" class="ctl sm" min="1" max="600" value="${S.settings.countdownLast || 25}" data-act-change="pomo-cd-min" style="width:80px" aria-label="${esc(I7s("Countdown minutes"))}"></label>` : ""}
    ${POMO.kind === "flowtime" ? `<span class="muted" style="font-size:12px">${flowCfg().breakEnabled ? esc(flowCfg().mode === "rules" ? I7("breakRules", "Break after stopping: by your rules.") : I7("breakPct", "Break after stopping: {pct}% of the time worked.", { pct: flowCfg().pct || 20 })) : I7s("Open-ended. Stop when your focus fades.")}</span>` : ""}
    ${p.link === false ? "" : `<select class="ctl sm" data-act-change="pomo-link-sel" aria-label="${esc(I7s("Link timer to task"))}"><option value="">${esc(I7s("Not linked to a task"))}</option>${opts.map(t => `<option value="${t.id}" ${S.ui.focusTask === t.id ? "selected" : ""}>${esc(t.title.slice(0, 50))}</option>`).join("")}</select>${linked ? `<button class="btn sm" data-act="pomo-done">${ic("check")}${esc(I7s("Mark task done"))}</button>` : ""}`}</div></div>`;
}
ACT["pomo-slim"] = () => { lpSet("pomoSlim", lpGet("pomoSlim", false) ? null : true); renderBody(); };
addStyle(`.pomo{position:relative}.pomo-fold{position:absolute;top:6px;right:6px}.pomo-slim{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px}.pomo-slim .timer{font-size:20px}.pomo-slim-t{font-size:12px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:40%}`);
ACT["pomo-link-sel"] = el => { S.ui.focusTask = el.value || null; renderBody(); };

/* ---------- Focus (Mindwtr) ---------- */
function inFocusRange(t) {
  const r = S.ui.focusRange || "any"; if (r === "any") return true;
  const T = today(); const dates = [t.start, t.due, t.reviewAt].filter(Boolean).map(dateOf);
  if (!dates.length) return false;
  const ranges = { today: [T, T], d7: [T, addDays(T, 7)], d14: [T, addDays(T, 14)], d30: [T, addDays(T, 30)], upcoming: [T, "9999-12-31"], od7: ["0000-01-01", addDays(T, 7)] }[r];
  return dates.some(d => d >= ranges[0] && d <= ranges[1]);
}
/* Header controls (Mindwtr Focus header): Focus only · Filters (with saved filters and dates) · Timer, plus the shared list toolbar. */
const timerShown = () => pomoCfg().enabled !== false && (lpGet("timer", false) || POMO.running || POMO.remaining != null || !!POMO.base);
function focusHeadKey() { return filterKey("focus") + "|" + !!S.ui.focusOnly + "|" + timerShown() + "|" + (pomoCfg().enabled !== false); }
/** Focus's filter popover: saved focus filters, the date range, contexts, tags, energy, time and the other filters. */
function focusActions() {
  const rng = S.ui.focusRange || "any"; const saved = S.settings.focusFilters || [];
  const savedHTML = `<div class="fp-sec"><div class="fp-h">${esc(L("focus.saved"))}</div><div class="fp-chips">
      <button type="button" class="chip btnchip ${!S.ui.focusSaved && !activeFilterCount("focus") ? "on" : ""}" data-act="ff-all">${esc(L("focus.savedAll"))}</button>
      ${saved.map(x => `<span class="chip btnchip ff-chip ${S.ui.focusSaved === x.id ? "on" : ""}"><button type="button" data-act="ff-apply" data-v="${esc(x.id)}">${esc(x.name)}</button><button type="button" class="ff-x" data-act="ff-del" data-v="${esc(x.id)}" aria-label="${esc(L("focus.savedDelete", { name: x.name }))}">${ic("x")}</button></span>`).join("")}</div>
      <form class="ff-save" data-form="ff-save" autocomplete="off"><input class="ctl sm" name="name" maxlength="40" placeholder="${esc(L("focus.savedName"))}" aria-label="${esc(L("focus.savedName"))}"><button type="submit" class="btn sm">${esc(L("focus.savedSave"))}</button></form></div>`;
  const dates = `<div class="fp-sec"><div class="fp-h">${esc(L("focus.dates"))}</div><select class="ctl sm" data-act-change="focus-range" aria-label="${esc(L("focus.dates"))}">${[["any", I7s("Any time")], ["today", "Today"], ["d7", I7s("Next 7 days")], ["d14", I7s("Next 14 days")], ["d30", I7s("Next 30 days")], ["upcoming", I7s("All upcoming")], ["od7", I7s("Overdue + next 7")]].map(([v, l]) => `<option value="${v}" ${rng === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>`;
  // Saved filters as header chips for a quick switch (Mindwtr): click to apply, click again or All to clear. Delete lives in Filters.
  const head = saved.length ? `<span class="ff-head" role="group" aria-label="${esc(L("focus.saved"))}"><button type="button" class="chip btnchip ff-hchip ${!S.ui.focusSaved && !activeFilterCount("focus") ? "on" : ""}" data-act="ff-all" aria-pressed="${!S.ui.focusSaved && !activeFilterCount("focus")}">${esc(L("focus.savedAll"))}</button>${saved.map(x => `<button type="button" class="chip btnchip ff-hchip ${S.ui.focusSaved === x.id ? "on" : ""}" data-act="ff-apply" data-v="${esc(x.id)}" aria-pressed="${S.ui.focusSaved === x.id}">${esc(x.name)}</button>`).join("")}</span>` : "";
  return head + `<button type="button" class="btn sm ${S.ui.focusOnly ? "on" : ""}" data-act="focus-only" aria-pressed="${!!S.ui.focusOnly}">${ic("focus")}${esc(L("focus.only"))}</button>`
    + filtersPopHTML("focus", { top: savedHTML, bottom: dates })
    + (pomoCfg().enabled !== false ? `<button type="button" class="btn sm ${timerShown() ? "on" : ""}" data-act="focus-timer" aria-pressed="${timerShown()}">${ic("timer")}${esc(L("focus.timer"))}</button>` : "");
}
BODY.focus = function () { return Layers.run("body:focus", focusBody, arguments, this); };
/** The Focus page: Engine.focusSections of the filtered tasks (with the focus limit, range and focus-only switch) and the focus timer panel. */
const focusBody = () => {
  const c = ctx(); const st = S.settings;
  const sec = Engine.focusSections(applyNextFilters(areaFiltered(all())), S.projects, c);
  const limit = Engine.focusLimit(st);
  const rng = S.ui.focusRange || "any"; const only = !!S.ui.focusOnly;
  const filt = list => rng === "any" ? list : list.filter(inFocusRange);
  const over = sec.focus.length > limit;
  let h = `<div class="focus-sec">${groupHTML(`${ic("focus")} ${esc(I7s("Today's Focus"))}`, sec.focus, { always: true, key: "focus-today", emptyText: esc(I7("focusEmpty", "Tap the focus button on up to {n} tasks you want to finish today.", { n: limit })), right: `<span class="lim ${over ? "m-over" : ""}">${sec.focus.length}/${limit}</span>`, rowOpts: { drag: true } })}</div>`;
  if (timerShown()) h += pomoPanel(sec.focus);
  if (sec.queued.length && !only) h += groupHTML("Queued for later", sec.queued, { key: "f-queued", collapsed: true, rowOpts: { extra: I7s("Joins Today's Focus on its start day") } });
  if (only) {
    // Focus only (Mindwtr): the other sections fold to their headings with counts; open one to peek without leaving the mode.
    const up = sec.upcoming.filter(x => rng === "any" || inFocusRange(x.task)).map(x => x.task);
    [["Today", filt(sec.today.concat(sec.laterToday)), "fo-today"], ["Next Actions", sortedFor("focus", filt(sec.next)), "fo-next"], ["Review due", sec.reviewDue, "fo-review"], ["Upcoming", up, "fo-up"]]
      .forEach(([title, ts, key]) => { h += groupHTML(title, ts, { key, collapsed: true, cls: "fo-fold" }); });
  }
  if (!only) {
    h += groupHTML("Today", filt(sec.today), { key: "f-today" });
    if (sec.laterToday.length) h += groupHTML("Later today", filt(sec.laterToday), { key: "f-later" });
    const g = viewGroup("focus"); const how = g === "default" ? (S.ui.focusGroup || "none") : g; const nx = sortedFor("focus", filt(sec.next));
    if (how === "none") h += groupHTML("Next Actions", nx, { key: "f-next" });
    else { h += `<div class="group"><div class="group-h">Next Actions<span class="n">${nx.length}</span></div></div>`; groupBy(nx, how).forEach(x => { h += groupHTML(esc(x.label), x.items, { key: `f-next-${how}-${x.key}` }); }); }
    h += groupHTML("Review due", sec.reviewDue, { key: "f-review", rowOpts: t => ({ showStatus: true, actions: `<button class="btn sm" data-act="mark-reviewed" data-id="${t.id}">${esc(I7s("Reviewed"))}</button><button class="btn sm" data-act="review-week" data-id="${t.id}">${esc(I7s("+1 week"))}</button>` }) });
    const up = sec.upcoming.filter(x => rng === "any" || inFocusRange(x.task));
    const un = esc(L("nav.upcoming"));
    if (up.length) h += `<div class="group"><div class="group-h">${un}<span class="n">${up.length}</span></div>${rowsList(un, up.map(x => x.task), (t, i) => ({ extra: `Appears ${fmtDate(up[i].day)}` }))}</div>`;
  }
  if (!sec.focus.length && !sec.today.length && !sec.next.length && !only) h += emptyHTML("focus", "Nothing available right now", activeFilterCount("focus") ? I7s("Clear a filter to see more.") : I7s("Process your inbox or add next actions to your projects."));
  return h + onboarding();
};
ACT["focus-group"] = el => { S.ui.focusGroup = el.value; renderBody(); };
ACT["focus-range"] = el => { S.ui.focusRange = el.value; S.ui.focusSaved = null; renderBody(); };
/* Focus only is remembered per device (Mindwtr: "Each device remembers its section state"); lpSet guards storage errors. */
S.ui.focusOnly = !!lpGet("focusOnly", false);
const setFocusOnly = v => { S.ui.focusOnly = !!v; lpSet("focusOnly", S.ui.focusOnly || null); };
ACT["focus-only"] = () => { setFocusOnly(!S.ui.focusOnly); renderBody(); };
ACT["focus-timer"] = () => { const on = timerShown(); if (on && (POMO.running || POMO.remaining != null || POMO.base)) { toast(L("focus.timerBusy")); return; } lpSet("timer", !on); renderBody(); };
/* Saved Focus filters (Mindwtr "Saved Filters" in Focus): named criteria + sort + group, synced in settings. */
const ffCopy = clone;
ACT["form:ff-save"] = f => {
  const name = f.name.value.trim(); if (!name) { toast(L("focus.savedNeedName")); return; }
  const x = { id: newId(), name, filter: ffCopy(filterState("focus")), range: S.ui.focusRange || "any", only: !!S.ui.focusOnly, sort: viewSort("focus"), group: viewGroup("focus") };
  S.settings.focusFilters = (S.settings.focusFilters || []).concat([x]); S.ui.focusSaved = x.id; saveSettings(); toast(L("focus.savedDone", { name }));
};
/** Clear Focus's filters, range, focus-only switch and saved filter. */
function ffClear() { Object.assign(S.ui.nextFilter, { ctx: [], ctxMode: "any", noContext: false, tags: [], energy: null, time: null, project: "", area: "", prio: [] }); S.ui.focusRange = "any"; setFocusOnly(false); S.ui.focusSaved = null; }
ACT["ff-all"] = () => { ffClear(); renderBody(); };
ACT["ff-apply"] = (el, e, c) => {
  const x = (S.settings.focusFilters || []).find(y => y.id === c.v); if (!x) return;
  if (S.ui.focusSaved === x.id) { ffClear(); renderBody(); return; }
  S.ui.nextFilter = Object.assign({ ctx: [], ctxMode: "any", noContext: false, tags: [], energy: null, time: null, project: "", area: "", prio: [] }, ffCopy(x.filter || {}));
  S.ui.focusRange = x.range || "any"; setFocusOnly(x.only);
  lpSet("sort:focus", x.sort && x.sort !== "default" ? x.sort : null); lpSet("group:focus", x.group && x.group !== "default" ? x.group : null);
  S.ui.focusSaved = x.id; renderBody();
};
ACT["ff-del"] = (el, e, c) => {
  e.stopPropagation(); const x = (S.settings.focusFilters || []).find(y => y.id === c.v); if (!x) return;
  if (!el.dataset.confirm) { el.dataset.confirm = 1; el.classList.add("confirm"); el.title = L("focus.savedConfirm"); el.setAttribute("aria-label", L("focus.savedConfirm")); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.classList.remove("confirm"); } }, 3500); return; }
  S.settings.focusFilters = S.settings.focusFilters.filter(y => y.id !== x.id); if (S.ui.focusSaved === x.id) S.ui.focusSaved = null; saveSettings();
  toast(L("focus.savedDeleted", { name: x.name }), () => { S.settings.focusFilters = (S.settings.focusFilters || []).concat([x]); saveSettings(); });
};
ACT["mark-reviewed"] = (el, e, c) => { e.stopPropagation(); updateTask(c.id, { reviewAt: null }); };
ACT["review-week"] = (el, e, c) => { e.stopPropagation(); updateTask(c.id, { reviewAt: addDays(today(), 7) }); };
/** Focus star toggle with Mindwtr limit + queued stars for future starts */
function toggleFocus(id) {
  const t = S.tasks[id]; if (!t) return;
  if (VS(t, "focused")) { updateTask(id, { focused: false }); return; }
  const c = ctx(); const limit = Engine.focusLimit(S.settings);
  const queued = t.start && !Engine.startDayArrived(t, c);
  const used = all().filter(x => VS(x, "focused") && isOpen(x) && Engine.startDayArrived(x, c)).length;
  if (!queued && used >= limit) { toast(I7("t.TodaysFocusisfullUnfocussomethingfirstor", "Today's Focus is full ({limit}). Unfocus something first, or raise the limit in Settings.", { limit: limit })); return; }
  if (t.recurrence && !t.start && (t.due || t.reviewAt) && dateOf([t.due, t.reviewAt].filter(Boolean).sort()[0]) > c.today) { toast("This repeating task isn't due yet, so it can't be focused."); return; }
  updateTask(id, { focused: true, focusOrder: Date.now() });
  if (queued) toast(I7("t.QueuedItjoinsTodaysFocuson", "Queued. It joins Today's Focus on {v}.", { v: fmtDate(t.start) }));
}
AFTER.push(m => {
  if (m.kind !== "focus") return;
  const rows = $$("#viewBody .focus-sec [data-drag-task]");
  rows.forEach(r => {
    r.addEventListener("dragstart", e => { e.dataTransfer.setData("text/plain", r.dataset.dragTask); S.dragging = true; r.classList.add("dragging"); });
    r.addEventListener("dragend", () => { S.dragging = false; r.classList.remove("dragging"); scheduleRender(); });
    r.addEventListener("dragover", e => e.preventDefault());
    r.addEventListener("drop", e => {
      e.preventDefault(); const from = TrellisInbound.dragId(e, ["text/plain"]); const to = r.dataset.dragTask; if (!from || from === to) return; // inbound boundary (lib/inbound.js)
      const ids = rows.map(x => x.dataset.dragTask).filter(x => x !== from); ids.splice(ids.indexOf(to), 0, from);
      ids.forEach((id, i) => { const t = S.tasks[id]; if (t && VS(t, "focusOrder") !== i) { t.focusOrder = i; saveTask(t); } });
    });
  });
});

/* ---------- History (Mindwtr: Done / Archived) ---------- */
BODY.history = () => {
  const tab = S.ui.histTab || "done";
  let h = `<div class="tabbar">${[["done", "Done"], ["archived", "Archived"], ["projects", "Completed projects"]].map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-act="hist-tab" data-v="${k}">${l}</button>`).join("")}</div>`;
  if (tab === "done") {
    const ts = all().filter(t => t.status === "done").sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)).slice(0, 300);
    // Mindwtr log-style grouping by completion date (Today, Yesterday, Previous 7 days, then months); the list toolbar can regroup or sort.
    const g = viewGroup("history"); const items = sortedFor("history", ts);
    const groups = g === "none" ? [{ key: "all", label: "", items }] : groupBy(items, g === "default" ? "completed" : g);
    h += (items.length ? groups.map(x => x.label ? groupHTML(esc(x.label), x.items, { key: `hist-${g}-${x.key}` }) : listHTML(x.items)).join("") : "") || emptyHTML("done", "Nothing completed yet", (S.settings.autoArchiveDays != null ? I7("histEmptyDays", "Completed tasks show here until they're archived after {n} days.", { n: S.settings.autoArchiveDays }) : I7("histEmpty", "Completed tasks show here until they're archived.")));
  } else if (tab === "archived") {
    const ts = all().filter(t => t.status === "archived").sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0)).slice(0, 300);
    h += ts.length ? listHTML(ts, t => ({ showStatus: false, extra: t.cancelled ? "Cancelled" : t.skipped ? I7s("Skipped") : "", actions: `<button class="btn sm" data-act="hist-restore" data-id="${t.id}">${esc(I7s("Restore to Inbox"))}</button><button class="btn sm" data-act="hist-trash" data-id="${t.id}">${ic("trash")}</button>` })) : emptyHTML("archive", "No archived items", "Done tasks move here automatically after a while, and cancelled tasks go here too.");
  } else {
    const ps = Object.values(S.projects).filter(p => !p.deletedAt && !p.inbox && p.status === "archived");
    h += ps.length ? `<div class="list">${ps.map(p => `<div class="row" data-act="nav" data-route="project-${p.id}"><span class="dot" style="background:${esc(safeColor(p.color, "var(--muted)"))};margin-top:5px"></span><div class="row-main"><div class="row-title">${esc(p.name)}</div><div class="row-meta"><span>${esc(p.cancelled ? I7s("Cancelled") : p.completedAt ? I7("completedAgo", "Completed {ago}", { ago: fmtAgo(p.completedAt) }) : I7s("Archived"))}</span></div></div><button class="btn sm" data-act="proj-reactivate" data-id="${p.id}">${esc(I7s("Reactivate"))}</button>${typeof ACT["hist-ptrash"] === "function" ? `<button class="btn sm" data-act="hist-ptrash" data-id="${p.id}" aria-label="Move ${esc(p.name)} to Trash" title="Move to Trash">${ic("trash")}</button>` : ""}</div>`).join("")}</div>` : emptyHTML("folder", "No completed projects", "Projects you complete, cancel or archive show here.");
  }
  return h;
};
ACT["hist-tab"] = (el, e, c) => { S.ui.histTab = c.v; renderBody(); };
ACT["hist-restore"] = (el, e, c) => { e.stopPropagation(); const t = c.task; Object.assign(t, { status: "inbox", archivedAt: null, completedAt: null, cancelled: false, skipped: false }); saveTask(t); toast("Restored to Inbox"); };
ACT["hist-trash"] = (el, e, c) => { e.stopPropagation(); trashTask(c.id); };
ACT["proj-reactivate"] = (el, e, c) => { e.stopPropagation(); const p = S.projects[c.id]; if (p.completedAt || p.cancelled) reactivateProject(c.id); else archiveProject(c.id, false); };

/* ---------- Trash (Vikunja tabs; retention from settings) ---------- */
BODY.trash = () => {
  const tab = S.ui.trashTab || "tasks"; const now = new Date(); const st = S.settings;
  const tTasks = Object.values(S.tasks).filter(t => t.deletedAt && !t.trashedWith).sort((a, b) => b.deletedAt - a.deletedAt);
  const tProj = Object.values(S.projects).filter(p => p.deletedAt && (!p.trashedWith || p.trashedWith === p.id)).sort((a, b) => b.deletedAt - a.deletedAt);
  const cur = tab === "tasks" ? tTasks : tProj; const allSel = cur.length > 0 && cur.every(x => S.sel.has(x.id));
  // Multi-select (Mindwtr: Select / Select all, then restore or delete the selection). Ctrl/Shift-click on task rows works too.
  const pick = (id, name) => `<input type="checkbox" class="pick" data-act="pick" data-id="${id}" ${S.sel.has(id) ? "checked" : ""} aria-label="${esc(L("trash.select", { name: name || "" }))}">`;
  const left = d => { const n = Engine.trashDaysLeft(d, now, st); return n === 0 ? I7s("Deleted permanently today") : I7("daysLeft", "{count, plural, one {# day left} other {# days left}}", { count: n }); };
  let h = `<div class="tabbar trash-bar">${[["tasks", I7("trashTasksN", "Tasks ({n})", { n: tTasks.length })], ["projects", I7("trashProjN", "Projects ({n})", { n: tProj.length })]].map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-act="trash-tab" data-v="${k}">${l}</button>`).join("")}<span style="flex:1"></span>${cur.length ? `<button class="btn sm" data-act="trash-selall" aria-pressed="${allSel}">${ic("check")}${esc(allSel ? L("trash.selNone") : L("trash.selAll"))}</button>` : ""}${cur.length ? `<button class="btn sm danger" data-act="trash-empty">${ic("trash")}${esc(tab === "projects" ? I7("emptyProjects", "Empty projects") : I7("emptyTasks", "Empty tasks"))}</button>` : ""}</div>
    <p class="muted" style="font-size:12px">Items stay in the Trash for ${st.trashDays || 90} days, then are deleted for good. Tasks in the Trash send no reminders.</p>`;
  if (tab === "tasks") h += tTasks.length ? `${flatList(0, tTasks, t => `<div class="row is-done ${S.sel.has(t.id) ? "picked" : ""}" data-act="open" data-id="${t.id}">${pick(t.id, t.title)}<div class="row-main"><div class="row-title" style="text-decoration:none">${esc(t.title)}</div><div class="row-meta"><span>${esc(I7("deletedAgo", "Deleted {ago}", { ago: fmtAgo(t.deletedAt) }))}</span><span class="days-left">${left(t.deletedAt)}</span></div></div><button class="btn sm" data-act="trash-restore" data-id="${t.id}">${esc(I7s("Restore"))}</button><button class="btn sm danger" data-act="trash-purge" data-id="${t.id}">${esc(I7s("Delete forever"))}</button></div>`)}` : emptyHTML("trash", "Trash is empty", "Deleted tasks wait here so you can bring them back.");
  else h += tProj.length ? `<div class="list">${tProj.map(p => `<div class="row is-done ${S.sel.has(p.id) ? "picked" : ""}">${pick(p.id, p.name)}<span class="dot" style="background:${esc(safeColor(p.color, "var(--muted)"))};margin-top:5px"></span><div class="row-main"><div class="row-title" style="text-decoration:none">${esc(p.name)}</div><div class="row-meta"><span>Deleted ${fmtAgo(p.deletedAt)}</span><span>${Object.values(S.tasks).filter(t => t.trashedWith === p.id).length} ${esc(I7("tasksInside", "tasks inside"))}</span><span class="days-left">${left(p.deletedAt)}</span></div></div><button class="btn sm" data-act="trash-prestore" data-id="${p.id}">${esc(I7s("Restore"))}</button><button class="btn sm danger" data-act="trash-ppurge" data-id="${p.id}">${esc(I7s("Delete forever"))}</button></div>`).join("")}</div>` : emptyHTML("trash", "No deleted projects", "Deleted projects and everything in them wait here.");
  return h;
};
bodyLayers("trash");
/** A two-click confirm: the first click changes the button's label for 3.5 seconds, the second runs fn. */
const twoClick = (el, label, fn) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = typeof I7s === "function" ? I7s(label) : label; setTimeout(() => { if (el.isConnected) delete el.dataset.confirm; }, 3500); return; } fn(); };
ACT["trash-tab"] = (el, e, c) => { S.ui.trashTab = c.v; S.sel.clear(); render(); };
/** What the Trash tab shows: deleted tasks (not those deleted with their project), or deleted projects. */
const trashItems = () => (S.ui.trashTab || "tasks") === "tasks" ? Object.values(S.tasks).filter(t => t.deletedAt && !t.trashedWith) : Object.values(S.projects).filter(p => p.deletedAt && (!p.trashedWith || p.trashedWith === p.id));
addStyle(`.trash-bar{flex-wrap:wrap;row-gap:6px;align-items:center}.trash-bar .btn{white-space:nowrap}`);
ACT["trash-selall"] = () => { const ids = trashItems().map(x => x.id); const every = ids.every(id => S.sel.has(id)); S.sel.clear(); if (!every) ids.forEach(id => S.sel.add(id)); render(); };
/** Restore or permanently delete the Trash selection (called from the bulk bar while the Trash is open). */
function trashBulk(kind) {
  const ids = [...S.sel]; let n = 0;
  ids.forEach(id => {
    if (S.tasks[id] && S.tasks[id].deletedAt) { kind === "restore" ? restoreTask(id) : purgeTask(id); n++; }
    else if (S.projects[id] && S.projects[id].deletedAt) { kind === "restore" ? restoreProject(id) : purgeProject(id); n++; }
  });
  S.sel.clear(); toast(L(kind === "restore" ? "trash.restoredN" : "trash.deletedN", { count: n })); render();
}
ACT["trash-restore"] = (el, e, c) => { e.stopPropagation(); restoreTask(c.id); };
/* Deleted tasks in search (SP-A22; Settings → Choose how Trellis works → Show deleted tasks in search, C29b, on in the Super
   Productivity preset): trashed tasks whose title or notes hold every word of the search, below the results, with Restore. */
Layers.add("body:search", (a, inner) => {
  const h = inner(a); const q = String(S.search || "").toLowerCase().split(/\s+/).filter(Boolean); if (!S.settings.searchTrash || !q.length) return h;
  const hits = Object.values(S.tasks).filter(t => t.deletedAt && q.every(w => (t.title + " " + (t.notes || "")).toLowerCase().includes(w))).sort((x, y) => y.deletedAt - x.deletedAt).slice(0, 30);
  if (!hits.length) return h;
  return h + `<section class="search-trash" aria-label="${esc(LX("r10p.inTrash", "In the Trash"))}"><h3 class="group-h">${ic("trash")} ${esc(LX("r10p.inTrash", "In the Trash"))} <span class="n">${hits.length}</span></h3>${flatList(esc(LX("r10p.inTrash", "In the Trash")), hits, t => `<div class="row is-done" data-id="${esc(t.id)}"><div class="row-main"><div class="row-title" style="text-decoration:none">${esc(t.title)}</div><div class="row-meta"><span>${esc(I7("deletedAgo", "Deleted {ago}", { ago: fmtAgo(t.deletedAt) }))}</span></div></div><button type="button" class="btn sm" data-act="trash-restore" data-id="${esc(t.id)}">${esc(LX("r10p.restore", "Restore"))}</button></div>`)}</section>`;
});
ACT["trash-purge"] = (el, e, c) => { e.stopPropagation(); twoClick(el, "Confirm", () => purgeTask(c.id)); };
ACT["trash-prestore"] = (el, e, c) => restoreProject(c.id);
ACT["trash-ppurge"] = (el, e, c) => twoClick(el, "Confirm", () => purgeProject(c.id));
ACT["trash-empty"] = el => twoClick(el, "Confirm: delete all for good", () => { if ((S.ui.trashTab || "tasks") === "tasks") Object.values(S.tasks).filter(t => t.deletedAt && !t.trashedWith).forEach(t => purgeTask(t.id)); else Object.values(S.projects).filter(p => p.deletedAt && (!p.trashedWith || p.trashedWith === p.id)).forEach(p => purgeProject(p.id)); toast("Trash emptied"); });
actLayers("trash-empty");

/* ---------- Progress ---------- */
BODY.progress = () => {
  const T = today(); const log = S.settings.log || {}; const goal = S.settings.dailyGoal || 5;
  const total = Object.values(log).reduce((a, b) => a + b, 0);
  let streak = 0; if (typeof goalStreak === "function") streak = goalStreak(log, goal, T); /* days off / vacation pause it (js/tasks/cross-tool-extras.js) */ else for (let d = (log[T] || 0) >= goal ? T : addDays(T, -1); (log[d] || 0) >= goal; d = addDays(d, -1)) streak++;
  const karma = Math.max(0, total * 5 + streak * 10 - (typeof karmaPenalty === "function" ? karmaPenalty() : 0)); let lvl = LEVELS[0][1], nextAt = null;
  LEVELS.forEach(([n, name], i) => { if (karma >= n) { lvl = name; nextAt = LEVELS[i + 1] ? LEVELS[i + 1][0] : null; } });
  const days = Array.from({ length: 7 }, (_, i) => addDays(T, i - 6)); const max = Math.max(goal, ...days.map(d => log[d] || 0));
  const spent = all().reduce((a, t) => a + (t.timeSpent || 0), 0);
  return `<div class="stats"><div class="stat"><div class="k">${esc(I7s("Done today"))}</div><div class="v mono">${log[T] || 0}<span style="font-size:15px;color:var(--muted)"> / ${goal}</span></div></div>
  <div class="stat"><div class="k">${esc(I7s("Goal streak"))}</div><div class="v mono">${streak}<span style="font-size:15px;color:var(--muted)"> ${esc(I7("dayWord", "{count, plural, one {day} other {days}}", { count: streak }))}</span></div></div>
  <div class="stat"><div class="k">${esc(I7s("All-time completed"))}</div><div class="v mono">${total}</div></div>
  <div class="stat"><div class="k">${esc(I7s("Focus time logged"))}</div><div class="v mono">${fmtEst(spent) || "0m"}</div></div>
  <div class="stat"><div class="k">${esc(I7s("Growth level"))}</div><div class="v">${esc(levelLabel(lvl))}</div><div class="k mono">${esc(I7("pts", "{n} pts", { n: karma }))}${nextAt ? ` · ${esc(I7("toNext", "{n} to next", { n: nextAt - karma }))}` : ""}</div></div></div>
  <div class="card" style="margin-top:12px"><div class="section-t">${esc(I7s("Last 7 days"))}</div><div class="week">${days.map(d => { const v = log[d] || 0; return `<div class="b"><em>${v}</em><i class="${v < goal ? "under" : ""}" style="height:${Math.round(v / max * 100)}%"></i><span>${parseYmd(d).toLocaleDateString(undefined, { weekday: "short" })}</span></div>`; }).join("")}</div>
  <p style="font-size:12px;color:var(--muted);margin:8px 0 0">${esc(I7("progressNote", "Solid bars met your daily goal of {goal}. Points: 5 per completed task, plus 10 per streak day", { goal }))}${typeof karmaPenaltyNote === "function" ? karmaPenaltyNote() : "."}</p></div>${typeof progressExtrasHTML === "function" ? progressExtrasHTML() : ""}`;
};
bodyLayers("progress");

/* ---------- Board (Mindwtr: Inbox, Next, Waiting, Someday, Done; manual order per column) ---------- */
const BOARD_COLS = ["inbox", "next", "waiting", "someday", "done"];
/* Board toolbar (Mindwtr: search field + filter button with context, tag, project and area). Lives in the header so typing doesn't stall re-rendering. */
function boardActions() {
  const f = filterState("board");
  return `<label class="search board-search"><svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS.search}</svg><input id="boardSearch" type="search" value="${esc(f.q || "")}" placeholder="${esc(L("board.search"))}" aria-label="${esc(L("board.search"))}" autocomplete="off"></label>${filtersPopHTML("board")}`;
}
BODY.board = () => {
  const f = filterState("board");
  const ts = applyNextFilters(areaFiltered(all()), f);
  const filtered = activeFilterCount("board") + (f.q ? 1 : 0);
  return `${filtered ? `<p class="muted board-note">${esc(L("board.filtered", { count: ts.filter(t => t.status !== "done").length }))} <button type="button" class="btn sm" data-act="board-clear">${esc(L("filters.clear"))}</button></p>` : ""}<div class="board">${BOARD_COLS.map(st => {
    let items = ts.filter(t => t.status === st).sort((a, b) => ((VS(a, "pos") || {}).board ?? 1e9) - ((VS(b, "pos") || {}).board ?? 1e9) || byDefault(a, b));
    if (st === "done") items = items.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)).slice(0, 30);
    return `<div class="col" data-board-col="${st}"><div class="col-h"><span>${STATUS[st]}</span><span class="n">${items.length}</span></div><div class="col-body" data-board-body="${st}">${items.map(t => `<div class="kcard ${st === "done" ? "is-done" : ""}" data-act="open" data-id="${t.id}" draggable="true" data-board-card="${t.id}"><button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="Complete">${ic("check")}</button><div class="row-main"><div class="row-title">${esc(t.title)}</div><div class="row-meta">${rowMeta(t).slice(0, 4).join("")}</div></div></div>`).join("")}</div></div>`;
  }).join("")}</div>`;
};
ACT["board-clear"] = () => { const f = filterState("board"); Object.assign(f, { ctx: [], ctxMode: "any", noContext: false, tags: [], project: "", area: "", due: "", q: "" }); const i = $("#boardSearch"); if (i) i.value = ""; renderBody(); };
AFTER.push(m => {
  if (m.kind !== "board") return;
  const onDrop = (id, st, ids) => {
    const t = S.tasks[id]; if (!t) return;
    if (st === "done" && !isDoneStatus(t)) completeTask(id);
    else if (st !== "done" && isDoneStatus(t)) { reopenTask(id); updateTask(id, { status: st }); }
    else if (t.status !== st) updateTask(id, { status: st });
    (ids || []).forEach((x, i) => { const o = S.tasks[x]; if (o && (VS(o, "pos") || {}).board !== i) { o.pos = Object.assign({}, o.pos, { board: i }); saveTask(o); } });
  };
  if (window.Sortable) {
    $$("[data-board-body]").forEach(body => window.Sortable.create(body, { group: "board", animation: 150, delay: 180, delayOnTouchOnly: true, filter: ".check", preventOnFilter: false,
      onStart: () => { S.dragging = true; }, onEnd: ev => { S.dragging = false; onDrop(ev.item.dataset.boardCard, ev.to.dataset.boardBody, $$("[data-board-card]", ev.to).map(x => x.dataset.boardCard)); scheduleRender(); } }));
  } else {
    // HTML5 drag & drop fallback (CDN blocked): status change and manual order, with an insertion marker.
    let dragId = null;
    const clearMarks = () => $$(".kcard.drop-before,.kcard.drop-after,[data-board-col].drop").forEach(x => x.classList.remove("drop-before", "drop-after", "drop"));
    const slot = (body, y) => { const cards = $$("[data-board-card]", body).filter(x => x.dataset.boardCard !== dragId); let i = 0; for (const c of cards) { const r = c.getBoundingClientRect(); if (y > r.top + r.height / 2) i++; else break; } return { i, cards }; };
    $$("[data-board-card]").forEach(c => {
      c.addEventListener("dragstart", e => { dragId = c.dataset.boardCard; S.dragging = true; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dragId); } catch (err) {} c.classList.add("dragging"); });
      c.addEventListener("dragend", () => { dragId = null; clearMarks(); c.classList.remove("dragging"); if (S.dragging) { S.dragging = false; scheduleRender(); } });
    });
    $$("[data-board-col]").forEach(col => {
      const body = col.querySelector("[data-board-body]");
      col.addEventListener("dragover", e => { if (!dragId) return; e.preventDefault(); clearMarks(); col.classList.add("drop"); const { i, cards } = slot(body, e.clientY); if (cards[i]) cards[i].classList.add("drop-before"); else if (cards.length) cards[cards.length - 1].classList.add("drop-after"); });
      col.addEventListener("dragleave", e => { if (!col.contains(e.relatedTarget)) col.classList.remove("drop"); });
      col.addEventListener("drop", e => {
        e.preventDefault(); const id = dragId || TrellisInbound.dragId(e, ["text/plain"]); if (!id || !Object.prototype.hasOwnProperty.call(S.tasks, id)) return; // inbound boundary (lib/inbound.js)
        const { i, cards } = slot(body, e.clientY); clearMarks();
        const ids = cards.map(x => x.dataset.boardCard); ids.splice(i, 0, id);
        S.dragging = false; dragId = null;
        onDrop(id, col.dataset.boardCol, col.dataset.boardCol === "done" ? null : ids); scheduleRender();
      });
    });
  }
});
