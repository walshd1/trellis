/* Observability configuration: alert rules, runbooks, metric names, dashboards, scrape and alerting config (package o-ops).
 * Static checks that need no Prometheus: every alert has a severity, summary, description and a runbook_url whose anchor
 * exists in docs/RUNBOOKS.md (and every runbook section belongs to an alert); every metric an expression or dashboard
 * query names is one the server exports (server/src/node-metrics.js, server/src/metrics.js process metrics and
 * STATS_SPECS) or a recording rule; the SLO rules carry the objectives (99.9 %, 300 ms) and all four burn windows;
 * dashboards are current (scripts/grafana-dashboards.js --check) and unique; Prometheus / Alertmanager / Grafana
 * provisioning parse. promtool and amtool run the same files for real in deploy/test/tools.test.js.
 * Run: node --test deploy/test/observability.test.js
 * Test ids: OOPS-B01..B08.
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const YAML = require("yaml");

const ROOT = path.join(__dirname, "..", "..");
const OBS = path.join(ROOT, "deploy", "observability");
const RULE_FILES = fs.readdirSync(path.join(OBS, "rules")).filter(f => f.endsWith(".yml"));
const rules = RULE_FILES.flatMap(f => YAML.parse(fs.readFileSync(path.join(OBS, "rules", f), "utf8")).groups.flatMap(g => g.rules.map(r => Object.assign({ file: f, group: g.name }, r))));
const alerts = rules.filter(r => r.alert);
const records = new Set(rules.filter(r => r.record).map(r => r.record));
const RUNBOOKS = fs.readFileSync(path.join(ROOT, "docs", "RUNBOOKS.md"), "utf8");
const RUNBOOK_BASE = "https://github.com/walshd1/trellis/blob/main/docs/RUNBOOKS.md#";

/** Every metric name the Trellis components export, with the _bucket/_sum/_count series of histograms. */
function knownMetrics() {
  const names = new Set();
  const src = ["node-metrics.js", "metrics.js"].map(f => fs.readFileSync(path.join(ROOT, "server", "src", f), "utf8")).join("\n");
  for (const m of src.matchAll(/(counter|gauge|histogram)\(\s*"((?:trellis|nodejs|process)_[a-z0-9_]+)"/g)) {
    names.add(m[2]);
    if (m[1] === "histogram") for (const s of ["_bucket", "_sum", "_count"]) names.add(m[2] + s);
  }
  const { STATS_SPECS } = require(path.join(ROOT, "server", "src", "metrics.js"));
  for (const spec of Object.values(STATS_SPECS)) for (const k of Object.keys(spec)) names.add(`trellis_${k}`);
  return names;
}
const KNOWN = knownMetrics();
// the PromQL name extractor is shared with the live check (deploy/test/monitoring-live.test.js)
const { metricsIn, EXTERNAL } = require("./promql-names");
/** Assert that every metric an expression names is exported, a recording rule or one of Prometheus' own series. */
const checkKnown = (where, expr) => { for (const n of metricsIn(expr)) assert.ok(KNOWN.has(n) || records.has(n) || EXTERNAL.has(n), `${where}: unknown metric ${n} in ${String(expr).slice(0, 160)}`); };

test("OOPS-B01 every alert has severity, summary, description and a runbook_url that resolves in docs/RUNBOOKS.md", () => {
  assert.ok(alerts.length >= 30, `alerts: ${alerts.length}`);
  const anchors = new Set([...RUNBOOKS.matchAll(/^#{2,4} (.+)$/gm)].map(m => m[1].trim().toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-")));
  for (const a of alerts) {
    assert.match(a.alert, /^Trellis[A-Z][A-Za-z0-9]+$/, a.alert);
    assert.ok(["critical", "warning", "info"].includes(a.labels && a.labels.severity), `${a.alert}: severity`);
    assert.ok(a.annotations && a.annotations.summary && a.annotations.description, `${a.alert}: summary and description`);
    assert.equal(a.annotations.runbook_url, RUNBOOK_BASE + a.alert.toLowerCase(), `${a.alert}: runbook_url`);
    assert.ok(anchors.has(a.alert.toLowerCase()), `${a.alert}: no "### ${a.alert}" section in docs/RUNBOOKS.md`);
    assert.ok(RUNBOOKS.includes(`](#${a.alert.toLowerCase()})`), `${a.alert}: missing from the RUNBOOKS.md contents`);
  }
  assert.equal(new Set(alerts.map(a => a.alert)).size, alerts.length, "alert names are unique");
  const sections = [...RUNBOOKS.matchAll(/^### (Trellis\w+)$/gm)].map(m => m[1]);
  for (const s of sections) assert.ok(alerts.some(a => a.alert === s), `RUNBOOKS.md section ${s} has no alert`);
});

test("OOPS-B02 every expression names only exported metrics, recording rules or Prometheus' own series", () => {
  for (const r of rules) checkKnown(r.alert || r.record, r.expr);
  // sanity: the extractor finds names and would catch a typo
  assert.deepEqual([...metricsIn('sum by (instance) (rate(trellis_http_requests_total{code_class="5xx"}[5m])) / up')], ["trellis_http_requests_total", "up"]);
  assert.ok(!KNOWN.has("trellis_http_request_total"));
});

test("OOPS-B03 label safety in rules: no high-cardinality grouping, the reserved job label is not a metric label", () => {
  const exprs = rules.map(r => String(r.expr)).join("\n");
  for (const bad of ["path", "url", "token", "ip", "user", "library", "namespace_hash"]) assert.doesNotMatch(exprs, new RegExp(`by \\([^)]*\\b${bad}\\b`), `grouping by ${bad}`);
  const src = fs.readFileSync(path.join(ROOT, "server", "src", "node-metrics.js"), "utf8");
  assert.doesNotMatch(src, /labels: \{[^}]*\bjob\b\s*:/, "a metric label named job collides with Prometheus' target label");
});

test("OOPS-B04 SLO rules: 99.9 % availability and 300 ms latency, all four multi-window burn pairs", () => {
  const slo = rules.filter(r => r.file === "trellis-slo.rules.yml");
  for (const w of ["5m", "30m", "1h", "2h", "6h", "1d", "3d"]) {
    assert.ok(records.has(`trellis:sync_errors:ratio_rate${w}`), `errors ${w}`);
    assert.ok(records.has(`trellis:sync_slow:ratio_rate${w}`), `slow ${w}`);
  }
  assert.ok(slo.filter(r => r.record && r.record.startsWith("trellis:sync_slow")).every(r => /le="0\.3"/.test(r.expr)), "latency threshold 0.3 s");
  const { DEFAULT_BUCKETS } = require(path.join(ROOT, "server", "src", "metrics.js"));
  assert.ok(DEFAULT_BUCKETS.includes(0.3), "the histogram has a 0.3 s bucket");
  const byName = Object.fromEntries(slo.filter(r => r.alert).map(r => [r.alert, r.expr.replace(/\s+/g, " ")]));
  assert.match(byName.TrellisSyncAvailabilityBurnFast, /ratio_rate1h > \(14\.4 \* 0\.001\).*ratio_rate5m > \(14\.4 \* 0\.001\).*ratio_rate6h > \(6 \* 0\.001\).*ratio_rate30m > \(6 \* 0\.001\)/);
  assert.match(byName.TrellisSyncAvailabilityBurnSlow, /ratio_rate1d > \(3 \* 0\.001\).*ratio_rate2h > \(3 \* 0\.001\).*ratio_rate3d > 0\.001.*ratio_rate6h > 0\.001/);
  assert.match(byName.TrellisSyncLatencyBurnFast, /ratio_rate1h > \(14\.4 \* 0\.01\).*ratio_rate5m > \(14\.4 \* 0\.01\)/);
  assert.match(byName.TrellisSyncLatencyBurnSlow, /ratio_rate1d > \(3 \* 0\.01\)/);
});

test("OOPS-B05 Grafana dashboards: current with their generator, valid, unique uids, queries use known metrics", () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "grafana-dashboards.js"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const dir = path.join(OBS, "grafana", "dashboards");
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".json"));
  assert.deepEqual(files.sort(), ["trellis-cluster.json", "trellis-ha.json", "trellis-node.json", "trellis-overview.json", "trellis-slo.json"]);
  const uids = new Set();
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    assert.ok(d.uid && !uids.has(d.uid), `${f}: uid`); uids.add(d.uid);
    assert.ok(d.title && Array.isArray(d.panels) && d.panels.length > 0, `${f}: panels`);
    assert.ok(d.templating.list.some(v => v.name === "datasource" && v.type === "datasource"), `${f}: datasource variable`);
    for (const p of d.panels) for (const t of p.targets || []) {
      assert.equal(t.datasource.uid, "${datasource}", `${f}: ${p.title} datasource (the dashboard variable)`);
      checkKnown(`${f}: ${p.title}`, t.expr.replace(/\$__rate_interval|\$__interval|\$__range/g, "5m").replace(/\$\w+/g, "x"));
    }
  }
});

test("OOPS-B06 prometheus.yml: the three Trellis jobs, metrics token from a file, the blackbox probe, the rule files", () => {
  const p = YAML.parse(fs.readFileSync(path.join(OBS, "prometheus", "prometheus.yml"), "utf8"));
  const jobs = Object.fromEntries(p.scrape_configs.map(j => [j.job_name, j]));
  for (const j of ["trellis-node", "trellis-proxy", "trellis-control"]) {
    assert.ok(jobs[j], j);
    assert.equal(jobs[j].authorization.credentials_file, "/run/secrets/metrics_token", `${j}: token from a file, never inline`);
    assert.equal(jobs[j].authorization.credentials, undefined);
  }
  assert.ok(jobs["trellis-blackbox"], "blackbox job");
  assert.deepEqual(p.rule_files, ["/etc/prometheus/rules/*.rules.yml"]);
  assert.match(fs.readFileSync(path.join(ROOT, "server", "docker-compose.observability.yml"), "utf8"), /observability\/rules:\/etc\/prometheus\/rules:ro/, "the rules folder is mounted where rule_files points");
  assert.ok(p.alerting.alertmanagers.length > 0);
});

test("OOPS-B07 alertmanager.yml routes by severity, groups by alert and pair, holds no secret", () => {
  const text = fs.readFileSync(path.join(OBS, "alertmanager", "alertmanager.yml"), "utf8");
  const a = YAML.parse(text);
  assert.ok(a.route && a.route.receiver && Array.isArray(a.route.routes));
  assert.ok(a.route.group_by.includes("alertname"));
  assert.ok(JSON.stringify(a.route.routes).includes("critical"), "a route for critical alerts");
  const names = new Set(a.receivers.map(r => r.name));
  const walk = rt => { assert.ok(names.has(rt.receiver || a.route.receiver), `receiver ${rt.receiver}`); (rt.routes || []).forEach(walk); };
  walk(a.route);
  assert.doesNotMatch(text.replace(/^\s*#.*$/gm, ""), /(api_key|password|token|secret)\s*:\s*\S/i, "secrets go in *_file settings");
});

test("OOPS-B08 Grafana provisioning: the default datasource, dashboards from the mounted folder", () => {
  const ds = YAML.parse(fs.readFileSync(path.join(OBS, "grafana", "provisioning", "datasources", "prometheus.yml"), "utf8"));
  assert.equal(ds.datasources[0].uid, "trellis-prometheus");
  const db = YAML.parse(fs.readFileSync(path.join(OBS, "grafana", "provisioning", "dashboards", "trellis.yml"), "utf8"));
  assert.equal(db.providers[0].options.path, "/var/lib/grafana-dashboards");
  const compose = fs.readFileSync(path.join(ROOT, "server", "docker-compose.observability.yml"), "utf8");
  assert.match(compose, /grafana\/dashboards:\/var\/lib\/grafana-dashboards:ro/);
});

test("OOPS-B09 the chart's Grafana dashboards: same files, a ConfigMap behind metrics.grafanaDashboards (off by default)", () => {
  const chartDir = path.join(ROOT, "deploy", "helm", "trellis", "files", "dashboards");
  const dir = path.join(OBS, "grafana", "dashboards");
  assert.deepEqual(fs.readdirSync(chartDir).sort(), fs.readdirSync(dir).sort());
  for (const f of fs.readdirSync(dir)) assert.equal(fs.readFileSync(path.join(chartDir, f), "utf8"), fs.readFileSync(path.join(dir, f), "utf8"), `files/dashboards/${f}: run node scripts/grafana-dashboards.js`);
  const values = YAML.parse(fs.readFileSync(path.join(ROOT, "deploy", "helm", "trellis", "values.yaml"), "utf8"));
  assert.equal(values.metrics.grafanaDashboards.enabled, false, "off by default");
  assert.equal(values.metrics.grafanaDashboards.labels.grafana_dashboard, "1", "the Grafana sidecar's default label");
  const tpl = fs.readFileSync(path.join(ROOT, "deploy", "helm", "trellis", "templates", "monitoring.yaml"), "utf8");
  assert.match(tpl, /\{\{- if \.Values\.metrics\.grafanaDashboards\.enabled \}\}\n---\n[\s\S]*kind: ConfigMap[\s\S]*\.Files\.Glob "files\/dashboards\/\*\.json"/);
  // the rendered examples keep it off (they would otherwise carry every dashboard), so the default render is unchanged
  for (const m of ["single", "ha", "cluster"]) {
    const v = YAML.parse(fs.readFileSync(path.join(ROOT, "deploy", "k8s", `values-${m}.yaml`), "utf8"));
    assert.ok(!(v.metrics && v.metrics.grafanaDashboards && v.metrics.grafanaDashboards.enabled), `values-${m}.yaml`);
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "deploy", "k8s", m, "trellis.yaml"), "utf8"), /name: trellis-dashboards/);
  }
});

test("OOPS-B10 the rendered manifests carry the current rules (Helm's toYaml, reproduced by scripts/helm-toyaml.js)", () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "helm-toyaml.js"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // the emitter's go-yaml v2 rules on a few shapes: sorted keys, unindented sequences, quoting, literal blocks, folding
  const { toYaml } = require(path.join(ROOT, "scripts", "helm-toyaml.js"));
  assert.equal(toYaml([{ name: "g", rules: [{ record: "r", expr: "up" }] }]), "- name: g\n  rules:\n  - expr: up\n    record: r");
  assert.equal(toYaml({ a: "{{ $labels.x }}: it's", b: "true", c: "x\ny\n", d: "x\ny" }), "a: '{{ $labels.x }}: it''s'\nb: \"true\"\nc: |\n  x\n  y\nd: |-\n  x\n  y");
  // go-yaml folds at the first space found once the line is already past column 80 (here column 82), not before it
  assert.equal(toYaml({ k: "word ".repeat(20).trim() }), "k: " + "word ".repeat(15) + "word\n  word word word word");
});

test("OOPS-B11 coverage: every signal family has an alert, and the dashboards show each node separately", () => {
  const names = new Set(alerts.map(a => a.alert));
  for (const a of ["TrellisNodeDown", "TrellisNodeTargetMissing", "TrellisNotReady", "TrellisErrorRateHigh", "TrellisSyncWriteErrors", "TrellisHttpLatencyP95High", "TrellisSyncLatencyP99High", "TrellisEventLoopLag", "TrellisMemoryNearLimit", "TrellisHeapNearLimit", "TrellisSseStreamsNearLimit", "TrellisDiskUsageHigh", "TrellisAuthFailureSpike", "TrellisRateLimitingHigh", "TrellisFailoverOccurred", "TrellisStandbyLagHigh", "TrellisPeerUnreachable", "TrellisWebhookBacklog", "TrellisWebhookDeadLetters", "TrellisClockSkew", "TrellisClientClockSkew", "TrellisTLSCertExpiringSoon"]) assert.ok(names.has(a), a);
  const dash = f => JSON.parse(fs.readFileSync(path.join(OBS, "grafana", "dashboards", f), "utf8"));
  const exprs = d => d.panels.flatMap(p => (p.targets || []).map(t => t.expr)).join("\n");
  const overview = dash("trellis-overview.json");
  const perNode = overview.panels.slice(overview.panels.findIndex(p => p.type === "row" && p.title === "Per node") + 1);
  assert.ok(perNode.length >= 5, "the overview's Per node row");
  for (const p of perNode) assert.match(p.targets[0].expr, /by \(instance|\{job="trellis-node"\}/, `${p.title}: one series per node`);
  const node = exprs(dash("trellis-node.json"));
  for (const m of ["trellis_sse_connections_limit", "process_memory_limit_bytes", "nodejs_heap_size_limit_bytes", "trellis_webhook_deliveries_total", "trellis_webhook_queue_depth", "trellis_time_seconds", "trellis_sync_clock_skew_warnings_total", "trellis_ratelimited_total", "histogram_quantile(0.95"]) assert.ok(node.includes(m), `node dashboard: ${m}`);
  assert.ok(exprs(dash("trellis-ha.json")).includes("changes(trellis_ha_epoch"), "failovers on the HA dashboard");
});
