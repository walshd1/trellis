// Unit tests of scripts/retry-lib.js (the retry rule of scripts/run-tests.js). Run: node scripts/retry-lib.test.js
const assert = require("node:assert/strict");
const R = require("./retry-lib.js");
let n = 0; const t = (name, fn) => { fn(); n++; };

t("RTY-01 a suite that fails once and passes when run again is flaky, not failed; one that fails twice is failed", () => {
  const calls = []; const plan = { a: [true], b: [false, true], c: [false, false] };
  const r = R.runAll(["a", "b", "c"], (f, k) => { calls.push(f + k); return plan[f][k - 1]; }, () => true);
  assert.deepEqual(r, { failed: ["c"], flaky: ["b"] });
  assert.deepEqual(calls, ["a1", "b1", "b2", "c1", "c2"]); // a passing suite is never run twice
});

t("RTY-02 without retry (the default, and for suites retry() refuses) a first failure is final", () => {
  const calls = [];
  assert.deepEqual(R.runAll(["a", "b"], (f, k) => { calls.push(f + k); return false; }), { failed: ["a", "b"], flaky: [] });
  assert.deepEqual(R.runAll(["x.test.js", "y.smoke.js"], (f, k) => k === 2, f => f.endsWith(".smoke.js")), { failed: ["x.test.js"], flaky: ["y.smoke.js"] });
  assert.deepEqual(calls, ["a1", "b1"]);
});

t("RTY-03 the report names flaky and failed suites; a clean run writes no summary", () => {
  const clean = R.report({ failed: [], flaky: [] });
  assert.match(clean.text, /All suites passed/); assert.equal(clean.md, "");
  const fl = R.report({ failed: [], flaky: ["b.smoke.js"] });
  assert.match(fl.text, /1 flaky suite\(s\).*b\.smoke\.js/); assert.match(fl.text, /All suites passed/); assert.match(fl.md, /`b\.smoke\.js` \| flaky/);
  const bad = R.report({ failed: ["c.smoke.js"], flaky: ["b.smoke.js"] });
  assert.match(bad.text, /1 suite\(s\) failed/); assert.doesNotMatch(bad.text, /All suites passed/); assert.match(bad.md, /`c\.smoke\.js` \| failed/);
});

console.log(`retry-lib.test.js: ${n} checks passed`);
