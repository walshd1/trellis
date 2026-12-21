/* Focus statistics (tt): charts, the split per task, and notes on focus records.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  const { hToday, shortDate } = TTX._h;
  /* ======================================================================
     Focus statistics (TickTick): charts, per-task split, notes on focus records
     ====================================================================== */
  function focusRecords() {
    const out = []; const m = S.settings.metrics || {};
    Object.keys(m).forEach(d => ((m[d] || {}).focusSessions || []).forEach((s, i) => out.push(Object.assign({ day: d, idx: i }, s))));
    return out.sort((a, b) => (b.start || 0) - (a.start || 0));
  }
  W.focusRecords = focusRecords;
  ROUTES.push(route => route === "focus-stats" ? { kind: "tt-focus", title: TT("fsTitle", "Focus statistics"), sub: TT("fsSub", "Time spent in focus sessions: daily trend, tasks and notes."), noQuickAdd: true, get headKey() { return S.ui.ttFsRange || "week"; } } : null);
  const fmtMin = m => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + "m" : ""}`.trim() : `${m}m`);
  /** A bar chart (SVG) of vals over days with a label every fifth day for long ranges, and an accessible table of the same values. */
  function barChart(days, vals, label) {
    const max = Math.max(1, ...vals), H0 = 120, bw = days.length > 14 ? 14 : 34, gap = days.length > 14 ? 4 : 10, Wd = days.length * (bw + gap);
    const step = days.length > 14 ? 5 : 1;
    return `<div class="tt-chart" style="overflow-x:auto"><svg viewBox="0 0 ${Wd} ${H0 + 30}" width="${Wd}" height="${H0 + 30}" role="img" aria-label="${esc(label)}">${[0.5, 1].map(f => `<line x1="0" x2="${Wd}" y1="${H0 - f * H0 + 4}" y2="${H0 - f * H0 + 4}" stroke="var(--line)" stroke-dasharray="3 3"/>`).join("")}
      ${vals.map((v, i) => { const h = v ? Math.max(3, Math.round(v / max * H0)) : 1; const x = i * (bw + gap) + gap / 2; return `<rect class="tt-bar" x="${x}" y="${H0 - h + 4}" width="${bw}" height="${h}" rx="3" fill="${v ? "var(--accent)" : "var(--line)"}"><title>${esc(shortDate(days[i]))}: ${esc(fmtMin(v))}</title></rect>${i % step === 0 || i === days.length - 1 ? `<text x="${x + bw / 2}" y="${H0 + 22}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(days.length > 14 ? String(parseYmd(days[i]).getDate()) : parseYmd(days[i]).toLocaleDateString(undefined, { weekday: "short" }))}</text>` : ""}`; }).join("")}
      <text x="2" y="12" font-size="10" fill="var(--muted)">${esc(fmtMin(max))}</text></svg></div>`;
  }
  BODY["tt-focus"] = () => {
    const recs = focusRecords(); const T = hToday(); const range = S.ui.ttFsRange === "month" ? 30 : 7;
    const days = Array.from({ length: range }, (_, i) => addDays(T, i - range + 1));
    const perDay = {}; recs.forEach(r => { perDay[r.day] = (perDay[r.day] || 0) + (r.minutes || 0); });
    const vals = days.map(d => perDay[d] || 0); const inRange = recs.filter(r => r.day >= days[0] && r.day <= T);
    const total = vals.reduce((a, b) => a + b, 0); const all0 = recs.reduce((a, r) => a + (r.minutes || 0), 0);
    const tile = (v, l) => `<div class="tt-tile"><b class="mono">${esc(v)}</b><span class="muted">${esc(l)}</span></div>`;
    const todayRecs = recs.filter(r => r.day === T);
    let h = `<div class="filters"><span class="seg" role="group" aria-label="${esc(TT("fsRange", "Range"))}">${[["week", TT("fsWeek", "Last 7 days")], ["month", TT("fsMonth", "Last 30 days")]].map(([k, l]) => `<button class="${(S.ui.ttFsRange || "week") === k ? "on" : ""}" data-act="tt-fs-range" data-v="${k}" aria-pressed="${(S.ui.ttFsRange || "week") === k}">${esc(l)}</button>`).join("")}</span></div>`;
    h += `<div class="tt-tiles">${tile(fmtMin(perDay[T] || 0), TT("fsToday", "Today"))}${tile(String(todayRecs.length), TT("fsTodaySessions", "Sessions today"))}${tile(fmtMin(total), range === 7 ? TT("fsWeekTotal", "Last 7 days") : TT("fsMonthTotal", "Last 30 days"))}${tile(fmtMin(Math.round(total / range)), TT("fsAvg", "Daily average"))}${tile(fmtMin(all0), TT("fsAll", "All time"))}</div>`;
    if (!recs.length) return h + emptyHTML("chart", esc(TT("fsEmpty", "No focus sessions yet")), esc(TT("fsEmptyText", "Start a Pomodoro or Flowtime session in Focus. Each finished session is counted here.")));
    h += `<div class="card"><div class="section-t">${esc(TT("fsTrend", "Focus time per day"))}</div>${barChart(days, vals, TT("fsTrendAria", "Focus minutes per day: {list}", { list: days.map((d, i) => shortDate(d) + " " + fmtMin(vals[i])).join(", ") }))}</div>`;
    const by = new Map(); inRange.forEach(r => { const k = r.taskId && S.tasks[r.taskId] ? r.taskId : ""; by.set(k, (by.get(k) || 0) + (r.minutes || 0)); });
    const rows = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8); const mx = Math.max(1, ...rows.map(r => r[1]));
    h += `<div class="card"><div class="section-t">${esc(TT("fsByTask", "By task"))}</div><div class="tt-dist">${rows.map(([k, v]) => `<div class="tt-dist-r"><span class="tt-dist-l">${esc(k ? S.tasks[k].title : TT("fsNoTask", "No task"))}</span><span class="tt-dist-b"><i style="width:${Math.round(v / mx * 100)}%"></i></span><span class="mono">${esc(fmtMin(v))}</span></div>`).join("") || `<p class="muted">${esc(TT("fsNone", "No sessions in this range."))}</p>`}</div></div>`;
    h += `<div class="card"><div class="section-t">${esc(TT("fsRecords", "Focus records"))}</div><div class="tt-recs">${recs.slice(0, 30).map(r => `<div class="tt-rec"><span class="mono">${esc(shortDate(r.day))} ${r.start ? esc(fmtTime(new Date(r.start).toTimeString().slice(0, 5))) : ""}</span><span>${esc(fmtMin(r.minutes || 0))} · ${esc(r.taskId && S.tasks[r.taskId] ? S.tasks[r.taskId].title : TT("fsNoTask", "No task"))}${r.note ? `<span class="tt-rec-note">${esc(r.note)}</span>` : ""}</span><button type="button" class="btn sm" data-act="tt-fnote" data-v="${esc(r.day)}|${r.idx}">${ic("note")}${esc(r.note ? TT("fsEditNote", "Edit note") : TT("fsNote", "Note"))}</button></div>`).join("")}</div></div>`;
    return h;
  };
  bodyLayers("tt-focus");
  /** The focus session record named by "day|index" ({d, i, r}); null when it is gone. */
  const recAt = v => { const [d, i] = v.split("|"); const m = (S.settings.metrics || {})[d]; return m && (m.focusSessions || [])[+i] ? { d, i: +i, r: m.focusSessions[+i] } : null; };

  Object.assign(TTX._h, { fmtMin, focusRecords, recAt });

  addStyle(`
  .tt-chart svg{display:block;max-width:none}
  .tt-dist{display:flex;flex-direction:column;gap:6px}
  .tt-dist-r{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(60px,2fr) auto;gap:8px;align-items:center;font-size:13px}
  .tt-dist-l{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tt-dist-b{background:var(--surface-2);border-radius:6px;height:10px;overflow:hidden} .tt-dist-b i{display:block;height:100%;background:var(--accent);border-radius:6px}
  .tt-recs{display:flex;flex-direction:column;gap:6px}
  .tt-rec{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;font-size:13px;border-bottom:1px solid var(--line);padding-bottom:6px}
  .tt-rec-note{display:block;color:var(--muted);font-size:12px}
  @media (max-width:700px){.tt-rec{grid-template-columns:minmax(0,1fr) auto}.tt-rec>.mono{grid-column:1/-1}}
  `);
})();
