/* A "device" for the smoke suites that sync: its own browser context (own storage, so its own device id) with one page on
 * the app as a local server serves it. The five steps every such suite's device() began with.
 *
 * openServedApp(browser, base, {width, height, hash}) → {ctx, p}
 *   browser   the suite's own browser (from ./browser-lib.js or Playwright: this file launches nothing).
 *   base      the address the app is served at (sync-server-lib.js startSyncServer().base, or a suite's own static
 *             file server); every other http(s) host is blocked.
 *   width, height  the viewport (default 1280 × 900); hash: the view the app opens on (default "next").
 *   p.errs    the page's uncaught errors (messages), for the suite to assert on.
 * It returns once the app says it is ready (S.ready). What the device is then set up with (sync provider, names, test
 * switches) stays in the suite.
 * Tests: test/device-lib.test.js (DVL-01…03). */
"use strict";

const READY_TIMEOUT_MS = 20000;

async function openServedApp(browser, base, { width = 1280, height = 900, hash = "next" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  await p.goto(base + "/index.html#" + hash);
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: READY_TIMEOUT_MS });
  return { ctx, p };
}

module.exports = { openServedApp };
