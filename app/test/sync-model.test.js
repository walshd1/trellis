/* Bounded model checking of the sync protocol (docs/testing.md "Property-based and model-based tests"; CONTRACT.md "Per-field
   clocks", "Delta sync", "Peer sync"). The explicit-state checker scripts/prop/model-check.js explores every interleaving of
   a small system up to a bound, deduplicating states by hash, and checks invariants on every state:
     - replicas (2 or 3) start with the same task, created on replica 0 and synced; each runs the real stamper
       (js/sync/crdt.js) for its local writes and the real merge for what it receives (app/test/fixtures/sync-replica.js);
     - local writes, within the bound: field edits (title: a new value; tags: a tag toggled) and deletes (trash or purge);
       write k (the k-th of the whole run) happens at T0 + k × STEP on its replica's clock, so two paths with the same writes
       reach the same times and their states can merge;
     - a network of messages in flight that can be delivered in any order, delivered twice (a duplicate), or dropped; a
       dropped message is retransmitted by sending again (a sender may resend its current state at any time, within the
       bound). Snapshot mode: a message is the sender's snapshot (mergeSnapshots on delivery). Delta mode: each write sends
       its lib/sync-delta.js op to every peer (applied with incoming(): put / merge / delete); an op the receiver cannot
       apply ("unresolved": it holds another version) sends back a WANT, answered with the whole record and its tombstone;
       a sender may also retransmit any op it made.
   Invariants, on every reachable state:
     SMC-I1 convergence once quiescent: delivering everything in flight, then anti-entropy (every replica merges every
            other's snapshot until nothing changes), leaves every replica with identical records, within a few rounds
     SMC-I2 no lost writes: when no delete happened, each field of the quiescent state is its write with the highest HLC
     SMC-I3 delete preservation: when some delete was made after seeing every write of the run (causally after all of them),
            the quiescent state has the record deleted (trashed, or purged with its tombstone) on every replica
     SMC-I4 no resurrection: a replica that has seen such a delete holds the record deleted in every state, whatever old
            message arrives later (checked on the state itself, not only once quiescent)
   Causality is tracked by the model alongside the replicas: each replica's set of seen writes, carried by every message.
   Reported per configuration: states explored, transitions, depth, time.
     SMC-01 2 replicas, snapshot exchange, writes 1 s apart (inside the 30 s delete window)
     SMC-02 2 replicas, snapshot exchange, writes 40 s apart (outside the window), one replica's clock 2 minutes slow
     SMC-03 3 replicas, snapshot exchange
     SMC-04 2 replicas, delta ops with the WANT fallback and retransmission
     SMC-05 the checker finds a planted bug (a merge that keeps the receiver's live copy) with a short trace
     SMC-K1 a known open issue, pinned (see the test): with 2 deletes in SMC-02 a second trash can come back live
   Bound: SMC_BOUND=ci (default; about 50,000 states in all, under 20 s) or SMC_BOUND=large (more writes, sends, duplicates
   and drops per configuration; minutes, for the nightly run and local checks); SMC_MAX_STATES caps each configuration
   (default 400,000); SMC_ONLY=<regex> picks configurations; SMC_CFG='{"edits":3,...}' overrides the bound of the selected
   ones (to explore one size). The checker is exhaustive, so there is no seed: a run is deterministic.
   Run: node app/test/sync-model.test.js */
"use strict";
const assert = require("node:assert");
const MC = require("../../scripts/prop/model-check.js");
const R = require("./fixtures/sync-replica.js");
const { SM, stable, clone } = R;

const BOUND = process.env.SMC_BOUND === "large" ? "large" : "ci";
const MAX_STATES = +(process.env.SMC_MAX_STATES || 400000);
const ID = "t0";
const NOW = R.T0 + 864e5; // every merge runs a day after the writes: no clamping, tombstones well inside their TTL

/**
 * A model of n replicas. cfg {n, edits, deletes, sends, net, dups, drops, step, skews, mode: "snap" | "delta", merge?}
 * (merge: the snapshot merge to use, for the planted-bug test). State (plain JSON):
 *   reps: [{node, last, skew, snap, seen: [write ids]}], net: [message], left: {edits, deletes, sends, dups, drops},
 *   writes: [{id, r, f, h, v}] (field writes), dels: [{id, r, kind, seen}], log: [[op, …] per replica] (delta: ops made).
 */
function model(cfg) {
  const recOnly = (/** @type {any} */ snap) => ({ tasks: snap.tasks, tombstones: snap.tombstones });
  /* the snapshot merge, memoised on its two inputs' records (states share most of their merges; the merge is a pure
     function of them at the fixed NOW) */
  const memo = new Map();
  const receive = cfg.merge || ((rep, snap) => {
    const k = JSON.stringify(recOnly(rep.snap)) + "\u0000" + JSON.stringify(recOnly(snap)); let out = memo.get(k);
    if (out === undefined) { const x = clone(rep); R.receive(x, snap, NOW); out = JSON.stringify(recOnly(x.snap)); memo.set(k, out); }
    rep.snap = Object.assign(R.EMPTY(), JSON.parse(out));
  });
  const init = () => {
    const reps = Array.from({ length: cfg.n }, (_, i) => Object.assign(R.replica("r" + i, "n" + i, (cfg.skews || [])[i] || 0), { seen: [] }));
    R.create(reps[0], "tasks", ID, { title: "base", tags: [] }, R.T0 + reps[0].skew);
    reps.slice(1).forEach(r => R.receive(r, reps[0].snap, NOW));
    return { reps, net: [], left: { edits: cfg.edits, deletes: cfg.deletes, sends: cfg.sends, dups: cfg.dups, drops: cfg.drops }, writes: [], dels: [], log: reps.map(() => []) };
  };
  const key = s => stable({ r: s.reps.map(r => [r.last, recOnly(r.snap), r.seen]), n: s.net.map(stable).sort(), l: s.left, w: s.writes, d: s.dels });
  const union = (a, b) => [...new Set(a.concat(b))].sort();
  const timeOf = (s, r) => R.T0 + (s.writes.length + s.dels.length + 1) * cfg.step + r.skew;
  /** A local write on replica i: edit field f, or delete (kind). Returns the next state. */
  function write(s, i, what) {
    const t = clone(s); const r = t.reps[i]; const at = timeOf(s, r); const wid = "w" + (t.writes.length + t.dels.length);
    let op;
    if (what === "trash" || what === "purge") { op = R[what](r, "tasks", ID, at); t.left.deletes--; t.dels.push({ id: wid, r: i, kind: what, seen: union(r.seen, [wid]) }); }
    else {
      const cur = r.snap.tasks[ID][what];
      const v = what === "tags" ? (cur.includes("x") ? cur.filter(x => x !== "x") : cur.concat(["x"])) : "v" + wid;
      op = R.edit(r, "tasks", ID, what, v, at); t.left.edits--;
      if (what === "title") t.writes.push({ id: wid, r: i, f: what, h: r.snap.tasks[ID]._clk[what], v });
      else t.writes.push({ id: wid, r: i, f: what, h: r.snap.tasks[ID]._clk[what], v: null }); // tags: the item rule, checked via title only
    }
    r.seen = union(r.seen, [wid]);
    if (cfg.mode === "delta" && op) { t.log[i].push({ op, seen: r.seen }); t.reps.forEach((_, j) => { if (j !== i && t.net.length < cfg.net) t.net.push({ k: "op", from: i, to: j, op, seen: r.seen }); }); }
    return t;
  }
  /** Deliver message m to its replica (delta: may answer with a WANT / the record). */
  function deliver(t, m) {
    const r = t.reps[m.to];
    if (m.k === "snap") receive(r, m.snap);
    else if (m.k === "op") { const act = R.applyOp(r, m.op, NOW); if (act === "unresolved") { if (t.net.length < cfg.net + 2) t.net.push({ k: "want", from: m.to, to: m.from, seen: [] }); return; } }
    else if (m.k === "want") { const s = t.reps[m.to].snap; t.net.push({ k: "snap", from: m.to, to: m.from, snap: Object.assign(R.EMPTY(), { tasks: s.tasks[ID] ? { [ID]: s.tasks[ID] } : {}, tombstones: s.tombstones }), seen: t.reps[m.to].seen }); return; }
    r.seen = union(r.seen, m.seen);
  }
  const actions = s => {
    const out = [];
    s.reps.forEach((r, i) => {
      const rec = r.snap.tasks[ID];
      if (s.left.edits > 0 && rec && !rec.deletedAt) ["title", "tags"].forEach(f => out.push({ name: `r${i} edits ${f}`, next: () => write(s, i, f) }));
      if (s.left.deletes > 0 && rec && !rec.deletedAt) ["trash", "purge"].forEach(k => out.push({ name: `r${i} ${k}es`, next: () => write(s, i, k) }));
      if (s.left.sends > 0 && s.net.length < cfg.net) s.reps.forEach((_, j) => {
        if (j === i) return;
        if (cfg.mode !== "delta") out.push({ name: `r${i} sends its snapshot to r${j}`, next: () => { const t = clone(s); t.left.sends--; t.net.push({ k: "snap", from: i, to: j, snap: Object.assign(R.EMPTY(), recOnly(r.snap)), seen: r.seen }); return t; } });
        else s.log[i].forEach(({ op, seen }, q) => out.push({ name: `r${i} retransmits op ${q} to r${j}`, next: () => { const t = clone(s); t.left.sends--; t.net.push({ k: "op", from: i, to: j, op, seen }); return t; } }));
      });
    });
    const seenMsg = new Set();
    s.net.forEach((m, q) => {
      const mk = stable(m); if (seenMsg.has(mk)) return; seenMsg.add(mk); // identical messages: one choice
      out.push({ name: `deliver ${m.k} r${m.from}→r${m.to}`, next: () => { const t = clone(s); t.net.splice(q, 1); deliver(t, clone(m)); return t; } });
      if (s.left.dups > 0) out.push({ name: `deliver a duplicate of ${m.k} r${m.from}→r${m.to}`, next: () => { const t = clone(s); t.left.dups--; deliver(t, clone(m)); return t; } });
      if (s.left.drops > 0) out.push({ name: `drop ${m.k} r${m.from}→r${m.to}`, next: () => { const t = clone(s); t.left.drops--; t.net.splice(q, 1); return t; } });
    });
    return out;
  };
  /** The quiescent state: everything in flight delivered (answers included), then anti-entropy until nothing changes. */
  function quiesce(s) {
    const t = clone(s);
    for (let guard = 0; t.net.length && guard < 50; guard++) deliver(t, t.net.shift());
    for (let round = 1; round <= 8; round++) {
      const before = t.reps.map(r => JSON.stringify(recOnly(r.snap)));
      for (const a of t.reps) for (const b of t.reps) if (a !== b) { receive(a, b.snap); a.seen = union(a.seen, b.seen); }
      if (t.reps.every((r, i) => JSON.stringify(recOnly(r.snap)) === before[i])) return { t, rounds: round };
    }
    return { t, rounds: Infinity };
  }
  const deleted = (rep, kind) => { const rec = rep.snap.tasks[ID]; return kind === "purge" ? !rec && rep.snap.tombstones[ID] > 0 : !rec || !!rec.deletedAt; };
  const invariant = s => {
    const allW = s.writes.map(w => w.id);
    const finalDel = s.dels.find(d => allW.every(w => d.seen.includes(w))); // a delete causally after every write
    // SMC-I4 on this very state: a replica that has seen that delete holds the record deleted
    if (finalDel) s.reps.forEach((r, i) => { if (r.seen.includes(finalDel.id) && !deleted(r, finalDel.kind === "purge" && s.dels.every(d => d.kind === "purge") ? "purge" : "trash")) assert.fail(`SMC-I4 r${i} saw the ${finalDel.kind} (made after every write) but holds the record live: ${stable(r.snap.tasks[ID])}`); });
    const { t, rounds } = quiesce(s);
    assert.ok(rounds <= 4, "SMC-I1 anti-entropy settles within 4 rounds (took " + rounds + ")");
    const first = stable(recOnly(t.reps[0].snap).tasks);
    t.reps.forEach((r, i) => assert.strictEqual(stable(recOnly(r.snap).tasks), first, `SMC-I1 r${i} converged with r0`));
    if (!s.dels.length) {
      const rec = t.reps[0].snap.tasks[ID]; assert.ok(rec, "SMC-I2 the record exists");
      const titles = s.writes.filter(w => w.f === "title"); if (titles.length) { const top = titles.reduce((m, w) => (w.h > m.h ? w : m)); assert.strictEqual(rec.title, top.v, `SMC-I2 title = its write with the highest HLC (${top.h})`); }
      const tags = s.writes.filter(w => w.f === "tags"); if (tags.length) { const top = tags.reduce((m, w) => (w.h > m.h ? w : m)); assert.ok(rec._clk.tags === top.h || rec._clk.tags > top.h, "SMC-I2 tags carry their newest write's clock"); }
    }
    if (finalDel) t.reps.forEach((r, i) => { if (!deleted(r, s.dels.every(d => d.kind === "purge") ? "purge" : "trash")) assert.fail(`SMC-I3 r${i}: the ${finalDel.kind} made after every write wins once quiescent: ${stable(r.snap.tasks[ID])}`); });
  };
  return { init, actions, key, invariant, maxStates: MAX_STATES };
}

const CONFIGS = {
  ci: {
    "SMC-01": { n: 2, edits: 2, deletes: 1, sends: 2, net: 2, dups: 1, drops: 0, step: 1000, mode: "snap" },
    "SMC-02": { n: 2, edits: 2, deletes: 1, sends: 2, net: 2, dups: 0, drops: 1, step: 40000, skews: [0, -120000], mode: "snap" },
    "SMC-03": { n: 3, edits: 1, deletes: 1, sends: 2, net: 2, dups: 0, drops: 0, step: 1000, mode: "snap" },
    "SMC-04": { n: 2, edits: 1, deletes: 1, sends: 1, net: 3, dups: 0, drops: 1, step: 1000, mode: "delta" },
  },
  large: {
    "SMC-01": { n: 2, edits: 3, deletes: 1, sends: 3, net: 2, dups: 0, drops: 0, step: 1000, mode: "snap" },
    "SMC-02": { n: 2, edits: 2, deletes: 1, sends: 3, net: 2, dups: 1, drops: 1, step: 40000, skews: [0, -120000], mode: "snap" },
    "SMC-03": { n: 3, edits: 2, deletes: 1, sends: 2, net: 2, dups: 0, drops: 0, step: 1000, mode: "snap" },
    "SMC-04": { n: 2, edits: 2, deletes: 1, sends: 1, net: 3, dups: 1, drops: 1, step: 1000, mode: "delta" },
  },
};
const TITLES = {
  "SMC-01": "2 replicas, snapshot exchange, writes 1 s apart (inside the delete window)",
  "SMC-02": "2 replicas, snapshot exchange, writes 40 s apart (outside the window), r1's clock 2 minutes slow",
  "SMC-03": "3 replicas, snapshot exchange",
  "SMC-04": "2 replicas, delta ops with the WANT fallback and retransmission",
};

let n = 0; const t0all = Date.now();
const only = process.env.SMC_ONLY ? new RegExp(process.env.SMC_ONLY) : null;
if (process.env.SMC_CFG) CONFIGS[BOUND] = { [process.env.SMC_ONLY || "SMC-01"]: Object.assign({}, CONFIGS[BOUND][process.env.SMC_ONLY || "SMC-01"], JSON.parse(process.env.SMC_CFG)) }; // one configuration, changed (exploring bounds)
for (const [id, cfg] of Object.entries(CONFIGS[BOUND])) {
  if (only && !only.test(id)) continue;
  const r = MC.explore(model(cfg));
  if (r.violation) assert.fail(`${id} ${TITLES[id]}: ${r.violation.message}\n  trace (${r.violation.trace.length} steps): ${r.violation.trace.join(" → ")}`);
  assert.ok(r.complete, `${id}: the bound must be explored completely (raise SMC_MAX_STATES): ${r.states} states`);
  assert.ok(r.states > 100, "a real search");
  n++; console.log(`  ok - ${id} ${TITLES[id]} [bound ${BOUND}: ${JSON.stringify(cfg)}]: ${r.states} states, ${r.transitions} transitions, depth ${r.depth} (${r.ms} ms)`);
}

if (!only || only.test("SMC-05")) {
  // a broken merge: the receiver keeps its own live copy (first writer wins), deletes still apply
  const broken = (rep, snap) => { const mine = rep.snap.tasks[ID]; R.receive(rep, snap, NOW); if (mine && !mine.deletedAt && rep.snap.tasks[ID] && !rep.snap.tasks[ID].deletedAt) rep.snap.tasks[ID] = mine; };
  const r = MC.explore(model(Object.assign({}, CONFIGS.ci["SMC-01"], { deletes: 0, merge: broken })));
  assert.ok(r.violation, "the planted bug is found");
  assert.match(r.violation.message, /SMC-I1|SMC-I2/);
  assert.ok(r.violation.trace.length <= 4, "with a short trace: " + r.violation.trace.join(" → "));
  n++; console.log(`  ok - SMC-05 the checker finds a planted bug (the receiver keeps its own copy): "${r.violation.message.split("\n")[0]}" after ${r.violation.trace.join(" → ")} (${r.states} states)`);
}
if (!only || only.test("SMC-K1")) {
  /* KNOWN OPEN ISSUE (not fixed: deletes are whole-record by CONTRACT.md "Deletes", and fixing this needs a decision on
     that rule). Found by SMC-02 with 2 deletes. r1 (clock 2 min slow) edits tags and trashes; r0's concurrent title edit,
     40 s newer, beats the trash by time and replaces r1's copy whole, so r1's own tags edit leaves r1's state while r1's
     earlier snapshot still carries it to r0. r1 trashes again, after seeing every write, but r0's per-field merge of the
     title edit and the tags edit is a version r1 never held: inside the window and different from what r1 trashed, it
     passes for a concurrent edit and the record comes back live. This test pins today's behaviour: when the rule changes
     so that the second trash wins, flip the assertion and add the trace to the model's large bound. */
  const S = -120000, T = R.T0;
  const r0 = R.replica("r0", "n0", 0), r1 = R.replica("r1", "n1", S);
  R.create(r0, "tasks", ID, { title: "base", tags: [] }, T); R.receive(r1, r0.snap, NOW);
  R.edit(r0, "tasks", ID, "title", "vw0", T + 40000); const A = clone(r0.snap);
  R.edit(r1, "tasks", ID, "tags", ["x"], T + 80000 + S); const B = clone(r1.snap);
  R.trash(r1, "tasks", ID, T + 120000 + S); R.receive(r1, A, NOW);
  assert.ok(!r1.snap.tasks[ID].deletedAt && r1.snap.tasks[ID].tags.length === 0, "r0's newer title edit beats r1's first trash whole (r1's tags edit leaves r1)");
  R.trash(r1, "tasks", ID, T + 160000 + S); R.receive(r0, B, NOW); // the second trash, after every write; r0 gets r1's old snapshot
  for (let i = 0; i < 3; i++) { R.receive(r0, clone(r1.snap), NOW); R.receive(r1, clone(r0.snap), NOW); }
  assert.strictEqual(stable(r0.snap.tasks[ID]), stable(r1.snap.tasks[ID]), "the two converge");
  assert.ok(!r0.snap.tasks[ID].deletedAt, "KNOWN: the record comes back live (flip this when the delete rule is decided)");
  n++; console.log("  ok - SMC-K1 known open issue pinned: a second trash after every write is undone by a per-field merge of writes the trasher's state had lost (SMC-02 with 2 deletes)");
}
void SM;
console.log(`ok - ${n} model checks (${Date.now() - t0all} ms)`);
