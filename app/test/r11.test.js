/* Red-team round-11 fixes in Node: the Taskwarrior importer (js/taskwarrior/taskwarrior.js toPlan / parseDate) and urgency inherit
   (lib/urgency.js scoreAll). Every check failed before its fix. Ids R11U-xx.
   R11U-01..04 (R11-06) prototype-named keys in a Taskwarrior file: no exception, no function values, no rule without a
           frequency; a file that still can't be planned is an {error}.
   R11U-05 (Taskwarrior round-2 re-audit) impossible dates are refused, never rolled over: the field stays empty, the raw
           value stays in ext.raw, the preview warns.
   R11U-06 (info) ext.raw is capped per task.
   R11U-07 (R11-07) urgency inherit over a 20,000-task blocking chain: no stack overflow, and the chain inherits.
   Run: node app/test/r11.test.js */
"use strict";
const assert = require("node:assert");
const TWA = require("../js/taskwarrior/taskwarrior.js");
const U = require("../lib/urgency.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const base = o => Object.assign({ uuid: "11111111-1111-4111-8111-111111111111", description: "x", status: "pending", entry: "20261101T100000Z" }, o);

ok("R11U-01 UDA keys __proto__ / constructor / toString / hasOwnProperty: a plan, no exception", () => {
  for (const key of ["__proto__", "constructor", "toString", "hasOwnProperty", "prototype", "valueOf"]) {
    const text = `[{"uuid":"a1","description":"t","status":"pending","entry":"20261101T100000Z",${JSON.stringify(key)}:"v"}]`;
    const r = TWA.toPlan(text);
    assert.ok(!r.error, key + ": " + r.error); assert.strictEqual(r.tasks.length, 1, key);
    const unsafe = ["__proto__", "constructor", "prototype"].includes(key);
    if (unsafe) assert.ok(r.warnings.some(w => w.includes(key)), key + " is listed as skipped: " + r.warnings.join(" | "));
    else { assert.ok(r.twFields.some(f => f.name === key), key + " becomes a property"); assert.strictEqual(r.twMeta[r.tasks[0].key].uda[key], "v"); }
    assert.strictEqual(JSON.stringify(r.tasks[0].ext.raw).includes("__proto__"), false);
  }
  assert.strictEqual(({}).v, undefined, "no global pollution");
});

ok("R11U-02 priority / recur named after Object.prototype members are not read through the prototype", () => {
  const r = TWA.toPlan([base({ priority: "constructor" })]);
  assert.strictEqual(r.tasks[0].priority, 0);
  assert.strictEqual(TWA.toPlan([base({ priority: "toString" })]).tasks[0].priority, 0);
  assert.strictEqual(TWA.toPlan([base({ priority: "H" })]).tasks[0].priority, 3);
  assert.strictEqual(TWA.recurRule("constructor"), null); assert.strictEqual(TWA.recurRule("hasOwnProperty"), null);
  const r2 = TWA.toPlan([base({ status: "recurring", recur: "constructor" }), base({ uuid: "c1", parent: "11111111-1111-4111-8111-111111111111", imask: 1, recur: "constructor" })]);
  assert.ok(!r2.tasks[0].recurrence, "no rule without a frequency: " + JSON.stringify(r2.tasks[0].recurrence));
  assert.ok(r2.warnings.some(w => /could not be read/.test(w)));
});

ok("R11U-03 parent / uuid / depends / project named __proto__ or toString: no exception", () => {
  const r = TWA.toPlan([base({ uuid: "p1", parent: "__proto__" }), base({ uuid: "toString", parent: "toString", depends: ["__proto__", "constructor"], project: "__proto__.constructor" })]);
  assert.ok(!r.error, r.error); assert.strictEqual(r.tasks.length, 2);
  assert.ok(r.projects.length >= 1);
});

ok("R11U-04 a file the planner still can't handle is an {error}, not an exception", () => {
  const cyc = base({}); cyc.self = cyc; // not JSON: a caller passing records directly
  const r = TWA.toPlan([cyc]);
  assert.ok(r && typeof r.error === "string" && /could not be read/.test(r.error), JSON.stringify(r && r.error));
});

ok("R11U-05 impossible dates are refused, not rolled over; the raw value is kept and the preview warns", () => {
  for (const v of ["2026-99-99", "20269999T000000Z", "2026-02-30", "20260230T100000Z", "2026-02-30T10:00:00Z", "2026-13-01", "20261101T250000Z"]) assert.strictEqual(TWA.parseDate(v), null, v);
  assert.ok(TWA.parseDate("2024-02-29") != null && TWA.parseDate("20261118T170000Z") != null && TWA.parseDate("2026-02-28T10:00:00+0100") != null);
  const r = TWA.toPlan([base({ due: "2026-99-99", scheduled: "20260230T100000Z" })]);
  const t = r.tasks[0];
  assert.ok(!t.due && !t.planned, "no rolled-over dates: " + JSON.stringify([t.due, t.planned]));
  assert.strictEqual(t.ext.raw.task.due, "2026-99-99"); assert.strictEqual(t.ext.raw.task.scheduled, "20260230T100000Z");
  assert.ok(r.warnings.some(w => /not real dates.*: 2$/.test(w)), r.warnings.join(" | "));
});

ok("R11U-06 ext.raw is capped per task (32 KB): standard fields kept, marked truncated, warned", () => {
  const big = base({ description: "big" }); for (let k = 0; k < 40; k++) big["uda" + k] = "v".repeat(2000);
  const r = TWA.toPlan([big, base({ uuid: "small", description: "small", uda0: "x" })]);
  const [a, b] = r.tasks;
  assert.ok(JSON.stringify(a.ext.raw).length <= 32 * 1024 && a.ext.raw.truncated === true && a.ext.raw.task.uuid === big.uuid && a.ext.raw.task.description === "big" && !("uda0" in a.ext.raw.task));
  assert.ok(!b.ext.raw.truncated && b.ext.raw.task.uda0 === "x", "a small record is kept whole");
  assert.ok(r.warnings.some(w => /32 KB/.test(w)));
  const huge = base({ description: "d".repeat(40000) });
  const h = TWA.toPlan([huge]).tasks[0];
  assert.ok(h.ext.raw.truncated && h.ext.raw.task.uuid === huge.uuid && JSON.stringify(h.ext.raw).length < 1000, "uuid only when even the standard fields are too big");
  assert.strictEqual(TWA.toExport([Object.assign({ id: "x", title: "big", tags: [], createdAt: 1, updatedAt: 2 }, { ext: a.ext })], [])[0].uuid, big.uuid, "the export keeps the uuid");
});

ok("R11U-07 urgency inherit over a 20,000-task blocking chain: no stack overflow, the head inherits the tail's score", () => {
  const N = 20000, f = {}, b = {};
  for (let i = 0; i < N; i++) { f["t" + i] = { blocking: i + 1 < N, blocked: i > 0 }; b["t" + i] = i + 1 < N ? ["t" + (i + 1)] : []; }
  f["t" + (N - 1)] = { blocked: true, priority: "H", tags: ["next"] };
  const r = U.scoreAll(f, b, { inherit: true }, Date.now());
  assert.strictEqual(r.t0, r["t" + (N - 1)]); assert.ok(r.t0 > 15);
  // a cycle in the middle and a branch: everything reachable counts, a cycle shares one value
  const g = U.scoreAll({ a: { blocking: true }, b: { blocking: true }, c: { blocking: true }, d: { priority: "H", tags: ["next"] }, e: {} }, { a: ["b"], b: ["c"], c: ["b", "d"], e: ["a"] }, { inherit: true }, Date.now());
  assert.ok(g.a === g.d && g.b === g.d && g.c === g.d && g.e === g.d, JSON.stringify(g));
});

ok("R11U-08 (info) history / burndown with an entry date in 1970 show the recent periods, not the 1970s", () => {
  const B = require("../lib/twb.js");
  const now = new Date(2026, 10, 21, 12).getTime(), day = 86400000;
  const items = [{ created: 1000 }, { created: now - 2 * day, completed: now - day }];
  const h = B.history(items, "day", { now });
  assert.strictEqual(h[h.length - 1].key, "2026-11-21"); assert.ok(h.length <= 400 && h[0].key > "2025");
  assert.strictEqual(h.reduce((a, r) => a + r.completed, 0), 1);
  const b = B.burndown(items, "day", { now });
  assert.strictEqual(b[b.length - 1].key, "2026-11-21"); assert.ok(b[0].key > "2025"); assert.strictEqual(b[b.length - 1].done, 1);
  assert.strictEqual(B.history(items, "year", { now })[0].key, "1970", "a coarse period still reaches back when it fits");
});

console.log(`# ${n} r11 checks passed`);
