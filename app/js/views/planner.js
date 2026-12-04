/* Day-column cards, Filters popover, Today / Upcoming boards, Planner (VX: test hook; prefix vx).
 * Loads at start-up (an index.html script), main global VX.
 * ACT handlers: vx-f-assignee, vx-save-view, vx-layout, vx-pl-nav, vx-pl-n. Registers: ROUTES, AFTER ×2, NAV_EXTRA
 *   ×2, BODY, Layers: filterState, activeFilterCount, areaFiltered, body:today, body:upcoming. Settings written:
 *   boards. Stored: layout vxLayout:, layout vxPlN. Strings: lzf.*. Routes: today, upcoming, planner, project-<id>.
 * Tests: views-extra.smoke.js.
 */
"use strict";
(function () {
  const VT = LXP("vx.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = window.VX = { spoken: [], celebrations: 0, badge: [], sound: null };
  const icn = (name, fb) => ic(ICONS[name] ? name : fb || "list");
  Object.assign(ICONS, Object.assign({
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
    zoom: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M11 8v6M8 11h6"/>',
    sound: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  }, ICONS));
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "vx-ics": "calendar", "vx-track": "time", "vx-logbook": "general", "vx-badge": "appearance" });
  const fmtM = m => { m = Math.max(0, Math.round(m || 0)); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`; };
  const hm = hmToMin;
  const minOf = s => (s && hasTime(s) ? +s.slice(11, 13) * 60 + +s.slice(14, 16) : null);
  const dayName = d => parseYmd(d).toLocaleDateString(undefined, { weekday: "short" });
  const dayShort = d => parseYmd(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const typing = isTypingEl;
  const spentMin = t => (typeof SP !== "undefined" && SP.tsdOf ? SP.sumTsd(SP.tsdOf(t)) / 60 : t.timeSpent || 0);
  const leftMin = t => Math.max(0, (t.estimate || 0) - spentMin(t));
  const curRoute = () => (S.search ? "search" : String(S.route || ""));
  /** Copy text to the clipboard and toast msg, or toast that copying failed. */
  const copyText = (txt, msg) => Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(txt)).then(() => toast(msg), () => toast(VT("copyFail", "Couldn't copy. Select the text and copy it yourself.")));
  const lsGet = (k, d) => { try { const v = SafeJSON.or(localStorage.getItem(k), null); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  /* ======================================================================
     0. Shared: cards, day columns, planning a task on a day
     ====================================================================== */
  function cardHTML(t, o = {}) {
    const tm = minOf(t.start) != null && dateOf(t.start) === o.day ? minOf(t.start) : minOf(t.due) != null && dateOf(t.due) === o.day ? minOf(t.due) : null;
    const meta = typeof rowMeta === "function" ? rowMeta(t, { noProject: !!o.noProject }).slice(0, 3).join("") : "";
    return `<div class="vx-card kcard ${isDoneStatus(t) ? "is-done" : ""}" data-act="open" data-id="${t.id}" data-board-card="${t.id}" tabindex="0" draggable="true" data-vx-card="${t.id}" role="listitem" aria-label="${esc(t.title || "Untitled")}">
      <button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="${esc(isDoneStatus(t) ? VT("reopen", "Mark not done") : VT("complete", "Complete"))}">${ic("check")}</button>
      <div class="row-main"><div class="row-title">${tm != null ? `<span class="mono vx-tm">${esc(fmtTime(`${pad(Math.floor(tm / 60))}:${pad(tm % 60)}`))}</span> ` : ""}${VS(t, "pinned") ? `<span class="vx-pinic" title="${esc(VT("pinned", "Pinned"))}">${icn("pin")}</span>` : ""}${esc(t.title) || "<em>Untitled</em>"}</div>${meta ? `<div class="row-meta">${meta}</div>` : ""}</div></div>`;
  }
  /** The calendar events on day d (listCalEvents, filtered by calEventsOn), or [] when the calendar is not there. */
  function eventsOn(d) {
    try { const list = typeof listCalEvents === "function" ? listCalEvents(d, d) : []; return typeof calEventsOn === "function" ? calEventsOn(d, list) : []; } catch (e) { return []; }
  }
  /** A calendar event chip for day d: its time (All day, its start, or Continues) and title. */
  const evChip = (e, d) => { const allDay = e.allDay || String(e.start).length === 10; const tm = allDay ? VT("allDay", "All day") : String(e.start).slice(0, 10) === d ? fmtTime(String(e.start).slice(11, 16)) : VT("continues", "Continues"); return `<div class="vx-ev" role="listitem" title="${esc(`${tm} · ${e.title} (${e.source || "Calendar"})`)}">${ic("cal")}<span class="mono">${esc(tm)}</span><span class="vx-ev-t">${esc(e.title)}</span></div>`; };
  /** One day column. o: {cap, title, tray, empty} */
  function dayColHTML(d, tasks, o = {}) {
    const T = today(); const evs = o.tray || d == null ? [] : eventsOn(d);
    const head = o.title || (d === T ? VT("today", "Today") : d === addDays(T, 1) ? VT("tomorrow", "Tomorrow") : dayName(d));
    return `<section class="vx-col ${d === T ? "is-today" : ""} ${o.cls || ""}" data-vx-col data-vx-day="${d == null ? "" : d}" ${o.noDrop ? 'data-vx-nodrop="1"' : ""} aria-label="${esc(head + (d && !o.title ? " " + dayShort(d) : ""))}">
      <header class="vx-col-h"><b>${esc(head)}</b>${d && !o.title ? `<span class="muted">${esc(dayShort(d))}</span>` : ""}<span class="sp"></span><span class="n">${tasks.length}</span></header>
      ${o.cap ? capLineHTML(d, tasks, o.tray) : ""}
      <div class="vx-col-b" role="list">${evs.length ? `<div role="listitem"><div class="vx-evs" role="list">${evs.map(e => evChip(e, d)).join("")}</div></div>` : ""}${tasks.map(t => cardHTML(t, { day: d })).join("") || `<p class="muted vx-empty" role="listitem">${esc(o.empty || VT("dropHere", "Nothing planned. Drop a task here."))}</p>`}</div></section>`;
  }
  /** Plan task on day d (null → unplan). Keeps a time of day; planned date when it has one (or none at all), else the due date. */
  function planOn(t, d) {
    if (!t) return false;
    const prev = { planned: t.planned || null, due: t.due || null, myDay: VS(t, "myDay") || null, status: t.status };
    if (d == null) { if (!t.planned && !VS(t, "myDay")) { toast(VT("cantUnplan", "This task's day comes from its due date. Clear the due date in its details.")); return false; } updateTask(t.id, { planned: null, myDay: null }); }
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
  /** Merge overlapping [start, end] minute intervals into a sorted list of disjoint ones. */
  function merge(iv) { const s = iv.filter(x => x[1] > x[0]).sort((a, b) => a[0] - b[0]); const out = []; s.forEach(x => { const l = out[out.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else out.push(x.slice()); }); return out; }
  const overlap = (iv, a, b) => merge(iv).reduce((n, x) => n + Math.max(0, Math.min(b, x[1]) - Math.max(a, x[0])), 0);
  /** The minutes taken by timed calendar events on day d, as [start, end] intervals (an event without an end takes an hour). */
  function eventIntervals(d) {
    return eventsOn(d).filter(e => !(e.allDay || String(e.start).length === 10)).map(e => {
      const s = String(e.start).slice(0, 10) < d ? 0 : minOf(e.start); const en = !e.end ? s + 60 : String(e.end).slice(0, 10) > d ? 1440 : minOf(e.end);
      return [s, en == null ? s + 60 : en];
    });
  }
  /** The minutes taken by time blocks on day d (the calendar's blocks, else timed task starts with their estimates), as intervals. */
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
  /** A day column's capacity line: planned work against the free time in working hours (over capacity marked); the tray shows the free time left today. */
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
  // Layers "filterState" / "activeFilterCount" (js/core/ui-base.js): the vx- scopes keep their own filters, with an assignee
  Layers.add("filterState", (args, inner) => {
    const scope = args[0]; if (!isVx(scope)) return inner(args);
    S.ui.vxF = S.ui.vxF || {};
    return (S.ui.vxF[scope] = Object.assign({ ctx: [], ctxMode: "any", noContext: false, tags: [], energy: null, time: null, project: "", area: "", due: "", prio: [], assignee: "", q: "" }, S.ui.vxF[scope] || {}));
  });
  Layers.add("activeFilterCount", (args, inner) => { const scope = args[0]; const n = inner(args); return isVx(scope) ? n + (filterState(scope).assignee ? 1 : 0) : n; });
  /** Apply a view's filter popover (scope) to a task list, assignees included; unchanged when nothing is filtered. */
  function applyVx(list, scope) {
    if (!scope || !activeFilterCount(scope)) return list;
    const f = filterState(scope); let out = applyNextFilters(list, f);
    if (f.assignee) out = out.filter(t => [].concat(t.assignees || [], t.assignee || []).some(n => String(n).toLowerCase() === f.assignee.toLowerCase()));
    return out;
  }
  W.applyVx = applyVx;
  /** Run fn with areaFiltered narrowed by the view's filters (so every group and count of the original view honours them). */
  function withFilter(scope, fn) { // an outermost Layers "areaFiltered" (js/core/ui-base.js) for the length of fn
    if (!scope || !activeFilterCount(scope)) return fn();
    const off = Layers.add("areaFiltered", (args, inner) => applyVx(inner(args), scope));
    try { return fn(); } finally { off(); }
  }
  const people = () => [...new Set((S.settings.people || []).map(p => p.name).concat(all().map(t => t.assignee).filter(Boolean)))].sort();
  /** The filter popover of a view: date (overdue, today, this week, no due date), assignee and the other filters, and Save as view. */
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
  /** A view's toolbar: List / Board layout (Today and Upcoming), the filter button with its count, and extra controls. */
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
  {
    Layers.add("body:today", (a, inner) => {
      const bar = barHTML("today");
      if (layoutOf("today") !== "board") return bar + withFilter("vx-today", () => inner(a));
      const s = todaySets("vx-today"); const T = today();
      let cols = "";
      if (s.over.length) cols += dayColHTML(T, s.over, { title: VT("overdue", "Overdue"), cls: "overdue", noDrop: true, empty: "" });
      cols += dayColHTML(T, s.tod.concat(s.plan), { cap: true, empty: VT("nothingToday", "Nothing for today. Drop a task here.") });
      if (s.eve.length) cols += dayColHTML(T, s.eve, { title: VT("evening", "This Evening"), noDrop: true });
      return bar + `<div class="vx-cols-wrap"><div class="vx-cols" data-vx-cols>${cols}</div></div>`;
    });
    Layers.add("body:upcoming", (a, inner) => {
      const bar = barHTML("upcoming");
      if (layoutOf("upcoming") !== "board") return bar + withFilter("vx-upcoming", () => inner(a));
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
    });
  }

  /* ======================================================================
     3. Planner (SP-P01, SP-P08, SP-P12)
     ====================================================================== */
  ROUTES.push(route => route === "planner" ? { kind: "vx-planner", title: VT("planner", "Planner"), sub: VT("plannerSub", "The coming days side by side. Drag tasks between days or from Unplanned; capacity counts your work hours and calendar events."), wide: true,
    get defaults() { return { status: "next", planned: (S.ui.vxPl && S.ui.vxPl.from) || today() }; }, placeholder: VT("plannerPh", "Add a task planned for the first day shown") } : null);
  NAV_EXTRA.push({ group: "more", route: "planner", label: VT("planner", "Planner"), icon: "cal" });
  /* The "reports" Lazy group (its stubs: js/views/boards.js) */
  Lazy.group("reports", { files: ["js/views/reports.js"], key: "featReports", eager: "idle", kb: 15, area: "views",
    label: () => LX("lzf.reports", "Summary"), help: () => LX("lzf.reportsH", "The Summary report of what you completed. Turning it off also hides the Progress charts and the Finish day celebration.") });
  NAV_EXTRA.push({ group: "more", route: "summary", lazy: "reports", label: VT("summary", "Summary"), icon: "chart" }); // hidden while Features → Summary is off (js/views/boards.js)
  const plState = () => (S.ui.vxPl = S.ui.vxPl || { from: today(), n: lpGet("vxPlN", 5) });
  /** The open tasks the Planner shows on day d (today: Today's sets; another day: planned, due or starting then). */
  function plannerDayTasks(d) {
    const T = today();
    if (d === T) { const s = todaySets(null); return [...new Set(s.over.concat(s.tod, s.plan, s.eve))]; }
    const ts = heldOut(areaFiltered(all()).filter(isOpen).filter(t => !["reference", "someday"].includes(t.status)));
    return ts.filter(t => (typeof upcomingDay === "function" ? upcomingDay(t, T) : t.due && dateOf(t.due)) === d).sort((a, b) => (minOf(a.start) ?? 9999) - (minOf(b.start) ?? 9999) || byDefault(a, b));
  }
  /** The Planner tray: available next actions with no due or planned date and not in My Day, sorted as Next. */
  function trayTasks() {
    const c = ctx(); const later = Engine.laterMap(S.projects, all());
    return Engine.sortNext(areaFiltered(all()).filter(t => Engine.isAvailable(t, c, later) && !t.due && !t.planned && !VS(t, "myDay") && !(t.start && dateOf(t.start) >= today())), c, S.settings.priorities).slice(0, 60);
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
  /** The planner's columns and their cards, for moving between cards with the keyboard. */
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
  W._h = { VT, curRoute, eventIntervals, hm, lsGet, lsSet, overlap, workHours, spentMin, $1, $all, copyText, dayShort, fmtM, icn, applyVx, barHTML, cardHTML, dayColHTML, people };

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
  .vx-cap.over .vx-free{color:oklch(from var(--p1) clamp(var(--ink-min, 0), l, var(--ink-max, 1)) c h);font-weight:600} /* inkColor: AA on every theme (KA11Y) */
  .vx-bar{position:relative}.vx-bar i.vx-bar,.vx-cap .vx-bar{display:block;width:100%;height:4px;border-radius:4px;background:var(--line);overflow:hidden}
  .vx-cap .vx-bar b{display:block;height:100%;background:var(--accent);border-radius:4px}.vx-cap.over .vx-bar b{background:var(--p1)}
  .vx-evs{display:flex;flex-direction:column;gap:4px}
  .vx-ev{display:flex;gap:6px;align-items:center;font-size:12px;border-left:3px solid var(--accent);background:var(--accent-soft);border-radius:6px;padding:4px 6px;min-width:0}
  .vx-ev .i{width:13px;height:13px;flex:none}.vx-ev-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  @media (max-width:520px){.vx-col{flex-basis:78vw;width:78vw}}
  `);
})();
