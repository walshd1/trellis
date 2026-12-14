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
 * Other case options: o.init ([fn, arg] or fn: an init script before the page loads), o.before(p, ctx) (runs
 * before the page's network rule and first load: listeners that must see every request), o.lazy (Lazy groups loaded after
 * S.ready), o.server (true or an env object: a real sync server from test/sync-server-lib.js that also serves the app;
 * the page opens there), o.noPage (fn gets no page: server-only cases).
 * fn gets {p, ok, ev, wait, go, h, ctx}: go(route) opens a route and waits until the app has drawn it (wait-lib.js
 * settle), and wait(ms) is a fixed sleep that sleep-ratchet.test.js counts at each call.
 *
 * Case selection, one rule for every suite: ONLY=ID1,ID2 runs exactly those ids, ONLY=PREFIX* every id that starts with
 * PREFIX; the same value is accepted as the first command-line argument.
 * suite(name, {launch}) takes another browser launcher (tests: test/smoke-lib.test.js runs it against a stand-in browser).
 * Tests: app/test/smoke-lib.test.js. Used by: e-sec.smoke.js, ai-gate.smoke.js, net-sec.smoke.js (the pilot; TST-02 step 5). */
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

  /** One case: a fresh context and page with the defaults above; fn({p, ok, ev, wait, go, h, ctx}). */
  async function T(id, fn, o = {}) {
    if (!pick(id)) return;
    const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
    let ctx = null, h = null;
    try {
      if (o.server) h = await require("./sync-server-lib.js").startSyncServer({ tmpPrefix: "smoke-", env: Object.assign({ TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" }, o.server === true ? {} : o.server) });
      ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 860 }, locale: o.locale || "en-US", colorScheme: o.dark ? "dark" : "light" });
      let p = null;
      if (!o.noPage) {
        p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
        if (o.before) await o.before(p, ctx);
        const allow = url => (h && url.startsWith(h.base)) || (o.allow ? o.allow(url) : false);
        p.blocked = []; // the addresses this page tried that were aborted
        await p.route(/^https?:\/\//, r => { const u = r.request().url(); if (allow(u)) return r.continue(); if (o.route) return o.route(r, p); p.blocked.push(u); return r.abort(); });
        if (o.init) { const [f, a] = Array.isArray(o.init) ? o.init : [o.init]; await p.addInitScript(f, a === undefined ? null : a); }
        if (o.time) await p.clock.install({ time: new Date(o.time) });
        await p.goto((h ? h.base + "/index.html" : APP) + (o.hash || "#inbox"));
        await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
        if (o.lazy && o.lazy.length) await p.evaluate(ids => Promise.all(ids.map(g => Lazy.load(g))), o.lazy);
      }
      const ev = (f, a) => p.evaluate(f, a);
      const wait = (ms = 150) => (p ? p.waitForTimeout(ms) : new Promise(r => setTimeout(r, ms)));
      const go = r => ev(x => go(x), r).then(() => settle(p));
      await fn({ p, ok, ev, wait, go, h, ctx });
      if (p) ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
    } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
    finally { if (ctx) await ctx.close().catch(() => {}); if (h) await h.close(); }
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

module.exports = { suite, selector, APP, APP_DIR };
