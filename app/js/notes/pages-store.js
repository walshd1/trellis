/* The pages collection (PagesStore; prefix w9p; CONTRACT.md section 4 and the notes chapter): a write-through cache over the Store
 * (S.pages ↔ Store "pages"; PagesStore.flush() writes pending edits), per-block merge stamps so concurrent edits of different blocks
 * of a page both survive, tombstones (device meta), the migration of the old settings.pages map, and the workspace delete
 * layer (pages move with their workspace).
 * Globals: PagesStore {flush, …, _h: shared helpers for the other w9p files}. Registers: SWEEP_HOOKS, Store.on, Store.snapshotHook,
 * Layers act:ox-ws-del. Loads at start-up, before js/notes/pages.js.
 * Tests: test/wave9-pages.smoke.js, test/crdt.test.js and every pages suite (they flush through PagesStore). */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return;
  /** @type {any} open namespace: other code adds members (window.PagesStore is any in app/types/globals.d.ts) */ const W = window.PagesStore = { test: {}, PDF: Wave9Pages.PDF, migrated: 0, flushes: 0 };
  const $1 = $; // core.js
  const $all = $$;
  const TSY = () => (typeof TrellisSync !== "undefined" ? TrellisSync : null);
  const TS = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage : null);
  const own = hasOwn; // core.js
  const lsGet = lsGetJSON; // core.js
  const lsSet = lsSetJSON; // core.js (null removes the key)
  const refreshSet = () => { if (typeof window.refreshSettings === "function" && /^settings/.test(String(S.route || ""))) window.refreshSettings(); };

  /* ======================================================================
     PAGES COLLECTION: write-through cache, block stamps, migration
     ====================================================================== */
  const coll = () => Store.all("pages"); // every workspace's pages (js/core/store.js canonical map; S.pages is the open workspace's view)
  const recs = () => Object.values(coll()).filter(g => g && g.id);
  /* What storage holds is the Store's committed JSON of each page (js/core/store.js Store.committed; pages are recorded at load,
     Store.commitAtLoad), so a page changed in place since it was last written is Store.dirty. */
  Store.commitAtLoad("pages");
  /** The body of the page as last written ("" for a page never written). */
  const storedBody = id => { const j = Store.committed("pages", id); if (j === undefined) return ""; try { return String(JSON.parse(j).body || ""); } catch (e) { return ""; } };
  /** Write one page through the Store (as it is: the caller stamped updatedAt), recording which blocks changed since it was
   *  last written (TrellisSync.stampPageBlocks). In the sandbox the page is only placed. */
  function save(g, now) {
    if (!g || !g.id) return null;
    if (window.W5B_SANDBOX) { Store.place("pages", g); return g; }
    const ob = storedBody(g.id);
    if (TSY() && TSY().stampPageBlocks && ob !== String(g.body || "")) g.blk = TSY().stampPageBlocks(ob, g.body, g.blk, now || Date.now());
    Store.put("pages", g, { touch: false, place: true });
    return g;
  }
  /** Delete a page (+ a tombstone in the backend). */
  function remove(id, now) { if (!window.W5B_SANDBOX) Store.delete("pages", { id, deletedAt: now || Date.now() }); }
  /** Write every page that changed since it was written (Store.dirty: edits made in place by other modules); a page that
   *  left the collection without a delete becomes one (+ tombstone). A write that throws is reported once (core.js
   *  reportSaveError) and the other pages are still written. Returns the number of writes. */
  function flush() {
    if (window.W5B_SANDBOX) return 0;
    migrateIfNeeded();
    const now = Date.now(); const c = coll(); let n = 0, bad = null;
    const each = f => { try { f(); n++; } catch (e) { bad = e; } };
    recs().forEach(g => { if (Store.dirty("pages", g)) each(() => save(g, now)); });
    Store.committedIds("pages").forEach(id => { if (!own(c, id)) each(() => remove(id, now)); });
    if (bad) reportSaveError(bad, "pages");
    if (n) W.flushes++;
    return n;
  }
  let migrating = false;
  const legacy = () => { const m = S.settings && S.settings.pages; return m && typeof m === "object" && !Array.isArray(m) ? m : null; };
  /** Move settings.pages (wave 8) into S.pages. Idempotent; safe when several devices do it at once. Returns pages moved. */
  function migrate() {
    const src = legacy(); if (!src || migrating) return 0;
    migrating = true; let n = 0;
    try {
      const c = coll(); const tombs = (TS() && TS().meta.get("tombstones", {})) || {};
      Object.keys(src).forEach(id => {
        const p = src[id]; if (!p || typeof p !== "object" || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return;
        if (tombs[id] && tombs[id] >= (p.updatedAt || 0)) return; // purged after this copy
        const cur = own(c, id) ? c[id] : null;
        if (cur && (cur.updatedAt || 0) >= (p.updatedAt || 0)) return; // the collection already has this or a newer copy
        const g = clone(p); g.id = id; Store.put("pages", g, { touch: false, place: true }); n++;
      });
      S.settings.pages = {};
      if (typeof persistSettings === "function") persistSettings();
      W.migrated += n;
    } finally { migrating = false; }
    return n;
  }
  const migrateIfNeeded = () => { const m = legacy(); if (!m && S.settings && typeof S.settings === "object") S.settings.pages = {}; return m && Object.keys(m).length && !migrating ? migrate() : 0; }; // the legacy key stays an (empty) map
  /** A recovery snapshot (or another full restore) puts these pages back exactly: others are deleted. */
  function replacePages(map) {
    const now = Date.now(); map = map && typeof map === "object" ? map : {};
    recs().forEach(g => { if (!own(map, g.id)) persistPage({ id: g.id, deletedAt: now }, true); }); // js/core/store.js drops it
    Object.keys(map).forEach(id => { const g = clone(map[id]); g.id = id; Store.put("pages", g, { touch: false, place: true }); });
    scheduleRender();
  }
  /** A "Merge" restore: the backup's pages join the collection page by page. A page missing here is added, unless this device
   *  purged it after the backup's copy was saved (its tombstone is newer); a page on both sides keeps the copy with the newer
   *  updatedAt (a trash or restore counts as an edit). Returns {added, updated, skipped}. */
  function mergePages(map) {
    const c = coll(); const tombs = (TS() && TS().meta.get("tombstones", {})) || {}; const st = { added: 0, updated: 0, skipped: 0 };
    Object.keys(map && typeof map === "object" ? map : {}).forEach(id => {
      const p = map[id]; if (!p || typeof p !== "object" || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return;
      const cur = own(c, id) ? c[id] : null;
      if (!cur && tombs[id] && tombs[id] >= (Number(p.updatedAt) || 0)) { st.skipped++; return; }
      if (cur && (Number(cur.updatedAt) || 0) >= (Number(p.updatedAt) || 0)) return;
      const g = clone(p); g.id = id; Store.put("pages", g, { touch: false, place: true }); st[cur ? "updated" : "added"]++;
    });
    if ((st.added || st.updated) && typeof scheduleRender === "function") scheduleRender();
    return st;
  }
  Object.assign(W, { flush, save, remove, migrate, migrateIfNeeded, replacePages, mergePages });
  // hooks: settings writes (a sync or restore may bring settings.pages back), sync snapshots (stamp pending edits first), the sweep
  // settings writes (js/core/store.js listener; registered after js/projects/workspace-isolation.js's own-settings capture, so it runs after it)
  Store.on("change", cs => { if (migrating || !cs.ops.some(op => op.coll === "settings" && !op.stored)) return; try { migrateIfNeeded(); } catch (e) { console.error(e); } }, Store.PRIO.OBSERVE);
  Store.snapshotHook("before", () => { flush(); }, -10); // the sync snapshot writes pending page edits first (before js/projects/workspaces.js normalises)
  if (typeof SWEEP_HOOKS !== "undefined") SWEEP_HOOKS.push(() => { migrateIfNeeded(); });
  // a deleted workspace's pages move to the default workspace (like its tasks)
  const wsFix = () => {
    if (typeof OrgWs === "undefined" || !OrgWs || typeof OrgWs.list !== "function") return 0;
    const ids = new Set(OrgWs.list().map(w => w.id)); let n = 0;
    recs().forEach(g => { if (g.workspaceId && g.workspaceId !== "default" && !ids.has(g.workspaceId)) { delete g.workspaceId; g.updatedAt = Date.now(); save(g); n++; } });
    return n;
  };
  if (ACT["ox-ws-del"]) Layers.add("act:ox-ws-del", (args, inner) => { const r = inner(args); try { wsFix(); } catch (e) {} return r; });
  W.wsFix = wsFix;
  try { if (S.ready) migrateIfNeeded(); } catch (e) { console.error(e); }
  W._h = { $1, $all, lsGet, lsSet, refreshSet }; // shared with the other w9p files
})();
