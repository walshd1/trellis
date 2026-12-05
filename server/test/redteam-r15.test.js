/* Red team R15 on the server (end-to-end encrypted spaces; src/space-e2e.js, vendor/roster.js).
   R15S-01 (R15-03) an admin posts at most its daily budget of roster ops (200: 429 roster_budget, nothing stored past it;
           other members 24), the owner's remove and rotate are never counted
   R15S-02 (R15-03) past the roster's op limit the owner's remove and rotate still go in (the reserve); an admin's op is refused
   R15S-03 (R15-03) the owner's checkpoint: the server prunes the roster to the genesis, the checkpoint and what follows; a
           device pinned to the genesis computes the same roster from what it serves; an op on parents from before it is
           refused (409 roster_conflict); an admin's checkpoint is refused
   R15S-04 (R15-01) an op whose signer is not in the roster is refused and never stored; GET …/roster names only applied heads
   Run: cd server && node --test test/redteam-r15.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startSpaces } = require("./helpers");
const Roster = require("../vendor/roster.js");

const signer = keys => ({ kid: keys.kid, sign: bytes => new Uint8Array(crypto.sign("sha256", Buffer.from(bytes), { key: keys.signKey, dsaEncoding: "ieee-p1363" })) });
let hlcN = 0;
const hlc = (ms = Date.now()) => (ms.toString(36).padStart(9, "0") + (++hlcN % 1679616).toString(36).padStart(4, "0")) + "srvtest";
const WRAP = k => "w1." + Buffer.from("wrap-for-" + k).toString("base64url") + ".aaaa.bbbb";

describe("red team R15: end-to-end encrypted spaces on the server", () => {
  let h, n = 0;
  before(async () => { h = await startSpaces(); });
  after(() => h.close());
  const roster = (sp, token) => h.api("GET", `/v1/spaces/${sp.spaceId}/roster`, { token });
  const post = (sp, token, ops) => h.api("POST", `/v1/spaces/${sp.spaceId}/roster`, { token, body: { ops } });
  const op = (sp, keys, body, parents, at) => Roster.signOp({ ch: "space:" + sp.spaceId, parents, at: at || hlc(), op: body }, signer(keys));
  async function space(name) {
    const sp = await h.mkSpace(name, { e2e: true, node: "r15own" + (++n) });
    const gen = await op(sp, sp.keys, { type: "genesis", admin: sp.kid, signPub: sp.keys.signPub, dhPub: sp.keys.dhPub, name, kind: "space", nodes: [sp.node], wrap: WRAP(sp.kid) }, []);
    const r = await post(sp, sp.token, [gen]); assert.equal(r.status, 201, r.text);
    sp.gen = gen; sp.heads = async () => (await roster(sp, sp.token)).json.heads; sp.ops = async () => (await roster(sp, sp.token)).json.ops;
    return sp;
  }
  const addOp = (m, role) => ({ type: "add", kid: m.kid, signPub: m.keys.signPub, dhPub: m.keys.dhPub, role, nodes: [m.node], name: role, wrap: WRAP(m.kid) });
  /** A space with an admin and an editor in its roster. */
  async function team(name) {
    const sp = await space(name); const adm = await h.member(sp.spaceId, "admin"); const ed = await h.member(sp.spaceId, "editor");
    assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(adm, "admin"), await sp.heads())])).status, 201);
    assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(ed, "editor"), await sp.heads())])).status, 201);
    return { sp, adm, ed };
  }
  /** count ops of keys, each on the last, posted 16 at a time → [posted, the refusal or null] */
  async function flood(sp, who, count, body) {
    let heads = await sp.heads(), posted = 0;
    while (posted < count) {
      const batch = []; for (let i = 0; i < 16 && posted + batch.length < count; i++) { const x = await op(sp, who.keys, body(posted + i), heads); batch.push(x); heads = [x.id]; }
      const r = await post(sp, who.token, batch); if (r.status !== 201) return [posted, r];
      posted += batch.length;
    }
    return [posted, null];
  }

  test("R15S-01 (R15-03) daily roster budgets: an admin 200; the owner's remove and rotate are never counted", async () => {
    const { sp, adm, ed } = await team("Budget");
    const v = await h.member(sp.spaceId, "viewer"); assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(v, "viewer"), await sp.heads())])).status, 201);
    const [pa, ra] = await flood(sp, adm, 400, i => ({ type: "role", kid: v.kid, role: i % 2 ? "viewer" : "editor" }));
    assert.ok(ra && ra.status === 429 && ra.json.code === "roster_budget" && pa <= 200 && pa >= 176, `the admin stops at 200 (${pa})`);
    assert.equal((await sp.ops()).length, 4 + pa, "nothing stored past it");
    const before = (await sp.ops()).length;
    const rm = await op(sp, sp.keys, { type: "remove", kid: adm.kid, cutoff: {} }, await sp.heads());
    const rot = await op(sp, sp.keys, { type: "rotate", epoch: 2, wraps: { [sp.kid]: WRAP(sp.kid), [ed.kid]: WRAP(ed.kid), [v.kid]: WRAP(v.kid) } }, [rm.id]);
    const r = await post(sp, sp.token, [rm, rot]); assert.equal(r.status, 201, r.text); assert.equal((await sp.ops()).length, before + 2);
  });

  test("R15S-02 (R15-03) past the op limit the owner's remove and rotate still go in; an admin's op gets roster_full", async () => {
    const { sp, adm, ed } = await team("Full");
    const L = Roster.LIMITS, keep = L.MAX_OPS; L.MAX_OPS = (await sp.ops()).length + 4;
    try {
      const [p, r] = await flood(sp, adm, 10, i => ({ type: "role", kid: ed.kid, role: i % 2 ? "editor" : "viewer" }));
      assert.ok(r && r.status === 409 && r.json.code === "roster_full" && p === 0, `the admin's ops are refused once the roster is full (${p}, ${r && r.text})`);
      const [p2] = await flood(sp, adm, 4, i => ({ type: "role", kid: ed.kid, role: i % 2 ? "editor" : "viewer" })); assert.equal(p2, 4);
      const [p3, r3] = await flood(sp, adm, 1, () => ({ type: "role", kid: ed.kid, role: "viewer" })); assert.ok(p3 === 0 && r3.json.code === "roster_full");
      const rm = await op(sp, sp.keys, { type: "remove", kid: adm.kid, cutoff: {} }, await sp.heads());
      const rot = await op(sp, sp.keys, { type: "rotate", epoch: 2, wraps: { [sp.kid]: WRAP(sp.kid), [ed.kid]: WRAP(ed.kid) } }, [rm.id]);
      const ro = await post(sp, sp.token, [rm, rot]); assert.equal(ro.status, 201, "the owner's remove and rotate: " + ro.text);
      const st = await Roster.build("space:" + sp.spaceId, await sp.ops(), { genesis: sp.gen.id }); assert.ok(!st.isActive(adm.kid) && st.epoch === 2);
    } finally { L.MAX_OPS = keep; }
  });

  /** Red team R16-07: each member's device states the roster protocol it speaks (have.rv in a delta request; R17-01: in its signed HAVE). */
  async function speak(sp, members) {
    const SIG = "A".repeat(86) + "==", ch = "space:" + sp.spaceId;
    let r = await h.api("PUT", "/v1/data", { token: sp.token, body: { format: "trellis-sync-enc", v: 4, kind: "snap", ch, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", kid: sp.kid, sig: SIG } }); assert.equal(r.status, 200, r.text);
    const epoch = (await h.api("POST", "/v1/delta", { token: sp.token, body: { v: 1, enc: true, node: sp.node } })).json.epoch;
    for (const m of members) { const have = await require("../vendor/peer-proto.js").signHave({ devId: m.kid, node: m.node, vector: {}, low: {}, at: 1, ctr: 1, ch, rv: 2 }, signer(m.keys)); r = await h.api("POST", "/v1/delta", { token: m.token, body: { v: 1, enc: true, node: m.node, epoch, have } }); assert.equal(r.status, 200, r.text); }
  }
  test("R15S-03 (R15-03) the owner's checkpoint: the roster is pruned; a device pinned to the genesis computes the same roster; an op on old parents is refused; an admin's checkpoint is refused", async () => {
    const { sp, adm, ed } = await team("Checkpoint"); await speak(sp, [sp, adm, ed]);
    await flood(sp, adm, 40, i => ({ type: "role", kid: ed.kid, role: i % 2 ? "editor" : "viewer" }));
    const ch = "space:" + sp.spaceId; const all = await sp.ops(); const oldHeads = await sp.heads();
    const R = Roster.create(ch, { genesis: sp.gen.id }); await R.add(all); const before = await R.build();
    const b = await R.checkpointBody();
    const byAdm = await Roster.signOp({ ch, parents: b.parents, at: hlc(), op: b.op }, signer(adm.keys));
    const ra = await post(sp, adm.token, [byAdm]); assert.equal(ra.status, 403, ra.text); assert.equal((await sp.ops()).length, all.length, "nothing stored");
    const cp = await Roster.signOp({ ch, parents: b.parents, at: R.atFor(b.parents, hlc()), op: b.op }, signer(sp.keys));
    const r = await post(sp, sp.token, [cp]); assert.equal(r.status, 201, r.text);
    const now = await sp.ops(); assert.deepEqual(now.map(o => o.id).sort(), [sp.gen.id, cp.id].sort(), "pruned to the genesis and the checkpoint");
    const st = await Roster.build(ch, now, { genesis: sp.gen.id }); assert.equal(st.root, cp.id);
    assert.equal(Roster.canon(Roster.snapshotOf(st)), Roster.canon(Roster.snapshotOf(before)), "the same roster from what the server serves");
    assert.deepEqual(await sp.heads(), [cp.id]);
    // the admin's op on parents from before the checkpoint
    const late = await op(sp, adm.keys, { type: "role", kid: ed.kid, role: "commenter" }, oldHeads);
    const rl = await post(sp, adm.token, [late]); assert.equal(rl.status, 409, rl.text); assert.equal(rl.json.code, "roster_conflict");
    // on the new heads it goes in
    const ok = await op(sp, adm.keys, { type: "role", kid: ed.kid, role: "commenter" }, await sp.heads()); const rk = await post(sp, adm.token, [ok]); assert.equal(rk.status, 201, rk.text);
  });

  test("R15S-04 (R15-01) an op whose signer the roster does not hold is refused, never stored; heads are applied ops", async () => {
    const sp = await space("Strangers"); const pend = await h.member(sp.spaceId, "editor");
    const x = await op(sp, pend.keys, { type: "nodes", kid: pend.kid, add: ["px1"] }, await sp.heads());
    const r = await post(sp, pend.token, [x]); assert.equal(r.status, 403, r.text); assert.equal(r.json.code, "roster_refused");
    assert.equal((await sp.ops()).length, 1); assert.deepEqual(await sp.heads(), [sp.gen.id]);
    const forged = Object.assign({}, await op(sp, sp.keys, { type: "rotate", epoch: 2, wraps: {} }, await sp.heads()), { sig: Buffer.from(crypto.randomBytes(64)).toString("base64") });
    const rf = await post(sp, sp.token, [forged]); assert.equal(rf.status, 403); assert.equal(rf.json.reason, "bad_signature", "refused when added (R15-01), with its reason");
  });
});
