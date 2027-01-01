"use strict";
/* Who may use the routes of the sync server's other route tables (src/route-table.js), read from their rows: the library's
   devices, connections, push and hooks, the shared spaces and the organisations. test/admin-routes.test.js and
   test/account-routes.test.js do the same for their tables; inbound-routes.test.js IG-02 covers the modules without one.
   RRW-01  every row has its entry in the inbound gate (src/inbound-routes.js)
   RRW-02  every entry of these families has a row, or is on the list of those another module answers
   RRW-03  the access rule of every row, written out here: a loosened rule fails, and a new row has to be added
   RRW-04  the role named on a row of a space is the lowest one the role gate lets in (src/space-authz.js POLICY)
   RRW-05  every row has a handler of its own
   RRW-06  every file that makes a route table is read by one of these tests */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const I = require("../src/inbound");
const { buildRoutes } = require("../src/inbound-routes");
const A = require("../src/space-authz");
const RD = require("./route-discovery");

/** Stand-in handlers: each is a function that carries its own name. */
const names = new Proxy({}, { get: (_, k) => Object.assign(() => k, { handler: String(k) }) });
const V1 = ["v1"], SPACE = ["v1", "spaces", ":id"];
/** {name: {rows, at: the address of a row's path, as gate segments}}. */
const TABLES = {
  devices: { rows: require("../src/devices").deviceRoutes(names, true), at: p => [...V1, ...p] },
  connectors: { rows: require("../src/connect").connectorRoutes(names), at: p => [...V1, ...p] },
  pushAndHooks: { rows: require("../src/push-hooks").pushHookRoutes(names), at: p => [...V1, ...p] },
  libraryOfSpaces: { rows: require("../src/spaces").libraryRoutes(names), at: p => [...V1, ...p] },
  space: { rows: require("../src/spaces").memberRoutes(names), at: p => [...SPACE, ...p.slice(1)] },
  e2eSpace: { rows: require("../src/space-e2e").e2eRoutes(names), at: p => [...SPACE, ...p] },
  orgs: { rows: require("../src/account-orgs").orgRoutes(names), at: p => ["account", "api", ...p] },
};
const GATE = I.compile(buildRoutes({ statusPath: "/status", maxJsonBody: 2 * 1024 * 1024 }, { apiRoutes: [] }));
const ID = "a".repeat(22), sample = p => (p[0] === ":" ? ID : p);
const UUID = "0123abcd-0123-4567-89ab-0123456789ab"; // what a connection's id looks like
/** A row's [method, gate segments with sample ids] pairs; "*" stands for the methods the gate declares on that path. */
function requestsOf(row, at) {
  const [methods, path] = row.on.split(" ");
  const segs = at(path.split("/")).map(sample).map((s, i, all) => (s === ID && all[1] === "connectors" ? UUID : s));
  const list = methods === "*" ? [...new Set(GATE.filter(e => I.matchRoute([e], [...e.methods][0], segs)).flatMap(e => [...e.methods]))] : methods.split("|");
  return list.map(m => [m, segs]);
}
const ALL = Object.values(TABLES).flatMap(t => t.rows.map(row => ({ row, at: t.at })));

test("RRW-01 every row has its entry in the inbound gate", () => {
  assert.ok(ALL.length > 60, "the rows were read");
  for (const { row, at } of ALL) {
    const requests = requestsOf(row, at); assert.ok(requests.length, row.on + ": no method");
    for (const [m, segs] of requests) {
      const hit = I.matchRoute(GATE, m, segs);
      assert.ok(hit && hit.entry && hit.entry.pattern !== "/**", `${m} /${segs.join("/")} (${row.on}): no entry in src/inbound-routes.js`);
    }
  }
});

test("RRW-02 every gate entry of these families has a row, or another module answers it", () => {
  const served = new Set(ALL.flatMap(({ row, at }) => requestsOf(row, at)).map(([m, segs]) => m + " " + I.matchRoute(GATE, m, segs).entry.pattern));
  const FAMILIES = /^\/(?:v1\/(?:setup-key|devices|connectors|push|hooks|plugins|spaces)|account\/api\/orgs)(?:\/|$)/;
  const others = {
    "src/devices.js pairRoute and publicRoute (test/pair-steps.test.js)": /^\/v1\/devices\/pair/,
    "src/space-collab.js": /^\/v1\/spaces\/:id\/(?:chat|notify|inbox|push)$/,
    "src/space-share.js": /^\/v1\/spaces\/:id\/(?:shared|shares|project-roles|project-shares|guest-projects)(?:\/|$)/,
    "src/space-convert.js": /^\/v1\/spaces\/:id\/(?:convert|keys)$/,
  };
  const left = GATE.filter(e => FAMILIES.test(e.pattern) && !Object.values(others).some(re => re.test(e.pattern)))
    .flatMap(e => [...e.methods].filter(m => m !== "HEAD" && m !== "OPTIONS").map(m => m + " " + e.pattern)).filter(x => !served.has(x));
  assert.deepEqual(left, [], "declared in the gate, answered by no row");
});

test("RRW-03 the access rule of every row", () => {
  const rules = (rows, key) => Object.fromEntries(rows.map(r => [r.on, r[key]]));
  assert.deepEqual(rules(TABLES.devices.rows, "access"), {
    "GET setup-key": "setup-key", "POST setup-key": "setup-key",
    "GET|HEAD devices": "library", "POST devices": "adder", "GET|HEAD devices/activity": "library",
    "GET devices/settings": "library", "PATCH|PUT devices/settings": "library",
    "DELETE devices/untied": "library", "DELETE devices/untied/:tid": "library", "POST devices/untied/:tid/keep": "library",
    "PATCH devices/:id": "library", "DELETE devices/:id": "library",
    "PUT devices/:id/proof-key": "itself", "PUT devices/:id/credential": "itself",
  });
  const members = ["owner", "admin", "member"], managers = ["owner", "admin"], owner = ["owner"];
  assert.deepEqual(rules(TABLES.orgs.rows, "roles"), {
    "GET orgs": "account", "POST orgs": "account", "POST orgs/accept": "account",
    "GET orgs/:id": members, "PATCH orgs/:id": managers, "DELETE orgs/:id": owner,
    "GET orgs/:id/invites": managers, "POST orgs/:id/invites": members, "DELETE orgs/:id/invites/:iid": managers,
    "PATCH orgs/:id/members/:mid": members, "DELETE orgs/:id/members/:mid": members, "POST orgs/:id/transfer": owner,
    "GET orgs/:id/spaces": members, "POST orgs/:id/spaces": managers, "DELETE orgs/:id/spaces/:sid": members,
  });
  assert.deepEqual(rules(TABLES.e2eSpace.rows, "e2eOnly"), { "GET|HEAD roster": undefined, "POST roster": undefined, "GET|HEAD keys/mine": undefined, "GET|HEAD comments": undefined, "POST comments": true });
  // one rule for the whole table, checked before it: these rows carry none, so that none can look like the one in force
  for (const t of ["connectors", "pushAndHooks", "libraryOfSpaces"]) for (const r of TABLES[t].rows) assert.deepEqual(Object.keys(r).sort(), ["on", "run"], r.on);
});

test("RRW-04 the role on a row of a space is the one the role gate asks for", () => {
  const roles = Object.keys(A.RANK).sort((a, b) => A.RANK[a] - A.RANK[b]);
  for (const row of TABLES.space.rows) for (const [m, segs] of requestsOf(row, TABLES.space.at)) {
    const lowest = roles.find(role => A.decide(role, m, segs.slice(1)).allow);
    assert.equal(row.role, lowest, `${m} ${row.on}`);
  }
  // the library's own routes and its integrations are closed to members of every role, rejoin excepted (src/space-convert.js)
  for (const t of ["devices", "connectors", "pushAndHooks", "libraryOfSpaces"]) for (const row of TABLES[t].rows) for (const [m, segs] of requestsOf(row, TABLES[t].at)) {
    if (row.on === "POST spaces/:id/rejoin") continue;
    for (const role of [...roles, "guest"]) assert.equal(A.decide(role, m, segs.slice(1), true).allow, false, `${role}: ${m} ${row.on}`);
  }
});

test("RRW-05 every row has a handler of its own", () => {
  for (const [name, { rows }] of Object.entries(TABLES)) {
    const by = rows.map(r => { assert.equal(typeof r.run, "function", r.on); return r.run.handler; });
    const twice = by.filter((h, i) => by.indexOf(h) !== i);
    assert.deepEqual(twice, name === "devices" ? ["revokeUntied"] : [], name + ": one handler, several rows"); // all untied tokens, or one
  }
  const open = require("../src/devices").deviceRoutes(names, true), closed = require("../src/devices").deviceRoutes(names, false);
  assert.deepEqual(open.map(r => r.on).filter(on => !closed.some(r => r.on === on)), ["DELETE devices/untied", "DELETE devices/untied/:tid", "POST devices/untied/:tid/keep"], "only with src/untied-tokens.js");
});

test("RRW-06 every file that makes a route table has a test of its rows", () => {
  const files = RD.srcFiles(["route-table.js"]).filter(f => /\bcreateRouteTable\(/.test(RD.read(f)));
  const here = ["account-orgs.js", "connect.js", "devices.js", "push-hooks.js", "space-e2e.js", "spaces.js"];
  /** Tables made inside their module, tested through its requests. */
  const own = { "account-routes.js": "account-routes.test.js", "admin/routes.js": "admin-routes.test.js", "cluster/control-api.js": "cluster-api-routes.test.js", "edge-status.js": "status-page.test.js" };
  assert.deepEqual(files.sort(), [...here, ...Object.keys(own)].sort());
  for (const t of Object.values(own)) assert.ok(fs.existsSync(path.join(__dirname, t)), t);
});
