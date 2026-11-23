/* Plug-in attributes (lib/uda.js; Taskwarrior audit row 19, docs/benchmarks/FULL-TASKWARRIOR.md "Remaining partial rows").
   UDA-01 the write rules: own namespace, names, JSON values only, prototype keys refused anywhere, size and count limits.
   UDA-02 sync: two devices (real js/core/store.js + js/sync/crdt.js stamper + lib/sync-merge.js) set different attributes offline:
          both survive (per-attribute merge, FIELDS.tasks.uda = "map"); removals; an old-format device converges; the
          server's vendored merge keeps them.
   UDA-03 reading: nested() groups by namespace without prototypes and skips malformed stored keys.
   Run: node app/test/uda.test.js */
"use strict";
const assert = require("node:assert");
const U = require("../lib/uda.js");
const SM = require("../lib/sync-merge.js");
const CF = require("../lib/crdt-fields.js");
const C = require("../js/sync/crdt.js");
const OLD = require("./fixtures/sync-merge-pre-crdt.js");
const SRV = require("../../server/vendor/sync-merge.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

ok("UDA-01 writes: own namespace, valid names, JSON values, no prototype keys, limits", () => {
  assert.strictEqual(U.nsOf("pkg-com.acme.sprint"), "pkg-com_acme_sprint");
  assert.strictEqual(U.nsOf("__proto__"), "p__proto__"); assert.strictEqual(U.nsOf("constructor"), "pconstructor"); assert.strictEqual(U.nsOf(""), "plugin");
  let r = U.apply(null, "acme", { sprint: "S12", points: 3, meta: { a: [1, "x", true, null] } });
  assert.deepStrictEqual(r, { uda: { "acme.sprint": "S12", "acme.points": 3, "acme.meta": { a: [1, "x", true, null] } }, errors: [] });
  // another plug-in's attributes are kept and can't be touched
  r = U.apply(Object.assign({ "other.x": 1 }, r.uda), "acme", { points: null, done: false });
  assert.deepStrictEqual(r.uda, { "other.x": 1, "acme.sprint": "S12", "acme.meta": { a: [1, "x", true, null] }, "acme.done": false });
  for (const bad of ["__proto__", "constructor", "prototype", "1abc", "a.b", "", "x".repeat(41), "toString x"]) {
    const p = {}; Object.defineProperty(p, bad, { value: 1, enumerable: true, configurable: true, writable: true });
    const e = U.apply(null, "acme", p); assert.ok(e.uda === null && e.errors.length === 1, "name " + JSON.stringify(bad) + " refused: " + e.errors);
  }
  assert.ok(U.apply(null, "acme", { toString: 1, hasOwnProperty: 2 }).errors.length === 0, "toString / hasOwnProperty are plain names");
  const evil = JSON.parse('{"a": {"__proto__": {"polluted": 1}}, "b": [{"constructor": {"prototype": 1}}]}');
  const ev = U.apply(null, "acme", { v: evil });
  assert.ok(ev.uda === null && /__proto__ isn't allowed/.test(ev.errors[0]), "a prototype key inside a value: " + ev.errors);
  assert.ok(U.apply(null, "acme", { v: { b: evil.b } }).errors[0].includes("constructor"), "constructor nested in a list");
  assert.strictEqual(({}).polluted, undefined, "Object.prototype untouched");
  for (const v of [NaN, Infinity, () => 1, new Date(), new Map(), Symbol("x"), BigInt(1), [1, , 3], Object.create({ x: 1 })]) {
    assert.ok(U.apply(null, "acme", { v }).errors.length === 1, "not JSON: " + String(typeof v));
  }
  let deep = 1; for (let i = 0; i < 8; i++) deep = [deep];
  assert.match(U.apply(null, "acme", { v: deep }).errors[0], /deeper/);
  assert.match(U.apply(null, "acme", { v: "x".repeat(5000) }).errors[0], /4096 bytes/);
  assert.match(U.apply(null, "acme", { v: Array(201).fill(0) }).errors[0], /200 items/);
  const many = {}; for (let i = 0; i < 51; i++) many["k" + i] = i;
  assert.match(U.apply(null, "acme", many).errors[0], /at most 50 attributes/);
  const big = {}; for (let i = 0; i < 5; i++) big["k" + i] = "y".repeat(4000);
  assert.match(U.apply(null, "acme", big).errors[0], /16384 bytes/);
  const cur = {}; for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) cur[`ns${i}.k${j}`] = "z".repeat(3500);
  assert.match(U.apply(cur, "acme", { k: "z".repeat(3500) }).errors[0], /65536 bytes/, "the whole map is capped");
  assert.ok(U.apply(null, "acme", "x").errors.length && U.apply(null, "acme", [1]).errors.length, "patch must be an object");
  // a refused write changes nothing; a mixed write is all or nothing
  const all = U.apply({ "acme.a": 1 }, "acme", { a: 2, "bad name": 1 }); assert.strictEqual(all.uda, null);
});

const T0 = Date.UTC(2026, 10, 22, 12, 0, 0);
const clone = o => JSON.parse(JSON.stringify(o));
const realNow = Date.now;
let W = T0;
const empty = () => ({ format: "trellis-sync", version: 1, deviceId: "srv", savedAt: 0, tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
let srv = empty();
function device(name, opts = {}) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); ["tasks", "projects", "pages"].forEach(c => Store.commitAtLoad(c));
  const m = { deviceId: name }; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => (m[k] = v) };
  const D = { name, Store, lib: opts.old ? OLD : SM };
  if (!opts.old) C.create({ store: Store, meta, now: () => W, backend: () => null }).install();
  const run = fn => { Date.now = () => W; try { return fn(); } finally { Date.now = realNow; } };
  const state = () => ({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: S.settings });
  D.edit = (id, fn) => run(() => { W += 1000; const r = Store.get("tasks", id) || { id, createdAt: W }; fn(r); Store.put("tasks", r); return r; });
  D.get = id => Store.get("tasks", id);
  D.sync = () => run(() => {
    W += 1000; const b = D.lib.buildSnapshotFrom(state(), m, W); Object.assign(m, b.meta);
    const merged = SRV.mergeSnapshots(clone(srv), clone(b.snapshot), { now: W }).snapshot; srv = clone(merged); // the server's vendored merge
    const plan = D.lib.planApply(state(), merged, { base: b.snapshot }); const ops = [];
    plan.putTasks.forEach(rec => ops.push({ coll: "tasks", rec })); plan.delTasks.forEach(([id, ts]) => ops.push({ coll: "tasks", kind: "del", id, ts }));
    Store.applyRemote(ops); Object.assign(m, D.lib.trackAfterApply(m, merged));
  });
  return D;
}

ok("UDA-02 sync: different attributes set offline on two devices both survive; removals; old clients converge; the server keeps them", () => {
  assert.strictEqual(CF.kindOf("tasks", "uda"), "map");
  const A = device("A"), B = device("B"), O = device("O", { old: true });
  A.edit("t", t => { t.title = "Ship"; t.uda = U.apply(null, "jira", { sprint: "S12" }).uda; }); A.sync(); B.sync(); O.sync();
  A.edit("t", t => { t.uda = U.apply(t.uda, "jira", { points: 5 }).uda; });
  B.edit("t", t => { t.uda = U.apply(t.uda, "timew", { tracked: { total: 3600, intervals: [[1, 2]] } }).uda; });
  A.sync(); B.sync(); A.sync();
  const want = { "jira.sprint": "S12", "jira.points": 5, "timew.tracked": { total: 3600, intervals: [[1, 2]] } };
  for (const D of [A, B]) assert.deepStrictEqual(D.get("t").uda, want, D.name);
  assert.deepStrictEqual(srv.tasks.t.uda, want, "server snapshot");
  assert.strictEqual(JSON.stringify(A.get("t")), JSON.stringify(B.get("t")), "identical records");
  // A removes an attribute B never changed; B edits another one at the same time
  A.edit("t", t => { t.uda = U.apply(t.uda, "jira", { points: null }).uda; });
  B.edit("t", t => { t.uda = U.apply(t.uda, "jira", { sprint: "S13" }).uda; });
  A.sync(); B.sync(); A.sync();
  for (const D of [A, B]) assert.deepStrictEqual(D.get("t").uda, { "jira.sprint": "S13", "timew.tracked": want["timew.tracked"] }, D.name + " after remove + edit");
  // an old-format device (no stamper) still carries the field and converges
  O.sync(); assert.deepStrictEqual(O.get("t").uda, A.get("t").uda, "old client has it");
  O.edit("t", t => { t.title = "Ship it"; }); O.sync(); A.sync(); B.sync();
  assert.deepStrictEqual(A.get("t").uda, B.get("t").uda); assert.strictEqual(A.get("t").title, "Ship it");
  assert.ok(A.get("t").uda["jira.sprint"] === "S13", "kept through the old client's edit of another field");
});

ok("UDA-03 reading: grouped by namespace, no prototypes, malformed stored keys skipped", () => {
  const stored = JSON.parse('{"jira.sprint": "S1", "jira.pts": 2, "__proto__.x": 1, "acme.constructor": 1, "noDot": 1, ".x": 1, "acme.ok": [1]}');
  const out = U.nested(stored);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(out)), { jira: { sprint: "S1", pts: 2 }, acme: { ok: [1] } });
  assert.strictEqual(Object.getPrototypeOf(out), null);
  assert.strictEqual(U.nested({}), null); assert.strictEqual(U.nested(null), null);
  assert.strictEqual(({}).x, undefined);
});

console.log(`\n${n} checks passed`);
