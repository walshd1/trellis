"use strict";
/**
 * The node map (package o-scale; docs/SCALING-PLAN.md §2; docs/OPERATIONS.md "Cluster"): which node holds which library.
 * Node built-ins only. Owned and changed by the control node (src/cluster/control.js), cached by every proxy and node
 * (src/cluster/map-client.js), or read from a JSON file (TRELLIS_PROXY_MAP=<path>) by a proxy without a control node.
 *
 * Shape (JSON, v 1): {v: 1, version, updatedAt, vnodes, nodes: {id: {url, standby, weight, state, dedicated, addedAt}},
 * ns: {<namespace>: node id}, weights: {<namespace>: number}, moves: {<namespace>: {id, from, to, phase, at}}}.
 * - node state: "active" (takes new libraries), "draining" (keeps its libraries, takes no new ones, is emptied by
 *   `cluster drain`), "down" (taken out by the operator; its libraries answer 503 until it is back or they are restored).
 *   dedicated: a node that takes no new libraries from the ring (a big library moved there gets a node of its own).
 * - ns: the namespace's node; a namespace not listed is placed on first use by consistent hashing (src/cluster/ring.js)
 *   and then listed, so a library never moves just because a node was added.
 * - weights: an optional load weight per library (default 1), used by the rebalancer.
 * - moves: the namespaces in motion (proxy_moves_in_progress; a node refuses to serve a namespace moving onto it).
 *
 * Every change is an operation {op, ...} applied by apply(): node.add, node.set (url, standby, weight, state, dedicated),
 * node.remove (only an empty node), ns.place (only when unplaced), ns.set (a move's flip), ns.remove, ns.weight,
 * move.start, move.end. Each bumps version by one and is kept in a bounded log, so a cache asks "what changed since
 * version N" (since()) instead of fetching a map that may list a million libraries.
 *
 * API: createMap(snapshot?) → {version, apply(op, at) → op with version, lookup(ns), placeHome(ns), nodes(), node(id),
 * nsOf(id) → count, entries(), moving(ns), since(version) → ops | null (too old), toJSON(), stats(), log}; validateMap(obj)
 * → normalised snapshot (throws on anything unexpected); validateOp(op). Tests: test/cluster-unit.test.js.
 */
const { dropTrailingSlash } = require("../http-util");
const { buildRing } = require("./ring");

const NODE_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const NS_RE = /^[a-f0-9]{64}$/;
const STATES = new Set(["active", "draining", "down"]);
const LOG_MAX = 20000;

/** A node's address: http(s), no credentials, query or fragment, no trailing slash. */
function cleanUrl(u, what = "url") {
  if (u === null || u === undefined || u === "") return null;
  let x; try { x = new URL(String(u)); } catch (e) { throw new Error(`invalid ${what}`); }
  if (!/^https?:$/.test(x.protocol) || x.username || x.password || x.search || x.hash) throw new Error(`invalid ${what}: a plain http(s) address`);
  return x.origin + dropTrailingSlash(x.pathname);
}
/** A node entry, normalised (throws on a bad field). */
function cleanNode(id, n) {
  if (!NODE_RE.test(id)) throw new Error("invalid node id " + JSON.stringify(String(id).slice(0, 40)));
  if (!n || typeof n !== "object") throw new Error("invalid node " + id);
  const w = n.weight === undefined ? 1 : Number(n.weight);
  if (!Number.isFinite(w) || w < 0 || w > 100) throw new Error("invalid weight for node " + id);
  const state = n.state === undefined ? "active" : n.state;
  if (!STATES.has(state)) throw new Error("invalid state for node " + id);
  return { url: cleanUrl(n.url, "url of node " + id), standby: cleanUrl(n.standby, "standby url of node " + id), weight: w, state, dedicated: n.dedicated === true, addedAt: typeof n.addedAt === "string" ? n.addedAt.slice(0, 40) : null };
}
/** Check and normalise a whole map (a file, or the control node's answer): throws on anything unexpected. */
function validateMap(o) {
  if (!o || typeof o !== "object" || Array.isArray(o) || o.v !== 1) throw new Error("not a node map (v 1)");
  if (!Number.isSafeInteger(o.version) || o.version < 0) throw new Error("invalid map version");
  const nodes = {};
  for (const [id, n] of Object.entries(o.nodes || {})) { nodes[id] = cleanNode(id, n); if (!nodes[id].url) throw new Error("node " + id + " has no url"); }
  const ns = Object.create(null);
  for (const [k, v] of Object.entries(o.ns || {})) { if (!NS_RE.test(k) || typeof v !== "string" || !nodes[v]) throw new Error("invalid namespace entry " + k.slice(0, 16)); ns[k] = v; }
  const weights = Object.create(null);
  for (const [k, v] of Object.entries(o.weights || {})) { const w = Number(v); if (!NS_RE.test(k) || !Number.isFinite(w) || w <= 0 || w > 1e6) throw new Error("invalid weight entry"); weights[k] = w; }
  const moves = Object.create(null);
  for (const [k, m] of Object.entries(o.moves || {})) { if (!NS_RE.test(k) || !m || !nodes[m.from] || !nodes[m.to]) throw new Error("invalid move entry"); moves[k] = { id: String(m.id || "").slice(0, 40), from: m.from, to: m.to, phase: String(m.phase || "copy").slice(0, 20), at: typeof m.at === "string" ? m.at.slice(0, 40) : null }; }
  const vnodes = Number.isSafeInteger(o.vnodes) && o.vnodes > 0 && o.vnodes <= 1024 ? o.vnodes : 64;
  return { v: 1, version: o.version, updatedAt: typeof o.updatedAt === "string" ? o.updatedAt.slice(0, 40) : null, vnodes, nodes, ns, weights, moves };
}
/** Check one operation's shape (an operation from the control node's change list): throws when invalid. */
function validateOp(op) {
  if (!op || typeof op !== "object" || typeof op.op !== "string") throw new Error("invalid map operation");
  const needNs = () => { if (!NS_RE.test(String(op.ns))) throw new Error("invalid namespace in map operation"); };
  const needNode = (k = "node") => { if (!NODE_RE.test(String(op[k]))) throw new Error("invalid node in map operation"); };
  switch (op.op) {
    case "node.add": needNode(); cleanNode(op.node, op.set || {}); break;
    case "node.set": needNode(); if (!op.set || typeof op.set !== "object") throw new Error("invalid node.set"); break;
    case "node.remove": needNode(); break;
    case "ns.place": case "ns.set": needNs(); needNode(); break;
    case "ns.remove": needNs(); break;
    case "ns.weight": needNs(); if (op.weight !== null && !(Number(op.weight) > 0)) throw new Error("invalid weight"); break;
    case "move.start": needNs(); needNode("from"); needNode("to"); break;
    case "move.phase": case "move.end": needNs(); break;
    default: throw new Error("unknown map operation " + String(op.op).slice(0, 20));
  }
  return op;
}

/** A node map in memory (see the header). snapshot: a validated map, or nothing for an empty one. */
function createMap(snapshot = null) {
  const m = snapshot ? validateMap(snapshot) : { v: 1, version: 0, updatedAt: null, vnodes: 64, nodes: {}, ns: Object.create(null), weights: Object.create(null), moves: Object.create(null) };
  let ring = null;
  const log = []; // the operations since this map was loaded (bounded)
  let logFrom = m.version; // since(v) answers for v ≥ logFrom
  const counts = new Map(); // node id → namespaces listed
  for (const id of Object.values(m.ns)) counts.set(id, (counts.get(id) || 0) + 1);
  const bump = (id, d) => counts.set(id, (counts.get(id) || 0) + d);
  const getRing = () => ring || (ring = buildRing(Object.entries(m.nodes).map(([id, n]) => Object.assign({ id }, n)), m.vnodes));

  /** Apply one operation (validated); → the operation with its version, or null when it changes nothing (e.g. a placement
   * of a namespace already placed). Throws on an invalid one. */
  function apply(op, at = new Date().toISOString()) {
    validateOp(op);
    switch (op.op) {
      case "node.add":
        if (m.nodes[op.node]) throw new Error("node " + op.node + " exists");
        m.nodes[op.node] = cleanNode(op.node, Object.assign({ addedAt: at }, op.set || {}));
        if (!m.nodes[op.node].url) { delete m.nodes[op.node]; throw new Error("a node needs a url"); }
        ring = null; break;
      case "node.set": {
        const n = m.nodes[op.node]; if (!n) throw new Error("no node " + op.node);
        m.nodes[op.node] = cleanNode(op.node, Object.assign({}, n, op.set));
        if (!m.nodes[op.node].url) { m.nodes[op.node] = n; throw new Error("a node needs a url"); }
        ring = null; break;
      }
      case "node.remove":
        if (!m.nodes[op.node]) return null;
        if ((counts.get(op.node) || 0) > 0) throw new Error("node " + op.node + " still holds libraries; drain it first");
        delete m.nodes[op.node]; counts.delete(op.node); ring = null; break;
      case "ns.place":
        if (m.ns[op.ns]) return null;
        if (!m.nodes[op.node]) throw new Error("no node " + op.node);
        m.ns[op.ns] = op.node; bump(op.node, 1); break;
      case "ns.set":
        if (!m.nodes[op.node]) throw new Error("no node " + op.node);
        if (m.ns[op.ns] === op.node) return null;
        if (m.ns[op.ns]) bump(m.ns[op.ns], -1);
        m.ns[op.ns] = op.node; bump(op.node, 1); break;
      case "ns.remove":
        if (!m.ns[op.ns]) return null;
        bump(m.ns[op.ns], -1); delete m.ns[op.ns]; delete m.weights[op.ns]; break;
      case "ns.weight":
        if (op.weight === null) delete m.weights[op.ns]; else m.weights[op.ns] = Number(op.weight);
        break;
      case "move.start":
        if (m.moves[op.ns]) throw new Error("this library is moving already");
        m.moves[op.ns] = { id: String(op.id || "").slice(0, 40), from: op.from, to: op.to, phase: "copy", at }; break;
      case "move.phase":
        if (!m.moves[op.ns]) return null;
        m.moves[op.ns].phase = String(op.phase || "").slice(0, 20); break;
      case "move.end":
        if (!m.moves[op.ns]) return null;
        delete m.moves[op.ns]; break;
    }
    m.version++; m.updatedAt = at;
    const out = Object.assign({}, op, { version: m.version, at });
    log.push(out); if (log.length > LOG_MAX) { log.shift(); logFrom = log[0].version - 1; }
    return out;
  }
  /** Apply operations received from the control node in version order (a cache); a gap throws (fetch the whole map). */
  function applyRemote(ops) {
    for (const op of ops) {
      if (op.version <= m.version) continue;
      if (op.version !== m.version + 1) throw Object.assign(new Error("map change list has a gap"), { code: "gap" });
      const v = op.version; const r = apply(op, op.at);
      if (!r) { m.version = v; } // an operation that changes nothing here still moves the version on
    }
  }
  return {
    get version() { return m.version; },
    get vnodes() { return m.vnodes; },
    apply, applyRemote,
    /** The namespace's node as listed, or null (not placed yet). */
    lookup: ns => m.ns[ns] || null,
    /** The namespace's first home by consistent hashing over the active nodes, or null. */
    placeHome: ns => getRing().place(ns),
    nodes: () => Object.entries(m.nodes).map(([id, n]) => Object.assign({ id }, n)),
    node: id => (m.nodes[id] ? Object.assign({ id }, m.nodes[id]) : null),
    nsCount: id => counts.get(id) || 0,
    entries: () => Object.entries(m.ns),
    weight: ns => m.weights[ns] || 1,
    moving: ns => m.moves[ns] || null,
    moves: () => Object.entries(m.moves).map(([ns, mv]) => Object.assign({ ns }, mv)),
    /** The operations after version v, or null when they are no longer kept (fetch the whole map). */
    since(v) { if (v === m.version) return []; if (v < logFrom || v > m.version) return null; return log.filter(o => o.version > v); },
    history: (n = 100) => log.slice(-n).reverse(),
    toJSON: () => ({ v: 1, version: m.version, updatedAt: m.updatedAt, vnodes: m.vnodes, nodes: m.nodes, ns: m.ns, weights: m.weights, moves: m.moves }),
    stats: () => { const byState = { active: 0, draining: 0, down: 0 }; for (const n of Object.values(m.nodes)) byState[n.state]++; return { version: m.version, nodes: byState, namespaces: Object.keys(m.ns).length, moves: Object.keys(m.moves).length }; },
  };
}

module.exports = { createMap, validateMap, validateOp, cleanUrl, NODE_RE, NS_RE };
