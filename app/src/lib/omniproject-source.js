/* OmniProject as a task source, on the Sources.SOURCES contract of js/integrations/sources.js: fetch(p, o) → items, close /
 * reopen(p, item, o) (status write-back when the source has "Completing the task closes it there" on). Pure UMD module, no
 * DOM: the app loads it on first use (js/integrations/omniproject.js, Settings → OmniProject), the sync server vendors it
 * (server/scripts/vendor.js → vendor/omniproject-source.js) for its SSRF-safe runner (server/src/integrations.js). Every
 * request goes through Sources.http with the fetch the caller passes in o.fetch: nothing here opens a connection of its own.
 *
 * OmniProject (Apache-2.0) is a hub over other project tools (Jira, ServiceNow, SAP, OpenProject …). It keeps no copy of its
 * own: every read goes live to the tool that owns the item. Trellis follows the same "live window" idea here: a linked task
 * holds only what Trellis needs (id, title, status, due date, a link back and the tool's name), never the description or
 * custom fields, and is refreshed on a schedule or when OmniProject's webhook says something changed.
 *
 * Shapes from OmniProject's own code (read-only reference): lib/api-spec/openapi.yaml (Project, Issue, Task, IssueUpdate,
 * ConflictResponse), artifacts/api-server/src/routes/projects.ts (issueEntity: PATCH /api/projects/:projectId/issues/:issueId,
 * contributor+), routes/tasks.ts (GET /api/tasks, PATCH /api/tasks/:taskId, manager+), routes/index.ts requireAuth and
 * lib/api-token.ts (API_TOKENS: Authorization: Bearer or X-API-Key, read-only, GET only, mutations → 403 "API token is
 * read-only"), lib/calendar-feed.ts (an item is "mine" when its assignee equals one of the caller's email / name / sub,
 * case-insensitively), broker/vocabulary.ts (done / cancelled and GTD done / dropped status synonyms) and
 * lib/backend-catalogue/vendors/backends/*.json (the connector ids and names).
 *
 *   fetch   GET /api/projects, then GET /api/projects/{id}/issues for each (at most 50 projects, or only the ids listed in
 *           the source's project filter), and GET /api/tasks (GTD tasks; a hub without task support answers 404 / 501 or
 *           an empty list). Keeps the items assigned to one of the identities in the account field (comma-separated
 *           e-mail, name or user id), and unassigned ones too when "include unassigned" is on.
 *   close   PATCH the issue {status: "done", origin: "trellis", expectedVersion} or the task {status: "done"};
 *   reopen  {status: "todo"} / {status: "next"}. OmniProject's API tokens are read-only today, so a hub answers 403: the
 *           error says so plainly and the change stays in Trellis (docs/integrations/omniproject.md).
 *
 * API: TrellisOmniSource {installSources(Sources) → ["omniproject"], catalogue(p, o) → {connectors, projects}, normalizeIssue,
 * normalizeTask, connectorName, via(id) → "Jira via OmniProject", mine, closed(status), WEB_NAME, NAMES}. Tests: app/test/qc-omniproject.test.js, server/test/omniproject.test.js. */
const WEB_NAME = "OmniProject";
const MAX_PROJECTS = 50;
const enc = encodeURIComponent;
/** @param {any} p */
const base = p => String((p && p.baseUrl) || "").trim().replace(/(?<!\/)\/+$/, "").replace(/\/api$/i, "");
/** @type {(cond: any, msg: string) => asserts cond} */
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const need = (cond, msg) => { if (!cond) throw { code: "tool_error", message: msg }; };
/** @param {any} v */
const msOf = v => { if (v == null || v === "") return 0; if (typeof v === "number") return v; const n = Date.parse(String(v)); return Number.isFinite(n) ? n : 0; };
/** @param {any} v */
const dayOf = v => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
/** @param {any} v */
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const str = v => (typeof v === "string" ? v : v == null ? "" : String(v));
/** @param {any} v */
const list = v => (Array.isArray(v) ? v : v && Array.isArray(v.data) ? v.data : v && Array.isArray(v.items) ? v.items : []);
/** @param {any} s */
const norm = s => str(s).trim().toLowerCase();
/** @param {any} v */
const httpUrl = v => (typeof v === "string" && /^https?:\/\/\S+$/i.test(v) && v.length <= 2000 ? v : "");
/** @param {any} p */
const hdr = p => ({ Accept: "application/json", Authorization: "Bearer " + str(p.token) });
/** @param {any} p */
const jsonH = p => Object.assign({ "Content-Type": "application/json" }, hdr(p));
/** @type {any} */
let GXR = null;
/** @param {any} f @param {string} url @param {any} o */
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const H = (f, url, o) => GXR.http(f, url, o);

/* OmniProject's backend catalogue (lib/backend-catalogue/vendors/backends/*.json): connector id → the tool's short name. */
/** @type {Record<string, string>} */
const NAMES = { asana: "Asana", "azure-devops": "Azure DevOps", celoxis: "Celoxis", clickup: "ClickUp", dolibarr: "Dolibarr", "dynamics365-fo": "Dynamics 365 F&O",
  "dynamics365-sales": "Dynamics 365 Sales", dynamics365: "Dynamics 365", excel: "Excel", freshservice: "Freshservice", github: "GitHub", gitlab: "GitLab",
  "google-tasks": "Google Tasks", hubspot: "HubSpot", "invoice-ninja": "Invoice Ninja", "jira-service-management": "Jira Service Management", jira: "Jira",
  linear: "Linear", liquidplanner: "LiquidPlanner", "microsoft-todo": "Microsoft To Do", monday: "monday.com", mongodb: "MongoDB", msproject: "Microsoft Project",
  netsuite: "NetSuite", odoo: "Odoo", openproject: "OpenProject", "oracle-fusion-erp": "Oracle Fusion ERP", pipedrive: "Pipedrive", plane: "Plane",
  planview: "Planview", primavera: "Primavera", salesforce: "Salesforce", "sap-s4hana-financials": "SAP S/4HANA Financials", sap: "SAP", servicenow: "ServiceNow",
  smartsheet: "Smartsheet", sql: "SQL", todoist: "Todoist", trello: "Trello", wrike: "Wrike", zendesk: "Zendesk", demo: "Demo data" };
/** The tool's name for a connector id ("jira" → "Jira"); an unknown id is shown as given (trimmed), none → "". @param {any} id */
function connectorName(id) {
  const k = norm(id); if (!k) return "";
  return Object.prototype.hasOwnProperty.call(NAMES, k) ? NAMES[k] : str(id).trim().slice(0, 60);
}
/** "Jira via OmniProject" (or just "OmniProject" when the item names no tool). @param {any} id */
const via = id => { const n = connectorName(id); return n && norm(n) !== "omniproject" ? `${n} via ${WEB_NAME}` : WEB_NAME; };

/** The identities in the account field (comma or semicolon separated), lower-cased. @param {any} p */
const whoami = p => str(p && p.user).split(/[,;]/).map(norm).filter(Boolean).slice(0, 10);
/** Whether an item is the user's: its assignee equals one of the identities (lib/calendar-feed.ts's rule), or it has no
 *  assignee and unassigned items are wanted. @param {any} assignee @param {any} ids @param {any} includeUnassigned */
function mine(assignee, ids, includeUnassigned) {
  const a = norm(assignee);
  if (!a) return !!includeUnassigned;
  return ids.includes(a);
}
// broker/vocabulary.ts: work-status and GTD-status synonyms that mean finished
const CLOSED = new Set(["done", "closed", "complete", "completed", "resolved", "fixed", "cancelled", "canceled", "wontfix", "rejected", "won't do", "dropped", "abandoned", "wontdo", "trashed", "finished"]);
/** @param {any} s */
const closed = s => CLOSED.has(norm(s));

/** One Issue row (openapi Issue) → a source item. Only id, title, status, due date and the link are kept. @param {any} x @param {any} b @param {any} project */
function normalizeIssue(x, b, project) {
  if (!x || x.id == null || (x.projectId == null && !(project && project.id != null))) return null;
  const projectId = str(x.projectId != null ? x.projectId : project.id);
  const cf = x.customFields && typeof x.customFields === "object" ? x.customFields : {};
  const tool = str(x.source || (project && project.source));
  const name = via(tool);
  const pname = project && project.name ? str(project.name).slice(0, 120) : "";
  return { key: `i:${projectId}:${str(x.id)}`, title: str(x.title || "Untitled").slice(0, 500), notes: name + (pname ? ` · ${pname}` : ""),
    url: httpUrl(cf.url) || httpUrl(cf.webUrl) || httpUrl(cf.htmlUrl) || (b ? `${b}/projects/${enc(projectId)}` : ""), state: closed(x.status) ? "closed" : "open",
    updatedAt: msOf(x.updatedAt), due: dayOf(x.dueDate), labels: [], priority: 0, list: name,
    ref: { kind: "issue", projectId, id: str(x.id), version: Number.isInteger(x.version) ? x.version : null, tool: tool.slice(0, 60) } };
}
/** One Task row (openapi Task, GTD next-action) → a source item. @param {any} x @param {any} b @param {any} tool */
function normalizeTask(x, b, tool) {
  if (!x || x.id == null) return null;
  const name = via(tool);
  return { key: `t:${str(x.id)}`, title: str(x.title || "Untitled").slice(0, 500), notes: name, url: httpUrl(x.url) || (b ? `${b}/tasks` : ""), state: closed(x.status) ? "closed" : "open",
    updatedAt: msOf(x.updatedAt || x.completedAt), due: dayOf(x.dueDate), labels: [], priority: 0, list: name, ref: { kind: "task", id: str(x.id), projectId: x.projectId != null ? str(x.projectId) : null } };
}

/** The hub's live projects (GET /api/projects), narrowed to the source's project filter (comma-separated ids in planId). @param {any} p @param {any} o */
async function projects(p, o) {
  const all = list((await H(o.fetch, `${base(p)}/api/projects`, { headers: hdr(p) })).json).filter((/** @type {any} */ x) => x && x.id != null);
  const only = str(p.planId).split(",").map(s => s.trim()).filter(Boolean);
  return (only.length ? all.filter((/** @type {any} */ x) => only.includes(str(x.id))) : all).slice(0, MAX_PROJECTS);
}
/** What the hub offers: its connectors (the tools behind its projects, with a project count) and projects. @param {any} p @param {any} o */
async function catalogue(p, o) {
  need(base(p), "Enter your OmniProject address."); need(p.token, "Paste an OmniProject API token.");
  const ps = await projects(Object.assign({}, p, { planId: "" }), o);
  const by = new Map();
  for (const x of ps) { const id = norm(x.source) || "omniproject"; const c = by.get(id) || { id, name: connectorName(id) || WEB_NAME, projects: 0 }; c.projects++; by.set(id, c); }
  return { connectors: [...by.values()].sort((a, b) => b.projects - a.projects || a.name.localeCompare(b.name)),
    projects: ps.map((/** @type {any} */ x) => ({ id: str(x.id), name: str(x.name || x.identifier || x.id).slice(0, 200), connector: norm(x.source) || null, via: via(x.source), issues: Number.isInteger(x.issueCount) ? x.issueCount : null })) };
}

/** @param {any} p @param {any} o */
async function fetchAll(p, o) {
  const b = base(p);
  need(b, "Enter your OmniProject address (for example https://omniproject.example.org).");
  need(p.token, "Paste an OmniProject API token (the operator sets these in API_TOKENS).");
  const ids = whoami(p);
  need(ids.length || p.includeUnassigned, "Enter who you are in OmniProject in the account field: your e-mail address or name as it appears as assignee.");
  const out = []; const ps = await projects(p, o);
  for (const pr of ps) {
    const rows = list((await H(o.fetch, `${b}/api/projects/${enc(str(pr.id))}/issues`, { headers: hdr(p) })).json);
    for (const x of rows) if (x && mine(x.assignee, ids, p.includeUnassigned)) { const it = normalizeIssue(x, b, pr); if (it) out.push(it); }
  }
  // GTD tasks are optional in OmniProject: a hub without them answers 404 / 501 (or an empty list)
  const tr = await H(o.fetch, `${b}/api/tasks`, { headers: hdr(p), okStatus: [404, 501] });
  if (tr.ok) {
    const tool = ps.length && ps.every((/** @type {any} */ x) => norm(x.source) === norm(ps[0].source)) ? ps[0].source : "";
    for (const x of list(tr.json)) if (x && mine(x.assignee, ids, p.includeUnassigned)) { const it = normalizeTask(x, b, tool); if (it) out.push(it); }
  }
  return out;
}

/** Write a status back. A read-only token (OmniProject's API_TOKENS today) is refused with 403: say so plainly. @param {any} p @param {any} item @param {any} o @param {any} done */
async function setStatus(p, item, o, done) {
  const r = item && item.ref; need(r && r.id, "This task isn't linked to an OmniProject item.");
  const url = r.kind === "task" ? `${base(p)}/api/tasks/${enc(r.id)}` : `${base(p)}/api/projects/${enc(r.projectId)}/issues/${enc(r.id)}`;
  const body = r.kind === "task" ? { status: done ? "done" : "next" } : Object.assign({ status: done ? "done" : "todo", origin: "trellis" }, Number.isInteger(r.version) ? { expectedVersion: r.version } : {});
  try { await H(o.fetch, url, { method: "PATCH", headers: jsonH(p), body: JSON.stringify(body) }); }
  catch (/** @type {any} */ e) {
    if (e && e.status === 403) throw { code: "read_only", status: 403, message: "OmniProject didn't accept the change: its API tokens are read-only, so the status stays as it is there. Turn off \"Completing the task closes it there\" or ask your OmniProject operator for write access." };
    if (e && e.status === 409) throw { code: "conflict", status: 409, message: "The item changed in OmniProject since the last refresh; it will be refreshed on the next sync." };
    throw e;
  }
}

/** @param {any} Sources */
function installSources(Sources) {
  GXR = Sources; const S = Sources.SOURCES; if (!S || (S.omniproject && !S.omniproject.stub)) return [];
  S.omniproject = { label: "OmniProject items (Jira, ServiceNow, SAP …)", system: "omniproject", webName: WEB_NAME, needsToken: true, needsBase: true, needsUser: true,
    fetch: fetchAll, close: (/** @type {any} */ p, /** @type {any} */ item, /** @type {any} */ o) => setStatus(p, item, o, true), reopen: (/** @type {any} */ p, /** @type {any} */ item, /** @type {any} */ o) => setStatus(p, item, o, false) };
  return ["omniproject"];
}
export { installSources, catalogue, normalizeIssue, normalizeTask, connectorName, via, mine, closed, WEB_NAME, NAMES };
export default { installSources, catalogue, normalizeIssue, normalizeTask, connectorName, via, mine, closed, WEB_NAME, NAMES };
