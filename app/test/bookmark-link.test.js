/* Signed bookmarks through the real merge (lib/sync-merge.js): what js/projects/bookmark-link.js and the desktop shell rely on.
 *   BMU-01 a bookmark's signature and target arrive byte for byte, with a concurrent change to the same project
 *   BMU-02 two computers' linking messages both survive a merge, whichever clock is ahead, and removed ones stay removed
 * Run: node app/test/bookmark-link.test.js */
"use strict";
const assert = require("node:assert");
const M = require("../lib/sync-merge.js");
const clone = x => JSON.parse(JSON.stringify(x));
/** A computer with its own state and sync bookkeeping. @param {string} id */
const device = id => ({ state: { tasks: {}, projects: {}, settings: {} }, meta: { deviceId: id, deviceName: id, tombstones: {}, settingsTrack: {}, settingsTombstones: {}, settingsEdits: {} } });
const snap = (d, now) => { const r = M.buildSnapshotFrom(clone(d.state), d.meta, now); d.meta = Object.assign({}, d.meta, r.meta); return r.snapshot; };
const merged = (a, b) => { const r = M.mergeSnapshots(a, b); return r.snapshot || r.merged || r; };
const byId = (c, id) => (Array.isArray(c) ? c.find(x => x.id === id) : c[id]);
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const NOW = Date.now();

ok("BMU-01 a signature survives the merge", () => {
  const bm = { id: "b1", title: "Build", kind: "command", target: "code  \"/a b/ü\" 'x'", sig: { k: "ab".repeat(32), s: "cd".repeat(64) } };
  const a = device("A"), b = device("B"), base = { id: "p1", name: "P", createdAt: NOW - 9e5, updatedAt: NOW - 9e5 };
  a.state.projects.p1 = Object.assign({}, base, { bookmarks: [bm], updatedAt: NOW - 2000 }); b.state.projects.p1 = Object.assign({}, base);
  for (const [x, y] of [[a, b], [b, a]]) assert.deepStrictEqual(byId(merged(snap(x, NOW), snap(y, NOW)).projects, "p1").bookmarks, [bm]);
});
ok("BMU-02 linking messages are merged one by one", () => {
  const a = device("A"), b = device("B"), e = (m, at) => ({ m, at, updatedAt: at });
  a.state.settings.bookmarkLink = { "x:1": e("hello", NOW) }; let lib = snap(a, NOW);
  b.state.settings.bookmarkLink = { "x:1": e("hello", NOW), "x:2": e("answer", NOW - 6e5) }; // B's clock is ten minutes behind
  lib = merged(lib, snap(b, NOW - 6e5)); assert.deepStrictEqual(Object.keys(lib.settings.bookmarkLink).sort(), ["x:1", "x:2"]);
  b.state.settings.bookmarkLink = {}; const after = merged(lib, snap(b, NOW + 1000)); assert.deepStrictEqual(Object.keys((after.settings.bookmarkLink) || {}), [], "taken out on B, gone from the library");
});
console.log(`bookmark-link.test.js: ${n} checks passed`);
