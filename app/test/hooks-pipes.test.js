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
const load = (extra = {}) => { const c = vm.createContext(Object.assign({ addEventListener: () => {} /* "key:down" */, console: { error: e => logged.push(String(e && e.message || e)) } }, extra)); vm.runInContext(PART + "\nthis.out = { regOrdered, Hooks, Pipes, Layers };", c); return c; };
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

ok("HP-05 Pipes.SECURITY stages run last whatever the other priorities; Pipes.add never adds one", () => {
  assert.strictEqual(Pipes.SECURITY, 1000);
  assert.throws(() => Pipes.add("p2", v => v, Pipes.SECURITY), /claimSecurity/);
  const SEC = Pipes.claimSecurity("sanitizer");
  SEC.add("p2", v => v.split(/<[^>]*>/).join("")); // registered first
  Pipes.add("p2", v => v + "<b>late</b>", 5000); // capped below SECURITY (to 999: before the next one, registered later)
  Pipes.add("p2", v => v + "<i>mid</i>", 999);
  Pipes.add("p2", v => "<p>" + v);
  assert.strictEqual(Pipes.run("p2", "x"), "xlatemid");
  ctx.SEC = SEC;
});

ok("HP-06 Pipes: a throwing stage is logged and leaves the value; a throwing SECURITY stage throws", () => {
  Pipes.add("p3", v => v + 1);
  Pipes.add("p3", () => { throw new Error("stage"); });
  const offS = Pipes.add("p3", v => v * 10);
  assert.strictEqual(Pipes.run("p3", 1), 20); assert.deepStrictEqual(logged, ["stage"]);
  ctx.SEC.add("p3", () => { throw new Error("sanitiser"); });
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

ok("HP-08 one claim per security file; no remover; nothing after them; the seal; fail closed while a stage is missing", () => {
  const c = load(); const { Pipes: P, Hooks: H } = c.out;
  assert.throws(() => P.claimSecurity("other"), /no SECURITY claim/, "only the three files");
  const R = P.claimSecurity("redaction"); assert.throws(() => P.claimSecurity("redaction"), /no SECURITY claim/, "once per file");
  // until every expected stage is in, the guarded pipes fail closed
  assert.strictEqual(P.run("toast:msg", "pw Bearer abcdefghijklmnop1234 sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUV"), "pw Bearer [redacted] [redacted]");
  assert.strictEqual(P.run("md:out", "<img src=x onerror=1><b>bold</b> & <i>x</i>"), "<p>bold &#38; x</p>", "plain text, escaped");
  assert.strictEqual(P.run("dlog:msg", 42), "42");
  assert.strictEqual(R.add("toast:msg", m => m + "!"), undefined, "no remover"); R.add("dlog:msg", m => "d:" + m);
  [1000, 1000.5, "1000", 1e9, Infinity].forEach(pr => P.add("toast:msg", v => v + "<" + pr + ">", pr === 1000 ? 999 : pr));
  assert.strictEqual(P.run("toast:msg", "x"), "x<1000><1000.5><1000><1000000000><Infinity>!", "every other stage before it");
  const S1 = P.claimSecurity("sanitizer"); S1.add("md:out", h => h.replace(/<img[^>]*>/g, ""));
  assert.strictEqual(P.run("md:out", "<img src=x><b>b</b>"), "<p>b</p>", "md:out still plain text: client-hardening's stage is missing");
  const S2 = P.claimSecurity("client-hardening"); S2.add("md:out", h => h + "#");
  assert.strictEqual(P.run("md:out", "<img src=x><b>b</b>"), "<b>b</b>#");
  assert.strictEqual(P.sealed, false); S2.seal(); S2.seal(); assert.strictEqual(P.sealed, true); assert.strictEqual(P.securityOk, true);
  assert.throws(() => R.add("toast:msg", v => v), /sealed/, "a claimed capability can't add after the seal");
  assert.throws(() => P.claimSecurity("redaction"), /no SECURITY claim/);
  assert.ok(Object.isFrozen(P) && Object.isFrozen(H) && Object.isFrozen(R));
  assert.throws(() => { "use strict"; P.add = () => {}; }, TypeError); assert.throws(() => { "use strict"; P.run = () => {}; }, TypeError);
  assert.throws(() => { "use strict"; H.emit = () => {}; }, TypeError);
  assert.strictEqual(vm.runInContext("typeof pipeM + typeof hookM + typeof hookSeq", c), "undefinedundefinedundefined", "no global stage map");
  const d = Object.getOwnPropertyDescriptor(vm.runInContext("globalThis", c), "Pipes"); assert.ok(d && d.value === P && !d.writable && !d.configurable && !d.get, "Pipes is a fixed data property");
  // sealed with a stage missing: broken for good, with the fallbacks
  const { Pipes: Q } = load().out; const Q1 = Q.claimSecurity("redaction"); Q1.add("toast:msg", m => m); Q1.add("dlog:msg", m => m); Q1.seal();
  assert.strictEqual(Q.securityOk, false); assert.strictEqual(Q.run("md:out", "<b>x</b>"), "<p>x</p>"); assert.strictEqual(Q.run("toast:msg", "Token abcdefghijklmnop"), "Token abcdefghijklmnop", "redaction's own stage kept");
});

ok("HP-09 in a page: a claim only from the security files in ui-base.js's folder, as their running script, once; never from code they call or a later microtask", () => {
  let cur = null; const listeners = {};
  class Document { get currentScript() { return cur; } addEventListener(k, fn) { listeners[k] = fn; } get readyState() { return "loading"; } createElement() { return { set innerHTML(h) { this.content = { textContent: h.split(/<[^>]*>/).join("") }; } }; } }
  class HTMLScriptElement { constructor(src) { this._s = src; } get src() { return this._s; } }
  const document = new Document(); const at = s => { cur = s == null ? null : new HTMLScriptElement(s); };
  at("file:///app/js/core/ui-base.js?v=3"); const { Pipes: P } = load({ Document, HTMLScriptElement, document }).out; at(null);
  const B = "file:///app/";
  const no = (src, why) => { at(src); assert.throws(() => P.claimSecurity("sanitizer"), /no SECURITY claim/, why); };
  no(null, "outside a script (a timer, the console)");
  no(B + "js/notes/pages.js", "another app file, even naming a security file");
  no(B + "js/security/sanitizer.js.evil.js", "a look-alike name");
  no(B + "js/security/redaction.v2.js", "a renamed file");
  no("https://cdn.jsdelivr.net/npm/x/js/security/sanitizer.js", "another origin");
  no("file:///other/js/security/sanitizer.js", "another folder");
  no(B + "sub/js/security/sanitizer.js", "a subfolder");
  at(B + "js/security/redaction.js?v=3"); const R = P.claimSecurity();
  // code the file calls (a getter, an ACT entry) runs while it is currentScript: it can't claim again, nor add through Pipes.add
  assert.throws(() => P.claimSecurity(), /no SECURITY claim/, "a getter running inside the file");
  assert.throws(() => P.add("toast:msg", v => v, P.SECURITY), /claimSecurity/);
  R.add("toast:msg", v => v); R.add("dlog:msg", v => v);
  // a page script can't fake the running script once ui-base.js has loaded
  Object.defineProperty(Document.prototype, "currentScript", { get: () => new HTMLScriptElement(B + "js/security/client-hardening.js"), configurable: true });
  at(B + "js/notes/pages.js"); assert.throws(() => P.claimSecurity(), /no SECURITY claim/, "a redefined currentScript getter is not used");
  at(B + "js/security/sanitizer.js"); const S1 = P.claimSecurity(); S1.add("md:out", h => h + "S");
  at(B + "js/security/client-hardening.js"); const S2 = P.claimSecurity(); S2.add("md:out", h => h + "H");
  assert.throws(() => P.claimSecurity(), /no SECURITY claim/, "a microtask right after the file, still as its currentScript");
  S2.seal(); assert.strictEqual(P.securityOk, true); assert.strictEqual(P.run("md:out", "x"), "xSH");
  // a page whose ui-base.js src can't be read: no claim at all (fail closed)
  at(null); const { Pipes: Z } = load({ Document, HTMLScriptElement, document }).out; at(B + "js/security/sanitizer.js"); assert.throws(() => Z.claimSecurity(), /no SECURITY claim/);
  listeners.DOMContentLoaded(); assert.strictEqual(Z.sealed, true); assert.strictEqual(Z.securityOk, false, "DOMContentLoaded seals and finds the stages missing");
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

ok("HP-11 entryLayers / actLayers: an owner-declared entry runs its layers with the call's this and arguments, any time they are added", () => {
  const line = src.split("\n").find(l => l.startsWith("const entryLayers = ")); assert.ok(line, "ui-base.js defines entryLayers");
  const c = vm.createContext({ Layers }); vm.runInContext(line + "\nthis.entryLayers = entryLayers;", c);
  const reg = { a(x) { return "a" + x + (this && this.tag || ""); }, n: 5 };
  c.entryLayers(reg, "t:")("a", "n", "missing");
  assert.doesNotThrow(() => c.entryLayers(undefined, "t:")("a"), "a missing object (a lookup that found nothing) is ignored");
  assert.strictEqual(reg.n, 5, "a non-function entry stays as it is"); assert.ok(!("missing" in reg), "an entry never set is not made");
  assert.strictEqual(reg.a(1), "a1", "no layers yet: the owner's function");
  Layers.add("t:a", (args, inner, self) => "<" + inner([args[0] + 1]) + (self === reg ? "!" : "") + ">");
  assert.strictEqual(reg.a(1), "<a2!>", "a layer added after the declaration still runs, with this");
  assert.strictEqual(reg.a.call({ tag: "T" }, 1), "<a2T>", "the base gets the call's this");
});

console.log(`hooks-pipes.test.js: ${n} checks passed`);
