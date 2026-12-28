/* Tests for app/test/device-lib.js (a browser context with one page on the served app), against a recording stand-in for
 * the Playwright browser: no real browser is launched.
 *   DVL-01 the context gets the viewport and locale, the page opens <base>/index.html#<hash> and waits for the app to be
 *          ready, in that order; the defaults are 1280 × 900 and #next.
 *   DVL-02 requests to the server pass, every other http(s) request is aborted.
 *   DVL-03 uncaught page errors are collected in p.errs.
 * Run: node app/test/device-lib.test.js */
"use strict";
const assert = require("node:assert");
const { openServedApp } = require("./device-lib.js");

const BASE = "http://127.0.0.1:4321";
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };

/** A stand-in browser: records what is asked of it, in order, and keeps the handlers the page was given. */
function fakeBrowser() {
  const calls = [], handlers = {};
  const page = {
    on: (event, fn) => { calls.push(["on", event]); handlers[event] = fn; },
    route: async (pattern, fn) => { calls.push(["route", pattern]); handlers.route = fn; },
    goto: async url => { calls.push(["goto", url]); },
    waitForFunction: async (fn, arg, opts) => { calls.push(["waitForFunction", String(fn), arg, opts]); },
  };
  const ctx = { newPage: async () => { calls.push(["newPage"]); return page; } };
  return { calls, handlers, page, ctx, newContext: async opts => { calls.push(["newContext", opts]); return ctx; } };
}
/** What the page's route handler does with a request to url: "continue" or "abort". */
const routed = (b, url) => { let did = null; b.handlers.route({ request: () => ({ url: () => url }), continue: () => { did = "continue"; }, abort: () => { did = "abort"; } }); return did; };

(async () => {
  await ok("DVL-01 context, page, address and readiness, in order; defaults 1280 x 900 and #next", async () => {
    const b = fakeBrowser();
    const { ctx, p } = await openServedApp(b, BASE);
    assert.strictEqual(ctx, b.ctx); assert.strictEqual(p, b.page);
    assert.deepStrictEqual(b.calls.map(c => c[0]), ["newContext", "newPage", "on", "route", "goto", "waitForFunction"]);
    assert.deepStrictEqual(b.calls[0][1], { viewport: { width: 1280, height: 900 }, locale: "en-US" });
    assert.strictEqual(b.calls[4][1], BASE + "/index.html#next");
    const wait = b.calls[5];
    assert.match(wait[1], /S\.ready/); assert.strictEqual(wait[2], null); assert.deepStrictEqual(wait[3], { timeout: 20000 });
    const c = fakeBrowser(); await openServedApp(c, BASE, { width: 390, height: 860, hash: "inbox" });
    assert.deepStrictEqual(c.calls[0][1].viewport, { width: 390, height: 860 });
    assert.strictEqual(c.calls[4][1], BASE + "/index.html#inbox");
  });

  await ok("DVL-02 only the server is reachable", async () => {
    const b = fakeBrowser(); await openServedApp(b, BASE);
    const pattern = b.calls[3][1];
    assert.ok(pattern.test("https://example.com/x") && pattern.test(BASE + "/v1/sync") && !pattern.test("file:///app/index.html") && !pattern.test("data:text/plain,x"));
    assert.strictEqual(routed(b, BASE + "/v1/sync"), "continue");
    assert.strictEqual(routed(b, "https://example.com/tracker.js"), "abort");
    assert.strictEqual(routed(b, "http://127.0.0.1:9/index.html"), "abort");
  });

  await ok("DVL-03 page errors are kept in p.errs", async () => {
    const b = fakeBrowser(); const { p } = await openServedApp(b, BASE);
    assert.deepStrictEqual(p.errs, []);
    b.handlers.pageerror(new Error("boom")); b.handlers.pageerror(new Error("again"));
    assert.deepStrictEqual(p.errs, ["boom", "again"]);
  });

  console.log(`device-lib.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
