/* The rules of rewards (js/review/rewards-core.js, RewardsCore), ids RWC-xx: points, levels, how soon a surprise turns up, which
 * hidden reward each deed finds, Undo and finishing again, ways of gaming it (ticking and unticking, tasks made to be ticked,
 * bursts), that nothing is lost by a break, and damaged stored data.
 * Run: node app/test/rewards-core.test.js */
"use strict";
const assert = require("node:assert/strict");
const R = require("../js/review/rewards-core.js");
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const HOUR = 36e5, DAY = 864e5, NOW = Date.parse("2026-11-16T10:00:00Z"), TODAY = "2026-11-16";
let seq = 0; const task = (o = {}) => Object.assign({ id: "t" + ++seq, title: "T", status: "next", tags: [], steps: [], updatedAt: NOW - HOUR }, o);
const C = (t, o = {}) => Object.assign({ t, now: NOW, today: TODAY, hour: 10, inboxLeft: 3, projectLeft: null }, o);
const never = () => 0.999;

ok("RWC-01 points: 10 for any task, more for what is hard to start, 40 at most", () => {
  assert.equal(R.pointsFor(task(), NOW), 10); assert.equal(R.pointsFor(task({ tags: ["important"] }), NOW), 15); assert.equal(R.pointsFor(task({ pushCount: 2 }), NOW), 14);
  assert.equal(R.pointsFor(task({ pushCount: 99, starred: true, updatedAt: 1, steps: Array(50).fill({}), estimate: 600 }), NOW), 40); assert.equal(R.pointsFor(task({ pushCount: NaN, estimate: -5, steps: null, tags: null }), NOW), 10);
});
ok("RWC-02 levels start at 0, 50, 200 and 450 points", () => {
  assert.deepEqual([0, 49, 50, 199, 200, 450].map(p => R.level(p).n), [1, 1, 2, 2, 3, 4]); assert.deepEqual(R.level(60), { n: 2, from: 50, to: 200 });
});
ok("RWC-03 a surprise comes by chance from the second task, and always by the eighth", () => {
  let st = {}; const at = []; for (let i = 1; i <= 24; i++) { const r = R.finish(st, C(task(), { now: NOW + i * HOUR }), never); st = r.st; if (r.plant) at.push(i); } assert.deepEqual(at, [8, 16, 24]);
  assert.equal(R.finish({}, C(task()), () => 0).plant, null, "not on the very first"); assert.ok(R.finish({ since: 1 }, C(task()), () => 0).plant);
});
ok("RWC-04 over many tasks the whole garden can be found, rare ones less often", () => {
  let st = {}, x = 7; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647; for (let i = 0; i < 6000; i++) st = R.finish(st, C(task(), { now: NOW + i * HOUR }), rnd).st;
  assert.equal(Object.keys(st.plants).length, R.PLANTS.length); assert.ok(st.plants.seedling > 3 * st.plants.luckyclover);
  for (const r of [0, 0.5, 0.999999, 1]) assert.ok(R.PLANTS.some(p => p.id === R.pick({}, r)));
});
ok("RWC-05 each hidden reward is found by its deed, and not by a plain task", () => {
  const plain = R.finish({ found: { first: TODAY } }, C(task()), never).found; assert.deepEqual(plain, []);
  const log = Object.fromEntries([1, 2].map(i => ["x" + i, { p: 10, at: NOW - i * 6e5 }])); const many = k => Object.fromEntries(Array.from({ length: k }, (_, i) => ["k" + i, 1]));
  const cases = { first: [{}, task()], ten: [{ done: 9 }, task()], fifty: [{ done: 49 }, task()], twofifty: [{ done: 249 }, task()], thousand: [{ done: 999 }, task()], frog: [{}, task({ pushCount: 5 })], dust: [{}, task({ updatedAt: NOW - 60 * DAY })],
    stairs: [{}, task({ steps: Array(5).fill({}) })], early: [{}, task(), { hour: 6 }], ahead: [{}, task({ due: "2026-11-19" })], ontheday: [{}, task({ due: TODAY + "T09:00" })], big: [{}, task({ estimate: 120 })], planned: [{}, task(), { ifThen: true }], chosen: [{}, task(), { inPlan: true }], three: [{ log }, task()],
    inbox: [{}, task({ status: "inbox" }), { inboxLeft: 0 }], finisher: [{}, task({ projectId: "p" }), { projectLeft: 0 }], around: [{ projects: many(4) }, task({ projectId: "p" })], back: [{ last: NOW - 7 * DAY }, task()], garden: [{ plants: many(10) }, task()] };
  assert.deepEqual(Object.keys(cases).sort(), [...R.REWARDS].sort(), "a case for each one");
  for (const [id, [st, t, o]] of Object.entries(cases)) { const r = R.finish(st, C(t, o), never); assert.ok(r.found.includes(id), id); assert.equal(r.st.found[id], TODAY); assert.ok(!R.finish(r.st, C(Object.assign({}, t, { id: "again" + id }), o), never).found.includes(id), id + " once"); }
  assert.ok(!R.finish({}, C(task({ due: "2026-11-18" })), never).found.includes("ahead")); assert.ok(!R.finish({}, C(task(), { inboxLeft: 0 }), never).found.includes("inbox"));
});
ok("RWC-06 Undo takes back all that the completion gave; finishing again gives the same back and no new surprise", () => {
  const t = task({ starred: true, projectId: "p" }); const a = R.finish({ since: 7, points: 100, done: 5, plants: { bee: 1 }, found: { ten: "2026-01-01" } }, C(t, { ifThen: true }), never); assert.ok(a.plant); assert.deepEqual(a.found.sort(), ["first", "planned"]);
  const b = R.takeBack(a.st, t.id); assert.deepEqual([b.points, b.done, b.since, b.plants, b.found, b.projects], [100, 5, 7, { bee: 1 }, { ten: "2026-01-01" }, {}]);
  assert.equal(R.takeBack(b, t.id), null); assert.equal(R.takeBack(b, "constructor"), null);
  const c = R.finish(b, C(t, { ifThen: true }), () => 0); assert.deepEqual([c.got, c.plant, c.found], [15, null, []]); assert.deepEqual([c.st.points, c.st.done, c.st.since, c.st.plants, c.st.found], [a.st.points, a.st.done, a.st.since, a.st.plants, a.st.found]);
  const d = R.finish(c.st, C(t), () => 0); assert.deepEqual([d.got, d.why, d.st], [0, "again", c.st]);
});
ok("RWC-11 gaming: ticking and unticking many tasks leaves exactly nothing", () => {
  let st = R.clean({}); const ts = Array.from({ length: 60 }, (_, i) => task({ projectId: "p" + i, pushCount: 9, steps: Array(9).fill({}) }));
  for (let round = 0; round < 3; round++) ts.forEach((t, i) => { const r = R.finish(st, C(t, { now: NOW + (round * 60 + i) * 1000, ifThen: true }), () => 0); st = R.takeBack(r.st, t.id) || r.st; });
  assert.deepEqual([st.points, st.done, st.since, st.plants, st.found, st.projects], [0, 0, 0, {}, {}, {}]);
});
ok("RWC-12 gaming: a task made and ticked at once, one finished before, and bursts do not count", () => {
  const young = s => R.finish({ since: 7 }, C(task({ createdAt: NOW - s * 1000 })), () => 0); assert.deepEqual([young(0).why, young(119).got, young(119).plant, young(120).why], ["young", 0, null, ""]);
  const before = R.finish({ since: 7 }, C(task(), { doneBefore: true }), () => 0); assert.deepEqual([before.why, before.got, before.plant, before.st.done], ["before", 0, null, 0]);
  let st = {}; const whys = Array.from({ length: R.BURST + 2 }, (_, i) => { const r = R.finish(st, C(task(), { now: NOW + i * 1000 }), never); st = r.st; return r.why; }); assert.deepEqual(whys, Array(R.BURST).fill("").concat("burst", "burst"));
  assert.equal(R.finish(st, C(task(), { now: NOW + 11 * 6e4 }), never).why, "", "ten minutes later it counts again");
  st = {}; let counted = 0; for (let i = 0; i < 100; i++) { const r = R.finish(st, C(task(), { now: NOW + i * 2 * 6e4 }), never); st = r.st; if (!r.why) counted++; } assert.equal(counted, R.DAY_CAP);
});
ok("RWC-13 gaming: unticking a real one and ticking it again in a burst is not punished", () => {
  let st = {}; const ts = Array.from({ length: R.BURST }, () => task()); ts.forEach((t, i) => { st = R.finish(st, C(t, { now: NOW + i }), never).st; });
  st = R.takeBack(st, ts[0].id); st = R.finish(st, C(ts[0], { now: NOW + 99 }), never).st; assert.equal(st.done, R.BURST);
});
ok("RWC-07 a long break costs nothing", () => { const a = R.finish({ points: 500, done: 40, last: NOW - 400 * DAY, plants: { bee: 2 } }, C(task()), never); assert.equal(a.st.points, 510); assert.deepEqual(a.st.plants, { bee: 2 }); });
ok("RWC-08 the log stays small", () => { let st = {}; for (let i = 0; i < R.LOG_MAX + 50; i++) st = R.finish(st, C(task(), { now: NOW + i * HOUR }), never).st; assert.equal(Object.keys(st.log).length, R.LOG_MAX); assert.equal(st.done, R.LOG_MAX + 50); });
ok("RWC-09 own treats: tidied, and one may come with a surprise", () => {
  assert.deepEqual(R.treats([" A  walk ", "A walk", "", 5, null, "x".repeat(200)]), ["A walk", "x".repeat(80)]); assert.equal(R.treats(Array.from({ length: 99 }, (_, i) => "t" + i)).length, 30); assert.deepEqual(R.treats("no"), []);
  assert.equal(R.finish({ since: 7, treats: ["A walk"] }, C(task()), () => 0).treat, "A walk"); assert.equal(R.finish({ since: 7, treats: ["A walk"] }, C(task()), never).treat, null); assert.equal(R.finish({ since: 7 }, C(task()), () => 0).treat, null);
});
ok("RWC-10 damaged stored data starts empty, and the input is not changed", () => {
  for (const bad of [null, undefined, 5, [], { points: "x", log: [], plants: "y", found: null, done: -3 }]) { const c = R.clean(bad); assert.equal(c.points, 0); assert.deepEqual(c.log, {}); assert.equal(R.finish(bad, C(task()), never).st.done, 1); }
  const st = Object.freeze({ points: 1, log: Object.freeze({}), plants: Object.freeze({}), found: Object.freeze({}), projects: Object.freeze({}) }); R.finish(st, C(task()), () => 0); R.takeBack(st, "x");
});
console.log(`\nrewards-core.test.js: ${n} tests passed`);
