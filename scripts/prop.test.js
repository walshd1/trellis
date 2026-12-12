#!/usr/bin/env node
/* Tests for the property-testing harness scripts/prop/prop.js and the model checker scripts/prop/model-check.js
 * (docs/testing.md "Property-based and model-based tests"): determinism for a seed, every generator's range and shape,
 * shrinking to a known minimal counterexample on known-false properties, the failure message (seed, reproduce line), the
 * PROP_* environment settings, and the model checker's state count, deduplication, shortest trace and bounds.
 * Run: node scripts/prop.test.js */
"use strict";
const assert = require("node:assert/strict");
const P = require("./prop/prop.js");
const MC = require("./prop/model-check.js");
const { G } = P;

let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };
/** Run fn with PROP_* variables set (and the others cleared), then restore them. */
function withEnv(vars, fn) {
  const keys = ["PROP_SEED", "PROP_RUNS", "PROP_SCALE", "PROP_ONLY", "PROP_SHRINKS"]; const old = {};
  keys.forEach(k => { old[k] = process.env[k]; delete process.env[k]; });
  Object.assign(process.env, vars);
  try { return fn(); } finally { keys.forEach(k => { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; }); }
}
const sum = a => a.reduce((s, x) => s + x, 0);

withEnv({}, () => {
  t("PRP-01 a seed fixes every value: same seed, same samples; another seed, others; the PRNG is deterministic", () => {
    const g = G.record({ a: G.int(-1e6, 1e6), s: G.string({ max: 30 }), l: G.array(G.nat(9)), o: G.oneOf(G.bool(), G.constant(null)) });
    assert.deepEqual(P.sample(g, 7, 30), P.sample(g, 7, 30));
    assert.notDeepEqual(P.sample(g, 7, 30), P.sample(g, 8, 30));
    const a = P.rng(42), b = P.rng(42); for (let i = 0; i < 1000; i++) assert.equal(a.u32(), b.u32());
    const f = P.rng(1); for (let i = 0; i < 1000; i++) { const x = f.float(); assert.ok(x >= 0 && x < 1); }
    assert.equal(P.seedFor("a", 1), P.seedFor("a", 1)); assert.notEqual(P.seedFor("a", 1), P.seedFor("a", 2));
    // run() sees the same inputs for the same seed, and a property's inputs do not depend on other properties
    const seen1 = [], seen2 = [];
    P.run("det", g, v => { seen1.push(v); }, { runs: 20, seed: 5 }); P.run("det", g, v => { seen2.push(v); }, { runs: 20, seed: 5 });
    assert.deepEqual(seen1, seen2);
  });

  t("PRP-02 generators stay in range: int (both signs, one-sided), nat, elements, array bounds, unique arrays, strings", () => {
    for (const [lo, hi] of [[-3, 7], [-10, 2], [5, 9], [-9, -4], [0, 0], [-1, 1]]) {
      const vs = P.sample(G.int(lo, hi), lo * 31 + hi, 400);
      assert.ok(vs.every(v => Number.isInteger(v) && v >= lo && v <= hi && !Object.is(v, -0)), `int(${lo}, ${hi})`);
      assert.equal(new Set(vs).size, hi - lo + 1, `int(${lo}, ${hi}) reaches every value`);
    }
    assert.ok(P.sample(G.array(G.nat(3), { min: 2, max: 5 }), 3, 300).every(a => a.length >= 2 && a.length <= 5));
    assert.ok(P.sample(G.uniqueArray(G.nat(4), String, { max: 20 }), 3, 200).every(a => new Set(a).size === a.length));
    const strs = P.sample(G.string({ max: 40 }), 9, 400);
    assert.ok(strs.every(s => typeof s === "string"));
    assert.ok(strs.some(s => /[^\x20-\x7e]/.test(s)), "unicode and control characters appear");
    assert.ok(strs.some(s => /[\ud800-\udbff][\udc00-\udfff]/.test(s)), "astral characters (surrogate pairs) appear");
    assert.ok(P.sample(G.string({ chars: "ascii", max: 40 }), 9, 200).every(s => /^[\x20-\x7e]*$/.test(s)));
    const perms = P.sample(G.shuffle([1, 2, 3, 4]), 4, 200);
    assert.ok(perms.every(p => p.slice().sort().join() === "1,2,3,4")); assert.ok(new Set(perms.map(String)).size > 12);
    const fr = P.sample(G.frequency([[9, G.constant("a")], [1, G.constant("b")]]), 2, 1000);
    const nb = fr.filter(x => x === "b").length; assert.ok(nb > 40 && nb < 200, "weights respected: " + nb);
    assert.ok(P.sample(G.option(G.constant(1)), 2, 200).some(x => x === undefined));
    assert.ok(P.sample(G.int(0, 99).filter(x => x % 2 === 0), 1, 100).every(x => x % 2 === 0));
    assert.ok(P.sample(G.nat(5).chain(k => G.array(G.constant(k), { min: k, max: k })), 1, 50).every(a => a.every(x => x === a.length)));
  });

  t("PRP-03 shrinking reaches the minimal counterexample of known-false properties", () => {
    const min = (gen, prop) => { const r = P.run("shrink", gen, prop, { runs: 300, seed: 3 }); assert.equal(r.ok, false, "the property must fail"); return r.value; };
    assert.equal(min(G.int(-1000, 1000), x => x < 17), 17, "smallest int that fails x < 17");
    assert.equal(min(G.int(-1000, 1000), x => x > -17), -17, "toward zero from below");
    assert.deepEqual(min(G.array(G.nat(1000)), a => sum(a) < 100), [100], "one element of exactly 100");
    assert.deepEqual(min(G.array(G.int(-50, 50)), a => new Set(a).size === a.length), [0, 0], "two equal zeros");
    assert.deepEqual(min(G.array(G.int(-100, 100)), a => a.every((x, i) => !i || a[i - 1] <= x)), [1, 0], "smallest unsorted list");
    assert.deepEqual(min(G.array(G.nat(9), { max: 50 }), a => a.length < 5), [0, 0, 0, 0, 0], "five zeros");
    assert.equal(min(G.string({ max: 30 }), s => !s.includes("‍")), "‍", "just the offending character");
    assert.deepEqual(min(G.record({ x: G.nat(100), y: G.nat(100) }), o => o.x + o.y < 50), { x: 0, y: 50 });
    assert.deepEqual(min(G.tuple(G.nat(100), G.array(G.nat(100))), ([k, a]) => a.length <= k), [0, [0]]);
  });

  t("PRP-04 check() throws a PropertyFailure naming the seed, a reproduce line, the shrunk value and the property's message", () => {
    let err = null;
    try { P.check("all small", G.nat(1000), x => { assert.ok(x < 500, "too big: " + x); }, { runs: 200, seed: 11 }); } catch (e) { err = e; }
    assert.ok(err instanceof P.PropertyFailure);
    assert.match(err.message, /property "all small" failed on run \d+ \(base seed 11;/);
    assert.match(err.message, /reproduce: PROP_SEED=11 PROP_ONLY='all small'/);
    assert.match(err.message, /counterexample: 500\n/);
    assert.match(err.message, /too big: 500/);
    assert.equal(err.result.value, 500);
    assert.equal(P.check("passes", G.nat(10), x => x <= 10, { runs: 50 }).ok, true);
    // a property returning false fails too; returning undefined passes
    assert.equal(P.run("false", G.constant(1), () => false).ok, false);
    assert.equal(P.run("undef", G.constant(1), () => undefined).ok, true);
  });

  t("PRP-05 the replayed counterexample fails again: run(...).choices rebuild the shrunk value", () => {
    const gen = G.array(G.string({ max: 10 }), { max: 10 });
    const r = P.run("replay", gen, a => a.join("").length < 12, { runs: 300, seed: 21 });
    assert.equal(r.ok, false);
    assert.deepEqual(P.replay(gen, r.choices), r.value);
    assert.ok(r.value.join("").length >= 12);
  });
});

t("PRP-06 PROP_SEED, PROP_RUNS, PROP_SCALE, PROP_ONLY and PROP_SHRINKS are honoured", () => {
  const count = (vars, opts) => withEnv(vars, () => { let k = 0; P.run("count", G.nat(3), () => { k++; }, opts); return k; });
  assert.equal(count({}, { runs: 40 }), 40);
  assert.equal(count({ PROP_RUNS: "7" }, { runs: 40 }), 7);
  assert.equal(count({ PROP_SCALE: "0.5" }, { runs: 40 }), 20);
  const inputs = vars => withEnv(vars, () => { const o = []; P.run("inputs", G.nat(1e9), v => { o.push(v); }, { runs: 10, seed: 1 }); return o; });
  assert.deepEqual(inputs({ PROP_SEED: "99" }), inputs({ PROP_SEED: "99" }));
  assert.notDeepEqual(inputs({ PROP_SEED: "99" }), inputs({ PROP_SEED: "100" }));
  assert.notDeepEqual(inputs({ PROP_SEED: "99" }), inputs({}));
  withEnv({ PROP_ONLY: "^SPR-0[12]" }, () => { assert.equal(P.selected("SPR-01 x"), true); assert.equal(P.selected("SPR-03 y"), false); });
  withEnv({}, () => assert.equal(P.selected("anything"), true));
  const r = withEnv({ PROP_SHRINKS: "0" }, () => P.run("noshrink", G.nat(1000), x => x < 10, { runs: 100, seed: 2 }));
  assert.equal(r.ok, false); assert.equal(r.shrinks, 0); assert.equal(r.value, r.original, "no shrinking with a zero budget");
});

/* ---------- model checker ---------- */
/** Two counters a, b in 0..N; actions add one to either. */
const counters = (N, invariant) => ({ init: () => ({ a: 0, b: 0 }), key: s => s.a + "," + s.b, invariant,
  actions: s => [s.a < N && { name: "a++", next: () => ({ a: s.a + 1, b: s.b }) }, s.b < N && { name: "b++", next: () => ({ a: s.a, b: s.b + 1 }) }].filter(Boolean) });

t("MC-01 explore visits every reachable state once (hash dedupe) and counts transitions", () => {
  const r = MC.explore(counters(4));
  assert.equal(r.states, 25); assert.equal(r.transitions, 40); assert.equal(r.depth, 8); assert.equal(r.complete, true); assert.equal(r.violation, null);
});

t("MC-02 a violation comes with a shortest trace (breadth first) and the state", () => {
  const r = MC.explore(counters(5, s => (s.a === 2 && s.b === 3 ? "reached 2,3" : null)));
  assert.ok(r.violation); assert.equal(r.violation.message, "reached 2,3"); assert.equal(r.violation.trace.length, 5);
  assert.equal(r.violation.trace.filter(x => x === "a++").length, 2); assert.deepEqual(r.violation.state, { a: 2, b: 3 });
  const thrown = MC.explore(counters(3, s => { assert.ok(s.a + s.b < 3, "sum below 3"); }));
  assert.match(thrown.violation.message, /sum below 3/); assert.equal(thrown.violation.trace.length, 3);
  const init = MC.explore(counters(3, () => "bad from the start")); assert.deepEqual(init.violation.trace, []);
});

t("MC-03 bounds: maxStates and maxDepth stop the search and say it is incomplete", () => {
  const a = MC.explore(Object.assign(counters(50), { maxStates: 100 }));
  assert.equal(a.states, 100); assert.equal(a.complete, false);
  const b = MC.explore(Object.assign(counters(50), { maxDepth: 3 }));
  assert.equal(b.states, 10); assert.equal(b.depth, 3); assert.equal(b.complete, false);
});

console.log(`ok - ${n} harness tests`);
