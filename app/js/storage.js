// @ts-check
/* Trellis storage seam. Loaded before core.js.
 *
 * A storage backend implements:
 *   { kind, init() → Promise<{tasks, projects, pages, settings}>, putTask(t), deleteTask(id, ts?), putProject(p), deleteProject(id, ts?),
 *     putPage(p), deletePage(id, ts?), putSettings(s), subscribe?(onChange({tasks?, projects?, pages?, settings?})), flush?() }
 * Pages (document pages, js/appflowy-pages.js + js/wave9-pages.js) are a record collection like tasks and projects:
 * localStorage blob key "pages", IndexedDB object store "pages" (schema version 2), claude.ai db collection ws/pages.
 * `settings` from init/subscribe is the raw stored object (or null when nothing is stored); core merges it over defaults.
 *
 * Built-ins:
 *   ClaudeDbStorage      — claude.ai `db` capability (the artifact, signed in). Live snapshots via subscribe().
 *   LocalStorageStorage  — one JSON blob in localStorage (the artifact, signed out; legacy key kept).
 *   IndexedDbStorage     — object stores tasks/projects/kv; used when window.TRELLIS_PLATFORM is set (desktop/android/ios/pwa).
 *
 * Device meta (deviceId, device name, sync tombstones, sync settings) is per device and never part of synced settings:
 * it lives in localStorage (mirrored into IndexedDB "kv/meta" on native/PWA builds).
 */
"use strict";
const TrellisStorage = (() => {
  const LS_KEY = "trellis-tasks-v1";
  const META_KEY = "trellis-device-v1";
  const TOMBSTONE_TTL = 90 * 864e5;
  const clone = o => JSON.parse(JSON.stringify(o));
  const hasLS = () => { try { return typeof localStorage !== "undefined" && !!localStorage; } catch (e) { return false; } };

  /* ---------- device meta ---------- */
  let metaObj = null, metaMirror = null;
  function loadMeta() {
    if (metaObj) return metaObj;
    metaObj = {};
    if (hasLS()) { try { metaObj = JSON.parse(localStorage.getItem(META_KEY) || "{}") || {}; } catch (e) { metaObj = {}; } }
    return metaObj;
  }
  function saveMeta() {
    if (hasLS()) { try { localStorage.setItem(META_KEY, JSON.stringify(metaObj)); } catch (e) {} }
    if (metaMirror) { try { metaMirror(clone(metaObj)); } catch (e) {} }
  }
  /* Workspace isolation (js/wave5-big.js, CONTRACT.md "Workspace isolation"): while a workspace with its own sync target
     is open on this device (meta.workspace + meta.wsConf[id].sync === "own"), these sync keys read and write "ws:<id>:<key>",
     so its sync target, credentials, encryption and sync bookkeeping are its own. Other keys are shared. */
  const WS_KEYS = ["sync", "webdav", "syncEnc", "syncEncKeys", "settingsTrack", "settingsTombstones", "tombstones", "syncGroups", "syncHistory", "gxDropbox", "gxMs", "gxAutoSync", "w5dServer", "gxSources", "gxSourcesAuto", "gxPkce"];
  function wsPrefix() { const o = loadMeta(); const w = o.workspace; const c = w && w !== "default" && o.wsConf && o.wsConf[w]; return c && c.sync === "own" ? "ws:" + w + ":" : ""; }
  const mk = k => (WS_KEYS.includes(k) ? wsPrefix() + k : k);
  const meta = {
    get(k, def) { const v = loadMeta()[mk(k)]; return v === undefined ? def : v; },
    set(k, v) { loadMeta()[mk(k)] = v; saveMeta(); return v; },
    patch(k, obj) { const cur = Object.assign({}, loadMeta()[mk(k)] || {}, obj); return meta.set(k, cur); },
    all() { const o = clone(loadMeta()); const p = wsPrefix(); if (p) WS_KEYS.forEach(k => { if (o[p + k] === undefined) delete o[k]; else o[k] = o[p + k]; }); return o; },
    wsPrefix, WS_KEYS,
    _replace(o) { metaObj = o || {}; },
  };
  function deviceId() {
    let id = meta.get("deviceId");
    if (!id) { id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); meta.set("deviceId", id); }
    return id;
  }
  function recordTombstone(id, ts) {
    const now = Date.now(); const tb = Object.assign({}, meta.get("tombstones", {}));
    tb[id] = Math.max(tb[id] || 0, ts || now);
    Object.keys(tb).forEach(k => { if (now - tb[k] > TOMBSTONE_TTL) delete tb[k]; });
    meta.set("tombstones", tb);
  }
  const withTombstones = store => Object.assign(store, {
    deleteTask: (orig => (id, ts) => { recordTombstone(id, ts); return orig(id); })(store.deleteTask),
    deleteProject: (orig => (id, ts) => { recordTombstone(id, ts); return orig(id); })(store.deleteProject),
    deletePage: (orig => (id, ts) => { recordTombstone(id, ts); return orig(id); })(store.deletePage),
  });

  /* ---------- localStorage: one blob, debounced ---------- */
  function LocalStorageStorage(opts = {}) {
    const getState = opts.getState || (() => ({ tasks: {}, projects: {}, settings: {} }));
    let timer = null, dirty = false;
    const save = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 250); };
    // flush() writes only when a save is pending (pagehide calls it; data written by someone else is left alone otherwise)
    function flush() { clearTimeout(timer); timer = null; if (!dirty || !hasLS()) return; dirty = false; try { const s = getState(); localStorage.setItem(LS_KEY, JSON.stringify({ tasks: s.tasks, projects: s.projects, pages: s.pages || {}, settings: s.settings })); } catch (e) { if (opts.onWriteError) opts.onWriteError(e); } }
    return withTombstones({
      kind: "local",
      init() {
        let o = null; if (hasLS()) { try { const raw = localStorage.getItem(LS_KEY); if (raw) o = JSON.parse(raw); } catch (e) { o = null; } }
        return Promise.resolve({ tasks: (o && o.tasks) || {}, projects: (o && o.projects) || {}, pages: (o && o.pages) || {}, settings: (o && o.settings) || null });
      },
      putTask: save, deleteTask: save, putProject: save, deleteProject: save, putPage: save, deletePage: save, putSettings: save, flush,
    });
  }

  /* ---------- IndexedDB: per-record stores (native / PWA) ---------- */
  function IndexedDbStorage(opts = {}) {
    const name = opts.name || "trellis";
    const idb = opts.indexedDB || (typeof indexedDB !== "undefined" ? indexedDB : null);
    let dbp = null;
    const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((res, rej) => {
        if (!idb) { rej(new Error("IndexedDB unavailable")); return; }
        const r = idb.open(name, 2); // v2: + "pages"
        r.onupgradeneeded = () => { const d = r.result; ["tasks", "projects", "pages"].forEach(s => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "id" }); }); if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv"); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      return dbp;
    }
    const queue = []; let flushing = null;
    function enqueue(op) { queue.push(op); if (!flushing) flushing = Promise.resolve().then(drain); return flushing; }
    async function drain() {
      const d = await open();
      while (queue.length) {
        const ops = queue.splice(0, queue.length);
        await new Promise((res, rej) => {
          const tx = d.transaction(["tasks", "projects", "pages", "kv"], "readwrite");
          ops.forEach(([store, kind, v, key]) => { const os = tx.objectStore(store); if (kind === "put") os.put(clone(v), key); else os.delete(key); });
          tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
        }).catch(e => { if (opts.onWriteError) opts.onWriteError(e); });
      }
      flushing = null;
    }
    metaMirror = m => enqueue(["kv", "put", m, "meta"]);
    return withTombstones({
      kind: "indexeddb",
      async init() {
        const d = await open();
        const tx = d.transaction(["tasks", "projects", "pages", "kv"], "readonly");
        const [ts, ps, gs, settings, m] = await Promise.all([req2p(tx.objectStore("tasks").getAll()), req2p(tx.objectStore("projects").getAll()), req2p(tx.objectStore("pages").getAll()), req2p(tx.objectStore("kv").get("settings")), req2p(tx.objectStore("kv").get("meta"))]);
        if (m && !Object.keys(loadMeta()).length) { meta._replace(m); saveMeta(); }
        const tasks = {}, projects = {}, pages = {}; ts.forEach(t => { tasks[t.id] = t; }); ps.forEach(p => { projects[p.id] = p; }); gs.forEach(g => { pages[g.id] = g; });
        if (!ts.length && !ps.length && !settings && hasLS()) {
          // first run of an app build on an origin that used the browser fallback: adopt that data once
          try { const o = JSON.parse(localStorage.getItem(LS_KEY) || "null"); if (o && (Object.keys(o.tasks || {}).length || Object.keys(o.projects || {}).length)) {
            Object.values(o.tasks || {}).forEach(t => { tasks[t.id] = t; enqueue(["tasks", "put", t]); });
            Object.values(o.projects || {}).forEach(p => { projects[p.id] = p; enqueue(["projects", "put", p]); });
            Object.values(o.pages || {}).forEach(g => { pages[g.id] = g; enqueue(["pages", "put", g]); });
            if (o.settings) enqueue(["kv", "put", o.settings, "settings"]);
            return { tasks, projects, pages, settings: o.settings || null };
          } } catch (e) {}
        }
        return { tasks, projects, pages, settings: settings || null };
      },
      putTask: t => enqueue(["tasks", "put", t]), deleteTask: id => enqueue(["tasks", "del", null, id]),
      putProject: p => enqueue(["projects", "put", p]), deleteProject: id => enqueue(["projects", "del", null, id]),
      putPage: g => enqueue(["pages", "put", g]), deletePage: id => enqueue(["pages", "del", null, id]),
      putSettings: s => enqueue(["kv", "put", s, "settings"]),
      flush: () => flushing || Promise.resolve(),
      _open: open,
    });
  }

  /* ---------- claude.ai db capability (live snapshots; wraps the original core code) ---------- */
  function ClaudeDbStorage(opts) {
    const { db, uid } = opts;
    const current = opts.current || (() => ({ tasks: {}, projects: {} }));
    const keepLocal = opts.keepLocal || (() => false);
    const ws = db.doc(`data/users/${uid}/ws`);
    const tasksCol = ws.collection("tasks"), projCol = ws.collection("projects"), pagesCol = ws.collection("pages"), settingsDoc = db.doc(`data/users/${uid}/settings`);
    const inflight = {}, pendingW = {};
    /* Write journal: task/project writes not yet acknowledged by the db are mirrored to localStorage (on pagehide via
       flush(), else within a second), so a capture made just before the tab closes is re-sent on the next load. */
    const JKEY = "trellis-db-journal-v1:" + uid;
    let journal = {}; let jTimer = null, jSeq = 0;
    if (hasLS()) { try { journal = JSON.parse(localStorage.getItem(JKEY) || "{}") || {}; } catch (e) { journal = {}; } }
    Object.values(journal).forEach(j => { if (j) j.seq = 0; });
    const replayFrom = clone(journal);
    function jSave() {
      clearTimeout(jTimer); jTimer = null; if (!hasLS()) return;
      try { if (Object.keys(journal).length) localStorage.setItem(JKEY, JSON.stringify(journal)); else localStorage.removeItem(JKEY); } catch (e) {}
    }
    const jLater = () => { if (!jTimer) jTimer = setTimeout(jSave, 1000); };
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
    const busy = ref => !!(inflight[ref.path] || pendingW[ref.path]);
    let listener = null, resolved = false;
    const latest = { tasks: {}, projects: {}, pages: {}, settings: null };
    return withTombstones({
      kind: "db",
      init() {
        return new Promise((resolve, reject) => {
          const got = { t: false, p: false, g: false, s: false };
          const emit = part => {
            if (resolved) { if (listener) listener(part); return; }
            Object.assign(latest, part);
            if (got.t && got.p && got.g && got.s) { resolved = true; try { replay(latest); } catch (e) {} resolve(latest); }
          };
          const onErr = e => { if (!resolved) reject(e || new Error("load failed")); else if (opts.onError) opts.onError(e); };
          tasksCol.onSnapshot(snap => {
            const cur = resolved ? current().tasks : latest.tasks; const next = {};
            snap.docs.forEach(d => { const r = tasksCol.doc(d.id); next[d.id] = (busy(r) || keepLocal(d.id)) && cur[d.id] ? cur[d.id] : d.data(); });
            Object.keys(cur).forEach(id => { if (!next[id] && busy(tasksCol.doc(id))) next[id] = cur[id]; });
            got.t = true; emit({ tasks: next });
          }, onErr);
          projCol.onSnapshot(snap => {
            const cur = resolved ? current().projects : latest.projects; const next = {};
            snap.docs.forEach(d => { const r = projCol.doc(d.id); next[d.id] = busy(r) && cur[d.id] ? cur[d.id] : d.data(); });
            got.p = true; emit({ projects: next });
          }, onErr);
          const pagesOff = e => { if (!got.g) { got.g = true; emit({ pages: {} }); } else if (opts.onError) opts.onError(e); }; // a db without the pages collection must not block the load
          try {
            pagesCol.onSnapshot(snap => {
              const cur = resolved ? (current().pages || {}) : latest.pages; const next = {};
              snap.docs.forEach(d => { const r = pagesCol.doc(d.id); next[d.id] = busy(r) && cur[d.id] ? cur[d.id] : d.data(); });
              Object.keys(cur).forEach(id => { if (!next[id] && busy(pagesCol.doc(id))) next[id] = cur[id]; });
              got.g = true; emit({ pages: next });
            }, pagesOff);
          } catch (e) { pagesOff(e); }
          settingsDoc.onSnapshot(snap => {
            const skip = busy(settingsDoc); got.s = true;
            if (skip && resolved) return;
            emit({ settings: snap.exists ? snap.data() : null });
          }, onErr);
        });
      },
      subscribe(fn) { listener = fn; },
      putTask: t => dbWrite(tasksCol.doc(t.id), t, { c: "t", id: t.id }), deleteTask: id => dbWrite(tasksCol.doc(id), null, { c: "t", id }),
      putProject: p => dbWrite(projCol.doc(p.id), p, { c: "p", id: p.id }), deleteProject: id => dbWrite(projCol.doc(id), null, { c: "p", id }),
      putPage: g => dbWrite(pagesCol.doc(g.id), g, { c: "g", id: g.id }), deletePage: id => dbWrite(pagesCol.doc(id), null, { c: "g", id }),
      putSettings: s => dbWrite(settingsDoc, s),
      flush: jSave, // synchronous: called on pagehide (js/fixes-data.js)
    });
  }

  /** Pick a backend. platform: window.TRELLIS_PLATFORM ("desktop"|"android"|"ios"|"pwa") → IndexedDB; else claude db; else localStorage. */
  function choose(o = {}) {
    if (o.platform) return IndexedDbStorage(o);
    if (o.db && o.uid) return ClaudeDbStorage(o);
    return LocalStorageStorage(o);
  }
  const api = { LocalStorageStorage, IndexedDbStorage, ClaudeDbStorage, choose, meta, deviceId, recordTombstone, LS_KEY, META_KEY, TOMBSTONE_TTL, current: null };
  return api;
})();
if (typeof window !== "undefined") window.TrellisStorage = TrellisStorage;
if (typeof module !== "undefined") module.exports = TrellisStorage;
