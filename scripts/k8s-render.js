#!/usr/bin/env node
/* Render the Helm chart deploy/helm/trellis into plain manifests for each mode (package o-ops).
 *   node scripts/k8s-render.js           write deploy/k8s/<mode>/trellis.yaml (single, ha, cluster)
 *   node scripts/k8s-render.js --check   exit 1 when a committed manifest differs from a fresh render (exit 0 with a note
 *                                        when neither helm nor Docker is available)
 * The renderer is the real Helm (`helm template`, release "trellis", namespace "trellis"): the pinned alpine/helm image
 * through Docker (HELM_IMAGE overrides it, e.g. a mirror with the same digest), else a `helm` on PATH. Values per mode:
 * deploy/k8s/values-<mode>.yaml. The rendered files are what `kubectl apply -f` takes without Helm; the deploy tests
 * validate them against the Kubernetes JSON schemas and the policy checks (deploy/test/k8s.test.js).
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const CHART = path.join(ROOT, "deploy", "helm", "trellis");
const OUT = path.join(ROOT, "deploy", "k8s");
const MODES = ["single", "ha", "cluster"];
const HELM_IMAGE = process.env.HELM_IMAGE || "alpine/helm:3.16.4@sha256:9b25e60ae264940b276e32866d37e3088e70c4e2d1784b964dc3f90346281a74";
const HEADER = mode => `# Rendered from deploy/helm/trellis with deploy/k8s/values-${mode}.yaml by node scripts/k8s-render.js; do not edit.\n# Apply: kubectl create namespace trellis; create the Secret trellis-secrets (docs/OPERATIONS.md "Kubernetes");\n#        kubectl -n trellis apply -f deploy/k8s/${mode}/trellis.yaml\n`;

/** How to run helm here → (args) → {status, stdout, stderr}, or null when there is neither Docker nor helm. The pinned
 * image comes first so every machine renders with the same Helm version; a local `helm` is the fallback. */
function helmRunner() {
  const opts = { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 };
  if (spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf8" }).status === 0) {
    return args => spawnSync("docker", ["run", "--rm", "--network", "none", "-v", `${ROOT}:/repo:ro`, "-w", "/repo", HELM_IMAGE].concat(args.map(a => a.replace("@ROOT@", "/repo"))), opts);
  }
  if (spawnSync("helm", ["version", "--short"], { encoding: "utf8" }).status === 0) return args => spawnSync("helm", args.map(a => a.replace("@ROOT@", ROOT)), opts);
  return null;
}
/** Render one mode → manifest text (throws on a helm error). */
function render(run, mode, extraArgs = []) {
  const r = run(["template", "trellis", "@ROOT@/deploy/helm/trellis", "--namespace", "trellis", "--kube-version", "1.31.4", "-f", `@ROOT@/deploy/k8s/values-${mode}.yaml`].concat(extraArgs));
  if (r.status !== 0) throw new Error(`helm template (${mode}) failed: ${(r.stderr || r.stdout || "").slice(0, 2000)}`);
  return HEADER(mode) + r.stdout.replace(/[ \t]+$/gm, "");
}
/** `helm lint` of the chart in every mode → [{mode, ok, out}]. */
function lint(run) {
  return MODES.map(mode => { const r = run(["lint", "@ROOT@/deploy/helm/trellis", "--strict", "-f", `@ROOT@/deploy/k8s/values-${mode}.yaml`]); return { mode, ok: r.status === 0, out: (r.stdout + r.stderr).trim() }; });
}

if (require.main === module) {
  const run = helmRunner();
  if (!run) { console.log("k8s-render: neither helm nor Docker is available; nothing rendered"); process.exit(0); }
  const check = process.argv.includes("--check");
  let bad = 0;
  for (const mode of MODES) {
    const text = render(run, mode);
    const file = path.join(OUT, mode, "trellis.yaml");
    if (check) { let cur = ""; try { cur = fs.readFileSync(file, "utf8"); } catch (e) { /* missing */ } if (cur !== text) { console.error(`out of date: deploy/k8s/${mode}/trellis.yaml (run node scripts/k8s-render.js)`); bad++; } }
    else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); console.log(`wrote deploy/k8s/${mode}/trellis.yaml`); }
  }
  if (!check) for (const l of lint(run)) { console.log(`helm lint (${l.mode}): ${l.ok ? "ok" : "FAILED"}`); if (!l.ok) { console.log(l.out); bad++; } }
  process.exit(bad ? 1 : 0);
}
module.exports = { helmRunner, render, lint, MODES, CHART, OUT, HELM_IMAGE };
