/* Taskwarrior round-2 follow-up (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-2 fixes"): pure parts.
   Run: node app/test/taskwarrior-r2.test.js. Test ids TW2-xx (the browser parts: test/taskwarrior-r2.smoke.js TW2S-xx). */
"use strict";
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js");
const { QuickAdd, Filter } = require("../js/core/parse.js");
const TWA = require("../js/taskwarrior/taskwarrior.js");
const TwbLib = require("../lib/twb.js");
const TwPrio = require("../lib/tw-prio.js");

let pass = 0, fail = 0; const failures = [];
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; failures.push(`✗ ${name}\n    ${String(e && e.stack || e).split("\n").slice(0, 4).join("\n    ")}`); } }
const NOW = new Date(2026, 10, 16, 10, 0); // Monday 16 Nov 2026 10:00

/* ======================= bug 2: one priority table ======================= */
test("TW2-01 the shared table: H/M/L import as 3/2/1, Trellis levels export as H (3, 4, 5) / M / L / none", () => {
  assert.deepStrictEqual({ ...TwPrio.LEVEL }, { H: 3, M: 2, L: 1 });
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map(TwPrio.letter), [null, "L", "M", "H", "H", "H"]);
  assert.deepStrictEqual(TwPrio.band("h"), [3, 5], "round-3 bug 10: priority:H is the H band (High, Urgent, Do now), as export and urgency"); assert.deepStrictEqual(TwPrio.band("high"), [3, 3]); assert.deepStrictEqual(TwPrio.band("m"), [2, 2]); assert.strictEqual(TwPrio.band("constructor"), null); assert.strictEqual(TwPrio.band("x"), null);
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
    // the context page compiles its filter as the search box does (round 3: +tag needs no rewrite), in every quick-add mode
    for (const mode of ["mindwtr", "trellis", "todoist"]) assert.ok(Filter.search(q, { now: NOW, projects, mode }).test(t), `${q} (${mode}): a task with ${JSON.stringify(d)} must match`);
  });
});

/* ======================= bug 4 and the filter-language edges ======================= */
{
  const projects = { h: { name: "TWHome" }, g: { name: "Garden", parentId: "h" } };
  const T = [
    { id: "a", title: "foo bar baz", projectId: "h", priority: 3, due: "2026-11-18", tags: ["weekend"], status: "next", relations: [{ kind: "blocked", taskId: "b" }] },
    { id: "b", title: "dog food", projectId: "g", priority: 1, tags: ["errand"], status: "next", relations: [{ kind: "blocking", taskId: "a" }] },
    { id: "c", title: "Pay rent", due: "2026-11-10", priority: 4, status: "next", tags: [] },
    { id: "d", title: "Read book", tags: [], status: "next", recurrence: { freq: "week", interval: 1 } },
  ];
  const byId = Object.fromEntries(T.map(t => [t.id, t]));
  const hits = (q, fn) => { const c = (fn || Filter.search)(q, { now: NOW, projects, mode: "mindwtr", tasks: byId }); return T.filter(c.test).map(t => t.id).join("") + (c.errors.length ? " ERR " + c.errors[0] : ""); };
  test("TW2-04 NOT +VIRTUAL negates the virtual tag; NOT +tag negates the tag (bug 4)", () => {
    for (const fn of [Filter.search, Filter.compile]) {
      assert.strictEqual(hits("NOT +OVERDUE", fn), "abd"); assert.strictEqual(hits("NOT +BLOCKED", fn), "bcd"); assert.strictEqual(hits("NOT +weekend", fn), "bcd");
      assert.strictEqual(hits("NOT +OVERDUE", fn), hits("-OVERDUE", fn));
    }
    assert.strictEqual(Filter.normalizeNot("NOT +OVERDUE"), "-OVERDUE"); assert.strictEqual(Filter.normalizeNot("NOT +work"), "-#work");
  });
  test("TW2-05 ! and NOT before a condition or a group in the field dialect (rows 44, 45)", () => {
    assert.strictEqual(hits("priority >= 3 && NOT project = TWHome"), "c");
    assert.strictEqual(hits("!(project = TWHome)"), "cd");
    assert.strictEqual(hits("NOT (project = Garden || priority = 4)"), "ad");
    assert.strictEqual(hits("priority not in 1, 3"), "cd", "'not in' keeps its meaning");
    assert.ok(/ERR/.test(hits("priority >= 3 && NOT")), "a dangling NOT is an error");
  });
  test("TW2-06 xor in every dialect, at the level of or (row 46)", () => {
    assert.strictEqual(hits("#weekend xor #errand"), "ab");
    assert.strictEqual(hits("#weekend XOR +OVERDUE"), "ac");
    assert.strictEqual(hits("priority >= 3 xor project = TWHome"), "bc");
    assert.strictEqual(hits("project:TWHome xor #errand"), "a");
    assert.strictEqual(hits("#weekend xor #errand", Filter.compile), "ab");
    assert.strictEqual(hits('"foo xor bar"'), "", "a quoted xor is text");
  });
  test("TW2-07 = is the approximate match, == exact, !== its negation (row 47)", () => {
    assert.strictEqual(hits("project = TWHome"), "ab", "= takes sub-projects");
    assert.strictEqual(hits("project == TWHome"), "a", "== is the project itself");
    assert.strictEqual(hits("title = pay rent"), "c"); assert.strictEqual(hits("title == pay rent"), ""); assert.strictEqual(hits("title == Pay rent"), "c");
    assert.strictEqual(hits("title !== Pay rent"), "abd");
    assert.strictEqual(hits("priority == 4"), "c");
  });
  test("TW2-08 an unknown attribute with a Taskwarrior modifier is an error (bug 5)", () => {
    assert.ok(/ERR Unknown attribute 'nosuch'/.test(hits("nosuch.is:x")));
    assert.strictEqual(hits("example.com:80"), "", "a host:port is still text");
  });
  test("TW2-09 Taskwarrior terms joined by spaces mean AND (a context's '+work priority:H')", () => {
    assert.strictEqual(hits("#weekend priority:H"), "a"); assert.strictEqual(hits("#errand priority:H"), "");
    assert.strictEqual(Filter.dialect("#work priority:H"), "mindwtr"); assert.strictEqual(Filter.dialect("#a & priority:H"), "trellis");
  });
  test("TW2-10 limit:N / limit:page leave the filter and set a cap (row 53)", () => {
    assert.deepStrictEqual(Filter.limitOf("#weekend limit:2"), { limit: 2, query: "#weekend" });
    assert.deepStrictEqual(Filter.limitOf("limit:page"), { limit: "page", query: "" });
    assert.strictEqual(Filter.limitOf("unlimited:3").limit, null);
    const c = Filter.search("#weekend OR #errand limit:1", { now: NOW, projects, mode: "mindwtr" });
    assert.strictEqual(c.limit, 1); assert.strictEqual(T.filter(c.test).map(t => t.id).join(""), "ab", "the filter itself is unchanged");
  });
  test("TW2-11 +TEMPLATE / +INSTANCE / +ORPHAN (rows 65, 67)", () => {
    assert.strictEqual(hits("+TEMPLATE"), "d"); assert.strictEqual(hits("+INSTANCE"), "d");
    const occ = { id: "e", title: "ahead", status: "next", twaSeries: "d" };
    assert.ok(Filter.compile("+INSTANCE", { now: NOW }).test(occ) && !Filter.compile("+TEMPLATE", { now: NOW }).test(occ));
    const orph = { id: "o", title: "o", status: "next", cf: { gone: "x" } };
    assert.ok(!Filter.compile("+ORPHAN", { now: NOW }).test(orph), "without the app's provider nothing is an orphan");
    Filter.setTasks(() => ({ byId: {}, isOrphan: t => !!t.cf.gone }));
    try { assert.ok(Filter.compile("+ORPHAN", { now: NOW }).test(orph)); assert.ok(!Filter.compile("-ORPHAN", { now: NOW }).test(orph)); } finally { Filter.setTasks(null); }
  });
  test("TW2-12 several active tasks: +ACTIVE reads activeIds too (rows 9, 134)", () => {
    const c = Filter.compile("+ACTIVE", { now: NOW, tasks: byId, activeId: "a" });
    assert.strictEqual(T.filter(c.test).map(t => t.id).join(""), "a");
    Filter.setTasks(() => ({ byId, activeId: "a", activeIds: ["c"] }));
    try { assert.strictEqual(T.filter(Filter.compile("+ACTIVE", { now: NOW }).test).map(t => t.id).join(""), "ac"); } finally { Filter.setTasks(null); }
  });
}

/* ======================= bug 10 / row 68: virtual-tag names are not tags ======================= */
test("TW2-13 quick add leaves +OVERDUE / #BLOCKED out with a warning; lower-case words stay tags", () => {
  const q = (s, mode) => QuickAdd.parse(s, { mode: mode || "trellis", now: NOW, projects: [], settings: {} });
  const a = q("Paint fence +OVERDUE"); assert.ok(!a.tags.includes("overdue")); assert.ok(a.warnings.some(w => /virtual tag/.test(w)));
  assert.ok(!q("Paint fence #BLOCKED", "mindwtr").tags.includes("blocked"));
  assert.ok(q("Paint fence +overdue").tags.includes("overdue"));
  assert.ok(Filter.virtualTags.includes("ORPHAN") && Filter.virtualTags.includes("TEMPLATE"));
});

/* ======================= lib/tw-r2.js: intervals, stats, udas ======================= */
const R2 = require("../lib/tw-r2.js");
test("TW2-14 splitByDay cuts an interval at midnight (or the day start) and addInterval keeps the newest 100", () => {
  const s = new Date(2026, 10, 16, 23, 0).getTime(), e = new Date(2026, 10, 17, 1, 30).getTime();
  assert.deepStrictEqual(R2.splitByDay(s, e), [{ day: "2026-11-16", sec: 3600 }, { day: "2026-11-17", sec: 5400 }]);
  assert.deepStrictEqual(R2.splitByDay(s, e, 120), [{ day: "2026-11-16", sec: 9000 }], "a day that starts at 02:00 keeps it on the 16th");
  assert.deepStrictEqual(R2.splitByDay(e, s), []);
  let l = []; for (let i = 0; i < 105; i++) l = R2.addInterval(l, { s: i * 10, e: i * 10 + 5 });
  assert.strictEqual(l.length, 100); assert.strictEqual(l[0].s, 50); assert.strictEqual(R2.addInterval(l, { s: 5, e: 5 }).length, 100);
});
test("TW2-15 stats: counts per status, averages, per-week activity, tracked time (row 144)", () => {
  const now = new Date(2026, 10, 16).getTime(), D = 864e5;
  const s = R2.stats([
    { id: "1", status: "next", createdAt: now - 10 * D, tags: ["x"], tsd: { "2026-11-15": 600 }, intervals: [{ s: 1, e: 2 }] },
    { id: "2", status: "done", createdAt: now - 6 * D, completedAt: now - 2 * D, comments: [{ text: "hi" }] },
    { id: "3", status: "waiting", createdAt: now - 2 * D, due: "2026-11-20", relations: [{ kind: "blocked", taskId: "1" }] },
    { id: "4", status: "next", deletedAt: now, createdAt: now - D },
  ], now);
  assert.strictEqual(s.total, 4); assert.strictEqual(s.open, 2); assert.strictEqual(s.done, 1); assert.strictEqual(s.trash, 1);
  assert.deepStrictEqual(s.byStatus, { next: 1, done: 1, waiting: 1 });
  assert.strictEqual(s.avgAgeMs, 6 * D); assert.strictEqual(s.avgCompleteMs, 4 * D);
  assert.strictEqual(s.blocked, 1); assert.strictEqual(s.tagged, 1); assert.strictEqual(s.annotated, 1); assert.strictEqual(s.withDue, 1); assert.strictEqual(s.trackedSec, 600); assert.strictEqual(s.intervals, 1);
  assert.strictEqual(s.weeks[0].added, 2); assert.strictEqual(s.weeks[0].completed, 1); assert.strictEqual(s.weeks[1].added, 1);
});
test("TW2-16 udaUsage: tasks per property, distinct values, orphan keys (rows 145, 67)", () => {
  const u = R2.udaUsage([{ id: "p1", name: "size", type: "select", scope: "Global" }, { id: "p2", name: "est", type: "duration", scope: "Job" }],
    [{ cf: { p1: "a" } }, { cf: { p1: "b", p2: 30, old: "x" } }, { cf: { p1: "a", old: "" } }, { deletedAt: 1, cf: { p1: "z", old: "y" } }]);
  assert.deepStrictEqual(u.props.map(p => [p.name, p.used, p.values]), [["size", 3, 2], ["est", 1, 1]]);
  assert.deepStrictEqual(u.orphans, [{ key: "old", tasks: 1 }]);
  assert.deepStrictEqual(R2.udaUsage([], [{ cf: { constructor: "x" } }]).orphans, [{ key: "constructor", tasks: 1 }]);
});

/* ======================= report ======================= */
failures.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
