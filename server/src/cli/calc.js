"use strict";
/**
 * `trellis calc <expression>` (FULL-TASKWARRIOR row 229; Taskwarrior's `task calc`, by documented behaviour only): works out
 * a date expression or a duration with the same date words and arithmetic the filters and modifications use.
 *
 *   trellis calc eom+2d         2027-01-02                (a date: local time; a timed result gets HH:MM)
 *   trellis calc now+1wk        2026-12-18 10:15
 *   trellis calc 2h30min        PT2H30M (2h 30min)        (a duration: ISO 8601, then a short reading)
 *   trellis calc --json …       {"expression", "type": "date"|"duration", …}
 *
 * Dates go through vendor/parse.js QuickAdd.twDate (the app's Taskwarrior date words: now, today, eom, sow, fri, 2026-12-24,
 * easter, with +/- arithmetic); durations through QuickAdd.twDuration (3wks, 1day, P1W, PT1H30M), summed when several are
 * written together (2h30min, 1d+4h). A month counts 30 days, a quarter 91 and a year 365, as Taskwarrior's durations do.
 */
const { CliError } = require("./config");

const UNIT_SEC = { s: 1, min: 60, h: 3600, d: 86400, w: 604800, f: 1209600, mo: 2592000, q: 7862400, y: 31536000 };
const USAGE = "usage: trellis calc <expression>   (a date: eom+2d, now+1wk, fri, 2026-12-24; a duration: 2h30min, 3wks, PT1H30M)";
const pad = n => String(n).padStart(2, "0");

/** Seconds of a duration expression, or null when it is not one. Parts: twDuration words, decimals (1.5h), joined by + or nothing. */
function durationSeconds(expr, QuickAdd) {
  const s = String(expr || "").replace(/\s+/g, "");
  if (!s || !/^[0-9P]/i.test(s)) return null;
  const whole = QuickAdd.twDuration(s);
  const real = n => (n <= Number.MAX_SAFE_INTEGER ? n : null); // a longer one could not be written out exactly
  if (whole) return real(whole.reduce((a, [n, k]) => a + n * (UNIT_SEC[k] || 0), 0));
  const parts = s.split("+"); let total = 0;
  for (const part of parts) {
    const toks = part.match(/(?<!\d)\d+(?:\.\d+)?[a-z]+/gi);
    if (!toks || toks.join("") !== part) return null;
    for (const tok of toks) {
      const m = /^(\d+(?:\.\d+)?)([a-z]+)$/i.exec(tok);
      const d = QuickAdd.twDuration("1" + m[2]); // the unit word, read by the app's table (h, hrs, min, wks, days …)
      if (!d || d.length !== 1) return null;
      total += parseFloat(m[1]) * (UNIT_SEC[d[0][1]] || 0);
    }
  }
  return real(total);
}
/** ISO 8601 duration of whole seconds (days, then hours, minutes, seconds): 9000 → PT2H30M, 1814400 → P21D. */
function isoDuration(sec) {
  let s = Math.round(Math.abs(sec)); if (!s) return "PT0S";
  const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); s -= h * 3600; const mi = Math.floor(s / 60); s -= mi * 60;
  return (sec < 0 ? "-" : "") + "P" + (d ? d + "D" : "") + (h || mi || s ? "T" + (h ? h + "H" : "") + (mi ? mi + "M" : "") + (s ? s + "S" : "") : "");
}
/** A short reading of a duration: 9000 → "2h 30min", 1814400 → "3w". */
function shortDuration(sec) {
  let s = Math.round(Math.abs(sec)); const out = [];
  for (const [k, n] of [["w", 604800], ["d", 86400], ["h", 3600], ["min", 60], ["s", 1]]) { const q = Math.floor(s / n); if (q) { out.push(q + k); s -= q * n; } }
  return (sec < 0 ? "-" : "") + (out.join(" ") || "0s");
}
/** A local date or date-time string from the date words, or null. */
function dateValue(expr, QuickAdd, now) {
  const tries = [expr.trim(), expr.replace(/\s+/g, "")];
  for (const t of tries) { const v = QuickAdd.twDate(t, now, { weekStart: 1 }); if (v) return v; }
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::\d{2})?$/.exec(expr.trim()); // an ISO date-time as typed
  if (m && +m[4] < 24 && +m[5] < 60) { const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); if (d.getMonth() === +m[2] - 1) return `${m[1]}-${m[2]}-${m[3]}T${pad(+m[4])}:${m[5]}`; }
  return null;
}

/**
 * Work out an expression. → {type: "duration", seconds, iso, text} | {type: "date", value ("YYYY-MM-DD" or
 * "YYYY-MM-DDTHH:MM", local), timed, iso (UTC instant), text}. Throws CliError(exit 2, usage) when it reads as neither.
 */
function calc(words, { QuickAdd, now = new Date() }) {
  const expr = (Array.isArray(words) ? words : [words]).join(" ").trim();
  if (!expr) throw new CliError(USAGE, 2);
  const sec = durationSeconds(expr, QuickAdd);
  if (sec != null) return { expression: expr, type: "duration", seconds: Math.round(sec), iso: isoDuration(sec), text: `${isoDuration(sec)} (${shortDuration(sec)})` };
  const v = dateValue(expr, QuickAdd, now);
  if (!v) throw new CliError(`can't read '${expr}' as a date or a duration. ${USAGE}`, 2);
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(v);
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  const timed = !!m[4];
  const day = d.toLocaleDateString("en-US", { weekday: "short" });
  return { expression: expr, type: "date", value: v, timed, iso: d.toISOString(), text: `${v.replace("T", " ")} (${day})` };
}

module.exports = { calc, durationSeconds, isoDuration, shortDuration, USAGE };
