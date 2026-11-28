#!/usr/bin/env node
"use strict";
/**
 * Local MCP helper (stdio transport) for desktop AI clients (Claude Desktop, Claude Code, Cursor …).
 * Read-only by default; --write adds task changes.
 *
 *   trellis-mcp --folder ~/Sync/Trellis            local mode: the folder the Trellis apps sync to ("Folder on this device"
 *                                                  sync, Syncthing, iCloud Drive …); reads and merges every trellis-sync-*.json,
 *                                                  writes its own trellis-sync-mcp-<host>.json that the apps merge on their next sync
 *   trellis-mcp --file ~/trellis-backup.json       local mode on one snapshot / backup file (rewritten in place with --write)
 *   trellis-mcp --url https://sync.example.com --token …   cloud mode: the Trellis Sync Server REST API
 *              (env: TRELLIS_SYNC_URL, TRELLIS_SYNC_TOKEN, TRELLIS_MCP_FOLDER, TRELLIS_MCP_FILE, TRELLIS_MCP_WRITE=1)
 *
 * Claude Desktop config: {"mcpServers": {"trellis": {"command": "node", "args": ["/path/to/server/src/mcp-stdio.js", "--folder", "/path/to/Trellis Sync"]}}}
 */
const fs = require("node:fs");
const { safeJsonParse } = require("./security"); // safe JSON (app/lib/sync-merge.js safeJSON)
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const readline = require("node:readline");
const T = require("./trellis");
const { mergeSnapshots, emptySnapshot } = require("./merge");

const VERSION = require("../package.json").version;
const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];

function parseArgs(argv, env) {
  const o = { url: env.TRELLIS_SYNC_URL || "", token: env.TRELLIS_SYNC_TOKEN || "", folder: env.TRELLIS_MCP_FOLDER || "", file: env.TRELLIS_MCP_FILE || "", write: /^(1|true|yes)$/i.test(env.TRELLIS_MCP_WRITE || "") };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--url") o.url = argv[++i]; else if (a === "--token") o.token = argv[++i];
    else if (a === "--folder") o.folder = argv[++i]; else if (a === "--file") o.file = argv[++i];
    else if (a === "--write") o.write = true; else if (a === "--read-only") o.write = false;
    else if (a === "--help" || a === "-h") o.help = true;
  }
  return o;
}

const READ_TOOLS = [
  { name: "trellis_list_tasks", title: "List Trellis tasks", description: "List open Trellis tasks (optionally done ones). Filter by status (inbox, next, waiting, someday, reference, done, archived), projectId or text.", inputSchema: { type: "object", properties: { status: { type: "string" }, projectId: { type: "string" }, query: { type: "string" }, includeDone: { type: "boolean" }, limit: { type: "integer", minimum: 1, maximum: 500 } }, additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "trellis_get_task", title: "Get a Trellis task", description: "One task by id, with notes, dates, checklist and links.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "trellis_list_projects", title: "List Trellis projects", description: "Live projects with their status and open task counts.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "trellis_search", title: "Search Trellis", description: "Search tasks and projects by text (title, notes, tags, contexts).", inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 200 } }, required: ["query"], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "trellis_list_people", title: "List people", description: "The people in Trellis (Settings → People).", inputSchema: { type: "object", properties: { deleted: { type: "boolean" } }, additionalProperties: false }, annotations: { readOnlyHint: true } },
];
const WRITE_TOOLS = [
  { name: "trellis_add_task", title: "Add a Trellis task", description: "Create a task. Send `input` to use quick-add syntax in the user's chosen style (Trellis Settings → Quick add; default Mindwtr: natural dates, @context, #tag, +Project, !priority) or `title` with optional fields.", inputSchema: { type: "object", properties: { input: { type: "string" }, title: { type: "string" }, notes: { type: "string" }, projectId: { type: "string" }, status: { type: "string" }, due: { type: "string" }, start: { type: "string" }, tags: { type: "array", items: { type: "string" } }, priority: { type: "integer", minimum: 0, maximum: 5 } }, additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "trellis_complete_task", title: "Complete a Trellis task", description: "Complete a task the Trellis way (a repeating task gets its next occurrence). Optional expectedVersion (the task's ETag): the change is refused if the task changed since.", inputSchema: { type: "object", properties: { id: { type: "string" }, expectedVersion: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "trellis_archive_task", title: "Archive a Trellis task", description: "Archive a task. Optional expectedVersion as for trellis_complete_task.", inputSchema: { type: "object", properties: { id: { type: "string" }, expectedVersion: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "trellis_reopen_task", title: "Reopen a Trellis task", description: "Turn a done, archived or cancelled task back into an open one (status next, inbox, waiting or someday).", inputSchema: { type: "object", properties: { id: { type: "string" }, status: { type: "string", enum: ["next", "inbox", "waiting", "someday"] }, expectedVersion: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true } },
  { name: "trellis_restore_task", title: "Restore a Trellis task", description: "Bring a task back from Trash.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true } },
  { name: "trellis_update_task", title: "Update a Trellis task", description: "Change task fields (title, notes, status, due, start, projectId, tags, contexts, priority …).", inputSchema: { type: "object", properties: { id: { type: "string" }, fields: { type: "object" } }, required: ["id", "fields"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "trellis_delete_task", title: "Delete a Trellis task", description: "Move a task to Trash (soft delete; restorable in Trellis).", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: true } },
];
const brief = t => ({ id: t.id, title: t.title, status: t.status, projectId: t.projectId || null, due: t.due || null, start: t.start || null, tags: t.tags || [], contexts: t.contexts || [], priority: t.priority || 0, completedAt: t.completedAt || null });

/* ---------- backends ---------- */
function localBackend({ folder, file }) {
  const deviceId = "mcp-" + crypto.createHash("sha256").update(os.hostname()).digest("hex").slice(0, 10);
  const ownName = `trellis-sync-${deviceId}.json`;
  const readJson = p => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
  const asSnap = o => {
    if (!o || typeof o !== "object") return null;
    if (o.format === "trellis-sync-enc") throw new Error("the sync files are end-to-end encrypted; the local helper can't read them");
    const tasks = Array.isArray(o.tasks) ? Object.fromEntries(o.tasks.map(t => [t.id, t])) : o.tasks || (o.data && o.data.tasks) || {};
    const projects = Array.isArray(o.projects) ? Object.fromEntries(o.projects.map(p => [p.id, p])) : o.projects || (o.data && o.data.projects) || {};
    return Object.assign(emptySnapshot(0), o, { format: "trellis-sync", version: 1, tasks, projects, settings: o.settings || {}, tombstones: o.tombstones || {} });
  };
  function load() {
    if (file) return asSnap(readJson(file)) || emptySnapshot(0);
    let merged = emptySnapshot(0);
    const names = fs.readdirSync(folder).filter(n => /^trellis-sync-[A-Za-z0-9_.-]+\.json$/.test(n));
    for (const n of names) { const s = asSnap(readJson(path.join(folder, n))); if (s) merged = mergeSnapshots(merged, s, { now: Date.now() }).snapshot; }
    return merged;
  }
  function save(s) {
    const out = Object.assign({}, s, { format: "trellis-sync", version: 1, deviceId, deviceName: `MCP helper (${os.hostname()})`, savedAt: Date.now() });
    const target = file || path.join(folder, ownName);
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(out), { mode: 0o600 }); fs.renameSync(tmp, target);
  }
  const mutate = fn => { const s = load(); const r = fn(s, new Date()); s.savedAt = Date.now(); save(s); return r; };
  return {
    describe: file ? `file ${file}` : `folder ${folder}`,
    async listTasks(a) { const s = load(); return T.listTasks(s, { query: a.query || "", status: a.status || null, all: !!a.includeDone, projectId: a.projectId === undefined ? undefined : a.projectId || null }); },
    async getTask(id) { return T.getTask(load(), id); },
    async listProjects() { const s = load(); const live = T.listTasks(s, {}); return T.listProjects(s).map(p => ({ id: p.id, name: p.name, status: p.status, openTasks: live.filter(t => t.projectId === p.id).length })); },
    async search(q, limit) { const s = load(); return { tasks: T.listTasks(s, { query: q, all: true }).slice(0, limit).map(brief), projects: T.listProjects(s, { query: q }).slice(0, limit).map(p => ({ id: p.id, name: p.name, status: p.status })) }; },
    async addTask(a) {
      return mutate((s, now) => {
        let fields, explicit;
        if (typeof a.input === "string" && a.input.trim()) ({ fields, explicitStatus: explicit } = T.fieldsFromQuickAdd(s, a.input, now));
        else { if (typeof a.title !== "string" || !a.title.trim()) throw new T.HttpError(400, "send title or input"); fields = { title: a.title.trim() }; }
        const extra = T.cleanTaskFields(Object.fromEntries(Object.entries(a).filter(([k]) => !["input", "title"].includes(k))), { allowTitle: false });
        return T.createTask(s, Object.assign(fields, extra), now, { explicitStatus: !!explicit || "status" in extra, by: "mcp" });
      });
    },
    async completeTask(id, ver) { return mutate((s, now) => { T.checkVersion(T.getTask(s, id), ver); return T.completeTask(s, id, now); }); },
    async archiveTask(id, ver) { return mutate((s, now) => { T.checkVersion(T.getTask(s, id), ver); return T.archiveTask(s, id, now); }); },
    async reopenTask(id, status, ver) { return mutate((s, now) => { const t = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null; if (t) T.checkVersion(t, ver); return T.reopenTask(s, id, status, now).task; }); },
    async restoreTask(id) { return mutate((s, now) => T.restoreTask(s, id, now).task); },
    async listPeople(deleted) { return T.listPeople(load(), { deleted }); },
    async updateTask(id, fields) { return mutate((s, now) => T.patchTask(s, id, fields, now).task); },
    async deleteTask(id) { return mutate((s, now) => T.deleteTask(s, id, now)); },
  };
}
function cloudBackend({ url, token, fetchImpl = fetch }) {
  const base = url.replace(/\/+$/, "");
  async function api(method, p, body, extra) {
    const r = await fetchImpl(base + p, { method, headers: Object.assign({ Authorization: `Bearer ${token}` }, body ? { "Content-Type": "application/json" } : {}, extra || {}), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new T.HttpError(r.status, (j && j.error) || `HTTP ${r.status}`);
    return j;
  }
  const qs = o => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return {
    describe: `server ${base}`,
    async listTasks(a) { return (await api("GET", `/v1/tasks?${qs({ status: a.status, projectId: a.projectId, query: a.query, all: a.includeDone ? 1 : null, limit: 1000 })}`)).tasks; },
    async getTask(id) { return api("GET", `/v1/tasks/${encodeURIComponent(id)}`); },
    async listProjects() { const [p, t] = await Promise.all([api("GET", "/v1/projects?limit=1000"), api("GET", "/v1/tasks?limit=1000")]); return p.projects.map(x => ({ id: x.id, name: x.name, status: x.status, openTasks: t.tasks.filter(y => y.projectId === x.id).length })); },
    async search(q, limit) { const r = await api("GET", `/v1/search?${qs({ query: q, limit })}`); return { tasks: r.tasks.map(brief), projects: r.projects.map(p => ({ id: p.id, name: p.name, status: p.status })) }; },
    async addTask(a) { const props = Object.fromEntries(Object.entries(a).filter(([k]) => !["input", "title"].includes(k))); return api("POST", "/v1/tasks", typeof a.input === "string" && a.input.trim() ? { input: a.input, props } : { title: a.title, props }); },
    async completeTask(id, ver) { return api("POST", `/v1/tasks/${encodeURIComponent(id)}/complete`, null, ver ? { "If-Match": ver } : null); },
    async archiveTask(id, ver) { return api("POST", `/v1/tasks/${encodeURIComponent(id)}/archive`, null, ver ? { "If-Match": ver } : null); },
    async reopenTask(id, status, ver) { return api("POST", `/v1/tasks/${encodeURIComponent(id)}/reopen`, status ? { status } : {}, ver ? { "If-Match": ver } : null); },
    async restoreTask(id) { return api("POST", `/v1/tasks/${encodeURIComponent(id)}/restore`); },
    async listPeople(deleted) { return (await api("GET", `/v1/people${deleted ? "?deleted=1" : ""}`)).people; },
    async updateTask(id, fields) { return api("PATCH", `/v1/tasks/${encodeURIComponent(id)}`, fields); },
    async deleteTask(id) { return (await api("DELETE", `/v1/tasks/${encodeURIComponent(id)}`)).task; },
  };
}

/* ---------- JSON-RPC ---------- */
function createServer(backend, { write = false } = {}) {
  const tools = write ? READ_TOOLS.concat(WRITE_TOOLS) : READ_TOOLS.slice();
  const ok = obj => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 1) }], structuredContent: Array.isArray(obj) ? { items: obj } : obj, isError: false });
  const fail = msg => ({ content: [{ type: "text", text: msg }], isError: true });
  async function call(name, a) {
    a = a && typeof a === "object" ? a : {};
    if (!tools.some(t => t.name === name)) return WRITE_TOOLS.some(t => t.name === name) ? fail("This Trellis MCP helper is read-only. Start it with --write to allow changes.") : null;
    try {
      switch (name) {
        case "trellis_list_tasks": { const l = await backend.listTasks(a); const lim = Math.min(500, Math.max(1, a.limit || 100)); return ok({ total: l.length, tasks: l.slice(0, lim).map(brief) }); }
        case "trellis_get_task": return ok(await backend.getTask(String(a.id || "")));
        case "trellis_list_projects": return ok({ projects: await backend.listProjects() });
        case "trellis_search": return ok(await backend.search(String(a.query || ""), Math.min(200, Math.max(1, a.limit || 50))));
        case "trellis_add_task": return ok({ task: brief(await backend.addTask(a)) });
        case "trellis_complete_task": { const r = await backend.completeTask(String(a.id || ""), typeof a.expectedVersion === "string" ? a.expectedVersion : null); return ok({ task: brief(r.task), next: r.next ? brief(r.next) : null }); }
        case "trellis_archive_task": return ok({ task: brief(await backend.archiveTask(String(a.id || ""), typeof a.expectedVersion === "string" ? a.expectedVersion : null)) });
        case "trellis_reopen_task": return ok({ task: brief(await backend.reopenTask(String(a.id || ""), typeof a.status === "string" ? a.status : null, typeof a.expectedVersion === "string" ? a.expectedVersion : null)) });
        case "trellis_restore_task": return ok({ task: brief(await backend.restoreTask(String(a.id || ""))) });
        case "trellis_list_people": return ok({ people: await backend.listPeople(a.deleted === true) });
        case "trellis_update_task": return ok({ task: brief(await backend.updateTask(String(a.id || ""), a.fields || {})) });
        case "trellis_delete_task": return ok({ task: brief(await backend.deleteTask(String(a.id || ""))) });
      }
    } catch (e) { return fail(e && e.message ? e.message : String(e)); }
    return null;
  }
  async function handle(msg) {
    if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return msg && "id" in msg && !("result" in msg || "error" in msg) ? { jsonrpc: "2.0", id: msg.id ?? null, error: { code: -32600, message: "Invalid Request" } } : null;
    if (!("id" in msg)) return null;
    const { id, method, params = {} } = msg;
    const res = result => ({ jsonrpc: "2.0", id, result });
    switch (method) {
      case "initialize": return res({ protocolVersion: SUPPORTED.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: "trellis-local", title: "Trellis (local)", version: VERSION }, instructions: `Trellis tasks from ${backend.describe}. ${write ? "Changes are allowed." : "Read-only: start with --write to allow changes."}` });
      case "ping": return res({});
      case "tools/list": return res({ tools });
      case "tools/call": { const r = await call(params.name, params.arguments); return r ? res(r) : { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool: ${params.name}` } }; }
      case "resources/list": return res({ resources: [] });
      case "prompts/list": return res({ prompts: [] });
      default: return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
    }
  }
  return { handle, tools };
}

function main() {
  const o = parseArgs(process.argv.slice(2), process.env);
  if (o.help || (!o.url && !o.folder && !o.file)) {
    process.stderr.write("Usage: trellis-mcp (--folder DIR | --file PATH | --url URL --token TOKEN) [--write]\n");
    process.exit(o.help ? 0 : 2);
  }
  if (o.url && !o.token) { process.stderr.write("trellis-mcp: --url needs --token (or TRELLIS_SYNC_TOKEN)\n"); process.exit(2); }
  const backend = o.url ? cloudBackend(o) : localBackend(o);
  const srv = createServer(backend, { write: o.write });
  const rl = readline.createInterface({ input: process.stdin });
  let queue = Promise.resolve();
  rl.on("line", line => {
    if (!line.trim()) return;
    queue = queue.then(async () => {
      let msg; try { msg = safeJsonParse(line, { maxDepth: 64 }); } catch { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); return; }
      const out = Array.isArray(msg) ? (await Promise.all(msg.map(srv.handle))).filter(Boolean) : await srv.handle(msg);
      if (out && (!Array.isArray(out) || out.length)) process.stdout.write(JSON.stringify(out) + "\n");
    });
  });
  rl.on("close", () => { queue.then(() => process.exit(0)); });
}

if (require.main === module) main();
module.exports = { createServer, localBackend, cloudBackend, parseArgs };
