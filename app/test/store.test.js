/* Unit tests for js/store.js (change events with origins; docs/REFACTOR-PLAN.md step 1.1). Run: node app/test/store.test.js */
"use strict";
const assert = require("node:assert");

let n = 0;
const fresh = () => { delete require.cache[require.resolve("../js/store.js")]; return require("../js/store.js"); };
const ok = (name, fn) => { fn(fresh()); n++; console.log("  ok - " + name); };
const quiet = fn => { const e = console.error; console.error = () => {}; try { return fn(); } finally { console.error = e; } };

ok("ST-01 a write outside withOrigin is local; listeners get one change set per write", Store => {
  const got = []; Store.on("change", cs => got.push(cs));
  const t = { id: "a", title: "x" };
  Store.note({ coll: "tasks", rec: t, kind: "put" });
  assert.strictEqual(got.length, 1);
  assert.strictEqual(got[0].origin, "local");
  assert.deepStrictEqual(got[0].origins, ["local"]);
  assert.strictEqual(got[0].ops.length, 1);
  const op = got[0].ops[0];
  assert.strictEqual(op.coll, "tasks"); assert.strictEqual(op.id, "a"); assert.strictEqual(op.kind, "put"); assert.strictEqual(op.rec, t);
  assert.ok(typeof got[0].seq === "number" && typeof op.ts === "number");
});

ok("ST-02 origins nest: the innermost names the change, all are listed, and the stack unwinds on throw", Store => {
  const got = []; Store.on("change", cs => got.push(cs));
  Store.withOrigin("remote", () => { Store.note({ coll: "tasks", id: "a" }); Store.withOrigin("migrate", () => Store.note({ coll: "settings" })); });
  assert.strictEqual(got[0].origin, "remote");
  assert.strictEqual(got[1].origin, "migrate"); assert.deepStrictEqual(got[1].origins, ["remote", "migrate"]);
  assert.ok(Store.from(got[1], "remote") && Store.from(got[1], "migrate", "timer") && !Store.from(got[1], "timer"));
  assert.throws(() => Store.withOrigin("restore", () => { throw new Error("boom"); }), /boom/);
  assert.strictEqual(Store.origin(), "local"); assert.deepStrictEqual(Store.origins(), ["local"]);
  assert.strictEqual(Store.withOrigin("timer", () => 42), 42, "withOrigin returns fn's value");
  assert.throws(() => Store.withOrigin("nonsense", () => 0), /unknown origin/);
});

ok("ST-03 listeners run by priority, then registration order; off() unsubscribes", Store => {
  const seen = [];
  Store.on("change", () => seen.push("observe-1"));
  const off = Store.on("change", () => seen.push("observe-2"));
  Store.on("change", () => seen.push("render"), Store.PRIO.RENDER);
  Store.on("change", () => seen.push("persist"), Store.PRIO.PERSIST);
  Store.note({ coll: "projects", id: "p" });
  assert.deepStrictEqual(seen, ["persist", "observe-1", "observe-2", "render"]);
  seen.length = 0; off(); Store.note({ coll: "projects", id: "p" });
  assert.deepStrictEqual(seen, ["persist", "observe-1", "render"]);
  assert.throws(() => Store.on("other", () => {}), /change/);
});

ok("ST-04 a listener that throws does not stop the others or the write", Store => {
  const seen = [];
  Store.on("change", () => { throw new Error("bad listener"); });
  Store.on("change", () => seen.push(1));
  quiet(() => Store.note({ coll: "pages", id: "g" }));
  assert.deepStrictEqual(seen, [1]);
  assert.strictEqual(Store.stats.errors, 1);
});

ok("ST-05 batch: one change set per run of writes with the same origins, delivered when the outer batch ends", Store => {
  const got = []; Store.on("change", cs => got.push(cs));
  const r = Store.batch(() => {
    Store.note({ coll: "tasks", id: "a" }); Store.note({ coll: "tasks", id: "b" });
    Store.batch(() => Store.note({ coll: "projects", id: "p" })); // nested: joins the outer batch
    assert.strictEqual(got.length, 0, "nothing delivered inside the batch");
    Store.withOrigin("remote", () => Store.note({ coll: "tasks", id: "c" }));
    return "done";
  });
  assert.strictEqual(r, "done");
  assert.strictEqual(got.length, 2);
  assert.deepStrictEqual(got[0].ops.map(o => o.id), ["a", "b", "p"]); assert.strictEqual(got[0].origin, "local");
  assert.deepStrictEqual(got[1].ops.map(o => o.id), ["c"]); assert.strictEqual(got[1].origin, "remote");
  assert.ok(got[1].seq > got[0].seq);
  // a batch that throws still delivers what it collected
  assert.throws(() => Store.batch(() => { Store.note({ coll: "tasks", id: "d" }); throw new Error("x"); }));
  assert.strictEqual(got.length, 3);
});

ok("ST-06 interceptors see each op (with its origins) before the change listeners", Store => {
  const seen = [];
  Store.on("change", cs => seen.push("change:" + cs.ops[0].mark));
  const off = Store.intercept((op, os) => { op.mark = os.join(">"); seen.push("intercept"); });
  Store.withOrigin("restore", () => Store.note({ coll: "tasks", id: "a" }));
  assert.deepStrictEqual(seen, ["intercept", "change:restore"]);
  off(); seen.length = 0; Store.note({ coll: "tasks", id: "a" });
  assert.deepStrictEqual(seen, ["change:undefined"]);
});

ok("ST-07 deletes, settings and stats", Store => {
  const got = []; Store.on("change", cs => got.push(cs.ops[0]));
  Store.note({ coll: "tasks", rec: { id: "z", deletedAt: 5 }, kind: "delete" });
  Store.note({ coll: "settings", rec: { theme: "x" } });
  Store.note(null); Store.note({});
  assert.strictEqual(got[0].kind, "delete"); assert.strictEqual(got[0].id, "z");
  assert.strictEqual(got[1].coll, "settings"); assert.strictEqual(got[1].id, undefined);
  assert.strictEqual(Store.stats.notes, 2); assert.strictEqual(Store.stats.byOrigin.local, 2);
  assert.ok(Store.ORIGINS.includes("timer") && Object.isFrozen(Store.PRIO));
});

ok("ST-08 put (a save): interceptors, then updatedAt and placing in the bound state, then listeners by priority", Store => {
  const S = { tasks: {}, projects: {} }; Store.bind(() => S);
  const seen = [];
  Store.intercept(op => { seen.push("intercept:" + (op.id in S.tasks ? "placed" : "new")); op.rec.stamped = true; });
  Store.on("change", cs => seen.push("persist:" + cs.ops[0].touch), Store.PRIO.PERSIST);
  Store.on("change", () => seen.push("render"), Store.PRIO.RENDER);
  const t = { id: "a", updatedAt: 1 };
  Store.put("tasks", t);
  assert.deepStrictEqual(seen, ["intercept:new", "persist:true", "render"]);
  assert.strictEqual(S.tasks.a, t); assert.ok(t.updatedAt > 1 && t.stamped);
  seen.length = 0; const u = { id: "b", updatedAt: 1 };
  Store.put("tasks", u, { touch: false }); // persist*: written as it is, not placed
  assert.deepStrictEqual(seen, ["intercept:new", "persist:false", "render"]);
  assert.strictEqual(u.updatedAt, 1); assert.ok(!("b" in S.tasks));
  Store.put("settings", { theme: "x" }); assert.ok(!("settings" in S), "settings are not placed");
  assert.strictEqual(Store.stats.puts, 3);
});

ok("ST-09 delete: not placed, not touched; Store.note ops are marked stored", Store => {
  const S = { tasks: {} }; Store.bind(() => S);
  const got = []; Store.on("change", cs => got.push(cs.ops[0]));
  Store.delete("tasks", { id: "z", deletedAt: 5 });
  Store.note({ coll: "tasks", id: "y" });
  assert.strictEqual(got[0].kind, "delete"); assert.strictEqual(got[0].touch, false); assert.ok(!("z" in S.tasks));
  assert.strictEqual(got[1].stored, true); assert.strictEqual(got[0].stored, undefined);
  assert.throws(() => Store.put(null, {}), /Store.put/);
});

ok("ST-10 a PERSIST listener that throws stops the change set and reaches the writer; later listeners are isolated", Store => {
  const seen = [];
  Store.on("change", () => { throw new Error("disk full"); }, Store.PRIO.PERSIST);
  Store.on("change", () => seen.push("observe"));
  assert.throws(() => Store.put("tasks", { id: "a" }, { touch: false }), /disk full/);
  assert.deepStrictEqual(seen, [], "the observers did not run for a failed write");
});

ok("ST-11 place / put {place}: placed without a write or without updatedAt (step 1.7)", Store => {
  const S = { tasks: {} }; Store.bind(() => S);
  const got = []; Store.on("change", cs => got.push(cs.ops[0]));
  const a = { id: "a", updatedAt: 1 }; Store.place("tasks", a);
  assert.strictEqual(S.tasks.a, a); assert.strictEqual(got.length, 0, "place writes nothing");
  const b = { id: "b", updatedAt: 1 }; Store.put("tasks", b, { touch: false, place: true });
  assert.strictEqual(S.tasks.b, b); assert.strictEqual(b.updatedAt, 1); assert.strictEqual(got[0].touch, false);
});

ok("ST-12 replaceAll: collections replaced, interceptors see kind replace, one change set of stored ops (step 1.7)", Store => {
  const S = { tasks: { old: {} }, projects: {}, pages: {}, settings: { a: 1 } }; Store.bind(() => S);
  const seen = [], got = [];
  Store.intercept(op => seen.push(op.kind + ":" + op.coll));
  Store.on("change", cs => got.push(cs));
  const tasks = { x: { id: "x" } }, settings = { b: 2 };
  Store.replaceAll({ tasks, settings, projects: null }, { origin: "restore" });
  assert.strictEqual(S.tasks, tasks); assert.strictEqual(S.settings, settings); assert.deepStrictEqual(S.projects, {}, "null leaves a collection alone");
  assert.deepStrictEqual(seen, ["replace:settings", "replace:tasks"]);
  assert.strictEqual(got.length, 1); assert.strictEqual(got[0].origin, "restore");
  assert.deepStrictEqual(got[0].ops.map(o => [o.coll, o.kind, o.stored, o.id]), [["settings", "replace", true, undefined], ["tasks", "replace", true, undefined]]);
  assert.strictEqual(Store.stats.replaces, 2);
});

console.log(`store.test.js: ${n} checks passed`);
