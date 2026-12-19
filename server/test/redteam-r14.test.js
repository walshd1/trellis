/* Red team R14 on the server (end-to-end encrypted spaces; src/space-e2e.js, src/spaces.js, vendor/roster.js).
   R14S-01 (R14-11) an op stamped before its parent (a roster written at 089888a by a device whose clock runs slow) is kept:
           the member it adds is in the roster, and keys/mine hands it its wrap
   R14S-02 (R14-01) the vendored roster computes what the app's lib does on the red team's P2P histories: a removed admin's
           counter-removals, a key it lets in concurrently, a ring of removals, and a set that never settles (diverged)
   R14S-03 (R14-01) the same key let in twice concurrently (by the owner and by an admin): the second add is kept, the
           member keeps the first add's role on the server too
   R14S-04 (R14-08) a join proof in the third format (keyed on the link's key) is kept; a malformed one is refused
   Run: cd server && node --test test/redteam-r14.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs");
const { startSpaces, deviceKeys } = require("./helpers");
const Roster = require("../vendor/roster.js");
const APP_LIB = path.join(__dirname, "..", "..", "app", "lib", "roster.js");

const signer = keys => ({ kid: keys.kid, sign: bytes => new Uint8Array(crypto.sign("sha256", Buffer.from(bytes), { key: keys.signKey, dsaEncoding: "ieee-p1363" })) });
let hlcN = 0;
const hlc = (ms = Date.now()) => (ms.toString(36).padStart(9, "0") + (++hlcN).toString(36).padStart(4, "0")) + "srvtest";
const WRAP = k => "w1." + Buffer.from("wrap-for-" + k).toString("base64url") + ".aaaa.bbbb";

describe("red team R14: end-to-end encrypted spaces on the server", () => {
  let h, n = 0;
  before(async () => { h = await startSpaces(); });
  after(() => h.close());
  const roster = (sp, token) => h.api("GET", `/v1/spaces/${sp.spaceId}/roster`, { token });
  const post = (sp, token, ops) => h.api("POST", `/v1/spaces/${sp.spaceId}/roster`, { token, body: { ops } });
  const op = (sp, keys, body, parents, at) => Roster.signOp({ ch: "space:" + sp.spaceId, parents, at: at || hlc(), op: body }, signer(keys));
  async function space(name) {
    const sp = await h.mkSpace(name, { e2e: true, node: "rown" + (++n) });
    const gen = await op(sp, sp.keys, { type: "genesis", admin: sp.kid, signPub: sp.keys.signPub, dhPub: sp.keys.dhPub, name, kind: "space", nodes: [sp.node], wrap: WRAP(sp.kid) }, []);
    const r = await post(sp, sp.token, [gen]); assert.equal(r.status, 201, r.text);
    sp.heads = async () => (await roster(sp, sp.token)).json.heads;
    sp.ops = async () => (await roster(sp, sp.token)).json.ops;
    return sp;
  }
  const addOp = (m, role) => ({ type: "add", kid: m.kid, signPub: m.keys.signPub, dhPub: m.keys.dhPub, role, nodes: [m.node], name: role, wrap: WRAP(m.kid) });

  test("R14S-01 (R14-11) an op stamped before its parent is kept, and the member it lets in gets its wrap", async () => {
    const sp = await space("Legacy");
    const ad = await h.member(sp.spaceId, "pending"); const ed = await h.member(sp.spaceId, "pending");
    const addAd = await op(sp, sp.keys, addOp(ad, "admin"), await sp.heads(), hlc(Date.now() + 60000)); assert.equal((await post(sp, sp.token, [addAd])).status, 201);
    // the admin's clock is 90 s slow: its add is stamped before the add it names
    const back = await op(sp, ad.keys, addOp(ed, "editor"), [addAd.id], hlc(Date.now() - 30000));
    assert.ok(back.at < addAd.at);
    const r = await post(sp, ad.token, [back]); assert.equal(r.status, 201, r.text);
    const k = await h.api("GET", `/v1/spaces/${sp.spaceId}/keys/mine`, { token: ed.token }); assert.equal(k.status, 200, k.text);
    assert.equal(k.json.wraps[1], WRAP(ed.kid));
  });

  test("R14S-02 (R14-01) the vendored roster is the app's lib: the same rosters on the red team's histories", async tc => {
    if (!fs.existsSync(APP_LIB)) { // a visible skip; under TRELLIS_NO_SKIP=1 (CI, which has the app checkout) a failure
      assert.ok(process.env.TRELLIS_NO_SKIP !== "1", "app/lib/roster.js missing (TRELLIS_NO_SKIP=1: a skipped check fails)");
      return tc.skip("no app/ checkout: app/lib/roster.js missing");
    }
    const A = require(APP_LIB);
    const K = () => { const k = deviceKeys(); return Object.assign(k, { signer: signer(k) }); };
    const [p, q, d, b, c, e] = [K(), K(), K(), K(), K(), K()]; const ch = "p2p:r14srv";
    const t = ms => (Date.UTC(2026, 10, 20) + ms).toString(36).padStart(9, "0") + "0000" + "s";
    const s = (k, parents, at, body) => Roster.signOp({ ch, parents, at, op: body }, k.signer);
    const add = (k, role) => ({ type: "add", kid: k.kid, signPub: k.signPub, dhPub: k.dhPub, role });
    const rm = k => ({ type: "remove", kid: k.kid, cutoff: {} });
    const g = await s(p, [], t(0), { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p" });
    const aq = await s(p, [g.id], t(1), add(q, "admin")); const ad = await s(p, [aq.id], t(2), add(d, "admin"));
    const rmD = await s(p, [ad.id], t(100000), rm(d));
    const rmP = await s(d, [ad.id], t(3), rm(p)); const rmQ = await s(d, [rmP.id], t(4), rm(q));
    const aB = await s(d, [ad.id], t(5), add(b, "admin")); const bRm = await s(b, [aB.id], t(6), rm(p));
    const ac = await s(p, [ad.id], t(7), add(c, "admin")); const ae = await s(p, [ac.id], t(8), add(e, "admin"));
    const r1 = await s(q, [ae.id], t(9), rm(c)); const r2 = await s(c, [ae.id], t(10), rm(e)); const r3 = await s(e, [ae.id], t(11), rm(q));
    const sets = { counter: [g, aq, ad, rmD, rmP, rmQ], minion: [g, aq, ad, rmD, aB, bRm], ring: [g, aq, ad, ac, ae, r1, r2, r3] };
    for (const [name, ops] of Object.entries(sets)) {
      const sv = await Roster.build(ch, ops), sa = await A.build(ch, ops);
      assert.equal(sv.digest(), sa.digest(), name + ": client and server agree");
      if (name !== "ring") assert.equal(sv.isActive(d.kid), false, name + ": the removed device stays removed");
    }
    const sc = await Roster.build(ch, sets.counter); assert.equal(sc.isActive(q.kid), true); assert.equal(sc.ignored.get(rmQ.id), "revoked");
    const sm = await Roster.build(ch, sets.minion); assert.equal(sm.isActive(p.kid), true); assert.equal(sm.member(b.kid), null);
    const sr = await Roster.build(ch, sets.ring); for (const k of [q, c, e]) assert.equal(sr.isActive(k.kid), false);
    // a set that never settles (two removed admins' keys each removing the other's remover): both refuse it alike
    // (R15 info: the remover is admin Z, not the genesis admin, which no other key removes any more)
    const z = K(); const c2 = "p2p:r14div"; const s2 = (k, parents, at, body) => Roster.signOp({ ch: c2, parents, at, op: body }, k.signer);
    const G = await s2(p, [], t(0), { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p" });
    const xZ = await s2(p, [G.id], t(1), add(z, "admin"));
    const xQ = await s2(p, [xZ.id], t(1), add(q, "admin")); const xA = await s2(p, [xQ.id], t(2), add(d, "admin")); const xC = await s2(p, [xA.id], t(3), add(c, "admin"));
    const div = [G, xZ, xQ, xA, xC, await s2(z, [xC.id], t(100), rm(d)), await s2(q, [xC.id], t(101), rm(c))];
    const a1 = await s2(d, [xC.id], t(10), add(b, "admin")), c1 = await s2(c, [xC.id], t(11), add(e, "admin"));
    div.push(a1, c1, await s2(b, [a1.id], t(20), rm(q)), await s2(e, [c1.id], t(21), rm(z)));
    const dv = await Roster.build(c2, div), da = await A.build(c2, div);
    assert.equal(dv.diverged, true); assert.equal(dv.digest(), da.digest());
    const inst = Roster.create(c2); await inst.add(div.slice(0, -1)); const res = await inst.addSettled(div.slice(-1));
    assert.equal(res.added.length, 0); assert.equal(res.rejected[0].code, "diverges");
  });

  test("R14S-03 (R14-01) the same key let in concurrently by the owner and by an admin: the second add is kept, the first add's role stands on the server", async () => {
    const sp = await space("Twice");
    const ad = await h.member(sp.spaceId, "pending"); const m = await h.member(sp.spaceId, "pending");
    const addAd = await op(sp, sp.keys, addOp(ad, "admin"), await sp.heads()); assert.equal((await post(sp, sp.token, [addAd])).status, 201);
    const heads = await sp.heads();
    const a1 = await op(sp, sp.keys, addOp(m, "editor"), heads); const a2 = await op(sp, ad.keys, addOp(m, "viewer"), heads);
    assert.equal((await post(sp, sp.token, [a1])).status, 201);
    const r = await post(sp, ad.token, [a2]); assert.equal(r.status, 201, r.text);
    const v = await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: sp.token });
    assert.equal(v.json.members.find(x => x.kid === m.kid).role, "editor");
    const st = await Roster.build("space:" + sp.spaceId, await sp.ops()); assert.equal(st.role(m.kid), "editor");
  });

  test("R14S-04 (R14-08) a join proof keyed on the link's key (p3) is kept; a malformed one is refused", async () => {
    const sp = await space("Proofs3");
    const kw = "i2.1.editor." + "a".repeat(16) + "." + "b".repeat(40);
    const inv = await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "editor", mode: "link", keyWrap: kw } }); assert.equal(inv.status, 201, inv.text);
    const jk = h.keys(); const proof = "p3.1." + "t".repeat(22) + "." + "c".repeat(43);
    const bad = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "L", node: "lnk" + (++n), signPub: jk.signPub, dhPub: jk.dhPub, proof: "p3.1." + "t".repeat(21) + "." + "c".repeat(43) } });
    assert.equal(bad.status, 400);
    const j = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "L", node: "lnk" + (++n), signPub: jk.signPub, dhPub: jk.dhPub, proof } });
    assert.equal(j.status, 201, j.text);
    const v = await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: sp.token }); assert.equal(v.json.members.find(x => x.kid === jk.kid).proof, proof);
  });
});
