"use strict";
/**
 * The reminder moments the sync server pushes to one device, the same set the app itself alerts on
 * (app/js/tasks/reminders.js activeReminderTimes + app/js/tasks/date-only-reminders.js dateOnlyTimes):
 *   - the task's own reminders (absolute and relative) and a timed planned date (integrations.reminderTimes);
 *   - "Starts now" / "Due now" at a timed start / due date, per the task's reminder mode and the device's
 *     "Remind at a timed start / due date" switches (settings.remindAtStart / remindAtDue, on unless false);
 *   - a start / due date without a time reminds at the device's chosen time on its day (settings.w10dDateRem,
 *     {time: "HH:MM", start, due}), today and later only;
 *   - nothing when the device turned reminders off (settings.spvRemOff) or the task's mode is "skip".
 * Reminder preferences are per device in the app, so each push subscription carries its device's copy
 * (cleanPrefs; the app sends them with the subscription and again whenever they change).
 * `private` is set while the device has an app lock (app/js/security/applock.js): its pushes then carry generic text only
 * (push-hooks.js pushReminders), while Complete / Snooze keep working.
 */
const { reminderTimes } = require("./integrations");

const TIME_RE = /^\d{2}:\d{2}$/, DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const timed = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v);

/** The device preferences a subscription may carry: {remindAtStart, remindAtDue, off, dateRem: {time, start, due} | null, private}. */
function cleanPrefs(p) {
  if (!p || typeof p !== "object") return null;
  const out = { remindAtStart: p.remindAtStart !== false, remindAtDue: p.remindAtDue !== false, off: p.off === true, dateRem: null, private: p.private === true };
  const d = p.dateRem;
  if (d && typeof d === "object" && TIME_RE.test(d.time || "")) out.dateRem = { time: d.time, start: d.start !== false, due: d.due !== false };
  return out;
}

/**
 * Reminder moments of one task for one device: [{key, at: "YYYY-MM-DDTHH:MM", label: "Reminder"|"Due"|"Starts"|"Planned"|"Due today"|"Starts today"}].
 * `key` is stable per moment (the server marks it sent). `today` is the server's local day ("YYYY-MM-DD").
 */
function pushReminderTimes(t, prefs, today) {
  const p = prefs || cleanPrefs({});
  if (!t || p.off) return [];
  const mode = t.remindMode || "default";
  if (mode === "skip") return [];
  const out = reminderTimes(t).slice();
  const want = {
    start: mode === "send" || mode === "start" || (mode === "default" && p.remindAtStart !== false),
    due: mode === "send" || mode === "due" || (mode === "default" && p.remindAtDue !== false),
  };
  for (const f of ["start", "due"]) {
    const v = t[f]; if (!want[f] || typeof v !== "string") continue;
    const word = f === "due" ? "Due" : "Starts";
    if (timed(v)) out.push({ key: `${t.id}|${f}|${v.slice(0, 16)}`, at: v.slice(0, 16), label: word, auto: true });
    else if (DATE_RE.test(v) && p.dateRem && p.dateRem[f] !== false && v >= today) out.push({ key: `${t.id}|${f}-day|${v}T${p.dateRem.time}`, at: `${v}T${p.dateRem.time}`, label: `${word} today`, dateOnly: true });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

module.exports = { cleanPrefs, pushReminderTimes };
