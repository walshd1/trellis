"use strict";
/* The simulated sync world of the convergence tests (clean code audit TST-17: it lived inside crdt-converge.test.js, which
   six other tests required as a library). World(seed, kinds, opts) builds devices that each run the real code (their own
   js/core/store.js, js/sync/crdt.js stamper and op log, lib/sync-merge.js; old-format devices the frozen pre-CRDT merge of
   sync-merge-pre-crdt.js), the server copy, the sync folder and a skewed clock; checkOracle(W, seed) checks "no lost
   edit" after quiescence. realServer(W, env) runs server/src/service.js in this process on a temporary directory and
   deltaDevices(W, srv, opts) gives a world's devices delta, snapshot and encrypted sync against it; initEncKey() derives
   the key the encrypted devices use (once per process). Seed counts and step counts stay with each test.
   Used by crdt-converge.test.js, p2p-converge.test.js, p2p-gc.test.js, p2p-lan.test.js, r13.test.js, r15.test.js,
   r16.test.js and fixtures/p2p-world.js. */
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const SM = require("../../lib/sync-merge.js");
const CF = SM.CF;
/** Fields merged per item or block (CRDT step 2): the oracle follows each item. */
const FAM = (coll, f) => !!CF.kindOf(coll, f) && CF.kindOf(coll, f) !== "log";
const OLD = require("./sync-merge-pre-crdt.js");
const C = require("../../js/sync/crdt.js");
const H = require("../../lib/hlc.js");
let SRV = null;
if (fs.existsSync(path.join(__dirname, "..", "..", "..", "server", "vendor", "sync-merge.js"))) SRV = require("../../../server/src/merge.js");
const serverMerge = (a, b, now) => (SRV ? SRV.mergeSnapshots(a, b, { now }) : SM.mergeSnapshots(a, b, { now })).snapshot;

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
    delete require.cache[require.resolve("../../js/core/store.js")]; const Store = require("../../js/core/store.js");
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

const DSN = require("../../js/sync/sync-delta.js");
const TSY = require("../../js/sync/sync.js");
const SRVDIR = path.join(__dirname, "..", "..", "..", "server");
const HAS_SRV = !!SRV && fs.existsSync(path.join(SRVDIR, "src", "delta.js")) && fs.existsSync(path.join(SRVDIR, "vendor", "sync-delta.js"));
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

/** Derive the key the encrypted devices of deltaDevices({enc: true}) use (slow: call once, before the first world). */
async function initEncKey() { if (!EKEY) EKEY = await TSY.deriveKey("converge passphrase", ESALT, TSY.ENC_ITER); return EKEY; }

module.exports = { SM, CF, FAM, OLD, C, H, SRV, serverMerge, T0, COLLS, FIELDS, realNow, clone, stable, rng, emptySnap, World, checkOracle, DSN, TSY, SRVDIR, HAS_SRV, DTOKEN, DNS, ESALT, realServer, asHttp, deltaDevices, initEncKey };
