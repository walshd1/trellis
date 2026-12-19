/* The pure parts of js/plane/plane.js in Node: default states, group and status mapping with reverse sync, estimates,
 * cycles (status, labels, overlap, burndown, progress and rollover), stale automations, analytics data, stickies and
 * snooze. Run: node app/test/ui-plane.test.js */
const assert = require("node:assert");
const P = require("../js/plane/plane.js");
let n = 0; const t = (name, fn) => { fn(); n++; };
let k = 0; const mk = () => "s" + (++k);

t("default states", () => {
  const st = P.defaultStates(mk);
  assert.deepStrictEqual(st.map(s => s.name), ["Backlog", "Todo", "In Progress", "Done", "Cancelled"]);
  assert.deepStrictEqual(st.map(s => s.group), ["backlog", "unstarted", "started", "completed", "cancelled"]);
  assert.strictEqual(st.filter(s => s.isDefault).length, 1); assert.strictEqual(P.defaultState(st).name, "Backlog");
  assert.strictEqual(P.groupInfo("started").color, "#f59e0b");
});
t("group → status", () => {
  assert.strictEqual(P.groupToStatus("backlog"), "someday"); assert.strictEqual(P.groupToStatus("unstarted"), "next");
  assert.strictEqual(P.groupToStatus("started"), "next"); assert.strictEqual(P.groupToStatus("completed"), "done"); assert.strictEqual(P.groupToStatus("cancelled"), "cancelled");
});
t("reconcile (reverse sync)", () => {
  const st = P.defaultStates(mk); const [bk, todo, prog, done, canc] = st;
  assert.strictEqual(P.reconcileState(st, { status: "next", state: prog.id }), prog.id, "keeps a fitting state");
  assert.strictEqual(P.reconcileState(st, { status: "done", state: prog.id }), done.id, "completion → first completed state");
  assert.strictEqual(P.reconcileState(st, { status: "archived", cancelled: true, state: prog.id }), canc.id);
  assert.strictEqual(P.reconcileState(st, { status: "next", state: done.id }), todo.id, "reopen → default unless it is backlog, then first unstarted");
  assert.strictEqual(P.reconcileState(st, { status: "someday", state: todo.id }), bk.id);
  assert.strictEqual(P.reconcileState(st, { status: "reference", state: null }), bk.id);
  const st2 = st.map(s => Object.assign({}, s, { isDefault: s.name === "In Progress" }));
  assert.strictEqual(P.reconcileState(st2, { status: "next", state: done.id }), prog.id, "reopen → default state");
  assert.strictEqual(P.reconcileState(null, { status: "next", state: "x" }), "x");
});
t("fallback group", () => {
  assert.strictEqual(P.fallbackGroup({ status: "someday" }), "backlog"); assert.strictEqual(P.fallbackGroup({ status: "inbox" }), "unstarted");
  assert.strictEqual(P.fallbackGroup({ status: "waiting" }), "started"); assert.strictEqual(P.fallbackGroup({ status: "done" }), "completed");
  assert.strictEqual(P.fallbackGroup({ status: "archived", cancelled: true }), "cancelled"); assert.strictEqual(P.fallbackGroup({ status: "reference" }), null);
});
t("estimate validation", () => {
  assert.deepStrictEqual(P.validateEstimate("points", ["1", "2", "3"]), []);
  assert.ok(P.validateEstimate("points", ["1"]).includes("Add between 2 and 6 values."));
  assert.ok(P.validateEstimate("points", ["1", "2", "3", "4", "5", "6", "7"]).length);
  assert.ok(P.validateEstimate("points", ["1", "1"]).includes("Each value must be unique."));
  assert.ok(P.validateEstimate("categories", ["S", "s"]).includes("Each value must be unique."));
  assert.ok(P.validateEstimate("points", ["1", "x"]).some(e => /greater than 0/.test(e)));
  assert.ok(P.validateEstimate("points", ["0", "2"]).some(e => /greater than 0/.test(e)));
  assert.ok(P.validateEstimate("categories", ["S", ""]).includes("Values can't be empty."));
  assert.ok(P.validateEstimate("categories", ["S", "x".repeat(21)]).some(e => /20 characters/.test(e)));
  assert.deepStrictEqual(P.validateEstimate("categories", ["Easy", "Medium", "Hard", "Very Hard"]), []);
  assert.deepStrictEqual(P.EST_TEMPLATES.points[0].values, ["1", "2", "3", "5", "8", "13"]);
  assert.deepStrictEqual(P.EST_TEMPLATES.points[2].values, ["1", "4", "9", "16", "25", "36"]);
  assert.deepStrictEqual(P.normEstimate("points", ["1", " 2"]), [1, 2]);
  assert.strictEqual(P.estLabel({ type: "time" }, 3), "3h");
});
t("cycle status and labels", () => {
  const c = { start: "2026-11-10", end: "2026-11-20" };
  assert.strictEqual(P.cycleStatus({}, "2026-11-15"), "draft");
  assert.strictEqual(P.cycleStatus(c, "2026-11-09"), "upcoming"); assert.strictEqual(P.cycleStatus(c, "2026-11-10"), "current");
  assert.strictEqual(P.cycleStatus(c, "2026-11-20"), "current"); assert.strictEqual(P.cycleStatus(c, "2026-11-21"), "completed");
  assert.strictEqual(P.cycleStatusLabel(c, "2026-11-15"), "5 days left"); assert.strictEqual(P.cycleStatusLabel(c, "2026-11-19"), "1 day left");
});
t("cycle overlap validation", () => {
  const cs = [{ id: "a", name: "A", start: "2026-11-01", end: "2026-11-14", projectId: null }];
  assert.strictEqual(P.validateCycle({ id: "b", name: "B", start: "2026-11-14", end: "2026-11-28" }, cs), P.OVERLAP_MSG);
  assert.strictEqual(P.validateCycle({ id: "b", name: "B", start: "2026-11-15", end: "2026-11-28" }, cs), null);
  assert.strictEqual(P.validateCycle({ id: "b", name: "B", start: "2026-11-10", end: "2026-11-28", projectId: "p1" }, cs), null, "different scope");
  assert.strictEqual(P.validateCycle({ id: "b", name: "B" }, cs), null, "draft never overlaps");
  assert.match(P.validateCycle({ id: "b", name: "B", start: "2026-11-15" }, cs), /both dates/);
  assert.match(P.validateCycle({ id: "b", name: "", start: null }, cs), /name/);
  assert.match(P.validateCycle({ id: "b", name: "B", start: "2026-12-02", end: "2026-12-01" }, cs), /end date/);
  assert.strictEqual(P.validateCycle(Object.assign({}, cs[0]), cs), null, "editing itself");
});
t("burndown", () => {
  const ms = s => new Date(s + "T12:00").getTime();
  const c = { start: "2026-11-01", end: "2026-11-05" };
  const ts = [{ status: "done", completedAt: ms("2026-11-02"), points: 3 }, { status: "next", points: 2 }, { status: "done", completedAt: ms("2026-11-04"), points: 5 }, { status: "archived", cancelled: true, archivedAt: ms("2026-11-03") }];
  const b = P.burndown(ts, c, "count", "2026-11-04");
  assert.deepStrictEqual(b.days, ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]);
  assert.deepStrictEqual(b.ideal, [4, 3, 2, 1, 0]); assert.deepStrictEqual(b.actual, [4, 3, 2, 1]);
  const bp = P.burndown(ts, c, "points", "2026-11-09");
  assert.strictEqual(bp.scope, 10); assert.deepStrictEqual(bp.actual, [10, 7, 7, 2, 2]);
  assert.strictEqual(P.burndown(ts, {}, "count", "2026-11-04"), null);
});
t("progress & rollover", () => {
  const pr = P.progress([{ status: "done", points: 2 }, { status: "next", points: 3 }, { status: "archived", cancelled: true, points: 8 }], P.fallbackGroup);
  assert.deepStrictEqual([pr.done, pr.total, pr.points, pr.pointsDone, pr.cancelled], [1, 2, 5, 2, 1]);
  const cs = [{ id: "a", start: "2026-11-01", end: "2026-11-07" }, { id: "b", start: "2026-11-08", end: "2026-11-14" }, { id: "c", start: "2026-11-15", end: "2026-11-21" }, { id: "x", projectId: "p", start: "2026-11-20", end: "2026-11-30" }];
  const plan = P.rolloverPlan(cs, [{ id: "1", cycleId: "a", status: "next" }, { id: "2", cycleId: "a", status: "done" }, { id: "3", cycleId: "b", status: "waiting" }], "2026-11-15");
  assert.deepStrictEqual(plan, [{ from: "a", to: "c", taskIds: ["1"] }, { from: "b", to: "c", taskIds: ["3"] }]);
});
t("stale automations", () => {
  const now = new Date(2026, 10, 15, 12); const old = now.getTime() - 100 * 864e5;
  const projects = { p: { id: "p", automation: { archiveMonths: 3, closeMonths: 3 } }, q: { id: "q" } };
  const tasks = [
    { id: "d", projectId: "p", status: "done", updatedAt: old }, { id: "o", projectId: "p", status: "next", updatedAt: old },
    { id: "r", projectId: "p", status: "reference", updatedAt: old }, { id: "fresh", projectId: "p", status: "next", updatedAt: now.getTime() - 10 * 864e5 },
    { id: "cyc", projectId: "p", status: "next", updatedAt: old, cycleId: "c1" }, { id: "mod", projectId: "p", status: "someday", updatedAt: old, modules: ["m1"] },
    { id: "modpast", projectId: "p", status: "inbox", updatedAt: old, modules: ["m2"] }, { id: "q1", projectId: "q", status: "next", updatedAt: old },
  ];
  const r = P.staleActions(tasks, projects, now, { cycles: [{ id: "c1", start: "2026-11-10", end: "2026-11-20" }], modules: [{ id: "m1", target: "2026-12-01" }, { id: "m2", target: "2026-11-01" }] });
  assert.deepStrictEqual(r.archive, ["d"]); assert.deepStrictEqual(r.close, ["o", "modpast"]);
});
t("analytics chart data", () => {
  const ms = s => new Date(s + "T10:00").getTime();
  const ts = [{ status: "next", tags: ["a", "b"], points: 3, priority: 4, createdAt: ms("2026-11-10") }, { status: "done", completedAt: ms("2026-11-12"), tags: ["a"], points: 2, createdAt: ms("2026-11-03") }, { status: "someday", tags: [], priority: 0, createdAt: ms("2026-11-16") }];
  assert.deepStrictEqual(P.chartData(ts, "tag", "count").map(d => [d.key, d.value]), [["a", 2], ["b", 1], ["~", 1]]);
  assert.deepStrictEqual(P.chartData(ts, "tag", "points").map(d => [d.key, d.value]), [["a", 5], ["b", 3], ["~", 0]]);
  assert.deepStrictEqual(P.chartData(ts, "stateGroup", "count").map(d => d.key), ["backlog", "started", "completed"]);
  assert.deepStrictEqual(P.chartData(ts, "createdWeek", "count", { weekStart: 1 }).map(d => [d.key, d.label]), [["2026-11-02", "Nov 2"], ["2026-11-09", "Nov 9"], ["2026-11-16", "Nov 16"]]);
  assert.deepStrictEqual(P.chartData(ts, "completedWeek", "count").map(d => d.key), ["2026-11-09"]);
  assert.strictEqual(P.weekOf("2026-11-15", 1), "2026-11-09"); assert.strictEqual(P.weekOf("2026-11-15", 0), "2026-11-15");
  assert.strictEqual(P.niceMax(7), 10); assert.strictEqual(P.niceMax(0), 1); assert.strictEqual(P.niceMax(23), 25); assert.strictEqual(P.niceMax(130), 200);
  assert.deepStrictEqual(P.axisTicks(5), [0, 1, 2, 3, 4, 5]); assert.deepStrictEqual(P.axisTicks(7), [0, 2, 4, 6, 8]); assert.deepStrictEqual(P.axisTicks(0), [0, 0.2, 0.4, 0.6, 0.8, 1]);
});
t("fuzzy, stickies, snooze", () => {
  assert.ok(P.fuzzyScore("cyc", "Cycles") > P.fuzzyScore("cyc", "Recycle bin"));
  assert.ok(P.fuzzyScore("nm", "New module") > 0); assert.strictEqual(P.fuzzyScore("zz", "Inbox"), 0);
  assert.ok(P.fuzzyScore("inbox", "Inbox") > P.fuzzyScore("ibx", "Inbox"));
  assert.strictEqual(P.canAddSticky([{ title: "a", body: "" }]), true); assert.strictEqual(P.canAddSticky([{ title: " ", body: "" }]), false);
  assert.strictEqual(P.snoozed({ snoozedUntil: "2026-11-16" }, "2026-11-15"), true); assert.strictEqual(P.snoozed({ snoozedUntil: "2026-11-15" }, "2026-11-15"), false);
  assert.strictEqual(P.daysToGo("2026-11-18", "2026-11-15"), 3);
  assert.strictEqual(P.validateModule({ name: "M", start: "2026-11-02", target: "2026-11-01" }) !== null, true);
  assert.strictEqual(P.canArchiveModule({ status: "planned" }), false); assert.strictEqual(P.canArchiveModule({ status: "cancelled" }), true);
});
console.log(`ui-plane: ${n} tests passed`);
