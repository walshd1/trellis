#!/usr/bin/env node
/* Tests for scripts/version.js targets, ids VER-xx.
 *   VER-01 every target carries the root version (what `node scripts/version.js --check` checks)
 *   VER-02 the Helm chart's appVersion (the default image tag) is a target: --check reports it when it differs
 * Run: node scripts/version.test.js */
"use strict";
const assert = require("node:assert/strict");
const V = require("./version.js");

let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };

t("VER-01 every target carries the root version", () => {
  assert.deepEqual(V.check(), [], "run node scripts/version.js sync");
});

t("VER-02 the Helm chart's appVersion is checked", () => {
  const chart = V.TARGETS.find(x => x.file === "deploy/helm/trellis/Chart.yaml");
  assert.ok(chart, "deploy/helm/trellis/Chart.yaml is a version target");
  assert.equal(chart.read(), V.rootVersion(), "Chart.yaml appVersion = the root version");
  assert.ok(V.check("9.9.9").some(b => b.file === "deploy/helm/trellis/Chart.yaml" && b.have === V.rootVersion() && b.want === "9.9.9"), "a different version is reported for the chart");
});

console.log(`version.test.js: ${n} checks passed`);
