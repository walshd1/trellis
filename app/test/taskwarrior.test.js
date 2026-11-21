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

/* ======================= report ======================= */
failures.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
