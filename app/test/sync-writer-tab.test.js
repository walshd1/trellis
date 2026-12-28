/* Automatic sync runs in the writer tab only (js/core/tab-writer.js TrellisTabs.writer()): every automatic trigger, not
 * only the auto-sync driver's open / heartbeat / retry (js/sync/auto-sync.js autoRun).
 *   SWT-U01 js/sync/sync-settings.js: the 5-minute check, the return to the page and the sync 30 s after an edit start no
 *           sync in a tab that is not the writer, and do in the writer tab (and without TrellisTabs: before it loads)
 *   SWT-U02 js/platform/platform.js runSync: an automatic run (start, interval, edit, periodic) does nothing in a tab
 *           that is not the writer; "manual" (Sync now) still runs
 * Run: node app/test/sync-writer-tab.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : any()), apply: () => any(), construct: () => any() });
const ctxOf = c => vm.createContext(new Proxy(c, { has: () => true, get: (t, k) => (k in t ? t[k] : k === Symbol.unscopables ? undefined : typeof k === "string" && k in globalThis ? globalThis[k] : any()) }));
const tick = () => new Promise(r => setImmediate(r));

(async () => {
  await ok("SWT-U01 the web page's automatic sync triggers ask TrellisTabs.writer()", async () => {
    const timers = [], listeners = {}, hooks = {}, runs = [];
    const meta = { sync: { auto: true, provider: "selfhosted", lastSyncAt: 0 } };
    const c = {
      console, Promise, Object, Array, String, JSON, Error, Date, Math, Number,
      setInterval: f => { timers.push(f); return timers.length; }, setTimeout: f => { timers.push(f); return timers.length; }, clearTimeout() {},
      document: { hidden: false, addEventListener: (k, f) => { (listeners[k] = listeners[k] || []).push(f); } },
      TrellisStorage: { meta: { get: k => meta[k], set() {}, patch: (k, v) => Object.assign(meta[k], v) } },
      Hooks: { on: (k, f) => { (hooks[k] = hooks[k] || []).push(f); }, emit() {} },
      S: { ready: true }, SYNC_PROVIDERS: [], SETTINGS_SECTIONS: [], SETTINGS_CATEGORY_OF: {},
      syncNow: async id => { runs.push(id); return { stats: {} }; },
      refreshSettingsPage() {}, scheduleRender() {}, toast() {},
    };
    c.window = c; c.globalThis = c;
    const ctx = ctxOf(c);
    vm.runInContext(read("sync/sync-settings.js"), ctx);
    vm.runInContext("PX.syncConsent = true", ctx); // this device has synced before (the automatic triggers need it)
    const run = async () => { // every automatic trigger once: the timers (5-minute check, the edit timer) and the return to the page
      runs.length = 0;
      (listeners.visibilitychange || []).forEach(f => f()); await tick();
      (hooks["task:saved"] || []).forEach(f => f()); await tick();
      timers.slice().forEach(f => f()); await tick();
      return runs.length;
    };
    c.TrellisTabs = { writer: () => false };
    assert.equal(await run(), 0, "a tab that is not the writer starts no automatic sync");
    c.TrellisTabs = { writer: () => true };
    assert.ok(await run() > 0, "the writer tab does");
    delete c.TrellisTabs;
    assert.ok(await run() > 0, "before js/core/tab-writer.js loads, as before");
  });

  await ok("SWT-U02 the apps' sync driver (TrellisPlatform.runSync) runs automatically in the writer tab only", async () => {
    const fn = /async function runSync\([\s\S]*?\n  \}\n/.exec(read("platform/platform.js"))[0];
    const runs = [];
    const c = {
      console, Promise, Object, Date, String,
      syncCfg: () => ({ provider: "selfhosted" }), providerById: () => ({ id: "selfhosted" }), hasS: () => true, S: { ready: true }, SY: { busy: false },
      W: { syncNow: async id => { runs.push(id); return {}; } }, setSyncStatus() {}, setSyncCfg() {}, cfg: { sync: {} }, saveCfg() {}, viaBackupNative: () => false, HAT: (k, fb) => fb,
      toastSafe() {}, reschedule() {}, errText: String, log() {}, document: { hidden: false },
    };
    const ctx = vm.createContext(new Proxy(c, { has: () => true, get: (t, k) => (k in t ? t[k] : k === Symbol.unscopables ? undefined : typeof k === "string" && k in globalThis ? globalThis[k] : any()) }));
    vm.runInContext(fn + ";globalThis.__run = runSync;", ctx);
    const run = r => vm.runInContext(`__run(${JSON.stringify(r)})`, ctx);
    c.TrellisTabs = { writer: () => false };
    for (const r of ["start", "interval", "edit", "periodic", "online"]) await run(r);
    assert.deepEqual(runs, [], "no automatic sync in a tab that is not the writer");
    await run("manual");
    assert.equal(runs.length, 1, "Sync now still runs there");
    c.TrellisTabs = { writer: () => true };
    await run("interval");
    assert.equal(runs.length, 2, "the writer tab syncs automatically");
  });
})().catch(e => { console.error(e); process.exit(1); });
