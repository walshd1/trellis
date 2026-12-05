/* The browser side of the fuzz targets that need the real page (sanitizer, settings-file; docs/testing-fuzz.md "Browser
 * targets"): one Chromium (Playwright) with app/index.html opened from disk, and batches of inputs checked inside the page.
 *   open()                       → {page, close()} once the app is ready (S.ready)
 *   batch(page, fnSrc, inputs, ms) → [[i, failure | null]] for inputs [[i, input]]: fnSrc is the source of an
 *                                  `(input) => void` that throws on a failure; a batch slower than ms is a hang
 * Node only (scripts/fuzz). Tests: app/test/fuzz-sanitizer.smoke.js. */
"use strict";
const path = require("node:path");

/** Chromium with the app loaded from disk. */
async function open() {
  const { chromium } = require("playwright");
  const b = await chromium.launch();
  const ctx = await b.newContext({ locale: "en-US", viewport: { width: 400, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e && e.message)));
  await page.goto("file://" + path.join(__dirname, "..", "..", "..", "app", "index.html"));
  await page.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 60000 });
  return { page, errors, close: () => b.close() };
}

/** Run fnSrc on every input inside the page; a thrown error becomes {sig, name, message}. */
async function batch(page, fnSrc, inputs, ms = 30000) {
  const run = page.evaluate(async ({ src, list }) => {
    const fn = (0, eval)("(" + src + ")");
    const out = [];
    for (const [i, x] of list) {
      try { await fn(x); out.push([i, null]); }
      catch (e) { out.push([i, { name: (e && e.name) || "Error", message: String(e && e.message || e).slice(0, 500), stack: String(e && e.stack || "").split("\n").slice(0, 4).join("\n") }]); }
    }
    return out;
  }, { src: fnSrc, list: inputs });
  let timer;
  const hang = new Promise(res => { timer = setTimeout(() => res(null), ms); });
  const r = await Promise.race([run, hang]);
  clearTimeout(timer);
  if (r === null) return inputs.map(([i]) => [i, { name: "Hang", message: `the batch did not finish within ${ms} ms`, stack: "" }]);
  return r;
}

module.exports = { open, batch };
