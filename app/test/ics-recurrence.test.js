/* Wave 13 C, N2: calendar feed recurrence fidelity (lib/ics-expand.js). SPEC acceptance 1–8 (9 is the smoke test in
   test/w13-cal.smoke.js). Run: node app/test/ics-recurrence.test.js */
"use strict";
process.env.TZ = process.env.TZ || "UTC";
const test = require("node:test");
const assert = require("node:assert");
const X = require("../lib/ics-expand.js");
const PC = require("./perf-calib"); // load-aware timing budgets (W13I-08)

const cal = evs => ["BEGIN:VCALENDAR", "VERSION:2.0"].concat(...evs.map(e => ["BEGIN:VEVENT"].concat(e, ["END:VEVENT"])), ["END:VCALENDAR"]).join("\r\n");
const starts = (text, lo, hi) => X.expand(X.parse(text), lo, hi, "t").map(e => e.start);
const days = (text, lo, hi) => starts(text, lo, hi).map(s => s.slice(0, 10));

test("W13I-01 yearly BYMONTH=1;BYDAY=3MO over 2027 gives exactly 2027-01-18", () => {
  const t = cal([["UID:y1", "SUMMARY:MLK", "DTSTART;VALUE=DATE:20260119", "RRULE:FREQ=YEARLY;BYMONTH=1;BYDAY=3MO"]]);
  assert.deepStrictEqual(days(t, "2027-01-01", "2027-12-31"), ["2027-01-18"]);
  assert.deepStrictEqual(days(t, "2026-01-01", "2028-12-31"), ["2026-01-19", "2027-01-18", "2028-01-17"]);
});

test("W13I-02 monthly BYDAY=2TU: the second Tuesday, Nov 2026 – Feb 2027", () => {
  const t = cal([["UID:m2", "SUMMARY:Board", "DTSTART:20261110T180000", "DTEND:20261110T190000", "RRULE:FREQ=MONTHLY;BYDAY=2TU"]]);
  assert.deepStrictEqual(days(t, "2026-11-01", "2027-02-28"), ["2026-11-10", "2026-12-08", "2027-01-12", "2027-02-09"]);
  assert.ok(starts(t, "2026-11-01", "2026-11-30")[0] === "2026-11-10T18:00", "keeps the time of day");
  const last = cal([["UID:m3", "SUMMARY:Retro", "DTSTART:20261127T100000", "RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3"]]);
  assert.deepStrictEqual(days(last, "2026-11-01", "2027-03-31"), ["2026-11-27", "2026-12-25", "2027-01-29"], "-1FR = last Friday, COUNT=3");
});

test("W13I-03 monthly BYMONTHDAY=-1 gives the last day of each month, 2027-02-28 included", () => {
  const t = cal([["UID:r1", "SUMMARY:Rent", "DTSTART;VALUE=DATE:20261130", "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1"]]);
  assert.deepStrictEqual(days(t, "2026-11-01", "2027-03-31"), ["2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);
});

test("W13I-04 monthly BYDAY=MO..FR;BYSETPOS=-1 gives the last weekday of each month", () => {
  const t = cal([["UID:p1", "SUMMARY:Payroll", "DTSTART;VALUE=DATE:20261130", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"]]);
  assert.deepStrictEqual(days(t, "2026-11-01", "2027-05-31"), ["2026-11-30", "2026-12-31", "2027-01-29", "2027-02-26", "2027-03-31", "2027-04-30", "2027-05-31"]);
});

const WEEKLY = ["UID:w1", "SUMMARY:Weekly", "DTSTART:20261116T090000", "DTEND:20261116T100000", "RRULE:FREQ=WEEKLY;COUNT=4"];
test("W13I-05 weekly COUNT=4, instance 2 moved to the next day 14:00: 4 instances, none at the original time", () => {
  const t = cal([WEEKLY, ["UID:w1", "RECURRENCE-ID:20261123T090000", "SUMMARY:Weekly (moved)", "DTSTART:20261124T140000", "DTEND:20261124T150000"]]);
  const out = X.expand(X.parse(t), "2026-11-01", "2026-12-31", "t");
  assert.deepStrictEqual(out.map(e => e.start), ["2026-11-16T09:00", "2026-11-24T14:00", "2026-11-30T09:00", "2026-12-07T09:00"]);
  assert.strictEqual(out[1].title, "Weekly (moved)"); assert.strictEqual(out[1].end, "2026-11-24T15:00");
  assert.ok(!out.some(e => e.start === "2026-11-23T09:00"));
  // the moved instance lands outside the window while the original was inside, and the other way round
  assert.deepStrictEqual(starts(t, "2026-11-23", "2026-11-23"), [], "original day: nothing");
  assert.deepStrictEqual(starts(t, "2026-11-24", "2026-11-24"), ["2026-11-24T14:00"], "moved day: the override");
  const far = cal([WEEKLY, ["UID:w1", "RECURRENCE-ID:20261207T090000", "SUMMARY:Weekly (pulled in)", "DTSTART:20261118T090000"]]);
  assert.deepStrictEqual(X.expand(X.parse(far), "2026-11-16", "2026-11-22", "t").map(e => e.title + "@" + e.start), ["Weekly@2026-11-16T09:00", "Weekly (pulled in)@2026-11-18T09:00"]);
  const parsed = X.parse(t); assert.strictEqual(parsed.length, 1, "the override is not a separate master"); assert.strictEqual(parsed.overrides.w1.length, 1);
});

test("W13I-06 an override with STATUS:CANCELLED gives 3 instances", () => {
  const t = cal([WEEKLY, ["UID:w1", "RECURRENCE-ID:20261123T090000", "STATUS:CANCELLED", "SUMMARY:Weekly", "DTSTART:20261123T090000"]]);
  assert.deepStrictEqual(starts(t, "2026-11-01", "2026-12-31"), ["2026-11-16T09:00", "2026-11-30T09:00", "2026-12-07T09:00"]);
});

test("W13I-07 EXDATE on a timed instance removes only that instance", () => {
  const t = cal([["UID:d1", "SUMMARY:Standup", "DTSTART:20261116T090000", "RRULE:FREQ=DAILY;COUNT=3", "EXDATE:20261117T090000"],
    ["UID:d2", "SUMMARY:Two a day", "DTSTART:20261116T150000", "RRULE:FREQ=DAILY;COUNT=2", "EXDATE:20261116T090000"]]);
  assert.deepStrictEqual(starts(t, "2026-11-01", "2026-11-30"), ["2026-11-16T09:00", "2026-11-18T09:00", "2026-11-16T15:00", "2026-11-17T15:00"], "an EXDATE at another time of day removes nothing");
  const dateOnly = cal([["UID:a1", "SUMMARY:Walk", "DTSTART;VALUE=DATE:20261101", "RRULE:FREQ=DAILY;UNTIL=20261105", "EXDATE;VALUE=DATE:20261103"]]);
  assert.deepStrictEqual(days(dateOnly, "2026-11-01", "2026-11-30"), ["2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05"], "UNTIL inclusive, all-day EXDATE");
});

test("W13I-08 a hostile rule finishes in under 200 ms with at most 5,000 instances; unreadable rules keep DTSTART and warn", () => {
  for (const rule of ["FREQ=SECONDLY", "FREQ=DAILY", "FREQ=DAILY;INTERVAL=1;BYMONTHDAY=1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31", "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA,SU;COUNT=9999999"]) {
    const t = cal([["UID:h", "SUMMARY:Spam", "DTSTART:20000101T000000", "RRULE:" + rule]]);
    // best of 3 runs (noise such as a GC pause or another job on the machine only ever adds time; an unbounded expansion
    // is slow every time), against 200 ms scaled by this process's CPU slowness right now (test/perf-calib.js)
    let out = null; const runs = []; for (let i = 0; i < 3; i++) { const t0 = process.hrtime.bigint(); out = X.expand(X.parse(t), "2000-01-01", "2050-12-31", "t"); runs.push(Number(process.hrtime.bigint() - t0) / 1e6); }
    const ms = Math.min(...runs), cap = PC.budget(200, PC.nodeSlowness());
    assert.ok(ms < cap.ms, rule + ": " + ms.toFixed(1) + " ms, best of " + runs.map(x => x.toFixed(1)).join(" / ") + " (budget " + cap.label + ")"); assert.ok(out.length <= X.MAX_INSTANCES && out.length >= 1, rule + ": " + out.length);
  }
  const bad = X.parse(cal([["UID:b", "SUMMARY:Odd", "DTSTART:20261116T090000", "RRULE:FREQ=SECONDLY;INTERVAL=1"], ["UID:c", "SUMMARY:Broken", "DTSTART:20261116T090000", "RRULE:FREQ=DAILY;COUNT=x"]]));
  assert.deepStrictEqual(bad.warnings, ["rrule", "rrule"]);
  assert.deepStrictEqual(X.expand(bad, "2026-11-01", "2026-11-30", "t").map(e => e.start), ["2026-11-16T09:00", "2026-11-16T09:00"], "DTSTART only");
});

test("W13I-09 more rules: WKST with weekly INTERVAL=2, RDATE, BYMONTH in DAILY, yearly 29 Feb, all-day DTEND exclusive, VALARM ignored", () => {
  // Starting Sunday 2026-11-15, every 2nd week on SU and TU. WKST=MO: 15 is in week A (9–15), 17 in week B → not; next 29, Dec 1
  const mo = cal([["UID:k1", "SUMMARY:x", "DTSTART;VALUE=DATE:20261115", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,TU;WKST=MO;COUNT=4"]]);
  assert.deepStrictEqual(days(mo, "2026-11-01", "2026-12-31"), ["2026-11-15", "2026-11-24", "2026-11-29", "2026-12-08"]);
  const su = cal([["UID:k2", "SUMMARY:x", "DTSTART;VALUE=DATE:20261115", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,TU;WKST=SU;COUNT=4"]]);
  assert.deepStrictEqual(days(su, "2026-11-01", "2026-12-31"), ["2026-11-15", "2026-11-17", "2026-11-29", "2026-12-01"]);
  const rd = cal([["UID:r", "SUMMARY:x", "DTSTART:20261116T090000", "RDATE:20261120T090000,20261125T110000"]]);
  assert.deepStrictEqual(starts(rd, "2026-11-01", "2026-11-30"), ["2026-11-16T09:00", "2026-11-20T09:00", "2026-11-25T11:00"]);
  const dm = cal([["UID:q", "SUMMARY:x", "DTSTART;VALUE=DATE:20261230", "RRULE:FREQ=DAILY;BYMONTH=1;COUNT=3"]]);
  assert.deepStrictEqual(days(dm, "2026-12-01", "2027-02-28"), ["2026-12-30", "2027-01-01", "2027-01-02"], "DTSTART is always the first instance");
  const leap = cal([["UID:l", "SUMMARY:x", "DTSTART;VALUE=DATE:20240229", "RRULE:FREQ=YEARLY"]]);
  assert.deepStrictEqual(days(leap, "2024-01-01", "2028-12-31"), ["2024-02-29", "2028-02-29"]);
  const ad = cal([["UID:a", "SUMMARY:Conference", "DTSTART;VALUE=DATE:20261120", "DTEND;VALUE=DATE:20261122", "BEGIN:VALARM", "DESCRIPTION:Reminder", "TRIGGER:-PT15M", "END:VALARM", "DESCRIPTION:Main hall"]]);
  const ev = X.expand(X.parse(ad), "2026-11-21", "2026-11-21", "t");
  assert.strictEqual(ev.length, 1); assert.strictEqual(ev[0].description, "Main hall"); assert.strictEqual(ev[0].end, "2026-11-22");
  assert.strictEqual(X.expand(X.parse(ad), "2026-11-22", "2026-11-22", "t").length, 0, "DTEND is exclusive");
  const old = [{ uid: "o", title: "Old cache", start: "2026-11-16T09:00", rrule: { FREQ: "WEEKLY", COUNT: "2" }, exdates: [] }];
  assert.deepStrictEqual(X.expand(old, "2026-11-01", "2026-11-30", "t").map(e => e.start), ["2026-11-16T09:00", "2026-11-23T09:00"], "rules cached as objects still expand");
});
