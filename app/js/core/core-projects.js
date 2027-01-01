/* Trellis core, part 5 of 5, project commands (default views, create, complete, duplicate; hooks project:complete /
 * project:completed; pipe project:new; layer duplicateProject), the lifecycle sweep (SWEEP_HOOKS), every-workspace reads
 * and toasts (toast; pipe toast:msg, hook toast:show; UNDO_WRAP).
 * Loaded by a classic script tag in index.html after js/core/core-tasks.js. Tests: test/ui-flows.smoke.js,
 * test/features.smoke.js, test/globals.smoke.js. */
"use strict";
/* -- projects -- */
function defaultViews() {
  const b = [{ id: newId(), name: "To-Do", limit: 0 }, { id: newId(), name: "Doing", limit: 0 }, { id: newId(), name: "Done", limit: 0 }];
  return [
    { id: newId(), kind: "list", title: "List", filter: "done = false" },
    { id: newId(), kind: "gantt", title: "Gantt", showUndated: false },
    { id: newId(), kind: "table", title: "Table", cols: ["done", "title", "priority", "tags", "due", "start", "end", "percent"] },
    { id: newId(), kind: "kanban", title: "Kanban", buckets: b, doneBucket: b[2].id, defaultBucket: b[0].id },
  ];
}
/** Create and save a project from fields (after the project:new pipe): the first unused palette colour, default views
 * and the default flow. Returns it. */
function createProject(fields) {
  fields = Pipes.run("project:new", fields); // js/projects/project-completion.js: autoComplete
  const used = Object.values(S.projects).map(p => p.color);
  const color = PALETTE.find(c => !used.includes(c)) || PALETTE[Object.keys(S.projects).length % PALETTE.length];
  const views = defaultViews();
  const p = Object.assign({ v: 2, id: newId(), name: "New project", color, areaId: null, parentId: null, notes: "", status: "active", cancelled: false, flow: S.settings.defaultProjectFlow === "seq-all" ? "seq-all" : "parallel", sections: [], focused: false, favorite: false,
    reviewAt: null, start: null, due: null, identifier: "", nextNum: 1, views, viewId: views[0].id, createdAt: Date.now() }, fields);
  saveProject(p); return p;
}
function projectTasks(pid, includeDone = true) { return all().filter(t => t.projectId === pid && (includeDone || !isDoneStatus(t))); }
/** The ids of every sub-project below project pid, at any depth. */
function projectDescendants(pid) { const out = []; const walk = id => Object.values(S.projects).forEach(p => { if (p.parentId === id && !out.includes(p.id)) { out.push(p.id); walk(p.id); } }); walk(pid); return out; }
/** Complete a project: its open tasks are completed (marked completedBy), the project archived as completed, with an
 * Undo toast (project:complete hook first). */
function completeProject(pid) {
  const c = { pid }; Hooks.emit("project:complete", c);
  const p = S.projects[pid];
  if (p) {
    projectTasks(pid, false).filter(t => t.status !== "reference").forEach(t => { const r = Engine.complete(t, { now: new Date(), newId }); Object.assign(t, r.task, { completedBy: pid }); placeInBuckets(t, "done"); saveTask(t); remindersChanged(t); });
    Object.assign(p, { status: "archived", completedAt: Date.now(), cancelled: false }); saveProject(p);
    toast(tx("toast.projectCompleted", { name: p.name }), () => reactivateProject(pid));
  }
  Hooks.emit("project:completed", c);
}
/** Cancel a project and its open tasks (marked cancelledBy), with an Undo toast that reactivates it. */
function cancelProject(pid) {
  const p = S.projects[pid]; if (!p) return;
  projectTasks(pid, false).filter(t => t.status !== "reference").forEach(t => { Object.assign(t, { prevStatus: t.status, status: "archived", cancelled: true, archivedAt: Date.now(), cancelledBy: pid, focused: false }); saveTask(t); remindersChanged(t); });
  Object.assign(p, { status: "archived", cancelled: true, completedAt: null, archivedAt: Date.now() }); saveProject(p);
  toast(tx("toast.projectCancelled", { name: p.name }), () => reactivateProject(pid));
}
/** Reactivate a completed or cancelled project and reopen the tasks it closed. */
function reactivateProject(pid) {
  const p = S.projects[pid]; if (!p) return;
  all().filter(t => t.cancelledBy === pid || t.completedBy === pid).forEach(t => { Object.assign(t, Engine.reopen(t, new Date())); delete t.cancelledBy; delete t.completedBy; placeInBuckets(t, "reopen"); saveTask(t); remindersChanged(t); });
  Object.assign(p, { status: "active", cancelled: false, completedAt: null, archivedAt: null }); saveProject(p);
}
/** Vikunja archive: read-only, cascades to descendants; a child can't be unarchived under an archived parent. */
function archiveProject(pid, on) {
  const p = S.projects[pid]; if (!p) return;
  if (!on && p.parentId && S.projects[p.parentId] && S.projects[p.parentId].status === "archived") { toast(tx("toast.unarchiveParent")); return; }
  [pid, ...(on ? projectDescendants(pid) : [])].forEach(id => { const x = S.projects[id]; Object.assign(x, on ? { status: "archived", archivedAt: Date.now() } : { status: "active", archivedAt: null }); saveProject(x); });
}
/** Duplicate project: Mindwtr resets tasks (next, dates cleared, checklists unchecked) and keeps sections; Vikunja copies views. */
function duplicateProject(pid) { return Layers.run("duplicateProject", duplicateProjectBase, arguments, this); }
/** Copy a project with its views, buckets, sections and open tasks (reset to next, dates and progress cleared, buckets
 * and sections remapped) as "<name> (Copy)". Returns the new project. */
function duplicateProjectBase(pid) {
  const src = S.projects[pid]; if (!src) return;
  const vmap = {}, bmap = {}, smap = {};
  const views = (src.views || []).map(v => { const nv = clone(v); nv.id = newId(); vmap[v.id] = nv.id; if (nv.buckets) nv.buckets = nv.buckets.map(b => { const nb = Object.assign({}, b, { id: newId() }); bmap[b.id] = nb.id; return nb; }); if (nv.doneBucket) nv.doneBucket = bmap[nv.doneBucket]; if (nv.defaultBucket) nv.defaultBucket = bmap[nv.defaultBucket]; return nv; });
  const sections = (src.sections || []).map(s => { const ns = Object.assign({}, s, { id: newId() }); smap[s.id] = ns.id; return ns; });
  const p = createProject(Object.assign(clone(src), { id: newId(), name: `${src.name} (Copy)`, views, viewId: vmap[src.viewId] || views[0].id, sections, status: "active", completedAt: null, archivedAt: null, deletedAt: null, cancelled: false, focused: false, identifier: "", nextNum: 1, createdAt: Date.now() }));
  projectTasks(pid).filter(t => !t.cancelled).forEach(t => {
    const buckets = {}; Object.entries(t.buckets || {}).forEach(([v, b]) => { if (vmap[v]) buckets[vmap[v]] = bmap[b] || b; });
    createTask(Object.assign(clone(t), { id: newId(), projectId: p.id, sectionId: smap[t.sectionId] || null, status: t.status === "reference" ? "reference" : "next", start: null, due: null, end: null, reviewAt: null, reminders: [], firedKeys: {}, calEvents: {},
      steps: (t.steps || []).map(s => ({ ...s, id: newId(), done: false })), completedAt: null, archivedAt: null, relations: [], comments: [], focused: false, myDay: null, percent: 0, timeSpent: 0, pushCount: 0, buckets, createdAt: Date.now() }), { implicitStatus: true });
  });
  toast(tx("toast.projectDuplicated", { name: p.name }));
  return p;
}
/** Delete project → trash. `withTasks`: Vikunja (tasks go to trash) vs Mindwtr (tasks detached, kept). "here": to Trash in
 * Trellis only; their copies in other services stay (link.keep = the project, read by google-tasks.js and sources.js). */
function trashProject(pid, withTasks) {
  const ids = [pid, ...projectDescendants(pid)]; const now = Date.now();
  const touched = [];
  ids.forEach(id => { const p = S.projects[id]; p.deletedAt = now; p.trashedWith = pid; saveProject(p); });
  all().filter(t => ids.includes(t.projectId)).forEach(t => {
    if (withTasks) { t.deletedAt = now; t.trashedWith = pid; if (withTasks === "here") [t.ext, t.gxTasks].forEach(x => { if (x) x.keep = pid; }); } else { t.prevProjectId = t.projectId; t.projectId = null; t.sectionId = null; t.buckets = {}; }
    touched.push(t.id); saveTask(t); remindersChanged(t);
  });
  toast(tx("toast.projectTrashed", { name: S.projects[pid].name }), () => restoreProject(pid));
  return touched.length;
}
/** Restore a project from Trash with the sub-projects and tasks trashed with it; refused while its parent is in Trash. */
function restoreProject(pid) {
  const p = S.projects[pid]; if (!p) return;
  if (p.parentId && S.projects[p.parentId] && S.projects[p.parentId].deletedAt) { toast(tx("toast.restoreParent")); return; }
  const ids = Object.values(S.projects).filter(x => x.deletedAt && (x.id === pid || x.trashedWith === pid || projectDescendants(pid).includes(x.id))).map(x => x.id);
  ids.forEach(id => { const x = S.projects[id]; x.deletedAt = null; delete x.trashedWith; saveProject(x); });
  Object.values(S.tasks).filter(t => t.trashedWith === pid).forEach(t => { t.deletedAt = null; delete t.trashedWith; placeInBuckets(t, isDoneStatus(t) ? "done" : "reopen"); saveTask(t); remindersChanged(t); });
}
/** Delete a project for good with the tasks and sub-projects trashed with it (tombstones that win over every copy). */
function purgeProject(pid) {
  Object.values(S.tasks).filter(t => t.trashedWith === pid || (t.projectId === pid && t.deletedAt)).forEach(t => purgeTask(t.id));
  Object.values(S.projects).filter(x => x.id === pid || x.trashedWith === pid).forEach(x => { delete S.projects[x.id]; x.deletedAt = purgeStamp(x); persistProject(x, true); });
  scheduleRender();
}
/** Add a context (lower case, without @) to the settings list when new. Returns the normalised context. */
function ensureContext(c) { c = c.toLowerCase().replace(/^@/, ""); if (!S.settings.contexts.includes(c)) { S.settings.contexts.push(c); saveSettings(); } return c; }
/** Give a tag (lower case, without # + *) a palette colour in settings when new. Returns the normalised tag. */
function ensureTag(l) { l = l.toLowerCase().replace(/^[#+*]/, ""); S.settings.tagColors = S.settings.tagColors || {}; if (!S.settings.tagColors[l]) { S.settings.tagColors[l] = PALETTE[Object.keys(S.settings.tagColors).length % PALETTE.length]; saveSettings(); } return l; }
/** Add a person by name to settings.people when no one has that name yet (case-insensitive). Returns the trimmed name. */
function ensurePerson(name) { name = (name || "").trim(); if (!name) return ""; S.settings.people = S.settings.people || []; if (!S.settings.people.some(p => p.name.toLowerCase() === name.toLowerCase())) { S.settings.people.push({ id: newId(), name, note: "", link: "" }); saveSettings(); } return name; }
/** opts → Pipes "tags:all" / "contexts:all" (js/projects/dropped-tags.js leaves dropped ones out unless opts.withDropped). */
function allTags(opts) { const set = new Set(Object.keys(S.settings.tagColors || {})); all().forEach(t => (t.tags || []).forEach(x => set.add(x))); return Pipes.run("tags:all", [...set].sort(), opts); }
/** A project's own labels (Plane 104: project.labels, tag names; [] when it has none). */
const projectLabelList = p => (p && Array.isArray(p.labels) ? p.labels.filter(x => typeof x === "string" && x) : []);
/** Add tag l to project p's own labels (does not save). */
function addProjectLabel(p, l) { if (p && l && !projectLabelList(p).includes(l)) p.labels = projectLabelList(p).concat([l]); }
/** The labels a task's picker offers: every tag, or with "Labels belong to a project" (settings.projectLabels, C41) and a
 * project that has labels, that project's labels plus the task's own tags, sorted. */
function taskLabelChoices(t) {
  const p = t && t.projectId ? S.projects[t.projectId] : null; const own = projectLabelList(p);
  if (!S.settings.projectLabels || !own.length) return allTags();
  return [...new Set(own.concat((t && t.tags) || []))].sort();
}
/** Every context in settings and on tasks, with the parents of nested contexts (a/b gives a), sorted, through the
 * contexts:all pipe. */
function allContexts(opts) { const set = new Set(S.settings.contexts || []); all().forEach(t => (t.contexts || []).forEach(x => { set.add(x); const parts = x.split("/"); for (let i = 1; i < parts.length; i++) set.add(parts.slice(0, i).join("/")); })); return Pipes.run("contexts:all", [...set].sort(), opts); }

/* -- lifecycle sweep (auto-archive, trash purge) -- */
/** @type {(() => void)[]} */
const SWEEP_HOOKS = []; // fns() run on each sweep (hourly + on load)
/** @type {((task: Task, next: Task | null) => void)[]} */
const COMPLETE_HOOKS = []; // fns(task, nextInstance|null) after a task is completed
let sweepDepth = 0;
/** True while the lifecycle sweep runs: its writes are housekeeping, not user actions (js/taskwarrior/undo.js does not journal them). */
const sweepRunning = () => sweepDepth > 0;
/** A shared space's record (personal sweeps leave it alone or use the defaults: CONTRACT.md "Choose how Trellis works") */
const spaceRec = r => typeof TrellisSpaces === "object" && TrellisSpaces.isSpaceRec(r);
/** A task's myDay, focused, focusOrder, pinned or pos as this member sees it: a space record's are the member's own (C68, js/spaces/spaces.js vsGet) */
const VS = (t, k) => (spaceRec(t) ? TrellisSpaces.vsGet(t, k) : t[k]);
/** Periodic housekeeping over every workspace: run SWEEP_HOOKS, then Engine.lifecycle archives and purges tasks and
 * projects past their retention (shared space records with default settings). */
function sweep() {
  if (!S.ready) return;
  sweepDepth++;
  try { inAllWorkspaces(() => { // js/projects/workspaces.js: the sweep and its hooks see every workspace, not only the open one
    SWEEP_HOOKS.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
    const ts = Object.values(S.tasks), ps = Object.values(S.projects);
    [[x => !spaceRec(x), S.settings], [spaceRec, {}]].forEach(([f, s]) => {
      const l = Engine.lifecycle(ts.filter(f), ps.filter(f), new Date(), s);
      l.archive.forEach(id => { const t = S.tasks[id]; t.status = "archived"; t.archivedAt = Date.now(); saveTask(t); });
      l.purge.forEach(purgeTask);
      l.purgeProjects.forEach(purgeProject);
    });
  }); } finally { sweepDepth--; }
}

/* -- every workspace (S.tasks & co. list the open workspace: store.js views, js/projects/workspaces.js filter) -- */
/** {tasks, projects, areas, settings} of every workspace: backups, full exports, reminders, import dedupe. */
function allWorkspacesData() {
  const d = typeof wsAllData === "function" ? wsAllData() : { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: S.settings.areas || [], settings: S.settings };
  // Document pages (S.pages) of every workspace; backups carry them as settings.pages, which a restore migrates back (js/notes/pages-store.js)
  const pages = ownRecords(S.pages); d.pages = pages;
  if (pages.length) { const map = {}; pages.forEach(g => { map[g.id] = g; }); d.settings = Object.assign({}, d.settings, { pages: map }); }
  return d;
}
/** Run fn synchronously with every workspace visible to Object.values(S.tasks), all() and S.settings.areas. */
function inAllWorkspaces(fn) { return RenderPass.write(() => (typeof wsAllScope === "function" ? wsAllScope(fn) : fn())); }
/** Every record of a collection, every workspace: S.tasks / S.projects / S.pages (or a name) → the Store's canonical map. */
const ownRecords = coll => { const name = typeof coll === "string" ? coll : Store.collOf(coll); return Object.values(name ? Store.all(name) : coll || {}).filter(x => x && typeof x === "object"); };
/** Before a restore replaces S[name] with `incoming`: keeps other workspaces' records when the backup only has the open one. */
function keepOtherWorkspaces(name, incoming) { return typeof wsCarryOver === "function" ? wsCarryOver(name, incoming) : incoming; }

/* -- toasts -- */
const UNDO_WRAP = []; // fns(undo) → undo: wrap a toast's Undo action (js/taskwarrior/undo.js ties it to its journal entry)
let UNDO_JOIN = null; // () → void: writes since the last toast join that toast's undo step (js/taskwarrior/undo.js sets it)
/* Pipes "toast:msg" first (js/security/redaction.js's SECURITY stage: secrets redacted before any "toast:show" listener sees
   the text), then Hooks.ask("toast:show", {msg, undo, keep}): false shows nothing */
function toast(msg, undo, keep) {
  msg = Pipes.run("toast:msg", msg);
  const c = { msg, undo, keep }; if (!Hooks.ask("toast:show", c)) { if (c.error) throw c.error; return; } // c.error: a guard that failed
  if (undo) undo = UNDO_WRAP.reduce((u, w) => w(u), undo);
  if (undo && window.lpGet && lpGet("undoToasts") === false) { S.lastUndo = undo; if (!keep) return; undo = null; } // Undo notices off: Ctrl+Z / z still undo; keep: a notice to show anyway, without the button
  const el = document.createElement("div"); el.className = "toast"; el.innerHTML = `<span>${esc((typeof msg === "string") ? I7s(msg) : msg)}</span>${undo ? `<button>${esc(tx("toast.undo"))}</button>` : ""}`;
  if (undo) { S.lastUndo = () => { undo(); el.remove(); }; el.querySelector("button").onclick = () => { undo(); el.remove(); S.lastUndo = null; }; }
  $("#toasts").appendChild(el); setTimeout(() => el.remove(), undo ? 7000 : 3800);
  while ($("#toasts").children.length > 3) $("#toasts").firstChild.remove();
}
