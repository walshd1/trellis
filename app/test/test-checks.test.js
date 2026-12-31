/* Checks that can never fail: a guard over every test file (app/test, server/test, deploy/test, scripts). A check that ends in
 * "|| true", asks for a length of at least 0, or records a skip as a pass looks green whatever the app does; nine of
 * the first kind were found on 2026-12-31, four of them hiding a wrong expectation. A check whose prerequisite is
 * missing calls skip() (skip-lib.js), which prints SKIP and fails where CI has every prerequisite.
 * ids TCK-01 to TCK-03. Node only. Run: node app/test/test-checks.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const CHECK = /\b(?:ok|check|same|eq|assert(?:\.\w+)?)\(/;
/** Rule id → does this source line break it? */
const RULES = {
  "TCK-01 no check ends in || true": l => CHECK.test(l) && /\|\|\s*true\s*[),]/.test(l),
  "TCK-02 no check asks for a length of 0 or more": l => CHECK.test(l) && /\.(?:length|size)\s*>=\s*0\b/.test(l),
  "TCK-03 no skip is recorded as a pass": l => /\bok\(true,\s*["'`][^"'`]*\bskip(?:ped)?\b/i.test(l) || /\bok\(true,\s*["'`][^"'`]*\bnot (?:loaded|checked|available)\b/i.test(l),
};
const lines = [];
for (const d of ["app/test", "server/test", "deploy/test", "scripts"]) for (const f of fs.readdirSync(path.join(ROOT, d))) {
  if (/\.(test|smoke)\.js$/.test(f) && f !== path.basename(__filename)) fs.readFileSync(path.join(ROOT, d, f), "utf8").split("\n").forEach((l, i) => lines.push([`${d}/${f}:${i + 1}`, l]));
}
assert.ok(lines.length > 50000, "the test files were read: " + lines.length + " lines");
// the rules see what they are meant to see
const bad = ['ok(a === b || true, "x");', "assert.ok(xs.length >= 0);", 'ok(true, "module not loaded: skipped");'], good = ['ok(a || b, "x");', "assert.ok(xs.length >= 1);", 'ok(true, "signed in again");'];
Object.entries(RULES).forEach(([id, broken], i) => {
  assert.ok(broken(bad[i]), id + ": finds " + bad[i]); good.forEach(l => assert.ok(!broken(l), id + ": leaves " + l));
  assert.deepStrictEqual(lines.filter(([, l]) => broken(l)).map(([at, l]) => at + " " + l.trim().slice(0, 140)), [], id);
  console.log("  ok - " + id);
});
console.log(`test-checks.test.js: 3 rules hold over ${lines.length} lines`);
