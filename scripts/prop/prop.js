/* A small zero-dependency property-testing harness (docs/testing.md "Property-based and model-based tests").
 *
 * A property is a function of one generated value that throws (or returns false) when a guarantee is broken. check() runs
 * it on `runs` generated values; on the first failure it shrinks the value to a minimal counterexample and throws an
 * Error that prints the seed, the run and the shrunk value, so the failure replays exactly.
 *
 * Generation draws from a choice sequence (the Hypothesis design): every generator turns a list of small integers
 * ("choices", each drawn from a seeded PRNG) into a value, and the harness records the choices it drew. Shrinking edits that
 * recorded list (deletes spans, zeroes spans, lowers single choices, sorts) and replays the generator on the edited list,
 * keeping an edit whenever the property still fails. Every generator is written so that fewer and smaller choices give a
 * simpler value (0 is the simplest: the lower bound of an int, the first alternative of oneOf, "stop" for an array), so
 * composed generators (records of arrays of strings, map, chain) shrink with no shrinking code of their own. A replay
 * that runs out of recorded choices reads 0.
 *
 * Seeds. Each property's base seed is PROP_SEED (env; default 1, so CI runs are reproducible) mixed with the property's
 * name, and run i draws from seedFor(base, name, i): adding or reordering properties never changes another's inputs.
 *   PROP_SEED=<n>      the base seed (the failure message prints the one to use)
 *   PROP_RUNS=<n>      runs per property, overriding every property's own count (e.g. 2000 for a long local run)
 *   PROP_SCALE=<x>     multiplies every property's own run count instead (e.g. 0.2 for a quick pass)
 *   PROP_ONLY=<regex>  only properties whose name matches
 *   PROP_SHRINKS=<n>   the most property evaluations spent shrinking one failure (default 4000)
 *
 * API (CommonJS, Node only):
 *   G.int(lo, hi) G.nat(max) G.bool(p?) G.constant(v) G.elements(list) G.oneOf(...gens) G.frequency([[w, gen], ...])
 *   G.array(gen, {min, max}) G.uniqueArray(gen, key, {min, max}) G.string({min, max, chars}) G.char(kind?)
 *   G.record({k: gen}) G.tuple(...gens) G.option(gen) G.shuffle(list) G.subset(list) G.lazy(() => gen)
 *   gen.map(f) gen.chain(v => gen) gen.filter(pred) G.from(src => value)  (src.draw(n) → an integer in [0, n))
 *   check(name, gen, prop, {runs, seed}) → {runs, seed}; throws PropertyFailure on a failure
 *   run(name, gen, prop, opts) → {ok, runs, seed, run, value, error, shrinks} (check without the throw)
 *   sample(gen, seed, n) → n values (debugging); replay(gen, choices) → the value of a choice list
 *   rng(seed) → {u32(), float()}; seedFor(...parts) → u32; config() → the env settings above
 * Tests: scripts/prop.test.js. Users: app/test/sync-props.test.js, app/test/sync-model.test.js. */
"use strict";

/* ---------- seeded PRNG ---------- */
/** FNV-1a 32-bit over the parts joined by \u0001 (a property's or run's seed). @param {...any} parts */
function seedFor(...parts) {
  const s = parts.join("\u0001"); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
/** sfc32 seeded through splitmix32: fast, 128-bit state, good enough for test inputs. @param {number} seed */
function rng(seed) {
  let z = seed >>> 0;
  const sm = () => { z = (z + 0x9e3779b9) >>> 0; let t = z; t = Math.imul(t ^ (t >>> 16), 0x21f0aaad); t = Math.imul(t ^ (t >>> 15), 0x735a2d97); return (t ^ (t >>> 15)) >>> 0; };
  let a = sm(), b = sm(), c = sm(), d = sm();
  const u32 = () => { const t = (((a + b) >>> 0) + d) >>> 0; d = (d + 1) >>> 0; a = b ^ (b >>> 9); b = (c + (c << 3)) >>> 0; c = ((c << 21) | (c >>> 11)) >>> 0; c = (c + t) >>> 0; return t; };
  return { u32, float: () => u32() / 4294967296 };
}

/* ---------- choice sources ---------- */
class Overrun extends Error {}
const MAX_CHOICES = 20000;
/** A source that draws fresh choices from a PRNG and records them. */
function freshSource(seed) {
  const r = rng(seed); const rec = [];
  return { rec, draw(n) { if (!(n >= 1)) return 0; if (rec.length >= MAX_CHOICES) throw new Overrun("too many choices"); const v = n === 1 ? 0 : n <= 4294967296 ? Math.floor(r.float() * n) : Math.floor(r.float() * 4294967296); rec.push(v); return v; } };
}
/** A source that replays a recorded choice list (missing choices read 0; a too-large one is reduced mod n). */
function replaySource(choices) {
  let i = 0; const rec = [];
  return { rec, draw(n) { if (!(n >= 1)) return 0; if (rec.length >= MAX_CHOICES) throw new Overrun("too many choices"); let v = i < choices.length ? choices[i] : 0; i++; if (v >= n) v = v % n; rec.push(v); return v; } };
}

/* ---------- generators ---------- */
class Gen {
  /** @param {(src: any) => any} fn */
  constructor(fn) { this.gen = fn; }
  /** @param {(v: any) => any} f */
  map(f) { return new Gen(src => f(this.gen(src))); }
  /** @param {(v: any) => Gen} f */
  chain(f) { return new Gen(src => f(this.gen(src)).gen(src)); }
  /** Values satisfying pred (up to 50 tries, then the generation is discarded). @param {(v: any) => boolean} pred */
  filter(pred) { return new Gen(src => { for (let i = 0; i < 50; i++) { const v = this.gen(src); if (pred(v)) return v; } throw new Discard(); }); }
}
class Discard extends Error {}
const from = (/** @type {(src: any) => any} */ fn) => new Gen(fn);
/** An integer in [lo, hi]; shrinks toward the bound closest to 0 (toward 0 when the range holds it). */
function int(lo, hi) {
  if (!(hi >= lo)) throw new Error("G.int: empty range");
  if (lo <= 0 && hi >= 0) {
    // magnitude first, then the sign (0 = positive), so lowering the magnitude choice shrinks monotonically toward 0
    return from(src => {
      const m = src.draw(Math.max(hi, -lo) + 1); if (m === 0) return 0;
      const canPos = m <= hi, canNeg = -m >= lo;
      const neg = canPos && canNeg ? src.draw(2) === 1 : canNeg;
      return neg ? -m : m;
    });
  }
  return hi < 0 ? from(src => hi - src.draw(hi - lo + 1)) : from(src => lo + src.draw(hi - lo + 1));
}
const nat = (/** @type {number} */ max) => int(0, max);
const bool = (p = 0.5) => from(src => (src.draw(1000) >= 1000 * (1 - p) ? true : false)); // false is the simpler value
const constant = (/** @type {any} */ v) => from(() => v);
const elements = (/** @type {any[]} */ list) => { if (!list.length) throw new Error("G.elements: empty list"); return from(src => list[src.draw(list.length)]); };
const oneOf = (/** @type {Gen[]} */ ...gens) => from(src => gens[src.draw(gens.length)].gen(src));
/** Weighted choice; the first entry is the simplest (shrinking moves toward it). @param {[number, Gen][]} pairs */
function frequency(pairs) {
  const total = pairs.reduce((s, [w]) => s + w, 0);
  return from(src => { let k = src.draw(total); for (const [w, g] of pairs) { if (k < w) return g.gen(src); k -= w; } return pairs[pairs.length - 1][1].gen(src); });
}
/** An array of min..max values. Each element past min is preceded by a "go on" choice (0 = stop), so deleting choices
 * shortens the array. avg: the expected length of the optional part. */
function array(g, o = {}) {
  const min = o.min || 0, max = o.max === undefined ? 30 : o.max; const avg = o.avg || Math.min(8, Math.max(1, (max - min) / 2));
  const pGo = Math.round(1000 * avg / (avg + 1));
  return from(src => {
    const out = [];
    while (out.length < max) { if (out.length >= min && src.draw(1000) < 1000 - pGo) break; /* 0 = stop */ out.push(g.gen(src)); }
    return out;
  });
}
/** An array whose elements have distinct key(v) (later duplicates dropped). */
const uniqueArray = (g, key = (/** @type {any} */ v) => JSON.stringify(v), o = {}) => array(g, o).map(a => { const s = new Set(); return a.filter(v => { const k = key(v); if (s.has(k)) return false; s.add(k); return true; }); });
/* Characters: plain ASCII first (the simplest), then the edge cases that break text code: whitespace and control
   characters, NUL, BMP letters, combining marks, right-to-left text, zero-width joiners and non-characters, lone and paired
   surrogates (astral code points: emoji, CJK extension B), and the line-separator family. */
const CHARSETS = {
  ascii: "abcdefghijklmnopqrstuvwxyz0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ.,-_#*^~:;!?'\"/\\()[]{}<>@$%&+=|`",
  edge: ["\u0000", "\t", "\n", "\r", "\r\n", " ", "é", "é", "ال", "א", "​", "‍", " ", " ", "﻿", "�", "￿", "中", "😀", "👩‍💻", "𠀀", "\ud800", "\udc00", "__proto__", "^ab12", " ^b1x"],
};
/** One character (or short sequence): mostly ASCII, some BMP, some hostile. kind: "ascii" | "unicode" (default). */
function char(kind = "unicode") {
  const ascii = elements(CHARSETS.ascii.split(""));
  if (kind === "ascii") return ascii;
  return frequency([[70, ascii], [15, elements(CHARSETS.edge)], [10, int(0xa0, 0xd7ff).map(c => String.fromCharCode(c))], [5, int(0x10000, 0x10ffff).map(c => String.fromCodePoint(c))]]);
}
/** A string of min..max characters from char(chars) (a Gen of strings to concatenate). Note: an "edge" entry may be
 * several UTF-16 units, so the length is in entries, not units. */
function string(o = {}) {
  const c = o.chars instanceof Gen ? o.chars : char(o.chars || "unicode");
  return array(c, { min: o.min || 0, max: o.max === undefined ? 20 : o.max, avg: o.avg }).map(a => a.join(""));
}
/** An object with each key's value from its generator (in key order). @param {Record<string, Gen>} shape */
const record = shape => from(src => { const o = /** @type {Record<string, any>} */ ({}); for (const k of Object.keys(shape)) o[k] = shape[k].gen(src); return o; });
const tuple = (/** @type {Gen[]} */ ...gens) => from(src => gens.map(g => g.gen(src)));
/** undefined (the simpler value) or a value of g, with probability p. */
const option = (/** @type {Gen} */ g, p = 0.7) => from(src => (src.draw(1000) >= 1000 * (1 - p) ? g.gen(src) : undefined));
/** A permutation of list (Fisher-Yates; all-zero choices = the list unchanged, so shrinking moves toward the identity). */
const shuffle = (/** @type {any[]} */ list) => from(src => { const a = list.slice(); for (let i = 0; i < a.length - 1; i++) { const j = i + src.draw(a.length - i); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; });
const subset = (/** @type {any[]} */ list) => from(src => list.filter(() => src.draw(2) === 1));
const lazy = (/** @type {() => Gen} */ f) => from(src => f().gen(src));
const G = { Gen, from, int, nat, bool, constant, elements, oneOf, frequency, array, uniqueArray, char, string, record, tuple, option, shuffle, subset, lazy, CHARSETS };

/* ---------- running and shrinking ---------- */
class PropertyFailure extends Error {}
function config(env = process.env) {
  const n = (/** @type {any} */ v) => (v !== undefined && v !== "" && isFinite(+v) ? +v : undefined);
  return { seed: n(env.PROP_SEED), runs: n(env.PROP_RUNS), scale: n(env.PROP_SCALE), only: env.PROP_ONLY ? new RegExp(env.PROP_ONLY) : null, shrinks: n(env.PROP_SHRINKS) };
}
/** One evaluation: {fail: false} or {fail: true, error, value, rec}; a discarded generation counts as passing. */
function evaluate(gen, prop, src) {
  let value;
  try { value = gen.gen(src); } catch (e) { if (e instanceof Discard || e instanceof Overrun) return { fail: false, discard: true }; throw e; }
  try { const r = prop(value); if (r === false) return { fail: true, error: new Error("the property returned false"), value, rec: src.rec }; } catch (e) { return { fail: true, error: e, value, rec: src.rec }; }
  return { fail: false, value };
}
/** Shortlex order on choice lists: shorter first, then smaller choice by choice. */
function simpler(a, b) {
  if (a.length !== b.length) return a.length < b.length;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}
/** Shrink a failing choice list; returns the best {value, error, rec} and the number of evaluations spent. */
function shrink(gen, prop, best, budget) {
  let evals = 0;
  const tryC = (/** @type {number[]} */ c) => {
    if (evals >= budget || !simpler(c, best.rec)) return false;
    evals++;
    let r; try { r = evaluate(gen, prop, replaySource(c)); } catch (e) { return false; }
    if (r.fail && simpler(r.rec, best.rec)) { best = { value: r.value, error: r.error, rec: r.rec.slice() }; return true; }
    return false;
  };
  let progress = true;
  while (progress && evals < budget) {
    progress = false;
    // 1. delete spans (large to small), from the end so earlier structure survives
    for (const k of [16, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1]) for (let i = best.rec.length - k; i >= 0; i--) { const c = best.rec.slice(0, i).concat(best.rec.slice(i + k)); if (tryC(c)) { progress = true; i = Math.min(i + 1, best.rec.length - k + 1); } }
    // 2. zero spans
    for (const k of [8, 4, 2, 1]) for (let i = 0; i + k <= best.rec.length; i++) { if (best.rec.slice(i, i + k).every(v => v === 0)) continue; const c = best.rec.slice(); for (let j = i; j < i + k; j++) c[j] = 0; if (tryC(c)) progress = true; }
    // 3. lower each choice (binary search toward 0)
    for (let i = 0; i < best.rec.length; i++) {
      let lo = 0, hi = best.rec[i];
      while (lo < hi && evals < budget) { const mid = Math.floor((lo + hi) / 2); const c = best.rec.slice(); c[i] = mid; if (tryC(c)) { hi = best.rec[i]; progress = true; } else lo = mid + 1; }
      // a small choice (an element of a short list, an alternative): every smaller value, as failures need not be monotonic
      for (let v = 0; v < Math.min(best.rec[i], 64) && evals < budget; v++) { const c = best.rec.slice(); c[i] = v; if (tryC(c)) { progress = true; break; } }
    }
    // 4. lower equal choices together (two equal values that must stay equal, e.g. a duplicate)
    const pos = new Map(); best.rec.slice(0, 200).forEach((v, i) => { if (v) { const l = pos.get(v); if (l) l.push(i); else pos.set(v, [i]); } });
    for (const idx of pos.values()) {
      if (idx.length < 2 || evals >= budget) continue;
      let lo = 0, hi = best.rec[idx[0]];
      while (lo < hi && evals < budget) { const mid = Math.floor((lo + hi) / 2); const c = best.rec.slice(); idx.forEach(i => { c[i] = mid; }); if (tryC(c)) { hi = mid; progress = true; } else lo = mid + 1; }
    }
    // 5. move value from an earlier choice to a nearby later one (x + y >= k: {x: k, y: 0} becomes {x: 0, y: k})
    for (let i = 0; i < best.rec.length && evals < budget; i++) for (let j = i + 1; j < Math.min(best.rec.length, i + 5) && best.rec[i]; j++) {
      const c = best.rec.slice(); c[j] += c[i]; c[i] = 0; if (tryC(c)) { progress = true; continue; }
      const h = Math.floor(best.rec[i] / 2); if (!h) continue; const d = best.rec.slice(); d[j] += h; d[i] -= h; if (tryC(d)) progress = true;
    }
    // 6. a choice one less with the next one deleted or moved (e.g. an array element that must exist but can be smaller)
    for (let i = 0; i + 1 < best.rec.length; i++) { if (!best.rec[i]) continue; const c = best.rec.slice(); c[i]--; c.splice(i + 1, 1); if (tryC(c)) progress = true; }
  }
  return { best, evals };
}
/** A readable form of a counterexample (JSON with undefined, Maps, Sets and long strings shown). */
function show(v) {
  try {
    const s = JSON.stringify(v, (k, x) => (x === undefined ? "<undefined>" : x instanceof Map ? { Map: [...x] } : x instanceof Set ? { Set: [...x] } : typeof x === "string" && x.length > 200 ? x.slice(0, 200) + `…<${x.length} chars>` : x), 2);
    return s && s.length > 6000 ? s.slice(0, 6000) + "\n…" : s;
  } catch (e) { return String(v); }
}
/** Run a property. opts {runs = 100, seed, shrinks}. Environment settings (config()) win over opts. */
function run(name, gen, prop, opts = {}) {
  const cfg = config();
  const baseSeed = cfg.seed !== undefined ? cfg.seed : opts.seed !== undefined ? opts.seed : 1;
  const runs = cfg.runs !== undefined ? cfg.runs : Math.max(1, Math.round((opts.runs || 100) * (cfg.scale || 1)));
  const budget = cfg.shrinks !== undefined ? cfg.shrinks : opts.shrinks || 4000;
  let discards = 0;
  for (let i = 0; i < runs; i++) {
    const r = evaluate(gen, prop, freshSource(seedFor(baseSeed, name, i)));
    if (r.discard) { discards++; if (discards > runs * 5) throw new Error(`property "${name}": too many discarded inputs (a filter that rarely passes)`); i--; continue; }
    if (r.fail) {
      const first = { value: r.value, error: r.error, rec: r.rec.slice() };
      const { best, evals } = shrink(gen, prop, first, budget);
      return { ok: false, name, runs: i + 1, seed: baseSeed, run: i, value: best.value, error: best.error, original: first.value, shrinks: evals, choices: best.rec };
    }
  }
  return { ok: true, name, runs, seed: baseSeed };
}
/** Run a property and throw a PropertyFailure (seed, run, shrunk counterexample, the property's own message) on failure. */
function check(name, gen, prop, opts = {}) {
  const r = run(name, gen, prop, opts);
  if (r.ok) return r;
  const msg = `property "${name}" failed on run ${r.run + 1} (base seed ${r.seed}; ${r.shrinks} shrink steps)\n` +
    `  reproduce: PROP_SEED=${r.seed} PROP_ONLY='${name.replace(/[.*+?^${}()|[\]\\']/g, "\\$&").slice(0, 60)}' node ${process.argv[1] || "<test file>"}\n` +
    `  counterexample: ${show(r.value)}\n  error: ${(r.error && r.error.message) || r.error}`;
  const e = new PropertyFailure(msg); /** @type {any} */ (e).result = r; throw e;
}
/** Whether property `name` is selected by PROP_ONLY. */
const selected = (/** @type {string} */ name) => { const c = config(); return !c.only || c.only.test(name); };
const sample = (/** @type {Gen} */ gen, seed = 1, n = 10) => Array.from({ length: n }, (_, i) => gen.gen(freshSource(seedFor(seed, "sample", i))));
const replay = (/** @type {Gen} */ gen, /** @type {number[]} */ choices) => gen.gen(replaySource(choices));

module.exports = { G, Gen, check, run, selected, sample, replay, rng, seedFor, config, show, PropertyFailure, Discard };
