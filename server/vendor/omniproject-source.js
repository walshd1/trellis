/* Vendored from the Trellis app (lib/omniproject-source.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/omniproject-source.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
(api => { if (typeof module === "object" && module) module.exports = api; else globalThis.TrellisOmniSource = api; })((() => {
"use strict";
const WEB_NAME = "OmniProject";
const MAX_PROJECTS = 50;
const enc = encodeURIComponent;
const base = p => String((p && p.baseUrl) || "").trim().replace(/(?<!\/)\/+$/, "").replace(/\/api$/i, "");
const need = (cond, msg) => { if (!cond) throw { code: "tool_error", message: msg }; };
const msOf = v => { if (v == null || v === "") return 0; if (typeof v === "number") return v; const n = Date.parse(String(v)); return Number.isFinite(n) ? n : 0; };
const dayOf = v => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const str = v => (typeof v === "string" ? v : v == null ? "" : String(v));
const list = v => (Array.isArray(v) ? v : v && Array.isArray(v.data) ? v.data : v && Array.isArray(v.items) ? v.items : []);
const norm = s => str(s).trim().toLowerCase();
const httpUrl = v => (typeof v === "string" && /^https?:\/\/\S+$/i.test(v) && v.length <= 2000 ? v : "");
const hdr = p => ({ Accept: "application/json", Authorization: "Bearer " + str(p.token) });
const jsonH = p => Object.assign({ "Content-Type": "application/json" }, hdr(p));
let GXR = null;
const H = (f, url, o) => GXR.http(f, url, o);

const NAMES = { asana: "Asana", "azure-devops": "Azure DevOps", celoxis: "Celoxis", clickup: "ClickUp", dolibarr: "Dolibarr", "dynamics365-fo": "Dynamics 365 F&O",
  "dynamics365-sales": "Dynamics 365 Sales", dynamics365: "Dynamics 365", excel: "Excel", freshservice: "Freshservice", github: "GitHub", gitlab: "GitLab",
  "google-tasks": "Google Tasks", hubspot: "HubSpot", "invoice-ninja": "Invoice Ninja", "jira-service-management": "Jira Service Management", jira: "Jira",
  linear: "Linear", liquidplanner: "LiquidPlanner", "microsoft-todo": "Microsoft To Do", monday: "monday.com", mongodb: "MongoDB", msproject: "Microsoft Project",
  netsuite: "NetSuite", odoo: "Odoo", openproject: "OpenProject", "oracle-fusion-erp": "Oracle Fusion ERP", pipedrive: "Pipedrive", plane: "Plane",
  planview: "Planview", primavera: "Primavera", salesforce: "Salesforce", "sap-s4hana-financials": "SAP S/4HANA Financials", sap: "SAP", servicenow: "ServiceNow",
  smartsheet: "Smartsheet", sql: "SQL", todoist: "Todoist", trello: "Trello", wrike: "Wrike", zendesk: "Zendesk", demo: "Demo data" };
function connectorName(id) {
  const k = norm(id); if (!k) return "";
  return Object.prototype.hasOwnProperty.call(NAMES, k) ? NAMES[k] : str(id).trim().slice(0, 60);
}
const via = id => { const n = connectorName(id); return n && norm(n) !== "omniproject" ? `${n} via ${WEB_NAME}` : WEB_NAME; };

const whoami = p => str(p && p.user).split(/[,;]/).map(norm).filter(Boolean).slice(0, 10);
function mine(assignee, ids, includeUnassigned) {
  const a = norm(assignee);
  if (!a) return !!includeUnassigned;
  return ids.includes(a);
}
const CLOSED = new Set(["done", "closed", "complete", "completed", "resolved", "fixed", "cancelled", "canceled", "wontfix", "rejected", "won't do", "dropped", "abandoned", "wontdo", "trashed", "finished"]);
const closed = s => CLOSED.has(norm(s));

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
function normalizeTask(x, b, tool) {
  if (!x || x.id == null) return null;
  const name = via(tool);
  return { key: `t:${str(x.id)}`, title: str(x.title || "Untitled").slice(0, 500), notes: name, url: httpUrl(x.url) || (b ? `${b}/tasks` : ""), state: closed(x.status) ? "closed" : "open",
    updatedAt: msOf(x.updatedAt || x.completedAt), due: dayOf(x.dueDate), labels: [], priority: 0, list: name, ref: { kind: "task", id: str(x.id), projectId: x.projectId != null ? str(x.projectId) : null } };
}

async function projects(p, o) {
  const all = list((await H(o.fetch, `${base(p)}/api/projects`, { headers: hdr(p) })).json).filter(( x) => x && x.id != null);
  const only = str(p.planId).split(",").map(s => s.trim()).filter(Boolean);
  return (only.length ? all.filter(( x) => only.includes(str(x.id))) : all).slice(0, MAX_PROJECTS);
}
async function catalogue(p, o) {
  need(base(p), "Enter your OmniProject address."); need(p.token, "Paste an OmniProject API token.");
  const ps = await projects(Object.assign({}, p, { planId: "" }), o);
  const by = new Map();
  for (const x of ps) { const id = norm(x.source) || "omniproject"; const c = by.get(id) || { id, name: connectorName(id) || WEB_NAME, projects: 0 }; c.projects++; by.set(id, c); }
  return { connectors: [...by.values()].sort((a, b) => b.projects - a.projects || a.name.localeCompare(b.name)),
    projects: ps.map(( x) => ({ id: str(x.id), name: str(x.name || x.identifier || x.id).slice(0, 200), connector: norm(x.source) || null, via: via(x.source), issues: Number.isInteger(x.issueCount) ? x.issueCount : null })) };
}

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
  const tr = await H(o.fetch, `${b}/api/tasks`, { headers: hdr(p), okStatus: [404, 501] });
  if (tr.ok) {
    const tool = ps.length && ps.every(( x) => norm(x.source) === norm(ps[0].source)) ? ps[0].source : "";
    for (const x of list(tr.json)) if (x && mine(x.assignee, ids, p.includeUnassigned)) { const it = normalizeTask(x, b, tool); if (it) out.push(it); }
  }
  return out;
}

async function setStatus(p, item, o, done) {
  const r = item && item.ref; need(r && r.id, "This task isn't linked to an OmniProject item.");
  const url = r.kind === "task" ? `${base(p)}/api/tasks/${enc(r.id)}` : `${base(p)}/api/projects/${enc(r.projectId)}/issues/${enc(r.id)}`;
  const body = r.kind === "task" ? { status: done ? "done" : "next" } : Object.assign({ status: done ? "done" : "todo", origin: "trellis" }, Number.isInteger(r.version) ? { expectedVersion: r.version } : {});
  try { await H(o.fetch, url, { method: "PATCH", headers: jsonH(p), body: JSON.stringify(body) }); }
  catch ( e) {
    if (e && e.status === 403) throw { code: "read_only", status: 403, message: "OmniProject didn't accept the change: its API tokens are read-only, so the status stays as it is there. Turn off \"Completing the task closes it there\" or ask your OmniProject operator for write access." };
    if (e && e.status === 409) throw { code: "conflict", status: 409, message: "The item changed in OmniProject since the last refresh; it will be refreshed on the next sync." };
    throw e;
  }
}

function installSources(Sources) {
  GXR = Sources; const S = Sources.SOURCES; if (!S || (S.omniproject && !S.omniproject.stub)) return [];
  S.omniproject = { label: "OmniProject items (Jira, ServiceNow, SAP …)", system: "omniproject", webName: WEB_NAME, needsToken: true, needsBase: true, needsUser: true,
    fetch: fetchAll, close: ( p, item, o) => setStatus(p, item, o, true), reopen: ( p, item, o) => setStatus(p, item, o, false) };
  return ["omniproject"];
}

return { installSources, catalogue, normalizeIssue, normalizeTask, connectorName, via, mine, closed, WEB_NAME, NAMES };
})());
