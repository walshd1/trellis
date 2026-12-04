/* Seeded pseudo-random numbers for the fuzzer (docs/testing-fuzz.md). Every input is made from its own generator, seeded by
 * (run seed, target name, iteration), so `node scripts/fuzz/run.js --target=x --seed=n --only=i` rebuilds exactly one input.
 * Exports: rngFor(seed, target, iter) → Rng; Rng has next() [0,1), int(n) [0,n), pick(list), chance(p), seedOf(...parts).
 * Node only (scripts/fuzz). Tests: app/test/fuzz.test.js. */
"use strict";

/** FNV-1a 32-bit hash of a string (the seed of one input's generator). */
function seedOf(...parts) {
  const s = parts.join("\u0001");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** A mulberry32 generator with helpers: next, int, pick, chance, range. */
function Rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = n => Math.floor(next() * n);
  return { next, int, pick: list => list[int(list.length)], chance: p => next() < p, range: (lo, hi) => lo + int(hi - lo + 1) };
}

const rngFor = (seed, target, iter) => Rng(seedOf(seed, target, iter));

module.exports = { Rng, rngFor, seedOf };
