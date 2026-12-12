/* Fixed-sleep ratchet (baseline app/test/sleep-baseline.json): the number of fixed sleeps in the smoke suites
 * (app/test/*.smoke.js and the *-lib.js helpers beside them, counted by app/test/wait-lib.js sleepCount: waitForTimeout(n),
 * wait(n), X.wait(n), sleep(n), new Promise(r => setTimeout(r, n))) may only fall. A fixed sleep is either too short on a
 * busy machine (a flaky suite) or longer than needed (a slow one); wait for the state instead (wait-lib.js until / settle).
 * When the total falls, lower the baseline: node app/test/sleep-ratchet.test.js --update (it never raises it).
 * Run by scripts/run-tests.js --unit. Run: node app/test/sleep-ratchet.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { sleepCount } = require("./wait-lib.js");

const BASELINE = path.join(__dirname, "sleep-baseline.json");
const files = fs.readdirSync(__dirname).filter(f => f.endsWith(".smoke.js") || (f.endsWith("-lib.js") && f !== "wait-lib.js")).sort();
const counts = {};
for (const f of files) { const k = sleepCount(fs.readFileSync(path.join(__dirname, f), "utf8")); if (k) counts[f] = k; }
const total = Object.values(counts).reduce((a, b) => a + b, 0);
const base = JSON.parse(fs.readFileSync(BASELINE, "utf8"));

if (process.argv.includes("--update")) {
  if (total > base.total) { console.log(`sleep-ratchet: ${total} fixed sleeps is above the baseline ${base.total}; the baseline is never raised`); process.exit(1); }
  fs.writeFileSync(BASELINE, JSON.stringify(Object.assign({}, base, { total, files: counts }), null, 2) + "\n");
  console.log(`sleep-ratchet: baseline ${base.total} -> ${total}`);
  process.exit(0);
}

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

ok("SLP-01 the smoke suites hold no more fixed sleeps than the baseline", () => {
  const rose = Object.keys(counts).filter(f => counts[f] > (base.files[f] || 0)).map(f => `${f} ${base.files[f] || 0} -> ${counts[f]}`);
  assert.ok(total <= base.total, `${total} fixed sleeps in the smoke suites, baseline ${base.total}: wait for a state (app/test/wait-lib.js until / settle) instead of a fixed time. Files above their recorded count: ${rose.join("; ") || "none"}`);
});

ok("SLP-02 the count is a sum over files that sleepCount finds", () => {
  assert.ok(files.length > 50 && total > 0, "the smoke suites were found");
  assert.strictEqual(sleepCount("await p.waitForTimeout(300); await A.wait(200); await new Promise(r => setTimeout(r, 150)); await until(p, () => ok);"), 3);
});

if (total < base.total) console.log(`  note: fixed sleeps fell from ${base.total} to ${total}; lower the baseline: node app/test/sleep-ratchet.test.js --update`);
console.log(`sleep-ratchet.test.js: ${n} checks passed (${total} fixed sleeps in ${Object.keys(counts).length} files, baseline ${base.total})`);
