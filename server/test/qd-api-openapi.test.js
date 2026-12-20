"use strict";
/* Wave Q (builder qd): the OpenAPI 3.1 document stays in step with the public API's route table (src/int-api.js), and
   docs/api/openapi.json is the same document the server serves. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createPublicApi } = require("../src/int-api");
const { spec } = require("../src/int-api-openapi");

const routes = createPublicApi({ store: {}, service: {}, config: {}, authenticate: async () => null }).ROUTES;
const doc = spec();
const METHODS = ["get", "post", "put", "patch", "delete"];

test("qd every route is documented, and every documented operation is a route", () => {
  const fromRoutes = new Set(routes.map(r => r.method.toLowerCase() + " " + r.path));
  const fromDoc = new Set();
  for (const [p, item] of Object.entries(doc.paths)) for (const m of METHODS) if (item[m]) fromDoc.add(m + " " + p);
  for (const r of fromRoutes) assert.ok(fromDoc.has(r), "undocumented route: " + r);
  for (const d of fromDoc) assert.ok(fromRoutes.has(d), "documented but not routed: " + d);
});

test("qd operations: unique ids, a scope (or public), problem+json errors, path parameters declared", () => {
  const ids = new Set();
  for (const [p, item] of Object.entries(doc.paths)) for (const m of METHODS) {
    const o = item[m]; if (!o) continue;
    assert.ok(o.operationId && !ids.has(o.operationId), "unique operationId at " + m + " " + p); ids.add(o.operationId);
    const open = routes.find(r => r.path === p && r.method.toLowerCase() === m).open;
    if (open) assert.deepEqual(o.security, [], p + " is public");
    else { assert.ok(o["x-required-scope"], "scope documented for " + m + " " + p); assert.ok(o.responses["401"] && o.responses["403"] && o.responses["429"], "auth errors documented for " + m + " " + p); }
    for (const name of [...p.matchAll(/\{(\w+)\}/g)].map(x => x[1])) {
      const declared = (o.parameters || []).some(x => (x.$ref ? x.$ref.endsWith("/" + name) : x.name === name && x.in === "path"));
      assert.ok(declared, `path parameter ${name} declared for ${m} ${p}`);
    }
  }
  for (const r of Object.values(doc.components.responses)) assert.ok(r.content["application/problem+json"], "errors are problem details");
  assert.equal(doc.openapi, "3.1.0");
});

test("qd docs/api/openapi.json is the served document (node server/src/int-api-openapi.js --write)", () => {
  const file = path.join(__dirname, "..", "..", "docs", "api", "openapi.json");
  assert.equal(fs.readFileSync(file, "utf8"), JSON.stringify(doc, null, 2) + "\n");
});

test("qd every $ref resolves", () => {
  const refs = JSON.stringify(doc).match(/"\$ref":"#\/components\/[a-zA-Z]+\/[A-Za-z]+"/g) || [];
  for (const r of refs) {
    const [, kind, name] = /components\/([a-zA-Z]+)\/([A-Za-z]+)/.exec(r);
    assert.ok(doc.components[kind] && doc.components[kind][name], "unresolved " + r);
  }
});
