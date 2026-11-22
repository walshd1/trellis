/* Red team R17 on the server (end-to-end encrypted spaces; src/space-e2e.js, src/spaces.js).
   R17S-03 (R17-03) a member's batch or snapshot sealed under an epoch the roster has not reached (no rotation made it) is
           refused (409 e2e_epoch), so it never reaches the other devices as a "newer key" claim; after a rotation the new
           epoch is taken
   R17S-01 (R17-01) the roster protocol a member's device states (have.rv) is taken only from a HAVE whose signature by its
           own key verifies, and only upward: an unsigned or forged rv is ignored, a lower one never lowers it; the
           checkpoint gate holds the owner's checkpoint at most 14 days from the first one it held (cpAsk), then lets it in
   R18S-I2 (red team R18 info) a sealed comment under an unreached epoch is refused like a batch
   Run: cd server && node --test test/redteam-r17.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startSpaces } = require("./helpers");
const Roster = require("../vendor/roster.js");
const PP = require("../vendor/peer-proto.js");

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

  test("R18S-I2 a sealed comment under an epoch the roster has not reached is refused (409 e2e_epoch)", async () => {
    const { sp, ed, ch } = await team("Cmt18");
    const env = (epoch, ctr) => ({ format: "trellis-space-cmt", v: 1, ch, epoch, kid: ed.kid, ctr, iv: "aXZpdml2aXZpdml2", data: "c2VhbGVkLWNvbW1lbnQ=", sig: SIG });
    const pc = body => h.api("POST", `/v1/spaces/${sp.spaceId}/comments`, { token: ed.token, body });
    let r = await pc({ sealed: env(99, 1) }); assert.equal(r.status, 409, r.text); assert.equal(r.json.code, "e2e_epoch");
    r = await pc({ sealed: env(2, 2) }); assert.equal(r.status, 409, r.text);
    r = await pc({ sealed: env(1, 3) }); assert.equal(r.status, 201, r.text);
  });

  const fs = require("node:fs"); const path = require("node:path");
  const spaceJson = sp => JSON.parse(fs.readFileSync(path.join(h.dataDir, crypto.createHash("sha256").update("space:" + sp.spaceId).digest("hex"), "space.json"), "utf8"));
  let ctr = 0;
  /** member m states rv in its delta request: signed in its HAVE (o.signed), or appended unsigned (a device before R17), or
      signed by another key (o.forged). */
  async function speak(m, ch, rv, o = {}) {
    const base = { devId: m.kid, node: m.node, vector: {}, low: {}, at: clockMs, ctr: clockMs + (++ctr), ch };
    const keys = o.forged ? h.keys() : m.keys;
    const have = o.unsigned ? Object.assign(await PP.signHave(base, signer(keys)), { rv }) : await PP.signHave(Object.assign(base, { rv }), signer(keys));
    const r = await h.api("POST", "/v1/delta", { token: m.token, body: { v: 1, enc: true, node: m.node, epoch: await relayEpoch(m), have } });
    assert.equal(r.status, 200, r.text);
  }
  const cpBody = async (sp, ch) => { const R = Roster.create(ch, { genesis: sp.gen.id }); await R.add(await sp.ops()); await R.build(); const b = await R.checkpointBody(); return Roster.signOp({ ch, parents: b.parents, at: R.atFor(b.parents, hlc(clockMs)), op: b.op }, signer(sp.keys)); };
  const rvs = sp => Object.values(spaceJson(sp).members).map(m => m.rv);

  test("R17S-01 (R17-01) rv only from a verified signed HAVE, never lowered: an unsigned, forged or lower rv changes nothing", async () => {
    const { sp, adm, ed, ch } = await team("Rv17");
    for (const m of [sp, adm, ed]) await speak(m, ch, 2, { unsigned: true });
    assert.deepEqual(rvs(sp), [undefined, undefined, undefined], "an unsigned rv is not taken");
    await speak(ed, ch, 2, { forged: true }); assert.equal(spaceJson(sp).members[ed.memberId].rv, undefined, "nor one signed by another key");
    for (const m of [sp, adm, ed]) await speak(m, ch, 2);
    assert.deepEqual(rvs(sp), [2, 2, 2], "a signed rv is taken");
    await speak(ed, ch, 1); await speak(ed, ch, 1, { unsigned: true });
    assert.equal(spaceJson(sp).members[ed.memberId].rv, 2, "a lower rv (signed or not) never lowers it");
    const r = await post(sp, sp.token, [await cpBody(sp, ch)]); assert.equal(r.status, 201, r.text);
  });

  test("R17S-01b (R17-01) a member that never states rv holds the owner's checkpoint for 14 days from the first refusal, not forever", async () => {
    const { sp, adm, ed, ch } = await team("Notice17");
    for (const m of [sp, adm]) await speak(m, ch, 2);
    const t0 = clockMs;
    let r = await post(sp, sp.token, [await cpBody(sp, ch)]);
    assert.equal(r.status, 409, r.text); assert.equal(r.json.code, "roster_old_clients"); assert.deepEqual(r.json.members, ["editor"]); assert.equal(r.json.until, t0 + 14 * 86400000);
    assert.equal(spaceJson(sp).cpAsk, t0, "the first refusal is kept");
    clockMs = t0 + 13 * 86400000;
    r = await post(sp, sp.token, [await cpBody(sp, ch)]); assert.equal(r.status, 409, "within the notice period"); assert.equal(r.json.until, t0 + 14 * 86400000, "the notice runs from the first refusal");
    await speak(ed, ch, 1); // (a lower protocol, signed: kept, and still old)
    clockMs = t0 + 14 * 86400000 + 1000;
    r = await post(sp, sp.token, [await cpBody(sp, ch)]); assert.equal(r.status, 201, r.text);
    assert.equal((await sp.ops()).length, 2, "pruned"); assert.equal(spaceJson(sp).cpAsk, undefined, "the notice is spent");
    clockMs = T0;
  });
});
