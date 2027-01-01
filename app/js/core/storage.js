/* Trellis storage seam. Loaded before core.js.
 *
 * A storage backend implements:
 *   { kind, init() → Promise<{tasks, projects, pages, settings}>, putTask(t), deleteTask(id, ts?), putProject(p), deleteProject(id, ts?),
 *     putPage(p), deletePage(id, ts?), putSettings(s), subscribe?(onChange({tasks?, projects?, pages?, settings?})), flush?() }
 * Pages (document pages, js/notes/pages.js + js/notes/pages-store.js) are a record collection like tasks and projects:
 * localStorage blob key "pages", IndexedDB object store "pages" (schema version 2), claude.ai db collection ws/pages.
 * Op log (CRDT step 1, js/sync/crdt.js TrellisCrdt.oplog; CONTRACT.md "Op log"): every backend also has
 *   putOps(entries), delOps(ids), readOps() → Promise<entry[]>
 * for this device's log of local change sets ({id: hlc, at, ops}): IndexedDB object store "oplog" (keyPath id, schema
 * version 3: the upgrade only adds the store, existing data is untouched), localStorage key "trellis-oplog-v1" (a JSON
 * array; in IndexedDB "trellis-web" once the blob moved there), claude.ai db collection ws/oplog (doc id = hlc). The log is
 * bounded by its owner and best effort: a failed log write never fails a save.
 * `settings` from init/subscribe is the raw stored object (or null when nothing is stored); core merges it over defaults.
 *
 * Built-ins:
 *   ClaudeDbStorage      — claude.ai `db` capability (the artifact, signed in). Live snapshots via subscribe().
 *   LocalStorageStorage  — one JSON blob in localStorage (the artifact signed out, the plain web page; legacy key kept);
 *                          moves itself to IndexedDB "trellis-web" when the blob outgrows the quota (wave 12).
 *   IndexedDbStorage     — object stores tasks/projects/kv; used when window.TRELLIS_PLATFORM is set (desktop/android/ios/pwa).
 *
 * Device meta (deviceId, device name, sync tombstones, sync settings) is per device and never part of synced settings:
 * it lives in localStorage (mirrored into IndexedDB "kv/meta" on native/PWA builds).
 *
 * Loading: a classic script tag in index.html before store.js and core.js (global TrellisStorage: the backends, choose(),
 * device meta and tombstones); Node: module.exports. No ACT handlers, hooks or settings.
 * Tests: test/oplog.test.js, test/storage-full.smoke.js, test/sync-merge.test.js, test/crdt-converge.test.js,
 * test/wave9-pages.test.js, test/live-upload-switch.smoke.js, test/platform.smoke.js, test/fixes-data.test.js.
 */
"use strict";
/** @typedef {{ or(text: any, fallback: any, opts?: any): any }} SafeJ the part of lib/sync-merge.js safeJSON used here */
/** @typedef {Record<string, any>} Rec a record map or a loose object */
/** @typedef {{ putTask?(t: Task): any, deleteTask(id: string, ts?: number): any, putProject?(p: Project): any, deleteProject(id: string, ts?: number): any, putPage?(g: Page): any, deletePage(id: string, ts?: number): any, putSettings?(s: Settings): any, putOps?(entries: any): any, delOps?(ids: any): any, subscribe?(fn: (part: Rec) => void): any, _replaceAll?(d: Rec): any, [k: string]: any }} Backend what a backend object literal may hold (the header lists the contract) */
const TrellisStorage = (() => {
  // @ts-ignore: a page global (lib/sync-merge.js loads first), required in Node
  /** @type {SafeJ} */
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const LS_KEY = "trellis-tasks-v1";
  const META_KEY = "trellis-device-v1";
  const OPLOG_KEY = "trellis-oplog-v1";
  /** A failed write, passed to the reporter core.js sets (api.reportWrite = reportSaveError; none in Node). Set, not probed,
   * so the bundler keeps this file and core.js in one start-up chunk. @param {any} e @param {string} w @param {number} [q] quiet */
  const rse = (e, w, q) => { if (api.reportWrite) api.reportWrite(e, w, q); };
  const IDB_VERSION = 3; // v2: + "pages"; v3: + "oplog" (CRDT step 1)
  /** Entries as stored: objects with a string id (anything else is dropped on read). */
  const validOps = /** @param {any} list @returns {any[]} */ list => (Array.isArray(list) ? list.filter(e => e && typeof e === "object" && typeof e.id === "string" && Array.isArray(e.ops)) : []);
  const TOMBSTONE_TTL = 90 * 864e5;
  const clone = /** @param {any} o */ o => JSON.parse(JSON.stringify(o));
  const hasLS = () => { try { return typeof localStorage !== "undefined" && !!localStorage; } catch (e) { return false; } };

  /* ---------- device meta ---------- */
  let /** @type {any} device meta (a loose object) once read */ metaObj = null, /** @type {((m: Rec) => void) | null} */ metaMirror = null;
  /** The device meta object, read once from localStorage (META_KEY; empty when missing or unreadable) and then kept in
   * memory. */
  /** @returns {Rec} */
  function loadMeta() {
    if (metaObj) return metaObj;
    metaObj = {};
    if (hasLS()) { try { metaObj = SJ.or(localStorage.getItem(META_KEY), {}) || {}; } catch (e) { metaObj = {}; } }
    return metaObj;
  }
  /** Write the device meta to localStorage (a failure is reported) and hand a copy to the IndexedDB mirror when one is set. */
  function saveMeta() {
    if (hasLS()) { try { localStorage.setItem(META_KEY, JSON.stringify(metaObj)); } catch (e) { rse(e, "meta"); } }
    if (metaMirror) { try { metaMirror(clone(metaObj)); } catch (e) { /* only a second copy: localStorage has the meta */ } }
  }
  /* Workspace isolation (js/projects/workspace-isolation.js, CONTRACT.md "Workspace isolation"): while a workspace with its own sync target
     is open on this device (meta.workspace + meta.wsConf[id].sync === "own"), these sync keys read and write "ws:<id>:<key>",
     so its sync target, credentials, encryption and sync bookkeeping are its own. Other keys are shared. */
  const WS_KEYS = ["sync", "webdav", "syncEnc", "syncEncKeys", "settingsTrack", "settingsTombstones", "tombstones", "settingsEdits", "syncGroups", "syncHistory", "gxDropbox", "gxMs", "gxAutoSync", "w5dServer", "gxSources", "gxSourcesAuto", "gxPkce"];
  /** The key prefix of the open workspace when it syncs on its own ("ws:<id>:"); empty for the default or a shared
   * workspace. */
  function wsPrefix() { const o = loadMeta(); const w = o.workspace; const c = w && w !== "default" && o.wsConf && o.wsConf[w]; return c && c.sync === "own" ? "ws:" + w + ":" : ""; }
  const mk = /** @param {string} k */ k => (WS_KEYS.includes(k) ? wsPrefix() + k : k);
  /** Tombstones recorded in this task, not yet in the meta: resolved meta key → Map(id → deleted at). @type {Map<string, Map<string, number>> | null} */
  let tbPending = null;
  const meta = {
    /** @param {string} k @param {any} [def] */
    get(k, def) { if (tbPending) flushTombstones(); const v = loadMeta()[mk(k)]; return v === undefined ? def : v; },
    /** @param {string} k @param {any} v */
    set(k, v) { if (tbPending) flushTombstones(); loadMeta()[mk(k)] = v; saveMeta(); return v; },
    /** @param {string} k @param {Rec} obj */
    patch(k, obj) { const cur = Object.assign({}, meta.get(k) || {}, obj); return meta.set(k, cur); },
    all() { if (tbPending) flushTombstones(); const o = clone(loadMeta()); const p = wsPrefix(); if (p) WS_KEYS.forEach(k => { if (o[p + k] === undefined) delete o[k]; else o[k] = o[p + k]; }); return o; },
    wsPrefix, WS_KEYS,
    /** @param {Rec} o */
    _replace(o) { metaObj = o || {}; },
  };
  /** This device's id from device meta, made and stored on first use. */
  function deviceId() {
    let id = meta.get("deviceId");
    if (!id) { id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); meta.set("deviceId", id); }
    return id;
  }
  /* A purge records a tombstone. The purges of one task (undoing a 5,000-task import) are written to the device meta
     once, at the end of the task or on the next meta read / write, whichever comes first: one copy of the map and one
     write each was quadratic (8 s for 5,000, Taskwarrior round-2 bug 11). */
  /** @param {string} id @param {number} [ts] */
  function recordTombstone(id, ts) {
    const k = mk("tombstones");
    if (!tbPending) { tbPending = new Map(); queueMicrotask(flushTombstones); }
    let m = tbPending.get(k); if (!m) tbPending.set(k, (m = new Map()));
    m.set(id, Math.max(m.get(id) || 0, ts || Date.now()));
  }
  /** Write the pending sync tombstones into device meta (newest time per id kept) and drop those older than
   * TOMBSTONE_TTL. */
  function flushTombstones() {
    const p = tbPending; tbPending = null; if (!p) return;
    const now = Date.now(); const o = loadMeta();
    p.forEach((m, k) => {
      const tb = Object.assign({}, o[k] || {}); m.forEach((ts, id) => { tb[id] = Math.max(tb[id] || 0, ts); });
      Object.keys(tb).forEach(x => { if (now - tb[x] > TOMBSTONE_TTL) delete tb[x]; });
      o[k] = tb;
    });
    saveMeta();
  }
  /** Wrap a backend's deleteTask / deleteProject / deletePage so each deletion also records a sync tombstone (ts: its
   * time). Returns the same object. */
  const withTombstones = /** @param {Backend} store @returns {any} */ store => Object.assign(store, {
    deleteTask: (orig => /** @param {string} id @param {number} [ts] */ (id, ts) => { recordTombstone(id, ts); return orig(id); })(store.deleteTask),
    deleteProject: (orig => /** @param {string} id @param {number} [ts] */ (id, ts) => { recordTombstone(id, ts); return orig(id); })(store.deleteProject),
    deletePage: (orig => /** @param {string} id @param {number} [ts] */ (id, ts) => { recordTombstone(id, ts); return orig(id); })(store.deletePage),
  });

  /* ---------- localStorage: one blob, debounced; moves itself to IndexedDB when the blob outgrows the quota ---------- */
  /* Wave 12 (round-9 audit): one localStorage blob stops saving at roughly 10,000 tasks (the per-origin quota), and every
     later edit was lost on reload. Now a quota error moves the data to IndexedDB (database "trellis-web", the same
     per-record stores as the native builds) and marks localStorage with BACKEND_KEY = "idb", so the next load reads
     IndexedDB. When the data shrinks well below the quota again (SHRINK_BELOW), the load moves it back to the blob.
     Each move writes the new place completely before the old one is dropped. "Storage is full" is reported only when
     IndexedDB fails too (or is missing). The backend keeps kind "local"; where() says which store is in use. */
  const BACKEND_KEY = "trellis-backend-v1";
  const WEB_IDB = "trellis-web";
  const SHRINK_BELOW = 1024 * 1024; // characters of JSON
  /** The localStorage backend: the whole library as one JSON blob, written 250 ms after a change (and on flush). On a
   * quota error it moves the data to IndexedDB "trellis-web" and marks BACKEND_KEY, and moves it back at load when it
   * has shrunk; the op log lives under its own key until then. opts: getState, indexedDB, idbName, onWriteError.
   * @param {any} [opts] */
  function LocalStorageStorage(opts = {}) {
    const getState = opts.getState || (() => ({ tasks: {}, projects: {}, settings: {} }));
    const idbFactory = opts.indexedDB !== undefined ? opts.indexedDB : (globalThis.indexedDB || null);
    let /** @type {any} */ timer = null, dirty = false;
    /** "ls" (the blob) | "moving" (copying into IndexedDB; writes queue there) | "idb" */
    let mode = "ls", /** @type {any} */ idb = null, /** @type {any} */ idbErr = null, /** @type {any} the move in progress */ moving = null;
    const report = /** @param {any} e */ e => { if (opts.onWriteError) opts.onWriteError(e); };
    const inner = () => idb || (idb = IndexedDbStorage({ name: opts.idbName || WEB_IDB, indexedDB: idbFactory, noMeta: true, adoptLocal: false, noTombstones: true,
      onWriteError: /** @param {any} e */ e => { idbErr = e; if (mode === "idb") report(e); } }));
    const marked = () => { try { return hasLS() && localStorage.getItem(BACKEND_KEY) === "idb"; } catch (e) { return false; } };
    const snapshot = () => { const s = getState(); return { tasks: s.tasks || {}, projects: s.projects || {}, pages: s.pages || {}, settings: s.settings || null }; };
    const save = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 250); };
    /** Copy everything into IndexedDB, then point the next load there and free localStorage. Rejects (and stays on the blob) on failure. */
    /** @param {any} cause */
    function moveToIdb(cause) {
      if (moving) return moving;
      if (!idbFactory) return Promise.reject(cause || new Error("IndexedDB unavailable"));
      mode = "moving"; idbErr = null; const st = inner();
      moving = st._open().then(() => st._replaceAll(snapshot())).then(() => {
        if (idbErr) throw idbErr;
        try { localStorage.setItem(BACKEND_KEY, "idb"); } catch (e) { localStorage.removeItem(LS_KEY); localStorage.setItem(BACKEND_KEY, "idb"); }
        try { localStorage.removeItem(LS_KEY); } catch (e) { /* the marker wins at load */ }
        mode = "idb"; moving = null; dirty = false;
      }).catch(/** @param {any} e */ e => { mode = "ls"; moving = null; dirty = true; throw (cause || e); });
      return moving;
    }
    // flush() writes only when a save is pending (pagehide calls it; data written by someone else is left alone otherwise)
    function flush() {
      if (frozen) return;
      if (opsTimer) opsFlush(); // the op log (below)
      if (mode !== "ls") return moving || inner().flush();
      clearTimeout(timer); timer = null; if (!dirty || !hasLS()) return; dirty = false;
      try { localStorage.setItem(LS_KEY, JSON.stringify(snapshot())); }
      catch (/** @type {any} */ e) {
        if (!(e && (e.code === 22 || e.code === 1014 || e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED")) || !idbFactory) { report(e); return; }
        return moveToIdb(e).catch(/** @param {any} err */ err => report(err)); // the blob outgrew localStorage: IndexedDB, or "Storage is full" when that fails too
      }
    }
    /** Small data in IndexedDB goes back to the blob (written first; IndexedDB is cleared only after the marker is gone). */
    /** @param {any} d */
    function maybeMoveBack(d) {
      if (!hasLS() || Object.keys(d.tasks).length + Object.keys(d.pages).length > 4000) return;
      let json; try { json = JSON.stringify(d); } catch (e) { return; }
      if (json.length >= SHRINK_BELOW) return;
      try { localStorage.setItem(LS_KEY, json); localStorage.removeItem(BACKEND_KEY); }
      catch (e) { try { if (marked()) localStorage.removeItem(LS_KEY); } catch (x) { /* stays in IndexedDB */ } return; }
      mode = "ls"; inner()._replaceAll({ tasks: {}, projects: {}, pages: {}, settings: null });
    }
    const via = /** @param {string} k @param {any} rec */ (k, rec) => { if (mode === "ls") save(); else inner()[k](rec); };
    /* op log: its own localStorage key while the data is the blob (kept in memory, written 250 ms after a change and on
       flush); IndexedDB "trellis-web" once the data moved there (entries still under the key move over on the next read).
       Best effort: a full localStorage drops the log write silently, it never reports a failed save. */
    /** @type {any[] | null} */ let opsMem = null; let /** @type {any} */ opsTimer = null;
    const lsOps = () => { if (opsMem) return opsMem; let l = []; if (hasLS()) { try { l = validOps(SJ.or(localStorage.getItem(OPLOG_KEY), [])); } catch (e) { l = []; } } return (opsMem = l); };
    const opsFlush = () => { clearTimeout(opsTimer); opsTimer = null; if (!opsMem || !hasLS() || frozen) return; try { if (opsMem.length) localStorage.setItem(OPLOG_KEY, JSON.stringify(opsMem)); else localStorage.removeItem(OPLOG_KEY); } catch (e) { /* best effort */ } };
    const lsOpsWrite = /** @param {any[]} list */ list => { opsMem = list; clearTimeout(opsTimer); opsTimer = setTimeout(opsFlush, 250); };
    return withTombstones({
      kind: "local",
      where: () => (mode === "ls" ? "localStorage" : "indexeddb"),
      async init() {
        let o = null; if (hasLS()) { try { o = SJ.or(localStorage.getItem(LS_KEY), null, { maxDepth: 1024 }); } catch (e) { o = null; } }
        if (marked() && idbFactory) {
          try {
            const d = await inner().init(); mode = "idb";
            maybeMoveBack(d);
            return d;
          } catch (e) { if (!o) throw e; /* IndexedDB is unreadable: the last blob is all there is */ }
        }
        return { tasks: (o && o.tasks) || {}, projects: (o && o.projects) || {}, pages: (o && o.pages) || {}, settings: (o && o.settings) || null };
      },
      putTask: t => via("putTask", t), deleteTask: id => via("deleteTask", id), putProject: p => via("putProject", p), deleteProject: id => via("deleteProject", id),
      putPage: g => via("putPage", g), deletePage: id => via("deletePage", id), putSettings: s => via("putSettings", s), flush,
      putOps(entries) {
        const list = validOps(entries); if (!list.length) return;
        if (mode !== "ls") return inner().putOps(list);
        const cur = lsOps(); const last = cur.length ? cur[cur.length - 1].id : "";
        if (list.every(e => e.id > last)) lsOpsWrite(cur.concat(list)); // appends in HLC order: the usual case
        else { const m = new Map(cur.map(e => [e.id, e])); list.forEach(e => m.set(e.id, e)); lsOpsWrite([...m.values()].sort((a, b) => (a.id < b.id ? -1 : 1))); }
      },
      delOps(ids) {
        const del = new Set(Array.isArray(ids) ? ids : []); if (!del.size) return;
        const left = lsOps(); if (left.some(e => del.has(e.id))) lsOpsWrite(left.filter(e => !del.has(e.id)));
        if (mode !== "ls") return inner().delOps([...del]);
      },
      async readOps() {
        const ls = lsOps().slice(); if (mode === "ls") return ls;
        const db = await inner().readOps();
        if (ls.length) { await inner().putOps(ls); lsOpsWrite([]); opsFlush(); }
        const m = new Map(db.map(/** @param {any} e */ e => [e.id, e])); ls.forEach(e => m.set(e.id, e));
        return [...m.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
      },
      _moveToIdb: () => moveToIdb(null),
    });
  }

  /* ---------- IndexedDB: per-record stores (native / PWA) ---------- */
  /** @param {any} [opts] */
  function IndexedDbStorage(opts = {}) {
    const name = opts.name || "trellis";
    const idb = opts.indexedDB || (typeof indexedDB !== "undefined" ? indexedDB : null);
    /** @type {Promise<IDBDatabase> | null} */ let dbp = null;
    const req2p = idbReq;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((res, rej) => {
        if (!idb) { rej(new Error("IndexedDB unavailable")); return; }
        const r = idb.open(name, IDB_VERSION); // v2: + "pages"; v3: + "oplog"
        // every upgrade (from nothing, v1 or v2) only creates the stores that are missing: existing records stay as they are
        r.onupgradeneeded = () => { const d = r.result; ["tasks", "projects", "pages", "oplog"].forEach(s => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "id" }); }); if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv"); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      return dbp;
    }
    /* A put's record is copied as it is queued (JSON: a settings object's toJSON applies), not when the queue is written:
       a bulk import queued thousands of records while a transaction was open and copied them all in one 0.5 s task after
       it (Taskwarrior round-2 bug 11); queued, each copy falls in the write that made it. */
    /** @type {any[][]} */ const queue = []; let /** @type {Promise<void> | null} */ flushing = null;
    const queued = /** @param {any[]} op */ op => (op[1] === "put" ? [op[0], op[1], clone(op[2]), op[3]] : op);
    /** @param {any[]} op */
    function enqueue(op) { if (frozen) return Promise.resolve(); queue.push(queued(op)); if (!flushing) flushing = Promise.resolve().then(drain); return flushing; }
    async function drain() {
      let d; try { d = await open(); } catch (e) { queue.length = 0; flushing = null; if (opts.onWriteError) opts.onWriteError(e); return; }
      while (queue.length) {
        const ops = queue.splice(0, queue.length);
        await new Promise((res, rej) => {
          // strict durability (flushed to disk before complete) for the op log and the device meta (sync bookkeeping)
          const tx = d.transaction(["tasks", "projects", "pages", "kv", "oplog"], "readwrite", ops.some(o => o[0] === "oplog" || o[3] === "meta") ? { durability: "strict" } : {});
          const /** @type {Record<string, IDBObjectStore>} */ oss = {}; ops.forEach(([store, kind, v, key]) => { if (kind === "noop") return; const os = oss[store] || (oss[store] = tx.objectStore(store)); if (kind === "put") os.put(v, key); else if (kind === "clear") os.clear(); else os.delete(key); });
          tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
        }).catch(e => { if (opts.onWriteError) opts.onWriteError(e); });
      }
      flushing = null;
    }
    if (!opts.noMeta) metaMirror = /** @param {Rec} m */ m => enqueue(["kv", "put", m, "meta"]);
    return (opts.noTombstones ? (/** @param {any} x */ x => x) : withTombstones)({
      kind: "indexeddb",
      async init() {
        const d = await open();
        const tx = d.transaction(["tasks", "projects", "pages", "kv"], "readonly");
        /** @type {[any[], any[], any[], any, any]} */
        const [ts, ps, gs, settings, m] = await Promise.all([req2p(tx.objectStore("tasks").getAll()), req2p(tx.objectStore("projects").getAll()), req2p(tx.objectStore("pages").getAll()), req2p(tx.objectStore("kv").get("settings")), req2p(tx.objectStore("kv").get("meta"))]);
        if (m && !Object.keys(loadMeta()).length) { meta._replace(m); saveMeta(); }
        /** @type {Rec} */ const tasks = {}, /** @type {Rec} */ projects = {}, /** @type {Rec} */ pages = {}; ts.forEach(t => { tasks[t.id] = t; }); ps.forEach(p => { projects[p.id] = p; }); gs.forEach(g => { pages[g.id] = g; });
        if (opts.adoptLocal !== false && !ts.length && !ps.length && !settings && hasLS()) {
          // first run of an app build on an origin that used the browser fallback: adopt that data once
          try { const o = SJ.or(localStorage.getItem(LS_KEY), null); if (o && (Object.keys(o.tasks || {}).length || Object.keys(o.projects || {}).length)) {
            Object.values(o.tasks || {}).forEach(t => { tasks[t.id] = t; enqueue(["tasks", "put", t]); });
            Object.values(o.projects || {}).forEach(p => { projects[p.id] = p; enqueue(["projects", "put", p]); });
            Object.values(o.pages || {}).forEach(g => { pages[g.id] = g; enqueue(["pages", "put", g]); });
            if (o.settings) enqueue(["kv", "put", o.settings, "settings"]);
            return { tasks, projects, pages, settings: o.settings || null };
          } } catch (e) { rse(e, "adopt"); }
        }
        return { tasks, projects, pages, settings: settings || null };
      },
      putTask: t => enqueue(["tasks", "put", t]), deleteTask: id => enqueue(["tasks", "del", null, id]),
      putProject: p => enqueue(["projects", "put", p]), deleteProject: id => enqueue(["projects", "del", null, id]),
      putPage: g => enqueue(["pages", "put", g]), deletePage: id => enqueue(["pages", "del", null, id]),
      putSettings: s => enqueue(["kv", "put", s, "settings"]),
      putOps: entries => { validOps(entries).forEach(e => queue.push(queued(["oplog", "put", e]))); return enqueue(["oplog", "noop"]); },
      delOps: ids => { (Array.isArray(ids) ? ids : []).forEach(id => { if (typeof id === "string") queue.push(["oplog", "del", null, id]); }); return enqueue(["oplog", "noop"]); },
      async readOps() {
        await (flushing || Promise.resolve()); // queued log writes first
        const d = await open();
        const list = await req2p(d.transaction(["oplog"], "readonly").objectStore("oplog").getAll());
        return validOps(list).sort((a, b) => (a.id < b.id ? -1 : 1));
      },
      flush: () => flushing || Promise.resolve(),
      _open: open,
      /** Close the connection once queued writes are done (a database that is being deleted). */
      _close: () => Promise.resolve(flushing).then(() => dbp && dbp.then(d => { d.close(); dbp = null; }, () => {})),
      /** Replace every record (tasks, projects, pages, settings) in one queued transaction; resolves when written. */
      _replaceAll(d) {
        ["tasks", "projects", "pages"].forEach(st => { queue.push([st, "clear"]); Object.values(d[st] || {}).forEach(r => queue.push(queued([st, "put", r]))); });
        return enqueue(d.settings ? ["kv", "put", d.settings, "settings"] : ["kv", "del", null, "settings"]);
      },
    });
  }

  /* ---------- claude.ai db capability (live snapshots; wraps the original core code) ---------- */
  /** @param {any} opts */
  function ClaudeDbStorage(opts) {
    const { db, uid } = opts;
    const current = opts.current || (() => ({ tasks: {}, projects: {} }));
    const keepLocal = opts.keepLocal || (() => false);
    const ws = db.doc(`data/users/${uid}/ws`);
    const tasksCol = ws.collection("tasks"), projCol = ws.collection("projects"), pagesCol = ws.collection("pages"), settingsDoc = db.doc(`data/users/${uid}/settings`);
    let /** @type {any} */ opsCol = null; const oplog = () => { if (!opsCol) opsCol = ws.collection("oplog"); return opsCol; }; // CRDT step 1: opened on first use
    const /** @type {Rec} */ inflight = {}, /** @type {Rec} */ pendingW = {};
    /* Write journal: task/project writes not yet acknowledged by the db are mirrored to localStorage (on pagehide via
       flush(), else within a second), so a capture made just before the tab closes is re-sent on the next load. */
    const JKEY = "trellis-db-journal-v1:" + uid;
    let /** @type {Rec} */ journal = {}; let /** @type {any} */ jTimer = null, jSeq = 0;
    if (hasLS()) { try { journal = SJ.or(localStorage.getItem(JKEY), {}) || {}; } catch (e) { journal = {}; } }
    Object.values(journal).forEach(j => { if (j) j.seq = 0; });
    const replayFrom = clone(journal);
    function jSave() {
      clearTimeout(jTimer); jTimer = null; if (!hasLS()) return;
      try { if (Object.keys(journal).length) localStorage.setItem(JKEY, JSON.stringify(journal)); else localStorage.removeItem(JKEY); } catch (e) { rse(e, "journal", 1); } // the database write reports its own failure
    }
    const jLater = () => { if (!jTimer) jTimer = setTimeout(jSave, 1000); };
    /** @param {any} ref @param {any} data @param {any} [jr] */
    function dbWrite(ref, data, jr) {
      const key = ref.path;
      if (jr) { journal[key] = { c: jr.c, id: jr.id, data: data || null, at: Date.now(), seq: ++jSeq }; jLater(); }
      if (inflight[key]) { pendingW[key] = { ref, data }; return; }
      inflight[key] = true;
      const seq = journal[key] ? journal[key].seq : null;
      const p = data ? ref.set(clone(data)) : ref.delete();
      Promise.resolve(p).then(() => { if (journal[key] && journal[key].seq === seq && !pendingW[key]) { delete journal[key]; jLater(); } }, e => { if (opts.onWriteError) opts.onWriteError(e); })
        .finally(() => { inflight[key] = false; if (pendingW[key]) { const n = pendingW[key]; delete pendingW[key]; dbWrite(n.ref, n.data); } });
    }
    /** Re-send journaled writes that the stored data doesn't have yet (newer updatedAt, or a delete of an older doc). */
    /** @param {any} state */
    function replay(state) {
      Object.keys(journal).forEach(k => { if (!journal[k] || !journal[k].seq) delete journal[k]; }); // entries from the last session
      jLater();
      Object.values(replayFrom).forEach(j => {
        if (!j || !j.id || (j.c !== "t" && j.c !== "p" && j.c !== "g")) return;
        const coll = j.c === "t" ? state.tasks : j.c === "g" ? (state.pages = state.pages || {}) : state.projects; const col = j.c === "t" ? tasksCol : j.c === "g" ? pagesCol : projCol; const remote = coll[j.id];
        if (j.data) { if (!remote || (remote.updatedAt || 0) < (j.data.updatedAt || 0)) { coll[j.id] = j.data; dbWrite(col.doc(j.id), j.data, j); } }
        else if (remote && (remote.updatedAt || 0) <= j.at) { delete coll[j.id]; dbWrite(col.doc(j.id), null, j); }
      });
    }
    const busy = /** @param {any} ref */ ref => !!(inflight[ref.path] || pendingW[ref.path]);
    let /** @type {any} */ listener = null, resolved = false;
    /** @type {any} */
    const latest = { tasks: {}, projects: {}, pages: {}, settings: null };
    return withTombstones({
      kind: "db",
      init() {
        return new Promise((resolve, reject) => {
          const got = { t: false, p: false, g: false, s: false };
          const emit = /** @param {any} part */ part => {
            if (resolved) { if (listener) listener(part); return; }
            Object.assign(latest, part);
            if (got.t && got.p && got.g && got.s) { resolved = true; try { replay(latest); } catch (e) { rse(e, "journal"); } resolve(latest); }
          };
          const onErr = /** @param {any} e */ e => { if (!resolved) reject(e || new Error("load failed")); else if (opts.onError) opts.onError(e); };
          tasksCol.onSnapshot(/** @param {any} snap */ snap => {
            const cur = resolved ? current().tasks : latest.tasks; const /** @type {Rec} */ next = {};
            snap.docs.forEach(/** @param {any} d */ d => { const r = tasksCol.doc(d.id); next[d.id] = (busy(r) || keepLocal(d.id)) && cur[d.id] ? cur[d.id] : d.data(); });
            Object.keys(cur).forEach(id => { if (!next[id] && busy(tasksCol.doc(id))) next[id] = cur[id]; });
            got.t = true; emit({ tasks: next });
          }, onErr);
          projCol.onSnapshot(/** @param {any} snap */ snap => {
            const cur = resolved ? current().projects : latest.projects; const /** @type {Rec} */ next = {};
            snap.docs.forEach(/** @param {any} d */ d => { const r = projCol.doc(d.id); next[d.id] = busy(r) && cur[d.id] ? cur[d.id] : d.data(); });
            got.p = true; emit({ projects: next });
          }, onErr);
          const pagesOff = /** @param {any} e */ e => { if (!got.g) { got.g = true; emit({ pages: {} }); } else if (opts.onError) opts.onError(e); }; // a db without the pages collection must not block the load
          try {
            pagesCol.onSnapshot(/** @param {any} snap */ snap => {
              const cur = resolved ? (current().pages || {}) : latest.pages; const /** @type {Rec} */ next = {};
              snap.docs.forEach(/** @param {any} d */ d => { const r = pagesCol.doc(d.id); next[d.id] = busy(r) && cur[d.id] ? cur[d.id] : d.data(); });
              Object.keys(cur).forEach(id => { if (!next[id] && busy(pagesCol.doc(id))) next[id] = cur[id]; });
              got.g = true; emit({ pages: next });
            }, pagesOff);
          } catch (e) { pagesOff(e); }
          settingsDoc.onSnapshot(/** @param {any} snap */ snap => {
            const skip = busy(settingsDoc); got.s = true;
            if (skip && resolved) return;
            emit({ settings: snap.exists ? snap.data() : null });
          }, onErr);
        });
      },
      /** @param {any} fn */
      subscribe(fn) { listener = fn; },
      putTask: t => dbWrite(tasksCol.doc(t.id), t, { c: "t", id: t.id }), deleteTask: id => dbWrite(tasksCol.doc(id), null, { c: "t", id }),
      putProject: p => dbWrite(projCol.doc(p.id), p, { c: "p", id: p.id }), deleteProject: id => dbWrite(projCol.doc(id), null, { c: "p", id }),
      putPage: g => dbWrite(pagesCol.doc(g.id), g, { c: "g", id: g.id }), deletePage: id => dbWrite(pagesCol.doc(id), null, { c: "g", id }),
      putSettings: s => dbWrite(settingsDoc, s),
      putOps: entries => { try { validOps(entries).forEach(e => dbWrite(oplog().doc(e.id), e)); } catch (e) { /* best effort */ } },
      delOps: ids => { try { (Array.isArray(ids) ? ids : []).forEach(id => { if (typeof id === "string") dbWrite(oplog().doc(id), null); }); } catch (e) { /* best effort */ } },
      /** One snapshot of ws/oplog (the subscription ends at once; nothing after 5 s or on an error: []). */
      readOps() {
        return new Promise(resolve => {
          let /** @type {any} */ off = null, done = false;
          const finish = /** @param {any[]} list */ list => { if (done) return; done = true; clearTimeout(t); try { if (off && off.call) off(); } catch (e) { /* closed */ } resolve(validOps(list).sort((a, b) => (a.id < b.id ? -1 : 1))); };
          const t = setTimeout(() => finish([]), 5000);
          try { off = oplog().onSnapshot(/** @param {any} snap */ snap => finish((snap && snap.docs ? snap.docs : []).map(/** @param {any} d */ d => d.data())), () => finish([])); } catch (e) { finish([]); }
          if (done && off && off.call) { try { off(); } catch (e) { /* closed */ } }
        });
      },
      flush: jSave, // synchronous: called on pagehide (js/core/flush-pending-writes.js)
    });
  }

  /* ---------- encryption at rest (js/security/atrest.js, lib/atrest.js; CONTRACT.md "Encryption at rest") ----------
     While localStorage holds the wrap record (ATREST_KEY) the library is sealed in IndexedDB "trellis-atrest": choose()
     returns a stand-in whose init() loads the at-rest code, waits for the lock passphrase and resolves with the opened
     library; writes made before that wait in order. Another tab turning it on or off freezes this tab's writes and
     reloads it. */
  const ATREST_KEY = "trellis-atrest-v1";
  /** An IndexedDB request as a promise of its result. @param {IDBRequest} r */
  const idbReq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const atRestOn = () => { try { return hasLS() && !!localStorage.getItem(ATREST_KEY); } catch (e) { return false; } };
  /** TrellisAtRest (js/security/atrest.js) while it holds the data key, else null: side stores seal and open through it. */
  const atRest = () => { const A = globalThis.TrellisAtRest; return A && A.active() ? A : null; };
  /** @type {Promise<any> | null} */ let atRestP = null;
  /** Load lib/atrest.js, js/security/atrest-side.js and js/security/atrest.js once, in order → window.TrellisAtRest (a failed load lets the next call
   * try again). */
  function loadAtRest() {
    const g = /** @type {any} */ (globalThis);
    if (g.TrellisAtRest) return Promise.resolve(g.TrellisAtRest);
    return atRestP || (atRestP = ["lib/atrest.js", "js/security/atrest-side.js", "js/security/atrest.js"].reduce((p, src) => p.then(() => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = () => res(undefined); s.onerror = () => { atRestP = null; rej(new Error(src)); }; document.head.appendChild(s); })), Promise.resolve()).then(() => g.TrellisAtRest));
  }
  /** The stand-in backend while the library is sealed (see above): writes queue until the sealed store is open. */
  /** @param {any} o */
  function AtRestBoot(o) {
    /** @type {any} */ let real = null; let /** @type {any[][] | null} */ q = [];
    /** @type {any} */
    const px = { kind: o.platform ? "indexeddb" : "local", sealed: true, where: () => "sealed",
      async init() { const A = await loadAtRest(); real = await A.boot(o); const d = await real.init(); const w = q || []; q = null; w.forEach(([k, a]) => real[k](...a)); return d; },
      readOps: () => (real ? real.readOps() : Promise.resolve([])), flush: () => (real && real.flush ? real.flush() : Promise.resolve()), clear: () => (real && real.clear ? real.clear() : Promise.resolve()), close: () => (real && real.close ? real.close() : Promise.resolve()) };
    ["putTask", "deleteTask", "putProject", "deleteProject", "putPage", "deletePage", "putSettings", "putOps", "delOps"].forEach(k => { px[k] = (/** @type {any[]} */ ...a) => { if (real && !q) return real[k](...a); if (q) q.push([k, a]); }; });
    return withTombstones(px);
  }
  let frozen = false;
  /** Stop every library write of this page (another tab changed where the library lives; this page reloads). */
  const freeze = () => { frozen = true; };
  if (globalThis.addEventListener) globalThis.addEventListener("storage", e => { if (e.key !== ATREST_KEY) return; freeze(); if (!api.noReload) location.reload(); });

  /** Pick a backend. platform: window.TRELLIS_PLATFORM ("desktop"|"android"|"ios"|"pwa") → IndexedDB; else claude db; else
   * localStorage. With the at-rest wrap record present (and o.atrest !== false) the sealed stand-in (AtRestBoot). */
  /** @param {any} [o] */
  function choose(o = {}) {
    if (o.atrest !== false) api.opts = o;
    if (!(o.db && o.uid) && o.atrest !== false && atRestOn()) return AtRestBoot(o);
    if (o.platform) return IndexedDbStorage(o);
    if (o.db && o.uid) return ClaudeDbStorage(o);
    return LocalStorageStorage(o);
  }
  /** @type {any} */
  const api = { LocalStorageStorage, IndexedDbStorage, ClaudeDbStorage, choose, meta, deviceId, recordTombstone, withTombstones, loadAtRest, freeze, frozen: () => frozen, atRestOn, atRest, idbReq, LS_KEY, META_KEY, OPLOG_KEY, IDB_VERSION, BACKEND_KEY, WEB_IDB, ATREST_KEY, TOMBSTONE_TTL, current: null, opts: null, noReload: false };
  return api;
})();
if (typeof window !== "undefined") window.TrellisStorage = TrellisStorage;
if (typeof module !== "undefined") module.exports = TrellisStorage;
