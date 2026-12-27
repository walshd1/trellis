/* The coach's pure rules (js/review/coach-core.js, CoachCore), ids COA-xx: the Eisenhower quadrant and what the due date
 * says about urgency, unsorted tasks, the vital few, the day plan's shapes and capacity check, the one task to do now and
 * its reasons, quick wins, stuck tasks, if-then plans, which tasks suit an AI assistant, estimates against tracked time,
 * peak hours, the observations (and that hidden ones stay hidden), the quiz and tidying of the stored state; vague
 * titles, the limit on started tasks, slack in the day, Waiting For without a follow-up date, Someday tasks to look at
 * again, a limit on the list, and what the record of used techniques says (evidence, outcomes).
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
  assert.deepEqual(ids, ["inbox", "overdue", "stuck", "noPlanToday", "unsorted", "vague", "review", "quick"]);
  assert.deepEqual([obs[1].n, obs[1].oldest, obs[1].session], [4, 15, "sort"]); assert.deepEqual([obs[0].n, obs[0].route], [12, "inbox"]);
  assert.equal(obs[2].title, "Tax return"); assert.equal(obs[2].pushed, 5); assert.equal(obs[2].session, "unstick");
  for (let i = 1; i < obs.length; i++) assert.ok(obs[i - 1].w >= obs[i].w);
  const hidden = C.observations(Object.assign({}, s, { settings: { coach: { hide: { overdue: "2026-11-23", inbox: "2026-11-16" }, planned: TODAY }, lastReview: "2026-11-14" } })).map(o => o.id);
  assert.deepEqual(hidden, ["inbox", "stuck", "unsorted", "vague", "quick"], "overdue hidden until the 23rd; inbox's day has come; planned today; reviewed two days ago");
  assert.deepEqual(C.observations({ tasks: [], today: TODAY, now: NOW, settings: {} }), [], "an empty list says nothing");
  const full = C.observations({ tasks: [task("a", { due: TODAY, estimate: 240 }), task("b", { focused: true, estimate: 200 }), task("c", { myDay: TODAY, estimate: 60 })], today: TODAY, now: NOW, settings: { coach: { hours: 6 } } });
  assert.deepEqual([full[0].id, full[0].n, full[0].real, full[0].room], ["tooMuch", 3, 500, 252], "the day counts at 70%: the rest is slack");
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

ok("COA-17 what now follows the energy reported: low picks something small, high the task put off most", () => {
  const big = task("Tax return", { estimate: 120, pushCount: 4, tags: ["important"], due: "2026-11-10" }), small = task("Reply to Ana", { estimate: 10 }), other = task("Plain");
  assert.equal(C.whatNow([big, small, other], TODAY).t.id, big.id);
  const low = C.whatNow([big, small, other], TODAY, [], "low"); assert.equal(low.t.id, small.id); assert.equal(low.reasons[0], "lowEnergy");
  const high = C.whatNow([small, other, task("Dreaded", { pushCount: 3 }), big], TODAY, [big.id], "high"); assert.equal(high.t.title, "Dreaded"); assert.equal(high.reasons[0], "highEnergy");
  assert.deepEqual(C.whatNow([other], TODAY, [], "high").reasons, [], "no frog worth the name: the usual pick, no claim");
  assert.equal(C.whatNow([big], TODAY, [], "low").t.id, big.id, "only a big task: it is still offered");
  assert.equal(C.whatNow([big, small], TODAY, [], "ok").t.id, big.id);
});

ok("COA-18 a run of focus adds sessions that follow each other; a break of ten minutes ends it", () => {
  const at = (minAgo, minutes) => ({ start: NOW - minAgo * 60000, minutes });
  assert.equal(C.focusRun([at(60, 25), at(30, 25)], NOW), 50, "two sessions, five minutes apart, the last ended five minutes ago");
  assert.equal(C.focusRun([at(120, 50), at(30, 25)], NOW), 25, "forty minutes between them: only the last counts");
  assert.equal(C.focusRun([at(60, 45)], NOW), 0, "ended fifteen minutes ago: that was a break");
  assert.equal(C.focusRun([], NOW), 0); assert.equal(C.focusRun(null, NOW), 0); assert.equal(C.focusRun([{ start: NOW + 5, minutes: 9 }, null], NOW), 0);
});

ok("COA-19 nudges: a break, the night, the close of the day, a slipped plan without blame, energy, a fresh start", () => {
  const dayOf = m => new Date(m).toISOString().slice(0, 10);
  const base = { tasks: [], today: TODAY, now: NOW, hour: 10, weekday: 3, dom: 16, settings: {}, sessions: [], dayOf };
  const ids = o => C.nudges(Object.assign({}, base, o)).map(n => n.id);
  assert.deepEqual(ids({}), ["energy"], "a quiet morning: only the energy question");
  assert.deepEqual(ids({ settings: { coach: { energy: { day: TODAY, level: "ok" } } } }), []);
  assert.deepEqual(ids({ settings: { coach: { energy: { day: "2026-11-15", level: "low" } } } }), ["energy"], "yesterday's answer does not count");
  const run = [{ start: NOW - 56 * 60000, minutes: 52 }];
  const br = C.nudges(Object.assign({}, base, { sessions: run }))[0]; assert.deepEqual([br.id, br.minutes, br.session, br.nudge], ["break", 52, "reset", true]);
  assert.deepEqual(ids({ sessions: run, settings: { coach: { snooze: { break: NOW + 1, energy: NOW + 1 } } } }), [], "put off");
  assert.deepEqual(ids({ sessions: run, settings: { coach: { snooze: { break: NOW - 1, energy: NOW + 1 } } } }), ["break"], "the snooze is over");
  assert.deepEqual(ids({ sessions: run, hour: 23, settings: { coach: { body: false, energy: { day: TODAY, level: "low" } } } }), [], "body nudges switched off: no break, no night, no energy");
  assert.deepEqual(ids({ hour: 23 }), ["late"]); assert.deepEqual(ids({ hour: 3 }), ["late"]);
  assert.deepEqual(ids({ settings: { coach: { energy: { day: TODAY, level: "low" } } } }), ["lowEnergy"]);
  const done = task("d", { status: "done", completedAt: NOW - 3600000, myDay: TODAY }), open1 = task("o", { myDay: TODAY }), late = task("l", { myDay: "2026-11-15" });
  const energyOk = { coach: { energy: { day: TODAY, level: "ok" } } };
  const pr = C.nudges(Object.assign({}, base, { tasks: [done, open1], settings: energyOk }))[0]; assert.deepEqual([pr.id, pr.n, pr.of], ["progress", 1, 2]);
  assert.deepEqual(ids({ tasks: [done, Object.assign({}, open1, { status: "done", completedAt: NOW })], settings: energyOk }), ["planDone"]);
  const cl = C.nudges(Object.assign({}, base, { tasks: [done, open1], hour: 18, settings: energyOk })); assert.deepEqual(cl.map(n => n.id), ["close", "progress"]); assert.deepEqual([cl[0].done, cl[0].open, cl[0].session], [1, 1, "close"]);
  assert.deepEqual(ids({ tasks: [done, open1], hour: 18, settings: { coach: { closed: TODAY, energy: { day: TODAY, level: "ok" } } } }), ["progress"], "closed already");
  assert.deepEqual(ids({ hour: 18, settings: energyOk }), [], "nothing done and nothing planned: nothing to close");
  const lp = C.nudges(Object.assign({}, base, { tasks: [late], settings: energyOk }))[0]; assert.deepEqual([lp.id, lp.n, lp.session], ["lapse", 1, "plan"]);
  assert.deepEqual(ids({ tasks: [late], settings: { coach: { planned: TODAY, energy: { day: TODAY, level: "ok" } } } }), [], "today is planned: yesterday is not brought up");
  assert.deepEqual(ids({ weekday: 1, settings: energyOk }), ["freshStart"]); assert.equal(C.nudges(Object.assign({}, base, { dom: 1, settings: energyOk }))[0].month, true);
  assert.ok(!JSON.stringify(C.nudges(Object.assign({}, base, { tasks: [late, done, open1], sessions: run, hour: 18 }))).match(/streak|missed|fail/i));
  assert.equal(C.snoozeUntil("break", NOW), NOW + 90 * 60000); assert.equal(C.snoozeUntil("close", NOW), NOW + 20 * 3600000);
  const st = C.dayState([done, open1, late, task("focused", { focused: true }), task("gone", { status: "done", completedAt: NOW, deletedAt: 1 })], TODAY, dayOf);
  assert.deepEqual([st.done.length, st.open.map(t => t.title), st.late.map(t => t.title)], [1, ["o", "focused"], ["l"]]);
});

ok("COA-20 WOOP lines for the notes; the breathing minute; tidy drops old snoozes and yesterday's energy", () => {
  assert.equal(C.woop("I can relax at the weekend", "I get anxious and open my mail.", "take three breaths and open the form"), "Best outcome: I can relax at the weekend\nIf I get anxious and open my mail, then I will take three breaths and open the form.");
  assert.equal(C.woop("", "I get tired", ""), "What could get in the way: I get tired"); assert.equal(C.woop("", "", "x"), ""); assert.equal(C.woop(null, undefined, null), "");
  assert.equal(C.woop("A", "B", "C", ["Ergebnis:", "Hindernis:", "Wenn", "dann werde ich"]), "Ergebnis: A\nWenn B, dann werde ich C.");
  assert.deepEqual(C.breath(0), { phase: "in", left: 4, cycle: 1 }); assert.deepEqual(C.breath(3.5), { phase: "in", left: 1, cycle: 1 });
  assert.deepEqual(C.breath(4), { phase: "out", left: 6, cycle: 1 }); assert.deepEqual(C.breath(19.2), { phase: "out", left: 1, cycle: 2 });
  assert.deepEqual(C.breath(59.9), { phase: "out", left: 1, cycle: 6 }); assert.deepEqual(C.breath(60), { phase: "done", left: 0, cycle: 6 }); assert.equal(C.breath(-3).phase, "in");
  const out = C.tidy({ snooze: { break: NOW - 1, close: NOW + 5 }, energy: { day: "2026-11-15", level: "low" }, body: false }, {}, TODAY, NOW);
  assert.deepEqual(out, { snooze: { close: NOW + 5 }, body: false, sorted: {}, hide: {} });
  assert.deepEqual(C.tidy({ energy: { day: TODAY, level: "high" } }, {}, TODAY, NOW).energy, { day: TODAY, level: "high" });
});

ok("COA-21 neglected tasks: untouched for a month, oldest first; the answers decide what may happen to one", () => {
  const old = (title, days, o = {}) => task(title, Object.assign({ createdAt: NOW - (days + 5) * DAY, updatedAt: NOW - days * DAY }, o));
  const ts = [old("a", 40), old("b", 90), old("fresh", 10), old("waiting", 90, { status: "waiting" }), old("focused", 90, { focused: true }), old("someday", 90, { status: "someday" }), old("asked", 90), old("asked long ago", 90)];
  const asked = { [ts[6].id]: "2026-11-01", [ts[7].id]: "2026-09-01" };
  assert.deepEqual(C.neglected(ts, TODAY, NOW, asked).map(t => t.title).sort(), ["a", "asked long ago", "b"]);
  assert.equal(C.neglected(ts, TODAY, NOW, asked)[2].title, "a", "oldest first: the least stale comes last");
  assert.equal(C.neglected(ts, TODAY, NOW, asked, 30, 1).length, 1); assert.equal(C.neglected(ts, TODAY, NOW, null, 100).length, 0);
  assert.deepEqual(C.ASK_STEPS, ["needed", "cost", "when", "who", "next"]);
  const st = a => { const s = C.askState(a); return [s.next, s.archive, s.someday, s.handover]; };
  assert.deepEqual(st({}), ["needed", false, false, false]); assert.deepEqual(st(null), ["needed", false, false, false]);
  assert.deepEqual(st({ needed: "no" }), [null, true, false, false], "not needed: it may go, and Someday is not the answer");
  assert.deepEqual(st({ needed: "yes" }), ["cost", false, false, false]);
  assert.deepEqual(st({ needed: "unsure", cost: "nothing" }), [null, true, false, false], "nothing happens without it: it may go");
  assert.deepEqual(st({ needed: "yes", cost: "matters" }), ["when", false, false, false]);
  assert.deepEqual(st({ needed: "yes", cost: "matters", when: "none" }), ["who", false, false, false], "it matters: no Someday, even without a date");
  assert.deepEqual(st({ needed: "yes", cost: "nice", when: "2026-12-01" }), ["who", false, false, false], "it has a date: no Someday");
  assert.deepEqual(st({ needed: "yes", cost: "nice", when: "none" }), ["who", false, true, false], "wanted, no date, nothing depends on it: Someday is honest");
  assert.deepEqual(st({ needed: "yes", cost: "matters", when: "none", who: "other" }), [null, false, false, true]);
  assert.deepEqual(st({ needed: "yes", cost: "matters", when: "2026-12-01", who: "me" }), ["next", false, false, false]);
  const o = C.observations({ tasks: ts, today: TODAY, now: NOW, settings: { coach: { asked } } }).find(x => x.id === "neglected");
  assert.deepEqual([o.n, o.oldest, o.session], [3, 90, "ask"]);
  assert.equal(C.observations({ tasks: ts.slice(0, 2), today: TODAY, now: NOW, settings: {} }).find(x => x.id === "neglected"), undefined, "two are not a pattern");
  assert.deepEqual(C.tidy({ asked }, { [ts[6].id]: ts[6], [ts[7].id]: ts[7] }, TODAY, NOW).asked, { [ts[6].id]: "2026-11-01" });
});

ok("COA-22 a vague title is one word, or (in English) two words that do not begin with an action", () => {
  assert.equal(C.vague("Website"), "short"); assert.equal(C.vague("  Mum  "), "short");
  assert.equal(C.vague("Mum birthday"), "noVerb"); assert.equal(C.vague("Call dentist"), ""); assert.equal(C.vague("Email: Sam"), "");
  assert.equal(C.vague("Write the report"), ""); assert.equal(C.vague("Mum birthday present"), "", "three words are left alone");
  assert.equal(C.vague("Steuer Erklärung", false), "", "other languages: only the one-word rule"); assert.equal(C.vague("Steuer", false), "short");
  const ts = [task("Website"), task("Taxes"), task("Mum birthday"), task("Garden", { status: "inbox" }), task("Sam", { status: "waiting" }), task("Old", { status: "done" }), task("Call Sam now")];
  assert.deepEqual(C.vagueTasks(ts).map(x => x.title), ["Website", "Taxes", "Mum birthday"], "the Inbox is for Process inbox; waiting and done are left alone");
  assert.deepEqual(C.vagueTasks(ts, { [ts[0].id]: 1 }).map(x => x.title), ["Taxes", "Mum birthday"], "a task called clear enough is not asked about again");
  const o = C.observations({ tasks: ts, today: TODAY, now: NOW, settings: {} }).find(x => x.id === "vague");
  assert.deepEqual([o.n, o.title, o.session], [3, "Website", "sharpen"]);
  assert.equal(C.observations({ tasks: ts, today: TODAY, now: NOW, settings: {}, english: false }).find(x => x.id === "vague"), undefined, "two one-word titles are not a pattern");
});

ok("COA-23 started tasks, the limit on them, and finishing before starting", () => {
  const half = task("Half done", { steps: [{ done: true }, { done: false }] }), all = task("All ticked", { steps: [{ done: true }] }), none = task("Not begun", { steps: [{ done: false }] });
  const timed = task("Has focus time"), wait = task("Waiting", { status: "waiting", steps: [{ done: true }, { done: false }] }), heavy = task("Heavy", { due: "2026-11-10", tags: ["important"] });
  const ts = [half, all, none, timed, wait, heavy];
  assert.deepEqual(C.started(ts, [timed.id, wait.id]).map(x => x.title), ["Half done", "Has focus time"]);
  assert.equal(C.wipLimit({}), 3); assert.equal(C.wipLimit({ wip: 0 }), 0); assert.equal(C.wipLimit({ wip: 5 }), 5); assert.equal(C.wipLimit(null), 3);
  assert.equal(C.whatNow(ts, TODAY).t.id, heavy.id, "no limit given: the heaviest");
  const w = C.whatNow(ts, TODAY, [], "", [half.id, timed.id], 2);
  assert.equal(w.reasons[0], "finish"); assert.ok([half.id, timed.id].includes(w.t.id), "at the limit: a started task comes first");
  assert.equal(C.whatNow(ts, TODAY, [], "", [half.id], 2).t.id, heavy.id, "under the limit: the heaviest");
  assert.equal(C.whatNow(ts, TODAY, [half.id, timed.id], "", [half.id, timed.id], 2).t.id, heavy.id, "the started ones turned down: something else");
  const four = [1, 2, 3, 4].map(i => task("Started " + i, { steps: [{ done: true }, { done: false }] }));
  const o = C.observations({ tasks: four, today: TODAY, now: NOW, settings: {} }).find(x => x.id === "wip");
  assert.deepEqual([o.n, o.limit, o.session], [4, 3, "finish"]);
  assert.equal(C.observations({ tasks: four, today: TODAY, now: NOW, settings: { coach: { wip: 0 } } }).find(x => x.id === "wip"), undefined, "limit off");
  assert.equal(C.observations({ tasks: four.slice(0, 3), today: TODAY, now: NOW, settings: {} }).find(x => x.id === "wip"), undefined, "at the limit is fine");
});

ok("COA-24 slack in the day, and a limit on the list", () => {
  const ts = [task("a", { estimate: 200 }), task("b", { estimate: 60 })];
  assert.equal(C.SLACK, 0.7);
  assert.deepEqual(C.capacity(ts, 6, 1, C.SLACK), { minutes: 260, real: 260, room: 252, unknown: 0, over: true });
  assert.equal(C.capacity(ts, 6, 1, 1).over, false); assert.equal(C.capacity(ts, 6, 1, 0).room, 360, "a fill that makes no sense counts the whole day"); assert.equal(C.capacity(ts, 6, 1, 2).room, 360);
  const day = [task("a", { due: TODAY, estimate: 120 }), task("b", { focused: true, estimate: 120 }), task("c", { myDay: TODAY, estimate: 60 })];
  assert.equal(C.observations({ tasks: day, today: TODAY, now: NOW, settings: { coach: { hours: 6 } } })[0].id, "tooMuch", "five hours of tasks do not fit 70% of six");
  assert.equal(C.observations({ tasks: day, today: TODAY, now: NOW, settings: { coach: { hours: 6, slack: false } } }).find(x => x.id === "tooMuch"), undefined, "slack off: they fit the whole day");
  const many = Array.from({ length: 12 }, (x, i) => task("Do thing number " + i));
  const o = C.observations({ tasks: many, today: TODAY, now: NOW, settings: { coach: { cap: 10 } } }).find(x => x.id === "overCap");
  assert.deepEqual([o.n, o.cap, o.over, o.session], [12, 10, 2, "ask"]);
  assert.equal(C.observations({ tasks: many, today: TODAY, now: NOW, settings: { coach: { cap: 12 } } }).find(x => x.id === "overCap"), undefined, "at the limit is fine");
  assert.equal(C.observations({ tasks: many, today: TODAY, now: NOW, settings: {} }).find(x => x.id === "overCap"), undefined, "no limit unless one is set");
});

ok("COA-25 Waiting For without a follow-up date, and Someday tasks to look at again", () => {
  const w1 = task("Hear from Sam", { status: "waiting" }), w2 = task("Quote from Ana", { status: "waiting", reviewAt: "2026-11-20" }), w3 = task("Reply from Jo", { status: "waiting" }), w4 = task("Closed", { status: "done" });
  assert.deepEqual(C.noFollowUp([w1, w2, w3, w4]).map(x => x.title), ["Hear from Sam", "Reply from Jo"]);
  assert.deepEqual(C.noFollowUp([w1, w2, w3], { [w3.id]: 1 }).map(x => x.title), ["Hear from Sam"], "'no follow-up needed' is remembered");
  const o = C.observations({ tasks: [w1, w2, w3], today: TODAY, now: NOW, settings: {} }).find(x => x.id === "noChase");
  assert.deepEqual([o.n, o.session], [2, "chase"]);
  const old = d => ({ status: "someday", updatedAt: NOW - d * DAY, createdAt: NOW - 400 * DAY });
  const s1 = task("Learn the cello", old(200)), s2 = task("Walk the coast path", old(120)), s3 = task("New idea", old(10)), s4 = task("Seen lately", old(150)), s5 = task("Seen long ago", old(95));
  const seen = { [s4.id]: "2026-10-20", [s5.id]: "2026-07-01" };
  assert.deepEqual(C.somedayDue([s3, s2, s1, s4, s5], TODAY, NOW, seen).map(x => x.title), ["Learn the cello", "Walk the coast path", "Seen long ago"], "oldest first; one seen within 90 days waits");
  assert.equal(C.observations({ tasks: [s1, s2, s5], today: TODAY, now: NOW, settings: { coach: { seen } } }).find(x => x.id === "someday").n, 3);
  assert.equal(C.observations({ tasks: [s1, s2], today: TODAY, now: NOW, settings: {} }).find(x => x.id === "someday"), undefined);
  assert.deepEqual(C.tidy({ seen, clear: { [s1.id]: 1, gone: 1 }, nochase: { [w4.id]: 1, [w1.id]: 1 } }, { [s4.id]: s4, [s1.id]: s1, [w1.id]: w1, [w4.id]: w4 }, TODAY, NOW),
    { sorted: {}, hide: {}, seen: { [s4.id]: "2026-10-20" }, clear: { [s1.id]: 1 }, nochase: { [w1.id]: 1 } }, "notes about closed or missing tasks are dropped");
});

ok("COA-26 the record of used techniques: whether the task then got done, and how the list is doing", () => {
  let log = []; const by = {}; const mk = (o) => { const t = task("t", o); by[t.id] = t; return t; };
  /* six uses of the five-minute start: four done within three days, one done too late, one not done */
  [1, 2, 3, 2.5].forEach(d => { const t = mk({ status: "done", completedAt: NOW - 20 * DAY + d * DAY }); log = C.logUse(log, "five", t.id, NOW - 20 * DAY); });
  log = C.logUse(log, "five", mk({ status: "done", completedAt: NOW - 10 * DAY }).id, NOW - 20 * DAY);
  log = C.logUse(log, "five", mk({}).id, NOW - 20 * DAY);
  log = C.logUse(log, "five", mk({}).id, NOW - DAY); /* too recent to judge */
  log = C.logUse(log, "woop", mk({ status: "done", completedAt: NOW - DAY }).id, NOW - 2 * DAY);
  log = C.logUse(log, "five", "missing", NOW - 20 * DAY); log = C.logUse(log, "unknown", mk({}).id, NOW - 20 * DAY);
  const ev = C.evidence(log, by, NOW);
  assert.deepEqual(ev[0], { tech: "five", used: 7, judged: 6, done: 4, rate: 0.67 });
  assert.deepEqual(ev[1], { tech: "woop", used: 1, judged: 1, done: 1, rate: null }, "fewer than five judged uses: no rate");
  assert.equal(ev.length, 2, "uses of a missing task or an unknown technique are left out");
  assert.equal(C.logUse(Array.from({ length: 300 }, () => ({})), "five", "x", NOW).length, 300, "the newest 300 are kept"); assert.equal(C.logUse(null, "five", "x", NOW)[0].tech, "five");
  assert.deepEqual(C.evidence(null, {}, NOW), []);
  const ts = [task("old", { createdAt: NOW - 40 * DAY }), task("new 1", { createdAt: NOW - 2 * DAY }), task("new 2", { createdAt: NOW - DAY }), task("new 3", { createdAt: NOW - 3 * DAY }),
    task("done this week", { status: "done", createdAt: NOW - 30 * DAY, completedAt: NOW - 2 * DAY }), task("done long ago", { status: "done", createdAt: NOW - 60 * DAY, completedAt: NOW - 30 * DAY }), task("note", { status: "reference", createdAt: NOW - DAY })];
  const p1 = task("planned, done", { status: "done", createdAt: NOW - 30 * DAY, completedAt: NOW - 5 * DAY + 3600e3 }), p2 = task("planned, not done", { createdAt: NOW - 30 * DAY });
  const plog = [{ at: NOW - 5 * DAY, tech: "plan", id: p1.id }, { at: NOW - 5 * DAY, tech: "plan", id: p2.id }, { at: NOW - 3600e3, tech: "plan", id: p2.id }, { at: NOW - 30 * DAY, tech: "plan", id: p2.id }];
  assert.deepEqual(C.outcomes(ts.concat([p1, p2]), plog, TODAY, NOW), { open: 5, added: 3, finished: 2, net: 1, oldest: 40, planned: 2, planDone: 1 }, "today's plan and plans older than two weeks are not counted");
  assert.deepEqual(C.outcomes([], null, TODAY, NOW), { open: 0, added: 0, finished: 0, net: 0, oldest: 0, planned: 0, planDone: 0 });
});

console.log(`coach-core.test.js: ${n} checks passed`);
