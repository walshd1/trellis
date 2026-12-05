/* Wave G (round-11 audit fixes, package g-tasks): pure parts of the filter, quick-add and import fixes.
   Ids GT-xx: GT-01 Taskwarrior status:deleted / +DELETED · GT-02 project.isnt = not project.is · GT-03 dotted project paths ·
   GT-04 MS To Do "include tasks without a value" for time · GT-05 Todoist "created: today" · GT-06 Todoist CSV indent = sub-task ·
   GT-07 CSV skip rows re-detects the delimiter.
   Run: node app/test/g-tasks.test.js */
"use strict";
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js");
const { QuickAdd, Filter } = require("../js/core/parse.js");

let pass = 0, fail = 0; const failures = [];
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; failures.push(`✗ ${name}\n    ${String(e && e.stack || e).split("\n").slice(0, 4).join("\n    ")}`); } }
const NOW = new Date(2026, 10, 16, 10, 0); // Monday 16 Nov 2026 10:00
const P = { h: { name: "TWHome" }, g: { name: "Garden", parentId: "h" }, o: { name: "Garden" } };
const T = [
  { id: "a", title: "Water roses", projectId: "g", status: "next", createdAt: NOW.getTime() - 3600e3 },
  { id: "b", title: "Fix roof", projectId: "h", status: "next", estimate: 30, createdAt: NOW.getTime() - 3 * 86400e3 },
  { id: "c", title: "Pay rent", status: "next", estimate: 10, createdAt: NOW.getTime() - 3 * 86400e3 },
  { id: "d", title: "Old idea", status: "next", deletedAt: 5 },
  { id: "e", title: "Done and trashed", status: "done", deletedAt: 6 },
  { id: "f", title: "Other garden", projectId: "o", status: "next" },
];
const hits = (q, o) => { const c = (o && o.fn || Filter.search)(q, Object.assign({ now: NOW, projects: P }, o)); assert.deepStrictEqual(c.errors, [], q + ": " + c.errors.join("; ")); return T.filter(c.test).map(t => t.id).join(""); };

test("GT-01 status:deleted and +DELETED find trashed tasks (and only those); other statuses leave them out", () => {
  assert.strictEqual(hits("status:deleted"), "de");
  assert.strictEqual(hits("+DELETED"), "de");
  assert.strictEqual(hits("status.is:deleted"), "de");
  assert.strictEqual(hits("+DELETED old"), "d");
  assert.ok(Filter.search("status:deleted", { now: NOW }).wantsDeleted);
  assert.ok(!Filter.search("status:next", { now: NOW }).wantsDeleted);
  assert.strictEqual(hits("status:next"), "abcf");
  assert.ok(Filter.virtualTags.includes("DELETED"));
});
test("GT-02 project.isnt is the exact negation of project.is (sub-projects kept); project.not still drops them", () => {
  assert.strictEqual(hits("project.is:TWHome"), "b");
  assert.strictEqual(hits("project.isnt:TWHome"), "acf");
  assert.strictEqual(hits("project.not:TWHome"), "cf");
});
test("GT-03 project:TWHome.Garden matches the sub-project (not another Garden), with children; unknown paths match nothing", () => {
  const P2 = Object.assign({}, P, { k: { name: "Beds", parentId: "g" } });
  const T2 = T.concat([{ id: "k", title: "Beds", projectId: "k", status: "next" }]);
  const q = s => { const c = Filter.search(s, { now: NOW, projects: P2 }); return T2.filter(c.test).map(t => t.id).join(""); };
  assert.strictEqual(q("project:TWHome.Garden"), "ak");
  assert.strictEqual(q("project:twhome.garden.beds"), "k");
  assert.strictEqual(q("project:TWHome.Garden status:next"), "ak");
  assert.strictEqual(q("project:Garden"), "afk"); // a bare name still takes every project of that name
  assert.strictEqual(q("project.is:TWHome.Garden"), "a");
  assert.strictEqual(q("project.not:TWHome.Garden"), "bcf");
  assert.ok(Filter.search("project:TWHome.Nope", { now: NOW, projects: P2 }).errors.some(e => /Unknown project/.test(e)));
});
test("GT-04 time<=15 with 'Include tasks that don't have a value set' keeps tasks without an estimate", () => {
  const ids = inc => T.filter(Filter.compile("time<=15", { now: NOW, projects: P, includeNulls: inc }).test).map(t => t.id).join("");
  assert.strictEqual(ids(false), "c");
  assert.strictEqual(ids(true), "acf");
});
test("GT-05 Todoist 'created: today' (space after the colon) reads like created:today; a bare due: keeps its meaning", () => {
  for (const mode of ["todoist", "trellis"]) {
    assert.strictEqual(hits("created: today", { mode }), hits("created:today", { mode }));
    assert.strictEqual(hits("created: today", { mode }), "a");
  }
  assert.strictEqual(hits("created: <=today"), hits("created:<=today"));
  assert.deepStrictEqual(Filter.validate("due: today", { now: NOW }), []);
  assert.deepStrictEqual(Filter.validate("created:   yesterday", { now: NOW }), []);
});

/* ======================= report ======================= */
failures.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
