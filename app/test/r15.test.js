/* Red team R15 (P4 + the R14 fixes): each case is the red team's attack (redteam/r15 PoCs), which must fail.
     R15-01 a paired device's junk roster ops: an op that does not verify is refused when added (never stored, gossiped or
            persisted); an op whose signer nobody let in waits in a bounded memory pool; heads() names applied ops only, at
            most 32, so signing folds many heads in step by step; a member's (or sock key's) ops are bounded
     R15-03 a rogue admin flapping roles: per-signer limits (lib) and per-day budgets (server); the owner's remove and rotate
            go in past the cap; the owner's checkpoint replaces the history (verified from the history by devices that hold
            it, by its owner chain by those that do not), fences off what came before it, and keeps a busy space going
     R15-02 an editor's flood of her own tombstones no longer evicts the owner's comment versions (per-signer quota, records
            still here kept, 100 new tombstones of one key per batch)
     R15-04 an honest device that forwards a removed device's later batches is not quarantined, and drops them
     R15-06 one editor's batch under a made-up epoch holds only her node; the others sync; the signer is named (R16-10:
            past the grace period it stays held, not skipped)
     info   random P2P histories with 2+ admins settle (fuzz-roster 7 p2p: 0 diverged); the group's admin key cannot be
            counter-removed by a revoked admin; only members who may write count for a newer-epoch claim
   (R15-05: app/test/p2p-admin-key.smoke.js; server: server/test/redteam-r15.test.js)
   Run: node app/test/r15.test.js [prefix] */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const assert = require("node:assert");
const nc = require("node:crypto");
const R = require("../lib/roster.js");
const I = require("../js/spaces/identity.js");
const H = require("../lib/hlc.js");

const tests = []; let n = 0;
const T = (name, fn) => tests.push([name, fn]);
const T0 = Date.UTC(2026, 10, 22, 9, 0); let tick = 0; const hlc = (node = "a1") => H.encode(T0 + (++tick) * 1000, 0, node);
const KEYS = []; async function key() { const id = I.create({ store: I.memoryStore() }); const p = await id.get(); const k = { kid: p.kid, signPub: p.signPub, dhPub: p.dhPub, signer: await id.signer() }; KEYS.push(k); return k; }
const sign = (k, f) => R.signOp(Object.assign({ by: k.kid }, f), k.signer);
const addOp = (k, role, extra = {}) => Object.assign({ type: "add", kid: k.kid, signPub: k.signPub, dhPub: k.dhPub, role }, extra);
const rm = kid => ({ type: "remove", kid, cutoff: {} });
const junkOf = (ch, parents, by, i) => { const body = { v: 1, ch, parents: parents.slice().sort(), at: H.encode(T0 + 500000 + i, 0, "junk"), by, op: { type: "nodes", kid: by, add: ["j" + i.toString(36)] } }; return Object.assign({}, body, { id: nc.createHash("sha256").update(R.canon(body)).digest("hex"), sig: "AAAA" }); };
const errOf = async p => { try { await p; return null; } catch (e) { return e; } };

/* ---------- R15-01 ---------- */
T("R15-01a junk ops (correct id, no valid signature) are refused when added; an unknown signer's ops wait in a bounded pool, never stored, gossiped or counted", async () => {
  const [adm, b, x] = [await key(), await key(), await key()]; const ch = "p2p:r15a";
  const g = await sign(adm, { ch, at: hlc(), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const aB = await sign(adm, { ch, parents: [g.id], at: hlc(), op: addOp(b, "device", { nodes: ["bn"] }) });
  const r = R.create(ch, { genesis: g.id }); await r.add([g, aB]);
  const junk = []; for (let i = 0; i < 40; i++) junk.push(junkOf(ch, [g.id], b.kid, i));
  const res = await r.add(junk);
  assert.strictEqual(res.added.length, 0, "no junk op is stored"); assert.ok(res.rejected.every(z => z.code === "bad_signature"), JSON.stringify(res.rejected[0]));
  assert.strictEqual(r.size, 2); assert.deepStrictEqual(r.heads(), [aB.id]);
  // ops by a key nobody let in: pooled (memory only), at most LIMITS.MAX_POOL, never in ops() or heads()
  const strangers = []; for (let i = 0; i < R.LIMITS.MAX_POOL + 20; i++) strangers.push(await sign(x, { ch, parents: [g.id], at: hlc(), op: { type: "nodes", kid: x.kid, add: ["s" + i.toString(36)] } }));
  const rp = await r.add(strangers);
  assert.strictEqual(rp.added.length, 0); assert.strictEqual(r.pooled, R.LIMITS.MAX_POOL, "the pool is bounded"); assert.strictEqual(r.size, 2);
  assert.ok(!r.ops().some(o => o.by === x.kid) && r.heads().length === 1, "pooled ops are not gossiped nor parents");
  // the stranger let in later: its newest pooled ops are verified and stored (up to its own limit)
  const aX = await sign(adm, { ch, parents: [aB.id], at: hlc(), op: addOp(x, "device") });
  const rx = await r.add([aX]); assert.ok(rx.added.includes(aX.id) && rx.added.length > 1, "pooled ops are taken once their signer is known");
  assert.ok(r.countOf(x.kid) <= R.LIMITS.MAX_PER_MEMBER, "within the member's limit");
});

T("R15-01b heads(): applied ops only, at most 32 (managers first, then the oldest), so signing merges many heads step by step", async () => {
  const [adm, d] = [await key(), await key()]; const ch = "p2p:r15b";
  const g = await sign(adm, { ch, at: hlc(), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const aD = await sign(adm, { ch, parents: [g.id], at: hlc(), op: addOp(d, "device", { nodes: ["dn"] }) });
  const conc = []; for (let i = 0; i < 40; i++) conc.push(await sign(adm, { ch, parents: [aD.id], at: hlc(), op: { type: "role", kid: d.kid, role: "device" } }));
  // the device signs an add (it may not): ignored, so never a head
  const bad = await sign(d, { ch, parents: [aD.id], at: hlc(), op: addOp(await key(), "admin") });
  const r = R.create(ch, { genesis: g.id }); await r.add([g, aD, ...conc, bad]);
  const st = await r.build(); assert.strictEqual(st.ignored.get(bad.id), "permission");
  let hs = r.heads(); assert.strictEqual(hs.length, R.LIMITS.MAX_PARENTS, "at most 32 parents"); assert.ok(!hs.includes(bad.id), "an ignored op is never a head");
  let rounds = 0;
  while (r.heads().length > 1 && rounds < 5) { hs = r.heads(); const op = await sign(adm, { ch, parents: hs, at: r.atFor(hs, hlc()), op: { type: "role", kid: d.kid, role: "device" } }); await r.add([op]); await r.build(); rounds++; }
  assert.strictEqual(r.heads().length, 1, "two signed ops fold 40 heads in"); assert.ok(rounds <= 2, "rounds " + rounds);
});

T("R15-01c a member's own validly signed ops are bounded (64), and sock keys a member lets in (an ignored add) sign nothing that is stored", async () => {
  const [adm, b, sock] = [await key(), await key(), await key()]; const ch = "p2p:r15c";
  const g = await sign(adm, { ch, at: hlc(), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const aB = await sign(adm, { ch, parents: [g.id], at: hlc(), op: addOp(b, "device", { nodes: ["bn"] }) });
  const r = R.create(ch, { genesis: g.id }); await r.add([g, aB]);
  const mine = []; for (let i = 0; i < R.LIMITS.MAX_PER_MEMBER + 10; i++) mine.push(await sign(b, { ch, parents: [aB.id], at: hlc(), op: { type: "role", kid: b.kid, role: "device" } }));
  const res = await r.add(mine);
  assert.ok(res.rejected.length === 10 && res.rejected.every(z => z.code === "signer_budget"), "the member's ops past its limit are refused"); assert.strictEqual(r.countOf(b.kid), R.LIMITS.MAX_PER_MEMBER);
  const r2 = R.create(ch, { genesis: g.id }); await r2.add([g, aB]);
  const aS = await sign(b, { ch, parents: [aB.id], at: hlc(), op: addOp(sock, "admin") });
  const sOps = [aS]; for (let i = 0; i < 20; i++) sOps.push(await sign(sock, { ch, parents: [aS.id], at: hlc(), op: { type: "nodes", kid: sock.kid, add: ["k" + i] } }));
  const rs = await r2.add(sOps); assert.deepStrictEqual(rs.added, [aS.id], "only the device's own (ignored) add is stored"); assert.strictEqual(rs.pooled.length, 20, "the sock key's ops wait");
});

/* ---------- R15-03: lib ---------- */
T("R15-03a past MAX_OPS only the owner's remove, rotate and checkpoint go in (the reserve); everyone else gets roster_full", async () => {
  const [o, a, e] = [await key(), await key(), await key()]; const ch = "space:r15cap";
  const g = await sign(o, { ch, at: hlc(), op: { type: "genesis", admin: o.kid, signPub: o.signPub, dhPub: o.dhPub, name: "", kind: "space", nodes: ["on"], wrap: "w1.a.b.c" } });
  const aA = await sign(o, { ch, parents: [g.id], at: hlc(), op: addOp(a, "admin", { nodes: ["an"], wrap: "w1.a.b.d" }) });
  const aE = await sign(a, { ch, parents: [aA.id], at: hlc(), op: addOp(e, "editor", { nodes: ["en"], wrap: "w1.a.b.e" }) });
  const L = R.LIMITS, keep = L.MAX_OPS; L.MAX_OPS = 3;
  try {
    const r = R.create(ch, { genesis: g.id }); await r.add([g, aA, aE]); await r.build();
    const flap = await sign(a, { ch, parents: [aE.id], at: hlc(), op: { type: "role", kid: e.kid, role: "viewer" } });
    assert.deepStrictEqual((await r.add([flap])).rejected.map(z => z.code), ["roster_full"]);
    const rmA = await sign(o, { ch, parents: [aE.id], at: hlc(), op: rm(a.kid) });
    const rot = await sign(o, { ch, parents: [rmA.id], at: hlc(), op: { type: "rotate", epoch: 2, wraps: { [o.kid]: "w1.z.z.a", [e.kid]: "w1.z.z.b" } } });
    const res = await r.add([rmA, rot]); assert.deepStrictEqual(res.rejected, [], "the owner's remove and rotate go in");
    const st = await r.build(); assert.ok(!st.isActive(a.kid) && st.epoch === 2 && st.applied.has(rmA.id) && st.applied.has(rot.id), "and apply");
  } finally { L.MAX_OPS = keep; }
});

T("R15-03b checkpoint: owner-signed snapshot after a transfer; full-history holders verify it, a fresh device checks the owner chain; forged state, a non-owner's and a broken chain are refused; concurrent ops fenced; prune", async () => {
  const [o, n2, a, e1, e2, e3] = [await key(), await key(), await key(), await key(), await key(), await key()]; const ch = "space:r15cp";
  const r = R.create(ch);
  const g = await sign(o, { ch, at: hlc(), op: { type: "genesis", admin: o.kid, signPub: o.signPub, dhPub: o.dhPub, name: "cp", kind: "space", nodes: ["on"], wrap: "w1.a.b.c" } });
  r.pin(g.id); await r.add([g]);
  const step = async (k, op, parents) => { await r.build(); const ps = parents || r.heads(); const x = await R.signOp({ ch, parents: ps, at: r.atFor(ps, hlc()), op }, k.signer); const res = await r.add([x]); assert.deepStrictEqual(res.rejected, []); return x; };
  await step(o, addOp(n2, "admin", { nodes: ["n2"], wrap: "w1.a.b.d" }));
  await step(o, addOp(a, "admin", { nodes: ["an"], wrap: "w1.a.b.e" }));
  await step(a, addOp(e1, "editor", { nodes: ["e1"], wrap: "w1.a.b.f" }));
  await step(o, addOp(e2, "editor", { nodes: ["e2"], wrap: "w1.a.b.g" }));
  for (let i = 0; i < 30; i++) await step(a, { type: "role", kid: e1.kid, role: i % 2 ? "editor" : "viewer" });
  await step(o, { type: "transfer", to: n2.kid });
  const rmE2 = await step(n2, { type: "remove", kid: e2.kid, cutoff: { e2: 0 } });
  await step(n2, { type: "rotate", epoch: 2, wraps: { [o.kid]: "w1.z.z.a", [n2.kid]: "w1.z.z.b", [a.kid]: "w1.z.z.c", [e1.kid]: "w1.z.z.d" } }, [rmE2.id]);
  const before = await r.build();
  const body = await r.checkpointBody(); assert.strictEqual(body.op.owners.length, 1, "the owner chain: one transfer");
  const cp = await R.signOp({ ch, parents: body.parents, at: r.atFor(body.parents, hlc()), op: body.op }, n2.signer);
  const full = R.create(ch, { genesis: g.id }); await full.add(r.ops()); assert.deepStrictEqual((await full.add([cp])).rejected, []);
  const sf = await full.build(); assert.strictEqual(sf.root, cp.id); assert.strictEqual(sf.rootN, 1);
  for (const id of before.applied) assert.ok(sf.applied.has(id), "what was applied stays applied");
  assert.strictEqual(sf.role(n2.kid), "owner"); assert.ok(!sf.isActive(e2.kid)); assert.strictEqual(sf.epoch, 2);
  // an op concurrent with the checkpoint (on its parents) is fenced off
  const conc = await sign(e1, { ch, parents: body.parents, at: hlc(), op: { type: "nodes", kid: e1.kid, add: ["x9"] } });
  await full.add([conc]); assert.strictEqual((await full.build()).ignored.get(conc.id), "fenced");
  // prune: the genesis, the checkpoint and what follows it
  const gone = await full.prune(); assert.ok(gone.length >= 36, "pruned " + gone.length); assert.strictEqual(full.size, 2);
  const sp = await full.build(); assert.strictEqual(R.canon(R.snapshotOf(sp)), R.canon(R.snapshotOf(sf)), "the same roster without the history");
  // a fresh device (genesis + checkpoint only) checks the owner chain
  const fresh = R.create(ch, { genesis: g.id }); assert.deepStrictEqual((await fresh.add(full.ops())).rejected, []);
  const s3 = await fresh.build(); assert.strictEqual(s3.root, cp.id); assert.strictEqual(s3.wrapFor(e1.kid, 2), "w1.z.z.d"); assert.strictEqual(s3.role(e1.kid), sf.role(e1.kid));
  // ops after it: keys from the checkpoint's state; both devices agree
  const ad3 = await sign(a, { ch, parents: fresh.heads(), at: hlc(), op: addOp(e3, "viewer", { nodes: ["e3"] }) });
  await fresh.add([ad3]); await full.add([ad3]); assert.ok((await fresh.build()).isActive(e3.kid)); assert.strictEqual((await fresh.build()).digest(), (await full.build()).digest());
  // a second checkpoint on a pruned roster: its past is whole down to the first one; it carries the owner chain on
  const b2 = await full.checkpointBody(); assert.strictEqual(b2.op.n, 2); assert.strictEqual(b2.op.prev, cp.id); assert.strictEqual(b2.op.owners.length, 1);
  const cp2 = await R.signOp({ ch, parents: b2.parents, at: full.atFor(b2.parents, hlc()), op: b2.op }, n2.signer);
  const sBefore = await full.build(); await full.add([cp2]); const s7 = await full.build(); assert.strictEqual(s7.root, cp2.id);
  for (const id of sBefore.applied) assert.ok(s7.applied.has(id), "still applied after the second checkpoint");
  await full.prune(); const fresh2 = R.create(ch, { genesis: g.id }); await fresh2.add(full.ops()); assert.strictEqual((await fresh2.build()).root, cp2.id); assert.ok((await fresh2.build()).isActive(e3.kid));
  // a restated history (the removed editor back) is refused by a device that holds the history
  const forged = R.snapshotOf(sf); forged.members = forged.members.map(m => (m[0] === e2.kid ? [m[0], m[1], m[2], "editor", "active", "", m[6], []] : m));
  const bad = await R.signOp({ ch, parents: body.parents, at: hlc(), op: Object.assign({}, body.op, { state: forged }) }, n2.signer);
  const fh = R.create(ch, { genesis: g.id }); await fh.add(r.ops()); await fh.add([bad]); const s5 = await fh.build();
  assert.strictEqual(s5.ignored.get(bad.id), "checkpoint_state"); assert.strictEqual(s5.root, g.id);
  // an admin's checkpoint (its owner chain does not end at it) is refused when added
  const byA = await R.signOp({ ch, parents: body.parents, at: hlc(), op: body.op }, a.signer);
  assert.deepStrictEqual((await R.create(ch, { genesis: g.id }).add([g, byA])).rejected.map(z => z.code), ["checkpoint_signer"]);
  // the old owner (the genesis admin, whose own chain is just the genesis) restating itself as owner: every device that
  // holds the history refuses it (docs/SECURITY-MODEL.md 5b: only a device that never saw the history could be shown it)
  const st6 = Object.assign({}, body.op.state, { owner: o.kid, members: body.op.state.members.map(m => (m[0] === o.kid ? [m[0], m[1], m[2], "owner", "active", m[5], m[6], m[7]] : m[0] === n2.kid ? [m[0], m[1], m[2], "admin", "active", m[5], m[6], m[7]] : m)) });
  const stale = await R.signOp({ ch, parents: body.parents, at: hlc(), op: Object.assign({}, body.op, { owners: [], state: st6 }) }, o.signer);
  const fs6 = R.create(ch, { genesis: g.id }); await fs6.add(r.ops()); await fs6.add([stale]); const s6 = await fs6.build();
  assert.strictEqual(s6.root, g.id); assert.strictEqual(s6.ignored.get(stale.id), "checkpoint_signer"); assert.strictEqual(s6.role(n2.kid), "owner");
});

T("R15-03c a P2P checkpoint by the group's admin key is taken by a fresh device; a device's checkpoint is refused", async () => {
  const [adm, d] = [await key(), await key()]; const ch = "p2p:r15cp";
  const g = await sign(adm, { ch, at: hlc(), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const aD = await sign(adm, { ch, parents: [g.id], at: hlc(), op: addOp(d, "device", { nodes: ["dn"], wrap: "w1.a.b.c" }) });
  const r = R.create(ch, { genesis: g.id }); await r.add([g, aD]);
  const b = await r.checkpointBody(); const cp = await R.signOp({ ch, parents: b.parents, at: r.atFor(b.parents, hlc()), op: b.op }, adm.signer);
  const byD = await R.signOp({ ch, parents: b.parents, at: hlc(), op: b.op }, d.signer);
  assert.deepStrictEqual((await R.create(ch, { genesis: g.id }).add([g, byD])).rejected.map(z => z.code), ["checkpoint_signer"], "a device cannot checkpoint");
  const fresh = R.create(ch, { genesis: g.id }); await fresh.add([g, cp]); const s = await fresh.build();
  assert.ok(s.root === cp.id && s.isActive(d.kid) && s.wrapFor(d.kid, 1) === "w1.a.b.c");
});

/* ---------- info items: roster ---------- */
T("R15-info random P2P histories with several admins settle (fuzz-roster.js 7 p2p, 3,000 trials: 0 diverged)", async () => {
  const C = { sha256: b => new Uint8Array(nc.createHash("sha256").update(b).digest()), verify: () => true };
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; const pick = a => a[Math.floor(rnd() * a.length)];
  const ks = []; for (let i = 0; i < 8; i++) { const signPub = Buffer.from("pubkey-number-" + i + "-xxxxxxxxxxxx").toString("base64"); const kid = await R.fingerprint(signPub, undefined, C); ks.push({ kid, signPub, signer: { kid, sign: () => new Uint8Array(64) } }); }
  let div = 0, worst = 0;
  for (let t = 0; t < 3000; t++) {
    const ch = "p2p:f"; const ops = []; let at = 0; const hl = nd => H.encode(1700000000000 + (++at) * 1000, 0, nd);
    const g = await R.signOp({ ch, at: hl("g"), op: { type: "genesis", admin: ks[0].kid, signPub: ks[0].signPub, name: "", kind: "p2p" } }, ks[0].signer, C); ops.push(g);
    let prev = g;
    for (let i = 1; i < 6; i++) { prev = await R.signOp({ ch, parents: [prev.id], at: hl("a"), op: { type: "add", kid: ks[i].kid, signPub: ks[i].signPub, role: "admin" } }, ks[0].signer, C); ops.push(prev); }
    const nn = 4 + Math.floor(rnd() * 8);
    for (let j = 0; j < nn; j++) {
      const by = pick(ks.slice(0, 6)); const par = pick(ops.slice(5)); const tgt = pick(ks.slice(1, 6));
      const op = rnd() < 0.7 ? { type: "remove", kid: tgt.kid, cutoff: {} } : { type: "role", kid: tgt.kid, role: pick(["admin", "device"]) };
      ops.push(await R.signOp({ ch, parents: [par.id], at: hl("x" + j), op }, by.signer, C));
    }
    const st = await R.build(ch, ops, { crypto: C }); if (st.diverged) div++; if (st.rounds > worst) worst = st.rounds;
  }
  assert.strictEqual(div, 0, "diverged: " + div); assert.ok(worst < R.LIMITS.MAX_ROUNDS, "worst rounds " + worst);
});

T("R15-info a revoked P2P admin's counter-removal of the group's admin key (genesis) on old parents is refused: the admin key and its rotation stand", async () => {
  const [p, q, d] = [await key(), await key(), await key()]; const ch = "p2p:r15cr";
  const g = await sign(p, { ch, at: hlc(), op: { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p" } });
  const aq = await sign(p, { ch, parents: [g.id], at: hlc(), op: addOp(q, "admin") }); const ad = await sign(p, { ch, parents: [aq.id], at: hlc(), op: addOp(d, "admin") });
  const rmD = await sign(p, { ch, parents: [ad.id], at: hlc(), op: rm(d.kid) });
  const rot = await sign(p, { ch, parents: [rmD.id], at: hlc(), op: { type: "rotate", epoch: 2, wraps: { [p.kid]: "w1.a.b.c", [q.kid]: "w1.a.b.d" } } });
  const rmP = await sign(d, { ch, parents: [ad.id], at: R.atAfter(hlc("d"), [ad.at]), op: rm(p.kid) });
  const st = await R.build(ch, [g, aq, ad, rmD, rot, rmP]);
  assert.strictEqual(st.isActive(p.kid), true); assert.strictEqual(st.isActive(d.kid), false); assert.strictEqual(st.ignored.get(rmP.id), "permission"); assert.strictEqual(st.epoch, 2);
});

/* ---------- end-to-end encrypted spaces: the real sync server (app/test/fixtures/e2e-world.js) ---------- */
const W0 = require("./fixtures/e2e-world.js");
const E = (name, fn) => T(name, async () => { if (!W0.has) { return skip("r15.test.js " + name, "no server/ checkout"); } const srv = await W0.server(); try { await fn(srv); } finally { await srv.close(); } });
/** A member's handle again with extra env options (graceMs, cmtLimits, checkpointAt). */
const reattach = (D, extra) => { D.e2e = W0.E2E.create(Object.assign({ spaceId: D.spaceId, memberId: D.memberId, node: D.crdt.node, identity: D.ident, api: D.api, meta: { get: (k, d) => (k in D.em ? D.em[k] : d), set: (k, v) => { D.em[k] = v; } }, role: () => D.role, Sync: W0.TS, Roster: W0.R }, extra)); return D.e2e; };

E("R15-03d a rogue admin's role flapping stops at its daily budget; the owner removes it and rotates; the owner's checkpoint keeps the space going (members read it, a new member joins)", async srv => {
  const { makeSpace, join, settle, R: RR } = W0;
  const O = await makeSpace(srv); const X = await join(O, "Xan", "admin"); const V = await join(O, "Vi", "viewer"); const A = await join(O, "Ann", "editor");
  O.put("tasks", { id: "t1", title: "hello" }); await settle([O, X, A]);
  const xkid = (await X.ident.get()).kid, vkid = (await V.ident.get()).kid; const ch = "space:" + O.spaceId; const sg = await X.ident.signer();
  await X.e2e.refresh(true); const g = await X.api("GET", "/v1/spaces/" + O.spaceId + "/roster");
  let heads = g.heads.slice(), lastAt = g.ops.reduce((m, o) => (o.at > m ? o.at : m), ""), role = "viewer", posted = 0, stop = null;
  while (posted < RR.LIMITS.MAX_OPS) {
    const batch = [];
    for (let i = 0; i < 16; i++) { role = role === "viewer" ? "editor" : "viewer"; const op = await RR.signOp({ ch, parents: heads, at: RR.atAfter(H.encode(Date.now(), 0, "x"), [lastAt]), op: { type: "role", kid: vkid, role } }, sg); batch.push(op); heads = [op.id]; lastAt = op.at; }
    const r = await srv.call("POST", "/v1/spaces/" + O.spaceId + "/roster", { ops: batch }, X.token);
    if (r.status >= 300) { stop = r; break; } posted += batch.length;
  }
  assert.ok(stop && stop.status === 429 && stop.json.code === "roster_budget", "the admin's ops stop at its daily budget: " + (stop && stop.text));
  assert.ok(posted <= 200, "posted " + posted);
  assert.strictEqual(await errOf(O.e2e.remove(xkid)), null, "the owner removes the admin"); const s = await O.e2e.refresh(true); assert.ok(!s.isActive(xkid) && s.epoch === 2);
  // the owner's checkpoint: the server keeps only the genesis, the checkpoint and what follows
  const n0 = (await O.api("GET", "/v1/spaces/" + O.spaceId + "/roster")).ops.length;
  for (let i = 0; i < 2; i++) for (const D of [O, V, A]) await errOf(D.sync()); // (red team R16-07: every member's device states its roster protocol first)
  await O.e2e.checkpoint(); const after = await O.api("GET", "/v1/spaces/" + O.spaceId + "/roster");
  assert.ok(after.ops.length === 2 && n0 > 100, `pruned from ${n0} to ${after.ops.length}`);
  const sa = await A.e2e.refresh(true); assert.ok(sa.rootN === 1 && sa.isActive((await A.ident.get()).kid) && !sa.isActive(xkid), "a member reads the checkpointed roster from the genesis it pinned");
  A.put("tasks", { id: "a1", title: "after the checkpoint" }); await settle([O, A]); assert.ok(O.Store.get("tasks", "a1"), "and syncs");
  O.m.deltaSnap = true; await O.sync(); // (the owner's device seals the space's copy under the new key, as js/spaces/spaces.js e2eReseal does after a removal)
  const N = await join(O, "New", "editor"); await settle([O, N]); assert.ok(N.Store.get("tasks", "t1") && (await N.e2e.refresh(true)).isActive((await N.ident.get()).kid), "a new member joins after it");
  // the owner's device checkpoints by itself once the roster is large (maintain, checkpointAt)
  reattach(O, { checkpointAt: 3 }); const done = await O.e2e.maintain({ members: [] }); assert.ok(done.some(d => d.checkpoint === 2), JSON.stringify(done));
});

E("R15-02 an editor's flood of her own signed tombstones no longer evicts the owner's comment version: the deleted comment's replay is still refused", async srv => {
  const { makeSpace, join, settle, clone, R: RR } = W0;
  const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const C = await join(O, "Cy", "editor");
  O.put("tasks", { id: "t1", title: "Pay the supplier" }); await settle([O, A, C]);
  O.edit("tasks", "t1", t => { t.comments = [{ id: "c-o1", by: O.memberId, text: "Approved, pay it today", at: Date.now() }]; }); await settle([O, A, C]);
  const signed = clone((A.Store.get("tasks", "t1").comments || []).find(c => c.id === "c-o1"));
  O.edit("tasks", "t1", t => { t.comments = []; }); await settle([O, A, C]);
  const okid = (await O.ident.get()).kid; const vk = "tasks|t1|" + okid + "|c-o1"; assert.ok(C.em.cmtVer[vk], "the owner's tombstone is held");
  const ch = "space:" + O.spaceId; const akid = (await A.ident.get()).kid; const sg = await A.ident.signer(); const map = {};
  for (let r = 0; r < 26; r++) { const rid = "ann-" + r; A.put("tasks", { id: rid, title: "note " + r }); for (let j = 0; j < 200; j++) { const t = { id: "f" + j, kid: akid, ver: 1 }; const s = await sg.sign(new TextEncoder().encode(RR.canon(["trellis-cmt-del-v1", ch, "tasks", rid, t]))); map["tasks|" + rid + "|" + akid + "|" + t.id] = [1, 1, typeof s === "string" ? s : Buffer.from(s).toString("base64")]; } }
  A.em.cmtVer = map; await A.sync(); await C.sync(); await O.sync();
  assert.ok(C.em.cmtVer[vk], "the owner's version is still held after the flood");
  const annOnC = Object.keys(C.em.cmtVer).filter(k => k.split("|")[2] === akid).length; assert.ok(annOnC <= 100, "at most 100 new tombstones of one key per batch: " + annOnC);
  A.edit("tasks", "t1", t => { t.comments = [signed]; }); await A.sync(); await C.sync(); await O.sync();
  assert.ok(!(C.Store.get("tasks", "t1").comments || []).some(c => c.id === "c-o1"), "the replay is refused on C"); assert.ok(!(O.Store.get("tasks", "t1").comments || []).some(c => c.id === "c-o1"), "and on the owner's device");
  // a per-signer quota keeps one key from crowding out another over many batches (limits lowered for the test)
  reattach(C, { cmtLimits: { kid: 50, max: 60 } }); A.em.cmtVer = {};
  for (let r = 0; r < 3; r++) { const rid = "ann-" + r; const m2 = {}; for (let j = 0; j < 40; j++) { const t = { id: "q" + r + "x" + j, kid: akid, ver: 1 }; const s = await sg.sign(new TextEncoder().encode(RR.canon(["trellis-cmt-del-v1", ch, "tasks", rid, t]))); m2["tasks|" + rid + "|" + akid + "|" + t.id] = [1, 1, typeof s === "string" ? s : Buffer.from(s).toString("base64")]; } A.em.cmtVer = m2; A.edit("tasks", rid, x => { x.title = "again " + r; }); await A.sync(); await C.sync(); }
  assert.ok(C.em.cmtVer[vk], "the owner's entry survives the quota");
  assert.ok(Object.keys(C.em.cmtVer).filter(k => k.split("|")[2] === akid).length <= 50, "Ann's entries stay within her quota");
});

E("R15-06 one editor's batch under a made-up (reachable) epoch holds only her node: everyone else syncs; the signer is named; past the grace period it stays held (R16-10)", async srv => {
  const { makeSpace, join, settle, TS } = W0;
  const O = await makeSpace(srv); const Ev = await join(O, "Eve", "editor"); const A = await join(O, "Ann", "editor");
  O.put("tasks", { id: "t1", title: "plan" }); await settle([O, Ev, A]);
  // (red team R17: the epoch is one rotation past the roster's, so it is held as R16-10 holds it — one past REACH is skipped
  // after the grace period, r17.test.js; the server refuses it, so a hostile server relays it to the owner and Ann)
  const ep = O.e2e.epoch() + 1; const chId = "space:" + Ev.spaceId;
  const ring = TS.Keyring({ ch: { [chId]: JSON.parse(JSON.stringify(Ev.e2e.channel.state())) } }); const chn = ring.channel(chId); await chn.setKey(ep, globalThis.crypto.getRandomValues(new Uint8Array(32)));
  const evil = await chn.seal(JSON.stringify({ recs: [] }), { node: Ev.crdt.node, vector: {}, epoch: ep }, await Ev.ident.signer());
  Ev.e2e.channel.accepted(evil);
  for (const D of [O, A]) D.hook = json => { const bs = D.e2e.channel.state().bseen || {}; if (!(Number(bs[evil.node]) >= evil.seq)) json.batches = [evil].concat(json.batches || []); return json; };
  const errs = [];
  for (let i = 0; i < 2; i++) { O.put("tasks", { id: "o" + i, title: "owner " + i }); errs.push(await errOf(O.sync())); A.put("tasks", { id: "a" + i, title: "Ann " + i }); errs.push(await errOf(A.sync())); }
  await O.sync(); await A.sync();
  assert.deepStrictEqual(errs, [null, null, null, null], "nobody's sync stops");
  assert.ok(A.Store.get("tasks", "o1") && O.Store.get("tasks", "a1"), "the owner's and Ann's changes travel");
  const ekid = (await Ev.ident.get()).kid; assert.ok(O.codec.held.some(h => h.kid === ekid && h.epoch === ep && h.name === "Eve"), "the held batch names its signer: " + JSON.stringify(O.codec.held));
  // past the grace period with no roster at that epoch: still held, never dropped (red team R16-10: no position taken), and
  // the others still sync; her later batches go on once she is removed (past the removal's cutoff: skipped)
  const A2 = reattach(A, { graceMs: 1 }); await new Promise(r => setTimeout(r, 5));
  Ev.put("tasks", { id: "e2", title: "Eve again" }); await Ev.sync();
  assert.strictEqual(await errOf(A.sync()), null); assert.ok(!A.codec.skipped.some(s => s.code === "epoch_unknown"), JSON.stringify(A.codec.skipped)); assert.ok(!A.Store.get("tasks", "e2"), "Eve's node is still held");
  await O.e2e.remove(ekid); O.put("tasks", { id: "o9", title: "after" }); await O.sync(); assert.strictEqual(await errOf(A.sync()), null); assert.ok(A.Store.get("tasks", "o9"));
  void A2;
});

E("R15-info a viewer's (or commenter's) claim of a newer epoch never counts: an editor and a viewer are not two members", async srv => {
  const { makeSpace, join, settle } = W0;
  const O = await makeSpace(srv); const Ev = await join(O, "Eve", "editor"); const V = await join(O, "Vi", "viewer"); const Cm = await join(O, "Cam", "commenter");
  O.put("tasks", { id: "t1", title: "plan" }); await settle([O, Ev]);
  const at = Date.now(); const ep = O.e2e.epoch() + 1; // (R17-03: within REACH, where a claim counts at all)
  O.em.flags = { stale: [], newer: 0, newerBy: { [(await Ev.ident.get()).kid]: { epoch: ep, at }, [(await V.ident.get()).kid]: { epoch: ep, at }, [(await Cm.ident.get()).kid]: { epoch: ep, at } } };
  await O.e2e.refresh(true);
  assert.strictEqual(O.e2e.flags().newer, 0, "only the editor's claim stands, and a member's claim stops nobody");
  assert.deepStrictEqual(Object.keys(O.e2e.flags().newerBy), [(await Ev.ident.get()).kid]);
});

/* ---------- R15-04: direct sync (app/test/fixtures/p2p-world.js) ---------- */
T("R15-04 an honest device that forwards a removed device's later batches is not quarantined; it stops offering them and drops them once it hears of the removal", async () => {
  const CC = require("./fixtures/crdt-world.js"); const PW = require("./fixtures/p2p-world.js");
  const realNow = Date.now;
  const W = CC.World(91004, ["new", "new", "new"]); const [A, B, C] = await PW.setup(W, W.devices);
  Date.now = () => W.T;
  try {
    for (let i = 0; i < 3; i++) { W.T += 1000; W.edit(B); await B.ps.produce(); }
    W.T += 1000; await PW.session(W, B, A, {}); W.T += 1000; await PW.session(W, A, C, {});
    const cut = A.ps.status().vector[B.crdt.node] || 0; const ADMIN = PW.admin(); const heads = A.roster.heads();
    const rmB = await R.signOp({ ch: PW.CH, parents: heads, at: A.roster.atFor(heads, H.encode(1700001000000, 0, "adm")), op: { type: "remove", kid: B.id.kid, cutoff: { [B.crdt.node]: cut } } }, ADMIN.signer);
    await A.roster.add([rmB]); A.ps.rosterChanged(); assert.ok(!(await A.roster.build()).isActive(B.id.kid));
    for (let i = 0; i < 8; i++) { W.T += 1000; W.edit(B); await B.ps.produce(); }
    W.T += 1000; await PW.session(W, B, C, {});
    assert.ok(C.ps.batches.seqs(B.crdt.node).filter(s => s > cut).length >= 5, "C holds B's later batches");
    W.T += 1000; const [rc, ra] = await PW.session(W, C, A, {});
    assert.ok(rc.ok && !A.ps.quarantined(C.id.kid) && !ra.failures.includes("cutoff"), `C is not quarantined (${rc.code}, failures ${JSON.stringify(ra.failures)})`);
    assert.deepStrictEqual(C.ps.batches.seqs(B.crdt.node).filter(s => s > cut), [], "C dropped them once the removal reached it");
    W.T += 1000; const [rc2, ra2] = await PW.session(W, C, A, {}); assert.ok(rc2.ok && ra2.got === 0 || rc2.ok, "a later session is clean");
  } finally { Date.now = realNow; }
});

(async () => {
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`r15.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
