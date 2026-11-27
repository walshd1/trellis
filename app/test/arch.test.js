/* Architecture ratchet (docs/REFACTOR-PLAN.md step 0.1): the counts of scripts/arch-metrics.js (overrides of global
 * functions, wrapGlobal calls, direct S writes, typeof guards, window.X assignments) may not rise above
 * test/arch-baseline.json. When a count falls, lower the baseline: node scripts/arch-metrics.js --write-baseline
 * Run: node app/test/arch.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const AM = require("../../scripts/arch-metrics.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

const base = JSON.parse(fs.readFileSync(AM.BASELINE, "utf8"));
const r = AM.analyse();

ok("ARCH-1 the analysis covers every app script", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const srcs = [...html.matchAll(/<script\b[^>]*\bsrc="js\/([^"]+)"/g)].map(m => m[1]);
  assert.ok(srcs.length > 50, "index.html script list");
  srcs.forEach(s => assert.ok(r.files[s], "metrics for js/" + s));
  AM.METRICS.forEach(k => assert.strictEqual(typeof r.totals[k], "number", k));
});

ok("ARCH-2 the metrics find known patterns", () => {
  assert.ok(r.totals.overrides >= r.totals.wrapGlobal / 2, "overrides include wrapGlobal sites");
  assert.ok(r.totals.typeofGuards > 0 && r.totals.windowAssign > 0);
});

ok("ARCH-3 no count rose above the baseline", () => {
  const { rose, fell } = AM.compare(r, base);
  if (fell.length) console.log("  note: counts fell; lower the baseline with `node scripts/arch-metrics.js --write-baseline`:\n    " + fell.join("\n    "));
  assert.deepStrictEqual(rose, [], "architecture counts rose (route new code through registries / Store / hooks instead):\n  " + rose.join("\n  "));
});

ok("ARCH-4 patches: a method wrapped on a shared object counts; on an object the same function just made it does not", () => {
  const wrap = (decl, extra = "") => `${extra}(function () {\n  ${decl}\n  const m0 = o.m; o.m = function () { return m0.apply(this, arguments); };\n})();\n`;
  const count = srcs => AM.analyse({ srcs }).patchSites.map(x => x.file + " " + x.target);
  assert.deepStrictEqual(count({ "a.js": wrap("const o = getSingleton();"), "b.js": "function getSingleton() { return SINGLETON; }\n" }), ["a.js o.m"], "a singleton getter's object");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = REG.find(x => x.id === 1);") }), ["a.js o.m"], "a registry lookup");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = REG.SOURCES[k];") }), ["a.js o.m"], "a registry entry");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = orig.apply(this, arguments);") }), ["a.js o.m"], "what the wrapped original returned");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = { m() {} };") }), [], "an object literal");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = new Thing();") }), [], "new");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = make(1);", "function make(n) { const h = { n, m() {} }; return h; }\n") }), [], "a factory in the same file returning a fresh object");
  assert.deepStrictEqual(count({ "a.js": wrap("const o = Lib.track(1);"), "lib.js": "const Lib = { track: (n) => ({ n, m() {} }) };\nfunction track(n) { return { n, m() {} }; }\n" }), [], "a factory in another file returning a fresh object");
});

console.log(`arch.test.js: ${n} checks passed (overrides ${r.totals.overrides}, wrapGlobal ${r.totals.wrapGlobal}, typeof guards ${r.totals.typeofGuards})`);
