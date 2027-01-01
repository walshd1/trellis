/* The rules of check-ins (js/review/checkin-core.js, CheckinCore), ids CKC-xx: each question's trigger and its near miss, the
 * order, the quiet hours, the pace (gap and number a day), Not now (longer rests each time), Stop asking this, and that the
 * inputs are not changed.
 * Run: node app/test/checkin-core.test.js */
"use strict";
const assert = require("node:assert/strict");
const C = require("../js/review/checkin-core.js");
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const MIN = 6e4, HOUR = 36e5, DAY = 864e5, NOW = Date.parse("2026-11-16T10:00:00Z"), TODAY = "2026-11-16";
let seq = 0; const task = (o = {}) => Object.assign({ id: "t" + ++seq, title: "T" + seq, status: "next", updatedAt: NOW - HOUR }, o);
const S = (o = {}) => Object.assign({ tasks: [], now: NOW, today: TODAY, hour: 10, timer: null, events: [], cfg: {} }, o, { act: Object.assign({ active: 0, writing: 0, opens: {}, away: 0 }, o.act) });
const kind = o => (C.next(S(o)) || {}).kind;

ok("CKC-01 nothing happened: nothing is asked", () => assert.equal(C.next(S({ tasks: [task()] })), null));
ok("CKC-02 steps: every step ticked on an open task, and only then", () => {
  const st = (...d) => d.map(done => ({ done })); const t = task({ steps: st(true, true) });
  assert.deepEqual(C.next(S({ tasks: [t] })), { kind: "steps", id: t.id, title: t.title, n: 2 });
  for (const o of [{ steps: st(true, false) }, { steps: st(true) }, { steps: st(true, true), status: "done" }, { steps: st(true, true), deletedAt: 1 }, { steps: st(true, true), updatedAt: NOW - 2 * DAY }]) assert.equal(kind({ tasks: [task(o)] }), undefined, JSON.stringify(o));
});
ok("CKC-03 timer: 90 minutes, or half as long again as a long estimate", () => {
  const t = task(), long = task({ estimate: 120 }); const at = (x, m) => kind({ tasks: [x], timer: { id: x.id, since: NOW - m * MIN } });
  assert.equal(at(t, 89), undefined); assert.equal(at(t, 90), "timer"); assert.equal(at(long, 179), undefined); assert.equal(at(long, 180), "timer");
  assert.equal(kind({ tasks: [], timer: { id: "gone", since: 0 } }), undefined);
});
ok("CKC-04 meeting: ended in the last half hour; not a running, older or day-long one", () => {
  const ev = (a, b) => [{ id: "e", title: "Sync", start: NOW + a * MIN, end: NOW + b * MIN }];
  assert.equal(kind({ events: ev(-60, -5) }), "meeting"); assert.equal(kind({ events: ev(-60, 5) }), undefined); assert.equal(kind({ events: ev(-90, -31) }), undefined); assert.equal(kind({ events: ev(-1440, -1) }), undefined);
});
ok("CKC-05 back: after 90 minutes away, with the tasks of today, five at most", () => {
  const l = [1, 2, 3, 4, 5, 6].map(() => task({ myDay: TODAY })); const q = C.next(S({ tasks: l.concat(task(), task({ focused: true, status: "waiting" })), act: { away: 90 * MIN } }));
  assert.equal(q.kind, "back"); assert.equal(q.n, 6); assert.equal(q.ids.length, 5);
  assert.equal(kind({ tasks: l, act: { away: 89 * MIN } }), undefined); assert.equal(kind({ tasks: [task()], act: { away: 9 * HOUR } }), undefined);
});
ok("CKC-06 revisit, writing and stale have their own limits", () => {
  const t = task();
  assert.equal(kind({ tasks: [t], act: { opens: { [t.id]: 2 } } }), undefined); assert.equal(kind({ tasks: [t], act: { opens: { [t.id]: 3 } } }), "revisit"); assert.equal(kind({ tasks: [], act: { opens: { gone: 9 } } }), undefined);
  assert.equal(kind({ act: { writing: 14 } }), undefined); assert.equal(kind({ act: { writing: 15 } }), "writing");
  assert.equal(kind({ tasks: [t], act: { active: 89 } }), undefined); assert.equal(kind({ tasks: [t], act: { active: 90 } }), "stale"); assert.equal(kind({ tasks: [], act: { active: 900 } }), undefined);
});
ok("CKC-07 evening: from 17:00, when something is left of today", () => {
  const t = task({ due: TODAY }); assert.equal(kind({ tasks: [t], hour: 16 }), undefined); assert.equal(kind({ tasks: [t], hour: 17 }), "evening"); assert.equal(kind({ tasks: [task({ due: "2026-11-17" })], hour: 18 }), undefined);
});
ok("CKC-08 one question at a time, the heaviest first", () => {
  const t = task({ steps: [{ done: true }, { done: true }], myDay: TODAY });
  assert.equal(kind({ tasks: [t], hour: 18, act: { away: DAY, writing: 99, active: 999, opens: { [t.id]: 9 } } }), "steps");
});
ok("CKC-09 quiet hours: 21 to 7 by default, over midnight or not, none when both are the same", () => {
  assert.deepEqual([20, 21, 23, 0, 6, 7].map(h => C.quiet({}, h)), [false, true, true, true, true, false]);
  assert.deepEqual([11, 12, 13].map(h => C.quiet({ from: 12, to: 13 }, h)), [false, true, false]);
  assert.equal(C.quiet({ from: 8, to: 8 }, 8), false); assert.equal(C.quiet({ from: "x", to: 99 }, 22), true);
  assert.equal(kind({ act: { writing: 99 }, hour: 22 }), undefined);
});
ok("CKC-10 the pace: the gap between questions and the number a day", () => {
  for (const [pace, p] of Object.entries(C.PACES)) {
    const at = (o, now = NOW) => kind({ act: { writing: 99 }, now, cfg: Object.assign({ pace }, o) });
    assert.equal(at({ last: NOW - p.gap * MIN + 1 }), undefined, pace); assert.equal(at({ last: NOW - p.gap * MIN }), "writing", pace);
    assert.equal(at({ day: { d: TODAY, n: p.max } }), undefined, pace); assert.equal(at({ day: { d: TODAY, n: p.max - 1 } }), "writing", pace); assert.equal(at({ day: { d: "2026-11-15", n: 99 } }), "writing", pace);
  }
  assert.equal(kind({ act: { writing: 99 }, cfg: { last: NOW + DAY } }), "writing", "a clock moved back does not silence it");
  let c = {}; for (let i = 0; i < 3; i++) c = C.shown(c, S()); assert.deepEqual(c.day, { d: TODAY, n: 3 }); assert.equal(c.last, NOW);
});
ok("CKC-11 Not now rests the question, longer each time; acting on one starts again", () => {
  let c = {}; const rests = []; for (let i = 0; i < 5; i++) { c = C.answered(c, { kind: "writing" }, "no", NOW); rests.push((c.hide.writing - NOW) / HOUR); }
  assert.deepEqual(rests, [4, 24, 72, 168, 168]);
  assert.equal(kind({ act: { writing: 99 }, cfg: c }), undefined); assert.equal(kind({ act: { writing: 99 }, cfg: c, now: NOW + 7 * DAY + 1, hour: 10 }), "writing");
  c = C.answered(c, { kind: "writing" }, "did", NOW); assert.equal(c.no.writing, undefined); assert.equal((c.hide.writing - NOW) / HOUR, 4);
});
ok("CKC-12 a question about one task is put off for that task alone once it was answered", () => {
  const a = task({ steps: [{ done: true }, { done: true }] }), b = task({ steps: [{ done: true }, { done: true }] });
  const c = C.answered({}, { kind: "steps", id: a.id }, "did", NOW); assert.equal(C.next(S({ tasks: [a, b], cfg: c })).id, b.id);
});
ok("CKC-13 Stop asking this is for good, for that question only", () => {
  const c = C.answered({}, { kind: "writing" }, "never", NOW); assert.equal(kind({ act: { writing: 99 }, cfg: c, now: NOW + 99 * DAY }), undefined); assert.equal(kind({ tasks: [task()], act: { writing: 99, active: 99 }, cfg: c }), "stale");
});
ok("CKC-14 stored put-offs that are over are dropped, and no input is changed", () => {
  const c = Object.freeze({ hide: Object.freeze({ old: NOW - 1, writing: NOW + 1 }), no: Object.freeze({}), off: Object.freeze({}) });
  assert.deepEqual(C.answered(c, { kind: "stale" }, "did", NOW).hide, { writing: NOW + 1, stale: NOW + 4 * HOUR }); assert.deepEqual(C.shown(c, S()).hide, { writing: NOW + 1 });
});
ok("CKC-15 names such as constructor in the stored settings or the counters do nothing", () => {
  assert.equal(kind({ act: { writing: 99 }, cfg: { pace: "constructor" } }), "writing"); assert.equal(C.hidden({}, "toString", "", NOW), false); assert.equal(kind({ act: { opens: { constructor: 9 } } }), undefined);
});
ok("CKC-16 rank: the task sharing most words first, a clear match only when asked for one, never more than n", () => {
  const a = task({ title: "Call Ana about the invoice", updatedAt: 1 }), b = task({ title: "Send the invoice", updatedAt: 2 }), c = task({ title: "Water plants", updatedAt: 3 });
  assert.deepEqual(C.rank("Ana paid the invoice", [c, b, a], 6, 0).map(t => t.id), [a.id, b.id, c.id]); assert.deepEqual(C.rank("Ana paid invoice", [a, b, c], 1, 0.5), [a]);
  assert.deepEqual(C.rank("Buy milk today", [a, b, c], 1, 0.5), []); assert.deepEqual(C.rank("invoice", [a, b], 1, 0.5), [], "one word is no clear match"); assert.deepEqual(C.rank("", [a, b, c], 2, 0), [c, b]); assert.deepEqual(C.rank("(.*)+[", [a], 1, 0), [a]);
});
console.log(`\ncheckin-core.test.js: ${n} tests passed`);
