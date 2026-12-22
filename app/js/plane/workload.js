"use strict";
/* Trellis: workload (docs/benchmarks/GAPS-INDUSTRY.md row T9).
 *
 * What it is: a card on the Analytics page with one row per assignee and one column per week (work that was due before
 * this week, then this week and the next three): the open work that falls in that week, in estimated hours, points or
 * tasks. A task falls in the week of its due date (else its end, else its start date); a task with no date is left out.
 * In hours, a cell above the capacity (new setting `workloadHours`, hours per person per week, 40 at first) is marked.
 * Done, cancelled, Someday and reference items and tasks in Trash are left out. It follows the page's Project filter.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * Plane.analyticsSections entry and the actions pl-wl-unit and pl-wl-cap.
 * API: Plane.workload(tasks, {unit: "hours"|"points"|"count", weeks?, today?}) → {weeks: ["YYYY-MM-DD" week starts],
 * rows: [{who, cells: number[] (cells[0] is the work due before the first week), total}]} (largest total first, the
 * unassigned row, who "", last).
 * Tests: test/industry-gaps.smoke.js (IG-14).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.wl.");
  const UNITS = ["hours", "points", "count"];
  const round = n => Math.round(n * 10) / 10;
  /** The first day of the week that holds day d ("YYYY-MM-DD"), by the week start the calendar uses (calWeekStart: Saturday, Sunday or Monday). */
  const weekOf = d => { const dow = new Date(d + "T12:00:00").getDay(); return addDays(d, -((dow - calWeekStart() + 7) % 7)); };
  /** Open work per assignee per week; see the file header. */
  function workload(tasks, o = {}) {
    const unit = UNITS.includes(o.unit) ? o.unit : "hours", n = o.weeks || 4, w0 = weekOf(o.today || today());
    const weeks = Array.from({ length: n }, (x, i) => addDays(w0, i * 7)), end = addDays(w0, n * 7), by = new Map();
    tasks.forEach(t => {
      const d = String(t.due || t.end || t.start || "").slice(0, 10);
      if (!d || d >= end || t.deletedAt || t.cancelled || isDoneStatus(t) || t.status === "someday" || t.status === "reference") return;
      const v = unit === "hours" ? (+t.estimate || 0) / 60 : unit === "points" ? Plane.pointsOf(t) : 1; if (!v) return;
      const who = String(t.assignee || "").trim(), row = by.get(who) || { who, cells: Array(n + 1).fill(0), total: 0 }; by.set(who, row);
      row.cells[d < w0 ? 0 : 1 + Math.floor(diffDays(w0, d) / 7)] += v; row.total += v;
    });
    const rows = [...by.values()].map(r => ({ who: r.who, cells: r.cells.map(round), total: round(r.total) })).sort((a, b) => (a.who ? 0 : 1) - (b.who ? 0 : 1) || b.total - a.total || a.who.localeCompare(b.who));
    return { weeks, rows };
  }
  Plane.workload = workload;
  const state = Plane._pagesUi; // js/plane/cfd.js, loaded before this file: the Plane pages' UI state (wlUnit is this card's unit, ax.scope the page's project)
  const cap = () => { const n = +S.settings.workloadHours; return n > 0 && n <= 168 ? n : 40; };
  (Plane.analyticsSections = Plane.analyticsSections || []).push(() => {
    const u = state(), scope = (u.ax || {}).scope, ts = all().filter(t => !scope || t.projectId === scope);
    const unit = UNITS.includes(u.wlUnit) ? u.wlUnit : ts.some(t => +t.estimate > 0 && !isDoneStatus(t)) ? "hours" : "count";
    const d = workload(ts, { unit }), c = cap(), UL = { hours: T("hours", "Hours"), points: T("points", "Points"), count: T("count", "Tasks") };
    const cell = (v, i) => html`<td class="${unit === "hours" && i > 0 && v > c ? "wl-over" : ""}${v ? "" : " muted"}" ${unit === "hours" && i > 0 && v > c ? html`title="${T("over", "Over the capacity of {n} hours", { n: c })}"` : ""}>${v || "–"}</td>`;
    return String(html`<div class="card pl-sec pl-wl-card"><div class="hstack pl-wrap"><div class="section-t">${T("title", "Workload")}</div><span class="wl-sp"></span>
      <label class="lbl">${T("unit", "Count in")} <select class="ctl sm" data-act-change="pl-wl-unit">${UNITS.map(k => html`<option value="${k}" ${k === unit ? "selected" : ""}>${UL[k]}</option>`)}</select></label>
      ${unit === "hours" ? html`<label class="lbl">${T("cap", "Hours per person per week")} <input type="number" class="ctl sm wl-cap" min="1" max="168" value="${c}" data-act-change="pl-wl-cap"></label>` : ""}</div>
      <p class="pl-small muted">${T("sub", "Open work by assignee, in the week it is due (else its end or start date). Tasks with no date are left out.")}</p>
      ${d.rows.length ? html`<div class="pl-chart-scroll"><table class="tbl wl-tbl"><thead><tr><th scope="col">${T("who", "Assignee")}</th><th scope="col">${T("earlier", "Earlier")}</th>${d.weeks.map((w, i) => html`<th scope="col">${i ? fmtDate(w) : T("thisWeek", "This week")}</th>`)}<th scope="col">${T("total", "Total")}</th></tr></thead>
        <tbody>${d.rows.map(r => html`<tr data-wl="${r.who}"><th scope="row">${r.who || T("nobody", "Unassigned")}</th>${r.cells.map(cell)}<td class="mono"><b>${r.total}</b></td></tr>`)}</tbody></table></div>` : html`<p class="muted wl-none">${T("none", "No open, dated work to show.")}</p>`}</div>`);
  });
  Object.assign(ACT, {
    "pl-wl-unit": el => { state().wlUnit = el.value; renderBody(); },
    "pl-wl-cap": el => { const n = Math.round(+el.value); if (n > 0 && n <= 168) setSetting("workloadHours", n); renderBody(); },
  });
  addStyle(`.pl-wl-card .wl-sp{flex:1}.wl-tbl{width:100%;border-collapse:collapse}.wl-tbl th,.wl-tbl td{padding:6px 8px;text-align:right;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums}
  .wl-tbl th:first-child{text-align:left}.wl-tbl td.wl-over{color:var(--p1);font-weight:600}.wl-cap{width:72px}`);
})();
