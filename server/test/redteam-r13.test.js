/* Red team R13 on the server (end-to-end encrypted spaces; src/space-e2e.js, src/spaces.js, src/delta.js, vendor/roster.js).
   R13S-01 (R13-01) the roster the server keeps refuses an op whose HLC is not later than its parents', and a removed
           member's op on old parents (a colluding device posting it with a still-valid token is refused as well)
   R13S-02 (R13-02) a join proof in the second format (bound to the invite and its role) is kept; anything else is refused
   R13S-03 (R13-07) REST and search routes are refused (409 encrypted) for member tokens in an e2e space, before and after
           its first sealed snapshot; a plain space is unchanged
   R13S-04 (R13-05) the encrypted relay's answer names its HAVE (have), apart from the vector that echoes the position asked
   Run: cd server && node --test test/redteam-r13.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startSpaces } = require("./helpers");
const Roster = require("../vendor/roster.js");

const signer = keys => ({ kid: keys.kid, sign: bytes => new Uint8Array(crypto.sign("sha256", Buffer.from(bytes), { key: keys.signKey, dsaEncoding: "ieee-p1363" })) });
let hlcN = 0;
const hlc = (ms = Date.now()) => (ms.toString(36).padStart(9, "0") + (++hlcN).toString(36).padStart(4, "0")) + "srvtest";
const WRAP = k => "w1." + Buffer.from("wrap-for-" + k).toString("base64url") + ".aaaa.bbbb";

describe("red team R13: end-to-end encrypted spaces on the server", () => {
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
    return sp;
  }
  const addOp = async (sp, by, m, role) => op(sp, by, { type: "add", kid: m.kid, signPub: m.keys.signPub, dhPub: m.keys.dhPub, role, nodes: [m.node], name: role, wrap: WRAP(m.kid) }, await sp.heads());

  test("R13S-01 (R13-01, R14-11) an op stamped before its parent is ordered after it; a removed admin's op on old parents is refused", async () => {
    const sp = await space("Order");
    const ad = await h.member(sp.spaceId, "pending"); const ed = await h.member(sp.spaceId, "pending"); const z = await h.member(sp.spaceId, "pending");
    const addAd = await addOp(sp, sp.keys, ad, "admin"); assert.equal((await post(sp, sp.token, [addAd])).status, 201);
    // back-dated behind its parent: ordered just past it, not refused (red team R14-11: rosters written at 089888a stamped
    // the signer's wall clock; authority comes from the causal past, so stamping early wins nothing)
    const back = await op(sp, ad.keys, { type: "add", kid: ed.kid, signPub: ed.keys.signPub, dhPub: ed.keys.dhPub, role: "editor", nodes: [ed.node], wrap: WRAP(ed.kid) }, [addAd.id], hlc(1000));
    const r1 = await post(sp, ad.token, [back]); assert.equal(r1.status, 201, r1.text);
    // the owner removes the admin; an add by the admin on its own add (forward-dated, so its HLC is valid) is revoked
    const rm = await op(sp, sp.keys, { type: "remove", kid: ad.kid, cutoff: {} }, await sp.heads()); assert.equal((await post(sp, sp.token, [rm])).status, 201);
    const late = await op(sp, ad.keys, { type: "add", kid: z.kid, signPub: z.keys.signPub, dhPub: z.keys.dhPub, role: "editor", nodes: [z.node], wrap: WRAP(z.kid) }, [addAd.id], Roster.atAfter(hlc(), [addAd.at]));
    const st = await Roster.build("space:" + sp.spaceId, (await roster(sp, sp.token)).json.ops.concat([late]), { genesis: (await roster(sp, sp.token)).json.genesis });
    assert.equal(st.member(z.kid), null); assert.ok(["revoked", "signer"].includes(st.ignored.get(late.id)), st.ignored.get(late.id));
    const r2 = await post(sp, ad.token, [late]); assert.notEqual(r2.status, 201, "the removed admin's token posts nothing");
  });

  test("R13S-02 (R13-02) join proofs: the second format is kept for the admins' devices; malformed ones are refused", async () => {
    const sp = await space("Proofs");
    const kw = "i2.1.editor." + "a".repeat(16) + "." + "b".repeat(40);
    const inv = await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "editor", mode: "link", keyWrap: kw } });
    assert.equal(inv.status, 201, inv.text);
    const jk = h.keys(); const proof = "p2.1." + "t".repeat(22) + "." + "c".repeat(43);
    const bad = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "L", node: "lnk" + (++n), signPub: jk.signPub, dhPub: jk.dhPub, proof: "p2.1.short." + "c".repeat(43) } });
    assert.equal(bad.status, 400);
    const j = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "L", node: "lnk" + (++n), signPub: jk.signPub, dhPub: jk.dhPub, proof } });
    assert.equal(j.status, 201, j.text);
    const v = await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: sp.token });
    assert.equal(v.json.members.find(m => m.kid === jk.kid).proof, proof);
  });

  test("R13S-03 (R13-07) REST and search routes are refused for member tokens in an e2e space, before and after its first sealed snapshot", async () => {
    const sp = await space("Rest");
    const ed = await h.member(sp.spaceId, "editor");
    for (const tok of [sp.token, ed.token]) {
      for (const [m, p, body] of [["POST", "/v1/tasks", { title: "plaintext in an e2e space" }], ["GET", "/v1/tasks"], ["GET", "/v1/search?q=plaintext"], ["POST", "/v1/projects", { name: "p" }], ["GET", "/v1/pages"]]) {
        const r = await h.api(m, p, { token: tok, body }); assert.equal(r.status, 409, `${m} ${p}: ${r.text}`); assert.equal(r.json.code, "encrypted");
      }
    }
    const g = await h.api("GET", "/v1/data", { token: ed.token }); assert.ok(!g.text.includes("plaintext in an e2e space"));
    // a plain space: REST stays open to an editor
    const plain = await h.mkSpace("Plain", { node: "pl" + (++n) }); const ped = await h.member(plain.spaceId, "editor");
    const pr = await h.api("POST", "/v1/tasks", { token: ped.token, body: { title: "plain task" } }); assert.equal(pr.status, 201, pr.text);
  });

  test("R13S-04 (R13-05) the encrypted relay names its HAVE apart from the echoed position", async () => {
    const sp = await space("Relay");
    // an empty e2e space's relay: the first answer is a fallback; after a sealed snapshot the relay answers with have
    const snapEnv = { format: "trellis-sync-enc", v: 4, kind: "snap", ch: "space:" + sp.spaceId, epoch: 1, iv: "A".repeat(16), data: Buffer.from("x".repeat(40)).toString("base64"), kid: sp.kid, sig: "A".repeat(86) + "==" };
    const put = await h.api("PUT", "/v1/data?delta=" + sp.node + ":0", { token: sp.token, body: snapEnv }); assert.equal(put.status, 200, put.text);
    const f = await h.api("POST", "/v1/delta", { token: sp.token, body: { v: 1, enc: true, node: sp.node } });
    const epoch = f.json.epoch; assert.ok(epoch, f.text);
    const r = await h.api("POST", "/v1/delta", { token: sp.token, body: { v: 1, enc: true, node: sp.node, epoch, vector: { zzfar: 1e12 } } });
    assert.equal(r.status, 200, r.text); assert.ok(r.json.have && typeof r.json.have === "object", "have: " + r.text);
    assert.equal(r.json.vector.zzfar, 1e12, "the vector echoes the position asked"); assert.equal(r.json.have.zzfar, undefined, "have names only what the relay holds");
  });
});
