/* Step P5 on the server: the encrypted relay of an end-to-end encrypted space relays its members' signed HAVE statements
   (docs/P2P-MULTIUSER-PLAN.md 1.6, 2.4; src/delta.js takeHave, src/space-e2e.js checkSync). The server never reads them:
   it keeps the latest per device (by its counter) and hands them all back; the devices verify them (app/test/p2p-gc.test.js
   GC-06).
   DH-01 a member's own statement for this space is kept and returned to every member; an older counter does not replace it
   DH-02 another member's statement, one for another space, a malformed one, and one in a plain space are refused
   Run: cd server && node --test test/delta-haves.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startSpaces } = require("./helpers");

const SIG = "A".repeat(86) + "==";

describe("encrypted relay: HAVE statements (P5)", () => {
  let h;
  before(async () => { h = await startSpaces(); });
  after(() => h.close());
  const snap4 = (sp, kid) => ({ format: "trellis-sync-enc", v: 4, kind: "snap", ch: "space:" + sp.spaceId, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", kid, sig: SIG });
  const have = (sp, kid, node, ctr, extra) => Object.assign({ devId: kid, node, vector: {}, low: { [node]: 1000 }, at: 1, ctr, ch: "space:" + sp.spaceId, sig: SIG }, extra || {});
  async function relay(name) {
    const sp = await h.mkSpace(name, { e2e: true, node: "hv" + name.toLowerCase() });
    const ed = await h.member(sp.spaceId, "editor");
    let r = await h.api("PUT", "/v1/data", { token: ed.token, body: snap4(sp, ed.kid) }); assert.equal(r.status, 200, r.text);
    const epoch = (await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node } })).json.epoch;
    return { sp, ed, epoch };
  }

  test("DH-01 a member's own statement is kept and returned to every member; an older counter does not replace it", async () => {
    const { sp, ed, epoch } = await relay("Haves");
    const vw = await h.member(sp.spaceId, "viewer");
    let r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch, have: have(sp, ed.kid, ed.node, 5) } });
    assert.equal(r.status, 200, r.text); assert.ok(r.json.haves.some(x => x.devId === ed.kid && x.ctr === 5));
    r = await h.api("POST", "/v1/delta", { token: vw.token, body: { v: 1, enc: true, node: vw.node, epoch, have: have(sp, vw.kid, vw.node, 2) } });
    assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.haves.map(x => x.devId).sort(), [ed.kid, vw.kid].sort(), "a viewer (pull only) relays its statement too");
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch, have: have(sp, ed.kid, ed.node, 3) } });
    assert.equal(r.json.haves.find(x => x.devId === ed.kid).ctr, 5, "an older statement does not replace a newer one");
    r = await h.api("POST", "/v1/delta", { token: sp.token, body: { v: 1, enc: true, node: sp.node, epoch } });
    assert.equal(r.json.haves.length, 2, "the owner reads both");
  });

  test("DH-02 another member's statement, another space's, a malformed one, and one in a plain space are refused", async () => {
    const { sp, ed, epoch } = await relay("Refuse");
    let r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch, have: have(sp, sp.kid, ed.node, 9) } });
    assert.equal(r.status, 403); assert.equal(r.json.code, "roster_signer");
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch, have: have(sp, ed.kid, ed.node, 9, { ch: "space:AAAAAAAAAAAAAAAAAAAAAA" }) } });
    assert.equal(r.status, 400);
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch, have: have(sp, ed.kid, ed.node, "x") } });
    assert.equal(r.status, 400, "a statement without a counter");
    const plain = await h.mkSpace("Plain", { node: "hvplain" });
    r = await h.api("POST", "/v1/delta", { token: plain.token, body: { v: 1, enc: true, node: plain.node, have: have(plain, "a".repeat(26), plain.node, 1) } });
    assert.equal(r.status, 400, "HAVE statements are for e2e spaces only");
  });
});
