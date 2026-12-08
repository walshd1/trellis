"use strict";
/* Per-plan limits are enforced per account library when billing is on (package p-billing; src/accounts.js nsLimits →
 * quota.js setBudgetFor, store.js maxDataFor, spaces.js setNsLimits; plans in test/p-billing-helpers.js: free = 4000 B
 * storage, 3000 B data, 2 devices, 1 space; pro = 40000 B, 30000 B, 10 devices, 5 spaces). Local fakes only.
 *   PL-01 storage: an upload over the free plan's budget is refused (507 with the plan's quotaBytes); a plan change raises
 *         the budget at once, a downgrade lowers it again (what is stored stays)
 *   PL-02 data size: a snapshot over the plan's maxDataBytes is refused; the upgrade lets it through; after a downgrade a
 *         library over the budget can still shrink but not grow
 *   PL-03 spaces: the plan's spacesMax limits how many spaces the library creates
 *   PL-04 devices: the plan's maxDevices; configured (non-account) libraries keep the server-wide limits */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { newDevice } = require("./p-accounts-helpers");
const { startBilling } = require("./p-billing-helpers");
const { snap, task, TOKEN_A } = require("./helpers");

/** Sign up and register a device → {c, d} (d.credential is a bearer token of the account's library). */
async function withDevice(h, email) {
  const c = await h.signup(email); const d = newDevice();
  const r = await c.call("POST", "/account/api/devices", Object.assign({ name: "Laptop", platform: "test" }, d));
  assert.equal(r.status, 201, r.text);
  return { c, d };
}
const put = (h, d, name, bytes) => h.api("PUT", "/v1/attachments/" + name, { token: d.credential, raw: Buffer.alloc(bytes, 97), headers: { "Content-Type": "text/plain" } });
const setPlan = (h, c, plan) => h.app.accounts.setPlan({ kind: "account", ns: c.ns }, plan, { by: "test" });

test("PL-01 the plan's storage budget is enforced and follows plan changes", async () => {
  const h = await startBilling({ TRELLIS_SYNC_STORAGE_QUOTA_BYTES: "1000000" });
  try {
    const { c, d } = await withDevice(h, "store@example.org");
    assert.equal((await put(h, d, "a.txt", 3000)).status, 201);
    const over = await put(h, d, "b.txt", 3000);
    assert.equal(over.status, 507, over.text); assert.equal(over.json.quotaBytes, 4000, "the free plan's budget, not the server's");
    const s = await h.enrol();
    assert.equal((await h.adm("POST", "billing/accounts/" + c.account.id + "/plan", { session: s, body: { plan: "pro" } })).status, 200);
    assert.equal((await put(h, d, "b.txt", 3000)).status, 201, "the comp raised the budget at once");
    assert.equal((await h.app.quota.usage(c.ns)).quota, 40000);
    await setPlan(h, c, "free");
    const again = await put(h, d, "c.txt", 100);
    assert.equal(again.status, 507, "lowered again; the files stored stay");
    assert.equal((await h.api("GET", "/v1/attachments/b.txt", { token: d.credential })).status, 200);
    // a configured library keeps the server-wide budget
    assert.equal((await h.api("PUT", "/v1/attachments/big.txt", { token: TOKEN_A, raw: Buffer.alloc(9000, 98), headers: { "Content-Type": "text/plain" } })).status, 201);
  } finally { await h.close(); }
});

test("PL-02 the plan's data size budget is enforced and follows plan changes", async () => {
  const h = await startBilling();
  try {
    const { c, d } = await withDevice(h, "data@example.org");
    const big = snap("dev1", { t1: task("t1", "x".repeat(5000)) });
    const r1 = await h.api("PUT", "/v1/data", { token: d.credential, body: big });
    assert.equal(r1.status, 507, r1.text); assert.equal(r1.json.maxDataBytes, 3000);
    await setPlan(h, c, "pro");
    const r2 = await h.api("PUT", "/v1/data", { token: d.credential, body: big });
    assert.equal(r2.status, 200, r2.text);
    await setPlan(h, c, "free");
    const bigger = snap("dev1", { t1: task("t1", "x".repeat(6000)) });
    assert.equal((await h.api("PUT", "/v1/data", { token: d.credential, body: bigger })).status, 507, "over the lowered budget: no growth");
    const smaller = snap("dev1", { t1: task("t1", "x".repeat(4000)) });
    const r3 = await h.api("PUT", "/v1/data", { token: d.credential, body: smaller, headers: { "If-Match": r2.headers.get("etag") } });
    assert.ok([200, 412].includes(r3.status), "shrinking is not refused for size: " + r3.status);
    assert.notEqual(r3.status, 507);
  } finally { await h.close(); }
});

test("PL-03 the plan's spacesMax limits the spaces a library creates", async () => {
  const h = await startBilling({ TRELLIS_SYNC_SPACES: "1" });
  try {
    const { c, d } = await withDevice(h, "spaces@example.org");
    const mk = n => h.api("POST", "/v1/spaces", { token: d.credential, body: { name: "S" + n, node: "dev" + n, memberName: "Me" } });
    assert.equal((await mk(1)).status, 201);
    const no = await mk(2); assert.equal(no.status, 409); assert.equal(no.json.code, "spaces_max");
    await setPlan(h, c, "pro");
    assert.equal((await mk(2)).status, 201, "pro allows 5");
    await setPlan(h, c, "free");
    assert.equal((await mk(3)).status, 409);
  } finally { await h.close(); }
});

test("PL-04 the plan's maxDevices; non-account libraries are unaffected", async () => {
  const h = await startBilling();
  try {
    const { c } = await withDevice(h, "devs@example.org");
    assert.equal((await c.call("POST", "/account/api/devices", newDevice())).status, 201);
    const third = await c.call("POST", "/account/api/devices", newDevice());
    assert.equal(third.status, 409); assert.equal(third.json.code, "devices_max");
    await setPlan(h, c, "pro");
    assert.equal((await c.call("POST", "/account/api/devices", newDevice())).status, 201);
    assert.equal(await h.app.accounts.nsLimits("a".repeat(64)), null, "not an account library: the server's limits");
  } finally { await h.close(); }
});
