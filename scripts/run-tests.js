#!/usr/bin/env node
// Runs every app/test/*.test.js (Node unit tests) and app/test/*.smoke.js (Playwright smoke tests).
// Usage: node scripts/run-tests.js [--unit|--smoke]
const { readdirSync } = require("node:fs");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");

const dir = join(__dirname, "..", "app", "test");
const only = process.argv[2];
const files = readdirSync(dir).filter(f => (only !== "--smoke" && f.endsWith(".test.js")) || (only !== "--unit" && f.endsWith(".smoke.js"))).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [join(dir, f)], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 600000 });
  const out = (r.stdout + r.stderr).trim().split("\n").filter(l => !l.startsWith("[agent-proxy]"));
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${f}  ${out[out.length - 1] || ""}`);
  if (!ok) console.log(out.slice(-25).join("\n"));
}
console.log(failed ? `\n${failed} suite(s) failed` : "\nAll suites passed");
process.exit(failed ? 1 : 0);
