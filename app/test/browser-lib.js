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
 * (BRL-01…13). docs/testing.md.
 * Built output: with TRELLIS_APP_DIR=<folder> (a build, e.g. dist/web from scripts/build-web.js), that folder is served
 * over HTTP on 127.0.0.1 (serveApp) and every page a suite opens on app/ (file://…/app/…) opens the same path there
 * instead (the sync server's TRELLIS_SYNC_WEB_DIR=app serves the folder), so the suites run against the bundled build as
 * a deployment serves it (appDir, appUrl, mapAppUrl, servedRoute; scripts/run-tests.js --bundled; BUNDLE_SKIP lists the
 * suites that cannot, with the reason).
 * Screenshots: saveShot(page, name) saves one only when SHOTS is set (SHOTS=1: <tmp>/trellis-shots; SHOTS=<dir>: there),
 * never into app/test (BRL-14).
 * Waiting: the condition waits of test/wait-lib.js (until, value, poll, settle, lazyIdle) are re-exported here, so a suite
 * takes them with its browser: `const { browserType, until, poll } = require("./browser-lib.js")`. docs/testing.md "Waiting". */
"use strict";

const ENGINES = ["chromium", "firefox", "webkit"];

/* The smoke suites CI runs in Firefox and WebKit on every push (file names in app/test): every suite that passed in both
 * engines in the manual "cross-browser-all" run of 2026-12-08 (112 of the 162 eligible ones),
 * less 7 that failed now and then in later CI runs (d-notes, g-tasks, live, lookfeel, office-export, org-extra,
 * wave11-notes), plus 7 that passed in both engines in the run of 2026-12-10 (e2e-default, edgeless-live,
 * link-providers, p-accounts, server-trust, sync-freshness, ui-sp), plus 15 that passed in both engines in the
 * run of 2026-12-10 after wave R (d-plugins, features, fuzz-sanitizer, k-backup, l-atrest, m-webauthn, r19-files,
 * redteam-crypto2, settings-redraw, w13-org, w13-wave-e, wave10-data, wave12-notes, wave5-big, wave9-data), plus 4 of
 * the ones dropped for flaking that then passed in both engines in all three manual runs (2026-12-08, and 2026-12-10 at
 * 07:07 and 09:51 UTC), their WebKit failures of 2026-12-08 fixed as timing races (g-tasks, lookfeel, office-export,
 * wave11-notes; org-extra failed in WebKit on 2026-12-10 and d-notes and live in the latest run, so they stay out): 131.
 * test/browser-lib.test.js checks each one takes its browser from this file and uses no Chromium-only API. */
const CROSS_BROWSER = [
  "a11y-gaps.smoke.js", "ai-build.smoke.js", "ai-writer.smoke.js", "database-views.smoke.js", "page-tree.smoke.js",
  "audit8-app.smoke.js", "bench-engine.smoke.js", "benchmark-regressions.smoke.js", "calendar-reload.smoke.js", "choices.smoke.js",
  "collab.smoke.js", "crdt-sync.smoke.js", "calendar-lazy.smoke.js", "restricted-projects.smoke.js", "d-integrations.smoke.js",
  "plugins-switch.smoke.js", "delta-sync.smoke.js", "docs-ai.smoke.js", "docs-comments.smoke.js", "docs-editor.smoke.js",
  "docs-history.smoke.js", "docs-io.smoke.js", "docs-org.smoke.js", "docs-publish.smoke.js", "e2e-default.smoke.js",
  "edgeless-live.smoke.js", "edgeless-sync.smoke.js", "features.smoke.js", "files.smoke.js", "final.smoke.js",
  "fixes-ui.smoke.js", "fuzz-sanitizer.smoke.js", "g-collab.smoke.js", "g-tasks.smoke.js", "globals.smoke.js",
  "phrase-sign-in.smoke.js", "i18n-extra.smoke.js", "inbox-mode.smoke.js", "inbox-sync.smoke.js",
  "integrations-extra.smoke.js", "integrations.smoke.js", "io-extra.smoke.js", "io-more.smoke.js", "a11y-audit.smoke.js",
  "server-backup-drill.smoke.js", "sync-interrupted.smoke.js", "upgrade-paths.smoke.js", "atrest.smoke.js", "admin-page.smoke.js",
  "key-derivation.smoke.js", "lazy.smoke.js", "link-providers.smoke.js", "list-markup.smoke.js", "live-edit.smoke.js",
  "lookfeel.smoke.js", "admin-passkeys.smoke.js", "sync-failover.smoke.js", "net-sec.smoke.js", "admin-cluster.smoke.js",
  "cluster-move.smoke.js", "objects.smoke.js", "office-export.smoke.js", "accounts.smoke.js", "admin-consoles.smoke.js",
  "billing-plan.smoke.js", "pages-parity.smoke.js", "parity3.smoke.js", "perf-w11p.smoke.js", "plane-b.smoke.js",
  "platform.smoke.js", "presets.smoke.js", "nextcloud.smoke.js", "workspace-connections.smoke.js", "r10-notes.smoke.js",
  "r10-tasks.smoke.js", "r10.smoke.js", "r11.smoke.js", "e2e-spaces-hostile.smoke.js", "p2p-admin-key.smoke.js", "roster-unknown-op.smoke.js",
  "files-safety.smoke.js", "r2-affine.smoke.js", "r2-anytype.smoke.js", "r2-plane.smoke.js", "r3-affine.smoke.js",
  "redteam-client3.smoke.js", "redteam-crypto2.smoke.js", "deep-nesting.smoke.js", "restore-pages.smoke.js",
  "restored-notice.smoke.js", "resurrect-sync.smoke.js", "server-trust.smoke.js", "settings-file.smoke.js",
  "settings-meta.smoke.js", "settings-redraw.smoke.js", "shell.smoke.js", "space-view-state.smoke.js",
  "spaces-e2e.smoke.js", "spaces-r3.smoke.js", "spaces.smoke.js", "storage-full.smoke.js", "sync-freshness.smoke.js",
  "taskwarrior-b.smoke.js", "taskwarrior-big.smoke.js", "taskwarrior-r2.smoke.js", "taskwarrior.smoke.js",
  "todo-inert.smoke.js", "todo-tt.smoke.js", "track-sync.smoke.js", "ui-calendar.smoke.js", "ui-flows.smoke.js",
  "ui-layout.smoke.js", "ui-plane.smoke.js", "ui-sp.smoke.js", "w13-hooks.smoke.js", "native-shell.smoke.js",
  "w13-org.smoke.js", "w13-wave-e.smoke.js", "wave10-data.smoke.js", "wave10-int.smoke.js", "wave11-notes.smoke.js",
  "render-safety.smoke.js", "live-upload-switch.smoke.js", "csl-citations.smoke.js", "wave5-big.smoke.js", "wave5-ui.smoke.js",
  "wave7-ui.smoke.js", "wave9-data.smoke.js", "wave9-pages.smoke.js", "workspaces-scope.smoke.js", "slip-box-extras.smoke.js"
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
  const viaSmoke = /require\(["']\.\/smoke-lib(\.js)?["']\)/.test(src); // test/smoke-lib.js launches through this file
  if (!viaDocs && !viaSmoke && !/require\(["']\.\/browser-lib\.js["']\)/.test(src)) return false;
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
/* The app loads its pinned libraries (Sortable, marked, DOMPurify …) from the CDN with an SRI hash. A suite that does not
 * route the CDN itself used to fetch them from the real network: a slow or empty answer failed the suite now and then
 * (CI, Firefox: "None of the sha384 hashes … match" for an empty Sortable.min.js in ui-flows, d-ai, ui-project). Every
 * context launch() makes answers those requests with the same pinned file from app/vendor (scripts/build-web.js VENDOR;
 * scripts/run-tests.js fills it first), so the SRI check still runs on the real bytes. A suite's own page.route for the CDN
 * still wins (Playwright tries page routes before context routes), and a file app/vendor lacks goes to the network. */
const CDN_RE = /^https:\/\/cdn\.jsdelivr\.net\/npm\//;
let vendorPins = null;
/** The app/vendor copy of a pinned CDN file (pkg@version/from of scripts/build-web.js VENDOR) → its path, or null. */
function vendorFile(url, dir = require("node:path").join(APP_SRC, "vendor")) {
  const path = require("node:path"), fs = require("node:fs");
  if (!vendorPins) { try { vendorPins = require(path.join(APP_SRC, "..", "scripts", "build-web.js")).VENDOR || []; } catch (e) { vendorPins = []; } }
  const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/(.+?)@([^/]+)\/([^?#]+)/.exec(String(url)); if (!m) return null;
  const v = vendorPins.find(x => x.pkg === m[1] && x.version === m[2] && x.from === m[3]); if (!v) return null;
  const f = path.join(dir, v.file);
  return fs.existsSync(f) ? f : null;
}
/** The context route of launch(): a pinned CDN file from app/vendor (see above), anything else to the next handler. */
function cdnRoute(route) {
  const f = vendorFile(route.request().url());
  if (!f) return route.fallback();
  return route.fulfill({ status: 200, path: f, headers: { "content-type": /\.wasm$/.test(f) ? "application/wasm" : "text/javascript; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "no-cache" } });
}
/** Launches the selected engine. Every new context answers the pinned CDN files from app/vendor (cdnRoute); outside
 * Chromium it also gets the ALL_ROWS init script. */
async function launch(...a) {
  const b = await playwrightType().launch(...a);
  const newContext = b.newContext.bind(b), newPage = b.newPage.bind(b);
  const prep = async (c, target, sw) => { if (!sw) await c.route(CDN_RE, cdnRoute); if (name !== "chromium") await target.addInitScript(renderAllRows, ALL_ROWS); };
  // Request interception keeps a service worker from controlling the page in Firefox, so a context that asks for
  // service workers outside Chromium skips the CDN route (platform.smoke.js: the served build has no CDN scripts anyway)
  b.newContext = async (...o) => { const c = await newContext(...o); await prep(c, c, name !== "chromium" && !!(o[0] && o[0].serviceWorkers === "allow")); return c; };
  b.newPage = async (...o) => { const pg = await newPage(...o); await prep(pg.context(), pg); return pg; };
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
  "lazy-groups.smoke.js": "counts the requests and preload hints of individual group files (ELZ-xx); a build loads one bundle per group",
};

/* Check groups that cannot pass against a build, bundled or not, each with the reason; a run with TRELLIS_APP_DIR skips
 * them (buildSkip). Empty since the build is served over HTTP (serveApp): the language checks (XO-15, CHO-07, LK-04) fetch
 * locales/<code>.json as a deployment does; the checks that want the fallback Markdown renderer block vendor/ marked and
 * DOMPurify as well as the CDN (XO-25, XO-52); js/platform/platform.js, which only the app targets ship, is a STAND_IN
 * (AR4-05). Add an id here only for a check that truly cannot apply to a build. */
const BUILD_SKIP = {};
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

/* With TRELLIS_APP_DIR set, the build is served over HTTP on 127.0.0.1 (serveApp), as a deployment serves it, instead of
 * being opened from file://: a build fetches its interface languages (locales/<code>.json), which a file:// page cannot.
 * appUrl() is that server's origin once it listens (every browser launch waits for it). */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".ico": "image/x-icon", ".wasm": "application/wasm", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".csv": "text/csv; charset=utf-8",
  ".ics": "text/calendar; charset=utf-8", ".xml": "application/xml", ".pdf": "application/pdf", ".zip": "application/zip",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".mp4": "video/mp4", ".webm": "video/webm" };
/* Source files a suite loads by hand to stand in for an app target (the apps load js/platform/platform.js and its three parts right after
 * core.js; l-atrest AR4-05, redteam-client RTC-04c/d, wave10-ai W10A-08). The web build ships it only in the app targets,
 * so a build without it is served the source copy at that path. */
const STAND_IN = ["js/platform/platform-pure.js", "js/platform/platform-ics.js", "js/platform/platform-ai.js", "js/platform/platform.js"];
/** The file a request path names: test/… from app/test (the suites' fixtures, also those a suite writes at run time),
 *  __repo/… from the repository (only what a suite injects itself: sourceUrl), a STAND_IN file the build lacks from app/,
 *  anything else from dir; null outside them (no "..", no NUL). A directory answers with its index.html. */
function servedFile(urlPath, dir, src = APP_SRC) {
  const path = require("node:path"), fs = require("node:fs");
  let p; try { p = decodeURIComponent(String(urlPath).split(/[?#]/)[0]); } catch (e) { return null; }
  if (p.includes("\0") || p.split("/").includes("..")) return null;
  const rel = path.posix.normalize("/" + p).slice(1);
  let root = dir, r = rel;
  if (rel === "test" || rel.startsWith("test/")) root = src;
  else if (rel.startsWith("__repo/")) { root = path.dirname(src); r = rel.slice(7); }
  else if (STAND_IN.includes(rel) && !fs.existsSync(path.join(dir, rel))) root = src;
  let f = path.join(root, r);
  if (f !== root && !f.startsWith(root + path.sep)) return null;
  try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); } catch (e) { return null; }
  return f;
}
/** A static server for dir on 127.0.0.1 (an ephemeral port): GET and HEAD, content types by extension, no-cache, 404 for
 *  anything missing. Unreferenced, so it never keeps a suite's process alive. → Promise of the listening server. */
function serveApp(dir, src = APP_SRC) {
  const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
  const srv = http.createServer((req, res) => {
    const read = req.method === "GET" || req.method === "HEAD", f = read ? servedFile(req.url, dir, src) : null;
    const fail = () => { res.writeHead(read ? 404 : 405, { "Content-Type": "text/plain; charset=utf-8" }); res.end("not found"); };
    if (!f) return fail();
    fs.readFile(f, (err, buf) => {
      if (err) return fail();
      res.writeHead(200, { "Content-Type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream", "Content-Length": buf.length, "Cache-Control": "no-cache" });
      res.end(req.method === "HEAD" ? undefined : buf);
    });
  });
  srv.on("connection", s => s.unref());
  return new Promise((ok, no) => { srv.once("error", no); srv.listen(0, "127.0.0.1", () => { srv.unref(); ok(srv); }); });
}
let served = null; // "http://127.0.0.1:<port>" once serveApp listens
/** The origin the build (TRELLIS_APP_DIR) is served at; null without a build or before its server listens. */
const appUrl = () => served;
/** url with an app/ file:// prefix moved to the same path under `to` (the served build, appUrl()); anything else unchanged. */
function mapAppUrl(url, to = appUrl()) {
  const from = "file://" + APP_SRC + "/";
  return to && typeof url === "string" && url.startsWith(from) ? to.replace(/\/$/, "") + "/" + url.slice(from.length) : url;
}
/** For a script or style sheet a suite injects itself (page.addScriptTag / addStyleTag with a file:// url): an app/ file
 *  the build has comes from the build (mapAppUrl), any other file of the repository from the served __repo/ (a source
 *  file the web build leaves out, such as js/platform/platform.js, or a fixture); anything else unchanged. */
function sourceUrl(url, dir = appDir(), to = appUrl()) {
  const path = require("node:path"), fs = require("node:fs"), repo = path.dirname(APP_SRC);
  if (!to || typeof url !== "string" || !url.startsWith("file://")) return url;
  const f = path.resolve(decodeURIComponent(url.slice(7).split(/[?#]/)[0]));
  if (dir && f.startsWith(APP_SRC + path.sep) && !f.startsWith(path.join(APP_SRC, "test") + path.sep) && fs.existsSync(path.join(dir, path.relative(APP_SRC, f)))) return mapAppUrl("file://" + f, to);
  return f.startsWith(repo + path.sep) ? to.replace(/\/$/, "") + "/__repo/" + path.relative(repo, f).split(path.sep).map(encodeURIComponent).join("/") : url;
}
/** Load a script of the suite's own (a fixture, test data, the packaged app's platform files) into page p. The page's rule
 *  for text (js/security/no-code.js) refuses addresses outside the app, so this gives the address a pass of its own, which
 *  only code that already runs in the page can do; the CSP below it still applies. */
function addScript(p, url) {
  return p.evaluate(u => new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = window.trustedTypes ? trustedTypes.createPolicy("dompurify", { createScriptURL: x => x }).createScriptURL(u) : u;
    s.onload = () => res(); s.onerror = () => rej(new Error("addScript: " + u)); document.head.appendChild(s);
  }), sourceUrl(url));
}
/** The path of url relative to the app the suites open (app/ over file://, or the served build), without query or hash;
 *  null for any other URL. */
function appPath(url, base = appUrl()) {
  if (typeof url !== "string") return null;
  for (const b of [base && base.replace(/\/$/, "") + "/", "file://" + APP_SRC + "/"]) if (b && url.startsWith(b)) return url.slice(b.length).split(/[?#]/)[0];
  return null;
}
/** Playwright's URL glob as a RegExp: ** any characters, * any but "/", {a,b} either; everything else literal. */
function globRe(g) {
  let re = "", alt = false;
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*") { if (g[i + 1] === "*") { re += ".*"; i++; } else re += "[^/]*"; }
    else if (c === "{") { alt = true; re += "("; } else if (c === "}" && alt) { alt = false; re += ")"; } else if (c === "," && alt) re += "|";
    else re += c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  }
  return new RegExp("^" + re + "$");
}
/** Whether a page.route matcher (glob string, RegExp or predicate) matches url. */
function routeMatches(m, url) {
  if (typeof m === "function") { try { return !!m(new URL(url)); } catch (e) { return false; } }
  if (m instanceof RegExp) { m.lastIndex = 0; return m.test(url); }
  return typeof m === "string" && globRe(m).test(url);
}
/** A route handler that sees a request for the served build (appUrl()) only when its matcher would match the same file
 *  opened from app/ over file:// (a suite's `route(/^https?:\/\//, r => r.abort())` blocks the network, not the app);
 *  any other such request falls through to the next handler or the network, as a file:// load would. */
function servedRoute(matcher, handler, base = () => appUrl()) {
  return function (route, ...a) {
    const b = base(), url = route.request().url();
    if (b && appPath(url, b) !== null && !routeMatches(matcher, "file://" + APP_SRC + "/" + url.slice(b.length + 1))) return route.fallback();
    return handler.call(this, route, ...a);
  };
}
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
  const ready = serveApp(D).then(s => { served = "http://127.0.0.1:" + s.address().port; });
  // a sync server serving the build (below) serves the suites' fixtures (test/…) from it too: link them into the build folder
  try { if (!fs.existsSync(D + "/test")) fs.symlinkSync(APP_SRC + "/test", D + "/test", "dir"); } catch (e) { /* read-only build folder: fixtures missing */ }
  /** page.goto through mapAppUrl and page.route / context.route through servedRoute, patched once on the Page and
   *  BrowserContext prototypes (every page of every context). */
  const patchProto = (o, goto) => {
    const P = Object.getPrototypeOf(o); if (P.__appDir) return o; P.__appDir = true;
    if (goto) {
      const g = P.goto; P.goto = function (url, ...a) { return g.call(this, mapAppUrl(url), ...a); };
      for (const k of ["addScriptTag", "addStyleTag"]) { const f = P[k]; P[k] = function (o, ...a) { return f.call(this, o && o.url ? Object.assign({}, o, { url: sourceUrl(o.url) }) : o, ...a); }; }
    }
    const r = P.route, u = P.unroute, handlers = new WeakMap();
    P.route = function (url, handler, ...a) { if (!handlers.has(handler)) handlers.set(handler, servedRoute(url, handler)); return r.call(this, url, handlers.get(handler), ...a); };
    P.unroute = function (url, handler, ...a) { return u.call(this, url, handler && handlers.has(handler) ? handlers.get(handler) : handler, ...a); };
    return o;
  };
  const patchPage = pg => { patchProto(pg, true); patchProto(pg.context()); return pg; };
  /** A browser whose new pages (directly or through a new context) open app/ files from the served build. */
  const wrap = b => {
    if (b.__appDir) return b; b.__appDir = true;
    const np = b.newPage.bind(b), nc = b.newContext.bind(b);
    b.newPage = async (...o) => patchPage(await np(...o));
    b.newContext = async (...o) => { const c = patchProto(await nc(...o)); const cp2 = c.newPage.bind(c); c.newPage = async () => patchPage(await cp2()); return c; };
    return b;
  };
  const pw = require("playwright");
  for (const e of ENGINES) { const t = pw[e], l = t.launch.bind(t); t.launch = async (...a) => { await ready; return wrap(await l(...a)); }; }
  // a sync server started to serve app/ (TRELLIS_SYNC_WEB_DIR) serves D instead (test/sync-server-lib.js does the same)
  for (const k of ["spawn", "fork", "execFile"]) {
    const f = cp[k];
    cp[k] = function (...a) { for (const x of a) if (x && typeof x === "object" && !Array.isArray(x) && x.env && x.env.TRELLIS_SYNC_WEB_DIR && require("node:path").resolve(x.env.TRELLIS_SYNC_WEB_DIR) === APP_SRC) x.env = Object.assign({}, x.env, { TRELLIS_SYNC_WEB_DIR: D }); return f.apply(this, a); };
  }
}

const { onlyIds, until, value, poll, settle, lazyIdle } = require("./wait-lib.js");
/** Save a screenshot of page as <name> only when SHOTS is set: SHOTS=1 writes to <tmp>/trellis-shots, SHOTS=<dir> to that
 * folder. A normal run writes nothing (nothing lands in app/test). Returns the file path, or null. */
async function saveShot(page, name, opts = {}) {
  const want = process.env.SHOTS;
  if (!want) return null;
  const dir = want === "1" ? require("node:path").join(require("node:os").tmpdir(), "trellis-shots") : want;
  require("node:fs").mkdirSync(dir, { recursive: true });
  const file = require("node:path").join(dir, require("node:path").basename(name));
  await page.screenshot(Object.assign({}, opts, { path: file }));
  return file;
}

module.exports = { addScript, onlyIds, saveShot, until, value, poll, settle, lazyIdle, vendorFile, name, browserType, isChromium, launchOptions, grantClipboard, clipboardStandIn, firePaste, skipChromiumOnly, select, ENGINES, CROSS_BROWSER, ALL_ROWS, onLoad, chromiumOnly, stripGuarded, crossEligible, BUNDLE_SKIP, BUILD_SKIP, buildSkip, appDir, appUrl, mapAppUrl, appPath, bundled, serveApp, servedFile, servedRoute, sourceUrl };
