"use strict";
/* Trellis: baselines on the Gantt (docs/benchmarks/GAPS-INDUSTRY.md row T23).
 *
 * What it is: a project can keep a baseline, a snapshot of each dated task's planned start and end on the day it was
 * taken. The project's Gantt then draws the planned dates as a thin strip under each bar and, when a task now ends
 * later or earlier than planned, the difference in days next to the bar. The Gantt's toolbar gains Set baseline (or
 * Update baseline), Clear baseline and a line with the day the baseline was taken and how many tasks end later.
 * The baseline is the new project field `baseline` = {at: "YYYY-MM-DD", dates: {[task id]: [start, end]}}. A task
 * added after the baseline, or one that had no dates then, has no strip.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds an AFTER
 * entry (the strips and the toolbar controls, drawn over the Gantt that js/projects/project-gantt.js made) and the
 * actions plb-set and plb-clear.
 * API: Plane.baselineTake(tasks, day) → a baseline; Plane.baselineDrift(baseline, task) → {start, end} in days (positive:
 * later than planned) or null; Plane.baselineSummary(baseline, tasks) → {late, early, same}.
 * Tests: test/industry-gaps.smoke.js (IG-23), test/industry-gaps.test.js (IGU-18).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.base."), P = Plane;
  /** A baseline of the tasks' dates as they are now: every task that has a bar on the Gantt (ProjectUI.span). */
  function baselineTake(tasks, day) {
    const dates = {}; tasks.forEach(t => { const sp = !t.deletedAt && ProjectUI.span(t); if (sp) dates[t.id] = [sp.s, sp.e]; });
    return { at: day, dates };
  }
  /** How far a task's dates are from the baseline, in days (positive: later); null when it is not in the baseline or has no dates now. */
  function baselineDrift(base, t) {
    const b = base && base.dates && base.dates[t.id], sp = b && ProjectUI.span(t); if (!sp) return null;
    return { start: diffDays(b[0], sp.s), end: diffDays(b[1], sp.e) };
  }
  /** How many open tasks end later, earlier or on the planned day. */
  function baselineSummary(base, tasks) {
    const out = { late: 0, early: 0, same: 0 };
    tasks.forEach(t => { const d = !isDoneStatus(t) && baselineDrift(base, t); if (d) out[d.end > 0 ? "late" : d.end < 0 ? "early" : "same"]++; });
    return out;
  }
  Object.assign(P, { baselineTake, baselineDrift, baselineSummary });
  /** The project whose page is open, or null. Shared with the other Gantt files of the group (critical-path.js, gantt-tools.js). */
  const projectOpen = P._projectOpen = () => (String(S.route || "").startsWith("project-") ? S.projects[S.route.slice(8)] : null);
  const tasksOf = p => all().filter(t => t.projectId === p.id);
  /** The toolbar controls: set or update, clear, and the summary line. */
  const controls = p => { const b = p.baseline, g = b ? baselineSummary(b, tasksOf(p)) : null;
    return html`<span class="plb-ctl hstack"><button class="btn sm" data-act="plb-set" data-v="${p.id}">${b ? T("update", "Update baseline") : T("set", "Set baseline")}</button>${b ? html`<button class="btn sm" data-act="plb-clear" data-v="${p.id}">${T("clear", "Clear baseline")}</button><span class="muted plb-info">${T("info", "Baseline from {d}: {late} later, {early} earlier", { d: fmtDate(b.at), late: g.late, early: g.early })}</span>` : ""}</span>`; };
  AFTER.push(() => {
    const p = projectOpen(), body = document.getElementById("viewBody"), ctl = p && body && body.querySelector(".g-ctl"); if (!ctl || ctl.querySelector(".plb-ctl")) return;
    ctl.insertAdjacentHTML("beforeend", String(controls(p)));
    const b = p.baseline, DW = ProjectUI._gantt.dayW(body); if (!b) return; // px per day at the Gantt's zoom
    body.querySelectorAll(".g-track > [data-gbar]").forEach(bar => {
      const t = S.tasks[bar.dataset.gbar], d = t && baselineDrift(b, t); if (!d) return;
      const left = parseFloat(bar.style.left) - d.start * DW, days = diffDays(b.dates[t.id][0], b.dates[t.id][1]) + 1;
      const note = d.end > 0 ? T("late", "{n} d later than the baseline", { n: d.end }) : d.end < 0 ? T("early", "{n} d earlier than the baseline", { n: -d.end }) : "";
      bar.insertAdjacentHTML("afterend", String(html`<i class="g-base" data-gbase="${t.id}" style="left:${left}px;width:${days * DW}px" title="${T("strip", "Baseline: {s} → {e}", { s: fmtDate(b.dates[t.id][0]), e: fmtDate(b.dates[t.id][1]) })}"></i>${d.end ? html`<span class="g-drift ${d.end > 0 ? "late" : "early"}" data-gdrift="${t.id}" style="left:${parseFloat(bar.style.left) + parseFloat(bar.style.width) + 6}px" title="${note}">${d.end > 0 ? "+" : "−"}${Math.abs(d.end)}</span>` : ""}`));
    });
  });
  /** Keep or drop a project's baseline, then redraw; the message offers to put the earlier one back. */
  const put = (id, next, msg) => { const p = S.projects[id]; if (!p) return; const prev = p.baseline || null;
    p.baseline = next ? next(p) : null; saveProject(p); renderBody();
    toast(msg, () => { p.baseline = prev; saveProject(p); renderBody(); }); };
  Object.assign(ACT, {
    "plb-set": el => put(el.dataset.v, p => baselineTake(tasksOf(p), today()), T("saved", "Baseline saved")),
    "plb-clear": el => put(el.dataset.v, null, T("cleared", "Baseline cleared")),
  });
  addStyle(`.plb-ctl{gap:6px;flex-wrap:wrap}.g-base{position:absolute;top:30px;height:3px;border-radius:2px;background:var(--fg);opacity:.45;pointer-events:auto}.g-drift{position:absolute;top:9px;font-size:11px;font-weight:600;white-space:nowrap;z-index:1}.g-drift.late{color:var(--p1)}.g-drift.early{color:var(--ok,#2e9e5b)}`);
})();
