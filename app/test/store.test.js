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

console.log(`store.test.js: ${n} checks passed`);
