/* Engine rules behind the Things / OmniFocus planning features (js/tasks/planning.js): project defer dates, sequential action
   groups, Things Anytime and This Evening, availability modes, repeating-project dates. Run: node test/plan-engine.test.js */
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js");
const E = require("../js/core/engine.js");
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.log("FAIL:", name); throw e; } };
const now = new Date(2026, 10, 16, 10, 0); // Mon 16 Nov 2026 10:00
const c = E.ctxOf(now, {});
let seq = 0; const T = o => Object.assign({ id: "t" + (++seq), title: "x", status: "next", createdAt: seq, relations: [] }, o);
const sub = (par, ...kids) => { kids.forEach(k => { par.relations.push({ kind: "subtask", taskId: k.id }); k.relations.push({ kind: "parenttask", taskId: par.id }); }); };

t("project defer date holds back its tasks (and sub-projects') until that day", () => {
  const projects = { p: { id: "p", start: "2026-12-01", flow: "parallel" }, q: { id: "q", parentId: "p", flow: "parallel" }, r: { id: "r", start: "2026-11-16" } };
  const a = T({ projectId: "p" }), b = T({ projectId: "q" }), d = T({ projectId: "r" });
  const later = E.laterMap(projects, [a, b, d], c);
  assert.strictEqual(later.deferred.get(a.id), "2026-12-01");
  assert.strictEqual(later.deferred.get(b.id), "2026-12-01");
  assert.ok(!later.deferred.has(d.id), "a start date of today does not defer");
  assert.ok(!E.isAvailable(a, c, later) && !E.isAvailable(b, c, later) && E.isAvailable(d, c, later));
  assert.strictEqual(E.surfaceDate(a, c, later), "2026-12-01");
  const onDay = E.ctxOf(new Date(2026, 11, 1, 9), {});
  assert.ok(E.isAvailable(a, onDay, E.laterMap(projects, [a, b, d], onDay)));
});
t("Focus sections leave deferred-project tasks out of Today/Next and list them in Upcoming within a week", () => {
  const projects = { p: { id: "p", start: "2026-11-20" } };
  const a = T({ projectId: "p", title: "later" });
  const f = E.focusSections([a], projects, c);
  assert.ok(!f.next.includes(a) && !f.today.includes(a));
  assert.deepStrictEqual(f.upcoming.map(x => [x.task.id, x.day]), [[a.id, "2026-11-20"]]);
});
t("sequential action group: only the first open child is available", () => {
  const par = T({ sequential: true }), k1 = T({}), k2 = T({}), k3 = T({ status: "done" }), k4 = T({});
  sub(par, k3, k1, k2, k4);
  const later = E.laterMap({}, [par, k1, k2, k3, k4], c);
  assert.ok(!later.has(k1.id) && later.has(k2.id) && later.has(k4.id) && !later.has(k3.id));
  assert.ok(E.isAvailable(k1, c, later) && !E.isAvailable(k2, c, later));
  par.sequential = false;
  assert.ok(!E.laterMap({}, [par, k1, k2, k3, k4], c).has(k2.id), "parallel group: all children available");
});
t("a sequential group works inside a parallel project", () => {
  const projects = { p: { id: "p", flow: "parallel" } };
  const par = T({ projectId: "p", sequential: true }), a = T({ projectId: "p" }), b = T({ projectId: "p" }), other = T({ projectId: "p" });
  sub(par, a, b);
  const later = E.laterMap(projects, [par, a, b, other], c);
  assert.ok(E.isAvailable(a, c, later) && !E.isAvailable(b, c, later) && E.isAvailable(other, c, later));
});
t("Things Anytime excludes a later When (planned) day; This Evening rolls forward while open", () => {
  const later = E.laterMap({}, [], c);
  assert.ok(E.isAnytime(T({}), c, later));
  assert.ok(E.isAnytime(T({ planned: "2026-11-16" }), c, later));
  assert.ok(!E.isAnytime(T({ planned: "2026-11-17" }), c, later));
  assert.ok(E.isAvailable(T({ planned: "2026-11-17" }), c, later), "Next keeps OmniFocus planned semantics (never hides)");
  assert.ok(E.eveningOn(T({ evening: "2026-11-15" }), c.today));
  assert.ok(!E.eveningOn(T({ evening: "2026-11-17" }), c.today));
  assert.ok(!E.eveningOn(T({ evening: "2026-11-16", status: "done" }), c.today));
});
t("availability modes: available / remaining / first available / all", () => {
  const projects = { p: { id: "p", flow: "parallel" } };
  const a = T({ projectId: "p", order: 2 }), b = T({ projectId: "p", order: 1 }), d = T({ projectId: "p", start: "2026-12-01" }), w = T({ projectId: "p", status: "waiting" }), x = T({ projectId: "p", status: "done" }), s = T({});
  const list = [a, b, d, w, x, s]; const later = E.laterMap(projects, list, c);
  assert.deepStrictEqual(E.availabilityFilter(list, "available", c, later, projects).map(q => q.id), [a.id, b.id, s.id]);
  assert.deepStrictEqual(E.availabilityFilter(list, "remaining", c, later, projects).map(q => q.id), [a.id, b.id, d.id, w.id, s.id]);
  assert.deepStrictEqual(E.availabilityFilter(list, "first", c, later, projects).map(q => q.id), [b.id, s.id]);
  assert.strictEqual(E.availabilityFilter(list, "all", c, later, projects).length, 6);
});
t("repeating project dates: fixed schedule and after completion", () => {
  const p = { id: "p", start: "2026-11-01", due: "2026-11-30", recurrence: { freq: "month", interval: 1, strategy: "strict", ends: { type: "never" } } };
  const r = E.projectNextDates(p, { now });
  assert.deepStrictEqual([r.start, r.due, r.occurrence, r.ended], ["2026-12-01", "2026-12-30", 2, false]);
  assert.strictEqual(r.delta, 30 * 1440);
  const f = E.projectNextDates(Object.assign({}, p, { recurrence: { freq: "week", interval: 2, strategy: "fluid", ends: { type: "never" } } }), { now });
  assert.strictEqual(f.due, "2026-11-30");
  const undated = E.projectNextDates({ id: "u", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } } }, { now });
  assert.deepStrictEqual([undated.start, undated.delta], ["2026-11-23", null]);
  const ended = E.projectNextDates(Object.assign({}, p, { recurrence: { freq: "month", interval: 1, strategy: "strict", occurrence: 3, ends: { type: "after", count: 3 } } }), { now });
  assert.ok(ended.ended);
  assert.strictEqual(E.projectNextDates({ id: "n" }, { now }), null);
});
t("defer-another tasks complete into the next instance with defer counted from completion", () => {
  const task = T({ start: "2026-11-08", due: "2026-11-10", recurrence: { freq: "week", interval: 1, strategy: "defer", ends: { type: "never" } } });
  let k = 0; const r = E.complete(task, { now, newId: () => "n" + (++k) });
  assert.deepStrictEqual([r.next.start, r.next.due], ["2026-11-23", "2026-11-25"]);
});
console.log(`plan-engine: ${n} tests passed`);
