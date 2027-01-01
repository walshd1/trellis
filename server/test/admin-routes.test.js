"use strict";
/* Who may use the routes of /admin/api (src/admin/routes.js), read from its table.
 *   ADR-01 the routes open to less than a full session are exactly the ones listed here
 *   ADR-02 what each kind of session is told on each kind of route
 *   ADR-03 every row has its entry in the inbound gate, and every /admin/api entry has a row or another module that answers it
 *   ADR-04 every row has a handler, with and without a warm standby */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const I = require("../src/inbound");
const { buildRoutes } = require("../src/inbound-routes");
const { adminRoutes, refusal } = require("../src/admin/routes");

/** Stand-in handler groups: every handler is a function that gives its own name. */
const group = name => new Proxy({}, { get: (_, k) => Object.assign(() => name + "." + String(k), { handler: name + "." + String(k) }) });
const rowsOf = ha => adminRoutes({ signIn: group("signIn"), factors: group("factors"), operators: group("operators"), libraries: group("libraries"), ha });
const ROWS = rowsOf(true);

test("ADR-01 the routes open to less than a full session", () => {
  const open = access => ROWS.filter(r => r.access === access).map(r => r.on).sort();
  assert.deepEqual(open("public"), ["* state", "POST bootstrap", "POST login"]);
  assert.deepEqual(open("signed-in"), ["POST login/mfa", "POST login/passkey", "POST logout", "POST totp/confirm", "POST totp/new", "POST webauthn/auth/options", "POST webauthn/register/options", "POST webauthn/register/verify"]);
  assert.deepEqual(open("account-tab"), ["DELETE passkeys/:id", "GET admins", "GET passkeys", "PATCH passkeys/:id"]);
  assert.equal(ROWS.filter(r => !["public", "signed-in", "account-tab", "full"].includes(r.access)).length, 0, "no row without a known access rule");
});

test("ADR-02 refusals by session stage", () => {
  const at = (access, stage) => { const r = refusal(access, stage && { s: { stage } }); return r && r[0] + " " + r[2]; };
  const stages = [null, "mfa", "enrol", "pkenrol", "recovery", "full"], row = access => stages.map(s => at(access, s));
  const limited = ["401 signed_out", "403 mfa_required", "403 enrol_required", "403 passkey_required"];
  assert.deepEqual(row("public"), [null, null, null, null, null, null]);
  assert.deepEqual(row("signed-in"), ["401 signed_out", null, null, null, null, null]);
  assert.deepEqual(row("account-tab"), [...limited, null, null]);
  assert.deepEqual(row("full"), [...limited, "403 recovery_limited", null]);
  assert.deepEqual(row(undefined), row("full"), "an unknown route tells only a full session that it does not exist");
  assert.deepEqual(row("a typo"), row("full"), "an unknown rule is the strictest one");
});

test("ADR-03 the table and the inbound gate name the same routes", () => {
  const table = I.compile(buildRoutes({ statusPath: "/status", maxJsonBody: 2 * 1024 * 1024 }, { apiRoutes: [] }));
  const SAMPLE = { ":id": "a".repeat(22), ":kind": "api", ":tid": "a".repeat(22), ":did": "a".repeat(22) };
  const served = new Set();
  for (const r of ROWS) {
    const [methods, path] = r.on.split(" ");
    for (const m of methods === "*" ? ["GET"] : methods.split("|")) {
      const hit = I.matchRoute(table, m, ["admin", "api", ...path.split("/").map(p => SAMPLE[p] || p)]);
      assert.ok(hit && hit.entry && hit.entry.pattern.startsWith("/admin/api/"), r.on + ": no entry in src/inbound-routes.js");
      served.add(m + " " + hit.entry.pattern);
    }
  }
  const OTHERS = /^\/admin\/api\/(?:status|abuse|billing|cluster)(?:\/|$)/; // src/edge*.js, src/billing.js, src/cluster/control.js
  const missing = table.filter(e => e.pattern.startsWith("/admin/api/") && !OTHERS.test(e.pattern)).flatMap(e => [...e.methods].filter(m => m !== "HEAD" && m !== "OPTIONS").map(m => m + " " + e.pattern)).filter(x => !served.has(x));
  assert.deepEqual(missing, [], "declared in the gate, answered by no row");
});

test("ADR-04 every row has its own handler; the standby routes exist only with a standby", () => {
  const { createSignIn } = require("../src/admin/sign-in"), { createFactors } = require("../src/admin/factors"), { createOperators } = require("../src/admin/operators"), { createLibraries } = require("../src/admin/libraries");
  const real = { signIn: createSignIn({}), factors: createFactors({}), operators: createOperators({}), libraries: createLibraries({}) };
  const rows = adminRoutes({ ...real, ha: true });
  for (const r of rows) assert.equal(typeof r.run, "function", r.on);
  const used = new Set(rows.map(r => r.run)); assert.equal(used.size, rows.length, "no handler answers two rows");
  for (const [g, handlers] of Object.entries(real)) for (const [name, fn] of Object.entries(handlers)) assert.ok(used.has(fn), `${g}.${name} answers no route`);
  assert.deepEqual(ROWS.filter(r => !rowsOf(false).some(x => x.on === r.on)).map(r => r.on), ["GET ha", "POST ha/promote"]);
});
