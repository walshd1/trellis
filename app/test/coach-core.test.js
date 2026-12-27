/* The coach's pure rules (js/review/coach-core.js, CoachCore), ids COA-xx: the Eisenhower quadrant and what the due date
 * says about urgency, unsorted tasks, the vital few, the day plan's shapes and capacity check, the one task to do now and
 * its reasons, quick wins, stuck tasks, if-then plans, which tasks suit an AI assistant, estimates against tracked time,
 * peak hours, the observations (and that hidden ones stay hidden), the quiz and tidying of the stored state.
 * Run: node app/test/coach-core.test.js */
"use strict";
const assert = require("node:assert/strict");
const C = require("../js/review/coach-core.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const TODAY = "2026-11-16", NOW = Date.parse("2026-11-16T10:00:00Z"), DAY = 864e5;
let seq = 0;
const task = (title, o = {}) => Object.assign({ id: "t" + ++seq, title, status: "next", tags: [], createdAt: NOW - 5 * DAY, updatedAt: NOW - DAY }, o);

ok("COA-01 the quadrant comes from the tags urgent and important; sortTags keeps the other tags", () => {
  assert.equal(C.quadrant(task("a", { tags: ["urgent", "important"] })), "do");
  assert.equal(C.quadrant(task("a", { tags: ["important"] })), "plan");
  assert.equal(C.quadrant(task("a", { tags: ["urgent"] })), "delegate");
  assert.equal(C.quadrant(task("a", { tags: ["home"] })), "drop");
  assert.deepEqual(C.sortTags({ tags: ["home", "urgent"] }, true, false), ["home", "important"]);
  assert.deepEqual(C.sortTags({ tags: ["important", "x"] }, false, false), ["x"]);
  assert.deepEqual(C.sortTags({}, true, true), ["important", "urgent"]);
});

ok("COA-02 urgency is read from the due date: overdue, within three days, later, or none", () => {
  assert.deepEqual(C.urgency({ due: "2026-11-10" }, TODAY), { kind: "overdue", days: -6 });
  assert.deepEqual(C.urgency({ due: "2026-11-16T09:00" }, TODAY), { kind: "soon", days: 0 });
  assert.equal(C.urgency({ due: "2026-11-19" }, TODAY).kind, "soon");
  assert.deepEqual(C.urgency({ due: "2026-11-20" }, TODAY), { kind: "later", days: 4 });
  assert.deepEqual(C.urgency({}, TODAY), { kind: "none", days: null });
});

ok("COA-03 unsorted: active tasks with neither tag, not kept before, oldest first, capped", () => {
  const ts = [task("new", { createdAt: NOW }), task("old", { createdAt: NOW - 90 * DAY }), task("tagged", { tags: ["important"] }), task("done", { status: "done" }), task("someday", { status: "someday" }), task("ref", { status: "reference" }), task("gone", { deletedAt: 1 }), task("kept")];
  assert.deepEqual(C.unsorted(ts, { [ts[7].id]: TODAY }).map(t => t.title), ["old", "new"]);
  assert.deepEqual(C.unsorted(ts, {}, 1).map(t => t.title), ["old"]);
  assert.deepEqual(C.unsorted(ts, { __proto__: 1 }).length, 3, "a stored key from elsewhere does not hide a task");
});

ok("COA-04 the vital few: a fifth, at least one, at most ten; the projects holding 80% of finished work", () => {
  assert.deepEqual([0, 1, 4, 10, 23, 200].map(C.vitalQuota), [0, 1, 1, 2, 5, 10]);
  const done = (p, k, age = 1) => Array.from({ length: k }, () => task("d", { status: "done", projectId: p, completedAt: NOW - age * DAY }));
  const v = C.vitalProjects([...done("A", 12), ...done("B", 5), ...done("C", 2), ...done(null, 1), ...done("old", 30, 45), task("deleted", { completedAt: NOW, deletedAt: 1 })], NOW);
  assert.equal(v.total, 20); assert.deepEqual(v.projects.map(p => [p.id, p.n]), [["A", 12], ["B", 5], ["C", 2], [null, 1]]);
  assert.equal(v.top, 2); assert.equal(v.share, 0.85);
  assert.deepEqual(C.vitalProjects([], NOW), { total: 0, projects: [], top: 0, share: 0 });
});

ok("COA-05 candidates: ready work only, heaviest first; the weight counts dates, importance, priority, postponements", () => {
  const ts = [task("plain"), task("overdue", { due: "2026-11-01" }), task("important", { tags: ["important"] }), task("waiting", { status: "waiting" }), task("later", { start: "2026-12-01" }), task("someday", { status: "someday" }), task("pushed", { pushCount: 4 })];
  assert.deepEqual(C.candidates(ts, TODAY).map(t => t.title), ["overdue", "important", "pushed", "plain"]);
  assert.ok(C.weight(task("p", { priority: 5 }), TODAY) > C.weight(task("p"), TODAY));
  assert.equal(C.candidates(ts, TODAY, 2).length, 2);
  assert.deepEqual(C.candidates([task("captured", { status: "inbox", due: "2026-11-01", priority: 5 }), task("clarified")], TODAY).map(t => t.title), ["clarified", "captured"], "Inbox items come after clarified tasks, however heavy");
});

ok("COA-06 what now: one task with its reasons; skipped ones are passed over; none left is null", () => {
  const a = task("Pay the invoice", { due: "2026-11-15", tags: ["important"], estimate: 5, pushCount: 3, priority: 4, focused: true }), b = task("Other");
  const w = C.whatNow([b, a], TODAY);
  assert.equal(w.t.id, a.id); assert.deepEqual(w.reasons, ["overdue", "important", "priority", "postponed", "focused", "quick"]); assert.equal(w.left, 1);
  assert.equal(C.whatNow([b, a], TODAY, [a.id]).t.id, b.id);
  assert.deepEqual(C.whatNow([b, a], TODAY, [a.id]).reasons, []);
  assert.equal(C.whatNow([b, a], TODAY, [a.id, b.id]), null);
  assert.equal(C.whatNow([], TODAY), null);
});

ok("COA-07 day plans: the slots of each shape, sizes from estimates, a proposal without repeats, the frog", () => {
  assert.deepEqual(C.slots("135"), [{ slot: "big", n: 1 }, { slot: "medium", n: 3 }, { slot: "small", n: 5 }]);
  assert.deepEqual(C.slots("six"), [{ slot: "ranked", n: 6 }]); assert.deepEqual(C.slots("nope"), C.slots("135"));
  assert.deepEqual([{ estimate: 120 }, { estimate: 90 }, { estimate: 45 }, { estimate: 10 }, {}].map(C.sizeOf), ["big", "big", "medium", "small", "small"]);
  const ts = [task("big1", { estimate: 120 }), task("big2", { estimate: 200 }), ...Array.from({ length: 4 }, (_, i) => task("m" + i, { estimate: 45 })), ...Array.from({ length: 7 }, (_, i) => task("s" + i, { estimate: 10 }))];
  const p = C.propose("135", ts, TODAY);
  assert.deepEqual([p.big.length, p.medium.length, p.small.length], [1, 3, 5]);
  const ids = [...p.big, ...p.medium, ...p.small]; assert.equal(new Set(ids).size, ids.length, "no task twice");
  assert.equal(C.propose("six", ts, TODAY).ranked.length, 6);
  const few = C.propose("135", [task("only", { estimate: 10 }), task("two")], TODAY);
  assert.deepEqual([few.big.length, few.medium.length + few.small.length], [0, 2], "a small task never fills the big slot");
  const dreaded = task("Tax return", { pushCount: 5, tags: ["important"], estimate: 120 });
  assert.equal(C.frog([...ts, dreaded], TODAY).id, dreaded.id);
  const f = C.propose("frog", [...ts, dreaded], TODAY); assert.deepEqual(f.frog, [dreaded.id]); assert.equal(f.after.length, 2); assert.ok(!f.after.includes(dreaded.id));
  assert.equal(C.frog([], TODAY), null);
});

ok("COA-08 capacity: estimates against the hours of the day, corrected by how long tasks really take", () => {
  const ts = [{ estimate: 120 }, { estimate: 90 }, {}];
  assert.deepEqual(C.capacity(ts, 6), { minutes: 210, real: 210, room: 360, unknown: 1, over: false });
  assert.deepEqual(C.capacity(ts, 4, 1.6), { minutes: 210, real: 336, room: 240, unknown: 1, over: true });
  assert.equal(C.capacity(ts, 0).room, 360, "no hours set: six"); assert.equal(C.capacity(ts, 6, 0).real, 210);
});

ok("COA-09 quick wins are tasks of five minutes or less; stuck tasks were postponed often or sat untouched", () => {
  const ts = [task("q5", { estimate: 5 }), task("q2", { estimate: 2 }), task("q6", { estimate: 6 }), task("none"), task("waiting", { estimate: 1, status: "waiting" })];
  assert.deepEqual(C.quickWins(ts, TODAY).map(t => t.title), ["q2", "q5"]);
  const st = C.stuck([task("pushed", { pushCount: 3 }), task("pushed more", { pushCount: 6 }), task("stale", { createdAt: NOW - 60 * DAY, updatedAt: NOW - 30 * DAY }), task("old but touched", { createdAt: NOW - 60 * DAY, updatedAt: NOW - DAY }), task("fresh"), task("parked", { pushCount: 9, status: "someday" })], TODAY, NOW);
  assert.deepEqual(st.map(x => [x.t.title, x.pushed]), [["pushed more", 6], ["pushed", 3], ["stale", 0]]);
  assert.equal(st[2].age, 60);
});

ok("COA-10 an if-then plan needs both halves and is tidied", () => {
  assert.equal(C.ifThen(" I finish my coffee, ", "open the file. "), "If I finish my coffee, then I will open the file.");
  assert.equal(C.ifThen("x", ""), ""); assert.equal(C.ifThen("", "y"), ""); assert.equal(C.ifThen(null, undefined), "");
  assert.equal(C.ifThen("a", "b", ["Wenn", "dann werde ich"]), "Wenn a, dann werde ich b.");
});

ok("COA-11 AI fit is a guess from the title: a draft, a part, a person's job, or unknown; private words are flagged", () => {
  assert.deepEqual(C.aiFit({ title: "Draft the newsletter" }), { fit: "good", why: ["draft"], care: false });
  assert.equal(C.aiFit({ title: "Summarise the meeting notes" }).fit, "good");
  assert.deepEqual(C.aiFit({ title: "Write the agenda for the meeting with Ana" }).fit, "partly");
  assert.deepEqual(C.aiFit({ title: "Call the dentist" }), { fit: "poor", why: ["human"], care: false });
  assert.deepEqual(C.aiFit({ title: "Review the text of the contract" }), { fit: "good", why: ["draft", "private"], care: true });
  assert.equal(C.aiFit({ title: "Zahnarzt anrufen" }).fit, "unknown"); assert.equal(C.aiFit({}).fit, "unknown"); assert.equal(C.aiFit(null).fit, "unknown");
  assert.equal(C.aiFit({ title: "Redraft" }).fit, "unknown", "whole words only");
  const sp = C.aiSplit([task("Draft a reply to Sam"), task("Buy milk"), task("Thing"), task("Outline the talk", { status: "done" })], TODAY);
  assert.deepEqual([sp.good.map(t => t.title), sp.partly.length, sp.poor.map(t => t.title)], [["Draft a reply to Sam"], 0, ["Buy milk"]]);
  assert.equal(C.aiPrompt({ title: " Draft the plan ", notes: "Budget is 500.\n" }, ["Help with:", "Known:", "Ask first."]), "Help with: Draft the plan\n\nKnown:\nBudget is 500.\n\nAsk first.");
  assert.equal(C.aiPrompt({ title: "X" }, ["A", "B", "C"]), "A X\n\nC");
  assert.ok(C.aiPrompt({ title: "X", notes: "n".repeat(9000) }, ["A", "B", "C"]).length < 4100, "long notes are cut");
});

ok("COA-12 calibration needs five finished tasks with an estimate and tracked time; the ratio is the median", () => {
  const done = (e, s) => task("d", { status: "done", completedAt: NOW, estimate: e, timeSpent: s });
  assert.deepEqual(C.calibration([done(10, 20), done(10, 15)]), { n: 2, ratio: 0, over: 1 });
  const c = C.calibration([done(10, 10), done(10, 12), done(10, 16), done(10, 20), done(10, 40), done(10, 0), done(0, 10), done(10, 5000), task("open", { estimate: 10, timeSpent: 99 })]);
  assert.deepEqual(c, { n: 5, ratio: 1.6, over: 0.8 });
});

ok("COA-13 peak hours: the three hours in a row most tasks were finished in, with twenty or more", () => {
  const at = h => task("d", { status: "done", completedAt: NOW - DAY + h * 36e5 });
  const hourOf = ms => new Date(ms).getUTCHours();
  assert.equal(C.peakHours(Array.from({ length: 19 }, () => at(0)), NOW, hourOf), null);
  const ts = [...Array.from({ length: 12 }, (_, i) => at(i % 3)), ...Array.from({ length: 8 }, (_, i) => at(8 + (i % 6)))]; // completedAt hours 10, 11, 12 (twelve tasks) and 18 to 23
  const p = C.peakHours(ts, NOW, hourOf);
  assert.equal(p.n, 20); assert.equal(p.from, 10); assert.equal(p.share, 0.6);
});

ok("COA-14 observations: plain statements with their numbers, heaviest first; hidden ones stay away until their day", () => {
  const ts = [...Array.from({ length: 12 }, (_, i) => task("inbox" + i, { status: "inbox" })), ...Array.from({ length: 4 }, (_, i) => task("late" + i, { due: "2026-11-0" + (i + 1) })), task("Tax return", { pushCount: 5 }), ...Array.from({ length: 3 }, (_, i) => task("q" + i, { estimate: 3 }))];
  const s = { tasks: ts, today: TODAY, now: NOW, settings: {} };
  const obs = C.observations(s); const ids = obs.map(o => o.id);
  assert.deepEqual(ids, ["inbox", "overdue", "stuck", "noPlanToday", "unsorted", "review", "quick"]);
  assert.deepEqual([obs[1].n, obs[1].oldest, obs[1].session], [4, 15, "sort"]); assert.deepEqual([obs[0].n, obs[0].route], [12, "inbox"]);
  assert.equal(obs[2].title, "Tax return"); assert.equal(obs[2].pushed, 5); assert.equal(obs[2].session, "unstick");
  for (let i = 1; i < obs.length; i++) assert.ok(obs[i - 1].w >= obs[i].w);
  const hidden = C.observations(Object.assign({}, s, { settings: { coach: { hide: { overdue: "2026-11-23", inbox: "2026-11-16" }, planned: TODAY }, lastReview: "2026-11-14" } })).map(o => o.id);
  assert.deepEqual(hidden, ["inbox", "stuck", "unsorted", "quick"], "overdue hidden until the 23rd; inbox's day has come; planned today; reviewed two days ago");
  assert.deepEqual(C.observations({ tasks: [], today: TODAY, now: NOW, settings: {} }), [], "an empty list says nothing");
  const full = C.observations({ tasks: [task("a", { due: TODAY, estimate: 240 }), task("b", { focused: true, estimate: 200 }), task("c", { myDay: TODAY, estimate: 60 })], today: TODAY, now: NOW, settings: { coach: { hours: 6 } } });
  assert.deepEqual([full[0].id, full[0].n, full[0].real, full[0].room], ["tooMuch", 3, 500, 360]);
  assert.ok(!JSON.stringify(obs).match(/streak|missed/i), "nothing counts streaks or missed days");
});

ok("COA-15 the quiz recommends at most three methods, best first; no answers, no advice", () => {
  assert.deepEqual(C.recommend({ trouble: "starting", day: "open", style: "simple" }).map(r => r.id), ["frog", "six", "pomodoro"]);
  assert.deepEqual(C.recommend({ trouble: "toomuch" }).map(r => r.id), ["pareto", "135", "eisenhower"]);
  assert.deepEqual(C.recommend({}), []); assert.deepEqual(C.recommend(null), []); assert.deepEqual(C.recommend({ trouble: "__proto__" }), []);
  Object.values(C.QUIZ).forEach(q => Object.values(q).forEach(a => Object.keys(a).forEach(m => assert.ok(C.METHODS.includes(m), m))));
});

ok("COA-16 tidy drops kept-task ids of closed tasks and hidden observations whose day has come, and changes nothing else", () => {
  const co = { sorted: { a: "2026-11-01", b: "2026-11-01", c: "2026-11-01" }, hide: { inbox: "2026-11-16", overdue: "2026-11-20" }, hours: 5, shape: "six" };
  const out = C.tidy(co, { a: task("a"), b: task("b", { status: "done" }) }, TODAY);
  assert.deepEqual(out, { sorted: { a: "2026-11-01" }, hide: { overdue: "2026-11-20" }, hours: 5, shape: "six" });
  assert.deepEqual(co.sorted.b, "2026-11-01", "the input is not changed");
  assert.deepEqual(C.tidy(undefined, {}, TODAY), { sorted: {}, hide: {} });
});

console.log(`coach-core.test.js: ${n} checks passed`);
