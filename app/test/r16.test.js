/* Red team R16 (the P5 GC watermark + the R15 fixes): each case is the red team's attack (redteam/r16 PoCs), which must fail.
     R16-02 a signer's budget no longer splits the stored roster sets: an op a manager's op names (directly or through ops so
            named) is taken past the budget, and a removal is signed on heads that leave out its target's own ops
   (server: server/test/redteam-r16.test.js)
   Run: node app/test/r16.test.js [prefix] */
"use strict";
const assert = require("node:assert");
const R = require("../lib/roster.js");
const I = require("../js/spaces/identity.js");
const H = require("../lib/hlc.js");

const tests = []; let n = 0;
const T = (name, fn) => tests.push([name, fn]);
const T0 = Date.UTC(2026, 10, 22, 9, 0); let tick = 0; const hlc = (node = "a1") => H.encode(T0 + (++tick) * 1000, 0, node);
async function key() { const id = I.create({ store: I.memoryStore() }); const p = await id.get(); return { kid: p.kid, signPub: p.signPub, dhPub: p.dhPub, signer: await id.signer() }; }
const sign = (k, f) => R.signOp(Object.assign({ by: k.kid }, f), k.signer);
const addOp = (k, role, extra = {}) => Object.assign({ type: "add", kid: k.kid, signPub: k.signPub, dhPub: k.dhPub, role }, extra);

/* ---------- R16-02 ---------- */
T("R16-02 a device's budget split: the removal names the op one peer refused; that peer still takes it (a manager's op names it) and applies the removal and rotation", async () => {
  const [adm, x, y, m] = [await key(), await key(), await key(), await key()]; const ch = "p2p:r16b";
  const g = await sign(adm, { ch, at: hlc(), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "g", kind: "p2p" } });
  const base = [g]; let head = g.id;
  for (const [k, nd] of [[x, "nx"], [y, "ny"], [m, "nm"]]) { const o = await sign(adm, { ch, parents: [head], at: hlc(), op: addOp(k, "device", { nodes: [nd] }) }); base.push(o); head = o.id; }
  const X = R.create(ch, { genesis: g.id }), Y = R.create(ch, { genesis: g.id }); await X.add(base); await Y.add(base);
  const toY = []; let p = head;
  for (let i = 0; i < R.LIMITS.MAX_PER_MEMBER; i++) { const o = await sign(m, { ch, parents: [p], at: hlc("m"), op: { type: "nodes", kid: m.kid, add: ["b0"] } }); toY.push(o); p = o.id; }
  const toX = await sign(m, { ch, parents: [head], at: hlc("m"), op: { type: "nodes", kid: m.kid, add: ["a0"] } });
  await Y.addSettled(toY); await X.addSettled([toX]);
  for (let i = 0; i < 3; i++) for (const [a, b] of [[X, Y], [Y, X]]) await b.addSettled(a.ops());
  assert.ok(!Y.has(toX.id), "the budget refused M's op on Y");
  // the admin revokes M on X's heads as the red team's PoC does (naming M's op), and as p2p-app does (leaving M's ops out)
  await X.build(); const ps = X.heads();
  assert.ok(ps.includes(toX.id), "the plain heads name M's op");
  assert.ok(!X.heads(undefined, m.kid).some(id => X.ops().find(o => o.id === id).by === m.kid), "heads(max, kid) leaves the target's ops out");
  const rmO = await sign(adm, { ch, parents: ps, at: X.atFor(ps, hlc()), op: { type: "remove", kid: m.kid, cutoff: {} } });
  const rot = await sign(adm, { ch, parents: [rmO.id], at: X.atFor([rmO.id], hlc()), op: { type: "rotate", epoch: 2, wraps: { [x.kid]: "w1.x", [y.kid]: "w1.y" } } });
  await X.addSettled([rmO, rot]);
  for (let i = 0; i < 3; i++) { await Y.addSettled(X.ops()); await X.addSettled(Y.ops()); }
  const sx = await X.build(), sy = await Y.build();
  assert.ok(Y.has(toX.id), "Y took the op the removal names");
  assert.ok(!sy.orphans.includes(rmO.id) && sy.applied.has(rmO.id), "the removal applies on Y");
  assert.strictEqual(sy.isActive(m.kid), false); assert.strictEqual(sy.epoch, 2); assert.strictEqual(sx.epoch, 2);
  // a member's own ops alone still do not get past the budget
  const Z = R.create(ch, { genesis: g.id }); await Z.add(base);
  const lots = []; p = head; for (let i = 0; i < R.LIMITS.MAX_PER_MEMBER + 5; i++) { const o = await sign(y, { ch, parents: [p], at: hlc("y"), op: { type: "nodes", kid: y.kid, add: ["c0"] } }); lots.push(o); p = o.id; }
  const rz = await Z.add(lots); assert.strictEqual(rz.rejected.filter(z => z.code === "signer_budget").length, 5, "the budget still holds for ops no manager names");
});

/* ---------- R16-01 ---------- */
const W = require("./fixtures/e2e-world.js");
const nc = require("node:crypto");
const errOf = async p => { try { await p; return null; } catch (e) { return e; } };
T("R16-01 a former owner (genesis key) and a hostile server cannot restate a space's roster: a pruned-looking checkpoint by a key that is not the owner on this device, a checkpoint with a dangling parent next to the real heads, and a roster that leaves out an op are refused; the real owner's checkpoint goes through", async () => {
  if (!W.has) return;
  const srv = await W.server();
  try {
    const O = await W.makeSpace(srv); const A = await W.join(O, "Ann", "admin"); const E = await W.join(O, "Eve", "editor"); const V = await W.join(O, "Vic", "viewer");
    const ka = (await A.ident.get()).kid, ko = (await O.ident.get()).kid, kv = (await V.ident.get()).kid;
    await O.e2e.transfer(ka); await A.e2e.refresh(true); await E.e2e.refresh(true); await V.e2e.refresh(true);
    const real = await O.api("GET", `/v1/spaces/${O.spaceId}/roster`);
    const st0 = await R.build(O.e2e.ch, real.ops, { genesis: O.em.genesis });
    const state = R.snapshotOf(st0); state.owner = ko;
    state.members = state.members.map(m => m[0] === ko ? [m[0], m[1], m[2], "owner", "active", m[5], m[6], []] : m[0] === ka ? [m[0], m[1], m[2], m[3], "removed", "", m[6], m[6].map(x => x + ":0")] : m);
    const fake = nc.randomBytes(32).toString("hex"); const signer = await O.ident.signer(); const sg = { kid: ko, sign: signer.sign };
    const at = Date.now().toString(36).padStart(9, "0") + "0001x";
    const cpPruned = await R.signOp({ ch: O.e2e.ch, parents: [fake], at, op: { type: "checkpoint", n: 7, prev: fake, state, owners: [] } }, sg);
    const cpDangling = await R.signOp({ ch: O.e2e.ch, parents: [...real.heads, fake].sort(), at, op: { type: "checkpoint", n: 7, prev: fake, state, owners: [] } }, sg);
    const gen = real.ops.find(o => o.op.type === "genesis");
    E.apiHook = async (m, p, json) => (m === "GET" && /\/roster$/.test(p) ? Object.assign({}, json, { ops: [gen, cpPruned] }) : json);
    const e1 = await errOf(E.e2e.refresh(true));
    assert.strictEqual(e1 && e1.code, "roster_checkpoint", "a checkpoint by a key that is not the owner on this device is refused");
    assert.strictEqual(E.e2e.roster().role(ka), "owner"); assert.strictEqual(E.e2e.roster().role(ko), "admin");
    A.apiHook = async (m, p, json) => (m === "GET" && /\/roster$/.test(p) ? Object.assign({}, json, { ops: json.ops.concat([cpDangling]) }) : json);
    await A.e2e.refresh(true); const s2 = A.e2e.roster();
    assert.ok(s2.root !== cpDangling.id && s2.isActive(ka) && s2.role(ka) === "owner", "a checkpoint with a dangling parent next to held history is not the root");
    assert.strictEqual(s2.ignored.get(cpDangling.id) || (s2.orphans.includes(cpDangling.id) ? "orphan" : ""), s2.ignored.has(cpDangling.id) ? "checkpoint_past" : "orphan");
    { const r0 = R.create(O.e2e.ch, { genesis: O.em.genesis }); await r0.add(real.ops.concat([cpDangling])); const sx = await r0.build(); assert.strictEqual(sx.ignored.get(cpDangling.id), "checkpoint_past"); }
    A.apiHook = null; E.apiHook = null;
    // the owner removes Vic; a server that later leaves the removal out is refused (the device saw it applied)
    await A.e2e.remove(kv); await E.e2e.refresh(true); assert.strictEqual(E.e2e.roster().isActive(kv), false);
    E.apiHook = async (m, p, json) => (m === "GET" && /\/roster$/.test(p) ? Object.assign({}, json, { ops: json.ops.filter(o => !(o.op.type === "remove" || o.op.type === "rotate")) }) : json);
    const e3 = await errOf(E.e2e.refresh(true)); assert.strictEqual(e3 && e3.code, "roster_rollback"); assert.strictEqual(E.e2e.roster().isActive(kv), false);
    E.apiHook = null;
    // the real owner's checkpoint (the server prunes the history): taken by a device that saw the history
    for (let i = 0; i < 2; i++) for (const D of [O, A, E]) await errOf(D.sync()); // (R16-07: each device states its roster protocol)
    await A.e2e.checkpoint(); const served = await E.api("GET", `/v1/spaces/${O.spaceId}/roster`);
    assert.ok(served.ops.length <= 3, "the server pruned the history"); await E.e2e.refresh(true);
    assert.strictEqual(E.e2e.roster().rootN, 1); assert.strictEqual(E.e2e.roster().role(ka), "owner");
  } finally { await srv.close(); }
});

/* ---------- R16-06 ---------- */
const CC = require("./fixtures/crdt-world.js");
const PW = require("./fixtures/p2p-world.js");
const SM = require("../lib/sync-merge.js");
const GM = require("../lib/gc-mark.js");
const realNow = Date.now;
const atW = (W, fn) => { Date.now = () => W.T; return Promise.resolve().then(fn).finally(() => { Date.now = realNow; }); };
const tombs = rec => Object.entries((rec && rec._clk) || {}).filter(([k, v]) => /[.#]/.test(k) && typeof v === "string" && v[0] === "~");
function makeRec(A, id, steps) { A.run(() => { A.Store.put("tasks", { id, createdAt: A.now(), title: "t-" + id, steps: steps.map(s => ({ id: s, text: s, done: false })) }); }); }
const stepIds = (D, id) => ((D.Store.get("tasks", id) || {}).steps || []).map(s => s.id);
function removeStep(D, id, sid) { D.run(() => { const r = JSON.parse(JSON.stringify(D.Store.get("tasks", id))); r.steps = r.steps.filter(s => s.id !== sid); D.Store.put("tasks", r); }); }
function setTitle(D, id, t) { D.run(() => { const r = JSON.parse(JSON.stringify(D.Store.get("tasks", id))); r.title = t; D.Store.put("tasks", r); }); }
/** A's clock: fast by `fast` while it syncs idle, then set to `after`; A removes s1 while C (unaware) renames r1. → removal held everywhere? */
async function clockCase(seed, fast, after) {
  const W = CC.World(seed, ["new", "new", "new"]);
  const [A, B, C] = await PW.setup(W, W.devices, { gc: () => true, staleDays: 2000 });
  [A, B, C].forEach(D => { D.skew = 0; });
  let out = null;
  await atW(W, async () => {
    makeRec(B, "r1", ["s1", "s2"]);
    for (let i = 0; i < 2; i++) { await PW.session(W, A, B, {}); await PW.session(W, A, C, {}); await PW.session(W, B, C, {}); }
    W.T += 3600000; A.skew = fast;
    for (let i = 0; i < 2; i++) { W.T += 60000; await PW.session(W, A, B, {}); await PW.session(W, A, C, {}); await PW.session(W, B, C, {}); }
    W.T += 60000; A.skew = after; removeStep(A, "r1", "s1"); await A.ps.produce(); A.skew = 0; // (a device far behind the others makes sessions ping-pong: not this case)
    W.T += 1000; setTitle(C, "r1", "C's rename"); await C.ps.produce();
    W.T += 60000; await PW.session(W, A, B, {});
    const onB = tombs(B.Store.get("tasks", "r1")).length;
    W.T += 1000; await PW.session(W, C, B, {});
    for (let i = 0; i < 3; i++) { W.T += 60000; await PW.session(W, A, B, {}); await PW.session(W, A, C, {}); await PW.session(W, B, C, {}); }
    out = { onB, held: [A, B, C].every(D => !stepIds(D, "r1").includes("s1") && D.Store.get("tasks", "r1").title === "C's rename") };
  });
  return out;
}
T("R16-06a a clock 2 h fast while idle, then corrected: the next removal is not collected on arrival (coverage claims are capped at the receiver's clock) and does not come back", async () => {
  const r = await clockCase(36000, 2 * 3600000, 0);
  assert.ok(r.onB >= 1, "B keeps the tombstone it was just given"); assert.ok(r.held, "the removal holds on every device");
});
T("R16-06b a clock set back 2 h after stating its coverage: the HLC floor stamps the next removal past what it stated, so it does not come back", async () => {
  const r = await clockCase(36001, 0, -2 * 3600000);
  assert.ok(r.held, "the removal holds on every device");
});
T("R16-06c units: coverage capped at now; lib/hlc.js floor past MAX_SKEW (up to a day); a tombstone a merge delivers is not collected in that merge", async () => {
  const cov = GM.coverage({ nodes: new Map([["nb", "kb"]]), own: "na", ownHw: 0, vector: { nb: 3 }, hwAt: { nb: { seq: 3, hw: 5000 } }, haves: new Map(), now: 4000 });
  assert.deepStrictEqual(cov, { nb: 4000 });
  const now = 1e12; const fl = H.encode(now + 2 * 3600000, 0, "na");
  const c = H.create({ node: "na", now: () => now, floor: fl }); assert.ok(c.tick() > fl, "the floor holds past MAX_SKEW");
  const c2 = H.create({ node: "na", now: () => now, floor: H.encode(now + 3 * 864e5, 0, "na") }); assert.ok(H.decode(c2.tick()).ms === now, "a floor further than a day is ignored");
  const W = CC.World(5, ["new"]); const A = W.devices[0];
  A.run(() => A.Store.put("tasks", { id: "r1", createdAt: A.now(), title: "t", steps: [{ id: "s1", text: "s1", done: false }, { id: "s2", text: "s2", done: false }] }));
  const live = JSON.parse(JSON.stringify(A.Store.get("tasks", "r1"))); W.T += 5000; removeStep(A, "r1", "s1");
  const rec = JSON.parse(JSON.stringify(A.Store.get("tasks", "r1"))); const t = GM.hlcMs(rec._clk["steps.s1"].slice(1));
  const gc = { below: new Map([[A.crdt.node, t + 3600000]]) }; const nowM = t + 3600000;
  const a = { format: "trellis-sync", version: 1, tasks: { r1: live } }, b = { format: "trellis-sync", version: 1, tasks: { r1: rec } };
  assert.ok(SM.mergeSnapshots(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), { now: nowM }).snapshot.tasks.r1._clk["steps.s1"], "without gc the merge keeps it");
  const m = SM.mergeSnapshots(a, b, { now: nowM, gc }).snapshot;
  assert.ok(m.tasks.r1._clk["steps.s1"], "the delivered tombstone stays");
  const m2 = SM.mergeSnapshots(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(b)), { now: nowM, gc }).snapshot;
  assert.ok(!m2.tasks.r1._clk["steps.s1"], "one both sides hold is collected");
});

/* ---------- R16-05 ---------- */
T("R16-05 one peer applied a removed device's batch past its cutoff: positions are clamped to the cutoff, so the watermark still moves and tombstones are collected", async () => {
  const W = CC.World(35000, ["new", "new", "new"]);
  const [A, B, M] = await PW.setup(W, W.devices, { gc: () => true, staleDays: 2000 });
  await atW(W, async () => {
    makeRec(A, "r1", ["s1", "s2"]); makeRec(M, "m1", ["x"]);
    for (let i = 0; i < 2; i++) { await PW.session(W, A, B, {}); await PW.session(W, A, M, {}); await PW.session(W, B, M, {}); }
    W.T += 1000; setTitle(M, "m1", "late"); await PW.session(W, M, B, {});
    const cut = Number(A.ring.channel(PW.CH).state().bseen[M.crdt.node]) || 0;
    const rmO = await R.signOp({ ch: PW.CH, parents: A.roster.heads(), at: H.encode(1700000000000 + 100, 0, "adm"), op: { type: "remove", kid: M.id.kid, cutoff: { [M.crdt.node]: cut } } }, PW.admin().signer);
    await A.roster.add([rmO]); A.ps.rosterChanged();
    W.T += 1000; await PW.session(W, A, B, {});
    assert.ok(B.ps.status().vector[M.crdt.node] > A.ps.status().vector[M.crdt.node], "B stands past the cutoff on M's node");
    W.T += 600000; removeStep(A, "r1", "s1");
    for (let i = 0; i < 40; i++) { W.T += 3 * 3600000; await PW.session(W, A, B, {}); }
    const g = A.ps.status().gc;
    assert.notStrictEqual(g.why, "removed_lag"); assert.ok(Object.keys(g.below).length > 0, "a watermark");
    assert.strictEqual(tombs(A.Store.get("tasks", "r1")).length, 0, "the tombstone was collected");
  });
  // the unit: positions past the cutoff count as the cutoff; one below it still holds W back
  const base = { me: "ka", myNode: "na", myVector: { nm: 3 }, myHist: [[0, { na: 1, nb: 1 }]], now: 10, peers: new Map([["kb", { seen: 10, have: { node: "nb", vector: { nm: 4 } }, hist: [[0, { na: 1, nb: 1 }]] }]]) };
  const mem = cutV => [{ kid: "ka", status: "active", nodes: ["na"] }, { kid: "kb", status: "active", nodes: ["nb"] }, { kid: "km", status: "removed", nodes: ["nm"], cut: { nm: cutV } }];
  assert.strictEqual(GM.watermark(Object.assign({ members: mem(3) }, base)).why, "");
  assert.strictEqual(GM.watermark(Object.assign({ members: mem(4) }, base)).why, "removed_lag");
});

/* ---------- R16-09 ---------- */
T("R16-09 a device paired after a collection, holding an older copy of the library: it takes the snapshot's copy of records it adds nothing to, so the collected removal stays; its own records and edits still go out", async () => {
  const W = CC.World(37000, ["new", "new", "new"]); const [A, B, N] = W.devices;
  await PW.setup(W, [A, B], { gc: () => true });
  await atW(W, async () => {
    makeRec(A, "r1", ["s1", "s2"]); makeRec(A, "r2", ["t1", "t2"]); for (let i = 0; i < 2; i++) await PW.session(W, A, B, {});
    const merged = SM.mergeSnapshots(PW.build(N), PW.build(A), { now: N.now() }).snapshot; PW.apply(N, merged, PW.build(N));
    W.T += 60000; removeStep(A, "r1", "s1"); removeStep(A, "r2", "t1");
    for (let i = 0; i < 20; i++) { W.T += 60000; await PW.session(W, A, B, {}); }
    assert.strictEqual(tombs(A.Store.get("tasks", "r1")).length, 0, "the group collected the tombstone");
    // N edits r2 (a title) and makes a record of its own before it pairs
    W.T += 1000; setTitle(N, "r2", "N's title"); makeRec(N, "n1", ["x"]);
    W.T += 60000; await PW.join(W, N, A, 3); await PW.session(W, N, A, {});
    for (let i = 0; i < 3; i++) { W.T += 60000; await PW.session(W, A, B, {}); await PW.session(W, N, B, {}); await PW.session(W, N, A, {}); }
    for (const D of [A, B, N]) {
      assert.deepStrictEqual(stepIds(D, "r1"), ["s2"], D.name + ": the collected removal holds");
      assert.ok(D.Store.get("tasks", "n1"), D.name + ": N's own record went out");
      assert.strictEqual(D.Store.get("tasks", "r2").title, "N's title", D.name + ": N's edit went out");
    }
  });
});

/* ---------- R16-03 ---------- */
T("R16-03 two parts of a group apart for staleDays, each collecting a removal: when they meet, one part comes back and the other part's removal holds on every device (in records the returning part never touched); before, both came back", async () => {
  for (const seed of [32001, 32002]) {
    const W = CC.World(seed, ["new", "new", "new", "new"]);
    const all = await PW.setup(W, W.devices, { gc: () => true, staleDays: 0.01 }); const [A, , C, D] = all;
    await atW(W, async () => {
      makeRec(A, "r1", ["s1", "s2"]); makeRec(A, "r9", ["z1", "z2"]); makeRec(A, "r5", ["q1"]);
      for (let i = 0; i < 2; i++) for (let x = 0; x < 4; x++) for (let y = x + 1; y < 4; y++) await PW.session(W, all[x], all[y], {});
      W.T += 60000; removeStep(A, "r1", "s1"); removeStep(D, "r9", "z1"); setTitle(C, "r5", "C's edit");
      for (let i = 0; i < 30; i++) { W.T += 60000; await PW.session(W, all[0], all[1], {}); await PW.session(W, C, D, {}); }
      assert.strictEqual(tombs(A.Store.get("tasks", "r1")).length + tombs(D.Store.get("tasks", "r9")).length, 0, "both parts collected");
      W.T += 1000; await PW.session(W, C, A, {});
      for (let i = 0; i < 4; i++) for (let x = 0; x < 4; x++) for (let y = x + 1; y < 4; y++) { W.T += 1000; await PW.session(W, all[x], all[y], {}); }
      const r1held = all.every(X => !stepIds(X, "r1").includes("s1")), r9held = all.every(X => !stepIds(X, "r9").includes("z1"));
      assert.ok(r1held || r9held, `seed ${seed}: the removal of the part that stayed holds everywhere (r1 ${r1held}, r9 ${r9held})`);
      const first = CC.stable(W.records(all[0])); all.forEach(X => assert.strictEqual(CC.stable(W.records(X)), first, `seed ${seed}: ${X.name} converged`));
      assert.ok(all.every(X => X.Store.get("tasks", "r5").title === "C's edit"), "C's edit made apart is kept");
    });
  }
});

/* ---------- R16-10 ---------- */
T("R16-10 a server that hides one rotation from a device for 49 h only delays the batches sealed under it: the device holds them (no position taken) and opens them once the roster shows the epoch", async () => {
  if (!W.has) return;
  const srv = await W.server(); const realNow0 = Date.now;
  try {
    const O = await W.makeSpace(srv); const A = await W.join(O, "Ann", "editor"); const V = await W.join(O, "Vic", "editor");
    O.put("tasks", { id: "t0", title: "before" }); await W.settle([O, A, V]);
    V.apiHook = async (m, p, json) => (m === "GET" && /\/roster$/.test(p) ? Object.assign({}, json, { ops: json.ops.filter(o => o.op.type !== "rotate"), heads: json.heads }) : json);
    await O.e2e.rotate(); await A.e2e.refresh(true);
    A.put("tasks", { id: "a1", title: "Ann's task under epoch 2" }); await errOf(A.sync());
    await errOf(V.sync()); assert.ok(!V.Store.get("tasks", "a1"));
    Date.now = () => realNow0() + 49 * 3600000;
    try {
      assert.strictEqual(await errOf(V.sync()), null, "Vic's sync goes on");
      assert.ok(!(V.e2e.codec().skipped || []).some(s => s.code === "epoch_unknown"), "nothing skipped");
      V.apiHook = null; for (let i = 0; i < 3; i++) { await errOf(V.sync()); await errOf(A.sync()); await errOf(O.sync()); }
      A.put("tasks", { id: "a2", title: "Ann's next task" }); await errOf(A.sync()); for (let i = 0; i < 2; i++) await errOf(V.sync());
    } finally { Date.now = realNow0; }
    assert.ok(V.Store.get("tasks", "a1"), "the batch held for two days opens"); assert.ok(V.Store.get("tasks", "a2"));
  } finally { await srv.close(); }
});

/* ---------- R16-07 ---------- */
T("R16-07 a device states its roster protocol with its HAVE (the server's checkpoint gate); an operation of a type this version does not know raises \"update the app\"", async () => {
  if (!W.has) return;
  const srv = await W.server();
  try {
    const O = await W.makeSpace(srv); const A = await W.join(O, "Ann", "editor");
    O.put("tasks", { id: "t1", title: "x" }); for (let i = 0; i < 2; i++) { await O.sync(); await A.sync(); }
    const spj = JSON.parse(W.fs.readFileSync(W.path.join(W.nsDir(srv, O.spaceId), "space.json"), "utf8"));
    assert.ok(Object.values(spj.members).every(m => m.rv === 2), "each member's device stated rv 2: " + JSON.stringify(Object.values(spj.members).map(m => m.rv)));
    const fut = { v: 1, ch: O.e2e.ch, id: "f".repeat(64), parents: ["e".repeat(64)], at: Date.now().toString(36).padStart(9, "0") + "0000x", by: (await O.ident.get()).kid, sig: "AAAA", op: { type: "promote2", kid: "x" } };
    A.apiHook = async (m, p, json) => (m === "GET" && /\/roster$/.test(p) ? Object.assign({}, json, { ops: json.ops.concat([fut]) }) : json);
    await A.e2e.refresh(true); assert.strictEqual(A.e2e.flags().update, true, "an unknown operation type asks for an update");
    A.apiHook = null; await A.e2e.refresh(true); assert.ok(!A.e2e.flags().update, "cleared once it is gone");
  } finally { await srv.close(); }
});

/* ---------- R16 info: P2P HAVEs bound to the group ---------- */
const P = require("../lib/peer-proto.js");
T("R16-info a P2P HAVE names its group's channel (signed); a statement of another group (same identity) forwarded into this one is refused", async () => {
  const W = CC.World(33100, ["new", "new", "new"]);
  const [A, B, C] = await PW.setup(W, W.devices, { gc: () => true });
  await atW(W, async () => {
    makeRec(A, "r1", ["s1"]); await PW.session(W, A, B, {}); await PW.session(W, A, C, {}); await PW.session(W, B, C, {});
    const genuine = A.m.p2pSync[PW.CH].peers[C.id.kid].have;
    assert.strictEqual(genuine.ch, PW.CH, "the HAVE carries the group's channel");
    const other = await P.signHave(Object.assign({}, genuine, { ctr: genuine.ctr + 100, ch: "p2p:another", sig: undefined, low: Object.fromEntries(Object.keys(genuine.low).map(k => [k, genuine.low[k] + 1e9])) }), C.id);
    let done = false; B.hooks.haves = list => (done ? list : ((done = true), list.concat([other])));
    W.T += 1000; const [ra] = await PW.session(W, A, B, {});
    assert.ok(ra.failures.includes("bad_have"), JSON.stringify(ra.failures));
    assert.ok(A.m.p2pSync[PW.CH].peers[C.id.kid].have.ctr < other.ctr, "A kept C's statement for this group");
  });
});

(async () => {
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`r16.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
