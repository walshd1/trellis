"use strict";
/**
 * Time intervals by clock time for the `trellis` command-line client (FULL-TASKWARRIOR row 200; Timewarrior's
 * `track 9:00 - 10:00` and interval corrections, by documented behaviour only). Pure: no I/O.
 *
 *   parseTrack(words, now)   "[@n] [YYYY-MM-DD] HH:MM [-|to] HH:MM" → {n, s, e} (ms; an end at or before the start is the
 *                            next day; the day defaults to today) or {error}
 *   trackPatch(t, iv, n)     the task fields that add interval iv, or replace interval @n (1 = the oldest), with the tracked
 *                            seconds per day (tsd) and minutes (timeSpent) moved along, as the app does
 *                            (js/tasks/time-tracking.js spAddSec, js/taskwarrior/timers-and-stats-ui.js)
 *   untrackPatch(t, n)       the fields that remove interval @n and its time
 *   intervals(t)             the task's stored intervals, oldest first
 * Days start at midnight here (the app's "start of the next day" setting is not read by the command line).
 */
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAY = 864e5;

/** A task's stored intervals ({s, e[, k]} in ms), oldest first. */
const intervals = t => (Array.isArray(t && t.intervals) ? t.intervals : []).filter(x => x && Number.isFinite(x.s) && Number.isFinite(x.e) && x.e > x.s).slice().sort((a, b) => a.s - b.s);

/** Interval [s, e) as seconds per local day: [{day, sec}]. */
function splitByDay(s, e) {
  const out = []; let cur = s;
  for (let i = 0; cur < e && i < 400; i++) {
    const d = new Date(cur); const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const end = Math.min(e, next); const sec = Math.round((end - cur) / 1000);
    if (sec > 0) out.push({ day: ymd(d), sec });
    cur = end;
  }
  return out;
}

/** Read "[@n] [YYYY-MM-DD] HH:MM [-|to] HH:MM" (words joined) → {n, s, e} or {error}. */
function parseTrack(words, now) {
  const txt = words.join(" ").trim();
  const m = /^(?:@(\d+)\s+)?(?:(\d{4})-(\d{2})-(\d{2})\s+)?(\d{1,2}):(\d{2})\s*(?:(?:-|–|to)\s*)?(\d{1,2}):(\d{2})$/i.exec(txt);
  if (!m) return { error: "track needs clock times: trellis <id> track [YYYY-MM-DD] 9:00 - 10:30 (or track @2 9:00 - 10:30 to correct interval 2)" };
  const [h1, m1, h2, m2] = [m[5], m[6], m[7], m[8]].map(Number);
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return { error: "a clock time is HH:MM, 00:00 to 23:59" };
  const base = m[2] ? new Date(+m[2], +m[3] - 1, +m[4]) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (m[2] && (base.getMonth() !== +m[3] - 1 || base.getDate() !== +m[4])) return { error: `no such day: ${m[2]}-${m[3]}-${m[4]}` };
  const s = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h1, m1).getTime();
  let e = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h2, m2).getTime();
  if (e <= s) e += DAY;
  return { n: m[1] ? Number(m[1]) : null, s, e };
}

/** The tracked seconds per day of t (tsd, else the legacy minutes on the day it was last changed). */
function tsdOf(t) {
  if (t.tsd && typeof t.tsd === "object") return Object.assign({}, t.tsd);
  if (Number(t.timeSpent) > 0) { const at = t.completedAt || t.updatedAt || t.createdAt; if (at) return { [ymd(new Date(at))]: Math.round(Number(t.timeSpent) * 60) }; }
  return {};
}
/** Fields after moving interval sets: take `off` intervals' time away, add `on` ones'. */
function fields(t, list, off, on, now) {
  const tsd = tsdOf(t);
  const book = (iv, sign) => splitByDay(iv.s, iv.e).forEach(p => { tsd[p.day] = Math.max(0, (tsd[p.day] || 0) + sign * p.sec); if (!tsd[p.day]) delete tsd[p.day]; });
  off.forEach(iv => book(iv, -1)); on.forEach(iv => book(iv, 1));
  const sum = Object.values(tsd).reduce((a, b) => a + b, 0);
  return { intervals: list.slice(-100), tsd, tsdAt: now.getTime(), timeSpent: Math.round(sum / 60) };
}
/** {patch, old} adding interval iv to t, or replacing interval @n; {error} for a wrong n. */
function trackPatch(t, iv, n, now) {
  const list = intervals(t);
  if (n != null && !(n >= 1 && n <= list.length)) return { error: `the task has no interval @${n} (it has ${list.length})` };
  const old = n != null ? list[n - 1] : null;
  const nu = old && old.k ? { s: iv.s, e: iv.e, k: old.k } : { s: iv.s, e: iv.e };
  const rest = old ? list.filter(x => x !== old) : list;
  return { patch: fields(t, rest.concat([nu]).sort((a, b) => a.s - b.s), old ? [old] : [], [nu], now), old };
}
/** {patch, old} removing interval @n of t; {error} for a wrong n. */
function untrackPatch(t, n, now) {
  const list = intervals(t);
  if (!(n >= 1 && n <= list.length)) return { error: list.length ? `untrack needs an interval number, @1 to @${list.length} (trellis <id> info lists them)` : "the task has no intervals" };
  const old = list[n - 1];
  return { patch: fields(t, list.filter(x => x !== old), [old], [], now), old };
}

module.exports = { parseTrack, trackPatch, untrackPatch, intervals, splitByDay };
