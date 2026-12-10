/* Tests for app/test/browser-lib.js (TRELLIS_BROWSER engine switch for the smoke suites) and the cross-browser CI job.
 *   BRL-01 no TRELLIS_BROWSER means chromium (default behaviour unchanged); firefox / webkit are accepted; others throw.
 *   BRL-02 a child process with no TRELLIS_BROWSER resolves Playwright's chromium BrowserType (without launching it).
 *   BRL-03 every suite of CROSS_BROWSER exists, takes its browser from browser-lib.js (directly or through docs-lib.js)
 *          and uses no Chromium-only API (CDP sessions, clipboard permissions, Chromium launch flags).
 *   BRL-04 .github/workflows/ci.yml's "cross-browser" job runs CROSS_BROWSER (scripts/run-tests.js --cross-browser) for
 *          firefox and webkit, may fail without failing CI (continue-on-error) and leaves the Chromium smoke shards alone.
 *   BRL-05 scripts/run-tests.js --cross-browser selects exactly CROSS_BROWSER (it reads the list; no copy to drift).
 *   BRL-06 --cross-browser-all selects exactly the suites crossEligible accepts (every CROSS_BROWSER suite among them), and
 *          ci.yml's manual "cross-browser-all" job runs it for firefox and webkit without gating.
 *   BRL-07 a smoke suite launches Playwright's chromium directly only when it needs a Chromium-only feature (chromiumOnly
 *          names it): every other suite takes its browser from browser-lib.js, so it can be tried in Firefox and WebKit.
 *   BRL-08 outside Chromium, ALL_ROWS renders every row core/render-perf.js lets the browser skip (content-visibility:auto),
 *          because Firefox and WebKit leave skipped rows out of innerText.
 * Run: node app/test/browser-lib.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const BL = require("./browser-lib.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const ROOT = path.join(__dirname, "..", "..");

ok("BRL-01 TRELLIS_BROWSER: default chromium, firefox and webkit accepted, anything else refused", () => {
  assert.strictEqual(BL.select({}), "chromium");
  assert.strictEqual(BL.select({ TRELLIS_BROWSER: "" }), "chromium");
  assert.strictEqual(BL.select({ TRELLIS_BROWSER: "Firefox" }), "firefox");
  assert.strictEqual(BL.select({ TRELLIS_BROWSER: "webkit" }), "webkit");
  assert.throws(() => BL.select({ TRELLIS_BROWSER: "edge" }), /not one of chromium, firefox, webkit/);
  if (!process.env.TRELLIS_BROWSER) { assert.strictEqual(BL.name, "chromium"); assert.strictEqual(BL.browserType.name, "chromium"); }
  assert.deepStrictEqual(Object.keys(BL).sort(), ["ALL_ROWS", "CROSS_BROWSER", "ENGINES", "browserType", "chromiumOnly", "crossEligible", "name", "onLoad", "select"], "one launcher export (no `chromium` alias that may launch another engine)");
});

ok("BRL-02 a fresh process without TRELLIS_BROWSER gets Playwright's chromium", () => {
  const env = Object.assign({}, process.env); delete env.TRELLIS_BROWSER;
  const code = `const B = require(${JSON.stringify(path.join(__dirname, "browser-lib.js"))}); let t = null; try { t = require("playwright").chromium.name(); } catch (e) {} console.log(JSON.stringify({ name: B.browserType.name, pw: t }));`;
  const r = spawnSync(process.execPath, ["-e", code], { env, encoding: "utf8" });
  assert.strictEqual(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.strictEqual(out.name, "chromium");
  if (out.pw) assert.strictEqual(out.pw, out.name, "the same engine Playwright calls chromium");
  const bad = spawnSync(process.execPath, ["-e", code], { env: Object.assign({}, env, { TRELLIS_BROWSER: "opera" }), encoding: "utf8" });
  assert.notStrictEqual(bad.status, 0, "an unknown engine stops the suite instead of quietly running Chromium");
});

ok("BRL-03 the cross-browser suites take their browser from browser-lib.js and avoid Chromium-only APIs", () => {
  assert.ok(BL.CROSS_BROWSER.length >= 8, "a meaningful subset");
  const docsLib = fs.readFileSync(path.join(__dirname, "docs-lib.js"), "utf8");
  assert.match(docsLib, /require\("\.\/browser-lib\.js"\)/, "docs-lib.js uses browser-lib.js");
  for (const f of BL.CROSS_BROWSER) {
    const src = fs.readFileSync(path.join(__dirname, f), "utf8");
    const viaDocs = /require\("\.\/docs-lib(\.js)?"\)/.test(src);
    assert.ok(viaDocs || /require\("\.\/browser-lib\.js"\)/.test(src), f + " takes its browser from browser-lib.js");
    assert.ok(!/require\(["']playwright["']\)/.test(src), f + " does not launch Playwright's chromium directly");
    for (const body of viaDocs ? [src, docsLib] : [src]) assert.deepStrictEqual(BL.chromiumOnly(body), [], f + ": no Chromium-only API");
    assert.ok(BL.crossEligible(src, docsLib), f + " is cross-browser eligible");
  }
});

ok("BRL-04 ci.yml cross-browser job: firefox + webkit, exactly the subset, continue-on-error, Chromium shards unchanged", () => {
  const ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
  const job = (/\n  cross-browser:\n([\s\S]*?)(?=\n  [a-z][\w-]*:\n|$)/.exec(ci) || [])[1];
  assert.ok(job, "ci.yml has a cross-browser job");
  assert.match(job, /continue-on-error: true/);
  assert.match(job, /browser: \[firefox, webkit\]/);
  assert.match(job, /npx playwright install --with-deps \$\{\{ matrix\.browser \}\}/);
  assert.match(job, /TRELLIS_BROWSER: \$\{\{ matrix\.browser \}\}/);
  assert.match(job, /node scripts\/run-tests\.js --smoke --cross-browser\b/, "the job runs the subset from browser-lib.js");
  assert.ok(!/--match=/.test(job), "no hand-written copy of the subset in ci.yml");
  const smoke = (/\n  smoke:\n([\s\S]*?)(?=\n  [a-z][\w-]*:\n)/.exec(ci) || [])[1];
  assert.ok(smoke && !/TRELLIS_BROWSER/.test(smoke) && /install --with-deps chromium/.test(smoke), "the Chromium shards set no engine");
});

ok("BRL-05 scripts/run-tests.js --cross-browser picks exactly CROSS_BROWSER", () => {
  // run the runner in a child with spawnSync and the vendor fill stubbed out: it records the suites it would run
  const code = `process.argv.push("--smoke", "--cross-browser"); const cp = require("node:child_process"); const ran = []; cp.spawnSync = (n, a) => { ran.push(require("node:path").basename(a[0])); return { status: 0, stdout: "", stderr: "" }; }; require(${JSON.stringify(path.join(ROOT, "scripts", "build-web.js"))}).ensureVendor = async () => {}; process.exit = c => { console.log(JSON.stringify(ran)); process.reallyExit(c); }; require(${JSON.stringify(path.join(ROOT, "scripts", "run-tests.js"))});`;
  const r = spawnSync(process.execPath, ["-e", code], { encoding: "utf8", timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const ran = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.deepStrictEqual(ran.slice().sort(), BL.CROSS_BROWSER.slice().sort());
});

/** What scripts/run-tests.js would run for extra flags (child process; suites stubbed out): the suite file names. */
function runnerPicks(...flags) {
  const code = `process.argv.push(${flags.map(x => JSON.stringify(x)).join(", ")}); const cp = require("node:child_process"); const ran = []; cp.spawnSync = (n, a) => { ran.push(require("node:path").basename(a[0])); return { status: 0, stdout: "", stderr: "" }; }; require(${JSON.stringify(path.join(ROOT, "scripts", "build-web.js"))}).ensureVendor = async () => {}; process.exit = c => { console.log(JSON.stringify(ran)); process.reallyExit(c); }; require(${JSON.stringify(path.join(ROOT, "scripts", "run-tests.js"))});`;
  const r = spawnSync(process.execPath, ["-e", code], { encoding: "utf8", timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}
const SMOKES = fs.readdirSync(__dirname).filter(f => f.endsWith(".smoke.js")).sort();
const DOCS_LIB = fs.readFileSync(path.join(__dirname, "docs-lib.js"), "utf8");
const SRC = f => fs.readFileSync(path.join(__dirname, f), "utf8");

ok("BRL-06 --cross-browser-all runs exactly the eligible suites; the manual CI job runs it without gating", () => {
  const want = SMOKES.filter(f => BL.crossEligible(SRC(f), DOCS_LIB));
  assert.ok(want.length >= 100, "most suites can run in any engine: " + want.length);
  assert.ok(BL.CROSS_BROWSER.every(f => want.includes(f)), "the gating subset is a part of it");
  assert.deepStrictEqual(runnerPicks("--smoke", "--cross-browser-all").sort(), want);
  assert.deepStrictEqual(BL.chromiumOnly("const s = await ctx.newCDPSession(p); await p.pdf();"), ["CDP session", "page.pdf"]);
  assert.strictEqual(BL.crossEligible('const { chromium } = require("playwright");'), false, "Playwright's own chromium is not eligible");
  const ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
  const job = (/\n  cross-browser-all:\n([\s\S]*?)(?=\n  [a-z][\w-]*:\n|$)/.exec(ci) || [])[1];
  assert.ok(job, "ci.yml has a cross-browser-all job");
  assert.match(job, /if: github\.event_name == 'workflow_dispatch'/, "manual only");
  assert.match(job, /continue-on-error: true/);
  assert.match(job, /browser: \[firefox, webkit\]/);
  assert.match(job, /TRELLIS_BROWSER: \$\{\{ matrix\.browser \}\}/);
  assert.match(job, /node scripts\/run-tests\.js --smoke --cross-browser-all --shard=\$\{\{ matrix\.shard \}\}\/4/);
});

ok("BRL-07 only suites that need a Chromium-only feature launch Playwright's chromium directly", () => {
  const direct = SMOKES.filter(f => /require\(["']playwright["']\)/.test(SRC(f)));
  const needless = direct.filter(f => !BL.chromiumOnly(SRC(f)).length);
  assert.deepStrictEqual(needless, [], "take the browser from browser-lib.js instead: " + needless.join(", "));
});

ok("BRL-08 outside Chromium, every row core/render-perf.js lets the browser skip is rendered, so innerText holds its text", () => {
  const perf = fs.readFileSync(path.join(ROOT, "app/js/core/render-perf.js"), "utf8");
  const skipped = [...perf.matchAll(/([^{}\n]+)\{content-visibility:auto/g)].map(m => m[1].replace(/:not\([^)]*\)/g, "").trim());
  assert.ok(skipped.length >= 2, "render-perf.js rules found: " + skipped.join(" | "));
  for (const sel of skipped) assert.ok(BL.ALL_ROWS.includes(sel), `ALL_ROWS covers "${sel}"`);
  assert.match(BL.ALL_ROWS, /content-visibility: visible !important/);
});

console.log(`browser-lib.test.js: ${n} checks passed`);
