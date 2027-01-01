/* Vendored from the Trellis app (js/core/recur.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis — recurrence engine (pure). Clean-room implementation from public docs.
 * Global Recur: next, skip, occurrences (through the layer recur:occurrences), describe, fromRRule, toRRule, fromSimple.
 * A rule is {freq, interval, byDay?, byMonthDay?, nthWeekday?, lastWeekdayOfMonth?, anchorDay?, strategy
 * (strict | exact | fluid | defer), ends {type: never | on | after}, occurrence, skipDays? ["YYYY-MM-DD"]: occurrences left out of
 * the series, as EXDATE: they still count towards an "after" end}. Dates are "YYYY-MM-DD[THH:MM]".
 * Loaded by a classic script tag in index.html (preloaded) before parse.js and core.js; Node: module.exports = Recur
 * (vendored by the server). No DOM, ACT handlers, hooks or settings.
 * Tests: test/recur.test.js, test/parse.test.js, test/importers.test.js, test/io-extra.test.js, test/plan-engine.test.js,
 * test/ui-sp.test.js. */
const Recur = (() => {
  "use strict";

  // ---------- day-number calendar helpers (UTC math, no DST surprises) ----------
  const DAY_MS = 86400000;
  const dayNum = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
  const ymd = (n) => {
    const dt = new Date(n * DAY_MS);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  };
  const weekday = (n) => (((n + 4) % 7) + 7) % 7; // 1970-01-01 was Thursday
  const monthLen = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (v) => String(v).padStart(2, "0");
  const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const RR_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

  // A "point" is {day: dayNumber, min: minutes-of-day | null (date-only)}
  function parse(s) {
    if (typeof s !== "string") return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s);
    if (!m || !(+m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) || (m[4] != null && !(+m[4] <= 23 && +m[5] <= 59))) return null; // "T37:00" (fuzzing)
    return { day: dayNum(+m[1], +m[2], +m[3]), min: m[4] != null ? +m[4] * 60 + +m[5] : null };
  }
  /** A point {day, min} back as "YYYY-MM-DD", with "THH:MM" when it has a time. */
  function fmt(p) {
    const { y, m, d } = ymd(p.day);
    let s = `${String(y).padStart(4, "0")}-${pad(m)}-${pad(d)}`;
    if (p.min != null) s += `T${pad(Math.floor(p.min / 60))}:${pad(p.min % 60)}`;
    return s;
  }
  const fromDate = (dt) => ({
    day: dayNum(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()),
    min: dt.getHours() * 60 + dt.getMinutes(),
  });
  const toDay = (v) => (v instanceof Date ? fromDate(v).day : (parse(v) || {}).day);
  const abs = (p) => p.day * 1440 + (p.min || 0);
  function addMonths(y, m, k) {
    const t = y * 12 + (m - 1) + k;
    return { y: Math.floor(t / 12), m: (t % 12 + 12) % 12 + 1 };
  }

  // At most 1e6: past 2^53 a day loop's n++ stops moving (fuzzing: a hang on interval 9007199254740994); any interval this
  // long leaves the 1000–9999 range anyway, which ends the series (inRange).
  const ivl = (rule) => Math.min(1e6, Math.max(1, Math.floor(rule.interval) || 1));
  const hasByDay = (r) => Array.isArray(r.byDay) && r.byDay.length > 0;
  const hasByMonthDay = (r) => Array.isArray(r.byMonthDay) && r.byMonthDay.length > 0;
  const monthByRule = (r) => hasByMonthDay(r) || !!r.nthWeekday || !!r.lastWeekdayOfMonth;
  const hourDays = (r) => Math.max(1, Math.ceil((ivl(r)) / 24));

  // Candidate days (day-of-month numbers, sorted) for a monthly rule in a given month.
  function monthCandidates(rule, y, m, anchorDay) {
    const len = monthLen(y, m);
    const first = dayNum(y, m, 1);
    let out = [];
    if (hasByMonthDay(rule)) {
      out = rule.byMonthDay.map((d) => (d === -1 ? len : Math.min(Math.max(1, d), len)));
    } else if (rule.nthWeekday) {
      const { n, wd } = rule.nthWeekday;
      if (n === -1) {
        const last = first + len - 1;
        out = [len - ((weekday(last) - wd + 7) % 7)];
      } else {
        const d = 1 + ((wd - weekday(first) + 7) % 7) + 7 * (n - 1);
        if (d <= len) out = [d];
      }
    } else if (rule.lastWeekdayOfMonth) {
      let d = len;
      while ([0, 6].includes(weekday(first + d - 1))) d--;
      out = [d];
    } else {
      out = [Math.min(anchorDay, len)];
    }
    return [...new Set(out)].sort((a, b) => a - b);
  }

  // Remembered day-of-month for plain monthly/yearly rules.
  function resolveAnchorDay(rule, p) {
    const { y, m, d } = ymd(p.day);
    const a = rule.anchorDay;
    if (a >= 1 && a <= 31 && Math.min(a, monthLen(y, m)) === d) return a;
    return d;
  }

  // One schedule step: the next slot strictly after point p.
  function step(rule, p, anchorDay) {
    const k = ivl(rule);
    switch (rule.freq) {
      case "hour": {
        if (p.min == null) return { day: p.day + hourDays(rule), min: null };
        const t = abs(p) + k * 60;
        return { day: Math.floor(t / 1440), min: ((t % 1440) + 1440) % 1440 };
      }
      case "day":
        return { day: p.day + k, min: p.min };
      case "week": {
        if (!hasByDay(rule)) return { day: p.day + 7 * k, min: p.min };
        const ws = p.day - ((weekday(p.day) + 6) % 7); // Monday-start week (RFC 5545 default WKST)
        for (let n = p.day + 1; n <= ws + 6; n++) if (rule.byDay.includes(weekday(n))) return { day: n, min: p.min };
        const base = ws + 7 * k;
        for (let n = base; n <= base + 6; n++) if (rule.byDay.includes(weekday(n))) return { day: n, min: p.min };
        return { day: p.day + 7 * k, min: p.min };
      }
      case "month": {
        const { y, m, d } = ymd(p.day);
        const here = monthCandidates(rule, y, m, anchorDay).filter((x) => x > d);
        if (here.length) return { day: dayNum(y, m, here[0]), min: p.min };
        let nm = addMonths(y, m, k);
        for (let i = 0; i < 48; i++) {
          const c = monthCandidates(rule, nm.y, nm.m, anchorDay);
          if (c.length) return { day: dayNum(nm.y, nm.m, c[0]), min: p.min };
          nm = addMonths(nm.y, nm.m, k);
        }
        return { day: p.day + 30 * k, min: p.min };
      }
      case "year": {
        const { y, m } = ymd(p.day);
        const ny = y + k;
        return { day: dayNum(ny, m, Math.min(anchorDay, monthLen(ny, m))), min: p.min };
      }
      default:
        return { day: p.day + k, min: p.min };
    }
  }

  // "After completion": next point computed from the completion moment c ({day,min}).
  // timeOfDay: minutes to keep (anchor's time) or null for date-only.
  function fluidNext(rule, c, timeOfDay) {
    const k = ivl(rule);
    const cd = ymd(c.day);
    switch (rule.freq) {
      case "hour": {
        if (timeOfDay == null) return { day: c.day + hourDays(rule), min: null };
        const t = abs(c) + k * 60;
        return { day: Math.floor(t / 1440), min: t % 1440 };
      }
      case "day":
        return { day: c.day + k, min: timeOfDay };
      case "week": {
        if (!hasByDay(rule)) return { day: c.day + 7 * k, min: timeOfDay };
        // first matching weekday in the last week of the interval
        const lo = c.day + 7 * (k - 1);
        for (let n = lo + 1; n <= lo + 7; n++) if (rule.byDay.includes(weekday(n))) return { day: n, min: timeOfDay };
        return { day: c.day + 7 * k, min: timeOfDay };
      }
      case "month": {
        const clampAt = (mm) => dayNum(mm.y, mm.m, Math.min(cd.d, monthLen(mm.y, mm.m)));
        const end = clampAt(addMonths(cd.y, cd.m, k));
        if (!monthByRule(rule)) return { day: end, min: timeOfDay };
        const lo = clampAt(addMonths(cd.y, cd.m, k - 1));
        for (let n = lo + 1; n <= end; n++) {
          const q = ymd(n);
          if (monthCandidates(rule, q.y, q.m, q.d).includes(q.d)) return { day: n, min: timeOfDay };
        }
        return { day: end, min: timeOfDay };
      }
      case "year": {
        const ny = cd.y + k;
        return { day: dayNum(ny, cd.m, Math.min(cd.d, monthLen(ny, cd.m))), min: timeOfDay };
      }
      default:
        return { day: c.day + k, min: timeOfDay };
    }
  }

  const FIELDS = ["start", "due", "end", "reviewAt"];
  // Day numbers of 1000-01-01 and 9999-12-31: a step that lands outside them (a huge interval) ends the series instead of
  // writing "85360-02-24" or "0NaN-NaN-NaN" into the task (fuzzing).
  const inRange = (p) => p.day >= -354285 && p.day <= 2932896;
  const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  /** A rule as next / skip / occurrences / describe / toRRule read it: null without an object with a freq; otherwise a copy
   * whose byDay, byMonthDay, nthWeekday, anchorDay, occurrence, ends and skipDays are dropped or filtered to the values the
   * engine understands. Rules arrive from imports, sync, CalDAV and the API, so any shape can reach here (fuzzing: a
   * non-number weekday gave NaN dates, a 5000-entry byMonthDay hung the strict loop, occurrence "5" counted as "51"). */
  function clean(rule) {
    if (!rule || !rule.freq || typeof rule.freq !== "string") return null;
    const r = { ...rule }, ints = (a, ok) => (Array.isArray(a) ? [...new Set(a.filter(ok))] : undefined);
    if (r.byDay != null) r.byDay = ints(r.byDay, (d) => intIn(d, 0, 6));
    if (r.byMonthDay != null) r.byMonthDay = ints(r.byMonthDay, (d) => d === -1 || intIn(d, 1, 31));
    const nw = r.nthWeekday;
    if (nw != null && !(typeof nw === "object" && [1, 2, 3, 4, -1].includes(nw.n) && intIn(nw.wd, 0, 6))) delete r.nthWeekday;
    if (r.anchorDay != null && !intIn(r.anchorDay, 1, 31)) delete r.anchorDay;
    if (r.occurrence != null && !intIn(r.occurrence, 1, Number.MAX_SAFE_INTEGER)) delete r.occurrence;
    if (r.interval != null && typeof r.interval !== "number") r.interval = typeof r.interval === "string" ? +r.interval : 1;
    if (r.ends != null) r.ends = r.ends && typeof r.ends === "object" ? Object.assign({}, r.ends, { count: Number.isFinite(r.ends.count) ? r.ends.count : 0, date: typeof r.ends.date === "string" ? r.ends.date : undefined }) : undefined;
    if (r.skipDays != null) r.skipDays = Array.isArray(r.skipDays) ? r.skipDays.slice(0, 1000) : undefined;
    return r;
  }
  const ENDED = { start: null, due: null, end: null, reviewAt: null, occurrence: null, ended: true };

  /** The field the series counts from: the first of due, start, reviewAt that holds a date, as {field, p}; null when
   * none does. */
  function anchorOf(task) {
    for (const f of ["due", "start", "reviewAt"]) {
      const p = parse(task[f]);
      if (p) return { field: f, p };
    }
    return null;
  }

  /** Step past the occurrences the rule leaves out (rule.skipDays: one occurrence moved off the series in Upcoming) from
   * point p with occurrence number occ. → [point, occ] (each skipped step still counts, like EXDATE). */
  function pastSkips(rule, p, aDay, occ) {
    if (!Array.isArray(rule.skipDays) || !rule.skipDays.length) return [p, occ];
    const skip = new Set(rule.skipDays.map(toDay));
    for (let i = 0; i < 500 && skip.has(p.day) && inRange(p); i++) { p = step(rule, p, aDay); occ++; }
    return [p, occ];
  }
  /** Whether point p (occurrence number nextOcc) lies past the rule's end: after its "on" date, or beyond its "after"
   * count. */
  function isEnded(rule, p, nextOcc) {
    const e = rule.ends;
    if (!e || e.type === "never") return false;
    if (e.type === "on") {
      const lim = parse(e.date);
      return !!lim && p.day > lim.day;
    }
    if (e.type === "after") return nextOcc > (e.count | 0);
    return false;
  }

  /** The next occurrence's dates: every date field of the task moved by the anchor's shift to np (date-only fields by
   * days, timed ones by minutes), with the occurrence number and anchorDay for month / year rules; {ended} when np is
   * past the end. */
  function build(task, rule, anchor, np, occ) {
    if (!inRange(np) || isEnded(rule, np, occ)) return { ...ENDED };
    const out = { start: null, due: null, end: null, reviewAt: null, occurrence: occ, ended: false };
    const dayDelta = np.day - anchor.day;
    const minDelta = abs(np) - abs(anchor);
    for (const f of FIELDS) {
      const p = parse(task[f]);
      if (!p) continue;
      const q = p.min == null ? { day: p.day + dayDelta, min: null } : { day: Math.floor((abs(p) + minDelta) / 1440), min: (((abs(p) + minDelta) % 1440) + 1440) % 1440 };
      if (!inRange(q)) return { ...ENDED };
      out[f] = fmt(q);
    }
    if (rule.freq === "month" && !monthByRule(rule)) out.anchorDay = resolveAnchorDay(rule, anchor);
    if (rule.freq === "year") out.anchorDay = resolveAnchorDay(rule, anchor);
    return out;
  }

  /** The next occurrence of a task with no dates: a start date one interval after completion point c (or ended). */
  function undated(task, rule, c, occ) {
    const np = fluidNext(rule, { day: c.day, min: c.min }, null);
    if (!inRange(np) || isEnded(rule, np, occ)) return { ...ENDED };
    return { start: fmt(np), due: null, end: null, reviewAt: null, occurrence: occ, ended: false };
  }

  /** Recur.next: the next occurrence of a repeating task ({start, due, end, reviewAt, occurrence, anchorDay?, ended};
   * null without a rule). strict: the first step after completion (opts.completedAt or now); exact: one step from the
   * current dates; fluid: one interval after completion; defer: from completion on the start date. */
  function next(task, opts = {}) {
    const rule = task && clean(task.recurrence);
    if (!rule || !rule.freq) return null;
    const now = opts.now || new Date();
    const c = fromDate(opts.completedAt || now);
    let occ = (rule.occurrence || 1) + 1;
    const a = anchorOf(task);
    if (!a) return undated(task, rule, c, occ);
    const ap = a.p;
    const aDay = resolveAnchorDay(rule, ap);
    const strategy = rule.strategy || "strict";
    let np;
    if (strategy === "defer") {
      // OmniFocus "defer another": the next start (defer) date is counted from completion; the due date moves by the
      // same amount. Without a start date it behaves like "fluid" on the due date.
      const sp = parse(task.start);
      if (sp) return build(task, rule, sp, fluidNext(rule, c, sp.min), occ);
      np = fluidNext(rule, c, ap.min);
    } else if (strategy === "fluid") {
      np = fluidNext(rule, c, ap.min);
    } else if (strategy === "exact") {
      np = step(rule, ap, aDay);
    } else {
      const ok = (p) => (p.min == null ? p.day >= c.day : abs(p) > abs(c));
      np = step(rule, ap, aDay);
      for (let i = 0; i < 100000 && !ok(np) && inRange(np); i++) np = step(rule, np, aDay);
    }
    if (strategy === "strict" || strategy === "exact") [np, occ] = pastSkips(rule, np, aDay, occ);
    return build(task, rule, ap, np, occ);
  }

  /** Recur.skip: the occurrence after the current one, one step from the anchor whatever the strategy (or from now for
   * an undated task); null without a rule. */
  function skip(task, opts = {}) {
    const rule = task && clean(task.recurrence);
    if (!rule || !rule.freq) return null;
    const occ = (rule.occurrence || 1) + 1;
    const a = anchorOf(task);
    if (!a) return undated(task, rule, fromDate(opts.now || new Date()), occ);
    const aDay = resolveAnchorDay(rule, a.p), [np, o] = pastSkips(rule, step(rule, a.p, aDay), aDay, occ);
    return build(task, rule, a.p, np, o);
  }

  /** The upcoming occurrence dates of a repeating task between two dates (inclusive), at most max (50), stopping at the
   * rule's end; the current occurrence and the rule's skipDays are not included. */
  function occurrences(task, fromDate_, toDate_, max = 50) {
    const rule = task && clean(task.recurrence);
    const a = task && anchorOf(task);
    if (!rule || !rule.freq || !a) return [];
    const lo = toDay(fromDate_), hi = toDay(toDate_);
    if (lo == null || hi == null) return [];
    const aDay = resolveAnchorDay(rule, a.p);
    const out = [], skip = new Set((Array.isArray(rule.skipDays) ? rule.skipDays : []).map(toDay));
    let p = a.p, occ = rule.occurrence || 1;
    for (let i = 0; i < 20000 && out.length < max; i++) {
      p = step(rule, p, aDay);
      occ++;
      if (!(p.day <= hi) || isEnded(rule, p, occ)) break;
      if (p.day >= lo && !skip.has(p.day)) out.push(fmt(p));
    }
    return out;
  }

  // ---------- describe ----------
  const ordinal = (n) => {
    const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
    return n + s;
  };
  const joinAnd = (xs) => (xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
  const sortMonFirst = (ds) => [...new Set(ds)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  /** A date string as "Mon D, YYYY"; the input as text when it does not parse. */
  function fmtLongDate(s) {
    const p = parse(s);
    if (!p) return String(s);
    const { y, m, d } = ymd(p.day);
    return `${MONTHS[m - 1]} ${d}, ${y}`;
  }

  /** Recur.describe: a rule as English text ("Every 2 weeks on Mon, Thu", "Monthly on the last weekday", "after
   * completion", "· until …", "· 3 times"). */
  function describe(rule) {
    rule = clean(rule);
    if (!rule) return "";
    const k = ivl(rule);
    const unit = { hour: "hour", day: "day", week: "week", month: "month", year: "year" }[rule.freq] || "day";
    let s = k === 1 ? `Every ${unit}` : `Every ${k} ${unit}s`;
    if (rule.freq === "week" && hasByDay(rule)) {
      const ds = sortMonFirst(rule.byDay);
      if (k === 1 && ds.join() === "1,2,3,4,5") s = "Every weekday";
      else s += " on " + ds.map((d) => DAY_SHORT[d]).join(", ");
    } else if (rule.freq === "month") {
      s = k === 1 ? "Monthly" : `Every ${k} months`;
      if (hasByMonthDay(rule)) {
        const ds = [...new Set(rule.byMonthDay)].sort((a, b) => (a === -1 ? 99 : a) - (b === -1 ? 99 : b));
        s += " on the " + joinAnd(ds.map((d) => (d === -1 ? "last day" : ordinal(d))));
      } else if (rule.nthWeekday) {
        const { n, wd } = rule.nthWeekday;
        s += ` on the ${n === -1 ? "last" : ordinal(n)} ${DAY_LONG[wd]}`;
      } else if (rule.lastWeekdayOfMonth) {
        s += " on the last weekday";
      } else if (rule.anchorDay) {
        s += " on the " + (rule.anchorDay >= 31 ? "last day" : ordinal(rule.anchorDay));
      }
    }
    if (rule.strategy === "fluid") s += " after completion";
    if (rule.strategy === "defer") s += " · defer from completion";
    const e = rule.ends;
    if (e && e.type === "on" && e.date) s += " · until " + fmtLongDate(e.date);
    if (e && e.type === "after") s += " · " + (e.count === 1 ? "once" : `${e.count} times`);
    return s;
  }

  // ---------- RRULE (RFC 5545 subset) ----------
  const FREQS = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };
  /** Recur.fromRRule: an iCalendar RRULE (FREQ, INTERVAL, BYDAY, BYMONTHDAY, BYSETPOS=-1 for the last weekday, UNTIL or
   * COUNT, WKST, X-MINDWTR-STRATEGY) as a rule; null for anything it cannot represent exactly (unknown or repeated
   * parts, bad values). */
  function fromRRule(str) {
    if (typeof str !== "string") return null;
    let t = str.trim().replace(/^RRULE:/i, "");
    if (!t) return null;
    const kv = {};
    for (const part of t.split(";")) {
      if (!part) continue;
      const i = part.indexOf("=");
      if (i < 1) return null;
      const key = part.slice(0, i).toUpperCase(), val = part.slice(i + 1).toUpperCase();
      if (key in kv) return null;
      kv[key] = val;
    }
    const known = ["FREQ", "INTERVAL", "BYDAY", "BYMONTHDAY", "BYSETPOS", "UNTIL", "COUNT", "WKST", "X-MINDWTR-STRATEGY"];
    if (Object.keys(kv).some((k) => !known.includes(k))) return null;
    const freq = FREQS[kv.FREQ];
    if (!freq) return null;
    const rule = { freq, interval: 1, strategy: "strict", ends: { type: "never" } };
    if (kv.INTERVAL != null) {
      if (!/^\d+$/.test(kv.INTERVAL) || +kv.INTERVAL < 1) return null;
      rule.interval = +kv.INTERVAL;
    }
    if (kv.WKST != null && !RR_DAYS.includes(kv.WKST)) return null;
    if (kv.BYDAY != null) {
      const items = kv.BYDAY.split(",");
      const parsed = items.map((it) => /^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(it));
      if (parsed.some((p) => !p)) return null;
      const ords = parsed.map((p) => (p[1] == null ? null : parseInt(p[1], 10)));
      const wds = parsed.map((p) => RR_DAYS.indexOf(p[2]));
      if (kv.BYSETPOS != null) {
        if (freq !== "month" || kv.BYSETPOS !== "-1" || ords.some((o) => o != null)) return null;
        if (sortMonFirst(wds).join() !== "1,2,3,4,5" || wds.length !== 5) return null;
        rule.lastWeekdayOfMonth = true;
      } else if (freq === "week" || (freq === "day" && rule.interval === 1)) {
        if (ords.some((o) => o != null)) return null;
        rule.freq = "week";
        rule.byDay = sortMonFirst(wds);
      } else if (freq === "month") {
        if (items.length !== 1 || ords[0] == null || ![1, 2, 3, 4, -1].includes(ords[0])) return null;
        rule.nthWeekday = { n: ords[0], wd: wds[0] };
      } else return null;
    } else if (kv.BYSETPOS != null) return null;
    if (kv.BYMONTHDAY != null) {
      if (freq !== "month" || kv.BYDAY != null) return null;
      const ds = kv.BYMONTHDAY.split(",").map((x) => (/^-?\d+$/.test(x) ? +x : NaN));
      if (ds.some((d) => !(d === -1 || (d >= 1 && d <= 31)))) return null;
      rule.byMonthDay = [...new Set(ds)].sort((a, b) => (a === -1 ? 99 : a) - (b === -1 ? 99 : b));
    }
    if (kv.UNTIL != null && kv.COUNT != null) return null;
    if (kv.UNTIL != null) {
      const m = /^(\d{4})(\d{2})(\d{2})(T\d{6}Z?)?$/.exec(kv.UNTIL);
      if (!m) return null;
      rule.ends = { type: "on", date: `${m[1]}-${m[2]}-${m[3]}` };
    }
    if (kv.COUNT != null) {
      if (!/^\d+$/.test(kv.COUNT) || +kv.COUNT < 1) return null;
      rule.ends = { type: "after", count: +kv.COUNT };
    }
    if (kv["X-MINDWTR-STRATEGY"] != null) {
      const s = kv["X-MINDWTR-STRATEGY"];
      if (s === "FLUID") rule.strategy = "fluid";
      else if (s === "DEFER") rule.strategy = "defer";
      else if (s !== "STRICT") return null;
    }
    return rule;
  }

  /** Recur.toRRule: a rule as an RRULE string (the reverse of fromRRule, strategy as X-MINDWTR-STRATEGY); null for
   * hourly or missing rules. */
  function toRRule(rule) {
    rule = clean(rule);
    if (!rule) return null;
    const F = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" }[rule.freq];
    if (!F) return null;
    const parts = ["FREQ=" + F];
    const k = ivl(rule);
    if (k > 1) parts.push("INTERVAL=" + k);
    if (rule.freq === "week" && hasByDay(rule)) parts.push("BYDAY=" + sortMonFirst(rule.byDay).map((d) => RR_DAYS[d]).join(","));
    if (rule.freq === "month") {
      if (hasByMonthDay(rule)) {
        const ds = [...new Set(rule.byMonthDay)].sort((a, b) => (a === -1 ? 99 : a) - (b === -1 ? 99 : b));
        parts.push("BYMONTHDAY=" + ds.join(","));
      } else if (rule.nthWeekday) parts.push("BYDAY=" + rule.nthWeekday.n + RR_DAYS[rule.nthWeekday.wd]);
      else if (rule.lastWeekdayOfMonth) parts.push("BYDAY=MO,TU,WE,TH,FR", "BYSETPOS=-1");
    }
    const e = rule.ends;
    if (e && e.type === "after" && e.count >= 1) parts.push("COUNT=" + e.count);
    if (e && e.type === "on" && parse(e.date)) parts.push("UNTIL=" + e.date.slice(0, 10).replace(/-/g, ""));
    if (rule.strategy === "fluid") parts.push("X-MINDWTR-STRATEGY=FLUID");
    if (rule.strategy === "defer") parts.push("X-MINDWTR-STRATEGY=DEFER");
    return parts.join(";");
  }

  // ---------- simple phrases ----------
  const WD_NAMES = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
  /** The weekday number of a full name (or its plural) or an abbreviation in WD_NAMES; -1 when it is not one. */
  function wdFrom(word) {
    const w = word.toLowerCase().replace(/\.$/, "");
    for (let i = 0; i < 7; i++) if (DAY_LONG[i].toLowerCase() === w || DAY_LONG[i].toLowerCase() + "s" === w) return i;
    return w in WD_NAMES ? WD_NAMES[w] : -1;
  }
  const NTH = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, last: -1 };
  const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

  /** Recur.fromSimple: a rule from an English repeat phrase ("daily", "every other week", "every 3 months", "weekdays",
   * "every 15th", "every last weekday", "every second tuesday", "every mon and thu"; "after completion" makes it
   * fluid). Null when the phrase is not one of these. */
  function fromSimple(text) {
    if (typeof text !== "string") return null;
    let t = text.trim().toLowerCase().replace(/\s+/g, " ");
    let strategy = "strict";
    const ac = / ?(?:after|from) completion$/;
    if (ac.test(t)) { strategy = "fluid"; t = t.replace(ac, "").trim(); }
    const mk = (freq, interval, extra) => ({ freq, interval, ...(extra || {}), strategy, ends: { type: "never" } });
    const simple = { daily: "day", weekly: "week", monthly: "month", yearly: "year", annually: "year", hourly: "hour" };
    if (simple[t]) return mk(simple[t], 1);
    let m = /^every (?:(\d+|other|[a-z]+) )?(hour|day|week|month|year)s?$/.exec(t);
    if (m) {
      let n = 1;
      if (m[1] != null) {
        if (m[1] === "other") n = 2;
        else if (/^\d+$/.test(m[1])) n = +m[1];
        else if (NUMW[m[1]]) n = NUMW[m[1]];
        else return null;
      }
      if (n < 1) return null;
      return mk(m[2], n);
    }
    if (t === "every weekday" || t === "every weekdays" || t === "weekdays") return mk("week", 1, { byDay: [1, 2, 3, 4, 5] });
    if (t === "every weekend") return mk("week", 1, { byDay: [6, 0] });
    m = /^every (?:month on the |)(\d{1,2})(?:st|nd|rd|th)(?: of the month)?$/.exec(t);
    if (m && +m[1] >= 1 && +m[1] <= 31) return mk("month", 1, { byMonthDay: [+m[1]] });
    if (t === "every last day of the month" || t === "every month on the last day") return mk("month", 1, { byMonthDay: [-1] });
    if (t === "every last weekday" || t === "every last weekday of the month") return mk("month", 1, { lastWeekdayOfMonth: true });
    m = /^every (first|second|third|fourth|last|1st|2nd|3rd|4th) ([a-z]+)(?: of the month)?$/.exec(t);
    if (m) {
      const wd = wdFrom(m[2]);
      if (wd < 0) return null;
      return mk("month", 1, { nthWeekday: { n: NTH[m[1]], wd } });
    }
    m = /^every (.+)$/.exec(t);
    if (m) {
      const words = m[1].split(/(?:(?<!\s)\s+)?(?:,|\band\b|&)\s*|(?<!\s)\s+/).filter(Boolean);
      const wds = words.map(wdFrom);
      if (wds.length && wds.every((w) => w >= 0)) return mk("week", 1, { byDay: sortMonFirst(wds) });
    }
    return null;
  }

  // Layers "recur:occurrences" (CONTRACT.md section 5; none in Node)
  /** @type {typeof occurrences} */
  const occurrencesL = function () { const L = /** @type {any} */ (globalThis).Layers; return L ? L.run("recur:occurrences", occurrences, arguments, this) : occurrences.apply(this, arguments); };
  return { next, skip, occurrences: occurrencesL, describe, fromRRule, toRRule, fromSimple };
})();
if (typeof module !== "undefined") module.exports = Recur;
