/* Trellis project & saved-filter pages: header, views (list / kanban / table / gantt), project, area and
   filter modals, sidebar project drag & drop. Clean-room implementation of the behaviour described in the
   Vikunja and Mindwtr user documentation (projects, views, saved filters, sections, flow modes).
   Loads at start-up (an index.html script), main global ProjectUI. The projects list page, the project header,
     the list / kanban / table views and the project, area and filter modals are js/projects/project-pages-ui.js,
     the Lazy group "pjpages" (loaded when idle, or on first use); every ACT handler there keeps a stub here.
   ACT handlers: stubs for project-pages-ui.js's (pjl-*, pj-*, form:pj-*, new-project, edit-project, new-area,
     edit-area, new-filter, edit-filter), tl-zoom, tl-today. Registers: ROUTES ×3, AFTER ×3, NAV_EXTRA, Layer points: body:project, body:savedfilter, act:pj-complete, act:form:pj-project, act:new-project,
     act:edit-project, act:new-area, act:edit-area, act:form:pj-area, act:pj-area-del. Settings written: areas,
     filters, homeRoute. Stored: layout pjColumns. Strings: nav.*, plx.*, projects.*, timeline.*, w12u.*, w13b.*,
     xo.*. Routes: string, projects, timeline, filter-, project-<id>, filter-<id>.
   Tests: appflowy-db.smoke.js, bugs.smoke.js, docs-publish.smoke.js, globals.smoke.js, office-export.smoke.js,
     perf-app.js, plane-a.smoke.js, r2-bugs.smoke.js, r2-plane.smoke.js, sp-vik.smoke.js, taskwarrior-b.smoke.js,
     startup-lazy.smoke.js, ui-interact.smoke.js, ui-project.smoke.js, wave10-ui.smoke.js, wave12-ui.smoke.js, wave9-ui.smoke.js. */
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

  /* The project pages (the Projects index, a project's or saved filter's header and views: list, kanban, table), their
     dialogs (project, area, saved filter, views) and every page ACT are js/projects/project-pages-ui.js, the Lazy group
     "pjpages" (no switch; loaded when the browser is idle, or on first use). This file keeps the routes, BODY.project /
     savedfilter (their layers keep their places), the owners, filters and views model, the Gantt / Timeline stubs, the
     drag and drop and the exports, and hands the group its helpers as ProjectUI._h. Before the group is in, a page draws
     "Loading…" and is drawn again once it has loaded; an ACT stub loads it and then runs the handler. */
  const PG = "pjpages";
  Lazy.group("pjpages", { files: ["js/projects/project-pages-ui.js"], eager: "idle", kb: 72, area: "projects" });
  /** The group's handlers and renderers once it is in (js/projects/project-pages-ui.js sets ProjectUI._ui), else null. */
  const PJ = () => (Lazy.loaded(PG) && window.ProjectUI && window.ProjectUI._ui) || null;
  /** A function of the group: runs at once when it is in, else after the load (→ Promise). */
  const lzCall = n => function (...a) { return PJ() ? PJ()[n].apply(this, a) : Lazy.use(PG, () => PJ()[n].apply(this, a)); };
  let pjWaiting = false;
  /** The placeholder drawn until the group is in: asks for it once and redraws the body while the placeholder is on screen and no field in the body has focus. */
  const pjWait = () => {
    if (!pjWaiting) {
      pjWaiting = true;
      Lazy.use(PG, () => {
        const a = document.activeElement, typing = a && a.closest && a.closest("#viewBody") && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
        if (document.querySelector("[data-pj-lz]") && !typing) renderBody();
      }).finally(() => { pjWaiting = false; });
    }
    return `<p class="muted" role="status" data-pj-lz>${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
  };
  /** An HTML function of the group: its HTML when the group is in, else the placeholder. */
  const lzHTML = n => (...a) => (PJ() ? PJ()[n](...a) : pjWait());
  const projectsReorder = lzCall("projectsReorder"), sectionsReorder = lzCall("sectionsReorder"), listReorder = lzCall("listReorder"), kanbanMove = lzCall("kanbanMove");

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
    return { now: new Date(), projects, areas, includeNulls: !!includeNulls, weekStart: calWeekStart(), mode: filterMode() };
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
  ROUTES.push(route => route === "projects" ? { kind: "projects", title: PT("projects.title", "Projects"), sub: PT("projects.sub", "Every project by area, with its progress and next action."), noQuickAdd: true,
    get actions() { return `<button class="btn" data-act="new-area">${ic("area")}${esc(PT("projects.newArea", "New area"))}</button><button class="btn primary" data-act="new-project">${ic("plus")}${esc(PT("projects.newProject", "New project"))}</button>`; } } : null);
  BODY.projects = lazyBody(PG, "projects"); // drawn by js/projects/project-pages-ui.js
  AFTER.push(m => { if (m && m.kind === "projects" && PJ()) PJ().pjlApplySearch(); });
  document.addEventListener("input", e => { if (e.target && e.target.id === "pjlSearch") { pjl().q = e.target.value; if (PJ()) PJ().pjlApplySearch(); } });

  /* ---------- header (rendered into #viewHead above quick add) ---------- */
  function popHTML(name, inner, cls = "") { return ui().pop === name ? `<div class="pj-pop ${cls}" role="menu">${inner}</div>` : ""; }
  const mi = (act, label, icon, extra = "") => `<button class="pj-mi" data-act="${act}" ${extra}>${icon ? ic(icon) : ""}<span>${label}</span></button>`;
  AFTER.push(m => {
    const u = ui();
    if (u.route !== S.route) { u.route = S.route; u.pop = null; u.confirm = null; u.rename = null; u.secAdd = null; }
    if (!m || (m.kind !== "project" && m.kind !== "savedfilter") || !PJ()) return; // before the group is in, the body shows "Loading…" and is drawn again
    const { projectHeadHTML, filterHeadHTML, bindViews } = PJ();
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
  /** The active view of a project or saved filter (js/projects/project-pages-ui.js); "Loading…" until the group is in. */
  const projectViewHTML = lzHTML("projectViewHTML");
  window.projectViewHTML = projectViewHTML;

  const defBucket = v => (v.buckets.some(b => b.id === v.defaultBucket) ? v.defaultBucket : v.buckets[0] && v.buckets[0].id);
  /** The kanban bucket of task t in view v: its stored bucket, the done bucket for done tasks (and the default for undone ones in it), else the default bucket. */
  function bucketOf(v, t) {
    const ids = v.buckets.map(b => b.id);
    let b = (t.buckets || {})[v.id]; if (!ids.includes(b)) b = null;
    const done = v.doneBucket && ids.includes(v.doneBucket) ? v.doneBucket : null;
    if (done) { if (isDoneStatus(t)) return done; if (b === done) return defBucket(v); }
    return b || (isDoneStatus(t) && done) || defBucket(v);
  }
  /** The tasks a view shows: those passing its filter, cancelled-and-archived ones left out. */
  const shownTasks = (R, v, tasks) => tasks.filter(fCompile(v.filter, R.o.includeNulls).test).filter(t => t.status !== "archived" || !t.cancelled);


  /* ---------- gantt ---------- */
  function span(t) {
    const s = t.start ? dateOf(t.start) : null, e = t.end ? dateOf(t.end) : t.due ? dateOf(t.due) : null;
    if (s && e) return s <= e ? { s, e, fade: "" } : { s: e, e: s, fade: "" };
    if (s) return { s, e: s, fade: "r" };
    if (e) return { s: e, e, fade: "l" };
    return null;
  }
  /** The Gantt view's date range {from, to, n}: the view's range or a week back to a month ahead, swapped if reversed, capped at 400 days. */
  function ganttRange(v) {
    const T = today(); let from = (v.range && v.range.from) || addDays(T, -7), to = (v.range && v.range.to) || addDays(T, 30);
    if (to < from) [from, to] = [to, from];
    let n = diffDays(from, to) + 1; if (n > 400) { n = 400; to = addDays(from, 399); }
    return { from, to, n };
  }
  /** Mindwtr Timeline: a project with a start or due date gets its own span; a missing end reaches to its tasks' earliest start / latest due. */
  function projectSpan(p, tasks) {
    const ps = p.start ? dateOf(p.start) : null, pe = p.due ? dateOf(p.due) : null; if (!ps && !pe) return null;
    const ts = (tasks || all().filter(t => t.projectId === p.id)).map(span).filter(Boolean);
    let s = ps || (ts.length ? ts.map(x => x.s).sort()[0] : pe), e = pe || (ts.length ? ts.map(x => x.e).sort().pop() : ps);
    if (s > e) [s, e] = [e, s];
    return { s, e, own: !!(ps && pe) };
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

  /* The Gantt view's drawing and bar dragging and the Timeline page are js/projects/project-gantt.js, the Lazy group "gantt"
     (loaded on first draw, prefetched when idle). These stubs keep their places (projectViewHTML, BODY.timeline, the timeline
     AFTER, bindViews): before the group is in, a Gantt view or the Timeline shows "Loading…" and the body is drawn again once
     it has loaded, only while that placeholder is still on screen and no field in the body has focus. */
  Lazy.group("gantt", { files: ["js/projects/project-gantt.js"], eager: "idle", kb: 18, area: "projects" });
  const GT = () => (Lazy.loaded("gantt") ? window.ProjectUI._gantt : null);
  let ganttWaiting = false;
  /** The placeholder drawn until the "gantt" group is in; asks for it once and redraws the body when it arrives. */
  const ganttWait = () => {
    if (!ganttWaiting) {
      ganttWaiting = true;
      Lazy.use("gantt", () => {
        const a = document.activeElement, typing = a && a.closest && a.closest("#viewBody") && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
        if (document.querySelector("#viewBody [data-gantt-lz]") && !typing) renderBody();
      }).finally(() => { ganttWaiting = false; });
    }
    return `<p class="muted" role="status" data-gantt-lz>${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
  };
  const ganttHTML = (R, v, tasks) => (GT() ? GT().ganttHTML(R, v, tasks) : ganttWait());
  const ganttRows = (R, v, tasks) => (GT() ? GT().ganttRows(R, v, tasks) : { rows: [], undated: [] });
  const timelineHTML = () => (GT() ? GT().timelineHTML() : ganttWait());
  const centerTimeline = force => { if (GT()) GT().centerTimeline(force); };
  const bindGantt = root => { if (GT()) GT().bindGantt(root); };

  /* ---------- cross-project Timeline (Mindwtr): project bars above their dated tasks, today line, day/week/month zoom ---------- */
  const tlState = () => (S.ui.tl = S.ui.tl || { zoom: "day", center: true });
  ROUTES.push(route => route === "timeline" ? { kind: "timeline", title: PT("timeline.title", "Timeline"), sub: PT("timeline.sub", "Projects and dated tasks across time. A project's bar runs from its start to its due date."), wide: true, noQuickAdd: true } : null);
  BODY.timeline = () => timelineHTML();
  NAV_EXTRA.push({ group: "more", route: "timeline", label: PT("nav.timeline", "Timeline"), icon: "gantt" });
  ACT["tl-zoom"] = (el, e, c) => { const st = tlState(); st.zoom = c.v; st.center = true; renderBody(); };
  ACT["tl-today"] = () => { tlState().center = true; centerTimeline(true); };
  AFTER.push(m => { if (m && m.kind === "timeline") centerTimeline(); });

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

  /** A new view object of kind with a title and filter (list: not done; kanban: To-Do / Doing / Done buckets; table: default columns; gantt: default range). */
  function makeView(title, kind, filter) {
    const v = { id: newId(), kind, title: title || (KINDS.find(k => k[0] === kind) || [0, "View"])[1] };
    if (filter) v.filter = filter; else if (kind === "list") v.filter = "done = false";
    if (kind === "kanban") { const b = [{ id: newId(), name: "To-Do", limit: 0 }, { id: newId(), name: "Doing", limit: 0 }, { id: newId(), name: "Done", limit: 0 }]; Object.assign(v, { buckets: b, doneBucket: b[2].id, defaultBucket: b[0].id }); }
    if (kind === "table") v.cols = DEFAULT_COLS.slice();
    if (kind === "gantt") v.showUndated = false;
    return v;
  }

  /* ---------- ACT stubs: the handlers are js/projects/project-pages-ui.js's (loaded first when needed) ---------- */
  ["pjl-status", "pjl-tag", "pjl-focus", "pj-pop", "pj-back", "pj-twist", "pj-view", "pj-complete-ask", "pj-complete", "pj-cancel", "pj-reactivate", "pj-archive", "pj-unarchive", "pj-dup", "pj-focus", "pj-fav", "pj-del-ask", "pj-cols", "pjl-menu", "pj-flow", "pj-sort", "pj-sec-rename", "form:pj-sec-name", "pj-sec-flow", "pj-sec-move", "pj-sec-del-ask", "pj-sec-del", "pj-sec-add", "form:pj-sec-add", "pj-tag-filter", "form:pj-add-sec", "pj-b-rename", "form:pj-b-name", "form:pj-b-limit", "pj-b-done", "pj-b-default", "pj-b-collapse", "pj-b-move", "pj-b-del-ask", "pj-b-del", "form:pj-add-card", "pj-kb-src", "form:pj-add-col", "pj-tsort", "pj-tsort-clear", "pj-tcol", "form:pj-add-row", "pj-grange", "pj-gundated", "form:pj-add-gantt", "pj-f-fav", "pj-f-home", "pj-f-del", "pj-views", "pj-v-title", "pj-v-filter", "pj-v-move", "pj-v-del", "pj-v-dup", "form:pj-add-view", "new-project", "edit-project", "pj-area-sel", "form:pj-project", "new-area", "edit-area", "form:pj-area", "pj-area-del", "new-filter", "edit-filter", "pj-f-del-m", "form:pj-filter"].forEach(k => { ACT[k] = lzCall(k); });
  actLayers("pj-complete", "new-project", "edit-project", "new-area", "edit-area", "form:pj-area", "pj-area-del");

  /* ---------- exports for other modules and tests ---------- */
  window.ProjectUI = { projectsReorder, sectionsReorder, projectSpan, timelineHTML, projProgress, projNextAction, projectViewHTML, listReorder, kanbanMove, bucketOf, ganttApply, ganttRows, span, moveProjectToArea, nestProject, deleteBucket: lzCall("deleteBucketOf"), makeView, fValidate, fCompile, identifierError: lzCall("identifierError"), deleteFilter: lzCall("deleteFilter"), FOCUS_MAX,
    TCOLS, DEFAULT_COLS, KINDS, cmpBy, manualCmp, popHTML, ctxOf, ownerTasks, realOwner, activeView, cardHTML: lzHTML("cardHTML"), kanbanHTML: lzHTML("kanbanHTML"), listViewHTML: lzHTML("listViewHTML"), VIEW_FILTERS, VIEW_KINDS_EXT, OWNERS, ensureViews, fCompile, HEAD_EXTRAS }; // the last line: used by database.js and js/plane/views.js

  window.ProjectUI._h = { DEFAULT_COLS, FLOWS_, FOCUS_MAX, KINDS, LIST_VAL, OWNERS, PJL_STATUSES, PT, SORTS, TCOLS, VIEW_FILTERS, VIEW_KINDS_EXT, activeView, bindGantt, bucketOf, cmpBy, ctxOf, defBucket, fCompile, fValidate, filterById, focusLater, ganttHTML, ganttRange, makeView, manualCmp, mi, nl2br, ownerTasks, pjl, pjlOrder, pjlStatus, popHTML, posCmp, progressBar, projNextAction, projProgress, projTags, realOwner, routeOwner, saveOwner, shownTasks, span, ui }; // js/projects/project-pages-ui.js
  window.ProjectUI._gh = { DW, RH, PT, shownTasks, ganttApply, ganttRange, projectSpan, span, tlState, ui }; // js/projects/project-gantt.js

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
