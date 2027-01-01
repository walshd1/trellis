"use strict";
/**
 * A table of routes for one surface (/admin/api in src/admin/routes.js, /account/api in src/account-routes.js): each row names its methods, its path and
 * who may use it, so the access rules can be read in one place and a handler holds only its own work. This is the second
 * look at a path: the inbound gate (src/inbound-routes.js) has already refused what no surface declares.
 *
 * Loaded by: src/admin/routes.js, src/account-routes.js, src/account-orgs.js, src/devices.js, src/connect.js,
 * src/push-hooks.js, src/spaces.js, src/space-e2e.js, src/cluster/control-api.js, src/edge-status.js. Tests: test/route-table.test.js, test/router-rows.test.js.
 */

/** rows: [{on: "GET sessions/:id" ("*" for any method, "PUT|POST" for several), params: {id: /^…$/} (what a ":name" part
 *  may be; left out: anything), …}] → {rows, find(method, segments) → {route, params} | null, at(segments) → the first row
 *  on that path whatever its method, or null (a wrong method is not an unknown path)}. Two rows that one request could
 *  match are refused, so the order of the rows means nothing. */
function createRouteTable(rows) {
  const table = rows.map(row => {
    const [methods, path] = row.on.split(" ");
    return { row, methods: methods === "*" ? null : methods.split("|"), parts: path.split("/") };
  });
  const isParam = p => p[0] === ":";
  /** Whether part i of an entry takes this text: the same literal, or a parameter whose pattern (if any) matches. */
  const takes = (e, i, text) => {
    const p = e.parts[i], re = isParam(p) && e.row.params && e.row.params[p.slice(1)];
    return isParam(p) ? !re || re.test(text) : p === text;
  };
  const sameMethod = (a, b) => !a.methods || !b.methods || a.methods.some(m => b.methods.includes(m));
  const samePart = (a, b, i) => (isParam(a.parts[i]) && isParam(b.parts[i])) || takes(a, i, b.parts[i]) || takes(b, i, a.parts[i]);
  const samePath = (a, b) => a.parts.length === b.parts.length && a.parts.every((_, i) => samePart(a, b, i));
  table.forEach((a, i) => table.slice(i + 1).forEach(b => {
    if (sameMethod(a, b) && samePath(a, b)) throw new Error(`route-table: "${a.row.on}" and "${b.row.on}" match the same request`);
  }));
  const onPath = (e, segments) => e.parts.length === segments.length && segments.every((text, i) => takes(e, i, text));
  const at = segments => (table.find(e => onPath(e, segments)) || { row: null }).row;
  /** The row for a method and the path's segments, with the values of its ":name" parts. */
  function find(method, segments) {
    const hit = table.find(e => (!e.methods || e.methods.includes(method)) && onPath(e, segments));
    if (!hit) return null;
    const params = {};
    hit.parts.forEach((p, i) => { if (isParam(p)) params[p.slice(1)] = segments[i]; });
    return { route: hit.row, params };
  }
  return { rows, find, at };
}

module.exports = { createRouteTable };
