/* lib/urgency.js: Taskwarrior's documented urgency terms and default coefficients (wave B item 3). Ids TWU-xx.
   Run: node app/test/urgency.test.js */
"use strict";
const assert = require("node:assert");
const U = require("../lib/urgency.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const DAY = 86400000;
const NOW = new Date(2026, 10, 16, 10, 0, 0).getTime();
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.0011, `${m || ""} ${a} ≈ ${b}`);

ok("TWU-01 default coefficients equal Taskwarrior's documented defaults", () => {
  const d = U.DEFAULTS;
  assert.deepStrictEqual([d.next, d.due, d.blocking, d.priorityH, d.priorityM, d.priorityL, d.scheduled, d.active, d.age, d.ageMax, d.annotations, d.tags, d.project, d.waiting, d.blocked, d.inherit],
    [15, 12, 8, 6, 3.9, 1.8, 5, 4, 2, 365, 1, 1, 1, -3, -5, false]);
});

ok("TWU-02 due curve: 0.2 at 14+ days ahead, 1.0 at 7+ days overdue, linear in between", () => {
  near(U.dueFactor(NOW + 30 * DAY, NOW), 0.2, "far future");
  near(U.dueFactor(NOW + 14 * DAY, NOW), 0.2, "14 days ahead");
  near(U.dueFactor(NOW, NOW), 0.733, "due now");
  near(U.dueFactor(NOW - 7 * DAY, NOW), 1, "7 days overdue");
  near(U.dueFactor(NOW - 40 * DAY, NOW), 1, "long overdue");
  near(U.dueFactor(NOW + 7 * DAY, NOW), 0.4667, "7 days ahead");
  assert.strictEqual(U.dueFactor(null, NOW), 0);
  near(U.score({ due: NOW }, {}, NOW), 8.8, "a task due now scores 12 × 0.733 = 8.8");
});

ok("TWU-03 tags and annotations: 0.8 / 0.9 / 1.0 for one / two / three or more", () => {
  assert.deepStrictEqual([0, 1, 2, 3, 7].map(U.countFactor), [0, 0.8, 0.9, 1, 1]);
  near(U.score({ tags: ["home"] }, {}, NOW), 0.8);
  near(U.score({ tags: ["a", "b"], annotations: 3 }, {}, NOW), 1.9);
});

ok("TWU-04 priority H / M / L, project, active, scheduled, waiting, blocked, blocking", () => {
  near(U.score({ priority: "H" }, {}, NOW), 6); near(U.score({ priority: "M" }, {}, NOW), 3.9); near(U.score({ priority: "L" }, {}, NOW), 1.8);
  near(U.score({ project: ["Home"] }, {}, NOW), 1);
  near(U.score({ active: true }, {}, NOW), 4);
  near(U.score({ scheduled: NOW - DAY }, {}, NOW), 5, "scheduled in the past counts");
  near(U.score({ scheduled: NOW + DAY }, {}, NOW), 0, "scheduled in the future does not");
  near(U.score({ waiting: true }, {}, NOW), -3); near(U.score({ blocked: true }, {}, NOW), -5); near(U.score({ blocking: true }, {}, NOW), 8);
  near(U.score({ project: ["Home"], tags: ["x"] }, {}, NOW), 1.8, "a new task with a project and one tag: 1.8");
});

ok("TWU-05 age grows to its maximum; ageMax 0 means always the full coefficient", () => {
  near(U.score({ created: NOW - 365 * DAY }, {}, NOW), 2);
  near(U.score({ created: NOW - 730 * DAY }, {}, NOW), 2, "capped");
  near(U.score({ created: NOW - 73 * DAY }, {}, NOW), 0.4, "73 / 365 × 2");
  near(U.score({ created: NOW - 10 * DAY }, { ageMax: 20 }, NOW), 1);
  near(U.score({ created: NOW }, { ageMax: 0 }, NOW), 2);
});

ok("TWU-06 the next tag adds 15; edited coefficients replace the defaults", () => {
  near(U.score({ tags: ["next"] }, {}, NOW), 15.8, "next 15 + one tag 0.8");
  near(U.score({ tags: ["next"] }, { next: 20, tags: 0 }, NOW), 20);
  near(U.score({ priority: "H" }, { priorityH: "10" }, NOW), 10, "numeric strings from a form are read");
  near(U.score({ priority: "H" }, { priorityH: "abc" }, NOW), 6, "garbage keeps the default");
});

ok("TWU-07 per-tag, per-project (parents too), per-keyword, per-property and per-value coefficients", () => {
  const coef = { tags: 0, project: 0, user: [{ kind: "tag", name: "Home", coef: 2 }, { kind: "project", name: "work", coef: 3 }, { kind: "keyword", name: "invoice", coef: 4 },
    { kind: "prop", name: "estimate", coef: 0.5 }, { kind: "prop", name: "size", value: "large", coef: -1 }] };
  near(U.score({ tags: ["home"] }, coef, NOW), 2, "tag, case-insensitive");
  near(U.score({ project: ["Garden", "Work"] }, coef, NOW), 3, "a parent project matches");
  near(U.score({ text: "Send the INVOICE" }, coef, NOW), 4);
  near(U.score({ props: { Estimate: 3 } }, coef, NOW), 0.5, "property set");
  near(U.score({ props: { Estimate: "" } }, coef, NOW), 0, "an empty property does not count");
  near(U.score({ props: { size: "Large" } }, coef, NOW), -1, "property value");
  near(U.score({ props: { size: ["small", "large"] } }, coef, NOW), -1, "a value inside a list");
  const t = U.terms({ tags: ["home"], due: NOW }, coef, NOW).map(x => x.key);
  assert.deepStrictEqual(t, ["due", "tag:Home"], "terms name what contributed");
});

ok("TWU-08 inheritance: a blocking task takes the highest urgency along the chain it blocks (off by default)", () => {
  const facts = { a: { blocking: true }, b: { blocking: true, blocked: true }, c: { blocked: true, priority: "H", tags: ["next"] } };
  const blocks = { a: ["b"], b: ["c"] };
  const off = U.scoreAll(facts, blocks, {}, NOW);
  near(off.a, 8); near(off.c, 16.8, "15 + 0.8 + 6 − 5");
  const on = U.scoreAll(facts, blocks, { inherit: true }, NOW);
  near(on.a, 16.8, "a inherits c through b"); near(on.b, 16.8); near(on.c, 16.8);
  const cyc = U.scoreAll({ x: { blocking: true }, y: { blocking: true, priority: "H" } }, { x: ["y"], y: ["x"] }, { inherit: true }, NOW);
  near(cyc.x, 14, "a cycle terminates"); near(cyc.y, 14);
});

console.log(`# ${n} urgency checks passed`);
