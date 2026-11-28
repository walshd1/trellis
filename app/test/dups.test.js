/* Duplicate-function ratchet (scripts/dup-metrics.js; baseline app/test/dup-baseline.json): the count of module-level
 * functions whose body (locals renamed, >= 8 tokens) copies another's may only fall, and every `// dup-ok:` marker must be
 * listed in the baseline. When the count falls: node scripts/dup-metrics.js --write-baseline. Run: node app/test/dups.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const D = require("../../scripts/dup-metrics.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const base = JSON.parse(fs.readFileSync(D.BASELINE, "utf8"));
const r = D.analyse();

ok("DUP-01 duplicate module-level functions do not rise above the baseline", () => {
  if (r.count < base.count) console.log(`  note: duplicates fell ${base.count} -> ${r.count}; lower the baseline with \`node scripts/dup-metrics.js --write-baseline\``);
  const top = r.clusters.slice(0, 5).map(l => l.map(x => `${x.file}:${x.line} ${x.name}`).join(", ")).join("\n  ");
  assert.ok(r.count <= base.count, `${r.count} duplicate functions (baseline ${base.count}): use the shared helper instead of a copy (largest clusters:\n  ${top})`);
});

ok("DUP-02 every dup-ok marker is listed in the baseline (a reviewed allow-list)", () => {
  const extra = r.allowed.filter(a => !base.allowed.includes(a)), gone = base.allowed.filter(a => !r.allowed.includes(a));
  if (gone.length) console.log("  note: dup-ok markers went away; rewrite the baseline: " + gone.join("; "));
  assert.deepStrictEqual(extra, [], "new `// dup-ok:` markers need a reviewed baseline entry (node scripts/dup-metrics.js --write-baseline)");
});

ok("DUP-03 the analysis renames locals, ignores short bodies and honours dup-ok", () => {
  const srcs = {
    "js/a/x.js": "function f(a, b) { const c = a + b; return c * 2 + b; }\nconst g = (p, q) => { const c = p + q; return c * 2 + q; };\n",
    "js/b/y.js": "(() => {\n  function h(m, n) { const z = m + n; return z * 2 + n; }\n  // dup-ok: a vendored copy\n  function k(m, n) { const z = m + n; return z * 2 + n; }\n  const tiny = x => x;\n  const tiny2 = y => y;\n})();\n",
    "js/c/z.js": "function f2(a, b) { const c = a + b; return c * 3 + b; }\n",
  };
  const t = D.analyse({ srcs });
  assert.strictEqual(t.count, 2, "f, g and h are one cluster of three (k is allowed; z.js differs; tiny bodies are too short)");
  assert.deepStrictEqual(t.allowed, ["js/b/y.js:k: a vendored copy"]);
});

console.log(`dups.test.js: ${n} checks passed (${r.count} duplicates in ${r.clusters.length} clusters, ${r.allowed.length} dup-ok markers)`);
