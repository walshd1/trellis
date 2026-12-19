#!/usr/bin/env node
// Runs every app/test/*.test.js (Node unit tests) and app/test/*.smoke.js (Playwright smoke tests). Other files in
// app/test (the *-lib.js helpers, perf-*.js, fixtures) are not suites.
// Usage: node scripts/run-tests.js [--unit|--smoke] [--shard=K/N] [--match=<regex>] [--cross-browser | --cross-browser-all]
//          [--no-retry] [--bundled] [--repeat=N] [--stress[=W]] [--sleeps]
//   A smoke suite that fails is run once more (scripts/retry-lib.js): failing twice fails the run; failing then passing
//   is reported as FLAKY in the log and the CI job summary, and the run passes, unless more suites were flaky than the
//   cap of app/test/known-flaky.json (each flaky suite is named as on that list, with its expiry, or not on it). Unit
//   suites are never run again.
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
//   Flake finder (scripts/retry-lib.js runRepeated / startStress; docs/testing.md "Finding flaky suites"):
//   --repeat=N: every selected suite N times in a row, never retried; the closing report names each suite that failed in
//   any run (how often, which runs) and the exit code is 1 when one did. --stress[=W]: W busy processes (default: one per
//   CPU) spin while the suites run, so a fixed sleep that is just long enough on an idle machine shows up; combine with
//   --repeat, e.g. --smoke --match='^wave9-' --repeat=5 --stress=2.
//   Skips: a suite that skips a check prints "SKIP <id>: <reason>" (app/test/skip-lib.js); the run lists them after the
//   summary. TRELLIS_NO_SKIP=1 (set in CI) makes such a skip fail its suite.
//   --sleeps: prints how many fixed sleeps each selected smoke suite holds (test/wait-lib.js sleepCount) and the total, and
//   runs nothing.
const { readdirSync, readFileSync, appendFileSync, existsSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");

const dir = join(__dirname, "..", "app", "test");
const BL = require(join(dir, "browser-lib.js"));
const { runAll, report, runRepeated, repeatReport, startStress, loadKnown } = require("./retry-lib.js");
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
if (argv.includes("--sleeps")) {
  const { sleepCount } = require(join(dir, "wait-lib.js"));
  const rows = files.filter(isSmoke).map(f => [sleepCount(readFileSync(join(dir, f), "utf8")), f]).sort((a, b) => b[0] - a[0]);
  for (const [k, f] of rows) console.log(String(k).padStart(5) + "  " + f);
  console.log(`${rows.reduce((t, r) => t + r[0], 0)} fixed sleeps in ${rows.length} smoke suite(s)`);
  process.exit(0);
}
const repeat = option("repeat") ? Math.floor(Number(option("repeat"))) : 0;
if (option("repeat") && !(repeat >= 1)) { console.log("--repeat=N needs a whole number N ≥ 1"); process.exit(1); }
const stressArg = argv.find(a => a === "--stress" || a.startsWith("--stress="));
const stressN = !stressArg ? 0 : stressArg === "--stress" ? require("node:os").availableParallelism() : Math.floor(Number(option("stress")));
if (stressArg && !(stressN >= 1)) { console.log("--stress=W needs a whole number W ≥ 1"); process.exit(1); }

// The smoke suites test the pinned libraries in app/vendor (DOMPurify, marked, Mermaid …): fill it once first, as the build
// does (node_modules copy or SRI-checked download), so a suite never depends on an earlier suite in its shard having made
// it. Best effort: a suite that needs a missing file says so itself.
async function vendorFirst() {
  if (!files.some(isSmoke)) return;
  try { await require("./build-web.js").ensureVendor(() => {}); } catch (e) { console.log("note: app/vendor could not be filled: " + e.message); }
}

// The checks the suites skipped (app/test/skip-lib.js prints "SKIP <id>: <reason>"), listed after the summary so a skip
// is never silent; TRELLIS_NO_SKIP=1 (CI) turns each into a failure of its suite instead.
const skips = [];
/** Run one suite, print its PASS / FAIL line (and, on failure, where it failed) → whether it passed. attempt 2 is the
 * one more run after a failure: its pass prints FLAKY. */
function runSuite(f, attempt = 1, label = "") {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [join(dir, f)], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 600000 });
  const out = (r.stdout + r.stderr).trim().split("\n").filter(l => !l.startsWith("[agent-proxy]"));
  for (const l of out) if (/^\s*SKIP \S/.test(l) && !skips.includes(`${f}: ${l.trim()}`)) skips.push(`${f}: ${l.trim()}`);
  const ok = r.status === 0, secs = repeat ? ` (${Math.round((Date.now() - t0) / 1000)} s)` : "";
  console.log(`${ok ? (attempt > 1 && !label ? "FLAKY" : "PASS") : "FAIL"}  ${f}  ${label || (attempt > 1 ? "(run again) " : "")}${out[out.length - 1] || ""}${secs}`);
  if (!ok) { // every FAIL line (a failure early in a long suite falls outside the tail), then the last 25 lines
    const tail = out.slice(-25), early = out.slice(0, -25).filter(l => /^\s*(FAIL|not ok)\b/.test(l));
    console.log(early.concat(tail).join("\n"));
  }
  return ok;
}

(async () => {
  await vendorFirst();
  const stop = startStress(stressN);
  if (stressN) console.log(`stress: ${stop.count} busy worker(s) running alongside the suites`);
  if (repeat) {
    const res = runRepeated(files, (f, k) => runSuite(f, k, `[run ${k}/${repeat}] `), repeat);
    stop();
    const { text, md, failed } = repeatReport(res, stressN);
    console.log(text);
    if (md && process.env.GITHUB_STEP_SUMMARY) try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, md); } catch (e) { /* the log has it */ }
    process.exit(failed.length ? 1 : 0);
  }
  const res = runAll(files, runSuite, f => isSmoke(f) && !argv.includes("--no-retry"));
  stop();
  const { text, md, overCap } = report(res, loadKnown(join(dir, "known-flaky.json")));
  console.log(text);
  if (skips.length) console.log(`${skips.length} skipped check(s) (app/test/skip-lib.js; TRELLIS_NO_SKIP=1 makes them fail):\n` + skips.map(l => "  " + l).join("\n"));
  if (md && process.env.GITHUB_STEP_SUMMARY) try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, md); } catch (e) { /* the log has it */ }
  process.exit(res.failed.length || overCap ? 1 : 0);
})();
