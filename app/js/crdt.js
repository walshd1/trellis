/* Trellis per-field clocks (CRDT step 1; docs/REFACTOR-PLAN.md section 5; CONTRACT.md "Per-field clocks"). Loaded after
 * js/sync.js and lib/hlc.js.
 *
 * A Store listener at Store.PRIO.CRDT (between the interceptors and storage) stamps each local record write: every top-
 * level field the write changed (op.fields, js/store.js: tasks and projects are recorded at load, so a loaded record's
 * first edit names only what it changed) gets the change set's HLC (lib/hlc.js) in rec._clk = {field: hlc, "@":
 * updatedAt}; "@" is set on every stamped write, so a copy whose updatedAt moved on without its clocks (an older client,
 * the server's REST API) is known to be stale (lib/sync-merge.js clkOf). The stamp is strictly greater than every clock the
 * record already carries (the clock receives them first), so a later local edit of a field always beats an earlier one,
 * wherever that came from; likewise a stamped write's updatedAt is moved 1 ms past the record's createdAt and previous "@"
 * when this device's clock is behind them (crdt-converge CC-10). Then the record is re-committed (Store.recommit), so the clocks are not taken for an edit and
 * storage (PERSIST, after this listener) writes the record with them.
 *
 * Never stamped: writes whose origin stack holds "remote" (sync apply), "load", "migrate" or "restore"; deletes (a purge
 * is a tombstone); settings (they keep settingsMeta); id, updatedAt, deletedAt, _clk and tracked time (tsd, timeSpent,
 * tsdAt: they merge on tsdAt) are never stamped fields (TrellisSyncMerge.CLOCK_SKIP).
 *
 * Switch: device meta "crdt" {clocks: false} turns stamping off on this device (default on). A device that does not stamp
 * leaves its edited copies stale, so they merge by the whole-record rule, exactly as before this step.
 *
 * Op log (CONTRACT.md "Op log"): every stamped change set is also appended to this device's op log, an ordered list of
 * entries keyed by the change set's HLC:
 *   {id: hlc, at: ms, node, ops: [{coll, id, kind: "put", set: {field: value}, unset: [field]}
 *                                | {coll, id, kind: "put", fields: [field], big: true}   (an entry over MAX_ENTRY_CHARS)
 *                                | {coll, id, kind: "delete", at: deletedAt}]}            (a local purge)
 * stored by the storage backend (TrellisStorage putOps / delOps / readOps: IndexedDB store "oplog", localStorage key
 * "trellis-oplog-v1", claude.ai db collection ws/oplog). Nothing reads it over the network yet: the snapshot sync stays the
 * transport, and the log is what a later delta protocol sends. A successful sync acknowledges it: syncNow takes mark()
 * after building its snapshot and compact(mark) drops every entry up to it once the sync succeeded. Bounded: at most
 * MAX_ENTRIES entries and MAX_CHARS characters of JSON; past that the oldest entries go and stats().truncatedBefore (device
 * meta "oplogTrunc") names the newest dropped HLC, so a delta sender knows it must fall back to a snapshot. Best effort:
 * a failed log write never fails a save; no backend (the sandbox's) means no logging. Entries reach storage in one
 * putOps FLUSH_MS (250 ms) after they were appended (and on pagehide), so a burst (an import) that the bounds drop at once
 * costs no storage writes.
 *
 *   TrellisCrdt.create({store, meta, now?, merge?, backend?}) → {listener(cs), install(), enabled(), setEnabled(on), node,
 *   clock, oplog} (Node tests build one per simulated device); in the page one instance is installed: TrellisCrdt.node,
 *   .enabled(), .setEnabled(on), .clock, .oplog = {read() → Promise<entry[]>, mark() → hlc | "", compact(mark) →
 *   Promise<number removed>, stats() → {entries, chars, truncatedBefore}}. */
"use strict";
const TrellisCrdt = (() => {
  const H = (typeof TrellisHLC === "object" && TrellisHLC) || require("../lib/hlc.js");
  const M = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../lib/sync-merge.js");
  const IDS = (typeof TrellisIds === "object" && TrellisIds) || require("./ids.js");
  const NO_STAMP = ["remote", "load", "migrate", "restore"];
  const REC = { tasks: true, projects: true, pages: true };
  const num = v => (typeof v === "number" && isFinite(v) ? v : 0);
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const MAX_ENTRIES = 1000, MAX_CHARS = 500000, MAX_ENTRY_CHARS = 64000, FLUSH_MS = 250;
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  /**
   * This device's op log (see the header). backend() → the storage backend (putOps / delOps / readOps) or null.
   * @param {{backend: () => any, meta: {get: Function, set: Function}}} o
   */
  function OpLog(o) {
    /** @type {any[]} */ let entries = []; let chars = 0; /** @type {Promise<void> | null} */ let loaded = null;
    /** Each entry's JSON length. @type {Map<string, number>} */ const sizes = new Map();
    /** Appended, not written yet (written FLUSH_MS later in one putOps; an entry dropped before that is never written). @type {Map<string, any>} */
    const pending = new Map(); let ft = null;
    const size = e => { try { return JSON.stringify(e).length; } catch (x) { return 0; } };
    const be = () => { try { const b = o.backend(); return b && b.putOps && b.delOps && b.readOps ? b : null; } catch (e) { return null; } };
    const call = (k, arg) => { const b = be(); if (!b) return; try { const r = b[k](arg); if (r && r.catch) r.catch(() => {}); } catch (e) { /* best effort */ } };
    const ok = e => !!e && typeof e === "object" && H.valid(e.id) && Array.isArray(e.ops);
    function flush() { clearTimeout(ft); ft = null; if (!pending.size) return; const list = [...pending.values()]; pending.clear(); call("putOps", list); }
    /** Forget entries (in memory, and in storage unless they were never written). @param {string[]} ids */
    function drop(ids) {
      const stored = ids.filter(id => !pending.delete(id)); ids.forEach(id => sizes.delete(id));
      if (stored.length) call("delOps", stored);
    }
    /** Drop the oldest entries past the bounds. */
    function cap() {
      const out = [];
      while (entries.length && (entries.length > MAX_ENTRIES || chars > MAX_CHARS)) { const e = entries.shift(); chars -= sizes.get(e.id) || 0; out.push(e.id); }
      if (out.length) {
        const last = out[out.length - 1]; if (last > (o.meta.get("oplogTrunc", "") || "")) o.meta.set("oplogTrunc", last);
        drop(out);
      }
    }
    /** Merge in what the backend holds (once). */
    function load() {
      if (loaded) return loaded;
      const b = be(); if (!b) return Promise.resolve(); // not ready yet (or the sandbox): try again next time
      loaded = Promise.resolve().then(() => b.readOps()).then(list => {
        const have = new Set(entries.map(e => e.id));
        (Array.isArray(list) ? list : []).forEach(e => { if (ok(e) && !have.has(e.id)) { const n = size(e); entries.push(e); sizes.set(e.id, n); chars += n; } });
        entries.sort(byId); cap();
      }, () => { /* unreadable: this session's entries only */ });
      return loaded;
    }
    /** Append one entry (its id must be greater than every earlier one: an HLC from this device's clock). */
    function append(e) {
      if (!be()) return false;
      let n = size(e);
      if (n > MAX_ENTRY_CHARS) { e = Object.assign({}, e, { ops: e.ops.map(x => (x.kind === "put" ? { coll: x.coll, id: x.id, kind: "put", fields: Object.keys(x.set || {}).concat(x.unset || []), big: true } : x)) }); n = size(e); }
      entries.push(e); sizes.set(e.id, n); chars += n; pending.set(e.id, e);
      if (!ft) ft = setTimeout(flush, FLUSH_MS);
      cap();
      return true;
    }
    return {
      append, load, flush,
      /** Every entry, oldest first (copies). */
      read: () => load().then(() => entries.map(clone)),
      /** The newest entry's HLC ("" when empty): what a sync about to upload covers. */
      mark: () => (entries.length ? entries[entries.length - 1].id : ""),
      /** Drop every entry up to and including mark (acknowledged by a successful sync). Resolves the number removed. */
      compact(mark) {
        if (!H.valid(mark)) return Promise.resolve(0);
        return load().then(() => {
          const gone = entries.filter(e => e.id <= mark); if (!gone.length) return 0;
          entries = entries.filter(e => e.id > mark); gone.forEach(e => { chars -= sizes.get(e.id) || 0; });
          drop(gone.map(e => e.id)); return gone.length;
        });
      },
      stats: () => ({ entries: entries.length, chars, truncatedBefore: o.meta.get("oplogTrunc", "") || "" }),
      MAX_ENTRIES, MAX_CHARS, MAX_ENTRY_CHARS,
    };
  }

  /**
   * @param {{store: any, meta: {get: Function, set: Function}, now?: () => number, merge?: any, backend?: () => any}} o
   */
  function create(o) {
    const store = o.store, meta = o.meta; const wall = o.now || (() => Date.now());
    const SKIP = (o.merge || M).CLOCK_SKIP, CF = (o.merge && o.merge.CF) || M.CF;
    const node = H.deviceNode(meta);
    const clock = H.create({ node, now: wall, last: meta.get("hlcLast", "") });
    let saveT = null;
    const saveLast = () => {
      if (saveT) return;
      saveT = setTimeout(() => { saveT = null; meta.set("hlcLast", clock.last()); }, 1000);
    };
    const enabled = () => { const c = meta.get("crdt", null); return !(c && c.clocks === false); };
    const setEnabled = on => { meta.set("crdt", Object.assign({}, meta.get("crdt", {}) || {}, { clocks: !!on })); return !!on; };
    const oplog = OpLog({ backend: o.backend || (() => null), meta });
    /** The fields of op to stamp (null: not a stampable write). */
    function stampable(op, origins) {
      if (op.kind !== "put" || !REC[op.coll] || !op.rec || typeof op.rec !== "object" || op.id == null) return null;
      if ((op.origins || origins).some(x => NO_STAMP.includes(x))) return null;
      return (op.fields || []).filter(k => !SKIP[k]);
    }
    /** A local purge (logged, never stamped). */
    const localDelete = (op, origins) => op.kind === "delete" && REC[op.coll] && op.id != null && !(op.origins || origins).some(x => NO_STAMP.includes(x));
    /** Stamp one change set's local record writes and log them; returns [{op, fields, hlc}] for what was stamped. */
    function listener(cs) {
      if (!enabled()) return [];
      const todo = [], dels = [];
      cs.ops.forEach(op => { const fs = stampable(op, cs.origins); if (fs) todo.push({ op, fields: fs }); else if (localDelete(op, cs.origins)) dels.push(op); });
      if (!todo.length && !dels.length) return [];
      // a new HLC only when a field changed or a record was purged (a time-tracking tick changes neither: "@" only)
      const ticks = dels.length > 0 || todo.some(x => x.fields.length > 0);
      const now = wall();
      if (ticks) todo.forEach(({ op }) => { const c = op.rec._clk; if (plain(c)) Object.keys(c).forEach(k => { if (k !== "@") CF.clocksIn(c[k]).forEach(h => clock.recv(h, now)); }); });
      const hlc = ticks ? clock.tick(now) : "";
      const logged = [];
      todo.forEach(x => {
        const r = x.op.rec; let at = num(r.updatedAt);
        // nothing to write: no field changed and "@" is current, or the record has no clocks at all (it stays without:
        // a clockless copy merges by the whole-record rule, so a save that changed nothing adds no "@"-only map)
        if (!x.fields.length && (!plain(r._clk) || r._clk["@"] === at)) return;
        // a write is later than the version it changes: when this device's clock is behind the record's createdAt or its
        // last stamped write ("@"), updatedAt moves 1 ms past them. Else the whole-record rule (an older client, a copy
        // without clocks) could prefer the version this one was made from, and with the delete window's unchanged-copy
        // rule three copies went round in a circle (crdt-converge CC-10)
        const floor = Math.max(num(r.createdAt), plain(r._clk) ? num(r._clk["@"]) : 0);
        if (at <= floor) { r.updatedAt = floor + 1; at = floor + 1; }
        const clk = plain(r._clk) ? Object.assign({}, r._clk) : {};
        x.fields.forEach(k => { clk[k] = hlc; });
        // CRDT step 2: nested arrays per item (ids for id-less items, item clocks, tombstones, order clock, digest)
        if (x.fields.some(k => CF.kindOf(x.op.coll, k))) {
          let prev = null; try { prev = x.op.prev ? JSON.parse(x.op.prev) : null; } catch (e) { prev = null; }
          x.fields.forEach(k => { if (CF.kindOf(x.op.coll, k)) CF.stamp(x.op.coll, k, prev ? prev[k] : undefined, r, clk, hlc, { newId: IDS.newId, now }); });
          CF.fit(clk);
        }
        clk["@"] = at;
        r._clk = clk; x.hlc = hlc;
        store.recommit(x.op.coll, r);
        if (x.fields.length) {
          /** @type {Record<string, any>} */ const set = {}; /** @type {string[]} */ const unset = [];
          x.fields.forEach(k => { if (Object.prototype.hasOwnProperty.call(r, k) && r[k] !== undefined) set[k] = clone(r[k]); else unset.push(k); });
          logged.push(unset.length ? { coll: x.op.coll, id: x.op.id, kind: "put", set, unset } : { coll: x.op.coll, id: x.op.id, kind: "put", set });
        }
      });
      dels.forEach(op => logged.push({ coll: op.coll, id: op.id, kind: "delete", at: num(op.rec && op.rec.deletedAt) || cs.at }));
      if (logged.length) { try { oplog.append({ id: hlc, at: cs.at, node, ops: logged }); } catch (e) { /* best effort */ } }
      if (ticks) saveLast();
      return todo;
    }
    let off = null;
    const install = () => { if (!off) off = store.on("change", listener, store.PRIO.CRDT); return off; };
    return { listener, install, enabled, setEnabled, node, clock, oplog, NO_STAMP };
  }

  /* the page: one instance on the app's Store and device meta */
  let inst = null;
  if (typeof window === "object" && typeof Store === "object" && typeof TrellisStorage === "object") {
    // the backend core.js writes to (`store`; the sandbox swaps in one without an op log, so nothing is logged there)
    inst = create({ store: Store, meta: TrellisStorage.meta, backend: () => (typeof store === "object" && store ? store : null) });
    inst.install();
    window.addEventListener("pagehide", () => inst.oplog.flush());
  }
  const noLog = { read: () => Promise.resolve([]), mark: () => "", compact: () => Promise.resolve(0), flush: () => {}, stats: () => ({ entries: 0, chars: 0, truncatedBefore: "" }) };
  return {
    create, OpLog, NO_STAMP,
    get oplog() { return inst ? inst.oplog : noLog; },
    get node() { return inst ? inst.node : null; },
    get clock() { return inst ? inst.clock : null; },
    enabled: () => !!inst && inst.enabled(),
    setEnabled: on => (inst ? inst.setEnabled(on) : false),
  };
})();
if (typeof module === "object" && module) module.exports = TrellisCrdt;
