/* Which Playwright browser the smoke suites launch: TRELLIS_BROWSER=chromium (the default, unchanged behaviour), firefox or
 * webkit. Suites that should also run in Firefox and WebKit take their launcher from here instead of require("playwright")
 * .chromium; CI runs that cross-browser subset (CROSS_BROWSER below, .github/workflows/ci.yml job "cross-browser") with
 * each engine (scripts/run-tests.js --cross-browser reads the list). Chromium-only features (CDP sessions, clipboard
 * permissions, launch flags) are not used by the subset. Exposes {name, browserType, select, ENGINES, CROSS_BROWSER};
 * a suite switches with a one-line change: `const { browserType } = require("./browser-lib.js")`, then browserType.launch().
 * Used by: test/docs-lib.js (every docs-*.smoke.js) and every smoke suite that needs no Chromium-only API (chromiumOnly
 * below); scripts/run-tests.js (--cross-browser runs CROSS_BROWSER, --cross-browser-all every suite crossEligible accepts:
 * the manual "cross-browser-all" CI job that finds suites ready to join the subset). Tests: test/browser-lib.test.js
 * (BRL-01…07). docs/testing.md. */
"use strict";

const ENGINES = ["chromium", "firefox", "webkit"];

/* The smoke suites CI runs in Firefox and WebKit (file names in app/test). Picked to cover core render, the editor, sync,
 * accessibility, the calendar and the whiteboard without Chromium-only APIs; test/browser-lib.test.js checks each one
 * takes its browser from this file and uses no CDP session or Chromium-only permission. */
const CROSS_BROWSER = [
  "shell.smoke.js", "ui-layout.smoke.js", "calendar-reload.smoke.js", "ui-calendar.smoke.js", "docs-editor.smoke.js",
  "delta-sync.smoke.js", "crdt-sync.smoke.js", "edgeless-sync.smoke.js", "k-a11y.smoke.js", "a11y-gaps.smoke.js",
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

/** {launch(...), name}: launches the selected engine (not necessarily Chromium). */
const browserType = { launch: (...a) => playwrightType().launch(...a), get name() { return name; } };
module.exports = { name, browserType, select, ENGINES, CROSS_BROWSER, chromiumOnly, crossEligible };
