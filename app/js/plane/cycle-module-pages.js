/* Plane-style cycle and module pages (docs/benchmarks/FULL-PLANE.md group 5; prefix plp, strings plx.*). Plane is AGPL-3.0:
 * behaviour from its documentation only, no code copied.
 *   A cycle or module page shows its work items with the project view switcher: list, board, table (spreadsheet), Gantt and
 *   calendar views of its own (cycle.views / module.views in settings), with the Filters and Display menus of views.js,
 *   plus an analytics panel: breakdowns by assignee, label and state, by count or estimate points.
 *   Modules have a lead and members (plane.js module form; filter on the modules list).
 * Plugs into js/projects/project-pages.js through ProjectUI.OWNERS (owner kinds "cycle" and "module") and into plane.js through
 * Plane.pageViews / Plane.personChip. Tests: test/plane-a.smoke.js (PLA-4x). */
"use strict";
const PLP = (() => {
  const H = {};
  if (!globalThis.document) return H;
  const T = (k, fb, v) => LX("plx." + k, fb, v);
  const PU = ProjectUI, P = Plane, V = PLV;
  const ui = () => (S.ui.plp = S.ui.plp || { an: "assignees", unit: "count" });
  const lists = { cycle: () => S.settings.cycles || [], module: () => S.settings.modules || [] };
  /** The owner adapter of a cycle or module page: get(id), save(), its tasks (shared by the page, its analytics and its updates). */
  const OWN = kind => ({
    get: id => lists[kind]().find(x => x.id === id),
    save: () => saveSettings(),
    tasks: o => all().filter(t => (kind === "cycle" ? t.cycleId === o.id : (t.modules || []).includes(o.id))),
  });
  PU.OWNERS.cycle = OWN("cycle"); PU.OWNERS.module = OWN("module");
  P.personChip = n => `<span class="plv-person">${V.avatar(n)}<span>${esc(n)}</span></span>`;
  /* Boards on these pages group by state (the scope project's states) or else by state group. */
  Layers.add("afdb:defaultGroup", (args, inner) => { const [R, v] = args; return R.kind === "cycle" || R.kind === "module" ? ((v.kind === "kanban" || v.kind === "list") ? (R.o.projectId && V.states(R.o.projectId) ? "pl:state" : "pl:stateGroup") : "") : inner([R, v]); });

  /* ---------------------------------------------------------------- analytics panel */
  const pts = t => P.pointsOf(t);
  /** A cycle's or module's tasks grouped by a breakdown key (assignee, label, state, priority): counts and points, done and total. */
  function breakdown(kind, tasks) {
    const m = new Map(); const add = (k, label, icon, t) => { const e = m.get(k) || { k, label, icon, n: 0, d: 0, p: 0, pd: 0 }; const done = planeGroupOf(t) === "completed"; e.n++; e.p += pts(t); if (done) { e.d++; e.pd += pts(t); } m.set(k, e); };
    tasks.forEach(t => {
      if (kind === "assignees") { const a = V.assignees(t); if (!a.length) add("", T("noAssignee", "No assignee"), "", t); else a.forEach(n => add("p:" + n.toLowerCase(), n, V.avatar(n), t)); }
      else if (kind === "labels") { if (!(t.tags || []).length) add("", T("noLabel", "No label"), "", t); else t.tags.forEach(g => add(g, "#" + g, `<i class="pl-dot" style="background:${esc(tagColor(g))}"></i>`, t)); }
      else { const s = planeStateOf(t); const g = planeGroupOf(t) || "unstarted"; if (s) add(s.group + ":" + s.name.toLowerCase(), s.name, V.stateIcon(s.group, s.color), t); else add("g:" + g, T("sg." + g, P.groupInfo(g).label), V.stateIcon(g), t); }
    });
    const out = [...m.values()];
    if (kind === "states") out.sort((a, b) => P.GROUP_KEYS.indexOf(a.k.split(":")[0].replace(/^g$/, "")) - P.GROUP_KEYS.indexOf(b.k.split(":")[0].replace(/^g$/, "")));
    else out.sort((a, b) => (a.k === "") - (b.k === "") || b.n - a.n || a.label.localeCompare(b.label));
    return out;
  }
  H.breakdown = breakdown;
  /** The page's analytics panel: breakdown picker, count or points, and the rows with progress bars. */
  function analyticsHTML(kind, o, tasks) {
    const u = ui(); const usePts = u.unit === "points" && tasks.some(t => pts(t));
    const rows = breakdown(u.an, tasks);
    const tab = (k, l) => `<button type="button" class="${u.an === k ? "on" : ""}" data-act="plp-an" data-v="${k}" aria-pressed="${u.an === k}">${esc(l)}</button>`;
    return `<aside class="card plp-an" aria-label="${esc(T("breakdown", "Breakdown"))}"><div class="section-t">${esc(T("breakdown", "Breakdown"))}</div>
      <div class="seg sm plp-tabs">${tab("assignees", T("assignees", "Assignees"))}${tab("labels", T("labels", "Labels"))}${tab("states", T("states", "States"))}</div>
      ${tasks.some(t => pts(t)) ? `<div class="seg sm"><button type="button" class="${usePts ? "" : "on"}" data-act="plp-unit" data-v="count">${esc(T("count", "Count"))}</button><button type="button" class="${usePts ? "on" : ""}" data-act="plp-unit" data-v="points">${esc(T("points", "Estimate points"))}</button></div>` : ""}
      <div class="plp-rows">${rows.length ? rows.map(r => { const n = usePts ? r.p : r.n, d = usePts ? r.pd : r.d; return `<div class="plp-row" data-plp-k="${esc(r.k)}"><span class="plp-l">${r.icon}<span>${esc(r.label)}</span></span><span class="pl-bar"><i style="width:${n ? (d / n * 100).toFixed(1) : 0}%;background:var(--ok)"></i></span><span class="mono plp-n">${d}/${n}</span></div>`; }).join("") : `<p class="muted">${esc(T("noItems", "No work items yet."))}</p>`}</div></aside>`;
  }
  Object.assign(ACT, {
    "plp-an": (el, e, c) => { ui().an = c.v; renderBody(); },
    "plp-unit": (el, e, c) => { ui().unit = c.v; renderBody(); },
    "plp-view": el => { const o = PU.OWNERS[el.dataset.k].get(el.dataset.o); if (!o) return; o.viewId = el.dataset.v; saveSettings(); renderBody(); },
    "plp-view-add": el => { const o = PU.OWNERS[el.dataset.k].get(el.dataset.o); if (!o || !el.value) return; const v = PU.makeView(el.value === "calendar" ? T("calendar", "Calendar") : null, el.value); o.views.push(v); o.viewId = v.id; saveSettings(); renderBody(); },
  });

  /* ---------------------------------------------------------------- the page: view tabs, the view, the analytics panel */
  const KIND_ICON = { list: "list", kanban: "kanban", table: "table", gantt: "gantt", calendar: "cal" };
  P.pageViews = (kind, o, tasks) => {
    PU.ensureViews(o, () => saveSettings());
    const v = PU.activeView(o);
    const tabs = `<div class="tabs pj-tabs plp-tabsbar" role="tablist">${o.views.map(x => `<button class="tab ${x.id === v.id ? "on" : ""}" role="tab" aria-selected="${x.id === v.id}" data-act="plp-view" data-k="${kind}" data-o="${esc(o.id)}" data-v="${esc(x.id)}">${ic(KIND_ICON[x.kind] || x.kind)}${esc(x.title || x.kind)}</button>`).join("")}
      <select class="ctl sm plp-addview" data-act-change="plp-view-add" data-k="${kind}" data-o="${esc(o.id)}" aria-label="${esc(T("addView", "Add a view"))}"><option value="">${esc(T("addView", "Add a view"))}…</option>${PU.KINDS.filter(k => ["list", "kanban", "table", "gantt", "gallery"].includes(k[0])).concat([["calendar", T("calendar", "Calendar")]]).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></div>`;
    return `<div class="plp-page">${tabs}<div class="plp-main">${PU.projectViewHTML(Object.assign({}, o, { kind }), v, tasks)}</div>${analyticsHTML(kind, o, tasks)}</div>`;
  };

  addStyle(`
  .plp-page{display:grid;grid-template-columns:minmax(0,1fr) 260px;grid-template-areas:"tabs tabs" "main side";gap:12px;align-items:start}
  .plp-tabsbar{grid-area:tabs;align-items:center}
  .plp-main{grid-area:main;min-width:0}
  .plp-an{grid-area:side;display:flex;flex-direction:column;gap:8px;position:sticky;top:8px}
  .plp-rows{display:flex;flex-direction:column;gap:6px}
  .plp-row{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(40px,1fr) auto;gap:8px;align-items:center;font-size:12.5px}
  .plp-l{display:inline-flex;align-items:center;gap:5px;min-width:0}
  .plp-l span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .plp-addview{width:auto;margin-left:6px}
  @media (max-width:900px){.plp-page{grid-template-columns:minmax(0,1fr);grid-template-areas:"tabs" "side" "main"}.plp-an{position:static}}
  `);
  return H;
})();
