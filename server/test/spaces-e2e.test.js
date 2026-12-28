/* End-to-end encrypted shared spaces on the server (docs/P2P-MULTIUSER-PLAN.md 2.4, step S8; src/space-e2e.js).
   SE2-01 an e2e space needs the owner's keys; only the owner posts the genesis; keys/mine reads the signed wraps
   SE2-02 roster operations: posted by their own signer only; a bad signature, a missing parent or a role the signer lacks is
          refused and nothing is stored
   SE2-03 approve-mode join: a pending member with keys; an editor cannot let it in, an admin's signed add does (space.json
          follows, the plain approve route is refused); an add for a key no member has is refused
   SE2-04 removal: signed remove + rotate; the removed member's token is revoked at once, keys/mine gives it nothing, the
          others get epoch 2; plain removal of another active member and plain role changes are refused
   SE2-05 what a member's sync request may carry: v4 envelopes of its own kid in an e2e space; v4 batches refused in plain spaces
   SE2-06 sealed comment operations: commenter and up, own kid only, stored opaquely, read with ?since=
   SE2-07 sealed live messages: relayed in e2e spaces only, w (editing) needs editor, `to` reaches one member, nothing kept
   SE2-08 link invites of an e2e space: the preview names the key wrap (epoch, role, tag) and never hands it out; the join
          brings it; a used-up or revoked invite keeps no wrap; the joiner's proof is kept and shown to members
   SE2-09 a hosted organisation's removal (removeLibraryMembers): token revoked, pending member gone, the space shows a
          re-key due (rekey) to every member until an admin's device signs the removal and a rotation
   Run: cd server && node --test test/spaces-e2e.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { startSpaces, deviceKeys } = require("./helpers");
const Roster = require("../vendor/roster.js");

const nsOf = id => crypto.createHash("sha256").update("space:" + id).digest("hex");
const signer = keys => ({ kid: keys.kid, sign: bytes => new Uint8Array(crypto.sign("sha256", Buffer.from(bytes), { key: keys.signKey, dsaEncoding: "ieee-p1363" })) });
let hlcN = 0;
const hlc = () => (Date.now().toString(36).padStart(9, "0") + (++hlcN).toString(36).padStart(4, "0")) + "srvtest";
const WRAP = k => "w1." + Buffer.from("wrap-for-" + k).toString("base64url") + ".aaaa.bbbb";
const SIG = "A".repeat(86) + "==";

describe("end-to-end encrypted spaces (S8): server", () => {
  let h, n = 0;
  before(async () => { h = await startSpaces(); });
  after(() => h.close());
  const roster = (sp, token) => h.api("GET", `/v1/spaces/${sp.spaceId}/roster`, { token });
  const post = (sp, token, ops) => h.api("POST", `/v1/spaces/${sp.spaceId}/roster`, { token, body: { ops } });
  const mine = (sp, token) => h.api("GET", `/v1/spaces/${sp.spaceId}/keys/mine`, { token });
  async function op(sp, keys, body, parents) { return Roster.signOp({ ch: "space:" + sp.spaceId, parents, at: hlc(), op: body }, signer(keys)); }
  /** An e2e space with its genesis posted: {sp, gen, heads()}. */
  async function space(name) {
    const sp = await h.mkSpace(name, { e2e: true, node: "own" + (++n) });
    const gen = await op(sp, sp.keys, { type: "genesis", admin: sp.kid, signPub: sp.keys.signPub, dhPub: sp.keys.dhPub, name, kind: "space", nodes: [sp.node], wrap: WRAP(sp.kid) }, []);
    const r = await post(sp, sp.token, [gen]); assert.equal(r.status, 201, r.text);
    sp.heads = async () => (await roster(sp, sp.token)).json.heads;
    return sp;
  }
  async function addOp(sp, by, m, role) { return op(sp, by, { type: "add", kid: m.kid, signPub: m.keys.signPub, dhPub: m.keys.dhPub, role, nodes: [m.node], name: role, wrap: WRAP(m.kid) }, await sp.heads()); }

  test("SE2-01 an e2e space needs the owner's keys; only the owner posts the genesis; keys/mine reads the signed wraps", async () => {
    const noKeys = await h.api("POST", "/v1/spaces", { body: { name: "x", node: "nk1", e2e: true } });
    assert.equal(noKeys.status, 400); assert.equal(noKeys.json.code, "e2e_keys");
    const sp = await h.mkSpace("Sealed", { e2e: true, node: "own" + (++n) });
    const stored = JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(sp.spaceId), "space.json"), "utf8"));
    assert.equal(stored.members[sp.memberId].kid, sp.kid, "the owner's kid is kept");
    assert.deepEqual((await roster(sp, sp.token)).json.ops, []);
    const ed = await h.member(sp.spaceId, "editor");
    // an editor's genesis (its own key) is refused: the owner starts the roster
    const g2 = await op(sp, ed.keys, { type: "genesis", admin: ed.kid, signPub: ed.keys.signPub, dhPub: ed.keys.dhPub, name: "x", kind: "space" }, []);
    const r2 = await post(sp, ed.token, [g2]); assert.equal(r2.status, 403); assert.equal(r2.json.code, "roster_refused");
    const before = await post(sp, sp.token, [await op(sp, sp.keys, { type: "rotate", epoch: 2, wraps: {} }, [g2.id])]);
    assert.equal(before.status, 409, "nothing before the genesis");
    const gen = await op(sp, sp.keys, { type: "genesis", admin: sp.kid, signPub: sp.keys.signPub, dhPub: sp.keys.dhPub, name: "Sealed", kind: "space", nodes: [sp.node], wrap: WRAP(sp.kid) }, []);
    assert.equal((await post(sp, sp.token, [gen])).status, 201);
    assert.equal((await post(sp, sp.token, [gen])).status, 409, "one genesis");
    const k = await mine(sp, sp.token); assert.equal(k.status, 200);
    assert.deepEqual(k.json, { kid: sp.kid, epoch: 1, wraps: { 1: WRAP(sp.kid) } });
    assert.deepEqual((await mine(sp, ed.token)).json.wraps, {}, "an editor not in the roster has no wrap");
    const plain = await h.mkSpace("Plain");
    assert.equal((await roster(plain, plain.token)).status, 404, "a plain space has no roster");
  });

  test("SE2-02 roster operations: own signer only; bad signature, missing parent, missing role: refused, nothing stored", async () => {
    const sp = await space("Ops");
    const ed = await h.member(sp.spaceId, "editor");
    const a = await addOp(sp, sp.keys, ed, "editor");
    const r1 = await post(sp, ed.token, [a]); assert.equal(r1.status, 403); assert.equal(r1.json.code, "roster_signer", "the owner's op posted by someone else");
    const forged = Object.assign({}, a, { sig: Buffer.from(crypto.randomBytes(64)).toString("base64") });
    const r2 = await post(sp, sp.token, [forged]); assert.equal(r2.status, 403); assert.equal(r2.json.code, "roster_refused");
    const orphan = await op(sp, sp.keys, { type: "rotate", epoch: 2, wraps: {} }, ["f".repeat(64)]);
    const r3 = await post(sp, sp.token, [orphan]); assert.equal(r3.status, 409); assert.equal(r3.json.code, "roster_parents");
    // the editor (in the roster) cannot rotate or add
    assert.equal((await post(sp, sp.token, [a])).status, 201);
    const rot = await op(sp, ed.keys, { type: "rotate", epoch: 2, wraps: {} }, await sp.heads());
    const r4 = await post(sp, ed.token, [rot]); assert.equal(r4.status, 403); assert.equal(r4.json.code, "roster_refused");
    const ops = (await roster(sp, sp.token)).json.ops; assert.equal(ops.length, 2, "only the genesis and the add are stored");
    const bad = await h.api("POST", `/v1/spaces/${sp.spaceId}/roster`, { token: sp.token, body: { ops: ["{".repeat(50)] } });
    assert.equal(bad.status, 400, "depth-checked before parsing");
  });

  test("SE2-03 approve-mode join: pending with keys; an editor cannot let it in; an admin's signed add does; unknown keys refused", async () => {
    const sp = await space("Approve");
    const adm = await h.member(sp.spaceId, "admin"); const ed = await h.member(sp.spaceId, "editor");
    assert.equal((await post(sp, sp.token, [await addOp(sp, sp.keys, adm, "admin")])).status, 201);
    assert.equal((await post(sp, sp.token, [await addOp(sp, sp.keys, ed, "editor")])).status, 201);
    const inv = await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "editor", mode: "approve" } });
    const jk = deviceKeys();
    const nk = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "No keys", node: "jn0" } });
    assert.equal(nk.status, 400, "joining an e2e space needs keys"); assert.equal(nk.json.code, "e2e_keys");
    const j = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "Joiner", node: "jn1", signPub: jk.signPub, dhPub: jk.dhPub } });
    assert.equal(j.status, 201); assert.equal(j.json.status, "pending");
    const v = await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: adm.token });
    const p = v.json.pending.find(x => x.id === j.json.memberId); assert.equal(p.kid, jk.kid, "admins see the pending member's keys"); assert.deepEqual(p.nodes, ["jn1"]);
    const plain = await h.api("POST", `/v1/spaces/${sp.spaceId}/members/${j.json.memberId}`, { token: adm.token, body: { approve: true } });
    assert.equal(plain.status, 409); assert.equal(plain.json.code, "e2e_roster");
    const joiner = { kid: jk.kid, keys: jk, node: "jn1" };
    const byEd = await post(sp, ed.token, [await addOp(sp, ed.keys, joiner, "editor")]); assert.equal(byEd.status, 403); assert.equal(byEd.json.code, "roster_refused");
    const wrongNode = await post(sp, adm.token, [await addOp(sp, adm.keys, Object.assign({}, joiner, { node: "zz9" }), "editor")]); assert.equal(wrongNode.status, 409); assert.equal(wrongNode.json.code, "roster_node");
    const ok = await post(sp, adm.token, [await addOp(sp, adm.keys, joiner, "editor")]); assert.equal(ok.status, 201, ok.text);
    const after = await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: j.json.token }); assert.equal(after.json.status, "active"); assert.equal(after.json.myRole, "editor");
    assert.deepEqual((await mine(sp, j.json.token)).json.wraps, { 1: WRAP(jk.kid) });
    const ghost = deviceKeys();
    const r = await post(sp, sp.token, [await addOp(sp, sp.keys, { kid: ghost.kid, keys: ghost, node: "gh1" }, "viewer")]);
    assert.equal(r.status, 409); assert.equal(r.json.code, "roster_unknown_member", "the server cannot be made to hold a member it does not know");
  });

  test("SE2-04 removal: signed remove + rotate; token revoked at once; keys/mine gives the removed nothing; plain routes refused", async () => {
    const sp = await space("Remove");
    const a = await h.member(sp.spaceId, "editor"), b = await h.member(sp.spaceId, "editor");
    for (const m of [a, b]) assert.equal((await post(sp, sp.token, [await addOp(sp, sp.keys, m, "editor")])).status, 201);
    const plainRm = await h.api("DELETE", `/v1/spaces/${sp.spaceId}/members/${a.memberId}`, { token: sp.token }); assert.equal(plainRm.status, 409); assert.equal(plainRm.json.code, "e2e_roster");
    const plainRole = await h.api("POST", `/v1/spaces/${sp.spaceId}/members/${a.memberId}`, { token: sp.token, body: { role: "viewer" } }); assert.equal(plainRole.status, 409);
    const plainTr = await h.api("POST", `/v1/spaces/${sp.spaceId}/transfer`, { token: sp.token, body: { to: a.memberId } }); assert.equal(plainTr.status, 409);
    const rm = await op(sp, sp.keys, { type: "remove", kid: b.kid, cutoff: { [b.node]: 3 } }, await sp.heads());
    const rot = await op(sp, sp.keys, { type: "rotate", epoch: 2, wraps: { [sp.kid]: WRAP("2" + sp.kid), [a.kid]: WRAP("2" + a.kid) } }, [rm.id]);
    const r = await post(sp, sp.token, [rm, rot]); assert.equal(r.status, 201, r.text); assert.equal(r.json.epoch, 2);
    assert.equal((await mine(sp, b.token)).status, 401, "the removed member's token is revoked");
    assert.equal((await h.api("POST", "/v1/delta", { token: b.token, body: { v: 1, enc: true, node: b.node } })).status, 401, "and fetches no ciphertext either");
    assert.deepEqual((await mine(sp, a.token)).json.wraps, { 1: WRAP(a.kid), 2: WRAP("2" + a.kid) });
    const stored = JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(sp.spaceId), "space.json"), "utf8"));
    assert.equal(stored.keyEpoch, 2); assert.ok(stored.members[b.memberId].removedAt);
    // a member may leave by itself (roster remove of its own kid)
    const leave = await op(sp, a.keys, { type: "remove", kid: a.kid, cutoff: {} }, await sp.heads());
    assert.equal((await post(sp, a.token, [leave])).status, 201);
    assert.equal((await mine(sp, a.token)).status, 401);
  });

  test("SE2-05 sync requests: v4 envelopes of the member's own kid in an e2e space; v4 batches refused in plain spaces", async () => {
    const sp = await space("Sync");
    const ed = await h.member(sp.spaceId, "editor");
    const snap4 = kid => ({ format: "trellis-sync-enc", v: 4, kind: "snap", ch: "space:" + sp.spaceId, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "ZGF0YQ==", kid, sig: SIG });
    const env2 = { format: "trellis-sync-enc", v: 2, kdf: { name: "PBKDF2" }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" };
    let r = await h.api("PUT", "/v1/data", { token: ed.token, body: env2 }); assert.equal(r.status, 400, "a passphrase envelope");
    r = await h.api("PUT", "/v1/data", { token: ed.token, body: { format: "trellis-sync", version: 1, tasks: {} } }); assert.equal(r.status, 400, "a plain snapshot");
    r = await h.api("PUT", "/v1/data", { token: ed.token, body: snap4(sp.kid) }); assert.equal(r.status, 403, "someone else's kid"); assert.equal(r.json.code, "roster_signer");
    r = await h.api("PUT", "/v1/data", { token: ed.token, body: snap4(ed.kid) }); assert.equal(r.status, 200, r.text);
    const g = await h.api("GET", "/v1/data", { token: sp.token }); assert.equal(g.json.v, 4, "stored as it is");
    const pd = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, node: ed.node, entries: [] } }); assert.equal(pd.status, 409, "a plain delta");
    const ep = (await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: ed.node } })).json.epoch;
    const b4 = (kid, seq) => ({ format: "trellis-sync-enc", v: 4, ch: "space:" + sp.spaceId, epoch: 1, iv: "aXZpdml2aXZpdml2", data: "c2VhbGVk", node: ed.node, seq, kid, sig: SIG });
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, epoch: ep, node: ed.node, batch: b4(sp.kid, 1) } }); assert.equal(r.status, 403, "a batch signed by another kid");
    const b3 = { format: "trellis-sync-enc", v: 3, kdf: { name: "PBKDF2" }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==", node: ed.node, seq: 1 };
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, epoch: ep, node: ed.node, batch: b3 } }); assert.equal(r.status, 400, "a v3 batch");
    r = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, epoch: ep, node: ed.node, batch: b4(ed.kid, 1) } }); assert.equal(r.status, 200, r.text); assert.equal(r.json.applied, 1);
    const plain = await h.mkSpace("PlainSync"); const pe = await h.member(plain.spaceId, "editor");
    r = await h.api("POST", "/v1/delta", { token: pe.token, body: { v: 1, enc: true, node: pe.node, batch: Object.assign(b4(pe.kid, 1), { ch: "space:" + plain.spaceId, node: pe.node }) } });
    assert.equal(r.status, 400, "v4 batches only in e2e spaces");
  });

  test("SE2-06 sealed comment operations: commenter+, own kid, opaque, ?since=", async () => {
    const sp = await space("Comments");
    const cm = await h.member(sp.spaceId, "commenter"), vw = await h.member(sp.spaceId, "viewer");
    const env = (kid, ctr) => ({ format: "trellis-space-cmt", v: 1, ch: "space:" + sp.spaceId, epoch: 1, kid, ctr, iv: "aXZpdml2aXZpdml2", data: "c2VhbGVkLWNvbW1lbnQ=", sig: SIG });
    const pc = (token, body) => h.api("POST", `/v1/spaces/${sp.spaceId}/comments`, { token, body });
    let r = await pc(cm.token, { sealed: env(cm.kid, 1) }); assert.equal(r.status, 201, r.text); assert.equal(r.json.n, 1);
    r = await pc(cm.token, { sealed: env(sp.kid, 2) }); assert.equal(r.status, 403, "sealed with another member's kid");
    r = await pc(vw.token, { sealed: env(vw.kid, 1) }); assert.equal(r.status, 403, "viewers do not comment");
    r = await pc(cm.token, { coll: "tasks", id: "t1", op: "add", comment: { text: "plain" } }); assert.equal(r.status, 400, "a plain comment in an e2e space"); assert.equal(r.json.code, "e2e_sealed");
    await pc(cm.token, { sealed: env(cm.kid, 2) });
    const g = await h.api("GET", `/v1/spaces/${sp.spaceId}/comments?since=1`, { token: vw.token });
    assert.equal(g.status, 200); assert.deepEqual(g.json.ops.map(o => o.n), [2]); assert.equal(g.json.ops[0].member, cm.memberId); assert.equal(g.json.ops[0].env.ctr, 2);
    const raw = fs.readFileSync(path.join(h.dataDir, nsOf(sp.spaceId), "comments.json"), "utf8"); assert.ok(!raw.includes("plain"));
  });

  test("SE2-08 link invites: the preview names the key wrap and keeps it; the join brings it; the join proof is kept and shown to members", async () => {
    const sp = await space("Links");
    const ed = await h.member(sp.spaceId, "editor");
    const kw = "i2.1.editor." + "a".repeat(16) + "." + "b".repeat(40);
    const inv = await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "editor", mode: "link", keyWrap: kw } });
    const pv = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, preview: true } });
    // regression: the preview handed the wrap to anyone with the link, without using the invite
    assert.equal(pv.json.keyWrap, undefined); assert.ok(!pv.text.includes("b".repeat(40))); assert.equal(pv.json.e2e, true);
    assert.deepEqual(pv.json.wrap, { epoch: 1, role: "editor", tag: crypto.createHash("sha256").update(kw).digest().subarray(0, 16).toString("base64url") });
    const jk = deviceKeys(); const proof = "p1.1." + "c".repeat(43);
    const bad = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "L", node: "lk1", signPub: jk.signPub, dhPub: jk.dhPub, proof: "nope" } });
    assert.equal(bad.status, 400, "a malformed proof");
    const j = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "L", node: "lk1", signPub: jk.signPub, dhPub: jk.dhPub, proof } });
    assert.equal(j.status, 201); assert.equal(j.json.status, "active"); assert.equal(j.json.keyWrap, kw, "the join brings the wrap");
    const stored = () => JSON.stringify(JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(sp.spaceId), "space.json"), "utf8")).invites);
    assert.ok(!stored().includes("b".repeat(40)), "used as often as it may be: the wrap is not kept");
    const kw2 = "i2.1.viewer." + "a".repeat(16) + "." + "d".repeat(40);
    const inv2 = await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "viewer", mode: "link", keyWrap: kw2 } });
    assert.ok(stored().includes("d".repeat(40)));
    assert.equal((await h.api("DELETE", `/v1/spaces/${sp.spaceId}/invites/${inv2.json.inviteId}`, { token: sp.token })).status, 200);
    assert.ok(!stored().includes("d".repeat(40)), "revoked: the wrap is not kept");
    const asOwner = (await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: sp.token })).json.members.find(m => m.id === j.json.memberId);
    assert.equal(asOwner.proof, proof); assert.equal(asOwner.kid, jk.kid);
    const plainInv = await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "editor", mode: "approve" } });
    const pv2 = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: plainInv.json.secret, preview: true } });
    assert.equal(pv2.json.keyWrap, undefined, "an approve-mode invite hands over no key");
    void ed;
  });

  test("SE2-09 a hosted organisation's removal: the token goes at once and the space shows a re-key is due until an admin's device signs the removal and the rotation", async () => {
    const sp = await space("Org rekey");
    const a = await h.member(sp.spaceId, "editor"), b = await h.member(sp.spaceId, "editor"), p = await h.member(sp.spaceId, "pending");
    for (const m of [a, b]) assert.equal((await post(sp, sp.token, [await addOp(sp, sp.keys, m, "editor")])).status, 201);
    const lib = "c".repeat(64), ns = nsOf(sp.spaceId);
    const s0 = await h.app.spaces.load(ns); // tie b's and p's member tokens to a library, as POST /v1/join does with its credential
    for (const m of [b, p]) await h.app.store.updateSecret(ns, "member", (s0.members[m.memberId] || s0.pending[m.memberId]).tokenId, { lib });
    assert.equal((await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: sp.token })).json.rekey, undefined, "nothing due before");
    const gone = await h.app.spaces.removeLibraryMembers(sp.spaceId, lib, "org:test");
    assert.deepEqual(gone.map(g => g.memberId).sort(), [b.memberId, p.memberId].sort());
    assert.equal((await mine(sp, b.token)).status, 401, "the revoked member's token is gone at once");
    const stored = await h.app.spaces.load(ns);
    assert.ok(!stored.pending[p.memberId], "a pending member (never held the key, not in the roster) simply goes");
    assert.ok(stored.members[b.memberId].revokedAt && !stored.members[b.memberId].removedAt, "an active one is marked revoked: the roster still holds it");
    for (const tok of [sp.token, a.token]) {
      const v = (await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: tok })).json;
      assert.deepEqual(v.rekey, { kids: [b.kid], since: 1, epoch: 1 }, "every member sees the re-key due (admins' devices act on it)");
    }
    // the owner's device signs the removal and a new key: nothing is due any more
    const rm = await op(sp, sp.keys, { type: "remove", kid: b.kid, cutoff: {} }, await sp.heads());
    const r = await post(sp, sp.token, [rm]); assert.equal(r.status, 201, r.text);
    assert.deepEqual((await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: sp.token })).json.rekey, { kids: [], since: 1, epoch: 1 }, "removed but not rotated yet: still due");
    const rot = await op(sp, sp.keys, { type: "rotate", epoch: 2, wraps: { [sp.kid]: WRAP("2" + sp.kid), [a.kid]: WRAP("2" + a.kid) } }, await sp.heads());
    assert.equal((await post(sp, sp.token, [rot])).status, 201);
    assert.equal((await h.api("GET", `/v1/spaces/${sp.spaceId}`, { token: sp.token })).json.rekey, undefined, "rotated: done");
    assert.equal((await h.app.spaces.load(ns)).rekeyFrom, undefined);
    assert.ok((await h.app.spaces.load(ns)).audit.some(e => e.event === "member.revoke" && e.member === b.memberId && e.by === "org:test"));
    assert.deepEqual(await h.app.spaces.removeLibraryMembers(sp.spaceId, lib, "org:test"), [], "nothing left to remove");
  });

  test("SE2-07 sealed live messages: e2e only, w needs editor, `to` reaches one member, nothing kept", async () => {
    const sp = await space("Live");
    const vw = await h.member(sp.spaceId, "viewer"), ed = await h.member(sp.spaceId, "editor");
    const sealed = (kid, extra) => Object.assign({ kind: "sealed", tab: "t1", epoch: 1, kid, ctr: 1, iv: "aXZpdml2aXZpdml2", data: "c2VhbGVk" }, extra || {});
    const say = (token, body) => h.api("POST", "/v1/live", { token, body });
    const watch = await openLive(h.base, ed.token, "w1");
    try {
      let r = await say(vw.token, sealed(vw.kid)); assert.equal(r.status, 202, r.text); assert.equal(r.json.delivered, undefined, "SRV-SPACES-06: no online count in an e2e space");
      const got = await watch.wait(e => e.event === "sealed");
      assert.equal(got.data.member, vw.memberId); assert.equal(got.data.data, "c2VhbGVk"); assert.equal(got.data.w, false);
      r = await say(vw.token, sealed(vw.kid, { w: true })); assert.equal(r.status, 403); assert.equal(r.json.code, "live_forbidden");
      r = await say(ed.token, sealed(ed.kid, { w: true, sig: SIG, to: vw.memberId, toTab: "zz" })); assert.equal(r.status, 202); assert.equal(r.json.delivered, undefined, "addressed to another member's tab: no count either");
      r = await say(vw.token, { kind: "presence", tab: "t1", view: "app" }); assert.equal(r.status, 403, "plain presence in an e2e space"); assert.equal(r.json.code, "live_e2e");
      const plain = await h.mkSpace("PlainLive");
      r = await say(plain.token, sealed(sp.kid)); assert.equal(r.status, 400, "sealed messages only in e2e spaces");
      const hello2 = await openLive(h.base, vw.token, "w2"); const hi = hello2.events.find(e => e.event === "hello"); hello2.close();
      assert.deepEqual(hi.data.peers, [], "no presence kept"); assert.deepEqual(hi.data.cursors, []);
    } finally { watch.close(); }
  });
});

/** A minimal SSE reader (as in test/live.test.js). */
function openLive(base, token, tab) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + "/v1/live?tab=" + tab); const out = { events: [] }; let waiters = [];
    const check = () => { waiters = waiters.filter(w => { const e = out.events.find(w.pred); if (e) { clearTimeout(w.t); w.res(e); return false; } return true; }); };
    out.wait = (pred, ms = 2000) => new Promise((res, rej) => { const w = { pred, res, t: setTimeout(() => rej(new Error("timed out: " + JSON.stringify(out.events.map(e => e.event)))), ms) }; waiters.push(w); check(); });
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" } }, res => {
      let buf = ""; res.setEncoding("utf8");
      res.on("data", c => { buf += c; let i; while ((i = buf.indexOf("\n\n")) >= 0) { const block = buf.slice(0, i); buf = buf.slice(i + 2); let ev = "message", data = ""; for (const l of block.split("\n")) { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) data += l.slice(5).trim(); } if (data) { try { out.events.push({ event: ev, data: JSON.parse(data) }); } catch { /* bad */ } check(); } } });
      out.close = () => { try { req.destroy(); } catch { /* closed */ } };
      out.wait(e => e.event === "hello").then(() => resolve(out), reject);
    });
    req.on("error", reject); req.end();
  });
}
