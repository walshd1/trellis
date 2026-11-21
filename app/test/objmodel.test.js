/* lib/objmodel.js: built-in types, the migration plan of project fields into the property library, query conditions and
   sorts over any object, mentions / links and the date index (object-model wave; CONTRACT.md "Object model").
   Run: node app/test/objmodel.test.js */
"use strict";
const assert = require("node:assert");
const M = require("../lib/objmodel.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const NOW = new Date(2026, 10, 16, 10, 0, 0).getTime();

ok("OMU-01 built-in types and layouts: page, note, task, bookmark, human, query, collection, project; deterministic record ids", () => {
  assert.deepStrictEqual(M.LAYOUTS, ["basic", "profile", "task", "note", "set", "collection", "bookmark"]);
  const keys = M.BUILTIN.map(b => b.key);
  ["page", "note", "task", "bookmark", "human", "set", "collection", "project"].forEach(k => assert.ok(keys.includes(k), k));
  M.BUILTIN.forEach(b => assert.ok(M.LAYOUTS.includes(b.layout), b.key));
  assert.strictEqual(M.builtinRecId("task"), "ot-task");
  ["text", "number", "date", "select", "multi", "object", "files", "checkbox", "url", "email", "phone", "createdBy", "modifiedBy", "created", "modified"].forEach(f => assert.ok(M.FORMATS.includes(f), f));
});

ok("OMU-02 migration plan: one library property per project field, same id, options / format copied, idempotent, deleted projects skipped", () => {
  const projects = {
    a: { id: "a", fields: [{ id: "f1", name: "Genre", type: "select", options: [{ id: "o", name: "SF", color: "#888" }] }, { id: "f2", name: "Pages", type: "number", format: { style: "plain" } }] },
    b: { id: "b", fields: [{ id: "f1", name: "Genre (dup id)", type: "text" }, { id: "f3", name: "", type: "date" }] },
    c: { id: "c", deletedAt: 1, fields: [{ id: "f9", name: "Gone", type: "text" }] },
  };
  const plan = M.migratePlan(projects, new Set());
  assert.deepStrictEqual(plan.map(x => x.id), ["f1", "f2", "f3"]);
  assert.strictEqual(plan[0].ptype, "select"); assert.strictEqual(plan[0].src, "a"); assert.deepStrictEqual(plan[0].options, projects.a.fields[0].options);
  assert.notStrictEqual(plan[0].options, projects.a.fields[0].options, "a copy");
  assert.strictEqual(plan[2].title, "Property", "an unnamed field gets a name");
  assert.deepStrictEqual(M.migratePlan(projects, new Set(["f1", "f2", "f3"])), [], "idempotent");
});

ok("OMU-03 conditions per format: text, number, date (relative), list (any / all / none), checkbox, empty", () => {
  const T = (c, v, f) => M.test(c, v, f, NOW);
  assert.ok(T({ op: "has", v: "dun" }, "Dune", "text")); assert.ok(!T({ op: "is", v: "dun" }, "Dune", "text")); assert.ok(T({ op: "isnot", v: "x" }, "Dune", "text"));
  assert.ok(T({ op: ">", v: 300 }, 412, "number")); assert.ok(!T({ op: "<", v: 300 }, 412, "number")); assert.ok(T({ op: "!=", v: 3 }, null, "number"));
  assert.ok(T({ op: "before", v: "today" }, "2026-11-15", "date")); assert.ok(T({ op: "on", v: "tomorrow" }, "2026-11-17", "date"));
  assert.ok(T({ op: "after", v: "now-7d" }, NOW - 864e5, "created")); assert.ok(T({ op: "within", v: 3 }, "2026-11-18", "date")); assert.ok(!T({ op: "within", v: 1 }, "2026-11-18", "date"));
  assert.ok(T({ op: "any", v: ["a", "b"] }, ["b"], "multi")); assert.ok(!T({ op: "all", v: ["a", "b"] }, ["b"], "multi")); assert.ok(T({ op: "none", v: ["a"] }, "b", "select"));
  assert.ok(T({ op: "checked" }, true, "checkbox")); assert.ok(T({ op: "empty" }, [], "object")); assert.ok(T({ op: "notempty" }, "x", "text"));
  assert.deepStrictEqual(M.OPS("number").slice(0, 3), ["=", "!=", ">"]); assert.ok(M.OPS("object").includes("any"));
});

ok("OMU-04 queries over mixed rows: by type and conditions (all / any); sorts with empty values last", () => {
  const rows = [{ id: "p1", type: "book", title: "Dune", n: 412 }, { id: "t1", type: "task", title: "Read Dune", n: null }, { id: "p2", type: "book", title: "Emma", n: 250 }];
  const getV = (r, k) => ({ value: k === "type" ? r.type : k === "title" ? r.title : r.n, format: k === "title" ? "text" : k === "type" ? "select" : "number" });
  assert.deepStrictEqual(M.query(rows, { types: ["book"] }, getV, NOW).map(r => r.id), ["p1", "p2"]);
  assert.deepStrictEqual(M.query(rows, { conds: [{ key: "title", op: "has", v: "dune" }] }, getV, NOW).map(r => r.id), ["p1", "t1"]);
  assert.deepStrictEqual(M.query(rows, { any: true, conds: [{ key: "n", op: ">", v: 400 }, { key: "title", op: "is", v: "emma" }] }, getV, NOW).map(r => r.id), ["p1", "p2"]);
  const cmp = (a, b) => (typeof a === "number" ? a - b : String(a).localeCompare(String(b)));
  assert.deepStrictEqual(M.sortRows(rows, [{ key: "n", dir: "desc" }], getV, cmp).map(r => r.id), ["p1", "p2", "t1"]);
  assert.deepStrictEqual(M.sortRows(rows, [{ key: "title" }], getV, cmp).map(r => r.id), ["p1", "p2", "t1"]);
});

ok("OMU-05 dates as objects: mentions and links in text; the day index lists created, edited, due / dated and mentioned objects", () => {
  assert.deepStrictEqual(M.mentions("Call @date(2026-11-17) and @remind(2026-11-18 09:00), see [[date:2026-11-19]]"), ["2026-11-17", "2026-11-18", "2026-11-19"]);
  assert.deepStrictEqual(M.links("[[page:abc|A]] then [[task:t1]] and [x](#taskpage-t2)"), ["abc", "t1", "t2"]);
  const d = "2026-11-16"; const at = (h, day = 16) => new Date(2026, 10, day, h).getTime();
  const ix = M.dayIndex([
    { id: "made", created: at(9), modified: at(11) },
    { id: "edited", created: at(9, 10), modified: at(12) },
    { id: "logged", created: at(9, 10), modified: at(9, 12), edits: [at(8)] },
    { id: "due", created: at(9, 1), dates: ["2026-11-16"] },
    { id: "ment", created: at(9, 1), text: "on @date(2026-11-16)" },
    { id: "other", created: at(9, 1), modified: at(9, 2) },
  ], d);
  assert.deepStrictEqual(ix, { created: ["made"], edited: ["edited", "logged"], due: ["due"], mentioned: ["ment"] });
  assert.strictEqual(M.shiftDay("2026-12-31", 1), "2027-01-01"); assert.strictEqual(M.ymdOf("now+2w", NOW), "2026-11-30");
});

ok("TWP-01 durations (Taskwarrior UDA type duration): 1h30m, 90m, 1.5h, 2d, 1w, ISO 8601, plain minutes; formatting both ways", () => {
  const cases = { "1h30m": 90, "90m": 90, "1.5h": 90, "2d": 2880, "1w": 10080, "3d4h": 4560, "2 hours 15 min": 135, PT1H30M: 90, P2DT3H: 3060, P1W: 10080, "45": 45 };
  Object.entries(cases).forEach(([s, v]) => assert.strictEqual(M.parseDuration(s), v, s));
  ["abc", "1h foo", "", "p", "-5"].forEach(s => assert.strictEqual(M.parseDuration(s), null, JSON.stringify(s)));
  assert.strictEqual(M.fmtDuration(90), "1h 30m"); assert.strictEqual(M.fmtDuration(10080 + 2 * 1440 + 210), "1w 2d 3h 30m"); assert.strictEqual(M.fmtDuration(0), "0m");
  assert.strictEqual(M.isoDuration(90), "PT1H30M"); assert.strictEqual(M.isoDuration(2 * 1440 + 180), "P2DT3H"); assert.strictEqual(M.isoDuration(2880), "P2D"); assert.strictEqual(M.isoDuration(0), "PT0M");
  assert.strictEqual(M.parseDuration(M.isoDuration(4567)), 4567, "round trip");
});

ok("TWP-02 global properties and their defaults for new records (only values a record does not set)", () => {
  const recs = [{ id: "g1", otype: "prop", global: true, def: 3 }, { id: "g2", otype: "prop", global: true, def: ["o1"] }, { id: "g3", otype: "prop", global: true }, { id: "p4", otype: "prop", def: 9 }, { id: "g5", otype: "prop", global: true, def: "x", deletedAt: 1 }];
  assert.deepStrictEqual(M.globalProps(recs).map(r => r.id), ["g1", "g2", "g3"]);
  assert.deepStrictEqual(M.defaultsFor(recs, {}), { g1: 3, g2: ["o1"] });
  assert.deepStrictEqual(M.defaultsFor(recs, { g1: 5, g2: [] }), { g2: ["o1"] }, "a set value wins; an empty list takes the default");
  const d = M.defaultsFor(recs, null); d.g2.push("x"); assert.deepStrictEqual(recs[1].def, ["o1"], "defaults are copies");
});

console.log(`objmodel.test.js: ${n} checks passed`);
