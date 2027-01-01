"use strict";
/* The route table (src/route-table.js): finding the row of a request, and refusing ambiguous rows.
 *   RTB-01 a row matches by method, length and literal segments; ":name" parts give their values
 *   RTB-02 "*" takes any method, "PUT|POST" either one; anything else finds nothing
 *   RTB-03 two rows one request could match stop the server at start, whatever their order */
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
