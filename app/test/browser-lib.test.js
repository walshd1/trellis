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
 *   BRL-08 chromiumOnly does not count a Chromium-only use guarded by isChromium (an `if (isChromium ...)` block or
 *          statement, `isChromium ?` / `isChromium &&`) or passed through launchOptions(...), and still counts the same use
 *          unguarded, after the guarded statement, in an `else`, behind `!isChromium`, or behind a guard in a comment or a
 *          string; media permissions and launch flags in an options object count too.
 *   BRL-09 launchOptions adds the flags in Chromium only; grantClipboard grants the permissions in Chromium and installs the
 *          navigator.clipboard stand-in (on open pages and later ones) elsewhere; the stand-in keeps text and items;
 *          skipChromiumOnly prints the skip line.
 *   BRL-10 outside Chromium, ALL_ROWS renders every row core/render-perf.js lets the browser skip (content-visibility:auto),
 *          because Firefox and WebKit leave skipped rows out of innerText.
 *   BRL-11 bundled builds: mapAppUrl moves only app/ file:// URLs to the served build; appPath reads both; bundled() reads the build's map;
 *          every BUNDLE_SKIP suite exists and says why; ci.yml's "smoke-bundled" job builds dist/web and runs
 *          scripts/run-tests.js --smoke --bundled in 6 shards, and --bundled leaves out exactly BUNDLE_SKIP;
 *          buildSkip skips a BUILD_SKIP check group only with TRELLIS_APP_DIR set, and every BUILD_SKIP id is a
 *          check group of a suite whose check runner calls buildSkip.
 *   BRL-12 serveApp serves a build folder over HTTP (content types, index.html, test/ from app/test, 404 outside it) and
 *          servedRoute hands a request for it to a suite's route only when the matcher matches the file:// URL.
 *   BRL-13 every context answers the pinned CDN files from a vendor folder (no network, same bytes, SRI still checked).
 *   BRL-14 screenshots go through saveShot: nothing without SHOTS, the SHOTS folder with it, never app/test.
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
  assert.deepStrictEqual(Object.keys(BL).sort(), ["ALL_ROWS", "BUILD_SKIP", "BUNDLE_SKIP", "CROSS_BROWSER", "ENGINES", "appDir", "appPath", "appUrl", "browserType", "buildSkip", "bundled", "chromiumOnly", "clipboardStandIn", "crossEligible", "firePaste", "grantClipboard", "isChromium", "launchOptions", "lazyIdle", "mapAppUrl", "name", "onLoad", "onlyIds", "poll", "saveShot", "select", "serveApp", "servedFile", "servedRoute", "settle", "skipChromiumOnly", "sourceUrl", "stripGuarded", "until", "value", "vendorFile"], "one launcher export (no `chromium` alias that may launch another engine)");
  assert.strictEqual(BL.isChromium, BL.name === "chromium");
});

ok("BRL-02 a fresh process without TRELLIS_BROWSER gets Playwright's chromium", () => {
  const env = Object.assign({}, process.env); delete env.TRELLIS_BROWSER;
  const code = `const B = require(${JSON.stringify(path.join(__dirname, "browser-lib.js"))}); let t = null; try { t = require("playwright").chromium.name(); } catch (e) {} console.log(JSON.stringify({ name: B.browserType.name, pw: t }));`;
  const r = spawnSync(process.execPath, ["-e", code], { env, encoding: "utf8" });
  assert.strictEqual(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim().split("\n").filter(l => /^[[{]/.test(l)).pop());
  assert.strictEqual(out.name, "chromium");
  if (out.pw) assert.strictEqual(out.pw, out.name, "the same engine Playwright calls chromium");
  const bad = spawnSync(process.execPath, ["-e", code], { env: Object.assign({}, env, { TRELLIS_BROWSER: "opera" }), encoding: "utf8" });
  assert.notStrictEqual(bad.status, 0, "an unknown engine stops the suite instead of quietly running Chromium");
});

ok("BRL-03 the cross-browser suites take their browser from browser-lib.js and avoid Chromium-only APIs", () => {
  assert.ok(BL.CROSS_BROWSER.length >= 8, "a meaningful subset");
  const docsLib = fs.readFileSync(path.join(__dirname, "docs-lib.js"), "utf8");
  assert.match(docsLib, /require\("\.\/browser-lib\.js"\)/, "docs-lib.js uses browser-lib.js");
  const smokeLib = fs.readFileSync(path.join(__dirname, "smoke-lib.js"), "utf8");
  assert.match(smokeLib, /require\("\.\/browser-lib\.js"\)/, "smoke-lib.js uses browser-lib.js");
  assert.deepStrictEqual(BL.chromiumOnly(smokeLib), [], "smoke-lib.js: no Chromium-only API");
  for (const f of BL.CROSS_BROWSER) {
    const src = fs.readFileSync(path.join(__dirname, f), "utf8");
    const viaDocs = /require\("\.\/docs-lib(\.js)?"\)/.test(src), viaSmoke = /require\("\.\/smoke-lib(\.js)?"\)/.test(src);
    assert.ok(viaDocs || viaSmoke || /require\("\.\/browser-lib\.js"\)/.test(src), f + " takes its browser from browser-lib.js");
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
  const code = `process.argv.push("--smoke", "--cross-browser"); const cp = require("node:child_process"); const ran = []; cp.spawnSync = (n, a) => { ran.push(require("node:path").basename(a[0])); return { status: 0, stdout: "", stderr: "" }; }; require(${JSON.stringify(path.join(ROOT, "scripts", "build-web.js"))}).ensureVendor = async () => {}; process.exit = c => { const out = JSON.stringify(ran) + require("node:os").EOL; for (let k = 0; ; k++) { try { require("node:fs").writeSync(1, out); break; } catch (e) { if (e.code !== "EAGAIN" || k > 10000) throw e; } } process.reallyExit(c); }; require(${JSON.stringify(path.join(ROOT, "scripts", "run-tests.js"))});`;
  const r = spawnSync(process.execPath, ["-e", code], { encoding: "utf8", timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const ran = JSON.parse(r.stdout.trim().split("\n").filter(l => /^[[{]/.test(l)).pop());
  assert.deepStrictEqual(ran.slice().sort(), BL.CROSS_BROWSER.slice().sort());
});

/** What scripts/run-tests.js would run for extra flags (child process; suites stubbed out): the suite file names. */
function runnerPicks(...flags) {
  const code = `process.argv.push(${flags.map(x => JSON.stringify(x)).join(", ")}); const cp = require("node:child_process"); const ran = []; cp.spawnSync = (n, a) => { ran.push(require("node:path").basename(a[0])); return { status: 0, stdout: "", stderr: "" }; }; require(${JSON.stringify(path.join(ROOT, "scripts", "build-web.js"))}).ensureVendor = async () => {}; process.exit = c => { const out = JSON.stringify(ran) + require("node:os").EOL; for (let k = 0; ; k++) { try { require("node:fs").writeSync(1, out); break; } catch (e) { if (e.code !== "EAGAIN" || k > 10000) throw e; } } process.reallyExit(c); }; require(${JSON.stringify(path.join(ROOT, "scripts", "run-tests.js"))});`;
  const r = spawnSync(process.execPath, ["-e", code], { encoding: "utf8", timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").filter(l => /^[[{]/.test(l)).pop());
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

ok("BRL-08 chromiumOnly ignores uses guarded by isChromium or launchOptions, and only those", () => {
  const none = [
    "if (isChromium) { const c = await ctx.newCDPSession(p); const s = \"}\"; const r = /[}\"]/; }",
    "if (isChromium && o.webauthn) { d.cdp = await ctx.newCDPSession(p); }",
    "if (isChromium) d.cdp = await ctx.newCDPSession(p);",
    "if (isChromium)\n  await ctx.grantPermissions([\"microphone\"]);",
    "const cdp = isChromium ? await ctx.newCDPSession(p) : null;",
    "const o = { permissions: isChromium ? [\"microphone\"] : [], x: 1 };",
    "isChromium && await ctx.grantPermissions([\"clipboard-read\"]);",
    "const b = await browserType.launch(launchOptions([\"--use-fake-ui-for-media-stream\"]));",
    "const MIC = { launch: launchOptions([\"--use-fake-device-for-media-stream\"]) };",
    "if (isChromium) { const sw = ctx.serviceWorkers()[0]; } else skipChromiumOnly(\"X-01\", \"service worker\");",
  ];
  for (const src of none) assert.deepStrictEqual(BL.chromiumOnly(src), [], "guarded: " + src);
  const some = [
    ["await ctx.newCDPSession(p);", "CDP session"],
    ["if (!isChromium) { await ctx.newCDPSession(p); }", "CDP session"],
    ["if (isChromium) x(); else { await ctx.newCDPSession(p);\n}", "CDP session"],
    ["if (isChromium) x(); await ctx.newCDPSession(p);", "CDP session"],
    ["f(isChromium && a(), ctx.newCDPSession(q));", "CDP session"],
    ["// if (isChromium) {\nawait ctx.newCDPSession(p);", "CDP session"],
    ["const s = \"if (isChromium) {\"; await ctx.newCDPSession(p); }", "CDP session"],
    ["await ctx.grantPermissions([\"clipboard-read\", \"clipboard-write\"]);", "clipboard permission"],
    ["browser.launch({ args: [\"--x\"] })", "launch flags"],
    ["const L = { launch: { args: [\"--use-fake-ui-for-media-stream\"] } };", "launch flags"],
    ["await ctx.grantPermissions([\"microphone\"]);", "media permission"],
    ["browser.newContext({ permissions: [\"camera\"] });", "media permission"],
    ["const sw = ctx.serviceWorkers()[0];", "Chromium-only API"],
  ];
  for (const [src, what] of some) assert.ok(BL.chromiumOnly(src).includes(what), "unguarded (" + what + "): " + src);
  assert.strictEqual(BL.stripGuarded("a\nif (isChromium) {\n  b();\n}\nc").length, "a\nif (isChromium) {\n  b();\n}\nc".length, "same length, lines kept");
  assert.deepStrictEqual(BL.chromiumOnly('const program = { args: ["run", "build"] };'), [], "an args array that is not command-line flags");
  assert.ok(BL.crossEligible('const { browserType, isChromium } = require("./browser-lib.js");\nif (isChromium) { await ctx.newCDPSession(p); }'));
  assert.ok(!BL.crossEligible('const { browserType } = require("./browser-lib.js");\nawait ctx.newCDPSession(p);'));
});

(async () => {
  const okA = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
  await okA("BRL-09 launchOptions, grantClipboard, the clipboard stand-in and skipChromiumOnly", async () => {
    const flags = ["--use-fake-ui-for-media-stream"];
    assert.deepStrictEqual(BL.launchOptions(flags, { headless: true }, "chromium"), { headless: true, args: flags });
    assert.deepStrictEqual(BL.launchOptions(flags, { headless: true, args: ["--a"] }, "chromium"), { headless: true, args: ["--a"].concat(flags) });
    assert.deepStrictEqual(BL.launchOptions(flags, { headless: true }, "firefox"), { headless: true });
    assert.deepStrictEqual(BL.launchOptions(flags, {}, "webkit"), {});
    assert.deepStrictEqual(BL.launchOptions([], {}, "chromium"), {}, "no flags: no args key");
    // a stand-in context records what grantClipboard does with it
    const fakeCtx = () => { const log = []; return { log, grantPermissions: async (perms, o) => log.push(["grant", perms, o]), addInitScript: async fn => log.push(["init", fn]), pages: () => [{ evaluate: async fn => log.push(["eval", fn]) }] }; };
    let c = fakeCtx(); await BL.grantClipboard(c, undefined, "chromium");
    assert.deepStrictEqual(c.log, [["grant", ["clipboard-read", "clipboard-write"], undefined]]);
    c = fakeCtx(); await BL.grantClipboard(c, "http://127.0.0.1:9", "chromium");
    assert.deepStrictEqual(c.log, [["grant", ["clipboard-read", "clipboard-write"], { origin: "http://127.0.0.1:9" }]]);
    for (const engine of ["firefox", "webkit"]) {
      c = fakeCtx(); await BL.grantClipboard(c, "http://127.0.0.1:9", engine);
      assert.deepStrictEqual(c.log.map(x => x[0]), ["init", "eval"], engine + ": no permission, the stand-in on later and open pages");
      assert.ok(c.log.every(x => x[1] === BL.clipboardStandIn));
    }
    // the stand-in itself, in a small fake page (Navigator.prototype, window, ClipboardItem)
    const vm = require("node:vm");
    class Navigator {} class ClipboardItem { constructor(o) { this.o = o; this.types = Object.keys(o); } async getType(t) { return this.o[t]; } }
    const page = { Navigator, ClipboardItem, Blob, navigator: new Navigator() }; page.window = page;
    vm.runInNewContext("(" + BL.clipboardStandIn.toString() + ")(); (" + BL.clipboardStandIn.toString() + ")();", page);
    const cb = page.navigator.clipboard;
    assert.ok(cb && page.window.__clipboardStandIn, "navigator.clipboard installed (twice is harmless)");
    await cb.writeText("copied text"); assert.strictEqual(await cb.readText(), "copied text");
    const items = await cb.read(); assert.strictEqual(items.length, 1); assert.strictEqual(await (await items[0].getType("text/plain")).text(), "copied text");
    await cb.write([new ClipboardItem({ "text/plain": new Blob(["from item"], { type: "text/plain" }), "text/html": new Blob(["<b>x</b>"]) })]);
    assert.strictEqual(await cb.readText(), "from item"); assert.deepStrictEqual((await cb.read())[0].types, ["text/plain", "text/html"]);
    // skipChromiumOnly's line
    const lines = []; const log0 = console.log; console.log = s => lines.push(s);
    try { BL.skipChromiumOnly("EDG-05", "CDP touch input"); } finally { console.log = log0; }
    assert.deepStrictEqual(lines, ["skip - EDG-05: needs Chromium (CDP touch input)"]);
  });
  
})().catch(e => { console.error(e); process.exit(1); });

ok("BRL-10 outside Chromium, every row core/render-perf.js lets the browser skip is rendered, so innerText holds its text", () => {
  const perf = fs.readFileSync(path.join(ROOT, "app/js/core/render-perf.js"), "utf8");
  const skipped = [...perf.matchAll(/([^{}\n]+)\{content-visibility:auto/g)].map(m => m[1].replace(/:not\([^)]*\)/g, "").trim());
  assert.ok(skipped.length >= 2, "render-perf.js rules found: " + skipped.join(" | "));
  for (const sel of skipped) assert.ok(BL.ALL_ROWS.includes(sel), `ALL_ROWS covers "${sel}"`);
  assert.match(BL.ALL_ROWS, /content-visibility: visible !important/);
});

ok("BRL-11 bundled builds: URL mapping, the skip list, the smoke-bundled CI job and run-tests --bundled", () => {
  const app = path.join(ROOT, "app"), d = "http://127.0.0.1:4321";
  assert.strictEqual(BL.mapAppUrl("file://" + app + "/index.html#inbox", d), d + "/index.html#inbox");
  assert.strictEqual(BL.mapAppUrl("file://" + app + "/test/fixtures/a.html", d), d + "/test/fixtures/a.html");
  for (const u of ["file:///elsewhere/index.html", "http://127.0.0.1:1/index.html", "file://" + app + "x/index.html"]) assert.strictEqual(BL.mapAppUrl(u, d), u, u);
  assert.strictEqual(BL.mapAppUrl("file://" + app + "/index.html", null), "file://" + app + "/index.html", "no TRELLIS_APP_DIR: unchanged");
  assert.strictEqual(BL.appUrl(), null, "no build: nothing served");
  assert.strictEqual(BL.appDir({}), null); assert.strictEqual(BL.appDir({ TRELLIS_APP_DIR: "dist/web" }), path.resolve("dist/web"));
  assert.strictEqual(BL.appPath("file://" + app + "/js/core/core.js"), "js/core/core.js"); assert.strictEqual(BL.appPath("https://x.test/js/a.js"), null);
  assert.strictEqual(BL.appPath(d + "/b/lz-x.1.js?v=2", d), "b/lz-x.1.js", "the served build's URLs too, without the query"); assert.strictEqual(BL.appPath("http://127.0.0.1:1/js/a.js", d), null);
  assert.strictEqual(BL.bundled("js/core/core.js", null), "js/core/core.js", "no build: the file itself");
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "brl-")); fs.mkdirSync(path.join(tmp, "b"));
  fs.writeFileSync(path.join(tmp, "b", "manifest.json"), JSON.stringify({ map: { "js/x.js": "b/lz-x.12345678.js" } }));
  try { const r = spawnSync(process.execPath, ["-e", `const B = require(${JSON.stringify(path.join(__dirname, "browser-lib.js"))}); console.log(B.bundled("js/x.js"), B.bundled("js/y.js"))`], { env: Object.assign({}, process.env, { TRELLIS_APP_DIR: tmp }), encoding: "utf8" });
    assert.strictEqual(r.stdout.trim(), "b/lz-x.12345678.js js/y.js", r.stderr); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  for (const [f, why] of Object.entries(BL.BUNDLE_SKIP)) { assert.ok(fs.existsSync(path.join(__dirname, f)), f + " exists"); assert.ok(String(why).length > 20, f + " says why"); }
  const runners = ["extension-order.smoke.js", "choices.smoke.js", "applock.smoke.js", "atrest.smoke.js"].map(f => fs.readFileSync(path.join(__dirname, f), "utf8"));
  for (const s of [runners[0], runners[1], runners[3], fs.readFileSync(path.join(__dirname, "docs-lib.js"), "utf8")]) assert.match(s, /if \(buildSkip\(id\)\) return;/, "the check runners of extension-order, choices and docs-lib (applock) call buildSkip");
  for (const [id, why] of Object.entries(BL.BUILD_SKIP)) {
    assert.ok(String(why).length > 20, id + " says why");
    assert.ok(runners.some(s => s.includes(`T("${id}"`)), id + " is a check group of a suite that calls buildSkip");
    assert.strictEqual(BL.buildSkip(id, {}), "", id + " runs against the source app");
    assert.strictEqual(BL.buildSkip(id, { TRELLIS_APP_DIR: "dist/web" }), why, id + " is skipped against a build");
  }
  assert.strictEqual(BL.buildSkip("XO-01", { TRELLIS_APP_DIR: "dist/web" }), "", "other check groups run against a build");
  const ci = fs.readFileSync(path.join(ROOT, ".github/workflows/ci.yml"), "utf8"), job = (ci.split(/\n  smoke-bundled:\n/)[1] || "").split(/\n  [\w-]+:\n/)[0];
  assert.ok(job, "ci.yml has a smoke-bundled job");
  assert.match(job, /node scripts\/build-web\.js web\n/); assert.match(job, /TRELLIS_APP_DIR: dist\/web/); assert.match(job, /shard: \[1, 2, 3, 4, 5, 6\]/);
  assert.match(job, /node scripts\/run-tests\.js --smoke --bundled --shard=\$\{\{ matrix\.shard \}\}\/6/);
  const rt = fs.readFileSync(path.join(ROOT, "scripts/run-tests.js"), "utf8");
  assert.match(rt, /!bundledRun \|\| !Object\.prototype\.hasOwnProperty\.call\(BL\.BUNDLE_SKIP, f\)/, "run-tests --bundled leaves out BUNDLE_SKIP (read from browser-lib.js)");
});

(async () => {
  // BRL-12 the bundled build is served over HTTP (serveApp), not opened from file://
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "brl12-"));
  fs.mkdirSync(path.join(tmp, "locales")); fs.writeFileSync(path.join(tmp, "index.html"), "<p>hi</p>"); fs.writeFileSync(path.join(tmp, "locales", "de.json"), "{}");
  fs.writeFileSync(path.join(tmp, "a.wasm"), "x"); fs.writeFileSync(path.join(tmp, "b.js"), "1");
  const srv = await BL.serveApp(tmp);
  try {
    const base = "http://127.0.0.1:" + srv.address().port, get = async (u, o) => { const r = await fetch(base + u, o); return [r.status, r.headers.get("content-type"), await r.text()]; };
    assert.deepStrictEqual(await get("/"), [200, "text/html; charset=utf-8", "<p>hi</p>"], "a folder answers with its index.html");
    assert.deepStrictEqual((await get("/locales/de.json")).slice(0, 2), [200, "application/json; charset=utf-8"]);
    assert.strictEqual((await get("/b.js?x=1"))[1], "text/javascript; charset=utf-8"); assert.strictEqual((await get("/a.wasm"))[1], "application/wasm");
    assert.strictEqual((await get("/test/browser-lib.test.js"))[0], 200, "test/… comes from app/test (the suites' fixtures)");
    for (const u of ["/missing.js", "/%2e%2e/package.json", "/..%2fpackage.json", "/locales/%00"]) assert.strictEqual((await get(u))[0], 404, u);
    assert.strictEqual((await get("/b.js", { method: "POST" }))[0], 405);
    assert.strictEqual(BL.servedFile("/../../etc/passwd", tmp), null);
    assert.strictEqual((await get("/js/platform/platform.js"))[0], 200, "js/platform/platform.js, which only the app targets ship: the source copy");
    assert.strictEqual((await get("/__repo/package.json"))[0], 200, "__repo/ serves what a suite injects from the repository");
    const app = path.join(ROOT, "app");
    assert.strictEqual(BL.sourceUrl("file://" + app + "/b.js", tmp, base), base + "/b.js", "an app file the build has: from the build");
    assert.strictEqual(BL.sourceUrl("file://" + app + "/js/platform/platform.js", tmp, base), base + "/__repo/app/js/platform/platform.js", "one it leaves out: the source file");
    assert.strictEqual(BL.sourceUrl("file:///etc/hosts", tmp, base), "file:///etc/hosts"); assert.strictEqual(BL.sourceUrl("file://" + app + "/b.js", tmp, null), "file://" + app + "/b.js");
    // a route sees a request for the served build only when its matcher matches the same file over file://
    const req = u => { const r = { done: "", request: () => ({ url: () => u }), fallback: () => { r.done = "fallback"; } }; return r; };
    const run = (m, u) => { const r = req(u); BL.servedRoute(m, x => { x.done = "handler"; }, () => base)(r); return r.done; };
    assert.strictEqual(run(/^https?:\/\//, base + "/index.html"), "fallback", "a network block does not block the app");
    assert.strictEqual(run(/^https?:\/\//, "https://cdn.test/x.js"), "handler", "it still blocks the network");
    assert.strictEqual(run("**/vendor/{marked,purify}.min.js", base + "/vendor/purify.min.js"), "handler", "a glob for an app file still matches it");
    assert.strictEqual(run(u => u.pathname.endsWith("/de.json"), base + "/locales/de.json"), "handler", "a predicate gets the file:// URL");
    assert.strictEqual(run("**/v1/data*", base + "/index.html"), "fallback");
    n++; console.log("  ok - BRL-12 a bundled build is served over HTTP: content types, index.html, test/ fixtures, nothing outside; routes keep file:// matching");
  } finally { srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
  // BRL-13 every context answers the pinned CDN files from a vendor folder (no network, same bytes, SRI still checked)
  {
    const vd = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "brl13-"));
    try {
      fs.writeFileSync(path.join(vd, "Sortable.min.js"), "/* sortable */"); fs.writeFileSync(path.join(vd, "purify.min.js"), "/* purify */");
      assert.strictEqual(BL.vendorFile("https://cdn.jsdelivr.net/npm/sortablejs@1.15.2/Sortable.min.js", vd), path.join(vd, "Sortable.min.js"));
      assert.strictEqual(BL.vendorFile("https://cdn.jsdelivr.net/npm/dompurify@3.5.1/dist/purify.min.js?x=1", vd), path.join(vd, "purify.min.js"), "the package path (from) maps to the vendor file name");
      assert.strictEqual(BL.vendorFile("https://cdn.jsdelivr.net/npm/sortablejs@1.15.1/Sortable.min.js", vd), null, "another version is not the pinned file");
      assert.strictEqual(BL.vendorFile("https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js", vd), null, "a pinned file the folder lacks goes to the network");
      assert.strictEqual(BL.vendorFile("https://evil.test/npm/sortablejs@1.15.2/Sortable.min.js", vd), null);
      const src = fs.readFileSync(path.join(ROOT, "app/test/browser-lib.js"), "utf8");
      assert.match(src, /c\.route\(CDN_RE, cdnRoute\)/, "launch() adds the route to every new context");
      n++; console.log("  ok - BRL-13 the pinned CDN files are answered from app/vendor (pkg@version/from of build-web.js VENDOR), nothing else");
    } finally { fs.rmSync(vd, { recursive: true, force: true }); }
  }
  // BRL-14 smoke suites save screenshots only through saveShot: never into app/test, and only when SHOTS is set
  {
    for (const f of fs.readdirSync(path.join(ROOT, "app/test")).filter(f => f.endsWith(".js"))) {
      const src = fs.readFileSync(path.join(ROOT, "app/test", f), "utf8");
      assert.ok(!/\.screenshot\(\{\s*path:\s*path\.(join|resolve)\(__dirname/.test(src), f + " writes a screenshot into app/test (use saveShot)");
    }
    const was = process.env.SHOTS; delete process.env.SHOTS;
    let called = 0;
    try { assert.strictEqual(await BL.saveShot({ screenshot: async () => { called++; } }, "x.png"), null); } finally { if (was !== undefined) process.env.SHOTS = was; }
    assert.strictEqual(called, 0, "no SHOTS: no screenshot");
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "brl14-"));
    try {
      process.env.SHOTS = dir;
      let opts = null;
      const file = await BL.saveShot({ screenshot: async o => { opts = o; } }, "../escape.png", { fullPage: true });
      assert.strictEqual(file, path.join(dir, "escape.png"), "the name stays inside the folder");
      assert.deepStrictEqual(opts, { fullPage: true, path: file });
    } finally { if (was === undefined) delete process.env.SHOTS; else process.env.SHOTS = was; fs.rmSync(dir, { recursive: true, force: true }); }
    n++; console.log("  ok - BRL-14 screenshots go through saveShot: nothing without SHOTS, a temporary folder with it, never app/test");
  }
  console.log(`browser-lib.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
