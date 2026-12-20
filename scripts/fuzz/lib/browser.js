/* The browser side of the fuzz targets that need the real page (sanitizer, settings-file; docs/testing-fuzz.md "Browser
 * targets"): one Chromium (Playwright) with app/index.html opened from disk, and batches of inputs checked inside the page.
 *   open()                       → {page, close()} once the app is ready (S.ready)
 *   batch(page, fnSrc, inputs, ms) → [[i, failure | null]] for inputs [[i, input]]: fnSrc is the source of an
 *                                  `(input) => void` that throws on a failure; a batch slower than ms is a hang
 * Node only (scripts/fuzz). Tests: app/test/fuzz-sanitizer.smoke.js. */
"use strict";
const path = require("node:path");

/**
 * The CDN libraries the page loads (DOMPurify, marked, SortableJS) are served from node_modules when the pinned version is
 * installed, so the sanitizer is fuzzed as users get it (with DOMPurify) and the run is the same online and offline;
 * every other outside request is refused.
 */
async function routeLibs(ctx) {
  const fs = require("node:fs");
  const nm = path.join(__dirname, "..", "..", "..", "node_modules");
  const libs = [
    [/\/dompurify\/([\d.]+)\/purify\.min\.js$/, "dompurify", "dist/purify.min.js"],
    [/\/marked\/([\d.]+)\/marked\.min\.js$/, "marked", "marked.min.js"],
    [/\/sortablejs@([\d.]+)\/Sortable\.min\.js$/, "sortablejs", "Sortable.min.js"],
  ];
  await ctx.route(/^https?:\/\//, r => {
    const url = r.request().url();
    for (const [re, pkg, file] of libs) {
      const m = re.exec(url); if (!m) continue;
      try {
        if (JSON.parse(fs.readFileSync(path.join(nm, pkg, "package.json"), "utf8")).version !== m[1]) break;
        return r.fulfill({ status: 200, contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" }, body: fs.readFileSync(path.join(nm, pkg, file)) });
      } catch (e) { break; }
    }
    return r.abort();
  });
}

/** The browser TRELLIS_BROWSER names (app/test/browser-lib.js; Chromium by default) with the app loaded from disk. */
async function open() {
  const { browserType } = require(path.join(__dirname, "..", "..", "..", "app", "test", "browser-lib.js"));
  const b = await browserType.launch();
  const ctx = await b.newContext({ locale: "en-US", viewport: { width: 400, height: 800 } });
  await routeLibs(ctx);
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
