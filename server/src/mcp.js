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
 * Methods: initialize, notifications/*, ping, tools/list, tools/call. Every tool declares an outputSchema and returns
 * structuredContent; task records carry an origin (where the text came from: capture, email, webhook, form, imap,
 * gmail, a task source …) so a client can treat text from outside the library with care.
 */
const crypto = require("node:crypto");
const T = require("./trellis");
const { safeJsonParse, stripProtoKeys } = require("./security"); // wave 11: prototype-safe input
/* Input caps (wave 11): JSON-RPC batch size and capture text length. */
const MAX_BATCH = 50, MAX_TEXT = 20000;

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const LATEST = SUPPORTED[0];
const NO_BATCH_FROM = "2025-06-18"; // the revision that removed JSON-RPC batching
const SCOPES = ["read", "capture", "write"];
const FULL = Object.freeze({ name: "full", id: null, scopes: SCOPES, projects: [], form: "internal" });
const SERVER_INFO = { name: "trellis-sync", title: "Trellis Sync", version: require("../package.json").version };

const TOOLS = [
  {
    name: "trellis_get_data",
    title: "Get Trellis snapshot",
    description: "Return the full Trellis sync snapshot (tasks, projects, settings, tombstones) stored on this server, plus its etag.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "trellis_put_data",
    title: "Merge Trellis snapshot",
    description: "Merge a Trellis snapshot into the server copy (newest edit per record wins; deletions are kept). Returns merge stats and the new etag. Never overwrites blindly.",
    inputSchema: {
      type: "object",
      properties: {
        snapshot: { description: "A trellis-sync snapshot object ({format:'trellis-sync', version:1, tasks, projects, settings, tombstones}), or the same as a JSON string.", type: ["object", "string"] },
        ifMatch: { type: "string", description: "Optional etag from trellis_get_data; the merge is refused if the server copy changed since." },
      },
      required: ["snapshot"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "trellis_capture",
    title: "Capture to Trellis Inbox",
    description: "Create a Trellis Inbox task. The first line of `text` becomes the title (read with the user's quick-add style: default Mindwtr, e.g. dates, @context, #tag, +Project), the full text the notes.",
    inputSchema: { type: "object", properties: { text: { type: "string", minLength: 1 } }, required: ["text"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "trellis_search",
    title: "Search Trellis",
    description: "Search live Trellis tasks and projects by text (title, notes, tags, contexts, assignee).",
    inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 200 } }, required: ["query"], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "trellis_sync_sources",
    title: "Sync issue and Microsoft 365 sources",
    description: "Fetch the task sources configured on this Trellis Sync server (GitHub / GitLab issues assigned to you, Microsoft To Do, Outlook flagged mail, Planner) and import or update them as Trellis tasks. Pass `sources` to save source settings first (tokens are stored on the server and never returned). Returns per-source counts.",
    inputSchema: {
      type: "object",
      properties: {
        sources: { type: "array", description: "Optional source settings to save before syncing: [{id?, type: 'github'|'gitlab'|'mstodo'|'outlookMail'|'planner'|'gitea'|'redmine'|'jira'|'openproject'|'azdo'|'linear'|'clickup'|'trello'|'deck'|'youtrack'|'bugzilla'|'pagure'|'taiga'|'phabricator'|'todoist'|'kanboard'|'shortcut'|'trac', token?, user? (Jira e-mail; the login for Bugzilla, Pagure, Kanboard, Trac), baseUrl?, projectName?, writeBack?}]. Omit to sync what is saved.", items: { type: "object" } },
        ids: { type: "array", items: { type: "string" }, description: "Only sync these source ids." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "trellis_notifications",
    title: "E-mail reminders and digest",
    description: "Read or change this account's e-mail notifications on the Trellis Sync server (reminders when they come due, and a daily digest of overdue and due-today tasks). Send `email` to change settings, `verify: true` to send the confirmation e-mail to the address, `confirm` with the code from that e-mail, `test: true` to send a test e-mail, `digest: true` to send the digest now. Mail goes only to a confirmed address. Returns the current settings and whether the server can send mail.",
    inputSchema: {
      type: "object",
      properties: {
        email: { type: "object", properties: { to: { type: "string" }, reminders: { type: "boolean" }, digest: { type: "boolean" }, digestTime: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" } }, additionalProperties: false },
        test: { type: "boolean" }, digest: { type: "boolean" }, verify: { type: "boolean" }, confirm: { type: "string", pattern: "^tmv_[A-Za-z0-9_-]{43}$" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  // round 10 (N7): task lifecycle with optional version checks, the same rules as POST /v1/tasks/:id/complete|archive|reopen|restore
  { name: "trellis_complete_task", title: "Complete a Trellis task", description: "Complete a task the Trellis way (a repeating task gets its next occurrence). Pass expectedVersion (the task's ETag / versions[id] from GET /v1/tasks) to refuse the change if the task changed since.", inputSchema: { type: "object", properties: { id: { type: "string" }, expectedVersion: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: "trellis_archive_task", title: "Archive a Trellis task", description: "Archive a task. Optional expectedVersion as for trellis_complete_task.", inputSchema: { type: "object", properties: { id: { type: "string" }, expectedVersion: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: "trellis_reopen_task", title: "Reopen a Trellis task", description: "Turn a done, archived or cancelled task back into an open one with the same id (status next by default, or inbox, waiting, someday). Refuses tasks in Trash and the finished instance of a repeating task that already has its next one.", inputSchema: { type: "object", properties: { id: { type: "string" }, status: { type: "string", enum: ["next", "inbox", "waiting", "someday"] }, expectedVersion: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "trellis_restore_task", title: "Restore a Trellis task from Trash", description: "Bring a task back from Trash.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "trellis_list_people", title: "List people", description: "The people in Trellis (Settings → People), read-only.", inputSchema: { type: "object", properties: { deleted: { type: "boolean" } }, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  // state-of-the-art suggestion 5: narrow reads (a page of tasks, one task, a page of projects) instead of the whole snapshot
  {
    name: "trellis_list_tasks",
    title: "List Trellis tasks",
    description: "A page of tasks. Filter by view (a status, or open / all), projectId, a date range on due or start, and text. Returns at most `limit` tasks and a `nextCursor` for the next page. format concise (default) gives the main fields; detailed gives whole records.",
    inputSchema: {
      type: "object",
      properties: {
        view: { type: "string", enum: ["open", "all", "inbox", "next", "waiting", "someday", "reference", "done", "archived"], description: "open (default): not done or archived; all: every live task; or one status." },
        projectId: { type: ["string", "null"], description: "Only this project's tasks (null: tasks without a project)." },
        dateField: { type: "string", enum: ["due", "start"], description: "The date the range applies to (default due)." },
        from: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "First day of the range (YYYY-MM-DD), inclusive." },
        to: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Last day of the range (YYYY-MM-DD), inclusive." },
        query: { type: "string", maxLength: 1000 },
        cursor: { type: "string", maxLength: 200, description: "nextCursor from the previous page (the same filters)." },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        format: { type: "string", enum: ["concise", "detailed"] },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  { name: "trellis_get_task", title: "Get a Trellis task", description: "One task by id: the whole record, its version (for expectedVersion) and its origin.", inputSchema: { type: "object", properties: { id: { type: "string", maxLength: 80 } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  {
    name: "trellis_list_projects",
    title: "List Trellis projects",
    description: "A page of live projects with their open task counts. Returns at most `limit` projects and a `nextCursor`.",
    inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 1000 }, cursor: { type: "string", maxLength: 200 }, limit: { type: "integer", minimum: 1, maximum: 200 } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

/* Output schemas (MCP 2025-06-18 tools/list outputSchema). They describe structuredContent and stay open
   (additionalProperties allowed, nothing required) so a tool error ({error, status}) conforms too. */
const obj = (properties, extra = {}) => Object.assign({ type: "object", properties }, extra);
const ERR = { error: { type: "string" }, status: { type: "integer" } };
const ORIGIN = { type: ["string", "null"], description: "Where the task's text came from (capture, email, webhook, form, imap, gmail, guest, api, source:<system>), or null when it was made in the app." };
const TASK_BRIEF = obj({ id: { type: "string" }, title: { type: "string" }, status: { type: "string" }, projectId: { type: ["string", "null"] }, due: { type: ["string", "null"] }, start: { type: ["string", "null"] }, tags: { type: "array", items: { type: "string" } }, contexts: { type: "array", items: { type: "string" } }, priority: { type: "number" }, completedAt: { type: ["number", "null"] }, origin: ORIGIN });
const TASK_OBJ = obj({ id: { type: "string" }, title: { type: "string" }, status: { type: "string" }, origin: ORIGIN });
const MUTATED = obj(Object.assign({ ok: { type: "boolean" }, version: { type: "string" }, task: TASK_OBJ, next: { type: ["object", "null"] }, already: { type: "boolean" } }, ERR));
const OUTPUT = {
  trellis_get_data: obj(Object.assign({ format: { type: "string" }, version: { type: "integer" }, tasks: { type: "object" }, projects: { type: "object" }, settings: { type: "object" }, tombstones: { type: "object" }, etag: { type: "string" } }, ERR)),
  trellis_put_data: obj(Object.assign({ ok: { type: "boolean" }, stats: { type: ["object", "null"] }, etag: { type: "string" } }, ERR)),
  trellis_capture: obj(Object.assign({ ok: { type: "boolean" }, task: TASK_OBJ }, ERR)),
  trellis_search: obj(Object.assign({ query: { type: "string" }, tasks: { type: "array", items: TASK_OBJ }, projects: { type: "array", items: { type: "object" } }, taskTotal: { type: "integer" }, projectTotal: { type: "integer" } }, ERR)),
  trellis_sync_sources: obj(Object.assign({ ok: { type: "boolean" }, sources: { type: "array", items: { type: "object" } } }, ERR)),
  trellis_notifications: obj(Object.assign({ ok: { type: "boolean" }, smtpConfigured: { type: "boolean" }, email: { type: ["object", "null"] } }, ERR)),
  trellis_complete_task: MUTATED, trellis_archive_task: MUTATED, trellis_reopen_task: MUTATED, trellis_restore_task: MUTATED,
  trellis_list_people: obj(Object.assign({ people: { type: "array", items: { type: "object" } } }, ERR)),
  trellis_list_tasks: obj(Object.assign({ tasks: { type: "array", items: TASK_BRIEF }, total: { type: "integer" }, nextCursor: { type: ["string", "null"] } }, ERR)),
  trellis_get_task: obj(Object.assign({ task: TASK_OBJ, version: { type: "string" }, origin: ORIGIN }, ERR)),
  trellis_list_projects: obj(Object.assign({ projects: { type: "array", items: obj({ id: { type: "string" }, name: { type: "string" }, status: { type: ["string", "null"] }, openTasks: { type: "integer" } }) }, total: { type: "integer" }, nextCursor: { type: ["string", "null"] } }, ERR)),
};
for (const t of TOOLS) t.outputSchema = OUTPUT[t.name];

/* Scopes per tool, enforced on the server. capture: trellis_capture only (write includes it); write: every other change.
   A project-limited secret reaches the tools that can be held to its projects (PROJECT_OK) and nothing else. */
const NEEDS = {
  trellis_get_data: ["read"], trellis_search: ["read"], trellis_list_people: ["read"], trellis_list_tasks: ["read"], trellis_get_task: ["read"], trellis_list_projects: ["read"],
  trellis_capture: ["capture"], trellis_put_data: ["read", "write"], trellis_sync_sources: ["write"], trellis_notifications: ["write"],
  trellis_complete_task: ["write"], trellis_archive_task: ["write"], trellis_reopen_task: ["write"], trellis_restore_task: ["write"],
};
const PROJECT_OK = new Set(["trellis_search", "trellis_list_tasks", "trellis_get_task", "trellis_list_projects", "trellis_capture", "trellis_complete_task", "trellis_archive_task", "trellis_reopen_task", "trellis_restore_task"]);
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

const rpcError = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: Object.assign({ code, message }, data ? { data } : {}) });
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const toolResult = (obj, isError = false) => ({ content: [{ type: "text", text: JSON.stringify(obj) }], structuredContent: obj, isError });

function createMcpHandler(service, { integrations = null, audit = null } = {}) {
  /** A project-limited grant's set of project ids, or null. */
  const limitOf = grant => (grant && grant.projects && grant.projects.length ? new Set(grant.projects) : null);
  async function callTool(ns, name, args, grant = FULL) {
    args = args && typeof args === "object" ? args : {};
    const lim = limitOf(grant);
    try {
      switch (name) {
        case "trellis_get_data": {
          const { snapshot, etag } = await service.getData(ns);
          return toolResult(Object.assign({}, snapshot, { etag }));
        }
        case "trellis_put_data": {
          let snap = args.snapshot;
          if (typeof snap === "string") { try { snap = safeJsonParse(snap); } catch { return toolResult({ error: "snapshot is not valid JSON" }, true); } }
          else stripProtoKeys(snap);
          if (snap && typeof snap === "object") { snap = Object.assign({}, snap); delete snap.etag; }
          return toolResult(await service.putData(ns, snap, { hook: true, ifMatch: typeof args.ifMatch === "string" ? args.ifMatch : null })); // R11-04: the before-write hook checks it
        }
        case "trellis_capture": {
          if (typeof args.text !== "string" || !args.text.trim()) return toolResult({ error: "send `text`", status: 400 }, true);
          if (args.text.length > MAX_TEXT) return toolResult({ error: `text is longer than ${MAX_TEXT} characters`, status: 413 }, true);
          // a capture-only or project-limited secret: the text is the title as sent, not quick add (which can file the task
          // into any project or create one), as for a capture-only API token on POST /v1/capture
          const r = await service.capture(ns, { text: args.text, restricted: !!lim || !grant.scopes.includes("write") });
          return toolResult({ ok: true, task: withOrigin(r.task) });
        }
        case "trellis_search": {
          const limit = Number.isInteger(args.limit) ? Math.min(200, Math.max(1, args.limit)) : 50;
          const query = String(args.query || "").slice(0, 1000);
          if (lim) { // a project-limited secret: only its projects and their tasks
            const { snapshot } = await service.getPlain(ns);
            const tasks = T.listTasks(snapshot, { query, all: true }).filter(t => lim.has(t.projectId)), projects = T.listProjects(snapshot, { query }).filter(p => lim.has(p.id));
            return toolResult({ query, tasks: tasks.slice(0, limit).map(withOrigin), projects: projects.slice(0, limit), taskTotal: tasks.length, projectTotal: projects.length, taskLimit: limit, taskOffset: 0, projectLimit: limit, projectOffset: 0 });
          }
          const r = await service.search(ns, { query, taskLimit: limit, projectLimit: limit });
          return toolResult(Object.assign({}, r, { tasks: r.tasks.map(withOrigin) }));
        }
        case "trellis_sync_sources": {
          if (!integrations) return toolResult({ error: "task sources aren't available on this server" }, true);
          if (Array.isArray(args.sources)) { await integrations.checkSources(args.sources); await integrations.update(ns, c => { integrations.applyPatch(c, { sources: args.sources }); }); } // base URLs SSRF-checked
          const r = await integrations.syncSources(ns, { only: Array.isArray(args.ids) ? args.ids : null });
          return toolResult(Object.assign({ ok: true }, r, { sources: integrations.view(await integrations.load(ns)).sources }));
        }
        case "trellis_notifications": {
          if (!integrations) return toolResult({ error: "e-mail notifications aren't available on this server" }, true);
          if (args.email && typeof args.email === "object") await integrations.update(ns, c => { integrations.applyPatch(c, { email: args.email }); });
          const out = {};
          try {
            if (args.confirm) out.confirm = await integrations.confirmMail(ns, args.confirm);
            if (args.verify) out.verify = await integrations.sendVerify(ns);
            if (args.test) out.test = await integrations.testMail(ns);
            if (args.digest) out.digest = await integrations.sendDigest(ns, { force: true });
          } catch (e) { if (e.status) return toolResult({ error: e.message, status: e.status }, true); throw e; } // 501: no SMTP on this server
          const v = await integrations.viewOf(ns, await integrations.load(ns));
          return toolResult(Object.assign({ ok: true, smtpConfigured: v.smtpConfigured, email: v.email }, out));
        }
        case "trellis_complete_task": case "trellis_archive_task": case "trellis_reopen_task": case "trellis_restore_task": {
          const id = typeof args.id === "string" ? args.id : "";
          if (!id) return toolResult({ error: "send `id`", status: 400 }, true);
          const ver = typeof args.expectedVersion === "string" ? args.expectedVersion : null;
          const r = await service.mutate(ns, (s, n) => {
            const cur = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
            if (!cur || (lim && !lim.has(cur.projectId))) throw new T.HttpError(404, "task not found");
            if (name !== "trellis_restore_task") T.checkVersion(cur, ver);
            if (name === "trellis_complete_task") return T.completeTask(s, id, n);
            if (name === "trellis_archive_task") return { task: T.archiveTask(s, id, n) };
            const out = name === "trellis_reopen_task" ? T.reopenTask(s, id, args.status, n) : T.restoreTask(s, id, n);
            return out.already ? { __noWrite: true, value: out } : out;
          });
          return toolResult(Object.assign({ ok: true, version: T.taskVersion(r.task) }, r));
        }
        case "trellis_list_people": {
          const { snapshot } = await service.getPlain(ns);
          return toolResult({ people: T.listPeople(snapshot, { deleted: args.deleted === true }) });
        }
        case "trellis_list_tasks": {
          const view = args.view === undefined ? "open" : args.view;
          if (!(view === "open" || view === "all" || T.STATUSES.includes(view))) return toolResult({ error: "unknown view", status: 400 }, true);
          const dateField = args.dateField === undefined ? "due" : args.dateField;
          if (dateField !== "due" && dateField !== "start") return toolResult({ error: "dateField is due or start", status: 400 }, true);
          for (const k of ["from", "to"]) if (args[k] !== undefined && !(typeof args[k] === "string" && DAY_RE.test(args[k]))) return toolResult({ error: `${k} is a day (YYYY-MM-DD)`, status: 400 }, true);
          if (args.projectId !== undefined && args.projectId !== null && typeof args.projectId !== "string") return toolResult({ error: "projectId is a project id or null", status: 400 }, true);
          const detailed = args.format === "detailed";
          const query = typeof args.query === "string" ? args.query.slice(0, 1000) : "";
          const f = { view, projectId: args.projectId === undefined ? undefined : args.projectId || null, dateField, from: args.from || null, to: args.to || null, query, lim: lim ? [...lim].sort() : null };
          const offset = readCursor(args.cursor, f), limit = pageLimit(args.limit);
          const { snapshot } = await service.getPlain(ns);
          let list = T.listTasks(snapshot, { query, status: view === "open" || view === "all" ? null : view, all: view === "all", projectId: f.projectId });
          if (lim) list = list.filter(t => lim.has(t.projectId));
          if (f.from || f.to) list = list.filter(t => { const d = typeof t[dateField] === "string" ? t[dateField].slice(0, 10) : ""; return !!d && (!f.from || d >= f.from) && (!f.to || d <= f.to); });
          const page = list.slice(offset, offset + limit);
          return toolResult({ tasks: page.map(detailed ? withOrigin : brief), total: list.length, nextCursor: offset + limit < list.length ? makeCursor(offset + limit, f) : null });
        }
        case "trellis_get_task": {
          const id = typeof args.id === "string" ? args.id : "";
          if (!id) return toolResult({ error: "send `id`", status: 400 }, true);
          const { snapshot } = await service.getPlain(ns);
          const t = T.getTask(snapshot, id);
          if (lim && !lim.has(t.projectId)) throw new T.HttpError(404, "task not found");
          return toolResult({ task: withOrigin(t), version: T.taskVersion(t), origin: originOf(t) });
        }
        case "trellis_list_projects": {
          const query = typeof args.query === "string" ? args.query.slice(0, 1000) : "";
          const f = { query, lim: lim ? [...lim].sort() : null };
          const offset = readCursor(args.cursor, f), limit = pageLimit(args.limit);
          const { snapshot } = await service.getPlain(ns);
          let list = T.listProjects(snapshot, { query });
          if (lim) list = list.filter(p => lim.has(p.id));
          const open = new Map(); for (const t of T.listTasks(snapshot, {})) if (t.projectId) open.set(t.projectId, (open.get(t.projectId) || 0) + 1);
          const page = list.slice(offset, offset + limit).map(p => ({ id: p.id, name: p.name || "", status: p.status || null, areaId: p.areaId || null, openTasks: open.get(p.id) || 0 }));
          return toolResult({ projects: page, total: list.length, nextCursor: offset + limit < list.length ? makeCursor(offset + limit, f) : null });
        }
        default:
          return null;
      }
    } catch (e) {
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
          instructions: "Trellis Sync: use trellis_get_data to read the user's Trellis snapshot and trellis_put_data to merge changes back (it merges, never overwrites). trellis_capture adds an Inbox task; trellis_search finds tasks and projects; trellis_notifications reads or changes e-mail reminders and the daily digest.",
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
