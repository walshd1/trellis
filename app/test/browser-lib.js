/* Which Playwright browser the smoke suites launch: TRELLIS_BROWSER=chromium (the default, unchanged behaviour), firefox or
 * webkit. Suites that should also run in Firefox and WebKit take their launcher from here instead of require("playwright")
 * .chromium; CI runs that cross-browser subset (CROSS_BROWSER below, .github/workflows/ci.yml job "cross-browser") with
 * each engine (scripts/run-tests.js --cross-browser reads the list). Chromium-only features (CDP sessions, clipboard
 * permissions, launch flags) are not used by the subset. Exposes {name, browserType, select, ENGINES, CROSS_BROWSER};
 * a suite switches with a one-line change: `const { browserType } = require("./browser-lib.js")`, then browserType.launch().
 * Used by: test/docs-lib.js (every docs-*.smoke.js) and every smoke suite that needs no Chromium-only API (chromiumOnly
 * below); scripts/run-tests.js (--cross-browser runs CROSS_BROWSER, --cross-browser-all every suite crossEligible accepts:
 * the manual "cross-browser-all" CI job that finds suites ready to join the subset). Tests: test/browser-lib.test.js
 * (BRL-01…08). docs/testing.md. */
"use strict";

const ENGINES = ["chromium", "firefox", "webkit"];

/* The smoke suites CI runs in Firefox and WebKit on every push (file names in app/test): every suite that passed in both
 * engines in the manual "cross-browser-all" run of 2026-12-08 (112 of the 162 eligible ones),
 * less 7 that failed now and then in later CI runs (d-notes, g-tasks, live, lookfeel, office-export, org-extra,
 * wave11-notes), plus 7 that passed in both engines in the run of 2026-12-10 (e2e-default, edgeless-live,
 * link-providers, p-accounts, server-trust, sync-freshness, ui-sp): 112. test/browser-lib.test.js checks each one takes its browser from this file and uses no Chromium-only API. */
const CROSS_BROWSER = [
  "a11y-gaps.smoke.js", "ai-build.smoke.js", "appflowy-ai.smoke.js", "appflowy-db.smoke.js", "appflowy-pages.smoke.js",
  "audit8-app.smoke.js", "bench-engine.smoke.js", "bugs.smoke.js", "calendar-reload.smoke.js", "choices.smoke.js",
  "collab.smoke.js", "crdt-sync.smoke.js", "d-calendar.smoke.js", "d-collab.smoke.js", "d-integrations.smoke.js",
  "delta-sync.smoke.js", "docs-ai.smoke.js", "docs-comments.smoke.js", "docs-editor.smoke.js", "docs-history.smoke.js",
  "docs-io.smoke.js", "docs-org.smoke.js", "docs-publish.smoke.js", "e2e-default.smoke.js", "edgeless-live.smoke.js",
  "edgeless-sync.smoke.js", "files.smoke.js", "final.smoke.js", "fixes-ui.smoke.js", "g-collab.smoke.js",
  "globals.smoke.js", "i-phrase.smoke.js", "i18n-extra.smoke.js", "inbox-mode.smoke.js", "inbox-sync.smoke.js",
  "integrations-extra.smoke.js", "integrations.smoke.js", "io-extra.smoke.js", "io-more.smoke.js", "k-a11y.smoke.js",
  "k-interrupt.smoke.js", "k-upgrade.smoke.js", "l-auth.smoke.js", "l-crypto.smoke.js", "lazy.smoke.js",
  "link-providers.smoke.js", "list-markup.smoke.js", "live-edit.smoke.js", "n-ha.smoke.js", "net-sec.smoke.js",
  "o-admin-cluster.smoke.js", "o-cluster.smoke.js", "objects.smoke.js", "p-accounts.smoke.js",
  "p-admin-console.smoke.js", "p-billing.smoke.js", "pages-parity.smoke.js", "parity3.smoke.js", "perf-w11p.smoke.js",
  "plane-b.smoke.js", "platform.smoke.js", "presets.smoke.js", "qa-nextcloud.smoke.js", "qb-workspace.smoke.js",
  "r10-notes.smoke.js", "r10-tasks.smoke.js", "r10.smoke.js", "r11.smoke.js", "r13.smoke.js", "r15.smoke.js",
  "r16.smoke.js", "r2-affine.smoke.js", "r2-anytype.smoke.js", "r2-plane.smoke.js", "r3-affine.smoke.js",
  "redteam-client3.smoke.js", "redteam-depth.smoke.js", "restore-pages.smoke.js", "restored-notice.smoke.js",
  "resurrect-sync.smoke.js", "server-trust.smoke.js", "settings-file.smoke.js", "settings-meta.smoke.js",
  "shell.smoke.js", "space-view-state.smoke.js", "spaces-e2e.smoke.js", "spaces-r3.smoke.js", "spaces.smoke.js",
  "storage-full.smoke.js", "sync-freshness.smoke.js", "taskwarrior-b.smoke.js", "taskwarrior-big.smoke.js",
  "taskwarrior-r2.smoke.js", "taskwarrior.smoke.js", "todo-inert.smoke.js", "todo-tt.smoke.js", "track-sync.smoke.js",
  "ui-calendar.smoke.js", "ui-flows.smoke.js", "ui-layout.smoke.js", "ui-plane.smoke.js", "ui-sp.smoke.js",
  "w13-hooks.smoke.js", "w13-native.smoke.js", "wave10-int.smoke.js", "wave11-sec.smoke.js", "wave12-core.smoke.js",
  "wave5-ui.smoke.js", "wave7-ui.smoke.js", "wave9-pages.smoke.js", "workspaces-scope.smoke.js", "zk-more.smoke.js",
];

/** Chromium-only features a suite's source uses (CDP sessions, clipboard permissions, Chromium launch flags, PDF printing,
 * service-worker / coverage / persistent-context APIs); [] when none, so the suite can run in any engine. */
function chromiumOnly(src) {
  const s = String(src), out = [];
  if (/newCDPSession|newBrowserCDPSession/.test(s)) out.push("CDP session");
  if (/clipboard-(read|write)/.test(s)) out.push("clipboard permission");
  if (/launch\(\{[^)]*args:/.test(s)) out.push("launch flags");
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
module.exports = { name, browserType, select, ENGINES, CROSS_BROWSER, ALL_ROWS, onLoad, chromiumOnly, crossEligible };
