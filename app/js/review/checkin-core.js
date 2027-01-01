/* Check-ins, the pure part (CheckinCore): which question about the task list is worth asking now, and how often. No DOM and
 * no globals besides its own name. What it reads is what happened inside Trellis: the tasks, the running timer, calendar
 * events that ended, and counters kept in memory by js/review/checkins.js (minutes of use since the list last changed,
 * minutes of writing, how often a task was opened, how long the person was away). It never sees text that was typed.
 *
 * Questions (KINDS, heaviest first): steps (every step of a task is ticked), timer (a timer has run far past the
 *   estimate), meeting (an event just ended), back (back after a break: did any of these get done?), revisit (a task opened
 *   again and again), writing (a long stretch of writing with no task added), evening (what is left of today), stale (long
 *   use without any change to the list).
 * Data (settings.checkins, this device only, not in lib/sync-merge.js SYNC_KEYS): {pace: "calm" | "normal" | "often",
 *   off: {kind: 1} (never ask this), hide: {"kind" or "kind:id": ms} (not before then), no: {kind: n} (Not now in a row),
 *   last: ms (when the last question was shown), day: {d: "YYYY-MM-DD", n} (questions shown that day), from, to (the quiet
 *   hours, whole hours, default 21 to 7), desk (js/review/checkin-desktop.js)}. settings.checkinMode: true turns check-ins on (off by default).
 * Loads lazily: Lazy group "checkins" (js/review/flows.js); CommonJS in Node. Tests: test/checkin-core.test.js (CKC-xx). */
"use strict";
const CheckinCore = (() => {
  const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
  const KINDS = ["steps", "timer", "meeting", "back", "revisit", "writing", "evening", "stale"];
  /** How often to ask: at least gap minutes apart and at most max a day. Calm is the default: notifications three times a day
   *  left people more attentive and less stressed than a steady stream (docs/MOTIVATION.md). */
  const PACES = { calm: { gap: 120, max: 3 }, normal: { gap: 60, max: 6 }, often: { gap: 25, max: 12 } };
  const BACKOFF = [4 * HOUR, DAY, 3 * DAY, 7 * DAY]; // after the 1st, 2nd, 3rd and later Not now in a row
  const LIST_MAX = 5;
  /** The day in the task's field f ("due", "planned", "myDay"), or "". */
  const dayIn = (t, f) => String(t[f] || "").slice(0, 10);
  const open = t => !!t && !t.deletedAt && !["done", "archived", "someday", "reference", "waiting"].includes(t.status);
  const paceOf = cfg => (cfg && Object.hasOwn(PACES, cfg.pace) ? PACES[cfg.pace] : PACES.calm);
  /** A stored hour (0 to 23), or the default d when it is not one. */
  const hourOr = (v, d) => (Number.isInteger(v) && v >= 0 && v <= 23 ? v : d);

  /** Whether hour falls in the quiet hours (from 21 to 7 unless set; from === to: none). */
  function quiet(cfg, hour) {
    const a = hourOr(cfg && cfg.from, 21), b = hourOr(cfg && cfg.to, 7);
    return a === b ? false : a < b ? hour >= a && hour < b : hour >= a || hour < b;
  }
  /** Whether any question may be asked now: not in the quiet hours, the gap since the last one is over, today's number is not used up. */
  function mayAsk(cfg, s) {
    const c = cfg || {}, p = paceOf(c);
    if (quiet(c, s.hour)) return false;
    if (c.last && c.last <= s.now && s.now - c.last < p.gap * MIN) return false; // a time ahead of the clock (clock moved back) does not silence it
    return !(c.day && c.day.d === s.today && c.day.n >= p.max);
  }
  /** Whether the question kind (about the thing id) is switched off or put off. */
  const hidden = (cfg, kind, id, now) => { const c = cfg || {}; const has = (f, k) => !!c[f] && Object.hasOwn(c[f], k), until = k => has("hide", k) && c.hide[k] > now; return has("off", kind) || until(kind) || (!!id && until(kind + ":" + id)); };

  /** Open tasks meant for today (Today's Focus, My Day, planned or due by today), nearest first. */
  const forToday = (tasks, today) => tasks.filter(t => open(t) && (t.focused || dayIn(t, "myDay") === today || (dayIn(t, "planned") && dayIn(t, "planned") <= today) || (dayIn(t, "due") && dayIn(t, "due") <= today)))
    .sort((a, b) => (dayIn(a, "due") || "9999").localeCompare(dayIn(b, "due") || "9999") || (b.updatedAt || 0) - (a.updatedAt || 0));

  const RULES = {
    steps: s => s.tasks.filter(t => open(t) && Array.isArray(t.steps) && t.steps.length >= 2 && t.steps.every(x => x && x.done) && s.now - (t.updatedAt || 0) < DAY).map(t => ({ id: t.id, title: t.title, n: t.steps.length })),
    timer: s => {
      const t = s.timer && s.tasks.find(x => x.id === s.timer.id); if (!open(t)) return [];
      const mins = Math.floor((s.now - s.timer.since) / MIN);
      return mins >= Math.max(90, 1.5 * (t.estimate || 0)) ? [{ id: t.id, title: t.title, mins }] : [];
    },
    meeting: s => (s.events || []).filter(e => e && e.end <= s.now && s.now - e.end <= 30 * MIN && e.end - e.start <= 8 * HOUR).map(e => ({ id: e.id, title: e.title })),
    back: s => { const l = s.act.away >= 90 * MIN ? forToday(s.tasks, s.today) : []; return l.length ? [{ ids: l.slice(0, LIST_MAX).map(t => t.id), n: l.length }] : []; },
    revisit: s => Object.keys(s.act.opens || {}).filter(id => s.act.opens[id] >= 3).sort((a, b) => s.act.opens[b] - s.act.opens[a]).map(id => s.tasks.find(t => t.id === id)).filter(open).map(t => ({ id: t.id, title: t.title, n: s.act.opens[t.id] })),
    writing: s => (s.act.writing >= 15 ? [{ mins: s.act.writing }] : []),
    evening: s => { const l = s.hour >= 17 ? forToday(s.tasks, s.today) : []; return l.length ? [{ ids: l.slice(0, LIST_MAX).map(t => t.id), n: l.length }] : []; },
    stale: s => (s.act.active >= 90 && s.tasks.some(open) ? [{ mins: s.act.active }] : []),
  };
  /** The one question to ask now, or null. s: {tasks, now, today, hour, act: {active, writing, opens, away}, timer: {id, since}
   *  or null, events: [{id, title, start, end}] in ms, cfg}. → {kind, id?, ids?, title?, n?, mins?} */
  function next(s) {
    if (!mayAsk(s.cfg, s)) return null;
    for (const kind of KINDS) {
      if (hidden(s.cfg, kind, "", s.now)) continue;
      const q = RULES[kind](s).find(x => !hidden(s.cfg, kind, x.id, s.now));
      if (q) return Object.assign({ kind }, q);
    }
    return null;
  }

  /** The open tasks most like text, best first: by the share of text's words (three letters or more) in the title, then the
   *  last changed. At least min of the words must match (0: any task will do, so that the list is never empty). At most n. */
  function rank(text, tasks, n, min) {
    const words = s => [...new Set((String(s || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length > 2))]; const want = words(text);
    return tasks.map(t => { const has = new Set(words(t.title)); return { t, s: want.length ? want.filter(w => has.has(w)).length / want.length : 0 }; })
      .filter(x => (min ? want.length > 1 && x.s >= min : true)).sort((a, b) => b.s - a.s || (b.t.updatedAt || 0) - (a.t.updatedAt || 0)).slice(0, n).map(x => x.t);
  }

  /** cfg after a question was shown at s.now. → a new object */
  const shown = (cfg, s) => { const d = (cfg || {}).day; return tidy(Object.assign({}, cfg, { last: s.now, day: { d: s.today, n: (d && d.d === s.today ? d.n : 0) + 1 } }), s.now); };
  /** cfg after the answer how: "did" (acted on: the kind's Not now count starts again; the same thing is not asked about for a
   *  day, or the evening and back questions until tomorrow), "no" (Not now: the kind rests, longer each time in a row), or
   *  "never" (stop asking this). → a new object */
  function answered(cfg, q, how, now) {
    const c = Object.assign({}, cfg, { hide: Object.assign({}, (cfg || {}).hide), no: Object.assign({}, (cfg || {}).no), off: Object.assign({}, (cfg || {}).off) });
    if (how === "never") { c.off[q.kind] = 1; delete c.no[q.kind]; }
    else if (how === "no") { const n = Math.min(99, (c.no[q.kind] || 0) + 1); c.no[q.kind] = n; c.hide[q.kind] = now + BACKOFF[Math.min(n, BACKOFF.length) - 1]; if (q.id) c.hide[q.kind + ":" + q.id] = now + 7 * DAY; }
    else { delete c.no[q.kind]; if (q.id) c.hide[q.kind + ":" + q.id] = now + DAY; else c.hide[q.kind] = now + (q.kind === "evening" ? 12 : 4) * HOUR; }
    return tidy(c, now);
  }
  /** cfg without put-offs that are over (so the stored object stays small). */
  function tidy(cfg, now) { const c = Object.assign({}, cfg); if (c.hide) c.hide = Object.fromEntries(Object.entries(c.hide).filter(([, v]) => v > now)); return c; }

  return { KINDS, PACES, quiet, mayAsk, hidden, forToday, next, rank, shown, answered, tidy };
})();
try { module.exports = CheckinCore; } catch (e) { /* browser */ }
