/* Property-based tests of the sync core (docs/testing.md "Property-based and model-based tests"; CONTRACT.md "Per-field
   clocks", "Nested arrays and block text", "Delta sync", "Tombstone watermark", "Open editors"). Each property states one
   guarantee and is checked on generated inputs with the zero-dependency harness scripts/prop/prop.js: a failure is shrunk to
   a minimal counterexample and printed with the seed that replays it (PROP_SEED=… PROP_ONLY=… node app/test/sync-props.test.js;
   PROP_RUNS / PROP_SCALE change the number of runs).
   Replicas (app/test/fixtures/sync-replica.js) write through the real stamper (js/sync/crdt.js) and merge with the real
   lib/sync-merge.js / lib/sync-delta.js. Generated histories are shaped like Trellis data: tasks, projects and pages with
   plain fields, tag sets, checklist steps and Markdown notes; ids from a small pool, so replicas create the same record
   concurrently; hostile strings (unicode, surrogate pairs, NUL, RTL, zero-width, 20,000-character values, "__proto__");
   writes in the same millisecond on different replicas and on the same one, and wall clocks skewed by up to ±2.4 minutes
   (pairwise under SKEW_MS; further is the clamping case of SPR-16).
     SPR-01 HLC: ticks are strictly monotonic per node, past every HLC received, whatever the wall clock does; recv
            refuses (and ignores) a time more than MAX_SKEW ahead; the counter overflows into the next millisecond
     SPR-02 HLC: string order is consistent with happened-before across nodes exchanging messages; no two events share an HLC
     SPR-03 HLC clamp: lib/hlc.js clamp, lib/sync-merge.js clampClock / validClock and lib/gc-mark.js hlcMs agree; a clamped
            clock is at most MAX_SKEW ahead, keeps its node and is a fixed point
     SPR-04 snapshot merge is commutative on records and tombstones (settings break ties toward the first argument by design)
     SPR-05 snapshot merge is idempotent and absorbs its inputs: merge(m, m) = m, merge(m, a) = merge(m, b) = m
     SPR-06 associativity up to the operation-time bump: without deletes, (a ⊔ b) ⊔ c and a ⊔ (b ⊔ c) hold the same
            records, fields, items and clocks (a real per-field merge stamps updatedAt 1 ms past its inputs, so only updatedAt
            and "@" may differ, and items or blocks inserted concurrently at the same place may come out in another order:
            each merge puts the other copy's inserts after their nearest predecessor); with deletes (pairwise delete-window decisions) the groupings may differ, and one exchange
            between them settles both on the same state
     SPR-07 convergence: replicas that exchange snapshots in any order (delayed, duplicated, stale ones delivered late) end
            identical after an anti-entropy round; two replicas folding the same set of snapshots in different orders agree
            after one exchange
     SPR-08 no lost writes: on records nobody deleted, every field ends with its write of the highest HLC, and every item and
            block ends present iff no removal saw its newest version, with that version's content
     SPR-09 a concurrent edit to a different field of the same record is never dropped (any times, ties, skew, merge order)
     SPR-10 deletes: a trash or purge made after seeing every edit wins in every delivery order, and no old snapshot
            resurrects it (merged into the final state, the record stays deleted)
     SPR-11 delta sync: applying a replica's delta ops since a checkpoint gives the same records as merging its full
            snapshot, up to the operation-time bump (a delta "put" takes the sender's deleted copy as it is; the snapshot
            merge of an older version with it moves its updatedAt past the delete window, sync-merge.js overruled), and
            one exchange settles the two; applying the ops again changes no content, and a second time nothing at all.
            A deleted record compares as deleted, not by its deletedAt: after a restore and a second trash the snapshot
            merge can keep the first trash (its updatedAt bumped 30 s by overruled), the delta the second
     SPR-12 delta patches are exact: patch(base, diff(base, next)) has next's JSON byte for byte; opFor + reconstruct
            rebuilds a whole chain of versions
     SPR-13 live-text: sites editing one block concurrently (unicode, any delivery order, duplicates) converge, and keep
            every site's intent: exactly the characters inserted and not deleted are present, each insert's characters
            in their typed order
     SPR-14 tombstone watermark: W[n] is never above what any counted device stated for n; a node some counted device has
            not stated, a removed member's node and a legacy participant give no W; stale members are not counted; so
            gcClk never drops a removal some counted device may not have applied
     SPR-15 the merge never collects a tombstone the other side does not hold (R16-06), with any watermark
     SPR-16 clamping: whatever times a snapshot holds, no record time, tombstone or clock in a merge result is more than
            SKEW_MS past the merge's now
     SPR-R1 regression (found by SPR-05): a trash in the same millisecond as the version it trashes is not undone by that
            version (js/sync/crdt.js moves its updatedAt 1 ms past "@")
     SPR-R2 regression (found by SPR-10): a trash made on a device whose clock is behind the version it trashes stays trashed
     SPR-R3 regression (found by SPR-15): lib/sync-merge.js pageUnits is linear in runs of newlines, spaces and tabs
     SPR-R4 regression (found by SPR-11): a restore made on a device whose clock is behind the trash it undoes stays
            restored, by snapshot and by delta (js/sync/crdt.js moves its updatedAt 1 ms past the trash)
     SPR-R5 regression (found by sync-model SMC-01 at the large bound): a trash made after every write is not undone by a
            copy of the version it trashed that another device's merge relabelled (same fields and field clocks, "@" 1 ms
            on); lib/sync-merge.js compares the copies without "@" (contentOf)
   Run: node app/test/sync-props.test.js */
"use strict";
const { timeLimit } = require("./wait-lib.js"); // TST-14
const assert = require("node:assert");
const path = require("node:path");
const P = require("../../scripts/prop/prop.js");
const R = require("./fixtures/sync-replica.js");
const H = require("../lib/hlc.js");
const ST = require("../lib/live-text.js");
const GM = require("../lib/gc-mark.js");
const { G } = P;
const { SM, SD, stable, clone } = R;
const CF = SM.CF;

/* ---------- generators: Trellis-shaped histories ---------- */
const NODES = ["n0", "n1", "n2", "a", "zz9", "q0q0q0q0q0q0q0q0"]; // short, long and equal-prefix node ids
const TAGS = ["work", "home", "@phone", "😀", "é", ""];
/** Hostile strings: mostly short unicode, sometimes empty, huge (20,000 characters), or JSON-ish / prototype names. */
const hostile = G.frequency([[80, G.string({ max: 12 })], [6, G.constant("")], [3, G.nat(3).map(k => ["x", "é", "😀", "\n\n"][k].repeat(20000))], [4, G.elements(["__proto__", "constructor", "{\"a\":1}", " ^b12x", "## head", "- item", "\n\n\n"])]]);
/** Time steps between operations: 0 (the same millisecond) is common on purpose; around the 30 s delete window too. */
const dt = G.frequency([[30, G.constant(0)], [20, G.constant(1)], [20, G.int(2, 5000)], [10, G.elements([29999, 30000, 30001, 31000])], [10, G.int(5001, 120000)]]);
/* Wall-clock skew per replica: pairwise under SKEW_MS (5 min), the documented precondition of convergence (a time further
   ahead of a receiver is clamped to its now until its own clock catches up; SPR-16 covers that case). */
const skew = G.frequency([[50, G.constant(0)], [30, G.int(-145000, 145000)], [20, G.elements([-1, 1, 59999])]]);
const COLL_IDS = { tasks: ["t0", "t1", "t2"], projects: ["p0"], pages: ["g0"] };
const COLLS = Object.keys(COLL_IDS);
/** One operation of a history. r: the replica; k: which record; f: which field; v / s: the value choices. */
const opGen = (nRep, kinds) => G.frequency([
  [kinds.create, G.record({ t: G.constant("create"), r: G.nat(nRep - 1), c: G.nat(2), k: G.nat(2), s: hostile })],
  [kinds.edit, G.record({ t: G.constant("edit"), r: G.nat(nRep - 1), c: G.nat(2), k: G.nat(2), f: G.nat(6), v: G.nat(1e6), s: hostile })],
  [kinds.sync, G.record({ t: G.constant("sync"), r: G.nat(nRep - 1), from: G.nat(nRep - 1), old: G.frequency([[3, G.constant(-1)], [1, G.nat(1e6)]]) })],
  [kinds.trash, G.record({ t: G.elements(["trash", "restore", "purge"]), r: G.nat(nRep - 1), c: G.nat(2), k: G.nat(2) })],
  [kinds.tick, G.record({ t: G.constant("tick"), d: dt })],
]);
const KINDS_ALL = { create: 3, edit: 10, sync: 5, trash: 2, tick: 4 };
const KINDS_NODEL = { create: 3, edit: 10, sync: 5, trash: 0, tick: 4 };
const world = (kinds, o = {}) => G.record({ n: G.int(2, o.maxRep || 3), skews: G.array(skew, { min: 3, max: 3 }), nodes: G.shuffle(NODES) }).chain(w =>
  G.record({ ops: G.array(opGen(w.n, kinds), { min: 1, max: o.maxOps || 40, avg: o.avg || 20 }) }).map(x => Object.assign({}, w, x)));

/** The value an edit writes: a toggled tag, a checklist change, a paragraph change, or a plain value (or a removal). */
function valueFor(kind, cur, v, s, n) {
  if (kind === "set") { const t = new Set(Array.isArray(cur) ? cur : []); const g = TAGS[v % TAGS.length]; if (t.has(g)) t.delete(g); else t.add(g); return [...t]; }
  if (kind === "id") {
    const a = Array.isArray(cur) ? clone(cur) : []; const op = (v >> 3) % 4;
    if (!a.length || op === 0) a.splice(v % (a.length + 1), 0, { id: "s" + n, text: s, done: false });
    else if (op === 1) a.splice(v % a.length, 1); else if (op === 2) a[v % a.length].text = s + n; else a[v % a.length].done = !a[v % a.length].done;
    return a;
  }
  if (kind === "text") {
    const ps = typeof cur === "string" && cur ? cur.split("\n\n") : []; const op = (v >> 3) % 3;
    if (!ps.length || op === 0) ps.splice(v % (ps.length + 1), 0, s + " p" + n); else if (op === 1) ps.splice(v % ps.length, 1); else ps[v % ps.length] += " e" + n;
    return ps.join("\n\n");
  }
  return v % 7 === 0 ? undefined : v % 7 === 1 ? v : s;
}
const fieldOf = (coll, f) => { const fs = Object.keys(R.FIELDS[coll]); return fs[f % fs.length]; };

/**
 * Run a generated history. Returns {reps, T, snaps (every snapshot sent: old ones are re-delivered), writes (the oracle:
 * per record and field, the write with the highest HLC), items (per record, field and item: puts and the clocks the
 * removals saw), tainted (records a trash, restore or purge touched), ops (the delta ops each replica made, in order)}.
 */
function runWorld(w) {
  const reps = []; for (let i = 0; i < w.n; i++) reps.push(R.replica("r" + i, w.nodes[i], w.skews[i]));
  const S = { reps, T: R.T0, snaps: [], writes: new Map(), items: new Map(), tainted: new Set(), ops: reps.map(() => []), n: 0 };
  const now = r => S.T + r.skew;
  for (const op of w.ops) {
    S.n++;
    if (op.t === "tick") { S.T += op.d; continue; }
    const r = reps[op.r];
    if (op.t === "sync") {
      const snap = op.old >= 0 && S.snaps.length ? S.snaps[op.old % S.snaps.length] : reps[op.from].snap;
      R.receive(r, snap, now(r)); continue;
    }
    const coll = COLLS[op.c % COLLS.length]; const ids = COLL_IDS[coll]; const id = ids[op.k % ids.length];
    const key = coll + "/" + id; const before = r.snap[coll][id] ? clone(r.snap[coll][id]) : null; let dop = null;
    if (op.t === "create") dop = R.create(r, coll, id, { [fieldOf(coll, 0)]: op.s }, now(r));
    else if (op.t === "edit") { const f = fieldOf(coll, op.f); const cur = before ? before[f] : undefined; dop = R.edit(r, coll, id, f, valueFor(R.FIELDS[coll][f], cur, op.v, op.s, S.n), now(r)); }
    else { dop = R[op.t](r, coll, id, now(r)); if (dop) S.tainted.add(key); }
    if (!dop) continue;
    S.ops[op.r].push(dop); S.snaps.push(clone(r.snap));
    if (op.t === "create" || op.t === "edit") note(S, coll, id, before, r.snap[coll][id]);
  }
  return S;
}
/** Oracle bookkeeping for one stamped write (as app/test/crdt-converge.test.js noteWrite does). */
function note(S, coll, id, before, rec) {
  const key = coll + "/" + id; let w = S.writes.get(key); if (!w) S.writes.set(key, (w = {}));
  const bc = (before && before._clk) || {};
  for (const f of Object.keys(R.FIELDS[coll])) {
    const kind = CF.kindOf(coll, f);
    if (kind) {
      const b = before && before[f] !== undefined ? CF.state(coll, f, before) : new Map(), a = rec[f] !== undefined ? CF.state(coll, f, rec) : new Map();
      if (!a || !b) { S.tainted.add(key + "|" + f); continue; } // not described (over a cap): merges as one value
      a.forEach((x, ik) => { if (x.tomb) return; const y = b.get(ik); if (!y || y.tomb || y.c !== x.c) itemLog(S, key, f, ik).puts.push({ h: x.c, v: x.v }); });
      b.forEach((y, ik) => { if (y.tomb) return; const x = a.get(ik); if (!x || x.tomb) itemLog(S, key, f, ik).dels.push(y.c); });
      continue;
    }
    const h = rec._clk && rec._clk[f]; if (!h || bc[f] === h) continue;
    if (!w[f] || h > w[f].h) w[f] = { h, v: rec[f] === undefined ? undefined : clone(rec[f]) };
  }
}
function itemLog(S, key, f, ik) { const kf = key + "|" + f; let m = S.items.get(kf); if (!m) S.items.set(kf, (m = new Map())); let l = m.get(ik); if (!l) m.set(ik, (l = { puts: [], dels: [] })); return l; }
/** Anti-entropy: every replica merges every other's snapshot until nothing changes (bounded); returns the rounds used. */
function settle(reps, S) {
  for (let round = 1; round <= 12; round++) {
    const before = reps.map(r => stable(R.records(r)));
    S.T += 1000;
    for (const a of reps) for (const b of reps) if (a !== b) R.receive(a, b.snap, S.T + a.skew);
    if (reps.every((r, i) => stable(R.records(r)) === before[i]) && reps.every(r => stable(R.records(r)) === stable(R.records(reps[0])))) return round;
  }
  assert.fail("replicas never settled:\n" + reps.map(r => stable(R.records(r))).join("\n"));
}
const merge = (a, b, now) => SM.mergeSnapshots(clone(a), clone(b), { now }).snapshot;
/** Records and tombstones as canonical JSON (what the merge laws compare). */
const recs = s => stable({ tasks: s.tasks, projects: s.projects, pages: s.pages, tombstones: s.tombstones });
/** recs without the operation-time bump (updatedAt and "@" left out) and without the order of items and blocks: a nested
    array or text field as its set of items (CF.state: key → value and clock), its digest entry ("$", a hash of the ordered
    value) left out. */
const content = s => {
  const o = {};
  for (const c of COLLS) {
    o[c] = {};
    for (const id of Object.keys(s[c] || {})) {
      const r = clone(s[c][id]); delete r.updatedAt; if (r._clk) { delete r._clk["@"]; Object.keys(r._clk).forEach(k => { if (k.endsWith("$")) delete r._clk[k]; }); }
      for (const f of Object.keys(r)) { const st = CF.kindOf(c, f) && CF.kindOf(c, f) !== "log" ? CF.state(c, f, s[c][id]) : null; if (st) r[f] = [...st].map(([k, x]) => [k, x.v, x.c, x.tomb]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
      o[c][id] = r;
    }
  }
  return stable(Object.assign(o, { tombstones: s.tombstones }));
};
/** First differing record of two snapshots, for failure messages. */
function firstDiff(a, b) {
  for (const c of COLLS) for (const id of new Set([...Object.keys(a[c] || {}), ...Object.keys(b[c] || {})])) if (stable(a[c][id]) !== stable(b[c][id])) return `${c}/${id}:\n  ${stable(a[c][id])}\n  ${stable(b[c][id])}`;
  return "tombstones: " + stable(a.tombstones) + " vs " + stable(b.tombstones);
}
/** Three snapshots taken from one generated history (plus the replicas' final ones), and the merge's now. */
const threeSnaps = world(KINDS_ALL).chain(w => G.tuple(G.nat(1e6), G.nat(1e6), G.nat(1e6)).map(ix => ({ w, ix })));
function pickSnaps({ w, ix }) {
  const S = runWorld(w); const pool = S.snaps.concat(S.reps.map(r => r.snap)); const now = S.T + 60000;
  return { a: pool[ix[0] % pool.length], b: pool[ix[1] % pool.length], c: pool[ix[2] % pool.length], now };
}

/* ---------- running ---------- */
let n = 0; const t0all = Date.now();
const prop = (name, gen, fn, runs) => {
  if (!P.selected(name)) return;
  const t0 = Date.now(); const r = P.check(name, gen, fn, { runs }); n++;
  console.log(`  ok - ${name} [${r.runs} runs] (${Date.now() - t0} ms)`);
};
const ok = (name, fn) => { if (!P.selected(name)) return; const t0 = Date.now(); fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); };

/* ---------- HLC ---------- */
const CMAX = Math.pow(36, 4) - 1;
const hlcGen = G.record({ ms: G.frequency([[6, G.int(-400000, 400000)], [1, G.int(-9e7, 9e7)]]), c: G.frequency([[6, G.nat(20)], [1, G.elements([CMAX - 1, CMAX])]]), node: G.elements(NODES) });

prop("SPR-01 HLC ticks are strictly monotonic per node and past every HLC received; recv refuses a time more than MAX_SKEW ahead", G.record({
  last: G.option(hlcGen), events: G.array(G.oneOf(G.record({ t: G.constant("tick"), w: G.frequency([[4, G.int(-3000, 3000)], [1, G.int(-9e6, 9e6)], [1, G.constant(0)]]) }), G.record({ t: G.constant("recv"), h: hlcGen })), { max: 40 }),
}), x => {
  let wall = R.T0; const start = x.last ? H.encode(R.T0 + x.last.ms, x.last.c, "me") : "";
  const clk = H.create({ node: "me", now: () => wall, last: start });
  let floor = start && H.decode(start).ms <= wall + H.MAX_SKEW ? start : "";
  for (const e of x.events) {
    if (e.t === "tick") {
      wall += e.w; const h = clk.tick();
      assert.ok(H.valid(h) && h.endsWith("me"), "a valid HLC of this node: " + h);
      assert.ok(h > floor, `tick ${h} past everything before (${floor})`); floor = h;
      assert.ok(H.decode(h).ms >= wall || H.decode(h).ms >= H.decode(floor).ms, "never behind the wall clock unless held up by an earlier time");
      assert.strictEqual(clk.last(), h);
    } else {
      const h = H.encode(wall + e.h.ms, e.h.c, e.h.node); const far = H.decode(h).ms > wall + H.MAX_SKEW;
      const took = clk.recv(h);
      assert.strictEqual(took, !far, `recv ${h} at ${wall}: refused iff more than MAX_SKEW ahead`);
      if (took) { const m = H.decode(h); const fl = floor ? H.decode(floor) : { ms: -1, counter: 0 }; if (m.ms > fl.ms || (m.ms === fl.ms && m.counter >= fl.counter)) floor = H.encode(m.ms, m.counter, "me"); }
    }
  }
  if (x.events.length) { const h = clk.tick(); assert.ok(h > floor); }
}, 300);

prop("SPR-02 HLC order is consistent with happened-before across nodes exchanging messages; no two events share an HLC", G.record({
  n: G.int(2, 4), skews: G.array(G.int(-120000, 120000), { min: 4, max: 4 }),
  steps: G.array(G.record({ who: G.nat(3), kind: G.elements(["local", "send", "recv"]), pick: G.nat(1e6), d: G.frequency([[3, G.constant(0)], [3, G.int(1, 50)], [1, G.int(-2000, 2000)]]) }), { max: 60 }),
}), x => {
  let T = R.T0; const nodes = Array.from({ length: x.n }, (_, i) => ({ clk: H.create({ node: NODES[i], now: () => T + x.skews[i] }), vc: new Array(x.n).fill(0) }));
  const events = []; const pending = [];
  for (const s of x.steps) {
    T = Math.max(R.T0, T + s.d); const i = s.who % x.n; const nd = nodes[i];
    if (s.kind === "recv") { if (!pending.length) continue; const m = pending.splice(s.pick % pending.length, 1)[0]; if (m.to !== i) { pending.push(m); continue; } assert.ok(nd.clk.recv(m.h), "skews under MAX_SKEW: every message is taken"); nd.vc = nd.vc.map((v, k) => Math.max(v, m.vc[k])); }
    nd.vc = nd.vc.slice(); nd.vc[i]++;
    const h = nd.clk.tick(); events.push({ h, vc: nd.vc.slice() });
    if (s.kind === "send") pending.push({ h, vc: nd.vc.slice(), to: (i + 1 + (s.pick % (x.n - 1))) % x.n });
  }
  assert.strictEqual(new Set(events.map(e => e.h)).size, events.length, "every event has its own HLC");
  const before = (a, b) => a.vc.every((v, k) => v <= b.vc[k]) && a.vc.some((v, k) => v < b.vc[k]);
  for (const a of events) for (const b of events) if (before(a, b)) assert.ok(a.h < b.h, `${a.h} happened before ${b.h}`);
}, 200);

prop("SPR-03 HLC clamp: hlc.clamp, sync-merge clampClock / validClock and gc-mark hlcMs agree; clamped clocks are bounded, keep their node, and are fixed points", G.record({
  h: G.oneOf(hlcGen.map(x => H.encode(Math.max(0, R.T0 + x.ms * 50), x.c, x.node)), G.string({ max: 30 }), G.elements(["", "0000000000000", "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz", "ZZZZZZZZZ0000a"])),
  now: G.int(0, 2 * R.T0),
}), ({ h, now }) => {
  assert.strictEqual(SM.validClock(h), H.valid(h), "the same shape check");
  assert.strictEqual(SM.clampClock(h, now), H.clamp(h, now), "the same clamp");
  if (!H.valid(h)) { assert.strictEqual(H.clamp(h, now), h, "a malformed value is left alone"); return; }
  const c = H.clamp(h, now); const d = H.decode(c);
  assert.ok(d.ms <= now + H.MAX_SKEW, "bounded"); assert.strictEqual(d.node, H.decode(h).node, "same node");
  assert.strictEqual(H.clamp(c, now), c, "a fixed point"); assert.strictEqual(GM.hlcMs(h), H.decode(h).ms);
  if (H.decode(h).ms <= now + H.MAX_SKEW) assert.strictEqual(c, h, "a time within MAX_SKEW is kept");
}, 500);

/* ---------- snapshot merge laws ---------- */
prop("SPR-04 snapshot merge is commutative on records and tombstones", threeSnaps, x => {
  const { a, b, now } = pickSnaps(x); const ab = merge(a, b, now), ba = merge(b, a, now);
  assert.strictEqual(recs(ab), recs(ba), "merge(a, b) = merge(b, a): " + firstDiff(ab, ba));
}, 240);

prop("SPR-05 snapshot merge is idempotent and absorbs its inputs: merge(m, m) = merge(m, a) = merge(m, b) = m", threeSnaps, x => {
  const { a, b, now } = pickSnaps(x); const m = merge(a, b, now);
  const mm = merge(m, m, now); assert.strictEqual(recs(mm), recs(m), "idempotent: " + firstDiff(mm, m));
  const ma = merge(m, a, now); assert.strictEqual(recs(ma), recs(m), "absorbs a: " + firstDiff(ma, m));
  const mb = merge(m, b, now); assert.strictEqual(recs(mb), recs(m), "absorbs b: " + firstDiff(mb, m));
  const am = merge(a, m, now); assert.strictEqual(recs(am), recs(m), "absorbs a (other order): " + firstDiff(am, m));
}, 240);

/** One exchange settles l and r: merge(l, r) = merge(r, l), and it absorbs both. */
function settlesOnce(l, r, now) {
  const lr = merge(l, r, now); assert.strictEqual(recs(lr), recs(merge(r, l, now)), "one exchange settles: " + firstDiff(lr, merge(r, l, now)));
  assert.strictEqual(recs(merge(lr, l, now)), recs(lr), "settled (l)"); assert.strictEqual(recs(merge(lr, r, now)), recs(lr), "settled (r)");
}
prop("SPR-06 snapshot merge without deletes is associative up to the operation-time bump and item order; with deletes the two groupings settle in one exchange", G.tuple(threeSnaps, world(KINDS_NODEL).chain(w => G.tuple(G.nat(1e6), G.nat(1e6), G.nat(1e6)).map(ix => ({ w, ix })))), ([withDel, noDel]) => {
  { const { a, b, c, now } = pickSnaps(noDel);
    const l = merge(merge(a, b, now), c, now), r = merge(a, merge(b, c, now), now);
    assert.strictEqual(content(l), content(r), "same records, fields and clocks: " + firstDiff(l, r)); settlesOnce(l, r, now); }
  /* deletes: a delete-window decision is pairwise (CONTRACT.md "Deletes"), so the groupings can differ for a moment (a trash
     beats the version it was made from before a concurrent copy merged with that version can beat it), but never for longer
     than one exchange */
  { const { a, b, c, now } = pickSnaps(withDel); settlesOnce(merge(merge(a, b, now), c, now), merge(a, merge(b, c, now), now), now); }
}, 240);

prop("SPR-07 convergence: snapshots exchanged in any order (delayed, duplicated, stale) leave every replica identical after anti-entropy; folds in different orders agree after one exchange", world(KINDS_ALL).chain(w => G.tuple(G.shuffle(Array.from({ length: 12 }, (_, i) => i)), G.shuffle(Array.from({ length: 12 }, (_, i) => i))).map(p => ({ w, p }))), ({ w, p }) => {
  const S = runWorld(w); settle(S.reps, S);
  // the same set of snapshots (each delivered twice somewhere) folded in two orders by two fresh replicas
  const pool = S.snaps.slice(-12); if (pool.length < 2) return;
  const fold = order => { const x = R.replica("x", "fx"); order.concat(order.slice(0, 3)).forEach(i => { if (i < pool.length) R.receive(x, pool[i], S.T); }); return x; };
  const x = fold(p[0]), y = fold(p[1]);
  R.receive(x, y.snap, S.T); R.receive(y, x.snap, S.T);
  assert.strictEqual(recs(x.snap), recs(y.snap), "identical after one exchange: " + firstDiff(x.snap, y.snap));
}, 120);

prop("SPR-08 no lost writes: on records nobody deleted, every field ends at its write with the highest HLC; every item and block is present iff no removal saw its newest version", world(KINDS_NODEL), w => {
  const S = runWorld(w); settle(S.reps, S); const fin = S.reps[0].snap; let checked = 0;
  for (const [key, ws] of S.writes) {
    const [c, id] = key.split("/"); const rec = fin[c][id]; assert.ok(rec, key + " exists");
    for (const f of Object.keys(ws)) { assert.strictEqual(stable(rec[f]), stable(ws[f].v), `${key}.${f} = its newest write (${ws[f].h})`); checked++; }
  }
  for (const [kf, items] of S.items) {
    if (S.tainted.has(kf)) continue; const [key, f] = kf.split("|"); const [c, id] = key.split("/"); const rec = fin[c][id];
    const st = CF.state(c, f, rec); if (!st) continue; // over a cap at the end: merged as one value
    items.forEach((l, ik) => {
      if (!l.puts.length) return; const top = l.puts.reduce((m, q) => (q.h > m.h ? q : m)); const want = l.dels.every(s => s < top.h); const got = st.get(ik);
      assert.strictEqual(!!got && !got.tomb, want, `${kf} item ${ik} ${want ? "kept (a concurrent add or edit wins)" : "removed"}`);
      if (want) assert.strictEqual(got.v, top.v, `${kf} item ${ik} = its newest version`);
      checked++;
    });
  }
  return checked >= 0;
}, 160);

prop("SPR-09 a concurrent edit to a different field of the same record is never dropped, whatever the times, ties, skew or merge order", G.record({
  coll: G.elements(COLLS), fa: G.nat(10), fb: G.nat(10), va: G.nat(1e6), vb: G.nat(1e6), sa: hostile, sb: hostile,
  da: dt, db: dt, ska: skew, skb: skew, nodes: G.shuffle(NODES), first: G.bool(),
}), x => {
  const fs = Object.keys(R.FIELDS[x.coll]); const fa = fs[x.fa % fs.length]; let fb = fs[x.fb % fs.length]; if (fb === fa) fb = fs[(x.fb + 1) % fs.length];
  const a = R.replica("a", x.nodes[0], x.ska), b = R.replica("b", x.nodes[1], x.skb); const id = COLL_IDS[x.coll][0];
  R.create(a, x.coll, id, { [fs[0]]: "base" }, R.T0); R.receive(b, a.snap, R.T0 + 10);
  const T = R.T0 + 1000;
  const va = valueFor(R.FIELDS[x.coll][fa], a.snap[x.coll][id][fa], x.va, x.sa, 1), vb = valueFor(R.FIELDS[x.coll][fb], b.snap[x.coll][id][fb], x.vb, x.sb, 2);
  R.edit(a, x.coll, id, fa, va, T + x.da + a.skew); R.edit(b, x.coll, id, fb, vb, T + x.db + b.skew);
  const now = T + 200000; const m = x.first ? merge(a.snap, b.snap, now) : merge(b.snap, a.snap, now); const rec = m[x.coll][id];
  assert.strictEqual(stable(rec[fa]), stable(va), `${fa} (edited on a) kept`); assert.strictEqual(stable(rec[fb]), stable(vb), `${fb} (edited on b) kept`);
}, 300);

/* ---------- deletes ---------- */
prop("SPR-10 a trash or purge made after seeing every edit wins in every delivery order; no old snapshot resurrects it", world(KINDS_NODEL, { maxOps: 30 }).chain(w => G.record({ d: G.nat(2), kind: G.elements(["trash", "purge"]), wait: dt, order: G.shuffle(Array.from({ length: 16 }, (_, i) => i)), dup: G.subset(Array.from({ length: 16 }, (_, i) => i)) }).map(o => ({ w, o }))), ({ w, o }) => {
  const S = runWorld(w); settle(S.reps, S);
  const live = Object.keys(S.reps[0].snap.tasks).filter(id => !S.reps[0].snap.tasks[id].deletedAt); if (!live.length) return;
  const id = live[0]; const d = S.reps[o.d % S.reps.length];
  S.T += o.wait; const op = R[o.kind](d, "tasks", id, S.T + d.skew); assert.ok(op, "the delete applies");
  const old = S.snaps.slice(-16).concat([clone(d.snap)]);
  const order = o.order.concat(o.dup).filter(i => i < old.length);
  S.reps.forEach((r, k) => { (k % 2 ? order.slice().reverse() : order).forEach(i => R.receive(r, old[i], S.T + 1 + r.skew)); });
  settle(S.reps, S);
  const gone = r => (o.kind === "purge" ? !r.snap.tasks[id] && r.snap.tombstones[id] > 0 : !!(r.snap.tasks[id] && r.snap.tasks[id].deletedAt));
  S.reps.forEach(r => assert.ok(gone(r), `${r.name}: ${id} stays ${o.kind === "purge" ? "purged" : "trashed"}: ${stable(r.snap.tasks[id])}`));
  for (const s of old.concat(S.snaps)) { const m = merge(S.reps[0].snap, s, S.T + 2000); assert.ok(o.kind === "purge" ? !m.tasks[id] : m.tasks[id] && m.tasks[id].deletedAt, "an old snapshot does not resurrect it"); }
}, 120);

ok("SPR-R1 (SPR-05 counterexample, minimised) a trash in the same millisecond as the version it trashes stays trashed; merge(merge(live, trashed), live) = merge(live, trashed)", () => {
  const U = R.T0 + 1000; const a = R.replica("a", "na"), b = R.replica("b", "nb");
  R.create(a, "tasks", "t1", { title: "x" }, R.T0); R.edit(a, "tasks", "t1", "title", "y", U);
  R.receive(b, a.snap, U); R.trash(b, "tasks", "t1", U); // the same millisecond as "@" of the version it trashes
  const del = b.snap.tasks.t1;
  assert.notStrictEqual(del._clk["@"], del.updatedAt, "the trashed copy's clocks are stale: they name the version it trashed");
  assert.strictEqual(SM.pickRecord(a.snap.tasks.t1, del, "tasks"), del, "the delete beats the version it was made from");
  const m = merge(a.snap, b.snap, U + 10); assert.strictEqual(recs(merge(m, a.snap, U + 10)), recs(m), "absorbs the live copy");
  let srv = R.EMPTY(); for (let i = 0; i < 3; i++) for (const r of [a, b]) { R.receive(r, srv, U + 5000); srv = clone(r.snap); }
  for (const r of [a, b]) assert.ok(r.snap.tasks.t1.deletedAt, r.name + " keeps it trashed");
});

ok("SPR-R2 (SPR-10 counterexample, minimised) a trash made on a device whose clock is behind the version it trashes stays trashed", () => {
  const a = R.replica("a", "na", 60000), b = R.replica("b", "nb", 0); // a's clock runs a minute ahead of b's
  R.create(a, "tasks", "t1", { title: "x" }, R.T0 + a.skew); R.edit(a, "tasks", "t1", "title", undefined, R.T0 + 1000 + a.skew);
  R.receive(b, a.snap, R.T0 + 2000); R.trash(b, "tasks", "t1", R.T0 + 2000); // after seeing the edit, at an earlier wall time
  const del = b.snap.tasks.t1;
  assert.ok(del.updatedAt > a.snap.tasks.t1.updatedAt, "the trash's updatedAt is past the version it trashes (the stamping floor rule)");
  assert.strictEqual(SM.pickRecord(a.snap.tasks.t1, del, "tasks"), del, "the version it was made from does not undo it");
  let srv = R.EMPTY(); for (let i = 0; i < 3; i++) for (const r of [a, b]) { R.receive(r, srv, R.T0 + 5000 + r.skew); srv = clone(r.snap); }
  for (const r of [a, b]) assert.ok(r.snap.tasks.t1.deletedAt, r.name + " keeps it trashed");
});

ok("SPR-R4 (SPR-11 counterexample, minimised) a restore made on a device whose clock is behind the trash it undoes stays restored, by snapshot and by delta", () => {
  const a = R.replica("a", "na", -32001), b = R.replica("b", "nb", 0); // a's clock runs 32 s behind b's
  R.create(a, "tasks", "t1", { title: "" }, R.T0 + a.skew);
  R.receive(b, a.snap, R.T0); R.trash(b, "tasks", "t1", R.T0);
  R.receive(a, b.snap, R.T0 + 1 + a.skew); const op = R.restore(a, "tasks", "t1", R.T0 + 2 + a.skew); // after seeing the trash
  const live = a.snap.tasks.t1;
  assert.ok(!live.deletedAt && live.updatedAt > b.snap.tasks.t1.updatedAt, "the restore's updatedAt is past the trash it undoes (the stamping floor rule)");
  assert.strictEqual(SM.pickRecord(b.snap.tasks.t1, live, "tasks"), live, "the trash does not undo it");
  const viaDelta = clone(b); R.applyOp(viaDelta, op, R.T0 + 3); R.receive(b, a.snap, R.T0 + 3);
  for (const r of [b, viaDelta]) assert.ok(r.snap.tasks.t1 && !r.snap.tasks.t1.deletedAt, "b keeps it restored");
});

ok("SPR-R5 (sync-model SMC-01 large-bound trace) a trash made after every write is not undone by a merge-relabelled copy of the version it trashed", () => {
  const NOW = R.T0 + 864e5, T = R.T0;
  const r0 = R.replica("r0", "n0", 0), r1 = R.replica("r1", "n1", 0);
  R.create(r0, "tasks", "t0", { title: "base", tags: [] }, T); R.receive(r1, r0.snap, NOW);
  R.edit(r0, "tasks", "t0", "title", "vw0", T + 1000); const A = clone(r0.snap); // r0 sends A to r1 (still in flight)
  R.edit(r0, "tasks", "t0", "title", "vw1", T + 2000);
  R.edit(r1, "tasks", "t0", "tags", ["x"], T + 3000); R.receive(r0, clone(r1.snap), NOW); // r0 has every write
  const C = clone(r0.snap); R.trash(r0, "tasks", "t0", T + 4000); // r0 sends C, then trashes
  R.receive(r1, A, NOW); R.receive(r1, C, NOW); // r1 merges A then C: C's version again, relabelled 1 ms on
  const relabelled = r1.snap.tasks.t0, trashed = C.tasks.t0;
  assert.ok(relabelled.updatedAt > trashed.updatedAt && relabelled.title === trashed.title && relabelled._clk.title === trashed._clk.title && relabelled._clk.tags === trashed._clk.tags, "r1 holds the trashed version under a newer updatedAt");
  assert.ok(SM.pickRecord(relabelled, r0.snap.tasks.t0, "tasks").deletedAt, "the relabelled copy does not undo the delete");
  for (let i = 0; i < 3; i++) { R.receive(r0, clone(r1.snap), NOW); R.receive(r1, clone(r0.snap), NOW); }
  for (const r of [r0, r1]) assert.ok(r.snap.tasks.t0.deletedAt, r.name + " keeps it trashed");
});

ok("SPR-R3 (found by SPR-15's 20,000-character values) the Markdown block splitter is linear: long runs of newlines, spaces or tabs cost milliseconds, not seconds", () => {
  for (const body of ["\n".repeat(60000) + "x", "a" + " ".repeat(60000) + "x ", "a" + "\t".repeat(60000) + "x", "\r\n".repeat(30000) + "x", "p\n\n" + " \n".repeat(30000) + "q"]) {
    const t0 = Date.now(); const u = SM.pageUnits(body); SM.pageUnits(body, true);
    assert.ok(Date.now() - t0 < timeLimit(400), "pageUnits took " + (Date.now() - t0) + " ms on " + JSON.stringify(body.slice(0, 6)) + "…");
    assert.ok(u.every(x => !/[ \t]$/m.test(x.md)), "trailing spaces and tabs still trimmed per line");
  }
  assert.deepStrictEqual(SM.pageUnits("a  \nb\t\n\n\nc \t\n\n").map(u => [u.md, u.sep]), [["a\nb", ""], ["c", "\n\n\n"]], "the same units as before");
  const page = { id: "g0", createdAt: R.T0, updatedAt: R.T0, title: "t", body: "x" + " ".repeat(60000) + "y \n\nz", blk: { h1: R.T0 } };
  const t0 = Date.now(); merge(Object.assign(R.EMPTY(), { pages: { g0: page } }), Object.assign(R.EMPTY(), { pages: { g0: Object.assign({}, page, { body: page.body + "\n\nw", updatedAt: R.T0 + 5, blk: { h2: R.T0 + 5 } }) } }), R.T0 + 10);
  assert.ok(Date.now() - t0 < timeLimit(1000), "a page merge with such a body took " + (Date.now() - t0) + " ms");
});

/* ---------- delta sync ---------- */
prop("SPR-11 delta sync: a replica's delta ops since a checkpoint give the same records as merging its full snapshot (up to the operation-time bump); applying them again changes nothing more", world(KINDS_ALL, { maxRep: 2, maxOps: 30 }).chain(w => G.record({ cut: G.nat(1e6), own: G.array(opGen(1, { create: 1, edit: 6, sync: 0, trash: 1, tick: 2 }), { max: 8 }) }).map(o => ({ w, o }))), ({ w, o }) => {
  const S = runWorld(w); settle(S.reps, S);
  const A = S.reps[0], B = clone(S.reps[1]); const cut = S.ops[0].length;
  // after the checkpoint: A keeps writing (the delta to send); B writes on its own too
  const more = runWorldOn(A, S, o.own); const deltas = S.ops[0].slice(cut).concat(more);
  const viaSnap = clone(B); R.receive(viaSnap, A.snap, S.T + 1);
  const viaDelta = clone(B);
  for (const op of deltas) { const act = R.applyOp(viaDelta, op, S.T + 1); if (act === "unresolved") R.receive(viaDelta, Object.assign(R.EMPTY(), { [op.coll]: A.snap[op.coll][op.id] ? { [op.id]: A.snap[op.coll][op.id] } : {}, tombstones: A.snap.tombstones[op.id] ? { [op.id]: A.snap.tombstones[op.id] } : {} }), S.T + 1); }
  // a deleted record compares as deleted, not by when: the snapshot merge can keep an earlier trash whose updatedAt the
  // overruled bump moved 30 s on, where the delta "put" takes the sender's later re-trash (both deleted, same fields)
  const recOnly = x => { const s = clone(x.snap); for (const c of COLLS) for (const id of Object.keys(s[c])) if (s[c][id].deletedAt) s[c][id].deletedAt = true; s.tombstones = {}; return content(s); };
  assert.strictEqual(recOnly(viaDelta), recOnly(viaSnap), "delta = snapshot (up to the operation-time bump): " + firstDiff(viaDelta.snap, viaSnap.snap));
  // re-applying the delta (duplicates, an old op delivered again) changes no content; a second time, nothing at all
  const before = recOnly(viaDelta); for (const op of deltas) R.applyOp(viaDelta, op, S.T + 2);
  assert.strictEqual(recOnly(viaDelta), before, "re-applying the delta changes no content");
  const once = stable(R.records(viaDelta)); for (const op of deltas) R.applyOp(viaDelta, op, S.T + 3);
  assert.strictEqual(stable(R.records(viaDelta)), once, "re-applying it again changes nothing");
  // and the two paths settle in one exchange
  R.receive(viaDelta, viaSnap.snap, S.T + 4); R.receive(viaSnap, viaDelta.snap, S.T + 4);
  assert.strictEqual(stable(R.records(viaDelta)), stable(R.records(viaSnap)), "one exchange settles delta and snapshot: " + firstDiff(viaDelta.snap, viaSnap.snap));
  void o.cut;
}, 160);
/** More local writes on replica A (its delta ops returned). */
function runWorldOn(A, S, ops) {
  const out = []; let k = 0;
  for (const op of ops) {
    k++; if (op.t === "tick") { S.T += op.d; continue; }
    const coll = COLLS[op.c % COLLS.length]; const id = COLL_IDS[coll][op.k % COLL_IDS[coll].length]; const now = S.T + A.skew; let d = null;
    if (op.t === "create") d = R.create(A, coll, id, { [fieldOf(coll, 0)]: op.s }, now);
    else if (op.t === "edit") { const f = fieldOf(coll, op.f); const cur = A.snap[coll][id] ? A.snap[coll][id][f] : undefined; d = R.edit(A, coll, id, f, valueFor(R.FIELDS[coll][f], cur, op.v, op.s, 9000 + k), now); }
    else if (op.t !== "sync") d = R[op.t](A, coll, id, now);
    if (d) out.push(d);
  }
  return out;
}

prop("SPR-12 delta patches are exact: patch(base, diff(base, next)) has next's JSON; opFor + reconstruct rebuilds every version", world({ create: 3, edit: 12, sync: 0, trash: 0, tick: 4 }, { maxRep: 2 }), w => { // no syncs: each replica's ops chain
  const S = runWorld(w);
  for (const ops of S.ops) {
    const chains = new Map(); ops.forEach(op => { const k = op.coll + "/" + op.id; if (!chains.has(k)) chains.set(k, []); chains.get(k).push(op); });
    for (const [k, chain] of chains) {
      const [coll] = k.split("/"); if (chain[0].kind !== "rec" || chain[0].b !== "") continue; // created here: the chain starts at nothing
      const r = SD.reconstruct(coll, undefined, chain); assert.ok(r.ok, k + ": the chain rebuilds (" + r.why + ")");
      assert.strictEqual(r.json === undefined ? undefined : SD.rhash(r.json), chain[chain.length - 1].h, k + ": to the last version");
      for (const op of chain) if (op.kind === "patch") assert.strictEqual(SD.checkPatch(op.p), null, "a well-formed patch");
    }
  }
  // every pair of versions of a record from the history: diff then patch is exact
  const versions = new Map(); S.snaps.forEach(s => COLLS.forEach(c => Object.keys(s[c]).forEach(id => { const k = c + "/" + id; if (!versions.has(k)) versions.set(k, []); versions.get(k).push(s[c][id]); })));
  for (const [k, vs] of versions) {
    const [coll] = k.split("/");
    for (let i = 0; i + 1 < vs.length; i += Math.max(1, Math.floor(vs.length / 6))) {
      const base = vs[i], next = vs[vs.length - 1 - (i % 2)]; const p = SD.diff(coll, base, next);
      if (p) assert.strictEqual(JSON.stringify(SD.patch(coll, base, p)), JSON.stringify(next), k + ": patch(base, diff) = next byte for byte");
    }
  }
}, 160);

/* ---------- live-text (the live character merge, done by Yjs) ---------- */
const SITES = ["a", "b", "c"];
/** How another document names a site's characters ("#" and its client id): read from a document that took one of its ops. */
const ALIAS = new Map(SITES.map(s => { const d = ST.create("zz", ""); d.apply(ST.create(s, "").insert(0, "x")); return [d.runs()[0].s, s]; }));
/** [[id, character]…] of the visible characters, with every site under its own name. */
const visible = d => { const out = []; d.runs().forEach(r => { if (!r.d) for (let i = 0; i < r.n; i++) out.push([(ALIAS.get(r.s) || r.s) + ":" + (r.c + i), r.t[i]]); }); return out; };
prop("SPR-13 live-text: concurrent inserts and deletes converge in any delivery order with duplicates, keeping every site's intent", G.record({
  base: G.string({ max: 12 }), n: G.int(2, 3),
  edits: G.array(G.record({ site: G.nat(2), del: G.bool(0.35), pos: G.nat(1e6), len: G.int(1, 4), text: G.string({ min: 1, max: 6 }), see: G.bool(0.3) }), { min: 1, max: 25 }),
  orders: G.array(G.nat(1e6), { min: 3, max: 3 }), dups: G.nat(5),
}), x => {
  const docs = SITES.slice(0, x.n).map(s => ST.create(s, x.base)); const all = [];
  const want = new Map(visible(docs[0])), deleted = new Set(), inserts = []; // every character ever typed; the ones removed; each insert's ids in order
  for (const e of x.edits) {
    const d = docs[e.site % x.n]; const L = d.length(); const before = visible(d), had = new Set(before.map(z => z[0]));
    if (e.del) { if (L) { const p = e.pos % L, n = Math.min(e.len, L - p); d.remove(p, n).forEach(op => all.push(clone(op))); const now = new Set(visible(d).map(z => z[0])); before.forEach(z => { if (!now.has(z[0])) deleted.add(z[0]); }); } } // (a cut through a two-unit character takes the whole character)
    else { const op = d.insert(e.pos % (L + 1), e.text); if (op) { all.push(clone(op)); const fresh = visible(d).filter(z => !had.has(z[0])); fresh.forEach(z => want.set(z[0], z[1])); inserts.push(fresh.map(z => z[0])); } }
    if (e.see) docs.forEach(o => { if (o !== d) all.forEach(op => o.apply(clone(op))); }); // some sites catch up between edits
  }
  docs.forEach((d, k) => { const r = P.rng(x.orders[k % 3]); const list = all.concat(all.slice(0, x.dups)); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r.float() * (i + 1)); const tmp = list[i]; list[i] = list[j]; list[j] = tmp; } list.forEach(op => d.apply(clone(op))); assert.strictEqual(d.stats().waiting, 0, "nothing left waiting"); });
  const text = docs[0].text(); docs.forEach(d => assert.strictEqual(d.text(), text, "every site holds the same text"));
  // intent: per character id, present iff typed (or in the base) and never deleted, with the character typed
  const live = visible(docs[0]);
  assert.strictEqual(live.map(z => z[1]).join(""), text, "the runs spell the text");
  const liveIds = live.map(z => z[0]); assert.strictEqual(new Set(liveIds).size, liveIds.length, "no character twice");
  const expect = [...want.keys()].filter(k => !deleted.has(k)).sort(); assert.deepStrictEqual(liveIds.slice().sort(), expect, "exactly the characters inserted and not deleted");
  live.forEach(([k, ch]) => assert.strictEqual(ch, want.get(k), "each character as typed"));
  const posOf = new Map(liveIds.map((k, i) => [k, i]));
  inserts.forEach(ids => { let last = -1; for (const k of ids) { const p = posOf.get(k); if (p === undefined) continue; assert.ok(p > last, "an insert's characters keep their order"); last = p; } });
}, 300);

/* ---------- tombstone watermark (gc-mark) ---------- */
const DAY = 864e5;
const groupGen = G.record({
  devs: G.array(G.record({ status: G.frequency([[6, G.constant("active")], [1, G.constant("removed")], [1, G.constant("revoked")]]), stale: G.bool(0.15), have: G.bool(0.9), legacy: G.bool(0.08), noNode: G.bool(0.05),
    vec: G.array(G.nat(6), { min: 4, max: 4 }), hist: G.array(G.record({ seq: G.nat(6), low: G.array(G.option(G.int(0, 5000), 0.85), { min: 4, max: 4 }) }), { min: 0, max: 4 }) }), { min: 1, max: 4 }),
  tombs: G.array(G.record({ node: G.nat(3), at: G.int(0, 6000) }), { max: 12 }),
});
function buildGroup(x) {
  const now = R.T0; const nodes = x.devs.map((_, i) => "n" + i); const base = now - 10000;
  const members = x.devs.map((d, i) => ({ kid: "k" + i, status: d.status, nodes: d.noNode ? [] : [nodes[i]], addedAt: H.encode(now - DAY, 0, "a") }));
  const toLow = arr => { const o = {}; arr.forEach((v, j) => { if (v !== undefined && j < nodes.length) o[nodes[j]] = base + v; }); return o; };
  const vecOf = d => { const o = {}; d.vec.forEach((v, j) => { if (j < nodes.length) o[nodes[j]] = v; }); return o; };
  const histOf = d => d.hist.slice().sort((a, b) => a.seq - b.seq).map(e => [e.seq, toLow(e.low)]);
  const peers = new Map();
  x.devs.forEach((d, i) => { if (i === 0) return; peers.set("k" + i, { seen: d.stale ? now - 100 * DAY : now - 1000, have: d.have ? Object.assign({ node: nodes[i], vector: vecOf(d) }, d.legacy ? { legacyAt: now - 1000 } : {}) : null, hist: histOf(d) }); });
  const me = x.devs[0];
  const W = GM.watermark({ members, me: "k0", myNode: nodes[0], myVector: vecOf(me), myHist: histOf(me), myLegacyAt: me.legacy ? now - 1000 : null, peers, now, staleMs: 90 * DAY });
  return { W, members, nodes, base, histOf, now };
}
prop("SPR-14 tombstone watermark: W never passes what a counted device stated; no W for an unstated node, a removed member's node or with a legacy participant; stale members are not counted; gcClk keeps every removal a counted device may not have applied", groupGen, x => {
  const { W, members, nodes, base, now } = buildGroup(x);
  const counted = new Set(W.counted);
  if (W.why) assert.strictEqual(W.below.size, 0, "no watermark when " + W.why);
  for (const [n, w] of W.below) {
    const i = nodes.indexOf(n); assert.ok(i >= 0 && members[i].status === "active", n + " belongs to an active member (counted, or stale: a stale device catches up by snapshot, gc-mark stale())");
    for (const kid of counted) {
      const d = x.devs[+kid.slice(1)]; const stated = d.hist.map(e => e.low[i]).filter(v => v !== undefined).map(v => base + v);
      assert.ok(stated.length, `${kid} stated something for ${n}`); assert.ok(w <= Math.max(...stated), `W[${n}] = ${w} is not past what ${kid} stated (${stated})`);
    }
  }
  members.forEach((m, i) => { if (m.status !== "active") assert.ok(!W.below.has(nodes[i]), "no W for a removed or revoked member's node"); });
  x.devs.forEach((d, i) => { if (i && d.stale && members[i].status === "active" && members[i].nodes.length) assert.ok(!counted.has("k" + i), "a stale member is not counted"); });
  // gcClk with this watermark: a removal by node n at time t goes only when t < W[n] - SKEW_MS
  const clk = { "@": now }; x.tombs.forEach((tb, j) => { if (tb.node >= nodes.length) return; clk["steps.s" + j] = "~" + H.encode(base + tb.at - SM.SKEW_MS, j % 30, nodes[tb.node]); });
  const out = SM.gcClk(clk, { below: W.below });
  for (const k of Object.keys(clk)) {
    if (k === "@") continue; const del = clk[k].slice(1); const n = del.slice(13); const tms = parseInt(del.slice(0, 9), 36); const w = W.below.get(n);
    const unsure = [...counted].some(kid => { const d = x.devs[+kid.slice(1)]; const i = nodes.indexOf(n); const st = d.hist.map(e => e.low[i]).filter(v => v !== undefined).map(v => base + v); return !st.length || Math.max(...st) - SM.SKEW_MS <= tms; });
    if (unsure) assert.ok(k in out, `${k}: some counted device may not have applied this removal, so it is kept`);
    assert.strictEqual(k in out, !(typeof w === "number" && tms < w - SM.SKEW_MS), k + ": collected exactly below W - SKEW_MS");
  }
}, 400);

prop("SPR-15 the merge never collects a tombstone only the other side holds (R16-06), even with a watermark past everything", world(KINDS_NODEL, { maxRep: 2 }).chain(w => G.tuple(G.nat(1e6), G.nat(1e6)).map(ix => ({ w, ix }))), ({ w, ix }) => {
  const S = runWorld(w); const pool = S.snaps.concat(S.reps.map(r => r.snap)); if (!pool.length) return;
  const a = pool[ix[0] % pool.length], b = pool[ix[1] % pool.length]; const now = S.T + 1000;
  const below = new Map(w.nodes.map(nd => [nd, now + 10 * DAY])); // collects every tombstone it may
  const m = SM.mergeSnapshots(clone(a), clone(b), { now, gc: { below } }).snapshot;
  const tombsA = new Set(); COLLS.forEach(c => Object.values(a[c]).forEach(r => { const k = SM.clkOf(r); if (k) Object.keys(k).forEach(f => { if (typeof k[f] === "string" && k[f][0] === "~") tombsA.add(c + "/" + r.id + "/" + f + "/" + k[f]); }); }));
  COLLS.forEach(c => Object.values(b[c]).forEach(r => {
    const kb = SM.clkOf(r); const mr = m[c][r.id]; if (!kb || !mr || mr.deletedAt) return; const km = SM.clkOf(mr); if (!km) return;
    Object.keys(kb).forEach(f => { if (typeof kb[f] !== "string" || kb[f][0] !== "~" || !/[.#]/.test(f) || tombsA.has(c + "/" + r.id + "/" + f + "/" + kb[f])) return; assert.ok(f in km, `${c}/${r.id} ${f}: a tombstone new to this side is not collected in the merge that brings it`); });
  }));
}, 160);

prop("SPR-16 clamping: no time or clock in a merge result is more than SKEW_MS past the merge's now", world(KINDS_ALL, { maxRep: 2, maxOps: 25 }).chain(w => G.record({ ahead: G.frequency([[1, G.int(0, SM.SKEW_MS)], [3, G.int(SM.SKEW_MS + 1, 400 * DAY)]]), ix: G.nat(1e6) }).map(o => ({ w, o }))), ({ w, o }) => {
  // a replica whose clock runs `ahead` writes; another merges its snapshot at its own (correct) now
  const w2 = Object.assign({}, w, { skews: [o.ahead, 0, 0] }); const S = runWorld(w2);
  const fast = S.reps[0].snap, now = S.T; const m = merge(S.reps[1].snap, fast, now); const lim = now + SM.SKEW_MS;
  COLLS.forEach(c => Object.values(m[c]).forEach(r => {
    ["updatedAt", "deletedAt", "createdAt"].forEach(k => { if (typeof r[k] === "number") assert.ok(r[k] <= lim + 1, `${c}/${r.id}.${k} ${r[k]} clamped (≤ now + SKEW_MS + the 1 ms merge bump)`); });
    if (r._clk) Object.keys(r._clk).forEach(k => { if (k === "@") return; CF.clocksIn(r._clk[k]).forEach(h => assert.ok(H.decode(h).ms <= lim, `${c}/${r.id} clock ${k} = ${h} clamped`)); });
  }));
  Object.values(m.tombstones).forEach(v => assert.ok(v <= lim, "tombstone clamped"));
}, 160);

/* ---------- parent cycles (lib/sync-merge.js: the repair after every merge, app/CONTRACT.md "Parent cycles") ---------- */
const Engine = require("../js/core/engine.js");
/** The parent a list shows: a task's first "parenttask" relation to a live task (js/core/engine.js parentOf), a project's or page's parentId (live parents only). */
function parentIn(C, coll, r) {
  if (!r || r.deletedAt) return null;
  const ok = p => typeof p === "string" && Object.prototype.hasOwnProperty.call(C, p) && !C[p].deletedAt;
  if (coll !== "tasks") return ok(r.parentId) ? r.parentId : null;
  const it = (r.relations || []).find(x => x && x.kind === "parenttask" && ok(x.taskId)); return it ? it.taskId : null;
}
/** No record becomes unreachable: from every live record the parents lead to a root (no parent cycle). */
function noCycles(s, why) {
  COLLS.forEach(coll => { const C = s[coll] || {}; Object.keys(C).forEach(id => { const seen = []; for (let x = id; x; x = parentIn(C, coll, C[x])) { assert.ok(!seen.includes(x), `${why}: ${coll}/${id} reaches a root (cycle ${seen.join(" -> ")} -> ${x})`); seen.push(x); } }); });
}
/** Move record id under parent (null: to the top) on replica r as the app does: a task changes its own "parenttask" relation and
    the subtask relations of its old and new parents (js/tasks/outline.js makeSubtask, which refuses a move under its own
    subtree); a project or page its parentId. */
function move(r, coll, id, parent, now) {
  const C = r.snap[coll]; if (!C[id] || C[id].deletedAt || (parent && (!C[parent] || C[parent].deletedAt))) return;
  for (let x = parent; x; x = parentIn(C, coll, C[x])) if (x === id) return; // refused locally
  if (coll !== "tasks") { R.edit(r, coll, id, "parentId", parent, now); return; }
  const rel = (x, kind, other, add) => { const rs = (C[x].relations || []).filter(q => !(q.kind === kind && q.taskId === other)); if (add) rs.push({ kind, taskId: other }); R.edit(r, coll, x, "relations", rs, now); };
  const old = parentIn(C, coll, C[id]);
  if (old) { rel(id, "parenttask", old, false); rel(old, "subtask", id, false); }
  if (parent) { rel(id, "parenttask", parent, true); rel(parent, "subtask", id, true); }
}
const TREE_IDS = ["a", "b", "c", "d"];
function treeWorld(w) {
  const reps = []; for (let i = 0; i < w.n; i++) reps.push(R.replica("r" + i, w.nodes[i], w.skews[i]));
  const S = { reps, T: R.T0, snaps: [] };
  COLLS.forEach(c => TREE_IDS.forEach(id => R.create(reps[0], c, id, c === "tasks" ? { title: id, relations: [] } : { [c === "pages" ? "title" : "name"]: id }, S.T)));
  reps.slice(1).forEach(r => R.receive(r, reps[0].snap, S.T)); S.T += 1000;
  for (const op of w.ops) {
    if (op.t === "tick") { S.T += op.d; continue; }
    const r = reps[op.r % w.n], now = S.T + r.skew, coll = COLLS[op.c % 3], id = TREE_IDS[op.k % 4];
    if (op.t === "sync") R.receive(r, reps[op.from % w.n].snap, now);
    else if (op.t === "move") move(r, coll, id, op.p < 4 ? TREE_IDS[op.p] : null, now);
    else if (op.t === "trash") R.trash(r, coll, id, now); else R.restore(r, coll, id, now);
    S.snaps.push(clone(r.snap));
  }
  return S;
}
const treeGen = G.record({ n: G.int(2, 3), skews: G.array(skew, { min: 3, max: 3 }), nodes: G.shuffle(NODES), ix: G.array(G.nat(1e6), { min: 2, max: 2 }),
  ops: G.array(G.frequency([[10, G.record({ t: G.constant("move"), r: G.nat(2), c: G.nat(2), k: G.nat(3), p: G.nat(4) })], [5, G.record({ t: G.constant("sync"), r: G.nat(2), from: G.nat(2) })],
    [1, G.record({ t: G.elements(["trash", "restore"]), r: G.nat(2), c: G.nat(2), k: G.nat(3) })], [4, G.record({ t: G.constant("tick"), d: dt })]]), { min: 1, max: 40, avg: 20 }) });

prop("SPR-17 parent cycles: after any merge no record is unreachable (every live task, project and page reaches a root); the repair keeps the merge commutative and idempotent, and replicas converge", treeGen, w => {
  const S = treeWorld(w); const pool = S.snaps.concat(S.reps.map(r => r.snap)); const now = S.T + 60000;
  const a = pool[w.ix[0] % pool.length], b = pool[w.ix[1] % pool.length];
  const ab = merge(a, b, now); noCycles(ab, "merge(a, b)");
  assert.strictEqual(recs(ab), recs(merge(b, a, now)), "commutative: " + firstDiff(ab, merge(b, a, now)));
  assert.strictEqual(recs(merge(ab, ab, now)), recs(ab), "idempotent"); assert.strictEqual(recs(merge(ab, a, now)), recs(ab), "absorbs a"); assert.strictEqual(recs(merge(ab, b, now)), recs(ab), "absorbs b");
  settle(S.reps, S); S.reps.forEach(r => noCycles(r.snap, r.name + " after anti-entropy"));
}, 300);

ok("SPR-R6 regression (research suggestion 1): A under B on one device and B under A on another converge to one tree, cut at the newer move, on both devices and in both merge orders", () => {
  const r0 = R.replica("r0", "n0"), r1 = R.replica("r1", "n1"); let T = R.T0;
  for (const c of COLLS) for (const id of ["A", "B"]) R.create(r0, c, id, c === "tasks" ? { title: id, relations: [] } : { name: id }, T);
  R.receive(r1, r0.snap, T); T += 1000;
  COLLS.forEach(c => move(r0, c, "A", "B", T)); COLLS.forEach(c => move(r1, c, "B", "A", T + 5)); // the later move: B under A
  const m = SM.mergeSnapshots(clone(r0.snap), clone(r1.snap), { now: T + 10 }), m2 = SM.mergeSnapshots(clone(r1.snap), clone(r0.snap), { now: T + 10 });
  assert.strictEqual(recs(m.snapshot), recs(m2.snapshot), "the same result in both orders");
  assert.deepStrictEqual(m.stats.cycleIds, ["B", "B", "B"], "the newer move (B under A) is cut in each collection and reported");
  noCycles(m.snapshot, "merged");
  for (const c of COLLS) { const C = m.snapshot[c]; assert.strictEqual(parentIn(C, c, C.A), "B", c + ": A stays under B"); assert.strictEqual(parentIn(C, c, C.B), null, c + ": B is a root again"); }
  const t = m.snapshot.tasks; assert.deepStrictEqual(t.A.relations, [{ kind: "parenttask", taskId: "B" }]); assert.deepStrictEqual(t.B.relations, [{ kind: "subtask", taskId: "A" }], "B lists A as its subtask, and no parent");
  assert.deepStrictEqual(Engine.subtreeIds("B", t), ["B", "A"]);
  R.receive(r0, r1.snap, T + 10); R.receive(r1, r0.snap, T + 10); R.receive(r0, r1.snap, T + 10);
  assert.strictEqual(recs(r0.snap), recs(r1.snap), "both devices hold the same tree"); assert.strictEqual(recs(r0.snap), recs(m.snapshot));
  // a merge with an unrepaired copy keeps the repair; a later genuine move still wins
  assert.strictEqual(recs(merge(m.snapshot, r1.snap, T + 20)), recs(m.snapshot));
  move(r1, "projects", "A", null, T + 30); move(r1, "projects", "B", "A", T + 31); R.receive(r0, r1.snap, T + 40);
  assert.strictEqual(parentIn(r0.snap.projects, "projects", r0.snap.projects.B), "A", "a later move of B under A (after A left B) is kept");
  // the subtask walks of the app are cycle-safe on data that still holds a cycle (an older client's merge)
  const cyc = { A: { id: "A", relations: [{ kind: "subtask", taskId: "B" }, { kind: "parenttask", taskId: "B" }] }, B: { id: "B", relations: [{ kind: "subtask", taskId: "A" }, { kind: "parenttask", taskId: "A" }] } };
  assert.deepStrictEqual(Engine.subtreeIds("A", cyc), ["A", "B"]); assert.deepStrictEqual(Engine.ancestorsOf(cyc.A, cyc).map(x => x.id), ["B"]);
});

console.log(`ok - ${n} property tests (${Date.now() - t0all} ms)`);
