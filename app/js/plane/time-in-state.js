"use strict";
/* Trellis: time in state (docs/benchmarks/GAPS-INDUSTRY.md row T18).
 *
 * What it is: how long a task sat in each state, worked out from its activity history (the "state" entries of a project
 * with workflow states, else the "status" entries), with its lead time (created → completed) and, where the project has
 * workflow states, its cycle time (first move into a Started state → completed). Shown as a "Time in each state" section
 * of the task panel once the task has changed state at least once.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * DRAWER_SECTIONS entry.
 * API: Plane.timeInState(task, now?) → {kind: "state"|"status", rows: [{name, ms, current}], lead, cycle} | null.
 * Tests: test/industry-gaps.smoke.js (IG-11).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.tis.");
  /** A length of time in the largest unit that fits: days (one decimal under ten), hours or minutes. */
  const fmt = ms => { const d = ms / 864e5, h = ms / 36e5; return d >= 1 ? T("d", "{n} d", { n: (d < 10 ? Math.round(d * 10) / 10 : Math.round(d)).toLocaleString() }) : h >= 1 ? T("h", "{n} h", { n: Math.round(h) }) : T("m", "{n} min", { n: Math.max(1, Math.round(ms / 6e4)) }); };
  /** The time task t spent in each state up to now (ms since the epoch): the history's "state" entries when it has any, else
   *  its "status" entries; null when it never changed. A state it returned to is counted once, in the order first entered. */
  function timeInState(t, now = Date.now()) {
    const act = (t.activity || []).slice().sort((a, b) => (a.at || 0) - (b.at || 0));
    const kind = act.some(a => a.field === "state") ? "state" : "status"; const moves = act.filter(a => a.field === kind && a.to != null); if (!moves.length) return null;
    const states = kind === "state" ? Plane.projectStates(t.projectId) || [] : [];
    const name = v => (kind === "status" ? STATUS[v] || v : v), rows = [], add = (v, ms) => { if (v == null || ms <= 0) return; const r = rows.find(x => x.id === v); if (r) r.ms += ms; else rows.push({ id: v, name: name(v), ms, current: false }); };
    let at = t.createdAt || moves[0].at, cur = moves[0].from, started = 0;
    moves.forEach(m => { add(cur, m.at - at); at = m.at; cur = m.to; if (!started && (states.find(s => s.name === m.to) || {}).group === "started") started = m.at; });
    const end = isDoneStatus(t) && !t.cancelled && t.completedAt ? t.completedAt : 0; add(cur, (end ? Math.max(end, at) : now) - at);
    const last = rows.find(r => r.id === cur); if (last && !end) last.current = true;
    return { kind, rows: rows.map(({ name, ms, current }) => ({ name, ms, current })), lead: end && t.createdAt ? end - t.createdAt : 0, cycle: end && started ? end - started : 0 };
  }
  Plane.timeInState = timeInState;
  DRAWER_SECTIONS.push(t => {
    const r = t.deletedAt ? null : timeInState(t); if (!r) return "";
    const max = Math.max(...r.rows.map(x => x.ms), 1);
    return String(html`<details class="pl-dr tis-dr"><summary class="section-t">${T("title", "Time in each state")}</summary>
      ${r.rows.map(x => html`<div class="hstack tis-row" data-tis="${x.name}"><span class="tis-n">${x.name}${x.current ? html` <span class="chip">${T("now", "Now")}</span>` : ""}</span><span class="tis-bar" aria-hidden="true"><i style="width:${Math.round(x.ms / max * 100)}%"></i></span><span class="tis-v">${fmt(x.ms)}</span></div>`)}
      ${r.lead ? html`<p class="pl-small muted tis-sum">${T("lead", "Lead time (created to done): {t}", { t: fmt(r.lead) })}${r.cycle ? " · " + T("cycle", "Cycle time (started to done): {t}", { t: fmt(r.cycle) }) : ""}</p>` : ""}</details>`);
  });
  addStyle(`
  .tis-dr>summary{cursor:pointer}.tis-row{margin:4px 0;align-items:center;gap:8px}.tis-n{flex:0 0 40%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tis-bar{flex:1;height:6px;border-radius:3px;background:var(--line)}.tis-bar i{display:block;height:100%;border-radius:3px;background:var(--accent)}.tis-v{flex:0 0 auto;font-variant-numeric:tabular-nums}`);
})();
