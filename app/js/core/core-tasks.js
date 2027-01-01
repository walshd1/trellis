/* Trellis core, part 4 of 5, task commands (saveTask, createTask, updateTask, completeTask, relations, trash; hooks
 * task:save / task:saved, task:beforeComplete, task:complete / task:completed, task:reopened, task:beforeTrash; pipe
 * task:patch) and the activity history (Plane-style field log).
 * Loaded by a classic script tag in index.html after js/core/core-persist.js. Tests: test/live-upload-switch.test.js,
 * test/ui-flows.smoke.js, test/features.smoke.js. */
"use strict";
/* -- mutations -- */
/* Saves (store.js Store.put with touch): stamp updatedAt, place the record in S, store it, redraw. */
/* Hooks "task:save" {t} before the write, "task:saved" after it (skipped on a throw); saveTaskBase is the write alone (CONTRACT.md section 5) */
function saveTask(t) { return RenderPass.write(() => { const c = { t }; Hooks.emit("task:save", c); saveTaskBase(t); Hooks.emit("task:saved", c); }); }
function saveTaskBase(t) { clearTimeout(debTimers[t.id]); delete debTimers[t.id]; Store.put("tasks", t); }
/* (a sync that replaced the record in the meantime wins: the stale copy is not written over it, round-3 audit fix; an open
   notes editor saves its own unsaved text again through js/sync/edit-merge.js) */
function saveTaskSoon(t) { return RenderPass.write(() => { clearTimeout(debTimers[t.id]); Store.place("tasks", t); debTimers[t.id] = setTimeout(() => { delete debTimers[t.id]; if (Store.get("tasks", t.id) !== t) return; saveTask(t); }, 450); }); }
/** Save every task whose debounced save is still waiting. One that fails goes to bad(error) and does not hold up the others → how many failed. */
function savePending(bad) {
  let failed = 0;
  Object.keys(debTimers).forEach(id => { clearTimeout(debTimers[id]); delete debTimers[id]; const t = S.tasks[id]; if (t) try { saveTask(t); } catch (e) { failed++; bad(e); } });
  return failed;
}
function saveProject(p) { Store.put("projects", p); }
function saveSettings() { Store.put("settings", S.settings); Hooks.emit("settings:saved"); }
/** Set one top-level setting and save (the usual pair "S.settings[key] = value; saveSettings()"; ARCH-9). */
function setSetting(key, value) { S.settings[key] = value; saveSettings(); }

/** A new empty task record with every field at its default (schema 2, status inbox, new id, created now). */
function blankTask() {
  return { v: 2, id: newId(), title: "", notes: "", status: "inbox", cancelled: false, projectId: null, sectionId: null, areaId: null, contexts: [], tags: [], priority: 0, energy: null, assignee: "",
    estimate: null, start: null, due: null, end: null, reviewAt: null, relStart: null, recurrence: null, reminders: [], firedKeys: {}, calEvents: {}, remindMode: "default", nagMin: 0,
    steps: [], taskMode: "task", links: [], attachments: [], relations: [], comments: [], buckets: {}, pos: {}, focused: false, starred: false, myDay: null, location: "", color: null,
    percent: 0, pushCount: 0, timeSpent: 0, createdAt: Date.now(), updatedAt: Date.now(), completedAt: null, archivedAt: null, deletedAt: null };
}
/** Kanban views a task belongs to (project views + saved-filter views) */
function kanbanViewsFor(t) {
  const out = [];
  const p = S.projects[t.projectId];
  if (p) (p.views || []).filter(v => v.kind === "kanban" && !v.bucketFilter).forEach(v => out.push(v));
  return out;
}
/** Put task t into the right bucket of each kanban view that shows it: the default bucket for a new or reopened task
 * (unless it already has one), the done bucket on completion. */
function placeInBuckets(t, mode) { // mode: "new" | "done" | "reopen"
  t.buckets = t.buckets || {};
  kanbanViewsFor(t).forEach(v => {
    if (!v.buckets || !v.buckets.length) return;
    const def = v.defaultBucket || v.buckets[0].id;
    if (mode === "done" && v.doneBucket) t.buckets[v.id] = v.doneBucket;
    else if (mode === "reopen") { if (!v.doneBucket || t.buckets[v.id] === v.doneBucket || !t.buckets[v.id]) t.buckets[v.id] = def; }
    else if (mode === "new" && !t.buckets[v.id]) t.buckets[v.id] = isDoneStatus(t) && v.doneBucket ? v.doneBucket : def;
  });
}
const isDoneStatus = Engine.isDone; // "done" or "archived" (one declaration, in js/core/engine.js)
/** Create and save a task from fields (activity starts with "created"; edit rules applied; a task created done gets a
 * completion time unless completedAt: null is passed), place it in buckets and number it in its project. opts: by,
 * implicitStatus. Returns the task. */
function createTask(fields, opts = {}) { return RenderPass.write(() => {
  const t = Object.assign(blankTask(), fields);
  t.activity = [{ at: Date.now(), field: "created", from: null, to: null, by: opts.by || "you" }];
  Engine.applyEditRules(null, t, !!fields.status && !opts.implicitStatus);
  // A task created already done (quick add /done, Taskwarrior "log", imports) gets a completion time unless the caller
  // passed completedAt: null on purpose (checklist items turned into tasks keep "no invented date").
  if (isDoneStatus(t) && !t.completedAt && !t.cancelled && !("completedAt" in fields && fields.completedAt === null)) { t.completedAt = Date.now(); if (t.status === "done") logCompletion(1); }
  placeInBuckets(t, "new");
  const p = S.projects[t.projectId];
  if (p) { p.nextNum = (p.nextNum || 1); t.num = p.nextNum; p.nextNum++; saveProject(p); }
  saveTask(t);
  if (t.reminders.length) remindersChanged(t);
  return t;
}); }
/* -- activity history (Plane-style field log) -- */
const TRACKED = ["title", "status", "priority", "due", "planned", "start", "end", "reviewAt", "projectId", "sectionId", "assignee", "tags", "contexts", "estimate", "points", "cycleId", "modules", "recurrence", "percent"];
/** Append an entry {at, field, from, to, by} to the task's activity log (last 200 kept). */
function logActivity(t, field, from, to, by = "you") {
  t.activity = (t.activity || []).concat([{ at: Date.now(), field, from: from === undefined ? null : from, to: to === undefined ? null : to, by }]).slice(-200);
}
/** Log every tracked field that differs between prev and t (percent excepted). */
function diffActivity(prev, t, by) {
  TRACKED.forEach(k => { const a = JSON.stringify(prev[k] ?? null), b = JSON.stringify(t[k] ?? null); if (a !== b && k !== "percent") logActivity(t, k, prev[k], t[k], by); });
}
/** Generic edit with Mindwtr status rules. */
function clearBoardPos(t) { if (t.pos && t.pos.board != null) { t.pos = Object.assign({}, t.pos); delete t.pos.board; } }
/** Apply patch to a task (after the task:patch pipe): a patch to done goes through completeTask; otherwise edit rules,
 * activity log, board order and bucket changes, saving (soon with opts.soon), reminders, and moving subtasks with a
 * moved task. Returns the task or null. */
function updateTask(id, patch, opts = {}) {
  const t = S.tasks[id]; if (!t) return null;
  patch = Pipes.run("task:patch", patch, t, opts); // js/tasks/default-times.js: default times
  const prev = clone(t);
  if (patch.status === "done" && !isDoneStatus(t)) { Object.assign(t, Object.assign({}, patch, { status: t.status })); return completeTask(id); }
  Object.assign(t, patch);
  Engine.applyEditRules(prev, t, "status" in patch);
  if (t.status !== prev.status) clearBoardPos(t); // Mindwtr: a status change clears the card's old column order
  if (!opts.soon) diffActivity(prev, t, opts.by);
  const moved = "projectId" in patch && patch.projectId !== prev.projectId;
  if (moved) { t.buckets = {}; t.sectionId = null; placeInBuckets(t, "new"); }
  if (prev.status === "done" && t.status !== "done" && t.status !== "archived") placeInBuckets(t, "reopen");
  if (opts.soon) saveTaskSoon(t); else saveTask(t);
  if (["due", "start", "end", "reminders", "status", "title", "remindMode"].some(k => k in patch)) remindersChanged(t);
  if (moved && !opts.noCascade) moveSubtasksWith(t);
  return t;
}
/** Subtasks follow their parent to its new project (Super Productivity); one toast offers Undo for the subtasks. */
function moveSubtasksWith(t) {
  const kids = Engine.subtreeIds(t.id, S.tasks).slice(1).map(k => S.tasks[k]).filter(k => k && !k.deletedAt && (k.projectId || null) !== (t.projectId || null));
  if (!kids.length) return;
  const before = kids.map(k => clone(k));
  kids.forEach(k => { const p = clone(k); k.projectId = t.projectId || null; k.sectionId = null; if (!t.projectId && t.areaId !== undefined) k.areaId = t.areaId || null; k.buckets = {}; placeInBuckets(k, "new"); diffActivity(p, k); saveTask(k); });
  toast(tx("toast.subtasksMoved", { count: kids.length }), () => before.forEach(b => { const k = S.tasks[b.id]; if (!k) return; Object.assign(k, { projectId: b.projectId, sectionId: b.sectionId, areaId: b.areaId, buckets: b.buckets }); saveTask(k); }));
}
/** Add delta to today's completion count in settings.log (never below 0) and save. */
function logCompletion(delta) { const k = today(); S.settings.log = S.settings.log || {}; S.settings.log[k] = Math.max(0, (S.settings.log[k] || 0) + delta); saveSettings(); }
/* Hooks "task:beforeComplete" (false: return c.result), then completeTaskNow (below the guards): "task:complete", the completion,
   "task:completed", c.after (CONTRACT.md section 5). */
function completeTask(id, opts = {}) { const c = { id, opts }; return Hooks.ask("task:beforeComplete", c) ? completeTaskNow(id, opts) : c.result; }
/** Complete a task between the task:complete and task:completed hooks, then run the c.after callbacks in reverse order. */
function completeTaskNow(id, opts) {
  const c = { id, opts, after: [] }; Hooks.emit("task:complete", c);
  try { const r = c.result = completeTaskCore(id, opts); Hooks.emit("task:completed", c); return r; } finally { for (let i = c.after.length - 1; i >= 0; i--) c.after[i](); }
}
/** Mark a task done (Engine.complete): buckets, activity, save; create the next copy of a repeating task (numbered,
 * relations copied); log the completion; toast with Undo (which also removes the next copy); run COMPLETE_HOOKS within
 * the same undo step; advance a sequential project. */
function completeTaskCore(id, opts = {}) {
  const t = S.tasks[id]; if (!t || isDoneStatus(t)) return;
  const before = clone(t);
  const r = Engine.complete(t, { now: new Date(), newId, completedAt: opts.completedAt });
  Object.assign(t, r.task); clearBoardPos(t); placeInBuckets(t, "done"); logActivity(t, "status", before.status, "done"); saveTask(t);
  let nxt = null;
  if (r.next) { nxt = r.next; placeInBuckets(nxt, "new"); const p = S.projects[nxt.projectId]; if (p) { nxt.num = p.nextNum || 1; p.nextNum = nxt.num + 1; saveProject(p); } saveTask(nxt); const [a, b] = Engine.relate(nxt, t, "copiedfrom"); Object.assign(nxt, a); Object.assign(t, b); saveTask(nxt); saveTask(t); remindersChanged(nxt); }
  remindersChanged(t);
  logCompletion(1);
  S.alerts = S.alerts.filter(x => x !== id);
  toast(nxt ? (nxt.due ? tx("toast.doneNextDue", { when: fmtWhen(nxt.due).toLowerCase() }) : nxt.start ? tx("toast.doneNextStarts", { when: fmtWhen(nxt.start).toLowerCase() }) : tx("toast.doneNextReady")) : r.ended ? tx("toast.doneLast") : r.paused ? (typeof LX === "function" ? LX("toast.donePaused", "Completed. The repeat is paused, so no next occurrence was added.") : "Completed. The repeat is paused, so no next occurrence was added.") : tx("toast.completed", { title: t.title.slice(0, 40) }), () => {
    Object.assign(t, before); saveTask(t); if (nxt) { delete S.tasks[nxt.id]; persistTask(nxt, true); } logCompletion(-1); remindersChanged(t);
  });
  COMPLETE_HOOKS.forEach(fn => { try { fn(t, nxt); } catch (e) { console.error(e); } });
  if (UNDO_JOIN) UNDO_JOIN(); // the hooks' writes (a reset timer on the next copy, …) join the completion's undo step: one Ctrl+Z undoes it
  afterProjectStepDone(t);
  return t;
}
/** Reopen a done task (Engine.reopen), put it back in its buckets, log it, and take back today's completion count if it
 * was completed today. */
function reopenTask(id) {
  const t = S.tasks[id]; if (!t) return;
  const wasToday = t.completedAt && ymd(new Date(t.completedAt)) === today();
  const was = t.status; Object.assign(t, Engine.reopen(t, new Date())); placeInBuckets(t, "reopen"); logActivity(t, "status", was, t.status); saveTask(t); remindersChanged(t);
  if (wasToday) logCompletion(-1);
  Hooks.emit("task:reopened", { id });
}
function toggleDone(id) { const t = S.tasks[id]; if (!t) return; if (isDoneStatus(t)) reopenTask(id); else completeTask(id); }
/** Mindwtr: when the last next action of a project (or section, in section scope) is completed, ask for the next action. */
function afterProjectStepDone(t) {
  const p = S.projects[t.projectId]; if (!p || p.status !== "active") return;
  const scopeSection = p.flow === "seq-section" || (p.flow === "per-section");
  const rest = all().filter(x => x.projectId === p.id && x.status === "next" && !x.cancelled && (!scopeSection || x.sectionId === t.sectionId));
  if (rest.length) return;
  // Only in context (js/review/next-action-fed.js napInContext): not when a completion made elsewhere (API, sync) would pop over an unrelated page.
  const ok = typeof napInContext === "function" ? napInContext(p, t) : () => true;
  if (typeof nextActionPrompt === "function") setTimeout(() => { if (ok()) nextActionPrompt(p, scopeSection ? t.sectionId : null); }, 350);
}
/** Cancel a task (archived with cancelled: true, its previous status kept) with an Undo toast. */
function cancelTask(id) { const t = S.tasks[id]; if (!t) return; const prev = clone(t); Object.assign(t, { prevStatus: t.status, status: "archived", cancelled: true, archivedAt: Date.now(), focused: false }); saveTask(t); remindersChanged(t); toast(tx("toast.cancelled"), () => { Object.assign(t, prev); saveTask(t); remindersChanged(t); }); }
/** Archive a task now and update its reminders. */
function archiveTask(id) { const t = S.tasks[id]; if (!t) return; Object.assign(t, { status: "archived", archivedAt: Date.now(), focused: false }); saveTask(t); remindersChanged(t); }
/** Move a task to Trash (unless a task:beforeTrash hook refuses), closing it in the drawer; may offer to trash its
 * subtasks too. opts.silent: no toast. */
function trashTask(id, opts = {}) { return RenderPass.write(() => {
  if (!Hooks.ask("task:beforeTrash", { id, opts })) return;
  const t = S.tasks[id]; if (!t) return;
  t.deletedAt = Date.now(); t.focused = false; logActivity(t, "deleted", null, true); saveTask(t); remindersChanged(t);
  if (S.openId === id) closeDrawer();
  if (!opts.silent && typeof trashSubtasksPrompt === "function" && trashSubtasksPrompt(t)) return; // js/tasks/outline.js: inline "also trash subtasks?" toast
  if (!opts.silent) toast(tx("toast.trashed"), () => restoreTask(id));
}); }
/** Restore a task from Trash into its buckets; refused (with a toast) while its project is in Trash. */
function restoreTask(id) { return RenderPass.write(() => {
  const t = S.tasks[id]; if (!t) return;
  const p = S.projects[t.projectId];
  if (p && p.deletedAt) { toast(tx("toast.restoreProjectFirst")); return; }
  t.deletedAt = null; placeInBuckets(t, isDoneStatus(t) ? "done" : "reopen"); saveTask(t); remindersChanged(t);
}); }
/* A permanent delete must still reach other devices (wave 11, FULL-APPFLOWY observation 1). The merge keeps a live copy
   edited within 30 s of a tombstone (lib/sync-merge.js liveSurvives: a tombstone carries no clocks), so every purge's
   tombstone is stamped just past that window after this device's newest operation on the record: every copy this device
   has seen loses, the live copy a server holds when the record was trashed and purged soon after a sync too (the
   "resurrect" bug, test/resurrect-sync.smoke.js RES-05); an edit made elsewhere later than that still wins. */
function purgeStamp(r) {
  const n = v => (typeof v === "number" ? v : Date.parse(v) || 0);
  return Math.max(Date.now(), Math.max(n(r && r.updatedAt), n(r && r.createdAt), n(r && r.deletedAt)) + 31000);
}
/** Delete a task for good: a tombstone that wins over every copy, its calendar events and stored attachments removed,
 * and relations to it dropped from other tasks. */
function purgeTask(id) { return RenderPass.write(() => {
  const t = S.tasks[id]; if (!t) return;
  t.deletedAt = purgeStamp(t); // the tombstone (persistTask(t, true)) must win over every copy this device has seen
  calDeleteAll(t);
  (t.attachments || []).forEach(a => { if (CAP.assets) Promise.resolve(CAP.assets.delete(a.id)).catch(() => {}); });
  (t.relations || []).forEach(r => { const o = S.tasks[r.taskId]; if (o) { o.relations = (o.relations || []).filter(x => x.taskId !== id); saveTask(o); } });
  delete S.tasks[id]; persistTask(t, true); scheduleRender();
}); }
/** Duplicate a task (with its subtasks when it has any or is one), numbered in its project, with an Undo toast. */
function duplicateTaskAction(id) {
  const t = S.tasks[id]; if (!t) return;
  if (typeof duplicateWithSubtasks === "function" && (Engine.childrenOf(t, S.tasks).length || Engine.parentOf(t, S.tasks))) return duplicateWithSubtasks(id); // js/tasks/outline.js
  const { copy, source } = Engine.duplicateTask(t, new Date(), newId);
  const p = S.projects[copy.projectId]; if (p) { copy.num = p.nextNum || 1; p.nextNum = copy.num + 1; saveProject(p); }
  copy.title = t.title; copy.activity = [{ at: Date.now(), field: "created", from: null, to: "duplicate of " + t.title, by: "you" }]; saveTask(copy); Object.assign(t, source); saveTask(t); remindersChanged(copy);
  toast(tx("toast.duplicated"), () => purgeTask(copy.id));
  return copy;
}
/** Skip the current occurrence of a fixed repeating task (Recur.skip; refused for fluid repeats): moves it to its next
 * date or creates the next copy, with an Undo toast. */
function skipOccurrence(id) {
  const t = S.tasks[id]; if (!t || !t.recurrence) return;
  if (t.recurrence.strategy === "fluid") { toast(tx("toast.skipFixedOnly")); return; }
  const r = Recur.skip(t, { now: new Date() });
  const before = clone(t); let nxt = null;
  const undo = () => { if (nxt && S.tasks[nxt.id]) purgeTask(nxt.id); Object.keys(t).forEach(k => { if (!(k in before)) delete t[k]; }); Object.assign(t, before); saveTask(t); remindersChanged(t); };
  Object.assign(t, { status: "archived", archivedAt: Date.now(), skipped: true, focused: false }); saveTask(t); remindersChanged(t);
  if (r && !r.ended) {
    nxt = Object.assign(clone(t), { id: newId(), status: t.prevStatus && t.prevStatus !== "done" ? t.prevStatus : "next", skipped: false, archivedAt: null, start: r.start || null, due: r.due || null, end: r.end || null, reviewAt: r.reviewAt || null,
      recurrence: Object.assign({}, t.recurrence, { occurrence: r.occurrence }, r.anchorDay ? { anchorDay: r.anchorDay } : {}), steps: (t.steps || []).map(s => ({ ...s, done: false })), firedKeys: {}, calEvents: {}, relations: [], createdAt: Date.now() });
    if (nxt.status === "archived") nxt.status = "next";
    saveTask(nxt); remindersChanged(nxt); toast(nxt.due ? tx("toast.skippedNextDue", { when: fmtWhen(nxt.due).toLowerCase() }) : tx("toast.skippedNext"), undo);
  } else toast(tx("toast.skippedLast"), undo);
}
/** End a repeating task's series: the task is cancelled and its recurrence marked cancelledSeries. */
function cancelSeries(id) { const t = S.tasks[id]; if (!t) return; Object.assign(t, { status: "archived", archivedAt: Date.now(), cancelled: true, focused: false }); t.recurrence = Object.assign({}, t.recurrence, { cancelledSeries: true }); saveTask(t); remindersChanged(t); toast(tx("toast.seriesCancelled")); }
/** Relate two tasks (Engine.relate with kind) and save both. */
function relateTasks(aId, bId, kind) { const a = S.tasks[aId], b = S.tasks[bId]; if (!a || !b) return; const [x, y] = Engine.relate(a, b, kind); Object.assign(a, x); Object.assign(b, y); saveTask(a); saveTask(b); }
/** Remove the relation of kind between two tasks and save them; when b is gone, just drop a's relations to it. */
function unrelateTasks(aId, bId, kind) { const a = S.tasks[aId], b = S.tasks[bId]; if (!a || !b) { if (a) { a.relations = a.relations.filter(r => r.taskId !== bId); saveTask(a); } return; } const [x, y] = Engine.unrelate(a, b, kind); Object.assign(a, x); Object.assign(b, y); saveTask(a); saveTask(b); }
