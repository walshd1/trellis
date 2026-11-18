/* Trellis per-field clocks (CRDT step 1; docs/REFACTOR-PLAN.md section 5; CONTRACT.md "Per-field clocks"). Loaded after
 * js/sync.js and lib/hlc.js.
 *
 * A Store listener at Store.PRIO.CRDT (between the interceptors and storage) stamps each local record write: every top-
 * level field the write changed (op.fields, js/store.js: tasks and projects are recorded at load, so a loaded record's
 * first edit names only what it changed) gets the change set's HLC (lib/hlc.js) in rec._clk = {field: hlc, "@":
 * updatedAt}; "@" is set on every stamped write, so a copy whose updatedAt moved on without its clocks (an older client,
 * the server's REST API) is known to be stale (lib/sync-merge.js clkOf). The stamp is strictly greater than every clock the
 * record already carries (the clock receives them first), so a later local edit of a field always beats an earlier one,
 * wherever that came from. Then the record is re-committed (Store.recommit), so the clocks are not taken for an edit and
 * storage (PERSIST, after this listener) writes the record with them.
 *
 * Never stamped: writes whose origin stack holds "remote" (sync apply), "load", "migrate" or "restore"; deletes (a purge
 * is a tombstone); settings (they keep settingsMeta); id, updatedAt, deletedAt, _clk and tracked time (tsd, timeSpent,
 * tsdAt: they merge on tsdAt) are never stamped fields (TrellisSyncMerge.CLOCK_SKIP).
 *
 * Switch: device meta "crdt" {clocks: false} turns stamping off on this device (default on). A device that does not stamp
 * leaves its edited copies stale, so they merge by the whole-record rule, exactly as before this step.
 *
 *   TrellisCrdt.create({store, meta, now?, merge?}) → {listener(cs), install(), enabled(), setEnabled(on), node, clock}
 *   (Node tests build one per simulated device); in the page one instance is installed: TrellisCrdt.node, .enabled(),
 *   .setEnabled(on), .clock. */
"use strict";
const TrellisCrdt = (() => {
  const H = (typeof TrellisHLC === "object" && TrellisHLC) || require("../lib/hlc.js");
  const M = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../lib/sync-merge.js");
  const NO_STAMP = ["remote", "load", "migrate", "restore"];
  const REC = { tasks: true, projects: true, pages: true };
  const num = v => (typeof v === "number" && isFinite(v) ? v : 0);
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);

  /**
   * @param {{store: any, meta: {get: Function, set: Function}, now?: () => number, merge?: any}} o
   */
  function create(o) {
    const store = o.store, meta = o.meta; const wall = o.now || (() => Date.now());
    const SKIP = (o.merge || M).CLOCK_SKIP;
    const node = H.deviceNode(meta);
    const clock = H.create({ node, now: wall, last: meta.get("hlcLast", "") });
    let saveT = null;
    const saveLast = () => {
      if (saveT) return;
      saveT = setTimeout(() => { saveT = null; meta.set("hlcLast", clock.last()); }, 1000);
    };
    const enabled = () => { const c = meta.get("crdt", null); return !(c && c.clocks === false); };
    const setEnabled = on => { meta.set("crdt", Object.assign({}, meta.get("crdt", {}) || {}, { clocks: !!on })); return !!on; };
    /** The fields of op to stamp (null: not a stampable write). */
    function stampable(op, origins) {
      if (op.kind !== "put" || !REC[op.coll] || !op.rec || typeof op.rec !== "object" || op.id == null) return null;
      if ((op.origins || origins).some(x => NO_STAMP.includes(x))) return null;
      return (op.fields || []).filter(k => !SKIP[k]);
    }
    /** Stamp one change set's local record writes; returns [{op, fields, hlc}] for what was stamped. */
    function listener(cs) {
      if (!enabled()) return [];
      const todo = [];
      cs.ops.forEach(op => { const fs = stampable(op, cs.origins); if (fs) todo.push({ op, fields: fs }); });
      if (!todo.length) return [];
      const now = wall();
      todo.forEach(({ op }) => { const c = op.rec._clk; if (plain(c)) Object.keys(c).forEach(k => { if (k !== "@") clock.recv(c[k], now); }); });
      const hlc = clock.tick(now);
      todo.forEach(x => {
        const r = x.op.rec; const clk = plain(r._clk) ? Object.assign({}, r._clk) : {};
        x.fields.forEach(k => { clk[k] = hlc; });
        clk["@"] = num(r.updatedAt);
        r._clk = clk; x.hlc = hlc;
        store.recommit(x.op.coll, r);
      });
      saveLast();
      return todo;
    }
    let off = null;
    const install = () => { if (!off) off = store.on("change", listener, store.PRIO.CRDT); return off; };
    return { listener, install, enabled, setEnabled, node, clock, NO_STAMP };
  }

  /* the page: one instance on the app's Store and device meta */
  let inst = null;
  if (typeof window === "object" && typeof Store === "object" && typeof TrellisStorage === "object") {
    inst = create({ store: Store, meta: TrellisStorage.meta });
    inst.install();
  }
  return {
    create, NO_STAMP,
    get node() { return inst ? inst.node : null; },
    get clock() { return inst ? inst.clock : null; },
    enabled: () => !!inst && inst.enabled(),
    setEnabled: on => (inst ? inst.setEnabled(on) : false),
  };
})();
if (typeof module === "object" && module) module.exports = TrellisCrdt;
