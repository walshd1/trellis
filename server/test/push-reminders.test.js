"use strict";
/* PRM-01..05: the reminder set the sync server pushes to one device (src/push-reminders.js) matches what the app alerts on
   (app/js/tasks/reminders.js activeReminderTimes + app/js/tasks/date-only-reminders.js dateOnlyTimes), under that device's preferences. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { cleanPrefs, pushReminderTimes } = require("../src/push-reminders");

const TODAY = "2026-11-17";
const at = (t, p) => pushReminderTimes(Object.assign({ id: "t1", title: "x", status: "next" }, t), p === undefined ? null : cleanPrefs(p), TODAY).map(r => `${r.label}@${r.at}`);

test("PRM-01 default 'Starts now' / 'Due now' at timed dates, besides the task's own reminders", () => {
  assert.deepEqual(at({ due: "2026-11-17T09:00" }), ["Due@2026-11-17T09:00"]);
  assert.deepEqual(at({ start: "2026-11-17T08:00", due: "2026-11-17T09:00", reminders: [{ id: "r1", type: "abs", at: "2026-11-17T07:30" }] }),
    ["Reminder@2026-11-17T07:30", "Starts@2026-11-17T08:00", "Due@2026-11-17T09:00"]);
  assert.deepEqual(at({ due: "2026-11-17" }), [], "a date without a time has no default reminder unless the device chose a time");
});

test("PRM-02 the device's 'Remind at a timed start / due' switches and the task's reminder mode", () => {
  const t = { start: "2026-11-17T08:00", due: "2026-11-17T09:00" };
  assert.deepEqual(at(t, { remindAtDue: false }), ["Starts@2026-11-17T08:00"]);
  assert.deepEqual(at(t, { remindAtStart: false, remindAtDue: false }), []);
  assert.deepEqual(at(Object.assign({ remindMode: "due" }, t), { remindAtDue: false }), ["Due@2026-11-17T09:00"], "mode 'due' reminds at due whatever the switch");
  assert.deepEqual(at(Object.assign({ remindMode: "send" }, t), { remindAtStart: false, remindAtDue: false }), ["Starts@2026-11-17T08:00", "Due@2026-11-17T09:00"]);
  assert.deepEqual(at(Object.assign({ remindMode: "skip", reminders: [{ id: "r", type: "abs", at: "2026-11-17T07:00" }] }, t)), [], "skip: nothing, own reminders included");
  assert.deepEqual(at(t, { off: true }), [], "reminders turned off on the device");
});

test("PRM-03 dates without a time remind at the device's chosen time (settings.w10dDateRem), today and later only", () => {
  const p = { dateRem: { time: "09:15", start: true, due: true } };
  assert.deepEqual(at({ due: "2026-11-17" }, p), ["Due today@2026-11-17T09:15"]);
  assert.deepEqual(at({ start: "2026-11-18", due: "2026-11-19" }, p), ["Starts today@2026-11-18T09:15", "Due today@2026-11-19T09:15"]);
  assert.deepEqual(at({ due: "2026-11-16" }, p), [], "past dates don't fire");
  assert.deepEqual(at({ start: "2026-11-17", due: "2026-11-17" }, { dateRem: { time: "09:15", start: false } }), ["Due today@2026-11-17T09:15"]);
  assert.deepEqual(at({ due: "2026-11-17" }, { dateRem: { time: "9am" } }), [], "an invalid time means off");
  assert.deepEqual(at({ due: "2026-11-17" }, Object.assign({ remindAtDue: false }, p)), [], "the due switch applies to date-only dues too");
  assert.deepEqual(at({ due: "2026-11-17T10:00" }, p), ["Due@2026-11-17T10:00"], "timed dates keep their own reminder");
});

test("PRM-04 keys are stable and distinct per moment", () => {
  const t = { id: "t9", title: "x", status: "next", due: "2026-11-17T09:00", start: "2026-11-17", reminders: [{ id: "r1", type: "rel", anchor: "due", offsetMin: -10 }] };
  const a = pushReminderTimes(t, cleanPrefs({ dateRem: { time: "08:00" } }), TODAY);
  const b = pushReminderTimes(t, cleanPrefs({ dateRem: { time: "08:00" } }), TODAY);
  assert.deepEqual(a.map(r => r.key), b.map(r => r.key));
  assert.equal(new Set(a.map(r => r.key)).size, a.length);
  assert.deepEqual(a.map(r => r.label), ["Starts today", "Due", "Due"]);
});

test("PRM-05 cleanPrefs keeps only known fields", () => {
  assert.equal(cleanPrefs(null), null);
  assert.deepEqual(cleanPrefs({ remindAtDue: false, junk: 1, dateRem: { time: "07:00", due: false, x: 2 } }), { remindAtStart: true, remindAtDue: false, off: false, dateRem: { time: "07:00", start: true, due: false }, private: false });
  assert.equal(cleanPrefs({ private: true }).private, true); assert.equal(cleanPrefs({ private: "yes" }).private, false);
});
