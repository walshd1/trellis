/* The old global names of js/core/legacy-globals.js (clean code audit A11 step 7, docs/RESTRUCTURE-PLAN.md §4).
 *   LG-01 every alias names a descriptive global (or a member of one) that app code defines (window.X = or globalThis.X =, a top-level const / let / var or a
 *         function declaration in app/js or app/lib)
 *   LG-02 no code outside the tests names an old name: app/js (but legacy-globals.js), app/lib, app/src, app/types,
 *         app/index.html, server/src, server/vendor, server/scripts and scripts/ (their *.test.js files left out); comments
 *         count too, so a reader meets only the new names (a test id such as W11S-04 or W11S-xx keeps its prefix)
 *   LG-03 in a page context an alias reads the new global (a window property or a top-level const), reads undefined
 *         before that global exists, and can't be reassigned
 * Run by scripts/run-tests.js --unit. Run: node app/test/legacy-globals.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");
const FILE = path.join(ROOT, "app", "js", "core", "legacy-globals.js");
const src = fs.readFileSync(FILE, "utf8");
const ALIASES = [...src.matchAll(/^\s+(\w+): \(\) => ([\w.]+),/gm)].map(m => ({ old: m[1], now: m[2].split(".")[0], via: m[2] }));
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok - " + m); };

/** Every file under dir (recursively) whose name passes keep. */
const walk = (dir, keep) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === "node_modules" || e.name === "fixtures" ? [] : walk(p, keep);
  return keep(p) ? [p] : [];
}) : []);
const js = p => /\.(js|mjs|cjs|ts|json)$/.test(p) && !/\.test\.js$/.test(p);
const code = [
  ...walk(path.join(ROOT, "app", "js"), js).filter(p => p !== FILE), ...walk(path.join(ROOT, "app", "lib"), js),
  ...walk(path.join(ROOT, "app", "src"), js), ...walk(path.join(ROOT, "app", "types"), js), path.join(ROOT, "app", "index.html"),
  ...walk(path.join(ROOT, "server", "src"), js), ...walk(path.join(ROOT, "server", "vendor"), js),
  ...walk(path.join(ROOT, "server", "scripts"), js), ...walk(path.join(ROOT, "scripts"), js),
];
const text = new Map(code.map(p => [p, fs.readFileSync(p, "utf8")]));
const appCode = code.filter(p => p.startsWith(path.join(ROOT, "app", "js")) || p.startsWith(path.join(ROOT, "app", "lib")));

ok(ALIASES.length > 0, "the alias table reads: " + ALIASES.map(a => a.old + " → " + a.via).join(", "));

/* LG-01 */
for (const a of ALIASES) {
  const def = new RegExp(`(?:(?:window|globalThis)\\.${a.now}\\s*=[^=]|^(?:const|let|var)\\s+${a.now}\\b|^function\\s+${a.now}\\b)`, "m");
  const where = appCode.filter(p => def.test(text.get(p) || fs.readFileSync(p, "utf8")));
  ok(where.length > 0, `LG-01 ${a.now} (was ${a.old}) is defined: ${where.map(p => path.relative(ROOT, p)).join(", ")}`);
}

/* LG-02 */
const left = [];
for (const [p, s] of text) for (const a of ALIASES) if (new RegExp(`\\b${a.old}\\b(?!-[A-Za-z0-9])`).test(s)) left.push(path.relative(ROOT, p) + " names " + a.old);
ok(left.length === 0, "LG-02 no code outside the tests names an old global" + (left.length ? ": " + left.join("; ") : ""));

/* LG-03 */
{
  const ctx = vm.createContext({}); vm.runInContext("var window = globalThis;", ctx);
  const plain = ALIASES.filter(a => a.via === a.now), first = plain[0];
  ok(vm.runInContext(`typeof ${first.old}`, ctx) === "undefined", "LG-03 before the alias file runs, the old name is not defined");
  vm.runInContext(src, ctx);
  ok(vm.runInContext(`typeof ${first.old}`, ctx) === "undefined", `LG-03 ${first.old} reads undefined while ${first.now} doesn't exist`);
  vm.runInContext(`const ${first.now} = { lexical: true };`, ctx);
  ok(vm.runInContext(`${first.old} === ${first.now} && ${first.old}.lexical`, ctx) === true, `LG-03 ${first.old} reads ${first.now}, a top-level const`);
  const win = plain.find(a => a !== first);
  if (win) {
    vm.runInContext(`window.${win.now} = { prop: true };`, ctx);
    ok(vm.runInContext(`${win.old} === window.${win.now}`, ctx) === true, `LG-03 ${win.old} reads window.${win.now}, a window property`);
  }
  vm.runInContext(`(function () { "use strict"; try { ${first.old} = 1; } catch (e) { /* a browser throws a TypeError; a Node vm context ignores it */ } })()`, ctx);
  ok(vm.runInContext(`${first.old} === ${first.now}`, ctx) === true, `LG-03 ${first.old} can't be reassigned (it still reads ${first.now})`);
}
console.log(`legacy-globals.test.js: ${n} checks passed`);
