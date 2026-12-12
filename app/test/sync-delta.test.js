/* Delta operations (lib/sync-delta.js; CONTRACT.md "Delta sync", "Op log"). The op log (js/sync/crdt.js) keeps each local write as
   a fine-grained patch (fields, items, blocks, clock entries) from the version it was made from to the version it made.
     DL-01  diff / patch are exact on random record pairs (key order of the record and of _clk included)
     DL-02  a one-block edit of a long page and a one-step tick of a long checklist travel as a few hundred bytes
     DL-03  property: a device's op stream, delivered in any order and with duplicates (the receiver buffers by sequence number
            and drops what it has), rebuilt per record and merged with the snapshot merge, gives exactly the records the
            snapshot exchange of the sender's state at the same points gives (receivers with and without concurrent edits)
     DL-04  settings keys travel with their stamps and merge with the snapshot merge's per-key rule
     DL-05  hostile patches and entries: refused by checkPatch / checkEntry; patch() never touches a prototype
     DL-06  incoming(): a client takes the server's version when it holds the version an op was made from, merges otherwise
   Run: node app/test/sync-delta.test.js [seeds=30] [steps=200] */
"use strict";
const assert = require("node:assert");
const SM = require("../lib/sync-merge.js");
const DL = require("../lib/sync-delta.js");
const C = require("../js/sync/crdt.js");
const H = require("../lib/hlc.js");
const CF = SM.CF;

const SEEDS = +(process.argv[2] || 30), STEPS = +(process.argv[3] || 200);
const T0 = Date.UTC(2026, 10, 20, 12, 0, 0);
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
const emptySnap = () => ({ format: "trellis-sync", version: 1, deviceId: "x", savedAt: 0, tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });

let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

/** A simulated device: its own js/core/store.js, js/sync/crdt.js stamper and op log (memory backend), a skewed wall clock. */
function device(name, seed, skew) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); COLLS.forEach(c => Store.commitAtLoad(c));
  const m = { deviceId: name, hlcNode: H.newNode(rng(seed)) }; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
  const D = { name, Store, S, m, meta, skew, T: T0 };
  D.now = () => D.T + D.skew;
  Store.on("change", cs => cs.ops.forEach(op => { if (op.kind === "delete" && op.coll !== "settings") { const tb = Object.assign({}, m.tombstones || {}); tb[op.id] = Math.max(tb[op.id] || 0, (op.rec && op.rec.deletedAt) || D.now()); m.tombstones = tb; } }), Store.PRIO.PERSIST);
  const ops = new Map(); D.crdt = C.create({ store: Store, meta, now: D.now, backend: () => ({ putOps: es => es.forEach(e => ops.set(e.id, e)), delOps: ids => ids.forEach(id => ops.delete(id)), readOps: async () => [...ops.values()] }) }); D.crdt.install();
  D.run = fn => { Date.now = D.now; try { return fn(); } finally { Date.now = realNow; } };
  D.snap = () => D.run(() => SM.buildSnapshotFrom({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: S.settings }, clone(m), D.now()).snapshot);
  D.load = snap => Store.withOrigin("load", () => Store.replaceAll({ tasks: clone(snap.tasks), projects: clone(snap.projects), pages: clone(snap.pages) }));
  return D;
}
/** Random edits, the kinds crdt-converge.test.js makes: fields, checklist steps, tags, blocks of notes and page bodies, creates, trash, restore, purge. */
function editor(R) {
  let k = 0; const int = (a, b) => a + Math.floor(R() * (b - a + 1)); const pick = a => a[Math.floor(R() * a.length)];
  const steps = cur => { const a = clone(cur || []); const r = R();
    if (!a.length || r < 0.3) a.splice(int(0, a.length), 0, { id: "s" + (++k) + "x" + int(0, 99), text: "step-" + k, done: false });
    else if (r < 0.5) a.splice(int(0, a.length - 1), 1); else if (r < 0.65) a[int(0, a.length - 1)].text = "step-" + (++k);
    else if (r < 0.85) { const s = a[int(0, a.length - 1)]; s.done = !s.done; } else { const s = a.splice(int(0, a.length - 1), 1)[0]; a.splice(int(0, a.length), 0, s); }
    return a; };
  const text = cur => { const ps = typeof cur === "string" && cur ? cur.split("\n\n") : []; const r = R();
    const fresh = () => { const x = R(); const t = "para-" + (++k) + "-" + int(0, 999); return x < 0.1 ? "- item " + t : x < 0.15 ? "## head " + t : x < 0.2 ? t + " ^b" + k + "q" : t; };
    if (!ps.length || r < 0.35) ps.splice(int(0, ps.length), 0, fresh()); else if (r < 0.5) ps.splice(int(0, ps.length - 1), 1);
    else if (r < 0.85) { const j = int(0, ps.length - 1); ps[j] = ps[j].replace(/( \^[a-z0-9]+)?$/, m => " e" + (++k) + m); }
    else { const s = ps.splice(int(0, ps.length - 1), 1)[0]; ps.splice(int(0, ps.length), 0, s); }
    return ps.join("\n\n"); };
  const value = (coll, f, cur) => {
    if (f === "steps") return steps(cur); if (CF.kindOf(coll, f) === "text") return text(cur);
    if (f === "tags") { const t = new Set(cur || []); const x = pick(["x0", "x1", "x2", "x3"]); if (t.has(x)) t.delete(x); else t.add(x); return [...t]; }
    if (R() < 0.08 && !CF.kindOf(coll, f)) return undefined; if (f === "priority") return int(0, 3);
    return f + "-" + (++k);
  };
  return D => D.run(() => {
    const coll = pick(COLLS); const ids = Object.keys(D.Store.all(coll)); const r = R();
    if (r < 0.12 || !ids.length) { const id = coll[0] + D.name + (++k); const rec = { id, createdAt: D.now() }; FIELDS[coll].slice(0, 2).forEach(f => { rec[f] = f + "-" + (++k); }); D.Store.put(coll, rec); return; }
    const id = pick(ids); const rec = D.Store.get(coll, id);
    if (r < 0.16) { if (!rec.deletedAt) { rec.deletedAt = D.now(); D.Store.put(coll, rec); } return; }
    if (r < 0.19) { if (rec.deletedAt) { delete rec.deletedAt; D.Store.put(coll, rec); } return; }
    if (r < 0.21) { D.Store.delete(coll, { id, deletedAt: D.now() }); return; }
    if (rec.deletedAt) return;
    const fs = R() < 0.25 ? [pick(FIELDS[coll]), pick(FIELDS[coll])] : [pick(FIELDS[coll])];
    fs.forEach(f => { const v = value(coll, f, rec[f]); if (v === undefined) delete rec[f]; else rec[f] = v; });
    D.Store.put(coll, rec);
  });
}

ok("DL-01 diff / patch are exact on random record pairs: patch(base, diff(base, next)) has next's JSON byte for byte (key order too)", () => {
  const R = rng(11); let patches = 0, whole = 0, pairs = 0;
  for (let seed = 0; seed < 40; seed++) {
    const A = device("a", 100 + seed, 0); const edit = editor(rng(500 + seed));
    for (let s = 0; s < 60; s++) {
      A.T += 1000;
      const before = new Map(); COLLS.forEach(c => Object.keys(A.Store.all(c)).forEach(id => before.set(c + "/" + id, A.Store.committed(c, id))));
      edit(A);
      COLLS.forEach(c => Object.keys(A.Store.all(c)).forEach(id => {
        const b = before.get(c + "/" + id), nj = A.Store.committed(c, id); if (!b || b === nj) return;
        pairs++; let next = JSON.parse(nj);
        if (R() < 0.2) { const ks = Object.keys(next).reverse(); const o = {}; ks.forEach(k => { o[k] = next[k]; }); next = o; } // another key order
        if (R() < 0.2 && next._clk) { const o = {}; Object.keys(next._clk).sort().reverse().forEach(k => { o[k] = next._clk[k]; }); next._clk = o; }
        const p = DL.diff(c, JSON.parse(b), next);
        if (!p) { whole++; return; }
        patches++; assert.strictEqual(JSON.stringify(DL.patch(c, JSON.parse(b), p)), JSON.stringify(next), c + "/" + id + " rebuilt exactly");
        assert.strictEqual(DL.checkPatch(p), null, "well formed");
      }));
    }
  }
  assert.ok(patches > 200 && patches > whole * 5, `mostly patches: ${patches} patches, ${whole} whole, ${pairs} pairs`);
});

ok("DL-02 a one-block edit of a 200-block page and one tick of a 100-step checklist travel as a few hundred bytes", () => {
  const A = device("a", 7, 0);
  const body = Array.from({ length: 200 }, (_, i) => "Paragraph " + i + " " + "lorem ipsum dolor sit amet ".repeat(3)).join("\n\n");
  A.run(() => { A.Store.put("pages", { id: "pg1", title: "Big", body, createdAt: A.now() }); A.Store.put("tasks", { id: "t1", title: "T", steps: Array.from({ length: 100 }, (_, i) => ({ id: "st" + i, text: "step " + i, done: false })), createdAt: A.now() }); });
  A.T += 5000;
  A.run(() => { const p = A.Store.get("pages", "pg1"); p.body = p.body.replace("Paragraph 117 ", "Paragraph 117 (edited) "); A.Store.put("pages", p); const t = A.Store.get("tasks", "t1"); t.steps[42].done = true; A.Store.put("tasks", t); });
  return A.crdt.oplog.read().then(es => {
    const ops = es.slice(-2).flatMap(e => e.ops); const page = ops.find(o => o.coll === "pages"), task = ops.find(o => o.coll === "tasks");
    assert.strictEqual(page.kind, "patch"); assert.strictEqual(task.kind, "patch");
    const pj = JSON.stringify(page).length, tj = JSON.stringify(task).length;
    const full = A.Store.committed("pages", "pg1").length, tfull = A.Store.committed("tasks", "t1").length;
    if (pj >= 700) console.log(JSON.stringify(page).slice(0, 1500));
    assert.ok(pj < 700, `page op ${pj} bytes (record ${full})`); assert.ok(tj < 700, `task op ${tj} bytes (record ${tfull})`);
    assert.deepStrictEqual(page.p.t.map(x => x[0]), ["body"], "the body as one splice"); assert.ok(page.p.t[0][3].length < 40);
    assert.deepStrictEqual(task.p.a[0][1].put.map(x => x[0]), ["st42"], "one checklist step");
    console.log(`    page: ${pj} B op for a ${full} B record; checklist: ${tj} B op for a ${tfull} B record`);
  });
});

/** A receiver applying a sender's op-log entries the way the sync server does (server/src/delta.js): entries in sequence
 * order (out-of-order ones wait, duplicates are dropped), each record's ops rebuilt from the receiver's copy, a record that
 * cannot be rebuilt taken whole from the sender, then one snapshot merge of just those records. */
function receiver(state, wantFull) {
  const rcv = { state, applied: 0, buf: new Map(), needs: 0 };
  rcv.offer = (entries, now) => {
    entries.forEach(e => { if (e.seq > rcv.applied && !rcv.buf.has(e.seq)) rcv.buf.set(e.seq, clone(e)); });
    const run = []; while (rcv.buf.has(rcv.applied + 1 + run.length)) run.push(rcv.buf.get(rcv.applied + 1 + run.length));
    if (!run.length) return false;
    const to = rcv.applied + run.length; run.forEach(e => rcv.buf.delete(e.seq));
    const per = new Map(); run.forEach(e => e.ops.forEach(op => { if (op.coll === "settings") return; const k = op.coll + "/" + op.id; if (!per.has(k)) per.set(k, []); per.get(k).push(op); }));
    const A = emptySnap(), B = emptySnap();
    per.forEach((ops, k) => {
      const [coll, id] = k.split("/");
      let r = DL.reconstruct(coll, state[coll][id], ops);
      if (!r.ok) { rcv.needs++; const full = wantFull(coll, id, to); r = { ok: true, rec: full.rec, tomb: full.tomb }; }
      if (state[coll][id]) A[coll][id] = state[coll][id];
      if (state.tombstones[id]) A.tombstones[id] = state.tombstones[id];
      if (r.rec) B[coll][id] = r.rec;
      if (r.tomb) B.tombstones[id] = r.tomb;
    });
    const M = SM.mergeSnapshots(A, B, { now }).snapshot;
    per.forEach((_, k) => {
      const [coll, id] = k.split("/");
      if (M[coll][id]) state[coll][id] = M[coll][id]; else delete state[coll][id];
      if (M.tombstones[id]) state.tombstones[id] = M.tombstones[id];
    });
    rcv.applied = to; return true;
  };
  return rcv;
}

ok(`DL-03 property: op streams delivered in any order and with duplicates, rebuilt and merged, equal the snapshot merge of the same edits [${SEEDS} seeds × ${STEPS} steps]`, async () => {
  let rounds = 0, needs = 0, recs = 0, conc = 0;
  for (let seed = 0; seed < SEEDS; seed++) {
    const R = rng(9000 + seed);
    const A = device("a", 9100 + seed, Math.floor(R() * 60000) - 30000), B = device("b", 9200 + seed, Math.floor(R() * 60000) - 30000);
    const editA = editor(rng(9300 + seed)), editB = editor(rng(9400 + seed));
    // a shared start, then both devices edit
    for (let s = 0; s < 30; s++) { A.T += 2000; editA(A); }
    const start = A.snap(); B.load(start); A.crdt.oplog.compact(A.crdt.oplog.mark());
    const concurrent = seed % 3 !== 0; // a third of the receivers hold no edits of their own
    if (concurrent) for (let s = 0; s < 25; s++) { B.T = A.T + s * 1000; editB(B); }
    // the sender's state after each entry (what "send the whole record" answers, and the snapshot at that point)
    const states = [null]; let seen = 0;
    const record = () => A.crdt.oplog.read().then(es => { es.filter(e => e.seq > seen).forEach(e => { seen = e.seq; states[e.seq] = A.snap(); }); });
    for (let s = 0; s < STEPS; s++) { A.T += 1500; editA(A); await record(); }
    const entries = await A.crdt.oplog.read();
    {
      const base = clone(B.snap()); base.tombstones = clone(B.m.tombstones || {});
      const rstate = { tasks: clone(base.tasks), projects: clone(base.projects), pages: clone(base.pages), tombstones: clone(base.tombstones) };
      let ref = clone(base);
      const now = A.T + 60000;
      const wantFull = (coll, id, to) => { const s = states[to]; return { rec: s[coll][id] ? clone(s[coll][id]) : undefined, tomb: s.tombstones[id] || 0 }; };
      const rcv = receiver(rstate, wantFull);
      const pool = entries.slice(); const firstSeq = entries.length ? entries[0].seq : 1; rcv.applied = firstSeq - 1;
      while (rcv.applied < seen) {
        // the transport hands over a random handful: shuffled, with duplicates and with entries from later on
        const batch = []; const m = 1 + Math.floor(R() * 12);
        for (let i = 0; i < m; i++) { const lo = Math.max(0, rcv.applied - firstSeq - 3), hi = Math.min(pool.length - 1, rcv.applied - firstSeq + 15); batch.push(pool[lo + Math.floor(R() * (hi - lo + 1))]); }
        if (R() < 0.5) batch.push(...batch.slice(0, 2));
        const before = rcv.applied;
        if (rcv.offer(batch, now)) {
          rounds++;
          // the snapshot path at the same point: merge the sender's records these entries wrote, as its snapshot after entry
          // rcv.applied holds them (records it did not write are not part of "the same edits": the receiver's own changes to
          // them meet the sender's copy when the receiver sends them, CC-12 in crdt-converge.test.js)
          const st = states[rcv.applied]; const sa = emptySnap();
          pool.filter(e => e.seq > before && e.seq <= rcv.applied).forEach(e => e.ops.forEach(op => { if (op.coll === "settings") return; if (st[op.coll][op.id]) sa[op.coll][op.id] = clone(st[op.coll][op.id]); if (st.tombstones[op.id]) sa.tombstones[op.id] = st.tombstones[op.id]; }));
          ref = SM.mergeSnapshots(ref, sa, { now }).snapshot;
          for (const c of COLLS) assert.strictEqual(stable(rstate[c]), stable(ref[c]), `seed ${seed}: ${c} after entries ${before + 1}..${rcv.applied} equal the snapshot merge`);
        }
      }
      needs += rcv.needs; recs += COLLS.reduce((x, c) => x + Object.keys(rstate[c]).length, 0); if (concurrent) conc++;
    }
  }
  { console.log(`    ${rounds} delivery rounds compared, ${needs} records sent whole (a receiver holding another version), ${recs} records, ${conc} receivers with concurrent edits`); }
});

ok("DL-04 settings keys travel as {v, m, t} and merge by the snapshot merge's per-key rule", () => {
  const a = { settings: { contexts: ["@a", "@b"], focusLimit: 3 }, settingsMeta: { contexts: T0 + 10, focusLimit: T0 + 5 }, settingsTombstones: { contexts: { "@c": T0 + 10 } } };
  const b = { settings: { contexts: ["@c", "@a"], focusLimit: 5 }, settingsMeta: { contexts: T0 + 3, focusLimit: T0 + 9 }, settingsTombstones: {} };
  const parts = ["contexts", "focusLimit"].map(k => [k, DL.settingsPart(a, k)]);
  assert.deepStrictEqual(parts[0][1], { v: ["@a", "@b"], m: T0 + 10, t: { "@c": T0 + 10 } });
  const mini = emptySnap(); parts.forEach(([k, p]) => { mini.settings[k] = p.v; mini.settingsMeta[k] = p.m; if (p.t) mini.settingsTombstones[k] = p.t; });
  const full = SM.mergeSnapshots(Object.assign(emptySnap(), clone(b)), Object.assign(emptySnap(), clone(a)), { now: T0 + 100 }).snapshot;
  const viaDelta = SM.mergeSnapshots(Object.assign(emptySnap(), clone(b)), mini, { now: T0 + 100 }).snapshot;
  assert.deepStrictEqual(viaDelta.settings, full.settings); assert.deepStrictEqual(viaDelta.settingsMeta, full.settingsMeta); assert.deepStrictEqual(viaDelta.settingsTombstones, full.settingsTombstones);
  assert.notStrictEqual(DL.settingsSig(parts[0][1]), DL.settingsSig(DL.settingsPart(b, "contexts")), "a changed key has another signature");
});

ok("DL-05 hostile patches and entries are refused; patch() never touches a prototype", () => {
  const base = { id: "t", title: "a", steps: [{ id: "s1", text: "x" }], notes: "abc", _clk: { "@": 1, title: H.encode(T0, 0, "n1") } };
  const bad = [null, [], { z: 1 }, { s: [["__proto__", { polluted: 1 }]] }, { s: [["a"]] }, { u: ["constructor"] }, { c: [["x", { o: 1 }]] }, { a: [["steps", { put: [["__proto__", {}]] }]] },
    { t: [["notes", -1, 0, "x"]] }, { t: [["notes", 0, 99, "x"]] }, { ko: ["prototype"] }, { s: Array.from({ length: DL.MAX_PATCH_PARTS + 1 }, (_, i) => ["f" + i, 1]) },
    { a: [["steps", { put: [["s2", { id: "s3" }]] }]] }, { a: [["steps", { del: ["nope"] }]] }, { a: [["title", { put: [] }]] }, { s: [["title", "b"]], u: ["title"] }, { cu: ["missing"] }];
  for (const p of bad) {
    let threw = false; try { DL.patch("tasks", clone(base), p); } catch (e) { threw = e.code === "bad_patch"; }
    assert.ok(threw, "refused: " + JSON.stringify(p).slice(0, 80));
  }
  assert.strictEqual(({}).polluted, undefined, "no prototype pollution");
  const e = { id: H.encode(T0, 0, "n1"), at: T0, node: "n1", seq: 1, ops: [] };
  assert.strictEqual(DL.checkEntry(e), null);
  for (const [k, v] of [["id", "x"], ["node", "BAD!"], ["seq", 0], ["seq", 1.5], ["ops", "x"], ["ops", Array(DL.MAX_ENTRY_OPS + 1).fill({ coll: "tasks", id: "t", kind: "purge", at: 1 })], ["at", -1]]) assert.ok(DL.checkEntry(Object.assign({}, e, { [k]: v })), "entry." + k + " refused");
  for (const op of [{ coll: "settings", id: "t", kind: "purge", at: 1 }, { coll: "tasks", id: "__proto__", kind: "purge", at: 1 }, { coll: "tasks", id: "t", kind: "nope" }, { coll: "tasks", id: "t", kind: "patch", b: "x", h: "y", p: {} },
    { coll: "tasks", id: "t", kind: "rec", b: "", h: DL.rhash("{}"), rec: { id: "other" } }, { coll: "tasks", id: "t\u0000", kind: "purge", at: 1 }, { coll: "tasks", id: "t", kind: "purge", at: "soon" }]) assert.ok(DL.checkOp(op), "op refused: " + JSON.stringify(op));
  // reconstruct: a patch for another version, a result that does not hash to h
  const p = DL.diff("tasks", base, Object.assign(clone(base), { title: "b" }));
  const op = { coll: "tasks", id: "t", kind: "patch", b: DL.rhash(JSON.stringify(base)), h: DL.rhash(JSON.stringify(Object.assign(clone(base), { title: "b" }))), p };
  assert.strictEqual(DL.reconstruct("tasks", base, [op]).ok, true);
  assert.strictEqual(DL.reconstruct("tasks", Object.assign(clone(base), { title: "z" }), [op]).why, "base");
  assert.strictEqual(DL.reconstruct("tasks", base, [Object.assign({}, op, { h: DL.rhash("x") })]).why, "hash");
  assert.strictEqual(DL.reconstruct("tasks", base, [{ coll: "tasks", id: "t", kind: "full" }]).why, "full");
});

ok("SEC-CU01 okId refuses ids holding quotes, angle brackets, ampersands, backticks, whitespace or control characters; an entry with one is refused", () => {
  for (const bad of ['x"y', "x'y", "a<b", "a>b", "a&b", "a`b", "a b", "a\nb", "a\u0000b", "x".repeat(201)]) assert.ok(!DL.okId(bad), JSON.stringify(bad));
  for (const good of ["t1", "todoist_123", "x.y-z", "a:b"]) assert.ok(DL.okId(good), good);
  for (const id of ['x"><b>', "a b", "a&b"]) {
    assert.ok(DL.checkOp({ coll: "tasks", id, kind: "purge", at: 1 }), "op refused: " + JSON.stringify(id));
    assert.ok(DL.checkEntry({ id: H.encode(T0, 0, "n1"), at: T0, node: "n1", seq: 1, ops: [{ coll: "tasks", id, kind: "purge", at: 1 }] }), "entry refused: " + JSON.stringify(id));
  }
});

ok("DL-06 incoming(): the server's version where the client holds the version the op was made from, a merge where it moved on, purges by liveSurvives", () => {
  const v0 = { id: "t", title: "a", notes: "x".repeat(300), createdAt: T0, updatedAt: T0, _clk: { "@": T0, title: H.encode(T0, 0, "n1"), notes: H.encode(T0, 0, "n1") } };
  const v1 = Object.assign(clone(v0), { title: "b", updatedAt: T0 + 10, _clk: Object.assign(clone(v0._clk), { "@": T0 + 10, title: H.encode(T0 + 10, 0, "n2") }) });
  const op = DL.opFor("tasks", "t", JSON.stringify(v0), v1); assert.strictEqual(op.kind, "patch");
  assert.deepStrictEqual(DL.incoming("tasks", op, JSON.stringify(v0)), { act: "put", rec: v1 });
  assert.deepStrictEqual(DL.incoming("tasks", op, JSON.stringify(v1)), { act: "skip" });
  const mine = Object.assign(clone(v0), { notes: "y".repeat(300), updatedAt: T0 + 5, _clk: Object.assign(clone(v0._clk), { "@": T0 + 5, notes: H.encode(T0 + 5, 0, "n3") }) });
  assert.strictEqual(DL.incoming("tasks", op, JSON.stringify(mine)).act, "unresolved", "moved on: needs the whole record");
  const whole = { coll: "tasks", id: "t", kind: "rec", b: DL.rhash(JSON.stringify(v0)), h: DL.rhash(JSON.stringify(v1)), rec: v1 };
  assert.strictEqual(DL.incoming("tasks", whole, JSON.stringify(mine)).act, "merge"); assert.strictEqual(DL.incoming("tasks", whole, undefined).act, "put");
  const m = SM.pickRecord(mine, v1, "tasks"); assert.strictEqual(m.title, "b"); assert.strictEqual(m.notes, mine.notes, "the merge keeps both edits");
  assert.deepStrictEqual(DL.incoming("tasks", { coll: "tasks", id: "t", kind: "purge", at: T0 + 100000 }, JSON.stringify(v1)), { act: "delete", at: T0 + 100000 });
  assert.deepStrictEqual(DL.incoming("tasks", { coll: "tasks", id: "t", kind: "purge", at: T0 - 100000 }, JSON.stringify(v1)), { act: "skip" }, "a copy newer than the purge survives it");
});


// DL-07..DL-09 pin behaviour that scripts/mutate.js showed no test held (docs/testing.md "Mutation testing").
ok("DL-07 checkPatch names the first malformed part (each shape on its own), and accepts the limits exactly", () => {
  const k200 = "k".repeat(200), keys = n => Array.from({ length: n }, (_, i) => "f" + i);
  const cases = [
    [{ s: [["title", 1]], u: "title" }, "u must list fields"],
    [{ cu: "x" }, "cu must list keys"], [{ cu: [1] }, "cu must list keys"],
    [{ ko: "x" }, "ko must list keys"], [{ co: [""] }, "co must list keys"], [{ ko: keys(1101) }, "ko must list keys"],
    [{ a: "x" }, "a must list [field, items] pairs"], [{ a: {} }, "a must list [field, items] pairs"], [{ a: [{ 0: "steps", 1: {}, length: 2 }] }, "a must list [field, items] pairs"],
    [{ t: {} }, "t must list splices"], [{ t: [{ 0: "notes", 1: 0, 2: 0, 3: "", length: 4 }] }, "t must list [field, at, del, ins] splices"], [{ a: ["x"] }, "a must list [field, items] pairs"], [{ a: [["steps"]] }, "a must list [field, items] pairs"],
    [{ a: [["", {}]] }, "a must list [field, items] pairs"], [{ a: [["steps", []]] }, "a must list [field, items] pairs"],
    [{ a: [["steps", { zap: [] }]] }, "unknown array part"],
    [{ a: [["steps", { put: "x" }]] }, "put must list [key, item] pairs"], [{ a: [["steps", { put: [["s1"]] }]] }, "put must list [key, item] pairs"],
    [{ a: [["steps", { del: "x" }]] }, "del must list keys"], [{ a: [["steps", { del: [3] }]] }, "del must list keys"],
    [{ a: [["steps", { ord: "x" }]] }, "ord must list keys"], [{ a: [["steps", { ord: [null] }]] }, "ord must list keys"],
    [{ t: "x" }, "t must list splices"], [{ t: Array(DL.MAX_SPLICES + 1).fill(["notes", 0, 0, ""]) }, "t must list splices"],
    [{ t: ["x"] }, "t must list [field, at, del, ins] splices"], [{ t: [["notes", 0, 0]] }, "t must list [field, at, del, ins] splices"],
    [{ t: [["", 0, 0, ""]] }, "t must list [field, at, del, ins] splices"], [{ t: [["notes", 0.5, 0, ""]] }, "t must list [field, at, del, ins] splices"],
    [{ t: [["notes", -1, 0, ""]] }, "t must list [field, at, del, ins] splices"], [{ t: [["notes", 0, 1.5, ""]] }, "t must list [field, at, del, ins] splices"],
    [{ t: [["notes", 0, -1, ""]] }, "t must list [field, at, del, ins] splices"], [{ t: [["notes", 0, 0, 5]] }, "t must list [field, at, del, ins] splices"],
    [{ s: [[k200 + "k", 1]] }, "s must list [field, value] pairs"],
    [{ a: [["steps", { put: keys(DL.MAX_PATCH_PARTS + 1).map(k => [k, {}]) }]] }, `a patch may change at most ${DL.MAX_PATCH_PARTS} fields, items and clock entries`],
    [{ a: [["steps", { del: keys(DL.MAX_PATCH_PARTS + 1) }]] }, `a patch may change at most ${DL.MAX_PATCH_PARTS} fields, items and clock entries`],
    [{ a: [["steps", { ord: keys(DL.MAX_PATCH_PARTS + 1) }]] }, `a patch may change at most ${DL.MAX_PATCH_PARTS} fields, items and clock entries`],
    [{ u: keys(DL.MAX_PATCH_PARTS + 1) }, `a patch may change at most ${DL.MAX_PATCH_PARTS} fields, items and clock entries`],
    [{ cu: keys(DL.MAX_PATCH_PARTS + 1) }, `a patch may change at most ${DL.MAX_PATCH_PARTS} fields, items and clock entries`],
    [{ c: keys(DL.MAX_PATCH_PARTS + 1).map(k => [k, 1]) }, `a patch may change at most ${DL.MAX_PATCH_PARTS} fields, items and clock entries`],
  ];
  for (const [p, want] of cases) assert.strictEqual(DL.checkPatch(p), want, JSON.stringify(p).slice(0, 90));
  for (const p of [{}, { s: [[k200, 1]] }, { ko: keys(1100) }, { t: Array(DL.MAX_SPLICES).fill(["notes", 0, 0, ""]) }, { u: keys(DL.MAX_PATCH_PARTS) },
    { a: [["steps", { put: [["s1", {}]], del: ["s2"], ord: ["s1"] }]] }, { c: [["x", "h"], ["y", 2]], cu: ["z"], co: ["x", "y"] }])
    assert.strictEqual(DL.checkPatch(p), null, "well formed: " + JSON.stringify(p).slice(0, 90));
});


ok("DL-08 diff gives the smallest patch of each kind (items, order, splice, clock entries, key orders), and patch() refuses what does not fit", () => {
  const st = k => Array.from({ length: k }, (_, i) => ({ id: "s" + i, text: "step number " + i }));
  const base = { id: "t", title: "a", notes: "x".repeat(200), tags: ["a", "b", "c"], steps: st(5), _clk: { "@": 1, title: "h1", notes: "h2" } };
  const d = f => { const x = clone(base); f(x); const p = DL.diff("tasks", base, x); assert.strictEqual(JSON.stringify(DL.patch("tasks", base, p)), JSON.stringify(x)); return p; };
  assert.deepStrictEqual(d(x => { x.steps[2].text = "changed"; }), { a: [["steps", { put: [["s2", { id: "s2", text: "changed" }]] }]] });
  assert.deepStrictEqual(d(x => { x.steps.splice(0, 1); }), { a: [["steps", { del: ["s0"] }]] });
  assert.deepStrictEqual(d(x => { x.steps.reverse(); }), { a: [["steps", { ord: ["s4", "s3", "s2", "s1", "s0"] }]] });
  assert.deepStrictEqual(d(x => { x.steps.push({ id: "s9", text: "n" }); }), { a: [["steps", { put: [["s9", { id: "s9", text: "n" }]] }]] });
  assert.deepStrictEqual(d(x => { x.notes = x.notes.slice(0, 100) + "Y" + x.notes.slice(101); }), { t: [["notes", 100, 1, "Y"]] });
  assert.deepStrictEqual(d(x => { x.notes = "short"; }), { s: [["notes", "short"]] }, "a splice no smaller than the value: set whole");
  assert.deepStrictEqual(d(x => { x._clk.title = "h9"; delete x._clk.notes; x._clk.z = 3; }), { c: [["title", "h9"], ["z", 3]], cu: ["notes"] });
  assert.deepStrictEqual(d(x => { delete x.title; x.due = 5; }), { s: [["due", 5]], u: ["title"] });
  assert.deepStrictEqual(d(x => { const t = x.title; delete x.title; x.title = t; }), { ko: ["id", "notes", "tags", "steps", "_clk", "title"] });
  assert.deepStrictEqual(d(x => { const t = x._clk.title; delete x._clk.title; x._clk.title = t; }), { co: ["@", "notes", "title"] });
  assert.deepStrictEqual(d(x => { x.tags = ["a", "c", "d"]; }), { s: [["tags", ["a", "c", "d"]]] }, "a short set travels whole");
  const dup = d(x => { x.steps.push({ id: "s1", text: "dup" }); }); assert.deepStrictEqual(Object.keys(dup), ["s"], "two items with one id: the array travels whole");
  assert.deepStrictEqual(d(x => { x.steps.push({ text: "no id" }); }).s[0][0], "steps", "an item without an id: whole");
  const big = Object.assign(clone(base), { steps: st(CF.itemCap("tasks", "steps") + 1) });
  const bigNext = clone(big); bigNext.steps[0].text = "edited";
  assert.deepStrictEqual(Object.keys(DL.diff("tasks", big, bigNext)), ["s"], "more items than the cap: whole");
  assert.strictEqual(DL.diff("tasks", [], {}), null); assert.strictEqual(DL.diff("tasks", {}, null), null);
  assert.deepStrictEqual(DL.keysOf("id", [{ id: "a" }, { id: "b" }]), ["a", "b"]);
  for (const v of [[{ id: "a" }, { id: "a" }], [{ id: "a" }, {}], "x", [{ id: "a" }, { id: "b" }, { id: "c" }]]) assert.strictEqual(DL.keysOf("id", v, 2), null, JSON.stringify(v));
  assert.deepStrictEqual(DL.keysOf("id", [{ id: "a" }, { id: "b" }], 2), ["a", "b"], "exactly the cap");
  // patch() refusals, by reason
  const why = (p, b = base) => { try { DL.patch("tasks", clone(b), p); return null; } catch (e) { assert.strictEqual(e.code, "bad_patch"); return e.message; } };
  assert.strictEqual(why({ a: [["steps", { ord: ["s0", "s1"] }]] }), "ord");
  assert.strictEqual(why({ a: [["steps", { ord: ["s0", "s0", "s1", "s2", "s3"] }]] }), "ord");
  assert.strictEqual(why({ a: [["steps", { ord: ["s0", "s1", "s2", "s3", "zz"] }]] }), "ord");
  assert.strictEqual(why({ a: [["steps", { put: [["new", { id: "new" }]] }]] }, Object.assign(clone(base), { steps: st(CF.itemCap("tasks", "steps")) })), "too many items");
  assert.strictEqual(why({ a: [["steps", { put: [["s0", { id: "s0" }]], del: ["s0"] }]] }), "put item");
  assert.strictEqual(why({ a: [["steps", { put: [["new", { id: "new" }]] }]] }, Object.assign(clone(base), { steps: st(CF.itemCap("tasks", "steps") - 1) })), null, "up to exactly the cap");
  assert.strictEqual(why({ a: [["steps", {}]] }, Object.assign(clone(base), { steps: [{ id: "a" }, { id: "a" }] })), "the array is not keyed");
  assert.strictEqual(why({ t: [["title", 0, 0, "x"]] }), "not a text field");
  assert.strictEqual(why({ t: [["notes", 150, 51, ""]] }), "splice out of range");
  assert.strictEqual(why({ t: [["notes", 150, 50, ""]] }), null, "a splice to the very end fits");
  assert.strictEqual(why({ s: [["_clk", {}]], c: [["x", 1]] }), "_clk patched twice");
  assert.strictEqual(why({ c: [["x", 1]] }, { id: "t" }), "no clocks to patch");
  assert.strictEqual(why({ cu: ["nope"] }), "cu of a missing entry");
  assert.strictEqual(why({ co: ["@"] }, { id: "t" }), "no clocks to order");
  assert.strictEqual(why({ ko: ["id", "id", "notes", "tags", "steps", "_clk"] }), "key order");
  assert.strictEqual(why({ ko: ["id"] }), "key order");
  assert.strictEqual(why({ co: ["@", "title", "zz"] }), "key order");
  assert.deepStrictEqual(DL.patch("tasks", base, { c: [["z", 1]], co: ["z", "@", "title", "notes"] })._clk, { z: 1, "@": 1, title: "h1", notes: "h2" }, "clock entries and their order in one patch");
});


ok("DL-09 opFor / reconstruct / incoming / checkOp / checkEntry / settings parts / digest: exact answers at their edges", () => {
  const r = { id: "t", title: "a" }, rj = JSON.stringify(r);
  assert.strictEqual(DL.opFor("tasks", "t", rj, r), null, "nothing changed");
  assert.deepStrictEqual(DL.opFor("tasks", "t", undefined, r), { coll: "tasks", id: "t", kind: "rec", b: "", h: DL.rhash(rj), rec: r });
  assert.deepStrictEqual(DL.opFor("tasks", "t", rj, { id: "t", title: "b" }), { coll: "tasks", id: "t", kind: "patch", b: DL.rhash(rj), h: DL.rhash(JSON.stringify({ id: "t", title: "b" })), p: { s: [["title", "b"]] } });
  // a patch exactly as long as the record: the record goes whole
  assert.strictEqual(DL.opFor("tasks", "", JSON.stringify({ id: "", a: 1 }), { id: "", a: 2 }).kind, "rec");
  assert.strictEqual(DL.opFor("tasks", "t", "not json", r).kind, "rec", "an unreadable previous version: whole");
  // reconstruct: whole records with and without h, failures are {ok: false}
  const r2 = { id: "t", title: "b" }, h2 = DL.rhash(JSON.stringify(r2));
  assert.deepStrictEqual(DL.reconstruct("tasks", undefined, [{ kind: "rec", rec: r2 }]), { ok: true, rec: r2, tomb: 0, json: JSON.stringify(r2) });
  assert.deepStrictEqual(DL.reconstruct("tasks", undefined, [{ kind: "rec", rec: r2, h: DL.rhash("x") }]), { ok: false, why: "hash" });
  assert.deepStrictEqual(DL.reconstruct("tasks", r, [{ kind: "patch", b: DL.rhash(rj), h: h2, p: { zz: 1 } }]), { ok: false, why: "bad_patch" });
  assert.deepStrictEqual(DL.reconstruct("tasks", r, [{ kind: "patch", b: DL.rhash(rj), h: DL.rhash("x"), p: { s: [["title", "b"]] } }]), { ok: false, why: "hash" });
  assert.deepStrictEqual(DL.reconstruct("tasks", undefined, [{ kind: "patch", b: DL.rhash(rj), h: h2, p: {} }]), { ok: false, why: "base" });
  assert.deepStrictEqual(DL.reconstruct("tasks", r, [{ kind: "full" }]), { ok: false, why: "full" });
  assert.deepStrictEqual(DL.reconstruct("tasks", r, [{ kind: "purge", at: 5 }, { kind: "purge", at: 3 }]), { ok: true, rec: undefined, tomb: 5, json: undefined });
  // incoming: purges against a missing record, a deleted record purged at exactly its op time, patches
  assert.deepStrictEqual(DL.incoming("tasks", { kind: "purge", at: 5 }, undefined), { act: "skip" });
  const del = { id: "t", deletedAt: T0, updatedAt: T0 }; const at = SM.opTime(del);
  assert.deepStrictEqual(DL.incoming("tasks", { kind: "purge", at }, JSON.stringify(del)), { act: "delete", at }, "purged at its own time: gone");
  assert.deepStrictEqual(DL.incoming("tasks", { kind: "purge", at: at - 1 }, JSON.stringify(del)), { act: "skip" }, "deleted again after the purge: kept");
  assert.deepStrictEqual(DL.incoming("tasks", { kind: "patch", b: DL.rhash(rj), h: h2, p: { s: [["title", "b"]] } }, rj), { act: "put", rec: r2 });
  assert.deepStrictEqual(DL.incoming("tasks", { kind: "patch", b: DL.rhash(rj), h: h2, p: { s: [["title", "b"]] } }, undefined), { act: "unresolved" });
  assert.deepStrictEqual(DL.incoming("tasks", { kind: "patch", b: DL.rhash(rj), h: DL.rhash("x"), p: { s: [["title", "b"]] } }, rj), { act: "unresolved" }, "a result that does not hash to h");
  assert.deepStrictEqual(DL.incoming("tasks", { kind: "rec", b: DL.rhash(rj), h: h2, rec: r2 }, rj), { act: "put", rec: r2 });
  assert.deepStrictEqual(DL.incoming("tasks", { kind: "rec", b: DL.rhash("x"), h: h2, rec: r2 }, rj), { act: "merge", rec: r2 });
  // checkOp: shapes and messages
  const hh = DL.rhash(rj), id200 = "i".repeat(200);
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: id200, kind: "purge", at: 0 }), null, "an id of 200 characters, a purge at 0");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: id200 + "i", kind: "purge", at: 1 }), "op.id must be a record id");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "", kind: "purge", at: 1 }), "op.id must be a record id");
  assert.strictEqual(DL.checkOp("x"), "an op must be an object");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: ["purge"], at: 1 }), "op.kind must be patch, rec, purge or full");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "full" }), null);
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "patch", b: hh, h: hh, p: {} }), null);
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "patch", b: "x", h: hh, p: {} }), "a patch needs its b and h hashes");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "patch", b: hh, h: { toString: 1 }, p: {} }), "a patch needs its b and h hashes");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "patch", b: hh, h: hh, p: { zz: 1 } }), "unknown patch part zz");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "rec", b: "", h: hh, rec: { id: "t" } }), null);
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "rec", b: hh, h: hh, rec: { id: "t" } }), null);
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "rec", b: "x", h: hh, rec: { id: "t" } }), "a record op needs its h hash");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "rec", b: "", h: "x", rec: { id: "t" } }), "a record op needs its h hash");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "rec", b: "", h: hh, rec: [] }), "op.rec must be the record with that id");
  assert.strictEqual(DL.checkOp({ coll: "tasks", id: "t", kind: "rec", b: "", h: hh, rec: { id: "u" } }), "op.rec must be the record with that id");
  // checkEntry: ops at exactly the cap, a bad op inside, caps.maxOps, at 0
  const e = { id: H.encode(T0, 0, "n1"), at: 0, node: "n1", seq: 1, ops: Array(DL.MAX_ENTRY_OPS).fill({ coll: "tasks", id: "t", kind: "purge", at: 1 }) };
  assert.strictEqual(DL.checkEntry(e), null, "at 0 and exactly MAX_ENTRY_OPS ops");
  assert.strictEqual(DL.checkEntry([]), "an entry must be an object");
  assert.strictEqual(DL.checkEntry(Object.assign({}, e, { ops: [{ coll: "tasks", id: "t", kind: "purge", at: "x" }] })), "a purge needs its time");
  assert.strictEqual(DL.checkEntry(Object.assign({}, e, { ops: e.ops.slice(0, 3) }), { maxOps: 2 }), "entry.ops must list at most 2 ops");
  // settings parts, digests (fixed values: the digest is compared across devices and the server)
  assert.deepStrictEqual(DL.settingsPart({ settings: { a: 1 } }, "a"), { v: 1, m: 0 });
  assert.deepStrictEqual(DL.settingsPart({ settings: { a: 1 }, settingsMeta: { a: 5 }, settingsTombstones: { a: { x: 1 } } }, "a"), { v: 1, m: 5, t: { x: 1 } });
  assert.strictEqual(DL.digest([]), DL.DIGEST0);
  assert.strictEqual(DL.digest([["tasks", "t1", "{\"id\":\"t1\"}"]]), "f546fc535e58c146");
  assert.strictEqual(DL.digest([["tasks", "t1", "{\"id\":\"t1\"}"], ["pages", "p", "{}"]]), "efd74ab59479eb99");
  assert.strictEqual(DL.digest([["pages", "p", "{}"], ["tasks", "t1", "{\"id\":\"t1\"}"]]), "efd74ab59479eb99", "order independent");
  assert.strictEqual(DL.digestAdd("efd74ab59479eb99", "pages", "p", "{}"), "f546fc535e58c146", "adding a record twice removes it");
  assert.strictEqual(DL.digestAdd("", "tasks", "t1", "{}"), "30e83dbdc9e73780", "an empty digest reads as zero");
});

(async () => {
  for (const [name, fn] of tests) { const t0 = realNow(); await fn(); n++; console.log(`  ok - ${name} (${realNow() - t0} ms)`); }
  console.log(`sync-delta.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
