"use strict";
/* The route table (src/route-table.js): finding the row of a request, and refusing ambiguous rows.
 *   RTB-01 a row matches by method, length and literal segments; ":name" parts give their values
 *   RTB-02 "*" takes any method, "PUT|POST" either one; anything else finds nothing
 *   RTB-03 two rows one request could match stop the server at start, whatever their order
 *   RTB-04 a parameter's pattern: the row matches only what it takes, and does not clash with a literal it refuses
 *   RTB-05 at() finds a path whatever the method, so a wrong method can be told from an unknown path */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createRouteTable } = require("../src/route-table");

const t = createRouteTable([{ on: "* state", n: 1 }, { on: "GET a", n: 2 }, { on: "PUT|POST a", n: 3 }, { on: "DELETE a/:id/b/:sub", n: 4 }]);
const find = (m, p) => { const r = t.find(m, p.split("/")); return r && [r.route.n, r.params]; };

test("RTB-01 a row matches by method, length and literal segments", () => {
  assert.deepEqual(find("GET", "a"), [2, {}]);
  assert.deepEqual(find("DELETE", "a/x1/b/y%2F"), [4, { id: "x1", sub: "y%2F" }]);
  for (const p of ["a/x1/c/y", "a/x1/b", "a/x1/b/y/z", "A", "", "a/"]) { assert.equal(find("DELETE", p), null, p); assert.equal(find("GET", p), null, p); }
});

test("RTB-02 methods: any, several, one", () => {
  assert.equal(find("PATCH", "state")[0], 1); assert.equal(find("PUT", "a")[0], 3); assert.equal(find("POST", "a")[0], 3);
  for (const m of ["HEAD", "DELETE", "get", "PUT|POST", "*"]) assert.equal(find(m, "a"), null, m);
});

test("RTB-03 ambiguous rows are refused", () => {
  for (const [a, b] of [["GET a/:id", "GET a/b"], ["GET a/b", "GET a/:id"], ["* a", "POST a"], ["PUT|POST a", "POST a"], ["GET :x/b", "GET a/:y"]]) assert.throws(() => createRouteTable([{ on: a }, { on: b }]), /match the same request/, a + " / " + b);
  createRouteTable([{ on: "GET a/:id" }, { on: "POST a/b" }, { on: "GET a" }, { on: "GET a/:id/c" }]);
});

test("RTB-04 a parameter with a pattern takes only what matches, and leaves the literals it refuses to other rows", () => {
  const params = { id: /^[a-z0-9]{8}$/ };
  const p = createRouteTable([{ on: "PUT a/:id", params, n: 1 }, { on: "PUT a/x", n: 3 }]);
  assert.equal(p.find("PUT", ["a", "abcd1234"]).route.n, 1); assert.deepEqual(p.find("PUT", ["a", "abcd1234"]).params, { id: "abcd1234" });
  assert.equal(p.find("PUT", ["a", "x"]).route.n, 3);
  for (const bad of ["abcd123", "abcd12345", "ABCD1234", ""]) assert.equal(p.find("PUT", ["a", bad]), null, bad);
  assert.throws(() => createRouteTable([{ on: "PUT a/:id", params }, { on: "PUT a/settings" }]), /match the same request/, "a literal the pattern takes");
  assert.throws(() => createRouteTable([{ on: "PUT a/:id", params }, { on: "PUT a/:name", params: { name: /^x$/ } }]), /match the same request/, "two parameters are taken as overlapping");
});

test("RTB-05 at() finds the path, whatever the method", () => {
  assert.equal(t.at(["a"]).n, 2); assert.equal(t.at(["a", "1", "b", "2"]).n, 4);
  for (const p of [["b"], ["a", "1"], [], ["a", "1", "c", "2"]]) assert.equal(t.at(p), null, p.join("/"));
});
