/* app/lib/sync-merge.js: the pure snapshot merge shared by the app (js/sync/sync.js) and the server (server/vendor/sync-merge.js).
   Run: node app/test/sync-merge.test.js */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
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
  if (!fs.existsSync(vend)) { return skip("sync-merge.test.js", "no server/ checkout"); }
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


// SM-12.. pin behaviour that scripts/mutate.js showed no test held (docs/testing.md "Mutation testing").
ok("SM-12 settings sync groups: the defaults (which groups are on), skippedKeys for no choice, a bad choice and explicit choices", () => {
  assert.deepStrictEqual(SM.SYNC_GROUPS.map(g => [g.id, g.on]), [["tags", true], ["filters", true], ["stats", true], ["gtd", false], ["appearance", false], ["calendar", false], ["choices", true]]);
  const keysOf = (...ids) => ids.flatMap(id => SM.SYNC_GROUPS.find(g => g.id === id).keys);
  assert.deepStrictEqual(SM.skippedKeys(), keysOf("gtd", "appearance", "calendar"));
  assert.deepStrictEqual(SM.skippedKeys("tags"), keysOf("gtd", "appearance", "calendar"), "not an object: the defaults");
  assert.deepStrictEqual(SM.skippedKeys({ gtd: 1, tags: 0, choices: false }), keysOf("tags", "appearance", "calendar", "choices"));
  assert.deepStrictEqual(SM.DATE_KEYS, { log: true, metrics: true });
  assert.deepStrictEqual([SM.num(5), SM.num(Infinity), SM.num(NaN), SM.num("5")], [5, 0, 0, 0]);
});

ok("SM-13 clampFuture at exactly SKEW_MS ahead: kept; one millisecond more: now (records, ISO times, tombstones, settings stamps, signed page block stamps)", () => {
  const now = 1e12, edge = now + SM.SKEW_MS, past = edge + 1;
  const snap = {
    tasks: { a: { id: "a", updatedAt: edge, createdAt: past, deletedAt: new Date(past).toISOString() }, b: { id: "b", updatedAt: edge } },
    pages: { p: { id: "p", updatedAt: 1, blk: { x: edge, y: -past, z: past, w: -edge } } },
    savedAt: past, tombstones: { t1: edge, t2: past, t3: new Date(5000).toISOString(), t4: "garbage", t5: Infinity },
    settingsMeta: { s1: edge, s2: past }, settingsTombstones: { k: { i1: past, i2: edge } }, settings: { log: { [past]: 1 } },
  };
  const out = SM.clampFuture(snap, now);
  assert.deepStrictEqual(out.tasks.a, { id: "a", updatedAt: edge, createdAt: now, deletedAt: now });
  assert.strictEqual(out.tasks.b, snap.tasks.b, "an unchanged record stays the same object");
  assert.deepStrictEqual(out.pages.p.blk, { x: edge, y: -now, z: now, w: -edge }, "block stamps are signed: a negative one clamps to -now");
  assert.strictEqual(out.savedAt, now);
  assert.deepStrictEqual(out.tombstones, { t1: edge, t2: now, t3: 5000 }, "ISO tombstones parsed; unreadable and infinite ones dropped");
  assert.deepStrictEqual(out.settingsMeta, { s1: edge, s2: now });
  assert.deepStrictEqual(out.settingsTombstones, { k: { i1: now, i2: edge } });
  assert.strictEqual(out.settings, snap.settings, "log / metrics keys are dates, not stamps: left alone");
  const calm = { tasks: { a: { id: "a", updatedAt: 1 } }, tombstones: { t: 1 }, settingsMeta: { s: 1 }, settingsTombstones: { k: { i: 1 } } };
  const c2 = SM.clampFuture(calm, now);
  for (const k of ["tasks", "tombstones", "settingsMeta", "settingsTombstones"]) assert.strictEqual(c2[k], calm[k], k + ": nothing to clamp, the same object");
  assert.strictEqual(SM.clampFuture(null, now), null); assert.strictEqual(SM.clampFuture("x", now), "x");
});


ok("SM-14 settings merge: dated keys take the per-day maximum (nested, one-sided, non-numbers by the newer side), plain values by the newer stamp (a on a tie), items by their own stamps and tombstones", () => {
  const S = (settings, settingsMeta, settingsTombstones) => snap({}, { settings, settingsMeta: settingsMeta || {}, settingsTombstones: settingsTombstones || {} });
  const m = (a, b) => SM.mergeSnapshots(a, b, { now: NOW }).snapshot;
  const log = m(S({ log: { d1: 3, d2: { a: 1, b: 5 }, d3: 7, d4: "x", d5: 1 } }, { log: 10 }), S({ log: { d1: 5, d2: { a: 4 }, d4: "y", d5: "z", d6: 2 } }, { log: 20 }));
  assert.deepStrictEqual(log.settings.log, { d1: 5, d2: { a: 4, b: 5 }, d3: 7, d4: "y", d5: "z", d6: 2 });
  assert.strictEqual(log.settingsMeta.log, 20);
  const log2 = m(S({ log: { d4: "x" } }, { log: 20 }), S({ log: { d4: "y" } }, { log: 10 }));
  assert.deepStrictEqual(log2.settings.log, { d4: "x" }, "a non-number: the side stamped later");
  const tie = m(S({ log: { d4: "x" } }, { log: 10 }), S({ log: { d4: "y" } }, { log: 10 }));
  assert.deepStrictEqual(tie.settings.log, { d4: "x" }, "a tie: a's");
  assert.deepStrictEqual(m(S({ log: { d: 1 } }), S({})).settings.log, { d: 1 }, "one side only");
  assert.deepStrictEqual(m(S({}), S({ log: { d: 2 } })).settings.log, { d: 2 });
  // plain values
  assert.strictEqual(m(S({ forecastTag: "a" }, { forecastTag: 5 }), S({ forecastTag: "b" }, { forecastTag: 6 })).settings.forecastTag, "b");
  assert.strictEqual(m(S({ forecastTag: "a" }, { forecastTag: 6 }), S({ forecastTag: "b" }, { forecastTag: 5 })).settings.forecastTag, "a");
  assert.strictEqual(m(S({ forecastTag: "a" }, { forecastTag: 5 }), S({ forecastTag: "b" }, { forecastTag: 5 })).settings.forecastTag, "a", "a tie: a's");
  assert.strictEqual(m(S({ forecastTag: null }, { forecastTag: 5 }), S({ forecastTag: { x: 1 } }, { forecastTag: 6 })).settings.forecastTag.x, 1, "null against an object: a plain value");
  // items: by updatedAt, else the side stamped later; tombstones at or after an item's stamp drop it
  const it = m(S({ contexts: [{ id: "1", n: "a", updatedAt: 50 }, { id: "2", n: "a" }, { id: "3", n: "same" }, { id: "4", updatedAt: 30 }] }, { contexts: 40 }, { contexts: { 4: 30 } }),
    S({ contexts: [{ id: "1", n: "b", updatedAt: 40 }, { id: "2", n: "b" }, { id: "3", n: "same" }, { id: "5", n: "new" }] }, { contexts: 45 }, { contexts: { 5: 44 } }));
  assert.deepStrictEqual(it.settings.contexts, [{ id: "1", n: "a", updatedAt: 50 }, { id: "2", n: "b" }, { id: "3", n: "same" }, { id: "5", n: "new" }]);
  const it2 = m(S({ contexts: [{ id: "1", n: "a", updatedAt: 40 }, { id: "4", updatedAt: 31 }] }, { contexts: 40 }, { contexts: { 4: 30 } }), S({ contexts: [{ id: "1", n: "b", updatedAt: 40 }, { id: "9" }] }, { contexts: 39 }, { contexts: { 9: 39 } }));
  assert.deepStrictEqual(it2.settings.contexts, [{ id: "1", n: "a", updatedAt: 40 }, { id: "4", updatedAt: 31 }], "equal stamps: a's; a tombstone older than the item keeps it, one as old as the side's stamp drops it");
  const map = m(S({ tagColors: { red: "#f00" } }, { tagColors: 1 }), S({ tagColors: { blue: "#00f", red: "#e00" } }, { tagColors: 2 }));
  assert.deepStrictEqual(map.settings.tagColors, { blue: "#00f", red: "#e00" }, "a map setting stays a map, in the newer side's order");
});

ok("SM-15 clampFuture clamps settings items stamped in the future (lists and maps); clkOf wants an object with a numeric \"@\" equal to updatedAt; pickRecord skips unsafe keys", () => {
  const now = 1e12, past = now + SM.SKEW_MS + 1, edge = now + SM.SKEW_MS;
  const snapS = { settings: { contexts: [{ id: "a", updatedAt: past }, { id: "b", updatedAt: edge }, "plain"], tagMeta: { x: { updatedAt: past }, y: { updatedAt: 1 } }, forecastTag: "t", areas: [{ id: "c", updatedAt: 1 }] } };
  const out = SM.clampFuture(snapS, now);
  assert.deepStrictEqual(out.settings.contexts, [{ id: "a", updatedAt: now }, { id: "b", updatedAt: edge }, "plain"]);
  assert.deepStrictEqual(out.settings.tagMeta, { x: { updatedAt: now }, y: { updatedAt: 1 } });
  assert.strictEqual(out.settings.tagMeta.y, snapS.settings.tagMeta.y);
  assert.strictEqual(out.settings.areas, snapS.settings.areas, "nothing to clamp: the same list");
  assert.strictEqual(out.settings.forecastTag, "t");
  assert.strictEqual(SM.clampFuture({ settings: { areas: [{ id: "c", updatedAt: 1 }] } }, now).settings.areas.length, 1);
  const calm = { settings: { areas: [{ id: "c" }] } }; assert.strictEqual(SM.clampFuture(calm, now).settings, calm.settings);
  // clkOf
  assert.deepStrictEqual(SM.clkOf({ updatedAt: 5, _clk: { "@": 5, t: "x" } }), { "@": 5, t: "x" });
  for (const r of [null, { updatedAt: 5 }, { updatedAt: 5, _clk: "x" }, { updatedAt: 5, _clk: [5] }, { updatedAt: 5, _clk: { "@": "5" } }, { updatedAt: 6, _clk: { "@": 5 } }]) assert.strictEqual(SM.clkOf(r), null, JSON.stringify(r));
  const arr = [1]; arr["@"] = 5; assert.strictEqual(SM.clkOf({ updatedAt: 5, _clk: arr }), null, "an array with an \"@\" is not a clock map");
  // gcClk: nothing to collect without a watermark
  const c = { "@": 5, "steps.a": "~" + H(1) };
  for (const gc of [null, {}, { below: {} }, { below: new Map() }]) assert.strictEqual(SM.gcClk(c, gc), c);
  assert.strictEqual(SM.gcClk("x", { below: new Map([["n", NOW]]) }), "x");
  assert.deepStrictEqual(SM.gcClk(c, { below: new Map([["n", NOW]]) }), { "@": 5 }, "a tombstone below the watermark goes");
  // pickRecord: an unsafe key never reaches the merged copy; an unstamped field tied on time goes to the larger JSON
  const T = NOW - 1000;
  const x = { id: "r", updatedAt: T, title: "a", _clk: { "@": T, title: H(T, "x") } };
  const y = JSON.parse(`{"id":"r","updatedAt":${T},"notes":"b","constructor":{"p":1},"_clk":{"@":${T},"notes":"${H(T, "y")}"}}`);
  for (const r of [SM.pickRecord(x, y, "tasks"), SM.pickRecord(y, x, "tasks")]) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(r, "constructor"), false);
    assert.deepStrictEqual([r.title, r.notes, r.updatedAt], ["a", "b", T + 1]);
  }
  const p = { id: "r", updatedAt: T, title: "aa", notes: "1", _clk: { "@": T, notes: H(T, "x") } }, q = { id: "r", updatedAt: T, title: "ab", notes: "2", _clk: { "@": T, notes: H(T - 5, "x") } };
  for (const r of [SM.pickRecord(p, q, "tasks"), SM.pickRecord(q, p, "tasks")]) assert.deepStrictEqual([r.title, r.notes], ["ab", "1"]);
});


ok("SM-16 delete rules at their edges: rev decides inside the window (also for a tombstone), the time fields follow tsdAt, a tombstone lives exactly TTL", () => {
  const T = NOW - 5000;
  const live = r => Object.assign({ id: "r", title: "a", updatedAt: T }, r), del = r => Object.assign({ id: "r", title: "a", updatedAt: T + 1000, deletedAt: T + 1000 }, r);
  assert.strictEqual(SM.liveSurvives(live({ rev: 2 }), T + 1000, del({ rev: 1 })), true, "a newer rev survives a delete of the same body");
  assert.strictEqual(SM.liveSurvives(live({ rev: 1 }), T + 1000, del({ rev: 2 })), false);
  assert.strictEqual(SM.liveSurvives(live({ rev: 3 }), T + 1000, null), true, "a tombstone (no deleted copy) inside the window");
  assert.strictEqual(SM.liveSurvives(live({}), T + 1000, del({})), false, "the same body, no revs: the delete wins");
  assert.strictEqual(SM.liveSurvives(live({ title: "b" }), T + 1000, del({})), true, "an edit the delete did not see survives");
  assert.strictEqual(SM.liveSurvives(live({}), T + 31000, del({ title: "b" })), false, "outside the window: time decides");
  // withTime
  const w = { id: "r", tsd: { d: 1 }, timeSpent: 1, tsdAt: 10 }, src = { id: "r", tsd: { d: 5 }, tsdAt: 20 };
  assert.deepStrictEqual(SM.withTime(w, src), { id: "r", tsd: { d: 5 }, tsdAt: 20 }, "the further-counted copy's time; a field it lacks goes");
  assert.strictEqual(SM.withTime(w, Object.assign({}, src, { tsdAt: 10 })), w, "equal stamps: the winner's time");
  assert.strictEqual(SM.withTime(w, Object.assign({}, src, { deletedAt: 1 })), w);
  const wd = Object.assign({}, w, { deletedAt: 1 }); assert.strictEqual(SM.withTime(wd, src), wd);
  assert.strictEqual(SM.withTime(w, w), w); assert.strictEqual(SM.withTime(null, src), null); assert.strictEqual(SM.withTime(w, null), w);
  // tombstones: kept up to exactly TTL old
  const tb = SM.mergeSnapshots(snap({}, { tombstones: { a: NOW - SM.TTL, b: NOW - SM.TTL - 1 } }), snap({}, { tombstones: { a: NOW - SM.TTL - 5, c: NOW - 1 } }), { now: NOW }).snapshot.tombstones;
  assert.deepStrictEqual(tb, { a: NOW - SM.TTL, c: NOW - 1 });
});


ok("SM-17 page units: math, details and ::: blocks (nested, unclosed) are one unit; headings and ^id lines end a unit; list items; separators; duplicate ids", () => {
  const u = b => SM.pageUnits(b).map(x => [x.md, x.sep]);
  assert.deepStrictEqual(u("$$\nx\n$$\nafter"), [["$$\nx\n$$", ""], ["after", "\n"]]);
  assert.deepStrictEqual(u("$$\nunclosed\nmore"), [["$$\nunclosed\nmore", ""]], "an unclosed block runs to the end");
  assert.deepStrictEqual(u("$$ a $$\nnext"), [["$$ a $$\nnext", ""]], "one-line math is a paragraph line");
  assert.deepStrictEqual(u("<details>\n<details>\ninner\n</details>\nmid\n</details>\nafter"), [["<details>\n<details>\ninner\n</details>\nmid\n</details>", ""], ["after", "\n"]]);
  assert.deepStrictEqual(u("<details>\nnever closed\nx"), [["<details>\nnever closed\nx", ""]]);
  assert.deepStrictEqual(u(":::note\n:::tip\nin\n:::\nmid\n:::\nafter"), [[":::note\n:::tip\nin\n:::\nmid\n:::", ""], ["after", "\n"]]);
  assert.deepStrictEqual(u(":::note\nopen\n::::\nx"), [[":::note\nopen\n::::\nx", ""]], "a fence of another length does not close it");
  assert.deepStrictEqual(u("# Head\nnext line"), [["# Head", ""], ["next line", "\n"]]);
  assert.deepStrictEqual(u("para ^abcd\nnext"), [["para ^abcd", ""], ["next", "\n"]]);
  assert.deepStrictEqual(u("- item\n  cont\nnot cont"), [["- item\n  cont", ""], ["not cont", "\n"]]);
  assert.deepStrictEqual(u("10. item\n2) x"), [["10. item", ""], ["2) x", "\n"]]);
  assert.deepStrictEqual(u("x\n\n\ny"), [["x", ""], ["y", "\n\n\n"]]);
  const same = SM.pageUnits("same\n\nsame"); assert.deepStrictEqual(same.map(x => x.id), ["h" + SM.fnv("same") + ".0", "h" + SM.fnv("same") + ".1"]);
  const dup = SM.pageUnits("a ^abcd\n\nb ^abcd");
  assert.deepStrictEqual(dup.map(x => [x.id, x.explicit]), [["babcd", true], ["h" + SM.fnv("b ^abcd") + ".0", false]], "a repeated ^id: the second is hashed");
  assert.strictEqual(SM.joinUnits([{ md: "a", sep: "" }, { md: "b", sep: "" }, { md: "c", sep: "\n" }]), "a\n\nb\nc", "no separator: a blank line");
  assert.deepStrictEqual(SM.stampPageBlocks("a", "a", { x: 1 }, 50), { x: 1 }, "an unchanged body stamps nothing");
  assert.deepStrictEqual(SM.stampPageBlocks("a\n\nb", "a\n\nc", {}, 50), { ["h" + SM.fnv("c") + ".0"]: 50, ["h" + SM.fnv("b") + ".0"]: -50 });
});


ok("SM-18 settings bookkeeping: tombstones of re-added items, settings tombstones live exactly TTL, trackAfterApply, diffStats, planApply's settings, conflict counting", () => {
  const J = v => JSON.stringify(v);
  const meta = { settingsTrack: { contexts: { hash: J([{ id: "1" }, { id: "2" }]), stamp: 100, ids: ["1", "2"] } },
    settingsTombstones: { contexts: { 3: NOW - 10, 4: NOW - 5 }, areas: { x: NOW - SM.TTL, y: NOW - SM.TTL - 1 }, people: { z: NOW - SM.TTL - 1 } } };
  const r = SM.buildSnapshotFrom({ settings: { contexts: [{ id: "1" }, { id: "3" }, { id: "4" }] } }, meta, NOW);
  assert.deepStrictEqual(r.snapshot.settingsTombstones, { contexts: { 2: NOW }, areas: { x: NOW - SM.TTL } }, "2 removed now; 3 and 4 added back after their tombstones; exactly TTL old stays; an emptied key goes");
  assert.deepStrictEqual(r.meta.settingsTrack.contexts, { hash: J([{ id: "1" }, { id: "3" }, { id: "4" }]), stamp: NOW, ids: ["1", "3", "4"] });
  const r2 = SM.buildSnapshotFrom({ settings: { contexts: [{ id: "1" }, { id: "3" }] } }, { settingsTrack: meta.settingsTrack, settingsTombstones: { contexts: { 3: NOW } }, settingsEdits: { contexts: NOW } }, NOW);
  assert.deepStrictEqual(r2.snapshot.settingsTombstones, { contexts: { 2: NOW, 3: NOW } }, "a tombstone as new as the item's stamp stays");
  // trackAfterApply: keys of the merged settings (not skipped ones), their stamps (1 without one) and item ids
  const cal = SM.SYNC_GROUPS.find(g => g.id === "calendar").keys[0];
  const t = SM.trackAfterApply({ settingsTrack: { areas: { hash: "x", stamp: 3, ids: [] } } }, { settings: { contexts: ["a", "b"], tagColors: { r: 1 }, [cal]: 1 }, settingsMeta: { contexts: 9 }, settingsTombstones: { k: { i: 1 } }, tombstones: { a: 1 } });
  assert.deepStrictEqual(t, { settingsTrack: { areas: { hash: "x", stamp: 3, ids: [] }, contexts: { hash: J(["a", "b"]), stamp: 9, ids: ["a", "b"] }, tagColors: { hash: J({ r: 1 }), stamp: 1, ids: ["r"] } }, settingsTombstones: { k: { i: 1 } }, tombstones: { a: 1 } });
  assert.deepStrictEqual(SM.trackAfterApply({}, {}), { settingsTrack: {}, settingsTombstones: {}, tombstones: {} });
  // diffStats
  assert.deepStrictEqual(SM.diffStats({ tasks: { a: { id: "a" }, b: { id: "b", t: 1 }, c: { id: "c" } } }, { tasks: { b: { id: "b", t: 2 }, c: { id: "c" }, d: { id: "d" } } }), { added: 1, updated: 1, removed: 1 });
  assert.deepStrictEqual(SM.diffStats(null, { tasks: { a: {} } }), { added: 1, updated: 0, removed: 0 });
  assert.deepStrictEqual(SM.diffStats({ tasks: { a: {} } }, null), { added: 0, updated: 0, removed: 1 });
  // planApply: settings that differ, not skipped ones, not one changed here during the sync
  const p = SM.planApply({ settings: { contexts: ["a"], areas: ["x"], tagColors: { r: 1 } }, tasks: {} }, { settings: { contexts: ["a"], areas: ["y"], tagColors: { r: 2 }, forecastTag: "f" }, tasks: {} }, { skip: ["tagColors"] });
  assert.deepStrictEqual(p.settings, { areas: ["y"], forecastTag: "f" });
  assert.deepStrictEqual(SM.planApply({ settings: { areas: ["mine"] } }, { settings: { areas: ["y"], people: ["p"] } }, { base: { settings: { areas: ["x"] } } }).settings, { people: ["p"] });
  assert.deepStrictEqual(SM.planApply({ settings: { areas: ["x"] } }, { settings: { areas: ["y"] } }, { base: { settings: { areas: ["x"] } } }).settings, { areas: ["y"] }, "unchanged here: applied");
  assert.deepStrictEqual(SM.planApply({}, {}).settings, {});
  // conflicts: both sides changed a record since the last sync, with different content
  const sn = tasks => ({ format: "trellis-sync", version: 1, tasks, projects: {}, pages: {}, settings: {}, tombstones: {} });
  const m = SM.mergeSnapshots(sn({ a: { id: "a", updatedAt: 50, title: "x" }, b: { id: "b", updatedAt: 50 }, c: { id: "c", updatedAt: 5, t: 1 }, e: { id: "e", updatedAt: 60, t: 1 } }), sn({ a: { id: "a", updatedAt: 60, title: "y" }, b: { id: "b", updatedAt: 50 }, c: { id: "c", updatedAt: 60, t: 2 }, e: { id: "e", updatedAt: 10, t: 2 } }), { now: NOW, since: 10 });
  assert.deepStrictEqual(m.stats, { added: 0, updated: 2, removed: 0, conflicts: 1, conflictIds: ["a"], cycleIds: [], staleIds: [] }, "b: the same; c and e: one side only changed since 10");
  assert.strictEqual(SM.mergeSnapshots(sn({ a: { id: "a", updatedAt: 50, title: "x" } }), sn({ a: { id: "a", updatedAt: 60, title: "y" } }), { now: NOW }).stats.conflicts, 0, "no since: no conflicts counted");
});

ok("SM-19 a device or snapshot away longer than the tombstone TTL does not bring back records removed elsewhere: they come out in the trash (app/CONTRACT.md)", () => {
  const D = 864e5, T = Date.UTC(2026, 11, 1), TTL = SM.TTL;
  const snap = (o, recs) => Object.assign({ format: "trellis-sync", version: 1, tasks: {}, projects: {}, pages: {}, settings: {}, tombstones: {} }, o, recs);
  const rec = (id, at, more) => Object.assign({ id, createdAt: at, updatedAt: at, title: id }, more);
  // a device last synced 100 days ago; the server copy is a day old (another device synced since and purged "gone" 95 days ago)
  const local = snap({ savedAt: T, syncedAt: T - 100 * D }, { tasks: { gone: rec("gone", T - 120 * D), edited: rec("edited", T - 2 * D), done: rec("done", T - 130 * D, { deletedAt: T - 130 * D }), both: rec("both", T - 200 * D) }, projects: { oldp: rec("oldp", T - 150 * D) } });
  const server = snap({ savedAt: T - D }, { tasks: { both: rec("both", T - 200 * D), fresh: rec("fresh", T - 3 * D) } });
  for (const [x, y, name] of [[local, server, "device side"], [server, local, "server side"]]) {
    const m = SM.mergeSnapshots(JSON.parse(JSON.stringify(x)), JSON.parse(JSON.stringify(y)), { now: T });
    const s = m.snapshot;
    assert.strictEqual(s.tasks.gone.deletedAt, T, name + ": an unchanged record only the stale side holds is in the trash"); assert.strictEqual(s.tasks.gone.updatedAt, T); assert.strictEqual(s.tasks.gone.title, "gone", "kept whole (restorable)");
    assert.strictEqual(s.projects.oldp.deletedAt, T, name + ": projects too");
    assert.ok(!s.tasks.edited.deletedAt, name + ": a record edited after the device's last sync stays (a deliberate change)");
    assert.strictEqual(s.tasks.done.deletedAt, T - 130 * D, name + ": an already trashed record is left as it is");
    assert.ok(!s.tasks.both.deletedAt && !s.tasks.fresh.deletedAt, name + ": records the other side holds are merged as usual");
    assert.deepStrictEqual(m.stats.staleIds.slice().sort(), ["gone", "oldp"]);
    assert.strictEqual(JSON.stringify(SM.mergeSnapshots(JSON.parse(JSON.stringify(s)), JSON.parse(JSON.stringify(x)), { now: T + 1000 }).snapshot.tasks), JSON.stringify(s.tasks), name + ": the stale copy merged again changes nothing");
  }
  // opts.since (the device's last sync) counts like syncedAt: a sync file merge without syncedAt in the local copy
  const noSa = snap({ savedAt: T }, { tasks: { gone: rec("gone", T - 120 * D) } });
  assert.strictEqual(SM.mergeSnapshots(JSON.parse(JSON.stringify(noSa)), JSON.parse(JSON.stringify(server)), { now: T, since: T - 100 * D }).snapshot.tasks.gone.deletedAt, T);
  // a tombstone still there: removed, as before (not trashed)
  const tomb = snap({ savedAt: T - D, tombstones: { gone: T - 60 * D } }, { tasks: { fresh: rec("fresh", T - 3 * D) } });
  const mt = SM.mergeSnapshots(JSON.parse(JSON.stringify(local)), tomb, { now: T });
  assert.ok(!mt.snapshot.tasks.gone, "the purge with a live tombstone still removes it"); assert.ok(!mt.stats.staleIds.includes("gone"));
  const live = (a, b, why, o) => { const m = SM.mergeSnapshots(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), Object.assign({ now: T }, o)); assert.deepStrictEqual(m.stats.staleIds, [], why); assert.ok(Object.values(m.snapshot.tasks).every(r => !r.deletedAt || r.id === "done"), why); };
  live(local, snap({ savedAt: T - D }, {}), "the other side holds no records (a new or reset server): nothing is trashed");
  live(snap({ savedAt: T, syncedAt: T - 10 * D }, { tasks: { gone: rec("gone", T - 120 * D) } }), server, "synced within the TTL: the tombstone would still be there, nothing is trashed");
  live(snap({ savedAt: T, syncedAt: 0 }, { tasks: { mine: rec("mine", T - 120 * D) } }), snap({ savedAt: T - 100 * D }, { tasks: { theirs: rec("theirs", T - 101 * D) } }), "a device that never synced (syncedAt 0) neither loses its records nor trashes the server's");
  // every device away: the first back (last sync 100 days ago) never saw what another device uploaded 99 days ago
  live(snap({ savedAt: T, syncedAt: T - 100 * D }, { tasks: { mine: rec("mine", T - 101 * D) } }), snap({ savedAt: T - 99 * D }, { tasks: { theirs: rec("theirs", T - 99.5 * D) } }), "records the device never saw are new to it, not removed");
  // a copy without a horizon (a sync file, the server's copy, an API upload: no syncedAt) is never stale, however old its savedAt
  live(snap({ savedAt: T - D, syncedAt: T - D }, { tasks: { fresh: rec("fresh", T - 3 * D) } }), snap({ savedAt: T - 100 * D }, { tasks: { gone: rec("gone", T - 120 * D) } }), "an old sync file keeps its records");
  live(snap({ savedAt: T - 100 * D }, { tasks: { gone: rec("gone", T - 120 * D) } }), snap({ savedAt: T }, { tasks: { fresh: rec("fresh", T - 3 * D) } }), "a server copy nobody wrote to for 100 days keeps its records against an upload without syncedAt");
  // buildSnapshotFrom writes the device's last sync (device meta sync.lastSyncAt) as syncedAt, 0 before the first one
  assert.strictEqual(SM.buildSnapshotFrom({ tasks: {} }, { sync: { lastSyncAt: 12345 } }, T).snapshot.syncedAt, 12345);
  assert.strictEqual(SM.buildSnapshotFrom({ tasks: {} }, {}, T).snapshot.syncedAt, 0);
});

console.log(`sync-merge.test.js: ${n} checks passed`);
