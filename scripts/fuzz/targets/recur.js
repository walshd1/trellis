/* Fuzz target "recur": js/core/recur.js — fromRRule / toRRule, fromSimple, describe and next / skip / occurrences on tasks
 * whose recurrence and dates are mutated (repeat rules come from imports, CalDAV and sync, so any shape can arrive).
 * Inputs {rrule, simple, task}; corpus: the RRULEs and phrases of test/recur.test.js on a few dated and undated tasks.
 * Properties: no exception or hang; fromRRule gives null or a rule whose toRRule reads back to the same rule; dates out of
 * next / skip / occurrences are real dates (at most max occurrences); describe gives a string.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const Recur = require("../../../app/js/core/recur.js");
const H = require("../lib/harvest.js");
const { assert, validWhen } = require("../lib/check.js");
const { NOW } = require("../lib/formats.js");

const TASKS = [{ due: "2026-11-15" }, { start: "2026-11-10T09:30", due: "2026-11-15T17:00" }, {}, { reviewAt: "2026-01-31" }, { due: "2024-02-29", end: "2024-03-01" }];
/** The RRULE strings and simple phrases of the unit test, each on one of the sample tasks. */
function corpus() {
  const src = fs.readFileSync(path.join(H.TEST, "recur.test.js"), "utf8");
  const rr = [...src.matchAll(/fromRRule\("([^"]*)"\)/g)].map(m => m[1]), simple = [...src.matchAll(/fromSimple\("([^"]*)"\)/g)].map(m => m[1]);
  const n = Math.max(rr.length, simple.length), out = [];
  for (let i = 0; i < n; i++) {
    const rrule = rr[i % rr.length], phrase = simple[i % (simple.length || 1)] || "daily";
    out.push({ rrule, simple: phrase, task: Object.assign({ recurrence: Recur.fromRRule(rrule) || Recur.fromSimple(phrase) }, TASKS[i % TASKS.length]) });
  }
  return out;
}
/** Dates out of next / skip: real dates or null. */
function checkNext(n, what) {
  if (n == null) return;
  assert(typeof n === "object", what + " gives an object");
  for (const f of ["start", "due", "end", "reviewAt"]) if (n[f] != null) assert(typeof n[f] === "string" && validWhen(n[f]), `${what} ${f} is a date: ${JSON.stringify(n[f])}`);
}

module.exports = {
  ci: 1500,
  corpus,
  run(x) {
    const r = Recur.fromRRule(x && x.rrule);
    if (r) {
      const back = Recur.toRRule(r);
      if (r.freq !== "hour") { assert(typeof back === "string", "toRRule writes a rule fromRRule read"); assert(JSON.stringify(Recur.fromRRule(back)) === JSON.stringify(r), `toRRule round trip: ${x.rrule} → ${back}`); }
      assert(typeof Recur.describe(r) === "string", "describe gives a string");
    }
    const s = Recur.fromSimple(x && x.simple);
    if (s) { assert(typeof Recur.describe(s) === "string", "describe gives a string"); const b = Recur.toRRule(s); if (b) assert(Recur.fromRRule(b) != null, "toRRule of a simple rule reads back: " + b); }
    const task = x && x.task;
    if (task && typeof task === "object") {
      checkNext(Recur.next(task, { now: NOW }), "next");
      for (const strategy of ["fluid", "defer", "exact"]) if (task.recurrence && typeof task.recurrence === "object") checkNext(Recur.next(Object.assign({}, task, { recurrence: Object.assign({}, task.recurrence, { strategy }) }), { now: NOW, completedAt: NOW }), "next " + strategy);
      checkNext(Recur.skip(task, { now: NOW }), "skip");
      const occ = Recur.occurrences(task, "2026-01-01", "2027-12-31", 30);
      assert(Array.isArray(occ) && occ.length <= 30, "occurrences gives at most max dates");
      for (const d of occ) assert(typeof d === "string" && validWhen(d), "an occurrence is a date: " + JSON.stringify(d));
      if (task.recurrence) assert(typeof Recur.describe(task.recurrence) === "string", "describe gives a string");
    }
  },
};
