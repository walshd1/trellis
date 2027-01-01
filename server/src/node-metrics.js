"use strict";
/**
 * Metrics of a sync node (today's server; `trellis-sync-server serve`), package o-ops. Builds on src/metrics.js (registry,
 * label safety) and src/obs.js (request observer, logger watcher). Nothing here touches a request's body, a library id,
 * a token or a client address: route groups are a fixed list, and every other label has an allow-list.
 *
 *   const nm = createNodeMetrics({ config, version })   // the registry and every node metric
 *   nm.httpObserver(trusted, tracer)                     // pass as opts.httpObs to createApp: RED metrics + request ids
 *   nm.watchLogger(logger)                               // job failures, admin sign-in failures from log records
 *   nm.bindApp(app)                                      // gauges read from the live app (again after a promotion)
 *   nm.startJob(name, tick, intervalMs) / stopJobs()    // background jobs with runs / failures / last success
 *
 * Metric names, types and labels: docs/OPERATIONS.md "Metrics" (and the list in this package's report). The alert rules
 * in deploy/observability/rules/*.yml and the dashboards use exactly these names (deploy/test/observability.test.js checks it).
 * Tests: server/test/node-metrics.test.js.
 */
const fs = require("node:fs");
const M = require("./metrics");
const OBS = require("./obs");
const AUDIT = require("./audit-log");
const BK = require("./backup");

/** Route groups (the only values of the `group` label). */
const GROUPS = ["sync_data", "sync_delta", "events", "live", "attachments", "tasks", "projects", "api_other", "devices", "admin", "replica", "dav", "calendar", "mcp", "broker", "hooks", "email_in", "publish", "health", "web", "other"];
/** Groups whose requests are long-lived streams: counted, but kept out of the latency histograms. */
const STREAMS = new Set(["events", "live"]);
const JOBS = ["integrations", "push_webhooks", "imap", "audit_verify", "omniproject", "audit_head"];
const ROLES = ["primary", "standby", "fenced"];
const HOOK_OUTCOMES = ["ok", "retry", "gave_up", "overflow"];
const HA_ALERTS = ["fenced", "two_primaries", "not_configured", "primary_epoch_lower", "primary_unavailable", "other"];

/** The route group of a request: a fixed name from its path (never the path itself). */
function classify(req) {
  const p = String(req.url || "/").split("?")[0];
  if (p === "/health" || p === "/v1/health" || p === "/ready") return "health";
  if (p === "/v1/data" || p === "/v1/data/") return "sync_data";
  if (p === "/v1/delta" || p === "/v1/delta/") return "sync_delta";
  if (p.startsWith("/v1/replica/")) return "replica";
  if (p.startsWith("/v1/events")) return "events";
  if (p.startsWith("/v1/live")) return "live";
  if (p.startsWith("/v1/attachments")) return "attachments";
  if (p.startsWith("/v1/tasks")) return "tasks";
  if (p.startsWith("/v1/projects")) return "projects";
  if (p.startsWith("/v1/devices") || p.startsWith("/v1/setup-key")) return "devices";
  if (p.startsWith("/v1/email-in/")) return "email_in";
  if (p === "/v1" || p.startsWith("/v1/")) return "api_other";
  if (p === "/admin" || p.startsWith("/admin/")) return "admin";
  if (p === "/dav" || p.startsWith("/dav/") || p.startsWith("/.well-known/")) return "dav";
  if (p.startsWith("/calendar/")) return "calendar";
  if (p.startsWith("/mcp/")) return "mcp";
  if (p.startsWith("/broker/")) return "broker";
  if (p.startsWith("/hooks/") || p.startsWith("/slack/") || p.startsWith("/push/")) return "hooks";
  if (p.startsWith("/p/")) return "publish";
  if (req.method === "GET" || req.method === "HEAD") return "web";
  return "other";
}
/** The sync operation of a request (`op` label of trellis_sync_duration_seconds), or null. */
function syncOp(req, group) {
  if (group === "sync_delta") return "delta";
  if (group !== "sync_data") return null;
  return req.method === "PUT" ? "data_put" : req.method === "GET" || req.method === "HEAD" ? "data_get" : null;
}

/**
 * Every node metric on a fresh registry (or o.registry) → the helpers in the header.
 * @param {{config: any, version?: string, registry?: any, now?: () => number}} o
 */
function createNodeMetrics(o) {
  const config = o.config;
  const now = o.now || Date.now;
  const reg = o.registry || M.createRegistry();
  const proc = M.registerProcessMetrics(reg, { component: "node", version: o.version });
  const G = { group: GROUPS };
  const httpReq = reg.counter("trellis_http_requests_total", "HTTP requests answered, by route group and status class.", { labels: { group: GROUPS, code_class: ["1xx", "2xx", "3xx", "4xx", "5xx", "other"] }, maxSeries: GROUPS.length * 6 });
  const httpDur = reg.histogram("trellis_http_request_duration_seconds", "Time to answer an HTTP request (live-update streams excluded), by route group.", { labels: G, maxSeries: GROUPS.length });
  const inFlight = reg.gauge("trellis_http_in_flight_requests", "HTTP requests being handled now (open streams included).");
  const syncDur = reg.histogram("trellis_sync_duration_seconds", "Time to answer a sync request (snapshot GET / PUT, delta), by operation; the latency SLO is on this.", { labels: { op: ["data_get", "data_put", "delta"] }, maxSeries: 3 });
  const syncReq = reg.counter("trellis_sync_requests_total", "Sync requests by operation and outcome (error = 5xx or aborted by the server).", { labels: { op: ["data_get", "data_put", "delta"], outcome: ["ok", "client_error", "error"] }, maxSeries: 9 });
  const sse = reg.gauge("trellis_sse_connections", "Open live-update streams (events channel and shared spaces' live channel).", { labels: { channel: ["events", "live"] }, maxSeries: 2 });
  const sseLimit = reg.gauge("trellis_sse_connections_limit", "Most live-update streams this process accepts per channel (503 beyond).", { labels: { channel: ["events", "live"] }, maxSeries: 2 });
  const rateLimited = reg.counter("trellis_ratelimited_total", "Requests refused with 429 by a rate limit, by limit.", { labels: { reason: ["ip", "token"] }, maxSeries: 2 });
  const authFail = reg.counter("trellis_auth_failures_total", "Failed authentications (bad token, unknown secret address, wrong pairing code).");
  const lockouts = reg.counter("trellis_auth_lockouts_total", "Client addresses locked out after too many failed authentications.");
  const adminFail = reg.counter("trellis_admin_auth_failures_total", "Failed administrator or setup-key sign-ins (from the audit log).");
  const adminLock = reg.counter("trellis_admin_lockouts_total", "Administrator accounts locked after too many wrong second factors.");
  const role = reg.gauge("trellis_ha_role", "1 for this server's role (primary, standby or fenced), 0 for the others.", { labels: { role: ROLES }, maxSeries: 3 });
  const epoch = reg.gauge("trellis_ha_epoch", "The server's epoch (raised by every promotion).");
  const fenced = reg.gauge("trellis_ha_fenced", "1 when this server fenced itself because another primary has a higher epoch.");
  const ready = reg.gauge("trellis_ready", "1 when /ready answers 200 (a primary that holds its lock and can write to disk).");
  const lag = reg.gauge("trellis_ha_replication_lag_seconds", "Standby only: seconds since the standby last caught up with the primary (time since start when it never has).");
  const lagChanges = reg.gauge("trellis_ha_replication_lag_changes", "Standby only: changes the primary has that the standby has not applied yet.");
  const lastOk = reg.gauge("trellis_ha_replication_last_ok_timestamp_seconds", "Standby only: time of the last successful replication round.");
  const haAlert = reg.gauge("trellis_ha_alert", "1 for each replication / fencing alert currently raised, by code.", { labels: { code: HA_ALERTS }, maxSeries: HA_ALERTS.length });
  const peerUp = reg.gauge("trellis_ha_peer_reachable", "Primary with TRELLIS_SYNC_PEER: 1 when the last peer check reached the peer.");
  const diskTotal = reg.gauge("trellis_data_disk_total_bytes", "Size of the file system holding the data directory.");
  const diskFree = reg.gauge("trellis_data_disk_available_bytes", "Space available to the server on the file system holding the data directory.");
  const libraries = reg.gauge("trellis_libraries", "Libraries configured on this server (tokens and token hashes).");
  const quotaMax = reg.gauge("trellis_quota_max_used_ratio", "Largest share of its storage budget any library measured since start uses (1 = full).");
  const quotaNear = reg.gauge("trellis_quota_libraries_near_limit", "Libraries using 90 % or more of their storage budget.");
  const jobRuns = reg.counter("trellis_job_runs_total", "Background job runs, by task (job name).", { labels: { task: JOBS }, maxSeries: JOBS.length });
  const jobFails = reg.counter("trellis_job_failures_total", "Background job runs that failed (or logged a failure), by task (job name).", { labels: { task: JOBS }, maxSeries: JOBS.length });
  const jobLast = reg.gauge("trellis_job_last_success_timestamp_seconds", "Time of the last successful run, by task (job name).", { labels: { task: JOBS }, maxSeries: JOBS.length });
  const skewWarn = reg.counter("trellis_sync_clock_skew_warnings_total", "Sync uploads answered with a clock-skew warning (the device clock is more than 5 minutes off, or future-dated records were clamped).");
  const hookOut = reg.counter("trellis_webhook_deliveries_total", "Outgoing webhook delivery attempts by outcome: ok, retry (will try again), gave_up (dropped after the last retry: dead letters), overflow (dropped unsent, queue full).", { labels: { outcome: HOOK_OUTCOMES }, maxSeries: HOOK_OUTCOMES.length });
  const hookQueue = reg.gauge("trellis_webhook_queue_depth", "Outgoing webhook deliveries waiting (first attempts and retries), summed over libraries at the last scheduler run.");
  const accessNotices = reg.counter("trellis_access_notices_total", "Notices about access secrets, by kind: made, new network, full copy, far more read than usual, paused, everything cut off, a decoy tried.", { labels: { kind: ["made", "net", "copy", "heavy", "paused", "cut", "decoy"] }, maxSeries: 7 });
  const auditOk = reg.gauge("trellis_audit_chain_ok", "1 when the audit log's hash chain verified at the last check, 0 when it is broken.");
  const auditAt = reg.gauge("trellis_audit_chain_last_verify_timestamp_seconds", "Time of the last audit chain check.");
  const auditWriteFail = reg.counter("trellis_audit_write_failures_total", "Audit records this process could not write to the audit log (the request went on; an error line names the code and place).");
  const backupAt = reg.gauge("trellis_backup_last_success_timestamp_seconds", "Time of the last successful backup (DATA_DIR/_backup-status.json; 0 when none is recorded).");
  require("./edge").registerMetrics(reg, () => app); // package p-edge: trellis_abuse_* (read from the live app at scrape time)

  /* ---------- requests ---------- */
  /** The request observer for createApp (opts.httpObs): request ids, RED metrics and the sync SLO metrics. */
  function httpObserver(ours, tracer) {
    return OBS.createHttpObserver({
      ours, tracer, classify,
      onFinish({ req, group, status, seconds, aborted }) {
        httpReq.inc({ group, code_class: OBS.codeClass(status) });
        if (!STREAMS.has(group)) httpDur.observe({ group }, seconds);
        const op = syncOp(req, group);
        if (op) {
          syncDur.observe({ op }, seconds);
          // a client that hung up early (499, aborted) is not a server error
          syncReq.inc({ op, outcome: status >= 500 && !aborted ? "error" : status >= 400 ? "client_error" : "ok" });
        }
      },
    });
  }
  let obsRef = null;

  /* ---------- log records → counters ---------- */
  const JOB_MSG = { "integrations tick failed": "integrations", "w10i tick failed": "push_webhooks", "imap watcher stopped": "imap", "omniproject tick failed": "omniproject" };
  const pendingFail = new Set();
  /** Watch a wrapped logger (src/obs.js wrapLogger): job failures and failed administrator sign-ins. */
  function watchLogger(logger) {
    logger.watch((lvl, msg, f) => {
      const job = JOB_MSG[msg];
      if (job) { pendingFail.add(job); if (job === "imap") jobFails.inc({ task: job }); return; }
      if (msg === "audit" && f && f.result === "fail" && typeof f.event === "string") {
        if (f.event === "admin.lockout") adminLock.inc();
        else if (/^(admin\.|setup-key\.)/.test(f.event)) adminFail.inc();
      }
    });
  }

  /* ---------- jobs ---------- */
  const timers = new Map();
  const jobs = {}; // name → {fails (in a row), lastOkAt, lastRunAt}: the status page's job components (package p-edge)
  const jobState = () => structuredClone(jobs);
  /** Run tick every intervalMs (like the modules' own start(): unref'd, errors caught), counting runs and failures. */
  function startJob(name, tick, intervalMs) {
    if (timers.has(name) || !(intervalMs > 0)) return;
    const run = async () => {
      pendingFail.delete(name);
      let ok = true;
      try { const r = await tick(); if (r && r.skipped) return; } catch (e) { ok = false; }
      if (pendingFail.has(name)) { ok = false; pendingFail.delete(name); }
      jobRuns.inc({ task: name });
      if (ok) jobLast.set({ task: name }, Math.round(now() / 1000)); else jobFails.inc({ task: name });
      const js = jobs[name] || (jobs[name] = { fails: 0, lastOkAt: 0, lastRunAt: 0 }); js.lastRunAt = now(); if (ok) { js.fails = 0; js.lastOkAt = now(); } else js.fails++;
    };
    const t = setInterval(() => { run().catch(() => {}); }, intervalMs); if (t.unref) t.unref();
    timers.set(name, t);
  }
  /** Stop every job started here. */
  function stopJobs() { for (const t of timers.values()) clearInterval(t); timers.clear(); }

  /* ---------- live gauges ---------- */
  let app = null;
  let auditCheckedAt = 0;
  const auditEveryMs = Number(process.env.TRELLIS_METRICS_AUDIT_VERIFY_MS) > 0 ? Number(process.env.TRELLIS_METRICS_AUDIT_VERIFY_MS) : 15 * 60 * 1000;
  /** Point the gauges at the running app (call again after a promotion restarts it). */
  function bindApp(a, observer) {
    app = a;
    if (observer) obsRef = observer;
    if (a.edge) a.edge.setJobSource(jobState); // package p-edge: the status page reads the job counters
    // the app's limiters (src/app.js returns them): hits → auth failures and lock-outs, exceeded → rate-limited
    const af = a.limiters && a.limiters.authFails;
    if (af && !af.__metrics) {
      const hit = af.hit.bind(af);
      af.hit = key => { const n = hit(key); authFail.inc(); if (af.max > 0 && n === af.max) lockouts.inc(); return n; };
      af.__metrics = true;
    }
    for (const [reason, lim] of [["ip", a.limiters && a.limiters.requests], ["token", a.limiters && a.limiters.perToken]]) {
      if (!lim || lim.__metrics) continue;
      const ex = lim.exceeded.bind(lim);
      lim.exceeded = key => { const over = ex(key); if (over) rateLimited.inc({ reason }); return over; };
      lim.__metrics = true;
    }
  }
  /** The process, its disk and its backups. */
  function hostGauges() {
    if (obsRef) inFlight.set({}, obsRef.inFlight());
    libraries.set({}, (config.tokenHashes || config.tokens || []).length);
    try { const s = fs.statfsSync(config.dataDir); diskTotal.set({}, s.blocks * s.bsize); diskFree.set({}, s.bavail * s.bsize); } catch (e) { /* no data dir yet */ }
    const b = BK.lastBackupAt(config.dataDir); backupAt.set({}, b ? Math.round(b / 1000) : 0);
    auditWriteFail.set({}, AUDIT.stats().writeFailures);
  }
  /** Check the audit log's chain, every auditEveryMs at most (reading the whole log is slow); counted like a job. */
  function auditChainGauges() {
    if (auditCheckedAt && now() - auditCheckedAt < auditEveryMs) return;
    auditCheckedAt = now();
    try { const r = AUDIT.verify(config.dataDir); auditOk.set({}, r.ok ? 1 : 0); jobRuns.inc({ task: "audit_verify" }); jobLast.set({ task: "audit_verify" }, Math.round(now() / 1000)); }
    catch (e) { jobRuns.inc({ task: "audit_verify" }); jobFails.inc({ task: "audit_verify" }); }
    auditAt.set({}, Math.round(auditCheckedAt / 1000));
  }
  /** What a part of the app counts itself (its stats()), handed to use; a part that fails keeps its last values. */
  function partStats(part, use) { try { use(part && part.stats ? part.stats() : null); } catch (e) { /* a part without stats keeps its last value */ } }
  function streamGauges(channel, w) { sse.set({ channel }, w ? w.streams : 0); if (w && w.max > 0) sseLimit.set({ channel }, w.max); }
  function hookGauges(h) {
    if (!h) return;
    for (const k of HOOK_OUTCOMES) hookOut.set({ outcome: k }, h[k] || 0);
    if (h.queued !== null && h.queued !== undefined) hookQueue.set({}, h.queued);
  }
  /** The app's own parts. */
  function appGauges() {
    partStats(app.eventStream, w => streamGauges("events", w));
    partStats(app.live, l => streamGauges("live", l));
    // totals kept by the modules themselves: they live as long as the app, and a promotion builds a new app, which
    // Prometheus' rate() / increase() treat as a counter reset
    partStats(app.service, st => { if (st) skewWarn.set({}, st.clockSkewWarnings); });
    partStats(app.pushHooks, hookGauges);
    partStats(app.quota, q => { if (q) { quotaMax.set({}, q.maxUsedRatio); quotaNear.set({}, q.nearLimit); } });
  }
  /** The alerts that are on now; a code that is not one of ours counts as "other" (bounded labels). */
  function alertGauges(r, v) {
    const on = code => haAlert.set({ code: HA_ALERTS.includes(code) ? code : "other" }, 1);
    haAlert.reset();
    for (const al of v.alerts || []) on(al.code);
    if (v.replica && v.replica.alert) on(v.replica.alert);
    if (r === "fenced") haAlert.set({ code: "fenced" }, 1);
  }
  /** How far a standby is behind its primary (never in touch yet: since this process started). */
  function replicaGauges({ lagSeconds, lagChanges: changes, lastOk: at }) {
    lag.set({}, lagSeconds === null || lagSeconds === undefined ? Math.round(process.uptime()) : lagSeconds);
    lagChanges.set({}, changes === null || changes === undefined ? 0 : changes);
    const t = Date.parse(at); if (Number.isFinite(t)) lastOk.set({}, Math.round(t / 1000));
  }
  /** The server's role, whether it is ready, its alerts and the other side (src/ha.js). */
  async function haGauges(ha) {
    const r = ha.role();
    for (const x of ROLES) role.set({ role: x }, x === r ? 1 : 0);
    epoch.set({}, ha.epoch()); fenced.set({}, r === "fenced" ? 1 : 0);
    try { const ra = await ha.readyAnswer(); ready.set({}, ra.ready && !(app.draining && app.draining()) ? 1 : 0); } catch (e) { ready.set({}, 0); }
    const v = ha.view();
    alertGauges(r, v);
    if (v.replica) replicaGauges(v.replica);
    if (v.peer) peerUp.set({}, v.peer.lastCheck ? (v.peer.error ? 0 : 1) : 0);
  }
  reg.addCollector(async () => {
    hostGauges();
    auditChainGauges();
    if (!app) return;
    appGauges();
    if (app.accessWatch) for (const [kind, n] of Object.entries(app.accessWatch.stats())) accessNotices.set({ kind: kind.slice(7) }, n);
    if (app.ha) await haGauges(app.ha);
  });

  return { registry: reg, httpObserver, watchLogger, bindApp, startJob, stopJobs, jobState, stop() { stopJobs(); proc.stop(); } };
}

module.exports = { createNodeMetrics, classify, syncOp, GROUPS, JOBS };
