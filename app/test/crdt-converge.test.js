/* Convergence property test for per-field clocks (CRDT step 1; CONTRACT.md "Per-field clocks").
   A seeded random mix of field edits, creates, soft deletes, restores, purges and syncs across 3 simulated devices and the
   sync server. Each device is the real code: its own js/core/store.js (records committed at load), js/sync/crdt.js stamper and op
   log, lib/sync-merge.js buildSnapshotFrom / mergeSnapshots / planApply, Store.applyRemote; the server merges with
   server/src/merge.js (the vendored lib). Old-format devices run the frozen pre-CRDT merge (fixtures/sync-merge-pre-crdt.js)
   and write no clocks. Device wall clocks are skewed by up to ±2 minutes. After the random phase every device syncs until
   nothing changes; then:
     - every device and the server hold identical records (tasks, projects, pages);
     - no lost edit: for every record only devices with clocks wrote (no delete, restore or purge touched it), every field
       ends with the value of its write with the highest HLC, so concurrent edits of different fields all survive;
     - CRDT step 2: checklist steps (add, remove, edit, tick, move), tags (an add-wins set) and the blocks of notes and page
       bodies (add, remove, edit, move; list items, headings, ` ^id` blocks) are followed item by item: an item or block
       ends present iff no removal saw its newest version (a concurrent add or edit wins), with that version's content.
   Transports: the server (plain: the server merges), encrypted-style server sync (the client merges and writes back),
   file sync (every device merges every device's file), and edits made while a sync is in flight (planApply base).
   Seeds also fix each device's HLC node id, so a failing seed replays exactly. CC-07 onwards are fixed cases minimised
   from seeds that failed at larger seed counts (run with e.g. 2000 seeds to look for more).
   Run: node app/test/crdt-converge.test.js [seeds=40] [steps=250] */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const SM = require("../lib/sync-merge.js");
const CF = SM.CF;
/** Fields merged per item or block (CRDT step 2): the oracle follows each item. */
const FAM = (coll, f) => !!CF.kindOf(coll, f) && CF.kindOf(coll, f) !== "log";
const OLD = require("./fixtures/sync-merge-pre-crdt.js");
const C = require("../js/sync/crdt.js");
const H = require("../lib/hlc.js");
let SRV = null;
if (fs.existsSync(path.join(__dirname, "..", "..", "server", "vendor", "sync-merge.js"))) SRV = require("../../server/src/merge.js");
const serverMerge = (a, b, now) => (SRV ? SRV.mergeSnapshots(a, b, { now }) : SM.mergeSnapshots(a, b, { now })).snapshot;

const SEEDS = +(process.argv[2] || 40), STEPS = +(process.argv[3] || 250);
const T0 = Date.UTC(2026, 10, 18, 12, 0, 0);
const COLLS = ["tasks", "projects", "pages"];
const FIELDS = { tasks: ["title", "notes", "due", "tags", "status", "priority", "steps"], projects: ["name", "color", "notes", "areaId"], pages: ["title", "body", "icon"] };
const realNow = Date.now;
const clone = o => JSON.parse(JSON.stringify(o));
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const emptySnap = () => ({ format: "trellis-sync", version: 1, deviceId: "server", savedAt: 0, tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });

/** One simulated world: devices, the server copy, the sync folder, the clock, the oracle. */
function World(seed, kinds, wopts = {}) {
  const R = rng(seed); const W = { T: T0, srv: emptySnap(), files: {}, devices: [], tainted: new Set(), writes: new Map(), items: new Map(), n: 0, stats: { syncs: 0, edits: 0, merged: 0 } };
  const int = (a, b) => a + Math.floor(R() * (b - a + 1)); const pick = a => a[Math.floor(R() * a.length)];
  W.R = R; W.int = int; W.pick = pick;
  kinds.forEach((kind, i) => {
    delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
    const S = { settings: {} }; Store.bind(() => S); Store.expose(S); COLLS.forEach(c => Store.commitAtLoad(c));
    // the HLC node id comes from the seed too (lib/hlc.js deviceNode keeps meta "hlcNode"), so a failing seed replays exactly
    const m = { deviceId: "dev" + i, hlcNode: H.newNode(rng(seed * 8 + i + 1)) }; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
    const D = { name: "dev" + i, old: kind === "old", skew: int(-120000, 120000), Store, S, m, meta, lib: kind === "old" ? OLD : SM };
    D.now = () => W.T + D.skew;
    // the storage backend's tombstones (js/core/storage.js recordTombstone: every delete, local or remote)
    Store.on("change", cs => cs.ops.forEach(op => { if (op.kind === "delete" && op.coll !== "settings") { const tb = Object.assign({}, m.tombstones || {}); tb[op.id] = Math.max(tb[op.id] || 0, (op.rec && op.rec.deletedAt) || D.now()); m.tombstones = tb; } }), Store.PRIO.PERSIST);
    if (!D.old) { const ops = new Map(); D.crdt = C.create({ store: Store, meta, now: D.now, maxEntries: wopts.maxEntries, backend: () => ({ putOps: es => es.forEach(e => ops.set(e.id, e)), delOps: ids => ids.forEach(id => ops.delete(id)), readOps: async () => [...ops.values()] }) }); D.crdt.install(); D.ops = ops; }
    D.run = fn => { Date.now = D.now; try { return fn(); } finally { Date.now = realNow; } };
    W.devices.push(D);
  });
  const key = (c, id) => c + "/" + id;
  /** One item's (or block's) history for the oracle: puts {h, v} and removals (the clock of the version they saw). */
  const itemLog = (k, f, ik) => { const kf = k + "|" + f; let m = W.items.get(kf); if (!m) W.items.set(kf, (m = new Map())); let l = m.get(ik); if (!l) m.set(ik, (l = { puts: [], dels: [] })); return l; };
  /** Record what a write did, for the oracle. prev: the record before the write (null: created). */
  function noteWrite(D, coll, rec, fields, prev) {
    const k = key(coll, rec.id);
    if (D.old) { W.tainted.add(k); return; }
    let w = W.writes.get(k); if (!w) W.writes.set(k, (w = {}));
    const before = (prev && prev._clk) || {};
    fields.forEach(f => {
      if (FAM(coll, f)) { // CRDT step 2: per item (lib/crdt-fields.js state: key -> {v, c, tomb})
        if (W.tainted.has(k)) return;
        const b = prev && prev[f] !== undefined ? CF.state(coll, f, prev) : new Map(), a = CF.state(coll, f, rec);
        assert.ok(b && a, k + "." + f + ": a new device's copy is described by its entries (before " + !!b + ", after " + !!a + ")");
        a.forEach((x, ik) => { if (x.tomb) return; const y = b.get(ik); if (!y || y.tomb || y.c !== x.c) { assert.ok(H.valid(x.c), "item stamped"); itemLog(k, f, ik).puts.push({ h: x.c, v: x.v }); } });
        b.forEach((y, ik) => { if (y.tomb) return; const x = a.get(ik); if (!x || x.tomb) itemLog(k, f, ik).dels.push(y.c); });
        return;
      }
      const h = rec._clk && rec._clk[f]; if (before[f] === h) return; // the value did not change: no write
      assert.ok(H.valid(h), "stamped " + f); if (!w[f] || h > w[f].h) w[f] = { h, v: rec[f] === undefined ? undefined : clone(rec[f]) };
    });
  }
  const TAGS = ["x0", "x1", "x2", "x3", "x4", "x5"];
  /** A checklist edit: add, remove, edit, tick or move one step (items keep their ids). */
  const stepsEdit = cur => {
    const a = clone(cur || []); const r = R();
    if (!a.length || r < 0.3) a.splice(int(0, a.length), 0, { id: "s" + (++W.n), text: "step-" + W.n, done: false });
    else if (r < 0.5) a.splice(int(0, a.length - 1), 1);
    else if (r < 0.65) a[int(0, a.length - 1)].text = "step-" + (++W.n);
    else if (r < 0.85) { const s = a[int(0, a.length - 1)]; s.done = !s.done; }
    else { const s = a.splice(int(0, a.length - 1), 1)[0]; a.splice(int(0, a.length), 0, s); }
    return a;
  };
  /** A text edit, block by block: add, remove, edit or move a paragraph, now and then a list item, a heading or a block
   * with a ` ^id`, or (rarely) the whole text replaced. */
  const textEdit = cur => {
    const ps = typeof cur === "string" && cur ? cur.split("\n\n") : []; const r = R();
    const fresh = () => { const x = R(); const t = "para-" + (++W.n); return x < 0.1 ? "- item " + t : x < 0.15 ? "## head " + t : x < 0.2 ? t + " ^b" + W.n + "x" : t; };
    if (r < 0.05) return fresh();
    if (!ps.length || r < 0.35) ps.splice(int(0, ps.length), 0, fresh());
    else if (r < 0.5) ps.splice(int(0, ps.length - 1), 1);
    else if (r < 0.85) { const j = int(0, ps.length - 1); ps[j] = ps[j].replace(/( \^[a-z0-9]+)?$/, m => " e" + (++W.n) + m); }
    else { const s = ps.splice(int(0, ps.length - 1), 1)[0]; ps.splice(int(0, ps.length), 0, s); }
    return ps.join("\n\n");
  };
  const value = (coll, f, cur) => {
    if (f === "steps") return stepsEdit(cur);
    if (CF.kindOf(coll, f) === "text") return textEdit(cur);
    if (f === "tags") { const t = new Set(cur || []); const x = pick(TAGS); if (t.has(x)) t.delete(x); else t.add(x); if (R() < 0.3) t.add(pick(TAGS)); return [...t]; } // an add-wins set
    if (R() < 0.08 && !FAM(coll, f)) return undefined; // a removed field (family fields keep theirs: the oracle follows items)
    if (f === "priority") return int(0, 3);
    return f + "-" + (++W.n);
  };
  W.edit = D => D.run(() => {
    const coll = pick(COLLS); const ids = Object.keys(D.Store.all(coll)); const r = R();
    if (r < 0.12 || !ids.length) { // create
      const id = coll[0] + (++W.n) + D.name; const rec = { id, createdAt: D.now() };
      FIELDS[coll].slice(0, 2).forEach(f => { rec[f] = f + "-" + (++W.n); });
      D.Store.put(coll, rec); W.stats.edits++;
      noteWrite(D, coll, rec, Object.keys(rec).filter(f => !SM.CLOCK_SKIP[f]), null);
      return;
    }
    const id = pick(ids); const rec = D.Store.get(coll, id);
    if (r < 0.17) { if (!rec.deletedAt) { rec.deletedAt = D.now(); D.Store.put(coll, rec); W.tainted.add(key(coll, id)); } return; } // trash
    if (r < 0.2) { if (rec.deletedAt) { delete rec.deletedAt; D.Store.put(coll, rec); W.tainted.add(key(coll, id)); } return; } // restore
    if (r < 0.23) { D.Store.delete(coll, { id, deletedAt: D.now() }); W.tainted.add(key(coll, id)); return; } // purge
    if (rec.deletedAt) return;
    const fs = R() < 0.25 ? [pick(FIELDS[coll]), pick(FIELDS[coll])] : [pick(FIELDS[coll])];
    const prev = clone(rec);
    fs.forEach(f => { const v = value(coll, f, rec[f]); if (v === undefined) delete rec[f]; else rec[f] = v; });
    D.Store.put(coll, rec); W.stats.edits++;
    noteWrite(D, coll, rec, [...new Set(fs)], prev);
  });
  const state = D => ({ tasks: D.Store.all("tasks"), projects: D.Store.all("projects"), pages: D.Store.all("pages"), settings: D.S.settings });
  function build(D) { const r = D.lib.buildSnapshotFrom(state(D), D.m, D.now()); Object.assign(D.m, r.meta); return r.snapshot; }
  function apply(D, merged, base) {
    const plan = D.lib.planApply(state(D), merged, { base });
    const ops = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => {
      plan[p].forEach(rec => ops.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => ops.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } }));
    });
    D.Store.applyRemote(ops);
    Object.assign(D.m, D.lib.trackAfterApply(D.m, merged));
  }
  /** One sync. mode: "server" (the server merges), "e2e" (pull, merge here, write back), "file" (merge every device's file). */
  W.sync = (D, mode, inflight) => D.run(() => {
    W.stats.syncs++;
    const local = build(D); let merged;
    if (mode === "server") { merged = serverMerge(clone(W.srv), clone(local), W.T); W.srv = clone(merged); }
    else if (mode === "e2e") { merged = D.lib.mergeSnapshots(clone(local), clone(W.srv), { now: D.now() }).snapshot; W.srv = clone(merged); }
    else { merged = clone(local); Object.keys(W.files).sort().forEach(n => { merged = D.lib.mergeSnapshots(merged, clone(W.files[n]), { now: D.now() }).snapshot; }); W.files[D.name] = clone(merged); }
    if (inflight) W.edit(D); // an edit while the sync is in flight: planApply keeps it (base)
    apply(D, merged, local);
    if (D.ops && !inflight) D.crdt.oplog.compact(D.crdt.oplog.mark());
  });
  W.records = D => { const o = {}; COLLS.forEach(c => { o[c] = clone(D.Store.all(c)); }); return o; };
  W.srvRecords = () => ({ tasks: W.srv.tasks, projects: W.srv.projects, pages: W.srv.pages });
  return W;
}

/** The oracle (no lost edit; items and blocks kept iff no removal saw their newest version): the number of values checked. */
function checkOracle(W, seed) {
  let checked = 0;
  const fin = W.records(W.devices[0]);
  for (const [k, w] of W.writes) {
    if (W.tainted.has(k)) continue; const [c, id] = k.split("/"); const rec = fin[c][id];
    assert.ok(rec, `seed ${seed}: ${k} exists`);
    for (const f of Object.keys(w)) { assert.strictEqual(stable(rec[f]), stable(w[f].v), `seed ${seed}: ${k}.${f} = its newest write (no lost edit)`); checked++; }
  }
  // items and blocks: kept iff no removal saw their newest version (add-wins), with that version's content
  for (const [kf, items] of W.items) {
    const [k, f] = kf.split("|"); if (W.tainted.has(k)) continue; const [c, id] = k.split("/"); const rec = fin[c][id];
    assert.ok(rec, `seed ${seed}: ${k} exists`); const st = CF.state(c, f, rec); assert.ok(st, `seed ${seed}: ${k}.${f} is described at the end`);
    items.forEach((l, ik) => {
      if (!l.puts.length) return;
      const P = l.puts.reduce((m, p) => (p.h > m.h ? p : m)); const want = l.dels.every(s => s < P.h); const got = st.get(ik);
      assert.strictEqual(!!got && !got.tomb, want, `seed ${seed}: ${k}.${f} item ${ik} ${want ? "kept (a concurrent add or edit wins)" : "removed"}`);
      if (want) assert.strictEqual(got.v, P.v, `seed ${seed}: ${k}.${f} item ${ik} = its newest version`);
      checked++;
    });
  }
  return checked;
}

/** Run one seeded world; returns its stats. modes: transports to choose from per device kind. */
function run(seed, kinds, modes, checkLost) {
  const W = World(seed, kinds);
  for (let s = 0; s < STEPS; s++) {
    W.T += W.int(1, 4000);
    const D = W.pick(W.devices);
    if (W.R() < 0.22) W.sync(D, W.pick(modes(D)), W.R() < 0.15); else W.edit(D);
  }
  // quiescence: everyone syncs until nothing changes (bounded)
  const finalMode = D => (modes(D).includes("file") ? "file" : "server");
  let rounds = 0, prev = null;
  for (; rounds < 8; rounds++) {
    for (const D of W.devices) { W.T += 1000; W.sync(D, finalMode(D), false); }
    const sig = stable(W.devices.map(W.records));
    if (sig === prev) break; prev = sig;
  }
  const first = stable(W.records(W.devices[0]));
  W.devices.forEach((D, i) => { if (stable(W.records(D)) !== first) { const a = W.records(W.devices[0]), b = W.records(D); for (const c of COLLS) for (const id of new Set([...Object.keys(a[c]), ...Object.keys(b[c])])) if (stable(a[c][id]) !== stable(b[c][id])) console.log("  differs", c, id, "\n   dev0:", stable(a[c][id]), "\n   dev" + i + ":", stable(b[c][id])); } assert.strictEqual(stable(W.records(D)), first, `seed ${seed}: ${D.name}${D.old ? " (old)" : ""} converged with dev0`); });
  if (!kinds.every(k => k === "file")) {
    const usesServer = W.devices.some(D => !modes(D).includes("file"));
    if (usesServer) assert.strictEqual(stable(W.srvRecords()), first, `seed ${seed}: the server converged`);
  }
  const checked = checkLost ? checkOracle(W, seed) : 0;
  return { rounds, checked, edits: W.stats.edits, syncs: W.stats.syncs };
}

let n = 0; const total = { checked: 0, edits: 0, syncs: 0 };
/* Required by another test (app/test/p2p-converge.test.js uses World, checkOracle and the delta devices): no scenario runs. */
const MAIN = require.main === module;
const ok = (name, fn) => { if (!MAIN) return; const t0 = realNow(); fn(); n++; console.log(`  ok - ${name} (${realNow() - t0} ms)`); };
const scenario = (kinds, modes, checkLost, base) => { for (let s = 0; s < SEEDS; s++) { const r = run(base + s, kinds, modes, checkLost); total.checked += r.checked; total.edits += r.edits; total.syncs += r.syncs; assert.ok(r.rounds < 8, "settles"); } };

ok(`CC-01 3 devices with clocks + the server (server merge and client-side merge, in-flight edits): converge, no lost edit [${SEEDS} seeds × ${STEPS} steps]`, () =>
  scenario(["new", "new", "new"], () => ["server", "server", "e2e"], true, 1000));
ok("CC-02 2 devices with clocks + 1 old-format device, server sync: converge; no lost edit on records only new devices wrote", () =>
  scenario(["new", "new", "old"], () => ["server"], true, 2000));
ok("CC-03 file sync (every device merges every file) with an old-format device: converge; no lost edit on records only new devices wrote", () =>
  scenario(["new", "old", "new"], () => ["file"], true, 3000));
ok("CC-04 everything mixed: old devices also merge themselves (encrypted-style server sync): still converge", () =>
  scenario(["old", "new", "old"], D => (D.old ? ["server", "e2e"] : ["server", "e2e"]), false, 4000));
ok("CC-05 old-format devices only (the pre-CRDT world) still converge with the new server merge", () =>
  scenario(["old", "old", "old"], () => ["server", "e2e"], false, 5000));
ok("CC-06 merge laws on random record pairs: symmetric, idempotent, absorbing", () => {
  const R = rng(77); const W = World(77, ["new", "new"]);
  for (let i = 0; i < 400; i++) { W.T += 500; W.edit(W.pick(W.devices)); if (R() < 0.3) W.sync(W.pick(W.devices), "server", false); }
  const A = W.records(W.devices[0]), B = W.records(W.devices[1]); let pairs = 0;
  for (const c of COLLS) for (const id of Object.keys(A[c])) {
    const x = A[c][id], y = B[c][id]; if (!y) continue; pairs++;
    const m1 = SM.pickRecord(x, y, c), m2 = SM.pickRecord(y, x, c);
    assert.strictEqual(stable(m1), stable(m2), "symmetric " + id);
    assert.strictEqual(stable(SM.pickRecord(m1, m1, c)), stable(m1), "idempotent");
    assert.strictEqual(stable(SM.pickRecord(m1, x, c)), stable(m1), "absorbs x"); assert.strictEqual(stable(SM.pickRecord(m1, y, c)), stable(m1), "absorbs y");
  }
  assert.ok(pairs > 10, "pairs checked: " + pairs);
});

/* Fixed cases, minimised from seeds that failed at larger seed counts. Each device holds its own copy of one record and
   the group syncs in turn until nothing changes (bounded): "server" (the server merges, the device takes the result) or
   "file" (each device merges every device's file with its own lib and writes its file). Old-format devices merge with the
   frozen pre-CRDT code. */
const sec = 1000, clockAt = ms => H.encode(ms, 0, "n1");
const snapOf = (coll, r) => Object.assign(emptySnap(), { [coll]: r ? { [r.id]: clone(r) } : {} });
function settle(coll, copies, mode) {
  const id = copies[0].rec.id; let srv = snapOf(coll, null); const files = {}; const now = T0 + 120 * sec;
  for (let round = 0; round < 10; round++) {
    const before = stable(copies.map(c => c.rec));
    copies.forEach((c, i) => {
      if (mode === "server") { srv = serverMerge(clone(srv), snapOf(coll, c.rec), now); c.rec = clone(srv[coll][id]); return; }
      let m = snapOf(coll, c.rec); Object.keys(files).sort().forEach(f => { m = c.lib.mergeSnapshots(m, clone(files[f]), { now }).snapshot; });
      files[i] = clone(m); c.rec = clone(m[coll][id]);
    });
    if (stable(copies.map(c => c.rec)) === before && copies.every(c => stable(c.rec) === stable(copies[0].rec))) return copies[0].rec;
  }
  assert.fail(coll + " " + id + " never settled: " + copies.map(c => stable(c.rec)).join(" | "));
}
const same = (a, b) => stable(a) === stable(b);
ok("CC-07 (CC-04 seed 4158) edit, trash, restore: a restore newer than the trash wins, so the delete window is not cyclic", () => {
  // a new device writes the task (clocks), edits a field at 10 s; an old device trashes the first version at 20 s and
  // restores it at 30 s; another old device still holds the trashed copy (its clocks are stale: "@" = the version it trashed)
  const base = { id: "t1", title: "T", createdAt: T0, updatedAt: T0, _clk: { "@": T0, title: clockAt(T0) } };
  const edit = Object.assign(clone(base), { due: "d", updatedAt: T0 + 10 * sec, _clk: { "@": T0 + 10 * sec, title: clockAt(T0), due: clockAt(T0 + 10 * sec) } });
  const trash = Object.assign(clone(base), { deletedAt: T0 + 20 * sec, updatedAt: T0 + 20 * sec });
  const restore = Object.assign(clone(base), { updatedAt: T0 + 30 * sec });
  // the rule before: each copy beats the next (the edit survives the trash as a concurrent edit, the restore is newer than
  // the edit, the trash beats the restore as an unchanged copy), so no server order settled
  assert.ok(same(OLD.pick(edit, trash), edit) && same(OLD.pick(restore, edit), restore) && same(OLD.pick(trash, restore), trash), "the pre-CRDT rule is cyclic here");
  assert.ok(same(SM.pick(trash, restore), restore), "a restore newer than the trash and than the version it trashed wins");
  const kept = SM.pick(edit, trash);
  assert.ok(!kept.deletedAt && kept.due === "d", "an edit newer than the trashed version, inside the window, still survives the trash");
  const r = settle("tasks", [{ lib: OLD, rec: trash }, { lib: SM, rec: edit }, { lib: OLD, rec: restore }], "server");
  assert.ok(same(r, restore), "everyone ends with the restored task");
});
ok("CC-08 (CC-03 seed 3545) an older client re-adds a tag its stale clocks hold a tombstone for: file sync settles", () => {
  // a new device tags a task x2 and x0, then removes x2 (a tombstone in its clocks); an old device adds x2 back: its copy
  // keeps the clocks, stale, tombstone included. The merge used to drop that tombstone (R5-01) from the stale clocks too,
  // so the old device's copy and the rewritten one differed only in _clk at the same updatedAt: the old device kept its
  // own by the content order and every new device rewrote it again, for ever
  const o = { newId: () => "q1", now: T0 };
  const rec = { id: "t3", title: "T", tags: ["x2", "x0"], createdAt: T0, updatedAt: T0 }; const clk = { "@": T0, title: clockAt(T0), tags: clockAt(T0) };
  CF.stamp("tasks", "tags", undefined, rec, clk, clockAt(T0), o);
  const prev = clone(rec.tags); rec.tags = ["x0"]; rec.updatedAt = T0 + 10 * sec; clk.tags = clockAt(T0 + 10 * sec);
  CF.stamp("tasks", "tags", prev, rec, clk, clockAt(T0 + 10 * sec), o);
  clk.due = clockAt(T0 + 10 * sec); rec.due = "d"; clk["@"] = rec.updatedAt; rec._clk = clk;
  const readd = Object.assign(clone(rec), { tags: ["x0", "x2"], updatedAt: T0 + 20 * sec });
  assert.strictEqual(CF.contradictions("tasks", readd, readd._clk).size, 1, "the old device's stale clocks hold a tombstone for x2");
  const keep = SM.clampFuture({ tasks: { t3: readd } }, T0).tasks.t3;
  assert.strictEqual(keep, readd, "stale clocks are left as the older client wrote them");
  for (const order of [[0, 1], [1, 0]]) {
    const copies = [{ lib: SM, rec }, { lib: OLD, rec: readd }];
    const r = settle("tasks", order.map(i => ({ lib: copies[i].lib, rec: clone(copies[i].rec) })), "file");
    assert.deepStrictEqual(r.tags, ["x0", "x2"], "the re-added tag stays");
  }
  // current clocks still lose a contradicting tombstone (R5-01)
  const forged = Object.assign(clone(rec), { tags: ["x0", "x2"] }); assert.strictEqual(CF.contradictions("tasks", forged, forged._clk).size, 1);
  assert.strictEqual(CF.contradictions("tasks", forged, SM.clampFuture({ tasks: { t3: forged } }, T0).tasks.t3._clk).size, 0, "dropped from current clocks");
});
ok("CC-09 (CC-04 seed 4523) a trash made from a version written with a fast clock beats it and every older live copy", () => {
  // an old device edits an unclocked task at 1 s; a new device whose clock runs ahead writes a version at 6 s; an old
  // device whose clock runs behind trashes that version at 0 s (keeping its clocks: "@" = 6 s)
  const v0 = { id: "t2", title: "T", createdAt: T0 - 60 * sec, updatedAt: T0 - 60 * sec };
  const older = Object.assign(clone(v0), { due: "d", updatedAt: T0 + 1 * sec });
  const fast = Object.assign(clone(v0), { title: "T2", updatedAt: T0 + 6 * sec, _clk: { "@": T0 + 6 * sec, title: clockAt(T0 + 6 * sec) } });
  const trash = Object.assign(clone(fast), { deletedAt: T0, updatedAt: T0 });
  assert.ok(same(OLD.pick(fast, older), fast) && same(OLD.pick(older, trash), older) && same(OLD.pick(trash, fast), trash), "the pre-CRDT rule is cyclic here");
  const del = x => !!x.deletedAt && x.title === "T2";
  assert.ok(del(SM.pick(older, trash)), "a live copy not newer than the trashed version loses to the trash");
  assert.ok(del(SM.pick(fast, trash)), "the trashed version itself loses (as before)");
  const r = settle("tasks", [{ lib: OLD, rec: older }, { lib: SM, rec: fast }, { lib: OLD, rec: trash }], "server");
  assert.ok(del(r), "everyone ends with the trashed task");
  // copies without clocks keep the rule as it was (older clients merge them themselves)
  const bare = Object.assign(clone(trash)); delete bare._clk;
  assert.ok(same(SM.pick(older, bare), OLD.pick(older, bare)), "no clocks: the rule of before");
});
ok("CC-10 (CC-02 seed 5200) an edit on a device whose clock is behind the record's creation still beats the version it edits", () => {
  // an old device with a fast clock creates a task at +30 s; a new device at 0 s edits it, another at -40 s trashes it.
  // Every copy's operation time was the createdAt (+30 s): the created copy beat the edit by the content order, the edit
  // beat the trash (a concurrent edit inside the window), the trash beat the created copy (unchanged): a circle
  const W = World(5200, ["old", "new", "new"]); const [O, N1, N2] = W.devices;
  O.skew = 30 * sec; N1.skew = 0; N2.skew = -40 * sec; W.T = T0;
  const created = O.run(() => { const r = { id: "t4", title: "T", createdAt: O.now() }; O.Store.put("tasks", r); return clone(O.Store.get("tasks", "t4")); });
  [N1, N2].forEach(D => D.Store.applyRemote([{ coll: "tasks", rec: clone(created) }]));
  const edited = N1.run(() => { const r = N1.Store.get("tasks", "t4"); r.due = "d"; N1.Store.put("tasks", r); return clone(N1.Store.get("tasks", "t4")); });
  const trashed = N2.run(() => { const r = N2.Store.get("tasks", "t4"); r.deletedAt = N2.now(); N2.Store.put("tasks", r); return clone(N2.Store.get("tasks", "t4")); });
  assert.ok(edited.updatedAt > created.createdAt && edited._clk["@"] === edited.updatedAt, "the edit's updatedAt is past the version it edits (and \"@\" follows)");
  assert.ok(same(SM.pick(edited, created), edited) && same(OLD.pick(edited, created), edited), "so every client prefers the edit to the created copy");
  const r = settle("tasks", [{ lib: SM, rec: trashed }, { lib: SM, rec: edited }, { lib: OLD, rec: created }], "server");
  assert.ok(same(r, edited), "everyone ends with the edit (a concurrent edit inside the window survives the trash)");
});
ok("CC-11 (CC-05 seed 9432) a delete-window decision against time makes the winner the newest operation: old devices settle", () => {
  // old devices only: a page created at +30 s (fast clock), edited at -77 s (its operation time is the createdAt),
  // trashed at +59 s. Before: the created copy beat the edit (equal times, content order), the edit beat the trash (a
  // concurrent edit inside the window), the trash beat the created copy (unchanged): a circle under the server's merge
  const created = { id: "p9", title: "T", body: "b", createdAt: T0 + 30 * sec, updatedAt: T0 + 30 * sec };
  const edited = Object.assign(clone(created), { icon: "i", updatedAt: T0 - 77 * sec });
  const trashed = Object.assign(clone(created), { deletedAt: T0 + 59 * sec, updatedAt: T0 + 59 * sec });
  assert.ok(same(OLD.pick(created, edited), created) && same(OLD.pick(edited, trashed), edited) && same(OLD.pick(trashed, created), trashed), "the pre-CRDT rule is cyclic here");
  const w = SM.pickRecord(edited, trashed, "pages");
  assert.ok(!w.deletedAt && w.icon === "i" && w.updatedAt === T0 + 59 * sec + 1, "the edit survives the trash, 1 ms past it");
  assert.ok(same(OLD.pick(w, created), w) && same(OLD.pick(w, trashed), w) && same(OLD.pick(w, edited), w), "older clients prefer it to every copy");
  assert.ok(same(SM.pickRecord(w, trashed, "pages"), w) && same(SM.pickRecord(trashed, w, "pages"), w), "merging it again with the trash changes nothing");
  const r = settle("pages", [{ lib: OLD, rec: trashed }, { lib: OLD, rec: edited }, { lib: OLD, rec: created }], "server");
  assert.ok(same(r, w), "everyone ends with the edit");
});
/* The "resurrect" bug (CONTRACT.md "Per-field clocks", Deletes; test/resurrect-sync.smoke.js in the browser): a device with
   clocks stamped its own trash ("@" moved; activity / focused / trashedWith got clocks), so its deleted copy never matched
   the live copy it was made from and the window rule took that copy for a concurrent edit: a record edited less than 30 s
   before it was trashed came back live at the next sync. Property, over random worlds (2 devices with clocks and an
   old-format one; server, encrypted-style or file sync; clocks skewed by up to ±10 s): after a random history and
   everyone synced, a device edits a record (or not), syncs, trashes it 0-29 s later (the trash's own fields too) and
   everyone syncs until nothing changes: the record is trashed on every device and the server, unless another device edited
   it after the trashing device's last sync (a genuine concurrent edit inside the window): then it is live everywhere with
   that edit. */
ok(`RES-C1 a trash made after a sync is never undone by the next sync; a concurrent edit inside the window still survives it [${SEEDS} seeds × 2]`, () => {
  for (let s = 0; s < SEEDS; s++) for (const concurrent of [false, true]) {
    const seed = 12000 + s; const W = World(seed, ["new", "new", "old"]); const [X, Y] = W.devices;
    W.devices.forEach(D => { D.skew = W.int(-10 * sec, 10 * sec); });
    const mode = W.pick(["server", "e2e", "file"]); const settleAll = () => { for (let i = 0; i < 4; i++) for (const D of W.devices) { W.T += 1000; W.sync(D, mode, false); } };
    for (let i = 0; i < 60; i++) { W.T += W.int(1, 4000); const D = W.pick(W.devices); if (W.R() < 0.25) W.sync(D, mode, false); else W.edit(D); }
    settleAll();
    const coll = W.pick(COLLS); const ids = Object.keys(X.Store.all(coll)).filter(id => !X.Store.get(coll, id).deletedAt);
    const id = ids.length ? W.pick(ids) : X.run(() => { const r = { id: coll[0] + "z" + seed, createdAt: X.now(), [FIELDS[coll][0]]: "fresh" }; X.Store.put(coll, r); return r.id; });
    if (W.R() < 0.6) X.run(() => { const r = X.Store.get(coll, id); r[FIELDS[coll][0]] = "last-" + seed; X.Store.put(coll, r); });
    W.T += W.int(1, 3000); W.sync(X, mode, false);
    if (concurrent) { W.T += W.int(500, 4000); Y.run(() => { const r = Y.Store.get(coll, id); r[FIELDS[coll][1]] = "concurrent-" + seed; Y.Store.put(coll, r); }); W.sync(Y, mode, false); }
    W.T += W.int(0, concurrent ? 4000 : 29000);
    X.run(() => { const r = X.Store.get(coll, id); r.deletedAt = X.now(); if (coll === "tasks") { r.focused = false; r.activity = (r.activity || []).concat([{ at: X.now(), field: "deleted", to: true }]); } if (coll === "projects") r.trashedWith = id; X.Store.put(coll, r); });
    settleAll();
    const where = `seed ${seed} (${mode}, ${coll} ${id}${concurrent ? ", concurrent edit" : ""})`;
    const copies = W.devices.map(D => D.Store.get(coll, id)).concat(mode === "file" ? [] : [W.srv[coll][id]]);
    copies.forEach((r, i) => {
      assert.ok(r, `${where}: copy ${i} exists`);
      if (concurrent) assert.ok(!r.deletedAt && r[FIELDS[coll][1]] === "concurrent-" + seed, `${where}: copy ${i} live with the concurrent edit`);
      else assert.ok(r.deletedAt, `${where}: copy ${i} stays trashed`);
    });
  }
});
/* ---------- delta sync (CONTRACT.md "Delta sync"): the same random worlds through the real server code ----------
   The sync server's service (server/src/service.js: the delta log, POST /v1/delta, the snapshot PUT / GET, the encrypted
   relay) runs in this process on a temporary directory, with the world's clock. Devices sync by delta (js/sync/sync-delta.js:
   op log, push, apply, fallbacks, digests), by the snapshot exchange (old-format devices, and new devices now and then), or
   encrypted (sealed batches; older encrypted clients through runServerSync). The transport now and then delivers a request
   twice (idempotence), loses an answer the server applied (the device resends), and edits arrive while a sync is in flight;
   the encrypted relay's batches of different devices come in shuffled order. The server's log is small (truncation), the
   server restarts (caches lost) and loses its log (a new epoch), and devices go stale. After the random phase everyone
   syncs until nothing changes; every device (and the plain server) holds the same records, and the oracle above holds:
   no lost edit, items and blocks kept iff no removal saw their newest version. */
const DSN = require("../js/sync/sync-delta.js");
const TSY = require("../js/sync/sync.js");
const SRVDIR = path.join(__dirname, "..", "..", "server");
const HAS_SRV = !!SRV && fs.existsSync(path.join(SRVDIR, "src", "delta.js")) && fs.existsSync(path.join(SRVDIR, "vendor", "sync-delta.js"));
const DSEEDS = +(process.argv[4] || Math.max(4, Math.round(SEEDS / 4)));
const DTOKEN = "converge-delta-token-0123456789abcdef";
const DNS = require("node:crypto").createHash("sha256").update(DTOKEN).digest("hex");
const ESALT = "Y29udmVyZ2Utc2FsdC0xMjM0";
let EKEY = null;
function realServer(W, env) {
  const { Store: SrvStore } = require(path.join(SRVDIR, "src", "store.js")); const { createService } = require(path.join(SRVDIR, "src", "service.js")); const { loadConfig } = require(path.join(SRVDIR, "src", "config.js"));
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "cc-delta-"));
  const config = loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: DTOKEN, TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_MAX_MERGE_ITEMS: "0" }, env, process.env.CC_ENV ? JSON.parse(process.env.CC_ENV) : {}));
  const make = () => createService(new SrvStore(dir, {}), config, () => new Date(W.T));
  const S = { svc: make(), restarts: 0, drops: 0 };
  S.restart = () => { S.svc = make(); S.restarts++; };
  S.dropLog = () => { fs.rmSync(path.join(dir, DNS, "delta.json"), { force: true }); S.drops++; };
  S.close = () => fs.rmSync(dir, { recursive: true, force: true });
  return S;
}
const asHttp = e => (e && e.status ? { status: e.status, body: e.extra || {} } : e);
/** Give a world's devices delta sync against srv (opts: dup / loss / inflight probabilities, enc). */
function deltaDevices(W, srv, opts) {
  const st = D => ({ tasks: D.Store.all("tasks"), projects: D.Store.all("projects"), pages: D.Store.all("pages"), settings: D.S.settings });
  const build = D => { const r = D.lib.buildSnapshotFrom(st(D), D.m, D.now()); Object.assign(D.m, r.meta); return r.snapshot; };
  const apply = (D, merged, base) => {
    const plan = D.lib.planApply(st(D), merged, { base }); const ops = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => ops.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => ops.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
    D.Store.applyRemote(ops); Object.assign(D.m, D.lib.trackAfterApply(D.m, merged));
  };
  const encClient = {
    pull: async () => { const g = await srv.svc.getData(DNS); return { snapshot: clone(g.snapshot), etag: g.etag }; },
    push: async (body, o = {}) => { const q = new URLSearchParams(o.query || ""); try { return await srv.svc.putData(DNS, clone(body), { ifMatch: o.ifMatch || null, deltaVector: q.get("vector"), deltaAck: q.get("delta"), deltaKey: q.get("dk") }); } catch (e) { throw asHttp(e); } },
  };
  W.devices.forEach(D => {
    D.meta.all = () => Object.assign({}, D.m);
    if (opts.enc) { D.ring = TSY.Keyring({ on: true, salt: ESALT, iterations: TSY.ENC_ITER }); D.ring.setKey(ESALT, EKEY); }
    D.snapSync = async ack => { // the plain snapshot exchange (an old client: no ack)
      const local = build(D);
      let put; try { put = await srv.svc.putData(DNS, clone(local), ack != null ? { deltaAck: D.crdt.node + ":" + ack, deltaKey: DSN.nodeKey(D.meta, D.crdt.node) } : {}); } catch (e) { throw asHttp(e); }
      const merged = put.upToDate ? local : Object.assign({ projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, clone((await srv.svc.getData(DNS)).snapshot));
      apply(D, merged, local);
      if (D.crdt) await D.crdt.oplog.compact(D.crdt.oplog.mark());
      return { delta: put.delta || null };
    };
    D.encSnap = async o => { const local = build(D); const r = await TSY.runEncSnapshot({ client: encClient, local, vector: o.vector, claim: o.claim, force: o.force, node: o.node, key: o.key, codec: D.ring, now: D.now() }); apply(D, r.merged, local); await D.crdt.oplog.compact(D.crdt.oplog.mark()); return r; };
    D.oldEnc = async () => { const local = build(D); const r = await TSY.runServerSync({ client: encClient, local, codec: D.ring, now: D.now() }); apply(D, r.merged, local); if (D.crdt) await D.crdt.oplog.compact(D.crdt.oplog.mark()); };
    if (D.old) return;
    D.engine = DSN.create(D.engineEnv = { store: D.Store, oplog: D.crdt.oplog, meta: D.meta, node: D.crdt.node, key: "srv", now: D.now, codec: opts.enc ? D.ring : null,
      request: async body => {
        const call = () => srv.svc.delta(DNS, clone(body), { canWrite: true });
        let json;
        const noisy = !W.quiet; // the transport misbehaves only in the random phase (the quiescence check needs answers)
        try { json = await call(); if (noisy && W.R() < (opts.dup || 0)) json = await call(); } catch (e) { throw asHttp(e); } // delivered twice: the second answer is used
        if (noisy && W.R() < (opts.loss || 0)) throw { status: 0, message: "the answer was lost" };
        json = clone(json);
        if (json.batches && json.batches.length > 1 && W.R() < 0.5) { // batches of different devices in another order (each device's own order kept)
          const per = new Map(); json.batches.forEach(b => { if (!per.has(b.node)) per.set(b.node, []); per.get(b.node).push(b); });
          const out = []; while (per.size) { const ks = [...per.keys()]; const k = ks[Math.floor(W.R() * ks.length)]; out.push(per.get(k).shift()); if (!per.get(k).length) per.delete(k); }
          json.batches = out;
        }
        if (noisy && W.R() < (opts.inflight || 0)) { W.edit(D); Date.now = D.now; } // an edit while the answer is on its way
        return { json, bytes: JSON.stringify(json).length, sent: JSON.stringify(body).length };
      },
      applyRemote: o => D.Store.applyRemote(o), snapshot: ack => (opts.enc ? D.oldEnc() : D.snapSync(ack)), encSnapshot: o => D.encSnap(o),
      settings: () => D.S.settings, skip: () => [], enabled: () => D.crdt.enabled() });
  });
  W.deltaSync = async (D, mode) => {
    W.stats.syncs++; Date.now = D.now;
    try {
      if (mode === "snap") await D.snapSync(null);
      else if (mode === "esnap") await D.oldEnc();
      else { try { const r = await D.engine.sync(); W.stats.delta = (W.stats.delta || 0) + 1; if (r.fallback) { W.stats.fb = W.stats.fb || {}; W.stats.fb[r.fallback] = (W.stats.fb[r.fallback] || 0) + 1; } } catch (e) { if (!(e && e.status === 0)) throw e; W.stats.lost = (W.stats.lost || 0) + 1; } }
    } finally { Date.now = realNow; }
  };
}
/** One seeded world over the real server. opts: env (server config), modes(D), enc, dup, loss, inflight, restarts, checkLost. */
async function runDelta(seed, kinds, opts) {
  const W = World(seed, kinds); const srv = realServer(W, opts.env || {});
  try {
    deltaDevices(W, srv, opts);
    for (let s = 0; s < STEPS; s++) {
      W.T += W.int(1, opts.gap || 4000);
      if (opts.restarts && W.R() < 0.01) srv.restart();
      if (opts.restarts && W.R() < 0.004) srv.dropLog();
      const D = W.pick(opts.active ? W.devices.filter(opts.active) : W.devices) || W.pick(W.devices);
      if (W.R() < 0.22) await W.deltaSync(D, W.pick(opts.modes(D))); else W.edit(D);
    }
    const finalMode = D => opts.final(D);
    let rounds = 0, prev = null; W.quiet = true;
    for (; rounds < 10; rounds++) {
      for (const D of W.devices) { W.T += 1000; await W.deltaSync(D, finalMode(D)); }
      const sig = stable(W.devices.map(W.records));
      if (sig === prev) break; prev = sig;
    }
    const first = stable(W.records(W.devices[0]));
    W.devices.forEach((D, i) => { if (stable(W.records(D)) !== first) { const a = W.records(W.devices[0]), b = W.records(D); for (const c of COLLS) for (const id of new Set([...Object.keys(a[c]), ...Object.keys(b[c])])) if (stable(a[c][id]) !== stable(b[c][id])) console.log("  differs", c, id, "\n   dev0:", stable(a[c][id]), "\n   dev" + i + ":", stable(b[c][id])); } assert.strictEqual(stable(W.records(D)), first, `seed ${seed}: ${D.name}${D.old ? " (old)" : ""} converged with dev0`); });
    if (!opts.enc) { const g = (await srv.svc.getData(DNS)).snapshot; assert.strictEqual(stable({ tasks: g.tasks || {}, projects: g.projects || {}, pages: g.pages || {} }), first, `seed ${seed}: the server converged`); }
    assert.ok(rounds < 10, `seed ${seed}: settles`);
    const checked = opts.checkLost ? checkOracle(W, seed) : 0;
    return { checked, edits: W.stats.edits, syncs: W.stats.syncs, delta: W.stats.delta || 0, lost: W.stats.lost || 0, restarts: srv.restarts, drops: srv.drops, fb: W.stats.fb || {} };
  } finally { srv.close(); }
}
/* CC-17 (shared spaces, step S3; CONTRACT.md "Shared spaces"): two users with two devices each. Every device has its personal
   library (its user's own server namespace) and one shared space (a namespace of its own) as the workspace SPWS: records
   of the space carry workspaceId SPWS, are stamped under the device's space node and logged with `ws` (js/sync/crdt.js
   spaceOf), and sync through a second delta engine (js/sync/sync-delta.js create({ws})); the personal engine sees only the
   other records (keep). The device rules of js/spaces/spaces.js are the harness's: a space apply gives every record the space's
   workspace and leaves a record of another workspace with the same id alone; a personal apply with the space's workspaceId
   drops it. Hostile servers try both directions: the personal server's copy gains a record claiming SPWS, the space's copy a
   record claiming the personal workspace. Oracle after quiescence: both users' devices hold the same space records as the
   space's server; each user's two devices hold the same personal records as their server; no personal id ever reaches the
   space namespace and no space id ever reaches a personal namespace (records and tombstones), and a user's devices never
   hold the other user's personal records. */
const SPWS = "spCC17space0000000000000";
const CONTENT = (() => { try { return { ctx: require(path.join(SRVDIR, "src", "security.js")).requestContext, make: require(path.join(SRVDIR, "src", "space-content.js")).createContentCheck }; } catch (e) { return null; } })();
function spacesWorld(seed) {
  const W = World(seed, ["new", "new", "new", "new"]);
  const tokens = ["cc17-user-a-0123456789abcdef", "cc17-user-b-0123456789abcdef"];
  const sha = s => require("node:crypto").createHash("sha256").update(s).digest("hex");
  const PNS = tokens.map(sha), SNS = sha("space:CC17space0000000000000");
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "cc17-"));
  const { Store: SrvStore } = require(path.join(SRVDIR, "src", "store.js")); const { createService } = require(path.join(SRVDIR, "src", "service.js")); const { loadConfig } = require(path.join(SRVDIR, "src", "config.js"));
  const config = loadConfig({ TRELLIS_SYNC_TOKENS: tokens.join(","), TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_MAX_MERGE_ITEMS: "0", TRELLIS_SYNC_DELTA_MAX_ENTRIES: "30" });
  const st = new SrvStore(dir, {}); const svc = createService(st, config, () => new Date(W.T));
  svc.setNsWorkspace(ns => (ns === SNS ? SPWS : null)); // src/spaces.js: every record in the space's namespace is the space's
  const made = { space: new Set(), personal: [new Set(), new Set()] };
  const isSp = r => !!r && r.workspaceId === SPWS;
  W.devices.forEach((D, i) => {
    D.user = i < 2 ? 0 : 1; D.meta.all = () => Object.assign({}, D.m);
    D.crdt.setSpaceOf((c, rec, prev) => ((rec && rec.workspaceId) === SPWS || (prev && prev.includes('"workspaceId":"' + SPWS + '"')) ? SPWS : null));
    let applying = false;
    // js/spaces/spaces.js interceptor: applies keep each side's records on their side
    D.Store.intercept((op, os) => {
      if (op.kind !== "put" || !COLLS.includes(op.coll) || !op.rec || !os.includes("remote")) return;
      const cur = D.Store.get(op.coll, op.rec.id);
      const keepCur = () => { const j = D.Store.committed(op.coll, op.rec.id); if (j === undefined) return; Object.keys(op.rec).forEach(k => { delete op.rec[k]; }); Object.assign(op.rec, JSON.parse(j)); };
      if (applying) { if (cur && cur !== op.rec && !isSp(cur)) keepCur(); else op.rec.workspaceId = SPWS; return; }
      if (cur && cur !== op.rec && isSp(cur)) { keepCur(); return; }
      if (op.rec.workspaceId === SPWS) delete op.rec.workspaceId;
    }, D.Store.PRIO.INTERCEPT - 2);
    const view = keep => { const o = {}; COLLS.forEach(c => { const m = {}; const all = D.Store.all(c); Object.keys(all).forEach(id => { if (keep(all[id])) m[id] = all[id]; }); o[c] = m; }); o.settings = {}; return o; };
    const personalView = () => view(r => !isSp(r)), spaceView = () => view(isSp);
    const applyOps = (plan, sp) => { const ops = []; [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => ops.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => ops.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); }); applySide(ops, sp); };
    const applySide = (ops, sp) => {
      const ok = ops.filter(o => { const cur = D.Store.get(o.coll, o.rec && o.rec.id); return !cur || isSp(cur) === sp; });
      if (!ok.length) return; applying = sp; try { D.Store.applyRemote(ok); } finally { applying = false; }
    };
    const ns = PNS[D.user];
    const wsm = DSN.wsMeta(D.meta, SPWS);
    const http = e => { throw asHttp(e); };
    D.personal = DSN.create({ store: D.Store, oplog: D.crdt.oplog, meta: D.meta, node: D.crdt.node, key: "srv", now: D.now, keep: (c, id) => !isSp(D.Store.get(c, id)),
      request: async body => { let json; try { json = await svc.delta(ns, clone(body), { canWrite: true }); } catch (e) { http(e); } json = clone(json); return { json, bytes: JSON.stringify(json).length, sent: JSON.stringify(body).length }; },
      applyRemote: o => applySide(o, false),
      snapshot: async ack => {
        const r = D.lib.buildSnapshotFrom(personalView(), D.m, D.now()); Object.assign(D.m, r.meta); const local = r.snapshot;
        let put; try { put = await svc.putData(ns, clone(local), ack != null ? { deltaAck: D.crdt.node + ":" + ack, deltaKey: DSN.nodeKey(D.meta, D.crdt.node) } : {}); } catch (e) { http(e); }
        const merged = Object.assign({ projects: {}, pages: {}, tombstones: {} }, clone((await svc.getData(ns)).snapshot));
        applyOps(D.lib.planApply(personalView(), merged, { base: local }), false); Object.assign(D.m, D.lib.trackAfterApply(D.m, merged));
        await D.crdt.oplog.compact(D.crdt.oplog.mark());
        return { delta: put.delta || null };
      },
      settings: () => D.S.settings, skip: () => [], enabled: () => D.crdt.enabled() });
    const snode = D.crdt.wsNode(SPWS);
    // the space's server applies the content rules of plain spaces (S4) to every request of this device as a member: clock
    // ownership (its own space node), createdBy, no settings; a legitimate device must never be refused
    const asMember = fn => (CONTENT ? CONTENT.ctx.run({ content: CONTENT.make({ memberId: "m" + String(i).padStart(16, "0"), nodes: [snode], settingsAllow: [] }) }, fn) : fn());
    D.space = DSN.create({ ws: SPWS, store: D.Store, oplog: D.crdt.oplog, meta: D.meta, node: snode, key: "space", now: D.now,
      request: async body => { let json; try { json = await asMember(() => svc.delta(SNS, clone(body), { canWrite: true })); } catch (e) { if (e && e.status === 403) throw e; http(e); } json = clone(json); return { json, bytes: JSON.stringify(json).length, sent: JSON.stringify(body).length }; },
      applyRemote: o => applySide(o, true),
      snapshot: async ack => {
        const all = wsm.all(); const r = D.lib.buildSnapshotFrom(spaceView(), Object.assign(all, { deviceId: D.m.deviceId }), D.now()); ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits"].forEach(k => wsm.set(k, r.meta[k])); const local = r.snapshot;
        let put; try { put = await asMember(() => svc.putData(SNS, clone(local), ack != null ? { deltaAck: snode + ":" + ack, deltaKey: DSN.nodeKey(wsm, snode) } : {})); } catch (e) { if (e && e.status === 403) throw e; http(e); }
        const merged = Object.assign({ projects: {}, pages: {}, tombstones: {} }, clone((await svc.getData(SNS)).snapshot));
        applyOps(D.lib.planApply(spaceView(), merged, { base: local, skip: SM.SYNC_KEYS.slice() }), true); wsm.set("tombstones", Object.assign({}, merged.tombstones || {}));
        await D.crdt.oplog.compact(D.crdt.oplog.mark(SPWS), SPWS);
        return { delta: put.delta || null };
      },
      settings: () => ({}), skip: () => SM.SYNC_KEYS.slice(), enabled: () => D.crdt.enabled() });
    // a purge of a space record is a tombstone of the space, not of the personal library (js/spaces/spaces.js does the same)
    D.Store.on("change", cs => cs.ops.forEach(op => { if (op.kind === "delete" && (applying || (op.prev && op.prev.includes('"workspaceId":"' + SPWS + '"')))) { const tb = Object.assign({}, wsm.get("tombstones", {}) || {}); tb[op.id] = Math.max(tb[op.id] || 0, (op.rec && op.rec.deletedAt) || D.now()); wsm.set("tombstones", tb); if (D.m.tombstones && D.m.tombstones[op.id]) { const pt = Object.assign({}, D.m.tombstones); delete pt[op.id]; D.m.tombstones = pt; } } }), D.Store.PRIO.PERSIST);
  });
  W.spEdit = D => D.run(() => {
    const coll = W.pick(COLLS); const r = W.R(); const sp = W.R() < 0.5;
    const ids = Object.keys(D.Store.all(coll)).filter(id => isSp(D.Store.get(coll, id)) === sp);
    if (r < 0.15 || !ids.length) {
      const id = (sp ? "s" : "p" + D.user) + coll[0] + (++W.n) + D.name; const rec = { id, createdAt: D.now() };
      FIELDS[coll].slice(0, 2).forEach(f => { rec[f] = f + "-" + (++W.n); }); if (sp) rec.workspaceId = SPWS;
      D.Store.put(coll, rec); (sp ? made.space : made.personal[D.user]).add(id); W.stats.edits++; return;
    }
    const id = W.pick(ids); const rec = D.Store.get(coll, id);
    if (r < 0.2) { D.Store.delete(coll, { id, deletedAt: D.now() }); return; }
    const f = W.pick(FIELDS[coll].filter(x => !FAM(coll, x) || x === "tags")); rec[f] = f === "tags" ? [W.pick(["x0", "x1", "x2"])] : f + "-" + (++W.n);
    D.Store.put(coll, rec); W.stats.edits++;
  });
  W.modes = {};
  W.spSync = async (D, which) => { W.stats.syncs++; Date.now = D.now; try { const r = await (which === "space" ? D.space : D.personal).sync(); const k = which + ":" + (r.fallback || r.mode); W.modes[k] = (W.modes[k] || 0) + 1; } finally { Date.now = realNow; } };
  W.hostile = async () => { // the servers try to move records across: neither may succeed
    const pick = W.pick([0, 1]);
    await svc.mutate(PNS[pick], s => { s.tasks = s.tasks || {}; s.tasks["evilP" + (++W.n)] = { v: 2, id: "evilP" + W.n, title: "claims the space", workspaceId: SPWS, createdAt: W.T, updatedAt: W.T }; made.personal[pick].add("evilP" + W.n); W.evil.add("evilP" + W.n); return {}; });
    // written past the service (as a broken or hostile server would), so only the devices' apply rule keeps it in the space
    await st.update(SNS, cur => { const s = cur.snapshot; s.tasks = s.tasks || {}; s.tasks["evilS" + (++W.n)] = { v: 2, id: "evilS" + W.n, title: "claims the personal library", createdAt: W.T, updatedAt: W.T }; made.space.add("evilS" + W.n); return { snapshot: s }; });
  };
  W.evil = new Set(); W.made = made; W.svc = svc; W.PNS = PNS; W.SNS = SNS; W.isSp = isSp; W.close = () => fs.rmSync(dir, { recursive: true, force: true });
  return W;
}
async function runSpaces(seed) {
  const W = spacesWorld(seed);
  try {
    for (let s = 0; s < STEPS; s++) {
      W.T += W.int(1, 4000);
      const D = W.pick(W.devices); const x = W.R();
      if (x < 0.02) await W.hostile();
      else if (x < 0.25) await W.spSync(D, W.R() < 0.5 ? "space" : "personal"); else W.spEdit(D);
    }
    let prev = null, rounds = 0;
    for (; rounds < 10; rounds++) { for (const D of W.devices) { W.T += 1000; await W.spSync(D, "space"); await W.spSync(D, "personal"); } const sig = stable(W.devices.map(W.records)) + stable(await Promise.all([W.SNS, ...W.PNS].map(async ns => (await W.svc.getData(ns)).snapshot.tasks || {}))); if (sig === prev) break; prev = sig; }
    assert.ok(rounds < 10, `seed ${seed}: settles`);
    const part = (D, sp) => { const o = {}; COLLS.forEach(c => { o[c] = {}; Object.entries(D.Store.all(c)).forEach(([id, r]) => { if (W.isSp(r) === sp) o[c][id] = clone(r); }); }); return o; };
    const srv = async ns => { const g = (await W.svc.getData(ns)).snapshot; return { recs: { tasks: g.tasks || {}, projects: g.projects || {}, pages: g.pages || {} }, tombs: g.tombstones || {} }; };
    const space = await srv(W.SNS); const first = stable(part(W.devices[0], true));
    W.devices.forEach(D => assert.strictEqual(stable(part(D, true)), first, `seed ${seed}: ${D.name} holds the space's records`));
    const diffIds = (a, b) => COLLS.flatMap(c => [...new Set([...Object.keys(a[c]), ...Object.keys(b[c])])].filter(id => stable(a[c][id]) !== stable(b[c][id])).map(id => c + "/" + id + " server " + stable(a[c][id]).slice(0, 300) + " device " + stable(b[c][id]).slice(0, 300)));
    assert.ok(stable(space.recs) === first, `seed ${seed}: the space's server converged: ${diffIds(space.recs, part(W.devices[0], true)).slice(0, 3).join(" | ")}`);
    for (const u of [0, 1]) {
      const [a, b] = W.devices.filter(D => D.user === u); const pa = stable(part(a, false));
      assert.strictEqual(stable(part(b, false)), pa, `seed ${seed}: user ${u}'s devices hold the same personal records`);
      // (a record the personal server claims for the space stays personal on the devices; that server keeps its claim)
      const ps = await srv(W.PNS[u]); const honest = o => { const x = clone(o); COLLS.forEach(c => W.evil.forEach(id => { delete x[c][id]; })); return stable(x); };
      assert.strictEqual(honest(ps.recs), honest(part(a, false)), `seed ${seed}: user ${u}'s server converged`);
      W.evil.forEach(id => [a, b].forEach(D => { const r = COLLS.map(c => D.Store.get(c, id)).find(Boolean); assert.ok(!r || !W.isSp(r), `seed ${seed}: ${D.name} keeps ${id} out of the space`); }));
      const ids = new Set(COLLS.flatMap(c => Object.keys(ps.recs[c])).concat(Object.keys(ps.tombs)));
      W.made.space.forEach(id => assert.ok(!ids.has(id), `seed ${seed}: space record ${id} never reaches user ${u}'s personal server` + " " + JSON.stringify({ tomb: ps.tombs[id], rec: COLLS.map(c => ps.recs[c][id]).find(Boolean) })));
      COLLS.forEach(c => Object.values(ps.recs[c]).forEach(r => assert.ok(r.workspaceId !== SPWS || W.evil.has(r.id), `seed ${seed}: no record a device sent to user ${u}'s namespace claims the space`)));
      [a, b].forEach(D => W.made.personal[1 - u].forEach(id => assert.ok(!COLLS.some(c => D.Store.get(c, id)), `seed ${seed}: ${D.name} never holds the other user's personal ${id}`)));
    }
    const sids = new Set(COLLS.flatMap(c => Object.keys(space.recs[c])).concat(Object.keys(space.tombs)));
    W.made.personal.forEach((set, u) => set.forEach(id => assert.ok(!sids.has(id), `seed ${seed}: user ${u}'s personal ${id} never reaches the space's server`)));
    COLLS.forEach(c => Object.values(space.recs[c]).forEach(r => assert.strictEqual(r.workspaceId, SPWS, `seed ${seed}: every record in the space's namespace is the space's`)));
    return { edits: W.stats.edits, syncs: W.stats.syncs, modes: W.modes };
  } finally { W.close(); }
}
/* ---------- CC-16 (step P3; CONTRACT.md "Op log", "Peer sync"): channels side by side ----------
   Five devices: dev0 syncs by delta with the real server AND directly with its peers (js/spaces/peer-sync.js), dev1 directly and
   through the sync folder, dev2 by delta only, dev3 through the folder only, dev4 directly only. Op logs hold 10 entries
   and the server's log 8 (truncations on both sides: the server engine falls back to the snapshot exchange, the direct
   channel republishes every record). dev0 has two op-log cursors (the server engine's acknowledgement and the direct
   channel's sealed position): after every sync of dev0 the op log still holds every entry past the slower one (unless the
   log's own bound dropped it). Records cross channels on the devices in two (bridging: js/sync/sync.js syncChannelsFeed). */
async function runChannels(seed) {
  const PW = require("./fixtures/p2p-world.js");
  const MAXE = 10;
  const W = World(seed, ["new", "new", "new", "new", "new"], { maxEntries: MAXE }); const srv = realServer(W, { TRELLIS_SYNC_DELTA_MAX_ENTRIES: "8" });
  try {
    deltaDevices(W, srv, { dup: 0.1, loss: 0.05, inflight: 0.05 });
    const [d0, d1, d2, d3, d4] = W.devices; const group = [d0, d1, d4];
    await PW.setup(W, group, { onApplied: (D, keys) => { if (D === d0) DSN.markFull(D.meta, "srv", keys); } });
    d0.crdt.oplog.hold("srv:srv", () => DSN.ackOf(d0.meta, "srv", d0.crdt.node, false)); // as js/sync/sync.js syncInstallCursors
    d0.engine = DSN.create(Object.assign({}, d0.engineEnv, { holdAck: () => true })); // as js/sync/sync.js _deltaSyncRun with a channel on
    let held = 0;
    const checkHeld = async () => { // P3: nothing past the slower cursor was compacted away
      const ack = DSN.ackOf(d0.meta, "srv", d0.crdt.node, false), cur = d0.ps.cursor(); if (ack == null) return;
      const low = Math.min(ack, cur), top = Number(d0.m.oplogSeq) || 0; if (top - low >= MAXE) return;
      const have = new Set((await d0.crdt.oplog.read()).filter(e => !e.ws).map(e => e.seq));
      for (let q = low + 1; q <= top; q++) assert.ok(have.has(q), `seed ${seed}: dev0's op log still holds entry ${q} (server acked ${ack}, direct sealed ${cur})`);
      held += top - low;
    };
    const srvSync = async D => { await PW.bridged(D, () => W.deltaSync(D, "delta")); if (D === d0) await checkHeld(); };
    const fileSync = async D => { Date.now = D.now; try { await PW.bridged(D, () => W.sync(D, "file", false)); } finally { Date.now = realNow; } };
    const sess = async (A, B, o) => { Date.now = () => W.T; try { await PW.session(W, A, B, o); } finally { Date.now = realNow; } if (A === d0 || B === d0) await checkHeld(); };
    for (let s = 0; s < STEPS; s++) {
      W.T += W.int(1, 4000); const x = W.R();
      if (x < 0.1) await srvSync(W.pick([d0, d2]));
      else if (x < 0.18) await fileSync(W.pick([d1, d3]));
      else if (x < 0.3) { const A = W.pick(group); await sess(A, W.pick(group.filter(B => B !== A)), { edits: 0.03, loss: 0.02, chaos: W.R() < 0.3 }); }
      else if (x < 0.34) { await W.pick(group).ps.produce(); await checkHeld(); }
      else W.edit(W.pick(W.devices));
    }
    W.quiet = true; let rounds = 0, prev = null;
    for (; rounds < 12; rounds++) {
      for (const D of [d2, d0]) { W.T += 1000; await srvSync(D); }
      for (const D of [d3, d1]) { W.T += 1000; await fileSync(D); }
      for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) { W.T += 1000; await sess(group[i], group[j], {}); }
      const g = (await srv.svc.getData(DNS)).snapshot;
      const sig = stable(W.devices.map(W.records)) + stable([g.tasks, g.projects, g.pages]) + stable(Object.keys(W.files).sort().map(k => [W.files[k].tasks, W.files[k].projects, W.files[k].pages])) + stable(group.map(D => D.ps.status().full));
      if (sig === prev) break; prev = sig;
    }
    assert.ok(rounds < 12, `seed ${seed}: settles`);
    const first = stable(W.records(d0));
    W.devices.forEach(D => assert.strictEqual(stable(W.records(D)), first, `seed ${seed}: ${D.name} converged with dev0`));
    const g = (await srv.svc.getData(DNS)).snapshot; assert.strictEqual(stable({ tasks: g.tasks || {}, projects: g.projects || {}, pages: g.pages || {} }), first, `seed ${seed}: the server converged`);
    group.forEach(D => assert.deepStrictEqual(D.ps.status().withheld, {}, `seed ${seed}: ${D.name} lacks no batch`));
    const checked = checkOracle(W, seed);
    return { checked, edits: W.stats.edits, syncs: W.stats.syncs + W.p2pStats.sessions, fb: W.stats.fb || {}, held, sessions: W.p2pStats.sessions };
  } finally { srv.close(); }
}
const okA = async (name, fn) => { if (!MAIN) return; const t0 = realNow(); await fn(); n++; console.log(`  ok - ${name} (${realNow() - t0} ms)`); };
const dscenario = async (kinds, opts, base) => {
  const agg = { checked: 0, edits: 0, syncs: 0, delta: 0, lost: 0, restarts: 0, drops: 0 };
  const fb = {};
  for (let s = +(process.env.CC_FROM || 0); s < DSEEDS; s++) { const r = await runDelta(base + s, kinds, opts); Object.keys(agg).forEach(k => { agg[k] += r[k] || 0; }); Object.entries(r.fb).forEach(([k, v]) => { fb[k] = (fb[k] || 0) + v; }); }
  total.checked += agg.checked; total.edits += agg.edits; total.syncs += agg.syncs;
  console.log(`    ${agg.edits} edits, ${agg.syncs} syncs (${agg.delta} by delta, ${agg.lost} answers lost), ${agg.checked} values checked, ${agg.restarts} server restarts, ${agg.drops} logs lost; fallbacks ${JSON.stringify(fb)}`);
};

module.exports = { World, checkOracle, stable, rng, clone, COLLS, T0, realServer, deltaDevices, HAS_SRV, DNS };
if (MAIN) (async () => {
  if (HAS_SRV) {
    EKEY = await TSY.deriveKey("converge passphrase", ESALT, TSY.ENC_ITER);
    await okA(`CC-12 3 devices by delta through the real server (an 8-entry log: truncation; requests delivered twice, answers lost, edits in flight): converge, no lost edit [${DSEEDS} seeds × ${STEPS} steps]`, () =>
      dscenario(["new", "new", "new"], { env: { TRELLIS_SYNC_DELTA_MAX_ENTRIES: "8" }, modes: () => ["delta"], final: () => "delta", dup: 0.15, loss: 0.08, inflight: 0.1, checkLost: true }, 12000));
    await okA("CC-13 mixed: delta and snapshot devices with an old-format device (snapshot only), the server restarting and losing its log: converge; no lost edit on records only new devices wrote", () =>
      dscenario(["new", "new", "old"], { env: { TRELLIS_SYNC_DELTA_MAX_ENTRIES: "40" }, modes: D => (D.old ? ["snap"] : ["delta", "delta", "delta", "snap"]), final: D => (D.old ? "snap" : "delta"), dup: 0.1, loss: 0.05, inflight: 0.1, restarts: true, checkLost: true }, 13000));
    await okA("CC-14 nodes going stale (a 90 s stale window, long gaps between a device's syncs; tombstones collected by vectors): every device converges", () =>
      dscenario(["new", "new", "new"], { env: { TRELLIS_SYNC_DELTA_STALE_DAYS: String(90 / 86400), TRELLIS_SYNC_DELTA_MAX_ENTRIES: "60" }, gap: 9000, modes: () => ["delta"], final: () => "delta", dup: 0.05, loss: 0.05, checkLost: false }, 14000));
    await okA("CC-15 encrypted delta: sealed batches (a 12-batch relay: compaction), an older encrypted client (snapshot exchange only), batches of different devices shuffled, requests twice, answers lost: converge, no lost edit", () =>
      dscenario(["new", "new", "new"], { enc: true, env: { TRELLIS_SYNC_RELAY_MAX_BATCHES: "12" }, modes: D => (D.name === "dev2" ? ["esnap"] : ["edelta"]), final: D => (D.name === "dev2" ? "esnap" : "edelta"), dup: 0.1, loss: 0.05, checkLost: true }, 15000));
    await okA(`CC-16 channels side by side: server delta + direct sync + sync folder, with op-log truncations on devices (10 entries) and server (8): converge, no lost edit, every op-log entry the slower channel needs is kept [${DSEEDS} seeds × ${STEPS} steps]`, async () => {
      const agg = { checked: 0, edits: 0, syncs: 0, held: 0, sessions: 0 }, fb = {};
      for (let s = +(process.env.CC_FROM || 0); s < DSEEDS; s++) { const r = await runChannels(16000 + s); Object.keys(agg).forEach(k => { agg[k] += r[k]; }); Object.entries(r.fb).forEach(([k, v]) => { fb[k] = (fb[k] || 0) + v; }); }
      total.checked += agg.checked; total.edits += agg.edits; total.syncs += agg.syncs;
      console.log(`    ${agg.edits} edits, ${agg.syncs} syncs (${agg.sessions} direct sessions), ${agg.checked} values checked, ${agg.held} entries held for the slower channel; server fallbacks ${JSON.stringify(fb)}`);
      assert.ok(fb.oplogTrunc > 0 || fb.truncated > 0, "truncations happened");
    });
    await okA(`CC-17 shared spaces: 2 users × 2 devices, each with a personal library and one shared space (its own delta engine, HLC node and op-log sequence), hostile servers claiming records across: converge, no leakage either way [${DSEEDS} seeds × ${STEPS} steps]`, async () => {
      const agg = { edits: 0, syncs: 0 }, modes = {};
      for (let s = +(process.env.CC_FROM || 0); s < DSEEDS; s++) { const r = await runSpaces(17000 + s); agg.edits += r.edits; agg.syncs += r.syncs; Object.entries(r.modes).forEach(([k, v]) => { modes[k] = (modes[k] || 0) + v; }); }
      total.edits += agg.edits; total.syncs += agg.syncs; console.log(`    ${agg.edits} edits, ${agg.syncs} syncs; ${JSON.stringify(modes)}`);
      assert.ok((modes["space:delta"] || 0) > (agg.syncs / 4), "the space engines mostly sync by delta");
    });
  } else skip("crdt-converge.test.js delta scenarios", "no server/ checkout or not vendored");
  console.log(`crdt-converge.test.js: ${n} checks passed (${total.edits} edits, ${total.syncs} syncs, ${total.checked} field values checked against their newest write; server merge: ${SRV ? "server/src/merge.js" : "lib only"})`);
})().catch(e => { console.error(e); process.exit(1); });
