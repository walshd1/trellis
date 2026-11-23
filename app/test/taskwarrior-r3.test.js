/* Taskwarrior round-3 fixes (docs/benchmarks/FULL-TASKWARRIOR.md "Round-3 fixes"): pure parts.
   Run: node app/test/taskwarrior-r3.test.js. Test ids TW3-xx (the browser parts: test/taskwarrior-r3.smoke.js TW3S-xx;
   the server parts: server/test/tw-r3.test.js). */
"use strict";
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js");
const { QuickAdd, Filter } = require("../js/core/parse.js");
const TwPrio = require("../lib/tw-prio.js");
const TwbLib = require("../lib/twb.js");

let pass = 0, fail = 0; const failures = [];
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; failures.push(`✗ ${name}\n    ${String(e && e.stack || e).split("\n").slice(0, 4).join("\n    ")}`); } }
const NOW = new Date(2026, 10, 16, 10, 0); // Monday 16 Nov 2026 10:00

const projects = { h: { name: "TWHome" }, g: { name: "Garden", parentId: "h" }, j: { name: "Job" } };
const T = [
  { id: "a", title: "Pay rent", projectId: "h", priority: 3, due: "2026-11-18T17:00", tags: ["weekend", "work"], status: "next" },
  { id: "b", title: "Paint fence", projectId: "g", priority: 1, tags: ["errand"], status: "next" },
  { id: "c", title: "XOR cipher notes", due: "2026-11-19", priority: 2, tags: ["weekend", "errand"], status: "next" },
  { id: "d", title: "Read book", tags: ["work"], priority: 4, status: "next" },
  { id: "e", title: "Urgent thing", projectId: "j", priority: 5, tags: [], status: "next" },
];
const byId = Object.fromEntries(T.map(t => [t.id, t]));
const run = (q, o = {}) => { const c = (o.fn || Filter.search)(q, Object.assign({ now: NOW, projects, mode: "mindwtr", tasks: byId }, o.ctx || {})); return { hit: T.filter(c.test).map(t => t.id).join(""), err: (c.errors || []).join("; ") }; };
const hits = (q, o) => { const r = run(q, o); return r.hit + (r.err ? " ERR " + r.err : ""); };

/* ======================= bug 10: priority:H is the H band ======================= */
test("TW3-01 priority:H matches High, Urgent and Do now (3-5); M and L stay exact (bug 10)", () => {
  assert.deepStrictEqual(TwPrio.band("H"), [3, 5]); assert.deepStrictEqual(TwPrio.band("M"), [2, 2]); assert.deepStrictEqual(TwPrio.band("L"), [1, 1]);
  assert.strictEqual(hits("priority:H"), "ade", "High (a), Urgent (d) and Do now (e)");
  assert.strictEqual(hits("priority:M"), "c"); assert.strictEqual(hits("priority:L"), "b");
  assert.strictEqual(hits("priority:high"), "a", "the Trellis name stays exact"); assert.strictEqual(hits("priority:urgent"), "d");
  assert.strictEqual(hits("priority.under:H"), "bc"); assert.strictEqual(hits("priority.not:H"), "bc"); assert.strictEqual(hits("priority.over:M"), "ade");
  // every level that exports as H is matched by the filter H (the same task means the same thing in both tools)
  [3, 4, 5].forEach(p => { assert.strictEqual(TwPrio.letter(p), "H"); assert.ok(Filter.compile("priority:H", { now: NOW }).test({ id: "x", title: "x", status: "next", priority: p })); });
  // a context priority:H still shows what it creates (write default 3)
  assert.ok(Filter.compile("priority:H", { now: NOW }).test({ id: "n", title: "n", status: "next", priority: TwbLib.impliedDefaults("priority:H").priority }));
});

/* ======================= row 47: = is approximate ======================= */
test("TW3-02 = on text starts with the value (any case); == stays exact (row 47)", () => {
  assert.strictEqual(hits("title = Pay"), "a"); assert.strictEqual(hits("title = pay"), "a"); assert.strictEqual(hits("title = pay rent"), "a");
  assert.strictEqual(hits("title = rent"), "", "starts with, not contains");
  assert.strictEqual(hits("title != pay"), "bcde");
  assert.strictEqual(hits("title == Pay rent"), "a"); assert.strictEqual(hits("title == pay rent"), ""); assert.strictEqual(hits("title == Pay"), "");
  assert.strictEqual(hits("title !== Pay rent"), "bcde");
});
test("TW3-03 = on dates matches the same day; == the exact time (row 47)", () => {
  assert.strictEqual(hits("dueDate = 2026-11-18"), "a", "a timed due matches its day");
  assert.strictEqual(hits("dueDate = 2026-11-18T09:00"), "a", "hour and minutes are ignored");
  assert.strictEqual(hits("dueDate != 2026-11-18"), "c", "tasks without a due date are left out, as before");
  assert.strictEqual(hits("dueDate == 2026-11-18T17:00"), "a"); assert.strictEqual(hits("dueDate == 2026-11-18"), "");
  assert.strictEqual(hits("due.is:2026-11-18"), "a");
});

/* ======================= bug 3: implicit AND, and / or in any case, dangling operators ======================= */
test("TW3-04 Taskwarrior terms joined by spaces mean AND in every dialect (bug 3)", () => {
  assert.strictEqual(hits("#weekend #errand"), "c");
  assert.strictEqual(hits("#weekend priority:H"), "a");
  assert.strictEqual(hits("#weekend priority >= 2"), "ac", "a tag next to a field comparison");
  assert.strictEqual(hits("priority >= 2 #weekend"), "ac");
  assert.strictEqual(hits("project:TWHome priority >= 2"), "a");
  assert.strictEqual(hits("priority >= 2 dueDate < 2026-11-19"), "a", "two comparisons side by side");
  assert.strictEqual(hits("title = pay rent priority >= 3"), "a", "a multi-word value ends where the next condition starts");
  assert.strictEqual(hits("#weekend & #errand"), "c");
  // a single term followed by words stays one name (Todoist ##Project with spaces), as before round 3
  const P2 = { k: { name: "Refresh the kitchen" }, s: { name: "Lights", parentId: "k" } };
  const T2 = [{ id: "x", title: "Fit LED strip", projectId: "s", status: "next" }, { id: "y", title: "Water", status: "next" }];
  assert.strictEqual(T2.filter(Filter.search("##Refresh the kitchen", { now: NOW, projects: P2, mode: "todoist" }).test).map(t => t.id).join(""), "x");
});
test("TW3-05 and / or are operators in any case in the filter dialects; a dangling operator is an error (bug 3)", () => {
  assert.strictEqual(hits("#weekend and priority:H"), "a"); assert.strictEqual(hits("#weekend AND priority:H"), "a");
  assert.strictEqual(hits("#errand or priority:H"), "abcde".split("").filter(x => ["a", "b", "c", "d", "e"].includes(x) && (byId[x].tags.includes("errand") || byId[x].priority >= 3)).join(""));
  assert.strictEqual(hits("priority = 1 or priority = 2"), "bc"); assert.strictEqual(hits("priority = 1 and title = Paint"), "b");
  assert.strictEqual(hits("priority = 1 OR priority = 2"), "bc");
  for (const q of ["#weekend and", "and #weekend", "#weekend or", "#weekend xor", "xor #weekend", "#weekend & ", "#weekend | ", "priority = 1 or", "priority = 1 and", "#weekend and or #errand"]) assert.ok(/ERR/.test(hits(q)), "dangling operator is an error: " + q + " -> " + hits(q));
  assert.strictEqual(hits("title = salt and pepper"), "", "and inside a value stays a word when no condition follows");
  for (const q of ["title = do not disturb", "title = buy milk in store", "title = i like it", "title = pay rent or not"]) assert.ok(!/ERR/.test(hits(q)), "a value with not / in / like / or stays one value: " + q + " -> " + hits(q));
  assert.strictEqual(hits("title = pay rent or title = paint"), "ab", "or between two conditions");
});

/* ======================= bug 4: xor only as an operator in a filter ======================= */
test("TW3-06 a plain word search with the word xor stays a text search (bug 4)", () => {
  assert.strictEqual(hits("cipher xor"), "c"); assert.strictEqual(hits("xor cipher"), "c"); assert.strictEqual(hits("xor"), "c");
  assert.strictEqual(hits("cipher and notes"), "", "and is a word in a plain search (the phrase 'cipher and notes')");
  assert.strictEqual(hits("#weekend xor #errand"), "ab", "between two filter terms xor is an operator");
  assert.strictEqual(hits("\"cipher xor\""), "", "a quoted phrase is text");
});

/* ======================= the +tag gap ======================= */
test("TW3-07 +name is a tag; in the Mindwtr / SP modes it also matches a project of that name (CONTRACT)", () => {
  assert.strictEqual(hits("+work"), "ad", "no project 'work': the tag");
  assert.strictEqual(hits("+work priority:H"), "ad"); assert.strictEqual(hits("+work project:TWHome"), "a"); assert.strictEqual(hits("project:TWHome +work"), "a");
  assert.strictEqual(hits("+work -BLOCKED"), "ad"); assert.strictEqual(hits("+weekend +READY"), "ac");
  assert.strictEqual(hits("+job"), "e", "an existing +project search keeps working in Mindwtr mode");
  assert.strictEqual(hits("+job", { ctx: { mode: "trellis" } }), "", "in Trellis mode + is a tag only");
  assert.strictEqual(hits("+work", { ctx: { mode: "trellis" } }), "ad");
  assert.strictEqual(hits("+work", { fn: Filter.compile }), "ad");
});

/* ======================= bug 8: virtual-tag names in quick add ======================= */
test("TW3-08 #OVERDUE and +OVERDUE are refused with a warning in every quick-add mode (bug 8)", () => {
  for (const mode of ["mindwtr", "trellis", "todoist", "superprod", "ticktick", "things"]) {
    for (const src of ["Paint #OVERDUE", "Paint +OVERDUE"]) {
      const r = QuickAdd.parse(src, { now: NOW, settings: { quickAddMode: mode }, mode, projects: [], contexts: [], tags: [] });
      const w = (r.warnings || []).join(" ");
      assert.ok(/OVERDUE is a virtual tag/.test(w), `${mode} ${src}: warning (${JSON.stringify(r.warnings)})`);
      assert.ok(!(r.tags || []).some(x => /overdue/i.test(x)), `${mode} ${src}: no tag`);
      assert.ok(!r.newProjectName && !r.projectId, `${mode} ${src}: no project ${JSON.stringify({ p: r.projectId, np: r.newProjectName })}`);
      assert.strictEqual(r.title, "Paint", `${mode} ${src}: title`);
    }
  }
  const ok = QuickAdd.parse("Paint #Overdue", { now: NOW, mode: "mindwtr", projects: [], contexts: [], tags: [] });
  assert.ok(!(ok.warnings || []).length, "a name in another case is an ordinary tag");
});

/* ======================= report ======================= */
failures.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
