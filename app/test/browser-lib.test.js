/* Tests for app/test/browser-lib.js (TRELLIS_BROWSER engine switch for the smoke suites) and the cross-browser CI job.
 *   BRL-01 no TRELLIS_BROWSER means chromium (default behaviour unchanged); firefox / webkit are accepted; others throw.
 *   BRL-02 a child process with no TRELLIS_BROWSER resolves Playwright's chromium BrowserType (without launching it).
 *   BRL-03 every suite of CROSS_BROWSER exists, takes its browser from browser-lib.js (directly or through docs-lib.js)
 *          and uses no Chromium-only API (CDP sessions, clipboard permissions, Chromium launch flags).
 *   BRL-04 .github/workflows/ci.yml's "cross-browser" job runs exactly CROSS_BROWSER for firefox and webkit, may fail
 *          without failing CI (continue-on-error) and leaves the Chromium smoke shards alone.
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
  if (!process.env.TRELLIS_BROWSER) { assert.strictEqual(BL.name, "chromium"); assert.strictEqual(BL.isChromium, true); }
});

ok("BRL-02 a fresh process without TRELLIS_BROWSER gets Playwright's chromium", () => {
  const env = Object.assign({}, process.env); delete env.TRELLIS_BROWSER;
  const code = `const B = require(${JSON.stringify(path.join(__dirname, "browser-lib.js"))}); let t = null; try { t = require("playwright").chromium.name(); } catch (e) {} console.log(JSON.stringify({ name: B.chromium.name, pw: t }));`;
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
  const m = /--match='\^\(([^)]+)\)\\\.smoke\\\.js\$'/.exec(job);
  assert.ok(m, "the job runs scripts/run-tests.js --smoke --match=<the subset>");
  assert.deepStrictEqual(m[1].split("|").map(s => s + ".smoke.js").sort(), BL.CROSS_BROWSER.slice().sort());
  const smoke = (/\n  smoke:\n([\s\S]*?)(?=\n  [a-z][\w-]*:\n)/.exec(ci) || [])[1];
  assert.ok(smoke && !/TRELLIS_BROWSER/.test(smoke) && /install --with-deps chromium/.test(smoke), "the Chromium shards set no engine");
});

(async () => {
  // onlyChromium runs the guarded step under Chromium (the default) and returns its result
  if (BL.isChromium) { assert.strictEqual(await BL.onlyChromium("a CDP step", () => 7), 7); n++; console.log("  ok - BRL-01 onlyChromium runs the step under Chromium"); }
  console.log(`browser-lib.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
