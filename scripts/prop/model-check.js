/* A small explicit-state model checker (docs/testing.md "Property-based and model-based tests").
 *
 * explore() walks every state reachable from init() breadth first, deduplicating states by a hash of key(state), and
 * checks invariant(state) on each one. Breadth first, so the first violation found comes with a shortest trace (the
 * actions from the initial state), rebuilt from parent links. The model supplies:
 *   init()              → the initial state (treated as immutable: actions return new states)
 *   actions(state)      → [{name, next: () => state'}]: every enabled transition (lazy: next() runs only for states that
 *                         are expanded, so a model may do real work, e.g. call the merge code, inside next)
 *   key(state)          → a string that is equal for states that behave the same (canonical: sort what has no order)
 *   invariant(state)    → throws (or returns a string) when the state breaks a guarantee
 *   bound               {maxStates (default 200,000), maxDepth (default Infinity)}: past maxStates explore() stops and
 *                         reports complete: false (a bound that is too small for the model is visible, never silent)
 * Returns {states, transitions, depth, complete, ms, violation: null | {message, trace: [action names], state}}.
 * Hashes: SHA-1 of the key (Node's crypto), so memory per state is one short string plus a parent link.
 * Node only. Tests: scripts/prop.test.js (MC-xx), app/test/sync-model.test.js (the sync protocol model). */
"use strict";
const crypto = require("node:crypto");

const hashOf = (/** @type {string} */ s) => crypto.createHash("sha1").update(s).digest("base64");

/**
 * @param {{init: () => any, actions: (s: any) => {name: string, next: () => any}[], key: (s: any) => string,
 *   invariant?: (s: any) => any, maxStates?: number, maxDepth?: number}} m
 */
function explore(m) {
  const t0 = Date.now(); const maxStates = m.maxStates || 200000, maxDepth = m.maxDepth === undefined ? Infinity : m.maxDepth;
  /** hash → [parent hash | null, action name] */
  const seen = new Map();
  const s0 = m.init(); const h0 = hashOf(m.key(s0)); seen.set(h0, [null, ""]);
  let frontier = [[s0, h0]], depth = 0, transitions = 0, complete = true;
  const trace = (/** @type {string} */ h) => { const out = []; let x = seen.get(h); while (x && x[0] !== null) { out.push(x[1]); x = seen.get(x[0]); } return out.reverse(); };
  const check = (/** @type {any} */ s, /** @type {string} */ h) => {
    if (!m.invariant) return null;
    let msg = null; try { const r = m.invariant(s); if (typeof r === "string" && r) msg = r; } catch (e) { msg = (e && e.message) || String(e); }
    return msg ? { message: msg, trace: trace(h), state: s } : null;
  };
  const v0 = check(s0, h0); if (v0) return { states: 1, transitions: 0, depth: 0, complete: true, ms: Date.now() - t0, violation: v0 };
  while (frontier.length && depth < maxDepth) {
    const next = [];
    for (const [s, h] of frontier) {
      for (const a of m.actions(s)) {
        transitions++;
        const s2 = a.next(); const h2 = hashOf(m.key(s2));
        if (seen.has(h2)) continue;
        seen.set(h2, [h, a.name]);
        const v = check(s2, h2); if (v) return { states: seen.size, transitions, depth: depth + 1, complete: false, ms: Date.now() - t0, violation: v };
        if (seen.size >= maxStates) { complete = false; return { states: seen.size, transitions, depth: depth + 1, complete, ms: Date.now() - t0, violation: null }; }
        next.push([s2, h2]);
      }
    }
    frontier = next; if (frontier.length) depth++;
  }
  if (frontier.length) complete = false; // stopped by maxDepth with states left to expand
  return { states: seen.size, transitions, depth, complete, ms: Date.now() - t0, violation: null };
}

module.exports = { explore, hashOf };
