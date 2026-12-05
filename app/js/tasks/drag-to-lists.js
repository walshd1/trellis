/* Drop tasks on Today / Tomorrow / Upcoming / Calendar in the sidebar, or on an Upcoming day (prefix fx).
 * Loads at start-up (an index.html script).
 * ACT handlers: fx-up-quick, form:fx-up-pick, fx-hand-slot, fx-hand-drop. Registers: AFTER, DROP_TARGETS.
 * Tests: fixes-ui.smoke.js.
 */
"use strict";
(() => {
  const FX = LXP("fx.");
  const $1 = (s, r = document) => r.querySelector(s);
  const T0 = () => today();
  const openTasks = ts => ts.filter(t => t && !t.deletedAt && !isDoneStatus(t));

  /* ======================================================================
     2. Sidebar drops: Today / Tomorrow / Upcoming / Calendar
     ====================================================================== */
  if (typeof STATUS_DROP !== "undefined") Object.assign(STATUS_DROP, { today: "today", tomorrow: "tomorrow", upcoming: "upcoming", calendar: "calendar" });
  /** Plan the open tasks ts on day (inbox and someday ones become Next), with a toast naming the list and Undo. → false when nothing changed */
  function planOn(ts, day, label) {
    const moving = openTasks(ts).filter(t => dateOf(t.planned || "") !== day || t.status === "inbox" || t.status === "someday"); if (!moving.length) return false;
    const before = moving.map(t => [t.id, { planned: t.planned || null, status: t.status, evening: t.evening || null }]);
    moving.forEach(t => { const patch = { planned: day + (t.planned && t.planned.length > 10 ? t.planned.slice(10) : "") }; if (t.status === "inbox" || t.status === "someday") patch.status = "next"; if (t.evening && t.evening !== day) patch.evening = null; updateTask(t.id, patch); });
    toast(FX("plannedOn", "Planned {count} for {when}", { count: moving.length, when: label || fmtDate(day).toLowerCase() }), () => before.forEach(([id, b]) => { if (S.tasks[id]) updateTask(id, b); }));
    if (S.openId && typeof renderDrawer === "function" && S.tasks[S.openId]) renderDrawer();
    scheduleRender(); return true;
  }
  /** The "Plan for…" dialog after a drop on Upcoming: tomorrow, this weekend, next week or a date. */
  function upcomingPicker(ids) {
    const T = T0(); const sat = (() => { let d = addDays(T, 1); while (parseYmd(d).getDay() !== 6) d = addDays(d, 1); return d; })();
    const mon = (() => { let d = addDays(T, 1); while (parseYmd(d).getDay() !== 1) d = addDays(d, 1); return d; })();
    openModal(`<form data-form="fx-up-pick" class="stack" data-ids="${esc(ids.join(","))}"><h2>${esc(FX("upPickTitle", "When?"))}</h2><p class="sub">${esc(FX("upPickSub", "Pick the day to plan {count} for. It shows in Upcoming on that day.", { count: ids.length }))}</p>
      <div class="hstack" style="flex-wrap:wrap;gap:6px">${[[addDays(T, 1), FX("tomorrow", "Tomorrow")], [sat, FX("weekend", "This weekend")], [mon, FX("nextWeek", "Next week")]].map(([d, l]) => `<button type="button" class="chip btnchip" data-act="fx-up-quick" data-v="${d}">${esc(l)}</button>`).join("")}</div>
      <label class="lbl">${esc(FX("date", "Date"))}<input class="ctl" type="date" name="d" value="${addDays(T, 1)}" min="${T}" required></label>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(FX("cancel", "Cancel"))}</button><button class="btn primary">${esc(FX("plan", "Plan"))}</button></div></form>`);
  }
  const pickIds = () => { const f = $1('#modalWrap [data-form="fx-up-pick"]'); return f ? f.dataset.ids.split(",").filter(id => S.tasks[id]) : []; };
  ACT["fx-up-quick"] = el => { const ids = pickIds(); closeModal(); planOn(ids.map(id => S.tasks[id]), el.dataset.v); };
  ACT["form:fx-up-pick"] = f => { const ids = pickIds(); const d = f.d.value; if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return; closeModal(); planOn(ids.map(id => S.tasks[id]), d); };
  /** Hand the first open task of a drop on Calendar to the calendar (a view with a time grid) to place it by dragging. → false without one */
  function calendarHand(ts) {
    const t = openTasks(ts)[0]; if (!t) return false;
    const mode = typeof calMode === "function" ? calMode() : "day";
    const m = mode === "schedule" ? "week" : mode === "month" ? "day" : mode; // a view with a time grid to drop on
    S.ui.calHand = { id: t.id, start: t.start || null }; S.ui.calPanelClosed = false;
    go(`calendar-${m}-${T0()}`);
    return true;
  }
  DROP_TARGETS.push({ routes: ["today", "tomorrow", "upcoming", "calendar"], drop: (ts, route) => {
    if (route === "today") return planOn(ts, T0(), FX("today", "today"));
    if (route === "tomorrow") return planOn(ts, addDays(T0(), 1), FX("tomorrowLc", "tomorrow"));
    if (route === "upcoming") { const ids = openTasks(ts).map(t => t.id); if (!ids.length) return false; upcomingPicker(ids); return true; }
    return calendarHand(ts);
  } });
  AFTER.push(m => {
    if (!m || m.kind !== "calendar" || !S.ui.calHand) return;
    const h = S.ui.calHand; const t = S.tasks[h.id];
    if (!t || isDoneStatus(t) || t.deletedAt || (t.start || null) !== h.start) { S.ui.calHand = null; return; } // scheduled (or gone): hand is empty
    const root = $1("#viewBody .tcal"); if (!root || root.querySelector(".fx-hand")) return;
    root.insertAdjacentHTML("afterbegin", `<div class="callout fx-hand" role="status"><span class="fx-hand-t" draggable="true" data-cal-plan="${esc(t.id)}" title="${esc(FX("handDrag", "Drag onto a time"))}">${ic("cal")}<b>${esc(t.title || FX("untitled", "Untitled"))}</b></span><span class="muted">${esc(FX("handSub", "In hand: drag it onto a time or click a time slot."))}</span><span class="sp"></span><button type="button" class="btn sm" data-act="fx-hand-slot">${esc(FX("handSlot", "Next free slot"))}</button><button type="button" class="btn sm" data-act="fx-hand-drop">${esc(FX("handDrop", "Put down"))}</button></div>`);
  });
  ACT["fx-hand-slot"] = () => { const h = S.ui.calHand; if (!h) return; S.ui.calHand = null; if (typeof calScheduleTask === "function") calScheduleTask(h.id, typeof calDay === "function" ? calDay() : T0()); scheduleRender(); };
  ACT["fx-hand-drop"] = () => { S.ui.calHand = null; scheduleRender(); };
  document.addEventListener("click", e => {
    const h = S.ui.calHand; if (!h || !e.target.closest) return;
    const col = e.target.closest("#viewBody [data-cal-col]"); if (!col || e.target.closest("[data-cal-block], button, a, input")) return;
    e.preventDefault(); e.stopPropagation();
    const t = S.tasks[h.id]; if (!t || typeof calMoveBlock !== "function") return;
    const prev = { start: t.start || null, relStart: t.relStart || null }; S.ui.calHand = null;
    calMoveBlock(h.id, col.dataset.calCol, typeof calMinAt === "function" ? calMinAt(col, e.clientY) : 9 * 60);
    toast(FX("handPlaced", "Scheduled “{title}”", { title: (t.title || "").slice(0, 40) }), () => updateTask(h.id, prev));
  }, true);

  /* ======================================================================
     6. Upcoming: drop an undated task on a day → planned for that day
     ====================================================================== */
  document.addEventListener("drop", e => {
    const g = e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (!g) return;
    let id = ""; try { id = e.dataTransfer.getData("application/x-trellis-task") || e.dataTransfer.getData("text/plain"); } catch (err) {}
    const t = S.tasks[id]; if (!t || t.due || t.planned) return; // dated tasks: js/tasks/todoist-ticktick-extras.js moves them (time kept)
    e.preventDefault(); e.stopImmediatePropagation(); g.classList.remove("tt-over");
    planOn([t], g.dataset.ttDay);
  }, true);

  addStyle(`
    .fx-hand{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 10px} .fx-hand .sp{flex:1}
    .fx-hand-t{display:inline-flex;align-items:center;gap:6px;cursor:grab;padding:4px 8px;border:1px dashed var(--accent);border-radius:8px;background:var(--accent-soft);max-width:100%}
    .fx-hand-t b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:40ch}
    .group.up-day .muted.pad{font-size:12px;padding:6px 10px;border:1px dashed var(--line);border-radius:8px;margin:4px 0}
  `);
})();
