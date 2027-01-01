"use strict";
/* Who may use the routes of /account/api (src/account-routes.js), read from its table.
 *   ACR-01 the routes that need no signed-in account are exactly the ones listed here
 *   ACR-02 every row has its entry in the inbound gate, and every entry outside the trees of other files has a row
 *   ACR-03 every row has its own handler
 *   ACR-04 over HTTP without a session: every other route, and an unknown one, answers 401 signed_out */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const I = require("../src/inbound");
const { buildRoutes } = require("../src/inbound-routes");
const { accountRoutes, createAccountRoutes } = require("../src/account-routes");
const { startSaas } = require("./accounts-helpers");

const { handlers } = createAccountRoutes({ ext: {} });
const ROWS = accountRoutes(handlers);
const path = on => on.split(" ")[1].replace(/:\w+/g, "a".repeat(22));

test("ACR-01 the routes that need no signed-in account", () => {
  const of = access => ROWS.filter(r => r.access === access).map(r => r.on).sort();
  assert.deepEqual(of("public"), ["* info", "POST reset", "POST reset-request", "POST signin", "POST signin/passkey", "POST signin/passkey/options", "POST signup", "POST verify"]);
  assert.deepEqual(of("maybe"), ["POST signout"]);
  assert.equal(of("signed-in").length, ROWS.length - 9);
});

test("ACR-02 the table and the inbound gate name the same routes", () => {
  const table = I.compile(buildRoutes({ statusPath: "/status", maxJsonBody: 2 * 1024 * 1024 }, { apiRoutes: [] })), served = new Set();
  for (const r of ROWS) {
    const m = r.on.startsWith("* ") ? "GET" : r.on.split(" ")[0];
    const hit = I.matchRoute(table, m, ["account", "api", ...path(r.on).split("/")]);
    assert.ok(hit && hit.entry && hit.entry.pattern.startsWith("/account/api/"), r.on + ": no entry in src/inbound-routes.js");
    served.add(m + " " + hit.entry.pattern);
  }
  const TREES = /^\/account\/api\/(?:orgs|devices|billing)(?:\/|$)/; // src/account-orgs.js, deviceRoute, src/billing.js
  const missing = table.filter(e => e.pattern.startsWith("/account/api/") && !TREES.test(e.pattern)).flatMap(e => [...e.methods].filter(m => m !== "HEAD" && m !== "OPTIONS").map(m => m + " " + e.pattern)).filter(x => !served.has(x));
  assert.deepEqual(missing, [], "declared in the gate, answered by no row");
});

test("ACR-03 every row has its own handler", () => {
  for (const r of ROWS) assert.equal(typeof r.run, "function", r.on);
  assert.deepEqual(new Set(ROWS.map(r => r.run)), new Set(Object.values(handlers)));
});

test("ACR-04 without a session every other route answers 401", async () => {
  const h = await startSaas();
  try {
    const c = h.client();
    for (const r of ROWS.filter(x => x.access === "signed-in")) {
      const [m] = r.on.split(" "), a = await c.call(m, "/account/api/" + path(r.on), m === "GET" ? undefined : {});
      assert.equal(a.status, 401, r.on + " " + a.text); assert.equal(a.json.code, "signed_out", r.on);
    }
    for (const p of ["orgs", "devices"]) assert.equal((await c.call("GET", "/account/api/" + p)).status, 401, p);
  } finally { await h.close(); }
});
