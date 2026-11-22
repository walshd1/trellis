/* Red team R17 on the server (end-to-end encrypted spaces; src/space-e2e.js, src/spaces.js).
   R17S-03 (R17-03) a member's batch or snapshot sealed under an epoch the roster has not reached (no rotation made it) is
           refused (409 e2e_epoch), so it never reaches the other devices as a "newer key" claim; after a rotation the new
           epoch is taken
   Run: cd server && node --test test/redteam-r17.test.js */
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
const SIG = "A".repeat(86) + "==";

describe("red team R17: end-to-end encrypted spaces on the server", () => {
  let h, n = 0;
  const T0 = Date.UTC(2026, 10, 22, 9); let clockMs = T0;
  before(async () => { h = await startSpaces({}, { clock: () => new Date(clockMs) }); });
  after(() => h.close());
  const roster = (sp, token) => h.api("GET", `/v1/spaces/${sp.spaceId}/roster`, { token });
  const post = (sp, token, ops) => h.api("POST", `/v1/spaces/${sp.spaceId}/roster`, { token, body: { ops } });
  const op = (sp, keys, body, parents) => Roster.signOp({ ch: "space:" + sp.spaceId, parents, at: hlc(clockMs), op: body }, signer(keys));
  async function team(name) {
    const sp = await h.mkSpace(name, { e2e: true, node: "r17own" + (++n) });
    const gen = await op(sp, sp.keys, { type: "genesis", admin: sp.kid, signPub: sp.keys.signPub, dhPub: sp.keys.dhPub, name, kind: "space", nodes: [sp.node], wrap: WRAP(sp.kid) }, []);
    assert.equal((await post(sp, sp.token, [gen])).status, 201);
    sp.gen = gen; sp.heads = async () => (await roster(sp, sp.token)).json.heads; sp.ops = async () => (await roster(sp, sp.token)).json.ops;
    const adm = await h.member(sp.spaceId, "admin"); const ed = await h.member(sp.spaceId, "editor");
    for (const [m, role] of [[adm, "admin"], [ed, "editor"]]) assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, { type: "add", kid: m.kid, signPub: m.keys.signPub, dhPub: m.keys.dhPub, role, nodes: [m.node], name: role, wrap: WRAP(m.kid) }, await sp.heads())])).status, 201);
    return { sp, adm, ed, ch: "space:" + sp.spaceId };
  }
  const relayEpoch = async m => (await h.api("POST", "/v1/delta", { token: m.token, body: { v: 1, enc: true, node: m.node } })).json.epoch;
  const batch = (ch, m, epoch, seq) => ({ format: "trellis-sync-enc", v: 4, ch, epoch, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", node: m.node, seq, kid: m.kid, sig: SIG });
  const snap = (ch, m, epoch) => ({ format: "trellis-sync-enc", v: 4, kind: "snap", ch, epoch, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", kid: m.kid, sig: SIG });

  test("R17S-03 (R17-03) a batch or snapshot under an epoch the roster has not reached is refused; after a rotation it is taken", async () => {
    const { sp, adm, ed, ch } = await team("Epoch17");
    let r = await h.api("PUT", "/v1/data", { token: ed.token, body: snap(ch, ed, 2) });
    assert.equal(r.status, 409, r.text); assert.equal(r.json.code, "e2e_epoch");
    r = await h.api("PUT", "/v1/data", { token: ed.token, body: snap(ch, ed, 1) }); assert.equal(r.status, 200, r.text);
    for (const [m, ep] of [[ed, 2], [adm, 99]]) {
      r = await h.api("POST", "/v1/delta", { token: m.token, body: { v: 1, enc: true, node: m.node, epoch: await relayEpoch(m), vector: {}, batch: batch(ch, m, ep, 1) } });
      assert.equal(r.status, 409, r.text); assert.equal(r.json.code, "e2e_epoch", "an editor's and an admin's fabricated epoch alike");
    }
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch: await relayEpoch(ed), vector: {}, batch: batch(ch, ed, 1, 1) } }); assert.equal(r.status, 200, r.text);
    // the owner rotates: epoch 2 is taken, 3 is not
    const rot = await op(sp, sp.keys, { type: "rotate", epoch: 2, wraps: { [sp.kid]: WRAP(sp.kid), [adm.kid]: WRAP(adm.kid), [ed.kid]: WRAP(ed.kid) } }, await sp.heads());
    r = await post(sp, sp.token, [rot]); assert.equal(r.status, 201, r.text);
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch: await relayEpoch(ed), vector: {}, batch: batch(ch, ed, 2, 2) } }); assert.equal(r.status, 200, r.text);
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch: await relayEpoch(ed), vector: {}, batch: batch(ch, ed, 3, 3) } }); assert.equal(r.status, 409, r.text);
  });
});
