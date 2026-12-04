/* Fuzz target "sync-delta": lib/sync-delta.js — diff / patch, opFor / reconstruct / incoming, and the server's shape
 * checks (checkOp, checkEntry, checkPatch) on ops made from real stamped edits (lib/records.js) and on mutated ops and
 * op-log entries (a peer or a server can send anything).
 * Inputs {coll, base, next, mutateOp, mutateEntry, seed}; generated.
 * Properties: diff is exact (patch(base, diff(base, next)) has next's JSON byte for byte); the op of a write passes checkOp
 * and reconstruct / incoming rebuild next from base; for a mutated op or entry the checks never throw, and an op they
 * accept never makes patch / reconstruct / incoming throw anything but a DeltaError.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const D = require("../../../app/lib/sync-delta.js");
const R = require("../lib/records.js");
const { assert } = require("../lib/check.js");
const { rngFor } = require("../lib/rng.js");
const M = require("../lib/mutate.js");

/** A record and a later version of it (1–4 local edits). */
function pair(rng) {
  const coll = rng.pick(["tasks", "tasks", "projects", "pages"]);
  const recs = R.baseRecs()[coll];
  let base = recs[rng.pick(Object.keys(recs))];
  if (rng.chance(0.5)) base = R.edit(coll, base, R.change(rng, coll), R.NOW - 900e3, "b0");
  let next = base;
  for (let i = 1 + rng.int(4); i--;) next = R.edit(coll, next, R.change(rng, coll), R.NOW - 600e3 + rng.int(500e3), "n1");
  return { coll, base, next };
}

module.exports = {
  ci: 800,
  corpus: () => [],
  generate(rng, c, Mu, iter) {
    const p = pair(rng);
    return Object.assign(p, { mutateOp: rng.chance(0.5), mutateEntry: rng.chance(0.2), seed: iter });
  },
  run(x) {
    const { coll, base, next } = x;
    const J = JSON.stringify;
    const p = D.diff(coll, R.clone(base), R.clone(next));
    if (p) { assert(D.checkPatch(p) === null, "a diff passes checkPatch: " + D.checkPatch(p)); assert(J(D.patch(coll, R.clone(base), p)) === J(next), "patch(base, diff(base, next)) = next"); }
    const op = D.opFor(coll, base.id, J(base), R.clone(next));
    if (!op) { assert(J(base) === J(next), "opFor gives null only when nothing changed"); return; }
    assert(D.checkOp(op) === null, "the op of a write passes checkOp: " + D.checkOp(op));
    const r = D.reconstruct(coll, R.clone(base), [op]);
    assert(r.ok && J(r.rec) === J(next), "reconstruct rebuilds the version: " + J(r).slice(0, 200));
    const inc = D.incoming(coll, op, J(base), R.clone(base));
    assert(inc.act === "put" && J(inc.rec) === J(next), "incoming puts the version on its base: " + inc.act);
    // hostile ops and entries
    const rng = rngFor(x.seed, "sync-delta-mut", 0);
    if (x.mutateOp) {
      const bad = M.mutateValue(rng, R.clone(op), [J(base)]);
      if (D.checkOp(bad) === null) {
        const rr = D.reconstruct(coll, R.clone(base), [bad]);
        assert(rr && typeof rr.ok === "boolean", "reconstruct answers {ok}");
        D.incoming(coll, bad, J(base), R.clone(base));
        if (bad.kind === "patch") { try { D.patch(coll, R.clone(base), bad.p); } catch (e) { if (!(e instanceof D.DeltaError)) throw e; } }
      }
    }
    if (p) {
      // a mutated patch straight into patch(): the hash check of reconstruct would refuse most before patch runs
      const bp = M.mutateValue(rng, R.clone(p), [J(base)]);
      if (D.checkPatch(bp) === null) { try { const out = D.patch(coll, R.clone(base), bp); assert(out && typeof out === "object", "patch gives a record"); } catch (e) { if (!(e instanceof D.DeltaError)) throw e; } }
    }
    if (x.mutateEntry) {
      const e = M.mutateValue(rng, { id: "0mwm2hm4x0000n1", at: R.NOW, node: "n1", seq: 3, ops: [R.clone(op)] }, []);
      const err = D.checkEntry(e);
      assert(err === null || typeof err === "string", "checkEntry answers null or a reason");
      if (err === null) for (const o of e.ops) D.reconstruct(o.coll, undefined, [o]);
    }
  },
};
