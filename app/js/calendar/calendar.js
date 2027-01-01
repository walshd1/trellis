/* Trellis calendar: Month / Week / Day / Schedule planning surface with time blocking,
   deadline markers, a "Plan next actions" panel and future-recurrence previews.
   Clean-room implementation from Mindwtr's user documentation (behaviour only).
   Loads at start-up (an index.html script): the calendar's state (calDay, calMode, calRange), its items (calItems, used by
   the planner and Today / Upcoming free time), the time-block mutations (calMoveBlock, calScheduleTask: drag to lists), the
   route and the Month / Week / Day switch. The page itself (grids, toolbar, drag on the grid, styles) is
   js/calendar/calendar-page.js, the Lazy group "calendar" registered here (no switch; idle, or the first time the page is
   drawn).
   ACT handlers: tc-mode, tc-day, tc-nav. Registers: ROUTES, AFTER, Layer points: act:tc-mode, act:tc-day, act:tc-nav.
     Routes: calendar.
   Tests: ui-calendar.smoke.js, ui-sp.smoke.js, w13-wave-e.smoke.js, calendar-lazy.smoke.js. */
"use strict";

const CAL_HOUR = 48;                 // px per hour in the time grid
const CAL_SNAP = 5;                  // minutes: drag/resize snap (Mindwtr: 5-minute snap)
const CAL_MIN = 15;                  // minutes: shortest block and keyboard step
const CAL_DAY_LO = 9 * 60, CAL_DAY_HI = 18 * 60; // planning window for "Schedule"
const CAL_MODES = [["month", "Month"], ["week", "Week"], ["day", "Day"], ["schedule", "Schedule"]];

/* -- small helpers -- */
const calMinOf = s => s && hasTime(s) ? Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16)) : null;
const calHHMM = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const calTime = m => fmtTime(calHHMM(Math.max(0, Math.min(1439, m))));
const calShort = m => calTime(m).replace(/\s?([AaPp])\.?\s?[Mm]\.?$/, (x, a) => a.toLowerCase());
const calSnap = m => Math.round(m / CAL_SNAP) * CAL_SNAP;
const calCeil = m => Math.ceil(m / CAL_SNAP) * CAL_SNAP;
function calDay() { if (!S.ui.calDay) S.ui.calDay = today(); return S.ui.calDay; }
function calMode() { const m = S.ui.calMode; return CAL_MODES.some(x => x[0] === m) ? m : "month"; }
function calWeekStart() { const w = S.settings.weekStart; return w === 0 || w === 6 ? w : 1; }
function calStartOfWeek(d) { const dow = parseYmd(d).getDay(); return addDays(d, -((dow - calWeekStart() + 7) % 7)); }
/** How many days the multi-day week view shows (2–7): S.ui.calDays, first read from localStorage trellis-tc-days. */
function calDaysCount() {
  if (S.ui.calDays == null) { try { const v = Number(localStorage.getItem("trellis-tc-days")); if (v >= 2 && v <= 7) S.ui.calDays = v; } catch (e) { /* storage blocked: the default */ } }
  const n = Number(S.ui.calDays);
  return n >= 2 && n <= 7 ? n : (window.innerWidth < 700 ? 3 : 7);
}
/** Visible columns for Week/Day. A 7-day week aligns to the week start; shorter views form a rolling range. */
function calRange() {
  const d = calDay();
  if (calMode() === "day") return { start: d, n: 1 };
  const n = calDaysCount();
  if (n === 7) return { start: calStartOfWeek(d), n };
  let a = S.ui.calAnchor;
  if (!a || diffDays(a, d) < 0 || diffDays(a, d) >= n) a = S.ui.calAnchor = d;
  return { start: a, n };
}
function calMonthStart() { const d = parseYmd(calDay()); return calStartOfWeek(ymd(new Date(d.getFullYear(), d.getMonth(), 1))); }
const calDoneDay = t => t.completedAt ? ymd(new Date(t.completedAt)) : t.updatedAt ? ymd(new Date(t.updatedAt)) : null;

/* -- collect calendar items -- */
/* item: {t, id, kind: "block"|"due"|"start"|"done", ghost, day, min (null = all-day), dur} */
function calItems(lo, hi) {
  const out = [];
  const inR = d => d && d >= lo && d <= hi;
  const ts = areaFiltered(all());
  const push = (t, kind, s, ghost) => {
    const day = dateOf(s); const min = calMinOf(s);
    if (kind === "start" && min != null) kind = "block";
    const dur = kind === "block" ? Math.max(CAL_MIN, t.estimate || 30) : 0;
    if (inR(day)) out.push({ t, id: t.id, kind, ghost: !!ghost, day, min, dur });
    // A timed block that runs past midnight continues at the top of the next day (read-only part; drag the first part).
    if (kind === "block" && min + dur > 1440) { const nd = addDays(day, 1); if (inR(nd)) out.push({ t, id: t.id, kind, ghost: !!ghost, cont: true, day: nd, min: 0, dur: Math.min(1440, min + dur - 1440) }); }
  };
  const st = lpGet("calStarts") !== false; // per device: off = no date-only start markers (timed starts stay as blocks)
  ts.forEach(t => {
    if (isOpen(t)) {
      if (t.status === "reference") return;
      if (t.start && (st || hasTime(t.start))) push(t, "start", t.start);
      if (t.due) push(t, "due", t.due);
      if (calPlannedBlock(t)) push(t, "block", t.planned); // a timed planned day with a duration (Todoist "tomorrow 10am for 90 min"): a block in the time grid
      else if (t.planned && (!t.due || dateOf(t.planned) !== dateOf(t.due))) push(t, "planned", t.planned); // planned day: a soft marker, distinct from due
      if (S.settings.showFutureRecurrence && t.recurrence && typeof Recur !== "undefined") {
        const anchor = t.due || t.start || t.reviewAt; if (!anchor) return;
        let occ = [];
        try { occ = Recur.occurrences(t, addDays(lo, -1), addDays(hi, 1), 60); } catch (e) { occ = []; }
        occ.forEach(o => {
          const delta = hasTime(anchor) && hasTime(o) ? Engine.minutesBetween(anchor, o) : diffDays(anchor, o) * 1440;
          if (t.start && (st || hasTime(t.start))) push(t, "start", Engine.shiftStr(t.start, delta), true);
          if (t.due) push(t, "due", Engine.shiftStr(t.due, delta), true);
        });
      }
    } else if (S.ui.calShowDone && isDoneStatus(t) && !t.cancelled && !t.skipped) {
      const d = calDoneDay(t); if (inR(d)) out.push({ t, id: t.id, kind: "done", ghost: false, day: d, min: null, dur: 0 });
    }
  });
  return Pipes.run("cal:items", out, lo, hi);
}
/** Whether task t is drawn as a block at its planned time: a timed planned date with an estimate and no timed start (the start would be the block). */
const calPlannedBlock = t => !!t.planned && hasTime(t.planned) && !!t.estimate && !(t.start && hasTime(t.start));

/* -- mutations (exposed for tests and keyboard use) -- */
/** Shift every date of a task by `days` whole days, keeping clock times (month drag). */
function calShiftTask(id, days) {
  const t = S.tasks[id]; if (!t || !days) return t || null;
  const patch = {};
  ["start", "due", "end", "reviewAt"].forEach(k => { if (t[k]) patch[k] = addDays(t[k], days); });
  if ((t.reminders || []).some(r => r.type === "abs")) patch.reminders = t.reminders.map(r => r.type === "abs" && r.at ? Object.assign({}, r, { at: addDays(r.at, days) }) : r);
  return updateTask(id, patch);
}
/** Move a time block to `day` at `min` minutes after midnight (its start, or its planned time when that draws it); duration (estimate) unchanged. */
function calMoveBlock(id, day, min) {
  const t = S.tasks[id]; if (!t) return null;
  min = Math.max(0, Math.min(1440 - CAL_MIN, calSnap(min)));
  if (calPlannedBlock(t)) return updateTask(id, { planned: `${day}T${calHHMM(min)}` }); // a block drawn from its planned time moves that time
  return updateTask(id, { start: `${day}T${calHHMM(min)}`, relStart: null });
}
/** Change a block's duration by setting its estimate (snapped to 5 min, at least 15 min). */
function calResizeBlock(id, minutes) {
  const t = S.tasks[id]; if (!t) return null;
  return updateTask(id, { estimate: Math.max(CAL_MIN, calSnap(minutes)) });
}
/** Earliest free slot of `dur` minutes on `day` (09:00–18:00; after `now` when the day is today). Returns minutes or null. */
function calFindSlot(day, dur, exceptId, now = new Date()) {
  let lo = typeof calDayStart === "function" ? calDayStart(CAL_DAY_LO) : CAL_DAY_LO, hi = CAL_DAY_HI; // Settings → Calendar → Default schedule time
  if (day === ymd(now)) { lo = Math.max(lo, calCeil(now.getHours() * 60 + now.getMinutes())); if (lo + dur > hi) hi = 1440; }
  if (day < ymd(now)) return null;
  const busy = areaFiltered(all()).filter(t => isOpen(t) && t.id !== exceptId && t.start && hasTime(t.start) && dateOf(t.start) === day)
    .map(t => { const s = calMinOf(t.start); return [s, s + Math.max(CAL_MIN, t.estimate || 30)]; }).sort((a, b) => a[0] - b[0]);
  let cand = lo;
  for (const [s, e] of busy) {
    if (e <= cand) continue;
    if (cand + dur <= s) break;
    cand = Math.max(cand, calCeil(e));
  }
  return cand + dur <= hi ? cand : null;
}
/** Put a task into the earliest free slot on `day`. Returns the new start string or null. */
function calScheduleTask(id, day = calDay(), now = new Date()) {
  const t = S.tasks[id]; if (!t) return null;
  const dur = Math.max(CAL_MIN, t.estimate || 30);
  const slot = calFindSlot(day, dur, id, now);
  if (slot == null) { toast(day < ymd(now) ? "That day has passed. Pick today or a later day to schedule." : `No free ${fmtEst(dur)} slot left on ${fmtDate(day)} between ${calTime(CAL_DAY_LO)} and ${calTime(CAL_DAY_HI)}.`); return null; }
  const start = `${day}T${calHHMM(slot)}`;
  updateTask(id, { start, relStart: null });
  toast(I7("t.Scheduledforat", "Scheduled “{title}” for {v} at {v2}", { title: t.title.slice(0, 40), v: fmtDate(day).toLowerCase(), v2: calTime(slot) }));
  return start;
}

/* -- route -- */
ROUTES.push(route => route === "calendar" ? {
  kind: "calendar", title: "Calendar", wide: true,
  sub: "Deadlines, scheduled time blocks and next actions to plan.",
  get headKey() { return calMode(); },
  // Todoist quick-add style: a task added on a picked day gets the Todoist "date" (planned), not a deadline.
  get defaults() { return S.settings.quickAddMode === "todoist" ? { planned: calDay(), status: "next" } : { due: calDay(), status: "next" }; },
  get placeholder() { return S.settings.quickAddMode === "todoist" ? "Add a task on the selected day" : "Add a task due on the selected day"; },
} : null);


/* -- capacity defaults (also read by the planner and the feeds' free time) -- */
const CAL_WH_DEF = { enabled: true, start: "09:00", end: "17:00", lunch: false, lunchStart: "13:00", lunchEnd: "14:00" };
const calWH = () => Object.assign({}, CAL_WH_DEF, S.settings.workHours || {});
const calAvailMin = () => typeof SP !== "undefined" ? SP.availableMinutes(calWH()) : 8 * 60;
/* Pipes "cal:cap" claims the chip first; calCapDepth > 0 meanwhile (app/CONTRACT.md section 5). */
let calCapDepth = 0;

/* -- actions -- */
ACT["tc-mode"] = (el) => { S.ui.calMode = el.dataset.v; scheduleRender(); };
ACT["tc-day"] = (el, e) => { if (e && e.target.closest(".tc-chip")) return; S.ui.calDay = el.dataset.v; scheduleRender(); };
ACT["tc-nav"] = (el) => {
  const v = Number(el.dataset.v); const m = calMode();
  if (!v) { S.ui.calDay = today(); scheduleRender(); return; }
  if (m === "month") S.ui.calDay = addMonths(calDay(), v);
  else if (m === "day") S.ui.calDay = addDays(calDay(), v);
  else if (m === "schedule") S.ui.calDay = addDays(calDay(), 7 * v);
  else { const r = calRange(); if (r.n < 7) S.ui.calAnchor = addDays(r.start, v * r.n); S.ui.calDay = addDays(calDay(), v * r.n); }
  scheduleRender();
};
actLayers("tc-mode", "tc-day", "tc-nav"); // Layers "act:tc-…" (CONTRACT.md section 5)

/* -- the page: js/calendar/calendar-page.js (Lazy group "calendar"; CONTRACT.md section 5 "Lazy groups") -- */
// With it, the page's decorations (lunar festivals, holidays and lunar dates, week numbers: their AFTER entries and styles) and the
// calendar Settings UI (subscriptions' list and form; the holidays and week-number sections; External calendars and the project-link picker).
Lazy.group("calendar", { files: ["js/calendar/calendar-page.js", "js/calendar/lunar-festivals.js", "js/calendar/holidays.js", "js/calendar/week-numbers.js", "js/calendar/subscriptions-ui.js", "js/calendar/external-calendars-ui.js"], eager: "idle", kb: 60, area: "calendar" });
Lazy.body("calendar", "calendar"); // "Loading…" until the page is there, then the page's BODY.calendar (its body:calendar layers)
// Keeps the grid's binding at this place among the AFTER entries (drag, resize, keys, scroll; calPageAfter is the page's).
AFTER.push(meta => { if (meta.kind === "calendar" && typeof calPageAfter === "function") calPageAfter(meta); });
/** The group's two Settings sections (holidays and lunar dates, week numbers), registered once every start-up script has run so
 *  they stay last in Settings → Calendar, where js/calendar/holidays.js and week-numbers.js used to push them. */
function calSettingsStubs() {
  Lazy.settings("calendar", { id: "w6u-cal", title: () => LX("w6u.calTitle", "Holidays and lunar dates in the calendar"), html: () => W6U.calSettingsHTML() });
  Lazy.settings("calendar", { id: "w7u-wk", title: () => LX("w7u.wkTitle", "Week numbers"), html: () => W7U.wkSettingsHTML() });
  settingsCategory("w6u-cal", "calendar"); settingsCategory("w7u-wk", "calendar");
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", calSettingsStubs, { once: true }); else calSettingsStubs();
