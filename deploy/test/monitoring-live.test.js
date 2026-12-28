/* The monitoring against the real server (package o-ops): starts server/src/server.js as a child process on 127.0.0.1 with
 * the metrics listener on (token required), sends traffic (sync GET / PUT with a skewed device clock, a delta, a live
 * stream, failed sign-ins into a lock-out, a rate-limit burst), scrapes /metrics and parses it, then checks:
 *  - every metric name the alert rules and the Grafana dashboards use is in the scrape (histograms by their _bucket /
 *    _sum / _count series), except the cluster-only trellis_proxy_* / trellis_control_* / trellis_node_* metrics, which the
 *    proxy and control processes export from STATS_SPECS (server/src/metrics.js registerStats): those are checked by
 *    feeding registerStats a stats() object and parsing its exposition;
 *  - the traffic shows up in the series the alerts read (5xx/4xx classes, sync outcomes and latency buckets, auth
 *    failures, lock-outs, 429s, clock-skew warnings, stream caps, memory limits, the wall clock, job runs, webhook queue);
 *  - the listener refuses a scrape without the token.
 * Run: node --test deploy/test/monitoring-live.test.js   (no Docker; binds only 127.0.0.1)
 * Test ids: OOPS-M01..M03.
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { usedMetrics, ROOT } = require("./promql-names");
const { spawnServer, freePort, waitUntil, api, snapWith, TOKEN } = require(path.join(ROOT, "server", "test", "ha-helpers.js"));
const { parseExposition } = require(path.join(ROOT, "server", "test", "exposition-helpers.js"));
const M = require(path.join(ROOT, "server", "src", "metrics.js"));

const METRICS_TOKEN = "live-scrape-metrics-token-0123456789";
const CLUSTER_PREFIXES = ["trellis_proxy_", "trellis_control_", "trellis_node_"];
const RATE_MAX = 120;

/** Names a parsed exposition declares (TYPE lines), with the series names of its histograms. */
function exported(p) {
  const out = new Set();
  for (const [n, t] of Object.entries(p.types)) { out.add(n); if (t === "histogram") for (const s of ["_bucket", "_sum", "_count"]) out.add(n + s); }
  return out;
}
const sum = (p, name, labels = {}) => p.samples.filter(s => s.name === name && Object.entries(labels).every(([k, v]) => s.labels[k] === v)).reduce((a, s) => a + s.value, 0);
const has = (p, name, labels = {}) => p.samples.some(s => s.name === name && Object.entries(labels).every(([k, v]) => s.labels[k] === v));

let srv, mport, scraped;
/** GET /metrics from the child's listener → {status, text}. */
async function scrape(token = METRICS_TOKEN) {
  const r = await fetch(`http://127.0.0.1:${mport}/metrics`, { headers: token ? { Authorization: "Bearer " + token } : {} });
  return { status: r.status, text: await r.text(), type: r.headers.get("content-type") };
}

test.before(async () => {
  mport = await freePort();
  srv = await spawnServer({
    TRELLIS_METRICS: "1", TRELLIS_METRICS_ADDR: `127.0.0.1:${mport}`, TRELLIS_METRICS_TOKEN: METRICS_TOKEN,
    TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_RATE_MAX: String(RATE_MAX), TRELLIS_SYNC_RATE_WINDOW_MS: "60000",
    TRELLIS_SYNC_AUTH_FAILURE_MAX: "5", TRELLIS_SYNC_INTEGRATIONS_TICK_MS: "200",
    // the test is the trusted proxy: X-Forwarded-For gives the rate-limit burst and the failed sign-ins their own client
    // addresses, so one limit does not hide the other
    TRELLIS_SYNC_TRUST_PROXY: "1",
  });
  // the listener starts after the API answers
  await waitUntil(async () => (await scrape()).status === 200, 10000, "metrics listener did not start");
  // ---- traffic ----
  assert.equal((await api(srv.base, "GET", "/v1/data")).status, 200);
  const now = Date.now();
  const put = await api(srv.base, "PUT", "/v1/data", { body: Object.assign(snapWith("t1", "Live metrics"), { savedAt: now + 60 * 60 * 1000 }) });
  assert.equal(put.status, 200);
  assert.ok(put.json.clockSkewWarning, "a device clock an hour ahead gets the warning");
  await api(srv.base, "POST", "/v1/delta", { body: {} }); // whatever it answers, it is a delta sync request
  assert.equal((await fetch(srv.base + "/health")).status, 200);
  assert.equal((await fetch(srv.base + "/ready")).status, 200);
  // a live-update stream, open while we scrape once, then closed
  const ctl = new AbortController();
  const ev = await fetch(srv.base + "/v1/events", { headers: { Authorization: "Bearer " + TOKEN }, signal: ctl.signal });
  assert.equal(ev.status, 200);
  const open = parseExposition((await scrape()).text);
  assert.equal(sum(open, "trellis_sse_connections", { channel: "events" }), 1, "the open stream is counted");
  ctl.abort();
  // a burst past the per-address request limit → 429 (rate limited, reason ip); signed in, so it is not also a lock-out
  let limited = 0;
  for (let i = 0; i < RATE_MAX + 10 && !limited; i++) { const r = await fetch(srv.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN, "X-Forwarded-For": "192.0.2.10" } }); await r.arrayBuffer(); if (r.status === 429) limited++; }
  assert.ok(limited, "the burst reached the rate limit");
  // failed sign-ins: a wrong token until the address is locked out (TRELLIS_SYNC_AUTH_FAILURE_MAX=5)
  for (let i = 0; i < 6; i++) await api(srv.base, "GET", "/v1/data", { token: "wrong-token-wrong-token-wrong-token-00", headers: { "X-Forwarded-For": "192.0.2.20" } });
  // a background job ran (integrations tick every 200 ms) so the job and webhook-queue gauges are set
  await waitUntil(async () => /trellis_job_runs_total\{task="push_webhooks"\} [1-9]/.test((await scrape()).text), 10000, "no job run");
  const s = await scrape();
  assert.equal(s.status, 200);
  assert.match(s.type, /^text\/plain; version=0\.0\.4/);
  scraped = parseExposition(s.text);
});
test.after(async () => { if (srv) await srv.stop(); if (srv) fs.rmSync(srv.dataDir, { recursive: true, force: true }); });

test("OOPS-M01 every metric the rules and dashboards use is exported by the running server (or a cluster component)", () => {
  const live = exported(scraped);
  const { names } = usedMetrics();
  assert.ok(names.size > 40, `names found: ${names.size}`);
  const cluster = [];
  for (const [n, where] of names) {
    if (live.has(n)) continue;
    assert.ok(CLUSTER_PREFIXES.some(p => n.startsWith(p)), `${n} (used by ${where.slice(0, 3).join("; ")}) is not exported by the running server`);
    cluster.push(n);
  }
  // the cluster components' metrics: registerStats over every STATS_SPECS entry, fed one value each
  const reg = M.createRegistry();
  for (const specs of Object.values(M.STATS_SPECS)) {
    const stats = {};
    for (const [k, sp] of Object.entries(specs)) stats[k] = sp.label2 ? { "node-0|2xx": 1 } : sp.label ? { [sp.values ? sp.values[0] : "node-0"]: 1 } : 1;
    M.registerStats(reg, () => stats, specs);
  }
  return reg.metricsText().then(text => {
    const comp = exported(parseExposition(text));
    for (const n of cluster) assert.ok(comp.has(n), `${n}: not produced by registerStats(STATS_SPECS)`);
    // the server itself must not depend on cluster names for the alerts a single node needs
    for (const n of ["trellis_http_requests_total", "trellis_sync_requests_total", "trellis_ready", "trellis_time_seconds", "process_memory_limit_bytes", "trellis_webhook_queue_depth"]) assert.ok(live.has(n), n);
  });
});

test("OOPS-M02 the traffic is visible in the series the alerts read", () => {
  const p = scraped;
  assert.ok(sum(p, "trellis_http_requests_total", { group: "sync_data", code_class: "2xx" }) >= 2);
  assert.ok(sum(p, "trellis_http_requests_total", { group: "sync_data", code_class: "4xx" }) >= 6);
  assert.ok(sum(p, "trellis_http_requests_total", { group: "health", code_class: "2xx" }) >= 2);
  assert.equal(sum(p, "trellis_sync_requests_total", { op: "data_put", outcome: "ok" }), 1);
  assert.ok(has(p, "trellis_sync_requests_total", { op: "delta" }), "the delta request is counted");
  assert.ok(sum(p, "trellis_sync_duration_seconds_bucket", { op: "data_get", le: "+Inf" }) >= 1);
  assert.ok(has(p, "trellis_sync_duration_seconds_bucket", { le: "0.3" }), "the SLO bucket");
  assert.ok(has(p, "trellis_http_request_duration_seconds_bucket", { group: "sync_data", le: "1" }));
  assert.ok(sum(p, "trellis_auth_failures_total") >= 5);
  assert.ok(sum(p, "trellis_auth_lockouts_total") >= 1);
  assert.ok(sum(p, "trellis_ratelimited_total", { reason: "ip" }) >= 1);
  assert.equal(sum(p, "trellis_sync_clock_skew_warnings_total"), 1);
  assert.equal(sum(p, "trellis_sse_connections", { channel: "events" }), 0, "the closed stream is gone");
  assert.equal(sum(p, "trellis_sse_connections_limit", { channel: "events" }), 1000);
  // the live channel exists only with shared spaces (TRELLIS_SYNC_SPACES=1): no cap series, so the alert's ratio is empty
  assert.equal(has(p, "trellis_sse_connections_limit", { channel: "live" }), false);
  assert.equal(sum(p, "trellis_ready"), 1);
  assert.equal(sum(p, "trellis_ha_role", { role: "primary" }), 1);
  assert.ok(Math.abs(sum(p, "trellis_time_seconds") - Date.now() / 1000) < 30, "the wall clock");
  assert.ok(sum(p, "nodejs_heap_size_limit_bytes") > sum(p, "nodejs_heap_used_bytes"));
  assert.ok(sum(p, "process_memory_limit_bytes") >= 0);
  assert.ok(sum(p, "trellis_job_runs_total", { task: "push_webhooks" }) >= 1);
  assert.equal(sum(p, "trellis_webhook_queue_depth"), 0);
  for (const o of ["ok", "retry", "gave_up", "overflow"]) assert.ok(has(p, "trellis_webhook_deliveries_total", { outcome: o }), o);
  assert.ok(sum(p, "trellis_data_disk_total_bytes") > 0);
  assert.ok(has(p, "process_start_time_seconds") && has(p, "nodejs_eventloop_lag_p99_seconds"));
  // label safety on the real exposition: no token or address leaks into a label value
  for (const s of p.samples) for (const v of Object.values(s.labels)) { assert.ok(!v.includes(TOKEN) && !v.includes("127.0.0.1") && !v.includes("192.0.2."), `${s.name} ${v}`); }
});

test("OOPS-M03 the metrics listener refuses a scrape without its token", async () => {
  assert.equal((await scrape(null)).status, 401);
  assert.equal((await scrape("not-the-metrics-token-at-all")).status, 401);
});
