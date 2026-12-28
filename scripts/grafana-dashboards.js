#!/usr/bin/env node
/* Grafana dashboards for Trellis (package o-ops), generated so their JSON stays uniform and every query uses the metric
 * names the server exports (server/src/node-metrics.js, server/src/metrics.js STATS_SPECS).
 *   node scripts/grafana-dashboards.js           write deploy/observability/grafana/dashboards/*.json (and the same files
 *                                                into deploy/helm/trellis/files/dashboards for the chart's ConfigMap)
 *   node scripts/grafana-dashboards.js --check   exit 1 when a committed dashboard differs from the generated one
 * Dashboards: overview, node, replication / HA, proxy and cluster, SLOs. Each has a data-source variable (so it imports
 * into any Grafana) and instance / pair filters where they make sense.
 * Tests: deploy/test/observability.test.js (valid JSON, every query references a known metric or recording rule).
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const OUT = path.join(__dirname, "..", "deploy", "observability", "grafana", "dashboards");
// the Helm chart ships the same files (metrics.grafanaDashboards: a ConfigMap for Grafana's dashboard sidecar); a chart
// can only read files inside its own folder, so they are written there as well
const CHART_OUT = path.join(__dirname, "..", "deploy", "helm", "trellis", "files", "dashboards");
const DS = { type: "prometheus", uid: "${datasource}" };

/** A time-series panel. targets: [[expr, legend]]; unit: a Grafana unit id. */
function ts(title, targets, unit = "short", w = 12, extra = {}) {
  return Object.assign({ type: "timeseries", title, datasource: DS, gridPos: { w, h: 8 }, fieldConfig: { defaults: { unit }, overrides: [] }, options: { legend: { displayMode: "list", placement: "bottom" }, tooltip: { mode: "multi" } }, targets: targets.map(([expr, legendFormat], i) => ({ refId: String.fromCharCode(65 + i), expr, legendFormat, datasource: DS })) }, extra);
}
/** A single-value panel with thresholds [[value, color]] (first value null = base). */
function stat(title, expr, unit = "short", thresholds = [[null, "green"]], w = 6) {
  return { type: "stat", title, datasource: DS, gridPos: { w, h: 4 }, fieldConfig: { defaults: { unit, thresholds: { mode: "absolute", steps: thresholds.map(([value, color]) => ({ value, color })) } }, overrides: [] }, options: { reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false }, colorMode: "background", graphMode: "none" }, targets: [{ refId: "A", expr, datasource: DS }] };
}
/** A row header. */
const row = title => ({ type: "row", title, collapsed: false, gridPos: { w: 24, h: 1 }, panels: [] });

/** Lay panels out left to right, wrapping at 24 columns; ids in order. */
function layout(panels) {
  let x = 0, y = 0, rowH = 0;
  return panels.map((p, i) => {
    const g = p.gridPos;
    if (p.type === "row" || x + g.w > 24) { y += rowH; x = 0; rowH = 0; }
    const out = Object.assign({}, p, { id: i + 1, gridPos: { x, y, w: g.w, h: g.h } });
    x += g.w; rowH = Math.max(rowH, g.h);
    if (p.type === "row") { y += g.h; x = 0; rowH = 0; }
    return out;
  });
}
/** Template variables: data source, and optionally instance / pair from a metric. */
function vars(withInstance, withPair) {
  const list = [{ name: "datasource", label: "Data source", type: "datasource", query: "prometheus", current: {}, hide: 0 }];
  if (withPair) list.push({ name: "pair", label: "Pair", type: "query", datasource: DS, query: { query: "label_values(trellis_ha_role, trellis_pair)", refId: "pair" }, definition: "label_values(trellis_ha_role, trellis_pair)", includeAll: true, multi: true, allValue: ".*", refresh: 2, current: {}, hide: 0 });
  if (withInstance) list.push({ name: "instance", label: "Instance", type: "query", datasource: DS, query: { query: 'label_values(trellis_build_info{component="node"}, instance)', refId: "instance" }, definition: 'label_values(trellis_build_info{component="node"}, instance)', includeAll: true, multi: true, allValue: ".*", refresh: 2, current: {}, hide: 0 });
  return { list };
}
/** A dashboard document. */
function dashboard(uid, title, panels, v, tags = []) {
  return { uid, title, tags: ["trellis"].concat(tags), timezone: "browser", schemaVersion: 39, version: 1, editable: false, graphTooltip: 1, refresh: "30s", time: { from: "now-6h", to: "now" }, templating: v, annotations: { list: [] }, links: [{ title: "Runbooks", url: "https://github.com/walshd1/trellis/blob/main/docs/RUNBOOKS.md", type: "link", targetBlank: true }], panels: layout(panels) };
}

const I = 'instance=~"$instance"';
const DASHBOARDS = {
  "trellis-overview": dashboard("trellis-overview", "Trellis: overview", [
    stat("Ready servers", "sum(trellis_ready)", "short", [[null, "red"], [1, "green"]]),
    stat("Sync success (1 h)", "1 - trellis:sync_errors:ratio_rate1h", "percentunit", [[null, "red"], [0.999, "green"]]),
    stat("Sync p99 (5 m)", "trellis:sync_latency:p99_5m", "s", [[null, "green"], [0.3, "red"]]),
    stat("Firing alerts", 'count(ALERTS{alertstate="firing", alertname=~"Trellis.*"}) or vector(0)', "short", [[null, "green"], [1, "red"]]),
    row("Traffic"),
    ts("Requests by status class", [["sum by (code_class) (rate(trellis_http_requests_total[5m]))", "{{code_class}}"]], "reqps"),
    ts("Requests by route group", [["sum by (group) (rate(trellis_http_requests_total[5m]))", "{{group}}"]], "reqps"),
    ts("Open live-update streams", [["sum by (channel) (trellis_sse_connections)", "{{channel}}"]]),
    ts("Auth failures and rate limits", [["sum(rate(trellis_auth_failures_total[5m]))", "auth failures"], ["sum by (reason) (rate(trellis_ratelimited_total[5m]))", "429 {{reason}}"]], "reqps"),
    row("Capacity"),
    ts("Data volume used", [["1 - trellis_data_disk_available_bytes / trellis_data_disk_total_bytes", "{{instance}}"]], "percentunit"),
    ts("Largest share of a storage budget", [["trellis_quota_max_used_ratio", "{{instance}}"]], "percentunit"),
    // one series per node, so a cluster's slow or failing node stands out (the node dashboard drills into one)
    row("Per node"),
    ts("Ready per node", [['max by (instance) (trellis_ready{job="trellis-node"})', "{{instance}}"]]),
    ts("Server-error ratio per node", [['sum by (instance) (rate(trellis_http_requests_total{code_class="5xx"}[5m])) / clamp_min(sum by (instance) (rate(trellis_http_requests_total[5m])), 1e-9)', "{{instance}}"]], "percentunit"),
    ts("HTTP p95 per node", [['histogram_quantile(0.95, sum by (instance, le) (rate(trellis_http_request_duration_seconds_bucket{group!~"health|web"}[5m])))', "{{instance}}"]], "s"),
    ts("Sync p99 per node", [["histogram_quantile(0.99, sum by (instance, le) (rate(trellis_sync_duration_seconds_bucket[5m])))", "{{instance}}"]], "s"),
    ts("Failed sync uploads per node", [['sum by (instance) (rate(trellis_sync_requests_total{op=~"data_put|delta", outcome="error"}[5m]))', "{{instance}}"]], "reqps"),
    ts("Event-loop p99 per node", [['nodejs_eventloop_lag_p99_seconds{job="trellis-node"}', "{{instance}}"]], "s"),
  ], vars(false, false)),
  "trellis-node": dashboard("trellis-node", "Trellis: node", [
    stat("Role primary", `max(trellis_ha_role{role="primary", ${I}})`, "short", [[null, "blue"]]),
    stat("Ready", `min(trellis_ready{${I}})`, "short", [[null, "red"], [1, "green"]]),
    stat("Audit chain intact", `min(trellis_audit_chain_ok{${I}})`, "short", [[null, "red"], [1, "green"]]),
    stat("Hours since last backup", `(time() - max(trellis_backup_last_success_timestamp_seconds{${I}})) / 3600`, "h", [[null, "green"], [26, "red"]]),
    row("Requests"),
    ts("Requests by group and status", [[`sum by (group, code_class) (rate(trellis_http_requests_total{${I}}[5m]))`, "{{group}} {{code_class}}"]], "reqps", 24),
    ts("Latency p50 / p95 / p99 by group", [[`histogram_quantile(0.5, sum by (le, group) (rate(trellis_http_request_duration_seconds_bucket{${I}}[5m])))`, "p50 {{group}}"], [`histogram_quantile(0.95, sum by (le, group) (rate(trellis_http_request_duration_seconds_bucket{${I}}[5m])))`, "p95 {{group}}"], [`histogram_quantile(0.99, sum by (le, group) (rate(trellis_http_request_duration_seconds_bucket{${I}}[5m])))`, "p99 {{group}}"]], "s"),
    ts("Sync latency p95 / p99 by operation", [[`histogram_quantile(0.95, sum by (le, op) (rate(trellis_sync_duration_seconds_bucket{${I}}[5m])))`, "p95 {{op}}"], [`histogram_quantile(0.99, sum by (le, op) (rate(trellis_sync_duration_seconds_bucket{${I}}[5m])))`, "p99 {{op}}"]], "s"),
    ts("Sync requests by operation and outcome", [[`sum by (op, outcome) (rate(trellis_sync_requests_total{${I}}[5m]))`, "{{op}} {{outcome}}"]], "reqps"),
    ts("Rate-limited requests by limit", [[`sum by (instance, reason) (rate(trellis_ratelimited_total{${I}}[5m]))`, "{{instance}} {{reason}}"]], "reqps"),
    ts("Open live-update streams against the cap", [[`trellis_sse_connections{${I}}`, "{{instance}} {{channel}}"], [`trellis_sse_connections_limit{${I}}`, "cap {{instance}} {{channel}}"]]),
    ts("In-flight requests", [[`trellis_http_in_flight_requests{${I}}`, "{{instance}}"]]),
    ts("Security events", [[`sum(rate(trellis_auth_failures_total{${I}}[5m]))`, "auth failures"], [`sum(increase(trellis_auth_lockouts_total{${I}}[5m]))`, "lock-outs"], [`sum(increase(trellis_admin_auth_failures_total{${I}}[5m]))`, "admin failures"]]),
    row("Jobs"),
    ts("Job runs and failures", [[`sum by (task) (increase(trellis_job_runs_total{${I}}[15m]))`, "runs {{task}}"], [`sum by (task) (increase(trellis_job_failures_total{${I}}[15m]))`, "failures {{task}}"]]),
    ts("Time since last successful job run", [[`time() - trellis_job_last_success_timestamp_seconds{${I}}`, "{{task}}"]], "s"),
    ts("Outgoing webhooks", [[`sum by (outcome) (increase(trellis_webhook_deliveries_total{${I}}[15m]))`, "{{outcome}}"], [`sum(trellis_webhook_queue_depth{${I}})`, "waiting"]]),
    ts("Clock offset from Prometheus, and client clock warnings", [[`trellis_time_seconds{${I}} - timestamp(trellis_time_seconds{${I}})`, "offset {{instance}}"], [`sum(increase(trellis_sync_clock_skew_warnings_total{${I}}[1h]))`, "client warnings / h"]]),
    row("Process"),
    ts("Event-loop delay", [[`nodejs_eventloop_lag_p99_seconds{${I}}`, "p99 {{instance}}"], [`nodejs_eventloop_lag_max_seconds{${I}}`, "max {{instance}}"]], "s"),
    ts("Memory against its limits", [[`process_resident_memory_bytes{${I}}`, "rss {{instance}}"], [`process_memory_limit_bytes{${I}} > 0`, "container limit {{instance}}"], [`nodejs_heap_used_bytes{${I}}`, "heap {{instance}}"], [`nodejs_heap_size_limit_bytes{${I}}`, "heap limit {{instance}}"]], "bytes"),
    ts("Process restarts (1 h)", [[`changes(process_start_time_seconds{${I}}[1h])`, "{{instance}}"]]),
    ts("CPU", [[`rate(process_cpu_seconds_total{${I}}[5m])`, "{{instance}}"]], "percentunit"),
    ts("GC time", [[`sum by (kind) (rate(nodejs_gc_duration_seconds_total{${I}}[5m]))`, "{{kind}}"]], "percentunit"),
  ], vars(true, false), ["node"]),
  "trellis-ha": dashboard("trellis-ha", "Trellis: replication and HA", [
    stat("Primaries", 'count(trellis_ha_role{role="primary", trellis_pair=~"$pair"} == 1) or vector(0)', "short", [[null, "red"], [1, "green"], [2, "red"]]),
    stat("Fenced servers", 'sum(trellis_ha_fenced{trellis_pair=~"$pair"}) or vector(0)', "short", [[null, "green"], [1, "red"]]),
    stat("Standby lag (max)", 'max(trellis_ha_replication_lag_seconds{trellis_pair=~"$pair"}) or vector(0)', "s", [[null, "green"], [60, "red"]]),
    stat("Epoch", 'max(trellis_ha_epoch{trellis_pair=~"$pair"})', "short", [[null, "blue"]]),
    stat("Failovers (24 h)", 'sum(changes(trellis_ha_epoch{trellis_pair=~"$pair"}[1d])) or vector(0)', "short", [[null, "green"], [1, "orange"]]),
    ts("Role per server", [['max by (instance, role) (trellis_ha_role{trellis_pair=~"$pair"}) == 1', "{{instance}} {{role}}"]], "short", 24),
    ts("Standby lag (seconds)", [['trellis_ha_replication_lag_seconds{trellis_pair=~"$pair"}', "{{instance}}"]], "s"),
    ts("Standby lag (changes)", [['trellis_ha_replication_lag_changes{trellis_pair=~"$pair"}', "{{instance}}"]]),
    ts("Readiness", [['trellis_ready{trellis_pair=~"$pair"}', "{{instance}}"]]),
    ts("Replication and fencing alerts", [['max by (instance, code) (trellis_ha_alert{trellis_pair=~"$pair"})', "{{instance}} {{code}}"]]),
    ts("Peer reachable", [['trellis_ha_peer_reachable{trellis_pair=~"$pair"}', "{{instance}}"]]),
    ts("Epoch over time", [['trellis_ha_epoch{trellis_pair=~"$pair"}', "{{instance}}"]]),
  ], vars(false, true), ["ha"]),
  "trellis-cluster": dashboard("trellis-cluster", "Trellis: proxy and cluster", [
    stat("Proxies up", 'sum(up{job="trellis-proxy"}) or vector(0)', "short", [[null, "red"], [1, "green"]]),
    stat("Control leader", "max(trellis_control_is_leader) or vector(0)", "short", [[null, "red"], [1, "green"]]),
    stat("Node map version", "max(trellis_proxy_map_version)", "short", [[null, "blue"]]),
    stat("Library moves", "max(trellis_proxy_moves_in_progress) or vector(0)", "short", [[null, "green"], [1, "orange"]]),
    row("Proxy"),
    ts("Forwarded requests by node and status", [["sum by (node, code_class) (rate(trellis_proxy_requests_total[5m]))", "{{node}} {{code_class}}"]], "reqps"),
    ts("Upstream errors by node", [["sum by (node) (rate(trellis_proxy_upstream_errors_total[5m]))", "{{node}}"]], "reqps"),
    ts("Nodes ready (as the proxies see them)", [["min by (node) (trellis_proxy_node_ready)", "{{node}}"]]),
    ts("Secret index", [["max(trellis_proxy_index_entries)", "entries"], ["sum(rate(trellis_proxy_lookup_misses_total[5m]))", "misses/s"]]),
    ts("Proxy streams and 429s", [["sum(trellis_proxy_sse_connections)", "streams"], ["sum by (reason) (rate(trellis_proxy_ratelimited_total[5m]))", "429 {{reason}}"]]),
    ts("Library move lag", [["max by (namespace_hash_prefix) (trellis_proxy_move_lag_seconds)", "{{namespace_hash_prefix}}"]], "s"),
    row("Control and nodes"),
    ts("Nodes by state", [["max by (state) (trellis_control_nodes)", "{{state}}"]]),
    ts("Lease renew failures", [["sum(increase(trellis_control_lease_renew_failures_total[15m]))", "failures"]]),
    ts("Admin sessions", [["max(trellis_control_admin_sessions)", "sessions"]]),
    ts("Libraries per node", [["trellis_node_libraries", "{{instance}}"], ["sum(increase(trellis_node_index_publish_failures_total[15m]))", "index publish failures"]]),
  ], vars(false, false), ["cluster"]),
  "trellis-slo": dashboard("trellis-slo", "Trellis: SLOs", [
    stat("Availability, 30 d window (approx. 3 d)", "1 - trellis:sync_errors:ratio_rate3d", "percentunit", [[null, "red"], [0.999, "green"]]),
    stat("Error budget left (3 d)", "1 - trellis:sync_errors:ratio_rate3d / 0.001", "percentunit", [[null, "red"], [0.25, "orange"], [0.5, "green"]]),
    stat("Fast requests (< 300 ms, 3 d)", "1 - trellis:sync_slow:ratio_rate3d", "percentunit", [[null, "red"], [0.99, "green"]]),
    stat("Latency budget left (3 d)", "1 - trellis:sync_slow:ratio_rate3d / 0.01", "percentunit", [[null, "red"], [0.25, "orange"], [0.5, "green"]]),
    ts("Availability burn rate (1 = budget used exactly in 30 days)", [["trellis:sync_errors:ratio_rate1h / 0.001", "1 h"], ["trellis:sync_errors:ratio_rate6h / 0.001", "6 h"], ["trellis:sync_errors:ratio_rate1d / 0.001", "1 d"]], "short"),
    ts("Latency burn rate", [["trellis:sync_slow:ratio_rate1h / 0.01", "1 h"], ["trellis:sync_slow:ratio_rate6h / 0.01", "6 h"], ["trellis:sync_slow:ratio_rate1d / 0.01", "1 d"]], "short"),
    ts("Sync p99 against the 300 ms objective", [["trellis:sync_latency:p99_5m", "p99"], ["vector(0.3)", "objective"]], "s"),
    ts("Sync requests by outcome", [["sum by (outcome) (rate(trellis_sync_requests_total[5m]))", "{{outcome}}"]], "reqps"),
  ], vars(false, false), ["slo"]),
};

/** The JSON text of each dashboard file → {file: text}. */
function generated() {
  const out = {};
  for (const [name, d] of Object.entries(DASHBOARDS)) out[name + ".json"] = JSON.stringify(d, null, 1) + "\n";
  return out;
}

if (require.main === module) {
  const files = generated();
  if (process.argv.includes("--check")) {
    let bad = 0;
    for (const dir of [OUT, CHART_OUT]) for (const [f, text] of Object.entries(files)) { let cur = ""; try { cur = fs.readFileSync(path.join(dir, f), "utf8"); } catch (e) { /* missing */ } if (cur !== text) { console.error(`out of date: ${path.relative(process.cwd(), path.join(dir, f))} (run node scripts/grafana-dashboards.js)`); bad++; } }
    for (const f of fs.readdirSync(CHART_OUT)) if (!files[f]) { console.error(`stale: ${f} in the chart's files/dashboards`); bad++; }
    process.exit(bad ? 1 : 0);
  }
  for (const dir of [OUT, CHART_OUT]) {
    fs.mkdirSync(dir, { recursive: true });
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), text);
    console.log(`wrote ${Object.keys(files).length} dashboards to ${path.relative(process.cwd(), dir)}`);
  }
}
module.exports = { generated, OUT, CHART_OUT };
