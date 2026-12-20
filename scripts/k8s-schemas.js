#!/usr/bin/env node
/* Vendor the Kubernetes JSON schemas the deploy tests validate against (package o-ops).
 *   node scripts/k8s-schemas.js           fetch, strip descriptions, write deploy/test/schemas/<kind>.json + SOURCES.json
 *   node scripts/k8s-schemas.js --check   exit 1 when a vendored file differs from what SOURCES.json records
 * Sources (licences in deploy/test/schemas/NOTICE): the "standalone-strict" schemas of
 * yannh/kubernetes-json-schema (Apache-2.0) for Kubernetes K8S_VERSION, and the Prometheus Operator CRD and Gateway API CRD schemas of
 * datreeio/CRDs-catalog (MIT).
 * Descriptions are removed (they are most of the size and never affect validation); every other keyword is kept, and
 * SOURCES.json records the upstream URL and the sha256 of both the upstream file and the vendored one.
 * Tests: deploy/test/k8s.test.js (validates deploy/k8s/** against these schemas).
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const K8S_VERSION = "v1.33.4";
const OUT = path.join(__dirname, "..", "deploy", "test", "schemas");
const RAW = "https://raw.githubusercontent.com";
const K8S = `${RAW}/yannh/kubernetes-json-schema/master/${K8S_VERSION}-standalone-strict`;
const CRD = `${RAW}/datreeio/CRDs-catalog/main/monitoring.coreos.com`;
const GATEWAY = `${RAW}/datreeio/CRDs-catalog/main/gateway.networking.k8s.io`;
/** kind key (apiVersion group/version + kind, as deploy/test/k8s.test.js looks it up) → upstream URL. */
const FILES = {
  "apps/v1/Deployment": `${K8S}/deployment-apps-v1.json`,
  "apps/v1/StatefulSet": `${K8S}/statefulset-apps-v1.json`,
  "v1/Service": `${K8S}/service-v1.json`,
  "v1/ConfigMap": `${K8S}/configmap-v1.json`,
  "v1/Secret": `${K8S}/secret-v1.json`,
  "v1/PersistentVolumeClaim": `${K8S}/persistentvolumeclaim-v1.json`,
  "v1/ServiceAccount": `${K8S}/serviceaccount-v1.json`,
  "rbac.authorization.k8s.io/v1/Role": `${K8S}/role-rbac-v1.json`,
  "rbac.authorization.k8s.io/v1/RoleBinding": `${K8S}/rolebinding-rbac-v1.json`,
  "policy/v1/PodDisruptionBudget": `${K8S}/poddisruptionbudget-policy-v1.json`,
  "autoscaling/v2/HorizontalPodAutoscaler": `${K8S}/horizontalpodautoscaler-autoscaling-v2.json`,
  "networking.k8s.io/v1/NetworkPolicy": `${K8S}/networkpolicy-networking-v1.json`,
  "networking.k8s.io/v1/Ingress": `${K8S}/ingress-networking-v1.json`,
  "monitoring.coreos.com/v1/ServiceMonitor": `${CRD}/servicemonitor_v1.json`,
  "monitoring.coreos.com/v1/PrometheusRule": `${CRD}/prometheusrule_v1.json`,
  "gateway.networking.k8s.io/v1/HTTPRoute": `${GATEWAY}/httproute_v1.json`,
};
const fileOf = key => key.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase() + ".json";
const sha = s => crypto.createHash("sha256").update(s).digest("hex");

/** Remove every "description" keyword (and "x-kubernetes-*" annotations) from a schema, recursively; a property that
 * happens to be named "description" (a key inside "properties") is kept. */
function strip(v, inProps = false) {
  if (Array.isArray(v)) return v.map(x => strip(x));
  if (!v || typeof v !== "object") return v;
  const o = {};
  for (const [k, x] of Object.entries(v)) { if (!inProps && (k === "description" || k.startsWith("x-kubernetes-"))) continue; o[k] = strip(x, !inProps && k === "properties"); }
  return o;
}

async function fetchAll() {
  fs.mkdirSync(OUT, { recursive: true });
  const sources = { kubernetes: K8S_VERSION, files: {} };
  for (const [key, url] of Object.entries(FILES)) {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    const text = await r.text();
    const out = JSON.stringify(strip(JSON.parse(text))) + "\n";
    fs.writeFileSync(path.join(OUT, fileOf(key)), out);
    sources.files[key] = { file: fileOf(key), url, upstreamSha256: sha(text), sha256: sha(out) };
    console.log(`${fileOf(key)}  ${(out.length / 1024).toFixed(0)} KB`);
  }
  fs.writeFileSync(path.join(OUT, "SOURCES.json"), JSON.stringify(sources, null, 1) + "\n");
}

function check() {
  const s = JSON.parse(fs.readFileSync(path.join(OUT, "SOURCES.json"), "utf8"));
  let bad = 0;
  for (const [key, e] of Object.entries(s.files)) {
    const got = sha(fs.readFileSync(path.join(OUT, e.file), "utf8"));
    if (got !== e.sha256 || !FILES[key]) { console.error(`changed: ${e.file}`); bad++; }
  }
  return bad ? 1 : 0;
}

if (require.main === module) {
  if (process.argv.includes("--check")) process.exit(check());
  fetchAll().catch(e => { console.error(e.message); process.exit(1); });
}
module.exports = { FILES, K8S_VERSION, OUT, fileOf, strip };
