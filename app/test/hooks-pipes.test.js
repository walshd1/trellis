/* Unit test for the extension-point primitives of js/core/ui-base.js (restructure step 5, batch 0): Hooks, Pipes and the
 * ordered-registry convention (regOrdered). Ids HP-xx. Run: node app/test/hooks-pipes.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "core", "ui-base.js"), "utf8");
const a = src.indexOf("const regOrdered"), b = src.indexOf("\n", src.indexOf("  run: (k, v,")) + 1;
assert.ok(a > 0 && b > a, "ui-base.js holds regOrdered, Hooks and Pipes");
const logged = [];
const ctx = vm.createContext({ console: { error: e => logged.push(String(e && e.message || e)) } });
vm.runInContext(src.slice(a, b) + "\nthis.out = { regOrdered, Hooks, Pipes };", ctx);
const { regOrdered, Hooks, Pipes } = ctx.out;

let n = 0;
const ok = (name, fn) => { logged.length = 0; fn(); n++; console.log("  ok - " + name); };

ok("HP-01 Hooks: priority first, then registration order", () => {
  const seen = [];
  Hooks.on("t1", p => seen.push("a" + p));
  Hooks.on("t1", p => seen.push("b" + p), -5);
  Hooks.on("t1", p => seen.push("c" + p));
  Hooks.on("t1", p => seen.push("d" + p), 10);
  Hooks.on("t1", p => seen.push("e" + p), -5);
  Hooks.emit("t1", 1);
  assert.deepStrictEqual(seen, ["b1", "e1", "a1", "c1", "d1"]);
  Hooks.emit("nobody", 1); // no listeners: nothing happens
});

ok("HP-02 Hooks.ask: true without a veto, false (and stops) at the first false", () => {
  const seen = [];
  assert.strictEqual(Hooks.ask("t2", 0), true, "no listeners");
  Hooks.on("t2", () => { seen.push(1); return undefined; });
  Hooks.on("t2", () => { seen.push(2); return 0; }); // only false vetoes
  assert.strictEqual(Hooks.ask("t2", 0), true);
  Hooks.on("t2", p => { seen.push(3); return p !== "no"; });
  Hooks.on("t2", () => { seen.push(4); });
  seen.length = 0; assert.strictEqual(Hooks.ask("t2", "no"), false); assert.deepStrictEqual(seen, [1, 2, 3], "listeners after the veto do not run");
  seen.length = 0; assert.strictEqual(Hooks.ask("t2", "yes"), true); assert.deepStrictEqual(seen, [1, 2, 3, 4]);
  seen.length = 0; Hooks.emit("t2", "no"); assert.deepStrictEqual(seen, [1, 2, 3, 4], "emit ignores return values");
});

ok("HP-03 Hooks: a throwing listener is logged and the others still run; off() removes", () => {
  const seen = [];
  Hooks.on("t3", () => seen.push(1));
  const off = Hooks.on("t3", () => { throw new Error("boom"); });
  Hooks.on("t3", () => seen.push(3));
  Hooks.emit("t3");
  assert.deepStrictEqual(seen, [1, 3]); assert.deepStrictEqual(logged, ["boom"]);
  assert.strictEqual(Hooks.ask("t3"), true, "a throw is not a veto");
  off(); seen.length = 0; logged.length = 0; Hooks.emit("t3"); assert.deepStrictEqual(seen, [1, 3]); assert.deepStrictEqual(logged, []);
  off(); // twice is harmless
});

ok("HP-04 Pipes: stages transform the value in priority, then registration order, with the extra arguments", () => {
  assert.strictEqual(Pipes.run("p1", "x", 1), "x", "no stages: the value as it came");
  Pipes.add("p1", (v, k) => v + "a" + k);
  Pipes.add("p1", v => v + "b", -1);
  Pipes.add("p1", v => v + "c");
  assert.strictEqual(Pipes.run("p1", "x", 7), "xba7c");
});

ok("HP-05 Pipes.SECURITY runs last whatever the other priorities", () => {
  assert.strictEqual(Pipes.SECURITY, 1000);
  Pipes.add("p2", v => v.replace(/<[^>]*>/g, ""), Pipes.SECURITY); // registered first
  Pipes.add("p2", v => v + "<b>late</b>", 5000); // capped below SECURITY (to 999: before the next one, registered later)
  Pipes.add("p2", v => v + "<i>mid</i>", 999);
  Pipes.add("p2", v => "<p>" + v);
  assert.strictEqual(Pipes.run("p2", "x"), "xlatemid");
});

ok("HP-06 Pipes: a throwing stage is logged and leaves the value; a throwing SECURITY stage throws", () => {
  Pipes.add("p3", v => v + 1);
  Pipes.add("p3", () => { throw new Error("stage"); });
  const offS = Pipes.add("p3", v => v * 10);
  assert.strictEqual(Pipes.run("p3", 1), 20); assert.deepStrictEqual(logged, ["stage"]);
  Pipes.add("p3", () => { throw new Error("sanitiser"); }, Pipes.SECURITY);
  assert.throws(() => Pipes.run("p3", 1), /sanitiser/);
  offS(); // off() works for stages too (the SECURITY stage still throws)
  assert.throws(() => Pipes.run("p3", 1), /sanitiser/);
});

ok("HP-07 regOrdered: by order (default 0), then push order; the list itself is not changed", () => {
  const f = (id, order) => Object.assign(() => id, order === undefined ? {} : { order });
  const list = [f("a"), f("b", 2), f("c", -1), f("d"), f("e", 2), { id: "f", order: 1 }, null];
  const out = regOrdered(list).map(x => (x == null ? null : typeof x === "function" ? x() : x.id));
  assert.deepStrictEqual(out, ["c", "a", "d", null, "f", "b", "e"]);
  assert.strictEqual(list[1](), "b", "input untouched");
});

console.log(`hooks-pipes.test.js: ${n} checks passed`);
