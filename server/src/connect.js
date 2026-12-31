"use strict";
/**
 * The generic, sanitised connect endpoint: one way for an outside service ("provider") to create and update Trellis
 * records, declared by a manifest (src/connect-providers.js) instead of new code per service. server/README.md
 * "Connecting a new provider"; docs/SECURITY-MODEL.md "Connect endpoint". Node built-ins only.
 *
 *   POST /v1/connect/:provider/:operation   the call (public route: the connection's token is the credential)
 *   GET  /v1/connect/openapi.json           an OpenAPI 3.1 description of the calls, per provider and operation
 *   GET|PUT /v1/connectors                  the library's switch (off by default) and what is there (library token only)
 *   GET|POST /v1/connectors/connections, DELETE /v1/connectors/connections/:id, POST …/:id/rotate
 *
 * A call passes, in order:
 *   1. the inbound gate (src/inbound.js head): path, provider and operation patterns, headers, JSON content type, size;
 *   2. the provider (404 unknown), the throttle of failed sign-ins and the connection token (secret kind "connect",
 *      kept as SHA-256, scope connect:<provider>, an expiry always, revocable). A token for another provider is 403. The
 *      library must have connect turned on (403 connect_disabled);
 *   3. the connection's rate limit (the manifest's, per connection);
 *   4. the body, read once (at most 64 KB), then the HMAC-SHA256 signature when the connection has a signing secret or the
 *      manifest needs one: X-Trellis-Timestamp (Unix seconds, within ±5 minutes), X-Trellis-Nonce (single use for 10
 *      minutes per connection), X-Trellis-Signature "sha256=<hex>" over "<ts>.<nonce>.<METHOD>.<path>.<body>";
 *   5. JSON parsing with the gate's generic checks, then the operation's exact input schema (unknown keys refused);
 *   6. Idempotency-Key (the first answer is replayed to the same connection for 24 hours; another body: 422);
 *   7. the operation, on records this connection created (task.ext.connection), unless the manifest says "project" and
 *      the connection is limited to projects: then within those projects only. New tasks carry activity
 *      by:"connector" and ext {system:"connector", provider, connection}; they land in the connection's first project.
 * Every call and every change to a connection is audited (connect.call, connect.connection.*), without bodies or secrets.
 *
 * createConnect(deps) → {route(req, res, url, ctx), manage(req, res, ctx), registry, openapi()}. Tests: test/connect.test.js, test/http-error-coded.test.js.
 */
const crypto = require("node:crypto");
const path = require("node:path");
const fsp = require("node:fs/promises");
const T = require("./trellis");
const Inbound = require("./inbound");
const { dropTrailingSlash, readBody, send, HttpError } = require("./http-util");
const { createLimiter, requestContext, safeJsonParse } = require("./security");
const { atomicWrite } = require("./store");
const CP = require("./connect-providers");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)

const MAX_BODY = 64 * 1024;
const MAX_CONNECTIONS = 20;
const WINDOW_MS = 5 * 60 * 1000, NONCE_MS = 10 * 60 * 1000, NONCE_MAX = 5000;
const IDEM_RE = /^[\x21-\x7e]{1,255}$/, IDEM_TTL_MS = 24 * 3600 * 1000, IDEM_MAX = 5000, TOUCH_MS = 60000;
const NONCE_RE = /^[A-Za-z0-9_-]{16,128}$/, SIG_RE = /^sha256=([a-f0-9]{64})$/, TS_RE = /^\d{1,12}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const iso = ms => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
const fail = HttpError.coded; // (status, code, message, extra)
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/** The fields of a task a connector gets back (no internal fields). */
const taskOut = t => ({ id: t.id, title: t.title, notes: t.notes || "", status: t.status, priority: t.priority || 0, due: t.due || null, start: t.start || null, tags: t.tags || [], projectId: t.projectId || null, createdAt: iso(t.createdAt), updatedAt: iso(t.updatedAt) });

function createConnect({ store, service, config = {}, clock = () => new Date(), audit = () => {}, providers = [] }) {
  const registry = CP.createRegistry(providers);
  const limiters = new Map(); // "max/windowSec" → limiter (keyed by connection id)
  const nonces = new Map(); // connection id → Map(nonce → expiry ms)
  const idem = new Map(); // "<connection id>|<key>" → {fp, at, status, body} | {pending, fp, at}
  const touched = new Map(); // connection id → last lastUsedAt write
  const now = () => clock().getTime();

  /* ---------- the library's switch (DATA_DIR/<ns>/connect.json; off when absent) ---------- */
  const file = ns => path.join(store.nsDir(ns), "connect.json");
  async function readState(ns) {
    try { const v = safeJsonParse(await fsp.readFile(file(ns), "utf8"), { maxDepth: 4 }); return { enabled: v && v.enabled === true, changedAt: v && typeof v.changedAt === "string" ? v.changedAt : null }; }
    catch (e) { if (e.code === "ENOENT") return { enabled: false, changedAt: null }; throw e; }
  }
  const writeState = (ns, st) => store.withLock(lockKey("connect", ns), async () => { await fsp.mkdir(store.nsDir(ns), { recursive: true, mode: 0o700 }); await atomicWrite(file(ns), JSON.stringify(st)); });

  /* ---------- a connection's effective definition ---------- */
  function definition(e) {
    const p = registry.get(e.provider);
    if (!p) return null;
    if (!p.custom) return p;
    let ops; try { ops = CP.checkOperations(e.custom, "custom"); } catch { return null; } // stored definitions were checked at creation; fail closed if not
    return Object.assign({}, p, { operations: ops });
  }
  function limiterFor(p) {
    const k = p.rate.max + "/" + p.rate.windowSec;
    if (!limiters.has(k)) limiters.set(k, createLimiter(p.rate.windowSec * 1000, p.rate.max, () => now()));
    return limiters.get(k);
  }
  function touch(e) {
    const t = now(), was = touched.get(e.id) || 0;
    if (t - was < TOUCH_MS) return;
    touched.set(e.id, t); if (touched.size > 10000) touched.delete(touched.keys().next().value);
    store.updateSecret(e.ns, "connect", e.id, { lastUsedAt: new Date(t).toISOString() }).catch(() => {});
  }
  /** HMAC check (a fresh timestamp, a nonce not seen before, the signature) → throws 401 / 409. */
  function checkSignature(req, url, e, raw) {
    const ts = String(req.headers["x-trellis-timestamp"] || ""), nonce = String(req.headers["x-trellis-nonce"] || ""), sig = SIG_RE.exec(String(req.headers["x-trellis-signature"] || ""));
    if (!TS_RE.test(ts) || !NONCE_RE.test(nonce) || !sig) throw fail(401, "signature_required", "this connection signs its calls: send X-Trellis-Timestamp, X-Trellis-Nonce and X-Trellis-Signature");
    if (Math.abs(now() - Number(ts) * 1000) > WINDOW_MS) throw fail(401, "signature_stale", "the timestamp is more than 5 minutes off the server's clock");
    const mac = crypto.createHmac("sha256", e.signingSecret).update(`${ts}.${nonce}.${req.method}.${url.pathname}.`).update(raw).digest("hex");
    if (!safeEq(mac, sig[1])) throw fail(401, "signature_invalid", "the signature does not match");
    const seen = nonces.get(e.id) || new Map(); const t = now();
    for (const [n, exp] of seen) if (exp <= t) seen.delete(n);
    if (seen.has(nonce)) throw fail(409, "signature_replayed", "this nonce was already used");
    seen.set(nonce, t + NONCE_MS); if (seen.size > NONCE_MAX) seen.delete(seen.keys().next().value);
    nonces.set(e.id, seen);
  }
  /** Input value + an operation's map → the Trellis fields (only mapped keys; nothing is evaluated). */
  function applyMap(map, input) {
    const out = {};
    for (const [k, m] of Object.entries(map)) {
      const v = Object.hasOwn(m, "const") ? m.const : input[m.from];
      if (v !== undefined) out[k] = Array.isArray(v) ? v.slice() : v;
    }
    return out;
  }
  /** The task an update or comment may touch (own records, or the connection's projects when the manifest says so). */
  function reachable(s, id, e, op) {
    const t = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
    if (!t || t.deletedAt) return null;
    const own = !!(t.ext && t.ext.system === "connector" && t.ext.connection === e.id);
    const projects = Array.isArray(e.projects) ? e.projects : [];
    if (projects.length && !projects.includes(t.projectId)) return null; // a project-limited connection never leaves its projects
    if (own) return t;
    return op.records === "project" && projects.length ? t : null;
  }
  const byConnector = (t, from, provider) => { if (Array.isArray(t.activity)) for (let i = from; i < t.activity.length; i++) t.activity[i] = Object.assign({}, t.activity[i], { by: "connector", provider }); };

  async function run(e, p, name, op, input) {
    if (name === "ping") return { status: 200, body: { ok: true, provider: p.id, connection: e.id, operations: Object.keys(p.operations) } };
    const fields = applyMap(op.map, input);
    if (name === "comment.create") {
      const id = input[op.target];
      return service.mutate(e.ns, (s, n) => {
        const t = reachable(s, id, e, op); if (!t) throw fail(404, "not_found", "no such task for this connection");
        const r = T.addComment(s, t.id, fields.text, n);
        return { status: 201, body: { taskId: t.id, comment: { id: r.comment.id, text: r.comment.text, createdAt: iso(r.comment.at) } } };
      });
    }
    // task fields: checked by the same rules as the REST API, before the library is touched
    const clean = T.cleanTaskFields(fields, { allowTitle: true });
    if (name === "task.create") {
      if (!clean.title || !String(clean.title).trim()) throw fail(400, "input_invalid", "the mapped title is empty", { reason: "required", field: "title" });
      clean.title = String(clean.title).trim();
      return service.mutate(e.ns, (s, n) => {
        const projects = Array.isArray(e.projects) ? e.projects : [];
        if (projects.length) clean.projectId = projects[0];
        if (clean.projectId && !(s.projects && Object.hasOwn(s.projects, clean.projectId) && !s.projects[clean.projectId].deletedAt)) throw fail(409, "project_gone", "the connection's project no longer exists");
        const t = T.createTask(s, clean, n, { explicitStatus: "status" in clean, by: "connector" });
        byConnector(t, 0, p.id);
        t.ext = Object.assign({}, t.ext, { system: "connector", provider: p.id, connection: e.id });
        return { status: 201, body: { task: taskOut(t) } };
      });
    }
    // task.update-own
    const id = input[op.target];
    if (!Object.keys(clean).length) throw fail(400, "input_invalid", "nothing to change", { reason: "required", field: "" });
    return service.mutate(e.ns, (s, n) => {
      const t = reachable(s, id, e, op); if (!t) throw fail(404, "not_found", "no such task for this connection");
      const from = Array.isArray(t.activity) ? t.activity.length : 0;
      const r = T.patchTask(s, t.id, clean, n);
      const task = r && r.task ? r.task : s.tasks[t.id];
      byConnector(task, from, p.id);
      return { status: 200, body: { task: taskOut(task) } };
    });
  }

  /* ---------- POST /v1/connect/:provider/:operation, GET /v1/connect/openapi.json ---------- */
  async function route(req, res, url, { throttled = null, authFailed = null } = {}) {
    const p0 = dropTrailingSlash(url.pathname);
    if (p0 === "/v1/connect/openapi.json" && (req.method === "GET" || req.method === "HEAD")) return send(res, 200, openapi(), { "Cache-Control": "no-store" });
    const m = /^\/v1\/connect\/([^/]+)\/([^/]+)$/.exec(p0);
    if (!m || req.method !== "POST") { req.resume(); throw fail(404, "route_unknown", "not found"); }
    const p = registry.get(m[1]);
    if (!p) { req.resume(); throw fail(404, "provider_unknown", "no such provider on this server"); }
    const name = m[2];
    if (!CP.OPERATIONS.includes(name)) { req.resume(); throw fail(404, "operation_unknown", "no such operation"); }
    if (throttled && throttled()) { req.resume(); throw Object.assign(fail(429, "rate_limited", "too many failed sign-in attempts from this address; try again later"), { headers: { "Retry-After": "60" } }); }
    const bearer = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
    const e = bearer ? await store.lookupSecret(bearer[1]) : null;
    if (!e || e.kind !== "connect") { if (authFailed) authFailed(); req.resume(); throw Object.assign(fail(401, "unauthorized", "send a connection token: Authorization: Bearer <token>"), { headers: { "WWW-Authenticate": 'Bearer realm="trellis-connect"' } }); }
    const c = requestContext.getStore(); if (c) c.actor = "connect:" + e.id;
    const done = (status, result, extra) => audit("connect.call", Object.assign({ ns: e.ns, provider: p.id, operation: name, connection: e.id, status, result }, extra || {}));
    try {
      if (e.expiresAt && Date.parse(e.expiresAt) <= now()) throw fail(401, "token_expired", "this connection token has expired");
      if (e.provider !== p.id) throw fail(403, "provider_mismatch", "this token belongs to another provider's connection");
      if (!(await readState(e.ns)).enabled) throw fail(403, "connect_disabled", "connect is turned off for this library");
      const def = definition(e);
      if (!def) throw fail(403, "connection_invalid", "this connection's definition is not usable; make a new one");
      const op = def.operations[name];
      if (!op) throw fail(400, "operation_not_allowed", "this provider does not allow " + name);
      const lim = limiterFor(def);
      if (lim.hit(e.id) > def.rate.max) throw Object.assign(fail(429, "rate_limited", "too many calls for this connection; slow down"), { headers: { "Retry-After": String(def.rate.windowSec) } });
      touch(e);
      const raw = await readBody(req, MAX_BODY);
      if (e.signingSecret || def.auth.hmac === "required") { if (!e.signingSecret) throw fail(403, "connection_invalid", "this provider needs a signing secret on the connection"); checkSignature(req, url, e, raw); }
      // the operation's exact input: generic checks (depth, prototype keys, control characters), then its schema
      let input;
      try {
        const v = raw.length ? Inbound.parseJson(raw.toString("utf8"), { maxDepth: 8 }) : {};
        if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Inbound.InputError("type", "");
        input = Inbound.check(op.schema, v);
      } catch (err) {
        if (err instanceof Inbound.InputError) throw fail(400, "input_invalid", `invalid input (${err.reason}${err.field ? " at " + err.field : ""})`, { reason: err.reason, field: err.field || undefined });
        throw err;
      }
      // Idempotency-Key: per connection, 24 hours; the same key with another call is 422
      let ik = null;
      if (req.headers["idempotency-key"] !== undefined) {
        const key = String(req.headers["idempotency-key"]);
        if (!IDEM_RE.test(key)) throw fail(400, "invalid_idempotency_key", "Idempotency-Key must be 1 to 255 visible ASCII characters");
        const fp = crypto.createHash("sha256").update(name + "\n").update(raw).digest("hex");
        ik = e.id + "|" + key;
        const t = now(); for (const [k, v] of idem) { if (t - v.at > IDEM_TTL_MS || idem.size > IDEM_MAX) idem.delete(k); else break; }
        const had = idem.get(ik);
        if (had && had.pending) throw fail(409, "idempotency_in_progress", "a call with this Idempotency-Key is still running");
        if (had && had.fp !== fp) throw fail(422, "idempotency_key_reused", "this Idempotency-Key was used for a different call");
        if (had) { done(had.status, "replayed"); return send(res, had.status, had.body, { "Idempotent-Replayed": "true", "Cache-Control": "no-store" }); }
        idem.set(ik, { pending: true, fp, at: t });
      }
      let out;
      try { out = await run(e, def, name, op, input); }
      catch (err) { if (ik) idem.delete(ik); throw err; }
      if (ik) idem.set(ik, { fp: idem.get(ik).fp, at: now(), status: out.status, body: out.body });
      done(out.status, "ok");
      return send(res, out.status, out.body, { "Cache-Control": "no-store" });
    } catch (err) {
      req.resume();
      done(err && err.status || 500, "fail", { code: err && err.extra && err.extra.code || undefined });
      throw err;
    }
  }

  /* ---------- the library's management routes (library token only) ---------- */
  function view(e) {
    const expired = !!(e.expiresAt && Date.parse(e.expiresAt) <= now());
    return { id: e.id, label: e.label, provider: e.provider, scope: "connect:" + e.provider, projects: e.projects || [], expiresAt: e.expiresAt, expired, signing: !!e.signingSecret, createdAt: e.createdAt, lastUsedAt: e.lastUsedAt || null, rotatedAt: e.rekeyedAt || null, custom: e.custom || undefined };
  }
  async function connections(ns) { await store.loadSecrets(); return store.secretsOf(ns, "connect").map(([, e]) => view(e)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))); }
  const providerView = p => ({ id: p.id, name: p.name, description: p.description, custom: p.custom, hmac: p.auth.hmac, rate: p.rate, operations: p.operations ? Object.keys(p.operations) : CP.OPERATIONS });
  const newSigning = () => "tsig_" + crypto.randomBytes(32).toString("base64url");

  async function manage(req, res, { seg, M, ns, auth, readJson }) {
    if (auth.kind !== "full") throw fail(403, "forbidden", "connections are managed with the library's own token");
    const target = { target: "connect:" + ns.slice(0, 12) };
    if (seg.length === 1 && (M === "GET" || M === "HEAD")) return send(res, 200, Object.assign(await readState(ns), { providers: [...registry.values()].map(providerView), connections: await connections(ns) }));
    if (seg.length === 1 && M === "PUT") {
      const b = await readJson(req, 1024);
      if (typeof b.enabled !== "boolean") throw fail(400, "input_invalid", "send {enabled: true | false}", { reason: "required", field: "enabled" });
      const st = { enabled: b.enabled, changedAt: new Date(now()).toISOString() };
      await writeState(ns, st);
      audit(b.enabled ? "connect.enable" : "connect.disable", Object.assign({ ns }, target));
      return send(res, 200, st);
    }
    if (seg[1] !== "connections") throw fail(404, "route_unknown", "not found");
    if (seg.length === 2 && (M === "GET" || M === "HEAD")) return send(res, 200, { connections: await connections(ns) });
    if (seg.length === 2 && M === "POST") {
      const b = await readJson(req, MAX_BODY);
      const p = registry.get(b.provider);
      if (!p) throw fail(404, "provider_unknown", "no such provider on this server");
      const label = typeof b.label === "string" ? b.label.trim().slice(0, 100) : "";
      if (!label) throw fail(400, "input_invalid", "send a `label`", { reason: "required", field: "label" });
      let custom;
      if (p.custom) {
        if (b.custom === undefined) throw fail(400, "input_invalid", "a custom connection needs its `custom` definition (operations)", { reason: "required", field: "custom" });
        const def = b.custom && typeof b.custom === "object" && !Array.isArray(b.custom) ? b.custom : null;
        if (!def || Object.keys(def).some(k => k !== "operations")) throw fail(400, "manifest_invalid", "custom: send {operations: {…}}");
        try { CP.checkOperations(def.operations, "custom.operations"); } catch (err) { if (err instanceof CP.ManifestError) throw fail(400, "manifest_invalid", err.message.slice(0, 300)); throw err; }
        custom = def.operations;
      } else if (b.custom !== undefined) throw fail(400, "manifest_invalid", "only the custom provider takes a `custom` definition");
      // an expiry is required (at most a year), as for API tokens
      let exp;
      if (b.expiresAt !== undefined && b.expiresAt !== null) { exp = Date.parse(b.expiresAt); if (!Number.isFinite(exp)) throw fail(400, "input_invalid", "`expiresAt` must be a date", { reason: "type", field: "expiresAt" }); }
      else if (b.expiresInDays !== undefined) exp = now() + Number(b.expiresInDays) * 864e5;
      else throw fail(400, "input_invalid", "a connection needs an expiry: `expiresAt` or `expiresInDays` (1-365)", { reason: "required", field: "expiresAt" });
      if (!(exp > now()) || exp > now() + 366 * 864e5) throw fail(400, "input_invalid", "the expiry must be in the future and within a year", { reason: "range", field: "expiresAt" });
      const projects = [...new Set(Array.isArray(b.projects) ? b.projects : [])];
      if (projects.length) {
        const s = (await store.read(ns)).snapshot;
        for (const id of projects) if (!(s.projects && Object.hasOwn(s.projects, id) && !s.projects[id].deletedAt)) throw fail(400, "input_invalid", "`projects` must list live project ids", { reason: "enum", field: "projects" });
      }
      const signing = b.signing === true || p.auth.hmac === "required";
      if (b.signing === true && p.auth.hmac === "off") throw fail(400, "input_invalid", "this provider does not sign its calls", { reason: "enum", field: "signing" });
      if (b.signing === false && p.auth.hmac === "required") throw fail(400, "input_invalid", "this provider's calls are always signed", { reason: "enum", field: "signing" });
      const signingSecret = signing ? newSigning() : undefined;
      let made;
      try { made = await store.createSecret(ns, "connect", { label, prefix: "tcon_", max: MAX_CONNECTIONS, bytes: 32, extra: Object.assign({ provider: p.id, scope: "connect:" + p.id, projects, expiresAt: new Date(exp).toISOString() }, signingSecret ? { signingSecret } : {}, custom ? { custom } : {}) }); }
      catch (err) { if (err && err.status === 409) throw fail(409, "limit_reached", `at most ${MAX_CONNECTIONS} connections per library`); throw err; }
      audit("connect.connection.create", Object.assign({ ns, provider: p.id, connection: made.entry.id, signing, projects: projects.length }, target));
      return send(res, 201, Object.assign(view(made.entry), { token: made.secret }, signingSecret ? { signingSecret } : {}), { "Cache-Control": "no-store" });
    }
    const id = seg[2];
    if (!id || !UUID_RE.test(id)) throw fail(404, "not_found", "no such connection");
    await store.loadSecrets();
    const hit = store.secretsOf(ns, "connect").find(([, e]) => e.id === id);
    if (!hit) throw fail(404, "not_found", "no such connection");
    if (seg.length === 3 && M === "DELETE") {
      await store.revokeSecret(ns, "connect", id);
      nonces.delete(id); for (const k of idem.keys()) if (k.startsWith(id + "|")) idem.delete(k);
      audit("connect.connection.revoke", Object.assign({ ns, provider: hit[1].provider, connection: id }, target));
      return send(res, 200, { ok: true });
    }
    if (seg.length === 4 && seg[3] === "rotate" && M === "POST") {
      const b = await readJson(req, 1024);
      const p = registry.get(hit[1].provider);
      const token = "tcon_" + crypto.randomBytes(32).toString("base64url");
      if (!(await store.rekeySecret(ns, "connect", id, token))) throw fail(409, "conflict", "the token could not be rotated; try again");
      let signingSecret;
      if (b.signing === true || hit[1].signingSecret) {
        if (p && p.auth.hmac === "off") throw fail(400, "input_invalid", "this provider does not sign its calls", { reason: "enum", field: "signing" });
        signingSecret = newSigning();
        await store.updateSecret(ns, "connect", id, { signingSecret });
      }
      nonces.delete(id);
      audit("connect.connection.rotate", Object.assign({ ns, provider: hit[1].provider, connection: id, signing: !!signingSecret }, target));
      return send(res, 200, Object.assign({ id, token }, signingSecret ? { signingSecret } : {}), { "Cache-Control": "no-store" });
    }
    throw fail(405, "method_not_allowed", "not allowed");
  }

  /* ---------- OpenAPI 3.1: the call, per provider and operation (custom inputs are per connection) ---------- */
  function jsonSchemaOf(fields) {
    const props = {}, required = [];
    for (const [k, f] of Object.entries(fields)) {
      if (f.required) required.push(k);
      props[k] = f.type === "string" ? Object.assign({ type: "string", maxLength: f.max }, f.min ? { minLength: f.min } : {}, f.enum ? { enum: f.enum } : {})
        : f.type === "integer" ? { type: "integer", minimum: f.min, maximum: f.max } : f.type === "number" ? { type: "number", minimum: f.min, maximum: f.max }
          : f.type === "boolean" ? { type: "boolean" } : { type: "array", maxItems: f.maxItems, items: { type: "string", maxLength: f.max } };
    }
    return Object.assign({ type: "object", additionalProperties: false, properties: props }, required.length ? { required } : {});
  }
  function openapi() {
    const schemas = {}, list = [];
    for (const p of registry.values()) {
      if (p.custom) { list.push(p.id + " (custom: each connection defines its operations)"); continue; }
      for (const [name, op] of Object.entries(p.operations)) schemas[`${p.id}.${name}`] = jsonSchemaOf(op.input.fields);
    }
    const err = d => ({ description: d, content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" }, code: { type: "string" }, reason: { type: "string" }, field: { type: "string" } } } } } });
    return {
      openapi: "3.1.0",
      info: { title: "Trellis connect endpoint", version: "1.0.0", description: "A sanitised endpoint for outside services. Off until the library's owner turns it on (PUT /v1/connectors). Each connection has its own token (scope connect:<provider>), an expiry, and optionally an HMAC-SHA256 signing secret. Inputs per provider and operation are in components.schemas as \"<provider>.<operation>\"." },
      servers: [{ url: "/" }],
      paths: {
        "/v1/connect/{provider}/{operation}": {
          post: {
            operationId: "connectCall", summary: "Run one operation of a provider for this connection", security: [{ connection: [] }],
            parameters: [
              { name: "provider", in: "path", required: true, schema: { type: "string", enum: [...registry.keys()] } },
              { name: "operation", in: "path", required: true, schema: { type: "string", enum: CP.OPERATIONS } },
              { name: "Idempotency-Key", in: "header", schema: { type: "string", maxLength: 255 } },
              { name: "X-Trellis-Timestamp", in: "header", schema: { type: "string", pattern: "^\\d{1,12}$" }, description: "Unix seconds; signed connections only" },
              { name: "X-Trellis-Nonce", in: "header", schema: { type: "string", pattern: "^[A-Za-z0-9_-]{16,128}$" } },
              { name: "X-Trellis-Signature", in: "header", schema: { type: "string", pattern: "^sha256=[a-f0-9]{64}$" }, description: "HMAC-SHA256 of \"<ts>.<nonce>.POST.<path>.<body>\" with the signing secret" },
            ],
            requestBody: { required: false, content: { "application/json": { schema: { oneOf: Object.keys(schemas).map(k => ({ $ref: "#/components/schemas/" + k })).concat([{ type: "object", description: "a custom connection's own input" }]) } } } },
            responses: { 200: { description: "Done (ping, task.update-own)" }, 201: { description: "Created (task.create, comment.create)" }, 400: err("Invalid input (reason, field) or an operation the provider does not allow"), 401: err("No, a wrong or an expired token; a missing, stale or invalid signature"), 403: err("Connect turned off, another provider's token"), 404: err("Unknown provider or operation, or a task this connection may not touch"), 409: err("A replayed nonce or an Idempotency-Key still running"), 413: err("Body over 64 KB"), 415: err("Not application/json"), 422: err("An Idempotency-Key reused for another call"), 429: err("The connection's rate limit") },
            "x-providers": list,
          },
        },
      },
      components: { securitySchemes: { connection: { type: "http", scheme: "bearer", description: "A connection token (tcon_…), shown once when the owner makes the connection" } }, schemas },
    };
  }

  return { route, manage, registry, openapi };
}

module.exports = { createConnect };
