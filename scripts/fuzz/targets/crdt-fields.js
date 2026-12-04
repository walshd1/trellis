/* Fuzz target "crdt-fields": lib/crdt-fields.js through lib/sync-merge.js pickRecord — one record edited on two devices
 * (steps, tags, sections, note and page blocks, plain fields; several edits per side, lib/records.js), sometimes with its
 * clock map (_clk) or a family field mutated (a peer or an older client can send any entries).
 * Inputs {coll, x, y, hostile}; generated.
 * Properties: never throws; the merge is plain data; pickRecord(x, y) = pickRecord(y, x); merging the result with either
 * copy again changes nothing (for well-formed copies); CF.parseKey / cleanEntry / clocksIn never throw on the entries.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const SM = require("../../../app/lib/sync-merge.js");
const R = require("../lib/records.js");
const { assert, plainData } = require("../lib/check.js");
const CF = SM.CF;

/** Canonical JSON (keys sorted): key order is not part of a merge's result (as test/crdt-converge.test.js compares). */
const J = v => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x));
/** Two concurrent versions of one base record, each after 1–4 local edits. */
function pair(rng) {
  const coll = rng.pick(["tasks", "tasks", "projects", "pages"]);
  const base = R.baseRecs()[coll], id = rng.pick(Object.keys(base));
  let x = base[id], y = base[id];
  if (rng.chance(0.3)) { x = R.edit(coll, x, R.change(rng, coll), R.NOW - 900e3, "z0"); y = x; } // a shared stamped base
  for (let i = 1 + rng.int(4); i--;) x = R.edit(coll, x, R.change(rng, coll), R.NOW - 600e3 + rng.int(500e3), "x1");
  for (let i = 1 + rng.int(4); i--;) y = R.edit(coll, y, R.change(rng, coll), R.NOW - 600e3 + rng.int(500e3), "y2");
  return { coll, x, y };
}

module.exports = {
  ci: 600,
  corpus: () => [],
  generate(rng, c, M) {
    const p = pair(rng);
    p.hostile = rng.chance(0.4);
    if (p.hostile) {
      const k = rng.chance(0.5) ? "x" : "y";
      if (rng.chance(0.6) && p[k]._clk) p[k]._clk = M.mutateValue(rng, p[k]._clk, Object.keys(p[k]._clk)); else p[k] = M.mutateValue(rng, p[k], []);
    }
    return p;
  },
  run(p) {
    const { coll } = p;
    const m1 = SM.pickRecord(R.clone(p.x), R.clone(p.y), coll), m2 = SM.pickRecord(R.clone(p.y), R.clone(p.x), coll);
    if (m1 && typeof m1 === "object") plainData(m1, "merged record");
    for (const r of [p.x, p.y]) if (r && r._clk && typeof r._clk === "object" && !Array.isArray(r._clk)) {
      for (const [k, v] of Object.entries(r._clk)) { const pk = CF.parseKey(k); if (pk) CF.cleanEntry(pk, v, h => h); CF.clocksIn(v); }
    }
    if (p.hostile) {
      const ok = r => r && typeof r === "object" && !Array.isArray(r);
      if (ok(p.x) && ok(p.y)) assert(J(m1) === J(m2), "pickRecord is symmetric for hostile copies");
      return;
    }
    assert(J(m1) === J(m2), "pickRecord(x, y) = pickRecord(y, x)");
    assert(J(SM.pickRecord(R.clone(m1), R.clone(m1), coll)) === J(m1), "pickRecord(m, m) = m");
    const mx = SM.pickRecord(R.clone(m1), R.clone(p.x), coll), my = SM.pickRecord(R.clone(p.y), R.clone(m1), coll);
    assert(J(mx) === J(m1) && J(my) === J(m1), "merging the result with a copy it came from changes nothing");
  },
};
