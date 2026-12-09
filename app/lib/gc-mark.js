// @ts-check
/* Trellis tombstone watermark without a server (docs/P2P-MULTIUSER-PLAN.md 1.6, step P5; CONTRACT.md "Peer sync",
 * "Tombstone watermark"). Pure: no I/O, no globals besides its own name; a classic script in the page (loaded on demand
 * with js/spaces/peer-sync.js and js/spaces/spaces-e2e.js) and a CommonJS module in Node.
 *
 * Every device of a direct-sync group (or member device of an end-to-end encrypted space) states, in its signed HAVE,
 * `low`: {node: ms} per HLC node of an active roster member, a time up to which it has applied every operation that node
 * made. A node certifies its own operations: a batch it seals carries `hw` (sealed and signed by the origin), the time at
 * which it read its op log when that batch took every entry left (nothing of its own unsealed then), and its HAVE states
 * low[its own node] the same way. So a device's coverage of node n is the larger of
 *   - the hw of n's last batch it applied (hwAt), and
 *   - low[n] of n's owner's latest signed HAVE, once this device has applied n's batches up to that HAVE's vector[n];
 * and low only grows (coverage is a fact; js/spaces/peer-sync.js keeps the maximum).
 *
 * The group watermark W, per node: the minimum of low[n] over the devices counted, i.e. the active roster members with a
 * node (a group's admin key holds no copy) that are not stale (no signed HAVE or batch seen for staleDays, default 90; a member never heard from counts from its add). It is
 * defined for n only when every counted device states low[n]; none at all while a counted device reports a legacy
 * participant (legacyAt within staleDays: a file-sync folder, whose devices state nothing). Removed and revoked members
 * are not counted and their nodes get no W, so their tombstones keep the 90-day / 100-per-field bounds. lib/sync-merge.js
 * gcClk drops an item or block tombstone whose removal (node n, time t) has t < W[n] − SKEW_MS: every counted device has
 * applied that removal, so none holds the removed version live (SKEW_MS absorbs a wall clock set back by up to 5 min).
 *
 * Signed lows are taken as a minimum, so a forged HAVE (no valid signature: refused before it gets here), a replayed or
 * lowered one, or a member that never states one, can only hold W back. A device that was not counted (stale) and comes
 * back learns it from a peer's `gc` (the W it collects below): stale() is true when some W[n] − SKEW_MS is past its own
 * low[n], and js/spaces/peer-sync.js then takes a snapshot first, keeping its own copy only of the records it changed since the
 * peer last had its batches (the residual: removals it never saw, of items in those records, can come back).
 * Red team PEER-01: a peer's gc is the peer's word (signed by its own key only), so it is taken only as far as this device
 * can vouch for it: bound() clamps it to this device's clock, vouched() to the coverage each node's owner signed (no honest
 * W[n] is past that), and the snapshot taken then replaces only records whose every clock lies under that vouched W.
 *
 *   TrellisGcMark.coverage({nodes: Map(node → kid), own, ownHw, vector, hwAt, haves: Map(kid → have), now?}) → {node: ms}
 *   TrellisGcMark.watermark({members: [{kid, status, nodes, addedAt, cut?: {node: seq}}], me, myLow, myLegacyAt, peers: Map(kid → {have, seen}),
 *     now, staleMs}) → {below: Map(node → ms), counted: [kid], stale: [kid], why: "" | "legacy" | "unknown"}
 *   TrellisGcMark.stale(peerGc, myLow) → bool;  raise(prev, next) → the per-node maximum;  toObj(map) / fromObj(obj);
 *   bound(map, now) → each value clamped to now + SKEW_MS;  vouched(peerGc, cred) → peerGc clamped to cred per node (PEER-01);
 *   hlcMs(hlc) → ms;  SKEW_MS, STALE_DAYS
 *
 * Loaded on demand by js/spaces/p2p.js (LIBS) and js/spaces/spaces.js (E2E_LIBS). No ACT handlers, hooks or
 * settings. Tests: test/p2p-gc.test.js, test/r16.test.js. */
"use strict";
const TrellisGcMark = (() => {
  const SKEW_MS = 5 * 60 * 1000, STALE_DAYS = 90, DAY = 864e5;
  const NODE_RE = /^[0-9a-z]{1,16}$/;
  const plain = (/** @type {any} */ o) => !!o && typeof o === "object" && !Array.isArray(o);
  const own = (/** @type {any} */ o, /** @type {string} */ k) => plain(o) && Object.prototype.hasOwnProperty.call(o, k);
  const ms = (/** @type {any} */ v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
  /** @param {any} h */
  const hlcMs = h => (typeof h === "string" && /^[0-9a-z]{13}/.test(h) ? parseInt(h.slice(0, 9), 36) : 0);
  /** A {node: ms} map from untrusted JSON (own keys, node-shaped, safe integers) as a Map. @param {any} o */
  function fromObj(o) { const m = new Map(); if (!plain(o)) return m; for (const k of Object.keys(o)) { const v = ms(o[k]); if (NODE_RE.test(k) && v !== null) m.set(k, v); } return m; }
  /** @param {Map<string, number>} m */
  function toObj(m) { /** @type {Record<string, number>} */ const o = {}; [...m.keys()].sort().forEach(k => { o[k] = /** @type {number} */ (m.get(k)); }); return o; }
  /** The per-node maximum of two {node: ms} maps (a plain object). @param {any} a @param {any} b */
  function raise(a, b) { const m = fromObj(a); fromObj(b).forEach((v, k) => { if (!(/** @type {number} */ (m.get(k)) >= v)) m.set(k, v); }); return toObj(m); }

  /** This device's coverage per active node (see the header). @param {any} o */
  function coverage(o) {
    const vec = plain(o.vector) ? o.vector : {}, hwAt = plain(o.hwAt) ? o.hwAt : {};
    /** @type {Map<string, number>} */ const out = new Map();
    // red team R16-06: a coverage claim is never taken past this device's own clock (o.now): a node whose clock ran fast
    // and was set back stamps its next removal below what it stated (receivers also clamp such stamps to their now)
    const cap = Number.isSafeInteger(o.now) ? o.now : Infinity;
    /** @param {string} n @param {any} v */ const up = (n, v) => { if (ms(v) !== null) v = Math.min(v, cap); if (ms(v) !== null && !(/** @type {number} */ (out.get(n)) >= v)) out.set(n, v); };
    for (const [n, kid] of o.nodes) {
      if (n === o.own) { up(n, o.ownHw); continue; }
      const at = Number(own(vec, n) ? vec[n] : 0) || 0;
      const b = own(hwAt, n) ? hwAt[n] : null; if (plain(b) && Number(b.seq) <= at) up(n, b.hw);
      const h = o.haves && o.haves.get(kid);
      if (h && h.node === n && plain(h.low) && plain(h.vector) && at >= (Number(own(h.vector, n) ? h.vector[n] : 0) || 0)) up(n, own(h.low, n) ? h.low[n] : null);
    }
    return toObj(out);
  }

  /** A device's history of its own statements, [[its own seq, low]] in seq order (at most MAX_HIST), with h added.
      @param {any} hist @param {number} seq @param {any} low */
  function record(hist, seq, low) {
    const out = (Array.isArray(hist) ? hist : []).filter(e => Array.isArray(e) && Number.isSafeInteger(e[0]) && plain(e[1]) && e[0] < seq);
    const last = (Array.isArray(hist) ? hist : []).find(e => Array.isArray(e) && e[0] === seq);
    out.push([seq, last ? raise(last[1], low) : raise({}, low)]);
    return out.slice(-MAX_HIST);
  }
  const MAX_HIST = 16;

  /** The group watermark per node (see the header). @param {any} o */
  function watermark(o) {
    const staleMs = o.staleMs || STALE_DAYS * DAY; const now = o.now;
    /** @type {Map<string, number>} */ const below = new Map(); const counted = [], stale = [];
    const nodes = []; /** @type {any[]} */ const devs = []; /** @type {[string, number][]} */ const removed = []; let why = "";
    for (const m of o.members) {
      if (!m) continue;
      if (m.status !== "active") { if (m.status === "removed") (m.nodes || []).forEach((/** @type {string} */ n) => { const c = plain(m.cut) && own(m.cut, n) ? ms(m.cut[n]) : null; removed.push([n, c === null ? Infinity : c]); }); continue; }
      if (!(m.nodes || []).length) continue; // a key that writes under no node (a direct-sync group's admin key) holds no copy
      m.nodes.forEach((/** @type {string} */ n) => nodes.push(n));
      let d;
      if (m.kid === o.me) d = { node: o.myNode, vector: o.myVector, hist: o.myHist, legacy: o.myLegacyAt };
      else {
        const p = o.peers && o.peers.get(m.kid); const seen = p ? Number(p.seen) || 0 : hlcMs(m.addedAt);
        if (!(now - seen <= staleMs)) { stale.push(m.kid); continue; }
        const h = p && p.have; d = h ? { node: h.node, vector: h.vector, hist: p.hist, legacy: h.legacyAt } : null;
      }
      counted.push(m.kid);
      if (d && ms(d.legacy) !== null && now - /** @type {number} */ (d.legacy) <= staleMs) why = "legacy";
      devs.push(d && plain(d.vector) && Array.isArray(d.hist) && d.hist.length ? d : null);
    }
    if (why) return { below, counted, stale, why };
    if (devs.some(d => !d)) return { below, counted, stale, why: "unknown" };
    /** @param {any} v @param {string} n */ const at = (v, n) => Number(own(v, n) ? v[n] : 0) || 0;
    // a removed device's batches some counted device has and another has not (yet) applied: they may still bring back an
    // old version, so nothing is collected until every counted device stands at the same place on its nodes
    // (red team R16-05: positions past the removal's cutoff count as the cutoff: those batches are dropped everywhere, so a
    // device that applied one before the removal reached it would otherwise freeze the watermark for good)
    for (const [r, cut] of removed) { const ps = new Set(devs.map(d => Math.min(at(d.vector, r), cut))); if (ps.size > 1) return { below, counted, stale, why: "removed_lag" }; }
    // each counted device's low as it stated it when its own seq was no further than what every counted device applied:
    // every batch of its that could carry a version a removal it had applied by then killed is applied everywhere
    const safe = [];
    for (const d of devs) {
      let G = Infinity; for (const e of devs) G = Math.min(G, at(e.vector, d.node));
      let s = null; for (const e of d.hist) if (Array.isArray(e) && Number(e[0]) <= G) s = e[1];
      if (!plain(s)) return { below, counted, stale, why: "unknown" };
      safe.push(fromObj(s));
    }
    for (const n of nodes) {
      let w = Infinity; for (const l of safe) { const v = l.get(n); if (v === undefined) { w = -1; break; } if (v < w) w = v; }
      if (w >= 0 && w !== Infinity) below.set(n, w);
    }
    return { below, counted, stale, why };
  }

  /** Red team PEER-01: a peer's {node: ms} statement (its low or gc) as this device takes it: each value clamped to now +
      SKEW_MS. No honest coverage is past its device's clock (coverage() caps it there), so a value further ahead is a wall
      clock off by more than the merge allows, or a lie; clamped, it can only hold a watermark back. @param {any} o @param {number} now */
  function bound(o, now) {
    const m = fromObj(o); if (!Number.isSafeInteger(now)) return toObj(m);
    m.forEach((v, k) => { if (v > now + SKEW_MS) m.set(k, now + SKEW_MS); }); return toObj(m);
  }
  /** Red team PEER-01: the part of a peer's gc this device can vouch for. A device's coverage of node n comes only from what
      n's owner signed (the hw of its batches, low[n] of its HAVEs), so no honest watermark for n is past the highest such
      statement: each W[n] is clamped to cred[n] (that statement as known here) and a node with none known is left out.
      @param {any} gc @param {any} cred {node: ms} */
  function vouched(gc, cred) {
    const c = fromObj(cred); /** @type {Map<string, number>} */ const out = new Map();
    fromObj(gc).forEach((v, n) => { const x = c.get(n); if (x !== undefined) out.set(n, Math.min(v, x)); });
    return toObj(out);
  }

  /** true when a peer collects below a watermark some of whose removals this device may not have applied. @param {any} peerGc @param {any} myLow */
  function stale(peerGc, myLow) {
    const g = fromObj(peerGc), l = fromObj(myLow);
    for (const [n, w] of g) { const v = l.get(n); if (v === undefined || w - SKEW_MS > v) return true; }
    return false;
  }

  /** A snapshot read from someone who may know less than this device (a sealed relay snapshot, a peer's SNAP), without
      the records this device holds too and whose every clock it has applied already (each HLC more than SKEW_MS below
      its low for that node): such a copy can add nothing new, only versions whose removal this device has applied and
      maybe collected since (a writer that had not seen the removal). A record with a clock this device has not covered,
      or without current clocks (clkOf(rec) → clocks or null), or newer here by a time the clocks do not carry (updatedAt,
      tracked time tsdAt, the trash), merges as before. upTo (red team PEER-01, a device back from being stale): low is
      a coverage ("every op of n up to low[n] applied"), so a clock at or under it counts, without the SKEW_MS margin
      collection needs. @param {any} snap @param {any} local @param {any} low @param {(r: any) => any} clkOf @param {boolean} [upTo] */
  function filterKnown(snap, local, low, clkOf, upTo) {
    if (!plain(snap) || !plain(local)) return snap; const cov = fromObj(low); if (!cov.size) return snap;
    const HLC = /^[0-9a-z]{13}[0-9a-z]{1,16}$/; let out = null;
    /** @param {any} c */
    const knownAll = c => Object.keys(c).every(k => { if (k === "@") return true; const v = c[k]; return typeof v === "string" && v.split(/[~+:]/).every(p => { if (!p || !HLC.test(p)) return true; const w = cov.get(p.slice(13)); return w !== undefined && (upTo ? hlcMs(p) <= w : hlcMs(p) < w - SKEW_MS); }); });
    for (const col of ["tasks", "projects", "pages"]) {
      const S = plain(snap[col]) ? snap[col] : null, L = plain(local[col]) ? local[col] : null; if (!S || !L) continue; let copy = null;
      for (const id of Object.keys(S)) { if (!own(L, id) || !plain(S[id])) continue; const x = S[id], y = L[id]; const c = clkOf(x);
        if (!c || !knownAll(c) || !plain(y) || (Number(x.updatedAt) || 0) > (Number(y.updatedAt) || 0) || (Number(x.tsdAt) || 0) > (Number(y.tsdAt) || 0) || !x.deletedAt !== !y.deletedAt) continue; copy = copy || Object.assign({}, S); copy[id] = L[id]; }
      if (copy) { out = out || Object.assign({}, snap); out[col] = copy; }
    }
    return out || snap;
  }

  return { coverage, watermark, record, filterKnown, stale, bound, vouched, raise, toObj, fromObj, hlcMs, SKEW_MS, STALE_DAYS };
})();
if (typeof module === "object" && module) module.exports = TrellisGcMark;
