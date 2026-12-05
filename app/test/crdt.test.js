/* js/sync/crdt.js: per-field clocks stamped on local writes (CRDT step 1; CONTRACT.md "Per-field clocks").
   Run: node app/test/crdt.test.js */
"use strict";
const assert = require("node:assert");
const H = require("../lib/hlc.js");
const SM = require("../lib/sync-merge.js");
const C = require("../js/sync/crdt.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const T0 = Date.UTC(2026, 10, 18, 12, 0, 0);
/** A fresh Store, device meta and stamper. */
function device(opts = {}) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); Store.commitAtLoad("tasks"); Store.commitAtLoad("projects");
  const m = Object.assign({}, opts.meta || {}); const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
  let wall = opts.now || T0; const c = C.create({ store: Store, meta, now: () => wall }); c.install();
  const persisted = []; Store.on("change", cs => cs.ops.forEach(op => { if (op.kind === "put") persisted.push(op.rec && JSON.parse(JSON.stringify(op.rec))); }), Store.PRIO.PERSIST);
  return { Store, S, m, meta, c, persisted, tick: ms => { wall += ms; } };
}

ok("CR-01 a local save stamps exactly the fields it changed with one HLC, plus \"@\" = updatedAt; storage sees the clocks", () => {
  const d = device();
  const t = { id: "t", title: "a", notes: "n", tags: [], updatedAt: 1, v: 2 };
  d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { t } }));
  t.title = "b"; t.tags.push("x"); d.Store.put("tasks", t);
  assert.deepStrictEqual(Object.keys(t._clk).filter(k => !SM.CF.parseKey(k)).sort(), ["@", "tags", "title"], "only the changed fields (the load baseline)");
  assert.deepStrictEqual(Object.keys(t._clk).filter(k => SM.CF.parseKey(k)).map(k => k.replace(/\..*/, ".")).sort(), ["tags$", "tags."], "tags (a set) also gets its item clock and digest (CRDT step 2)");
  assert.strictEqual(t._clk.title, t._clk.tags); assert.ok(H.valid(t._clk.title)); assert.strictEqual(H.decode(t._clk.title).node, d.c.node);
  assert.strictEqual(t._clk["@"], t.updatedAt); assert.ok(SM.clkOf(t), "current clocks");
  assert.deepStrictEqual(d.persisted[0]._clk, t._clk, "PERSIST (after CRDT) writes the record with its clocks");
  assert.ok(!d.Store.dirty("tasks", t), "the clocks are re-committed: not taken for an edit");
  const first = t._clk.title; d.tick(10); t.notes = "m"; d.Store.put("tasks", t);
  assert.ok(t._clk.notes > first); assert.strictEqual(t._clk.title, first, "untouched fields keep their clocks");
  assert.strictEqual(d.m.hlcNode, d.c.node, "the node id lives in device meta");
});

ok("CR-02 never stamped: remote, load, migrate and restore writes; deletes; settings; skipped fields", () => {
  const d = device();
  for (const o of ["remote", "load", "migrate", "restore"]) { const r = { id: o, title: "x" }; d.Store.withOrigin(o, () => d.Store.put("tasks", r, { touch: false, place: true })); assert.ok(!r._clk, o); }
  d.Store.applyRemote([{ coll: "tasks", rec: { id: "ar", title: "y" } }]); assert.ok(!d.Store.get("tasks", "ar")._clk);
  // a remote apply nested in a sync run (syncNow is "sync", applySnapshot "remote")
  d.Store.withOrigin("sync", () => d.Store.withOrigin("remote", () => d.Store.put("tasks", { id: "sr" }, { touch: false, place: true }))); assert.ok(!d.Store.get("tasks", "sr")._clk);
  d.Store.put("settings", d.S.settings); assert.ok(!d.S.settings._clk);
  const t = { id: "t", title: "x", updatedAt: 1 }; d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { t } }));
  t.tsd = { d: 1 }; t.timeSpent = 3; t.tsdAt = 5; d.Store.withOrigin("timer", () => d.Store.put("tasks", t, { touch: false }));
  assert.ok(!t._clk, "tracked time is not clocked (it merges on tsdAt); a record without clocks stays without");
  d.Store.delete("tasks", { id: "t", deletedAt: 9 }); // no throw, nothing stamped
  // "sync" (debounced saves and page flushes inside syncNow) and "timer" are local edits
  const s = { id: "s", title: "x" }; d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { s } }));
  s.title = "y"; d.Store.withOrigin("sync", () => d.Store.put("tasks", s)); assert.ok(s._clk.title);
});

ok("CR-03 a new stamp is greater than every clock the record carries (a remote edit from a clock ahead of ours)", () => {
  const d = device();
  const ahead = H.encode(T0 + 120000, 7, "other");
  const t = { id: "t", title: "remote", updatedAt: T0, _clk: { title: ahead, "@": T0 } };
  d.Store.applyRemote([{ coll: "tasks", rec: t }]);
  t.title = "mine"; d.Store.put("tasks", t);
  assert.ok(t._clk.title > ahead, "our later edit wins over the remote one it followed");
  // a remote clock beyond the clampFuture limit is not adopted (the merge clamps such values before they arrive)
  const far = H.encode(T0 + 3600e3, 0, "evil"); const u = { id: "u", title: "x", updatedAt: T0, _clk: { title: far, "@": T0 } };
  d.Store.applyRemote([{ coll: "tasks", rec: u }]); u.notes = "n"; d.Store.put("tasks", u);
  assert.ok(H.decode(u._clk.notes).ms < T0 + 3600e3);
});

ok("CR-04 the switch: device meta crdt.clocks false stops stamping (the copy goes stale and merges whole)", () => {
  const d = device();
  const t = { id: "t", title: "x", updatedAt: 1 }; d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { t } }));
  t.title = "y"; d.Store.put("tasks", t); assert.ok(t._clk.title); assert.ok(d.c.enabled());
  d.c.setEnabled(false); assert.deepStrictEqual(d.m.crdt, { clocks: false });
  t.notes = "z"; t.updatedAt++; d.Store.put("tasks", t, { touch: false }); assert.ok(!t._clk.notes); assert.strictEqual(SM.clkOf(t), null, "stale: updatedAt moved on without the clocks");
  d.c.setEnabled(true); t.notes = "w"; d.Store.put("tasks", t); assert.ok(t._clk.notes && SM.clkOf(t));
});

ok("CR-05 a batch stamps every record with one HLC; hlcLast is kept in device meta", () => {
  const d = device();
  const a = { id: "a", title: "x" }, b = { id: "b", name: "P" };
  d.Store.batch(() => { d.Store.put("tasks", a); d.Store.put("projects", b); });
  assert.strictEqual(a._clk.title, b._clk.name, "one change set, one HLC");
  assert.deepStrictEqual(Object.keys(a._clk).sort(), ["@", "title"], "a new record: every field");
  const c2 = C.create({ store: d.Store, meta: d.meta, now: () => T0 - 5000 }); // the wall clock went back: resume from hlcLast
  return new Promise(r => setTimeout(r, 1100)).then(() => { assert.strictEqual(d.m.hlcLast, a._clk.title); const c3 = C.create({ store: d.Store, meta: d.meta, now: () => T0 - 5000 }); assert.ok(c3.clock.tick() > a._clk.title); void c2; });
});

ok("CR-06 a page: stamps body and blk like other fields; recommit keeps W9P's committed JSON clean", () => {
  const d = device(); d.Store.commitAtLoad("pages");
  const g = { id: "g", title: "P", body: "x", updatedAt: 1 }; d.Store.withOrigin("load", () => d.Store.replaceAll({ pages: { g } }));
  g.body = "y"; d.Store.put("pages", g);
  assert.deepStrictEqual(Object.keys(g._clk).filter(k => !SM.CF.parseKey(k)).sort(), ["@", "body"]);
  assert.deepStrictEqual(Object.keys(g._clk).filter(k => SM.CF.parseKey(k)).map(k => k.replace(/#.*/, "#")).sort(), ["body#", "body$"], "the body block clock and digest (CRDT step 2)");
  assert.strictEqual(d.Store.committed("pages", "g"), JSON.stringify(g)); assert.ok(!d.Store.dirty("pages", g));
});

ok("CR-07 a time-tracking tick (tracked time only, updatedAt unchanged) takes no new HLC and writes nothing", () => {
  const d = device();
  const t = { id: "t", title: "x", updatedAt: 1 }; d.Store.withOrigin("load", () => d.Store.replaceAll({ tasks: { t } }));
  t.title = "y"; d.Store.put("tasks", t); const last = d.c.clock.last(); const clk = JSON.stringify(t._clk);
  for (let i = 0; i < 5; i++) { t.tsd = { d: i }; t.tsdAt = i; d.Store.withOrigin("timer", () => d.Store.put("tasks", t, { touch: false })); }
  assert.strictEqual(d.c.clock.last(), last, "no tick"); assert.strictEqual(JSON.stringify(t._clk), clk, "clocks unchanged");
});

setTimeout(() => console.log(`crdt.test.js: ${n} checks passed`), 1300);
