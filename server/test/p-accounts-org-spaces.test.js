"use strict";
/* Hosted organisations and their shared spaces (src/account-orgs.js leaveSpaces → src/spaces.js removeLibraryMembers; the
 * member token's library tag from src/app.js). Local fake mailer only.
 *   POS-01 a member removed from the organisation loses the memberships their library made in its linked spaces (the
 *          token stops working, the roster shows them removed, audited); spaces not linked to it and other members stay
 *   POS-02 a member who leaves the organisation leaves its linked spaces the same way
 *   POS-03 a join without the library's token is not tied to the library and stays (the documented limit)
 * Run: cd server && node --test test/p-accounts-org-spaces.test.js */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startSaas, tokenIn, newDevice } = require("./p-accounts-helpers");

describe("organisation members and shared spaces", () => {
  let h, A, B, C, devA, devB, devC, org, linked, other;
  const join = async (spaceId, secret, node, dev) => h.api("POST", "/v1/join", { token: dev ? dev.credential : null, body: { spaceId, secret, name: node, node } });
  const owner = id => (id === linked.spaceId ? linked : other).token;
  const invite = async spaceId => (await h.api("POST", `/v1/spaces/${spaceId}/invites`, { token: owner(spaceId), body: { role: "editor", mode: "link", maxUses: 10 } })).json.secret;
  const audit = () => fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
  before(async () => {
    h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SPACES: "1" });
    A = await h.signup("alice@example.org"); B = await h.signup("bob@example.org"); C = await h.signup("carol@example.org");
    devA = newDevice(); devB = newDevice(); devC = newDevice();
    for (const [x, d] of [[A, devA], [B, devB], [C, devC]]) assert.equal((await x.call("POST", "/account/api/devices", d)).status, 201);
    org = (await A.call("POST", "/account/api/orgs", { name: "Acme" })).json;
    for (const [x, email] of [[B, "bob@example.org"], [C, "carol@example.org"]]) {
      assert.equal((await A.call("POST", `/account/api/orgs/${org.id}/invites`, { email })).status, 201);
      const tok = tokenIn((await h.waitMail({ to: email, kind: "account-invite" })).text, "invite");
      assert.equal((await x.call("POST", "/account/api/orgs/accept", { token: tok })).status, 200);
    }
    linked = (await h.api("POST", "/v1/spaces", { token: devA.credential, body: { name: "Team board", node: "na1", memberName: "Alice" } })).json;
    other = (await h.api("POST", "/v1/spaces", { token: devA.credential, body: { name: "Not the org's", node: "na2", memberName: "Alice" } })).json;
    assert.equal((await A.call("POST", `/account/api/orgs/${org.id}/spaces`, { spaceId: linked.spaceId })).status, 201);
  });
  after(() => h.close());

  test("POS-01 removing a member takes them out of the organisation's linked spaces (audited); others stay", async () => {
    const s1 = await invite(linked.spaceId), s2 = await invite(other.spaceId);
    const b1 = await join(linked.spaceId, s1, "nb1", devB); assert.equal(b1.status, 201, b1.text);
    const b2 = await join(other.spaceId, s2, "nb2", devB); assert.equal(b2.status, 201, b2.text);
    const c1 = await join(linked.spaceId, s1, "nc1", devC); assert.equal(c1.status, 201, c1.text);
    assert.equal((await h.api("GET", "/v1/tasks", { token: b1.json.token })).status, 200);
    const r = await A.call("DELETE", `/account/api/orgs/${org.id}/members/${B.account.id}`, {});
    assert.equal(r.status, 200, r.text);
    assert.equal((await h.api("GET", "/v1/tasks", { token: b1.json.token })).status, 401, "the linked space's membership is gone");
    assert.equal((await h.api("GET", "/v1/tasks", { token: b2.json.token })).status, 200, "a space not linked to the organisation stays");
    assert.equal((await h.api("GET", "/v1/tasks", { token: c1.json.token })).status, 200, "other members stay");
    const sp = await h.app.spaces.load(h.app.spaces.spaceNs(linked.spaceId));
    assert.ok(sp.members[b1.json.memberId].removedAt, "the roster shows the member removed");
    assert.equal(sp.members[b1.json.memberId].removedBy, "org:" + org.id);
    assert.ok(sp.audit.some(e => e.event === "member.remove" && e.member === b1.json.memberId && e.by === "org:" + org.id));
    const a = audit().find(e => e.event === "org.space-member-remove" && e.member === "account:" + B.account.id);
    assert.ok(a, "audited"); assert.equal(a.space, linked.spaceId); assert.equal(a.members, 1);
    const roster = await h.api("GET", `/v1/spaces/${linked.spaceId}`, { token: linked.token });
    assert.ok(!roster.json.members.some(m => m.id === b1.json.memberId), "not listed as a member any more");
  });

  test("POS-02 leaving the organisation leaves its linked spaces", async () => {
    const c1 = (await h.api("GET", `/v1/spaces/${linked.spaceId}`, { token: linked.token })).json.members.find(m => m.name === "nc1");
    assert.ok(c1);
    const r = await C.call("DELETE", `/account/api/orgs/${org.id}/members/${C.account.id}`, {});
    assert.equal(r.status, 200, r.text);
    const sp = await h.app.spaces.load(h.app.spaces.spaceNs(linked.spaceId));
    assert.ok(sp.members[c1.id].removedAt);
    assert.ok(audit().some(e => e.event === "org.space-member-remove" && e.member === "account:" + C.account.id));
    assert.ok(sp.members[Object.keys(sp.members).find(id => sp.members[id].role === "owner")], "the owner stays");
  });

  test("POS-03 a join made without the library's token is not tied to the library", async () => {
    const D = await h.signup("dave@example.org"); const devD = newDevice();
    assert.equal((await D.call("POST", "/account/api/devices", devD)).status, 201);
    assert.equal((await A.call("POST", `/account/api/orgs/${org.id}/invites`, { email: "dave@example.org" })).status, 201);
    const tok = tokenIn((await h.waitMail({ to: "dave@example.org", kind: "account-invite" })).text, "invite");
    assert.equal((await D.call("POST", "/account/api/orgs/accept", { token: tok })).status, 200);
    const d1 = await join(linked.spaceId, await invite(linked.spaceId), "nd1", null);
    assert.equal(d1.status, 201);
    assert.equal((await A.call("DELETE", `/account/api/orgs/${org.id}/members/${D.account.id}`, {})).status, 200);
    assert.equal((await h.api("GET", "/v1/tasks", { token: d1.json.token })).status, 200, "unknown to the server as Dave's: it stays");
  });
});
