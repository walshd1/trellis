/* Red team R16 (the P5 GC watermark + the R15 fixes): each case is the red team's attack (redteam/r16 PoCs), which must fail.
     R16-02 a signer's budget no longer splits the stored roster sets: an op a manager's op names (directly or through ops so
            named) is taken past the budget, and a removal is signed on heads that leave out its target's own ops
   (server: server/test/redteam-r16.test.js)
   Run: node app/test/r16.test.js [prefix] */
"use strict";
const assert = require("node:assert");
const R = require("../lib/roster.js");
const I = require("../js/identity.js");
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
    await A.e2e.checkpoint(); const served = await E.api("GET", `/v1/spaces/${O.spaceId}/roster`);
    assert.ok(served.ops.length <= 3, "the server pruned the history"); await E.e2e.refresh(true);
    assert.strictEqual(E.e2e.roster().rootN, 1); assert.strictEqual(E.e2e.roster().role(ka), "owner");
  } finally { await srv.close(); }
});

(async () => {
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`r16.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
