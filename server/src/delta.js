"use strict";
/**
 * Delta sync: POST /v1/delta (app/CONTRACT.md "Delta sync", server/README.md). Devices send the op-log entries the server has
 * not acknowledged (vendor/sync-delta.js: record patches, whole records, purges) and settings keys, and get back the entries
 * they have not seen, by a per-node version vector {node: last sequence number}.
 *
 * The server keeps one log per namespace next to data.json: DATA_DIR/<ns>/delta.json
 *   {v: 1, epoch, etag (of the data.json it describes), seq: {node: last seq applied}, floor: {node: seq} (entries up to seq
 *    were dropped), nodes: {node: {seen, ack}}, entries: [{node, seq, to, hlc, at, ops, st?}], bytes, digest}
 * Its entries are the server's own record of what changed in data.json, as patches from the server's previous version of
 * each record to its new one ("rebased"): a device's push, merged with the snapshot merge, is logged under that device's node
 * and sequence numbers; every other write (a snapshot PUT, REST, MCP, CalDAV, capture …) under node "_srv". So a device that
 * holds the server's version of a record applies the next patch exactly, and the log is the server's change feed.
 *
 * Push: per record, the device's ops are chained from the server's copy (each patch's b = the version reached so far; a
 * record whose chain does not start at the server's copy, or a "full" op, is answered with need: [...] and nothing is
 * changed: the device sends those records whole). The rebuilt records go through validateSnapshot (shape, _clk, depth:
 * R4-01) and the merge-work budget (R5-02), then the same snapshot merge as PUT /v1/data, on just those records and
 * settings keys. Idempotent: entries up to seq[node] are skipped, so resending a push changes nothing; entries must follow
 * on (the first new seq = seq[node] + 1), else the answer is fallback "gap".
 *
 * Fallbacks (200 {fallback: code}, nothing changed; the device then runs the snapshot exchange, PUT /v1/data?delta=node:seq,
 * whose answer carries {delta: {epoch, vector}} to start from): "epoch" (no or another log epoch: a new device, a reset log,
 * data.json written without a log entry), "truncated" (the log no longer holds entries the device's vector needs), "gap"
 * (the device's own entries do not follow on), "stale" (the device was dropped from the known nodes).
 *
 * Writes: delta.json is written before data.json; a log whose etag is not data.json's (a crash between the two, a writer
 * that did not log) is reset to a new epoch, so devices fall back to the snapshot exchange instead of missing a change.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError } = require("./trellis");
const { atomicWrite } = require("./store");
const { createGrave } = require("./space-grave");
const { requestContext, safeJsonParse } = require("./security");

let DL = null, SM = null;
try { DL = require("../vendor/sync-delta.js"); SM = require("../vendor/sync-merge.js"); } catch { DL = null; SM = null; }

const SRV = "_srv"; // the node of every write that is not a device's delta push (not a valid HLC node id: no device can claim it)
const { isObj } = require("./obj");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)
const J = v => JSON.stringify(v === undefined ? null : v);
const COLLS = ["tasks", "projects", "pages"];
const NODE_RE = /^(?:[0-9a-z]{1,16}|_srv)$/;
/** A device's node id: also a key of the log's per-node maps, so never an Object.prototype member name. */
const okNode = n => typeof n === "string" && DL.NODE_RE.test(n) && n !== "constructor";
const bad = (msg, extra) => new HttpError(400, msg, Object.assign({ code: "invalid_delta" }, extra || {}));

function createDelta({ store, config, clock = () => new Date(), merge, logger = null }) {
  const enabled = !!(DL && SM) && config.delta !== false;
  const maxEntries = config.deltaMaxEntries || 5000, maxBytes = config.deltaMaxBytes || 8 * 1024 * 1024, maxResponse = config.deltaMaxResponse || 4 * 1024 * 1024;
  const file = ns => path.join(store.nsDir(ns), "delta.json");
  async function readLog(ns) {
    try { const o = JSON.parse(await fsp.readFile(file(ns), "utf8")); return isObj(o) && o.v === 1 ? o : null; } catch (e) { if (e.code !== "ENOENT" && logger) logger.warn("delta log unreadable", { err: String(e.message).slice(0, 200) }); return null; }
  }
  const writeLog = (ns, log) => atomicWrite(file(ns), JSON.stringify(log));
  /* a plain shared space's memory of what it let go of (src/space-grave.js; merge.grave(ns): the namespace is a space's) */
  const grave = createGrave({ store, clock, logger });
  const spaceNs = ns => !!(merge && merge.grave && merge.grave(ns));
  /* Node keys (red team R6-01): a device sends a random secret of its own with its delta requests (`key`) and its snapshot
     exchange (`?dk=`); the log keeps its SHA-256 per node id (keys: {node: {h, at}}), bound on first use by a write-capable
     token, and from then on only a request with that key may push as the node, acknowledge for it, or make it known again.
     The node id is public (every entry carries it); the key never leaves the device and the server. Bindings outlive a
     reset of the log (a new epoch), expire unused after four stale windows (at least a year), and are at most deltaMaxKeys (past it new nodes
     stay unbound: an existing binding is never taken over). */
  const KEY_RE = /^[A-Za-z0-9_-]{16,128}$/;
  const keyHash = k => crypto.createHash("sha256").update(k).digest("hex").slice(0, 32);
  const carryKeys = old => Object.assign({}, old && isObj(old.keys) ? old.keys : {});
  const newLog = (etag, digest, old) => ({ v: 1, mode: "plain", epoch: crypto.randomBytes(8).toString("hex"), etag, seq: {}, floor: {}, nodes: {}, keys: carryKeys(old), entries: [], bytes: 0, digest, created: clock().getTime() });
  /* The encrypted relay (an end-to-end encrypted sync space: the server cannot read entries). The same file, mode "enc": the
     devices' sealed batches (envelope v3, {format: "trellis-sync-enc", v: 3, kdf, salt, iv, data, node, seq}) stored by node and
     seq and handed out by vector, never merged; snap = the vector the sealed snapshot in data.json covers (its compaction
     base: a device uploads a fresh sealed snapshot with PUT /v1/data?vector=..., and the batches it covers go). */
  const newRelay = (etag, old) => ({ v: 1, mode: "enc", epoch: crypto.randomBytes(8).toString("hex"), etag, seq: {}, floor: {}, nodes: {}, keys: carryKeys(old), batches: [], bytes: 0, snap: {}, created: clock().getTime() });
  const relayMaxBatches = config.relayMaxBatches || 2000, relayMaxBytes = config.relayMaxBytes || 32 * 1024 * 1024;
  const staleMs = (config.deltaStaleDays == null ? 90 : config.deltaStaleDays) * 864e5;
  const keyMs = Math.max(4 * staleMs, 365 * 864e5);
  const GC_QUEUE = 20000, GC_PER_REQUEST = 200;
  // red team R6-02: bounds on what devices can make the log remember (known nodes by count and bytes; distinct nodes with
  // entries or floors in the log)
  const maxKeys = config.deltaMaxKeys || 1000;
  const maxNodes = config.deltaMaxNodes || 200, maxNodeBytes = config.deltaMaxNodeBytes || 256 * 1024, maxLogNodes = config.deltaMaxLogNodes || 1000;

  /* ---------- record JSON per namespace (the "before" side of a write's diff) ---------- */
  const cache = new Map(); // ns -> {etag, recs: Map("coll/id" -> json), set: {settings, settingsMeta, settingsTombstones} as JSON}
  function recsOf(snapshot) {
    const m = new Map(); if (!isObj(snapshot)) return m;
    for (const c of COLLS) if (isObj(snapshot[c])) for (const id of Object.keys(snapshot[c])) { const r = snapshot[c][id]; if (isObj(r)) m.set(c + "/" + id, J(r)); }
    return m;
  }
  const setOf = s => J({ settings: isObj(s && s.settings) ? s.settings : {}, settingsMeta: isObj(s && s.settingsMeta) ? s.settingsMeta : {}, settingsTombstones: isObj(s && s.settingsTombstones) ? s.settingsTombstones : {} });
  /** The record JSON (and settings) of the data.json read as cur: from the cache when its etag matches, else parsed from
      cur.text again (writers change cur.snapshot in place). */
  function before(ns, cur) {
    // the store's in-memory copy (src/lib-cache.js): its records as written, no parse (store: the store keeps them)
    if (cur.recs && typeof cur.setJson === "string") return { etag: cur.etag, recs: cur.recs, set: cur.setJson, store: true };
    const c = cache.get(ns); if (c && c.etag === cur.etag) return c;
    let snap = null; try { snap = cur.text ? JSON.parse(cur.text) : cur.snapshot; } catch { snap = cur.snapshot; }
    return remember(ns, cur.etag, recsOf(snap), setOf(snap));
  }
  function remember(ns, etag, recs, set) { const v = { etag, recs, set }; cache.delete(ns); cache.set(ns, v); while (cache.size > 8) cache.delete(cache.keys().next().value); return v; }
  const digestOf = recs => { let d = DL.DIGEST0; for (const [k, j] of recs) { const i = k.indexOf("/"); d = DL.digestAdd(d, k.slice(0, i), k.slice(i + 1), j); } return d; };

  /* ---------- the log ---------- */
  function trim(log) {
    while (log.entries.length && (log.entries.length > maxEntries || log.bytes > maxBytes)) {
      const e = log.entries.shift(); log.bytes -= e.bytes || 0;
      log.floor[e.node] = Math.max(log.floor[e.node] || 0, e.to);
    }
  }
  /** Append an entry: its position (log.pos), the item / block tombstones it brought into the server's copy (log.gc, for the
      collection below), then the bounds. */
  function append(log, e) {
    e.pos = log.pos = (log.pos || 0) + 1;
    for (const op of e.ops) {
      const c = op.kind === "patch" ? op.p.c || [] : op.kind === "rec" && isObj(op.rec) && isObj(op.rec._clk) ? Object.entries(op.rec._clk) : [];
      for (const [k, v] of c) if (typeof v === "string" && v[0] === "~" && /[.#]/.test(k)) (log.gc = log.gc || []).push({ r: op.coll + "/" + op.id, k, v, pos: e.pos });
    }
    if (log.gc && log.gc.length > GC_QUEUE) log.gc.splice(0, log.gc.length - GC_QUEUE); // the oldest fall back to the 90-day / 100-per-field bounds
    e.bytes = Buffer.byteLength(J(e)); log.entries.push(e); log.bytes = (log.bytes || 0) + e.bytes;
    log.seq[e.node] = Math.max(log.seq[e.node] || 0, e.to); trim(log);
  }
  /* Known nodes and tombstone collection (CONTRACT.md "Log compaction and garbage collection"). A node that has not synced
     for TRELLIS_SYNC_DELTA_STALE_DAYS (default 90, the age at which item and block tombstones go anyway) is dropped from the
     known nodes, so it cannot hold collection back for ever; when it comes back it gets fallback "stale" and takes the
     snapshot exchange (PUT /v1/data?delta=... makes it known again). */
  function prune(log, now) {
    let ch = false;
    for (const [n, x] of Object.entries(log.nodes || {})) if (!x || !(now - (Number(x.seen) || 0) <= staleMs)) { delete log.nodes[n]; (log.dropped = log.dropped || {})[n] = now; ch = true; }
    const d = log.dropped || {}; const ks = Object.keys(d); if (ks.length > 1000) { ks.sort((a, b) => d[a] - d[b]).slice(0, ks.length - 1000).forEach(k => delete d[k]); }
    // node keys outlive a stale node by far (a stale device keeps its binding, so no one else can make it known again)
    for (const [n, b] of Object.entries(log.keys || {})) if (!isObj(b) || !(now - (Number(b.at) || 0) <= keyMs)) { delete log.keys[n]; ch = true; }
    return ch;
  }
  /** Who a request speaks for (R6-01): "own" (the node's key, or a binding made now), "open" (an unbound node: no key sent,
      a read-only token, or the binding table full) or "bad" (the node is bound to another key). ch: the log changed. */
  function owner(log, node, key, canWrite, now) {
    const ks = log.keys = isObj(log.keys) ? log.keys : {}; const b = ks[node];
    const kh = typeof key === "string" && KEY_RE.test(key) ? keyHash(key) : null;
    if (isObj(b)) {
      if (kh && typeof b.h === "string" && b.h.length === kh.length && crypto.timingSafeEqual(Buffer.from(kh), Buffer.from(b.h))) { const ch = now - (Number(b.at) || 0) > 3600000; if (ch) b.at = now; return { s: "own", ch }; }
      return { s: "bad", ch: false };
    }
    if (kh && canWrite && Object.keys(ks).length < maxKeys) { ks[node] = { h: kh, at: now }; return { s: "own", ch: true }; }
    return { s: "open", ch: false };
  }
  /** PUT /v1/data?delta=<node>:<seq>[&dk=<key>]: the snapshot carries the device's entries up to seq. R6-01: a claim never
      moves log.seq (a node's seq advances only by entries appended under it, so no claim can make the server skip a
      device's real entries); it raises the node's base, which that node's own push uses only up to the vector it sends.
      A claim for a node bound to another key (or sent without it) changes nothing but the base of a known node; else the
      node is known (again), with nothing acknowledged yet. */
  function claim(log, node, seq, key, now) {
    const x = log.nodes[node]; const base = Math.max(Number(x && x.base) || 0, seq);
    if (owner(log, node, key, true, now).s === "bad") { if (x) x.base = base; return; }
    log.nodes[node] = Object.assign({}, x, { seen: now, ack: {}, base }); // ack: unknown until the device confirms what it applied
    if (log.dropped) delete log.dropped[node];
  }
  /** The vector a snapshot exchange answers: the log's, with the claimer's own position as it claimed (only it reads it). */
  const claimVector = (log, ack) => { const v = Object.assign({}, log.seq); for (const [n, q] of Object.entries(ack || {})) v[n] = Math.max(Number(v[n]) || 0, q); return v; };
  /** Keep the known nodes within maxNodes and maxNodeBytes: the least recently seen go (into dropped, so one that comes back
      takes the snapshot exchange, exactly like a stale node). Returns true when one went. */
  function fitNodes(log, now, keep) {
    const ns = log.nodes || {}; let keys = Object.keys(ns); if (!keys.length) return false;
    const size = k => k.length + J(ns[k]).length + 4;
    let bytes = 0; for (const k of keys) bytes += size(k);
    if (keys.length <= maxNodes && bytes <= maxNodeBytes) return false;
    keys = keys.filter(k => k !== keep).sort((a, b) => (Number(ns[a] && ns[a].seen) || 0) - (Number(ns[b] && ns[b].seen) || 0));
    let i = 0, n = keys.length;
    while (i < keys.length && (n > maxNodes || bytes > maxNodeBytes)) { const k = keys[i++]; bytes -= size(k); n--; delete ns[k]; (log.dropped = log.dropped || {})[k] = now; }
    const d = log.dropped || {}; const ks = Object.keys(d); if (ks.length > 1000) { ks.sort((a, b) => d[a] - d[b]).slice(0, ks.length - 1000).forEach(k => delete d[k]); }
    return true;
  }
  /** A device's acknowledged vector as the log keeps it: only nodes the log holds entries or floors of (the only ones
      ackPos reads), each at most the log's own position for that node; so at most as many keys as the log has nodes. */
  function trimAck(log, ack) {
    const out = {}; const fl = log.floor || {};
    for (const [n, v] of Object.entries(ack || {})) {
      if (!Object.prototype.hasOwnProperty.call(log.seq, n) && !Object.prototype.hasOwnProperty.call(fl, n)) continue;
      out[n] = Math.min(v, Math.max(Number(log.seq[n]) || 0, Number(fl[n]) || 0));
    }
    return out;
  }
  /** More distinct nodes with entries or floors than the log keeps: it starts a new epoch (floors cannot be forgotten). */
  function tooManyNodes(log) {
    const s = new Set(Object.keys(log.seq || {})); for (const k of Object.keys(log.floor || {})) s.add(k);
    return s.size > maxLogNodes;
  }
  /** The newest log position every entry up to which a node's vector covers. */
  function ackPos(log, v) {
    // a vector below a floor missed entries the log dropped (it will take the snapshot exchange): it has passed nothing
    for (const [n, f] of Object.entries(log.floor || {})) if ((v[n] || 0) < f) return -1;
    for (const e of log.entries) if ((v[e.node] || 0) < e.to) return (e.pos || 0) - 1;
    return log.pos || 0;
  }
  /** The position every known node has passed (-1 when collection must wait: no known node, or an older client uploaded a
      snapshot within the stale window: devices without vectors may still hold what a tombstone removed). */
  function stablePos(log, now) {
    if (log.legacyAt && now - log.legacyAt <= staleMs) return -1;
    const ns = Object.values(log.nodes || {}); if (!ns.length) return -1;
    let p = Infinity; for (const x of ns) p = Math.min(p, x.ack ? ackPos(log, x.ack) : -1);
    return p === Infinity ? -1 : p;
  }
  /** Collect, in the stored snapshot, the item and block tombstones every known node has seen (at most GC_PER_REQUEST
      records per request): a tombstone that is still the one an entry before the stable position brought, for an item the
      record no longer holds, goes from _clk. The change is logged like any server write, so devices drop it too. Returns the
      keys of the records changed. */
  function collect(log, snap, now, skip) {
    const keys = new Set(); if (config.deltaGc === false || !log.gc || !log.gc.length) return keys;
    const p = stablePos(log, now); if (p < 0) return keys;
    const keep = [];
    for (const g of log.gc) {
      if (g.pos > p || keys.size >= GC_PER_REQUEST || (skip && skip.has(g.r))) { keep.push(g); continue; }
      const i = g.r.indexOf("/"); const coll = g.r.slice(0, i), id = g.r.slice(i + 1);
      const r = isObj(snap[coll]) ? snap[coll][id] : null;
      if (!isObj(r) || !isObj(r._clk) || r._clk[g.k] !== g.v) continue; // gone, or written again since
      const c = Object.assign({}, r._clk); delete c[g.k];
      snap[coll][id] = Object.assign({}, r, { _clk: c }); keys.add(g.r);
    }
    log.gc = keep;
    return keys;
  }
  const part = (s, k) => { const o = { v: isObj(s.settings) ? s.settings[k] : undefined, m: Number((isObj(s.settingsMeta) ? s.settingsMeta : {})[k]) || 0 }; const t = (isObj(s.settingsTombstones) ? s.settingsTombstones : {})[k]; if (isObj(t) && Object.keys(t).length) o.t = t; return o; };
  /** Settings keys whose value, stamp or tombstones differ between two snapshots, as {k: {v, m, t}} of the second. */
  function settingsChanges(a, b, only) {
    const out = {}; const keys = only || new Set([...Object.keys(isObj(a.settings) ? a.settings : {}), ...Object.keys(isObj(b.settings) ? b.settings : {})]);
    for (const k of keys) {
      if (!SM.SYNC_KEYS.includes(k)) continue;
      const pa = part(a, k), pb = part(b, k);
      if (J(pa) !== J(pb) && pb.v !== undefined) out[k] = pb;
    }
    return out;
  }
  /** The rebased ops for records whose JSON changed between bmap (before) and the snapshot after (only `keys`, or all);
      recs = the after-JSON of those records (undefined: gone), digest = the log digest updated. */
  function opsFor(bmap, after, keys, digest) {
    const ops = []; const recs = new Map();
    const all = keys || new Set([...bmap.keys(), ...recsOf(after).keys()]);
    for (const k of all) {
      const i = k.indexOf("/"); const coll = k.slice(0, i), id = k.slice(i + 1);
      const r = isObj(after[coll]) ? after[coll][id] : undefined; const nj = isObj(r) ? J(r) : undefined; const oj = bmap.get(k);
      recs.set(k, nj);
      if (oj === nj) continue;
      if (oj !== undefined) digest = DL.digestAdd(digest, coll, id, oj);
      if (nj !== undefined) digest = DL.digestAdd(digest, coll, id, nj);
      if (nj === undefined) ops.push({ coll, id, kind: "purge", at: Number(isObj(after.tombstones) && after.tombstones[id]) || clock().getTime() });
      else { const op = DL.opFor(coll, id, oj, r, nj); if (op) ops.push(op); }
    }
    return { ops, recs, digest };
  }
  /** The next _srv entry for a server-side write. */
  const srvEntry = (log, ops, st, now) => { const s = (log.seq[SRV] || 0) + 1; return Object.assign({ node: SRV, seq: s, to: s, at: now, ops }, st && Object.keys(st).length ? { st } : {}); };

  /** store.update hook (src/store.js), called after a writer changed the namespace, before data.json is written. A delta
      push hands in its log (out.deltaLog, its entry appended) and the records it changed (out.deltaRecs); any other writer's
      change is found by a diff of every record and logged under node _srv. out.deltaInit (a snapshot PUT of a delta-capable
      device) creates the log; out.deltaAck notes which of a device's entries the snapshot carries. Writes delta.json and
      returns {epoch, vector}, or null when the namespace has no log. */
  async function onWrite(ns, cur, out, etag, info = null) {
    if (!enabled) return null;
    const snap = out.snapshot; const enc = isObj(snap) && snap.format === "trellis-sync-enc";
    let log = out.deltaLog || await readLog(ns);
    if (!log && !out.deltaInit && !out.deltaVector) { cache.delete(ns); return null; }
    if (enc) { // encrypted data: no plain change feed; the sealed snapshot is the encrypted relay's compaction base
      cache.delete(ns);
      // a relay whose etag is not data.json's (a crash between the two writes, an edit by hand, a restored backup: k-data)
      // starts a new epoch, as the plain log does, so devices past it run the snapshot exchange instead of continuing
      if (!log || log.mode !== "enc" || (!out.deltaLog && log.etag !== cur.etag) || tooManyNodes(log)) log = newRelay(etag, log);
      // a compaction (PUT ?vector=): the snapshot carries every batch up to that vector (never past what the relay holds), so
      // those batches go; a device whose vector needs one reads the snapshot (fallback "truncated")
      if (out.deltaVector) {
        for (const [node, v] of Object.entries(out.deltaVector)) { const c = Math.min(v, log.seq[node] || 0); if (c > (log.snap[node] || 0)) log.snap[node] = c; }
        const keep = []; for (const b of log.batches) { if (b.seq <= (log.snap[b.node] || 0)) { log.bytes -= b.bytes || 0; log.floor[b.node] = Math.max(log.floor[b.node] || 0, b.seq); } else keep.push(b); }
        log.batches = keep;
      }
      if (out.deltaAck) for (const node of Object.keys(out.deltaAck)) claim(log, node, 0, out.deltaKey, clock().getTime());
      fitNodes(log, clock().getTime());
      log.etag = etag; log.snapAt = clock().getTime();
      await writeLog(ns, log);
      return { epoch: log.epoch, vector: Object.assign({}, log.seq), snap: Object.assign({}, log.snap) };
    }
    if (!log || (!out.deltaLog && (log.etag !== cur.etag || log.mode !== "plain" || tooManyNodes(log)))) {
      // a new log (the first delta device, or one reset): devices start from this snapshot, so nothing to diff; its digest
      // is the written snapshot's
      const recs = info ? info.after : recsOf(snap); const now = clock().getTime();
      if (log && logger) logger.info("delta log reset (data.json changed without a log entry)", { ns: ns.slice(0, 8) });
      log = newLog(etag, digestOf(recs), log);
      if (out.deltaAck) for (const [node, seq] of Object.entries(out.deltaAck)) claim(log, node, seq, out.deltaKey, now);
      fitNodes(log, now);
      if (out.legacyUpload) log.legacyAt = now;
      await writeLog(ns, log); if (info) cache.delete(ns); else remember(ns, etag, recs, setOf(snap));
      return { epoch: log.epoch, vector: claimVector(log, out.deltaAck) };
    }
    // with the store's copy (b.store, info: src/lib-cache.js) only the records the write changed are diffed, and the store
    // keeps the records for the next write (no copy here)
    const b = before(ns, cur); const now = clock().getTime(); const kept = !!(b.store && info);
    let recs = null, set, changed = null;
    if (out.deltaLog) { if (!kept) { recs = new Map(b.recs); out.deltaRecs.forEach((j, k) => { if (j === undefined) recs.delete(k); else recs.set(k, j); }); } set = setOf(snap); }
    else {
      if (!log || log.etag !== cur.etag || log.mode !== "plain" || tooManyNodes(log)) {
        if (log && logger) logger.info("delta log reset (data.json changed without a log entry)", { ns: ns.slice(0, 8) });
        log = newLog(cur.etag, digestOf(b.recs), log);
      }
      const r = opsFor(b.recs, snap, kept ? new Set(info.changes.keys()) : null, log.digest || DL.DIGEST0); log.digest = r.digest;
      if (kept) { changed = new Map(); r.recs.forEach((j, k) => { if (b.recs.get(k) !== j) changed.set(k, j); }); }
      else { recs = new Map(b.recs); r.recs.forEach((j, k) => { if (j === undefined) recs.delete(k); else recs.set(k, j); }); }
      set = setOf(snap);
      const st = set === b.set ? {} : settingsChanges(JSON.parse(b.set), snap);
      if (r.ops.length || Object.keys(st).length) append(log, srvEntry(log, r.ops, st, now));
    }
    if (spaceNs(ns)) await grave.note(ns, b.recs, out.deltaLog ? out.deltaRecs : changed || changedOf(b.recs, recs), snap); // what a shared space let go of
    if (out.deltaAck) for (const [node, seq] of Object.entries(out.deltaAck)) claim(log, node, seq, out.deltaKey, now);
    fitNodes(log, now);
    if (out.legacyUpload) log.legacyAt = now; // an older client's snapshot: devices without vectors hold collection back
    log.etag = etag;
    await writeLog(ns, log);
    if (kept) cache.delete(ns); else remember(ns, etag, recs, set);
    return { epoch: log.epoch, vector: claimVector(log, out.deltaAck) };
  }
  /** The records whose JSON differs between two maps ("coll/id" → JSON), with their JSON in the second (undefined: gone). */
  function changedOf(a, b) { const m = new Map(); for (const [k, j] of b) if (a.get(k) !== j) m.set(k, j); for (const k of a.keys()) if (!b.has(k)) m.set(k, undefined); return m; }
  /** A write that changes only the log (a new log, a pull's acknowledgement). */
  async function writeOnly(ns, log, cur) { if (cur && log.etag !== cur.etag) return; await writeLog(ns, log); }
  /* ---------- POST /v1/delta ---------- */
  function validate(body) {
    if (!isObj(body)) throw bad("send a JSON object");
    if (body.v !== 1) throw bad("unsupported delta protocol version (this server speaks v: 1)");
    if (!okNode(body.node)) throw bad("node must be this device's HLC node id");
    const vector = body.vector === undefined ? {} : body.vector;
    if (!isObj(vector) || Object.keys(vector).length > 1000) throw bad("vector must be an object of {node: seq}");
    for (const [k, v] of Object.entries(vector)) if (!NODE_RE.test(k) || !Number.isInteger(v) || v < 0) throw bad("vector must be an object of {node: seq}");
    const entries = body.entries === undefined ? [] : body.entries;
    if (!Array.isArray(entries) || entries.length > DL.MAX_REQ_ENTRIES) throw new HttpError(413, `send at most ${DL.MAX_REQ_ENTRIES} entries per request`, { code: "delta_too_large", maxEntries: DL.MAX_REQ_ENTRIES });
    let ops = 0, prev = 0;
    for (const e of entries) {
      const err = DL.checkEntry(e); if (err) throw bad(err);
      if (e.node !== body.node) throw bad("entries must be this device's own (entry.node = node)");
      if (e.seq <= prev) throw bad("entries must be in sequence order"); prev = e.seq;
      ops += e.ops.length;
    }
    if (ops > DL.MAX_REQ_OPS) throw new HttpError(413, `send at most ${DL.MAX_REQ_OPS} ops per request`, { code: "delta_too_large", maxOps: DL.MAX_REQ_OPS });
    const full = body.full === undefined ? [] : body.full;
    if (!Array.isArray(full) || full.length > DL.MAX_REQ_ENTRIES) throw bad("full must list at most 1000 records");
    for (const f of full) {
      if (!isObj(f) || !COLLS.includes(f.coll) || !DL.okId(f.id)) throw bad("full must list {coll, id, rec}");
      if (f.rec !== undefined && f.rec !== null && (!isObj(f.rec) || f.rec.id !== f.id)) throw bad("full.rec must be the record with that id");
    }
    const settings = body.settings === undefined ? {} : body.settings;
    if (!isObj(settings) || Object.keys(settings).length > SM.SYNC_KEYS.length) throw bad("settings must be {key: {v, m, t?}}");
    for (const [k, p] of Object.entries(settings)) {
      if (!SM.SYNC_KEYS.includes(k)) throw bad(`settings.${String(k).slice(0, 40)} is not a synced setting`);
      if (!isObj(p) || !("v" in p) || typeof p.m !== "number" || !Number.isFinite(p.m) || p.m < 0) throw bad(`settings.${k} must be {v, m, t?}`);
      if (p.t !== undefined && (!isObj(p.t) || Object.keys(p.t).length > 5000 || Object.values(p.t).some(x => typeof x !== "number" || !Number.isFinite(x)))) throw bad(`settings.${k}.t must be {itemId: ms}`);
    }
    const ack = body.ack === undefined || body.ack === null ? {} : body.ack;
    if (!isObj(ack) || Object.keys(ack).length > 1000 || Object.entries(ack).some(([k, v]) => !NODE_RE.test(k) || !Number.isInteger(v) || v < 0)) throw bad("ack must be an object of {node: seq}");
    const want = body.want === undefined ? [] : body.want;
    if (!Array.isArray(want) || want.length > 2000 || want.some(w => !isObj(w) || !COLLS.includes(w.coll) || !DL.okId(w.id))) throw bad("want must list at most 2000 {coll, id}");
    if (body.epoch !== undefined && body.epoch !== null && (typeof body.epoch !== "string" || !/^[0-9a-f]{16}$/.test(body.epoch))) throw bad("epoch must be the epoch the server named");
    return { node: body.node, key: typeof body.key === "string" ? body.key : null, epoch: body.epoch || null, vector, ack, entries, full, settings, want, digest: body.digest === true };
  }
  /** Why a device cannot continue from its vector (a fallback code), or null. */
  function cannotContinue(log, req) {
    if (!req.epoch || req.epoch !== log.epoch) return "epoch";
    for (const [node, f] of Object.entries(log.floor || {})) if ((req.vector[node] || 0) < f) return "truncated";
    return null;
  }
  /** The entries a device at position pos has not seen (in log order) within the response budget, without the ops of
      records in skip (sent back whole), and the device's position after them. */
  function since(log, pos, skip) {
    const out = []; let bytes = 0, more = false; const at = Object.assign({}, pos);
    for (const e of log.entries) {
      if ((pos[e.node] || 0) >= e.to) continue;
      if (bytes + (e.bytes || 0) > maxResponse && out.length) { more = true; break; }
      let ops = e.ops; if (skip && skip.size) ops = ops.filter(o => !skip.has(o.coll + "/" + o.id));
      out.push(Object.assign({ node: e.node, seq: e.seq, to: e.to, hlc: e.hlc || null, at: e.at, ops }, e.st ? { st: e.st } : {}));
      bytes += e.bytes || 0; at[e.node] = Math.max(at[e.node] || 0, e.to);
    }
    return { entries: out, more, vector: more ? at : Object.assign({}, log.seq, at) };
  }
  /* ---------- restricted projects (a shared space's member with a view: src/space-share.js viewOf, src/service.js) ----------
     A member's pull leaves out the ops of records its view hides (by the server's current copy); an op that may have moved a
     record out of its sight (it sets projectId, relations or parentId, or carries the whole record over an earlier version)
     names the record in the answer's `hide`, with the hidden records below it (subtasks, child pages), so the device drops
     its copies; a visible record such an op touched comes back whole in `wanted` with the visible records below it (they
     may just have come into sight). What the member's push names of hidden records is taken out unmerged (and named in
     `hide`). The epoch it is told carries the view's signature (view.epoch), so a change of its view (a project role, a
     restriction) sends its devices to the snapshot exchange, whose answers are filtered the same way (src/service.js). */
  const MOVE_FIELDS = new Set(["projectId", "relations", "parentId"]);
  /** May op have moved its record (into or out of a project, under another parent)? */
  function movesRecord(op) {
    if (op.kind === "rec") return !!op.b;
    if (op.kind !== "patch" || !isObj(op.p)) return false;
    const p = op.p;
    return (Array.isArray(p.s) && p.s.some(x => Array.isArray(x) && MOVE_FIELDS.has(x[0]))) || (Array.isArray(p.u) && p.u.some(f => MOVE_FIELDS.has(f))) || (Array.isArray(p.a) && p.a.some(x => Array.isArray(x) && MOVE_FIELDS.has(x[0])));
  }
  /** "coll/id" → the keys of the records directly below it in snap (subtasks by their "parenttask" relation, child pages). */
  function childrenOf(snap) {
    const m = new Map(); const add = (p, k) => { if (!m.has(p)) m.set(p, []); m.get(p).push(k); };
    for (const [id, t] of Object.entries(isObj(snap.tasks) ? snap.tasks : {})) { const r = isObj(t) && Array.isArray(t.relations) ? t.relations.find(x => isObj(x) && x.kind === "parenttask" && typeof x.taskId === "string") : null; if (r) add("tasks/" + r.taskId, "tasks/" + id); }
    for (const [id, pg] of Object.entries(isObj(snap.pages) ? snap.pages : {})) if (isObj(pg) && typeof pg.parentId === "string") add("pages/" + pg.parentId, "pages/" + id);
    return m;
  }
  /** keys and everything below them in snap that pick(key) accepts (breadth first, cycle-safe). */
  function below(snap, keys, pick) {
    const ch = childrenOf(snap); const out = new Set(); const q = [...keys];
    while (q.length) { const k = q.shift(); for (const c of ch.get(k) || []) if (!out.has(c) && pick(c)) { out.add(c); q.push(c); } }
    return out;
  }
  /**
   * The records whose logged ops a member with a view may not get one by one, over every entry the device has not seen (all
   * pages of the pull, so a later page's move counts): {gone: records the server no longer holds (purged: an earlier op may
   * carry the content of a record that was hidden; only the purge goes out), moved: records an op may have moved, with what
   * hangs below them now (an earlier op may date from when they were hidden: they go out whole instead, in `wanted`)}.
   * Security review e-sec ESEC-01.
   */
  function unseenMoves(log, pos, snap) {
    const gone = new Set(), moved = new Set();
    for (const e of log.entries) {
      if ((pos[e.node] || 0) >= e.to) continue;
      for (const op of e.ops) { const k = op.coll + "/" + op.id; if (!recOf(snap, op.coll, op.id)) gone.add(k); else if (movesRecord(op)) moved.add(k); }
    }
    if (moved.size) below(snap, moved, () => true).forEach(k => moved.add(k));
    return { gone, moved };
  }
  /** A pull's entries as a member with a view may see them: ops of hidden records out, of purged records only the purge, of
      moved records none (they come whole); → {entries, hide: Set, reveal: Set}. */
  function viewEntries(entries, hid, { gone, moved }) {
    const hide = new Set(), reveal = new Set();
    const out = entries.map(e => {
      const ops = e.ops.filter(op => {
        const k = op.coll + "/" + op.id;
        if (gone.has(k)) return op.kind === "purge";
        if (hid.has(k)) { if (movesRecord(op) || moved.has(k)) hide.add(k); return false; }
        if (moved.has(k)) { reveal.add(k); return false; }
        return true;
      });
      return ops.length === e.ops.length ? e : Object.assign({}, e, { ops });
    });
    return { entries: out, hide, reveal };
  }
  /** The device's ops per record; records it sends whole replace its ops for them. */
  function perRecord(entries, full) {
    const per = new Map();
    for (const e of entries) for (const op of e.ops) { const k = op.coll + "/" + op.id; if (!per.has(k)) per.set(k, { coll: op.coll, id: op.id, ops: [] }); per.get(k).ops.push(op); }
    for (const f of full) per.set(f.coll + "/" + f.id, { coll: f.coll, id: f.id, ops: [], full: true, rec: isObj(f.rec) ? f.rec : undefined, tomb: Number(f.tomb) || 0 });
    return per;
  }
  const recOf = (snap, coll, id) => (isObj(snap[coll]) && isObj(snap[coll][id]) ? snap[coll][id] : undefined);
  const empty = now => ({ format: "trellis-sync", version: 1, savedAt: now, tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });

  /* ---------- the encrypted relay (POST /v1/delta with enc: true) ---------- */
  const B64 = /^[A-Za-z0-9+/_-]+={0,2}$/;
  /** A sealed batch's shape (the server cannot check more: the devices check the seal, node, seq and chain). */
  function checkBatch(env) {
    // step S8: in an end-to-end encrypted space the batches are signed v4 envelopes (shape and signer checked by src/space-e2e.js)
    const c = requestContext.getStore(); if (c && c.e2e) return isObj(env) && env.v === 4 && typeof env.data === "string" && typeof env.node === "string" && Number.isInteger(env.seq) ? null : "an end-to-end encrypted space takes signed v4 batches only";
    if (!isObj(env) || env.format !== "trellis-sync-enc" || env.v !== 3) return "batch must be a sealed envelope {format: \"trellis-sync-enc\", v: 3, …}";
    for (const k of ["salt", "iv", "data"]) if (typeof env[k] !== "string" || !env[k] || !B64.test(env[k])) return `batch.${k} must be a base64 string`;
    if (!isObj(env.kdf) || typeof env.kdf.name !== "string") return "batch.kdf must describe the key derivation";
    if (!okNode(env.node)) return "batch.node must be the sender's node id";
    if (!Number.isInteger(env.seq) || env.seq < 1) return "batch.seq must be a positive integer";
    const extra = Object.keys(env).filter(k => !["format", "v", "kdf", "salt", "iv", "data", "node", "seq"].includes(k));
    if (extra.length) return `unexpected field ${String(extra[0]).slice(0, 40)} in a sealed batch`;
    return null;
  }
  /** The batches a device at position pos has not seen (its own excluded: pos names its seq), within the answer budget. */
  function batchesSince(log, pos) {
    const out = []; let bytes = 0, more = false; const at = Object.assign({}, pos);
    for (const b of log.batches) {
      if ((pos[b.node] || 0) >= b.seq) continue;
      if (bytes + (b.bytes || 0) > maxResponse && out.length) { more = true; break; }
      out.push(b.env); bytes += b.bytes || 0; at[b.node] = Math.max(at[b.node] || 0, b.seq);
    }
    return { batches: out, more, vector: more ? at : Object.assign({}, log.seq, at) };
  }
  /* Step P5 (docs/P2P-MULTIUSER-PLAN.md 1.6, 2.4; CONTRACT.md "Tombstone watermark"): members of an end-to-end encrypted
     space relay their signed HAVE statements through the relay (opts.haves: src/app.js, after src/space-e2e.js checkSync
     made sure the statement is the member's own and for this space). The relay keeps the latest per device (log.haves,
     the devices' order of statements, never read: it cannot check the signature's meaning and needs not) and hands them
     all back; the devices verify each against the signed roster, take the minimum of their lows, and collect tombstones
     in their merges and the sealed snapshots they compact the relay with. At most HAVES_MAX devices, HAVE_BYTES each;
     statements older than the stale window go.
     Red team R16-04: they live in haves.json next to the log, not in delta.json (a HAVE comes with nearly every request,
     and rewriting the whole relay log, up to 32 MB, for each one let any member loop the server's disk): held in memory per
     space, and the file is written only when a device's statement moved (vector, low, watermark) or HAVE_WRITE_MS after
     that device's last write. A log written before keeps its haves until they move to the file. */
  const HAVES_MAX = 500, HAVE_BYTES = 16384, HAVE_WRITE_MS = 600000;
  const havesFile = ns => path.join(store.nsDir(ns), "haves.json");
  const haveMem = new Map(); // ns -> {hs: {devId: {h, at, w}}}
  async function havesOf(ns, log) {
    let m = haveMem.get(ns);
    if (!m) {
      let hs = {}; try { const o = JSON.parse(await fsp.readFile(havesFile(ns), "utf8")); if (isObj(o) && isObj(o.haves)) hs = o.haves; } catch (e) { /* none yet */ }
      m = { hs }; haveMem.set(ns, m); if (haveMem.size > 1000) haveMem.delete(haveMem.keys().next().value);
    }
    if (log && isObj(log.haves)) { for (const [k, x] of Object.entries(log.haves)) if (!isObj(m.hs[k])) m.hs[k] = x; }
    return m;
  }
  const haveSig = h => J([h.vector, h.low, h.gc === undefined ? null : h.gc, h.cnt === undefined ? null : h.cnt, h.legacyAt === undefined ? null : h.legacyAt]);
  /** → true when haves.json should be written (the statement moved, or its device's last write is old). */
  function takeHave(m, h, now) {
    if (!isObj(h) || typeof h.devId !== "string" || !/^[a-z2-7]{26}$/.test(h.devId) || !Number.isSafeInteger(h.ctr) || Buffer.byteLength(J(h)) > HAVE_BYTES) throw bad("have must be a signed HAVE statement");
    const hs = m.hs;
    const cur = hs[h.devId]; if (isObj(cur) && isObj(cur.h) && Number(cur.h.ctr) >= h.ctr) return false;
    const moved = !isObj(cur) || !isObj(cur.h) || haveSig(cur.h) !== haveSig(h) || !(now - (Number(cur.w) || 0) <= HAVE_WRITE_MS);
    hs[h.devId] = { h, at: now, w: moved ? now : Number(cur.w) || 0 };
    for (const [k, x] of Object.entries(hs)) if (!isObj(x) || !(now - (Number(x.at) || 0) <= staleMs)) delete hs[k];
    const ks = Object.keys(hs); if (ks.length > HAVES_MAX) ks.sort((a, b) => hs[a].at - hs[b].at).slice(0, ks.length - HAVES_MAX).forEach(k => delete hs[k]);
    return moved;
  }
  async function handleEnc(ns, body, { canWrite, haves = false }) {
    if (!isObj(body) || body.v !== 1) throw bad("unsupported delta protocol version (this server speaks v: 1)");
    if (!okNode(body.node)) throw bad("node must be this device's HLC node id");
    const vector = body.vector === undefined || body.vector === null ? {} : body.vector;
    if (!isObj(vector) || Object.keys(vector).length > 1000 || Object.entries(vector).some(([k, v]) => !NODE_RE.test(k) || !Number.isInteger(v) || v < 0)) throw bad("vector must be an object of {node: seq}");
    if (body.epoch !== undefined && body.epoch !== null && (typeof body.epoch !== "string" || !/^[0-9a-f]{16}$/.test(body.epoch))) throw bad("epoch must be the epoch the server named");
    const batch = body.batch === undefined || body.batch === null ? null : body.batch;
    if (batch) {
      const err = checkBatch(batch); if (err) throw bad(err);
      if (batch.node !== body.node) throw bad("a batch must be this device's own (batch.node = node)");
      if (batch.data.length > (config.deltaMaxBody || 8 * 1024 * 1024)) throw new HttpError(413, "the sealed batch is too large", { code: "delta_too_large" });
      if (!canWrite) throw new HttpError(403, "this API token has no write permission", { code: "forbidden" });
    }
    let haveWrite = null;
    const r = await store.update(ns, async cur => {
      const now = clock().getTime();
      if (!(isObj(cur.snapshot) && cur.snapshot.format === "trellis-sync-enc")) {
        // a plain (or empty) sync space: the device's encrypted snapshot exchange replaces it with its sealed copy first
        return { write: false, result: { fallback: "epoch", plain: cur.exists } };
      }
      let log = await readLog(ns);
      if (!log || log.mode !== "enc" || log.etag !== cur.etag || tooManyNodes(log)) { log = newRelay(cur.etag, log); return { write: false, deltaWrite: log, result: { fallback: "epoch", epoch: log.epoch, snap: { etag: cur.etag, vector: {} } } }; }
      const snapInfo = { etag: cur.etag, vector: Object.assign({}, log.snap) };
      if (!body.epoch || body.epoch !== log.epoch) return { write: false, result: { fallback: "epoch", epoch: log.epoch, snap: snapInfo } };
      const pruned = prune(log, now);
      const hm = haves ? await havesOf(ns, log) : null;
      if (hm && body.have !== undefined && body.have !== null && takeHave(hm, body.have, now)) haveWrite = hm;
      const moveHaves = isObj(log.haves); if (moveHaves) { delete log.haves; haveWrite = haveWrite || hm || await havesOf(ns, null); } // (R16-04: out of delta.json)
      if (log.dropped && log.dropped[body.node]) return Object.assign({ write: false, result: { fallback: "stale", epoch: log.epoch, snap: snapInfo } }, pruned ? { deltaWrite: log } : {});
      for (const [node, f] of Object.entries(log.floor || {})) if ((vector[node] || 0) < f) return { write: false, result: { fallback: "truncated", epoch: log.epoch, snap: snapInfo } };
      // R6-01: a batch under a node bound to another key is refused (the device falls back to the sealed snapshot exchange)
      const own = canWrite ? owner(log, body.node, body.key, true, now) : { s: "open", ch: false };
      if (batch && own.s === "bad") return Object.assign({ write: false, result: { fallback: "node_key", epoch: log.epoch, snap: snapInfo } }, pruned || own.ch ? { deltaWrite: log } : {});
      let applied = 0, changed = false;
      if (batch) {
        const last = log.seq[body.node] || 0;
        if (batch.seq <= last) {
          // resent (an answer was lost): the same envelope changes nothing; another one under a used seq is refused
          const had = log.batches.find(b => b.node === body.node && b.seq === batch.seq);
          // (a batch a compaction already dropped is carried by the sealed snapshot: nothing to store again)
          if (had ? J(had.env) !== J(batch) : batch.seq > (log.floor[body.node] || 0)) throw new HttpError(409, `batch ${batch.seq} of this device was already stored with other content`, { code: "seq_conflict", have: last });
        } else if (last && batch.seq !== last + 1) throw new HttpError(409, `the next batch of this device must be ${last + 1}`, { code: "seq_conflict", have: last }); // a node new to this relay starts where its own count is (devices keep their seq across relays)
        else {
          const bytes = Buffer.byteLength(J(batch));
          if (log.batches.length >= relayMaxBatches || log.bytes + bytes > relayMaxBytes) throw new HttpError(507, "the encrypted relay is full: upload a fresh sealed snapshot (the devices do this on their own)", { code: "relay_full", maxBatches: relayMaxBatches, maxBytes: relayMaxBytes });
          log.batches.push({ node: body.node, seq: batch.seq, at: now, env: batch, bytes }); log.bytes += bytes; log.seq[body.node] = batch.seq; applied = 1; changed = true;
        }
      }
      const pos = Object.assign({}, vector, { [body.node]: Math.max(vector[body.node] || 0, log.seq[body.node] || 0) });
      const out = batchesSince(log, pos);
      // a token that cannot write is no known node (R6-02: it changes nothing, so it cannot fill the node table)
      let write = changed || own.ch || moveHaves;
      if (canWrite && own.s !== "bad") {
        const node = log.nodes[body.node] = Object.assign({}, log.nodes[body.node], { seen: now });
        if (!node.wrote || now - node.wrote > 3600000) { node.wrote = now; write = true; }
        if (fitNodes(log, now, body.node)) write = true;
      }
      // past half the bounds the devices are asked to compact (a fresh sealed snapshot with the vector it covers)
      const compact = log.batches.length > relayMaxBatches / 2 || log.bytes > relayMaxBytes / 2;
      // have: the relay's newest seq per node (its HAVE; the answer's vector echoes the position asked from): a device drops
      // a snapshot's claim on a node past it (red team R13-05)
      const hv = hm ? { haves: Object.values(hm.hs).map(x => x.h) } : {};
      return Object.assign({ write: false, result: Object.assign({ ok: true, enc: true, changed: applied > 0, epoch: log.epoch, applied, snap: snapInfo, compact, have: Object.assign({}, log.seq) }, hv, out) }, write || pruned ? { deltaWrite: log } : {});
    });
    if (haveWrite) { try { await atomicWrite(havesFile(ns), JSON.stringify({ v: 1, haves: haveWrite.hs })); } catch (e) { if (logger) logger.warn("haves not written", { err: String(e.message).slice(0, 200) }); } }
    return r.result;
  }

  /** POST /v1/delta (see the header). opts.canWrite: the token may write (API tokens without the write scope may pull). */
  async function handle(ns, body, { canWrite = true, check = null, haves = false, view = null } = {}) {
    if (!enabled) throw new HttpError(404, "not found");
    if (isObj(body) && body.enc === true) return handleEnc(ns, body, { canWrite, haves: haves === true });
    const req = validate(body);
    const asked = req.epoch; // a member with a view names the epoch it was told (view.epoch of the log's)
    const pushing = req.entries.length > 0 || req.full.length > 0 || Object.keys(req.settings).length > 0;
    if (pushing && !canWrite) throw new HttpError(403, "this API token has no write permission", { code: "forbidden" });
    const r = await store.update(ns, async cur => {
      const snap = cur.snapshot;
      if (isObj(snap) && snap.format === "trellis-sync-enc") throw new HttpError(409, "this sync space is end-to-end encrypted: send sealed batches", { code: "encrypted", encrypted: true });
      const now = clock().getTime();
      let log = await readLog(ns);
      if (!log || log.etag !== cur.etag || log.mode !== "plain" || tooManyNodes(log)) { // a new log (or a reset one): devices start from a snapshot exchange
        log = newLog(cur.etag, digestOf(before(ns, cur).recs), log);
        return { write: false, deltaWrite: log, result: { fallback: "epoch", epoch: log.epoch } };
      }
      const pruned = prune(log, now);
      if (view) req.epoch = asked && asked === view.epoch(log.epoch) ? log.epoch : null;
      const hid = view ? view.hidden(snap) : null; const hideOut = new Set();
      // a device becomes a known node through the snapshot exchange (PUT /v1/data?delta=...), never by a request here: one
      // the log does not know (dropped as stale, evicted from the bounded node table, or never seen) takes the snapshot
      // exchange (R6-02: a pull cannot add nodes). A token that cannot write is never a known node: it only pulls, so it
      // cannot bring a collected tombstone back and does not hold collection back
      const why = cannotContinue(log, req);
      if (why === "epoch") return Object.assign({ write: false, result: { fallback: why, epoch: log.epoch } }, pruned ? { deltaWrite: log } : {});
      // R6-01: a node bound to another key cannot push as it (fallback "node_key": the device takes the snapshot exchange);
      // its pulls are served like a read-only token's, changing nothing
      const own = canWrite ? owner(log, req.node, req.key, true, now) : { s: "open", ch: false };
      const dirty = pruned || own.ch;
      if (own.s === "bad" && pushing) return Object.assign({ write: false, result: { fallback: "node_key", epoch: log.epoch } }, dirty ? { deltaWrite: log } : {});
      const writer = canWrite && own.s !== "bad";
      const known = writer ? log.nodes[req.node] : null;
      if (writer && !known) return Object.assign({ write: false, result: { fallback: "stale", epoch: log.epoch } }, dirty ? { deltaWrite: log } : {});
      if (why) return Object.assign({ write: false, result: { fallback: why, epoch: log.epoch } }, dirty ? { deltaWrite: log } : {});
      // the device's own entries: skip what was applied (resending a push changes nothing), the rest must follow on. base: the
      // entries the log holds of this node (log.seq, only ever advanced by them), or those its snapshot exchange carried
      // (node.base) as far as the device's own vector confirms them (R6-01: a claim by anyone else can never raise it)
      const last = log.seq[req.node] || 0;
      const base = Math.max(last, Math.min(Number(known && known.base) || 0, Number(req.vector[req.node]) || 0));
      const fresh = req.entries.filter(e => e.seq > base);
      if (fresh.length && fresh[0].seq !== base + 1) return Object.assign({ write: false, result: { fallback: "gap", epoch: log.epoch, have: base } }, dirty ? { deltaWrite: log } : {});
      const per = perRecord(fresh, req.full);
      // restricted projects: what the member pushes of records hidden from it (by the server's copy) is taken out unmerged
      let stripped = false;
      if (hid) for (const [k, x] of [...per]) if (hid.has(k)) { per.delete(k); hideOut.add(x.coll + "/" + x.id); stripped = true; }
      // ack: what the device confirms it has applied with nothing left to merge (it sends the vector of its last clean round),
      // never the vector of an answer it may not have received or fully applied: tombstone collection goes by it
      // (a read-only token: a scratch node the log never keeps)
      const node = known ? (log.nodes[req.node] = Object.assign({}, known, { seen: now })) : { seen: now, wrote: now };
      const ack = trimAck(log, req.ack); // R6-02: only nodes the log holds, at most its own positions
      const ackMoved = !!known && J(node.ack || {}) !== J(ack); node.ack = ack;
      const pos = Object.assign({}, req.vector, { [req.node]: fresh.length ? fresh[fresh.length - 1].seq : base });
      // records the device asked for, and those of entries it sent again (already applied: the answer that carried the
      // server's merged copies may never have reached it), whole
      const again = new Map(); req.entries.filter(e => e.seq <= base).forEach(e => e.ops.forEach(op => again.set(op.coll + "/" + op.id, { coll: op.coll, id: op.id })));
      req.want.forEach(w => again.set(w.coll + "/" + w.id, { coll: w.coll, id: w.id }));
      if (hid) for (const k of [...again.keys()]) if (hid.has(k)) { again.delete(k); hideOut.add(k); }
      const wanted = () => [...again.values()].map(w => ({ coll: w.coll, id: w.id, rec: recOf(snap, w.coll, w.id) || null, tomb: (isObj(snap.tombstones) && snap.tombstones[w.id]) || 0 }));
      /** since() as the member's view lets it see (and what to hide or send whole besides) */
      const seen = (p, skip) => {
        const out = since(log, p, skip); if (!hid) return out;
        const v = viewEntries(out.entries, hid, unseenMoves(log, p, snap)); out.entries = v.entries;
        v.hide.forEach(k => hideOut.add(k));
        if (hideOut.size) below(snap, hideOut, k => hid.has(k)).forEach(k => hideOut.add(k));
        if (v.reveal.size) for (const k of new Set([...v.reveal, ...below(snap, v.reveal, k => !hid.has(k))])) { const i = k.indexOf("/"); if (!again.has(k) && recOf(snap, k.slice(0, i), k.slice(i + 1))) again.set(k, { coll: k.slice(0, i), id: k.slice(i + 1) }); }
        return out;
      };
      /** the answer's view parts: hide (restricted projects), and no digest (the member's copy is not the library) */
      const viewed = res => { if (!hid) return res; delete res.digest; if (hideOut.size) res.hide = [...hideOut].map(k => { const i = k.indexOf("/"); return { coll: k.slice(0, i), id: k.slice(i + 1) }; }); return res; };
      if (!per.size && !Object.keys(req.settings).length && !stripped) {
        // a pull (or a resend of what was applied): data.json is not written; the log notes the device's position now and then
        const out = seen(pos, null);
        const fit = !!known && fitNodes(log, now, req.node);
        const write = !!known && (fit || ackMoved || !node.wrote || now - node.wrote > 3600000); if (write) node.wrote = now;
        return Object.assign({ write: false, result: viewed(Object.assign({ ok: true, epoch: log.epoch, applied: 0, merged: [], mergedSettings: {}, wanted: wanted() }, out, req.digest && !out.more ? { digest: log.digest } : {})) }, write || dirty ? { deltaWrite: log } : {});
      }
      // rebuild each record the device wrote from the server's copy
      const need = [], built = new Map();
      for (const [k, x] of per) {
        if (x.full) { built.set(k, x); continue; }
        const rr = DL.reconstruct(x.coll, recOf(snap, x.coll, x.id), x.ops);
        if (!rr.ok) { need.push({ coll: x.coll, id: x.id, why: rr.why }); continue; }
        built.set(k, { coll: x.coll, id: x.id, rec: rr.rec, tomb: rr.tomb });
      }
      // a new record (no server copy) the member pushes into a project hidden from it is taken out too
      if (hid) for (const [k, b] of [...built]) if (!recOf(snap, b.coll, b.id) && b.rec && view.recHidden(b.coll, b.id, b.rec, hid)) { built.delete(k); hideOut.add(k); }
      if (need.length) return Object.assign({ write: false, result: { ok: true, epoch: log.epoch, need, applied: 0 } }, dirty ? { deltaWrite: log } : {});
      // the same checks as a snapshot upload: shape, clocks, depth (R4-01), merge work (R5-02), record ceiling (below)
      const A = empty(now), B = empty(now);
      for (const [, b] of built) {
        const S = recOf(snap, b.coll, b.id); if (S) A[b.coll][b.id] = S;
        const t = isObj(snap.tombstones) ? snap.tombstones[b.id] : undefined; if (t) A.tombstones[b.id] = t;
        if (b.rec) B[b.coll][b.id] = b.rec;
        if (b.tomb) B.tombstones[b.id] = b.tomb;
      }
      for (const [k, p] of Object.entries(req.settings)) {
        for (const f of ["settings", "settingsMeta", "settingsTombstones"]) if (isObj(snap[f]) && snap[f][k] !== undefined) A[f][k] = snap[f][k];
        B.settings[k] = p.v; B.settingsMeta[k] = p.m; if (p.t) B.settingsTombstones[k] = p.t;
      }
      // a shared space's member: settings allow-list, createdBy, clock ownership (src/space-content.js), against the server's copies
      const cc = merge.content ? merge.content() : null; if (cc) cc.check(A, B, Object.keys(req.settings), { grave: spaceNs(ns) ? await grave.read(ns) : null, node: req.node });
      const verr = merge.validateSnapshot(B, { maxItems: config.maxItems });
      if (verr) throw bad("a pushed record is not valid: " + verr);
      if (config.maxMergeItems) {
        const work = merge.mergeWork(A, B);
        if (work > config.maxMergeItems) throw new HttpError(413, `this push needs too much merge work: ${work} checklist items and text lines in changed records (the server merges at most ${config.maxMergeItems} per request)`, { code: "merge_budget", mergeItems: work, maxMergeItems: config.maxMergeItems });
      }
      // against the server's reference copies (a purged record as the server held it: src/space-content.js), then the
      // content rules again on the result: nothing another member's clock names may win or land
      const M = merge.mergeSnapshots(cc ? cc.reference(A) : A, B, { now }).snapshot;
      if (cc) cc.verify(M);
      if (check) await check(A, M, new Date(now)); // the before-write hook (an API token's push: src/service.js checkWrite); may change M, throws to refuse
      if (merge.claim) merge.claim(ns, M); // a shared space's records carry its workspace (src/service.js)
      // the merged records and settings keys go back into the stored snapshot
      const b0 = before(ns, cur); const counts = COLLS.map(c => (isObj(snap[c]) ? Object.keys(snap[c]).length : 0));
      for (const [, b] of built) {
        if (!isObj(snap[b.coll])) snap[b.coll] = {};
        if (M[b.coll][b.id]) snap[b.coll][b.id] = M[b.coll][b.id]; else delete snap[b.coll][b.id];
        if (!isObj(snap.tombstones)) snap.tombstones = {};
        if (M.tombstones[b.id]) snap.tombstones[b.id] = M.tombstones[b.id];
      }
      const prevSet = JSON.parse(b0.set);
      for (const k of Object.keys(req.settings)) {
        for (const f of ["settings", "settingsMeta", "settingsTombstones"]) if (!isObj(snap[f])) snap[f] = {};
        if (M.settings[k] !== undefined) snap.settings[k] = M.settings[k];
        if (M.settingsMeta[k] !== undefined) snap.settingsMeta[k] = M.settingsMeta[k];
        if (M.settingsTombstones[k]) snap.settingsTombstones[k] = M.settingsTombstones[k]; else delete snap.settingsTombstones[k];
      }
      const max = config.maxItems || 50000;
      COLLS.forEach((c, i) => { const n = isObj(snap[c]) ? Object.keys(snap[c]).length : 0; if (n > max && n > counts[i]) throw new HttpError(507, `this library would hold more than the ${max} ${c} the server keeps`, { code: "max_items", maxItems: max }); });
      snap.savedAt = now;
      const ch = opsFor(b0.recs, snap, new Set(built.keys()), log.digest || DL.DIGEST0);
      const st = settingsChanges(prevSet, snap, new Set(Object.keys(req.settings)));
      log.digest = ch.digest;
      // item / block tombstones every known node has seen go (logged under _srv below, so the pushing device gets it too)
      const after = { get: k => (ch.recs.has(k) ? ch.recs.get(k) : b0.recs.get(k)) }; // (only read by key below)
      const gcKeys = collect(log, snap, now, new Set(again.keys())); // not a record a device is fetching to merge
      if (ch.ops.length || Object.keys(st).length || fresh.length) {
        // logged under the device's own sequence numbers; records sent whole with no new entry go under _srv (a device that
        // saw this device's entries up to `last` must still see them)
        const e = fresh.length ? Object.assign({ node: req.node, seq: fresh[0].seq, to: fresh[fresh.length - 1].seq, hlc: fresh[fresh.length - 1].id, at: now, ops: ch.ops }, Object.keys(st).length ? { st } : {}) : srvEntry(log, ch.ops, st, now);
        if (e.ops.length || e.st) append(log, e); else log.seq[e.node] = Math.max(log.seq[e.node] || 0, e.to);
      }
      if (gcKeys.size) {
        const g = opsFor(after, snap, gcKeys, log.digest || DL.DIGEST0); log.digest = g.digest;
        if (g.ops.length) append(log, srvEntry(log, g.ops, null, now));
        g.recs.forEach((j, k) => ch.recs.set(k, j));
      }
      // records (and keys) the device holds otherwise than the merged copy go back whole
      const merged = [];
      for (const [k, b] of built) {
        const nj = ch.recs.get(k), yj = b.rec ? J(b.rec) : undefined;
        if (nj !== yj) merged.push(nj === undefined ? { coll: b.coll, id: b.id, rec: null, tomb: snap.tombstones[b.id] || 0 } : { coll: b.coll, id: b.id, rec: JSON.parse(nj) });
      }
      const mergedSettings = {}; for (const k of Object.keys(req.settings)) { const p = part(snap, k); if (J(p) !== J(req.settings[k])) mergedSettings[k] = p; }
      // the bounds may have dropped entries this device had not seen yet (this push made the log longer): it was applied, but the
      // device must now take the snapshot exchange (silently skipping them would lose them)
      if (Object.entries(log.floor || {}).some(([n, f]) => (pos[n] || 0) < f)) { node.wrote = now; return { snapshot: snap, deltaLog: log, deltaRecs: ch.recs, result: { fallback: "truncated", epoch: log.epoch, changed: true } }; }
      const out = seen(pos, new Set(merged.map(m => m.coll + "/" + m.id)));
      node.wrote = now;
      return { snapshot: snap, deltaLog: log, deltaRecs: ch.recs, result: viewed(Object.assign({ ok: true, changed: true, epoch: log.epoch, applied: fresh.length, merged, mergedSettings, wanted: wanted() }, out, req.digest && !out.more ? { digest: log.digest } : {})) };
    });
    if (view && r.result && typeof r.result.epoch === "string") r.result.epoch = view.epoch(r.result.epoch);
    return r.result;
  }

  /** PUT /v1/data?delta=<node>:<seq>: a device that falls back to the snapshot exchange says which of its entries the
      snapshot carries (none past seq); the writer's out gets deltaInit / deltaAck (onWrite creates the log, notes them). */
  function snapshotAck(q, vq, dk) {
    if (!enabled) return null;
    const out = {};
    const m = typeof q === "string" ? /^([0-9a-z]{1,16}):(\d{1,15})$/.exec(q) : null; if (m) Object.assign(out, { deltaInit: true, deltaAck: { [m[1]]: Number(m[2]) } }, typeof dk === "string" && KEY_RE.test(dk) ? { deltaKey: dk } : {}); // ?dk=: the device's node key (R6-01)
    // (an encrypted upload names its node with ?delta=<node>:0: the relay knows that device again after fallback "stale")
    // ?vector=<base64url JSON {node: seq}>: an encrypted snapshot that carries every batch up to it (the relay compacts)
    if (typeof vq === "string" && vq.length <= 64000) {
      let v = null; try { v = safeJsonParse(Buffer.from(vq, "base64url").toString("utf8"), { maxDepth: 2 }); } catch { v = null; }
      if (isObj(v) && Object.keys(v).length <= 1000 && Object.entries(v).every(([k, x]) => DL.NODE_RE.test(k) && Number.isInteger(x) && x >= 0)) out.deltaVector = v;
    }
    return Object.keys(out).length ? out : null;
  }

  /** Shared spaces (src/spaces.js): a removed member's nodes leave the known nodes (into dropped: should one ever come back
      it takes the snapshot exchange, which its revoked token cannot) and their node keys go. Runs under the namespace lock,
      so it is ordered with every delta request of the namespace. Returns how many nodes it dropped. */
  function dropNodes(ns, nodes) {
    return store.withLock(lockKey("ns", ns), async () => {
      const log = await readLog(ns); if (!log) return 0;
      const now = clock().getTime(); let n = 0;
      const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
      for (const node of nodes || []) {
        if (typeof node !== "string" || !NODE_RE.test(node)) continue;
        const known = own(log.nodes, node), keyed = own(log.keys, node);
        if (known) { delete log.nodes[node]; (log.dropped = log.dropped || {})[node] = now; }
        if (keyed) delete log.keys[node];
        if (known || keyed) n++;
      }
      if (n) await writeLog(ns, log);
      return n;
    });
  }
  /** Forget the in-memory record cache of a namespace (a deleted space). */
  const forget = ns => { cache.delete(ns); grave.forget(ns); };

  return { enabled, handle, onWrite, writeOnly, snapshotAck, readLog, writeLog, dropNodes, forget, readGrave: ns => (spaceNs(ns) ? grave.read(ns) : Promise.resolve(null)), SRV };
}

module.exports = { createDelta, SRV };
