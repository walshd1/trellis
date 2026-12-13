// Unit tests of scripts/retry-lib.js (the retry rule of scripts/run-tests.js and the known-flaky list). Run: node scripts/retry-lib.test.js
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

t("RTY-04 runRepeated runs every suite N times with no retry and records which runs failed", () => {
  const calls = []; const plan = { a: [true, true, true], b: [true, false, true], c: [false, false, false] };
  const seen = [];
  const r = R.runRepeated(["a", "b", "c"], (f, k) => { calls.push(f + k); return plan[f][k - 1]; }, 3, (f, k, ok) => seen.push(f + k + (ok ? "+" : "-")));
  assert.deepEqual(r, [{ f: "a", runs: 3, fails: [] }, { f: "b", runs: 3, fails: [2] }, { f: "c", runs: 3, fails: [1, 2, 3] }]);
  assert.deepEqual(calls, ["a1", "a2", "a3", "b1", "b2", "b3", "c1", "c2", "c3"]); // a pass or a failure never cuts the repetitions short
  assert.equal(seen.join(" "), "a1+ a2+ a3+ b1+ b2- b3+ c1- c2- c3-");
  assert.deepEqual(R.runRepeated(["a"], () => true, "x"), [{ f: "a", runs: 1, fails: [] }]); // a bad count runs once
});

t("RTY-05 repeatReport: each suite that failed in any run, likeliest first; a clean run writes no summary", () => {
  const clean = R.repeatReport([{ f: "a", runs: 5, fails: [] }]);
  assert.match(clean.text, /1 suite\(s\), 5 run\(s\)/); assert.match(clean.text, /No suite failed in any run/); assert.equal(clean.md, ""); assert.deepEqual(clean.failed, []);
  const bad = R.repeatReport([{ f: "a.smoke.js", runs: 5, fails: [] }, { f: "b.smoke.js", runs: 5, fails: [4] }, { f: "c.smoke.js", runs: 5, fails: [1, 2, 3, 4, 5] }], 3);
  assert.match(bad.text, /with 3 busy worker\(s\)/);
  assert.match(bad.text, /FAILED {2}c\.smoke\.js {2}failed 5 of 5[\s\S]*FLAKY {3}b\.smoke\.js {2}failed 1 of 5 \(run 4\)/);
  assert.match(bad.text, /2 suite\(s\) failed in at least one run/); assert.doesNotMatch(bad.text, /a\.smoke\.js/);
  assert.match(bad.md, /`b\.smoke\.js` \| 1 of 5/); assert.deepEqual(bad.failed, ["c.smoke.js", "b.smoke.js"]);
});

t("RTY-06 startStress starts W busy processes and stop() kills each once; 0 starts none", () => {
  const kids = []; const spawn = (cmd, args) => { const k = { cmd, args, killed: 0, kill() { this.killed++; } }; kids.push(k); return k; };
  const stop = R.startStress(3, spawn);
  assert.equal(stop.count, 3); assert.equal(kids.length, 3);
  assert.ok(kids.every(k => k.cmd === process.execPath && /for\(;;\)/.test(k.args.join(" "))), "each spins a CPU core in a Node process");
  stop(); stop();
  assert.ok(kids.every(k => k.killed === 1), "stop() kills each once, a second call does nothing");
  assert.equal(R.startStress(0, spawn).count, 0); assert.equal(kids.length, 3);
});

t("RTY-07 run-tests.js documents and wires --repeat, --stress and --sleeps", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "run-tests.js"), "utf8");
  for (const opt of ["--repeat=N", "--stress[=W]", "--sleeps"]) assert.ok(src.includes(opt), opt + " in the usage lines");
  assert.match(src, /runRepeated\(files/); assert.match(src, /startStress\(stressN\)/); assert.match(src, /sleepCount/);
});

t("RTY-08 the known-flaky list: each flaky suite is named as on it or not; more flaky suites than the cap fail the run; checkKnown finds expired, far, unknown, unexplained and doubled entries", () => {
  const list = R.loadKnown("k.json", () => JSON.stringify({ cap: 1, entries: [{ suite: "a.smoke.js", until: "2026-12-20", why: "a timing race" }] }));
  const one = R.report({ failed: [], flaky: ["a.smoke.js"] }, list);
  assert.equal(one.overCap, false); assert.match(one.text, /a\.smoke\.js \(known flaky until 2026-12-20\)/); assert.match(one.text, /All suites passed/);
  const two = R.report({ failed: [], flaky: ["a.smoke.js", "b.smoke.js"] }, list);
  assert.equal(two.overCap, true); assert.match(two.text, /b\.smoke\.js \(not on the known-flaky list\)/); assert.match(two.text, /cap of 1/);
  assert.doesNotMatch(two.text, /All suites passed/); assert.match(two.md, /not on the known-flaky list/);
  assert.equal(R.report({ failed: [], flaky: ["a", "b", "c", "d"] }).overCap, false, "without a list there is no cap");
  const missing = R.loadKnown("none.json", () => { throw Object.assign(new Error("gone"), { code: "ENOENT" }); });
  assert.equal(missing.cap, 3); assert.deepEqual(missing.entries, []);
  assert.throws(() => R.loadKnown("bad.json", () => "{"), "a list that does not parse is an error, never an empty list");
  const L = { entries: [
    { suite: "ok.smoke.js", until: "2027-01-10", why: "fine" },
    { suite: "old.smoke.js", until: "2026-12-12", why: "w" },
    { suite: "far.smoke.js", until: "2027-04-01", why: "w" },
    { suite: "gone.smoke.js", until: "2027-01-01", why: "w" },
    { suite: "nowhy.smoke.js", until: "2027-01-01", why: " " },
    { suite: "nodate.smoke.js", why: "w" },
    { suite: "ok.smoke.js", until: "2027-01-10", why: "fine" },
    { suite: "../x.js", until: "2027-01-01", why: "w" },
  ] };
  const p = R.checkKnown(L, "2026-12-13", f => f !== "gone.smoke.js").join("\n");
  for (const re of [/old\.smoke\.js expired on 2026-12-12/, /far\.smoke\.js expires on 2027-04-01, more than 90 days/, /gone\.smoke\.js is listed but no such suite/, /nowhy\.smoke\.js has no reason/, /nodate\.smoke\.js has no expiry/, /ok\.smoke\.js is listed twice/, /without a suite file name/]) assert.match(p, re);
  assert.doesNotMatch(p, /ok\.smoke\.js (expired|expires|has)/, "a good entry has no problem");
  assert.deepEqual(R.checkKnown({ entries: [{ suite: "x.smoke.js", until: "2026-12-13", why: "w" }] }, "2026-12-13"), [], "the last day still counts");
});

t("RTY-09 the checked-in known-flaky list (app/test/known-flaky.json) is valid today: no entry expired, none more than 90 days ahead, each suite exists and has a reason", () => {
  const fs = require("node:fs"), path = require("node:path"), dir = path.join(__dirname, "..", "app", "test");
  const list = R.loadKnown(path.join(dir, "known-flaky.json"));
  assert.ok(fs.existsSync(path.join(dir, "known-flaky.json")), "the list is checked in");
  assert.ok(list.cap <= 5, "the cap stays small");
  assert.deepEqual(R.checkKnown(list, new Date().toISOString().slice(0, 10), f => fs.existsSync(path.join(dir, f))), []);
  const rt = fs.readFileSync(path.join(__dirname, "run-tests.js"), "utf8");
  assert.match(rt, /loadKnown\(join\(dir, "known-flaky\.json"\)\)/); assert.match(rt, /res\.failed\.length \|\| overCap/);
});

console.log(`retry-lib.test.js: ${n} checks passed`);
