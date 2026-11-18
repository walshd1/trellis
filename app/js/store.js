// @ts-check
/* Trellis store: the write funnel for synced data (docs/REFACTOR-PLAN.md steps 1.1-1.3; CONTRACT.md "Store contract").
 * Loaded after storage.js and before core.js.
 *
 * Every write to a task, project, page or the settings goes through Store.put / Store.delete: interceptors see the op
 * first (they may change the record in place), then the record is placed in the app state (saves only), then the change
 * listeners run by priority: PERSIST (core.js writes the storage backend), OBSERVE (live upload, save retry, page memory,
 * workspace visibility …) and RENDER (core.js schedules a redraw after a save). core.js's persistTask / persistProject /
 * persistPage / persistSettings are compat shims for Store.put({touch: false}); saveTask / saveProject / saveSettings call
 * Store.put directly. Code that writes on behalf of something other than the user says so with Store.withOrigin(origin, fn),
 * so listeners can tell a local edit from a sync, a restore or the timer.
 *
 *   Store.put(coll, rec, {touch, place}?)  write a record (settings: rec = S.settings). touch (default true) = a save:
 *                                   stamps updatedAt, places rec in S[coll] and asks for a render; touch false = written as
 *                                   it is (place: true also places it: sync apply, migration)
 *   Store.delete(coll, rec)         delete ({id, deletedAt} stub or the record; the caller has removed it from S)
 *   Store.place(coll, rec)          place a record in S[coll] without writing it (saveTaskSoon before its delayed save)
 *   Store.replaceAll(state, {origin}?)  replace whole collections ({tasks?, projects?, pages?, settings?}: load, live
 *                                   snapshots, restores, the sandbox); one {kind: "replace", stored: true} op each
 *   Store.withOrigin(origin, fn)    run fn with an origin (nested calls stack; the innermost names the change set)
 *   Store.batch(fn)                 one change set for all writes inside (nested batches join the outer one)
 *   Store.on("change", fn, prio?)   fn(changeSet) after each write / batch, by priority then registration → off()
 *   Store.intercept(fn, prio?)      fn(op, origins) before the write is placed and the listeners run, lowest prio first
 *   Store.note(op)                  report a write that is already stored (no PERSIST): {coll, id, kind, rec}
 *   Store.bind(getState)            core.js: where saves are placed (getState()[coll][id] = rec)
 *   Store.origin() / origins()      the current origin / the whole stack (outermost first)
 *   Store.from(changeSet, ...o)     true when any of the origins o is on the change set's origin stack
 * changeSet = {seq, origin, origins, at, ops: [{coll, id, kind, rec, ts, touch, stored}]} (kind "replace": rec is the new
 * collection object, no id). A listener at priority PERSIST or
 * lower that throws stops the change set and the error reaches the writer (a failed save throws as before); later
 * listeners are isolated (logged, the others still run). Test hook: window.TSTORE. */
"use strict";
const Store = (() => {
  /** @typedef {"local"|"remote"|"sync"|"load"|"migrate"|"restore"|"import"|"sandbox"|"timer"|"system"} Origin */
  /** @typedef {"tasks"|"projects"|"pages"|"settings"} Coll */
  /** @typedef {{coll: Coll, id?: string, kind: "put"|"delete"|"replace", rec?: any, ts?: number, touch?: boolean, stored?: boolean}} Op */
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
  const stats = { puts: 0, notes: 0, replaces: 0, sets: 0, errors: 0, byOrigin: /** @type {Record<string, number>} */ ({}) };
  /** @type {null | (() => any)} */
  let getState = null;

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
    for (const l of listeners.slice()) {
      try { l.fn(cs); } catch (e) { if (l.prio <= PRIO.PERSIST) throw e; report(e); } // storage failed: the writer sees it
    }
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

  /**
   * @param {Op} o
   * @param {Origin[]} os
   */
  function commit(o, os) {
    if (depth) { queue.push({ op: o, origins: os }); return; }
    dispatch({ seq: ++seq, origin: os[os.length - 1], origins: os, at: Date.now(), ops: [o] });
  }
  /**
   * @param {Op} o
   * @param {Origin[]} os
   */
  function runInterceptors(o, os) { for (const i of interceptors.slice()) { try { i.fn(o, os); } catch (e) { report(e); } } }

  /**
   * Write a record. touch (saves): stamp updatedAt and place it in the bound state after the interceptors.
   * @param {Coll} coll
   * @param {any} rec
   * @param {{touch?: boolean, place?: boolean, kind?: "put"|"delete", ts?: number}} [opts]
   */
  function put(coll, rec, opts) {
    if (!coll) throw new Error("Store.put(coll, rec)");
    const kind = (opts && opts.kind) || "put";
    const touch = kind === "put" && !(opts && opts.touch === false);
    stats.puts++;
    const os = origins();
    /** @type {Op} */
    const o = { coll, id: rec && rec.id != null ? rec.id : undefined, kind, rec, ts: (opts && opts.ts) || Date.now(), touch };
    runInterceptors(o, os);
    if (touch && coll !== "settings" && o.rec) o.rec.updatedAt = Date.now();
    if ((touch || (opts && opts.place)) && coll !== "settings" && o.rec && kind === "put") place(coll, o.rec);
    commit(o, os);
  }
  /**
   * Put a record in the app state without writing it (saveTaskSoon's copy before its delayed save).
   * @param {Coll} coll
   * @param {any} rec
   */
  function place(coll, rec) {
    const st = getState ? getState() : null; const c = st && st[coll];
    if (c && rec && rec.id != null) c[rec.id] = rec;
  }
  const REPLACEABLE = /** @type {Coll[]} */ (["settings", "tasks", "projects", "pages"]);
  /**
   * Replace whole collections (start-up load, a storage backend's live snapshot, restores, the sandbox): state =
   * {tasks?, projects?, pages?, settings?}. Nothing is written to storage (the data is stored already, or the caller
   * writes the records it means to keep); the change set carries one {kind: "replace", stored: true} op per collection.
   * @param {Partial<Record<Coll, any>>} next
   * @param {{origin?: Origin}} [opts]
   */
  function replaceAll(next, opts) {
    if (opts && opts.origin) { const o = opts.origin; return withOrigin(o, () => replaceAll(next)); }
    const st = getState ? getState() : null; if (!st || !next) return;
    const os = origins(); /** @type {Op[]} */ const ops = [];
    for (const coll of REPLACEABLE) {
      if (!(coll in next) || !next[coll] || typeof next[coll] !== "object") continue;
      /** @type {Op} */
      const o = { coll, kind: "replace", rec: next[coll], ts: Date.now(), touch: false, stored: true };
      runInterceptors(o, os);
      st[coll] = o.rec; ops.push(o); stats.replaces++;
    }
    batch(() => ops.forEach(o => commit(o, os)));
  }
  /**
   * @param {Coll} coll
   * @param {any} rec  the record or an {id, deletedAt} stub
   */
  const del = (coll, rec) => put(coll, rec, { kind: "delete", touch: false });

  /** Report a write that is already stored (observer mode, kept for callers outside core.js): no PERSIST, no placing.
   * @param {Op} op */
  function note(op) {
    if (!op || !op.coll) return;
    stats.notes++;
    const os = origins();
    /** @type {Op} */
    const o = { coll: op.coll, id: op.id != null ? op.id : op.rec && op.rec.id, kind: op.kind || "put", rec: op.rec, ts: op.ts || Date.now(), touch: false, stored: true };
    runInterceptors(o, os);
    commit(o, os);
  }
  /** @param {() => any} fn */
  function bind(fn) { getState = isFn(fn) ? fn : null; }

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

  return { ORIGINS, PRIO, put, delete: del, place, replaceAll, withOrigin, batch, on, intercept, note, bind, origin, origins, from, stats };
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
