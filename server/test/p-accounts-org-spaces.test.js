"use strict";
/* Hosted organisations and their shared spaces (src/account-orgs.js leaveSpaces → src/spaces.js removeLibraryMembers; the
 * member token's library tag from src/app.js). Local fake mailer only.
 *   POS-01 a member removed from the organisation loses the memberships their library made in its linked spaces (the
 *          token stops working, the roster shows them removed, audited); spaces not linked to it and other members stay
 *   POS-02 a member who leaves the organisation leaves its linked spaces the same way
 *   POS-03 a join without the library's token or an account session is not tied to the library and stays
 *   POS-04 a join with only the invite link but a live account session (cookie) is tied to the account and removed with it;
 *          a forged session ties nothing and never fails the join
 *   POS-05 POST /v1/spaces/:id/link ties a link-only membership later (library credential + member token: 404 for a
 *          token of no member of that space, 403 for a member token as credential, idempotent, 409 once tied elsewhere)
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

  /** A new organisation member (account + device) of org. */
  async function newMember(email) {
    const X = await h.signup(email); const dev = newDevice();
    assert.equal((await X.call("POST", "/account/api/devices", dev)).status, 201);
    assert.equal((await A.call("POST", `/account/api/orgs/${org.id}/invites`, { email })).status, 201);
    assert.equal((await X.call("POST", "/account/api/orgs/accept", { token: tokenIn((await h.waitMail({ to: email, kind: "account-invite" })).text, "invite") })).status, 200);
    return { X, dev };
  }

  test("POS-04 a join with only the invite link but a live account session (the cookie) is tied to the account's library", async () => {
    const { X: E } = await newMember("erin@example.org");
    // the browser on this server's own origin: no library token, the account cookie rides along
    const e1 = await E.call("POST", "/v1/join", { spaceId: linked.spaceId, secret: await invite(linked.spaceId), name: "ne1", node: "ne1" });
    assert.equal(e1.status, 201, e1.text);
    // an expired or forged session ties nothing (and never fails the join)
    const forged = await h.api("POST", "/v1/join", { token: null, headers: { Cookie: "trellis-acct=tas_" + "x".repeat(60) }, body: { spaceId: linked.spaceId, secret: await invite(linked.spaceId), name: "nx1", node: "nx1" } });
    assert.equal(forged.status, 201, forged.text);
    assert.equal((await A.call("DELETE", `/account/api/orgs/${org.id}/members/${E.account.id}`, {})).status, 200);
    assert.equal((await h.api("GET", "/v1/tasks", { token: e1.json.token })).status, 401, "removed with the person");
    assert.equal((await h.api("GET", "/v1/tasks", { token: forged.json.token })).status, 200, "the untied join stays");
  });

  test("POS-05 a membership joined with only the link is tied later with the library's credential (POST …/link); old tokens keep working", async () => {
    const { X: F, dev: devF } = await newMember("frank@example.org");
    const f1 = await join(linked.spaceId, await invite(linked.spaceId), "nf1", null);
    assert.equal(f1.status, 201);
    const link = (cred, memberToken, sid = linked.spaceId) => h.api("POST", `/v1/spaces/${sid}/link`, { token: cred, body: { memberToken } });
    // proof of holding both: an unknown token, another space's token, a member token as the credential
    assert.equal((await link(devF.credential, "tmem_" + "A".repeat(43))).status, 404);
    assert.equal((await link(devF.credential, f1.json.token, other.spaceId)).status, 404, "the token of another space");
    assert.equal((await link(f1.json.token, f1.json.token)).status, 403, "a member token is not a library credential");
    const r = await link(devF.credential, f1.json.token);
    assert.equal(r.status, 200, r.text); assert.equal(r.json.memberId, f1.json.memberId);
    assert.equal((await link(devF.credential, f1.json.token)).status, 200, "again: idempotent");
    assert.equal((await link(devA.credential, f1.json.token)).status, 409, "tied already: no other library takes it over");
    assert.equal((await h.api("GET", "/v1/tasks", { token: f1.json.token })).status, 200, "the member token itself is unchanged");
    const sp = await h.app.spaces.load(h.app.spaces.spaceNs(linked.spaceId));
    assert.ok(sp.audit.some(e => e.event === "member.link" && e.member === f1.json.memberId));
    assert.equal((await A.call("DELETE", `/account/api/orgs/${org.id}/members/${F.account.id}`, {})).status, 200);
    assert.equal((await h.api("GET", "/v1/tasks", { token: f1.json.token })).status, 401, "removed with the person");
  });
});
