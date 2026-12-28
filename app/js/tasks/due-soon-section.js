/* Settings → Overdue and due soon: the section's HTML (section fd-dates), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/tasks/due-soon.js, which hands the names it needs over in Lazy.ctx("fd-dates"). Loads lazily: the Lazy group
 * "fd-dates" (js/tasks/due-soon.js), when Settings first draws the section. Tests: fixes-data.smoke.js. */
"use strict";
(function () {
  const FD = LXP("fd.");
  const C = Lazy.ctx("fd-dates");
  const { sw, SOON_OPTS, soonDays } = C;
  C["fd-dates"] = () =>
    sw("plannedOverdue", pastPlannedOverdue(), FD("pOverSet", "Treat past planned dates as overdue"), FD("pOverSetSub", "Like Todoist, a task whose date has passed shows under Overdue and matches the “overdue” filter. On by default in the Todoist quick-add style, which stores a task's date as its planned date."))
    + `<label class="lbl">${esc(FD("soonSet", "Due soon means due within"))}<select class="ctl" data-act-change="fd-set-sel" data-k="dueSoonDays" data-num="1" style="max-width:200px">${SOON_OPTS.map(([n, l]) => `<option value="${n}" ${soonDays() === n ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label><p class="muted" style="margin:0;font-size:12px">${esc(FD("soonSetSub", "Used by the Due soon view, the Forecast and the orange due date on task rows."))}</p>`;
})();
