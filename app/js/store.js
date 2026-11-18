// @ts-check
/* Trellis store: change events for every write to synced data (docs/REFACTOR-PLAN.md step 1.1; CONTRACT.md "Store contract").
 * Loaded after storage.js and before core.js.
 *
 * Observer mode: storage still happens in core.js's base persistTask / persistProject / persistPage / persistSettings,
 * which report each write here with Store.note(op) after the backend call. Code that wants to react to writes subscribes
 * with Store.on("change", fn) instead of wrapping persist*; code that writes on behalf of something other than the user
 * says so with Store.withOrigin(origin, fn), so listeners can tell a local edit from a sync, a restore or the timer.
 *
 *   Store.withOrigin(origin, fn)    run fn with an origin (nested calls stack; the innermost names the change set)
 *   Store.batch(fn)                 one change set for all writes inside (nested batches join the outer one)
 *   Store.on("change", fn, prio?)   fn(changeSet) after each write / batch, by priority then registration → off()
 *   Store.intercept(fn, prio?)      fn(op, origins) before the change listeners (observer mode: cannot stop the write)
 *   Store.note(op)                  report a write: {coll, id, kind: "put"|"delete", rec}
 *   Store.origin() / origins()      the current origin / the whole stack (outermost first)
 *   Store.from(changeSet, ...o)     true when any of the origins o is on the change set's origin stack
 * changeSet = {seq, origin, origins, at, ops: [{coll, id, kind, rec, ts}]}. Test hook: window.TSTORE. */
"use strict";
const Store = (() => {
  /** @typedef {"local"|"remote"|"sync"|"load"|"migrate"|"restore"|"import"|"sandbox"|"timer"|"system"} Origin */
  /** @typedef {{coll: "tasks"|"projects"|"pages"|"settings", id?: string, kind: "put"|"delete", rec?: any, ts?: number}} Op */
  /** @typedef {{seq: number, origin: Origin, origins: Origin[], at: number, ops: Op[]}} ChangeSet */
  const ORIGINS = ["local", "remote", "sync", "load", "migrate", "restore", "import", "sandbox", "timer", "system"];
  const PRIO = Object.freeze({ INTERCEPT: 10, CRDT: 20, PERSIST: 30, OBSERVE: 40, RENDER: 50 });
  /** @type {Origin[]} */
  const stack = [];
  /** @type {{fn: (cs: ChangeSet) => void, prio: number, n: number}[]} */
  let listeners = [];
  /** @type {{fn: (op: Op, origins: Origin[]) => void, prio: number, n: number}[]} */
  let interceptors = [];
  let order = 0, seq = 0, depth = 0;
  /** @type {{op: Op, origins: Origin[]}[]} */
  let queue = [];
  const stats = { notes: 0, sets: 0, errors: 0, byOrigin: /** @type {Record<string, number>} */ ({}) };

  const origin = () => /** @type {Origin} */ (stack.length ? stack[stack.length - 1] : "local");
  const origins = () => (stack.length ? stack.slice() : /** @type {Origin[]} */ (["local"]));
  const byPrio = (a, b) => a.prio - b.prio || a.n - b.n;
  const isFn = f => typeof f === "function";
  const report = e => { stats.errors++; try { console.error(e); } catch (x) { /* no console */ } };

  /**
   * @template T
   * @param {Origin} o
   * @param {() => T} fn
   * @returns {T}
   */
  function withOrigin(o, fn) {
    if (!ORIGINS.includes(o)) throw new Error("Store.withOrigin: unknown origin " + o);
    stack.push(o);
    try { return fn(); } finally { stack.pop(); }
  }

  /** @param {ChangeSet} cs */
  function dispatch(cs) {
    stats.sets++; stats.byOrigin[cs.origin] = (stats.byOrigin[cs.origin] || 0) + cs.ops.length;
    for (const l of listeners.slice()) { try { l.fn(cs); } catch (e) { report(e); } }
  }
  /** Group queued ops into change sets of consecutive ops with the same origin stack. */
  function drain() {
    const q = queue; queue = [];
    let cur = null, key = "";
    for (const { op, origins: os } of q) {
      const k = os.join(">");
      if (!cur || k !== key) { if (cur) dispatch(cur); cur = { seq: ++seq, origin: os[os.length - 1], origins: os, at: Date.now(), ops: [] }; key = k; }
      cur.ops.push(op);
    }
    if (cur) dispatch(cur);
  }

  /**
   * @template T
   * @param {() => T} fn
   * @returns {T}
   */
  function batch(fn) {
    depth++;
    try { return fn(); } finally { if (--depth === 0 && queue.length) drain(); }
  }

  /** @param {Op} op */
  function note(op) {
    if (!op || !op.coll) return;
    stats.notes++;
    const os = origins();
    const o = { coll: op.coll, id: op.id != null ? op.id : op.rec && op.rec.id, kind: op.kind || "put", rec: op.rec, ts: op.ts || Date.now() };
    for (const i of interceptors.slice()) { try { i.fn(o, os); } catch (e) { report(e); } }
    if (depth) { queue.push({ op: o, origins: os }); return; }
    dispatch({ seq: ++seq, origin: os[os.length - 1], origins: os, at: Date.now(), ops: [o] });
  }

  /**
   * @param {"change"} ev
   * @param {(cs: ChangeSet) => void} fn
   * @param {number} [prio]
   * @returns {() => void} off
   */
  function on(ev, fn, prio) {
    if (ev !== "change" || !isFn(fn)) throw new Error("Store.on(\"change\", fn, prio?)");
    const l = { fn, prio: typeof prio === "number" ? prio : PRIO.OBSERVE, n: ++order };
    listeners = listeners.concat(l).sort(byPrio);
    return () => { listeners = listeners.filter(x => x !== l); };
  }

  /**
   * @param {(op: Op, origins: Origin[]) => void} fn
   * @param {number} [prio]
   * @returns {() => void} off
   */
  function intercept(fn, prio) {
    if (!isFn(fn)) throw new Error("Store.intercept(fn, prio?)");
    const l = { fn, prio: typeof prio === "number" ? prio : PRIO.INTERCEPT, n: ++order };
    interceptors = interceptors.concat(l).sort(byPrio);
    return () => { interceptors = interceptors.filter(x => x !== l); };
  }

  /**
   * @param {ChangeSet} cs
   * @param {...Origin} os
   */
  const from = (cs, ...os) => !!cs && Array.isArray(cs.origins) && cs.origins.some(o => os.includes(o));

  return { ORIGINS, PRIO, withOrigin, batch, on, intercept, note, origin, origins, from, stats };
})();

/* Test hook: counts per origin and the last 50 change sets (ids only, so it holds no records). */
if (typeof window !== "undefined") {
  window.TSTORE = { log: [], max: 50, clear() { this.log.length = 0; } };
  Store.on("change", cs => {
    const T = window.TSTORE; if (!T) return;
    T.log.push({ seq: cs.seq, origin: cs.origin, origins: cs.origins, ops: cs.ops.map(o => ({ coll: o.coll, id: o.id, kind: o.kind })) });
    if (T.log.length > T.max) T.log.splice(0, T.log.length - T.max);
  }, Store.PRIO.RENDER + 10);
}
if (typeof module !== "undefined") module.exports = Store;
