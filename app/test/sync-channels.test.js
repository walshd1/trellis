"use strict";
/* node app/test/sync-channels.test.js — sync channels and op-log cursors (js/sync/sync.js syncChannelsRun / syncInstallCursors /
   syncChannelsFeed, js/sync/crdt.js oplog.hold; docs/P2P-MULTIUSER-PLAN.md 1.7, step P3; CONTRACT.md "Peer sync").
   SC-01 off by default: no Labs flag or no channel → no channel runs, no cursor is held, compaction as before
   SC-02 on: the provider runs, then each channel; records the provider wrote remotely are republished on the channel;
         a provider error is rethrown after the channels ran; "choose where to sync" is not an error then
   SC-03 cursors: the channel's and each server engine's positions are held; compact() keeps every entry past the slower
         one; turning the flag off drops the holders
   SC-04 bridging: records a channel took in are marked for every server engine's next push (plain and encrypted state)
   SC-05 the op log's bound still applies past a holder (a channel that falls behind sees a gap), and holdAck sends ack {} */
const assert = require("node:assert");
const C = require("../js/sync/crdt.js");
const DSN = require("../js/sync/sync-delta.js");

// page globals js/sync/sync.js's runtime part uses
const metaStore = {}; const meta = { get: (k, d) => (k in metaStore ? metaStore[k] : d), set: (k, v) => { metaStore[k] = v; }, patch: (k, v) => { metaStore[k] = Object.assign({}, metaStore[k] || {}, v); } };
const listeners = new Set();
global.TrellisStorage = { meta, deviceId: () => "devX" };
global.Store = { on: (ev, fn) => { listeners.add(fn); return () => listeners.delete(fn); }, from: (cs, o) => (cs.origins || []).includes(o), withOrigin: (o, fn) => fn() };
const ops = new Map();
const crdtInst = C.create({ store: { on: () => () => {}, intercept: () => {} }, meta, backend: () => ({ putOps: es => es.forEach(e => ops.set(e.id, e)), delOps: ids => ids.forEach(id => ops.delete(id)), readOps: async () => [...ops.values()] }), maxEntries: 20 });
global.TrellisCrdt = { oplog: crdtInst.oplog, node: "nodex" };
global.TrellisDeltaSync = DSN;
const SY = require("../js/sync/sync.js"); const CH = SY.channels;
global.TrellisSync = SY.TrellisSync;

let passed = 0; const queue = []; const test = (n, f) => queue.push([n, f]);
const H = require("../lib/hlc.js");
let seq = 0; const T0 = Date.UTC(2026, 10, 22);
const append = () => { seq++; crdtInst.oplog.append({ id: H.encode(T0 + seq * 10, 0, "nodex"), at: T0, node: "nodex", seq, ops: [{ coll: "tasks", id: "t" + seq, kind: "full" }] }); meta.set("oplogSeq", seq); };
const seqs = async () => (await crdtInst.oplog.read()).map(e => e.seq);
const fakeChannel = () => { const c = { cur: 0, marked: [], runs: 0, cursor: () => c.cur, markFull: k => c.marked.push(...k), run: async () => { c.runs++; return { ok: true }; } }; return c; };

test("SC-01 off by default: no flag or no channel → nothing runs, nothing is held, compaction as before", async () => {
  assert.strictEqual(CH.syncChannelsOn(), false);
  const c = fakeChannel(); CH.syncRegisterChannel("p2p", c);
  assert.strictEqual(CH.syncChannelsOn(), false, "registered but the Labs flag is off");
  assert.deepStrictEqual(crdtInst.oplog.holders(), [], "no cursor held");
  for (let i = 0; i < 5; i++) append();
  await crdtInst.oplog.compact(crdtInst.oplog.mark()); assert.deepStrictEqual(await seqs(), [], "compact drops everything up to the mark");
  meta.set("p2p", { on: true }); CH.syncRegisterChannel("p2p", null); assert.strictEqual(CH.syncChannelsOn(), false, "flag on, no channel");
});

test("SC-02 on: provider, then each channel; remote writes republished; provider errors after the channels", async () => {
  meta.set("p2p", { on: true }); const c = fakeChannel(); CH.syncRegisterChannel("p2p", c);
  const r = await CH.syncChannelsRun("srv", async () => { listeners.forEach(fn => fn({ origins: ["sync", "remote"], ops: [{ coll: "tasks", id: "a" }, { coll: "settings" }, { coll: "pages", id: "p" }] })); listeners.forEach(fn => fn({ origins: ["local"], ops: [{ coll: "tasks", id: "mine" }] })); return { merged: null, stats: {}, devices: [] }; });
  assert.strictEqual(c.runs, 1); assert.deepStrictEqual(c.marked.sort(), ["pages/p", "tasks/a"]); assert.deepStrictEqual(r.channels.p2p, { ok: true });
  assert.strictEqual(listeners.size, 0, "the listener is removed");
  const r2 = await CH.syncChannelsRun("srv", async () => { throw { code: "selection_required" }; }); assert.strictEqual(c.runs, 2); assert.ok(r2.channels.p2p.ok);
  await assert.rejects(CH.syncChannelsRun("srv", async () => { throw { code: "offline", message: "x" }; }), e => e.code === "offline" && e.channels.p2p.ok); assert.strictEqual(c.runs, 3);
  const bad = { cursor: () => 0, markFull: () => {}, run: async () => { throw { code: "boom" }; } }; CH.syncRegisterChannel("bad", bad);
  const r3 = await CH.syncChannelsRun("srv", async () => ({})); assert.strictEqual(r3.channels.bad.error, "boom", "one channel failing does not stop the others"); assert.ok(r3.channels.p2p.ok);
  CH.syncRegisterChannel("bad", null);
});

test("SC-03 cursors: the slower of the channel and the server engine bounds compaction; off drops the holders", async () => {
  const c = CH.SYNC_CHANNELS.get("p2p");
  meta.set("deltaSync", { "srv|https://x": { epoch: "e1", vector: { nodex: 0 } } });
  CH.syncInstallCursors(); assert.deepStrictEqual(crdtInst.oplog.holders().sort(), ["ch:p2p", "srv:srv|https://x"]);
  for (let i = 0; i < 6; i++) append(); const top = seq;
  c.cur = top - 1; meta.set("deltaSync", { "srv|https://x": { epoch: "e1", vector: { nodex: top - 4 } } });
  await crdtInst.oplog.compact(crdtInst.oplog.mark());
  assert.deepStrictEqual(await seqs(), [top - 3, top - 2, top - 1, top], "the server engine is slower: entries past its ack stay");
  meta.set("deltaSync", { "srv|https://x": { epoch: "e1", vector: { nodex: top } } });
  await crdtInst.oplog.compact(crdtInst.oplog.mark()); assert.deepStrictEqual(await seqs(), [top], "now the direct channel is slower");
  c.cur = top; await crdtInst.oplog.compact(crdtInst.oplog.mark()); assert.deepStrictEqual(await seqs(), []);
  meta.set("p2p", { on: false }); CH.syncInstallCursors(); assert.deepStrictEqual(crdtInst.oplog.holders(), [], "flag off: nothing held");
  meta.set("p2p", { on: true }); CH.syncInstallCursors();
});

test("SC-04 bridging: what a channel took in goes whole in every server engine's next push", async () => {
  meta.set("deltaSync", { "srv|https://x": { epoch: "e1", vector: {}, full: ["tasks/old"] }, "srv|https://x|enc": { epoch: "e2", vector: {}, full: [] }, "file|y": { epoch: "e3", vector: {} } });
  const before = CH.SYNC_CHANNELS.get("p2p").marked.length; CH.syncChannelsFeed("p2p", ["tasks/a", "pages/b"]);
  const ds = meta.get("deltaSync");
  assert.deepStrictEqual(ds["srv|https://x"].full.sort(), ["pages/b", "tasks/a", "tasks/old"]); assert.deepStrictEqual(ds["srv|https://x|enc"].full.sort(), ["pages/b", "tasks/a"]);
  assert.deepStrictEqual(ds["file|y"].full.sort(), ["pages/b", "tasks/a"]);
  assert.strictEqual(CH.SYNC_CHANNELS.get("p2p").marked.length, before, "the channel that took them in is not fed back");
  const other = fakeChannel(); CH.syncRegisterChannel("other", other); CH.syncChannelsFeed("p2p", ["tasks/z"]); assert.deepStrictEqual(other.marked, ["tasks/z"], "another channel is"); CH.syncRegisterChannel("other", null);
  assert.strictEqual(DSN.ackOf(meta, "srv|https://x", "nodex", true), 0, "encrypted state: opAck"); assert.strictEqual(DSN.ackOf(meta, "nope", "nodex", false), null);
});

test("SC-05 the log's bound applies past a holder; holdAck sends an empty ack", async () => {
  const c = CH.SYNC_CHANNELS.get("p2p"); c.cur = seq; meta.set("deltaSync", {}); CH.syncInstallCursors();
  const from = seq; for (let i = 0; i < 30; i++) append();
  await crdtInst.oplog.compact(crdtInst.oplog.mark());
  const left = await seqs(); assert.strictEqual(left.length, 20, "bounded at maxEntries"); assert.strictEqual(left[0], seq - 19, "the oldest went: the channel sees a gap after " + from);
  let body = null; const meta2 = { m: {}, get(k, d) { return k in this.m ? this.m[k] : d; }, set(k, v) { this.m[k] = v; } };
  meta2.set("deltaSync", { k: { epoch: "e1", vector: {}, safe: { n1: 5 } } });
  const eng = DSN.create({ store: { committed: () => undefined, committedIds: () => [] }, oplog: { read: async () => [], compact: async () => 0 }, meta: meta2, node: "n1", key: "k", settings: () => ({}), applyRemote: () => {}, enabled: () => true, holdAck: () => true,
    request: async b => { body = b; return { json: { ok: true, epoch: "e1", vector: {}, digest: DSN.create({ store: { committed: () => undefined, committedIds: () => [] }, oplog: { read: async () => [] }, meta: meta2, node: "n1", key: "z", settings: () => ({}) }).localDigest().digest } }; } });
  await eng.sync(); assert.deepStrictEqual(body.ack, {}, "nothing acknowledged while another channel is on");
});

(async () => {
  for (const [name, fn] of queue) { const t0 = Date.now(); try { await fn(); passed++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); } catch (e) { console.error(`  not ok - ${name}\n`, e); process.exit(1); } }
  console.log(`sync-channels.test.js: ${passed} checks passed`);
})();
