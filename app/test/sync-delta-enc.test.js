/* Encrypted delta sync (CONTRACT.md "Encrypted relay"; js/sync/sync-delta.js encSync, js/sync/sync.js Keyring sealBatch / openBatch /
   runEncSnapshot, server/src/delta.js handleEnc) against the real sync server, with a hostile server simulated by changing
   its answers on the way to the device.
     DE-01 encrypted devices sync by sealed batches: they converge; the server never holds a readable title; one edit is one batch
     DE-02 replay: an old batch delivered again (and a forked second batch under a used seq) is refused (code replay)
     DE-03 a dropped batch (gap) and two batches of one device reordered are refused (code gap)
     DE-04 a batch moved to another device or seq does not open (code tampered)
     DE-05 a batch withheld while a later batch of another device says it was seen: refused (code withheld)
     DE-06 a plain batch while encryption is on: refused (code plaintext_rejected); a plain delta to an encrypted space: 409
     DE-07 compaction: the relay asks for it, a device uploads a sealed snapshot with the vector it covers, the covered batches
           go; a device whose vector needs them reads the snapshot (truncated) and converges
     DE-08 an older encrypted client (snapshot exchange only) with new ones: everyone converges (new sealed snapshots are read)
     DE-09 a lost answer: the same sealed batch is sent again and the server stores it once
     DE-10 keyring rules: a batch under a salt this device has no key for asks for the passphrase
     DE-11 red team R6-03: a server that inflates the coverage vector of an older client's (vectorless) sealed snapshot cannot
           make a peer's genuine batches replays: the vector is a claim, the node re-anchors on its first authenticated batch,
           replays are still refused; a snapshot written on that base is sealed partial
     CSP-01 encryption on and no delta exchange (a 404 from the delta route, remembered; clocks off): the fallback is the
           sealed snapshot exchange, never the plain one (env.snapshot); an engine without a sealed exchange stops
   Run: node app/test/sync-delta-enc.test.js */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const SM = require("../lib/sync-merge.js");
const C = require("../js/sync/crdt.js");
const H = require("../lib/hlc.js");
const DS = require("../js/sync/sync-delta.js");
const TS = require("../js/sync/sync.js");
const SERVER = path.join(__dirname, "..", "..", "server");
const has = fs.existsSync(path.join(SERVER, "src", "app.js")) && fs.existsSync(path.join(SERVER, "vendor", "sync-delta.js"));
const TOKEN = "delta-enc-token-0123456789abcdefgh";
const COLLS = ["tasks", "projects", "pages"];
const SALT = "c2FsdC1mb3ItdGVzdHMtMTI=";
const clone = o => JSON.parse(JSON.stringify(o));
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}
let KEY = null;
async function server(env = {}) {
  const { loadConfig } = require(path.join(SERVER, "src", "config.js")); const { createApp } = require(path.join(SERVER, "src", "app.js")); const { createLogger } = require(path.join(SERVER, "src", "log.js"));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "delta-enc-"));
  const app = createApp(loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0" }, env)), { logger: createLogger("silent") });
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (method, p, body, headers = {}) => { const res = await fetch(base + p, { method, headers: Object.assign({ Authorization: "Bearer " + TOKEN }, body !== undefined ? { "Content-Type": "application/json" } : {}, headers), body: body !== undefined ? JSON.stringify(body) : undefined }); const text = await res.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; } return { status: res.status, json, text, etag: res.headers.get("etag") }; };
  return { base, call, dataDir, close: async () => { await new Promise(r => app.server.close(r)); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** A device with sync encryption on (a Keyring holding the passphrase's key for the library's salt). */
function device(srv, name, opts = {}) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); COLLS.forEach(c => Store.commitAtLoad(c));
  const m = { deviceId: name, hlcNode: H.newNode(() => Math.random()) }; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => { m[k] = v; }, all: () => Object.assign({}, m) };
  Store.on("change", cs => cs.ops.forEach(op => { if (op.kind === "delete" && op.coll !== "settings") { const tb = Object.assign({}, m.tombstones || {}); tb[op.id] = Math.max(tb[op.id] || 0, (op.rec && op.rec.deletedAt) || Date.now()); m.tombstones = tb; } }), Store.PRIO.PERSIST);
  const ops = new Map(); const crdt = C.create({ store: Store, meta, backend: () => ({ putOps: es => es.forEach(e => ops.set(e.id, e)), delOps: ids => ids.forEach(id => ops.delete(id)), readOps: async () => [...ops.values()] }) }); crdt.install();
  const ring = TS.Keyring({ on: true, salt: opts.salt || SALT, iterations: TS.ENC_ITER, seenV2: false }); ring.setKey(opts.salt || SALT, KEY);
  const D = { name, Store, S, m, meta, crdt, ring, srv, wire: [], old: !!opts.old, hook: null };
  const state = () => ({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: S.settings });
  const build = () => { const r = SM.buildSnapshotFrom(state(), m, Date.now()); Object.assign(m, r.meta); return r.snapshot; };
  const apply = (merged, base) => {
    const plan = SM.planApply(state(), merged, { base }); const out = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => out.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => out.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
    if (Object.keys(plan.settings).length) out.push({ coll: "settings", patch: plan.settings });
    Store.applyRemote(out); Object.assign(m, SM.trackAfterApply(m, merged));
  };
  const client = {
    pull: async () => { const g = await D.srv.call("GET", "/v1/data"); D.wire.push(["GET", g.text.length]); return { snapshot: g.json, etag: g.etag }; },
    push: async (body, o = {}) => { const r = await D.srv.call("PUT", "/v1/data" + (o.query ? "?" + o.query : ""), body, o.ifMatch ? { "If-Match": o.ifMatch } : {}); D.wire.push(["PUT", JSON.stringify(body).length]); if (r.status !== 200) throw { status: r.status, body: r.json }; return Object.assign({}, r.json, { etag: r.etag }); },
  };
  D.encSnapshot = async ({ force, vector, claim, node, key }) => { const local = build(); const r = await TS.runEncSnapshot({ client, local, vector, claim, force, node, key, codec: ring }); apply(r.merged, local); await crdt.oplog.compact(crdt.oplog.mark()); return r; };
  D.oldSync = async () => { const local = build(); const r = await TS.runServerSync({ client, local, codec: ring }); apply(r.merged, local); };
  D.engine = () => DS.create({ store: Store, oplog: crdt.oplog, meta, node: crdt.node, key: "srv|" + D.srv.base, codec: ring, applyRemote: o => Store.applyRemote(o),
    request: async body => { const r = await D.srv.call("POST", "/v1/delta", body); D.wire.push(["DELTA", JSON.stringify(body).length + r.text.length]); if (r.status !== 200) throw { status: r.status, body: r.json }; let json = r.json; if (D.hook) json = await D.hook(json, body) || json; return { json, bytes: r.text.length, sent: JSON.stringify(body).length }; },
    snapshot: () => D.oldSync(), encSnapshot: o => D.encSnapshot(o), settings: () => S.settings, skip: () => [], enabled: () => crdt.enabled() });
  D.sync = async () => { D.wire = []; if (D.old) { await D.oldSync(); return { mode: "snapshot" }; } return D.engine().sync(); };
  D.put = (coll, rec) => Store.put(coll, rec);
  D.edit = (coll, id, f) => { const r = Store.get(coll, id); f(r); Store.put(coll, r); };
  D.records = () => { const o = {}; COLLS.forEach(c => { o[c] = clone(Store.all(c)); }); return o; };
  return D;
}
const same = (devs, msg) => { const ref = stable(devs[0].records()); devs.forEach(D => assert.strictEqual(stable(D.records()), ref, `${msg}: ${D.name} holds ${devs[0].name}'s records`)); };
const rejects = async (p, code, msg) => { let e = null; try { await p; } catch (x) { e = x; } assert.ok(e && e.code === code, `${msg}: expected code ${code}, got ${e ? e.code || e.message : "no error"}`); };
const settle = async devs => { for (let i = 0; i < 3; i++) for (const D of devs) await D.sync(); };

let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

ok("DE-01 encrypted devices sync by sealed batches: converge, the server holds nothing readable, one edit is one small batch", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), B = device(srv, "B"), Cd = device(srv, "C");
    for (let i = 0; i < 50; i++) A.put("tasks", { id: "t" + i, title: "Secret plan " + i, notes: "classified ".repeat(30) });
    let r = await A.sync(); assert.strictEqual(r.fallback, "epoch"); assert.strictEqual(r.wrote, true, "the first device writes the sealed snapshot");
    await settle([A, B, Cd]); same([A, B, Cd], "after the first syncs");
    assert.ok(B.Store.get("tasks", "t7"), "B has A's tasks");
    A.edit("tasks", "t7", t => { t.title = "Secret plan 7 (edited)"; });
    r = await A.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(r.pushed, 1, "one sealed batch");
    const up = A.wire.filter(w => w[0] === "DELTA").reduce((x, w) => x + w[1], 0); assert.ok(up < 6000, `one edit travels as ${up} bytes`);
    r = await B.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(B.Store.get("tasks", "t7").title, "Secret plan 7 (edited)");
    B.edit("tasks", "t3", t => { t.due = "2026-12-01"; }); Cd.edit("tasks", "t3", t => { t.priority = 2; });
    await settle([A, B, Cd]); same([A, B, Cd], "after concurrent edits");
    assert.strictEqual(A.Store.get("tasks", "t3").due, "2026-12-01"); assert.strictEqual(A.Store.get("tasks", "t3").priority, 2, "both concurrent edits survive");
    const ns = fs.readdirSync(srv.dataDir).find(d => /^[0-9a-f]{64}$/.test(d));
    for (const f of ["data.json", "delta.json"]) { const t = fs.readFileSync(path.join(srv.dataDir, ns, f), "utf8"); assert.ok(!/Secret plan|classified/.test(t), f + " holds no readable title"); }
    const relay = JSON.parse(fs.readFileSync(path.join(srv.dataDir, ns, "delta.json"), "utf8"));
    assert.strictEqual(relay.mode, "enc"); assert.ok(relay.batches.every(b => b.env.v === 3 && b.env.node === b.node && b.env.seq === b.seq), "batches stored by node and seq");
  } finally { await srv.close(); }
});

/** Two devices in sync, then A writes `count` batches (one edit each) that B has not seen. */
async function setup(srv, count) {
  const A = device(srv, "A"), B = device(srv, "B");
  A.put("tasks", { id: "base", title: "base" }); await settle([A, B]);
  for (let i = 0; i < count; i++) { A.put("tasks", { id: "a" + i, title: "a" + i }); assert.strictEqual((await A.sync()).pushed, 1); }
  return { A, B };
}
ok("DE-02 replay: an old batch delivered again, or a forked batch under a used seq, is refused", async () => {
  const srv = await server();
  try {
    const { A, B } = await setup(srv, 2);
    let seen = null; B.hook = json => { if (json.batches && json.batches.length) seen = clone(json.batches); };
    await B.sync(); assert.ok(seen && seen.length === 2, "B got A's two batches");
    A.put("tasks", { id: "a2", title: "a2" }); await A.sync();
    B.hook = json => { json.batches = seen.slice(0, 1).concat(json.batches); return json; };
    await rejects(B.engine().sync(), "replay", "an old batch again");
    // a forked writer: another genuine batch under a seq B already applied (sealed with the key: only a passphrase holder
    // could make one; the server cannot). Changing the clear seq of a batch instead breaks its seal (DE-04)
    A.ring.configure({ bseq: seen[0].seq - 1, bpend: null }); const fork = await A.ring.sealBatch(JSON.stringify({ recs: [] }), { node: A.crdt.node, vector: {} });
    assert.strictEqual(fork.seq, seen[0].seq);
    B.hook = json => { json.batches = [fork]; return json; };
    await rejects(B.engine().sync(), "replay", "a second batch under a seq already applied");
  } finally { await srv.close(); }
});

ok("DE-03 a dropped batch and two batches of one device reordered are refused (gap)", async () => {
  const srv = await server();
  try {
    const { B } = await setup(srv, 3);
    B.hook = json => { json.batches = json.batches.filter((b, i) => i !== 1); return json; };
    await rejects(B.engine().sync(), "gap", "the middle batch dropped");
    B.hook = json => { assert.ok(json.batches.length >= 2, "two batches left (the first was applied before the gap)"); const [x, y, ...rest] = json.batches; json.batches = [y, x, ...rest]; return json; };
    await rejects(B.engine().sync(), "gap", "batches of one device reordered");
    B.hook = null; const r = await B.sync(); assert.strictEqual(r.mode, "delta"); assert.ok(B.Store.get("tasks", "a2"), "an honest answer is used");
  } finally { await srv.close(); }
});

ok("DE-04 a batch moved to another device or position does not open (tampered)", async () => {
  const srv = await server();
  try {
    const { A, B } = await setup(srv, 1);
    const C2 = device(srv, "C2"); await C2.sync();
    B.hook = json => { json.batches = json.batches.map(b => Object.assign({}, b, { node: C2.crdt.node })); return json; };
    await rejects(B.engine().sync(), "tampered", "moved to another device");
    B.hook = json => { json.batches = json.batches.map(b => Object.assign({}, b, { seq: b.seq })).map(b => { const x = Buffer.from(b.data, "base64"); x[5] ^= 1; return Object.assign(b, { data: x.toString("base64") }); }); return json; };
    await rejects(B.engine().sync(), "tampered", "changed in transit");
    void A;
  } finally { await srv.close(); }
});

ok("DE-05 a batch withheld while a later batch of another device says it was seen is refused (withheld)", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), B = device(srv, "B"), Cd = device(srv, "C");
    A.put("tasks", { id: "base", title: "base" }); await settle([A, B, Cd]);
    A.put("tasks", { id: "a1", title: "a1" }); await A.sync();
    await B.sync(); B.edit("tasks", "a1", t => { t.due = "2026-12-01"; }); await B.sync(); // B's batch says it had A's batch
    Cd.hook = json => { json.batches = json.batches.filter(b => b.node !== A.crdt.node); json.vector = Object.assign({}, json.vector, { [A.crdt.node]: 0 }); return json; };
    await rejects(Cd.engine().sync(), "withheld", "A's batch held back");
  } finally { await srv.close(); }
});

ok("DE-06 a plain batch while encryption is on is refused; a plain delta to an encrypted space is refused by the server", async () => {
  const srv = await server();
  try {
    const { B } = await setup(srv, 1);
    B.hook = json => { json.batches = [{ recs: [{ coll: "tasks", id: "evil", rec: { id: "evil", title: "injected" } }] }]; return json; };
    await rejects(B.engine().sync(), "plaintext_rejected", "a plain batch");
    assert.strictEqual(B.Store.get("tasks", "evil"), undefined, "nothing of it was used");
    const r = await srv.call("POST", "/v1/delta", { v: 1, node: "plainnode", entries: [] }); assert.strictEqual(r.status, 409); assert.strictEqual(r.json.code, "encrypted");
  } finally { await srv.close(); }
});

ok("DE-07 compaction: a sealed snapshot with the vector it covers drops the covered batches; a lagging device reads it (truncated) and converges", async () => {
  const srv = await server({ TRELLIS_SYNC_RELAY_MAX_BATCHES: "8" });
  try {
    const A = device(srv, "A"), B = device(srv, "B");
    A.put("tasks", { id: "base", title: "base" }); await settle([A, B]);
    let compacted = false;
    for (let i = 0; i < 7; i++) { A.put("tasks", { id: "c" + i, title: "c" + i }); const r = await A.sync(); if (r.fallback === "compact") compacted = true; }
    assert.ok(compacted, "the relay asked for a compaction and A uploaded a sealed snapshot");
    const ns = fs.readdirSync(srv.dataDir).find(d => /^[0-9a-f]{64}$/.test(d));
    const relay = JSON.parse(fs.readFileSync(path.join(srv.dataDir, ns, "delta.json"), "utf8"));
    assert.ok(relay.batches.length < 7 && Object.keys(relay.floor).length, "covered batches were dropped: " + relay.batches.length);
    const r = await B.sync(); assert.ok(["truncated", "snapshot"].includes(r.fallback), "B reads the snapshot: " + r.fallback);
    await settle([A, B]); same([A, B], "after compaction"); assert.ok(B.Store.get("tasks", "c6"));
  } finally { await srv.close(); }
});

ok("CSP-01 the encrypted engine's fallback (a 404 from the delta route, clocks off) is the sealed snapshot, never the plain exchange", async () => {
  const srv = await server();
  const puts = []; const call0 = srv.call;
  srv.call = async (method, p, body, headers) => { if (method === "PUT") puts.push(JSON.stringify(body)); return call0(method, p, body, headers); };
  try {
    const A = device(srv, "A");
    A.put("tasks", { id: "s1", title: "Sealed launch plan" });
    assert.strictEqual((await A.sync()).fallback, "epoch");
    let plain = 0, on = true;
    const eng = (o = {}) => DS.create({ store: A.Store, oplog: A.crdt.oplog, meta: A.meta, node: A.crdt.node, key: "srv|" + srv.base, codec: A.ring, applyRemote: x => A.Store.applyRemote(x),
      request: async () => { throw { status: 404, body: { code: "route_unknown" } }; }, // a server without the delta route (or one that hides it)
      snapshot: async () => { plain++; return { delta: null }; }, encSnapshot: o.noEnc ? undefined : x => A.encSnapshot(x), settings: () => A.S.settings, skip: () => [], enabled: () => on });
    A.edit("tasks", "s1", t => { t.notes = "still secret"; });
    let r = await eng().sync();
    assert.strictEqual(r.fallback, "unsupported"); assert.strictEqual(r.enc, true); assert.strictEqual(plain, 0, "the plain exchange is never used");
    r = await eng().sync(); assert.strictEqual(r.fallback, "unsupported", "remembered for a while"); assert.strictEqual(plain, 0);
    const st = A.meta.get("deltaSync", {}); Object.values(st).forEach(v => { if (v && v.unsupported) delete v.unsupported; }); A.meta.set("deltaSync", st);
    on = false; r = await eng().sync(); assert.strictEqual(r.fallback, "disabled"); assert.strictEqual(plain, 0, "clocks off: sealed too");
    await assert.rejects(eng({ noEnc: true }).sync(), "no sealed exchange: the sync stops"); assert.strictEqual(plain, 0);
    assert.ok(puts.length >= 3, "the sealed snapshots went up");
    assert.ok(puts.every(b => !/Sealed launch plan|still secret/.test(b)), "nothing readable left the device");
    const ns = fs.readdirSync(srv.dataDir).find(d => /^[0-9a-f]{64}$/.test(d));
    assert.ok(!/Sealed launch plan|still secret/.test(fs.readFileSync(path.join(srv.dataDir, ns, "data.json"), "utf8")));
    const B = device(srv, "B"); await B.sync(); assert.strictEqual(B.Store.get("tasks", "s1").notes, "still secret", "another device reads the sealed fallback's write");
  } finally { await srv.close(); }
});

ok("DE-08 an older encrypted client (snapshot exchange only) with new ones: everyone converges", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), O = device(srv, "O", { old: true }), B = device(srv, "B");
    A.put("tasks", { id: "a", title: "a" }); O.put("tasks", { id: "o", title: "o" }); B.put("tasks", { id: "b", title: "b" });
    await settle([A, O, B]);
    O.edit("tasks", "a", t => { t.title = "edited by the old client"; }); A.edit("tasks", "b", t => { t.due = "2026-12-24"; }); B.edit("tasks", "o", t => { t.priority = 3; });
    await settle([O, A, B]); await settle([A, O, B]);
    same([A, O, B], "old and new encrypted clients");
    assert.strictEqual(B.Store.get("tasks", "a").title, "edited by the old client"); assert.strictEqual(O.Store.get("tasks", "b").due, "2026-12-24");
  } finally { await srv.close(); }
});

ok("DE-11 R6-03: an inflated coverage vector for a vectorless snapshot does not lock out genuine batches; replays are still refused", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), O = device(srv, "O", { old: true }), B = device(srv, "B");
    A.put("tasks", { id: "base", title: "base" }); await settle([A, O, B]); await settle([A, B]);
    const seen = []; B.hook = json => { (json.batches || []).forEach(b => seen.push(clone(b))); };
    for (let i = 0; i < 2; i++) { A.put("tasks", { id: "a" + i, title: "a" + i }); assert.strictEqual((await A.sync()).pushed, 1); }
    const rb = await B.sync(); assert.ok(seen.length >= 2 && B.Store.get("tasks", "a1"), "B applied A's batches (" + JSON.stringify(rb) + ")");
    const old = seen.filter(b => b.node === A.crdt.node).pop();
    B.meta.set("deltaSnap", true); await B.sync(); await settle([A, B]); await settle([A, B]); // a sealed snapshot holds A's batches
    // an older client writes a sealed snapshot with no vector; the server then names an inflated coverage for A
    O.put("tasks", { id: "o1", title: "from the old client" }); await O.sync();
    const oSnap = await srv.call("GET", "/v1/data");
    const node = A.crdt.node, HUGE = 99999; let replay = null;
    A.hook = json => { delete json.snap; return json; }; // (A goes on pushing batches without reading the new snapshot)
    B.hook = async (json, body) => {
      if (json.snap) json.snap = Object.assign({}, json.snap, { vector: Object.assign({}, json.snap.vector, { [node]: HUGE }) });
      if ((Number(body.vector && body.vector[node]) || 0) >= HUGE) { // B asks from the inflated position: the server hands out A's real batches all the same
        const real = await srv.call("POST", "/v1/delta", Object.assign({}, body, { batch: undefined, vector: Object.assign({}, body.vector, { [node]: Number(B.ring.state().bseen[node]) || 0 }) }));
        json.batches = real.json.batches || [];
      }
      if (replay) { json.batches = [replay].concat(json.batches || []); replay = null; }
      return json;
    };
    await B.sync(); assert.ok(B.Store.get("tasks", "o1"), "B read the older client's snapshot");
    const st = B.m.deltaSync[Object.keys(B.m.deltaSync).find(k => /\|enc$/.test(k))] || {};
    assert.ok(!(Number((st.vector || {})[node]) >= HUGE), "the server's coverage is not taken as authenticated");
    // A's next genuine batch reaches B
    A.put("tasks", { id: "a9", title: "genuine after the snapshot" }); const ra = await A.sync(); assert.strictEqual(ra.pushed, 1, JSON.stringify(ra));
    const r = await B.sync(); assert.strictEqual(r.mode, "delta");
    assert.strictEqual(B.Store.get("tasks", "a9") && B.Store.get("tasks", "a9").title, "genuine after the snapshot", "the genuine batch was applied");
    // the authenticated path still holds: an old batch of A delivered again is refused
    replay = old; await rejects(B.sync(), "replay", "an old batch after re-anchoring");
    // a snapshot B writes on that base is sealed partial (readers keep treating the server's coverage as a claim)
    const w = await TS.runEncSnapshot({ client: { pull: async () => ({ snapshot: oSnap.json, etag: oSnap.etag }), push: async () => ({ etag: "x" }) }, local: SM.buildSnapshotFrom({ tasks: B.Store.all("tasks"), projects: {}, pages: {}, settings: {} }, B.m, Date.now()).snapshot, vector: {}, claim: { [node]: HUGE }, force: true, codec: B.ring });
    assert.strictEqual(w.partial, true, "written partial while the claim goes past its sealed vector");
  } finally { await srv.close(); }
});

ok("DE-09 a lost answer: the same sealed batch goes again and the server stores it once", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"); A.put("tasks", { id: "x", title: "x" }); await A.sync(); await A.sync();
    A.put("tasks", { id: "y", title: "y" });
    let lose = true; A.hook = json => { if (lose) { lose = false; throw { status: 0, message: "connection reset" }; } return json; };
    await assert.rejects(A.engine().sync()); A.hook = null;
    const pend = A.ring.pendingBatch(); assert.ok(pend, "the sealed batch is kept");
    const r = await A.sync(); assert.strictEqual(r.mode, "delta");
    const ns = fs.readdirSync(srv.dataDir).find(d => /^[0-9a-f]{64}$/.test(d)); const relay = JSON.parse(fs.readFileSync(path.join(srv.dataDir, ns, "delta.json"), "utf8"));
    assert.strictEqual(relay.batches.filter(b => b.seq === pend.seq).length, 1, "stored once"); assert.strictEqual(A.ring.pendingBatch(), null);
  } finally { await srv.close(); }
});

ok("DE-10 keyring rules: a batch under a salt this device has no key for asks for the passphrase", async () => {
  const srv = await server();
  try {
    const { B } = await setup(srv, 1);
    B.ring.forget(SALT);
    await rejects(B.engine().sync(), "needs_passphrase", "no key for the library's salt");
  } finally { await srv.close(); }
});

(async () => {
  if (!has) { return skip("sync-delta-enc.test.js", "no server/ checkout"); }
  KEY = await TS.deriveKey("correct horse battery staple", SALT, TS.ENC_ITER);
  for (const [name, fn] of tests) { const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`sync-delta-enc.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
