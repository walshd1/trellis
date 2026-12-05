"use strict";
/* Hosted accounts: organisations and tenant isolation (package p-accounts, src/account-orgs.js). Every cross-tenant attempt
 * (another account's library, organisation, invites, spaces, devices, sessions, export) must answer 403 or 404. Local fakes
 * only. Test ids PT-xx. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { snap, task } = require("./helpers");
const { startSaas, tokenIn, newDevice, PASS } = require("./p-accounts-helpers");

describe("organisations and tenant isolation", () => {
  let h, A, B, C, devA, devB;
  before(async () => {
    h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_SAAS_ORG_SEATS: "3" });
    A = await h.signup("alice@example.org"); B = await h.signup("bob@example.org"); C = await h.signup("carol@example.org");
    devA = newDevice(); devB = newDevice();
    assert.equal((await A.call("POST", "/account/api/devices", devA)).status, 201);
    assert.equal((await B.call("POST", "/account/api/devices", devB)).status, 201);
    await h.api("PUT", "/v1/data", { token: devA.credential, body: snap("a1", { ta: task("ta", "Alice's secret task") }) });
  });
  after(() => h.close());

  test("PT-01 a device of one account never reads or writes another's library", async () => {
    assert.notEqual(A.ns, B.ns);
    const r = await h.api("GET", "/v1/tasks", { token: devB.credential });
    assert.equal(r.status, 200); assert.equal(r.json.tasks.length, 0, "B sees only its own (empty) library");
    const all = await h.api("GET", "/v1/data", { token: devB.credential });
    assert.ok(!JSON.stringify(all.json).includes("Alice's secret task"));
    // a library id is not a credential
    assert.equal((await h.api("GET", "/v1/tasks", { token: A.ns })).status, 401);
    // B's account can't remove or list A's devices
    assert.equal((await B.call("DELETE", "/account/api/devices/" + devA.id, {})).status, 404);
    assert.equal((await h.api("GET", "/v1/tasks", { token: devA.credential })).status, 200, "A's device still works");
    const list = await B.call("GET", "/account/api/devices");
    assert.ok(!list.json.devices.some(d => d.id === devA.id));
    // re-registering A's credential under B is refused
    const steal = await B.call("POST", "/account/api/devices", devA);
    assert.ok([409].includes(steal.status), steal.text);
  });

  test("PT-02 sessions: another account's session id can't be revoked; a cookie is bound to its account", async () => {
    const sa = (await A.call("GET", "/account/api/sessions")).json.sessions[0];
    assert.equal((await B.call("DELETE", "/account/api/sessions/" + sa.id, {})).status, 404);
    assert.equal((await A.call("GET", "/account/api/me")).status, 200);
  });

  let org, inviteTok;
  test("PT-03 create an organisation, invite by e-mail (signed, single use, bound to the address), accept", async () => {
    const r = await A.call("POST", "/account/api/orgs", { name: "Acme" });
    assert.equal(r.status, 201, r.text); org = r.json;
    assert.equal(org.myRole, "owner"); assert.equal(org.plan, "free"); assert.equal(org.seats.used, 1); assert.equal(org.seats.limit, 3);
    const inv = await A.call("POST", `/account/api/orgs/${org.id}/invites`, { email: "bob@example.org", role: "member" });
    assert.equal(inv.status, 201, inv.text);
    const m = await h.waitMail({ to: "bob@example.org", kind: "account-invite" });
    inviteTok = tokenIn(m.text, "invite");
    // carol (another address) can't use bob's invite
    const wrong = await C.call("POST", "/account/api/orgs/accept", { token: inviteTok });
    assert.equal(wrong.status, 403); assert.equal(wrong.json.code, "invite_other_address");
    const ok = await B.call("POST", "/account/api/orgs/accept", { token: inviteTok });
    assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.org.role, "member");
    assert.equal((await B.call("POST", "/account/api/orgs/accept", { token: inviteTok })).status, 410, "single use");
    const forged = await C.call("POST", "/account/api/orgs/accept", { token: inviteTok.slice(0, -2) + "AA" });
    assert.equal(forged.status, 410);
    const view = await B.call("GET", "/account/api/orgs/" + org.id);
    assert.equal(view.status, 200); assert.equal(view.json.members.length, 2); assert.equal(view.json.invites, undefined, "members don't see invites");
    assert.deepEqual((await B.call("GET", "/account/api/orgs")).json.orgs.map(o => o.id), [org.id]);
    assert.equal((await h.app.accounts.seats(org.id)).used, 2);
  });

  test("PT-04 a non-member gets 404 for everything about the organisation", async () => {
    const id = org.id;
    for (const [M, p, b] of [["GET", `/account/api/orgs/${id}`], ["PATCH", `/account/api/orgs/${id}`, { name: "Mine" }], ["DELETE", `/account/api/orgs/${id}`, { passphrase: PASS }],
      ["POST", `/account/api/orgs/${id}/invites`, { email: "x@example.org" }], ["GET", `/account/api/orgs/${id}/invites`], ["DELETE", `/account/api/orgs/${id}/invites/abc`, {}],
      ["DELETE", `/account/api/orgs/${id}/members/${B.account.id}`, {}], ["POST", `/account/api/orgs/${id}/transfer`, { to: B.account.id, passphrase: PASS }], ["GET", `/account/api/orgs/${id}/spaces`]]) {
      const r = await C.call(M, p, b);
      assert.equal(r.status, 404, `${M} ${p} → ${r.status}`);
    }
    assert.ok(!(await C.call("GET", "/account/api/orgs")).json.orgs.length);
    // a guessed id answers the same 404 as a real one
    assert.equal((await C.call("GET", "/account/api/orgs/" + "A".repeat(22))).status, 404);
  });

  test("PT-05 roles: a member can't invite, rename, remove others or delete; an admin can't invite admins", async () => {
    const id = org.id;
    assert.equal((await B.call("POST", `/account/api/orgs/${id}/invites`, { email: "dan@example.org" })).status, 403);
    assert.equal((await B.call("PATCH", `/account/api/orgs/${id}`, { name: "Bob Inc" })).status, 403);
    assert.equal((await B.call("DELETE", `/account/api/orgs/${id}/members/${A.account.id}`, {})).status, 409, "the owner can't be removed");
    assert.equal((await B.call("DELETE", `/account/api/orgs/${id}`, { passphrase: PASS })).status, 403);
    assert.equal((await B.call("PATCH", `/account/api/orgs/${id}/members/${B.account.id}`, { role: "admin" })).status, 403);
    assert.equal((await A.call("PATCH", `/account/api/orgs/${id}/members/${B.account.id}`, { role: "admin" })).status, 200);
    assert.equal((await B.call("POST", `/account/api/orgs/${id}/invites`, { email: "dan@example.org", role: "admin" })).status, 403);
    assert.equal((await B.call("POST", `/account/api/orgs/${id}/invites`, { email: "dan@example.org", role: "member" })).status, 201);
    assert.equal((await B.call("GET", `/account/api/orgs/${id}/invites`)).json.invites.length, 1);
  });

  test("PT-06 seats: members plus open invites stay within the limit", async () => {
    const id = org.id; // 2 members + dan's invite = 3 of 3
    const r = await A.call("POST", `/account/api/orgs/${id}/invites`, { email: "erin@example.org" });
    assert.equal(r.status, 409); assert.equal(r.json.code, "seats_full");
    const inv = (await A.call("GET", `/account/api/orgs/${id}/invites`)).json.invites[0];
    assert.equal((await C.call("DELETE", `/account/api/orgs/${id}/invites/${inv.id}`, {})).status, 404, "a non-member can't revoke");
    assert.equal((await A.call("DELETE", `/account/api/orgs/${id}/invites/${inv.id}`, {})).status, 200);
    assert.equal((await A.call("POST", `/account/api/orgs/${id}/invites`, { email: "carol@example.org" })).status, 201);
  });

  test("PT-07 shared spaces: only a space your own library created can be linked; members see it", async () => {
    const sp = await h.api("POST", "/v1/spaces", { token: devA.credential, body: { name: "Team board", node: "na1", memberName: "Alice" } });
    assert.equal(sp.status, 201, sp.text);
    const spB = await h.api("POST", "/v1/spaces", { token: devB.credential, body: { name: "Bob's", node: "nb1", memberName: "Bob" } });
    assert.equal((await B.call("POST", `/account/api/orgs/${org.id}/spaces`, { spaceId: sp.json.spaceId })).status, 404, "Alice's space isn't Bob's to link");
    assert.equal((await A.call("POST", `/account/api/orgs/${org.id}/spaces`, { spaceId: spB.json.spaceId })).status, 404, "nor Bob's Alice's");
    const link = await A.call("POST", `/account/api/orgs/${org.id}/spaces`, { spaceId: sp.json.spaceId });
    assert.equal(link.status, 201, link.text);
    const list = await B.call("GET", `/account/api/orgs/${org.id}/spaces`);
    assert.equal(list.json.spaces[0].name, "Team board");
    assert.equal((await C.call("GET", `/account/api/orgs/${org.id}/spaces`)).status, 404);
    // a space's member token is no way into an account route or another library
    assert.equal((await h.api("GET", "/v1/tasks", { token: sp.json.token })).status, 200);
    assert.equal((await h.client().call("GET", "/account/api/me", undefined, { headers: { Authorization: "Bearer " + sp.json.token } })).status, 401);
  });

  test("PT-08 transfer ownership needs the passphrase; the old owner becomes admin; the owner can't leave before", async () => {
    assert.equal((await A.call("DELETE", `/account/api/orgs/${org.id}/members/${A.account.id}`, {})).status, 409);
    assert.equal((await A.call("POST", `/account/api/orgs/${org.id}/transfer`, { to: B.account.id, passphrase: "wrong passphrase" })).status, 401);
    assert.equal((await A.call("POST", `/account/api/orgs/${org.id}/transfer`, { to: C.account.id, passphrase: PASS })).status, 400, "only to a member");
    const t = await A.call("POST", `/account/api/orgs/${org.id}/transfer`, { to: B.account.id, passphrase: PASS });
    assert.equal(t.status, 200, t.text);
    const v = await A.call("GET", "/account/api/orgs/" + org.id);
    assert.equal(v.json.myRole, "admin"); assert.equal(v.json.ownerId, B.account.id);
    assert.equal((await A.call("DELETE", `/account/api/orgs/${org.id}/members/${A.account.id}`, {})).status, 200, "an admin may leave");
    assert.equal((await A.call("GET", "/account/api/orgs/" + org.id)).status, 404, "gone after leaving");
  });

  test("PT-09 export and deletion act on the caller's own account only", async () => {
    const r = await B.call("POST", "/account/api/export", { passphrase: PASS });
    assert.equal(r.status, 200);
    const names = require("../src/account-util").readZip(r.buf).map(f => f.name);
    assert.ok(names.includes("account.json"));
    const acct = JSON.parse(require("../src/account-util").readZip(r.buf).find(f => f.name === "account.json").data);
    assert.equal(acct.email, "bob@example.org");
    const body = r.buf.toString("latin1");
    assert.ok(!body.includes("Alice's secret task"), "nothing of Alice's library");
    // the owner of an organisation can't delete the account
    const del = await B.call("POST", "/account/api/delete", { passphrase: PASS });
    assert.equal(del.status, 409); assert.equal(del.json.code, "owns_orgs");
    // signed out: nothing
    assert.equal((await h.client().call("POST", "/account/api/export", { passphrase: PASS })).status, 401);
  });

  test("PT-10 the server administrator API lists accounts only with an admin session", async () => {
    const r = await h.api("GET", "/admin/api/accounts", { token: null });
    assert.ok([401, 403].includes(r.status), String(r.status));
  });
});
