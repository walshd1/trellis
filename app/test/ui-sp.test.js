/* Tests for the pure helpers in js/tasks/time-tracking.js — run: node test/ui-sp.test.js */
"use strict";
const assert = require("node:assert");
const Recur = require("../js/core/recur.js");
const SP = require("../js/tasks/time-tracking.js");

let pass = 0; const fails = [];
const test = (name, fn) => { try { fn(); pass++; } catch (e) { fails.push(`✗ ${name}\n    ${e.message}`); } };
const NOW = new Date(2026, 10, 18, 10, 0); // Wednesday 18 Nov 2026 10:00

/* ---- durations ---- */
test("parseDuration formats", () => {
  const cases = { "1h 30m": 90, "90m": 90, "1.5h": 90, "1:30": 90, "8": 480, "9": 9, "45": 45, "2h": 120, "1h30": 90, "0.5": 30, "1,5h": 90, "30s": 1, "0": 0, "": null, "abc": null };
  for (const [k, v] of Object.entries(cases)) assert.strictEqual(SP.parseDuration(k), v, k);
});
test("strToMs matches SP", () => { assert.strictEqual(SP.strToMs("1h 10m"), 70 * 60000); assert.strictEqual(SP.strToMs("2"), 7200000); assert.strictEqual(SP.strToMs("10"), 600000); });
test("formatters", () => {
  assert.strictEqual(SP.fmtHM(3900), "1h 05m"); assert.strictEqual(SP.fmtHM(59), "1m"); assert.strictEqual(SP.fmtHM(0), "0m");
  assert.strictEqual(SP.fmtClock(2700), "0:45"); assert.strictEqual(SP.fmtClock(3661), "1:01");
  assert.strictEqual(SP.msToString(5400000), "1h 30m"); assert.strictEqual(SP.msToString(0), "-"); assert.strictEqual(SP.msToClock(5400000), "1:30"); assert.strictEqual(SP.msToClock(0), "-");
});
test("logical day honours start of next day", () => {
  assert.strictEqual(SP.logicalDay(new Date(2026, 10, 18, 2, 30), "00:00"), "2026-11-18");
  assert.strictEqual(SP.logicalDay(new Date(2026, 10, 18, 2, 30), "04:00"), "2026-11-17");
  assert.strictEqual(SP.logicalDay(new Date(2026, 10, 18, 4, 0), "04:00"), "2026-11-18");
});
test("tsdOf falls back to legacy minutes", () => {
  assert.deepStrictEqual(SP.tsdOf({ tsd: { "2026-11-18": 60 } }), { "2026-11-18": 60 });
  assert.deepStrictEqual(SP.tsdOf({ timeSpent: 25, completedAt: new Date(2026, 10, 10, 12).getTime() }), { "2026-11-10": 1500 });
});
test("estimate remaining", () => {
  const ts = [{ estimate: 60, tsd: { a: 1800 }, status: "next" }, { estimate: 30, tsd: { a: 3600 }, status: "next" }, { estimate: 60, status: "done" }, { status: "next" }];
  assert.strictEqual(SP.estimateRemaining(ts), 1800);
});
test("idle split subtracts first, then applies the choice", () => {
  assert.deepStrictEqual(SP.idleSplit(600, "task"), { subtract: 600, toTask: 600, toBreak: 0 });
  assert.deepStrictEqual(SP.idleSplit(600, "break"), { subtract: 600, toTask: 0, toBreak: 600 });
  assert.deepStrictEqual(SP.idleSplit(600, "both", 0.25), { subtract: 600, toTask: 150, toBreak: 450 });
  assert.deepStrictEqual(SP.idleSplit(600, "skip"), { subtract: 600, toTask: 0, toBreak: 0 });
});

/* ---- streaks ---- */
const days = (from, n, v = 1) => { const o = {}; for (let i = 0; i < n; i++) o[SP.addDays(from, -i)] = v; return o; };
test("daily streak counts back; today not met doesn't break it", () => {
  const c = { streakMin: 1, streakWeekDays: [0, 1, 2, 3, 4, 5, 6], countOnDay: days("2026-11-17", 5) };
  assert.strictEqual(SP.streak(c, NOW), 5);
  c.countOnDay["2026-11-18"] = 1; assert.strictEqual(SP.streak(c, NOW), 6);
  delete c.countOnDay["2026-11-15"]; assert.strictEqual(SP.streak(c, NOW), 3);
});
test("weekday streak skips unselected days", () => {
  // Mon-Fri only; Mon 16, Tue 17 met, Fri 13, Thu 12 met; weekend empty
  const c = { streakMin: 2, streakWeekDays: [1, 2, 3, 4, 5], countOnDay: { "2026-11-16": 2, "2026-11-17": 3, "2026-11-13": 2, "2026-11-12": 2, "2026-11-11": 1 } };
  assert.strictEqual(SP.streak(c, NOW), 4);
});
test("stopwatch goal is in minutes", () => {
  const c = { type: "stopwatch", streakMin: 10, streakWeekDays: [0, 1, 2, 3, 4, 5, 6], countOnDay: { "2026-11-17": 600, "2026-11-16": 599 } };
  assert.strictEqual(SP.streak(c, NOW), 1);
});
test("weekly frequency streak", () => {
  // target 2 days/week. Week of Nov 16 (current): 1 day so far. Weeks of Nov 9 and Nov 2: 2 and 3 days.
  const c = { streakMin: 1, streakMode: "weekly", weeklyTarget: 2, countOnDay: { "2026-11-16": 1, "2026-11-10": 1, "2026-11-12": 1, "2026-11-02": 1, "2026-11-03": 1, "2026-11-04": 1 } };
  assert.strictEqual(SP.streak(c, NOW), 6);
  assert.strictEqual(SP.streak({ streakMin: 1, streakMode: "weekly", weeklyTarget: 5, countOnDay: { "2026-11-16": 1, "2026-11-17": 1 } }, NOW), 2);
  assert.strictEqual(SP.streak({ streakMin: 0, countOnDay: {} }, NOW), 0);
});

/* ---- capacity ---- */
test("available minutes", () => {
  assert.strictEqual(SP.availableMinutes({}), 480);
  assert.strictEqual(SP.availableMinutes({ lunch: true }), 420);
  assert.strictEqual(SP.availableMinutes({ lunch: true, lunchStart: "08:00", lunchEnd: "09:30" }), 480);
  assert.strictEqual(SP.availableMinutes({ enabled: false }), 480);
  assert.strictEqual(SP.availableMinutes({ start: "10:00", end: "12:30" }), 150);
});
test("free intervals subtract lunch and fixed blocks", () => {
  assert.deepStrictEqual(SP.freeIntervals({ lunch: true }, [[600, 660]], 0), [[540, 600], [660, 780], [840, 1020]]);
  assert.deepStrictEqual(SP.freeIntervals({}, [], 700), [[700, 1020]]);
});
test("flow layout starts after now, splits around blocks, no slice < 10", () => {
  const r = SP.flowLayout({ day: "2026-11-18", now: NOW, workHours: {}, fixed: { "2026-11-18": [[630, 655]] }, items: [{ id: "a", minutes: 40 }, { id: "b", minutes: 0 }] });
  // free: 600-630 (30), 655-1020. a: 40 → 30 would leave 10 → ok: 600-630 then 655-665
  assert.deepStrictEqual(r.slices, [{ id: "a", day: "2026-11-18", start: 600, end: 630 }, { id: "a", day: "2026-11-18", start: 655, end: 665 }, { id: "b", day: "2026-11-18", start: 665, end: 675 }]);
  assert.deepStrictEqual(r.overflow, []);
});
test("flow layout avoids leaving a remainder under 10 minutes", () => {
  const r = SP.flowLayout({ day: "2026-11-18", now: NOW, workHours: {}, fixed: { "2026-11-18": [[625, 700]] }, items: [{ id: "a", minutes: 30 }] });
  // gap 600-625 (25): taking 25 leaves 5 → take 20, then 10 after the block
  assert.deepStrictEqual(r.slices.map(s => [s.start, s.end]), [[600, 620], [700, 710]]);
});
test("flow layout overflows to the next weekday", () => {
  const fri = new Date(2026, 10, 20, 16, 30);
  const r = SP.flowLayout({ day: "2026-11-20", now: fri, workHours: {}, items: [{ id: "a", minutes: 60 }] });
  assert.deepStrictEqual(r.slices, [{ id: "a", day: "2026-11-20", start: 990, end: 1020 }, { id: "a", day: "2026-11-23", start: 540, end: 570 }]);
});

/* ---- worklog ---- */
const WT = [
  { id: "p", title: "Parent", tsd: { "2026-11-16": 600 }, estimateMin: 0, subIds: ["c1"], tags: ["x"], projectId: "P", project: "Proj" },
  { id: "c1", title: "Child", tsd: { "2026-11-16": 1800, "2026-11-17": 900 }, estimateMin: 60, parentId: "p", subIds: [], tags: [], notes: "a\nb" },
  { id: "s", title: "Solo", tsd: { "2026-11-17": 3600, "2026-10-30": 60 }, estimateMin: 30, subIds: [], tags: ["y"] },
];
test("worklog tree totals", () => {
  const tree = SP.worklogTree(WT);
  assert.strictEqual(tree.length, 1); assert.strictEqual(tree[0].total, 600 + 1800 + 900 + 3600 + 60);
  assert.deepStrictEqual(tree[0].months.map(m => [m.key, m.total]), [["2026-11", 6900], ["2026-10", 60]]);
  const day = tree[0].months[0].weeks[0].days.find(d => d.key === "2026-11-16");
  assert.strictEqual(day.total, 2400); assert.deepStrictEqual(day.entries.map(e => e.taskId), ["c1", "p"]);
  assert.strictEqual(SP.isoWeek("2026-11-18"), 47);
});
test("export rows grouped by date with work times", () => {
  const wd = { "2026-11-17": { s: new Date(2026, 10, 17, 8, 52).getTime(), e: new Date(2026, 10, 17, 17, 7).getTime() } };
  const o = { from: "2026-11-01", to: "2026-11-30" };
  const rows = SP.exportRows({ tasks: WT, workDays: wd }, o);
  assert.deepStrictEqual(rows.map(r => r.dates[0]), ["2026-11-16", "2026-11-17"]);
  assert.strictEqual(rows[0].timeSpent, 1800000); // parent excluded from time (has subtasks)
  assert.deepStrictEqual(rows[0].titlesWithSub, ["Parent", "Child"]);
  const cells = SP.formatRows(rows, Object.assign({ cols: ["DATE", "START", "END", "TIME_CLOCK", "TITLES_INCLUDING_SUB", "TITLES"], roundStart: 15, roundEnd: 15 }, o));
  assert.deepStrictEqual(cells[1], ["2026-11-17", "08:45", "17:00", "1:15", "Child | Solo", "Parent | Solo"]);
  assert.deepStrictEqual(cells[0].slice(1, 3), [" - ", " - "]);
});
test("export rounding and grouping by task / parent / worklog", () => {
  const byTask = SP.exportRows({ tasks: WT }, { groupBy: "TASK" });
  assert.deepStrictEqual(byTask.map(r => r.titlesWithSub[0]), ["Child", "Solo"]);
  assert.deepStrictEqual(byTask[1].dates, ["2026-10-30", "2026-11-17"]);
  const byParent = SP.exportRows({ tasks: WT }, { groupBy: "PARENT" });
  assert.deepStrictEqual(byParent.map(r => [r.titlesWithSub[0], r.timeSpent / 1000]), [["Parent", 3300], ["Solo", 3660]]);
  const wl = SP.exportRows({ tasks: WT, workDays: { "2026-11-17": { s: 1, e: 2 } } }, { groupBy: "WORKLOG" });
  assert.strictEqual(wl.length, 5); assert.strictEqual(wl.filter(r => r.dates[0] === "2026-11-17" && r.workStart).length, 1);
  const cells = SP.formatRows(byTask, { groupBy: "TASK", cols: ["TIME_STR", "TIME_MS", "ESTIMATE_CLOCK", "DATE", "NOTES", "TAGS", "PROJECTS"], roundTime: 15 });
  assert.deepStrictEqual(cells[0], ["45m", 2700000, "1:00", "2026-11-16 - 2026-11-17", "a - b", " - ", " - "]);
  assert.deepStrictEqual(cells[1].slice(0, 2), ["1h 15m", 4500000]); // 61m rounded up to 75m
});
test("export filters by range and project; CSV/text output", () => {
  const r = SP.exportRows({ tasks: WT }, { groupBy: "TASK", projectId: "P" });
  assert.deepStrictEqual(r.map(x => x.titlesWithSub[0]), ["Child"]);
  const r2 = SP.exportRows({ tasks: WT }, { groupBy: "TASK", from: "2026-11-17", to: "2026-11-17" });
  assert.deepStrictEqual(r2.map(x => x.timeSpent / 1000), [900, 3600]);
  const csv = SP.toCSV(["DATE", "TITLES"], [["2026-11-17", '=say "hi"']]);
  assert.strictEqual(csv, '"Date";"Parent task titles"\n"2026-11-17";"\'=say ""hi"""');
  assert.strictEqual(SP.toText(["DATE", "TIME_CLOCK"], [["2026-11-17", "1:00"]]), "Date\tTime (clock)\n2026-11-17\t1:00");
  assert.strictEqual(SP.roundDur(61 * 60000, 15), 75 * 60000); assert.strictEqual(SP.roundDur(61 * 60000, 0), 61 * 60000);
});

/* ---- boards ---- */
const E = SP.PRESETS.eisenhower().panels;
test("eisenhower panels match by tags", () => {
  const t = tags => ({ tags, status: "next" });
  assert.deepStrictEqual(E.map(p => SP.matchPanel(t(["urgent", "important"]), p)), [true, false, false, false]);
  assert.deepStrictEqual(E.map(p => SP.matchPanel(t(["important"]), p)), [false, true, false, false]);
  assert.deepStrictEqual(E.map(p => SP.matchPanel(t(["urgent", "x"]), p)), [false, false, true, false]);
  assert.deepStrictEqual(E.map(p => SP.matchPanel(t([]), p)), [false, false, false, true]);
  assert.strictEqual(SP.matchPanel({ tags: [], status: "done" }, E[3]), false);
});
test("panel patch adds/removes tags and sets state", () => {
  assert.deepStrictEqual(SP.panelPatch({ tags: ["important", "z"], status: "next" }, E[2], "2026-11-18"), { patch: { tags: ["z", "urgent"] }, done: null, error: null });
  const k = SP.PRESETS.kanban().panels;
  assert.deepStrictEqual(SP.panelPatch({ tags: ["in-progress"], status: "done" }, k[0], "2026-11-18"), { patch: { tags: [] }, done: false, error: null });
  assert.strictEqual(SP.panelPatch({ tags: [], status: "next" }, k[2], "x").done, true);
  const p = { includeTags: ["a"], tagMode: "all", excludeTags: [], projectId: "P", done: "any", scheduled: "yes", priority: 3 };
  assert.deepStrictEqual(SP.panelPatch({ tags: [], status: "next", priority: 0 }, p, "2026-11-18").patch, { tags: ["a"], projectId: "P", priority: 3, due: "2026-11-18" });
  assert.deepStrictEqual(SP.panelPatch({ tags: [], due: "2026-11-01", status: "next" }, { scheduled: "no" }, "d").patch, { due: null, start: null });
  assert.ok(SP.panelPatch({ tags: [] }, { includeTags: ["a"], excludeTags: ["a"] }, "d").error);
  assert.deepStrictEqual(SP.panelPatch({ tags: ["b"] }, { includeTags: ["a", "b"], tagMode: "any", excludeTags: [] }, "d").patch, {});
});

/* ---- My Day sections ---- */
test("my day sections", () => {
  const T = "2026-11-18";
  const ts = [
    { id: "a", myDay: T, status: "next" }, { id: "b", myDay: T, status: "next", due: T + "T15:00" }, { id: "c", myDay: T, status: "done" },
    { id: "d", myDay: "2026-11-17", status: "next" }, { id: "e", due: "2026-11-10", status: "next" }, { id: "f", due: "2026-11-19", status: "next" },
    { id: "g", myDay: T, status: "next", due: T + "T08:00" }, { id: "h", due: "2026-11-10", status: "done" },
  ];
  const s = SP.mydaySections(ts, T, T + "T10:00");
  const ids = l => l.map(x => x.id);
  assert.deepStrictEqual([ids(s.main), ids(s.later), ids(s.done), ids(s.fromPrev), ids(s.tomorrow)], [["a", "g"], ["b"], ["c"], ["d", "e"], ["f"]]);
});

/* ---- repeat: if you fall behind ---- */
test("behind latest rolls daily task to today", () => {
  const t = { id: "r", status: "next", due: "2026-11-14T08:00", reminders: [{ id: "x", type: "abs", at: "2026-11-14T07:50" }], recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 2 } };
  const p = SP.behindRoll(t, "2026-11-18", Recur);
  assert.strictEqual(p.due, "2026-11-18T08:00"); assert.strictEqual(p.recurrence.occurrence, 6); assert.strictEqual(p.reminders[0].at, "2026-11-18T07:50");
});
test("behind: weekly defaults to all; wait never rolls; not overdue never rolls", () => {
  const w = { status: "next", due: "2026-11-01", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } } };
  assert.strictEqual(SP.behindRoll(w, "2026-11-18", Recur), null);
  const wl = Object.assign({}, w, { recurrence: Object.assign({}, w.recurrence, { behind: "latest" }) });
  assert.strictEqual(SP.behindRoll(wl, "2026-11-18", Recur).due, "2026-11-15");
  const d = { status: "next", due: "2026-11-10", recurrence: { freq: "day", interval: 1, strategy: "strict", behind: "wait", ends: { type: "never" } } };
  assert.strictEqual(SP.behindRoll(d, "2026-11-18", Recur), null);
  assert.strictEqual(SP.behindRoll(Object.assign({}, d, { due: "2026-11-18", recurrence: { freq: "day", interval: 1, strategy: "strict" } }), "2026-11-18", Recur), null);
  assert.strictEqual(SP.behindRoll(Object.assign({}, d, { recurrence: { freq: "day", interval: 1, strategy: "fluid" } }), "2026-11-18", Recur), null);
});

fails.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
