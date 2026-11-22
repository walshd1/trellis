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

(async () => {
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`r16.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
