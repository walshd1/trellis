/* Which Playwright browser the smoke suites launch: TRELLIS_BROWSER=chromium (the default, unchanged behaviour), firefox or
 * webkit. Suites that should also run in Firefox and WebKit take their launcher from here instead of require("playwright")
 * .chromium; CI runs that cross-browser subset (CROSS_BROWSER below, .github/workflows/ci.yml job "cross-browser") with
 * each engine (scripts/run-tests.js --cross-browser reads the list). Chromium-only features (CDP sessions, clipboard
 * permissions, launch flags) are not used by the subset, or only behind the guards described above stripGuarded. Exposes
 * {name, browserType, isChromium, launchOptions, grantClipboard, skipChromiumOnly, select, ENGINES, CROSS_BROWSER, ...};
 * a suite switches with a one-line change: `const { browserType } = require("./browser-lib.js")`, then browserType.launch().
 * Used by: test/docs-lib.js (every docs-*.smoke.js) and every smoke suite that needs no Chromium-only API (chromiumOnly
 * below); scripts/run-tests.js (--cross-browser runs CROSS_BROWSER, --cross-browser-all every suite crossEligible accepts:
 * the manual "cross-browser-all" CI job that finds suites ready to join the subset). Tests: test/browser-lib.test.js
 * (BRL-01…11). docs/testing.md.
 * Built output: with TRELLIS_APP_DIR=<folder> (a build, e.g. dist/web from scripts/build-web.js), every page a suite opens
 * on app/ (file://…/app/…, or the sync server's TRELLIS_SYNC_WEB_DIR=app) opens the same path in that folder instead, so
 * the suites run against the bundled build (appDir, mapAppUrl; scripts/run-tests.js --bundled; BUNDLE_SKIP lists the
 * suites that cannot, with the reason). */
"use strict";

const ENGINES = ["chromium", "firefox", "webkit"];

/* The smoke suites CI runs in Firefox and WebKit on every push (file names in app/test): every suite that passed in both
 * engines in the manual "cross-browser-all" run of 2026-12-08 (112 of the 162 eligible ones),
 * less 7 that failed now and then in later CI runs (d-notes, g-tasks, live, lookfeel, office-export, org-extra,
 * wave11-notes), plus 7 that passed in both engines in the run of 2026-12-10 (e2e-default, edgeless-live,
 * link-providers, p-accounts, server-trust, sync-freshness, ui-sp), plus 15 that passed in both engines in the
 * run of 2026-12-10 after wave R (d-plugins, features, fuzz-sanitizer, k-backup, l-atrest, m-webauthn, r19-files,
 * redteam-crypto2, settings-redraw, w13-org, w13-wave-e, wave10-data, wave12-notes, wave5-big, wave9-data; the 5 dropped
 * earlier for flaking stay out until they pass a few runs): 127. test/browser-lib.test.js checks each one takes its browser from this file and uses no Chromium-only API. */
const CROSS_BROWSER = [
  "a11y-gaps.smoke.js", "ai-build.smoke.js", "appflowy-ai.smoke.js", "appflowy-db.smoke.js", "appflowy-pages.smoke.js",
  "audit8-app.smoke.js", "bench-engine.smoke.js", "bugs.smoke.js", "calendar-reload.smoke.js", "choices.smoke.js",
  "collab.smoke.js", "crdt-sync.smoke.js", "d-calendar.smoke.js", "d-collab.smoke.js", "d-integrations.smoke.js",
  "d-plugins.smoke.js", "delta-sync.smoke.js", "docs-ai.smoke.js", "docs-comments.smoke.js", "docs-editor.smoke.js",
  "docs-history.smoke.js", "docs-io.smoke.js", "docs-org.smoke.js", "docs-publish.smoke.js", "e2e-default.smoke.js",
  "edgeless-live.smoke.js", "edgeless-sync.smoke.js", "features.smoke.js", "files.smoke.js", "final.smoke.js",
  "fixes-ui.smoke.js", "fuzz-sanitizer.smoke.js", "g-collab.smoke.js", "globals.smoke.js", "i-phrase.smoke.js",
  "i18n-extra.smoke.js", "inbox-mode.smoke.js", "inbox-sync.smoke.js", "integrations-extra.smoke.js",
  "integrations.smoke.js", "io-extra.smoke.js", "io-more.smoke.js", "k-a11y.smoke.js", "k-backup.smoke.js",
  "k-interrupt.smoke.js", "k-upgrade.smoke.js", "l-atrest.smoke.js", "l-auth.smoke.js", "l-crypto.smoke.js",
  "lazy.smoke.js", "link-providers.smoke.js", "list-markup.smoke.js", "live-edit.smoke.js", "m-webauthn.smoke.js",
  "n-ha.smoke.js", "net-sec.smoke.js", "o-admin-cluster.smoke.js", "o-cluster.smoke.js", "objects.smoke.js",
  "p-accounts.smoke.js", "p-admin-console.smoke.js", "p-billing.smoke.js", "pages-parity.smoke.js", "parity3.smoke.js",
  "perf-w11p.smoke.js", "plane-b.smoke.js", "platform.smoke.js", "presets.smoke.js", "qa-nextcloud.smoke.js",
  "qb-workspace.smoke.js", "r10-notes.smoke.js", "r10-tasks.smoke.js", "r10.smoke.js", "r11.smoke.js", "r13.smoke.js",
  "r15.smoke.js", "r16.smoke.js", "r19-files.smoke.js", "r2-affine.smoke.js", "r2-anytype.smoke.js", "r2-plane.smoke.js",
  "r3-affine.smoke.js", "redteam-client3.smoke.js", "redteam-crypto2.smoke.js", "redteam-depth.smoke.js",
  "restore-pages.smoke.js", "restored-notice.smoke.js", "resurrect-sync.smoke.js", "server-trust.smoke.js",
  "settings-file.smoke.js", "settings-meta.smoke.js", "settings-redraw.smoke.js", "shell.smoke.js",
  "space-view-state.smoke.js", "spaces-e2e.smoke.js", "spaces-r3.smoke.js", "spaces.smoke.js", "storage-full.smoke.js",
  "sync-freshness.smoke.js", "taskwarrior-b.smoke.js", "taskwarrior-big.smoke.js", "taskwarrior-r2.smoke.js",
  "taskwarrior.smoke.js", "todo-inert.smoke.js", "todo-tt.smoke.js", "track-sync.smoke.js", "ui-calendar.smoke.js",
  "ui-flows.smoke.js", "ui-layout.smoke.js", "ui-plane.smoke.js", "ui-sp.smoke.js", "w13-hooks.smoke.js",
  "w13-native.smoke.js", "w13-org.smoke.js", "w13-wave-e.smoke.js", "wave10-data.smoke.js", "wave10-int.smoke.js",
  "wave11-sec.smoke.js", "wave12-core.smoke.js", "wave12-notes.smoke.js", "wave5-big.smoke.js", "wave5-ui.smoke.js",
  "wave7-ui.smoke.js", "wave9-data.smoke.js", "wave9-pages.smoke.js", "workspaces-scope.smoke.js", "zk-more.smoke.js"
];

/* Keeping the Chromium-only parts of a suite, so the rest of it can run in Firefox and WebKit:
 *   - `isChromium`: true when the selected engine is Chromium. Put a Chromium-only check in
 *     `if (isChromium) { ... } else skipChromiumOnly(id, what);`, or a one-line `if (isChromium) ...;`,
 *     `isChromium ? ... : ...` or `isChromium && ...`. chromiumOnly does not count a CDP session, clipboard / microphone
 *     permission, launch flag or Chromium-only API inside such a block, or after such a test on the same line.
 *     `!isChromium` guards nothing (an `else` block of `if (!isChromium)` still counts).
 *   - `launchOptions(chromiumArgs, opts)`: launch options with the Chromium command-line flags only when the engine is
 *     Chromium (Firefox and WebKit refuse them): browserType.launch(launchOptions(["--use-fake-ui-for-media-stream"])).
 *   - `grantClipboard(context, origin)`: Chromium grants the clipboard-read / -write permissions. Firefox and WebKit have
 *     no such permission, so a navigator.clipboard stand-in (text and items kept in the page) is installed on every page
 *     of the context, open or loaded later: the app's copy / paste code still runs and its result can be asserted.
 *   - `skipChromiumOnly(id, what)`: prints "skip - <id>: needs Chromium (<what>)" so a reader sees what was not checked. */

/** The suite source with the parts chromiumOnly does not count blanked out (same length): `if (isChromium ...) { ... }`
 * blocks, the statement after `if (isChromium ...)` without a block or after `isChromium ?` / `isChromium &&` (up to its
 * `;`, the end of its line or the bracket that encloses it), and the arguments of launchOptions(...). Brackets inside
 * strings and comments do not count. */
function stripGuarded(src) {
  const s = String(src), out = s.split("");
  const wipe = (a, b) => { for (let i = a; i < b && i < s.length; i++) if (out[i] !== "\n") out[i] = " "; };
  /* `code`: s with comments, strings and regular-expression literals blanked (same length), so a guard or bracket inside
   * one does not count. A `/` starts a regex when the code before it ends in an operator or an opening bracket. */
  const cs = s.split("");
  for (let j = 0; j < s.length; j++) {
    const c = s[j], from = j;
    if (c === "/" && s[j + 1] === "/") { const e = s.indexOf("\n", j); j = (e < 0 ? s.length : e) - 1; }
    else if (c === "/" && s[j + 1] === "*") { const e = s.indexOf("*/", j + 2); j = e < 0 ? s.length : e + 1; }
    else if (c === '"' || c === "'" || c === "`") { for (j++; j < s.length && s[j] !== c; j++) if (s[j] === "\\") j++; }
    else if (c === "/" && /(^|[(,=:[!&|?{};+\-*%<>~^]|\breturn)\s*$/.test(s.slice(Math.max(0, j - 12), j))) {
      let cls = false;
      for (j++; j < s.length && s[j] !== "\n"; j++) { if (s[j] === "\\") j++; else if (s[j] === "[") cls = true; else if (s[j] === "]") cls = false; else if (s[j] === "/" && !cls) break; }
    } else continue;
    for (let k = from; k <= j && k < s.length; k++) if (s[k] !== "\n") cs[k] = " ";
  }
  const code = cs.join("");
  /* Walks `code` from i keeping bracket depth. stmt false: the index just after the bracket that closes the one at i.
   * stmt true: the index of the `;`, `,` or newline that ends the statement or expression at depth 0, or of the bracket
   * that closes an enclosing one. s.length when the source ends first. */
  const walk = (i, stmt) => {
    let depth = 0;
    for (let j = i; j < code.length; j++) {
      const c = code[j];
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") { if (--depth === 0 && !stmt) return j + 1; if (depth < 0) return j; }
      else if (stmt && depth === 0 && (c === ";" || c === "," || c === "\n")) return j;
    }
    return s.length;
  };
  let m;
  const ifRe = /\bif\s*\(\s*isChromium\b(?=\s*(\)|&&))/g;
  while ((m = ifRe.exec(code))) {
    const paren = code.indexOf("(", m.index), after = walk(paren, false);
    const k = after + /^\s*/.exec(code.slice(after))[0].length;
    wipe(paren, code[k] === "{" ? walk(k, false) : walk(k, true));
  }
  const exprRe = /(?<![!\w.$])isChromium\s*(\?|&&)/g;
  while ((m = exprRe.exec(code))) wipe(m.index, walk(m.index, true));
  const loRe = /\blaunchOptions\s*\(/g;
  while ((m = loRe.exec(code))) { const paren = m.index + m[0].length - 1; wipe(paren, walk(paren, false)); }
  return out.join("");
}

/** Chromium-only features a suite's source uses outside the parts stripGuarded blanks (CDP sessions, clipboard
 * permissions, Chromium launch flags, microphone / camera permissions, PDF printing, service-worker / coverage /
 * persistent-context APIs); [] when none, so the suite can run in any engine. */
function chromiumOnly(src) {
  const s = stripGuarded(src), out = [];
  if (/newCDPSession|newBrowserCDPSession/.test(s)) out.push("CDP session");
  if (/clipboard-(read|write)/.test(s)) out.push("clipboard permission");
  if (/launch\(\{[^)]*args:/.test(s) || /\bargs:\s*\[\s*["'`]--/.test(s)) out.push("launch flags");
  if (/["'](microphone|camera)["']/.test(s)) out.push("media permission");
  if (/\.pdf\(/.test(s)) out.push("page.pdf");
  if (/serviceWorkers\(|backgroundPages|page\.coverage|launchPersistentContext/.test(s)) out.push("Chromium-only API");
  return out;
}
/** Whether a suite (its source, plus docs-lib.js's when it uses that) takes its browser from this file and uses nothing
 * chromiumOnly finds: it can be run with TRELLIS_BROWSER=firefox or webkit. */
function crossEligible(src, docsLibSrc = "") {
  const viaDocs = /require\(["']\.\/docs-lib(\.js)?["']\)/.test(src);
  if (!viaDocs && !/require\(["']\.\/browser-lib\.js["']\)/.test(src)) return false;
  if (/require\(["']playwright["']\)/.test(src)) return false;
  return !chromiumOnly(src).length && !(viaDocs && chromiumOnly(docsLibSrc).length);
}

/** The engine name for an environment (TRELLIS_BROWSER, default chromium); throws on an unknown name. */
function select(env = process.env) {
  const name = String(env.TRELLIS_BROWSER || "chromium").trim().toLowerCase() || "chromium";
  if (!ENGINES.includes(name)) throw new Error(`TRELLIS_BROWSER="${env.TRELLIS_BROWSER}" is not one of ${ENGINES.join(", ")}`);
  return name;
}

const name = select();
let type = null;
/** The Playwright BrowserType for the selected engine (playwright is required on first use, so select() needs no install). */
const playwrightType = () => type || (type = require("playwright")[name]);

/* Firefox and WebKit leave the text of rows that content-visibility:auto skips (off-screen list rows and board cards,
 * core/render-perf.js) out of innerText, which Chromium keeps; the suites read innerText, so in those engines every
 * page renders the rows. The rule only changes when rows are painted, not what they hold. */
const ALL_ROWS = "#viewBody .list > .row, #viewBody .kb-body > .kb-card { content-visibility: visible !important }";
/** Init script: adopts the ALL_ROWS rule as a constructed stylesheet (not a <style> element, which a page's strict
 * Content-Security-Policy would block and report as a violation the suites count). */
function renderAllRows(css) {
  if (window.__pwAllRows) return; window.__pwAllRows = true;
  try { const sh = new CSSStyleSheet(); sh.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; } catch (e) { /* no constructed stylesheets */ }
}
/** Launches the selected engine; outside Chromium every new context gets the ALL_ROWS init script. */
async function launch(...a) {
  const b = await playwrightType().launch(...a);
  if (name === "chromium") return b;
  const newContext = b.newContext.bind(b), newPage = b.newPage.bind(b);
  b.newContext = async (...o) => { const c = await newContext(...o); await c.addInitScript(renderAllRows, ALL_ROWS); return c; };
  b.newPage = async (...o) => { const pg = await newPage(...o); await pg.addInitScript(renderAllRows, ALL_ROWS); return pg; };
  return b;
}
/** Init script for onLoad in Firefox: reports each script element and stylesheet link the page adds, and each fetch(), to
 * the exposed __pwLoad(url, type). */
function reportLoads() {
  const seen = new WeakSet(), tell = (u, t) => { try { window.__pwLoad(new URL(u, location.href).href, t); } catch (e) { /* page gone */ } };
  const add = n => {
    if (n.nodeType !== 1 || seen.has(n)) return;
    if (n.tagName === "SCRIPT" && n.src) { seen.add(n); tell(n.src, "script"); } else if (n.tagName === "LINK" && /stylesheet/.test(n.rel) && n.href) { seen.add(n); tell(n.href, "stylesheet"); }
  };
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(add))).observe(document, { childList: true, subtree: true });
  const f = window.fetch; if (f) window.fetch = function (r, o) { tell(typeof r === "string" ? r : (r && r.url) || String(r), "fetch"); return f.call(this, r, o); };
}
/** Calls fn(url, resourceType) for each file the page asks for. Firefox reports no request events for file:// pages, so
 * there an init script reports each script and stylesheet element the page adds and each fetch() (what the lazy-loading
 * checks count; a file preloaded and then run is reported once, when its script element is added). */
async function onLoad(page, fn) {
  if (name !== "firefox") { page.on("request", r => fn(r.url(), r.resourceType())); return; }
  await page.exposeFunction("__pwLoad", (u, t) => fn(u, t));
  await page.addInitScript(reportLoads);
}
/** {launch(...), name}: launches the selected engine (not necessarily Chromium). */
const browserType = { launch, get name() { return name; } };
/** True when the selected engine is Chromium: the only one with CDP, clipboard permissions and Chromium launch flags. */
const isChromium = name === "chromium";

/** Options for browserType.launch(): `opts`, plus `chromiumArgs` as command-line flags when the engine is Chromium. */
function launchOptions(chromiumArgs = [], opts = {}, engine = name) {
  const o = Object.assign({}, opts);
  if (engine === "chromium" && chromiumArgs.length) o.args = (o.args || []).concat(chromiumArgs);
  return o;
}

/* Installed in every page by grantClipboard outside Chromium: a navigator.clipboard kept in the page (writeText,
 * readText, write, read), so the app's copy and paste code runs and its result can be read back. Runs in the page. */
function clipboardStandIn() {
  if (window.__clipboardStandIn) return;
  window.__clipboardStandIn = true;
  let text = "", items = null;
  const asItem = t => typeof ClipboardItem === "function" ? new ClipboardItem({ "text/plain": new Blob([t], { type: "text/plain" }) }) : { types: ["text/plain"], getType: async () => new Blob([t], { type: "text/plain" }) };
  const cb = {
    writeText: async t => { text = String(t); items = null; },
    readText: async () => text,
    write: async list => {
      items = Array.from(list || []); text = "";
      for (const it of items) if (it && it.types && Array.from(it.types).includes("text/plain")) text = await (await it.getType("text/plain")).text();
    },
    read: async () => items || (text ? [asItem(text)] : []),
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
  };
  try { Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get: () => cb }); } catch (e) { /* keep the engine's own */ }
}

/** Lets the pages of `context` use the clipboard API. Chromium: grants the clipboard permissions (for `origin` when given,
 * else every origin). Firefox and WebKit: clipboardStandIn on the open pages and on every page loaded later. */
async function grantClipboard(context, origin, engine = name) {
  if (engine === "chromium") return context.grantPermissions(["clipboard-read", "clipboard-write"], origin ? { origin } : undefined);
  await context.addInitScript(clipboardStandIn);
  for (const p of context.pages()) await p.evaluate(clipboardStandIn).catch(() => {});
}

/** Runs in the page (page.evaluate(firePaste, text)): what Ctrl+V does with `text` on the clipboard, for engines where the
 * page cannot fill the system clipboard (clipboardStandIn only feeds navigator.clipboard): a paste event with the text on
 * the focused element and, unless a handler cancels it, the browser's own insertion of the text. */
function firePaste(text) {
  const el = document.activeElement || document.body, dt = new DataTransfer();
  dt.setData("text/plain", text);
  if (el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }))) document.execCommand("insertText", false, text);
}

/** Prints the line that tells a reader a Chromium-only check did not run in this engine. */
function skipChromiumOnly(id, what) { console.log(`skip - ${id}: needs Chromium (${what})`); }

/* The smoke suites that cannot run against a bundled build (TRELLIS_APP_DIR; scripts/run-tests.js --bundled skips them; CI
 * job "smoke-bundled"), each with the reason: they check the source tree itself (file paths, per-file requests and
 * preload hints, the plain page's file:// fallbacks), which the build replaces by design. */
const BUNDLE_SKIP = {
  "e-lazy.smoke.js": "counts the requests and preload hints of individual group files (ELZ-xx); a build loads one bundle per group",
};

/* Check groups that cannot pass against any build opened from file://, bundled or not (`node scripts/build-web.js web
 * --no-bundle` fails them the same way), so a run with TRELLIS_APP_DIR skips them with the reason (buildSkip): a build
 * loads interface languages with fetch() only (its locales/<code>.js fallback for file:// pages is dropped), and ships
 * marked and DOMPurify in vendor/, so a check that blocks the CDN to see the fallback renderer gets the real libraries. */
const LANG = "a build loads languages with fetch(), which a file:// page cannot use";
const BUILD_SKIP = {
  "XO-15": LANG, "CHO-07": LANG, "LK-04": LANG,
  "XO-25": "a build ships marked and DOMPurify in vendor/, so blocking the CDN does not bring up the fallback renderer",
  "XO-52": "a build ships marked and DOMPurify in vendor/, so blocking the CDN does not bring up the fallback renderer",
  "AR4-05": "it loads js/platform/platform.js to stand in for the apps, and the web build injects that file only into app targets",
};
/** With TRELLIS_APP_DIR set: the reason check group id cannot run against a build (BUILD_SKIP), after printing the skip
 *  line; otherwise "". A suite's check runner returns early when it is not "".
 *  TRELLIS_BUILD_SKIP=0 runs them anyway (to see them fail the same way against a --no-bundle build). */
function buildSkip(id, env = process.env) {
  const why = appDir(env) && env.TRELLIS_BUILD_SKIP !== "0" && BUILD_SKIP[id];
  if (why) console.log(`skip - ${id}: not against a build (${why})`);
  return why || "";
}

const APP_SRC = require("node:path").resolve(__dirname, "..");
/** The folder the suites open the app from: TRELLIS_APP_DIR (resolved) when set, else null (app/ itself). */
const appDir = (env = process.env) => (env.TRELLIS_APP_DIR ? require("node:path").resolve(env.TRELLIS_APP_DIR) : null);
/** url with an app/ file:// prefix moved to dir (appDir()); anything else unchanged. */
function mapAppUrl(url, dir = appDir()) {
  const from = "file://" + APP_SRC + "/";
  return dir && typeof url === "string" && url.startsWith(from) ? "file://" + dir + "/" + url.slice(from.length) : url;
}
/** The path of url relative to the app folder the suites open (app/, or TRELLIS_APP_DIR), or null for any other URL. */
function appPath(url, dir = appDir() || APP_SRC) { const b = "file://" + dir + "/"; return typeof url === "string" && url.startsWith(b) ? url.slice(b.length) : null; }
let bundleMap = null;
/** The src a page loads app file f from: in a bundled build its bundle (TRELLIS_BUNDLES, from the build's b/manifest.json),
 *  else f itself. A suite that counts requests or script tags per file compares through this. */
function bundled(f, dir = appDir()) {
  if (!dir) return f;
  if (!bundleMap) { try { bundleMap = JSON.parse(require("node:fs").readFileSync(dir + "/b/manifest.json", "utf8")).map || {}; } catch (e) { bundleMap = {}; } }
  return bundleMap[f] || f;
}
if (appDir()) {
  const D = appDir(), cp = require("node:child_process"), fs = require("node:fs");
  // the suites' fixture pages and scripts (test/fixtures/…) load relative to the page: link them into the build folder
  try { if (!fs.existsSync(D + "/test")) fs.symlinkSync(APP_SRC + "/test", D + "/test", "dir"); } catch (e) { /* read-only build folder: fixtures missing */ }
  /** page.goto through mapAppUrl, patched once on the Page prototype (every page of every context). */
  const patchPage = pg => { const P = Object.getPrototypeOf(pg); if (P.__appDir) return pg; const goto = P.goto; P.goto = function (url, ...o) { return goto.call(this, mapAppUrl(url, D), ...o); }; P.__appDir = true; return pg; };
  /** A browser whose new pages (directly or through a new context) open app/ files from D. */
  const wrap = b => {
    if (b.__appDir) return b; b.__appDir = true;
    const np = b.newPage.bind(b), nc = b.newContext.bind(b);
    b.newPage = async (...o) => patchPage(await np(...o));
    b.newContext = async (...o) => { const c = await nc(...o); const cp2 = c.newPage.bind(c); c.newPage = async () => patchPage(await cp2()); return c; };
    return b;
  };
  const pw = require("playwright");
  for (const e of ENGINES) { const t = pw[e], l = t.launch.bind(t); t.launch = async (...a) => wrap(await l(...a)); }
  // a sync server started to serve app/ (TRELLIS_SYNC_WEB_DIR) serves D instead (test/sync-server-lib.js does the same)
  for (const k of ["spawn", "fork", "execFile"]) {
    const f = cp[k];
    cp[k] = function (...a) { for (const x of a) if (x && typeof x === "object" && !Array.isArray(x) && x.env && x.env.TRELLIS_SYNC_WEB_DIR && require("node:path").resolve(x.env.TRELLIS_SYNC_WEB_DIR) === APP_SRC) x.env = Object.assign({}, x.env, { TRELLIS_SYNC_WEB_DIR: D }); return f.apply(this, a); };
  }
}

module.exports = { name, browserType, isChromium, launchOptions, grantClipboard, clipboardStandIn, firePaste, skipChromiumOnly, select, ENGINES, CROSS_BROWSER, ALL_ROWS, onLoad, chromiumOnly, stripGuarded, crossEligible, BUNDLE_SKIP, BUILD_SKIP, buildSkip, appDir, mapAppUrl, appPath, bundled };
