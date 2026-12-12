/* Red team R17 (P6 signalling + the R16 fixes): each case is the red team's attack (redteam/r17 PoCs), which must fail.
     R17-03 a fabricated epoch label is no "newer key" claim that stops writing: the server refuses an envelope under an
            epoch its roster has not reached (409 e2e_epoch); a device that is relayed one anyway (a hostile server) counts
            a claim only within REACH of its roster's epoch, and only an owner's or admin's claim stops it sealing — two
            editors' never, the owner's device least of all
     R17-02 a member's batch under an epoch no rotation can reach (past REACH) is held for the grace period, then skipped
            (its position taken, its claim never kept), so it no longer freezes that node or plants a warning for good;
            one under a reachable epoch is still held until the roster shows it (R16-10)
     R17-01 the roster protocol a device states (rv) is signed in its HAVE; the server takes it only from a statement it
            verified and never lowers it; a device from before R17 (rv appended unsigned) still has its statement read
   (server: server/test/redteam-r17.test.js)
   Run: node app/test/r17.test.js [prefix] */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const assert = require("node:assert");
const nc = require("node:crypto");
const W = require("./fixtures/e2e-world.js");

const tests = []; let n = 0;
const T = (name, fn) => tests.push([name, fn]);
const E = (name, fn) => T(name, async () => { if (!W.has) { return skip("r17.test.js " + name, "no server/ checkout"); } const srv = await W.server(); try { await fn(srv); } finally { await srv.close(); } });
const errOf = async p => { try { await p; return null; } catch (e) { return e; } };
const codeOf = e => (e && (e.code || (e.body && e.body.code))) || null;

/** A member's modified client seals its next batch under `epoch` with a key it made up (its own chain: seq and prev follow
    its last batch, which it then counts as sent). → the envelope (not posted). */
async function forge(D, epoch, text) {
  const ch = "space:" + D.spaceId;
  const ring = W.TS.Keyring({ ch: { [ch]: JSON.parse(JSON.stringify(D.e2e.channel.state())) } }); const c = ring.channel(ch);
  await c.setKey(epoch, nc.randomBytes(32));
  const env = await c.seal(text || JSON.stringify({ recs: [{ coll: "tasks", id: "g_" + D.name, rec: { id: "g_" + D.name, title: "never readable" } }] }), { node: D.crdt.node, vector: {}, epoch }, await D.ident.signer());
  D.e2e.channel.accepted(env);
  return env;
}
/** POST the envelope the way the engine does (relay epoch, the device's node key). */
async function post(srv, D, env) {
  const probe = await srv.call("POST", "/v1/delta", { v: 1, enc: true, node: D.crdt.node }, D.token);
  return srv.call("POST", "/v1/delta", { v: 1, enc: true, node: D.crdt.node, key: D.m.deltaNodeKey && D.m.deltaNodeKey.key, epoch: probe.json.epoch, vector: {}, batch: env }, D.token);
}
/** A hostile server relays these envelopes to device V (each while V has not taken that node's position). */
function relay(V, envs) {
  V.hook = json => { const bs = V.e2e.channel.state().bseen || {}; const add = envs.filter(e => !(Number(bs[e.node]) >= e.seq)); json.batches = add.concat(json.batches || []); return json; };
}

/* ---------- R17-03 ---------- */
E("R17-03 fabricated epoch labels stop nobody writing: the server refuses them; relayed anyway, two editors' claims are kept as warnings only; an admin's reachable claim still stops a member (R13-10)", async srv => {
  const O = await W.makeSpace(srv); const A1 = await W.join(O, "A1", "editor"); const A2 = await W.join(O, "A2", "editor"); const Ad = await W.join(O, "Adam", "admin"); const V = await W.join(O, "Vic", "editor");
  O.put("tasks", { id: "t0", title: "plan" }); await W.settle([O, A1, A2, Ad, V]);
  const ep = O.e2e.epoch();
  // the honest server: an envelope (batch or snapshot) under an epoch the roster has not reached is refused
  const b1 = await forge(A1, ep + 1), b2 = await forge(A2, ep + 1);
  const r1 = await post(srv, A1, b1); assert.strictEqual(r1.status, 409, r1.text); assert.strictEqual(r1.json.code, "e2e_epoch");
  const snap = { format: "trellis-sync-enc", v: 4, kind: "snap", ch: "space:" + O.spaceId, epoch: ep + 1, iv: b2.iv, data: b2.data, kid: b2.kid, sig: b2.sig };
  const r2 = await srv.call("PUT", "/v1/data", snap, A2.token); assert.strictEqual(r2.status, 409, r2.text); assert.strictEqual(r2.json.code, "e2e_epoch");
  // a server that relays both anyway: Vic and the owner keep the two claims (warnings), and keep writing
  relay(V, [b1, b2]); relay(O, [b1, b2]);
  for (let i = 0; i < 3; i++) { await errOf(V.sync()); await errOf(O.sync()); }
  const k1 = (await A1.ident.get()).kid, k2 = (await A2.ident.get()).kid;
  for (const D of [V, O]) {
    assert.strictEqual(D.e2e.flags().newer, 0, D.name + ": two editors' claims set nothing that stops sealing");
    assert.ok(D.e2e.flags().newerBy[k1] && D.e2e.flags().newerBy[k2], D.name + ": both claims are kept, with their signers");
  }
  V.put("tasks", { id: "v1", title: "Vic writes" }); assert.notStrictEqual(codeOf(await errOf(V.sync())), "stale_roster"); assert.strictEqual(V.codec.pendingBatch(), null, "Vic's batch went out");
  O.put("tasks", { id: "o1", title: "Owner writes" }); assert.notStrictEqual(codeOf(await errOf(O.sync())), "stale_roster"); assert.strictEqual(O.codec.pendingBatch(), null, "the owner's batch went out");
  // an admin's label past REACH is no claim at all; one within it stops Vic (an old roster may lack a removal: R13-10)
  const far = await forge(Ad, ep + 3); relay(V, [far]); for (let i = 0; i < 2; i++) await errOf(V.sync());
  assert.strictEqual(V.e2e.flags().newer, 0, "an admin's label past REACH sets nothing"); assert.ok(!V.e2e.flags().newerBy[(await Ad.ident.get()).kid]);
  const Ad2 = await W.join(O, "Ada", "admin"); await W.settle([O, Ad2]); await V.e2e.refresh(true);
  const near = await forge(Ad2, ep + 1); relay(V, [far, near]); for (let i = 0; i < 2; i++) await errOf(V.sync());
  assert.strictEqual(V.e2e.flags().newer, ep + 1, "an admin's reachable claim stops sealing");
  V.put("tasks", { id: "v2", title: "Vic again" }); assert.strictEqual(codeOf(await errOf(V.sync())), "stale_roster");
});

/* ---------- R17-02 ---------- */
E("R17-02 a member's batch under an epoch no rotation can reach is held for the grace period only, then skipped: no claim kept, the hold goes, her node moves on; one under a reachable epoch stays held (R16-10)", async srv => {
  const O = await W.makeSpace(srv); const A = await W.join(O, "Ann", "editor"); const V = await W.join(O, "Vic", "editor");
  O.put("tasks", { id: "t0", title: "plan" }); await W.settle([O, A, V]);
  const ak = (await A.ident.get()).kid; const realNow = Date.now;
  const ghost = await forge(A, 99);
  const r = await post(srv, A, ghost); assert.strictEqual(r.status, 409, "the server refuses it"); assert.strictEqual(r.json.code, "e2e_epoch");
  relay(V, [ghost]); // (a hostile server relays it anyway)
  for (let i = 0; i < 3; i++) await errOf(V.sync());
  assert.ok(V.em.holds && V.em.holds[ak + "|99"], "held for now: " + JSON.stringify(V.em.holds));
  assert.ok(!(V.e2e.flags().newerBy || {})[ak], "no claim of a newer key is kept"); assert.strictEqual(V.e2e.flags().newer, 0);
  A.put("tasks", { id: "a2", title: "Ann's next task" }); assert.strictEqual(await errOf(A.sync()), null);
  await errOf(V.sync()); assert.ok(!V.Store.get("tasks", "a2"), "her next batch waits behind it");
  Date.now = () => realNow() + 49 * 3600000;
  try {
    const sk = []; for (let i = 0; i < 2; i++) { await errOf(V.sync()); sk.push(...V.codec.skipped); }
    assert.ok(sk.some(s => s.code === "epoch_unknown" && s.seq === ghost.seq), JSON.stringify(sk));
    assert.ok(!(V.em.holds || {})[ak + "|99"], "the hold is gone");
    assert.ok(V.Store.get("tasks", "a2"), "her node moved on: her next batch is taken");
    assert.strictEqual(Number(V.e2e.channel.state().bseen[A.crdt.node]), ghost.seq + 1);
    // a reachable epoch (a rotation this device may not have read yet) is still held past the grace period
    const near = await forge(A, O.e2e.epoch() + 1); relay(V, [near]);
    for (let i = 0; i < 2; i++) await errOf(V.sync());
    Date.now = () => realNow() + 98 * 3600000;
    for (let i = 0; i < 2; i++) await errOf(V.sync());
    assert.ok(!V.codec.skipped.some(s => s.seq === near.seq), "not skipped"); assert.ok(V.em.holds[ak + "|" + near.epoch], "still held");
  } finally { Date.now = realNow; }
});

/* ---------- R17-01 ---------- */
const P = require("../lib/peer-proto.js");
E("R17-01 a device's rv is signed in its HAVE; the server takes it only from a verified statement and never lowers it, so one member cannot block checkpoints at will; an older device's HAVE (rv appended unsigned) is still read", async srv => {
  const O = await W.makeSpace(srv); const Ev = await W.join(O, "Eve", "editor"); const A = await W.join(O, "Ann", "editor");
  O.put("tasks", { id: "t1", title: "x" }); for (let i = 0; i < 2; i++) for (const D of [O, Ev, A]) await errOf(D.sync());
  const spj = () => JSON.parse(W.fs.readFileSync(W.path.join(W.nsDir(srv, O.spaceId), "space.json"), "utf8"));
  assert.ok(Object.values(spj().members).every(m => m.rv === 2), "each device stated rv 2: " + JSON.stringify(Object.values(spj().members).map(m => m.rv)));
  const ek = (await Ev.ident.get()).kid; const mem = O.e2e.roster().member(ek);
  const h = await Ev.e2e.codec().have({ vector: {}, own: 0 });
  assert.strictEqual(h.rv, 2); assert.ok(await P.verifyHave(h, mem.signPub), "rv is in the signed statement");
  assert.ok(!(await P.verifyHave(Object.assign({}, h, { rv: 1 }), mem.signPub)), "a changed rv breaks the signature");
  // Eve lowers it: unsigned, and signed with her own key; neither lowers what the server holds
  const probe = async () => (await srv.call("POST", "/v1/delta", { v: 1, enc: true, node: Ev.crdt.node }, Ev.token)).json.epoch;
  const low = await P.signHave(Object.assign({}, h, { sig: undefined, rv: 1, ctr: h.ctr + 1 }), await Ev.ident.signer());
  for (const have of [Object.assign({}, h, { rv: 1, ctr: h.ctr + 2 }), low]) { const r = await srv.call("POST", "/v1/delta", { v: 1, enc: true, node: Ev.crdt.node, epoch: await probe(), have }, Ev.token); assert.strictEqual(r.status, 200, r.text); }
  assert.strictEqual(spj().members[Ev.memberId].rv, 2, "never lowered");
  assert.strictEqual(await errOf(O.e2e.checkpoint()), null, "the owner's checkpoint is taken");
  // a device from before R17 appended rv unsigned to its HAVE: the others still read its statement
  const bare = Object.assign({}, h); delete bare.rv; delete bare.sig;
  const old = Object.assign(await P.signHave(Object.assign(bare, { ctr: h.ctr + 10 }), await Ev.ident.signer()), { rv: 2 });
  const c = A.e2e.codec(); await c.takeHaves([old]);
  assert.ok(!c.skipped.some(s => s.code === "bad_have"), JSON.stringify(c.skipped)); assert.strictEqual(A.em.gc.peers[ek].have.ctr, old.ctr);
});

(async () => {
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`r17.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
