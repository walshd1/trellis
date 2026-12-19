/* Safe JSON (app/lib/sync-merge.js safeJSON, the page global SafeJSON; CONTRACT.md "Safe JSON"): the one parser for JSON
   from outside. Prototype keys, deep nesting, huge input, non-strings, duplicate keys, BOM, the light schema, and that real
   imports and sync still round-trip. Run: node app/test/safe-json.test.js */
"use strict";
const { timeLimit } = require("./wait-lib.js"); // TST-14
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SM = require("../lib/sync-merge.js");
const SJ = SM.safeJSON;

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const fails = (r, code) => { assert.strictEqual(r.ok, false); assert.strictEqual(r.value, undefined); assert.strictEqual(r.error.code, code); assert.strictEqual(typeof r.error.message, "string"); };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

ok("SJ-01 prototype keys are dropped at every depth (objects, arrays, constructor.prototype, escaped spellings); Object.prototype untouched", () => {
  const cases = ['{"__proto__":{"x":1},"a":1}', '{"a":{"b":{"__proto__":{"x":1}}}}', '[{"__proto__":{"x":1}},[{"constructor":{"prototype":{"x":1}}}]]',
    '{"constructor":{"prototype":{"x":1}},"a":1}', '{"__pro\\u0074o__":{"x":1},"a":1}', '{"prototype":{"x":1}}', '{"\\u005f_proto__":{"polluted":true}}'];
  for (const t of cases) {
    const r = SJ.parse(t); assert.ok(r.ok, t);
    const seen = []; const walk = v => { if (v && typeof v === "object") { for (const k of Object.keys(v)) { seen.push(k); walk(v[k]); } } };
    walk(r.value);
    assert.ok(!seen.some(k => k === "__proto__" || k === "constructor" || k === "prototype"), t + " → " + JSON.stringify(seen));
    assert.ok(r.dropped.length > 0, t + ": dropped names reported");
  }
  assert.deepStrictEqual(SJ.parse('{"__proto__":{"x":1},"a":1}').value, { a: 1 });
  assert.deepStrictEqual(SJ.parse('{"a":{"b":{"__proto__":{"x":1}}}}').value, { a: { b: {} } });
  const merged = Object.assign({}, SJ.parse('{"__proto__":{"polluted":1}}').value);
  assert.strictEqual(merged.polluted, undefined); assert.strictEqual(({}).polluted, undefined); assert.strictEqual(({}).x, undefined, "Object.prototype untouched");
  assert.strictEqual(Object.getPrototypeOf(SJ.parse('{"__proto__":null}').value), Object.prototype);
  assert.deepStrictEqual(SJ.parse('{"constructorName":1,"my_prototype":2}').value, { constructorName: 1, my_prototype: 2 }, "only the exact names go");
});

ok("SJ-02 deep nesting is refused before JSON.parse, without recursion (100,000 [ and 100,000 {\"a\":)", () => {
  const t0 = Date.now();
  fails(SJ.parse("[".repeat(100000) + "]".repeat(100000)), "depth");
  fails(SJ.parse('{"a":'.repeat(100000) + "1" + "}".repeat(100000)), "depth");
  fails(SJ.parse("[".repeat(100000)), "depth");
  assert.ok(Date.now() - t0 < timeLimit(2000), "fast");
  assert.ok(SJ.parse("[".repeat(256) + "]".repeat(256)).ok, "the default depth (256) is allowed");
  fails(SJ.parse("[".repeat(257) + "]".repeat(257)), "depth");
  fails(SJ.parse('{"a":[[[1]]]}', { maxDepth: 3 }), "depth");
  assert.ok(SJ.parse('{"a":"[[[[[[[[[[[[[[["}', { maxDepth: 1 }).ok, "brackets inside strings don't count");
  assert.ok(SJ.parse('{"a":"\\"[[[["}', { maxDepth: 1 }).ok, "escaped quotes keep the string open");
});

ok("SJ-03 huge input: size is checked first (no scan), and the value count is capped", () => {
  const big = "[" + "1,".repeat(1000) + "1]";
  fails(SJ.parse(big, { maxBytes: 100 }), "size");
  const huge = " ".repeat(SJ.LIMITS.maxBytes + 1);
  const t0 = Date.now(); fails(SJ.parse(huge), "size"); assert.ok(Date.now() - t0 < 50, "refused without scanning");
  fails(SJ.parse(big, { maxNodes: 500 }), "nodes");
  fails(SJ.parse('{"a":1,"b":2,"c":3}', { maxNodes: 4 }), "nodes");
  assert.ok(SJ.parse(big).ok);
});

ok("SJ-04 anything but a string is refused (no coercion: Buffers, objects, numbers, null, undefined)", () => {
  for (const v of [undefined, null, 1, true, {}, [], Buffer.from("{}"), new Uint8Array([123, 125]), { toString: () => "{}" }]) fails(SJ.parse(v), "type");
  assert.strictEqual(SJ.or(undefined, "fb"), "fb"); assert.strictEqual(SJ.or(null, null), null);
});

ok("SJ-05 duplicate keys: the last wins (as JSON.parse); duplicate prototype keys still go", () => {
  assert.deepStrictEqual(SJ.parse('{"a":1,"a":2}').value, { a: 2 });
  assert.deepStrictEqual(SJ.parse('{"__proto__":1,"a":1,"__proto__":{"y":1}}').value, { a: 1 });
  assert.strictEqual(({}).y, undefined);
});

ok("SJ-06 a leading BOM is dropped; inner BOMs and whitespace are JSON's business", () => {
  assert.deepStrictEqual(SJ.parse("﻿{\"a\":1}").value, { a: 1 });
  assert.deepStrictEqual(SJ.parse("  \n[1]\n").value, [1]);
  fails(SJ.parse("﻿﻿{}"), "syntax");
});

ok("SJ-07 never throws, never evals: syntax errors, JS that is not JSON, random text", () => {
  for (const t of ["", "{", "{a:1}", "'x'", "NaN", "function(){}", "1e999e", "[1,]", "{\"a\":undefined}", "/*c*/1", "new Date()", "alert(1)"]) fails(SJ.parse(t), "syntax");
  globalThis.__sjHit = 0;
  fails(SJ.parse("(globalThis.__sjHit = 1)"), "syntax"); assert.strictEqual(globalThis.__sjHit, 0);
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; const alpha = '{}[]",:\\ab1-.etrufn \u0000\ud800';
  for (let i = 0; i < 3000; i++) { let s = ""; const L = Math.floor(rnd() * 30); for (let j = 0; j < L; j++) s += alpha[Math.floor(rnd() * alpha.length)]; const r = SJ.parse(s); assert.ok(r.ok === true || r.ok === false); }
  assert.strictEqual(SJ.parse("1").value, 1); assert.strictEqual(SJ.parse('"x"').value, "x"); assert.strictEqual(SJ.parse("null").value, null);
});

ok("SJ-08 want: \"object\" / \"array\" refuse other roots; or() returns the fallback", () => {
  fails(SJ.parse("[1]", { want: "object" }), "schema"); fails(SJ.parse("null", { want: "object" }), "schema"); fails(SJ.parse("{}", { want: "array" }), "schema");
  assert.deepStrictEqual(SJ.parse("{}", { want: "object" }).value, {});
  assert.deepStrictEqual(SJ.or("nope", { d: 1 }), { d: 1 }); assert.deepStrictEqual(SJ.or("[2]", []), [2]);
});

ok("SJ-09 the light schema: types, enum, ranges, integer, nullable, keys (unknown dropped and reported), maps, list items", () => {
  const shape = { type: "object", keys: { theme: { type: "string", enum: ["light", "dark"] }, n: { type: "integer", min: 0, max: 10 }, f: { type: "number" }, b: { type: "boolean" },
    s: { type: "string", max: 5 }, list: { type: "array", max: 3, items: { type: "string" } }, map: { type: "object", values: { type: "number" } }, nul: { type: "string", nullable: true },
    either: { type: ["string", "number"] } } };
  const r = SJ.check({ theme: "dark", n: 3, f: 1.5, b: false, s: "abc", list: ["a", 1, "b"], map: { x: 1, y: "no" }, nul: null, either: 2, extra: 1 }, shape);
  assert.deepStrictEqual(r.value, { theme: "dark", n: 3, f: 1.5, b: false, s: "abc", list: ["a", "b"], map: { x: 1 }, nul: null, either: 2 });
  assert.deepStrictEqual(r.issues.map(i => i.path + ":" + i.code).sort(), ["extra:unknown", "list[1]:type", "map.y:type"]);
  const bad = SJ.check({ theme: "blue", n: 11, f: Infinity, b: "yes", s: "toolong", list: ["a", "b", "c", "d"], either: true }, shape);
  assert.deepStrictEqual(bad.value, {});
  assert.deepStrictEqual(bad.issues.map(i => i.path + ":" + i.code).sort(), ["b:type", "either:type", "f:type", "list:range", "n:range", "s:range", "theme:enum"]);
  assert.strictEqual(SJ.check(1.5, { type: "integer" }).value, undefined);
  assert.strictEqual(SJ.check("x", { type: "any" }).value, "x");
  const p = SJ.parse('{"theme":"light","zzz":1}', { schema: shape });
  assert.ok(p.ok); assert.deepStrictEqual(p.value, { theme: "light" }); assert.strictEqual(p.issues[0].code, "unknown");
  fails(SJ.parse("[1]", { schema: shape }), "schema");
});

ok("SJ-10 real data round-trips: a backup through Importers.backup, a sync snapshot through TrellisSync.parseSnapshot, a Taskwarrior export", () => {
  const Importers = require("../js/io/importers.js"); const TS = require("../js/sync/sync.js");
  const backup = { app: "trellis", version: 2, tasks: [{ id: "t1", title: "Buy milk — 🥛", status: "next", notes: "a \"quoted\" \\ note", tags: ["home"], createdAt: 1, updatedAt: 2 }], projects: [{ id: "p1", name: "Home", status: "active" }], settings: { contexts: ["@home"] } };
  const b = Importers.backup("﻿" + JSON.stringify(backup));
  assert.ok(b.ok, b.error); assert.strictEqual(b.data.tasks[0].title, "Buy milk — 🥛"); assert.strictEqual(b.data.tasks[0].notes, backup.tasks[0].notes);
  const evil = Importers.backup('{"tasks":[{"id":"x","title":"t","__proto__":{"admin":true}}],"projects":[]}');
  assert.ok(evil.ok); assert.strictEqual(evil.data.tasks[0].admin, undefined); assert.strictEqual(({}).admin, undefined);
  assert.strictEqual(Importers.backup("[".repeat(5000) + "]".repeat(5000)).ok, false, "a deeply nested backup is refused, not a stack overflow");
  const snap = { format: SM.FORMAT, version: SM.VERSION, deviceId: "d1", savedAt: 5, tasks: { t1: { id: "t1", title: "x", updatedAt: 3 } }, projects: {}, pages: {}, settings: { contexts: ["@a"] }, settingsMeta: {}, tombstones: {} };
  assert.deepStrictEqual(TS.parseSnapshot(JSON.stringify(snap)).tasks, snap.tasks);
  assert.throws(() => TS.parseSnapshot("{not json"), e => e.code === "bad_file");
  const TWA = require("../js/taskwarrior/taskwarrior.js");
  const plan = TWA.toPlan('[{"uuid":"a1","description":"t","status":"pending","entry":"20261101T100000Z"}]');
  assert.ok(!plan.error && plan.tasks.length === 1);
});

ok("SJ-11 the server's safeJsonParse is this parser (vendored), throwing a SyntaxError with the code", () => {
  const vend = fs.readFileSync(path.join(__dirname, "..", "..", "server", "vendor", "sync-merge.js"), "utf8");
  assert.ok(vend.includes("function sjParse("), "server/vendor/sync-merge.js carries safeJSON (cd server && node scripts/vendor.js ../app)");
  const sec = require("../../server/src/security.js");
  assert.deepStrictEqual(sec.safeJsonParse('{"__proto__":{"x":1},"a":[1]}'), { a: [1] });
  assert.throws(() => sec.safeJsonParse("[".repeat(100000)), e => e instanceof SyntaxError && e.code === "depth");
  assert.throws(() => sec.safeJsonParse("{x"), e => e instanceof SyntaxError && e.code === "syntax");
  assert.throws(() => sec.safeJsonParse('{"a":1}', { maxBytes: 3 }), e => e.code === "size");
});

ok("SJ-12 in a page: a classic script that defines the global SafeJSON (the same object), frozen", () => {
  const box = {}; vm.createContext(box); const lib = path.join(__dirname, "..", "lib");
  vm.runInContext(fs.readFileSync(path.join(lib, "crdt-fields.js"), "utf8") + "\n" + fs.readFileSync(path.join(lib, "sync-merge.js"), "utf8") + "\n;this.__S = SafeJSON; this.__M = TrellisSyncMerge;", box);
  assert.strictEqual(box.__S, box.__M.safeJSON); assert.ok(Object.isFrozen(box.__S));
  assert.deepStrictEqual(Object.keys(box.__S).sort(), ["LIMITS", "check", "list", "or", "parse", "text"]);
  assert.ok(box.__S.parse('{"a":1}').ok);
  // the importers' field readers (fuzzing): a list or [], text (numbers and booleans as text) or ""
  const L = box.__S.list, T = box.__S.text, a1 = [1];
  assert.strictEqual(L(a1), a1); assert.strictEqual(L("x").length, 0); assert.strictEqual(L({ length: 2 }).length, 0); assert.strictEqual(L(null).length, 0);
  assert.deepStrictEqual([T("a"), T(3), T(false), T(null), T({ toString: 1 }), T(["a"])], ["a", "3", "false", "", "", ""]);
});

console.log(`safe-json.test.js: ${n} checks passed`);
