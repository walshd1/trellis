/* Trellis per-field clocks and op log (CRDT step 1). Notes: CONTRACT.md "Module notes kept out of start-up files".
 * Loads at start-up (index.html; TrellisCrdt; Node: module.exports). Tests: test/crdt.test.js, test/crdt-fields.test.js, test/crdt-converge.test.js, test/oplog.test.js, test/crdt-sync.smoke.js, test/delta-sync.smoke.js. */
"use strict";
/** @typedef {{id: string, at?: number, node?: string, seq?: number, ws?: string, ops: any[]}} OpEntry one op log entry (CONTRACT.md "Op log") */
/** @typedef {{get(k: string, d?: any): any, set(k: string, v: any): void}} DeviceMeta TrellisStorage.meta */
/** @typedef {{op: StoreOp, fields: string[], trash?: boolean, hlc?: string}} Stamped */
const TrellisCrdt = (() => {
  const H = (typeof TrellisHLC === "object" && TrellisHLC) || require("../../lib/hlc.js");
  const M = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js");
  const IDS = (typeof TrellisIds === "object" && TrellisIds) || require("../core/ids.js");
  const D = (typeof TrellisSyncDelta === "object" && TrellisSyncDelta) || require("../../lib/sync-delta.js");
  const NO_STAMP = ["remote", "load", "migrate", "restore"];
  /** Origins of local record changes the op log cannot describe: the next delta sync must exchange snapshots. */
  const NEEDS_SNAP = ["migrate", "restore"];
  /** @type {Record<string, boolean>} */
  const REC = { tasks: true, projects: true, pages: true };
  /** @param {unknown} v */
  const num = v => (typeof v === "number" && isFinite(v) ? v : 0);
  /** @param {unknown} o @returns {o is Record<string, any>} */
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  /** @param {unknown} v */
  const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const MAX_ENTRIES = 1000, MAX_CHARS = 500000, MAX_ENTRY_CHARS = 64000, FLUSH_MS = 250;
  /** @param {{id: string}} a @param {{id: string}} b */
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  /** Device meta key k of a space workspace ws ("ws:<id>:k"), or k itself for the personal library (no ws). @param {string | null | undefined} ws @param {string} k */
  const wsKey = (ws, k) => (ws ? "ws:" + ws + ":" + k : k);
  /** Whether entry e belongs to ws (none: the personal entries, those without `ws`). @param {OpEntry} e @param {string | null | undefined} ws */
  const inWs = (e, ws) => (e.ws || "") === (ws || "");

  /**
   * This device's op log (see the header). backend() → the storage backend (putOps / delOps / readOps) or null.
   * @param {{backend: () => any, meta: DeviceMeta, maxEntries?: any}} o
   */
  function OpLog(o) {
    /** @type {any[]} */ let entries = []; let chars = 0; let /** @type {Promise<void> | null} */ loaded = null;
    /** Each entry's JSON length. @type {Map<string, number>} */ const sizes = new Map();
    /** Appended, not written yet (written FLUSH_MS later in one putOps; an entry dropped before that is never written). @type {Map<string, any>} */
    const pending = new Map(); let /** @type {any} timer id or null */ ft = null;
    const maxEntries = o.maxEntries > 0 ? o.maxEntries : MAX_ENTRIES; // tests shrink the bound (crdt-converge CC-16)
    /* Channel cursors (CONTRACT.md "Op log", "Peer sync"): with more than one sync channel on (the server's delta exchange,
       direct sync between devices), each channel registers hold(name, fn): fn() → the highest personal-entry sequence
       number that channel has taken in (sealed or acknowledged), or null when it constrains nothing. compact() then keeps
       every personal entry past the slowest channel's number, whoever asks, so one channel's acknowledgement never drops
       what another still has to send. The bound (maxEntries) still applies: a channel that falls that far behind finds a
       gap in the sequence numbers and falls back (server: the snapshot exchange; direct: it republishes every record).
       No holder (the default): compact() is exactly as before. */
    /** @type {Map<string, () => any>} */ const holders = new Map();
    /** @returns {number} */
    const held = () => { let m = Infinity; holders.forEach(fn => { let v = null; try { v = fn(); } catch (e) { v = null; } if (typeof v === "number" && v >= 0 && v < m) m = v; }); return m; };
    /** @param {unknown} e */
    const size = e => { try { return JSON.stringify(e).length; } catch (x) { return 0; } };
    const be = () => { try { const b = o.backend(); return b && b.putOps && b.delOps && b.readOps ? b : null; } catch (e) { return null; } };
    /** @param {"putOps" | "delOps"} k @param {unknown} arg */
    const call = (k, arg) => { const b = be(); if (!b) return; try { const r = b[k](arg); if (r && r.catch) r.catch(() => {}); } catch (e) { /* best effort */ } };
    /** @param {any} e @returns {e is OpEntry} */
    const ok = e => !!e && typeof e === "object" && H.valid(e.id) && Array.isArray(e.ops);
    function flush() { clearTimeout(ft); ft = null; if (!pending.size) return; const list = [...pending.values()]; pending.clear(); call("putOps", list); }
    /** Forget entries (in memory, and in storage unless they were never written). @param {string[]} ids */
    function drop(ids) {
      const stored = ids.filter(id => !pending.delete(id)); ids.forEach(id => sizes.delete(id));
      if (stored.length) call("delOps", stored);
    }
    /** Drop the oldest entries past the bounds. */
    function cap() {
      /** @type {any[]} */
      const out = [];
      while (entries.length && (entries.length > maxEntries || chars > MAX_CHARS)) { const e = entries.shift(); chars -= sizes.get(e.id) || 0; out.push(e); }
      if (out.length) {
        // the newest dropped entry per space ("oplogTrunc" for personal entries, "ws:<id>:oplogTrunc" for a space's)
        /** @type {Map<string, any>} */
        const last = new Map(); out.forEach(e => { const k = wsKey(e.ws, "oplogTrunc"); if (!last.has(k) || e.id > last.get(k)) last.set(k, e.id); });
        last.forEach((id, k) => { if (id > (o.meta.get(k, "") || "")) o.meta.set(k, id); });
        drop(out.map(e => e.id));
      }
    }
    /** Merge in what the backend holds (once). @returns {Promise<void>} */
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
    /** Append one entry (its id must be greater than every earlier one: an HLC from this device's clock). @param {OpEntry} e */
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
      /** @param {string} [ws] */
      mark(ws) { for (let i = entries.length - 1; i >= 0; i--) if (inWs(entries[i], ws)) return entries[i].id; return ""; },
      /** Drop every entry of ws (none: the personal entries) up to and including mark (acknowledged by a successful sync).
          Resolves the number removed. @param {string} mark @param {string} [ws] */
      compact(mark, ws) {
        if (!H.valid(mark)) return Promise.resolve(0);
        return load().then(() => {
          const keep = ws ? Infinity : held(); // personal entries some channel has not taken in yet stay
          /** @param {OpEntry} e */
          const hit = e => e.id <= mark && inWs(e, ws) && !(Number(e.seq) > keep);
          const gone = entries.filter(hit); if (!gone.length) return 0;
          entries = entries.filter(e => !hit(e)); gone.forEach(e => { chars -= sizes.get(e.id) || 0; });
          drop(gone.map(e => e.id)); return gone.length;
        });
      },
      stats: /** @param {string} [ws] */ ws => ({ entries: entries.length, chars, truncatedBefore: o.meta.get(wsKey(ws, "oplogTrunc"), "") || "" }),
      /** Register (fn) or drop (fn null) channel `name`'s cursor (see holders above). */
      /** @param {string} name @param {(() => unknown) | null} fn */
      hold(name, fn) { if (fn instanceof Function) holders.set(String(name), fn); else holders.delete(String(name)); },
      holders: () => [...holders.keys()],
      MAX_ENTRIES, MAX_CHARS, MAX_ENTRY_CHARS,
    };
  }

  /**
   * @param {{store: any, meta: DeviceMeta, now?: () => number, merge?: typeof TrellisSyncMerge, backend?: () => any, maxEntries?: any, spaceOf?: SpaceOf | null}} o
   */
  function create(o) {
    const store = o.store, meta = o.meta; const wall = o.now || (() => Date.now());
    const /** @type {Record<string, unknown>} */ SKIP = (o.merge || M).CLOCK_SKIP, /** @type {any} lib/crdt-fields.js (two declared copies of its type: page global and require) */ CF = (o.merge && o.merge.CF) || M.CF;
    /** @type {Record<string, boolean>} */ const TRASH = {}; ((o.merge || M).TRASH_FIELDS || M.TRASH_FIELDS).forEach((/** @type {string} */ k) => { TRASH[k] = true; });
    const node = H.deviceNode(meta);
    const clock = H.create({ node, now: wall, last: meta.get("hlcLast", ""), floor: meta.get("hlcFloor", "") });
    /** spaceOf(coll, rec, prevJSON) → the space workspace a record belongs to, or null (js/spaces/spaces.js). */
    let spaceOf = o.spaceOf || null;
    /** A space's own HLC node (device meta "ws:<id>:hlcNode": made at join, registered with the space). */
    /** @param {string} ws @returns {string} */
    function wsNode(ws) {
      let n = meta.get(wsKey(ws, "hlcNode"), "");
      if (!(typeof n === "string" && /^[0-9a-z]{1,16}$/.test(n))) { n = H.newNode(); meta.set(wsKey(ws, "hlcNode"), n); }
      return n;
    }
    /** ws ("" = personal) → {node, clock} */
    const clocks = new Map([["", { node, clock }]]);
    /** @param {string} ws */
    function clockOf(ws) {
      let c = clocks.get(ws || "");
      if (!c) { const n = wsNode(ws); c = { node: n, clock: H.create({ node: n, now: wall, last: meta.get(wsKey(ws, "hlcLast"), ""), floor: meta.get(wsKey(ws, "hlcFloor"), "") }) }; clocks.set(ws, c); }
      return c;
    }
    let /** @type {ReturnType<typeof setTimeout> | null} */ saveT = null; /** @type {Set<string>} */ const dirtyClocks = new Set();
    /** @param {string} [ws] */
    const saveLast = ws => {
      dirtyClocks.add(ws || "");
      if (saveT) return;
      saveT = setTimeout(() => { saveT = null; dirtyClocks.forEach(w => { const c = clocks.get(w); if (c) meta.set(wsKey(w, "hlcLast"), c.clock.last()); }); dirtyClocks.clear(); }, 1000);
    };
    const enabled = () => { const c = meta.get("crdt", null); return !(c && c.clocks === false); };
    /** @param {unknown} on */
    const setEnabled = on => { meta.set("crdt", Object.assign({}, meta.get("crdt", {}) || {}, { clocks: !!on })); return !!on; };
    const oplog = OpLog({ backend: o.backend || (() => null), meta, maxEntries: o.maxEntries });
    /** The space workspace of op's record ("" = personal). */
    /** @param {StoreOp} op @returns {string} */
    const wsOfOp = op => { if (!spaceOf || op.coll === "settings") return ""; try { return spaceOf(op.coll, op.rec, op.kind === "delete" ? op.prev : undefined) || ""; } catch (e) { return ""; } };
    /** The fields of op to stamp (null: not a stampable write). @param {StoreOp} op @param {StoreOrigin[]} origins */
    function stampable(op, origins) {
      if (op.kind !== "put" || !REC[op.coll] || !op.rec || typeof op.rec !== "object" || op.id == null) return null;
      if ((op.origins || origins).some(x => NO_STAMP.includes(x))) return null;
      return (op.fields || []).filter(k => !SKIP[k]);
    }
    /** @param {StoreOp} op @param {StoreOrigin[]} origins @param {string[]} list */
    const from = (op, origins, list) => (op.origins || origins).some(x => list.includes(x));
    /** A local purge (logged, never stamped). */
    /** @param {StoreOp} op @param {StoreOrigin[]} origins */
    const localDelete = (op, origins) => op.kind === "delete" && REC[op.coll] && op.id != null && !from(op, origins, NO_STAMP);
    /** A record write (or a replaced collection) the op log cannot describe: a migration's or a restore's. */
    /** @param {StoreOp} op @param {StoreOrigin[]} origins */
    const undescribed = (op, origins) => REC[op.coll] && (op.kind === "put" || op.kind === "delete" || op.kind === "replace") && from(op, origins, NEEDS_SNAP);
    /** Settings keys a local write changed (their values travel with the next delta push; sync-delta.js). */
    /** @param {StoreOp} op @param {StoreOrigin[]} origins @returns {string[]} */
    const settingsKeys = (op, origins) => (op.coll === "settings" && op.kind === "put" && !from(op, origins, NO_STAMP) ? op.keys || [] : []);
    /** @param {string} ws */
    const needSnap = ws => {
      try {
        const k = wsKey(ws, "deltaSnap"); if (!meta.get(k, false)) meta.set(k, true);
        if (!ws) meta.set("deltaSnapGen", num(meta.get("deltaSnapGen", 0)) + 1); // per channel: js/spaces/peer-sync.js republishes everything when it moved
      } catch (e) { /* best effort */ }
    };
    /** The next entry's sequence number (device meta "oplogSeq"; a space's: "ws:<id>:oplogSeq"). */
    /** @param {string} ws */
    const nextSeq = ws => { const k = wsKey(ws, "oplogSeq"); const s = Math.max(0, Math.floor(num(meta.get(k, 0)))) + 1; meta.set(k, s); return s; };
    /** The spaces this device stamped for in this session (a replaced collection may touch any of them). */
    const spaceIds = () => [...clocks.keys()].filter(Boolean);
    /** Stamp one change set's local record writes and log them; returns [{op, fields, hlc}] for what was stamped. @param {StoreChangeSet} cs @returns {Stamped[]} */
    function listener(cs) {
      if (!enabled()) {
        // clocks off: nothing is stamped or logged, so the delta sync cannot describe these writes
        cs.ops.forEach(op => { if (REC[op.coll] && op.kind !== "replace" && !from(op, cs.origins, NO_STAMP)) needSnap(wsOfOp(op)); });
        return [];
      }
      /** ws ("" = personal) → {todo, dels, keys}, in the order the change set first names them @type {Map<string, {todo: Stamped[], dels: StoreOp[], keys: string[]}>} */
      const groups = new Map(); const g = /** @param {string} ws */ ws => { let x = groups.get(ws); if (!x) groups.set(ws, (x = { todo: [], dels: [], keys: [] })); return x; };
      cs.ops.forEach(op => {
        const fs = stampable(op, cs.origins);
        if (fs) g(wsOfOp(op)).todo.push({ op, fields: fs });
        else if (localDelete(op, cs.origins)) g(wsOfOp(op)).dels.push(op);
        else if (undescribed(op, cs.origins)) { if (op.kind === "replace") { needSnap(""); spaceIds().forEach(needSnap); } else needSnap(wsOfOp(op)); }
        else { const ks = settingsKeys(op, cs.origins); if (ks.length) { const x = g(""); x.keys = x.keys.concat(ks); } } // settings belong to the personal library
      });
      /** @type {Stamped[]} */
      const out = [];
      groups.forEach((x, ws) => { out.push(...run(ws, x.todo, x.dels, x.keys, cs)); });
      return out;
    }
    /** One space's (or the personal library's) part of a change set: stamped with its clock, logged as one entry.
        @param {string} ws @param {Stamped[]} todo @param {StoreOp[]} dels @param {string[]} keys @param {StoreChangeSet} cs @returns {Stamped[]} */
    function run(ws, todo, dels, keys, cs) {
      if (!todo.length && !dels.length && !keys.length) return [];
      const { node: nd, clock: ck } = clockOf(ws);
      // a write to a deleted record that changed nothing but the trash's own fields (the trash itself: deletedAt, focused,
      // activity, trashedWith …) stamps nothing and leaves "@" alone: the deleted copy's clocks, stale now, say which
      // version it trashed (lib/sync-merge.js trashedFrom), so that very version loses to the delete at the next sync
      // instead of passing for a concurrent edit (the "resurrect" bug, test/resurrect-sync.smoke.js)
      todo.forEach(x => { if (x.op.rec.deletedAt && x.fields.every(k => TRASH[k])) x.trash = true; });
      // a new HLC only when a field changed or a record was purged (a time-tracking tick changes neither: "@" only)
      const ticks = dels.length > 0 || todo.some(x => !x.trash && x.fields.length > 0);
      const now = wall();
      if (ticks) todo.forEach(({ op }) => { const c = op.rec._clk; if (plain(c)) Object.keys(c).forEach(k => { if (k !== "@") CF.clocksIn(c[k]).forEach(/** @param {string} h */ h => ck.recv(h, now)); }); });
      const hlc = ticks ? ck.tick(now) : "";
      /** @type {any[]} */
      const logged = [];
      todo.forEach(x => {
        const r = x.op.rec; let at = num(r.updatedAt);
        /** the record before this write (parsed once, on first use) @type {any} */
        let prevRec; const prevOf = () => { if (prevRec === undefined) { try { prevRec = x.op.prev ? JSON.parse(x.op.prev) : null; } catch (e) { prevRec = null; } } return prevRec; };
        // nothing to stamp: no field changed and "@" is current, or the record has no clocks at all (it stays without: a
        // clockless copy merges by the whole-record rule, so a save that changed nothing adds no "@"-only map)
        const stamp = !x.trash && (x.fields.length > 0 || (plain(r._clk) && r._clk["@"] !== at));
        // a trash is later than the version it trashes too (the floor rule below, for a write that stamps nothing): made
        // in the same millisecond as that version's "@" it left the clocks current, so they could not name the version
        // (sync-merge.js trashedFrom), and made on a device whose clock is behind it lost to it by time; either way that
        // very version undid the delete at the next sync (sync-props SPR-R1, SPR-R2). updatedAt moves 1 ms past "@"
        if (x.trash && plain(r._clk)) { const floor = Math.max(num(r.createdAt), num(r._clk["@"])); if (at <= floor) { r.updatedAt = floor + 1; store.recommit(x.op.coll, r); } }
        if (stamp) {
          // a write is later than the version it changes: when this device's clock is behind the record's createdAt or its
          // last stamped write ("@"), updatedAt moves 1 ms past them. Else the whole-record rule (an older client, a copy
          // without clocks) could prefer the version this one was made from, and with the delete window's unchanged-copy
          // rule three copies went round in a circle (crdt-converge CC-10)
          let floor = Math.max(num(r.createdAt), plain(r._clk) ? num(r._clk["@"]) : 0);
          // a restore is later than the trash it undoes, whose time is the deleted copy's updatedAt ("@" stayed stale):
          // made on a device whose clock is behind the trash it lost to it by time (sync-props SPR-R4)
          if (!r.deletedAt && x.op.prev && x.op.prev.indexOf('"deletedAt"') >= 0) { const p = prevOf(); if (p && p.deletedAt) floor = Math.max(floor, num(p.updatedAt), num(p.deletedAt)); }
          if (at <= floor) { r.updatedAt = floor + 1; at = floor + 1; }
          /** @type {Record<string, any>} */
          const clk = plain(r._clk) ? Object.assign({}, r._clk) : {};
          x.fields.forEach(k => { clk[k] = hlc; });
          // CRDT step 2: nested arrays per item (ids for id-less items, item clocks, tombstones, order clock, digest)
          if (x.fields.some(k => CF.kindOf(x.op.coll, k))) {
            const prev = prevOf();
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
      if (logged.length && oplog.ready()) { try { oplog.append(Object.assign({ id: hlc || ck.tick(now), at: cs.at, node: nd, seq: nextSeq(ws) }, ws ? { ws } : {}, { ops: logged })); } catch (e) { if (typeof reportSaveError == "function") reportSaveError(e, "oplog", 1); } } // best effort: quiet
      if (ticks) saveLast(ws);
      return todo;
    }
    let /** @type {(() => void) | null} */ off = null;
    const install = () => { if (!off) off = store.on("change", listener, store.PRIO.CRDT); return off; };
    /** @param {SpaceOf | null} fn */
    const setSpaceOf = fn => { spaceOf = fn || null; };
    /** Forget a space's clock (its node was replaced: js/spaces/spaces.js, joining again after a removal). */
    /** @param {string} ws */
    const forgetWs = ws => { if (ws) clocks.delete(ws); };
    return { listener, install, enabled, setEnabled, node, clock, clockOf, oplog, NO_STAMP, setSpaceOf, wsNode, forgetWs };
  }

  /* the page: one instance on the app's Store and device meta */
  let /** @type {ReturnType<typeof create> | null} */ inst = null;
  if (typeof window === "object" && typeof Store === "object" && typeof TrellisStorage === "object") {
    // the backend core.js writes to (`store`; the sandbox swaps in one without an op log, so nothing is logged there)
    inst = create({ store: Store, meta: TrellisStorage.meta, backend: () => (typeof store === "object" && store ? store : null) });
    inst.install();
    // @ts-ignore: strict tier only -- inst was set just above; tsc does not carry that into the listener
    window.addEventListener("pagehide", () => inst.oplog.flush());
  }
  const noLog = { ready: () => false, read: () => Promise.resolve([]), mark: () => "", compact: () => Promise.resolve(0), flush: () => {}, stats: () => ({ entries: 0, chars: 0, truncatedBefore: "" }), hold: () => {}, holders: () => [] };
  return {
    create, OpLog, NO_STAMP,
    get oplog() { return inst ? inst.oplog : noLog; },
    get node() { return inst ? inst.node : null; },
    get clock() { return inst ? inst.clock : null; },
    enabled: () => !!inst && inst.enabled(),
    setEnabled: /** @param {unknown} on */ on => (inst ? inst.setEnabled(on) : false),
    setSpaceOf: /** @param {SpaceOf | null} fn */ fn => { if (inst) inst.setSpaceOf(fn); },
    wsNode: /** @param {string} ws */ ws => (inst ? inst.wsNode(ws) : null),
    clockOf: /** @param {string} ws */ ws => (inst ? inst.clockOf(ws).clock : null),
    forgetWs: /** @param {string} ws */ ws => { if (inst) inst.forgetWs(ws); },
  };
})();
if (typeof module === "object" && module) module.exports = TrellisCrdt;
