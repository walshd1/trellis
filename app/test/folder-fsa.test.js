/* Folder sync in the web page and the installed web app (gap G8, FULL-MINDWTR 222; js/sync/folder-fsa.js and the "folder"
 * provider entry of js/sync/sync.js), on a stand-in directory handle (the File System Access API's shape: getDirectoryHandle,
 * getFileHandle, entries, removeEntry, createWritable, queryPermission / requestPermission).
 *   FSX-01 the bridge: files in a "Trellis Sync" subfolder (made on first use), list / read / write / remove, other entries ignored
 *   FSX-02 two devices sync through one folder over the unchanged FolderTransport + runFileSync, end-to-end encrypted: the
 *          files hold only ciphertext and each device writes its own file
 *   FSX-03 lost permission or a folder that is gone become sync errors the Settings page explains; nothing is written
 *   FSX-04 the provider: permission looked up (asked only inside a gesture), paused() while missing, the sync after access
 *   FSX-05 sync.js: webOk only where showDirectoryPicker exists in the web page or PWA (not the apps, not claude.ai); the
 *          label follows it; SyncE2E counts the web folder as remote (end-to-end encryption by default), the apps' folder not
 * Run: node app/test/folder-fsa.test.js */
"use strict";
const assert = require("node:assert");
const S = require("../js/sync/sync.js");
global.TrellisSync = S.TrellisSync;
const F = require("../js/sync/folder-fsa.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const T0 = Date.UTC(2026, 11, 11, 10, 0);
const task = (id, title, updatedAt) => ({ id, title, updatedAt, createdAt: 1, deletedAt: null });
const snap = (deviceId, tasks) => S.buildSnapshotFrom({ tasks, projects: {}, settings: {} }, { deviceId, deviceName: deviceId }, T0).snapshot;

/** A stand-in directory: name, a Map of entries (files {text, mod} or directories), permission state, an optional failure. */
function standInDir(name, o = {}) {
  const ents = new Map(); let clock = 1000;
  const fail = () => { if (o.fail) { const e = new Error(o.fail); e.name = o.fail; throw e; } };
  const fileH = n => ({ kind: "file", name: n,
    getFile: async () => { fail(); const f = ents.get(n); if (!f) { const e = new Error("gone"); e.name = "NotFoundError"; throw e; } return { lastModified: f.mod, text: async () => f.text }; },
    createWritable: async () => { fail(); let buf = ""; return { write: async t => { buf += t; }, close: async () => { ents.set(n, { text: buf, mod: ++clock }); } }; } });
  const dir = { kind: "directory", name, ents, perm: o.perm || "granted", asked: 0,
    queryPermission: async () => dir.perm,
    requestPermission: async () => { dir.asked++; if (o.grant) dir.perm = "granted"; return dir.perm; },
    getDirectoryHandle: async (n, opt) => { fail(); if (!ents.has(n)) { if (!opt || !opt.create) { const e = new Error("NotFound"); e.name = "NotFoundError"; throw e; } ents.set(n, standInDir(n, o)); } return ents.get(n); },
    getFileHandle: async (n, opt) => { fail(); if (!ents.has(n)) { if (!opt || !opt.create) { const e = new Error("NotFound"); e.name = "NotFoundError"; throw e; } ents.set(n, { text: "", mod: ++clock }); } return fileH(n); },
    entries: async function* () { fail(); for (const [k, v] of [...ents]) yield [k, v && v.kind === "directory" ? v : fileH(k)]; },
    removeEntry: async n => { fail(); if (!ents.delete(n)) { const e = new Error("NotFound"); e.name = "NotFoundError"; throw e; } } };
  return dir;
}

test("FSX-01 the bridge over the Trellis Sync subfolder", async () => {
  const root = standInDir("Dropbox"); const b = F.bridge(root);
  assert.deepStrictEqual(await b.list(), [], "an empty folder");
  assert.ok(root.ents.get("Trellis Sync") && root.ents.get("Trellis Sync").kind === "directory", "the subfolder is made on first use");
  assert.strictEqual(await b.write("trellis-sync-a.json", "{\"x\":1}"), "trellis-sync-a.json", "the file id is its name");
  await b.write("trellis-sync-b.json", "B");
  const sub = root.ents.get("Trellis Sync"); sub.ents.set("nested", standInDir("nested"));
  const l = await b.list();
  assert.deepStrictEqual(l.map(f => f.name).sort(), ["trellis-sync-a.json", "trellis-sync-b.json"], "directories are left out");
  assert.ok(l.every(f => f.id === f.name && /^\d{4}-\d\d-\d\dT/.test(f.modifiedTime)), "modified times as ISO strings");
  assert.strictEqual(await b.read("trellis-sync-a.json"), "{\"x\":1}");
  await b.write("trellis-sync-a.json", "two"); assert.strictEqual(await b.read("trellis-sync-a.json"), "two", "a write replaces the file");
  await b.remove("trellis-sync-b.json"); await b.remove("trellis-sync-b.json"); // a file already gone is fine
  assert.deepStrictEqual((await b.list()).map(f => f.name), ["trellis-sync-a.json"]);
  assert.ok(!root.ents.has("trellis-sync-a.json"), "nothing is written next to the subfolder");
});

test("FSX-02 two devices, one folder, end-to-end encrypted, through the unchanged FolderTransport and runFileSync", async () => {
  const root = standInDir("Syncthing");
  const tr = () => S.FolderTransport(F.bridge(root)); // each device has its own handle on the same folder
  const A = S.Keyring({ on: true }); await A.unlock("folder passphrase 1");
  await S.runFileSync({ transport: tr(), local: snap("A", { t1: task("t1", "Buy milk", 100) }), deviceId: "A", now: T0, codec: A });
  const B = S.Keyring({ on: true }); await B.unlock("folder passphrase 1");
  const local = snap("B", { t2: task("t2", "Call Ana", 100) });
  const e = await S.runFileSync({ transport: tr(), local, deviceId: "B", now: T0 + 1, codec: B }).catch(x => x);
  assert.strictEqual(e && e.code, "needs_passphrase"); await B.unlock("folder passphrase 1", e.salts);
  const rb = await S.runFileSync({ transport: tr(), local, deviceId: "B", now: T0 + 2, codec: B });
  assert.deepStrictEqual(Object.keys(rb.merged.tasks).sort(), ["t1", "t2"], "B has A's task");
  const ra = await S.runFileSync({ transport: tr(), local: snap("A", { t1: task("t1", "Buy milk", 100) }), deviceId: "A", now: T0 + 3, codec: A });
  assert.deepStrictEqual(Object.keys(ra.merged.tasks).sort(), ["t1", "t2"], "A has B's task");
  const sub = root.ents.get("Trellis Sync");
  assert.deepStrictEqual([...sub.ents.keys()].sort(), ["trellis-sync-A.json", "trellis-sync-B.json"], "one file per device");
  for (const [, f] of sub.ents) { assert.ok(!/Buy milk|Call Ana/.test(f.text), "no plaintext in the folder"); assert.strictEqual(JSON.parse(f.text).format, "trellis-sync-enc"); }
});

test("FSX-03 lost permission and a folder that is gone", async () => {
  for (const [fail, want] of [["NotAllowedError", "permission"], ["SecurityError", "permission"], ["NotFoundError", null]]) {
    const root = standInDir("Gone", { fail });
    const e = await S.runFileSync({ transport: S.FolderTransport(F.bridge(root)), local: snap("A", {}), deviceId: "A", now: T0 }).catch(x => x);
    assert.strictEqual(e && e.code, "selection_required", fail + " → a message, not a crash");
    assert.strictEqual(e.fsx || null, want, fail);
    assert.ok(e.message === (want ? "permLost" : "gone"), fail + ": the fsx string (key without the catalogue in Node): " + e.message);
  }
});

test("FSX-04 the provider: permission, paused, then the sync", async () => {
  F.test.noIdb = true;
  F.state.h = null; F.state.loaded = true; F.state.perm = "";
  await assert.rejects(F.sync(snap("A", {}), { now: T0 }), e => e.code === "selection_required" && e.message === "noFolder", "no folder chosen");
  const root = standInDir("Drive", { perm: "prompt", grant: true });
  F.state.h = root;
  assert.strictEqual(F.paused(), false, "not paused before the first look");
  await assert.rejects(F.sync(snap("A", { t1: task("t1", "One", 5) }), { now: T0 }), e => e.code === "selection_required" && e.fsx === "permission");
  assert.strictEqual(root.asked, 0, "outside a click the browser is not asked");
  assert.strictEqual(F.paused(), true, "automatic syncs pause while the permission is missing");
  assert.ok(!root.ents.has("Trellis Sync"), "nothing written without permission");
  assert.strictEqual(await F.permission(root, true), "granted", "Allow access asks (inside its click)");
  assert.strictEqual(F.paused(), false);
  const r = await F.sync(snap("A", { t1: task("t1", "One", 5) }), { now: T0 + 1 });
  assert.deepStrictEqual(Object.keys(r.merged.tasks), ["t1"]);
  assert.ok(root.ents.get("Trellis Sync").ents.has("trellis-sync-A.json"), "the sync wrote this device's file");
});

test("FSX-05 sync.js: webOk, the label and end-to-end encryption by default", () => {
  const fp = S.providers.find(p => p.id === "folder");
  assert.strictEqual(typeof fp.webOk, "function"); assert.ok(!fp.appsOnly, "webOk instead of appsOnly");
  assert.strictEqual(fp.webOk(), false, "Node: no window"); assert.strictEqual(fp.available(), false);
  assert.strictEqual(fp.label, "Folder on this device (apps only)");
  assert.deepStrictEqual(S.SyncE2E.classify("folder"), { remote: false, key: null, where: "" }, "the apps' folder is not covered");
  global.LX = k => (k === "fsx.label" ? "Folder on this computer (Chrome / Edge)" : k);
  try {
    global.window = { showDirectoryPicker() {} };
    assert.strictEqual(fp.webOk(), true, "Chrome / Edge web page"); assert.strictEqual(fp.available(), true);
    assert.strictEqual(fp.label, "Folder on this computer (Chrome / Edge)");
    assert.deepStrictEqual(S.SyncE2E.classify("folder"), { remote: true, key: "folder", where: "" }, "the web folder leaves the device: remote");
    window.TRELLIS_PLATFORM = "pwa"; assert.strictEqual(fp.webOk(), true, "installed web app");
    for (const p of ["desktop", "android", "ios"]) { window.TRELLIS_PLATFORM = p; assert.strictEqual(fp.webOk(), false, p); }
    delete window.TRELLIS_PLATFORM; window.claude = { use() {} }; assert.strictEqual(fp.webOk(), false, "not inside claude.ai");
    global.window = {}; assert.strictEqual(fp.webOk(), false, "Firefox / Safari: no showDirectoryPicker"); assert.strictEqual(fp.available(), false);
    window.TrellisNative = { folder: {} }; assert.strictEqual(fp.available(), true, "the apps' bridge");
  } finally { delete global.window; delete global.LX; }
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok  ", name); }
    catch (e) { failed++; console.log("  FAIL", name, "\n", (e && e.stack) || e); }
  }
  console.log(`\nfolder-fsa: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
