"use strict";
/**
 * The handler registry of /v1 (clean code audit SRV-01): a handler is registered under the id of the inbound gate's entry
 * it serves (src/inbound-routes.js; the id is the entry's methods and pattern, "GET /v1/people", unless the entry names
 * one). v1 (src/v1.js) looks the request's entry up after every check that comes before a handler (authentication, the
 * device proof, the capture-only check, the shared-space role gate, the API token scope, the gate's second stage), so the
 * order of the checks does not change. Default deny on both sides: a request whose entry has no handler here goes on to
 * v1's remaining routes and their 404; a handler can only be registered for an authenticated /v1 entry, once, so a
 * handler without a route can never run. The table stays a pure allow-list that carries no code.
 *
 * Every family is here (SRV-01); unserved() lists the authenticated entries without a handler, and src/app.js stops at
 * start (assertServed) if any is left but the signalling relay, which v1 answers before the role gate. A family
 * gives handlers by gate id, or trees: one handler for every entry under a path (under(prefix)), which ends in its own 404.
 *
 * Loaded by: src/app.js, and for byMethod src/handlers/records.js and secrets.js. Tests: server/test/route-handlers.test.js, inbound-routes.test.js, refusal-order.test.js.
 */

const { HttpError } = require("./http-util");

/** table: the gate's compiled entries (createGate(...).table) → {add(id, fn), under(prefix), get(entry), assertServed(except), ids(), unserved()}. */
function createHandlerRegistry(table) {
  const authed = new Map();
  for (const e of table) {
    if (!e.authed) continue;
    if (authed.has(e.id)) throw new Error("route-handlers: two authenticated gate entries share the id " + e.id);
    authed.set(e.id, e);
  }
  const map = new Map();
  /** Register fn(req, res, c) for the authenticated gate entry with this id; c: {url, seg, M, ns, q, auth, lim, params}. */
  function add(id, fn) {
    if (!authed.has(id)) throw new Error("route-handlers: no authenticated /v1 gate entry has the id " + JSON.stringify(id));
    if (map.has(id)) throw new Error("route-handlers: a handler is already registered for " + id);
    if (typeof fn !== "function") throw new Error("route-handlers: the handler of " + id + " is not a function");
    map.set(id, fn);
  }
  /** The ids of the authenticated entries whose pattern is prefix or lies under it ("/v1/spaces": /v1/spaces and
   *  /v1/spaces/…), for a family that answers a whole tree with one handler and its own 404. */
  const under = prefix => [...authed.values()].filter(e => e.pattern === prefix || e.pattern.startsWith(prefix + "/")).map(e => e.id);
  /** The handler of the gate's entry for this request, or null (also for an entry of another table with the same id). */
  const get = entry => (entry && authed.get(entry.id) === entry && map.get(entry.id)) || null;
  /** Throw unless every authenticated entry has a handler, but those in except (ids that v1 answers itself). */
  function assertServed(except = []) {
    const left = [...authed.keys()].filter(id => !map.has(id) && !except.includes(id));
    if (left.length) throw new Error("route-handlers: no handler for the gate entries " + left.join(", "));
  }
  return { add, under, get, assertServed, ids: () => [...map.keys()], unserved: () => [...authed.keys()].filter(id => !map.has(id)) };
}

/** The handler of a gate entry that takes several methods: each method's own in handlers ({GET: fn, …}); any other is
 *  refused with this status (a GET entry also takes HEAD: list it here where a HEAD is answered). */
const byMethod = (handlers, status, message) => (req, res, c) => {
  if (!Object.hasOwn(handlers, c.M)) throw new HttpError(status, message);
  return handlers[c.M](req, res, c);
};

module.exports = { createHandlerRegistry, byMethod };
