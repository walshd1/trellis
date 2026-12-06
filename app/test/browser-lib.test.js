/* Tests for app/test/browser-lib.js (TRELLIS_BROWSER engine switch for the smoke suites) and the cross-browser CI job.
 *   BRL-01 no TRELLIS_BROWSER means chromium (default behaviour unchanged); firefox / webkit are accepted; others throw.
 *   BRL-02 a child process with no TRELLIS_BROWSER resolves Playwright's chromium BrowserType (without launching it).
 *   BRL-03 every suite of CROSS_BROWSER exists, takes its browser from browser-lib.js (directly or through docs-lib.js)
 *          and uses no Chromium-only API (CDP sessions, clipboard permissions, Chromium launch flags).
 *   BRL-04 .github/workflows/ci.yml's "cross-browser" job runs CROSS_BROWSER (scripts/run-tests.js --cross-browser) for
 *          firefox and webkit, may fail without failing CI (continue-on-error) and leaves the Chromium smoke shards alone.
 *   BRL-05 scripts/run-tests.js --cross-browser selects exactly CROSS_BROWSER (it reads the list; no copy to drift).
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
  assert.deepStrictEqual(Object.keys(BL).sort(), ["CROSS_BROWSER", "ENGINES", "browserType", "name", "select"], "one launcher export (no `chromium` alias that may launch another engine)");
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
    for (const body of viaDocs ? [src, docsLib] : [src]) {
      assert.ok(!/newCDPSession|newBrowserCDPSession/.test(body), f + ": no CDP session");
      assert.ok(!/clipboard-(read|write)/.test(body), f + ": no clipboard permissions (Chromium only)");
      assert.ok(!/launch\(\{[^)]*args:/.test(body), f + ": no Chromium launch flags");
    }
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

console.log(`browser-lib.test.js: ${n} checks passed`);
