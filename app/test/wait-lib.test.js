// Unit tests of test/wait-lib.js (the condition waits of the smoke suites), against a stand-in page: no browser needed.
// Run: node app/test/wait-lib.test.js
"use strict";
const assert = require("node:assert/strict");
const W = require("./wait-lib.js");
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** A stand-in for a Playwright page whose evaluate / waitForFunction run fn against a shared state object. */
function fakePage(state) {
  return {
    calls: 0,
    async evaluate(fn, arg) { this.calls++; if (fn.name !== "appSettled" && /native code/.test(String(fn))) { this.settles = (this.settles || 0) + 1; throw new Error("no window here"); } return fn.length > 1 ? fn(state, arg) : fn.call(null, arg === undefined ? state : arg, state); },
    async waitForFunction(fn, arg, o) {
      const end = Date.now() + o.timeout;
      for (;;) { if (fn(arg, state)) return true; if (Date.now() >= end) throw new Error("Timeout " + o.timeout + "ms exceeded."); await sleep(10); }
    },
    isClosed: () => false,
  };
}

(async () => {
  await t("WTL-01 until: true as soon as the condition holds, false (no throw) at the timeout", async () => {
    const st = { v: 0 }; const p = fakePage(st); setTimeout(() => { st.v = 1; }, 60);
    const t0 = Date.now();
    assert.equal(await W.until(p, s => s.v === 1, undefined, 3000), true);
    assert.ok(Date.now() - t0 < 1500, "returned once it held, not at the timeout");
    assert.equal(await W.until(p, () => false, null, { timeout: 80 }), false);
  });

  await t("WTL-02 value: the first truthy value, else the last one read at the timeout", async () => {
    const st = { k: 0 }; const p = fakePage(st);
    const iv = setInterval(() => { st.k++; }, 20);
    try {
      const v = await W.value(p, s => (s.k >= 3 ? { k: s.k } : null), undefined, { timeout: 3000, interval: 10 });
      assert.ok(v && v.k >= 3);
      assert.equal(await W.value(p, () => 0, undefined, { timeout: 60, interval: 10 }), 0);
    } finally { clearInterval(iv); }
  });

  await t("WTL-03 poll: Node-side conditions (sync or async), the last value at the timeout", async () => {
    let hits = 0; setTimeout(() => { hits = 2; }, 50);
    assert.equal(await W.poll(() => hits, 3000), 2);
    assert.equal(await W.poll(async () => (await sleep(1), "done"), 1000), "done");
    const t0 = Date.now(); assert.equal(await W.poll(() => null, { timeout: 80, interval: 10 }), null); assert.ok(Date.now() - t0 >= 70);
  });

  await t("WTL-04 settle: never throws, gives up at the timeout when the page cannot answer, and waits under a moving page.clock", async () => {
    const dead = { evaluate: () => Promise.reject(new Error("Target page, context or browser has been closed")) };
    assert.equal(await W.settle(dead), false);
    const hung = { evaluate: () => new Promise(() => {}) }; // a page that never answers: the Node-side cap ends the wait
    const t0 = Date.now(); assert.equal(await W.settle(hung, { timeout: 50 }), false); assert.ok(Date.now() - t0 < 3000);
    // page.clock: paused (time stands still) → true at once; flowing, or real timers → the app is asked, told which
    const scripted = times => { const page = { asked: [], evaluate: async (fn, arg) => { if (fn.name === "appSettled") { page.asked.push(arg); return true; } return times.shift(); } }; return page; };
    const paused = scripted([1000, 1000]); assert.equal(await W.settle(paused), true); assert.equal(paused.asked.length, 0);
    const flowing = scripted([1000, 1030]); assert.equal(await W.settle(flowing), true); assert.equal(flowing.asked[0].flowing, true);
    const real = scripted([null]); assert.equal(await W.settle(real), true); assert.equal(real.asked[0].flowing, false);
  });

  await t("WTL-05 sleepCount counts fixed sleeps, not helper definitions, comments or fake-clock ticks", async () => {
    const src = [
      "const wait = (ms = 150) => p.waitForTimeout(ms); // a helper, not a sleep",
      "await wait(); await wait(300); await D.wait(50); await p.waitForTimeout(1200);",
      "await sleep(100); await new Promise(r => setTimeout(r, 250)); await new Promise((res) => setTimeout(res, 5));",
      "/* await wait(999) in a comment */ await tick(500); await page.clock.runFor(1000); await until(p, () => ok);",
      "const u = \"https://x.test/a\"; // await wait(1)",
      "await go(\"today\").then(() => wait(250)); await sleep(TRY_GAP_MS);",
    ].join("\n");
    assert.equal(W.sleepCount(src), 9); // 4 + 3 + 0 + 0 + 2
    assert.equal(W.sleepCount("await until(p, () => S.ready); await settle(p);"), 0);
    // a page wrapper's sleep counts once (D.wait once, not twice); a wait with a variable argument (a promise, a lock) does not
    assert.equal(W.sleepCount("await A.wait(200); await h2.wait(); await t.wait(300); await D.wait(5); await q.wait(ready);"), 4);
  });

  await t("WTL-06 until: a predicate that throws is \"not yet\"; success settles unless settle: false; a closed page is false", async () => {
    const st = { el: null }; const p = fakePage(st); setTimeout(() => { st.el = { text: "drawn" }; }, 60);
    assert.equal(await W.until(p, (s, k) => s.el.text === k, "drawn", 3000), true, "the throw reads as not yet");
    assert.equal(p.settles, 1, "then settled once");
    assert.equal(await W.until(p, s => s.el.text === "drawn", undefined, { timeout: 3000, settle: false }), true);
    assert.equal(p.settles, 1, "settle: false skips it");
    p.evaluate = async () => { throw new Error("page.evaluate: Target page, context or browser has been closed"); };
    const t0 = Date.now();
    assert.equal(await W.until(p, () => true, undefined, 3000), false, "a closed page gives false");
    assert.ok(Date.now() - t0 < 1000, "at once");
  });

  await t("WTL-07 timeLimit: × TRELLIS_TEST_TIME_SCALE (at least 1), else × 3 under CI, else the number itself (TST-14)", async () => {
    const keep = { s: process.env.TRELLIS_TEST_TIME_SCALE, ci: process.env.CI };
    const set = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
    try {
      set("TRELLIS_TEST_TIME_SCALE", undefined); set("CI", undefined); assert.equal(W.timeLimit(500), 500);
      set("CI", "true"); assert.equal(W.timeLimit(500), 1500);
      set("TRELLIS_TEST_TIME_SCALE", "5"); assert.equal(W.timeLimit(500), 2500, "the variable wins over CI");
      set("TRELLIS_TEST_TIME_SCALE", "0.1"); assert.equal(W.timeLimit(500), 1500, "a scale below 1 never tightens a limit");
      set("TRELLIS_TEST_TIME_SCALE", "x"); set("CI", undefined); assert.equal(W.timeLimit(500), 500);
    } finally { set("TRELLIS_TEST_TIME_SCALE", keep.s); set("CI", keep.ci); }
  });

  console.log(`wait-lib.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
