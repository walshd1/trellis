/* lib/roster.js on 400 seeded random histories (spaces and P2P groups: adds, role changes, node claims, removals with cutoffs,
   rotations, transfers and checkpoints, on old and concurrent parents, in a shuffled order): the roster each gives (digest),
   its removal cutoffs and the reason every refused op got are pinned by one hash, recorded before the long functions of
   roster.js were split (2026-12), so a change of any rule or of the order of its checks shows. The reasons the histories
   must reach are listed, so the generator cannot quietly stop covering them.
   ROH-01 the histories; ROH-02 which inner bodies are well formed (4,000 seeded bodies, half of them altered).
   Run: node app/test/roster-histories.test.js (print: also shows the hashes and the count of every reason) */
"use strict";
const assert = require("node:assert");
const nc = require("node:crypto");
const R = require("../lib/roster.js");
const H = require("../lib/hlc.js");
const { rngFor } = require("../../scripts/fuzz/lib/rng.js");

const PINNED = { histories: "869048ca7ea44e9accd59ba712b20d2211d4fa397f52a0d4319232f09526f021", bodies: "b4ba0026da4e2116f6faaa8d6239a32dd29c55b2b313b3181bc663eca139f859" };
// signatures are not the subject here (roster.test.js, r14 to r16 sign for real): every one is accepted; the hashes are real
const CRYPTO = { sha256: b => new Uint8Array(nc.createHash("sha256").update(b).digest()), verify: () => true };
const PUBS = Array.from({ length: 7 }, (_, i) => Buffer.from("public key number " + i).toString("base64"));
const IVS = ["AAAABBBBCCCCDDDD", "ZZZZBBBBCCCCDDDD"], HS = ["x".repeat(43), "y".repeat(43)];
const NODES = ["n0", "n1", "n2", "n3", "n4", "n5", "n6", "n7"];
const pick = (rng, a) => a[rng.int(a.length)];
const some = (rng, a, p) => a.filter(() => rng.chance(p));
const sha = s => nc.createHash("sha256").update(s).digest("hex");

/** A removal's cutoff: a seq or a chain point for some nodes. */
function cutoff(rng) {
  const out = {};
  for (const n of some(rng, NODES, 0.6)) out[n] = rng.chance(0.3) ? rng.int(4) : Object.assign({ seq: rng.int(3), iv: pick(rng, IVS) }, rng.chance(0.5) ? { h: pick(rng, HS) } : {});
  return out;
}
/** op.type → a random inner body of it over the keys kids. */
const BODY = {
  add: (rng, kids, i = rng.int(kids.length)) => Object.assign({ type: "add", kid: kids[i], signPub: PUBS[i], role: pick(rng, ["admin", "admin", "device", "owner", "editor", "viewer"]) }, rng.chance(0.6) ? { nodes: some(rng, NODES, 0.2) } : {}, rng.chance(0.5) ? { name: "N" + i } : {}, rng.chance(0.5) ? { wrap: "w1.a.b" } : {}),
  role: (rng, kids) => ({ type: "role", kid: pick(rng, kids), role: pick(rng, ["admin", "device", "owner", "editor", "viewer"]) }),
  nodes: (rng, kids) => ({ type: "nodes", kid: pick(rng, kids), add: some(rng, NODES, 0.1).concat("m" + rng.int(30)) }),
  remove: (rng, kids) => ({ type: "remove", kid: pick(rng, kids), cutoff: cutoff(rng) }),
  rotate: (rng, kids) => ({ type: "rotate", epoch: 2 + rng.int(2), wraps: Object.fromEntries(some(rng, kids, 0.6).map(k => [k, "w2." + k.slice(0, 4)])) }),
  transfer: (rng, kids) => ({ type: "transfer", to: pick(rng, kids) }),
};
const KINDS = ["add", "add", "role", "nodes", "remove", "remove", "rotate", "transfer"];

/** One history → what the roster makes of it, as text. */
async function history(seed, reasons) {
  const rng = rngFor(1, "roster-histories", seed), space = rng.chance(0.6), ch = (space ? "space" : "p2p") + ":h" + seed;
  const kids = (await Promise.all(PUBS.map(p => R.fingerprint(p, undefined, CRYPTO)))).slice(0, 3 + rng.int(4));
  const ops = []; let tick = 0;
  const make = async (by, parents, op) => {
    const at = H.encode(Date.UTC(2026, 10, 20) + (rng.chance(0.85) ? ++tick * 1000 : rng.int(9000)), 0, "a" + rng.int(3));
    const o = await R.signOp({ ch, parents, at, by, op }, { kid: by, sign: () => "AAAA" }, CRYPTO); ops.push(o); return o;
  };
  const g = await make(kids[0], [], Object.assign({ type: "genesis", admin: kids[0], signPub: PUBS[0], name: "G", kind: space ? "space" : "p2p" }, rng.chance(0.5) ? { nodes: ["n0"], wrap: "w1.g" } : {}));
  const r = R.create(ch, { genesis: g.id, crypto: CRYPTO }); await r.add([g]);
  const heads = () => { const named = new Set(ops.flatMap(o => o.parents)); return ops.map(o => o.id).filter(id => !named.has(id)); };
  const anyOp = () => pick(rng, ops).id;
  for (let i = 1; i < kids.length; i++) await r.add([await make(kids[0], heads(), Object.assign(BODY.add(rng, kids, i), { role: space ? pick(rng, ["admin", "editor"]) : pick(rng, ["admin", "device"]), nodes: [NODES[i]] }))]);
  for (let n = 4 + rng.int(20); n > 0; n--) {
    const by = rng.chance(0.4) ? kids[0] : pick(rng, kids);
    const parents = rng.chance(0.45) ? heads() : rng.chance(0.7) ? [ops[Math.max(0, ops.length - 1 - rng.int(4))].id] : [anyOp(), anyOp()];
    await r.add([await make(by, parents, BODY[pick(rng, KINDS)](rng, kids))]);
    if (rng.chance(0.1)) await checkpoint(rng, r, make, anyOp, kids);
  }
  return describe(ops, rng, ch, g.id, reasons);
}
/** A checkpoint as the owner's device makes it, or with one thing wrong; sometimes the history before it goes. */
async function checkpoint(rng, r, make, anyOp, kids) {
  const b = await r.checkpointBody(); let by = b.op.state.owner, parents = b.parents; const op = Object.assign({}, b.op);
  const wrong = rng.int(14);
  if (wrong === 0) op.n += 1;
  else if (wrong === 1) op.prev = anyOp();
  else if (wrong === 2) op.state = Object.assign({}, op.state, { epoch: op.state.epoch + 1 });
  else if (wrong === 3) by = pick(rng, kids);
  else if (wrong === 4) parents = [anyOp()];
  else if (wrong === 5) parents = parents.concat(sha("not held"));
  else if (wrong === 6) { parents = [sha("not held")]; op.n += rng.int(2); }
  await r.add([await make(by, parents, op)]);
}
/** The roster the ops give on a device that gets them in another order, and on one that holds only part of them. */
async function describe(ops, rng, ch, genesis, reasons) {
  const out = [], part = ops.filter(o => o.id === genesis || rng.chance(0.85));
  for (const list of [ops, part]) {
    const order = list.map(o => [rng.next(), o]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const r = R.create(ch, { genesis, crypto: CRYPTO }); const res = await r.add(order), st = await r.build();
    const types = new Map(list.map(o => [o.id, o.op.type]));
    for (const [id, why] of st.ignored) { const k = types.get(id) + ":" + why; reasons[k] = (reasons[k] || 0) + 1; }
    if (st.rootN) reasons.root = (reasons.root || 0) + 1;
    out.push(st.digest(), st.root, st.rootN, st.rootChecked, JSON.stringify(res.rejected), JSON.stringify([...st.applied].sort()), JSON.stringify(NODES.map(n => [st.nodeOwner(n), st.cutoffFor(n), st.cutoffPoint(n)])), JSON.stringify(r.heads()));
  }
  return out.join("\n");
}
// what the histories must reach: every op type applied against a rule of its own, and each way a checkpoint is refused
const REACHED = ["add:signer", "add:role", "add:permission", "add:target", "add:node_taken", "role:signer", "role:target", "role:role", "role:permission", "nodes:target", "nodes:permission", "nodes:node_taken", "remove:target", "remove:permission",
  "rotate:permission", "rotate:epoch", "transfer:permission", "transfer:target", "add:revoked", "remove:revoked", "add:fenced", "add:checkpointed", "checkpoint:checkpoint_signer", "checkpoint:checkpoint_past", "checkpoint:checkpoint_prev", "checkpoint:checkpoint_state", "root"];

/** 4,000 inner bodies, half of them altered: which ones parseOp takes, as a string of 0 and 1. */
function bodies() {
  const kids = PUBS.map((_, i) => "abcdefg"[i].repeat(26)), values = [undefined, null, 0, 1, -1, 1.5, "", "x", [], {}, ["n1", "n1"], ["add"], true, "constructor", kids[1], PUBS[1], "w.", "a".repeat(129), "a".repeat(1025)];
  const state = { epoch: 1, owner: kids[0], members: [[kids[0], PUBS[0], "", "owner", "active", "x", ["n0"], []], [kids[1], PUBS[1], PUBS[2], "admin", "removed", "", ["n1"], ["n1:3:" + IVS[0] + ":" + HS[0]]]], wraps: { 1: { [kids[0]]: "w" } }, epochOps: { 1: sha("g") } };
  const more = { genesis: rng => Object.assign({ type: "genesis", admin: kids[0], signPub: PUBS[0], name: "G", kind: pick(rng, ["space", "p2p"]) }, rng.chance(0.5) ? { dhPub: PUBS[1], nodes: ["n0"], wrap: "w1" } : {}), checkpoint: () => ({ type: "checkpoint", n: 1, prev: sha("g"), state, owners: [{}] }) };
  const all = Object.assign({}, BODY, more), names = Object.keys(all); let out = "";
  for (let i = 0; i < 4000; i++) {
    const rng = rngFor(1, "roster-bodies", i), op = all[pick(rng, names)](rng, kids);
    if (rng.chance(0.5)) op[pick(rng, Object.keys(op).concat("extra", "dhPub", "wrap", "name"))] = pick(rng, values);
    const genesis = op.type === "genesis";
    try { R.parseOp({ v: 1, ch: "p2p:b", id: sha("b" + i), parents: genesis ? [] : [sha("p")], at: H.encode(Date.UTC(2026, 10, 20), 0, "a"), by: kids[0], sig: "AAAA", op }); out += "1"; } catch (e) { out += e.code === "bad_op" ? "0" : "?"; }
  }
  return out;
}

(async () => {
  const print = process.argv[2] === "print", reasons = {}; let text = "";
  for (let i = 0; i < 400; i++) text += await history(i, reasons);
  const b = bodies();
  if (print) console.log(JSON.stringify({ histories: sha(text), bodies: sha(b), ok: b.split("1").length - 1, reasons }, null, 1));
  assert.deepStrictEqual(REACHED.filter(k => !reasons[k]), [], "ROH-01 the histories reach every reason");
  assert.strictEqual(sha(text), PINNED.histories, "ROH-01 the rosters of the seeded histories"); console.log("  ok - ROH-01 400 seeded histories give the pinned rosters and reasons");
  assert.ok(b.includes("1") && b.includes("0") && !b.includes("?"), "ROH-02 both outcomes, no other refusal code");
  assert.strictEqual(sha(b), PINNED.bodies, "ROH-02 which bodies are well formed"); console.log("  ok - ROH-02 4,000 seeded bodies: the pinned ones are well formed");
  console.log("roster-histories.test.js: 2 checks passed");
})().catch(e => { console.error(e); process.exit(1); });
