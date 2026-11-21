// @ts-check
/* Trellis store: the write funnel for synced data and the canonical record state (docs/REFACTOR-PLAN.md steps 1.1-1.7;
 * CONTRACT.md "Store contract"). Loaded after storage.js and before core.js.
 *
 * The Store holds the canonical maps of every workspace's tasks, projects and pages. S.tasks / S.projects / S.pages
 * (Store.expose(S) in core.js) are views of them: with no view filter a view is the canonical map itself; with one
 * (js/org-extra.js: the open workspace) it is an object whose own, enumerable properties are exactly the visible records
 * and whose prototype is the canonical map, so Object.values / keys / JSON see the open workspace while a lookup by id
 * (S.tasks[id], id in S.tasks) still finds a record of any workspace. Views follow every write: placing a record,
 * deleting it, a put of a record whose workspace changed, a replaced collection, a new filter.
 *
 * Every write to a task, project, page or the settings goes through Store.put / Store.delete: interceptors see the op
 * first (they may change the record in place), then the record is placed (saves), then the change listeners run by
 * priority: PERSIST (core.js writes the storage backend), OBSERVE (live upload, save retry, page memory …) and RENDER
 * (core.js schedules a redraw after a save). Code that writes on behalf of something other than the user says so with
 * Store.withOrigin(origin, fn), so listeners can tell a local edit from a sync, a restore or the timer.
 *
 *   Store.put(coll, rec, {touch, place}?)  write a record (settings: rec = S.settings). touch (default true) = a save:
 *                                   stamps updatedAt, places rec and asks for a render; touch false = written as it is
 *                                   (place: true also places it: sync apply, migration)
 *   Store.delete(coll, rec)         delete ({id, deletedAt} stub or the record): drops it from the state and the views
 *   Store.place(coll, rec)          place a record without writing it (saveTaskSoon before its delayed save)
 *   Store.replaceAll(state, {origin}?)  replace whole collections ({tasks?, projects?, pages?, settings?}: load, live
 *                                   snapshots, restores, the sandbox); one {kind: "replace", stored: true} op each
 *   Store.get(coll, id) / has(coll, id) / all(coll) / records(coll)   canonical lookups (every workspace)
 *   Store.view(coll)                the current view (what S[coll] returns)
 *   Store.setView(filter|null)      filter(coll, rec) → visible; rebuilds the views. refreshView(): rebuild them
 *   Store.addViewFilter(key, fn|null)  an extra named view filter kept together with setView's (js/tw-context.js)
 *   Store.visible(coll, rec)        whether rec shows in the current view (also coll "areas": lists kept in the settings)
 *   Store.withView(filter, fn)      run fn with temporary views: filter null = every record (the canonical maps), or
 *                                   {tasks?, projects?, pages?: rec → kept} narrowing the current view (plain objects)
 *   Store.state()                   {tasks, projects, pages, settings}: the live canonical maps (storage backends)
 *   Store.snapshot({allWorkspaces, sync}?)  the same as plain copies; sync: the sync snapshot (js/sync.js syncLiveState),
 *                                   shaped by Store.snapshotHook("before"|"shape", fn, prio?) hooks
 *   Store.collOf(obj)               "tasks" | "projects" | "pages" when obj is a canonical map or a view of it
 *   Store.expose(obj)               core.js: obj.tasks / projects / pages become accessors for the views
 *   Store.withOrigin(origin, fn)    run fn with an origin (nested calls stack; the innermost names the change set)
 *   Store.batch(fn)                 one change set for all writes inside (nested batches join the outer one)
 *   Store.batch(fn, {coalesce:true}) the same, and repeated puts of one record inside it are one op (bulk imports)
 *   Store.committed(coll, id)       the record's JSON as last committed; dirty(coll, rec): differs from it; committedIds(coll);
 *                                   commitAtLoad(coll): record a collection's records at load too (record ops: prev, lazy
 *                                   fields); recommit(coll, rec): record it as it is now (js/crdt.js, after stamping clocks);
 *                                   settings ops: lazy keys (top-level keys changed since the last commit), committedSetting(k)
 *   Store.applyRemote(ops)          sync writes: origin "remote" + one batch of put {touch: false, place: true} / delete /
 *                                   settings patch (applySnapshot)
 *   Store.on("change", fn, prio?)   fn(changeSet) after each write / batch, by priority then registration → off()
 *   Store.intercept(fn, prio?)      fn(op, origins) before the write is placed and the listeners run, lowest prio first;
 *                                   setting op.reject refuses the write (put returns false, nothing is placed or stored)
 *   Store.note(op)                  report a write that is already stored (no PERSIST): {coll, id, kind, rec}
 *   Store.bind(getState)            core.js: where the settings live (getState().settings)
 *   Store.origin() / origins()      the current origin / the whole stack (outermost first)
 *   Store.from(changeSet, ...o)     true when any of the origins o is on the change set's origin stack
 * changeSet = {seq, origin, origins, at, ops: [{coll, id, kind, rec, ts, touch, stored, origins?}]} (kind "replace": rec is
 * the new collection object, no id; origins: the op's own stack, on ops delivered by a batch). A listener at priority PERSIST or lower that throws stops the change set and the error
 * reaches the writer (a failed save throws as before); later listeners are isolated (logged, the others still run).
 * Test hook: window.TSTORE. */
"use strict";
const Store = (() => {
  /** @typedef {"local"|"remote"|"sync"|"load"|"migrate"|"restore"|"import"|"sandbox"|"timer"|"system"} Origin */
  /** @typedef {"tasks"|"projects"|"pages"|"settings"} Coll */
  /** @typedef {"tasks"|"projects"|"pages"} RecColl */
  /** @typedef {{coll: Coll, id?: string, kind: "put"|"delete"|"replace", rec?: any, ts?: number, touch?: boolean, stored?: boolean, origins?: Origin[], prev?: string, fields?: string[] | null, keys?: string[], reject?: string | boolean}} Op */
  /** @typedef {{seq: number, origin: Origin, origins: Origin[], at: number, ops: Op[]}} ChangeSet */
  /** @typedef {(coll: RecColl, rec: any) => boolean} ViewFilter */
  /** @typedef {{filter: null | Partial<Record<RecColl, (rec: any) => boolean>>, views: Partial<Record<RecColl, any>>}} TempView */
  const ORIGINS = ["local", "remote", "sync", "load", "migrate", "restore", "import", "sandbox", "timer", "system"];
  const PRIO = Object.freeze({ INTERCEPT: 10, CRDT: 20, PERSIST: 30, OBSERVE: 40, RENDER: 50 });
  /** @type {RecColl[]} */
  const RECS = ["tasks", "projects", "pages"];
  /** @type {Origin[]} */
  const stack = [];
  /** @type {{fn: (cs: ChangeSet) => void, prio: number, n: number}[]} */
  let listeners = [];
  /** @type {{fn: (op: Op, origins: Origin[]) => void, prio: number, n: number}[]} */
  let interceptors = [];
  let order = 0, seq = 0, depth = 0;
  /** The origin stack when the outer batch began (null: none set). @type {Origin[] | null} */
  let batchOrigins = null;
  /** @type {({op: Op, origins: Origin[]} | null)[]} */
  let queue = [];
  /** Coalescing batch (Store.batch(fn, {coalesce: true})): "coll\u0000id" → index in queue of that record's queued put. @type {Map<string, number> | null} */
  let coalesce = null;
  const stats = { puts: 0, notes: 0, replaces: 0, sets: 0, errors: 0, rebuilds: 0, rejected: 0, byOrigin: /** @type {Record<string, number>} */ ({}) };
  /** @type {null | (() => any)} */
  let getState = null;
  /** Canonical maps: every workspace's records. @type {Record<RecColl, Record<string, any>>} */
  const canon = { tasks: {}, projects: {}, pages: {} };
  /** The visible view per collection (the canonical map itself while there is no filter). @type {Record<RecColl, any>} */
  const views = { tasks: canon.tasks, projects: canon.projects, pages: canon.pages };
  /** @type {null | ViewFilter} */
  let filter = null;
  /** withView levels, innermost last. @type {TempView[]} */
  const temps = [];

  const origin = () => /** @type {Origin} */ (stack.length ? stack[stack.length - 1] : "local");
  const origins = () => (stack.length ? stack.slice() : /** @type {Origin[]} */ (["local"]));
  const byPrio = (a, b) => a.prio - b.prio || a.n - b.n;
  const isFn = f => typeof f === "function";
  const report = e => { stats.errors++; try { console.error(e); } catch (x) { /* no console */ } };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  /** @param {any} c @returns {c is RecColl} */
  const isRec = c => c === "tasks" || c === "projects" || c === "pages";

  /* ---------- views ---------- */
  /** @param {RecColl} coll @param {any} r */
  const visible = (coll, r) => { if (!filter) return true; if (!r || typeof r !== "object") return false; try { return !!filter(coll, r); } catch (e) { report(e); return true; } };
  /** @param {RecColl} coll */
  function rebuild(coll) {
    const c = canon[coll];
    if (!filter) { views[coll] = c; } else {
      const v = Object.create(c);
      for (const id of Object.keys(c)) { const r = c[id]; if (visible(coll, r)) v[id] = r; }
      views[coll] = v; stats.rebuilds++;
    }
    for (const t of temps) delete t.views[coll];
  }
  /** Whether a record shows at temp level i (and every level below it). @param {number} i @param {RecColl} coll @param {any} r @returns {boolean} */
  function visibleAt(i, coll, r) {
    const t = temps[i]; if (!t.filter) return true;
    const f = t.filter[coll]; const below = i > 0 ? visibleAt(i - 1, coll, r) : visible(coll, r);
    if (!below || !isFn(f)) return below;
    try { return !!(/** @type {Function} */ (f))(r); } catch (e) { report(e); return true; }
  }
  /** The view at temp level i (built on first use). @param {number} i @param {RecColl} coll */
  function tempView(i, coll) {
    const t = temps[i];
    if (t.views[coll]) return t.views[coll];
    let v;
    if (!t.filter) v = canon[coll];
    else if (!isFn(t.filter[coll])) v = i > 0 ? tempView(i - 1, coll) : views[coll];
    else {
      const base = i > 0 ? tempView(i - 1, coll) : views[coll]; const f = /** @type {Function} */ (t.filter[coll]); v = {};
      for (const id of Object.keys(base)) { const r = base[id]; let keep = true; try { keep = !!f(r); } catch (e) { report(e); } if (keep) v[id] = r; }
    }
    t.views[coll] = v; return v;
  }
  /** @param {RecColl} coll */
  const view = coll => (temps.length ? tempView(temps.length - 1, coll) : views[coll]);
  /** A record of the canonical map changed (placed, removed, or its fields): show or hide it in every view. @param {RecColl} coll @param {string} id */
  function refresh(coll, id) {
    const c = canon[coll]; const r = own(c, id) ? c[id] : undefined;
    if (filter) { const v = views[coll]; if (r !== undefined && visible(coll, r)) v[id] = r; else if (own(v, id)) delete v[id]; }
    for (let i = 0; i < temps.length; i++) {
      const tv = temps[i].views[coll]; if (!tv || tv === c || (i > 0 && tv === temps[i - 1].views[coll]) || (i === 0 && tv === views[coll])) continue;
      if (r !== undefined && visibleAt(i, coll, r)) tv[id] = r; else if (own(tv, id)) delete tv[id];
    }
  }
  /** Whether rec shows in the current view of coll: the view filter, or every record inside withView(null). Also for
   * lists kept in the settings (coll "areas": js/core.js visibleAreas). Per-collection withView filters apply to their
   * collection's views only. @param {string} coll @param {any} rec */
  function isVisible(coll, rec) {
    for (let i = temps.length - 1; i >= 0; i--) if (!temps[i].filter) return true;
    if (!filter) return true; if (!rec || typeof rec !== "object") return false;
    try { return !!filter(/** @type {RecColl} */ (coll), rec); } catch (e) { report(e); return true; }
  }
  /** @param {ViewFilter | null} f */
  /* The view filter is the setView filter (the open workspace) and every extra filter (Store.addViewFilter: the active
     Taskwarrior-style context, js/tw-context.js) together: a record shows when all of them keep it. */
  /** @type {null | ViewFilter} */ let baseFilter = null;
  /** @type {Map<string, ViewFilter>} */ const extraFilters = new Map();
  function compose() {
    const ex = [...extraFilters.values()];
    filter = !ex.length ? baseFilter : (coll, r) => (!baseFilter || baseFilter(coll, r)) && ex.every(f => f(coll, r));
  }
  /** @param {ViewFilter | null} f */
  function setView(f) { baseFilter = isFn(f) ? f : null; compose(); RECS.forEach(rebuild); }
  /** Add (fn) or remove (null) a named extra view filter and rebuild the views. @param {string} key @param {ViewFilter | null} f */
  function addViewFilter(key, f) { if (isFn(f)) extraFilters.set(key, /** @type {ViewFilter} */ (f)); else extraFilters.delete(key); compose(); RECS.forEach(rebuild); }
  function refreshView() { RECS.forEach(rebuild); }
  /**
   * @template T
   * @param {null | Partial<Record<RecColl, (rec: any) => boolean>>} f
   * @param {() => T} fn
   * @returns {T}
   */
  function withView(f, fn) {
    temps.push({ filter: f && typeof f === "object" ? f : null, views: {} });
    try { return fn(); } finally { temps.pop(); }
  }
  /** @param {any} obj @returns {RecColl | null} */
  function collOf(obj) {
    if (!obj || typeof obj !== "object") return null;
    for (const c of RECS) { if (obj === canon[c] || obj === views[c] || Object.getPrototypeOf(obj) === canon[c] || temps.some(t => t.views[c] === obj)) return c; }
    return null;
  }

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
  /** The queued ops of a batch as one change set. Its origin stack is the batch's own (the stack when the outer batch
   * began, or the first op's when none was set), followed by any other origin an op inside carried, so Store.from also
   * sees, say, a "migrate" write made inside a "remote" batch. Each op keeps its own stack in op.origins. */
  function drain() {
    const q = /** @type {{op: Op, origins: Origin[]}[]} */ (queue.filter(Boolean)); queue = []; const bo = batchOrigins; batchOrigins = null; coalesce = null;
    if (!q.length) return;
    const own = bo || q[0].origins; /** @type {Origin[]} */ const os = own.slice();
    for (const x of q) { for (const o of x.origins) if (!os.includes(o)) os.push(o); x.op.origins = x.origins; }
    dispatch({ seq: ++seq, origin: own[own.length - 1], origins: os, at: Date.now(), ops: q.map(x => x.op) });
  }

  /**
   * Run fn and deliver every write inside it as one change set when the outer batch ends (nested batches join it).
   * Records are placed at once; storage (PERSIST) and every other listener see the writes at the end, also when fn throws.
   * With {coalesce: true} on the outer batch, the puts of one record inside it are delivered as one op: the record as it is
   * at the end, with the prev of the first put (so op.fields is every field changed in the batch), touch if any put
   * touched, and the origins of all of them. A delete drops the record's queued put (the purge supersedes it) and ends
   * the run. Interceptors still see every put. For bulk
   * writers (imports) that save a record several times: every listener (CRDT clocks, storage, the undo journal) works once.
   * @template T
   * @param {() => T} fn
   * @param {{coalesce?: boolean}} [opts]
   * @returns {T}
   */
  function batch(fn, opts) {
    if (depth++ === 0) { batchOrigins = stack.length ? stack.slice() : null; coalesce = opts && opts.coalesce ? new Map() : null; }
    try { return fn(); } finally { if (--depth === 0) drain(); }
  }

  /**
   * Apply writes that come from another device (sync): withOrigin("remote") + one batch of puts and deletes written as
   * they are (touch false: updatedAt kept, nothing asks for a render). ops: {coll, rec} (place and write the record),
   * {coll, kind: "delete", id, ts?} or {coll, kind: "delete", rec: {id, deletedAt}} (drop it; the backend records a
   * tombstone), {coll: "settings", patch} (merge the keys into the bound settings object and write it). Returns the
   * number of ops applied.
   * @param {{coll: Coll, kind?: "put"|"delete", rec?: any, id?: string, ts?: number, patch?: Record<string, any>}[]} ops
   */
  function applyRemote(ops) {
    const list = Array.isArray(ops) ? ops.filter(o => o && o.coll) : [];
    if (!list.length) return 0;
    const run = () => batch(() => list.forEach(o => {
      if (o.coll === "settings") {
        const st = getState ? getState() : null; if (!st || !st.settings) return;
        if (o.patch && typeof o.patch === "object") Object.assign(st.settings, o.patch);
        put("settings", st.settings, { touch: false });
      } else if (o.kind === "delete") del(o.coll, o.rec && o.rec.id != null ? o.rec : { id: o.id, deletedAt: o.ts || Date.now() });
      else if (o.rec) put(o.coll, o.rec, { touch: false, place: true });
    }));
    if (origin() === "remote") run(); else withOrigin("remote", run); // applySnapshot already runs as "remote"
    return list.length;
  }

  /**
   * @param {Op} o
   * @param {Origin[]} os
   */
  function commit(o, os) {
    if (depth) {
      if (coalesce && isRec(o.coll) && o.id != null && o.kind !== "replace") {
        const k = o.coll + "\u0000" + o.id; const at = coalesce.get(k);
        if (o.kind === "delete") { if (at !== undefined) { const was = /** @type {{op: Op, origins: Origin[]}} */ (queue[at]); queue[at] = null; os = was.origins.concat(os.filter(x => !was.origins.includes(x))); } coalesce.delete(k); } // a purge supersedes the record's queued put
        else if (at !== undefined) {
          const was = /** @type {{op: Op, origins: Origin[]}} */ (queue[at]); queue[at] = null;
          const p0 = was.op.prev; if (p0 === undefined) delete o.prev; else o.prev = p0;
          if (was.op.touch) o.touch = true;
          const next = committed[/** @type {RecColl} */ (o.coll)].get(o.id); /** @type {string[] | null | undefined} */ let memo;
          Object.defineProperty(o, "fields", { configurable: true, enumerable: false, get: () => (memo !== undefined ? memo : (memo = diffFields(p0, next))) });
          os = was.origins.concat(os.filter(x => !was.origins.includes(x)));
          coalesce.set(k, queue.length);
        } else coalesce.set(k, queue.length);
      }
      queue.push({ op: o, origins: os }); return;
    }
    dispatch({ seq: ++seq, origin: os[os.length - 1], origins: os, at: Date.now(), ops: [o] });
  }
  /**
   * @param {Op} o
   * @param {Origin[]} os
   */
  function runInterceptors(o, os) { for (const i of interceptors.slice()) { try { i.fn(o, os); } catch (e) { report(e); } if (o.reject) return; } }

  /**
   * Write a record. touch (saves): stamp updatedAt and place it after the interceptors. A put of a record already in the
   * state (persist*: written as it is) shows or hides it again in the views (its workspace may have changed).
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
    if (o.reject) { stats.rejected++; return false; } // an interceptor refused the write (js/tw-hooks.js: a before-hook rejected it); nothing is placed or stored
    if (isRec(coll) && o.id != null) {
      if (kind === "delete") remove(coll, o.id);
      else if (o.rec) {
        if (touch) o.rec.updatedAt = Date.now();
        if (touch || (opts && opts.place)) place(coll, o.rec);
        else if (own(canon[coll], o.id)) refresh(coll, o.id);
      }
      track(o);
    } else if (coll === "settings" && kind === "put" && o.rec) trackSettings(o);
    commit(o, os);
  }
  /**
   * Put a record in the state without writing it (saveTaskSoon's copy before its delayed save).
   * @param {Coll} coll
   * @param {any} rec
   */
  function place(coll, rec) {
    if (!isRec(coll) || !rec || rec.id == null) return;
    canon[coll][rec.id] = rec; refresh(coll, rec.id);
  }
  /** @param {RecColl} coll @param {string} id */
  function remove(coll, id) { if (own(canon[coll], id)) delete canon[coll][id]; refresh(coll, id); }

  /* ---------- committed JSON and changed fields (docs/REFACTOR-PLAN.md section 5, "diffing despite in-place mutation") ----
     Callers mutate a record and then save it, so the Store keeps the JSON of each record as it was last committed (written
     or reported stored): set when the record is first committed in this session, or at load for the collections that ask
     for it (Store.commitAtLoad: pages, whose flush diffs every page; tasks and projects (core.js), so the first local edit
     of a loaded record knows which fields it changed and js/crdt.js stamps only those). A record op carries `prev` (that
     JSON before this commit; absent on a first commit) and a lazy `fields` getter: the top-level keys whose JSON differs
     between `prev` and the record as committed (every key when there is no `prev`; null for a delete). Nothing is computed
     unless a listener reads it; storage and render never do. `_clk` (the per-field clocks js/crdt.js writes) is never a
     changed field: it is bookkeeping about the other fields.
     Memory: one flat JSON string per record (~8 MB for 10,000 typical tasks). A per-field digest (key + 53-bit hash) was
     measured at ~60% of that but three times slower to build at load, so the plain JSON stays (perf-budget.json holds). */
  /** @type {Record<RecColl, Map<string, string>>} */
  const committed = { tasks: new Map(), projects: new Map(), pages: new Map() };
  /** @type {Set<RecColl>} */
  const eager = new Set();
  /** @param {any} r @returns {string | undefined} */
  const J = r => { try { return JSON.stringify(r); } catch (e) { return undefined; } };
  /** Keys whose JSON differs between two committed JSON strings. @param {string | undefined} a @param {string | undefined} b @returns {string[]} */
  function diffFields(a, b) {
    let x = null, y = null; try { x = a ? JSON.parse(a) : null; y = b ? JSON.parse(b) : null; } catch (e) { /* unreadable */ }
    if (!y || typeof y !== "object") return [];
    if (!x || typeof x !== "object") return Object.keys(y).filter(k => k !== "_clk");
    const out = []; const ks = Object.keys(y); for (const k of Object.keys(x)) if (!own(y, k)) ks.push(k);
    for (const k of ks) if (k !== "_clk" && JSON.stringify(x[k]) !== JSON.stringify(y[k])) out.push(k);
    return out;
  }
  /** Record the op's record as committed; give the op prev and the lazy fields. @param {Op} o */
  function track(o) {
    const coll = o.coll; if (!isRec(coll) || o.id == null) return;
    const m = committed[coll]; const prev = m.get(o.id); const del = o.kind === "delete";
    /** @type {string | undefined} */ let next;
    if (del) m.delete(o.id); else { next = J(o.rec); if (next === undefined) m.delete(o.id); else m.set(o.id, next); }
    if (prev !== undefined) o.prev = prev;
    /** @type {string[] | null | undefined} */ let memo;
    Object.defineProperty(o, "fields", { configurable: true, enumerable: false, get: () => (memo !== undefined ? memo : (memo = del ? null : diffFields(prev, next))) });
  }
  /** A collection was replaced: keep what is known about records that stayed the same objects; record every record of an
   * eager collection. @param {RecColl} coll @param {Record<string, any>} before */
  function rebase(coll, before) {
    const old = committed[coll]; /** @type {Map<string, string>} */ const m = new Map(); const c = canon[coll];
    for (const id of Object.keys(c)) {
      const r = c[id]; if (!r || typeof r !== "object") continue;
      const was = old.get(id);
      if (was !== undefined && own(before, id) && before[id] === r) m.set(id, was);
      else if (eager.has(coll)) { const j = J(r); if (j !== undefined) m.set(id, j); }
    }
    committed[coll] = m;
  }
  /** Record a collection's records at load (and now): a later save knows what each one was. @param {RecColl} coll */
  function commitAtLoad(coll) {
    if (!isRec(coll) || eager.has(coll)) return;
    eager.add(coll); const m = committed[coll];
    for (const id of Object.keys(canon[coll])) { const r = canon[coll][id]; if (r && typeof r === "object" && !m.has(id)) { const j = J(r); if (j !== undefined) m.set(id, j); } }
  }
  /** Record a record's current state as committed without a write (js/crdt.js after it stamped the record's clocks, so
   * the clocks are not taken for an edit). Only for a record that is committed already. @param {RecColl} coll @param {any} rec */
  function recommit(coll, rec) {
    if (!isRec(coll) || !rec || rec.id == null || !committed[coll].has(rec.id)) return;
    const j = J(rec); if (j === undefined) committed[coll].delete(rec.id); else committed[coll].set(rec.id, j);
  }
  /* Settings ops carry `keys` the same way (refactor step 1.6): the top-level keys whose JSON differs from the settings as
     last committed (written, or loaded / replaced). The Store keeps one JSON string per top-level key, taken from what is
     stored (a settings object's own toJSON applies: js/wave5-big.js writes the shared values); `keys` is a lazy getter
     (every key on the first write when nothing was loaded). A replace op has no keys: it starts a new baseline. */
  /** @type {Map<string, string> | null} */
  let settingsCommitted = null;
  /** @param {any} st @returns {Map<string, string>} */
  function keyJSON(st) {
    /** @type {Map<string, string>} */ const m = new Map(); if (!st || typeof st !== "object") return m;
    let src = st; try { if (st.toJSON && st.toJSON.call) src = st.toJSON(); } catch (e) { src = st; }
    if (!src || typeof src !== "object") return m;
    for (const k of Object.keys(src)) { const j = J(src[k]); if (j !== undefined) m.set(k, j); }
    return m;
  }
  /** @param {Map<string, string> | null} a @param {Map<string, string>} b @returns {string[]} */
  function diffKeys(a, b) {
    if (!a) return [...b.keys()];
    const out = []; for (const [k, v] of b) if (a.get(k) !== v) out.push(k);
    for (const k of a.keys()) if (!b.has(k)) out.push(k);
    return out;
  }
  /** @param {Op} o */
  function trackSettings(o) {
    const prev = settingsCommitted; const next = keyJSON(o.rec); settingsCommitted = next;
    /** @type {string[] | undefined} */ let memo;
    Object.defineProperty(o, "keys", { configurable: true, enumerable: false, get: () => (memo !== undefined ? memo : (memo = diffKeys(prev, next))) });
  }
  /** The JSON of a settings key as last committed (undefined: unknown or absent). @param {string} k */
  const committedSetting = k => (settingsCommitted ? settingsCommitted.get(k) : undefined);

  /** The record's JSON as last committed (undefined: not committed in this session and not recorded at load). @param {RecColl} coll @param {string} id */
  const committedJSON = (coll, id) => (isRec(coll) ? committed[coll].get(id) : undefined);
  /** Ids with a committed JSON (deleted records drop out). @param {RecColl} coll @returns {string[]} */
  const committedIds = coll => (isRec(coll) ? [...committed[coll].keys()] : []);
  /** Whether the record differs from its committed JSON (a record never committed counts as changed). @param {RecColl} coll @param {any} rec */
  const dirty = (coll, rec) => !!rec && rec.id != null && isRec(coll) && J(rec) !== committedJSON(coll, rec.id);
  const REPLACEABLE = /** @type {Coll[]} */ (["settings", "tasks", "projects", "pages"]);
  /**
   * Replace whole collections (start-up load, a storage backend's live snapshot, restores, the sandbox): state =
   * {tasks?, projects?, pages?, settings?}. Nothing is written to storage (the data is stored already, or the caller
   * writes the records it means to keep); the change set carries one {kind: "replace", stored: true} op per collection,
   * settings first. Interceptors run before each collection is replaced and may add records to op.rec. A view of the
   * collection handed back (code that saved S.tasks and assigns it again) leaves the state as it is.
   * @param {Partial<Record<Coll, any>>} next
   * @param {{origin?: Origin}} [opts]
   */
  function replaceAll(next, opts) {
    if (opts && opts.origin) { const o = opts.origin; return withOrigin(o, () => replaceAll(next)); }
    if (!next) return;
    const os = origins(); /** @type {Op[]} */ const ops = [];
    for (const coll of REPLACEABLE) {
      if (!(coll in next) || !next[coll] || typeof next[coll] !== "object") continue;
      if (isRec(coll) && next[coll] !== canon[coll] && collOf(next[coll]) === coll) continue; // a view handed back: nothing changes
      /** @type {Op} */
      const o = { coll, kind: "replace", rec: next[coll], ts: Date.now(), touch: false, stored: true };
      runInterceptors(o, os);
      if (isRec(coll)) { const before = canon[coll]; canon[coll] = o.rec; rebuild(coll); rebase(coll, before); } else { const st = getState ? getState() : null; if (st) st[coll] = o.rec; settingsCommitted = keyJSON(o.rec); }
      ops.push(o); stats.replaces++;
    }
    batch(() => ops.forEach(o => commit(o, os)));
  }
  /** @param {RecColl} coll @param {string} id */
  const get = (coll, id) => (isRec(coll) && id != null && own(canon[coll], id) ? canon[coll][id] : undefined);
  /** @param {RecColl} coll @param {string} id */
  const has = (coll, id) => isRec(coll) && id != null && own(canon[coll], id);
  /** @param {RecColl} coll */
  const all = coll => canon[coll];
  /** @param {RecColl} coll */
  const records = coll => Object.values(canon[coll]).filter(r => r && typeof r === "object");
  /** The live canonical state (storage backends read it; do not write into it). */
  const state = () => ({ tasks: canon.tasks, projects: canon.projects, pages: canon.pages, settings: getState ? getState().settings : null });
  /** @type {{stage: "before"|"shape", fn: Function, prio: number, n: number}[]} */
  let snapHooks = [];
  /**
   * The records and the settings as plain objects (shallow copies of the maps). allWorkspaces (default true): every
   * workspace's records (the canonical maps), else the current views. sync: the snapshot a sync uploads
   * (js/sync.js syncLiveState): the "before" hooks run first (js/wave9-pages.js writes pages edited in place, js/org-extra.js
   * normalises), then each "shape" hook may return a replacement (js/org-extra.js copies the settings, js/wave5-big.js keeps
   * an isolated workspace apart), lowest priority first, then registration order.
   * @param {{allWorkspaces?: boolean, sync?: boolean}} [opts]
   */
  function snapshot(opts) {
    const o = opts || {}; const sync = !!o.sync;
    if (sync) for (const h of snapHooks) if (h.stage === "before") { try { h.fn(); } catch (e) { report(e); } }
    const src = o.allWorkspaces === false ? { tasks: view("tasks"), projects: view("projects"), pages: view("pages") } : canon;
    /** @type {any} */ let snap = { tasks: Object.assign({}, src.tasks), projects: Object.assign({}, src.projects), pages: Object.assign({}, src.pages), settings: getState ? getState().settings : null };
    if (sync) for (const h of snapHooks) if (h.stage === "shape") { try { const r = h.fn(snap); if (r && typeof r === "object") snap = r; } catch (e) { report(e); } }
    return snap;
  }
  /**
   * Register a sync-snapshot hook: "before" fn() runs before the snapshot is taken, "shape" fn(snap) → snap? after.
   * @param {"before"|"shape"} stage
   * @param {Function} fn
   * @param {number} [prio]
   * @returns {() => void} off
   */
  function snapshotHook(stage, fn, prio) {
    if ((stage !== "before" && stage !== "shape") || !isFn(fn)) throw new Error("Store.snapshotHook(\"before\"|\"shape\", fn, prio?)");
    const h = { stage, fn, prio: typeof prio === "number" ? prio : 0, n: ++order };
    snapHooks = snapHooks.concat(h).sort(byPrio);
    return () => { snapHooks = snapHooks.filter(x => x !== h); };
  }
  /** @param {any} obj */
  function expose(obj) {
    RECS.forEach(c => Object.defineProperty(obj, c, { get: () => view(c), set: v => replaceAll({ [c]: v }), enumerable: true, configurable: true }));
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
    if (o.coll === "settings") { if (o.rec && o.kind === "put") trackSettings(o); }
    else if (o.rec || o.kind === "delete") track(o);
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

  return { ORIGINS, PRIO, put, delete: del, place, replaceAll, applyRemote, visible: isVisible, committed: committedJSON, committedIds, dirty, commitAtLoad, recommit, committedSetting, get, has, all, records, view, setView, addViewFilter, refreshView, withView, state, snapshot, snapshotHook, collOf, expose,
    withOrigin, batch, on, intercept, note, bind, origin, origins, from, stats };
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
