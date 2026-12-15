/* Trellis UI shell, part 8 of 9, the shared task filters of Focus, Next and Board (filter state, popover and button;
 * layers filterState, activeFilterCount), grouping and the list toolbar (Sort, Group, Details, Density; pipes tasks:sort,
 * toolbar:html).
 * Loaded by a classic script tag in index.html after js/core/ui-quickadd.js. Tests: test/ui-layout.smoke.js,
 * test/ui-flows.smoke.js. */
"use strict";
/* ---------- shared task filters (Focus, Next and Board): contexts and tags include/exclude, energy, time, project, area ----------
   Mindwtr: filter selections are shared across the task lists (Focus + Next share S.ui.nextFilter); Board keeps its own. */
function contextMatch(t, sel) { return (t.contexts || []).some(c => c === sel || c.startsWith(sel + "/")); }
function filterState(scope) { return Layers.run("filterState", filterStateBase, arguments, this); }
/** The filter state of a scope: search and board get their defaults filled in; others share S.ui.nextFilter (with ctx
 * and tags lists ensured). */
function filterStateBase(scope) {
  if (scope === "search") { S.ui.searchFilter = Object.assign({ ctx: [], ctxMode: "any", noContext: false, tags: [], project: "", area: "", due: "", q: "", status: [], scope: "all", loc: "", incDone: false, incArch: false }, S.ui.searchFilter || {}); return S.ui.searchFilter; } // Mindwtr search Filters panel (js/views/view-options.js)
  if (scope === "board") { S.ui.boardFilter = Object.assign({ ctx: [], ctxMode: "any", noContext: false, tags: [], project: "", area: "", due: "", q: "" }, S.ui.boardFilter || {}); return S.ui.boardFilter; }
  const f = S.ui.nextFilter; if (!f.tags) f.tags = []; if (!f.ctx) f.ctx = []; return f;
}
/** Apply a filter state to tasks: contexts (any / all, excluded, none), tags in / out, energy, time, project, priority,
 * due range, area and words in title, notes or assignee. */
function applyNextFilters(list, f = filterState("next")) {
  const inc = f.ctx.filter(x => x.mode === "in").map(x => x.v), exc = f.ctx.filter(x => x.mode === "out").map(x => x.v);
  const tin = (f.tags || []).filter(x => x.mode === "in").map(x => x.v), tout = (f.tags || []).filter(x => x.mode === "out").map(x => x.v);
  if (f.noContext) list = list.filter(t => !(t.contexts || []).length);
  if (inc.length) list = list.filter(t => f.ctxMode === "all" ? inc.every(c => contextMatch(t, c)) : inc.some(c => contextMatch(t, c)));
  if (exc.length) list = list.filter(t => !exc.some(c => contextMatch(t, c)));
  if (tin.length) list = list.filter(t => tin.every(g => (t.tags || []).includes(g)));
  if (tout.length) list = list.filter(t => !tout.some(g => (t.tags || []).includes(g)));
  if (f.energy) { const order = { low: 1, medium: 2, high: 3 }; list = list.filter(t => !t.energy || order[t.energy] <= order[f.energy]); }
  if (f.time) list = list.filter(t => (f.time === "none" ? !t.estimate : t.estimate && t.estimate <= f.time));
  if (f.project) list = list.filter(t => f.project === "__none" ? !t.projectId : t.projectId === f.project);
  if ((f.prio || []).length) list = list.filter(t => f.prio.includes(t.priority || 0));
  if (f.due) { const T = today(), ws = calWeekStart(), wk = addDays(T, 6 - ((parseYmd(T).getDay() - ws + 7) % 7)); list = list.filter(t => { const d = t.due ? dateOf(t.due) : null; return f.due === "none" ? !d : !!d && (f.due === "overdue" ? d < T : f.due === "today" ? d === T : d >= T && d <= wk); }); }
  if (f.area) list = list.filter(t => f.area === "__none" ? !taskAreaId(t) : taskAreaId(t) === f.area);
  if (f.q) { const w = f.q.toLowerCase().split(/\s+/).filter(Boolean); list = list.filter(t => { const s = (t.title + " " + (t.notes || "") + " " + (t.assignee || "")).toLowerCase(); return w.every(x => s.includes(x)); }); }
  return list;
}
function activeFilterCount(scope) { return Layers.run("activeFilterCount", activeFilterCountBase, arguments, this); }
/** How many filters are set in a scope's filter state (for the filter button's badge). */
function activeFilterCountBase(scope) {
  const f = filterState(scope);
  return f.ctx.length + (f.noContext ? 1 : 0) + (f.tags || []).length + (f.energy ? 1 : 0) + (f.time ? 1 : 0) + (f.project ? 1 : 0) + (f.area ? 1 : 0) + ((f.prio || []).length ? 1 : 0) + (f.due ? 1 : 0) + (scope === "focus" && (S.ui.focusRange || "any") !== "any" ? 1 : 0) + (scope === "search" && typeof searchExtraCount === "function" ? searchExtraCount(f) : 0);
}
/** A key of a scope's filter state (without the words) and open popover, for redrawing the header only when it changed. */
const filterKey = scope => JSON.stringify([Object.assign({}, filterState(scope), { q: undefined }), S.ui.fpop === scope, scope === "focus" ? [S.ui.focusRange, S.ui.focusSaved, (S.settings.focusFilters || []).length] : 0]);
/** The filter popover of a scope: context and tag chips (in / out), any / all, energy, time, project, area, priority
 * and due choices (Focus scopes also its saved filters). */
function filterBodyHTML(scope) {
  const f = filterState(scope); const used = allContexts(); const tags = allTags();
  const tri = (act, x, label, cur) => `<button type="button" class="chip btnchip ${cur ? (cur.mode === "in" ? "on" : "excl") : ""}" data-act="${act}" data-v="${esc(x)}" title="${esc(L("filters.triHint"))}" aria-pressed="${cur ? (cur.mode === "in" ? "true" : "mixed") : "false"}">${esc(label)}</button>`;
  let h = `<div class="fp-sec"><div class="fp-h">${esc(L("filters.contexts"))}</div><div class="fp-chips">${used.map(c => tri("ctx-cycle", c, "@" + c, f.ctx.find(x => x.v === c))).join("")}<button type="button" class="chip btnchip ${f.noContext ? "on" : ""}" data-act="no-ctx">${esc(L("filters.noContext"))}</button>
    ${f.ctx.filter(x => x.mode === "in").length > 1 ? `<span class="seg sm">${["any", "all"].map(m => `<button type="button" class="${f.ctxMode === m ? "on" : ""}" data-act="ctx-mode" data-v="${m}">${m === "any" ? "Any" : "All"}</button>`).join("")}</span>` : ""}</div></div>`;
  if (tags.length) h += `<div class="fp-sec"><div class="fp-h">${esc(L("filters.tags"))}</div><div class="fp-chips">${tags.map(g => tri("tag-cycle", g, "#" + g, (f.tags || []).find(x => x.v === g))).join("")}</div></div>`;
  if (scope !== "board") h += `<div class="fp-sec"><div class="fp-h">${esc(L("filters.energy"))}</div><div class="fp-chips">${["low", "medium", "high"].map(e => `<button type="button" class="chip btnchip ${f.energy === e ? "on" : ""}" data-act="nf" data-k="energy" data-v="${e}">${ic("bolt")}${e}</button>`).join("")}</div></div>
    <div class="fp-sec"><div class="fp-h">${esc(L("filters.time"))}</div><div class="fp-chips">${[15, 30, 60].map(v => `<button type="button" class="chip btnchip ${f.time === v ? "on" : ""}" data-act="nf" data-k="time" data-v="${v}">≤ ${fmtEst(v)}</button>`).join("")}${S.settings.estimates === false ? "" : `<button type="button" class="chip btnchip ${f.time === "none" ? "on" : ""}" data-act="nf" data-k="time" data-v="none">${esc(LX("w13b.noEst", "No estimate"))}</button>`}</div></div>`;
  const projSel = `<label class="lbl">${esc(L("filters.project"))}<select class="ctl sm" data-act-change="f-project"><option value="">${esc(L("filters.any"))}</option><option value="__none" ${f.project === "__none" ? "selected" : ""}>${esc(L("filters.noProject"))}</option>${activeProjects().map(p => `<option value="${esc(p.id)}" ${f.project === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>`;
  const wide = scope === "board" || scope === "search";
  if (!wide) {
    // Mindwtr saved Focus filters cover projects and priority too.
    h += `<div class="fp-sec fp-grid fp-proj">${projSel}</div>`;
    if (S.settings.priorities !== false && typeof prioChoices === "function") h += `<div class="fp-sec"><div class="fp-h">${esc(LX("filters.priority", "Priority"))}</div><div class="fp-chips fp-prio">${prioChoices().filter(([v]) => v > 0).map(([v, l]) => `<button type="button" class="chip btnchip ${(f.prio || []).includes(v) ? "on" : ""}" data-act="f-prio" data-v="${v}" aria-pressed="${(f.prio || []).includes(v)}">${esc(l)}</button>`).join("")}</div></div>`;
  }
  if (wide) h += `<div class="fp-sec"><div class="fp-h">${esc(LX("filters.due", "Due date"))}</div><div class="fp-chips fp-due">${[["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["none", "No due date"]].map(([v, l]) => `<button type="button" class="chip btnchip ${f.due === v ? "on" : ""}" data-act="f-due" data-v="${v}" aria-pressed="${f.due === v}">${esc(LX("filters.due." + v, l))}</button>`).join("")}</div></div>`;
  if (wide) h += `<div class="fp-sec fp-grid"><label class="lbl">${esc(L("filters.project"))}<select class="ctl sm" data-act-change="f-project"><option value="">${esc(L("filters.any"))}</option><option value="__none" ${f.project === "__none" ? "selected" : ""}>${esc(L("filters.noProject"))}</option>${activeProjects().map(p => `<option value="${esc(p.id)}" ${f.project === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    <label class="lbl">${esc(L("filters.area"))}<select class="ctl sm" data-act-change="f-area"><option value="">${esc(L("filters.any"))}</option><option value="__none" ${f.area === "__none" ? "selected" : ""}>${esc(L("filters.noArea"))}</option>${visibleAreas().map(a => `<option value="${esc(a.id)}" ${f.area === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label></div>`;
  return h;
}
/** Filters button + popover. `extra` (Focus) adds saved filters and the date range. */
function filtersPopHTML(scope, extra = {}) {
  const n = activeFilterCount(scope); const open = S.ui.fpop === scope;
  return `<span class="pop-wrap" data-fscope="${scope}"><button type="button" class="btn sm ${n ? "on" : ""}" data-act="fpop" data-v="${scope}" aria-expanded="${open}" aria-haspopup="true">${ic("filter")}${esc(L("filters.button"))}${n ? `<span class="badge">${n}</span>` : ""}</button>
    ${open ? `<div class="pop fpop" role="dialog" aria-label="${esc(L("filters.button"))}"><div class="fp-top"><b>${esc(L("filters.button"))}</b><span class="sp"></span>${n ? `<button type="button" class="btn sm" data-act="f-clear">${esc(L("filters.clear"))}</button>` : ""}<button type="button" class="icon-btn" data-act="fpop" data-v="${scope}" aria-label="${esc(L("common.close"))}">${ic("x")}</button></div>${extra.top || ""}${filterBodyHTML(scope)}${extra.bottom || ""}</div>` : ""}</span>`;
}
/** Group tasks by context, tag, project, area, energy, priority or completion date (Today, Yesterday, Previous 7 days,
 * then by month); tasks with none go last. Returns [{key, label, items}]. */
function groupBy(list, how) {
  const groups = new Map(); const add = (k, label, t) => { if (!groups.has(k)) groups.set(k, { key: k, label, items: [] }); groups.get(k).items.push(t); };
  const T = today();
  list.forEach(t => {
    if (how === "context") { const cs = (t.contexts || []).length ? t.contexts : [null]; cs.forEach(c => add(c || "~", c ? "@" + c : "No context", t)); }
    else if (how === "tag") { const cs = (t.tags || []).length ? t.tags : [null]; cs.forEach(c => add(c || "~", c ? "#" + c : I7("noTag", "No tag"), t)); }
    else if (how === "project") { const p = S.projects[t.projectId]; add(p ? p.id : "~", p ? p.name : I7("noProject", "No project"), t); }
    else if (how === "area") { const a = areaById(taskAreaId(t)); add(a ? a.id : "~", a ? a.name : I7("noArea", "No area"), t); }
    else if (how === "energy") add(t.energy || "~", t.energy ? I7("energyGroup", "{level} energy", { level: t.energy === "low" ? I7("enLow", "Low") : t.energy === "high" ? I7("enHigh", "High") : t.energy === "medium" ? I7("enMed", "Medium") : t.energy }) : I7("noEnergy", "No energy set"), t);
    else if (how === "priority") add(String(9 - (t.priority || 0)), t.priority ? prioLabel(t.priority) : I7("noPrio", "No priority"), t);
    else if (how === "completed") {
      if (!t.completedAt) { add("~", I7("notCompleted", "Not completed"), t); return; }
      const d = ymd(new Date(t.completedAt)); const ago = diffDays(d, T);
      if (ago <= 0) add("0", "Today", t); else if (ago === 1) add("1", I7("yesterday", "Yesterday"), t); else if (ago <= 7) add("2", I7("prev7", "Previous 7 days"), t);
      else { const M = { month: "long", year: "numeric" }, c = fmtDateCal(d, M); let f = d; if (c) while (fmtDateCal(addDays(f, -1), M) === c) f = addDays(f, -1); const dt = parseYmd(f); add("3" + (9999 - dt.getFullYear()) + String(99 - dt.getMonth()).padStart(2, "0") + (c ? String(99 - dt.getDate()).padStart(2, "0") : ""), c || dt.toLocaleDateString(undefined, M), t); } // Calendar system: that calendar's months
    }
    else add("all", "", t);
  });
  return [...groups.entries()].sort((a, b) => (a[0] === "~") - (b[0] === "~") || a[0].localeCompare(b[0])).map(([, g]) => g);
}
/** A Group by select (none, context, project, area, energy, priority) bound to ACT act. */
function groupSelect(cur, act) { return `<label class="lbl">${esc(I7("groupBy", "Group by"))} <select class="ctl sm" data-act-change="${act}">${["none", "context", "project", "area", "energy", "priority"].map(g => `<option value="${g}" ${cur === g ? "selected" : ""}>${g === "none" ? "Nothing" : g[0].toUpperCase() + g.slice(1)}</option>`).join("")}</select></label>`; }

/* ---------- shared list toolbar: Sort · Group · Details · Density (Mindwtr list control row) ----------
   Sort and group are remembered per view on this device; "default" keeps each view's own order and grouping. */
const SORTS = [["default", "sort.default"], ["due", "sort.due"], ["start", "sort.start"], ["review", "sort.review"], ["priority", "sort.priority"], ["estimate", "sort.estimate"], ["title", "sort.title"], ["created", "sort.created"], ["completed", "sort.completed"]];
const GROUPS = [["default", "group.default"], ["none", "group.none"], ["context", "group.context"], ["area", "group.area"], ["project", "group.project"], ["tag", "group.tag"], ["energy", "group.energy"], ["priority", "group.priority"], ["completed", "group.completed"]];
const SORT_EXTRA = {}; // key → {label: () => string, cmp(a, b)}: extra sort choices (js/taskwarrior/urgency.js urgency, js/taskwarrior/properties.js global properties)
const viewSort = v => lpGet("sort:" + v, /^(due|priority|urgency)$/.test(S.settings.listOrder) ? S.settings.listOrder : "default");
const viewGroup = v => lpGet("group:" + v, "default");
/** Sort tasks by due, start, review, priority, estimate, title, created, completed or a registered SORT_EXTRA (ties:
 * byDefault), then through the tasks:sort pipe; unknown sorts keep the order. */
function sortTasks(list, how) {
  const nl = (a, b) => (a || "9999").localeCompare(b || "9999");
  const cmp = {
    due: (a, b) => nl(a.due, b.due), start: (a, b) => nl(a.start, b.start), review: (a, b) => nl(a.reviewAt, b.reviewAt),
    priority: (a, b) => (b.priority || 0) - (a.priority || 0), estimate: (a, b) => (a.estimate || 1e9) - (b.estimate || 1e9),
    title: (a, b) => String(a.title || "").localeCompare(String(b.title || "")), created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0), completed: (a, b) => (b.completedAt || 0) - (a.completedAt || 0),
  }[how] || (SORT_EXTRA[how] && SORT_EXTRA[how].cmp);
  return Pipes.run("tasks:sort", cmp ? list.slice().sort((a, b) => cmp(a, b) || byDefault(a, b)) : list, list, how);
}
/** Sort a view's list by its toolbar choice (or `native` order for "default"). */
const sortedFor = (view, list, native) => { const s = viewSort(view); return s === "default" ? (native ? list.slice().sort(native) : list) : sortTasks(list, s); };
/** Render a list honouring the view's group choice; returns null when the view should use its own default layout. */
function toolbarList(view, list, o = {}) {
  const g = viewGroup(view); if (g === "default") return null;
  const items = sortedFor(view, list, o.native);
  if (!items.length) return o.empty || "";
  if (g === "none") return listHTML(items, o.rowOpts);
  return groupBy(items, g).map(x => groupHTML(esc(x.label), x.items, { key: `tg-${view}-${g}-${x.key}`, rowOpts: o.rowOpts })).join("");
}
const toolbarKey = v => [viewSort(v), viewGroup(v), detailsOn(v), S.settings.density, S.ui.ltbOpen === v, lpGet("hideDoneSub", false)].join("|");
/** A list's View popover (through the toolbar:html pipe): sort, group, details and density, marked when it differs from
 * the defaults. */
function listToolbarHTML(view) {
  const s = viewSort(view), g = viewGroup(view), d = detailsOn(view), dn = S.settings.density || "comfortable";
  const dens = typeof DENSITIES !== "undefined" ? DENSITIES : ["comfortable", "compact", "condensed", "spacious"];
  const open = S.ui.ltbOpen === view;
  const changed = (s !== "default") + (g !== "default") + !d;
  return Pipes.run("toolbar:html", `<span class="pop-wrap ltb ${open ? "open" : ""}" data-ltb="${esc(view)}"><button type="button" class="btn sm ltb-more ${changed ? "on" : ""}" data-act="ltb-more" data-v="${esc(view)}" aria-expanded="${open}" aria-label="${esc(L("ltb.view"))}">${ic("sliders")}${esc(L("ltb.view"))}${changed ? `<span class="badge">${changed}</span>` : ""}</button>
    <span class="ltb-body" role="group" aria-label="${esc(L("ltb.view"))}">
      <label class="ltb-ctl">${ic("sort")}<span class="ltb-l">${esc(L("ltb.sort"))}</span><select class="ctl sm" data-act-change="ltb-sort" data-v="${esc(view)}" aria-label="${esc(L("ltb.sort"))}">${SORTS.map(([v, k]) => `<option value="${v}" ${s === v ? "selected" : ""}>${esc(L(k))}</option>`).join("")}${Object.keys(SORT_EXTRA).map(v => `<option value="${esc(v)}" ${s === v ? "selected" : ""}>${esc(SORT_EXTRA[v].label())}</option>`).join("")}</select></label>
      <label class="ltb-ctl">${ic("list")}<span class="ltb-l">${esc(L("ltb.group"))}</span><select class="ctl sm" data-act-change="ltb-group" data-v="${esc(view)}" aria-label="${esc(L("ltb.group"))}">${GROUPS.map(([v, k]) => `<option value="${v}" ${g === v ? "selected" : ""}>${esc(L(k))}</option>`).join("")}</select></label>
      <button type="button" class="btn sm ${d ? "on" : ""}" data-act="ltb-details" data-v="${esc(view)}" aria-pressed="${d}">${ic("rows")}${esc(L("ltb.details"))}</button>${typeof subToolbarHTML === "function" ? subToolbarHTML(view) : ""}
      <label class="ltb-ctl"><span class="ltb-l">${esc(L("ltb.density"))}</span><select class="ctl sm" data-act-change="ltb-density" aria-label="${esc(L("ltb.density"))}">${dens.map(x => `<option value="${x}" ${dn === x ? "selected" : ""}>${esc(L("density." + x))}</option>`).join("")}</select></label>
    </span></span>`, view);
}
