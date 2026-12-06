/* Trellis project & saved-filter pages: header, views (list / kanban / table / gantt), project, area and
   filter modals, sidebar project drag & drop. Clean-room implementation of the behaviour described in the
   Vikunja and Mindwtr user documentation (projects, views, saved filters, sections, flow modes).
   Loads at start-up (an index.html script), main global ProjectUI.
   ACT handlers: pjl-status, pjl-tag, pjl-focus, tl-zoom, tl-today, pj-pop, pj-back, pj-twist, pj-view,
     pj-complete-ask, pj-complete, pj-cancel, pj-reactivate, pj-archive, pj-unarchive, pj-dup, pj-focus, pj-fav,
     pj-del-ask, pj-cols, pjl-menu, pj-flow, pj-sort, pj-sec-rename, form:pj-sec-name, pj-sec-flow, pj-sec-move,
     pj-sec-del-ask, pj-sec-del, pj-sec-add, form:pj-sec-add, pj-tag-filter, form:pj-add-sec, pj-b-rename,
     form:pj-b-name, form:pj-b-limit, pj-b-done, pj-b-default, pj-b-collapse, pj-b-move, pj-b-del-ask, pj-b-del,
     form:pj-add-card, pj-kb-src, form:pj-add-col, pj-tsort, pj-tsort-clear, pj-tcol, form:pj-add-row, pj-grange, pj-gundated,
     form:pj-add-gantt, pj-f-fav, pj-f-home, pj-f-del, pj-views, pj-v-title, pj-v-filter, pj-v-move, pj-v-del,
     pj-v-dup, form:pj-add-view, new-project, edit-project, pj-area-sel, form:pj-project, new-area, edit-area,
     form:pj-area, pj-area-del, new-filter, edit-filter, pj-f-del-m, form:pj-filter. Registers: ROUTES ×3, AFTER ×3,
     NAV_EXTRA, Layer points: body:project, body:savedfilter, act:pj-complete, act:form:pj-project, act:new-project,
     act:edit-project, act:new-area, act:edit-area, act:form:pj-area, act:pj-area-del. Settings written: areas,
     filters, homeRoute. Stored: layout pjColumns. Strings: nav.*, plx.*, projects.*, timeline.*, w12u.*, w13b.*,
     xo.*. Routes: string, projects, timeline, filter-, project-<id>, filter-<id>.
   Tests: appflowy-db.smoke.js, bugs.smoke.js, docs-publish.smoke.js, globals.smoke.js, office-export.smoke.js,
     perf-app.js, plane-a.smoke.js, r2-bugs.smoke.js, r2-plane.smoke.js, sp-vik.smoke.js, taskwarrior-b.smoke.js,
     ui-interact.smoke.js, ui-project.smoke.js, wave10-ui.smoke.js, wave12-ui.smoke.js, wave9-ui.smoke.js. */
"use strict";
(() => {
  const DW = 30, RH = 34;           // gantt: px per day, px per row
  const FOCUS_MAX = 5;              // priority (starred) projects across all projects
  /** The project flow choices (parallel, sequential across sections, sequential within sections, per section) with their labels. */
  const FLOWS_ = () => [["parallel", I7("flowParallel", "Parallel")], ["seq-all", I7("flowSeqAll", "Sequential across sections")], ["seq-section", I7("flowSeqSec", "Sequential within sections")], ["per-section", I7("flowPerSec", "Per section")]];
  const SORTS = [["manual", "Manual"], ["title", "Title"], ["due", "Due date"], ["start", "Start date"], ["end", "End date"], ["priority", "Priority"], ["percent", "% done"], ["createdAt", "Created"], ["updatedAt", "Updated"]];
  const KINDS = [["list", "List"], ["kanban", "Kanban"], ["table", "Table"], ["gantt", "Gantt"]];
  const DEFAULT_COLS = ["done", "title", "priority", "tags", "due", "start", "end", "percent"];
  const msDay = ms => (ms ? ymd(new Date(ms)) : null);
  const TCOLS = {
    done: { label: "Done", val: t => (isDoneStatus(t) ? 1 : 0), html: t => `<button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="${isDoneStatus(t) ? "Mark not done" : "Complete"}">${ic("check")}</button>` },
    num: { label: "#", val: t => t.num || null, html: t => { const p = S.projects[t.projectId]; return t.num ? `<span class="mono">${esc(p && p.identifier ? `${p.identifier}-${t.num}` : `#${t.num}`)}</span>` : ""; } },
    title: { label: "Title", val: t => (t.title || "").toLowerCase(), html: t => `<span class="tb-title">${t.color ? `<span class="tdot" style="--tc:${esc(t.color)}"></span>` : ""}${esc(t.title) || "<em>Untitled</em>"}</span>` },
    status: { label: "Status", val: t => t.status, html: t => esc(t.cancelled ? "Cancelled" : STATUS[t.status] || t.status) },
    priority: { label: "Priority", val: t => t.priority || null, html: t => (t.priority ? `<span class="prio ${prioClass(t.priority)}">${esc(prioLabel(t.priority))}</span>` : "") },
    tags: { label: "Tags", val: t => (t.tags || []).join(",") || null, html: t => (t.tags || []).map(l => `<span class="m-label" style="color:${esc(tagInk(l))}">#${esc(l)}</span>`).join(" ") },
    contexts: { label: "Contexts", val: t => (t.contexts || []).join(",") || null, html: t => (t.contexts || []).map(c => `@${esc(c)}`).join(" ") },
    assignee: { label: "Assignee", val: t => (t.assignee || "").toLowerCase() || null, html: t => esc(t.assignee || "") },
    due: { label: "Due", val: t => t.due, html: t => `<span class="${isOpen(t) && t.due && dateOf(t.due) < today() ? "m-over" : ""}">${esc(fmtWhen(t.due))}</span>` },
    start: { label: "Start", val: t => t.start, html: t => esc(fmtWhen(t.start)) },
    end: { label: "End", val: t => t.end, html: t => esc(fmtWhen(t.end)) },
    percent: { label: "% done", val: t => (isDoneStatus(t) ? 100 : t.percent || 0), html: t => { const v = isDoneStatus(t) ? 100 : t.percent || 0; return v ? `<span class="tb-pc"><i style="width:${v}%"></i></span>${v}%` : ""; } },
    estimate: { label: "Estimate", val: t => t.estimate || null, html: t => esc(fmtEst(t.estimate)) },
    doneAt: { label: "Done at", val: t => t.completedAt || null, html: t => esc(fmtDate(msDay(t.completedAt))) },
    created: { label: "Created", val: t => t.createdAt || null, html: t => esc(fmtDate(msDay(t.createdAt))) },
    updated: { label: "Updated", val: t => t.updatedAt || null, html: t => esc(fmtDate(msDay(t.updatedAt))) },
  };
  const LIST_VAL = { title: TCOLS.title.val, due: t => t.due, start: t => t.start, end: t => t.end, priority: t => t.priority || null, percent: TCOLS.percent.val, createdAt: t => t.createdAt || null, updatedAt: t => t.updatedAt || null };

  /* ---------- small helpers ---------- */
  const PT = (k, fb, v) => { let r = null; try { if (typeof t === "function") r = t(k, v); else if (typeof I18n !== "undefined") r = I18n.t(k, v); } catch (e) {} return r && r !== k ? r : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
  const projTags = p => (Array.isArray(p.tags) ? p.tags : []);
  /** done/total over a project's actionable tasks (reference items excluded). */
  function projProgress(p) {
    const work = all().filter(t => t.projectId === p.id && t.status !== "reference" && !(t.cancelled));
    const done = work.filter(t => isDoneStatus(t)).length;
    return { done, total: work.length, open: work.length - done, pct: work.length ? Math.round((done / work.length) * 100) : 0 };
  }
  /** A project progress bar for pr = {done, total, pct} (role progressbar with its "{done} of {total} done" label). */
  const progressBar = (pr, cls = "") => `<span class="pj-prog ${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="${pr.total}" aria-valuenow="${pr.done}" aria-label="${esc(PT("projects.progress", "{done} of {total} done", pr))}"><i style="width:${pr.pct}%"></i></span>`;
  const ui = () => (S.ui.pj = S.ui.pj || { pop: null, confirm: null, rename: null, focus: null, route: null });
  const blank = v => v == null || v === "";
  /** A comparator from [[getter, dir]] pairs: the first getter that differs decides (numbers by value, else localeCompare); empty values always sort last. */
  function cmpBy(getters) { // getters: [[fn, dir]] — empty values always sort last
    return (a, b) => {
      for (const [fn, dir] of getters) {
        const x = fn(a), y = fn(b);
        if (blank(x) || blank(y)) { if (blank(x) !== blank(y)) return blank(x) ? 1 : -1; continue; }
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
        if (c) return dir === "desc" ? -c : c;
      }
      return (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id));
    };
  }
  const manualCmp = vid => (a, b) => (a.order ?? (a.pos || {})[vid] ?? 1e9) - (b.order ?? (b.pos || {})[vid] ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0);
  const posCmp = vid => (a, b) => ((a.pos || {})[vid] ?? 1e9) - ((b.pos || {})[vid] ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0);
  const nl2br = s => esc(s).replace(/\r?\n/g, "<br>");
  function focusLater(sel) { ui().focus = sel; const ae = document.activeElement; if (ae && ae.blur) ae.blur(); scheduleRender(); }

  /* ---------- filters ---------- */
  function fOpts(includeNulls) {
    const projects = {}; Object.values(S.projects).forEach(p => { projects[p.id] = { name: p.name, parentId: p.parentId, inbox: p.inbox }; });
    const areas = {}; visibleAreas().forEach(a => { areas[a.id] = { name: a.name }; });
    return { now: new Date(), projects, areas, includeNulls: !!includeNulls, weekStart: S.settings.weekStart || 1, mode: filterMode() };
  }
  /** Compile a view / filter query into {test, errors} with Filter.compile (the owner's includeNulls); an empty query matches everything; without Filter only "done = true / false" is understood. */
  function fCompile(q, includeNulls) {
    q = String(q || "").trim();
    if (!q) return { test: () => true, errors: [] };
    if (typeof Filter === "undefined" || !Filter.compile) {
      const m = q.match(/^done\s*=\s*(true|false)$/i);
      return { test: m ? t => isDoneStatus(t) === (m[1].toLowerCase() === "true") : () => true, errors: [] };
    }
    try { const r = Filter.compile(q, fOpts(includeNulls)); const errors = r.errors || []; return { test: errors.length ? () => false : r.test, errors }; }
    catch (e) { return { test: () => false, errors: [String((e && e.message) || e)] }; }
  }
  /** The error messages of a filter query (whatever shape Filter.validate returns, normalised to a list of strings); [] when it is valid or empty. */
  function fValidate(q) {
    q = String(q || "").trim(); if (!q) return [];
    const norm = r => {
      if (r == null || r === true) return []; if (r === false) return ["This filter isn't valid."]; if (typeof r === "string") return [r];
      const list = Array.isArray(r) ? r : r.ok === true || r.valid === true ? [] : r.errors || (r.error ? [r.error] : []);
      return list.map(x => (typeof x === "string" ? x : (x && x.message) || String(x)));
    };
    if (typeof Filter !== "undefined" && typeof Filter.validate === "function") { try { return norm(Filter.validate(q, fOpts(false))); } catch (e) { return [String(e.message || e)]; } }
    return fCompile(q).errors.map(String);
  }

  /* ---------- owners (project | saved filter) ---------- */
  const filterById = id => (S.settings.filters || []).find(f => f.id === id);
  /** Give owner o (project or saved filter) a view list and a valid active view, calling persist when it had to add or fix them. → o */
  function ensureViews(o, persist) {
    let changed = false;
    if (!Array.isArray(o.views) || !o.views.length) { o.views = defaultViews(); o.viewId = o.views[0].id; changed = true; }
    if (!o.views.some(v => v.id === o.viewId)) { o.viewId = o.views[0].id; changed = true; }
    if (changed) persist();
    return o;
  }
  /** The owner of a route: {kind: "project" | "filter" | a registered OWNERS kind, o} with its views ensured; null for other routes and deleted projects. */
  function routeOwner(route = S.route) {
    if (!route) return null;
    if (route.startsWith("project-")) { const p = S.projects[route.slice(8)]; return p && !p.deletedAt ? { kind: "project", o: ensureViews(p, () => saveProject(p)) } : null; }
    if (route.startsWith("filter-")) { const f = filterById(route.slice(7)); return f ? { kind: "filter", o: ensureViews(f, saveSettings) } : null; }
    return null;
  }
  const activeView = o => (o.views || []).find(v => v.id === o.viewId) || (o.views || [])[0];
  /* More view owners (js/plane/views.js: cycle and module pages): OWNERS[kind] = {get(id), save(o), tasks(o)}; they behave like saved filters (no sections). */
  const OWNERS = {};
  const saveOwner = (kind, o) => (kind === "project" ? saveProject(o) : OWNERS[kind] ? OWNERS[kind].save(o) : saveSettings());
  const realOwner = (kind, id) => (kind === "project" ? S.projects[id] : OWNERS[kind] ? OWNERS[kind].get(id) : filterById(id));
  /** The view context of an element: the owner and view of its [data-pv] root (else the route's owner and active view), with ro (archived project) and save(). null when there is none. */
  function ctxOf(el) {
    const root = el && el.closest && el.closest("[data-pv]");
    let kind, o, view;
    if (root) { kind = root.dataset.ok; o = realOwner(kind, root.dataset.oid); if (o) view = (o.views || []).find(v => v.id === root.dataset.vid); }
    if (!o) { const r = routeOwner(); if (!r) return null; kind = r.kind; o = r.o; }
    view = view || activeView(o);
    return { kind, o, view, ro: kind === "project" && o.status === "archived", save: () => saveOwner(kind, o) };
  }
  /** The tasks an owner shows: a project's tasks, a registered owner kind's tasks, or a saved filter's matches. */
  const ownerTasks = (kind, o) => (kind === "project" ? all().filter(t => t.projectId === o.id) : OWNERS[kind] ? OWNERS[kind].tasks(o) : all().filter(fCompile(o.query, o.includeNulls).test));

  /* ---------- routes ---------- */
  ROUTES.push(route => {
    const r = routeOwner(route); if (!r) return null;
    const v = activeView(r.o) || {};
    const wide = ["kanban", "table", "gantt"].concat(window.PROJECT_WIDE_KINDS || []).includes(v.kind);
    if (r.kind === "project") {
      const p = r.o, ro = p.status === "archived";
      return { kind: "project", pid: p.id, title: p.name, customHead: true, wide, noQuickAdd: ro, headKey: `${v.id}:${ro ? "ro" : "rw"}`, placeholder: `Add a task to ${p.name}`, get defaults() { return { projectId: p.id, status: "next" }; } };
    }
    const f = r.o;
    return { kind: "savedfilter", fid: f.id, title: f.name, customHead: true, wide, noQuickAdd: true, headKey: v.id };
  });
  BODY.project = m => {
    const p = S.projects[m.pid]; if (!p) return "";
    const v = activeView(p);
    let h = p.status === "archived" ? `<div class="banner pj-banner">${ic("archive")}<span>${p.completedAt ? "This project is completed" : p.cancelled ? "This project is cancelled" : "This project is archived"} and read-only.</span>${p.completedAt || p.cancelled ? `<button class="btn sm" data-act="pj-reactivate">Reactivate</button>` : `<button class="btn sm" data-act="pj-unarchive">Unarchive</button>`}</div>` : "";
    HEAD_EXTRAS.forEach(f => { try { h += f(p) || ""; } catch (e) { console.error(e); } }); // e.g. js/plane/required-and-updates.js: the project's latest status update
    return h + projectViewHTML(Object.assign({ kind: "project" }, p), v, ownerTasks("project", p));
  };
  bodyLayers("project");
  const HEAD_EXTRAS = [];
  BODY.savedfilter = m => {
    const f = filterById(m.fid); if (!f) return "";
    const errs = fValidate(f.query);
    const banner = errs.length ? `<div class="banner">This filter has a problem: ${esc(errs[0])}</div>` : "";
    const view = activeView(f), key = "filter-" + f.id, tasks = ownerTasks("filter", f);
    // Shared list toolbar (Sort · Group · Details · Density): a Sort or Group choice there replaces the list view's own order.
    if ((!view || view.kind === "list") && (viewSort(key) !== "default" || viewGroup(key) !== "default")) {
      const shown = view && view.filter ? tasks.filter(fCompile(view.filter, f.includeNulls).test) : tasks;
      const none = emptyHTML("filter", "Nothing matches", "No tasks match this filter right now.");
      return banner + `<div class="pv pv-list">${toolbarList(key, shown, { native: byDefault, rowOpts: { showStatus: true }, empty: none }) ?? (shown.length ? listHTML(sortedFor(key, shown, byDefault), { showStatus: true }) : none)}</div>`;
    }
    return banner + projectViewHTML(Object.assign({ kind: "filter" }, f), view, tasks);
  };
  bodyLayers("savedfilter");

  /* ---------- projects index (Mindwtr projects list: areas → projects, progress, next action, tag filter) ---------- */
  const PJL_STATUSES = [["active", "projects.st.active", "Active"], ["waiting", "projects.st.waiting", "Waiting"], ["someday", "projects.st.someday", "Someday"], ["archived", "projects.st.archived", "Archived"]];
  const pjl = () => (S.ui.pjl = S.ui.pjl || { status: "active", q: "", tag: "" });
  const pjlStatus = p => (p.status === "archived" ? "archived" : ["waiting", "someday"].includes(p.status) ? p.status : "active");
  const pjlOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name);
  /** Project p's next action: its first available Next task in manual order (not held back by its sequence); null for none. */
  function projNextAction(p) {
    const later = Engine.laterInSequence(p, all());
    return all().filter(t => t.projectId === p.id && t.status === "next" && isOpen(t) && !later.has(t.id)).sort(manualCmp(p.viewId))[0] || null;
  }
  /** A row of the Projects page: colour, name, status, area, progress, next action, due and review dates, and the row menu; draggable for manual order. */
  function pjlRowHTML(p, canDrag) {
    const pr = projProgress(p), st = pjlStatus(p), na = st === "active" || st === "waiting" ? projNextAction(p) : null, T = today();
    const stLabel = p.status === "archived" ? (p.cancelled ? PT("projects.st.cancelled", "Cancelled") : p.completedAt ? PT("projects.st.completed", "Completed") : PT("projects.st.archived", "Archived")) : PT("projects.st." + st, st[0].toUpperCase() + st.slice(1));
    const meta = [];
    meta.push(na ? `<span class="pjl-next" title="${esc(PT("projects.nextAction", "Next action"))}">${ic("next")}${esc(na.title)}</span>` : st === "active" && !Engine.projectHasNextAction(p, all()) /* a single-action list is never stalled */ ? `<span class="m-over">${ic("next")}${esc(PT("projects.noNext", "No next action"))}</span>` : "");
    if (st !== "active") meta.push(`<span class="chip pj-st st-${esc(p.status === "archived" ? (p.cancelled ? "cancelled" : p.completedAt ? "completed" : "archived") : st)}">${esc(stLabel)}</span>`);
    if (p.reviewAt) meta.push(`<span class="${dateOf(p.reviewAt) <= T ? "m-today" : ""}">${ic("review")}${esc(PT("projects.review", "Review {when}", { when: fmtDate(p.reviewAt) }))}</span>`);
    if (p.due) meta.push(`<span class="${dateOf(p.due) < T && st !== "archived" ? "m-over" : ""}">${ic("today")}${esc(fmtDate(p.due))}</span>`);
    projTags(p).forEach(l => meta.push(`<span class="m-label" style="color:${esc(tagInk(l))}">#${esc(l)}</span>`));
    const q = [p.name, ...projTags(p).map(x => "#" + x), (na && na.title) || ""].join(" ").toLowerCase();
    return `<div class="row pjl-row" data-act="nav" data-route="project-${esc(p.id)}" data-pjl="${esc(p.id)}" data-q="${esc(q)}" ${canDrag ? `draggable="true" data-pjl-drag="${esc(p.id)}"` : ""}>
      ${canDrag ? `<span class="pjl-grip" aria-hidden="true" title="${esc(PT("projects.drag", "Drag to reorder"))}">⋮⋮</span>` : ""}<span class="dot pjl-dot" style="background:${esc(p.color || areaColor(p.areaId) || "var(--muted)")}"></span>
      <div class="row-main"><div class="row-title">${esc(p.name)}</div><div class="row-meta">${meta.filter(Boolean).join("")}</div></div>
      <span class="pjl-progwrap">${progressBar(pr)}<span class="mono pjl-count">${pr.done}/${pr.total}</span></span><button class="icon-btn sm" data-act="pjl-menu" data-v="${esc(p.id)}" aria-label="${esc(I7("moreProjActs", "More project actions"))}">${ic("dots")}</button>
      ${st !== "archived" ? `<button class="tog focus ${p.focused ? "on" : ""}" data-act="pjl-focus" data-v="${esc(p.id)}" aria-pressed="${!!p.focused}" aria-label="${esc(p.focused ? PT("projects.unstar", "Unstar priority project") : PT("projects.star", "Star as priority project"))}" title="${esc(PT("projects.priority", "Priority project"))}">${ic("focus")}</button>` : ""}</div>`;
  }
  ROUTES.push(route => route === "projects" ? { kind: "projects", title: PT("projects.title", "Projects"), sub: PT("projects.sub", "Every project by area, with its progress and next action."), noQuickAdd: true,
    get actions() { return `<button class="btn" data-act="new-area">${ic("area")}${esc(PT("projects.newArea", "New area"))}</button><button class="btn primary" data-act="new-project">${ic("plus")}${esc(PT("projects.newProject", "New project"))}</button>`; } } : null);
  BODY.projects = () => {
    const f = pjl(); const live = Object.values(S.projects).filter(p => !p.deletedAt && !(p.inbox && p.status === "archived")); // a status-mode Inbox project stays hidden
    const counts = {}; PJL_STATUSES.forEach(([k]) => { counts[k] = live.filter(p => pjlStatus(p) === k).length; });
    const tags = [...new Set(live.flatMap(projTags))].sort();
    if (f.tag && !tags.includes(f.tag)) f.tag = "";
    const shown = live.filter(p => pjlStatus(p) === f.status && (!f.tag || projTags(p).includes(f.tag)));
    let h = `<div class="filters pjl-bar"><span class="seg sm" role="group" aria-label="${esc(PT("projects.filterStatus", "Project status"))}">${PJL_STATUSES.map(([k, key, fb]) => `<button class="${f.status === k ? "on" : ""}" data-act="pjl-status" data-v="${k}" aria-pressed="${f.status === k}">${esc(PT(key, fb))} <span class="n">${counts[k]}</span></button>`).join("")}</span>
      <input class="ctl sm pjl-search" id="pjlSearch" type="search" placeholder="${esc(PT("projects.search", "Search projects"))}" value="${esc(f.q)}" aria-label="${esc(PT("projects.search", "Search projects"))}"></div>`;
    if (tags.length) h += `<div class="filters pjl-tags"><span class="lbl">${esc(PT("projects.tags", "Tags"))}</span><button class="chip btnchip ${!f.tag ? "on" : ""}" data-act="pjl-tag" data-v="">${esc(PT("projects.allTags", "All"))}</button>${tags.map(l => `<button class="chip btnchip ${f.tag === l ? "on" : ""}" data-act="pjl-tag" data-v="${esc(l)}" style="color:${esc(tagInk(l))}">#${esc(l)}</button>`).join("")}</div>`;
    const areas = visibleAreas();
    const groups = areas.map(a => ({ id: a.id, name: a.name, color: a.color, items: shown.filter(p => p.areaId === a.id) }));
    groups.push({ id: "", name: PT("projects.noArea", "No area"), color: null, items: shown.filter(p => !p.areaId || !areaById(p.areaId)) });
    const canDrag = f.status !== "archived";
    h += `<div class="pjl" data-pjl-root>`;
    groups.filter(g => g.items.length).forEach(g => {
      const key = "pjl-a-" + (g.id || "none"), collapsed = S.ui.expanded[key] === false;
      h += `<div class="group pjl-group" data-pjl-group="${esc(g.id)}"><div class="group-h"><button class="twisty ${collapsed ? "" : "open"}" data-act="pj-twist" data-v="${esc(key)}" aria-label="${esc(PT("projects.toggleArea", "Show or hide this area"))}">${ic("arrowr")}</button>${g.id ? `<span class="dot" style="background:${esc(g.color || "var(--muted)")};margin:0"></span>` : ""}<span>${esc(g.name)}</span><span class="n">${g.items.length}</span>${g.id ? `<button class="icon-btn sm" data-act="new-project" data-area="${esc(g.id)}" aria-label="${esc(PT("projects.addInArea", "New project in {area}", { area: g.name }))}" title="${esc(PT("projects.addInArea", "New project in {area}", { area: g.name }))}">${ic("plus")}</button>` : ""}</div>
        ${collapsed ? "" : `<div class="list pjl-list" data-pjl-area="${esc(g.id)}">${g.items.sort(pjlOrder).map(p => pjlRowHTML(p, canDrag)).join("")}</div>`}</div>`;
    });
    h += `</div>`;
    if (!shown.length) h += emptyHTML("folder", f.tag ? PT("projects.emptyTag", "No projects with this tag") : PT("projects.empty", "No projects here"), f.status === "active" ? PT("projects.emptyActive", "Create a project for any outcome that takes more than one step.") : PT("projects.emptyOther", "Projects you move to this status show up here."));
    h += `<p class="muted pjl-none" hidden>${esc(PT("projects.noMatch", "No projects match your search."))}</p>`;
    return h;
  };
  /** Filter the Projects page rows by the search words in place (rows and empty groups hidden, the empty-result note shown). */
  function pjlApplySearch() {
    const q = (pjl().q || "").toLowerCase().split(/\s+/).filter(Boolean); let any = false;
    $$("#viewBody .pjl-group").forEach(g => { let n = 0; g.querySelectorAll(".pjl-row").forEach(r => { const hit = q.every(w => r.dataset.q.includes(w)); r.hidden = !hit; if (hit) n++; }); g.hidden = !n && !!q.length && !!g.querySelector(".pjl-row"); if (n) any = true; });
    const none = $("#viewBody .pjl-none"); if (none) none.hidden = !q.length || any || !$("#viewBody .pjl-row");
  }
  AFTER.push(m => { if (m && m.kind === "projects") pjlApplySearch(); });
  document.addEventListener("input", e => { if (e.target && e.target.id === "pjlSearch") { pjl().q = e.target.value; pjlApplySearch(); } });
  ACT["pjl-status"] = (el, e, c) => { pjl().status = c.v; renderBody(); };
  ACT["pjl-tag"] = (el, e, c) => { pjl().tag = c.v; renderBody(); };
  ACT["pjl-focus"] = (el, e, c) => {
    e.stopPropagation(); const p = S.projects[c.v]; if (!p) return;
    if (!p.focused && Object.values(S.projects).filter(x => !x.deletedAt && x.focused).length >= FOCUS_MAX) { toast(PT("projects.starLimit", "You can star up to {n} priority projects. Unstar one first.", { n: FOCUS_MAX })); return; }
    p.focused = !p.focused; saveProject(p);
  };
  /** Reorder a project within its area on the projects page. index = position among the visible rows of that area. */
  function projectsReorder(pid, areaId, index) {
    const p = S.projects[pid]; if (!p) return false;
    areaId = areaId || null; const sameArea = x => (x.areaId && areaById(x.areaId) ? x.areaId : null) === areaId;
    if (!sameArea(p)) return false;
    const st = pjlStatus(p);
    const vis = Object.values(S.projects).filter(x => !x.deletedAt && sameArea(x) && pjlStatus(x) === st).sort(pjlOrder).map(x => x.id).filter(id => id !== pid);
    vis.splice(Math.max(0, Math.min(index, vis.length)), 0, pid);
    const rest = Object.values(S.projects).filter(x => !x.deletedAt && sameArea(x) && !vis.includes(x.id)).sort(pjlOrder).map(x => x.id);
    vis.concat(rest).forEach((id, i) => { const x = S.projects[id]; if (x.order !== i) { x.order = i; saveProject(x); } });
    return true;
  }

  /* ---------- header (rendered into #viewHead above quick add) ---------- */
  function tabsHTML(kind, o) {
    return `<div class="tabs pj-tabs"><div class="pj-tablist" role="tablist" aria-label="${esc(I7("viewsTab", "Views"))}">${o.views.map(v => `<button class="tab ${v.id === o.viewId ? "on" : ""}" role="tab" aria-selected="${v.id === o.viewId}" data-act="pj-view" data-v="${esc(v.id)}">${ic(v.kind)}${esc(v.title || v.kind)}</button>`).join("")}</div><button class="tab pj-tab-manage" data-act="pj-views" title="${esc(I7("viewsTip", "Add, rename, filter or reorder views"))}">${ic("edit")}${esc(I7("viewsTab", "Views"))}</button></div>`;
  }
  function popHTML(name, inner, cls = "") { return ui().pop === name ? `<div class="pj-pop ${cls}" role="menu">${inner}</div>` : ""; }
  const mi = (act, label, icon, extra = "") => `<button class="pj-mi" data-act="${act}" ${extra}>${icon ? ic(icon) : ""}<span>${label}</span></button>`;
  /** A project page's header: name, status, counts and progress, dates, flow, review, notes, the favourite / home / menu buttons and the views bar. */
  function projectHeadHTML(p) {
    const ts = all().filter(t => t.projectId === p.id), work = ts.filter(t => t.status !== "reference");
    const open = work.filter(t => isOpen(t)).length, done = work.filter(t => isDoneStatus(t) && !t.cancelled).length;
    const pct = work.length ? Math.round((done / work.length) * 100) : 0;
    const st = p.status === "archived" ? (p.cancelled ? "cancelled" : p.completedAt ? "completed" : "archived") : p.status || "active";
    const area = areaById(p.areaId), parent = p.parentId && S.projects[p.parentId];
    const ro = p.status === "archived", u = ui(), T = today();
    const chips = [];
    if (area) chips.push(`<button class="chip btnchip" data-act="edit-area" data-id="${esc(area.id)}" title="${esc(I7("editArea", "Edit area"))}"><span class="dot" style="background:${esc(area.color || "var(--muted)")};margin:0"></span>${esc(area.name)}</button>`);
    if (parent) chips.push(`<button class="chip btnchip" data-act="nav" data-route="project-${esc(parent.id)}">${ic("folder")}${esc(parent.name)}</button>`);
    chips.push(`<span class="chip pj-st st-${st}">${esc(st[0].toUpperCase() + st.slice(1))}</span>`);
    chips.push(`<span class="chip">${esc(I7("openPct", "{open} open · {pct}% done", { open, pct }))}</span>`);
    projTags(p).forEach(l => chips.push(`<button class="chip btnchip pj-tagchip" data-act="pj-tag-filter" data-v="${esc(l)}" style="color:${esc(tagInk(l))}" title="${esc(PT("projects.showTagged", "Show projects tagged #{tag}", { tag: l }))}">#${esc(l)}</button>`));
    if (p.status === "active" && !Engine.projectHasNextAction(p, all())) chips.push(`<span class="chip warnchip" title="Add a next action so this project keeps moving">${ic("next")}No next action</span>`);
    if (typeof projectReviewChipHTML === "function") chips.push(projectReviewChipHTML(p, ro)); // js/tasks/outline.js: review interval + Mark reviewed
    else if (p.reviewAt) chips.push(`<span class="chip ${dateOf(p.reviewAt) <= T ? "warnchip" : ""}">${ic("review")}Review ${esc(fmtDate(p.reviewAt))}</span>`);
    if (p.due) chips.push(`<span class="chip ${dateOf(p.due) < T && !ro ? "warnchip" : ""}">${ic("today")}Due ${esc(fmtDate(p.due))}</span>`);
    if (p.focused) chips.push(`<span class="chip on">${ic("focus")}Priority</span>`);
    let menu = "";
    if (u.confirm === "pcomplete") menu = `<p class="pj-confirm">Complete “${esc(p.name)}”? ${open ? `Its ${open} open task${open === 1 ? "" : "s"} will be marked done.` : "It has no open tasks."}</p><div class="row-btns"><button class="btn primary sm" data-act="pj-complete">Complete project</button><button class="btn sm" data-act="pj-back">Back</button></div>`;
    else {
      if (!ro) menu += mi("pj-complete-ask", "Complete project", "done") + mi("pj-cancel", "Cancel project", "x");
      if (ro && (p.completedAt || p.cancelled)) menu += mi("pj-reactivate", "Reactivate", "review");
      menu += ro ? (p.completedAt || p.cancelled ? "" : mi("pj-unarchive", "Unarchive", "archive")) : mi("pj-archive", "Archive", "archive");
      menu += `<div class="pj-sep"></div>` + mi("pj-views", "Manage views", "table") + (!ro ? mi("new-project", "Create sub-project", "folder", `data-parent="${esc(p.id)}"`) : "") + mi("pj-dup", "Duplicate", "copy") + mi("xo-open-project", esc(LX("xo.export", "Export…")), "archive", `data-id="${esc(p.id)}"`) + (!ro && typeof convertToSectionAsk === "function" ? mi("pj-to-section", "Convert to section…", "list") : "") + (typeof Template !== "undefined" ? mi("tpl-save-project", "Save as template", "copy", `data-id="${esc(p.id)}"`) : "");
      menu += mi("pj-focus", p.focused ? "Unstar priority project" : "Star as priority project", "focus") + mi("pj-fav", p.favorite ? "Remove from favourites" : "Add to favourites", "star");
      menu += `<div class="pj-sep"></div>` + mi("pj-del-ask", "Delete", "trash", `class="pj-mi danger"`);
    }
    return `<div class="vh pj-head"><div class="pj-title"><h1><span class="pj-dot" style="background:${esc(p.color || areaColor(p.areaId) || "var(--muted)")}"></span>${esc(p.name)}${p.identifier ? ` <span class="pj-ident mono">${esc(p.identifier)}</span>` : ""}${p.favorite ? ` <span class="pj-fav" title="Favourite">${ic("star")}</span>` : ""}</h1>
      <div class="pj-progrow">${progressBar({ done, total: work.length, pct })}<span class="mono">${esc(PT("projects.progress", "{done} of {total} done", { done, total: work.length }))}</span><button class="btn sm pj-alllink" data-act="nav" data-route="projects">${ic("folder")}${esc(PT("projects.all", "All projects"))}</button></div>
      <div class="pj-chips">${chips.join("")}</div>${p.notes ? `<div class="pj-notes">${notesMarkdownHTML(p.notes)}</div>` : ""}</div>
      <div class="vh-actions pj-actions">${ro ? "" : `<button class="btn" data-act="edit-project" data-id="${esc(p.id)}">${ic("edit")}Edit</button>`}<span class="pj-popwrap"><button class="icon-btn" data-act="pj-pop" data-v="menu" aria-label="${esc(I7("moreProjActs", "More project actions"))}" aria-expanded="${u.pop === "menu"}">${ic("dots")}</button>${popHTML("menu", menu, "right")}</span></div></div>${tabsHTML("project", p)}`;
  }
  /** A saved filter page's header: name, description, query, favourite and home buttons, the edit / delete menu and the views bar. */
  function filterHeadHTML(f) {
    const u = ui(), home = S.settings.homeRoute === "filter-" + f.id;
    return `<div class="vh pj-head"><div class="pj-title"><h1>${ic("filter", "i pj-ficon")}${esc(filterLabel(f))}${f.favorite ? ` <span class="pj-fav">${ic("star")}</span>` : ""}</h1>${f.description ? `<div class="pj-notes">${nl2br(f.description)}</div>` : ""}<div class="sub mono">${esc(f.query)}</div></div>
      <div class="vh-actions pj-actions">${(activeView(f) || { kind: "list" }).kind === "list" ? listToolbarHTML("filter-" + f.id) : ""}<button class="btn" data-act="edit-filter" data-id="${esc(f.id)}">${ic("edit")}${esc(I7("editFilter", "Edit filter"))}</button><button class="icon-btn ${f.favorite ? "on" : ""}" data-act="pj-f-fav" aria-label="${f.favorite ? "Remove from favourites" : "Add to favourites"}" title="Favourite">${ic("star")}</button><button class="btn ${home ? "on" : ""}" data-act="pj-f-home" ${home ? "disabled" : ""}>${home ? "Home view" : "Set as home"}</button><button class="btn ${u.confirm === "fdel" ? "danger" : ""}" data-act="pj-f-del">${ic("trash")}${u.confirm === "fdel" ? "Confirm delete" : "Delete"}</button></div></div>${tabsHTML("filter", f)}`;
  }
  AFTER.push(m => {
    const u = ui();
    if (u.route !== S.route) { u.route = S.route; u.pop = null; u.confirm = null; u.rename = null; u.secAdd = null; }
    if (!m || (m.kind !== "project" && m.kind !== "savedfilter")) return;
    const vh = $("#viewHead"); if (!vh) return;
    let ph = $("#projHead", vh);
    if (!ph) { ph = document.createElement("div"); ph.id = "projHead"; vh.prepend(ph); }
    const html = m.kind === "project" ? projectHeadHTML(S.projects[m.pid]) : filterHeadHTML(filterById(m.fid));
    if (ph.dataset.h !== html) { ph.innerHTML = html; ph.dataset.h = html; }
    bindViews();
    if (u.focus) { const el = $(u.focus); u.focus = null; if (el) el.focus(); }
  });

  /* ---------- projectViewHTML ---------- */
  const VIEW_FILTERS = []; // fn(R, view, tasks) → tasks: narrows what every layout of a view shows
  const VIEW_KINDS_EXT = {}; // kind → fn(R, view, tasks) → html: layouts other modules draw (js/taskwarrior/reports.js: the Report view)
  /** The active view of a project or saved filter: the VIEW_FILTERS-narrowed tasks drawn by its kind (list, kanban, table, gantt, or a registered VIEW_KINDS renderer); read-only for archived projects. */
  function projectViewHTML(owner, view, tasks) {
    const kind = owner.kind === "filter" || OWNERS[owner.kind] ? owner.kind : "project";
    const o = realOwner(kind, owner.id) || owner;
    if (!view) return emptyHTML("list", "No views", "Add a view to see tasks here.");
    const R = { kind, o, ro: kind === "project" && o.status === "archived" };
    VIEW_FILTERS.forEach(f => { tasks = f(R, view, tasks) || tasks; }); // js/plane/views.js: the view's Plane filters, before any layout
    const errs = view.filter ? fValidate(view.filter) : [];
    const ext = VIEW_KINDS_EXT[view.kind] ? VIEW_KINDS_EXT[view.kind](R, view, tasks) : typeof window.PROJECT_VIEW_EXT === "function" ? window.PROJECT_VIEW_EXT(R, view, tasks) : null; // database.js: property grid, grouped board/list, gallery, feed, form, chart
    const inner = ext != null ? ext : view.kind === "kanban" ? kanbanHTML(R, view, tasks) : view.kind === "table" ? tableHTML(R, view, tasks) : view.kind === "gantt" ? ganttHTML(R, view, tasks) : listViewHTML(R, view, tasks);
    return `<div class="pv pv-${esc(view.kind)} ${R.ro ? "ro" : ""}" data-pv data-ok="${kind}" data-oid="${esc(o.id)}" data-vid="${esc(view.id)}">${errs.length ? `<div class="banner">This view's filter has a problem: ${esc(errs[0])}</div>` : ""}${inner}</div>`;
  }
  window.projectViewHTML = projectViewHTML;

  /* ---------- list view (Mindwtr sections + Vikunja sort) ---------- */
  const listSort = view => (view.sort && !Array.isArray(view.sort) && view.sort.by ? view.sort : { by: "manual", dir: "asc" });
  /** Sort a list view's tasks by its sort setting: manual order (projects) or position then default order, else by the chosen column and direction. */
  function sortList(list, view, isP) {
    const s = listSort(view);
    if (s.by === "manual") return list.slice().sort(isP ? manualCmp(view.id) : (a, b) => posCmp(view.id)(a, b) || byDefault(a, b));
    return list.slice().sort(cmpBy([[LIST_VAL[s.by] || LIST_VAL.title, s.dir]]));
  }
  /** A list view's groups: main tasks by section (or group key), done tasks hidden or shown, and the project's references (its own plus Reference items sharing its tags). */
  function listGroups(R, view, tasks) {
    const isP = R.kind === "project";
    const shown = tasks.filter(fCompile(view.filter, R.o.includeNulls).test);
    const main = sortList(shown.filter(t => t.status !== "reference"), view, isP);
    // References: the project's own, plus Reference items elsewhere that share one of the project's tags (Mindwtr).
    const ptags = isP ? projTags(R.o) : [];
    const tagRefs = ptags.length ? all().filter(t => t.status === "reference" && t.projectId !== R.o.id && (t.tags || []).some(x => ptags.includes(x))) : [];
    const refs = shown.filter(t => t.status === "reference").concat(tagRefs).sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    const shownIds = new Set(shown.map(t => t.id));
    const hiddenDone = tasks.filter(t => isDoneStatus(t) && !shownIds.has(t.id));
    const groups = [];
    if (isP) {
      const secs = R.o.sections || [];
      secs.forEach(s => groups.push({ sec: s, id: s.id, items: main.filter(t => t.sectionId === s.id) }));
      const loose = main.filter(t => !secs.some(s => s.id === t.sectionId));
      groups.push({ sec: null, id: "", items: loose });
    } else groups.push({ sec: null, id: "", items: main });
    return { groups, refs, hiddenDone };
  }
  /** The list view: sections with headings, rows (draggable in manual order, sequence-held tasks dimmed), add-task inputs, references and the "show completed" toggle. */
  function listViewHTML(R, view, tasks) {
    const isP = R.kind === "project", p = R.o, u = ui();
    const s = listSort(view), manual = s.by === "manual";
    const canDrag = isP && manual && !R.ro;
    const later = isP ? Engine.laterInSequence(p, all()) : new Set();
    const { groups, refs, hiddenDone } = listGroups(R, view, tasks);
    const secs = isP && (p.sections || []).length, cols = secs && lpGet("pjColumns", {})[p.id];
    const rowOpts = t => ({ later: later.has(t.id), noProject: isP, drag: canDrag && !isDoneStatus(t) });
    const sortLabel = I7s((SORTS.find(x => x[0] === s.by) || SORTS[0])[1]) + (manual ? "" : s.dir === "desc" ? " ↓" : " ↑");
    const sortMenu = SORTS.map(([k, l]) => k === "manual" ? `<button class="pj-mi ${manual ? "on" : ""}" data-act="pj-sort" data-v="manual:asc">${l}</button>`
      : `<div class="pj-sortrow"><span>${l}</span>${["asc", "desc"].map(d => `<button class="chip btnchip ${s.by === k && s.dir === d ? "on" : ""}" data-act="pj-sort" data-v="${k}:${d}">${d === "asc" ? (k === "title" ? "A–Z" : k === "createdAt" || k === "updatedAt" ? "Oldest" : k === "priority" || k === "percent" ? "Lowest" : "Earliest") : (k === "title" ? "Z–A" : k === "createdAt" || k === "updatedAt" ? "Newest" : k === "priority" || k === "percent" ? "Highest" : "Latest")}</button>`).join("")}</div>`).join("");
    let h = `<div class="filters pj-toolbar">${isP ? `<label class="lbl">${esc(I7("flowLbl", "Flow"))} <select class="ctl sm" data-act-change="pj-flow" ${R.ro ? "disabled" : ""} aria-label="${esc(I7("flowMode", "Flow mode"))}">${FLOWS_().map(([k, l]) => `<option value="${k}" ${(p.flow || "parallel") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>` : ""}
      <span class="pj-popwrap"><button class="btn sm" data-act="pj-pop" data-v="sort" aria-expanded="${u.pop === "sort"}">${ic("list")}${esc(I7("sortPre", "Sort:"))} ${esc(sortLabel)}</button>${popHTML("sort", sortMenu)}</span>${secs ? `<button class="btn sm ${cols ? "on" : ""}" data-act="pj-cols" aria-pressed="${!!cols}">${ic("grid")}${esc(LX("w13b.cols", "Columns"))}</button>` : ""}</div>`;
    if (cols) h += w13h("colsHTML", R, view, { groups, rowOpts, reorder: listReorder, secReorder: sectionsReorder }); // project-tools.js
    else { h += `<div class="pj-list">`;
    groups.forEach(g => {
      const key = g.sec ? "sec-" + g.sec.id : "sec-none-" + p.id;
      const collapsed = S.ui.expanded[key] === false;
      const onlyLoose = isP ? !(p.sections || []).length : true;
      const secLbl = g.sec ? esc(g.sec.title || g.sec.name || PT("plan.untitledSection", "Untitled section")) : esc(PT("projects.noSection", "No section"));
      let head = "";
      if (!onlyLoose) {
        const renaming = g.sec && u.rename === "sec:" + g.sec.id;
        const si = g.sec ? (p.sections || []).indexOf(g.sec) : -1, sn = (p.sections || []).length;
        const secName = g.sec ? (g.sec.title || g.sec.name || "") : "";
        const order = g.sec && !R.ro && sn > 1 ? `<span class="pj-secgrip" draggable="true" data-sec-drag="${esc(g.sec.id)}" title="${esc(PT("projects.secDrag", "Drag to reorder sections"))}" aria-hidden="true">⋮⋮</span>` : "";
        const moves = g.sec && !R.ro && sn > 1 ? `<button class="icon-btn sm pj-secmove" data-act="pj-sec-move" data-v="${esc(g.sec.id)}" data-d="-1" ${si === 0 ? "disabled" : ""} aria-label="${esc(PT("projects.secUp", "Move section {name} up", { name: secName }))}" title="${esc(PT("projects.moveUp", "Move up"))}">↑</button><button class="icon-btn sm pj-secmove" data-act="pj-sec-move" data-v="${esc(g.sec.id)}" data-d="1" ${si === sn - 1 ? "disabled" : ""} aria-label="${esc(PT("projects.secDown", "Move section {name} down", { name: secName }))}" title="${esc(PT("projects.moveDown", "Move down"))}">↓</button>` : "";
        const flowTag = g.sec && p.flow === "per-section" ? `<button class="chip btnchip pj-secflow" data-act="pj-sec-flow" data-v="${esc(g.sec.id)}" ${R.ro ? "disabled" : ""} title="${esc(I7("secFlowMode", "Section flow mode"))}">${g.sec.flow === "sequential" ? I7("sequential", "Sequential") : "Parallel"}</button>` : "";
        const addBtn = !R.ro ? `<button class="icon-btn sm pj-secadd" data-act="pj-sec-add" data-v="${esc(g.id)}" aria-label="${esc(PT("projects.addToSection", "Add a task to {section}", { section: g.sec ? (g.sec.title || g.sec.name || "") : PT("projects.noSection", "No section") }))}" title="${esc(PT("projects.addTask", "Add task"))}">${ic("plus")}</button>` : "";
        const tools = g.sec && !R.ro ? `<span class="pj-sectools">${addBtn}${moves}${u.confirm === "secdel:" + g.sec.id ? `<button class="btn danger sm" data-act="pj-sec-del" data-v="${esc(g.sec.id)}">${esc(I7("delSecBtn", "Delete section"))}</button><button class="btn sm" data-act="pj-back">${esc(I7("keep", "Keep"))}</button>` : `${typeof secNoteBtnHTML === "function" ? secNoteBtnHTML(p, g.sec) : ""}<button class="icon-btn sm" data-act="pj-sec-rename" data-v="${esc(g.sec.id)}" aria-label="${esc(I7("renameSec", "Rename section"))}" title="Rename">${ic("edit")}</button><button class="icon-btn sm" data-act="pj-sec-del-ask" data-v="${esc(g.sec.id)}" aria-label="${esc(I7("delSecA", "Delete section"))}" title="${esc(I7("delSecT", "Delete section (tasks move to No section)"))}">${ic("trash")}</button>`}</span>` : "";
        head = `<div class="group-h pj-sec-h" ${g.sec ? `data-sec-head="${esc(g.sec.id)}"` : ""}>${order}<button class="twisty ${collapsed ? "" : "open"}" data-act="pj-twist" data-v="${esc(key)}" aria-label="Collapse section">${ic("arrowr")}</button>${renaming ? `<form data-form="pj-sec-name" data-v="${esc(g.sec.id)}" class="pj-inline"><input class="ctl sm" name="name" value="${esc(g.sec.title || g.sec.name || "")}" aria-label="Section name"></form>` : `<span>${secLbl}</span>`}<span class="n">${g.items.length}</span>${flowTag}${tools || (addBtn ? `<span class="pj-sectools">${addBtn}</span>` : "")}</div>`;
      }
      const adding = !R.ro && isP && u.secAdd === (g.id || "__none") ? `<form class="pj-secaddform" data-form="pj-sec-add" data-v="${esc(g.id)}"><input class="ctl sm" name="t" placeholder="${esc(PT("projects.secAddPh", "Add a task to this section, then press Enter"))}" aria-label="${esc(PT("projects.addTask", "Add task"))}" autocomplete="off"></form>` : "";
      h += `<div class="group pj-sec">${head}${g.sec && g.sec.notes && typeof secNotesHTML === "function" ? secNotesHTML(g.sec) : ""}${adding}${collapsed ? "" : `${listOpen(g.items.length > 0 && head && secLbl, "pj-sec-list", ` data-sec="${esc(g.id)}"`)}${nestedRowsHTML(g.items, rowOpts)}${!g.items.length && !onlyLoose ? `<p class="muted pj-drop-empty">${canDrag ? I7("dropHere", "Drop tasks here") : I7("noTasks", "No tasks")}</p>` : ""}</div>`}</div>`;
    });
    h += `</div>`; }
    const totalShown = groups.reduce((n, g) => n + g.items.length, 0);
    if (!totalShown && !refs.length && !cols) h += isP ? emptyHTML("list", R.ro ? "Nothing here" : "No tasks yet", R.ro ? "This project has no open tasks." : "Add the first next action above.") : emptyHTML("filter", "No matching tasks", "Nothing matches this filter right now.");
    if (isP && !R.ro) h += `<form class="inline-add" data-form="pj-add-sec"><input class="ctl" name="name" placeholder="${esc(I7("addSecPh", "+ Add section"))}" aria-label="${esc(I7("addSec", "Add section"))}"></form>`;
    if (refs.length) {
      const key = "refs-" + view.id, collapsed = S.ui.expanded[key] === false, rn = esc(PT("w11s.refs", "References"));
      h += `<div class="group pj-refs"><div class="group-h"><button class="twisty ${collapsed ? "" : "open"}" data-act="pj-twist" data-v="${esc(key)}" aria-label="Collapse references">${ic("arrowr")}</button>${ic("ref")} ${rn}<span class="n">${refs.length}</span></div>${collapsed ? "" : listHTML(refs, { noProject: isP }, rn)}</div>`;
    }
    h += doneToggle("pv-" + view.id, hiddenDone, { noProject: isP });
    return h;
  }
  /** Reorder (and optionally re-section) a task in a project's list view. index = position among the target group's visible rows. */
  function listReorder(pid, vid, taskId, secId, index) {
    const p = S.projects[pid], t = S.tasks[taskId]; if (!p || !t || p.status === "archived") return false;
    const view = (p.views || []).find(v => v.id === vid) || activeView(p);
    const secs = p.sections || [];
    secId = secId && secs.some(s => s.id === secId) ? secId : null;
    const { groups } = listGroups({ kind: "project", o: p }, view, all().filter(x => x.projectId === pid));
    const g = groups.find(x => (x.id || null) === secId) || { items: [] };
    const ids = g.items.map(x => x.id).filter(id => id !== taskId);
    ids.splice(Math.max(0, Math.min(index, ids.length)), 0, taskId);
    ids.forEach((id, i) => {
      const x = S.tasks[id]; const pos = Object.assign({}, x.pos || {}, { [vid]: i });
      const changed = x.order !== i || (x.pos || {})[vid] !== i || (id === taskId && (x.sectionId || null) !== secId);
      if (!changed) return;
      x.order = i; x.pos = pos; if (id === taskId) x.sectionId = secId; saveTask(x);
    });
    return true;
  }

  /* ---------- kanban (Vikunja buckets) ---------- */
  /* Todoist board (round 10, Todoist gap 6): a project board can take its columns from the project's sections (view
     bucketMode "sections"; the status buckets stay the default). Column ids are "sec:<section id>" and "sec:" (No section);
     moving a card changes its section. */
  const secCols = (R, v) => R.kind === "project" && v.bucketMode === "sections";
  /** The section columns of a project board: No section, then each section that is not archived. */
  const secBuckets = R => [{ id: "sec:", name: LX("r10v.kbNoSec", "No section"), limit: 0 }].concat((R.o.sections || []).filter(x => !x.archived).map(x => ({ id: "sec:" + x.id, name: x.title || x.name || "", limit: 0, sec: x })));
  /** The board's column source switch (Status columns / Sections) above a project board. */
  const colSourceHTML = (R, v) => R.kind !== "project" || R.ro ? "" : `<div class="filters pj-kbsrc"><span class="lbl">${esc(LX("r10v.kbCols", "Columns"))}</span><span class="seg sm" role="group" aria-label="${esc(LX("r10v.kbCols", "Columns"))}">${[["", LX("r10v.kbStatus", "Status")], ["sections", LX("r10v.kbSections", "Sections")]].map(([m, l]) => `<button type="button" class="${(v.bucketMode === "sections") === !!m ? "on" : ""}" data-act="pj-kb-src" data-v="${m}" aria-pressed="${(v.bucketMode === "sections") === !!m}">${esc(l)}</button>`).join("")}</span></div>`;
  /** A section-columns board: one column per section (No section first), its cards, an add-card box each and "+ Add a section". */
  function secKanbanHTML(R, v, groups, canAdd) {
    const cols = secBuckets(R).map(b => {
      const list = groups[b.id] || [];
      const add = canAdd ? `<form class="kb-add" data-form="pj-add-card" data-v="${esc(b.id)}"><input class="ctl sm" name="t" placeholder="${esc(LX("r10v.kbAddCard", "+ Add a card"))}" aria-label="${esc(LX("r10v.kbAddTo", "Add a card to {name}", { name: b.name }))}"></form>` : "";
      return `<div class="kb-col" data-bucket="${esc(b.id)}"><div class="kb-h"><span class="kb-name">${esc(b.name)}</span><span class="n kb-count">${list.length}</span></div><div class="kb-body" data-bucket="${esc(b.id)}">${list.map(t => cardHTML(t, R)).join("")}</div>${add}</div>`;
    }).join("");
    const addSec = R.ro ? "" : `<div class="kb-col kb-new"><form data-form="pj-add-sec"><input class="ctl sm" name="name" placeholder="${esc(LX("r10v.kbAddSec", "+ Add a section"))}" aria-label="${esc(LX("r10v.kbAddSec", "+ Add a section"))}"></form></div>`;
    return colSourceHTML(R, v) + `<div class="kanban-wrap"><div class="kb kb-secs" data-vid="${esc(v.id)}">${cols}${addSec}</div></div>`;
  }
  const defBucket = v => (v.buckets.some(b => b.id === v.defaultBucket) ? v.defaultBucket : v.buckets[0] && v.buckets[0].id);
  /** The kanban bucket of task t in view v: its stored bucket, the done bucket for done tasks (and the default for undone ones in it), else the default bucket. */
  function bucketOf(v, t) {
    const ids = v.buckets.map(b => b.id);
    let b = (t.buckets || {})[v.id]; if (!ids.includes(b)) b = null;
    const done = v.doneBucket && ids.includes(v.doneBucket) ? v.doneBucket : null;
    if (done) { if (isDoneStatus(t)) return done; if (b === done) return defBucket(v); }
    return b || (isDoneStatus(t) && done) || defBucket(v);
  }
  const kanbanTasks = (R, v, tasks) => tasks.filter(fCompile(v.filter, R.o.includeNulls).test).filter(t => t.status !== "archived" || !t.cancelled);
  /** Kanban tasks grouped by bucket id ({bucketId: [tasks]}); filter-based buckets go through kbFilterGroups (js/tasks/sp-vikunja-extras.js). */
  function kanbanGroups(R, v, tasks) {
    if (secCols(R, v)) { const g = {}; secBuckets(R).forEach(b => { g[b.id] = []; }); kanbanTasks(R, v, tasks).forEach(t => { const k = "sec:" + (t.sectionId && g["sec:" + t.sectionId] ? t.sectionId : ""); g[k].push(t); }); Object.values(g).forEach(list => list.sort(posCmp(v.id))); return g; } // Todoist: sections as columns
    if (v.bucketMode === "filter" && typeof kbFilterGroups === "function") return kbFilterGroups(R, v, kanbanTasks(R, v, tasks), fCompile); // Vikunja filter-based buckets (js/tasks/sp-vikunja-extras.js)
    const g = {}; v.buckets.forEach(b => { g[b.id] = []; });
    kanbanTasks(R, v, tasks).forEach(t => { const b = bucketOf(v, t); if (g[b]) g[b].push(t); });
    Object.values(g).forEach(list => list.sort(posCmp(v.id)));
    return g;
  }
  /** A kanban card for task t: cover, title, done box, due (overdue / today), project, tags, subtask and checklist counts, priority. */
  function cardHTML(t, R) {
    const T = today(), done = isDoneStatus(t), over = isOpen(t) && t.due && dateOf(t.due) < T;
    const cover = t.coverId && (t.attachments || []).find(a => a.id === t.coverId);
    const p = S.projects[t.projectId], meta = [];
    if (t.due) meta.push(`<span class="${over ? "m-over" : dateOf(t.due) === T ? "m-today" : ""}">${over ? ic("clock") : ic("today")}${esc(fmtWhen(t.due))}</span>`);
    if (t.priority && S.settings.priorities !== false && t.priority >= 2) meta.push(`<span class="prio ${prioClass(t.priority)}">${esc(prioLabel(t.priority))}</span>`);
    (t.tags || []).forEach(l => meta.push(`<span class="m-label" style="color:${esc(tagInk(l))};--tc:${esc(tagColor(l))}">#${esc(l)}</span>`));
    if ((t.steps || []).length) { const d = t.steps.filter(s => s.done).length; meta.push(`<span class="${d === t.steps.length ? "m-today" : ""}">${ic("steps")}${d}/${t.steps.length}</span>`); }
    if (t.percent && !done) meta.push(`<span>${t.percent}%</span>`);
    if ((t.comments || []).length) meta.push(`<span title="Comments">${ic("note")}${t.comments.length}</span>`);
    if (t.assignee) meta.push(`<span>${ic("person")}${esc(t.assignee)}</span>`);
    if (R.kind === "filter" && p) meta.push(`<span><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin:0;width:8px;height:8px"></span>${esc(p.name)}</span>`);
    const ref = p && p.identifier && t.num ? `<span class="mono kb-ref">${esc(p.identifier)}-${t.num}</span>` : "";
    return `<div class="kb-card ${done ? "is-done" : ""} ${t.color ? "has-color" : ""}" data-act="open" data-id="${t.id}" data-kb-card="${t.id}" ${R.ro || window.Sortable ? "" : `draggable="true"`} ${t.color ? `style="--tc:${esc(t.color)}"` : ""}>${cover ? `<img class="kb-cover" src="${esc(attSrc(cover))}" alt="">` : ""}<div class="kb-title">${ref}${done ? ic("check", "i kb-done") : ""}${esc(t.title) || "<em>Untitled</em>"}</div>${meta.length ? `<div class="row-meta">${meta.join("")}</div>` : ""}</div>`;
  }
  /** The kanban view: bucket columns with counts and limits (full columns marked), cards, the column menus, add-card and add-column inputs, done / default bucket marks. */
  function kanbanHTML(R, v, tasks) {
    const u = ui(), canAdd = R.kind === "project" && !R.ro;
    if (!v.buckets || !v.buckets.length) v.buckets = [];
    const groups = kanbanGroups(R, v, tasks);
    if (secCols(R, v)) return secKanbanHTML(R, v, groups, canAdd);
    const def = defBucket(v), always = !!S.settings.alwaysShowBucketCount;
    const cols = v.buckets.map((b, i) => {
      const list = groups[b.id] || [], n = list.length, lim = +b.limit || 0, full = lim > 0 && n >= lim;
      const count = lim > 0 ? `${n}/${lim}` : always ? String(n) : "";
      if (b.collapsed) return `<div class="kb-col collapsed" data-bucket="${esc(b.id)}"><button class="kb-collapsed-btn" data-act="pj-b-collapse" data-v="${esc(b.id)}" title="Expand column"><span>${esc(b.name)}</span><span class="n ${full ? "full" : ""}">${esc(count)}</span></button></div>`;
      const pop = `pop-b:${b.id}`;
      const renaming = u.rename === "b:" + b.id;
      const menu = popHTML(pop, `<form data-form="pj-b-limit" data-v="${esc(b.id)}" class="pj-limit"><label class="lbl">WIP limit <input class="ctl sm" type="number" min="0" name="limit" value="${lim || ""}" placeholder="None" aria-label="WIP limit"></label><button class="btn sm">Set</button></form>
        ${mi("pj-b-rename", "Rename", "edit", `data-v="${esc(b.id)}"`)}${mi("pj-b-done", v.doneBucket === b.id ? "Unmark as done column" : "Mark as done column", "done", `data-v="${esc(b.id)}"`)}${def === b.id && v.defaultBucket === b.id ? "" : mi("pj-b-default", "Make default column", "inbox", `data-v="${esc(b.id)}"`)}${mi("pj-b-collapse", "Collapse", "arrowd", `data-v="${esc(b.id)}"`)}
        ${i > 0 ? mi("pj-b-move", "Move left", "", `data-v="${esc(b.id)}" data-d="-1"`) : ""}${i < v.buckets.length - 1 ? mi("pj-b-move", "Move right", "", `data-v="${esc(b.id)}" data-d="1"`) : ""}
        ${BUCKET_MENU.map(f => { try { return f(R, v, b) || ""; } catch (e) { console.error(e); return ""; } }).join("")}<div class="pj-sep"></div>${v.buckets.length > 1 ? (u.confirm === "bdel:" + b.id ? `<p class="pj-confirm">Its ${n} task${n === 1 ? "" : "s"} move to the default column.</p><button class="btn danger sm" data-act="pj-b-del" data-v="${esc(b.id)}">Delete column</button>` : mi("pj-b-del-ask", "Delete", "trash", `data-v="${esc(b.id)}"`)) : `<p class="muted pj-confirm">The last column can't be deleted.</p>`}`);
      return `<div class="kb-col ${full ? "is-full" : ""}" data-bucket="${esc(b.id)}">
        <div class="kb-h">${renaming ? `<form data-form="pj-b-name" data-v="${esc(b.id)}" class="pj-inline"><input class="ctl sm" name="name" value="${esc(b.name)}" aria-label="Column name"></form>` : `<button class="kb-name" ${R.ro ? "disabled" : `data-act="pj-b-rename" data-v="${esc(b.id)}"`} title="Rename">${esc(b.name)}</button>`}
          ${count ? `<span class="n kb-count ${full ? "full" : ""}" title="${lim ? `Limit ${lim}` : "Tasks"}">${esc(count)}</span>` : ""}${v.doneBucket === b.id ? `<span class="kb-role" title="Tasks moved here are marked done">${ic("check")}Done</span>` : ""}${def === b.id ? `<span class="kb-role" title="New tasks land here">Default</span>` : ""}
          <span class="sp"></span>${R.ro ? "" : `<span class="pj-popwrap"><button class="icon-btn sm" data-act="pj-pop" data-v="${esc(pop)}" aria-label="Column options">${ic("dots")}</button>${menu}</span>`}</div>
        <div class="kb-body" data-bucket="${esc(b.id)}">${typeof W11P !== "undefined" ? W11P.win(list, t => cardHTML(t, R), { kind: "card" }) : list.map(t => cardHTML(t, R)).join("")}</div>
        ${canAdd ? `<form class="kb-add" data-form="pj-add-card" data-v="${esc(b.id)}"><input class="ctl sm" name="t" placeholder="${full ? `Full (limit ${lim})` : "+ Add a card"}" ${full ? "disabled" : ""} aria-label="Add a card to ${esc(b.name)}"></form>` : ""}</div>`;
    }).join("");
    return colSourceHTML(R, v) + `<div class="kanban-wrap"><div class="kb" data-vid="${esc(v.id)}">${cols}${R.ro ? "" : `<div class="kb-col kb-new"><form data-form="pj-add-col"><input class="ctl sm" name="name" placeholder="+ Add a column" aria-label="Add a column"></form></div>`}</div></div>`;
  }
  /** Move a card. Returns true when the move was applied, false when refused (full column, read-only). */
  function kanbanMove(kind, oid, vid, taskId, toBucket, index) {
    const o = realOwner(kind, oid), t = S.tasks[taskId]; if (!o || !t) return false;
    if (kind === "project" && o.status === "archived") return false;
    const v = (o.views || []).find(x => x.id === vid); if (!v) return false;
    if (secCols({ kind, o }, v)) return secMove(kind, o, v, taskId, toBucket, index);
    if (!v.buckets.some(b => b.id === toBucket)) return false;
    if (v.bucketMode === "filter") { if (typeof kbNoDragNote === "function") kbNoDragNote(); return false; } // filter-based buckets: no dragging
    const R = { kind, o };
    const groups = kanbanGroups(R, v, ownerTasks(kind, o));
    const from = bucketOf(v, t), b = v.buckets.find(x => x.id === toBucket);
    const lim = +b.limit || 0;
    if (from !== toBucket && lim > 0 && (groups[toBucket] || []).length >= lim) { toast(I7("t.Thatcolumnisfulllimit", "That column is full (limit {limit}).", { limit: lim })); return false; }
    const ids = (groups[toBucket] || []).map(x => x.id).filter(id => id !== taskId);
    ids.splice(Math.max(0, Math.min(index == null ? ids.length : index, ids.length)), 0, taskId);
    t.buckets = Object.assign({}, t.buckets, { [v.id]: toBucket });
    ids.forEach((id, i) => { const x = S.tasks[id]; if (id !== taskId && (x.pos || {})[v.id] === i) return; x.pos = Object.assign({}, x.pos, { [v.id]: i }); if (id !== taskId) saveTask(x); });
    saveTask(t);
    const done = v.doneBucket && v.buckets.some(x => x.id === v.doneBucket) ? v.doneBucket : null;
    if (done && toBucket === done && !isDoneStatus(t)) completeTask(t.id);
    else if (done && from === done && toBucket !== done && isDoneStatus(t)) { reopenTask(t.id); t.buckets = Object.assign({}, t.buckets, { [v.id]: toBucket }); saveTask(t); }
    return true;
  }
  /** Move a card on a section-columns board: it joins the section of column toBucket ("sec:<id>", "sec:" = none) at index. → true when moved */
  function secMove(kind, o, v, taskId, toBucket, index) {
    const sid = String(toBucket || "").replace(/^sec:/, "") || null; if (sid && !(o.sections || []).some(x => x.id === sid)) return false;
    const g = kanbanGroups({ kind, o }, v, ownerTasks(kind, o)); const ids = (g["sec:" + (sid || "")] || []).map(x => x.id).filter(id => id !== taskId);
    ids.splice(Math.max(0, Math.min(index == null ? ids.length : index, ids.length)), 0, taskId);
    ids.forEach((id, i) => { const x = S.tasks[id]; const moved = id === taskId && (x.sectionId || null) !== sid; if (!moved && (x.pos || {})[v.id] === i) return; x.pos = Object.assign({}, x.pos, { [v.id]: i }); if (id === taskId) x.sectionId = sid; saveTask(x); });
    return true;
  }
  /** Run fn(ctx, bucket) for the bucket named on the element in its view, then save the view; nothing in read-only views. */
  function bucketAction(el, fn) { const c = ctxOf(el); if (!c || c.ro) return; const b = (c.view.buckets || []).find(x => x.id === el.dataset.v); if (!b) return; fn(c, b); c.save(); }
  /** Delete bucket b from the view (a board keeps at least one), moving its tasks to the default bucket and fixing the done / default marks. */
  function deleteBucket(c, b) {
    const v = c.view; if (v.buckets.length <= 1) { toast("A board needs at least one column."); return; }
    const idx = v.buckets.indexOf(b);
    v.buckets.splice(idx, 1);
    if (v.doneBucket === b.id) v.doneBucket = null;
    if (v.defaultBucket === b.id) v.defaultBucket = v.buckets[0].id;
    const def = defBucket(v);
    all().forEach(t => { if ((t.buckets || {})[v.id] === b.id) { t.buckets = Object.assign({}, t.buckets, { [v.id]: def }); saveTask(t); } });
  }

  /* ---------- table ---------- */
  const tableSort = v => (Array.isArray(v.sort) ? v.sort.filter(s => TCOLS[s[0]]) : []);
  /** The table view: chosen columns with sort headers, rows of the view's tasks, and the column picker. */
  function tableHTML(R, v, tasks) {
    const u = ui();
    const cols = (Array.isArray(v.cols) && v.cols.length ? v.cols : DEFAULT_COLS).filter(c => TCOLS[c]);
    const sort = tableSort(v);
    let rows = tasks.filter(fCompile(v.filter, R.o.includeNulls).test).filter(t => t.status !== "archived" || !t.cancelled);
    rows = rows.sort(sort.length ? cmpBy(sort.map(([c, d]) => [TCOLS[c].val, d])) : (a, b) => isDoneStatus(a) - isDoneStatus(b) || (R.kind === "project" ? manualCmp(v.id)(a, b) : byDefault(a, b)));
    const picker = popHTML("cols", `<div class="pj-colpick">${Object.keys(TCOLS).map(k => `<label><input type="checkbox" data-act-change="pj-tcol" data-v="${k}" ${cols.includes(k) ? "checked" : ""}> ${esc(TCOLS[k].label)}</label>`).join("")}</div>`);
    const th = cols.map(c => { const i = sort.findIndex(s => s[0] === c); const s = sort[i]; return `<th class="${s ? "sorted" : ""} tc-${c}" data-act="pj-tsort" data-v="${c}" title="Click to sort; Ctrl/Cmd or Shift-click to add a secondary sort" aria-sort="${s ? (s[1] === "asc" ? "ascending" : "descending") : "none"}">${esc(TCOLS[c].label)}${s ? `<span class="tb-arrow">${s[1] === "asc" ? "▲" : "▼"}${sort.length > 1 ? `<sub>${i + 1}</sub>` : ""}</span>` : ""}</th>`; }).join("");
    const trOf = t => `<tr data-act="open" data-id="${t.id}" class="${isDoneStatus(t) ? "is-done" : ""} ${S.openId === t.id ? "sel" : ""}">${cols.map(c => `<td class="tc-${c}">${TCOLS[c].html(t)}</td>`).join("")}</tr>`;
    const body = typeof W11P !== "undefined" ? W11P.win(rows, trOf, { kind: "tr", cols: cols.length }) : rows.map(trOf).join(""); // wave 11: long tables in windows (js/core/render-perf.js)
    return `<div class="filters pj-toolbar"><span class="pj-popwrap"><button class="btn sm" data-act="pj-pop" data-v="cols" aria-expanded="${u.pop === "cols"}">${ic("table")}Columns</button>${picker}</span>${sort.length ? `<button class="btn sm" data-act="pj-tsort-clear">Clear sort</button><span class="muted">${sort.map(([c, d]) => `${esc(TCOLS[c].label)} ${d === "asc" ? "↑" : "↓"}`).join(", then ")}</span>` : ""}</div>
      <div class="tb-wrap"><table class="tb"><thead><tr>${th}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="muted">No tasks to show.</td></tr>`}</tbody></table></div>
      ${R.kind === "project" && !R.ro ? `<form class="inline-add" data-form="pj-add-row"><input class="ctl" name="t" placeholder="+ Add a task" aria-label="Add a task"></form>` : ""}`;
  }

  /* ---------- gantt ---------- */
  function span(t) {
    const s = t.start ? dateOf(t.start) : null, e = t.end ? dateOf(t.end) : t.due ? dateOf(t.due) : null;
    if (s && e) return s <= e ? { s, e, fade: "" } : { s: e, e: s, fade: "" };
    if (s) return { s, e: s, fade: "r" };
    if (e) return { s: e, e, fade: "l" };
    return null;
  }
  const PRIO_COLOR = p => (p >= 4 ? "var(--p1)" : p === 3 ? "var(--p2)" : p === 2 ? "var(--p3)" : null);
  /** A Gantt bar's colour: the task's colour, its priority colour, the project's colour, else the accent. */
  function barColor(t, R) { const p = S.projects[t.projectId]; return t.color || PRIO_COLOR(t.priority || 0) || (R.kind === "project" ? R.o.color : p && p.color) || "var(--accent)"; }
  /** The Gantt view's date range {from, to, n}: the view's range or a week back to a month ahead, swapped if reversed, capped at 400 days. */
  function ganttRange(v) {
    const T = today(); let from = (v.range && v.range.from) || addDays(T, -7), to = (v.range && v.range.to) || addDays(T, 30);
    if (to < from) [from, to] = [to, from];
    let n = diffDays(from, to) + 1; if (n > 400) { n = 400; to = addDays(from, 399); }
    return { from, to, n };
  }
  /** The Gantt rows: dated tasks with their subtasks nested under them (depth), sorted by start; undated tasks listed separately. */
  function ganttRows(R, v, tasks) {
    const shown = tasks.filter(fCompile(v.filter, R.o.includeNulls).test).filter(t => t.status !== "archived" || !t.cancelled);
    let dated = shown.filter(span), undated = shown.filter(t => !span(t));
    const ids = new Set(dated.map(t => t.id));
    const kidsOf = t => (t.relations || []).filter(r => r.kind === "subtask" && ids.has(r.taskId) && r.taskId !== t.id).map(r => S.tasks[r.taskId]).filter(Boolean);
    // An undated parent whose subtasks have dates still heads their group, with a summary bar over the subtasks' span.
    const undatedParents = undated.filter(t => kidsOf(t).length);
    if (undatedParents.length) { undatedParents.forEach(t => ids.add(t.id)); dated = dated.concat(undatedParents); undated = undated.filter(t => !ids.has(t.id)); }
    const child = new Set(); dated.forEach(t => kidsOf(t).forEach(k => child.add(k.id)));
    const startOf = t => (span(t) || extent(t) || { s: "9999-12-31" }).s;
    const order = (a, b) => startOf(a).localeCompare(startOf(b)) || (a.createdAt || 0) - (b.createdAt || 0);
    const rows = [], seen = new Set();
    const hide = t => { if (seen.has(t.id)) return; seen.add(t.id); kidsOf(t).forEach(hide); };
    const extent = (t, vis = new Set()) => { if (vis.has(t.id)) return null; vis.add(t.id); let s = span(t); s = s && { s: s.s, e: s.e }; kidsOf(t).forEach(k => { const x = extent(k, vis); if (x) s = s ? { s: x.s < s.s ? x.s : s.s, e: x.e > s.e ? x.e : s.e } : x; }); return s; };
    const walk = (t, depth) => {
      if (seen.has(t.id)) return; seen.add(t.id);
      const kids = kidsOf(t).filter(k => !seen.has(k.id)).sort(order);
      const key = `g-${v.id}-${t.id}`, open = S.ui.expanded[key] !== false;
      rows.push({ t, depth, group: kids.length > 0, key, open, ext: kids.length ? extent(t) : null });
      kids.forEach(k => (open ? walk(k, depth + 1) : hide(k)));
    };
    dated.filter(t => !child.has(t.id)).sort(order).forEach(t => walk(t, 0));
    dated.filter(t => !seen.has(t.id)).sort(order).forEach(t => walk(t, 0)); // cycles
    return { rows, undated };
  }
  /** Mindwtr Timeline: a project with a start or due date gets its own span; a missing end reaches to its tasks' earliest start / latest due. */
  function projectSpan(p, tasks) {
    const ps = p.start ? dateOf(p.start) : null, pe = p.due ? dateOf(p.due) : null; if (!ps && !pe) return null;
    const ts = (tasks || all().filter(t => t.projectId === p.id)).map(span).filter(Boolean);
    let s = ps || (ts.length ? ts.map(x => x.s).sort()[0] : pe), e = pe || (ts.length ? ts.map(x => x.e).sort().pop() : ps);
    if (s > e) [s, e] = [e, s];
    return { s, e, own: !!(ps && pe) };
  }
  /** A project's bar on the timeline at its span (or an off-screen marker with the start date when outside the range). */
  function projBarHTML(p, sp, pos, cls = "") {
    const g = pos(sp.s, sp.e);
    if (!g.visible) return `<span class="g-off ${g.a < 0 ? "l" : "r"}">${g.a < 0 ? "◂" : "▸"} ${esc(fmtDate(sp.s))}</span>`;
    return `<div class="g-pbar ${cls}" data-gpbar="${esc(p.id)}" style="left:${g.left}px;width:${g.width}px;--bc:${esc(p.color || areaColor(p.areaId) || "var(--accent)")}" title="${esc(p.name)} · ${esc(fmtDate(sp.s))}${sp.e !== sp.s ? " → " + esc(fmtDate(sp.e)) : ""}${sp.own ? "" : " (span inferred from its tasks)"}"><span class="g-lbl">${esc(p.name)}</span></div>`;
  }
  /** The Gantt view: day and month header, weekend and today marks, bars with move / resize handles and dependency arrows, the undated list and the range controls. */
  function ganttHTML(R, v, tasks) {
    const T = today(), { from, to, n } = ganttRange(v);
    const { rows, undated } = ganttRows(R, v, tasks);
    const W = n * DW, idx = {};
    let days = "", months = "", m0 = null, mStart = 0;
    for (let i = 0; i < n; i++) {
      const d = addDays(from, i), dt = parseYmd(d), wk = dt.getDay() === 0 || dt.getDay() === 6;
      days += `<div class="g-day ${wk ? "wk" : ""} ${d === T ? "today" : ""}" style="left:${i * DW}px">${dt.getDate()}</div>`;
      const mk = d.slice(0, 7);
      if (mk !== m0 || i === n - 1) {
        const endI = mk !== m0 ? i : i + 1;
        if (m0) months += `<div class="g-month" style="left:${mStart * DW}px;width:${(endI - mStart) * DW}px">${esc(parseYmd(m0 + "-01").toLocaleDateString(undefined, { month: "short", year: "numeric" }))}</div>`;
        if (mk !== m0) { m0 = mk; mStart = i; if (i === n - 1) months += `<div class="g-month" style="left:${i * DW}px;width:${DW}px"></div>`; }
      }
    }
    const pos = (s, e) => { const a = diffDays(from, s), b = diffDays(from, e); return { a, b, left: a * DW, width: (b - a + 1) * DW, visible: b >= 0 && a <= n - 1 }; };
    let body = "";
    rows.forEach((r, i) => {
      idx[r.t.id] = i;
      const t = r.t, sp = span(t), done = isDoneStatus(t), pct = done ? 100 : t.percent || 0;
      let bar = "";
      if (r.group && r.ext) {
        const g = pos(r.ext.s, r.ext.e);
        if (g.visible) bar = `<div class="g-sum" style="left:${g.left}px;width:${g.width}px;--bc:${esc(barColor(t, R))}" title="${esc(t.title)} · ${esc(fmtDate(r.ext.s))} → ${esc(fmtDate(r.ext.e))}" data-gsum="${t.id}"></div>`;
      } else {
        const g = pos(sp.s, sp.e);
        if (g.visible) bar = `<div class="g-bar ${sp.fade ? "fade-" + sp.fade : ""} ${done ? "done" : ""}" data-gbar="${t.id}" style="left:${g.left}px;width:${g.width}px;--bc:${esc(barColor(t, R))}" title="${esc(t.title)} · ${esc(fmtDate(sp.s))}${sp.e !== sp.s ? " → " + esc(fmtDate(sp.e)) : ""}${sp.fade ? " (open-ended)" : ""}. Drag to move, drag the right edge to resize, double-click to open."><i style="width:${pct}%"></i><span class="g-lbl">${esc(t.title)}</span>${R.ro ? "" : `<b class="g-rs" data-grs aria-hidden="true"></b>`}</div>`;
        else bar = `<span class="g-off ${diffDays(from, sp.s) < 0 ? "l" : "r"}">${diffDays(from, sp.s) < 0 ? "◂" : "▸"} ${esc(fmtDate(sp.s))}</span>`;
      }
      body += `<div class="g-row ${r.group ? "g-group" : ""}"><div class="g-name" style="padding-left:${8 + r.depth * 14}px">${r.group ? `<button class="twisty ${r.open ? "open" : ""}" data-act="pj-twist" data-v="${esc(r.key)}" aria-label="Toggle subtasks">${ic("arrowr")}</button>` : ""}<button class="g-open ${done ? "is-done" : ""}" data-act="open" data-id="${t.id}" title="${esc(t.title)}">${esc(t.title) || "Untitled"}</button></div><div class="g-track" style="width:${W}px">${bar}</div></div>`;
    });
    // relation arrows (precedes / blocking) as elbow lines
    let paths = "";
    rows.forEach(r => (r.t.relations || []).forEach(rel => {
      if (rel.kind !== "precedes" && rel.kind !== "blocking") return;
      const j = idx[rel.taskId]; if (j == null) return;
      const A = rows[idx[r.t.id]], B = rows[j];
      const sa = A.group && A.ext ? A.ext : span(A.t), sb = B.group && B.ext ? B.ext : span(B.t);
      const x1 = (diffDays(from, sa.e) + 1) * DW, y1 = idx[r.t.id] * RH + RH / 2, x2 = diffDays(from, sb.s) * DW, y2 = j * RH + RH / 2;
      const mx = x1 + 8;
      paths += `<path d="M${x1} ${y1} H${mx} V${y2} H${Math.max(x2 - 1, mx - 6)}" class="g-arrow ${rel.kind}" marker-end="url(#gah-${esc(v.id)})"><title>${esc(Engine.RELATIONS[rel.kind].label)}</title></path>`;
    }));
    const todayI = diffDays(from, T);
    const ctl = `<div class="filters pj-toolbar g-ctl"><label class="lbl">From <input type="date" class="ctl sm" data-act-change="pj-grange" data-v="from" value="${from}"></label><label class="lbl">To <input type="date" class="ctl sm" data-act-change="pj-grange" data-v="to" value="${to}"></label><label class="lbl pj-check"><input type="checkbox" data-act-change="pj-gundated" ${v.showUndated ? "checked" : ""}> Show tasks without dates</label></div>`;
    const psp = R.kind === "project" ? projectSpan(R.o, tasks) : null;
    const prow = psp ? `<div class="g-row g-prow"><div class="g-name"><span class="g-pname" title="${esc(R.o.name)}">${ic("folder")}${esc(R.o.name)}</span></div><div class="g-track" style="width:${W}px">${projBarHTML(R.o, psp, pos)}</div></div>` : "";
    let h = ctl + `<div class="g-wrap"><div class="g-grid" style="width:calc(var(--gn) + ${W}px)">
      <div class="g-head"><div class="g-corner">Task</div><div class="g-scale" style="width:${W}px"><div class="g-months">${months}</div><div class="g-days">${days}</div></div></div>${prow}
      <div class="g-body" style="--dw:${DW}px">${body || `<div class="g-row"><div class="g-name muted">No dated tasks</div><div class="g-track" style="width:${W}px"></div></div>`}
        <svg class="g-arrows" width="${W}" height="${Math.max(1, rows.length) * RH}" aria-hidden="true"><defs><marker id="gah-${esc(v.id)}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" class="g-ah"/></marker></defs>${paths}</svg>
        ${todayI >= 0 && todayI < n ? `<div class="g-today" style="left:calc(var(--gn) + ${todayI * DW + DW / 2}px)" title="Today"></div>` : ""}</div></div></div>`;
    const wd = esc(PT("ix.withoutDates", "Without dates"));
    if (v.showUndated) h += `<div class="group"><div class="group-h">${wd}<span class="n">${undated.length}</span></div>${undated.length ? listHTML(undated.sort(byDefault), { noProject: R.kind === "project" }, wd) : `<p class="muted">Every task here has a date.</p>`}</div>`;
    if (R.kind === "project" && !R.ro) h += `<form class="inline-add" data-form="pj-add-gantt"><input class="ctl" name="t" placeholder="+ Add a task starting today" aria-label="Add a task to the timeline"></form>`;
    return h;
  }
  /** Move (mode "move": start, end and due) or resize (end or due, never before start) task id by days; saves. → whether it changed */
  function ganttApply(id, mode, days) {
    const t = S.tasks[id]; if (!t || !days) return false;
    const patch = {};
    if (mode === "move") ["start", "end", "due"].forEach(k => { if (t[k]) patch[k] = addDays(t[k], days); });
    else {
      const k = t.end ? "end" : t.due ? "due" : null;
      if (k) { let v = addDays(t[k], days); if (t.start && dateOf(v) < dateOf(t.start)) v = dateOf(t.start) + (hasTime(v) ? v.slice(10) : ""); patch[k] = v; }
      else if (t.start) patch.end = addDays(dateOf(t.start), Math.max(0, days));
    }
    if (!Object.keys(patch).length) return false;
    updateTask(id, patch);
    return true;
  }

  /* ---------- cross-project Timeline (Mindwtr): project bars above their dated tasks, today line, day/week/month zoom ---------- */
  const TL_ZOOM = { day: { dw: 30, back: 14, ahead: 75 }, week: { dw: 9, back: 56, ahead: 240 }, month: { dw: 3, back: 150, ahead: 600 } };
  const tlState = () => (S.ui.tl = S.ui.tl || { zoom: "day", center: true });
  /** The Timeline page: projects by area as bars over the zoom's range (day, week or month), their tasks under open projects, today line and zoom buttons. */
  function timelineHTML() {
    const st = tlState(), z = TL_ZOOM[st.zoom] || TL_ZOOM.day, DWZ = z.dw, T = today();
    const from = addDays(T, -z.back), n = z.back + z.ahead + 1, W = n * DWZ;
    const pos = (s, e) => { const a = diffDays(from, s), b = diffDays(from, e); return { a, b, left: a * DWZ, width: Math.max(DWZ, (b - a + 1) * DWZ), visible: b >= 0 && a <= n - 1 }; };
    const open = t => !t.deletedAt && !t.cancelled && !isDoneStatus(t) && t.status !== "reference";
    const live = areaFiltered(all()).filter(open).filter(t => typeof tlStatusOk !== "function" || tlStatusOk(t)); // Timeline status filter (js/views/view-options.js)
    const projs = activeProjects().filter(p => p.status === "active" || p.status === "waiting" || p.status === "someday");
    let scale = "", m0 = null;
    for (let i = 0; i < n; i++) {
      const d = addDays(from, i), dt = parseYmd(d);
      if (d.slice(0, 7) !== m0) { m0 = d.slice(0, 7); scale += `<div class="g-month" style="left:${i * DWZ}px">${esc(dt.toLocaleDateString(undefined, { month: "short", year: "numeric" }))}</div>`; }
      if (st.zoom === "day") scale += `<div class="g-day ${dt.getDay() === 0 || dt.getDay() === 6 ? "wk" : ""} ${d === T ? "today" : ""}" style="left:${i * DWZ}px">${dt.getDate()}</div>`;
      else if (st.zoom === "week" && dt.getDay() === (S.settings.weekStart ?? 1)) scale += `<div class="g-day tl-wk" style="left:${i * DWZ}px">${dt.getDate()}</div>`;
    }
    const taskRow = t => { const sp = span(t); const g = pos(sp.s, sp.e); const p = S.projects[t.projectId];
      const bar = g.visible ? `<div class="g-bar tl-bar ${sp.fade ? "fade-" + sp.fade : ""} ${sp.s === sp.e && sp.fade ? "tl-mark" : ""}" data-tlbar="${esc(t.id)}" data-drag="tl" data-id="${esc(t.id)}" style="left:${g.left}px;width:${g.width}px;--bc:${esc(t.color || (p && (p.color || areaColor(p.areaId))) || areaColor(t.areaId) || "var(--accent)")}" title="${esc(t.title)} · ${esc(fmtDate(sp.s))}${sp.e !== sp.s ? " → " + esc(fmtDate(sp.e)) : ""}"><span class="g-lbl">${esc(t.title)}</span><span class="tl-rs" data-tlrs aria-hidden="true"></span></div>`
        : `<span class="g-off ${g.a < 0 ? "l" : "r"}">${g.a < 0 ? "◂" : "▸"} ${esc(fmtDate(sp.s))}</span>`;
      return `<div class="g-row" data-tlrow="${esc(t.id)}"><div class="g-name" style="padding-left:22px"><button class="g-open" data-act="open" data-id="${esc(t.id)}" data-tlkey="${esc(t.id)}" title="${esc(t.title)}${typeof tlStatusOk === "function" ? " (Alt+Up/Down to reorder)" : ""}">${esc(t.title) || "Untitled"}</button></div><div class="g-track" style="width:${W}px">${bar}</div></div>`; };
    const order = (a, b) => (typeof tlStatusOk === "function" ? (a.order ?? 1e9) - (b.order ?? 1e9) : 0) || span(a).s.localeCompare(span(b).s) || (a.createdAt || 0) - (b.createdAt || 0); // Mindwtr: the Timeline shares the project's manual order
    let body = "", any = false;
    projs.slice().sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name)).forEach(p => {
      const ts = live.filter(t => t.projectId === p.id && span(t)).sort(order); const psp = projectSpan(p, all().filter(t => t.projectId === p.id));
      if (!psp && !ts.length) return; any = true;
      body += `<div class="g-row g-prow" data-tlprow="${esc(p.id)}"><div class="g-name"><button class="g-open g-pname" data-act="nav" data-route="project-${esc(p.id)}" data-tlpkey="${esc(p.id)}" title="${esc(p.name)}">${ic("folder")}${esc(p.name)}</button></div><div class="g-track" style="width:${W}px">${psp ? projBarHTML(p, psp, pos) : ""}</div></div>`;
      body += ts.map(taskRow).join("");
    });
    const loose = live.filter(t => (!t.projectId || !projs.some(p => p.id === t.projectId)) && span(t)).sort(order);
    if (loose.length) { any = true; body += `<div class="g-row g-prow"><div class="g-name"><span class="g-pname muted">${esc(PT("timeline.noProject", "No project"))}</span></div><div class="g-track" style="width:${W}px"></div></div>` + loose.map(taskRow).join(""); }
    const ti = diffDays(from, T);
    const ctl = `<div class="filters pj-toolbar tl-ctl"><span class="seg sm" role="group" aria-label="${esc(PT("timeline.zoom", "Zoom"))}">${[["day", "Day"], ["week", "Week"], ["month", "Month"]].map(([k, l]) => `<button type="button" class="${st.zoom === k ? "on" : ""}" data-act="tl-zoom" data-v="${k}" aria-pressed="${st.zoom === k}">${esc(PT("timeline." + k, l))}</button>`).join("")}</span><button type="button" class="btn sm" data-act="tl-today">${esc(PT("timeline.today", "Today"))}</button>${typeof tlExtraCtlHTML === "function" ? tlExtraCtlHTML() : ""}</div>`;
    if (!any) return ctl + emptyHTML("gantt", PT("timeline.emptyT", "Nothing dated yet"), PT("timeline.empty", "Give a project a start or due date, or give tasks dates, and they show up here."));
    return ctl + `<div class="g-wrap tl-wrap" data-tl data-zoom="${st.zoom}"><div class="g-grid" style="width:calc(var(--gn) + ${W}px)">
      <div class="g-head"><div class="g-corner">${esc(PT("timeline.corner", "Project / task"))}</div><div class="g-scale tl-scale" style="width:${W}px">${scale}</div></div>
      <div class="g-body" style="--dw:${DWZ}px">${body}<div class="g-today" data-x="${ti * DWZ + DWZ / 2}" style="left:calc(var(--gn) + ${ti * DWZ + DWZ / 2}px)" title="Today"></div></div></div></div>`;
  }
  ROUTES.push(route => route === "timeline" ? { kind: "timeline", title: PT("timeline.title", "Timeline"), sub: PT("timeline.sub", "Projects and dated tasks across time. A project's bar runs from its start to its due date."), wide: true, noQuickAdd: true } : null);
  BODY.timeline = () => timelineHTML();
  NAV_EXTRA.push({ group: "more", route: "timeline", label: PT("nav.timeline", "Timeline"), icon: "gantt" });
  ACT["tl-zoom"] = (el, e, c) => { const st = tlState(); st.zoom = c.v; st.center = true; renderBody(); };
  ACT["tl-today"] = () => { tlState().center = true; centerTimeline(true); };
  /** Keep the timeline's scroll position across redraws (bound once), or scroll today into the middle on first show / when forced. */
  function centerTimeline(force) {
    const st = tlState(), w = $("#viewBody [data-tl]"); if (!w) return;
    if (!w.dataset.bound) { w.dataset.bound = 1; w.addEventListener("scroll", () => { st.scroll = w.scrollLeft; }, { passive: true }); }
    if (!st.center && !force) { if (st.scroll != null) w.scrollLeft = st.scroll; return; } // keep the position across re-renders
    const line = w.querySelector(".g-today"); if (!line) return;
    const gn = parseFloat(getComputedStyle(w).getPropertyValue("--gn")) || 180;
    w.scrollLeft = Math.max(0, (+line.dataset.x || 0) - (w.clientWidth - gn) / 2);
    st.center = false; st.scroll = w.scrollLeft;
  }
  AFTER.push(m => { if (m && m.kind === "timeline") centerTimeline(); });

  /* ---------- binding after render (drag & drop) ---------- */
  let sortables = [];
  /** Bind drag-and-drop for the rendered views (Sortable lists and kanban columns with their limits, Gantt bars), dropping the previous bindings. */
  function bindViews() {
    sortables.forEach(s => { try { s.destroy(); } catch (e) {} }); sortables = [];
    $$("[data-pv]").forEach(root => {
      if (root.classList.contains("ro")) return;
      const kind = root.dataset.ok, oid = root.dataset.oid, vid = root.dataset.vid;
      if (window.Sortable && root.classList.contains("pv-kanban")) {
        root.querySelectorAll(".kb-body").forEach(el => {
          sortables.push(window.Sortable.create(el, {
            group: "kb-" + vid, animation: 150, draggable: ".kb-card",
            onStart: () => { S.dragging = true; },
            onMove: evt => { if (evt.from === evt.to) return true; const col = evt.to.closest(".kb-col"); return !(col && col.classList.contains("is-full")) || (toast(I7("t.Thatcolumnisfulllimit", "That column is full (limit {limit}).", { limit: limitOf(kind, oid, vid, evt.to.dataset.bucket) })), false); },
            onEnd: evt => { S.dragging = false; kanbanMove(kind, oid, vid, evt.item.dataset.kbCard, evt.to.dataset.bucket, evt.newDraggableIndex ?? evt.newIndex); renderBody(); },
          }));
        });
      }
      if (root.classList.contains("pv-gantt")) bindGantt(root);
    });
  }
  /** The card limit of a kanban bucket (0 for none), looked up by owner kind, owner id, view id and bucket id. */
  function limitOf(kind, oid, vid, bid) { const o = realOwner(kind, oid); const v = o && o.views.find(x => x.id === vid); const b = v && v.buckets.find(x => x.id === bid); return b ? b.limit : 0; }
  const ganttTap = { id: null, at: 0 };
  /** Gantt bars: double-click opens the task, pointer drag moves or resizes it by whole days (ganttApply), a tap on touch opens it. */
  function bindGantt(root) {
    root.querySelectorAll("[data-gbar]").forEach(bar => {
      bar.addEventListener("dblclick", () => { if (S.openId !== bar.dataset.gbar) openDrawer(bar.dataset.gbar); });
      bar.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        const mode = e.target.closest("[data-grs]") ? "resize" : "move";
        const x0 = e.clientX, left0 = parseFloat(bar.style.left), w0 = parseFloat(bar.style.width);
        let days = 0;
        S.dragging = true; bar.classList.add("dragging");
        try { bar.setPointerCapture(e.pointerId); } catch (err) {}
        const mv = ev => {
          days = Math.round((ev.clientX - x0) / DW);
          if (mode === "move") bar.style.left = left0 + days * DW + "px";
          else { days = Math.max(days, -Math.round(w0 / DW) + 1); bar.style.width = w0 + days * DW + "px"; }
        };
        const up = () => {
          bar.removeEventListener("pointermove", mv); bar.removeEventListener("pointerup", up); bar.removeEventListener("pointercancel", up);
          S.dragging = false; bar.classList.remove("dragging");
          const id = bar.dataset.gbar;
          if (!days) {
            // A click, not a drag: leave the bar in the DOM (a re-render would swallow the browser's dblclick) and detect
            // the double-click here, since the second press may land on a freshly rendered bar.
            const now = Date.now();
            if (ganttTap.id === id && now - ganttTap.at < 450) { ganttTap.id = null; openDrawer(id); } else { ganttTap.id = id; ganttTap.at = now; }
            return;
          }
          ganttTap.id = null;
          if (!ganttApply(id, mode, days)) renderBody();
        };
        bar.addEventListener("pointermove", mv); bar.addEventListener("pointerup", up); bar.addEventListener("pointercancel", up);
        e.preventDefault();
      });
    });
  }
  // HTML5 drag & drop: list rows, kanban cards (when Sortable is absent), sidebar projects
  const dnd = { kind: null, id: null, over: null };
  const clearOver = () => { $$(".pj-over,.pj-over-before,.pj-over-after").forEach(x => x.classList.remove("pj-over", "pj-over-before", "pj-over-after")); };
  /** Where a drop at height y lands among container's items (the dragged one left out): {i, items}. */
  function dropIndex(container, itemSel, y, selfId) {
    const items = [...container.querySelectorAll(itemSel)].filter(x => (x.dataset.dragTask || x.dataset.kbCard) !== selfId);
    let i = 0; for (const it of items) { const r = it.getBoundingClientRect(); if (y > r.top + r.height / 2) i++; else break; }
    return { i, items };
  }
  document.addEventListener("dragstart", e => {
    const row = e.target.closest && e.target.closest(".pj-list [data-drag-task]");
    const card = e.target.closest && e.target.closest(".kb-card[data-kb-card]");
    const proj = e.target.closest && e.target.closest("[data-proj-drag]");
    const pl = e.target.closest && e.target.closest("[data-pjl-drag]");
    const sg = e.target.closest && e.target.closest("[data-sec-drag]");
    if (sg) { dnd.kind = "sec"; dnd.id = sg.dataset.secDrag; S.dragging = true; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dnd.id); } catch (err) {} const g = sg.closest(".pj-sec"); if (g) g.classList.add("pj-dragging"); return; }
    if (pl) { dnd.kind = "pjl"; dnd.id = pl.dataset.pjlDrag; dnd.area = pl.closest("[data-pjl-area]").dataset.pjlArea; S.dragging = true; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dnd.id); } catch (err) {} pl.classList.add("pj-dragging"); return; }
    if (row) { dnd.kind = "row"; dnd.id = row.dataset.dragTask; S.dragging = true; }
    else if (card && !window.Sortable) { dnd.kind = "card"; dnd.id = card.dataset.kbCard; S.dragging = true; }
    else if (proj) { dnd.kind = "proj"; dnd.id = proj.dataset.projDrag; }
    else return;
    try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dnd.id); } catch (err) {}
    (row || card || proj).classList.add("pj-dragging");
  });
  document.addEventListener("dragover", e => {
    if (!dnd.kind) return;
    clearOver();
    if (dnd.kind === "sec") {
      const g = e.target.closest(".pj-list .pj-sec"); const h = g && g.querySelector("[data-sec-head]"); if (!h) return;
      e.preventDefault(); const r = g.getBoundingClientRect(); h.classList.add(e.clientY < r.top + Math.min(r.height, 60) / 2 ? "pj-over-before" : "pj-over-after"); return;
    }
    if (dnd.kind === "row") {
      const list = e.target.closest(".pj-sec-list"); if (!list) return;
      e.preventDefault(); const { i, items } = dropIndex(list, "[data-drag-task]", e.clientY, dnd.id);
      if (items[i]) items[i].classList.add("pj-over-before"); else if (items.length) items[items.length - 1].classList.add("pj-over-after"); else list.classList.add("pj-over");
    } else if (dnd.kind === "card") {
      const body = e.target.closest(".kb-col:not(.kb-new)"); if (!body) return;
      e.preventDefault(); body.classList.add("pj-over");
    } else if (dnd.kind === "pjl") {
      const list = e.target.closest("[data-pjl-area]"); if (!list || list.dataset.pjlArea !== dnd.area) return;
      e.preventDefault(); const items = [...list.querySelectorAll("[data-pjl-drag]")].filter(x => x.dataset.pjlDrag !== dnd.id && !x.hidden);
      let i = 0; for (const it of items) { const r = it.getBoundingClientRect(); if (e.clientY > r.top + r.height / 2) i++; else break; }
      if (items[i]) items[i].classList.add("pj-over-before"); else if (items.length) items[items.length - 1].classList.add("pj-over-after");
    } else if (dnd.kind === "proj") {
      const area = e.target.closest("[data-area-drop]"), proj = e.target.closest("[data-proj-drag]");
      if (area) { e.preventDefault(); area.classList.add("pj-over"); }
      else if (proj && proj.dataset.projDrag !== dnd.id) { e.preventDefault(); proj.classList.add("pj-over"); }
    }
  });
  document.addEventListener("drop", e => {
    if (!dnd.kind) return;
    const k = dnd.kind, id = dnd.id; clearOver();
    if (k === "sec") {
      const g = e.target.closest(".pj-list .pj-sec"); const h = g && g.querySelector("[data-sec-head]"); const root = e.target.closest("[data-pv]"); if (!h || !root) return;
      e.preventDefault(); const p = S.projects[root.dataset.oid]; if (!p) return;
      const r = g.getBoundingClientRect(); const after = !(e.clientY < r.top + Math.min(r.height, 60) / 2);
      const ids = (p.sections || []).map(s => s.id).filter(x => x !== id); let j = ids.indexOf(h.dataset.secHead); if (j < 0) return; if (after) j++;
      sectionsReorder(p.id, id, j);
    } else if (k === "row") {
      const list = e.target.closest(".pj-sec-list"), root = e.target.closest("[data-pv]"); if (!list || !root) return;
      e.preventDefault(); const { i } = dropIndex(list, "[data-drag-task]", e.clientY, id);
      listReorder(root.dataset.oid, root.dataset.vid, id, list.dataset.sec || null, i);
    } else if (k === "card") {
      const col = e.target.closest(".kb-col:not(.kb-new)"), root = e.target.closest("[data-pv]"); if (!col || !root) return;
      e.preventDefault(); const body = col.querySelector(".kb-body"); const { i } = body ? dropIndex(body, ".kb-card", e.clientY, id) : { i: 0 };
      kanbanMove(root.dataset.ok, root.dataset.oid, root.dataset.vid, id, col.dataset.bucket, i);
    } else if (k === "pjl") {
      const list = e.target.closest("[data-pjl-area]"); if (!list || list.dataset.pjlArea !== dnd.area) return;
      e.preventDefault(); const items = [...list.querySelectorAll("[data-pjl-drag]")].filter(x => x.dataset.pjlDrag !== id && !x.hidden);
      let i = 0; for (const it of items) { const r = it.getBoundingClientRect(); if (e.clientY > r.top + r.height / 2) i++; else break; }
      const before = items[i] ? items[i].dataset.pjlDrag : null; const st = pjlStatus(S.projects[id]);
      const vis = Object.values(S.projects).filter(x => !x.deletedAt && pjlStatus(x) === st && (x.areaId && areaById(x.areaId) ? x.areaId : "") === (dnd.area || "")).sort(pjlOrder).map(x => x.id).filter(x => x !== id);
      projectsReorder(id, dnd.area || null, before ? vis.indexOf(before) : vis.length);
    } else if (k === "proj") {
      const area = e.target.closest("[data-area-drop]"), proj = e.target.closest("[data-proj-drag]");
      if (area) { e.preventDefault(); moveProjectToArea(id, area.dataset.areaDrop || null); }
      else if (proj) { e.preventDefault(); nestProject(id, proj.dataset.projDrag); }
    }
  });
  document.addEventListener("dragend", () => {
    const was = dnd.kind; dnd.kind = null; dnd.id = null; clearOver();
    $$(".pj-dragging").forEach(x => x.classList.remove("pj-dragging"));
    if (was === "row" || was === "card" || was === "pjl" || was === "sec") { S.dragging = false; renderBody(); }
  });
  /** Move project pid to area areaId (or out of any area), leaving its parent project; saves and toasts. → whether it moved */
  function moveProjectToArea(pid, areaId) {
    const p = S.projects[pid]; if (!p) return false;
    p.areaId = areaId && areaById(areaId) ? areaId : null; p.parentId = null; saveProject(p);
    toast(p.areaId ? `Moved “${p.name}” to ${areaById(p.areaId).name}` : `Moved “${p.name}” out of its area`);
    return true;
  }
  /** Make project pid a sub-project of parentId (taking the parent's area), refusing a cycle; saves and toasts. → whether it moved */
  function nestProject(pid, parentId) {
    const p = S.projects[pid], parent = S.projects[parentId]; if (!p || !parent) return false;
    if (pid === parentId || projectDescendants(pid).includes(parentId)) { toast("A project can't go inside itself or one of its sub-projects."); return false; }
    p.parentId = parentId; p.areaId = parent.areaId || null; saveProject(p);
    toast(I7("t.isnowasubprojectof", "“{name}” is now a sub-project of “{name2}”", { name: p.name, name2: parent.name }));
    return true;
  }

  /* ---------- popover closing ---------- */
  document.addEventListener("click", e => {
    const u = ui(); if (!u.pop) return;
    if (e.target.closest && (e.target.closest(".pj-pop") || e.target.closest('[data-act="pj-pop"]'))) return;
    u.pop = null; u.confirm = null; scheduleRender();
  });
  document.addEventListener("keydown", e => {
    const u = ui();
    if (e.key === "Escape" && (u.pop || u.rename)) { u.pop = null; u.rename = null; u.confirm = null; scheduleRender(); }
  });

  /* ---------- header & view actions ---------- */
  const withP = fn => (el, ev) => { const r = routeOwner(); if (!r || r.kind !== "project") return; fn(r.o, el, ev); };
  const closePop = () => { const u = ui(); u.pop = null; u.confirm = null; };
  ACT["pj-pop"] = el => { const u = ui(); u.pop = u.pop === el.dataset.v ? null : el.dataset.v; u.confirm = null; scheduleRender(); };
  ACT["pj-back"] = () => { ui().confirm = null; scheduleRender(); };
  ACT["pj-twist"] = el => { const k = el.dataset.v; S.ui.expanded[k] = S.ui.expanded[k] === false; scheduleRender(); };
  ACT["pj-view"] = el => { const r = routeOwner(); if (!r) return; r.o.viewId = el.dataset.v; closePop(); saveOwner(r.kind, r.o); };
  ACT["pj-complete-ask"] = () => { ui().confirm = "pcomplete"; scheduleRender(); };
  ACT["pj-complete"] = withP(p => { closePop(); completeProject(p.id); });
  actLayers("pj-complete");
  ACT["pj-cancel"] = withP(p => { closePop(); cancelProject(p.id); });
  ACT["pj-reactivate"] = withP(p => { closePop(); reactivateProject(p.id); });
  ACT["pj-archive"] = withP(p => { closePop(); archiveProject(p.id, true); toast(I7("t.ArchivedItsreadonlyuntilyouunarchiveit", "Archived “{name}”. It's read-only until you unarchive it.", { name: p.name }), () => archiveProject(p.id, false)); });
  ACT["pj-unarchive"] = withP(p => { closePop(); archiveProject(p.id, false); });
  ACT["pj-dup"] = withP(p => { closePop(); const np = duplicateProject(p.id); if (np) go("project-" + np.id); });
  ACT["pj-focus"] = withP(p => {
    closePop();
    if (!p.focused && Object.values(S.projects).filter(x => !x.deletedAt && x.focused).length >= FOCUS_MAX) { toast(I7("t.YoucanstaruptopriorityprojectsUnstaronef", "You can star up to {FOCUS_MAX} priority projects. Unstar one first.", { FOCUS_MAX: FOCUS_MAX })); scheduleRender(); return; }
    p.focused = !p.focused; saveProject(p);
  });
  ACT["pj-fav"] = withP(p => { closePop(); p.favorite = !p.favorite; saveProject(p); });
  ACT["pj-del-ask"] = withP(p => { closePop(); scheduleRender(); w13b().then(W => W.delProject(p.id)); }); // project-tools.js: one chooser, the setting
  ACT["pj-cols"] = withP(p => { const m = Object.assign({}, lpGet("pjColumns", {})); if (m[p.id]) delete m[p.id]; else m[p.id] = true; lpSet("pjColumns", m); renderBody(); });
  ACT["pjl-menu"] = (el, e, c) => { e.stopPropagation(); const r = el.getBoundingClientRect(); openProjMenu(c.v, r.left, r.bottom); };

  // list
  ACT["pj-flow"] = withP((p, el) => {
    const flow = el.value, prev = p.flow || "parallel";
    if (flow === "per-section" && prev !== "per-section") {
      const secs = p.sections || [], anySet = secs.some(s => s.flow);
      if (!anySet) secs.forEach(s => { s.flow = prev === "seq-section" ? "sequential" : "parallel"; });
    }
    p.flow = flow; el.blur(); saveProject(p);
  });
  ACT["pj-sort"] = el => { const c = ctxOf(el) || ctxOf(null); if (!c) return; const [by, dir] = el.dataset.v.split(":"); c.view.sort = { by, dir }; closePop(); c.save(); };
  ACT["pj-sec-rename"] = el => { ui().rename = "sec:" + el.dataset.v; ui().focus = `[data-form="pj-sec-name"][data-v="${el.dataset.v}"] input`; scheduleRender(); };
  ACT["form:pj-sec-name"] = form => {
    const p = (routeOwner() || {}).o; const s = p && (p.sections || []).find(x => x.id === form.dataset.v);
    const name = form.name.value.trim(); ui().rename = null;
    if (s && name) { s.title = name; s.name = name; saveProject(p); }
    form.querySelector("input").blur(); scheduleRender();
  };
  ACT["pj-sec-flow"] = withP((p, el) => { const s = (p.sections || []).find(x => x.id === el.dataset.v); if (!s || p.status === "archived") return; s.flow = s.flow === "sequential" ? "parallel" : "sequential"; saveProject(p); });
  /** Move a section to a new index in its project (Mindwtr: drag the grip, or Move up/down). */
  function sectionsReorder(pid, sid, index) {
    const p = S.projects[pid]; if (!p || p.status === "archived") return false;
    const a = p.sections || [], i = a.findIndex(s => s.id === sid); if (i < 0) return false;
    const j = Math.max(0, Math.min(index, a.length - 1)); if (i === j) return false;
    const [s] = a.splice(i, 1); a.splice(j, 0, s); saveProject(p); return true;
  }
  ACT["pj-sec-move"] = withP((p, el) => {
    const i = (p.sections || []).findIndex(s => s.id === el.dataset.v);
    if (sectionsReorder(p.id, el.dataset.v, i + (+el.dataset.d))) focusLater(`[data-act="pj-sec-move"][data-v="${el.dataset.v}"][data-d="${el.dataset.d}"]:not([disabled])`);
  });
  ACT["pj-sec-del-ask"] = el => { ui().confirm = "secdel:" + el.dataset.v; scheduleRender(); };
  ACT["pj-sec-del"] = withP((p, el) => {
    const id = el.dataset.v; ui().confirm = null;
    p.sections = (p.sections || []).filter(s => s.id !== id); saveProject(p);
    all().filter(t => t.projectId === p.id && t.sectionId === id).forEach(t => { t.sectionId = null; saveTask(t); });
  });
  ACT["pj-sec-add"] = el => { const u = ui(); const k = el.dataset.v || "__none"; u.secAdd = u.secAdd === k ? null : k; if (u.secAdd) { u.focus = `[data-form="pj-sec-add"][data-v="${el.dataset.v || ""}"] input`; S.ui.expanded[el.dataset.v ? "sec-" + el.dataset.v : "sec-none-" + ((routeOwner() || {}).o || {}).id] = true; } scheduleRender(); };
  ACT["form:pj-sec-add"] = form => {
    const p = (routeOwner() || {}).o; const text = form.t.value; if (!p || p.status === "archived" || !text.trim()) return;
    const sid = form.dataset.v && (p.sections || []).some(s => s.id === form.dataset.v) ? form.dataset.v : null;
    const t = quickAdd(text, { projectId: p.id, sectionId: sid, status: "next" });
    if (t && t.projectId === p.id && (t.sectionId || null) !== sid) updateTask(t.id, { sectionId: sid });
    form.t.value = ""; focusLater(`[data-form="pj-sec-add"][data-v="${form.dataset.v || ""}"] input`);
  };
  ACT["pj-tag-filter"] = (el, e, c) => { const f = pjl(); f.tag = c.v; f.status = "active"; go("projects"); };
  ACT["form:pj-add-sec"] = form => {
    const p = (routeOwner() || {}).o; const name = form.name.value.trim(); if (!p || !name || p.status === "archived") return;
    p.sections = p.sections || [];
    const s = { id: newId(), title: name, name }; if (p.flow === "per-section") s.flow = "parallel";
    p.sections.push(s); saveProject(p); form.name.value = "";
    focusLater('[data-form="pj-add-sec"] input');
  };

  // kanban
  ACT["pj-b-rename"] = el => { const u = ui(); u.pop = null; u.rename = "b:" + el.dataset.v; u.focus = `[data-form="pj-b-name"][data-v="${el.dataset.v}"] input`; scheduleRender(); };
  ACT["form:pj-b-name"] = form => { const name = form.name.value.trim(); ui().rename = null; form.querySelector("input").blur(); bucketAction(form, (c, b) => { if (name) b.name = name; }); scheduleRender(); };
  ACT["form:pj-b-limit"] = form => { const n = Math.max(0, parseInt(form.limit.value, 10) || 0); form.limit.blur(); closePop(); bucketAction(form, (c, b) => { b.limit = n; }); };
  ACT["pj-b-done"] = el => { closePop(); bucketAction(el, (c, b) => { c.view.doneBucket = c.view.doneBucket === b.id ? null : b.id; }); };
  ACT["pj-b-default"] = el => { closePop(); bucketAction(el, (c, b) => { c.view.defaultBucket = b.id; }); };
  ACT["pj-b-collapse"] = el => { closePop(); bucketAction(el, (c, b) => { b.collapsed = !b.collapsed; }); };
  ACT["pj-b-move"] = el => { closePop(); bucketAction(el, (c, b) => { const a = c.view.buckets, i = a.indexOf(b), j = i + (+el.dataset.d); if (j < 0 || j >= a.length) return; a.splice(i, 1); a.splice(j, 0, b); }); };
  ACT["pj-b-del-ask"] = el => { ui().confirm = "bdel:" + el.dataset.v; scheduleRender(); };
  ACT["pj-b-del"] = el => { closePop(); bucketAction(el, deleteBucket); };
  ACT["form:pj-add-card"] = form => {
    const c = ctxOf(form); const text = form.t.value; if (!c || c.ro || c.kind !== "project" || !text.trim()) return;
    const v = c.view, bid = form.dataset.v;
    if (secCols(c, v)) { // section columns: the new task goes into that section
      const sid = bid.replace(/^sec:/, "") || null; const n = (kanbanGroups(c, v, ownerTasks(c.kind, c.o))[bid] || []).length;
      const t = quickAdd(text, { projectId: c.o.id, sectionId: sid, status: "next", pos: { [v.id]: n } }, { silent: true });
      if (t && !Array.isArray(t) && S.tasks[t.id] && (t.sectionId || null) !== sid) updateTask(t.id, { sectionId: sid });
      form.t.value = ""; focusLater(`[data-form="pj-add-card"][data-v="${bid}"] input`); return;
    }
    const b = v.buckets.find(x => x.id === bid); if (!b) return;
    const n = kanbanGroups(c, v, ownerTasks(c.kind, c.o))[bid].length;
    if (b.limit > 0 && n >= b.limit) { toast(I7("t.Thatcolumnisfulllimit", "That column is full (limit {limit}).", { limit: b.limit })); return; }
    const isDone = v.doneBucket === bid;
    quickAdd(text, Object.assign({ projectId: c.o.id, status: isDone ? "done" : "next", buckets: { [v.id]: bid }, pos: { [v.id]: n } }, isDone ? { completedAt: Date.now(), percent: 100 } : {}), { silent: true });
    form.t.value = ""; focusLater(`[data-form="pj-add-card"][data-v="${bid}"] input`);
  };
  ACT["pj-kb-src"] = el => { const c = ctxOf(el); if (!c || c.ro || c.kind !== "project") return; if (el.dataset.v === "sections") c.view.bucketMode = "sections"; else if (c.view.bucketMode === "sections") delete c.view.bucketMode; c.save(); scheduleRender(); };
  ACT["form:pj-add-col"] = form => {
    const c = ctxOf(form); const name = form.name.value.trim(); if (!c || c.ro || !name) return;
    c.view.buckets = c.view.buckets || []; c.view.buckets.push({ id: newId(), name, limit: 0 });
    if (!c.view.defaultBucket) c.view.defaultBucket = c.view.buckets[0].id;
    form.name.value = ""; c.save(); focusLater('[data-form="pj-add-col"] input');
  };

  // table
  ACT["pj-tsort"] = (el, ev) => {
    const c = ctxOf(el); if (!c) return; const col = el.dataset.v; let s = tableSort(c.view);
    const multi = ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey);
    const i = s.findIndex(x => x[0] === col);
    if (multi) { if (i >= 0) s[i] = [col, s[i][1] === "asc" ? "desc" : "asc"]; else s.push([col, "asc"]); }
    else s = i >= 0 && s.length === 1 ? [[col, s[0][1] === "asc" ? "desc" : "asc"]] : [[col, "asc"]];
    c.view.sort = s; c.save();
  };
  ACT["pj-tsort-clear"] = el => { const c = ctxOf(el); if (!c) return; c.view.sort = []; c.save(); };
  ACT["pj-tcol"] = el => {
    const c = ctxOf(el) || ctxOf(null); if (!c) return;
    let cols = (Array.isArray(c.view.cols) && c.view.cols.length ? c.view.cols : DEFAULT_COLS).slice();
    const k = el.dataset.v;
    if (el.checked && !cols.includes(k)) { const order = Object.keys(TCOLS); cols.push(k); cols.sort((a, b) => order.indexOf(a) - order.indexOf(b)); }
    if (!el.checked) cols = cols.filter(x => x !== k);
    if (!cols.length) cols = ["title"];
    c.view.cols = cols; c.save();
  };
  ACT["form:pj-add-row"] = form => { const c = ctxOf(form); const text = form.t.value; if (!c || c.ro || c.kind !== "project" || !text.trim()) return; quickAdd(text, { projectId: c.o.id, status: "next" }); form.t.value = ""; focusLater('[data-form="pj-add-row"] input'); };

  // gantt
  ACT["pj-grange"] = el => { const c = ctxOf(el); if (!c || !el.value) return; const r = ganttRange(c.view); c.view.range = { from: r.from, to: r.to, [el.dataset.v]: el.value }; el.blur(); c.save(); };
  ACT["pj-gundated"] = el => { const c = ctxOf(el); if (!c) return; c.view.showUndated = el.checked; c.save(); };
  ACT["form:pj-add-gantt"] = form => { const c = ctxOf(form); const text = form.t.value; if (!c || c.ro || c.kind !== "project" || !text.trim()) return; quickAdd(text, { projectId: c.o.id, status: "next", start: today(), end: today() }); form.t.value = ""; focusLater('[data-form="pj-add-gantt"] input'); };

  // saved filter header
  const withF = fn => el => { const r = routeOwner(); if (!r || r.kind !== "filter") return; fn(r.o, el); };
  ACT["pj-f-fav"] = withF(f => { f.favorite = !f.favorite; saveSettings(); });
  ACT["pj-f-home"] = withF(f => { S.settings.homeRoute = "filter-" + f.id; saveSettings(); toast(I7("t.isnowyourhomeview", "“{name}” is now your home view", { name: f.name })); });
  ACT["pj-f-del"] = withF(f => {
    const u = ui(); if (u.confirm !== "fdel") { u.confirm = "fdel"; scheduleRender(); return; }
    u.confirm = null; deleteFilter(f.id);
  });
  /** Delete saved filter id (the home route falls back to Focus), toast, and leave its page if it is open. */
  function deleteFilter(id) {
    const f = filterById(id); if (!f) return;
    S.settings.filters = S.settings.filters.filter(x => x.id !== id);
    if (S.settings.homeRoute === "filter-" + id) S.settings.homeRoute = "focus";
    saveSettings(); toast(I7("t.Deletedfilter", "Deleted filter “{name}”", { name: f.name }));
    if (S.route === "filter-" + id) go(S.settings.homeRoute || "focus");
  }

  /* ---------- manage views modal ---------- */
  function viewsModalHTML() {
    const c = ctxOf(null); if (!c) return "";
    const o = c.o, errs = ui().addViewErr || "";
    return `<div class="pj-modal"><h2>Views</h2><p class="sub">Each view shows ${c.kind === "project" ? "this project's" : "this filter's"} tasks its own way. A view filter limits which tasks appear in it.</p>
      <div class="pj-vlist">${o.views.map((v, i) => `<div class="pj-vrow" data-vrow="${esc(v.id)}"><span class="pj-vkind">${ic(v.kind)}${esc((KINDS.find(k => k[0] === v.kind) || [0, v.kind])[1])}</span>
        <input class="ctl sm" data-act-change="pj-v-title" data-v="${esc(v.id)}" value="${esc(v.title || "")}" aria-label="View title">
        <span class="pj-vf"><input class="ctl sm mono" data-act-change="pj-v-filter" data-pj-validate data-v="${esc(v.id)}" value="${esc(v.filter || "")}" placeholder="Filter, e.g. done = false" aria-label="View filter"><span class="pj-err">${esc((fValidate(v.filter)[0]) || "")}</span></span>
        <span class="pj-vbtns"><button class="icon-btn sm" data-act="pj-v-move" data-v="${esc(v.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="Move up" title="Move up">${ic("arrowr", "i up")}</button><button class="icon-btn sm" data-act="pj-v-move" data-v="${esc(v.id)}" data-d="1" ${i === o.views.length - 1 ? "disabled" : ""} aria-label="Move down" title="Move down">${ic("arrowd")}</button><button class="icon-btn sm" data-act="pj-v-dup" data-v="${esc(v.id)}" aria-label="${esc(LX("w12u.dupView", "Duplicate view"))}" title="${esc(LX("w12u.dupView", "Duplicate view"))}">${ic("copy")}</button><button class="icon-btn sm" data-act="pj-v-del" data-v="${esc(v.id)}" ${o.views.length <= 1 ? "disabled title=\"A project needs at least one view\"" : `title="Delete view"`} aria-label="Delete view">${ic("trash")}</button></span></div>`).join("")}</div>
      <form class="stack pj-addview" data-form="pj-add-view"><h3>Add a view</h3><div class="hstack"><input class="ctl" name="title" placeholder="Title" aria-label="View title" required><select class="ctl" name="kind" aria-label="View type">${KINDS.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
        <input class="ctl mono" name="filter" data-pj-validate placeholder="Optional filter, e.g. priority >= 3 && done = false" aria-label="Filter"><span class="pj-err">${esc(errs)}</span>
        <div class="row-btns"><button class="btn primary">Add view</button><button type="button" class="btn" data-act="close-modal">Done</button></div></form></div>`;
  }
  const reViews = () => openModal(viewsModalHTML());
  ACT["pj-views"] = () => { closePop(); ui().addViewErr = ""; scheduleRender(); reViews(); };
  function viewById(id) { const c = ctxOf(null); return c && { c, v: c.o.views.find(x => x.id === id) }; }
  ACT["pj-v-title"] = el => { const r = viewById(el.dataset.v); if (!r || !r.v) return; r.v.title = el.value.trim() || r.v.title; r.c.save(); };
  ACT["pj-v-filter"] = el => { const r = viewById(el.dataset.v); if (!r || !r.v) return; const errs = fValidate(el.value); const out = el.parentNode.querySelector(".pj-err"); if (out) out.textContent = errs[0] || ""; if (errs.length) return; r.v.filter = el.value.trim(); r.c.save(); };
  ACT["pj-v-move"] = el => { const r = viewById(el.dataset.v); if (!r || !r.v) return; const a = r.c.o.views, i = a.indexOf(r.v), j = i + (+el.dataset.d); if (j < 0 || j >= a.length) return; a.splice(i, 1); a.splice(j, 0, r.v); r.c.save(); reViews(); };
  ACT["pj-v-del"] = el => { const r = viewById(el.dataset.v); if (!r || !r.v) return; const o = r.c.o; if (o.views.length <= 1) { toast("Keep at least one view."); return; } o.views = o.views.filter(x => x !== r.v); if (o.viewId === r.v.id) o.viewId = o.views[0].id; r.c.save(); reViews(); };
  /* Duplicate a view (AppFlowy grid.settings.duplicateView; wave 12): a copy of its layout, filter, sorts,
     columns and settings right after it; kanban cards keep their columns in the copy. */
  ACT["pj-v-dup"] = el => {
    const r = viewById(el.dataset.v); if (!r || !r.v) return;
    const a = r.c.o.views; const nv = JSON.parse(JSON.stringify(r.v)); nv.id = newId();
    nv.title = LX("w12u.viewCopy", "{title} (copy)", { title: r.v.title || (KINDS.find(k => k[0] === r.v.kind) || [0, "View"])[1] });
    a.splice(a.indexOf(r.v) + 1, 0, nv); r.c.o.viewId = nv.id;
    all().forEach(t => { // kanban columns and manual order follow into the copy
      const b = t.buckets && t.buckets[r.v.id], p = t.pos && t.pos[r.v.id]; if (b == null && p == null) return;
      if (b != null) t.buckets = Object.assign({}, t.buckets, { [nv.id]: b }); if (p != null) t.pos = Object.assign({}, t.pos, { [nv.id]: p }); saveTask(t);
    });
    r.c.save(); reViews();
  };
  /** A new view object of kind with a title and filter (list: not done; kanban: To-Do / Doing / Done buckets; table: default columns; gantt: default range). */
  function makeView(title, kind, filter) {
    const v = { id: newId(), kind, title: title || (KINDS.find(k => k[0] === kind) || [0, "View"])[1] };
    if (filter) v.filter = filter; else if (kind === "list") v.filter = "done = false";
    if (kind === "kanban") { const b = [{ id: newId(), name: "To-Do", limit: 0 }, { id: newId(), name: "Doing", limit: 0 }, { id: newId(), name: "Done", limit: 0 }]; Object.assign(v, { buckets: b, doneBucket: b[2].id, defaultBucket: b[0].id }); }
    if (kind === "table") v.cols = DEFAULT_COLS.slice();
    if (kind === "gantt") v.showUndated = false;
    return v;
  }
  ACT["form:pj-add-view"] = form => {
    const c = ctxOf(null); if (!c) return;
    const filter = form.filter.value.trim(), errs = fValidate(filter);
    if (errs.length) { ui().addViewErr = errs[0]; const out = form.querySelector(".pj-err"); if (out) out.textContent = errs[0]; return; }
    const v = makeView(form.title.value.trim(), form.kind.value, filter);
    c.o.views.push(v); c.o.viewId = v.id; ui().addViewErr = ""; c.save(); reViews();
  };

  /* ---------- project modal ---------- */
  const swatches = (cur, name = "color") => `<div class="pj-swatches" role="radiogroup" aria-label="Colour">${PALETTE.map(c => `<label class="pj-sw" title="${c}"><input type="radio" name="${name}" value="${c}" ${cur === c ? "checked" : ""}><span style="background:${c}"></span></label>`).join("")}</div>`;
  /** The new / edit project dialog: name, colour, area, parent, status, flow, dates, review, identifier, notes and favourite (preset fills a new one). */
  function projectModalHTML(p, preset = {}) {
    const isNew = !p; p = p || Object.assign({ name: "", color: PALETTE.find(c => !Object.values(S.projects).some(x => x.color === c)) || PALETTE[0], areaId: null, parentId: null, notes: "", status: "active", flow: "parallel", reviewAt: null, start: null, due: null, identifier: "", favorite: false }, preset);
    const banned = isNew ? [] : [p.id, ...projectDescendants(p.id)];
    const parents = Object.values(S.projects).filter(x => !x.deletedAt && !banned.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
    const areas = visibleAreas();
    const st = ["active", "waiting", "someday"].includes(p.status) ? p.status : "active";
    return `<div class="pj-modal"><h2>${isNew ? "New project" : "Edit project"}</h2>
      <form class="stack" data-form="pj-project" data-id="${isNew ? "" : esc(p.id)}" autocomplete="off">
        <label class="lbl">Name<input class="ctl" name="name" value="${esc(p.name)}" required maxlength="250"></label>
        <div class="pj-grid2"><label class="lbl">Parent project<select class="ctl" name="parentId"><option value="">None (top level)</option>${parents.map(x => `<option value="${esc(x.id)}" ${p.parentId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
        <label class="lbl">Area<select class="ctl" name="areaId" data-act-change="pj-area-sel"><option value="">No area</option>${areas.map(a => `<option value="${esc(a.id)}" ${p.areaId === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}<option value="__new">+ New area…</option></select><input class="ctl" name="newArea" placeholder="New area name" hidden aria-label="New area name"></label></div>
        <div class="lbl">Colour${swatches(p.inheritColor ? "" : p.color).replace('<div class="pj-swatches" role="radiogroup" aria-label="Colour">', `<div class="pj-swatches" role="radiogroup" aria-label="Colour"><label class="pj-sw pj-sw-area" title="${esc(PT("projects.useAreaColour", "Use the area's colour"))}"><input type="radio" name="color" value="__area" ${p.inheritColor ? "checked" : ""}><span>${esc(PT("projects.areaColourShort", "Area"))}</span></label>`)}</div>
        <div class="pj-grid2"><label class="lbl">Identifier<input class="ctl mono" name="identifier" value="${esc(p.identifier || "")}" maxlength="10" placeholder="e.g. MOVE" data-pj-upper><span class="pj-err" data-err="identifier"></span></label>
        <label class="lbl">Status<select class="ctl" name="status">${[["active", "Active"], ["waiting", "Waiting"], ["someday", "Someday"]].map(([k, l]) => `<option value="${k}" ${st === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
        <label class="lbl">${esc(I7("flowLbl", "Flow"))}<select class="ctl" name="flow">${FLOWS_().map(([k, l]) => `<option value="${k}" ${(p.flow || "parallel") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
        <div class="pj-grid3"><label class="lbl">Start<input class="ctl" type="date" name="start" value="${esc(p.start ? dateOf(p.start) : "")}"></label><label class="lbl">Due<input class="ctl" type="date" name="due" value="${esc(p.due ? dateOf(p.due) : "")}"></label><label class="lbl">Review on<input class="ctl" type="date" name="reviewAt" value="${esc(p.reviewAt ? dateOf(p.reviewAt) : "")}"></label></div>${typeof reviewEveryFieldHTML === "function" ? reviewEveryFieldHTML(p) : ""}
        <label class="lbl">${esc(PT("projects.tagsField", "Tags"))}<input class="ctl" name="tags" value="${esc(projTags(p).join(", "))}" placeholder="${esc(PT("projects.tagsPh", "e.g. client, q3 (comma separated)"))}" list="pjTagList" autocomplete="off"><datalist id="pjTagList">${[...new Set(Object.values(S.projects).flatMap(projTags).concat(allTags()))].sort().map(x => `<option value="${esc(x)}">`).join("")}</datalist></label>
        <label class="lbl">Support notes<textarea class="ctl" name="notes" rows="4" placeholder="Planning notes and reference material (markdown)">${esc(p.notes || "")}</textarea></label>
        <label class="pj-check"><input type="checkbox" name="favorite" ${p.favorite ? "checked" : ""}> Favourite (shown at the top of the sidebar)</label>
        <div class="row-btns"><button class="btn primary">${isNew ? "Create project" : "Save"}</button><button type="button" class="btn" data-act="close-modal">Cancel</button></div>
      </form></div>`;
  }
  ACT["new-project"] = el => { const pre = {}; if (el && el.dataset && el.dataset.parent && S.projects[el.dataset.parent]) { pre.parentId = el.dataset.parent; pre.areaId = S.projects[el.dataset.parent].areaId || null; } if (el && el.dataset && el.dataset.area) pre.areaId = el.dataset.area; closePop(); openModal(projectModalHTML(null, pre)); focusModal(); };
  ACT["edit-project"] = el => { const id = (el && el.dataset && el.dataset.id) || (routeOwner() || {}).o?.id; const p = S.projects[id]; if (!p) return; closePop(); openModal(projectModalHTML(p)); focusModal(); };
  ACT["pj-area-sel"] = el => { const inp = el.parentNode.querySelector('[name="newArea"]'); if (inp) { inp.hidden = el.value !== "__new"; if (!inp.hidden) inp.focus(); } };
  function focusModal() { setTimeout(() => { const el = $("#modalWrap input:not([type=radio]):not([type=checkbox]):not([hidden])"); if (el) el.focus(); }, 30); }
  /** Why a project identifier is refused (not 1–10 capital letters or digits, or used by another project, Trash included); "" when it is fine. */
  function identifierError(ident, selfId) {
    if (!ident) return "";
    if (!/^[A-Z0-9]{1,10}$/.test(ident)) return "Use up to 10 capital letters or digits.";
    const clash = Object.values(S.projects).find(x => x.id !== selfId && (x.identifier || "").toUpperCase() === ident);
    return clash ? `“${clash.name}”${clash.deletedAt ? " (in Trash)" : ""} already uses ${ident}.` : "";
  }
  // Layers "act:form:pj-project" (CONTRACT.md section 5)
  ACT["form:pj-project"] = function () { return Layers.run("act:form:pj-project", pjFormSave, arguments, this); };
  /** Save the project dialog: validates name and identifier, creates or updates the project (status, flow, dates, area / parent, identifier), closes and opens it. */
  const pjFormSave = form => {
    const id = form.dataset.id, p = id ? S.projects[id] : null;
    const name = form.name.value.trim(); if (!name) { form.name.focus(); return; }
    const ident = form.identifier.value.trim().toUpperCase();
    const err = identifierError(ident, id);
    const errEl = form.querySelector('[data-err="identifier"]');
    if (err) { if (errEl) errEl.textContent = err; form.identifier.focus(); return; }
    let areaId = form.areaId.value || null;
    if (areaId === "__new") { const n = form.newArea.value.trim(); if (!n) { form.newArea.hidden = false; form.newArea.focus(); return; } const a = { id: newId(), name: n, color: null }; S.settings.areas = (S.settings.areas || []).concat(a); saveSettings(); areaId = a.id; }
    let parentId = form.parentId.value || null;
    if (p && parentId && (parentId === p.id || projectDescendants(p.id).includes(parentId))) parentId = p.parentId || null;
    const colorEl = form.querySelector('[name="color"]:checked');
    const inherit = !!(colorEl && colorEl.value === "__area"); // Mindwtr "Use Area colour": follows the area's colour from now on
    const fields = { name, parentId, areaId, inheritColor: inherit, color: inherit ? (areaColor(areaId) || (p && p.color) || PALETTE[0]) : colorEl ? colorEl.value : (p ? p.color : undefined), identifier: ident, notes: p ? EditMerge.rebase(form.notes.defaultValue, form.notes.value, p.notes || "") : form.notes.value /* the notes as shown when the dialog opened, rebased on the stored ones: a sync meanwhile keeps its blocks (js/sync/edit-merge.js) */, flow: form.flow.value, start: form.start.value || null, due: form.due.value || null, reviewAt: form.reviewAt.value || null, ...(typeof reviewEveryFromForm === "function" ? reviewEveryFromForm(form) : {}), favorite: form.favorite.checked,
      tags: [...new Set((form.tags ? form.tags.value : "").split(",").map(x => x.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase()).filter(Boolean))] };
    fields.tags.forEach(x => ensureTag(x));
    const st = form.status.value;
    if (p) {
      if (fields.flow === "per-section" && p.flow !== "per-section" && !(p.sections || []).some(s => s.flow)) (p.sections || []).forEach(s => { s.flow = p.flow === "seq-section" ? "sequential" : "parallel"; });
      Object.assign(p, fields); if (p.status !== "archived") p.status = st; saveProject(p); closeModal();
    } else {
      if (fields.color === undefined) delete fields.color;
      const np = createProject(Object.assign(fields, { status: st })); closeModal(); go("project-" + np.id);
    }
  };

  /* ---------- area modal (Mindwtr: deleting an area never deletes its projects) ---------- */
  function areaModalHTML(a) {
    const isNew = !a, u = ui(); a = a || { name: "", color: PALETTE[visibleAreas().length % PALETTE.length] };
    const areas = visibleAreas();
    const count = isNew ? 0 : Object.values(S.projects).filter(p => !p.deletedAt && p.areaId === a.id).length;
    return `<div class="pj-modal"><h2>${isNew ? "New area" : "Edit area"}</h2><p class="sub">Areas group projects by the parts of your life they belong to, like Work or Health.</p>
      <form class="stack" data-form="pj-area" data-id="${isNew ? "" : esc(a.id)}" autocomplete="off"><label class="lbl">Name<input class="ctl" name="name" value="${esc(a.name)}" required maxlength="120"></label><div class="lbl">Colour${swatches(a.color)}</div>
        <div class="row-btns"><button class="btn primary">${isNew ? "Create area" : "Save"}</button>${isNew ? "" : `<button type="button" class="btn ${u.confirm === "adel:" + a.id ? "danger" : ""}" data-act="pj-area-del" data-id="${esc(a.id)}">${u.confirm === "adel:" + a.id ? `Confirm: delete area, keep its ${count} project${count === 1 ? "" : "s"}` : "Delete area"}</button>`}<button type="button" class="btn" data-act="close-modal">Cancel</button></div></form>
      ${areas.length ? `<h3>Your areas</h3><div class="pj-arealist">${areas.map(x => `<button class="chip btnchip ${!isNew && x.id === a.id ? "on" : ""}" data-act="edit-area" data-id="${esc(x.id)}"><span class="dot" style="background:${esc(x.color || "var(--muted)")};margin:0"></span>${esc(x.name)}</button>`).join("")}</div>` : ""}</div>`;
  }
  ACT["new-area"] = () => { ui().confirm = null; openModal(areaModalHTML(null)); focusModal(); };
  ACT["edit-area"] = el => { const a = areaById(el.dataset.id); if (!a) return; ui().confirm = null; closePop(); openModal(areaModalHTML(a)); focusModal(); };
  ACT["form:pj-area"] = form => {
    const name = form.name.value.trim(); if (!name) return;
    const colorEl = form.querySelector('[name="color"]:checked'), color = colorEl ? colorEl.value : null;
    const id = form.dataset.id;
    S.settings.areas = S.settings.areas || [];
    if (id) { const a = areaById(id); if (a) Object.assign(a, { name, color }); }
    else S.settings.areas.push({ id: newId(), name, color });
    if (id && color) Object.values(S.projects).filter(x => x.inheritColor && x.areaId === id && x.color !== color).forEach(x => { x.color = color; saveProject(x); });
    saveSettings(); closeModal();
  };
  ACT["pj-area-del"] = el => {
    const id = el.dataset.id, u = ui(), a = areaById(id); if (!a) return;
    if (u.confirm !== "adel:" + id) { u.confirm = "adel:" + id; openModal(areaModalHTML(a)); return; }
    u.confirm = null;
    Object.values(S.projects).filter(p => p.areaId === id).forEach(p => { p.areaId = null; saveProject(p); });
    Object.values(S.tasks).filter(t => t.areaId === id).forEach(t => { t.areaId = null; saveTask(t); });
    S.settings.areas = S.settings.areas.filter(x => x.id !== id);
    if (S.ui.areaFilter) delete S.ui.areaFilter[id];
    saveSettings(); closeModal(); toast(I7("t.DeletedareaItsprojectsarekeptunderNoarea", "Deleted area “{name}”. Its projects are kept under No area.", { name: a.name }));
  };
  actLayers("new-project", "edit-project", "new-area", "edit-area", "form:pj-area", "pj-area-del");

  /* ---------- saved filter modal ---------- */
  function filterModalHTML(f) {
    const isNew = !f, u = ui(); f = f || { name: "", description: "", query: "done = false", includeNulls: !!S.settings.filterIncludeEmpty, favorite: false }; // starts off: "priority >= 3" skips tasks without a priority; on with Settings → Choose how Trellis works C45 (Vikunja preset; Plane keeps it off)
    return `<div class="pj-modal"><h2>${isNew ? "New saved filter" : "Edit saved filter"}</h2><p class="sub">A saved filter shows matching tasks from every project, with its own list, kanban, table and gantt views.</p>
      <form class="stack" data-form="pj-filter" data-id="${isNew ? "" : esc(f.id)}" autocomplete="off">
        <label class="lbl">Name<input class="ctl" name="name" value="${esc(f.name)}" required maxlength="250"></label>
        <label class="lbl">Description<textarea class="ctl" name="description" rows="2" placeholder="Optional">${esc(f.description || "")}</textarea></label>
        <label class="lbl">Filter query<textarea class="ctl mono" name="query" rows="2" data-pj-fq spellcheck="false" placeholder="done = false && priority >= 3">${esc(f.query)}</textarea></label>
        <div class="pj-fq-out" data-pj-fq-out>${fqStatus(f.query, f.includeNulls)}</div>
        <p class="muted pj-hint">Examples: <span class="code">done = false && dueDate &lt; now+7d</span> <span class="code">labels in urgent</span> <span class="code">priority &gt;= 3</span></p>
        <label class="pj-check"><input type="checkbox" name="includeNulls" data-pj-fq-nulls ${f.includeNulls ? "checked" : ""}> Include tasks that don't have a value set <span class="muted pj-nulls-hint">${esc(LX("plx.nullsHint", "When on, priority >= 3 also matches tasks with no priority, and a date condition also matches tasks without that date."))}</span></label>
        <label class="pj-check"><input type="checkbox" name="favorite" ${f.favorite ? "checked" : ""}> Favourite</label>
        <div class="row-btns"><button class="btn primary">${isNew ? "Create filter" : "Save"}</button>${isNew ? "" : `<button type="button" class="btn ${u.confirm === "fdel-m" ? "danger" : ""}" data-act="pj-f-del-m" data-id="${esc(f.id)}">${u.confirm === "fdel-m" ? "Confirm delete" : "Delete"}</button>`}<button type="button" class="btn" data-act="close-modal">Cancel</button></div>
      </form></div>`;
  }
  /** The live status line of the filter query box: a hint when empty, the first error, or the number of matching tasks. */
  function fqStatus(q, nulls) {
    const errs = fValidate(q);
    if (!String(q || "").trim()) return `<span class="muted">Enter a query. An empty filter matches every task.</span>`;
    if (errs.length) return `<span class="pj-err">${esc(errs[0])}</span>`;
    const n = all().filter(fCompile(q, nulls).test).length;
    return `<span class="pj-ok">${ic("check")}${n} matching task${n === 1 ? "" : "s"}</span>`;
  }
  ACT["new-filter"] = () => { ui().confirm = null; openModal(filterModalHTML(null)); focusModal(); };
  ACT["edit-filter"] = el => { const id = (el && el.dataset && el.dataset.id) || (S.route.startsWith("filter-") ? S.route.slice(7) : null); const f = filterById(id); if (!f) return; ui().confirm = null; openModal(filterModalHTML(f)); focusModal(); };
  ACT["pj-f-del-m"] = el => { const u = ui(); if (u.confirm !== "fdel-m") { u.confirm = "fdel-m"; el.classList.add("danger"); el.textContent = "Confirm delete"; return; } u.confirm = null; closeModal(); deleteFilter(el.dataset.id); };
  ACT["form:pj-filter"] = form => {
    const name = form.name.value.trim(); if (!name) { form.name.focus(); return; }
    const query = form.query.value.trim(), errs = fValidate(query);
    if (errs.length) { form.querySelector("[data-pj-fq-out]").innerHTML = `<span class="pj-err">${esc(errs[0])}</span>`; form.query.focus(); return; }
    const fields = { name, description: form.description.value.trim(), query, includeNulls: form.includeNulls.checked, favorite: form.favorite.checked };
    const id = form.dataset.id;
    S.settings.filters = S.settings.filters || [];
    if (id) { const f = filterById(id); if (f) Object.assign(f, fields); saveSettings(); closeModal(); }
    else { const views = defaultViews(); const f = Object.assign({ id: newId(), views, viewId: views[0].id }, fields); S.settings.filters.push(f); saveSettings(); closeModal(); go("filter-" + f.id); }
  };

  /* ---------- live input helpers (modal validation, identifier upper-casing) ---------- */
  document.addEventListener("input", e => {
    const el = e.target; if (!el || !el.matches) return;
    if (el.matches("[data-pj-upper]")) { const pos = el.selectionStart; el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10); try { el.setSelectionRange(pos, pos); } catch (err) {} const form = el.closest("form"); const out = form && form.querySelector('[data-err="identifier"]'); if (out) out.textContent = identifierError(el.value, form.dataset.id); }
    if (el.matches("[data-pj-validate]")) { const out = el.parentNode.querySelector(".pj-err"); if (out) out.textContent = fValidate(el.value)[0] || ""; }
    if (el.matches("[data-pj-fq], [data-pj-fq-nulls]")) { const form = el.closest("form"); const out = form && form.querySelector("[data-pj-fq-out]"); if (out) out.innerHTML = fqStatus(form.query.value, form.includeNulls.checked); }
  });
  document.addEventListener("change", e => { const el = e.target; if (el && el.matches && el.matches("[data-pj-fq-nulls]")) { const form = el.closest("form"); form.querySelector("[data-pj-fq-out]").innerHTML = fqStatus(form.query.value, el.checked); } });

  /* ---------- exports for other modules and tests ---------- */
  window.ProjectUI = { projectsReorder, sectionsReorder, projectSpan, timelineHTML, projProgress, projNextAction, projectViewHTML, listReorder, kanbanMove, bucketOf, ganttApply, ganttRows, span, moveProjectToArea, nestProject, deleteBucket: (kind, oid, vid, bid) => { const o = realOwner(kind, oid); const v = o && o.views.find(x => x.id === vid); const b = v && v.buckets.find(x => x.id === bid); if (b) { deleteBucket({ view: v }, b); saveOwner(kind, o); } }, makeView, fValidate, fCompile, identifierError, deleteFilter, FOCUS_MAX,
    TCOLS, DEFAULT_COLS, KINDS, cmpBy, manualCmp, popHTML, ctxOf, ownerTasks, realOwner, activeView, cardHTML, kanbanHTML, listViewHTML, VIEW_FILTERS, VIEW_KINDS_EXT, OWNERS, ensureViews, fCompile, HEAD_EXTRAS }; // the last line: used by database.js and js/plane/views.js

  /* ---------- styles ---------- */
  addStyle(`
  .pj-prog{display:inline-block;position:relative;height:6px;border-radius:999px;background:var(--surface-2);overflow:hidden;border:1px solid var(--line);flex:0 0 auto;width:120px;vertical-align:middle}
  .pj-prog>i{position:absolute;left:0;top:0;bottom:0;background:var(--ok);border-radius:999px}
  .pj-progrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0 2px;font-size:12px;color:var(--muted)}
  .pj-progrow .pj-prog{width:min(220px,40vw)}
  .pj-alllink{margin-left:auto}
  .pjl-bar{align-items:center}
  .pjl-search{flex:1 1 180px;min-width:0;max-width:320px}
  .pjl-bar .seg .n{font-size:11px;opacity:.7;margin-left:2px}
  .pjl-row{cursor:pointer;align-items:center}
  .pjl-row .row-meta{min-width:0}
  .pjl-next{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pjl-grip{cursor:grab;color:var(--muted);letter-spacing:-3px;font-size:12px;padding:0 4px 0 0;user-select:none}
  .pjl-dot{flex:0 0 auto;margin:0}
  .pjl-progwrap{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto}
  .pjl-progwrap .pj-prog{width:72px}
  .pjl-count{font-size:11.5px;color:var(--muted);min-width:34px;text-align:right}
  .pjl-row.pj-over-before{box-shadow:inset 0 2px 0 var(--accent)} .pjl-row.pj-over-after{box-shadow:inset 0 -2px 0 var(--accent)}
  .pjl-group .group-h .icon-btn.sm{margin-left:auto}
  .pj-secaddform{margin:4px 0 6px}
  .pj-secaddform .ctl{width:100%}
  .pj-sec-h .pj-secadd{opacity:.75} .pj-sec-h .pj-secadd:hover{opacity:1}
  @media (max-width:600px){.pjl-progwrap .pj-prog{width:44px}.pjl-count{display:none}.pj-alllink{margin-left:0}}
  #projHead .pj-head{align-items:flex-start;gap:12px;flex-wrap:wrap}
  .pj-title{min-width:0;flex:1 1 260px}
  .pj-title h1{display:flex;align-items:center;gap:10px;flex-wrap:wrap;overflow-wrap:anywhere}
  .pj-dot{width:14px;height:14px;border-radius:50%;flex:none}
  .pj-ident{font-size:12px;font-weight:600;letter-spacing:.04em;padding:2px 7px;border-radius:6px;background:var(--surface-2);color:var(--muted);border:1px solid var(--line)}
  .pj-fav .i{width:16px;height:16px;fill:var(--p2);stroke:var(--p2)}
  .pj-ficon{width:20px;height:20px;color:var(--muted)}
  .pj-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .pj-chips .chip .i{width:13px;height:13px}
  .pj-st.st-active{background:var(--accent-soft);color:var(--accent)}
  .pj-st.st-waiting,.pj-st.st-someday{background:var(--surface-2);color:var(--muted)}
  .pj-st.st-archived,.pj-st.st-cancelled,.pj-st.st-completed{background:var(--surface-2);color:var(--muted);text-decoration:none}
  .pj-notes{margin-top:10px;color:var(--muted);font-size:13px;max-width:70ch;white-space:normal;overflow-wrap:anywhere}
  .pj-notes > :first-child{margin-top:0}.pj-notes > :last-child{margin-bottom:0}.pj-notes p{margin:0 0 6px} /* project notes as Markdown (Mindwtr 117) */
  .pj-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  .pj-tabs{margin:12px 0 10px;overflow-x:auto;flex-wrap:nowrap;scrollbar-width:thin}
  .pj-tabs .tab{white-space:nowrap}
  .pj-tablist{display:flex;gap:inherit;flex:none}
  .pj-tab-manage{margin-left:auto;color:var(--muted)}
  .pj-banner{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .pj-banner .i{width:16px;height:16px}
  .pj-popwrap{position:relative;display:inline-flex}
  .pj-pop{position:absolute;top:calc(100% + 6px);left:0;z-index:40;min-width:220px;max-width:min(320px,calc(100vw - 32px));background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:6px;display:flex;flex-direction:column;gap:2px}
  .pj-pop.right{left:auto;right:0}
  .pj-mi{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:none;border:0;border-radius:7px;padding:7px 9px;cursor:pointer;color:var(--fg)}
  .pj-mi:hover,.pj-mi:focus-visible{background:var(--surface-2)}
  .pj-mi.on{color:var(--accent);font-weight:600}
  .pj-mi.danger{color:var(--p1)}
  .pj-mi .i{width:15px;height:15px;flex:none}
  .pj-sep{height:1px;background:var(--line);margin:4px 2px}
  .pj-confirm{margin:4px 6px 8px;font-size:13px}
  .pj-pop .stack{gap:6px;display:flex;flex-direction:column}
  .pj-pop .row-btns{display:flex;gap:6px;padding:0 4px 4px}
  .pj-sortrow{display:flex;align-items:center;gap:6px;padding:4px 9px}
  .pj-sortrow span{flex:1;font-size:13px}
  .pj-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .pj-check{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
  .pv.ro .check,.pv.ro .tog{pointer-events:none;opacity:.55}
  .pj-sec-h{display:flex;align-items:center;gap:6px}
  .pj-secgrip{cursor:grab;color:var(--muted);font-size:12px;letter-spacing:-2px;padding:0 2px;user-select:none}
  .pj-secmove{font-size:13px;line-height:1;min-width:24px} .pj-secmove[disabled]{opacity:.35;cursor:default}
  .pj-sec-h.pj-over-before{box-shadow:0 -3px 0 var(--accent)} .pj-sec-h.pj-over-after{box-shadow:0 3px 0 var(--accent)}
  .pj-sectools{margin-left:auto;display:inline-flex;gap:4px;align-items:center}
  .pj-secflow{font-size:11px;padding:1px 8px}
  .pj-inline{display:inline-flex}
  .pj-inline .ctl{min-width:0;width:min(240px,50vw)}
  .pj-sec-list{min-height:12px}
  .pj-drop-empty{margin:6px 10px;font-size:12px}
  .pj-sec-list.pj-over{outline:2px dashed var(--accent);outline-offset:2px;border-radius:8px}
  .row.pj-over-before{box-shadow:inset 0 2px 0 var(--accent)}
  .row.pj-over-after{box-shadow:inset 0 -2px 0 var(--accent)}
  .pj-dragging{opacity:.45}
  .pj-refs{margin-top:16px}
  /* kanban */
  .kanban-wrap{overflow-x:auto;padding-bottom:10px;-webkit-overflow-scrolling:touch}
  .kb{display:flex;gap:12px;align-items:flex-start;min-width:min-content}
  .kb-col{flex:0 0 272px;width:272px;background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:8px;max-height:calc(100vh - 230px)}
  .kb-col.pj-over{outline:2px dashed var(--accent);outline-offset:1px}
  .kb-col.collapsed{flex:0 0 44px;width:44px;padding:4px}
  .kb-collapsed-btn{writing-mode:vertical-rl;background:none;border:0;cursor:pointer;display:flex;gap:8px;align-items:center;padding:8px 6px;color:var(--fg);font-weight:600}
  .kb-new{background:transparent;border-style:dashed}
  .kb-h{display:flex;align-items:center;gap:6px;min-height:30px}
  .kb-name{background:none;border:0;font-weight:650;font-size:14px;padding:3px 4px;border-radius:6px;cursor:text;color:var(--fg);text-align:left;overflow-wrap:anywhere}
  .kb-name:hover{background:var(--surface)}
  .kb-count{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
  .kb-count.full,.n.full{color:var(--p1);font-weight:700}
  .kb-col.is-full{border-color:var(--p1)}
  .kb-role{font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);display:inline-flex;align-items:center;gap:2px;border:1px solid var(--line);border-radius:5px;padding:0 4px}
  .kb-role .i{width:11px;height:11px}
  .kb-h .sp{flex:1}
  .kb-body{display:flex;flex-direction:column;gap:8px;overflow-y:auto;min-height:24px}
  .kb-card{position:relative;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:9px 10px;cursor:pointer;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.05)}
  .kb-card:hover{border-color:var(--accent)}
  .kb-card.has-color{border-left:4px solid var(--tc)}
  .kb-card.is-done .kb-title{color:var(--muted);text-decoration:line-through}
  .kb-cover{display:block;width:calc(100% + 20px);margin:-9px -10px 8px;max-height:140px;object-fit:cover}
  .kb-title{font-size:13.5px;overflow-wrap:anywhere}
  .kb-ref{font-size:11px;color:var(--muted);margin-right:6px}
  .kb-done{width:13px;height:13px;color:var(--ok);margin-right:4px;vertical-align:-2px}
  .kb-card .row-meta{margin-top:6px}
  .kb-add .ctl,.kb-new .ctl{width:100%}
  .kb .pj-pop{left:auto;right:0}
  .pj-limit{display:flex;gap:6px;align-items:flex-end;padding:4px 6px 6px}
  .pj-limit .ctl{width:80px}
  /* table */
  .tb-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--surface);-webkit-overflow-scrolling:touch}
  .tb{border-collapse:collapse;width:100%;min-width:640px;font-size:13px}
  .tb th{position:sticky;top:0;background:var(--surface-2);text-align:left;font-weight:600;padding:8px 10px;border-bottom:1px solid var(--line);cursor:pointer;user-select:none;white-space:nowrap}
  .tb th.sorted{color:var(--accent)}
  .tb-arrow{font-size:10px;margin-left:4px}
  .tb-arrow sub{font-size:9px}
  .tb td{padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:middle}
  .tb tr[data-act="open"]{cursor:pointer}
  .tb tbody tr:hover{background:var(--surface-2)}
  .tb tr.is-done .tb-title{color:var(--muted);text-decoration:line-through}
  .tb tr.sel{background:var(--accent-soft)}
  .tb td.tc-title{min-width:200px}
  .tb td.tc-done,.tb th.tc-done{width:40px}
  .tb .check{width:17px;height:17px}
  .tb-title{display:inline-flex;align-items:center;gap:6px}
  .tb-title .tdot{width:8px;height:8px;border-radius:50%;background:var(--tc)}
  .tb-pc{display:inline-block;width:40px;height:5px;border-radius:3px;background:var(--surface-2);margin-right:6px;vertical-align:middle;overflow:hidden}
  .tb-pc i{display:block;height:100%;background:var(--accent)}
  .pj-colpick{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;padding:6px 8px;font-size:13px}
  .pj-colpick label{display:flex;gap:6px;align-items:center;cursor:pointer}
  /* gantt */
  .g-wrap{--gn:180px;overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--surface);-webkit-overflow-scrolling:touch}
  @media (max-width:600px){.g-wrap{--gn:120px}}
  .g-grid{position:relative}
  .g-head{display:flex;position:sticky;top:0;z-index:3;background:var(--surface-2);border-bottom:1px solid var(--line)}
  .g-corner{flex:0 0 var(--gn);width:var(--gn);position:sticky;left:0;background:var(--surface-2);z-index:4;padding:6px 8px;font-weight:600;font-size:12px;display:flex;align-items:flex-end;border-right:1px solid var(--line)}
  .g-scale{position:relative;height:44px;flex:none}
  .g-months{position:relative;height:20px}
  .g-month{position:absolute;top:0;height:20px;font-size:11px;font-weight:600;padding:3px 6px;border-left:1px solid var(--line);white-space:nowrap;overflow:hidden;color:var(--muted)}
  .g-days{position:relative;height:24px}
  .g-day{position:absolute;top:0;width:30px;height:24px;font-size:10.5px;text-align:center;line-height:24px;color:var(--muted);font-variant-numeric:tabular-nums}
  .g-day.wk{background:color-mix(in srgb,var(--line) 45%,transparent)}
  .g-day.today{color:var(--accent);font-weight:700}
  .g-body{position:relative}
  .g-row{display:flex;height:34px;border-bottom:1px solid color-mix(in srgb,var(--line) 60%,transparent)}
  .g-name{flex:0 0 var(--gn);width:var(--gn);position:sticky;left:0;z-index:2;background:var(--surface);display:flex;align-items:center;gap:2px;border-right:1px solid var(--line);overflow:hidden}
  .g-open{background:none;border:0;padding:0 6px 0 2px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;color:var(--fg);font-size:13px;min-width:0;flex:1}
  .g-open.is-done{color:var(--muted);text-decoration:line-through}
  .g-group .g-open{font-weight:650}
  .g-name .twisty{flex:none}
  .g-track{position:relative;flex:none;background-image:repeating-linear-gradient(to right,transparent 0 29px,color-mix(in srgb,var(--line) 55%,transparent) 29px 30px)}
  .g-bar{position:absolute;top:6px;height:22px;border-radius:6px;background:color-mix(in srgb,var(--bc) 30%,var(--surface));border:1px solid var(--bc);cursor:grab;overflow:visible;touch-action:none;user-select:none;z-index:1}
  .g-bar.dragging{cursor:grabbing;box-shadow:var(--shadow);z-index:5}
  .g-bar>i{position:absolute;left:0;top:0;bottom:0;border-radius:inherit;background:var(--bc);opacity:.55;pointer-events:none}
  .g-bar.done{opacity:.6}
  .g-bar.fade-r{background:linear-gradient(to right,color-mix(in srgb,var(--bc) 45%,var(--surface)),transparent);border-right-color:transparent;border-top-right-radius:0;border-bottom-right-radius:0}
  .g-bar.fade-l{background:linear-gradient(to left,color-mix(in srgb,var(--bc) 45%,var(--surface)),transparent);border-left-color:transparent;border-top-left-radius:0;border-bottom-left-radius:0}
  .g-lbl{position:relative;font-size:11.5px;line-height:20px;padding:0 6px;white-space:nowrap;pointer-events:none;color:var(--fg)}
  .g-rs{position:absolute;right:0;top:0;bottom:0;width:8px;cursor:ew-resize}
  .g-rs:hover{background:color-mix(in srgb,var(--bc) 60%,transparent)}
  .g-prow{height:38px;background:color-mix(in srgb,var(--surface-2) 60%,transparent)}
  .g-prow .g-name{background:var(--surface-2);font-weight:600}
  .g-pname{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 8px;font:inherit;font-weight:600;background:none;border:0;color:var(--fg);cursor:pointer;text-align:left}
  .g-pname .i{width:14px;height:14px;flex:none}
  .g-pbar{position:absolute;top:7px;height:24px;border-radius:5px;background:var(--bc);color:var(--surface);display:flex;align-items:center;overflow:hidden;z-index:1;box-shadow:0 1px 0 color-mix(in srgb,var(--bc) 60%,#000)}
  .g-pbar .g-lbl{color:var(--surface);font-weight:600;padding:0 8px;font-size:12px;white-space:nowrap}
  .tl-scale{position:relative;height:40px}
  .tl-scale .g-month{top:2px;width:auto;border-left:1px solid var(--line);padding-left:4px;white-space:nowrap}
  .tl-scale .g-day{top:20px;width:var(--dw,30px)} .tl-scale .tl-wk{width:auto;border-left:1px solid var(--line);padding-left:2px}
  .tl-wrap[data-zoom="week"] .g-track,.tl-wrap[data-zoom="month"] .g-track{background-image:none}
  .tl-bar{cursor:pointer} .tl-bar.tl-mark{min-width:10px;border-radius:50%}
  .g-sum{position:absolute;top:13px;height:8px;background:var(--bc);border-radius:2px}
  .g-sum::before,.g-sum::after{content:"";position:absolute;top:-3px;width:12px;height:12px;background:var(--bc);transform:rotate(45deg)}
  .g-sum::before{left:-6px}.g-sum::after{right:-6px}
  .g-off{position:absolute;top:9px;font-size:11px;color:var(--muted)}
  .g-off.l{left:4px}.g-off.r{right:4px}
  .g-arrows{position:absolute;top:0;left:var(--gn);pointer-events:none;overflow:visible;z-index:2}
  .g-arrow{fill:none;stroke:var(--muted);stroke-width:1.5;pointer-events:stroke}
  .g-arrow.blocking{stroke:var(--p1)}
  .g-ah{fill:var(--muted)}
  .g-today{position:absolute;top:0;bottom:0;width:2px;background:var(--p1);opacity:.7;z-index:2;pointer-events:none}
  /* modals */
  .pj-modal{max-width:640px}
  .pj-modal .lbl{display:flex;flex-direction:column;gap:4px}
  .pj-modal h3{font-size:14px;margin:16px 0 8px}
  .pj-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .pj-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
  @media (max-width:520px){.pj-grid2,.pj-grid3{grid-template-columns:1fr}}
  .pj-swatches{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
  .pj-sw.pj-sw-area span{width:auto;height:24px;padding:0 8px;border-radius:12px;font-size:11.5px;display:inline-flex;align-items:center;border:1px dashed var(--line);box-shadow:none;background:var(--surface-2);color:var(--muted)}
  .pj-sw.pj-sw-area input:checked+span{box-shadow:none;color:var(--fg);border-style:solid;border-color:var(--accent)}
  .pj-sw input{position:absolute;opacity:0;pointer-events:none}
  .pj-sw span{display:block;width:24px;height:24px;border-radius:50%;cursor:pointer;border:2px solid transparent;box-shadow:0 0 0 1px var(--line)}
  .pj-sw input:checked+span{border-color:var(--surface);box-shadow:0 0 0 2px var(--fg)}
  .pj-sw input:focus-visible+span{outline:2px solid var(--accent);outline-offset:2px}
  .pj-err{color:var(--p1);font-size:12px;min-height:0}
  .pj-err:empty{display:none}
  .pj-ok{color:var(--ok);display:inline-flex;gap:4px;align-items:center;font-size:13px}
  .pj-ok .i{width:14px;height:14px}
  .pj-fq-out{min-height:18px}
  .pj-hint{font-size:12px}
  .pj-vlist{display:flex;flex-direction:column;gap:8px}
  .pj-vrow{display:grid;grid-template-columns:96px 1fr 1.4fr auto;gap:8px;align-items:start;padding:8px;border:1px solid var(--line);border-radius:10px}
  @media (max-width:560px){.pj-vrow{grid-template-columns:1fr auto}.pj-vrow .pj-vf{grid-column:1 / -1}}
  .pj-vkind{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--muted);padding-top:5px}
  .pj-vkind .i{width:15px;height:15px}
  .pj-vf{display:flex;flex-direction:column;gap:2px;min-width:0}
  .pj-vf .ctl,.pj-vrow .ctl{min-width:0;width:100%}
  .pj-vbtns{display:flex;gap:2px}
  .pj-vbtns .i.up{transform:rotate(-90deg)}
  .pj-addview .hstack{display:flex;gap:8px}
  .pj-addview .hstack .ctl:first-child{flex:1;min-width:0}
  .pj-arealist{display:flex;flex-wrap:wrap;gap:6px}
  [data-area-drop].pj-over,[data-proj-drag].pj-over{outline:2px dashed var(--accent);outline-offset:-2px;border-radius:8px}
  `);
})();
