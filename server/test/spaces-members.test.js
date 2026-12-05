"use strict";
/* Shared spaces, membership (src/spaces.js, docs/P2P-MULTIUSER-PLAN.md 2.2-2.3, step S2).
   SM-01 invites and joining (link, approve, preview); SM-02 invite expiry, max uses, revocation, input checks;
   SM-03 the brute-force limiter on joins (per IP, per space); SM-04 roles: admins cannot grant admin, nobody changes their
   own role; SM-05 removal takes effect at once (an in-flight delta gets 403, the token goes, node keys and known nodes are
   dropped, the node stays reserved); SM-06 a demotion refuses an in-flight push; SM-07 leaving; SM-08 transfer;
   SM-09 PATCH and the audit log; SM-10 removed members keep their names (audit names, former members; round-3 audit fix). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { startSpaces, task } = require("./helpers");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const nsOf = id => sha("space:" + id);
const plainSnap = () => ({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: {}, projects: {}, pages: {}, settings: {}, tombstones: {} });

describe("shared spaces: membership (S2)", () => {
  let h, t = Date.now();
  before(async () => { h = await startSpaces({ TRELLIS_SYNC_JOIN_FAILURE_MAX: "1000", TRELLIS_SYNC_JOIN_FAILURE_SPACE_MAX: "1000" }, { clock: () => new Date(t) }); });
  after(() => h.close());
  let n = 0;
  const invite = (token, spaceId, body = {}) => h.api("POST", `/v1/spaces/${spaceId}/invites`, { token, body });
  const join = (spaceId, secret, extra = {}) => h.api("POST", "/v1/join", { token: null, body: Object.assign({ spaceId, secret, name: "Joiner", node: "jn" + (++n) }, extra) });
  const view = (token, spaceId) => h.api("GET", "/v1/spaces/" + spaceId, { token });

  test("SM-01 invite links: link mode joins as active, approve mode as pending until an admin approves; preview uses nothing", async () => {
    const s = await h.mkSpace("Invites");
    const inv = await invite(s.token, s.spaceId, { role: "editor", mode: "link", maxUses: 2 });
    assert.equal(inv.status, 201, inv.text); assert.match(inv.json.secret, /^[A-Za-z0-9_-]{22}$/);
    const stored = JSON.parse(fs.readFileSync(path.join(h.dataDir, nsOf(s.spaceId), "space.json"), "utf8"));
    assert.ok(!JSON.stringify(stored).includes(inv.json.secret), "only the secret's sha256 is stored"); assert.ok(stored.invites[sha(inv.json.secret)]);
    const pre = await join(s.spaceId, inv.json.secret, { preview: true });
    assert.equal(pre.status, 200); assert.equal(pre.json.name, "Invites"); assert.equal(pre.json.role, "editor"); assert.equal(pre.json.token, undefined);
    const j = await join(s.spaceId, inv.json.secret, { name: "Ed" });
    assert.equal(j.status, 201, j.text); assert.equal(j.json.status, "active"); assert.equal(j.json.role, "editor"); assert.match(j.json.token, /^tmem_/);
    assert.equal((await h.api("POST", "/v1/tasks", { token: j.json.token, body: { title: "by Ed" } })).status, 201, "an editor writes at once");
    // approve mode
    const ap = await invite(s.token, s.spaceId, { role: "viewer" }); assert.equal(ap.json.mode, "approve");
    const p = await join(s.spaceId, ap.json.secret, { name: "Pat" }); assert.equal(p.json.status, "pending");
    assert.equal((await h.api("GET", "/v1/data", { token: p.json.token })).status, 403, "pending reads nothing");
    assert.equal((await view(p.json.token, s.spaceId)).json.status, "pending");
    assert.deepEqual((await view(s.token, s.spaceId)).json.pending.map(x => x.name), ["Pat"]);
    assert.equal((await h.api("POST", `/v1/spaces/${s.spaceId}/members/${p.json.memberId}`, { token: j.json.token, body: { approve: true } })).status, 403, "an editor cannot approve");
    const ok = await h.api("POST", `/v1/spaces/${s.spaceId}/members/${p.json.memberId}`, { token: s.token, body: { approve: true } });
    assert.equal(ok.status, 200); assert.equal(ok.json.role, "viewer");
    assert.equal((await h.api("GET", "/v1/data", { token: p.json.token })).status, 200, "approved: the same token now reads");
    assert.equal((await h.api("POST", "/v1/tasks", { token: p.json.token, body: { title: "x" } })).status, 403, "as a viewer");
    const names = (await view(s.token, s.spaceId)).json.members.map(m => m.name).sort(); assert.deepEqual(names, ["Ed", "Olive", "Pat"]);
    const list = await h.api("GET", `/v1/spaces/${s.spaceId}/invites`, { token: s.token });
    assert.equal(list.json.invites.length, 2); assert.ok(!list.text.includes(inv.json.secret)); assert.deepEqual(list.json.invites.map(i => i.uses).sort(), [1, 1]);
  });

  test("SM-02 invites expire, run out and can be revoked; joins with them fail; bad invites are refused", async () => {
    const s = await h.mkSpace("Expiry");
    const short = await invite(s.token, s.spaceId, { role: "viewer", mode: "link", expiresIn: 60 });
    t += 61000;
    const ex = await join(s.spaceId, short.json.secret); assert.equal(ex.status, 410); assert.equal(ex.json.code, "invite_expired");
    const two = await invite(s.token, s.spaceId, { role: "viewer", mode: "link", maxUses: 2 });
    assert.equal((await join(s.spaceId, two.json.secret)).status, 201);
    assert.equal((await join(s.spaceId, two.json.secret)).status, 201);
    const third = await join(s.spaceId, two.json.secret); assert.equal(third.status, 410); assert.equal(third.json.code, "invite_used");
    const rv = await invite(s.token, s.spaceId, { role: "viewer", mode: "link", maxUses: 5 });
    assert.equal((await h.api("DELETE", `/v1/spaces/${s.spaceId}/invites/${rv.json.inviteId}`, { token: s.token })).status, 200);
    const r = await join(s.spaceId, rv.json.secret); assert.equal(r.status, 410); assert.equal(r.json.code, "invite_revoked");
    assert.equal((await join(s.spaceId, rv.json.secret, { preview: true })).status, 410, "preview too");
    const unknown = await join(s.spaceId, "A".repeat(22)); assert.equal(unknown.status, 404); assert.equal(unknown.json.code, "invite_invalid");
    assert.equal((await join("B".repeat(22), rv.json.secret)).status, 404, "another space's id");
    assert.equal((await join(s.spaceId, "short")).status, 404);
    const bad = async (body, status = 400) => assert.equal((await invite(s.token, s.spaceId, body)).status, status, JSON.stringify(body));
    await bad({ role: "owner" }); await bad({ role: "boss" }); await bad({ mode: "open" }); await bad({ expiresIn: 8 * 86400 }); await bad({ expiresIn: 10 }); await bad({ maxUses: 0 }); await bad({ maxUses: 101 });
    const v = await h.member(s.spaceId, "editor");
    assert.equal((await invite(v.token, s.spaceId, { role: "viewer" })).status, 403, "editors invite nobody");
    // the joiner's node must be new to the space
    const ok = await invite(s.token, s.spaceId, { role: "viewer", mode: "link" });
    const dup = await join(s.spaceId, ok.json.secret, { node: s.node }); assert.equal(dup.status, 409); assert.equal(dup.json.code, "node_taken");
    assert.equal((await join(s.spaceId, ok.json.secret)).status, 201, "a refused join did not use the invite up");
  });

  test("SM-03 the join brute-force limiter: per client IP and per space; the right secret is refused too once over", async () => {
    const q = await startSpaces({ TRELLIS_SYNC_JOIN_FAILURE_MAX: "5", TRELLIS_SYNC_JOIN_FAILURE_SPACE_MAX: "8", TRELLIS_SYNC_TRUST_PROXY: "1" });
    try {
      const s = await q.mkSpace("Guarded");
      const inv = (await q.api("POST", `/v1/spaces/${s.spaceId}/invites`, { token: s.token, body: { role: "viewer", mode: "link", maxUses: 10 } })).json;
      const j = (ip, secret, node) => q.api("POST", "/v1/join", { token: null, headers: { "X-Forwarded-For": ip }, body: { spaceId: s.spaceId, secret, node, name: "x" } });
      for (let i = 0; i < 5; i++) assert.equal((await j("10.0.0.1", crypto.randomBytes(16).toString("base64url"), "a" + i)).status, 404);
      assert.equal((await j("10.0.0.1", inv.secret, "ok1")).status, 429, "over the per-IP limit: refused even with the right secret");
      assert.equal((await j("10.0.0.2", inv.secret, "ok2")).status, 201, "another address is not affected");
      for (let i = 0; i < 3; i++) assert.equal((await j("10.0.1." + i, crypto.randomBytes(16).toString("base64url"), "b" + i)).status, 404);
      assert.equal((await j("10.0.2.1", inv.secret, "ok3")).status, 429, "over the per-space limit from many addresses");
      const audit = fs.readFileSync(path.join(q.dataDir, "_audit.log"), "utf8");
      assert.match(audit, /"event":"space.join.fail"/); assert.ok(!audit.includes(inv.secret), "no secret in the audit log");
    } finally { await q.close(); }
  });

  test("SM-04 roles: the owner grants anything but ownership; admins never grant admin nor manage admins; nobody changes their own role", async () => {
    const s = await h.mkSpace("Roles");
    const ad = await h.member(s.spaceId, "admin"), ad2 = await h.member(s.spaceId, "admin"), ed = await h.member(s.spaceId, "editor"), vw = await h.member(s.spaceId, "viewer");
    const setRole = (token, mid, role) => h.api("POST", `/v1/spaces/${s.spaceId}/members/${mid}`, { token, body: { role } });
    // admins cannot grant admin, by any path
    const i1 = await invite(ad.token, s.spaceId, { role: "admin" }); assert.equal(i1.status, 403); assert.equal(i1.json.code, "role_not_grantable");
    const r1 = await setRole(ad.token, ed.memberId, "admin"); assert.equal(r1.status, 403); assert.equal(r1.json.code, "role_not_grantable");
    const ownerInv = await invite(s.token, s.spaceId, { role: "admin" }); assert.equal(ownerInv.status, 201, "the owner may invite admins");
    const pend = await join(s.spaceId, ownerInv.json.secret);
    const ap = await h.api("POST", `/v1/spaces/${s.spaceId}/members/${pend.json.memberId}`, { token: ad.token, body: { approve: true } });
    assert.equal(ap.status, 403, "an admin cannot approve a pending admin");
    assert.equal((await setRole(ad.token, ad2.memberId, "editor")).status, 403, "an admin cannot demote an admin");
    assert.equal((await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${ad2.memberId}`, { token: ad.token })).status, 403, "nor remove one");
    assert.equal((await setRole(ad.token, s.memberId, "viewer")).status, 403, "nor touch the owner");
    // what admins may do
    assert.equal((await setRole(ad.token, vw.memberId, "editor")).status, 200);
    assert.equal((await h.api("POST", "/v1/tasks", { token: vw.token, body: { title: "now an editor" } })).status, 201, "the new role applies to the next request");
    assert.equal((await setRole(ad.token, vw.memberId, "commenter")).status, 200);
    assert.equal((await h.api("POST", "/v1/tasks", { token: vw.token, body: { title: "x" } })).status, 403, "and a demotion too");
    assert.equal((await invite(ad.token, s.spaceId, { role: "editor" })).status, 201);
    // the owner
    assert.equal((await setRole(s.token, ed.memberId, "admin")).status, 200);
    assert.equal((await setRole(s.token, ad2.memberId, "viewer")).status, 200);
    assert.equal((await setRole(s.token, ed.memberId, "owner")).status, 400, "ownership moves only by transfer");
    assert.equal((await setRole(s.token, s.memberId, "admin")).status, 403, "nobody changes their own role");
    assert.equal((await setRole(ad.token, ad.memberId, "editor")).status, 403);
    assert.equal((await setRole(ed.token, vw.memberId, "viewer")).status, 200, "the promoted admin manages commenters");
    assert.equal((await setRole(vw.token, ed.memberId, "viewer")).status, 403, "a viewer manages nobody");
  });

  test("SM-05 removal takes effect at once: an in-flight delta gets 403, the token goes, its nodes and node keys leave the log", async () => {
    const s = await h.mkSpace("Removal", { node: "rown1" });
    const ed = await h.member(s.spaceId, "editor", { node: "redi1" });
    const ns = nsOf(s.spaceId);
    const p0 = await h.api("PUT", "/v1/data?delta=rown1:0&dk=owner-node-key-0001", { token: s.token, body: plainSnap() });
    const put = await h.api("PUT", "/v1/data?delta=redi1:0&dk=editor-node-key-001", { token: ed.token, body: plainSnap() });
    assert.equal(put.status, 200, put.text); assert.ok(p0.json.delta);
    const log = () => JSON.parse(fs.readFileSync(path.join(h.dataDir, ns, "delta.json"), "utf8"));
    assert.ok(log().nodes.redi1 && log().keys.redi1, "the editor's node is known and bound");
    const body = { v: 1, node: "redi1", key: "editor-node-key-001", epoch: put.json.delta.epoch, vector: put.json.delta.vector, full: [{ coll: "tasks", id: "late", rec: task("late", "pushed while being removed", { updatedAt: Date.now() }) }] };
    // hold the namespace lock, so the editor's push passes the gate and waits for it
    let release; const held = new Promise(r => { release = r; });
    let holding; const hold = h.app.store.withLock("ns:" + ns, () => { holding = h.app.store.locks.get("ns:" + ns); return held; });
    await new Promise(r => setImmediate(r));
    const inflight = h.api("POST", "/v1/delta", { token: ed.token, body });
    // wait for each step's actual condition (a busy machine took longer than the old 200 × 5 ms polls, which then went on
    // regardless: the lock was released before the removal was written and the push went through)
    const until = async (cond, what) => { const end = Date.now() + 20000; while (!cond()) { if (Date.now() > end) assert.fail("timed out waiting: " + what); await new Promise(r => setTimeout(r, 5)); } };
    await until(() => h.app.store.locks.get("ns:" + ns) !== holding, "the push queues on the namespace lock");
    assert.notEqual(h.app.store.locks.get("ns:" + ns), holding, "the push is queued on the namespace lock");
    // hold the removal's write of space.json just after the file is replaced (it shows the removal; the write has not
    // returned yet): the push that takes the namespace lock in that moment must be refused too. It used to pass when the
    // lock came free in that window, since the guards read a cache only updated after the write (1 run in ~10 when busy).
    const spFile = path.join(h.dataDir, ns, "space.json"), realRename = fsp.rename; let replaced, letGo; const atRename = new Promise(r => { replaced = r; }), go = new Promise(r => { letGo = r; });
    fsp.rename = async (a, b) => { await realRename(a, b); if (b === spFile) { replaced(); await go; } };
    let removal;
    try {
      removal = h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${ed.memberId}`, { token: s.token });
      await atRename;
      assert.ok(JSON.parse(fs.readFileSync(spFile, "utf8")).members[ed.memberId].removedAt, "the removal is recorded");
      release(); await hold;
      await until(() => !h.app.store.locks.get("ns:" + ns), "the in-flight push has run under the namespace lock");
    } finally { fsp.rename = realRename; letGo(); }
    const r = await inflight;
    assert.equal(r.status, 403, "the in-flight push is refused: " + r.text); assert.equal(r.json.code, "member_removed");
    const rm = await removal; assert.equal(rm.status, 200); assert.equal(rm.json.nodesDropped, 1);
    assert.equal((await h.api("GET", "/v1/tasks/late", { token: s.token })).status, 404, "nothing of it was applied");
    assert.equal((await h.api("GET", "/v1/data", { token: ed.token })).status, 401, "the token is revoked");
    assert.ok(!log().nodes.redi1, "the node is no longer known"); assert.ok(!log().keys.redi1, "its node key is gone"); assert.ok(log().dropped.redi1);
    assert.ok(log().nodes.rown1 && log().keys.rown1, "other members keep theirs");
    // the removed member's node stays reserved
    const inv = await invite(s.token, s.spaceId, { role: "editor", mode: "link" });
    const again = await join(s.spaceId, inv.json.secret, { node: "redi1" }); assert.equal(again.status, 409); assert.equal(again.json.code, "node_taken");
    assert.ok(!(await view(s.token, s.spaceId)).json.members.some(m => m.id === ed.memberId));
    const secrets = JSON.parse(fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8"));
    assert.ok(!Object.values(secrets).some(e => e.memberId === ed.memberId));
  });

  test("SM-06 a demotion refuses a push already waiting for the namespace lock", async () => {
    const s = await h.mkSpace("Demotion");
    const ed = await h.member(s.spaceId, "editor");
    const ns = nsOf(s.spaceId);
    let release; const held = new Promise(r => { release = r; });
    let holding; const hold = h.app.store.withLock("ns:" + ns, () => { holding = h.app.store.locks.get("ns:" + ns); return held; });
    await new Promise(r => setImmediate(r));
    const inflight = h.api("POST", "/v1/tasks", { token: ed.token, body: { title: "while demoted" } });
    for (let i = 0; i < 200 && h.app.store.locks.get("ns:" + ns) === holding; i++) await new Promise(r => setTimeout(r, 5));
    assert.equal((await h.api("POST", `/v1/spaces/${s.spaceId}/members/${ed.memberId}`, { token: s.token, body: { role: "viewer" } })).status, 200);
    release(); await hold;
    const r = await inflight; assert.equal(r.status, 403); assert.equal(r.json.code, "space_forbidden");
    assert.equal((await h.api("GET", "/v1/tasks", { token: ed.token })).json.tasks.length, 0);
  });

  test("SM-07 leaving: a member may leave, the owner may not; editors remove nobody", async () => {
    const s = await h.mkSpace("Leave");
    const vw = await h.member(s.spaceId, "viewer"), ed = await h.member(s.spaceId, "editor");
    assert.equal((await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${vw.memberId}`, { token: ed.token })).status, 403);
    assert.equal((await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${vw.memberId}`, { token: vw.token })).status, 200);
    assert.equal((await h.api("GET", "/v1/data", { token: vw.token })).status, 401);
    const o = await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${s.memberId}`, { token: s.token }); assert.equal(o.status, 409); assert.equal(o.json.code, "owner_leaves");
    const pend = await h.member(s.spaceId, "pending");
    assert.equal((await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${pend.memberId}`, { token: s.token })).status, 200, "rejecting a pending member");
    assert.equal((await view(pend.token, s.spaceId)).status, 401);
  });

  test("SM-08 transfer: the owner hands the space over and becomes an admin", async () => {
    const s = await h.mkSpace("Transfer");
    const ad = await h.member(s.spaceId, "admin"), pend = await h.member(s.spaceId, "pending");
    assert.equal((await h.api("POST", `/v1/spaces/${s.spaceId}/transfer`, { token: ad.token, body: { to: ad.memberId } })).status, 403);
    assert.equal((await h.api("POST", `/v1/spaces/${s.spaceId}/transfer`, { token: s.token, body: { to: pend.memberId } })).status, 404, "not to a pending member");
    const r = await h.api("POST", `/v1/spaces/${s.spaceId}/transfer`, { token: s.token, body: { to: ad.memberId } }); assert.equal(r.status, 200);
    assert.equal((await view(s.token, s.spaceId)).json.myRole, "admin"); assert.equal((await view(ad.token, s.spaceId)).json.myRole, "owner");
    assert.equal((await h.api("DELETE", `/v1/spaces/${s.spaceId}`, { token: s.token })).status, 403, "the old owner cannot delete it");
    assert.equal((await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${ad.memberId}`, { token: s.token })).status, 403, "nor remove the new owner");
    assert.equal((await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${s.memberId}`, { token: ad.token })).status, 200, "the new owner can remove the old one");
  });

  test("SM-09 PATCH (admin+) and the audit log (space.json, admin+; and DATA_DIR/_audit.log, never a secret)", async () => {
    const s = await h.mkSpace("Audit");
    const ad = await h.member(s.spaceId, "admin"), ed = await h.member(s.spaceId, "editor");
    assert.equal((await h.api("PATCH", "/v1/spaces/" + s.spaceId, { token: ed.token, body: { name: "x" } })).status, 403);
    const p = await h.api("PATCH", "/v1/spaces/" + s.spaceId, { token: ad.token, body: { name: "Renamed", settingsAllow: ["tagMeta"] } }); assert.equal(p.status, 200, p.text);
    assert.equal((await view(ed.token, s.spaceId)).json.name, "Renamed");
    assert.equal((await h.api("PATCH", "/v1/spaces/" + s.spaceId, { token: ad.token, body: { settingsAllow: ["syncedPlugins"] } })).status, 400, "plug-ins are never shared");
    assert.equal((await h.api("PATCH", "/v1/spaces/" + s.spaceId, { token: ad.token, body: { settingsAllow: ["workspaces"] } })).status, 400);
    const inv = await invite(ad.token, s.spaceId, { role: "viewer", mode: "link" });
    const j = await join(s.spaceId, inv.json.secret);
    await h.api("POST", `/v1/spaces/${s.spaceId}/members/${j.json.memberId}`, { token: ad.token, body: { role: "commenter" } });
    await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${j.json.memberId}`, { token: ad.token });
    assert.equal((await h.api("GET", `/v1/spaces/${s.spaceId}/audit`, { token: ed.token })).status, 403);
    const a = await h.api("GET", `/v1/spaces/${s.spaceId}/audit`, { token: ad.token });
    assert.deepEqual(a.json.audit.map(e => e.event), ["create", "member.add", "member.add", "patch", "invite.create", "join", "member.role", "member.remove"]);
    const global = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    for (const ev of ["space.invite.create", "space.join", "space.member.role", "space.member.remove", "space.transfer"]) assert.match(global, new RegExp(`"event":"${ev.replace(/\./g, "\\.")}"`), ev);
    assert.ok(!global.includes(inv.json.secret) && !global.includes(j.json.token), "no invite secret or token in the audit log");
  });

  /* SM-10 (round-3 audit fix: Plane bug 6, Anytype B8, AFFiNE B7) a removed member keeps a name: the audit log comes with the
     names of everyone it names (removed members included), the space view lists removed members as `former`. Failed before. */
  test("SM-10 removed members keep their names: audit names and former members", async () => {
    const s = await h.mkSpace("Names");
    const inv = await invite(s.token, s.spaceId, { role: "editor", mode: "link" });
    const j = await join(s.spaceId, inv.json.secret, { name: "Bea" });
    await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${j.json.memberId}`, { token: s.token });
    const a = await h.api("GET", `/v1/spaces/${s.spaceId}/audit`, { token: s.token });
    assert.ok(a.json.audit.some(e => e.event === "member.remove" && e.member === j.json.memberId));
    assert.equal(a.json.names[j.json.memberId], "Bea", "the removed member's name comes with the log");
    assert.equal(a.json.names[s.memberId], "Olive");
    const v = await view(s.token, s.spaceId);
    assert.ok(!v.json.members.some(m => m.id === j.json.memberId), "not a current member");
    assert.deepEqual(v.json.former.map(m => [m.id, m.name]), [[j.json.memberId, "Bea"]], "listed as a former member with the name");
  });
});
