"use strict";
/**
 * Minimal MCP server over Streamable HTTP (spec 2025-06-18), JSON responses only (no SSE).
 * Mounted at POST /mcp/<connectorSecret>; the path secret identifies the namespace.
 * Methods: initialize, notifications/*, ping, tools/list, tools/call.
 */
const crypto = require("node:crypto");
const T = require("./trellis");
const { safeJsonParse, stripProtoKeys } = require("./security"); // wave 11: prototype-safe input
/* Input caps (wave 11): JSON-RPC batch size and capture text length. */
const MAX_BATCH = 50, MAX_TEXT = 20000;

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const LATEST = SUPPORTED[0];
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
];

const rpcError = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: Object.assign({ code, message }, data ? { data } : {}) });
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const toolResult = (obj, isError = false) => ({ content: [{ type: "text", text: JSON.stringify(obj) }], structuredContent: obj, isError });

function createMcpHandler(service, { integrations = null } = {}) {
  async function callTool(ns, name, args) {
    args = args && typeof args === "object" ? args : {};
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
          const r = await service.capture(ns, { text: args.text });
          return toolResult({ ok: true, task: r.task });
        }
        case "trellis_search": {
          const limit = Number.isInteger(args.limit) ? Math.min(200, Math.max(1, args.limit)) : 50;
          return toolResult(await service.search(ns, { query: String(args.query || "").slice(0, 1000), taskLimit: limit, projectLimit: limit }));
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
            if (!cur) throw new T.HttpError(404, "task not found");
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
        default:
          return null;
      }
    } catch (e) {
      if (e.status && e.status < 500) return toolResult(Object.assign({ error: e.message, status: e.status }, e.extra || {}), true);
      throw e;
    }
  }

  /** Handle one JSON-RPC message. Returns a response object, or null for notifications. */
  async function handleMessage(ns, msg, session) {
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
      case "tools/list": return rpcResult(id, { tools: TOOLS });
      case "tools/call": {
        const name = params && params.name;
        const r = await callTool(ns, name, params && params.arguments);
        if (!r) return rpcError(id, -32602, `Unknown tool: ${name}`);
        return rpcResult(id, r);
      }
      case "resources/list": return rpcResult(id, { resources: [] });
      case "prompts/list": return rpcResult(id, { prompts: [] });
      default: return rpcError(id, -32601, `Method not found: ${method}`);
    }
  }

  /** @returns {Promise<{status:number, body?:any, headers?:object}>} */
  async function handle(ns, body, headers) {
    const pv = headers["mcp-protocol-version"];
    if (pv && !SUPPORTED.includes(pv)) return { status: 400, body: rpcError(null, -32600, `Unsupported MCP-Protocol-Version: ${pv}`) };
    const session = {};
    const batch = Array.isArray(body);
    const msgs = batch ? body : [body];
    if (!msgs.length) return { status: 400, body: rpcError(null, -32600, "Empty batch") };
    if (msgs.length > MAX_BATCH) return { status: 413, body: rpcError(null, -32600, `Batch larger than ${MAX_BATCH} messages`) };
    const out = [];
    // the before-write hook's bound of 500 changes holds for the whole HTTP request, every call of a batch together (R12)
    const all = async () => { for (const m of msgs) { const r = await handleMessage(ns, m, session); if (r) out.push(r); } };
    await (service.withHookBudget ? service.withHookBudget(all) : all());
    const h = {};
    if (session.isInitialize) h["Mcp-Session-Id"] = crypto.randomUUID();
    if (!out.length) return { status: 202, headers: h };
    return { status: 200, body: batch ? out : out[0], headers: h };
  }

  return { handle, callTool, TOOLS };
}

module.exports = { createMcpHandler, SUPPORTED, TOOLS };
