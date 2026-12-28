"use strict";
/**
 * Taskwarrior import on a snapshot (POST /v1/import and the command-line client's `trellis import`, encrypted spaces too).
 * The file is read and planned by the app's own importer (vendor/taskwarrior.js = app/js/taskwarrior/taskwarrior.js
 * TWA.toPlan: dates, tags, priority, nested projects, annotations, dependencies, repeating series folded into one task,
 * prototype keys dropped); this module applies the plan the way the app's import does (js/io/import-ui.js), on the server's
 * record operations (src/trellis.js):
 *   - projects "a.b.c" reuse an existing live project of that path (any case) or are created with their parent;
 *   - a task whose Taskwarrior uuid was imported before (ext.id) or that Trellis exported (TWA.uuidFor of its id) is updated
 *     in place, as Taskwarrior's import does; every other one is created with its entry / end dates and annotations;
 *   - depends → "blocked by" / "blocking" relations on both tasks; UDAs stay in ext.raw (kept for re-import and export).
 * importTaskwarrior(snapshot, text, now) → {added, updated, projects, skipped, warnings}. Throws HttpError 400 on a bad file.
 */
const T = require("./trellis");
globalThis.TrellisSyncMerge = globalThis.TrellisSyncMerge || require("../vendor/sync-merge.js");
globalThis.TwPrio = globalThis.TwPrio || require("../vendor/tw-prio.js");
const TWA = require("../vendor/taskwarrior.js");

const MAX_TASKS = 20000;
const live = r => r && typeof r === "object" && !r.deletedAt;

/** The project id for a plan project (its parent first), reusing a live project of the same name under the same parent. */
function projectIds(s, plan, now, stats) {
  const byKey = new Map(plan.projects.map(p => [p.key, p]));
  const ids = new Map();
  const resolve = key => {
    if (ids.has(key)) return ids.get(key);
    const p = byKey.get(key); if (!p) return null;
    ids.set(key, null); // a parent loop in a hand-made file ends here
    const parentId = p.parentKey ? resolve(p.parentKey) : null;
    const name = String(p.name || "").trim().slice(0, 300) || "Imported";
    const had = Object.values(s.projects || {}).find(x => live(x) && String(x.name || "").toLowerCase() === name.toLowerCase() && (x.parentId || null) === parentId);
    const id = had ? had.id : T.createProject(s, parentId ? { name, parentId } : { name }, now).id;
    if (!had) stats.projects++;
    ids.set(key, id);
    return id;
  };
  plan.projects.forEach(p => resolve(p.key));
  return ids;
}

/** Apply a Taskwarrior export to snapshot s. */
function importTaskwarrior(s, text, now) {
  const plan = TWA.toPlan(String(text || ""));
  if (plan.error) throw new T.HttpError(400, plan.error);
  if (plan.tasks.length > MAX_TASKS) throw new T.HttpError(413, `an import holds at most ${MAX_TASKS} tasks`);
  s.tasks = s.tasks || {}; s.projects = s.projects || {};
  const stats = { added: 0, updated: 0, projects: 0, skipped: 0, warnings: plan.warnings.slice(0, 20) };
  const pids = projectIds(s, plan, now, stats);
  const byUuid = new Map();
  for (const t of Object.values(s.tasks)) {
    if (!t || typeof t !== "object") continue;
    if (t.ext && t.ext.system === "taskwarrior" && typeof t.ext.id === "string") byUuid.set(t.ext.id, t);
    byUuid.set(TWA.uuidFor(t.id), byUuid.get(TWA.uuidFor(t.id)) || t);
  }
  const keyToId = new Map();
  const ms = now.getTime();
  for (const p of plan.tasks) {
    const uuid = p.ext && p.ext.id;
    const fields = { title: String(p.title || "(untitled)").slice(0, 500), status: p.status === "done" ? "done" : p.status === "someday" ? "someday" : "next", priority: Number.isInteger(p.priority) ? Math.max(0, Math.min(5, p.priority)) : 0,
      tags: p.tags || [], projectId: p.projectKey ? pids.get(p.projectKey) || null : null, due: p.due || null, planned: p.planned || null, start: p.start || null, recurrence: p.recurrence || null };
    for (const k of ["due", "planned", "start"]) if (fields[k] && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(fields[k])) fields[k] = null;
    const cur = uuid ? byUuid.get(uuid) : null;
    let t;
    if (cur) {
      t = cur;
      Object.assign(t, fields, { updatedAt: ms });
      if (fields.status !== "done") { t.completedAt = null; t.archivedAt = null; }
      stats.updated++;
    } else {
      t = T.createTask(s, Object.assign({}, fields, { status: fields.status === "done" ? "next" : fields.status }), now, { explicitStatus: true, createdAt: Number.isFinite(p.createdAt) ? p.createdAt : null, by: "import" });
      if (fields.status === "done") t.status = "done";
      stats.added++;
    }
    if (fields.status === "done") t.completedAt = Number.isFinite(p.completedAt) ? p.completedAt : t.completedAt || ms;
    t.deletedAt = Number.isFinite(p.deletedAt) ? p.deletedAt : null;
    const comments = Array.isArray(t.comments) ? t.comments.slice() : [];
    for (const c of p.comments || []) if (c && c.text && !comments.some(x => x && x.text === c.text)) comments.push({ id: T.newId(), text: String(c.text).slice(0, 10000), at: Number.isFinite(c.at) ? c.at : ms });
    t.comments = comments.slice(0, 500);
    t.ext = Object.assign({}, t.ext, p.ext, { importedAt: ms });
    keyToId.set(p.key, t.id);
  }
  // dependencies: a uuid in this file, or one imported / exported before
  const relate = (a, kind, b) => { a.relations = Array.isArray(a.relations) ? a.relations : []; if (!a.relations.some(r => r && r.kind === kind && r.taskId === b.id)) a.relations.push({ kind, taskId: b.id }); };
  for (const [key, meta] of Object.entries(plan.twMeta)) {
    const t = s.tasks[keyToId.get(key)]; if (!t) continue;
    for (const u of meta.depends || []) {
      const k = plan.twUuidKey[u]; const dep = k ? s.tasks[keyToId.get(k)] : byUuid.get(u);
      if (!dep || dep === t) { stats.skipped++; continue; }
      relate(t, "blocked", dep); relate(dep, "blocking", t);
    }
  }
  return stats;
}

module.exports = { importTaskwarrior };
