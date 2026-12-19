/* The shared per-case runner of the smoke suites (clean code audit TST-02): one browser per suite, a fresh browser context
 * and page per case, and the safe defaults that the suites used to copy by hand. Not a test file itself.
 *
 *   const { T, run } = suite("e-sec smoke");
 *   run(async () => {
 *     await T("ESEC-P1", async ({ p, ok, ev, wait, go, h, ctx }) => { … }, { init: [fn, arg] });
 *   });
 *
 * Defaults, each with a named opt-out or option:
 *  - every request to an http(s) host is aborted and its address kept in p.blocked; o.allow(url) lets a request through,
 *    o.route(r, p) answers it instead (o.server allows the sync server's own address);
 *  - a page error fails the case ("no page errors" is checked after fn, as the suites did by hand);
 *  - the app opens at file://…/index.html#inbox (o.hash) and the case waits for S.ready;
 *  - no clock is installed (o.time installs Playwright's clock at that time);
 *  - viewport 1280 × 860, locale en-US, light colour scheme (o.width, o.height, o.locale, o.dark).
 * Other case options: o.init ([fn, arg] or fn: an init script before the page loads), o.before(p, ctx) (runs before
 * the page's network rule and first load: listeners that must see every request), o.lazy (Lazy groups loaded after
 * S.ready), o.server (true, an env object, or a function of {port, base, dataDir} that gives one: a real sync server
 * from test/sync-server-lib.js that also serves the app; the page opens there), o.http (the app folder served over HTTP
 * on 127.0.0.1 by test/browser-lib.js serveApp, and the page opens there: for code that fetches files next to the
 * page), o.ignore (a RegExp: page errors the case causes on purpose, which do not count), o.downloads (the context
 * accepts downloads), o.noPage (fn gets no page: server-only cases).
 * fn gets {p, ok, ev, wait, go, open, h, ctx}. open(oo) opens one more page in its own context (a second device: oo is
 * laid over the case's options, its page errors are counted and its context closes with the case). go(route) opens a
 * route and waits until the app has drawn it (wait-lib.js settle). wait(ms) is a fixed sleep that
 * sleep-ratchet.test.js counts at each call.
 *
 * Case selection, one rule for every suite: ONLY=ID1,ID2 runs exactly those ids, ONLY=PREFIX* every id that starts with
 * PREFIX; the same value is accepted as the first command-line argument.
 * suite(name, {launch}) takes another browser launcher (tests: test/smoke-lib.test.js runs it against a stand-in browser).
 * serialChecks() is the soft check of the serial scripts (no cases): a failed check is logged and the script goes on.
 * Tests: app/test/smoke-lib.test.js. Used by: lazy-features-security.smoke.js, ai-gate.smoke.js, net-sec.smoke.js (the pilot; TST-02 step 5). */
"use strict";
const path = require("path");
const { settle } = require("./wait-lib.js");

const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");

/** The selection rule: ids from ONLY= or the first argument; "X*" is a prefix. → id => whether to run it. */
function selector(spec) {
  const parts = String(spec || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!parts.length) return () => true;
  return id => parts.some(x => (x.endsWith("*") ? id.startsWith(x.slice(0, -1)) : id === x));
}

/** A suite: {T(id, fn, o), run(body), count()}. so: {launch: () => browser (default: test/browser-lib.js browserType.launch)}. */
function suite(name, so = {}) {
  let n = 0, browser = null; const fails = [];
  const pick = selector(so.only != null ? so.only : process.env.ONLY || (process.argv[2] && !process.argv[2].startsWith("-") ? process.argv[2] : ""));
  const launch = so.launch || (() => require("./browser-lib.js").browserType.launch());

  /** One case: a fresh context and page with the defaults above; fn({p, ok, ev, wait, go, open, h, ctx}). */
  async function T(id, fn, o = {}) {
    if (!pick(id)) return;
    const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
    let h = null, web = null, websrv = null; const ctxs = [], pages = [];
    /** A context and page with the case's options (oo laid over o), the app open and ready → p (p.ctx its context). */
    async function page(oo) {
      const ctx = await browser.newContext(Object.assign({ viewport: { width: oo.width || 1280, height: oo.height || 860 }, locale: oo.locale || "en-US", colorScheme: oo.dark ? "dark" : "light" }, oo.downloads ? { acceptDownloads: true } : {}));
      ctxs.push(ctx);
      const p = await ctx.newPage(); p.ctx = ctx; p.errs = []; p.on("pageerror", e => { if (!(oo.ignore && oo.ignore.test(e.message))) p.errs.push(e.message); }); pages.push(p);
      if (oo.before) await oo.before(p, ctx);
      const allow = url => (h && url.startsWith(h.base)) || (web && url.startsWith(web + "/")) || (oo.allow ? oo.allow(url) : false);
      p.blocked = []; // the addresses this page tried that were aborted
      await p.route(/^https?:\/\//, r => { const u = r.request().url(); if (allow(u)) return r.continue(); if (oo.route) return oo.route(r, p); p.blocked.push(u); return r.abort(); });
      if (oo.init) { const [f, a] = Array.isArray(oo.init) ? oo.init : [oo.init]; await p.addInitScript(f, a === undefined ? null : a); }
      if (oo.time) await p.clock.install({ time: new Date(oo.time) });
      await p.goto((h ? h.base + "/index.html" : web ? web + "/index.html" : APP) + (oo.hash || "#inbox"));
      await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
      if (oo.lazy && oo.lazy.length) await p.evaluate(ids => Promise.all(ids.map(g => Lazy.load(g))), oo.lazy);
      return p;
    }
    try {
      if (o.server) {
        const base = { TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" };
        const env = typeof o.server === "function" ? at => Object.assign({}, base, o.server(at)) : Object.assign(base, o.server === true ? {} : o.server);
        h = await require("./sync-server-lib.js").startSyncServer({ tmpPrefix: "smoke-", env });
      }
      if (o.http) { websrv = await require("./browser-lib.js").serveApp(APP_DIR); web = "http://127.0.0.1:" + websrv.address().port; }
      let p = null, ctx = null;
      if (o.noPage) { ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: o.locale || "en-US" }); ctxs.push(ctx); }
      else { p = await page(o); ctx = p.ctx; }
      const ev = (f, a) => p.evaluate(f, a);
      const wait = (ms = 150) => (p ? p.waitForTimeout(ms) : new Promise(r => setTimeout(r, ms)));
      const go = r => ev(x => go(x), r).then(() => settle(p));
      const open = (oo = {}) => page(Object.assign({}, o, oo));
      await fn({ p, ok, ev, wait, go, open, h, ctx });
      if (pages.length) { const errs = [].concat(...pages.map(q => q.errs)); ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join("; ") : "")); }
    } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
    finally { for (const c of ctxs) await c.close().catch(() => {}); if (h) await h.close(); if (websrv) websrv.close(); }
  }

  /** Launch the browser, run body (the cases in order), close it, print the result and set the exit code. */
  async function run(body) {
    try {
      browser = await launch();
      try { await body(); } finally { await browser.close(); }
    } catch (e) { fails.push("suite: " + (e && e.stack || e)); console.log("  FAIL - suite: " + (e && e.message || e)); }
    if (fails.length) { console.log(`\n${name}: ${fails.length} failed\n  ` + fails.join("\n  ")); process.exitCode = 1; return false; }
    console.log(`\n${name}: ${n} checks passed`); return true;
  }
  return { T, run, count: () => n, fails };
}

/** The checks of a serial smoke script, one that runs its steps in order with no cases (clean code audit TST-09).
 *  check(cond, msg) logs "  ok - msg" or "FAIL msg" and goes on: a failed check no longer ends the script, so one run
 *  shows every failing check, not only the first. When the process exits, the failures are listed again and the exit
 *  code is 1 if there was one; an error that stops the script still exits 1 as before. → {check, fails, count()}. */
function serialChecks() {
  const fails = []; let n = 0;
  process.on("exit", () => {
    if (!fails.length) return;
    console.log(`\n${fails.length} of ${n} checks failed:\n` + fails.map(m => "  - " + m).join("\n"));
    process.exitCode = 1;
  });
  const check = (cond, msg) => { n++; if (cond) console.log("  ok - " + msg); else { fails.push(msg); console.log("FAIL " + msg); } return !!cond; };
  return { check, fails, count: () => n };
}

module.exports = { suite, selector, serialChecks, APP, APP_DIR };
