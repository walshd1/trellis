/* Past planned dates count as overdue (window.isPlannedOverdue; prefix fd). */
"use strict";
(() => {
  const FD = LXP("fd.");

  /* ======================================================================
     3. Past planned dates count as overdue (Todoist "date")
     ====================================================================== */
  const pastPlannedOverdue = () => S.settings.plannedOverdue == null ? S.settings.quickAddMode === "todoist" : !!S.settings.plannedOverdue;
  window.pastPlannedOverdue = pastPlannedOverdue;
  /** Open task whose planned day has passed (and whose deadline doesn't already put it in Today's due groups). */
  window.isPlannedOverdue = t => { if (!pastPlannedOverdue() || !t || !t.planned || !isOpen(t)) return false; const T = today(); return dateOf(t.planned) < T && (!t.due || dateOf(t.due) > T); };
  window.plannedOverdueTasks = () => heldOut(areaFiltered(all()).filter(t => isPlannedOverdue(t) && !["someday", "reference"].includes(t.status)));
  if (typeof Filter !== "undefined") ["compile", "search"].forEach(k => { const o = Filter[k]; if (typeof o === "function") Filter[k] = (q, c) => o(q, Object.assign({ plannedOverdue: pastPlannedOverdue() }, c || {})); });
  ROW_META.push(t => isPlannedOverdue(t) ? `<span class="m-over fd-pover" title="${esc(FD("pOverTip", "Planned for {date}", { date: fmtDate(dateOf(t.planned)) }))}">${ic("clock")}${esc(FD("pOver", "Overdue"))}</span>` : "");
})();
