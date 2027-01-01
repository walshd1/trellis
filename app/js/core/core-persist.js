/* Trellis core, part 3 of 5, persistence through the storage seam (js/core/storage.js): tx, the backend, debounced
 * writes, recentLog, reportSaveError (Hooks "save:failed"), migrations and initBackend (called by js/core/main.js).
 * Loaded by a classic script tag in index.html after js/core/core-state.js. Tests: test/save-errors.test.js,
 * test/save-errors.smoke.js, test/storage-full.smoke.js, test/test-recorders.test.js. */
"use strict";
/* -- persistence (storage seam: storage.js) -- */
const tx = (k, v) => (typeof I18n !== "undefined" ? I18n.t(k, v) : k); // i18n lookup; see js/i18n/i18n.js for how to migrate strings
const LS_KEY = "trellis-tasks-v1";
const debTimers = {};
/** @type {StorageBackend | null} */
let store = null; // active TrellisStorage backend
/* The sample-data sandbox (js/core/sandbox.js): active while it is open (W5BUI.sandbox reads and sets it); then syncNow is refused
   (its "sync:before" listener), no recovery snapshot is taken and no reminder or digest fires (js/io/recovery-snapshots.js,
   js/tasks/reminders.js check it where the snapshot is taken and the reminders checked). useStore(s) swaps the storage backend
   for s and returns the one it replaced. */
const Sandbox = { active: false, useStore(s) { const was = store; store = s; return was; } };
/** Browsers report a full store as code 22 / QuotaExceededError (Chromium, Safari) or 1014 / NS_ERROR_DOM_QUOTA_REACHED (Firefox). */
const isQuotaErr = e => !!e && (e.code === "quota_exceeded" || e.code === 22 || e.code === 1014 || e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED");
/** An array for test hooks that keeps whole only its last 20 entries: older ones are blanked ("" or {}), so prompts and
 * exported files do not pile up in page memory; the length still counts every entry. Tests: test/test-recorders.test.js */
function recentLog() { const a = /** @type {any} */ ([]); a.push = function (x) { const n = Array.prototype.push.call(this, x); if (n > 20) this[n - 21] = typeof this[n - 21] == "string" ? "" : {}; return n; }; return a; }
/** Report a failed write (where: a short place name; quiet: the caller shows its own state, no save-failure banner). Logs
 * the place and the error's name or code only, never content, and emits Hooks "save:failed" {where, quota, quiet, code};
 * the save-failure banner (js/core/save-safety.js) listens. Never throws (also before ui-base.js defines Hooks). */
function reportSaveError(e, where, quiet) {
  const code = (e && (e.name || e.code)) || "error";
  try { console.warn("save failed", where, code); Hooks.emit("save:failed", { where, quota: isQuotaErr(e), quiet: !!quiet, code }); } catch (x) { /* Hooks not loaded yet */ }
}
const saveErr = e => reportSaveError(e, "store");
if (typeof TrellisStorage != "undefined") TrellisStorage.reportWrite = reportSaveError; // storage.js meta / journal writes
/* Fallback when storage.js isn't loaded (test harnesses): the original single-blob localStorage store. */
function fallbackLocalStore() {
  let timer = null; const save = () => { clearTimeout(timer); timer = setTimeout(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(Store.state())); } catch (e) { console.error(e); } }, 250); };
  return { kind: "local", init: () => { let o = null; try { o = SafeJSON.or(localStorage.getItem(LS_KEY), null); } catch (e) { /* storage blocked: the default */ } return Promise.resolve({ tasks: (o && o.tasks) || {}, projects: (o && o.projects) || {}, pages: (o && o.pages) || {}, settings: (o && o.settings) || null }); }, putTask: save, deleteTask: save, putProject: save, deleteProject: save, putPage: save, deletePage: save, putSettings: save };
}
/* Storage is a store.js listener (refactor step 1.3; CONTRACT.md "Store contract"). Every write goes through Store.put /
   Store.delete, with the origin the caller set (Store.withOrigin; default "local"): interceptors first, then this adapter
   at priority PERSIST writes the backend (synchronously, so the claude.ai db's echo suppression and keepLocal see the write
   as before; a backend that throws makes the write throw), then the OBSERVE listeners, then a redraw after saves (RENDER).
   persistTask / persistProject / persistPage / persistSettings are compat shims: "write this record as it is" (no
   updatedAt, the caller has placed it in S). React to writes with Store.on("change", fn) / Store.intercept, not by
   wrapping these. */
function persistOp(op) {
  if (op.stored) return; // Store.note: already written
  if (!store) store = fallbackLocalStore();
  const r = op.rec, del = op.kind === "delete";
  if (op.coll === "tasks") { if (del) store.deleteTask(r.id, r.deletedAt || Date.now()); else store.putTask(r); }
  else if (op.coll === "projects") { if (del) store.deleteProject(r.id, r.deletedAt || Date.now()); else store.putProject(r); }
  else if (op.coll === "pages") { if (del) { if (store.deletePage) store.deletePage(r.id, r.deletedAt || Date.now()); } else if (store.putPage) store.putPage(r); }
  else if (op.coll === "settings") store.putSettings(r);
}
Store.on("change", cs => cs.ops.forEach(persistOp), Store.PRIO.PERSIST);
Store.on("change", cs => { if (cs.ops.some(op => op.touch) && typeof scheduleRender === "function") scheduleRender(); }, Store.PRIO.RENDER);
const storePut = (coll, rec, del) => (del ? Store.delete(coll, rec) : Store.put(coll, rec, { touch: false }));
function persistTask(t, del) { return RenderPass.write(() => { storePut("tasks", t, del); }); }
function persistProject(p, del) { storePut("projects", p, del); }
function persistSettings() { Store.put("settings", S.settings, { touch: false }); }
/** Document pages are a record collection (S.pages, js/notes/pages-store.js): put / delete one page in the storage backend. */
function persistPage(g, del) { storePut("pages", g, del); }
/** Place a record in S and write it as it is (no updatedAt): sync apply, migration. */
function placeRecord(coll, rec) { Store.put(coll, rec, { touch: false, place: true }); }

/** When any record (every workspace) or the settings are not schema 2 yet, migrate them all with Engine.migrateAll
 * under origin "migrate" (as one write). */
function migrateIfNeeded() { return RenderPass.write(() => {
  const needs = Store.records("tasks").some(t => t.v !== 2) || Store.records("projects").some(p => p.v !== 2) || S.settings.schema !== 2; // every workspace
  if (!needs) return;
  Store.withOrigin("migrate", () => {
    const m = Engine.migrateAll({ tasks: Store.all("tasks"), projects: Store.all("projects"), settings: S.settings }, newId);
    Store.replaceAll({ settings: Object.assign(defaultSettings(), m.settings) });
    Object.values(m.projects).forEach(p => placeRecord("projects", p));
    Object.values(m.tasks).forEach(t => placeRecord("tasks", t));
    persistSettings();
  });
}); }
/** One-off default changes for existing users (rev 1: Trash keeps items 90 days like Mindwtr, unless the user chose a value). */
function migrateDefaults(raw) {
  if (raw && (raw.defaultsRev || 0) >= 1) { if (migrateQuickAddMode(raw)) persistSettings(); return; }
  if (raw && raw.trashDays === 30 && !raw.trashDaysSet) S.settings.trashDays = 90;
  S.settings.defaultsRev = 1;
  migrateQuickAddMode(raw);
  if (raw) persistSettings();
}
/** Mindwtr is the default quick-add style. Existing data that still carries the old "trellis" default, and where the
 *  user never picked a style in Settings (no quickAddModeChosen), moves to "mindwtr" once (quickAddModeMigrated). */
function migrateQuickAddMode(raw) {
  if (!raw || raw.quickAddModeMigrated) return false;
  S.settings.quickAddModeMigrated = true;
  if (raw.quickAddMode === "trellis" && !raw.quickAddModeChosen) S.settings.quickAddMode = "mindwtr";
  return true;
}
/** Run fn once saved data and settings are loaded (S.ready); at once (next tick) when they already are. Modules that read
    settings at load must use this: start-up can wait for the saved language, so a plain setTimeout(0) runs too early. */
const READY_Q = [];
function whenReady(fn) { if (S.ready) setTimeout(fn, 0); else READY_Q.push(fn); }

/** Start-up: pick the storage backend (claude.ai db, IndexedDB or localStorage; TrellisStorage.choose), load the
 * library into the Store, wait briefly for the saved language's catalogue, apply the start page, mark the app ready,
 * migrate, sweep and render, run READY_Q, and subscribe to live snapshots from the backend. A load failure or a 10 s db
 * timeout shows the load error. */
async function initBackend() {
  const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  const platform = (typeof window !== "undefined" && window.TRELLIS_PLATFORM) || null; // native/PWA builds set "desktop"|"android"|"ios"|"pwa"
  let db = null, user = null, uid = null;
  if (!platform) {
    try { if (window.claude && window.claude.use) [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]); } catch (e) { /* not on claude.ai, or not available: this browser keeps the data */ }
    try { uid = user ? await user.id() : null; } catch (e) { /* not on claude.ai, or not available: this browser keeps the data */ }
  }
  if (window.claude && window.claude.use) Promise.all(["sample", "assets", "downloads"].map(n => Promise.resolve(window.claude.use(n)).catch(() => null))).then(([s, a, d]) => { CAP.sample = s; CAP.assets = a; CAP.downloads = d; invalidateHeader(); scheduleRender(); if (S.openId) renderDrawer(); });
  store = TS ? TS.choose({ platform, db, uid, getState: Store.state, current: Store.state, keepLocal: id => !!debTimers[id], onWriteError: saveErr, onError: () => { if (!S.ready) { S.loadError = true; render(); } } }) : fallbackLocalStore();
  if (TS) TS.current = store;
  S.mode = store.kind === "db" ? "db" : store.kind === "indexeddb" ? "device" : "local";
  const timer = store.kind === "db" ? setTimeout(() => { if (!S.ready) { S.loadError = true; render(); } }, 10000) : null;
  let data;
  try { data = await store.init(); }
  catch (e) { clearTimeout(timer); S.loadError = true; render(); return; }
  clearTimeout(timer);
  Store.withOrigin("load", () => {
    Store.replaceAll({ tasks: data.tasks || {}, projects: data.projects || {}, pages: data.pages || {}, settings: Object.assign(defaultSettings(), data.settings || {}) });
    migrateDefaults(data.settings);
  });
  // Interface language: wait (briefly) for the saved language's catalogue so the first screen is not English (js/i18n/languages.js
  // loads it on demand; wave 11). With a fast store the page may still be loading its scripts here: then wait for them first,
  // but only when the language is not English.
  const wantLang = S.settings.language && S.settings.language !== "auto" ? S.settings.language : (typeof navigator !== "undefined" && navigator.language) || "en";
  if (!/^en\b/i.test(wantLang) && typeof Languages === "undefined" && typeof document !== "undefined" && document.readyState === "loading") {
    await new Promise(r => { const done = () => { document.removeEventListener("DOMContentLoaded", done); window.removeEventListener("trellis-i18nx", done); r(); }; document.addEventListener("DOMContentLoaded", done); window.addEventListener("trellis-i18nx", done); });
  }
  if (typeof Languages !== "undefined" && Languages.preload) { try { await Languages.preload(); } catch (e) { /* English */ } }
  // Start page (Settings → General, or a saved filter set as home): apply once saved settings are known, unless the
  // app was opened with a hash or the user has already navigated.
  if (S._homePending != null) { const home = S.settings.homeRoute; if (home && S.route === S._homePending && home !== S.route) { S.route = home; invalidateHeader(); } S._homePending = null; }
  // The whole English catalogue (js/i18n/i18n-en.js, preloaded beside the start-up scripts; I18n.whenFull) runs before the
  // first screen, waiting briefly as for a language's catalogue above: a look, layout or feature can show strings beyond
  // the first screens' subset in js/i18n/i18n.js, and drawing without them would show them late.
  try { if (!I18n.full) await I18n.whenFull(4000); } catch (e) { /* no i18n.js: nothing to wait for */ }
  S.ready = true; S.loadError = false; migrateIfNeeded(); sweep(); render();
  { const q = READY_Q.splice(0); q.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
  if (store.subscribe) store.subscribe(part => Store.withOrigin("load", () => { // a live snapshot from the storage backend
    const next = {};
    ["tasks", "projects", "pages"].forEach(k => { if (part[k]) next[k] = part[k]; });
    if ("settings" in part) next.settings = part.settings ? Object.assign(defaultSettings(), part.settings) : defaultSettings();
    Store.replaceAll(next);
    if (part.tasks && Object.values(part.tasks).some(t => t.v !== 2)) migrateIfNeeded();
    scheduleRender();
  }));
}
