"use strict";
/**
 * Package o-ops: the node's metrics (src/node-metrics.js) on a real app: RED per route group, the sync SLO metrics,
 * auth failures and lock-outs, rate limits, admin sign-in failures, jobs, backup age, audit chain, quota, HA gauges, and
 * label safety of the whole exposition (no library ids, tokens or addresses).
 * Ids: OOPS-N01 … OOPS-N08.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../src/app");
const { createLogger } = require("../src/log");
const { loadConfig } = require("../src/config");
const { sha256 } = require("../src/store");
const OBS = require("../src/obs");
const BK = require("../src/backup");
const { createNodeMetrics, classify } = require("../src/node-metrics");
const { parseExposition } = require("./exposition-helpers");

const TOKEN = "node-metrics-library-token-0123456789ab";

/** An app with node metrics on a free port → {base, nm, app, dataDir, logger, scrape(), close()}. */
async function start(env = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "oops-n-"));
  const config = loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOST: "127.0.0.1" }, env));
  const logger = OBS.wrapLogger(createLogger("silent"));
  const nm = createNodeMetrics({ config, version: "2.0.0-beta.1" });
  nm.watchLogger(logger);
  const httpObs = nm.httpObserver();
  const app = createApp(config, { logger, httpObs });
  nm.bindApp(app, httpObs);
  fs.writeFileSync(path.join(dataDir, BK.LOCK_FILE), JSON.stringify({ pid: process.pid })); // as server.js does: /ready needs it
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const scrape = async () => { const text = await nm.registry.metricsText(); return Object.assign(parseExposition(text), { text }); };
  return { base, nm, app, dataDir, logger, config, scrape, close: () => new Promise(r => { nm.stop(); app.server.close(r); }) };
}
/** The value of one sample (labels matched as given), or undefined. */
const val = (p, name, labels = {}) => { const s = p.samples.find(x => x.name === name && Object.entries(labels).every(([k, v]) => x.labels[k] === v)); return s ? s.value : undefined; };
const auth = { Authorization: "Bearer " + TOKEN };

test("OOPS-N01 route groups are a fixed list from the path, never the path", () => {
  const c = (method, url) => classify({ method, url });
  assert.equal(c("GET", "/v1/data"), "sync_data"); assert.equal(c("POST", "/v1/delta"), "sync_delta");
  assert.equal(c("GET", "/v1/events?device=x"), "events"); assert.equal(c("GET", "/calendar/abcdefabcdefabcdef.ics"), "calendar");
  assert.equal(c("POST", "/mcp/secretsecretsecret"), "mcp"); assert.equal(c("GET", "/p/slugslugslugslugslugslug"), "publish");
  assert.equal(c("GET", "/v1/replica/changes"), "replica"); assert.equal(c("GET", "/ready"), "health");
  assert.equal(c("GET", "/index.html"), "web"); assert.equal(c("POST", "/nothing"), "other");
  assert.equal(c("PROPFIND", "/dav/x"), "dav"); assert.equal(c("POST", "/hooks/in/abc"), "hooks");
});

test("OOPS-N02 RED metrics and the sync SLO metrics count real requests; streams stay out of the latency histogram", async () => {
  const s = await start();
  try {
    assert.equal((await fetch(s.base + "/v1/data", { headers: auth })).status, 200);
    const snap = { format: "trellis-sync", version: 1, deviceId: "d1", deviceName: "d", savedAt: Date.now(), tasks: {}, projects: {}, settings: {}, tombstones: {} };
    assert.equal((await fetch(s.base + "/v1/data", { method: "PUT", headers: Object.assign({ "Content-Type": "application/json" }, auth), body: JSON.stringify(snap) })).status, 200);
    assert.equal((await fetch(s.base + "/v1/data")).status, 401);
    await fetch(s.base + "/health");
    const ctl = new AbortController();
    const ev = await fetch(s.base + "/v1/events", { headers: auth, signal: ctl.signal });
    assert.equal(ev.status, 200);
    let p = await s.scrape();
    assert.equal(val(p, "trellis_sse_connections", { channel: "events" }), 1);
    assert.equal(val(p, "trellis_http_in_flight_requests"), 1);
    ctl.abort(); // the server sees the stream close a moment later (longer on a loaded machine): wait for it
    for (const end = Date.now() + 10000; val(p = await s.scrape(), "trellis_sse_connections", { channel: "events" }) !== 0 && Date.now() < end;) await new Promise(r => setTimeout(r, 20));
    assert.equal(val(p, "trellis_http_requests_total", { group: "sync_data", code_class: "2xx" }), 2);
    assert.equal(val(p, "trellis_http_requests_total", { group: "sync_data", code_class: "4xx" }), 1);
    assert.equal(val(p, "trellis_sync_duration_seconds_count", { op: "data_get" }), 2);
    assert.equal(val(p, "trellis_sync_duration_seconds_count", { op: "data_put" }), 1);
    assert.equal(val(p, "trellis_sync_requests_total", { op: "data_get", outcome: "client_error" }), 1);
    assert.equal(val(p, "trellis_sync_requests_total", { op: "data_put", outcome: "ok" }), 1);
    assert.equal(val(p, "trellis_http_request_duration_seconds_count", { group: "events" }), undefined, "streams are not latency samples");
    assert.equal(val(p, "trellis_http_requests_total", { group: "events", code_class: "2xx" }), 1);
    assert.equal(val(p, "trellis_sse_connections", { channel: "events" }), 0);
    assert.equal(val(p, "trellis_libraries"), 1);
    assert.ok(val(p, "trellis_data_disk_total_bytes") > 0 && val(p, "trellis_data_disk_available_bytes") > 0);
    assert.equal(val(p, "trellis_ha_role", { role: "primary" }), 1); assert.equal(val(p, "trellis_ha_role", { role: "standby" }), 0);
    assert.equal(val(p, "trellis_ready"), 1); assert.equal(val(p, "trellis_ha_fenced"), 0);
  } finally { await s.close(); }
});

test("OOPS-N03 auth failures, lock-outs and rate limits are counted", async () => {
  const s = await start({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "3", TRELLIS_SYNC_RATE_MAX: "8" });
  try {
    for (let i = 0; i < 4; i++) await fetch(s.base + "/v1/data", { headers: { Authorization: "Bearer wrong-token-" + i + "-0123456789abcdef" } });
    for (let i = 0; i < 6; i++) await fetch(s.base + "/v1/tasks", { headers: auth });
    const p = await s.scrape();
    assert.equal(val(p, "trellis_auth_failures_total"), 3, "the fourth is refused before authentication (locked out)");
    assert.equal(val(p, "trellis_auth_lockouts_total"), 1);
    assert.ok(val(p, "trellis_ratelimited_total", { reason: "ip" }) >= 1);
    assert.ok(val(p, "trellis_http_requests_total", { group: "tasks", code_class: "4xx" }) >= 1);
  } finally { await s.close(); }
});

test("OOPS-N04 jobs: runs, failures (thrown or logged) and last success; audit records of admin failures", async () => {
  const s = await start();
  try {
    // each mode for at least one tick (counted here, not a fixed time a loaded machine might not give the 20 ms timer)
    let mode = "ok"; const ticks = { ok: 0, log: 0, throw: 0 };
    s.nm.startJob("integrations", async () => { const m = mode; ticks[m]++; if (m === "throw") throw new Error("x"); if (m === "log") s.logger.warn("integrations tick failed", { err: "smtp down" }); return {}; }, 20);
    for (const m of ["ok", "log", "throw"]) { mode = m; for (const end = Date.now() + 10000; !ticks[m] && Date.now() < end;) await new Promise(r => setTimeout(r, 10)); assert.ok(ticks[m], "a tick in mode " + m); }
    // a tick's outcome is counted once it has settled: wait for the throwing one
    for (const end = Date.now() + 10000; !(val(await s.scrape(), "trellis_job_failures_total", { task: "integrations" }) >= 2) && Date.now() < end;) await new Promise(r => setTimeout(r, 10));
    s.nm.stopJobs();
    s.logger.info("audit", { event: "admin.signin", result: "fail", reason: "password" });
    s.logger.info("audit", { event: "setup-key.use", result: "fail" });
    s.logger.info("audit", { event: "admin.lockout", result: "fail" });
    s.logger.info("audit", { event: "admin.signin", result: "ok" });
    s.logger.warn("imap watcher stopped", { err: "x" });
    const p = await s.scrape();
    const runs = val(p, "trellis_job_runs_total", { task: "integrations" }), fails = val(p, "trellis_job_failures_total", { task: "integrations" });
    assert.ok(runs >= 3 && fails >= 2 && fails < runs, `runs ${runs} fails ${fails}`);
    assert.ok(Math.abs(val(p, "trellis_job_last_success_timestamp_seconds", { task: "integrations" }) - Date.now() / 1000) < 10);
    assert.equal(val(p, "trellis_job_failures_total", { task: "imap" }), 1);
    assert.equal(val(p, "trellis_admin_auth_failures_total"), 2); assert.equal(val(p, "trellis_admin_lockouts_total"), 1);
  } finally { await s.close(); }
});

test("OOPS-N05 backup age from _backup-status.json (written by `backup`), audit chain status", async () => {
  const s = await start();
  try {
    let p = await s.scrape();
    assert.equal(val(p, "trellis_backup_last_success_timestamp_seconds"), 0, "no backup recorded yet");
    assert.equal(val(p, "trellis_audit_chain_ok"), 1);
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), "oops-n-bk-"));
    const r = BK.backup(s.dataDir, dest);
    assert.ok(!fs.existsSync(path.join(r.dir, "data", BK.STATUS_FILE)), "the status file is not part of the backup");
    p = await s.scrape();
    assert.ok(Math.abs(val(p, "trellis_backup_last_success_timestamp_seconds") - Date.now() / 1000) < 10);
    // a broken chain: an audit line edited
    fs.writeFileSync(path.join(s.dataDir, "_audit.log"), JSON.stringify({ seq: 1, t: "x", event: "token.create", prev: "0".repeat(64), h: "f".repeat(64) }) + "\n");
    process.env.TRELLIS_METRICS_AUDIT_VERIFY_MS = "1";
    const s2 = await start(); // a fresh registry re-checks at once
    fs.copyFileSync(path.join(s.dataDir, "_audit.log"), path.join(s2.dataDir, "_audit.log"));
    p = await s2.scrape();
    assert.equal(val(p, "trellis_audit_chain_ok"), 0);
    await s2.close();
    delete process.env.TRELLIS_METRICS_AUDIT_VERIFY_MS;
  } finally { await s.close(); }
});

test("OOPS-N06 HA gauges for a standby (lag) and a fenced server, from the app's HA view", async () => {
  const s = await start();
  try {
    let role = "standby"; let rep = { lagSeconds: 75, lagChanges: 4, lastOk: new Date(Date.now() - 75000).toISOString(), alert: "primary_unavailable" };
    s.app.ha = { role: () => role, epoch: () => 3, readyAnswer: async () => ({ ready: false }), view: () => ({ alerts: role === "fenced" ? [{ code: "two_primaries" }] : [], replica: rep, peer: role === "fenced" ? { lastCheck: "x", error: "unreachable" } : undefined }) };
    let p = await s.scrape();
    assert.equal(val(p, "trellis_ha_role", { role: "standby" }), 1); assert.equal(val(p, "trellis_ha_epoch"), 3);
    assert.equal(val(p, "trellis_ha_replication_lag_seconds"), 75); assert.equal(val(p, "trellis_ha_replication_lag_changes"), 4);
    assert.equal(val(p, "trellis_ha_alert", { code: "primary_unavailable" }), 1); assert.equal(val(p, "trellis_ready"), 0);
    rep = { lagSeconds: null, lagChanges: null, lastOk: null };
    p = await s.scrape();
    assert.ok(val(p, "trellis_ha_replication_lag_seconds") >= 0, "never caught up: time since start");
    assert.equal(val(p, "trellis_ha_alert", { code: "primary_unavailable" }), undefined, "alerts are rebuilt per scrape");
    role = "fenced"; rep = null;
    p = await s.scrape();
    assert.equal(val(p, "trellis_ha_fenced"), 1); assert.equal(val(p, "trellis_ha_alert", { code: "two_primaries" }), 1);
    assert.equal(val(p, "trellis_ha_alert", { code: "fenced" }), 1); assert.equal(val(p, "trellis_ha_peer_reachable"), 0);
  } finally { await s.close(); }
});

test("OOPS-N07 quota: the largest share used and libraries near the limit, without namespaces", async () => {
  const s = await start({ TRELLIS_SYNC_STORAGE_QUOTA_BYTES: "1000" });
  try {
    const ns = sha256(TOKEN);
    const r = await s.app.quota.reserve(ns, 950); await r.commit(950);
    const p = await s.scrape();
    assert.ok(Math.abs(val(p, "trellis_quota_max_used_ratio") - 0.95) < 1e-9);
    assert.equal(val(p, "trellis_quota_libraries_near_limit"), 1);
  } finally { await s.close(); }
});

test("OOPS-N08 label safety of the whole exposition: no library id, token, client address or path secret", async () => {
  const s = await start({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "100" });
  try {
    await fetch(s.base + "/v1/data", { headers: auth });
    await fetch(s.base + "/calendar/abcdefghijklmnopqrstuvwx.ics");
    await fetch(s.base + "/mcp/abcdefghijklmnopqrstuvwx", { method: "POST" });
    await fetch(s.base + "/p/" + "s".repeat(30));
    await fetch(s.base + "/v1/data", { headers: { Authorization: "Bearer tapi_abcdefghijklmnopqrstuvwxyz" } });
    const p = await s.scrape();
    for (const leak of [sha256(TOKEN), sha256(TOKEN).slice(0, 12), TOKEN, "127.0.0.1", "abcdefghijklmnopqrstuvwx", "tapi_", "s".repeat(30), s.dataDir]) assert.ok(!p.text.includes(leak), "leaks " + leak);
    for (const smp of p.samples) for (const [k, v] of Object.entries(smp.labels)) if (k !== "le" && k !== "version") assert.match(v, /^[a-z0-9_]{1,24}$/, `${smp.name}{${k}=${v}}`);
    const series = new Map(); for (const smp of p.samples) series.set(smp.name, (series.get(smp.name) || 0) + 1);
    for (const [n, c] of series) assert.ok(c <= 21 * 6 * 1 + 21 * 14, `${n} has ${c} series`);
  } finally { await s.close(); }
});
