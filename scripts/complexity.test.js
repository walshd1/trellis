"use strict";
/* Functions stay small enough to read (scripts/complexity.js).
 *   CPX-01 no file has more functions above the limit, or a larger one, than scripts/complexity-baseline.json says
 *   CPX-02 what counts as a path, and that a function inside another counts on its own
 *   CPX-03 a new file starts with none above the limit; more or larger ones in a known file are named
 *   CPX-04 the baseline names only files that still exist
 * Run: node --test scripts/complexity.test.js (CI: the tooling tests). */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const C = require("./complexity");

test("CPX-01 no function grew beyond the baseline", () => {
  const now = C.perFile(C.overLimit()), base = C.readBaseline();
  assert.ok(Object.keys(now).length > 0, "the source files were found");
  assert.deepEqual(C.grown(now, base), [], `split the function (one job each; a route table for a list of routes). Limit for new functions: ${C.LIMIT}`);
  const better = Object.keys(base).filter(f => !now[f] || now[f].count < base[f].count || now[f].max < base[f].max);
  if (better.length) console.log(`  note: simpler than the baseline: ${better.join(", ")}; lower it with \`node scripts/complexity.js --write-baseline\``);
});

test("CPX-02 what counts", () => {
  const one = src => C.measure(src).map(x => [x.name, x.complexity]);
  assert.deepEqual(one("function f() { return 1; }"), [["f", 1]]);
  assert.deepEqual(one("const g = a => a && b || c;"), [["g", 3]]);
  assert.deepEqual(one("function h(x) { if (x) {} else if (y) {} for (;;) {} for (const a of b) {} while (1) {} switch (x) { case 1: case 2: default: } try {} catch {} return x ? 1 : x ?? 2; }"), [["h", 11]]);
  assert.deepEqual(one("function outer() { if (a) {} const inner = () => (b ? 1 : 2); }"), [["outer", 2], ["inner", 2]]);
});

test("CPX-03 growth is named, per file", () => {
  const base = { "a.js": { count: 2, max: 40 } };
  assert.deepEqual(C.grown({ "a.js": { count: 2, max: 40 } }, base), []);
  assert.deepEqual(C.grown({ "a.js": { count: 1, max: 30 } }, base), []);
  assert.equal(C.grown({ "a.js": { count: 3, max: 41 } }, base).length, 2);
  assert.equal(C.grown({ "new.js": { count: 1, max: 21 } }, base).length, 2);
});

test("CPX-04 the baseline names existing files", () => {
  assert.deepEqual(Object.keys(C.readBaseline()).filter(f => !fs.existsSync(path.join(__dirname, "..", f))), []);
});
