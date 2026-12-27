"use strict";
/* Trellis: critical path and slack on the Gantt (docs/benchmarks/GAPS-INDUSTRY.md row T24).
 *
 * What it is: for the open, dated tasks of a project, how many days each could slip without moving the project's last
 * day. A task that precedes or blocks another must end before that one's latest start (less the link's lag days); a
 * task with no follower may end as late as the project's last day. The slack is the days between a task's end and that
 * latest end; a task with no slack is critical. The project's Gantt gains a Critical path tick box: when on, critical
 * bars are outlined and each other bar has a dashed line as long as its slack, with the days in its tooltip.
 * Done, cancelled and undated tasks and tasks in Trash are left out. Links that form a loop are not followed round.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), after cfd.js (Plane._pagesUi) and baselines.js (Plane._projectOpen), so it is
 * no start-up code. Adds an AFTER entry (the tick box and the marks, drawn over the Gantt that
 * js/projects/project-gantt.js made) and the action plc-on.
 * API: Plane.criticalPath(tasks) → {end: "YYYY-MM-DD" | null, slack: {[task id]: days}}.
 * Tests: test/industry-gaps.smoke.js (IG-24), test/industry-gaps.test.js (IGU-19).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.crit."), P = Plane, state = P._pagesUi; // js/plane/cfd.js, loaded before this file: the Plane pages' UI state (crit: the tick box)
  const FOLLOW = { precedes: 1, blocking: 1 };
  /** Slack per task (see the file header). */
  function criticalPath(tasks) {
    const sp = {}, by = {}; tasks.forEach(t => { const s = !t.deletedAt && !t.cancelled && !isDoneStatus(t) && ProjectUI.span(t); if (s) { sp[t.id] = s; by[t.id] = t; } });
    const ids = Object.keys(sp); if (!ids.length) return { end: null, slack: {} };
    const end = ids.map(id => sp[id].e).sort().pop(), late = {}, busy = new Set();
    /** The latest day a task may end, as days before (negative) or on (0) the project's last day. */
    const latest = id => {
      if (id in late) return late[id];
      busy.add(id); let v = 0;
      (by[id].relations || []).forEach(r => { if (!FOLLOW[r.kind] || !sp[r.taskId] || busy.has(r.taskId)) return;
        const b = sp[r.taskId], lag = Math.max(0, Math.min(365, Math.round(+r.lag || 0)));
        v = Math.min(v, latest(r.taskId) - diffDays(b.s, b.e) - 1 - lag); });
      busy.delete(id); return (late[id] = v);
    };
    const slack = {}; ids.forEach(id => { slack[id] = Math.max(0, diffDays(sp[id].e, end) + latest(id)); });
    return { end, slack };
  }
  P.criticalPath = criticalPath;
  AFTER.push(() => {
    const p = P._projectOpen(), body = document.getElementById("viewBody"), ctl = p && body && body.querySelector(".g-ctl"); if (!ctl || ctl.querySelector(".plc-ctl")) return;
    const on = !!state().crit;
    ctl.insertAdjacentHTML("beforeend", String(html`<label class="lbl pj-check plc-ctl"><input type="checkbox" data-act-change="plc-on" ${on ? "checked" : ""}> ${T("on", "Critical path")}</label>`));
    if (!on) return;
    const cp = criticalPath(all().filter(t => t.projectId === p.id)), DW = ProjectUI._gantt.dayW(body); // px per day at the Gantt's zoom
    body.querySelectorAll(".g-track > [data-gbar]").forEach(bar => {
      const n = cp.slack[bar.dataset.gbar]; if (n == null) return;
      if (!n) { bar.classList.add("g-crit"); bar.title = T("critical", "Critical: a delay moves the project's last day") + " · " + bar.title; return; }
      bar.title = T("slack", "Slack: {n} d", { n }) + " · " + bar.title;
      bar.insertAdjacentHTML("afterend", String(html`<i class="g-slack" data-gslack="${bar.dataset.gbar}" style="left:${parseFloat(bar.style.left) + parseFloat(bar.style.width)}px;width:${n * DW}px" title="${T("slack", "Slack: {n} d", { n })}"></i>`));
    });
  });
  ACT["plc-on"] = el => { state().crit = el.checked; renderBody(); };
  addStyle(`.g-bar.g-crit{border-color:var(--p1);box-shadow:0 0 0 1px var(--p1)}.g-slack{position:absolute;top:16px;height:0;border-top:2px dashed color-mix(in srgb,var(--fg) 45%,transparent)}`);
})();
