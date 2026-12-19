/* Every refusal of the end-to-end encrypted spaces handle (js/spaces/spaces-e2e.js TrellisSpacesE2E) that no other test
   asserts, one check each: the exact code it gives (or, for a batch it skips, the code in codec.skipped), and that nothing
   it refused was applied, stored, committed or advanced (records, keys held, the roster in use and what this device has
   seen of it, the channel position, the snapshot counters, the server's roster). Loaded by node directly and by
   scripts/run-tests.js --unit; the devices, the real sync server (TRELLIS_SYNC_SPACES=1) and the answer hooks are the
   harness of spaces-e2e.test.js (fixtures/e2e-world.js). The successful paths and the other refusals stay in
   spaces-e2e.test.js (E2E-xx), e2e-spaces-hostile.test.js and redteam-crypto2.test.js.
     SER-01 bad_member: add() of a member with no device key or with keys that do not match its fingerprint, remove() of a
            key not in the roster; no roster op posted, no member added, the epoch not moved
     SER-02 file_tampered: openFile() of an attachment whose bytes or hash differ, without its magic, or moved to another
            store path: no bytes
     SER-03 old_epoch: a batch under the epoch a rotation replaced, sealed by a writer whose roster had the rotation, or
            older than the grace period: skipped, nothing applied; a snapshot under that epoch past the grace period:
            refused for a viewer (nothing applied, its counter not kept), resealed by the owner's device
     SER-04 stale_roster: the owner's batch under an epoch this device's roster lacks stops its sealing: nothing sealed,
            no batch pending, its sequence number not moved, nothing sent to the relay
     SER-05 roster_diverged: a roster that does not settle is not used: the roster in use, the keys held and what this
            device has seen of the roster stay as they were (the library's unsettled state is forced through env.Roster:
            a real one needs a history that oscillates past LIMITS.MAX_ROUNDS)
     SER-06 roster_checkpoint: a checkpoint restated by a former owner whose chain never names the owner this device last
            saw: refused; the roster in use and what this device has seen of it unchanged
     SER-07 read_only: a read-only codec (viewer) seals nothing: no batch pending, nothing sent to the relay
     SER-08 plaintext_rejected: a plain (unsealed) copy of the space is not decoded and not merged: no record, no counter
     SER-09 not_owner: checkpoint() by an admin: no op posted, the roster root unchanged
     SER-10 no_genesis: a handle that does not know the genesis reads no roster and opens no key
     SER-11 box_kind: sealBox() of a kind other than chat or note: nothing sealed, the box counter unchanged
     SER-12 box_to: a notice without a member id as its one recipient: nothing sealed or sent
     SER-13 bad_role: inviteWrap() for a role an invite cannot give (owner, empty): no wrap; linkWrap() falls back to editor
     SER-14 bad_file: a sealed snapshot of another channel, version or kind, or with an unknown key: refused; the snapshot
            counters and the codec's last snapshot unchanged
     SER-15 bad_have: a HAVE statement whose signature does not verify: in codec.skipped, the watermark state not changed
     SER-16 epoch_unknown: a member's batch under an epoch past REACH is held for GRACE (not applied), then skipped: content
            dropped, position taken without its IV and signature, the hold cleared
     SER-17 cutoff_chain: a removed member's batch before its cutoff whose chain to the pinned batch is not in the answer
            (the relay has no more): skipped, content dropped, position taken without its IV and signature
   Not covered: no_roster (st() in js/spaces/spaces-e2e.js) is unreachable from outside: its two callers, rotateOp through
   rotate() and remove(), run refresh(true) first, which either sets the roster or throws its own code.
   Run: node app/test/spaces-e2e-refusals.test.js (also by scripts/run-tests.js --unit) */
"use strict";
const W0 = require("./fixtures/e2e-world.js");
const { assert, fs, path, TS, R, E2E, has, clone, server, makeSpace, join, nsDir, attacker, rejects } = W0;

const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

/** The roster ops the server holds for the space. */
const serverOps = async O => (await O.srv.call("GET", `/v1/spaces/${O.spaceId}/roster`, undefined, O.token)).json.ops;
/** The batches the relay holds for the space. */
const relayBatches = O => { const f = path.join(nsDir(O.srv, O.spaceId), "delta.json"); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")).batches || [] : []; };
const snapOnServer = O => JSON.parse(fs.readFileSync(path.join(nsDir(O.srv, O.spaceId), "data.json"), "utf8"));
/** A device's E2E meta as the handle sees it. */
const emetaOf = D => ({ get: (k, d) => (k in D.em ? D.em[k] : d), set: (k, v) => { D.em[k] = v; } });
/** Replace a device's E2E handle with one made with extra env options (graceMs, now, Roster …), on the same meta. */
const rehandle = (D, extra = {}) => { D.e2e = E2E.create(Object.assign({ spaceId: D.spaceId, memberId: D.memberId, node: D.crdt.node, identity: D.ident, api: D.api, meta: emetaOf(D), role: () => D.role, Sync: TS, Roster: R }, extra)); return D.e2e; };
const tick = ms => new Promise(r => setTimeout(r, ms));
/** One task record as a batch text. */
const recText = (id, title) => JSON.stringify({ recs: [{ coll: "tasks", id, rec: { id, title, updatedAt: Date.now() + 5000 } }] });
/** Run a sync that may stop with an error; → the error or null. */
const tryRun = async p => { try { await p; return null; } catch (e) { return e; } };
/** A device's view of its channel position for a node. */
const posOf = (D, node) => { const s = D.e2e.channel.state(); return { seq: (s.bseen || {})[node], iv: (s.bseenIv || {})[node], sig: (s.bseenSig || {})[node] }; };

ok("SER-01 bad_member: a member without matching device keys is not added, a key not in the roster is not removed", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    const X = await attacker(); const am = await A.ident.get();
    const ops0 = (await serverOps(O)).length; const order0 = O.e2e.roster().order.slice();
    await rejects(O.e2e.add({ kid: X.me.kid }, "editor"), "bad_member", "no device key");
    await rejects(O.e2e.add({ kid: "not-a-kid", signPub: X.me.signPub, dhPub: X.me.dhPub }, "editor"), "bad_member", "a malformed kid");
    await rejects(O.e2e.add({ kid: X.me.kid, signPub: am.signPub, dhPub: am.dhPub }, "editor"), "bad_member", "keys that are another member's (fingerprint mismatch)");
    await rejects(O.e2e.remove(X.me.kid), "bad_member", "a key not in the roster");
    assert.strictEqual((await serverOps(O)).length, ops0, "no roster op posted");
    await O.e2e.refresh(true);
    assert.deepStrictEqual(O.e2e.roster().order, order0, "the roster is as it was"); assert.strictEqual(O.e2e.roster().member(X.me.kid), null);
    assert.strictEqual(O.e2e.epoch(), 1, "no rotation"); assert.strictEqual(O.e2e.roster().member(am.kid).status, "active");
  } finally { await srv.close(); }
});

ok("SER-02 file_tampered: an attachment whose bytes or hash differ, or moved to another path, gives no bytes", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); await A.e2e.refresh(true);
    const bytes = new Uint8Array(200).map((_, i) => i & 255); const p = "chat/aaaaaaaaaaaaaaaa.bin";
    const f = await O.e2e.sealFile(bytes, p);
    assert.deepStrictEqual(Array.from(await A.e2e.openFile(f.body, p, { ep: f.ep, h: f.h })), Array.from(bytes), "the honest attachment opens");
    const flip = f.body.slice(); flip[flip.length - 1] ^= 1;
    await rejects(A.e2e.openFile(flip, p, { ep: f.ep, h: f.h }), "file_tampered", "a changed byte");
    await rejects(A.e2e.openFile(f.body, p, { ep: f.ep, h: "0".repeat(64) }), "file_tampered", "a hash that is not the body's");
    await rejects(A.e2e.openFile(f.body, p, { ep: f.ep }), "file_tampered", "no hash");
    await rejects(A.e2e.openFile(f.body, "chat/bbbbbbbbbbbbbbbb.bin", { ep: f.ep, h: f.h }), "file_tampered", "the body moved to another store path (hash still matches)");
    // the magic is not under the seal: a body with another magic and the hash recomputed for it is refused all the same
    const nomagic = f.body.slice(); nomagic.set([88, 88, 88, 88], 0);
    await rejects(A.e2e.openFile(nomagic, p, { ep: f.ep, h: require("node:crypto").createHash("sha256").update(nomagic).digest("hex") }), "file_tampered", "a body without the TRF1 magic");
  } finally { await srv.close(); }
});

ok("SER-03 old_epoch: batches and a snapshot under a replaced epoch are not applied; the owner's device reseals", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const Cd = await join(O, "Cy", "editor"); const B = await join(O, "Bo", "editor"); const V = await join(O, "Vi", "viewer");
    O.put("tasks", { id: "base", title: "base" }); await O.sync();
    O.hook = json => Object.assign(json, { compact: true }); await O.engine().sync(); O.hook = null;
    const snap1 = snapOnServer(O); assert.strictEqual(snap1.epoch, 1, "a snapshot sealed under epoch 1");
    for (const D of [A, Cd, V]) await D.sync();
    await O.e2e.remove((await B.ident.get()).kid); assert.strictEqual(O.e2e.epoch(), 2);
    await A.e2e.refresh(true); assert.ok(A.e2e.hasKey(1) && A.e2e.hasKey(2));
    const rot = O.e2e.roster().epochOps.get(2);
    // 1. A's roster had the rotation (its sealed heads descend from it), yet it seals under epoch 1
    const late = await A.e2e.channel.seal(recText("old1", "under the old key"), { node: A.crdt.node, vector: {}, epoch: 1, rh: [rot], re: 2 }, await A.ident.signer());
    const before = posOf(O, A.crdt.node);
    O.hook = json => { json.batches = [late].concat(json.batches || []); return json; };
    await O.e2e.refresh(true); await O.engine().sync(); O.hook = null;
    assert.deepStrictEqual(O.codec.skipped.map(x => [x.code, x.node, x.seq]), [["old_epoch", A.crdt.node, late.seq]], "skipped as old_epoch");
    assert.ok(!O.Store.get("tasks", "old1"), "nothing applied"); assert.notDeepStrictEqual(posOf(O, A.crdt.node), before, "(its position is taken: one such batch never stops the sync)");
    // 2. past the grace period of the rotation: a batch under epoch 1 without sealed heads (a stale device)
    rehandle(O, { graceMs: 1 }); await O.e2e.refresh(true); await tick(5);
    const stale = await Cd.e2e.channel.seal(recText("old2", "stale device"), { node: Cd.crdt.node, vector: {}, epoch: 1 }, await Cd.ident.signer());
    O.hook = json => { json.batches = [stale].concat(json.batches || []); return json; };
    await O.engine().sync(); O.hook = null;
    assert.deepStrictEqual(O.codec.skipped.map(x => [x.code, x.node]), [["old_epoch", Cd.crdt.node]], "skipped (minEpoch)");
    assert.ok(!O.Store.get("tasks", "old2"), "nothing applied");
    // 3. the epoch-1 snapshot handed to a viewer past the grace period: refused, nothing applied, its counter not kept
    rehandle(V, { graceMs: 1 }); await V.e2e.refresh(true); await tick(5);
    const seen0 = clone(V.em.snapSeen || {}); const recs0 = JSON.stringify(V.records());
    V.snapHook = () => clone(snap1); V.m.deltaSync = undefined;
    await rejects(V.sync(), "old_epoch", "the viewer's snapshot exchange");
    V.snapHook = null;
    assert.deepStrictEqual(V.em.snapSeen || {}, seen0, "the writer's snapshot counter not moved"); assert.strictEqual(JSON.stringify(V.records()), recs0, "no record changed");
    await rejects(V.e2e.codec({ readOnly: true }).decode(JSON.stringify(snap1)), "old_epoch", "decode itself");
    // 4. the owner's device, handed the same snapshot, seals its own copy under epoch 2 in its place
    O.snapHook = () => clone(snap1); O.m.deltaSync = undefined; await O.e2e.refresh(true); await O.engine().sync(); O.snapHook = null;
    const now2 = snapOnServer(O); assert.strictEqual(now2.epoch, 2, "resealed under the current epoch"); assert.strictEqual(now2.kid, (await O.ident.get()).kid);
  } finally { await srv.close(); }
});

ok("SER-04 stale_roster: a newer epoch in the owner's batch stops this device sealing; nothing sealed or sent", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    O.put("tasks", { id: "base", title: "base" }); await O.sync(); await A.sync();
    // the server withholds the rotation from A's roster (A never saw it)
    A.apiHook = (m, p, json) => { if (/\/roster$/.test(p) && json && Array.isArray(json.ops)) json.ops = json.ops.filter(op => op.op.type !== "rotate"); return json; };
    await O.e2e.rotate(); assert.strictEqual(O.e2e.epoch(), 2);
    O.put("tasks", { id: "e2", title: "under epoch 2" }); await O.sync();
    await tryRun(A.sync()); // the owner's epoch-2 batch is held: A has no key for it
    assert.strictEqual(A.e2e.epoch(), 1); assert.strictEqual(A.e2e.flags().newer, 2, "the owner's claim of a newer epoch");
    assert.ok(!A.Store.get("tasks", "e2"));
    const pend0 = A.e2e.channel.pending(); const bseq0 = A.e2e.channel.state().bseq || 0; const relay0 = relayBatches(O).length;
    await rejects(A.e2e.codec().sealBatch(recText("a1", "from A"), { vector: {} }), "stale_roster", "the codec refuses to seal");
    assert.strictEqual(A.e2e.channel.pending(), pend0, "no batch pending"); assert.strictEqual(A.e2e.channel.state().bseq || 0, bseq0, "the sequence number not moved");
    A.put("tasks", { id: "a2", title: "edit while stale" });
    const e = await tryRun(A.sync());
    assert.ok(e && e.code === "stale_roster", "the sync stops with stale_roster, got " + (e && (e.code || e.message)));
    assert.strictEqual(relayBatches(O).length, relay0, "nothing sent to the relay"); assert.ok(!relayBatches(O).some(b => b.node === A.crdt.node && b.env.epoch === 1 && b.seq > bseq0));
  } finally { await srv.close(); }
});

ok("SER-05 roster_diverged: a roster that does not settle is not used; roster, keys and seen state unchanged", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    let diverge = false;
    const RW = Object.assign({}, R, { create: (c, o) => { const r = R.create(c, o); const b = r.build.bind(r); r.build = async () => { const s = await b(); if (diverge) s.diverged = true; return s; }; return r; } });
    const h = rehandle(A, { Roster: RW }); await h.refresh(true);
    const r0 = h.roster(); const seen0 = clone(A.em.rosterSeen);
    await O.e2e.rotate(); diverge = true;
    await rejects(h.refresh(true), "roster_diverged", "an unsettled roster");
    assert.strictEqual(h.roster(), r0, "the roster in use is the one before"); assert.strictEqual(h.epoch(), 1);
    assert.strictEqual(h.hasKey(2), false, "the new epoch's key is not opened"); assert.deepStrictEqual(A.em.rosterSeen, seen0, "what this device has seen is not moved");
    diverge = false; await h.refresh(true); assert.strictEqual(h.epoch(), 2, "the settled roster is used"); assert.ok(h.hasKey(2));
  } finally { await srv.close(); }
});

ok("SER-06 roster_checkpoint: a checkpoint by a former owner that never names the owner this device saw is refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "admin"); const B = await join(O, "Bo", "editor");
    const ak = (await A.ident.get()).kid, ok0 = (await O.ident.get()).kid;
    const before = await serverOps(O); // the roster before the transfer: O is its owner
    await O.e2e.transfer(ak); await B.e2e.refresh(true);
    assert.strictEqual(B.e2e.roster().role(ak), "owner"); assert.strictEqual(B.em.rosterSeen.owner, ak);
    // O, owner no longer, restates the roster from before its transfer: valid by itself (its chain ends at the genesis admin)
    const gid = O.em.genesis; const ro = R.create(O.e2e.ch, { genesis: gid }); await ro.add(before);
    const b = await ro.checkpointBody(); const byId = new Map(before.map(o => [o.id, o]));
    const at = R.atAfter(Date.now().toString(36).padStart(9, "0") + "0001" + "evil", b.parents.map(id => byId.get(id).at));
    const cp = await R.signOp({ ch: O.e2e.ch, parents: b.parents, at, op: b.op }, await O.ident.signer());
    assert.strictEqual(cp.op.owners.length, 0); assert.strictEqual(cp.by, ok0);
    const genOp = before.find(o => o.id === gid);
    const lone = R.create(O.e2e.ch, { genesis: gid }); await lone.add([genOp, cp]); const ls = await lone.build();
    assert.strictEqual(ls.root, cp.id, "the library takes it as the root (its past not held)"); assert.strictEqual(ls.rootChecked, false);
    const r0 = B.e2e.roster(); const seen0 = clone(B.em.rosterSeen);
    B.apiHook = (m, p, json) => { if (/\/roster$/.test(p)) json.ops = [genOp, cp]; return json; };
    await rejects(B.e2e.refresh(true), "roster_checkpoint", "a checkpoint whose owner chain does not reach the owner seen");
    B.apiHook = null;
    assert.strictEqual(B.e2e.roster(), r0, "the roster in use is the one before"); assert.strictEqual(B.e2e.roster().role(ak), "owner");
    assert.deepStrictEqual(B.em.rosterSeen, seen0, "what this device has seen is not moved");
  } finally { await srv.close(); }
});

ok("SER-07 read_only: a read-only codec seals nothing; a viewer's edits never reach the relay", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const V = await join(O, "Vi", "viewer");
    O.put("tasks", { id: "base", title: "base" }); await O.sync(); await V.sync();
    const c = V.e2e.codec({ readOnly: true });
    await rejects(c.sealBatch(recText("v1", "from a viewer"), { vector: {} }), "read_only", "sealBatch");
    assert.strictEqual(V.e2e.channel.pending(), null, "no batch pending"); assert.strictEqual(c.pendingBatch(), null); assert.strictEqual(V.e2e.channel.state().bseq || 0, 0);
    V.put("tasks", { id: "v2", title: "viewer edit" }); await V.sync();
    assert.ok(!relayBatches(O).some(b => b.node === V.crdt.node), "nothing from the viewer's node on the relay");
    await O.sync(); assert.ok(!O.Store.get("tasks", "v2"));
  } finally { await srv.close(); }
});

ok("SER-08 plaintext_rejected: a plain copy of the space is not decoded or merged", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const V = await join(O, "Vi", "viewer");
    O.put("tasks", { id: "base", title: "base" }); await O.sync(); await V.sync();
    const plainCopy = { tasks: { inj: { id: "inj", title: "injected", updatedAt: Date.now() + 9000 } }, projects: {}, pages: {} };
    const c = V.e2e.codec({ readOnly: true }); const seen0 = clone(V.em.snapSeen || {});
    await rejects(c.decode(JSON.stringify(plainCopy)), "plaintext_rejected", "decode of a plain copy");
    await rejects(c.decode(plainCopy), "plaintext_rejected", "decode of a plain object");
    await rejects(c.decode("not json"), "plaintext_rejected", "decode of text that is not JSON");
    assert.strictEqual(c.lastMeta, null, "no snapshot taken"); assert.deepStrictEqual(V.em.snapSeen || {}, seen0);
    // the snapshot exchange (js/sync/sync.js runEncSnapshot) takes the refusal as "replace, never merge" (CRY-R2-01)
    V.snapHook = () => clone(plainCopy); V.m.deltaSync = undefined; await V.sync(); V.snapHook = null;
    assert.ok(!V.Store.get("tasks", "inj"), "nothing merged on the viewer"); assert.strictEqual(V.Store.get("tasks", "base").title, "base");
    O.snapHook = () => clone(plainCopy); O.m.deltaSync = undefined; await O.sync(); O.snapHook = null;
    assert.ok(!O.Store.get("tasks", "inj"), "nothing merged on the owner's device");
    const now = snapOnServer(O); assert.strictEqual(now.v, 4, "the owner's device seals its own copy in its place"); assert.strictEqual(now.kid, (await O.ident.get()).kid);
  } finally { await srv.close(); }
});

ok("SER-09 not_owner: an admin's checkpoint is refused before anything is posted", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "admin");
    await A.e2e.refresh(true); const ops0 = (await serverOps(O)).length; const root0 = A.e2e.roster().root;
    await rejects(A.e2e.checkpoint(), "not_owner", "an admin");
    assert.strictEqual((await serverOps(O)).length, ops0, "no op posted");
    await A.e2e.refresh(true); assert.strictEqual(A.e2e.roster().root, root0, "the root unchanged"); assert.strictEqual(A.e2e.roster().rootN, 0);
  } finally { await srv.close(); }
});

ok("SER-10 no_genesis: a handle that does not know the genesis reads no roster and opens no key", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    const m = {}; const calls = [];
    const h = E2E.create({ spaceId: O.spaceId, memberId: A.memberId, node: A.crdt.node, identity: A.ident, api: async (mt, p, b) => { calls.push(mt + " " + p); return A.api(mt, p, b); }, meta: { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => { m[k] = v; } }, role: () => "editor", Sync: TS, Roster: R });
    await rejects(h.refresh(true), "no_genesis", "no genesis in meta or env");
    assert.strictEqual(h.roster(), null, "no roster in use"); assert.strictEqual(h.hasKey(1), false, "no key opened");
    assert.ok(!calls.some(c => /keys\/mine$/.test(c)), "its key wraps were not even fetched"); assert.ok(!("rosterSeen" in m), "nothing recorded as seen");
  } finally { await srv.close(); }
});

ok("SER-11 box_kind: a box of another kind is not sealed; the box counter is unchanged", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv);
    const ctr0 = O.em.boxCtr;
    for (const k of ["file", "", "Chat", undefined]) await rejects(O.e2e.sealBox(k, { t: "x" }, "*"), "box_kind", "kind " + String(k));
    assert.strictEqual(O.em.boxCtr, ctr0, "the counter not moved");
  } finally { await srv.close(); }
});

ok("SER-12 box_to: a notice without one member id as its recipient is not sealed", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    const posts = []; const api0 = O.api; O.api = async (m, p, b) => { if (m !== "GET") posts.push(p); return api0(m, p, b); };
    for (const to of [undefined, "*", "Ann", A.memberId + "0"]) await rejects(O.e2e.sealBox("note", { t: "hello" }, to), "box_to", "recipient " + String(to));
    assert.deepStrictEqual(posts, [], "nothing sent");
    // (the counter is raised before the recipient check: a skipped value, nothing sealed under it)
    const good = await O.e2e.sealBox("note", { t: "hello" }, A.memberId);
    const got = await A.e2e.openBox({ sealed: good }, "note", {}); assert.deepStrictEqual(got && got.p, { t: "hello" }, "a notice to one member id opens for it");
  } finally { await srv.close(); }
});

ok("SER-13 bad_role: no invite wrap for a role an invite cannot give; a link falls back to editor", async () => {
  const raw = new Uint8Array(32).fill(3);
  for (const role of ["owner", "", undefined, "Admin", "editor "]) await rejects(E2E.inviteWrap("s1", 1, raw, role), "bad_role", "role " + JSON.stringify(role));
  const w = await E2E.inviteWrap("s1", 1, raw, "viewer"); assert.strictEqual((await E2E.openInviteWrap("s1", w.keyWrap, w.kinv)).role, "viewer");
  if (!has) return;
  const srv = await server();
  try {
    const O = await makeSpace(srv);
    const lw = await O.e2e.linkWrap({ role: "owner" });
    assert.strictEqual(O.e2e.invites()[lw.tag].role, "editor", "the record names editor"); assert.strictEqual((await E2E.openInviteWrap(O.spaceId, lw.keyWrap, lw.kinv)).role, "editor", "and so does the sealed wrap");
  } finally { await srv.close(); }
});

ok("SER-14 bad_file: a sealed snapshot of another channel, version or kind, or with an unknown key, is refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const V = await join(O, "Vi", "viewer");
    O.put("tasks", { id: "base", title: "base" }); await O.sync();
    O.hook = json => Object.assign(json, { compact: true }); await O.engine().sync(); O.hook = null;
    const snap = snapOnServer(O); await V.e2e.refresh(true);
    const c = V.e2e.codec({ readOnly: true }); const seen0 = clone(V.em.snapSeen || {});
    const cases = [["another channel", { ch: "space:other" }], ["version 3", { v: 3 }], ["kind batch", { kind: "batch" }], ["an unknown key", { extra: 1 }], ["a malformed IV", { iv: "short" }]];
    for (const [what, patch] of cases) await rejects(c.decode(JSON.stringify(Object.assign(clone(snap), patch))), "bad_file", what);
    assert.strictEqual(c.lastMeta, null, "no snapshot taken"); assert.deepStrictEqual(V.em.snapSeen || {}, seen0, "the counters not moved");
    await c.decode(JSON.stringify(snap)); assert.ok(c.lastMeta && c.lastMeta.kid === snap.kid, "the snapshot as written decodes");
  } finally { await srv.close(); }
});

ok("SER-15 bad_have: a HAVE statement whose signature does not verify is skipped; the watermark state is unchanged", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    O.put("tasks", { id: "base", title: "base" }); await O.sync(); await A.sync();
    const ak = (await A.ident.get()).kid;
    const h = await A.e2e.codec().have({ vector: {}, own: 1 });
    const c = O.e2e.codec(); const gc0 = clone(O.e2e.gcState());
    for (const bad of [Object.assign(clone(h), { low: { [A.crdt.node]: 999 } }), Object.assign(clone(h), { ctr: h.ctr + 1 }), Object.assign(clone(h), { sig: h.sig.slice(0, -4) + "AAAA" })]) await c.takeHaves([bad]);
    assert.deepStrictEqual(c.skipped.map(x => [x.code, x.kid]), [["bad_have", ak], ["bad_have", ak], ["bad_have", ak]], "each skipped as bad_have");
    assert.deepStrictEqual(O.e2e.gcState(), gc0, "nothing taken into the watermark state");
    await c.takeHaves([h]); assert.ok(O.e2e.gcState().peers[ak] && O.e2e.gcState().peers[ak].have.ctr === h.ctr, "the statement as signed is taken");
  } finally { await srv.close(); }
});

ok("SER-16 epoch_unknown: a batch under an epoch past REACH is held for GRACE, then skipped without its chain", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    O.put("tasks", { id: "base", title: "base" }); await O.sync(); await A.sync(); await O.sync();
    let clock = Date.now(); rehandle(O, { now: () => clock, graceMs: 1000 }); await O.e2e.refresh(true);
    await A.e2e.channel.setKey(99, new Uint8Array(32).fill(5)); // a member makes up epoch 99
    const far = await A.e2e.channel.seal(recText("far", "under a made-up epoch"), { node: A.crdt.node, vector: {}, epoch: 99 }, await A.ident.signer());
    const hk = (await A.ident.get()).kid + "|99"; const before = posOf(O, A.crdt.node);
    O.hook = json => { json.batches = [far].concat(json.batches || []); return json; };
    await tryRun(O.engine().sync());
    assert.ok(O.codec.held.length && O.codec.held.every(x => x.node === A.crdt.node && x.seq === far.seq && x.epoch === 99), "held (offered again after the rest of the answer, still held)");
    assert.deepStrictEqual(O.codec.skipped, []); assert.ok(O.em.holds && hk in O.em.holds, "the hold is kept in meta");
    assert.ok(!O.Store.get("tasks", "far"), "not applied while held"); assert.deepStrictEqual(posOf(O, A.crdt.node), before, "no position taken while held");
    clock += 1500; await O.e2e.refresh(true);
    await O.engine().sync(); O.hook = null;
    assert.deepStrictEqual(O.codec.skipped.map(x => [x.code, x.node, x.seq]), [["epoch_unknown", A.crdt.node, far.seq]], "skipped past GRACE");
    assert.ok(!O.Store.get("tasks", "far"), "content dropped");
    const p = posOf(O, A.crdt.node); assert.strictEqual(p.seq, far.seq, "its position taken"); assert.strictEqual(p.iv, undefined, "without its IV"); assert.strictEqual(p.sig, undefined, "nor its signature");
    assert.ok(!(hk in (O.em.holds || {})), "the hold cleared");
  } finally { await srv.close(); }
});

ok("SER-17 cutoff_chain: a removed member's batch before its cutoff whose chain is not in the answer is skipped", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor"); const V = await join(O, "Vi", "viewer");
    O.put("tasks", { id: "base", title: "base" }); await O.sync(); await A.sync(); await B.sync(); await V.sync();
    B.put("tasks", { id: "b1", title: "B one" }); await B.sync();
    B.put("tasks", { id: "b2", title: "B two" }); await B.sync();
    const [b1, b2] = relayBatches(O).filter(x => x.env.node === B.crdt.node).map(x => clone(x.env)).sort((x, y) => x.seq - y.seq);
    assert.deepStrictEqual([b1.seq, b2.seq], [1, 2]);
    await O.sync(); assert.ok(O.Store.get("tasks", "b2"), "the owner applied both of B's batches");
    await O.e2e.remove((await B.ident.get()).kid); await A.e2e.refresh(true);
    const pt = A.e2e.roster().cutoffPoint(B.crdt.node); assert.strictEqual(pt.seq, 2); assert.ok(pt.h, "the cutoff pins B's second batch");
    // the codec as js/sync/sync-delta.js drives it: B's first batch, the batch the cutoff pins not in the rest of the answer
    const c = A.e2e.codec(); const before = posOf(A, B.crdt.node);
    assert.deepStrictEqual(await c.openBatch(b1, 0, 0, { later: [], canDefer: true, final: false }), { defer: true }, "held while the relay has more");
    const r = await c.openBatch(b1, 0, 0, { later: [], canDefer: true, final: true });
    assert.strictEqual(r.skipped, "cutoff_chain", "skipped once the relay has no more"); assert.deepStrictEqual(JSON.parse(r.text).recs, [], "content dropped");
    assert.deepStrictEqual(c.skipped.map(x => [x.code, x.node, x.seq]), [["cutoff_chain", B.crdt.node, 1]]);
    assert.deepStrictEqual(posOf(A, B.crdt.node), before, "nothing committed by the open");
    c.commitBatch(b1);
    const p = posOf(A, B.crdt.node); assert.strictEqual(p.seq, 1, "its position taken"); assert.strictEqual(p.iv, undefined, "without its IV"); assert.strictEqual(p.sig, undefined, "nor its signature");
    assert.ok(!A.Store.get("tasks", "b1"), "nothing applied on A");
    // the same batch with its chain to the pinned batch in the answer opens (another device that holds epoch 1)
    await V.e2e.refresh(true);
    const ok2 = await V.e2e.codec({ readOnly: true }).openBatch(b1, 0, 0, { later: [b2], canDefer: true, final: true });
    assert.ok(!ok2.skipped && JSON.parse(ok2.text).recs.some(x => x.id === "b1"), "a chained batch before the cutoff is taken");
  } finally { await srv.close(); }
});

(async () => {
  if (!has) { console.log("spaces-e2e-refusals.test.js: no server/ checkout: skipped"); return; }
  const only = process.argv[2]; let n = 0, run = 0;
  for (const [name, fn] of tests) {
    if (only && !name.startsWith(only)) continue; run++;
    try { await fn(); n++; console.log("  ok - " + name); }
    catch (e) { console.error("  FAIL - " + name + "\n" + (e && e.stack || JSON.stringify(e))); process.exitCode = 1; }
  }
  console.log(`spaces-e2e-refusals.test.js: ${n} of ${run} checks passed`);
})();
