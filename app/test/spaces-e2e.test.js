/* End-to-end encrypted shared spaces (docs/P2P-MULTIUSER-PLAN.md 2.4, step S8; CONTRACT.md "End-to-end encrypted spaces";
   js/spaces/spaces-e2e.js with js/sync/sync-delta.js encSync, js/sync/sync.js envelope v4, lib/roster.js, js/spaces/identity.js; server/src/space-e2e.js)
   against the real sync server with TRELLIS_SYNC_SPACES=1, with a hostile server simulated by changing its answers on the
   way to the device (as sync-delta-enc.test.js DE-01…11 does).
     E2E-01 members converge through sealed v4 batches and snapshots; the server holds no readable title in data.json,
            delta.json, roster.json or comments.json; every stored envelope is v4 and signed by a roster kid
     E2E-02 a hostile server adds a member: a forged add (its own key) in the roster is ignored; another genesis is refused;
            a fake "link member" without a join proof is never given the key; a batch it injects under its own key is refused
     E2E-03 replays, gaps, withheld and moved batches are refused (replay, gap, withheld, tampered), per channel
     E2E-04 swapped wraps: a key wrap the server made (to this device's public key) is never opened; the signed wrap is used
     E2E-05 removal: remove + rotate; the removed member has no epoch-2 wrap, cannot open an epoch-2 batch the server hands it,
            and its token is refused; the others go on under epoch 2 and converge
     E2E-06 cutoff: a batch the removed member seals after its cutoff (under the old key it still holds) is skipped (content
            dropped, position taken), and later batches still arrive
     E2E-07 comments: a commenter's sealed comment op is applied by everyone; a forged field change, a comment of someone else,
            a batch from the commenter (skipped: not_editor) and a replayed op are all ignored or refused
     E2E-08 link invites: the joiner opens the key from the link, proves it, reads at once, and writes once an admin's device
            has added it (automatically, after checking the proof)
     E2E-08b the app's join by link (app().join / joined): the preview names the wrap and the join brings it; a server that
            states another role or brings another wrap is refused; an old invite record's link key becomes the proof key
     E2E-09 sealed live messages: round trip; replay, a 30 s old message, an unsigned or viewer's op, tampering refused
     E2E-10 snapshots: a rolled-back snapshot and one signed by a removed member are refused; viewers sync read-only
     E2E-11 loaded as the page loads it (classic scripts: the libraries are top-level consts, not properties of globalThis;
            no module, no require), the handle finds its libraries: its codec signs and takes HAVE statements (step P5)
   Run: node app/test/spaces-e2e.test.js */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const W0 = require("./fixtures/e2e-world.js");
const { assert, fs, path, SM, C, H, DS, TS, ID, R, E2E, has, TOKEN, COLLS, clone, stable, server, device, same, rejects, settle, makeSpace, invite, join, nsDir, attacker } = W0;

let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

ok("E2E-01 members converge through sealed v4 batches and snapshots; the server holds nothing readable", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    for (let i = 0; i < 20; i++) O.put("tasks", { id: "t" + i, title: "Secret plan " + i, notes: "classified ".repeat(10) });
    let r = await O.sync(); assert.strictEqual(r.enc, true);
    await settle([O, A, B]); same([O, A, B], "after the first syncs");
    assert.strictEqual(A.Store.get("tasks", "t7").title, "Secret plan 7");
    A.edit("tasks", "t7", t => { t.title = "Secret plan 7 (edited)"; });
    r = await A.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(r.pushed, 1, "one sealed batch");
    B.edit("tasks", "t3", t => { t.due = "2026-12-01"; }); O.edit("tasks", "t3", t => { t.priority = 2; });
    await settle([O, A, B]); same([O, A, B], "after concurrent edits");
    assert.strictEqual(B.Store.get("tasks", "t7").title, "Secret plan 7 (edited)");
    assert.strictEqual(A.Store.get("tasks", "t3").due, "2026-12-01"); assert.strictEqual(A.Store.get("tasks", "t3").priority, 2);
    const dir = nsDir(srv, O.spaceId);
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".json"))) assert.ok(!/Secret plan|classified/.test(fs.readFileSync(path.join(dir, f), "utf8")), f + " holds no readable title");
    const data = JSON.parse(fs.readFileSync(path.join(dir, "data.json"), "utf8")); assert.strictEqual(data.v, 4); assert.strictEqual(data.kind, "snap");
    const relay = JSON.parse(fs.readFileSync(path.join(dir, "delta.json"), "utf8"));
    const kids = new Set([(await O.ident.get()).kid, (await A.ident.get()).kid, (await B.ident.get()).kid]);
    assert.ok(relay.batches.length && relay.batches.every(b => b.env.v === 4 && kids.has(b.env.kid) && b.env.ch === "space:" + O.spaceId), "v4 batches signed by members");
  } finally { await srv.close(); }
});

ok("E2E-02 a hostile server adds a member: forged adds, another genesis, a fake link member and its batches go nowhere", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A]);
    const X = await attacker();
    // 1. a forged add signed by the attacker's key, slipped into the roster the server serves
    const heads = O.e2e.roster().order.slice(-1);
    const forged = await R.signOp({ ch: "space:" + O.spaceId, parents: heads, at: "0000000000000zzzz", op: { type: "add", kid: X.me.kid, signPub: X.me.signPub, dhPub: X.me.dhPub, role: "admin" } }, X.signer);
    A.apiHook = (m, p, json) => { if (/\/roster$/.test(p)) json.ops = json.ops.concat([forged]); return json; };
    const st = await A.e2e.refresh(true);
    assert.strictEqual(st.member(X.me.kid), null, "the forged add is not applied"); assert.ok(!st.applied.has(forged.id) && !st.order.includes(forged.id), "(R15-01: its signer is no member: it waits in the pool, never stored)");
    // 2. a whole other roster (the attacker's genesis)
    const g2 = await R.signOp({ ch: "space:" + O.spaceId, parents: [], at: "0000000000000zzzz", op: { type: "genesis", admin: X.me.kid, signPub: X.me.signPub, dhPub: X.me.dhPub, name: "evil", kind: "space" } }, X.signer);
    A.apiHook = (m, p, json) => { if (/\/roster$/.test(p)) json.ops = [g2]; return json; };
    await rejects(A.e2e.refresh(true), "roster_genesis", "a roster from another genesis");
    A.apiHook = null;
    // 3. a fake "link member" in the space's member list (the attacker's key, no join proof): the owner's device gives it nothing
    O.apiHook = (m, p, json) => { if (/\/spaces\/[^/]+$/.test(p) && json && Array.isArray(json.members)) json.members.push({ id: "m0123456789abcdef", name: "Mallory", role: "editor", kid: X.me.kid, signPub: X.me.signPub, dhPub: X.me.dhPub }); return json; };
    const done = await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`));
    assert.deepStrictEqual(done, [{ skip: X.me.kid, code: "no_proof" }]);
    O.apiHook = null;
    // 4. a batch sealed and signed by the attacker (it has no space key: it uses a key of its own) is dropped before
    //    decryption: its signer is in no roster position, so it is skipped (content never applied) rather than stopping the sync
    const ring = TS.Keyring({}); const chn = ring.channel("space:" + O.spaceId); await chn.setKey(1, new Uint8Array(32).fill(7));
    const evil = await chn.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "base", rec: { id: "base", title: "pwned", updatedAt: Date.now() + 1e6 } }] }), { node: "evil1", vector: {} }, X.signer);
    A.hook = json => { json.batches = [evil].concat(json.batches || []); return json; };
    await A.engine().sync(); // a batch of a key the roster does not hold is dropped, not applied, and does not stop the sync
    A.hook = null; assert.strictEqual(A.Store.get("tasks", "base").title, "base");
  } finally { await srv.close(); }
});

ok("E2E-03 replays, gaps, withheld and moved batches are refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B]);
    for (let i = 0; i < 3; i++) { O.put("tasks", { id: "o" + i, title: "o" + i }); assert.strictEqual((await O.sync()).pushed, 1); }
    let seen = null; A.hook = json => { if (json.batches && json.batches.length) seen = clone(json.batches); };
    await A.sync(); assert.ok(seen && seen.length === 3);
    O.put("tasks", { id: "o3", title: "o3" }); await O.sync();
    A.hook = json => { json.batches = seen.slice(0, 1).concat(json.batches); return json; };
    await rejects(A.engine().sync(), "replay", "an old batch again");
    B.hook = json => { json.batches = json.batches.filter((b, i) => i !== 1); return json; };
    await rejects(B.engine().sync(), "gap", "the middle batch dropped");
    B.hook = json => { json.batches = json.batches.map(b => Object.assign({}, b, { node: (A.crdt.node) })); return json; };
    await rejects(B.engine().sync(), "node_not_owned", "a batch moved to another member's node");
    B.hook = json => { json.batches = json.batches.map(b => { const x = Buffer.from(b.data, "base64"); x[5] ^= 1; return Object.assign({}, b, { data: x.toString("base64") }); }); return json; };
    await rejects(B.engine().sync(), "bad_signature", "changed in transit");
    B.hook = null; await B.sync(); assert.ok(B.Store.get("tasks", "o3"), "an honest answer is used");
    // withheld: A's batch held back while B's later batch says B had applied it
    A.hook = null; await A.sync();
    A.put("tasks", { id: "a1", title: "a1" }); await A.sync();
    await B.sync(); B.edit("tasks", "a1", t => { t.due = "2026-12-01"; }); await B.sync();
    O.hook = json => { json.batches = (json.batches || []).filter(b => b.node !== A.crdt.node); json.vector = Object.assign({}, json.vector, { [A.crdt.node]: 0 }); return json; };
    await rejects(O.engine().sync(), "withheld", "A's batch held back");
    O.hook = null; await settle([O, A, B]); same([O, A, B], "after honest answers");
  } finally { await srv.close(); }
});

ok("E2E-04 swapped wraps: a wrap the server made is never opened; the signed wrap is used", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A]);
    // the server answers keys/mine with a key of its own choosing, wrapped to A's public key (anyone can wrap to it)
    const fake = new Uint8Array(32).fill(9); const am = await A.ident.get();
    const swapped = await ID.wrapFor(am.dhPub, fake, E2E.keyAad(O.spaceId, 2, am.kid));
    await O.e2e.rotate();
    const A2 = device(srv, "Ann2", { role: "editor" }); A2.crdt = A.crdt; // a fresh handle of A (no keys in memory)
    const h = E2E.create({ spaceId: O.spaceId, memberId: A.memberId, node: A.crdt.node, identity: A.ident, meta: { get: (k, d) => (k === "genesis" ? O.em.genesis : d), set: () => {} }, api: async (m, p, b) => { const j = await A.api(m, p, b); if (/keys\/mine$/.test(p)) j.wraps = Object.assign({}, j.wraps, { 2: swapped }); return j; }, Sync: TS, Roster: R });
    await h.refresh(true);
    assert.ok(h.hasKey(2), "epoch 2's key came from the signed rotate wrap");
    // the key it holds is the owner's: an owner batch of epoch 2 opens
    O.put("tasks", { id: "e2", title: "under epoch 2" }); await O.sync();
    await A.sync(); assert.strictEqual(A.Store.get("tasks", "e2").title, "under epoch 2");
    // with the signed wrap withheld too, only the server's wrap is left: it is never used (no key for epoch 2)
    const h2 = E2E.create({ spaceId: O.spaceId, memberId: A.memberId, node: A.crdt.node, identity: A.ident, meta: { get: (k, d) => (k === "genesis" ? O.em.genesis : d), set: () => {} }, api: async (m, p, b) => { const j = await A.api(m, p, b); if (/keys\/mine$/.test(p)) j.wraps = { 2: swapped }; if (/\/roster$/.test(p)) j.ops = j.ops.filter(op => op.op.type !== "rotate"); return j; }, Sync: TS, Roster: R });
    await h2.refresh(true); assert.strictEqual(h2.hasKey(2), false, "a wrap the roster does not hold is not opened");
  } finally { await srv.close(); }
});

ok("E2E-05 removal: remove + rotate; the removed member cannot open epoch 2, and its token is refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B]);
    await O.e2e.remove((await B.ident.get()).kid);
    assert.strictEqual(O.e2e.epoch(), 2);
    const rot = O.e2e.roster(); assert.strictEqual(rot.wrapFor((await B.ident.get()).kid, 2), null, "no epoch-2 wrap for the removed member");
    O.put("tasks", { id: "after", title: "Written after the removal" }); const r = await O.sync(); assert.strictEqual(r.pushed, 1);
    // the server (or a copy) hands B the epoch-2 batch: B has no key for it
    let after = null; A.hook = json => { const b = (json.batches || []).find(x => x.epoch === 2); if (b) after = clone(b); };
    await A.sync(); A.hook = null; assert.ok(after, "A received an epoch-2 batch"); assert.strictEqual(A.Store.get("tasks", "after").title, "Written after the removal");
    assert.strictEqual(B.e2e.hasKey(2), false);
    const bro = B.e2e.roster(); // B's last roster (before its token went)
    await rejects(B.e2e.channel.open(after, { roster: bro, expect: 0 }), "needs_key", "an epoch-2 batch handed to the removed member");
    let e = null; try { await B.e2e.refresh(true); } catch (x) { e = x; } assert.strictEqual(e && e.status, 401, "the removed member's token is refused");
    await settle([O, A]); same([O, A], "the others converge under epoch 2");
  } finally { await srv.close(); }
});

ok("E2E-06 cutoff: a batch the removed member seals after its cutoff (old key) is refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B]);
    B.edit("tasks", "base", t => { t.notes = "B before"; }); await B.sync();
    await settle([O, A]);
    await O.e2e.remove((await B.ident.get()).kid); await A.e2e.refresh(true);
    const bk = (await B.ident.get()).kid; assert.strictEqual(A.e2e.roster().cutoffFor(B.crdt.node), 1, "the cutoff is the batch the owner had");
    // B (removed, still holding epoch 1) seals its next batch; a colluding server hands it to A
    const late = await B.e2e.channel.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "base", rec: Object.assign(clone(B.Store.get("tasks", "base")), { title: "late", updatedAt: Date.now() + 5000 }) }] }), { node: B.crdt.node, vector: {}, epoch: 1 }, await B.ident.signer());
    assert.strictEqual(late.seq, 2); assert.strictEqual(late.kid, bk);
    A.hook = json => { json.batches = [late].concat(json.batches || []); return json; };
    await A.engine().sync(); // the batch is skipped (content dropped, position taken): the space's sync goes on
    assert.deepStrictEqual(A.codec.skipped.map(x => [x.code, x.seq]), [["cutoff", 2]], "refused for its cutoff");
    A.hook = null; assert.notStrictEqual(A.Store.get("tasks", "base").title, "late");
    O.put("tasks", { id: "next", title: "next" }); await O.sync(); await A.sync(); assert.ok(A.Store.get("tasks", "next"), "and later batches still arrive");
  } finally { await srv.close(); }
});

ok("E2E-07 comments: a commenter's sealed op is applied by all; forged field changes, others' comments, its batches and replays are not", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const Cm = await join(O, "Cy", "commenter");
    O.put("tasks", { id: "t1", title: "Plan", comments: [{ id: "c-own", text: "owner's", at: 1, by: O.memberId, kid: (await O.ident.get()).kid }] }); await settle([O, A, Cm]);
    assert.strictEqual(Cm.Store.get("tasks", "t1").title, "Plan", "the commenter reads");
    const view = await O.api("GET", `/v1/spaces/${O.spaceId}`); const kidMap = kid => { const m = view.members.find(x => x.kid === kid); return m ? m.id : null; };
    await Cm.e2e.postComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c1", text: "Looks good", at: Date.now() } });
    // forged: a title in the op (only comments are ever touched), someone else's comment, a comment under another member's id
    await Cm.e2e.postComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c-own", text: "hijacked", at: Date.now() } });
    await Cm.e2e.postComment({ coll: "tasks", id: "t1", op: "del", item: { id: "c-own" } });
    const raw = await Cm.e2e.sealComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c2", text: "as Ann" } }); // by = Cy
    void raw;
    const applyAll = async D => { const list = await D.e2e.pullComments(kidMap); for (const o of list) { const rec = D.Store.get(o.coll, o.id); const next = D.e2e.applyComment(rec, o); if (next) D.Store.put(o.coll, Object.assign({}, rec, { comments: next })); } return list; };
    const got = await applyAll(A);
    assert.strictEqual(got.length, 3, "three ops open (validly signed by a commenter)");
    const cs = A.Store.get("tasks", "t1").comments;
    assert.deepStrictEqual(cs.map(c => [c.id, c.text]), [["c-own", "owner's"], ["c1", "Looks good"]], "only the commenter's own new comment is applied");
    assert.strictEqual(A.Store.get("tasks", "t1").title, "Plan");
    // a forged by: the item names another member's id
    const evilBy = await Cm.e2e.openComment({ n: 99, env: await (async () => { const e = await Cm.e2e.sealComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c3", text: "x" } }); return e; })() }, kid => (kid === (view.members.find(m => m.id === Cm.memberId) || {}).kid ? A.memberId : null));
    assert.deepStrictEqual(evilBy, { refused: "not_own" }, "a comment shown under another member's name is refused");
    // a replayed op (the same counter again)
    const log = await A.api("GET", `/v1/spaces/${O.spaceId}/comments?since=0`);
    const again = await A.e2e.openComment(log.ops[0], kidMap); assert.deepStrictEqual(again, { refused: "replay" });
    // the commenter's own sealed batch (it holds the key): the server refuses it; a colluding server's delivery is refused by members
    const cb = await Cm.e2e.channel.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "t1", rec: Object.assign(clone(Cm.Store.get("tasks", "t1")), { title: "Commenter's title", updatedAt: Date.now() + 9000 }) }] }), { node: Cm.crdt.node, vector: {} }, await Cm.ident.signer());
    const pr = await srv.call("POST", "/v1/delta", { v: 1, enc: true, node: Cm.crdt.node, batch: cb }, Cm.token); assert.strictEqual(pr.status, 403, "the server refuses a commenter's batch");
    A.hook = json => { json.batches = [cb].concat(json.batches || []); return json; };
    await A.engine().sync(); assert.deepStrictEqual(A.codec.skipped.map(x => x.code), ["not_editor"], "a commenter's batch handed over by the server is not applied");
    A.hook = null; assert.strictEqual(A.Store.get("tasks", "t1").title, "Plan");
    await A.sync(); await settle([O, A, Cm]);
    assert.deepStrictEqual(O.Store.get("tasks", "t1").comments.map(c => c.id), ["c-own", "c1"], "the comment reached the others through A's batch");
    assert.strictEqual(O.Store.get("tasks", "t1").title, "Plan");
  } finally { await srv.close(); }
});

ok("E2E-08 link invites: the joiner opens the link's key, proves it, reads at once; an admin's device adds it", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); O.put("tasks", { id: "base", title: "Shared base" }); await O.sync();
    const w = await O.e2e.linkWrap({ role: "editor" });
    const inv = await invite(O, "editor", "link", { keyWrap: w.keyWrap });
    // the joiner: preview (names the wrap, never hands it out) → proof with k_inv from the link fragment → join (brings
    // the wrap, uses the invite) → open it. Regression: the preview gave the wrap away without using the invite.
    const L = device(srv, "Lee", { role: "editor" }); const me = await L.ident.get();
    const pv = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, preview: true });
    assert.strictEqual(pv.json.keyWrap, undefined, "the preview hands out no key wrap"); assert.strictEqual(pv.json.e2e, true);
    assert.deepStrictEqual(pv.json.wrap, { epoch: 1, role: "editor", tag: w.tag });
    assert.ok(!JSON.stringify(pv.json).includes(w.keyWrap.split(".")[4]), "nor its ciphertext anywhere");
    // the inviting device keeps the proof key, not the link's key
    const rec = O.em.invites[w.tag]; assert.strictEqual(rec.kinv, undefined); assert.ok(/^[A-Za-z0-9_-]{43}$/.test(rec.pk)); assert.notStrictEqual(rec.pk, w.kinv);
    L.attach(O.spaceId, null, null, O.em.genesis);
    await rejects(E2E.openInviteWrap(O.spaceId, w.keyWrap, Buffer.from(new Uint8Array(32)).toString("base64url")), "bad_wrap", "a wrong k_inv");
    const proof = await E2E.joinProof(O.spaceId, pv.json.wrap.epoch, await E2E.proofKey(w.kinv), me.kid, pv.json.wrap.tag, pv.json.wrap.role);
    const j = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, name: "Lee", node: L.crdt.node, signPub: me.signPub, dhPub: me.dhPub, proof });
    assert.strictEqual(j.status, 201, j.text); assert.strictEqual(j.json.status, "active"); assert.strictEqual(j.json.keyWrap, w.keyWrap, "the join brings the wrap");
    await rejects(L.e2e.takeInvite(j.json.keyWrap, w.kinv, "editor", { epoch: 1, tag: "A".repeat(22) }), "bad_wrap", "another wrap than the preview named");
    const t = await L.e2e.takeInvite(j.json.keyWrap, w.kinv, "editor", pv.json.wrap); assert.strictEqual(t.proof, proof);
    assert.strictEqual((await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, preview: true })).status, 410, "used once: no more previews");
    L.attach(O.spaceId, j.json.memberId, j.json.token, O.em.genesis); L.em.selfWraps = Object.assign({}, L.em.selfWraps);
    L.role = "viewer"; await L.sync(); L.role = "editor"; // reads before it is in the roster (read-only until then)
    assert.strictEqual(L.Store.get("tasks", "base").title, "Shared base");
    const done = await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`));
    assert.deepStrictEqual(done, [{ add: me.kid, role: "editor" }], "the owner's device adds the proven link member");
    L.put("tasks", { id: "lee1", title: "From Lee" }); await L.sync();
    await O.sync(); assert.strictEqual(O.Store.get("tasks", "lee1").title, "From Lee");
  } finally { await srv.close(); }
});

ok("E2E-08b the app's join by link: preview names the wrap, the join brings it, a swapped wrap is refused; a device's old invite record (the link key) becomes the proof key", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); O.put("tasks", { id: "base", title: "base" }); await O.sync();
    // the app layer (js/spaces/spaces.js hands these in), on a device of its own
    const mk = name => {
      const L = device(srv, name, { role: "editor" }); const store = {};
      const meta = { get: (k, d) => (k in store ? store[k] : d), set: (k, v) => { store[k] = v; } };
      let tamper = null;
      const call = async (host, m, p, o) => { const r = await srv.call(m, p, o.body); if (r.status >= 400) throw Object.assign(new Error(r.text), { status: r.status }); return tamper ? tamper(r.json, o.body) : r.json; };
      const app = E2E.app({ meta: () => meta, plain: x => !!x && typeof x === "object" && !Array.isArray(x), own: (o, k) => Object.prototype.hasOwnProperty.call(o, k), call, httpErr: (st, body) => Object.assign(new Error("http " + st), { status: st, body }), Identity: L.ident, Sync: TS, Roster: R });
      return { L, app, store, meta, setTamper: f => { tamper = f; } };
    };
    const link = async role => { const w = await O.e2e.linkWrap({ role }); const inv = await invite(O, role, "link", { keyWrap: w.keyWrap }); O.e2e.linkMade(w.tag, inv.inviteId); return { w, j: { host: "h", spaceId: O.spaceId, secret: inv.secret, genesis: O.em.genesis, kinv: w.kinv } }; };
    // the good path
    const a = mk("Lee"); const me = await a.L.ident.get(); const l1 = await link("editor");
    const extra = await a.app.join("ws1", l1.j, a.L.crdt.node);
    assert.ok(/^p3\.1\./.test(extra.proof)); assert.strictEqual(extra.signPub, me.signPub);
    assert.strictEqual((a.store["ws:ws1:e2e"] || {}).selfWraps, undefined, "no key before the join");
    const r = await srv.call("POST", "/v1/join", Object.assign({ spaceId: O.spaceId, secret: l1.j.secret, name: "Lee", node: a.L.crdt.node }, extra));
    assert.strictEqual(r.status, 201, r.text);
    await a.app.joined("ws1", l1.j, a.L.crdt.node, r.json);
    assert.ok(a.store["ws:ws1:e2e"].selfWraps[1], "the key came with the join and is kept");
    await a.app.joined("ws1", l1.j, a.L.crdt.node, r.json); // nothing pending: a no-op
    // the owner's device, holding a record from before (the link key itself), turns it into the proof key and lets Lee in
    const inv0 = O.em.invites; O.em.invites = Object.assign({}, inv0, { [l1.w.tag]: Object.assign({}, inv0[l1.w.tag], { kinv: l1.w.kinv, pk: undefined }) });
    const done = await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`));
    assert.deepStrictEqual(done.filter(d => d.add), [{ add: me.kid, role: "editor" }]);
    assert.strictEqual(O.em.invites[l1.w.tag].kinv, undefined); assert.ok(/^[A-Za-z0-9_-]{43}$/.test(O.em.invites[l1.w.tag].pk));
    // a server that states another role than the wrap it names, and one that brings another wrap than it named
    const b = mk("Mo"); const l2 = await link("viewer");
    b.setTamper((json, body) => (body.preview ? Object.assign({}, json, { role: "admin" }) : json));
    await rejects(b.app.join("ws2", l2.j, b.L.crdt.node), "bad_wrap", "role and wrap disagree");
    b.setTamper(null);
    const extra2 = await b.app.join("ws2", l2.j, b.L.crdt.node);
    const r2 = await srv.call("POST", "/v1/join", Object.assign({ spaceId: O.spaceId, secret: l2.j.secret, name: "Mo", node: b.L.crdt.node }, extra2));
    assert.strictEqual(r2.status, 201, r2.text);
    const other = await O.e2e.linkWrap({ role: "viewer" });
    await rejects(b.app.joined("ws2", l2.j, b.L.crdt.node, Object.assign({}, r2.json, { keyWrap: other.keyWrap })), "bad_wrap", "another wrap than the preview named");
    assert.strictEqual((b.store["ws:ws2:e2e"] || {}).selfWraps, undefined, "nothing is kept from it");
    // a server from before the change hands the wrap to the preview: the old order still works
    const c = mk("Nia"); const l3 = await link("viewer");
    c.setTamper((json, body) => { if (!body.preview) return json; const o = Object.assign({}, json, { keyWrap: l3.w.keyWrap }); delete o.wrap; return o; });
    const extra3 = await c.app.join("ws3", l3.j, c.L.crdt.node);
    assert.ok(/^p3\./.test(extra3.proof)); assert.ok(c.store["ws:ws3:e2e"].selfWraps[1]);
  } finally { await srv.close(); }
});

ok("E2E-09 sealed live messages: round trip; replay, stale, unsigned or viewer ops, tampering refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const V = await join(O, "Vi", "viewer");
    await O.e2e.refresh(true); await A.e2e.refresh(true); await V.e2e.refresh(true);
    const op = { kind: "op", rec: { coll: "pages", id: "p1" }, field: "body", seg: 0, block: "o1", base: "abc", q: 1, ops: [{ u: "AAEBAQAB" }] };
    const s = await O.e2e.sealLive(op, "t1"); assert.strictEqual(s.w, true); assert.ok(s.sig);
    assert.ok(!JSON.stringify(s).includes("pages"), "nothing readable");
    const ev = Object.assign({ member: O.memberId, name: "Olive", at: Date.now() }, s);
    const got = await A.e2e.openLive(ev); assert.strictEqual(got.kind, "op"); assert.deepStrictEqual(got.ops, op.ops); assert.strictEqual(got.member, O.memberId);
    assert.strictEqual(await A.e2e.openLive(ev), null, "a replay");
    const cur = await V.e2e.sealLive({ kind: "cursor", rec: { coll: "pages", id: "p1" }, field: "body", seg: 0, a: null, h: null }, "t2"); assert.strictEqual(cur.w, false, "cursors are not editing messages"); assert.ok(!cur.sig);
    assert.strictEqual((await A.e2e.openLive(Object.assign({ member: V.memberId }, cur))).kind, "cursor", "a viewer's cursor is taken");
    const vop = await V.e2e.sealLive(op, "t2"); assert.strictEqual(await A.e2e.openLive(Object.assign({ member: V.memberId }, vop)), null, "a viewer's op");
    const uns = Object.assign({}, await O.e2e.sealLive(op, "t3")); delete uns.sig; assert.strictEqual(await A.e2e.openLive(uns), null, "an unsigned op");
    const flip = await O.e2e.sealLive({ kind: "presence", view: "app", rec: null }, "t4"); const x = Buffer.from(flip.data, "base64"); x[3] ^= 1;
    assert.strictEqual(await A.e2e.openLive(Object.assign({}, flip, { data: x.toString("base64") })), null, "tampered");
    const old = E2E.create({ spaceId: O.spaceId, memberId: O.memberId, node: O.crdt.node, identity: O.ident, api: O.api, meta: { get: (k, d) => (k === "genesis" ? O.em.genesis : d), set: () => {} }, now: () => Date.now() - 31000, Sync: TS, Roster: R });
    await old.refresh(true);
    assert.strictEqual(await A.e2e.openLive(await old.sealLive({ kind: "presence", view: "app" }, "t5")), null, "older than 30 s");
    const pres = await O.e2e.sealLive({ kind: "presence", view: "app", rec: null }, "t6"); assert.strictEqual((await V.e2e.openLive(pres)).kind, "presence");
  } finally { await srv.close(); }
});

ok("E2E-10 snapshots: rollback and a removed writer's snapshot refused; viewers sync read-only", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const V = await join(O, "Vi", "viewer");
    const data = () => fs.readFileSync(path.join(nsDir(srv, O.spaceId), "data.json"), "utf8");
    const compact = async D => { D.hook = json => Object.assign(json, { compact: true }); await D.engine().sync(); D.hook = null; };
    O.put("tasks", { id: "v1", title: "one" }); await O.sync();
    const first = JSON.parse(data()); assert.strictEqual(first.kid, (await O.ident.get()).kid);
    await V.sync(); assert.strictEqual(V.Store.get("tasks", "v1").title, "one", "a viewer reads through the sealed snapshot");
    O.put("tasks", { id: "v2", title: "two" }); await O.sync();
    await V.sync(); assert.strictEqual(V.Store.get("tasks", "v2").title, "two", "and through batches");
    await compact(O); assert.notStrictEqual(JSON.parse(data()).iv, first.iv, "the owner wrote a newer snapshot");
    V.m.deltaSync = undefined; await V.sync(); // V reads the owner's newer snapshot
    V.snapHook = () => first; V.m.deltaSync = undefined;
    await rejects(V.sync(), "rollback", "the older snapshot of a writer whose newer one was seen");
    V.snapHook = null;
    // a viewer never writes
    const before = data(); V.m.deltaSync = undefined; await V.sync(); await V.sync(); assert.strictEqual(data(), before, "a viewer's syncs leave the server's copy alone");
    // a snapshot whose writer has since been removed is not used
    await A.sync(); A.put("tasks", { id: "a1", title: "from A" }); await A.sync(); await compact(A);
    const asnap = JSON.parse(data()); assert.strictEqual(asnap.kid, (await A.ident.get()).kid, "A wrote the latest snapshot");
    await O.sync(); // the owner reads the latest (A's snapshot) before removing A
    await O.e2e.remove((await A.ident.get()).kid);
    const W = await join(O, "Wy", "viewer");
    W.snapHook = () => asnap; // a server serving the removed member's snapshot
    await rejects(W.sync(), "snap_signer", "the removed writer's snapshot");
    W.snapHook = null; W.m.deltaSync = undefined;
    // the owner's device, handed that snapshot, seals its own copy in its place
    O.snapHook = () => asnap; await compact(O); O.snapHook = null;
    assert.strictEqual(JSON.parse(data()).kid, (await O.ident.get()).kid, "re-sealed by the owner");
    await W.sync(); assert.strictEqual(W.Store.get("tasks", "a1").title, "from A", "what A wrote while a member is kept");
  } finally { await srv.close(); }
});

ok("E2E-11 as classic scripts in a page (libraries not on globalThis, no require) the codec has step P5's HAVE functions", async () => {
  const vm = require("vm");
  const ctx = vm.createContext({ crypto: require("crypto").webcrypto, TextEncoder, TextDecoder, console });
  // js/spaces/spaces.js E2E_LIBS, after the start-up scripts lib/crdt-fields.js and lib/sync-merge.js
  for (const f of ["lib/crdt-fields.js", "lib/sync-merge.js", "lib/bytes.js", "lib/roster.js", "js/spaces/identity.js", "lib/peer-proto.js", "lib/gc-mark.js", "js/spaces/spaces-e2e.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
  vm.runInContext("const TrellisSync = { Keyring: () => ({ channel: () => ({}) }) };", ctx); // (js/sync/sync.js, a start-up script, needs a whole page)
  const got = JSON.parse(vm.runInContext(`(() => {
    const onGlobal = ["TrellisGcMark", "TrellisPeerProto", "TrellisSyncMerge", "TrellisRoster", "TrellisIdentity"].filter(k => k in globalThis);
    const meta = new Map();
    // (Sync and Roster handed in, as js/spaces/spaces-e2e.js app() does: the handle looks the step P5 libraries up itself)
    const h = TrellisSpacesE2E.create({ spaceId: "s1", memberId: "m1", node: "n1", identity: TrellisIdentity, api: () => Promise.reject(new Error("no network")), meta: { get: (k, d) => (meta.has(k) ? meta.get(k) : d), set: (k, v) => meta.set(k, v) }, role: () => "editor", Sync: TrellisSync, Roster: TrellisRoster });
    const c = h.codec();
    return JSON.stringify({ onGlobal, mod: typeof module, req: typeof require, have: typeof c.have, takeHaves: typeof c.takeHaves, filter: c.gcFilter({ tasks: {} }, { tasks: {} }) !== undefined });
  })()`, ctx, { filename: "e2e-11" }));
  assert.deepStrictEqual(got.onGlobal, [], "the libraries are not properties of the page's globalThis");
  assert.deepStrictEqual([got.mod, got.req], ["undefined", "undefined"], "no module, no require (a page)");
  assert.strictEqual(got.have, "function", "the codec signs this device's HAVE (lib/gc-mark.js and lib/peer-proto.js found)");
  assert.strictEqual(got.takeHaves, "function", "and takes the other members' statements");
  assert.ok(got.filter, "gcFilter answers");
});

(async () => {
  if (!has) { return skip("spaces-e2e.test.js", "no server/ checkout"); }
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`spaces-e2e.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
