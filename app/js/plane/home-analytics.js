/* Plane-style analytics, Home and project features at start-up (docs/benchmarks/FULL-PLANE.md group 8; PLH; prefix plh, strings
 * plx.*). Plane is AGPL-3.0: behaviour from its documentation only, no code copied.
 *   1. Custom analytics: the pure segment table and the XLSX / CSV writers (PLH.segmentTable, xlsxFiles, csvOf; Node); the card
 *      itself is in js/plane/home-ui.js.
 *   2. Home: new items record createdBy (your name; Store.intercept); PLH.kinds (widget kinds of other files, e.g.
 *      js/objects/objects.js), PLH.layout / wdef / saveLayout over settings.homeWidgets (synced).
 *   3. Per-project features (project.features {cycles, modules, intake, pages}: false = off): project settings switches; an
 *      off feature's UI is hidden for that project (P.featureOn: planning rows in the item panel, grouping and filter choices
 *      (Layers afdb:pl:cycle.avail / pl:module.avail), cycle and module scopes, the intake actions, the project's pages strip).
 * Registers the Lazy group "planehome" (js/core/html-tag.js, the html tag home-widgets.js uses, js/plane/home-ui.js and js/plane/home-widgets.js; Settings → Choose how Trellis works →
 * Features → Home, analytics and dashboards, featPlaneHome, on by default, and the Plane preset turns it on): its stubs keep the
 * Home, Your work and Dashboards sidebar entries (Lazy.nav), the routes, BODY plh-home / pld (Lazy.body), the ACTs and the
 * analytics card at their old place, and load it on first use. Node: the pure part. Tests: test/plane-b.smoke.js (PLB-8x),
 * test/plane-home.test.js (segment table, XLSX), test/features.smoke.js. CONTRACT.md section 5 "Lazy groups". */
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

  const T = LXP("plx.");
  const P = Plane, V = PLV;
  const ui = () => (S.ui.plh = S.ui.plh || { x: "stateGroup", seg: "priority", y: "count", scope: "", edit: false });
  const lc = lcTrim; // js/core/core.js
  H._h = { T, ui, lc }; // js/plane/home-ui.js
  /* ---------------------------------------------------------------- the Lazy group "planehome" (featPlaneHome)
     Home, its widgets (js/plane/home-widgets.js: quick links, dashboards, Your work, status updates) and the custom analytics
     card load on first use (js/plane/home-ui.js); these stubs keep the sidebar entries, routes, actions and the card at their
     old place. The Plane preset turns it on. */
  Lazy.group("planehome", { files: ["js/core/html-tag.js", "js/plane/home-ui.js", "js/plane/home-widgets.js"], key: "featPlaneHome", kb: 22, area: "plane", tools: ["plane"],
    label: () => LX("lzf.plh", "Home, analytics and dashboards"), help: () => LX("lzf.plhH", "Plane-style Home with widgets, Your work, dashboards and custom analytics charts. Who created each item is still recorded while this is off.") });
  const PH = "planehome";
  P.analyticsSections = P.analyticsSections || [];
  P.analyticsSections.push(() => (!Lazy.on(PH) ? "" : Lazy.loaded(PH) ? H.analyticsHTML() : (Lazy.use(PH, renderBody), "")));
  Lazy.act(PH, "plh-ax", "plh-csv", "plh-xlsx");

  /* ---------------------------------------------------------------- 2. Home widgets */
  Store.intercept((op, origins) => { if (op.coll === "tasks" && op.kind === "put" && op.rec && op.touch && !op.rec.createdBy && !Store.committed("tasks", op.rec.id) && !origins.some(o => o === "remote" || o === "load" || o === "import" || o === "restore")) op.rec.createdBy = S.settings.myName || "me"; });
  const DEF_ORDER = ["assigned", "created", "cycles", "recent", "stickies", "work"];
  /* One widget system (object-model wave): settings.homeWidgets also holds object widgets {id, on, ref, style, side} made by
     js/objects/objects.js (an object, a query or a collection shown as a link, list, compact list or tree, on Home and, with side,
     in the sidebar); H.kinds resolves a widget entry this file does not define (w → {title(), html()} | null). */
  H.kinds = [];
  const wdef = w => (H.widgets || {})[w.id] || H.kinds.reduce((d, k) => d || k(w), null); // built-in widgets: js/plane/home-ui.js
  H.wdef = wdef;
  /** The Home layout: saved widgets this file or H.kinds knows, then the default ones not yet placed. PLH.layout */
  const layout = () => { const saved = Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets.filter(w => w && wdef(w)) : []; const ids = saved.map(w => w.id); return saved.concat(DEF_ORDER.filter(id => !ids.includes(id)).map(id => ({ id, on: true }))); };
  H.layout = layout;
  Lazy.nav(PH, { group: "gtd", route: "home", get label() { return T("home", "Home"); }, icon: "home" });
  ROUTES.push(r => (r === "home" ? { kind: "plh-home", title: T("home", "Home"), sub: T("homeSub", "Your work at a glance. Hide or move widgets with Customize."), noQuickAdd: false, placeholder: T("addTask", "Add a work item"), actions: `<button class="btn ${ui().edit ? "on" : ""}" data-act="plh-edit" aria-pressed="${!!ui().edit}">${ic("edit")}${esc(T("customize", "Customize"))}</button>`, headKey: String(!!ui().edit) } : null));
  Lazy.body(PH, "plh-home");
  const saveLayout = L0 => { const keep = (Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets : []).filter(w => w && !wdef(w)); S.settings.homeWidgets = L0.map(w => Object.assign({}, w, { on: !!w.on })).concat(keep); saveSettings(); }; // entries no resolver knows yet (another device's newer kind) are kept
  H.saveLayout = saveLayout;
  Lazy.act(PH, "plh-edit", "plh-show", "plh-move");
  /* js/plane/home-widgets.js (in the group): its routes, sidebar entries and actions */
  ROUTES.push(r => (/^(dashboards|your-work|dash-[\w-]+)$/.test(r) ? { kind: "pld", route: r, title: r === "your-work" ? T("w.work", "Your work") : ((Array.isArray(S.settings.dashboards) ? S.settings.dashboards : []).find(d => "dash-" + d.id === r) || {}).name || LX("pld.title", "Dashboards") } : null));
  Lazy.body(PH, "pld");
  Lazy.nav(PH, { group: "gtd", route: "your-work", get label() { return T("w.work", "Your work"); }, icon: "person" });
  Lazy.nav(PH, { group: "more", route: "dashboards", get label() { return LX("pld.title", "Dashboards"); }, icon: "chart" });
  Lazy.act(PH, "form:plr-l-add", "plr-l-del", "plr-l-move", "plr-l-edit", "form:plr-l-save", "plr-d-set", "plr-w-add");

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
