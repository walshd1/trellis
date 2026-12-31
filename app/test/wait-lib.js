/* Condition waits shared by the smoke suites, in place of fixed sleeps. A fixed sleep (`await wait(300)` before a check)
 * is a guess at how long the app takes; on a busy machine, or in a slower engine, the guess is short and the check fails
 * now and then. These wait for the condition itself, with a generous ceiling, so they return as soon as it holds and
 * only take the ceiling when it never does (the check after them then fails with its own message).
 * Also re-exported by test/browser-lib.js. Tests: test/wait-lib.test.js (WTL-xx). docs/testing.md "Waiting".
 * Used by: wave7-ui, restore-pages, mindwtr-gaps, w13-cal, presets, choices, r10-views, r10-presets, io-more,
 * appflowy-editor, g-collab, g-notes, h-speech, redteam-client, wave10-ai, l-crypto, edgeless-live, collab, wave9-data
 * and other smoke suites.
 *
 * until(page, fn, arg, ms | {timeout, polling, settle}): resolves true once fn(arg) is truthy in the page (read with
 *   page.evaluate every `polling` ms, default 30), false after the timeout (default 10 s); never throws. fn throwing (an
 *   element not drawn yet) or the page navigating counts as "not yet", and raises no page error; a page that closes
 *   gives false. On success it then settles (below) unless
 *   settle: false, so a redraw the change queued has happened before the test clicks or reads the DOM: a state change
 *   is often visible a frame before the view that shows it.
 * value(page, fn, arg, opts): like until, but resolves fn(arg)'s value: the first truthy one, or the last one read when
 *   the timeout passes (so the check that follows can print it).
 * poll(fn, {timeout, interval}): the same on the Node side, for a condition the page cannot see (requests a route
 *   logged, a file written, a server's state): calls fn() (sync or async) every interval ms (default 50) until it is
 *   truthy → its value, or the last value after the timeout (default 10 s).
 * timeLimit(ms): a work-cost check's wall-clock limit, stretched on a slow machine (see the function).
 * settle(page, {timeout}): resolves once the app has drawn what the last action asked for: no lazy file loading
 *   (lzP, js/core/ui-base.js) and no redraw queued (scheduleRender's rq; when one is, it lets two animation frames pass
 *   and looks again). Costs next to nothing when the app is already idle, so a harness can call it after every fixed
 *   sleep. A page without the app's globals, or whose page.clock is paused, answers at once (a clock installed and
 *   left running still draws, so settle waits there too). → true, or false at the timeout (default 5 s).
 * lazyIdle(page): resolves once every lazy file the page has asked for (lzSrc / lzJS memo `lzP`, js/core/ui-base.js) has
 *   loaded and the callbacks after it have run, including the ones that ask for more files. Settings pages draw some
 *   sections from lazy files and redraw when each arrives (window.refreshSettings), so an element picked before that can
 *   be replaced under the test.
 * sleepCount(src): how many fixed sleeps a suite's source holds (waitForTimeout(n), wait(n) / wait(), a page wrapper's
 *   X.wait(n) / X.wait(), sleep(n) and inline `new Promise(r => setTimeout(r, n))` calls; helper definitions and
 *   fake-clock ticks do not count): what scripts/run-tests.js --sleeps reports and app/test/sleep-ratchet.test.js
 *   ratchets.
 */
"use strict";

const opts = o => (typeof o === "number" ? { timeout: o } : Object.assign({}, o));

const CLOSED = /(page|context|browser)( has been)? closed|Target closed/i;
/** Wait for fn(arg) to be truthy in the page, up to the timeout (default 10 s), then settle → true, or false; never
 * throws. Polled with page.evaluate rather than page.waitForFunction: an exception in a waitForFunction predicate (an
 * element the next redraw adds is still missing) is reported as an uncaught page error, which suites that count page
 * errors fail on, and a string predicate would need 'unsafe-eval', which the app's CSP refuses. */
async function until(page, fn, arg, o = 10000) {
  const { timeout = 10000, polling, settle: calm = true } = opts(o);
  const interval = typeof polling === "number" ? polling : 30;
  const end = Date.now() + timeout;
  for (;;) {
    const left = Math.max(1, end - Date.now()); let t;
    const cap = new Promise(r => { t = setTimeout(() => r(false), left); });
    let v = false;
    try { v = await Promise.race([page.evaluate(fn, arg), cap]); } catch (e) { // fn threw (not yet), or the page navigated
      if (CLOSED.test(String((e && e.message) || e)) || (page.isClosed && page.isClosed())) { clearTimeout(t); return false; }
    } finally { clearTimeout(t); }
    if (v) break;
    if (Date.now() >= end) return false;
    await new Promise(r => setTimeout(r, interval));
  }
  if (calm) await settle(page); // what the change asked for is drawn before the next click or read
  return true;
}

/** fn(arg)'s first truthy value in the page, or the last value read when the timeout (default 10 s) passes. */
async function value(page, fn, arg, o = 10000) {
  const { timeout = 10000, interval = 50 } = opts(o);
  const end = Date.now() + timeout; let v;
  for (;;) {
    try { v = await page.evaluate(fn, arg); } catch (e) { if (page.isClosed && page.isClosed()) throw e; v = undefined; } // mid-navigation: read again
    if (v || Date.now() >= end) return v;
    await new Promise(r => setTimeout(r, interval));
  }
}

/** Node-side condition: fn() every interval ms until truthy → its value, or the last value after the timeout. */
async function poll(fn, o = 10000) {
  const { timeout = 10000, interval = 50 } = opts(o);
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() >= end) return v;
    await new Promise(r => setTimeout(r, interval));
  }
}

/** Runs in the page: no lazy file loading and no redraw queued, within ms. A page whose timers are faked (Playwright's
 * page.clock) answers at once unless flowing (settle saw its clock move on its own): a paused clock's frames and
 * timeouts only advance when the test runs it. */
async function appSettled({ ms, flowing }) {
  const native = f => typeof f === "function" && /\[native code\]/.test(Function.prototype.toString.call(f));
  if (!flowing && (!native(window.setTimeout) || !native(window.requestAnimationFrame))) return true;
  const end = Date.now() + ms, frame = () => new Promise(r => requestAnimationFrame(() => r(undefined)));
  /* global lzP, rq */
  const lz = () => (typeof lzP === "object" && lzP ? Object.values(lzP) : []);
  const queued = () => { try { return typeof rq !== "undefined" && (!!rq || renderHeldWant); } catch (e) { return false; } };
  while (Date.now() < end) {
    const n = lz().length;
    await Promise.race([Promise.allSettled(lz()), new Promise(r => setTimeout(r, Math.max(0, end - Date.now())))]);
    if (!queued() && lz().length === n) return true;
    await frame(); await frame(); // a redraw was queued (or a file arrived): let it draw, then look again
  }
  return false;
}
/** The app has drawn what the last action asked for (see the header) → true, or false at the timeout (default 5 s). Never
 * throws: a page that navigates or closes meanwhile gives false. */
const settle = (page, o = 5000) => {
  const { timeout = 5000 } = opts(o);
  let t; const cap = new Promise(r => { t = setTimeout(() => r(false), timeout + 1000); });
  const go = async () => {
    const fake = () => page.evaluate(() => { const n = f => /\[native code\]/.test(Function.prototype.toString.call(f)); return n(window.setTimeout) && n(window.requestAnimationFrame) ? null : Date.now(); });
    const t0 = await fake(); let flowing = false;
    if (t0 !== null) { await new Promise(r => setTimeout(r, 25)); const t1 = await fake(); if (!(t1 > t0)) return true; flowing = true; } // page.clock: paused → nothing to wait for
    return page.evaluate(appSettled, { ms: timeout, flowing });
  };
  return Promise.race([go().catch(() => false), cap]).finally(() => clearTimeout(t));
};

/** Wait until the page has no lazy file loading (see the header). */
const lazyIdle = page => page.evaluate(async () => {
  for (let i = 0; i < 100; i++) {
    const n = Object.keys(lzP).length;
    await Promise.allSettled(Object.values(lzP)); await new Promise(r => setTimeout(r, 50));
    if (Object.keys(lzP).length === n) return true;
  }
  return false;
});

/* The fixed sleeps sleepCount counts. Comments and helper definitions (`const wait = (ms = 150) => p.waitForTimeout(ms)`)
 * are not sleeps; a call with a number, a constant or no argument is. */
const SLEEPS = [
  /\bwaitForTimeout\(\s*(?!ms\s*\))[^)]*\)/g,
  /(?<![\w.$])(?:D\.)?wait\(\s*(?:\d[\d_]*|[A-Z][A-Z0-9_]*)?\s*\)/g,
  /\b(?!D\.)[A-Za-z_$][\w$]*\.wait\(\s*(?:\d[\d_]*|[A-Z][A-Z0-9_]*)?\s*\)/g, // a page wrapper's sleep: A.wait(200), h2.wait()
  /(?<![\w.$])sleep\(\s*(?:\d[\d_]*|[A-Za-z][\w.]*)\s*\)/g,
  /new Promise\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*setTimeout\(\s*\1\s*,\s*\d+\s*\)\s*\)/g,
];
/** How many fixed sleeps a suite's source holds (see the header). */
function sleepCount(src) {
  const code = String(src).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
  return SLEEPS.reduce((t, re) => t + (code.match(re) || []).length, 0);
}

/** A wall-clock limit for a check of how much work something does (clean code audit TST-14): ms, stretched on a slow
 *  machine: × TRELLIS_TEST_TIME_SCALE when it is a number of at least 1, else × 3 when CI is set, else × 1. Only for
 *  work-cost checks (ReDoS, linear parsing, merge cost), whose fault is far slower than any of these factors; never for
 *  a bound that tells a deadline from a longer one (those keep their plain number). */
function timeLimit(ms) {
  const s = Number(process.env.TRELLIS_TEST_TIME_SCALE);
  return ms * (s >= 1 ? s : process.env.CI ? 3 : 1);
}

/** The tests asked for on the command line ("W7U-06" or "W7U-06|W7U-07"; part of an id is enough), or null for all. */
const onlyIds = (arg = process.argv[2]) => { const want = String(arg || "").split("|").filter(Boolean); return want.length ? { test: id => want.some(w => id.includes(w)) } : null; };
module.exports = { onlyIds, until, value, poll, settle, lazyIdle, sleepCount, timeLimit };
