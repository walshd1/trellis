"use strict";
/**
 * The record routes of /v1 (clean code audit SRV-02 step 4, moved unchanged out of v1 in src/app.js): tasks, Taskwarrior
 * contexts and import, projects and their areas and sections, people, search and document pages. They run after v1's checks (capture-only, the role
 * gate, the API token scope, the inbound gate), so a request reaches them already authorised. A project-limited API
 * token (lim) sees and changes only its projects' tasks; reads carry ETags and writes take If-Match (412 when stale).
 * handlers maps each gate entry the file serves to its handler; v1 reaches them through the handler registry
 * (src/route-handlers.js; clean code audit SRV-01).
 *
 * Loaded by: src/app.js (the handler registry). Tests: server/test/rest.test.js, rest-*.test.js, tw-*.test.js, api-tokens*.test.js and the
 * HTTP suite.
 */
const T = require("../trellis");
const Pages = require("../pages");
const { importTaskwarrior } = require("../tw-import");
const { handleAreasSections } = require("../areas-sections");
const { etagOf } = require("../store");
const { readJson, send, pageWindow, truthy, HttpError } = require("../http-util");
const { byMethod } = require("../route-handlers");

const decodeSeg = x => { try { return decodeURIComponent(x); } catch { throw new HttpError(400, "invalid percent-encoding in the path"); } };
/** If-None-Match (round 10, N7): null when absent, ["*"], or the listed tags without W/; a malformed header is a 400. */
function parseIfNoneMatch(h) {
  if (h === undefined || h === null || h === "") return null;
  const v = String(h).trim();
  if (v === "*") return ["*"];
  const parts = v.split(",").map(x => x.trim());
  if (!parts.length || parts.some(x => !/^(?:W\/)?"[\x21\x23-\x7e]*"$/.test(x))) throw new HttpError(400, "malformed If-None-Match header");
  return parts.map(x => x.replace(/^W\//, ""));
}
/** A record's strong ETag: the hash of its JSON. */
const recordTag = r => etagOf(JSON.stringify(r));
/** Whether an If-Match header (absent and "*" match anything; a weak tag counts as its strong form) names another version of cur. */
const staleIfMatch = (ifMatch, cur) => !!ifMatch && ifMatch !== "*" && ifMatch.replace(/^W\//, "") !== recordTag(cur);

/* A project-limited API token (lim: its project ids, or null for any other caller) is told that what lies outside its
   projects does not exist. */
/** Task t, or 404 when the token does not reach it. */
const ownTask = (lim, t) => { if (lim && !(t && lim.has(t.projectId))) throw new HttpError(404, "task not found"); return t; };
/** Refuse (404) a project the token does not reach. */
const ownProject = (lim, id) => { if (lim && !lim.has(id)) throw new HttpError(404, "project not found"); };
/** The task with this id, in Trash or not, or null. */
const storedTask = (s, id) => (s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null);
/** What a change that found nothing to do hands to service.mutate: its value, and no write. */
const writeUnlessAlready = out => (out.already ? { __noWrite: true, value: out } : out);

/** deps: {config, service} → {handlers: {gate entry id: fn(req, res, {url, seg, M, ns, q, auth, lim, params})}}. */
function createRecords({ config, service }) {
  const read = async ns => (await service.getPlain(ns)).snapshot;
  const bodyOf = req => readJson(req, config.maxJsonBody);

  // ---- tasks ----
  /** GET /v1/tasks, with a strong ETag for this exact answer and every task's version (round 10, N7). */
  async function listTasks(req, res, { url, ns, q, lim }) {
    const { limit, offset } = pageWindow(q);
    if (q.status && !T.STATUSES.includes(q.status)) throw new HttpError(400, "unknown status");
    const snapshot = await read(ns);
    let list = T.listTasks(snapshot, { query: q.query || "", status: q.status || null, all: truthy(q.all), deleted: truthy(q.deleted), projectId: q.projectId === undefined ? undefined : q.projectId || null, workspace: q.workspace });
    if (lim) list = list.filter(t => lim.has(t.projectId));
    if (q.isFocusedToday !== undefined) list = list.filter(t => !!t.focused === truthy(q.isFocusedToday));
    // round 10 (N7): per-task versions (the single read's ETag) and a strong ETag for this exact answer; If-None-Match → 304
    const tasks = list.slice(offset, offset + limit);
    const body = { tasks, total: list.length, limit, offset, versions: Object.fromEntries(tasks.map(t => [t.id, T.taskVersion(t)])) };
    const tag = etagOf(url.search + "\n" + JSON.stringify(body)); // per query: a tag from one filter never validates another
    const inm = parseIfNoneMatch(req.headers["if-none-match"]);
    const cache = { ETag: tag, "Cache-Control": "private, no-cache" };
    if (inm && (inm.includes("*") || inm.includes(tag))) return send(res, 304, null, cache);
    return send(res, 200, body, cache);
  }
  /** A new task's extra fields as sent (props), or {}. */
  function propsOf(body) {
    const props = body.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
    // Mindwtr's Jira recipe (power-users/jira-capture.md) sends the issue link as props.description: read it as the notes
    if (typeof props.description === "string" && props.notes === undefined) return Object.assign({}, props, { notes: props.description.slice(0, 20000) });
    return props;
  }
  /** A project-limited token adds tasks to its own projects only: without one, to its first. extra: the fields to create with. */
  function keepInProjects(extra, fields, auth, lim) {
    const pid = extra.projectId !== undefined ? extra.projectId : fields.projectId;
    if (!pid) extra.projectId = auth.projects[0]; else if (!lim.has(pid)) throw new HttpError(403, "this API token can't add tasks to that project");
  }
  /** POST /v1/tasks: {title} or quick-add {input}, with props. */
  async function createTask(req, res, { ns, auth, lim }) {
    const body = await bodyOf(req);
    const props = propsOf(body);
    if (typeof body.input !== "string" && (typeof body.title !== "string" || !body.title.trim())) throw new HttpError(400, "send `title` or quick-add `input`");
    if (typeof body.input === "string" && body.input.length > 2000) throw new HttpError(400, "input is too long");
    const r = await service.mutate(ns, (s, n) => {
      const { fields, explicitStatus, parsed } = typeof body.input === "string" ? T.fieldsFromQuickAdd(s, body.input, n, { allowProjectCreation: !lim }) : { fields: { title: body.title.trim() } };
      const extra = T.cleanTaskFields(props, { allowTitle: false });
      if (lim) keepInProjects(extra, fields, auth, lim);
      const task = T.createTask(s, Object.assign(fields, extra), n, { explicitStatus: "status" in extra || !!explicitStatus });
      return { task, parsed };
    });
    const warnings = r.parsed && r.parsed.warnings && r.parsed.warnings.length ? { "X-Trellis-Parse-Warnings": encodeURIComponent(r.parsed.warnings.join("; ")).slice(0, 1000) } : {};
    return send(res, 201, r.task, Object.assign({ ETag: recordTag(r.task) }, warnings));
  }
  /** GET /v1/tasks/:id. */
  async function showTask(req, res, { seg, ns, q, lim }) {
    const snapshot = await read(ns);
    const t = ownTask(lim, T.getTask(snapshot, seg[1], { includeDeleted: truthy(q.deleted) }));
    return send(res, 200, t, { ETag: recordTag(t) });
  }
  /** PATCH /v1/tasks/:id. */
  async function patchTask(req, res, { seg, ns, lim }) {
    const body = await bodyOf(req), ifMatch = req.headers["if-match"];
    const r = await service.mutate(ns, (s, n) => {
      const cur = ownTask(lim, T.getTask(s, seg[1]));
      if (lim && body && body.projectId !== undefined && !lim.has(body.projectId)) throw new HttpError(403, "this API token can't move tasks to that project");
      if (staleIfMatch(ifMatch, cur)) throw new HttpError(412, "task changed since it was read (If-Match mismatch)");
      return T.patchTask(s, seg[1], body, n);
    });
    return send(res, 200, r.task, Object.assign({ ETag: recordTag(r.task) }, r.next ? { "X-Trellis-Next-Task-Id": r.next.id } : {}));
  }
  /** DELETE /v1/tasks/:id: to Trash; with ?purge=1 (Taskwarrior purge) a task already in Trash goes for good. */
  async function deleteTask(req, res, { seg, ns, q, lim }) {
    const id = seg[1];
    if (truthy(q.purge)) {
      const r = await service.mutate(ns, (s, n) => { if (lim) ownTask(lim, storedTask(s, id)); return T.purgeTask(s, id, n); });
      return send(res, 200, Object.assign({ ok: true }, r));
    }
    const t = await service.mutate(ns, (s, n) => { if (lim) ownTask(lim, T.getTask(s, id)); return T.deleteTask(s, id, n); });
    return send(res, 200, { ok: true, task: t });
  }
  /** Change the task a path names with fn(snapshot, now, id), once the token may reach it and If-Match names its current
   *  version (round 10, N7: a stale version is refused with 412 before anything changes). */
  const changeTask = (req, { seg, ns, lim }, fn) => service.mutate(ns, (s, n) => { T.checkVersion(ownTask(lim, T.getTask(s, seg[1])), req.headers["if-match"]); return fn(s, n, seg[1]); });
  /** POST /v1/tasks/:id/complete. */
  async function completeTask(req, res, c) {
    const r = await changeTask(req, c, (s, n, id) => T.completeTask(s, id, n));
    return send(res, 200, r, { ETag: T.taskVersion(r.task) });
  }
  /** POST /v1/tasks/:id/archive. */
  async function archiveTask(req, res, c) {
    const t = await changeTask(req, c, (s, n, id) => T.archiveTask(s, id, n));
    return send(res, 200, t, { ETag: T.taskVersion(t) });
  }
  /** POST /v1/tasks/:id/comments (Taskwarrior annotations: the command-line client's annotate and its undo). */
  async function addComment(req, res, c) {
    const body = await bodyOf(req);
    const r = await changeTask(req, c, (s, n, id) => writeUnlessAlready(T.addComment(s, id, body && body.text, n, body && body.restore != null ? body.restore : null)));
    return send(res, r.already ? 200 : 201, r, { ETag: T.taskVersion(r.task) });
  }
  /** DELETE /v1/tasks/:id/comments/:cid. */
  async function removeComment(req, res, c) {
    const t = await changeTask(req, c, (s, n, id) => T.removeComment(s, id, c.seg[3], n));
    return send(res, 200, t, { ETag: T.taskVersion(t) });
  }
  /** Bring back a task with fn(snapshot, now, id) (round 10, N7); project-limited tokens: own projects only. */
  async function bringBack(req, res, { seg, ns, lim }, fn) {
    const r = await service.mutate(ns, (s, n) => {
      const cur = storedTask(s, seg[1]);
      if (!cur) throw new HttpError(404, "task not found");
      if (lim && !lim.has(cur.projectId)) throw new HttpError(403, "this API token can't change tasks outside its projects");
      T.checkVersion(cur, req.headers["if-match"]);
      return writeUnlessAlready(fn(s, n, seg[1]));
    });
    return send(res, 200, r.task, Object.assign({ ETag: T.taskVersion(r.task) }, r.already ? { "X-Trellis-Unchanged": "1" } : {}));
  }
  /** POST /v1/tasks/:id/reopen: a done, archived or cancelled task. */
  async function reopenTask(req, res, c) {
    const body = await bodyOf(req); // empty body: {}
    if (typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "send a JSON object");
    return bringBack(req, res, c, (s, n, id) => T.reopenTask(s, id, body && body.status, n));
  }
  /** POST /v1/tasks/:id/restore: a task from Trash. */
  const restoreTask = (req, res, c) => bringBack(req, res, c, (s, n, id) => T.restoreTask(s, id, n));
  const ACTS = { complete: completeTask, archive: archiveTask, restore: restoreTask };
  /** POST /v1/tasks/:id/:act (the gate takes the names in ACTS only). */
  function actOnTask(req, res, c) {
    if (!Object.hasOwn(ACTS, c.seg[2])) throw new HttpError(404, "not found");
    return ACTS[c.seg[2]](req, res, c);
  }

  /** POST /v1/import: Taskwarrior JSON through the app's import plan (src/tw-import.js). */
  async function importTasks(req, res, { ns, lim }) {
    if (lim) throw new HttpError(403, "this API token is limited to some projects and can't import");
    const body = await readJson(req, config.maxBody);
    if (!body || body.format !== "taskwarrior" || typeof body.text !== "string") throw new HttpError(400, "send {format: \"taskwarrior\", text: \"<task export JSON>\"}");
    const r = await service.mutate(ns, (s, n) => importTaskwarrior(s, body.text, n));
    return send(res, 200, r);
  }

  // ---- projects ----
  /** GET /v1/projects. */
  async function listProjects(req, res, { ns, q, lim }) {
    const { limit, offset } = pageWindow(q);
    let list = T.listProjects(await read(ns), { deleted: truthy(q.deleted), query: q.query || "", workspace: q.workspace });
    if (lim) list = list.filter(p => lim.has(p.id));
    return send(res, 200, { projects: list.slice(offset, offset + limit), total: list.length, limit, offset });
  }
  /** POST /v1/projects. */
  async function createProject(req, res, { ns, lim }) {
    if (lim) throw new HttpError(403, "this API token is limited to some projects and can't create projects");
    const body = await bodyOf(req);
    const p = await service.mutate(ns, (s, n) => T.createProject(s, body, n));
    return send(res, 201, p, { ETag: recordTag(p) });
  }
  /** GET /v1/projects/:id. */
  async function showProject(req, res, { seg, ns, q, lim }) {
    ownProject(lim, seg[1]);
    const pr = T.getProject(await read(ns), seg[1], { includeDeleted: truthy(q.deleted) });
    return send(res, 200, pr, { ETag: recordTag(pr) });
  }
  /** PATCH /v1/projects/:id. */
  async function patchProject(req, res, { seg, ns, lim }) {
    ownProject(lim, seg[1]);
    const body = await bodyOf(req), ifMatch = req.headers["if-match"];
    const pr = await service.mutate(ns, (s, n) => {
      const cur = T.getProject(s, seg[1]);
      if (staleIfMatch(ifMatch, cur)) throw new HttpError(412, "project changed since it was read (If-Match mismatch)");
      return T.patchProject(s, seg[1], body, n);
    });
    return send(res, 200, pr, { ETag: recordTag(pr) });
  }
  /** DELETE /v1/projects/:id. */
  async function deleteProject(req, res, { seg, ns, lim }) {
    ownProject(lim, seg[1]);
    const pr = await service.mutate(ns, (s, n) => T.deleteProject(s, seg[1], n));
    return send(res, 200, { ok: true, project: pr });
  }

  // ---- document pages (wave 9; read-only REST view of snapshot.pages, src/pages.js) ----
  /** GET /v1/pages. */
  async function listPages(req, res, { ns, q }) {
    const snapshot = await read(ns);
    const { limit, offset } = pageWindow(q);
    const list = Pages.listPages(snapshot, { workspace: q.workspace, query: q.query || "", deleted: truthy(q.deleted), body: truthy(q.body) });
    return send(res, 200, { pages: list.slice(offset, offset + limit), total: list.length, limit, offset });
  }
  /** GET /v1/pages/:id. */
  async function showPage(req, res, { seg, ns, q }) {
    const pg = Pages.getPage(await read(ns), decodeSeg(seg[1]), { includeDeleted: truthy(q.deleted) });
    return send(res, 200, pg, { ETag: recordTag(pg) });
  }

  /* Routes served through the handler registry (src/route-handlers.js; clean code audit SRV-01), keyed by the id of the
     inbound gate's entry: v1 calls them after every check, with c = {url, seg, M, ns, q, auth, lim, params}. */
  // ---- Taskwarrior contexts (settings.twContexts; the command-line client's `context`, the app's contexts) ----
  async function contexts(req, res, { seg, M, ns }) {
    if (seg.length === 1 && (M === "GET" || M === "HEAD")) {
      const { snapshot } = await service.getPlain(ns);
      return send(res, 200, { contexts: T.listContexts(snapshot) });
    }
    if (seg.length === 1 && M === "POST") { const body = await readJson(req, config.maxJsonBody); const c = await service.mutate(ns, (s, n) => T.defineContext(s, body, n)); return send(res, 201, c); }
    if (seg.length === 2 && M === "DELETE") { const c = await service.mutate(ns, (s, n) => T.removeContext(s, decodeSeg(seg[1]), n)); return send(res, 200, { ok: true, context: c }); }
    throw new HttpError(405, "method not allowed");
  }
  // ---- people (round 10, N7): settings.people, read-only; not open to project-limited tokens (LIMITED_OK) ----
  async function listPeople(req, res, { M, ns, q }) {
    if (M !== "GET" && M !== "HEAD") throw new HttpError(405, "people are read-only over REST");
    const { snapshot } = await service.getPlain(ns);
    const people = T.listPeople(snapshot, { deleted: truthy(q.deleted) });
    return send(res, 200, { people, total: people.length });
  }
  // ---- search: the gate's GET entry also takes HEAD; that was never a search (v1's 404), and stays so ----
  async function search(req, res, { M, ns, q, lim }) {
    if (M !== "GET") throw new HttpError(404, "not found");
    const clamp = (v, d) => Math.min(1000, Math.max(1, parseInt(v, 10) || d));
    const base = clamp(q.limit, 50), off = Math.max(0, parseInt(q.offset, 10) || 0);
    if (lim) { // project-limited token: search only inside its projects
      const { snapshot } = await service.getPlain(ns); const query = q.query || q.q || "";
      const tasks = T.listTasks(snapshot, { query, all: true }).filter(t => lim.has(t.projectId)); const projects = T.listProjects(snapshot, { query }).filter(p => lim.has(p.id));
      const tl = clamp(q.taskLimit, base), to = Math.max(0, parseInt(q.taskOffset, 10) || off), pl = clamp(q.projectLimit, base), po = Math.max(0, parseInt(q.projectOffset, 10) || off);
      return send(res, 200, { query, tasks: tasks.slice(to, to + tl), projects: projects.slice(po, po + pl), taskTotal: tasks.length, projectTotal: projects.length, taskLimit: tl, taskOffset: to, projectLimit: pl, projectOffset: po });
    }
    return send(res, 200, await service.search(ns, {
      query: q.query || q.q || "", taskLimit: clamp(q.taskLimit, base), taskOffset: Math.max(0, parseInt(q.taskOffset, 10) || off),
      projectLimit: clamp(q.projectLimit, base), projectOffset: Math.max(0, parseInt(q.projectOffset, 10) || off),
    }));
  }
  /** Areas and sections of projects (src/areas-sections.js); a request it does not serve gets v1's 404. */
  async function areasSections(req, res, { seg, M, ns, q }) {
    if (await handleAreasSections({ M, seg, q, ns, req, res, service, readJson, send, config, truthy })) return;
    throw new HttpError(404, "not found");
  }
  const handlers = {
    "GET POST /v1/areas": areasSections, "GET PATCH DELETE /v1/areas/:id": areasSections,
    "GET POST /v1/sections": areasSections, "GET PATCH DELETE /v1/sections/:id": areasSections,
    "GET /v1/tasks": byMethod({ GET: listTasks }, 404, "not found"), "POST /v1/tasks": createTask,
    "GET /v1/tasks/:id": showTask, "PATCH /v1/tasks/:id": patchTask, "DELETE /v1/tasks/:id": deleteTask,
    "POST /v1/tasks/:id/:act": actOnTask, "POST /v1/tasks/:id/reopen": reopenTask,
    "POST /v1/tasks/:id/comments": addComment, "DELETE /v1/tasks/:id/comments/:cid": removeComment,
    "POST /v1/import": importTasks,
    "GET /v1/projects": byMethod({ GET: listProjects }, 404, "not found"), "POST /v1/projects": createProject,
    "GET /v1/projects/:id": showProject, "PATCH /v1/projects/:id": patchProject, "DELETE /v1/projects/:id": deleteProject,
    "GET /v1/pages": listPages, "GET /v1/pages/:id": showPage,
    "GET POST /v1/contexts": contexts,
    "DELETE /v1/contexts/:name": contexts,
    "GET /v1/people": listPeople,
    "GET /v1/search": search,
  };
  return { handlers };
}

module.exports = { createRecords, parseIfNoneMatch, recordTag, staleIfMatch };
