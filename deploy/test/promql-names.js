/* The metric names the Trellis alert rules and Grafana dashboards use (package o-ops), shared by
 * deploy/test/observability.test.js (static: names declared in the server source) and deploy/test/monitoring-live.test.js
 * (live: names a running server exports).
 *   metricsIn(expr)     the metric names a PromQL expression references
 *   ruleFiles()         every rule of deploy/observability/rules with its file and group
 *   dashboardExprs()    [{where, expr}] of every dashboard query, Grafana variables replaced
 *   usedMetrics()       {names: Set, records: Set} over rules and dashboards (recording rules apart)
 *   EXTERNAL            series that come from Prometheus itself, the blackbox exporter or the kubelet, not from Trellis
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const YAML = require("yaml");

const ROOT = path.join(__dirname, "..", "..");
const OBS = path.join(ROOT, "deploy", "observability");
const EXTERNAL = new Set(["up", "probe_success", "probe_ssl_earliest_cert_expiry", "probe_duration_seconds", "probe_http_status_code", "ALERTS", "container_cpu_cfs_throttled_seconds_total"]);
const PROMQL_WORDS = new Set("sum by without on ignoring group_left group_right and or unless bool offset rate irate increase delta deriv changes resets clamp_min clamp_max min max avg count stddev topk bottomk quantile histogram_quantile label_replace label_join time timestamp vector scalar abs absent absent_over_time avg_over_time max_over_time min_over_time sum_over_time count_over_time last_over_time humanize le inf nan".split(" "));

/** The metric names a PromQL expression references (identifiers that are not functions, keywords, labels or strings). */
function metricsIn(expr) {
  const s = String(expr).replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\{[^}]*\}/g, "{}").replace(/\b(by|without|on|ignoring|group_left|group_right)\s*\([^)]*\)/g, "").replace(/\[[^\]]*\]/g, "").replace(/(^|[^A-Za-z0-9_:])\d+(\.\d+)?(e[+-]?\d+)?/gi, "$1");
  const out = new Set();
  for (const m of s.matchAll(/[A-Za-z_:][A-Za-z0-9_:]*/g)) {
    const w = m[0];
    const next = s.slice(m.index + w.length).match(/^\s*\(/);
    if (next || PROMQL_WORDS.has(w.toLowerCase()) || /^\d/.test(w)) continue;
    out.add(w);
  }
  return out;
}
/** Every rule of the rule files, with {file, group}. */
function ruleFiles() {
  const dir = path.join(OBS, "rules");
  return fs.readdirSync(dir).filter(f => f.endsWith(".yml")).flatMap(f => YAML.parse(fs.readFileSync(path.join(dir, f), "utf8")).groups.flatMap(g => g.rules.map(r => Object.assign({ file: f, group: g.name }, r))));
}
/** Every dashboard query as {where, expr}, with Grafana's interval and template variables replaced by plain values. */
function dashboardExprs() {
  const dir = path.join(OBS, "grafana", "dashboards");
  const out = [];
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".json"))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    for (const p of d.panels) for (const t of p.targets || []) out.push({ where: `${f}: ${p.title}`, expr: t.expr.replace(/\$__rate_interval|\$__interval|\$__range/g, "5m").replace(/\$\w+/g, "x") });
  }
  return out;
}
/** The metric names used by rules and dashboards → {names: Map(name → [where]), records: Set of recording rules}. */
function usedMetrics() {
  const rules = ruleFiles();
  const records = new Set(rules.filter(r => r.record).map(r => r.record));
  const names = new Map();
  const add = (where, expr) => { for (const n of metricsIn(expr)) { if (records.has(n) || EXTERNAL.has(n)) continue; if (!names.has(n)) names.set(n, []); names.get(n).push(where); } };
  for (const r of rules) add(r.alert || r.record, r.expr);
  for (const d of dashboardExprs()) add(d.where, d.expr);
  return { names, records };
}

module.exports = { metricsIn, ruleFiles, dashboardExprs, usedMetrics, EXTERNAL, PROMQL_WORDS, ROOT, OBS };
