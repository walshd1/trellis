/* Which Playwright browser the smoke suites launch: TRELLIS_BROWSER=chromium (the default, unchanged behaviour), firefox or
 * webkit. Suites that should also run in Firefox and WebKit take their launcher from here instead of require("playwright")
 * .chromium; CI runs that cross-browser subset (CROSS_BROWSER below, .github/workflows/ci.yml job "cross-browser") with
 * each engine. Chromium-only features (CDP sessions, clipboard permissions, launch flags) are not used by the subset;
 * suites that need them guard with onlyChromium(). Exposes {name, browserType, chromium, isChromium, select, onlyChromium,
 * CROSS_BROWSER}; `chromium` is an alias of browserType so a suite switches with a one-line change.
 * Used by: test/docs-lib.js (every docs-*.smoke.js), shell, ui-layout, calendar-reload, ui-calendar, delta-sync, crdt-sync,
 * edgeless-sync, k-a11y and a11y-gaps smoke suites. Tests: test/browser-lib.test.js (BRL-01…04). docs/testing.md. */
"use strict";

const ENGINES = ["chromium", "firefox", "webkit"];

/* The smoke suites CI runs in Firefox and WebKit (file names in app/test). Picked to cover core render, the editor, sync,
 * accessibility, the calendar and the whiteboard without Chromium-only APIs; test/browser-lib.test.js checks each one
 * takes its browser from this file and uses no CDP session or Chromium-only permission. */
const CROSS_BROWSER = [
  "shell.smoke.js", "ui-layout.smoke.js", "calendar-reload.smoke.js", "ui-calendar.smoke.js", "docs-editor.smoke.js",
  "delta-sync.smoke.js", "crdt-sync.smoke.js", "edgeless-sync.smoke.js", "k-a11y.smoke.js", "a11y-gaps.smoke.js",
];

/** The engine name for an environment (TRELLIS_BROWSER, default chromium); throws on an unknown name. */
function select(env = process.env) {
  const name = String(env.TRELLIS_BROWSER || "chromium").trim().toLowerCase() || "chromium";
  if (!ENGINES.includes(name)) throw new Error(`TRELLIS_BROWSER="${env.TRELLIS_BROWSER}" is not one of ${ENGINES.join(", ")}`);
  return name;
}

const name = select();
let type = null;
/** The Playwright BrowserType for the selected engine (playwright is required on first use, so select() needs no install). */
const browserType = () => type || (type = require("playwright")[name]);

/** Run fn only under Chromium (CDP, Chromium launch flags); elsewhere log a skip line and return undefined. */
async function onlyChromium(what, fn) {
  if (name === "chromium") return fn();
  console.log(`skip ${what}: needs Chromium (TRELLIS_BROWSER=${name})`);
  return undefined;
}

const launcher = { launch: (...a) => browserType().launch(...a), get name() { return name; } };
module.exports = { name, isChromium: name === "chromium", browserType: launcher, chromium: launcher, select, onlyChromium, ENGINES, CROSS_BROWSER };
