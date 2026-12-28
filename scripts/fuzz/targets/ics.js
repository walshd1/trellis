/* Fuzz target "ics": lib/ics-expand.js — iCalendar parsing (VEVENT, RRULE, EXDATE, RDATE, RECURRENCE-ID overrides) and the
 * expansion of a year's instances, as calendar subscriptions use it. Corpus: the events of test/ics-recurrence.test.js and the
 * Reminders .ics fixture. Properties: no exception or hang; at most MAX_INSTANCES instances, each with a string id and title
 * and real start / end dates; parseTime and parseRule never throw.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const X = require("../../../app/lib/ics-expand.js");
const H = require("../lib/harvest.js");
const { assert, validWhen } = require("../lib/check.js");

const cal = evs => ["BEGIN:VCALENDAR", "VERSION:2.0"].concat(...evs.map(e => ["BEGIN:VEVENT"].concat(e, ["END:VEVENT"])), ["END:VCALENDAR"]).join("\r\n");
/** Every ["UID:…", …] event of the unit test as its own calendar, then all of them together. */
function corpus() {
  const src = fs.readFileSync(path.join(H.TEST, "ics-recurrence.test.js"), "utf8"), evs = [];
  for (const m of src.matchAll(/\[("UID:[^\]]*)\]/g)) { try { const e = new Function(`"use strict"; return [${m[1]}];`)(); if (e.every(x => typeof x === "string")) evs.push(e); } catch (e) { /* not a literal */ } }
  return evs.map(e => cal([e])).concat([cal(evs), H.fixture("io/reminders.ics"), cal([["UID:a", "SUMMARY:All day", "DTSTART;VALUE=DATE:20261116", "RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29", "RDATE:20261201T100000Z", "CATEGORIES:x,y"]])]);
}
module.exports = {
  ci: 500,
  corpus,
  run(text) {
    const evs = X.parse(text);
    assert(Array.isArray(evs), "parse gives a list");
    const out = X.expand(evs, "2026-01-01", "2027-12-31", "fuzz", "feed1", evs.overrides);
    assert(Array.isArray(out) && out.length <= 5000 * Math.max(1, evs.length), "expand gives at most MAX_INSTANCES per event");
    for (const e of out) {
      assert(typeof e.id === "string" && typeof e.title === "string", "an instance has a string id and title");
      assert(typeof e.start === "string" && validWhen(e.start), "an instance start is a date: " + JSON.stringify(e.start));
      if (e.end != null) assert(typeof e.end === "string" && validWhen(e.end), "an instance end is a date: " + JSON.stringify(e.end));
    }
    for (const line of text.split(/\r?\n/).slice(0, 50)) {
      const v = line.slice(line.indexOf(":") + 1);
      const t = X.parseTime(v, {}); if (t != null) assert(typeof t === "string", "parseTime gives a string or null");
      if (/RRULE/i.test(line)) X.parseRule(v);
    }
  },
};
