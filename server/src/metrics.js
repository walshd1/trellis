"use strict";
/**
 * Prometheus metrics for every Trellis server component (package o-ops; contract: o-contract.md "Observability interface").
 * Dependency-free: a registry of counters, gauges and histograms, the text exposition format 0.0.4, and the separate
 * /metrics listener. Docs: docs/OPERATIONS.md "Metrics"; alert rules and dashboards: deploy/observability/.
 *
 * Label safety (a metric label must never carry a library id, a token, an IP address or an e-mail address):
 *  - every label is declared with the metric: either a list of allowed values (anything else becomes "other") or
 *    {max: n} for operator-chosen names (node ids, job names), which still pass safeLabelValue;
 *  - safeLabelValue refuses values that look like ids or personal data (16+ hex characters, IPv4 / IPv6 addresses, "@",
 *    20+ letters and digits in a row or a Trellis secret prefix (tapi_ …), anything outside [A-Za-z0-9_.:/-] or longer
 *    than 48 characters) and returns "other";
 *  - each metric has a cardinality cap (maxSeries, default 100): a new series past it is dropped and counted in
 *    trellis_metrics_series_dropped_total{metric}.
 *
 * The /metrics listener (startMetricsServer) is off unless TRELLIS_METRICS=1. It is never the public port: it listens on
 * TRELLIS_METRICS_ADDR (default 127.0.0.1:9464). On a loopback address a token is optional; on any other address
 * TRELLIS_METRICS_TOKEN (or _FILE, at least 16 characters) is required and checked as a bearer token, and starting
 * without one fails (fail closed).
 *
 * Components built elsewhere (proxy, control) expose a synchronous stats() → {name: number | {labelValue: number}};
 * registerStats(registry, statsFn, STATS_SPECS.proxy | .control | .node) maps it to trellis_<name> metrics.
 *
 * API: {createRegistry, safeLabelValue, registerProcessMetrics, registerStats, STATS_SPECS, startMetricsServer,
 *       metricsConfig, CONTENT_TYPE}. Tests: server/test/o-metrics.test.js, o-node-metrics.test.js.
 */
const http = require("node:http");
const fs = require("node:fs");
const crypto = require("node:crypto");
const v8 = require("node:v8");
const { monitorEventLoopDelay, PerformanceObserver, constants: perfConstants } = require("node:perf_hooks");

const CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8";
const NAME_RE = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/;
const LABEL_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const SAFE_VALUE = /^[A-Za-z0-9_.:/-]{0,48}$/;
const HEX_RUN = /[0-9a-fA-F]{16,}/;
const TOKEN_RUN = /[A-Za-z0-9]{20,}|^t[a-z]{2,4}_[A-Za-z0-9_-]{8,}/; // a random token, or a Trellis-issued secret (log.js PREFIXED)
const IPV4 = /(^|[^0-9])\d{1,3}(\.\d{1,3}){3}([^0-9]|$)/;
const IPV6 = /^(?=(?:[^:]*:){2})[0-9a-fA-F:.]*$/; // two colons or more, hex digits, colons and dots only (linear: no overlapping runs)
const DEFAULT_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.3, 0.5, 1, 2.5, 5, 10];

/** A label value fit for a metric, or "other" (see the header: no ids, addresses, e-mails or free text). */
function safeLabelValue(v) {
  const s = String(v === undefined || v === null ? "" : v);
  if (!SAFE_VALUE.test(s) || HEX_RUN.test(s) || TOKEN_RUN.test(s) || IPV4.test(s) || (s.includes(":") && IPV6.test(s))) return "other";
  return s;
}
/** Escape a label value for the text format (backslash, double quote, newline). */
const escValue = s => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
/** Escape a HELP text (backslash, newline). */
const escHelp = s => String(s).replace(/\\/g, "\\\\").replace(/\n/g, "\\n");
/** A sample value in the text format (+Inf, -Inf, NaN spelled the Prometheus way). */
function fmt(n) {
  if (Number.isNaN(n)) return "NaN";
  if (n === Infinity) return "+Inf";
  if (n === -Infinity) return "-Inf";
  return String(n);
}

/**
 * A metrics registry. opts.maxSeries: the default cardinality cap per metric (100). Every metric method takes the label
 * values as an object ({group: "sync_data"}); undeclared labels are ignored, missing ones are "".
 * @param {{maxSeries?: number}} [opts]
 */
function createRegistry(opts = {}) {
  const metrics = new Map();
  const defaultMax = opts.maxSeries > 0 ? opts.maxSeries : 100;
  const collectors = [];
  let dropped = null;

  /** Declare a metric (shared by the three kinds) → its internal record. */
  function declare(type, name, help, o = {}) {
    if (!NAME_RE.test(name)) throw new Error(`bad metric name ${name}`);
    if (metrics.has(name)) throw new Error(`metric ${name} registered twice`);
    const labels = o.labels || {};
    for (const l of Object.keys(labels)) if (!LABEL_RE.test(l) || l.startsWith("__") || l === "le") throw new Error(`bad label name ${l} on ${name}`);
    const m = { type, name, help: help || name, labels, labelNames: Object.keys(labels), series: new Map(), maxSeries: o.maxSeries > 0 ? o.maxSeries : defaultMax, buckets: null, collect: o.collect || null };
    metrics.set(name, m);
    return m;
  }
  /** The checked label values of one observation → [key, values]. */
  function labelValues(m, given) {
    const vals = m.labelNames.map(l => {
      const spec = m.labels[l]; const raw = given && given[l] !== undefined ? String(given[l]) : "";
      if (Array.isArray(spec)) return spec.includes(raw) ? raw : "other";
      return safeLabelValue(raw);
    });
    return [vals.join("\u0001"), vals];
  }
  /** The series of m for these labels, created when under the cap; null (and counted) past it. */
  function series(m, given, init) {
    const [key, vals] = labelValues(m, given);
    let s = m.series.get(key);
    if (!s) {
      if (m.series.size >= m.maxSeries) { if (dropped && m !== dropped) dropped.inc({ metric: m.name }); return null; }
      s = init(vals); m.series.set(key, s);
    }
    return s;
  }
  /** A counter: inc(labels, n ≥ 0); reset() for collectors that set totals at scrape time (set). */
  function counter(name, help, o) {
    const m = declare("counter", name, help, o);
    return {
      inc(l, n = 1) { if (!(n >= 0)) return; const s = series(m, l, vals => ({ vals, v: 0 })); if (s) s.v += n; },
      set(l, v) { const s = series(m, l, vals => ({ vals, v: 0 })); if (s && Number.isFinite(v)) s.v = v; },
      get(l) { const s = m.series.get(labelValues(m, l)[0]); return s ? s.v : 0; },
      reset() { m.series.clear(); },
    };
  }
  /** A gauge: set / inc / dec; reset() drops every series (collectors that rebuild the set). */
  function gauge(name, help, o) {
    const m = declare("gauge", name, help, o);
    return {
      set(l, v) { const s = series(m, l, vals => ({ vals, v: 0 })); if (s) s.v = Number(v); },
      inc(l, n = 1) { const s = series(m, l, vals => ({ vals, v: 0 })); if (s) s.v += n; },
      dec(l, n = 1) { const s = series(m, l, vals => ({ vals, v: 0 })); if (s) s.v -= n; },
      get(l) { const s = m.series.get(labelValues(m, l)[0]); return s ? s.v : 0; },
      reset() { m.series.clear(); },
    };
  }
  /** A histogram with fixed upper bounds (o.buckets, sorted; default DEFAULT_BUCKETS): observe(labels, value). */
  function histogram(name, help, o = {}) {
    const m = declare("histogram", name, help, o);
    m.buckets = (o.buckets || DEFAULT_BUCKETS).slice().sort((a, b) => a - b);
    return {
      observe(l, v) {
        if (!Number.isFinite(v)) return;
        const s = series(m, l, vals => ({ vals, counts: new Array(m.buckets.length).fill(0), sum: 0, count: 0 })); if (!s) return;
        for (let i = 0; i < m.buckets.length; i++) if (v <= m.buckets[i]) { s.counts[i]++; break; }
        s.sum += v; s.count++;
      },
      count(l) { const s = m.series.get(labelValues(m, l)[0]); return s ? s.count : 0; },
    };
  }
  dropped = counter("trellis_metrics_series_dropped_total", "New series dropped because a metric reached its cardinality cap.", { labels: { metric: { max: 200 } }, maxSeries: 200 });
  /** Run fn (sync or async) before every exposition: it sets gauges from live state. */
  const addCollector = fn => { collectors.push(fn); };

  /** The text exposition (format 0.0.4) of every metric, after running the collectors. */
  async function metricsText() {
    for (const c of collectors) { try { await c(); } catch (e) { /* one broken collector never hides the others */ } }
    const out = [];
    for (const m of metrics.values()) {
      if (m.collect) { try { await m.collect(); } catch (e) { /* skip */ } }
      out.push(`# HELP ${m.name} ${escHelp(m.help)}`, `# TYPE ${m.name} ${m.type}`);
      const lbl = (vals, extra) => {
        const parts = m.labelNames.map((l, i) => `${l}="${escValue(vals[i])}"`); if (extra) parts.push(extra);
        return parts.length ? `{${parts.join(",")}}` : "";
      };
      for (const s of m.series.values()) {
        if (m.type !== "histogram") { out.push(`${m.name}${lbl(s.vals)} ${fmt(s.v)}`); continue; }
        let acc = 0;
        m.buckets.forEach((b, i) => { acc += s.counts[i]; out.push(`${m.name}_bucket${lbl(s.vals, `le="${fmt(b)}"`)} ${acc}`); });
        out.push(`${m.name}_bucket${lbl(s.vals, 'le="+Inf"')} ${s.count}`, `${m.name}_sum${lbl(s.vals)} ${fmt(s.sum)}`, `${m.name}_count${lbl(s.vals)} ${s.count}`);
      }
    }
    return out.join("\n") + "\n";
  }
  const names = () => [...metrics.keys()];
  return { counter, gauge, histogram, addCollector, metricsText, names, has: n => metrics.has(n) };
}

/**
 * Process and Node.js runtime metrics on reg: CPU, memory (and its heap / container limits), start time, event-loop delay,
 * GC, the wall clock (trellis_time_seconds) and
 * trellis_build_info{component,version}. → stop() (ends the event-loop monitor and the GC observer).
 * @param {ReturnType<typeof createRegistry>} reg @param {{component: string, version?: string}} o
 */
function registerProcessMetrics(reg, o) {
  const cpu = reg.counter("process_cpu_seconds_total", "User and system CPU time spent, in seconds.");
  const rss = reg.gauge("process_resident_memory_bytes", "Resident memory size in bytes.");
  const start = reg.gauge("process_start_time_seconds", "Start time of the process since the Unix epoch, in seconds.");
  const heap = reg.gauge("nodejs_heap_used_bytes", "V8 heap in use, in bytes.");
  // the ceilings the two memory gauges above run into, so alerts can use ratios instead of fixed sizes: V8's heap limit
  // (--max-old-space-size or its default) and the container / cgroup memory limit (0 when there is none)
  const heapLimit = reg.gauge("nodejs_heap_size_limit_bytes", "V8 heap size limit, in bytes; the process fails with out-of-memory past it.");
  const memLimit = reg.gauge("process_memory_limit_bytes", "Memory limit of the process's container (cgroup), in bytes; 0 when there is none.");
  // the server's wall clock at scrape time: compared with Prometheus' own scrape timestamp, it shows a server clock that
  // drifted (newest-edit-wins merging, sign-in codes, OIDC and TLS all depend on it)
  const clock = reg.gauge("trellis_time_seconds", "The server's wall-clock time when it was scraped, in seconds since the Unix epoch.");
  const lagP99 = reg.gauge("nodejs_eventloop_lag_p99_seconds", "99th percentile of the event-loop delay since the previous scrape, in seconds.");
  const lagMax = reg.gauge("nodejs_eventloop_lag_max_seconds", "Largest event-loop delay since the previous scrape, in seconds.");
  const KINDS = ["minor", "major", "incremental", "weakcb", "other"];
  const gcSec = reg.counter("nodejs_gc_duration_seconds_total", "Time spent in garbage collection, by kind, in seconds.", { labels: { kind: KINDS } });
  const gcRuns = reg.counter("nodejs_gc_runs_total", "Garbage collections, by kind.", { labels: { kind: KINDS } });
  const info = reg.gauge("trellis_build_info", "Always 1; the labels name the component and its version.", { labels: { component: ["node", "proxy", "control"], version: { max: 4 } }, maxSeries: 4 });
  info.set({ component: o.component, version: o.version || "unknown" }, 1);
  start.set({}, Math.round((Date.now() - process.uptime() * 1000) / 1000));
  const loop = monitorEventLoopDelay({ resolution: 20 }); loop.enable();
  const kindOf = k => k === perfConstants.NODE_PERFORMANCE_GC_MINOR ? "minor" : k === perfConstants.NODE_PERFORMANCE_GC_MAJOR ? "major" : k === perfConstants.NODE_PERFORMANCE_GC_INCREMENTAL ? "incremental" : k === perfConstants.NODE_PERFORMANCE_GC_WEAKCB ? "weakcb" : "other";
  let obs = null;
  try {
    obs = new PerformanceObserver(list => { for (const e of list.getEntries()) { const kind = kindOf(e.detail ? e.detail.kind : e.kind); gcRuns.inc({ kind }); gcSec.inc({ kind }, e.duration / 1000); } });
    obs.observe({ entryTypes: ["gc"] });
  } catch (e) { obs = null; }
  reg.addCollector(() => {
    const u = process.cpuUsage(); cpu.set({}, (u.user + u.system) / 1e6);
    const mem = process.memoryUsage(); rss.set({}, mem.rss); heap.set({}, mem.heapUsed);
    heapLimit.set({}, v8.getHeapStatistics().heap_size_limit);
    memLimit.set({}, memoryLimit());
    clock.set({}, Date.now() / 1000);
    lagP99.set({}, loop.percentile(99) / 1e9); lagMax.set({}, loop.max / 1e9); loop.reset();
  });
  return { stop() { loop.disable(); if (obs) obs.disconnect(); } };
}

/**
 * The container memory limit in bytes, 0 when there is none. process.constrainedMemory() reads the cgroup limit (it
 * answers 0, undefined, or a huge "unlimited" value such as 2^63 when there is no limit, depending on the Node version).
 */
function memoryLimit() {
  let n = 0;
  try { n = typeof process.constrainedMemory === "function" ? Number(process.constrainedMemory()) || 0 : 0; } catch (e) { n = 0; }
  return n > 0 && n < 2 ** 52 ? n : 0;
}

/* ---------- component stats() → metrics (contract names; the lead wires proxy and control after merging) ---------- */
/** Per stats name: type, help and, for labelled ones, the label name and its allow-list or cap. */
const STATS_SPECS = {
  proxy: {
    proxy_requests_total: { type: "counter", help: "Requests the proxy forwarded, by node and status class.", label: "node", label2: "code_class" },
    proxy_upstream_errors_total: { type: "counter", help: "Requests the proxy could not forward to a node.", label: "node" },
    proxy_lookup_misses_total: { type: "counter", help: "Secret-index lookups the proxy had to ask the nodes for." },
    proxy_index_entries: { type: "gauge", help: "Entries in the proxy's secret index." },
    proxy_map_version: { type: "gauge", help: "Version of the node map the proxy routes by." },
    proxy_moves_in_progress: { type: "gauge", help: "Libraries being moved between nodes." },
    proxy_move_lag_seconds: { type: "gauge", help: "Replication lag of each library being moved (first 8 hex characters of its namespace hash).", label: "namespace_hash_prefix", max: 16 },
    proxy_sse_connections: { type: "gauge", help: "Open live-update streams through the proxy." },
    proxy_ratelimited_total: { type: "counter", help: "Requests the proxy refused with 429, by reason.", label: "reason", max: 16 },
    proxy_node_ready: { type: "gauge", help: "1 when the node answers /ready with 200, by node.", label: "node" },
  },
  control: {
    control_is_leader: { type: "gauge", help: "1 while this control replica holds the leadership lock." },
    control_lease_renew_failures_total: { type: "counter", help: "Failed renewals of the control node's leadership lock." },
    control_nodes: { type: "gauge", help: "Nodes in the node map, by state.", label: "state", values: ["active", "draining", "down", "other"] },
    control_admin_sessions: { type: "gauge", help: "Open administrator sessions on the control node." },
  },
  // the message bus (src/bus/index.js stats()); topic names come from the fixed catalogue (src/bus/topics.js)
  bus: {
    bus_up: { type: "gauge", help: "1 when every message broker the bus needs is connected (always 1 with TRELLIS_BUS=memory)." },
    bus_published_total: { type: "counter", help: "Messages published (queued in the outbox, or delivered in-process), by topic.", label: "topic", max: 32 },
    bus_consumed_total: { type: "counter", help: "Messages a handler finished, by topic.", label: "topic", max: 32 },
    bus_rejected_total: { type: "counter", help: "Received messages refused before any handler (signature, age, schema …), by reason.", label: "reason", values: ["size", "signature", "json", "envelope", "topic", "future", "stale", "seal", "schema", "other"] },
    bus_retries_total: { type: "counter", help: "Handler attempts that failed and were retried, by topic.", label: "topic", max: 32 },
    bus_dead_letters_total: { type: "counter", help: "Messages whose handler failed every attempt, by topic.", label: "topic", max: 32 },
    bus_dropped_total: { type: "counter", help: "Events and broadcasts not published (outbox full, invalid payload), by topic.", label: "topic", max: 32 },
    bus_handler_errors_total: { type: "counter", help: "Handler attempts that threw, by topic.", label: "topic", max: 32 },
    bus_duplicates_total: { type: "counter", help: "Redelivered messages dropped by their id." },
    bus_outbox_depth: { type: "gauge", help: "Messages in the outbox waiting for the broker." },
    bus_outbox_bytes: { type: "gauge", help: "Bytes of the messages waiting in the outbox." },
    bus_outbox_full: { type: "gauge", help: "1 while the outbox is full (jobs answer 503, events are dropped)." },
    bus_outbox_oldest_seconds: { type: "gauge", help: "Age of the oldest message waiting in the outbox." },
    bus_outbox_send_errors_total: { type: "counter", help: "Attempts to hand an outbox message to the broker that failed." },
  },
  node: {
    node_libraries: { type: "gauge", help: "Libraries this node owns." },
    node_index_publish_failures_total: { type: "counter", help: "Secret-index updates this node failed to publish to the proxies." },
  },
};
const CODE_CLASSES = ["1xx", "2xx", "3xx", "4xx", "5xx", "other"];

/**
 * Map a component's stats() to trellis_<name> metrics on reg, read at every scrape. A stats value is a number, or an
 * object {labelValue: number}; proxy_requests_total's object is keyed "<node>|<code class>" or nested {node: {class: n}}.
 * Names stats() does not return are left out of the exposition (no series), unknown names are ignored.
 * @param {ReturnType<typeof createRegistry>} reg @param {() => object} statsFn @param {object} specs one of STATS_SPECS
 */
function registerStats(reg, statsFn, specs) {
  const made = {};
  for (const [name, s] of Object.entries(specs)) {
    const labels = {};
    if (s.label) labels[s.label] = s.values || { max: s.max || 64 };
    if (s.label2) labels[s.label2] = CODE_CLASSES;
    made[name] = reg[s.type]("trellis_" + name, s.help, { labels, maxSeries: s.label2 ? 64 * CODE_CLASSES.length : s.max || 64 });
  }
  reg.addCollector(() => {
    let st; try { st = statsFn() || {}; } catch (e) { return; }
    for (const [name, s] of Object.entries(specs)) {
      const v = st[name], m = made[name]; if (v === undefined || v === null) continue;
      m.reset();
      if (typeof v === "number") { m.set({}, v); continue; }
      if (typeof v !== "object") continue;
      for (const [k, x] of Object.entries(v)) {
        if (s.label2) {
          if (x && typeof x === "object") { for (const [c, n] of Object.entries(x)) if (typeof n === "number") m.set({ [s.label]: k, [s.label2]: c }, n); }
          else if (typeof x === "number") { const [a, b] = k.split("|"); m.set({ [s.label]: a, [s.label2]: b || "other" }, x); }
        } else if (typeof x === "number") m.set({ [s.label]: s.label === "namespace_hash_prefix" ? String(k).slice(0, 8) : k }, x);
      }
    }
  });
  return made;
}

/* ---------- the /metrics listener ---------- */
/** Whether host is a loopback address (127.0.0.0/8, ::1, localhost). */
const isLoopback = h => /^127\.\d+\.\d+\.\d+$/.test(h) || h === "::1" || h === "localhost";
/**
 * Read the listener settings from env → null (off) or {host, port, token}. Throws on a bad address, a short token, or a
 * non-loopback address without a token (fail closed; the caller refuses to start).
 * @param {Record<string, string|undefined>} env
 */
function metricsConfig(env = process.env) {
  if (env.TRELLIS_METRICS !== "1") return null;
  const addr = String(env.TRELLIS_METRICS_ADDR || "127.0.0.1:9464").trim();
  const m = /^(?:\[([0-9a-fA-F:]+)\]|([^:\s]+)):(\d{1,5})$/.exec(addr);
  if (!m || Number(m[3]) > 65535) throw new Error(`TRELLIS_METRICS_ADDR must be host:port (got ${JSON.stringify(addr)})`);
  const host = m[1] || m[2], port = Number(m[3]);
  let token = env.TRELLIS_METRICS_TOKEN || "";
  if (!token && env.TRELLIS_METRICS_TOKEN_FILE) token = fs.readFileSync(env.TRELLIS_METRICS_TOKEN_FILE, "utf8").trim();
  if (token && token.length < 16) throw new Error("TRELLIS_METRICS_TOKEN must be at least 16 characters");
  if (!token && !isLoopback(host)) throw new Error(`the metrics listener on ${host} (not loopback) needs TRELLIS_METRICS_TOKEN or TRELLIS_METRICS_TOKEN_FILE`);
  return { host, port, token: token || null };
}
/** Constant-time comparison of a presented bearer token with the configured one (both hashed first). */
function tokenOk(header, token) {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(String(header || ""));
  if (!m) return false;
  const a = crypto.createHash("sha256").update(m[1]).digest(), b = crypto.createHash("sha256").update(token).digest();
  return crypto.timingSafeEqual(a, b);
}
/**
 * Start the metrics listener for reg when env turns it on → Promise<http.Server | null>. Only GET / HEAD /metrics are
 * answered; everything else is 404. Throws (see metricsConfig) on an unsafe configuration.
 * @param {{registry: ReturnType<typeof createRegistry>, env?: object, logger?: any}} o
 */
async function startMetricsServer({ registry, env = process.env, logger = null }) {
  const cfg = metricsConfig(env);
  if (!cfg) return null;
  const server = http.createServer((req, res) => {
    const p = String(req.url || "").split("?")[0];
    if (p !== "/metrics" || (req.method !== "GET" && req.method !== "HEAD")) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("not found\n"); return; }
    if (cfg.token && !tokenOk(req.headers.authorization, cfg.token)) { res.writeHead(401, { "Content-Type": "text/plain", "WWW-Authenticate": 'Bearer realm="metrics"' }); res.end("unauthorized\n"); return; }
    registry.metricsText().then(text => {
      res.writeHead(200, { "Content-Type": CONTENT_TYPE, "Cache-Control": "no-store" });
      res.end(req.method === "HEAD" ? undefined : text);
    }, () => { res.writeHead(500); res.end(); });
  });
  server.requestTimeout = 10000; server.headersTimeout = 5000; server.maxHeadersCount = 50; server.keepAliveTimeout = 5000;
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(cfg.port, cfg.host, () => { server.off("error", reject); resolve(); }); });
  if (logger) logger.info("metrics listener", { host: cfg.host, port: server.address().port, token: !!cfg.token });
  return server;
}

module.exports = { memoryLimit, createRegistry, safeLabelValue, registerProcessMetrics, registerStats, STATS_SPECS, startMetricsServer, metricsConfig, CONTENT_TYPE, DEFAULT_BUCKETS };
