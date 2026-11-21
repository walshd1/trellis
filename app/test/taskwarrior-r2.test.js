/* Taskwarrior round-2 follow-up (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-2 fixes"): pure parts.
   Run: node app/test/taskwarrior-r2.test.js. Test ids TW2-xx (the browser parts: test/taskwarrior-r2.smoke.js TW2S-xx). */
"use strict";
const assert = require("node:assert");
global.Recur = require("../js/recur.js");
const { QuickAdd, Filter } = require("../js/parse.js");
const TWA = require("../js/taskwarrior-a.js");
const TwbLib = require("../lib/twb.js");
const TwPrio = require("../lib/tw-prio.js");

let pass = 0, fail = 0; const failures = [];
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; failures.push(`✗ ${name}\n    ${String(e && e.stack || e).split("\n").slice(0, 4).join("\n    ")}`); } }
const NOW = new Date(2026, 10, 16, 10, 0); // Monday 16 Nov 2026 10:00

/* ======================= bug 2: one priority table ======================= */
test("TW2-01 the shared table: H/M/L import as 3/2/1, Trellis levels export as H (3, 4, 5) / M / L / none", () => {
  assert.deepStrictEqual({ ...TwPrio.LEVEL }, { H: 3, M: 2, L: 1 });
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map(TwPrio.letter), [null, "L", "M", "H", "H", "H"]);
  assert.deepStrictEqual(TwPrio.band("h"), [3, 3]); assert.strictEqual(TwPrio.band("constructor"), null); assert.strictEqual(TwPrio.band("x"), null);
});
test("TW2-02 importer, exporter, filter priority:H and context write defaults agree on H/M/L (bug 2)", () => {
  const recs = ["H", "M", "L"].map((p, i) => ({ uuid: "0000000" + i + "-0000-4000-8000-000000000000", description: "T" + p, priority: p, status: "pending", entry: "20261101T000000Z" }));
  const plan = TWA.toPlan(recs, {});
  const lv = {}; plan.tasks.forEach(t => { lv[t.title.slice(1)] = t.priority; });
  ["H", "M", "L"].forEach(p => {
    assert.strictEqual(lv[p], TwPrio.LEVEL[p], "import " + p);
    assert.strictEqual(TwbLib.impliedDefaults("priority:" + p).priority, lv[p], "context write default " + p);
    const task = { id: "x", title: "x", status: "next", priority: lv[p] };
    assert.ok(Filter.compile("priority:" + p, { now: NOW }).test(task), "filter priority:" + p);
    const out = TWA.toExport([Object.assign({ createdAt: Date.parse("2026-11-01") }, task)], {});
    assert.strictEqual(out[0].priority, p, "export " + p);
  });
});

/* ======================= bug 3: a context's write defaults satisfy its own read filter ======================= */
test("TW2-03 every implied write default round-trips through the context's read filter (bug 3)", () => {
  const projects = { pj: { name: "Job" } };
  const filters = ["priority:H", "priority:M", "priority:L", "priority:high", "priority:urgent", "+work", "project:Job", "project:Job +work priority:H", "@phone", "project:Job +work @phone priority:L", "pri:M"];
  filters.forEach(q => {
    const d = TwbLib.impliedDefaults(q);
    const t = { id: "n", title: "New task", status: "next", tags: d.tags, contexts: d.contexts, priority: d.priority || 0 };
    if (d.project) t.projectId = Object.keys(projects).find(id => projects[id].name === d.project);
    // the context page reads +tag as a tag (js/tw-context.js testerFor), in the Mindwtr sigils
    const read = q.replace(/(^|[\s(])\+([\p{L}\p{N}_./-]+)/gu, "$1#$2");
    assert.ok(Filter.compile(read, { now: NOW, projects, mode: "mindwtr" }).test(t), `${q}: a task with ${JSON.stringify(d)} must match`);
  });
});

/* ======================= report ======================= */
failures.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
