/* Start-up ratchet (app/test/startup-baseline.json; scripts/startup-metrics.js): the number of scripts app/index.html
 * loads at start-up, their code weight (comments not counted, lib/ included) and the PWA precache file count may not
 * rise. When one falls, lower the baseline (the test prints how). SU-05 ties app/test/perf-budget.json's startup.weightKB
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

ok("SU-01 start-up script count stays at or below the baseline", () => {
  assert.ok(w.scripts <= base.scripts, `index.html loads ${w.scripts} scripts at start-up (baseline ${base.scripts}): load new code lazily (Lazy.group, lzJS) or extend an existing file`);
  if (w.scripts < base.scripts) notes.push(`scripts ${base.scripts} -> ${w.scripts}`);
});

ok("SU-02 start-up code weight (comments stripped, lib/ included) stays within its limit", () => {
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
ok("SU-03 PWA precache file count stays at or below the baseline", () => {
  const p = M.precacheCount();
  assert.ok(p <= base.precache, `the PWA would precache ${p} files (baseline ${base.precache})`);
  if (p < base.precache) notes.push(`precache ${base.precache} -> ${p}`);
});

ok("SU-04 the measure ignores comments but counts code", () => {
  const src = "/* header */\n\"use strict\";\n// a note\nconst a = 1; /* why */ const b = \"/* kept */\" + `// ${\"$\"}{a}`; const r = /\\/\\*x/g;\n";
  assert.strictEqual(strip(src), "\"use strict\";\nconst a = 1; const b = \"/* kept */\" + `// ${\"$\"}{a}`; const r = /\\/\\*x/g;\n");
  assert.ok(w.code < w.raw && w.code > w.html, "code < raw");
});

if (notes.length) console.log("  note: start-up numbers fell; lower app/test/startup-baseline.json: " + notes.join("; "));
console.log(`startup.test.js: ${n} checks passed (${w.scripts} scripts, code ${w.code} B of ${base.codeWeightLimit} B, raw ${w.raw} B)`);
