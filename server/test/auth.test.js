"use strict";
/**
 * src/auth.js createAuth, alone with stub parts (clean code audit SRV-02 step 2): Basic credentials, the order of bearer
 * lookups, the device proof rule, API token scopes, the audit actor and path secrets. The HTTP suite covers the same code
 * through the routes. Ids: AUT-01 to AUT-06.
 */
const test = require("node:test");
const assert = require("node:assert");
const { createAuth } = require("../src/auth");
const { sha256 } = require("../src/store");

const TOKEN = "t".repeat(40), NS = sha256(TOKEN);
function make({ secrets = {}, proof = () => {}, retired = () => false } = {}) {
  const touched = [], fails = [];
  const ctx = {
    store: { lookupSecret: async s => (secrets[s] ? Object.assign({}, secrets[s]) : null) },
    nsSet: new Set([NS]),
    devices: { retired, auth: e => ({ ns: e.ns, kind: "full", via: "device", deviceId: e.id, removed: e.kind === "device-removed" }) },
    tsec: { policy: "on", checkProof: proof },
    clock: () => new Date("2026-06-01T00:00:00Z"),
    publicApi: { touch: (ns, id) => touched.push(id) },
    spaces: null,
    authFails: { over: ip => ip === "blocked", hit: ip => fails.push(ip) },
  };
  return { A: createAuth(ctx), touched, fails };
}
const req = h => ({ headers: h });

test("AUT-01 bearer: a configured token is full; a retired one, an unknown one and no header are null", async () => {
  assert.deepStrictEqual(await make().A.authenticate(req({ authorization: "Bearer " + TOKEN })), { ns: NS, kind: "full" });
  assert.strictEqual(await make({ retired: () => true }).A.authenticate(req({ authorization: "Bearer " + TOKEN })), null);
  assert.strictEqual(await make().A.authenticate(req({ authorization: "Bearer " + "u".repeat(40) })), null);
  assert.strictEqual(await make().A.authenticate(req({})), null);
});

test("AUT-02 API tokens: scopes and projects come from the entry, last use is noted, an expired one is null", async () => {
  const live = { kind: "api", ns: NS, id: "k1", scopes: ["read"], projects: [] };
  const old = { kind: "api", ns: NS, id: "k2", scopes: ["read"], expiresAt: "2026-01-01T00:00:00Z" };
  const { A, touched } = make({ secrets: { tapi_live: live, tapi_old: old } });
  assert.deepStrictEqual(await A.authenticate(req({ authorization: "Bearer tapi_live" })), { ns: NS, kind: "api", id: "k1", scopes: ["read"], projects: [] });
  assert.strictEqual(await A.authenticate(req({ authorization: "Bearer tapi_old" })), null);
  assert.deepStrictEqual(touched, ["k1"]);
});

test("AUT-03 a refused device proof answers like no credential; a removed device is returned as removed, unproven", async () => {
  const secrets = { dev_cred_aaaaaaaaaaaa: { kind: "device", ns: NS, id: "d1" }, dev_gone_aaaaaaaaaaaa: { kind: "device-removed", ns: NS, id: "d2" } };
  const refuse = make({ secrets, proof: () => { throw new Error("no proof"); } }).A;
  assert.strictEqual(await refuse.authenticateProven(req({ authorization: "Bearer dev_cred_aaaaaaaaaaaa" })), null);
  const gone = await refuse.authenticateProven(req({ authorization: "Bearer dev_gone_aaaaaaaaaaaa" }));
  assert.strictEqual(gone.removed, true);
  assert.strictEqual((await make({ secrets }).A.authenticateProven(req({ authorization: "Bearer dev_cred_aaaaaaaaaaaa" }))).deviceId, "d1");
});

test("AUT-04 Basic: the password, then the user name; the configured token signs in by its hash", () => {
  const { A } = make();
  const b = (u, p) => req({ authorization: "Basic " + Buffer.from(u + ":" + p).toString("base64") });
  assert.deepStrictEqual(A.basicCredentials(b("user", "pass")), ["pass", "user"]);
  assert.deepStrictEqual(A.basicCredentials(req({ authorization: "Bearer x" })), []);
  assert.strictEqual(A.basicToken(b("anyone", TOKEN)), NS);
  assert.strictEqual(A.basicToken(b(TOKEN, "")), NS);
  assert.strictEqual(A.basicToken(b("anyone", "wrong")), null);
});

test("AUT-05 scopes: full tokens pass; API tokens are held to read / write / capture and their project limit", () => {
  const { A } = make();
  const api = (scopes, projects = []) => ({ kind: "api", scopes, projects });
  assert.doesNotThrow(() => A.checkScope({ kind: "full" }, "DELETE", ["tokens"]));
  assert.doesNotThrow(() => A.checkScope(api(["read"]), "GET", ["tasks"]));
  assert.throws(() => A.checkScope(api(["read"]), "POST", ["tasks"]), e => e.status === 403);
  assert.doesNotThrow(() => A.checkScope(api(["capture"]), "POST", ["capture"]));
  assert.throws(() => A.checkScope(api(["read", "write"]), "GET", ["tokens"]), e => e.status === 403);
  assert.throws(() => A.checkScope(api(["read"], ["p1"]), "GET", ["pages"]), e => e.status === 403);
  assert.ok(A.API_SCOPES.includes("tasks:read") && A.API_SCOPES.includes("capture"));
});

test("AUT-06 the actor names a device, token id or namespace prefix, never a secret; path secrets count failures", async () => {
  const { A, fails } = make({ secrets: { cal_secret_aaaaaaaaaaaa: { kind: "calendar", ns: NS } } });
  assert.strictEqual(A.actorOf({ ns: NS, kind: "full" }), "token:" + NS.slice(0, 12));
  assert.strictEqual(A.actorOf({ ns: NS, kind: "full", via: "device", deviceId: "d1" }), "device:d1");
  assert.strictEqual(A.actorOf({ ns: NS, kind: "api", id: "k1" }), "api:k1");
  assert.strictEqual(await A.pathSecretNs("cal_secret_aaaaaaaaaaaa", "calendar", "1.2.3.4"), NS);
  await assert.rejects(A.pathSecretNs("cal_unknown_aaaaaaaaaa", "calendar", "1.2.3.4"), e => e.status === 404);
  await assert.rejects(A.pathSecretNs("cal_secret_aaaaaaaaaaaa", "calendar", "blocked"), e => e.status === 429);
  assert.deepStrictEqual(fails, ["1.2.3.4"]);
});
