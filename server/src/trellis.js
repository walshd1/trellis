"use strict";
/**
 * Trellis domain helpers for the server: loads the vendored pure app modules
 * (Engine, Recur, QuickAdd) and implements record operations on a snapshot with the
 * app's own rules (status/date edit rules, completion + recurrence, soft delete).
 * All functions mutate the snapshot passed in and take `now` (a Date) explicitly.
 */
const crypto = require("node:crypto");
const Recur = require("../vendor/recur.js");
// engine.js looks Recur up as a global (it is a classic browser script).
if (typeof globalThis.Recur === "undefined") globalThis.Recur = Recur;
const Engine = require("../vendor/engine.js");
const { QuickAdd } = require("../vendor/parse.js");

const STATUSES = ["inbox", "next", "waiting", "someday", "reference", "done", "archived"];
// a date field is "YYYY-MM-DD[THH:MM]" naming a real day and time (src/ical.js realWhen): "2026-02-31" and "T25:00" are refused on
// every way in (REST, broker, Taskwarrior import, .ics, CalDAV), not only at CalDAV import
const { realWhen } = require("./ical");
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString("hex");

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
  /** An error answer with a machine-readable code: the body sendError writes is {error: message, code, ...extra}. The same
   *  as new HttpError(status, message, {code, ...extra}); modules that had a private copy of this use it. Tests:
   *  test/http-error-coded.test.js. */
  static coded(status, code, message, extra) { return new HttpError(status, message, Object.assign({ code }, extra || {})); }
}

function blankTask(now) {
  const ms = now.getTime();
  return { v: 2, id: newId(), title: "", notes: "", status: "inbox", cancelled: false, projectId: null, sectionId: null, areaId: null, contexts: [], tags: [], priority: 0, energy: null, assignee: "",
    estimate: null, start: null, due: null, end: null, reviewAt: null, relStart: null, recurrence: null, reminders: [], firedKeys: {}, calEvents: {}, remindMode: "default", nagMin: 0,
    steps: [], taskMode: "task", links: [], attachments: [], relations: [], comments: [], buckets: {}, pos: {}, focused: false, starred: false, myDay: null, location: "", color: null,
    percent: 0, pushCount: 0, timeSpent: 0, createdAt: ms, updatedAt: ms, completedAt: null, archivedAt: null, deletedAt: null };
}

/* ---------- validation of client-writable task fields ---------- */
const strArr = v => Array.isArray(v) && v.every(x => typeof x === "string");
// round 11 (Taskwarrior row 200): time intervals {s, e[, k]} (ms) and tracked seconds per day, as the app keeps them
const okInterval = x => !!x && typeof x === "object" && !Array.isArray(x) && Number.isSafeInteger(x.s) && Number.isSafeInteger(x.e) && x.e > x.s && x.e - x.s <= 7 * 864e5 && (x.k === undefined || x.k === "" || x.k === "alongside") && Object.keys(x).every(k => k === "s" || k === "e" || k === "k");
const okTsd = v => !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length <= 5000 && Object.entries(v).every(([d, n]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 86400);
const dateOrNull = v => v === null || (typeof v === "string" && realWhen(v));
const TASK_FIELDS = {
  title: v => typeof v === "string" && v.trim().length > 0 && v.length <= 500,
  notes: v => typeof v === "string" && v.length <= 100000,
  status: v => STATUSES.includes(v),
  cancelled: v => typeof v === "boolean",
  projectId: v => v === null || typeof v === "string",
  sectionId: v => v === null || typeof v === "string",
  areaId: v => v === null || typeof v === "string",
  contexts: strArr, tags: strArr,
  priority: v => Number.isInteger(v) && v >= 0 && v <= 5,
  energy: v => v === null || ["low", "medium", "high"].includes(v),
  assignee: v => typeof v === "string" && v.length <= 200,
  estimate: v => v === null || (typeof v === "number" && v >= 0),
  start: dateOrNull, due: dateOrNull, end: dateOrNull, reviewAt: dateOrNull, planned: dateOrNull, // planned = Todoist/Things "date" (app data model)
  relStart: v => v === null || (typeof v === "object" && !Array.isArray(v)),
  recurrence: v => v === null || (typeof v === "object" && !Array.isArray(v) && typeof v.freq === "string"),
  reminders: Array.isArray, steps: Array.isArray, links: Array.isArray, attachments: Array.isArray,
  taskMode: v => v === "task" || v === "list",
  focused: v => typeof v === "boolean", starred: v => typeof v === "boolean",
  myDay: dateOrNull,
  location: v => typeof v === "string", color: v => v === null || typeof v === "string",
  percent: v => typeof v === "number" && v >= 0 && v <= 100,
  pushCount: v => Number.isInteger(v) && v >= 0, timeSpent: v => typeof v === "number" && v >= 0,
  intervals: v => v === null || (Array.isArray(v) && v.length <= 100 && v.every(okInterval)), tsd: v => v === null || okTsd(v), tsdAt: v => v === null || Number.isSafeInteger(v),
  order: v => typeof v === "number", focusOrder: v => typeof v === "number",
  workspaceId: v => v === null || (typeof v === "string" && v.length <= 80), // app workspaces (js/projects/workspaces.js); absent = default
};
/** Workspace filter (?workspace=): "default" (or "") matches records without workspaceId. */
const inWorkspace = (r, ws) => ws === undefined || ((r.workspaceId || "default") === (ws || "default"));
function cleanTaskFields(input, { allowTitle = true } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "fields must be an object");
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (!Object.hasOwn(TASK_FIELDS, k)) continue; // unknown / server-managed fields are ignored
    if (k === "title" && !allowTitle) continue;
    if (!TASK_FIELDS[k](v)) throw new HttpError(400, `invalid value for ${k}`);
    out[k] = k === "contexts" || k === "tags" ? v.map(x => x.toLowerCase().replace(/^[@#+]/, "")) : v;
  }
  return out;
}

/* ---------- queries ---------- */
const liveTasks = s => Object.values(s.tasks || {}).filter(t => !t.deletedAt);
const isDone = t => t.status === "done" || t.status === "archived";
function textMatch(t, q) {
  if (!q) return true;
  const hay = [t.title, t.notes, t.assignee, t.location, ...(t.tags || []), ...(t.contexts || [])].filter(Boolean).join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w.replace(/^[@#]/, "")));
}
function listTasks(s, { query = "", status = null, all = false, deleted = false, projectId, workspace } = {}) {
  return Object.values(s.tasks || {})
    .filter(t => deleted || !t.deletedAt)
    .filter(t => inWorkspace(t, workspace))
    .filter(t => (status ? t.status === status : all || deleted || !isDone(t)))
    .filter(t => projectId === undefined || (t.projectId || null) === projectId)
    .filter(t => textMatch(t, query))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
}
function listProjects(s, { deleted = false, query = "", workspace } = {}) {
  return Object.values(s.projects || {}).filter(p => deleted || !p.deletedAt).filter(p => inWorkspace(p, workspace))
    .filter(p => !query || [p.name, p.notes].filter(Boolean).join(" ").toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
}

/* ---------- task mutations ---------- */
function getTask(s, id, { includeDeleted = false } = {}) {
  const t = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
  if (!t || (t.deletedAt && !includeDeleted)) throw new HttpError(404, "task not found");
  return t;
}

function assignNumber(s, t, now) {
  const p = t.projectId && s.projects && s.projects[t.projectId];
  if (!p) return;
  t.num = p.nextNum || 1; p.nextNum = t.num + 1; p.updatedAt = now.getTime();
}

function quickAddOptions(s, now) {
  const st = s.settings || {};
  return {
    mode: st.quickAddMode || "mindwtr", now, // the app's default style; settings.quickAddMode syncs (app/js/sync/sync.js SYNC_KEYS)
    projects: Object.values(s.projects || {}).filter(p => !p.deletedAt && p.status !== "archived").map(p => ({ id: p.id, name: p.name, sections: (p.sections || []).map(x => ({ id: x.id, name: x.title || x.name || "" })) })),
    areas: (st.areas || []).map(a => ({ id: a.id, name: a.name })),
    people: (st.people || []).map(p => p.name),
    settings: { detectDates: st.detectDates !== false, cleanDates: st.cleanDates !== false, defaultDueTime: st.defaultDueTime || null, weekStart: st.weekStart || 1 },
    // the user's choices (app Settings → Choose how Trellis works; sync group "choices"): a plain date's field, repeat defaults
    plainDate: st.plainDateMeans, repeatStrategy: st.defaultRepeatStrategy, repeatMode: st.defaultRepeatMode,
  };
}

/** Parse quick-add text with the app's parser into task fields (may create a project, as the app does). */
function fieldsFromQuickAdd(s, input, now, { allowProjectCreation = true } = {}) {
  const p = QuickAdd.parse(String(input).trim(), quickAddOptions(s, now));
  const f = { title: p.title || String(input).trim() };
  if (p.newProjectName) {
    if (!allowProjectCreation) throw new HttpError(403, "this credential cannot create projects");
    f.projectId = createProject(s, { name: p.newProjectName.replace(/_/g, " ") }, now).id;
  }
  ["projectId", "sectionId", "areaId", "priority", "energy", "estimate", "start", "due", "planned", "end", "reviewAt", "recurrence", "notes", "status", "focused", "starred", "assignee"].forEach(k => { if (p[k] !== undefined && p[k] !== null) f[k] = p[k]; });
  if (p.contexts && p.contexts.length) f.contexts = p.contexts;
  if (p.tags && p.tags.length) f.tags = p.tags;
  if (p.links && p.links.length) f.links = p.links;
  if (p.reminders && p.reminders.length) f.reminders = p.reminders.map(r => Object.assign({ id: newId() }, r));
  if (p.myDay) f.myDay = Engine.ymd(now);
  if (f.recurrence && !f.recurrence.ends) f.recurrence.ends = { type: "never" };
  return { fields: f, explicitStatus: !!p.status, parsed: { chips: p.chips || [], warnings: p.warnings || [] } };
}

/** Fields for an Inbox capture (capture webhook, MCP trellis_capture, e-mail-in): the first line / subject is read with the
 *  user's quick-add style (as typing it into the app's Inbox would); the task stays in the Inbox unless the text sets a status. */
function captureFields(s, line, now) {
  const text = String(line || "").trim();
  if (!text) return { fields: { title: "", status: "inbox" } };
  let r; try { r = fieldsFromQuickAdd(s, text, now); } catch { r = { fields: { title: text } }; }
  const f = r.fields; if (!f.title) f.title = text;
  if (!f.status) f.status = "inbox";
  return { fields: f, parsed: r.parsed };
}

/** Where the workspace's Inbox is a project (app CONTRACT.md "Inbox mode"), an unprocessed task with no project goes into it:
 *  captures, e-mail in, IMAP, forms, MCP and the REST API land where the app's quick add would put them. */
function placeInInbox(s, t) {
  if (t.status !== "inbox" || t.projectId) return;
  const p = Engine.liveInbox(s.projects, t.workspaceId);
  if (p) t.projectId = p.id;
}
function createTask(s, fields, now, { explicitStatus = !!fields.status, id = null, createdAt = null, by = "api" } = {}) {
  s.tasks = s.tasks || {};
  const t = Object.assign(blankTask(now), fields);
  if (id) t.id = id;
  if (createdAt) t.createdAt = createdAt;
  if (t.projectId && !(s.projects && Object.hasOwn(s.projects, t.projectId) && !s.projects[t.projectId].deletedAt)) throw new HttpError(400, "projectId does not reference a live project");
  if (t.projectId && t.workspaceId === undefined && s.projects[t.projectId].workspaceId) t.workspaceId = s.projects[t.projectId].workspaceId; // same workspace as its project
  t.activity = [{ at: now.getTime(), field: "created", from: null, to: null, by }];
  Engine.applyEditRules(null, t, explicitStatus);
  placeInInbox(s, t);
  assignNumber(s, t, now);
  s.tasks[t.id] = t;
  return t;
}

function completeTask(s, id, now) {
  const t = getTask(s, id);
  if (isDone(t)) return { task: t, next: null, ended: false, already: true };
  const r = Engine.complete(t, { now, newId });
  Object.assign(t, r.task);
  t.activity = (t.activity || []).concat([{ at: now.getTime(), field: r.inPlace ? "repeat" : "status", from: r.inPlace ? null : r.task.prevStatus, to: r.inPlace ? t.due || t.start || null : "done", by: "api" }]).slice(-200);
  let next = null;
  if (r.next) {
    next = r.next;
    assignNumber(s, next, now);
    const [a, b] = Engine.relate(next, t, "copiedfrom");
    Object.assign(next, a); Object.assign(t, b);
    s.tasks[next.id] = next;
  }
  s.settings = s.settings || {};
  const day = Engine.ymd(now);
  s.settings.log = Object.assign({}, s.settings.log, { [day]: ((s.settings.log || {})[day] || 0) + 1 });
  s.settings.updatedAt = now.getTime();
  return { task: t, next, ended: r.ended };
}

function patchTask(s, id, patch, now) {
  const t = getTask(s, id);
  const clean = cleanTaskFields(patch);
  if (clean.projectId && !(s.projects && Object.hasOwn(s.projects, clean.projectId) && !s.projects[clean.projectId].deletedAt)) throw new HttpError(400, "projectId does not reference a live project");
  if (clean.status === "done" && !isDone(t)) {
    const rest = Object.assign({}, clean); delete rest.status;
    Object.assign(t, rest);
    return completeTask(s, id, now);
  }
  const prev = JSON.parse(JSON.stringify(t));
  Object.assign(t, clean);
  Engine.applyEditRules(prev, t, "status" in clean);
  if ("projectId" in clean && clean.projectId !== prev.projectId) { t.buckets = {}; t.sectionId = null; assignNumber(s, t, now); }
  if (isDone(prev) && !isDone(t)) { t.completedAt = null; t.archivedAt = null; }
  if (clean.status === "archived" && !t.archivedAt) t.archivedAt = now.getTime();
  t.updatedAt = now.getTime();
  return { task: t, next: null };
}

/* ---------- task versions and lifecycle (round 10, N7) ---------- */
/** A task's version token: the same strong ETag GET /v1/tasks/:id sends (sha256 of the stored record, as store.etagOf). */
const taskVersion = t => `"${crypto.createHash("sha256").update(JSON.stringify(t)).digest("hex").slice(0, 32)}"`;
/** If-Match / expectedVersion check: absent or "*" passes; otherwise one of the listed tags (weak or strong) must match. */
function checkVersion(t, ifMatch) {
  if (ifMatch == null || ifMatch === "" || String(ifMatch).trim() === "*") return;
  const want = taskVersion(t);
  const tags = String(ifMatch).split(",").map(x => x.trim().replace(/^W\//, "")).filter(Boolean).map(x => (x.startsWith('"') ? x : `"${x}"`));
  if (!tags.includes(want)) throw new HttpError(412, "task_version_conflict", { message: "the task changed since it was read (If-Match mismatch)", version: want });
}
const REOPEN_STATUSES = ["next", "inbox", "waiting", "someday"];
/** The finished instance of a repeating series whose next occurrence exists (a live task copied from it). */
function hasLiveSuccessor(s, t) {
  return (t.relations || []).some(r => r && r.kind === "copiedto" && s.tasks && Object.hasOwn(s.tasks, r.taskId) && !s.tasks[r.taskId].deletedAt);
}
/** Done, archived or cancelled → open again with the same id. Refuses Trash (409) and a repeating series' finished instance. */
function reopenTask(s, id, status, now) {
  const st = status == null || status === "" ? "next" : status;
  if (!REOPEN_STATUSES.includes(st)) throw new HttpError(400, `status must be one of ${REOPEN_STATUSES.join(", ")}`);
  const t = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
  if (!t) throw new HttpError(404, "task not found");
  if (t.deletedAt) throw new HttpError(409, "task_in_trash", { message: "the task is in Trash: restore it first" });
  if (!isDone(t) && !t.cancelled) return { task: t, already: true };
  if (t.recurrence && hasLiveSuccessor(s, t)) throw new HttpError(409, "recurring_terminal", { message: "this occurrence of a repeating task already has its next one; reopen that instead" });
  const prev = JSON.parse(JSON.stringify(t));
  Object.assign(t, { status: st, cancelled: false, completedAt: null, archivedAt: null });
  Engine.applyEditRules(prev, t, true);
  if (t.pos && t.pos.board != null) { t.pos = Object.assign({}, t.pos); delete t.pos.board; } // a new status column: board order resets (app core.js clearBoardPos)
  t.completedAt = null; t.archivedAt = null; t.updatedAt = now.getTime();
  t.activity = (t.activity || []).concat([{ at: now.getTime(), field: "status", from: prev.status, to: st, by: "api" }]).slice(-200);
  return { task: t, already: false };
}
/** Bring a task back from Trash (a live task is returned unchanged). */
function restoreTask(s, id, now) {
  const t = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
  if (!t) throw new HttpError(404, "task not found");
  if (!t.deletedAt) return { task: t, already: true };
  t.deletedAt = null; t.updatedAt = now.getTime();
  t.activity = (t.activity || []).concat([{ at: now.getTime(), field: "restored", from: null, to: null, by: "api" }]).slice(-200);
  return { task: t, already: false };
}
/** settings.people (read-only), deleted entries only on request. */
function listPeople(s, { deleted = false } = {}) {
  const list = (s.settings && Array.isArray(s.settings.people) ? s.settings.people : []).filter(p => p && typeof p === "object");
  return list.filter(p => deleted || !p.deletedAt);
}

/* ---------- comments (Taskwarrior annotations; the command-line client's annotate) ---------- */
const MAX_COMMENTS = 500, MAX_COMMENT_LEN = 10000;
/**
 * Add a comment {id, text, at} to a task (the shape the app's detail drawer writes). restore {id, at}: put back a comment
 * that was removed (the command-line client's undo of a denotate) with its own id and time; a comment with that id that
 * is still there is returned unchanged.
 */
function addComment(s, id, text, now, restore = null) {
  const t = getTask(s, id);
  const v = typeof text === "string" ? text.trim() : "";
  if (!v) throw new HttpError(400, "send the comment as `text`");
  if (v.length > MAX_COMMENT_LEN) throw new HttpError(400, `a comment holds at most ${MAX_COMMENT_LEN} characters`);
  const list = Array.isArray(t.comments) ? t.comments : [];
  if (restore != null) {
    if (typeof restore !== "object" || typeof restore.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(restore.id) || !(Number.isFinite(restore.at) && restore.at > 0 && restore.at <= now.getTime() + 86400000)) throw new HttpError(400, "restore needs the comment's id and time");
    const had = list.find(c => c && c.id === restore.id);
    if (had) return { task: t, comment: had, already: true };
  }
  if (list.length >= MAX_COMMENTS) throw new HttpError(409, `a task holds at most ${MAX_COMMENTS} comments`);
  const c = restore ? { id: restore.id, text: v, at: restore.at } : { id: newId(), text: v, at: now.getTime() };
  t.comments = list.concat([c]);
  t.updatedAt = now.getTime();
  return { task: t, comment: c };
}
/** Remove one comment by id (404 when the task has none with that id). */
function removeComment(s, id, commentId, now) {
  const t = getTask(s, id);
  const list = Array.isArray(t.comments) ? t.comments : [];
  const rest = list.filter(c => !(c && c.id === commentId));
  if (rest.length === list.length) throw new HttpError(404, "comment not found");
  t.comments = rest;
  t.updatedAt = now.getTime();
  return t;
}

function archiveTask(s, id, now) {
  const t = getTask(s, id);
  Object.assign(t, { status: "archived", archivedAt: now.getTime(), focused: false, updatedAt: now.getTime() });
  return t;
}
function deleteTask(s, id, now) {
  const t = getTask(s, id);
  Object.assign(t, { deletedAt: now.getTime(), focused: false, updatedAt: now.getTime() });
  return t;
}

/** Remove a task for good (Taskwarrior purge; the command line only offers it for deleted tasks); a tombstone tells other
 *  devices to drop it. */
function purgeTask(s, id, now) {
  const t = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
  if (!t) throw new HttpError(404, "task not found");
  delete s.tasks[id];
  s.tombstones = Object.assign({}, s.tombstones, { [id]: now.getTime() });
  return { id, purged: true, title: t.title || "" };
}

/* ---------- Taskwarrior contexts (settings.twContexts, shared with the app's js/taskwarrior/contexts.js) ---------- */
/** The live contexts [{id, name, filter}]. */
const listContexts = s => (s.settings && Array.isArray(s.settings.twContexts) ? s.settings.twContexts : []).filter(c => c && typeof c === "object" && typeof c.id === "string" && typeof c.name === "string");
const ctxName = v => (typeof v === "string" ? v.trim() : "");
/** Define a context (a name and a filter); the same name (any case) changes that context's filter. → the context */
function defineContext(s, body, now) {
  const name = ctxName(body && body.name), filter = typeof (body && body.filter) === "string" ? body.filter.trim() : "";
  if (!name || name.length > 60 || /\s/.test(name)) throw new HttpError(400, "a context needs a name (one word, at most 60 characters)");
  if (!filter || filter.length > 500) throw new HttpError(400, "a context needs a filter (at most 500 characters)");
  const t = now.getTime(); const list = listContexts(s);
  if (list.length >= 200 && !list.some(c => c.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, "at most 200 contexts");
  s.settings = s.settings || {};
  const had = list.find(c => c.name.toLowerCase() === name.toLowerCase());
  const c = had ? Object.assign({}, had, { filter, updatedAt: t }) : { id: "ctx" + newId(), name, filter, updatedAt: t };
  s.settings.twContexts = had ? list.map(x => (x === had ? c : x)) : list.concat([c]);
  s.settingsMeta = Object.assign({}, s.settingsMeta, { twContexts: t });
  return c;
}
/** Remove a context by id or name (404 when there is none); a settings tombstone tells other devices. */
function removeContext(s, idOrName, now) {
  const v = ctxName(idOrName).toLowerCase(); const list = listContexts(s);
  const c = list.find(x => x.id === idOrName) || list.find(x => x.name.toLowerCase() === v);
  if (!c) throw new HttpError(404, "context not found");
  const t = now.getTime();
  s.settings.twContexts = list.filter(x => x !== c);
  s.settingsMeta = Object.assign({}, s.settingsMeta, { twContexts: t });
  s.settingsTombstones = Object.assign({}, s.settingsTombstones); s.settingsTombstones.twContexts = Object.assign({}, s.settingsTombstones.twContexts, { [c.id]: t });
  return c;
}

/* ---------- projects ---------- */
const PROJECT_FIELDS = {
  name: v => typeof v === "string" && v.trim().length > 0 && v.length <= 300,
  notes: v => typeof v === "string", status: v => typeof v === "string" && v.length <= 40,
  color: v => v === null || typeof v === "string", areaId: v => v === null || typeof v === "string",
  workspaceId: v => v === null || (typeof v === "string" && v.length <= 80),
  parentId: v => v === null || typeof v === "string", flow: v => ["parallel", "seq-all", "seq-section", "per-section"].includes(v),
  reviewAt: dateOrNull, start: dateOrNull, due: dateOrNull, identifier: v => typeof v === "string" && v.length <= 20,
  focused: v => typeof v === "boolean", favorite: v => typeof v === "boolean", cancelled: v => typeof v === "boolean",
};
function cleanProjectFields(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "fields must be an object");
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (!Object.hasOwn(PROJECT_FIELDS, k)) continue;
    if (!PROJECT_FIELDS[k](v)) throw new HttpError(400, `invalid value for ${k}`);
    out[k] = v;
  }
  return out;
}
function getProject(s, id, { includeDeleted = false } = {}) {
  const p = s.projects && Object.hasOwn(s.projects, id) ? s.projects[id] : null;
  if (!p || (p.deletedAt && !includeDeleted)) throw new HttpError(404, "project not found");
  return p;
}
function createProject(s, fields, now) {
  const clean = cleanProjectFields(fields);
  if (!clean.name) throw new HttpError(400, "name is required");
  s.projects = s.projects || {};
  const base = Engine.migrateProject({ id: newId(), name: clean.name, status: "active" }, {});
  const p = Object.assign(base, { color: null, cancelled: false, focused: false, favorite: false, start: null, due: null, identifier: "", nextNum: 1, createdAt: now.getTime(), updatedAt: now.getTime(), deletedAt: null }, clean);
  s.projects[p.id] = p;
  return p;
}
function patchProject(s, id, patch, now) {
  const p = getProject(s, id);
  const clean = cleanProjectFields(patch);
  if (p.inbox === true && clean.status === "archived") throw new HttpError(409, "the Inbox project can't be archived: switch the Inbox back to a status in the app");
  Object.assign(p, clean, { updatedAt: now.getTime() });
  if (clean.status === "archived" && !p.archivedAt) p.archivedAt = now.getTime();
  return p;
}
function deleteProject(s, id, now) {
  const p = getProject(s, id);
  if (p.inbox === true) throw new HttpError(409, "the Inbox project can't be deleted: switch the Inbox back to a status in the app");
  Object.assign(p, { deletedAt: now.getTime(), updatedAt: now.getTime() });
  return p;
}

module.exports = {
  Engine, Recur, QuickAdd, STATUSES, HttpError, newId, blankTask, isDone, liveTasks,
  cleanTaskFields, PROJECT_FIELDS, listTasks, listProjects, textMatch, getTask, getProject, fieldsFromQuickAdd, captureFields, quickAddOptions, createTask,
  completeTask, patchTask, archiveTask, deleteTask, createProject, patchProject, deleteProject,
  taskVersion, checkVersion, reopenTask, restoreTask, listPeople, hasLiveSuccessor, REOPEN_STATUSES, addComment, removeComment,
  purgeTask, listContexts, defineContext, removeContext, TASK_FIELDS,
};
