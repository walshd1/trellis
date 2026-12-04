/* Fuzz target "sync-merge": lib/sync-merge.js mergeSnapshots / planApply on snapshots of concurrent edits (lib/records.js)
 * from three devices, sometimes mutated into hostile shapes (a sync file or a server can send anything).
 * Inputs {snaps: [a, b, c], hostile}; generated (no corpus: the generator is the corpus).
 * Properties: never throws; the merged records are plain data; for well-formed snapshots the merge is commutative
 * (merge(a, b) = merge(b, a)), idempotent (merge(m, m) = m) and absorbs its inputs (merge(m, a) = m); two devices that
 * merged three copies in different orders converge when they sync with each other (a few rounds at most). For hostile ones:
 * still no exception, still commutative.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const SM = require("../../../app/lib/sync-merge.js");
const R = require("../lib/records.js");
const { assert, plainData } = require("../lib/check.js");

const COLLS = ["tasks", "projects", "pages"];
const merge = (a, b) => SM.mergeSnapshots(R.clone(a), R.clone(b), { now: R.NOW }).snapshot;
/** The records of a snapshot as canonical JSON (keys sorted), for comparing merges. */
function recs(s) {
  const sort = v => (Array.isArray(v) ? v.map(sort) : v && typeof v === "object" ? Object.keys(v).sort().reduce((o, k) => { o[k] = sort(v[k]); return o; }, {}) : v);
  return JSON.stringify(sort(COLLS.reduce((o, c) => { o[c] = s[c] || {}; return o; }, { tombstones: s.tombstones || {} })));
}

module.exports = {
  ci: 300,
  corpus: () => [],
  generate(rng, c, M) {
    const w = R.world(rng, 3);
    const hostile = rng.chance(0.4);
    if (hostile) { const i = rng.int(3); w.snaps[i] = M.mutateValue(rng, w.snaps[i], []); if (rng.chance(0.3)) w.snaps[(i + 1) % 3] = M.mutateValue(rng, w.snaps[(i + 1) % 3], []); }
    return { snaps: w.snaps, hostile };
  },
  run(x) {
    const [a, b, c] = x.snaps;
    const ab = merge(a, b), ba = merge(b, a);
    plainData(ab, "merged snapshot");
    if (x.hostile) {
      // a hostile snapshot still merges, and the merge stays plain data; symmetric only for snapshot-shaped inputs
      merge(a, c); merge(c, b);
      if (SM.validSnapshot(a) && SM.validSnapshot(b)) assert(recs(ab) === recs(ba), "merge(a, b) = merge(b, a) for hostile records");
      return;
    }
    assert(recs(ab) === recs(ba), "merge(a, b) = merge(b, a)");
    assert(recs(merge(ab, ab)) === recs(ab), "merge(m, m) = m");
    assert(recs(merge(ab, a)) === recs(ab) && recs(merge(b, ab)) === recs(ab), "merge(merge(a, b), a) = merge(a, b)");
    // two devices that synced the three copies in different orders converge once they sync with each other (not always in
    // one step: a delete absorbs a concurrent edit in one order and not in the other, and the whole-record rule then decides)
    let l = merge(ab, c), r = merge(a, merge(b, c)), rounds = 0;
    while (recs(l) !== recs(r) && rounds++ < 4) { const l2 = merge(l, r), r2 = merge(r, l); l = l2; r = r2; }
    assert(recs(l) === recs(r), "two orders of three syncs converge");
    assert(recs(merge(l, l)) === recs(l), "the converged copy is stable");
    const plan = SM.planApply(R.clone(a), R.clone(ab), R.clone(a));
    assert(plan && typeof plan === "object", "planApply gives a plan");
  },
};
