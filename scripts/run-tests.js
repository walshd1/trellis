#!/usr/bin/env node
// Runs every app/test/*.test.js (Node unit tests) and app/test/*.smoke.js (Playwright smoke tests).
// Usage: node scripts/run-tests.js [--unit|--smoke] [--shard=K/N] [--match=<regex>] [--cross-browser | --cross-browser-all]
//   --match: only suites whose file name matches the regular expression, e.g. --match='^(wave9-pages|perf-w11p)\.'
//   --cross-browser: only the smoke suites of app/test/browser-lib.js CROSS_BROWSER (CI job "cross-browser"; the engine
//   comes from TRELLIS_BROWSER); a listed suite that does not exist stops the run.
//   --cross-browser-all: every smoke suite browser-lib.js crossEligible accepts (takes its browser from browser-lib.js and
//   uses no Chromium-only API): the manual CI job "cross-browser-all" that shows which suites can join CROSS_BROWSER.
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
const BL = require(join(dir, "browser-lib.js"));
const all = readdirSync(dir);
/** Every smoke suite that can run in any engine (browser-lib.js crossEligible; docs-lib.js counts for its users). */
const eligible = () => { const rd = f => require("node:fs").readFileSync(join(dir, f), "utf8"); const docs = rd("docs-lib.js"); return all.filter(f => f.endsWith(".smoke.js") && BL.crossEligible(rd(f), docs)); };
const cross = process.argv.includes("--cross-browser-all") ? eligible() : process.argv.includes("--cross-browser") ? BL.CROSS_BROWSER : null;
if (cross) { const gone = cross.filter(f => !all.includes(f)); if (gone.length) { console.log("CROSS_BROWSER names missing suites: " + gone.join(", ")); process.exit(1); } }
const files = all.filter(f => (only !== "--smoke" && f.endsWith(".test.js")) || (only !== "--unit" && f.endsWith(".smoke.js"))).sort()
  .filter(f => !match || match.test(f))
  .filter(f => !cross || cross.includes(f))
  .filter((f, i) => !(shardN > 1) || i % shardN === shardK - 1);
if ((match || cross) && !files.length) { console.log("No suites match " + (match || "--cross-browser")); process.exit(1); }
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
