/* Taskwarrior gap wave A (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-1 fixes"): pure parts.
   Run: node app/test/taskwarrior.test.js. Test ids TWA-xx. */
"use strict";
const assert = require("node:assert");
global.Recur = require("../js/recur.js");
const { QuickAdd, Filter } = require("../js/parse.js");
const Engine = require("../js/engine.js");

let pass = 0, fail = 0; const failures = [];
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; failures.push(`✗ ${name}\n    ${String(e && e.stack || e).split("\n").slice(0, 4).join("\n    ")}`); } }
const NOW = new Date(2026, 10, 16, 10, 0); // Monday 16 Nov 2026 10:00

/* ---------- bug 1: NOT x ---------- */
{
  const T = [{ id: "a", title: "foo bar", tags: ["weekend"], projectId: "h", status: "next" }, { id: "b", title: "dog chow", tags: ["errand"], projectId: "g", status: "next" }, { id: "c", title: "Pay rent", status: "next" }];
  const ctx = { now: NOW, projects: { h: { name: "TWHome" }, g: { name: "Garden", parentId: "h" } } };
  const hits = (q, fn) => T.filter((fn || Filter.search)(q, ctx).test).map(t => t.id).join("");
  test("TWA-01 NOT #tag / NOT project:X / NOT word behave like -term (search and saved filters)", () => {
    for (const fn of [Filter.search, Filter.compile]) {
      assert.strictEqual(hits("NOT #weekend", fn), hits("-#weekend", fn));
      assert.strictEqual(hits("NOT #weekend", fn), "bc");
      assert.strictEqual(hits("NOT project:TWHome", fn), "c");
      assert.strictEqual(hits("NOT foo", fn), "bc");
    }
  });
  test("TWA-02 NOT next to trellis operators becomes !, Vikunja 'not in' and quoted NOT are untouched", () => {
    assert.strictEqual(Filter.normalizeNot("NOT foo & dog"), "!foo & dog");
    assert.strictEqual(Filter.normalizeNot("priority not in 3, 4"), "priority not in 3, 4");
    assert.strictEqual(Filter.normalizeNot('"NOT x"'), '"NOT x"');
    assert.strictEqual(hits("NOT foo & dog"), "b");
  });
}

/* ---------- bug 3: numeric slash dates follow the Date format setting, then the locale ---------- */
test("TWA-03 11/19/2026 parses month-first with Date format mdy; 12/1/2026 follows the setting; the only valid reading wins", () => {
  const pd = (s, set) => QuickAdd.parseDate(s, NOW, Object.assign({ weekStart: 1 }, set));
  assert.strictEqual(pd("11/19/2026", { dateFormat: "mdy" }), "2026-11-19");
  assert.strictEqual(pd("12/1/2026", { dateFormat: "mdy" }), "2026-12-01");
  assert.strictEqual(pd("12/1/2026", { dateFormat: "dmy" }), "2026-01-12");
  assert.strictEqual(pd("12/1/2026", { dateFormat: "dmon" }), "2026-01-12");
  assert.strictEqual(pd("11/19/2026", { dateFormat: "dmy" }), "2026-11-19"); // only the month-first reading is a date
  assert.strictEqual(pd("19/11/2026", { dateFormat: "mdy" }), "2026-11-19");
  const r = QuickAdd.parse("Pay bill 11/19/2026", { mode: "trellis", now: NOW, settings: { dateFormat: "mdy" } });
  assert.strictEqual(r.title, "Pay bill"); assert.strictEqual(r.due, "2026-11-19");
});
test("TWA-04 without a Date format, the locale decides (en-US month-first, en-GB / de day-first)", () => {
  const q = (s, locale) => QuickAdd.parse("Thing " + s, { mode: "trellis", now: NOW, locale, settings: {} }).due;
  assert.strictEqual(q("12/1/2026", "en-US"), "2026-12-01");
  assert.strictEqual(q("12/1/2026", "en-GB"), "2026-01-12");
  assert.strictEqual(q("12/1/2026", "de-DE"), "2026-01-12");
});

/* ======================= report ======================= */
failures.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
