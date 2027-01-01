"use strict";
/**
 * A table of routes for one surface (/admin/api in src/admin/routes.js, /account/api in src/account-routes.js): each row names its methods, its path and
 * who may use it, so the access rules can be read in one place and a handler holds only its own work. This is the second
 * look at a path: the inbound gate (src/inbound-routes.js) has already refused what no surface declares.
 *
 * Loaded by: src/admin/routes.js, src/account-routes.js. Tests: test/route-table.test.js.
 */

/** rows: [{on: "GET sessions/:id" ("*" for any method, "PUT|POST" for several), …}] → {rows, find(method, segments) →
 *  {route, params} | null}. Two rows that one request could match are refused, so the order of the rows means nothing. */
function createRouteTable(rows) {
  const table = rows.map(row => {
    const [methods, path] = row.on.split(" ");
    return { row, methods: methods === "*" ? null : methods.split("|"), parts: path.split("/") };
  });
  const isParam = p => p[0] === ":";
  const sameMethod = (a, b) => !a.methods || !b.methods || a.methods.some(m => b.methods.includes(m));
  const samePath = (a, b) => a.parts.length === b.parts.length && a.parts.every((p, i) => p === b.parts[i] || isParam(p) || isParam(b.parts[i]));
  table.forEach((a, i) => table.slice(i + 1).forEach(b => {
    if (sameMethod(a, b) && samePath(a, b)) throw new Error(`route-table: "${a.row.on}" and "${b.row.on}" match the same request`);
  }));
  /** The row for a method and the path's segments, with the values of its ":name" parts. */
  function find(method, segments) {
    const hit = table.find(e => (!e.methods || e.methods.includes(method)) && e.parts.length === segments.length && e.parts.every((p, i) => isParam(p) || p === segments[i]));
    if (!hit) return null;
    const params = {};
    hit.parts.forEach((p, i) => { if (isParam(p)) params[p.slice(1)] = segments[i]; });
    return { route: hit.row, params };
  }
  return { rows, find };
}

module.exports = { createRouteTable };
