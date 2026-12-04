/* Area page ("space": its projects and pages) with Duplicate area, and grid Wrap text per column (prefix w12u).
 * Loads at start-up (an index.html script). The area page also lists the area's own to-dos (Things areas, round 10).
 * ACT handlers: w12u-area-page, w12u-area-dup, w12u-wrap. Registers: ROUTES, BODY. Settings written: areas.
 * Tests: wave12-ui.smoke.js, r10-views.smoke.js.
 */
"use strict";
(() => {
  if (!globalThis.document) return;
  const IT = LXP("w12u.");

  /* ======================================================================
     2. APPFLOWY: AREA PAGE ("SPACE") WITH DUPLICATE, GRID WRAP TEXT
     ====================================================================== */
  const areaOf = id => visibleAreas().find(a => a.id === id) || null;
  const pagesApi = () => window.AFP || null;
  const areaPages = id => { const P = pagesApi(); return P ? P.pages().filter(p => !p.deletedAt && p.areaId === id) : []; };
  ROUTES.push(route => { const m = /^area-(.+)$/.exec(String(route || "")); const a = m && areaOf(m[1]); return a ? { kind: "w12u-area", title: a.name, areaId: a.id, defaults: { status: "next", areaId: a.id }, placeholder: LX("r10v.areaAdd", "Add a to-do to this area"), headKey: "w12u-area-" + a.id + "-" + a.name,
    actions: `<button class="btn" data-act="edit-area" data-id="${esc(a.id)}">${ic("edit")}${esc(IT("editArea", "Edit area"))}</button><button class="btn" data-act="w12u-area-dup" data-v="${esc(a.id)}">${ic("copy")}${esc(IT("dupArea", "Duplicate area"))}</button>` } : null; });
  /** The area page: its own to-dos (open tasks with this area and no project; Things areas hold to-dos, round 10), then its
   *  projects and pages. The quick-add box above adds a to-do to the area. */
  BODY["w12u-area"] = meta => {
    const a = areaOf(meta.areaId); if (!a) return "";
    const todos = all().filter(t => t.areaId === a.id && !t.projectId && isOpen(t) && t.status !== "reference").sort(byDefault);
    const ps = Object.values(S.projects).filter(p => !p.deletedAt && p.areaId === a.id).sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
    const pgs = areaPages(a.id); const P = pagesApi();
    const open = p => all().filter(t => t.projectId === p.id && isOpen(t)).length;
    return `<p class="muted">${esc(IT("areaSub", "Everything in this area: its projects and pages. Duplicate it to start a similar area."))}</p>
      ${groupHTML(esc(LX("r10v.areaTodos", "To-dos")), todos, { key: "area-todos-" + a.id, always: true, emptyText: LX("r10v.areaTodosEmpty", "No loose to-dos in this area. Add one above."), rowOpts: { showStatus: true } })}
      <div class="group"><div class="group-h">${esc(IT("projects", "Projects"))} <span class="muted">${ps.length}</span></div>
      ${ps.length ? `<div class="list">${ps.map(p => `<div class="row" data-act="nav" data-route="project-${esc(p.id)}"><span class="dot" style="background:${esc(p.color || "var(--muted)")}"></span><span class="row-title">${esc(p.name)}</span><span class="muted">${esc(IT("openN", "{count, plural, one {# open task} other {# open tasks}}", { count: open(p) }))}</span></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noProjects", "No projects in this area yet."))}</p>`}</div>
      <div class="group"><div class="group-h">${esc(IT("pages", "Pages"))} <span class="muted">${pgs.length}</span>${P ? `<button type="button" class="btn sm" data-act="w12u-area-page" data-v="${esc(a.id)}">${ic("plus")}${esc(IT("newPage", "New page here"))}</button>` : ""}</div>
      ${pgs.length ? `<div class="list">${pgs.map(p => `<div class="row" data-act="nav" data-route="page-${esc(p.id)}"><span class="row-title">${esc((P && P.titleOf(p)) || p.title || IT("untitled", "Untitled"))}</span></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noPages", "No pages in this area yet."))}</p>`}</div>`;
  };
  ACT["w12u-area-page"] = el => { const P = pagesApi(); if (!P) return; const p = P.create({ title: "" }); P.update(p.id, { areaId: el.dataset.v }); go("page-" + p.id); };
  /** Duplicate an area: a new area "<name> (copy)", copies of its projects (open tasks, sections, views) and of its pages
   *  (with their sub-pages) and of its loose tasks. → the new area. */
  function dupArea(id) {
    const a = areaOf(id); if (!a) return null;
    const na = { id: newId(), name: IT("copyOf", "{name} (copy)", { name: a.name }), color: a.color || null };
    S.settings.areas = (S.settings.areas || []).concat([na]); saveSettings();
    // projects: each top-level project of the area (Duplicate project copies its sub-projects too, js/tasks/sp-vikunja-extras.js), then every
    // copy and its sub-projects move to the new area, keeping their names
    const ps = Object.values(S.projects).filter(p => !p.deletedAt && p.areaId === id && p.status !== "archived");
    const inArea = new Set(ps.map(p => p.id));
    const copies = ps.filter(p => !p.parentId || !inArea.has(p.parentId)).map(p => { const c = duplicateProject(p.id); if (c) { c.name = p.name; saveProject(c); } return c; }).filter(Boolean);
    const moved = new Set(); const move = c => { if (moved.has(c.id)) return; moved.add(c.id); if (c.areaId !== na.id) { c.areaId = na.id; saveProject(c); } Object.values(S.projects).filter(k => k.parentId === c.id && !k.deletedAt).forEach(move); };
    copies.forEach(move);
    all().filter(t => t.areaId === id && !t.projectId && isOpen(t)).forEach(t => createTask(Object.assign(JSON.parse(JSON.stringify(t)), { id: newId(), areaId: na.id, completedAt: null, comments: [], relations: [], reminders: [], createdAt: Date.now() }), { implicitStatus: true }));
    const P = pagesApi();
    if (P) {
      const copyTree = (src, parentId) => { const c = P.create({ title: P.titleOf(src), body: src.body, parentId, icon: src.icon, cover: src.cover ? Object.assign({}, src.cover) : null }); if (!parentId) P.update(c.id, { areaId: na.id }); P.children(src.id).filter(k => !k.deletedAt).forEach(k => copyTree(k, c.id)); return c; };
      areaPages(id).filter(p => !p.parentId || !areaPages(id).some(q => q.id === p.parentId)).forEach(p => copyTree(p, null));
    }
    toast(IT("dupDone", "Duplicated “{name}”", { name: a.name }));
    return na;
  }
  ACT["w12u-area-dup"] = el => { const na = dupArea(el.dataset.v); if (na) go("area-" + na.id); };

  // grid Wrap text per column (Columns popover in js/projects/database.js; AppFlowy grid.field.wrapCellContent)
  ACT["w12u-wrap"] = el => {
    const c = window.ProjectUI && ProjectUI.ctxOf ? ProjectUI.ctxOf(el) : null; if (!c || !c.view || c.ro) return;
    const nw = Object.assign({}, c.view.nowrap || {}); const k = el.dataset.v;
    if (el.checked) delete nw[k]; else nw[k] = true;
    c.view.nowrap = nw; c.save(); renderBody();
  };

  addStyle(`
.afd-grid td.afd-nowrap{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.afd-grid td.afd-nowrap .afd-tcell{white-space:nowrap}
.afd-wrapsw{display:inline-flex;align-items:center;gap:3px;font-size:12px;color:var(--muted);margin-left:6px}
.w12u-alink{border:0;background:none;color:inherit;font:inherit;padding:0;margin:0;min-height:24px;cursor:pointer;text-align:start;letter-spacing:inherit;text-transform:inherit}
.w12u-alink:hover{text-decoration:underline}
`);
  Object.assign(W12U, { dupArea, areaPages });
})();
