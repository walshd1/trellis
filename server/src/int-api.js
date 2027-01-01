"use strict";
/**
 * The public, versioned REST API at /api/v1 (docs/api/README.md; OpenAPI 3.1 in src/int-api-openapi.js, served at
 * /api/v1/openapi.json and copied to docs/api/openapi.json). Off unless TRELLIS_SYNC_PUBLIC_API=1.
 *
 * Auth: Authorization: Bearer <token>. A personal access token (an in-app API token, kind "api" in DATA_DIR/_secrets.json:
 * kept only as its SHA-256, shown once when made, with scopes, an expiry and its last use) or the library's own token (every
 * scope). Fine-grained scopes: SCOPES below; the older read / write tokens of /v1/api-tokens map to the :read / :write
 * scopes (capture-only tokens, shared-space member tokens and device tokens of other libraries get 403). A token limited to
 * some projects sees and changes only those projects and their tasks, and cannot manage webhooks.
 * Every request works inside the token's own library (namespace); ids from another library answer 404.
 *
 * Shape: JSON in and out; errors are RFC 9457 problem details (application/problem+json: type, title, status, detail, code);
 * lists use cursor pagination ({data, next_cursor} and a Link rel="next" header); single resources carry a strong ETag and
 * writes take If-Match (412 on a stale version); POST / PATCH / DELETE take an Idempotency-Key (the first answer is
 * replayed for 24 hours to the same token; the same key with another body is 422); per-token rate limits (the server's
 * per-token limiter plus TRELLIS_SYNC_API_RATE_MAX per window) with RateLimit-* headers; CORS only for the origins in
 * TRELLIS_SYNC_API_CORS_ORIGINS (exact matches; none by default); every write is audited (api.write) without bodies.
 * Webhooks are the server's outgoing webhooks (src/push-hooks.js: HMAC-SHA256 over "<timestamp>.<body>", retries with back-off,
 * delivery log, SSRF-safe delivery, auto-disable after repeated failures) managed per subscription.
 *
 * createPublicApi(deps) → {enabled, route(req, res, url, {authFailed, throttled}) → Promise, touch(entry), ROUTES}. Tests: test/public-api*.test.js.
 */
const crypto = require("node:crypto");
const T = require("./trellis");
const { etagOf } = require("./store");
const { dropTrailingSlash, readBody, send, HttpError } = require("./http-util");
const { createLimiter, requestContext, safeJsonParse } = require("./security");

const SCOPES = ["tasks:read", "tasks:write", "projects:read", "projects:write", "tags:read", "comments:read", "comments:write", "webhooks:manage"];
/** The older /v1/api-tokens scopes → fine-grained scopes. */
const LEGACY = { read: ["tasks:read", "projects:read", "tags:read", "comments:read"], write: ["tasks:write", "projects:write", "comments:write"], capture: [] };
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const IDEM_RE = /^[\x21-\x7e]{1,255}$/;
const IDEM_TTL_MS = 24 * 3600 * 1000, IDEM_MAX = 5000, TOUCH_MS = 60000;
const TASK_IN = ["title", "notes", "status", "priority", "due", "start", "planned", "projectId", "tags", "contexts", "starred", "assignee"];
const PROJECT_IN = ["name", "notes", "status", "color", "due", "favorite"];
const TITLES = { 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 409: "Conflict", 412: "Precondition Failed", 413: "Content Too Large", 415: "Unsupported Media Type", 422: "Unprocessable Content", 428: "Precondition Required", 429: "Too Many Requests", 500: "Internal Server Error", 501: "Not Implemented", 503: "Service Unavailable", 507: "Insufficient Storage" };
const CODES = { 400: "invalid_request", 401: "unauthorized", 403: "forbidden", 404: "not_found", 405: "method_not_allowed", 409: "conflict", 412: "precondition_failed", 413: "payload_too_large", 422: "unprocessable", 429: "rate_limited", 507: "storage_full" };

class Problem extends Error { constructor(status, code, detail, extra) { super(detail); this.status = status; this.code = code; this.extra = extra || null; } }
const iso = ms => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
const pick = (o, keys) => { const out = {}; if (o && typeof o === "object" && !Array.isArray(o)) for (const k of keys) if (Object.hasOwn(o, k)) out[k] = o[k]; return out; };
const truthy = v => v === "1" || v === "true" || v === "yes";

/* ---------- public representations (stable field names; the app's internal fields stay out) ---------- */
function taskOut(t) {
  return { id: t.id, title: t.title, notes: t.notes || "", status: t.status, priority: t.priority || 0, due: t.due || null, start: t.start || null, planned: t.planned || null,
    projectId: t.projectId || null, tags: t.tags || [], contexts: t.contexts || [], starred: !!t.starred, assignee: t.assignee || null,
    commentCount: Array.isArray(t.comments) ? t.comments.length : 0, createdAt: iso(t.createdAt), updatedAt: iso(t.updatedAt), completedAt: iso(t.completedAt), deleted: !!t.deletedAt };
}
function projectOut(p) {
  return { id: p.id, name: p.name, notes: p.notes || "", status: p.status || null, color: p.color || null, due: p.due || null, favorite: !!p.favorite, createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt) };
}
const commentOut = c => ({ id: c.id, text: c.text, createdAt: iso(c.at) });
const projectVersion = p => etagOf(JSON.stringify(p));

/* ---------- cursors: opaque base64url of [createdAt, id] (lists are ordered by both) ---------- */
const encCursor = x => Buffer.from(JSON.stringify([x.createdAt || 0, String(x.id)])).toString("base64url");
function decCursor(c) {
  if (c === undefined || c === "") return null;
  let v = null;
  try { v = safeJsonParse(Buffer.from(String(c), "base64url").toString("utf8")); } catch (e) { v = null; }
  if (!Array.isArray(v) || v.length !== 2 || !Number.isFinite(v[0]) || typeof v[1] !== "string" || String(c).length > 200) throw new Problem(400, "invalid_cursor", "the cursor is not one this API gave out");
  return v;
}
/** One page of a list ordered by (createdAt, id) → {items, next}. */
function page(list, q) {
  const raw = q.limit === undefined ? 50 : Number(q.limit);
  if (!Number.isInteger(raw) || raw < 1 || raw > 200) throw new Problem(400, "invalid_limit", "limit must be a whole number from 1 to 200");
  const cur = decCursor(q.cursor);
  const after = cur ? list.filter(x => (x.createdAt || 0) > cur[0] || ((x.createdAt || 0) === cur[0] && String(x.id) > cur[1])) : list;
  const items = after.slice(0, raw);
  return { items, next: after.length > raw ? encCursor(items[items.length - 1]) : null };
}

/** A request refused before its handler runs: the problem answer, with its headers (route sends it). */
class Refusal extends Error { constructor(status, code, detail, headers = {}) { super(detail); Object.assign(this, { status, code, headers }); } }

function createPublicApi({ store, service, config, clock = () => new Date(), audit = () => {}, authenticate, perToken = null, pushHooks = null }) {
  const enabled = !!config.publicApi;
  const apiRate = createLimiter(config.rateWindowMs || 60000, config.apiRateMax == null ? 600 : config.apiRateMax, () => clock().getTime());
  const touched = new Map(); // token id → last time lastUsedAt was written (at most once a minute per token)
  const idem = new Map(); // "<token key>|<key>" → {fp, at, status, body, headers} or {pending}

  /** Record a token's last use (at most once a minute; the entry is a /v1 or /api/v1 "api" secret). */
  function touch(ns, id) {
    if (!id) return;
    const t = clock().getTime(), was = touched.get(id) || 0;
    if (t - was < TOUCH_MS) return;
    touched.set(id, t);
    if (touched.size > 10000) touched.delete(touched.keys().next().value);
    store.updateSecret(ns, "api", id, { lastUsedAt: new Date(t).toISOString() }).catch(() => {});
  }

  /** The caller: {ns, scopes:Set, kind, id, projects (Set|null), key} | null (no or a bad token) | {refused}. */
  async function who(req) {
    if (!/^Bearer\s+\S+\s*$/i.test(req.headers.authorization || "")) return null;
    const a = await authenticate(req);
    if (!a || a.removed || !a.ns) return null;
    if (a.kind === "full") return { ns: a.ns, kind: "full", id: null, scopes: new Set(SCOPES), projects: null, key: "ns:" + a.ns };
    if (a.kind === "api") {
      const scopes = new Set();
      for (const s of a.scopes || []) for (const x of Object.hasOwn(LEGACY, s) ? LEGACY[s] : SCOPES.includes(s) ? [s] : []) scopes.add(x);
      touch(a.ns, a.id);
      return { ns: a.ns, kind: "api", id: a.id, scopes, projects: a.projects && a.projects.length ? new Set(a.projects) : null, key: "api:" + a.id };
    }
    return { refused: true };
  }

  /* ---------- answers ---------- */
  function problem(res, req, status, code, detail, extra = null, headers = {}) {
    const body = Object.assign({ type: "/api/v1/problems/" + code, title: TITLES[status] || "Error", status, detail: String(detail || TITLES[status] || "error").slice(0, 500), code }, extra || {});
    const c = requestContext.getStore(); if (c && c.rid) body.instance = "urn:trellis:request:" + c.rid;
    send(res, status, JSON.stringify(body), Object.assign({ "Content-Type": "application/problem+json; charset=utf-8", "Cache-Control": "no-store" }, headers));
  }
  /** An error thrown by a handler (Problem, HttpError from src/trellis.js, a 507 from the store) → a problem answer. */
  function fail(res, req, e) {
    if (e instanceof Problem) return problem(res, req, e.status, e.code, e.message, e.extra);
    const status = e && Number.isInteger(e.status) && e.status >= 400 && e.status < 600 ? e.status : 500;
    if (status >= 500 && status !== 507 && status !== 503) return problem(res, req, 500, "internal_error", "something went wrong on the server");
    const msg = e && e.extra && typeof e.extra.message === "string" ? e.extra.message : e && e.message;
    const code = e && e.message === "task_version_conflict" ? "version_conflict" : CODES[status] || "error";
    // the inbound gate's refusals (src/inbound.js) keep their stable reason and field name (never the value)
    const ib = e && e.extra && typeof e.extra.reason === "string" ? { reason: e.extra.reason, field: e.extra.field || undefined, limitBytes: e.extra.limitBytes } : null;
    return problem(res, req, status, code, msg, ib);
  }

  /* ---------- CORS (off unless TRELLIS_SYNC_API_CORS_ORIGINS lists the origin exactly) ---------- */
  function cors(req) {
    const o = req.headers.origin;
    if (!o || !(config.apiCorsOrigins || []).includes(o)) return {};
    return { "Access-Control-Allow-Origin": o, Vary: "Origin", "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, If-Match, If-None-Match, Idempotency-Key",
      "Access-Control-Expose-Headers": "ETag, Link, Retry-After, RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, Idempotent-Replayed", "Access-Control-Max-Age": "600" };
  }

  /* ---------- helpers for handlers ---------- */
  const need = (who, scope) => { if (!who.scopes.has(scope)) throw new Problem(403, "insufficient_scope", `this token needs the ${scope} scope`, { required: scope }); };
  const inLim = (who, pid) => !who.projects || (!!pid && who.projects.has(pid));
  async function snapshotOf(who) { return (await service.getPlain(who.ns)).snapshot; }
  function taskIn(s, who, id) {
    const t = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
    if (!t || t.deletedAt || !inLim(who, t.projectId)) throw new Problem(404, "not_found", "task not found");
    return t;
  }
  function projectIn(s, who, id) {
    const p = s.projects && Object.hasOwn(s.projects, id) ? s.projects[id] : null;
    if (!p || p.deletedAt || !inLim(who, p.id)) throw new Problem(404, "not_found", "project not found");
    return p;
  }
  function checkIfMatch(current, ifMatch) {
    if (ifMatch === undefined || ifMatch === null || ifMatch === "" || String(ifMatch).trim() === "*") return;
    const tags = String(ifMatch).split(",").map(x => x.trim().replace(/^W\//, ""));
    if (!tags.includes(current)) throw new Problem(412, "version_conflict", "the resource changed since you read it (If-Match does not match)", { currentVersion: current });
  }
  async function body(ctx) {
    const ct = String(ctx.req.headers["content-type"] || "").toLowerCase();
    if (!ct.startsWith("application/json") && !ct.startsWith("application/merge-patch+json")) throw new Problem(415, "unsupported_media_type", "send application/json");
    let b = null;
    try { b = safeJsonParse(ctx.raw.toString("utf8")); } catch (e) { throw new Problem(400, "invalid_json", "the body is not valid JSON"); }
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Problem(400, "invalid_request", "send a JSON object");
    return b;
  }
  const listOut = (pg, map, url) => ({ status: 200, body: { data: pg.items.map(map), next_cursor: pg.next }, headers: pg.next ? { Link: `<${url.pathname}?${nextQuery(url, pg.next)}>; rel="next"` } : {} });
  function nextQuery(url, cursor) { const p = new URLSearchParams(url.search); p.set("cursor", cursor); return p.toString(); }
  const one = (status, obj, version) => ({ status, body: obj, headers: version ? { ETag: version } : {} });

  /* ---------- handlers ---------- */
  const H = {};
  H.index = async () => ({ status: 200, body: { name: "Trellis API", version: "v1", openapi: "/api/v1/openapi.json", docs: "https://github.com/walshd1/trellis/blob/main/docs/api/README.md", scopes: SCOPES } });
  H.openapi = async () => ({ status: 200, body: require("./int-api-openapi").spec(), headers: { "Cache-Control": "public, max-age=3600" } });
  H.me = async ({ who }) => {
    let entry = null;
    if (who.id) entry = (await store.listSecrets(who.ns, "api")).find(e => e.id === who.id) || null;
    return { status: 200, body: { kind: who.kind === "full" ? "library" : "personal_access_token", id: who.id, label: entry ? entry.label : null, scopes: [...who.scopes], projects: who.projects ? [...who.projects] : null, expiresAt: entry ? entry.expiresAt || null : null } };
  };

  // tasks
  H.listTasks = async ({ who, q, url }) => {
    need(who, "tasks:read");
    if (q.status && !T.STATUSES.includes(q.status)) throw new Problem(400, "invalid_parameter", "status must be one of " + T.STATUSES.join(", "));
    const s = await snapshotOf(who);
    let list = T.listTasks(s, { query: String(q.q || "").slice(0, 200), status: q.status || null, all: truthy(q.include_done) || !!q.status, projectId: q.projectId === undefined ? undefined : q.projectId || null });
    if (q.tag) { const tag = String(q.tag).toLowerCase().replace(/^#/, ""); list = list.filter(t => (t.tags || []).includes(tag)); }
    if (q.updated_since) { const t0 = Date.parse(q.updated_since); if (!Number.isFinite(t0)) throw new Problem(400, "invalid_parameter", "updated_since must be a date and time"); list = list.filter(t => (t.updatedAt || 0) >= t0); }
    list = list.filter(t => inLim(who, t.projectId));
    return listOut(page(list, q), taskOut, url);
  };
  H.createTask = async ctx => {
    const { who } = ctx; need(who, "tasks:write");
    const b = await body(ctx);
    if (typeof b.title !== "string" || !b.title.trim()) throw new Problem(422, "validation_failed", "title is required", { field: "title" });
    const fields = pick(b, TASK_IN);
    if (who.projects) { if (!fields.projectId) fields.projectId = [...who.projects][0]; else if (!who.projects.has(fields.projectId)) throw new Problem(403, "project_not_allowed", "this token cannot add tasks to that project"); }
    const t = await service.mutate(who.ns, (s, n) => {
      if (fields.projectId) projectIn(s, who, fields.projectId);
      return T.createTask(s, Object.assign({ title: b.title.trim() }, T.cleanTaskFields(fields)), n, { explicitStatus: "status" in fields });
    });
    return one(201, taskOut(t), T.taskVersion(t));
  };
  H.getTask = async ({ who, params }) => { need(who, "tasks:read"); const t = taskIn(await snapshotOf(who), who, params.id); return one(200, taskOut(t), T.taskVersion(t)); };
  H.patchTask = async ctx => {
    const { who, params } = ctx; need(who, "tasks:write");
    const b = await body(ctx); const patch = pick(b, TASK_IN);
    if (!Object.keys(patch).length) throw new Problem(422, "validation_failed", "send at least one of " + TASK_IN.join(", "));
    if (who.projects && "projectId" in patch && !inLim(who, patch.projectId)) throw new Problem(403, "project_not_allowed", "this token cannot move tasks to that project");
    const r = await service.mutate(who.ns, (s, n) => { checkIfMatch(T.taskVersion(taskIn(s, who, params.id)), ctx.ifMatch); return T.patchTask(s, params.id, patch, n); });
    const t = r.task || r; return one(200, taskOut(t), T.taskVersion(t));
  };
  H.deleteTask = async ctx => {
    const { who, params } = ctx; need(who, "tasks:write");
    await service.mutate(who.ns, (s, n) => { checkIfMatch(T.taskVersion(taskIn(s, who, params.id)), ctx.ifMatch); return T.deleteTask(s, params.id, n); });
    return { status: 204, body: null };
  };
  H.completeTask = async ctx => {
    const { who, params } = ctx; need(who, "tasks:write");
    const r = await service.mutate(who.ns, (s, n) => { checkIfMatch(T.taskVersion(taskIn(s, who, params.id)), ctx.ifMatch); return T.completeTask(s, params.id, n); });
    return one(200, Object.assign(taskOut(r.task), { nextTaskId: r.next ? r.next.id : null }), T.taskVersion(r.task));
  };

  // comments
  H.listComments = async ({ who, params, q, url }) => {
    need(who, "comments:read"); const t = taskIn(await snapshotOf(who), who, params.id);
    const list = (Array.isArray(t.comments) ? t.comments : []).filter(c => c && c.id).map(c => Object.assign({ createdAt: c.at || 0 }, c)).sort((a, b) => a.createdAt - b.createdAt || String(a.id).localeCompare(String(b.id)));
    return listOut(page(list, q), commentOut, url);
  };
  H.addComment = async ctx => {
    const { who, params } = ctx; need(who, "comments:write");
    const b = await body(ctx);
    if (typeof b.text !== "string" || !b.text.trim()) throw new Problem(422, "validation_failed", "text is required", { field: "text" });
    const r = await service.mutate(who.ns, (s, n) => { checkIfMatch(T.taskVersion(taskIn(s, who, params.id)), ctx.ifMatch); return T.addComment(s, params.id, b.text, n); });
    return one(201, commentOut(r.comment), T.taskVersion(r.task));
  };
  H.deleteComment = async ctx => {
    const { who, params } = ctx; need(who, "comments:write");
    await service.mutate(who.ns, (s, n) => { checkIfMatch(T.taskVersion(taskIn(s, who, params.id)), ctx.ifMatch); return T.removeComment(s, params.id, params.commentId, n); });
    return { status: 204, body: null };
  };

  // projects (the app's projects: also its lists)
  H.listProjects = async ({ who, q, url }) => {
    need(who, "projects:read");
    const list = T.listProjects(await snapshotOf(who), { query: String(q.q || "").slice(0, 200) }).filter(p => inLim(who, p.id));
    return listOut(page(list, q), projectOut, url);
  };
  H.createProject = async ctx => {
    const { who } = ctx; need(who, "projects:write");
    if (who.projects) throw new Problem(403, "project_not_allowed", "a token limited to some projects cannot create projects");
    const b = await body(ctx);
    if (typeof b.name !== "string" || !b.name.trim()) throw new Problem(422, "validation_failed", "name is required", { field: "name" });
    const p = await service.mutate(who.ns, (s, n) => T.createProject(s, pick(b, PROJECT_IN), n));
    return one(201, projectOut(p), projectVersion(p));
  };
  H.getProject = async ({ who, params }) => { need(who, "projects:read"); const p = projectIn(await snapshotOf(who), who, params.id); return one(200, projectOut(p), projectVersion(p)); };
  H.patchProject = async ctx => {
    const { who, params } = ctx; need(who, "projects:write");
    const b = await body(ctx); const patch = pick(b, PROJECT_IN);
    if (!Object.keys(patch).length) throw new Problem(422, "validation_failed", "send at least one of " + PROJECT_IN.join(", "));
    const p = await service.mutate(who.ns, (s, n) => { checkIfMatch(projectVersion(projectIn(s, who, params.id)), ctx.ifMatch); return T.patchProject(s, params.id, patch, n); });
    return one(200, projectOut(p), projectVersion(p));
  };
  H.deleteProject = async ctx => {
    const { who, params } = ctx; need(who, "projects:write");
    if (who.projects) throw new Problem(403, "project_not_allowed", "a token limited to some projects cannot delete projects");
    await service.mutate(who.ns, (s, n) => { checkIfMatch(projectVersion(projectIn(s, who, params.id)), ctx.ifMatch); return T.deleteProject(s, params.id, n); });
    return { status: 204, body: null };
  };

  // tags (derived from open and finished tasks the token may see)
  H.listTags = async ({ who }) => {
    need(who, "tags:read");
    const counts = new Map();
    for (const t of T.listTasks(await snapshotOf(who), { all: true })) if (inLim(who, t.projectId)) for (const g of t.tags || []) counts.set(g, (counts.get(g) || 0) + 1);
    return { status: 200, body: { data: [...counts].sort((a, b) => a[0].localeCompare(b[0])).map(([name, taskCount]) => ({ name, taskCount })), next_cursor: null } };
  };

  // search
  H.search = async ({ who, q }) => {
    const query = String(q.q || "").trim();
    if (!query || query.length > 200) throw new Problem(400, "invalid_parameter", "q must be 1 to 200 characters");
    if (!who.scopes.has("tasks:read") && !who.scopes.has("projects:read")) throw new Problem(403, "insufficient_scope", "searching needs tasks:read or projects:read", { required: "tasks:read" });
    const s = await snapshotOf(who);
    const tasks = who.scopes.has("tasks:read") ? T.listTasks(s, { query, all: true }).filter(t => inLim(who, t.projectId)).slice(0, 50).map(taskOut) : [];
    const projects = who.scopes.has("projects:read") ? T.listProjects(s, { query }).filter(p => inLim(who, p.id)).slice(0, 50).map(projectOut) : [];
    return { status: 200, body: { query, tasks, projects } };
  };

  // personal access tokens (the library's own token manages them; a token can revoke itself)
  const fullOnly = who => { if (who.kind !== "full") throw new Problem(403, "library_token_required", "only the library's own token (Settings → Sync) manages personal access tokens"); };
  const tokenOut = e => ({ id: e.id, label: e.label, scopes: e.scopes || [], projects: e.projects || [], createdAt: e.createdAt, expiresAt: e.expiresAt || null, lastUsedAt: e.lastUsedAt || null });
  H.listTokens = async ({ who }) => { fullOnly(who); return { status: 200, body: { data: (await store.listSecrets(who.ns, "api")).map(tokenOut), next_cursor: null } }; };
  H.createToken = async ctx => {
    const { who } = ctx; fullOnly(who);
    const b = await body(ctx);
    const label = typeof b.label === "string" ? b.label.trim().slice(0, 100) : "";
    if (!label) throw new Problem(422, "validation_failed", "label is required", { field: "label" });
    const scopes = [...new Set(Array.isArray(b.scopes) ? b.scopes : [])];
    if (!scopes.length || scopes.some(x => !SCOPES.includes(x))) throw new Problem(422, "validation_failed", "scopes must list one or more of " + SCOPES.join(", "), { field: "scopes" });
    const days = b.expires_in_days === undefined ? 90 : Number(b.expires_in_days);
    if (!Number.isInteger(days) || days < 1 || days > 3650) throw new Problem(422, "validation_failed", "expires_in_days must be a whole number from 1 to 3650", { field: "expires_in_days" });
    const expiresAt = new Date(clock().getTime() + days * 864e5).toISOString();
    let made;
    try { made = await store.createSecret(who.ns, "api", { label, prefix: "tpat_", bytes: 32, max: 50, extra: { scopes, projects: [], expiresAt } }); }
    catch (e) { if (e.status === 409) throw new Problem(409, "token_limit", "a library holds at most 50 tokens; revoke one first"); throw e; }
    return { status: 201, body: Object.assign(tokenOut(made.entry), { token: made.secret }), headers: { "Cache-Control": "no-store" } };
  };
  H.deleteToken = async ({ who, params }) => {
    if (!(who.kind === "full" || (who.kind === "api" && who.id === params.id))) throw new Problem(403, "library_token_required", "a token can revoke only itself; use the library's own token for others");
    if (!(await store.revokeSecret(who.ns, "api", params.id))) throw new Problem(404, "not_found", "token not found");
    return { status: 204, body: null };
  };

  // webhooks (src/push-hooks.js outgoing webhooks, one subscription per id)
  const hooksOn = who => { need(who, "webhooks:manage"); if (who.projects) throw new Problem(403, "forbidden", "a token limited to some projects cannot manage webhooks"); if (!pushHooks || !pushHooks.patchHooks) throw new Problem(501, "not_available", "webhooks are not available on this server"); };
  const hookOut = h => ({ id: h.id, url: h.url, events: h.events || pushHooks.EVENTS, active: h.active !== false, label: h.label || null, lastDeliveryAt: iso(h.lastAt), lastStatus: h.lastStatus || null, lastError: h.lastError || null, consecutiveFailures: h.failStreak || 0, disabledAt: iso(h.disabledAt), disabledReason: h.disabledReason || null });
  const hooksOf = async ns => (await pushHooks.load(ns)).hooks.out;
  const keep = list => list.map(h => ({ id: h.id }));
  const hookIn = (b, partial) => {
    const out = {};
    if ("url" in b) { if (typeof b.url !== "string" || !b.url) throw new Problem(422, "validation_failed", "url must be an https address", { field: "url" }); out.url = b.url; }
    else if (!partial) throw new Problem(422, "validation_failed", "url is required", { field: "url" });
    if ("events" in b) { if (!Array.isArray(b.events) || !b.events.length || b.events.some(e => !pushHooks.EVENTS.includes(e))) throw new Problem(422, "validation_failed", "events must list some of " + pushHooks.EVENTS.join(", "), { field: "events" }); out.events = b.events; }
    if ("label" in b) out.label = typeof b.label === "string" ? b.label.slice(0, 80) : null;
    if ("active" in b) out.active = b.active !== false;
    return out;
  };
  async function savingHooks(ns, outgoing) {
    try { return await pushHooks.patchHooks(ns, { outgoing }); }
    catch (e) { if (e instanceof HttpError && e.status === 400) throw new Problem(422, /private network/.test(e.message) ? "unsafe_url" : "validation_failed", e.message, { field: "url" }); throw e; }
  }
  H.listWebhooks = async ({ who }) => { hooksOn(who); return { status: 200, body: { events: pushHooks.EVENTS, data: (await hooksOf(who.ns)).map(hookOut), next_cursor: null } }; };
  H.createWebhook = async ctx => {
    const { who } = ctx; hooksOn(who);
    const fields = hookIn(await body(ctx), false);
    const prev = await hooksOf(who.ns);
    if (prev.length >= 10) throw new Problem(409, "webhook_limit", "a library holds at most 10 webhooks");
    const r = await savingHooks(who.ns, keep(prev).concat([fields]));
    const made = r.c.hooks.out.find(h => !prev.some(p => p.id === h.id));
    return { status: 201, body: Object.assign(hookOut(made), { secret: r.secrets[made.id] }), headers: { "Cache-Control": "no-store" } };
  };
  const hookById = async (who, id) => { const h = (await hooksOf(who.ns)).find(x => x.id === id); if (!h) throw new Problem(404, "not_found", "webhook not found"); return h; };
  H.getWebhook = async ({ who, params }) => { hooksOn(who); return { status: 200, body: hookOut(await hookById(who, params.id)) }; };
  H.patchWebhook = async ctx => {
    const { who, params } = ctx; hooksOn(who);
    const b = await body(ctx); const fields = hookIn(b, true);
    await hookById(who, params.id);
    const prev = await hooksOf(who.ns);
    const r = await savingHooks(who.ns, prev.map(h => (h.id === params.id ? Object.assign({ id: h.id }, fields, b.rotate_secret ? { rotateSecret: true } : {}) : { id: h.id })));
    if (fields.active && pushHooks.resetFailures) await pushHooks.resetFailures(who.ns, params.id);
    const h = (await hooksOf(who.ns)).find(x => x.id === params.id);
    return { status: 200, body: Object.assign(hookOut(h), r.secrets[params.id] ? { secret: r.secrets[params.id] } : {}) };
  };
  H.deleteWebhook = async ({ who, params }) => {
    hooksOn(who); await hookById(who, params.id);
    await savingHooks(who.ns, keep((await hooksOf(who.ns)).filter(h => h.id !== params.id)));
    return { status: 204, body: null };
  };
  H.listDeliveries = async ({ who, params }) => {
    hooksOn(who); await hookById(who, params.id);
    const log = (await pushHooks.load(who.ns)).hooks.log.filter(x => x.hookId === params.id);
    return { status: 200, body: { data: log.map(x => ({ id: x.id, event: x.event, at: iso(x.at), attempt: x.attempt, status: x.status || null, ok: !!x.ok, gaveUp: !!x.gaveUp })), next_cursor: null } };
  };
  H.testWebhook = async ({ who, params }) => { hooksOn(who); await hookById(who, params.id); return { status: 200, body: await pushHooks.testHook(who.ns, params.id) }; };

  /* ---------- the route table (documented one for one in src/int-api-openapi.js; test/public-api-openapi.test.js) ---------- */
  const ROUTES = [
    ["GET", "/", "index", true], ["GET", "/openapi.json", "openapi", true], ["GET", "/me", "me"],
    ["GET", "/tasks", "listTasks"], ["POST", "/tasks", "createTask"], ["GET", "/tasks/{id}", "getTask"], ["PATCH", "/tasks/{id}", "patchTask"], ["DELETE", "/tasks/{id}", "deleteTask"],
    ["POST", "/tasks/{id}/complete", "completeTask"], ["GET", "/tasks/{id}/comments", "listComments"], ["POST", "/tasks/{id}/comments", "addComment"], ["DELETE", "/tasks/{id}/comments/{commentId}", "deleteComment"],
    ["GET", "/projects", "listProjects"], ["POST", "/projects", "createProject"], ["GET", "/projects/{id}", "getProject"], ["PATCH", "/projects/{id}", "patchProject"], ["DELETE", "/projects/{id}", "deleteProject"],
    ["GET", "/tags", "listTags"], ["GET", "/search", "search"],
    ["GET", "/tokens", "listTokens"], ["POST", "/tokens", "createToken"], ["DELETE", "/tokens/{id}", "deleteToken"],
    ["GET", "/webhooks", "listWebhooks"], ["POST", "/webhooks", "createWebhook"], ["GET", "/webhooks/{id}", "getWebhook"], ["PATCH", "/webhooks/{id}", "patchWebhook"], ["DELETE", "/webhooks/{id}", "deleteWebhook"],
    ["GET", "/webhooks/{id}/deliveries", "listDeliveries"], ["POST", "/webhooks/{id}/test", "testWebhook"],
  ].map(([method, path, op, open]) => ({ method, path, op, open: !!open, parts: path === "/" ? [] : path.slice(1).split("/") }));
  /** The route for a method and the path below /api/v1 → {route, params} | {allowed: [methods]} | null. */
  function match(method, sub) {
    const segs = sub === "" || sub === "/" ? [] : sub.replace(/^\/+/, "").split("/");
    const allowed = [];
    for (const r of ROUTES) {
      if (r.parts.length !== segs.length) continue;
      const params = {}; let ok = true;
      r.parts.forEach((p, i) => { if (!ok) return; if (p.startsWith("{")) { if (ID_RE.test(segs[i])) params[p.slice(1, -1)] = segs[i]; else ok = false; } else if (p !== segs[i]) ok = false; });
      if (!ok) continue;
      if (r.method === method || (method === "HEAD" && r.method === "GET")) return { route: r, params };
      allowed.push(r.method);
    }
    return allowed.length ? { allowed } : null;
  }

  /* ---------- idempotency keys (memory, 24 hours, per token) ---------- */
  function idemSweep(t) {
    for (const [k, v] of idem) if (t - v.at > IDEM_TTL_MS) idem.delete(k); else break;
    while (idem.size > IDEM_MAX) idem.delete(idem.keys().next().value);
  }

  /* ---------- entry ---------- */
  const windowSec = () => String(Math.ceil((config.rateWindowMs || 60000) / 1000));
  /** The route a request names → {route, params}; refused with 404, or 405 and Allow. */
  function routeOf(req, url) {
    const sub = dropTrailingSlash(url.pathname.slice("/api/v1".length));
    if (!url.pathname.startsWith("/api/v1") || (sub && !sub.startsWith("/"))) throw new Refusal(404, "not_found", "this API lives under /api/v1");
    const m = match(req.method, sub);
    if (!m) throw new Refusal(404, "not_found", "no such endpoint");
    if (m.allowed) { const allow = [...new Set(m.allowed)].join(", "); throw new Refusal(405, "method_not_allowed", "use " + allow, { Allow: allow }); }
    return m;
  }
  /** The caller of a route that is not open (see who), within its limits: 401 without a valid token, 403 for a kind of
   *  token this API does not take, 429 past a limit. Every handler then checks the scope it needs (need). */
  async function callerOf(req, res, { authFailed, throttled }) {
    if (throttled && throttled()) throw new Refusal(429, "rate_limited", "too many failed sign-in attempts from this address; try again later", { "Retry-After": windowSec() });
    const caller = await who(req);
    if (!caller) { if (authFailed) authFailed(); throw new Refusal(401, "unauthorized", "send a valid token: Authorization: Bearer <token>", { "WWW-Authenticate": 'Bearer realm="trellis-api"' }); }
    if (caller.refused) throw new Refusal(403, "token_not_accepted", "this kind of token cannot use the public API; use a personal access token");
    const c = requestContext.getStore(); if (c) c.actor = caller.id ? "api:" + caller.id : "token:" + caller.ns.slice(0, 12);
    checkRate(res, caller);
    return caller;
  }
  /** Per-token limits: the server's per-token budget, then the public API's own (TRELLIS_SYNC_API_RATE_MAX per window; 0 = off). */
  function checkRate(res, caller) {
    const over = (perToken && perToken.exceeded(caller.key)) || apiRate.exceeded(caller.key);
    const max = config.apiRateMax == null ? 600 : config.apiRateMax;
    if (max) { res.setHeader("RateLimit-Limit", String(max)); res.setHeader("RateLimit-Remaining", String(Math.max(0, max - apiRate.count(caller.key)))); res.setHeader("RateLimit-Reset", windowSec()); }
    if (over) throw new Refusal(429, "rate_limited", "too many requests for this token; slow down", { "Retry-After": windowSec() });
  }
  /** Idempotency-Key: the first answer for (token, key) is stored and replayed; the same key with another request is 422.
   *  → {ik: null} without one, {ik} for a new request (now marked as running), or {had}: the stored answer. */
  function claimKey(req, url, caller, raw) {
    if (!caller || req.headers["idempotency-key"] === undefined) return { ik: null };
    const key = String(req.headers["idempotency-key"]);
    if (!IDEM_RE.test(key)) throw new Refusal(400, "invalid_idempotency_key", "Idempotency-Key must be 1 to 255 visible ASCII characters");
    const fp = crypto.createHash("sha256").update(req.method + " " + url.pathname + url.search + "\n").update(raw).digest("hex");
    const ik = caller.key + "|" + key;
    const t = clock().getTime(); idemSweep(t);
    const had = idem.get(ik);
    if (had && had.pending) throw new Refusal(409, "idempotency_in_progress", "a request with this Idempotency-Key is still running");
    if (had && had.fp !== fp) throw new Refusal(422, "idempotency_key_reused", "this Idempotency-Key was used for a different request");
    if (had) return { had };
    idem.set(ik, { pending: true, fp, at: t });
    return { ik };
  }
  /** Whether If-None-Match names the answer's ETag (a conditional GET on a single resource). */
  const unchanged = (req, etag) => req.method === "GET" && !!etag && !!req.headers["if-none-match"] && String(req.headers["if-none-match"]).split(",").map(x => x.trim().replace(/^W\//, "")).includes(etag);
  /** Run a route's handler and send its answer; a write by a token is audited either way, and its answer kept under ik. */
  async function run(req, res, r, ctx, ik) {
    const caller = ctx.who, written = (status, result) => { if (isWrite(req) && caller) audit("api.write", { ns: caller.ns, method: req.method, route: r.path, status, result }); };
    let out;
    try { out = await H[r.op](ctx); }
    catch (e) {
      if (ik) idem.delete(ik);
      written(e && e.status || 500, "fail");
      return fail(res, req, e);
    }
    const payload = out.body === null || out.body === undefined ? null : JSON.stringify(out.body);
    const headers = Object.assign({ "Cache-Control": "no-store" }, payload !== null ? { "Content-Type": "application/json; charset=utf-8" } : {}, out.headers || {});
    if (ik) idem.set(ik, { fp: idem.get(ik).fp, at: clock().getTime(), status: out.status, body: payload, headers });
    written(out.status, "ok");
    if (unchanged(req, headers.ETag)) return send(res, 304, null, { ETag: headers.ETag, "Cache-Control": "no-store" });
    return send(res, out.status, payload, headers);
  }
  const isWrite = req => req.method === "POST" || req.method === "PATCH" || req.method === "DELETE";
  /** One request, in order: its route, its caller, its body, its idempotency key, its handler. A step refuses by throwing. */
  async function answer(req, res, url, limits) {
    const { route: r, params } = routeOf(req, url);
    const caller = r.open ? null : await callerOf(req, res, limits);
    let raw = Buffer.alloc(0);
    if (isWrite(req)) { try { raw = await readBody(req, config.maxJsonBody || 2 * 1024 * 1024); } catch (e) { return e && e.status === 413 ? problem(res, req, 413, "payload_too_large", "the request body is too large") : fail(res, req, e); } }
    const { ik, had } = isWrite(req) ? claimKey(req, url, caller, raw) : { ik: null };
    if (had) return send(res, had.status, had.body, Object.assign({}, had.headers, { "Idempotent-Replayed": "true" }));
    return run(req, res, r, { req, raw, who: caller, params, q: Object.fromEntries(url.searchParams), url, ifMatch: req.headers["if-match"] }, ik);
  }
  async function route(req, res, url, { authFailed = null, throttled = null } = {}) {
    for (const [k, v] of Object.entries(cors(req))) res.setHeader(k, v);
    if (!enabled) return problem(res, req, 404, "not_found", "the public API is not turned on on this server (TRELLIS_SYNC_PUBLIC_API=1)");
    if (req.method === "OPTIONS") return send(res, 204, null);
    try { return await answer(req, res, url, { authFailed, throttled }); } catch (e) {
      if (e instanceof Refusal) return problem(res, req, e.status, e.code, e.message, null, e.headers);
      throw e;
    }
  }
  return { enabled, route, touch, ROUTES, SCOPES, fail };
}

module.exports = { createPublicApi, SCOPES, LEGACY, Problem, taskOut, projectOut };
