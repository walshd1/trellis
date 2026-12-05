/* Contract checks (docs/RESTRUCTURE-PLAN.md step 4): app/CONTRACT.md, organised by feature, keeps every name of the old
 * round-by-round contract (docs/archive/CONTRACT-ROUNDS.md), every js/ and lib/ path the contracts and docs/ name exists,
 * and every script is named in its feature chapter. The checks live in scripts/contract-check.js.
 * Run: node app/test/contract.test.js */
"use strict";
const assert = require("node:assert");
const CC = require("../../scripts/contract-check.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const res = CC.check();

ok("CONTRACT-1 every name of the old contract is in the new one", () => {
  assert.ok(res.coverage.total > 2500, "found the old contract's names: " + res.coverage.total);
  assert.strictEqual(res.coverage.found, res.coverage.total, res.errors.join("\n"));
});
ok("CONTRACT-2 every js/ and lib/ path in the contracts and docs/ exists", () => {
  assert.ok(res.paths > 500, "found the paths: " + res.paths);
  assert.ok(!res.errors.some(e => /paths in the docs/.test(e)), res.errors.join("\n"));
});
ok("CONTRACT-3 every script is named in app/CONTRACT.md", () => {
  assert.ok(!res.errors.some(e => /not named in app\/CONTRACT.md/.test(e)), res.errors.join("\n"));
});
ok("CONTRACT-4 the extractors find known names and paths", () => {
  const names = CC.namesIn("Uses `Store.put` and ACT[\"w9p-pdf\"], key trellis-tasks-v1, route /v1/delta.\n```\nsettings.zk: {on}\n```");
  for (const k of ["Store.put", "w9p-pdf", "trellis-tasks-v1", "/v1/delta", "settings.zk"]) assert.ok(names.has(k), k);
  assert.deepStrictEqual(CC.pathsIn("see js/core/core.js and app/lib/hlc.js, not server/lib/x.js").map(p => p.path), ["js/core/core.js", "lib/hlc.js"]);
});

console.log(`contract.test.js: ${n} checks passed (${res.coverage.found} / ${res.coverage.total} names, ${res.paths} paths, ${res.files} scripts)`);
