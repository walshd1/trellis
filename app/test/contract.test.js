/* Contract checks (docs/RESTRUCTURE-PLAN.md step 4): app/CONTRACT.md, organised by feature, keeps every name of the old
 * round-by-round contract (docs/archive/CONTRACT-ROUNDS.md), every js/ and lib/ path the contracts and docs/ name exists,
 * every script is named in its feature chapter, and every test/ path that the docs and script headers name exists. The
 * checks live in scripts/contract-check.js.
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
ok("CONTRACT-5 every test/ path in the docs and script headers exists", () => {
  assert.ok(res.tests > 1500, "found the test paths: " + res.tests);
  assert.ok(!res.errors.some(e => /test files named in the docs/.test(e)), res.errors.join("\n"));
  const ps = CC.testPathsIn("Tests: test/a.test.js, app/test/b.smoke.js, server/test/c*.test.js, deploy/test/d.test.js; node test/x.test.js; mobile/test/e.js");
  assert.deepStrictEqual(ps.map(p => p.dir + "|" + p.name), ["|a.test.js", "app/|b.smoke.js", "server/|c*.test.js", "deploy/|d.test.js"]);
  assert.ok(CC.testExists({ dir: "", name: "contract.test.js" }) && CC.testExists({ dir: "server/", name: "o-cluster*.test.js" }));
  assert.ok(!CC.testExists({ dir: "app/", name: "qc-omniproject.smoke.js" }) && !CC.testExists({ dir: "server/", name: "attachments*.test.js" }), "names that do not exist are found");
});

console.log(`contract.test.js: ${n} checks passed (${res.coverage.found} / ${res.coverage.total} names, ${res.paths} paths, ${res.tests} test paths, ${res.files} scripts)`);
