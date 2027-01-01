"use strict";
/* node app/test/p2p-converge.test.js [seeds=6] [steps=160] — convergence of direct sync between devices (js/spaces/peer-sync.js
   over lib/peer-proto.js; docs/P2P-MULTIUSER-PLAN.md 1.4, step P2; CONTRACT.md "Peer sync"), on the crdt-converge harness
   (app/test/fixtures/crdt-world.js World: real js/core/store.js, js/sync/crdt.js stamper and op log, lib/sync-merge.js per device,
   wall clocks skewed by up to ±2 minutes, the no-lost-edit oracle) with app/test/fixtures/p2p-world.js.
   Each seed: 3–6 devices in one direct-sync group (one of them learns the roster from its peers), plus a server-only
   device and a file-only device; group device 0 also syncs with the server (snapshot merge) and group device 1 with the
   sync folder, so records cross channels both ways (bridging). Random topologies change over time (partitions), sessions
   lose their link mid-way, batches arrive shuffled across nodes and duplicated, edits land while frames are in flight.
   After the random phase every link runs until nothing changes; then:
     - every device holds identical records, and the same digest (lib/sync-delta.js digest);
     - that state equals the snapshot merge of every device's final snapshot (a fixpoint);
     - no lost edit, items and blocks kept iff no removal saw their newest version (crdt-converge checkOracle);
     - no device still lacks a batch some sealed vector named (withheld), and no verification failed.
   P2C-02: a store compacted on every peer (tiny batch caps): a late device catches up by SNAP. P2C-03: a forwarder that
   withholds one node's batches is caught (withheld) and the gap closes through another peer. P2C-04: a peer whose batches
   fail verification ends the session and is quarantined after 5 failures. P2C-06: the small messages of an open session (WANT, PING, SIG, BYE). Seeded: a failing seed replays exactly. */
const assert = require("node:assert");
const CC = require("./fixtures/crdt-world.js");
const PW = require("./fixtures/p2p-world.js");
const PS = require("../js/spaces/peer-sync.js");
const P = require("../lib/peer-proto.js");
const { World, checkOracle, stable } = CC;

const SEEDS = +(process.argv[2] || 6), STEPS = +(process.argv[3] || 160);
let n = 0; const total = { edits: 0, sessions: 0, cut: 0, batches: 0, snaps: 0, checked: 0 };
const okA = async (name, fn) => { const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); };
const realNow = Date.now;

/** One seeded world. Returns its stats. */
async function runP2p(seed, o = {}) {
  const R0 = CC.rng(seed * 31 + 7); const g = o.size || 3 + Math.floor(R0() * 4); // 3..6 group devices
  const kinds = Array(g + 2).fill("new");
  const W = World(seed, kinds, { maxEntries: o.maxEntries });
  const group = W.devices.slice(0, g), srvOnly = W.devices[g], fileOnly = W.devices[g + 1];
  await PW.setup(W, group, { partial: true, storeCap: D => (D === group[2] || D === group[0] ? 3 : 0) }); // small stores: peers catch up by SNAP
  const onServer = D => D === group[0] || D === srvOnly, onFile = D => D === group[1] || D === fileOnly;
  const other = async D => { Date.now = D.now; try { await PW.bridged(D, () => W.sync(D, onServer(D) ? "server" : "file", false)); } finally { Date.now = realNow; } };
  // topology: a random partition of the group, redrawn now and then
  let parts = null; const redraw = () => { parts = new Map(group.map(D => [D, Math.floor(W.R() * 2)])); };
  redraw();
  for (let s = 0; s < STEPS; s++) {
    W.T += W.int(1, 4000);
    if (W.R() < 0.05) redraw();
    const x = W.R();
    if (x < 0.25) {
      const A = W.pick(group); const peers = group.filter(B => B !== A && parts.get(B) === parts.get(A));
      if (peers.length) { Date.now = () => W.T; try { await PW.session(W, A, W.pick(peers), { edits: 0.03, loss: 0.02, chaos: W.R() < 0.4 }); } finally { Date.now = realNow; } }
    } else if (x < 0.32) await W.pick(group).ps.produce();
    else if (x < 0.42) await other(W.pick([group[0], group[1], srvOnly, fileOnly]));
    else W.edit(W.pick(W.devices));
  }
  // quiescence: every pair links, the server and file devices sync, until nothing changes
  let rounds = 0, prev = null;
  for (; rounds < 12; rounds++) {
    for (const D of [srvOnly, group[0], fileOnly, group[1]]) { W.T += 1000; await other(D); }
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) { W.T += 1000; Date.now = () => W.T; try { await PW.session(W, group[i], group[j], {}); } finally { Date.now = realNow; } }
    const sig = stable(W.devices.map(W.records)) + stable(group.map(D => D.ps.status().full)) + stable(W.srvRecords()) + stable(Object.keys(W.files).sort().map(k => [W.files[k].tasks, W.files[k].projects, W.files[k].pages]));
    if (sig === prev) break; prev = sig;
  }
  if (process.env.P2C_DEBUG) { console.log("group", group.map(D => D.name).join(), "srv", srvOnly.name, "file", fileOnly.name); group.forEach(D => console.log(D.name, D.crdt.node, JSON.stringify(D.ps.status()))); if (process.env.P2C_ID) { const id = process.env.P2C_ID; W.devices.forEach(D => console.log("TOMB", D.name, (D.m.tombstones || {})[id], JSON.stringify(D.Store.get("tasks", id) || null).slice(0, 80))); Object.keys(W.files).forEach(k => console.log("FILE", k, (W.files[k].tombstones || {})[id], !!W.files[k].tasks[id])); console.log("SRV", (W.srv.tombstones || {})[id], !!W.srv.tasks[id]); } }
  assert.ok(rounds < 12, `seed ${seed}: settles`);
  const first = stable(W.records(W.devices[0]));
  W.devices.forEach((D, i) => { if (stable(W.records(D)) !== first) { const a = W.records(W.devices[0]), b = W.records(D); for (const c of CC.COLLS) for (const id of new Set([...Object.keys(a[c]), ...Object.keys(b[c])])) if (stable(a[c][id]) !== stable(b[c][id])) console.log("  differs", c, id, "\n   dev0:", stable(a[c][id]), "\n   dev" + i + ":", stable(b[c][id])); }
    assert.strictEqual(stable(W.records(D)), first, `seed ${seed}: ${D.name} converged with dev0`); });
  const d0 = PW.digestOf(W.devices[0]); W.devices.forEach(D => assert.strictEqual(PW.digestOf(D), d0, `seed ${seed}: ${D.name} has the same digest`));
  group.forEach(D => assert.strictEqual(D.ps.digest(), d0, `seed ${seed}: ${D.name}'s channel digest`));
  assert.strictEqual(stable(PW.snapshotMerge(W)), first, `seed ${seed}: the state equals the snapshot merge of every device`);
  group.forEach(D => assert.deepStrictEqual(D.ps.status().withheld, {}, `seed ${seed}: ${D.name} lacks nothing a sealed vector named`));
  const bad = Object.keys(W.p2pStats.failures).filter(k => k !== "fork"); assert.deepStrictEqual(bad, [], `seed ${seed}: no verification failed: ${JSON.stringify(W.p2pStats.failures)}`);
  const checked = checkOracle(W, seed);
  const s = W.p2pStats; total.edits += W.stats.edits; total.sessions += s.sessions; total.cut += s.cut; total.batches += s.batches; total.dup = (total.dup || 0) + s.dup; total.snaps += s.snaps; total.checked += checked;
  return { W, group, rounds };
}

(async () => {
  await okA(`P2C-01 3–6 devices, direct sync (random partitions, cut links, shuffled and duplicated batches, edits in flight, ±2 min skew) + one bridging to the server + one to the file folder: identical state and digests everywhere, equal to the snapshot merge, no lost edit [${SEEDS} seeds × ${STEPS} steps]`, async () => {
    for (let s = +(process.env.P2C_FROM || 0); s < SEEDS; s++) await runP2p(21000 + s);
    console.log(`    ${total.edits} edits, ${total.sessions} sessions (${total.cut} cut mid-way), ${total.batches} batches received (${total.dup} already held), ${total.snaps} snapshots, ${total.checked} values checked`);
  });

  await okA("P2C-02 truncation: batches compacted from every store (and op logs truncated); a device that was away catches up by SNAP, coverage from the sealed vector", async () => {
    const W = World(22000, ["new", "new", "new"], { maxEntries: 12 }); const [A, B, C] = await PW.setup(W, W.devices);
    Date.now = () => W.T;
    try {
      for (let i = 0; i < 40; i++) { W.T += 1500; W.edit(W.pick([A, B])); if (i % 5 === 4) await PW.session(W, A, B, {}); }
      // C was never online: A and B know C's HAVE only once C appears, so they keep everything: drop their stores by hand (a capped store)
      [A, B].forEach(D => D.ps.batches.nodes().forEach(x => D.ps.batches.seqs(x).forEach(s => D.ps.batches.del(x, s))));
      const [rc] = await PW.session(W, C, A, {});
      assert.ok(rc.snap >= 1, "C asked for and took a snapshot: " + JSON.stringify(rc));
      await PW.session(W, C, B, {}); await PW.session(W, A, B, {});
      assert.strictEqual(stable(W.records(C)), stable(W.records(A))); assert.strictEqual(stable(W.records(B)), stable(W.records(A)));
      assert.deepStrictEqual(C.ps.status().withheld, {});
      assert.ok(C.ps.status().vector[A.crdt.node] >= 1, "coverage of A's node taken from the sealed vector");
      checkOracle(W, 22000);
    } finally { Date.now = realNow; }
  });

  await okA("P2C-03 withholding: a forwarder holding back one node's batches is caught (withheld), and another peer closes the gap", async () => {
    const W = World(23000, ["new", "new", "new"]); const [A, B, C] = await PW.setup(W, W.devices);
    Date.now = () => W.T;
    try {
      for (let i = 0; i < 6; i++) { W.T += 1000; W.edit(A); await A.ps.produce(); }
      await PW.session(W, A, B, {}); // B holds A's batches
      W.T += 1000; W.edit(B); await B.ps.produce(); // B's batch names A's last seq in its sealed vector
      B.hooks.withhold = x => x === A.crdt.node; B.hooks.noSnap = true; // B forwards its own batches, not A's, and sends no snapshot
      const [rc] = await PW.session(W, C, B, {});
      assert.ok(C.ps.status().withheld[A.crdt.node] > 0, "C knows it lacks A's batches: " + JSON.stringify(C.ps.status()));
      assert.ok(rc.withheld[A.crdt.node] > 0, "the session ends with A's node withheld (B claimed it, sent neither batches nor a snapshot)");
      await PW.session(W, C, A, {});
      assert.deepStrictEqual(C.ps.status().withheld, {}, "A supplied them");
      assert.strictEqual(stable(W.records(C)), stable(W.records(A)));
    } finally { Date.now = realNow; }
  });

  await okA("P2C-04 a peer whose batches fail verification: each one is refused, the fifth failure ends the session and quarantines its key", async () => {
    const W = World(24000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices);
    Date.now = () => W.T;
    try {
      for (let i = 0; i < 6; i++) { W.T += 1000; W.edit(A); await A.ps.produce(); }
      const forged = list => list.map(b => Object.assign({}, b, { data: b.data.slice(0, -8) + "AAAAAAA=" }));
      A.hooks.order = forged;
      const L = P.loopback({ rng: W.R }); const ca = A.ps.connect(L.a, { role: "I", hooks: A.hooks }), cb = B.ps.connect(L.b, { role: "R", hooks: B.hooks });
      await Promise.all([ca.started, cb.started]); await L.drain(); if (!L.closed) await ca.close("done");
      const rb = await cb.done;
      assert.strictEqual(rb.code, "too_many_failures"); assert.ok(rb.failures.filter(f => f === "bad_signature").length >= 5, JSON.stringify(rb.failures));
      assert.ok(B.ps.quarantined(A.id.kid), "A's key is quarantined on B");
      assert.strictEqual(Object.keys(W.records(B).tasks).length + Object.keys(W.records(B).projects).length + Object.keys(W.records(B).pages).length, 0, "nothing forged was applied");
      delete A.hooks.order; const [ra2, rb2] = await PW.session(W, A, B, {});
      assert.strictEqual(rb2.code === "unknown_peer" || ra2.code === "unknown_peer" || rb2.code === "handshake_failed" || ra2.code === "peer_unknown_peer", true, "a quarantined key cannot start a session for an hour: " + rb2.code + " / " + ra2.code);
    } finally { Date.now = realNow; }
  });

  await okA("P2C-05 step P4: an open session that went quiet carries later edits and roster ops (conn.sync); the batch store reloads from persisted envelopes", async () => {
    const W = World(25000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices);
    Date.now = () => W.T;
    try {
      const L = P.loopback({ rng: W.R }); const ca = A.ps.connect(L.a, { role: "I", hooks: A.hooks }), cb = B.ps.connect(L.b, { role: "R", hooks: B.hooks });
      await Promise.all([ca.started, cb.started]); await L.drain();
      assert.ok(!L.closed && !ca.closed, "the session stays open once quiet");
      const v0 = B.ps.status().vector[A.crdt.node] || 0;
      W.T += 1000; W.edit(A); W.T += 1000; W.edit(A); await ca.sync(); await L.drain();
      assert.ok((B.ps.status().vector[A.crdt.node] || 0) > v0, "B applied a new batch of A's");
      assert.strictEqual(stable(W.records(B)), stable(W.records(A)), "A's later edits reached B over the open session");
      // a roster op made while the session is open (a device claims another node for itself) goes over too
      const parents = A.roster.heads(); const op = await require("../lib/roster.js").signOp({ ch: PW.CH, parents, at: A.roster.atFor(parents, require("../lib/hlc.js").encode(1700000100000, 0, "adm")), op: { type: "nodes", kid: A.id.kid, add: ["zz9"] } }, A.id.signer);
      await A.roster.add([op]); A.ps.rosterChanged(); await ca.sync(); await L.drain();
      assert.ok(B.roster.has(op.id), "B got the new roster op"); assert.strictEqual((await B.ps.rosterState()).nodeOwner("zz9"), A.id.kid);
      await ca.close("done"); await Promise.all([ca.done, cb.done]);
      // persisted batches: onPut / onDel see every change, load() fills a fresh store without calling them
      const log = []; const st = PS.memoryBatches({ perNode: 2, onPut: e => log.push("put " + e.node + ":" + e.seq), onDel: (x, s) => log.push("del " + x + ":" + s) });
      const envs = A.ps.batches.seqs(A.crdt.node).map(s => A.ps.batches.get(A.crdt.node, s)); assert.ok(envs.length >= 1);
      envs.forEach(e => st.put(e)); assert.ok(log.filter(l => l.startsWith("put")).length === envs.length && (envs.length <= 2 || log.some(l => l.startsWith("del"))), log.join());
      const st2 = PS.memoryBatches({ onPut: () => { throw new Error("load must not write"); } }); st2.load(envs); assert.strictEqual(st2.size, envs.length);
    } finally { Date.now = realNow; }
  });

  await okA("P2C-06 an open session answers WANT with the stored batches asked for, PING with PONG, hands SIG to the app with its sender, and ends on BYE with the peer's reason", async () => {
    const W = World(26000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices);
    Date.now = () => W.T;
    try {
      for (let i = 0; i < 3; i++) { W.T += 1000; W.edit(A); await A.ps.produce(); }
      const L = P.loopback({ rng: W.R }); const ca = A.ps.connect(L.a, { role: "I", hooks: A.hooks }), cb = B.ps.connect(L.b, { role: "R", hooks: B.hooks });
      await Promise.all([ca.started, cb.started]); await L.drain();
      const got = [], receive = cb.session.receive; cb.session.receive = async bytes => { const r = await receive(bytes); got.push(...r.msgs); return r; };
      const ask = async m => { got.length = 0; for (const f of await cb.session.send(m)) L.b.send(f); await L.drain(); return got.slice(); };
      const node = A.crdt.node, held = A.ps.batches.seqs(node), last = Math.max(...held); assert.ok(held.length >= 2, "A holds its batches: " + held);
      const sent = await ask({ t: "WANT", node, from: last - 1, to: last + 5 });
      assert.deepStrictEqual(sent.map(m => [m.t, m.env.node, m.env.seq]), held.filter(x => x >= last - 1).map(x => ["BATCH", node, x]), "only what A holds of the range");
      assert.deepStrictEqual(await ask({ t: "WANT", node: "zz9", from: 1, to: 3 }), [], "nothing for a node A does not know");
      assert.deepStrictEqual(await ask({ t: "PING", n: 7 }), [{ t: "PONG", n: 7 }]);
      await cb.sig(A.id.kid, "c2VhbGVk"); await L.drain();
      assert.deepStrictEqual(A.sigs, [[A.id.kid, "c2VhbGVk", B.id.kid]], "the sender is the session's peer, not a field of the message");
      await ask({ t: "BYE", code: "busy" });
      const ra = await ca.done; assert.strictEqual(ra.code, "peer_busy"); assert.strictEqual(ra.ok, false); assert.ok(ca.closed);
    } finally { Date.now = realNow; }
  });

  console.log(`p2p-converge.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
