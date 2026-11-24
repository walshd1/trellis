/* Unit test for the extension-point primitives of js/core/ui-base.js (restructure step 5, batch 0): Hooks, Pipes and the
 * ordered-registry convention (regOrdered), Layers. Ids HP-xx. Run: node app/test/hooks-pipes.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "core", "ui-base.js"), "utf8");
const a = src.indexOf("const regOrdered"), b = src.indexOf("\n})();\n", src.indexOf("const Layers = ")) + 6;
assert.ok(a > 0 && b > a, "ui-base.js holds regOrdered, Hooks and Pipes");
const PART = src.slice(a, b);
const logged = [];
const load = (extra = {}) => { const c = vm.createContext(Object.assign({ console: { error: e => logged.push(String(e && e.message || e)) } }, extra)); vm.runInContext(PART + "\nthis.out = { regOrdered, Hooks, Pipes, Layers };", c); return c; };
const ctx = load();
const { regOrdered, Hooks, Pipes, Layers } = ctx.out;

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

ok("HP-08 SECURITY stages can't be removed, nothing lands after them, and after the seal none can be added", () => {
  const { Pipes: P, Hooks: H } = load().out;
  assert.strictEqual(P.add("s", v => v + "!", P.SECURITY), undefined, "no remover for a SECURITY stage");
  [1000.5, "1000", 1e9, Infinity, Number.MAX_VALUE].forEach(pr => P.add("s", v => v + "<" + pr + ">", pr)); // all capped at 999
  assert.strictEqual(P.run("s", "x"), "x<1000.5><1000><1000000000><Infinity><1.7976931348623157e+308>!");
  assert.strictEqual(P.sealed, false); P.sealSecurity(); assert.strictEqual(P.sealed, true); P.sealSecurity(); // twice is harmless
  assert.throws(() => P.add("s", v => v + "?", P.SECURITY), /sealed/);
  assert.throws(() => P.add("other", v => v, P.SECURITY), /sealed/);
  assert.strictEqual(P.run("s", "x"), "x<1000.5><1000><1000000000><Infinity><1.7976931348623157e+308>!", "the stages as they were");
  // the objects are frozen and the stage storage is not reachable
  assert.ok(Object.isFrozen(P) && Object.isFrozen(H));
  assert.throws(() => { "use strict"; P.add = () => {}; }, TypeError); assert.throws(() => { "use strict"; P.run = () => {}; }, TypeError);
  assert.throws(() => { "use strict"; P.SECURITY = 5; }, TypeError); assert.throws(() => { "use strict"; H.emit = () => {}; }, TypeError);
  const c = load(); assert.strictEqual(vm.runInContext("typeof pipeM + typeof hookM + typeof hookSeq", c), "undefinedundefinedundefined", "no global stage map");
});

ok("HP-09 in a page: SECURITY stages only from the js/security/ files while they load; the seal (from there or at DOMContentLoaded) ends it", () => {
  let cur = null; const listeners = {};
  class Document { get currentScript() { return cur; } addEventListener(k, fn) { listeners[k] = fn; } }
  class HTMLScriptElement { constructor(src) { this._s = src; } get src() { return this._s; } }
  const document = new Document();
  const c = load({ Document, HTMLScriptElement, document });
  const { Pipes: P } = c.out; const at = s => { cur = s == null ? null : new HTMLScriptElement("file:///app/" + s); };
  at(null); assert.throws(() => P.add("m", v => v, P.SECURITY), /js\/security/, "outside a script (a timer, the console)");
  at("js/notes/pages.js"); assert.throws(() => P.add("m", v => v, P.SECURITY), /js\/security/, "from another app file");
  at("js/security/sanitizer.js.evil.js"); assert.throws(() => P.add("m", v => v, P.SECURITY), /js\/security/, "a look-alike name");
  assert.strictEqual(typeof P.add("m", v => v + "b", 999), "function", "other stages: anyone");
  at("js/security/sanitizer.js"); P.add("m", v => v + "S", P.SECURITY);
  at("js/security/redaction.js?v=2"); P.add("m", v => v + "R", P.SECURITY);
  // a page script can't fake the running script once ui-base.js has loaded
  Object.defineProperty(Document.prototype, "currentScript", { get: () => new HTMLScriptElement("file:///app/js/security/client-hardening.js"), configurable: true });
  at("js/notes/pages.js"); assert.throws(() => P.add("m", v => v, P.SECURITY), /js\/security/, "a redefined currentScript getter is not used");
  assert.throws(() => P.sealSecurity(), /seals/, "only a security file seals (an early seal would keep the sanitiser out)");
  at("js/security/client-hardening.js"); P.add("m", v => v + "H", P.SECURITY); P.sealSecurity();
  assert.throws(() => P.add("m", v => v, P.SECURITY), /sealed/, "sealed, even from a security file");
  assert.strictEqual(P.run("m", "x"), "xbSRH");
  const d = load({ Document, HTMLScriptElement, document }).out.Pipes; // a fresh page: DOMContentLoaded seals too
  listeners.DOMContentLoaded(); at("js/security/sanitizer.js"); assert.throws(() => d.add("m", v => v, d.SECURITY), /sealed/);
});

ok("HP-10 Layers: first added innermost, inner may run any number of times, per call; throws pass through; off() removes", () => {
  const base = function (x, y) { return [this && this.tag, x, y].join("/"); };
  assert.strictEqual(Layers.run("l1", base, [1, 2], { tag: "s" }), "s/1/2", "no layers: the base with its this");
  const seen = [];
  Layers.add("l1", (args, inner) => { seen.push("a<"); const r = inner([args[0] + 10, args[1]]); seen.push("a>"); return "A(" + r + ")"; });
  const offB = Layers.add("l1", (args, inner, self) => { seen.push("b<" + self.tag); const r = inner(args) + "|" + inner([0, 0]); seen.push("b>"); return "B(" + r + ")"; });
  assert.strictEqual(Layers.run("l1", base, [1, 2], { tag: "s" }), "B(A(s/11/2)|A(s/10/0))");
  assert.deepStrictEqual(seen, ["b<s", "a<", "a>", "a<", "a>", "b>"], "the later layer is the outer one");
  // re-entrant: a nested call inside a layer runs every layer again with its own state
  const depth = []; Layers.add("l2", (args, inner) => { depth.push(args[0]); return args[0] > 0 ? inner(args) + Layers.run("l2", n => "x" + n, [args[0] - 1]) : inner(args); });
  assert.strictEqual(Layers.run("l2", n => "x" + n, [2]), "x2x1x0"); assert.deepStrictEqual(depth, [2, 1, 0]);
  Layers.add("l3", () => { throw new Error("layer"); }); assert.throws(() => Layers.run("l3", () => 1, []), /layer/, "no try");
  assert.throws(() => Layers.run("l4", () => { throw new Error("base"); }, []), /base/);
  offB(); seen.length = 0; assert.strictEqual(Layers.run("l1", base, [1, 2], {}), "A(/11/2)"); offB();
  assert.ok(Object.isFrozen(Layers));
});

console.log(`hooks-pipes.test.js: ${n} checks passed`);
