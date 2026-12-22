"use strict";
/* Trellis: cumulative flow diagram (docs/benchmarks/GAPS-INDUSTRY.md row T19).
 *
 * What it is: a card on the Analytics page with the number of tasks in each state group (Backlog, Unstarted, Started,
 * Completed) at the end of each of the last 14, 30 or 90 days, as stacked bands. The past is rebuilt from each task's
 * activity history: its "state" entries where its project has workflow states, else its "status" entries, read backwards
 * from where the task is now. Tasks in Trash, cancelled tasks and reference items are left out. It follows the page's
 * Project filter.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * Plane.analyticsSections entry and the action pl-cfd-days.
 * API: Plane.cfd(tasks, days, now?) → {dates: ["YYYY-MM-DD"], series: [{key, counts: number[]}]} (series in stacking
 * order, Completed first).
 * Tests: test/industry-gaps.smoke.js (IG-12).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.cfd.");
  const KEYS = ["completed", "started", "unstarted", "backlog"]; // bottom band first
  const LABEL = { completed: () => LX("projects.st.completed", "Completed"), started: () => LX("i7.s.Started", "Started"), unstarted: () => LX("i7.s.Unstarted", "Unstarted"), backlog: () => LX("vx.backlog", "Backlog") };
  /** The value field f of task t had at time at (ms): its value now, taken back through every later history entry. */
  const valueAt = (t, f, now, at) => (t.activity || []).filter(a => a.field === f && a.at > at).sort((a, b) => b.at - a.at).reduce((v, a) => a.from, now);
  /** The state group task t was in at time at: by its workflow state where the history has state entries, else by its status. */
  function groupAt(t, at) {
    const states = Plane.projectStates(t.projectId) || [];
    if (states.length && (t.activity || []).some(a => a.field === "state")) { const s = states.find(x => x.name === valueAt(t, "state", (planeStateOf(t) || {}).name, at)); if (s) return s.group; }
    return Plane.fallbackGroup({ status: valueAt(t, "status", t.status, at) || "inbox", cancelled: false });
  }
  /** Tasks per state group at the end of each of the last `days` days (the last one is now). */
  function cfd(tasks, days, now = Date.now()) {
    const T0 = today(), dates = []; for (let i = days - 1; i >= 0; i--) dates.push(addDays(T0, -i));
    const counts = Object.fromEntries(KEYS.map(k => [k, dates.map(() => 0)]));
    const ends = dates.map((d, i) => (i === days - 1 ? now : new Date(d + "T23:59:59.999").getTime()));
    tasks.forEach(t => { if (t.deletedAt || t.cancelled || t.status === "reference") return; ends.forEach((end, i) => { if ((t.createdAt || 0) > end) return; const g = i === days - 1 ? planeGroupOf(t) : groupAt(t, end); if (counts[g]) counts[g][i]++; }); });
    return { dates, series: KEYS.map(key => ({ key, counts: counts[key] })) };
  }
  Plane.cfd = cfd;
  /** The diagram: one filled band per group, stacked, over a day axis with the first, middle and last dates named. */
  function chartSVG(d) {
    const n = d.dates.length, W = 640, H = 240, L = 40, R = 10, Tp = 12, B = 28;
    const tot = d.dates.map((x, i) => d.series.reduce((s, r) => s + r.counts[i], 0)), ticks = Plane.axisTicks(Math.max(...tot, 0)), max = ticks[ticks.length - 1] || 1;
    const x = i => L + (n > 1 ? i / (n - 1) : 0) * (W - L - R), y = v => Tp + (1 - v / max) * (H - Tp - B);
    const base = d.dates.map(() => 0);
    const bands = d.series.map(r => { const lo = base.slice(), hi = r.counts.map((c, i) => (base[i] += c)); return { r, path: "M" + hi.map((v, i) => x(i).toFixed(1) + " " + y(v).toFixed(1)).join("L") + "L" + lo.map((v, i) => x(i).toFixed(1) + " " + y(v).toFixed(1)).reverse().join("L") + "Z" }; });
    return html`<div class="pl-chart-scroll"><svg class="pl-chart pl-cfd" viewBox="0 0 ${W} ${H}" role="img" aria-label="${T("aria", "Tasks in each state group over the last {n} days", { n })}">
      ${ticks.map(v => html`<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="pl-grid"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="pl-ax">${v}</text>`)}
      ${bands.map(b => html`<path d="${b.path}" fill="${Plane.groupInfo(b.r.key).color}" class="pl-cfd-band" data-g="${b.r.key}"><title>${LABEL[b.r.key]()}: ${b.r.counts[n - 1]}</title></path>`)}
      ${[0, Math.floor((n - 1) / 2), n - 1].map((i, k) => html`<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="${k === 0 ? "start" : k === 2 ? "end" : "middle"}" class="pl-ax">${fmtDate(d.dates[i])}</text>`)}
    </svg></div><div class="pl-legend">${d.series.slice().reverse().map(r => html`<span><i class="pl-dot" style="background:${Plane.groupInfo(r.key).color}"></i>${LABEL[r.key]()} <b class="mono" data-cfd-now="${r.key}">${r.counts[n - 1]}</b></span>`)}</div>`;
  }
  /** The Plane pages' UI state (js/plane/plane.js makes it): cfdDays is this card's period, ax.scope the page's project. @returns {any} */
  const state = () => (S.ui.pl = S.ui.pl || {});
  Plane._pagesUi = state; // js/plane/workload.js (next in the group) reads the same state
  (Plane.analyticsSections = Plane.analyticsSections || []).push(() => {
    const u = state(), days = [14, 30, 90].includes(u.cfdDays) ? u.cfdDays : 30, scope = (u.ax || {}).scope;
    const d = cfd(all().filter(t => !scope || t.projectId === scope), days);
    return String(html`<div class="card pl-sec pl-cfd-card"><div class="hstack pl-wrap"><div class="section-t">${T("title", "Cumulative flow")}</div><span class="spacer"></span><label class="lbl">${T("period", "Period")} <select class="ctl sm" data-act-change="pl-cfd-days">${[14, 30, 90].map(n => html`<option value="${n}" ${n === days ? "selected" : ""}>${T("days", "{n} days", { n })}</option>`)}</select></label></div>
      <p class="pl-small muted">${T("sub", "Tasks in each state group at the end of each day. A band that keeps getting wider is where work piles up.")}</p>${chartSVG(d)}</div>`);
  });
  ACT["pl-cfd-days"] = el => { state().cfdDays = +el.value; renderBody(); };
  addStyle(`.pl-cfd{width:100%;max-width:760px;height:auto}.pl-cfd-band{opacity:.85}.pl-cfd-card .spacer{flex:1}`);
})();
