/* Engine unit tests for the cross-tool gaps (docs/BENCH-*.md): paused projects/tags, planned date,
   nested subtasks, per-project review intervals, repeat pause/resume/detach. Run: node test/bench-engine.test.js */
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js");
const E = require("../js/core/engine.js");
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("FAIL " + name); throw e; } };
const now = new Date(2026, 10, 15, 10, 0); // Sun 15 Nov 2026 10:00
let seq = 0; const id = () => "x" + (++seq);
const T = o => Object.assign({ id: id(), title: "x", status: "next", createdAt: 1, updatedAt: now.getTime(), relations: [], contexts: [], tags: [] }, o);
const byId = list => Object.fromEntries(list.map(x => [x.id, x]));
const rel = (parent, child) => { const [a, b] = E.relate(parent, child, "subtask"); Object.assign(parent, a); Object.assign(child, b); };

t("on-hold / someday / archived projects hide their tasks from availability and Focus", () => {
  const c = E.ctxOf(now, {});
  const projects = { a: { id: "a", status: "active" }, h: { id: "h", status: "waiting" }, s: { id: "s", status: "someday" }, k: { id: "k", status: "active", parentId: "s" } };
  const ta = T({ projectId: "a" }), th = T({ projectId: "h", due: "2026-11-15" }), ts = T({ projectId: "s", focused: true }), tk = T({ projectId: "k" });
  const tasks = [ta, th, ts, tk]; const later = E.laterMap(projects, tasks);
  assert.ok(E.isAvailable(ta, c, later));
  assert.ok(!E.isAvailable(th, c, later), "on hold project");
  assert.ok(!E.isAvailable(ts, c, later), "someday project");
  assert.ok(!E.isAvailable(tk, c, later), "sub-project of a someday project");
  const f = E.focusSections(tasks, projects, c);
  assert.deepStrictEqual([f.focus.length, f.today.length, f.next.map(x => x.id)], [0, 0, [ta.id]]);
  projects.h.status = "active";
  assert.ok(E.isAvailable(th, c, E.laterMap(projects, tasks)), "reactivating the project brings tasks back");
});
t("on-hold tags and contexts (settings.tagHold)", () => {
  const c = E.ctxOf(now, { tagHold: { errand: true, "@work": true } });
  assert.ok(!E.isAvailable(T({ tags: ["errand"] }), c));
  assert.ok(!E.isAvailable(T({ contexts: ["work/calls"] }), c), "held parent context holds sub-contexts");
  assert.ok(E.isAvailable(T({ contexts: ["home"], tags: ["work"] }), c), "tag 'work' is not context '@work'");
  assert.ok(E.tagHeld(T({ contexts: ["work"] }), c.settings));
});
t("planned date shows in Focus Today without hiding the task", () => {
  const c = E.ctxOf(now, {});
  const p1 = T({ planned: "2026-11-15" }), p2 = T({ planned: "2026-11-12" }), p3 = T({ planned: "2026-11-20" });
  assert.ok(E.isAvailable(p3, c), "a future planned date does not hide the task");
  const f = E.focusSections([p1, p2, p3], {}, c);
  assert.deepStrictEqual(f.today.map(x => x.id).sort(), [p1.id, p2.id].sort());
  assert.deepStrictEqual(f.next.map(x => x.id), [p3.id]);
  assert.strictEqual(E.plannedDay(p2, "2026-11-15"), "2026-11-15", "past planned day rolls to today");
  assert.strictEqual(E.plannedDay(p3, "2026-11-15"), "2026-11-20");
  assert.strictEqual(E.plannedDay(Object.assign({}, p2, { status: "done" }), "2026-11-15"), "2026-11-12");
});
t("nestTasks: depth, list order, collapse, hide done, breadcrumbs", () => {
  const p = T({ title: "Move" }), a = T({ title: "Pack" }), b = T({ title: "Van", status: "done" }), g = T({ title: "Boxes" }), o = T({ title: "Other" });
  rel(p, a); rel(p, b); rel(a, g);
  const all = byId([p, a, b, g, o]);
  let rows = E.nestTasks([g, o, b, a, p], all);
  assert.deepStrictEqual(rows.map(r => [r.task.title, r.depth]), [["Other", 0], ["Move", 0], ["Van", 1], ["Pack", 1], ["Boxes", 2]]);
  assert.strictEqual(rows.find(r => r.task === p).kids, 2);
  rows = E.nestTasks([p, a, b, g], all, { hideDone: true, collapsed: { [a.id]: true } });
  assert.deepStrictEqual(rows.map(r => r.task.title), ["Move", "Pack"]);
  assert.ok(rows[1].collapsed && rows[1].kids === 1);
  rows = E.nestTasks([g, o], all);
  assert.deepStrictEqual(rows[0].crumb, ["Move", "Pack"], "child without its parent in the result shows ancestors");
  assert.strictEqual(rows[1].crumb, null);
  const x = T(), y = T(); rel(x, y); rel(y, x); // a cycle never loops or drops rows
  assert.strictEqual(E.nestTasks([x, y], byId([x, y])).length, 2);
});
t("duplicateTree copies subtasks with remapped relations and keeps a subtask under its parent", () => {
  const p = T({ title: "P" }), a = T({ title: "A" }), b = T({ title: "B", status: "done", completedAt: 5 }), top = T({ title: "Top" });
  rel(p, a); rel(p, b); rel(top, p);
  const [a2, b2] = E.relate(a, b, "blocking"); Object.assign(a, a2); Object.assign(b, b2);
  let k = 0; const res = E.duplicateTree(p.id, byId([p, a, b, top]), now, () => "c" + (++k));
  assert.strictEqual(res.copies.length, 3);
  const cp = res.root, ca = res.copies.find(x => x.title === "A"), cb = res.copies.find(x => x.title === "B");
  assert.ok(cp.relations.some(r => r.kind === "subtask" && r.taskId === ca.id));
  assert.ok(ca.relations.some(r => r.kind === "blocking" && r.taskId === cb.id), "relations inside the subtree are remapped");
  assert.strictEqual(cb.status, "next", "done subtask copy reopens");
  assert.ok(cp.relations.some(r => r.kind === "parenttask" && r.taskId === top.id) && res.parent.relations.some(r => r.kind === "subtask" && r.taskId === cp.id));
  assert.ok(!cp.relations.some(r => r.taskId === a.id), "no links back into the original subtree");
});
t("review intervals: per project, default, due list", () => {
  const c = E.ctxOf(now, { reviewEvery: { n: 2, unit: "week" } });
  const p = { id: "p", name: "P", status: "active", reviewEvery: { n: 1, unit: "month" }, reviewAt: "2026-11-10" };
  const q = { id: "q", name: "Q", status: "active", createdAt: new Date(2026, 9, 1).getTime() }; // never reviewed: due 2 weeks after creation
  const r = { id: "r", name: "R", status: "waiting", reviewAt: "2026-12-01" };
  const z = { id: "z", name: "Z", status: "archived", reviewAt: "2026-01-01" };
  assert.strictEqual(E.nextReviewDate(p, c), "2026-12-15");
  assert.strictEqual(E.nextReviewDate(q, c), "2026-11-29");
  assert.strictEqual(E.addInterval("2026-01-31", { n: 1, unit: "month" }), "2026-02-28");
  assert.strictEqual(E.addInterval("2026-11-15", { n: 3, unit: "day" }), "2026-11-18");
  assert.deepStrictEqual(E.projectsDueForReview({ p, q, r, z }, c).map(x => x.id), ["q", "p"]);
  assert.deepStrictEqual(E.reviewInterval({}, {}), { n: 1, unit: "week" });
});
t("paused series: completing adds no successor; resume does not backfill", () => {
  const rule = { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1, paused: true };
  const task = T({ title: "Water", due: "2026-10-01", recurrence: rule });
  let k = 0; const newId = () => "n" + (++k);
  const r = E.complete(task, { now, newId });
  assert.strictEqual(r.next, null); assert.ok(r.paused); assert.strictEqual(r.task.status, "done");
  const nx = E.resumeNext(r.task, { now, newId });
  assert.ok(nx.due >= "2026-11-15", nx.due); assert.strictEqual(nx.due, "2026-11-19", "next Thursday on the schedule, missed weeks skipped");
  assert.ok(!nx.recurrence.paused); assert.strictEqual(nx.status, "next");
  const ex = E.resumeNext(Object.assign({}, r.task, { recurrence: Object.assign({}, rule, { strategy: "exact" }) }), { now, newId });
  assert.strictEqual(ex.due, "2026-11-19", "exact strategy also lands on or after today");
  const unpaused = E.complete(Object.assign({}, task, { recurrence: Object.assign({}, rule, { paused: false }) }), { now, newId });
  assert.ok(unpaused.next, "a running series still creates the next instance");
});
t("detachOccurrence: one-off task + series moves on", () => {
  const task = T({ title: "Report", due: "2026-11-16", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 3 }, reminders: [{ id: "r1", type: "abs", at: "2026-11-16T09:00" }] });
  let k = 0; const r = E.detachOccurrence(task, { now, newId: () => "d" + (++k) });
  assert.strictEqual(r.task.recurrence, null); assert.strictEqual(r.task.due, "2026-11-16"); assert.strictEqual(r.task.id, task.id);
  assert.strictEqual(r.next.due, "2026-11-23"); assert.strictEqual(r.next.recurrence.occurrence, 4);
  assert.strictEqual(r.next.reminders[0].at, "2026-11-23T09:00");
  const last = E.detachOccurrence(Object.assign({}, task, { recurrence: Object.assign({}, task.recurrence, { ends: { type: "after", count: 3 } }) }), { now, newId: () => "e" });
  assert.strictEqual(last.next, null);
});
console.log(`bench-engine: ${n} tests passed`);
