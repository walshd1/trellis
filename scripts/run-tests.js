#!/usr/bin/env node
// Runs every app/test/*.test.js (Node unit tests) and app/test/*.smoke.js (Playwright smoke tests). Other files in
// app/test (the *-lib.js helpers, perf-*.js, fixtures) are not suites.
// Usage: node scripts/run-tests.js [--unit|--smoke] [--shard=K/N] [--match=<regex>] [--cross-browser | --cross-browser-all]
//          [--no-retry] [--bundled]
//   A smoke suite that fails is run once more (scripts/retry-lib.js): failing twice fails the run; failing then passing
//   is reported as FLAKY in the log and the CI job summary, and the run passes. Unit suites are never run again.
//   --no-retry: a first failure is final (to reproduce an intermittent failure).
//   --shard=K/N (CI): every Nth suite starting at K (1-based), so the slow smoke suites spread over parallel jobs
//   --match: only suites whose file name matches the regular expression, e.g. --match='^(wave9-pages|perf-w11p)\.'
//   --cross-browser: only the smoke suites of app/test/browser-lib.js CROSS_BROWSER (CI job "cross-browser"; the engine
//   comes from TRELLIS_BROWSER); a listed suite that does not exist stops the run.
//   --cross-browser-all: every smoke suite browser-lib.js crossEligible accepts (takes its browser from browser-lib.js and
//   uses no Chromium-only API): the manual CI job "cross-browser-all" that shows which suites can join CROSS_BROWSER.
//   --bundled: the smoke suites against a bundled build (CI job "smoke-bundled"): TRELLIS_APP_DIR names the build folder
//   (default dist/web, which must exist: node scripts/build-web.js web); the suites of browser-lib.js BUNDLE_SKIP (they
//   check the source tree's files) are left out and listed.
const { readdirSync, readFileSync, appendFileSync, existsSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");

const dir = join(__dirname, "..", "app", "test");
const BL = require(join(dir, "browser-lib.js"));
const { runAll, report } = require("./retry-lib.js");
const argv = process.argv.slice(2);
/** The value of --name=value, "" when the option is absent. */
const option = name => (argv.find(a => a.startsWith(`--${name}=`)) || "").slice(name.length + 3);
const tier = argv.find(a => a === "--smoke" || a === "--unit"); // neither: both tiers
const [shardK, shardN] = option("shard") ? option("shard").split("/").map(Number) : [1, 1];
const match = option("match") ? new RegExp(option("match")) : null;
const all = readdirSync(dir);
const isUnit = f => f.endsWith(".test.js"), isSmoke = f => f.endsWith(".smoke.js");

/** Every smoke suite that can run in any engine (browser-lib.js crossEligible; docs-lib.js counts for its users). */
function eligible() {
  const read = f => readFileSync(join(dir, f), "utf8"); const docsLib = read("docs-lib.js");
  return all.filter(f => isSmoke(f) && BL.crossEligible(read(f), docsLib));
}
const cross = argv.includes("--cross-browser-all") ? eligible() : argv.includes("--cross-browser") ? BL.CROSS_BROWSER : null;
if (cross) { const gone = cross.filter(f => !all.includes(f)); if (gone.length) { console.log("CROSS_BROWSER names missing suites: " + gone.join(", ")); process.exit(1); } }
const bundledRun = argv.includes("--bundled");
if (bundledRun) {
  const out = resolve(process.env.TRELLIS_APP_DIR || join(__dirname, "..", "dist", "web"));
  if (!existsSync(join(out, "b", "manifest.json"))) { console.log(`${out} is not a bundled build: run node scripts/build-web.js web first (or set TRELLIS_APP_DIR)`); process.exit(1); }
  process.env.TRELLIS_APP_DIR = out; // the suites inherit it (browser-lib.js appDir)
  const gone = Object.keys(BL.BUNDLE_SKIP).filter(f => !all.includes(f)); if (gone.length) { console.log("BUNDLE_SKIP names missing suites: " + gone.join(", ")); process.exit(1); }
  console.log(`bundled build ${out}; left out (browser-lib.js BUNDLE_SKIP): ${Object.keys(BL.BUNDLE_SKIP).join(", ")}`);
}

const files = all.filter(f => (tier !== "--smoke" && isUnit(f)) || (tier !== "--unit" && isSmoke(f))).sort()
  .filter(f => !match || match.test(f))
  .filter(f => !cross || cross.includes(f))
  .filter(f => !bundledRun || !Object.prototype.hasOwnProperty.call(BL.BUNDLE_SKIP, f))
  .filter((f, i) => !(shardN > 1) || i % shardN === shardK - 1);
if ((match || cross) && !files.length) { console.log("No suites match " + (match || "--cross-browser")); process.exit(1); }

// The smoke suites test the pinned libraries in app/vendor (DOMPurify, marked, Mermaid …): fill it once first, as the build
// does (node_modules copy or SRI-checked download), so a suite never depends on an earlier suite in its shard having made
// it. Best effort: a suite that needs a missing file says so itself.
async function vendorFirst() {
  if (!files.some(isSmoke)) return;
  try { await require("./build-web.js").ensureVendor(() => {}); } catch (e) { console.log("note: app/vendor could not be filled: " + e.message); }
}

/** Run one suite, print its PASS / FAIL line (and, on failure, where it failed) → whether it passed. attempt 2 is the
 * one more run after a failure: its pass prints FLAKY. */
function runSuite(f, attempt = 1) {
  const r = spawnSync(process.execPath, [join(dir, f)], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 600000 });
  const out = (r.stdout + r.stderr).trim().split("\n").filter(l => !l.startsWith("[agent-proxy]"));
  const ok = r.status === 0;
  console.log(`${ok ? (attempt > 1 ? "FLAKY" : "PASS") : "FAIL"}  ${f}  ${attempt > 1 ? "(run again) " : ""}${out[out.length - 1] || ""}`);
  if (!ok) { // every FAIL line (a failure early in a long suite falls outside the tail), then the last 25 lines
    const tail = out.slice(-25), early = out.slice(0, -25).filter(l => /^\s*(FAIL|not ok)\b/.test(l));
    console.log(early.concat(tail).join("\n"));
  }
  return ok;
}

(async () => {
  await vendorFirst();
  const res = runAll(files, runSuite, f => isSmoke(f) && !argv.includes("--no-retry"));
  const { text, md } = report(res);
  console.log(text);
  if (md && process.env.GITHUB_STEP_SUMMARY) try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, md); } catch (e) { /* the log has it */ }
  process.exit(res.failed.length ? 1 : 0);
})();
