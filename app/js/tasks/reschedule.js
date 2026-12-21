/* Rescheduling (tt): Reschedule on Today's Overdue group moves every overdue task, and tasks drag between days in
 * Upcoming.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  const { dayKey } = TTX._h;
  /* Reschedule every overdue task (Todoist: "Reschedule" on the Overdue group in Today). */
  AFTER.push(m => {
    if (!m || m.kind !== "today") return;
    const gh = $("#viewBody .group-h.overdue"); if (!gh || gh.querySelector('[data-act="tt-resched"]')) return;
    gh.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm tt-resched" data-act="tt-resched">${ic("cal")}${esc(TT("resched", "Reschedule"))}</button>`);
  });
  // Past-deadline tasks, plus tasks whose planned date passed when that counts as overdue (Todoist date; js/tasks/planned-overdue.js).
  const overdueTasks = () => { const T = today(); return heldOut(areaFiltered(all()).filter(t => isOpen(t) && ((t.due && dateOf(t.due) < T) || (typeof isPlannedOverdue === "function" && isPlannedOverdue(t))) && !["someday", "reference"].includes(t.status))); };
  const reschedField = t => (t.due && dateOf(t.due) < today()) || !t.planned ? "due" : "planned";

  /* Drag tasks between days in Upcoming (Todoist): each day group with tasks becomes a drop target. */
  AFTER.push(m => {
    if (!m || m.kind !== "upcoming") return;
    const T = today();
    $$("#viewBody .group").forEach(g => {
      const row = g.querySelector(".row[data-id]"); if (!row || g.querySelector(".group-h.overdue")) return;
      const t = S.tasks[row.dataset.id]; const d = t && (typeof upcomingDay === "function" ? upcomingDay(t, T) : dayKey(t)); if (!d) return;
      if (!t.due && !t.planned) return;
      g.dataset.ttDay = d;
    });
  });
  const dragId = e => TrellisInbound.dragId(e) || ""; // inbound boundary (lib/inbound.js): another app can drop any text
  document.addEventListener("dragover", e => { const g = e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (!g) return; e.preventDefault(); g.classList.add("tt-over"); });
  document.addEventListener("dragleave", e => { const g = e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (g && !g.contains(/** @type {Node} */ (e.relatedTarget))) g.classList.remove("tt-over"); });
  document.addEventListener("drop", e => {
    const g = e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (!g) return;
    e.preventDefault(); g.classList.remove("tt-over"); const id = dragId(e); const t = id && Object.prototype.hasOwnProperty.call(S.tasks, id) ? S.tasks[id] : null; if (!t) return; moveToDay(t, g.dataset.ttDay);
  });
  /** Move task t to day d in Upcoming: its planned date when that is what shows it there, else its due date (time kept). → whether it moved */
  function moveToDay(t, d) {
    const key = t.planned && (!t.due || dateOf(t.planned) <= dateOf(t.due)) && typeof upcomingDay === "function" && upcomingDay(t, today()) === dateOf(t.planned) ? "planned" : "due";
    const old = t[key]; if (!old || dateOf(old) === d) return false;
    updateTask(t.id, { [key]: d + String(old).slice(10) });
    toast(TT("movedDay", "Moved “{title}” to {when}", { title: t.title.slice(0, 40), when: fmtDate(d).toLowerCase() }), () => updateTask(t.id, { [key]: old }));
    return true;
  }
  W.moveToDay = moveToDay;

  Object.assign(TTX._h, { overdueTasks, reschedField });

  addStyle(`
  .tt-resched{margin-left:auto}
  .group.tt-over{outline:2px dashed var(--accent);outline-offset:2px;border-radius:10px}
  `);
})();
