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

ok("ARCH-5 raw JSON.parse( calls stay inside app/test/json-parse-allow.json (untrusted JSON goes through SafeJSON; counts may only fall)", () => {
  const ROOT = path.join(__dirname, "..", "..");
  const allow = JSON.parse(fs.readFileSync(path.join(__dirname, "json-parse-allow.json"), "utf8")).files;
  const RE = /(?<![\w.$])JSON\.parse\(/g; const found = {};
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) { const k = path.relative(ROOT, p).split(path.sep).join("/"); const c = (fs.readFileSync(p, "utf8").match(RE) || []).length; if (c) found[k] = c; } } };
  ["app/js", "app/lib", "server/src"].forEach(d => walk(path.join(ROOT, d)));
  const over = Object.keys(found).filter(k => found[k] > (allow[k] || 0)).map(k => `${k}: ${found[k]} raw JSON.parse( (allowed ${allow[k] || 0}); use SafeJSON.parse / SafeJSON.or (server: safeJsonParse)`);
  const fell = Object.keys(allow).filter(k => (found[k] || 0) < allow[k]);
  if (fell.length) console.log("  note: raw JSON.parse counts fell; lower them in app/test/json-parse-allow.json: " + fell.join(", "));
  assert.deepStrictEqual(over, [], "raw JSON.parse calls rose:\n  " + over.join("\n  "));
  const total = Object.values(found).reduce((a, b) => a + b, 0);
  assert.ok(total <= 134, "at most 134 raw JSON.parse( calls in app/js, app/lib and server/src (" + total + ")");
});

console.log(`arch.test.js: ${n} checks passed (overrides ${r.totals.overrides}, wrapGlobal ${r.totals.wrapGlobal}, typeof guards ${r.totals.typeofGuards})`);
