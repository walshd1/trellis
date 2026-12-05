#!/usr/bin/env node
// Runs every app/test/*.test.js (Node unit tests) and app/test/*.smoke.js (Playwright smoke tests).
// Usage: node scripts/run-tests.js [--unit|--smoke] [--shard=K/N] [--match=<regex>]
//   --match: only suites whose file name matches the regular expression, e.g. --match='^(wave9-pages|perf-w11p)\.'
const { readdirSync } = require("node:fs");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");

const dir = join(__dirname, "..", "app", "test");
const only = process.argv.slice(2).find(a => a === "--smoke" || a === "--unit");
// --shard=K/N (CI): run every Nth suite starting at K (1-based), so the slow smoke suites spread over parallel jobs
const shardArg = (process.argv.find(a => a.startsWith("--shard=")) || "").slice(8);
const [shardK, shardN] = shardArg ? shardArg.split("/").map(Number) : [1, 1];
const matchArg = process.argv.find(a => a.startsWith("--match="));
const match = matchArg ? new RegExp(matchArg.slice(8)) : null;
const files = readdirSync(dir).filter(f => (only !== "--smoke" && f.endsWith(".test.js")) || (only !== "--unit" && f.endsWith(".smoke.js"))).sort()
  .filter(f => !match || match.test(f))
  .filter((f, i) => !(shardN > 1) || i % shardN === shardK - 1);
if (match && !files.length) { console.log("No suites match " + match); process.exit(1); }
// The smoke suites test the pinned libraries in app/vendor (DOMPurify, marked, Mermaid …): fill it once first, as the build
// does (node_modules copy or SRI-checked download), so a suite never depends on an earlier suite in its shard having made
// it. Best effort: a suite that needs a missing file says so itself.
async function vendorFirst() {
  if (!files.some(f => f.endsWith(".smoke.js"))) return;
  try { await require("./build-web.js").ensureVendor(() => {}); } catch (e) { console.log("note: app/vendor could not be filled: " + e.message); }
}
let failed = 0;
(async () => {
await vendorFirst();
for (const f of files) {
  const r = spawnSync(process.execPath, [join(dir, f)], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 600000 });
  const out = (r.stdout + r.stderr).trim().split("\n").filter(l => !l.startsWith("[agent-proxy]"));
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${f}  ${out[out.length - 1] || ""}`);
  if (!ok) { // every FAIL line (a failure early in a long suite falls outside the tail), then the last 25 lines
    const tail = out.slice(-25), early = out.slice(0, -25).filter(l => /^\s*(FAIL|not ok)\b/.test(l));
    console.log(early.concat(tail).join("\n"));
  }
}
console.log(failed ? `\n${failed} suite(s) failed` : "\nAll suites passed");
process.exit(failed ? 1 : 0);
})();
