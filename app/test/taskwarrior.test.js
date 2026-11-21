/* Taskwarrior gap wave A (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-1 fixes"): pure parts.
   Run: node app/test/taskwarrior.test.js. Test ids TWA-xx. */
"use strict";
const assert = require("node:assert");
global.Recur = require("../js/recur.js");
const { QuickAdd, Filter } = require("../js/parse.js");
const Engine = require("../js/engine.js");

let pass = 0, fail = 0; const failures = [];
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; failures.push(`✗ ${name}\n    ${String(e && e.stack || e).split("\n").slice(0, 4).join("\n    ")}`); } }
const NOW = new Date(2026, 10, 16, 10, 0); // Monday 16 Nov 2026 10:00

/* ---------- bug 1: NOT x ---------- */
{
  const T = [{ id: "a", title: "foo bar", tags: ["weekend"], projectId: "h", status: "next" }, { id: "b", title: "dog chow", tags: ["errand"], projectId: "g", status: "next" }, { id: "c", title: "Pay rent", status: "next" }];
  const ctx = { now: NOW, projects: { h: { name: "TWHome" }, g: { name: "Garden", parentId: "h" } } };
  const hits = (q, fn) => T.filter((fn || Filter.search)(q, ctx).test).map(t => t.id).join("");
  test("TWA-01 NOT #tag / NOT project:X / NOT word behave like -term (search and saved filters)", () => {
    for (const fn of [Filter.search, Filter.compile]) {
      assert.strictEqual(hits("NOT #weekend", fn), hits("-#weekend", fn));
      assert.strictEqual(hits("NOT #weekend", fn), "bc");
      assert.strictEqual(hits("NOT project:TWHome", fn), "c");
      assert.strictEqual(hits("NOT foo", fn), "bc");
    }
  });
  test("TWA-02 NOT next to trellis operators becomes !, Vikunja 'not in' and quoted NOT are untouched", () => {
    assert.strictEqual(Filter.normalizeNot("NOT foo & dog"), "!foo & dog");
    assert.strictEqual(Filter.normalizeNot("priority not in 3, 4"), "priority not in 3, 4");
    assert.strictEqual(Filter.normalizeNot('"NOT x"'), '"NOT x"');
    assert.strictEqual(hits("NOT foo & dog"), "b");
  });
}

/* ---------- bug 3: numeric slash dates follow the Date format setting, then the locale ---------- */
test("TWA-03 11/19/2026 parses month-first with Date format mdy; 12/1/2026 follows the setting; the only valid reading wins", () => {
  const pd = (s, set) => QuickAdd.parseDate(s, NOW, Object.assign({ weekStart: 1 }, set));
  assert.strictEqual(pd("11/19/2026", { dateFormat: "mdy" }), "2026-11-19");
  assert.strictEqual(pd("12/1/2026", { dateFormat: "mdy" }), "2026-12-01");
  assert.strictEqual(pd("12/1/2026", { dateFormat: "dmy" }), "2026-01-12");
  assert.strictEqual(pd("12/1/2026", { dateFormat: "dmon" }), "2026-01-12");
  assert.strictEqual(pd("11/19/2026", { dateFormat: "dmy" }), "2026-11-19"); // only the month-first reading is a date
  assert.strictEqual(pd("19/11/2026", { dateFormat: "mdy" }), "2026-11-19");
  const r = QuickAdd.parse("Pay bill 11/19/2026", { mode: "trellis", now: NOW, settings: { dateFormat: "mdy" } });
  assert.strictEqual(r.title, "Pay bill"); assert.strictEqual(r.due, "2026-11-19");
});
test("TWA-04 without a Date format, the locale decides (en-US month-first, en-GB / de day-first)", () => {
  const q = (s, locale) => QuickAdd.parse("Thing " + s, { mode: "trellis", now: NOW, locale, settings: {} }).due;
  assert.strictEqual(q("12/1/2026", "en-US"), "2026-12-01");
  assert.strictEqual(q("12/1/2026", "en-GB"), "2026-01-12");
  assert.strictEqual(q("12/1/2026", "de-DE"), "2026-01-12");
});

/* ---------- bug 4: "Blocked by" blocks ---------- */
{
  const c = Engine.ctxOf(NOW, {});
  const mk = (id, o) => Object.assign({ id, title: id, status: "next", createdAt: 1, relations: [] }, o);
  const link = (a, b) => { const [x, y] = Engine.relate(a, b, "blocked"); Object.assign(a, x); Object.assign(b, y); };
  test("TWA-05 a task with an open blocker is not available (Next, Focus, Today) until the blocker is done or trashed", () => {
    const a = mk("a", { due: "2026-11-16", focused: true }), b = mk("b"); link(a, b);
    let later = Engine.laterMap({}, [a, b], c);
    assert.ok(later.blocked.has("a") && !later.blocked.has("b"));
    assert.strictEqual(Engine.isAvailable(a, c, later), false);
    const fs = Engine.focusSections([a, b], {}, c);
    assert.ok(!fs.focus.some(t => t.id === "a") && fs.queued.some(t => t.id === "a"), "starred but blocked waits in queued");
    assert.ok(!fs.today.some(t => t.id === "a") && !fs.next.some(t => t.id === "a"));
    b.status = "done"; later = Engine.laterMap({}, [a, b], c);
    assert.strictEqual(Engine.isAvailable(a, c, later), true, "a done blocker unblocks");
    b.status = "next"; b.deletedAt = 1; later = Engine.laterMap({}, [a, b], c);
    assert.strictEqual(Engine.isAvailable(a, c, later), true, "a trashed blocker unblocks");
  });
  test("TWA-06 a dependency cycle does not loop: both tasks stay blocked until one is done", () => {
    const a = mk("a"), b = mk("b"); link(a, b); link(b, a);
    const later = Engine.laterMap({}, [a, b], c);
    assert.ok(later.blocked.has("a") && later.blocked.has("b"));
    b.status = "done"; assert.ok(!Engine.laterMap({}, [a, b], c).blocked.has("a"));
    assert.deepStrictEqual([...Engine.blockingIds([a, b])], []);
  });
  test("TWA-07 filter words blocked / unblocked / blocking and +BLOCKED / -BLOCKED", () => {
    const a = mk("a"), b = mk("b"), d = mk("d"); link(a, b);
    const byId = { a, b, d }; const T = [a, b, d];
    const q = s => T.filter(Filter.search(s, { now: NOW, tasks: byId }).test).map(t => t.id).join("");
    assert.strictEqual(q("blocked"), "a"); assert.strictEqual(q("unblocked"), "bd"); assert.strictEqual(q("blocking"), "b");
    assert.strictEqual(q("+BLOCKED"), "a"); assert.strictEqual(q("-BLOCKED"), "bd"); assert.strictEqual(q("+BLOCKING"), "b");
    Filter.setTasks(() => ({ byId })); assert.strictEqual(T.filter(Filter.compile("blocked", { now: NOW }).test).map(t => t.id).join(""), "a", "the app's task provider"); Filter.setTasks(null);
  });
}

/* ---------- gap #4: Taskwarrior date words ---------- */
test("TWA-08 named dates, durations, ISO, compact dates and arithmetic in date fields", () => {
  const pd = s => QuickAdd.parseDate(s, NOW, { weekStart: 1 }, { baseDue: "2026-11-30" });
  const want = { now: "2026-11-16T10:00", yesterday: "2026-11-15", sow: "2026-11-16", eow: "2026-11-22", soww: "2026-11-16", eoww: "2026-11-20", som: "2026-11-01", eom: "2026-11-30",
    soq: "2026-10-01", eoq: "2026-12-31", soy: "2026-01-01", eoy: "2026-12-31", eod: "2026-11-16", later: "9999-12-30", someday: "9999-12-30", "3wks": "2026-12-07", "1day": "2026-11-17",
    "9hrs": "2026-11-16T19:00", "2d": "2026-11-18", P1W: "2026-11-23", PT9H: "2026-11-16T19:00", "eom+2d": "2026-12-02", "fri-1d": "2026-11-19", "due-3d": "2026-11-27", dec: "2026-12-01",
    "now+9hrs": "2026-11-16T19:00", "2026-12-01-1w": "2026-11-24", easter: "2027-03-28", goodfriday: "2027-03-26", "eom 3pm": "2026-11-30T15:00" };
  for (const k of Object.keys(want)) assert.strictEqual(pd(k), want[k], k);
  const iso = new Date(Date.UTC(2013, 2, 14, 22, 30)); const loc = `${iso.getFullYear()}-${String(iso.getMonth() + 1).padStart(2, "0")}-${String(iso.getDate()).padStart(2, "0")}T${String(iso.getHours()).padStart(2, "0")}:${String(iso.getMinutes()).padStart(2, "0")}`;
  assert.strictEqual(pd("2013-03-14T22:30:00Z"), loc, "ISO with Z moves to local time");
  const cpt = new Date(Date.UTC(2026, 10, 18, 17, 0)); assert.strictEqual(pd("20261118T170000Z").slice(0, 10), `${cpt.getFullYear()}-${String(cpt.getMonth() + 1).padStart(2, "0")}-${String(cpt.getDate()).padStart(2, "0")}`);
  // Sunday: the work week is the coming one
  assert.strictEqual(QuickAdd.parseDate("soww", new Date(2026, 10, 22, 9), {}), "2026-11-23");
});
test("TWA-09 quick add takes the unambiguous words on their own and the rest after due/by/on", () => {
  const qa = t => { const r = QuickAdd.parse(t, { mode: "trellis", now: NOW, settings: {} }); return [r.title, r.due || null]; };
  assert.deepStrictEqual(qa("Pay rent eom"), ["Pay rent", "2026-11-30"]);
  assert.deepStrictEqual(qa("Pay rent due eom+2d"), ["Pay rent", "2026-12-02"]);
  assert.deepStrictEqual(qa("Call mum due 3d"), ["Call mum", "2026-11-19"]);
  assert.deepStrictEqual(qa("Print 3d model"), ["Print 3d model", null]);
  assert.deepStrictEqual(qa("Plan easter party"), ["Plan easter party", null]);
  assert.deepStrictEqual(qa("Report soq"), ["Report", "2026-10-01"]);
});
{
  const P = { h: { name: "Home" }, g: { name: "Garden", parentId: "h" } };
  const T = [
    { id: "a", title: "Paint the fence", projectId: "g", tags: ["weekend", "outdoor"], priority: 3, due: "2026-11-18", planned: "2026-11-16", status: "next", comments: [{ id: "c1", text: "Check the colour with Sam", at: 1 }], createdAt: 5, expires: "2026-12-31" },
    { id: "b", title: "Buy paint", projectId: "h", status: "next", start: "2026-11-20", createdAt: 9, priority: 1 },
    { id: "c", title: "Pay rent", due: "2026-12-01", status: "next", createdAt: 3, recurrence: { freq: "month", interval: 1 } },
    { id: "d", title: "File taxes", status: "done", completedAt: new Date(2026, 3, 1).getTime(), createdAt: 1 },
  ];
  const byId = Object.fromEntries(T.map(t => [t.id, t]));
  const q = s => { const c = Filter.search(s, { now: NOW, projects: P, tasks: byId, activeId: "b" }); assert.deepStrictEqual(c.errors, [], s + " " + c.errors.join("; ")); return T.filter(c.test).map(t => t.id).join(""); };
  test("TWA-10 date words in filters: due.before:eom, due:eom, dueDate < eom, due.by:eoy", () => {
    assert.strictEqual(q("due.before:eom"), "a"); assert.strictEqual(q("due.by:eoy"), "ac"); assert.strictEqual(q("due.after:eom"), "c");
    assert.strictEqual(q("due:<=eow"), "a"); assert.strictEqual(q("dueDate < eom+2d"), "ac"); assert.strictEqual(q("wait.after:now"), "b");
    assert.strictEqual(q("end.after:2026-01-01"), "d"); assert.ok(/Couldn.t read the date/.test(Filter.search("entry.before:zzz", { now: NOW }).errors[0]));
  });
  test("TWA-11 attribute modifiers on text, project, tags, priority, status", () => {
    assert.strictEqual(q("description.has:paint"), "ab"); assert.strictEqual(q("description.startswith:pay"), "c"); assert.strictEqual(q("description.endswith:fence"), "a");
    assert.strictEqual(q("description.word:paint"), "ab"); assert.strictEqual(q("description.word:pain"), ""); assert.strictEqual(q("description.noword:fence"), "bc"); assert.strictEqual(q("description.hasnt:paint"), "c");
    assert.strictEqual(q("project.is:Home"), "b"); assert.strictEqual(q("project.is:Home.Garden"), "a"); assert.strictEqual(q("project.not:Home"), "c"); assert.strictEqual(q("project.has:gar"), "a");
    assert.strictEqual(q("tags.has:week"), "a"); assert.strictEqual(q("tags.none:"), "bc"); assert.strictEqual(q("tags.any:"), "a");
    assert.strictEqual(q("priority.above:L"), "a"); assert.strictEqual(q("priority:H"), "a"); assert.strictEqual(q("priority.not:L"), "ac");
    assert.strictEqual(q("until.any:"), "a"); assert.strictEqual(q("scheduled.none:"), "bc"); assert.strictEqual(q("status.is:completed"), "d");
    const bad = Filter.search("due.sideways:eom", { now: NOW }); assert.ok(/Unknown modifier/.test(bad.errors[0]));
  });
  test("TWA-12 virtual tags map onto Trellis concepts", () => {
    const want = { OVERDUE: "", DUETODAY: "", TODAY: "", WEEK: "a", MONTH: "a", YEAR: "ac", DUE: "a", ACTIVE: "b", SCHEDULED: "a", WAITING: "b", READY: "ac", UNTIL: "a", ANNOTATED: "a", TAGGED: "a", PROJECT: "ab", PRIORITY: "ab", LATEST: "b", PENDING: "abc", RECURRING: "c" };
    for (const k of Object.keys(want)) assert.strictEqual(q("+" + k), want[k], "+" + k);
    assert.strictEqual(q("+COMPLETED"), "d"); assert.strictEqual(q("-TAGGED"), "bc"); assert.strictEqual(q("annotated"), "a"); assert.strictEqual(q("has:comments"), "a");
  });
  test("TWA-13 word searches match comment text (annotations)", () => {
    assert.strictEqual(q("colour"), "a"); assert.strictEqual(q('"with Sam"'), "a"); assert.strictEqual(q("-colour"), "bc");
  });
}

/* ======================= report ======================= */
failures.forEach(f => console.log(f));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
