/* Plane-style views (docs/benchmarks/FULL-PLANE.md; prefix plv, strings plx.*). Plane is AGPL-3.0: behaviour from its public
 * documentation and product knowledge only, no code copied.
 *   2. State-aware layouts: board and list grouped by workflow state (the default when a project uses states; dragging a card
 *      sets the state), group and sub-group (swimlanes) by state, state group, priority, assignees, labels, cycle, module,
 *      estimate and due; Display menu per view: group by, sub-group by, order by, show empty groups, show sub-work items and
 *      display properties.
 * Data (all per view, saved with it; project.views[] / filter.views[]): groupBy ("" = none, unset = default), subGroupBy,
 *   orderBy {by, dir}, showEmpty (false hides 0-count groups), showSub (false: top-level items only), displayProps [TCOLS keys].
 * Plugs into js/projects/database.js (AFDB.GROUPERS, AFDB.BI, defaultGroup / defaultProps / rowProps / groupIcon hooks) and
 * js/projects/project-pages.js (ProjectUI.TCOLS); the Display button is added to every project / saved-filter view after render.
 * Tests: test/plane-a.smoke.js (PLA-1x). */
"use strict";
const PLV = (() => {
  const H = {};
  if (!globalThis.document) return H; // UI module
  const T = (k, fb, v) => LX("plx." + k, fb, v);
  const AF = AFDB, PU = () => ProjectUI, P = Plane;
  const GK = P.GROUP_KEYS;
  const ui = () => (S.ui.plv = S.ui.plv || { pop: null });

  /* ---------------------------------------------------------------- shared lookups */
  const cycles = () => S.settings.cycles || [];
  const modules = () => S.settings.modules || [];
  const cycleById = id => cycles().find(c => c.id === id);
  const moduleById = id => modules().find(m => m.id === id);
  const states = pid => P.projectStates(pid);
  /** The task's people (several assignees; the single legacy field until work-items.js adds the set). */
  const assigneesOf = t => (H.assigneesOf ? H.assigneesOf(t) : t.assignee ? [t.assignee] : []);
  const setAssignees = (t, names) => (H.setAssignees ? H.setAssignees(t, names) : updateTask(t.id, { assignee: names[0] || "" }));
  /** Everyone that can be assigned: the people list in settings, then names found on the tasks (case-insensitive, first spelling kept). */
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
  /** A person's round initials badge, its colour picked from the name. */
  const avatar = n => `<span class="plv-av" title="${esc(n)}" style="--av:${esc(PALETTE[[...String(n)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % PALETTE.length])}">${esc(initials(n))}</span>`;
  Object.assign(H, { stateIcon, avatar });

  /* ---------------------------------------------------------------- columns (chips on cards and rows; the grid in views.js part 4) */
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
  /** The project whose states a view groups by: the project itself, or the project a cycle or module is scoped to. */
  const statesProject = R => (R.kind === "project" ? R.o.id : (R.kind === "cycle" || R.kind === "module") && R.o.projectId && states(R.o.projectId) ? R.o.projectId : null);
  /** The columns of a board or list grouped by state: the project's own states in order, else the five state groups. → [{id, label, color, group}] */
  function stateGroups(R, tasks) {
    const sp = statesProject(R); if (sp) { const st = states(sp); return st ? P.sortStates(st).map(s => ({ id: s.id, label: s.name, color: s.color, group: s.group })) : []; }
    const m = new Map(); tasks.forEach(t => { const s = planeStateOf(t); if (s && !m.has(stateKey(s))) m.set(stateKey(s), { id: stateKey(s), label: s.name, color: s.color, group: s.group }); });
    return [...m.values()].sort((a, b) => GK.indexOf(a.group) - GK.indexOf(b.group) || a.label.localeCompare(b.label));
  }
  G["pl:state"] = {
    label: () => T("state", "State"), at: 0, avail: R => R.kind !== "project" || !!states(R.o.id),
    groups: stateGroups,
    of: (t, R) => { const s = planeStateOf(t); return [s ? (statesProject(R) === t.projectId ? s.id : stateKey(s)) : ""]; },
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
    if (g === "cancelled") { if (!t.cancelled) P.cancelKeep(t.id); return true; }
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
  entryLayers(G["pl:cycle"], "afdb:pl:cycle.")("avail"); entryLayers(G["pl:module"], "afdb:pl:module.")("avail");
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
  entryLayers(AF, "afdb:")("defaultGroup");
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
  /** The view's Display menu: layout, grouping and sub-grouping, ordering, shown properties and sub-items. */
  function displayHTML(c) {
    const v = c.view, R = { kind: c.kind, o: c.o }; const grouped = v.kind === "kanban" || v.kind === "list";
    const gk = AF.gkey(R, v); const opts = AF.groupables ? AF.groupables(R) : [];
    const sel = (k, cur, list, none) => `<select class="ctl sm" data-act-change="plv-set" data-k="${k}">${none ? `<option value="">${esc(none)}</option>` : ""}${list.map(([x, l]) => `<option value="${esc(x)}" ${cur === x ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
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
  /** The view's toolbar: layout buttons, Filters and Display menus, the active filter count and Save view. */
  function barHTML(c) {
    const open = ui().pop === "disp:" + c.view.id;
    return `<div class="filters plv-bar" data-plv-bar>${H.barParts.map(f => f(c)).join("")}<span class="pj-popwrap plv-popwrap"><button type="button" class="btn sm" data-act="plv-pop" data-v="disp:${esc(c.view.id)}" aria-expanded="${open}">${ic("sliders") || ic("list")}${esc(T("display", "Display"))}</button>${open ? displayHTML(c) : ""}</span></div>`;
  }
  H.barHTML = barHTML; H.ORDER_BY = ORDER_BY; // js/taskwarrior/urgency.js adds Urgency
  /** Adds the bar to every view root (project, saved filter, cycle and module pages) after each render. */
  AFTER.push(() => {
    document.querySelectorAll("#viewBody .pv[data-pv]").forEach(root => {
      const c = PU().ctxOf(root); if (!c || !c.view) return;
      root.querySelectorAll(":scope > [data-plv-bar], :scope > [data-plv-applied]").forEach(x => x.remove());
      root.insertAdjacentHTML("afterbegin", barHTML(c) + (H.afterBar || []).map(f => f(c)).join(""));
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

  /* ---------------------------------------------------------------- 3. filters: query fields and the Filters menu of every view */
  const myName = () => lc(String(S.settings.myName || "").trim());
  Filter.setContext(() => {
    const names = new Set(); Object.values(S.projects).forEach(p => (Array.isArray(p.states) ? p.states : []).forEach(s => names.add(s.name)));
    const T0 = today();
    return {
      stateOf: t => { const s = planeStateOf(t), g = planeGroupOf(t); return g ? { name: s ? s.name : "", group: g } : null; }, stateNames: [...names],
      cycles: cycles().map(c => ({ id: c.id, name: c.name, status: P.cycleStatus(c, T0) })), modules: modules().map(m => ({ id: m.id, name: m.name })),
      types: H.typeList ? H.typeList() : [], typeOf: t => (H.typeOf ? H.typeOf(t) : null), me: S.settings.myName || "",
    };
  });
  /* A view's Plane filters: v.pf = {state: [group:name keys], stateGroup: [], priority: ["0".."5"], assignees: ["p:name" | "me" | ""], mine,
     tags: [tag | ""], cycle: [id | "@current" | "@upcoming" | "@completed" | ""], module: [id | ""], points: [value | ""],
     created / updated / start / due: {p: today | week | next7 | last7 | overdue | none} or {from, to}} ("" = none). */
  const LISTS = ["state", "stateGroup", "priority", "assignees", "tags", "cycle", "module", "points"];
  const DATES = { created: t => (t.createdAt ? ymd(new Date(t.createdAt)) : null), updated: t => (t.updatedAt ? ymd(new Date(t.updatedAt)) : null), start: t => (t.start ? String(t.start).slice(0, 10) : null), due: t => (t.due ? String(t.due).slice(0, 10) : null) };
  /** Whether a view has any Plane-style filter set (lists, mine, or a date range). */
  const pfActive = v => !!v && !!v.pf && (LISTS.some(k => (v.pf[k] || []).length) || !!v.pf.mine || Object.keys(DATES).some(k => v.pf[k] && (v.pf[k].p || v.pf[k].from || v.pf[k].to)));
  const pfCount = pf => LISTS.filter(k => (pf[k] || []).length).length + (pf.mine ? 1 : 0) + Object.keys(DATES).filter(k => pf[k] && (pf[k].p || pf[k].from || pf[k].to)).length;
  /** A date filter (preset: none, today, week, next7, last7, overdue …, or from / to) as [from, to] ("YYYY-MM-DD" or null), or "none". */
  function dateRange(r) {
    const T0 = today();
    if (r.p === "none") return "none";
    if (r.p === "today") return [T0, T0];
    if (r.p === "week") { const ws = S.settings.weekStart ?? 1; const a = addDays(T0, -((parseYmd(T0).getDay() - ws + 7) % 7)); return [a, addDays(a, 6)]; }
    if (r.p === "next7") return [T0, addDays(T0, 7)];
    if (r.p === "last7") return [addDays(T0, -7), T0];
    if (r.p === "overdue") return [null, addDays(T0, -1)];
    return [r.from || null, r.to || null];
  }
  /** A predicate for items matching the view's filters (states, groups, priorities, people, labels, cycles, modules, mine, date ranges). */
  function pfTest(pf) {
    const me = myName(), T0 = today(); const has = k => (pf[k] || []).length;
    const ranges = Object.keys(DATES).filter(k => pf[k] && (pf[k].p || pf[k].from || pf[k].to)).map(k => [k, dateRange(pf[k])]);
    return t => {
      if (has("state")) { const s = planeStateOf(t); if (!pf.state.includes(s ? stateKey(s) : "")) return false; }
      if (has("stateGroup") && !pf.stateGroup.includes(planeGroupOf(t) || "")) return false;
      if (has("priority") && !pf.priority.includes(String(t.priority || 0))) return false;
      const a = assigneesOf(t).map(n => "p:" + lc(n));
      if (has("assignees") && !pf.assignees.some(x => (x === "" ? !a.length : x === "me" ? !!me && a.includes("p:" + me) : a.includes(x)))) return false;
      if (pf.mine && !(me && a.includes("p:" + me))) return false;
      if (has("tags") && !pf.tags.some(g => (g === "" ? !(t.tags || []).length : (t.tags || []).includes(g)))) return false;
      if (has("cycle")) { const c = cycleById(t.cycleId); const st = c ? "@" + P.cycleStatus(c, T0) : ""; if (!pf.cycle.some(x => (x === "" ? !c : c && (x === c.id || x === st)))) return false; }
      if (has("module")) { const ms = (t.modules || []).filter(id => moduleById(id)); if (!pf.module.some(x => (x === "" ? !ms.length : ms.includes(x)))) return false; }
      if (has("points") && !pf.points.includes(t.points == null || t.points === "" ? "" : String(t.points))) return false;
      for (const [k, r] of ranges) { const d = DATES[k](t); if (r === "none") { if (d) return false; continue; } if (!d || (r[0] && d < r[0]) || (r[1] && d > r[1])) return false; }
      return true;
    };
  }
  PU().VIEW_FILTERS.push((R, v, tasks) => (pfActive(v) ? tasks.filter(pfTest(v.pf)) : tasks));
  AF.viewFiltered = pfActive;
  Object.assign(H, { pfTest, pfActive, dateRange });
  /** The same filters as a query in the filter language (a workspace view saved from a project's filters). */
  function pfToQuery(pf) {
    const q = v => (/^[\w.-]+$/.test(v) ? v : `"${String(v).replace(/"/g, "")}"`); const parts = [];
    const list = (field, vals) => { if (vals.length) parts.push(vals.length === 1 ? `${field} = ${q(vals[0])}` : `${field} in ${vals.map(q).join(", ")}`); };
    const nm = (k, v) => (v === "" ? "none" : k === "state" ? v.slice(v.indexOf(":") + 1) : k === "assignees" ? (v === "me" ? "me" : v.slice(2)) : k === "cycle" ? (v[0] === "@" ? v.slice(1) : (cycleById(v) || {}).name || v) : k === "module" ? (moduleById(v) || {}).name || v : v);
    [["state", "state"], ["stateGroup", "stateGroup"], ["priority", "priority"], ["assignees", "assignees"], ["tags", "labels"], ["cycle", "cycle"], ["module", "module"], ["points", "estimate"]].forEach(([k, f]) => list(f, (pf[k] || []).filter(v => !(k === "priority" && v === "0") && !(k === "tags" && v === "")).map(v => nm(k, v))));
    if (pf.mine) parts.push("assignees = me");
    Object.keys(DATES).forEach(k => { if (!pf[k]) return; const r = dateRange(pf[k]); if (r === "none") return; const f = { created: "created", updated: "updated", start: "startDate", due: "dueDate" }[k]; if (r[0]) parts.push(`${f} >= ${r[0]}`); if (r[1]) parts.push(`${f} <= ${r[1]}`); });
    return parts.join(" && ");
  }
  H.pfToQuery = pfToQuery;

  /** A filter chip toggling value v of filter k (plv-f). */
  const chipBtn = (k, v, lab, on, icon = "") => `<button type="button" class="chip btnchip ${on ? "on" : ""}" data-act="plv-f" data-k="${esc(k)}" data-v="${esc(v)}" aria-pressed="${on}">${icon}${esc(lab)}</button>`;
  /** The date filter presets as [value, label]. */
  const DATE_PRESETS = () => [["", T("d.any", "Any time")], ["today", T("d.today", "Today")], ["week", T("d.week", "This week")], ["next7", T("d.next7", "Next 7 days")], ["last7", T("d.last7", "Last 7 days")], ["overdue", T("d.past", "Before today")], ["none", T("d.none", "No date")], ["custom", T("d.custom", "Custom range")]];
  const V0 = H;
  /** The values each filter offers for the view's items: states, groups, priorities, people, labels, cycles, modules. */
  function filterOptions(c) {
    const R = { kind: c.kind, o: c.o }; const tasks = PU().ownerTasks(c.kind, c.o);
    const est = c.kind === "project" ? c.o.estimate : null;
    const pts = est ? est.values.map(String) : [...new Set(tasks.map(t => t.points).filter(x => x != null && x !== "").map(String))];
    return {
      state: stateGroups({ kind: "filter", o: c.o }, c.kind === "project" ? tasks.concat(all().filter(t => t.projectId === c.o.id)) : tasks).map(g => [g.id, g.label, stateIcon(g.group, g.color)]),
      stateGroup: P.GROUPS.map(g => [g.key, T("sg." + g.key, g.label), stateIcon(g.key, g.color)]),
      priority: prioChoices().filter(([v]) => v > 0).map(([v, l]) => [String(v), l]).concat([["0", T("noPriority", "No priority")]]),
      assignees: [["me", T("me", "Me")]].concat(people(tasks).map(n => ["p:" + lc(n), n, avatar(n)]), [["", T("noAssignee", "No assignee")]]),
      tags: allTags().map(g => [g, "#" + g]).concat([["", T("noLabel", "No label")]]),
      cycle: cycles().length && (c.kind !== "project" || !V0.featureOn || V0.featureOn(c.o.id, "cycles")) ? [["@current", T("c.current", "Current cycle")], ["@upcoming", T("c.upcoming", "Upcoming")], ["@completed", T("c.completed", "Completed")]].concat(scoped(cycles(), R).map(x => [x.id, x.name]), [["", T("noCycle", "No cycle")]]) : [],
      module: modules().length && (c.kind !== "project" || !V0.featureOn || V0.featureOn(c.o.id, "modules")) ? scoped(modules(), R).map(m => [m.id, m.name]).concat([["", T("noModule", "No module")]]) : [],
      points: pts.length ? pts.map(v => [v, P.estLabel(est, v)]).concat([["", T("noEstimate", "No estimate")]]) : [],
    };
  }
  /** Filter section titles by key. */
  const SECTION = () => ({ state: T("state", "State"), stateGroup: T("stateGroup", "State group"), priority: T("priority", "Priority"), assignees: T("assignees", "Assignees"), tags: T("labels", "Labels"), cycle: T("cycle", "Cycle"), module: T("module", "Module"), points: T("estimate", "Estimate") });
  const DATE_LABEL = () => ({ created: T("created", "Created"), updated: T("updated", "Updated"), start: T("startDate", "Start date"), due: T("dueDate", "Due date") });
  /** The view's Filters menu: a chip per value in each section, Mine, and the date ranges. */
  function filtersHTML(c) {
    const v = c.view, pf = v.pf || {}; const opts = filterOptions(c); const L0 = SECTION(); const DL = DATE_LABEL();
    let h = `<div class="pj-pop plv-pop plv-fpop" role="dialog" aria-label="${esc(T("filters", "Filters"))}"><div class="hstack plv-ftop"><b>${esc(T("filters", "Filters"))}</b><span class="sp"></span>${pfActive(v) ? `<button type="button" class="btn sm" data-act="plv-fclear">${esc(T("clearAll", "Clear all"))}</button>` : ""}</div>`;
    h += `<label class="switch"><input type="checkbox" data-act-change="plv-fmine" ${pf.mine ? "checked" : ""}><span>${esc(T("myItems", "My items"))}${S.settings.myName ? ` <span class="muted">(${esc(S.settings.myName)})</span>` : ""}</span></label>`;
    if (pf.mine && !S.settings.myName) h += `<form class="hstack" data-form="plv-me"><input class="ctl sm" name="me" placeholder="${esc(T("yourName", "Your name as a person on tasks"))}" aria-label="${esc(T("yourName", "Your name as a person on tasks"))}"><button class="btn sm">${esc(T("save", "Save"))}</button></form>`;
    LISTS.forEach(k => { const o = opts[k]; if (!o || !o.length) return; h += `<div class="fp-sec" data-plv-sec="${k}"><div class="fp-h">${esc(L0[k])}</div><div class="fp-chips">${o.map(([val, lab, icon]) => chipBtn(k, val, lab, (pf[k] || []).includes(val), icon || "")).join("")}</div></div>`; });
    h += `<div class="fp-sec plv-dates">${Object.keys(DATES).map(k => { const r = pf[k] || {}; const cur = r.p || (r.from || r.to ? "custom" : ""); return `<label class="lbl">${esc(DL[k])}<select class="ctl sm" data-act-change="plv-fdate" data-k="${k}" aria-label="${esc(DL[k])}">${DATE_PRESETS().map(([x, l]) => `<option value="${x}" ${cur === x ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>${cur === "custom" ? `<div class="hstack plv-range"><input type="date" class="ctl sm" data-act-change="plv-fdate-c" data-k="${k}" data-e="from" value="${esc(r.from || "")}" aria-label="${esc(T("from", "From"))}"><input type="date" class="ctl sm" data-act-change="plv-fdate-c" data-k="${k}" data-e="to" value="${esc(r.to || "")}" aria-label="${esc(T("to", "To"))}"></div>` : ""}`; }).join("")}</div>`;
    h += `<div class="hstack plv-fsave"><button type="button" class="btn sm" data-act="plv-fsave" ${pfActive(v) ? "" : "disabled"}>${esc(T("saveView", "Save as view"))}</button><button type="button" class="btn sm" data-act="plv-fsave-ws" ${pfActive(v) ? "" : "disabled"}>${esc(T("saveWsView", "Save as workspace view"))}</button></div></div>`;
    return h;
  }
  /** Applied filters as removable chips under the bar. */
  function appliedHTML(c) {
    const pf = c.view.pf || {}; if (!pfActive(c.view)) return ""; const opts = filterOptions(c); const L0 = SECTION(); const DL = DATE_LABEL();
    const chips = [];
    if (pf.mine) chips.push(`<span class="chip plv-ap">${esc(T("myItems", "My items"))}<button type="button" class="icon-btn sm" data-act="plv-fmine-off" aria-label="${esc(T("remove", "Remove"))}">${ic("x")}</button></span>`);
    LISTS.forEach(k => (pf[k] || []).forEach(val => { const o = (opts[k] || []).find(x => x[0] === val); chips.push(`<span class="chip plv-ap"><span class="muted">${esc(L0[k])}:</span> ${o && o[2] ? o[2] : ""}${esc(o ? o[1] : val)}<button type="button" class="icon-btn sm" data-act="plv-f" data-k="${esc(k)}" data-v="${esc(val)}" aria-label="${esc(T("removeF", "Remove {name}", { name: o ? o[1] : val }))}">${ic("x")}</button></span>`); }));
    Object.keys(DATES).forEach(k => { const r = pf[k]; if (!r || !(r.p || r.from || r.to)) return; const lab = r.p ? (DATE_PRESETS().find(x => x[0] === r.p) || [0, r.p])[1] : `${r.from ? fmtDate(r.from) : "…"} – ${r.to ? fmtDate(r.to) : "…"}`; chips.push(`<span class="chip plv-ap"><span class="muted">${esc(DL[k])}:</span> ${esc(lab)}<button type="button" class="icon-btn sm" data-act="plv-fdate-off" data-k="${k}" aria-label="${esc(T("remove", "Remove"))}">${ic("x")}</button></span>`); });
    return `<div class="plv-applied" data-plv-applied>${chips.join("")}</div>`;
  }
  H.barParts.push(c => {
    const open = ui().pop === "filt:" + c.view.id; const n = pfCount(c.view.pf || {});
    return `<span class="pj-popwrap plv-popwrap"><button type="button" class="btn sm ${n ? "on" : ""}" data-act="plv-pop" data-v="filt:${esc(c.view.id)}" aria-expanded="${open}">${ic("filter")}${esc(T("filters", "Filters"))}${n ? `<span class="badge">${n}</span>` : ""}</button>${open ? filtersHTML(c) : ""}</span>`;
  });
  H.afterBar = [c => appliedHTML(c)];
  /** Change the view's filters with fn and save the view (empty lists and ranges dropped). */
  const setPf = (el, fn) => saveView(el, v => { const pf = Object.assign({}, v.pf); fn(pf); LISTS.forEach(k => { if (pf[k] && !pf[k].length) delete pf[k]; }); Object.keys(DATES).forEach(k => { if (pf[k] && !(pf[k].p || pf[k].from || pf[k].to)) delete pf[k]; }); if (!pf.mine) delete pf.mine; if (Object.keys(pf).length) v.pf = pf; else delete v.pf; });
  Object.assign(ACT, {
    "plv-f": el => setPf(el, pf => { const k = el.dataset.k, val = el.dataset.v; const a = (pf[k] || []).filter(x => x !== val); if (a.length === (pf[k] || []).length) a.push(val); pf[k] = a; }),
    "plv-fmine": el => setPf(el, pf => { pf.mine = el.checked; }),
    "plv-fmine-off": el => setPf(el, pf => { pf.mine = false; }),
    "plv-fdate": el => setPf(el, pf => { const k = el.dataset.k; pf[k] = el.value === "custom" ? { from: (pf[k] || {}).from || today(), to: (pf[k] || {}).to || "" } : el.value ? { p: el.value } : null; if (!pf[k]) delete pf[k]; }),
    "plv-fdate-c": el => setPf(el, pf => { const k = el.dataset.k; pf[k] = Object.assign({}, pf[k], { p: undefined, [el.dataset.e]: el.value || "" }); delete pf[k].p; }),
    "plv-fdate-off": el => setPf(el, pf => { delete pf[el.dataset.k]; }),
    "plv-fclear": el => setPf(el, pf => { Object.keys(pf).forEach(k => delete pf[k]); }),
    "form:plv-me": f => { const n = f.me.value.trim(); if (!n) return; S.settings.myName = n.slice(0, 80); saveSettings(); renderBody(); },
    "plv-fsave": el => {
      const c = ctxEl(el); if (!c || !c.view) return; const v = c.view;
      const nv = PU().makeView(T("filteredView", "{name} (filtered)", { name: v.title || v.kind }), v.kind, v.filter);
      ["groupBy", "subGroupBy", "orderBy", "showEmpty", "showSub", "displayProps", "cols", "cardProps", "sort", "buckets", "doneBucket", "defaultBucket"].forEach(k => { if (v[k] !== undefined) nv[k] = JSON.parse(JSON.stringify(v[k])); });
      nv.pf = JSON.parse(JSON.stringify(v.pf || {})); delete v.pf;
      c.o.views.push(nv); c.o.viewId = nv.id; c.save(); ui().pop = null; toast(T("viewSavedT", "Saved the filters as a view in {name}", { name: c.o.name || "" })); render();
    },
    "plv-fsave-ws": el => {
      const c = ctxEl(el); if (!c || !c.view) return; const pf = c.view.pf || {};
      const qv = s => (/^[\w.-]+$/.test(s) ? s : `"${String(s).replace(/"/g, "")}"`);
      let query = pfToQuery(pf) || "done = false";
      if (c.kind === "project") query = `project = ${qv(c.o.name)} && ` + query;
      else if (c.kind === "cycle" || c.kind === "module") query = `${c.kind} = ${qv(c.o.name)} && ` + query;
      else if (c.kind === "filter" && c.o.query && Filter.dialect(c.o.query) === "vikunja") query = `(${c.o.query}) && ` + query;
      const f = { id: newId(), name: T("wsViewName", "{name} view", { name: c.o.name || "" }), description: "", query, includeNulls: false, favorite: false };
      S.settings.filters = (S.settings.filters || []).concat([f]); saveSettings(); ui().pop = null; toast(T("wsSaved", "Saved as a workspace view")); go("filter-" + f.id);
    },
  });

  /* ---------------------------------------------------------------- 4. spreadsheet: inline editors for the Plane columns, bulk edit */
  const stateChoices = t => { const st = states(t.projectId); return st ? P.sortStates(st).map(s => [s.id, `${s.name} · ${T("sg." + s.group, P.groupInfo(s.group).label)}`]) : [["", T("noStatesShort", "No workflow states")]]; };
  /** The parent choices for an item: open items of its project outside its own subtree, "No parent" first. */
  const parentChoices = t => { const no = new Set(Engine.subtreeIds(t.id, S.tasks)); return [["", T("noParent", "No parent")]].concat(all().filter(x => x.projectId === t.projectId && !no.has(x.id) && !x.deletedAt && isOpen(x)).slice(0, 300).map(x => [x.id, x.title || T("untitled", "Untitled")])); };
  /** Move an item under another (or to the top level, pid empty) and save it. */
  function setParent(t, pid) {
    const cur = Engine.parentOf(t, S.tasks); if ((cur || "") === (pid || "")) return;
    if (cur) unrelateTasks(cur, t.id, "subtask");
    if (pid) relateTasks(pid, t.id, "subtask");
  }
  /** Module names as ids (case-insensitive); an unknown name is toasted and skipped. */
  const moduleIds = names => { const out = []; names.forEach(n => { const m = modules().find(x => lc(x.name) === lc(n)); if (m) out.push(m.id); else toast(T("noSuchModule", "There is no module called {name}.", { name: n })); }); return [...new Set(out)]; };
  Object.assign(BIX["pl:state"], { inline: "choice", choices: stateChoices, value: t => t.state || "", set: (t, v) => { if (v) P.setTaskState(t.id, v); } });
  Object.assign(BIX["pl:assignees"], { inline: "names", options: () => people(all()), set: (t, names) => { names.forEach(n => ensurePerson(n)); setAssignees(t, names); } });
  Object.assign(BIX["pl:points"], { inline: "choice", choices: t => { const est = estOf(t); return [["", T("noEstimate", "No estimate")]].concat(est ? est.values.map(v => [String(v), P.estLabel(est, v)]) : []); }, value: t => (t.points == null ? "" : String(t.points)), set: (t, v) => { const est = estOf(t); const val = v === "" ? null : est ? est.values.find(x => String(x) === v) : null; updateTask(t.id, { points: val == null ? null : val }); } });
  Object.assign(BIX["pl:cycle"], { inline: "choice", choices: t => [["", T("noCycle", "No cycle")]].concat(cycles().filter(c => !c.archivedAt && (!c.projectId || c.projectId === t.projectId)).map(c => [c.id, c.name])), value: t => t.cycleId || "", set: (t, v) => updateTask(t.id, { cycleId: v || null }) });
  Object.assign(BIX["pl:module"], { inline: "names", options: t => modules().filter(m => !m.archivedAt && (!m.projectId || m.projectId === t.projectId)).map(m => m.name), set: (t, names) => updateTask(t.id, { modules: moduleIds(names) }) });
  Object.assign(BIX["pl:parent"], { inline: "choice", choices: parentChoices, value: t => Engine.parentOf(t, S.tasks) || "", set: (t, v) => setParent(t, v || null) });
  AF.EXTRA_COLS.push("pl:state", "pl:assignees", "pl:points", "pl:cycle", "pl:module", "pl:parent", "pl:subs");
  H.setParent = setParent;

  /** Bulk bar additions: every Plane property for the selected items (one change set). */
  const selected = () => [...S.sel].map(id => S.tasks[id]).filter(t => t && !t.deletedAt);
  /** The bulk-edit bar for the selected items: state, priority, assignee, labels, cycle, module, dates and parent. */
  function bulkHTML() {
    const ts = selected(); if (!ts.length) return "";
    const st = new Map(); ts.forEach(t => (states(t.projectId) || []).forEach(s => { if (!st.has(stateKey(s))) st.set(stateKey(s), s); }));
    const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
    const sel = (act, lab, inner) => `<select class="ctl sm" data-act-change="${act}" aria-label="${esc(lab)}"><option value="">${esc(lab)}…</option>${inner}</select>`;
    const est = new Set(); ts.forEach(t => { const e = estOf(t); if (e) e.values.forEach(v => est.add(String(v))); });
    return `<span class="plv-bulk">${sel("plv-b-state", T("state", "State"), [...st.values()].sort((a, b) => GK.indexOf(a.group) - GK.indexOf(b.group)).map(s => opt("s:" + stateKey(s), s.name)).join("") + P.GROUPS.map(g => opt("g:" + g.key, T("sg." + g.key, g.label) + " (" + T("stateGroup", "State group") + ")")).join(""))}
      ${sel("plv-b-prio", T("priority", "Priority"), prioChoices().map(([v, l]) => opt(String(v), v ? l : T("noPriority", "No priority"))).join(""))}
      ${sel("plv-b-asg", T("assignees", "Assignees"), people(all()).map(n => opt("+" + n, T("addName", "Add {name}", { name: n })) + opt("-" + n, T("removeName", "Remove {name}", { name: n }))).join("") + opt("0", T("noAssignee", "No assignee")))}
      ${cycles().length ? sel("plv-b-cycle", T("cycle", "Cycle"), cycles().filter(c => !c.archivedAt).map(c => opt(c.id, c.name)).join("") + opt("0", T("noCycle", "No cycle"))) : ""}
      ${modules().length ? sel("plv-b-module", T("module", "Module"), modules().filter(m => !m.archivedAt).map(m => opt("+" + m.id, T("addName", "Add {name}", { name: m.name })) + opt("-" + m.id, T("removeName", "Remove {name}", { name: m.name }))).join("")) : ""}
      ${est.size ? sel("plv-b-est", T("estimate", "Estimate"), [...est].map(v => opt(v, v)).join("") + opt("0", T("noEstimate", "No estimate"))) : ""}
      ${sel("plv-b-parent", T("parent", "Parent"), opt("0", T("noParent", "No parent")))}
      <button class="btn sm" data-act="plv-b-archive">${ic("archive")}${esc(T("archive", "Archive"))}</button></span>`;
  }
  BULK_EXTRA.push(bulkHTML);
  /** Apply fn to every selected task inside one Store batch; reset the select and report. */
  function bulk(el, fn) {
    const v = el.value; if (!v && el.tagName === "SELECT") return; const ts = selected();
    Store.batch(() => ts.forEach(t => { try { fn(S.tasks[t.id], v); } catch (e) { console.error(e); } }));
    if (el.tagName === "SELECT") el.value = ""; toast(T("bulkDone", "Updated {count, plural, one {# item} other {# items}}", { count: ts.length })); render();
  }
  Object.assign(ACT, {
    "plv-b-state": el => bulk(el, (t, v) => { if (v.startsWith("g:")) return setGroup(t, v.slice(2)); const s = (states(t.projectId) || []).find(x => "s:" + stateKey(x) === v); if (s) P.setTaskState(t.id, s.id); }),
    "plv-b-prio": el => bulk(el, (t, v) => updateTask(t.id, { priority: +v || 0 })),
    "plv-b-asg": el => bulk(el, (t, v) => { if (v === "0") return setAssignees(t, []); const n = v.slice(1); const a = assigneesOf(t).filter(x => lc(x) !== lc(n)); if (v[0] === "+") a.push(n); setAssignees(t, a); }),
    "plv-b-cycle": el => bulk(el, (t, v) => updateTask(t.id, { cycleId: v === "0" ? null : v })),
    "plv-b-module": el => bulk(el, (t, v) => { const id = v.slice(1); const ms = (t.modules || []).filter(x => x !== id); if (v[0] === "+") ms.push(id); updateTask(t.id, { modules: ms }); }),
    "plv-b-est": el => bulk(el, (t, v) => { const e = estOf(t); if (v === "0") return updateTask(t.id, { points: null }); const val = e ? e.values.find(x => String(x) === v) : null; if (val != null) updateTask(t.id, { points: val }); }),
    "plv-b-parent": el => bulk(el, t => setParent(t, null)),
    "plv-b-archive": el => bulk(el, t => { if (t.status !== "archived") updateTask(t.id, { status: "archived", archivedAt: Date.now() }); }),
  });

  addStyle(`
  .plv-bulk{display:contents}
  .afd-grid .afd-selc{width:30px;min-width:30px;max-width:30px;text-align:center;padding-left:4px;padding-right:4px}
  .afd-grid tr.picked td{background:var(--accent-soft)}
  .plv-bar{margin:0 0 8px;gap:6px}
  .plv-popwrap{position:relative}
  .plv-pop{min-width:260px;max-width:min(340px,calc(100vw - 32px));display:flex;flex-direction:column;gap:8px;padding:12px}
  .plv-pop .lbl{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .plv-pop .lbl select{max-width:170px}
  .plv-props{flex-wrap:wrap}
  .plv-fpop{max-height:min(70vh,560px);overflow:auto;min-width:300px}
  .plv-fpop .fp-chips{flex-wrap:wrap}
  .plv-dates{display:grid;grid-template-columns:1fr;gap:6px}
  .plv-range input{flex:1;min-width:0}
  .plv-applied{display:flex;flex-wrap:wrap;gap:6px;margin:-2px 0 8px}
  .plv-ap{display:inline-flex;align-items:center;gap:4px}
  .plv-ap .icon-btn{width:18px;height:18px;min-height:0;padding:0}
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
