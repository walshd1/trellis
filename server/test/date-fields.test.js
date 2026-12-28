"use strict";
/* Task date fields name a real day and time on every way in (src/trellis.js dateOrNull → src/ical.js realWhen), and the
 * iCalendar date reader's single check (src/ical.js toTrellis). Clean-up of the hardening wave. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../src/trellis.js");
const I = require("../src/ical.js");

test("DF-01 impossible task dates are refused by the shared field check (REST, broker, imports)", () => {
  for (const [k, v] of [["due", "2026-02-31"], ["start", "2026-04-31T09:00"], ["due", "2026-01-10T25:00"], ["end", "2026-13-01"], ["myDay", "2026-02-30"], ["reviewAt", "2026-06-01T12:60"]]) {
    assert.throws(() => T.cleanTaskFields({ [k]: v }), e => e.status === 400, `${k} ${v}`);
  }
  assert.deepEqual(T.cleanTaskFields({ due: "2028-02-29", start: "2026-01-10T23:59", myDay: null }), { due: "2028-02-29", start: "2026-01-10T23:59", myDay: null });
});

test("DF-02 iCalendar: a VALUE=DATE value ignores its time part; a timed value needs a real time; local strings keep 4-digit years", () => {
  assert.equal(I.toTrellis({ value: "20260110T250000", params: { VALUE: "DATE" } }), "2026-01-10");
  assert.equal(I.toTrellis({ value: "20260110T250000", params: {} }), null);
  assert.equal(I.toTrellis({ value: "20260231", params: {} }), null);
  assert.equal(I.toTrellis({ value: "20260110T093000", params: {} }), "2026-01-10T09:30");
  const d = new Date(2000, 0, 1); d.setFullYear(42, 0, 2); d.setHours(3, 4);
  assert.equal(I.localStr(d), "0042-01-02T03:04");
});
