"use strict";
/* node app/test/p2p-gc.test.js [seeds=6] [steps=250] — step P5, the tombstone watermark without a server
   (docs/P2P-MULTIUSER-PLAN.md 1.6; lib/gc-mark.js, lib/sync-merge.js gcClk, js/spaces/peer-sync.js; CONTRACT.md "Peer sync").
   On the crdt-converge harness (app/test/fixtures/crdt-world.js World: real js/core/store.js, js/sync/crdt.js stamper and op log,
   lib/sync-merge.js, wall clocks skewed by up to ±2 minutes, the oracle "items and blocks kept iff no removal saw their
   newest version") with app/test/fixtures/p2p-world.js, every group device collecting (env.gc).
     GC-01 property: 3–5 devices, random partitions, cut links, shuffled and duplicated batches, edits in flight, time moving
           fast enough for the watermark to pass removals: no resurrection while every device is non-stale (the oracle),
           no lost edit, identical records everywhere once quiet, and tombstones really collected (none left under W).
     GC-02 a device stale past staleDays comes back: the others collected without it; it takes a snapshot first and keeps
           its own copy only of the records it changed while away, so only removals in those records can come back.
     GC-03 forged, lowered, replayed and misattributed HAVEs cannot advance W (signatures checked, the minimum taken,
           roster members only, forwarded statements verified with their own device's key).
     GC-04 removed devices drop out of W (their lows no longer hold it back, their forwarded HAVEs are ignored, their
           nodes get no watermark); an active device never heard from holds W back until it is stale; legacy freezes W.
     GC-05 lib/gc-mark.js and gcClk units: coverage, the minimum, the SKEW_MS margin, stale(), current clocks only.
     GC-07 GC-01 with clock faults (red team R16-06): a device's clock is set back by up to 3 h while it edits and seals.
     GC-08 GC-01 with a late joiner (red team R16-09): a device with an older copy of the library pairs half way.
     GC-09 red team PEER-01: a member forging its watermark in a signed HAVE, then sending a snapshot that omits records,
           deletes nothing on the honest device (bounded at the protocol, vouched for against the owners' own statements,
           and the stale path's snapshot neither deletes what it lacks nor replaces what this device cannot vouch for).
     GC-10 red team PEER-01 units: peer-proto's bound, gc-mark bound() / vouched(), filterKnown upTo.
     GC-06 the encrypted relay of an E2E space (the real server, app/test/fixtures/e2e-world.js): signed HAVEs relayed,
           every member collects, forged / foreign / misattributed statements refused, a late joiner gets nothing back. */
const assert = require("node:assert");
const CC = require("./fixtures/crdt-world.js");
const PW = require("./fixtures/p2p-world.js");
const P = require("../lib/peer-proto.js");
const R = require("../lib/roster.js");
const H = require("../lib/hlc.js");
const GM = require("../lib/gc-mark.js");
const SM = require("../lib/sync-merge.js");
const { World, checkOracle, stable } = CC;

const SEEDS = +(process.argv[2] || 6), STEPS = +(process.argv[3] || 250);
let n = 0; const realNow = Date.now;
const okA = async (name, fn) => { const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); };
const at = (W, fn) => { Date.now = () => W.T; return Promise.resolve().then(fn).finally(() => { Date.now = realNow; }); };
const tombs = rec => Object.entries((rec && rec._clk) || {}).filter(([k, v]) => /[.#]/.test(k) && typeof v === "string" && v[0] === "~");
const allTombs = (W, D) => { let c = 0; const r = W.records(D); CC.COLLS.forEach(k => Object.values(r[k]).forEach(x => { c += tombs(x).length; })); return c; };
/** Tombstones in D's records that D's own watermark collects (must be none once D swept). */
function underW(W, D) {
  const g = D.ps.status().gc; if (!g || !Object.keys(g.below).length) return 0; const below = GM.fromObj(g.below); let c = 0;
  const r = W.records(D);
  CC.COLLS.forEach(k => Object.values(r[k]).forEach(x => { if (!SM.clkOf(x)) return; tombs(x).forEach(([, v]) => { const del = v.slice(1).split("~")[0]; const w = below.get(del.slice(13)); if (w !== undefined && GM.hlcMs(del) < w - GM.SKEW_MS) c++; }); }));
  return c;
}
async function quiesce(W, group, max = 14) {
  let prev = null, rounds = 0; W.T += 600000; // every removal is now more than SKEW_MS old
  for (; rounds < max; rounds++) {
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) { W.T += 1000; await at(W, () => PW.session(W, group[i], group[j], {})); }
    const sig = stable(group.map(W.records)) + stable(group.map(D => D.ps.status().full)); // (the watermark itself moves on with time)
    if (sig === prev) break; prev = sig;
  }
  return rounds;
}

async function runGc(seed, o = {}) {
  const R0 = CC.rng(seed * 17 + 3); const g = 3 + Math.floor(R0() * 3);
  const W = World(seed, Array(g + (o.join ? 1 : 0)).fill("new"));
  // GC-08 (red team R16-09): the last device starts outside the group with a copy of the library, joins half way
  const late = o.join ? W.devices[g] : null;
  const group = await PW.setup(W, W.devices.slice(0, g), { gc: () => true, storeCap: D => (D === W.devices[1] ? 4 : 0) });
  let parts = new Map(group.map(D => [D, 0]));
  const removals = () => { let c = 0; W.items.forEach(m => m.forEach(l => { c += l.dels.length; })); return c; };
  for (let s = 0; s < STEPS; s++) {
    W.T += W.int(1, 20000);
    if (late && s === 20) { const m = SM.mergeSnapshots(PW.build(late), PW.build(group[0]), { now: late.now() }).snapshot; PW.apply(late, m, PW.build(late)); }
    if (late && s === STEPS >> 1) { await at(W, () => PW.join(W, late, group[0], g + 1)); group.push(late); parts.set(late, parts.get(group[0])); }
    if (W.R() < 0.05) parts = new Map(group.map(D => [D, Math.floor(W.R() * 2)]));
    // GC-07 (red team R16-06): a device's clock is set back by 10 min to 3 h while it edits (removals too) and seals, after
    // it stated its coverage; then it is right again (a device far behind the others makes sessions ping-pong on clamped
    // times, a separate matter: lib/sync-merge.js clampFuture)
    if (o.jumps && W.R() < o.jumps) { const D = W.pick(group); const k = D.skew; D.skew = -W.int(600000, 3 * 3600000); for (let i = 0; i < 3; i++) W.edit(D); await at(W, () => D.ps.produce()); D.skew = k; continue; }
    const x = W.R();
    if (x < 0.3) { const A = W.pick(group); const peers = group.filter(B => B !== A && parts.get(B) === parts.get(A)); if (peers.length) await at(W, () => PW.session(W, A, W.pick(peers), { edits: 0.03, loss: 0.02, chaos: W.R() < 0.4 })); }
    else if (x < 0.36) await at(W, () => W.pick(group).ps.produce());
    else W.edit(W.pick(group));
  }
  const rounds = await quiesce(W, group);
  assert.ok(rounds < 14, `seed ${seed}: settles`);
  const first = stable(W.records(group[0]));
  group.forEach(D => assert.strictEqual(stable(W.records(D)), first, `seed ${seed}: ${D.name} converged (collected the same tombstones)`));
  const d0 = PW.digestOf(group[0]); group.forEach(D => assert.strictEqual(PW.digestOf(D), d0, `seed ${seed}: ${D.name} same digest`));
  const checked = checkOracle(W, seed); // no resurrection, no lost edit
  group.forEach(D => assert.strictEqual(underW(W, D), 0, `seed ${seed}: ${D.name} holds no tombstone under its watermark`));
  group.forEach(D => assert.deepStrictEqual(D.ps.status().withheld, {}, `seed ${seed}: nothing withheld`));
  const bad = Object.keys(W.p2pStats.failures).filter(k => k !== "fork"); assert.deepStrictEqual(bad, [], `seed ${seed}: no verification failed: ${JSON.stringify(W.p2pStats.failures)}`);
  return { removals: removals(), left: allTombs(W, group[0]), checked, collecting: group.every(D => D.ps.status().gc && D.ps.status().gc.collecting) };
}

/** A record with a checklist, made on A and synced to every device. */
function makeRec(W, A, id, steps) {
  A.run(() => { const rec = { id, createdAt: A.now(), title: "t-" + id, steps: steps.map(s => ({ id: s, text: s, done: false })) }; A.Store.put("tasks", rec); });
}
const stepIds = (D, id) => ((D.Store.get("tasks", id) || {}).steps || []).map(s => s.id);
function removeStep(D, id, sid) { D.run(() => { const r = JSON.parse(JSON.stringify(D.Store.get("tasks", id))); r.steps = r.steps.filter(s => s.id !== sid); D.Store.put("tasks", r); }); }
function setTitle(D, id, t) { D.run(() => { const r = JSON.parse(JSON.stringify(D.Store.get("tasks", id))); r.title = t; D.Store.put("tasks", r); }); }

(async () => {
  await okA(`GC-01 property: no resurrection while every device is non-stale; identical state, no lost edit, tombstones collected (none left under W) [${SEEDS} seeds × ${STEPS} steps]`, async () => {
    let rem = 0, left = 0, checked = 0;
    for (let s = +(process.env.GC_FROM || 0); s < SEEDS; s++) { const r = await runGc(31000 + s); rem += r.removals; left += r.left; checked += r.checked; assert.ok(r.collecting, "every device collects"); }
    console.log(`    ${rem} removals, ${left} tombstones left at the end, ${checked} values checked`);
    if (SEEDS >= 6) assert.ok(rem > 20 && left < rem / 2, "most removals' tombstones were collected: " + left + " of " + rem);
  });

  await okA(`GC-07 property under clock faults (red team R16-06): clocks set back by up to 3 h while devices edit and seal; still no resurrection, identical state, no lost edit [${Math.max(2, SEEDS >> 1)} seeds × ${STEPS} steps]`, async () => {
    let rem = 0;
    for (let s = 0; s < Math.max(2, SEEDS >> 1); s++) { const r = await runGc(37000 + s, { jumps: 0.02 }); rem += r.removals; }
    console.log(`    ${rem} removals under clock faults`);
  });

  await okA(`GC-08 property with a late joiner (red team R16-09): a device holding an older copy of the library pairs half way through; still no resurrection, identical state, no lost edit [${Math.max(2, SEEDS >> 1)} seeds × ${STEPS} steps]`, async () => {
    let rem = 0;
    for (let s = 0; s < Math.max(2, SEEDS >> 1); s++) { const r = await runGc(38000 + s, { join: true }); rem += r.removals; }
    console.log(`    ${rem} removals with a late joiner`);
  });

  await okA("GC-02 a stale device comes back: the others collected without it; it takes a snapshot first and only removals in records it changed while away can come back (the residual)", async () => {
    const W = World(32000, ["new", "new", "new"]); const DAYS = 0.01; // 14.4 minutes
    const [A, B, C] = await PW.setup(W, W.devices, { gc: () => true, staleDays: DAYS });
    await at(W, async () => {
      makeRec(W, A, "r1", ["s1", "s2"]); makeRec(W, A, "r2", ["t1", "t2"]); makeRec(W, A, "r3", ["u1", "u2"]);
      await PW.session(W, A, B, {}); await PW.session(W, A, C, {}); await PW.session(W, B, C, {});
      assert.deepStrictEqual(stepIds(C, "r1"), ["s1", "s2"]);
      // C goes away; A removes s1, t1 and u1; C, away, edits r2 (a title) and nothing else
      W.T += 60000; removeStep(A, "r1", "s1"); removeStep(A, "r2", "t1"); removeStep(A, "r3", "u1");
      W.T += 1000; setTitle(C, "r2", "C's title while away"); await C.ps.produce();
      for (let i = 0; i < 30; i++) { W.T += 60000; await PW.session(W, A, B, {}); }
      const g = A.ps.status().gc;
      assert.ok(g.stale.includes(C.id.kid), "C is stale on A: " + JSON.stringify(g));
      assert.strictEqual(tombs(A.Store.get("tasks", "r1")).length, 0, "A collected r1's tombstone without C");
      assert.strictEqual(tombs(B.Store.get("tasks", "r3")).length, 0, "B collected r3's tombstone without C");
      // C comes back
      W.T += 1000; const [rc] = await PW.session(W, C, A, {});
      assert.ok(rc.snap >= 1, "C took a snapshot first: " + JSON.stringify(rc));
      await quiesce(W, [A, B, C]);
      [A, B, C].forEach(D => {
        assert.deepStrictEqual(stepIds(D, "r1"), ["s2"], D.name + ": r1's removal stays (C did not change r1 while away)");
        assert.deepStrictEqual(stepIds(D, "r3"), ["u2"], D.name + ": r3's removal stays");
        assert.strictEqual(D.Store.get("tasks", "r2").title, "C's title while away", D.name + ": C's edit while away is kept");
      });
      // the residual: r2 (changed by C while away) may bring t1 back; every device agrees either way
      const r2 = stepIds(A, "r2"); assert.ok(r2.includes("t2"));
      assert.strictEqual(stable(W.records(C)), stable(W.records(A))); assert.strictEqual(stable(W.records(B)), stable(W.records(A)));
      assert.strictEqual(C.ps.status().stale, false, "C left the stale state");
    });
    // control: without the snapshot first (the stale path off), C would bring every removal back
    const W2 = World(32000, ["new", "new", "new"]);
    const [A2, B2, C2] = await PW.setup(W2, W2.devices, { gc: () => true, staleDays: DAYS });
    await at(W2, async () => {
      makeRec(W2, A2, "r1", ["s1", "s2"]); await PW.session(W2, A2, B2, {}); await PW.session(W2, A2, C2, {});
      W2.T += 60000; removeStep(A2, "r1", "s1");
      for (let i = 0; i < 30; i++) { W2.T += 60000; await PW.session(W2, A2, B2, {}); }
      assert.strictEqual(tombs(A2.Store.get("tasks", "r1")).length, 0);
      C2.hooks.noStale = true; // (lib/gc-mark.js stale() bypassed through the hook below)
      const orig = GM.stale; GM.stale = () => false;
      try { await PW.session(W2, C2, A2, {}); } finally { GM.stale = orig; }
      assert.deepStrictEqual(stepIds(A2, "r1").sort(), ["s1", "s2"], "control: a stale device merging as before P5 resurrects s1 (what the snapshot-first rule prevents)");
    });
  });

  await okA("GC-03 forged, lowered, replayed or misattributed HAVEs cannot advance W", async () => {
    const W = World(33000, ["new", "new", "new"]);
    const [A, B, C] = await PW.setup(W, W.devices, { gc: () => true });
    await at(W, async () => {
      makeRec(W, A, "r1", ["s1", "s2"]);
      await PW.session(W, A, B, {}); await PW.session(W, A, C, {}); await PW.session(W, B, C, {});
      W.T += 600000; removeStep(A, "r1", "s1"); await PW.session(W, A, B, {}); await PW.session(W, A, C, {});
      W.T += 600000; await PW.session(W, B, C, {}); await PW.session(W, A, B, {}); await PW.session(W, A, C, {});
      const base = A.ps.status().gc.below; const nA = A.crdt.node;
      assert.ok(base[nA] > 0, "a watermark for A's node: " + JSON.stringify(A.ps.status().gc));
      const once = extra => { let done = false; return list => (done ? list : ((done = true), list.concat(extra))); };
      const inflated = g => Object.keys(g).some(k => g[k] > base[k] + 3600000);
      const wc = require("node:crypto").webcrypto; const cHave = () => A.m.p2pSync[PW.CH].peers[C.id.kid].have;
      // (1) B forwards C's HAVE with its low raised: the signature fails, A counts the failure and keeps C's genuine one
      const genuine = cHave();
      const forged = Object.assign({}, genuine, { ctr: genuine.ctr + 50, low: Object.fromEntries(Object.keys(genuine.low).map(k => [k, genuine.low[k] + 1e9])) });
      B.hooks.haves = once([forged]);
      W.T += 1000; const [ra] = await PW.session(W, A, B, {});
      assert.ok(ra.failures.includes("bad_have"), "A refused the forged statement: " + JSON.stringify(ra.failures));
      assert.ok(cHave().ctr < forged.ctr, "A kept C's genuine HAVE");
      assert.ok(!inflated(A.ps.status().gc.below), "W did not take the forged low: " + JSON.stringify(A.ps.status().gc.below));
      // (2) a genuine but lowered HAVE (C signs a lower low, forwarded by B): taken, and W can only stay or go down
      const ctr = cHave().ctr + 1000; const low = Object.fromEntries(Object.keys(base).map(k => [k, 5]));
      const hLow = await P.signHave({ devId: C.id.kid, node: C.crdt.node, vector: genuine.vector, low, at: W.T, ctr }, C.id);
      const before = A.ps.status().gc.below;
      B.hooks.haves = once([hLow]); W.T += 1000; await PW.session(W, A, B, {});
      assert.strictEqual(cHave().ctr, ctr, "the lowered statement is C's newest");
      const gl = A.ps.status().gc.below; assert.ok(Object.keys(gl).every(k => !(gl[k] > (before[k] || 0) + 60000)), "a lowered low does not raise W: " + JSON.stringify([before, gl]));
      // (3) an older statement (lower ctr) is never taken over a newer one, even with a huge low
      const old = await P.signHave({ devId: C.id.kid, node: C.crdt.node, vector: genuine.vector, low: Object.fromEntries(Object.keys(base).map(k => [k, 9e12])), at: W.T, ctr: 1 }, C.id);
      B.hooks.haves = once([old]); W.T += 1000; await PW.session(W, A, B, {});
      assert.strictEqual(cHave().ctr, ctr, "the replayed older HAVE is ignored"); assert.ok(!inflated(A.ps.status().gc.below));
      // (4) B signs a statement claiming to be C (devId C, B's key): refused
      const mis = await P.signHave({ devId: C.id.kid, node: C.crdt.node, vector: genuine.vector, low: { [nA]: 9e12 }, at: W.T, ctr: ctr + 99 }, B.id);
      B.hooks.haves = once([mis]); W.T += 1000; const [ra2] = await PW.session(W, A, B, {});
      assert.ok(ra2.failures.includes("bad_have"), "misattributed HAVE refused"); assert.strictEqual(cHave().ctr, ctr);
      // (5) a HAVE carrying a channel (a statement relayed for an e2e space) is not a direct-sync statement
      const sp = await P.signHave({ devId: C.id.kid, node: C.crdt.node, vector: genuine.vector, low: { [nA]: 9e12 }, at: W.T, ctr: ctr + 200, ch: "space:abcdefghijklmnopqrstuv" }, C.id);
      B.hooks.haves = once([sp]); W.T += 1000; await PW.session(W, A, B, {});
      assert.strictEqual(cHave().ctr, ctr, "a space HAVE is not taken in direct sync");
      delete B.hooks.haves;
      assert.ok(!inflated(A.ps.status().gc.below), "W never took an attacker's low: " + JSON.stringify(A.ps.status().gc.below));
      // the optional fields are signed: dropping gc from a signed HAVE breaks it
      const withGc = await P.signHave({ devId: C.id.kid, node: C.crdt.node, vector: {}, low: {}, at: 1, ctr: 1, gc: { [nA]: 1 }, legacyAt: 5 }, C.id);
      assert.ok(await P.verifyHave(withGc, C.id.signPub, wc)); const cut = Object.assign({}, withGc); delete cut.legacyAt; assert.ok(!(await P.verifyHave(cut, C.id.signPub, wc)), "legacyAt is signed");
    });
  });

  await okA("GC-04 removed devices drop out of W; a device never heard from holds W back until stale; legacy participants freeze W", async () => {
    const W = World(34000, ["new", "new", "new"]);
    const [A, B, C] = await PW.setup(W, W.devices, { gc: () => true, staleDays: 2000 }); // (the fixture's roster was signed in 2023: C counts from its add)
    await at(W, async () => {
      makeRec(W, A, "r1", ["s1", "s2"]); await PW.session(W, A, B, {});
      // C was added but never heard from: W holds back (counted from its add, not stale yet)
      W.T += 600000; removeStep(A, "r1", "s1");
      for (let i = 0; i < 5; i++) { W.T += 120000; await PW.session(W, A, B, {}); }
      assert.strictEqual(A.ps.status().gc.why, "unknown", "an active device without a HAVE: no watermark");
      assert.strictEqual(tombs(A.Store.get("tasks", "r1")).length, 1, "nothing collected yet");
      // C is removed (signed by the admin): it drops out, W forms, and the tombstone goes
      const ops = W.p2pOps; const adm = PW.admin();
      const rm = await R.signOp({ ch: PW.CH, parents: A.roster.heads(), at: H.encode(1700000000000 + 100, 0, "adm"), op: { type: "remove", kid: C.id.kid, cutoff: {} } }, adm.signer);
      await A.roster.add([rm]); A.ps.rosterChanged(); await B.roster.add([rm]); B.ps.rosterChanged();
      assert.ok(ops.length >= 4);
      W.T += 1000; await PW.session(W, A, B, {}); W.T += 1000; await PW.session(W, A, B, {});
      const g = A.ps.status().gc;
      assert.strictEqual(g.why, "", "removed devices are not counted: " + JSON.stringify(g));
      assert.ok(!(C.crdt.node in g.below), "a removed device's node gets no watermark");
      assert.strictEqual(tombs(A.Store.get("tasks", "r1")).length, 0, "collected once C left");
      // a removed device's statement forwarded by B is ignored (no failure, not stored)
      const hc = await P.signHave({ devId: C.id.kid, node: C.crdt.node, vector: {}, low: {}, at: W.T, ctr: 9 }, C.id);
      const pB = JSON.parse(JSON.stringify(B.m.p2pSync)); pB[PW.CH].peers[C.id.kid] = { have: hc, seen: W.T }; B.m.p2pSync = pB;
      const [ra] = await PW.session(W, A, B, {}); assert.ok(!ra.failures.length, JSON.stringify(ra.failures));
      assert.ok(!(A.m.p2pSync[PW.CH].peers[C.id.kid] && A.m.p2pSync[PW.CH].peers[C.id.kid].have), "a removed device's HAVE is not kept");
    });
    // legacy participants (a device that also file-syncs) freeze W while fresh
    const W2 = World(34100, ["new", "new"]); let legacy = 0;
    const [A2, B2] = await PW.setup(W2, W2.devices, { gc: () => true, legacyAt: D => (D === W2.devices[1] ? legacy : 0) });
    await at(W2, async () => {
      makeRec(W2, A2, "r1", ["s1", "s2"]); await PW.session(W2, A2, B2, {});
      W2.T += 600000; removeStep(A2, "r1", "s1"); legacy = W2.T;
      for (let i = 0; i < 6; i++) { W2.T += 120000; await PW.session(W2, A2, B2, {}); }
      assert.strictEqual(A2.ps.status().gc.why, "legacy"); assert.strictEqual(tombs(A2.Store.get("tasks", "r1")).length, 1, "frozen while a legacy participant is fresh");
      legacy = 0; for (let i = 0; i < 3; i++) { W2.T += 120000; await A2.ps.produce(); await B2.ps.produce(); await PW.session(W2, A2, B2, {}); }
      assert.strictEqual(tombs(A2.Store.get("tasks", "r1")).length, 0, "collected once no legacy participant is reported");
    });
    // a device that does not collect (env.gc false: another channel bridges its library) keeps its tombstones, and its
    // peers do not ping-pong the record with it
    const W3 = World(34200, ["new", "new"]);
    const [A3, B3] = await PW.setup(W3, W3.devices, { gc: D => D === W3.devices[0] });
    await at(W3, async () => {
      makeRec(W3, A3, "r1", ["s1", "s2"]); await PW.session(W3, A3, B3, {});
      W3.T += 600000; removeStep(B3, "r1", "s1"); for (let i = 0; i < 6; i++) { W3.T += 120000; await PW.session(W3, A3, B3, {}); }
      assert.strictEqual(tombs(A3.Store.get("tasks", "r1")).length, 0, "A collects"); assert.strictEqual(tombs(B3.Store.get("tasks", "r1")).length, 1, "B (bridging) keeps it");
      const before = B3.ps.status().vector[B3.crdt.node]; W3.T += 1000; await PW.session(W3, A3, B3, {}); W3.T += 1000; await PW.session(W3, A3, B3, {});
      assert.strictEqual(B3.ps.status().vector[B3.crdt.node], before, "no batch goes back and forth for a collectable tombstone");
      assert.deepStrictEqual(stepIds(A3, "r1"), ["s2"]); assert.deepStrictEqual(stepIds(B3, "r1"), ["s2"]);
    });
  });

  await okA("GC-05 lib/gc-mark.js and gcClk: coverage, the minimum per node, SKEW_MS margin, stale(), current clocks only", () => {
    const nodes = new Map([["na", "ka"], ["nb", "kb"]]);
    const cov = GM.coverage({ nodes, own: "na", ownHw: 100, vector: { nb: 3 }, hwAt: { nb: { seq: 2, hw: 50 } }, haves: new Map([["kb", { node: "nb", vector: { nb: 4 }, low: { nb: 90 } }]]) });
    assert.deepStrictEqual(cov, { na: 100, nb: 50 }, "nb's HAVE low counts only once its batches up to that HAVE are applied");
    const cov2 = GM.coverage({ nodes, own: "na", ownHw: 100, vector: { nb: 4 }, hwAt: { nb: { seq: 2, hw: 50 } }, haves: new Map([["kb", { node: "nb", vector: { nb: 4 }, low: { nb: 90 } }]]) });
    assert.deepStrictEqual(cov2, { na: 100, nb: 90 });
    const mem = [{ kid: "ka", status: "active", nodes: ["na"], addedAt: "" }, { kid: "kb", status: "active", nodes: ["nb"], addedAt: "" }, { kid: "kc", status: "removed", nodes: ["nc"], addedAt: "" }, { kid: "kadm", status: "active", nodes: [], addedAt: "" }];
    const me = (low, extra) => Object.assign({ members: mem, me: "ka", myNode: "na", myVector: { na: 4, nb: 3 }, myHist: [[4, low]], now: 2000, staleMs: 5000 }, extra || {});
    const peers = new Map([["kb", { have: { node: "nb", vector: { na: 4, nb: 3 } }, hist: [[3, { na: 70, nb: 300 }]], seen: 1000 }], ["kc", { have: { node: "nc", vector: {} }, hist: [[0, { na: 1e12, nb: 1e12, nc: 1e12 }]], seen: 1000 }]]);
    const w = GM.watermark(me({ na: 100, nb: 90 }, { peers }));
    assert.deepStrictEqual(GM.toObj(w.below), { na: 70, nb: 90 }, "the minimum per node; removed members and keys without a node count for nothing");
    const w2 = GM.watermark(me({ na: 100, nb: 90 }, { peers, now: 20000 }));
    assert.deepStrictEqual(GM.toObj(w2.below), { na: 100, nb: 90 }); assert.deepStrictEqual(w2.stale, ["kb"], "a stale device drops out");
    const w3 = GM.watermark(me({ na: 100 }, { peers }));
    assert.deepStrictEqual(GM.toObj(w3.below), { na: 70 }, "a node some counted device has no low for gets no watermark");
    // a device's low counts as of the statement whose own seq every counted device has applied (its batches before then)
    const lag = new Map([["kb", { have: { node: "nb", vector: { na: 4, nb: 3 } }, hist: [[2, { na: 10, nb: 20 }], [3, { na: 70, nb: 300 }]], seen: 1000 }]]);
    assert.deepStrictEqual(GM.toObj(GM.watermark(me({ na: 100, nb: 90 }, { peers: lag, myVector: { na: 4, nb: 2 } })).below), { na: 10, nb: 20 }, "kb's batch 3 not applied here: its earlier statement counts");
    assert.strictEqual(GM.watermark(me({ na: 100, nb: 90 }, { peers: lag, myVector: { na: 4, nb: 1 } })).why, "unknown", "no statement of kb's is covered yet");
    const rl = new Map([["kb", { have: { node: "nb", vector: { na: 4, nb: 3, nc: 2 } }, hist: [[3, { na: 70, nb: 300 }]], seen: 1000 }]]);
    assert.strictEqual(GM.watermark(me({ na: 100, nb: 90 }, { peers: rl, myVector: { na: 4, nb: 3, nc: 1 } })).why, "removed_lag", "a removed device's batches applied by some and not others hold it back");
    assert.strictEqual(GM.watermark(me({ na: 100, nb: 90 }, { peers, myLegacyAt: 1500 })).why, "legacy");
    assert.strictEqual(GM.watermark(me({ na: 100, nb: 90 }, { peers: new Map() })).why, "unknown", "a member never heard from (not stale) holds it back");
    assert.ok(GM.stale({ na: 10 + GM.SKEW_MS + 1 }, { na: 10 }) && !GM.stale({ na: 10 + GM.SKEW_MS }, { na: 10 }) && GM.stale({ nz: 1e9 }, {}));
    assert.deepStrictEqual(GM.raise({ a: 5, b: 2 }, { a: 3, b: 9, __proto__x: 1 }), { a: 5, b: 9 });
    // gcClk: removal time < W − SKEW_MS, the removal's own node; current clocks only
    const t = ms => H.encode(ms, 0, "na"); const T0 = 1700000000000;
    const rec = { id: "x", updatedAt: T0, steps: [{ id: "b", text: "b" }], _clk: { "@": T0, "steps.a": "~" + t(T0 - 400000) + "~" + t(T0 - 500000), "steps.c": "~" + t(T0 - 200000), "steps.d": "~" + H.encode(T0 - 900000, 0, "nz"), "steps.b": t(T0 - 600000) } };
    const gc = { below: new Map([["na", T0]]) };
    assert.deepStrictEqual(Object.keys(SM.gcRecord(rec, gc)._clk).sort(), ["@", "steps.b", "steps.c", "steps.d"], "only a's tombstone is far enough below W and from a node with W");
    assert.strictEqual(SM.gcRecord(Object.assign({}, rec, { updatedAt: T0 + 1 }), gc).updatedAt, T0 + 1); assert.strictEqual(Object.keys(SM.gcRecord(Object.assign({}, rec, { updatedAt: T0 + 1 }), gc)._clk).length, 5, "stale clocks are left alone");
    const m = SM.mergeSnapshots({ tasks: { x: rec } }, { tasks: { x: rec } }, { now: T0, gc }).snapshot;
    assert.ok(!("steps.a" in m.tasks.x._clk) && "steps.c" in m.tasks.x._clk, "the merge collects (opts.gc)");
    // filterKnown: a copy whose every clock this device covers is replaced by its own; one with an uncovered clock merges
    const mine = { tasks: { x: Object.assign({}, rec, { steps: [] }) } };
    const known = GM.filterKnown({ tasks: { x: rec } }, mine, { na: T0 + 10 * GM.SKEW_MS, nz: T0 }, SM.clkOf);
    assert.strictEqual(known.tasks.x, mine.tasks.x, "every clock covered: this device's copy stands");
    assert.strictEqual(GM.filterKnown({ tasks: { x: rec } }, mine, { na: T0 + 10 * GM.SKEW_MS }, SM.clkOf).tasks.x, rec, "a node not covered: merged as before");
    assert.strictEqual(GM.filterKnown({ tasks: { x: Object.assign({}, rec, { tsdAt: 5 }) } }, mine, { na: T0 + 10 * GM.SKEW_MS, nz: T0 }, SM.clkOf).tasks.x.tsdAt, 5, "newer tracked time: merged");
    assert.ok("steps.a" in SM.mergeSnapshots({ tasks: { x: rec } }, { tasks: { x: rec } }, { now: T0 }).snapshot.tasks.x._clk, "without gc nothing changes");
  });

  await okA("GC-09 red team PEER-01: a group member forging its watermark (`gc`) in a signed HAVE, then answering with a snapshot that omits records, deletes nothing on the honest device: past a Date's range the HAVE is malformed; within it, a claim on the victim's own node is void and a self-vouched one only reaches the stale path, whose snapshot replaces nothing it cannot vouch for and deletes nothing it merely lacks", async () => {
    const wc = require("node:crypto").webcrypto;
    for (const v of ["huge", "own", "self"]) {
      const W = World(9001, ["new", "new"]);
      const [Hd, Md] = await PW.setup(W, W.devices, {}); // Hd: the honest victim (real peer-sync); Md: the attacker, by hand on lib/peer-proto.js
      let seq = 0; const live = D => Object.keys(D.Store.all("tasks")).filter(id => !D.Store.get("tasks", id).deletedAt).sort();
      const mk = (D, k) => D.run(() => { for (let i = 0; i < k; i++) { W.T += 500; D.Store.put("tasks", { id: "task" + (++seq) + D.name, createdAt: D.now(), title: "secret-" + seq }); } });
      mk(Hd, 3); mk(Md, 5);
      await at(W, async () => { W.T += 1000; await PW.session(W, Hd, Md, {}); });
      const before = live(Hd); assert.strictEqual(before.length, 8, v + ": both hold every record");
      W.T += 3600000; // an hour on: Hd's coverage of Md's node is an hour old
      const r = await at(W, async () => {
        const L = P.loopback({ rng: () => 0.5 }); const fails = [];
        const hconn = Hd.ps.connect(L.a, { role: "I", hooks: { onFail: e => fails.push(e && e.code) } });
        const Hn = Hd.crdt.node, Mn = Md.crdt.node, t = Hd.now();
        const pruned = PW.build(Hd); ["tasks", "projects", "pages"].forEach(c => { if (pruned[c]) Object.keys(pruned[c]).forEach(id => { if (id !== before[0]) delete pruned[c][id]; }); });
        const mSess = P.session({ role: "R", mode: "known", me: Md.id, gid: PW.GID, crypto: wc, trust: async p => p.kid === Hd.id.kid });
        const claim = v === "huge" ? { gc: { [Hn]: 9007199254740000 }, low: {}, vector: { [Mn]: 1 } }
          : v === "own" ? { gc: { [Hn]: t }, low: {}, vector: { [Mn]: 1 } }
            : { gc: { [Hn]: t, [Mn]: t }, low: { [Mn]: t }, vector: { [Mn]: 50 } }; // self: Md vouches for its own node (batches it never sends)
        let hello = false, hVec = {}; const out = { helloOk: true, snapw: 0 };
        L.b.onmessage = async bytes => {
          let rr; try { rr = await mSess.receive(bytes); } catch (e) { return; }
          for (const f of rr.send) L.b.send(f);
          for (const m of rr.msgs) {
            if ((m.t === "HELLO" || m.t === "HAVE") && m.have) { hVec = m.have.vector; if (!hello) { hello = true;
              const have = await P.signHave(Object.assign({ devId: Md.id.kid, node: Mn, at: t, ctr: 9e15, ch: PW.CH, cnt: 1e6 }, claim), { sign: b => Md.id.sign(b) });
              try { for (const f of await mSess.send({ t: "HELLO", gid: PW.GID, devId: Md.id.kid, node: Mn, rosterHead: m.rosterHead || "", caps: ["batch4", "snap4"], have })) L.b.send(f); } catch (e) { out.helloOk = false; out.helloErr = e && e.code; } } }
            else if (m.t === "SNAPW") {
              out.snapw++;
              const env = await P.sealSnap({ ch: PW.CH, epoch: 1, key: PW.groupKey(), node: Mn, signer: Md.id, meta: { vector: Object.assign({}, hVec), ivs: {}, at: t }, text: JSON.stringify(pruned) }, wc);
              for (const f of await mSess.send({ t: "SNAP", env })) L.b.send(f);
            }
          }
        };
        await hconn.started; await L.drain(null, 100000); try { await hconn.close("done"); } catch (e) { /* closed */ }
        return Object.assign(out, { fails });
      });
      const after = live(Hd); const tb = Hd.m.tombstones || {};
      assert.deepStrictEqual(after, before, v + ": no honest record deleted: " + JSON.stringify(before.filter(id => !after.includes(id))));
      assert.ok(before.every(id => !tb[id]), v + ": no tombstone minted for them (it would go out to the group)");
      if (v === "huge") assert.strictEqual(r.helloErr, "bad_message", "a watermark past a Date's range is a malformed HAVE");
      if (v === "own") assert.strictEqual(r.snapw, 0, "a claim on the victim's own node past its own low is void: no stale state, no snapshot");
      if (v === "self") {
        assert.strictEqual(r.snapw, 1, "a claim the attacker vouches for itself (its own node) still reaches the stale path: " + JSON.stringify(r));
        assert.strictEqual(Hd.ps.status().stale, false, "the snapshot was taken (the stale state ended)");
      }
      // the honest device keeps syncing: the records are still everyone's
      await at(W, async () => { W.T += 1000; await PW.session(W, Hd, Md, {}); });
      assert.deepStrictEqual(live(Hd), before, v + ": still there after the next honest session");
    }
  });

  await okA("GC-10 red team PEER-01 units: watermark values bounded (peer-proto refuses one past a Date's range, gc-mark bound() clamps to now + SKEW_MS), vouched() clamps a claim to its owners' statements, filterKnown upTo counts a clock at the coverage", async () => {
    const h = { devId: "a".repeat(26), node: "na", vector: { na: 1 }, low: { na: 5 }, at: 1, ctr: 1, sig: "A".repeat(86) };
    const okHave = x => { try { P.validate({ t: "HAVE", have: x }); return true; } catch (e) { return false; } };
    assert.ok(okHave(h) && okHave(Object.assign({}, h, { gc: { na: 864e13 } })), "a well-formed HAVE; the latest Date is a valid time");
    assert.ok(!okHave(Object.assign({}, h, { gc: { na: 864e13 + 1 } })), "a watermark past a Date's range: malformed");
    assert.ok(!okHave(Object.assign({}, h, { low: { na: 9007199254740000 } })), "a low past it too");
    const now = 1700000000000;
    assert.deepStrictEqual(GM.bound({ a: now + GM.SKEW_MS + 1, b: now, c: -1, "x y": 3 }, now), { a: now + GM.SKEW_MS, b: now }, "clamped to now + SKEW_MS; malformed entries dropped");
    assert.deepStrictEqual(GM.bound({ a: 5 }, NaN), { a: 5 });
    assert.deepStrictEqual(GM.vouched({ a: 100, b: 100, c: 100 }, { a: 50, b: 200 }), { a: 50, b: 100 }, "clamped to the owner's statement; a node with none is left out");
    assert.ok(!GM.stale(GM.vouched({ na: 9e15 }, { na: 10 }), { na: 10 }), "a claim on a node past its owner's own coverage no longer makes a device stale");
    const t = ms => H.encode(ms, 0, "na"); const rec = { id: "x", updatedAt: 1, _clk: { "@": 1, title: t(now) } }; const theirs = { tasks: { x: Object.assign({}, rec, { title: "theirs" }) } };
    assert.strictEqual(GM.filterKnown({ tasks: { x: rec } }, theirs, { na: now }, SM.clkOf).tasks.x, rec, "collection's margin: a clock at the watermark is not known");
    assert.strictEqual(GM.filterKnown({ tasks: { x: rec } }, theirs, { na: now }, SM.clkOf, true).tasks.x, theirs.tasks.x, "upTo: a clock at the coverage counts");
    assert.strictEqual(GM.filterKnown({ tasks: { x: rec } }, theirs, { na: now - 1 }, SM.clkOf, true).tasks.x, rec, "upTo: one past it does not");
  });

  await okA("GC-06 encrypted relay (E2E space): signed HAVEs through the server, every member collects under the watermark, a forged or another member's statement is refused, a member joining later gets nothing back", async () => {
    const W0 = require("./fixtures/e2e-world.js");
    const srv = await W0.server(); let off = 0; Date.now = () => realNow() + off;
    const sweep = D => { const g = D.e2e.gcOpts(); if (!g || !g.gc) return 0; const ops = []; W0.COLLS.forEach(c => Object.values(D.Store.all(c)).forEach(r => { const r2 = SM.gcRecord(r, g.gc); if (r2 !== r) ops.push({ coll: c, rec: r2 }); })); if (ops.length) D.Store.applyRemote(ops); return ops.length; };
    const round = async devs => { for (let i = 0; i < 3; i++) for (const D of devs) { await D.sync(); sweep(D); } };
    const t1 = D => D.Store.get("tasks", "r1");
    try {
      const O = await W0.makeSpace(srv); const A = await W0.join(O, "Ann", "editor"); const B = await W0.join(O, "Bo", "editor");
      O.put("tasks", { id: "r1", title: "plan", steps: [{ id: "s1", text: "one", done: false }, { id: "s2", text: "two", done: false }] });
      await round([O, A, B]);
      assert.deepStrictEqual(t1(B).steps.map(s => s.id), ["s1", "s2"]);
      off += 60000; O.edit("tasks", "r1", r => { r.steps = r.steps.filter(s => s.id !== "s1"); });
      await round([O, A, B]);
      [O, A, B].forEach(D => assert.strictEqual(tombs(t1(D)).length, 1, D.name + " holds the removal's tombstone (too recent to collect)"));
      off += 15 * 60000; await round([O, A, B]); off += 60000; await round([O, A, B]);
      [O, A, B].forEach(D => {
        const g = D.e2e.gcOpts(); assert.ok(g && g.gc && g.gc.below.has(O.crdt.node), D.name + " has a watermark for the owner's node");
        assert.strictEqual(tombs(t1(D)).length, 0, D.name + " collected the tombstone");
        assert.deepStrictEqual(t1(D).steps.map(s => s.id), ["s2"], D.name + ": the removal stays");
      });
      // (red team R16-04: the statements live in haves.json next to the relay log, not in delta.json)
      const log = JSON.parse(require("node:fs").readFileSync(require("node:path").join(W0.nsDir(srv, O.spaceId), "haves.json"), "utf8"));
      assert.strictEqual(Object.keys(log.haves || {}).length, 3, "the relay keeps one statement per member device");
      Object.values(log.haves).forEach(x => assert.strictEqual(x.h.ch, "space:" + O.spaceId));
      // a forged statement in the relay's answer (B's, low inflated): refused by the device, W not raised
      const bh = log.haves[(await B.ident.get()).kid].h; const before = GM.toObj(A.e2e.gcOpts().gc.below);
      const forged = Object.assign({}, bh, { ctr: bh.ctr + 1e6, low: Object.fromEntries(Object.keys(bh.low).map(k => [k, bh.low[k] + 1e10])) });
      A.hook = json => (Array.isArray(json.haves) ? Object.assign({}, json, { haves: json.haves.concat([forged]) }) : json);
      await A.sync(); A.hook = null;
      assert.ok(A.codec.skipped.some(x => x.code === "bad_have"), "the forged statement was refused: " + JSON.stringify(A.codec.skipped));
      const after = GM.toObj(A.e2e.gcOpts().gc.below); assert.ok(Object.keys(after).every(k => after[k] < (before[k] || 0) + 1e9), "W did not take the forged low");
      // the server takes only a member's own statement, for this space
      const ah = log.haves[(await A.ident.get()).kid].h;
      const r1 = await srv.call("POST", "/v1/delta", { v: 1, enc: true, node: A.crdt.node, have: Object.assign({}, ah, { devId: (await B.ident.get()).kid }) }, A.token);
      assert.strictEqual(r1.status, 403, "another member's statement refused: " + r1.text);
      const r2 = await srv.call("POST", "/v1/delta", { v: 1, enc: true, node: A.crdt.node, have: Object.assign({}, ah, { ch: "space:AAAAAAAAAAAAAAAAAAAAAA" }) }, A.token);
      assert.strictEqual(r2.status, 400, "a statement for another space refused: " + r2.text);
      // a member joining now catches up from the sealed snapshot and the relay: the removed step does not come back
      const C = await W0.join(O, "Cy", "editor");
      await round([O, A, B, C]);
      [O, A, B, C].forEach(D => assert.deepStrictEqual(t1(D).steps.map(s => s.id), ["s2"], D.name + ": no resurrection after a late join"));
      W0.same([O, A, B, C], "converged");
    } finally { Date.now = realNow; await srv.close(); }
  });

  console.log(`p2p-gc.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
