/* Vendored from the Trellis app (js/core/parse-dates.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Quick-add parser and filter compiler, part 1 of 3, the date grammar and the helpers both parts use: date and time
 * phrases (English, Taskwarrior and the language words of js/core/parse-langs.js), repeat rules, formatting, the Super
 * Productivity short syntax, the parse context (makeCtx) and the few tables the quick-add parser and the filter compiler
 * share. Clean-room implementation from public user documentation only; the documented choices for ambiguous input are
 * in js/core/parse.js's header.
 * Globals: ParseCore (a frozen object of the names js/core/parse-quickadd.js and js/core/parse.js take from it). Node:
 * module.exports = ParseCore.
 * Loading: a classic script tag in index.html before js/core/parse-quickadd.js (also vendored by the server).
 * Tests: test/parse.test.js, test/parse-golden.test.js, test/calendar-display-dates.test.js, test/taskwarrior.test.js,
 * test/i18n-extra.test.js. */
const ParseCore = (() => {
  "use strict";


  /* ================= shared date helpers ================= */
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
  const dim = (y, m) => new Date(y, m + 1, 0).getDate();
  /** Date d plus n months, keeping the time and clamping the day to the target month's last day. */
  const addM = (d, n) => {
    const t = new Date(d.getFullYear(), d.getMonth() + n, 1, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
    t.setDate(Math.min(d.getDate(), dim(t.getFullYear(), t.getMonth())));
    return t;
  };
  const mkDate = (y, m, d) => (m < 0 || m > 11 || d < 1 || d > dim(y, m) ? null : new Date(y, m, d));
  /** A Date from a number (ms), a Date, or "YYYY-MM-DD[ T]HH:MM[:SS]"; null for anything else or an impossible date. */
  const toDate = v => {
    if (v == null || v === "") return null;
    if (typeof v === "number") return new Date(v);
    if (v instanceof Date) return v;
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(v).trim());
    if (!m) return null;
    const d = mkDate(+m[1], +m[2] - 1, +m[3]);
    if (!d) return null;
    if (m[4]) d.setHours(+m[4], +m[5], m[6] ? +m[6] : 0);
    return d;
  };
  const norm = s => String(s || "").toLowerCase().replace(/[\s_\-]+/g, "");
  const WD3 = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const WDF = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MON3 = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const MONF = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const wdi = w => WD3.indexOf(String(w).slice(0, 3).toLowerCase());
  const nextWd = (from, wd, strict) => { let diff = (wd - from.getDay() + 7) % 7; if (diff === 0 && strict) diff = 7; return addD(from, diff); };
  const startOfWeek = (d, ws) => addD(sod(d), -((d.getDay() - ws + 7) % 7));
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /**
   * Whole-string wildcard match without building a regular expression: `any` stands for any run of characters, `one` for
   * one character, case-insensitive. A user's pattern can't change its meaning, and it runs in O(pattern × text) time at
   * worst (a regex like ^.*a.*a.*a$ backtracks polynomially, a slow-filter denial of service on shared filters).
   * → {test(text)}, so it drops in where a RegExp was used.
   * @param {string} pat @param {string} any @param {string} [one]
   */
  const wildcard = (pat, any, one) => {
    const p = String(pat).toLowerCase();
    return { test(str) {
      const s = String(str).toLowerCase();
      let i = 0, j = 0, star = -1, mark = 0;
      while (j < s.length) {
        if (i < p.length && p[i] !== any && (p[i] === s[j] || (one && p[i] === one))) { i++; j++; }
        else if (i < p.length && p[i] === any) { star = i++; mark = j; }
        else if (star >= 0) { i = star + 1; j = ++mark; }
        else return false;
      }
      while (i < p.length && p[i] === any) i++;
      return i === p.length;
    } };
  };
  /** Levenshtein edit distance between a and b, ignoring case. */
  const lev = (a, b) => {
    a = a.toLowerCase(); b = b.toLowerCase();
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return dp[a.length][b.length];
  };
  /** The entry of list closest to word (Levenshtein), if within max(2, a third of the word's length); else null. Used
   * for "Did you mean …?". */
  const suggest = (word, list) => {
    let best = null, bd = 99;
    list.forEach(c => { const d = lev(word, c); if (d < bd) { bd = d; best = c; } });
    return bd <= Math.max(2, Math.floor(word.length / 3)) ? best : null;
  };

  /* ================= date grammar ================= */
  const WORDN = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, other: 2 };
  const toNum = s => (/^\d+$/.test(s) ? +s : WORDN[String(s).toLowerCase()]);
  const NUMW = "\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve";
  const WD_ANY = "sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?";
  const MON_SRC = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  const ORD = "(?:st|nd|rd|th)";
  const BOUND = "(?=$|[\\s,;:!?)\\]]|\\.(?:\\s|$))";
  const mon = s => MON3.indexOf(s.slice(0, 3).toLowerCase());
  /** Day d of month m this year, or next year when that is already past (a Feb 29 that does not exist goes to the next
   * leap year). */
  const rollYear = (m, d, C) => {
    const y = C.today.getFullYear();
    let t = mkDate(y, m, d);
    if (!t || t < C.today) t = mkDate(y + 1, m, d) || mkDate(y + 4 - (y % 4), m, d);
    return t;
  };
  /** A date phrase's value, or null for no date or one outside the years 1000-9999 (fuzzing: "in 390071992547409930 minutes" gave "NaN-NaN-NaN"). */
  const D = (date, time) => (date && date.getFullYear() >= 1000 && date.getFullYear() <= 9999 ? { date: sod(date), time: time || null } : null);
  /* Numeric a/b/yyyy dates (Taskwarrior bug 3). Order: Settings → Date format first ("mdy" month-first; "dmy" / "dmon"
     day-first), then the locale (opts.locale, the browser's language, settings.lang): month-first for the US-style
     regions below, day-first everywhere else. Ambiguity rule: the preferred order wins when both readings are valid
     dates; when only one is (11/19/2026, 19/11/2026), that one is used whatever the setting. */
  const MDY_REGION = /^en[-_](?:us|ph|pr|gu|as|um|vi|mp|fm|mh)\b/i;
  /** Whether a numeric date like 3/4 means month first: the date format setting decides (mdy / dmy), else the locale
   * (opts, browser, then settings.lang) of a month-first region. */
  const monthFirst = C => {
    const s = (C && C.settings) || {}, f = s.dateFormat;
    if (f === "mdy") return true;
    if (f === "dmy" || f === "dmon") return false;
    const nav = globalThis.navigator && globalThis.navigator.language;
    const loc = (C && C.opts && C.opts.locale) || nav || s.lang || "";
    return MDY_REGION.test(String(loc));
  };

  /* ================= Taskwarrior date vocabulary (Taskwarrior gap #4) =================
   * Named dates: now, today, sod, eod, tomorrow, yesterday, later / someday (9999-12-30, Taskwarrior's "wait forever"),
   * sow / eow (week from the weekStart setting), soww / eoww (Monday–Friday work week; on a Sunday the coming one),
   * som / eom, soq / eoq, soy / eoy, weekday and month names (the next one; a month means its 1st), the predictable holidays
   * easter, goodfriday, eastermonday, ascension, pentecost, midsommar, midsommarafton, juhannus (computed, next one),
   * ISO-8601 with Z or an offset (2013-03-14T22:30:00Z, moved to local time), the compact export form 20261118T170000Z,
   * durations from now (3wks, 1day, 9hrs, 2d, 30min, 1qtr, 2yrs, P1W, PT9H) and arithmetic on any of them (eom+2d,
   * fri-1d, now+9hrs, 2026-12-01-1w; "due-3d" when a base due date is given). Start-of / end-of words are date-only:
   * a date without a time already means "by the end of that day".
   * In free quick-add text only the unambiguous forms count on their own (the so / eo words, yesterday, ISO and compact
   * dates, arithmetic); now, later, someday, durations, month and holiday names need "due" / "by" / "on" before them
   * ("Print 3d model" keeps its title). Whole values — date fields, filters, QuickAdd.parseDate — read all of them. */
  const TW_UNITS = [[/^(?:s|secs?|seconds?)$/, "s"], [/^(?:min|mins|minutes?)$/, "min"], [/^(?:h|hrs?|hours?)$/, "h"], [/^(?:d|da|days?)$/, "d"], [/^(?:w|wks?|weeks?)$/, "w"],
    [/^fortnights?$/, "f"], [/^(?:mo|mos|mths?|months?)$/, "mo"], [/^(?:q|qtrs?|quarters?)$/, "q"], [/^(?:y|yrs?|years?)$/, "y"]];
  const twUnit = u => { u = String(u).toLowerCase(); for (const [re, k] of TW_UNITS) if (re.test(u)) return k; return null; };
  /** Taskwarrior date arithmetic: value v {d, timed} plus n units k (s, min, h make it timed; d, w, f(ortnight), mo, q,
   * else years). */
  const twAdd = (v, n, k) => {
    if (k === "s" || k === "min" || k === "h") return { d: new Date(v.d.getTime() + n * (k === "s" ? 1000 : k === "min" ? 60000 : 3600000)), timed: true };
    const d = k === "d" ? addD(v.d, n) : k === "w" ? addD(v.d, 7 * n) : k === "f" ? addD(v.d, 14 * n) : k === "mo" ? addM(v.d, n) : k === "q" ? addM(v.d, 3 * n) : addM(v.d, 12 * n);
    return { d, timed: v.timed };
  };
  /** "3wks" / "1day" / "P1W" / "PT1H30M" → [[n, unit], …] or null. */
  const twDur = s => {
    s = String(s || "").trim();
    if (/^P/i.test(s)) {
      const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(s);
      if (!m || /T$/i.test(s) || s.length < 3) return null;
      const out = []; [["y", 1], ["mo", 2], ["w", 3], ["d", 4], ["h", 5], ["min", 6], ["s", 7]].forEach(([k, i]) => { if (m[i]) out.push([+m[i], k]); });
      return out.length ? out : null;
    }
    const m = /^(\d+)\s*([a-z]+)$/i.exec(s); if (!m) return null;
    const k = twUnit(m[2]); return k ? [[+m[1], k]] : null;
  };
  /** Easter Sunday of year y (Gregorian). */
  const easterOf = y => { // anonymous Gregorian algorithm (a public calendar rule; js/calendar/holiday-repeats.js uses the same one for holidays)
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  };
  const TW_HOLI = { easter: 0, goodfriday: -2, eastermonday: 1, ascension: 39, pentecost: 49 };
  /** Midsummer Day (the Saturday from June 20 to 26), or with eve its Friday from June 19; June 20 as a fallback. */
  const midsummer = (y, eve) => { for (let day = eve ? 19 : 20; day < 27; day++) { const d = new Date(y, 5, day); if (d.getDay() === (eve ? 5 : 6)) return d; } return new Date(y, 5, 20); };
  const nextOcc = (C, f) => { const y = C.today.getFullYear(); const d = f(y); return d < C.today ? f(y + 1) : d; };
  const TW_SAFE = /^(?:sow|soww|som|soq|soy|eow|eoww|eom|eoq|eoy|eod|sod|yesterday)$/i;
  const WD_RE = new RegExp(`^(?:${WD_ANY})$`, "i"), MON_RE = new RegExp(`^(?:${MON_SRC})$`, "i");
  /** One Taskwarrior base value → {d: Date, timed} or null. */
  function twBase(raw, C) {
    const s = String(raw), w = s.toLowerCase(), T = C.today, wd = T.getDay();
    const v = (d, timed) => (d ? { d, timed: !!timed } : null);
    const workMon = () => (wd === 0 ? addD(T, 1) : addD(T, 1 - wd));
    switch (w) {
      case "now": return v(new Date(C.now.getTime()), true);
      case "today": case "sod": case "eod": return v(T);
      case "tomorrow": return v(addD(T, 1));
      case "yesterday": return v(addD(T, -1));
      case "later": case "someday": return v(new Date(9999, 11, 30));
      case "sow": return v(startOfWeek(T, C.ws));
      case "eow": return v(addD(startOfWeek(T, C.ws), 6));
      case "soww": return v(workMon());
      case "eoww": return v(addD(workMon(), 4));
      case "som": return v(new Date(T.getFullYear(), T.getMonth(), 1));
      case "eom": return v(new Date(T.getFullYear(), T.getMonth() + 1, 0));
      case "soq": return v(new Date(T.getFullYear(), T.getMonth() - (T.getMonth() % 3), 1));
      case "eoq": return v(new Date(T.getFullYear(), T.getMonth() - (T.getMonth() % 3) + 3, 0));
      case "soy": return v(new Date(T.getFullYear(), 0, 1));
      case "eoy": return v(new Date(T.getFullYear(), 11, 31));
      case "due": { const b = C.opts && C.opts.baseDue; const d = b && toDate(b); return d ? v(d, String(b).length > 10) : null; }
      default:
    }
    if (TW_HOLI[w] != null) return v(nextOcc(C, y => addD(easterOf(y), TW_HOLI[w])));
    if (w === "midsommar" || w === "juhannus") return v(nextOcc(C, y => midsummer(y, false)));
    if (w === "midsommarafton") return v(nextOcc(C, y => midsummer(y, true)));
    if (WD_RE.test(w)) return v(nextWd(T, wdi(w), true));
    if (MON_RE.test(w)) { const mi = mon(w); const d = new Date(T.getFullYear(), mi, 1); return v(d <= T ? new Date(T.getFullYear() + 1, mi, 1) : d); }
    let m;
    if ((m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/i.exec(s))) { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])); return isFinite(d.getTime()) ? v(d, true) : null; }
    if ((m = /^(\d{4}-\d{2}-\d{2})[Tt](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)([Zz]|[+-]\d{2}:?\d{2})$/.exec(s))) {
      const off = m[3].toUpperCase() === "Z" ? "Z" : m[3].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
      const ms = Date.parse(`${m[1]}T${m[2]}${off}`); return isFinite(ms) ? v(new Date(ms), true) : null;
    }
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) return v(mkDate(+m[1], +m[2] - 1, +m[3]));
    if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) return v(mkDate(+m[1], +m[2] - 1, +m[3]));
    return null;
  }
  /** A whole Taskwarrior date expression → {d, timed, safe} or null (safe: fine in free quick-add text without "due"). */
  function twEval(raw, C) {
    const s = String(raw || "").trim(); if (!s || s.length > 48) return null;
    const b = twBase(s, C);
    if (b) return Object.assign(b, { safe: TW_SAFE.test(s) || /\d[Tt]\d/.test(s) });
    const dur = twDur(s);
    if (dur) { let v = { d: dur.some(([, k]) => k === "s" || k === "min" || k === "h") ? new Date(C.now.getTime()) : new Date(C.today.getTime()), timed: false }; dur.forEach(([n, k]) => { v = twAdd(v, n, k); }); return Object.assign(v, { safe: false }); }
    // base followed by one or more ±durations (longest base first, so ISO dates keep their dashes)
    for (let i = s.length - 1; i > 0; i--) {
      if (s[i] !== "+" && s[i] !== "-") continue;
      const rest = s.slice(i); const parts = []; const re = /([+-])(\d+[a-z]+|P[0-9a-z]+)/giy; let m, pos = 0;
      while (pos < rest.length) { re.lastIndex = pos; m = re.exec(rest); if (!m) break; const d = twDur(m[2]); if (!d) break; parts.push([m[1] === "-" ? -1 : 1, d]); pos = re.lastIndex; }
      if (pos !== rest.length || !parts.length) continue;
      const base = twBase(s.slice(0, i), C); if (!base) continue;
      let v = base; parts.forEach(([sg, d]) => d.forEach(([n, k]) => { v = twAdd(v, sg * n, k); }));
      return Object.assign(v, { safe: true });
    }
    return null;
  }
  /** Date value for filters and fields: "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM", or null (also past the years D allows: "99999999d" gave NaN-NaN-NaN). */
  const twValue = (raw, C) => { const r = twEval(raw, C); return r && D(r.d) ? ymd(r.d) + (r.timed ? "T" + hm(r.d) : "") : null; };

  const DATE_PATS = [
    // Taskwarrior expressions (see above): one token; the existing patterns below still win on ties and longer matches
    { src: "([A-Za-z0-9](?:[A-Za-z0-9:+.\\-]*[A-Za-z0-9])?)", fn: (g, p, C) => { const r = twEval(g[0], C); if (!r || !(r.safe || p || (C.opts && C.opts.whole))) return null; return D(r.d, r.timed ? hm(r.d) : null); } },
    { src: "today|tod", fn: (g, p, C) => D(C.today) },
    { src: "tonight", fn: (g, p, C) => D(C.today, "20:00") }, // chosen default: tonight = 20:00
    { src: "tomorrow|tmrw|tmr", fn: (g, p, C) => D(addD(C.today, 1)) },
    { src: "next\\s+week", fn: (g, p, C) => D(nextWd(C.today, C.ws, true)) },
    { src: "this\\s+weekend", fn: (g, p, C) => D(nextWd(C.today, 6, false)) },
    { src: "later\\s+this\\s+week", fn: (g, p, C) => { const fri = nextWd(C.today, 5, false), d = addD(C.today, 2); return D(d < fri ? d : fri); } },
    { src: "next\\s+month", fn: (g, p, C) => D(new Date(C.today.getFullYear(), C.today.getMonth() + 1, 1)) },
    { src: "end\\s+of\\s+(?:the\\s+)?month", fn: (g, p, C) => D(new Date(C.today.getFullYear(), C.today.getMonth() + 1, 0)) },
    {
      src: `in\\s+(${NUMW})\\s+(minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)`,
      fn: (g, p, C) => {
        const n = toNum(g[0]); if (n == null) return null;
        const u = g[1].toLowerCase();
        if (/^min/.test(u)) { const t = new Date(C.now.getTime() + n * 60000); return D(t, hm(t)); }
        if (/^(hour|hr)/.test(u)) { const t = new Date(C.now.getTime() + n * 3600000); return D(t, hm(t)); }
        if (/^day/.test(u)) return D(addD(C.today, n));
        if (/^week/.test(u)) return D(addD(C.today, 7 * n));
        if (/^month/.test(u)) return D(addM(C.today, n));
        return D(addM(C.today, 12 * n));
      },
    },
    {
      src: `(?:(next|this)\\s+)?(${WD_ANY})`,
      fn: (g, p, C) => {
        // avoid "sun cream". Todoist style reads them like Todoist does when they end the text or a time follows
        // ("Dentist wed at 3pm", "Call mum sun"), but not when another word follows ("sun cream", "sat nav").
        if (/^(mon|wed|sat|sun)$/i.test(g[1]) && !g[0] && !p && !(C && C.opts && C.opts.mode === "todoist" && C.after != null && /^\s*(?:$|at\s|\d{1,2}(?::\d{2})?\s?(?:am|pm|a\.m\.|p\.m\.)(?![a-z])|\d{1,2}:\d{2}|noon|midday|tonight)/i.test(C.after))) return null;
        return D(nextWd(C.today, wdi(g[1]), true));
      },
    },
    { src: "(\\d{4})-(\\d{2})-(\\d{2})(?:T(\\d{2}):(\\d{2}))?", fn: g => { const d = mkDate(+g[0], +g[1] - 1, +g[2]); return d && D(d, g[3] && +g[3] < 24 && +g[4] < 60 ? `${g[3]}:${g[4]}` : null); } },
    { src: "(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})?", fn: (g, p, C) => D(g[2] ? mkDate(+g[2], +g[1] - 1, +g[0]) : rollYear(+g[1] - 1, +g[0], C)) },
    { src: "(\\d{1,2})/(\\d{1,2})/(\\d{4})", fn: (g, p, C) => { const a = +g[0], b = +g[1], y = +g[2]; const md = mkDate(y, a - 1, b), dm = mkDate(y, b - 1, a); return D(monthFirst(C) ? md || dm : dm || md); } },
    { src: `(${MON_SRC})\\.?\\s+(\\d{1,2})${ORD}?(?:,?\\s+(\\d{4}))?`, fn: (g, p, C) => D(g[2] ? mkDate(+g[2], mon(g[0]), +g[1]) : rollYear(mon(g[0]), +g[1], C)) },
    { src: `(\\d{1,2})${ORD}?\\s+(?:of\\s+)?(${MON_SRC})\\.?(?:,?\\s+(\\d{4}))?`, fn: (g, p, C) => D(g[2] ? mkDate(+g[2], mon(g[1]), +g[0]) : rollYear(mon(g[1]), +g[0], C)) },
    {
      src: `(?:the\\s+)?(\\d{1,2})${ORD}`,
      fn: (g, p, C) => {
        const day = +g[0]; if (day < 1 || day > 31) return null;
        for (let i = 0; i < 13; i++) {
          const b = new Date(C.today.getFullYear(), C.today.getMonth() + i, 1);
          const t = mkDate(b.getFullYear(), b.getMonth(), day);
          if (t && t >= C.today) return D(t);
        }
        return null;
      },
    },
  ];
  const TIME_PATS = [
    {
      src: "(\\d{1,2})(?::([0-5]\\d))?\\s?(am|pm|a\\.m\\.|p\\.m\\.)",
      fn: g => { let h = +g[0]; if (h < 1 || h > 12) return null; h %= 12; if (/^p/i.test(g[2])) h += 12; return `${pad(h)}:${g[1] || "00"}`; },
    },
    { src: "([01]?\\d|2[0-3]):([0-5]\\d)", fn: g => `${pad(+g[0])}:${g[1]}` },
    { src: "noon|midday", fn: () => "12:00" },
  ];
  const DATE_PREFIX = "due|on|by";
  const TIME_PREFIX = "at";
  /** Give each date / time pattern a start regex (at the start of the text, with an optional prefix word) and an end
   * regex (at the end, an optional trailing punctuation mark). */
  const compile = (pats, prefix) => pats.forEach(p => {
    p.start = new RegExp(`^(?:(${prefix})\\s+)?(?:${p.src})${BOUND}`, "i");
    p.end = new RegExp(`(?:^|\\s)((?:(?:${prefix})\\s+)?(?:${p.src}))[.,;!?]?$`, "i");
  });
  compile(DATE_PATS, DATE_PREFIX);
  compile(TIME_PATS, TIME_PREFIX);

  /* ================= localized date words (UI languages, js/i18n/languages.js) =================
   * English always works. When opts.lang (or opts.locale / settings.lang) is one of these, that language's
   * words are read as well: today, tomorrow, the day after tomorrow, tonight (20:00), next week (next weekStart day),
   * next month (the 1st), this weekend (coming Saturday), end of month, weekday names (next such day strictly after
   * today, optionally with "next"), and "in N days/weeks/months". Same meanings as the English words above. */
  /* Filled by js/core/parse-langs.js through QuickAdd.addLangs (the words moved out of start-up); until then locKey finds
   * no language and only the English words above are read. */
  const LOC_WORDS = {};
  const locKey = l => { l = String(l || "").toLowerCase(); if (/^zh[-_](?:hant|tw|hk|mo)\b/.test(l)) return "zht"; l = l.slice(0, 2); return LOC_WORDS[l] ? l : null; };
  const LOC_PATS = {};
  /** The date patterns for language l (cached): the English DATE_PATS plus that language's words from LOC_WORDS (today,
   * tomorrow, tonight, weekdays, in N days / weeks / months, native digits and number words; CJK without word gaps). */
  const locPats = l => {
    if (LOC_PATS[l]) return LOC_PATS[l];
    // SP: the gap between words (CJK writes none); SFX: optional trailing particle (까지, までに, Turkish -e/-ya).
    const W = LOC_WORDS[l], SP = W.cjk ? "\\s*" : "\\s+", P = W.prefix ? `(?:(?:${W.prefix})${SP})?` : "", SFX = W.suffix ? `(?:${W.suffix})?` : "";
    const numKeys = Object.keys(W.nums || {});
    const NUM = `[0-9\\u0660-\\u0669\\u06f0-\\u06f9\\u0966-\\u096f\\uff10-\\uff19]+${numKeys.length ? "|" + numKeys.join("|") : ""}`;
    const digit = c => { const n = c.charCodeAt(0); return n >= 0xff10 ? n - 0xff10 : n >= 0x966 ? n - 0x966 : n >= 0x6f0 ? n - 0x6f0 : n >= 0x660 ? n - 0x660 : n - 48; };
    const toN = s => { if (/^[0-9٠-٩۰-۹०-९０-９]+$/.test(s)) return +s.replace(/./g, digit); const k = numKeys.find(x => new RegExp(`^(?:${x})$`, "i").test(s)); return k ? W.nums[k] : null; };
    const unitOf = u => (new RegExp(`^(?:${W.units.day})$`, "i").test(u) ? "day" : new RegExp(`^(?:${W.units.week})$`, "i").test(u) ? "week" : "month");
    const step = (C, unit, n) => D(unit === "day" ? addD(C.today, n) : unit === "week" ? addD(C.today, 7 * n) : addM(C.today, n));
    const wdIdx = s => W.wd.findIndex(x => new RegExp(`^(?:${x})$`, "i").test(s));
    const WDALL = W.wd.join("|");
    const pats = [
      { src: P + `(?:${W.tonight})`, fn: (g, p, C) => D(C.today, "20:00") },
      { src: P + `(?:${W.today})`, fn: (g, p, C) => D(C.today) },
      { src: P + `(?:${W.dayAfter})`, fn: (g, p, C) => D(addD(C.today, 2)) },
      { src: P + `(?:${W.tomorrow})`, fn: (g, p, C) => D(addD(C.today, 1)) },
      { src: `(?:${W.nextWeek})`, fn: (g, p, C) => D(nextWd(C.today, C.ws, true)) },
      { src: `(?:${W.nextMonth})`, fn: (g, p, C) => D(new Date(C.today.getFullYear(), C.today.getMonth() + 1, 1)) },
      { src: `(?:${W.weekend})`, fn: (g, p, C) => D(nextWd(C.today, 6, false)) },
      { src: `(?:${W.endMonth})`, fn: (g, p, C) => D(new Date(C.today.getFullYear(), C.today.getMonth() + 1, 0)) },
      W.inPre ? { src: `(?:${W.inPre})${SP}(${NUM})${SP}(${W.units.day}|${W.units.week}|${W.units.month})`, fn: (g, p, C) => { const n = toN(g[0]); return n == null ? null : step(C, unitOf(g[1]), n); } } : null,
      // "3日後", "3 gün sonra", "3일 후", "۳ روز دیگر": the number and unit come before the word for "later"
      W.inPost ? { src: `(${NUM})\\s*(${W.units.day}|${W.units.week}|${W.units.month})\\s*(?:${W.inPost})`, fn: (g, p, C) => { const n = toN(g[0]); return n == null ? null : step(C, unitOf(g[1]), n); } } : null,
      // "来週の金曜日", "下周五", "다음 주 금요일": that weekday in next week (weeks start on the weekStart setting)
      W.nextWeekPre ? { src: P + `(?:${W.nextWeekPre})${SP}(${WDALL})`, fn: (g, p, C) => { const i = wdIdx(g[0]); if (i < 0) return null; const st = nextWd(C.today, C.ws, true); return D(addD(st, (i - C.ws + 7) % 7)); } } : null,
      { src: P + (W.nextPre ? `(?:(?:${W.nextPre})${SP})?` : "") + `(${WDALL})` + (W.nextPost ? `(?:${SP}(?:${W.nextPost}))?` : ""), fn: (g, p, C) => { const i = wdIdx(g[0]); return i < 0 ? null : D(nextWd(C.today, i, true)); } },
    ].filter(Boolean);
    if (SFX) pats.forEach(p => { p.src += SFX; });
    if (W.dual) pats.push({ src: `(?:${W.inPre})\\s+(${W.dual.day}|${W.dual.week}|${W.dual.month})`, fn: (g, p, C) => step(C, new RegExp(`^(?:${W.dual.day})$`).test(g[0]) ? "day" : new RegExp(`^(?:${W.dual.week})$`).test(g[0]) ? "week" : "month", 2) });
    if (W.cjk) pats.forEach(p => { // no word boundaries: "牛乳を買う明日", "明日までに提出"
      p.start = new RegExp(`^(?:(${DATE_PREFIX})\\s+)?(?:${p.src})`, "i");
      p.end = new RegExp(`((?:(?:${DATE_PREFIX})\\s+)?(?:${p.src}))[.,;!?。、！？]?$`, "i");
    });
    else compile(pats, DATE_PREFIX);
    return (LOC_PATS[l] = DATE_PATS.concat(pats));
  };
  const DPof = C => (C && C.DP) || DATE_PATS;
  /* ================= localized time phrases (Todoist 146) =================
   * With a UI language, "um 15 Uhr", "à 15h30", "a las 15:00", "om 15 uur", "alle 15", "às 15h", "15時", "下午3点", "오후 3시",
   * "в 15:00", "klo 15"… set the time, and the whole phrase leaves the title. English times ("3pm", "15:00", "at 9") always work.
   *   pre:  words before the hour that only ever introduce a time ("um", "klo", "saat")
   *   weak: words before the hour that also mean other things ("à", "v", "в"): then minutes or the unit word are required
   *   unit: the word after the hour ("Uhr", "uur", "h", "時", "点", "시"); minutes may follow it ("15h30", "3点半", "15 giờ 30")
   *   pm / am: day-period words after (or, with periodFirst, before) the hour; pm adds 12 to hours 1–11
   *   half: "half past" after the unit ("半", "반") */
  /* The words of each language: js/core/parse-langs.js (lazy in the browser, required in Node) fills it through
   * QuickAdd.addLangs; until then only English is read. */
  const TIME_WORDS = {};
  const LOC_TPATS = {};
  /** The time patterns for language l (cached): TIME_PATS plus the localized time phrases from TIME_WORDS ("um 15 Uhr",
   * "à 15h30", "下午3点" …); just TIME_PATS for a language without them. */
  const locTimePats = l => {
    if (LOC_TPATS[l]) return LOC_TPATS[l];
    const W = TIME_WORDS[l]; if (!W) return (LOC_TPATS[l] = TIME_PATS);
    const SP = W.cjk ? "\\s*" : "\\s+", OS = "\\s*";
    const DIG = "[0-9\\u0660-\\u0669\\u06f0-\\u06f9\\u0966-\\u096f\\uff10-\\uff19]";
    const num = c => String(c).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0).replace(/[०-९]/g, d => d.charCodeAt(0) - 0x966).replace(/[０-９]/g, d => d.charCodeAt(0) - 0xff10);
    const H = `(?<h>${DIG}{1,2})`, MM = `(?:[:.h](?<m>${DIG}{2}))`;
    const UNIT = W.unit ? `(?:${W.unit})` : null;
    const AFTER = W.min ? `(?:${OS}(?<m2>${DIG}{1,2})${OS}(?:${W.min})|${OS}(?<half>${W.half}))?` : W.half ? `(?:${OS}(?<half>${W.half}))?` : `(?:${OS}(?<m2>${DIG}{2})(?![0-9]))?`;
    const PA = W.pm || W.am ? `(?:${OS}(?<pa>${[W.pm, W.am].filter(Boolean).join("|")}))?` : "";
    const PP = W.periodFirst && (W.pmPre || W.amPre || W.pm || W.am) ? `(?:(?<pp>${[W.pmPre || W.pm, W.amPre || W.am].filter(Boolean).join("|")})${OS})?` : "";
    const isPm = p => !!p && new RegExp(`^(?:${W.pmPre || W.pm || "(?!)"}|${W.pm || "(?!)"})$`, "i").test(p);
    const isAm = p => !!p && new RegExp(`^(?:${W.amPre || "(?!)"}|${W.am || "(?!)"})$`, "i").test(p);
    const mk = x => {
      if (!x) return null;
      let h = +num(x.h); const m = x.half ? 30 : x.m != null ? +num(x.m) : x.m2 != null ? +num(x.m2) : 0;
      if (!(h >= 0 && h <= 24) || !(m >= 0 && m <= 59)) return null;
      const per = x.pp || x.pa;
      if (per && isPm(per) && !isAm(per) && h >= 1 && h < 12) h += 12;
      if (per && isAm(per) && h === 12) h = 0;
      if (h === 24) h = 0;
      return `${pad(h)}:${pad(m)}`;
    };
    const inner = [];
    // 1. a word that only introduces a time + hour[:mm] [unit [mm]] [period]  "um 15 Uhr", "klo 15.30", "a las 3 de la tarde"
    if (W.pre) inner.push(`(?:${W.pre})${OS}${PP}${H}${MM}?${UNIT ? `(?:${OS}${UNIT}${AFTER})?` : ""}${PA}`);
    // 2. an ambiguous word + hour + minutes or unit                            "à 15h", "à 15:30", "v 15:00", "в 15 ч"
    if (W.weak) inner.push(`(?:${W.weak})${SP}${H}(?:${MM}${UNIT ? `(?:${OS}${UNIT})?` : ""}|${OS}${UNIT || "(?!)"}${AFTER})${PA}`);
    // 2b. an ambiguous word + hour[:mm] + a period word                     "la 3 seara", "в 3 следобед"
    if (W.weak && (W.pm || W.am)) inner.push(`(?:${W.weak})${SP}${H}${MM}?${OS}(?<pa>${[W.pm, W.am].filter(Boolean).join("|")})`);
    // 3. [period] hour[:mm] + unit [minutes | half] [period]                  "15 Uhr", "15h30", "下午3点半", "오후 3시 30분", "3 बजे"
    if (UNIT) inner.push(`${PP}${H}${MM}?${OS}${UNIT}${AFTER}${PA}`);
    const pats = inner.map(src => { const re = new RegExp(`^(?:${src})$`, "i"); return { src: `(${src})`, fn: g => { const x = re.exec(g[0]); return x ? mk(x.groups) : null; } }; });
    if (W.cjk) pats.forEach(p => {
      p.start = new RegExp(`^(?:(${TIME_PREFIX})\\s+)?(?:${p.src})`, "i");
      p.end = new RegExp(`((?:(?:${TIME_PREFIX})\\s+)?(?:${p.src}))[.,;!?。、！？]?$`, "i");
    });
    else compile(pats, TIME_PREFIX);
    return (LOC_TPATS[l] = TIME_PATS.concat(pats));
  };
  const TPof = C => (C && C.TP) || TIME_PATS;

  // Longest pattern match anchored at the start of s.
  const matchStart = (pats, s, C) => {
    let best = null;
    for (const p of pats) {
      const m = p.start.exec(s);
      if (!m) continue;
      if (C) C.after = s.slice(m[0].length); // text after the phrase (Todoist bare weekdays)
      const val = p.fn(m.slice(2), m[1], C);
      if (val && (!best || m[0].length > best.len)) best = { len: m[0].length, val };
    }
    return best;
  };
  // Longest pattern match anchored at the end of s; returns start index of the phrase.
  const matchEnd = (pats, s, C) => {
    let best = null;
    for (const p of pats) {
      const m = p.end.exec(s);
      if (!m) continue;
      const m2 = p.start.exec(m[1]);
      if (!m2) continue;
      if (C) C.after = "";
      const val = p.fn(m2.slice(2), m2[1], C);
      if (val && (!best || m[1].length > best.len)) best = { len: m[1].length, val, start: m.index + m[0].indexOf(m[1]) };
    }
    return best;
  };

  // Full date phrase (whole string): "<date>", "<date> [at] <time>", "[at] <time> [on] <date>", "<time>".
  const parseDatePhrase = (s, C) => {
    s = String(s || "").trim();
    if (!s) return null;
    const d = matchStart(DPof(C), s, C);
    if (d) {
      const rest = s.slice(d.len).trim();
      if (!rest) return d.val;
      const t = matchStart(TPof(C), rest, C);
      if (t && !rest.slice(t.len).trim() && !d.val.time) return { date: d.val.date, time: t.val };
    }
    const t = matchStart(TPof(C), s, C);
    if (t) {
      const rest = s.slice(t.len).trim();
      if (!rest) return { date: null, time: t.val };
      const d2 = matchStart(DPof(C), rest, C);
      if (d2 && !rest.slice(d2.len).trim()) return { date: d2.val.date, time: t.val };
    }
    return null;
  };
  // A time with no date: today if still ahead, else tomorrow.
  const resolveTimeOnly = (time, C) => (time > hm(C.now) ? C.today : addD(C.today, 1));

  /* ================= recurrence ================= */
  const WDL = `(?:${WD_ANY})s?(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*)(?:${WD_ANY})s?)*`;
  const OF_MONTH = "(?:\\s+of\\s+(?:the|each|every)\\s+month)?";
  const REP_SRC =
    `(?:daily|weekly|monthly|yearly|annually|annual|hourly|bi-?weekly|fortnightly|fortnight|quarterly|semi-?annual(?:ly)?|bi-?annual(?:ly)?|bi-?yearly|weekdays|every!?\\s+(?:` +
    `(?:the\\s+)?(?:first|second|third|fourth|last|1st|2nd|3rd|4th)\\s+(?:${WD_ANY}|weekday|day)${OF_MONTH}` +
    `|(?:the\\s+)?\\d{1,2}${ORD}(?:\\s+day)?${OF_MONTH}` +
    `|(?:weekday|workday)s?|weekends?` +
    `|(?:(?:${NUMW}|other)\\s+)?(?:hours?|hrs?|days?|weeks?|fortnights?|months?|quarters?|years?)(?:\\s+(?:on\\s+)?${WDL})?` +
    `|${WDL}))(?:\\s+(?:after|from)\\s+(?:the\\s+)?(?:completion(?:\\s+date)?|completed|done))?`;
  const TW_BARE_REP = /^(?:annual|hourly|bi-?weekly|fortnightly|fortnight|quarterly|semi-?annual(?:ly)?|bi-?annual(?:ly)?|bi-?yearly|weekdays)$/i;
  const REP_START = new RegExp(`^(?:${REP_SRC})${BOUND}`, "i");
  const REP_END = new RegExp(`(?:^|\\s)(${REP_SRC})$`, "i");
  /** A list of weekday names ("mon, wed and fri", plurals allowed) as sorted unique day numbers; null when any part is
   * not a weekday. */
  const parseWdl = s => {
    const parts = s.split(/(?:(?<!\s)\s+)?(?:,|&|\band\b)\s*/i).filter(Boolean);
    const out = [];
    for (const p of parts) { const i = wdi(p.replace(/s$/i, "")); if (i < 0) return null; if (!out.includes(i)) out.push(i); }
    return out.length ? out.sort((a, b) => a - b) : null;
  };
  const NTH = { first: 1, second: 2, third: 3, fourth: 4, last: -1, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4 };
  const UNIT = { hour: "hour", hr: "hour", day: "day", week: "week", month: "month", year: "year" };
  /** This file's own repeat phrase parser ("daily", "biweekly", "weekdays", "every 2 weeks on mon, thu", "every
   * tuesday" …; "after/from …" makes it fluid). Returns a recurrence rule or null. */
  function fallbackRule(phrase) {
    let p = phrase.toLowerCase().replace(/\s+/g, " ").trim();
    let strategy = "strict";
    const ac = p.match(/ (?:after|from) .*$/);
    if (ac) { strategy = "fluid"; p = p.slice(0, ac.index); }
    const R = (freq, interval, extra) => Object.assign({ freq, interval: interval || 1 }, extra || {}, { strategy, ends: { type: "never" } });
    const simple = { daily: "day", weekly: "week", monthly: "month", yearly: "year", annually: "year", annual: "year", hourly: "hour" };
    if (simple[p]) return R(simple[p]);
    // Taskwarrior frequency words (task(1) "Frequencies"): biannual / biyearly mean every two years, as Taskwarrior documents
    const tw = { biweekly: ["week", 2], "bi-weekly": ["week", 2], fortnight: ["week", 2], fortnightly: ["week", 2], quarterly: ["month", 3], semiannual: ["month", 6], semiannually: ["month", 6], "semi-annual": ["month", 6], "semi-annually": ["month", 6],
      biannual: ["year", 2], biannually: ["year", 2], "bi-annual": ["year", 2], "bi-annually": ["year", 2], biyearly: ["year", 2], "bi-yearly": ["year", 2] };
    if (tw[p]) return R(tw[p][0], tw[p][1]);
    if (p === "weekdays") return R("week", 1, { byDay: [1, 2, 3, 4, 5] });
    let m;
    if ((m = p.match(/^every (?:the )?(first|second|third|fourth|last|1st|2nd|3rd|4th) (\w+)/))) {
      const n = NTH[m[1]], w = m[2];
      if (w === "day") return R("month", 1, { byMonthDay: [n] });
      if (w === "weekday") return n === -1 ? R("month", 1, { lastWeekdayOfMonth: true }) : null;
      return R("month", 1, { nthWeekday: { n, wd: wdi(w) } });
    }
    if ((m = p.match(/^every (?:the )?(\d{1,2})(?:st|nd|rd|th)/))) return +m[1] >= 1 && +m[1] <= 31 ? R("month", 1, { byMonthDay: [+m[1]] }) : null;
    if (/^every (weekday|workday)s?$/.test(p)) return R("week", 1, { byDay: [1, 2, 3, 4, 5] });
    if (/^every weekends?$/.test(p)) return R("week", 1, { byDay: [0, 6] });
    if ((m = p.match(/^every (?:(\S+) )?(hours?|hrs?|days?|weeks?|fortnights?|months?|quarters?|years?)(?: (?:on )?(.+))?$/))) {
      let n = m[1] ? toNum(m[1]) : 1;
      if (!n) return null;
      let freq = UNIT[m[2].replace(/s$/, "")];
      if (/^fortnight/.test(m[2])) { freq = "week"; n *= 2; } else if (/^quarter/.test(m[2])) { freq = "month"; n *= 3; }
      const extra = {};
      if (m[3]) { const days = parseWdl(m[3]); if (!days || freq !== "week") return null; extra.byDay = days; }
      return R(freq, n, extra);
    }
    if ((m = p.match(/^every (.+)$/))) { const days = parseWdl(m[1]); if (days) return R("week", 1, { byDay: days }); }
    return null;
  }
  /** A recurrence rule from a repeat phrase: Recur.fromSimple when it is loaded (its weekly rule gets fallbackRule's
   * weekdays when it lacks them), else fallbackRule. A Todoist "every!" repeats from completion (fluid). */
  function ruleFromPhrase(phrase) {
    // Todoist "every!" = repeat from the completion date (fluid).
    const bang = /^every!/i.test(String(phrase).trim());
    if (bang) { const r0 = ruleFromPhrase(String(phrase).trim().replace(/^every!/i, "every")); return r0 && Object.assign({}, r0, { strategy: "fluid" }); }
    const mine = fallbackRule(phrase);
    let rule = null;
    if (typeof Recur !== "undefined" && Recur && typeof Recur.fromSimple === "function") {
      try { rule = Recur.fromSimple(phrase.replace(/\s+/g, " ").trim().toLowerCase()); } catch (e) { rule = null; }
    }
    if (!rule) return mine;
    if (mine && mine.byDay && !rule.byDay && rule.freq === "week") rule = Object.assign({}, rule, { byDay: mine.byDay });
    return rule;
  }
  const ordSfx = n => (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  /** A rule as text: Recur.describe when loaded, else this file's English (Every weekday, Every 2 weeks on Mon, Monthly
   * on the 15th …). */
  function describeRule(r) {
    if (typeof Recur !== "undefined" && Recur && typeof Recur.describe === "function") {
      try { const s = Recur.describe(r); if (s) return s; } catch (e) { /* fall through */ }
    }
    const n = r.interval || 1, wdS = d => WDF[d].slice(0, 3);
    let s;
    if (r.freq === "week" && r.byDay && r.byDay.join() === "1,2,3,4,5" && n === 1) s = "Every weekday";
    else if (r.freq === "week" && r.byDay) s = (n > 1 ? `Every ${n} weeks on ` : "Every ") + r.byDay.map(wdS).join(", ");
    else if (r.freq === "month" && r.nthWeekday) s = `Every ${r.nthWeekday.n === -1 ? "last" : r.nthWeekday.n + ordSfx(r.nthWeekday.n)} ${WDF[r.nthWeekday.wd]}`;
    else if (r.freq === "month" && r.lastWeekdayOfMonth) s = "Last weekday of the month";
    else if (r.freq === "month" && r.byMonthDay) s = `Monthly on the ${r.byMonthDay.map(d => (d === -1 ? "last day" : d + ordSfx(d))).join(", ")}`;
    else {
      const names = { hour: "Hourly", day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" };
      s = n === 1 ? names[r.freq] : `Every ${n} ${r.freq}s`;
    }
    return r.strategy === "fluid" ? s + " after completion" : s;
  }
  /** Whether date d fits rule r's weekday, month-day (−1 = last; days past the month's end count as its last day),
   * nth-weekday and last-weekday-of-month limits. */
  function ruleMatches(r, d) {
    if (r.byDay && r.byDay.length && !r.byDay.includes(d.getDay())) return false;
    const last = dim(d.getFullYear(), d.getMonth());
    if (r.byMonthDay && r.byMonthDay.length && !r.byMonthDay.some(x => (x === -1 ? d.getDate() === last : d.getDate() === Math.min(x, last)))) return false;
    if (r.nthWeekday) {
      if (d.getDay() !== r.nthWeekday.wd) return false;
      if (r.nthWeekday.n === -1 ? d.getDate() + 7 <= last : Math.ceil(d.getDate() / 7) !== r.nthWeekday.n) return false;
    }
    if (r.lastWeekdayOfMonth) {
      if (d.getDay() === 0 || d.getDay() === 6) return false;
      for (let i = d.getDate() + 1; i <= last; i++) { const w = new Date(d.getFullYear(), d.getMonth(), i).getDay(); if (w !== 0 && w !== 6) return false; }
    }
    return true;
  }
  const firstOcc = (r, from) => { for (let i = 0; i < 400; i++) { const d = addD(from, i); if (ruleMatches(r, d)) return d; } return from; };

  /* ================= formatting ================= */
  const fmtTime = t => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`; };
  /** A date string for chips: Today / Tomorrow / Yesterday, a weekday within the week, else "Mon D[, YYYY]", plus the
   * time when it has one; the input itself when it does not parse. */
  function fmtWhen(str, C) {
    const d = toDate(str); if (!d) return str;
    const diff = Math.round((sod(d) - C.today) / 864e5);
    let s = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : diff > 1 && diff < 7 ? WDF[d.getDay()]
      : `${MONF[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== C.today.getFullYear() ? ", " + d.getFullYear() : ""}`;
    if (str.length > 10) s += " " + fmtTime(str.slice(11, 16));
    return s;
  }
  const fmtDur = m => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? " " + (m % 60) + "m" : ""}` : `${m} min`);
  const fmtOffset = m => { const a = Math.abs(m); return a % 10080 === 0 ? `${a / 10080}w` : a % 1440 === 0 ? `${a / 1440}d` : a % 60 === 0 ? `${a / 60}h` : `${a}m`; };
  const PRIO = ["None", "Low", "Medium", "High", "Urgent", "Do now"];
  const STATUS_LABEL = { inbox: "Inbox", next: "Next", waiting: "Waiting", someday: "Someday", reference: "Reference", done: "Done", archived: "Archived" };

  /* ================= Super Productivity short syntax helpers ================= */
  // Adapted from Super Productivity (MIT, © Johannes Millan): src/app/features/tasks/short-syntax.ts
  const SP_TIME_RE = /(?:\s|^)t?((?:\d+(?:\.\d+)?[mh]\s*)+)(?:\/((?:\s*\d+(?:\.\d+)?[mh])+)?)?(?=\s|$)/;
  const SP_WD = "mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun";
  const SP_REPEAT = new RegExp("^(?:(daily|weekly|monthly|yearly|annually)|every\\s+(days?|weeks?|months?|years?|weekdays?|workdays?|" + SP_WD + "|\\d{1,2}(?:st|nd|rd|th))|every\\s+([1-9]\\d{0,2})\\s+(days?|weeks?|months?|years?|" + SP_WD + "))(?=[\\s.,;:!?]|$)", "i");
  const SP_NTH = new RegExp("^(\\d{1,2})(\\s*)(" + SP_WD + ")(?![\\w])", "i");
  const SP_HTIME = /^(\d{1,2})h(\d{2})?(?=[\s,.;:!?)]|$)/i;
  const spWd = u => { u = u.toLowerCase().replace(/s$/, ""); return wdi(u === "tue" || u === "tues" ? "tue" : u); };
  const spCycle = u => u.startsWith("day") ? "day" : u.startsWith("week") ? "week" : u.startsWith("month") ? "month" : "year";
  // Leading time phrase of a remainder ("3pm", "19:00"), returns {time, len} or null
  const spLeadTime = (rest, C) => { const lead = rest.match(/^\s*/)[0].length; const t = matchStart(TPof(C), rest.slice(lead), C); return t ? { time: t.val, len: lead + t.len } : null; };
  /* Each reader below takes the match of its pattern at the start of the content after "@" and returns {due, rule?, len}
     (len: how much of the content it used), or null. */
  const spWhen = (day, time) => ymd(day) + (time ? "T" + time : "");
  /** The first day on or after today with this day of the month, within two years (today when there is none). */
  function spMonthDay(dom, C) {
    for (let i = 0; i < 24; i++) { const c = new Date(C.today.getFullYear(), C.today.getMonth() + i, dom); if (c.getDate() === dom && c >= C.today) return c; }
    return C.today;
  }
  /** The rule of a repeat token (rep: SP_REPEAT's match) and its first day, or null. */
  function spRule(rep, C) {
    const R = (freq, interval, extra) => Object.assign({ freq, interval: interval || 1 }, extra || {}, { strategy: "strict", ends: { type: "never" } });
    const cycle = (freq, n) => ({ rule: R(freq, n, freq === "week" ? { byDay: [C.today.getDay()] } : null), first: C.today });
    const weekday = (wd, n) => ({ rule: R("week", n, { byDay: [wd] }), first: nextWd(C.today, wd, false) });
    const [bare, unit, , counted] = rep.slice(1).map(x => x && x.toLowerCase()), isCycle = u => /^(days?|weeks?|months?|years?)$/.test(u);
    if (counted) { const wd = spWd(counted), n = +rep[3]; return wd >= 0 && !isCycle(counted) ? weekday(wd, n) : cycle(spCycle(counted), n); }
    if (bare) return cycle(bare === "daily" ? "day" : spCycle(bare), 1);
    if (/^(weekday|workday)s?$/.test(unit)) { const rule = R("week", 1, { byDay: [1, 2, 3, 4, 5] }); return { rule, first: firstOcc(rule, C.today) }; }
    if (/^\d/.test(unit)) { const dom = parseInt(unit, 10); return dom < 1 || dom > 31 ? null : { rule: R("month", 1, { byMonthDay: [dom] }), first: spMonthDay(dom, C) }; }
    if (isCycle(unit)) return cycle(spCycle(unit), 1);
    const wd = spWd(unit); return wd < 0 ? null : weekday(wd, 1);
  }
  /** The first day of a rule when its start time has already passed today: a period ahead (SP): daily → tomorrow,
   *  weekly / weekday rules → the next matching day, monthly / yearly → next month / year. */
  function spAfterToday(first, rule, C) {
    if (rule.freq === "day") return addD(first, 1);
    if (rule.byDay || rule.byMonthDay) return firstOcc(rule, addD(C.today, 1));
    return rule.freq === "week" ? addD(first, 7 * rule.interval) : addM(first, (rule.freq === "year" ? 12 : 1) * rule.interval);
  }
  /** "daily", "every 2 weeks", "every 15th", "every friday", each with a time after it or not. */
  function spRepeat(rep, content, C) {
    const r = spRule(rep, C); if (!r) return null;
    const { time, len } = spLeadTime(content.slice(rep[0].length), C) || { time: null, len: 0 };
    const day = time && ymd(r.first) === ymd(C.today) && time <= hm(C.now) ? spAfterToday(r.first, r.rule, C) : r.first;
    return { rule: r.rule, due: spWhen(day, time), len: rep[0].length + len };
  }
  /** "2monday": the second Monday from today; today counts as the first one until noon (SP), or until the given time has passed. */
  function spNth(nth, content, C) {
    const wd = spWd(nth[3]), k = +nth[1]; if (wd < 0) return null;
    const lead = spLeadTime(content.slice(nth[0].length), C) || { time: null, len: 0 }, time = lead.time, len = nth[0].length + lead.len;
    if (k < 1 || k > 5) return { due: null, len };
    let d = nextWd(C.today, wd, false);
    if (ymd(d) === ymd(C.today) && (time ? time <= hm(C.now) : hm(C.now) >= "12:00")) d = addD(d, 7);
    return { due: spWhen(addD(d, 7 * (k - 1)), time), len };
  }
  /** "14h30", with a date after it or not. */
  function spClock(ht, content, C) {
    const h = +ht[1], m = +(ht[2] || 0); if (h > 23 || m > 59) return null;
    const time = `${pad(h)}:${pad(m)}`, len = ht[0].length, rest = content.slice(len), lead = rest.match(/^\s*/)[0].length, dd = matchStart(DPof(C), rest.slice(lead), C);
    return dd && !dd.val.time ? { due: spWhen(dd.val.date, time), len: len + lead + dd.len } : { due: spWhen(resolveTimeOnly(time, C), time), len };
  }
  /** A plain date phrase: the longest leading run of words (six at most) that reads as a date or time. */
  function spPhrase(content, C) {
    const words = [...content.matchAll(/\S+/g)];
    for (let k = Math.min(words.length, 6); k >= 1; k--) {
      const end = words[k - 1].index + words[k - 1][0].length, v = parseDatePhrase(content.slice(0, end), C);
      if (v) return { due: spWhen(v.date || resolveTimeOnly(v.time, C), v.time), len: end };
    }
    return null;
  }
  /** A bare number up to 24: that hour. */
  function spHour(content, C) {
    const num = /^(\d+)(?=\s|$)/.exec(content); if (!num || +num[1] > 24) return null;
    const time = `${pad(+num[1] % 24)}:00`; return { due: spWhen(resolveTimeOnly(time, C), time), len: num[0].length };
  }
  /** Parse the content after "@". Returns {due, rule, len} or null. */
  function spDue(content, C) {
    const rep = SP_REPEAT.exec(content); if (rep) return spRepeat(rep, content, C);
    const nth = SP_NTH.exec(content); if (nth && !(nth[2] && !/^[1-5]$/.test(nth[1]))) return spNth(nth, content, C);
    const ht = SP_HTIME.exec(content); return ht ? spClock(ht, content, C) : spPhrase(content, C) || spHour(content, C);
  }


  /* ================= shared by quick add and the filter compiler (moved here from them when parse.js was split) ================= */
  const STATUS_TOK = { inbox: "inbox", next: "next", waiting: "waiting", someday: "someday", reference: "reference", ref: "reference", done: "done", archived: "archived" };
  const ENERGY = { low: "low", med: "medium", medium: "medium", high: "high" };
  /** The parse context from opts: now, today, week start, settings with their defaults, and the date / time patterns of
   * the chosen language. */
  function makeCtx(opts) {
    opts = opts || {};
    const now = opts.now instanceof Date ? opts.now : new Date();
    const settings = Object.assign({ detectDates: true, cleanDates: true, defaultDueTime: null, weekStart: 1 }, opts.settings || {});
    const lk = locKey(opts.lang || opts.locale || settings.lang);
    return { now, today: sod(now), ws: settings.weekStart == null ? 1 : settings.weekStart, settings, opts, DP: lk ? locPats(lk) : DATE_PATS, TP: lk ? locTimePats(lk) : TIME_PATS, cjk: !!(lk && LOC_WORDS[lk].cjk) };
  }
  const lc = s => String(s == null ? "" : s).toLowerCase();
  const TW_VT = ["BLOCKED", "UNBLOCKED", "BLOCKING", "OVERDUE", "DUETODAY", "TODAY", "TOMORROW", "YESTERDAY", "DUE", "WEEK", "MONTH", "QUARTER", "YEAR", "ACTIVE", "SCHEDULED", "WAITING", "READY", "UNTIL", "ANNOTATED", "TAGGED", "PARENT", "CHILD", "PROJECT", "PRIORITY", "LATEST", "PENDING", "COMPLETED", "RECURRING", "UDA", "TEMPLATE", "INSTANCE", "ORPHAN", "DELETED"];

  const api = Object.freeze({
    DPof, ENERGY, LOC_PATS, LOC_TPATS, LOC_WORDS, NUMW, PRIO, REP_END, REP_START, SP_HTIME, SP_TIME_RE, STATUS_LABEL,
    STATUS_TOK, TIME_WORDS, TPof, TW_BARE_REP, TW_VT, addD, addM, describeRule, escRe, firstOcc, fmtDur, fmtOffset,
    fmtWhen, hm, lc, makeCtx, matchEnd, matchStart, norm, pad, parseDatePhrase, resolveTimeOnly, ruleFromPhrase, sod,
    spDue, spLeadTime, startOfWeek, suggest, toDate, toNum, twDur, twValue, wildcard, ymd
  });
  if (typeof module !== "undefined") module.exports = api;
  return api;
})();
