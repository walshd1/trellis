/* Fixture for app/test/html-tag.smoke.js (HT-15): js/plane/home-ui.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals), run in the same page after the current file to require the same markup.
 * Never loaded by the app. The original header follows. */
/* Plane Home, custom analytics and widgets, the part loaded on first use (Lazy group "planehome", registered by
 * js/plane/home-analytics.js; prefix plh, strings plx.*). Plane is AGPL-3.0: behaviour from its documentation only, no code copied.
 *   1. Custom analytics with a segment (Plane → Analytics card, PLH.analyticsHTML): X axis × segment (stacked bars) × count or
 *      points, scoped to a project, with the table below and CSV / XLSX export (PLH.saved lists the files for tests).
 *   2. Home widgets (BODY plh-home): assigned to me, created by me, recent items, stickies, cycle progress and your work by
 *      state group (PLH.widgets); each can be hidden and moved (settings.homeWidgets through PLH.saveLayout).
 * The pure table and XLSX helpers, the createdBy record, PLH.kinds / layout / wdef / saveLayout, per-project features and the
 * stubs (Lazy.nav home, Lazy.body plh-home, ACT plh-*, the analytics card) stay at start-up in js/plane/home-analytics.js.
 * Tests: test/plane-b.smoke.js (PLB-8x), test/features.smoke.js. CONTRACT.md section 5 "Lazy groups". */
"use strict";
(() => {
  const H = PLH, { segmentTable, xlsxFiles, csvOf } = H, { T, ui, lc } = H._h; // js/plane/home-analytics.js
  const P = Plane, V = PLV;
  H.saved = [];
  /** Save an analytics export (saveDownload) and toast the result; H.saved lists every file for tests. */
  function deliver(filename, data, type) {
    H.saved.push({ filename, type, size: data.length || data.byteLength, data });
    saveDownload(filename, data, type).then(ok => toast(ok ? T("savedFile", "Saved {name}", { name: filename }) : T("notSaved", "The file wasn't saved.")));
  }

  /* ---------------------------------------------------------------- custom analytics with a segment */
  const lookups = () => ({ statusLabel: s => STATUS[s] || s, prioLabel: p => prioLabel(p), projectName: id => (S.projects[id] || {}).name || "?", areaOf: t => taskAreaId(t), areaName: id => (areaById(id) || {}).name || "?", cycleName: id => ((S.settings.cycles || []).find(c => c.id === id) || {}).name || "?", moduleName: id => ((S.settings.modules || []).find(m => m.id === id) || {}).name || "?", groupOf: planeGroupOf, weekStart: calWeekStart() });
  const AXES = () => P.X_AXES.concat([["assignee", T("assignees", "Assignees")]]);
  /** The keys a task falls under on an analytics axis (assignees for "assignee", else Plane.xKeys). → [[key, label]] */
  function keysOf(t, axis, L) {
    if (axis === "assignee") { const a = V.assignees(t); return a.length ? a.map(n => ["p:" + lc(n), n]) : [["~", T("noAssignee", "No assignee")]]; }
    return P.xKeys(t, axis, L);
  }
  /** The custom analytics table: the scoped tasks counted (or pointed) by X axis and segment. → {rows, cols} */
  function table() {
    const u = ui(); const L = lookups();
    const scope = all().filter(t => t.status !== "reference" && (!u.scope || t.projectId === u.scope));
    const tb = segmentTable(scope, (t, a) => keysOf(t, a, L), u.x, u.seg, t => (u.y === "points" ? P.pointsOf(t) : 1));
    const order = P.chartData(scope, u.x === "assignee" ? "project" : u.x, u.y, L).map(d => d.key);
    if (u.x !== "assignee") tb.rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    else tb.rows.sort((a, b) => b.total - a.total);
    tb.cols.sort((a, b) => (a.key === "~") - (b.key === "~") || a.label.localeCompare(b.label, undefined, { numeric: true }));
    if (u.y === "points") tb.rows = tb.rows.filter(r => r.total);
    tb.rows.forEach(r => { r.label = I7s(r.label); }); tb.cols.forEach(c => { c.label = I7s(c.label); }); // built-in labels (None, Backlog …) in the UI language, as the chart above does
    return tb;
  }
  const SEG_COLORS = ["#3f76ff", "#f59e0b", "#16a34a", "#dc2626", "#8b5cf6", "#0ea5e9", "#ec4899", "#84cc16", "#a3a3a3", "#14b8a6"];
  /** The analytics chart: stacked bars per X value with axis ticks, as SVG. */
  function stackedSVG(tb) {
    const W = 640, Hh = 240, L0 = 44, R0 = 10, T0 = 12, B0 = 52; const max = Math.max(1, ...tb.rows.map(r => r.total)); const ticks = P.axisTicks(max); const top = ticks[ticks.length - 1];
    const bw = Math.max(6, Math.min(48, (W - L0 - R0) / Math.max(1, tb.rows.length) * 0.7)); const step = (W - L0 - R0) / Math.max(1, tb.rows.length);
    const y = v => T0 + (1 - v / top) * (Hh - T0 - B0);
    const color = i => SEG_COLORS[i % SEG_COLORS.length];
    const bars = tb.rows.map((r, i) => { let acc = 0; const x = L0 + i * step + (step - bw) / 2; return tb.cols.map((c, ci) => { const v = r.cells[c.key] || 0; if (!v) return ""; const y1 = y(acc + v), y0 = y(acc); acc += v; return `<rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.5, y0 - y1).toFixed(1)}" fill="${color(ci)}" class="plh-seg"><title>${esc(r.label)} · ${esc(c.label || T("total", "Total"))}: ${v}</title></rect>`; }).join("") + `<text x="${(x + bw / 2).toFixed(1)}" y="${Hh - B0 + 14}" text-anchor="end" transform="rotate(-35 ${(x + bw / 2).toFixed(1)} ${Hh - B0 + 14})" class="pl-ax">${esc(String(r.label).slice(0, 18))}</text>`; }).join("");
    return `<div class="pl-chart-scroll"><svg class="pl-chart plh-chart" viewBox="0 0 ${W} ${Hh}" style="max-width:${W + 60}px" role="img" aria-label="${esc(T("stacked", "Stacked bar chart"))}">${ticks.map(v => `<line x1="${L0}" x2="${W - R0}" y1="${y(v)}" y2="${y(v)}" class="pl-grid"/><text x="${L0 - 6}" y="${y(v) + 4}" text-anchor="end" class="pl-ax">${v}</text>`).join("")}${bars}</svg></div>
      ${ui().seg ? `<div class="pl-legend">${tb.cols.map((c, i) => `<span><i class="pl-dot" style="background:${color(i)}"></i>${esc(c.label)}</span>`).join("")}</div>` : ""}`;
  }
  /** The analytics table as rows (header first) for the CSV and XLSX exports. */
  function tableRows(tb) {
    const u = ui(); const axl = k => (AXES().find(a => a[0] === k) || [k, k])[1];
    const head = [I7s(axl(u.x))].concat(u.seg ? tb.cols.map(c => c.label) : [], [u.y === "points" ? T("points", "Estimate points") : T("count", "Count")]);
    return [head].concat(tb.rows.map(r => [r.label].concat(u.seg ? tb.cols.map(c => r.cells[c.key] || 0) : [], [r.total])));
  }
  H.tableRows = () => tableRows(table());
  P.analyticsSections = P.analyticsSections || [];
  /** Plane → Analytics: the custom analytics card (X axis, segment, measure, project scope, chart and table). */
  H.analyticsHTML = () => {
    const u = ui(); const tb = table(); const rows = tableRows(tb);
    const sel = (k, list, cur, none) => `<select class="ctl sm" data-act-change="plh-ax" data-k="${k}">${none ? `<option value="">${esc(none)}</option>` : ""}${list.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(I7s(l))}</option>`).join("")}</select>`;
    return `<div class="card pl-sec plh-an"><div class="section-t">${esc(T("customAnalytics", "Custom analytics"))}</div>
      <div class="filters"><label class="lbl">${esc(T("xAxis", "X axis"))} ${sel("x", AXES(), u.x)}</label><label class="lbl">${esc(T("segment", "Segment"))} ${sel("seg", AXES().filter(a => a[0] !== u.x), u.seg, T("none", "None"))}</label>
      <label class="lbl">${esc(T("measure", "Measure"))} ${sel("y", [["count", T("count", "Count")], ["points", T("points", "Estimate points")]], u.y)}</label>
      <label class="lbl">${esc(T("f.project", "Project"))} ${sel("scope", activeProjects().map(p => [p.id, p.name]), u.scope, T("allProjects", "All projects"))}</label>
      <button class="btn sm" data-act="plh-csv">${ic("archive")}CSV</button><button class="btn sm" data-act="plh-xlsx">${ic("table")}XLSX</button></div>
      ${tb.rows.length ? stackedSVG(tb) : `<p class="muted">${esc(T("noData", "Nothing to chart yet."))}</p>`}
      <div class="tb-wrap"><table class="tb plh-table"><thead><tr>${rows[0].map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map((v, i) => `<td class="${i ? "mono" : ""}">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`;
  };
  const stamp = () => today();
  Object.assign(ACT, {
    "plh-ax": el => { const u = ui(); u[el.dataset.k] = el.value; if (el.dataset.k === "x" && u.seg === el.value) u.seg = ""; renderBody(); },
    "plh-csv": () => deliver(`analytics-${stamp()}.csv`, csvOf(tableRows(table())), "text/csv"),
    "plh-xlsx": () => deliver(`analytics-${stamp()}.xlsx`, Zip.write(xlsxFiles(tableRows(table()), T("analytics", "Analytics"))), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
  });

  /* ---------------------------------------------------------------- Home widgets */
  const mineCreated = t => { const c = lc(t.createdBy); return !!c && (c === "me" || c === lc(S.settings.myName)); };
  const WIDGETS = {
    assigned: { title: () => T("w.assigned", "Assigned to me"), html: () => listW(all().filter(t => isOpen(t) && (W9D.assignedToMe ? W9D.assignedToMe(t) : false)).sort(byDefault), T("w.assignedEmpty", "Nothing is assigned to you. Set your name in a Filters menu (My items) or Settings.")) },
    created: { title: () => T("w.created", "Created by me"), html: () => listW(all().filter(t => isOpen(t) && mineCreated(t)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), T("w.createdEmpty", "Items you create show here.")) },
    recent: { title: () => T("w.recent", "Recent"), html: () => listW(all().filter(t => !t.deletedAt).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 8), T("w.recentEmpty", "Nothing yet.")) },
    stickies: { title: () => T("w.stickies", "Stickies"), html: () => { const st = (S.settings.stickies || []).filter(s => !P.isEmptySticky(s)).slice(0, 6); return st.length ? `<div class="plh-stickies">${st.map(s => `<div class="plh-sticky" style="--sc:${esc(safeColor(s.color, "#fde68a"))}" data-act="nav" data-route="stickies"><b>${esc(s.title || "")}</b><span>${esc(String(s.body || "").slice(0, 120))}</span></div>`).join("")}</div>` : `<p class="muted">${esc(T("w.stickiesEmpty", "No stickies."))}</p>`; } },
    cycles: { title: () => T("w.cycles", "Cycle progress"), html: () => { const cs = (S.settings.cycles || []).filter(c => !c.archivedAt && P.cycleStatus(c, today()) === "current"); return cs.length ? cs.map(c => { const ts = all().filter(t => t.cycleId === c.id); const pr = P.progress(ts, planeGroupOf); const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0; return `<div class="row plh-cyc" data-act="nav" data-route="cycle-${esc(c.id)}"><div class="row-main"><div class="row-title">${esc(c.name)}</div><div class="row-meta"><span>${esc(P.cycleStatusLabel(c, today()))}</span><span>${esc(T("progressOf", "{done} of {total} done", pr))}</span></div></div><span class="pj-prog plh-prog"><i style="width:${pct}%"></i></span></div>`; }).join("") : `<p class="muted">${esc(T("w.cyclesEmpty", "No current cycle."))}</p>`; } },
    work: { title: () => T("w.work", "Your work"), html: () => { const ts = all().filter(t => (W9D.assignedToMe && W9D.assignedToMe(t)) || mineCreated(t)); const pr = P.progress(ts, planeGroupOf); return `<div class="plh-work">${P.GROUPS.map(g => `<span class="plh-wk">${V.stateIcon(g.key, g.color)}<b class="mono">${pr.byGroup[g.key]}</b><span class="muted">${esc(T("sg." + g.key, g.label))}</span></span>`).join("")}</div>`; } },
  };
  H.widgets = WIDGETS; // js/plane/home-analytics.js wdef
  /** A widget's task list (at most 8 rows and an "and n more" line), or its empty text. */
  const listW = (ts, empty) => (ts.length ? rowsList(0, ts.slice(0, 8), () => ({ details: false })) + `${ts.length > 8 ? `<p class="muted pl-small">${esc(T("andMore", "and {count} more", { count: ts.length - 8 }))}</p>` : ""}` : `<p class="muted">${esc(empty)}</p>`);
  BODY["plh-home"] = () => {
    const ed = ui().edit; const L0 = layout();
    return `<div class="plh-grid">${L0.filter(w => w.on || ed).map((w, i) => `<section class="card plh-w ${w.on ? "" : "off"}" data-plh-w="${esc(w.id)}"><div class="plh-wh"><b>${esc(wdef(w).title())}</b>${ed ? `<span class="hstack"><button class="icon-btn sm" data-act="plh-move" data-v="${esc(w.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(T("moveUp", "Move up"))}">↑</button><button class="icon-btn sm" data-act="plh-move" data-v="${esc(w.id)}" data-d="1" aria-label="${esc(T("moveDown", "Move down"))}">↓</button><label class="switch sm"><input type="checkbox" data-act-change="plh-show" data-v="${esc(w.id)}" ${w.on ? "checked" : ""}><span>${esc(T("show", "Show"))}</span></label></span>` : ""}</div>${w.on ? wdef(w).html() : ""}</section>`).join("")}</div>`;
  };
  const { layout, wdef, saveLayout } = H;
  Object.assign(ACT, {
    "plh-edit": () => { ui().edit = !ui().edit; render(); },
    "plh-show": el => { const L0 = layout(); const w = L0.find(x => x.id === el.dataset.v); if (w) { w.on = el.checked; saveLayout(L0); } },
    "plh-move": el => { const L0 = layout(); const i = L0.findIndex(x => x.id === el.dataset.v); const j = i + Number(el.dataset.d); if (i < 0 || j < 0 || j >= L0.length) return; const [w] = L0.splice(i, 1); L0.splice(j, 0, w); saveLayout(L0); },
  });
})();
