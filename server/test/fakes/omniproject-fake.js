"use strict";
/* A local stand-in for an OmniProject gateway (the owner's Apache-2.0 hub), reproducing the shapes and rules in its code:
 *   - auth: API_TOKENS read-only tokens as Authorization: Bearer or X-API-Key; GET only, any other method → 403
 *     {error: "API token is read-only"} (artifacts/api-server/src/routes/index.ts requireAuth, lib/api-token.ts); no token
 *     → 401 {error: "Unauthorized"}. `writeTokens` stands in for a write-capable credential (OmniProject has none for
 *     machine clients today; see docs/integrations/omniproject-connector-spec.md) so the write path can be tested.
 *   - GET /api/projects → Project[] (lib/api-spec/openapi.yaml Project: id, name, identifier, source, issueCount …)
 *   - GET /api/projects/:projectId/issues → Issue[] (id, projectId, title, status, priority, assignee, labels, dueDate,
 *     source, version, createdAt, updatedAt, customFields …)
 *   - PATCH /api/projects/:projectId/issues/:issueId (IssueUpdate; expectedVersion mismatch → 409 {error, current})
 *     (routes/projects.ts issueEntity)
 *   - GET /api/tasks → Task[]; PATCH /api/tasks/:taskId (routes/tasks.ts taskEntity); `noTasks` → 501
 *   - POST /api/notifications/ingest (Bearer NOTIFY_INGEST_SECRET or X-Notify-Secret; body {notification:{id, kind, title,
 *     body, projectId, issueId}, target?}; answer {delivered, connected, bus, dispatch:[{route, channel, audience}], severity})
 *     with the routing of lib/backend-catalogue/assets/notification-routes/*.json (routes/notifications-stream.ts)
 *   - outbound webhooks: deliver(url, secret, event, data) signs like lib/webhooks.ts deliverOne (envelope {event,
 *     deliveredAt, deliveryId, data}; headers X-OmniProject-Event / -Delivery / -Signature: sha256=<hex HMAC>). */
const http = require("node:http");
const crypto = require("node:crypto");

// lib/backend-catalogue/assets/notification-routes/*.json (id, match.kinds, channels, audience, order)
const ROUTES = [
  { id: "critical-incidents", kinds: ["incident", "blocker"], channels: ["pagerduty", "opsgenie", "slack"], audience: { role: "manager" }, order: 10 },
  { id: "assignments", kinds: ["assignment", "mention"], channels: ["email", "slack", "teams"], audience: null, order: 20 },
  { id: "deadlines", kinds: ["due_soon", "overdue"], channels: ["email"], audience: null, order: 30 },
  { id: "digest", kinds: ["digest"], channels: ["email", "slack", "teams"], audience: { role: "manager" }, order: 40 },
];
const SEVERITY = { incident: "critical", blocker: "critical", overdue: "warning", due_soon: "warning" };

function routeNotification(kind) {
  const out = []; const seen = new Set();
  for (const r of ROUTES) { if (!r.kinds.includes(kind)) continue; for (const channel of r.channels) { const k = `${channel}|${r.audience ? r.audience.role : ""}`; if (seen.has(k)) continue; seen.add(k); out.push({ route: r.id, channel, audience: r.audience }); } }
  return out;
}

function startFake({ tokens = ["omni-read-token"], writeTokens = [], ingestSecret = "ingest-secret-123", noTasks = false } = {}) {
  const calls = []; const ingested = [];
  const T0 = "2026-11-15T09:00:00.000Z";
  const st = {
    projects: [
      { id: "ENG", name: "Engineering", identifier: "ENG", description: null, source: "jira", programmeId: null, status: "active", issueCount: 3, completedCount: 1, memberCount: 4, updatedAt: T0 },
      { id: "SUP", name: "Support queue", identifier: "SUP", description: null, source: "servicenow", programmeId: null, status: "active", issueCount: 1, completedCount: 0, memberCount: 2, updatedAt: T0 },
      { id: "FIN", name: "Finance roll-out", identifier: "FIN", description: null, source: "sap", programmeId: "P1", status: "active", issueCount: 1, completedCount: 0, memberCount: 3, updatedAt: T0 },
    ],
    issues: {
      ENG: [
        { id: "ENG-1", projectId: "ENG", title: "Fix login redirect", description: "Secret internal detail that must not be copied", status: "in_progress", priority: "high", assignee: "Alex@Example.org", labels: ["auth"], startDate: null, dueDate: "2026-11-20", source: "jira", version: 3, lastUpdatedBy: "jira", createdAt: T0, updatedAt: T0, customFields: { url: "https://acme.atlassian.net/browse/ENG-1", storyPoints: 5 } },
        { id: "ENG-2", projectId: "ENG", title: "Someone else's bug", description: null, status: "todo", priority: "low", assignee: "sam@example.org", labels: [], dueDate: null, source: "jira", version: 1, createdAt: T0, updatedAt: T0 },
        { id: "ENG-3", projectId: "ENG", title: "Old closed work", description: null, status: "done", priority: "none", assignee: "alex@example.org", labels: [], dueDate: null, source: "jira", version: 7, createdAt: T0, updatedAt: T0 },
      ],
      SUP: [{ id: "INC0012", projectId: "SUP", title: "Printer on floor 3", description: null, status: "todo", priority: "medium", assignee: "Alex Doe", labels: [], dueDate: "2026-11-19", source: "servicenow", version: null, createdAt: T0, updatedAt: T0 }],
      FIN: [{ id: "WBS-7", projectId: "FIN", title: "Approve cost centre mapping", description: null, status: "backlog", priority: "urgent", assignee: null, labels: [], dueDate: "2026-11-30", source: "sap", version: 2, createdAt: T0, updatedAt: T0 }],
    },
    tasks: [
      { id: "tk1", title: "Call the auditor", status: "next", projectId: "FIN", assignee: "alex@example.org", dueDate: "2026-11-21", url: null, updatedAt: T0 },
      { id: "tk2", title: "Not mine", status: "next", projectId: null, assignee: "sam@example.org", dueDate: null },
    ],
  };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const u = new URL(req.url, "http://x"); const P = u.pathname;
      calls.push({ method: req.method, path: P, headers: req.headers, body });
      const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(o === undefined ? "" : JSON.stringify(o)); };
      const jb = () => { try { return JSON.parse(body || "null"); } catch { return null; } };
      if (P === "/api/notifications/ingest" && req.method === "POST") {
        if (!ingestSecret) return json(503, { error: "Notification ingest disabled (set NOTIFY_INGEST_SECRET)" });
        const a = req.headers.authorization || ""; const provided = a.startsWith("Bearer ") ? a.slice(7) : a || req.headers["x-notify-secret"];
        if (provided !== ingestSecret) return json(401, { error: "Invalid ingest secret" });
        const b = jb(); const n = b && b.notification;
        if (!n || typeof n.title !== "string" || !n.title.trim() || n.title.length > 500 || (n.body != null && n.body.length > 10000)) return json(400, { error: "invalid body" });
        if (b.target && b.target.email && (typeof b.target.email !== "string" || b.target.email.length > 320)) return json(400, { error: "invalid target" });
        const kind = n.kind || "info"; ingested.push(b);
        return json(200, { delivered: 0, connected: 0, bus: "memory", dispatch: routeNotification(kind), severity: SEVERITY[kind] || "info" });
      }
      if (!P.startsWith("/api/")) return json(404, { error: "Not found" });
      const a = req.headers.authorization || ""; const tok = req.headers["x-api-key"] || (a.startsWith("Bearer ") ? a.slice(7).trim() : "");
      const write = writeTokens.includes(tok);
      if (!write && !tokens.includes(tok)) return json(401, { error: "Unauthorized" });
      if (req.method !== "GET" && !write) return json(403, { error: "API token is read-only" });
      if (P === "/api/projects" && req.method === "GET") return json(200, st.projects);
      let m = /^\/api\/projects\/([^/]+)\/issues$/.exec(P);
      if (m && req.method === "GET") { const id = decodeURIComponent(m[1]); return st.issues[id] ? json(200, st.issues[id]) : json(404, { error: "Project not found" }); }
      m = /^\/api\/projects\/([^/]+)\/issues\/([^/]+)$/.exec(P);
      if (m && req.method === "PATCH") {
        const x = (st.issues[decodeURIComponent(m[1])] || []).find(i => i.id === decodeURIComponent(m[2])); if (!x) return json(404, { error: "Issue not found" });
        const b = jb() || {};
        if (Number.isInteger(b.expectedVersion) && x.version != null && b.expectedVersion !== x.version) return json(409, { error: "conflict", current: x });
        if (typeof b.status === "string") x.status = b.status;
        x.version = (x.version || 0) + 1; x.lastUpdatedBy = b.origin || "omniproject"; x.updatedAt = new Date(Date.now() + 60000).toISOString();
        return json(200, x);
      }
      if (P === "/api/tasks" && req.method === "GET") return noTasks ? json(501, { error: "this backend does not support tasks" }) : json(200, st.tasks);
      m = /^\/api\/tasks\/([^/]+)$/.exec(P);
      if (m && req.method === "PATCH") { const x = st.tasks.find(t => t.id === decodeURIComponent(m[1])); if (!x) return json(404, { error: "not found" }); const b = jb() || {}; if (b.status) x.status = b.status; x.updatedAt = new Date(Date.now() + 60000).toISOString(); return json(200, x); }
      return json(404, { error: "Not found" });
    });
  });
  /** One outbound webhook delivery, signed as lib/webhooks.ts deliverOne does. → {status, json} */
  async function deliver(url, secret, event, data, { deliveredAt = new Date().toISOString(), deliveryId = crypto.randomUUID(), signWith = secret, raw = null } = {}) {
    const bodyStr = raw || JSON.stringify({ event, deliveredAt, deliveryId, data });
    const headers = { "Content-Type": "application/json", "User-Agent": "OmniProject-Webhook/1", "X-OmniProject-Event": event, "X-OmniProject-Delivery": deliveryId };
    if (signWith) headers["X-OmniProject-Signature"] = "sha256=" + crypto.createHmac("sha256", signWith).update(bodyStr).digest("hex");
    const r = await fetch(url, { method: "POST", headers, body: bodyStr });
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { j = null; }
    return { status: r.status, json: j, deliveryId };
  }
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, st, calls, ingested, deliver, routeNotification, close: () => new Promise(c => server.close(c)) })));
}

/** Slack incoming-webhook stand-in (hooks.slack.com/services/…): records each {text} post. */
function startSlack() {
  const got = [];
  const server = http.createServer((req, res) => { let b = ""; req.on("data", c => (b += c)); req.on("end", () => { got.push({ path: req.url, json: JSON.parse(b || "null") }); res.writeHead(200); res.end("ok"); }); });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, got, close: () => new Promise(c => server.close(c)) })));
}

module.exports = { startFake, startSlack, routeNotification, ROUTES };
