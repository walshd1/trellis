"use strict";
/**
 * The record routes of /v1 (clean code audit SRV-02 step 4, moved unchanged out of v1 in src/app.js): tasks, Taskwarrior
 * contexts and import, projects and their areas and sections, people, search and document pages. They run after v1's checks (capture-only, the role
 * gate, the API token scope, the inbound gate), so a request reaches them already authorised. A project-limited API
 * token (lim) sees and changes only its projects' tasks; reads carry ETags and writes take If-Match (412 when stale).
 * handlers maps each gate entry the file serves to its handler; v1 reaches them through the handler registry
 * (src/route-handlers.js; clean code audit SRV-01).
 *
 * Loaded by: src/app.js (the handler registry). Tests: server/test/rest.test.js, rest-*.test.js, tw-*.test.js, api-tokens*.test.js, the
 * HTTP suite; test/inbound-routes.test.js reads the segments this file compares.
 */
const T = require("../trellis");
const Pages = require("../pages");
const { importTaskwarrior } = require("../tw-import");
const { handleAreasSections } = require("../areas-sections");
const { etagOf } = require("../store");
const { readJson, send, pageWindow, truthy, HttpError } = require("../http-util");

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

/** deps: {config, service} → {handlers: {gate entry id: fn(req, res, {url, seg, M, ns, q, auth, lim, params})}}. */
function createRecords({ config, service }) {
  /** Tasks, Taskwarrior import, projects and document pages: one handler for each of their gate entries (below). */
  async function records(req, res, { url, seg, M, ns, q, auth, lim }) {
    const limTask = t => { if (lim && !(t && lim.has(t.projectId))) throw new HttpError(404, "task not found"); return t; };
    const limProject = id => { if (lim && !lim.has(id)) throw new HttpError(404, "project not found"); };

    // ---- tasks ----
    if (seg[0] === "tasks") {
      const { limit, offset } = pageWindow(q);
      if (seg.length === 1 && M === "GET") {
        if (q.status && !T.STATUSES.includes(q.status)) throw new HttpError(400, "unknown status");
        const { snapshot } = await service.getPlain(ns);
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
      if (seg.length === 1 && M === "POST") {
        const body = await readJson(req, config.maxJsonBody);
        let props = body.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
        // Mindwtr's Jira recipe (power-users/jira-capture.md) sends the issue link as props.description: read it as the notes
        if (typeof props.description === "string" && props.notes === undefined) props = Object.assign({}, props, { notes: props.description.slice(0, 20000) });
        if (typeof body.input !== "string" && (typeof body.title !== "string" || !body.title.trim())) throw new HttpError(400, "send `title` or quick-add `input`");
        if (typeof body.input === "string" && body.input.length > 2000) throw new HttpError(400, "input is too long");
        const r = await service.mutate(ns, (s, n) => {
          let fields, explicitStatus, parsed;
          if (typeof body.input === "string") ({ fields, explicitStatus, parsed } = T.fieldsFromQuickAdd(s, body.input, n, { allowProjectCreation: !lim }));
          else fields = { title: body.title.trim() };
          const extra = T.cleanTaskFields(props, { allowTitle: false });
          if ("status" in extra) explicitStatus = true;
          if (lim) { const pid = extra.projectId !== undefined ? extra.projectId : fields.projectId; if (!pid) extra.projectId = auth.projects[0]; else if (!lim.has(pid)) throw new HttpError(403, "this API token can't add tasks to that project"); }
          const task = T.createTask(s, Object.assign(fields, extra), n, { explicitStatus: !!explicitStatus });
          return { task, parsed };
        });
        const warnings = r.parsed && r.parsed.warnings && r.parsed.warnings.length ? { "X-Trellis-Parse-Warnings": encodeURIComponent(r.parsed.warnings.join("; ")).slice(0, 1000) } : {};
        return send(res, 201, r.task, Object.assign({ ETag: recordTag(r.task) }, warnings));
      }
      const id = seg[1];
      if (seg.length === 2 && (M === "GET" || M === "HEAD")) {
        const { snapshot } = await service.getPlain(ns);
        const t = limTask(T.getTask(snapshot, id, { includeDeleted: truthy(q.deleted) }));
        return send(res, 200, t, { ETag: recordTag(t) });
      }
      if (seg.length === 2 && M === "PATCH") {
        const body = await readJson(req, config.maxJsonBody);
        const ifMatch = req.headers["if-match"];
        const r = await service.mutate(ns, (s, n) => {
          const cur = limTask(T.getTask(s, id));
          if (lim && body && body.projectId !== undefined && !lim.has(body.projectId)) throw new HttpError(403, "this API token can't move tasks to that project");
          if (staleIfMatch(ifMatch, cur)) throw new HttpError(412, "task changed since it was read (If-Match mismatch)");
          return T.patchTask(s, id, body, n);
        });
        return send(res, 200, r.task, Object.assign({ ETag: recordTag(r.task) }, r.next ? { "X-Trellis-Next-Task-Id": r.next.id } : {}));
      }
      if (seg.length === 2 && M === "DELETE" && truthy(q.purge)) { // Taskwarrior purge: a task already in Trash, for good
        const r = await service.mutate(ns, (s, n) => { if (lim) limTask(s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null); return T.purgeTask(s, id, n); });
        return send(res, 200, Object.assign({ ok: true }, r));
      }
      if (seg.length === 2 && M === "DELETE") {
        const t = await service.mutate(ns, (s, n) => { if (lim) limTask(T.getTask(s, id)); return T.deleteTask(s, id, n); });
        return send(res, 200, { ok: true, task: t });
      }
      // complete / archive take If-Match (round 10, N7): a stale version is refused with 412 before anything changes
      if (seg.length === 3 && M === "POST" && seg[2] === "complete") {
        const ifMatch = req.headers["if-match"];
        const r = await service.mutate(ns, (s, n) => { T.checkVersion(limTask(T.getTask(s, id)), ifMatch); return T.completeTask(s, id, n); });
        return send(res, 200, r, { ETag: T.taskVersion(r.task) });
      }
      if (seg.length === 3 && M === "POST" && seg[2] === "archive") {
        const ifMatch = req.headers["if-match"];
        const t = await service.mutate(ns, (s, n) => { T.checkVersion(limTask(T.getTask(s, id)), ifMatch); return T.archiveTask(s, id, n); });
        return send(res, 200, t, { ETag: T.taskVersion(t) });
      }
      // comments (Taskwarrior annotations: the command-line client's annotate and its undo); If-Match like complete
      if (seg.length === 3 && M === "POST" && seg[2] === "comments") {
        const body = await readJson(req, config.maxJsonBody);
        const ifMatch = req.headers["if-match"];
        const r = await service.mutate(ns, (s, n) => { T.checkVersion(limTask(T.getTask(s, id)), ifMatch); const out = T.addComment(s, id, body && body.text, n, body && body.restore != null ? body.restore : null); return out.already ? { __noWrite: true, value: out } : out; });
        return send(res, r.already ? 200 : 201, r, { ETag: T.taskVersion(r.task) });
      }
      if (seg.length === 4 && M === "DELETE" && seg[2] === "comments") {
        const ifMatch = req.headers["if-match"];
        const t = await service.mutate(ns, (s, n) => { T.checkVersion(limTask(T.getTask(s, id)), ifMatch); return T.removeComment(s, id, seg[3], n); });
        return send(res, 200, t, { ETag: T.taskVersion(t) });
      }
      // reopen a done / archived / cancelled task, restore one from Trash (round 10, N7); project-limited tokens: own projects only
      if (seg.length === 3 && M === "POST" && (seg[2] === "reopen" || seg[2] === "restore")) {
        const body = seg[2] === "reopen" ? await readJson(req, config.maxJsonBody) : null; // empty body: {}
        if (body !== null && (typeof body !== "object" || Array.isArray(body))) throw new HttpError(400, "send a JSON object");
        const ifMatch = req.headers["if-match"];
        const r = await service.mutate(ns, (s, n) => {
          const cur = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
          if (!cur) throw new HttpError(404, "task not found");
          if (lim && !lim.has(cur.projectId)) throw new HttpError(403, "this API token can't change tasks outside its projects");
          T.checkVersion(cur, ifMatch);
          const out = seg[2] === "reopen" ? T.reopenTask(s, id, body && body.status, n) : T.restoreTask(s, id, n);
          return out.already ? { __noWrite: true, value: out } : out;
        });
        return send(res, 200, r.task, Object.assign({ ETag: T.taskVersion(r.task) }, r.already ? { "X-Trellis-Unchanged": "1" } : {}));
      }
      throw new HttpError(404, "not found");
    }

    // ---- import (Taskwarrior JSON through the app's import plan; src/tw-import.js) ----
    if (seg[0] === "import" && seg.length === 1) {
      if (M !== "POST") throw new HttpError(405, "method not allowed");
      if (lim) throw new HttpError(403, "this API token is limited to some projects and can't import");
      const body = await readJson(req, config.maxBody);
      if (!body || body.format !== "taskwarrior" || typeof body.text !== "string") throw new HttpError(400, "send {format: \"taskwarrior\", text: \"<task export JSON>\"}");
      const r = await service.mutate(ns, (s, n) => importTaskwarrior(s, body.text, n));
      return send(res, 200, r);
    }
    if (seg[0] === "projects") {
      const { limit, offset } = pageWindow(q);
      if (seg.length === 1 && M === "GET") {
        const { snapshot } = await service.getPlain(ns);
        let list = T.listProjects(snapshot, { deleted: truthy(q.deleted), query: q.query || "", workspace: q.workspace });
        if (lim) list = list.filter(p => lim.has(p.id));
        return send(res, 200, { projects: list.slice(offset, offset + limit), total: list.length, limit, offset });
      }
      if (seg.length === 1 && M === "POST") {
        if (lim) throw new HttpError(403, "this API token is limited to some projects and can't create projects");
        const body = await readJson(req, config.maxJsonBody);
        const p = await service.mutate(ns, (s, n) => T.createProject(s, body, n));
        return send(res, 201, p, { ETag: recordTag(p) });
      }
      const id = seg[1];
      if (seg.length >= 2) limProject(id);
      if (seg.length === 2 && (M === "GET" || M === "HEAD")) {
        const { snapshot } = await service.getPlain(ns);
        const pr = T.getProject(snapshot, id, { includeDeleted: truthy(q.deleted) });
        return send(res, 200, pr, { ETag: recordTag(pr) });
      }
      if (seg.length === 2 && M === "PATCH") {
        const body = await readJson(req, config.maxJsonBody);
        const ifMatch = req.headers["if-match"];
        const pr = await service.mutate(ns, (s, n) => {
          const cur = T.getProject(s, id);
          if (staleIfMatch(ifMatch, cur)) throw new HttpError(412, "project changed since it was read (If-Match mismatch)");
          return T.patchProject(s, id, body, n);
        });
        return send(res, 200, pr, { ETag: recordTag(pr) });
      }
      if (seg.length === 2 && M === "DELETE") {
        const pr = await service.mutate(ns, (s, n) => T.deleteProject(s, id, n));
        return send(res, 200, { ok: true, project: pr });
      }
      throw new HttpError(404, "not found");
    }

    // ---- document pages (wave 9; read-only REST view of snapshot.pages, src/pages.js) ----
    if (seg[0] === "pages") {
      if (M !== "GET" && M !== "HEAD") throw new HttpError(405, "pages are read-only over REST; edit them in the app");
      const { snapshot } = await service.getPlain(ns);
      if (seg.length === 1) {
        const { limit, offset } = pageWindow(q);
        const list = Pages.listPages(snapshot, { workspace: q.workspace, query: q.query || "", deleted: truthy(q.deleted), body: truthy(q.body) });
        return send(res, 200, { pages: list.slice(offset, offset + limit), total: list.length, limit, offset });
      }
      if (seg.length === 2) { const pg = Pages.getPage(snapshot, decodeSeg(seg[1]), { includeDeleted: truthy(q.deleted) }); return send(res, 200, pg, { ETag: recordTag(pg) }); }
      throw new HttpError(404, "not found");
    }

    throw new HttpError(404, "not found"); // what v1 answered when no route took the request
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
    "GET /v1/tasks": records, "POST /v1/tasks": records, "GET /v1/tasks/:id": records, "PATCH /v1/tasks/:id": records,
    "DELETE /v1/tasks/:id": records, "POST /v1/tasks/:id/:act": records, "POST /v1/tasks/:id/reopen": records,
    "POST /v1/tasks/:id/comments": records, "DELETE /v1/tasks/:id/comments/:cid": records,
    "POST /v1/import": records,
    "GET /v1/projects": records, "POST /v1/projects": records, "GET /v1/projects/:id": records, "PATCH /v1/projects/:id": records,
    "DELETE /v1/projects/:id": records,
    "GET /v1/pages": records, "GET /v1/pages/:id": records,
    "GET POST /v1/contexts": contexts,
    "DELETE /v1/contexts/:name": contexts,
    "GET /v1/people": listPeople,
    "GET /v1/search": search,
  };
  return { handlers };
}

module.exports = { createRecords, parseIfNoneMatch, recordTag, staleIfMatch };
