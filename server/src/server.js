#!/usr/bin/env node
"use strict";
// libuv's file and crypto thread pool, sized before anything uses it (docs/CAPACITY.md): every library read, fsync and
// rename shares it, and the default of 4 let a few fsyncs stall every other request's file read (o-scale benchmarks:
// pull p99 1.4 s at 250 req/s with 4 threads, 76 ms with 16). UV_THREADPOOL_SIZE set by the operator wins.
if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = "16";
// trellis-sync-server backup | restore | verify …: the data directory's backup tool (src/backup.js), no server started
if (["backup", "restore", "verify"].includes(process.argv[2])) process.exit(require("./backup").main(process.argv.slice(2)));
// trellis-sync-server admin … | audit verify: the host's admin accounts and the audit chain check (src/admin-cli.js), no server started
if (["admin", "audit"].includes(process.argv[2])) {
  require("./admin-cli").main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(`trellis-sync: ${e.message}`); process.exit(1); });
  return;
}
// trellis-sync-server key show | rotate [--compromised]: the server's identity key (src/server-key.js; docs/SECURITY-MODEL.md 5h)
if (process.argv[2] === "key") {
  try { process.exit(require("./server-key").main(process.argv.slice(3))); } catch (e) { console.error(`trellis-sync: ${e.message}`); process.exit(1); }
}
// trellis-sync-server account export | delete <email>: hosted accounts on the host, no server started (src/account-cli.js)
if (process.argv[2] === "account") {
  require("./account-cli").main(process.argv.slice(3)).then(code => process.exit(code), e => { console.error(`trellis-sync: ${e.message}`); process.exit(1); });
  return;
}
// trellis-sync-server promote [--data DIR]: make a standby (or a fenced server) the primary (src/ha.js; package n-ha)
if (process.argv[2] === "promote") {
  require("./ha").main(process.argv.slice(3)).then(code => process.exit(code), e => { console.error(`trellis-sync: ${e.message}`); process.exit(1); });
  return;
}
// trellis-sync-server witness: the lease arbiter of a primary / standby pair (src/witness.js; package n-ha)
if (process.argv[2] === "witness") {
  let logger;
  try { logger = require("./log").createLogger(process.env.TRELLIS_SYNC_LOG_LEVEL || "info", undefined, { secrets: [String(process.env.TRELLIS_SYNC_WITNESS_TOKEN || "")].filter(s => s.length >= 16) }); }
  catch (e) { console.error(`trellis-sync: ${e.message}`); process.exit(1); }
  require("./process-guard").installProcessGuard({ logger }); // uncaught exception: log, exit 1 (the supervisor restarts); stray rejection: log
  require("./witness").runWitness(process.env, logger).catch(e => { console.error(`trellis-sync: ${e && e.message}`); process.exit(1); });
  return;
}
// trellis-sync-server proxy | control | cluster …: the scale-out components (src/cluster/; package o-scale)
if (["proxy", "control", "cluster"].includes(process.argv[2])) {
  const C = require("./cluster/cli");
  const cmd = process.argv[2];
  if (cmd === "cluster") { C.main(process.argv.slice(3)).then(code => process.exit(code), e => { console.error(`trellis-sync: ${e.message}`); process.exit(1); }); return; }
  const env = Object.assign({}, process.env);
  if (cmd === "control" && env.PORT && !env.TRELLIS_CONTROL_PORT) env.TRELLIS_CONTROL_PORT = env.PORT;
  const mtok = (() => { try { const m = require("./metrics").metricsConfig(env); return m && m.token || ""; } catch (e) { console.error(`trellis-sync: ${e.message}`); process.exit(1); } })();
  const logger = require("./obs").wrapLogger(require("./log").createLogger(env.TRELLIS_SYNC_LOG_LEVEL || "info", undefined, { secrets: [env.TRELLIS_PROXY_NODE_TOKEN || "", mtok].filter(s => s.length >= 16) }));
  require("./process-guard").installProcessGuard({ logger }); // as for the node, below
  (cmd === "proxy" ? C.runProxy(env, logger) : C.runControl(env, logger)).catch(e => { console.error(`trellis-sync: ${e && e.message}`); process.exit(1); });
  return;
}
if (process.argv[2] === "serve") process.argv.splice(2, 1); // `serve` = a node, the default
const fs = require("node:fs");
const path = require("node:path");
// trellis-sync-server standby [--data DIR] [--from https://primary]: start as a warm standby (src/ha.js, src/replica-pull.js)
if (process.argv[2] === "standby") {
  const argv = process.argv.slice(3); const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  if (opt("--data") || opt("--data-dir")) process.env.TRELLIS_SYNC_DATA_DIR = opt("--data") || opt("--data-dir");
  if (opt("--from")) process.env.TRELLIS_SYNC_REPLICA_FROM = opt("--from");
  process.env.TRELLIS_SYNC_ROLE = "standby";
  require("./ha").markStandby(path.resolve(process.env.TRELLIS_SYNC_DATA_DIR || "./data"));
}
const { loadConfig } = require("./config");
const { createApp, VERSION } = require("./app");
const { createLogger } = require("./log");
const { safeJsonParse } = require("./security");
const BK = require("./backup");
const OBS = require("./obs"); // request ids in log lines, optional traces (package o-ops)
const METRICS = require("./metrics");
const { createNodeMetrics } = require("./node-metrics");
const { createDrain } = require("./drain");

let config;
try { config = loadConfig(); } catch (e) { console.error(`trellis-sync: ${e.message}`); process.exit(1); }
// the metrics listener's settings, checked before anything starts (a non-loopback address without a token is refused)
let metricsCfg;
try { metricsCfg = METRICS.metricsConfig(); } catch (e) { console.error(`trellis-sync: ${e.message}`); process.exit(1); }
// the configured tokens (library, replica, metrics) are masked wherever they would appear in a log line (src/log.js
// scrub); the dev token is public. Every record carries the request id (src/obs.js); the metrics watch records for job
// and sign-in failures
const logSecrets = (config.allowInsecureDev ? [] : config.tokens).concat(config.replicaToken ? [config.replicaToken] : [], config.witnessToken ? [config.witnessToken] : [], metricsCfg && metricsCfg.token ? [metricsCfg.token] : []);
const logger = OBS.wrapLogger(createLogger(config.logLevel, undefined, { secrets: logSecrets }));
// process-wide failure policy (src/process-guard.js): an uncaught exception is logged and the process exits 1 so the
// supervisor restarts a clean one (the exit handler below still releases the data-dir lock); an unhandled rejection is logged
require("./process-guard").installProcessGuard({ logger });
// metrics (src/node-metrics.js; served only by the separate listener, TRELLIS_METRICS=1) and traces (off by default)
const nm = createNodeMetrics({ config, version: VERSION });
nm.watchLogger(logger);
let tracer, metricsServer = null;
try { tracer = OBS.createTracer({ logger, component: "node", version: VERSION }); } catch (e) { console.error(`trellis-sync: ${e.message}`); process.exit(1); }
if (config.allowInsecureDev && !process.env.TRELLIS_SYNC_TOKENS && !process.env.TRELLIS_SYNC_TOKENS_FILE) {
  logger.warn("INSECURE DEV MODE: no tokens configured; accepting the fixed dev token 'dev-insecure-token-change-me-0000'. Never expose this server.");
}
// one process per data directory: DATA_DIR/_server.lock names a live server, and a second one is refused (restore refuses too)
const lockFile = path.join(config.dataDir, BK.LOCK_FILE);
{ const live = BK.liveServer(config.dataDir); if (live) { console.error(`trellis-sync: another sync server (process ${live.pid}) is running on ${config.dataDir}; one process per data directory`); process.exit(1); } }
const unlock = () => { try { if (safeJsonParse(fs.readFileSync(lockFile, "utf8")).pid === process.pid) fs.rmSync(lockFile, { force: true }); } catch (e) { /* gone */ } };
process.on("exit", unlock);

let app = null, restarting = false;
// a cluster node's stats (node_libraries, …) on the same registry, read from whichever app is live (registered once)
if (config.cluster) METRICS.registerStats(nm.registry, () => app && app.cluster ? app.cluster.stats() : {}, METRICS.STATS_SPECS.node);
// the message bus's numbers (trellis_bus_*; src/bus/index.js) when it talks to a broker
if (config.bus && config.bus.kind !== "memory") METRICS.registerStats(nm.registry, () => app && app.bus ? app.bus.stats() : {}, METRICS.STATS_SPECS.bus);
/** Start the background jobs: e-mail reminders, digest, task sources, Web Push, webhook retries, IMAP watchers (a primary only). */
let sealedOnce = false;
function startJobs(a) {
  // stored integration credentials written in plain text by an older server are sealed once, before the jobs read them
  // (src/sealed-secrets.js; a primary that holds the write lease only)
  if (!sealedOnce) { sealedOnce = true; require("./sealed-secrets").migrate({ dataDir: config.dataDir, store: a.store, logger }).catch(e => logger.warn("sealing stored credentials failed", { err: String((e && e.code) || (e && e.name) || "error") })); }
  if (config.integrationsTickMs <= 0) return;
  // the same schedule as the modules' own start(), counted (trellis_job_runs_total, _failures_total, _last_success…)
  nm.startJob("integrations", () => a.integrations.tick(), config.integrationsTickMs);
  nm.startJob("push_webhooks", () => a.pushHooks.tick(), config.integrationsTickMs);
  nm.startJob("omniproject", () => a.omni.tick(), config.integrationsTickMs); // src/int-omniproject.js: reminders to the hub, webhook refreshes
  nm.startJob("workspace", () => a.ws.tick(), config.integrationsTickMs); // wave Q: Outlook calendar, Gmail, push renewals, Teams / Chat (src/int-ws.js)
  a.imap.start(config.integrationsTickMs);
  a.nextcloud.start(config.integrationsTickMs); // wave Q: CalDAV sync, Nextcloud backups, Talk / Matrix notices (src/int-nextcloud.js)
  if (a.accounts) a.accounts.start(); // hosted accounts: deletions past their grace period, expired links (src/accounts.js)
}
/** Stop them (fenced, before the app restarts after a promotion, or draining). */
function stopJobs(a) { nm.stopJobs(); try { a.integrations.stop(); a.pushHooks.stop(); a.imap.stop(); a.ws.stop(); a.nextcloud.stop(); if (a.accounts) a.accounts.stop(); } catch (e) { /* */ } }
/** Build the app, start its HA part (a primary checks its peer first) and listen; jobs only on a primary. */
async function boot() {
  const httpObs = nm.httpObserver(undefined, tracer);
  // in a cluster, the routing proxy's own request id is kept when the request carries the node token (src/cluster/net.js);
  // never because of TRELLIS_SYNC_TRUST_PROXY (a proxy in front may pass a client's X-Request-Id on: src/obs.js)
  const NET = config.cluster ? require("./cluster/net") : null;
  const trustRequestId = NET ? req => NET.plainHttpOk(req, config) && NET.nodeTokenOk(req.headers[NET.NODE_HEADER], config.cluster.nodeToken) : undefined;
  app = createApp(config, { logger, httpObs, trustRequestId });
  const a = app;
  nm.bindApp(a, httpObs);
  // with a witness (src/witness.js) the jobs run only while this primary holds the write lease
  await a.ha.start({ onPromoted: () => restart("promoted"), onFenced: () => stopJobs(a), onLease: held => { stopJobs(a); if (held && app === a && !restarting) startJobs(a); } });
  if (a.ha.writable()) startJobs(a);
  else if (a.ha.role() === "primary") logger.warn("no write lease from the witness yet: writes and background jobs wait for it", { epoch: a.ha.epoch() });
  else logger.warn(a.ha.role() === "fenced" ? "this server is fenced (another server took over): it serves no clients until it is re-seeded as a standby or promoted" : "standby: serving no clients, replicating from the primary", { role: a.ha.role(), epoch: a.ha.epoch() });
  await new Promise(r => a.server.listen(config.port, config.host, r));
  // DATA_DIR/_server.lock names this process while it serves, so `restore` refuses to write under a running server (src/backup.js)
  try { fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 }); fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, port: config.port, startedAt: new Date().toISOString() }), { mode: 0o600 }); } catch (e) { logger.warn("could not write the server lock file", { err: String(e) }); }
  logger.info("listening", { version: VERSION, host: config.host, port: config.port, dataDir: config.dataDir, role: a.ha.role(), epoch: a.ha.epoch(), namespaces: (config.tokenHashes || config.tokens).length, cors: config.corsOrigins, brokerPsk: !!config.brokerPsk, smtp: !!config.smtp, webApp: config.webDir || null });
}
/** After a promotion: a fresh app on the same port (nothing cached from the standby time), the lock kept. */
async function restart(why) {
  if (restarting) return; restarting = true;
  const old = app;
  await new Promise(r => setTimeout(r, 200)); // let the answer that asked for it go out
  stopJobs(old); old.ha.stop();
  await new Promise(r => { old.server.close(() => r()); if (old.server.closeAllConnections) old.server.closeAllConnections(); });
  logger.warn("restarting the app", { why });
  restarting = false;
  await boot();
}
process.on("SIGUSR2", () => { if (app && app.ha.role() !== "primary") app.ha.promote("cli").catch(e => logger.error("promotion failed", { err: String(e && e.message) })); });
boot().then(async () => { metricsServer = await METRICS.startMetricsServer({ registry: nm.registry, logger }); })
  .catch(e => { console.error(`trellis-sync: ${e && e.message}`); process.exit(1); });
// SIGTERM / SIGINT: drain (src/drain.js): /ready 503, jobs stop, no new connections, streams end with a retry hint,
// requests in flight get TRELLIS_SHUTDOWN_GRACE_MS (default 20 s), then the lock is released and the exit is 0
let drain = null;
const stop = sig => {
  if (!app) process.exit(0);
  if (!drain) {
    const a = app;
    drain = createDrain({
      server: a.server, logger, inFlight: () => a.httpObs.inFlight(),
      onDrain: () => { a.setDraining(true); stopJobs(a); a.ha.stop(); },
      onClosed: async () => { nm.stop(); await tracer.stop(); if (metricsServer) metricsServer.close(); unlock(); },
    });
  }
  drain.start(sig);
};
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
