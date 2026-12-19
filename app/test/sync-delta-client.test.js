/* The device side of delta sync (js/sync/sync-delta.js) against the real sync server (server/src/app.js in this process; CONTRACT.md
   "Delta sync"). Devices are the real code: js/core/store.js, the js/sync/crdt.js stamper and op log, lib/sync-merge.js for the snapshot
   exchange they fall back to (as the app's selfhosted-web provider does: PUT /v1/data?delta=<node>:<seq>, then the merged copy
   through planApply).
     DC-01 two devices edit and sync by delta: they converge, only the changed records travel, the op log is compacted
     DC-02 every fallback: a new device (epoch), a truncated server log, a truncated op log (oplogTrunc), a write the log could
           not describe (deltaSnap), a digest mismatch (divergence), an older server without the endpoint (404, remembered);
           after each the vector is reset and the next sync is a delta again
     DC-03 concurrent edits of one record on two devices (need / full / merged): both edits survive everywhere
     DC-04 old clients (snapshot sync only) and new ones against a new server, new ones against an old server: all converge
     DC-05 settings keys travel by delta with their stamps; a key changed during the sync is not overwritten
     DC-06 idempotence on the wire: a lost answer (the push is resent) changes nothing
     DC-07 red team R6-01: a peer that names another device's node (PUT ?delta=<victim>:<huge>, a forged push or ack under its
           node id) neither suppresses that device's pushes nor forces it off delta sync
   Run: node app/test/sync-delta-client.test.js */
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
const SERVER = path.join(__dirname, "..", "..", "server");
const has = fs.existsSync(path.join(SERVER, "src", "app.js")) && fs.existsSync(path.join(SERVER, "vendor", "sync-delta.js"));
const TOKEN = "delta-client-token-0123456789abcdef";
const COLLS = ["tasks", "projects", "pages"];
const clone = o => JSON.parse(JSON.stringify(o));
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}

async function server(env = {}) {
  const { loadConfig } = require(path.join(SERVER, "src", "config.js")); const { createApp } = require(path.join(SERVER, "src", "app.js")); const { createLogger } = require(path.join(SERVER, "src", "log.js"));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "delta-client-"));
  const app = createApp(loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0" }, env)), { logger: createLogger("silent") });
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (method, p, body) => { const res = await fetch(base + p, { method, headers: Object.assign({ Authorization: "Bearer " + TOKEN }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined }); const text = await res.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; } return { status: res.status, json, text }; };
  return { base, call, dataDir, close: async () => { await new Promise(r => app.server.close(r)); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

/** A device: real Store + stamper + op log; delta sync (js/sync/sync-delta.js) or the snapshot exchange (old: snapshot only). */
function device(srv, name, opts = {}) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); COLLS.forEach(c => Store.commitAtLoad(c));
  const m = { deviceId: name, hlcNode: H.newNode(() => Math.random()) }; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => { m[k] = v; }, all: () => Object.assign({}, m) };
  Store.on("change", cs => cs.ops.forEach(op => { if (op.kind === "delete" && op.coll !== "settings") { const tb = Object.assign({}, m.tombstones || {}); tb[op.id] = Math.max(tb[op.id] || 0, (op.rec && op.rec.deletedAt) || Date.now()); m.tombstones = tb; } }), Store.PRIO.PERSIST);
  const ops = new Map(); const crdt = C.create({ store: Store, meta, backend: () => ({ putOps: es => es.forEach(e => ops.set(e.id, e)), delOps: ids => ids.forEach(id => ops.delete(id)), readOps: async () => [...ops.values()] }) }); crdt.install();
  const D = { name, Store, S, m, meta, crdt, srv, wire: [], old: !!opts.old };
  const state = () => ({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: S.settings });
  /** The snapshot exchange (the app's selfhosted-web provider + applySnapshot): PUT /v1/data?delta=..., then the merged copy. */
  D.snapshot = async seq => {
    const r = SM.buildSnapshotFrom(state(), m, Date.now()); Object.assign(m, r.meta); const local = r.snapshot;
    const put = await D.srv.call("PUT", "/v1/data" + (seq != null && !D.old ? "?delta=" + crdt.node + ":" + seq + "&dk=" + DS.nodeKey(meta, crdt.node) : ""), local); D.wire.push(["PUT", JSON.stringify(local).length]);
    if (put.status !== 200) throw { status: put.status, message: JSON.stringify(put.json) };
    let merged = local;
    if (!put.json.upToDate) { const g = await D.srv.call("GET", "/v1/data"); D.wire.push(["GET", g.text.length]); merged = Object.assign({ projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, g.json); }
    const plan = SM.planApply(state(), merged, { base: local }); const opsOut = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => opsOut.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => opsOut.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
    if (Object.keys(plan.settings).length) opsOut.push({ coll: "settings", patch: plan.settings });
    Store.applyRemote(opsOut); Object.assign(m, SM.trackAfterApply(m, merged));
    await crdt.oplog.compact(crdt.oplog.mark());
    return { delta: put.json.delta || null };
  };
  D.engine = () => DS.create({ store: Store, oplog: crdt.oplog, meta, node: crdt.node, key: opts.key || "srv|" + D.srv.base, applyRemote: o => Store.applyRemote(o),
    request: async body => { const r = await D.srv.call("POST", "/v1/delta", body); D.wire.push(["DELTA", JSON.stringify(body).length + r.text.length]); if (r.status !== 200) throw { status: r.status, body: r.json }; return { json: r.json, bytes: r.text.length, sent: JSON.stringify(body).length }; },
    snapshot: seq => D.snapshot(seq), settings: () => S.settings, skip: () => [], enabled: () => crdt.enabled() });
  D.sync = async () => { D.wire = []; if (D.old) { await D.snapshot(null); return { mode: "snapshot" }; } return D.engine().sync(); };
  D.put = (coll, rec) => Store.put(coll, rec);
  D.edit = (coll, id, f) => { const r = Store.get(coll, id); f(r); Store.put(coll, r); };
  D.records = () => { const o = {}; COLLS.forEach(c => { o[c] = clone(Store.all(c)); }); return o; };
  return D;
}
const srvRecords = async srv => { const g = (await srv.call("GET", "/v1/data")).json; const o = {}; COLLS.forEach(c => { o[c] = g[c] || {}; }); return o; };
async function converged(devs, srv, msg) {
  const ref = stable(await srvRecords(srv));
  devs.forEach(D => assert.strictEqual(stable(D.records()), ref, `${msg}: ${D.name} holds the server's records`));
}

let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

ok("DC-01 two devices edit and sync by delta: converge, only the changed records travel, the op log is compacted", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), B = device(srv, "B");
    for (let i = 0; i < 300; i++) A.put("tasks", { id: "t" + i, title: "Task " + i, notes: "notes ".repeat(40), status: "next" });
    let r = await A.sync(); assert.strictEqual(r.mode, "snapshot"); assert.strictEqual(r.fallback, "epoch", "a new device starts from a snapshot");
    r = await B.sync(); assert.strictEqual(r.mode, "snapshot");
    r = await A.sync(); assert.strictEqual(r.mode, "delta", "then by delta"); assert.ok(r.digest, "digests compared");
    A.edit("tasks", "t7", t => { t.title = "Task 7 (edited)"; });
    r = await A.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(r.pushed, 1);
    const sent = A.wire.reduce((x, w) => x + w[1], 0); const snap = JSON.stringify((await srv.call("GET", "/v1/data")).json).length;
    assert.ok(sent < 3000, `a one-field edit travels as ${sent} bytes (the snapshot is ${snap})`);
    r = await B.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(r.applied, 1);
    assert.strictEqual(B.Store.get("tasks", "t7").title, "Task 7 (edited)");
    assert.ok(B.wire.reduce((x, w) => x + w[1], 0) < 3000, "and arrives as a patch");
    assert.strictEqual((await A.crdt.oplog.read()).length, 0, "acknowledged entries are compacted");
    await converged([A, B], srv, "after delta syncs");
  } finally { await srv.close(); }
});

ok("DC-02 fallbacks: epoch, truncated, oplogTrunc, deltaSnap, digest, an older server (404): each resets the vector, and the next sync is a delta", async () => {
  const srv = await server({ TRELLIS_SYNC_DELTA_MAX_ENTRIES: "4" });
  try {
    const A = device(srv, "A"), B = device(srv, "B");
    A.put("tasks", { id: "a", title: "a" }); await A.sync(); await B.sync(); await A.sync(); await B.sync();
    // truncated: A writes more entries than the server keeps while B is away
    for (let i = 0; i < 6; i++) { A.put("tasks", { id: "x" + i, title: "x" }); assert.strictEqual((await A.sync()).mode, "delta"); }
    let r = await B.sync(); assert.strictEqual(r.fallback, "truncated"); assert.ok(B.Store.get("tasks", "x5"), "the snapshot brought everything");
    r = await B.sync(); assert.strictEqual(r.mode, "delta", "vector reset: delta again");
    // oplogTrunc: B's op log dropped entries the server never acknowledged
    B.put("tasks", { id: "b1", title: "b1" }); B.put("tasks", { id: "b2", title: "b2" });
    const es = await B.crdt.oplog.read(); await B.crdt.oplog.compact(es[0].id); B.m.oplogTrunc = es[0].id;
    r = await B.sync(); assert.strictEqual(r.fallback, "oplogTrunc"); assert.ok((await srvRecords(srv)).tasks.b1, "the snapshot carried the write whose entry was dropped");
    assert.strictEqual((await B.sync()).mode, "delta");
    // deltaSnap: a migration's write is not in the op log
    B.Store.withOrigin("migrate", () => B.Store.put("tasks", Object.assign(clone(B.Store.get("tasks", "a")), { migrated: true }), { touch: false, place: true }));
    r = await B.sync(); assert.strictEqual(r.fallback, "undescribed"); assert.strictEqual((await srvRecords(srv)).tasks.a.migrated, true);
    assert.strictEqual(B.m.deltaSnap, false); assert.strictEqual((await B.sync()).mode, "delta");
    // digest: a record changed here behind the log's back (a remote write that never came from the server)
    A.Store.applyRemote([{ coll: "tasks", rec: Object.assign(clone(A.Store.get("tasks", "x1")), { title: "diverged" }) }]);
    r = await A.sync(); assert.strictEqual(r.fallback, "digest", "divergence is found");
    assert.strictEqual((await A.sync()).mode, "delta");
    assert.strictEqual((await B.sync()).mode, "delta");
    await converged([A, B], srv, "after the fallbacks");
  } finally { await srv.close(); }
  // an older server: its snapshot answer names no log, so the device stays on snapshots; one that loses the endpoint (404, a
  // downgrade behind the same address) is remembered for an hour
  const neu = await server(), old = await server({ TRELLIS_SYNC_DELTA: "off" });
  try {
    const O = device(old, "O"); O.put("tasks", { id: "o", title: "o" });
    let r = await O.sync(); assert.strictEqual(r.mode, "snapshot"); r = await O.sync(); assert.strictEqual(r.fallback, "epoch", "no log named: snapshots");
    assert.ok(!O.wire.some(w => w[0] === "DELTA"), "no delta request to an older server");
    const A = device(neu, "A", { key: "same-address" }); A.put("tasks", { id: "o", title: "o" }); await A.sync(); assert.strictEqual((await A.sync()).mode, "delta");
    A.srv = old; A.put("tasks", { id: "o2", title: "o2" });
    r = await A.sync(); assert.strictEqual(r.fallback, "unsupported"); assert.ok((await srvRecords(old)).tasks.o2, "the snapshot exchange carried the write");
    A.put("tasks", { id: "o3", title: "o3" }); r = await A.sync(); assert.strictEqual(r.fallback, "unsupported"); assert.ok(!A.wire.some(w => w[0] === "DELTA"), "no delta request while remembered");
  } finally { await old.close(); await neu.close(); }
});

ok("DC-03 concurrent edits of one record on two devices: both survive everywhere (need → whole record → merged)", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), B = device(srv, "B");
    A.put("tasks", { id: "t", title: "Plan", notes: "n".repeat(500), steps: [{ id: "s1", text: "one" }, { id: "s2", text: "two" }] });
    await A.sync(); await B.sync(); await A.sync();
    A.edit("tasks", "t", t => { t.title = "Plan trip"; t.steps[0].done = true; });
    B.edit("tasks", "t", t => { t.due = "2026-12-01"; t.steps[1].done = true; });
    assert.strictEqual((await A.sync()).mode, "delta");
    const r = await B.sync(); assert.strictEqual(r.mode, "delta"); assert.ok(r.rounds >= 2, "the second device sent the record whole");
    await A.sync();
    for (const D of [A, B]) { const t = D.Store.get("tasks", "t"); assert.strictEqual(t.title, "Plan trip"); assert.strictEqual(t.due, "2026-12-01"); assert.deepStrictEqual(t.steps.map(s => !!s.done), [true, true], D.name + ": both ticks"); }
    await converged([A, B], srv, "after concurrent edits");
    // a purge on one device, an edit on the other: the snapshot merge's rule (an edit newer than the purge survives it)
    A.Store.delete("tasks", { id: "t", deletedAt: Date.now() - 120000 });
    B.edit("tasks", "t", t => { t.title = "kept"; });
    await A.sync(); await B.sync(); await A.sync();
    await converged([A, B], srv, "after a purge and an edit");
  } finally { await srv.close(); }
});

ok("DC-04 old clients (snapshot only) and new ones against a new server, new ones against an old server: all converge", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), O = device(srv, "O", { old: true }), B = device(srv, "B");
    A.put("tasks", { id: "a", title: "from A" }); O.put("tasks", { id: "o", title: "from the old client" }); B.put("pages", { id: "p", title: "Page", body: "one\n\ntwo" });
    for (let i = 0; i < 3; i++) for (const D of [A, O, B]) await D.sync();
    O.edit("tasks", "a", t => { t.title = "edited by the old client"; }); A.edit("pages", "p", p => { p.body = "one (A)\n\ntwo"; }); B.edit("tasks", "o", t => { t.due = "2026-12-24"; });
    for (let i = 0; i < 3; i++) for (const D of [O, A, B]) await D.sync();
    await converged([A, O, B], srv, "mixed old and new clients");
    assert.strictEqual(A.Store.get("tasks", "a").title, "edited by the old client"); assert.strictEqual(O.Store.get("pages", "p").body, "one (A)\n\ntwo");
  } finally { await srv.close(); }
  const old = await server({ TRELLIS_SYNC_DELTA: "off" });
  try {
    const A = device(old, "A"), B = device(old, "B");
    A.put("tasks", { id: "a", title: "a" }); B.put("tasks", { id: "b", title: "b" });
    for (let i = 0; i < 2; i++) for (const D of [A, B]) await D.sync();
    await converged([A, B], old, "new clients against an older server");
  } finally { await old.close(); }
});

ok("DC-05 settings keys travel by delta with their stamps; a key changed during the sync is not overwritten", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), B = device(srv, "B");
    await A.sync(); await B.sync(); await A.sync(); await B.sync();
    A.S.settings.contexts = ["@home", "@work"]; A.Store.put("settings", A.S.settings);
    assert.strictEqual((await A.sync()).mode, "delta");
    const r = await B.sync(); assert.strictEqual(r.mode, "delta"); assert.deepStrictEqual(B.S.settings.contexts, ["@home", "@work"]);
    // B changes the key while A's change of it is on the way: B's change is kept for its next push and merges then
    A.S.settings.contexts = ["@home", "@work", "@phone"]; A.Store.put("settings", A.S.settings); await A.sync();
    const eng = B.engine(); const orig = B.srv.call; let once = false;
    B.srv.call = async (m, p, body) => { const res = await orig(m, p, body); if (!once && p === "/v1/delta") { once = true; B.S.settings.contexts = ["@b-only"]; B.Store.put("settings", B.S.settings); } return res; };
    await eng.sync(); B.srv.call = orig;
    // B's change was not overwritten by A's value: the next round pushed it, and it merged per item with A's concurrent
    // addition, as the snapshot merge does (B removed @home and @work, which it had seen; it never saw @phone)
    assert.deepStrictEqual(B.S.settings.contexts, ["@b-only", "@phone"], "the change made during the sync stays (merged per item with the concurrent one)");
    await B.sync(); await A.sync(); await B.sync();
    assert.deepStrictEqual(A.S.settings.contexts, B.S.settings.contexts, "and then both devices agree");
    assert.ok(A.S.settings.contexts.includes("@b-only"));
  } finally { await srv.close(); }
});

ok("DC-06 a lost answer: the push is resent and changes nothing on the server", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"); await A.sync(); await A.sync();
    A.put("tasks", { id: "t", title: "once" });
    const orig = A.srv.call; let lose = true;
    A.srv.call = async (m, p, body) => { const res = await orig(m, p, body); if (lose && p === "/v1/delta") { lose = false; throw { status: 0, message: "connection reset" }; } return res; };
    await assert.rejects(A.engine().sync()); A.srv.call = orig;
    const before = (await srv.call("GET", "/v1/data")).json;
    const r = await A.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(r.pushed, 0, "already applied");
    const after = (await srv.call("GET", "/v1/data")).json;
    assert.strictEqual(stable(after.tasks), stable(before.tasks)); assert.strictEqual((await A.crdt.oplog.read()).length, 0, "acknowledged now");
  } finally { await srv.close(); }
});

ok("DC-07 R6-01: a forged ?delta=<victim>:<huge> and forged pushes under the victim's node id do not suppress its pushes or force it off delta", async () => {
  const srv = await server();
  try {
    const A = device(srv, "A"), B = device(srv, "B");
    A.put("tasks", { id: "a1", title: "first" }); await A.sync(); await B.sync(); await A.sync(); await B.sync();
    let r = await A.sync(); assert.strictEqual(r.mode, "delta");
    const node = A.crdt.node; const HUGE = 900000000000000;
    // the attacker (same token, no node key) learned A's node id from the entries it pulled
    const cur = (await srv.call("GET", "/v1/data")).json;
    assert.strictEqual((await srv.call("PUT", "/v1/data?delta=" + node + ":" + HUGE, Object.assign({}, cur, { savedAt: Date.now() }))).status, 200);
    const epoch = Object.values(A.m.deltaSync)[0].epoch;
    const forged = { id: H.encode(Date.now(), 0, node), at: Date.now(), node, seq: HUGE + 1, ops: [require("../lib/sync-delta.js").opFor("tasks", "evil", undefined, { id: "evil", title: "forged" })] };
    const fp = await srv.call("POST", "/v1/delta", { v: 1, node, epoch, vector: { [node]: HUGE }, entries: [forged], ack: { [node]: HUGE } });
    assert.strictEqual(fp.json.fallback, "node_key", "a push under A's node without A's key is refused");
    // A keeps syncing by delta: its next edit is applied and reaches B by delta
    A.edit("tasks", "a1", t => { t.title = "second"; });
    r = await A.sync(); assert.strictEqual(r.mode, "delta", "A stays on delta sync (" + (r.fallback || "") + ")"); assert.strictEqual(r.pushed, 1, "A's push is applied");
    assert.strictEqual((await srv.call("GET", "/v1/data")).json.tasks.a1.title, "second");
    r = await B.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(B.Store.get("tasks", "a1").title, "second");
    r = await A.sync(); assert.strictEqual(r.mode, "delta"); assert.ok(r.digest, "digests agree");
    assert.ok(!(await srv.call("GET", "/v1/data")).json.tasks.evil, "the forged entry was not applied");
  } finally { await srv.close(); }
});

(async () => {
  if (!has) { return skip("sync-delta-client.test.js", "no server/ checkout (or not vendored)"); }
  for (const [name, fn] of tests) { const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`sync-delta-client.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
