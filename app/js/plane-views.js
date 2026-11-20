/* Plane-style views (docs/benchmarks/FULL-PLANE.md; prefix plv, strings plx.*). Plane is AGPL-3.0: behaviour from its public
 * documentation and product knowledge only, no code copied.
 *   2. State-aware layouts: board and list grouped by workflow state (the default when a project uses states; dragging a card
 *      sets the state), group and sub-group (swimlanes) by state, state group, priority, assignees, labels, cycle, module,
 *      estimate and due; Display menu per view: group by, sub-group by, order by, show empty groups, show sub-work items and
 *      display properties.
 * Data (all per view, saved with it; project.views[] / filter.views[]): groupBy ("" = none, unset = default), subGroupBy,
 *   orderBy {by, dir}, showEmpty (false hides 0-count groups), showSub (false: top-level items only), displayProps [TCOLS keys].
 * Plugs into js/appflowy-db.js (AFDB.GROUPERS, AFDB.BI, defaultGroup / defaultProps / rowProps / groupIcon hooks) and
 * js/ui-project.js (ProjectUI.TCOLS); the Display button is added to every project / saved-filter view after render.
 * Tests: test/plane-a.smoke.js (PLA-1x). */
"use strict";
const PLV = (() => {
  const H = {};
  if (!globalThis.document) return H; // UI module
  const T = (k, fb, v) => LX("plx." + k, fb, v);
  const AF = AFDB, PU = () => ProjectUI, P = Plane;
  const GK = P.GROUP_KEYS;
  const ui = () => (S.ui.plv = S.ui.plv || { pop: null });
  const lc = s => String(s == null ? "" : s).toLowerCase();

  /* ---------------------------------------------------------------- shared lookups */
  const cycles = () => S.settings.cycles || [];
  const modules = () => S.settings.modules || [];
  const cycleById = id => cycles().find(c => c.id === id);
  const moduleById = id => modules().find(m => m.id === id);
  const states = pid => P.projectStates(pid);
  /** The task's people (several assignees; the single legacy field until js/plane-items.js adds the set). */
  const assigneesOf = t => (H.assigneesOf ? H.assigneesOf(t) : t.assignee ? [t.assignee] : []);
  const setAssignees = (t, names) => (H.setAssignees ? H.setAssignees(t, names) : updateTask(t.id, { assignee: names[0] || "" }));
  const people = tasks => { const m = new Map(); (S.settings.people || []).forEach(p => m.set(lc(p.name), p.name)); (tasks || []).forEach(t => assigneesOf(t).forEach(n => { if (!m.has(lc(n))) m.set(lc(n), n); })); return [...m.values()].sort((a, b) => a.localeCompare(b)); };
  const scoped = (list, R) => list.filter(x => !x.archivedAt && (R.kind !== "project" || !x.projectId || x.projectId === R.o.id));
  Object.assign(H, { cycles, modules, cycleById, moduleById, states, assigneesOf: null, setAssignees: null, people, lc, T });
  H.assignees = assigneesOf; H.writeAssignees = setAssignees;

  /* ---------------------------------------------------------------- state icons (Plane's state-group glyphs, drawn here) */
  function stateIcon(group, color) {
    const c = esc(safeColor(color || (P.groupInfo(group) || {}).color || "#999"));
    const body = group === "backlog" ? `<circle cx="8" cy="8" r="6" fill="none" stroke="${c}" stroke-width="1.6" stroke-dasharray="2.4 2"/>`
      : group === "unstarted" ? `<circle cx="8" cy="8" r="6" fill="none" stroke="${c}" stroke-width="1.6"/>`
      : group === "started" ? `<circle cx="8" cy="8" r="6" fill="none" stroke="${c}" stroke-width="1.6"/><path d="M8 4.2a3.8 3.8 0 0 1 0 7.6z" fill="${c}"/>`
      : group === "completed" ? `<circle cx="8" cy="8" r="7" fill="${c}"/><path d="M4.9 8.3l2.1 2.1 4.1-4.4" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<circle cx="8" cy="8" r="7" fill="${c}"/><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>`;
    return `<svg class="plv-si plv-si-${esc(group)}" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">${body}</svg>`;
  }
  const initials = n => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
  const avatar = n => `<span class="plv-av" title="${esc(n)}" style="--av:${esc(PALETTE[[...String(n)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % PALETTE.length])}">${esc(initials(n))}</span>`;
  Object.assign(H, { stateIcon, avatar });

  /* ---------------------------------------------------------------- columns (chips on cards and rows; the grid in js/plane-views.js part 4) */
  const stateCell = t => { const s = planeStateOf(t); return s ? `<span class="plv-state">${stateIcon(s.group, s.color)}${esc(s.name)}</span>` : ""; };
  const estOf = t => { const p = S.projects[t.projectId]; return p && p.estimate; };
  const TC = PU().TCOLS;
  Object.assign(TC, {
    "pl:state": { label: "State", lx: () => T("state", "State"), val: t => { const s = planeStateOf(t); return s ? GK.indexOf(s.group) * 1e7 + (s.seq || 0) : null; }, html: stateCell },
    "pl:assignees": { label: "Assignees", lx: () => T("assignees", "Assignees"), val: t => lc(assigneesOf(t).join(",")) || null, html: t => assigneesOf(t).map(n => `<span class="plv-person">${avatar(n)}<span>${esc(n)}</span></span>`).join("") },
    "pl:points": { label: "Points", lx: () => T("points", "Estimate points"), val: t => (t.points == null || t.points === "" ? null : isFinite(+t.points) ? +t.points : String(t.points)), html: t => (t.points == null || t.points === "" ? "" : `<span class="plv-est">${ic("chart")}${esc(P.estLabel(estOf(t), t.points))}</span>`) },
    "pl:cycle": { label: "Cycle", lx: () => T("cycle", "Cycle"), val: t => { const c = cycleById(t.cycleId); return c ? lc(c.name) : null; }, html: t => { const c = cycleById(t.cycleId); return c ? `<span class="plv-cyc">${ic("cycle")}${esc(c.name)}</span>` : ""; } },
    "pl:module": { label: "Modules", lx: () => T("modules", "Modules"), val: t => lc((t.modules || []).map(id => (moduleById(id) || {}).name).filter(Boolean).join(",")) || null, html: t => (t.modules || []).map(moduleById).filter(Boolean).map(m => `<span class="plv-mod">${ic("module")}${esc(m.name)}</span>`).join("") },
    "pl:parent": { label: "Parent", lx: () => T("parent", "Parent"), val: t => { const p = S.tasks[Engine.parentOf(t, S.tasks)]; return p ? lc(p.title) : null; }, html: t => { const p = S.tasks[Engine.parentOf(t, S.tasks)]; return p ? `<span class="plv-parent">${esc(p.title || "")}</span>` : ""; } },
    "pl:subs": { label: "Sub-items", lx: () => T("subItems", "Sub-work items"), val: t => Engine.childrenOf(t, S.tasks).length || null, html: t => { const k = Engine.childrenOf(t, S.tasks); if (!k.length) return ""; const d = k.filter(isDoneStatus).length; return `<span class="plv-subs">${ic("steps")}${d}/${k.length}</span>`; } },
  });
  const BIX = {
    "pl:state": { kind: "text", get: t => (planeStateOf(t) || {}).name || "", group: true },
    "pl:assignees": { kind: "list", get: t => assigneesOf(t), group: true },
    "pl:points": { kind: "number", get: t => (t.points == null || t.points === "" ? null : t.points) },
    "pl:cycle": { kind: "text", get: t => (cycleById(t.cycleId) || {}).name || "", group: true },
    "pl:module": { kind: "list", get: t => (t.modules || []).map(id => (moduleById(id) || {}).name).filter(Boolean), group: true },
    "pl:parent": { kind: "text", get: t => (S.tasks[Engine.parentOf(t, S.tasks)] || {}).title || "" },
    "pl:subs": { kind: "number", get: t => Engine.childrenOf(t, S.tasks).length || null },
  };
  Object.assign(AF.BI, BIX);
  H.BIX = BIX;

  /* ---------------------------------------------------------------- 2. grouping registry */
  const G = AF.GROUPERS;
  const stateKey = s => s.group + ":" + lc(s.name);
  function stateGroups(R, tasks) {
    if (R.kind === "project") { const st = states(R.o.id); return st ? P.sortStates(st).map(s => ({ id: s.id, label: s.name, color: s.color, group: s.group })) : []; }
    const m = new Map(); tasks.forEach(t => { const s = planeStateOf(t); if (s && !m.has(stateKey(s))) m.set(stateKey(s), { id: stateKey(s), label: s.name, color: s.color, group: s.group }); });
    return [...m.values()].sort((a, b) => GK.indexOf(a.group) - GK.indexOf(b.group) || a.label.localeCompare(b.label));
  }
  G["pl:state"] = {
    label: () => T("state", "State"), at: 0, avail: R => R.kind !== "project" || !!states(R.o.id),
    groups: stateGroups,
    of: (t, R) => { const s = planeStateOf(t); return [s ? (R.kind === "project" ? s.id : stateKey(s)) : ""]; },
    apply: (t, from, to) => {
      const st = states(t.projectId); if (!st) { toast(T("noStates", "This task's project doesn't use workflow states.")); return false; }
      const s = st.find(x => x.id === to) || st.find(x => stateKey(x) === to) || P.sortStates(st).find(x => String(to).startsWith(x.group + ":"));
      if (!s) return false; P.setTaskState(t.id, s.id); return true;
    },
  };
  /** Moving a task without workflow states between state groups changes its GTD status (Backlog = someday, Unstarted = inbox, Started = next). */
  function setGroup(t, g) {
    const st = states(t.projectId);
    if (st) { const s = P.sortStates(st).find(x => x.group === g); if (s) { P.setTaskState(t.id, s.id); return true; } }
    if (g === "completed") { if (!isDoneStatus(t)) completeTask(t.id); return true; }
    if (g === "cancelled") { if (!t.cancelled) cancelTask(t.id); return true; }
    if (isDoneStatus(t)) reopenTask(t.id);
    updateTask(t.id, { status: g === "backlog" ? "someday" : g === "unstarted" ? "inbox" : "next" }); return true;
  }
  H.setGroup = setGroup;
  G["pl:stateGroup"] = {
    label: () => T("stateGroup", "State group"), at: 1,
    groups: () => P.GROUPS.map(g => ({ id: g.key, label: T("sg." + g.key, g.label), color: g.color, group: g.key })),
    of: t => [planeGroupOf(t) || ""],
    apply: (t, from, to) => (to ? setGroup(t, to) : false),
  };
  G["pl:assignees"] = {
    label: () => T("assignees", "Assignees"),
    groups: (R, tasks) => [{ id: "", label: T("noAssignee", "No assignee") }].concat(people(tasks).map(n => ({ id: "p:" + lc(n), label: n, person: n }))),
    of: t => { const a = assigneesOf(t); return a.length ? a.map(n => "p:" + lc(n)) : [""]; },
    apply: (t, from, to) => {
      let a = assigneesOf(t).filter(n => "p:" + lc(n) !== from);
      if (!to) a = []; else if (!a.some(n => "p:" + lc(n) === to)) a.push(people([t]).find(n => "p:" + lc(n) === to) || to.slice(2));
      setAssignees(t, a); return true;
    },
  };
  G["pl:cycle"] = {
    label: () => T("cycle", "Cycle"), avail: () => cycles().length > 0,
    groups: R => [{ id: "", label: T("noCycle", "No cycle") }].concat(scoped(cycles(), R).map(c => ({ id: c.id, label: c.name, color: { current: "#16a34a", upcoming: "#3f76ff", draft: "#a3a3a3", completed: "#737373" }[P.cycleStatus(c, today())] }))),
    of: t => [t.cycleId && cycleById(t.cycleId) ? t.cycleId : ""],
    apply: (t, from, to) => { updateTask(t.id, { cycleId: to || null }); return true; },
  };
  G["pl:module"] = {
    label: () => T("module", "Module"), avail: () => modules().length > 0,
    groups: R => [{ id: "", label: T("noModule", "No module") }].concat(scoped(modules(), R).map(m => ({ id: m.id, label: m.name, color: P.moduleStatusInfo(m.status).color }))),
    of: t => { const ms = (t.modules || []).filter(id => moduleById(id)); return ms.length ? ms : [""]; },
    apply: (t, from, to) => { let ms = (t.modules || []).filter(x => x !== from); if (!to) ms = []; else if (!ms.includes(to)) ms.push(to); updateTask(t.id, { modules: ms }); return true; },
  };
  G["pl:points"] = {
    label: () => T("estimate", "Estimate"), avail: R => R.kind !== "project" || !!R.o.estimate,
    groups: (R, tasks) => {
      const est = R.kind === "project" ? R.o.estimate : null;
      const vals = est ? est.values.map(String) : [...new Set(tasks.map(t => t.points).filter(x => x != null && x !== "").map(String))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      return [{ id: "", label: T("noEstimate", "No estimate") }].concat(vals.map(v => ({ id: "e:" + v, label: P.estLabel(est, v) })));
    },
    of: t => [t.points != null && t.points !== "" ? "e:" + t.points : ""],
    apply: (t, from, to) => {
      const est = estOf(t); if (to && !est) { toast(T("noEst", "This task's project has no estimates.")); return false; }
      const v = to ? est.values.find(x => String(x) === to.slice(2)) : null; if (to && v == null) return false;
      updateTask(t.id, { points: to ? v : null }); return true;
    },
  };
  /** Board and list default to State when the project uses workflow states (Plane). */
  AF.defaultGroup = (R, v) => ((v.kind === "kanban" || v.kind === "list") && R.kind === "project" && states(R.o.id) ? "pl:state" : "");
  const PLANE_PROPS = ["num", "pl:state", "priority", "pl:assignees", "tags", "due", "pl:points"];
  AF.defaultProps = R => (R.kind === "project" && states(R.o.id) ? PLANE_PROPS : null);
  AF.groupIcon = g => (g.group ? stateIcon(g.group, g.color) : g.person ? avatar(g.person) : g.color ? `<span class="afd-gdot" style="background:${esc(safeColor(g.color))}"></span>` : "");
  const ROW_KEYS = ["num", "pl:state", "pl:assignees", "pl:points", "pl:cycle", "pl:module", "pl:subs", "start"];
  /** Display properties of a list row (the row itself already shows the due date, tags and project). */
  AF.rowProps = (t, R, v) => {
    const keys = Array.isArray(v.displayProps) ? v.displayProps : AF.defaultProps(R, v) || [];
    return keys.filter(k => ROW_KEYS.includes(k) && TC[k]).map(k => { const h = k === "start" ? (t.start ? `<span class="plv-start">${ic("today")}${esc(fmtWhen(t.start))}</span>` : "") : TC[k].html(t); return h ? `<span class="plv-chip" data-plv-k="${esc(k)}">${h}</span>` : ""; }).join("");
  };

  /* ---------------------------------------------------------------- Display menu */
  const DISPLAY_KEYS = ["num", "pl:state", "priority", "pl:assignees", "tags", "start", "due", "pl:points", "pl:cycle", "pl:module", "pl:subs"];
  const ORDER_BY = [["manual", () => T("o.manual", "Manual")], ["created", () => T("o.created", "Last created")], ["updated", () => T("o.updated", "Last updated")], ["start", () => T("o.start", "Start date")], ["due", () => T("o.due", "Due date")], ["priority", () => T("o.priority", "Priority")], ["title", () => T("o.title", "Title")]];
  const label = k => (TC[k] ? (TC[k].lx ? TC[k].lx() : I7s(TC[k].label)) : k);
  function displayHTML(c) {
    const v = c.view, R = { kind: c.kind, o: c.o }; const grouped = v.kind === "kanban" || v.kind === "list";
    const gk = AF.gkey(R, v); const opts = AF.groupables ? AF.groupables(R) : [];
    const sel = (k, cur, list, none) => `<select class="ctl sm" data-act-change="plv-set" data-k="${k}" aria-label="${esc(k)}">${none ? `<option value="">${esc(none)}</option>` : ""}${list.map(([x, l]) => `<option value="${esc(x)}" ${cur === x ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const on = Array.isArray(v.displayProps) ? v.displayProps : AF.defaultProps(R, v) || ["due", "priority", "tags", "assignee"].map(k => (k === "assignee" ? "pl:assignees" : k));
    const ob = (v.orderBy && v.orderBy.by) || "manual";
    let h = `<div class="pj-pop plv-pop" role="dialog" aria-label="${esc(T("display", "Display"))}">`;
    if (grouped) h += `<label class="lbl">${esc(T("groupBy", "Group by"))}${sel("groupBy", gk, opts, T("none", "None"))}</label><label class="lbl">${esc(T("subGroupBy", "Sub-group by"))}${sel("subGroupBy", v.subGroupBy || "", opts.filter(o => o[0] !== gk), T("none", "None"))}</label>`;
    h += `<label class="lbl">${esc(T("orderBy", "Order by"))}${sel("orderBy", ob, ORDER_BY.map(([k, l]) => [k, l()]))}</label>`;
    if (grouped) h += `<label class="switch"><input type="checkbox" data-act-change="plv-set" data-k="showEmpty" ${v.showEmpty === false ? "" : "checked"}><span>${esc(T("showEmpty", "Show empty groups"))}</span></label>`;
    h += `<label class="switch"><input type="checkbox" data-act-change="plv-set" data-k="showSub" ${v.showSub === false ? "" : "checked"}><span>${esc(T("showSub", "Show sub-work items"))}</span></label>`;
    h += `<div class="fp-h">${esc(T("displayProps", "Display properties"))}</div><div class="fp-chips plv-props">${DISPLAY_KEYS.filter(k => TC[k]).map(k => `<button type="button" class="chip btnchip ${on.includes(k) ? "on" : ""}" data-act="plv-prop" data-v="${esc(k)}" aria-pressed="${on.includes(k)}">${esc(label(k))}</button>`).join("")}</div></div>`;
    return h;
  }
  H.barParts = []; // later parts (filters) add buttons: fn(ctx) → html
  function barHTML(c) {
    const open = ui().pop === "disp:" + c.view.id;
    return `<div class="filters plv-bar" data-plv-bar>${H.barParts.map(f => f(c)).join("")}<span class="pj-popwrap plv-popwrap"><button type="button" class="btn sm" data-act="plv-pop" data-v="disp:${esc(c.view.id)}" aria-expanded="${open}">${ic("sliders") || ic("list")}${esc(T("display", "Display"))}</button>${open ? displayHTML(c) : ""}</span></div>`;
  }
  H.barHTML = barHTML;
  /** Adds the bar to every view root (project, saved filter, cycle and module pages) after each render. */
  AFTER.push(() => {
    document.querySelectorAll("#viewBody .pv[data-pv]").forEach(root => {
      const c = PU().ctxOf(root); if (!c || !c.view) return;
      const old = root.querySelector(":scope > [data-plv-bar]"); if (old) old.remove();
      root.insertAdjacentHTML("afterbegin", barHTML(c));
      const v = c.view, R = { kind: c.kind, o: c.o }; const keys = Array.isArray(v.displayProps) ? v.displayProps : AF.defaultProps(R, v);
      root.toggleAttribute("data-plv-nodue", !!keys && !keys.includes("due"));
    });
  });
  const ctxEl = el => PU().ctxOf(el);
  const saveView = (el, fn) => { const c = ctxEl(el); if (!c || !c.view) return; fn(c.view, c); c.save(); renderBody(); };
  Object.assign(ACT, {
    "plv-pop": (el, e) => { e.stopPropagation(); ui().pop = ui().pop === el.dataset.v ? null : el.dataset.v; renderBody(); },
    "plv-set": el => saveView(el, v => {
      const k = el.dataset.k;
      if (k === "showEmpty" || k === "showSub") { if (el.checked) delete v[k]; else v[k] = false; return; }
      if (k === "orderBy") { if (el.value === "manual") delete v.orderBy; else v.orderBy = { by: el.value }; return; }
      if (k === "subGroupBy") { if (el.value) v.subGroupBy = el.value; else delete v.subGroupBy; return; }
      v.groupBy = el.value; if (v.subGroupBy === el.value) delete v.subGroupBy;
    }),
    "plv-prop": el => saveView(el, (v, c) => { const R = { kind: c.kind, o: c.o }; const cur = (Array.isArray(v.displayProps) ? v.displayProps : AF.defaultProps(R, v) || ["due", "priority", "tags", "pl:assignees"]).filter(k => k !== el.dataset.v); if (el.getAttribute("aria-pressed") !== "true") cur.push(el.dataset.v); v.displayProps = DISPLAY_KEYS.filter(k => cur.includes(k)); delete v.cardProps; }),
  });
  document.addEventListener("click", e => { if (!ui().pop || (e.target.closest && e.target.closest(".plv-popwrap"))) return; ui().pop = null; scheduleRender(); }, true);

  addStyle(`
  .plv-bar{margin:0 0 8px;gap:6px}
  .plv-popwrap{position:relative}
  .plv-pop{min-width:260px;max-width:min(340px,calc(100vw - 32px));display:flex;flex-direction:column;gap:8px;padding:12px}
  .plv-pop .lbl{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .plv-pop .lbl select{max-width:170px}
  .plv-props{flex-wrap:wrap}
  .plv-si{flex:0 0 auto;vertical-align:-2px}
  .plv-state,.plv-person,.plv-est,.plv-cyc,.plv-mod,.plv-subs,.plv-start{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
  .plv-est .i,.plv-cyc .i,.plv-mod .i,.plv-subs .i,.plv-start .i{width:13px;height:13px}
  .plv-av{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:var(--av);color:#fff;font-size:9.5px;font-weight:600;flex:0 0 auto}
  .plv-chip{display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:6px;padding:0 5px;font-size:11.5px;line-height:18px;color:var(--muted)}
  .plv-person+.plv-person{margin-left:2px}
  .pv[data-plv-nodue] .row .m-due{display:none}
  .afd-swim-wrap{padding-bottom:10px}
  .afd-swim{display:flex;flex-direction:column;gap:8px;min-width:min-content}
  .afd-swim-head{position:sticky;top:0;z-index:2}
  .afd-swim-head .kb-col{max-height:none;padding:6px 8px}
  .afd-lane{border:1px solid var(--line);border-radius:12px;padding:6px;background:color-mix(in srgb,var(--surface-2) 45%,transparent)}
  .afd-lane-h{display:flex;align-items:center;gap:6px;padding:2px 4px 6px;position:sticky;left:0;width:max-content}
  .afd-lane-row .kb-col{min-height:56px}
  .afd-subg{margin-left:18px}
  `);
  return H;
})();
