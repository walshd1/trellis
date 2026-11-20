/* Trellis planning views, boards and reports (gap closers from docs/benchmarks/FULL-*.md, round 2).
 * Super Productivity is MIT (behaviour only here; no code copied). Vikunja is AGPL-3.0: behaviour from its user docs only.
 * Todoist, TickTick, Things: public documentation / product knowledge only.
 *   1. Filters popover in Today, Upcoming and project pages (Todoist per-view filter), "Save as view" (SP list-layout board).
 *   2. Board layout for Today and Upcoming (Todoist): day columns, drag between days.
 *   3. Planner (SP): side-by-side day columns, an Unplanned tray, capacity and a free-time line; free-time line in the
 *      calendar's Plan panel; keyboard: arrows / J K between cards and columns, Ctrl+Shift+←/→ moves a card a day.
 *   4. Calendar subscriptions by iCal URL (or .ics file) in every build: events show in Calendar, Today, Upcoming,
 *      Planner, and take time out of capacity / free time.
 *   5. Boards (SP): more panel rules (estimate, time spent, due range, backlog, parent only), list layout, keyboard.
 *   6. Metrics: impact/energy trend charts (Progress), a summary report builder with copy/share (TickTick Summary,
 *      SP share), celebration when finishing the day, export buttons on worklog month/week rows.
 *   7. Focus page: editable notes of the linked task, ambient sounds (WebAudio); time tracking off switch; Domina mode.
 *   8. Project pages: calendar layout, note lists and task ↔ note conversion (TickTick).
 *   9. Drag to reorder rows in every list (Todoist), pin a task to the top of its list (TickTick).
 *  10. Kanban: drag bucket headers to reorder (Vikunja). 11. Attachment previews: video, PDF, image zoom (Vikunja).
 *  12. Point-and-click filter builder in the saved filter dialog (TickTick). 13. Logbook timing and app badge (Things).
 * Plugs in through ROUTES / BODY wrappers / ACT / AFTER / NAV_EXTRA / SETTINGS_SECTIONS / DRAWER_SECTIONS / ROW_META /
 * COMPLETE_HOOKS and a few wrapped globals (filterState, activeFilterCount, areaFiltered, routeMeta, openModal,
 * renderDrawer, calCapHTML, taskMenuExtrasHTML, runTaskMenuExtra, spStart). */
"use strict";
(function () {
  const VT = (k, fb, v) => (typeof LX === "function" ? LX("vx." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = window.VX = { spoken: [], celebrations: 0, badge: [], sound: null };
  const icn = (name, fb) => ic(ICONS[name] ? name : fb || "list");
  Object.assign(ICONS, Object.assign({
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
    zoom: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M11 8v6M8 11h6"/>',
    sound: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  }, ICONS));
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "vx-ics": "calendar", "vx-track": "time", "vx-logbook": "general", "vx-badge": "appearance" });
  const fmtM = m => { m = Math.max(0, Math.round(m || 0)); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`; };
  const hm = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; };
  const minOf = s => (s && hasTime(s) ? +s.slice(11, 13) * 60 + +s.slice(14, 16) : null);
  const dayName = d => parseYmd(d).toLocaleDateString(undefined, { weekday: "short" });
  const dayShort = d => parseYmd(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const typing = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "") || el.isContentEditable);
  const spentMin = t => (typeof SP !== "undefined" && SP.tsdOf ? SP.sumTsd(SP.tsdOf(t)) / 60 : t.timeSpent || 0);
  const leftMin = t => Math.max(0, (t.estimate || 0) - spentMin(t));
  const curRoute = () => (S.search ? "search" : String(S.route || ""));
  const copyText = (txt, msg) => Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(txt)).then(() => toast(msg), () => toast(VT("copyFail", "Couldn't copy. Select the text and copy it yourself.")));
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  /* ======================================================================
     0. Shared: cards, day columns, planning a task on a day
     ====================================================================== */
  function cardHTML(t, o = {}) {
    const tm = minOf(t.start) != null && dateOf(t.start) === o.day ? minOf(t.start) : minOf(t.due) != null && dateOf(t.due) === o.day ? minOf(t.due) : null;
    const meta = typeof rowMeta === "function" ? rowMeta(t, { noProject: !!o.noProject }).slice(0, 3).join("") : "";
    return `<div class="vx-card kcard ${isDoneStatus(t) ? "is-done" : ""}" data-act="open" data-id="${t.id}" data-board-card="${t.id}" tabindex="0" draggable="true" data-vx-card="${t.id}" aria-label="${esc(t.title || "Untitled")}">
      <button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="${esc(isDoneStatus(t) ? VT("reopen", "Mark not done") : VT("complete", "Complete"))}">${ic("check")}</button>
      <div class="row-main"><div class="row-title">${tm != null ? `<span class="mono vx-tm">${esc(fmtTime(`${pad(Math.floor(tm / 60))}:${pad(tm % 60)}`))}</span> ` : ""}${t.pinned ? `<span class="vx-pinic" title="${esc(VT("pinned", "Pinned"))}">${icn("pin")}</span>` : ""}${esc(t.title) || "<em>Untitled</em>"}</div>${meta ? `<div class="row-meta">${meta}</div>` : ""}</div></div>`;
  }
  function eventsOn(d) {
    try { const list = typeof listCalEvents === "function" ? listCalEvents(d, d) : []; return typeof calEventsOn === "function" ? calEventsOn(d, list) : []; } catch (e) { return []; }
  }
  const evChip = (e, d) => { const allDay = e.allDay || String(e.start).length === 10; const tm = allDay ? VT("allDay", "All day") : String(e.start).slice(0, 10) === d ? fmtTime(String(e.start).slice(11, 16)) : VT("continues", "Continues"); return `<div class="vx-ev" role="listitem" title="${esc(`${tm} · ${e.title} (${e.source || "Calendar"})`)}">${ic("cal")}<span class="mono">${esc(tm)}</span><span class="vx-ev-t">${esc(e.title)}</span></div>`; };
  /** One day column. o: {cap, title, tray, empty} */
  function dayColHTML(d, tasks, o = {}) {
    const T = today(); const evs = o.tray || d == null ? [] : eventsOn(d);
    const head = o.title || (d === T ? VT("today", "Today") : d === addDays(T, 1) ? VT("tomorrow", "Tomorrow") : dayName(d));
    return `<section class="vx-col ${d === T ? "is-today" : ""} ${o.cls || ""}" data-vx-col data-vx-day="${d == null ? "" : d}" ${o.noDrop ? 'data-vx-nodrop="1"' : ""} aria-label="${esc(head + (d && !o.title ? " " + dayShort(d) : ""))}">
      <header class="vx-col-h"><b>${esc(head)}</b>${d && !o.title ? `<span class="muted">${esc(dayShort(d))}</span>` : ""}<span class="sp"></span><span class="n">${tasks.length}</span></header>
      ${o.cap ? capLineHTML(d, tasks, o.tray) : ""}
      <div class="vx-col-b" role="list">${evs.length ? `<div class="vx-evs" role="list">${evs.map(e => evChip(e, d)).join("")}</div>` : ""}${tasks.map(t => cardHTML(t, { day: d })).join("") || `<p class="muted vx-empty">${esc(o.empty || VT("dropHere", "Nothing planned. Drop a task here."))}</p>`}</div></section>`;
  }
  /** Plan task on day d (null → unplan). Keeps a time of day; planned date when it has one (or none at all), else the due date. */
  function planOn(t, d) {
    if (!t) return false;
    const prev = { planned: t.planned || null, due: t.due || null, myDay: t.myDay || null, status: t.status };
    if (d == null) { if (!t.planned && !t.myDay) { toast(VT("cantUnplan", "This task's day comes from its due date. Clear the due date in its details.")); return false; } updateTask(t.id, { planned: null, myDay: null }); }
    else if ((t.planned || t.due) && typeof moveToDay === "function" && moveToDay(t, d)) { fixDeadline(t.id, d); return true; }
    else { if (dateOf(t.planned || "") === d || (!t.planned && t.due && dateOf(t.due) === d)) return false; updateTask(t.id, Object.assign({ planned: d + (t.planned && hasTime(t.planned) ? t.planned.slice(10) : "") }, t.status === "inbox" ? { status: "next" } : {})); fixDeadline(t.id, d); }
    toast(d ? VT("plannedOn", "Planned “{title}” for {when}", { title: t.title.slice(0, 40), when: fmtDate(d).toLowerCase() }) : VT("unplannedT", "Moved “{title}” back to Unplanned", { title: t.title.slice(0, 40) }), () => updateTask(t.id, prev));
    return true;
  }
  /** A planned day after the deadline still shows on the deadline (Engine.plannedDay): move the deadline along. */
  function fixDeadline(id, d) { const x = S.tasks[id]; if (x && x.due && dateOf(x.due) < d && typeof upcomingDay === "function" && upcomingDay(x, today()) !== d) updateTask(id, { due: d + String(x.due).slice(10) }); }
  W.planOn = planOn;
  // drag & drop of cards between day columns (planner, Today/Upcoming boards, project calendar)
  let dragCard = null;
  document.addEventListener("dragstart", e => {
    const c = e.target.closest && e.target.closest("[data-vx-card]"); if (!c) return;
    dragCard = c.dataset.vxCard; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dragCard); e.dataTransfer.setData("application/x-trellis-task", dragCard); } catch (err) {}
    S.dragging = true;
  });
  document.addEventListener("dragover", e => { if (!dragCard) return; const col = e.target.closest && e.target.closest("[data-vx-col]"); $all(".vx-over").forEach(x => x !== col && x.classList.remove("vx-over")); if (!col || col.dataset.vxNodrop) return; e.preventDefault(); col.classList.add("vx-over"); });
  document.addEventListener("drop", e => {
    if (!dragCard) return; const col = e.target.closest && e.target.closest("[data-vx-col]"); const id = dragCard; dragCard = null; S.dragging = false; $all(".vx-over").forEach(x => x.classList.remove("vx-over"));
    if (!col || col.dataset.vxNodrop) { scheduleRender(); return; }
    e.preventDefault(); e.stopPropagation(); planOn(S.tasks[id], col.dataset.vxDay || null); scheduleRender();
  });
  document.addEventListener("dragend", () => { if (dragCard) { dragCard = null; S.dragging = false; $all(".vx-over").forEach(x => x.classList.remove("vx-over")); scheduleRender(); } });

  /* ---------- free time and capacity (work hours, timed tasks, calendar events) ---------- */
  const workHours = () => (typeof calWH === "function" ? calWH() : Object.assign({ enabled: true, start: "09:00", end: "17:00", lunch: false }, S.settings.workHours || {}));
  function merge(iv) { const s = iv.filter(x => x[1] > x[0]).sort((a, b) => a[0] - b[0]); const out = []; s.forEach(x => { const l = out[out.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else out.push(x.slice()); }); return out; }
  const overlap = (iv, a, b) => merge(iv).reduce((n, x) => n + Math.max(0, Math.min(b, x[1]) - Math.max(a, x[0])), 0);
  function eventIntervals(d) {
    return eventsOn(d).filter(e => !(e.allDay || String(e.start).length === 10)).map(e => {
      const s = String(e.start).slice(0, 10) < d ? 0 : minOf(e.start); const en = !e.end ? s + 60 : String(e.end).slice(0, 10) > d ? 1440 : minOf(e.end);
      return [s, en == null ? s + 60 : en];
    });
  }
  function taskIntervals(d) {
    if (typeof calItems === "function") { try { return calItems(d, d).filter(i => i.kind === "block" && !i.ghost).map(i => [i.min, i.min + i.dur]); } catch (e) {} }
    return all().filter(t => isOpen(t) && t.start && hasTime(t.start) && dateOf(t.start) === d).map(t => { const m = minOf(t.start); return [m, m + Math.max(15, t.estimate || 30)]; });
  }
  /** {total, free, events, tasks} minutes inside the work window of day d (today: from now on). */
  function dayCapacity(d) {
    const w = workHours(); let a = hm(w.start), b = hm(w.end); if (a == null || b == null || b <= a || w.enabled === false) { a = 0; b = 0; }
    const T = today(); if (d === T) { const n = new Date(); a = Math.min(b, Math.max(a, n.getHours() * 60 + n.getMinutes())); } else if (d < T) a = b;
    const lunch = w.lunch && hm(w.lunchStart) != null && hm(w.lunchEnd) > hm(w.lunchStart) ? [[hm(w.lunchStart), hm(w.lunchEnd)]] : [];
    const total = Math.max(0, b - a - overlap(lunch, a, b));
    const ev = eventIntervals(d), tk = taskIntervals(d);
    const busy = overlap(ev.concat(tk).concat(lunch), a, b) - overlap(lunch, a, b);
    return { total, free: Math.max(0, total - busy), events: overlap(ev, a, b), tasks: overlap(tk, a, b) };
  }
  W.dayCapacity = dayCapacity;
  function capLineHTML(d, tasks, tray) {
    const T = today();
    if (tray) { const c = dayCapacity(T); return `<p class="vx-cap vx-free" role="status">${esc(VT("freeLeftToday", "Free time left today: {time}", { time: fmtM(c.free) }))}</p>`; }
    const c = dayCapacity(d); const planned = tasks.filter(t => !(t.start && hasTime(t.start))).reduce((n, t) => n + leftMin(t), 0);
    const over = planned > c.free; const pct = c.free ? Math.min(100, Math.round(planned / c.free * 100)) : planned ? 100 : 0;
    return `<div class="vx-cap ${over ? "over" : ""}" title="${esc(VT("capTitle", "Work hours left: {total}. Calendar events: {events}. Timed tasks: {tasks}.", { total: fmtM(c.total), events: fmtM(c.events), tasks: fmtM(c.tasks) }))}"><span>${esc(VT("capPlanned", "Planned {planned}", { planned: fmtM(planned) }))}</span><span class="vx-free">${esc(over ? VT("capOver", "Over by {time}", { time: fmtM(planned - c.free) }) : VT("capFree", "Free time {time}", { time: fmtM(c.free - planned) }))}</span><i class="vx-bar" aria-hidden="true"><b style="width:${pct}%"></b></i></div>`;
  }

  /* ======================================================================
     1. Filters popover in Today, Upcoming and project pages (Todoist 43); Save as view (SP-B05)
     ====================================================================== */
  const isVx = s => /^vx-/.test(String(s || ""));
  const vxScope = (route = curRoute()) => route === "today" ? "vx-today" : route === "upcoming" ? "vx-upcoming" : route.startsWith("project-") ? "vx-project" : null;
  if (typeof filterState === "function") {
    const oFS = filterState;
    filterState = function (scope) {
      if (!isVx(scope)) return oFS.apply(this, arguments);
      S.ui.vxF = S.ui.vxF || {};
      return (S.ui.vxF[scope] = Object.assign({ ctx: [], ctxMode: "any", noContext: false, tags: [], energy: null, time: null, project: "", area: "", due: "", prio: [], assignee: "", q: "" }, S.ui.vxF[scope] || {}));
    };
  }
  if (typeof activeFilterCount === "function") { const oAC = activeFilterCount; activeFilterCount = function (scope) { const n = oAC.apply(this, arguments); return isVx(scope) ? n + (filterState(scope).assignee ? 1 : 0) : n; }; }
  function applyVx(list, scope) {
    if (!scope || !activeFilterCount(scope)) return list;
    const f = filterState(scope); let out = applyNextFilters(list, f);
    if (f.assignee) out = out.filter(t => [].concat(t.assignees || [], t.assignee || []).some(n => String(n).toLowerCase() === f.assignee.toLowerCase()));
    return out;
  }
  W.applyVx = applyVx;
  /** Run fn with areaFiltered narrowed by the view's filters (so every group and count of the original view honours them). */
  function withFilter(scope, fn) {
    if (!scope || !activeFilterCount(scope)) return fn();
    const o = areaFiltered; areaFiltered = function (list) { return applyVx(o.apply(this, arguments), scope); };
    try { return fn(); } finally { areaFiltered = o; }
  }
  const people = () => [...new Set((S.settings.people || []).map(p => p.name).concat(all().map(t => t.assignee).filter(Boolean)))].sort();
  function filterPopHTML(scope) {
    const f = filterState(scope); const ppl = people();
    const due = `<div class="fp-sec"><div class="fp-h">${esc(VT("fDue", "Date"))}</div><div class="fp-chips">${[["overdue", VT("fOverdue", "Overdue")], ["today", VT("today", "Today")], ["week", VT("fWeek", "This week")], ["none", VT("fNoDate", "No due date")]].map(([v, l]) => `<button type="button" class="chip btnchip ${f.due === v ? "on" : ""}" data-act="f-due" data-v="${v}" aria-pressed="${f.due === v}">${esc(l)}</button>`).join("")}</div></div>`;
    const who = ppl.length ? `<div class="fp-sec"><label class="lbl">${esc(VT("fAssignee", "Assignee"))}<select class="ctl sm" data-act-change="vx-f-assignee"><option value="">${esc(VT("fAnyone", "Anyone"))}</option>${ppl.map(p => `<option value="${esc(p)}" ${f.assignee === p ? "selected" : ""}>${esc(p)}</option>`).join("")}</select></label></div>` : "";
    const save = `<div class="fp-sec"><button type="button" class="btn sm" data-act="vx-save-view">${icn("kanban")}${esc(VT("saveView", "Save as view"))}</button><span class="muted vx-hint">${esc(VT("saveViewSub", "Makes a board in list layout from these filters."))}</span></div>`;
    return filtersPopHTML(scope, { bottom: due + who + save });
  }
  ACT["vx-f-assignee"] = el => { filterState(scopeOf(el)).assignee = el.value; filtersChanged(); };
  ACT["vx-save-view"] = el => {
    const scope = scopeOf(el); const f = filterState(scope); const r = curRoute();
    const pid = r.startsWith("project-") ? r.slice(8) : f.project && f.project !== "__none" ? f.project : null;
    const m = routeMeta(r); const name = (m && m.title) || VT("view", "View");
    const panel = { id: newId(), title: name, includeTags: (f.tags || []).filter(x => x.mode === "in").map(x => x.v), tagMode: "all", excludeTags: (f.tags || []).filter(x => x.mode === "out").map(x => x.v), projectId: pid, done: "no",
      scheduled: f.due === "none" ? "no" : r === "today" || r === "upcoming" ? "yes" : "any", priority: (f.prio || []).length === 1 ? f.prio[0] : null, dueRange: f.due && f.due !== "none" ? f.due : r === "today" ? "today" : "" };
    const b = { id: newId(), title: VT("viewName", "{name} view", { name }), layout: "list", panels: [panel] };
    S.settings.boards = (S.settings.boards || []).concat([b]); saveSettings(); S.ui.fpop = null; toast(VT("viewSaved", "Saved as a view in Boards")); go("board-" + b.id);
  };
  const layoutOf = route => lpGet("vxLayout:" + route, "list");
  ACT["vx-layout"] = (el, e, c) => { lpSet("vxLayout:" + curRoute(), c.v === "list" ? null : c.v); renderBody(); };
  function barHTML(route, extra = "") {
    const sc = vxScope(route); const lay = layoutOf(route);
    const seg = route === "today" || route === "upcoming" ? `<span class="seg sm" role="group" aria-label="${esc(VT("layout", "Layout"))}">${[["list", VT("list", "List"), "list"], ["board", VT("board", "Board"), "kanban"]].map(([v, l, i]) => `<button type="button" class="${lay === v ? "on" : ""}" data-act="vx-layout" data-v="${v}" aria-pressed="${lay === v}">${icn(i)}${esc(l)}</button>`).join("")}</span>` : "";
    return `<div class="filters listbar vx-bar" data-vx-bar>${sc ? filterPopHTML(sc) : ""}${seg}${extra}</div>`;
  }

  /* ======================================================================
     2. Today and Upcoming: filters + board layout (Todoist 43, 128)
     ====================================================================== */
  function todaySets(scope) {
    return withFilter(scope, () => {
      const T = today(); const eve = typeof eveningList === "function" ? eveningList() : []; const notEve = t => !eve.includes(t);
      const ts = heldOut(areaFiltered(all()).filter(t => t.due && dateOf(t.due) <= T && !["someday", "reference"].includes(t.status)));
      const pod = (typeof plannedOverdueTasks === "function" ? plannedOverdueTasks() : []).filter(notEve);
      const plan = (typeof plannedTodayList === "function" ? plannedTodayList() : []).filter(t => notEve(t) && !pod.includes(t));
      const over = ts.filter(t => isOpen(t) && dateOf(t.due) < T && notEve(t)).concat(pod).sort(byDefault);
      const tod = ts.filter(t => isOpen(t) && dateOf(t.due) === T && notEve(t)).sort((a, b) => (a.due || "").localeCompare(b.due || "") || byDefault(a, b));
      return { over, tod, plan, eve };
    });
  }
  W.todaySets = todaySets;
  if (BODY.today) {
    const oT = BODY.today;
    BODY.today = function (m) {
      const bar = barHTML("today");
      if (layoutOf("today") !== "board") return bar + withFilter("vx-today", () => oT.call(this, m));
      const s = todaySets("vx-today"); const T = today();
      let cols = "";
      if (s.over.length) cols += dayColHTML(T, s.over, { title: VT("overdue", "Overdue"), cls: "overdue", noDrop: true, empty: "" });
      cols += dayColHTML(T, s.tod.concat(s.plan), { cap: true, empty: VT("nothingToday", "Nothing for today. Drop a task here.") });
      if (s.eve.length) cols += dayColHTML(T, s.eve, { title: VT("evening", "This Evening"), noDrop: true });
      return bar + `<div class="vx-cols-wrap"><div class="vx-cols" data-vx-cols>${cols}</div></div>`;
    };
  }
  if (BODY.upcoming) {
    const oU = BODY.upcoming;
    BODY.upcoming = function (m) {
      const bar = barHTML("upcoming");
      if (layoutOf("upcoming") !== "board") return bar + withFilter("vx-upcoming", () => oU.call(this, m));
      return bar + withFilter("vx-upcoming", () => {
        const u = S.ui.upcoming || { days: 7 }; const T = today(); const rs = (typeof upRange === "function" && upRange()) || { from: T, to: addDays(T, u.days || 7) };
        const ts = heldOut(areaFiltered(all()).filter(isOpen).filter(t => t.status !== "reference"));
        const upDay = t => (typeof upcomingDay === "function" ? upcomingDay(t, T) : t.due ? dateOf(t.due) : null);
        let cols = "";
        if (u.overdue) cols += dayColHTML(T, ts.filter(t => (t.due && dateOf(t.due) < T) || (typeof isPlannedOverdue === "function" && isPlannedOverdue(t))).sort(byDefault), { title: VT("overdue", "Overdue"), cls: "overdue", noDrop: true, empty: "" });
        for (let d = rs.from, n = 0; d <= rs.to && n < 62; d = addDays(d, 1), n++) cols += dayColHTML(d, ts.filter(t => upDay(t) === d).sort((a, b) => (a.due || "").localeCompare(b.due || "") || byDefault(a, b)), { cap: true });
        if (u.undated) cols += dayColHTML(null, ts.filter(t => !t.due && !t.planned).sort(byDefault), { title: VT("noDate", "No date"), tray: true });
        return `<div class="vx-cols-wrap"><div class="vx-cols" data-vx-cols>${cols}</div></div>`;
      });
    };
  }

  /* ======================================================================
     3. Planner (SP-P01, SP-P08, SP-P12)
     ====================================================================== */
  ROUTES.push(route => route === "planner" ? { kind: "vx-planner", title: VT("planner", "Planner"), sub: VT("plannerSub", "The coming days side by side. Drag tasks between days or from Unplanned; capacity counts your work hours and calendar events."), wide: true,
    get defaults() { return { status: "next", planned: (S.ui.vxPl && S.ui.vxPl.from) || today() }; }, placeholder: VT("plannerPh", "Add a task planned for the first day shown") } : null);
  NAV_EXTRA.push({ group: "more", route: "planner", label: VT("planner", "Planner"), icon: "cal" });
  NAV_EXTRA.push({ group: "more", route: "summary", label: VT("summary", "Summary"), icon: "chart" });
  const plState = () => (S.ui.vxPl = S.ui.vxPl || { from: today(), n: lpGet("vxPlN", 5) });
  function plannerDayTasks(d) {
    const T = today();
    if (d === T) { const s = todaySets(null); return [...new Set(s.over.concat(s.tod, s.plan, s.eve))]; }
    const ts = heldOut(areaFiltered(all()).filter(isOpen).filter(t => !["reference", "someday"].includes(t.status)));
    return ts.filter(t => (typeof upcomingDay === "function" ? upcomingDay(t, T) : t.due && dateOf(t.due)) === d).sort((a, b) => (minOf(a.start) ?? 9999) - (minOf(b.start) ?? 9999) || byDefault(a, b));
  }
  function trayTasks() {
    const c = ctx(); const later = Engine.laterMap(S.projects, all());
    return Engine.sortNext(areaFiltered(all()).filter(t => Engine.isAvailable(t, c, later) && !t.due && !t.planned && !t.myDay && !(t.start && dateOf(t.start) >= today())), c, S.settings.priorities).slice(0, 60);
  }
  W.trayTasks = trayTasks;
  BODY["vx-planner"] = () => {
    const st = plState(); const T = today(); if (st.from < T) st.from = T;
    const days = Array.from({ length: st.n }, (_, i) => addDays(st.from, i));
    const bar = `<div class="filters vx-bar vx-pl-bar"><button class="icon-btn" data-act="vx-pl-nav" data-v="-1" aria-label="${esc(VT("prevDays", "Earlier days"))}">‹</button><button class="btn sm" data-act="vx-pl-nav" data-v="0">${esc(VT("today", "Today"))}</button><button class="icon-btn" data-act="vx-pl-nav" data-v="1" aria-label="${esc(VT("nextDays", "Later days"))}">›</button>
      <label class="lbl">${esc(VT("days", "Days"))}<select class="ctl sm" data-act-change="vx-pl-n">${[3, 5, 7, 14].map(n => `<option value="${n}" ${st.n === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <span class="muted vx-hint">${esc(VT("plannerKeys", "Arrow keys or J/K move between cards, Ctrl+Shift+←/→ moves a card a day."))}</span></div>`;
    const cols = dayColHTML(null, trayTasks(), { title: VT("unplanned", "Unplanned"), tray: true, cap: true, cls: "vx-tray", empty: VT("trayEmpty", "No unplanned next actions.") }) + days.map(d => dayColHTML(d, plannerDayTasks(d), { cap: true })).join("");
    return bar + `<div class="vx-cols-wrap"><div class="vx-cols" data-vx-cols>${cols}</div></div>`;
  };
  ACT["vx-pl-nav"] = (el, e, c) => { const st = plState(); const v = +c.v; st.from = !v ? today() : addDays(st.from, v * st.n); if (st.from < today()) st.from = today(); renderBody(); };
  ACT["vx-pl-n"] = el => { const st = plState(); st.n = +el.value || 5; lpSet("vxPlN", st.n); renderBody(); };
  // Calendar Plan panel (Day/Week): a free-time line for the selected day (SP schedule "time left").
  AFTER.push(m => {
    if (!m || m.kind !== "calendar") return;
    const sub = $1("#calPlan .tc-plan-sub"); if (!sub || $1("#calPlan .vx-free")) return;
    const d = typeof calDay === "function" ? calDay() : today(); const c = dayCapacity(d);
    sub.insertAdjacentHTML("afterend", `<p class="vx-cap vx-free tc-plan-sub" role="status">${esc(d === today() ? VT("freeLeftToday", "Free time left today: {time}", { time: fmtM(c.free) }) : VT("freeOn", "Free time on {day}: {time}", { day: fmtDate(d), time: fmtM(c.free) }))}${c.events ? ` <span class="muted">${esc(VT("eventsTake", "(calendar events take {time})", { time: fmtM(c.events) }))}</span>` : ""}</p>`);
  });

  /* ---------- keyboard on cards (planner, boards, kanban, project calendar) ---------- */
  const CARD = "[data-board-card]";
  const COLS = "[data-vx-col], .sp-panel, .kb-col:not(.kb-new):not(.collapsed), .vx-lrow";
  AFTER.push(m => {
    $all("#viewBody .kb-card, #viewBody [data-sp-card]").forEach(c => { c.setAttribute("data-board-card", c.dataset.kbCard || c.dataset.spCard || c.dataset.id); if (!c.hasAttribute("tabindex")) c.tabIndex = 0; });
    const rf = S._vxRefocus; if (rf && Date.now() < rf.until) { const el = $1(`#viewBody [data-board-card="${rf.id}"]`); if (el && document.activeElement !== el) el.focus(); } else S._vxRefocus = null;
  });
  function cardGrid() { return $all(COLS, $1("#viewBody")).map(col => ({ col, cards: $all(CARD, col) })).filter(x => x.cards.length || x.col.matches("[data-vx-col]")); }
  window.addEventListener("keydown", e => {
    if (e.defaultPrevented || e.isComposing || typing(e.target) || !$1("#modalWrap").hidden || e.metaKey) return;
    const k = e.key; const cur = document.activeElement && document.activeElement.closest ? document.activeElement.closest(CARD) : null;
    const nav = { ArrowDown: "d", j: "d", ArrowUp: "u", k: "u", ArrowRight: "r", l: "r", ArrowLeft: "l", h: "l" }[k];
    if (e.ctrlKey && e.shiftKey && cur && (k === "ArrowRight" || k === "ArrowLeft")) { // move the card a day
      const col = cur.closest("[data-vx-col]"); if (!col || col.dataset.vxNodrop && !col.dataset.vxDay) return;
      const t = S.tasks[cur.dataset.boardCard]; if (!t) return;
      const T = today(); const from = col.dataset.vxDay || null;
      const to = from ? addDays(from, k === "ArrowRight" ? 1 : -1) : k === "ArrowRight" ? ((S.ui.vxPl && S.ui.vxPl.from) || T) : null;
      e.preventDefault(); e.stopImmediatePropagation(); if (to && to < T && !curRoute().startsWith("project-")) { toast(VT("noPast", "Tasks can't be planned in the past.")); return; }
      S._vxRefocus = { id: t.id, until: Date.now() + 1500 }; if (planOn(t, to)) render(); return;
    }
    if (e.ctrlKey || e.altKey || e.shiftKey) return;
    if (cur && (k === "Enter" || k === " ")) { e.preventDefault(); e.stopImmediatePropagation(); openDrawer(cur.dataset.boardCard); return; }
    if (!nav) return;
    const grid = cardGrid(); if (!grid.some(g => g.cards.length)) return;
    if (!cur) { if ($1("#viewBody .row[data-id]") && !$1("#viewBody [data-vx-cols], #viewBody .sp-board, #viewBody .kb")) return; const first = grid.find(g => g.cards.length); e.preventDefault(); e.stopImmediatePropagation(); first.cards[0].focus(); return; }
    const ci = grid.findIndex(g => g.cards.includes(cur)); if (ci < 0) return; const ri = grid[ci].cards.indexOf(cur);
    let tgt = null;
    if (nav === "d") tgt = grid[ci].cards[ri + 1]; else if (nav === "u") tgt = grid[ci].cards[ri - 1];
    else { const step = nav === "r" ? 1 : -1; for (let j = ci + step; j >= 0 && j < grid.length; j += step) if (grid[j].cards.length) { tgt = grid[j].cards[Math.min(ri, grid[j].cards.length - 1)]; break; } }
    e.preventDefault(); e.stopImmediatePropagation(); if (tgt) { tgt.focus(); tgt.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  }, true);

  /* ======================================================================
     4. Calendar subscriptions by iCal URL / .ics file (SP-P11, Things 6)
     ====================================================================== */
  const ICS_KEY = "trellis-vx-ics-v1";
  let icsCache = lsGet(ICS_KEY, {});
  const feeds = () => (S.settings.vxIcs = S.settings.vxIcs || []);
  const p2 = n => String(n).padStart(2, "0");
  const locStr = (dt, timed) => `${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}` + (timed ? `T${p2(dt.getHours())}:${p2(dt.getMinutes())}` : "");
  const toDt = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), s.length > 10 ? +s.slice(11, 13) : 0, s.length > 10 ? +s.slice(14, 16) : 0);
  function icsTime(v, params) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(String(v || "").trim()); if (!m) return null;
    if (!m[4] || (params && params.VALUE === "DATE")) return `${m[1]}-${m[2]}-${m[3]}`;
    if (m[7]) return locStr(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))), true);
    return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`; // floating / TZID: wall-clock time
  }
  const unescIcs = s => String(s).replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
  function parseICS(text) {
    const lines = String(text || "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/); const out = []; let cur = null; let calColor = null;
    for (const ln of lines) {
      if (/^BEGIN:VEVENT/i.test(ln)) { cur = { exdates: [] }; continue; }
      if (/^END:VEVENT/i.test(ln)) { if (cur && cur.start && !/CANCELLED/i.test(cur.status || "")) out.push(cur); cur = null; continue; }
      if (!cur) { const cm = /^(?:X-APPLE-CALENDAR-COLOR|COLOR)(?:;[^:]*)?:\s*(#[0-9a-f]{6})/i.exec(ln); if (cm) calColor = cm[1]; continue; } // gx: feed colour (js/integrations-extra.js)
      const i = ln.indexOf(":"); if (i < 0) continue;
      const [name, ...ps] = ln.slice(0, i).split(";"); const val = ln.slice(i + 1); const params = {}; ps.forEach(p => { const j = p.indexOf("="); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1); });
      switch (name.toUpperCase()) {
        case "UID": cur.uid = val; break;
        case "SUMMARY": cur.title = unescIcs(val); break;
        case "DTSTART": cur.start = icsTime(val, params); break;
        case "DTEND": cur.end = icsTime(val, params); break;
        case "DURATION": { const d = /P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(val); if (d) cur.durMin = (+(d[1] || 0)) * 1440 + (+(d[2] || 0)) * 60 + (+(d[3] || 0)); break; }
        case "RRULE": cur.rrule = Object.fromEntries(val.split(";").map(kv => kv.split("=")).filter(x => x.length === 2).map(([a, b]) => [a.toUpperCase(), b])); break;
        case "EXDATE": val.split(",").forEach(v => { const t = icsTime(v, params); if (t) cur.exdates.push(t); }); break;
        case "STATUS": cur.status = val; break;
        case "CATEGORIES": cur.categories = (cur.categories || []).concat(val.split(/(?<!\\),/).map(x => unescIcs(x).trim()).filter(Boolean)); break; // gx: category calendars
        case "COLOR": case "X-FOSSIFY-COLOR": if (/^#[0-9a-f]{6}/i.test(val.trim())) cur.color = val.trim().slice(0, 7); break;
        case "LOCATION": cur.location = unescIcs(val); break;
        case "DESCRIPTION": cur.description = unescIcs(val).slice(0, 4000); break;
      }
    }
    if (calColor) out.forEach(e => { e.feedColor = calColor; });
    return out;
  }
  const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  /** Occurrences of parsed events between lo and hi (day strings, inclusive). */
  function expandICS(evs, lo, hi, source, feedIdArg) {
    const out = [];
    evs.forEach(ev => {
      const allDay = ev.start.length === 10; const s0 = toDt(ev.start);
      const durMs = ev.end ? toDt(ev.end) - s0 : (ev.durMin != null ? ev.durMin * 60000 : allDay ? 864e5 : 36e5);
      const emit = day => {
        const st = allDay ? day : day + ev.start.slice(10); if ((ev.exdates || []).some(x => x.slice(0, 10) === day)) return;
        const en = locStr(new Date(toDt(st).getTime() + durMs), !allDay);
        if (st.slice(0, 10) <= hi && en.slice(0, 10) >= lo) out.push({ id: (ev.uid || ev.title) + "@" + st, title: ev.title || "(no title)", start: st, end: en, allDay, source, feedId: feedIdArg || null, categories: ev.categories || null, color: ev.color || null, catColor: ev.categories && ev.color ? ev.color : null, feedColor: ev.feedColor || null, location: ev.location || "", description: ev.description || "" });
      };
      const r = ev.rrule; const d0 = ev.start.slice(0, 10);
      if (!r || !r.FREQ) { emit(d0); return; }
      const iv = Math.max(1, +r.INTERVAL || 1); const count = +r.COUNT || 0; const until = r.UNTIL ? (icsTime(r.UNTIL, {}) || "").slice(0, 10) : null;
      const byDay = r.BYDAY ? r.BYDAY.split(",").map(x => WD[x.slice(-2)]).filter(x => x != null) : null;
      const wk = d => Math.floor((toDt(d).getTime() - toDt(d0).getTime() + 4 * 864e5) / (7 * 864e5)); // weeks since start (rough, Monday-agnostic)
      let n = 0; const end = until && until < hi ? until : hi;
      for (let d = d0, i = 0; d <= end && i < 20000; d = addDays(d, 1), i++) {
        const dt = toDt(d), sd = toDt(d0); let ok = false;
        if (r.FREQ === "DAILY") ok = diffDays(d0, d) % iv === 0;
        else if (r.FREQ === "WEEKLY") ok = (byDay ? byDay.includes(dt.getDay()) : dt.getDay() === sd.getDay()) && Math.floor(diffDays(addDays(d0, -((sd.getDay() + 6) % 7)), d) / 7) % iv === 0;
        else if (r.FREQ === "MONTHLY") ok = dt.getDate() === sd.getDate() && ((dt.getFullYear() - sd.getFullYear()) * 12 + dt.getMonth() - sd.getMonth()) % iv === 0;
        else if (r.FREQ === "YEARLY") ok = dt.getDate() === sd.getDate() && dt.getMonth() === sd.getMonth() && (dt.getFullYear() - sd.getFullYear()) % iv === 0;
        if (!ok) continue; n++; if (count && n > count) break; emit(d); void wk;
      }
    });
    return out;
  }
  W.parseICS = parseICS; W.expandICS = expandICS;
  function vxOverlay(lo, hi) { const out = []; feeds().forEach(f => { const c = icsCache[f.id]; if (c && c.events) out.push(...expandICS(c.events, lo, hi, f.name || VT("calendar", "Calendar"), f.id)); }); return out; }
  Object.assign(vxOverlay, { id: "vx-ics", label: "Calendar subscriptions" });
  function syncOverlay() {
    const list = window.TRELLIS_CALENDAR_OVERLAYS = window.TRELLIS_CALENDAR_OVERLAYS || [];
    const i = list.indexOf(vxOverlay); const want = feeds().some(f => icsCache[f.id] && (icsCache[f.id].events || []).length);
    if (want && i < 0) list.push(vxOverlay); else if (!want && i >= 0) list.splice(i, 1);
    if (typeof calEventsDayHTML === "function") calEventsDayHTML.cache = null;
    scheduleRender();
  }
  const saveCache = () => { lsSet(ICS_KEY, icsCache); syncOverlay(); };
  function addFeedText(f, text) {
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error(VT("notIcs", "That isn't a calendar (.ics) file."));
    icsCache[f.id] = { fetchedAt: Date.now(), events: parseICS(text), error: "" }; saveCache();
  }
  W.addFeedText = (name, text) => { const f = { id: newId(), name, url: "" }; feeds().push(f); saveSettings(); addFeedText(f, text); return f; };
  async function refreshFeed(f) {
    if (!f.url) return;
    const url = String(f.url).trim().replace(/^webcal:\/\//i, "https://");
    try {
      // window.icsFetchText (js/wave6-data.js) falls back to the desktop shell / the user's sync server when CORS blocks it.
      if (typeof window.icsFetchText === "function") { addFeedText(f, await window.icsFetchText(url, f)); }
      else {
        const r = await fetch(url, { headers: { Accept: "text/calendar, text/plain, */*" } });
        if (!r.ok) throw new Error("HTTP " + r.status);
        addFeedText(f, await r.text());
      }
    } catch (e) {
      icsCache[f.id] = Object.assign({}, icsCache[f.id] || {}, { error: /HTTP|calendar/.test(e.message) ? e.message : VT("fetchFail", "Couldn't download it. The calendar's server may not allow browser requests, or this page can't reach other sites. Download the .ics file and use Import .ics file instead."), fetchedAt: Date.now() });
      saveCache();
    }
    if (curRoute().startsWith("settings") && typeof window.refreshSettings === "function") window.refreshSettings();
  }
  function refreshAll(force) { feeds().forEach(f => { const c = icsCache[f.id]; if (force || !c || Date.now() - (c.fetchedAt || 0) > 30 * 60000) refreshFeed(f); }); }
  SETTINGS_SECTIONS.push({ id: "vx-ics", title: () => VT("icsTitle", "Calendar subscriptions (iCal URL)"), html: () => {
    const fs = feeds();
    return `<p class="muted vx-note">${esc(VT("icsSub", "Subscribe to a calendar by its iCal URL (an .ics URL from Google, Outlook, iCloud, Fastmail…) or import an .ics file. Events show read-only in Calendar, Today, Upcoming and the Planner, and their time counts as busy in capacity and free time. Subscriptions refresh every 30 minutes while Trellis is open."))}</p>
      ${fs.map(f => { const c = icsCache[f.id] || {}; return `<div class="vx-feed"><b>${esc(f.name || VT("calendar", "Calendar"))}</b><span class="muted mono vx-feed-url">${esc(f.url ? f.url.replace(/^((?:https?|webcal):\/\/[^/]+).*/i, "$1/…") : VT("fromFile", "Imported file"))}</span>${c.error ? `<span class="chip warnchip">${esc(c.error)}</span>` : `<span class="muted">${esc(VT("nEvents", "{count, plural, one {# event} other {# events}}", { count: (c.events || []).length }))}</span>`}${f.url ? `<button type="button" class="btn sm" data-act="vx-ics-refresh" data-v="${esc(f.id)}">${esc(VT("refresh", "Refresh"))}</button>` : ""}<button type="button" class="btn sm danger" data-act="vx-ics-del" data-v="${esc(f.id)}">${esc(VT("remove", "Remove"))}</button></div>`; }).join("")}
      <form class="hstack vx-feed-add" data-form="vx-ics-add"><input class="ctl" name="name" placeholder="${esc(VT("feedName", "Name"))}" aria-label="${esc(VT("feedName", "Name"))}" style="max-width:140px"><input class="ctl" name="url" placeholder="https://… or webcal://… (.ics URL)" aria-label="${esc(VT("feedUrl", "iCal URL"))}" style="flex:1;min-width:180px"><button class="btn sm" type="submit">${esc(VT("subscribe", "Subscribe"))}</button></form>
      <div><label class="btn sm" style="cursor:pointer">${ic("cal")}${esc(VT("importIcs", "Import .ics file"))}<input type="file" hidden accept=".ics,text/calendar" data-act-change="vx-ics-file"></label></div>`;
  } });
  ACT["form:vx-ics-add"] = f => {
    const url = f.url.value.trim(); if (!/^(https?|webcal):\/\//i.test(url)) { toast(VT("badUrl", "Paste an address that starts with https:// or webcal://")); return; }
    const feed = { id: newId(), name: f.name.value.trim() || url.replace(/^\w+:\/\/([^/]+).*/, "$1"), url }; feeds().push(feed); saveSettings(); f.reset(); refreshFeed(feed); toast(VT("subscribed", "Subscribed. Loading its events…"));
  };
  ACT["vx-ics-refresh"] = (el, e, c) => { const f = feeds().find(x => x.id === c.v); if (f) refreshFeed(f); };
  ACT["vx-ics-del"] = (el, e, c) => { S.settings.vxIcs = feeds().filter(x => x.id !== c.v); delete icsCache[c.v]; saveSettings(); saveCache(); if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  ACT["vx-ics-file"] = el => {
    const file = el.files && el.files[0]; if (!file) return;
    file.text().then(text => { const f = { id: newId(), name: file.name.replace(/\.ics$/i, ""), url: "" }; try { feeds().push(f); addFeedText(f, text); saveSettings(); toast(VT("imported", "Imported {count, plural, one {# event} other {# events}}", { count: icsCache[f.id].events.length })); } catch (e) { delete icsCache[f.id]; S.settings.vxIcs = feeds().filter(x => x.id !== f.id); toast(e.message); } if (typeof window.refreshSettings === "function") window.refreshSettings(); });
  };
  // Calendar capacity chips: events take time away from the day.
  if (typeof calCapHTML === "function") {
    const oCap = calCapHTML;
    calCapHTML = function (d, by, flow) {
      const ev = dayCapacityEventsOnly(d); if (!ev || typeof calAvailMin !== "function") return oCap.apply(this, arguments);
      const avail = Math.max(0, calAvailMin() - ev); const planned = calUniq((by[d] || []).filter(i => i.kind === "block" && !i.ghost)).reduce((a, i) => a + i.dur, 0) + ((flow || {})[d] || []).reduce((a, x) => a + x.end - x.start, 0);
      const h = m => (Math.round(m / 6) / 10) + "h";
      return `<span class="tc-cap ${planned > avail ? "over" : ""}" title="${esc(VT("capCal", "Planned {planned} of {avail} available ({events} in calendar events)", { planned: h(planned), avail: h(avail), events: h(ev) }))}">${h(planned)} / ${h(avail)} (${avail ? Math.round(planned / avail * 100) : 100}%)</span>`;
    };
  }
  function dayCapacityEventsOnly(d) { const w = workHours(); const a = hm(w.start), b = hm(w.end); if (a == null || b == null || b <= a) return 0; return overlap(eventIntervals(d), a, b); }
  whenReady(() => { syncOverlay(); refreshAll(false); }); // after settings load (start-up may wait for the language file)
  setInterval(() => refreshAll(false), 10 * 60000);

  /* ======================================================================
     5. Boards: more panel rules, list layout, keyboard (SP-B04, SP-B05, SP-B06)
     ====================================================================== */
  const isSub = t => (t.relations || []).some(r => r.kind === "parenttask" && S.tasks[r.taskId] && !S.tasks[r.taskId].deletedAt);
  function extraMatch(t, p) {
    const est = t.estimate || 0, sp = spentMin(t);
    if (p.estMin != null && p.estMin !== "" && est < +p.estMin) return false;
    if (p.estMax != null && p.estMax !== "" && (!est || est > +p.estMax)) return false;
    if (p.spentMin != null && p.spentMin !== "" && sp < +p.spentMin) return false;
    if (p.spentMax != null && p.spentMax !== "" && sp > +p.spentMax) return false;
    if (p.backlog === "only" && !t.backlog) return false;
    if (p.backlog === "exclude" && t.backlog) return false;
    if (p.parentOnly && isSub(t)) return false;
    if (p.dueRange) {
      const T = today(); const d = t.due ? dateOf(t.due) : null;
      const ok = { overdue: d && d < T, today: d && d <= T, tomorrow: d === addDays(T, 1), week: d && d >= T && d <= addDays(T, 7), none: !d }[p.dueRange];
      if (!ok) return false;
    }
    return true;
  }
  if (typeof SP !== "undefined" && SP.matchPanel) { const oM = SP.matchPanel; SP.matchPanel = (t, p) => oM(t, p) && extraMatch(t, p); }
  W.extraMatch = extraMatch;
  const RULE_LABELS = () => [["estMin", VT("estAbove", "Estimate above (min)"), "num"], ["estMax", VT("estBelow", "Estimate below (min)"), "num"], ["spentMin", VT("spentAbove", "Time spent above (min)"), "num"], ["spentMax", VT("spentBelow", "Time spent below (min)"), "num"],
    ["dueRange", VT("dueRange", "Due date"), [["", VT("any", "Any")], ["overdue", VT("fOverdue", "Overdue")], ["today", VT("dueToday", "Today or earlier")], ["tomorrow", VT("tomorrow", "Tomorrow")], ["week", VT("next7", "Next 7 days")], ["none", VT("fNoDate", "No due date")]]],
    ["backlog", VT("backlog", "Backlog"), [["", VT("any", "Any")], ["only", VT("blOnly", "Only backlog tasks")], ["exclude", VT("blExclude", "Leave out backlog tasks")]]], ["parentOnly", VT("parentOnly", "Parent only (no subtasks)"), "bool"]];
  function rulesHTML(b, p) {
    const on = RULE_LABELS().filter(([k]) => p[k] != null && p[k] !== "" && p[k] !== false);
    return `<details class="vx-prules"><summary>${esc(VT("moreRules", "More rules"))}${on.length ? ` <span class="badge">${on.length}</span>` : ""}</summary><div class="vx-prules-g">${RULE_LABELS().map(([k, l, type]) => type === "bool"
      ? `<label class="switch"><input type="checkbox" data-act-change="vx-prule" data-b="${esc(b.id)}" data-p="${esc(p.id)}" data-k="${k}" data-type="bool" ${p[k] ? "checked" : ""}><span>${esc(l)}</span></label>`
      : Array.isArray(type) ? `<label class="lbl">${esc(l)}<select class="ctl sm" data-act-change="vx-prule" data-b="${esc(b.id)}" data-p="${esc(p.id)}" data-k="${k}">${type.map(([v, t]) => `<option value="${v}" ${String(p[k] || "") === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`
      : `<label class="lbl">${esc(l)}<input type="number" min="0" class="ctl sm" value="${esc(p[k] ?? "")}" data-act-change="vx-prule" data-b="${esc(b.id)}" data-p="${esc(p.id)}" data-k="${k}" data-type="num"></label>`).join("")}</div></details>`;
  }
  ACT["vx-prule"] = el => {
    const b = (S.settings.boards || []).find(x => x.id === el.dataset.b); const p = b && b.panels.find(x => x.id === el.dataset.p); if (!p) return;
    const k = el.dataset.k; p[k] = el.dataset.type === "bool" ? el.checked : el.dataset.type === "num" ? (el.value === "" ? null : Math.max(0, +el.value)) : el.value || null;
    saveSettings(); renderBody();
  };
  ACT["vx-b-layout"] = (el, e, c) => { const m = routeMeta(S.route); if (!m || !m.board) return; m.board.layout = c.v === "list" ? "list" : "board"; saveSettings(); renderBody(); };
  if (BODY["sp-board"]) {
    const oB = BODY["sp-board"];
    BODY["sp-board"] = function (m) {
      const b = m.board; const lay = b.layout === "list" ? "list" : "board";
      const bar = `<div class="filters vx-bar"><span class="seg sm" role="group" aria-label="${esc(VT("layout", "Layout"))}">${[["board", VT("boardLayout", "Board layout")], ["list", VT("listLayout", "List layout")]].map(([v, l]) => `<button type="button" class="${lay === v ? "on" : ""}" data-act="vx-b-layout" data-v="${v}" aria-pressed="${lay === v}">${esc(l)}</button>`).join("")}</span><span class="muted vx-hint">${esc(VT("boardKeys", "Arrow keys or J/K move between cards and panels; Enter opens a card."))}</span></div>`;
      const rules = `<div class="vx-rules-row">${b.panels.map(p => `<div class="vx-rules-p"><b>${esc(p.title)}</b>${rulesHTML(b, p)}</div>`).join("")}</div>`;
      if (lay === "board") return bar + oB.call(this, m) + rules;
      const ts = typeof spBoardTasks === "function" ? spBoardTasks() : all().filter(t => !t.cancelled && t.status !== "archived");
      return bar + b.panels.map(p => { const items = ts.filter(t => SP.matchPanel(t, p)).sort(byDefault).slice(0, 200); return `<div class="vx-lrow" data-vx-lpanel="${esc(p.id)}">${groupHTML(esc(p.title), items, { key: "vxb-" + p.id, always: true, emptyText: VT("noMatch", "No matching tasks") })}</div>`; }).join("") + rules;
    };
  }
  if (BODY.boards) {
    const oBs = BODY.boards;
    BODY.boards = function () {
      const h = oBs.apply(this, arguments);
      const lay = (S.settings.boards || []).filter(b => b.layout === "list").map(b => b.title);
      return h + `<p class="muted vx-note">${esc(VT("boardsHint", "Each board can show its panels in board layout or list layout (sections). To make a view from a list, open Today, Upcoming or a project, set its Filters, then choose Save as view."))}${lay.length ? " " + esc(VT("listLayoutOn", "List layout: {names}.", { names: lay.join(", ") })) : ""}</p>`;
    };
  }

  /* ======================================================================
     6. Metrics charts, summary report, celebration, worklog row export (SP-FD09/10/11, SP-W06, TickTick 24)
     ====================================================================== */
  /** Small single-series line chart (SVG): values may contain null (gap). Accessible: role=img + title/desc, data table. */
  function lineChart(o) {
    const Wd = 640, Ht = 150, L0 = 76, R0 = 10, T0 = 12, B0 = 24, n = o.values.length;
    const x = i => L0 + (n <= 1 ? 0 : i * (Wd - L0 - R0) / (n - 1)); const y = v => T0 + (Ht - T0 - B0) * (1 - (v - o.min) / (o.max - o.min));
    let path = "", pen = false; o.values.forEach((v, i) => { if (v == null) { pen = false; return; } path += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    const ticks = []; for (let v = o.min; v <= o.max; v++) ticks.push(v);
    const lbl = o.labels; const every = Math.max(1, Math.ceil(n / 6));
    const vals = o.values.filter(v => v != null); const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : null;
    const desc = avg == null ? VT("chartEmpty", "No ratings in this period.") : VT("chartDesc", "{count, plural, one {# day} other {# days}} rated, average {avg} of {max}.", { count: vals.length, avg, max: o.max });
    return `<figure class="vx-chart"><figcaption><b>${esc(o.title)}</b> <span class="muted">${esc(desc)}</span></figcaption>
      <svg viewBox="0 0 ${Wd} ${Ht}" role="img" aria-labelledby="${o.id}-t ${o.id}-d" class="vx-svg"><title id="${o.id}-t">${esc(o.title)}</title><desc id="${o.id}-d">${esc(desc)}</desc>
      ${ticks.map(v => `<line x1="${L0}" x2="${Wd - R0}" y1="${y(v)}" y2="${y(v)}" class="vx-grid"/><text x="${L0 - 6}" y="${y(v) + 4}" text-anchor="end" class="vx-ax">${esc(o.tick ? o.tick(v) : v)}</text>`).join("")}
      ${lbl.map((d, i) => i % every === 0 || i === n - 1 ? `<text x="${x(i)}" y="${Ht - 6}" text-anchor="middle" class="vx-ax">${esc(d)}</text>` : "").join("")}
      <path d="${path}" class="vx-line"/>
      ${o.values.map((v, i) => v == null ? "" : `<g class="vx-pt"><circle cx="${x(i)}" cy="${y(v)}" r="4" class="vx-dot"/><circle cx="${x(i)}" cy="${y(v)}" r="11" class="vx-hit"><title>${esc(`${o.full[i]}: ${o.tick ? o.tick(v) : v}`)}</title></circle></g>`).join("")}
      </svg></figure>`;
  }
  function metricsHTML(days = 30) {
    const T = today(); const met = S.settings.metrics || {}; const ds = Array.from({ length: days }, (_, i) => addDays(T, i - days + 1));
    const imp = ds.map(d => (met[d] && met[d].impact) || null), en = ds.map(d => (met[d] && met[d].energy) || null);
    const short = ds.map(d => dayShort(d)), full = ds.map(d => fmtDate(d));
    const IMP = ["Little", "Some", "Good", "Great"], EN = ["Drained", "OK", "Energized"];
    const table = `<details class="vx-tbl"><summary>${esc(VT("chartTable", "Show as a table"))}</summary><div class="sp-tw"><table class="sp-table"><thead><tr><th>${esc(VT("day", "Day"))}</th><th>${esc(VT("impact", "Impact"))}</th><th>${esc(VT("energy", "Energy"))}</th></tr></thead><tbody>${ds.map((d, i) => imp[i] || en[i] ? `<tr><td>${esc(full[i])}</td><td>${imp[i] ? esc(IMP[imp[i] - 1]) : "–"}</td><td>${en[i] ? esc(EN[en[i] - 1]) : "–"}</td></tr>` : "").join("") || `<tr><td colspan="3" class="muted">${esc(VT("chartEmpty", "No ratings in this period."))}</td></tr>`}</tbody></table></div></details>`;
    return `<div class="card vx-metrics" style="margin-top:12px"><div class="section-t">${esc(VT("metricsTitle", "Impact and energy, last {count} days", { count: days }))}</div>
      <p class="muted vx-note">${esc(VT("metricsSub", "From Finish day → Evaluate. Each dot is one day's rating."))}</p>
      ${lineChart({ id: "vxImp", title: VT("impactTrend", "Impact trend"), values: imp, labels: short, full, min: 1, max: 4, tick: v => IMP[v - 1] })}
      ${lineChart({ id: "vxEn", title: VT("energyTrend", "Energy trend"), values: en, labels: short, full, min: 1, max: 3, tick: v => EN[v - 1] })}${table}</div>`;
  }
  W.metricsHTML = metricsHTML;
  if (BODY.progress) { const oP = BODY.progress; BODY.progress = function () { return oP.apply(this, arguments) + metricsHTML(30); }; }

  /* ---------- Summary report (TickTick Summary; SP share summary) ---------- */
  ROUTES.push(route => route === "summary" ? { kind: "vx-summary", title: VT("summary", "Summary"), sub: VT("summarySub", "A report of what you completed, grouped by list or by date, ready to copy or share."), noQuickAdd: true } : null);
  const SUM_DEF = { period: "week", group: "list", from: null, to: null, time: true, notes: false, open: false, counts: true };
  const sumOpts = () => (S.ui.vxSum = Object.assign({}, SUM_DEF, S.ui.vxSum || {}));
  function periodRange(o) {
    const T = today(); const ws = S.settings.weekStart ?? 1; const wkStart = d => addDays(d, -((parseYmd(d).getDay() - ws + 7) % 7));
    const dt = parseYmd(T); const mStart = ymd(new Date(dt.getFullYear(), dt.getMonth(), 1)); const lmStart = ymd(new Date(dt.getFullYear(), dt.getMonth() - 1, 1));
    switch (o.period) {
      case "today": return [T, T]; case "yesterday": return [addDays(T, -1), addDays(T, -1)];
      case "week": return [wkStart(T), T]; case "lastweek": return [addDays(wkStart(T), -7), addDays(wkStart(T), -1)];
      case "month": return [mStart, T]; case "lastmonth": return [lmStart, addDays(mStart, -1)];
      default: return [o.from || addDays(T, -6), o.to || T];
    }
  }
  const listName = t => { const p = S.projects[t.projectId]; return p ? p.name : t.areaId && typeof areaById === "function" && areaById(t.areaId) ? areaById(t.areaId).name : VT("noList", "No list"); };
  function summaryText(o = sumOpts()) {
    const [from, to] = periodRange(o); const inR = d => d && d >= from && d <= to;
    const done = Object.values(S.tasks).filter(t => !t.deletedAt && isDoneStatus(t) && !t.cancelled && t.completedAt && inR(ymd(new Date(t.completedAt)))).sort((a, b) => a.completedAt - b.completedAt);
    const secIn = t => { if (typeof SP === "undefined" || !SP.tsdOf) return (t.timeSpent || 0) * 60 * (t.completedAt && inR(ymd(new Date(t.completedAt))) ? 1 : 0); const tsd = SP.tsdOf(t); return Object.keys(tsd).filter(inR).reduce((a, d) => a + tsd[d], 0); };
    const tracked = Object.values(S.tasks).filter(t => !t.deletedAt).reduce((a, t) => a + secIn(t), 0);
    const range = from === to ? fmtDate(from) : `${parseYmd(from).toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${parseYmd(to).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    const lines = [VT("sumHead", "Summary: {range}", { range })];
    if (o.counts) lines.push(VT("sumCounts", "{count, plural, one {# task} other {# tasks}} completed", { count: done.length }) + (o.time && tracked ? " · " + VT("sumTracked", "{time} tracked", { time: fmtM(tracked / 60) }) : ""));
    const item = t => { const s = secIn(t); let l = "- " + (t.title || "Untitled") + (o.time && s >= 60 ? ` (${fmtM(s / 60)})` : ""); if (o.notes && t.notes) l += "\n  " + String(t.notes).replace(/\s+/g, " ").slice(0, 140); return l; };
    const groups = new Map(); done.forEach(t => { const k = o.group === "date" ? ymd(new Date(t.completedAt)) : listName(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    const keys = [...groups.keys()].sort((a, b) => o.group === "date" ? a.localeCompare(b) : groups.get(b).length - groups.get(a).length || a.localeCompare(b));
    keys.forEach(k => { lines.push("", `${o.group === "date" ? fmtDate(k) + " · " + parseYmd(k).toLocaleDateString(undefined, { weekday: "long" }) : k} (${groups.get(k).length})`); groups.get(k).forEach(t => lines.push(item(t))); });
    if (!done.length) lines.push("", VT("sumNone", "Nothing completed in this period."));
    if (o.open) { const open = all().filter(t => isOpen(t) && t.status !== "reference" && t.due && inR(dateOf(t.due))); if (open.length) { lines.push("", VT("sumOpen", "Still open ({count})", { count: open.length })); open.forEach(t => lines.push("- " + t.title)); } }
    return { text: lines.join("\n"), count: done.length, tracked };
  }
  W.summaryText = summaryText;
  BODY["vx-summary"] = () => {
    const o = sumOpts(); const out = summaryText(o);
    const chk = (k, l) => `<label class="switch"><input type="checkbox" data-act-change="vx-sum" data-k="${k}" ${o[k] ? "checked" : ""}><span>${esc(l)}</span></label>`;
    return `<div class="card vx-sum"><div class="vx-sum-g">
      <label class="lbl">${esc(VT("period", "Period"))}<select class="ctl sm" data-act-change="vx-sum" data-k="period">${[["today", VT("today", "Today")], ["yesterday", VT("yesterday", "Yesterday")], ["week", VT("thisWeek", "This week")], ["lastweek", VT("lastWeek", "Last week")], ["month", VT("thisMonth", "This month")], ["lastmonth", VT("lastMonth", "Last month")], ["custom", VT("custom", "Custom dates")]].map(([v, l]) => `<option value="${v}" ${o.period === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      ${o.period === "custom" ? `<label class="lbl">${esc(VT("from", "From"))}<input type="date" class="ctl sm" value="${esc(periodRange(o)[0])}" data-act-change="vx-sum" data-k="from"></label><label class="lbl">${esc(VT("to", "To"))}<input type="date" class="ctl sm" value="${esc(periodRange(o)[1])}" data-act-change="vx-sum" data-k="to"></label>` : ""}
      <label class="lbl">${esc(VT("groupBy", "Group by"))}<select class="ctl sm" data-act-change="vx-sum" data-k="group"><option value="list" ${o.group === "list" ? "selected" : ""}>${esc(VT("byList", "List or project"))}</option><option value="date" ${o.group === "date" ? "selected" : ""}>${esc(VT("byDate", "Date completed"))}</option></select></label></div>
      <div class="hstack vx-sum-c">${chk("counts", VT("sumIncCounts", "Totals"))}${chk("time", VT("sumIncTime", "Time tracked"))}${chk("notes", VT("sumIncNotes", "Notes"))}${chk("open", VT("sumIncOpen", "Still-open tasks due in the period"))}</div>
      <textarea class="notes mono vx-sum-out" id="vxSumOut" readonly aria-label="${esc(VT("summary", "Summary"))}">${esc(out.text)}</textarea>
      <div class="row-btns" style="justify-content:flex-start"><button class="btn primary" data-act="vx-sum-copy">${ic("copy")}${esc(VT("copy", "Copy"))}</button>${navigator.share ? `<button class="btn" data-act="vx-sum-share">${esc(VT("share", "Share"))}</button>` : ""}${typeof CAP !== "undefined" && CAP.downloads ? `<button class="btn" data-act="vx-sum-dl">${esc(VT("download", "Download"))}</button>` : ""}</div></div>`;
  };
  ACT["vx-sum"] = el => { const o = sumOpts(); const k = el.dataset.k; o[k] = el.type === "checkbox" ? el.checked : el.value || null; if (k === "from" || k === "to") o.period = "custom"; S.ui.vxSum = o; renderBody(); };
  ACT["vx-sum-copy"] = () => copyText(summaryText().text, VT("sumCopied", "Summary copied"));
  ACT["vx-sum-share"] = () => { try { Promise.resolve(navigator.share({ title: VT("summary", "Summary"), text: summaryText().text })).catch(() => {}); } catch (e) {} };
  ACT["vx-sum-dl"] = () => Promise.resolve(CAP.downloads.save({ filename: `summary-${today()}.txt`, data: summaryText().text })).then(() => toast(VT("sumSaved", "Summary saved")), () => {});
  ACT["vx-share-summary"] = (el, e, c) => { S.ui.vxSum = Object.assign(sumOpts(), { period: c.v || "week" }); go("summary"); };
  // Worklog: "Share summary" in the header; export buttons on each month and week row.
  let wlRanges = {};
  if (BODY.worklog) {
    const oW = BODY.worklog;
    BODY.worklog = function () {
      wlRanges = {};
      try {
        SP.worklogTree(Object.values(S.tasks).filter(t => !t.deletedAt)).forEach(Y => Y.months.forEach(M => {
          const [y, m] = M.key.split("-").map(Number); wlRanges[M.key] = [M.key + "-01", ymd(new Date(y, m, 0))];
          M.weeks.forEach(Wk => { const ds = Wk.days.map(d => d.key).sort(); if (!ds.length) return; const mon = addDays(ds[0], -((parseYmd(ds[0]).getDay() + 6) % 7)); wlRanges[M.key + "-w" + Wk.key] = [mon, addDays(mon, 6)]; });
        }));
      } catch (e) {}
      return oW.apply(this, arguments);
    };
  }
  AFTER.push(m => {
    if (!m || m.kind !== "worklog") return;
    const a = $1("#viewHead .vh-actions"); if (a && !a.querySelector('[data-act="vx-share-summary"]')) a.insertAdjacentHTML("afterbegin", `<button class="btn sm" data-act="vx-share-summary" data-v="week">${ic("copy")}${esc(VT("shareSummary", "Share summary"))}</button>`);
    $all('#viewBody summary[data-act="sp-wl-tog"]').forEach(s => { const r = wlRanges[s.dataset.v]; if (!r || s.querySelector(".vx-wl-x")) return; s.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm vx-wl-x" data-act="vx-wl-export" data-from="${r[0]}" data-to="${r[1]}" aria-label="${esc(VT("exportRange", "Export {from} to {to}", { from: fmtDate(r[0]), to: fmtDate(r[1]) }))}">${esc(VT("export", "Export"))}</button>`); });
  });
  ACT["vx-wl-export"] = (el, e) => { e.preventDefault(); e.stopPropagation(); if (!ACT["sp-export"]) return; S.ui.spEx = Object.assign({}, typeof SP !== "undefined" && SP.DEFAULT_EXPORT || {}, { fmt: "csv" }, S.ui.spEx || {}, { from: el.dataset.from, to: el.dataset.to }); ACT["sp-export"](); };
  // Finish day: celebration (confetti) setting + run on "Save and go home"; Share summary.
  const celebrateOn = () => S.settings.vxCelebrate !== false;
  AFTER.push(m => {
    if (!m || m.kind !== "finish-day") return;
    const btns = $all("#viewBody .row-btns").pop(); if (!btns || $1("#viewBody .vx-celebrate")) return;
    btns.insertAdjacentHTML("afterend", `<div class="hstack vx-celebrate"><label class="switch"><input type="checkbox" data-act-change="vx-celebrate-set" ${celebrateOn() ? "checked" : ""}><span>${esc(VT("celebrate", "Celebrate with confetti when I finish the day"))}</span></label><button class="btn sm" data-act="vx-share-summary" data-v="today">${ic("copy")}${esc(VT("shareToday", "Share today's summary"))}</button></div>`);
  });
  ACT["vx-celebrate-set"] = el => { S.settings.vxCelebrate = !!el.checked; saveSettings(); };
  function confetti() {
    W.celebrations++;
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) { toast(VT("dayDone", "Day finished. Well done.")); return; }
    const cv = document.createElement("canvas"); cv.className = "vx-confetti"; cv.setAttribute("aria-hidden", "true"); document.body.appendChild(cv);
    const dpr = window.devicePixelRatio || 1; cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; const g = cv.getContext("2d"); if (!g) { cv.remove(); return; } g.scale(dpr, dpr);
    const cs = getComputedStyle(document.documentElement); const cols = ["--accent", "--ok", "--warn", "--p2", "--p3"].map(v => cs.getPropertyValue(v).trim() || "#888");
    const ps = Array.from({ length: 140 }, () => ({ x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 9 - 3, r: Math.random() * 6 + 3, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6 }));
    const t0 = performance.now();
    const step = now => { const t = now - t0; g.clearRect(0, 0, innerWidth, innerHeight); ps.forEach(p => { p.vy += 0.25; p.x += p.vx; p.y += p.vy; p.a += 0.1; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.globalAlpha = Math.max(0, 1 - t / 2600); g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); }); if (t < 2600) requestAnimationFrame(step); else cv.remove(); };
    requestAnimationFrame(step); setTimeout(() => cv.isConnected && cv.remove(), 4000);
  }
  W.confetti = confetti;
  if (ACT["sp-fd-save"]) { const oS = ACT["sp-fd-save"]; ACT["sp-fd-save"] = function () { const r = oS.apply(this, arguments); if (celebrateOn()) confetti(); return r; }; }

  /* ======================================================================
     7. Focus page: editable notes, ambient sounds (SP-F10, SP-F07); tracking off (SP-TT14); Domina mode (SP-TT15)
     ====================================================================== */
  const sndCfg = () => Object.assign({ kind: "off", vol: 40, auto: true }, S.settings.vxSound || {});
  const SND = { ctx: null, gain: null, src: null, timer: null, kind: null, manual: false };
  function sndStop() { try { if (SND.timer) clearInterval(SND.timer); if (SND.src) SND.src.stop(); if (SND.ctx) SND.ctx.close(); } catch (e) {} Object.assign(SND, { ctx: null, gain: null, src: null, timer: null, kind: null }); W.sound = null; }
  function sndStart(kind, vol) {
    sndStop(); const AC = window.AudioContext || window.webkitAudioContext; if (!AC || kind === "off") return false;
    let ctxA; try { ctxA = new AC(); } catch (e) { return false; }
    const gain = ctxA.createGain(); gain.gain.value = Math.max(0, Math.min(1, vol / 100)) * 0.6; gain.connect(ctxA.destination);
    Object.assign(SND, { ctx: ctxA, gain, kind }); W.sound = kind;
    if (kind === "tick") {
      const tick = () => { const o = ctxA.createOscillator(), e = ctxA.createGain(); o.frequency.value = 1900; e.gain.setValueAtTime(0.0001, ctxA.currentTime); e.gain.exponentialRampToValueAtTime(0.8, ctxA.currentTime + 0.002); e.gain.exponentialRampToValueAtTime(0.0001, ctxA.currentTime + 0.04); o.connect(e); e.connect(gain); o.start(); o.stop(ctxA.currentTime + 0.05); };
      tick(); SND.timer = setInterval(tick, 1000); return true;
    }
    const len = ctxA.sampleRate * 2; const buf = ctxA.createBuffer(1, len, ctxA.sampleRate); const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w * 0.5; }
    const src = ctxA.createBufferSource(); src.buffer = buf; src.loop = true; let node = src;
    if (kind === "rain") { const lp = ctxA.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400; const hp = ctxA.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 300; src.connect(hp); hp.connect(lp); node = lp; }
    node.connect(gain); src.start(); SND.src = src; return true;
  }
  W.sndStart = sndStart; W.sndStop = sndStop;
  const focusRunning = () => typeof POMO !== "undefined" && POMO.running && POMO.mode === "work";
  setInterval(() => { const c = sndCfg(); const want = c.kind !== "off" && (SND.manual || (c.auto && focusRunning())); if (want && SND.kind !== c.kind) sndStart(c.kind, c.vol); else if (!want && SND.kind) sndStop(); }, 1000);
  ACT["vx-snd"] = el => { const c = sndCfg(); c[el.dataset.k] = el.type === "checkbox" ? el.checked : el.dataset.k === "vol" ? +el.value : el.value; S.settings.vxSound = c; saveSettings(); if (SND.kind) { if (c.kind === "off") { SND.manual = false; sndStop(); } else sndStart(c.kind, c.vol); } };
  ACT["vx-snd-play"] = () => { const c = sndCfg(); if (SND.kind) { SND.manual = false; sndStop(); } else { if (c.kind === "off") { c.kind = "brown"; S.settings.vxSound = c; saveSettings(); } SND.manual = true; sndStart(c.kind, c.vol); } renderBody(); };
  let notesTimer = null;
  document.addEventListener("input", e => { const el = e.target; if (!el || el.id !== "vxFocusNotes") return; clearTimeout(notesTimer); const id = el.dataset.id; notesTimer = setTimeout(() => { if (S.tasks[id]) updateTask(id, { notes: el.value }); }, 600); });
  ACT["vx-fnotes"] = el => { clearTimeout(notesTimer); if (S.tasks[el.dataset.id] && S.tasks[el.dataset.id].notes !== el.value) updateTask(el.dataset.id, { notes: el.value }); };
  function focusCompanionHTML() {
    const t = S.tasks[S.ui.focusTask]; const c = sndCfg();
    const snd = `<div class="vx-snd"><label class="lbl">${icn("sound", "bell")}${esc(VT("focusSound", "Focus sound"))}<select class="ctl sm" data-act-change="vx-snd" data-k="kind">${[["off", VT("sndOff", "Off")], ["tick", VT("sndTick", "Ticking clock")], ["white", VT("sndWhite", "White noise")], ["brown", VT("sndBrown", "Brown noise (ambient)")], ["rain", VT("sndRain", "Soft rain")]].map(([v, l]) => `<option value="${v}" ${c.kind === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="lbl">${esc(VT("volume", "Volume"))}<input type="range" min="0" max="100" value="${c.vol}" data-act-change="vx-snd" data-k="vol" aria-label="${esc(VT("volume", "Volume"))}"></label>
      <label class="switch"><input type="checkbox" data-act-change="vx-snd" data-k="auto" ${c.auto ? "checked" : ""}><span>${esc(VT("sndAuto", "Play during focus sessions"))}</span></label>
      <button type="button" class="btn sm ${SND.kind ? "on" : ""}" data-act="vx-snd-play" aria-pressed="${!!SND.kind}">${esc(SND.kind ? VT("sndStop", "Stop sound") : VT("sndPlay", "Play now"))}</button></div>`;
    const notes = t ? `<label class="lbl vx-fn-l">${esc(VT("focusNotes", "Notes for “{title}”", { title: t.title.slice(0, 60) }))}<textarea class="notes vx-fnotes" id="vxFocusNotes" data-id="${esc(t.id)}" data-act-change="vx-fnotes" placeholder="${esc(VT("focusNotesPh", "Jot down notes while you work. They save to the task."))}">${esc(t.notes || "")}</textarea></label>` : "";
    return `<div class="card vx-focus">${notes}${snd}</div>`;
  }
  if (BODY.focus) { const oF = BODY.focus; BODY.focus = function () { const h = oF.apply(this, arguments); const show = S.tasks[S.ui.focusTask] || (typeof timerShown === "function" && timerShown()) || SND.kind; return show ? focusCompanionHTML() + h : h; }; }
  // Time tracking switch: when off, row/drawer play buttons go away and tracking can't start.
  const trackingOn = () => S.settings.timeTracking !== false;
  AFTER.push(() => { if (!trackingOn()) $all('#viewBody [data-act="sp-play"]').forEach(b => b.remove()); });
  if (typeof renderDrawer === "function") {
    const oRD = renderDrawer;
    renderDrawer = function () { const r = oRD.apply(this, arguments); try { drawerExtras(); } catch (e) { console.error(e); } return r; };
  }
  if (typeof spStart === "function") { const oSt = spStart; spStart = function () { if (!trackingOn()) { toast(VT("trackingOff", "Time tracking is off. Turn it on in Settings → Time tracking.")); return; } return oSt.apply(this, arguments); }; }
  const domina = () => Object.assign({ on: false, every: 5, text: "Your current task is: ${title}" }, S.settings.dominaMode || {});
  let dominaLast = 0;
  function dominaTick(now = Date.now()) {
    const d = domina(); const tr = S.settings.tracking; if (!d.on || !tr || !tr.taskId || !S.tasks[tr.taskId] || !trackingOn()) { dominaLast = 0; return false; }
    if (dominaLast && now - dominaLast < Math.max(1, +d.every || 5) * 60000) return false;
    dominaLast = now; const text = String(d.text || "${title}").replace(/\$\{title\}/g, S.tasks[tr.taskId].title);
    W.spoken.push(text);
    try { if (window.speechSynthesis && window.SpeechSynthesisUtterance) speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } catch (e) {}
    return true;
  }
  W.dominaTick = dominaTick;
  setInterval(() => dominaTick(), 15000);
  SETTINGS_SECTIONS.push({ id: "vx-track", title: () => VT("trackTitle", "Time tracking switch and Domina mode"), html: () => {
    const d = domina();
    return `<label class="switch"><input type="checkbox" data-act-change="vx-set" data-k="timeTracking" ${trackingOn() ? "checked" : ""}><span>${esc(VT("trackOn", "Time tracking"))}<div class="sub muted">${esc(VT("trackOnSub", "When off, play buttons are hidden and time tracking can't start."))}</div></span></label>
      <label class="switch"><input type="checkbox" data-act-change="vx-domina" data-k="on" ${d.on ? "checked" : ""}><span>${esc(VT("domina", "Domina mode: speak the tracked task out loud"))}<div class="sub muted">${esc(VT("dominaSub", "Uses your browser's speech. Write ${title} where the task title goes."))}</div></span></label>
      <div class="hstack"><label class="lbl">${esc(VT("dominaEvery", "Every (minutes)"))}<input type="number" class="ctl sm" min="1" max="120" value="${esc(d.every)}" data-act-change="vx-domina" data-k="every" style="width:80px"></label><label class="lbl" style="flex:1">${esc(VT("dominaText", "Text"))}<input class="ctl sm" value="${esc(d.text)}" data-act-change="vx-domina" data-k="text"></label></div>`;
  } });
  ACT["vx-set"] = el => { S.settings[el.dataset.k] = el.type === "checkbox" ? el.checked : el.value; if (el.dataset.k === "timeTracking" && !el.checked && S.settings.tracking && typeof spStop === "function") spStop(); saveSettings(); scheduleRender(); };
  ACT["vx-domina"] = el => { const d = domina(); const k = el.dataset.k; d[k] = el.type === "checkbox" ? el.checked : k === "every" ? Math.max(1, +el.value || 5) : el.value; S.settings.dominaMode = d; dominaLast = 0; saveSettings(); };

  /* ======================================================================
     8. Project pages: bar (filters, calendar layout), calendar view (Todoist 54), note lists (TickTick 12/42)
     ====================================================================== */
  const projView = p => (p.views || []).find(v => v.id === p.viewId) || (p.views || [])[0];
  function projectCalHTML(p) {
    S.ui.vxPCal = S.ui.vxPCal || {}; const T = today(); const cur = S.ui.vxPCal[p.id] || T.slice(0, 7);
    const [y, m] = cur.split("-").map(Number); const first = ymd(new Date(y, m - 1, 1)); const ws = S.settings.weekStart ?? 1;
    const start = addDays(first, -((parseYmd(first).getDay() - ws + 7) % 7));
    const ts = applyVx(all().filter(t => t.projectId === p.id && isOpen(t) && t.status !== "reference"), "vx-project");
    const dayOf = t => (typeof upcomingDay === "function" && upcomingDay(t, T)) || (t.due ? dateOf(t.due) : t.planned ? dateOf(t.planned) : t.start ? dateOf(t.start) : null);
    const by = {}; const undated = []; ts.forEach(t => { const d = dayOf(t); if (d) (by[d] = by[d] || []).push(t); else undated.push(t); });
    const wd = Array.from({ length: 7 }, (_, i) => parseYmd(addDays(start, i)).toLocaleDateString(undefined, { weekday: "short" }));
    let cells = ""; for (let i = 0; i < 42; i++) { const d = addDays(start, i); const its = (by[d] || []).sort(byDefault); cells += `<div class="vx-pc-cell ${d.slice(0, 7) !== cur ? "out" : ""} ${d === T ? "is-today" : ""}" data-vx-col data-vx-day="${d}" aria-label="${esc(fmtDate(d))}"><span class="vx-pc-d">${+d.slice(8)}</span>${its.map(t => cardHTML(t, { day: d, noProject: true })).join("")}</div>`; }
    const title = parseYmd(first).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    return `<div class="vx-pcal"><div class="filters vx-bar"><button class="icon-btn" data-act="vx-pc-nav" data-v="-1" aria-label="${esc(VT("prevMonth", "Previous month"))}">‹</button><b class="vx-pc-title">${esc(title)}</b><button class="icon-btn" data-act="vx-pc-nav" data-v="1" aria-label="${esc(VT("nextMonth", "Next month"))}">›</button><button class="btn sm" data-act="vx-pc-nav" data-v="0">${esc(VT("today", "Today"))}</button><span class="muted vx-hint">${esc(VT("pcalHint", "Drag a task to a day to plan it; drop it on No date to clear its planned date."))}</span></div>
      <div class="vx-pc-wrap"><div class="vx-pc-grid">${wd.map(x => `<div class="vx-pc-wd">${esc(x)}</div>`).join("")}${cells}</div></div>
      <div class="vx-cols vx-pc-tray">${dayColHTML(null, undated.sort(byDefault), { title: VT("noDate", "No date"), tray: true, empty: VT("allDated", "Every open task has a date.") })}</div></div>`;
  }
  ACT["vx-pc-nav"] = (el, e, c) => { const pid = curRoute().slice(8); S.ui.vxPCal = S.ui.vxPCal || {}; const cur = S.ui.vxPCal[pid] || today().slice(0, 7); const [y, m] = cur.split("-").map(Number); const v = +c.v; S.ui.vxPCal[pid] = !v ? today().slice(0, 7) : ymd(new Date(y, m - 1 + v, 1)).slice(0, 7); renderBody(); };
  ACT["vx-add-view"] = (el, e, c) => {
    const p = S.projects[curRoute().slice(8)]; if (!p) return;
    let v = (p.views || []).find(x => x.kind === c.v);
    if (!v) { v = { id: newId(), kind: c.v, title: c.v === "calendar" ? VT("calendar", "Calendar") : VT("notes", "Notes") }; p.views = (p.views || []).concat([v]); }
    p.viewId = v.id; saveProject(p); headKey = null; render();
  };
  function noteCardsHTML(p) {
    const ns = applyVx(all().filter(t => t.projectId === p.id && t.status !== "archived"), "vx-project").sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!ns.length) return emptyHTML("note", VT("noNotes", "No notes yet"), VT("noNotesSub", "Type a title above to add a note. Open it to write the note itself."));
    const plain = s => String(s || "").replace(/[#*_>`[\]()-]/g, " ").replace(/\s+/g, " ").trim();
    return `<div class="vx-notes">${ns.map(t => `<article class="vx-note card ${t.note ? "" : "is-task"}" data-act="open" data-id="${t.id}" tabindex="0"><h3>${t.pinned ? icn("pin") : ""}${esc(t.title) || "<em>Untitled</em>"}</h3><p>${esc(plain(t.notes).slice(0, 220)) || `<span class="muted">${esc(VT("emptyNote", "Empty note"))}</span>`}</p><div class="hstack">${t.note ? `<button class="btn sm" data-act="note-to-task" data-id="${t.id}">${esc(VT("toTask", "Convert to task"))}</button>` : `<button class="btn sm" data-act="task-to-note" data-id="${t.id}">${esc(VT("toNote", "Convert to note"))}</button>`}</div></article>`).join("")}</div>`;
  }
  if (BODY.project) {
    const oPj = BODY.project;
    BODY.project = function (m) {
      const p = S.projects[m.pid]; if (!p) return oPj.call(this, m);
      const v = projView(p) || {};
      const hasCal = (p.views || []).some(x => x.kind === "calendar");
      const extra = (hasCal ? "" : `<button type="button" class="btn sm" data-act="vx-add-view" data-v="calendar">${ic("cal")}${esc(VT("calLayout", "Calendar"))}</button>`) + (p.noteList ? `<span class="chip">${ic("note")}${esc(VT("noteList", "Note list"))}</span>` : "");
      const bar = barHTML("project-" + p.id, extra);
      if (p.noteList && v.kind !== "calendar") return bar + noteCardsHTML(p);
      if (v.kind === "calendar") return bar + projectCalHTML(p);
      return bar + oPj.call(this, m);
    };
  }
  // project filter (all layouts): hide rows / cards that don't match
  AFTER.push(m => {
    if (!m || m.kind !== "project" || !activeFilterCount("vx-project")) return;
    const keep = new Set(applyVx(all(), "vx-project").map(t => t.id));
    $all("#viewBody .row[data-id], #viewBody .kb-card[data-id], #viewBody tr[data-id], #viewBody [data-gantt-id]").forEach(el => { const id = el.dataset.id || el.dataset.ganttId; if (id && S.tasks[id] && !keep.has(id)) el.hidden = true; });
  });
  // Note lists: a project whose tasks are notes; quick add makes notes there.
  if (typeof routeMeta === "function") {
    const oRM = routeMeta;
    routeMeta = function (route) {
      const m = oRM.apply(this, arguments);
      if (!m || m.kind !== "project") return m;
      const p = S.projects[m.pid]; if (!p || !p.noteList) return m;
      const m2 = Object.create(m);
      Object.defineProperty(m2, "defaults", { get() { return { projectId: p.id, status: "reference", note: true }; } });
      Object.defineProperty(m2, "placeholder", { value: VT("notePh", "Add a note to {name}", { name: p.name }) });
      return m2;
    };
  }
  ACT["new-note-list"] = () => { const p = createProject({ name: VT("newNoteList", "Notes") }); p.noteList = true; saveProject(p); go("project-" + p.id); toast(VT("noteListMade", "Note list created. Rename it from the project menu.")); };
  ACT["note-list-toggle"] = () => { const p = S.projects[curRoute().slice(8)]; if (!p) return; p.noteList = !p.noteList; saveProject(p); headKey = null; render(); };
  function toNote(id) { const t = S.tasks[id]; if (!t) return; const prev = { status: t.status, note: !!t.note }; updateTask(id, { note: true, status: "reference", focused: false }); toast(VT("convertedNote", "Converted to a note"), () => updateTask(id, prev)); }
  function toTask(id) { const t = S.tasks[id]; if (!t) return; const prev = { status: t.status, note: !!t.note }; updateTask(id, { note: false, status: t.status === "reference" ? "next" : t.status }); toast(VT("convertedTask", "Converted to a task"), () => updateTask(id, prev)); }
  ACT["task-to-note"] = (el, e, c) => { if (e && e.stopPropagation) e.stopPropagation(); toNote(c.id || S.openId); };
  ACT["note-to-task"] = (el, e, c) => { if (e && e.stopPropagation) e.stopPropagation(); toTask(c.id || S.openId); };
  W.toNote = toNote; W.toTask = toTask;
  AFTER.push(m => {
    if (!m || m.kind !== "projects") return;
    const a = $1("#viewHead .vh-actions"); if (a && !a.querySelector('[data-act="new-note-list"]')) a.insertAdjacentHTML("afterbegin", `<button class="btn sm" data-act="new-note-list">${ic("note")}${esc(VT("newNoteListBtn", "New note list"))}</button>`);
  });
  ROW_META.push(t => (t.note ? `<span class="vx-notechip">${ic("note")}${esc(VT("note", "Note"))}</span>` : "") + (t.pinned && isOpen(t) ? `<span class="vx-pinchip" title="${esc(VT("pinned", "Pinned"))}">${icn("pin")}</span>` : ""));
  // Views manager: offer Calendar as a view type
  if (typeof openModal === "function") {
    const oOM = openModal;
    openModal = function (html) {
      if (typeof html === "string" && /pj-addview/.test(html) && !/value="calendar"/.test(html)) html = html.replace(/(<select class="ctl" name="kind"[^>]*>[\s\S]*?)(<\/select>)/, `$1<option value="calendar">${esc(VT("calendar", "Calendar"))}</option>$2`);
      const r = oOM.call(this, html);
      if (typeof html === "string" && /data-form="pj-filter"/.test(html)) { try { mountBuilder(); } catch (e) { console.error(e); } }
      return r;
    };
  }

  /* ======================================================================
     9. Drag to reorder rows in every list (Todoist 125); pin to top (TickTick 39)
     ====================================================================== */
  let dragRow = null;
  document.addEventListener("dragstart", e => {
    const row = e.target.closest && e.target.closest('#viewBody .row[data-id][draggable="true"]'); dragRow = null;
    if (!row || row.dataset.dragTask || row.closest(".pj-sec-list, [data-pv]") || !row.parentElement || !row.parentElement.classList.contains("list")) return;
    dragRow = { id: row.dataset.id, list: row.parentElement, depth: +(row.dataset.depth || 0) };
  });
  const sameList = el => { const row = el && el.closest && el.closest("#viewBody .row[data-id]"); return dragRow && row && row.parentElement === dragRow.list && row.dataset.id !== dragRow.id && +(row.dataset.depth || 0) === dragRow.depth ? row : null; };
  document.addEventListener("dragover", e => { const row = sameList(e.target); $all(".vx-drop-b,.vx-drop-a").forEach(x => x !== row && x.classList.remove("vx-drop-b", "vx-drop-a")); if (!row) return; e.preventDefault(); const r = row.getBoundingClientRect(); row.classList.toggle("vx-drop-b", e.clientY < r.top + r.height / 2); row.classList.toggle("vx-drop-a", e.clientY >= r.top + r.height / 2); });
  document.addEventListener("drop", e => {
    const row = sameList(e.target); $all(".vx-drop-b,.vx-drop-a").forEach(x => x.classList.remove("vx-drop-b", "vx-drop-a")); if (!row) { dragRow = null; return; }
    e.preventDefault(); const r = row.getBoundingClientRect(); const after = e.clientY >= r.top + r.height / 2; reorderTo(dragRow, row.dataset.id, after); dragRow = null;
  });
  document.addEventListener("dragend", () => { dragRow = null; });
  /** Place task src.id before/after target among its siblings in the same list; stores the order the same way Ctrl+Shift+↑/↓ does. */
  function reorderTo(src, targetId, after) {
    const vk = curRoute(); const t = S.tasks[src.id]; if (!t) return false;
    const rows = [...src.list.children].filter(el => el.classList && el.classList.contains("row") && el.dataset.id);
    const idx = rows.findIndex(r => r.dataset.id === src.id); let start = 0, end = rows.length;
    if (src.depth > 0) for (let i = idx - 1; i >= 0; i--) if (+(rows[i].dataset.depth || 0) < src.depth) { start = i + 1; break; }
    for (let i = idx + 1; i < rows.length; i++) if (+(rows[i].dataset.depth || 0) < src.depth) { end = i; break; }
    const ids = rows.slice(start, end).filter(r => +(r.dataset.depth || 0) === src.depth).map(r => r.dataset.id);
    if (!ids.includes(targetId)) return false;
    ids.splice(ids.indexOf(src.id), 1); ids.splice(ids.indexOf(targetId) + (after ? 1 : 0), 0, src.id);
    const parentId = src.depth > 0 ? Engine.parentOf(t, S.tasks) : null;
    if (parentId) {
      const p = S.tasks[parentId]; const subs = (p.relations || []).filter(r => r.kind === "subtask"); const rest = (p.relations || []).filter(r => r.kind !== "subtask"); const byId = {}; subs.forEach(r => { byId[r.taskId] = r; });
      p.relations = rest.concat(ids.filter(id => byId[id]).map(id => byId[id]), subs.filter(r => !ids.includes(r.taskId))); p.subManual = true; saveTask(p);
    } else if (vk === "focus" && ids.every(id => S.tasks[id] && S.tasks[id].focused)) ids.forEach((id, n) => { const x = S.tasks[id]; if (x.focusOrder !== n) { x.focusOrder = n; saveTask(x); } });
    else {
      const s = typeof viewSort === "function" ? viewSort(vk) : "default"; if (s && s !== "default") { toast(VT("sortedNoDrag", "This list is sorted by {sort}. Choose the default sort in View to order it by hand.", { sort: s })); return false; }
      const k = "r:" + vk; ids.forEach((id, n) => { const x = S.tasks[id]; if (!x.pos || x.pos[k] !== n) { x.pos = Object.assign({}, x.pos, { [k]: n }); saveTask(x); } });
    }
    S.dragging = false; scheduleRender(); return true;
  }
  W.reorderTo = (id, targetId, after) => { const row = $1(`#viewBody .row[data-id="${CSS.escape(String(id))}"]`); return !!row && reorderTo({ id, list: row.parentElement, depth: +(row.dataset.depth || 0) }, targetId, after); };
  // Pinned tasks first in every plain list (after the hand-made order is applied).
  AFTER.push(() => {
    $all("#viewBody .list").forEach(list => {
      const kids = [...list.children]; if (!kids.some(el => el.classList && el.classList.contains("row") && S.tasks[el.dataset.id] && S.tasks[el.dataset.id].pinned)) return;
      if (kids.some(el => !(el.classList && el.classList.contains("row")))) return;
      const min = Math.min(...kids.map(el => +(el.dataset.depth || 0))); const blocks = [];
      kids.forEach(el => { if (+(el.dataset.depth || 0) <= min || !blocks.length) blocks.push([el]); else blocks[blocks.length - 1].push(el); });
      const pin = blocks.filter(b => { const t = S.tasks[b[0].dataset.id]; return t && t.pinned && isOpen(t); }); if (!pin.length) return;
      pin.concat(blocks.filter(b => !pin.includes(b))).flat().forEach(el => list.appendChild(el));
    });
  });
  function togglePin(id) { const t = S.tasks[id]; if (!t) return; updateTask(id, { pinned: !t.pinned }); toast(t.pinned ? VT("pinnedT", "Pinned to the top of its list") : VT("unpinnedT", "Unpinned")); }
  ACT["pin-task"] = (el, e, c) => { if (e && e.stopPropagation) e.stopPropagation(); togglePin(c.id || S.openId); if (S.openId && typeof renderDrawer === "function") renderDrawer(); };
  W.togglePin = togglePin;
  if (typeof taskMenuExtrasHTML === "function") {
    const oX = taskMenuExtrasHTML;
    taskMenuExtrasHTML = function (t, mb) {
      let h = oX.apply(this, arguments);
      if (!t.deletedAt) h += mb("vx-pin", esc(t.pinned ? VT("unpin", "Unpin") : VT("pin", "Pin to top")), ICONS.pin ? "pin" : "star") + mb("vx-note", esc(t.note ? VT("toTask", "Convert to task") : VT("toNote", "Convert to note")), "note");
      return h;
    };
  }
  if (typeof runTaskMenuExtra === "function") {
    const oR = runTaskMenuExtra;
    runTaskMenuExtra = function (cm, v, ids) {
      if (cm === "vx-pin") { ids.forEach(togglePin); return true; }
      if (cm === "vx-note") { ids.forEach(id => (S.tasks[id] && S.tasks[id].note ? toTask(id) : toNote(id))); return true; }
      return oR.apply(this, arguments);
    };
  }
  DRAWER_SECTIONS.push(t => t && !t.deletedAt ? `<div class="tpl-drawer vx-drawer"><button type="button" class="btn sm ${t.pinned ? "on" : ""}" data-act="pin-task" data-id="${esc(t.id)}" aria-pressed="${!!t.pinned}">${icn("pin", "star")}${esc(t.pinned ? VT("unpin", "Unpin") : VT("pin", "Pin to top"))}</button><button type="button" class="btn sm" data-act="${t.note ? "note-to-task" : "task-to-note"}" data-id="${esc(t.id)}">${ic("note")}${esc(t.note ? VT("toTask", "Convert to task") : VT("toNote", "Convert to note"))}</button></div>` : "");

  /* ======================================================================
     10. Kanban: drag bucket headers to reorder (VK-V22)
     ====================================================================== */
  let dragBucket = null;
  AFTER.push(() => { $all("#viewBody .pv-kanban .kb-col[data-bucket]:not(.kb-new) > .kb-h").forEach(h => { if (h.closest(".ro")) return; h.setAttribute("draggable", "true"); h.dataset.vxBucket = h.parentElement.dataset.bucket; h.title = VT("dragCol", "Drag to move this column"); }); });
  document.addEventListener("dragstart", e => { const h = e.target.closest && e.target.closest("[data-vx-bucket]"); if (!h) return; const root = h.closest("[data-pv]"); dragBucket = { id: h.dataset.vxBucket, kind: root.dataset.ok, oid: root.dataset.oid, vid: root.dataset.vid }; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "bucket:" + dragBucket.id); } catch (err) {} h.parentElement.classList.add("vx-col-drag"); });
  document.addEventListener("dragover", e => { if (!dragBucket) return; const col = e.target.closest && e.target.closest(".kb-col[data-bucket]:not(.kb-new)"); $all(".vx-bover").forEach(x => x !== col && x.classList.remove("vx-bover")); if (!col || col.dataset.bucket === dragBucket.id) return; e.preventDefault(); col.classList.add("vx-bover"); });
  document.addEventListener("drop", e => {
    if (!dragBucket) return; const col = e.target.closest && e.target.closest(".kb-col[data-bucket]:not(.kb-new)"); const db = dragBucket; dragBucket = null; $all(".vx-bover,.vx-col-drag").forEach(x => x.classList.remove("vx-bover", "vx-col-drag"));
    if (!col || col.dataset.bucket === db.id) return; e.preventDefault(); const r = col.getBoundingClientRect(); moveBucket(db, col.dataset.bucket, e.clientX > r.left + r.width / 2);
  });
  document.addEventListener("dragend", () => { if (dragBucket) { dragBucket = null; $all(".vx-bover,.vx-col-drag").forEach(x => x.classList.remove("vx-bover", "vx-col-drag")); } });
  function moveBucket(db, targetId, after) {
    const o = db.kind === "project" ? S.projects[db.oid] : (S.settings.filters || []).find(f => f.id === db.oid); const v = o && (o.views || []).find(x => x.id === db.vid); if (!v || !v.buckets) return false;
    const b = v.buckets.find(x => x.id === db.id); if (!b) return false; const rest = v.buckets.filter(x => x !== b); const j = rest.findIndex(x => x.id === targetId); if (j < 0) return false;
    rest.splice(j + (after ? 1 : 0), 0, b); v.buckets = rest; if (db.kind === "project") saveProject(o); else saveSettings(); scheduleRender(); return true;
  }
  W.moveBucket = moveBucket;

  /* ======================================================================
     11. Attachment previews: video, PDF, image zoom (VK-T14)
     ====================================================================== */
  function drawerExtras() {
    const t = S.tasks[S.openId]; if (!t) return;
    if (!trackingOn()) $all('#drawer [data-act="sp-play"], #drawer [data-act="sp-dur"]').forEach(b => b.remove());
    $all("#drawer .file").forEach(f => {
      const del = f.querySelector('[data-act="del-file"]'); const a = del && (t.attachments || []).find(x => x.id === del.dataset.v); if (!a || f.dataset.vxDone) return; f.dataset.vxDone = "1";
      const src = typeof attSrc === "function" ? attSrc(a) : "/_blob/" + a.id; const type = a.type || "";
      const img = f.querySelector("img"); if (img) { img.dataset.act = "vx-zoom"; img.dataset.v = a.id; img.tabIndex = 0; img.setAttribute("role", "button"); img.alt = VT("zoomAlt", "Enlarge {name}", { name: a.name }); img.classList.add("vx-zoomable"); }
      if (/^video\//.test(type)) f.insertAdjacentHTML("afterend", `<div class="vx-prev"><video controls preload="metadata" src="${esc(src)}" aria-label="${esc(a.name)}"></video></div>`);
      else if (/pdf$/i.test(type) || /\.pdf$/i.test(a.name || "")) f.insertAdjacentHTML("afterend", `<div class="vx-prev"><object type="application/pdf" data="${esc(src)}" aria-label="${esc(a.name)}"><a href="${esc(src)}" target="_blank" rel="noopener">${esc(VT("openPdf", "Open the PDF"))}</a></object><button type="button" class="btn sm" data-act="vx-pdf" data-v="${esc(a.id)}">${icn("zoom")}${esc(VT("bigger", "View larger"))}</button></div>`);
    });
  }
  const attOf = id => { const t = S.tasks[S.openId]; return t && (t.attachments || []).find(x => x.id === id); };
  ACT["vx-zoom"] = (el, e, c) => { const a = attOf(c.v); if (!a) return; S.ui.vxZoom = 1; openModal(`<h2>${esc(a.name)}</h2><div class="vx-lb" id="vxLb"><img src="${esc(attSrc(a))}" alt="${esc(a.name)}" id="vxLbImg"></div><div class="row-btns"><button class="btn" data-act="vx-zoom-step" data-v="-1">${esc(VT("zoomOut", "Zoom out"))}</button><button class="btn" data-act="vx-zoom-step" data-v="1">${esc(VT("zoomIn", "Zoom in"))}</button><button class="btn primary" data-act="close-modal">${esc(VT("close", "Close"))}</button></div>`); const m = $1("#modalWrap .modal"); if (m) m.classList.add("vx-lb-modal"); };
  ACT["vx-zoom-step"] = (el, e, c) => { S.ui.vxZoom = Math.max(0.5, Math.min(4, (S.ui.vxZoom || 1) * (+c.v > 0 ? 1.5 : 1 / 1.5))); const i = $1("#vxLbImg"); if (i) i.style.width = (S.ui.vxZoom * 100) + "%"; };
  ACT["vx-pdf"] = (el, e, c) => { const a = attOf(c.v); if (!a) return; openModal(`<h2>${esc(a.name)}</h2><object type="application/pdf" class="vx-pdf-big" data="${esc(attSrc(a))}"><a href="${esc(attSrc(a))}" target="_blank" rel="noopener">${esc(VT("openPdf", "Open the PDF"))}</a></object><div class="row-btns"><button class="btn primary" data-act="close-modal">${esc(VT("close", "Close"))}</button></div>`); const m = $1("#modalWrap .modal"); if (m) m.classList.add("vx-lb-modal"); };

  /* ======================================================================
     12. Point-and-click filter builder in the saved filter dialog (TickTick 28)
     ====================================================================== */
  const FB_FIELDS = () => [["done", VT("fbDone", "Completed")], ["priority", VT("fbPrio", "Priority")], ["dueDate", VT("fbDue", "Due date")], ["plannedDate", VT("fbPlanned", "Planned date")], ["startDate", VT("fbStart", "Start date")], ["labels", VT("fbLabels", "Tags")], ["project", VT("fbProject", "Project")], ["assignees", VT("fbAssignee", "Assignee")], ["title", VT("fbTitle", "Title contains")]];
  const FB_OPS = { done: [["=", VT("fbIs", "is")]], priority: [[">=", VT("fbAtLeast", "at least")], ["=", VT("fbIs", "is")], ["<=", VT("fbAtMost", "at most")], ["!=", VT("fbIsNot", "is not")]],
    dueDate: [["<", VT("fbBefore", "before")], ["<=", VT("fbOnBefore", "on or before")], [">=", VT("fbOnAfter", "on or after")], [">", VT("fbAfter", "after")]], labels: [["in", VT("fbAnyOf", "has any of")], ["not in", VT("fbNoneOf", "has none of")]],
    project: [["in", VT("fbIn", "is in")], ["not in", VT("fbNotIn", "is not in")]], assignees: [["in", VT("fbIs", "is")], ["not in", VT("fbIsNot", "is not")]], title: [["like", VT("fbContains", "contains")]] };
  FB_OPS.plannedDate = FB_OPS.dueDate; FB_OPS.startDate = FB_OPS.dueDate;
  const DATE_VALS = () => [["now/d", VT("fbToday", "today")], ["now+1d/d", VT("tomorrowL", "tomorrow")], ["now+7d/d", VT("fbIn7", "in 7 days")], ["now+30d/d", VT("fbIn30", "in 30 days")], ["now-7d/d", VT("fb7ago", "7 days ago")]];
  const fbQuote = v => (/^[\w./+-]+$/.test(v) ? v : `"${String(v).replace(/"/g, "")}"`);
  function fbValueHTML(r, i) {
    const sel = (opts) => `<select class="ctl sm" data-vx-fb="v" data-i="${i}" aria-label="${esc(VT("fbValue", "Value"))}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(r.v) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    if (r.f === "done") return sel([["false", VT("fbNo", "no")], ["true", VT("fbYes", "yes")]]);
    if (r.f === "priority") return sel([1, 2, 3, 4, 5].map(v => [String(v), (typeof prioLabel === "function" && prioLabel(v)) || String(v)]));
    if (/Date$/.test(r.f)) return sel(DATE_VALS());
    if (r.f === "labels") return sel(allTags().map(x => [x, "#" + x]));
    if (r.f === "project") return sel(activeProjects().map(p => [p.name, p.name]));
    if (r.f === "assignees") return sel(people().map(p => [p, p]));
    return `<input class="ctl sm" data-vx-fb="v" data-i="${i}" value="${esc(r.v || "")}" aria-label="${esc(VT("fbValue", "Value"))}">`;
  }
  function fbQuery(st) {
    return st.rows.filter(r => r.v !== "" && r.v != null).map(r => r.f === "title" ? `title like ${fbQuote("%" + r.v + "%")}` : `${r.f} ${r.op} ${["labels", "project", "assignees"].includes(r.f) ? fbQuote(r.v) : r.v}`).join(st.join === "||" ? " || " : " && ");
  }
  function fbParse(q) {
    const st = { join: /\|\|/.test(q) ? "||" : "&&", rows: [] }; if (!String(q || "").trim()) return st;
    if (/\(|&&.*\|\||\|\|.*&&/.test(q)) return null;
    for (const part of q.split(/&&|\|\|/)) { const m = /^\s*(\w+)\s*(not in|in|like|>=|<=|!=|=|>|<)\s*(.+?)\s*$/i.exec(part); if (!m || !FB_OPS[m[1]]) return null; let v = m[3].replace(/^"|"$/g, ""); if (m[1] === "title") v = v.replace(/^%|%$/g, ""); st.rows.push({ f: m[1], op: m[2].toLowerCase(), v }); }
    return st;
  }
  const defRow = f => { const ops = FB_OPS[f]; const r = { f, op: ops[0][0], v: "" }; const tmp = document.createElement("div"); tmp.innerHTML = fbValueHTML(r, 0); const s = tmp.querySelector("select"); r.v = s ? s.value : ""; return r; };
  function builderHTML(st) {
    return `<div class="vx-fb" role="group" aria-label="${esc(VT("fbTitleA", "Filter builder"))}"><div class="lbl">${esc(VT("fbHead", "Build the filter (no typing needed)"))}</div>
      ${st.rows.map((r, i) => `<div class="vx-fb-row">${i ? `<span class="muted vx-fb-j">${esc(st.join === "||" ? VT("fbOr", "or") : VT("fbAnd", "and"))}</span>` : ""}<select class="ctl sm" data-vx-fb="f" data-i="${i}" aria-label="${esc(VT("fbField", "Field"))}">${FB_FIELDS().map(([v, l]) => `<option value="${v}" ${r.f === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><select class="ctl sm" data-vx-fb="op" data-i="${i}" aria-label="${esc(VT("fbOp", "Condition"))}">${FB_OPS[r.f].map(([v, l]) => `<option value="${esc(v)}" ${r.op === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>${fbValueHTML(r, i)}<button type="button" class="icon-btn sm" data-vx-fbx="${i}" aria-label="${esc(VT("fbRemove", "Remove condition"))}">${ic("x")}</button></div>`).join("")}
      <div class="hstack"><button type="button" class="btn sm" data-vx-fbadd="1">${ic("plus")}${esc(VT("fbAdd", "Add condition"))}</button><label class="lbl vx-fb-match">${esc(VT("fbMatch", "Match"))}<select class="ctl sm" data-vx-fb="join"><option value="&&" ${st.join !== "||" ? "selected" : ""}>${esc(VT("fbAll", "all conditions"))}</option><option value="||" ${st.join === "||" ? "selected" : ""}>${esc(VT("fbAny", "any condition"))}</option></select></label></div>${st.unparsed ? `<p class="muted vx-note">${esc(VT("fbUnparsed", "This query is too complex for the builder. Changing a condition here replaces it."))}</p>` : ""}</div>`;
  }
  function mountBuilder() {
    const form = $1('#modalWrap form[data-form="pj-filter"]'); if (!form || form.querySelector(".vx-fb")) return;
    const q = form.query.value; const parsed = fbParse(q);
    const st = parsed && parsed.rows.length ? parsed : { join: "&&", rows: [defRow("done")], unparsed: !parsed };
    if (!q.trim() || q.trim() === "done = false") { st.rows = [{ f: "done", op: "=", v: "false" }]; st.unparsed = false; }
    form._vxFb = st;
    const lab = form.query.closest("label"); const box = document.createElement("div"); box.className = "vx-fb-box"; lab.parentNode.insertBefore(box, lab);
    const draw = () => { box.innerHTML = builderHTML(st); };
    const write = () => { st.unparsed = false; form.query.value = fbQuery(st); form.query.dispatchEvent(new Event("input", { bubbles: true })); draw(); };
    box.addEventListener("change", e => { const el = e.target; const k = el.dataset.vxFb; if (!k) return; e.stopPropagation(); if (k === "join") st.join = el.value; else { const r = st.rows[+el.dataset.i]; if (k === "f") Object.assign(r, defRow(el.value)); else r[k] = el.value; } write(); });
    box.addEventListener("input", e => { const el = e.target; if (el.dataset.vxFb === "v" && el.tagName === "INPUT") { st.rows[+el.dataset.i].v = el.value; st.unparsed = false; form.query.value = fbQuery(st); form.query.dispatchEvent(new Event("input", { bubbles: true })); } });
    box.addEventListener("click", e => { const x = e.target.closest("[data-vx-fbx]"), a = e.target.closest("[data-vx-fbadd]"); if (!x && !a) return; e.preventDefault(); e.stopPropagation(); if (x) st.rows.splice(+x.dataset.vxFbx, 1); else st.rows.push(defRow("priority")); write(); });
    draw();
  }
  W.fbQuery = fbQuery; W.fbParse = fbParse;

  /* ======================================================================
     13. Logbook timing (Things 61) and app icon badge (Things 11)
     ====================================================================== */
  const LB_KEY = "trellis-vx-linger-v1";
  const lbMode = () => (["daily", "manual"].includes(S.settings.logbookMove) ? S.settings.logbookMove : "immediately");
  let linger = lsGet(LB_KEY, {});
  const saveLinger = () => lsSet(LB_KEY, linger);
  COMPLETE_HOOKS.push(t => { if (lbMode() === "immediately" || !t) return; const r = curRoute(); if (!r || /^(history|logbook|trash|settings)/.test(r)) return; linger[t.id] = { route: r, day: today() }; saveLinger(); });
  function lingering(route) {
    const T = today(); let changed = false; const out = [];
    Object.keys(linger).forEach(id => { const x = linger[id]; const t = S.tasks[id]; if (!t || t.deletedAt || isOpen(t) || (lbMode() === "daily" && x.day < T) || lbMode() === "immediately") { delete linger[id]; changed = true; return; } if (x.route === route) out.push(t); });
    if (changed) saveLinger(); return out;
  }
  W.lingering = lingering;
  AFTER.push(m => {
    if (!m || lbMode() === "immediately") return; const r = curRoute(); const ts = lingering(r); if (!ts.length) return;
    const vb = $1("#viewBody"); const shown = new Set($all("#viewBody .row[data-id]").map(x => x.dataset.id)); const list = ts.filter(t => !shown.has(t.id)); if (!list.length) return;
    vb.insertAdjacentHTML("beforeend", `<div class="group vx-linger"><div class="group-h">${ic("done")}${esc(lbMode() === "daily" ? VT("lingerDaily", "Completed today · moves to the Logbook tonight") : VT("lingerManual", "Completed · stays until you move it to the Logbook"))}<span class="n">${list.length}</span><span style="flex:1"></span><button class="btn sm" data-act="vx-logbook-now">${esc(VT("moveLogbook", "Move to Logbook"))}</button></div>${listHTML(list.sort((a, b) => (a.completedAt || 0) - (b.completedAt || 0)))}</div>`);
  });
  ACT["vx-logbook-now"] = () => { const r = curRoute(); Object.keys(linger).forEach(id => { if (linger[id].route === r) delete linger[id]; }); saveLinger(); renderBody(); toast(VT("movedLogbook", "Moved to the Logbook")); };
  SETTINGS_SECTIONS.push({ id: "vx-logbook", title: () => VT("lbTitle", "Logbook"), html: () => `<label class="lbl">${esc(VT("lbMove", "Move completed items to the Logbook"))}<select class="ctl" data-act-change="vx-set-sel" data-k="logbookMove" style="max-width:280px">${[["immediately", VT("lbNow", "Immediately")], ["daily", VT("lbDaily", "Daily (at the end of the day)")], ["manual", VT("lbManual", "Manually")]].map(([v, l]) => `<option value="${v}" ${lbMode() === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted vx-note">${esc(VT("lbSub", "Daily and Manually keep checked items at the bottom of the list where you completed them, so you can see what you finished. History holds everything completed."))}</p>` });
  ACT["vx-set-sel"] = el => { S.settings[el.dataset.k] = el.value; saveSettings(); scheduleRender(); };
  // App icon badge (Badging API: installed PWA / desktop; ignored where unsupported)
  const badgeMode = () => S.settings.badgeCount || "today";
  function badgeCount() {
    const m = badgeMode(); if (m === "off") return 0; const c = typeof counts === "function" ? counts() : { today: 0, inbox: 0 };
    if (m === "inbox") return c.inbox; if (m === "today-inbox") return c.today + c.inbox;
    if (m === "overdue") { const T = today(); return heldOut(all().filter(t => isOpen(t) && t.due && dateOf(t.due) < T && !["someday", "reference"].includes(t.status))).length; }
    // OmniFocus badge options (wave 5, js/wave5-data.js tests): Due soon = overdue + due inside the due-soon window; Flagged = open flagged.
    if (m === "duesoon") { const T = today(); return heldOut(all().filter(t => isOpen(t) && !["someday", "reference"].includes(t.status) && t.due && (dateOf(t.due) < T || (typeof window.badgeIsDueSoon === "function" ? window.badgeIsDueSoon(t) : typeof isDueSoon === "function" && isDueSoon(t))))).length; } // badgeIsDueSoon: own window (js/wave6-ui.js)
    if (m === "flagged") return heldOut(all().filter(t => isOpen(t) && t.starred && !["someday", "reference"].includes(t.status))).length;
    return c.today;
  }
  let badgeLast = null;
  function updateBadge(force) {
    if (!S.ready) return; let n; try { n = badgeCount(); } catch (e) { return; }
    if (!force && n === badgeLast) return; badgeLast = n; W.badge.push(n);
    try { if (n > 0 && typeof navigator.setAppBadge === "function") Promise.resolve(navigator.setAppBadge(n)).catch(() => {}); else if (typeof navigator.clearAppBadge === "function") Promise.resolve(navigator.clearAppBadge()).catch(() => {}); else if (typeof navigator.setAppBadge === "function") Promise.resolve(navigator.setAppBadge(0)).catch(() => {}); } catch (e) {}
  }
  W.updateBadge = updateBadge;
  let badgeT = null; AFTER.push(() => { clearTimeout(badgeT); badgeT = setTimeout(() => updateBadge(false), 400); });
  setInterval(() => updateBadge(true), 60000);
  SETTINGS_SECTIONS.push({ id: "vx-badge", title: () => VT("badgeTitle", "App icon badge"), html: () => `<label class="lbl">${esc(VT("badgeShow", "Badge count on the app icon"))}<select class="ctl" data-act-change="vx-set-sel" data-k="badgeCount" style="max-width:280px">${[["today", VT("bToday", "Today")], ["today-inbox", VT("bTodayInbox", "Today and Inbox")], ["inbox", VT("bInbox", "Inbox")], ["overdue", VT("bOverdue", "Overdue")], ["duesoon", typeof LX === "function" ? LX("w5d.badgeSoon", "Overdue and due soon") : "Overdue and due soon"], ["flagged", typeof LX === "function" ? LX("w5d.badgeFlagged", "Flagged") : "Flagged"], ["off", VT("bOff", "Off")]].map(([v, l]) => `<option value="${v}" ${badgeMode() === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted vx-note">${esc(VT("badgeSub", "Shows on the installed app (desktop or home-screen web app) where the system supports badges."))}</p>` });

  /* ======================================================================
     Styles (tokens only; works at 400px and in both themes)
     ====================================================================== */
  addStyle(`
  .vx-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 10px}
  .vx-bar .seg button{display:inline-flex;align-items:center;gap:4px}
  .vx-hint{font-size:12px}.vx-note{font-size:12px;margin:4px 0}
  .vx-cols-wrap{overflow-x:auto;padding-bottom:8px;max-width:100%}
  .vx-cols{display:flex;gap:10px;align-items:flex-start;min-width:min-content}
  .vx-col{flex:0 0 240px;width:240px;background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:6px;max-height:calc(100vh - 220px)}
  .vx-col.is-today{border-color:var(--accent)}.vx-col.overdue .vx-col-h b{color:var(--p1)}.vx-col.vx-tray{background:var(--surface)}
  .vx-col.vx-over{outline:2px dashed var(--accent);outline-offset:1px}
  .vx-col-h{display:flex;align-items:baseline;gap:6px;font-size:13px}.vx-col-h .sp{flex:1}.vx-col-h .n{font-size:12px;color:var(--muted)}
  .vx-col-b{display:flex;flex-direction:column;gap:6px;overflow-y:auto;min-height:40px}
  .vx-empty{font-size:12px;margin:4px 2px}
  .vx-card{display:flex;gap:8px;align-items:flex-start;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:8px;cursor:pointer}
  .vx-card:focus-visible,.kb-card:focus-visible,[data-sp-card]:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
  .vx-card .row-title{font-size:13px}.vx-card .row-meta{font-size:11px}.vx-tm{color:var(--accent);font-size:12px}
  .vx-cap{font-size:12px;display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;color:var(--muted);margin:0}
  .vx-cap.over .vx-free{color:var(--p1);font-weight:600}
  .vx-bar{position:relative}.vx-bar i.vx-bar,.vx-cap .vx-bar{display:block;width:100%;height:4px;border-radius:4px;background:var(--line);overflow:hidden}
  .vx-cap .vx-bar b{display:block;height:100%;background:var(--accent);border-radius:4px}.vx-cap.over .vx-bar b{background:var(--p1)}
  .vx-evs{display:flex;flex-direction:column;gap:4px}
  .vx-ev{display:flex;gap:6px;align-items:center;font-size:12px;border-left:3px solid var(--accent);background:var(--accent-soft);border-radius:6px;padding:4px 6px;min-width:0}
  .vx-ev .i{width:13px;height:13px;flex:none}.vx-ev-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .vx-rules-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.vx-rules-p{flex:1 1 220px;min-width:0;font-size:13px}
  .vx-prules summary{cursor:pointer;font-size:12px;color:var(--muted)}.vx-prules-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin-top:6px}
  .vx-lrow .group{margin-top:8px}
  .vx-chart{margin:10px 0 0}.vx-chart figcaption{font-size:13px;margin-bottom:4px}
  .vx-svg{width:100%;height:auto;max-height:200px;display:block;overflow:visible}
  .vx-grid{stroke:var(--line);stroke-width:1}.vx-ax{fill:var(--muted);font-size:11px;font-family:var(--f-body)}
  .vx-line{fill:none;stroke:var(--accent);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
  .vx-dot{fill:var(--accent);stroke:var(--surface);stroke-width:2}.vx-hit{fill:transparent;cursor:default}.vx-pt:hover .vx-dot{r:6}
  .vx-tbl{margin-top:8px;font-size:13px}.vx-tbl summary{cursor:pointer;color:var(--muted)}
  .vx-sum-g{display:flex;flex-wrap:wrap;gap:10px}.vx-sum-c{flex-wrap:wrap;margin:10px 0}
  .vx-sum-out{width:100%;min-height:260px;font-size:12px}
  .vx-wl-x{margin-left:8px;padding:2px 8px}
  .vx-celebrate{margin-top:10px;flex-wrap:wrap}
  .vx-confetti{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999}
  .vx-focus{margin:8px 0;display:flex;flex-direction:column;gap:10px}.vx-fnotes{width:100%;min-height:90px}
  .vx-snd{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.vx-snd .lbl{display:flex;align-items:center;gap:6px}
  .vx-pcal{display:flex;flex-direction:column;gap:10px}.vx-pc-title{min-width:140px;text-align:center}
  .vx-pc-wrap{overflow-x:auto;max-width:100%}
  .vx-pc-grid{display:grid;grid-template-columns:repeat(7,minmax(96px,1fr));gap:4px;min-width:680px}
  .vx-pc-wd{font-size:12px;color:var(--muted);padding:2px 4px}
  .vx-pc-cell{min-height:92px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:4px;display:flex;flex-direction:column;gap:4px}
  .vx-pc-cell.out{opacity:.55}.vx-pc-cell.is-today{border-color:var(--accent)}.vx-pc-cell.vx-over{outline:2px dashed var(--accent)}
  .vx-pc-d{font-size:11px;color:var(--muted)}.vx-pc-cell .vx-card{padding:4px 6px}.vx-pc-cell .vx-card .row-meta{display:none}
  .vx-pc-tray .vx-col{flex:1 1 auto;width:auto;max-height:none}
  .vx-notes{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
  .vx-note{cursor:pointer;display:flex;flex-direction:column;gap:6px;min-width:0}.vx-note h3{margin:0;font-size:15px;display:flex;gap:6px;align-items:center}.vx-note p{margin:0;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
  .vx-notechip,.vx-pinchip{display:inline-flex;align-items:center;gap:3px}.vx-pinic .i,.vx-pinchip .i{width:12px;height:12px}
  .row.vx-drop-b{box-shadow:inset 0 2px 0 var(--accent)}.row.vx-drop-a{box-shadow:inset 0 -2px 0 var(--accent)}
  .kb-h[draggable="true"]{cursor:grab}.kb-col.vx-bover{outline:2px dashed var(--accent);outline-offset:1px}.kb-col.vx-col-drag{opacity:.6}
  .vx-prev{margin:4px 0 8px}.vx-prev video{width:100%;max-height:240px;border-radius:8px;background:var(--surface-2)}
  .vx-prev object{width:100%;height:220px;border:1px solid var(--line);border-radius:8px;display:block;margin-bottom:4px}
  .vx-zoomable{cursor:zoom-in}.vx-lb-modal{max-width:min(96vw,1100px)}
  .vx-lb{overflow:auto;max-height:70vh;text-align:center;background:var(--surface-2);border-radius:8px}.vx-lb img{width:100%;height:auto;display:inline-block}
  .vx-pdf-big{width:100%;height:70vh;border:1px solid var(--line);border-radius:8px}
  .vx-fb{border:1px solid var(--line);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--surface-2)}
  .vx-fb-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.vx-fb-row select,.vx-fb-row input{max-width:100%}.vx-fb-j{font-size:12px;min-width:24px}
  .vx-fb-match{display:flex;align-items:center;gap:6px;font-size:12px}
  .vx-feed{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:13px}.vx-feed-url{overflow-wrap:anywhere}.vx-feed-add{flex-wrap:wrap}
  .vx-linger .row{opacity:.8}
  @media (max-width:520px){.vx-col{flex-basis:78vw;width:78vw}}
  `);
})();
