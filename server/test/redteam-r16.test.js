/* Red team R16 on the server (end-to-end encrypted spaces; src/space-e2e.js, src/delta.js, vendor/roster.js).
   R16S-08 (R16-08) a roster POST past the daily budget is refused before any signature is verified (the stored roster is
           verified once and kept per space); a member's refused roster POSTs are limited per minute (429 roster_rate)
   R16S-04 (R16-04) a HAVE with every request no longer rewrites the relay log (delta.json): statements live in haves.json,
           written only when a device's statement moves (or ten minutes after its last write), and are still returned
   R16S-07 (R16-07) the owner's checkpoint (and the pruning after it) waits until every active member's device has stated
           the roster protocol that knows checkpoints (have.rv 2 in its delta requests, signed since R17): 409 roster_old_clients before
   Run: cd server && node --test test/redteam-r16.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { startSpaces } = require("./helpers");
const Roster = require("../vendor/roster.js");

const signer = keys => ({ kid: keys.kid, sign: bytes => new Uint8Array(crypto.sign("sha256", Buffer.from(bytes), { key: keys.signKey, dsaEncoding: "ieee-p1363" })) });
let hlcN = 0;
const hlc = (ms = Date.now()) => (ms.toString(36).padStart(9, "0") + (++hlcN % 1679616).toString(36).padStart(4, "0")) + "srvtest";
const WRAP = k => "w1." + Buffer.from("wrap-for-" + k).toString("base64url") + ".aaaa.bbbb";

describe("red team R16: end-to-end encrypted spaces on the server", () => {
  let h, n = 0;
  before(async () => { h = await startSpaces(); });
  after(() => h.close());
  const roster = (sp, token) => h.api("GET", `/v1/spaces/${sp.spaceId}/roster`, { token });
  const post = (sp, token, ops) => h.api("POST", `/v1/spaces/${sp.spaceId}/roster`, { token, body: { ops } });
  const op = (sp, keys, body, parents, at) => Roster.signOp({ ch: "space:" + sp.spaceId, parents, at: at || hlc(), op: body }, signer(keys));
  async function space(name) {
    const sp = await h.mkSpace(name, { e2e: true, node: "r16own" + (++n) });
    const gen = await op(sp, sp.keys, { type: "genesis", admin: sp.kid, signPub: sp.keys.signPub, dhPub: sp.keys.dhPub, name, kind: "space", nodes: [sp.node], wrap: WRAP(sp.kid) }, []);
    const r = await post(sp, sp.token, [gen]); assert.equal(r.status, 201, r.text);
    sp.gen = gen; sp.heads = async () => (await roster(sp, sp.token)).json.heads; sp.ops = async () => (await roster(sp, sp.token)).json.ops;
    return sp;
  }
  const addOp = (m, role) => ({ type: "add", kid: m.kid, signPub: m.keys.signPub, dhPub: m.keys.dhPub, role, nodes: [m.node], name: role, wrap: WRAP(m.kid) });
  async function team(name) {
    const sp = await space(name); const adm = await h.member(sp.spaceId, "admin"); const ed = await h.member(sp.spaceId, "editor");
    assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(adm, "admin"), await sp.heads())])).status, 201);
    assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(ed, "editor"), await sp.heads())])).status, 201);
    return { sp, adm, ed };
  }
  async function flood(sp, who, count, body) {
    let heads = await sp.heads(), posted = 0;
    while (posted < count) {
      const batch = []; for (let i = 0; i < 16 && posted + batch.length < count; i++) { const x = await op(sp, who.keys, body(posted + i), heads); batch.push(x); heads = [x.id]; }
      const r = await post(sp, who.token, batch); if (r.status !== 201) return [posted, r];
      posted += batch.length;
    }
    return [posted, null];
  }

  test("R16S-04 (R16-04) HAVEs go to haves.json, written only when a statement moves; delta.json is not rewritten for them", async () => {
    const SIG = "A".repeat(86) + "==";
    const sp = await h.mkSpace("Haves16", { e2e: true, node: "hv16own" }); const ch = "space:" + sp.spaceId;
    const ed = await h.member(sp.spaceId, "editor"); const vw = await h.member(sp.spaceId, "viewer");
    let r = await h.api("PUT", "/v1/data", { token: ed.token, body: { format: "trellis-sync-enc", v: 4, kind: "snap", ch, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", kid: ed.kid, sig: SIG } }); assert.equal(r.status, 200, r.text);
    const epoch = (await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node } })).json.epoch;
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node, epoch, vector: {}, batch: { format: "trellis-sync-enc", v: 4, ch, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", node: ed.node, seq: 1, kid: ed.kid, sig: SIG } } }); assert.equal(r.status, 200, r.text);
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const deltaFile = walk(h.dataDir).find(f => path.basename(f) === "delta.json" && fs.readFileSync(f, "utf8").includes(ed.node));
    const hv = (ctr, low) => ({ devId: vw.kid, node: vw.node, vector: {}, low: { [ed.node]: low }, at: 1, ctr, ch, sig: SIG });
    const body = (ctr, low) => ({ v: 1, enc: true, node: vw.node, epoch, vector: { [ed.node]: 1 }, have: hv(ctr, low) });
    r = await h.api("POST", "/v1/delta", { token: vw.token, body: body(1, 1000) }); assert.equal(r.status, 200, r.text);
    const havesFile = path.join(path.dirname(deltaFile), "haves.json"); assert.ok(fs.existsSync(havesFile), "haves.json written");
    const m0 = fs.statSync(deltaFile).mtimeMs, h0 = fs.statSync(havesFile).mtimeMs; let wrote = 0;
    for (let i = 2; i <= 12; i++) { await new Promise(res => setTimeout(res, 3)); r = await h.api("POST", "/v1/delta", { token: vw.token, body: body(i, 1000) }); assert.equal(r.status, 200, r.text); if (fs.statSync(deltaFile).mtimeMs !== m0) wrote++; }
    assert.equal(wrote, 0, "the relay log is not rewritten for HAVEs");
    assert.equal(fs.statSync(havesFile).mtimeMs, h0, "an unchanged statement (a new counter only) is not written");
    assert.equal(r.json.haves.find(x => x.devId === vw.kid).ctr, 12, "the newest statement is returned");
    assert.ok(!JSON.parse(fs.readFileSync(deltaFile, "utf8")).haves, "delta.json holds no HAVEs");
    await new Promise(res => setTimeout(res, 3)); r = await h.api("POST", "/v1/delta", { token: vw.token, body: body(13, 2000) }); assert.equal(r.status, 200);
    assert.ok(fs.statSync(havesFile).mtimeMs !== h0, "a statement that moved is written"); assert.equal(JSON.parse(fs.readFileSync(havesFile, "utf8")).haves[vw.kid].h.low[ed.node], 2000);
  });

  test("R16S-07 (R16-07) no checkpoint while a member's device has not stated the roster protocol that knows checkpoints", async () => {
    const { sp, adm, ed } = await team("Gate"); const ch = "space:" + sp.spaceId;
    const body = async () => { const R = Roster.create(ch, { genesis: sp.gen.id }); await R.add(await sp.ops()); await R.build(); const b = await R.checkpointBody(); return Roster.signOp({ ch, parents: b.parents, at: R.atFor(b.parents, hlc()), op: b.op }, signer(sp.keys)); };
    let r = await post(sp, sp.token, [await body()]);
    assert.equal(r.status, 409, r.text); assert.equal(r.json.code, "roster_old_clients"); assert.equal((await sp.ops()).length, 3, "nothing pruned");
    const SIG = "A".repeat(86) + "==";
    r = await h.api("PUT", "/v1/data", { token: sp.token, body: { format: "trellis-sync-enc", v: 4, kind: "snap", ch, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", kid: sp.kid, sig: SIG } }); assert.equal(r.status, 200, r.text);
    const epoch = (await h.api("POST", "/v1/delta", { token: sp.token, body: { v: 1, enc: true, node: sp.node } })).json.epoch;
    // (red team R17-01: rv is taken only from a HAVE signed by the member's own key, with rv in it)
    const speak = async (m, rv) => { const have = await require("../vendor/peer-proto.js").signHave({ devId: m.kid, node: m.node, vector: {}, low: {}, at: 1, ctr: Date.now(), ch, rv }, signer(m.keys)); const x = await h.api("POST", "/v1/delta", { token: m.token, body: { v: 1, enc: true, node: m.node, epoch, have } }); assert.equal(x.status, 200, x.text); };
    await speak(sp, 2); await speak(adm, 2); await speak(ed, 1);
    r = await post(sp, sp.token, [await body()]); assert.equal(r.status, 409, "the editor's device is older"); assert.deepEqual(r.json.members, ["editor"]);
    await speak(ed, 2);
    r = await post(sp, sp.token, [await body()]); assert.equal(r.status, 201, r.text); assert.equal((await sp.ops()).length, 2, "pruned to the genesis and the checkpoint");
  });

  test("R16S-08 (R16-08) past the daily budget a roster POST is refused before any verification; refused POSTs are rate-limited per member", async () => {
    const { sp, adm, ed } = await team("Rate");
    const [pa, ra] = await flood(sp, adm, 400, i => ({ type: "role", kid: ed.kid, role: i % 2 ? "editor" : "viewer" }));
    assert.ok(ra && ra.status === 429 && ra.json.code === "roster_budget", `the admin's budget is spent (${pa})`);
    const create = Roster.create; let made = 0; Roster.create = (...a) => { made++; return create(...a); };
    const codes = [];
    try {
      for (let i = 0; i < 40; i++) { const r = await post(sp, adm.token, [await op(sp, adm.keys, { type: "role", kid: ed.kid, role: "viewer" }, await sp.heads())]); codes.push(r.json && r.json.code); }
    } finally { Roster.create = create; }
    assert.equal(made, 0, "no roster rebuilt (no signature verified again) for a POST past the budget");
    const refused = codes.filter(c => c), first = codes.indexOf("roster_rate");
    assert.ok(refused.slice(0, 19).every(c => c === "roster_budget") && first >= 0, JSON.stringify(codes));
    assert.equal(codes.slice(0, first).filter(c => c === "roster_budget").length, 19, "after 20 refused POSTs in a minute (the flood's and 19 more) the next is rate-limited");
    // the owner is not held back by the admin's refusals
    const v = await h.member(sp.spaceId, "viewer");
    assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(v, "viewer"), await sp.heads())])).status, 201);
  });
});
