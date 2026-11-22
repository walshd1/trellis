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
 * Op log (CONTRACT.md "Op log"): every local record write (stamped or not: a time-tracking tick changes the record too),
 * local purge and settings write is also appended to this device's op log, an ordered list of entries keyed by an HLC of
 * this device, each with this device's node id and its own sequence number (device meta "oplogSeq": 1, 2, 3 …):
 *   {id: hlc, at: ms, node, seq, ops: [op]}
 *   op = lib/sync-delta.js opFor: {coll, id, kind: "patch", b, h, p} (the fields, items, blocks and clock entries the write
 *        changed, from the version b to the version h) | {coll, id, kind: "rec", b, h, rec} (a new record, or a patch that
 *        would not be smaller) | {coll, id, kind: "purge", at} | {coll, id, kind: "full"} (an entry over MAX_ENTRY_CHARS
 *        keeps no content: the sender sends the record) | {coll: "settings", kind: "keys", keys} (settings keys written;
 *        their values and stamps travel with the push, CONTRACT.md "Delta sync")
 * stored by the storage backend (TrellisStorage putOps / delOps / readOps: IndexedDB store "oplog", localStorage key
 * "trellis-oplog-v1", claude.ai db collection ws/oplog). The delta sync (js/sync-delta.js) sends the entries the server has
 * not acknowledged and compacts the log once it has; a snapshot sync compacts it too (syncNow takes mark() after building
 * its snapshot and compact(mark) drops every entry up to it once the sync succeeded). Bounded: at most MAX_ENTRIES entries
 * and MAX_CHARS characters of JSON; past that the oldest entries go and stats().truncatedBefore (device meta "oplogTrunc")
 * names the newest dropped HLC, so the delta sender knows it must fall back to a snapshot. Record writes the log cannot
 * describe (a migration's or a restore's, any record write while clocks are off) set device meta "deltaSnap", so the next
 * delta sync is a snapshot exchange. Best effort: a failed log write never fails a save; no backend (the sandbox's) means
 * no logging. Entries reach storage in one putOps FLUSH_MS (250 ms) after they were appended (and on pagehide), so a burst
 * (an import) that the bounds drop at once costs no storage writes.
 *
 * Shared spaces (CONTRACT.md "Shared spaces", js/spaces.js): a record of a space workspace is stamped and logged with that
 * space's own HLC node and clock (device meta "ws:<id>:hlcNode", registered with the space at join, so node ids are
 * unlinkable across spaces and the space server can bind them to the member) and its own sequence (device meta
 * "ws:<id>:oplogSeq"); its entries carry `ws: <id>` ({id, at, node, seq, ws, ops}). One change set touching several spaces
 * logs one entry per space. Truncation and deltaSnap are per space too ("ws:<id>:oplogTrunc", "ws:<id>:deltaSnap"), and
 * mark(ws) / compact(mark, ws) only see entries of that space (no ws: the personal entries, those without `ws`), so a
 * personal sync never acknowledges (drops) a space's entries or the other way round. spaceOf(coll, rec, prevJSON) → the
 * space workspace id of a record (prevJSON: a purge's record as it was) or null (set by js/spaces.js; none: every entry is personal, exactly as before).
 *
 *   TrellisCrdt.create({store, meta, now?, merge?, backend?, spaceOf?}) → {listener(cs), install(), enabled(), setEnabled(on),
 *   node, clock, oplog, setSpaceOf(fn), wsNode(ws), forgetWs(ws)} (Node tests build one per simulated device); in the page one
 *   instance is installed: TrellisCrdt.node, .enabled(), .setEnabled(on), .clock, .setSpaceOf(fn), .wsNode(ws), .forgetWs(ws),
 *   .oplog = {read() →
 *   Promise<entry[]>, mark(ws?) → hlc | "", compact(mark, ws?) → Promise<number removed>, stats(ws?) → {entries, chars,
 *   truncatedBefore}}. */
"use strict";
const TrellisCrdt = (() => {
  const H = (typeof TrellisHLC === "object" && TrellisHLC) || require("../lib/hlc.js");
  const M = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../lib/sync-merge.js");
  const IDS = (typeof TrellisIds === "object" && TrellisIds) || require("./ids.js");
  const D = (typeof TrellisSyncDelta === "object" && TrellisSyncDelta) || require("../lib/sync-delta.js");
  const NO_STAMP = ["remote", "load", "migrate", "restore"];
  /** Origins of local record changes the op log cannot describe: the next delta sync must exchange snapshots. */
  const NEEDS_SNAP = ["migrate", "restore"];
  const REC = { tasks: true, projects: true, pages: true };
  const num = v => (typeof v === "number" && isFinite(v) ? v : 0);
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const MAX_ENTRIES = 1000, MAX_CHARS = 500000, MAX_ENTRY_CHARS = 64000, FLUSH_MS = 250;
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  /** Device meta key k of a space workspace ws ("ws:<id>:k"), or k itself for the personal library (no ws). */
  const wsKey = (ws, k) => (ws ? "ws:" + ws + ":" + k : k);
  /** Whether entry e belongs to ws (none: the personal entries, those without `ws`). */
  const inWs = (e, ws) => (e.ws || "") === (ws || "");

  /**
   * This device's op log (see the header). backend() → the storage backend (putOps / delOps / readOps) or null.
   * @param {{backend: () => any, meta: {get: Function, set: Function}}} o
   */
  function OpLog(o) {
    /** @type {any[]} */ let entries = []; let chars = 0; /** @type {Promise<void> | null} */ let loaded = null;
    /** Each entry's JSON length. @type {Map<string, number>} */ const sizes = new Map();
    /** Appended, not written yet (written FLUSH_MS later in one putOps; an entry dropped before that is never written). @type {Map<string, any>} */
    const pending = new Map(); let ft = null;
    const maxEntries = o.maxEntries > 0 ? o.maxEntries : MAX_ENTRIES; // tests shrink the bound (crdt-converge CC-16)
    /* Channel cursors (CONTRACT.md "Op log", "Peer sync"): with more than one sync channel on (the server's delta exchange,
       direct sync between devices), each channel registers hold(name, fn): fn() → the highest personal-entry sequence
       number that channel has taken in (sealed or acknowledged), or null when it constrains nothing. compact() then keeps
       every personal entry past the slowest channel's number, whoever asks, so one channel's acknowledgement never drops
       what another still has to send. The bound (maxEntries) still applies: a channel that falls that far behind finds a
       gap in the sequence numbers and falls back (server: the snapshot exchange; direct: it republishes every record).
       No holder (the default): compact() is exactly as before. */
    /** @type {Map<string, () => any>} */ const holders = new Map();
    const held = () => { let m = Infinity; holders.forEach(fn => { let v = null; try { v = fn(); } catch (e) { v = null; } if (typeof v === "number" && v >= 0 && v < m) m = v; }); return m; };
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
      while (entries.length && (entries.length > maxEntries || chars > MAX_CHARS)) { const e = entries.shift(); chars -= sizes.get(e.id) || 0; out.push(e); }
      if (out.length) {
        // the newest dropped entry per space ("oplogTrunc" for personal entries, "ws:<id>:oplogTrunc" for a space's)
        const last = new Map(); out.forEach(e => { const k = wsKey(e.ws, "oplogTrunc"); if (!last.has(k) || e.id > last.get(k)) last.set(k, e.id); });
        last.forEach((id, k) => { if (id > (o.meta.get(k, "") || "")) o.meta.set(k, id); });
        drop(out.map(e => e.id));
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
      if (n > MAX_ENTRY_CHARS) { e = Object.assign({}, e, { ops: e.ops.map(x => (x.kind === "patch" || x.kind === "rec" ? { coll: x.coll, id: x.id, kind: "full" } : x)) }); n = size(e); }
      entries.push(e); sizes.set(e.id, n); chars += n; pending.set(e.id, e);
      if (!ft) ft = setTimeout(flush, FLUSH_MS);
      cap();
      return true;
    }
    return {
      append, load, flush, ready: () => !!be(),
      /** Every entry, oldest first (copies). */
      read: () => load().then(() => entries.map(clone)),
      /** The newest entry's HLC ("" when empty) of ws (none: the personal entries): what a sync about to upload covers. */
      mark(ws) { for (let i = entries.length - 1; i >= 0; i--) if (inWs(entries[i], ws)) return entries[i].id; return ""; },
      /** Drop every entry of ws (none: the personal entries) up to and including mark (acknowledged by a successful sync).
          Resolves the number removed. */
      compact(mark, ws) {
        if (!H.valid(mark)) return Promise.resolve(0);
        return load().then(() => {
          const keep = ws ? Infinity : held(); // personal entries some channel has not taken in yet stay
          const hit = e => e.id <= mark && inWs(e, ws) && !(Number(e.seq) > keep);
          const gone = entries.filter(hit); if (!gone.length) return 0;
          entries = entries.filter(e => !hit(e)); gone.forEach(e => { chars -= sizes.get(e.id) || 0; });
          drop(gone.map(e => e.id)); return gone.length;
        });
      },
      stats: ws => ({ entries: entries.length, chars, truncatedBefore: o.meta.get(wsKey(ws, "oplogTrunc"), "") || "" }),
      /** Register (fn) or drop (fn null) channel `name`'s cursor (see holders above). */
      hold(name, fn) { if (fn instanceof Function) holders.set(String(name), fn); else holders.delete(String(name)); },
      holders: () => [...holders.keys()],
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
    /** spaceOf(coll, rec, prevJSON) → the space workspace a record belongs to, or null (js/spaces.js). */
    let spaceOf = o.spaceOf || null;
    /** A space's own HLC node (device meta "ws:<id>:hlcNode": made at join, registered with the space). */
    function wsNode(ws) {
      let n = meta.get(wsKey(ws, "hlcNode"), "");
      if (!(typeof n === "string" && /^[0-9a-z]{1,16}$/.test(n))) { n = H.newNode(); meta.set(wsKey(ws, "hlcNode"), n); }
      return n;
    }
    /** ws ("" = personal) → {node, clock} */
    const clocks = new Map([["", { node, clock }]]);
    function clockOf(ws) {
      let c = clocks.get(ws || "");
      if (!c) { const n = wsNode(ws); c = { node: n, clock: H.create({ node: n, now: wall, last: meta.get(wsKey(ws, "hlcLast"), "") }) }; clocks.set(ws, c); }
      return c;
    }
    let saveT = null; const dirtyClocks = new Set();
    const saveLast = ws => {
      dirtyClocks.add(ws || "");
      if (saveT) return;
      saveT = setTimeout(() => { saveT = null; dirtyClocks.forEach(w => { const c = clocks.get(w); if (c) meta.set(wsKey(w, "hlcLast"), c.clock.last()); }); dirtyClocks.clear(); }, 1000);
    };
    const enabled = () => { const c = meta.get("crdt", null); return !(c && c.clocks === false); };
    const setEnabled = on => { meta.set("crdt", Object.assign({}, meta.get("crdt", {}) || {}, { clocks: !!on })); return !!on; };
    const oplog = OpLog({ backend: o.backend || (() => null), meta, maxEntries: o.maxEntries });
    /** The space workspace of op's record ("" = personal). */
    const wsOfOp = op => { if (!spaceOf || op.coll === "settings") return ""; try { return spaceOf(op.coll, op.rec, op.kind === "delete" ? op.prev : undefined) || ""; } catch (e) { return ""; } };
    /** The fields of op to stamp (null: not a stampable write). */
    function stampable(op, origins) {
      if (op.kind !== "put" || !REC[op.coll] || !op.rec || typeof op.rec !== "object" || op.id == null) return null;
      if ((op.origins || origins).some(x => NO_STAMP.includes(x))) return null;
      return (op.fields || []).filter(k => !SKIP[k]);
    }
    const from = (op, origins, list) => (op.origins || origins).some(x => list.includes(x));
    /** A local purge (logged, never stamped). */
    const localDelete = (op, origins) => op.kind === "delete" && REC[op.coll] && op.id != null && !from(op, origins, NO_STAMP);
    /** A record write (or a replaced collection) the op log cannot describe: a migration's or a restore's. */
    const undescribed = (op, origins) => REC[op.coll] && (op.kind === "put" || op.kind === "delete" || op.kind === "replace") && from(op, origins, NEEDS_SNAP);
    /** Settings keys a local write changed (their values travel with the next delta push; js/sync-delta.js). */
    const settingsKeys = (op, origins) => (op.coll === "settings" && op.kind === "put" && !from(op, origins, NO_STAMP) ? op.keys || [] : []);
    const needSnap = ws => {
      try {
        const k = wsKey(ws, "deltaSnap"); if (!meta.get(k, false)) meta.set(k, true);
        if (!ws) meta.set("deltaSnapGen", num(meta.get("deltaSnapGen", 0)) + 1); // per channel: js/peer-sync.js republishes everything when it moved
      } catch (e) { /* best effort */ }
    };
    /** The next entry's sequence number (device meta "oplogSeq"; a space's: "ws:<id>:oplogSeq"). */
    const nextSeq = ws => { const k = wsKey(ws, "oplogSeq"); const s = Math.max(0, Math.floor(num(meta.get(k, 0)))) + 1; meta.set(k, s); return s; };
    /** The spaces this device stamped for in this session (a replaced collection may touch any of them). */
    const spaceIds = () => [...clocks.keys()].filter(Boolean);
    /** Stamp one change set's local record writes and log them; returns [{op, fields, hlc}] for what was stamped. */
    function listener(cs) {
      if (!enabled()) {
        // clocks off: nothing is stamped or logged, so the delta sync cannot describe these writes
        cs.ops.forEach(op => { if (REC[op.coll] && op.kind !== "replace" && !from(op, cs.origins, NO_STAMP)) needSnap(wsOfOp(op)); });
        return [];
      }
      /** ws ("" = personal) → {todo, dels, keys}, in the order the change set first names them */
      const groups = new Map(); const g = ws => { let x = groups.get(ws); if (!x) groups.set(ws, (x = { todo: [], dels: [], keys: [] })); return x; };
      cs.ops.forEach(op => {
        const fs = stampable(op, cs.origins);
        if (fs) g(wsOfOp(op)).todo.push({ op, fields: fs });
        else if (localDelete(op, cs.origins)) g(wsOfOp(op)).dels.push(op);
        else if (undescribed(op, cs.origins)) { if (op.kind === "replace") { needSnap(""); spaceIds().forEach(needSnap); } else needSnap(wsOfOp(op)); }
        else { const ks = settingsKeys(op, cs.origins); if (ks.length) { const x = g(""); x.keys = x.keys.concat(ks); } } // settings belong to the personal library
      });
      const out = [];
      groups.forEach((x, ws) => { out.push(...run(ws, x.todo, x.dels, x.keys, cs)); });
      return out;
    }
    /** One space's (or the personal library's) part of a change set: stamped with its clock, logged as one entry. */
    function run(ws, todo, dels, keys, cs) {
      if (!todo.length && !dels.length && !keys.length) return [];
      const { node: nd, clock: ck } = clockOf(ws);
      // a new HLC only when a field changed or a record was purged (a time-tracking tick changes neither: "@" only)
      const ticks = dels.length > 0 || todo.some(x => x.fields.length > 0);
      const now = wall();
      if (ticks) todo.forEach(({ op }) => { const c = op.rec._clk; if (plain(c)) Object.keys(c).forEach(k => { if (k !== "@") CF.clocksIn(c[k]).forEach(h => ck.recv(h, now)); }); });
      const hlc = ticks ? ck.tick(now) : "";
      const logged = [];
      todo.forEach(x => {
        const r = x.op.rec; let at = num(r.updatedAt);
        // nothing to stamp: no field changed and "@" is current, or the record has no clocks at all (it stays without: a
        // clockless copy merges by the whole-record rule, so a save that changed nothing adds no "@"-only map)
        const stamp = x.fields.length > 0 || (plain(r._clk) && r._clk["@"] !== at);
        if (stamp) {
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
            CF.fit(clk, x.op.coll);
          }
          clk["@"] = at;
          r._clk = clk; x.hlc = hlc;
          store.recommit(x.op.coll, r);
        }
        // the log: the write as a patch from the record's committed JSON before it (lib/sync-delta.js), stamped or not
        if (oplog.ready()) { try { const lop = D.opFor(x.op.coll, String(x.op.id), x.op.prev, r); if (lop) logged.push(lop); } catch (e) { needSnap(ws); } }
      });
      dels.forEach(op => logged.push({ coll: op.coll, id: String(op.id), kind: "purge", at: num(op.rec && op.rec.deletedAt) || cs.at }));
      if (keys.length) logged.push({ coll: "settings", kind: "keys", keys: [...new Set(keys)] });
      if (logged.length && oplog.ready()) { try { oplog.append(Object.assign({ id: hlc || ck.tick(now), at: cs.at, node: nd, seq: nextSeq(ws) }, ws ? { ws } : {}, { ops: logged })); } catch (e) { /* best effort */ } }
      if (ticks) saveLast(ws);
      return todo;
    }
    let off = null;
    const install = () => { if (!off) off = store.on("change", listener, store.PRIO.CRDT); return off; };
    const setSpaceOf = fn => { spaceOf = fn || null; };
    /** Forget a space's clock (its node was replaced: js/spaces.js, joining again after a removal). */
    const forgetWs = ws => { if (ws) clocks.delete(ws); };
    return { listener, install, enabled, setEnabled, node, clock, oplog, NO_STAMP, setSpaceOf, wsNode, forgetWs };
  }

  /* the page: one instance on the app's Store and device meta */
  let inst = null;
  if (typeof window === "object" && typeof Store === "object" && typeof TrellisStorage === "object") {
    // the backend core.js writes to (`store`; the sandbox swaps in one without an op log, so nothing is logged there)
    inst = create({ store: Store, meta: TrellisStorage.meta, backend: () => (typeof store === "object" && store ? store : null) });
    inst.install();
    window.addEventListener("pagehide", () => inst.oplog.flush());
  }
  const noLog = { ready: () => false, read: () => Promise.resolve([]), mark: () => "", compact: () => Promise.resolve(0), flush: () => {}, stats: () => ({ entries: 0, chars: 0, truncatedBefore: "" }), hold: () => {}, holders: () => [] };
  return {
    create, OpLog, NO_STAMP,
    get oplog() { return inst ? inst.oplog : noLog; },
    get node() { return inst ? inst.node : null; },
    get clock() { return inst ? inst.clock : null; },
    enabled: () => !!inst && inst.enabled(),
    setEnabled: on => (inst ? inst.setEnabled(on) : false),
    setSpaceOf: fn => { if (inst) inst.setSpaceOf(fn); },
    wsNode: ws => (inst ? inst.wsNode(ws) : null),
    forgetWs: ws => { if (inst) inst.forgetWs(ws); },
  };
})();
if (typeof module === "object" && module) module.exports = TrellisCrdt;
