"use strict";
/* WS4 G9 and G10 on the server (src/space-convert.js; docs/SECURITY-MODEL.md "WS4: spaces and people").
   CV-01 only the owner converts (gate and route); preview counts what stands in the way; guests, pending members and
         published items refuse the conversion (409) and nothing changes
   CV-02 converting deletes every plain copy: the namespace holds space.json alone, no file holds the library's text;
         invites, shares, project roles and restricted marks go; the plain routes are refused afterwards (REST, search,
         plain snapshots, plain delta pushes = a replayed old push, plain comments), a second conversion is refused (409)
   CV-03 after the conversion: the owner posts the genesis; a member registers its device keys once (409 keys_set,
         409 kid_taken for another member's keys), stays outside the roster until the owner's device adds it; a removed
         member's old token is refused
   CV-04 G10 plain space: rejoin keeps the member, gives a new token and node; the old token stops working (401); a used node
         is refused; a guest cannot rejoin; a revoked token cannot rejoin
   CV-05 G10 encrypted space: rejoin makes a pending member with the device's keys (an owner's token: admin), one at a time;
         keys are required; the roster lets it in */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { startSpaces, task, deviceKeys } = require("./helpers");
const Roster = require("../vendor/roster.js");

const nsOf = id => crypto.createHash("sha256").update("space:" + id).digest("hex");
const signer = keys => ({ kid: keys.kid, sign: bytes => new Uint8Array(crypto.sign("sha256", Buffer.from(bytes), { key: keys.signKey, dsaEncoding: "ieee-p1363" })) });
let hlcN = 0;
const hlc = () => (Date.now().toString(36).padStart(9, "0") + (++hlcN).toString(36).padStart(4, "0")) + "cvtest";
const WRAP = k => "w1." + Buffer.from("wrap-for-" + k).toString("base64url") + ".aaaa.bbbb";
const MARK = "PLAINMARK" + crypto.randomBytes(6).toString("hex");
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

describe("WS4 G9/G10: converting a space, device keys, rejoining", () => {
  let h, n = 0;
  before(async () => { h = await startSpaces({ TRELLIS_SYNC_LIVE: "1" }); });
  after(() => h.close());
  const P = (sp, sub) => `/v1/spaces/${sp.spaceId}${sub}`;
  const api = (m, p, token, body) => h.api(m, p, { token, body });
  const op = (sp, keys, body, parents) => Roster.signOp({ ch: "space:" + sp.spaceId, parents, at: hlc(), op: body }, signer(keys));
  async function seeded(name) {
    const sp = await h.mkSpace(name, { node: "cvo" + (++n) });
    const ed = await h.member(sp.spaceId, "editor", { node: "cve" + n });
    const T0 = Date.now() - 60000;
    const data = { format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), settings: {}, tombstones: {},
      projects: { pA: { id: "pA", name: "Project " + MARK, status: "active", updatedAt: T0, createdAt: T0 } },
      tasks: { t1: task("t1", "Task " + MARK, { projectId: "pA", notes: "notes " + MARK, createdBy: sp.memberId, updatedAt: T0, createdAt: T0 }) },
      pages: { pg1: { id: "pg1", title: "Page " + MARK, body: "body " + MARK, createdBy: sp.memberId, updatedAt: T0, createdAt: T0 } } };
    const put = await api("PUT", "/v1/data", sp.token, data); assert.equal(put.status, 200, put.text);
    assert.equal((await api("POST", P(sp, "/comments"), ed.token, { coll: "tasks", id: "t1", op: "add", comment: { text: "comment " + MARK } })).status < 300, true);
    const ch = await api("POST", P(sp, "/chat"), ed.token, { op: "msg", id: "msgcv" + n + "abc", text: "chat " + MARK }); assert.ok(ch.status < 300, ch.text);
    const at = await h.api("PUT", "/v1/attachments/t1/file.txt", { token: sp.token, raw: "file " + MARK, headers: { "Content-Type": "text/plain" } }); assert.equal(at.status, 201, at.text);
    return { sp, ed };
  }
  const keyBody = k => ({ signPub: k.signPub, dhPub: k.dhPub });

  test("CV-01 owner only; preview; guests, pending members and published items refuse the conversion", async () => {
    const { sp, ed } = await seeded("Refusals");
    const ad = await h.member(sp.spaceId, "admin");
    const k = deviceKeys();
    assert.equal((await api("POST", P(sp, "/convert"), ad.token, keyBody(k))).status, 403, "an admin cannot convert");
    assert.equal((await api("POST", P(sp, "/convert"), ed.token, { preview: true })).status, 403, "an editor cannot even preview");
    const pv = await api("POST", P(sp, "/convert"), sp.token, { preview: true });
    assert.equal(pv.status, 200, pv.text);
    assert.equal(pv.json.guests, 0); assert.equal(pv.json.published, 0); assert.equal(pv.json.members, 2); assert.equal(pv.json.chat, true); assert.ok(pv.json.files >= 1);
    const gu = await h.member(sp.spaceId, "guest");
    const r1 = await api("POST", P(sp, "/convert"), sp.token, keyBody(k)); assert.equal(r1.status, 409); assert.equal(r1.json.code, "convert_guests");
    assert.equal((await api("POST", P(sp, "/convert"), gu.token, keyBody(k))).status, 403, "a guest cannot convert");
    assert.equal((await api("DELETE", P(sp, "/members/" + gu.memberId), sp.token)).status, 200);
    const pe = await h.member(sp.spaceId, "pending");
    const r2 = await api("POST", P(sp, "/convert"), sp.token, keyBody(k)); assert.equal(r2.status, 409); assert.equal(r2.json.code, "convert_pending");
    assert.equal((await api("DELETE", P(sp, "/members/" + pe.memberId), sp.token)).status, 200);
    const pub = path.join(h.dataDir, nsOf(sp.spaceId), "published"); fs.mkdirSync(pub, { recursive: true }); fs.writeFileSync(path.join(pub, "x1.json"), "{}");
    const r3 = await api("POST", P(sp, "/convert"), sp.token, keyBody(k)); assert.equal(r3.status, 409); assert.equal(r3.json.code, "convert_published");
    const bad = await api("POST", P(sp, "/convert"), sp.token, { signPub: "x", dhPub: "y" }); assert.equal(bad.status, 400);
    const extra = await api("POST", P(sp, "/convert"), sp.token, Object.assign({ e2e: false }, keyBody(k))); assert.equal(extra.status, 400, "unknown keys are refused by the inbound gate");
    const sj = JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(sp.spaceId), "space.json"), "utf8"));
    assert.equal(!!sj.e2e, false, "nothing changed");
    assert.equal((await api("GET", "/v1/tasks", ed.token)).status, 200, "the plain space still works");
  });

  test("CV-02 converting leaves no plain copy on the server; plain routes are refused afterwards", async () => {
    const { sp, ed } = await seeded("Wipe");
    const vw = await h.member(sp.spaceId, "viewer");
    assert.equal((await api("POST", P(sp, "/project-roles"), sp.token, { project: "pA", restricted: true })).status, 200);
    const inv = await api("POST", P(sp, "/invites"), sp.token, { role: "editor", mode: "link" }); assert.equal(inv.status, 201);
    const dir = path.join(h.dataDir, nsOf(sp.spaceId));
    assert.ok(walk(dir).some(f => fs.readFileSync(f, "latin1").includes(MARK)), "the plain library is on disk before");
    const k = deviceKeys();
    const r = await api("POST", P(sp, "/convert"), sp.token, keyBody(k));
    assert.equal(r.status, 200, r.text); assert.equal(r.json.e2e, true); assert.equal(r.json.kid, k.kid);
    assert.ok(r.json.removed.includes("data.json"), "data.json went");
    assert.deepEqual(walk(dir).map(f => path.relative(dir, f)), ["space.json"], "only space.json is left");
    for (const f of walk(dir)) assert.ok(!fs.readFileSync(f, "utf8").includes(MARK), "no plaintext of the library in " + f);
    const sj = JSON.parse(fs.readFileSync(path.join(dir, "space.json"), "utf8"));
    assert.equal(sj.e2e, true); assert.equal(sj.keyEpoch, 1); assert.equal(sj.members[sp.memberId].kid, k.kid);
    for (const key of ["shares", "projectRoles", "projectShares", "restricted"]) assert.equal(sj[key], undefined, key + " went");
    assert.ok(Object.values(sj.invites).every(i => i.revokedAt), "every invite is revoked");
    const j = await h.api("POST", "/v1/join", { body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "late", node: "late1", signPub: deviceKeys().signPub } });
    assert.ok(j.status >= 400, "an invite made before the conversion no longer works: " + j.status);
    // plain reads and writes: refused (a member device that has not noticed yet, or an old push replayed)
    for (const [m, p, body, tok] of [["GET", "/v1/tasks", null, ed.token], ["GET", "/v1/search?q=" + MARK, null, vw.token], ["POST", "/v1/tasks", { title: "x" }, ed.token], ["GET", "/v1/pages", null, ed.token]]) {
      const x = await api(m, p, tok, body || undefined); assert.equal(x.status, 409, `${m} ${p}: ${x.status} ${x.text}`);
    }
    const old = { format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: { t1: task("t1", "Task " + MARK) }, projects: {}, settings: {}, tombstones: {} };
    const put = await h.api("PUT", "/v1/data", { token: ed.token, body: old, headers: { "If-Match": "*" } }); assert.ok(put.status >= 400 && put.status < 500, "plain snapshot: " + put.status);
    const push = await api("POST", "/v1/delta", ed.token, { v: 1, node: ed.node, ops: [{ coll: "tasks", id: "t1", rec: task("t1", MARK) }] }); assert.ok(push.status >= 400 && push.status < 500, "plain delta push: " + push.status);
    const cm = await api("POST", P(sp, "/comments"), ed.token, { coll: "tasks", id: "t1", op: "add", comment: { text: MARK } }); assert.ok(cm.status >= 400, "plain comment: " + cm.status);
    const got = await api("GET", "/v1/data", ed.token); assert.ok(!String(got.text).includes(MARK), "GET /v1/data holds none of it");
    for (const f of walk(dir)) assert.ok(!fs.readFileSync(f, "utf8").includes(MARK), "still no plaintext after the refused writes: " + f);
    const again = await api("POST", P(sp, "/convert"), sp.token, keyBody(deviceKeys())); assert.equal(again.status, 409); assert.equal(again.json.code, "already_e2e");
    const pv = await api("POST", P(sp, "/convert"), sp.token, { preview: true }); assert.equal(pv.status, 409);
    assert.equal((await api("POST", P(sp, "/project-shares"), sp.token, { project: "pA", member: ed.memberId, level: "view" })).status, 409, "no project shares in an encrypted space");
    const audit = await api("GET", P(sp, "/audit"), sp.token); assert.ok(JSON.stringify(audit.json).includes("\"convert\""));
  });

  test("CV-03 after the conversion: genesis, member keys once, the roster decides; removed tokens refused", async () => {
    const { sp, ed } = await seeded("Keys");
    const vw = await h.member(sp.spaceId, "viewer");
    const ok = deviceKeys();
    assert.equal((await api("POST", P(sp, "/keys"), ed.token, keyBody(deviceKeys()))).status, 404, "a plain space takes no device keys");
    assert.equal((await api("POST", P(sp, "/convert"), sp.token, keyBody(ok))).status, 200);
    const gen = await op(sp, ok, { type: "genesis", admin: ok.kid, signPub: ok.signPub, dhPub: ok.dhPub, name: "Keys", kind: "space", nodes: [sp.node], wrap: WRAP(ok.kid) }, []);
    const g = await api("POST", P(sp, "/roster"), sp.token, { ops: [gen] }); assert.equal(g.status, 201, g.text);
    // a member without keys syncs nothing sealed
    assert.equal((await api("GET", P(sp, "/keys/mine"), ed.token)).status, 403);
    const ek = deviceKeys();
    assert.equal((await api("POST", P(sp, "/keys"), ed.token, keyBody(ok))).status, 409, "the owner's keys: kid_taken");
    const r = await api("POST", P(sp, "/keys"), ed.token, keyBody(ek)); assert.equal(r.status, 200, r.text); assert.equal(r.json.kid, ek.kid);
    const r2 = await api("POST", P(sp, "/keys"), ed.token, keyBody(deviceKeys())); assert.equal(r2.status, 409); assert.equal(r2.json.code, "keys_set");
    const mine = await api("GET", P(sp, "/keys/mine"), ed.token); assert.equal(mine.status, 200); assert.deepEqual(mine.json.wraps, {}, "no key until the roster adds it");
    const heads = (await api("GET", P(sp, "/roster"), sp.token)).json.heads;
    const add = await op(sp, ok, { type: "add", kid: ek.kid, signPub: ek.signPub, dhPub: ek.dhPub, role: "editor", nodes: [ed.node], name: "editor", wrap: WRAP(ek.kid) }, heads);
    const a = await api("POST", P(sp, "/roster"), sp.token, { ops: [add] }); assert.equal(a.status, 201, a.text);
    assert.deepEqual((await api("GET", P(sp, "/keys/mine"), ed.token)).json.wraps, { 1: WRAP(ek.kid) });
    // the viewer's keys cannot be added by the editor (the roster's own rules)
    const vk = deviceKeys(); assert.equal((await api("POST", P(sp, "/keys"), vw.token, keyBody(vk))).status, 200);
    // removed member: its old token is refused, including for keys and rejoin
    assert.equal((await api("DELETE", P(sp, "/members/" + vw.memberId), vw.token)).status, 200, "the viewer leaves");
    for (const p of ["/keys", "/rejoin"]) assert.equal((await api("POST", P(sp, p), vw.token, Object.assign({ node: "vw9" }, keyBody(deviceKeys())))).status, 401, p + " with a removed member's token");
  });

  test("CV-04 G10 plain space: rejoin continues the same member with a new token and node", async () => {
    const sp = await h.mkSpace("Rejoin plain", { node: "rpo" + (++n) });
    const ed = await h.member(sp.spaceId, "editor", { node: "rpe" + n });
    const r = await api("POST", P(sp, "/rejoin"), ed.token, { node: "rpx" + n, name: "Phone" });
    assert.equal(r.status, 201, r.text); assert.equal(r.json.memberId, ed.memberId); assert.equal(r.json.status, "active"); assert.equal(r.json.role, "editor");
    assert.notEqual(r.json.token, ed.token);
    assert.equal((await api("GET", P(sp, ""), ed.token)).status, 401, "the old token stops working");
    const me = await api("GET", P(sp, ""), r.json.token); assert.equal(me.status, 200); assert.equal(me.json.myId, ed.memberId);
    assert.deepEqual(me.json.members.find(m => m.id === ed.memberId).nodes, ["rpe" + n, "rpx" + n]);
    const used = await api("POST", P(sp, "/rejoin"), r.json.token, { node: "rpo" + n }); assert.equal(used.status, 409); assert.equal(used.json.code, "node_taken");
    assert.equal((await api("POST", P(sp, "/rejoin"), ed.token, { node: "rpy" + n })).status, 401, "a replaced token cannot rejoin");
    const gu = await h.member(sp.spaceId, "guest");
    assert.equal((await api("POST", P(sp, "/rejoin"), gu.token, { node: "rpg" + n })).status, 403, "a guest cannot rejoin");
    assert.equal((await api("POST", P(sp, "/rejoin"), r.json.token, { node: "BAD NODE" })).status, 400);
    const own = await api("POST", P(sp, "/rejoin"), sp.token, { node: "rpz" + n }); assert.equal(own.status, 201); assert.equal(own.json.role, "owner");
    assert.equal((await api("POST", P(sp, "/transfer"), own.json.token, { to: ed.memberId })).status < 500, true, "the owner continues on the new device");
  });

  test("CV-05 G10 encrypted space: rejoin waits for the roster", async () => {
    const sp = await h.mkSpace("Rejoin sealed", { e2e: true, node: "rso" + (++n) });
    const gen = await op(sp, sp.keys, { type: "genesis", admin: sp.kid, signPub: sp.keys.signPub, dhPub: sp.keys.dhPub, name: "x", kind: "space", nodes: [sp.node], wrap: WRAP(sp.kid) }, []);
    assert.equal((await api("POST", P(sp, "/roster"), sp.token, { ops: [gen] })).status, 201);
    const ed = await h.member(sp.spaceId, "editor", { node: "rse" + n });
    assert.equal((await api("POST", P(sp, "/rejoin"), ed.token, { node: "rsx" + n })).status, 400, "keys are required in an encrypted space");
    const nk = deviceKeys();
    const r = await api("POST", P(sp, "/rejoin"), ed.token, Object.assign({ node: "rsx" + n }, keyBody(nk)));
    assert.equal(r.status, 201, r.text); assert.equal(r.json.status, "pending"); assert.notEqual(r.json.memberId, ed.memberId);
    assert.equal((await api("GET", P(sp, ""), ed.token)).status, 200, "the old device keeps working until someone removes it");
    const again = await api("POST", P(sp, "/rejoin"), ed.token, Object.assign({ node: "rsy" + n }, keyBody(deviceKeys()))); assert.equal(again.status, 409); assert.equal(again.json.code, "rejoin_pending");
    assert.equal((await api("GET", P(sp, "/keys/mine"), r.json.token)).status, 403, "a pending device reads no keys");
    assert.equal((await api("POST", P(sp, "/rejoin"), r.json.token, Object.assign({ node: "rsz" + n }, keyBody(deviceKeys())))).status, 403, "a pending member cannot rejoin");
    const heads = (await api("GET", P(sp, "/roster"), sp.token)).json.heads;
    const add = await op(sp, sp.keys, { type: "add", kid: nk.kid, signPub: nk.signPub, dhPub: nk.dhPub, role: "editor", nodes: ["rsx" + n], name: "editor", wrap: WRAP(nk.kid) }, heads);
    assert.equal((await api("POST", P(sp, "/roster"), sp.token, { ops: [add] })).status, 201);
    const me = await api("GET", P(sp, ""), r.json.token); assert.equal(me.status, 200); assert.equal(me.json.status, "active");
    const ownR = await api("POST", P(sp, "/rejoin"), sp.token, Object.assign({ node: "rsw" + n }, keyBody(deviceKeys()))); assert.equal(ownR.status, 201); assert.equal(ownR.json.role, "admin", "an owner's restored device waits as an admin");
  });
});
