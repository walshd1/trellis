/* The project pages of js/projects/project-pages.js: the Projects index (rows, search, drag to reorder), a project's or saved
 * filter's header (chips, progress, menu, views bar) and its views (list with sections, kanban with buckets or section
 * columns, table), the drag-and-drop bindings, the view, project, area and saved-filter dialogs and every page ACT.
 * Loads lazily (lazy, loaded by js/projects/project-pages.js Lazy.group("pjpages")), not at start-up: when the browser is
 * idle, or on first use (an ACT stub, BODY.projects, which stays a lazyBody entry, or a page that draws "Loading…" until
 * the group is in). Uses ProjectUI._h (the block-scoped helpers of project-pages.js); sets LZ_BODY.projects and
 * ProjectUI._ui (the handlers, keyed by ACT name, and the renderers project-pages.js forwards to).
 * Tests: test/ui-project.smoke.js, test/startup-split.test.js, test/startup-lazy.smoke.js. */
"use strict";
(() => {
  const { DEFAULT_COLS, FLOWS_, FOCUS_MAX, KINDS, LIST_VAL, OWNERS, PJL_STATUSES, PT, SORTS, TCOLS, VIEW_FILTERS, VIEW_KINDS_EXT, activeView, bindGantt, bucketOf, cmpBy, ctxOf, defBucket, fCompile, fValidate, filterById, focusLater, ganttHTML, ganttRange, makeView, manualCmp, mi, nl2br, ownerTasks, pjl, pjlOrder, pjlStatus, popHTML, posCmp, progressBar, projNextAction, projProgress, projTags, realOwner, routeOwner, saveOwner, shownTasks, span, ui } = ProjectUI._h;
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  /** @type {Record<string, any>} */ const H = {};
  /** A row of the Projects page: colour, name, status, area, progress, next action, due and review dates, and the row menu; draggable for manual order. */
  function pjlRowHTML(p, canDrag) {
    const pr = projProgress(p), st = pjlStatus(p), na = st === "active" || st === "waiting" ? projNextAction(p) : null, T = today();
    const stLabel = p.status === "archived" ? (p.cancelled ? PT("projects.st.cancelled", "Cancelled") : p.completedAt ? PT("projects.st.completed", "Completed") : PT("projects.st.archived", "Archived")) : PT("projects.st." + st, st[0].toUpperCase() + st.slice(1));
    const meta = [];
    meta.push(na ? html`<span class="pjl-next" title="${PT("projects.nextAction", "Next action")}">${icH("next")}${na.title}</span>` : st === "active" && !Engine.projectHasNextAction(p, all()) /* a single-action list is never stalled */ ? html`<span class="m-over">${icH("next")}${PT("projects.noNext", "No next action")}</span>` : "");
    if (st !== "active") meta.push(html`<span class="chip pj-st st-${p.status === "archived" ? (p.cancelled ? "cancelled" : p.completedAt ? "completed" : "archived") : st}">${stLabel}</span>`);
    if (p.reviewAt) meta.push(html`<span class="${dateOf(p.reviewAt) <= T ? "m-today" : ""}">${icH("review")}${PT("projects.review", "Review {when}", { when: fmtDate(p.reviewAt) })}</span>`);
    if (p.due) meta.push(html`<span class="${dateOf(p.due) < T && st !== "archived" ? "m-over" : ""}">${icH("today")}${fmtDate(p.due)}</span>`);
    projTags(p).forEach(l => meta.push(html`<span class="m-label" style="color:${tagInk(l)}">#${l}</span>`));
    const q = [p.name, ...projTags(p).map(x => "#" + x), (na && na.title) || ""].join(" ").toLowerCase();
    return html`<div class="row pjl-row" data-act="nav" data-route="project-${p.id}" data-pjl="${p.id}" data-q="${q}" ${canDrag ? html`draggable="true" data-pjl-drag="${p.id}"` : ""}>
      ${canDrag ? html`<span class="pjl-grip" aria-hidden="true" title="${PT("projects.drag", "Drag to reorder")}">⋮⋮</span>` : ""}<span class="dot pjl-dot" style="background:${p.color || areaColor(p.areaId) || "var(--muted)"}"></span>
      <div class="row-main"><div class="row-title">${p.name}</div><div class="row-meta">${meta.filter(Boolean)}</div></div>
      <span class="pjl-progwrap">${raw(progressBar(pr))}<span class="mono pjl-count">${pr.done}/${pr.total}</span></span><button class="icon-btn sm" data-act="pjl-menu" data-v="${p.id}" aria-label="${I7("moreProjActs", "More project actions")}">${icH("dots")}</button>
      ${st !== "archived" ? html`<button class="tog focus ${p.focused ? "on" : ""}" data-act="pjl-focus" data-v="${p.id}" aria-pressed="${!!p.focused}" aria-label="${p.focused ? PT("projects.unstar", "Unstar priority project") : PT("projects.star", "Star as priority project")}" title="${PT("projects.priority", "Priority project")}">${icH("focus")}</button>` : ""}</div>`;
  }

  LZ_BODY.projects = () => {
    const f = pjl(); const live = Object.values(S.projects).filter(p => !p.deletedAt && !(p.inbox && p.status === "archived")); // a status-mode Inbox project stays hidden
    const counts = {}; PJL_STATUSES.forEach(([k]) => { counts[k] = live.filter(p => pjlStatus(p) === k).length; });
    const tags = [...new Set(live.flatMap(projTags))].sort();
    if (f.tag && !tags.includes(f.tag)) f.tag = "";
    const shown = live.filter(p => pjlStatus(p) === f.status && (!f.tag || projTags(p).includes(f.tag)));
    const h = [html`<div class="filters pjl-bar"><span class="seg sm" role="group" aria-label="${PT("projects.filterStatus", "Project status")}">${PJL_STATUSES.map(([k, key, fb]) => html`<button class="${f.status === k ? "on" : ""}" data-act="pjl-status" data-v="${k}" aria-pressed="${f.status === k}">${PT(key, fb)} <span class="n">${counts[k]}</span></button>`)}</span>
      <input class="ctl sm pjl-search" id="pjlSearch" type="search" placeholder="${PT("projects.search", "Search projects")}" value="${f.q}" aria-label="${PT("projects.search", "Search projects")}"></div>`];
    if (tags.length) h.push(html`<div class="filters pjl-tags"><span class="lbl">${PT("projects.tags", "Tags")}</span><button class="chip btnchip ${!f.tag ? "on" : ""}" data-act="pjl-tag" data-v="">${PT("projects.allTags", "All")}</button>${tags.map(l => html`<button class="chip btnchip ${f.tag === l ? "on" : ""}" data-act="pjl-tag" data-v="${l}" style="color:${tagInk(l)}">#${l}</button>`)}</div>`);
    const areas = visibleAreas();
    const groups = areas.map(a => ({ id: a.id, name: a.name, color: a.color, items: shown.filter(p => p.areaId === a.id) }));
    groups.push({ id: "", name: PT("projects.noArea", "No area"), color: null, items: shown.filter(p => !p.areaId || !areaById(p.areaId)) });
    const canDrag = f.status !== "archived";
    h.push(html`<div class="pjl" data-pjl-root>`);
    groups.filter(g => g.items.length).forEach(g => {
      const key = "pjl-a-" + (g.id || "none"), collapsed = S.ui.expanded[key] === false;
      h.push(html`<div class="group pjl-group" data-pjl-group="${g.id}"><div class="group-h"><button class="twisty ${collapsed ? "" : "open"}" data-act="pj-twist" data-v="${key}" aria-label="${PT("projects.toggleArea", "Show or hide this area")}">${icH("arrowr")}</button>${g.id ? html`<span class="dot" style="background:${g.color || "var(--muted)"};margin:0"></span>` : ""}<span>${g.name}</span><span class="n">${g.items.length}</span>${g.id ? html`<button class="icon-btn sm" data-act="new-project" data-area="${g.id}" aria-label="${PT("projects.addInArea", "New project in {area}", { area: g.name })}" title="${PT("projects.addInArea", "New project in {area}", { area: g.name })}">${icH("plus")}</button>` : ""}</div>
        ${collapsed ? "" : html`<div class="list pjl-list" data-pjl-area="${g.id}">${g.items.sort(pjlOrder).map(p => pjlRowHTML(p, canDrag))}</div>`}</div>`);
    });
    h.push(html`</div>`);
    if (!shown.length) h.push(raw(emptyHTML("folder", f.tag ? PT("projects.emptyTag", "No projects with this tag") : PT("projects.empty", "No projects here"), f.status === "active" ? PT("projects.emptyActive", "Create a project for any outcome that takes more than one step.") : PT("projects.emptyOther", "Projects you move to this status show up here."))));
    h.push(html`<p class="muted pjl-none" hidden>${PT("projects.noMatch", "No projects match your search.")}</p>`);
    return String(html`${h}`);
  };
  /** Filter the Projects page rows by the search words in place (rows and empty groups hidden, the empty-result note shown). */
  function pjlApplySearch() {
    const q = (pjl().q || "").toLowerCase().split(/\s+/).filter(Boolean); let any = false;
    $$("#viewBody .pjl-group").forEach(g => { let n = 0; g.querySelectorAll(".pjl-row").forEach(r => { const hit = q.every(w => r.dataset.q.includes(w)); r.hidden = !hit; if (hit) n++; }); g.hidden = !n && !!q.length && !!g.querySelector(".pjl-row"); if (n) any = true; });
    const none = $("#viewBody .pjl-none"); if (none) none.hidden = !q.length || any || !$("#viewBody .pjl-row");
  }

  H["pjl-status"] = (el, e, c) => { pjl().status = c.v; renderBody(); };
  H["pjl-tag"] = (el, e, c) => { pjl().tag = c.v; renderBody(); };
  H["pjl-focus"] = (el, e, c) => {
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
  /** The views tab bar of a project or saved filter: one tab per view, the current one marked. */
  function tabsHTML(kind, o) {
    return html`<div class="tabs pj-tabs"><div class="pj-tablist" role="tablist" aria-label="${I7("viewsTab", "Views")}">${o.views.map(v => html`<button class="tab ${v.id === o.viewId ? "on" : ""}" role="tab" aria-selected="${v.id === o.viewId}" data-act="pj-view" data-v="${v.id}">${icH(v.kind)}${v.title || v.kind}</button>`)}</div><button class="tab pj-tab-manage" data-act="pj-views" title="${I7("viewsTip", "Add, rename, filter or reorder views")}">${icH("edit")}${I7("viewsTab", "Views")}</button></div>`;
  }

  /** A project page's header: name, status, counts and progress, dates, flow, review, notes, the favourite / home / menu buttons and the views bar. */
  function projectHeadHTML(p) {
    const ts = all().filter(t => t.projectId === p.id), work = ts.filter(t => t.status !== "reference");
    const open = work.filter(t => isOpen(t)).length, done = work.filter(t => isDoneStatus(t) && !t.cancelled).length;
    const pct = work.length ? Math.round((done / work.length) * 100) : 0;
    const st = p.status === "archived" ? (p.cancelled ? "cancelled" : p.completedAt ? "completed" : "archived") : p.status || "active";
    const area = areaById(p.areaId), parent = p.parentId && S.projects[p.parentId];
    const ro = p.status === "archived", u = ui(), T = today();
    const chips = [];
    if (area) chips.push(html`<button class="chip btnchip" data-act="edit-area" data-id="${area.id}" title="${I7("editArea", "Edit area")}"><span class="dot" style="background:${area.color || "var(--muted)"};margin:0"></span>${area.name}</button>`);
    if (parent) chips.push(html`<button class="chip btnchip" data-act="nav" data-route="project-${parent.id}">${icH("folder")}${parent.name}</button>`);
    chips.push(html`<span class="chip pj-st st-${st}">${st[0].toUpperCase() + st.slice(1)}</span>`);
    chips.push(html`<span class="chip">${I7("openPct", "{open} open · {pct}% done", { open, pct })}</span>`);
    projTags(p).forEach(l => chips.push(html`<button class="chip btnchip pj-tagchip" data-act="pj-tag-filter" data-v="${l}" style="color:${tagInk(l)}" title="${PT("projects.showTagged", "Show projects tagged #{tag}", { tag: l })}">#${l}</button>`));
    if (p.status === "active" && !Engine.projectHasNextAction(p, all())) chips.push(html`<span class="chip warnchip" title="Add a next action so this project keeps moving">${icH("next")}No next action</span>`);
    chips.push(raw(projectReviewChipHTML(p, ro)));
    if (p.due) chips.push(html`<span class="chip ${dateOf(p.due) < T && !ro ? "warnchip" : ""}">${icH("today")}Due ${fmtDate(p.due)}</span>`);
    if (p.focused) chips.push(html`<span class="chip on">${icH("focus")}Priority</span>`);
    let menu = "";
    if (u.confirm === "pcomplete") menu = String(html`<p class="pj-confirm">Complete “${p.name}”? ${open ? `Its ${open} open task${open === 1 ? "" : "s"} will be marked done.` : "It has no open tasks."}</p><div class="row-btns"><button class="btn primary sm" data-act="pj-complete">Complete project</button><button class="btn sm" data-act="pj-back">Back</button></div>`);
    else {
      if (!ro) menu += mi("pj-complete-ask", "Complete project", "done") + mi("pj-cancel", "Cancel project", "x");
      if (ro && (p.completedAt || p.cancelled)) menu += mi("pj-reactivate", "Reactivate", "review");
      menu += ro ? (p.completedAt || p.cancelled ? "" : mi("pj-unarchive", "Unarchive", "archive")) : mi("pj-archive", "Archive", "archive");
      menu += `<div class="pj-sep"></div>` + Pipes.run("menu:project", "", p) + mi("pj-views", "Manage views", "table") + (!ro ? mi("new-project", "Create sub-project", "folder", `data-parent="${esc(p.id)}"`) : "") + mi("pj-dup", "Duplicate", "copy") + mi("xo-open-project", esc(LX("xo.export", "Export…")), "archive", `data-id="${esc(p.id)}"`) + (!ro && typeof convertToSectionAsk === "function" ? mi("pj-to-section", "Convert to section…", "list") : "") + mi("tpl-save-project", "Save as template", "copy", `data-id="${esc(p.id)}"`);
      menu += mi("pj-focus", p.focused ? "Unstar priority project" : "Star as priority project", "focus") + mi("pj-fav", p.favorite ? "Remove from favourites" : "Add to favourites", "star");
      menu += `<div class="pj-sep"></div>` + mi("pj-del-ask", "Delete", "trash", `class="pj-mi danger"`);
    }
    return String(html`<div class="vh pj-head"><div class="pj-title"><h1><span class="pj-dot" style="background:${p.color || areaColor(p.areaId) || "var(--muted)"}"></span>${p.name}${p.identifier ? html` <span class="pj-ident mono">${p.identifier}</span>` : ""}${p.favorite ? html` <span class="pj-fav" title="Favourite">${icH("star")}</span>` : ""}</h1>
      <div class="pj-progrow">${raw(progressBar({ done, total: work.length, pct }))}<span class="mono">${PT("projects.progress", "{done} of {total} done", { done, total: work.length })}</span><button class="btn sm pj-alllink" data-act="nav" data-route="projects">${icH("folder")}${PT("projects.all", "All projects")}</button></div>
      <div class="pj-chips">${chips}</div>${p.notes ? html`<div class="pj-notes">${raw(notesMarkdownHTML(p.notes))}</div>` : ""}</div>
      <div class="vh-actions pj-actions">${ro ? "" : html`<button class="btn" data-act="edit-project" data-id="${p.id}">${icH("edit")}Edit</button>`}<span class="pj-popwrap"><button class="icon-btn" data-act="pj-pop" data-v="menu" aria-label="${I7("moreProjActs", "More project actions")}" aria-expanded="${u.pop === "menu"}">${icH("dots")}</button>${raw(popHTML("menu", menu, "right"))}</span></div></div>${tabsHTML("project", p)}`);
  }
  /** A saved filter page's header: name, description, query, favourite and home buttons, the edit / delete menu and the views bar. */
  function filterHeadHTML(f) {
    const u = ui(), home = S.settings.homeRoute === "filter-" + f.id;
    return String(html`<div class="vh pj-head"><div class="pj-title"><h1>${icH("filter", "i pj-ficon")}${filterLabel(f)}${f.favorite ? html` <span class="pj-fav">${icH("star")}</span>` : ""}</h1>${f.description ? html`<div class="pj-notes">${raw(nl2br(f.description))}</div>` : ""}<div class="sub mono">${f.query}</div></div>
      <div class="vh-actions pj-actions">${(activeView(f) || { kind: "list" }).kind === "list" ? raw(listToolbarHTML("filter-" + f.id)) : ""}<button class="btn" data-act="edit-filter" data-id="${f.id}">${icH("edit")}${I7("editFilter", "Edit filter")}</button><button class="icon-btn ${f.favorite ? "on" : ""}" data-act="pj-f-fav" aria-label="${f.favorite ? "Remove from favourites" : "Add to favourites"}" title="Favourite">${icH("star")}</button><button class="btn ${home ? "on" : ""}" data-act="pj-f-home" ${home ? "disabled" : ""}>${home ? "Home view" : "Set as home"}</button><button class="btn ${u.confirm === "fdel" ? "danger" : ""}" data-act="pj-f-del">${icH("trash")}${u.confirm === "fdel" ? "Confirm delete" : "Delete"}</button></div></div>${tabsHTML("filter", f)}`);
  }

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
    return String(html`<div class="pv pv-${view.kind} ${R.ro ? "ro" : ""}" data-pv data-ok="${kind}" data-oid="${o.id}" data-vid="${view.id}">${errs.length ? html`<div class="banner">This view's filter has a problem: ${errs[0]}</div>` : ""}${raw(inner)}</div>`);
  }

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
  /** What a direction (asc, desc) of sort key k is called. */
  function sortDirLabel(k, d) {
    const [asc, desc] = k === "title" ? ["A–Z", "Z–A"] : ["createdAt", "updatedAt"].includes(k) ? ["Oldest", "Newest"] : ["priority", "percent", "votes"].includes(k) ? ["Lowest", "Highest"] : ["Earliest", "Latest"];
    return d === "asc" ? asc : desc;
  }
  /** The choices of the Sort button; s: the view's sort. */
  const sortMenuHTML = (s, manual) => String(html`${SORTS.map(([k, l]) => k === "manual" ? html`<button class="pj-mi ${manual ? "on" : ""}" data-act="pj-sort" data-v="manual:asc">${l}</button>`
      : html`<div class="pj-sortrow"><span>${l}</span>${["asc", "desc"].map(d => html`<button class="chip btnchip ${s.by === k && s.dir === d ? "on" : ""}" data-act="pj-sort" data-v="${k}:${d}">${sortDirLabel(k, d)}</button>`)}</div>`)}`);
  /** The bar above a list: a project's flow, the sort and, with sections (secs), the columns switch (cols: on). */
  function listViewBarHTML(R, view, { secs, cols }) {
    const isP = R.kind === "project", p = R.o, u = ui(), s = listSort(view), manual = s.by === "manual";
    const sortLabel = I7s((SORTS.find(x => x[0] === s.by) || SORTS[0])[1]) + (manual ? "" : s.dir === "desc" ? " ↓" : " ↑");
    return html`<div class="filters pj-toolbar">${isP ? html`<label class="lbl">${I7("flowLbl", "Flow")} <select class="ctl sm" data-act-change="pj-flow" ${R.ro ? "disabled" : ""} aria-label="${I7("flowMode", "Flow mode")}">${FLOWS_().map(([k, l]) => html`<option value="${k}" ${(p.flow || "parallel") === k ? "selected" : ""}>${l}</option>`)}</select></label>` : ""}
      <span class="pj-popwrap"><button class="btn sm" data-act="pj-pop" data-v="sort" aria-expanded="${u.pop === "sort"}">${icH("list")}${I7("sortPre", "Sort:")} ${sortLabel}</button>${raw(popHTML("sort", sortMenuHTML(s, manual)))}</span>${secs ? html`<button class="btn sm ${cols ? "on" : ""}" data-act="pj-cols" aria-pressed="${!!cols}">${icH("grid")}${LX("w13b.cols", "Columns")}</button>` : ""}</div>`;
  }
  const secTitle = sec => sec.title || sec.name || "";
  /* C, what the parts of one list share: {R, p (the project), canDrag, rowOpts(t), plain: the list has no sections}; g: a group of
     listGroups, {sec: its section or null, id, items}. */
  /** The button that adds a task to a group. */
  const secAddHTML = g => html`<button class="icon-btn sm pj-secadd" data-act="pj-sec-add" data-v="${g.id}" aria-label="${PT("projects.addToSection", "Add a task to {section}", { section: g.sec ? secTitle(g.sec) : PT("projects.noSection", "No section") })}" title="${PT("projects.addTask", "Add task")}">${icH("plus")}</button>`;
  /** The up and down buttons of a section; p has more than one. */
  function secMovesHTML(p, g) {
    const si = p.sections.indexOf(g.sec), sn = p.sections.length, secName = secTitle(g.sec);
    return html`<button class="icon-btn sm pj-secmove" data-act="pj-sec-move" data-v="${g.sec.id}" data-d="-1" ${si === 0 ? "disabled" : ""} aria-label="${PT("projects.secUp", "Move section {name} up", { name: secName })}" title="${PT("projects.moveUp", "Move up")}">↑</button><button class="icon-btn sm pj-secmove" data-act="pj-sec-move" data-v="${g.sec.id}" data-d="1" ${si === sn - 1 ? "disabled" : ""} aria-label="${PT("projects.secDown", "Move section {name} down", { name: secName })}" title="${PT("projects.moveDown", "Move down")}">↓</button>`;
  }
  /** Rename and delete of a section, or the question before it is deleted. */
  const secEditHTML = (p, g) => ui().confirm === "secdel:" + g.sec.id
    ? html`<button class="btn danger sm" data-act="pj-sec-del" data-v="${g.sec.id}">${I7("delSecBtn", "Delete section")}</button><button class="btn sm" data-act="pj-back">${I7("keep", "Keep")}</button>`
    : html`${typeof secNoteBtnHTML === "function" ? raw(secNoteBtnHTML(p, g.sec)) : ""}<button class="icon-btn sm" data-act="pj-sec-rename" data-v="${g.sec.id}" aria-label="${I7("renameSec", "Rename section")}" title="Rename">${icH("edit")}</button><button class="icon-btn sm" data-act="pj-sec-del-ask" data-v="${g.sec.id}" aria-label="${I7("delSecA", "Delete section")}" title="${I7("delSecT", "Delete section (tasks move to No section)")}">${icH("trash")}</button>`;
  /** The buttons at the end of a group's heading: No section only has Add task. */
  const secToolsHTML = ({ p }, g) => html`<span class="pj-sectools">${secAddHTML(g)}${g.sec ? [p.sections.length > 1 ? secMovesHTML(p, g) : "", secEditHTML(p, g)] : ""}</span>`;
  /** A group's heading: grip, twisty, name (or the field that renames it; secLbl is markup), count, flow and buttons. */
  function secHeadHTML(C, g, key, collapsed, secLbl) {
    const { R, p } = C, canEdit = g.sec && !R.ro;
    const order = canEdit && p.sections.length > 1 ? html`<span class="pj-secgrip" draggable="true" data-sec-drag="${g.sec.id}" title="${PT("projects.secDrag", "Drag to reorder sections")}" aria-hidden="true">⋮⋮</span>` : "";
    const flowTag = g.sec && p.flow === "per-section" ? html`<button class="chip btnchip pj-secflow" data-act="pj-sec-flow" data-v="${g.sec.id}" ${R.ro ? "disabled" : ""} title="${I7("secFlowMode", "Section flow mode")}">${g.sec.flow === "sequential" ? I7("sequential", "Sequential") : "Parallel"}</button>` : "";
    const renaming = g.sec && ui().rename === "sec:" + g.sec.id;
    return String(html`<div class="group-h pj-sec-h" ${g.sec ? html`data-sec-head="${g.sec.id}"` : ""}>${order}<button class="twisty ${collapsed ? "" : "open"}" data-act="pj-twist" data-v="${key}" aria-label="Collapse section">${icH("arrowr")}</button>${renaming ? html`<form data-form="pj-sec-name" data-v="${g.sec.id}" class="pj-inline"><input class="ctl sm" name="name" value="${g.sec.title || g.sec.name || ""}" aria-label="Section name"></form>` : html`<span>${raw(secLbl)}</span>`}<span class="n">${g.items.length}</span>${flowTag}${R.ro ? "" : secToolsHTML(C, g)}</div>`);
  }
  /** One group of the list: its heading (not in a list without sections), notes, add-task field and rows. */
  function listGroupHTML(C, g) {
    const { R, p, canDrag, rowOpts, plain } = C;
    const key = g.sec ? "sec-" + g.sec.id : "sec-none-" + p.id;
    const collapsed = S.ui.expanded[key] === false;
    const secLbl = g.sec ? esc(g.sec.title || g.sec.name || PT("plan.untitledSection", "Untitled section")) : esc(PT("projects.noSection", "No section")); // markup: listOpen takes it as the list's label
    const head = plain ? "" : secHeadHTML(C, g, key, collapsed, secLbl);
    const adding = !R.ro && R.kind === "project" && ui().secAdd === (g.id || "__none") ? html`<form class="pj-secaddform" data-form="pj-sec-add" data-v="${g.id}"><input class="ctl sm" name="t" placeholder="${PT("projects.secAddPh", "Add a task to this section, then press Enter")}" aria-label="${PT("projects.addTask", "Add task")}" autocomplete="off"></form>` : "";
    return html`<div class="group pj-sec">${raw(head)}${g.sec && g.sec.notes && typeof secNotesHTML === "function" ? raw(secNotesHTML(g.sec)) : ""}${adding}${collapsed ? "" : html`${raw(listOpen(g.items.length > 0 && head && secLbl, "pj-sec-list", ` data-sec="${esc(g.id)}"`))}${raw(nestedRowsHTML(g.items, rowOpts))}${!g.items.length && !plain ? html`<p class="muted pj-drop-empty">${canDrag ? I7("dropHere", "Drop tasks here") : I7("noTasks", "No tasks")}</p>` : ""}</div>`}</div>`;
  }
  /** The references at the end of a list. */
  function listRefsHTML(view, refs, noProject) {
    const key = "refs-" + view.id, collapsed = S.ui.expanded[key] === false, rn = esc(PT("w11s.refs", "References")); // markup: listHTML takes it as the list's label
    return html`<div class="group pj-refs"><div class="group-h"><button class="twisty ${collapsed ? "" : "open"}" data-act="pj-twist" data-v="${key}" aria-label="Collapse references">${icH("arrowr")}</button>${icH("ref")} ${raw(rn)}<span class="n">${refs.length}</span></div>${collapsed ? "" : raw(listHTML(refs, { noProject }, rn))}</div>`;
  }
  /** What an empty list says. */
  function emptyListHTML(R) {
    if (R.kind !== "project") return emptyHTML("filter", "No matching tasks", "Nothing matches this filter right now.");
    return R.ro ? emptyHTML("list", "Nothing here", "This project has no open tasks.") : emptyHTML("list", "No tasks yet", "Add the first next action above.");
  }
  /** The list view: sections with headings, rows (draggable in manual order, sequence-held tasks dimmed), add-task inputs, references and the "show completed" toggle. */
  function listViewHTML(R, view, tasks) {
    const isP = R.kind === "project", p = R.o;
    const canDrag = isP && listSort(view).by === "manual" && !R.ro;
    const later = isP ? Engine.laterInSequence(p, all()) : new Set();
    const { groups, refs, hiddenDone } = listGroups(R, view, tasks);
    const secs = isP && (p.sections || []).length, cols = secs && lpGet("pjColumns", {})[p.id];
    const rowOpts = t => ({ later: later.has(t.id), noProject: isP, drag: canDrag && !isDoneStatus(t) });
    const h = [listViewBarHTML(R, view, { secs, cols })];
    if (cols) h.push(raw(w13h("colsHTML", R, view, { groups, rowOpts, reorder: listReorder, secReorder: sectionsReorder }))); // project-tools.js
    else h.push(html`<div class="pj-list">${groups.map(g => listGroupHTML({ R, p, canDrag, rowOpts, plain: !secs }, g))}</div>`);
    if (!cols && !refs.length && !groups.some(g => g.items.length)) h.push(raw(emptyListHTML(R)));
    if (isP && !R.ro) h.push(html`<form class="inline-add" data-form="pj-add-sec"><input class="ctl" name="name" placeholder="${I7("addSecPh", "+ Add section")}" aria-label="${I7("addSec", "Add section")}"></form>`);
    if (refs.length) h.push(listRefsHTML(view, refs, isP));
    h.push(raw(doneToggle("pv-" + view.id, hiddenDone, { noProject: isP })));
    return String(html`${h}`);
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
  const colSourceHTML = (R, v) => R.kind !== "project" || R.ro ? "" : html`<div class="filters pj-kbsrc"><span class="lbl">${LX("r10v.kbCols", "Columns")}</span><span class="seg sm" role="group" aria-label="${LX("r10v.kbCols", "Columns")}">${[["", LX("r10v.kbStatus", "Status")], ["sections", LX("r10v.kbSections", "Sections")]].map(([m, l]) => html`<button type="button" class="${(v.bucketMode === "sections") === !!m ? "on" : ""}" data-act="pj-kb-src" data-v="${m}" aria-pressed="${(v.bucketMode === "sections") === !!m}">${l}</button>`)}</span></div>`;
  /** A section-columns board: one column per section (No section first), its cards, an add-card box each and "+ Add a section". */
  function secKanbanHTML(R, v, groups, canAdd) {
    const cols = secBuckets(R).map(b => {
      const list = groups[b.id] || [];
      const add = canAdd ? html`<form class="kb-add" data-form="pj-add-card" data-v="${b.id}"><input class="ctl sm" name="t" placeholder="${LX("r10v.kbAddCard", "+ Add a card")}" aria-label="${LX("r10v.kbAddTo", "Add a card to {name}", { name: b.name })}"></form>` : "";
      return html`<div class="kb-col" data-bucket="${b.id}"><div class="kb-h"><span class="kb-name">${b.name}</span><span class="n kb-count">${list.length}</span></div><div class="kb-body" data-bucket="${b.id}">${list.map(t => raw(cardHTML(t, R)))}</div>${add}</div>`;
    });
    const addSec = R.ro ? "" : html`<div class="kb-col kb-new"><form data-form="pj-add-sec"><input class="ctl sm" name="name" placeholder="${LX("r10v.kbAddSec", "+ Add a section")}" aria-label="${LX("r10v.kbAddSec", "+ Add a section")}"></form></div>`;
    return String(html`${colSourceHTML(R, v)}<div class="kanban-wrap"><div class="kb kb-secs" data-vid="${v.id}">${cols}${addSec}</div></div>`);
  }

  /** Kanban tasks grouped by bucket id ({bucketId: [tasks]}); filter-based buckets go through kbFilterGroups (js/projects/kanban-filter-buckets.js). */
  function kanbanGroups(R, v, tasks) {
    if (secCols(R, v)) { const g = {}; secBuckets(R).forEach(b => { g[b.id] = []; }); shownTasks(R, v, tasks).forEach(t => { const k = "sec:" + (t.sectionId && g["sec:" + t.sectionId] ? t.sectionId : ""); g[k].push(t); }); Object.values(g).forEach(list => list.sort(posCmp(v.id))); return g; } // Todoist: sections as columns
    if (v.bucketMode === "filter" && typeof kbFilterGroups === "function") return kbFilterGroups(R, v, shownTasks(R, v, tasks), fCompile); // Vikunja filter-based buckets (js/projects/kanban-filter-buckets.js)
    const g = {}; v.buckets.forEach(b => { g[b.id] = []; });
    shownTasks(R, v, tasks).forEach(t => { const b = bucketOf(v, t); if (g[b]) g[b].push(t); });
    Object.values(g).forEach(list => list.sort(posCmp(v.id)));
    return g;
  }
  /** A kanban card for task t: cover, title, done box, due (overdue / today), project, tags, subtask and checklist counts, priority. */
  function cardHTML(t, R) {
    const T = today(), done = isDoneStatus(t), over = isOpen(t) && t.due && dateOf(t.due) < T;
    const cover = t.coverId && (t.attachments || []).find(a => a.id === t.coverId);
    const p = S.projects[t.projectId], meta = [];
    if (t.due) meta.push(html`<span class="${over ? "m-over" : dateOf(t.due) === T ? "m-today" : ""}">${over ? icH("clock") : icH("today")}${fmtWhen(t.due)}</span>`);
    if (t.priority && S.settings.priorities !== false && t.priority >= 2) meta.push(html`<span class="prio ${prioClass(t.priority)}">${prioLabel(t.priority)}</span>`);
    (t.tags || []).forEach(l => meta.push(html`<span class="m-label" style="color:${tagInk(l)};--tc:${tagColor(l)}">#${l}</span>`));
    if ((t.steps || []).length) { const d = t.steps.filter(s => s.done).length; meta.push(html`<span class="${d === t.steps.length ? "m-today" : ""}">${icH("steps")}${d}/${t.steps.length}</span>`); }
    if (t.percent && !done) meta.push(html`<span>${t.percent}%</span>`);
    if ((t.comments || []).length) meta.push(html`<span title="Comments">${icH("note")}${t.comments.length}</span>`);
    if (t.assignee) meta.push(html`<span>${icH("person")}${t.assignee}</span>`);
    if (R.kind === "filter" && p) meta.push(html`<span><span class="dot" style="background:${p.color || "var(--muted)"};margin:0;width:8px;height:8px"></span>${p.name}</span>`);
    const ref = p && p.identifier && t.num ? html`<span class="mono kb-ref">${p.identifier}-${t.num}</span>` : "";
    return String(html`<div class="kb-card ${done ? "is-done" : ""} ${t.color ? "has-color" : ""}" data-act="open" data-id="${t.id}" data-kb-card="${t.id}" ${R.ro || window.Sortable ? "" : raw(`draggable="true"`)} ${t.color ? html`style="--tc:${safeColor(t.color)}"` : ""}>${cover ? html`<img class="kb-cover" src="${attSrc(cover, t)}" alt="">` : ""}<div class="kb-title">${ref}${done ? icH("check", "i kb-done") : ""}${t.title || html`<em>Untitled</em>`}</div>${meta.length ? html`<div class="row-meta">${meta}</div>` : ""}</div>`);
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
      if (b.collapsed) return html`<div class="kb-col collapsed" data-bucket="${b.id}"><button class="kb-collapsed-btn" data-act="pj-b-collapse" data-v="${b.id}" title="Expand column"><span>${b.name}</span><span class="n ${full ? "full" : ""}">${count}</span></button></div>`;
      const pop = `pop-b:${b.id}`;
      const renaming = u.rename === "b:" + b.id;
      const miH = (...a) => raw(mi(...a)), at = `data-v="${esc(b.id)}"`; // mi() takes its extra attributes as markup
      const menu = popHTML(pop, String(html`<form data-form="pj-b-limit" data-v="${b.id}" class="pj-limit"><label class="lbl">WIP limit <input class="ctl sm" type="number" min="0" name="limit" value="${lim || ""}" placeholder="None" aria-label="WIP limit"></label><button class="btn sm">Set</button></form>
        ${miH("pj-b-rename", "Rename", "edit", at)}${miH("pj-b-done", v.doneBucket === b.id ? "Unmark as done column" : "Mark as done column", "done", at)}${def === b.id && v.defaultBucket === b.id ? "" : miH("pj-b-default", "Make default column", "inbox", at)}${miH("pj-b-collapse", "Collapse", "arrowd", at)}
        ${i > 0 ? miH("pj-b-move", "Move left", "", `${at} data-d="-1"`) : ""}${i < v.buckets.length - 1 ? miH("pj-b-move", "Move right", "", `${at} data-d="1"`) : ""}
        ${BUCKET_MENU.map(f => { try { return raw(f(R, v, b) || ""); } catch (e) { console.error(e); return ""; } })}<div class="pj-sep"></div>${v.buckets.length > 1 ? (u.confirm === "bdel:" + b.id ? html`<p class="pj-confirm">Its ${n} task${n === 1 ? "" : "s"} move to the default column.</p><button class="btn danger sm" data-act="pj-b-del" data-v="${b.id}">Delete column</button>` : miH("pj-b-del-ask", "Delete", "trash", at)) : html`<p class="muted pj-confirm">The last column can't be deleted.</p>`}`));
      return html`<div class="kb-col ${full ? "is-full" : ""}" data-bucket="${b.id}">
        <div class="kb-h">${renaming ? html`<form data-form="pj-b-name" data-v="${b.id}" class="pj-inline"><input class="ctl sm" name="name" value="${b.name}" aria-label="Column name"></form>` : html`<button class="kb-name" ${R.ro ? "disabled" : html`data-act="pj-b-rename" data-v="${b.id}"`} title="Rename">${b.name}</button>`}
          ${count ? html`<span class="n kb-count ${full ? "full" : ""}" title="${lim ? `Limit ${lim}` : "Tasks"}">${count}</span>` : ""}${v.doneBucket === b.id ? html`<span class="kb-role" title="Tasks moved here are marked done">${icH("check")}Done</span>` : ""}${def === b.id ? html`<span class="kb-role" title="New tasks land here">Default</span>` : ""}
          <span class="sp"></span>${R.ro ? "" : html`<span class="pj-popwrap"><button class="icon-btn sm" data-act="pj-pop" data-v="${pop}" aria-label="Column options">${icH("dots")}</button>${raw(menu)}</span>`}</div>
        <div class="kb-body" data-bucket="${b.id}">${raw(typeof RenderPerf !== "undefined" ? RenderPerf.win(list, t => cardHTML(t, R), { kind: "card" }) : list.map(t => cardHTML(t, R)).join(""))}</div>
        ${canAdd ? html`<form class="kb-add" data-form="pj-add-card" data-v="${b.id}"><input class="ctl sm" name="t" placeholder="${full ? `Full (limit ${lim})` : "+ Add a card"}" ${full ? "disabled" : ""} aria-label="Add a card to ${b.name}"></form>` : ""}</div>`;
    });
    return String(html`${colSourceHTML(R, v)}<div class="kanban-wrap"><div class="kb" data-vid="${v.id}">${cols}${R.ro ? "" : html`<div class="kb-col kb-new"><form data-form="pj-add-col"><input class="ctl sm" name="name" placeholder="+ Add a column" aria-label="Add a column"></form></div>`}</div></div>`);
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
    let rows = shownTasks(R, v, tasks);
    rows = rows.sort(sort.length ? cmpBy(sort.map(([c, d]) => [TCOLS[c].val, d])) : (a, b) => +isDoneStatus(a) - +isDoneStatus(b) || (R.kind === "project" ? manualCmp(v.id)(a, b) : byDefault(a, b)));
    const picker = popHTML("cols", String(html`<div class="pj-colpick">${Object.keys(TCOLS).map(k => html`<label><input type="checkbox" data-act-change="pj-tcol" data-v="${k}" ${cols.includes(k) ? "checked" : ""}> ${TCOLS[k].label}</label>`)}</div>`));
    const th = cols.map(c => { const i = sort.findIndex(s => s[0] === c); const s = sort[i]; return html`<th class="${s ? "sorted" : ""} tc-${c}" data-act="pj-tsort" data-v="${c}" title="Click to sort; Ctrl/Cmd or Shift-click to add a secondary sort" aria-sort="${s ? (s[1] === "asc" ? "ascending" : "descending") : "none"}">${TCOLS[c].label}${s ? html`<span class="tb-arrow">${s[1] === "asc" ? "▲" : "▼"}${sort.length > 1 ? html`<sub>${i + 1}</sub>` : ""}</span>` : ""}</th>`; });
    const trOf = t => String(html`<tr data-act="open" data-id="${t.id}" class="${isDoneStatus(t) ? "is-done" : ""} ${S.openId === t.id ? "sel" : ""}">${cols.map(c => html`<td class="tc-${c}">${raw(TCOLS[c].html(t))}</td>`)}</tr>`);
    const body = typeof RenderPerf !== "undefined" ? RenderPerf.win(rows, trOf, { kind: "tr", cols: cols.length }) : rows.map(trOf).join(""); // wave 11: long tables in windows (js/core/render-perf.js)
    return String(html`<div class="filters pj-toolbar"><span class="pj-popwrap"><button class="btn sm" data-act="pj-pop" data-v="cols" aria-expanded="${u.pop === "cols"}">${icH("table")}Columns</button>${raw(picker)}</span>${sort.length ? html`<button class="btn sm" data-act="pj-tsort-clear">Clear sort</button><span class="muted">${sort.map(([c, d], j) => html`${j ? ", then " : ""}${TCOLS[c].label} ${d === "asc" ? "↑" : "↓"}`)}</span>` : ""}</div>
      <div class="tb-wrap"><table class="tb"><thead><tr>${th}</tr></thead><tbody>${body ? raw(body) : html`<tr><td colspan="${cols.length}" class="muted">No tasks to show.</td></tr>`}</tbody></table></div>
      ${R.kind === "project" && !R.ro ? html`<form class="inline-add" data-form="pj-add-row"><input class="ctl" name="t" placeholder="+ Add a task" aria-label="Add a task"></form>` : ""}`);
  }

  /* ---------- binding after render (drag & drop) ---------- */
  let sortables = [];
  /** Bind drag-and-drop for the rendered views (Sortable lists and kanban columns with their limits, Gantt bars), dropping the previous bindings. */
  function bindViews() {
    sortables.forEach(s => { try { s.destroy(); } catch (e) { /* stopped already */ } }); sortables = [];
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

  /* ---------- header & view actions ---------- */
  const withP = fn => (el, ev) => { const r = routeOwner(); if (!r || r.kind !== "project") return; fn(r.o, el, ev); };
  const closePop = () => { const u = ui(); u.pop = null; u.confirm = null; };
  H["pj-pop"] = el => { const u = ui(); u.pop = u.pop === el.dataset.v ? null : el.dataset.v; u.confirm = null; scheduleRender(); };
  H["pj-back"] = () => { ui().confirm = null; scheduleRender(); };
  H["pj-twist"] = el => { const k = el.dataset.v; S.ui.expanded[k] = S.ui.expanded[k] === false; scheduleRender(); };
  H["pj-view"] = el => { const r = routeOwner(); if (!r) return; r.o.viewId = el.dataset.v; closePop(); saveOwner(r.kind, r.o); };
  H["pj-complete-ask"] = () => { ui().confirm = "pcomplete"; scheduleRender(); };
  H["pj-complete"] = withP(p => { closePop(); completeProject(p.id); });

  H["pj-cancel"] = withP(p => { closePop(); cancelProject(p.id); });
  H["pj-reactivate"] = withP(p => { closePop(); reactivateProject(p.id); });
  H["pj-archive"] = withP(p => { closePop(); archiveProject(p.id, true); toast(I7("t.ArchivedItsreadonlyuntilyouunarchiveit", "Archived “{name}”. It's read-only until you unarchive it.", { name: p.name }), () => archiveProject(p.id, false)); });
  H["pj-unarchive"] = withP(p => { closePop(); archiveProject(p.id, false); });
  H["pj-dup"] = withP(p => { closePop(); const np = duplicateProject(p.id); if (np) go("project-" + np.id); });
  H["pj-focus"] = withP(p => {
    closePop();
    if (!p.focused && Object.values(S.projects).filter(x => !x.deletedAt && x.focused).length >= FOCUS_MAX) { toast(I7("t.YoucanstaruptopriorityprojectsUnstaronef", "You can star up to {FOCUS_MAX} priority projects. Unstar one first.", { FOCUS_MAX: FOCUS_MAX })); scheduleRender(); return; }
    p.focused = !p.focused; saveProject(p);
  });
  H["pj-fav"] = withP(p => { closePop(); p.favorite = !p.favorite; saveProject(p); });
  H["pj-del-ask"] = withP(p => { closePop(); scheduleRender(); w13b().then(W => W.delProject(p.id)); }); // project-tools.js: one chooser, the setting
  H["pj-cols"] = withP(p => { const m = Object.assign({}, lpGet("pjColumns", {})); if (m[p.id]) delete m[p.id]; else m[p.id] = true; lpSet("pjColumns", m); renderBody(); });
  H["pjl-menu"] = (el, e, c) => { e.stopPropagation(); const r = el.getBoundingClientRect(); openProjMenu(c.v, r.left, r.bottom); };

  // list
  H["pj-flow"] = withP((p, el) => {
    const flow = el.value, prev = p.flow || "parallel";
    if (flow === "per-section" && prev !== "per-section") {
      const secs = p.sections || [], anySet = secs.some(s => s.flow);
      if (!anySet) secs.forEach(s => { s.flow = prev === "seq-section" ? "sequential" : "parallel"; });
    }
    p.flow = flow; el.blur(); saveProject(p);
  });
  H["pj-sort"] = el => { const c = ctxOf(el) || ctxOf(null); if (!c) return; const [by, dir] = el.dataset.v.split(":"); c.view.sort = { by, dir }; closePop(); c.save(); };
  H["pj-sec-rename"] = el => { ui().rename = "sec:" + el.dataset.v; ui().focus = `[data-form="pj-sec-name"][data-v="${el.dataset.v}"] input`; scheduleRender(); };
  H["form:pj-sec-name"] = form => {
    const p = (routeOwner() || {}).o; const s = p && (p.sections || []).find(x => x.id === form.dataset.v);
    const name = form.name.value.trim(); ui().rename = null;
    if (s && name) { s.title = name; s.name = name; saveProject(p); }
    form.querySelector("input").blur(); scheduleRender();
  };
  H["pj-sec-flow"] = withP((p, el) => { const s = (p.sections || []).find(x => x.id === el.dataset.v); if (!s || p.status === "archived") return; s.flow = s.flow === "sequential" ? "parallel" : "sequential"; saveProject(p); });
  /** Move a section to a new index in its project (Mindwtr: drag the grip, or Move up/down). */
  function sectionsReorder(pid, sid, index) {
    const p = S.projects[pid]; if (!p || p.status === "archived") return false;
    const a = p.sections || [], i = a.findIndex(s => s.id === sid); if (i < 0) return false;
    const j = Math.max(0, Math.min(index, a.length - 1)); if (i === j) return false;
    const [s] = a.splice(i, 1); a.splice(j, 0, s); saveProject(p); return true;
  }
  H["pj-sec-move"] = withP((p, el) => {
    const i = (p.sections || []).findIndex(s => s.id === el.dataset.v);
    if (sectionsReorder(p.id, el.dataset.v, i + (+el.dataset.d))) focusLater(`[data-act="pj-sec-move"][data-v="${el.dataset.v}"][data-d="${el.dataset.d}"]:not([disabled])`);
  });
  H["pj-sec-del-ask"] = el => { ui().confirm = "secdel:" + el.dataset.v; scheduleRender(); };
  H["pj-sec-del"] = withP((p, el) => {
    const id = el.dataset.v; ui().confirm = null;
    p.sections = (p.sections || []).filter(s => s.id !== id); saveProject(p);
    all().filter(t => t.projectId === p.id && t.sectionId === id).forEach(t => { t.sectionId = null; saveTask(t); });
  });
  H["pj-sec-add"] = el => { const u = ui(); const k = el.dataset.v || "__none"; u.secAdd = u.secAdd === k ? null : k; if (u.secAdd) { u.focus = `[data-form="pj-sec-add"][data-v="${el.dataset.v || ""}"] input`; S.ui.expanded[el.dataset.v ? "sec-" + el.dataset.v : "sec-none-" + ((routeOwner() || {}).o || {}).id] = true; } scheduleRender(); };
  H["form:pj-sec-add"] = form => {
    const p = (routeOwner() || {}).o; const text = form.t.value; if (!p || p.status === "archived" || !text.trim()) return;
    const sid = form.dataset.v && (p.sections || []).some(s => s.id === form.dataset.v) ? form.dataset.v : null;
    const t = quickAdd(text, { projectId: p.id, sectionId: sid, status: "next" });
    if (t && t.projectId === p.id && (t.sectionId || null) !== sid) updateTask(t.id, { sectionId: sid });
    form.t.value = ""; focusLater(`[data-form="pj-sec-add"][data-v="${form.dataset.v || ""}"] input`);
  };
  H["pj-tag-filter"] = (el, e, c) => { const f = pjl(); f.tag = c.v; f.status = "active"; go("projects"); };
  H["form:pj-add-sec"] = form => {
    const p = (routeOwner() || {}).o; const name = form.name.value.trim(); if (!p || !name || p.status === "archived") return;
    p.sections = p.sections || [];
    const s = { id: newId(), title: name, name }; if (p.flow === "per-section") s.flow = "parallel";
    p.sections.push(s); saveProject(p); form.name.value = "";
    focusLater('[data-form="pj-add-sec"] input');
  };

  // kanban
  H["pj-b-rename"] = el => { const u = ui(); u.pop = null; u.rename = "b:" + el.dataset.v; u.focus = `[data-form="pj-b-name"][data-v="${el.dataset.v}"] input`; scheduleRender(); };
  H["form:pj-b-name"] = form => { const name = form.name.value.trim(); ui().rename = null; form.querySelector("input").blur(); bucketAction(form, (c, b) => { if (name) b.name = name; }); scheduleRender(); };
  H["form:pj-b-limit"] = form => { const n = Math.max(0, parseInt(form.limit.value, 10) || 0); form.limit.blur(); closePop(); bucketAction(form, (c, b) => { b.limit = n; }); };
  H["pj-b-done"] = el => { closePop(); bucketAction(el, (c, b) => { c.view.doneBucket = c.view.doneBucket === b.id ? null : b.id; }); };
  H["pj-b-default"] = el => { closePop(); bucketAction(el, (c, b) => { c.view.defaultBucket = b.id; }); };
  H["pj-b-collapse"] = el => { closePop(); bucketAction(el, (c, b) => { b.collapsed = !b.collapsed; }); };
  H["pj-b-move"] = el => { closePop(); bucketAction(el, (c, b) => { const a = c.view.buckets, i = a.indexOf(b), j = i + (+el.dataset.d); if (j < 0 || j >= a.length) return; a.splice(i, 1); a.splice(j, 0, b); }); };
  H["pj-b-del-ask"] = el => { ui().confirm = "bdel:" + el.dataset.v; scheduleRender(); };
  H["pj-b-del"] = el => { closePop(); bucketAction(el, deleteBucket); };
  H["form:pj-add-card"] = form => {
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
  H["pj-kb-src"] = el => { const c = ctxOf(el); if (!c || c.ro || c.kind !== "project") return; if (el.dataset.v === "sections") c.view.bucketMode = "sections"; else if (c.view.bucketMode === "sections") delete c.view.bucketMode; c.save(); scheduleRender(); };
  H["form:pj-add-col"] = form => {
    const c = ctxOf(form); const name = form.name.value.trim(); if (!c || c.ro || !name) return;
    c.view.buckets = c.view.buckets || []; c.view.buckets.push({ id: newId(), name, limit: 0 });
    if (!c.view.defaultBucket) c.view.defaultBucket = c.view.buckets[0].id;
    form.name.value = ""; c.save(); focusLater('[data-form="pj-add-col"] input');
  };

  // table
  H["pj-tsort"] = (el, ev) => {
    const c = ctxOf(el); if (!c) return; const col = el.dataset.v; let s = tableSort(c.view);
    const multi = ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey);
    const i = s.findIndex(x => x[0] === col);
    if (multi) { if (i >= 0) s[i] = [col, s[i][1] === "asc" ? "desc" : "asc"]; else s.push([col, "asc"]); }
    else s = i >= 0 && s.length === 1 ? [[col, s[0][1] === "asc" ? "desc" : "asc"]] : [[col, "asc"]];
    c.view.sort = s; c.save();
  };
  H["pj-tsort-clear"] = el => { const c = ctxOf(el); if (!c) return; c.view.sort = []; c.save(); };
  H["pj-tcol"] = el => {
    const c = ctxOf(el) || ctxOf(null); if (!c) return;
    let cols = (Array.isArray(c.view.cols) && c.view.cols.length ? c.view.cols : DEFAULT_COLS).slice();
    const k = el.dataset.v;
    if (el.checked && !cols.includes(k)) { const order = Object.keys(TCOLS); cols.push(k); cols.sort((a, b) => order.indexOf(a) - order.indexOf(b)); }
    if (!el.checked) cols = cols.filter(x => x !== k);
    if (!cols.length) cols = ["title"];
    c.view.cols = cols; c.save();
  };
  H["form:pj-add-row"] = form => { const c = ctxOf(form); const text = form.t.value; if (!c || c.ro || c.kind !== "project" || !text.trim()) return; quickAdd(text, { projectId: c.o.id, status: "next" }); form.t.value = ""; focusLater('[data-form="pj-add-row"] input'); };

  // gantt
  H["pj-grange"] = el => { const c = ctxOf(el); if (!c || !el.value) return; const r = ganttRange(c.view); c.view.range = { from: r.from, to: r.to, [el.dataset.v]: el.value }; el.blur(); c.save(); };
  H["pj-gundated"] = el => { const c = ctxOf(el); if (!c) return; c.view.showUndated = el.checked; c.save(); };
  H["form:pj-add-gantt"] = form => { const c = ctxOf(form); const text = form.t.value; if (!c || c.ro || c.kind !== "project" || !text.trim()) return; quickAdd(text, { projectId: c.o.id, status: "next", start: today(), end: today() }); form.t.value = ""; focusLater('[data-form="pj-add-gantt"] input'); };

  // saved filter header
  const withF = fn => el => { const r = routeOwner(); if (!r || r.kind !== "filter") return; fn(r.o, el); };
  H["pj-f-fav"] = withF(f => { f.favorite = !f.favorite; saveSettings(); });
  H["pj-f-home"] = withF(f => { setSetting("homeRoute", "filter-" + f.id); toast(I7("t.isnowyourhomeview", "“{name}” is now your home view", { name: f.name })); });
  H["pj-f-del"] = withF(f => {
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
    return String(html`<div class="pj-modal"><h2>Views</h2><p class="sub">Each view shows ${c.kind === "project" ? "this project's" : "this filter's"} tasks its own way. A view filter limits which tasks appear in it.</p>
      <div class="pj-vlist">${o.views.map((v, i) => html`<div class="pj-vrow" data-vrow="${v.id}"><span class="pj-vkind">${icH(v.kind)}${(KINDS.find(k => k[0] === v.kind) || [0, v.kind])[1]}</span>
        <input class="ctl sm" data-act-change="pj-v-title" data-v="${v.id}" value="${v.title || ""}" aria-label="View title">
        <span class="pj-vf"><input class="ctl sm mono" data-act-change="pj-v-filter" data-pj-validate data-v="${v.id}" value="${v.filter || ""}" placeholder="Filter, e.g. done = false" aria-label="View filter"><span class="pj-err">${(fValidate(v.filter)[0]) || ""}</span></span>
        <span class="pj-vbtns"><button class="icon-btn sm" data-act="pj-v-move" data-v="${v.id}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="Move up" title="Move up">${icH("arrowr", "i up")}</button><button class="icon-btn sm" data-act="pj-v-move" data-v="${v.id}" data-d="1" ${i === o.views.length - 1 ? "disabled" : ""} aria-label="Move down" title="Move down">${icH("arrowd")}</button><button class="icon-btn sm" data-act="pj-v-dup" data-v="${v.id}" aria-label="${LX("w12u.dupView", "Duplicate view")}" title="${LX("w12u.dupView", "Duplicate view")}">${icH("copy")}</button><button class="icon-btn sm" data-act="pj-v-del" data-v="${v.id}" ${raw(o.views.length <= 1 ? "disabled title=\"A project needs at least one view\"" : `title="Delete view"`)} aria-label="Delete view">${icH("trash")}</button></span></div>`)}</div>
      <form class="stack pj-addview" data-form="pj-add-view"><h3>Add a view</h3><div class="hstack"><input class="ctl" name="title" placeholder="Title" aria-label="View title" required><select class="ctl" name="kind" aria-label="View type">${KINDS.map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></div>
        <input class="ctl mono" name="filter" data-pj-validate placeholder="Optional filter, e.g. priority >= 3 && done = false" aria-label="Filter"><span class="pj-err">${errs}</span>
        <div class="row-btns"><button class="btn primary">Add view</button><button type="button" class="btn" data-act="close-modal">Done</button></div></form></div>`);
  }
  const reViews = () => openModal(viewsModalHTML());
  H["pj-views"] = () => { closePop(); ui().addViewErr = ""; scheduleRender(); reViews(); };
  function viewById(id) { const c = ctxOf(null); return c && { c, v: c.o.views.find(x => x.id === id) }; }
  H["pj-v-title"] = el => { const r = viewById(el.dataset.v); if (!r || !r.v) return; r.v.title = el.value.trim() || r.v.title; r.c.save(); };
  H["pj-v-filter"] = el => { const r = viewById(el.dataset.v); if (!r || !r.v) return; const errs = fValidate(el.value); const out = el.parentNode.querySelector(".pj-err"); if (out) out.textContent = errs[0] || ""; if (errs.length) return; r.v.filter = el.value.trim(); r.c.save(); };
  H["pj-v-move"] = el => { const r = viewById(el.dataset.v); if (!r || !r.v) return; const a = r.c.o.views, i = a.indexOf(r.v), j = i + (+el.dataset.d); if (j < 0 || j >= a.length) return; a.splice(i, 1); a.splice(j, 0, r.v); r.c.save(); reViews(); };
  H["pj-v-del"] = el => { const r = viewById(el.dataset.v); if (!r || !r.v) return; const o = r.c.o; if (o.views.length <= 1) { toast("Keep at least one view."); return; } o.views = o.views.filter(x => x !== r.v); if (o.viewId === r.v.id) o.viewId = o.views[0].id; r.c.save(); reViews(); };
  /* Duplicate a view (AppFlowy grid.settings.duplicateView; wave 12): a copy of its layout, filter, sorts,
     columns and settings right after it; kanban cards keep their columns in the copy. */
  H["pj-v-dup"] = el => {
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

  H["form:pj-add-view"] = form => {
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
    return String(html`<div class="pj-modal"><h2>${isNew ? "New project" : "Edit project"}</h2>
      <form class="stack" data-form="pj-project" data-id="${isNew ? "" : p.id}" autocomplete="off">
        <label class="lbl">Name<input class="ctl" name="name" value="${p.name}" required maxlength="250"></label>
        <div class="pj-grid2"><label class="lbl">Parent project<select class="ctl" name="parentId"><option value="">None (top level)</option>${parents.map(x => html`<option value="${x.id}" ${p.parentId === x.id ? "selected" : ""}>${x.name}</option>`)}</select></label>
        <label class="lbl">Area<select class="ctl" name="areaId" data-act-change="pj-area-sel"><option value="">No area</option>${areas.map(a => html`<option value="${a.id}" ${p.areaId === a.id ? "selected" : ""}>${a.name}</option>`)}<option value="__new">+ New area…</option></select><input class="ctl" name="newArea" placeholder="New area name" hidden aria-label="New area name"></label></div>
        <div class="lbl">Colour${raw(swatches(p.inheritColor ? "" : p.color).replace('<div class="pj-swatches" role="radiogroup" aria-label="Colour">', String(html`<div class="pj-swatches" role="radiogroup" aria-label="Colour"><label class="pj-sw pj-sw-area" title="${PT("projects.useAreaColour", "Use the area's colour")}"><input type="radio" name="color" value="__area" ${p.inheritColor ? "checked" : ""}><span>${PT("projects.areaColourShort", "Area")}</span></label>`)))}</div>
        <div class="pj-grid2"><label class="lbl">Identifier<input class="ctl mono" name="identifier" value="${p.identifier || ""}" maxlength="10" placeholder="e.g. MOVE" data-pj-upper><span class="pj-err" data-err="identifier"></span></label>
        <label class="lbl">Status<select class="ctl" name="status">${[["active", "Active"], ["waiting", "Waiting"], ["someday", "Someday"]].map(([k, l]) => html`<option value="${k}" ${st === k ? "selected" : ""}>${l}</option>`)}</select></label></div>
        <label class="lbl">${I7("flowLbl", "Flow")}<select class="ctl" name="flow">${FLOWS_().map(([k, l]) => html`<option value="${k}" ${(p.flow || "parallel") === k ? "selected" : ""}>${l}</option>`)}</select></label>
        <div class="pj-grid3"><label class="lbl">Start<input class="ctl" type="date" name="start" value="${p.start ? dateOf(p.start) : ""}"></label><label class="lbl">Due<input class="ctl" type="date" name="due" value="${p.due ? dateOf(p.due) : ""}"></label><label class="lbl">Review on<input class="ctl" type="date" name="reviewAt" value="${p.reviewAt ? dateOf(p.reviewAt) : ""}"></label></div>${raw(reviewEveryFieldHTML(p))}
        <label class="lbl">${PT("projects.tagsField", "Tags")}<input class="ctl" name="tags" value="${projTags(p).join(", ")}" placeholder="${PT("projects.tagsPh", "e.g. client, q3 (comma separated)")}" list="pjTagList" autocomplete="off"><datalist id="pjTagList">${[...new Set(Object.values(S.projects).flatMap(projTags).concat(allTags()))].sort().map(x => html`<option value="${x}">`)}</datalist></label>
        <label class="lbl">Support notes<textarea class="ctl" name="notes" rows="4" placeholder="Planning notes and reference material (markdown)">${p.notes || ""}</textarea></label>
        <label class="pj-check"><input type="checkbox" name="favorite" ${p.favorite ? "checked" : ""}> Favourite (shown at the top of the sidebar)</label>
        <div class="row-btns"><button class="btn primary">${isNew ? "Create project" : "Save"}</button><button type="button" class="btn" data-act="close-modal">Cancel</button></div>
      </form></div>`);
  }
  H["new-project"] = el => { const pre = {}; if (el && el.dataset && el.dataset.parent && S.projects[el.dataset.parent]) { pre.parentId = el.dataset.parent; pre.areaId = S.projects[el.dataset.parent].areaId || null; } if (el && el.dataset && el.dataset.area) pre.areaId = el.dataset.area; closePop(); openModal(projectModalHTML(null, pre)); focusModal(); };
  H["edit-project"] = el => { const id = (el && el.dataset && el.dataset.id) || (routeOwner() || {}).o?.id; const p = S.projects[id]; if (!p) return; closePop(); openModal(projectModalHTML(p)); focusModal(); };
  H["pj-area-sel"] = el => { const inp = el.parentNode.querySelector('[name="newArea"]'); if (inp) { inp.hidden = el.value !== "__new"; if (!inp.hidden) inp.focus(); } };
  /** Focus the modal's first text field a moment after it opens, unless the user has already moved to a text field of it. */
  function focusModal() {
    setTimeout(() => {
      const TEXT = "input:not([type=radio]):not([type=checkbox]):not([hidden])", a = document.activeElement;
      if (a && a.closest && a.closest("#modalWrap") && a.matches(TEXT + ",textarea,select")) return;
      const el = $("#modalWrap " + TEXT); if (el) el.focus();
    }, 30);
  }
  /** Why a project identifier is refused (not 1–10 capital letters or digits, or used by another project, Trash included); "" when it is fine. */
  function identifierError(ident, selfId) {
    if (!ident) return "";
    if (!/^[A-Z0-9]{1,10}$/.test(ident)) return "Use up to 10 capital letters or digits.";
    const clash = Object.values(S.projects).find(x => x.id !== selfId && (x.identifier || "").toUpperCase() === ident);
    return clash ? `“${clash.name}”${clash.deletedAt ? " (in Trash)" : ""} already uses ${ident}.` : "";
  }
  // Layers "act:form:pj-project" (CONTRACT.md section 5)
  H["form:pj-project"] = function () { return Layers.run("act:form:pj-project", pjFormSave, arguments, this); };
  /** Save the project dialog: validates name and identifier, creates or updates the project (status, flow, dates, area / parent, identifier), closes and opens it. */
  const pjFormSave = form => {
    const id = form.dataset.id, p = id ? S.projects[id] : null;
    const name = form.name.value.trim(); if (!name) { form.name.focus(); return; }
    const ident = form.identifier.value.trim().toUpperCase();
    const err = identifierError(ident, id);
    const errEl = form.querySelector('[data-err="identifier"]');
    if (err) { if (errEl) errEl.textContent = err; form.identifier.focus(); return; }
    let areaId = form.areaId.value || null;
    if (areaId === "__new") { const n = form.newArea.value.trim(); if (!n) { form.newArea.hidden = false; form.newArea.focus(); return; } const a = { id: newId(), name: n, color: null }; setSetting("areas", (S.settings.areas || []).concat(a)); areaId = a.id; }
    let parentId = form.parentId.value || null;
    if (p && parentId && (parentId === p.id || projectDescendants(p.id).includes(parentId))) parentId = p.parentId || null;
    const colorEl = form.querySelector('[name="color"]:checked');
    const inherit = !!(colorEl && colorEl.value === "__area"); // Mindwtr "Use Area colour": follows the area's colour from now on
    const fields = { name, parentId, areaId, inheritColor: inherit, color: inherit ? (areaColor(areaId) || (p && p.color) || PALETTE[0]) : colorEl ? colorEl.value : (p ? p.color : undefined), identifier: ident, notes: p ? EditMerge.rebase(form.notes.defaultValue, form.notes.value, p.notes || "") : form.notes.value /* the notes as shown when the dialog opened, rebased on the stored ones: a sync meanwhile keeps its blocks (js/sync/edit-merge.js) */, flow: form.flow.value, start: form.start.value || null, due: form.due.value || null, reviewAt: form.reviewAt.value || null, ...reviewEveryFromForm(form), favorite: form.favorite.checked,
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
    return String(html`<div class="pj-modal"><h2>${isNew ? "New area" : "Edit area"}</h2><p class="sub">Areas group projects by the parts of your life they belong to, like Work or Health.</p>
      <form class="stack" data-form="pj-area" data-id="${isNew ? "" : a.id}" autocomplete="off"><label class="lbl">Name<input class="ctl" name="name" value="${a.name}" required maxlength="120"></label><div class="lbl">Colour${raw(swatches(a.color))}</div>
        <div class="row-btns"><button class="btn primary">${isNew ? "Create area" : "Save"}</button>${isNew ? "" : html`<button type="button" class="btn ${u.confirm === "adel:" + a.id ? "danger" : ""}" data-act="pj-area-del" data-id="${a.id}">${u.confirm === "adel:" + a.id ? `Confirm: delete area, keep its ${count} project${count === 1 ? "" : "s"}` : "Delete area"}</button>`}<button type="button" class="btn" data-act="close-modal">Cancel</button></div></form>
      ${areas.length ? html`<h3>Your areas</h3><div class="pj-arealist">${areas.map(x => html`<button class="chip btnchip ${!isNew && x.id === a.id ? "on" : ""}" data-act="edit-area" data-id="${x.id}"><span class="dot" style="background:${x.color || "var(--muted)"};margin:0"></span>${x.name}</button>`)}</div>` : ""}</div>`);
  }
  H["new-area"] = () => { ui().confirm = null; openModal(areaModalHTML(null)); focusModal(); };
  H["edit-area"] = el => { const a = areaById(el.dataset.id); if (!a) return; ui().confirm = null; closePop(); openModal(areaModalHTML(a)); focusModal(); };
  H["form:pj-area"] = form => {
    const name = form.name.value.trim(); if (!name) return;
    const colorEl = form.querySelector('[name="color"]:checked'), color = colorEl ? colorEl.value : null;
    const id = form.dataset.id;
    S.settings.areas = S.settings.areas || [];
    if (id) { const a = areaById(id); if (a) Object.assign(a, { name, color }); }
    else S.settings.areas.push({ id: newId(), name, color });
    if (id && color) Object.values(S.projects).filter(x => x.inheritColor && x.areaId === id && x.color !== color).forEach(x => { x.color = color; saveProject(x); });
    saveSettings(); closeModal();
  };
  H["pj-area-del"] = el => {
    const id = el.dataset.id, u = ui(), a = areaById(id); if (!a) return;
    if (u.confirm !== "adel:" + id) { u.confirm = "adel:" + id; openModal(areaModalHTML(a)); return; }
    u.confirm = null;
    Object.values(S.projects).filter(p => p.areaId === id).forEach(p => { p.areaId = null; saveProject(p); });
    Object.values(S.tasks).filter(t => t.areaId === id).forEach(t => { t.areaId = null; saveTask(t); });
    S.settings.areas = S.settings.areas.filter(x => x.id !== id);
    if (S.ui.areaFilter) delete S.ui.areaFilter[id];
    saveSettings(); closeModal(); toast(I7("t.DeletedareaItsprojectsarekeptunderNoarea", "Deleted area “{name}”. Its projects are kept under No area.", { name: a.name }));
  };

  /* ---------- saved filter modal ---------- */
  function filterModalHTML(f) {
    const isNew = !f, u = ui(); f = f || { name: "", description: "", query: "done = false", includeNulls: !!S.settings.filterIncludeEmpty, favorite: false }; // starts off: "priority >= 3" skips tasks without a priority; on with Settings → Choose how Trellis works C45 (Vikunja preset; Plane keeps it off)
    return String(html`<div class="pj-modal"><h2>${isNew ? "New saved filter" : "Edit saved filter"}</h2><p class="sub">A saved filter shows matching tasks from every project, with its own list, kanban, table and gantt views.</p>
      <form class="stack" data-form="pj-filter" data-id="${isNew ? "" : f.id}" autocomplete="off">
        <label class="lbl">Name<input class="ctl" name="name" value="${f.name}" required maxlength="250"></label>
        <label class="lbl">Description<textarea class="ctl" name="description" rows="2" placeholder="Optional">${f.description || ""}</textarea></label>
        <label class="lbl">Filter query<textarea class="ctl mono" name="query" rows="2" data-pj-fq spellcheck="false" placeholder="done = false && priority >= 3">${f.query}</textarea></label>
        <div class="pj-fq-out" data-pj-fq-out>${raw(fqStatus(f.query, f.includeNulls))}</div>
        <p class="muted pj-hint">Examples: <span class="code">done = false && dueDate &lt; now+7d</span> <span class="code">labels in urgent</span> <span class="code">priority &gt;= 3</span></p>
        <label class="pj-check"><input type="checkbox" name="includeNulls" data-pj-fq-nulls ${f.includeNulls ? "checked" : ""}> Include tasks that don't have a value set <span class="muted pj-nulls-hint">${LX("plx.nullsHint", "When on, priority >= 3 also matches tasks with no priority, and a date condition also matches tasks without that date.")}</span></label>
        <label class="pj-check"><input type="checkbox" name="favorite" ${f.favorite ? "checked" : ""}> Favourite</label>
        <div class="row-btns"><button class="btn primary">${isNew ? "Create filter" : "Save"}</button>${isNew ? "" : html`<button type="button" class="btn ${u.confirm === "fdel-m" ? "danger" : ""}" data-act="pj-f-del-m" data-id="${f.id}">${u.confirm === "fdel-m" ? "Confirm delete" : "Delete"}</button>`}<button type="button" class="btn" data-act="close-modal">Cancel</button></div>
      </form></div>`);
  }
  /** The live status line of the filter query box: a hint when empty, the first error, or the number of matching tasks. */
  function fqStatus(q, nulls) {
    const errs = fValidate(q);
    if (!String(q || "").trim()) return String(html`<span class="muted">Enter a query. An empty filter matches every task.</span>`);
    if (errs.length) return String(html`<span class="pj-err">${errs[0]}</span>`);
    const n = all().filter(fCompile(q, nulls).test).length;
    return String(html`<span class="pj-ok">${icH("check")}${n} matching task${n === 1 ? "" : "s"}</span>`);
  }
  H["new-filter"] = () => { ui().confirm = null; openModal(filterModalHTML(null)); focusModal(); };
  H["edit-filter"] = el => { const id = (el && el.dataset && el.dataset.id) || (S.route.startsWith("filter-") ? S.route.slice(7) : null); const f = filterById(id); if (!f) return; ui().confirm = null; openModal(filterModalHTML(f)); focusModal(); };
  H["pj-f-del-m"] = el => { const u = ui(); if (u.confirm !== "fdel-m") { u.confirm = "fdel-m"; el.classList.add("danger"); el.textContent = "Confirm delete"; return; } u.confirm = null; closeModal(); deleteFilter(el.dataset.id); };
  H["form:pj-filter"] = form => {
    const name = form.name.value.trim(); if (!name) { form.name.focus(); return; }
    const query = form.query.value.trim(), errs = fValidate(query);
    if (errs.length) { form.querySelector("[data-pj-fq-out]").innerHTML = String(html`<span class="pj-err">${errs[0]}</span>`); form.query.focus(); return; }
    const fields = { name, description: form.description.value.trim(), query, includeNulls: form.includeNulls.checked, favorite: form.favorite.checked };
    const id = form.dataset.id;
    S.settings.filters = S.settings.filters || [];
    if (id) { const f = filterById(id); if (f) Object.assign(f, fields); saveSettings(); closeModal(); }
    else { const views = defaultViews(); const f = Object.assign({ id: newId(), views, viewId: views[0].id }, fields); S.settings.filters.push(f); saveSettings(); closeModal(); go("filter-" + f.id); }
  };

  /* ---------- live input helpers (modal validation, identifier upper-casing) ---------- */
  document.addEventListener("input", e => {
    const el = /** @type {any} */ (e.target); if (!el || !el.matches) return;
    if (el.matches("[data-pj-upper]")) { const pos = el.selectionStart; el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10); try { el.setSelectionRange(pos, pos); } catch (err) { /* this field has no text selection */ } const form = el.closest("form"); const out = form && form.querySelector('[data-err="identifier"]'); if (out) out.textContent = identifierError(el.value, form.dataset.id); }
    if (el.matches("[data-pj-validate]")) { const out = el.parentNode.querySelector(".pj-err"); if (out) out.textContent = fValidate(el.value)[0] || ""; }
    if (el.matches("[data-pj-fq], [data-pj-fq-nulls]")) { const form = el.closest("form"); const out = form && form.querySelector("[data-pj-fq-out]"); if (out) out.innerHTML = fqStatus(form.query.value, form.includeNulls.checked); }
  });
  document.addEventListener("change", e => { const el = /** @type {any} */ (e.target); if (el && el.matches && el.matches("[data-pj-fq-nulls]")) { const form = el.closest("form"); form.querySelector("[data-pj-fq-out]").innerHTML = fqStatus(form.query.value, el.checked); } });

  H.deleteBucketOf = (kind, oid, vid, bid) => { const o = realOwner(kind, oid); const v = o && o.views.find(x => x.id === vid); const b = v && v.buckets.find(x => x.id === bid); if (b) { deleteBucket({ view: v }, b); saveOwner(kind, o); } };
  Object.assign(H, { projectViewHTML, listViewHTML, kanbanHTML, cardHTML, listReorder, kanbanMove, projectsReorder, sectionsReorder, deleteFilter, identifierError, pjlApplySearch, projectHeadHTML, filterHeadHTML, bindViews });
  ProjectUI._ui = H;
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/projects/project-pages.js until 2026-12).
addStyle(`
  .pj-progrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0 2px;font-size:12px;color:var(--muted)}
  .pjl-bar{align-items:center}
  .pjl-search{flex:1 1 180px;min-width:0;max-width:320px}
  .pjl-bar .seg .n{font-size:11px;opacity:.7;margin-left:2px}
  .pjl-next{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pjl-grip{cursor:grab;color:var(--muted);letter-spacing:-3px;font-size:12px;padding:0 4px 0 0;user-select:none}
  .pjl-dot{flex:0 0 auto;margin:0}
  .pjl-progwrap{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto}
  .pjl-count{font-size:11.5px;color:var(--muted);min-width:34px;text-align:right}
  .pj-sec-h .pj-secadd{opacity:.75}
  @media (max-width:600px){.pjl-progwrap .pj-prog{width:44px}.pjl-count{display:none}.pj-alllink{margin-left:0}}
  .pj-title{min-width:0;flex:1 1 260px}
  .pj-title h1{display:flex;align-items:center;gap:10px;flex-wrap:wrap;overflow-wrap:anywhere}
  .pj-ident{font-size:12px;font-weight:600;letter-spacing:.04em;padding:2px 7px;border-radius:6px;background:var(--surface-2);color:var(--muted);border:1px solid var(--line)}
  .pj-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .pj-st.st-active{background:var(--accent-soft);color:var(--accent)}
  .pj-st.st-waiting,.pj-st.st-someday{background:var(--surface-2);color:var(--muted)}
  .pj-st.st-archived,.pj-st.st-cancelled,.pj-st.st-completed{background:var(--surface-2);color:var(--muted);text-decoration:none}
  .pj-notes{margin-top:10px;color:var(--muted);font-size:13px;max-width:70ch;white-space:normal;overflow-wrap:anywhere}
  .pj-notes > :first-child{margin-top:0}
  .pj-notes > :last-child{margin-bottom:0}
  .pj-notes p{margin:0 0 6px}
  .pj-tablist{display:flex;gap:inherit;flex:none}
  .pj-tab-manage{margin-left:auto;color:var(--muted)}
  .pj-sortrow{display:flex;align-items:center;gap:6px;padding:4px 9px}
  .pj-sortrow span{flex:1;font-size:13px}
  .pj-sec-h{display:flex;align-items:center;gap:6px}
  .pj-secgrip{cursor:grab;color:var(--muted);font-size:12px;letter-spacing:-2px;padding:0 2px;user-select:none}
  .pj-secmove{font-size:13px;line-height:1;min-width:24px}
  .pj-secmove[disabled]{opacity:.35;cursor:default}
  .pj-sec-h.pj-over-before{box-shadow:0 -3px 0 var(--accent)}
  .pj-sec-h.pj-over-after{box-shadow:0 3px 0 var(--accent)}
  .pj-secflow{font-size:11px;padding:1px 8px}
  .pj-refs{margin-top:16px}
  .kb-collapsed-btn{writing-mode:vertical-rl;background:none;border:0;cursor:pointer;display:flex;gap:8px;align-items:center;padding:8px 6px;color:var(--fg);font-weight:600}
  .kb-name{background:none;border:0;font-weight:650;font-size:14px;padding:3px 4px;border-radius:6px;cursor:text;color:var(--fg);text-align:left;overflow-wrap:anywhere}
  .kb-name:hover{background:var(--surface)}
  .kb-col.is-full{border-color:var(--p1)}
  .kb-role{font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);display:inline-flex;align-items:center;gap:2px;border:1px solid var(--line);border-radius:5px;padding:0 4px}
  .kb-card.has-color{border-left:4px solid var(--tc)}
  .kb-ref{font-size:11px;color:var(--muted);margin-right:6px}
  .pj-colpick{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;padding:6px 8px;font-size:13px}
  .pj-colpick label{display:flex;gap:6px;align-items:center;cursor:pointer}
  .pj-swatches{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
  .pj-sw.pj-sw-area span{width:auto;height:24px;padding:0 8px;border-radius:12px;font-size:11.5px;display:inline-flex;align-items:center;border:1px dashed var(--line);box-shadow:none;background:var(--surface-2);color:var(--muted)}
  .pj-sw.pj-sw-area input:checked+span{box-shadow:none;color:var(--fg);border-style:solid;border-color:var(--accent)}
  .pj-sw input{position:absolute;opacity:0;pointer-events:none}
  .pj-sw span{display:block;width:24px;height:24px;border-radius:50%;cursor:pointer;border:2px solid transparent;box-shadow:0 0 0 1px var(--line)}
  .pj-sw input:checked+span{border-color:var(--surface);box-shadow:0 0 0 2px var(--fg)}
  .pj-sw input:focus-visible+span{outline:2px solid var(--accent);outline-offset:2px}
  .pj-ok{color:var(--ok);display:inline-flex;gap:4px;align-items:center;font-size:13px}
  .pj-fq-out{min-height:18px}
  .pj-hint{font-size:12px}
  .pj-vlist{display:flex;flex-direction:column;gap:8px}
  .pj-vkind{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--muted);padding-top:5px}
  .pj-vf{display:flex;flex-direction:column;gap:2px;min-width:0}
  .pj-vbtns{display:flex;gap:2px}
  .pj-arealist{display:flex;flex-wrap:wrap;gap:6px}
`);
