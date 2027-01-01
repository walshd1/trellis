/* Wave E, package e-lazy (ids ELZ-xx): Lazy.load(group) downloads a group's files (and the files of the groups in its
 * `needs`) in parallel, then runs them strictly in the listed order, each once (js/core/ui-base.js Lazy / lzHint; CONTRACT.md
 * section 5 "Lazy groups"). The page is served by a small HTTP server in this file that adds a delay per script, so the
 * time a group takes shows how many round trips it waited for.
 *   ELZ-01 seven files whose answers arrive in reverse order: they run in the listed order, each once, in about one round
 *          trip (sequential loading took the sum of the delays)
 *   ELZ-02 needs: the needed group's files and the group's own download together; needed files run first
 *   ELZ-03 a file that fails (404): the load rejects, the group is not marked loaded, files after it do not run, files
 *          before it ran once; a retry once the file is there runs only what had not run, in order
 *   ELZ-04 concurrent Lazy.load calls share one load; each file is downloaded once (the hint's answer is reused)
 *   ELZ-05 the real "editor", "plugins" and "ai" groups with 150 ms per script: timing (printed) and every file loaded
 *   ELZ-06 file:// (as the other suites): the fixture group loads in order, nothing left behind, no preload warnings
 *   ELZ-07 the PWA build (scripts/build-web.js "pwa") under its service worker: the groups load, and offline too
 *   ELZ-08 a plain http start: the idle groups load, no hint is left behind and Chromium reports no unused preload
 * Run: node app/test/lazy-groups.smoke.js   (ONLY=ELZ-03 runs one) */
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)

const APPDIR = path.resolve(__dirname, "..");
const FILE_APP = "file://" + path.join(APPDIR, "index.html");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
let n = 0; const fails = []; let browser;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** A static server for root with control over delays: GET /__ctl?delay=ms&match=file,file&fail=a,b sets them; /js/__lz/<name>.js?d=ms
 *  answers a generated fixture that records its name in window.__elz (after d ms; 404 while <name> is in fail). hits counts
 *  requests per path + query. */
function serve(root) {
  const st = { delay: 0, match: null, fail: new Set(), hits: {} };
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x"); const key = u.pathname + u.search;
    if (u.pathname === "/__ctl") {
      const q = u.searchParams; if (q.has("delay")) st.delay = +q.get("delay"); if (q.has("match")) st.match = q.get("match") ? new Set(q.get("match").split(",")) : null;
      if (q.has("fail")) st.fail = new Set(q.get("fail").split(",").filter(Boolean)); if (q.has("reset")) st.hits = {};
      res.end("ok"); return;
    }
    st.hits[key] = (st.hits[key] || 0) + 1;
    const lz = /^\/js\/__lz\/([\w-]+)\.js$/.exec(u.pathname);
    if (lz) {
      await sleep(+u.searchParams.get("d") || 0);
      if (st.fail.has(lz[1])) { res.writeHead(404); res.end("missing"); return; }
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-store" });
      res.end(`(window.__elz = window.__elz || []).push(${JSON.stringify(lz[1])});`); return;
    }
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, "") || "index.html";
    const full = path.join(root, rel);
    if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); res.end(); return; }
    if (st.delay && /\.js$/.test(rel) && (!st.match || st.match.has(rel))) await sleep(st.delay);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(rel)] || "application/octet-stream", "Cache-Control": "no-cache" });
    fs.createReadStream(full).pipe(res);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r({ srv, st, url: "http://127.0.0.1:" + srv.address().port + "/" })));
}

const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 60000 });
/** One check group: a fresh context and page at base (index.html), hosts other than base's aborted. */
const T = async (id, base, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 }, locale: "en-US" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.warns = [];
    p.on("pageerror", e => p.errs.push(e.message));
    p.on("console", m => { if (m.type() === "warning" || m.type() === "error") p.warns.push(m.text()); });
    if (!o.ctx || !o.ctx.serviceWorkers) await p.route(u => !String(u).startsWith(base.replace(/[^/]*$/, "")) && !String(u).startsWith("file:"), r => r.abort());
    // on file:// the fixtures answer under js/: the page loads scripts from the app's own folders only (js/security/no-code.js)
    if (base.startsWith("file:")) await p.route(/\/js\/test-fixtures\//, r => r.fulfill({ path: path.join(__dirname, "fixtures", path.basename(new URL(r.request().url()).pathname)), contentType: "text/javascript" }));
    if (o.init) await p.addInitScript(o.init);
    await p.goto(base + "#inbox", { waitUntil: "domcontentloaded" }); await ready(p);
    const ev = (f, a) => p.evaluate(f, a);
    await fn({ p, ctx, ok, ev });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};
/* idle callbacks held back, so the "idle" groups (editor, plugins) only load when the test asks (as test/notes-lazy.smoke.js) */
const NOIDLE = () => { Object.defineProperty(window, "requestIdleCallback", { value: () => 0, writable: false, configurable: false }); };
/** Time Lazy.load(id) in the page (ms) and the group's done flag. */
const timed = (ev, id) => ev(id => { const t0 = performance.now(); return Lazy.load(id).then(() => ({ ms: Math.round(performance.now() - t0), done: Lazy.loaded(id) }), e => ({ ms: Math.round(performance.now() - t0), err: String(e && e.message) })); }, id);

(async () => {
  browser = await chromium.launch();
  const H = await serve(APPDIR);
  const ctl = q => fetch(H.url + "__ctl?" + q).then(r => r.text());
  const timings = {};

  await T("ELZ-01", H.url, async ({ ok, ev }) => {
    // file i answers after (7 - i) * 60 ms: the first file arrives last
    const files = [0, 1, 2, 3, 4, 5, 6].map(i => `js/__lz/r${i}.js?d=${(7 - i) * 60}`);
    await ev(f => Lazy.group("elz1", { files: f }), files);
    const r = await timed(ev, "elz1"); timings.reverse7 = r.ms;
    ok(JSON.stringify(await ev(() => window.__elz)) === JSON.stringify(["r0", "r1", "r2", "r3", "r4", "r5", "r6"]), "files run in the listed order although they arrive in reverse: " + JSON.stringify(await ev(() => window.__elz)));
    ok(r.done && files.every(f => H.st.hits["/" + f] === 1), "each file downloaded once and the group is loaded");
    console.log(`  ELZ-01: 7 files (420…60 ms each, sum 1680 ms) loaded in ${r.ms} ms`);
    ok(r.ms < 1000, `about one round trip (the slowest file, 420 ms), not their sum (1680 ms): ${r.ms} ms`);
    { const left = (await ev(() => [...document.querySelectorAll("link[data-lz]")].map(l => l.getAttribute("href")))).filter(h => files.includes(h)); ok(!left.length, "none of its download hints left in the page (other groups may still be loading): " + left.join(", ")); }
  });

  await T("ELZ-02", H.url, async ({ ok, ev }) => {
    const dep = [0, 1, 2].map(i => `js/__lz/d${i}.js?d=150`), own = [0, 1, 2].map(i => `js/__lz/o${i}.js?d=150`);
    await ev(([d, o]) => { Lazy.group("elz2d", { files: d }); Lazy.group("elz2", { files: o, needs: ["elz2d"] }); }, [dep, own]);
    const r = await timed(ev, "elz2"); timings.needs3plus3 = r.ms;
    ok(JSON.stringify(await ev(() => window.__elz)) === '["d0","d1","d2","o0","o1","o2"]', "the needed group's files run first, then the group's own, in order");
    ok(r.done && (await ev(() => Lazy.loaded("elz2d"))), "both groups are loaded");
    console.log(`  ELZ-02: 3 + 3 files (needs), 150 ms each, loaded in ${r.ms} ms`);
    ok(r.ms < 700, `the needed group's files and the group's own download together (sequential: 900 ms): ${r.ms} ms`);
  });

  await T("ELZ-03", H.url, async ({ ok, ev }) => {
    await ctl("fail=f2");
    const files = [0, 1, 2, 3].map(i => `js/__lz/f${i}.js?d=${i === 2 ? 50 : 120}`);
    await ev(f => { Lazy.group("elz3", { files: f }); Lazy.act("elz3", "elz3-act"); }, files);
    const r = await timed(ev, "elz3");
    ok(r.err && /f2/.test(r.err), "the load rejects with the failing file: " + r.err);
    ok(!(await ev(() => Lazy.loaded("elz3"))), "the group is not marked loaded");
    ok(await ev(() => !document.querySelector("link[data-lz]")), "the hints of the files it did not reach are gone");
    ok(JSON.stringify(await ev(() => window.__elz)) === '["f0","f1"]', "files before the failing one ran, files after it did not: " + JSON.stringify(await ev(() => window.__elz)));
    await ev(() => ACT["elz3-act"]()); await sleep(300);
    ok(/didn't load/.test(await ev(() => document.body.innerText)), "an action stub that fails says so (om.loadFail)");
    await ctl("fail=");
    const r2 = await timed(ev, "elz3");
    ok(r2.done && JSON.stringify(await ev(() => window.__elz)) === '["f0","f1","f2","f3"]', "a retry runs only the files that had not run, in order: " + JSON.stringify(await ev(() => window.__elz)));
  });

  await T("ELZ-04", H.url, async ({ ok, ev }) => {
    await ctl("reset=1");
    const files = [0, 1, 2, 3, 4].map(i => `js/__lz/c${i}.js?d=100`);
    await ev(f => Lazy.group("elz4", { files: f }), files);
    const same = await ev(() => Lazy.load("elz4") === Lazy.load("elz4"));
    await ev(() => Promise.all([Lazy.load("elz4"), Lazy.load("elz4"), Lazy.loadAll()]));
    ok(same, "concurrent calls get the same promise");
    ok(JSON.stringify(await ev(() => window.__elz)) === '["c0","c1","c2","c3","c4"]', "each file ran once, in order");
    ok(files.every(f => H.st.hits["/" + f] === 1), "each file was downloaded once (the hint's answer is what runs): " + JSON.stringify(files.map(f => H.st.hits["/" + f])));
    ok((await ev(f => f.map(s => document.querySelectorAll(`script[src="${s}"]`).length), files)).every(c => c === 1), "one script tag per file");
  });

  for (const g of ["editor", "plugins", "ai"]) {
    await T("ELZ-05", H.url, async ({ ok, ev }) => {
      const files = await ev(g => Lazy.list().find(x => x.id === g).files, g);
      const deps = await ev(g => (Lazy.list().find(x => x.id === g).needs || []), g);
      ok(!(await ev(g => Lazy.loaded(g), g)), `"${g}" is not loaded before first use`);
      await ev(() => performance.setResourceTimingBufferSize(5000)); // 240+ start-up scripts fill the default 250-entry buffer
      await ctl("delay=150&match=" + encodeURIComponent(files.join(",")));
      const r = await timed(ev, g); await ctl("delay=0&match=");
      timings[g] = r.ms;
      console.log(`  ELZ-05: "${g}" (${files.length} files, 150 ms each${deps.length ? ", needs " + deps : ""}) loaded in ${r.ms} ms`);
      ok(r.done, `"${g}" loads`);
      const order = await ev(f => f.map(s => { const e = performance.getEntriesByName(new URL(s, location.href).href)[0]; return e ? Math.round(e.responseEnd) : -1; }), files);
      ok(order.every(t => t > 0), "every file was fetched");
      ok(r.ms < files.length * 150 * 0.75, `in about one or two round trips, not ${files.length} (${files.length * 150} ms): ${r.ms} ms`);
    }, { init: NOIDLE });
  }

  await T("ELZ-06", FILE_APP, async ({ p, ok, ev }) => {
    const FIX = ["js/test-fixtures/lazy-a.js", "js/test-fixtures/lazy-b.js"];
    await ev(f => Lazy.group("elz6", { files: f }), FIX);
    await ev(() => Promise.all([Lazy.load("elz6"), Lazy.load("elz6")]));
    ok(JSON.stringify(await ev(() => window.__lzOrder)) === '["a","b"]' && (await ev(() => window.__lzRuns)) === 1, "file://: the files run in order, once");
    ok(await ev(() => Lazy.load("editor").then(() => Lazy.loaded("editor") && typeof W11N.linkify === "function")), "file://: the editor group loads");
    // the idle groups (ai, whiteboard, …) are loading meanwhile: once they are done no hint is left
    const left = await p.waitForFunction(() => !document.querySelector("link[data-lz]"), null, { timeout: 15000 }).then(() => [], () => ev(() => [...document.querySelectorAll("link[data-lz]")].map(l => l.getAttribute("href"))));
    ok(!left.length, "no download hints left once the idle groups are loaded: " + left.join(", "));
    await sleep(3500); // Chromium warns about an unused preload about 3 s after the load event
    const w = p.warns.filter(t => /preload/i.test(t));
    ok(!w.length, "no preload warnings: " + w.join("; "));
  });

  await T("ELZ-08", H.url, async ({ p, ok }) => {
    // a plain http(s) start: the idle groups load with their hints; none is left over and Chromium reports no unused preload
    const left = await p.waitForFunction(() => !document.querySelector("link[data-lz]"), null, { timeout: 15000 }).then(() => true, () => false);
    ok(left, "no download hints left once the idle groups are loaded");
    await sleep(3500);
    const w = p.warns.filter(t => /preload/i.test(t));
    ok(!w.length, "no preload warnings: " + w.join("; "));
  });

  // ELZ-07: the PWA build under its service worker (scripts/build-web.js), served by the delaying server
  if (!process.env.ONLY || process.env.ONLY.split(",").includes("ELZ-07")) {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-elz-"));
    try {
      await require(path.join(APPDIR, "..", "scripts", "build-web.js")).build("pwa", { out, quiet: true });
      const B = await serve(out);
      try {
        await T("ELZ-07", B.url, async ({ p, ctx, ok, ev }) => {
          await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true), null, { timeout: 30000 });
          await p.reload(); await ready(p);
          ok(await ev(() => !!navigator.serviceWorker.controller), "the page is controlled by the service worker");
          for (const g of ["editor", "plugins"]) { const r = await timed(ev, g); ok(r.done, `"${g}" loads under the service worker (${r.ms} ms)`); }
          await ev(() => new Promise(r => setTimeout(r, 1500))); // the worker's background warm-up of the lazy files
          await ctx.setOffline(true);
          const r = await timed(ev, "ai");
          ok(r.done, `offline, "ai" loads from the worker's cache (${r.ms} ms)` + (r.err ? ": " + r.err : ""));
          await ctx.setOffline(false);
        }, { ctx: { serviceWorkers: "allow" }, init: NOIDLE });
      } finally { B.srv.close(); }
    } finally { fs.rmSync(out, { recursive: true, force: true }); }
  }

  H.srv.close();
  await browser.close();
  console.log("timings (ms): " + JSON.stringify(timings));
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
