/* Encryption at rest behind the app lock (prefix atrest, strings atrest.*; CONTRACT.md "Encryption at rest",
 * docs/SECURITY-MODEL.md "App lock"). Asked for at the first start (js/security/atrest-setup.js);
 * also Settings → General → App lock → "Encrypt this device's data with the lock
 * passphrase" (passphrase locks only: a 4–12 digit PIN is too small a search space to protect data on disk).
 *
 * Loaded on demand: by js/core/storage.js (`loadAtRest`) when the wrap record exists at start, and with the app lock
 * (js/core/ui-base.js `appLock`). The pure crypto is lib/atrest.js (AtRestCore).
 *
 * When on, the library (tasks, projects, pages, settings, the op log) lives in IndexedDB "trellis-atrest" as sealed records
 * {id, s} (AES-256-GCM under the data key, associated data "<collection>|<id>"); automatic backups on the device are sealed
 * (js/io/backups.js), and so are AI chats, the notifications inbox and other small stores (js/security/atrest-side.js);
 * recovery snapshots stay in memory for the session (js/io/recovery-snapshots.js). The data key is
 * wrapped by a key derived from the lock passphrase (lib/atrest.js), and optionally also by a key derived from the lock
 * passkey's WebAuthn PRF output (addPrf / unlockPrf; the passphrase wrap stays the fallback). At start nothing is read
 * until the passphrase or that passkey opens the key (the lock screen: js/security/applock.js); S.ready stays false, so sync, reminders and backups wait.
 * Locking a page that holds the key flushes the writes and reloads it, so the key and the plaintext leave memory.
 *
 * Moving the library (enable / disable) is crash-safe: the wrap record's `state` says which copy is whole.
 *   "enabling": the plain copy is whole (writes go to both); a start in this state drops the sealed copy and opens plainly.
 *   "on": the sealed copy is whole; plain leftovers are erased after every unlock.
 *   "disabling": the sealed copy is still whole (writes go to both); a start in this state opens sealed and treats it as on.
 * The switch to the new copy is the single write of the record (commit), after the new copy was read back and compared.
 *
 * API: TrellisAtRest = {boot(o), unlock(passphrase), waiting(), on(), active(), enable(passphrase), disable(passphrase),
 *   rewrap(old, new), prfSalt(id), newPrfSalt(), addPrf(pass, id, salt, out), dropPrf(), unlockPrf(id, out), drop(),
 *   sealText(aad, text), openText(aad, s), html(lockRec), available(), stats, test}.
 * Tests: test/atrest.smoke.js (AR5-xx), test/atrest.test.js (ARU-xx). */
"use strict";
(function () {
  if (window.TrellisAtRest) return;
  const W = window, C = AtRestCore, TS = TrellisStorage; // lib/atrest.js, js/core/storage.js
  const T = /** @param {string} k @param {any} [v] */ (k, v) => I18n.t("atrest." + k, v); // js/i18n/i18n.js loads before js/core/storage.js
  const lsGet = /** @param {string} k */ k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = /** @param {string} k @param {string | null} v */ (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const readRec = () => C.norm(SafeJSON.or(lsGet(C.KEY), null));
  const writeRec = /** @param {any} r */ r => { lsSet(C.KEY, r ? JSON.stringify(r) : null); try { bc && bc.postMessage("moved"); } catch (e) { /* */ } };
  const code = /** @param {string} c */ c => Object.assign(new Error(c), { code: c });
  /** The live backend: core's `store` (js/core/core.js), or TrellisStorage.current before core runs. */
  const curStore = () => { try { return store; } catch (e) { return TS.current; } };
  const parse = /** @param {any} s */ s => SafeJSON.or(s, null, { maxDepth: 1024 });
  const COLLS = ["tasks", "projects", "pages"];
  /** @type {Record<string, string>} */
  const PUT = { tasks: "putTask", projects: "putProject", pages: "putPage" }, /** @type {Record<string, string>} */ DEL = { tasks: "deleteTask", projects: "deleteProject", pages: "deletePage" };
  const METHODS = ["putTask", "deleteTask", "putProject", "deleteProject", "putPage", "deletePage", "putSettings", "putOps", "delOps"];
  /** @type {{ pause: any, noReload: boolean, failVerify: boolean }} */
  const test = { pause: null, noReload: false, failVerify: false }; // failVerify: the copy's check fails (the rollback smoke checks)
  const stats = { opened: 0, dropped: 0, unlockMs: 0, deriveMs: 0 };
  /** @type {any} */
  let resolveKey = null; const keyP = new Promise(r => { resolveKey = r; });
  /** @type {{ key: any, waiting: boolean, notice: string, busy: string, msg?: string, err?: boolean }} */
  const live = { key: null, waiting: false, notice: "", busy: "" };
  /** @type {BroadcastChannel | null} */
  let bc = null; try { bc = new BroadcastChannel("trellis-atrest"); bc.onmessage = TrellisInbound.guard("bc.atrest", { type: "literal", value: "moved" }, () => { TS.freeze(); if (!test.noReload) location.reload(); }); } catch (e) { /* the storage event does it too (js/core/storage.js) */ }

  /* ---------------------------------------------------------------- the sealed store */
  /** A storage backend over `inner` (an IndexedDbStorage without tombstones) that seals every record with the data key
   * (resolved from kp) before it is written and opens them at init. Writes are chained so they land in order; flush()
   * resolves once every queued write has reached IndexedDB. o: onWriteError, kind, afterInit(data) (awaited after a
   * successful init). */
  /** @param {any} inner @param {Promise<any>} kp @param {any} [o] */
  function Sealed(inner, kp, o = {}) {
    let chain = Promise.resolve(), /** @type {any} */ key = null;
    const K = async () => key || (key = await kp);
    const run = /** @param {() => any} fn */ fn => { const j = chain.then(fn); chain = j.catch(e => { if (o.onWriteError) o.onWriteError(e); }); return j; };
    const sealRec = /** @param {string} coll @param {any} r */ async (coll, r) => ({ id: r.id, s: await C.seal(await K(), coll + "|" + r.id, JSON.stringify(r)) });
    const openRec = /** @param {string} coll @param {any} r */ async (coll, r) => { const v = parse(await C.open(key, coll + "|" + r.id, r.s)); if (!v || v.id !== r.id) throw code("mismatch"); return v; };
    const okOps = /** @param {any} list @returns {any[]} */ list => (Array.isArray(list) ? list.filter(e => e && typeof e.id === "string" && Array.isArray(e.ops)) : []);
    /** [id, JSON] pairs of op-log entries → sealed entries ({id, ops: [], s}: the empty ops keep IndexedDbStorage's check). */
    const sealOps = /** @param {string[][]} pairs */ pairs => Promise.all(pairs.map(async ([id, json]) => ({ id, ops: [], s: await C.seal(await K(), "oplog|" + id, json) })));
    const opPairs = /** @param {any} list */ list => okOps(list).map(e => [e.id, JSON.stringify(e)]);
    /** Open every record of a collection in slices (parallel within a slice); records that don't open are dropped. */
    /** @param {string} coll @param {any[]} recs @param {Record<string, any>} out */
    async function openAll(coll, recs, out) {
      for (let i = 0; i < recs.length; i += 1000) {
        await Promise.all(recs.slice(i, i + 1000).map(r => (r && typeof r.s === "string" ? openRec(coll, r) : Promise.reject(code("plain"))).then(v => { out[r.id] = v; stats.opened++; }, () => { stats.dropped++; })));
      }
    }
    /** @type {any} */
    const st = {
      kind: o.kind || "indexeddb", sealed: true, where: () => "sealed",
      async init() {
        await K(); const t0 = Date.now(); const d = await inner.init();
        /** @type {any} */
        const out = { tasks: {}, projects: {}, pages: {}, settings: null };
        for (const c of COLLS) await openAll(c, Object.values(d[c] || {}), out[c]);
        if (d.settings && typeof d.settings.s === "string") { try { out.settings = parse(await C.open(key, "settings|s", d.settings.s)); } catch (e) { stats.dropped++; } }
        stats.unlockMs = Date.now() - t0;
        if (o.afterInit) await o.afterInit(out);
        return out;
      },
      putSettings: /** @param {any} s */ s => { const json = JSON.stringify(s); return run(async () => inner.putSettings({ s: await C.seal(await K(), "settings|s", json) })); },
      putOps: /** @param {any} entries */ entries => { const pairs = opPairs(entries); if (pairs.length) return run(async () => inner.putOps(await sealOps(pairs))); },
      delOps: /** @param {any} ids */ ids => run(() => inner.delOps(ids)),
      async readOps() {
        await chain; const k = await K(); const out = [];
        for (const e of await inner.readOps()) { try { const v = parse(await C.open(k, "oplog|" + e.id, e.s)); if (v && v.id === e.id && Array.isArray(v.ops)) out.push(v); } catch (x) { stats.dropped++; } }
        return out;
      },
      flush: () => chain.then(() => inner.flush()),
      /** Replace every record and the settings with d's (sealed), in one IndexedDB transaction; ops are added (by id). */
      replaceAll: /** @param {any} d @param {any} ops */ (d, ops) => { const pairs = opPairs(ops); return run(async () => {
        /** @type {any} */
        const sd = { tasks: {}, projects: {}, pages: {}, settings: d.settings ? { s: await C.seal(await K(), "settings|s", JSON.stringify(d.settings)) } : null };
        for (const c of COLLS) for (const r of await Promise.all(Object.values(d[c] || {}).filter(r => r && r.id).map(r => sealRec(c, r)))) sd[c][r.id] = r;
        await inner._replaceAll(sd);
        if (pairs.length) await inner.putOps(await sealOps(pairs));
      }); },
      /** Remove every record, the settings and the op log. */
      clear: () => run(async () => { await inner._replaceAll({ tasks: {}, projects: {}, pages: {}, settings: null }); const ids = (await inner.readOps()).map(/** @param {any} e */ e => e.id); if (ids.length) await inner.delOps(ids); }),
      /** Close the database connection once every write is done. */
      close: () => chain.then(() => inner._close && inner._close()),
    };
    COLLS.forEach(c => {
      st[PUT[c]] = /** @param {any} r */ r => { const json = JSON.stringify(r), id = r.id; return run(async () => inner[PUT[c]]({ id, s: await C.seal(await K(), c + "|" + id, json) })); };
      st[DEL[c]] = /** @param {string} id */ id => run(() => inner[DEL[c]](id));
    });
    return st;
  }
  /** The sealed database's backend. */
  const sealedOver = /** @param {any} o @param {Promise<any>} kp @param {(d: any) => any} [after] */ (o, kp, after) => Sealed(TS.IndexedDbStorage({ name: C.DB, indexedDB: o.indexedDB, noMeta: !o.platform, adoptLocal: false, noTombstones: true, onWriteError: o.onWriteError }), kp, { kind: o.platform ? "indexeddb" : "local", onWriteError: o.onWriteError, afterInit: after });
  /** The plain backend js/core/storage.js would choose without encryption. */
  const plainOf = /** @param {any} o */ o => TS.choose(Object.assign({}, o, { atrest: false }));
  /** Writes go to a and b; reads and the result are a's (moving the library: a is the copy that counts until the commit). */
  /** @param {any} a @param {any} b */
  function tee(a, b) {
    /** @type {any} */
    const t = { kind: a.kind, where: () => (a.where ? a.where() : a.kind), readOps: () => a.readOps(), flush: () => Promise.all([a.flush && a.flush(), b.flush && b.flush()]) };
    METHODS.forEach(k => { t[k] = (/** @type {any[]} */ ...x) => { try { b[k](...x); } catch (e) { /* the other copy is checked before the commit */ } return a[k](...x); }; });
    return t;
  }

  /* ---------------------------------------------------------------- IndexedDB helpers */
  /** Open a database only if it exists (an open that would create it is aborted) → IDBDatabase or null. */
  const openExisting = /** @param {string} name @returns {Promise<IDBDatabase | null>} */ name => new Promise(res => {
    let /** @type {any} */ r, fresh = false; try { r = indexedDB.open(name); } catch (e) { return res(null); }
    r.onupgradeneeded = () => { fresh = true; try { r.transaction.abort(); } catch (e) { /* */ } };
    r.onsuccess = () => { if (fresh) { r.result.close(); return res(null); } res(r.result); };
    r.onerror = r.onblocked = () => res(null);
  });
  /** Clear the library stores of a plain database (tasks, projects, pages, oplog and the settings; device meta stays). */
  /** @param {string} name */
  async function clearPlainDb(name) {
    const db = await openExisting(name); if (!db) return;
    const have = ["tasks", "projects", "pages", "oplog", "kv"].filter(s => db.objectStoreNames.contains(s));
    if (have.length) await new Promise(/** @param {(v?: any) => void} res */ res => { const tx = db.transaction(have, "readwrite"); have.forEach(s => { if (s === "kv") tx.objectStore(s).delete("settings"); else tx.objectStore(s).clear(); }); tx.oncomplete = tx.onerror = tx.onabort = () => res(); });
    db.close();
  }
  /** Delete database name; resolves once it is gone, blocked or failed (never rejects). @param {string} name */
  const dropDb = name => new Promise(/** @param {(v?: any) => void} res */ res => { try { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = () => res(); } catch (e) { res(); } });
  const reqP = TS.idbReq;
  /** Run fn(tx) in one readwrite transaction over stores → resolves when it completes (false when it failed). */
  const txDo = /** @param {IDBDatabase} db @param {string[]} stores @param {(tx: IDBTransaction) => void} fn @returns {Promise<boolean>} */ (db, stores, fn) => new Promise(res => { const tx = db.transaction(stores, "readwrite"); fn(tx); tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); });
  /** Rewrite every row of store os in database name through conv (row → new row, or null to leave it) in one
   * transaction → the number rewritten. A row conv throws on stays as it is. */
  /** @param {string} name @param {string} os @param {(r: any) => any} conv */
  async function rowsTo(name, os, conv) {
    const db = await openExisting(name); if (!db) return 0;
    try {
      if (!db.objectStoreNames.contains(os)) return 0;
      /** @type {any[]} */
      const out = [];
      for (const r of (await reqP(db.transaction(os).objectStore(os).getAll())) || []) { try { const x = r && (await conv(r)); if (x) out.push(x); } catch (e) { /* stays */ } }
      if (out.length) await txDo(db, [os], tx => out.forEach(r => tx.objectStore(os).put(r)));
      return out.length;
    } finally { db.close(); }
  }
  /** Seal (on) or open (off) the automatic backups kept on this device (js/io/backups.js "trellis-autobackup-v1", field data). */
  const backupsTo = /** @param {boolean} on @param {CryptoKey} key */ (on, key) => rowsTo("trellis-autobackup-v1", "snaps", async r => (typeof r.data !== "string" || C.isSealed(r.data) === on ? null : Object.assign({}, r, { data: on ? await C.seal(key, "bk|" + r.id, r.data) : await C.open(key, "bk|" + r.id, r.data) })));
  /** Seal (on) or open (off) the page versions kept on this device (js/notes/docs-history.js "trellis-dochist": title and body → s). */
  const historyTo = /** @param {boolean} on @param {CryptoKey} key */ (on, key) => rowsTo("trellis-dochist", "v", async r => {
    if (on) return typeof r.s === "string" ? null : Object.assign({}, r, { title: "", body: "", s: await C.seal(key, "hist|" + r.id, JSON.stringify({ title: r.title, body: r.body })) });
    if (typeof r.s !== "string") return null;
    const x = parse(await C.open(key, "hist|" + r.id, r.s)) || {}; const o = Object.assign({}, r, { title: String(x.title || ""), body: String(x.body || "") }); delete o.s; return o;
  });
  /** Seal (on) or open (off) the large attachments kept on this device (js/tasks/attachments-large.js "trellis-w7d-files"):
   * each file's chunks and its record in one transaction, so a file is never half sealed. */
  /** @param {boolean} on @param {CryptoKey} key */
  async function filesTo(on, key) {
    const db = await openExisting("trellis-w7d-files"); if (!db) return 0;
    let n = 0;
    try {
      if (!db.objectStoreNames.contains("files") || !db.objectStoreNames.contains("chunks")) return 0;
      for (const m of (await reqP(db.transaction("files").objectStore("files").getAll())) || []) {
        if (!m || typeof m.id !== "string" || !!m.enc === on || !(m.n >= 1)) continue;
        /** @type {any[]} */
        const parts = [];
        try {
          for (let i = 0; i < m.n; i++) {
            const b = await reqP(db.transaction("chunks").objectStore("chunks").get(m.id + ":" + i)); if (!b) throw code("missing");
            const u = new Uint8Array(b instanceof Blob ? await b.arrayBuffer() : b), aad = "file|" + m.id + "|" + i; // bytes (older chunks: Blobs)
            parts.push(on ? await C.sealBytes(key, aad, u) : await C.openBytes(key, aad, u));
          }
        } catch (e) { continue; } // a file that is incomplete or doesn't open stays as it is
        const rec = Object.assign({}, m); if (on) rec.enc = 1; else delete rec.enc;
        if (await txDo(db, ["chunks", "files"], tx => { parts.forEach((b, i) => tx.objectStore("chunks").put(b, m.id + ":" + i)); tx.objectStore("files").put(rec); })) n++;
      }
    } finally { db.close(); }
    return n;
  }
  /** Erase every plain copy of the library this device may still hold (idempotent; run after enabling and after every
   * unlock while on): the localStorage blob, op log and backend marker, the plain IndexedDB stores, recovery snapshots;
   * automatic backups are sealed. */
  /** @param {CryptoKey} key */
  async function erasePlain(key) {
    const ls = ["trellis-tasks-v1", "trellis-oplog-v1", "trellis-backend-v1", "trellis-recovery-v1", "trellis-recovery-idb"];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("trellis-twb-undo-")) ls.push(k); } } catch (e) { /* */ } // the undo journal (js/taskwarrior/undo.js) stays in memory while on
    ls.forEach(k => lsSet(k, null));
    await clearPlainDb("trellis-web"); await clearPlainDb("trellis");
    await dropDb("trellis-recovery");
    await backupsTo(true, key); await filesTo(true, key); await historyTo(true, key);
  }
  /** test hook: wait where a test asked to stop (the migration's crash points) */
  const pause = /** @param {string} at */ async at => { if (test.pause && test.pause.at === at) await new Promise(() => {}); };

  /* ---------------------------------------------------------------- start, unlock, lock */
  /** Called by js/core/storage.js at start while the wrap record exists → the backend to load from. */
  /** @param {any} o */
  async function boot(o) {
    const r = readRec(); const plan = C.bootPlan(r); // lib/atrest.js (ARU-09)
    if (plan !== "sealed") { // no record, or turning it on was interrupted: the plain copy is whole
      if (plan === "interrupted") { await dropDb(C.DB); lsSet(C.KEY, null); live.notice = "interrupted"; }
      return plainOf(o);
    }
    live.waiting = true; hookSync(); AtRestSide.start(on); // js/security/atrest-side.js
    return sealedOver(o, keyP, async () => {
      await AtRestSide.open(live.key);
      live.waiting = false;
      const next = C.afterUnlock(readRec()); if (next) lsSet(C.KEY, JSON.stringify(next)); // turning it off was interrupted: the sealed copy stayed whole
      erasePlain(live.key).catch(() => {});
    });
  }
  /** Open the data key with the lock passphrase (throws {code: "wrong"}); the waiting start continues. */
  /** @param {string} pass */
  async function unlock(pass) {
    const r = readRec(); if (!r) throw code("gone");
    const t0 = Date.now(); const k = await C.unlock(r, pass); stats.deriveMs = Date.now() - t0;
    live.key = k; resolveKey(k); return true;
  }
  const on = () => { const r = readRec(); return !!r && r.state !== "enabling"; };
  const active = () => on() && !!live.key;
  /** The page holds the key: flush every write, then reload so the key and the plaintext leave memory (lock). */
  async function drop() {
    if (!live.key) return false;
    try { const s = curStore(); if (s && s.flush) await s.flush(); await AtRestSide.flush(); } catch (e) { /* reload anyway */ }
    try { await (W.TrellisVault && W.TrellisVault.flush && W.TrellisVault.flush()); } catch (e) { /* */ }
    live.key = null;
    if (!test.noReload) location.reload();
    return true;
  }
  let hooked = false;
  /** No sync while the library is sealed and closed (Hooks "sync:before"): there is nothing to sync from. */
  function hookSync() {
    if (hooked) return; hooked = true; // Hooks: js/core/ui-base.js, loaded before main.js starts the backend
    Hooks.on("sync:before", /** @param {any} c */ c => { if (!live.waiting) return; c.result = Promise.reject({ code: "locked", message: LX("atrest.syncLocked", "Unlock Trellis to sync: this device's data is encrypted.") }); return false; });
  }
  const sealText = /** @param {string} aad @param {string} text */ async (aad, text) => { if (!live.key) throw code("locked"); return C.seal(live.key, aad, text); };
  const openText = /** @param {string} aad @param {string} s */ async (aad, s) => (C.isSealed(s) ? (live.key ? C.open(live.key, aad, s) : Promise.reject(code("locked"))) : s);
  const sealBytes = /** @param {string} aad @param {Uint8Array<ArrayBuffer>} u */ async (aad, u) => { if (!live.key) throw code("locked"); return C.sealBytes(live.key, aad, u); };
  const openBytes = /** @param {string} aad @param {Uint8Array<ArrayBuffer>} u */ async (aad, u) => { if (!live.key) throw code("locked"); return C.openBytes(live.key, aad, u); };

  /* ---------------------------------------------------------------- turning it on and off */
  /** Whether this page can encrypt its library: IndexedDB and WebCrypto, a local backend (not the claude.ai host
   * database), not the sandbox. */
  const available = () => { try { const s = curStore(); return !!(W.indexedDB && W.crypto && W.crypto.subtle && s && s.kind !== "db" && !Sandbox.active); } catch (e) { return false; } };
  /** Put backend s in place of the current one (core's `store`). */
  const useStore = /** @param {any} s */ s => { Sandbox.useStore(s); TS.current = s; }; // core's store swap (js/core/core.js)
  /** Compare what a fresh read of backend b holds with the live state (same record ids per collection). */
  /** @param {any} b @param {any} st */
  async function sameAs(b, st) {
    const d = await b.init(); if (b.close) await b.close(); else if (b._close) await b._close();
    if (test.failVerify) return false;
    return COLLS.every(c => { const a = Object.keys(st[c] || {}), x = d[c] || {}; return a.length === Object.keys(x).length && a.every(id => !!x[id]); });
  }
  /** Turn it on (the caller checked the passphrase against the lock): seal the library into "trellis-atrest", commit, use
   * it, erase the plain copies. */
  /** @param {string} pass */
  async function enable(pass) {
    if (on()) return true;
    if (!available()) throw code("unavailable");
    let lk = null; try { lk = AppLock.rec(); } catch (e) { /* js/security/applock.js not loaded: no lock */ }
    if (!lk || lk.kind !== "pass") throw code("need_pass");
    const o = TS.opts || {}; const plain = curStore();
    const { rec, key } = await C.create(pass);
    writeRec(Object.assign({}, rec, { state: "enabling", at: Date.now() }));
    const sealed = sealedOver(o, Promise.resolve(key));
    try {
      await sealed.clear();
      useStore(tee(plain, sealed));
      if (plain.flush) await plain.flush();
      const ops = plain.readOps ? await plain.readOps() : [];
      const st = Store.state(); sealed.replaceAll(st, ops);
      await sealed.flush(); await pause("sealed");
      if (!(await sameAs(sealedOver(Object.assign({}, o, { platform: null }), Promise.resolve(key)), Store.state()))) throw code("verify");
      writeRec(Object.assign({}, rec, { state: "on", at: Date.now() })); // commit
    } catch (e) {
      // roll back: plain storage again, no record, and no sealed copy (closed first: an open connection blocks the delete)
      useStore(plain); lsSet(C.KEY, null);
      try { if (sealed.close) await sealed.close(); else if (sealed._close) await sealed._close(); } catch (x) { /* deleted below */ }
      await dropDb(C.DB); throw e;
    }
    live.key = key; useStore(TS.withTombstones(sealed));
    await pause("committed");
    AtRestSide.start(on); await AtRestSide.open(key);
    if (plain.flush) await plain.flush();
    await erasePlain(key);
    return true;
  }
  /** Turn it off (passphrase checked here, it must open the key): write the library back to plain storage, commit
   * (remove the record), use it, clear the sealed database and open the backups. */
  /** @param {string} pass */
  async function disable(pass) {
    const r = readRec(); if (!r) return true;
    const key = await C.unlock(r, pass);
    const o = TS.opts || {}; const sealed = curStore();
    writeRec(Object.assign({}, r, { state: "disabling", at: Date.now() }));
    const plain = plainOf(o);
    try {
      if (sealed.flush) await sealed.flush();
      const ops = sealed.readOps ? await sealed.readOps() : [];
      useStore(tee(sealed, plain));
      const st = Store.state();
      if (plain._replaceAll) await plain._replaceAll(st); else plain.putSettings(st.settings); // the localStorage blob is written whole from the live state
      if (ops.length) plain.putOps(ops);
      await plain.flush(); await pause("plain");
      if (!(await sameAs(plainOf(o), Store.state()))) throw code("verify");
      lsSet(C.KEY, null); try { bc && bc.postMessage("moved"); } catch (e) { /* */ } // commit
    } catch (e) { useStore(sealed); lsSet(C.KEY, JSON.stringify(Object.assign({}, r, { state: "on" }))); throw e; }
    useStore(plain); live.key = null; await AtRestSide.stop();
    try { await sealed.flush(); if (sealed.clear) await sealed.clear(); if (sealed.close) await sealed.close(); } catch (e) { /* removed below */ }
    await backupsTo(false, key); await filesTo(false, key); await historyTo(false, key);
    await dropDb(C.DB);
    return true;
  }
  /** The lock passphrase changed: wrap the same data key for the new one (a passkey wrap stays: same data key). */
  /** @param {string} oldP @param {string} newP */
  async function rewrap(oldP, newP) { const r = readRec(); if (!r) return false; writeRec(Object.assign(await C.rewrap(r, oldP, newP), { state: r.state })); return true; }

  /* ---------------------------------------------------------------- passkey wraps (WebAuthn PRF; js/security/applock.js asks the authenticator) */
  /** The PRF input of passkey id's wrap, or "" when that passkey can't open the data key. */
  const prfSalt = /** @param {string} id */ id => { const w = C.prfWrap(readRec(), id); return w ? w.salt : ""; };
  /** Wrap the data key for passkey id too (pass must open it; salt: the PRF input, out: the PRF output). Like a re-wrap,
   * the record write reloads other tabs (js/core/storage.js). */
  /** @param {string} pass @param {string} id @param {string} salt @param {any} out */
  async function addPrf(pass, id, salt, out) { const r = readRec(); if (!r) throw code("gone"); writeRec(await C.addPrf(r, pass, { id, salt, out })); return true; }
  /** The passkey was removed: its wrap goes with it. */
  const dropPrf = () => { const r = readRec(); if (r && r.wraps) writeRec(C.dropPrf(r)); };
  /** Open the data key with passkey id's PRF output (throws {code: "wrong" | "no_wrap"}); the waiting start continues. */
  /** @param {string} id @param {any} out */
  async function unlockPrf(id, out) { const r = readRec(); if (!r) throw code("gone"); const k = await C.unlockPrf(r, id, out); live.key = k; resolveKey(k); return true; }

  /* ---------------------------------------------------------------- Settings → General → App lock */
  const pw = /** @param {string} n @param {string} label */ (n, label) => `<label>${esc(label)}<input class="ctl" type="password" name="${n}" autocomplete="current-password" required></label>`;
  /** The at-rest part of the App lock section (lock record r): the switch, what it covers and what a forgotten passphrase means. */
  /** @param {any} r */
  function html(r) {
    ui();
    const note = live.busy ? `<p class="lk-note" role="status">${esc(live.busy)}</p>` : live.msg ? `<p class="lk-note ${live.err ? "lk-err" : ""}" role="status">${esc(live.msg)}</p>` : "";
    const head = `<h3 class="atr-h">${esc(LX("atrest.title", "Encrypt this device's data"))}</h3>`;
    if (on()) return `<div class="atr" data-atr="on">${head}<p>${esc(LX("atrest.isOn", "This device's data is encrypted with your lock passphrase."))}</p><p class="muted">${esc(LX("atrest.locked", "While Trellis is locked nothing can read them: sync and backups wait until you unlock, and locking closes the data (the page reloads). Reminders scheduled with the system say only “You have a reminder.”"))}</p>${note}<form data-form="atrest-off" autocomplete="off"><div class="fl-grid">${pw("c", LX("lock.current", "Current PIN or passphrase"))}</div><div class="fl-inline"><button type="submit" class="btn" ${live.busy ? "disabled" : ""}>${esc(LX("atrest.off", "Stop encrypting this device's data"))}</button></div></form></div>`;
    if (!available()) return `<div class="atr" data-atr="na">${head}<p class="muted">${esc(LX("atrest.noHere", "Encryption on this device isn't available here: it needs IndexedDB and Web Crypto, and it doesn't apply to the claude.ai artifact or the sandbox."))}</p></div>`;
    const plain = `<p data-atr-plain><b>${esc(LX("ars.plainNow", "Not encrypted: this device's data can be read by anyone who copies its storage."))}</b></p>`;
    if (!r) return `<div class="atr" data-atr="none">${head}${plain}<div class="fl-inline"><button type="button" class="btn primary" data-act="ars-open">${esc(LX("ars.go", "Encrypt this device's data"))}</button></div></div>`;
    if (r.kind !== "pass") return `<div class="atr" data-atr="pin">${head}${plain}<p class="muted">${esc(LX("atrest.needPass", "This needs a passphrase lock. A 4–12 digit PIN is too easy to guess to protect data on disk: change the lock to a passphrase first."))}</p></div>`;
    return `<div class="atr" data-atr="off">${head}${plain}<p class="muted">${esc(LX("atrest.intro", "Encrypt this device's data with the lock passphrase: tasks, projects, pages, settings, the change log, page versions, large files kept on this device and automatic backups are stored encrypted, so someone who copies this device's storage can't read them."))}</p><p class="muted">${esc(LX("atrest.locked", "While Trellis is locked nothing can read them: sync and backups wait until you unlock, and locking closes the data (the page reloads). Reminders scheduled with the system say only “You have a reminder.”"))}</p><p class="muted">${esc(LX("ars.cover", "AI chats, the notifications inbox, calendar feeds kept for offline use and link previews are encrypted too. Recovery snapshots and the undo history are kept only until Trellis closes. Not covered: backups you save to a folder or download, a live Markdown folder, pictures set as list backgrounds, files shared to the installed app until you add them, display settings, and the sync setup (its secrets are sealed separately)."))}</p><p class="atr-warn">${esc(LX("atrest.forget", "If you forget the passphrase, the only way back in is to erase this device. Copies on your sync server, in your sync folder or on other devices stay; set up sync again to get them back."))}</p>${note}
      <form data-form="atrest-on" autocomplete="off"><div class="fl-grid">${pw("c", LX("lock.current", "Current PIN or passphrase"))}</div><label class="switch"><input type="checkbox" name="ack"><span>${esc(LX("atrest.ack", "I understand: a forgotten passphrase means erasing this device's data."))}</span></label><div class="fl-inline"><button type="submit" class="btn primary" ${live.busy ? "disabled" : ""}>${esc(LX("atrest.on", "Encrypt this device's data"))}</button></div></form></div>`;
  }
  const refill = () => { try { AppLock.fill(); } catch (e) { /* section closed */ } };
  const say = /** @param {string} m @param {boolean} [err] */ (m, err) => { live.msg = m; live.err = !!err; refill(); setTimeout(() => { live.msg = ""; }, 0); };
  /** Check the passphrase typed in a form against the lock (its counter and back-off) → true when right. */
  /** @param {any} f */
  async function checked(f) {
    const v = await AppLock.confirm(f.c.value);
    if (v === "ok") return true;
    say(v === "wait" ? LX("lock.wait", "Too many wrong attempts. Try again in {time}.", { time: "…" }) : LX("lock.errWrong", "The current PIN or passphrase is wrong."), true); return false;
  }
  let uiDone = false;
  /** Register the Settings actions once, when the section first renders (ACT: js/core/ui-base.js). */
  function ui() {
    if (uiDone) return; uiDone = true;
    ACT["ars-open"] = () => lzJS("security/atrest-setup").then(() => AtRestSetup.open());
    ACT["form:atrest-on"] = async f => {
      if (live.busy) return;
      if (!f.ack || !f.ack.checked) return say(LX("atrest.ackNeeded", "Tick the box to confirm you understand what a forgotten passphrase means."), true);
      if (!(await checked(f))) return;
      live.busy = LX("atrest.busyOn", "Encrypting this device's data… Keep Trellis open."); refill();
      try { await enable(f.c.value); live.busy = ""; say(LX("atrest.done", "This device's data is now encrypted.")); }
      catch (/** @type {any} */ e) { live.busy = ""; say(LX("atrest.err", "Encryption wasn't turned on: {msg}. Your data is unchanged.", { msg: e && e.code === "need_pass" ? LX("atrest.needPass", "This needs a passphrase lock. A 4–12 digit PIN is too easy to guess to protect data on disk: change the lock to a passphrase first.") : String((e && (e.code || e.message)) || e).slice(0, 120) }), true); }
    };
    ACT["form:atrest-off"] = async f => {
      if (live.busy) return;
      if (!(await checked(f))) return;
      live.busy = LX("atrest.busyOff", "Decrypting this device's data… Keep Trellis open."); refill();
      try { await disable(f.c.value); live.busy = ""; say(LX("atrest.offDone", "This device's data is stored unencrypted again.")); }
      catch (/** @type {any} */ e) { live.busy = ""; say(LX("atrest.errOff", "Encryption wasn't turned off: {msg}. Your data stays encrypted.", { msg: String((e && (e.code || e.message)) || e).slice(0, 120) }), true); }
    };
    if (live.notice === "interrupted") { live.notice = ""; setTimeout(() => { try { toast(LX("atrest.interrupted", "Turning on encryption was interrupted. Your data is unchanged and not encrypted; you can try again in Settings → General → App lock.")); } catch (e) { /* */ } }, 0); }
  }
  // the interrupted-start notice once the app is ready (whenReady: js/core/core.js)
  try { whenReady(() => { if (live.notice === "interrupted") { live.notice = ""; try { toast(LX("atrest.interrupted", "Turning on encryption was interrupted. Your data is unchanged and not encrypted; you can try again in Settings → General → App lock.")); } catch (e) { /* */ } } }); } catch (e) { /* */ }
  W.TrellisAtRest = { boot, unlock, waiting: () => live.waiting && !live.key, on, active, enable, disable, rewrap, prfSalt, newPrfSalt: C.prfSalt, addPrf, dropPrf, unlockPrf, drop, sealText, openText, sealBytes, openBytes, html, available, erasePlain, stats, test, Sealed };
})();
