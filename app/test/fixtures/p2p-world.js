"use strict";
/* Direct sync devices on a crdt-converge World (app/test/fixtures/crdt-world.js World): used by p2p-converge.test.js and
   crdt-converge CC-16. Each group member gets a device identity (js/spaces/identity.js, cached across seeds), a signed roster
   entry binding its HLC node (lib/roster.js), a Keyring holding the group key (js/sync/sync.js channel "p2p:conv"), and a
   js/spaces/peer-sync.js instance on its own Store, op log (with the channel's op-log cursor registered: js/sync/crdt.js hold) and
   device meta. Sessions run lib/peer-proto.js over its in-memory loopback link; the world's seeded rng chooses the
   delivery interleaving, edits made while frames are in flight, links cut mid-session (loss), and the order (and
   duplicates) of the batches a peer sends. */
const wc = require("node:crypto").webcrypto;
const PS = require("../../js/spaces/peer-sync.js");
const P = require("../../lib/peer-proto.js");
const I = require("../../js/spaces/identity.js");
const R = require("../../lib/roster.js");
const H = require("../../lib/hlc.js");
const TSY = require("../../js/sync/sync.js");
const DSN = require("../../js/sync/sync-delta.js");
const SM = require("../../lib/sync-merge.js");

const CH = "p2p:conv", GID = "conv";
const COLLS = ["tasks", "projects", "pages"];
const clone = o => JSON.parse(JSON.stringify(o));
const IDS = []; let ADMIN = null;
async function ident(i) {
  while (IDS.length <= i) { const id = I.create({ store: I.memoryStore() }); const p = await id.get(); const s = await id.signer(); IDS.push({ kid: p.kid, signPub: p.signPub, dhPub: p.dhPub, sign: s.sign, signer: s }); }
  return IDS[i];
}
const st = D => ({ tasks: D.Store.all("tasks"), projects: D.Store.all("projects"), pages: D.Store.all("pages"), settings: D.S.settings });
const build = D => { const r = D.lib.buildSnapshotFrom(st(D), D.m, D.now()); Object.assign(D.m, r.meta); return r.snapshot; };
const apply = (D, merged, base) => {
  const plan = D.lib.planApply(st(D), merged, { base }); const ops = [];
  [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => ops.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => ops.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
  D.Store.applyRemote(ops); Object.assign(D.m, D.lib.trackAfterApply(D.m, merged));
};
const recJson = D => { const m = new Map(); COLLS.forEach(c => (D.Store.committedIds(c) || []).forEach(id => m.set(c + "/" + id, D.Store.committed(c, id)))); return m; };

/** Make `members` (World devices with clocks) one direct-sync group. opts.onApplied(D, keys): bridging to another channel. */
async function setup(W, members, opts = {}) {
  if (!ADMIN) ADMIN = await ident(0);
  const raw = new Uint8Array(32); for (let i = 0; i < 32; i++) raw[i] = Math.floor(W.R() * 256); // the group key, from the seed
  const key = await wc.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  const at = ms => H.encode(1700000000000 + ms, 0, "adm");
  const ops = [await R.signOp({ ch: CH, at: at(0), op: { type: "genesis", admin: ADMIN.kid, signPub: ADMIN.signPub, dhPub: ADMIN.dhPub, name: "", kind: "p2p" } }, ADMIN.signer)];
  for (let i = 0; i < members.length; i++) {
    const D = members[i]; D.id = await ident(i + 1);
    ops.push(await R.signOp({ ch: CH, parents: [ops[0].id], at: at(i + 1), op: { type: "add", kid: D.id.kid, signPub: D.id.signPub, dhPub: D.id.dhPub, role: "device", nodes: [D.crdt.node] } }, ADMIN.signer));
  }
  SAVED = { raw, key, opts };
  for (const D of members) {
    // opts.partial: the last member lacks the first member's entry, learns it from a peer (ROSTER) and only then trusts it
    await attach(D, opts.partial && members.length > 2 && D === members[members.length - 1] ? ops.filter((x, i) => i !== 1) : ops);
  }
  W.p2pStats = { sessions: 0, cut: 0, batches: 0, snaps: 0, applied: 0, failures: {}, edits: 0 };
  W.p2pOps = ops;
  return members;
}
let SAVED = null;
/** A device's roster, Keyring and peer-sync instance (setup, join). */
async function attach(D, ops) {
  const { raw, key, opts } = SAVED;
  D.meta.all = D.meta.all || (() => Object.assign({}, D.m));
  D.ring = TSY.Keyring({}); await D.ring.channel(CH).setKey(1, raw);
  D.roster = R.create(CH); await D.roster.add(ops);
  D.hooks = {}; D.sigs = [];
  D.ps = PS.create({ ch: CH, gid: GID, batches: opts.storeCap && opts.storeCap(D) ? PS.memoryBatches({ perNode: opts.storeCap(D) }) : undefined, store: D.Store, oplog: D.crdt.oplog, meta: D.meta, node: D.crdt.node, identity: D.id, ring: D.ring, key: async () => key, roster: D.roster, onSig: (m, from) => D.sigs.push([m.to, m.blob, from]), crypto: wc, clock: D.crdt.clock,
    buildSnapshot: () => build(D), mergeSnapshot: snap => { const local = build(D); const merged = SM.mergeSnapshots(local, Object.assign({ format: "trellis-sync", version: 1 }, snap), { now: D.now() }).snapshot; apply(D, merged, local); },
    applyRemote: o => D.Store.applyRemote(o), settings: () => D.S.settings, now: D.now, onApplied: keys => { if (opts.onApplied) opts.onApplied(D, keys); },
    // step P5 (app/test/p2p-gc.test.js): this device collects tombstones under the watermark; staleness; legacy participants
    gc: opts.gc ? () => opts.gc(D) : undefined, staleDays: opts.staleDays, legacyAt: opts.legacyAt ? () => opts.legacyAt(D) : undefined });
  D.crdt.oplog.hold("ch:p2p", () => D.ps.cursor()); // P3: the op log keeps what this channel has not sealed yet
  D.p2p = true;
  return D;
}
/** Red team R16-09: a device added to the group later (the admin signs its add on via's heads now), with whatever library
    it holds already. i: its identity's index (setup gave 1..members). */
async function join(W, D, via, i) {
  D.id = await ident(i);
  await via.roster.build(); const ps = via.roster.heads();
  const add = await R.signOp({ ch: CH, parents: ps, at: via.roster.atFor(ps, H.encode(W.T, 0, "adm")), op: { type: "add", kid: D.id.kid, signPub: D.id.signPub, dhPub: D.id.dhPub, role: "device", nodes: [D.crdt.node] } }, ADMIN.signer);
  W.p2pOps.push(add); await via.roster.add([add]); via.ps.rosterChanged();
  return attach(D, via.roster.ops());
}
/** Run one session between A and B. o: {edits (per frame), loss (per frame), chaos (shuffle + duplicate batches)}. */
async function session(W, A, B, o = {}) {
  const L = P.loopback({ rng: W.R });
  const chaos = list => { const out = list.slice(); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(W.R() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } list.forEach(b => { if (W.R() < 0.05) out.push(b); }); return out; };
  if (o.chaos) { A.hooks.order = chaos; B.hooks.order = chaos; } else { delete A.hooks.order; delete B.hooks.order; }
  const ca = A.ps.connect(L.a, { role: "I", hooks: A.hooks }), cb = B.ps.connect(L.b, { role: "R", hooks: B.hooks });
  await Promise.all([ca.started, cb.started]);
  let cut = false;
  await L.drain(async () => {
    if (o.edits && W.R() < o.edits) { W.edit(W.R() < 0.5 ? A : B); W.p2pStats.edits++; }
    if (o.loss && W.R() < o.loss) { L.cut(); cut = true; }
  }, 200000);
  if (!L.closed) await ca.close("done");
  const [ra, rb] = await Promise.all([ca.done, cb.done]);
  const s = W.p2pStats; s.sessions++; if (cut) s.cut++;
  [ra, rb].forEach(r => { s.batches += r.got; s.dup = (s.dup || 0) + r.dup; s.snaps += r.snap; s.applied += r.applied; r.failures.forEach(f => { s.failures[f] = (s.failures[f] || 0) + 1; }); });
  await A.ps.compactStore(); await B.ps.compactStore();
  return [ra, rb];
}
/** Run fn (another channel's sync on D) and republish on the direct channel whatever it changed here. */
async function bridged(D, fn) {
  if (!D.p2p) return fn();
  const before = recJson(D); const r = await fn(); const after = recJson(D); const keys = [];
  new Set([...before.keys(), ...after.keys()]).forEach(k => { if (before.get(k) !== after.get(k)) keys.push(k); });
  D.ps.markFull(keys); return r;
}
const NOLOG = { read: async () => [], compact: async () => 0 };
const digestOf = D => DSN.create({ store: D.Store, oplog: NOLOG, meta: D.meta, node: "x", key: "digest", settings: () => ({}), applyRemote: () => {}, request: () => {}, enabled: () => true }).localDigest().digest;
/** The snapshot merge of every device's final state (the oracle's reference). */
function snapshotMerge(W) {
  let m = null; W.devices.forEach(D => { const s = build(D); m = m ? SM.mergeSnapshots(m, s, { now: W.T }).snapshot : s; });
  const o = {}; COLLS.forEach(c => { o[c] = m[c] || {}; }); return o;
}
module.exports = { CH, GID, admin: () => ADMIN, groupKey: () => (SAVED ? SAVED.key : null), setup, join, session, bridged, digestOf, snapshotMerge, build, apply, clone };
