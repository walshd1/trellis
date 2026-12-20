"use strict";
/**
 * Consistent hashing for the first placement of a library on a node (package o-scale; docs/SCALING-PLAN.md §1 "Consistent
 * hashing as the default home"). Node built-ins only.
 *
 * Each node that takes new libraries (state "active", not "dedicated") gets weight × vnodes points on a 32-bit ring: the
 * first 8 hex digits of sha256(node id + "#" + i). A namespace (already a sha256, 64 hex) lands on the first point at or
 * after its own first 8 hex digits, wrapping around. Only the first home comes from the ring: once placed, the node map
 * (src/cluster/map.js) holds the namespace, so adding a node never moves an existing library.
 *
 * API: buildRing(nodes, vnodes = 64) → {place(ns) → node id | null, size}; nodes: [{id, weight, state, dedicated}].
 * Tests: test/o-cluster-unit.test.js.
 */
const crypto = require("node:crypto");

const point = s => parseInt(crypto.createHash("sha256").update(s).digest("hex").slice(0, 8), 16);

/** The ring over the nodes that take new libraries (see the header). */
function buildRing(nodes, vnodes = 64) {
  const pts = [];
  for (const n of nodes || []) {
    if (!n || n.state !== "active" || n.dedicated) continue;
    const w = Number.isFinite(Number(n.weight)) && Number(n.weight) > 0 ? Math.min(Number(n.weight), 100) : 1;
    const count = Math.max(1, Math.round(w * vnodes));
    for (let i = 0; i < count; i++) pts.push([point(n.id + "#" + i), n.id]);
  }
  pts.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const keys = Uint32Array.from(pts.map(p => p[0]));
  const ids = pts.map(p => p[1]);
  /** The home node of a namespace (64 hex), or null on an empty ring. */
  function place(ns) {
    if (!ids.length) return null;
    const h = parseInt(String(ns).slice(0, 8), 16) >>> 0;
    let lo = 0, hi = keys.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (keys[mid] < h) lo = mid + 1; else hi = mid; }
    return ids[lo === keys.length ? 0 : lo];
  }
  return { place, size: ids.length };
}

module.exports = { buildRing };
