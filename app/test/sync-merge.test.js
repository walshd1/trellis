/* app/lib/sync-merge.js: the pure snapshot merge shared by the app (js/sync.js) and the server (server/vendor/sync-merge.js).
   Run: node app/test/sync-merge.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SM = require("../lib/sync-merge.js");
const TS = require("../js/sync.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const LIB = path.join(__dirname, "..", "lib", "sync-merge.js");

ok("SM-01 js/sync.js re-exports the lib's functions (one implementation)", () => {
  for (const k of ["mergeSnapshots", "planApply", "buildSnapshotFrom", "trackAfterApply", "diffStats", "pageUnits", "joinUnits", "stampPageBlocks", "mergePageBodies", "pickPage", "clampFuture", "validSnapshot", "skippedKeys", "SYNC_KEYS", "SYNC_GROUPS", "FORMAT", "VERSION", "TTL", "SKEW_MS"])
    assert.strictEqual(TS[k], SM[k], k);
});

ok("SM-02 a classic script in a page: no require, no module; defines only TrellisSyncMerge", () => {
  const box = {}; vm.createContext(box);
  vm.runInContext(fs.readFileSync(LIB, "utf8") + "\n;this.__M = TrellisSyncMerge;", box);
  assert.strictEqual(typeof box.__M.mergeSnapshots, "function");
  const r = box.__M.mergeSnapshots({ tasks: { a: { id: "a", updatedAt: 1 } } }, { tasks: { a: { id: "a", updatedAt: 2, title: "b" } } }, { now: 10 });
  assert.strictEqual(r.snapshot.tasks.a.title, "b");
  assert.ok(!/\brequire\(/.test(fs.readFileSync(LIB, "utf8")), "the lib requires nothing");
});

ok("SM-03 index.html loads lib/sync-merge.js right before js/sync.js", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const order = [...html.matchAll(/<script\b[^>]*\bsrc="((?:js|lib)\/[^"]+)"/g)].map(m => m[1]);
  assert.strictEqual(order[order.indexOf("js/sync.js") - 1], "lib/sync-merge.js");
});

ok("SM-04 the server's vendored copy is the lib (run `cd server && node scripts/vendor.js ../app` after editing it)", () => {
  const vend = path.join(__dirname, "..", "..", "server", "vendor", "sync-merge.js");
  if (!fs.existsSync(vend)) { console.log("    (no server/ checkout: skipped)"); return; }
  const body = fs.readFileSync(vend, "utf8").replace(/^\/\*[^\n]*\*\/\n/, "");
  assert.strictEqual(body, fs.readFileSync(LIB, "utf8"));
  assert.ok(!fs.existsSync(path.join(path.dirname(vend), "sync.js")), "server/vendor/sync.js is gone (the server needs only the merge)");
});

console.log(`sync-merge.test.js: ${n} checks passed`);
