/* Start-up ratchet (app/test/startup-baseline.json; scripts/startup-metrics.js): the number of scripts the bundled page
 * requests at start-up, the start-up code weight (token bytes: no white space or comments counted, lib/ included) and the
 * bundled PWA precache file count may not rise. Counts are taken as the bundled build ships them, so a start-up file can be
 * split without a ratchet moving. When one falls, lower the baseline (the test prints how). SU-05 ties app/test/perf-budget.json's startup.weightKB
 * budget to codeWeightLimit. Run: node app/test/startup.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const M = require("../../scripts/startup-metrics.js");
const { strip } = require("../../scripts/strip-comments.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const base = JSON.parse(fs.readFileSync(path.join(__dirname, "startup-baseline.json"), "utf8"));
const w = M.weight();
const notes = [];

ok("SU-01 start-up request count of the bundled page stays at or below the baseline", () => {
  const r = M.requests();
  assert.ok(r <= base.requests, `the bundled page requests ${r} scripts at start-up (baseline ${base.requests}): load new code lazily (Lazy.group, lzJS), or keep a new start-up file next to the files it joins (scripts/bundle.js cuts a bundle where a later file declares a name an earlier one probes)`);
  if (r < base.requests) notes.push(`requests ${base.requests} -> ${r}`);
});

ok("SU-02 start-up code weight (token bytes, lib/ included) stays within its limit", () => {
  assert.ok(w.code <= base.codeWeightLimit, `start-up code weight ${w.code} B over its limit ${base.codeWeightLimit} B: load more lazily`);
  assert.strictEqual(base.codeWeightLimit, base.codeWeight + base.headroom, "codeWeightLimit = codeWeight + headroom");
  if (w.code < base.codeWeight) notes.push(`codeWeight ${base.codeWeight} -> ${w.code}, codeWeightLimit -> ${w.code + base.headroom}`);
});

ok("SU-05 perf-budget.json's startup.weightKB is tied to codeWeightLimit (budget × 1.2 = limit in KB)", () => {
  // app/test/perf-app.js fails startup.weightKB above budget × (1 + PERF_TOLERANCE), 0.2 by default: that bound and this
  // ratchet's limit must be the same number, or one of them checks nothing
  const pb = JSON.parse(fs.readFileSync(path.join(__dirname, "perf-budget.json"), "utf8"));
  const want = Math.round((base.codeWeightLimit / 1024 / 1.2) * 100) / 100;
  assert.strictEqual(pb.budgets["startup.weightKB"], want, `perf-budget.json budgets["startup.weightKB"] should be ${want} (startup-baseline.json codeWeightLimit ${base.codeWeightLimit} B / 1024 / 1.2): change both files together`);
  assert.ok(pb.measured["startup.weightKB"] * 1024 <= base.codeWeightLimit + 1024, `perf-budget.json measured["startup.weightKB"] ${pb.measured["startup.weightKB"]} KB is above the limit: re-measure (node scripts/perf.js) or correct it`);
});
ok("SU-03 bundled PWA precache file count stays at or below the baseline", () => {
  const p = M.precacheCount();
  assert.ok(p <= base.precache, `the PWA would precache ${p} files (baseline ${base.precache})`);
  if (p < base.precache) notes.push(`precache ${base.precache} -> ${p}`);
});

ok("SU-04 the measure ignores comments and white space but counts code", () => {
  const src = "/* header */\n\"use strict\";\n// a note\nconst a = 1; /* why */ const b = \"/* kept */\" + `// ${\"$\"}{a}`; const r = /\\/\\*x/g;\n";
  assert.strictEqual(strip(src), "\"use strict\";\nconst a = 1; const b = \"/* kept */\" + `// ${\"$\"}{a}`; const r = /\\/\\*x/g;\n");
  // token bytes: the same code laid out with more white space or comments weighs the same; strings and regexes count in full
  const compact = "\"use strict\";const a=1;const b=\"/* kept */\"+`// ${\"$\"}{a}`;const r=/\\/\\*x/g;";
  assert.strictEqual(M.tokenBytes(src), M.tokenBytes(compact));
  assert.strictEqual(M.tokenBytes(src), Buffer.byteLength(compact) - 3, "the three spaces after const are not counted either");
  assert.strictEqual(M.tokenBytes("function f ( x ) {\n    return x  +  1 ;\n}\n"), M.tokenBytes("function f(x){return x+1;}"));
  assert.strictEqual(M.tokenBytes("const s = \"a  b\";"), M.tokenBytes("const s=\"a  b\";"), "white space inside a string is code");
  assert.ok(M.tokenBytes("const s = \"a  b\";") > M.tokenBytes("const s = \"a b\";"));
  assert.ok(w.code < w.stripped && w.stripped < w.raw && w.code > w.html, "code < stripped < raw");
});

if (notes.length) console.log("  note: start-up numbers fell; lower app/test/startup-baseline.json: " + notes.join("; "));
console.log(`  note: the older comment-stripped measure is ${w.stripped} B (not checked; see startup-baseline.json's note)`);
console.log(`startup.test.js: ${n} checks passed (${w.scripts} source scripts, code ${w.code} token bytes of ${base.codeWeightLimit} B, raw ${w.raw} B)`);
