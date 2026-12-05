/* lib/twb.js: Taskwarrior wave B pure helpers: context write defaults, history and burndown buckets, multi-key sort, report
   column formats, colour rule precedence and contrast. Ids TWL-xx. Run: node app/test/twb.test.js */
"use strict";
const assert = require("node:assert");
const L = require("../lib/twb.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const at = (s, h = 10) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, h).getTime(); };
const NOW = at("2026-11-16");

ok("TWL-01 a context's filter implies write defaults: tags, context, project, priority, properties; alternatives imply nothing", () => {
  assert.deepStrictEqual(L.impliedDefaults("+work project:Job @office"), { tags: ["work"], contexts: ["office"], project: "Job", priority: null, props: {} });
  assert.deepStrictEqual(L.impliedDefaults('#home && project:"Home stuff" priority:H size:large -#later'), { tags: ["home"], contexts: [], project: "Home stuff", priority: 3, props: { size: "large" } }); // priority:H = 3 High, the shared table (lib/tw-prio.js)
  assert.deepStrictEqual(L.impliedDefaults("tag:errand due:today status:next"), { tags: ["errand"], contexts: [], project: null, priority: null, props: {} }, "status and dates are read-only conditions");
  assert.deepStrictEqual(L.impliedDefaults("+work or +home").tags, [], "OR");
  assert.deepStrictEqual(L.impliedDefaults("+work || +home").tags, []);
  assert.deepStrictEqual(L.impliedDefaults("").tags, []);
});

ok("TWL-02 periods: day, week (week start), month and year keys; the next key", () => {
  assert.strictEqual(L.periodKey(at("2026-11-18"), "day"), "2026-11-18");
  assert.strictEqual(L.periodKey(at("2026-11-18"), "week", 1), "2026-11-16", "Monday start");
  assert.strictEqual(L.periodKey(at("2026-11-18"), "week", 0), "2026-11-15", "Sunday start");
  assert.strictEqual(L.periodKey(at("2026-11-18"), "month"), "2026-11"); assert.strictEqual(L.periodKey(at("2026-11-18"), "year"), "2026");
  assert.strictEqual(L.nextPeriod("2026-12", "month"), "2027-01"); assert.strictEqual(L.nextPeriod("2026-12-28", "week"), "2027-01-04"); assert.strictEqual(L.nextPeriod("2026", "year"), "2027");
});

ok("TWL-03 history: added, completed and deleted per period, with empty periods in between", () => {
  const items = [{ created: at("2026-11-02"), completed: at("2026-11-10") }, { created: at("2026-11-03"), deleted: at("2026-11-04") }, { created: at("2026-11-12") }, { created: at("2026-10-01"), completed: at("2026-11-13") }];
  const w = L.history(items, "week", { now: NOW, weekStart: 1 });
  assert.strictEqual(w[0].key, "2026-09-28"); assert.strictEqual(w[w.length - 1].key, "2026-11-16");
  const nov2 = w.find(r => r.key === "2026-11-02"), nov9 = w.find(r => r.key === "2026-11-09");
  assert.deepStrictEqual([nov2.added, nov2.completed, nov2.deleted, nov2.net], [2, 0, 1, 1]);
  assert.deepStrictEqual([nov9.added, nov9.completed, nov9.deleted], [1, 2, 0]);
  assert.ok(w.some(r => r.key === "2026-10-12" && r.added === 0), "empty weeks are listed");
  const m = L.history(items, "month", { now: NOW });
  assert.deepStrictEqual(m.map(r => [r.key, r.added, r.completed, r.deleted]), [["2026-10", 1, 0, 0], ["2026-11", 3, 2, 1]]);
  assert.deepStrictEqual(L.history(items, "year", { now: NOW }).map(r => r.added), [4]);
  assert.deepStrictEqual(L.history([], "day"), []);
});

ok("TWL-04 burndown: pending, started and done at the end of each period", () => {
  const items = [{ created: at("2026-11-09"), completed: at("2026-11-11") }, { created: at("2026-11-09"), started: at("2026-11-12") }, { created: at("2026-11-10") }, { created: at("2026-11-10"), deleted: at("2026-11-12") }];
  const d = L.burndown(items, "day", { now: at("2026-11-13", 12) });
  assert.deepStrictEqual(d.map(r => [r.key, r.pending, r.started, r.done]), [["2026-11-09", 2, 0, 0], ["2026-11-10", 4, 0, 0], ["2026-11-11", 3, 0, 1], ["2026-11-12", 1, 1, 1], ["2026-11-13", 1, 1, 1]]);
  const w = L.burndown(items, "week", { now: at("2026-11-13", 12) });
  assert.deepStrictEqual(w.map(r => [r.key, r.pending, r.started, r.done]), [["2026-11-09", 1, 1, 1]]);
});

ok("TWL-05 multi-key sort with a direction per key, blanks last", () => {
  const rows = [{ p: 2, d: "2026-11-20", t: "b" }, { p: 4, d: null, t: "a" }, { p: 2, d: "2026-11-18", t: "c" }, { p: null, d: "2026-11-01", t: "d" }];
  const s = rows.slice().sort(L.sortBy([{ key: "p", dir: "desc" }, { key: "d", dir: "asc" }], (r, k) => r[k]));
  assert.deepStrictEqual(s.map(r => r.t), ["a", "c", "b", "d"]);
  const s2 = rows.slice().sort(L.sortBy([{ key: "d", dir: "desc" }], (r, k) => r[k]));
  assert.deepStrictEqual(s2.map(r => r.t), ["b", "c", "d", "a"], "blank dates last in either direction");
});

ok("TWL-06 column formats: date relative / ISO / countdown, description truncated / count, project full / parent / indented", () => {
  assert.strictEqual(L.fmtDateCol("2026-11-19", "relative", NOW), "in 3d"); assert.strictEqual(L.fmtDateCol("2026-11-14", "relative", NOW), "2d ago"); assert.strictEqual(L.fmtDateCol("2026-11-16", "relative", NOW), "today");
  assert.strictEqual(L.fmtDateCol("2026-11-16T13:30", "relative", NOW), "in 3h 30m");
  assert.strictEqual(L.fmtDateCol("2026-11-20T09:00", "iso", NOW), "2026-11-20 09:00"); assert.strictEqual(L.fmtDateCol("2026-11-20", "iso", NOW), "2026-11-20");
  assert.strictEqual(L.fmtDateCol("2026-11-19T14:00", "countdown", NOW), "3d 4h"); assert.strictEqual(L.fmtDateCol("2026-11-14T10:00", "countdown", NOW), "-2d");
  assert.strictEqual(L.fmtDateCol(null, "iso", NOW), "");
  assert.strictEqual(L.fmtDescCol("A rather long task description here", "truncated", 0, 12), "A rather lo…"); assert.strictEqual(L.fmtDescCol("Call", "count", 3), "Call [3]"); assert.strictEqual(L.fmtDescCol("Call", "count", 0), "Call");
  assert.strictEqual(L.fmtProjectCol(["Home", "Garden"], "full"), "Home / Garden"); assert.strictEqual(L.fmtProjectCol(["Home", "Garden"], "parent"), "Home");
  assert.strictEqual(L.fmtProjectCol(["Home", "Garden", "Pond"], "indented"), "    Pond"); assert.strictEqual(L.fmtProjectCol([], "full"), "");
});

ok("TWL-07 colour rules: precedence order, first match or merge, switched-off rules skipped; readable text colours", () => {
  const rules = [{ id: "over", fg: "#c00000" }, { id: "off", bg: "#ffff00", on: false }, { id: "tag", bg: "#ddeeff" }, { id: "kw", fg: "#008000", bg: "#eeeeee" }];
  const hit = ids => r => ids.includes(r.id);
  assert.deepStrictEqual(L.pickColors(rules, hit(["over", "tag", "kw", "off"]), false), { fg: "#c00000", bg: null, ids: ["over"] });
  assert.deepStrictEqual(L.pickColors(rules, hit(["over", "tag", "kw", "off"]), true), { fg: "#c00000", bg: "#ddeeff", ids: ["over", "tag"] });
  assert.deepStrictEqual(L.pickColors(rules, hit(["kw"]), true), { fg: "#008000", bg: "#eeeeee", ids: ["kw"] });
  assert.deepStrictEqual(L.pickColors(rules, hit([]), true), { fg: null, bg: null, ids: [] });
  assert.ok(Math.abs(L.contrast("#000000", "#ffffff") - 21) < 0.01);
  assert.strictEqual(L.readableOn("#ffffcc", "#ffff00"), "#1d1d1b", "yellow text on pale yellow is replaced");
  assert.strictEqual(L.readableOn("#202020"), "#ffffff"); assert.strictEqual(L.readableOn("#ffffff", "#c00000"), "#c00000", "a readable colour is kept");
  assert.strictEqual(L.mix("#ff0000", "#000000", 0.5), "#800000");
});

console.log(`twb.test.js: ${n} checks passed`);
