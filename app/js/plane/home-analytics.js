/* Plane-style analytics, Home and project features (docs/benchmarks/FULL-PLANE.md group 8; prefix plh, strings plx.*).
 * Plane is AGPL-3.0: behaviour from its documentation only, no code copied.
 *   1. Custom analytics with a segment: X axis × segment (stacked bars) × count or points, scoped to a project, with the
 *      table below and CSV / XLSX export of it (the XLSX is written here: Office Open XML in a stored ZIP, js/io/zip.js).
 *   2. Home: widgets for items assigned to me, created by me, recent items, stickies, cycle progress and your work by state
 *      group; each widget can be hidden and moved (settings.homeWidgets, synced). New items record createdBy (your name).
 *   3. Per-project features (project.features {cycles, modules, intake, pages}: false = off): project settings switches; an
 *      off feature's UI is hidden for that project (planning rows in the item panel, grouping and filter choices, cycle and
 *      module scopes, the intake actions, the project's pages strip).
 * Tests: test/plane-b.smoke.js (PLB-8x), test/plane-home.test.js (segment table, XLSX). */
"use strict";
const PLH = (() => {
  const H = {};
  /** Rows of an X × segment table. xKeys(t, axis) → [[key, label]]; weight(t) → number. → {cols: [{key,label}], rows: [{key,label,cells{},total}]} */
  function segmentTable(tasks, xKeys, x, seg, weight) {
    const rows = new Map(), cols = new Map();
    tasks.forEach(t => {
      const w = weight(t); const xs = xKeys(t, x); const ss = seg ? xKeys(t, seg) : [["all", ""]];
      xs.forEach(([xk, xl]) => { const r = rows.get(xk) || { key: xk, label: xl, cells: {}, total: 0 }; ss.forEach(([sk, sl]) => { if (!cols.has(sk)) cols.set(sk, { key: sk, label: sl }); r.cells[sk] = (r.cells[sk] || 0) + w; }); r.total += w; rows.set(xk, r); });
    });
    return { cols: [...cols.values()], rows: [...rows.values()] };
  }
  /** Text escaped for XML, with the control characters XML can't hold removed. */
  const xmlEsc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const colName = i => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  /** The files of a one-sheet XLSX workbook (numbers stay numbers, everything else is an inline string). */
  function xlsxFiles(rows, sheet = "Sheet1") {
    const body = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => { const ref = colName(ci) + (ri + 1); return typeof v === "number" && isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`; }).join("")}</row>`).join("");
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    return [
      { name: "[Content_Types].xml", data: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>' },
      { name: "_rels/.rels", data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: "xl/workbook.xml", data: X + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEsc(String(sheet).replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet1")}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
      { name: "xl/_rels/workbook.xml.rels", data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>' },
      { name: "xl/worksheets/sheet1.xml", data: X + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>` },
    ];
  }
  /** Rows as CSV text (quoted where needed). */
  const csvOf = rows => rows.map(r => r.map(v => { const s = String(v == null ? "" : v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\r\n") + "\r\n";
  Object.assign(H, { segmentTable, xlsxFiles, csvOf });
  if (!globalThis.document) return H;

  const T = (k, fb, v) => LX("plx." + k, fb, v);
  const P = Plane, V = PLV;
  const ui = () => (S.ui.plh = S.ui.plh || { x: "stateGroup", seg: "priority", y: "count", scope: "", edit: false });
  const lc = lcTrim; // js/core/core.js
  H.saved = [];
  /** Save an analytics export (saveDownload) and toast the result; H.saved lists every file for tests. */
  function deliver(filename, data, type) {
    H.saved.push({ filename, type, size: data.length || data.byteLength, data });
    saveDownload(filename, data, type).then(ok => toast(ok ? T("savedFile", "Saved {name}", { name: filename }) : T("notSaved", "The file wasn't saved.")));
  }

  /* ---------------------------------------------------------------- 1. custom analytics with a segment */
  const lookups = () => ({ statusLabel: s => STATUS[s] || s, prioLabel: p => prioLabel(p), projectName: id => (S.projects[id] || {}).name || "?", areaOf: t => taskAreaId(t), areaName: id => (areaById(id) || {}).name || "?", cycleName: id => ((S.settings.cycles || []).find(c => c.id === id) || {}).name || "?", moduleName: id => ((S.settings.modules || []).find(m => m.id === id) || {}).name || "?", groupOf: planeGroupOf, weekStart: S.settings.weekStart ?? 1 });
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
  P.analyticsSections.push(() => {
    const u = ui(); const tb = table(); const rows = tableRows(tb);
    const sel = (k, list, cur, none) => `<select class="ctl sm" data-act-change="plh-ax" data-k="${k}">${none ? `<option value="">${esc(none)}</option>` : ""}${list.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(I7s(l))}</option>`).join("")}</select>`;
    return `<div class="card pl-sec plh-an"><div class="section-t">${esc(T("customAnalytics", "Custom analytics"))}</div>
      <div class="filters"><label class="lbl">${esc(T("xAxis", "X axis"))} ${sel("x", AXES(), u.x)}</label><label class="lbl">${esc(T("segment", "Segment"))} ${sel("seg", AXES().filter(a => a[0] !== u.x), u.seg, T("none", "None"))}</label>
      <label class="lbl">${esc(T("measure", "Measure"))} ${sel("y", [["count", T("count", "Count")], ["points", T("points", "Estimate points")]], u.y)}</label>
      <label class="lbl">${esc(T("f.project", "Project"))} ${sel("scope", activeProjects().map(p => [p.id, p.name]), u.scope, T("allProjects", "All projects"))}</label>
      <button class="btn sm" data-act="plh-csv">${ic("archive")}CSV</button><button class="btn sm" data-act="plh-xlsx">${ic("table")}XLSX</button></div>
      ${tb.rows.length ? stackedSVG(tb) : `<p class="muted">${esc(T("noData", "Nothing to chart yet."))}</p>`}
      <div class="tb-wrap"><table class="tb plh-table"><thead><tr>${rows[0].map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map((v, i) => `<td class="${i ? "mono" : ""}">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`;
  });
  const stamp = () => today();
  Object.assign(ACT, {
    "plh-ax": el => { const u = ui(); u[el.dataset.k] = el.value; if (el.dataset.k === "x" && u.seg === el.value) u.seg = ""; renderBody(); },
    "plh-csv": () => deliver(`analytics-${stamp()}.csv`, csvOf(tableRows(table())), "text/csv"),
    "plh-xlsx": () => deliver(`analytics-${stamp()}.xlsx`, Zip.write(xlsxFiles(tableRows(table()), T("analytics", "Analytics"))), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
  });

  /* ---------------------------------------------------------------- 2. Home widgets */
  Store.intercept((op, origins) => { if (op.coll === "tasks" && op.kind === "put" && op.rec && op.touch && !op.rec.createdBy && !Store.committed("tasks", op.rec.id) && !origins.some(o => o === "remote" || o === "load" || o === "import" || o === "restore")) op.rec.createdBy = S.settings.myName || "me"; });
  const mineCreated = t => { const c = lc(t.createdBy); return !!c && (c === "me" || c === lc(S.settings.myName)); };
  const WIDGETS = {
    assigned: { title: () => T("w.assigned", "Assigned to me"), html: () => listW(all().filter(t => isOpen(t) && (W9D.assignedToMe ? W9D.assignedToMe(t) : false)).sort(byDefault), T("w.assignedEmpty", "Nothing is assigned to you. Set your name in a Filters menu (My items) or Settings.")) },
    created: { title: () => T("w.created", "Created by me"), html: () => listW(all().filter(t => isOpen(t) && mineCreated(t)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), T("w.createdEmpty", "Items you create show here.")) },
    recent: { title: () => T("w.recent", "Recent"), html: () => listW(all().filter(t => !t.deletedAt).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 8), T("w.recentEmpty", "Nothing yet.")) },
    stickies: { title: () => T("w.stickies", "Stickies"), html: () => { const st = (S.settings.stickies || []).filter(s => !P.isEmptySticky(s)).slice(0, 6); return st.length ? `<div class="plh-stickies">${st.map(s => `<div class="plh-sticky" style="--sc:${esc(safeColor(s.color, "#fde68a"))}" data-act="nav" data-route="stickies"><b>${esc(s.title || "")}</b><span>${esc(String(s.body || "").slice(0, 120))}</span></div>`).join("")}</div>` : `<p class="muted">${esc(T("w.stickiesEmpty", "No stickies."))}</p>`; } },
    cycles: { title: () => T("w.cycles", "Cycle progress"), html: () => { const cs = (S.settings.cycles || []).filter(c => !c.archivedAt && P.cycleStatus(c, today()) === "current"); return cs.length ? cs.map(c => { const ts = all().filter(t => t.cycleId === c.id); const pr = P.progress(ts, planeGroupOf); const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0; return `<div class="row plh-cyc" data-act="nav" data-route="cycle-${esc(c.id)}"><div class="row-main"><div class="row-title">${esc(c.name)}</div><div class="row-meta"><span>${esc(P.cycleStatusLabel(c, today()))}</span><span>${esc(T("progressOf", "{done} of {total} done", pr))}</span></div></div><span class="pj-prog plh-prog"><i style="width:${pct}%"></i></span></div>`; }).join("") : `<p class="muted">${esc(T("w.cyclesEmpty", "No current cycle."))}</p>`; } },
    work: { title: () => T("w.work", "Your work"), html: () => { const ts = all().filter(t => (W9D.assignedToMe && W9D.assignedToMe(t)) || mineCreated(t)); const pr = P.progress(ts, planeGroupOf); return `<div class="plh-work">${P.GROUPS.map(g => `<span class="plh-wk">${V.stateIcon(g.key, g.color)}<b class="mono">${pr.byGroup[g.key]}</b><span class="muted">${esc(T("sg." + g.key, g.label))}</span></span>`).join("")}</div>`; } },
  };
  const DEF_ORDER = ["assigned", "created", "cycles", "recent", "stickies", "work"];
  /* One widget system (object-model wave): settings.homeWidgets also holds object widgets {id, on, ref, style, side} made by
     js/objects/objects.js (an object, a query or a collection shown as a link, list, compact list or tree, on Home and, with side,
     in the sidebar); H.kinds resolves a widget entry this file does not define (w → {title(), html()} | null). */
  H.kinds = [];
  const wdef = w => WIDGETS[w.id] || H.kinds.reduce((d, k) => d || k(w), null);
  H.wdef = wdef;
  /** The Home layout: saved widgets this file or H.kinds knows, then the default ones not yet placed. PLH.layout */
  const layout = () => { const saved = Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets.filter(w => w && wdef(w)) : []; const ids = saved.map(w => w.id); return saved.concat(DEF_ORDER.filter(id => !ids.includes(id)).map(id => ({ id, on: true }))); };
  H.layout = layout;
  /** A widget's task list (at most 8 rows and an "and n more" line), or its empty text. */
  const listW = (ts, empty) => (ts.length ? `<div class="list">${ts.slice(0, 8).map(t => rowHTML(t, { details: false })).join("")}</div>${ts.length > 8 ? `<p class="muted pl-small">${esc(T("andMore", "and {count} more", { count: ts.length - 8 }))}</p>` : ""}` : `<p class="muted">${esc(empty)}</p>`);
  NAV_EXTRA.push({ group: "gtd", route: "home", get label() { return T("home", "Home"); }, icon: "home" });
  ROUTES.push(r => (r === "home" ? { kind: "plh-home", title: T("home", "Home"), sub: T("homeSub", "Your work at a glance. Hide or move widgets with Customize."), noQuickAdd: false, placeholder: T("addTask", "Add a work item"), actions: `<button class="btn ${ui().edit ? "on" : ""}" data-act="plh-edit" aria-pressed="${!!ui().edit}">${ic("edit")}${esc(T("customize", "Customize"))}</button>`, headKey: String(!!ui().edit) } : null));
  BODY["plh-home"] = () => {
    const ed = ui().edit; const L0 = layout();
    return `<div class="plh-grid">${L0.filter(w => w.on || ed).map((w, i) => `<section class="card plh-w ${w.on ? "" : "off"}" data-plh-w="${esc(w.id)}"><div class="plh-wh"><b>${esc(wdef(w).title())}</b>${ed ? `<span class="hstack"><button class="icon-btn sm" data-act="plh-move" data-v="${esc(w.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(T("moveUp", "Move up"))}">↑</button><button class="icon-btn sm" data-act="plh-move" data-v="${esc(w.id)}" data-d="1" aria-label="${esc(T("moveDown", "Move down"))}">↓</button><label class="switch sm"><input type="checkbox" data-act-change="plh-show" data-v="${esc(w.id)}" ${w.on ? "checked" : ""}><span>${esc(T("show", "Show"))}</span></label></span>` : ""}</div>${w.on ? wdef(w).html() : ""}</section>`).join("")}</div>`;
  };
  const saveLayout = L0 => { const keep = (Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets : []).filter(w => w && !wdef(w)); S.settings.homeWidgets = L0.map(w => Object.assign({}, w, { on: !!w.on })).concat(keep); saveSettings(); }; // entries no resolver knows yet (another device's newer kind) are kept
  H.saveLayout = saveLayout;
  Object.assign(ACT, {
    "plh-edit": () => { ui().edit = !ui().edit; render(); },
    "plh-show": el => { const L0 = layout(); const w = L0.find(x => x.id === el.dataset.v); if (w) { w.on = el.checked; saveLayout(L0); } },
    "plh-move": el => { const L0 = layout(); const i = L0.findIndex(x => x.id === el.dataset.v); const j = i + Number(el.dataset.d); if (i < 0 || j < 0 || j >= L0.length) return; const [w] = L0.splice(i, 1); L0.splice(j, 0, w); saveLayout(L0); },
  });

  /* ---------------------------------------------------------------- 3. per-project features */
  const FEATURES = () => [["cycles", T("cycles", "Cycles")], ["modules", T("modules", "Modules")], ["intake", T("intake", "Intake")], ["pages", T("pages", "Pages")]];
  P.featureOn = (pid, k) => { const p = pid && S.projects[pid]; return !p || !p.features || p.features[k] !== false; };
  P.psSections = P.psSections || [];
  P.psSections.unshift(p => `<section class="plh-feat"><h3>${esc(T("features", "Features"))}</h3><p class="muted pl-small">${esc(T("featuresSub", "Turn off what this project doesn't use; its menus and fields disappear for this project only."))}</p>${FEATURES().map(([k, l]) => `<label class="switch"><input type="checkbox" data-act-change="plh-feat" data-pid="${esc(p.id)}" data-k="${k}" ${P.featureOn(p.id, k) ? "checked" : ""}><span>${esc(l)}</span></label>`).join("")}</section>`);
  ACT["plh-feat"] = el => { const p = S.projects[el.dataset.pid]; if (!p) return; const f = Object.assign({}, p.features); if (el.checked) delete f[el.dataset.k]; else f[el.dataset.k] = false; p.features = Object.keys(f).length ? f : null; saveProject(p); if (document.querySelector("#modalWrap .pl-ps-modal")) P.psRefresh(); renderBody(); };
  // grouping and filter choices
  ["pl:cycle", "pl:module"].forEach(k => Layers.add("afdb:" + k + ".avail", (args, inner) => { const R = args[0]; return (R.kind !== "project" || P.featureOn(R.o.id, k === "pl:cycle" ? "cycles" : "modules")) && inner([R]); }));
  V.featureOn = P.featureOn;
  /** The project's pages: pages that embed or mention one of its views (hidden when Pages is off). */
  AFTER.push(m => {
    if (!m || m.kind !== "project" || !m.pid) return;
    const head = document.querySelector("#view .pj-head, #viewHead"); if (!head || head.querySelector("[data-plh-pages]")) return;
    if (!P.featureOn(m.pid, "pages")) return;
    const pages = Store.records("pages").filter(pg => !pg.deletedAt && !pg.otype && (pg.projectId === m.pid || String(pg.body || "").includes(m.pid))).slice(0, 8); // its own pages (projectId) and pages that show its views
    if (!pages.length) return;
    head.insertAdjacentHTML("beforeend", `<div class="hstack pl-wrap plh-pages" data-plh-pages><span class="muted pl-small">${esc(T("pages", "Pages"))}:</span>${pages.map(pg => `<button class="chip btnchip" data-act="nav" data-route="page-${esc(pg.id)}">${ic("note")}${esc(pg.title || T("untitled", "Untitled"))}</button>`).join("")}</div>`);
  });

  addStyle(`
  .plh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px;align-items:start}
  .plh-w{display:flex;flex-direction:column;gap:8px;min-width:0}
  .plh-w.off{opacity:.55}
  .plh-wh{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .plh-stickies{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
  .plh-sticky{background:color-mix(in srgb,var(--sc) 35%,var(--surface));border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:4px;cursor:pointer;font-size:12.5px;min-height:60px}
  .plh-cyc{display:flex;align-items:center;gap:10px}
  .plh-prog{width:110px;flex:0 0 auto}
  .plh-work{display:flex;flex-wrap:wrap;gap:12px}
  .plh-wk{display:inline-flex;align-items:center;gap:5px}
  .plh-an .filters{flex-wrap:wrap}
  .plh-table td,.plh-table th{white-space:nowrap}
  .plh-pages{margin-top:6px}
  @media (max-width:420px){.plh-grid{grid-template-columns:minmax(0,1fr)}}
  `);
  return H;
})();
try { module.exports = PLH; } catch (e) { /* browser */ }
