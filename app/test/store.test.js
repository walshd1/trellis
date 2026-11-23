/* Unit tests for js/core/store.js (change events with origins; docs/REFACTOR-PLAN.md step 1.1). Run: node app/test/store.test.js */
"use strict";
const assert = require("node:assert");

let n = 0;
const fresh = () => { delete require.cache[require.resolve("../js/core/store.js")]; return require("../js/core/store.js"); };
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

ok("ST-05 batch: one change set per batch, delivered when the outer batch ends; ops keep their own origins", Store => {
  const got = []; Store.on("change", cs => got.push(cs));
  const r = Store.batch(() => {
    Store.note({ coll: "tasks", id: "a" }); Store.note({ coll: "tasks", id: "b" });
    Store.batch(() => Store.note({ coll: "projects", id: "p" })); // nested: joins the outer batch
    assert.strictEqual(got.length, 0, "nothing delivered inside the batch");
    Store.withOrigin("remote", () => Store.note({ coll: "tasks", id: "c" }));
    return "done";
  });
  assert.strictEqual(r, "done");
  assert.strictEqual(got.length, 1, "one change set for the whole batch");
  assert.deepStrictEqual(got[0].ops.map(o => o.id), ["a", "b", "p", "c"]); assert.strictEqual(got[0].origin, "local");
  assert.deepStrictEqual(got[0].origins, ["local", "remote"], "every origin inside is listed");
  assert.deepStrictEqual(got[0].ops.map(o => o.origins.join(">")), ["local", "local", "local", "remote"]);
  // the batch's own origin names the change set
  Store.withOrigin("restore", () => Store.batch(() => { Store.note({ coll: "tasks", id: "e" }); Store.withOrigin("migrate", () => Store.note({ coll: "tasks", id: "f" })); }));
  assert.strictEqual(got.length, 2); assert.strictEqual(got[1].origin, "restore"); assert.deepStrictEqual(got[1].origins, ["restore", "migrate"]);
  assert.ok(got[1].seq > got[0].seq);
  // a batch that throws still delivers what it collected; an empty batch delivers nothing
  assert.throws(() => Store.batch(() => { Store.note({ coll: "tasks", id: "d" }); throw new Error("x"); }));
  assert.strictEqual(got.length, 3);
  Store.batch(() => 0); assert.strictEqual(got.length, 3);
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
  const S = {}; Store.bind(() => S); Store.expose(S);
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
  assert.strictEqual(Store.get("tasks", "a"), t); assert.ok(Store.has("tasks", "a") && !Store.has("tasks", "b"));
  assert.strictEqual(Store.stats.puts, 3);
});

ok("ST-09 delete: dropped from the state, not touched; Store.note ops are marked stored", Store => {
  const S = {}; Store.bind(() => S); Store.expose(S);
  const got = []; Store.on("change", cs => got.push(cs.ops[0]));
  Store.place("tasks", { id: "z" }); assert.ok("z" in S.tasks);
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
  const S = {}; Store.bind(() => S); Store.expose(S);
  const got = []; Store.on("change", cs => got.push(cs.ops[0]));
  const a = { id: "a", updatedAt: 1 }; Store.place("tasks", a);
  assert.strictEqual(S.tasks.a, a); assert.strictEqual(got.length, 0, "place writes nothing");
  const b = { id: "b", updatedAt: 1 }; Store.put("tasks", b, { touch: false, place: true });
  assert.strictEqual(S.tasks.b, b); assert.strictEqual(b.updatedAt, 1); assert.strictEqual(got[0].touch, false);
});

ok("ST-12 replaceAll: collections replaced, interceptors see kind replace, one change set of stored ops (step 1.7)", Store => {
  const S = { settings: { a: 1 } }; Store.bind(() => S); Store.expose(S); Store.place("tasks", { id: "old" });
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

ok("ST-13 views (step 1.5): a filter lists the visible records; lookups by id, state() and snapshot() see every record", Store => {
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S);
  const a = { id: "a", ws: "home" }, b = { id: "b", ws: "work" };
  Store.place("tasks", a); Store.place("tasks", b);
  assert.strictEqual(S.tasks, Store.all("tasks"), "no filter: the view is the canonical map");
  Store.setView((coll, r) => r.ws === "home");
  assert.deepStrictEqual(Object.keys(S.tasks), ["a"]); assert.strictEqual(S.tasks.b, b, "a hidden record is found by id");
  assert.ok("b" in S.tasks && !Object.prototype.hasOwnProperty.call(S.tasks, "b"));
  assert.deepStrictEqual(Object.keys(JSON.parse(JSON.stringify(S.tasks))), ["a"], "no toJSON: JSON of the view is the view");
  assert.deepStrictEqual(Object.keys(Store.state().tasks).sort(), ["a", "b"]); assert.deepStrictEqual(Object.keys(Store.snapshot().tasks).sort(), ["a", "b"]);
  assert.notStrictEqual(Store.snapshot().tasks, Store.all("tasks"), "snapshot copies");
  // writes keep the view current: a save, a put of a record whose workspace changed, a delete
  const c = { id: "c", ws: "work" }; Store.put("tasks", c); assert.deepStrictEqual(Object.keys(S.tasks), ["a"]);
  b.ws = "home"; Store.put("tasks", b, { touch: false }); assert.deepStrictEqual(Object.keys(S.tasks).sort(), ["a", "b"]);
  Store.delete("tasks", { id: "a", deletedAt: 1 }); assert.ok(!("a" in S.tasks) && !Store.has("tasks", "a"));
  // replaceAll rebuilds; assigning a view back changes nothing; ownRecords-style lookups find the collection
  const v = S.tasks; assert.strictEqual(Store.collOf(v), "tasks"); S.tasks = v; assert.ok(Store.has("tasks", "c"), "a view handed back is not a replace");
  S.tasks = { x: { id: "x", ws: "home" }, y: { id: "y", ws: "work" } };
  assert.deepStrictEqual(Object.keys(S.tasks), ["x"]); assert.deepStrictEqual(Store.records("tasks").map(r => r.id).sort(), ["x", "y"]);
  Store.setView(null); assert.strictEqual(S.tasks, Store.all("tasks"));
});

ok("ST-14 withView: null = every record; a per-collection filter narrows the current view to a plain object; saves land in the state", Store => {
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S);
  ["a", "b", "c"].forEach((id, i) => Store.place("tasks", { id, ws: i < 2 ? "home" : "work" })); Store.place("projects", { id: "p", ws: "work" });
  Store.setView((coll, r) => r.ws === "home");
  const projView = S.projects;
  Store.withView(null, () => { assert.deepStrictEqual(Object.keys(S.tasks).sort(), ["a", "b", "c"]); assert.strictEqual(S.tasks, Store.all("tasks")); });
  const r = Store.withView({ tasks: t => t.id !== "b" }, () => {
    assert.deepStrictEqual(Object.keys(S.tasks), ["a"]); assert.strictEqual(S.tasks.c, undefined, "a narrowed view is a plain object");
    assert.strictEqual(S.projects, projView, "collections without a filter keep their view");
    const d = { id: "d", ws: "home" }; Store.put("tasks", d); assert.ok("d" in S.tasks, "a save shows in the narrowed view when it passes");
    Store.withView(null, () => assert.ok(Object.keys(S.tasks).includes("c")));
    return 7;
  });
  assert.strictEqual(r, 7); assert.deepStrictEqual(Object.keys(S.tasks).sort(), ["a", "b", "d"], "the view is back, with the save");
  assert.throws(() => Store.withView(null, () => { throw new Error("x"); }), /x/); assert.deepStrictEqual(Object.keys(S.tasks).sort(), ["a", "b", "d"]);
});

ok("ST-15 replace interceptors may add records before the collection is replaced", Store => {
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S);
  Store.place("tasks", { id: "keep", ws: "work" });
  Store.intercept(op => { if (op.kind === "replace" && op.coll === "tasks") { const prev = Store.all("tasks"); Object.keys(prev).forEach(k => { if (!(k in op.rec)) op.rec[k] = prev[k]; }); } });
  Store.replaceAll({ tasks: { n: { id: "n" } } });
  assert.deepStrictEqual(Object.keys(S.tasks).sort(), ["keep", "n"]);
});

ok("ST-16 applyRemote: one remote change set; puts placed as they are (touch false), deletes dropped, settings patched", Store => {
  const S = { settings: { a: 1, keep: true } }; Store.bind(() => S); Store.expose(S);
  Store.place("tasks", { id: "gone", title: "x" });
  const got = [], persisted = [];
  Store.on("change", cs => cs.ops.forEach(op => persisted.push(op.coll + ":" + op.kind + ":" + (op.id || ""))), Store.PRIO.PERSIST);
  Store.on("change", cs => got.push(cs));
  const t = { id: "t1", updatedAt: 5 }, p = { id: "p1", updatedAt: 6 };
  const n = Store.applyRemote([{ coll: "tasks", rec: t }, { coll: "tasks", kind: "delete", id: "gone", ts: 9 }, { coll: "projects", rec: p }, { coll: "settings", patch: { a: 2 } }, null]);
  assert.strictEqual(n, 4);
  assert.strictEqual(got.length, 1); assert.strictEqual(got[0].origin, "remote"); assert.deepStrictEqual(got[0].origins, ["remote"]);
  assert.deepStrictEqual(persisted, ["tasks:put:t1", "tasks:delete:gone", "projects:put:p1", "settings:put:"]);
  assert.ok(got[0].ops.every(o => o.touch === false), "nothing is touched: no updatedAt, no render request");
  assert.strictEqual(S.tasks.t1, t); assert.strictEqual(t.updatedAt, 5); assert.ok(!Store.has("tasks", "gone"));
  assert.strictEqual(got[0].ops[1].rec.deletedAt, 9);
  assert.deepStrictEqual(S.settings, { a: 2, keep: true });
  // inside applySnapshot (already "remote") the origin is not stacked twice; nothing to apply delivers nothing
  Store.withOrigin("remote", () => Store.applyRemote([{ coll: "tasks", rec: { id: "t2" } }]));
  assert.deepStrictEqual(got[1].origins, ["remote"]);
  assert.strictEqual(Store.applyRemote([]), 0); assert.strictEqual(got.length, 2);
});

ok("ST-17 committed JSON per record: prev on later commits, lazy fields, dirty / committed, kept across replaces", Store => {
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S);
  const ops = []; Store.on("change", cs => cs.ops.forEach(o => ops.push(o)));
  const t = { id: "a", title: "x", tags: [] };
  Store.put("tasks", t, { touch: false, place: true });
  assert.strictEqual(ops[0].prev, undefined, "first commit: no prev");
  assert.deepStrictEqual(ops[0].fields, ["id", "title", "tags"], "first commit: every key");
  assert.ok(!Object.keys(ops[0]).includes("fields"), "fields is a lazy, non-enumerable getter");
  assert.strictEqual(Store.committed("tasks", "a"), JSON.stringify(t)); assert.ok(!Store.dirty("tasks", t));
  t.title = "y"; t.tags.push("k"); delete t.id; t.id = "a"; t.extra = 1; // in place, then saved
  assert.ok(Store.dirty("tasks", t));
  Store.put("tasks", t, { touch: false });
  assert.strictEqual(ops[1].prev, '{"id":"a","title":"x","tags":[]}');
  t.title = "changed after the commit"; // the op's fields describe the record as committed, not as it is now
  assert.deepStrictEqual(ops[1].fields.slice().sort(), ["extra", "tags", "title"]);
  delete t.extra; Store.put("tasks", t, { touch: false }); assert.deepStrictEqual(ops[2].fields.sort(), ["extra", "title"], "a removed key is a changed field");
  Store.delete("tasks", { id: "a", deletedAt: 3 });
  assert.strictEqual(ops[3].fields, null); assert.ok(ops[3].prev); assert.strictEqual(Store.committed("tasks", "a"), undefined);
  assert.deepStrictEqual(Store.committedIds("tasks"), []);
  // place writes nothing: not committed; a replace keeps what is known about records that stayed the same object
  const b = { id: "b" }, c = { id: "c" }; Store.put("tasks", b, { touch: false, place: true }); Store.place("tasks", c);
  assert.strictEqual(Store.committed("tasks", "c"), undefined); assert.ok(Store.dirty("tasks", c));
  Store.replaceAll({ tasks: { b, d: { id: "d" } } });
  assert.strictEqual(Store.committed("tasks", "b"), '{"id":"b"}'); assert.strictEqual(Store.committed("tasks", "d"), undefined, "lazy: a loaded task is recorded on its first commit");
  Store.replaceAll({ tasks: { b: { id: "b" } } }); assert.strictEqual(Store.committed("tasks", "b"), undefined, "a different object: unknown");
  // commitAtLoad: the collection's records are recorded now and at every replace
  Store.place("pages", { id: "g", body: "x" }); Store.commitAtLoad("pages");
  assert.strictEqual(Store.committed("pages", "g"), '{"id":"g","body":"x"}');
  Store.replaceAll({ pages: { h: { id: "h", body: "y" } } }); assert.deepStrictEqual(Store.committedIds("pages"), ["h"]);
  Store.note({ coll: "pages", rec: { id: "h", body: "z" } }); assert.strictEqual(ops[ops.length - 1].prev, '{"id":"h","body":"y"}', "Store.note commits too");
});

ok("ST-21 load baseline for tasks and projects (commitAtLoad): the first edit of a loaded record reports only what changed", Store => {
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S);
  Store.commitAtLoad("tasks"); Store.commitAtLoad("projects");
  const long = "a long note ".repeat(40);
  const t = { id: "t", title: "x", notes: long, tags: ["a"], updatedAt: 1 }, u = { id: "u", title: "y" };
  Store.withOrigin("load", () => Store.replaceAll({ tasks: { t, u }, projects: { p: { id: "p", name: "P" } } }));
  assert.strictEqual(Store.committed("tasks", "t"), JSON.stringify(t));
  assert.ok(Store.committed("projects", "p"), "projects too");
  const ops = []; Store.on("change", cs => cs.ops.forEach(o => ops.push(o)));
  t.notes = long + "!"; t.tags.push("b"); Store.put("tasks", t);
  assert.ok(ops[0].prev, "a loaded record has a prev on its first edit");
  assert.deepStrictEqual(ops[0].fields.sort(), ["notes", "tags", "updatedAt"], "only the changed fields");
  t._clk = { title: "x" }; Store.recommit("tasks", t); assert.ok(!Store.dirty("tasks", t), "recommit records the clocks");
  t._clk.notes = "y"; t.title = "z"; Store.put("tasks", t, { touch: false });
  assert.deepStrictEqual(ops[1].fields, ["title"], "_clk is never a changed field");
  Store.recommit("tasks", { id: "nope" }); assert.strictEqual(Store.committed("tasks", "nope"), undefined, "recommit only refreshes a committed record");
  // a record of the eager collection that arrives in a later replace (a live snapshot) is recorded too
  Store.withOrigin("load", () => Store.replaceAll({ tasks: { t, u, v: { id: "v", title: "new" } } }));
  assert.ok(Store.committed("tasks", "v")); assert.ok(!Store.dirty("tasks", Store.get("tasks", "v")));
  // undefined and functions are left out like JSON does; a field set to undefined counts as removed
  const w = Store.get("tasks", "u"); w.f = () => 1; assert.ok(!Store.dirty("tasks", w)); w.title = undefined; Store.put("tasks", w, { touch: false });
  assert.deepStrictEqual(ops[ops.length - 1].fields, ["title"]);
});

ok("ST-18 settings ops carry lazy keys: the top-level keys changed since the settings were last committed (step 1.6)", Store => {
  const S = { settings: { a: 1, log: { d1: 2 }, list: [1] } }; Store.bind(() => S); Store.expose(S);
  const ops = []; Store.on("change", cs => cs.ops.forEach(o => ops.push(o)));
  Store.put("settings", S.settings, { touch: false });
  assert.deepStrictEqual(ops[0].keys, ["a", "log", "list"], "nothing loaded: every key");
  assert.ok(!Object.keys(ops[0]).includes("keys"), "keys is a lazy, non-enumerable getter");
  S.settings.a = 2; S.settings.list.push(2); Store.put("settings", S.settings, { touch: false });
  S.settings.log.d1 = 3; // changed after the commit: not part of that op
  assert.deepStrictEqual(ops[1].keys, ["a", "list"]);
  delete S.settings.a; S.settings.b = true; Store.put("settings", S.settings, { touch: false });
  assert.deepStrictEqual(ops[2].keys.sort(), ["a", "b", "log"], "an added, a removed and an in-place change");
  Store.put("settings", S.settings, { touch: false }); assert.deepStrictEqual(ops[3].keys, [], "no change: no keys");
  assert.strictEqual(Store.committedSetting("b"), "true");
  // a replaced settings object is the new baseline (no keys on the replace op); a settings object's toJSON is what is stored
  Store.replaceAll({ settings: { b: true, c: [1] } });
  assert.strictEqual(ops[4].kind, "replace"); assert.strictEqual(ops[4].keys, undefined);
  S.settings.c = [1]; Store.put("settings", S.settings, { touch: false }); assert.deepStrictEqual(ops[5].keys, []);
  Object.defineProperty(S.settings, "toJSON", { value() { return { b: true, c: [1] }; }, configurable: true });
  S.settings.c = [9]; Store.put("settings", S.settings, { touch: false }); assert.deepStrictEqual(ops[6].keys, [], "the stored (toJSON) values did not change");
  Store.note({ coll: "settings", rec: { b: false, c: [1] } }); assert.deepStrictEqual(ops[7].keys, ["b"], "Store.note commits settings too");
});

ok("ST-19 Store.visible: the view filter for any list (areas in the settings); everything inside withView(null)", Store => {
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S);
  const home = { id: "a", ws: "home" }, work = { id: "b", ws: "work" };
  assert.ok(Store.visible("areas", home) && Store.visible("areas", work), "no filter: everything");
  Store.setView((coll, r) => r.ws === "home");
  assert.ok(Store.visible("areas", home) && !Store.visible("areas", work));
  Store.withView(null, () => assert.ok(Store.visible("areas", work), "inAllWorkspaces: every area"));
  Store.withView({ tasks: () => false }, () => assert.ok(Store.visible("areas", home) && !Store.visible("areas", work), "a tasks-only narrowing leaves areas alone"));
  assert.ok(!Store.visible("areas", null));
});

ok("ST-20 snapshot({allWorkspaces, sync}): sync hooks run before (by priority) and shape the result; plain snapshots skip them", Store => {
  const S = { settings: { a: 1 } }; Store.bind(() => S); Store.expose(S);
  Store.place("tasks", { id: "h", ws: "home" }); Store.place("tasks", { id: "w", ws: "work" });
  Store.setView((coll, r) => r.ws === "home");
  assert.deepStrictEqual(Object.keys(Store.snapshot().tasks).sort(), ["h", "w"], "every workspace by default");
  assert.deepStrictEqual(Object.keys(Store.snapshot({ allWorkspaces: false }).tasks), ["h"], "allWorkspaces false: the open view");
  const seen = [];
  Store.snapshotHook("before", () => seen.push("normalise"));
  Store.snapshotHook("before", () => { seen.push("flush"); Store.place("tasks", { id: "late", ws: "home" }); }, -10);
  Store.snapshotHook("shape", f => { seen.push("filter"); const t = {}; Object.keys(f.tasks).forEach(k => { if (f.tasks[k].ws !== "work") t[k] = f.tasks[k]; }); return Object.assign({}, f, { tasks: t }); }, 10);
  const off = Store.snapshotHook("shape", f => { seen.push("copy"); f.settings = Object.assign({}, f.settings); });
  const snap = Store.snapshot({ sync: true });
  assert.deepStrictEqual(seen, ["flush", "normalise", "copy", "filter"]);
  assert.deepStrictEqual(Object.keys(snap.tasks).sort(), ["h", "late"], "the flush lands in the snapshot; the filter applies");
  assert.notStrictEqual(snap.settings, S.settings);
  seen.length = 0; Store.snapshot(); assert.deepStrictEqual(seen, [], "a plain snapshot runs no hooks");
  off(); Store.snapshot({ sync: true }); assert.ok(!seen.includes("copy"));
  assert.throws(() => Store.snapshotHook("after", () => 0), /snapshotHook/);
});

ok("ST-21 addViewFilter: a named extra filter narrows the views together with setView's; removing it restores them (contexts)", Store => {
  ["a", "b", "c"].forEach(id => Store.put("tasks", { id, ws: id === "c" ? "w2" : "w1", tag: id === "a" ? "work" : "home" }));
  Store.setView((coll, r) => coll !== "tasks" || r.ws === "w1");
  assert.deepStrictEqual(Object.keys(Store.view("tasks")).sort(), ["a", "b"]);
  Store.addViewFilter("ctx", (coll, r) => coll !== "tasks" || r.tag === "work");
  assert.deepStrictEqual(Object.keys(Store.view("tasks")), ["a"], "both filters apply");
  Store.put("tasks", { id: "d", ws: "w1", tag: "work" });
  assert.deepStrictEqual(Object.keys(Store.view("tasks")).sort(), ["a", "d"], "new records follow both");
  Store.setView(null); assert.deepStrictEqual(Object.keys(Store.view("tasks")).sort(), ["a", "d"], "the extra filter outlives a workspace change");
  Store.addViewFilter("ctx", null); assert.deepStrictEqual(Object.keys(Store.view("tasks")).sort(), ["a", "b", "c", "d"]);
  assert.strictEqual(Store.get("tasks", "b").id, "b", "lookups by id still find hidden records");
});

ok("ST-22 an interceptor can refuse a write: put returns false, nothing is placed, stored or announced (before-hooks)", Store => {
  const seen = []; Store.on("change", cs => seen.push(cs));
  const off = Store.intercept(op => { if (op.rec && op.rec.title === "no") op.reject = "refused"; });
  assert.strictEqual(Store.put("tasks", { id: "x", title: "no" }), false);
  assert.ok(!Store.has("tasks", "x")); assert.strictEqual(seen.length, 0);
  Store.put("tasks", { id: "y", title: "yes" }); assert.ok(Store.has("tasks", "y")); assert.strictEqual(seen.length, 1);
  let later = false; Store.intercept(() => { later = true; }, 99); Store.put("tasks", { id: "z", title: "no" }); assert.strictEqual(later, false, "later interceptors do not run after a refusal");
  off();
});

ok("ST-23 a coalescing batch delivers one op per record: last record, first prev, fields since the first, interceptors per put (Taskwarrior round-2 bug 11)", Store => {
  const seen = []; Store.on("change", cs => seen.push(cs)); let icpt = 0; Store.intercept(() => { icpt++; });
  const a = { id: "a", title: "one", tags: [] }; Store.put("tasks", a); seen.length = 0;
  const b = { id: "b", title: "new" };
  Store.withOrigin("sandbox", () => Store.batch(() => {
    a.title = "two"; Store.put("tasks", a); Store.put("tasks", b); a.tags = ["x"]; Store.put("tasks", a, { touch: false });
    b.title = "newer"; Store.put("tasks", b);
  }, { coalesce: true }));
  assert.strictEqual(seen.length, 1); const ops = seen[0].ops;
  assert.deepStrictEqual(ops.map(o => o.id), ["a", "b"], "one op each, in the order of their last puts");
  assert.strictEqual(icpt, 5, "interceptors saw every put");
  const oa = ops[0]; assert.strictEqual(JSON.parse(oa.prev).title, "one"); assert.deepStrictEqual(oa.fields.filter(k => k !== "updatedAt").sort(), ["tags", "title"]); assert.strictEqual(oa.touch, true);
  assert.strictEqual(ops[1].prev, undefined, "a record new in the batch has no prev"); assert.ok(ops[1].fields.includes("title"));
  assert.ok(ops.every(o => o.origins.includes("sandbox")));
  // a delete supersedes the queued put and ends the run; a plain batch keeps every op
  seen.length = 0; Store.batch(() => { Store.put("tasks", a); Store.put("tasks", a, { kind: "delete" }); Store.put("tasks", a); }, { coalesce: true });
  assert.deepStrictEqual(seen[0].ops.map(o => o.kind), ["delete", "put"]);
  seen.length = 0; Store.batch(() => { Store.put("tasks", b); Store.put("tasks", b); });
  assert.strictEqual(seen[0].ops.length, 2, "without coalesce every put is an op");
});

console.log(`store.test.js: ${n} checks passed`);
