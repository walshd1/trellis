/* Recurrence (js/core/recur.js Recur) in Node: the strict, fluid, exact and defer strategies; weekly, monthly, yearly
 * and hourly rules with month-end anchors; ends, skip and occurrence windows; RRULE parsing and round trips.
 * Run: node app/test/recur.test.js */
const assert = require("node:assert");
const Recur = require("../js/core/recur.js");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; console.log("FAIL:", name, "\n  ", e.message.split("\n").join("\n   ")); }
}
const eq = assert.deepStrictEqual;
const D = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi);
const NOW = D(2026, 11, 15); // Sunday
const R = (freq, extra = {}) => ({ freq, interval: 1, strategy: "strict", ends: { type: "never" }, ...extra });
const T = (dates, rule) => ({ start: null, due: null, end: null, reviewAt: null, ...dates, recurrence: rule });
const nextDue = (task, completedAt = NOW) => Recur.next(task, { now: NOW, completedAt }).due;

// ---------- strict ----------
test("strict on-time daily", () => eq(nextDue(T({ due: "2026-11-15" }, R("day"))), "2026-11-16"));
test("strict early completion advances one interval", () => eq(nextDue(T({ due: "2026-11-20" }, R("day"))), "2026-11-21"));
test("strict late weekly skips missed occurrences keeping cadence", () =>
  eq(nextDue(T({ due: "2026-11-02" }, R("week"))), "2026-11-16"));
test("strict late date-only may land on completion day", () => eq(nextDue(T({ due: "2026-11-10" }, R("day"))), "2026-11-15"));
test("strict late timed must be after completion time", () => {
  eq(nextDue(T({ due: "2026-11-10T09:00" }, R("day")), D(2026, 11, 15, 10)), "2026-11-16T09:00");
  eq(nextDue(T({ due: "2026-11-10T09:00" }, R("day")), D(2026, 11, 15, 8)), "2026-11-15T09:00");
});
test("strict late start-only date-only task", () => {
  const r = Recur.next(T({ start: "2026-11-01" }, R("week")), { now: NOW });
  eq([r.start, r.due], ["2026-11-15", null]);
});
test("strict late monthly [1,16]", () => eq(nextDue(T({ due: "2026-10-01" }, R("month", { byMonthDay: [1, 16] }))), "2026-11-16"));

// ---------- fluid ----------
test("fluid every 3 days from completion", () =>
  eq(nextDue(T({ due: "2026-11-10" }, R("day", { interval: 3, strategy: "fluid" }))), "2026-11-18"));
test("fluid backdated completion", () =>
  eq(nextDue(T({ due: "2026-11-10" }, R("day", { strategy: "fluid" })), D(2026, 11, 12, 18)), "2026-11-13"));
test("fluid keeps time of day", () =>
  eq(nextDue(T({ due: "2026-11-10T09:00" }, R("day", { strategy: "fluid" })), D(2026, 11, 15, 15)), "2026-11-16T09:00"));
test("fluid doc example: every 2 weeks on Sunday completed Tuesday -> Sunday after next", () =>
  eq(nextDue(T({ due: "2026-11-15" }, R("week", { interval: 2, byDay: [0], strategy: "fluid" })), D(2026, 11, 17)), "2026-11-29"));
test("fluid weekly on Sunday interval 1 completed Tuesday -> coming Sunday", () =>
  eq(nextDue(T({ due: "2026-11-15" }, R("week", { byDay: [0], strategy: "fluid" })), D(2026, 11, 17)), "2026-11-22"));
test("fluid monthly plain from completion day", () =>
  eq(nextDue(T({ due: "2026-10-01" }, R("month", { strategy: "fluid" }))), "2026-12-15"));
test("fluid monthly with byMonthDay picks first match in last month of interval", () =>
  eq(nextDue(T({ due: "2026-10-01" }, R("month", { byMonthDay: [1], strategy: "fluid" }))), "2026-12-01"));

// ---------- exact ----------
test("exact adds one interval even if still in the past", () =>
  eq(nextDue(T({ due: "2026-11-01" }, R("day", { strategy: "exact" }))), "2026-11-02"));
test("exact weekly timed", () =>
  eq(nextDue(T({ due: "2026-10-05T08:30" }, R("week", { strategy: "exact" }))), "2026-10-12T08:30"));

// ---------- weekly byDay ----------
test("weekly byDay Mon,Thu", () => {
  const rule = R("week", { byDay: [1, 4] });
  eq(Recur.skip(T({ due: "2026-11-16" }, rule), { now: NOW }).due, "2026-11-19");
  eq(Recur.skip(T({ due: "2026-11-19" }, rule), { now: NOW }).due, "2026-11-23");
});
test("weekly byDay interval 2 jumps to the week after next", () =>
  eq(Recur.skip(T({ due: "2026-11-19" }, R("week", { interval: 2, byDay: [1, 4] })), { now: NOW }).due, "2026-11-30"));
test("weekly occurrences every other week Mon,Thu", () =>
  eq(Recur.occurrences(T({ due: "2026-11-16" }, R("week", { interval: 2, byDay: [1, 4] })), "2026-11-15", "2026-12-10"),
    ["2026-11-19", "2026-11-30", "2026-12-03"]));

// ---------- monthly ----------
test("monthly [1,16]", () => {
  const rule = R("month", { byMonthDay: [1, 16] });
  eq(nextDue(T({ due: "2026-11-16" }, rule), D(2026, 11, 16)), "2026-12-01");
  eq(Recur.skip(T({ due: "2026-12-01" }, rule), { now: NOW }).due, "2026-12-16");
});
test("monthly byMonthDay -1 = last day", () =>
  eq(Recur.occurrences(T({ due: "2026-11-30" }, R("month", { byMonthDay: [-1] })), "2026-11-01", "2027-03-01"),
    ["2026-12-31", "2027-01-31", "2027-02-28"]));
test("monthly 2nd Tuesday", () => {
  const t = T({ due: "2026-11-10" }, R("month", { nthWeekday: { n: 2, wd: 2 } }));
  eq(Recur.skip(t, { now: NOW }).due, "2026-12-08");
  eq(Recur.occurrences(t, "2026-11-01", "2027-02-28"), ["2026-12-08", "2027-01-12", "2027-02-09"]);
});
test("monthly last Friday", () => {
  const t = T({ due: "2026-11-27" }, R("month", { nthWeekday: { n: -1, wd: 5 } }));
  eq(Recur.skip(t, { now: NOW }).due, "2026-12-25");
  eq(Recur.occurrences(t, "2026-11-01", "2027-02-28"), ["2026-12-25", "2027-01-29", "2027-02-26"]);
});
test("monthly last weekday (Mon-Fri)", () => {
  const t = T({ due: "2026-12-31" }, R("month", { lastWeekdayOfMonth: true }));
  eq(Recur.skip(t, { now: NOW }).due, "2027-01-29");
  eq(Recur.occurrences(t, "2027-01-01", "2027-05-31"), ["2027-01-29", "2027-02-26", "2027-03-31", "2027-04-30", "2027-05-31"]);
});
test("anchor 30 across February 2027 (non-leap)", () => {
  eq(Recur.occurrences(T({ due: "2027-01-30" }, R("month")), "2027-01-01", "2027-04-30"), ["2027-02-28", "2027-03-30", "2027-04-30"]);
  const r = Recur.next(T({ due: "2027-01-30" }, R("month")), { now: D(2027, 1, 30) });
  eq([r.due, r.anchorDay], ["2027-02-28", 30]);
  eq(nextDue(T({ due: "2027-02-28" }, R("month", { anchorDay: 30 })), D(2027, 2, 28)), "2027-03-30");
  eq(nextDue(T({ due: "2027-02-28" }, R("month")), D(2027, 2, 28)), "2027-03-28");
});
test("anchor 30 across February 2028 (leap)", () =>
  eq(Recur.occurrences(T({ due: "2028-01-30" }, R("month")), "2028-01-01", "2028-03-31"), ["2028-02-29", "2028-03-30"]));
test("inconsistent anchorDay is ignored", () =>
  eq(nextDue(T({ due: "2026-11-10" }, R("month", { anchorDay: 30 }))), "2026-12-10"));
test("anchor 31 = last day of month", () =>
  eq(Recur.occurrences(T({ due: "2026-08-31" }, R("month")), "2026-08-01", "2027-02-28"),
    ["2026-09-30", "2026-10-31", "2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28"]));
test("anchor 31 via anchorDay from a 30-day month", () =>
  eq(nextDue(T({ due: "2026-11-30" }, R("month", { anchorDay: 31 })), D(2026, 11, 30)), "2026-12-31"));
test("every 3 months", () => eq(nextDue(T({ due: "2026-11-15" }, R("month", { interval: 3 }))), "2027-02-15"));

// ---------- yearly ----------
test("yearly Feb 29", () => {
  const t = T({ due: "2028-02-29" }, R("year"));
  eq(Recur.occurrences(t, "2028-01-01", "2032-12-31"), ["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
  eq(nextDue(T({ due: "2031-02-28" }, R("year", { anchorDay: 29 })), D(2031, 2, 28)), "2032-02-29");
});
test("every year", () => eq(nextDue(T({ due: "2026-11-15" }, R("year"))), "2027-11-15"));

// ---------- hourly ----------
test("hourly timed strict skips to the next slot after completion", () =>
  eq(nextDue(T({ due: "2026-11-15T09:00" }, R("hour", { interval: 4 })), D(2026, 11, 15, 14, 30)), "2026-11-15T17:00"));
test("hourly crossing midnight", () =>
  eq(Recur.skip(T({ due: "2026-11-15T22:00" }, R("hour", { interval: 4 })), { now: NOW }).due, "2026-11-16T02:00"));
test("hourly on date-only anchor = ceil(h/24) days", () =>
  eq(Recur.skip(T({ due: "2026-11-15" }, R("hour", { interval: 30 })), { now: NOW }).due, "2026-11-17"));
test("hourly fluid timed", () =>
  eq(nextDue(T({ due: "2026-11-15T09:00" }, R("hour", { interval: 2, strategy: "fluid" })), D(2026, 11, 15, 14, 30)), "2026-11-15T16:30"));

// ---------- ends ----------
test("ends on date", () => {
  const rule = R("day", { ends: { type: "on", date: "2026-11-16" } });
  const a = Recur.next(T({ due: "2026-11-15" }, rule), { now: NOW });
  eq([a.due, a.ended], ["2026-11-16", false]);
  eq(Recur.next(T({ due: "2026-11-16" }, rule), { now: NOW }), { start: null, due: null, end: null, reviewAt: null, occurrence: null, ended: true });
});
test("ends after count", () => {
  const r2 = Recur.next(T({ due: "2026-11-15" }, R("day", { occurrence: 2, ends: { type: "after", count: 3 } })), { now: NOW });
  eq([r2.due, r2.occurrence, r2.ended], ["2026-11-16", 3, false]);
  eq(Recur.next(T({ due: "2026-11-15" }, R("day", { occurrence: 3, ends: { type: "after", count: 3 } })), { now: NOW }).ended, true);
  eq(Recur.next(T({ due: "2026-11-15" }, R("day")), { now: NOW }).occurrence, 2); // missing occurrence = 1
});

// ---------- preservation ----------
test("date-only stays date-only, timed stays timed", () => {
  const r = Recur.next(T({ start: "2026-11-13", due: "2026-11-15T17:00" }, R("week")), { now: NOW });
  eq([r.start, r.due], ["2026-11-20", "2026-11-22T17:00"]);
});
test("start/due/end/reviewAt keep offsets", () => {
  const r = Recur.next(T({ start: "2026-11-12T08:00", due: "2026-11-15", end: "2026-11-15T18:00", reviewAt: "2026-11-14" }, R("month")), { now: NOW });
  eq([r.start, r.due, r.end, r.reviewAt], ["2026-12-12T08:00", "2026-12-15", "2026-12-15T18:00", "2026-12-14"]);
});
test("anchor falls back to start then reviewAt", () => {
  eq(Recur.next(T({ start: "2026-11-15" }, R("day")), { now: NOW }).start, "2026-11-16");
  eq(Recur.next(T({ reviewAt: "2026-11-15" }, R("day")), { now: NOW }).reviewAt, "2026-11-16");
});
test("undated recurring task gets start = completion + interval, no due", () => {
  const r = Recur.next(T({}, R("day")), { now: NOW });
  eq([r.start, r.due, r.ended, r.occurrence], ["2026-11-16", null, false, 2]);
  eq(Recur.next(T({}, R("week")), { now: NOW, completedAt: D(2026, 11, 10) }).start, "2026-11-17");
});
test("no recurrence -> null", () => eq(Recur.next(T({ due: "2026-11-15" }, null), { now: NOW }), null));

// ---------- skip ----------
test("skip advances exactly one interval (even when late)", () =>
  eq(Recur.skip(T({ due: "2026-11-10" }, R("day")), { now: NOW }).due, "2026-11-11"));
test("skip on fluid behaves like strict from anchor", () =>
  eq(Recur.skip(T({ due: "2026-11-10" }, R("week", { strategy: "fluid" })), { now: NOW }).due, "2026-11-17"));
test("skip respects ends", () =>
  eq(Recur.skip(T({ due: "2026-11-15" }, R("day", { occurrence: 5, ends: { type: "after", count: 5 } })), { now: NOW }).ended, true));

// ---------- occurrences ----------
test("occurrences daily window", () =>
  eq(Recur.occurrences(T({ due: "2026-11-15" }, R("day")), "2026-11-17", "2026-11-19"), ["2026-11-17", "2026-11-18", "2026-11-19"]));
test("occurrences accept Date bounds and max", () =>
  eq(Recur.occurrences(T({ due: "2026-11-15T09:00" }, R("day")), D(2026, 11, 1), D(2026, 12, 31), 2), ["2026-11-16T09:00", "2026-11-17T09:00"]));
test("occurrences respect count and until", () => {
  eq(Recur.occurrences(T({ due: "2026-11-15" }, R("day", { ends: { type: "after", count: 3 } })), "2026-11-01", "2026-12-31"), ["2026-11-16", "2026-11-17"]);
  eq(Recur.occurrences(T({ due: "2026-11-15" }, R("week", { ends: { type: "on", date: "2026-12-01" } })), "2026-11-01", "2026-12-31"), ["2026-11-22", "2026-11-29"]);
});
test("occurrences of undated task is empty", () => eq(Recur.occurrences(T({}, R("day")), "2026-11-01", "2026-12-31"), []));

// ---------- describe ----------
test("describe", () => {
  eq(Recur.describe(R("day")), "Every day");
  eq(Recur.describe(R("day", { interval: 3 })), "Every 3 days");
  eq(Recur.describe(R("hour", { interval: 4 })), "Every 4 hours");
  eq(Recur.describe(R("week")), "Every week");
  eq(Recur.describe(R("week", { interval: 2, byDay: [4, 1] })), "Every 2 weeks on Mon, Thu");
  eq(Recur.describe(R("week", { byDay: [1, 2, 3, 4, 5] })), "Every weekday");
  eq(Recur.describe(R("month")), "Monthly");
  eq(Recur.describe(R("month", { byMonthDay: [16, 1] })), "Monthly on the 1st and 16th");
  eq(Recur.describe(R("month", { byMonthDay: [-1] })), "Monthly on the last day");
  eq(Recur.describe(R("month", { nthWeekday: { n: -1, wd: 5 } })), "Monthly on the last Friday");
  eq(Recur.describe(R("month", { interval: 2, nthWeekday: { n: 2, wd: 2 } })), "Every 2 months on the 2nd Tuesday");
  eq(Recur.describe(R("month", { lastWeekdayOfMonth: true })), "Monthly on the last weekday");
  eq(Recur.describe(R("year")), "Every year");
  eq(Recur.describe(R("day", { strategy: "fluid", interval: 3 })), "Every 3 days after completion");
  eq(Recur.describe(R("week", { ends: { type: "on", date: "2027-01-05" } })), "Every week · until Jan 5, 2027");
  eq(Recur.describe(R("day", { ends: { type: "after", count: 3 } })), "Every day · 3 times");
});

// ---------- RRULE ----------
test("fromRRule basics", () => {
  eq(Recur.fromRRule("FREQ=DAILY"), R("day"));
  eq(Recur.fromRRule("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TH,MO"), R("week", { interval: 2, byDay: [1, 4] }));
  eq(Recur.fromRRule("FREQ=MONTHLY;BYMONTHDAY=1,16"), R("month", { byMonthDay: [1, 16] }));
  eq(Recur.fromRRule("FREQ=MONTHLY;BYMONTHDAY=-1"), R("month", { byMonthDay: [-1] }));
  eq(Recur.fromRRule("FREQ=MONTHLY;BYDAY=2TU"), R("month", { nthWeekday: { n: 2, wd: 2 } }));
  eq(Recur.fromRRule("FREQ=MONTHLY;BYDAY=-1FR"), R("month", { nthWeekday: { n: -1, wd: 5 } }));
  eq(Recur.fromRRule("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"), R("month", { lastWeekdayOfMonth: true }));
  eq(Recur.fromRRule("FREQ=YEARLY;COUNT=5"), R("year", { ends: { type: "after", count: 5 } }));
  eq(Recur.fromRRule("FREQ=DAILY;UNTIL=20270105"), R("day", { ends: { type: "on", date: "2027-01-05" } }));
  eq(Recur.fromRRule("FREQ=DAILY;UNTIL=20270105T235959Z"), R("day", { ends: { type: "on", date: "2027-01-05" } }));
  eq(Recur.fromRRule("FREQ=DAILY;INTERVAL=3;X-MINDWTR-STRATEGY=FLUID"), R("day", { interval: 3, strategy: "fluid" }));
});
test("fromRRule rejections", () => {
  for (const s of ["FREQ=HOURLY", "FREQ=MINUTELY", "FREQ=SECONDLY", "FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1",
    "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=1", "FREQ=WEEKLY;BYSETPOS=-1", "FREQ=YEARLY;BYMONTH=2",
    "FREQ=DAILY;FOO=1", "FREQ=WEEKLY;BYDAY=XX", "FREQ=DAILY;INTERVAL=0", "INTERVAL=2", "",
    "FREQ=DAILY;COUNT=3;UNTIL=20270101", "FREQ=MONTHLY;BYMONTHDAY=32", "FREQ=WEEKLY;BYDAY=2MO", null])
    eq(Recur.fromRRule(s), null, String(s));
});
test("toRRule", () => {
  eq(Recur.toRRule(R("week", { interval: 2, byDay: [4, 1] })), "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH");
  eq(Recur.toRRule(R("month", { lastWeekdayOfMonth: true })), "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1");
  eq(Recur.toRRule(R("day", { strategy: "fluid", ends: { type: "on", date: "2027-01-05" } })), "FREQ=DAILY;UNTIL=20270105;X-MINDWTR-STRATEGY=FLUID");
  eq(Recur.toRRule(R("hour")), null);
});
test("RRULE round-trips", () => {
  const rules = [
    R("day"), R("day", { interval: 3, strategy: "fluid" }), R("week", { byDay: [1, 2, 3, 4, 5] }),
    R("week", { interval: 2, byDay: [0] }), R("month", { byMonthDay: [1, 16] }), R("month", { byMonthDay: [-1] }),
    R("month", { nthWeekday: { n: 2, wd: 2 } }), R("month", { nthWeekday: { n: -1, wd: 5 } }),
    R("month", { lastWeekdayOfMonth: true }), R("year", { interval: 2, ends: { type: "after", count: 4 } }),
    R("week", { ends: { type: "on", date: "2027-01-05" } }),
  ];
  for (const r of rules) eq(Recur.fromRRule(Recur.toRRule(r)), r, Recur.toRRule(r));
  for (const s of ["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=6", "FREQ=MONTHLY;BYDAY=-1FR;X-MINDWTR-STRATEGY=FLUID"])
    eq(Recur.toRRule(Recur.fromRRule(s)), s);
});

// ---------- fromSimple ----------
test("fromSimple", () => {
  const cases = {
    "every day": R("day"), "daily": R("day"), "every 3 days": R("day", { interval: 3 }),
    "every weekday": R("week", { byDay: [1, 2, 3, 4, 5] }), "every week": R("week"), "weekly": R("week"),
    "every 2 weeks": R("week", { interval: 2 }), "every other week": R("week", { interval: 2 }),
    "every monday": R("week", { byDay: [1] }), "every mon, thu": R("week", { byDay: [1, 4] }),
    "Every Monday and Thursday": R("week", { byDay: [1, 4] }),
    "every month": R("month"), "monthly": R("month"), "every 15th": R("month", { byMonthDay: [15] }),
    "every last friday": R("month", { nthWeekday: { n: -1, wd: 5 } }),
    "every 2nd tuesday": R("month", { nthWeekday: { n: 2, wd: 2 } }),
    "every year": R("year"), "yearly": R("year"), "annually": R("year"),
    "every 4 hours": R("hour", { interval: 4 }),
    "every 3 days after completion": R("day", { interval: 3, strategy: "fluid" }),
    "every 2 weeks after completion": R("week", { interval: 2, strategy: "fluid" }),
  };
  for (const [s, r] of Object.entries(cases)) eq(Recur.fromSimple(s), r, s);
  for (const s of ["", "sometimes", "every blah", "every 0 days", "every 40th", "tomorrow"]) eq(Recur.fromSimple(s), null, s);
});

// ---------- defer another (OmniFocus): next start counted from completion, due shifts by the same delta ----------
test("defer weekly: start = completion + 1 week, due keeps its 2-day gap", () => {
  const r = Recur.next(T({ start: "2026-11-08", due: "2026-11-10" }, R("week", { strategy: "defer" })), { now: D(2026, 11, 16), completedAt: D(2026, 11, 16) });
  eq([r.start, r.due, r.occurrence], ["2026-11-23", "2026-11-25", 2]);
});
test("defer differs from fluid (fluid counts the due date from completion)", () => {
  const task = d => T({ start: "2026-11-08", due: "2026-11-10" }, R("week", { strategy: d }));
  const at = { now: D(2026, 11, 16), completedAt: D(2026, 11, 16) };
  eq([Recur.next(task("fluid"), at).start, Recur.next(task("fluid"), at).due], ["2026-11-21", "2026-11-23"]);
  eq([Recur.next(task("defer"), at).start, Recur.next(task("defer"), at).due], ["2026-11-23", "2026-11-25"]);
});
test("defer keeps a timed start's time of day and shifts a timed due by the same minutes", () => {
  const r = Recur.next(T({ start: "2026-11-01T08:00", due: "2026-11-02T17:00" }, R("day", { interval: 3, strategy: "defer" })), { now: D(2026, 11, 15, 20), completedAt: D(2026, 11, 15, 20) });
  eq([r.start, r.due], ["2026-11-18T08:00", "2026-11-19T17:00"]);
});
test("defer without a start date behaves like fluid on the due date", () =>
  eq(nextDue(T({ due: "2026-11-10" }, R("day", { interval: 3, strategy: "defer" }))), "2026-11-18"));
test("defer respects ends after N", () => {
  const r = Recur.next(T({ start: "2026-11-08" }, R("week", { strategy: "defer", occurrence: 2, ends: { type: "after", count: 2 } })), { now: NOW });
  eq(r.ended, true);
});
test("defer round-trips through RRULE and describe", () => {
  const rule = R("week", { strategy: "defer" });
  eq(Recur.toRRule(rule), "FREQ=WEEKLY;X-MINDWTR-STRATEGY=DEFER");
  eq(Recur.fromRRule("FREQ=WEEKLY;X-MINDWTR-STRATEGY=DEFER").strategy, "defer");
  eq(Recur.describe(rule), "Every week · defer from completion");
});
test("skipDays: an occurrence moved off the series (Upcoming drag, this occurrence only) is left out of previews, next and skip; it still counts towards an end", () => {
  const t = T({ due: "2026-11-16" }, R("day", { skipDays: ["2026-11-18"] }));
  eq(Recur.occurrences(t, "2026-11-16", "2026-11-20"), ["2026-11-17", "2026-11-19", "2026-11-20"]);
  eq(Recur.next(T({ due: "2026-11-17" }, R("day", { strategy: "exact", skipDays: ["2026-11-18"] })), { now: NOW }).due, "2026-11-19");
  eq(Recur.skip(T({ due: "2026-11-17" }, R("day", { skipDays: ["2026-11-18"] })), { now: NOW }).due, "2026-11-19");
  eq(Recur.next(T({ due: "2026-11-17" }, R("day", { strategy: "exact", occurrence: 1, skipDays: ["2026-11-18"], ends: { type: "after", count: 2 } })), { now: NOW }).ended, true);
});

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
