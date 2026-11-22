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
     R13-10 a batch sealed under an epoch its writer knew was replaced is refused; one sealed on a stale roster is flagged,
            and refused once the grace period is over; a writer that sees a newer epoch it cannot open stops sealing
   Run: node app/test/r13.test.js [prefix] */
"use strict";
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
      // Z's batch under epoch 1 (the removed admin's old key) is refused
      const ring = TS.Keyring({}); const zc = ring.channel("space:" + O.spaceId); await zc.setKey(1, raw1);
      const evil = await zc.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "base", rec: Object.assign(clone(O.Store.get("tasks", "base")), { title: "written by the removed admin", updatedAt: Date.now() + 60000 }) }] }), { node: zNode, vector: {}, epoch: 1 }, Z.signer);
      O.hook = json => { json.batches = [evil].concat(json.batches || []); return json; };
      let err = null; try { await O.engine().sync(); } catch (e) { err = e; } O.hook = null;
      assert.ok(err && /unknown_signer|node_not_owned/.test(err.code), "the injected batch is refused: " + (err && err.code));
      assert.strictEqual(O.Store.get("tasks", "base").title, "base");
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

(async () => {
  if (!has) { console.log("r13.test.js: no server/ checkout: skipped"); return; }
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`r13.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
