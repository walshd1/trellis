"use strict";
/**
 * Minimal MCP server over Streamable HTTP (spec 2025-06-18), JSON responses only (no SSE).
 *
 * Two ways in (src/app.js; server/README.md "MCP connector"):
 *   POST /mcp with "Authorization: Bearer <secret>"  a named MCP secret of the library (tmcp_…, made with POST
 *                                                     /v1/mcp-keys): its own scopes (read, capture, write; read only
 *                                                     by default), an optional project limit and an optional expiry
 *   POST /mcp/<secret>                                 the older path form (POST /v1/mcp-url): the secret is in the
 *                                                     address, so it reaches proxy logs and browser history. Kept for
 *                                                     clients that cannot send a header; its secret keeps every scope.
 * Both resolve to a grant {name, id, scopes, projects, form} that this module enforces per tool on the server (tool
 * annotations are only hints to the client): tools/list shows the tools the grant may call, and tools/call refuses the
 * rest (403). Every tools/call writes one audit record (event mcp.call: the secret's name and id, the tool, a SHA-256
 * digest of the arguments, the result's size and the outcome; never the argument text or the result).
 *
 * JSON-RPC batches: protocol 2025-06-18 removed them, so a batch is refused (400) when the request names that revision
 * or a later one (MCP-Protocol-Version, or an initialize inside the batch); older revisions keep them (at most 50).
 *
 * Changes to one record (trellis_add_task, trellis_update_task, trellis_delete_task to Trash, trellis_add_project,
 * trellis_update_project) follow the REST API's rules for the same change (src/handlers/records.js): the same field
 * checks (src/trellis.js), the same project limit, expectedVersion as If-Match. No tool removes anything for good.
 *
 * Methods: initialize, notifications/*, ping, tools/list, tools/call. Every tool declares an outputSchema and returns
 * structuredContent; task records carry an origin (where the text came from: capture, email, webhook, form, imap,
 * gmail, a task source …) so a client can treat text from outside the library with care.
 */
const crypto = require("node:crypto");
const T = require("./trellis");
const { SERVER_TOOLS } = require("./mcp-tools");
const { safeJsonParse, stripProtoKeys } = require("./security"); // wave 11: prototype-safe input
/* Input caps (wave 11): JSON-RPC batch size and capture text length. */
const MAX_BATCH = 50, MAX_TEXT = 20000;

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const LATEST = SUPPORTED[0];
const NO_BATCH_FROM = "2025-06-18"; // the revision that removed JSON-RPC batching
const SCOPES = ["read", "capture", "write"];
const FULL = Object.freeze({ name: "full", id: null, scopes: SCOPES, projects: [], form: "internal" });
const SERVER_INFO = { name: "trellis-sync", title: "Trellis Sync", version: require("../package.json").version };


/* Output schemas (MCP 2025-06-18 tools/list outputSchema). They describe structuredContent and stay open
   (additionalProperties allowed, nothing required) so a tool error ({error, status}) conforms too. */
const obj = (properties, extra = {}) => Object.assign({ type: "object", properties }, extra);
const ERR = { error: { type: "string" }, status: { type: "integer" } };
const ORIGIN = { type: ["string", "null"], description: "Where the task's text came from (capture, email, webhook, form, imap, gmail, guest, api, source:<system>), or null when it was made in the app." };
const TASK_BRIEF = obj({ id: { type: "string" }, title: { type: "string" }, status: { type: "string" }, projectId: { type: ["string", "null"] }, due: { type: ["string", "null"] }, start: { type: ["string", "null"] }, tags: { type: "array", items: { type: "string" } }, contexts: { type: "array", items: { type: "string" } }, priority: { type: "number" }, completedAt: { type: ["number", "null"] }, origin: ORIGIN });
const TASK_OBJ = obj({ id: { type: "string" }, title: { type: "string" }, status: { type: "string" }, origin: ORIGIN });
const MUTATED = obj(Object.assign({ ok: { type: "boolean" }, version: { type: "string" }, task: TASK_OBJ, next: { type: ["object", "null"] }, already: { type: "boolean" } }, ERR));
const SECTIONS = { type: "array", items: obj({ id: { type: "string" }, name: { type: "string" } }) };
const PROJECT_OUT = obj(Object.assign({ ok: { type: "boolean" }, project: obj({ id: { type: "string" }, name: { type: "string" }, status: { type: ["string", "null"] }, sections: SECTIONS }) }, ERR));
const OUTPUT = {
  trellis_get_data: obj(Object.assign({ format: { type: "string" }, version: { type: "integer" }, tasks: { type: "object" }, projects: { type: "object" }, settings: { type: "object" }, tombstones: { type: "object" }, etag: { type: "string" } }, ERR)),
  trellis_put_data: obj(Object.assign({ ok: { type: "boolean" }, stats: { type: ["object", "null"] }, etag: { type: "string" } }, ERR)),
  trellis_capture: obj(Object.assign({ ok: { type: "boolean" }, task: TASK_OBJ }, ERR)),
  trellis_search: obj(Object.assign({ query: { type: "string" }, tasks: { type: "array", items: TASK_OBJ }, projects: { type: "array", items: { type: "object" } }, taskTotal: { type: "integer" }, projectTotal: { type: "integer" } }, ERR)),
  trellis_sync_sources: obj(Object.assign({ ok: { type: "boolean" }, sources: { type: "array", items: { type: "object" } } }, ERR)),
  trellis_notifications: obj(Object.assign({ ok: { type: "boolean" }, smtpConfigured: { type: "boolean" }, email: { type: ["object", "null"] } }, ERR)),
  trellis_complete_task: MUTATED, trellis_archive_task: MUTATED, trellis_reopen_task: MUTATED, trellis_restore_task: MUTATED,
  trellis_add_task: MUTATED, trellis_update_task: MUTATED, trellis_delete_task: MUTATED, trellis_add_project: PROJECT_OUT, trellis_update_project: PROJECT_OUT,
  trellis_list_people: obj(Object.assign({ people: { type: "array", items: { type: "object" } } }, ERR)),
  trellis_list_tasks: obj(Object.assign({ tasks: { type: "array", items: TASK_BRIEF }, total: { type: "integer" }, nextCursor: { type: ["string", "null"] } }, ERR)),
  trellis_get_task: obj(Object.assign({ task: TASK_OBJ, version: { type: "string" }, origin: ORIGIN }, ERR)),
  trellis_list_projects: obj(Object.assign({ projects: { type: "array", items: obj({ id: { type: "string" }, name: { type: "string" }, status: { type: ["string", "null"] }, openTasks: { type: "integer" }, sections: SECTIONS }) }, total: { type: "integer" }, nextCursor: { type: ["string", "null"] } }, ERR)),
};
/* The tools (src/mcp-tools.js, shared with the stdio helper), each with its output schema. */
const TOOLS = SERVER_TOOLS.map(t => Object.freeze(Object.assign({}, t, { outputSchema: OUTPUT[t.name] })));

/* Scopes per tool, enforced on the server. capture: trellis_capture only (write includes it); write: every other change.
   A project-limited secret reaches the tools that can be held to its projects (PROJECT_OK) and nothing else. */
const NEEDS = {
  trellis_get_data: ["read"], trellis_search: ["read"], trellis_list_people: ["read"], trellis_list_tasks: ["read"], trellis_get_task: ["read"], trellis_list_projects: ["read"],
  trellis_capture: ["capture"], trellis_put_data: ["read", "write"], trellis_sync_sources: ["write"], trellis_notifications: ["write"],
  trellis_complete_task: ["write"], trellis_archive_task: ["write"], trellis_reopen_task: ["write"], trellis_restore_task: ["write"],
  trellis_add_task: ["write"], trellis_update_task: ["write"], trellis_delete_task: ["write"], trellis_add_project: ["write"], trellis_update_project: ["write"],
};
const PROJECT_OK = new Set(["trellis_search", "trellis_list_tasks", "trellis_get_task", "trellis_list_projects", "trellis_capture", "trellis_complete_task", "trellis_archive_task", "trellis_reopen_task", "trellis_restore_task",
  "trellis_add_task", "trellis_update_task", "trellis_delete_task"]); // held to the secret's projects the way the REST API holds a project-limited token (handlers/records.js)
/** Whether grant may call tool name (an unknown tool: false). */
function allowed(grant, name) {
  const need = Object.hasOwn(NEEDS, name) ? NEEDS[name] : null; if (!need) return false;
  const has = s => grant.scopes.includes(s) || (s === "capture" && grant.scopes.includes("write"));
  if (!need.every(has)) return false;
  return !(grant.projects && grant.projects.length) || PROJECT_OK.has(name);
}

/** Where a task's text came from (null: made in an app). */
function originOf(t) {
  if (!t || typeof t !== "object") return null;
  if (t.ext && typeof t.ext === "object" && typeof t.ext.system === "string") return "source:" + t.ext.system.slice(0, 40);
  if (t.formSource) return "form";
  const first = Array.isArray(t.activity) ? t.activity.find(a => a && a.field === "created") : null;
  return first && typeof first.by === "string" && first.by !== "app" ? first.by.slice(0, 40) : null;
}
const withOrigin = t => Object.assign({}, t, { origin: originOf(t) });
const brief = t => ({ id: t.id, title: t.title || "", status: t.status, projectId: t.projectId || null, due: t.due || null, start: t.start || null, tags: t.tags || [], contexts: t.contexts || [], priority: t.priority || 0, completedAt: t.completedAt || null, origin: originOf(t) });

/* Cursors: an offset bound to the filters it was made for (a state handle, never a credential). */
const filterKey = f => crypto.createHash("sha256").update(JSON.stringify(f)).digest("base64url").slice(0, 16);
const makeCursor = (offset, f) => Buffer.from(JSON.stringify({ o: offset, f: filterKey(f) })).toString("base64url");
function readCursor(c, f) {
  if (c === undefined || c === null || c === "") return 0;
  let j; try { j = safeJsonParse(Buffer.from(String(c), "base64url").toString("utf8")); } catch { j = null; }
  if (!j || !Number.isSafeInteger(j.o) || j.o < 0 || j.f !== filterKey(f)) { const e = new Error("the cursor does not belong to these filters; start again without it"); e.status = 400; throw e; }
  return j.o;
}
const pageLimit = v => (Number.isInteger(v) ? Math.min(200, Math.max(1, v)) : 50);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/* Structured changes (trellis_add_task, trellis_update_task, trellis_add_project, trellis_update_project). */
const ADD_TASK_FIELDS = ["notes", "projectId", "sectionId", "status", "due", "start", "tags", "contexts", "priority"];
const ADD_PROJECT_FIELDS = ["name", "notes", "areaId", "parentId", "start", "due"];
const MAX_STEPS = 200, MAX_SECTIONS = 50, MAX_PROJECT_SECTIONS = 200;
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const bad = msg => new T.HttpError(400, msg);
/** A list of at most max non-empty texts of at most len characters (trimmed), or null when v is absent; anything else is a 400. */
function texts(v, what, max, len) {
  if (v === undefined) return null;
  if (!Array.isArray(v) || v.length > max || !v.every(x => typeof x === "string" && x.trim() && x.length <= len)) throw bad(`${what} is a list of at most ${max} texts of at most ${len} characters`);
  return v.map(x => x.trim());
}
const sectionsOf = p => (Array.isArray(p.sections) ? p.sections : []).filter(x => x && typeof x.id === "string").map(x => ({ id: x.id, name: typeof x.name === "string" ? x.name : "" }));
const projectOut = p => ({ id: p.id, name: p.name || "", status: p.status || null, areaId: p.areaId || null, parentId: p.parentId || null, start: p.start || null, due: p.due || null, sections: sectionsOf(p) });
/** Add sections named names to project p (records {id, title, name}, as the app makes them); at most MAX_PROJECT_SECTIONS in all. */
function addSections(p, names) {
  if (!names || !names.length) return;
  const cur = Array.isArray(p.sections) ? p.sections : [];
  if (cur.length + names.length > MAX_PROJECT_SECTIONS) throw bad(`a project holds at most ${MAX_PROJECT_SECTIONS} sections`);
  p.sections = cur.concat(names.map(name => ({ id: T.newId(), title: name, name })));
}
/** Refuse a sectionId that is not a section of the task's project (a task in no project has no section). */
function checkSection(s, projectId, sectionId) {
  if (sectionId === undefined || sectionId === null) return;
  const p = projectId && s.projects && Object.hasOwn(s.projects, projectId) ? s.projects[projectId] : null;
  if (!p || !sectionsOf(p).some(x => x.id === sectionId)) throw bad("sectionId is not a section of the task's project");
}

const rpcError = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: Object.assign({ code, message }, data ? { data } : {}) });
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const toolResult = (obj, isError = false) => ({ content: [{ type: "text", text: JSON.stringify(obj) }], structuredContent: obj, isError });

/** A refusal a tool answers itself ({error, status}); without a status only the message. */
const refuse = (error, status) => toolResult(status === undefined ? { error } : { error, status }, true);
const NO_ID = "send `id`";
const idOf = args => (typeof args.id === "string" ? args.id : "");
const versionOf = args => (typeof args.expectedVersion === "string" ? args.expectedVersion : null);
const queryOf = args => (typeof args.query === "string" ? args.query.slice(0, 1000) : "");
/** A project-limited grant's set of project ids, or null. */
const limitOf = grant => (grant && grant.projects && grant.projects.length ? new Set(grant.projects) : null);
/** One page of a list and the cursor of the next one, bound to the filters f. */
function pageOf(list, offset, limit, f) {
  return { page: list.slice(offset, offset + limit), total: list.length, nextCursor: offset + limit < list.length ? makeCursor(offset + limit, f) : null };
}
/** The live task id; 404 when there is none or it is outside the secret's projects. */
function taskWithin(s, id, lim) {
  const t = T.getTask(s, id);
  if (lim && !lim.has(t.projectId)) throw new T.HttpError(404, "task not found");
  return t;
}

/* The state change of each tool that has one: (snapshot, task id, arguments, now) → what service.mutate gets back. A task
   that is already in that state is not written again. */
const unlessAlready = out => (out.already ? { __noWrite: true, value: out } : out);
const STATE_CHANGES = {
  trellis_complete_task: (s, id, args, n) => T.completeTask(s, id, n),
  trellis_archive_task: (s, id, args, n) => ({ task: T.archiveTask(s, id, n) }),
  trellis_reopen_task: (s, id, args, n) => unlessAlready(T.reopenTask(s, id, args.status, n)),
  trellis_restore_task: (s, id, args, n) => unlessAlready(T.restoreTask(s, id, n)),
};

/** The task fields of a trellis_add_task call, as POST /v1/tasks reads them (handlers/records.js), the project limit
 *  included → {made, explicitStatus}. */
function newTaskFields(s, n, { args, lim, grant, quick }) {
  const { fields, explicitStatus = false } = quick ? T.fieldsFromQuickAdd(s, args.input, n, { allowProjectCreation: !lim }) : { fields: { title: args.title.trim() } };
  const extra = T.cleanTaskFields(pick(args, ADD_TASK_FIELDS), { allowTitle: false });
  if (lim) {
    const pid = extra.projectId !== undefined ? extra.projectId : fields.projectId;
    if (!pid) extra.projectId = grant.projects[0];
    else if (!lim.has(pid)) throw new T.HttpError(403, "this secret can't add tasks to that project");
  }
  return { made: Object.assign(fields, extra), explicitStatus: !!explicitStatus || "status" in extra };
}

/** What is wrong with the arguments of trellis_list_tasks (view and dateField with their defaults), or null. */
function listTasksProblem(args, view, dateField) {
  if (!(view === "open" || view === "all" || T.STATUSES.includes(view))) return "unknown view";
  if (dateField !== "due" && dateField !== "start") return "dateField is due or start";
  for (const k of ["from", "to"]) if (args[k] !== undefined && !(typeof args[k] === "string" && DAY_RE.test(args[k]))) return `${k} is a day (YYYY-MM-DD)`;
  if (args.projectId !== undefined && args.projectId !== null && typeof args.projectId !== "string") return "projectId is a project id or null";
  return null;
}
/** Whether task t has a date in field dateField from day from to day to (either may be null). */
function inDays(t, { dateField, from, to }) {
  const d = typeof t[dateField] === "string" ? t[dateField].slice(0, 10) : "";
  return !!d && (!from || d >= from) && (!to || d <= to);
}

/**
 * What each tool does: name → async ({ns, args, lim, grant}) → a tool result. args is an object, lim the secret's projects
 * (a Set, or null for all). The scopes are checked before (handleMessage); a handler holds itself to lim. Every tool of
 * NEEDS has one (MSC-02).
 */
function createToolHandlers(service, integrations) {
  const changeState = name => async ({ ns, args, lim }) => {
    const id = idOf(args);
    if (!id) return refuse(NO_ID, 400);
    const ver = versionOf(args);
    const r = await service.mutate(ns, (s, n) => {
      const cur = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null; // in Trash too: trellis_restore_task
      if (!cur || (lim && !lim.has(cur.projectId))) throw new T.HttpError(404, "task not found");
      if (name !== "trellis_restore_task") T.checkVersion(cur, ver);
      return STATE_CHANGES[name](s, id, args, n);
    });
    return toolResult(Object.assign({ ok: true, version: T.taskVersion(r.task) }, r));
  };
  const changedTask = r => toolResult(Object.assign({ ok: true, version: T.taskVersion(r.task) }, r, { task: withOrigin(r.task) }));
  const isFields = f => !!f && typeof f === "object" && !Array.isArray(f);

  return Object.freeze({
    async trellis_get_data({ ns }) {
      const { snapshot, etag } = await service.getData(ns);
      return toolResult(Object.assign({}, snapshot, { etag }));
    },
    async trellis_put_data({ ns, args }) {
      let snap = args.snapshot;
      if (typeof snap === "string") { try { snap = safeJsonParse(snap); } catch { return refuse("snapshot is not valid JSON"); } }
      else stripProtoKeys(snap);
      if (snap && typeof snap === "object") { snap = Object.assign({}, snap); delete snap.etag; }
      return toolResult(await service.putData(ns, snap, { hook: true, ifMatch: typeof args.ifMatch === "string" ? args.ifMatch : null })); // R11-04: the before-write hook checks it
    },
    async trellis_capture({ ns, args, lim, grant }) {
      if (typeof args.text !== "string" || !args.text.trim()) return refuse("send `text`", 400);
      if (args.text.length > MAX_TEXT) return refuse(`text is longer than ${MAX_TEXT} characters`, 413);
      // a capture-only or project-limited secret: the text is the title as sent, not quick add (which can file the task
      // into any project or create one), as for a capture-only API token on POST /v1/capture
      const r = await service.capture(ns, { text: args.text, restricted: !!lim || !grant.scopes.includes("write") });
      return toolResult({ ok: true, task: withOrigin(r.task) });
    },
    async trellis_search({ ns, args, lim }) {
      const limit = pageLimit(args.limit);
      const query = String(args.query || "").slice(0, 1000);
      if (lim) { // a project-limited secret: only its projects and their tasks
        const { snapshot } = await service.getPlain(ns);
        const tasks = T.listTasks(snapshot, { query, all: true }).filter(t => lim.has(t.projectId)), projects = T.listProjects(snapshot, { query }).filter(p => lim.has(p.id));
        return toolResult({ query, tasks: tasks.slice(0, limit).map(withOrigin), projects: projects.slice(0, limit), taskTotal: tasks.length, projectTotal: projects.length, taskLimit: limit, taskOffset: 0, projectLimit: limit, projectOffset: 0 });
      }
      const r = await service.search(ns, { query, taskLimit: limit, projectLimit: limit });
      return toolResult(Object.assign({}, r, { tasks: r.tasks.map(withOrigin) }));
    },
    async trellis_sync_sources({ ns, args }) {
      if (!integrations) return refuse("task sources aren't available on this server");
      if (Array.isArray(args.sources)) { await integrations.checkSources(args.sources); await integrations.update(ns, c => { integrations.applyPatch(c, { sources: args.sources }); }); } // base URLs SSRF-checked
      const r = await integrations.syncSources(ns, { only: Array.isArray(args.ids) ? args.ids : null });
      return toolResult(Object.assign({ ok: true }, r, { sources: integrations.view(await integrations.load(ns)).sources }));
    },
    async trellis_notifications({ ns, args }) {
      if (!integrations) return refuse("e-mail notifications aren't available on this server");
      if (args.email && typeof args.email === "object") await integrations.update(ns, c => { integrations.applyPatch(c, { email: args.email }); });
      const out = {};
      try {
        if (args.confirm) out.confirm = await integrations.confirmMail(ns, args.confirm);
        if (args.verify) out.verify = await integrations.sendVerify(ns);
        if (args.test) out.test = await integrations.testMail(ns);
        if (args.digest) out.digest = await integrations.sendDigest(ns, { force: true });
      } catch (e) { if (e.status) return refuse(e.message, e.status); throw e; } // 501: no SMTP on this server
      const v = await integrations.viewOf(ns, await integrations.load(ns));
      return toolResult(Object.assign({ ok: true, smtpConfigured: v.smtpConfigured, email: v.email }, out));
    },
    trellis_complete_task: changeState("trellis_complete_task"),
    trellis_archive_task: changeState("trellis_archive_task"),
    trellis_reopen_task: changeState("trellis_reopen_task"),
    trellis_restore_task: changeState("trellis_restore_task"),
    async trellis_add_task({ ns, args, lim, grant }) {
      const quick = typeof args.input === "string" && !!args.input.trim();
      if (!quick && (typeof args.title !== "string" || !args.title.trim())) return refuse("send `title` or quick-add `input`", 400);
      if (quick && args.input.length > 2000) return refuse("input is too long", 400);
      const steps = texts(args.checklist, "checklist", MAX_STEPS, 500);
      const r = await service.mutate(ns, (s, n) => {
        const { made, explicitStatus } = newTaskFields(s, n, { args, lim, grant, quick });
        checkSection(s, made.projectId, made.sectionId);
        if (steps) made.steps = steps.map(text => ({ id: T.newId(), text, done: false }));
        return { task: T.createTask(s, made, n, { explicitStatus, by: "mcp" }) };
      });
      return toolResult({ ok: true, version: T.taskVersion(r.task), task: withOrigin(r.task) });
    },
    async trellis_update_task({ ns, args, lim }) { // as PATCH /v1/tasks/:id
      const id = idOf(args), fields = args.fields;
      if (!id) return refuse(NO_ID, 400);
      if (!isFields(fields)) return refuse("send `fields` (an object)", 400);
      const ver = versionOf(args);
      return changedTask(await service.mutate(ns, (s, n) => {
        const cur = taskWithin(s, id, lim);
        if (lim && fields.projectId !== undefined && !lim.has(fields.projectId)) throw new T.HttpError(403, "this secret can't move tasks to that project");
        T.checkVersion(cur, ver);
        if (fields.sectionId !== undefined) checkSection(s, fields.projectId !== undefined ? fields.projectId : cur.projectId, fields.sectionId);
        return T.patchTask(s, id, fields, n);
      }));
    },
    async trellis_delete_task({ ns, args, lim }) { // as DELETE /v1/tasks/:id
      const id = idOf(args);
      if (!id) return refuse(NO_ID, 400);
      return changedTask(await service.mutate(ns, (s, n) => { taskWithin(s, id, lim); return { task: T.deleteTask(s, id, n) }; }));
    },
    async trellis_add_project({ ns, args }) { // as POST /v1/projects
      const names = texts(args.sections, "sections", MAX_SECTIONS, 200);
      const fields = pick(args, ADD_PROJECT_FIELDS);
      const p = await service.mutate(ns, (s, n) => { const pr = T.createProject(s, fields, n); addSections(pr, names); return pr; });
      return toolResult({ ok: true, project: projectOut(p) });
    },
    async trellis_update_project({ ns, args }) { // as PATCH /v1/projects/:id
      const names = texts(args.addSections, "addSections", MAX_SECTIONS, 200);
      const id = idOf(args), fields = args.fields === undefined ? {} : args.fields;
      if (!id) return refuse(NO_ID, 400);
      if (!isFields(fields)) return refuse("`fields` is an object", 400);
      const p = await service.mutate(ns, (s, n) => { const pr = T.patchProject(s, id, fields, n); addSections(pr, names); return pr; });
      return toolResult({ ok: true, project: projectOut(p) });
    },
    async trellis_list_people({ ns, args }) {
      const { snapshot } = await service.getPlain(ns);
      return toolResult({ people: T.listPeople(snapshot, { deleted: args.deleted === true }) });
    },
    async trellis_list_tasks({ ns, args, lim }) {
      const { view = "open", dateField = "due" } = args;
      const problem = listTasksProblem(args, view, dateField);
      if (problem) return refuse(problem, 400);
      const query = queryOf(args);
      const f = { view, projectId: args.projectId === undefined ? undefined : args.projectId || null, dateField, from: args.from || null, to: args.to || null, query, lim: lim ? [...lim].sort() : null };
      const offset = readCursor(args.cursor, f), limit = pageLimit(args.limit);
      const { snapshot } = await service.getPlain(ns);
      let list = T.listTasks(snapshot, { query, status: view === "open" || view === "all" ? null : view, all: view === "all", projectId: f.projectId });
      if (lim) list = list.filter(t => lim.has(t.projectId));
      if (f.from || f.to) list = list.filter(t => inDays(t, f));
      const { page, total, nextCursor } = pageOf(list, offset, limit, f);
      return toolResult({ tasks: page.map(args.format === "detailed" ? withOrigin : brief), total, nextCursor });
    },
    async trellis_get_task({ ns, args, lim }) {
      const id = idOf(args);
      if (!id) return refuse(NO_ID, 400);
      const { snapshot } = await service.getPlain(ns);
      const t = taskWithin(snapshot, id, lim);
      return toolResult({ task: withOrigin(t), version: T.taskVersion(t), origin: originOf(t) });
    },
    async trellis_list_projects({ ns, args, lim }) {
      const query = queryOf(args);
      const f = { query, lim: lim ? [...lim].sort() : null };
      const offset = readCursor(args.cursor, f), limit = pageLimit(args.limit);
      const { snapshot } = await service.getPlain(ns);
      let list = T.listProjects(snapshot, { query });
      if (lim) list = list.filter(p => lim.has(p.id));
      const open = new Map(); for (const t of T.listTasks(snapshot, {})) if (t.projectId) open.set(t.projectId, (open.get(t.projectId) || 0) + 1);
      const { page, total, nextCursor } = pageOf(list, offset, limit, f);
      return toolResult({ projects: page.map(p => ({ id: p.id, name: p.name || "", status: p.status || null, areaId: p.areaId || null, openTasks: open.get(p.id) || 0, sections: sectionsOf(p) })), total, nextCursor });
    },
  });
}

function createMcpHandler(service, { integrations = null, audit = null } = {}) {
  const handlers = createToolHandlers(service, integrations);
  /** Run a tool whose scopes were checked → its result; null for a tool that does not exist. A refusal (4xx) is a tool
   *  error, a fault of the server is thrown. */
  async function callTool(ns, name, args, grant = FULL) {
    const handler = typeof name === "string" && Object.hasOwn(handlers, name) ? handlers[name] : null;
    if (!handler) return null;
    args = args && typeof args === "object" ? args : {};
    const lim = limitOf(grant);
    try { return await handler({ ns, args, lim, grant }); }
    catch (e) {
      if (e.status && e.status < 500) return toolResult(Object.assign({ error: e.message, status: e.status }, e.extra || {}), true);
      throw e;
    }
  }

  /** Handle one JSON-RPC message. Returns a response object, or null for notifications. */
  /** One audit record per tools/call: the secret's name and id, the tool, the arguments' digest, the outcome, the size. */
  function auditCall(ns, grant, name, args, outcome, size) {
    if (!audit) return;
    const tool = typeof name === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(name) ? name : "invalid";
    let digest = null; try { digest = crypto.createHash("sha256").update(JSON.stringify(args === undefined ? null : args)).digest("hex"); } catch { digest = null; }
    try { audit("mcp.call", { ns, target: "mcp:" + tool, key: grant.name, keyId: grant.id || null, form: grant.form, tool, args: digest, outcome, size, result: outcome === "ok" ? "ok" : "fail" }); } catch (e) { /* an audit write never fails a call */ }
  }

  async function handleMessage(ns, msg, session, grant) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      // A response object sent by the client (we never send requests) is just accepted.
      if (msg && msg.jsonrpc === "2.0" && ("result" in msg || "error" in msg)) return null;
      return rpcError(msg && msg.id, -32600, "Invalid Request");
    }
    const isNotification = !("id" in msg);
    if (isNotification) return null;
    const { id, method, params = {} } = msg;
    switch (method) {
      case "initialize": {
        const requested = params && params.protocolVersion;
        const protocolVersion = SUPPORTED.includes(requested) ? requested : LATEST;
        session.protocolVersion = protocolVersion;
        session.isInitialize = true;
        return rpcResult(id, {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: "Trellis Sync: use trellis_get_data to read the user's Trellis snapshot and trellis_put_data to merge changes back (it merges, never overwrites). trellis_capture adds an Inbox task; trellis_add_task, trellis_update_task and trellis_delete_task (to Trash) change one task, trellis_add_project and trellis_update_project one project; trellis_search finds tasks and projects; trellis_notifications reads or changes e-mail reminders and the daily digest.",
        });
      }
      case "ping": return rpcResult(id, {});
      case "tools/list": return rpcResult(id, { tools: grant === FULL ? TOOLS : TOOLS.filter(t => allowed(grant, t.name)) });
      case "tools/call": {
        const name = params && params.name;
        const args = params && params.arguments;
        if (!Object.hasOwn(NEEDS, typeof name === "string" ? name : "")) { auditCall(ns, grant, name, args, "unknown_tool", 0); return rpcError(id, -32602, `Unknown tool: ${String(name).slice(0, 100)}`); }
        if (!allowed(grant, name)) { // scopes are enforced here, not left to the client's reading of the annotations
          auditCall(ns, grant, name, args, "denied", 0);
          return rpcResult(id, toolResult({ error: grant.projects && grant.projects.length && NEEDS[name].every(x => grant.scopes.includes(x) || (x === "capture" && grant.scopes.includes("write"))) ? "this MCP secret is limited to some projects and can't use this tool" : `this MCP secret has no ${NEEDS[name].filter(x => !grant.scopes.includes(x)).join(" and ")} permission for this tool`, status: 403 }, true));
        }
        let r;
        try { r = await callTool(ns, name, args, grant); } catch (e) { auditCall(ns, grant, name, args, "error", 0); throw e; }
        auditCall(ns, grant, name, args, r.isError ? "error" : "ok", Buffer.byteLength(r.content[0].text));
        return rpcResult(id, r);
      }
      case "resources/list": return rpcResult(id, { resources: [] });
      case "prompts/list": return rpcResult(id, { prompts: [] });
      default: return rpcError(id, -32601, `Method not found: ${method}`);
    }
  }

  /** @returns {Promise<{status:number, body?:any, headers?:object}>} */
  /** grant: what the presented secret may do ({name, id, scopes, projects, form}); omitted: every scope (internal use). */
  async function handle(ns, body, headers, grant = FULL) {
    const pv = headers["mcp-protocol-version"];
    if (pv && !SUPPORTED.includes(pv)) return { status: 400, body: rpcError(null, -32600, `Unsupported MCP-Protocol-Version: ${pv}`) };
    const session = {};
    const batch = Array.isArray(body);
    const msgs = batch ? body : [body];
    if (!msgs.length) return { status: 400, body: rpcError(null, -32600, "Empty batch") };
    if (msgs.length > MAX_BATCH) return { status: 413, body: rpcError(null, -32600, `Batch larger than ${MAX_BATCH} messages`) };
    // 2025-06-18 removed JSON-RPC batching: refused when the request names that revision or a later one
    if (batch && ((pv && pv >= NO_BATCH_FROM) || msgs.some(m => m && m.method === "initialize" && m.params && typeof m.params.protocolVersion === "string" && m.params.protocolVersion >= NO_BATCH_FROM))) {
      return { status: 400, body: rpcError(null, -32600, `JSON-RPC batches are not supported from protocol ${NO_BATCH_FROM}; send one message per request`) };
    }
    const out = [];
    // the before-write hook's bound of 500 changes holds for the whole HTTP request, every call of a batch together (R12)
    const all = async () => { for (const m of msgs) { const r = await handleMessage(ns, m, session, grant); if (r) out.push(r); } };
    await (service.withHookBudget ? service.withHookBudget(all) : all());
    const h = {};
    if (session.isInitialize) h["Mcp-Session-Id"] = crypto.randomUUID();
    if (!out.length) return { status: 202, headers: h };
    return { status: 200, body: batch ? out : out[0], headers: h };
  }

  return { handle, callTool, TOOLS };
}

/**
 * The grant of a stored MCP secret entry (src/store.js): kind "mcp" (the path form's secret, every scope) or "mcpkey"
 * (a named secret: its scopes and projects). form: "path" or "bearer".
 */
function grantOf(entry, form) {
  if (entry.kind === "mcp") return { name: "connector-url", id: entry.id || null, scopes: SCOPES, projects: [], form };
  const scopes = Array.isArray(entry.scopes) ? entry.scopes.filter(x => SCOPES.includes(x)) : [];
  return { name: String(entry.label || "mcp").slice(0, 100), id: entry.id || null, scopes: scopes.length ? scopes : ["read"], projects: Array.isArray(entry.projects) ? entry.projects.slice(0, 100) : [], form };
}

module.exports = { createMcpHandler, SUPPORTED, TOOLS, SCOPES, NEEDS, grantOf, allowed, originOf };
