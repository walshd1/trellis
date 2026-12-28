/* The task engine (js/core/engine.js) in Node: next-action rules (start dates, sequential projects and sections, the
 * waiting head, focus sections), recurring tasks without a start, edit rules, the task lifecycle, inverse relations,
 * completion and the schema migration. Run: node app/test/engine.test.js */
const assert = require("node:assert");
const E = require("../js/core/engine.js");
let n = 0; const t = (name, fn) => { fn(); n++; };
const now = new Date(2026, 10, 15, 10, 0); // Sun 15 Nov 2026 10:00
const c = E.ctxOf(now, { priorities: true });
const T = (o) => Object.assign({ id: Math.random().toString(36).slice(2), title: "x", status: "next", createdAt: 1, updatedAt: now.getTime() }, o);

t("start passed rules", () => {
  assert.ok(E.startPassed(T({ start: "2026-11-15" }), c));
  assert.ok(!E.startPassed(T({ start: "2026-11-15T11:00" }), c));
  assert.ok(E.startPassed(T({ start: "2026-11-15T09:59" }), c));
  assert.ok(!E.startPassed(T({ start: "2026-11-16" }), c));
});
t("sequential across sections", () => {
  const p = { id: "p", flow: "seq-all", sections: [{ id: "s1" }, { id: "s2" }] };
  const a = T({ projectId: "p", sectionId: "s2", order: 0 }), b = T({ projectId: "p", sectionId: "s1", order: 5 }), d = T({ projectId: "p", order: 0 });
  const later = E.laterInSequence(p, [a, b, d]);
  assert.ok(!later.has(b.id)); assert.ok(later.has(a.id)); assert.ok(later.has(d.id));
});
t("waiting head holds slot", () => {
  const p = { id: "p", flow: "seq-all", sections: [] };
  const w = T({ projectId: "p", status: "waiting", order: 0 }), nx = T({ projectId: "p", order: 1 });
  assert.ok(E.laterInSequence(p, [w, nx]).has(nx.id));
  assert.ok(!E.isAvailable(nx, c, E.laterInSequence(p, [w, nx])));
});
t("seq within sections + per-section", () => {
  const p = { id: "p", flow: "seq-section", sections: [{ id: "s1" }, { id: "s2" }] };
  const a = T({ projectId: "p", sectionId: "s1", order: 0 }), b = T({ projectId: "p", sectionId: "s1", order: 1 }), d = T({ projectId: "p", sectionId: "s2", order: 0 });
  const l = E.laterInSequence(p, [a, b, d]); assert.deepStrictEqual([l.has(a.id), l.has(b.id), l.has(d.id)], [false, true, false]);
  const q = { id: "p", flow: "per-section", sections: [{ id: "s1", flow: "sequential" }, { id: "s2", flow: "parallel" }] };
  const e = T({ projectId: "p", sectionId: "s2", order: 1 }); const f = T({ projectId: "p", order: 3 }), g = T({ projectId: "p", order: 4 });
  const l2 = E.laterInSequence(q, [a, b, d, e, f, g]); assert.deepStrictEqual([l2.has(b.id), l2.has(e.id), l2.has(g.id)], [true, false, false]);
});
t("recurring without start hidden until due/review", () => {
  assert.ok(!E.isAvailable(T({ recurrence: { freq: "day" }, due: "2026-11-17" }), c));
  assert.ok(E.isAvailable(T({ recurrence: { freq: "day" }, due: "2026-11-15" }), c));
  assert.ok(E.isAvailable(T({ due: "2026-12-17" }), c));
});
t("focus sections", () => {
  const ts = [
    T({ id: "f", focused: true }), T({ id: "q", focused: true, start: "2026-11-18" }),
    T({ id: "od", due: "2026-11-10" }), T({ id: "st", start: "2026-11-15" }), T({ id: "lt", start: "2026-11-15T15:00" }),
    T({ id: "n1", due: "2026-12-01" }), T({ id: "n2" }), T({ id: "n3", due: "2027-03-01" }),
    T({ id: "rv", status: "waiting", reviewAt: "2026-11-14" }), T({ id: "up", start: "2026-11-19" }),
  ];
  const s = E.focusSections(ts, {}, c);
  assert.deepStrictEqual(s.focus.map(x => x.id), ["f"]); assert.deepStrictEqual(s.queued.map(x => x.id), ["q"]);
  assert.deepStrictEqual(s.today.map(x => x.id), ["od", "st"]); assert.deepStrictEqual(s.laterToday.map(x => x.id), ["lt"]);
  assert.deepStrictEqual(s.next.map(x => x.id), ["n1", "n2", "n3"]);
  assert.deepStrictEqual(s.reviewDue.map(x => x.id), ["rv"]); assert.deepStrictEqual(s.upcoming.map(x => x.task.id), ["up"]);
});
t("edit rules", () => {
  const p = T({ status: "inbox" }); const q = Object.assign({}, p, { start: "2026-11-20" });
  assert.strictEqual(E.applyEditRules(p, q, false).status, "next");
  const q2 = Object.assign({}, p, { start: "2026-11-20", status: "someday" }); assert.strictEqual(E.applyEditRules(p, q2, true).status, "someday");
  const f = Object.assign({}, p, { focused: true }); assert.strictEqual(E.applyEditRules(p, f, false).status, "next");
  const back = Object.assign(T({ focused: true }), { status: "inbox" }); assert.strictEqual(E.applyEditRules(T({ focused: true }), back, true).focused, false);
  const d1 = T({ due: "2026-11-20" }); const d2 = Object.assign({}, d1, { due: "2026-11-22" }); assert.strictEqual(E.applyEditRules(d1, d2).pushCount, 1);
  const r = T({ due: "2026-11-20", relStart: { amount: -2, unit: "day" } }); assert.strictEqual(E.applyEditRules(null, r).start, "2026-11-18");
  const r2 = T({ due: "2026-11-20T15:00", relStart: { amount: -3, unit: "hour" } }); assert.strictEqual(E.applyEditRules(null, r2).start, "2026-11-20T12:00");
});
t("lifecycle", () => {
  const ts = [T({ id: "a", status: "done", completedAt: now.getTime() - 8 * 864e5 }), T({ id: "b", status: "done", completedAt: now.getTime() - 2 * 864e5 }), T({ id: "c", deletedAt: now.getTime() - 91 * 864e5 }), T({ id: "d", deletedAt: now.getTime() - 31 * 864e5 })];
  const l = E.lifecycle(ts, {}, now, {}); assert.deepStrictEqual(l.archive, ["a"]); assert.deepStrictEqual(l.purge, ["c"], "Trash keeps items 90 days by default (Mindwtr)");
  assert.deepStrictEqual(E.lifecycle(ts, {}, now, { trashDays: 30 }).purge, ["c", "d"]);
  assert.deepStrictEqual(E.lifecycle(ts, {}, now, { autoArchiveDays: null }).archive, []);
});
t("relations inverse", () => {
  const [a, b] = E.relate(T({ id: "a" }), T({ id: "b" }), "blocking");
  assert.deepStrictEqual(b.relations, [{ kind: "blocked", taskId: "a" }]);
  assert.ok(E.isBlocked(b, { a, b }));
  const [a2, b2] = E.unrelate(a, b, "blocking"); assert.strictEqual(a2.relations.length + b2.relations.length, 0);
});
t("complete non-recurring", () => {
  const r = E.complete(T({ focused: true }), { now, newId: () => "z" });
  assert.strictEqual(r.task.status, "done"); assert.strictEqual(r.task.focused, false); assert.strictEqual(r.next, null);
});
t("migration", () => {
  const st = { tasks: { a: { id: "a", title: "x", due: "2026-11-20", dueTime: "17:00", priority: 1, labels: ["fin"], repeat: { every: 1, unit: "weekday" }, remindAt: "2026-11-20T16:00", waitingOn: "Sam", energy: "med", bucket: "Doing", projectId: "p" } },
    projects: { p: { id: "p", name: "P", area: "Home", buckets: ["To do", "Doing", "Done"], view: "kanban", status: "active" } }, settings: { labels: [{ name: "fin", color: "#f00" }] } };
  let i = 0; const m = E.migrateAll(st, () => "id" + i++);
  const a = m.tasks.a; assert.strictEqual(a.due, "2026-11-20T17:00"); assert.strictEqual(a.priority, 4); assert.deepStrictEqual(a.tags, ["fin"]);
  assert.deepStrictEqual(a.recurrence.byDay, [1, 2, 3, 4, 5]); assert.strictEqual(a.reminders[0].at, "2026-11-20T16:00"); assert.strictEqual(a.assignee, "Sam"); assert.strictEqual(a.energy, "medium");
  const p = m.projects.p; assert.strictEqual(m.settings.areas[0].name, "Home"); assert.strictEqual(p.areaId, m.settings.areas[0].id); assert.strictEqual(p.viewId, "v-kanban");
  assert.strictEqual(a.buckets["v-kanban"], "b1"); assert.strictEqual(m.settings.tagColors.fin, "#f00");
});
console.log(`engine: ${n} tests passed`);
