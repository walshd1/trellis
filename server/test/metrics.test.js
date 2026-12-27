"use strict";
/**
 * Package o-ops: the metrics registry (src/metrics.js): exposition format 0.0.4, label safety, cardinality caps, the
 * stats() mapping for the proxy / control / node components, and the /metrics listener rules.
 * Ids: OOPS-M01 … OOPS-M12.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const M = require("../src/metrics");
const { parseExposition } = require("./exposition-helpers");

test("OOPS-M01 exposition: HELP/TYPE once per metric, counter, gauge, histogram with cumulative buckets, +Inf, _sum, _count", async () => {
  const r = M.createRegistry();
  const c = r.counter("t_requests_total", "Requests.\nsecond line \\ backslash", { labels: { code: ["2xx", "5xx"] } });
  const g = r.gauge("t_temp", "A gauge.");
  const h = r.histogram("t_dur_seconds", "Durations.", { buckets: [0.1, 1] });
  c.inc({ code: "2xx" }); c.inc({ code: "2xx" }, 2); c.inc({ code: "5xx" }); c.inc({ code: "2xx" }, -5);
  g.set({}, 3.5); g.dec({}, 1);
  h.observe({}, 0.05); h.observe({}, 0.5); h.observe({}, 7);
  const text = await r.metricsText();
  const p = parseExposition(text);
  assert.equal(p.types.t_requests_total, "counter"); assert.equal(p.types.t_dur_seconds, "histogram");
  assert.equal(p.help.t_requests_total, "Requests.\\nsecond line \\\\ backslash");
  const v = (n, l = {}) => p.samples.find(s => s.name === n && Object.entries(l).every(([k, x]) => s.labels[k] === x)).value;
  assert.equal(v("t_requests_total", { code: "2xx" }), 3, "negative increments are ignored");
  assert.equal(v("t_temp"), 2.5);
  assert.equal(v("t_dur_seconds_bucket", { le: "0.1" }), 1); assert.equal(v("t_dur_seconds_bucket", { le: "1" }), 2);
  assert.equal(v("t_dur_seconds_bucket", { le: "+Inf" }), 3); assert.equal(v("t_dur_seconds_count"), 3);
  assert.ok(Math.abs(v("t_dur_seconds_sum") - 7.55) < 1e-9);
});

test("OOPS-M02 label values are escaped (backslash, quote, newline) and invalid names are refused", async () => {
  const r = M.createRegistry();
  const g = r.gauge("t_g", "g", { labels: { k: ["a\"b\\c\nd"] } });
  g.set({ k: "a\"b\\c\nd" }, 1);
  assert.match(await r.metricsText(), /t_g\{k="a\\"b\\\\c\\nd"\} 1/);
  assert.throws(() => r.gauge("bad-name", "x"), /bad metric name/);
  assert.throws(() => r.gauge("t_x", "x", { labels: { __bad: ["a"] } }), /bad label name/);
  assert.throws(() => r.gauge("t_y", "x", { labels: { le: ["a"] } }), /bad label name/);
  assert.throws(() => r.gauge("t_g", "again"), /twice/);
});

test("OOPS-M03 label safety: ids, IPs, e-mails, tokens and free text become \"other\"", () => {
  const bad = ["a".repeat(49), "5f2b8c0e9d1a4b7c", "0123456789abcdef0123456789abcdef", "192.168.1.20", "10.0.0.1:8787", "2001:db8::1", "::1", "fe80::1%eth0",
    "alice@example.org", "tapi_abcdefghijklmnop", "tdv_Zx9-kq_PL0mnopq", "upgradeFixtureLibraryToken0123", "Bearer x", "has space", "new\nline", "quote\"", "path?q=1"];
  for (const b of bad) assert.equal(M.safeLabelValue(b), "other", b);
  for (const ok of ["node-1", "sync_data", "2xx", "primary", "2.0.0-beta.1", "abcd1234", "k8s-lease"]) assert.equal(M.safeLabelValue(ok), ok);
});

test("OOPS-M04 allow-lists map unknown values to \"other\"; free labels pass safeLabelValue", async () => {
  const r = M.createRegistry();
  const c = r.counter("t_c_total", "c", { labels: { group: ["a", "b"], node: { max: 10 } } });
  c.inc({ group: "zzz", node: "node-1" }); c.inc({ group: "a", node: "10.1.2.3" });
  const t = await r.metricsText();
  assert.match(t, /t_c_total\{group="other",node="node-1"\} 1/);
  assert.match(t, /t_c_total\{group="a",node="other"\} 1/);
  assert.doesNotMatch(t, /10\.1\.2\.3/);
});

test("OOPS-M05 cardinality cap: series past maxSeries are dropped and counted", async () => {
  const r = M.createRegistry();
  const g = r.gauge("t_capped", "c", { labels: { n: { max: 3 } }, maxSeries: 3 });
  for (let i = 0; i < 50; i++) g.set({ n: "n" + i }, i);
  const p = parseExposition(await r.metricsText());
  assert.equal(p.samples.filter(s => s.name === "t_capped").length, 3);
  assert.equal(p.samples.find(s => s.name === "trellis_metrics_series_dropped_total" && s.labels.metric === "t_capped").value, 47);
});

test("OOPS-M06 collectors run before each exposition; a failing one does not hide the others", async () => {
  const r = M.createRegistry();
  const g = r.gauge("t_live", "l"); let n = 0;
  r.addCollector(() => { throw new Error("boom"); });
  r.addCollector(async () => { g.set({}, ++n); });
  assert.match(await r.metricsText(), /t_live 1/);
  assert.match(await r.metricsText(), /t_live 2/);
});

test("OOPS-M07 process metrics: cpu, memory, start time, event loop, build info", async () => {
  const r = M.createRegistry();
  const pm = M.registerProcessMetrics(r, { component: "node", version: "2.0.0-beta.1" });
  try {
    const p = parseExposition(await r.metricsText());
    for (const n of ["process_cpu_seconds_total", "process_resident_memory_bytes", "process_start_time_seconds", "nodejs_heap_used_bytes", "nodejs_eventloop_lag_p99_seconds", "nodejs_eventloop_lag_max_seconds", "trellis_build_info"]) assert.ok(p.samples.some(s => s.name === n), n);
    assert.equal(p.types.nodejs_gc_runs_total, "counter");
    assert.ok(p.samples.find(s => s.name === "trellis_build_info").labels.version === "2.0.0-beta.1");
  } finally { pm.stop(); }
});

test("OOPS-M08 registerStats maps the contract's stats() names to trellis_* metrics with safe labels", async () => {
  const r = M.createRegistry();
  let st = {
    proxy_requests_total: { "node-1": { "2xx": 10, "5xx": 1 }, "node-2|4xx": 3 },
    proxy_upstream_errors_total: { "node-1": 2 }, proxy_lookup_misses_total: 4, proxy_index_entries: 100, proxy_map_version: 7,
    proxy_moves_in_progress: 1, proxy_move_lag_seconds: { "0123456789abcdef0123": 12 }, proxy_sse_connections: 5,
    proxy_ratelimited_total: { ip: 3 }, proxy_node_ready: { "node-1": 1, "node-2": 0 }, unknown_name: 9,
  };
  M.registerStats(r, () => st, M.STATS_SPECS.proxy);
  let p = parseExposition(await r.metricsText());
  const v = (n, l = {}) => { const s = p.samples.find(x => x.name === n && Object.entries(l).every(([k, y]) => x.labels[k] === y)); return s && s.value; };
  assert.equal(v("trellis_proxy_requests_total", { node: "node-1", code_class: "2xx" }), 10);
  assert.equal(v("trellis_proxy_requests_total", { node: "node-2", code_class: "4xx" }), 3);
  assert.equal(v("trellis_proxy_move_lag_seconds", { namespace_hash_prefix: "01234567" }), 12, "only the first 8 hex characters");
  assert.equal(v("trellis_proxy_node_ready", { node: "node-2" }), 0);
  assert.equal(p.types.trellis_proxy_map_version, "gauge"); assert.equal(p.types.trellis_proxy_lookup_misses_total, "counter");
  assert.ok(!p.samples.some(s => s.name.includes("unknown_name")));
  st = { proxy_node_ready: { "node-1": 1 } }; // a node left the map: its series go
  p = parseExposition(await r.metricsText());
  assert.equal(v("trellis_proxy_node_ready", { node: "node-2" }), undefined);
  const r2 = M.createRegistry();
  M.registerStats(r2, () => ({ control_is_leader: 1, control_nodes: { active: 2, weird: 1 }, control_lease_renew_failures_total: 0, control_admin_sessions: 1 }), M.STATS_SPECS.control);
  const t2 = await r2.metricsText();
  assert.match(t2, /trellis_control_nodes\{state="active"\} 2/); assert.match(t2, /trellis_control_nodes\{state="other"\} 1/);
  const r3 = M.createRegistry();
  M.registerStats(r3, () => { throw new Error("component gone"); }, M.STATS_SPECS.node);
  parseExposition(await r3.metricsText()); // still a valid exposition
});

test("OOPS-M09 listener config: off by default; loopback without token; non-loopback needs a token (fail closed)", () => {
  assert.equal(M.metricsConfig({}), null);
  assert.deepEqual(M.metricsConfig({ TRELLIS_METRICS: "1" }), { host: "127.0.0.1", port: 9464, token: null });
  assert.throws(() => M.metricsConfig({ TRELLIS_METRICS: "1", TRELLIS_METRICS_ADDR: "0.0.0.0:9464" }), /needs TRELLIS_METRICS_TOKEN/);
  assert.throws(() => M.metricsConfig({ TRELLIS_METRICS: "1", TRELLIS_METRICS_ADDR: "0.0.0.0:9464", TRELLIS_METRICS_TOKEN: "short" }), /at least 16/);
  assert.throws(() => M.metricsConfig({ TRELLIS_METRICS: "1", TRELLIS_METRICS_ADDR: "nonsense" }), /host:port/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oops-m-")); const f = path.join(dir, "tok");
  fs.writeFileSync(f, "metrics-token-0123456789abcdef\n");
  assert.deepEqual(M.metricsConfig({ TRELLIS_METRICS: "1", TRELLIS_METRICS_ADDR: "[::]:9465", TRELLIS_METRICS_TOKEN_FILE: f }), { host: "::", port: 9465, token: "metrics-token-0123456789abcdef" });
  assert.equal(M.metricsConfig({ TRELLIS_METRICS: "1", TRELLIS_METRICS_ADDR: "[::1]:9464" }).host, "::1");
});

test("OOPS-M10 listener: only GET/HEAD /metrics, bearer token checked, correct content type", async () => {
  const r = M.createRegistry(); r.gauge("t_up", "u").set({}, 1);
  const tok = "metrics-token-0123456789abcdef";
  const srv = await M.startMetricsServer({ registry: r, env: { TRELLIS_METRICS: "1", TRELLIS_METRICS_ADDR: "127.0.0.1:0", TRELLIS_METRICS_TOKEN: tok } });
  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    assert.equal((await fetch(base + "/metrics")).status, 401);
    assert.equal((await fetch(base + "/metrics", { headers: { Authorization: "Bearer wrong-token-0123456789" } })).status, 401);
    const ok = await fetch(base + "/metrics", { headers: { Authorization: "Bearer " + tok } });
    assert.equal(ok.status, 200); assert.equal(ok.headers.get("content-type"), M.CONTENT_TYPE);
    assert.match(await ok.text(), /t_up 1/);
    assert.equal((await fetch(base + "/", { headers: { Authorization: "Bearer " + tok } })).status, 404);
    assert.equal((await fetch(base + "/metrics", { method: "POST", headers: { Authorization: "Bearer " + tok } })).status, 404);
  } finally { srv.close(); }
  assert.equal(await M.startMetricsServer({ registry: r, env: {} }), null, "off without TRELLIS_METRICS=1");
});

