/* Trellis calendar page: the Month / Week / Day / Schedule grids, the toolbar, the "Plan next actions" panel, capacity and
   "Flow my day", drag, resize and keyboard moves on the time grid, the month grid's keyboard (an ARIA grid: arrows, Home / End,
   PageUp / PageDown, roving tabindex), and the calendar's styles.
   Clean-room implementation from Mindwtr's user documentation (behaviour only).
   Loads lazily (lazy, loaded by js/calendar/calendar.js Lazy.group("calendar")), not at start-up: when the browser is idle,
   or the first time the calendar route is drawn (its BODY stub shows "Loading…" and draws again). State, items, mutations,
   the route and the tc-mode / tc-day / tc-nav handlers stay in js/calendar/calendar.js.
   ACT handlers: tc-plan-more, tc-days, tc-done, tc-starts, tc-panel, tc-sched, tc-flow, tc-pin. Registers: BODY calendar,
     Layer points: body:calendar. Stored: layout calStarts, localStorage trellis-tc-days. Strings: w12u.*.
   Tests: ui-calendar.smoke.js, ui-sp.smoke.js, w13-wave-e.smoke.js, calendar-lazy.smoke.js, a11y-gaps.smoke.js A11YG-02. */
"use strict";
// js/core/html-tag.js, which ui-lazy.js loads before any Lazy group's files. var: this file's code runs at the top level, so these
// are globals, which another such file declares too (a second const would stop it loading; html-tag.test.js HT-86).
var { html, raw, rawOf } = HtmlTag; var icH = rawOf(ic);

const calPrio = t => t.priority ? prioClass(t.priority) : "p0";
function calByDay(items) { const m = {}; items.forEach(i => { (m[i.day] = m[i.day] || []).push(i); }); return m; }
const calSort = (a, b) => (a.min == null ? -1 : a.min) - (b.min == null ? -1 : b.min) || (b.t.priority || 0) - (a.t.priority || 0) || a.t.title.localeCompare(b.t.title);
const calKindLabel = i => I7s(i.kind === "due" ? "Due" : i.kind === "planned" ? "Planned" : i.kind === "block" ? "Scheduled" : i.kind === "start" ? "Starts" : "Completed");

/* -- toolbar -- */
function calTitle() {
  const own = Pipes.run("cal:title", null); if (own != null) return own; // a mode with its own title (js/calendar/year-view.js)
  const m = calMode(), d = calDay();
  if (m === "month") { const a = d.slice(0, 8) + "01", b = addDays(addMonths(a, 1), -1), l = { month: "long" }; return fmtDateCal(a) && calLong(a, l) !== calLong(b, l) ? calLong(a, l) + " – " + calLong(b, { month: "long", year: "numeric" }) : calLong(a, { month: "long", year: "numeric" }); } // another calendar: its months this month spans
  if (m === "day") return calLong(d, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  if (m === "schedule") return `${calLong(d, { month: "short", day: "numeric" })} – ${calLong(addDays(d, 59), { month: "short", day: "numeric", year: "numeric" })}`;
  const r = calRange(), e = addDays(r.start, r.n - 1);
  return `${calLong(r.start, { month: "short", day: "numeric" })} – ${calLong(e, { month: "short", day: "numeric", year: "numeric" })}`;
}
/** The calendar toolbar: previous / next, the title, the Month / Week / Day / Schedule switch and the toggles (show done, starts, flow, the Plan panel). */
function calToolbar() {
  // a mode without a unit (the year mode of js/calendar/year-view.js) reads "undefined", which that file replaces
  const m = calMode(); const unit = String({ month: "month", week: "range", day: "day", schedule: "week" }[m]);
  const tm = m === "week" || m === "day";
  return String(html`<div class="tc-bar">
    <div class="tc-nav">
      <button class="icon-btn" data-act="tc-nav" data-v="-1" aria-label="Previous ${unit}" title="Previous ${unit}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
      <button class="btn sm" data-act="tc-nav" data-v="0">Today</button>
      <button class="icon-btn" data-act="tc-nav" data-v="1" aria-label="Next ${unit}" title="Next ${unit}">${icH("arrowr")}</button>
      <h2 class="tc-title" aria-live="polite">${calTitle()}</h2>
    </div>
    <div class="tc-tools">
      <div class="seg" role="group" aria-label="Calendar view">${CAL_MODES.map(([k, l]) => html`<button class="${m === k ? "on" : ""}" data-act="tc-mode" data-v="${k}" aria-pressed="${m === k}">${l}</button>`)}</div>
      ${m === "week" ? html`<label class="lbl tc-days">Days <select class="ctl sm" data-act-change="tc-days" aria-label="Days shown in week view">${[2, 3, 4, 5, 6, 7].map(n => html`<option value="${n}" ${calDaysCount() === n ? "selected" : ""}>${n}</option>`)}</select></label>` : ""}
      <button class="chip btnchip ${S.ui.calShowDone ? "on" : ""}" data-act="tc-done" aria-pressed="${!!S.ui.calShowDone}">${icH("done")}Completed</button>
      <button class="chip btnchip ${lpGet("calStarts") !== false ? "on" : ""}" data-act="tc-starts" aria-pressed="${lpGet("calStarts") !== false}">${icH("play")}${I7s("Starts")}</button>
      ${tm && typeof SP !== "undefined" ? html`<button class="chip btnchip ${S.ui.calFlow ? "on" : ""}" data-act="tc-flow" aria-pressed="${!!S.ui.calFlow}" title="Lay out today's unscheduled tasks in your free time">${icH("spark")}${I7s("Flow my day")}</button>` : ""}
      ${tm ? html`<button class="chip btnchip ${S.ui.calPanelClosed ? "" : "on"}" data-act="tc-panel" aria-pressed="${!S.ui.calPanelClosed}" aria-controls="calPlan">${icH("next")}Plan</button>` : ""}
    </div></div>`);
}

/* -- shared item renderers -- */
/** A calendar item's chip button; opts.tabindex sets its tabindex (the month grid's roving focus). */
function calChip(i, opts = {}) {
  const t = i.t; const done = i.kind === "done";
  const drag = !i.ghost && !done;
  const time = i.min != null ? html`<span class="tc-ct">${calShort(i.min)}</span>` : "";
  const icon = i.kind === "due" ? (i.min == null ? icH("today", "i mini") : "") : i.kind === "start" || i.kind === "block" ? icH("play", "i mini") : "";
  const label = `${i.min != null ? calShort(i.min) + " " : ""}${t.title || I7s("Untitled")}, ${i.ghost ? I7("futureRepeat", "future repeat") + ", " : ""}${calKindLabel(i).toLowerCase()}${i.min != null ? " " + calTime(i.min) : ""}`; // starts with the visible text (WCAG 2.5.3)
  return html`<button ${opts.tabindex != null ? html`tabindex="${opts.tabindex}" ` : ""}type="button" class="tc-chip ${calPrio(t)} ${i.ghost ? "ghost" : ""} ${i.kind === "planned" ? "planned" : ""} ${done ? "done" : ""} ${S.openId === t.id ? "sel" : ""}" data-act="open" data-id="${t.id}" ${drag ? html`draggable="true" data-cal-drag="${t.id}" data-from="${i.day}"` : ""} aria-label="${label}" title="${label}">${icon}${time}${time ? " " : ""}<span class="tc-cn">${t.title || "Untitled"}</span></button>`;
}
/** Calendar items with each task once (a ghost repeat counts separately), its due marker kept over other kinds. */
function calUniq(list) {
  const seen = new Map();
  list.forEach(i => { const k = i.id + (i.ghost ? ":g" : ""); const p = seen.get(k); if (!p || (i.kind === "due" && p.kind !== "due")) seen.set(k, i); });
  return [...seen.values()];
}

/* -- Month -- */
function calMonthHTML() {
  const start = calMonthStart(), end = addDays(start, 41); const sel = calDay(); const T = today();
  const month = parseYmd(sel).getMonth();
  const by = calByDay(calItems(start, end));
  const narrow = window.innerWidth < 560; const max = narrow ? 4 : 3;
  const h = [html`<div class="tc-month" role="grid" aria-label="${calTitle()}"><div class="tc-mrow tc-wd" role="row">`];
  for (let i = 0; i < 7; i++) h.push(html`<div role="columnheader">${calLong(addDays(start, i), { weekday: narrow ? "narrow" : "short" })}</div>`);
  h.push(html`</div>`);
  for (let w = 0; w < 6; w++) {
    h.push(html`<div class="tc-mrow" role="row">`);
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, w * 7 + i);
      const items = calUniq(by[d] || []).sort(calSort);
      const other = parseYmd(d).getMonth() !== month;
      h.push(html`<div class="tc-cell ${other ? "other" : ""} ${d === T ? "today" : ""} ${d === sel ? "sel" : ""}" role="gridcell" aria-selected="${d === sel}"${d === T ? html` aria-current="date"` : ""} data-cal-drop="${d}" data-act="tc-day" data-v="${d}">
        <button type="button" class="tc-dn" data-act="tc-day" data-v="${d}" tabindex="${d === sel ? 0 : -1}" aria-label="${calLong(d, { weekday: "long", month: "long", day: "numeric" })}${items.length ? `, ${items.length} item${items.length > 1 ? "s" : ""}` : ""}" aria-pressed="${d === sel}">${parseYmd(d).getDate()}</button>
        <div class="tc-chips">${items.slice(0, max).map(x => calChip(x, d === sel ? {} : { tabindex: -1 }))}${items.length > max ? html`<button type="button" class="tc-more" data-act="tc-day" data-v="${d}"${d === sel ? "" : html` tabindex="-1"`}>+${items.length - max} more</button>` : ""}</div></div>`);
    }
    h.push(html`</div>`);
  }
  h.push(html`</div>`, calDayList(sel, by[sel] || []));
  return h;
}
/** A day's item list (the month view's selected day): real items, then the previews of future repeats, with the day as heading. */
function calDayList(d, items) {
  const real = calUniq(items.filter(i => !i.ghost)).sort(calSort), ghosts = calUniq(items.filter(i => i.ghost)).sort(calSort);
  const title = calLong(d, { weekday: "long", month: "long", day: "numeric" });
  return html`<div class="group tc-daylist"><div class="group-h">${title}<span class="n">${real.length}</span></div>${!real.length && !ghosts.length ? html`<p class="muted pad">Nothing on this day. Type above to add a task due ${fmtDate(d).toLowerCase()}.</p>` : ""}${real.length ? raw(rowsList(String(html`${title}`), real.map(i => i.t), (t, n) => ({ extra: String(html`<span>${calKindLabel(real[n])}${real[n].min != null ? " " + calTime(real[n].min) : ""}</span>`) }))) : ""}${ghosts.length ? html`<div class="tc-ghostlist"><div class="lbl">Future repeats</div>${ghosts.map(i => calChip(i))}</div>` : ""}</div>`;
}

/* -- capacity: work hours, lunch, "Flow my day" (Super Productivity planner behaviour) -- */
const calHM = hmToMin;
const calSpentMin = t => typeof SP !== "undefined" ? SP.sumTsd(SP.tsdOf(t)) / 60 : (t.timeSpent || 0);
/** Unscheduled My Day / due-today tasks laid out in free time (ghost slices), keyed by day. */
function calFlowSlices(days, by) {
  if (!S.ui.calFlow || typeof SP === "undefined") return {};
  const T = today(); if (days[days.length - 1] < T) return {};
  const items = areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference" && t.status !== "someday" && !hasTime(t.start) && (VS(t, "myDay") === T || (t.due && dateOf(t.due) <= T)))
    .sort(byDefault).map(t => ({ id: t.id, minutes: Math.max(0, (t.estimate || 0) - calSpentMin(t)) || 10 }));
  const fixed = {};
  const lo = T, hi = addDays(T, 30);
  calItems(lo, hi).filter(i => i.kind === "block" && !i.ghost).forEach(i => { (fixed[i.day] = fixed[i.day] || []).push([i.min, i.min + i.dur]); });
  const r = SP.flowLayout({ day: T, now: new Date(), workHours: calWH(), items, fixed, minSlice: 10 });
  const out = {}; r.slices.forEach(x => { (out[x.day] = out[x.day] || []).push(x); });
  return out;
}
/** The shading of the hours outside working hours (and the lunch break) in the week and day views; "" when working hours are off. */
function calShadeHTML() {
  const w = calWH(); if (!w.enabled) return "";
  const s = calHM(w.start), e = calHM(w.end); const px = m => m / 60 * CAL_HOUR;
  const h = [html`<div class="tc-off" style="top:0;height:${px(s)}px" aria-hidden="true"></div><div class="tc-off" style="top:${px(e)}px;height:${px(1440 - e)}px" aria-hidden="true"></div>`];
  if (w.lunch) { const ls = calHM(w.lunchStart), le = calHM(w.lunchEnd); if (ls != null && le > ls) h.push(html`<div class="tc-lunch" style="top:${px(ls)}px;height:${px(le - ls)}px" aria-hidden="true"><span>Lunch</span></div>`); }
  return h;
}
/** A planned-flow block in the time grid (a task the day's plan places after the fixed items), with its time span. */
function calFlowBlockHTML(x) {
  const t = S.tasks[x.id]; if (!t) return "";
  const top = x.start / 60 * CAL_HOUR, height = Math.max(10, x.end - x.start) / 60 * CAL_HOUR - 2;
  const lbl = `${calTime(x.start)} – ${calTime(x.end % 1440)}`;
  return html`<div class="tc-block ghost tc-flowb ${calPrio(t)} ${height < 30 ? "short" : ""}" style="top:${top}px;height:${height}px;left:2px;width:calc(100% - 4px)" data-act="open" data-id="${t.id}" role="button" tabindex="0" aria-label="${`${t.title || "Untitled"}, planned ${lbl}. Open, or pin it to this time.`}"><span class="tc-bt">${t.title || "Untitled"}</span><span class="tc-bm">${lbl}</span><button type="button" class="tc-pin" data-act="tc-pin" data-id="${t.id}" data-v="${x.day}|${x.start}" aria-label="Pin ${t.title} at ${calTime(x.start)}">Pin</button></div>`;
}
/** A day's capacity line in the time grid: a Pipes "cal:cap" stage may draw its own, else calCapBase. */
function calCapHTML(d, by, flow) {
  calCapDepth++;
  try { const own = Pipes.run("cal:cap", null, d, by, flow); return own != null ? own : calCapBase(d, by, flow); } finally { calCapDepth--; }
}
/** The built-in capacity line: planned blocks and flow against the day's available minutes, as hours and a percentage (marked when over). */
function calCapBase(d, by, flow) {
  const avail = calAvailMin(); if (!avail) return "";
  const planned = calUniq((by[d] || []).filter(i => i.kind === "block" && !i.ghost)).reduce((a, i) => a + i.dur, 0) + (flow[d] || []).reduce((a, x) => a + x.end - x.start, 0);
  const pct = Math.round(planned / avail * 100); const h = m => (Math.round(m / 6) / 10) + "h";
  return String(html`<span class="tc-cap ${planned > avail ? "over" : ""}" title="Planned ${h(planned)} of ${h(avail)} available">${h(planned)} / ${h(avail)} (${pct}%)</span>`);
}

/* -- Week / Day time grid -- */
function calLayout(blocks) {
  const sorted = blocks.slice().sort((a, b) => a.min - b.min || b.dur - a.dur);
  let cluster = [], end = -1, cols = [];
  const flush = () => { const n = cols.length || 1; cluster.forEach(b => { b.n = n; }); cluster = []; cols = []; };
  sorted.forEach(b => {
    if (b.min >= end) { flush(); end = -1; }
    let c = cols.findIndex(e => e <= b.min);
    if (c < 0) { c = cols.length; cols.push(0); }
    cols[c] = b.min + b.dur; b.col = c; cluster.push(b); end = Math.max(end, b.min + b.dur);
  });
  flush();
  return sorted;
}
/** A timed block in the time grid: placed by start and duration, side by side with overlapping blocks, with its time label and resize handle. */
function calBlockHTML(b) {
  const t = b.t; const endMin = Math.min(1440, b.min + b.dur);
  const top = b.min / 60 * CAL_HOUR, height = Math.max(CAL_MIN, endMin - b.min) / 60 * CAL_HOUR - 2;
  const w = 100 / b.n; const lbl = b.cont ? `… – ${calTime(endMin % 1440)}` : `${calTime(b.min)} – ${calTime(endMin % 1440)}`;
  const fixed = b.ghost || b.cont;
  const aria = `${t.title || I7s("Untitled")}, ${b.ghost ? I7("futureRepeat", "future repeat") + ", " : ""}${b.cont ? I7("contPrev", "continued from the day before") + ", " : ""}${lbl}${fixed ? "" : ". " + I7("calDragHint", "Drag to move, drag the bottom edge to resize, or use Alt and arrow keys")}`;
  return html`<button type="button" class="tc-block ${calPrio(t)} ${b.ghost ? "ghost" : ""} ${b.cont ? "cont" : ""} ${height < 30 ? "short" : ""} ${S.openId === t.id ? "sel" : ""}" style="top:${top}px;height:${height}px;left:calc(${b.col * w}% + 2px);width:calc(${w}% - 4px)" data-act="open" data-id="${t.id}" ${fixed ? (b.cont ? html`data-cal-cont="${t.id}"` : "") : html`data-cal-block="${t.id}" data-day="${b.day}" data-min="${b.min}" data-dur="${b.dur}"`} aria-label="${aria}">
    <span class="tc-bt">${t.title || "Untitled"}</span><span class="tc-bm">${lbl}</span>${fixed ? "" : html`<span class="tc-resize" data-cal-resize="${t.id}" aria-hidden="true"></span>`}</button>`;
}
/** A due-time marker in the time grid (a flag button that opens the task). */
function calDueHTML(i) {
  const t = i.t; const top = i.min / 60 * CAL_HOUR;
  return html`<div class="tc-due ${calPrio(t)} ${i.ghost ? "ghost" : ""}" style="top:${top}px"><button type="button" class="tc-flag" data-act="open" data-id="${t.id}" aria-label="${`${t.title || I7s("Untitled")}, ${i.ghost ? I7("futureRepeat", "future repeat") + ", " : ""}${I7s("Due").toLowerCase()} ${calTime(i.min)}`}">${icH("today", "i mini")}${calShort(i.min)} ${t.title || "Untitled"}</button></div>`;
}
/** The week / multi-day / day time grid: all-day row, hour lines, working-hours shading, blocks, due markers, flow and capacity per day. */
function calWeekHTML() {
  const { start, n } = calRange(); const end = addDays(start, n - 1); const T = today(); const sel = calDay();
  const by = calByDay(calItems(start, end));
  const days = []; for (let k = 0; k < n; k++) days.push(addDays(start, k));
  const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  const flow = calFlowSlices(days, by);
  const h = [html`<div class="tc-week ${n === 1 ? "one" : ""}" id="calScroll" style="--cols:${n}" tabindex="-1">`];
  h.push(html`<div class="tc-wk-head"><div class="tc-gut"></div>${days.map(d => html`<button type="button" class="tc-dh ${d === T ? "today" : ""} ${d === sel ? "sel" : ""}" data-act="tc-day" data-v="${d}" aria-pressed="${d === sel}" aria-label="${calLong(d, { weekday: "long", month: "long", day: "numeric" })}"><span>${calLong(d, { weekday: "short" })}</span><b>${parseYmd(d).getDate()}</b>${raw(calCapHTML(d, by, flow))}</button>`)}`);
  h.push(html`<div class="tc-gut tc-adl">All day</div>${days.map(d => { const its = calUniq((by[d] || []).filter(i => i.min == null)).sort(calSort); return html`<div class="tc-ad" data-cal-drop="${d}">${its.map(i => calChip(i))}</div>`; })}</div>`);
  h.push(html`<div class="tc-wk-body" style="height:${24 * CAL_HOUR}px"><div class="tc-hours">${Array.from({ length: 24 }, (_, k) => html`<span style="top:${k * CAL_HOUR}px">${k ? calShort(k * 60) : ""}</span>`)}</div>`);
  days.forEach(d => {
    const its = by[d] || [];
    const blocks = calLayout(its.filter(i => i.kind === "block"));
    const dues = its.filter(i => i.kind === "due" && i.min != null);
    h.push(html`<div class="tc-col ${d === T ? "today" : ""}" data-cal-col="${d}" aria-label="${calLong(d, { weekday: "long", month: "long", day: "numeric" })}">${calShadeHTML()}${blocks.map(calBlockHTML)}${(flow[d] || []).map(calFlowBlockHTML)}${dues.map(calDueHTML)}${d === T ? html`<div class="tc-now" style="top:${nowMin / 60 * CAL_HOUR}px" aria-hidden="true"></div>` : ""}</div>`);
  });
  h.push(html`</div></div>`);
  return h;
}

/* -- Plan next actions -- */
const CAL_PLAN_CAP = 50;
ACT["tc-plan-more"] = () => { S.ui.calPlanCap = (S.ui.calPlanCap || CAL_PLAN_CAP) + CAL_PLAN_CAP * 4; scheduleRender(); };
/** The next actions the Plan panel offers for the selected day: available then and not scheduled yet. */
function calPlanList() {
  const d = calDay(); const T = today();
  const when = d > T ? new Date(parseYmd(d).getTime() + (23 * 60 + 59) * 60000) : new Date();
  const c = Engine.ctxOf(when, S.settings); const later = Engine.laterMap(S.projects, all());
  return Engine.sortNext(areaFiltered(all()).filter(t => Engine.isAvailable(t, c, later) && !(t.start && hasTime(t.start)) && !calPlannedBlock(t)), c, S.settings.priorities);
}
/** The Plan next actions panel beside the time grid (or its closed button): candidates to drag onto the grid or add to the day. */
function calPlanHTML() {
  const closed = !!S.ui.calPanelClosed; const d = calDay();
  if (closed) return html`<aside class="tc-plan closed" id="calPlan" aria-label="Plan next actions"><button class="btn sm" data-act="tc-panel" aria-expanded="false">${icH("next")}${I7s("Plan next actions")}</button></aside>`;
  const full = calPlanList(); const cap = S.ui.calPlanCap || CAL_PLAN_CAP; const list = full.slice(0, cap); // wave 12: long lists in pages (10,000 tasks)
  const more = full.length - list.length;
  return html`<aside class="tc-plan" id="calPlan" aria-label="Plan next actions">
    <div class="tc-plan-h"><b>Plan next actions</b><button class="icon-btn sm" data-act="tc-panel" aria-expanded="true" aria-label="Collapse planning panel" title="Collapse">${icH("x")}</button></div>
    <p class="muted tc-plan-sub">Unscheduled actions for ${fmtDate(d).toLowerCase()}. Schedule one, or drag it onto a time.</p>
    ${list.length ? html`<ul class="tc-plan-list">${list.map(t => html`<li class="tc-pi ${calPrio(t)}" draggable="true" data-cal-plan="${t.id}">
      <button type="button" class="tc-pt" data-act="open" data-id="${t.id}">${t.title || "Untitled"}</button>
      <span class="tc-pm">${t.estimate ? html`${icH("clock", "i mini")}${fmtEst(t.estimate)}` : html`<span class="muted">30m</span>`}${t.due ? html` · ${icH("today", "i mini")}${fmtWhen(t.due)}` : ""}</span>
      <button type="button" class="btn sm" data-act="tc-sched" data-id="${t.id}" aria-label="Schedule ${t.title} on ${fmtDate(d)}">Schedule</button></li>`)}</ul>${more ? html`<button type="button" class="btn sm tc-plan-more" data-act="tc-plan-more">${LX("w12u.planMore", "Show {count, plural, one {# more action} other {# more actions}}", { count: Math.min(more, CAL_PLAN_CAP * 4) })}</button>` : ""}`
      : html`<p class="muted tc-plan-sub">No unscheduled next actions. Everything available already has a time.</p>`}
  </aside>`;
}

/* -- Schedule (agenda) -- */
function calScheduleHTML() {
  const start = calDay(), end = addDays(start, 59); const T = today();
  const by = calByDay(calItems(start, end));
  const h = [html`<div class="tc-agenda">`]; let gap = null;
  const fmtS = d => calLong(d, { month: "short", day: "numeric" });
  const flushGap = () => { if (!gap) return; h.push(html`<div class="tc-gap">${gap[0] === gap[1] ? fmtS(gap[0]) : `${fmtS(gap[0])} – ${fmtS(gap[1])}`}: nothing scheduled</div>`); gap = null; };
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const its = (by[d] || []).slice().sort(calSort);
    const hol = !its.length && typeof window.calHolidayAt === "function" ? window.calHolidayAt(d) : ""; // a holiday shows even on an empty day (js/calendar/week-numbers.js)
    if (!its.length && !hol) { gap = gap ? [gap[0], d] : [d, d]; continue; }
    flushGap();
    h.push(html`<section class="tc-ag-day ${d === T ? "today" : ""} ${hol ? "tc-ag-holonly" : ""}" data-day="${d}"><h3>${fmtDate(d)}<span class="muted"> ${calLong(d, { weekday: "short", month: "short", day: "numeric" })}</span></h3><div class="list">`);
    its.forEach(i => {
      const t = i.t; const when = i.min == null ? "All day" : i.kind === "block" ? `${calTime(i.min)} – ${calTime(Math.min(1439, i.min + i.dur))}` : calTime(i.min);
      h.push(html`<button type="button" class="tc-ag ${calPrio(t)} ${i.ghost ? "ghost" : ""} ${i.kind === "done" ? "done" : ""}" data-act="open" data-id="${t.id}"><span class="tc-ag-t mono">${when}</span><span class="tc-ag-n">${t.title || "Untitled"}</span><span class="tc-ag-k">${i.ghost ? html`${icH("repeat", "i mini")}Repeat · ` : ""}${calKindLabel(i)}${i.kind === "block" ? " · " + fmtEst(i.dur) : ""}</span></button>`);
    });
    h.push(html`</div></section>`);
  }
  flushGap();
  h.push(html`</div>`);
  return h;
}

/* -- body -- */
BODY.calendar = () => {
  const m = calMode();
  return String(html`<div class="tcal" data-mode="${m}">${raw(calToolbar())}${m === "month" ? calMonthHTML() : m === "schedule" ? calScheduleHTML()
    : html`<div class="tc-split ${S.ui.calPanelClosed ? "closed" : ""}"><div class="tc-main">${calWeekHTML()}</div>${calPlanHTML()}</div>`}</div>${raw(onboarding())}`);
};
bodyLayers("calendar");

ACT["tc-days"] = (el) => { const n = Number(el.value); S.ui.calDays = n; try { localStorage.setItem("trellis-tc-days", String(n)); } catch (e) { /* storage full or blocked: it holds until the page closes */ } scheduleRender(); };
ACT["tc-done"] = () => { S.ui.calShowDone = !S.ui.calShowDone; scheduleRender(); };
ACT["tc-starts"] = () => { lpSet("calStarts", lpGet("calStarts") !== false ? false : null); scheduleRender(); };
ACT["tc-panel"] = () => { S.ui.calPanelClosed = !S.ui.calPanelClosed; scheduleRender(); };
ACT["tc-sched"] = (el, e, c) => { calScheduleTask(c.id, calDay()); };
ACT["tc-flow"] = () => { S.ui.calFlow = !S.ui.calFlow; scheduleRender(); };
ACT["tc-pin"] = (el, e, c) => { e.stopPropagation(); const [day, min] = c.v.split("|"); const t = S.tasks[c.id]; if (!t) return; updateTask(c.id, { start: `${day}T${calHHMM(+min)}`, relStart: null }); toast(I7("t.Pinnedat", "Pinned “{title}” at {v}", { title: t.title.slice(0, 40), v: calTime(+min) })); };

/* -- drag & drop, scroll, keyboard -- */
let calDragInfo = null, calSwallowClick = 0;
window.addEventListener("click", e => { if (Date.now() < calSwallowClick && e.target.closest && e.target.closest(".tcal")) { e.stopPropagation(); e.preventDefault(); calSwallowClick = 0; } }, true);
function calColAt(x, y) { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest("[data-cal-col]") : null; }
function calMinAt(col, clientY) { const r = col.getBoundingClientRect(); return calSnap((clientY - r.top) / CAL_HOUR * 60); }

/** Pointer handling on the time grid: drag a block to move it or its handle to resize it, snapping to CAL_SNAP minutes, saving on release. */
function calBindPointer(root) {
  root.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const blk = e.target.closest("[data-cal-block]"); if (!blk) return;
    const resize = !!e.target.closest("[data-cal-resize]");
    const id = blk.dataset.calBlock; const min0 = Number(blk.dataset.min), dur0 = Number(blk.dataset.dur);
    const sx = e.clientX, sy = e.clientY; let moved = false, day = blk.dataset.day, min = min0, dur = dur0;
    const onMove = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      if (!moved) { moved = true; S.dragging = true; blk.classList.add("dragging"); }
      ev.preventDefault();
      if (resize) {
        dur = Math.max(CAL_MIN, calSnap(dur0 + dy / CAL_HOUR * 60));
        blk.style.height = (Math.min(dur, 1440 - min0) / 60 * CAL_HOUR - 2) + "px";
        blk.querySelector(".tc-bm").textContent = `${calTime(min0)} – ${calTime((min0 + dur) % 1440)}`;
      } else {
        min = Math.max(0, Math.min(1440 - CAL_MIN, calSnap(min0 + dy / CAL_HOUR * 60)));
        blk.style.visibility = "hidden"; const col = calColAt(ev.clientX, ev.clientY); blk.style.visibility = "";
        if (col && col !== blk.parentElement) { col.appendChild(blk); blk.style.left = "2px"; blk.style.width = "calc(100% - 4px)"; }
        if (col) day = col.dataset.calCol;
        blk.style.top = (min / 60 * CAL_HOUR) + "px";
        blk.querySelector(".tc-bm").textContent = `${calTime(min)} – ${calTime((min + dur0) % 1440)}`;
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onUp);
      if (!moved) return;
      S.dragging = false; calSwallowClick = Date.now() + 400;
      if (resize) { if (dur !== dur0) calResizeBlock(id, dur); else scheduleRender(); }
      else if (min !== min0 || day !== blk.dataset.day) calMoveBlock(id, day, min); else scheduleRender();
    };
    window.addEventListener("pointermove", onMove, { passive: false }); window.addEventListener("pointerup", onUp); window.addEventListener("pointercancel", onUp);
  });
}
/** Drag and drop on the calendar: chips and Plan panel tasks dropped on a day or a time set that date (and time). */
function calBindDnD(root) {
  root.addEventListener("dragstart", e => {
    const chip = e.target.closest && e.target.closest("[data-cal-drag]"), plan = e.target.closest && e.target.closest("[data-cal-plan]");
    if (chip) calDragInfo = { kind: "shift", id: chip.dataset.calDrag, from: chip.dataset.from };
    else if (plan) calDragInfo = { kind: "plan", id: plan.dataset.calPlan };
    else return;
    S.dragging = true;
    try { e.dataTransfer.setData("text/plain", calDragInfo.id); e.dataTransfer.effectAllowed = "move"; } catch (err) { /* the drag data is read-only here */ }
  });
  root.addEventListener("dragend", () => { calDragInfo = null; S.dragging = false; $$(".tc-over").forEach(x => x.classList.remove("tc-over")); scheduleRender(); });
  const target = e => {
    if (!calDragInfo || !e.target.closest) return null;
    if (calDragInfo.kind === "shift") return e.target.closest("[data-cal-drop]");
    return e.target.closest("[data-cal-col]");
  };
  root.addEventListener("dragover", e => { const t = target(e); if (!t) return; e.preventDefault(); $$(".tc-over").forEach(x => x !== t && x.classList.remove("tc-over")); t.classList.add("tc-over"); });
  root.addEventListener("dragleave", e => { const t = target(e); if (t && !t.contains(e.relatedTarget)) t.classList.remove("tc-over"); });
  root.addEventListener("drop", e => {
    const t = target(e); if (!t) return; e.preventDefault();
    const info = calDragInfo; calDragInfo = null; S.dragging = false;
    if (info.kind === "shift") { const n = diffDays(info.from, t.dataset.calDrop); if (n) calShiftTask(info.id, n); else scheduleRender(); }
    else calMoveBlock(info.id, t.dataset.calCol, Math.max(0, calMinAt(t, e.clientY)));
  });
}
/** Keyboard moves on the time grid: Alt + Up / Down moves a focused block by CAL_MIN minutes, Alt + Left / Right by a day, Alt + Shift + Up / Down resizes it. */
function calBindKeys(root) {
  root.addEventListener("keydown", e => {
    const blk = e.target.closest && e.target.closest("[data-cal-block]");
    if (!blk || !e.altKey || !/^Arrow/.test(e.key)) return;
    e.preventDefault();
    const id = blk.dataset.calBlock, min = Number(blk.dataset.min), dur = Number(blk.dataset.dur), day = blk.dataset.day;
    if (e.shiftKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) calResizeBlock(id, dur + (e.key === "ArrowDown" ? CAL_MIN : -CAL_MIN));
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") calMoveBlock(id, day, min + (e.key === "ArrowDown" ? CAL_MIN : -CAL_MIN));
    else calMoveBlock(id, addDays(day, e.key === "ArrowRight" ? 1 : -1), min);
    S.ui.calRefocus = id;
  });
}
/** The day the month grid's keyboard moves to from day d (WAI-ARIA grid pattern): Left / Right a day (mirrored when rtl),
 * Up / Down a week, Home / End the first / last day of that week (with Ctrl: of the month), PageUp / PageDown a month
 * (with Shift: a year). Returns null for any other key. */
function calGridKey(d, key, o = {}) {
  const k = o.rtl && (key === "ArrowLeft" || key === "ArrowRight") ? (key === "ArrowLeft" ? "ArrowRight" : "ArrowLeft") : key;
  if (k === "ArrowLeft" || k === "ArrowRight") return addDays(d, k === "ArrowRight" ? 1 : -1);
  if (k === "ArrowUp" || k === "ArrowDown") return addDays(d, k === "ArrowDown" ? 7 : -7);
  if (k === "Home" || k === "End") {
    if (o.ctrl) { const a = d.slice(0, 8) + "01"; return k === "Home" ? a : addDays(addMonths(a, 1), -1); }
    const ws = calStartOfWeek(d); return k === "Home" ? ws : addDays(ws, 6);
  }
  if (k === "PageUp" || k === "PageDown") return addMonths(d, (k === "PageDown" ? 1 : -1) * (o.shift ? 12 : 1));
  return null;
}
/** The month grid's keyboard (roving tabindex on the day buttons): the keys of calGridKey select the new day (the grid
 * follows into another month when needed) and calPageAfter moves the focus to that day's button after the render; Enter
 * and Space select the focused day as a click does and keep the focus on it. */
function calBindGridKeys(root) {
  root.addEventListener("keydown", e => {
    const dn = e.target.closest && e.target.closest(".tc-month .tc-dn[data-v]"); if (!dn || e.altKey || e.metaKey) return;
    if ((e.key === "Enter" || e.key === " ") && !e.ctrlKey) { S.ui.calFocusDay = dn.dataset.v; return; } // the click redraws: keep the focus on the day
    if (e.ctrlKey && e.key !== "Home" && e.key !== "End") return;
    const nd = calGridKey(dn.dataset.v, e.key, { rtl: getComputedStyle(root).direction === "rtl", ctrl: e.ctrlKey, shift: e.shiftKey }); if (!nd) return;
    e.preventDefault(); e.stopPropagation();
    S.ui.calDay = nd; S.ui.calFocusDay = nd; scheduleRender();
  });
}
/** Bind the drawn calendar once (pointer drag and resize, drag and drop, Alt + arrow keys, the month grid's arrow keys), move the focus to the day the grid keyboard chose, restore its scroll and the refocused block (the AFTER stub in calendar.js calls it). */
function calPageAfter(meta) {
  if (meta.kind !== "calendar") return;
  const root = $("#viewBody .tcal"); if (!root) return;
  if (S.ui.calFocusDay) { const b = root.querySelector(`.tc-month .tc-dn[data-v="${S.ui.calFocusDay}"]`); S.ui.calFocusDay = null; if (b) b.focus(); }
  if (root.dataset.bound) return;
  root.dataset.bound = "1";
  calBindPointer(root); calBindDnD(root); calBindKeys(root); calBindGridKeys(root);
  const sc = $("#calScroll");
  if (sc) {
    sc.scrollTop = S.ui.calScrollTop != null ? S.ui.calScrollTop : 6 * CAL_HOUR;
    if (S.ui.calScrollLeft) sc.scrollLeft = S.ui.calScrollLeft;
    sc.addEventListener("scroll", () => { S.ui.calScrollTop = sc.scrollTop; S.ui.calScrollLeft = sc.scrollLeft; }, { passive: true });
  }
  if (S.ui.calRefocus) { const b = root.querySelector(`[data-cal-block="${S.ui.calRefocus}"]`); S.ui.calRefocus = null; if (b) b.focus(); }
}
/* current-time line + responsive day count */
setInterval(() => { const el = $(".tc-now"); if (!el) return; const n = new Date(); el.style.top = ((n.getHours() * 60 + n.getMinutes()) / 60 * CAL_HOUR) + "px"; }, 60000);
let calLastNarrow = window.innerWidth < 700, calResizeT = null;
window.addEventListener("resize", () => { clearTimeout(calResizeT); calResizeT = setTimeout(() => { const nw = window.innerWidth < 700; if (nw !== calLastNarrow) { calLastNarrow = nw; if (S.route === "calendar") scheduleRender(); } }, 150); });

/* -- styles -- */
addStyle(`
.tcal{--tc-h:${CAL_HOUR}px}
.tc-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
.tc-nav{display:flex;align-items:center;gap:4px;min-width:0}
.tc-title{font-family:var(--f-display);font-size:18px;margin:0 0 0 8px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.tc-tools .seg{max-width:100%}
.tc-days{display:inline-flex;align-items:center;gap:6px}
.tcal .i.mini{width:12px;height:12px;flex:none}
.tc-chip,.tc-ag,.tc-block,.tc-flag,.tc-dn,.tc-dh,.tc-more,.tc-pt{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:left}
/* month */
.tc-month{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface)}
.tc-mrow{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
.tc-mrow+.tc-mrow{border-top:1px solid var(--line)}
.tc-wd div{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);padding:6px 8px;background:var(--surface-2)}
.tc-cell{min-height:96px;padding:4px;border-left:1px solid var(--line);display:flex;flex-direction:column;gap:2px;min-width:0;cursor:pointer}
.tc-cell:first-child{border-left:0}
.tc-cell.other{background:var(--bg)}
.tc-cell.other .tc-dn{color:var(--muted)}
.tc-cell.sel{box-shadow:inset 0 0 0 2px var(--accent)}
.tc-cell.tc-over,.tc-ad.tc-over,.tc-col.tc-over{background:var(--accent-soft)}
.tc-dn{align-self:flex-start;font-size:12px;font-weight:600;width:24px;height:24px;border-radius:999px;display:grid;place-items:center;text-align:center}
.tc-cell.today .tc-dn{background:var(--accent);color:var(--accent-ink)}
.tc-chips{display:flex;flex-direction:column;gap:2px;min-width:0}
.tc-chip{display:flex;align-items:center;gap:4px;width:100%;min-width:0;min-height:24px;font-size:12px;line-height:1.3;padding:2px 5px;border-radius:5px;background:var(--surface-2);border-left:3px solid var(--tc-c,var(--accent))}
.tc-chip.planned{border-left-style:dashed;background:transparent;box-shadow:inset 0 0 0 1px var(--line)}
.tc-chip .tc-cn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.tc-chip .tc-ct{font-family:var(--f-mono);font-size:10.5px;color:var(--muted);flex:none}
.tc-chip.sel{outline:2px solid var(--accent);outline-offset:-1px}
.tc-chip[draggable="true"]{cursor:grab}
.tcal .p0{--tc-c:var(--accent)} .tcal .p1{--tc-c:var(--p1)} .tcal .p2{--tc-c:var(--p2)} .tcal .p3{--tc-c:var(--p3)} .tcal .p4{--tc-c:var(--p4)}
.tcal .ghost{border-style:dashed!important;background:transparent!important}
.tcal .ghost .tc-cn{font-style:italic}
.tc-chip.ghost{border:1px dashed var(--tc-c);border-left-width:3px}
.tcal .done .tc-cn,.tcal .done .tc-ag-n{text-decoration:line-through;color:var(--muted)}
.tc-chip.done{border-left-color:var(--ok)}
.tc-more{font-size:11px;color:var(--muted);padding:1px 5px;border-radius:5px}
.tc-more:hover{color:var(--fg);background:var(--surface-2)}
.tc-daylist{margin-top:16px}
.tc-ghostlist{display:flex;flex-direction:column;gap:4px;margin-top:8px;max-width:420px}
@media (max-width:560px){
  .tc-cell{min-height:58px;padding:2px}
  .tc-cell .tc-chip{padding:0;height:6px;border-left:0;background:var(--tc-c);font-size:0;border-radius:3px}
  .tc-cell .tc-chip .i,.tc-cell .tc-chip .tc-ct{display:none}
  .tc-cell .tc-chip.ghost{background:transparent!important;border:1px dashed var(--tc-c)}
  .tc-cell .tc-chip.done{background:var(--ok)}
  .tc-more{font-size:10px;padding:0 2px}
  .tc-wd div{padding:4px 2px;text-align:center}
  .tc-title{font-size:16px}
}
/* week / day */
.tc-split{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:14px;align-items:start}
.tc-split.closed{grid-template-columns:minmax(0,1fr) auto}
@media (max-width:900px){.tc-split,.tc-split.closed{grid-template-columns:minmax(0,1fr)}}
.tc-main{min-width:0}
.tc-week{position:relative;max-height:min(70vh,${17 * CAL_HOUR + 80}px);overflow:auto;border:1px solid var(--line);border-radius:12px;background:var(--surface);overscroll-behavior:contain}
.tc-wk-head,.tc-wk-body{display:grid;grid-template-columns:52px repeat(var(--cols),minmax(92px,1fr));min-width:max-content}
.tc-week.one .tc-wk-head,.tc-week.one .tc-wk-body{grid-template-columns:52px minmax(0,1fr);min-width:0}
@media (min-width:700px){.tc-wk-head,.tc-wk-body{min-width:0;grid-template-columns:52px repeat(var(--cols),minmax(0,1fr))}}
.tc-wk-head{position:sticky;top:0;z-index:4;background:var(--surface);border-bottom:1px solid var(--line)}
.tc-gut{font-size:10.5px;color:var(--muted);padding:4px;display:flex;align-items:flex-start;justify-content:flex-end}
.tc-dh{display:flex;flex-direction:column;align-items:center;padding:6px 2px;border-left:1px solid var(--line);border-radius:0}
.tc-dh span{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.tc-dh b{font-size:16px;font-family:var(--f-display);width:30px;height:30px;display:grid;place-items:center;border-radius:999px}
.tc-dh.today b{background:var(--accent);color:var(--accent-ink)}
.tc-dh.sel{box-shadow:inset 0 -3px 0 var(--accent)}
.tc-adl{border-top:1px solid var(--line);align-items:center}
.tc-ad{border-left:1px solid var(--line);border-top:1px solid var(--line);padding:3px;display:flex;flex-direction:column;gap:2px;min-height:30px;min-width:0;max-height:96px;overflow-y:auto}
.tc-wk-body{position:relative}
.tc-hours{position:relative}
.tc-hours span{position:absolute;right:6px;transform:translateY(-50%);font-size:10.5px;color:var(--muted);font-family:var(--f-mono);white-space:nowrap}
.tc-col{position:relative;border-left:1px solid var(--line);background-image:repeating-linear-gradient(to bottom,var(--line) 0 1px,transparent 1px ${CAL_HOUR / 2}px,color-mix(in srgb,var(--line) 45%,transparent) ${CAL_HOUR / 2}px ${CAL_HOUR / 2 + 1}px,transparent ${CAL_HOUR / 2 + 1}px ${CAL_HOUR}px);min-width:0}
.tc-col.today{background-color:color-mix(in srgb,var(--accent-soft) 40%,transparent)}
.tc-block{position:absolute;z-index:1;display:flex;flex-direction:column;overflow:hidden;padding:3px 6px 6px;border-radius:6px;font-size:12px;line-height:1.25;touch-action:none;
  background:color-mix(in srgb,var(--tc-c) 20%,var(--surface));border:1px solid color-mix(in srgb,var(--tc-c) 45%,var(--line));border-left:3px solid var(--tc-c);cursor:grab}
.tc-block:hover{z-index:2;box-shadow:var(--shadow)}
.tc-block.sel{outline:2px solid var(--accent);outline-offset:1px;z-index:2}
.tc-block.dragging{opacity:.85;z-index:5;cursor:grabbing;box-shadow:var(--shadow)}
.tc-block.ghost{cursor:pointer;touch-action:auto;border:1px dashed var(--tc-c);border-left:3px dashed var(--tc-c)}
.tc-bt{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tc-bm{font-size:10.5px;color:var(--muted);font-family:var(--f-mono);white-space:nowrap}
.tc-block.short{flex-direction:row;gap:6px;align-items:center;padding-top:0;padding-bottom:0}
.tc-block.short .tc-bm{order:-1}
.tc-resize{position:absolute;left:0;right:0;bottom:0;height:7px;cursor:ns-resize}
.tc-resize::after{content:"";position:absolute;left:50%;bottom:2px;width:18px;margin-left:-9px;height:2px;border-radius:2px;background:var(--tc-c);opacity:.6}
div.tc-due{position:absolute;left:0;right:0;z-index:3;height:0;border-top:2px solid var(--tc-c);pointer-events:none}
div.tc-due.ghost{border-top-style:dashed;opacity:.62}
.tc-flag{pointer-events:auto;position:absolute;right:2px;top:-9px;max-width:calc(100% - 4px);display:flex;align-items:center;gap:3px;font-size:10.5px;line-height:16px;padding:0 5px;border-radius:4px;background:var(--tc-c);color:var(--surface);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
div.tc-due.ghost .tc-flag{background:var(--surface);color:var(--tc-c);border:1px dashed var(--tc-c)}
.tc-off{position:absolute;left:0;right:0;background:color-mix(in srgb,var(--fg) 6%,transparent);pointer-events:none;z-index:0}
.tc-lunch{position:absolute;left:0;right:0;pointer-events:none;z-index:0;background:repeating-linear-gradient(45deg,color-mix(in srgb,var(--p2) 14%,transparent) 0 6px,transparent 6px 12px);border-top:1px dashed var(--p2);border-bottom:1px dashed var(--p2)}
.tc-lunch span{font-size:10px;color:var(--muted);padding:0 4px}
.tc-cap{text-transform:none!important;letter-spacing:0!important;font-size:10px;color:var(--muted);font-family:var(--f-mono);white-space:nowrap;margin-top:2px}
.tc-cap.over{color:var(--p1);font-weight:700}
.tc-flowb{cursor:pointer;opacity:.85!important}
.tc-pin{position:absolute;right:3px;top:2px;font:inherit;font-size:10.5px;padding:0 6px;border-radius:5px;border:1px solid var(--tc-c);background:var(--surface);color:var(--fg);cursor:pointer;z-index:2}
.tc-now{position:absolute;left:-1px;right:0;height:2px;background:var(--p1);z-index:4;pointer-events:none}
.tc-now::before{content:"";position:absolute;left:-4px;top:-3px;width:8px;height:8px;border-radius:50%;background:var(--p1)}
/* plan panel */
.tc-plan{border:1px solid var(--line);border-radius:12px;background:var(--surface);padding:10px;max-height:min(70vh,${17 * CAL_HOUR + 80}px);overflow-y:auto;min-width:0}
.tc-plan.closed{padding:0;border:0;background:none}
.tc-plan-h{display:flex;align-items:center;justify-content:space-between;gap:8px}
.tc-plan-sub{font-size:12px;margin:4px 0 8px}
.tc-plan-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.tc-pi{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;align-items:center;padding:7px 8px;border-radius:8px;background:var(--surface-2);border-left:3px solid var(--tc-c);cursor:grab}
.tc-pt{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0}
.tc-pm{grid-column:1;font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:3px;flex-wrap:wrap}
.tc-pi .btn{grid-row:1 / span 2;grid-column:2}
/* schedule */
.tc-agenda{display:flex;flex-direction:column;gap:10px}
.tc-ag-day h3{font-family:var(--f-display);font-size:15px;margin:6px 0 6px}
.tc-ag-day.today h3{color:var(--accent)}
.tc-ag{display:grid;grid-template-columns:118px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;padding:8px 10px;border-radius:8px;border-left:3px solid var(--tc-c);background:var(--surface)}
.tc-ag+.tc-ag{margin-top:4px}
.tc-ag:hover{background:var(--surface-2)}
.tc-ag-t{font-size:12px;color:var(--muted)}
.tc-ag-n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tc-ag-k{font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:3px;white-space:nowrap}
.tc-ag.ghost{border:1px dashed var(--tc-c);border-left:3px dashed var(--tc-c)}
.tc-gap{font-size:12.5px;color:var(--muted);padding:6px 10px;border:1px dashed var(--line);border-radius:8px}
@media (max-width:560px){.tc-ag{grid-template-columns:minmax(0,1fr) auto;gap:2px 8px}.tc-ag-t{grid-column:1 / -1}}
.tcal :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
`);
// The styles of this file's markup, loaded with it (start-up CSS in js/projects/project-pages.js, js/settings/look-presets.js until 2026-12).
addStyle(`
  .tb td.tc-done,.tb th.tc-done{width:40px}
  .tc-plan-more{margin:6px 0 0}
`);
