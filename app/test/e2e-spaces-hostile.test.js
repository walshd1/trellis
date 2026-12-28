/* Red team R13 (end-to-end encrypted spaces and the P2P protocol): hostile-server and hostile-member cases against the real
   sync server (app/test/fixtures/e2e-world.js). Each case is the red team's attack, which must fail.
     R13-01 a removed admin's back-dated (or old-parent) roster op never lets a new key in; the next rotation wraps to nobody
            added concurrently; a P2P device the same (roster property cases: app/test/roster.test.js RO-16/17)
     R13-02 a join proof made with an old epoch's key (or for an invite this device has no record of) is refused
     R13-03 a link member's role comes from the admin's own invite record, never the server's list
     R13-04 a comment forged inside an editor's batch is dropped; signed comment items survive batches
     R13-05 a sealed snapshot vector naming another member's node far ahead is a claim, never a skip; P2P the same, and an
            unsolicited SNAP is refused
     R13-06 a removed member's rewritten batch up to the cutoff is refused (the cutoff is a chain point)
     R13-09 member management acts on the verified roster, not the server's member list
     R13-05c compaction with chain points keeps a later joiner on batches
     R13-10 a batch sealed under an epoch its writer knew was replaced is refused; one sealed on a stale roster is flagged,
            and refused once the grace period is over; a writer that sees a newer epoch it cannot open stops sealing
     R13-info live replay counters per key across reloads; P2P needs_key on a forwarded batch not counted against the forwarder
   Run: node app/test/e2e-spaces-hostile.test.js [prefix] */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const W0 = require("./fixtures/e2e-world.js");
const { assert, TS, ID, R, E2E, has, server, device, settle, makeSpace, invite, join, attacker, clone } = W0;

const tests = []; let n = 0;
const T = (name, fn) => tests.push([name, fn]);
const rosterOps = async D => (await D.api("GET", `/v1/spaces/${D.spaceId}/roster`)).ops;
/** a member whose pending join is let in by `adder` (any admin), not the owner */
async function joinBy(O, adder, name, role) {
  const D = device(O.srv, name, { role });
  const inv = await invite(O, role); const me = await D.ident.get();
  const j = await O.srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, name, node: D.crdt.node, signPub: me.signPub, dhPub: me.dhPub });
  D.attach(O.spaceId, j.json.memberId, j.json.token, O.em.genesis);
  const v = await adder.api("GET", `/v1/spaces/${O.spaceId}`);
  await adder.e2e.add(v.pending.find(x => x.id === j.json.memberId), role);
  return D;
}
/** the raw space key of an epoch, recovered by a (former) member from the signed wrap the roster holds for it */
async function rawKey(D, ops, epoch) {
  const me = await D.ident.get(); const st = await R.build("space:" + D.spaceId, ops, { genesis: D.em.genesis });
  return D.ident.unwrap(st.wrapFor(me.kid, epoch), E2E.keyAad(D.spaceId, epoch, me.kid));
}
/** record what a device POSTs to …/roster (a hostile server keeps every signed op it is sent, whatever it answers) */
function spyRoster(srv) { const seen = []; const call0 = srv.call; srv.call = async (m, p, body, tok, h) => { if (m === "POST" && /\/roster$/.test(p)) seen.push(clone(body)); return call0(m, p, body, tok, h); }; seen.stop = () => { srv.call = call0; }; return seen; }

T("R13-01 a removed admin's roster op on old parents (back-dated or not) never lets a key in; the next rotation does not wrap to it", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const Ad = await join(O, "Adam", "admin");
    const E = await joinBy(O, Ad, "Eve", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, Ad, E]);
    const adKid = (await Ad.ident.get()).kid;
    const ops0 = await rosterOps(O); const addAd = ops0.find(o => o.op.type === "add" && o.op.kid === adKid);
    const raw1 = await rawKey(Ad, ops0, 1);
    await O.e2e.remove(adKid); await E.e2e.refresh(true);
    assert.strictEqual(O.e2e.roster().role(adKid), null); assert.strictEqual(O.e2e.epoch(), 2);
    for (const at of ["0000000000000zz", R.atAfter("0000000000000zz", [addAd.at])]) {
      const Z = await attacker(); const zNode = "zz9" + at.slice(-1);
      const back = await R.signOp({ ch: "space:" + O.spaceId, parents: [addAd.id], at, op: { type: "add", kid: Z.me.kid, signPub: Z.me.signPub, dhPub: Z.me.dhPub, role: "editor", nodes: [zNode], name: "Eve" } }, await Ad.ident.signer());
      const inject = (m, p, json) => { if (/\/roster$/.test(p) && m === "GET") json.ops = json.ops.concat([back]); return json; };
      O.apiHook = inject; E.apiHook = inject;
      const so = await O.e2e.refresh(true), se = await E.e2e.refresh(true);
      assert.strictEqual(so.member(Z.me.kid), null, "the owner's roster does not hold the removed admin's add"); assert.strictEqual(se.member(Z.me.kid), null);
      assert.ok(["at", "revoked"].includes(so.ignored.get(back.id)), so.ignored.get(back.id));
      // Z's batch under epoch 1 (the removed admin's old key): Z's add was ignored, so Z is in no roster position; its
      // batch is dropped (unknown signer), its content never applied, and the sync is not stopped by it
      const ring = TS.Keyring({}); const zc = ring.channel("space:" + O.spaceId); await zc.setKey(1, raw1);
      const evil = await zc.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "base", rec: Object.assign(clone(O.Store.get("tasks", "base")), { title: "written by the removed admin", updatedAt: Date.now() + 60000 }) }] }), { node: zNode, vector: {}, epoch: 1 }, Z.signer);
      O.hook = json => { json.batches = [evil].concat(json.batches || []); return json; };
      await O.engine().sync(); O.hook = null;
      assert.strictEqual(O.Store.get("tasks", "base").title, "base", "the injected batch is not applied");
      // a rotation now (its parents include the injected op) wraps to nobody added concurrently
      const seen = spyRoster(srv);
      try { await O.e2e.rotate(); } catch (e) { /* the honest server refuses an op naming parents it does not hold */ }
      const rot = seen.flatMap(b => b.ops).find(o => o.op.type === "rotate");
      assert.ok(rot && !rot.op.wraps[Z.me.kid], "no wrap for the removed admin's key");
      const st3 = await R.build("space:" + O.spaceId, (await rosterOps(O)).concat([back, rot]), { genesis: O.em.genesis });
      assert.strictEqual(st3.wrapFor(Z.me.kid, st3.epoch), null);
      seen.stop(); O.apiHook = null; E.apiHook = null;
    }
  } finally { await srv.close(); }
});

T("R13-02 join proofs: one made with an old epoch's key, for an invite this device has no record of, or after a rotation dropped the invite, lets nobody in", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, B]);
    // the owner made a link invite under epoch 1 (B saw its link: B holds the epoch-1 key either way)
    const w = await O.e2e.linkWrap({ role: "editor" }); const inv = await invite(O, "editor", "link", { keyWrap: w.keyWrap }); O.e2e.linkMade(w.tag, inv.inviteId);
    const raw1 = await rawKey(B, await rosterOps(B), 1);
    await O.e2e.remove((await B.ident.get()).kid); assert.strictEqual(O.e2e.epoch(), 2);
    assert.deepStrictEqual(O.e2e.invites(), {}, "the rotation dropped the invite records");
    const gone = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, preview: true });
    assert.notStrictEqual(gone.status, 200, "and revoked the invite on the server");
    O.put("tasks", { id: "secret", title: "written after Bo was removed" }); await O.sync();
    const seen = spyRoster(srv);
    const Z = await attacker();
    const proofs = [
      await E2E.joinProof(O.spaceId, 1, await E2E.proofKey(raw1), Z.me.kid, w.tag, "editor"), // the dropped invite, epoch 1
      await E2E.joinProof(O.spaceId, 1, await E2E.proofKey(raw1), Z.me.kid, "AAAAAAAAAAAAAAAAAAAAAA", "editor"), // no record
      "p1.1." + "A".repeat(43), // the first format
    ];
    // a fresh invite of epoch 2 this device made: a proof with the epoch-1 key for it fails too
    const w2 = await O.e2e.linkWrap({ role: "viewer" });
    proofs.push(await E2E.joinProof(O.spaceId, 1, await E2E.proofKey(raw1), Z.me.kid, w2.tag, "viewer"));
    proofs.push(await E2E.joinProof(O.spaceId, 2, await E2E.proofKey(raw1), Z.me.kid, w2.tag, "viewer")); // epoch 2 named, made with the epoch-1 key
    for (const proof of proofs) {
      O.apiHook = (m, p, json) => { if (/\/spaces\/[^/]+$/.test(p) && json && Array.isArray(json.members)) json.members.push({ id: "m0123456789abcdef", name: "New hire", role: "editor", kid: Z.me.kid, signPub: Z.me.signPub, dhPub: Z.me.dhPub, proof }); return json; };
      const done = await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`));
      assert.deepStrictEqual(done.filter(d => d.add), [], "nobody let in for proof " + proof.slice(0, 12));
    }
    assert.strictEqual(seen.flatMap(b => b.ops).filter(o => o.op.type === "add").length, 0, "no signed add left the owner's device");
    seen.stop();
  } finally { await srv.close(); }
});

T("R13-03 a link member is let in with the role of the admin's own invite record (and sealed in its wrap), whatever the server lists", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); O.put("tasks", { id: "base", title: "base" }); await O.sync();
    const w = await O.e2e.linkWrap({ role: "viewer" }); const inv = await invite(O, "viewer", "link", { keyWrap: w.keyWrap }); O.e2e.linkMade(w.tag, inv.inviteId);
    const L = device(srv, "Lee", { role: "viewer" }); const me = await L.ident.get();
    const pv = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, preview: true });
    L.attach(O.spaceId, null, null, O.em.genesis);
    // a server stating another role to the joiner is caught: the role is sealed in the wrap
    await W0.rejects(L.e2e.takeInvite(w.keyWrap, w.kinv, "admin"), "bad_wrap", "the server's role differs from the invite's");
    const t = await L.e2e.takeInvite(w.keyWrap, w.kinv, pv.json.role); assert.strictEqual(t.role, "viewer");
    const j = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, name: "Lee", node: L.crdt.node, signPub: me.signPub, dhPub: me.dhPub, proof: t.proof });
    assert.strictEqual(j.status, 201, j.text);
    O.apiHook = (m, p, json) => { if (/\/spaces\/[^/]+$/.test(p) && json && Array.isArray(json.members)) json.members.forEach(x => { if (x.kid === me.kid) x.role = "admin"; }); return json; };
    const done = await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`)); O.apiHook = null;
    assert.deepStrictEqual(done, [{ add: me.kid, role: "viewer" }]);
    const st = await O.e2e.refresh(true); assert.strictEqual(st.role(me.kid), "viewer", "the signed roster holds the invite's role");
    assert.strictEqual(O.e2e.autoAdded().length, 1, "the members screen lists who this device let in by link");
    // the invite was for one use: a second joiner with a valid proof is not let in by this device
    const L2 = device(srv, "Lu", { role: "viewer" }); const me2 = await L2.ident.get(); L2.attach(O.spaceId, null, null, O.em.genesis);
    const t2 = await L2.e2e.takeInvite(w.keyWrap, w.kinv, "viewer");
    O.apiHook = (m, p, json) => { if (/\/spaces\/[^/]+$/.test(p) && json && Array.isArray(json.members)) json.members.push({ id: "m0123456789abcdee", name: "Lu", role: "viewer", kid: me2.kid, signPub: me2.signPub, dhPub: me2.dhPub, proof: t2.proof }); return json; };
    assert.deepStrictEqual((await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`))).filter(d => d.add), []);
  } finally { await srv.close(); }
});

T("R13-05 an editor's sealed snapshot naming another member's node far ahead (or at a false chain point) never makes a device skip that node's batches", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); B.put("tasks", { id: "b0", title: "b0" }); await settle([O, A, B]);
    let k = 0;
    for (const claim of [{ seq: 1e12, iv: "AAAAAAAAAAAAAAAA" }, null]) {
      // A seals a snapshot of the space claiming B's node: 10^12, or B's current position with a made-up IV
      const g = await A.client().pull(); const codec = A.e2e.codec(); const cur = await codec.decode(g.snapshot);
      const bseq = Number((A.e2e.channel.state().bseen || {})[B.crdt.node]) || 1;
      const c = claim || { seq: bseq, iv: "BBBBBBBBBBBBBBBB" };
      const raw = await rawKey(A, await rosterOps(A), A.e2e.epoch());
      const k4 = await globalThis.crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt"]);
      const env = await E2E.encryptSnap4(cur, k4, { ch: "space:" + O.spaceId, epoch: A.e2e.epoch() }, { ctr: Date.now() + 1e6 + k, vector: { [B.crdt.node]: c.seq, [A.crdt.node]: 1 }, ivs: { [B.crdt.node]: c.iv } }, await A.ident.signer());
      await A.client().push(env, { ifMatch: g.etag });
      O.m.deltaSnap = true; await O.sync(); await B.sync(); await O.sync(); await A.sync();
      B.put("tasks", { id: "b" + (++k), title: "B's later edit " + k }); await B.sync();
      await O.sync(); await O.sync(); await A.sync(); await A.sync();
      assert.ok(O.Store.get("tasks", "b" + k), `O holds B's later edit (claim ${claim ? "far ahead" : "false IV"})`);
      assert.ok(A.Store.get("tasks", "b" + k), "A too");
      const ost = O.m.deltaSync["space|" + O.spaceId + "|enc"];
      assert.ok(!(ost.vector[B.crdt.node] > 1e9) && !((ost.claim || {})[B.crdt.node] > 1e9), "no position far past what B wrote");
    }
  } finally { await srv.close(); }
});

T("R13-05c compaction with chain points: after the relay is compacted, a member that joins later (and one that read only a snapshot) stays on batches", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B]);
    for (let i = 0; i < 3; i++) { B.put("tasks", { id: "b" + i, title: "B " + i }); await B.sync(); }
    await A.sync(); A.m.deltaSnap = true; await A.sync(); // A compacts: the relay drops what A's snapshot covers
    O.m.deltaSnap = true; await O.sync(); // O reads A's snapshot (and seals its own: B's node goes on with its chain point)
    const C = await join(O, "Cy", "editor"); await C.sync();
    assert.ok(C.Store.get("tasks", "b2"), "C has B's work from the snapshot");
    B.put("tasks", { id: "b9", title: "B later" }); await B.sync();
    const r1 = await C.sync(); const r2 = await C.sync();
    assert.ok(C.Store.get("tasks", "b9"), "C takes B's next batch");
    assert.ok(r2.fallback !== "truncated" && r1.fallback !== "truncated", "no snapshot fallback at every sync: " + JSON.stringify([r1.fallback, r2.fallback]));
    O.put("tasks", { id: "o9", title: "O later" }); await O.sync(); const r3 = await C.sync();
    assert.ok(C.Store.get("tasks", "o9") && r3.mode === "delta", "and O's: " + JSON.stringify(r3));
  } finally { await srv.close(); }
});

T("R13-05b P2P: a device's SNAP claiming another device's node far ahead never makes a peer skip its later batches; an unsolicited SNAP is refused", async () => {
  const CC = require("./fixtures/crdt-world.js"); const PW = require("./fixtures/p2p-world.js"); const P = require("../lib/peer-proto.js");
  const realNow = Date.now;
  const W = CC.World(31000, ["new", "new", "new"]); const [A, B, C] = await PW.setup(W, W.devices);
  Date.now = () => W.T;
  try {
    for (let i = 0; i < 4; i++) { W.T += 1000; W.edit(W.pick([A, B, C])); }
    await PW.session(W, A, B, {}); await PW.session(W, B, C, {}); await PW.session(W, A, C, {});
    // A (compromised) edits its own channel state: its HAVE and its SNAP's sealed vector both claim B's node at 10^12
    const all = A.m.p2pSync; all[PW.CH].vector[B.crdt.node] = 1e12; A.m.p2pSync = JSON.parse(JSON.stringify(all));
    C.hooks.onSnapAsk = () => {}; // (C asks once it sees A's HAVE ahead)
    await PW.session(W, C, A, {});
    assert.ok(!(C.ps.status().vector[B.crdt.node] > 1e9), "C's position for B's node stays what it authenticated");
    W.T += 1000; W.edit(B); await B.ps.produce();
    await PW.session(W, C, B, {});
    assert.strictEqual(CC.stable(W.records(C)), CC.stable(W.records(B)), "C holds B's later edit");
    // an unsolicited SNAP (no SNAPW in that session) is refused and counted as a failure
    const L = P.loopback({ rng: W.R });
    const ca = A.ps.connect(L.a, { role: "I", hooks: {} }), cc = B.ps.connect(L.b, { role: "R", hooks: {} }); // (B asks A for no snapshot: A claims only B's own node ahead)
    await Promise.all([ca.started, cc.started]); await L.drain(null, 200000);
    const snapEnv = await A.ps.snapshot();
    for (const f of await ca.session.send({ t: "SNAP", env: snapEnv })) L.a.send(f);
    await L.drain(null, 200000); if (!L.closed) await ca.close("done");
    const [, rc] = await Promise.all([ca.done, cc.done]);
    assert.strictEqual(rc.snap, 0, "B did not take it"); assert.ok(rc.failures.includes("unsolicited_snap"), JSON.stringify(rc.failures));
  } finally { Date.now = realNow; }
});

T("R13-10 stale epochs: a batch sealed under an epoch its writer knew was replaced is refused; one sealed on a stale roster is flagged, and refused past the grace period; a writer that sees a newer epoch stops sealing", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B]);
    const n0 = (await rosterOps(O)).length;
    await O.e2e.remove((await B.ident.get()).kid);
    // the hostile server shows A the roster as it was (no remove, no rotate) and none of O's epoch-2 batches
    A.apiHook = (m, p, json) => { if (/\/roster$/.test(p) && m === "GET") json.ops = json.ops.slice(0, n0); if (/keys\/mine$/.test(p)) json.wraps = { 1: json.wraps[1] }; return json; };
    A.hook = json => { json.batches = (json.batches || []).filter(b => b.epoch === 1); return json; };
    A.put("tasks", { id: "a-new", title: "A's plan written after Bo left" }); await A.sync();
    // the owner takes it (within the grace period: A's roster was stale, not lying), with a warning
    await O.sync();
    assert.ok(O.Store.get("tasks", "a-new"), "taken within the grace period");
    assert.strictEqual(O.e2e.flags().stale.length, 1, "flagged: " + JSON.stringify(O.e2e.flags()));
    assert.strictEqual(O.e2e.flags().stale[0].epoch, 1);
    // past the grace period (the rotation is 49 h old here), the same is refused
    O.em.epochSeen = { 2: Date.now() - 49 * 3600000 };
    A.put("tasks", { id: "a-late", title: "A writes on" }); await A.sync();
    await O.sync();
    assert.strictEqual(O.Store.get("tasks", "a-late"), undefined, "refused past the grace period");
    assert.ok(O.codec.skipped.some(x => x.code === "old_epoch"), JSON.stringify(O.codec.skipped));
    O.em.epochSeen = { 2: Date.now() };
    // a writer whose sealed roster heads include the rotation, sealing under epoch 1 anyway: refused at once
    A.apiHook = null; A.hook = null; await A.e2e.refresh(true);
    const raw1 = await rawKey(A, await rosterOps(A), 1);
    const ring = TS.Keyring({ ch: { ["space:" + O.spaceId]: A.e2e.channel.state() } }); const ac = ring.channel("space:" + O.spaceId); await ac.setKey(1, raw1); // A's own chain, the old key
    const knew = await ac.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "base", rec: Object.assign(clone(O.Store.get("tasks", "base")), { title: "sealed under the old key on purpose", updatedAt: Date.now() + 60000 }) }] }), { node: A.crdt.node, vector: {}, epoch: 1, rh: A.e2e.roster().order.slice(-1), re: 2 }, await A.ident.signer());
    O.hook = json => { json.batches = [knew].concat(json.batches || []); return json; };
    await O.engine().sync(); O.hook = null;
    assert.strictEqual(O.Store.get("tasks", "base").title, "base", "refused");
    assert.ok(O.codec.skipped.some(x => x.code === "old_epoch" && x.seq === knew.seq));
    // a forked writer that sees a signed batch under an epoch it lacks stops sealing
    O.m.deltaSnap = true; await O.sync(); // the owner seals the space's copy again (Bo wrote the last one)
    const C = await join(O, "Cy", "editor"); await settle([O, C]);
    const nc = (await rosterOps(O)).length; await O.e2e.rotate(); O.put("tasks", { id: "o3", title: "under epoch 3" }); await O.sync();
    C.apiHook = (m, p, json) => { if (/\/roster$/.test(p) && m === "GET") json.ops = json.ops.slice(0, nc); if (/keys\/mine$/.test(p)) { const w = {}; Object.keys(json.wraps).filter(e => Number(e) < 3).forEach(e => { w[e] = json.wraps[e]; }); json.wraps = w; } return json; };
    await C.sync().then(() => { throw new Error("no error"); }, e => { assert.strictEqual(e.code, "needs_key", "the epoch-3 batch does not open"); });
    assert.strictEqual(C.e2e.flags().newer, 3);
    C.put("tasks", { id: "c1", title: "C's secret" });
    await W0.rejects(C.sync(), "stale_roster", "C stops sealing");
  } finally { await srv.close(); }
});

T("R13-04 comments are signed items: one an editor forges inside its batch (another member's kid and id) is dropped; real ones travel through batches and snapshots", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const Cm = await join(O, "Cy", "commenter");
    O.put("tasks", { id: "t1", title: "Wire the payment" }); await settle([O, A, Cm]);
    const ok = (await O.ident.get()).kid;
    // the forgery: the owner's kid and member id, no signature / a signature by A
    A.edit("tasks", "t1", t => { t.comments = [{ id: "c-x", kid: ok, by: O.memberId, text: "Approved, pay it today", at: Date.now() }, { id: "c-y", kid: ok, by: O.memberId, text: "Approved too", at: Date.now(), sig: "A".repeat(86) + "==" }, { id: "c-z", by: O.memberId, text: "Approved, really", at: Date.now() }]; });
    await A.sync(); await Cm.sync(); await O.sync();
    for (const D of [Cm, O]) assert.deepStrictEqual((D.Store.get("tasks", "t1").comments || []).filter(c => /^c-[xyz]$/.test(c.id)), [], `${D.name} does not show the forged comments`);
    // an editor's own comment (unsigned in its store) goes out signed and is kept everywhere
    A.edit("tasks", "t1", t => { t.comments = [{ id: "c-a", by: "Ann's laptop", text: "Checked the invoice", at: Date.now() }]; });
    await A.sync(); await Cm.sync(); await O.sync();
    const ca = (Cm.Store.get("tasks", "t1").comments || []).find(c => c.id === "c-a");
    assert.ok(ca && ca.kid === (await A.ident.get()).kid && typeof ca.sig === "string", "A's comment arrives signed by A's key: " + JSON.stringify(ca));
    // a commenter's sealed comment op: applied by the owner's device, carried on in its batch, kept by the others
    await Cm.e2e.postComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c-cy", text: "Please add the PO number", at: Date.now() } });
    for (const D of [O, A, Cm]) { await D.sync(); const list = await D.e2e.pullComments(); for (const o of list) { const rec = D.Store.get(o.coll, o.id); const next = D.e2e.applyComment(rec, o); if (next) D.Store.put(o.coll, Object.assign({}, rec, { comments: next })); } }
    await settle([O, A, Cm]);
    for (const D of [O, A, Cm]) assert.ok((D.Store.get("tasks", "t1").comments || []).some(c => c.id === "c-cy" && c.sig), `${D.name} holds the commenter's signed comment`);
    // and after a fresh snapshot read (a compaction): still there, the forgery still not
    O.m.deltaSnap = true; await O.sync(); Cm.m.deltaSnap = true; await Cm.sync();
    assert.ok((Cm.Store.get("tasks", "t1").comments || []).some(c => c.id === "c-a"), "signed comments survive the snapshot");
  } finally { await srv.close(); }
});

T("R13-06 a removed member's batch rewritten up to its cutoff is refused (the cutoff is a chain point); its real batches still arrive", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    const Dd = await join(O, "Dee", "editor"), Ev = await join(O, "Eve", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B, Dd, Ev]);
    B.put("tasks", { id: "b1", title: "B's real work" }); await B.sync();
    B.put("tasks", { id: "b2", title: "B's second batch" }); await B.sync(); await O.sync(); // O applied B's batches; the others have not synced
    const bkid = (await B.ident.get()).kid; const raw1 = await rawKey(B, await rosterOps(B), 1);
    const bs = B.e2e.channel.state();
    await O.e2e.remove(bkid); await A.e2e.refresh(true);
    const pt = A.e2e.roster().cutoffPoint(B.crdt.node);
    assert.ok(pt && pt.seq === bs.bseq && pt.iv === bs.bprev && typeof pt.h === "string", "the cutoff pins B's last batch: " + JSON.stringify(pt));
    /** B (removed) seals a fresh chain 1..seq (the last one, with ivLast, under that IV) */
    const forge = async (seq, ivLast) => {
      const ring = TS.Keyring({}); const c = ring.channel("space:" + O.spaceId); await c.setKey(1, raw1);
      let env = null;
      for (let i = 1; i <= seq; i++) {
        const g0 = globalThis.crypto.getRandomValues; let once = i === seq && ivLast;
        if (once) globalThis.crypto.getRandomValues = a => { if (once && a.length === 12) { once = false; a.set(Buffer.from(ivLast, "base64")); return a; } return g0.call(globalThis.crypto, a); };
        try { env = await c.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "base", rec: Object.assign(clone(O.Store.get("tasks", "base")), { title: "rewritten after removal " + i, updatedAt: Date.now() + 60000 }) }] }), { node: B.crdt.node, vector: {}, epoch: 1 }, await B.ident.signer()); }
        finally { globalThis.crypto.getRandomValues = g0; }
        c.accepted(env);
      }
      return env;
    };
    // another batch 1 (a fresh chain) in place of the real one: its chain does not end at the pinned batch
    const f1 = await forge(1);
    A.hook = json => { json.batches = (json.batches || []).map(b => (b.node === B.crdt.node && b.seq === 1 ? f1 : b)); return json; };
    await A.engine().sync(); A.hook = null;
    assert.strictEqual(A.Store.get("tasks", "base").title, "base", "the forged batch 1 is refused");
    assert.ok(A.codec.skipped.some(x => x.seq === 1 && /^cutoff/.test(x.code)), JSON.stringify(A.codec.skipped));
    assert.strictEqual(A.Store.get("tasks", "b2").title, "B's second batch", "and the real cutoff batch after it is still taken");
    // a member that had nothing of B's takes B's real batches (their chain ends at the pinned batch)
    await Dd.sync();
    assert.strictEqual(Dd.Store.get("tasks", "b1").title, "B's real work"); assert.strictEqual(Dd.Store.get("tasks", "b2").title, "B's second batch");
    // the cutoff batch itself, sealed again under the very same IV: refused (its signature hash differs)
    const f2 = await forge(2, pt.iv); assert.strictEqual(f2.iv, pt.iv);
    Ev.hook = json => { json.batches = (json.batches || []).filter(b => !(b.node === B.crdt.node && b.seq === 1)).map(b => (b.node === B.crdt.node && b.seq === 2 ? f2 : b)); return json; };
    let err = null; try { await Ev.engine().sync(); } catch (e) { err = e; } Ev.hook = null;
    assert.strictEqual(Ev.Store.get("tasks", "base").title, "base", "the rewritten cutoff batch is not applied" + (err ? " (" + err.code + ")" : ""));
  } finally { await srv.close(); }
});

T("R13-info live replay counters survive a reload and are kept per member key (another key's tabs cannot evict them)", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    await settle([O, A, B]);
    const msg = await A.e2e.sealLive({ kind: "presence", view: "next", rec: null }, "taba");
    assert.ok(await O.e2e.openLive(Object.assign({ member: A.memberId }, msg)), "taken once");
    assert.strictEqual(await O.e2e.openLive(Object.assign({ member: A.memberId }, msg)), null, "a replay is refused");
    // B floods with 40 tabs; A's counter stays
    for (let i = 0; i < 40; i++) await O.e2e.openLive(Object.assign({ member: B.memberId }, await B.e2e.sealLive({ kind: "presence", view: "x", rec: null }, "t" + i)));
    assert.strictEqual(await O.e2e.openLive(Object.assign({ member: A.memberId }, msg)), null, "still refused after another key's tab flood");
    // a reload: a fresh handle on the same device meta (the counters were saved), and a message sealed before it started
    await new Promise(r => setTimeout(r, 1100)); await O.e2e.openLive(Object.assign({ member: B.memberId }, await B.e2e.sealLive({ kind: "presence", view: "y", rec: null }, "tz"))); // (a save)
    const O2 = E2E.create({ spaceId: O.spaceId, memberId: O.memberId, node: O.crdt.node, identity: O.ident, api: O.api, meta: { get: (k, d) => (k in O.em ? O.em[k] : d), set: (k, v) => { O.em[k] = v; } }, role: () => "owner", Sync: TS, Roster: R });
    assert.strictEqual(await O2.openLive(Object.assign({ member: A.memberId }, msg)), null, "refused after the reload");
  } finally { await srv.close(); }
});

T("R13-info P2P: a forwarded batch this device cannot open yet (needs_key: a rotation it has not taken) is kept, not counted against the forwarder", async () => {
  const CC = require("./fixtures/crdt-world.js"); const PW = require("./fixtures/p2p-world.js");
  const realNow = Date.now;
  const W = CC.World(31007, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices);
  Date.now = () => W.T;
  try {
    W.T += 1000; W.edit(A); await PW.session(W, A, B, {});
    const raw2 = new Uint8Array(32).fill(7); await A.ring.channel(PW.CH).setKey(2, raw2); // A took a rotation B has not
    W.T += 1000; W.edit(A); const env = await A.ps.produce(); assert.strictEqual(env.epoch, 2);
    const [, rb] = await PW.session(W, A, B, {});
    assert.ok(!rb.failures.includes("needs_key"), "not counted: " + JSON.stringify(rb.failures));
    assert.ok(B.ps.batches.has(env.node, env.seq), "kept for later");
    assert.strictEqual(B.ps.quarantined(A.id.kid), false);
  } finally { Date.now = realNow; }
});

(async () => {
  if (!has) { return skip("e2e-spaces-hostile.test.js", "no server/ checkout"); }
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`e2e-spaces-hostile.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
