"use strict";
/* Trellis: a completed task shows whether it met its due date (docs/benchmarks/GAPS-INDUSTRY.md row T36).
 *
 * What it is: the task panel of a completed task with a due date gets one line: "Completed on time" (also when it
 * was done before the due day), or "Completed late" with the number of days after the due day. Days are calendar
 * days on this device: the day of `completedAt` against the day of `due`, so a time of day on either does not count.
 * A cancelled task, a task without a due date and one without a completion time (imported, or a checklist item
 * turned into a task) show nothing. Nothing new is stored.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds a
 * DRAWER_SECTIONS entry (.plot-row).
 * API: Plane.metDue(task) → {late: whole days after the due day, 0 when on time} or null when there is nothing to say.
 * Tests: test/industry-gaps.smoke.js (IG-36), test/industry-gaps.test.js (IGU-31).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.ot.");
  /** Whether a completed task met its due day; see the file header. */
  function metDue(t) {
    if (!t || t.deletedAt || t.cancelled || !isDoneStatus(t) || !t.due || !t.completedAt) return null;
    const due = String(t.due).slice(0, 10), done = ymd(new Date(t.completedAt)); if (!/^\d{4}-\d\d-\d\d$/.test(due) || !/^\d{4}/.test(done)) return null;
    return { late: Math.max(0, diffDays(due, done)) };
  }
  Plane.metDue = metDue;
  DRAWER_SECTIONS.push(t => { const m = metDue(t); // part of the drawer's own markup, so it is there in every render
    return m ? String(html`<div class="sec-row plot-row ${m.late ? "late" : "ok"}" data-plot="${m.late}">${m.late ? T("late", "Completed late (days after the due date: {late})", m) : T("ok", "Completed on time")}</div>`) : ""; });
  addStyle(`.plot-row.late{color:var(--danger)}.plot-row.ok{color:var(--muted)}`);
})();
