"use strict";
/* Access rules of the sync server's routers that the tests of each area did not reach (found by taking one rule out at a
   time); router-rows.test.js reads the rules the route tables spell out.
   RAC-01  organisations: a member removes nobody but itself and unlinks only its own spaces; an admin removes members, not
           admins (src/account-orgs.js)
   RAC-02  the routers of devices, connections and spaces refuse a caller of another kind themselves, whatever was checked
           before them (src/devices.js, src/connect.js, src/spaces.js)
   RAC-03  with publishing turned off, pages published before are not served (src/publish.js)
   RAC-04  the public API takes no capture-only token, and failed sign-ins lock an address out of it (src/int-api.js)
   RAC-05  an API token limited to some projects sees and changes only what is in them (src/handlers/records.js)
   RAC-06  phrase sign-in is managed with the library's own sign-ins only, whatever was checked before (src/handlers/secrets.js),
           and the import takes no token limited to some projects (src/handlers/records.js) */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createRecords } = require("../src/handlers/records");
const { createSecrets } = require("../src/handlers/secrets");
const { createConnect } = require("../src/connect");
const { startApp, startSpaces } = require("./helpers");
const { startSaas, newDevice, tokenIn } = require("./accounts-helpers");

test("RAC-01 who may remove whom, and unlink which space, in an organisation", async () => {
  const h = await startSaas({ TRELLIS_SYNC_SPACES: "1" });
  try {
    const people = {}; // A owns it, B and D are admins, C and E members
    for (const k of ["A", "B", "C", "D", "E"]) people[k] = await h.signup(k.toLowerCase() + "@example.org");
    const org = (await people.A.call("POST", "/account/api/orgs", { name: "Acme" })).json, at = `/account/api/orgs/${org.id}`;
    for (const [k, role] of [["B", "admin"], ["C", "member"], ["D", "admin"], ["E", "member"]]) {
      const email = k.toLowerCase() + "@example.org", inv = await people.A.call("POST", at + "/invites", { email, role });
      assert.equal(inv.status, 201, inv.text);
      const mail = await h.waitMail({ to: email, kind: "account-invite" });
      assert.equal((await people[k].call("POST", "/account/api/orgs/accept", { token: tokenIn(mail.text, "invite") })).status, 200);
    }
    const remove = (who, whom) => people[who].call("DELETE", `${at}/members/${people[whom].account.id}`, {});
    for (const [who, whom, status, code] of [["C", "E", 403, "org_forbidden"], ["C", "B", 403, "org_forbidden"], ["B", "D", 403, "org_forbidden"], ["B", "A", 409, "owner_stays"], ["A", "A", 409, "owner_stays"]]) {
      const r = await remove(who, whom); assert.equal(r.status, status, `${who} removes ${whom}: ${r.text}`); assert.equal(r.json.code, code);
    }
    const device = newDevice(); assert.equal((await people.A.call("POST", "/account/api/devices", device)).status, 201);
    const sp = (await h.api("POST", "/v1/spaces", { token: device.credential, body: { name: "Board", node: "n1", memberName: "A" } })).json;
    assert.equal((await people.A.call("POST", at + "/spaces", { spaceId: sp.spaceId })).status, 201);
    const unlink = who => people[who].call("DELETE", `${at}/spaces/${sp.spaceId}`, {});
    assert.equal((await unlink("C")).status, 403, "a member unlinks only what it linked");
    assert.equal((await unlink("B")).status, 200);
    assert.equal((await remove("B", "E")).status, 200, "an admin removes a member");
    assert.equal((await remove("C", "C")).status, 200, "a member leaves");
    assert.equal((await remove("A", "B")).status, 200, "the owner removes an admin");
  } finally { await h.close(); }
});

test("RAC-02 the routers refuse a caller of another kind themselves", async () => {
  const h = await startSpaces();
  try {
    const untouched = { writeHead() { throw new Error("answered"); }, setHeader() {}, end() { throw new Error("answered"); } };
    const ID = "a".repeat(22), c = (M, path, auth) => ({ M, seg: path.split("/"), ns: "0".repeat(64), auth, q: {}, readJson: async () => ({}), send: () => { throw new Error("answered"); } });
    const connect = createConnect({ store: h.app.store, service: h.app.service });
    const refused = (call, what) => assert.rejects(async () => call(), e => e.status === 403, what);
    for (const auth of [{ kind: "api", scopes: ["write"] }, { kind: "capture" }, { kind: "member", role: "owner" }]) {
      for (const [M, p] of [["GET", "devices"], ["POST", "devices"], ["GET", "devices/activity"], ["GET", "devices/settings"], ["PATCH", "devices/settings"], ["DELETE", "devices/untied"], ["PATCH", "devices/" + ID], ["DELETE", "devices/" + ID], ["PUT", `devices/${ID}/credential`], ["GET", "setup-key"], ["POST", "setup-key"]]) await refused(() => h.app.devices.route({ headers: {} }, untouched, c(M, p, auth)), `${auth.kind}: ${M} ${p}`);
      for (const [M, p] of [["GET", "connectors"], ["PUT", "connectors"], ["GET", "connectors/connections"], ["POST", "connectors/connections"], ["DELETE", "connectors/connections/x"], ["GET", "connectors/nope"]]) await refused(() => connect.manage({ headers: {} }, untouched, c(M, p, auth)), `${auth.kind}: ${M} ${p}`);
      if (auth.kind !== "member") for (const [M, p] of [["GET", "spaces"], ["GET", "spaces/" + ID], ["DELETE", "spaces/" + ID]]) await refused(() => h.app.spaces.route({ headers: {} }, untouched, c(M, p, auth)), `${auth.kind}: ${M} ${p}`);
    }
  } finally { await h.close(); }
});

test("RAC-03 publishing turned off: a page published before is not served", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  const made = await h.api("POST", "/v1/publish", { body: { kind: "page", title: "Plan", ref: "p1", doc: { md: "# Plan" } } });
  assert.equal(made.status, 201, made.text);
  assert.equal((await h.api("GET", made.json.path, { token: null })).status, 200);
  await new Promise(r => h.app.server.close(r));
  const copy = h.dataDir + "-off"; fs.cpSync(h.dataDir, copy, { recursive: true }); fs.rmSync(h.dataDir, { recursive: true, force: true });
  const off = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_DATA_DIR: copy, TRELLIS_SYNC_PUBLISH: "0" });
  try { assert.equal((await off.api("GET", made.json.path, { token: null })).status, 404); } finally { await off.close(); fs.rmSync(copy, { recursive: true, force: true }); }
});

test("RAC-04 the public API: a capture-only token is refused, and failed sign-ins lock an address out", async () => {
  const h = await startApp({ TRELLIS_SYNC_PUBLIC_API: "1", TRELLIS_SYNC_AUTH_FAILURE_MAX: "3" });
  try {
    const capture = (await h.api("POST", "/v1/capture-tokens", { body: { label: "phone" } })).json.token;
    const r = await h.api("GET", "/api/v1/tasks", { token: capture });
    assert.equal(r.status, 403); assert.equal(r.json.code, "token_not_accepted");
    const seen = [];
    for (let i = 0; i < 6; i++) { const x = await h.api("GET", "/api/v1/tasks", { token: "not-a-token-0123456789" }); seen.push(x.status); if (x.status === 429) assert.ok(Number(x.headers.get("retry-after")) > 0); }
    assert.equal(seen[0], 401); assert.equal(seen[5], 429, seen.join(" "));
    assert.equal((await h.api("GET", "/api/v1/tasks", {})).status, 429, "the address, not the token");
  } finally { await h.close(); }
});

test("RAC-05 a token limited to one project, on every route of tasks and projects", async () => {
  const h = await startApp({});
  try {
    const project = async name => (await h.api("POST", "/v1/projects", { body: { name } })).json.id;
    const mine = await project("Mine"), other = await project("Other");
    const task = async (title, projectId) => (await h.api("POST", "/v1/tasks", { body: { title, props: projectId ? { projectId } : {} } })).json.id;
    const inside = await task("inside", mine), outside = await task("outside", other), loose = await task("no project", null), trash = await task("in trash", other);
    assert.equal((await h.api("DELETE", "/v1/tasks/" + trash)).status, 200);
    const token = (await h.api("POST", "/v1/api-tokens", { body: { label: "one project", scopes: ["read", "write"], projects: [mine] } })).json.token;
    const as = (M, p, body) => h.api(M, p, { token, body });
    const before = (await h.api("GET", "/v1/data")).json;

    assert.deepEqual((await as("GET", "/v1/tasks?all=1")).json.tasks.map(t => t.id), [inside]);
    assert.deepEqual((await as("GET", "/v1/projects")).json.projects.map(p => p.id), [mine]);
    const refusals = [["POST", "/v1/tasks", 403, { title: "x", props: { projectId: other } }], ["POST", "/v1/tasks", 403, { input: "x +Brand-new" }], ["PATCH", "/v1/tasks/" + inside, 403, { projectId: other }],
      ["POST", "/v1/projects", 403, { name: "New" }], ["POST", "/v1/import", 403, { format: "taskwarrior", text: "[]" }],
      ["GET", "/v1/projects/" + other, 404], ["PATCH", "/v1/projects/" + other, 404, { name: "Renamed" }], ["DELETE", "/v1/projects/" + other, 404], ["DELETE", `/v1/tasks/${trash}?purge=1`, 404], ["POST", `/v1/tasks/${trash}/restore`, 403]];
    for (const id of [outside, loose]) refusals.push(["GET", "/v1/tasks/" + id, 404], ["PATCH", "/v1/tasks/" + id, 404, { title: "changed" }], ["DELETE", "/v1/tasks/" + id, 404], ["POST", `/v1/tasks/${id}/complete`, 404], ["POST", `/v1/tasks/${id}/archive`, 404],
      ["POST", `/v1/tasks/${id}/comments`, 404, { text: "hi" }], ["DELETE", `/v1/tasks/${id}/comments/c1`, 404], ["POST", `/v1/tasks/${id}/reopen`, 403, {}]);
    for (const [M, p, status, body] of refusals) { const r = await as(M, p, body); assert.equal(r.status, status, `${M} ${p}: ${r.text}`); }
    const after = (await h.api("GET", "/v1/data")).json;
    assert.deepEqual([after.tasks, after.projects], [before.tasks, before.projects], "nothing changed");

    const made = await as("POST", "/v1/tasks", { title: "lands in its project" });
    assert.equal(made.status, 201); assert.equal(made.json.projectId, mine);
    assert.equal((await as("PATCH", "/v1/tasks/" + inside, { title: "mine to change" })).status, 200);
    assert.equal((await as("PATCH", "/v1/projects/" + mine, { name: "Renamed" })).status, 200);
  } finally { await h.close(); }
});

test("RAC-06 phrase sign-in and the import refuse the wrong caller themselves", async () => {
  const stop = new Proxy({}, { get: (_, k) => { throw new Error(String(k) + " touched"); } });
  const { handlers } = createSecrets({ config: {}, store: stop, devices: stop, eventStream: stop, nsSet: stop, clock: () => new Date(), publicBase: () => "http://x" });
  for (const kind of ["api", "capture", "member"]) for (const M of ["GET", "HEAD", "PUT", "DELETE"]) {
    await assert.rejects(async () => handlers["GET PUT DELETE /v1/recovery"]({ headers: {} }, {}, { M, seg: ["recovery"], ns: "n", q: {}, auth: { kind } }), e => e.status === 403, `${kind}: ${M}`);
  }
  const records = createRecords({ config: {}, service: stop });
  await assert.rejects(async () => records.handlers["POST /v1/import"]({ headers: {} }, {}, { M: "POST", seg: ["import"], ns: "n", q: {}, auth: { kind: "api", projects: ["p1"] }, lim: new Set(["p1"]) }), e => e.status === 403);
});
