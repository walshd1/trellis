/* app/lib/sync-merge.js: the pure snapshot merge shared by the app (js/sync/sync.js) and the server (server/vendor/sync-merge.js).
   Run: node app/test/sync-merge.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SM = require("../lib/sync-merge.js");
const TS = require("../js/sync/sync.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const LIB = path.join(__dirname, "..", "lib", "sync-merge.js");

ok("SM-01 js/sync/sync.js re-exports the lib's functions (one implementation)", () => {
  for (const k of ["mergeSnapshots", "planApply", "buildSnapshotFrom", "trackAfterApply", "diffStats", "pageUnits", "joinUnits", "stampPageBlocks", "mergePageBodies", "pickPage", "clampFuture", "validSnapshot", "skippedKeys", "SYNC_KEYS", "SYNC_GROUPS", "FORMAT", "VERSION", "TTL", "SKEW_MS"])
    assert.strictEqual(TS[k], SM[k], k);
});

ok("SM-02 a classic script in a page (after lib/crdt-fields.js): no module; defines only TrellisSyncMerge", () => {
  const box = {}; vm.createContext(box);
  vm.runInContext(fs.readFileSync(path.join(path.dirname(LIB), "crdt-fields.js"), "utf8") + "\n" + fs.readFileSync(LIB, "utf8") + "\n;this.__M = TrellisSyncMerge;", box);
  assert.strictEqual(typeof box.__M.mergeSnapshots, "function");
  const r = box.__M.mergeSnapshots({ tasks: { a: { id: "a", updatedAt: 1 } } }, { tasks: { a: { id: "a", updatedAt: 2, title: "b" } } }, { now: 10 });
  assert.strictEqual(r.snapshot.tasks.a.title, "b");
  assert.deepStrictEqual(fs.readFileSync(LIB, "utf8").match(/\brequire\([^)]*\)/g), ['require("./crdt-fields.js")'], "the lib requires nothing but its sibling (Node only)");
});

ok("SM-03 index.html loads lib/crdt-fields.js then lib/sync-merge.js before js/sync/sync.js and before the first start-up script that parses JSON (js/core/storage.js: SafeJSON; js/io/importers.js is a Lazy group now)", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const order = [...html.matchAll(/<script\b[^>]*\bsrc="((?:js|lib)\/[^"]+)"/g)].map(m => m[1]);
  const at = order.indexOf("lib/sync-merge.js");
  assert.strictEqual(order[at - 1], "lib/crdt-fields.js");
  assert.ok(at >= 0 && at < order.indexOf("js/sync/sync.js") && at < order.indexOf("js/core/storage.js") && !order.includes("js/io/importers.js"));
});

ok("SM-04 the server's vendored copy is the lib (run `cd server && node scripts/vendor.js ../app` after editing it)", () => {
  const vend = path.join(__dirname, "..", "..", "server", "vendor", "sync-merge.js");
  if (!fs.existsSync(vend)) { console.log("    (no server/ checkout: skipped)"); return; }
  const body = fs.readFileSync(vend, "utf8").replace(/^\/\*[^\n]*\*\/\n/, "");
  assert.strictEqual(body, fs.readFileSync(LIB, "utf8"));
  assert.ok(!fs.existsSync(path.join(path.dirname(vend), "sync.js")), "server/vendor/sync.js is gone (the server needs only the merge)");
});

/* ---------- per-field clocks (CRDT step 1; CONTRACT.md "Per-field clocks") ---------- */
const NOW = Date.UTC(2026, 10, 18, 12, 0, 0);
const H = (ms, node = "n", c = 0) => ms.toString(36).padStart(9, "0") + c.toString(36).padStart(4, "0") + node;
const snap = (tasks, extra) => Object.assign({ format: "trellis-sync", version: 1, tasks, projects: {}, pages: {}, settings: {}, tombstones: {} }, extra || {});
const both = (x, y, coll = "tasks") => { const a = SM.mergeSnapshots(snap({}, { [coll]: { r: x } }), snap({}, { [coll]: { r: y } }), { now: NOW }).snapshot[coll].r; const b = SM.mergeSnapshots(snap({}, { [coll]: { r: y } }), snap({}, { [coll]: { r: x } }), { now: NOW }).snapshot[coll].r; assert.deepStrictEqual(a, b, "the merge is symmetric"); return a; };
const base = { id: "r", title: "t", notes: "n", tags: ["a"], updatedAt: NOW - 9000, createdAt: NOW - 9e5 };
const ed = (fields, at, node, clk) => Object.assign({}, base, fields, { updatedAt: at, _clk: Object.assign({}, clk || {}, ...Object.keys(fields).map(k => ({ [k]: H(at, node) })), { "@": at }) });

ok("SM-05 per-field merge: concurrent edits to different fields both survive; the same field takes the higher clock", () => {
  const x = ed({ title: "X" }, NOW - 5000, "x"), y = ed({ tags: ["a", "b"], notes: "Y" }, NOW - 3000, "y");
  const m = both(x, y);
  assert.strictEqual(m.title, "X"); assert.deepStrictEqual(m.tags, ["a", "b"]); assert.strictEqual(m.notes, "Y");
  assert.strictEqual(m.updatedAt, NOW - 2999, "a merged copy (neither input) is 1 ms past both, so older clients pick it");
  assert.deepStrictEqual(m._clk, { title: H(NOW - 5000, "x"), tags: H(NOW - 3000, "y"), notes: H(NOW - 3000, "y"), "@": NOW - 2999 });
  assert.ok(SM.clkOf(m), "the merged copy carries current clocks");
  // the same field: the higher clock wins even when the other copy's updatedAt is newer
  const p = ed({ title: "late wall clock" }, NOW - 1000, "p"), q = Object.assign(ed({ title: "higher clock" }, NOW - 2000, "q"), {}); q._clk.title = H(NOW - 500, "q");
  assert.strictEqual(both(p, q).title, "higher clock");
  // a removed field is a field change like any other
  const r = ed({}, NOW - 1000, "r"); delete r.notes; r._clk.notes = H(NOW - 1000, "r");
  assert.ok(!("notes" in both(r, x)));
  // idempotent and absorbing: merging the result with either input again changes nothing
  assert.deepStrictEqual(both(m, x), m); assert.deepStrictEqual(both(m, y), m); assert.deepStrictEqual(both(m, m), m);
  // an older client (whole records by operation time) prefers the merged copy over either input
  assert.strictEqual(SM.pick(m, y), m); assert.strictEqual(SM.pick(y, m), m); assert.strictEqual(SM.pick(x, m), m);
  // a result equal to one input is that input, unchanged (no new updatedAt)
  const same = Object.assign({}, x, { updatedAt: NOW - 4000, _clk: Object.assign({}, x._clk, { "@": NOW - 4000 }) });
  assert.deepStrictEqual(both(x, same), same, "same fields and clocks: the newer copy as it is");
});

ok("SM-06 a copy without clocks, or with stale clocks (updatedAt moved on), merges by the whole-record rule exactly", () => {
  const x = ed({ title: "X" }, NOW - 5000, "x");
  const old = Object.assign({}, base, { notes: "old client", updatedAt: NOW - 4000 });
  assert.deepStrictEqual(both(x, old), SM.pick(x, old)); assert.deepStrictEqual(both(x, old), old);
  const stale = Object.assign(ed({ tags: ["z"] }, NOW - 6000, "s"), { notes: "edited by an old client", updatedAt: NOW - 2000 });
  assert.strictEqual(SM.clkOf(stale), null);
  assert.deepStrictEqual(both(x, stale), stale, "stale clocks: the newer whole record");
  assert.deepStrictEqual(SM.pickRecord(x, undefined, "tasks"), x);
});

ok("SM-07 deletes keep today's rules: a soft-deleted copy or a tombstone decides as before; tracked time merges on tsdAt", () => {
  const x = ed({ title: "X" }, NOW - 120000, "x"), del = Object.assign(ed({ deletedAt: NOW - 1000 }, NOW - 1000, "d"));
  assert.deepStrictEqual(both(x, del), del, "the newer delete wins (outside the 30 s window)");
  const y = ed({ notes: "Y" }, NOW - 100000, "y");
  const t = SM.mergeSnapshots(snap({ r: x }, { tombstones: { r: NOW - 50000 } }), snap({ r: y }), { now: NOW }).snapshot.tasks;
  assert.ok(!t.r, "a tombstone newer than the merged copy drops it");
  const tx = Object.assign(ed({ title: "X" }, NOW - 5000, "x"), { tsd: { "2026-11-18": 60 }, timeSpent: 1, tsdAt: NOW - 100 });
  const ty = Object.assign(ed({ notes: "Y" }, NOW - 3000, "y"), { tsd: { "2026-11-18": 30 }, timeSpent: 0, tsdAt: NOW - 900 });
  const m = both(tx, ty); assert.strictEqual(m.title, "X"); assert.strictEqual(m.notes, "Y"); assert.deepStrictEqual(m.tsd, { "2026-11-18": 60 }, "time from the copy counted further");
});

ok("SM-08 pages: body keeps the block merge where it applies, other fields merge per field; planApply re-merges per field", () => {
  const pg = { id: "r", title: "Page", body: "one ^aaaa1\n\ntwo ^bbbb2", updatedAt: NOW - 9000 };
  const x = Object.assign({}, pg, { title: "Renamed", updatedAt: NOW - 5000, _clk: { title: H(NOW - 5000, "x"), "@": NOW - 5000 } });
  const y = Object.assign({}, pg, { body: "one ^aaaa1\n\ntwo ^bbbb2\n\nthree ^cccc3", blk: { bcccc3: NOW - 3000 }, updatedAt: NOW - 3000, _clk: { body: H(NOW - 3000, "y"), blk: H(NOW - 3000, "y"), "@": NOW - 3000 } });
  const m = both(x, y, "pages"); assert.strictEqual(m.title, "Renamed"); assert.match(m.body, /three/);
  // planApply: a record edited here during the sync (base differs) merges again with the result, per field
  const local = ed({ notes: "edited during the sync" }, NOW - 100, "l");
  const merged = snap({ r: ed({ title: "from the server" }, NOW - 2000, "s") });
  const plan = SM.planApply({ tasks: { r: local }, projects: {}, pages: {}, settings: {} }, merged, { base: { tasks: { r: base }, projects: {}, pages: {} } });
  assert.strictEqual(plan.putTasks[0].title, "from the server"); assert.strictEqual(plan.putTasks[0].notes, "edited during the sync");
});

ok("SM-09 untrusted _clk: huge, malformed or far-future clocks are dropped or clamped (clampFuture, both sides)", () => {
  const far = H(NOW + 365 * 864e5, "evil");
  const evil = ed({ title: "evil" }, NOW - 1000, "e"); evil._clk.title = far; evil._clk.junk = "NOT A CLOCK"; evil._clk.n = 5; evil._clk["x".repeat(65)] = H(NOW, "e");
  const c = SM.clampFuture(snap({ r: evil }), NOW).tasks.r._clk;
  assert.strictEqual(c.title, H(NOW, "evil"), "a far-future clock is clamped to now (counter 0, same node)");
  assert.ok(!("junk" in c) && !("n" in c) && !("x".repeat(65) in c), "malformed entries and over-long keys are dropped");
  assert.strictEqual(evil._clk.title, far, "the input is not changed (copy on write)");
  const huge = ed({ title: "big" }, NOW - 1000, "h"); for (let i = 0; i < SM.MAX_CLK_KEYS + 10; i++) huge._clk["f" + i] = H(NOW - 1000, "h");
  assert.ok(!("_clk" in SM.clampFuture(snap({ r: huge }), NOW).tasks.r), "more than MAX_CLK_KEYS entries: _clk is dropped, the whole-record rule applies");
  for (const bad of [[H(NOW, "a")], "x", 7, null]) { const r = Object.assign({}, base, { _clk: bad }); assert.ok(!("_clk" in SM.clampFuture(snap({ r }), NOW).tasks.r), JSON.stringify(bad)); }
  const futAt = Object.assign(ed({ title: "A" }, NOW + 864e5, "a")); const fc = SM.clampFuture(snap({ r: futAt }), NOW).tasks.r;
  assert.strictEqual(fc.updatedAt, NOW); assert.strictEqual(fc._clk["@"], NOW, "\"@\" is clamped with updatedAt, so the copy keeps current clocks"); assert.ok(SM.clkOf(fc));
  const badAt = Object.assign(ed({ title: "A" }, NOW - 5, "a")); badAt._clk["@"] = "NOW - 5"; assert.ok(!("@" in SM.clampFuture(snap({ r: badAt }), NOW).tasks.r._clk));
  // a prototype key in _clk never reaches a merged object
  const proto = JSON.parse(`{"id":"r","title":"p","updatedAt":${NOW - 10},"_clk":{"__proto__":{"polluted":1},"title":"${H(NOW - 10, "p")}","@":${NOW - 10}}}`);
  const m = both(proto, ed({ notes: "q" }, NOW - 20, "q")); assert.strictEqual(({}).polluted, undefined); assert.strictEqual(m.title, "p");
  assert.ok(SM.validClock(H(NOW, "a")) && !SM.validClock("A".repeat(14)) && SM.clampClock(far, NOW) === H(NOW, "evil"));
});

ok("SM-10 R4-01: a snapshot nested thousands of levels deep is pruned, not a stack overflow (client merge, server merge, validation)", () => {
  const nest = n => { let s = "1"; for (let i = 0; i < n; i++) s = '{"a":' + s + "}"; return JSON.parse(s); };
  const mk = v => ({ format: SM.FORMAT, version: SM.VERSION, tasks: { t1: { id: "t1", title: "x", updatedAt: NOW - 10, meta: v } }, projects: {}, pages: {}, settings: { log: nest(15000) }, settingsMeta: { log: NOW - 5 }, tombstones: {} });
  const mine = { format: SM.FORMAT, version: SM.VERSION, tasks: { t1: { id: "t1", title: "mine", updatedAt: NOW - 5000 } }, projects: {}, pages: {}, settings: { log: { "2026-01-01": 1 } }, settingsMeta: { log: NOW - 50 }, tombstones: {} };
  const m = SM.mergeSnapshots(JSON.parse(JSON.stringify(mine)), mk(nest(15000)), { now: NOW });
  assert.strictEqual(m.snapshot.tasks.t1.title, "x", "the merge completes and keeps the newer record");
  let d = 0, o = m.snapshot.tasks.t1.meta; while (o && typeof o === "object") { o = o.a; d++; } assert.ok(d < SM.MAX_DEPTH, "the deep field is cut below MAX_DEPTH: " + d);
  JSON.stringify(m.snapshot); // serialises without RangeError
  const srv = require("../../server/src/merge.js");
  assert.match(String(srv.validateSnapshot(mk(nest(15000)))), /nested more than/, "the server rejects the upload");
  assert.ok(srv.mergeSnapshots(JSON.parse(JSON.stringify(mine)), mk(nest(15000)), { now: NOW }).snapshot.tasks.t1, "the server merge (folder files skip validation) completes too");
  const ok40 = { a: 1 }; let cur = ok40; for (let i = 0; i < 30; i++) { cur.b = { c: i }; cur = cur.b; }
  assert.strictEqual(SM.pruneDeep({ tasks: { t: { id: "t", x: ok40 } } }, SM.MAX_DEPTH, true), 0, "ordinary nesting is left alone");
  assert.strictEqual(srv.validateSnapshot(Object.assign(mk(ok40), { settings: { log: { "2026-01-01": 1 } } })), null);
});

ok("SM-11 page block stamps (blk) come out in one key order whatever order the copies held them in (else a device and the server push the page back and forth for ever)", () => {
  const NOW = Date.now(), body = "Para one\n\nPara two\n\nPara three";
  const ids = SM.pageUnits(body).map(u => u.id);
  const stamps = { [ids[0]]: NOW - 900, [ids[1]]: -(NOW - 800), [ids[2]]: NOW - 700, hgone1: -(NOW - 600), hgone2: -(NOW - 500) };
  const ordered = keys => { const o = {}; keys.forEach(k => { o[k] = stamps[k]; }); return o; };
  // field clocks (_clk) as real records carry them: the per-field merge, where the arguments' order used to set blk's key order
  const base = { id: "pg1", title: "P", body, updatedAt: NOW - 400, _clk: { title: "0mxbupcea0000hkq4gq9ghs", body: "0mxbupvlv0000wfsfyqf1nf", blk: "0mxbupvlv0000wfsfyqf1nf", "@": NOW - 400 } };
  const x = Object.assign({}, base, { blk: ordered([ids[0], ids[1], ids[2], "hgone1", "hgone2"]) });
  const y = Object.assign({}, base, { blk: ordered(["hgone2", ids[2], "hgone1", ids[1], ids[0]]) });
  const J = v => JSON.stringify(v);
  assert.strictEqual(J(SM.mergePageBodies(x, y).blk), J(SM.mergePageBodies(y, x).blk), "mergePageBodies: same JSON both ways");
  const snap = p => ({ format: SM.FORMAT, version: SM.VERSION, tasks: {}, projects: {}, pages: { pg1: p }, settings: {}, settingsMeta: {}, tombstones: {} });
  const a = SM.mergeSnapshots(snap(x), snap(y), { now: NOW }).snapshot.pages.pg1, b = SM.mergeSnapshots(snap(y), snap(x), { now: NOW }).snapshot.pages.pg1;
  assert.strictEqual(J(a), J(b), "mergeSnapshots: the merged page is the same JSON both ways");
  const srv = require("../../server/src/merge.js");
  assert.strictEqual(J(srv.mergeSnapshots(snap(y), snap(x), { now: NOW }).snapshot.pages.pg1), J(a), "the server's merge gives the device's JSON");
  const st = SM.stampPageBlocks("Para one", body, ordered(["hgone2", "hgone1"]), NOW);
  assert.deepStrictEqual(Object.keys(st), Object.keys(st).slice().sort(), "stampPageBlocks writes its keys sorted");
});

console.log(`sync-merge.test.js: ${n} checks passed`);
