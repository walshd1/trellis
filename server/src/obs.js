"use strict";
/**
 * Request ids, JSON log helpers and optional OTLP/HTTP traces for every Trellis server component (package o-ops; contract:
 * o-contract.md "Observability interface"). Node built-ins only. Docs: docs/OPERATIONS.md "Logs", "Traces".
 *
 * Request ids. Every request gets a fresh random id (16 bytes, base64url), answered in X-Request-Id and written as `rid` on
 * every log line made while the request runs (the logger reads it from the request context, src/security.js
 * requestContext). A client's X-Request-Id is never adopted, whatever proxy sits in front: an id is the server's own. The
 * one exception is a Trellis component that set it itself and proved so (ours(req): in a cluster, a request the routing
 * proxy authenticated with the node token carries the proxy's own id). An id the proxy in front sets is kept only as a
 * separate `upstream_rid` on log lines, and only when the operator says that proxy sets (overwrites) it
 * (TRELLIS_SYNC_UPSTREAM_IDS=1, with TRELLIS_SYNC_TRUST_PROXY; a cluster node: the routing proxy's
 * X-Trellis-Upstream-Id, which it sends only under its own TRELLIS_PROXY_UPSTREAM_IDS=1), and when it has the strict shape
 * UPSTREAM_RE (16–64 characters of [A-Za-z0-9_-]: a hex id, a UUID, base64url). An id is never a library id, token or
 * address.
 *
 * Logger. wrapLogger(logger, {component, onRecord}) adds `rid` (and `component`) to every record and lets the metrics
 * code watch records (job failures, audit failures) without touching the modules that log them. log.js still scrubs.
 *
 * Traces (off by default). With TRELLIS_OTLP_TRACES_URL set (http or https; the OTLP/HTTP JSON traces endpoint, e.g.
 * http://otel-collector:4318/v1/traces) one server span per request is exported, sampled at TRELLIS_OTLP_TRACES_SAMPLE
 * (0–1, default 0.1). Span attributes are only the method, the route group (never the path), the status code and the
 * component: no payloads, ids, tokens, addresses or user agents. An incoming W3C traceparent (and so its sampling flag) is
 * continued only under the same opt-in as the upstream id (or from the cluster's own routing proxy); otherwise every span
 * starts a new trace. Spans are queued (at most 2048, the rest dropped) and posted every 5 s with a 5 s timeout; a failed
 * export is dropped and logged once a minute at most. TRELLIS_OTLP_TRACES_AUTH_FILE: a file whose content is sent as the
 * Authorization header (for a collector that wants one).
 *
 * API: {requestId, upstreamId, wrapLogger, createTracer, createHttpObserver, codeClass, RID_RE, UPSTREAM_RE}.
 * Tests: server/test/observability.test.js.
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const { requestContext } = require("./security");

const RID_RE = /^[A-Za-z0-9._:-]{8,128}$/;
const UPSTREAM_RE = /^[A-Za-z0-9_-]{16,64}$/; // an upstream proxy's request id: hex, a UUID or base64url, nothing else
const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;

/** The request id for req: a fresh random one, or (ours: a Trellis routing proxy that proved it with the node token set
 *  it) the incoming X-Request-Id when well-formed. */
function requestId(req, ours) {
  const h = req.headers["x-request-id"];
  if (ours && typeof h === "string" && RID_RE.test(h)) return h;
  return crypto.randomBytes(16).toString("base64url");
}
/** The id the proxy in front gave req (header name: x-request-id, or a cluster node's x-trellis-upstream-id) when it has
 *  the strict upstream shape, else null. Only called under the operator's opt-in (see the header). */
function upstreamId(req, name = "x-request-id") {
  const h = req.headers[name];
  return typeof h === "string" && UPSTREAM_RE.test(h) ? h : null;
}
/** "2xx" … "5xx" for a status code ("other" outside 100–599). */
const codeClass = s => (s >= 100 && s < 600 ? Math.floor(s / 100) + "xx" : "other");

/**
 * Wrap a logger ({debug, info, warn, error}) so each record carries `rid` (from the request context) and, when given,
 * `component`; onRecord(level, msg, fields) sees every record first (errors in it are ignored).
 * @param {any} logger @param {{component?: string, onRecord?: Function}} [o]
 */
function wrapLogger(logger, o = {}) {
  const watchers = o.onRecord ? [o.onRecord] : [];
  const out = {};
  for (const lvl of ["debug", "info", "warn", "error"]) {
    out[lvl] = (msg, fields) => {
      for (const w of watchers) { try { w(lvl, msg, fields || {}); } catch (e) { /* never fail a log call */ } }
      const c = requestContext.getStore();
      const extra = {};
      if (o.component) extra.component = o.component;
      if (c && c.rid && !(fields && fields.rid)) extra.rid = c.rid;
      if (c && c.urid && !(fields && fields.upstream_rid)) extra.upstream_rid = c.urid;
      return logger[lvl](msg, Object.keys(extra).length ? Object.assign(extra, fields || {}) : fields);
    };
  }
  /** Add another watcher (the metrics code registers after the logger exists). */
  out.watch = fn => { if (typeof fn === "function") watchers.push(fn); };
  return out;
}

/**
 * The OTLP/HTTP trace exporter, or a no-op when TRELLIS_OTLP_TRACES_URL is unset. → {enabled, start(req, continueTrace) →
 * span | null, end(span, {group, status}), flush() → Promise, stop() → Promise}.
 * @param {{env?: object, logger?: any, component?: string, version?: string, fetchImpl?: typeof fetch, random?: () => number}} [o]
 */
function createTracer(o = {}) {
  const env = o.env || process.env;
  const url = env.TRELLIS_OTLP_TRACES_URL || "";
  const noop = { enabled: false, start: () => null, end: () => {}, flush: async () => {}, stop: async () => {} };
  if (!url) return noop;
  let u; try { u = new URL(url); } catch (e) { throw new Error("TRELLIS_OTLP_TRACES_URL is not a URL"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("TRELLIS_OTLP_TRACES_URL must be http or https");
  if (u.username || u.password) throw new Error("TRELLIS_OTLP_TRACES_URL must not carry credentials; use TRELLIS_OTLP_TRACES_AUTH_FILE");
  const sample = env.TRELLIS_OTLP_TRACES_SAMPLE === undefined ? 0.1 : Math.min(1, Math.max(0, Number(env.TRELLIS_OTLP_TRACES_SAMPLE) || 0));
  const auth = env.TRELLIS_OTLP_TRACES_AUTH_FILE ? fs.readFileSync(env.TRELLIS_OTLP_TRACES_AUTH_FILE, "utf8").trim() : null;
  const fetchImpl = o.fetchImpl || fetch;
  const random = o.random || Math.random;
  const MAX = 2048;
  let queue = [], lastWarn = 0, timer = null;
  const resource = { attributes: [kv("service.name", "trellis-" + (o.component || "node")), kv("service.version", o.version || "unknown")] };

  /** Begin a server span for req (null when not sampled); cont: continue the incoming traceparent (see the header). */
  function start(req, cont) {
    const tp = cont ? TRACEPARENT_RE.exec(String(req.headers.traceparent || "")) : null;
    const sampled = tp ? (parseInt(tp[3], 16) & 1) === 1 : random() < sample;
    if (!sampled) return null;
    return { traceId: tp ? tp[1] : crypto.randomBytes(16).toString("hex"), parent: tp ? tp[2] : "", spanId: crypto.randomBytes(8).toString("hex"), t0: process.hrtime.bigint(), wall: BigInt(Date.now()) * 1000000n, method: methodOf(req.method) };
  }
  /** Finish a span with its route group and status, and queue it. */
  function end(span, { group, status }) {
    if (!span) return;
    const dur = process.hrtime.bigint() - span.t0;
    if (queue.length >= MAX) return;
    queue.push({
      traceId: span.traceId, spanId: span.spanId, parentSpanId: span.parent || undefined, name: `${span.method} ${group}`, kind: 2,
      startTimeUnixNano: String(span.wall), endTimeUnixNano: String(span.wall + dur),
      attributes: [kv("http.request.method", span.method), kv("http.route", String(group)), { key: "http.response.status_code", value: { intValue: String(status) } }],
      status: { code: status >= 500 ? 2 : 0 },
    });
    if (!timer) { timer = setTimeout(() => { timer = null; flush().catch(() => {}); }, 5000); if (timer.unref) timer.unref(); }
  }
  /** Post the queued spans (OTLP/HTTP JSON); failures drop them. */
  async function flush() {
    if (!queue.length) return;
    const spans = queue; queue = [];
    const body = JSON.stringify({ resourceSpans: [{ resource, scopeSpans: [{ scope: { name: "trellis" }, spans }] }] });
    try {
      const r = await fetchImpl(url, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, auth ? { Authorization: auth } : {}), body, signal: AbortSignal.timeout(5000), redirect: "error" });
      if (!r.ok) throw new Error("HTTP " + r.status);
    } catch (e) {
      if (o.logger && Date.now() - lastWarn > 60000) { lastWarn = Date.now(); o.logger.warn("trace export failed", { err: String(e && e.message).slice(0, 200), dropped: spans.length }); }
    }
  }
  async function stop() { clearTimeout(timer); timer = null; await flush(); }
  return { enabled: true, start, end, flush, stop };
}
/** An OTLP string attribute. */
function kv(key, v) { return { key, value: { stringValue: String(v) } }; }
const METHODS = ["GET", "HEAD", "PUT", "POST", "PATCH", "DELETE", "OPTIONS", "PROPFIND", "PROPPATCH", "REPORT", "MKCALENDAR", "MKCOL"];
/** The request method, or "OTHER" for anything outside the known list. */
const methodOf = m => (METHODS.includes(m) ? m : "OTHER");

/**
 * The per-request hook of a server: request id, in-flight and finish callbacks, a trace span.
 * → {observe(req, res) → rid, inFlight()}; req.rid and req.upstreamRid (or null) are set. o.ours(req) → bool: the request
 * comes from the cluster's own routing proxy (its X-Request-Id is adopted; default: req.trustRid === true, which app.js
 * sets); o.upstream(req) → bool: the operator's opt-in that the proxy in front sets the upstream id and trace context
 * (default: req.trustUpstream === true, which app.js sets). o.classify(req) → route group; o.onFinish({req, group,
 * status, seconds, aborted}) records metrics.
 * @param {{ours?: (req: any) => boolean, upstream?: (req: any) => boolean, classify?: (req: any) => string, onFinish?: Function, tracer?: any}} [o]
 */
function createHttpObserver(o = {}) {
  const ours = o.ours || (req => req.trustRid === true); // app.js sets req.trustRid (the cluster's node-token check)
  const upstream = o.upstream || (req => req.trustUpstream === true); // app.js sets req.trustUpstream (TRELLIS_SYNC_UPSTREAM_IDS)
  const classify = o.classify || (() => "other");
  const tracer = o.tracer || null;
  let inFlight = 0;
  function observe(req, res) {
    const mine = !!ours(req), up = !!upstream(req);
    const rid = requestId(req, mine);
    req.rid = rid;
    // the proxy in front's own id: a cluster node takes the routing proxy's X-Trellis-Upstream-Id (sent only under its opt-in)
    req.upstreamRid = mine ? upstreamId(req, "x-trellis-upstream-id") : up ? upstreamId(req) : null;
    try { res.setHeader("X-Request-Id", rid); } catch (e) { /* headers already sent */ }
    const span = tracer ? tracer.start(req, mine || up) : null;
    const t0 = process.hrtime.bigint();
    inFlight++;
    let done = false;
    const finish = aborted => {
      if (done) return; done = true; inFlight--;
      const group = classify(req);
      const status = aborted && !res.headersSent ? 499 : res.statusCode;
      const seconds = Number(process.hrtime.bigint() - t0) / 1e9;
      if (tracer) tracer.end(span, { group, status });
      if (o.onFinish) { try { o.onFinish({ req, group, status, seconds, aborted }); } catch (e) { /* metrics never fail a request */ } }
    };
    res.on("finish", () => finish(false));
    res.on("close", () => finish(!res.writableFinished));
    return rid;
  }
  return { observe, inFlight: () => inFlight };
}

module.exports = { requestId, upstreamId, wrapLogger, createTracer, createHttpObserver, codeClass, RID_RE, UPSTREAM_RE };
