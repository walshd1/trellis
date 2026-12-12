"use strict";
/* WS4 security review regressions (docs/SECURITY-MODEL.md 5b⁗; src/space-convert.js, src/spaces.js guard, src/store.js
   e2eNs, src/space-share.js guestIntake). Every case was a failing test of the review first.
   WSR-01  F2: requests the gate let in while the space was plain (a REST task, an attachment, a chat message, a comment) whose
           bodies arrive after the conversion store nothing: refused, no plaintext on disk, none served afterwards
   WSR-02  F2: the store itself refuses a plain snapshot for an end-to-end encrypted space's namespace, whoever writes it
   WSR-03  F1: rejoin keeps the old token's library tie: the organisation's removal (removeLibraryMembers) reaches the new token
   WSR-04  F1: rejoin keeps the device tie: removing that device revokes the new token
   WSR-05  F1: rejoin keeps the phrase sign-in tie: turning the phrase sign-in off revokes the new token, and a rejoin with a
           library credential signed in by the phrase is tied to it
   WSR-06  F1: rejoin with a library credential ({memberToken}): tied to that library and device; another library's
           membership stays put (409 member_linked); an unknown token 404; memberToken with a member token 400
   WSR-07  F3: two rejoins with one token in flight: exactly one succeeds, and only its token works
   WSR-08  F4: a burst of 150 parallel guest intakes creates at most 60 tasks */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { startSpaces, task, deviceKeys, TOKEN_A, TOKEN_B } = require("./helpers");

const nsOf = id => crypto.createHash("sha256").update("space:" + id).digest("hex");
const libOf = t => crypto.createHash("sha256").update(t).digest("hex");
const walk = d => { try { return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])); } catch (e) { return []; } };
const MARK = "PLAINMARK" + crypto.randomBytes(6).toString("hex");
const recTok = () => "trp_" + crypto.randomBytes(32).toString("base64url");

/** Send a request's headers and the first bytes of its body now; finish() sends the rest → {status, text}. */
function slow(base, method, p, token, body, contentType) {
  const u = new URL(base + p); const buf = Buffer.from(body);
  let resolve; const done = new Promise(r => (resolve = r));
  const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method, headers: { Authorization: "Bearer " + token, "Content-Type": contentType, "Content-Length": buf.length } }, res => { let t = ""; res.on("data", c => (t += c)); res.on("end", () => resolve({ status: res.statusCode, text: t })); });
  req.on("error", e => resolve({ status: 0, text: String(e) }));
  req.write(buf.subarray(0, 5));
  return { finish: () => { req.end(buf.subarray(5)); return done; } };
}

describe("WS4 review regressions", () => {
  let h, n = 0;
  before(async () => { h = await startSpaces({ TRELLIS_SYNC_LIVE: "1" }); });
  after(() => h.close());
  const P = (sp, sub) => `/v1/spaces/${sp.spaceId}${sub}`;
  const api = (m, p, token, body) => h.api(m, p, { token, body });
  const keyBody = k => ({ signPub: k.signPub, dhPub: k.dhPub });
  const works = async (sp, token) => (await api("GET", P(sp, ""), token)).status;
  const secretOf = async (memberId, token) => Object.values(await h.app.store.loadSecrets()).find(e => e && e.kind === "member" && e.memberId === memberId && (!token || e.id === token));
  /** An invite of role into sp, joined with library credential lib (or none) → the join answer. */
  async function joinWith(sp, lib, role = "editor") {
    const inv = await api("POST", P(sp, "/invites"), sp.token, { role, mode: "link" }); assert.equal(inv.status, 201, inv.text);
    const j = await h.api("POST", "/v1/join", { token: lib, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "Bob", node: "jn" + (++n) } });
    assert.equal(j.status, 201, j.text); return j.json;
  }
  /** A device of the library token belongs to → {id, credential}. */
  async function device(token) {
    const d = { id: crypto.randomBytes(16).toString("base64url"), credential: "tdv_" + crypto.randomBytes(32).toString("base64url"), name: "Phone", platform: "test" };
    const r = await h.api("POST", "/v1/devices", { token, body: d }); assert.equal(r.status, 201, r.text); return d;
  }

  test("WSR-01 writes in flight across the conversion leave no plaintext", async () => {
    const sp = await h.mkSpace("Race", { node: "rco" + (++n) });
    const ed = await h.member(sp.spaceId, "editor", { node: "rce" + n });
    const put = await api("PUT", "/v1/data", sp.token, { format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), settings: {}, tombstones: {}, projects: {}, tasks: { t1: task("t1", "x", { createdBy: sp.memberId }) } });
    assert.equal(put.status, 200, put.text);
    const att = slow(h.base, "PUT", "/v1/attachments/t1/secret.txt", ed.token, "attachment " + MARK, "text/plain");
    const rest = slow(h.base, "POST", "/v1/tasks", ed.token, JSON.stringify({ title: "task " + MARK }), "application/json");
    const chat = slow(h.base, "POST", P(sp, "/chat"), ed.token, JSON.stringify({ op: "msg", id: "msgrace1abc", text: "chat " + MARK }), "application/json");
    const cmt = slow(h.base, "POST", P(sp, "/comments"), ed.token, JSON.stringify({ coll: "tasks", id: "t1", op: "add", comment: { text: "cmt " + MARK } }), "application/json");
    // let the gate run for all four (the space is plain then); their bodies are still on the way
    await new Promise(r => setTimeout(r, 150));
    assert.equal((await api("GET", P(sp, ""), ed.token)).json.e2e, false);
    const c = await api("POST", P(sp, "/convert"), sp.token, keyBody(deviceKeys()));
    assert.equal(c.status, 200, c.text);
    const dir = path.join(h.dataDir, nsOf(sp.spaceId));
    assert.deepEqual(walk(dir).map(f => path.relative(dir, f)), ["space.json"]);
    const [a, r, ch, cm] = await Promise.all([att.finish(), rest.finish(), chat.finish(), cmt.finish()]);
    for (const [what, x] of [["attachment", a], ["REST task", r], ["chat", ch], ["comment", cm]]) {
      assert.ok(x.status === 409 || x.status === 400, what + " refused: " + x.status + " " + x.text);
      assert.ok(!x.text.includes(MARK), what + ": nothing echoed");
    }
    assert.equal(JSON.parse(r.text).code, "encrypted");
    assert.equal(JSON.parse(a.text).code, "encrypted");
    const left = walk(dir).filter(f => fs.readFileSync(f, "latin1").includes(MARK)).map(f => path.relative(dir, f));
    assert.deepEqual(left, [], "no plaintext written into the converted space");
    assert.deepEqual(walk(dir).map(f => path.relative(dir, f)), ["space.json"], "not even an empty data.json or a temporary file");
    const sj = JSON.parse(fs.readFileSync(path.join(dir, "space.json"), "utf8"));
    assert.equal(sj.e2e, true); assert.equal(sj.wipePending, undefined, "the wipe finished");
    const g = await api("GET", "/v1/data", ed.token);
    assert.ok(!String(g.text).includes(MARK), "nothing plain served");
    const again = await api("POST", P(sp, "/convert"), sp.token, keyBody(deviceKeys()));
    assert.equal(again.status, 409); assert.equal(again.json.code, "already_e2e");
  });

  test("WSR-02 the store refuses a plain snapshot for an encrypted space", async () => {
    const sp = await h.mkSpace("Sealed", { e2e: true, node: "rso" + (++n) });
    const ns = nsOf(sp.spaceId);
    await assert.rejects(h.app.store.update(ns, cur => ({ snapshot: Object.assign({}, cur.snapshot, { tasks: { t: task("t", MARK) } }) })), e => e.status === 409 && e.extra.code === "encrypted");
    assert.ok(!fs.existsSync(path.join(h.dataDir, ns, "data.json")), "nothing written");
    const env = { format: "trellis-sync-enc", v: 4, kind: "snap", data: "x" };
    const ok = await h.app.store.update(ns, () => ({ snapshot: env }));
    assert.ok(ok.etag, "a sealed envelope is stored");
    // a library (not a space) is untouched by the rule
    await h.app.store.update(libOf(TOKEN_B), cur => ({ snapshot: cur.snapshot }));
  });

  test("WSR-03 rejoin keeps the library tie: the organisation's removal reaches the new token", async () => {
    const sp = await h.mkSpace("Org", { node: "rlo" + (++n) });
    const j = await joinWith(sp, TOKEN_B);
    assert.equal((await secretOf(j.memberId)).lib, libOf(TOKEN_B));
    const r = await api("POST", P(sp, "/rejoin"), j.token, { node: "rlx" + n });
    assert.equal(r.status, 201, r.text);
    assert.equal(await works(sp, j.token), 401, "the old token stopped");
    assert.equal((await secretOf(j.memberId)).lib, libOf(TOKEN_B), "the new token carries the tie");
    const gone = await h.app.spaces.removeLibraryMembers(sp.spaceId, libOf(TOKEN_B), "org");
    assert.deepEqual(gone.map(g => g.memberId), [j.memberId]);
    assert.equal(await works(sp, r.json.token), 401, "the person the organisation removed loses the space");
  });

  test("WSR-04 rejoin keeps the device tie: removing the device revokes the new token", async () => {
    const sp = await h.mkSpace("Dev", { node: "rdo" + (++n) });
    const keep = await device(TOKEN_B); const lost = await device(TOKEN_B);
    const j = await joinWith(sp, lost.credential);
    assert.equal((await secretOf(j.memberId)).viaDevice, libOf(TOKEN_B) + ":" + lost.id);
    const r = await api("POST", P(sp, "/rejoin"), j.token, { node: "rdx" + n });
    assert.equal(r.status, 201, r.text);
    assert.equal(await works(sp, r.json.token), 200);
    assert.equal((await h.api("DELETE", "/v1/devices/" + lost.id, { token: keep.credential })).status, 200);
    assert.equal(await works(sp, r.json.token), 401, "the removed device's membership is gone, re-joined or not");
  });

  test("WSR-05 rejoin keeps the phrase sign-in tie, and a phrase-signed rejoin is tied to it", async () => {
    // a space created through the phrase sign-in: the owner's token is tied to it
    const t = recTok(); assert.equal((await h.api("PUT", "/v1/recovery", { token: TOKEN_B, body: { token: t } })).status, 201);
    const sp = await h.mkSpace("Phrase", { node: "rpo" + (++n) }, t);
    assert.equal((await secretOf(sp.memberId)).viaRecovery, libOf(TOKEN_B));
    const r = await api("POST", P(sp, "/rejoin"), sp.token, { node: "rpx" + n });
    assert.equal(r.status, 201, r.text);
    assert.equal((await secretOf(sp.memberId)).viaRecovery, libOf(TOKEN_B), "copied");
    // a member of another space re-joins with the phrase sign-in as its library credential: tied to it too
    const sp2 = await h.mkSpace("Other", { node: "rpp" + (++n) });
    const j = await joinWith(sp2, null);
    const r2 = await h.api("POST", P(sp2, "/rejoin"), { token: t, body: { memberToken: j.token, node: "rpy" + n } });
    assert.equal(r2.status, 201, r2.text);
    const e2 = await secretOf(j.memberId);
    assert.equal(e2.viaRecovery, libOf(TOKEN_B)); assert.equal(e2.lib, libOf(TOKEN_B));
    assert.equal((await h.api("DELETE", "/v1/recovery", { token: TOKEN_B })).status, 200);
    assert.equal(await works(sp, r.json.token), 401, "the phrase sign-in turned off takes the re-joined owner token");
    assert.equal(await works(sp2, r2.json.token), 401, "and the phrase-signed rejoin");
    // a token still tagged with a phrase sign-in that is off (planted: the revocation normally removes it) cannot rejoin
    const sp3 = await h.mkSpace("Planted", { node: "rpq" + (++n) });
    const m3 = await h.member(sp3.spaceId, "editor");
    await h.app.store.updateSecret(nsOf(sp3.spaceId), "member", (await secretOf(m3.memberId)).id, { viaRecovery: libOf(TOKEN_B) });
    const r3 = await api("POST", P(sp3, "/rejoin"), m3.token, { node: "rpz" + n });
    assert.equal(r3.status, 403); assert.equal(r3.json.code, "recovery_off");
    assert.equal(await works(sp3, m3.token), 200, "nothing changed");
  });

  test("WSR-06 rejoin with a library credential", async () => {
    const sp = await h.mkSpace("Lib", { node: "rwo" + (++n) });
    const j = await joinWith(sp, null);
    assert.equal((await secretOf(j.memberId)).lib, undefined);
    const dev = await device(TOKEN_B);
    const bad = await api("POST", P(sp, "/rejoin"), j.token, { memberToken: j.token, node: "rwz" + n });
    assert.equal(bad.status, 400, "memberToken with a member token");
    const unk = await h.api("POST", P(sp, "/rejoin"), { token: dev.credential, body: { memberToken: "tmem_" + "A".repeat(43), node: "rwu" + n } });
    assert.equal(unk.status, 404); assert.equal(unk.json.code, "member_unknown");
    const other = await h.mkSpace("Elsewhere", { node: "rwe" + (++n) });
    const cross = await h.api("POST", P(other, "/rejoin"), { token: dev.credential, body: { memberToken: j.token, node: "rwc" + n } });
    assert.equal(cross.status, 404, "a token of another space");
    const r = await h.api("POST", P(sp, "/rejoin"), { token: dev.credential, body: { memberToken: j.token, node: "rwx" + n } });
    assert.equal(r.status, 201, r.text);
    const e = await secretOf(j.memberId);
    assert.equal(e.lib, libOf(TOKEN_B)); assert.equal(e.viaDevice, libOf(TOKEN_B) + ":" + dev.id);
    assert.equal(await works(sp, j.token), 401);
    // tied to library B now: library A's credential cannot move it
    const moved = await h.api("POST", P(sp, "/rejoin"), { token: TOKEN_A, body: { memberToken: r.json.token, node: "rwy" + n } });
    assert.equal(moved.status, 409); assert.equal(moved.json.code, "member_linked");
    assert.equal(await works(sp, r.json.token), 200, "and the membership is untouched");
  });

  test("WSR-07 two rejoins with one token: exactly one succeeds", async () => {
    for (const e2e of [false, true]) {
      const sp = await h.mkSpace("Twice", Object.assign({ node: "rto" + (++n) }, e2e ? { e2e: true } : {}));
      const ed = await h.member(sp.spaceId, "editor", { node: "rte" + n });
      const body = node => Object.assign({ node }, e2e ? keyBody(deviceKeys()) : {});
      const [a, b] = await Promise.all([api("POST", P(sp, "/rejoin"), ed.token, body("rta" + n)), api("POST", P(sp, "/rejoin"), ed.token, body("rtb" + n))]);
      const ok = [a, b].filter(x => x.status === 201);
      assert.equal(ok.length, 1, (e2e ? "e2e: " : "plain: ") + a.status + " " + b.status);
      const no = [a, b].find(x => x.status !== 201);
      assert.ok([403, 409].includes(no.status), no.text);
      if (!e2e) {
        assert.equal(await works(sp, ok[0].json.token), 200);
        const left = Object.values(await h.app.store.loadSecrets()).filter(e => e && e.kind === "member" && e.memberId === ed.memberId);
        assert.equal(left.length, 1, "one token per member, the loser's revoked");
      }
    }
  });

  test("WSR-08 a burst of guest intakes stays within the hour's 60", async () => {
    const sp = await h.mkSpace("Burst", { node: "rbo" + (++n) });
    const T0 = Date.now() - 60000;
    const put = await api("PUT", "/v1/data", sp.token, { format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), settings: {}, tombstones: {}, tasks: {}, pages: {}, projects: { pA: { id: "pA", name: "Proj", status: "active", updatedAt: T0, createdAt: T0 } } });
    assert.equal(put.status, 200, put.text);
    const inv = await api("POST", P(sp, "/invites"), sp.token, { role: "guest", mode: "link", share: { project: "pA", level: "intake" } }); assert.equal(inv.status, 201, inv.text);
    const j = await h.api("POST", "/v1/join", { token: null, body: { spaceId: sp.spaceId, secret: inv.json.secret, name: "G", node: "rbg" + n } }); assert.equal(j.status, 201, j.text);
    const rs = await Promise.all(Array.from({ length: 150 }, (_, i) => api("POST", P(sp, "/guest-projects/pA/intake"), j.json.token, { title: "spam " + i })));
    const made = rs.filter(r => r.status === 201).length;
    assert.ok(made <= 60, "created " + made);
    assert.ok(made > 0);
    assert.ok(rs.filter(r => r.status !== 201).every(r => r.status === 429), "the rest are rate-limited");
    const tasks = (await api("GET", "/v1/data", sp.token)).json.tasks;
    assert.ok(Object.values(tasks).filter(t => t && /^spam /.test(t.title)).length <= 60);
  });
});
