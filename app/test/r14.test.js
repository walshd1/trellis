/* Red team R14 (the R13 fixes): each case is the red team's attack, which must fail (redteam/r14 PoCs).
     R14-01 a removed P2P admin device's counter-removals on old parents never take over: mutually concurrent removals
            both apply, a removed key's other removals are revoked; a key it lets in concurrently cannot remove its remover
     R14-02 a revocation caused by an op that is itself revoked goes away (the removed device's op no longer un-removes
            another device)
     R14-03 the revocation rounds are bounded: a removal cascade settles in a few rounds; a roster that does not settle is
            refused (state.diverged; addSettled keeps its ops out)
     R14-11 a roster written at 089888a (HLC = the signer's skewed wall clock) keeps its members
   (roster property cases: app/test/roster.test.js RO-16/18)
   Run: node app/test/r14.test.js [prefix] */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const assert = require("node:assert");
const R = require("../lib/roster.js");
const I = require("../js/spaces/identity.js");
const H = require("../lib/hlc.js");

const tests = []; let n = 0;
const T = (name, fn) => tests.push([name, fn]);
const T0 = Date.UTC(2026, 10, 20, 9, 0); const hlc = (ms, node = "a1") => H.encode(T0 + ms, 0, node);
async function key() { const id = I.create({ store: I.memoryStore() }); const p = await id.get(); return { kid: p.kid, signPub: p.signPub, dhPub: p.dhPub, signer: await id.signer() }; }
const sign = (k, f) => R.signOp(Object.assign({ by: k.kid }, f), k.signer);
const addOp = (k, role, extra = {}) => Object.assign({ type: "add", kid: k.kid, signPub: k.signPub, dhPub: k.dhPub, role }, extra);
const rm = kid => ({ type: "remove", kid, cutoff: {} });
const perms = async (ch, ops, want) => { for (let i = 0; i < 6; i++) { const sh = ops.slice().sort(() => Math.random() - 0.5); assert.strictEqual((await R.build(ch, sh)).digest(), want, "every order of the ops gives one roster"); } };

T("R14-01 a removed P2P admin's removals of its remover and of another admin on old parents: no takeover; the other admin stays, and the group's admin key (genesis) is removed by no other key (R15 info)", async () => {
  const [p, q, d] = [await key(), await key(), await key()]; const ch = "p2p:r14a";
  const g = await sign(p, { ch, at: hlc(0), op: { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p", nodes: ["pn"] } });
  const aq = await sign(p, { ch, parents: [g.id], at: hlc(1), op: addOp(q, "admin", { nodes: ["qn"] }) });
  const ad = await sign(p, { ch, parents: [aq.id], at: hlc(2), op: addOp(d, "admin", { nodes: ["dn"] }) });
  const rmD = await sign(p, { ch, parents: [ad.id], at: hlc(100000), op: rm(d.kid) });
  const rot = await sign(p, { ch, parents: [rmD.id], at: hlc(100001), op: { type: "rotate", epoch: 2, wraps: { [p.kid]: "w1.a.b.c", [q.kid]: "w1.a.b.d" } } });
  const at1 = R.atAfter(hlc(2, "d"), [ad.at]);
  const rmP = await sign(d, { ch, parents: [ad.id], at: at1, op: rm(p.kid) });
  const rmQ = await sign(d, { ch, parents: [rmP.id], at: R.atAfter(at1, [rmP.at]), op: rm(q.kid) });
  const rot2 = await sign(d, { ch, parents: [rmQ.id, rot.id], at: R.atAfter(hlc(100002, "d"), [rmQ.at, rot.at]), op: { type: "rotate", epoch: 2, wraps: { [d.kid]: "w1.d.d.d" } } });
  const all = [g, aq, ad, rmD, rot, rmP, rmQ, rot2];
  const st = await R.build(ch, all);
  assert.strictEqual(st.isActive(d.kid), false, "the removed device stays removed");
  assert.strictEqual(st.isActive(q.kid), true, "the other admin stays (the removed device's removal of it is revoked)");
  // R15 (info): the counter-removal of the group's admin key (the genesis admin, like a space's owner) is refused, so the
  // admin's own rotation stands (at R14 both removals of each other applied and the admin key was locked out)
  assert.strictEqual(st.isActive(p.kid), true, "the genesis admin key is removed by no other key");
  assert.strictEqual(st.ignored.get(rmP.id), "permission"); assert.strictEqual(st.ignored.get(rmQ.id), "revoked"); assert.ok(st.applied.has(rmD.id) && st.applied.has(rot.id));
  assert.strictEqual(st.epoch, 2); assert.strictEqual(st.wrapFor(q.kid, 2), "w1.a.b.d");
  assert.strictEqual(st.wrapFor(d.kid, 2), null); assert.strictEqual(st.diverged, false);
  await perms(ch, all, st.digest());
  // the remaining admin rotates and goes on alone
  const rot3 = await sign(q, { ch, parents: [rot2.id], at: hlc(200000, "q"), op: { type: "rotate", epoch: st.epoch + 1, wraps: { [q.kid]: "w1.q.q.q", [d.kid]: "w1.x.x.x" } } });
  const s3 = await R.build(ch, all.concat([rot3])); assert.strictEqual(s3.wrapFor(q.kid), "w1.q.q.q"); assert.strictEqual(s3.wrapFor(d.kid), null);
});

T("R14-01b a key a removed admin lets in concurrently with its removal (on old parents) cannot remove the remover, nor demote it (space and P2P)", async () => {
  for (const kind of ["p2p", "space"]) {
    const [p, a, b, q] = [await key(), await key(), await key(), await key()]; const ch = kind + ":r14m";
    const role = kind === "p2p" ? "admin" : "admin";
    const g = await sign(p, { ch, at: hlc(0), op: { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind } });
    const aA = await sign(p, { ch, parents: [g.id], at: hlc(1), op: addOp(a, role) });
    const aQ = await sign(p, { ch, parents: [aA.id], at: hlc(2), op: addOp(q, kind === "p2p" ? "admin" : "editor") });
    const rmA = await sign(p, { ch, parents: [aQ.id], at: hlc(50000), op: rm(a.kid) });
    // A, removed, lets in B on its own add (old parents), and B removes (or demotes) P and Q
    const aB = await sign(a, { ch, parents: [aQ.id], at: hlc(3, "a"), op: addOp(b, kind === "p2p" ? "admin" : "editor") });
    const bad = kind === "p2p"
      ? [await sign(b, { ch, parents: [aB.id], at: hlc(4, "b"), op: rm(p.kid) }), await sign(b, { ch, parents: [aB.id], at: hlc(5, "b"), op: { type: "role", kid: p.kid, role: "device" } })]
      : [await sign(a, { ch, parents: [aB.id], at: hlc(4, "a"), op: { type: "role", kid: b.kid, role: "admin" } })];
    if (kind === "space") bad.push(await sign(b, { ch, parents: [bad[0].id], at: hlc(5, "b"), op: rm(q.kid) }));
    const all = [g, aA, aQ, rmA, aB].concat(bad);
    const st = await R.build(ch, all);
    assert.strictEqual(st.isActive(a.kid), false, kind + ": the removed admin stays removed");
    assert.strictEqual(st.member(b.kid), null, kind + ": the key it let in is not a member");
    assert.strictEqual(st.role(p.kid), kind === "space" ? "owner" : "admin", kind + ": the remover keeps its role");
    assert.strictEqual(st.isActive(q.kid), true, kind + ": nobody else removed");
    await perms(ch, all, st.digest());
  }
});

T("R14-02 a revocation caused by a removal that is itself revoked goes away: the removed device's removal of an admin no longer un-removes another device", async () => {
  const [p, q, d, d2] = [await key(), await key(), await key(), await key()]; const ch = "p2p:r14b";
  const g = await sign(p, { ch, at: hlc(0), op: { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p" } });
  const aq = await sign(p, { ch, parents: [g.id], at: hlc(1), op: addOp(q, "admin") });
  const ad = await sign(p, { ch, parents: [aq.id], at: hlc(2), op: addOp(d, "admin") });
  const ad2 = await sign(p, { ch, parents: [ad.id], at: hlc(3), op: addOp(d2, "admin") });
  const qRm = await sign(q, { ch, parents: [ad2.id], at: hlc(5000), op: rm(d2.kid) });
  const pRm = await sign(p, { ch, parents: [qRm.id], at: hlc(9000), op: rm(d.kid) });
  const x = await sign(d, { ch, parents: [ad2.id], at: hlc(7000, "d"), op: rm(q.kid) });
  const st = await R.build(ch, [g, aq, ad, ad2, qRm, pRm, x]);
  assert.strictEqual(st.ignored.get(x.id), "revoked"); assert.ok(st.applied.has(qRm.id), "Q's removal of D2 stands");
  assert.strictEqual(st.isActive(d2.kid), false); assert.strictEqual(st.isActive(q.kid), true); assert.strictEqual(st.isActive(d.kid), false);
  const wraps = {}; for (const m of st.members.values()) if (m.status === "active") wraps[m.kid] = "w1.k." + m.kid.slice(0, 4) + ".x";
  assert.strictEqual(wraps[d2.kid], undefined, "the next rotation does not wrap to D2");
  await perms(ch, [g, aq, ad, ad2, qRm, pRm, x], st.digest());
});

T("R14-03 a removal cascade by one admin device (the red team's chain, 364 ops) settles in a few rounds", async () => {
  const nn = 120; const M = await key(); const ch = "p2p:r14c"; const S = []; for (let i = 0; i <= nn + 1; i++) S.push(await key());
  const ops = []; const g = await sign(M, { ch, at: hlc(0), op: { type: "genesis", admin: M.kid, signPub: M.signPub, dhPub: M.dhPub, name: "", kind: "p2p" } }); ops.push(g);
  let head = g, t = 1;
  for (let i = 1; i <= nn + 1; i++) { head = await sign(M, { ch, parents: [head.id], at: hlc(t++), op: addOp(S[i], "admin") }); ops.push(head); }
  const base = head; let prev = base;
  for (let i = nn; i >= 1; i--) { const z = await sign(S[i], { ch, parents: [prev.id], at: hlc(t++), op: rm(S[i + 1].kid) }); ops.push(z); prev = z; }
  for (let i = 0; i <= nn; i++) ops.push(await sign(M, { ch, parents: [base.id], at: hlc(100000 + i), op: rm(S[i + 1].kid) }));
  const t0 = Date.now(); const st = await R.build(ch, ops); const ms = Date.now() - t0;
  assert.ok(st.rounds <= 4, `rounds ${st.rounds}`); assert.strictEqual(st.diverged, false);
  for (let i = 1; i <= nn + 1; i++) assert.strictEqual(st.isActive(S[i].kid), false);
  assert.ok(ms < 5000, `build ${ms} ms`);
  assert.strictEqual(R.LIMITS.MAX_ROUNDS, 16);
});

T("R14-03b removals in a ring (A removes C, C removes E, E removes A, concurrently) all apply, like a mutual pair", async () => {
  const [p, a, c, e] = [await key(), await key(), await key(), await key()]; const ch = "p2p:r14r";
  const g = await sign(p, { ch, at: hlc(0), op: { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p" } });
  const aA = await sign(p, { ch, parents: [g.id], at: hlc(1), op: addOp(a, "admin") });
  const aC = await sign(p, { ch, parents: [aA.id], at: hlc(2), op: addOp(c, "admin") });
  const aE = await sign(p, { ch, parents: [aC.id], at: hlc(3), op: addOp(e, "admin") });
  const r1 = await sign(a, { ch, parents: [aE.id], at: hlc(10, "a"), op: rm(c.kid) });
  const r2 = await sign(c, { ch, parents: [aE.id], at: hlc(11, "c"), op: rm(e.kid) });
  const r3 = await sign(e, { ch, parents: [aE.id], at: hlc(12, "e"), op: rm(a.kid) });
  const ring = [g, aA, aC, aE, r1, r2, r3]; const st = await R.build(ch, ring);
  for (const k of [a, c, e]) assert.strictEqual(st.isActive(k.kid), false, "every removal of the ring applies"); assert.strictEqual(st.isActive(p.kid), true); assert.strictEqual(st.diverged, false);
  await perms(ch, ring, st.digest());
});

T("R14-03c a roster whose revocations do not settle is refused: state.diverged; addSettled takes none of the ops that would make it so", async () => {
  // P2P admins Z, Q, A, C. Z removes A and Q removes C, concurrently with A letting in B and C letting in E (on old
  // parents); B removes Q and E removes Z. B stands only if A's add of it does, which stands only if Z's removal of A
  // does not, which stands only if E's removal of Z does not, … around an odd cycle of conditions: no outcome is consistent
  // (R15 info: Z, not the genesis admin P, which no other key removes any more)
  const [p, q, a, c, b, e, z] = [await key(), await key(), await key(), await key(), await key(), await key(), await key()]; const ch = "p2p:r14d";
  const g = await sign(p, { ch, at: hlc(0), op: { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p" } });
  const aZ = await sign(p, { ch, parents: [g.id], at: hlc(1), op: addOp(z, "admin") });
  const aQ = await sign(p, { ch, parents: [aZ.id], at: hlc(1), op: addOp(q, "admin") });
  const aA = await sign(p, { ch, parents: [aQ.id], at: hlc(2), op: addOp(a, "admin") });
  const aC = await sign(p, { ch, parents: [aA.id], at: hlc(3), op: addOp(c, "admin") });
  const rmA = await sign(z, { ch, parents: [aC.id], at: hlc(100, "z"), op: rm(a.kid) });
  const rmC = await sign(q, { ch, parents: [aC.id], at: hlc(101, "q"), op: rm(c.kid) });
  const a1 = await sign(a, { ch, parents: [aC.id], at: hlc(10, "a"), op: addOp(b, "admin") });
  const c1 = await sign(c, { ch, parents: [aC.id], at: hlc(11, "c"), op: addOp(e, "admin") });
  const b1 = await sign(b, { ch, parents: [a1.id], at: hlc(20, "b"), op: rm(q.kid) });
  const e1 = await sign(e, { ch, parents: [c1.id], at: hlc(21, "e"), op: rm(z.kid) });
  const all = [g, aZ, aQ, aA, aC, rmA, rmC, a1, c1, b1, e1];
  const st = await R.build(ch, all);
  assert.strictEqual(st.diverged, true, "refused"); assert.strictEqual(st.rounds, R.LIMITS.MAX_ROUNDS);
  await perms(ch, all, st.digest());
  // a device (or the server) that holds the rest refuses to take the op that would leave it unsettled
  const inst = R.create(ch, { genesis: g.id }); await inst.add(all.slice(0, -1));
  assert.strictEqual((await inst.build()).diverged, false);
  const res = await inst.addSettled([e1]);
  assert.deepStrictEqual(res.added, []); assert.strictEqual(res.rejected[0].code, "diverges"); assert.strictEqual(inst.has(e1.id), false);
  const s2 = await inst.build(); assert.strictEqual(s2.diverged, false); assert.strictEqual(s2.isActive(p.kid), true);
});

T("R14-11 a roster written at 089888a (each op stamped with its signer's wall clock, an admin's clock 90 s slow) keeps its members", async () => {
  const [o, ad, e] = [await key(), await key(), await key()]; const ch = "space:r14legacy";
  const g = await sign(o, { ch, at: hlc(0, "own"), op: { type: "genesis", admin: o.kid, signPub: o.signPub, dhPub: o.dhPub, name: "", kind: "space", nodes: ["on"] } });
  const aA = await sign(o, { ch, parents: [g.id], at: hlc(60000, "own"), op: addOp(ad, "admin", { nodes: ["an"] }) });
  const aE = await sign(ad, { ch, parents: [aA.id], at: hlc(0, "adm"), op: addOp(e, "editor", { nodes: ["e1"], wrap: "w1.a.b.c" }) });
  const st = await R.build(ch, [g, aA, aE]);
  assert.strictEqual(st.role(e.kid), "editor"); assert.strictEqual(st.wrapFor(e.kid, 1), "w1.a.b.c"); assert.ok(st.applied.has(aE.id));
  // and it is ordered after its parent all the same: a back-dated op wins nothing (a removed admin's back-dated add is
  // still revoked by its removal, RO-17)
  assert.ok(st.order.indexOf(aE.id) > st.order.indexOf(aA.id));
  const rmA = await sign(o, { ch, parents: [aA.id], at: hlc(70000, "own"), op: rm(ad.kid) });
  const s2 = await R.build(ch, [g, aA, aE, rmA]); assert.strictEqual(s2.member(e.kid), null); assert.ok(["revoked", "signer"].includes(s2.ignored.get(aE.id)), s2.ignored.get(aE.id));
});

/* ---------- end-to-end encrypted spaces: the real sync server and member devices (app/test/fixtures/e2e-world.js) ---------- */
const W0 = require("./fixtures/e2e-world.js");
const E = (name, fn) => T(name, async () => { if (!W0.has) { return skip("r14.test.js " + name, "no server/ checkout"); } const srv = await W0.server(); try { await fn(srv); } finally { await srv.close(); } });
const errOf = async p => { try { await p; return null; } catch (e) { return e; } };
/** a member's modified client: its next batch is one it sealed itself, under any epoch, with any key. Red team R17-03: the
    server refuses an envelope under an epoch its roster has not reached, so a hostile server relays it to the devices `to`. */
async function pushBatch(D, epoch, to) {
  const chn = "space:" + D.spaceId;
  const ring = W0.TS.Keyring({ ch: { [chn]: JSON.parse(JSON.stringify(D.e2e.channel.state())) } }); const ch = ring.channel(chn); await ch.setKey(epoch, globalThis.crypto.getRandomValues(new Uint8Array(32)));
  const evil = await ch.seal(JSON.stringify({ recs: [] }), { node: D.crdt.node, vector: {}, epoch }, await D.ident.signer());
  D.e2e.channel.accepted(evil);
  for (const V of to) { V.inj = (V.inj || []).concat([evil]); V.hook = json => { const bs = V.e2e.channel.state().bseen || {}; json.batches = V.inj.filter(e => !(Number(bs[e.node]) >= e.seq)).concat(json.batches || []); return json; }; }
}

E("R14-04 one editor's batch naming a made-up epoch never stops the others writing; an admin's does (R17-03: members' claims never do); removing the editor, or a flag set before R14, clears it", async srv => {
  const { makeSpace, join, settle } = W0;
  const O = await makeSpace(srv); const Ev = await join(O, "Eve", "editor"); const A = await join(O, "Ann", "editor"); const Ad = await join(O, "Adam", "admin");
  O.put("tasks", { id: "t1", title: "plan" }); await settle([O, Ev, A, Ad]);
  await pushBatch(Ev, O.e2e.epoch() + 1, [O, A]);
  await errOf(O.sync()); await errOf(A.sync());
  assert.strictEqual(O.e2e.flags().newer, 0, "one editor's claim alone sets nothing that stops sealing"); assert.ok(O.e2e.flags().newerBy[(await Ev.ident.get()).kid], "the claim is kept, with its signer");
  O.put("tasks", { id: "t2", title: "owner's new task" }); const e3 = await errOf(O.sync());
  assert.notStrictEqual(e3 && e3.code, "stale_roster"); assert.strictEqual(O.codec.pendingBatch(), null, "the owner's batch went out");
  // the editor is removed: its claim goes, and everyone syncs cleanly
  await O.e2e.remove((await Ev.ident.get()).kid);
  assert.strictEqual(await errOf(O.sync()), null); await A.e2e.refresh(true); assert.strictEqual(await errOf(A.sync()), null);
  assert.deepStrictEqual(O.e2e.flags().newerBy, {});
  // a flag left by aeda5e0 (newer: 99, no claims) is dropped on the next read of the roster
  A.em.flags = { stale: [], newer: 99 }; await A.e2e.refresh(true); assert.strictEqual(A.e2e.flags().newer, 0);
  // an admin's batch under an epoch this device lacks does stop it (the R13-10 protection stays)
  await Ad.e2e.refresh(true); await pushBatch(Ad, O.e2e.epoch() + 1, [A]);
  await errOf(A.sync()); assert.strictEqual(A.e2e.flags().newer, A.e2e.epoch() + 1, "the roster's epoch + 1");
  A.put("tasks", { id: "t3", title: "Ann's" }); const e4 = await errOf(A.sync()); assert.strictEqual(e4 && e4.code, "stale_roster");
});

E("R14-08 a viewer (any member: it holds the space key) and a hostile server cannot mint a join proof for an admin link invite; the link's holder can", async srv => {
  const { makeSpace, join, settle, invite, device, E2E, R: RR, attacker } = W0;
  const O = await makeSpace(srv); const V = await join(O, "Vic", "viewer");
  O.put("tasks", { id: "base", title: "base" }); await settle([O, V]);
  const w = await O.e2e.linkWrap({ role: "admin" }); const inv = await invite(O, "admin", "link", { keyWrap: w.keyWrap }); O.e2e.linkMade(w.tag, inv.inviteId);
  const ops = (await V.api("GET", `/v1/spaces/${V.spaceId}/roster`)).ops; const vme = await V.ident.get();
  const stV = await RR.build("space:" + V.spaceId, ops, { genesis: V.em.genesis }); const ep = stV.epoch;
  const raw = await V.ident.unwrap(stV.wrapFor(vme.kid, ep), E2E.keyAad(V.spaceId, ep, vme.kid));
  // the viewer's proofs from the space key (the R13 format, and the new one keyed on K_s instead of the link key), each
  // for a fresh key the hostile server (which holds the invite secret) joins through the real join route
  const b64u = u => Buffer.from(u).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const p2Of = async (kid, tag) => {
    const base = await globalThis.crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveBits"]);
    const bits = await globalThis.crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode("trellis-join-v2") }, base, 256);
    const hk = await globalThis.crypto.subtle.importKey("raw", bits, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return "p2." + ep + "." + tag + "." + b64u(new Uint8Array(await globalThis.crypto.subtle.sign("HMAC", hk, new TextEncoder().encode(JSON.stringify([V.spaceId, ep, kid, tag, "admin"])))));
  };
  for (const make of [p2Of, async (kid, tag) => E2E.joinProof(V.spaceId, ep, await E2E.proofKey(raw), kid, tag, "admin")]) {
    const wi = await O.e2e.linkWrap({ role: "admin" }); const ii = await invite(O, "admin", "link", { keyWrap: wi.keyWrap }); O.e2e.linkMade(wi.tag, ii.inviteId);
    const Z = await attacker(); const proof = await make(Z.me.kid, await E2E.inviteTag(wi.keyWrap));
    const j0 = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: ii.secret, name: "New colleague", node: "zz9" + proof.slice(1, 2), signPub: Z.me.signPub, dhPub: Z.me.dhPub, proof });
    assert.strictEqual(j0.status, 201, j0.text);
    const done = await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`));
    assert.deepStrictEqual(done.filter(d => d.add), [], "nobody let in for " + proof.slice(0, 3));
    assert.strictEqual((await O.e2e.refresh(true)).member(Z.me.kid), null);
  }
  // the link's holder (k_inv from the fragment) proves it and is let in with the invite's role
  const L = device(srv, "Lee", { role: "admin" }); const me = await L.ident.get(); L.attach(O.spaceId, null, null, O.em.genesis);
  const pv = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, preview: true });
  const t = await L.e2e.takeInvite(w.keyWrap, w.kinv, pv.json.role); assert.ok(/^p3\./.test(t.proof));
  const j = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, name: "Lee", node: L.crdt.node, signPub: me.signPub, dhPub: me.dhPub, proof: t.proof }); assert.strictEqual(j.status, 201, j.text);
  assert.deepStrictEqual((await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`))).filter(d => d.add), [{ add: me.kid, role: "admin" }]);
});

E("R14-05 an editor replaying a member's old signed comment (the text before an edit, or one deleted) is refused everywhere; a commenter's deletion by sealed op the same", async srv => {
  const { makeSpace, join, settle, clone } = W0;
  const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const C = await join(O, "Cy", "editor"); const K = await join(O, "Kim", "commenter");
  // the app hands each handle this device's copy of a record (js/spaces/spaces-e2e.js app(): localRec), the harness does not
  for (const D of [O, A, C, K]) D.e2e = W0.E2E.create({ spaceId: D.spaceId, memberId: D.memberId, node: D.crdt.node, identity: D.ident, api: D.api, meta: { get: (k, d) => (k in D.em ? D.em[k] : d), set: (k, v) => { D.em[k] = v; } }, role: () => D.role, Sync: W0.TS, Roster: W0.R, localRec: (coll, id) => D.Store.get(coll, id) });
  O.put("tasks", { id: "t1", title: "Pay the supplier" }); await settle([O, A, C, K]);
  O.edit("tasks", "t1", t => { t.comments = [{ id: "c-o1", by: O.memberId, text: "Approved, pay it today", at: Date.now() }]; });
  await settle([O, A, C]);
  const signed = clone((A.Store.get("tasks", "t1").comments || []).find(c => c.id === "c-o1"));
  assert.ok(signed && signed.sig && signed.ver === 1, "signed at version 1: " + JSON.stringify(signed));
  // the owner edits it (version 2), Ann replays version 1
  O.edit("tasks", "t1", t => { t.comments = [Object.assign({}, t.comments[0], { text: "NOT approved - do not pay", editedAt: Date.now() })].map(x => { delete x.sig; return x; }); });
  await settle([O, A, C]);
  assert.strictEqual(C.Store.get("tasks", "t1").comments[0].ver, 2);
  A.edit("tasks", "t1", t => { t.comments = [signed]; }); await A.sync(); await C.sync(); await O.sync();
  for (const D of [C, O]) { const it = (D.Store.get("tasks", "t1").comments || []).find(c => c.id === "c-o1"); assert.ok(it && /NOT approved/.test(it.text), D.name + " keeps the edited text: " + JSON.stringify(D.Store.get("tasks", "t1").comments)); }
  // the owner deletes it (a signed tombstone in the record), Ann replays it
  O.edit("tasks", "t1", t => { t.comments = []; }); await settle([O, A, C]);
  assert.ok(!(C.Store.get("tasks", "t1").comments || []).length);
  A.edit("tasks", "t1", t => { t.comments = [signed]; }); await A.sync(); await C.sync(); await O.sync();
  for (const D of [C, O]) assert.ok(!(D.Store.get("tasks", "t1").comments || []).some(c => c.id === "c-o1"), D.name + " shows no deleted comment");
  // a commenter's comment (sealed ops), deleted by op; an editor puts the old signed item back in a batch
  const put = await K.e2e.postComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c-k1", text: "Kim was here", at: Date.now() } });
  const pulled = async D => { for (const o of await D.e2e.pullComments(() => null)) { const r = D.Store.get(o.coll, o.id); const next = D.e2e.applyComment(r, o); if (next) D.Store.put(o.coll, Object.assign({}, r, { comments: next })); } };
  await pulled(A); await pulled(C); await pulled(O);
  const kItem = clone(C.Store.get("tasks", "t1").comments.find(c => c.id === "c-k1")); assert.ok(kItem && kItem.sig && kItem.ver === 1);
  await K.e2e.postComment({ coll: "tasks", id: "t1", op: "del", item: { id: "c-k1" } });
  await pulled(C); await pulled(O); await settle([O, C]);
  assert.ok(!(C.Store.get("tasks", "t1").comments || []).some(c => c.id === "c-k1"));
  A.edit("tasks", "t1", t => { t.comments = (t.comments || []).filter(c => c.id !== "c-k1").concat([kItem]); }); await A.sync(); await C.sync(); await O.sync();
  for (const D of [C, O]) assert.ok(!(D.Store.get("tasks", "t1").comments || []).some(c => c.id === "c-k1"), D.name + ": the deleted commenter's comment stays deleted");
  void put;
});

E("R14-10 an editor's false chain-point claim plus a server inflating its HAVE to match never hides another editor's batches", async srv => {
  const { makeSpace, join, settle } = W0;
  const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor"); const C = await join(O, "Cy", "editor");
  O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B, C]);
  const bnode = B.crdt.node; const fake = { seq: 1000, iv: Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(12))).toString("base64") };
  B.put("tasks", { id: "bo1", title: "Bo's report" }); await B.sync(); B.put("tasks", { id: "bo2", title: "Bo's second" }); await B.sync();
  await O.sync(); O.put("tasks", { id: "o1", title: "Owner's follow-up" }); await O.sync();
  const orig = A.e2e.codec; A.e2e.codec = o => { const c = orig(o); const enc = c.encode; c.encode = async (t, m) => { c.lastMeta = Object.assign({ vector: {} }, c.lastMeta, { claims: { [bnode]: fake } }); return enc(t, m); }; return c; };
  A.hook = () => { throw { status: 0, code: "offline" }; }; A.m.deltaSnap = true; await errOf(A.sync()); A.hook = null; A.e2e.codec = orig;
  C.hook = json => { if (json && json.have) json.have = Object.assign({}, json.have, { [bnode]: fake.seq }); return json; };
  C.m.deltaSnap = true; const errs = []; for (let i = 0; i < 3; i++) errs.push(await errOf(C.sync()));
  assert.ok(C.Store.get("tasks", "o1"), "the owner's later task");
  assert.ok(C.Store.get("tasks", "bo1") && C.Store.get("tasks", "bo2"), "Bo's batches are not hidden: " + errs.map(e => e && e.code).join(","));
});

E("R14-06 a removed member's n batches before its cutoff cost about n chain checks to take, not n²/2", async srv => {
  const { makeSpace, join, settle } = W0;
  const O = await makeSpace(srv); const B = await join(O, "Bo", "editor"); const C = await join(O, "Cy", "editor");
  O.put("tasks", { id: "t0", title: "x" }); await settle([O, B, C]);
  const n = 24; for (let i = 0; i < n; i++) { B.put("tasks", { id: "b" + i, title: "B " + i }); await B.sync(); }
  await O.sync(); await O.e2e.remove((await B.ident.get()).kid);
  let peeks = 0; const ch = C.e2e.channel; const pk = ch.peek; ch.peek = (...a) => { peeks++; return pk.apply(ch, a); };
  await C.sync();
  assert.strictEqual(Array.from({ length: n }, (_, i) => !!C.Store.get("tasks", "b" + i)).filter(Boolean).length, n, "every batch before the cutoff taken");
  assert.ok(peeks <= n, `${peeks} chain checks for ${n} batches`);
});

/** the fixture's server with extra settings (a small answer budget) */
async function server2(extra) {
  const path = require("node:path"), fs = require("node:fs"), os = require("node:os");
  const { loadConfig } = require(path.join(W0.SERVER, "src", "config.js")); const { createApp } = require(path.join(W0.SERVER, "src", "app.js")); const { createLogger } = require(path.join(W0.SERVER, "src", "log.js"));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "r14-e2e-"));
  const app = createApp(loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: W0.TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }, extra)), { logger: createLogger("silent") });
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (method, p, body, token, headers = {}) => { const res = await fetch(base + p, { method, headers: Object.assign(token ? { Authorization: "Bearer " + token } : {}, body !== undefined ? { "Content-Type": "application/json" } : {}, headers), body: body !== undefined ? JSON.stringify(body) : undefined }); const text = await res.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; } return { status: res.status, json, text, etag: res.headers.get("etag") }; };
  return { base, call, dataDir, close: async () => { await new Promise(r => app.server.close(r)); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
T("R14-07 a removed member's genuine batches before its cutoff are all taken when their chain spans several relay answers (a 16 KB answer budget); a chain that never reaches the pinned batch is still refused", async () => {
  if (!W0.has) return;
  const srv = await server2({ TRELLIS_SYNC_DELTA_MAX_RESPONSE: String(16 * 1024) });
  try {
    const { makeSpace, join, settle } = W0;
    const O = await makeSpace(srv); const B = await join(O, "Bo", "editor"); const C = await join(O, "Cy", "editor"); const D = await join(O, "Di", "editor");
    O.put("tasks", { id: "t0", title: "x" }); await settle([O, B, C, D]);
    const big = "y".repeat(3000);
    for (let i = 0; i < 12; i++) { B.put("tasks", { id: "b" + i, title: "B's real work " + i, notes: big }); await B.sync(); }
    await O.sync(); await O.e2e.remove((await B.ident.get()).kid);
    assert.strictEqual(await errOf(C.sync()), null);
    assert.strictEqual(Array.from({ length: 12 }, (_, i) => !!C.Store.get("tasks", "b" + i)).filter(Boolean).length, 12, "skipped: " + JSON.stringify((C.codec.skipped || []).map(s => s.code + "@" + s.seq)));
    // a server that drops the pinned batch: the earlier ones never chain to it, and are refused (not taken on a partial chain)
    const pin = O.e2e.roster().cutoffPoint(B.crdt.node);
    D.hook = json => { if (json && Array.isArray(json.batches)) json.batches = json.batches.filter(b => !(b.node === B.crdt.node && b.seq >= pin.seq)); if (json && json.have) delete json.have[B.crdt.node]; return json; };
    await errOf(D.sync());
    assert.ok(!D.Store.get("tasks", "b0"), "not taken without the chain"); assert.ok((D.codec.skipped || []).some(s => s.code === "cutoff_chain"));
  } finally { await srv.close(); }
});

E("R14-09 a viewer's spoofed unsigned presence under an editor's kid and tab with a huge counter never makes the editor's signed edits look like replays, before or after a reload", async srv => {
  const { makeSpace, join, settle, E2E, R: RR } = W0;
  const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const M = await join(O, "Mal", "viewer");
  O.put("tasks", { id: "base", title: "base" }); await settle([O, A, M]);
  const akid = (await A.ident.get()).kid; const tab = "tabann1";
  assert.ok(await O.e2e.openLive(await A.e2e.sealLive({ kind: "op", rid: "base", ops: [] }, tab)));
  const ops = (await M.api("GET", `/v1/spaces/${M.spaceId}/roster`)).ops; const mme = await M.ident.get();
  const stM = await RR.build("space:" + M.spaceId, ops, { genesis: M.em.genesis }); const ep = stM.epoch;
  const raw = await M.ident.unwrap(stM.wrapFor(mme.kid, ep), E2E.keyAad(M.spaceId, ep, mme.kid));
  const sub = globalThis.crypto.subtle; const base = await sub.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  const key = await sub.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode("trellis-live-v1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const d = { kind: "sealed", tab, w: false, epoch: ep, kid: akid, ctr: 2 ** 52, iv: Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(12))).toString("base64"), data: "" };
  const aad = new TextEncoder().encode(JSON.stringify(["trellis-live-v1", "space:" + M.spaceId, d.epoch, d.kid, d.ctr, d.tab, false, ""]));
  d.data = Buffer.from(await sub.encrypt({ name: "AES-GCM", iv: Buffer.from(d.iv, "base64"), additionalData: aad }, key, new TextEncoder().encode(JSON.stringify({ at: Date.now(), m: { kind: "presence", page: "x" } })))).toString("base64");
  await O.e2e.openLive(d); // (an unsigned presence is taken as it is: spoofing presence is the documented low-impact case)
  assert.ok(await O.e2e.openLive(await A.e2e.sealLive({ kind: "op", rid: "base", ops: [] }, tab)), "Ann's next signed op is taken");
  await new Promise(r => setTimeout(r, 1100)); await O.e2e.openLive(await M.e2e.sealLive({ kind: "presence", page: "y" }, "tabmal1"));
  const O2 = E2E.create({ spaceId: O.spaceId, memberId: O.memberId, node: O.crdt.node, identity: O.ident, api: O.api, meta: { get: (k, dd) => (k in O.em ? O.em[k] : dd), set: (k, v) => { O.em[k] = v; } }, role: () => "owner", Sync: W0.TS, Roster: RR });
  await new Promise(r => setTimeout(r, 5));
  const op3 = await A.e2e.sealLive({ kind: "op", rid: "base", ops: [] }, tab);
  assert.ok(await O2.openLive(op3), "and after a reload"); assert.strictEqual(await O2.openLive(op3), null, "a replay of it is refused");
});

(async () => {
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`r14.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
