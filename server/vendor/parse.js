/* Vendored from the Trellis app (js/core/parse.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis — quick-add parser (QuickAdd) and filter query compiler (Filter).
 *
 * Clean-room implementation written from the public user documentation of
 * Mindwtr and Vikunja (behaviour only) plus Todoist conventions. No source code
 * from those projects was consulted or copied.
 *
 * Globals: QuickAdd, Filter. Node: module.exports = { QuickAdd, Filter }.
 *
 * Documented choices for ambiguous input:
 *  - "tonight" = today 20:00.
 *  - "later this week" = today + 2 days, capped at the coming Friday (today if it is Friday).
 *  - "this weekend" = the coming Saturday (today when today is Saturday).
 *  - "next week" = the next weekStart day strictly after today.
 *  - Bare weekday names ("friday", "tue") mean the next such day strictly after today.
 *    mon/wed/sat/sun abbreviations only count after "on", "by", "due", "next" or "this"; in the Todoist style they
 *    also count at the end of the text or before a time ("Dentist wed at 3pm"), not before another word ("sun cream").
 *  - "Feb 17", "17 Feb", "26.06." without a year roll over to next year when already past;
 *    "17th" means that day of this month, or of the next month that has it when past.
 *  - A time without a date means today if still ahead of "now", else tomorrow.
 *  - Mindwtr /note: takes everything after "/note:" up to the next " /word" token or end of input.
 *  - Mindwtr reminder tokens that cannot be applied are put back at the end of the title.
 *  - Filter (mindwtr dialect): relative values like 7d count forward for due/start/review and
 *    backward ("in the last N days") for created/updated. Day-valued bounds compare against whole
 *    days: due:<=D means "before the end of day D", due:>D means "from the day after D".
 *  - Filter (trellis dialect): p1 matches priority >= 4, p2 = 3, p3 = 2, p4 <= 1.
 *  - Filter (vikunja dialect): `like` follows SQL semantics (anchored, % is the wildcard),
 *    && binds tighter than ||, priority 0 counts as "not set" for includeNulls.
 *  - Tokens shared by every quick-add mode: /section:Name (or /section:"Two words"), /planned:<date>,
 *    /template:Name, and the Todoist deadline {date}. When a deadline is given, an ordinary date in the
 *    same text becomes the planned date ("I plan to do it on"; it does not hide the task) and the
 *    deadline becomes the due date. Trellis mode also takes ^<date> for the planned date.
 *  - Todoist mode: "/Section" right after "#Project" picks that project's section (other "/words" stay
 *    literal); "every!" repeats from completion; "for 45 min" sets the estimate.
 *  - Repeat modifiers (trellis, todoist, vikunja): "starting <date>" sets the first occurrence,
 *    "until|ending <date>" and "for N times|days|weeks|months" set the end. They only apply when the
 *    text also has a repeat phrase.
 *  - Vikunja mode: repeats default to strategy "exact" (Vikunja adds the interval to the current dates);
 *    "from completion" still gives "fluid".
 *  - Super Productivity mode: "!<date>" is a deadline (see above); a repeat whose start time already
 *    passed today starts a period later; "@2monday" counts today as the 1st Monday until noon;
 *    "@tomorrow @14:00" merges the time into the date.
 *  - opts.lang ("es", "de", "fr", "pt", "ar", "it", "nl", "pl", "ru", "tr", "fa", "ja", "zh", "zh-Hant", "ko", "hi", "vi", "uk",
 *    "cs", "sv", "da", "hu"; also opts.locale or
 *    settings.lang) adds that language's date words (hoy, morgen, demain, amanhã, غدا, domani, jutro, завтра, yarın,
 *    فردا, 明日/明天, 내일, weekday names, "in N days" / "3日後"…) to the English ones (LOC_WORDS).
 *  - Filter.search: Vikunja scoped prefixes (*label, +project, !3) apply when the quick-add mode is
 *    vikunja, or always when a query starts with * or !1-!5 (in other modes +word keeps its Trellis
 *    meaning, a tag).
 * Loading: a classic script tag in index.html before core.js (also vendored by the server for its CLI and API).
 * No ACT handlers, hooks or settings of its own; the app passes its settings in opts / ctx.
 * Tests: test/parse.test.js, test/taskwarrior.test.js, test/taskwarrior-r2.test.js, test/taskwarrior-r3.test.js,
 * test/w13-dates.test.js, test/i18n-extra.test.js, test/todo-tt.smoke.js, test/wave11-search.smoke.js. */
const { QuickAdd, Filter } = (() => {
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
  /** Date value for filters and fields: "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM", or null. */
  const twValue = (raw, C) => { const r = twEval(raw, C); return r ? ymd(r.d) + (r.timed ? "T" + hm(r.d) : "") : null; };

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
  const LOC_WORDS = {
    es: {
      prefix: "el|para(?:\\s+el)?|hasta(?:\\s+el)?", today: "hoy", tomorrow: "ma[ñn]ana", dayAfter: "pasado\\s+ma[ñn]ana", tonight: "esta\\s+noche",
      nextWeek: "(?:la\\s+)?(?:pr[óo]xima\\s+semana|semana\\s+que\\s+viene)", nextMonth: "(?:el\\s+)?(?:pr[óo]ximo\\s+mes|mes\\s+que\\s+viene)",
      weekend: "(?:este\\s+)?fin\\s+de\\s+semana", endMonth: "(?:a\\s+)?fin(?:al)?\\s+de(?:l)?\\s+mes",
      wd: ["domingo", "lunes", "martes", "mi[ée]rcoles", "jueves", "viernes", "s[áa]bado"], nextPre: "(?:el\\s+)?pr[óo]ximo|este", nextPost: "que\\s+viene|pr[óo]ximo",
      inPre: "en|dentro\\s+de", units: { day: "d[íi]as?", week: "semanas?", month: "mes(?:es)?" },
      nums: { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 },
    },
    de: {
      prefix: "am|bis(?:\\s+(?:am|zum))?", today: "heute", tomorrow: "morgen", dayAfter: "[üu]bermorgen|uebermorgen", tonight: "heute\\s+abend",
      nextWeek: "(?:n[äa]chste|naechste|kommende)\\s+woche", nextMonth: "(?:n[äa]chsten|naechsten|kommenden)\\s+monat",
      weekend: "(?:(?:am|dieses)\\s+)?wochenende", endMonth: "ende\\s+des\\s+monats|monatsende",
      wd: ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag|sonnabend"], nextPre: "(?:am\\s+)?(?:n[äa]chsten|naechsten|kommenden)|n[äa]chster|kommender|diesen", nextPost: "",
      inPre: "in", units: { day: "tag(?:en)?|tage", week: "wochen?", month: "monat(?:en)?" },
      nums: { einem: 1, einer: 1, ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, "f[üu]nf": 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10 },
    },
    fr: {
      prefix: "le|pour(?:\\s+le)?|d'ici(?:\\s+le)?|avant(?:\\s+le)?", today: "aujourd['’]hui", tomorrow: "demain", dayAfter: "apr[èe]s[-\\s]demain", tonight: "ce\\s+soir",
      nextWeek: "(?:la\\s+)?semaine\\s+prochaine", nextMonth: "(?:le\\s+)?mois\\s+prochain", weekend: "ce\\s+week[-\\s]?end", endMonth: "(?:[àa]\\s+la\\s+)?fin\\s+du\\s+mois",
      wd: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"], nextPre: "ce", nextPost: "prochain",
      inPre: "dans", units: { day: "jours?", week: "semaines?", month: "mois" },
      nums: { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 },
    },
    pt: {
      prefix: "n[ao]|para(?:\\s+[ao])?|at[ée](?:\\s+[ao])?", today: "hoje", tomorrow: "amanh[ãa]", dayAfter: "depois\\s+de\\s+amanh[ãa]", tonight: "hoje\\s+[àa]\\s+noite",
      nextWeek: "(?:na\\s+)?(?:pr[óo]xima\\s+semana|semana\\s+que\\s+vem)", nextMonth: "(?:no\\s+)?(?:pr[óo]ximo\\s+m[êe]s|m[êe]s\\s+que\\s+vem)",
      weekend: "(?:(?:neste|este|no)\\s+)?fim\\s+de\\s+semana", endMonth: "(?:no\\s+)?fim\\s+do\\s+m[êe]s",
      wd: ["domingo", "segunda(?:[-\\s]feira)?", "ter[çc]a(?:[-\\s]feira)?", "quarta(?:[-\\s]feira)?", "quinta(?:[-\\s]feira)?", "sexta(?:[-\\s]feira)?", "s[áa]bado"],
      nextPre: "(?:n[ao]\\s+)?pr[óo]xim[ao]|nest[ae]", nextPost: "que\\s+vem",
      inPre: "em|daqui\\s+a", units: { day: "dias?", week: "semanas?", month: "m[êe]s(?:es)?" },
      nums: { um: 1, uma: 1, dois: 2, duas: 2, "tr[êe]s": 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 },
    },
    ar: {
      prefix: "في|يوم|بحلول", today: "اليوم", tomorrow: "غدا|غداً|غدًا|بكرة|بكره", dayAfter: "بعد\\s+غد|بعد\\s+غدٍ|بعد\\s+بكرة", tonight: "الليلة|هذه\\s+الليلة",
      nextWeek: "الأسبوع\\s+(?:القادم|المقبل|الجاي)|الاسبوع\\s+(?:القادم|المقبل|الجاي)", nextMonth: "الشهر\\s+(?:القادم|المقبل|الجاي)",
      weekend: "(?:في\\s+)?(?:عطلة\\s+)?نهاية\\s+(?:هذا\\s+)?الأسبوع|(?:في\\s+)?(?:عطلة\\s+)?نهاية\\s+الاسبوع", endMonth: "(?:في\\s+)?نهاية\\s+الشهر|آخر\\s+الشهر",
      wd: ["الأحد|الاحد", "الإثنين|الاثنين", "الثلاثاء", "الأربعاء|الاربعاء", "الخميس", "الجمعة", "السبت"], nextPre: "يوم", nextPost: "القادم|المقبل|الجاي",
      inPre: "بعد|خلال", units: { day: "أيام|ايام|يوما|يومًا|يوم", week: "أسابيع|اسابيع|أسبوع|اسبوع", month: "أشهر|اشهر|شهور|شهر" },
      dual: { day: "يومين", week: "أسبوعين|اسبوعين", month: "شهرين" },
      nums: { واحد: 1, اثنين: 2, ثلاثة: 3, أربعة: 4, اربعة: 4, خمسة: 5, ستة: 6, سبعة: 7, ثمانية: 8, تسعة: 9, عشرة: 10 },
    },
    it: {
      prefix: "il|per(?:\\s+il)?|entro(?:\\s+il)?", today: "oggi", tomorrow: "domani", dayAfter: "dopodomani|dopo\\s+domani", tonight: "stasera|questa\\s+sera",
      nextWeek: "(?:la\\s+)?(?:settimana\\s+prossima|prossima\\s+settimana)", nextMonth: "(?:il\\s+)?(?:mese\\s+prossimo|prossimo\\s+mese)",
      weekend: "(?:questo\\s+|nel\\s+|il\\s+)?(?:fine\\s+settimana|weekend)", endMonth: "(?:a\\s+|alla\\s+)?fine\\s+(?:del\\s+)?mese",
      wd: ["domenica", "luned[ìi]", "marted[ìi]", "mercoled[ìi]", "gioved[ìi]", "venerd[ìi]", "sabato"], nextPre: "(?:il\\s+|la\\s+)?prossim[oa]|quest[oa]", nextPost: "prossim[oa]",
      inPre: "tra|fra|entro", units: { day: "giorn[oi]", week: "settiman[ae]", month: "mes[ei]" },
      nums: { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10 },
    },
    nl: {
      prefix: "op|voor|uiterlijk(?:\\s+op)?", today: "vandaag", tomorrow: "morgen", dayAfter: "overmorgen", tonight: "vanavond",
      nextWeek: "(?:volgende|komende)\\s+week", nextMonth: "(?:volgende|komende)\\s+maand",
      weekend: "(?:dit\\s+|in\\s+het\\s+)?weekend", endMonth: "(?:aan\\s+het\\s+)?einde?\\s+van\\s+de\\s+maand|eind\\s+deze\\s+maand",
      wd: ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"], nextPre: "volgende|aanstaande|komende|deze", nextPost: "",
      inPre: "over|binnen", units: { day: "dag(?:en)?", week: "weken|week", month: "maand(?:en)?" },
      nums: { "[eé][eé]n": 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10 },
    },
    pl: {
      prefix: "w|we|do|na", today: "dzisiaj|dzi[śs]", tomorrow: "jutro", dayAfter: "pojutrze", tonight: "(?:dzisiaj|dzi[śs])\\s+wieczorem",
      nextWeek: "(?:w\\s+)?przysz[łl]ym\\s+tygodniu|przysz[łl]y\\s+tydzie[ńn]", nextMonth: "(?:w\\s+)?przysz[łl]ym\\s+miesi[ąa]cu|przysz[łl]y\\s+miesi[ąa]c",
      weekend: "(?:w\\s+|na\\s+)?(?:ten\\s+)?weekend", endMonth: "(?:na\\s+|pod\\s+)?koniec\\s+miesi[ąa]ca",
      wd: ["niedziel[aęe]", "poniedzia[łl]ek", "wtorek", "[śs]rod[aęe]", "czwartek", "pi[ąa]tek", "sobot[aęe]"], nextPre: "przysz[łl][yąa]|nast[ęe]pn[yąa]|ten|t[ęe]", nextPost: "",
      inPre: "za", units: { day: "dni|dzie[ńn]", week: "tygodni(?:e)?|tydzie[ńn]", month: "miesi[ąa]c(?:e|y)?|miesi[ęe]cy" },
      nums: { jeden: 1, "jedn[ąa]": 1, dwa: 2, dwie: 2, trzy: 3, cztery: 4, "pi[ęe][ćc]": 5, "sze[śs][ćc]": 6, siedem: 7, osiem: 8, "dziewi[ęe][ćc]": 9, "dziesi[ęe][ćc]": 10 },
    },
    ru: {
      prefix: "в|во|до|к|на", today: "сегодня", tomorrow: "завтра", dayAfter: "послезавтра", tonight: "сегодня\\s+вечером",
      nextWeek: "(?:на\\s+)?(?:следующей|будущей)\\s+неделе|следующая\\s+неделя", nextMonth: "(?:в\\s+)?(?:следующем|будущем)\\s+месяце|следующий\\s+месяц",
      weekend: "(?:на|в)\\s+выходные|на\\s+выходных", endMonth: "(?:в\\s+конце|к\\s+концу)\\s+месяца|конец\\s+месяца",
      wd: ["воскресенье", "понедельник", "вторник", "сред[ау]", "четверг", "пятниц[ау]", "суббот[ау]"], nextPre: "следующ(?:ий|ую|ее|ая)|ближайш(?:ий|ую|ее|ая)|эт(?:от|у|о)", nextPost: "",
      inPre: "через", units: { day: "дн(?:я|ей)|день", week: "недел(?:ю|и|ь)", month: "месяц(?:а|ев)?" },
      nums: { один: 1, одну: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10 },
    },
    tr: {
      prefix: "", today: "bug[üu]n", tomorrow: "yar[ıi]n", dayAfter: "[öo]b[üu]r\\s+g[üu]n|yar[ıi]ndan\\s+sonra", tonight: "bu\\s+ak[şs]am",
      nextWeek: "(?:gelecek|[öo]n[üu]m[üu]zdeki)\\s+hafta|haftaya", nextMonth: "(?:gelecek|[öo]n[üu]m[üu]zdeki)\\s+ay",
      weekend: "(?:bu\\s+)?hafta\\s+sonu", endMonth: "ay\\s+sonu",
      wd: ["pazar", "pazartesi", "sal[ıi]", "[çc]ar[şs]amba", "per[şs]embe", "cuma", "cumartesi"], nextPre: "gelecek|[öo]n[üu]m[üu]zdeki|bu|haftaya", nextPost: "",
      inPost: "sonra|i[çc]inde", units: { day: "g[üu]n", week: "hafta", month: "ay" }, suffix: "y?[ae]|da|de|ta|te",
      nums: { bir: 1, iki: 2, "[üu][çc]": 3, "d[öo]rt": 4, "be[şs]": 5, "alt[ıi]": 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 },
    },
    fa: {
      prefix: "تا|در|روز", today: "امروز", tomorrow: "فردا", dayAfter: "پس[\\u200c\\s]?فردا", tonight: "امشب",
      nextWeek: "هفته(?:\\u0654|[\\u200c\\s]?ی)?\\s+(?:بعد|بعدی|آینده|دیگر)", nextMonth: "ماه(?:\\u0654|[\\u200c\\s]?ی)?\\s+(?:بعد|بعدی|آینده|دیگر)",
      weekend: "آخر\\s+هفته", endMonth: "آخر\\s+ماه",
      wd: ["یک[\\u200c\\s]?شنبه", "دو[\\u200c\\s]?شنبه", "سه[\\u200c\\s]?شنبه", "چهار[\\u200c\\s]?شنبه", "پنج[\\u200c\\s]?شنبه", "جمعه", "شنبه"].map(w => w + "(?:\\u0654|\\u200cی)?"), nextPre: "", nextPost: "آینده|بعد|بعدی",
      inPre: "ظرف|طی", inPost: "دیگر|بعد", units: { day: "روز", week: "هفته", month: "ماه" },
      nums: { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10 },
    },
    // Japanese, Chinese: no spaces between words (cjk: date words match inside the text); Korean has spaces but particles.
    ja: {
      cjk: true, prefix: "", today: "今日|きょう|本日", tomorrow: "明日|あした|あす", dayAfter: "明後日|あさって", tonight: "今夜|今晩|今日の夜",
      nextWeek: "来週", nextMonth: "来月", weekend: "今週末|週末", endMonth: "今月末|月末",
      wd: ["日曜(?:日)?", "月曜(?:日)?", "火曜(?:日)?", "水曜(?:日)?", "木曜(?:日)?", "金曜(?:日)?", "土曜(?:日)?"], nextWeekPre: "来週の?", nextPre: "今週の?|次の", nextPost: "",
      inPost: "後", units: { day: "日", week: "週間|週", month: "[かヶカヵケ]?月" }, suffix: "までに|まで|に",
      nums: { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 },
    },
    zh: {
      cjk: true, prefix: "", today: "今天|今日", tomorrow: "明天|明日", dayAfter: "后天|後天", tonight: "今晚|今天晚上",
      nextWeek: "下(?:个)?(?:周|星期|礼拜)", nextMonth: "下(?:个)?月", weekend: "这个周末|本周末|周末", endMonth: "本?月底",
      wd: ["周日|周天|星期日|星期天|礼拜日|礼拜天", "周一|星期一|礼拜一", "周二|星期二|礼拜二", "周三|星期三|礼拜三", "周四|星期四|礼拜四", "周五|星期五|礼拜五", "周六|星期六|礼拜六"],
      nextWeekPre: "下个?", nextPre: "这个?|本", nextPost: "",
      inPost: "以后|之后|后|後", units: { day: "天|日", week: "个?(?:星期|礼拜)|周", month: "个?月" }, suffix: "之前|前",
      nums: { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 },
    },
    ko: {
      prefix: "", today: "오늘", tomorrow: "내일", dayAfter: "모레|내일\\s*모레", tonight: "오늘\\s*(?:밤|저녁)",
      nextWeek: "다음\\s*주", nextMonth: "다음\\s*달", weekend: "(?:이번\\s*)?주말", endMonth: "월말|이번\\s*달\\s*말",
      wd: ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"], nextWeekPre: "다음\\s*주", nextPre: "이번\\s*주|다음|이번", nextPost: "",
      inPost: "후|뒤|이후", units: { day: "일", week: "주일|주", month: "개월|달" }, suffix: "까지|에는|에",
      nums: {},
    },
    // Traditional Chinese (zh-Hant: Taiwan, Hong Kong): no spaces, traditional characters (simplified ones are read too).
    zht: {
      cjk: true, prefix: "", today: "今天|今日", tomorrow: "明天|明日", dayAfter: "後天|后天", tonight: "今晚|今天晚上",
      nextWeek: "下(?:個|个)?(?:週|周|星期|禮拜|礼拜)", nextMonth: "下(?:個|个)?月", weekend: "這個週末|这个周末|本週末|本周末|週末|周末", endMonth: "本?月底",
      wd: ["週日|周日|週天|星期日|星期天|禮拜日|禮拜天", "週一|周一|星期一|禮拜一", "週二|周二|星期二|禮拜二", "週三|周三|星期三|禮拜三", "週四|周四|星期四|禮拜四", "週五|周五|星期五|禮拜五", "週六|周六|星期六|禮拜六"],
      nextWeekPre: "下(?:個|个)?", nextPre: "這個?|这个?|本", nextPost: "",
      inPost: "以後|之後|以后|之后|後|后", units: { day: "天|日", week: "(?:個|个)?(?:星期|禮拜)|週|周", month: "(?:個|个)?月" }, suffix: "之前|前",
      nums: { 一: 1, 二: 2, 兩: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 },
    },
    hi: {
      prefix: "", today: "आज", tomorrow: "कल", dayAfter: "परसों", tonight: "आज\\s+रात(?:\\s+को)?",
      nextWeek: "अगले\\s+(?:हफ़्ते|हफ्ते|सप्ताह)|अगला\\s+(?:हफ़्ता|हफ्ता|सप्ताह)", nextMonth: "अगले\\s+(?:महीने|माह)|अगला\\s+महीना",
      weekend: "(?:इस\\s+)?(?:वीकेंड|वीकएंड|सप्ताहांत)(?:\\s+(?:पर|में))?", endMonth: "(?:इस\\s+)?महीने\\s+के\\s+(?:अंत|आख़िर|आखिर)(?:\\s+(?:में|तक))?",
      wd: ["रविवार|इतवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार|बृहस्पतिवार", "शुक्रवार", "शनिवार"], nextPre: "अगले|अगला|इस|आने\\s+वाले", nextPost: "",
      inPost: "में|बाद|के\\s+बाद", units: { day: "दिनों|दिन", week: "हफ़्तों|हफ्तों|हफ़्ते|हफ्ते|सप्ताह", month: "महीनों|महीने|महीना" }, suffix: "\\s+(?:को|तक)",
      nums: { एक: 1, दो: 2, तीन: 3, चार: 4, "पाँच|पांच": 5, "छह|छः": 6, सात: 7, आठ: 8, नौ: 9, दस: 10 },
    },
    vi: {
      prefix: "v[àa]o(?:\\s+ng[àa]y)?|tr[ưu][ớo]c|đ[ếe]n|h[ạa]n", today: "h[ôo]m\\s+nay", tomorrow: "ng[àa]y\\s+mai|mai", dayAfter: "ng[àa]y\\s+kia|ng[àa]y\\s+m[ốo]t|m[ốo]t", tonight: "t[ốo]i\\s+nay|đ[êe]m\\s+nay",
      nextWeek: "tu[ầa]n\\s+(?:sau|t[ớo]i)", nextMonth: "th[áa]ng\\s+(?:sau|t[ớo]i)", weekend: "cu[ốo]i\\s+tu[ầa]n(?:\\s+n[àa]y)?", endMonth: "cu[ốo]i\\s+th[áa]ng(?:\\s+n[àa]y)?",
      wd: ["ch[ủu]\\s+nh[ậa]t", "th[ứu]\\s+(?:hai|2)", "th[ứu]\\s+(?:ba|3)", "th[ứu]\\s+(?:t[ưu]|4)", "th[ứu]\\s+(?:n[ăa]m|5)", "th[ứu]\\s+(?:s[áa]u|6)", "th[ứu]\\s+(?:b[ảa]y|7)"], nextPre: "", nextPost: "t[ớo]i|n[àa]y",
      inPre: "sau|trong", inPost: "n[ữu]a|sau", units: { day: "ng[àa]y", week: "tu[ầa]n", month: "th[áa]ng" },
      nums: { "m[ộo]t": 1, hai: 2, ba: 3, "b[ốo]n": 4, "n[ăa]m": 5, "s[áa]u": 6, "b[ảa]y": 7, "t[áa]m": 8, "ch[íi]n": 9, "m[ưu][ờo]i": 10 },
    },
    uk: {
      prefix: "в|у|до|на", today: "сьогодні", tomorrow: "завтра", dayAfter: "післязавтра", tonight: "сьогодні\\s+ввечері",
      nextWeek: "(?:на\\s+)?наступному\\s+тижні|наступного\\s+тижня|наступний\\s+тиждень", nextMonth: "(?:(?:у|в)\\s+)?наступному\\s+місяці|наступного\\s+місяця|наступний\\s+місяць",
      weekend: "(?:на|у|в)\\s+вихідні|на\\s+вихідних", endMonth: "(?:(?:у|в)\\s+кінці|до\\s+кінця)\\s+місяця|кінець\\s+місяця",
      wd: ["неділ[яюі]", "понеділ(?:ок|ка)", "вівтор(?:ок|ка)", "серед[аиу]", "четвер(?:га)?", "п['’ʼ]?ятниц[яюі]", "субот[аиу]"], nextPre: "наступн(?:ий|у|е|ого|ої)|найближч(?:ий|у|е|ого|ої)|ц(?:ей|ю|е)", nextPost: "",
      inPre: "через|за", units: { day: "дн(?:і|ів)|день", week: "тижн(?:і|ів)|тиждень", month: "місяц(?:і|ів)|місяць" },
      nums: { один: 1, одну: 1, два: 2, дві: 2, три: 3, чотири: 4, "п['’ʼ]?ять": 5, шість: 6, сім: 7, вісім: 8, "дев['’ʼ]?ять": 9, десять: 10 },
    },
    cs: {
      prefix: "v|ve|do|na", today: "dnes", tomorrow: "z[íi]tra", dayAfter: "poz[íi]t[řr][íi]", tonight: "dnes\\s+ve[čc]er",
      nextWeek: "(?:v\\s+)?p[řr][íi][šs]t[íi]m\\s+t[ýy]dnu|p[řr][íi][šs]t[íi]\\s+t[ýy]den", nextMonth: "(?:v\\s+)?p[řr][íi][šs]t[íi]m\\s+m[ěe]s[íi]ci|p[řr][íi][šs]t[íi]\\s+m[ěe]s[íi]c",
      weekend: "(?:(?:o|na|tento|tenhle)\\s+)?v[íi]kend(?:u)?", endMonth: "(?:na\\s+|ke\\s+)?konc[ie]\\s+m[ěe]s[íi]ce|konec\\s+m[ěe]s[íi]ce",
      wd: ["ned[ěe]l[eiu]", "pond[ěe]l[íi]", "[úu]ter[ýy]", "st[řr]ed[auy]", "[čc]tvrt(?:ek|ka)", "p[áa]t(?:ek|ku)", "sobot[auy]"], nextPre: "p[řr][íi][šs]t[íi]|tento|tuto|tuhle|tenhle", nextPost: "",
      inPre: "za|b[ěe]hem", units: { day: "dn[íyu]|den", week: "t[ýy]dn[ůuy]|t[ýy]den", month: "m[ěe]s[íi]c(?:e|[ůu])?" },
      nums: { jeden: 1, jednu: 1, dva: 2, "dv[ěe]": 2, "t[řr]i": 3, "[čc]ty[řr]i": 4, "p[ěe]t": 5, "[šs]est": 6, sedm: 7, osm: 8, "dev[ěe]t": 9, deset: 10 },
    },
    sv: {
      prefix: "p[åa]|till|senast(?:\\s+p[åa])?|f[öo]re", today: "i\\s*dag", tomorrow: "i\\s*morgon|imorn", dayAfter: "(?:i\\s+)?[öo]vermorgon", tonight: "i\\s*kv[äa]ll",
      nextWeek: "n[äa]sta\\s+vecka", nextMonth: "n[äa]sta\\s+m[åa]nad", weekend: "(?:(?:i|nu\\s+i|till)\\s+)?helgen", endMonth: "(?:i\\s+|vid\\s+)?slutet\\s+av\\s+m[åa]naden",
      wd: ["s[öo]ndag(?:en)?", "m[åa]ndag(?:en)?", "tisdag(?:en)?", "onsdag(?:en)?", "torsdag(?:en)?", "fredag(?:en)?", "l[öo]rdag(?:en)?"], nextPre: "n[äa]sta|kommande", nextPost: "",
      inPre: "om|inom", units: { day: "dagar|dag", week: "veckor|vecka", month: "m[åa]nader|m[åa]nad" },
      nums: { en: 1, ett: 1, "tv[åa]": 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, "[åa]tta": 8, nio: 9, tio: 10 },
    },
    da: {
      prefix: "p[åa]|til|senest(?:\\s+p[åa])?|inden|f[øo]r", today: "i\\s*dag", tomorrow: "i\\s*morgen", dayAfter: "(?:i\\s+)?overmorgen", tonight: "i\\s*aften",
      nextWeek: "n[æa]ste\\s+uge", nextMonth: "n[æa]ste\\s+m[åa]ned", weekend: "(?:(?:i|denne|til)\\s+)?weekend(?:en)?", endMonth: "(?:i\\s+|ved\\s+)?slutningen\\s+af\\s+m[åa]neden|ultimo",
      wd: ["s[øo]ndag(?:en)?", "mandag(?:en)?", "tirsdag(?:en)?", "onsdag(?:en)?", "torsdag(?:en)?", "fredag(?:en)?", "l[øo]rdag(?:en)?"], nextPre: "n[æa]ste|kommende", nextPost: "",
      inPre: "om|inden\\s+for", units: { day: "dage|dag", week: "uger|uge", month: "m[åa]neder|m[åa]ned" },
      nums: { en: 1, et: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, syv: 7, otte: 8, ni: 9, ti: 10 },
    },
    // Hungarian: no prepositions; case endings are part of the words (hétfőn, pénteken, holnapig).
    hu: {
      prefix: "", today: "ma", tomorrow: "holnap", dayAfter: "holnaput[áa]n", tonight: "ma\\s+este",
      nextWeek: "j[öo]v[őo]\\s+h[ée]t(?:en)?", nextMonth: "j[öo]v[őo]\\s+h[óo]nap(?:ban)?", weekend: "(?:a\\s+|ezen\\s+a\\s+)?h[ée]tv[ée]g[ée](?:n)?", endMonth: "(?:a\\s+)?h[óo]nap\\s+v[ée]g[ée](?:n|ig)?",
      wd: ["vas[áa]rnap", "h[ée]tf[őo]n?", "kedd(?:en)?", "szerd(?:a|[áa]n)", "cs[üu]t[öo]rt[öo]k(?:[öo]n)?", "p[ée]ntek(?:en)?", "szombat(?:on)?"], nextPre: "j[öo]v[őo]|k[öo]vetkez[őo]", nextPost: "",
      inPost: "m[úu]lva|bel[üu]l", units: { day: "napon|nap", week: "h[ée]ten|h[ée]t", month: "h[óo]napon|h[óo]nap" }, suffix: "ig",
      nums: { egy: 1, "k[ée]t|kett[őo]": 2, "h[áa]rom": 3, "n[ée]gy": 4, "[öo]t": 5, hat: 6, "h[ée]t": 7, nyolc: 8, kilenc: 9, "t[íi]z": 10 },
    },
    /* Wave 7 languages: Indonesian, Thai, Greek, Romanian, Hebrew, Bulgarian, Finnish. */
    id: {
      prefix: "pada|hari|sampai|paling\\s+lambat", today: "hari\\s+ini", tomorrow: "besok|esok", dayAfter: "lusa|besok\\s+lusa", tonight: "nanti\\s+malam|malam\\s+ini",
      nextWeek: "minggu\\s+depan|pekan\\s+depan", nextMonth: "bulan\\s+depan", weekend: "(?:akhir\\s+pekan|akhir\\s+minggu)(?:\\s+ini)?", endMonth: "akhir\\s+bulan",
      wd: ["minggu|ahad", "senin", "selasa", "rabu", "kamis", "jumat|jum'at", "sabtu"], nextPre: "", nextPost: "depan|ini",
      inPre: "dalam", inPost: "lagi", units: { day: "hari", week: "minggu|pekan", month: "bulan" },
      nums: { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10 },
    },
    // Thai writes no spaces between words (like Japanese/Chinese): date words may start anywhere.
    th: {
      cjk: true, prefix: "ภายใน|วัน", today: "วันนี้", tomorrow: "พรุ่งนี้", dayAfter: "มะรืนนี้|มะรืน", tonight: "คืนนี้",
      nextWeek: "สัปดาห์หน้า|อาทิตย์หน้า", nextMonth: "เดือนหน้า", weekend: "สุดสัปดาห์นี้|สุดสัปดาห์|เสาร์อาทิตย์นี้", endMonth: "สิ้นเดือน|ปลายเดือน",
      wd: ["(?:วัน)?อาทิตย์", "(?:วัน)?จันทร์", "(?:วัน)?อังคาร", "(?:วัน)?พุธ", "(?:วัน)?พฤหัส(?:บดี)?", "(?:วัน)?ศุกร์", "(?:วัน)?เสาร์"], nextPre: "", nextPost: "หน้า|นี้",
      inPre: "อีก|ในอีก", inPost: "", units: { day: "วัน", week: "สัปดาห์|อาทิตย์", month: "เดือน" },
      nums: { หนึ่ง: 1, สอง: 2, สาม: 3, สี่: 4, ห้า: 5, หก: 6, เจ็ด: 7, แปด: 8, เก้า: 9, สิบ: 10 },
    },
    el: {
      prefix: "την|τη|το|στις|ως\\s+(?:την|τη|το)|μέχρι\\s+(?:την|τη|το)", today: "σήμερα|σημερα", tomorrow: "αύριο|αυριο", dayAfter: "μεθαύριο|μεθαυριο", tonight: "απόψε|αποψε",
      nextWeek: "(?:την\\s+)?(?:επόμενη|επομενη|ερχόμενη|ερχομενη)\\s+εβδομάδα|(?:την\\s+)?άλλη\\s+εβδομάδα", nextMonth: "(?:τον\\s+)?(?:επόμενο|επομενο|ερχόμενο|ερχομενο|άλλο)\\s+μήνα",
      weekend: "(?:(?:το|αυτό\\s+το)\\s+)?σαββατοκύριακο", endMonth: "(?:στο\\s+)?τέλος\\s+του\\s+μήνα",
      wd: ["κυριακή|κυριακη", "δευτέρα|δευτερα", "τρίτη|τριτη", "τετάρτη|τεταρτη", "πέμπτη|πεμπτη", "παρασκευή|παρασκευη", "σάββατο|σαββατο"], nextPre: "(?:την\\s+|το\\s+)?(?:επόμενη|επομενη|επόμενο|επομενο|ερχόμενη|ερχόμενο)", nextPost: "",
      inPre: "σε|μέσα\\s+σε", units: { day: "μέρες|μέρα|ημέρες|ημέρα|μερες|μερα", week: "εβδομάδες|εβδομάδα|εβδομαδες|εβδομαδα", month: "μήνες|μήνα|μηνες|μηνα" },
      nums: { "μία|μια|ένα|ενα": 1, "δύο|δυο": 2, "τρεις|τρία|τρια": 3, "τέσσερις|τεσσερις": 4, "πέντε|πεντε": 5, "έξι|εξι": 6, "επτά|εφτά|επτα": 7, "οκτώ|οχτώ|οκτω": 8, "εννέα|εννιά": 9, "δέκα|δεκα": 10 },
    },
    ro: {
      prefix: "pe|p[âa]n[ăa]\\s+(?:pe|[îi]n)|[îi]n", today: "azi|ast[ăa]zi", tomorrow: "m[âa]ine", dayAfter: "poim[âa]ine", tonight: "disear[ăa]|ast[ăa]\\s+sear[ăa]",
      nextWeek: "s[ăa]pt[ăa]m[âa]na\\s+(?:viitoare|urm[ăa]toare)", nextMonth: "luna\\s+(?:viitoare|urm[ăa]toare)",
      weekend: "(?:[îi]n\\s+)?weekend(?:ul\\s+[ăa]sta)?|la\\s+sf[âa]r[șş]itul\\s+s[ăa]pt[ăa]m[âa]nii", endMonth: "(?:la\\s+)?sf[âa]r[șş]itul\\s+lunii",
      wd: ["duminic[ăa]|duminica", "lunea|luni", "mar[țţ]ea|mar[țţ]i", "miercurea|miercuri", "joia|joi", "vinerea|vineri", "s[âa]mb[ăa]ta|s[âa]mb[ăa]t[ăa]"], nextPre: "", nextPost: "viitoare|viitor|urm[ăa]toare|[ăa]sta",
      inPre: "[îi]n|peste", units: { day: "zile|zi", week: "s[ăa]pt[ăa]m[âa]ni|s[ăa]pt[ăa]m[âa]n[ăa]", month: "luni|lun[ăa]" },
      nums: { "o|un|unu": 1, "dou[ăa]|doi": 2, trei: 3, patru: 4, cinci: 5, "[șş]ase": 6, "[șş]apte": 7, opt: 8, "nou[ăa]": 9, zece: 10 },
    },
    // Hebrew: prepositions are written onto the word (ב / עד / ל), so they are part of the patterns.
    he: {
      prefix: "עד|ב", today: "היום", tomorrow: "מחר", dayAfter: "מחרתיים", tonight: "הערב|הלילה",
      nextWeek: "(?:ב)?שבוע\\s+הבא", nextMonth: "(?:ב)?חודש\\s+הבא", weekend: "(?:ב)?סוף\\s+השבוע|(?:ב)?סופ\"ש", endMonth: "(?:ב)?סוף\\s+החודש",
      wd: ["(?:ב)?(?:יום\\s+)?ראשון", "(?:ב)?(?:יום\\s+)?שני", "(?:ב)?(?:יום\\s+)?שלישי", "(?:ב)?(?:יום\\s+)?רביעי", "(?:ב)?(?:יום\\s+)?חמישי", "(?:ב)?(?:יום\\s+)?שישי", "(?:ב)?(?:יום\\s+)?שבת"], nextPre: "", nextPost: "הבא|הקרוב",
      inPre: "בעוד|תוך", units: { day: "ימים|יום", week: "שבועות|שבוע", month: "חודשים|חודש" },
      dual: { day: "יומיים", week: "שבועיים", month: "חודשיים" },
      nums: { "אחד|אחת": 1, "שניים|שתיים|שני|שתי": 2, "שלושה|שלוש": 3, "ארבעה|ארבע": 4, "חמישה|חמש": 5, "שישה|שש": 6, "שבעה|שבע": 7, "שמונה": 8, "תשעה|תשע": 9, "עשרה|עשר": 10 },
    },
    bg: {
      prefix: "в|във|на|до", today: "днес", tomorrow: "утре", dayAfter: "вдругиден|други\\s+ден", tonight: "довечера|тази\\s+вечер",
      nextWeek: "(?:следващата|другата)\\s+седмица", nextMonth: "(?:следващия|другия)\\s+месец", weekend: "(?:този\\s+|през\\s+)?уикенд(?:а)?", endMonth: "(?:в\\s+)?края\\s+на\\s+месеца",
      wd: ["неделя", "понеделник", "вторник", "сряда", "четвъртък", "петък", "събота"], nextPre: "следващ(?:ия|ата|ият)?|този|тази", nextPost: "",
      inPre: "след|за", units: { day: "дни|ден", week: "седмици|седмица", month: "месеца|месец" },
      nums: { "един|една|едно": 1, "два|две": 2, "три": 3, "четири": 4, "пет": 5, "шест": 6, "седем": 7, "осем": 8, "девет": 9, "десет": 10 },
    },
    // Finnish: case endings are part of the words (huomenna, maanantaina, viikon päästä).
    fi: {
      prefix: "", today: "t[äa]n[äa][äa]n", tomorrow: "huomenna", dayAfter: "ylihuomenna", tonight: "t[äa]n[äa]\\s+iltana",
      nextWeek: "ensi\\s+viikolla|ensi\\s+viikko", nextMonth: "ensi\\s+kuussa|ensi\\s+kuu", weekend: "(?:t[äa]n[äa]\\s+)?viikonloppuna|viikonloppu", endMonth: "kuun\\s+lopussa|kuun\\s+loppuun",
      wd: ["sunnuntai(?:na)?", "maanantai(?:na)?", "tiistai(?:na)?", "keskiviikko(?:na)?", "torstai(?:na)?", "perjantai(?:na)?", "lauantai(?:na)?"], nextPre: "ensi|t[äa]n[äa]", nextPost: "",
      inPost: "p[äa][äa]st[äa]|kuluttua", units: { day: "p[äa]iv[äa]n|p[äa]iv[äa][äa]", week: "viikon|viikkoa", month: "kuukauden|kuukautta" },
      nums: { "yhden|yksi": 1, "kahden|kaksi": 2, "kolmen|kolme": 3, "nelj[äa]n|nelj[äa]": 4, "viiden|viisi": 5, "kuuden|kuusi": 6, "seitsem[äa]n": 7, "kahdeksan": 8, "yhdeks[äa]n": 9, "kymmenen": 10 },
    },
  };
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
  const TIME_WORDS = {
    es: { pre: "a\\s+las|a\\s+la|sobre\\s+las|hacia\\s+las", unit: "h|hrs?|horas?", pm: "de\\s+la\\s+tarde|de\\s+la\\s+noche|p\\.?\\s?m\\.?", am: "de\\s+la\\s+ma[ñn]ana|a\\.?\\s?m\\.?" },
    de: { pre: "um|gegen|ab", unit: "uhr|h", pm: "abends|nachmittags", am: "morgens|vormittags|fr[üu]h" },
    fr: { pre: "vers|[àa]\\s+partir\\s+de", weak: "[àa]", unit: "h(?:eures?)?|heures?", pm: "du\\s+soir|de\\s+l'apr[èe]s-midi", am: "du\\s+matin" },
    pt: { pre: "[àa]s|por\\s+volta\\s+das", weak: "[àa]|ao", unit: "h(?:oras?)?|horas?", pm: "da\\s+tarde|da\\s+noite", am: "da\\s+manh[ãa]" },
    ar: { pre: "الساعة|في\\s+الساعة|عند\\s+الساعة", unit: "", pm: "مساءً|مساءا|مساء|م", am: "صباحًا|صباحا|صباح|ص" },
    it: { pre: "alle(?:\\s+ore)?|all['’]|verso\\s+le|ore", unit: "h", pm: "di\\s+sera|del\\s+pomeriggio", am: "di\\s+mattina|del\\s+mattino" },
    nl: { pre: "om|rond|vanaf", unit: "uur|u", pm: "'s\\s+avonds|'s\\s+middags", am: "'s\\s+ochtends|'s\\s+morgens" },
    pl: { pre: "o\\s+godz(?:inie|\\.)?|godz\\.?|ok\\.?\\s+godz\\.?", weak: "o|na", unit: "h", pm: "po\\s+po[łl]udniu|wieczorem", am: "rano" },
    ru: { pre: "к", weak: "в|во|на", unit: "ч(?:\\.|аса?|асов)?", pm: "вечера|дня", am: "утра|ночи" },
    uk: { pre: "об|о", weak: "на", unit: "год(?:\\.|ині|ина)?", pm: "вечора|дня", am: "ранку|ночі" },
    tr: { pre: "saat", unit: "['’]?(?:te|ta|de|da|e|a|ye|ya)", pm: "ak[şs]am", am: "sabah" },
    fa: { pre: "ساعت", unit: "", pm: "بعدازظهر|بعد\\s+از\\s+ظهر|عصر|شب", am: "صبح" },
    hi: { pre: "", unit: "बजे", periodFirst: true, pm: "दोपहर|शाम|रात", am: "सुबह" },
    vi: { pre: "lúc|vào\\s+lúc|vào", unit: "giờ|g|h", pm: "chiều|tối", am: "sáng" },
    ja: { cjk: true, pre: "", unit: "時", min: "分", half: "半", periodFirst: true, pm: "午後|夜|夕方", am: "午前|朝" },
    zh: { cjk: true, pre: "", unit: "点|點|时|時", min: "分", half: "半", periodFirst: true, pm: "下午|晚上|傍晚|中午", am: "上午|早上|凌晨" },
    zht: { cjk: true, pre: "", unit: "點|点|時|时", min: "分", half: "半", periodFirst: true, pm: "下午|晚上|傍晚|中午", am: "上午|早上|凌晨" },
    ko: { pre: "", unit: "시", min: "분", half: "반", periodFirst: true, pm: "오후|저녁|밤", am: "오전|아침|새벽" },
    cs: { pre: "ve?\\s+(?=\\d{1,2}[:.]\\d{2})|o\\s+(?=\\d)", weak: "v|ve|na", unit: "h|hod(?:\\.|in)?", pm: "ve[čc]er|odpoledne", am: "r[áa]no|dopoledne" },
    sv: { pre: "kl\\.?|klockan", unit: "", pm: "på\\s+kvällen|på\\s+eftermiddagen", am: "på\\s+morgonen" },
    da: { pre: "kl\\.?|klokken", unit: "", pm: "om\\s+aftenen|om\\s+eftermiddagen", am: "om\\s+morgenen" },
    hu: { pre: "", unit: "-?kor|\\s*[óo]rakor|\\s*[óo]ra", pm: "", am: "", periodFirst: true, pmPre: "d[ée]lut[áa]n|este", amPre: "reggel|d[ée]lel[őo]tt" },
    id: { pre: "jam|pukul|pkl\\.?", unit: "", pm: "sore|malam", am: "pagi" },
    th: { cjk: true, pre: "เวลา|ตอน", unit: "น\\.|นาฬิกา|โมง", pm: "", am: "", periodFirst: true, pmPre: "บ่าย", amPre: "" },
    el: { pre: "στις|κατά\\s+τις|γύρω\\s+στις", unit: "", pm: "μ\\.?μ\\.?|το\\s+βράδυ|το\\s+απόγευμα", am: "π\\.?μ\\.?|το\\s+πρωί" },
    ro: { pre: "la\\s+ora|ora|pe\\s+la", weak: "la", unit: "h", pm: "seara|după-amiaza", am: "dimineața|dimineata" },
    he: { pre: "בשעה|ב-?(?=\\d)", unit: "", pm: "בערב|אחר\\s+הצהריים|אחה\"צ", am: "בבוקר" },
    bg: { pre: "в\\s+часа|към|около", weak: "в|от", unit: "ч\\.?|часа", pm: "вечерта|следобед", am: "сутринта" },
    fi: { pre: "klo|kello", unit: "", pm: "illalla", am: "aamulla" },
  };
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
    const parts = s.split(/\s*(?:,|&|\band\b)\s*/i).filter(Boolean);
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
  /** Parse the content after "@". Returns {due, rule, len} or null. */
  function spDue(content, C) {
    const nowHm = hm(C.now);
    const rep = SP_REPEAT.exec(content);
    if (rep) {
      const R = (freq, interval, extra) => Object.assign({ freq, interval: interval || 1 }, extra || {}, { strategy: "strict", ends: { type: "never" } });
      let rule, first = C.today;
      const bare = rep[1] && rep[1].toLowerCase(), unit = rep[2] && rep[2].toLowerCase(), n = rep[3] ? +rep[3] : 1, iunit = rep[4] && rep[4].toLowerCase();
      const nextWdDate = wd => nextWd(C.today, wd, false);
      if (iunit) {
        const wd = spWd(iunit);
        if (wd >= 0 && !/^(days?|weeks?|months?|years?)$/.test(iunit)) { rule = R("week", n, { byDay: [wd] }); first = nextWdDate(wd); }
        else rule = R(spCycle(iunit), n, spCycle(iunit) === "week" ? { byDay: [C.today.getDay()] } : null);
      } else if (bare) rule = R(bare === "daily" ? "day" : bare === "weekly" ? "week" : bare === "monthly" ? "month" : "year", 1, bare === "weekly" ? { byDay: [C.today.getDay()] } : null);
      else if (/^(weekday|workday)s?$/.test(unit)) { rule = R("week", 1, { byDay: [1, 2, 3, 4, 5] }); first = firstOcc(rule, C.today); }
      else if (/^\d/.test(unit)) {
        const dom = parseInt(unit, 10); if (dom < 1 || dom > 31) return null;
        rule = R("month", 1, { byMonthDay: [dom] });
        for (let i = 0; i < 24; i++) { const c = new Date(C.today.getFullYear(), C.today.getMonth() + i, dom); if (c.getDate() === dom && c >= C.today) { first = c; break; } }
      } else if (/^(days?|weeks?|months?|years?)$/.test(unit)) rule = R(spCycle(unit), 1, spCycle(unit) === "week" ? { byDay: [C.today.getDay()] } : null);
      else { const wd = spWd(unit); if (wd < 0) return null; rule = R("week", 1, { byDay: [wd] }); first = nextWdDate(wd); }
      let len = rep[0].length, time = null;
      const lt = spLeadTime(content.slice(len), C);
      if (lt) { time = lt.time; len += lt.len; }
      // A start time that has already passed today moves the first occurrence a period ahead (SP):
      // daily → tomorrow, weekly/weekday rules → the next matching day, monthly/yearly → next month/year.
      if (time && ymd(first) === ymd(C.today) && time <= nowHm) {
        if (rule.freq === "day") first = addD(first, 1);
        else if (rule.byDay || rule.byMonthDay) first = firstOcc(rule, addD(C.today, 1));
        else if (rule.freq === "week") first = addD(first, 7 * (rule.interval || 1));
        else if (rule.freq === "month") first = addM(first, rule.interval || 1);
        else if (rule.freq === "year") first = addM(first, 12 * (rule.interval || 1));
      }
      return { rule, due: ymd(first) + (time ? "T" + time : ""), len };
    }
    const nth = SP_NTH.exec(content);
    if (nth && !(nth[2] && !/^[1-5]$/.test(nth[1]))) {
      const wd = spWd(nth[3]); if (wd < 0) return null;
      let len = nth[0].length, time = null;
      const lt = spLeadTime(content.slice(len), C);
      if (lt) { time = lt.time; len += lt.len; }
      const k = +nth[1]; if (k < 1 || k > 5) return { due: null, len };
      let d = nextWd(C.today, wd, false);
      // Today counts as the 1st occurrence until noon (SP), or until the given time has passed.
      if (ymd(d) === ymd(C.today) && (time ? time <= nowHm : nowHm >= "12:00")) d = addD(d, 7);
      d = addD(d, 7 * (k - 1));
      return { due: ymd(d) + (time ? "T" + time : ""), len };
    }
    const ht = SP_HTIME.exec(content);
    if (ht) {
      const h = +ht[1], m = +(ht[2] || 0); if (h > 23 || m > 59) return null;
      const time = `${pad(h)}:${pad(m)}`;
      let len = ht[0].length, day = time > nowHm ? C.today : addD(C.today, 1);
      const rest = content.slice(len), lead = rest.match(/^\s*/)[0].length;
      const dd = matchStart(DPof(C), rest.slice(lead), C);
      if (dd && !dd.val.time) { day = dd.val.date; len += lead + dd.len; }
      return { due: ymd(day) + "T" + time, len };
    }
    // Plain date phrase: longest leading run of words that reads as a date/time
    const words = [...content.matchAll(/\S+/g)];
    for (let k = Math.min(words.length, 6); k >= 1; k--) {
      const end = words[k - 1].index + words[k - 1][0].length;
      const v = parseDatePhrase(content.slice(0, end), C);
      if (v) return { due: ymd(v.date || resolveTimeOnly(v.time, C)) + (v.time ? "T" + v.time : ""), len: end };
    }
    const num = /^(\d+)(?=\s|$)/.exec(content);
    if (num && +num[1] <= 24) {
      const h = +num[1] % 24; const time = `${pad(h)}:00`;
      return { due: ymd(time > nowHm ? C.today : addD(C.today, 1)) + "T" + time, len: num[0].length };
    }
    return null;
  }

  /* ================= QuickAdd ================= */
  const STATUS_TOK = { inbox: "inbox", next: "next", waiting: "waiting", someday: "someday", reference: "reference", ref: "reference", done: "done", archived: "archived" };
  const TODOIST_P = { 1: 4, 2: 3, 3: 2, 4: 0 };
  const MW_PRIO = { low: 1, medium: 2, med: 2, high: 3, urgent: 4 };
  const ENERGY = { low: "low", med: "medium", medium: "medium", high: "high" };
  const UNIT_MIN = { m: 1, h: 60, d: 1440, w: 10080 };
  let ridN = 0;
  const rid = () => "rm" + Math.random().toString(36).slice(2, 8) + (ridN++).toString(36);
  const TOKCH = "/@#+!%*~^{";

  /** A duration ("1h30m", "1.5 hours", "45 min"; a bare number of minutes with allowBare) in whole minutes; null when
   * it does not parse or is not positive. */
  function parseDur(s, allowBare) {
    s = String(s).trim().toLowerCase();
    if (allowBare && /^\d+$/.test(s)) return +s || null;
    const m = /^(?:(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?$/.exec(s);
    if (!m || (!m[1] && !m[2])) return null;
    const v = Math.round((m[1] ? parseFloat(m[1]) * 60 : 0) + (m[2] ? +m[2] : 0));
    return v > 0 ? v : null;
  }

  /** The parse context from opts: now, today, week start, settings with their defaults, and the date / time patterns of
   * the chosen language. */
  function makeCtx(opts) {
    opts = opts || {};
    const now = opts.now instanceof Date ? opts.now : new Date();
    const settings = Object.assign({ detectDates: true, cleanDates: true, defaultDueTime: null, weekStart: 1 }, opts.settings || {});
    const lk = locKey(opts.lang || opts.locale || settings.lang);
    return { now, today: sod(now), ws: settings.weekStart == null ? 1 : settings.weekStart, settings, opts, DP: lk ? locPats(lk) : DATE_PATS, TP: lk ? locTimePats(lk) : TIME_PATS, cjk: !!(lk && LOC_WORDS[lk].cjk) };
  }

  /** A new rule with the personal defaults (parse options or S.settings): the strategy replaces "strict", the mode fills an unset one */
  function repeatDefaults(rule, opts) {
    opts = opts || {}; const s = opts.repeatStrategy || opts.defaultRepeatStrategy, m = opts.repeatMode || opts.defaultRepeatMode, o = Object.assign({}, rule);
    if (/^(strict|exact|fluid|defer)$/.test(s) && (o.strategy || "strict") === "strict") o.strategy = s;
    if (!o.mode && (m === "inPlace" || (m === "byDate" && o.strategy === "strict"))) o.mode = m;
    return o;
  }
  /** QuickAdd.parse: parse a quick-add line in the token style opts.mode (trellis, mindwtr, vikunja, todoist,
   * superprod, ticktick; see the header) against opts.projects, areas, people and settings. Returns {title, contexts,
   * tags, due, start, projectId or newProjectName, sectionId, areaId, priority, status, recurrence, reminders,
   * estimate, assignee, links, chips, warnings …}; tokens it uses leave the title. */
  function parse(text, opts) {
    opts = opts || {};
    const mode = ["trellis", "mindwtr", "vikunja", "todoist", "superprod", "ticktick"].includes(opts.mode) ? opts.mode : "trellis";
    const C = makeCtx(opts);
    // Sections store their heading as `title` (older data: `name`); read either.
    const projects = (opts.projects || []).map(p => (p && (p.sections || []).length ? Object.assign({}, p, { sections: p.sections.filter(Boolean).map(x => Object.assign({}, x, { name: x.title || x.name || "" })) }) : p));
    const areas = opts.areas || [], people = opts.people || [];
    const r = { title: "", contexts: [], tags: [], reminders: [], links: [], chips: [], warnings: [] };
    text = String(text == null ? "" : text);

    // Vikunja: wrapping the whole input in quotes disables parsing.
    if (mode === "vikunja") {
      const q = /^\s*"([\s\S]*)"\s*$/.exec(text);
      if (q) { r.title = q[1].trim(); return r; }
    }

    // Escapes: \@ \# \+ \! \% \/ (and \* \~ \^ \{) keep the literal character.
    const esc = [];
    let s = " " + text.replace(/\\([@#+!%/*~^{])/g, (m, ch) => { esc.push(ch); return String.fromCharCode(0xe000 + esc.length - 1); }).replace(/[\r\n\t]+/g, " ") + " ";
    const restore = str => str.replace(/[-]/g, c => esc[c.charCodeAt(0) - 0xe000]);
    const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/; // Japanese/Chinese: cutting a word out of "牛乳を明日買う" leaves no gap
    const splice = (a, b) => { s = s.slice(0, a) + (C.cjk && CJK.test(s[a - 1] || "") && CJK.test(s[b] || "") ? "" : " ") + s.slice(b); };
    const warn = w => r.warnings.push(w);
    const take = (re, fn) => { s = s.replace(re, (...m) => (fn(m) === false ? m[0] : " ")); };
    const addCtx = c => { c = c.toLowerCase().replace(/^@/, "").replace(/[./]+$/, ""); if (c && !r.contexts.includes(c)) r.contexts.push(c); };
    const addTag = c => { if (TW_VT.includes(String(c).replace(/^[#+]/, ""))) { warn(`+${String(c).replace(/^[#+]/, "")} is a virtual tag; it is computed, not set`); return; } c = c.toLowerCase().replace(/^#/, "").replace(/[./]+$/, ""); if (c && !r.tags.includes(c)) r.tags.push(c); };
    const findBy = (list, name) => {
      const n = norm(name); if (!n) return null;
      return list.find(x => norm(x.name) === n) || null;
    };
    const findProjectPrefix = name => { const n = norm(name); if (!n) return null; return projects.find(p => norm(p.name) === n) || projects.find(p => norm(p.name).startsWith(n)) || null; };
    // round 3 (bug 8): a virtual-tag name after # or + (#OVERDUE, +OVERDUE) is refused with the same warning in every
    // quick-add mode, before any mode reads # or + as a tag or a project: it never becomes a tag or a new project
    take(/(?<=\s)[#+]([A-Z]{2,})(?=\s)/g, mm => { if (!TW_VT.includes(mm[1])) return false; warn(`+${mm[1]} is a virtual tag; it is computed, not set`); });
    let explicitDue = false, dueVal = null, repeatRule = null, pendingRem = [];
    const setDue = v => { dueVal = v; explicitDue = true; };
    const valStr = (v, withDefault) => {
      const date = v.date || resolveTimeOnly(v.time, C);
      const time = v.time || (withDefault && C.settings.defaultDueTime) || null;
      return ymd(date) + (time ? "T" + time : "");
    };

    // Greedy sigil names: "+Multi Word Project" matches the longest existing name.
    const takeGreedy = (sigil, names, onMatch, onSingle) => {
      const re = new RegExp(`(?<=\\s)${escRe(sigil)}(?=[^\\s"])`, "g");
      let m;
      while ((m = re.exec(s))) {
        const at = m.index, rest = s.slice(at + 1), low = rest.toLowerCase();
        let best = null;
        names.forEach(n => { const nl = n.toLowerCase(); if (low.startsWith(nl) && /^(?:$|[\s,;:!?)]|\.(?:\s|$))/.test(rest.slice(nl.length)) && (!best || n.length > best.length)) best = n; });
        const word = (rest.match(/^\S+/) || [""])[0].replace(/[,;:!?.)]+$/, "");
        let len = best ? best.length : 0;
        if (!best) { best = names.find(n => norm(n) === norm(word)) || null; len = word.length; }
        if (best) { onMatch(best); splice(at, at + 1 + len); re.lastIndex = at; continue; }
        if (word && onSingle(word) !== false) { splice(at, at + 1 + word.length); re.lastIndex = at; continue; }
        re.lastIndex = at + 1;
      }
    };

    // Round 10 (Todoist bug 2): "#Launch the club newsletter" names that whole project when it exists (longest name wins),
    // so its words don't stay in the title; a single word after # still matches a name by its start, below.
    const hashProject = () => takeGreedy("#", projects.filter(p => /\s/.test(p.name)).map(p => p.name), n => { r.projectId = findBy(projects, n).id; delete r.newProjectName; }, () => false);
    // Round 10 (Todoist bug 3): "+Ann" assigns "Ann Lee" when exactly one person's first name is Ann.
    const byFirstName = w => { const hits = people.filter(n => norm(String(n).split(/\s+/)[0]) === norm(w)); return hits.length === 1 ? hits[0] : null; };

    // ---- shared helpers for date-valued tokens ----
    // Longest run of up to 6 words right at the start of `after` that reads as a date phrase.
    const readDate = after => {
      const words = []; const wr = /\S+/g; let w;
      while ((w = wr.exec(after)) && words.length < 6) {
        if (words.length && TOKCH.includes(w[0][0])) break;
        if (!words.length && w.index > 0) break; // value must follow directly
        words.push({ end: w.index + w[0].length, text: w[0] });
      }
      for (let k = words.length; k >= 1; k--) {
        const v = parseDatePhrase(after.slice(0, words[k - 1].end).replace(/[,;]$/, ""), C);
        if (v) return { v, end: words[k - 1].end, first: words[0].text };
      }
      return { v: null, end: 0, first: words.length ? words[0].text : "" };
    };
    // "/key:" token followed by a quoted value, a name from `names` (longest wins) or one word (underscores = spaces).
    const takeNamed = (key, names, onValue) => {
      const re = new RegExp(`(?<=\\s)/${key}:`, "gi"); let m;
      while ((m = re.exec(s))) {
        const at = m.index, vStart = at + m[0].length, rest = s.slice(vStart);
        let val = null, len = 0;
        const q = /^"([^"]+)"/.exec(rest);
        if (q) { val = q[1].trim(); len = q[0].length; }
        else {
          const low = rest.toLowerCase(); let best = null;
          (names || []).forEach(n => { const nl = String(n).toLowerCase(); if (nl && low.startsWith(nl) && /^(?:$|[\s,;:!?)])/.test(rest.slice(nl.length)) && (!best || n.length > best.length)) best = n; });
          if (best) { val = best; len = best.length; }
          else { const w = (rest.match(/^\S+/) || [""])[0]; val = w.replace(/_/g, " "); len = w.length; }
        }
        if (!val) { re.lastIndex = vStart; continue; }
        const raw = s.slice(at, vStart + len);
        splice(at, vStart + len); re.lastIndex = at;
        onValue(val, raw);
      }
    };
    let sectionReq = null, plannedVal = null, deadlineVal = null;
    const repMods = { start: null, until: null, count: null, period: null };
    // Tokens shared by every mode: /section:Name, /planned:<date>, /template:Name, {deadline}.
    const commonTokens = () => {
      takeNamed("section", [].concat(...projects.map(p => (p.sections || []).map(x => x.name))), (val, raw) => { sectionReq = { name: val, raw }; });
      takeNamed("template", (opts.templates || []).map(x => x.name), (val, raw) => {
        const list = opts.templates;
        if (list) { const t = list.find(x => norm(x.name) === norm(val)) || list.find(x => norm(x.name).startsWith(norm(val))); if (t) { r.templateId = t.id; r.templateName = t.name; } else { warn(`Unknown template "${val}"`); r.__putBack = (r.__putBack || []).concat([raw]); } }
        else r.templateName = val;
      });
      let m;
      const plRe = /(?<=\s)\/planned:/gi;
      while ((m = plRe.exec(s))) {
        const at = m.index, vStart = at + m[0].length, got = readDate(s.slice(vStart));
        if (!got.v) { warn(`Couldn't read the planned date "${got.first}"`); plRe.lastIndex = vStart; continue; }
        plannedVal = got.v; splice(at, vStart + got.end); plRe.lastIndex = at;
      }
      // Todoist deadline: {march 30}
      take(/(?<=\s)\{([^{}]+)\}/g, mm => { const v = parseDatePhrase(mm[1].trim(), C); if (!v) { warn(`Couldn't read the deadline "${mm[1].trim()}"`); return false; } deadlineVal = v; });
    };
    // Trellis mode: ^<date> = planned date ("I plan to do it on", does not hide the task).
    const caretPlanned = () => {
      let m; const re = /(?<=\s)\^(?=\S)/g;
      while ((m = re.exec(s))) {
        const at = m.index, got = readDate(s.slice(at + 1));
        if (!got.v) { re.lastIndex = at + 1; continue; }
        plannedVal = got.v; splice(at, at + 1 + got.end); re.lastIndex = at;
      }
    };
    // Repeat modifiers (Todoist): "starting <date>", "until/ending <date>", "for N times", "for N weeks".
    const repeatModifiers = () => {
      if (!repeatRule) return;
      let m;
      const dRe = /(?<=\s)(starting|starts|beginning|until|till|ending|ends)\s+(?:(?:on|from)\s+)?(?=\S)/gi;
      while ((m = dRe.exec(s))) {
        const at = m.index, vStart = at + m[0].length, got = readDate(s.slice(vStart));
        if (!got.v || !got.v.date && !/^start|^begin/i.test(m[1])) { dRe.lastIndex = vStart; continue; }
        if (/^(start|begin)/i.test(m[1])) repMods.start = got.v; else repMods.until = ymd(got.v.date);
        splice(at, vStart + got.end); dRe.lastIndex = at;
      }
      take(new RegExp(`(?<=\\s)for\\s+(${NUMW})\\s+(?:times|occurrences|x)(?=[\\s,.;]|$)`, "gi"), mm => { const n = toNum(mm[1]); if (!n) return false; repMods.count = n; });
      take(new RegExp(`(?<=\\s)for\\s+(${NUMW})\\s+(days?|weeks?|months?|years?)(?=[\\s,.;]|$)`, "gi"), mm => { const n = toNum(mm[1]); if (!n) return false; repMods.period = { n, unit: mm[2].toLowerCase().replace(/s$/, "") }; });
    };

    // ---- Mindwtr /key:value commands (native in mindwtr, aliases in trellis) ----
    const mindwtrCommands = () => {
      // /note: rest up to next " /word" token or end
      let m;
      const noteRe = /(?<=\s)\/note:/i;
      while ((m = noteRe.exec(s))) {
        const start = m.index, after = s.slice(start + m[0].length);
        const nx = after.search(/\s\/[a-z]/i);
        const val = (nx < 0 ? after : after.slice(0, nx)).trim();
        r.notes = r.notes ? r.notes + "\n" + val : val;
        splice(start, start + m[0].length + (nx < 0 ? after.length : nx));
      }
      take(/(?<=\s)\/link:(\S+)(?=\s)/gi, mm => { r.links.push({ title: mm[1].replace(/^https?:\/\//i, "").replace(/\/$/, ""), url: mm[1] }); });
      const keyRe = /(?<=\s)\/(due|start|review|area|energy|priority|estimate|duration|remind-due|remind-start):/gi;
      while ((m = keyRe.exec(s))) {
        const key = m[1].toLowerCase(), start = m.index, vStart = start + m[0].length, after = s.slice(vStart);
        if (key === "due" || key === "start" || key === "review") {
          const words = []; const wr = /\S+/g; let w;
          while ((w = wr.exec(after)) && words.length < 6) {
            if (words.length && TOKCH.includes(w[0][0])) break;
            if (!words.length && w.index > 0) break; // value must follow the colon directly
            words.push({ end: w.index + w[0].length, text: w[0] });
          }
          let got = null;
          for (let k = words.length; k >= 1 && !got; k--) {
            const v = parseDatePhrase(after.slice(0, words[k - 1].end), C);
            if (v) got = { v, end: words[k - 1].end };
          }
          if (!got) { warn(`Couldn't read the ${key} date "${words.length ? words[0].text : ""}"`); keyRe.lastIndex = vStart; continue; }
          if (key === "due") setDue(got.v);
          else if (key === "start") r.start = valStr(got.v, false);
          else r.reviewAt = valStr(got.v, false);
          splice(start, vStart + got.end); keyRe.lastIndex = start; continue;
        }
        const val = (after.match(/^\S+/) || [""])[0];
        let ok = true;
        if (key === "area") { const a = findBy(areas, val.replace(/_/g, " ")); if (a) r.areaId = a.id; else { warn(`Unknown area "${val}"`); ok = false; } }
        else if (key === "energy") { const e = ENERGY[val.toLowerCase()]; if (e) r.energy = e; else { warn(`Unknown energy "${val}" (use low, medium, high)`); ok = false; } }
        else if (key === "priority") { const p = MW_PRIO[val.toLowerCase()]; if (p) r.priority = p; else { warn(`Unknown priority "${val}" (use low, medium, high, urgent)`); ok = false; } }
        else if (key === "estimate" || key === "duration") { const d = parseDur(val, false); if (d) r.estimate = d; else { warn(`Couldn't read the estimate "${val}"`); ok = false; } }
        else { pendingRem.push({ kind: key, val, raw: m[0] + val }); }
        if (ok) { splice(start, vStart + val.length); keyRe.lastIndex = start; } else keyRe.lastIndex = vStart;
      }
    };
    const statusTokens = extra => {
      const words = Object.keys(STATUS_TOK).concat(extra || []).join("|");
      take(new RegExp(`(?<=\\s)\\/(${words})(?=\\s)`, "gi"), mm => {
        const v = mm[1].toLowerCase();
        if (v === "myday") r.myDay = ymd(C.today);
        else if (v === "focus") r.focused = true;
        else r.status = STATUS_TOK[v];
      });
    };
    // Repeat phrases anywhere ("every week", "daily", ...).
    const scanRepeat = () => {
      for (let i = 1; i < s.length; i++) {
        if (!/\s/.test(s[i - 1]) || /\s/.test(s[i])) continue;
        const m = REP_START.exec(s.slice(i));
        if (!m) continue;
        // the Taskwarrior frequency words count only at the end ("Pay rent quarterly", not "the quarterly report")
        if (TW_BARE_REP.test(m[0].trim()) && s.slice(i + m[0].length).trim()) continue;
        const rule = ruleFromPhrase(m[0]);
        if (rule) { repeatRule = rule; splice(i, i + m[0].length); return; }
      }
    };
    // Date and time phrases anywhere in the title.
    const scanDates = () => {
      if (!C.settings.detectDates) return;
      let date = null, time = null; const cuts = [];
      for (let i = 1; i < s.length; i++) {
        // Japanese/Chinese write no spaces, so date words may start anywhere (but not inside a Latin word or number).
        if (/\s/.test(s[i]) || (!/\s/.test(s[i - 1]) && (!C.cjk || /[A-Za-z0-9]/.test(s[i - 1])))) continue;
        const sub = s.slice(i);
        if (!date) { const d = matchStart(DPof(C), sub, C); if (d) { date = d.val; cuts.push([i, i + d.len]); i += d.len - 1; continue; } }
        if (!time) { const t = matchStart(TPof(C), sub, C); if (t) { time = t.val; cuts.push([i, i + t.len]); i += t.len - 1; continue; } }
      }
      // TickTick "Clean up date text" off: the recognised date words stay in the title (they still set the date).
      if (C.settings.cleanDates !== false || mode !== "ticktick") for (const [a, b] of cuts.reverse()) splice(a, b);
      if (!date && !time) return;
      if (explicitDue) return;
      setDue({ date: date ? date.date : null, time: time || (date && date.time) || null });
    };
    // Mindwtr: only a phrase at the very end of the text counts.
    const trailing = () => {
      if (!C.settings.detectDates || explicitDue) return;
      let work = s.trimEnd();
      let date = null, time = null, rep = null, cut = work.length;
      for (let k = 0; k < 4; k++) {
        if (!rep) {
          const m = REP_END.exec(work);
          if (m) { const rule = ruleFromPhrase(m[1]); if (rule) { rep = rule; work = work.slice(0, m.index + m[0].length - m[1].length).trimEnd(); cut = work.length; continue; } }
        }
        if (!time) { const t = matchEnd(TPof(C), work, C); if (t) { time = t.val; work = work.slice(0, t.start).trimEnd(); cut = work.length; continue; } }
        if (!date) { const d = matchEnd(DPof(C), work, C); if (d && !(d.val.time && time)) { date = d.val; work = work.slice(0, d.start).trimEnd(); cut = work.length; continue; } }
        break;
      }
      if (!date && !time && !rep) return;
      if (rep) repeatRule = rep;
      if (date || time) setDue({ date: date ? date.date : null, time: time || (date && date.time) || null });
      if (C.settings.cleanDates) s = s.slice(0, cut) + " ";
    };

    // ---- Super Productivity short syntax ----
    // Behaviour follows Super Productivity's short syntax (MIT, © Johannes Millan):
    // src/app/features/tasks/short-syntax.ts. Order: priority, time, due, project, tags.
    const superprod = () => {
      // p1/p2/p3 (lowercase, whole word, last wins) → priority 3/2/1
      take(/(?<=\s)p([1-3])(?=\s)/g, mm => { r.priority = { 1: 3, 2: 2, 3: 1 }[mm[1]]; });
      // time: "10m", "1h 30m" = estimate; "1h/2h" = spent today / estimate; "30m/" = spent today
      const tm = SP_TIME_RE.exec(s);
      if (tm) {
        const sum = str => Math.round(str.trim().split(/\s+/).filter(Boolean).reduce((a, x) => a + parseFloat(x) * (/h$/i.test(x) ? 60 : 1), 0));
        const slash = tm[0].includes("/");
        if (slash) { const v = sum(tm[1]); if (v > 0) r.timeSpentToday = v; if (tm[2]) { const e = sum(tm[2]); if (e > 0) r.estimate = e; } }
        else { const e = sum(tm[1]); if (e > 0) r.estimate = e; }
        splice(tm.index, tm.index + tm[0].length);
      }
      // due: "@…" up to the next + # @ ! ; an @ glued to a word (email) is ignored
      const dueRe = /(?<=\s)@([^+#@!]+)/g;
      let dm, dueTimeOnly = false;
      // A time-only token: "14:00", "2pm", "14h30" with nothing else
      const timeOnly = c => { const t = c.trim(); const h = SP_HTIME.exec(t); if (h && h[0].length === t.length) return `${pad(+h[1])}:${pad(+(h[2] || 0))}`; const lt = spLeadTime(t, C); return lt && lt.len === t.length ? lt.time : null; };
      while ((dm = dueRe.exec(s))) {
        const at = dm.index, content = dm[1];
        const got = spDue(content.trimEnd(), C);
        if (!got) { dueRe.lastIndex = at + 1; continue; }
        if (r.due) {
          // Second @ token (SP wiki: "@tomorrow @14:00"): merge a time into a date-only due date, or a date into a time-only one.
          const tOnly = timeOnly(content.slice(0, got.len));
          if (tOnly && r.due.length === 10) { r.due = r.due + "T" + tOnly; splice(at, at + 1 + got.len); }
          else if (dueTimeOnly && got.due && !tOnly) { r.due = got.due.slice(0, 10) + r.due.slice(10); dueTimeOnly = false; splice(at, at + 1 + got.len); }
          else dueRe.lastIndex = at + 1;
          continue;
        }
        if (got.rule) r.recurrence = got.rule;
        if (got.due) { r.due = got.due; dueTimeOnly = !!timeOnly(content.slice(0, got.len)); }
        splice(at, at + 1 + got.len);
        dueRe.lastIndex = at;
      }
      // +Project: existing projects only, at least 3 characters, shortest matching title wins
      const pm = /(?<=\s)\+(?!\s)((?:(?!(?<!\s)\s+(?:#|@|t?\d+[mh]\b)).)+)/.exec(s); // (?<!\s): the run of spaces is looked at once, from its start (fuzzing: seconds on long runs)
      if (pm) {
        const typed = pm[1].trimEnd();
        const list = projects.map(p => ({ p, words: p.name.trim().toLowerCase().split(/\s+/), sq: p.name.replace(/\s+/g, "").toLowerCase() })).sort((a, b) => a.p.name.length - b.p.name.length);
        const ends = [...typed.matchAll(/\S+/g)].map(x => x.index + x[0].length);
        const maxW = list.reduce((m, x) => Math.max(m, x.words.length), 0);
        const full = (x, w) => x.words.length === w.length && x.words.every((y, i) => y === w[i]);
        const part = (x, w) => w.length === 1 ? x.sq.startsWith(w[0]) : w.length <= x.words.length && w.every((y, i) => i === w.length - 1 ? x.words[i].startsWith(y) : x.words[i] === y);
        const find = fn => { for (let n = Math.min(ends.length, maxW); n > 0; n--) { const t = typed.slice(0, ends[n - 1]); if (t.replace(/\s+/g, "").length < 3) continue; const w = t.toLowerCase().split(/\s+/); const x = list.find(y => fn(y, w)); if (x) return { x, t }; } return null; };
        const hit = find(full) || find(part);
        if (hit) { r.projectId = hit.x.p.id; splice(pm.index, pm.index + 1 + hit.t.length); }
      }
      // #tag (no spaces, not glued to a word, not numeric-only)
      take(/(?<=\s)#([^+#@!\s]+)/g, mm => { if (/^\d+$/.test(mm[1])) return false; addTag(mm[1]); });
    };

    /* Round 10 (Taskwarrior gap 8): Taskwarrior attribute syntax in every quick-add mode, as `trellis add` reads it:
       project:Name (underscores = spaces; "Home.Garden" = Garden under Home), due:<date> (a deadline: the due date in every
       mode), priority:H|M|L (pri: too). A line that uses one of them is a Taskwarrior line, so "+word" is a tag there in
       every mode; without them, + keeps its meaning in the mode (project in Mindwtr, assignee in Todoist …). TickTick has
       no other use for +, so +word is a tag there always. */
    const twAttrTokens = () => {
      let tw = false;
      take(/(?<=\s)(?:project|proj):("[^"]+"|\S+)(?=\s)/gi, mm => {
        const v = mm[1].replace(/^"|"$/g, "").replace(/_/g, " ").trim(); if (!v) return false;
        const segs = v.split("."); const leaf = segs[segs.length - 1];
        const chain = segs.length > 1 ? projects.find(x => norm(x.name) === norm(leaf) && (!segs[segs.length - 2] || norm((projects.find(y => y.id === x.parentId) || {}).name || "") === norm(segs[segs.length - 2]))) : null;
        const pj = findBy(projects, v) || chain;
        if (pj) { r.projectId = pj.id; delete r.newProjectName; } else r.newProjectName = segs.length > 1 ? leaf : v;
        tw = true;
      });
      take(/(?<=\s)due:(\S+)(?=\s)/gi, mm => { const got = readDate(mm[1].replace(/_/g, " ")); if (!got.v) { warn(`Couldn't read the due date "${mm[1]}"`); return false; } deadlineVal = got.v; tw = true; });
      take(/(?<=\s)(?:priority|pri):(h|m|l|high|medium|med|low|none)?(?=\s)/gi, mm => { r.priority = { h: 3, high: 3, m: 2, med: 2, medium: 2, l: 1, low: 1, none: 0 }[lc(mm[1] || "none")]; tw = true; });
      if (tw || mode === "ticktick") take(/(?<=\s)\+([\p{L}\p{N}_\-/.]+)/gu, mm => addTag(mm[1]));
    };
    twAttrTokens();
    commonTokens();
    if (mode === "mindwtr") {
      mindwtrCommands();
      statusTokens();
      // Quoted names: +"X" !"X" @"x" #"x" %"X"
      take(/(?<=\s)([+!@#%])"([^"]+)"(?=[\s,;:!?.)]|$)/g, mm => {
        const v = mm[2].trim();
        if (mm[1] === "+") { const p = findBy(projects, v); if (p) r.projectId = p.id; else r.newProjectName = v; }
        else if (mm[1] === "!") { const a = findBy(areas, v); if (a) r.areaId = a.id; else { warn(`Unknown area "${v}"`); return false; } }
        else if (mm[1] === "@") addCtx(v);
        else if (mm[1] === "#") addTag(v);
        else r.assignee = v;
      });
      // A +Name that matches no project names a new one (Mindwtr capture creates it on save); a single word unless quoted.
      takeGreedy("+", projects.map(p => p.name), n => { r.projectId = findBy(projects, n).id; delete r.newProjectName; }, w => { if (!/^\p{L}/u.test(w) || r.projectId || r.newProjectName) return false; r.newProjectName = w; });
      takeGreedy("!", areas.map(a => a.name), n => { r.areaId = findBy(areas, n).id; }, w => { if (!/^\p{L}/u.test(w)) return false; warn(`Unknown area "${w}"`); return false; });
      takeGreedy("%", people, n => { r.assignee = n; }, w => { r.assignee = w; });
      take(/(?<=\s)@([\p{L}\p{N}_\-/.]+)/gu, mm => addCtx(mm[1]));
      take(/(?<=\s)#([\p{L}\p{N}_\-/.]+)/gu, mm => addTag(mm[1]));
      trailing();
    } else if (mode === "trellis") {
      mindwtrCommands();
      hashProject();
      if (!r.projectId) take(/(?<=\s)#([^\s#@+]+)/, mm => { const p = findProjectPrefix(mm[1]); if (p) r.projectId = p.id; else r.newProjectName = mm[1].replace(/_/g, " "); });
      take(/(?<=\s)@([\p{L}\p{N}_\-/]+)/gu, mm => addCtx(mm[1]));
      take(/(?<=\s)\+([\p{L}\p{N}_\-/]+)/gu, mm => addTag(mm[1]));
      take(/(?<=\s)[pP]([1-4])(?=\s)/, mm => { r.priority = TODOIST_P[mm[1]]; });
      take(/(?<=\s)\*(?=\s)/, () => { r.starred = true; });
      take(/(?<=\s)~(\S+)(?=\s)/g, mm => { const d = parseDur(mm[1], true); if (d) { r.estimate = d; return; } warn(`Couldn't read the estimate "~${mm[1]}"`); return false; });
      take(/(?<=\s)w(?:aiting)?:(\S+)(?=\s)/i, mm => { r.assignee = mm[1].replace(/_/g, " "); r.status = "waiting"; });
      statusTokens(["myday", "focus"]);
      take(/(?<=\s)!(low|med|medium|high)(?=\s)/i, mm => { r.energy = ENERGY[mm[1].toLowerCase()]; });
      take(/(?<=\s)r:(\S+)(?=\s)/gi, mm => { pendingRem.push({ kind: "r", val: mm[1], raw: mm[0] }); });
      caretPlanned();
      scanRepeat();
      repeatModifiers();
      scanDates();
    } else if (mode === "vikunja") {
      take(/(?<=\s)\*"([^"]+)"/g, mm => addTag(mm[1].trim()));
      take(/(?<=\s)\*([^\s"*]+)/g, mm => addTag(mm[1]));
      take(/(?<=\s)\+"([^"]+)"/g, mm => { const p = findBy(projects, mm[1]); if (p) r.projectId = p.id; else { warn(`Unknown project "${mm[1]}"`); return false; } });
      takeGreedy("+", projects.map(p => p.name), n => { r.projectId = findBy(projects, n).id; }, w => { warn(`Unknown project "${w}"`); return false; });
      take(/(?<=\s)@([^\s@]+)/g, mm => { if (r.assignee) { warn(`Only one assignee is supported; ignored "${mm[1]}"`); return; } r.assignee = mm[1]; });
      take(/(?<=\s)!([1-5])(?=\s)/, mm => { r.priority = +mm[1]; });
      scanRepeat();
      // Vikunja's default repeat mode adds the interval to the task's current dates ("exact").
      if (repeatRule && repeatRule.strategy !== "fluid" && !/^(strict|exact|fluid|defer)$/.test(opts.repeatStrategy)) repeatRule = Object.assign({}, repeatRule, { strategy: "exact" });
      repeatModifiers();
      scanDates();
    } else if (mode === "superprod") {
      // SP "!deadline" (opt-in in SP): "!friday" sets a hard deadline separate from the @ date.
      { let m; const re = /(?<=\s)!(?=\S)/g; while ((m = re.exec(s))) { const at = m.index, got = readDate(s.slice(at + 1)); if (!got.v) { re.lastIndex = at + 1; continue; } deadlineVal = got.v; splice(at, at + 1 + got.end); re.lastIndex = at; } }
      superprod();
    } else if (mode === "ticktick") {
      // TickTick smart recognition (behaviour from TickTick's help): ~List, ^Section, #tag, !high/!medium/!low/!none,
      // natural dates and times, and a time range ("3pm-4pm", "15:00-16:30") that blocks the time on the calendar.
      take(/(?<=\s)~"([^"]+)"/g, mm => { const p = findBy(projects, mm[1]); if (p) r.projectId = p.id; else { warn(`Unknown list "${mm[1]}"`); return false; } });
      takeGreedy("~", projects.map(p => p.name), n => { r.projectId = findBy(projects, n).id; }, w => { warn(`Unknown list "${w}"`); return false; });
      {
        const secs = r.projectId ? ((projects.find(x => x.id === r.projectId) || {}).sections || []).map(x => Object.assign({ pid: r.projectId }, x)) : [].concat(...projects.map(p => (p.sections || []).map(x => Object.assign({ pid: p.id }, x))));
        takeGreedy("^", secs.map(x => x.name), n => { const hits = secs.filter(x => x.name === n); if (hits.length === 1 || r.projectId) { r.sectionId = hits[0].id; r.projectId = hits[0].pid; } else warn(`Section "${n}" exists in several lists; add the list too`); }, w => { warn(`Unknown section "${w}"`); return false; });
      }
      take(/(?<=\s)!(high|medium|med|low|none)(?=\s)/gi, mm => { r.priority = { high: 3, medium: 2, med: 2, low: 1, none: 0 }[mm[1].toLowerCase()]; });
      take(/(?<=\s)#([\p{L}\p{N}_\-/.]+)/gu, mm => addTag(mm[1]));
      const TM = "(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|a|p)?", TM1 = "(\\d{1,2})(?:[:.](\\d{2}))?(?:\\s*(am|pm|a|p))?";
      take(new RegExp(`(?<=\\s)(?:from\\s+)?${TM1}\\s*(?:-|–|to|until)\\s*${TM}(?=[\\s,.;]|$)`, "gi"), mm => {
        const [, h1, m1, a1, h2, m2, a2] = mm;
        if (!a1 && !a2 && !m1 && !m2) return false; // "2-3" stays text
        const to24 = (h, ap) => { h = +h; if (!ap) return h; ap = ap[0].toLowerCase(); return ap === "p" ? (h % 12) + 12 : h % 12; };
        let s1 = to24(h1, a1 || a2) * 60 + +(m1 || 0); const s2 = to24(h2, a2 || a1) * 60 + +(m2 || 0);
        if (!a1 && a2 && s1 >= s2) s1 -= 12 * 60; // "11-1pm" → 11am to 1pm
        if (s1 < 0 || s2 > 24 * 60 || s2 <= s1 || +h1 > 24 || +h2 > 24) return false;
        r.__range = [s1, s2];
      });
      scanRepeat();
      repeatModifiers();
      scanDates();
    } else { // todoist
      hashProject();
      if (!r.projectId) take(/(?<=\s)#([^\s#@+]+)/, mm => { const p = findProjectPrefix(mm[1]); if (p) r.projectId = p.id; else r.newProjectName = mm[1].replace(/_/g, " "); });
      // "/Section" after "#Project": only names of that project's sections count (other "/words" stay in the title).
      if (r.projectId) { const pj = projects.find(x => x.id === r.projectId); const secs = (pj && pj.sections) || []; if (secs.length) takeGreedy("/", secs.map(x => x.name), n => { r.sectionId = (secs.find(x => x.name === n) || {}).id; }, () => false); }
      take(/(?<=\s)@([\p{L}\p{N}_\-/]+)/gu, mm => addTag(mm[1]));
      takeGreedy("+", people, n => { r.assignee = n; }, w => { r.assignee = byFirstName(w) || w.replace(/_/g, " "); });
      take(/(?<=\s)[pP]([1-4])(?=\s)/, mm => { r.priority = TODOIST_P[mm[1]]; });
      // Reminders: "!3pm", "!15:30", "!30 min before", "!1h before" (before the task's time)
      take(/(?<=\s)!(\d+)\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?)(\s+before)?(?=[\s,.;]|$)/gi, mm => { pendingRem.push({ kind: "r", val: mm[1] + mm[2][0].toLowerCase(), raw: mm[0], before: true }); });
      take(/(?<=\s)!(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})(?=[\s,.;]|$)/gi, mm => { pendingRem.push({ kind: "r", val: mm[1].replace(/\s+/g, "").toLowerCase(), raw: mm[0] }); });
      // Duration: "for 45 min", "for 1h", "for 1h 30m" (sets the estimate)
      take(/(?<=\s)for\s+(\d+(?:\.\d+)?\s*(?:h|hrs?|hours?|m|mins?|minutes?)(?:\s*\d+\s*(?:m|mins?|minutes?))?)(?=[\s,.;]|$)/gi, mm => { const d = parseDur(mm[1].replace(/\s+(?=[a-z])/gi, ""), false); if (!d) return false; r.estimate = d; });
      scanRepeat();
      repeatModifiers();
      scanDates();
    }

    // ---- resolve due + repeat ----
    if (repeatRule) r.recurrence = repeatRule;
    if (r.recurrence) r.recurrence = repeatDefaults(r.recurrence, opts);
    if (dueVal) r.due = valStr(dueVal, true);
    else if (repeatRule && repMods.start) {
      // "every monday starting dec 1": first occurrence on or after the start date
      const sd = repMods.start.date || resolveTimeOnly(repMods.start.time, C);
      const d = repeatRule.freq === "hour" ? sd : firstOcc(repeatRule, sd);
      r.due = valStr({ date: d, time: repMods.start.time || null }, true);
    } else if (repeatRule) {
      let d = firstOcc(repeatRule, C.today), time = null;
      if (repeatRule.freq === "hour") { const h = C.now.getHours() + 1; if (h > 23) d = addD(C.today, 1); time = `${pad(h % 24)}:00`; }
      r.due = valStr({ date: d, time }, true);
    }
    if (dueVal && repeatRule && !dueVal.date && dueVal.time) {
      // time-only + repeat: first occurrence at that time that is still ahead
      let d = firstOcc(repeatRule, C.today);
      if (ymd(d) === ymd(C.today) && dueVal.time <= hm(C.now)) d = firstOcc(repeatRule, addD(C.today, 1));
      r.due = ymd(d) + "T" + dueVal.time;
    }
    if (repeatRule && (repMods.until || repMods.count || repMods.period)) {
      const rr = r.recurrence = Object.assign({}, r.recurrence);
      if (repMods.count) { rr.ends = { type: "after", count: repMods.count }; rr.occurrence = 1; }
      else if (repMods.until) rr.ends = { type: "on", date: repMods.until };
      else {
        const base = toDate((r.due || ymd(C.today)).slice(0, 10)); const n = repMods.period.n, u = repMods.period.unit;
        const end = u === "day" ? addD(base, n) : u === "week" ? addD(base, 7 * n) : u === "month" ? addM(base, n) : addM(base, 12 * n);
        rr.ends = { type: "on", date: ymd(addD(end, -1)) };
      }
    }
    // Deadline ({date} in every mode, !date in superprod): the deadline is the due date; an ordinary date then becomes the planned date.
    if (deadlineVal) {
      if (r.due && !plannedVal) plannedVal = toDate(r.due) && { date: sod(toDate(r.due)), time: r.due.length > 10 ? r.due.slice(11, 16) : null };
      r.due = valStr(deadlineVal, true);
    }
    // Todoist's ordinary date and Super Productivity's @date are "do dates": they become the planned date, and only a
    // deadline token sets due. Repeating tasks keep the date as due, because repeats advance the due date.
    if ((opts.plainDate === "due" || opts.plainDate === "planned" ? opts.plainDate === "planned" : mode === "todoist" || mode === "superprod") && !deadlineVal && !plannedVal && r.due && !r.recurrence) {
      plannedVal = mode === "todoist" && dueVal ? dueVal : { date: sod(toDate(r.due)), time: r.due.length > 10 ? r.due.slice(11, 16) : null };
      delete r.due;
    }
    if (plannedVal) r.planned = valStr(plannedVal, mode === "todoist");
    // Section: within the chosen project, or the one project that has a section of that name.
    if (sectionReq) {
      const want = norm(sectionReq.name), secsOf = p => (p && p.sections) || [];
      const pick = list => list.find(x => norm(x.name) === want) || list.find(x => norm(x.name).startsWith(want));
      if (r.projectId) { const sec = pick(secsOf(projects.find(p => p.id === r.projectId))); if (sec) r.sectionId = sec.id; else { warn(`Unknown section "${sectionReq.name}" in this project`); r.__putBack = (r.__putBack || []).concat([sectionReq.raw]); } }
      else {
        let hits = []; projects.forEach(p => { const sec = secsOf(p).find(x => norm(x.name) === want); if (sec) hits.push([p, sec]); });
        if (!hits.length) projects.forEach(p => { const sec = secsOf(p).find(x => norm(x.name).startsWith(want)); if (sec) hits.push([p, sec]); });
        if (hits.length === 1) { r.projectId = hits[0][0].id; r.sectionId = hits[0][1].id; }
        else { warn(hits.length ? `Section "${sectionReq.name}" exists in several projects; add the project too` : `Unknown section "${sectionReq.name}"`); r.__putBack = (r.__putBack || []).concat([sectionReq.raw]); }
      }
    }

    // TickTick time range: start and end on the typed day (today if none); the task is due that day.
    if (r.__range) {
      const [a, b] = r.__range; delete r.__range;
      const day = r.due ? r.due.slice(0, 10) : ymd(C.today), hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
      r.start = `${day}T${hhmm(a)}`; r.end = `${day}T${hhmm(b)}`; r.estimate = b - a; r.due = day;
    }
    // ---- reminders ----
    const dueTimed = r.due && r.due.length > 10, startTimed = r.start && r.start.length > 10;
    const putBack = [];
    for (const p of pendingRem) {
      if (p.kind === "r") {
        const v = p.val.toLowerCase(); let m;
        if (v === "due") { if (!dueTimed) warn("r:due needs a due date with a time"); r.reminders.push({ id: rid(), type: "rel", anchor: "due", offsetMin: 0 }); continue; }
        if ((m = /^(\d+)([mhdw])$/.exec(v))) {
          const off = +m[1] * UNIT_MIN[m[2]];
          if (dueTimed) r.reminders.push({ id: rid(), type: "rel", anchor: "due", offsetMin: -off });
          else if (p.before && r.planned && r.planned.length > 10) { const t = new Date(toDate(r.planned).getTime() - off * 60000); r.reminders.push({ id: rid(), type: "abs", at: ymd(t) + "T" + hm(t) }); } // Todoist "!30 min before" a dated (planned) task
          else { const t = new Date(C.now.getTime() + off * 60000); r.reminders.push({ id: rid(), type: "abs", at: ymd(t) + "T" + hm(t) }); }
          continue;
        }
        const t = matchStart(TPof(C), v, C);
        if (t && t.len === v.length) {
          let day = r.due ? toDate(r.due.slice(0, 10)) : r.planned ? toDate(r.planned.slice(0, 10)) : resolveTimeOnly(t.val, C);
          r.reminders.push({ id: rid(), type: "abs", at: ymd(day) + "T" + t.val });
          continue;
        }
        warn(`Couldn't read the reminder "${p.raw.trim()}"`); putBack.push(p.raw); continue;
      }
      const m = /^(\d+)([mhdw])$/i.exec(p.val);
      if (p.kind === "remind-due") {
        if (!m) { warn(`Couldn't read the due reminder "${p.val}"`); putBack.push(p.raw); continue; }
        const off = +m[1] * UNIT_MIN[m[2].toLowerCase()];
        if (off === 0) { r.chips.push({ kind: "remind", label: "No due reminder" }); continue; }
        if (off > 10080) { warn("Due reminders can be at most 7 days before"); putBack.push(p.raw); continue; }
        if (!dueTimed) { warn("/remind-due needs a due date with a time"); putBack.push(p.raw); continue; }
        r.reminders.push({ id: rid(), type: "rel", anchor: "due", offsetMin: -off });
      } else {
        if (m && +m[1] === 0) { r.chips.push({ kind: "remind", label: "No start reminder" }); continue; }
        if (!m || m[2].toLowerCase() !== "m" || ![5, 15, 30, 60].includes(+m[1])) { warn("Start reminders can be 5, 15, 30 or 60 minutes (e.g. /remind-start:30m)"); putBack.push(p.raw); continue; }
        if (!startTimed) { warn("/remind-start needs a start date with a time"); putBack.push(p.raw); continue; }
        r.reminders.push({ id: rid(), type: "rel", anchor: "start", offsetMin: -+m[1] });
      }
    }

    if (r.__putBack) { putBack.push(...r.__putBack); delete r.__putBack; }
    r.title = restore((s + " " + putBack.join(" ")).replace(/\s+/g, " ").trim());
    if (r.notes != null) r.notes = restore(r.notes);
    r.links.forEach(l => { l.url = restore(l.url); l.title = restore(l.title); });
    r.contexts = r.contexts.map(restore); r.tags = r.tags.map(restore);
    if (r.assignee) r.assignee = restore(r.assignee);

    // ---- chips (deterministic order) ----
    const ch = [];
    const nameOf = (list, id) => (list.find(x => x.id === id) || {}).name;
    if (r.projectId) ch.push({ kind: "project", label: nameOf(projects, r.projectId) });
    if (r.newProjectName) ch.push({ kind: "project", label: `${r.newProjectName} (new project)` });
    if (r.areaId) ch.push({ kind: "area", label: nameOf(areas, r.areaId) });
    if (r.sectionId) { const pj = projects.find(p => p.id === r.projectId); const sec = pj && (pj.sections || []).find(x => x.id === r.sectionId); if (sec) ch.push({ kind: "section", label: "/" + sec.name }); }
    if (r.due) ch.push({ kind: "due", label: (deadlineVal ? "Deadline " : "") + fmtWhen(r.due, C) });
    if (r.planned) ch.push({ kind: "planned", label: "Planned " + fmtWhen(r.planned, C) });
    if (r.start) ch.push({ kind: "start", label: "Start " + fmtWhen(r.start, C) });
    if (r.reviewAt) ch.push({ kind: "review", label: "Review " + fmtWhen(r.reviewAt, C) });
    if (r.recurrence) { const e = r.recurrence.ends || {}; ch.push({ kind: "repeat", label: describeRule(r.recurrence) + (e.type === "on" ? `, until ${fmtWhen(e.date, C)}` : e.type === "after" ? `, ${e.count} times` : "") }); }
    if (r.templateName) ch.push({ kind: "template", label: "Template: " + r.templateName });
    if (r.priority != null) ch.push({ kind: "priority", label: PRIO[r.priority] || String(r.priority) });
    if (r.starred) ch.push({ kind: "starred", label: "Important" });
    if (r.myDay) ch.push({ kind: "myday", label: "My Day" });
    if (r.focused) ch.push({ kind: "focused", label: "Focus" });
    r.contexts.forEach(c => ch.push({ kind: "context", label: "@" + c }));
    r.tags.forEach(c => ch.push({ kind: "tag", label: "#" + c }));
    if (r.assignee) ch.push({ kind: "person", label: (r.status === "waiting" ? "Waiting for " : "") + r.assignee });
    if (r.estimate) ch.push({ kind: "estimate", label: fmtDur(r.estimate) });
    if (r.timeSpentToday) ch.push({ kind: "spent", label: "Spent today " + fmtDur(r.timeSpentToday) });
    if (r.energy) ch.push({ kind: "energy", label: r.energy[0].toUpperCase() + r.energy.slice(1) + " energy" });
    r.reminders.forEach(m => ch.push({ kind: "remind", label: m.type === "abs" ? fmtWhen(m.at, C) : m.offsetMin === 0 ? `At ${m.anchor} time` : `${fmtOffset(m.offsetMin)} before ${m.anchor}` }));
    if (r.status && !(r.status === "waiting" && r.assignee)) ch.push({ kind: "status", label: STATUS_LABEL[r.status] });
    if (r.notes) ch.push({ kind: "note", label: r.notes.length > 30 ? r.notes.slice(0, 29) + "…" : r.notes });
    r.links.forEach(l => ch.push({ kind: "link", label: l.title }));
    r.chips = ch.concat(r.chips);
    return r;
  }

  /* ---------- batch ---------- */
  const MARKER = /^(?:[-*•]\s+|\d+[.)]\s+|\[[ xX]?\]\s+)+/;
  /** Parse pasted text as several tasks: one per non-empty line (list markers removed), indentation making subtasks
   * ({line, depth, parent, parsed}). In mindwtr mode text with a blank line is one task. */
  function parseBatch(text, opts) {
    opts = opts || {};
    const raw = String(text || "").replace(/\r\n?/g, "\n");
    if (opts.mode === "mindwtr") {
      const lines = raw.split("\n");
      const nonEmpty = lines.map(l => l.trim().replace(MARKER, "").trim()).filter(Boolean);
      if (!nonEmpty.length) return [];
      if (/\n[ \t]*\n/.test(raw.trim())) { const line = nonEmpty.join(" "); return [{ line, depth: 0, parent: null, parsed: parse(line, opts) }]; }
      // otherwise one task per line; indentation still makes subtasks (a Trellis feature in every token style)
    }
    const out = [], stack = []; // stack of {indent, index}
    raw.split("\n").forEach(l => {
      if (!l.trim()) return;
      const lead = l.match(/^[ \t]*/)[0];
      const indent = lead.replace(/\t/g, "    ").length;
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const depth = stack.length, parent = depth ? stack[stack.length - 1].index : null;
      const line = l.trim().replace(MARKER, "").trim();
      if (!line) return;
      stack.push({ indent, index: out.length });
      out.push({ line, depth, parent, parsed: parse(line, opts) });
    });
    return out;
  }

  /* ---------- help ---------- */
  const DATE_HELP = [
    ["today · tomorrow · friday · next week", "Due date (also: tonight, this weekend, later this week, next month, end of month)"],
    ["in 3 days · in two weeks · in an hour", "Relative due date"],
    ["Feb 17 · 17th · 2026-03-15 · 26.06. · 17/02/2026", "Specific date"],
    ["at 5pm · 17:00", "Time of day"],
    ["every day · every 2 weeks · every mon, thu · every 15th · every last friday", "Repeat (add “after completion” to repeat from completion)"],
    ["every! 3 days", "Repeat counted from the completion date"],
    ["… starting dec 1 · until mar 1 · for 5 times", "When a repeat starts and ends"],
  ];
  const COMMON_HELP = [
    ["/section:Name · /section:\"Two words\"", "Section of the project"],
    ["/planned:friday", "Planned date (when you plan to do it; doesn't hide the task)"],
    ["{march 30}", "Deadline (due); an ordinary date then becomes the planned date"],
    ["/template:Name", "Create from a saved template"],
  ];
  /** The quick-add help rows [token, meaning] for a token style (mode); the date and shared rows come last. */
  function help(mode) {
    if (mode === "ticktick") return TICKTICK_HELP.concat(DATE_HELP, COMMON_HELP);
    if (mode === "mindwtr") return [
      ["@context · @work/meetings · @\"two words\"", "Context (nested with /)"],
      ["#tag · #\"two words\"", "Tag"],
      ["+Project · +Multi Word · +\"Project\"", "Existing project (longest name wins)"],
      ["!Area · !\"Area Name\" · /area:Name", "Area"],
      ["%Person · %\"Full Name\"", "Assigned to"],
      ["/due:friday · /due:tomorrow 3pm", "Due date"],
      ["/start:monday · /review:next week", "Start / review date"],
      ["/remind-due:1d · /remind-start:30m", "Reminder before a timed due/start (0m = off)"],
      ["/priority:low|medium|high|urgent", "Priority"],
      ["/energy:low|medium|high", "Energy"],
      ["/estimate:45m · /estimate:1h30m", "Time estimate (alias /duration:)"],
      ["/note:text", "Description (up to the next /command)"],
      ["/link:https://…", "Attach a link"],
      ["/inbox /next /waiting /someday /reference /done /archived", "Status"],
      ["… Jun 23 6pm", "A date at the very end becomes the due date"],
      ["\\@ \\# \\+ \\! \\% \\/", "Keep the symbol as text"],
    ].concat(COMMON_HELP);
    if (mode === "vikunja") return [
      ["*label · *\"multi word\"", "Label (created if missing)"],
      ["+Project · +\"Office Move\"", "Existing project"],
      ["@user", "Assignee"],
      ["!1 … !5", "Priority (1 low – 5 do now)"],
    ].concat(DATE_HELP, [["\"Whole title in quotes\"", "Skip parsing"], ["Indent lines", "Subtasks when adding several lines"]], COMMON_HELP);
    if (mode === "superprod") return [
      ["10m · 1h 30m · t30m", "Time estimate"],
      ["1h/2h · 30m/", "Time spent today / estimate"],
      ["@tomorrow · @friday · @4pm · @14h30 · @tomorrow 19:00", "Due date and time"],
      ["@2monday", "The second Monday from today"],
      ["@daily 6am · @every friday · @every 2 weeks · @every 15th · @every weekday", "Repeat"],
      ["#tag", "Tag"],
      ["+Pro", "Existing project (3+ characters, shortest match wins)"],
      ["p1 · p2 · p3", "Priority (p1 = high)"],
      ["!friday", "Deadline (the @ date then becomes the planned date)"],
    ].concat(COMMON_HELP);
    if (mode === "todoist") return [
      ["#Project", "Project (created if missing)"],
      ["@label", "Label"],
      ["+person", "Assignee"],
      ["p1 · p2 · p3 · p4", "Priority (p1 = urgent)"],
      ["#Project /Section", "Section of that project"],
      ["for 45 min · for 1h", "Duration (time estimate)"],
    ].concat(DATE_HELP, COMMON_HELP);
    return [
      ["#Project", "Project (prefix match, new if unknown)"],
      ["@context", "Context"],
      ["+label", "Tag"],
      ["p1 · p2 · p3 · p4", "Priority (p1 = urgent)"],
      ["*", "Important"],
      ["~30m · ~2h", "Time estimate"],
      ["!low · !med · !high", "Energy"],
      ["w:Name", "Waiting for someone"],
      ["/next /someday /ref /waiting /inbox", "Status"],
      ["/myday", "Add to My Day"],
      ["r:9am · r:30m · r:due", "Reminder"],
      ["^friday · ^tomorrow 3pm", "Planned date"],
      ["/due:… /start:… /note:… /priority:…", "Mindwtr-style commands also work"],
    ].concat(DATE_HELP, COMMON_HELP);
  }

  const TICKTICK_HELP = [
    ["~List", "List (project)"],
    ["^Section", "Section of the list"],
    ["#tag", "Tag"],
    ["!high · !medium · !low · !none", "Priority"],
    ["tomorrow 3pm · next fri", "Date and time"],
    ["3pm-4pm · 15:00-16:30", "Time range: start and end on that day"],
    ["every monday · daily", "Repeat"],
  ];
  /** Parse a whole date field value (every Taskwarrior form too) to "YYYY-MM-DD[THH:MM]", or null; extra.baseDue for
   * relative forms like due-3d. */
  const parseDate = (text, now, settings, extra) => { // a whole value (date fields): every Taskwarrior form counts; extra.baseDue for "due-3d"
    const C = makeCtx(Object.assign({ now, settings, whole: true }, extra || {}));
    const v = parseDatePhrase(text, C);
    if (!v) return null;
    return ymd(v.date || resolveTimeOnly(v.time, C)) + (v.time ? "T" + v.time : "");
  };

  const QuickAddApi = { parse, parseBatch, help, parseDate, describeRule, repeatDefaults, twDate: (text, now, settings, extra) => twValue(text, makeCtx(Object.assign({ now, settings, whole: true }, extra || {}))), twDuration: twDur };

  /* ================= Filter ================= */
  const isDone = t => t.status === "done" || t.status === "archived";
  const lc = s => String(s == null ? "" : s).toLowerCase();
  const hier = (list, v) => (list || []).some(x => { x = lc(x); return x === v || x.startsWith(v + "/"); });
  // Word searches read the title, the notes and the comment texts (Taskwarrior: descriptions and annotations; gap #8).
  const textOf = t => lc((t.title || "") + " " + (t.notes || "") + ((t.comments || []).length ? " " + t.comments.map(c => (c && c.text) || "").join(" ") : ""));

  /** Round 11 (Taskwarrior bug 5): the ids of the project a dotted path names ("home.garden" = Garden under Home), as
   * Taskwarrior and the CLI read it: the first name from the top level (else any level), each next name a child of the
   * one before. Empty when nothing matches. */
  function projectPath(F, path) {
    const segs = path.split(".").map(x => x.trim()).filter(Boolean); if (segs.length < 2) return [];
    const ids = Object.keys(F.projects), named = (id, n) => { const p = F.projects[id]; return !!p && (lc(p.name) === n || norm(p.name) === norm(n)); };
    let cur = ids.filter(id => named(id, segs[0]) && !(F.projects[id].parentId && F.projects[F.projects[id].parentId]));
    if (!cur.length) cur = ids.filter(id => named(id, segs[0]));
    for (const n of segs.slice(1)) cur = ids.filter(id => named(id, n) && cur.includes(F.projects[id].parentId));
    return cur;
  }
  /** The filter context from ctx: now, today, projects, areas, sections, week start, mode, includeNulls,
   * planned-overdue, task lookups for Taskwarrior terms and the Plane context. */
  function fctx(ctx) {
    ctx = ctx || {};
    const now = ctx.now instanceof Date ? ctx.now : new Date();
    return { tasksCtx: ctx.tasks ? { byId: ctx.tasks, activeId: ctx.activeId || null, activeIds: ctx.activeIds || null, shortIds: ctx.shortIds || null } : null, now, today: sod(now), T: ymd(now), projects: ctx.projects || {}, areas: ctx.areas || {}, sections: ctx.sections || {}, includeNulls: !!ctx.includeNulls, ws: ctx.weekStart == null ? 1 : ctx.weekStart, mode: ctx.mode || "trellis", vs: ctx.vs || null, plannedOverdue: ctx.plannedOverdue == null ? ctx.mode === "todoist" : !!ctx.plannedOverdue,
      plane: ctx.plane || (planeContext ? planeContext() : null) || {} };
  }
  /* Plane fields (state, stateGroup, cycle, module, estimate, type, assignees = me): the app installs a context provider with
     Filter.setContext(fn → {stateOf(t) → {name, group} | null, cycles: [{id, name, status}], modules: [{id, name}], types: [{id, name}],
     typeOf(t) → id | null, me}); a ctx.plane passed to compile() wins (tests). */
  let planeContext = null;
  // Project ids matching a name or id, plus all their descendants.
  function projectIds(F, v) {
    const val = lc(v).trim(), ids = new Set();
    Object.keys(F.projects).forEach(id => { const p = F.projects[id]; if (lc(id) === val || lc(p.name) === val || norm(p.name) === norm(val)) ids.add(id); });
    if (!ids.size && val.includes(".")) projectPath(F, val).forEach(id => ids.add(id));
    let grew = true;
    while (grew) { grew = false; Object.keys(F.projects).forEach(id => { const p = F.projects[id]; if (!ids.has(id) && p.parentId && ids.has(p.parentId)) { ids.add(id); grew = true; } }); }
    return ids;
  }

  const VK_FIELDS = ["done", "priority", "percentDone", "dueDate", "plannedDate", "startDate", "endDate", "doneAt", "created", "updated", "reminders", "labels", "project", "assignees", "title", "description", "state", "stateGroup", "cycle", "module", "estimate", "type"];
  const VK_ALIAS = {};
  VK_FIELDS.forEach(f => { VK_ALIAS[f.toLowerCase()] = f; VK_ALIAS[f.replace(/[A-Z]/g, c => "_" + c.toLowerCase())] = f; });
  Object.assign(VK_ALIAS, { assignee: "assignees", modules: "module", label: "labels", points: "estimate", due: "dueDate", start: "startDate", state_group: "stateGroup", group: "stateGroup" });
  const STATE_GROUPS = ["backlog", "unstarted", "started", "completed", "cancelled"];
  const MW_KEYS = ["status", "context", "tag", "assigned", "person", "project", "area", "location", "where", "id", "due", "planned", "start", "created", "updated", "review"];

  // Todoist phrases ("due before: …", "date: …", "assigned to: …") would otherwise look like Mindwtr key:value terms.
  const TODOIST_PHRASE = /(?:^|[\s(!&|,])(?:(?:date|due|deadline|created)\s+(?:before|after)\s*:|date\s*:|assigned\s+(?:to|by)\s*:)[^&|()!,]*/gi;
  const TODOIST_WORD = /^(?:p[1-4]|search|energy|planned)$/i;
  /** Pick a query's filter dialect: "vikunja" for && / ||, field comparisons or any other word = value (so an unknown
   * field is reported), "mindwtr" for key: terms, %person, OR or -negation, Taskwarrior terms joined by spaces count as
   * mindwtr too; else "trellis". */
  function dialect(q) {
    q = String(q || "");
    if (/&&|\|\|/.test(q)) return "vikunja";
    q = q.replace(TODOIST_PHRASE, " ");
    const fields = Object.keys(VK_ALIAS).join("|");
    if (new RegExp(`(?:^|[\\s(])(?:${fields})\\s*(?:!=|>=|<=|=|>|<|(?<=\\s)(?:like|in|not\\s+in)\\s)`, "i").test(q)) return "vikunja";
    // near-miss field names still pick the dialect so validate() can say "Did you mean …?"
    const cmp = /(?:^|[\s(])([a-zA-Z_]+)\s*(?:!=|>=|<=|=|>|<)/g; let m;
    while ((m = cmp.exec(q))) if (!/^time$/i.test(m[1]) && suggest(m[1], VK_FIELDS)) return "vikunja";
    // any other "word = value" names a field the app doesn't have: the Vikunja parser reports "Unknown field" instead of a silent text search
    cmp.lastIndex = 0;
    while ((m = cmp.exec(q))) if (!/^time$/i.test(m[1]) && !TODOIST_WORD.test(m[1])) return "vikunja";
    const kv = /(?:^|\s)-?([a-zA-Z]+):/g;
    while ((m = kv.exec(q))) if (!/^(energy|search)$/i.test(m[1]) && suggest(m[1].toLowerCase(), MW_KEYS)) return "mindwtr";
    if (new RegExp(`(?:^|\\s)-?(?:${MW_KEYS.join("|")}):`, "i").test(q) || /(?:^|\s)-?%\S/.test(q) || /\sOR\s/.test(q) || /(?:^|\s)-[@#\w"]/.test(q)) return "mindwtr";
    // round 2: Taskwarrior terms (attr:value, attr.mod:value, +VIRTUAL) joined by spaces mean AND, as in the Mindwtr dialect
    // ("+work priority:H", a context's filter); queries with the trellis operators & | ! ( ) keep that dialect
    if (/\s/.test(q.trim()) && !/[&|!()]/.test(q.replace(/"[^"]*"?/g, "")) && (new RegExp(`(?:^|\\s)(?:${Object.keys(TW_ATTR).join("|")})(?:\\.[a-z]+)?:`, "i").test(q) || /(?:^|\s)\+[A-Z]{2,}(?=\s|$)/.test(q))) return "mindwtr";
    return "trellis";
  }

  /* ---- vikunja date math ---- */
  function dateMath(v, F) {
    const s = String(v).trim();
    let base, rest;
    if (/^now/.test(s)) { base = new Date(F.now.getTime()); rest = s.slice(3); }
    else {
      const i = s.indexOf("||");
      if (i >= 0) { base = toDate(s.slice(0, i)); rest = s.slice(i + 2); }
      else { base = toDate(s); rest = ""; }
    }
    if (!base) { const tw = twValue(s, makeCtx({ now: F.now, settings: { weekStart: F.ws }, whole: true })); return tw ? toDate(tw) : null; }
    const re = /([+-])(\d+)([smhdwMy])|\/([smhdwMy])/y;
    let m, pos = 0, d = new Date(base.getTime());
    while (pos < rest.length) {
      re.lastIndex = pos; m = re.exec(rest);
      if (!m) return null;
      pos = re.lastIndex;
      if (m[1]) {
        const n = (m[1] === "-" ? -1 : 1) * +m[2], u = m[3];
        if (u === "s") d = new Date(d.getTime() + n * 1000);
        else if (u === "m") d = new Date(d.getTime() + n * 60000);
        else if (u === "h") d = new Date(d.getTime() + n * 3600000);
        else if (u === "d") d = addD(d, n);
        else if (u === "w") d = addD(d, 7 * n);
        else if (u === "M") d = addM(d, n);
        else d = addM(d, 12 * n);
      } else {
        const u = m[4];
        if (u === "s") d.setMilliseconds(0);
        else if (u === "m") d.setSeconds(0, 0);
        else if (u === "h") d.setMinutes(0, 0, 0);
        else if (u === "d") d = sod(d);
        else if (u === "w") d = startOfWeek(d, F.ws);
        else if (u === "M") d = new Date(d.getFullYear(), d.getMonth(), 1);
        else d = new Date(d.getFullYear(), 0, 1);
      }
    }
    return d;
  }

  /* ---- vikunja parser ---- */
  function vkTokenize(q) {
    const toks = []; let i = 0;
    while (i < q.length) {
      const c = q[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "(" || c === ")" || c === ",") { toks.push({ t: c }); i++; continue; }
      if (q.startsWith("&&", i)) { toks.push({ t: "&&" }); i += 2; continue; }
      if (q.startsWith("||", i)) { toks.push({ t: "||" }); i += 2; continue; }
      const op = ["!==", "==", "!=", ">=", "<=", "=", ">", "<"].find(o => q.startsWith(o, i)); // == / !== exact (round 2)
      if (op) { toks.push({ t: "op", v: op }); i += op.length; continue; }
      if (c === '"' || c === "'") {
        const j = q.indexOf(c, i + 1);
        if (j < 0) { toks.push({ t: "str", v: q.slice(i + 1), unterminated: true }); break; }
        toks.push({ t: "str", v: q.slice(i + 1, j) }); i = j + 1; continue;
      }
      let w = "";
      while (i < q.length && !/[\s(),&|=!<>"']/.test(q[i])) {
        w += q[i]; i++;
        if (q.startsWith("||", i) && /^\d{4}-\d{2}-\d{2}(?:T[\d:]+)?$/.test(w) && q[i + 2] && !/\s/.test(q[i + 2])) { w += "||"; i += 2; }
      }
      if (!w) { toks.push({ t: "bad", v: q[i] }); i++; continue; }
      toks.push({ t: "word", v: w });
    }
    return toks;
  }

  /** Compile a Vikunja-dialect query (fields, comparisons, like, in, && / || / xor and their words, parentheses, plus
   * Taskwarrior / Mindwtr terms) to {fn, errors, wantsDone}; a syntax error gives fn null with the message first. */
  function compileVikunja(q, F) {
    const errors = [];
    const toks = vkTokenize(q);
    let i = 0;
    const peek = () => toks[i];
    const fail = msg => { throw new Error(msg); };
    const isXor = tk => !!tk && tk.t === "word" && /^xor$/i.test(tk.v);
    // round 3 (bug 3): and / or in any case are operators (like xor), and two conditions side by side mean AND
    const isW = (tk, re) => !!tk && tk.t === "word" && re.test(tk.v);
    const isOr = tk => !!tk && (tk.t === "||" || isW(tk, /^(or|xor)$/i));
    const isAnd = tk => !!tk && (tk.t === "&&" || isW(tk, /^and$/i));
    const isTermTok = k => { const tk = toks[k]; return !!tk && tk.t === "word" && isTermWord(tk.v) && !(toks[k + 1] && toks[k + 1].t === "op"); };
    /* a condition starts at token k: "(", "!", not, a Taskwarrior / Mindwtr term, or a field followed by an operator */
    // red team R12 (info): a run of "not" is skipped in a loop (a long "not not …" chain overflowed the stack) and the
    // answer is remembered per token (readValue asks at every word: quadratic before)
    const condMemo = new Map();
    const condAt = k0 => {
      if (condMemo.has(k0)) return condMemo.get(k0);
      const run = []; let k = k0; while (toks[k] && toks[k].t === "word" && /^not$/i.test(toks[k].v) && !condMemo.has(k)) run.push(k++);
      if (condMemo.has(k)) { const r = condMemo.get(k); run.forEach(x => condMemo.set(x, r)); return r; }
      const tk = toks[k], nx = toks[k + 1]; let r;
      if (!tk) r = false; else if (tk.t === "(" || (tk.t === "bad" && tk.v === "!")) r = true; else if (tk.t !== "word") r = false;
      else if (isTermTok(k)) r = true;
      else { const known = !!(VK_ALIAS[tk.v.toLowerCase()] || VK_ALIAS[tk.v]); r = known && !!nx && (nx.t === "op" || (nx.t === "word" && /^(like|in|not)$/i.test(nx.v))); }
      run.forEach(x => condMemo.set(x, r)); condMemo.set(k, r); return r;
    };
    const MAX_NEST = 100; let depth = 0; // ( … ) groups nest at most this deep: a clear error, not a stack overflow
    const parseOr = () => { let n = parseAnd(); while (isOr(peek())) { const x = isXor(peek()); i++; const l = n, r = parseAnd(); n = x ? t => l(t) !== r(t) : t => l(t) || r(t); } return n; };
    const parseAnd = () => { let n = parseUnary(); while (peek() && (isAnd(peek()) || (!isOr(peek()) && condAt(i)))) { if (isAnd(peek())) i++; const l = n, r = parseUnary(); n = t => l(t) && r(t); } return n; };
    const parseUnary = () => {
      const tk = peek();
      if (!tk) fail("The filter ends too early — expected a condition.");
      if (tk.t === "(") {
        if (++depth > MAX_NEST) fail(`The filter nests groups more than ${MAX_NEST} levels deep.`);
        i++; const e = parseOr(); if (!peek() || peek().t !== ")") fail("Missing closing parenthesis."); i++; depth--; return e;
      }
      // round 2: ! and NOT negate the next condition or (group), as in Taskwarrior's ! ( … ) and "NOT project = X"; a run of
      // them is read in a loop and folds to one negation or none (R12: "not not …" recursed once per word)
      const neg = k => { const x = toks[k]; return !!x && ((x.t === "bad" && x.v === "!") || (x.t === "word" && /^not$/i.test(x.v) && !(toks[k + 1] && toks[k + 1].t === "word" && /^in$/i.test(toks[k + 1].v)))); };
      if (neg(i)) { let n = 0; while (neg(i)) { i++; n++; } const f = parseUnary(); return n % 2 ? t => !f(t) : f; }
      return parseCmp();
    };
    const readValue = () => { // consecutive words/strings until && || ) , end, or (round 3) the start of the next condition
      const parts = [];
      while (peek() && (peek().t === "word" || peek().t === "str") && !(parts.length && (isXor(peek()) || condAt(i) || ((isW(peek(), /^(and|or)$/i)) && condAt(i + 1))))) {
        if (peek().unterminated) errors.push("Missing closing quote.");
        parts.push(peek().v); i++;
      }
      return parts.length ? parts.join(" ") : null;
    };
    const parseCmp = () => {
      const ft = peek();
      if (ft.t === "word" && isTermTok(i)) { // round 3: #tag, +tag, @context, attr:value, attr.mod:value next to field conditions
        i++; let w = ft.v; if (/:$/.test(w) && peek() && peek().t === "str") { w += '"' + peek().v + '"'; i++; }
        const sub = compileMindwtr(w, F); sub.errors.forEach(e => errors.push(e)); const f = sub.fn || (() => false); return f;
      }
      if (ft.t !== "word") fail(`Expected a field name but found '${ft.v || ft.t}'.`);
      i++;
      const field = VK_ALIAS[ft.v.toLowerCase()] || VK_ALIAS[ft.v];
      if (!field) { const s = suggest(ft.v, VK_FIELDS); fail(`Unknown field '${ft.v}'.${s ? ` Did you mean ${s}?` : ` Known fields: ${VK_FIELDS.join(", ")}.`}`); }
      let op; const ot = peek();
      if (!ot) fail(`Missing operator after '${ft.v}'.`);
      if (ot.t === "op") { op = ot.v; i++; }
      else if (ot.t === "word" && /^like$/i.test(ot.v)) { op = "like"; i++; }
      else if (ot.t === "word" && /^in$/i.test(ot.v)) { op = "in"; i++; }
      else if (ot.t === "word" && /^not$/i.test(ot.v) && toks[i + 1] && toks[i + 1].t === "word" && /^in$/i.test(toks[i + 1].v)) { op = "not in"; i += 2; }
      else fail(`Unknown operator '${ot.v || ot.t}' after '${ft.v}'. Use =, ==, !=, !==, >, >=, <, <=, like, in or not in.`);
      let values;
      if (op === "in" || op === "not in") {
        values = []; let v = readValue();
        if (v == null) fail(`Missing value after '${ft.v} ${op}'.`);
        values.push(v);
        while (peek() && peek().t === ",") { i++; v = readValue(); if (v == null) fail("Missing value after ','."); values.push(v); }
      } else {
        const v = readValue();
        if (v == null) fail(`Missing value after '${ft.v} ${op}'.`);
        values = [v];
      }
      return makeCmp(field, op, values);
    };
    const likeRe = v => wildcard(v, "%", "_"); // SQL LIKE: % any run, _ one character (no RegExp from user text)
    const cmpNum = (a, op, b) => op === "=" ? a === b : op === "!=" ? a !== b : op === ">" ? a > b : op === ">=" ? a >= b : op === "<" ? a < b : a <= b;
    const makeCmp = (field, op, values) => {
      const nulls = F.includeNulls;
      // round 2, Taskwarrior's two equalities: = is the approximate match (case-insensitive; a project takes its
      // sub-projects; round 3: title / description start with the value, dates match the same day), == is exact
      // (case-sensitive text and labels, the project itself only, the exact time); !== negates ==
      const exact = op === "==" || op === "!==";
      if (exact) op = op === "==" ? "=" : "!=";
      if (field === "done") {
        if (!["=", "!="].includes(op)) fail("'done' only supports = and !=.");
        const v = lc(values[0]);
        if (!["true", "false", "1", "0"].includes(v)) fail(`'done' must be true or false, not '${values[0]}'.`);
        const want = v === "true" || v === "1";
        return t => (isDone(t) === want) === (op === "=");
      }
      if (field === "priority" || field === "percentDone") {
        const nums = values.map(Number);
        if (nums.some(isNaN)) fail(`'${field}' needs a number.`);
        if (op === "like") fail(`'like' can't be used with ${field}.`);
        return t => {
          const raw = field === "priority" ? t.priority : t.percent;
          if ((raw == null || (field === "priority" && raw === 0)) && nulls) return true;
          const a = raw || 0;
          if (op === "in") return nums.includes(a);
          if (op === "not in") return !nums.includes(a);
          return cmpNum(a, op, nums[0]);
        };
      }
      if (["dueDate", "plannedDate", "startDate", "endDate", "doneAt", "created", "updated", "reminders"].includes(field)) {
        if (op === "like") fail(`'like' can't be used with dates.`);
        const ds = values.map(v => dateMath(v, F));
        const bad = values.find((v, k) => !ds[k]);
        if (bad != null) fail(`Couldn't read the date '${bad}'. Try now, now+7d, now/d or 2024-03-11.`);
        const key = { dueDate: "due", plannedDate: "planned", startDate: "start", endDate: "end", doneAt: "completedAt", created: "createdAt", updated: "updatedAt" }[field];
        const vals = t => {
          if (field !== "reminders") { const d = toDate(t[key]); return d ? [d] : []; }
          return (t.reminders || []).map(rm => {
            if (rm.type === "abs") return toDate(rm.at);
            const a = t[rm.anchor]; if (!a || String(a).length <= 10) return null;
            return new Date(toDate(a).getTime() + (rm.offsetMin || 0) * 60000);
          }).filter(Boolean);
        };
        return t => {
          const vs = vals(t);
          if (!vs.length) return nulls;
          return vs.some(d => {
            const a = d.getTime();
            if (op === "in") return ds.some(x => x.getTime() === a);
            if (op === "not in") return !ds.some(x => x.getTime() === a);
            // round-3 row 47 (task(1)): = and != on dates compare the day (hour and minutes ignored); == / !== are exact
            if (!exact && (op === "=" || op === "!=")) return (ymd(d) === ymd(ds[0])) === (op === "=");
            return cmpNum(a, op, ds[0].getTime());
          });
        };
      }
      if (field === "estimate") { // estimate points (or category values) of the project's estimate system
        const nums = values.map(v => (lc(v).trim() === "none" || lc(v).trim() === "empty" ? null : isFinite(+v) ? +v : lc(v).trim()));
        if (op === "like") fail("'like' can't be used with estimate.");
        if (["<", "<=", ">", ">="].includes(op) && typeof nums[0] !== "number") fail(`'estimate ${op}' needs a number.`);
        return t => {
          const raw = t.points == null || t.points === "" ? null : isFinite(+t.points) ? +t.points : lc(t.points);
          if (raw == null) return nulls || (op === "=" || op === "in" ? nums.includes(null) : op === "!=" || op === "not in" ? !nums.includes(null) : false);
          if (op === "in") return nums.includes(raw); if (op === "not in") return !nums.includes(raw);
          if (typeof raw !== "number" || typeof nums[0] !== "number") return op === "=" ? raw === nums[0] : op === "!=" ? raw !== nums[0] : false;
          return cmpNum(raw, op, nums[0]);
        };
      }
      if (["<", "<=", ">", ">="].includes(op)) fail(`'${op}' can't be used with ${field}.`);
      const PL = F.plane || {};
      const pos = op === "=" || op === "in" || op === "like";
      const setCmp = (get, vs) => t => { const have = get(t); if (!have.length) return nulls || (pos ? vs.includes("") : !vs.includes("")); const hit = op === "like" ? have.some(h => vs.some(v => likeRe(v).test(h))) : have.some(h => vs.includes(h)); return pos ? hit : !hit; };
      const none = v => ["none", "empty", "null", ""].includes(v);
      if (field === "state" || field === "stateGroup") {
        const vs = values.map(v => lc(v).trim()).map(v => (none(v) ? "" : v));
        if (field === "stateGroup") { const bad = vs.find(v => v && !STATE_GROUPS.includes(v)); if (bad) fail(`Unknown state group '${bad}'. Use ${STATE_GROUPS.join(", ")}.`); }
        else if (PL.stateNames) { const known = new Set(PL.stateNames.map(lc)); const bad = values.find((v, k) => vs[k] && op !== "like" && !known.has(vs[k])); if (bad != null) errors.push(`Unknown state '${bad}'.`); }
        const of = t => { const s = PL.stateOf ? PL.stateOf(t) : null; return s ? [lc(field === "state" ? s.name : s.group)] : []; };
        return setCmp(of, vs);
      }
      if (field === "cycle" || field === "module" || field === "type") {
        const list = (field === "cycle" ? PL.cycles : field === "module" ? PL.modules : PL.types) || [];
        const vs = values.map(v => lc(v).trim()).map(v => (none(v) ? "" : v));
        const ids = vs.map(v => { if (!v) return [""]; if (op === "like") return list.filter(x => likeRe(v).test(lc(x.name))).map(x => x.id); const m = list.filter(x => lc(x.id) === v || lc(x.name) === v || (field === "cycle" && x.status === v)); if (!m.length) errors.push(`Unknown ${field} '${values[vs.indexOf(v)]}'.`); return m.map(x => x.id); });
        const want = [].concat(...ids);
        const of = t => (field === "cycle" ? (t.cycleId && list.some(x => x.id === t.cycleId) ? [t.cycleId] : []) : field === "module" ? (t.modules || []).filter(id => list.some(x => x.id === id)) : (PL.typeOf && PL.typeOf(t) ? [PL.typeOf(t)] : []));
        return t => { const have = of(t); if (!have.length) return nulls || (pos ? want.includes("") : !want.includes("")); const hit = have.some(h => want.includes(h)); return pos ? hit : !hit; };
      }
      if (field === "labels" || field === "assignees" || field === "title" || field === "description") {
        const people = t => [].concat(Array.isArray(t.assignees) ? t.assignees : [], t.assignee ? [t.assignee] : []).map(x => lc(x).trim()).filter((x, k, a) => x && a.indexOf(x) === k);
        const get = t => field === "labels" ? (t.tags || []).map(lc) : field === "assignees" ? people(t) : field === "title" ? [lc(t.title)] : (t.notes ? [lc(t.notes)] : []);
        const vs = values.map(v => (exact ? String(v).trim() : lc(v).trim())).map(v => (field === "assignees" && lc(v) === "me" && PL.me ? (exact ? String(PL.me).trim() : lc(PL.me).trim()) : v));
        const getX = exact ? t => (field === "labels" ? (t.tags || []).slice() : field === "assignees" ? people(t) : field === "title" ? [String(t.title || "")] : (t.notes ? [String(t.notes)] : [])) : get;
        return t => {
          const have = getX(t);
          if (!have.length && nulls) return true;
          if (op === "like") { const re = likeRe(vs[0]); return have.some(h => re.test(h)); }
          // round-3 row 47 (task(1)): = on a text field is approximate: the text starts with the value (any case);
          // != is its negation; == / !== stay exact (and case-sensitive)
          if (!exact && (field === "title" || field === "description") && (op === "=" || op === "!=")) { const hitSw = have.some(h => h.startsWith(vs[0])); return op === "=" ? hitSw : !hitSw; }
          const hit = have.some(h => vs.includes(h));
          return op === "=" || op === "in" ? hit : !hit;
        };
      }
      // project
      if (op === "like") fail("'like' can't be used with project.");
      const sets = values.map(v => { let s = projectIds(F, v); if (!s.size) errors.push(`Unknown project '${v}'.`); else if (exact) s = new Set([...s].filter(id => { const p = F.projects[id]; return lc(id) === lc(v).trim() || (!!p && String(p.name).trim() === String(v).trim()); })); return s; });
      return t => {
        if (!t.projectId) return nulls || op === "!=" || op === "not in";
        const hit = sets.some(s => s.has(t.projectId));
        return op === "=" || op === "in" ? hit : !hit;
      };
    };
    let fn;
    try {
      if (!toks.length) fn = () => true;
      else {
        fn = parseOr();
        if (i < toks.length) fail(toks[i].t === ")" ? "Unexpected closing parenthesis." : `Unexpected '${toks[i].v || toks[i].t}' — join conditions with && or ||.`);
      }
    } catch (e) { errors.unshift(e.message); fn = null; }
    const wantsDone = /\+COMPLETED\b|(?:^|\s)(?:end|completed)(?:\.[a-z]+)?:|(?:^|\s)status(?:\.[a-z]+)?:(?:completed|done|archived)/i.test(q) || /\bdone(?:at|_at)?\b|\bstate(?:_?group)?\s*(?:!=|=|(?<=\s)(?:in|not\s+in|like)\s)|\bgroup\s*(?:!=|=|(?<=\s)in\s)/i.test(q); // a state condition can ask for completed or cancelled items
    return { fn, errors, wantsDone };
  }

  /* ---- mindwtr dialect ---- */
  /* ---- Taskwarrior filter extras (every dialect): virtual tags, dependency words, attribute modifiers ----
   * Virtual tags, written +NAME (upper case; -NAME or !+NAME negates), each mapped onto a Trellis concept:
   *   BLOCKED / UNBLOCKED (an open "Blocked by" task, see Engine.blockedIds) · BLOCKING (blocks an open task) ·
   *   OVERDUE · DUETODAY = TODAY (due today) · TOMORROW · YESTERDAY · DUE (due within 7 days) · WEEK / MONTH / QUARTER /
   *   YEAR (due in the current one; weeks follow weekStart) · ACTIVE (the task being time-tracked) · SCHEDULED (has a
   *   planned date) · WAITING (start / defer date still ahead: Taskwarrior wait) · READY (next action, not blocked, start
   *   passed, no later planned day) · UNTIL (has an expiry date) · ANNOTATED (has comments) · TAGGED · PARENT (has
   *   subtasks) · CHILD (is a subtask) · PROJECT · PRIORITY (any priority) · LATEST (the newest task) · PENDING (open) ·
   *   COMPLETED · RECURRING (repeats) · UDA (has a property value) · TEMPLATE (holds a repeat rule) · INSTANCE (made by a
   *   repeating series: the rule's task or an occurrence ahead) · ORPHAN (a value of a property no longer defined) · DELETED (in the Trash).
   * Words: blocked, unblocked, blocking, annotated (and has:comments) mean the same as the tags above.
   * Attribute modifiers attr.mod:value — attributes description (title), notes, project, tags, priority (H/M/L or 0–5),
   * status, uuid / id, and the dates due, scheduled (planned), wait (start), until / expires, entry (created), modified,
   * end (completed), review; modifiers before / under / below, after / over / above, by (<=), is / equals, not / isnt,
   * has / contains, hasnt, startswith / left, endswith / right, word, noword, none, any. Dates take every Taskwarrior
   * date form (eom, now+2d, fri, 2026-11-20). project.is is exact and project.isnt its negation; project.not leaves out the project and its sub-projects.
   * A bare attr:value keeps the Mindwtr meaning for the keys it has (due:, project:, status: …); for the others it is
   * "is" (has for description), and attr: with no value means none. */
  let taskContext = null; // Filter.setTasks(fn → {byId, activeId}); a ctx.tasks passed to compile() wins (tests)
  /** The task lookup for Taskwarrior relation terms: ctx.tasks, else the app's taskContext provider, else empty (cached
   * on F). */
  const tctx = F => {
    if (F._tc) return F._tc;
    let c = F.tasksCtx; if (!c && taskContext) { try { c = taskContext(); } catch (e) { c = null; } }
    return (F._tc = c && c.byId ? c : { byId: {}, activeId: null, shortIds: null });
  };
  const TW_OPEN = new Set(["inbox", "next", "waiting", "someday", "reference"]);
  const twOpen = t => !!t && !t.deletedAt && TW_OPEN.has(t.status);
  const twBlocked = (t, F) => { const by = tctx(F).byId; return twOpen(t) && (t.relations || []).some(r => r.kind === "blocked" && twOpen(by[r.taskId])); };
  const twBlocking = (t, F) => { const by = tctx(F).byId; return twOpen(t) && (t.relations || []).some(r => r.kind === "blocking" && twOpen(by[r.taskId])); };
  const TW_VT = ["BLOCKED", "UNBLOCKED", "BLOCKING", "OVERDUE", "DUETODAY", "TODAY", "TOMORROW", "YESTERDAY", "DUE", "WEEK", "MONTH", "QUARTER", "YEAR", "ACTIVE", "SCHEDULED", "WAITING", "READY", "UNTIL", "ANNOTATED", "TAGGED", "PARENT", "CHILD", "PROJECT", "PRIORITY", "LATEST", "PENDING", "COMPLETED", "RECURRING", "UDA", "TEMPLATE", "INSTANCE", "ORPHAN", "DELETED"];
  const TW_WORDS = { blocked: "BLOCKED", unblocked: "UNBLOCKED", blocking: "BLOCKING", annotated: "ANNOTATED", "has:comments": "ANNOTATED", "has:comment": "ANNOTATED" };
  const TW_WANTS_DONE = /\b(done|archived)\b|\+COMPLETED\b|\b(?:end|completed)(?:\.[a-z]+)?:|status(?:\.[a-z]+)?:completed/i;
  // round 11 (Taskwarrior bug 1): status:deleted / +DELETED search the Trash (compileQuery lets trashed tasks through)
  const TW_WANTS_DEL = /\+DELETED\b|\bstatus(?:\.(?:is|equals))?:(?:[a-z]+,)*deleted\b/i;
  const twDay = v => (v ? String(v).slice(0, 10) : null);
  const twAhead = (v, F) => !!v && (String(v).length > 10 ? toDate(v) > F.now : twDay(v) > F.T);
  /** The test for a Taskwarrior virtual tag (BLOCKED, OVERDUE, TODAY, WEEK, TEMPLATE, ORPHAN …) by name; null for an
   * unknown one. */
  function virtualTag(name, F) {
    const T = F.T, y = F.today.getFullYear(), mo = F.today.getMonth();
    const inDue = (a, b) => t => { const d = twDay(t.due); return !!d && d >= ymd(a) && d <= ymd(b); };
    const sow = startOfWeek(F.today, F.ws);
    switch (name) {
      case "BLOCKED": return t => twBlocked(t, F);
      case "UNBLOCKED": return t => !twBlocked(t, F);
      case "BLOCKING": return t => twBlocking(t, F);
      case "OVERDUE": return t => twOpen(t) && !!t.due && (String(t.due).length > 10 ? toDate(t.due) < F.now : twDay(t.due) < T);
      case "DUETODAY": case "TODAY": return t => twDay(t.due) === T;
      case "TOMORROW": return inDue(addD(F.today, 1), addD(F.today, 1));
      case "YESTERDAY": return inDue(addD(F.today, -1), addD(F.today, -1));
      case "DUE": return inDue(F.today, addD(F.today, 7));
      case "WEEK": return inDue(sow, addD(sow, 6));
      case "MONTH": return inDue(new Date(y, mo, 1), new Date(y, mo + 1, 0));
      case "QUARTER": return inDue(new Date(y, mo - (mo % 3), 1), new Date(y, mo - (mo % 3) + 3, 0));
      case "YEAR": return inDue(new Date(y, 0, 1), new Date(y, 11, 31));
      case "ACTIVE": return t => { const c = tctx(F); return (!!c.activeId && t.id === c.activeId) || (!!c.activeIds && c.activeIds.includes(t.id)); }; // round 2: several timers
      case "SCHEDULED": return t => !!t.planned;
      case "WAITING": return t => twAhead(t.start, F);
      case "READY": return t => twOpen(t) && t.status === "next" && !t.cancelled && !twBlocked(t, F) && !twAhead(t.start, F) && !(t.planned && twDay(t.planned) > T);
      case "UNTIL": return t => !!t.expires;
      case "ANNOTATED": return t => (t.comments || []).some(c => c && (c.text || "").trim());
      case "TAGGED": return t => (t.tags || []).length > 0;
      case "PARENT": return t => (t.relations || []).some(r => r.kind === "subtask");
      case "CHILD": return t => (t.relations || []).some(r => r.kind === "parenttask");
      case "PROJECT": return t => !!t.projectId;
      case "PRIORITY": return t => (t.priority || 0) > 0;
      case "LATEST": {
        let best = null; Object.values(tctx(F).byId).forEach(t => { if (t && !t.deletedAt && (!best || (t.createdAt || 0) > (best.createdAt || 0))) best = t; });
        return t => !!best && t.id === best.id;
      }
      case "PENDING": return twOpen;
      case "COMPLETED": return t => t.status === "done" || t.status === "archived";
      case "RECURRING": return t => !!(t.recurrence || t.repeat);
      case "UDA": return t => !!t.cf && Object.keys(t.cf).some(k => t.cf[k] != null && t.cf[k] !== "");
      // round 2 (prefix tw2), onto Trellis' recurrence model: the live task holds the rule (it is the template and an
      // instance of its series); occurrences made ahead (twaSeries) are instances. ORPHAN: a property value whose
      // property is no longer defined (the app's Filter.setTasks provider answers isOrphan).
      case "TEMPLATE": return t => !!t.recurrence;
      case "INSTANCE": return t => !!(t.recurrence || t.twaSeries);
      case "ORPHAN": return t => { const c = tctx(F); return !!c.isOrphan && !!t.cf && c.isOrphan(t); };
      case "DELETED": return t => !!t.deletedAt;
      default: return null;
    }
  }
  const TW_ATTR = { description: "title", desc: "title", title: "title", notes: "notes", project: "project", proj: "project", tags: "tags", tag: "tags", priority: "priority", pri: "priority", status: "status", uuid: "id", id: "id",
    due: "due", scheduled: "planned", sched: "planned", planned: "planned", wait: "start", start: "start", until: "expires", expires: "expires", entry: "createdAt", created: "createdAt", modified: "updatedAt", updated: "updatedAt", end: "completedAt", completed: "completedAt", review: "reviewAt" };
  const TW_DATE_ATTR = new Set(["due", "planned", "start", "expires", "createdAt", "updatedAt", "completedAt", "reviewAt"]);
  const TW_MODS = { before: "lt", under: "lt", below: "lt", after: "gt", over: "gt", above: "gt", by: "le", is: "is", equals: "is", not: "not", isnt: "isnt", has: "has", contains: "has", hasnt: "hasnt", startswith: "sw", left: "sw", endswith: "ew", right: "ew", word: "word", noword: "noword", none: "none", any: "any" };
  const twStamp = v => { if (v == null || v === "") return null; if (typeof v === "number") { const d = new Date(v); return ymd(d) + "T" + hm(d); } return String(v); };
  /** Task t's project path as dot-joined names from the top project down (cycle-safe). */
  function projPath(t, F) {
    const names = []; let p = F.projects[t.projectId]; const seen = new Set();
    while (p && !seen.has(p)) { seen.add(p); names.unshift(p.name || ""); p = p.parentId ? F.projects[p.parentId] : null; }
    return names.join(".");
  }
  /** The test for a Taskwarrior attribute term attr[.modifier]:value (project, tags, due, priority …; before, after,
   * has, startswith, word, none, any …). Null when it is not one, or a Mindwtr / trellis key keeps its own meaning; an
   * unknown attribute or modifier adds an error and never matches. */
  function twAttrAtom(raw, F, errors) {
    const m = /^([a-z]+)(?:\.([a-z]+))?:(.*)$/i.exec(raw); if (!m) return null;
    const key = m[1].toLowerCase(), attr = TW_ATTR[key];
    if (!attr) { if (m[2] && TW_MODS[m[2].toLowerCase()] && key !== "cf") { errors.push(`Unknown attribute '${m[1]}' in ${m[1]}.${m[2]}:. Use a built-in attribute (project, tags, due, priority …) or a global property.`); return () => false; } return null; }
    const modName = m[2] ? m[2].toLowerCase() : null;
    if (!modName && (MW_KEYS.includes(key) || key === "tag")) return null; // Mindwtr / trellis keys keep their meaning
    let mod = modName ? TW_MODS[modName] : null;
    if (modName && !mod) { errors.push(`Unknown modifier '.${modName}'. Use before, after, by, is, not, has, hasnt, startswith, endswith, word, noword, none or any.`); return () => false; }
    const val = m[3].trim().replace(/^"(.*)"$/, "$1"), lv = lc(val);
    if (!mod) mod = val === "" ? "none" : attr === "title" || attr === "notes" ? "has" : "is";
    if (mod === "isnt" && attr !== "project") mod = "not"; // round 11 (bug 2): isnt is the exact negation of is; only projects tell them apart
    const get = t => (attr === "project" ? (t.projectId ? projPath(t, F) : "") : attr === "tags" ? t.tags || [] : attr === "priority" ? t.priority || 0 : t[attr]);
    const empty = v => v == null || v === "" || v === 0 || (Array.isArray(v) && !v.length);
    if (mod === "none") return t => empty(get(t));
    if (mod === "any") return t => !empty(get(t));
    const cmp = (a, b) => (mod === "lt" ? a < b : mod === "gt" ? a > b : mod === "le" ? a <= b : mod === "not" ? a !== b : a === b);
    if (TW_DATE_ATTR.has(attr)) {
      const b = twValue(val, makeCtx({ now: F.now, settings: { weekStart: F.ws }, whole: true }));
      if (!b || !["lt", "gt", "le", "is", "not"].includes(mod)) { errors.push(`Couldn't read the date '${val}' in ${m[0].slice(0, m[0].length - m[3].length)}. Try eom, now+2d, fri or 2026-11-20.`); return () => false; }
      const timed = b.length > 10;
      return t => { const s = twStamp(t[attr]); if (!s) return mod === "not"; const k = timed ? (s.length > 10 ? s.slice(0, 16) : s.slice(0, 10) + "T00:00") : s.slice(0, 10); return cmp(k, b); };
    }
    if (attr === "priority") {
      // one table with import / export / urgency / contexts (lib/tw-prio.js): H = High and above, M = Medium, L = Low
      const bd = (globalThis.TwPrio || (() => { try { return require("../../lib/tw-prio.js"); } catch (e) { return require("./tw-prio.js"); } })()).band(lv);
      if (!bd || !["lt", "gt", "le", "is", "not"].includes(mod)) { errors.push(`Couldn't read the priority '${val}'. Use H, M, L or 0–5.`); return () => false; }
      const inBand = p => p >= bd[0] && p <= bd[1];
      return t => { const p = t.priority || 0; return mod === "is" ? inBand(p) : mod === "not" ? !inBand(p) : mod === "lt" ? p < bd[0] : mod === "gt" ? p > bd[1] : p <= bd[1]; };
    }
    if (attr === "status") {
      const ST = { pending: twOpen, completed: t => t.status === "done" || t.status === "archived", deleted: t => !!t.deletedAt, waiting: t => twAhead(t.start, F), recurring: t => !!t.recurrence };
      const f = ST[lv] || (t => t.status === lv);
      if (mod === "is") return f; if (mod === "not") return t => !f(t);
    }
    if (attr === "project" && (mod === "is" || mod === "not" || mod === "isnt")) {
      const ids = projectIds(F, val);
      const exact = t => { const pth = lc(projPath(t, F)); return !!t.projectId && (pth === lv || lc((F.projects[t.projectId] || {}).name) === lv); };
      return mod === "is" ? exact : mod === "isnt" ? t => !exact(t) : t => !(t.projectId && ids.has(t.projectId));
    }
    const vals = t => { const g = get(t); return (Array.isArray(g) ? g : [g]).map(lc); };
    const wre = new RegExp(`(^|[^\\p{L}\\p{N}_])${escRe(lv)}($|[^\\p{L}\\p{N}_])`, "u");
    switch (mod) {
      case "is": return t => vals(t).some(x => x === lv);
      case "not": return t => !vals(t).some(x => x === lv);
      case "has": return t => vals(t).some(x => x.includes(lv));
      case "hasnt": return t => !vals(t).some(x => x.includes(lv));
      case "sw": return t => vals(t).some(x => x.startsWith(lv));
      case "ew": return t => vals(t).some(x => x.endsWith(lv));
      case "word": return t => vals(t).some(x => wre.test(x));
      case "noword": return t => !vals(t).some(x => wre.test(x));
      default: return t => vals(t).some(x => cmp(x, lv)); // project.before:B …
    }
  }
  /** A Taskwarrior filter term, or null when it is not one. */
  function twAtom(raw, F, errors) {
    raw = String(raw || "").trim(); let m;
    if ((m = /^\+([A-Z]{2,})$/.exec(raw)) && TW_VT.includes(m[1])) return virtualTag(m[1], F);
    const w = TW_WORDS[raw.toLowerCase()]; if (w) return virtualTag(w, F);
    // short working-set numbers (#12, 12-15, #3,#7) when the app numbers the open list (js/taskwarrior/taskwarrior.js)
    if (/^(?:#\d+(?:-\d+)?|\d+-\d+)(?:,#?\d+(?:-\d+)?)*$/.test(raw) && tctx(F).shortIds) {
      const sids = tctx(F).shortIds, ids = new Set();
      raw.replace(/#/g, "").split(",").forEach(part => { const [a, b] = part.split("-").map(Number); for (let i = Math.min(a, b || a); i <= Math.max(a, b || a) && i - Math.min(a, b || a) <= 500; i++) if (sids[i]) ids.add(sids[i]); });
      return t => ids.has(t.id);
    }
    return twAttrAtom(raw, F, errors);
  }

  /** Split a Mindwtr query into words at whitespace outside quotes ({v, quoted}; quotes removed, "" kept as an empty
   * word). */
  function mwSplit(q) {
    const out = []; let cur = "", inQ = false, quoted = false;
    for (const ch of q) {
      if (ch === '"') { inQ = !inQ; quoted = true; continue; }
      if (/\s/.test(ch) && !inQ) { if (cur || quoted) out.push({ v: cur, quoted }); cur = ""; quoted = false; continue; }
      cur += ch;
    }
    if (cur || quoted) out.push({ v: cur, quoted });
    return out;
  }
  /** Split the parentheses off Mindwtr-dialect tokens: "(#a" → "(", "#a"; "-(" opens a negated group; "b)" → "b", ")".
   *  A ")" that closes a "(" inside the same word (a regex, "due:(…)") stays in it. Quoted tokens are left alone. */
  function mwParens(toks) {
    const out = [];
    toks.forEach(tok => {
      if (tok.quoted) { out.push(tok); return; }
      let v = tok.v; const trail = [];
      while (v[0] === "(" || (v[0] === "-" && v[1] === "(")) { const neg = v[0] === "-"; out.push({ v: neg ? "-(" : "(", paren: neg ? "-(" : "(" }); v = v.slice(neg ? 2 : 1); }
      while (v.endsWith(")") && v.split("(").length < v.split(")").length) { trail.push({ v: ")", paren: ")" }); v = v.slice(0, -1); }
      if (v) out.push({ v, quoted: false });
      out.push(...trail);
    });
    return out;
  }
  /** Round 11 (Todoist bug N2): Todoist allows a space after the colon of a date filter ("created: today", "due: <=7d").
   * Join a bare date key (due:, planned:, start:, created:, updated:, review:) with the next word when that word reads as a
   * date (or none / any); otherwise leave the words alone (a bare "due:" stays Taskwarrior's "no due date"). */
  function mwDateGap(toks, dayValue) {
    const out = [];
    for (let k = 0; k < toks.length; k++) {
      const a = toks[k], b = toks[k + 1];
      if (a && !a.quoted && !a.paren && /^(due|planned|start|created|updated|review):$/i.test(a.v) && b && !b.quoted && !b.paren && !/:/.test(b.v)) {
        const v = b.v.replace(/^(<=|>=|<|>|=)/, "");
        if (/^(none|any)$/i.test(v) || dayValue(v, false)) { out.push({ v: a.v + b.v, quoted: false }); k++; continue; }
      }
      out.push(a);
    }
    return out;
  }
  /** Compile a Mindwtr-dialect query (key:value terms, @context, #tag, +project, %person, -negation, OR / XOR, relative
   * dates, Taskwarrior terms; words joined by spaces mean AND) to {fn, errors, wantsDone}. */
  function compileMindwtr(q, F) {
    const errors = [];
    // Taskwarrior status words too: pending (any open status but reference), completed (done), recurring (open and repeating)
    const STATUSES = { inbox: "inbox", next: "next", waiting: "waiting", someday: "someday", reference: "reference", ref: "reference", done: "done", archived: "archived", completed: "done", pending: "pending", recurring: "recurring", deleted: "deleted" };
    const PENDING = ["inbox", "next", "waiting", "someday"];
    const statusIs = (st, t) => (st === "deleted" ? !!t.deletedAt : t.deletedAt ? false : st === "pending" ? PENDING.includes(t.status) : st === "recurring" ? PENDING.includes(t.status) && !!(t.recurrence || t.repeat) : t.status === st);
    const dayValue = (v, past) => {
      v = lc(v); let m;
      if (v === "today") return F.today;
      if (v === "tomorrow") return addD(F.today, 1);
      if (v === "yesterday") return addD(F.today, -1);
      if ((m = /^(\d+)([dwmy])$/.exec(v))) {
        const n = (past ? -1 : 1) * +m[1];
        return m[2] === "d" ? addD(F.today, n) : m[2] === "w" ? addD(F.today, 7 * n) : m[2] === "m" ? addM(F.today, n) : addM(F.today, 12 * n);
      }
      const d = toDate(v);
      if (d && String(v).length === 10) return d;
      const tw = twValue(v, makeCtx({ now: F.now, settings: { weekStart: F.ws }, whole: true })); // eom, sow, fri-1d …
      return tw ? toDate(tw.slice(0, 10)) : null;
    };
    const dateTerm = (key, raw) => {
      const field = { due: "due", planned: "planned", start: "start", review: "reviewAt", created: "createdAt", updated: "updatedAt" }[key];
      const m = /^(<=|>=|<|>|=)?(.*)$/.exec(raw);
      const op = m[1] || "=", val = m[2];
      if (lc(val) === "none") return t => !t[field];
      if (lc(val) === "any") return t => !!t[field];
      const day = dayValue(val, key === "created" || key === "updated");
      if (!day) { errors.push(`Couldn't read the date '${val}' in ${key}:. Use today, tomorrow, 7d, 2w, 1m or 2025-01-15.`); return () => false; }
      const lo = day.getTime(), hi = addD(day, 1).getTime();
      return t => {
        const d = toDate(t[field]); if (!d) return false;
        const a = d.getTime();
        return op === "=" ? a >= lo && a < hi : op === "<" ? a < lo : op === "<=" ? a < hi : op === ">" ? a >= hi : a >= lo;
      };
    };
    const atom = tok => {
      let v = tok.v;
      if (tok.quoted && !/^[-\w]+:/.test(v) && !/^[@#%]/.test(v)) { const w = lc(v); return t => textOf(t).includes(w); }
      const tw = twAtom(v, F, errors); if (tw) return tw;
      let m;
      if ((m = /^([a-zA-Z]+):(.*)$/.exec(v))) {
        const key = m[1].toLowerCase(), val = m[2];
        const lv = lc(val);
        switch (key) {
          case "status": {
            const sts = lv.split(",").map(x => STATUSES[x]);
            if (sts.some(x => !x)) errors.push(`Unknown status '${val}'. Use inbox, next, waiting, someday, reference, done or archived (or pending, completed, recurring, deleted).`);
            return t => sts.some(st => statusIs(st, t));
          }
          case "context": { const c = lv.replace(/^@/, ""); return t => hier(t.contexts, c); }
          case "tag": { const c = lv.replace(/^#/, ""); return t => hier(t.tags, c); }
          case "assigned": { const p = lv.replace(/^%/, ""); return t => lc(t.assignee) === p; }
          // Mindwtr person view: the assignee, or an @Name context (agenda items for that person).
          case "person": { const p = lv.replace(/^[%@]/, "").trim(), dash = p.replace(/\s+/g, "-"); return t => lc(t.assignee) === p || (t.contexts || []).some(c => { c = lc(c); return c === p || c === dash; }); }
          case "project": { const ids = projectIds(F, val); if (!ids.size) errors.push(`Unknown project '${val}'.`); return t => !!t.projectId && ids.has(t.projectId); }
          case "area": return t => {
            const pa = F.projects[t.projectId], aid = t.areaId || (pa && pa.areaId);
            if (!aid) return false;
            const a = F.areas[aid];
            return lc(aid) === lv || (!!a && (lc(a.name) === lv || norm(a.name) === norm(lv)));
          };
          case "location": case "where": return t => lc(t.location).includes(lv);
          case "id": return t => String(t.id) === val;
          case "due": case "planned": case "start": case "created": case "updated": case "review": return dateTerm(key, val);
          default:
            if (!val.startsWith("//")) { const s = suggest(key, MW_KEYS); errors.push(`Unknown search operator '${key}:'.${s ? ` Did you mean ${s}:?` : ""}`); }
        }
      }
      if (v[0] === "@" && v.length > 1) { const c = lc(v.slice(1)); return F.mode === "todoist" ? t => hier(t.contexts, c) || hier(t.tags, c) : t => hier(t.contexts, c); }
      if (v[0] === "#" && v.length > 1) { const c = lc(v.slice(1)); return t => hier(t.tags, c); }
      if (v[0] === "+" && v.length > 1) return plusTerm(v.slice(1), F); // round 3: Taskwarrior +tag
      if (v[0] === "%" && v.length > 1) { const p = lc(v.slice(1)); return t => lc(t.assignee) === p; }
      const w = lc(v);
      return t => textOf(t).includes(w);
    };
    /* Terms joined by spaces (AND), or / xor (any case) between groups, as before. Round 10 (Taskwarrior bug 2): a group in
       parentheses is one term, so "(#a OR #b) status:next" and "( +a or +b )" read the same as in the trellis dialect.
       Round 10 (bug 3): in a query with a tag term (+tag, #tag), "-word" is "not tagged word" (Taskwarrior -tag); with only
       other terms ("-paint status:next") it stays a word. */
    const filterish = /(?:^|[\s(])[+#][^\s"()+#-]/.test(q.replace(/"[^"]*"?/g, " "));
    const toks = mwDateGap(mwParens(mwSplit(q)), dayValue);
    let i = 0, depth = 0;
    /** One run of groups up to the matching ")" (or the end of the query) → its predicate. */
    const seq = () => {
      const groups = [[]], ops = []; // ops[k]: the operator before groups[k + 1] ("or" / "xor": round-2 xor, same level as OR)
      let andOpen = false, andBad = false; // round 3: or / and / xor in any case; "and" is the explicit form of the space
      for (; i < toks.length; i++) {
        let tok = toks[i];
        if (tok.paren === ")") { if (depth > 0) break; errors.push("Unexpected closing parenthesis."); continue; }
        if (tok.paren) { // "(" or "-("
          i++; depth++; const inner = seq(); depth--;
          if (!(toks[i] && toks[i].paren === ")") && !errors.includes("Missing closing parenthesis.")) errors.push("Missing closing parenthesis.");
          andOpen = false; groups[groups.length - 1].push(tok.paren === "-(" ? t => !inner(t) : inner); continue;
        }
        if (/^or$/i.test(tok.v) && !tok.quoted) { if (andOpen) andBad = true; andOpen = false; groups.push([]); ops.push("or"); continue; }
        if (/^xor$/i.test(tok.v) && !tok.quoted) { if (andOpen) andBad = true; andOpen = false; groups.push([]); ops.push("xor"); continue; }
        if (/^and$/i.test(tok.v) && !tok.quoted) { if (andOpen || !groups[groups.length - 1].length) andBad = true; andOpen = true; continue; }
        andOpen = false;
        let neg = false;
        if (!tok.quoted && /^-[A-Z]{3,}$/.test(tok.v) && TW_VT.includes(tok.v.slice(1))) { neg = true; tok = { v: "+" + tok.v.slice(1), quoted: false }; } // -OVERDUE
        else if (tok.v.length > 1 && tok.v[0] === "-" && !tok.quoted) { neg = true; tok = { v: (filterish && /^[\p{L}\p{N}_][\p{L}\p{N}_./-]*$/u.test(tok.v.slice(1)) ? "#" : "") + tok.v.slice(1), quoted: tok.quoted }; }
        else if (tok.v === "-") continue;
        const f = atom(tok);
        groups[groups.length - 1].push(neg ? t => !f(t) : f);
      }
      const live = groups.filter(g => g.length);
      if (groups.length > 1 && live.length < groups.length) errors.push(ops.includes("xor") ? "OR and XOR need a condition on both sides." : "OR needs a condition on both sides.");
      if (andBad || andOpen) errors.push("AND needs a condition on both sides.");
      const every = g => t => g.every(f => f(t));
      return !live.length ? () => true : !ops.includes("xor") ? t => live.some(g => g.every(f => f(t)))
        : (() => { const fs = groups.map(every); return t => { let v = fs[0](t); for (let k = 0; k < ops.length; k++) { const r = fs[k + 1](t); v = ops[k] === "xor" ? v !== r : v || r; } return v; }; })();
    };
    const fn = seq();
    return { fn, errors, wantsDone: TW_WANTS_DONE.test(q) };
  }

  /* ---- Todoist filter extras (trellis dialect, every quick-add mode) ----
     ##Project (and its sub-projects), /Section (and /* = any section), date before:/after:/:, due before:/after:,
     deadline before:/after:, created before:/after:/:, assigned to: me|others|<name>, assigned, subtask, no time,
     no deadline, no priority, next N days, #Inbox. "*" in a name is a wildcard. Returns null for other atoms. */
  function todoistAtom(a, F, errors) {
    let m;
    const dayOf = v => (v ? String(v).slice(0, 10) : null);
    const pat = v => { const n = norm(v); if (!n.includes("*")) return x => { const y = norm(x); return y === n || y.startsWith(n); }; const re = wildcard(n, "*"); return x => re.test(norm(x)); };
    if (a.startsWith("##") && a.length > 2) {
      const v = a.slice(2).trim(), test = pat(v), ids = new Set();
      Object.keys(F.projects).forEach(id => { if (test(F.projects[id].name)) projectIds(F, id).forEach(x => ids.add(x)); });
      return t => ids.has(t.projectId);
    }
    if (a === "#inbox" && !Object.keys(F.projects).some(id => norm(F.projects[id].name) === "inbox")) return t => (!t.projectId && t.status === "inbox") || !!(F.projects[t.projectId] || {}).inbox; // a renamed Inbox project too
    if (a[0] === "/" && a.length > 1) {
      const v = a.slice(1).trim();
      if (v === "*") return t => !!(t.sectionId && F.sections[t.sectionId] != null);
      const test = pat(v); return t => !!t.sectionId && F.sections[t.sectionId] != null && test(F.sections[t.sectionId]);
    }
    const C = makeCtx({ now: F.now, settings: { weekStart: F.ws } });
    const bound = raw => {
      const v = raw.trim(); if (!v) return null;
      const k = /^([+-]?)(\d+)\s*(days?|weeks?|hours?)$/.exec(v);
      if (k) { const n = (k[1] === "-" ? -1 : 1) * +k[2]; if (/^h/.test(k[3])) { const d = new Date(F.now.getTime() + n * 3600000); return ymd(d) + "T" + hm(d); } return ymd(addD(F.today, /^w/.test(k[3]) ? 7 * n : n)); }
      if (v === "yesterday") return ymd(addD(F.today, -1));
      const p = parseDatePhrase(v, C); if (!p) return null;
      return ymd(p.date || resolveTimeOnly(p.time, C)) + (p.time ? "T" + p.time : "");
    };
    const cmp = (val, op, b) => { if (!val) return false; val = String(val); const timed = b.length > 10 && val.length > 10; const x = timed ? val.slice(0, 16) : dayOf(val), y = timed ? b : b.slice(0, 10); return op === "before" ? x < y : op === "after" ? x > y : x === y; };
    if ((m = /^(date|due|deadline|created)\s*(?:(before|after)\s*)?:(?:\s*(?!\s)|\s*(?=\s$))(.+)$/.exec(a))) {
      const field = m[1], op = m[2] || "on", b = bound(m[3]);
      if (field === "due" && op === "on") return null; // "due:" belongs to the Mindwtr dialect
      if (!b) { errors.push(`Couldn't read the date '${m[3].trim()}' in ${field} ${m[2] ? m[2] + ":" : ":"}. Try today, next monday, Nov 20 or -7 days.`); return () => false; }
      if (field === "created") return t => !!t.createdAt && cmp(ymd(new Date(t.createdAt)), op, b);
      if (field === "deadline") return t => cmp(t.due, op, b);
      return t => cmp(t.due, op, b) || cmp(t.planned, op, b);
    }
    if ((m = /^assigned\s+to\s*:(?:\s*(?!\s)|\s*(?=\s$))(.+)$/.exec(a))) {
      const who = m[1].trim();
      if (who === "me") return t => !t.assignee || lc(t.assignee) === "me";
      if (who === "others" || who === "anyone") return t => !!t.assignee && lc(t.assignee) !== "me";
      return t => !!t.assignee && lc(t.assignee).startsWith(who);
    }
    if (a === "assigned" || /^assigned\s+by\s*:/.test(a)) return t => !!t.assignee;
    if (a === "subtask" || a === "subtasks") return t => (t.relations || []).some(r => r.kind === "parenttask");
    if (a === "no time") return t => { const d = t.due || t.planned; return !!d && String(d).length <= 10; };
    if (a === "no deadline") return t => !t.due;
    if (a === "no labels" || a === "no tags") return t => !(t.tags || []).length;
    if (a === "no priority") return t => !(t.priority > 1);
    if ((m = /^next\s+(\d+)\s*days?$/.exec(a))) { const T = F.T, e = ymd(addD(F.today, +m[1])); const inR = d => !!d && d >= T && d <= e; return t => inR(dayOf(t.due)) || inR(dayOf(t.planned) && dayOf(t.planned) < T ? T : dayOf(t.planned)); }
    if (a === "all" || a === "view all") return () => true;
    return null;
  }
  /** Split a query on top-level commas (Todoist: one list per part). Commas inside quotes or parentheses don't split. */
  function splitLists(q) {
    const out = []; let cur = "", depth = 0, inQ = false;
    for (let i = 0; i < q.length; i++) { const ch = q[i]; if (ch === '"') inQ = !inQ; else if (!inQ && ch === "(") depth++; else if (!inQ && ch === ")") depth--; if (ch === "," && !inQ && depth <= 0) { out.push(cur); cur = ""; continue; } cur += ch; }
    out.push(cur); return out.map(x => x.trim());
  }

  /* ---- round 3 (bugs 3, 4 and the +tag gap): filter terms, word operators, +name ----
     A filter term is a word that can only be read as a condition: #tag, +tag, @context, -#tag, attr:value or
     attr.mod:value for a built-in attribute or a Mindwtr key. A query that holds one is a filter: in it, terms joined by
     spaces mean AND, the words and / or / xor (any case) are operators, and an operator with nothing on one side is an
     error. A query without one is a plain word search: and / or stay words, and xor is an operator only with a condition
     on both sides ("cipher xor" searches for both words). Documented in app/CONTRACT.md "Taskwarrior round-3 fixes". */
  const DANGLING = "An operator (and, or, xor, &, |, !) needs a condition on both sides.";
  /** Whether word w is a filter term rather than plain text: +tag, #tag, @context (optionally negated) or a known
   * attr[.mod]: / Mindwtr key. */
  function isTermWord(w) {
    w = String(w || "");
    if (/^-?[+#@][^\s"]/.test(w)) return true;
    const m = /^-?([a-z]+)(?:\.([a-z]+))?:/i.exec(w); if (!m) return false;
    const k = m[1].toLowerCase();
    return Object.prototype.hasOwnProperty.call(TW_ATTR, k) || MW_KEYS.includes(k) || k === "energy" || k === "planned";
  }
  function isFilterQuery(q) { return String(q || "").replace(/"[^"]*"?/g, " ").split(/[\s()&|!]+/).some(isTermWord); }
  /** Mark the operator words of a trellis-dialect query (see above); a dangling one in a plain word search becomes a word. */
  function opWords(q, filterish, XOR) {
    const masked = q.replace(/"[^"]*"?/g, m => " ".repeat(m.length));
    const cands = []; const re = /(^|[\s(])(xor|and|or)(?=[\s)]|$)/gi; let m;
    while ((m = re.exec(masked))) { const at = m.index + m[1].length; if (filterish || m[2].toLowerCase() === "xor") cands.push({ at, end: at + m[2].length, w: m[2].toLowerCase() }); re.lastIndex = at + m[2].length; }
    if (!cands.length) return q;
    let out = "", from = 0;
    cands.forEach(c => {
      const before = masked.slice(0, c.at).trimEnd(), after = masked.slice(c.end).trimStart(), afterAt = masked.length - after.length;
      const left = !!before && !/[(&|!]$/.test(before) && !cands.some(d => d.end === before.length);
      const right = !!after && !/^[)&|]/.test(after) && !cands.some(d => d.at === afterAt);
      const op = c.w === "xor" ? XOR : c.w === "and" ? "&" : "|";
      const word = q.slice(c.at, c.end);
      out += q.slice(from, c.at) + ((left && right) || filterish ? op : left ? "&" + word : right ? word + "&" : word);
      from = c.end;
    });
    return out + q.slice(from);
  }
  /** +name: a tag (Taskwarrior). In the Mindwtr and Super Productivity quick-add modes, where + names a project when you
   *  capture, it also matches tasks in a project whose name starts with name, so +project searches keep working. */
  function plusTerm(name, F) {
    const n = lc(name); if (F.mode !== "mindwtr" && F.mode !== "superprod") return t => hier(t.tags, n);
    const nn = norm(n); return t => hier(t.tags, n) || (!!F.projects[t.projectId] && norm(F.projects[t.projectId].name).startsWith(nn));
  }

  /* ---- trellis dialect (legacy app behaviour) ---- */
  function compileTrellis(q, F) {
    const errors = [];
    const toks = []; let buf = "";
    const XOR = "\uE0F0"; // round 2: the word xor (outside quotes) is an operator at the level of |
    const filterish = isFilterQuery(q);
    // round 10 (Taskwarrior bug 2): inside a query with parentheses, and / or are operators too ("(paint or report)")
    q = opWords(q, filterish || /[()]/.test(q.replace(/"[^"]*"?/g, "")), XOR);
    for (const ch of q) { if ("()&|!".includes(ch) || ch === XOR) { if (buf.trim()) toks.push(buf.trim()); buf = ""; toks.push(ch); } else buf += ch; }
    if (buf.trim()) toks.push(buf.trim());
    let depth = 0;
    toks.forEach(t => { if (t === "(") depth++; if (t === ")") depth--; if (depth < 0) { errors.push("Unexpected closing parenthesis."); depth = 0; } });
    if (depth > 0) errors.push("Missing closing parenthesis.");
    let i = 0;
    const expr = () => { let n = term(); while (toks[i] === "|" || toks[i] === XOR) { const x = toks[i] === XOR; i++; const l = n, r = term(); n = x ? t => l(t) !== r(t) : t => l(t) || r(t); } return n; };
    const term = () => { let n = factor(); while (toks[i] === "&") { i++; const l = n, r = factor(); n = t => l(t) && r(t); } return n; };
    const factor = () => {
      const tk = toks[i];
      // round 3 (bug 4): an operator with nothing on one side is an error, not a condition that is always true
      if (tk === undefined || tk === "|" || tk === "&" || tk === XOR || tk === ")") { if (!errors.includes(DANGLING)) errors.push(DANGLING); return () => false; }
      if (tk === "!") { i++; const f = factor(); return t => !f(t); }
      if (tk === "(") { i++; const e = expr(); if (toks[i] === ")") i++; return e; }
      i++; return atom(tk || "");
    };
    const T = F.T;
    const dayOf = v => (v ? String(v).slice(0, 10) : null);
    const atom = raw => {
      const a = raw.trim().toLowerCase(); let m;
      if (!a || a === ")" || a === "&" || a === "|" || a === XOR) return () => true;
      // round 3 (bug 3): in a filter, two or more filter terms joined by spaces mean AND ("#a #b", "size.is:large +work");
      // plain words after a term stay with it ("#Refresh the kitchen" is one name, as before)
      const parts0 = filterish && /\s/.test(raw.trim()) ? raw.trim().match(/"[^"]*"?|\S+/g) || [] : [];
      if (parts0.filter(isTermWord).length > 1) {
        const segs = []; let run = [];
        parts0.forEach(p => { if (isTermWord(p)) { if (run.length) segs.push(run.join(" ")); run = [p]; } else run.push(p); });
        if (run.length) segs.push(run.join(" "));
        if (segs.length > 1) { const fs = segs.map(x => atom(x)); return t => fs.every(f => f(t)); }
      }
      if (/^#twbq\d+z$/.test(a)) { const ph = a.slice(1); return t => (t.tags || []).includes(ph); } // js/taskwarrior/urgency.js term placeholders, in every quick-add mode
      const tw = twAtom(raw.trim(), F, errors); if (tw) return tw;
      const tdx = todoistAtom(a, F, errors); if (tdx) return tdx;
      // Date words look at the deadline (due) and the planned day (Todoist "date", Things When, SP planned): a planned
      // day in the past rolls to today, as in the Today view. Overdue is about deadlines only.
      const plannedDay = t => { const d = dayOf(t.planned); return d && d < T ? T : d; };
      if (a === "today") return t => dayOf(t.due) === T || plannedDay(t) === T;
      if (a === "overdue" || a === "od") return t => (!!t.due && (String(t.due).length > 10 ? toDate(t.due) < F.now : dayOf(t.due) < T)) || (F.plannedOverdue && !t.due && !!t.planned && (String(t.planned).length > 10 ? toDate(t.planned) < F.now : dayOf(t.planned) < T));
      if (a === "tomorrow") { const d = ymd(addD(F.today, 1)); return t => dayOf(t.due) === d || plannedDay(t) === d; }
      if (a === "no date") return t => !t.due && !t.planned;
      if (a === "no due date") return t => !t.due;
      if ((m = a.match(/^(\d+)\s*days?$/))) { const e = ymd(addD(F.today, +m[1])); const inR = d => !!d && d >= T && d <= e; return t => inR(dayOf(t.due)) || inR(plannedDay(t)); }
      if ((m = a.match(/^p([1-4])$/))) { const p = +m[1]; return t => { const v = t.priority || 0; return p === 1 ? v >= 4 : p === 2 ? v === 3 : p === 3 ? v === 2 : v <= 1; }; }
      // Sigils follow the active quick-add mode, so a query reads the way capture writes: Mindwtr / Super Productivity
      // "#tag +project", Todoist "#project @label" (a context of that name matches too), otherwise "#project +tag @context".
      const projPrefix = n => t => { const p = F.projects[t.projectId]; return !!p && norm(p.name).startsWith(n); };
      const tagFirst = F.mode === "mindwtr" || F.mode === "superprod";
      if (a[0] === "#" && a.length > 1) { if (tagFirst || F.mode === "ticktick") { const n = a.slice(1); return t => hier(t.tags, n); } return projPrefix(norm(a.slice(1))); }
      if (a[0] === "~" && a.length > 1 && F.mode === "ticktick") return projPrefix(norm(a.slice(1)));
      if (a[0] === "@" && a.length > 1) { const n = a.slice(1); if (F.mode === "todoist") return t => hier(t.tags, n) || hier(t.contexts, n); return t => hier(t.contexts, n); }
      if (a[0] === "+" && a.length > 1) return plusTerm(a.slice(1), F); // round 3: a tag (and, in Mindwtr / SP modes, a project)
      if (["starred", "important", "star"].includes(a)) return t => !!t.starred;
      if (a === "myday" || a === "my day") return t => (F.vs ? F.vs(t, "myDay") : t.myDay) === T; // F.vs: a shared space's task as this member sees it (C68)
      if (a === "focused" || a === "focus") return t => !!(F.vs ? F.vs(t, "focused") : t.focused);
      if (STATUS_TOK[a]) { const st = STATUS_TOK[a]; return t => t.status === st; }
      if ((m = a.match(/^energy:(\w+)$/))) {
        const e = ENERGY[m[1]];
        if (!e) { errors.push(`Unknown energy '${m[1]}'. Use low, med or high.`); return () => false; }
        return t => t.energy === e || (e === "medium" && t.energy === "med");
      }
      if ((m = a.match(/^time\s*(<=|>=|<|>|=)\s*(\d+)$/))) {
        const v = +m[2], op = m[1];
        // round 11 (MS To Do bug 1): "Include tasks that don't have a value set" keeps tasks without an estimate
        return t => { const e = t.estimate; if (!e) return F.includeNulls; return op === "<=" ? e <= v : op === ">=" ? e >= v : op === "<" ? e < v : op === ">" ? e > v : e === v; };
      }
      if (/^time\s*[:=]\s*none$/.test(a)) return t => !t.estimate; // no estimate yet
      if (/^time\b/.test(a)) errors.push(`Couldn't read '${raw.trim()}'. Use time<=30, time>60 or time=15.`);
      if ((m = a.match(/^planned:(<=|>=|<|>|=)?(.*)$/))) {
        // planned:today · planned:tomorrow · planned:<=7d · planned:2026-11-20 · planned:none · planned:any
        const op = m[1] || "=", v = m[2].trim();
        if (v === "none") return t => !t.planned;
        if (v === "any") return t => !!t.planned;
        const rel = /^(\d+)([dwm])$/.exec(v);
        const day = v === "today" ? F.T : v === "tomorrow" ? ymd(addD(F.today, 1)) : rel ? ymd(rel[2] === "d" ? addD(F.today, +rel[1]) : rel[2] === "w" ? addD(F.today, 7 * rel[1]) : addM(F.today, +rel[1])) : toDate(v) && v.length === 10 ? v : null;
        if (!day) { errors.push(`Couldn't read the date '${v}' in planned:. Use today, tomorrow, 7d, 2w or 2026-01-15.`); return () => false; }
        return t => { const d = dayOf(t.planned); if (!d) return false; return op === "=" ? d === day : op === "<" ? d < day : op === "<=" ? d <= day : op === ">" ? d > day : d >= day; };
      }
      if (a === "repeat" || a === "recurring") return t => !!(t.recurrence || t.repeat);
      if (a === "no project") return t => !t.projectId;
      if (a === "no context") return t => !(t.contexts || []).length;
      if (a === "no tag" || a === "no label") return t => !(t.tags || []).length;
      const w = a.replace(/^search:\s*/, "").replace(/^"(.*)"$/, "$1");
      return t => textOf(t).includes(w);
    };
    const fn = toks.length ? expr() : () => true;
    return { fn, errors, wantsDone: TW_WANTS_DONE.test(q) };
  }

  /* Taskwarrior / wave-11 "NOT x" (bug: it used to be read as the word "NOT"). Outside the Vikunja dialect (where
     "not in" is an operator) a bare upper-case NOT before a term becomes that dialect's negation: "!" when the query
     already uses the trellis operators & | !, otherwise "-" (Mindwtr exclude: NOT #tag, NOT project:X, NOT word). */
  function normalizeNot(q) {
    q = String(q == null ? "" : q);
    if (!/(?:^|[\s(])NOT\s+\S/.test(q) || dialect(q) === "vikunja") return q;
    const masked = q.replace(/"[^"]*"?/g, m => " ".repeat(m.length));
    const bang = /[&|!]/.test(masked.replace(/(?:^|[\s(])NOT(?=\s)/g, " "));
    let out = "", i = 0; const re = /(^|[\s(])NOT\s+(?=\S)/g; let m;
    while ((m = re.exec(masked))) {
      out += q.slice(i, m.index) + m[1] + (bang ? "!" : "-"); i = m.index + m[0].length;
      // round-2 bug 4: "-+OVERDUE" was a text search; the "-" dialect reads -OVERDUE (virtual tag) and -#tag (a tag)
      const plus = bang ? null : /^\+([\p{L}\p{N}_./-]+)/u.exec(q.slice(i));
      if (plus) { out += TW_VT.includes(plus[1]) ? "" : "#"; i += 1; }
    }
    return out + q.slice(i);
  }
  /* round 2: limit:N / limit:page caps a list after sorting (Taskwarrior's limit:); the term is taken out of the filter
     and the list views read it with Filter.limitOf (js/taskwarrior/virtual-tags-and-timers.js). */
  const LIMIT_RE = /(^|\s)limit:(\d{1,5}|page)(?=\s|$)/i;
  // round 3 (bug 12): limit:0, limit:-1 and limit:abc are errors with a message (they used to show nothing, or search the text)
  const LIMIT_BAD_RE = /(^|\s)limit:(\S*)(?=\s|$)/i;
  /** Take limit:N or limit:page out of a query: {limit, query[, error]}; limit:0 or a non-number gives an error and is
   * removed. */
  function limitOf(query) {
    const q = String(query == null ? "" : query); const m = LIMIT_RE.exec(q);
    const strip = re => q.replace(re, " ").replace(/\s+/g, " ").trim();
    if (m && +m[2] !== 0) return { limit: m[2].toLowerCase() === "page" ? "page" : +m[2], query: strip(LIMIT_RE) };
    if (m) return { limit: 0, query: strip(LIMIT_RE), error: "limit:0 would hide every row. Use limit:1 or more, or limit:page." };
    const bad = LIMIT_BAD_RE.exec(q.replace(/"[^"]*"?/g, x => " ".repeat(x.length)));
    if (bad) return { limit: null, query: strip(LIMIT_BAD_RE), error: `limit:${bad[2]} is not a number of rows. Use limit:1 or more, or limit:page.` };
    return { limit: null, query: q };
  }
  const withLimitError = (c, lim) => (lim.error ? Object.assign(c, { errors: [lim.error].concat(c.errors || []) }) : c);
  /** Filter.compile: compile a query in its dialect (limit:N applied; Todoist comma lists give one part per list) to
   * {dialect, errors, test[, parts, limit]}. test refuses deleted tasks, and done ones unless the query asks for them. */
  function compileQuery(query, ctx) {
    const lim = limitOf(query); if (lim.limit != null) return withLimitError(Object.assign(compileQuery(lim.query, ctx), { limit: lim.limit }), lim);
    if (lim.error) return withLimitError(compileQuery(lim.query, ctx), lim);
    const q = normalizeNot(query);
    const F = fctx(ctx);
    const d = dialect(q);
    // Todoist: "today, overdue" shows one list per comma-separated part (a Mindwtr "status:next,waiting" keeps its comma).
    if (d !== "vikunja" && q.includes(",")) {
      const parts = splitLists(q);
      if (parts.length > 1 && parts.every(Boolean) && (d === "trellis" || /,\s/.test(q))) {
        const cs = parts.map(p => Object.assign(compileQuery(p, ctx), { query: p }));
        return { dialect: d, errors: [].concat(...cs.map(c => c.errors)), wantsDeleted: cs.some(c => c.wantsDeleted), parts: cs.map(c => ({ query: c.query, test: c.test })), test: task => cs.some(c => c.test(task)) };
      }
    }
    const c = d === "vikunja" ? compileVikunja(q, F) : d === "mindwtr" ? compileMindwtr(q, F) : compileTrellis(q, F);
    const fn = c.fn, del = TW_WANTS_DEL.test(q);
    return {
      dialect: d,
      errors: c.errors,
      wantsDeleted: del, // callers that list tasks include the Trash when this is set
      test: task => {
        if (!task || (task.deletedAt && !del)) return false;
        if (!fn) return false;
        if (!c.wantsDone && !del && isDone(task)) return false;
        return !!fn(task);
      },
    };
  }
  const validate = (query, ctx) => compileQuery(query, ctx).errors;

  /* ---- Vikunja scoped search prefixes (search box): *label, +project, !3, plus free words ---- */
  const SCOPED_ANY = /(?:^|\s)(?:[*+](?:"[^"]+"|[^\s"])|![1-5](?=\s|$))/;
  /** Whether a trellis-dialect query uses Vikunja scoped prefixes: in vikunja mode any *label / +project / !n, else
   * only a query starting with *label or !1–!5. */
  function isScoped(q, mode) {
    q = String(q || "").trim();
    if (!q || dialect(q) !== "trellis") return false;
    if (mode === "vikunja") return SCOPED_ANY.test(q);
    return /^(?:\*(?:"[^"]+"|[^\s"])|![1-5](?=\s|$))/.test(q);
  }
  /** Compile a Vikunja scoped search (*label, +project with sub-projects or a name prefix, !priority, other words in
   * title, notes, comments or assignee) to {fn, errors}; an unknown project is an error. */
  function compileScoped(q, F) {
    const labels = [], projs = [], prios = [];
    const rest = String(q).replace(/(^|\s)([*+])(?:"([^"]+)"|(\S+))|(^|\s)!([1-5])(?=\s|$)/g, (m, s1, sig, quoted, word, s2, pr) => {
      if (pr) { prios.push(+pr); return " "; }
      const v = lc(quoted || word).trim(); if (!v) return m;
      (sig === "*" ? labels : projs).push(v); return " ";
    });
    const words = rest.toLowerCase().split(/\s+/).filter(Boolean);
    const projSets = projs.map(v => {
      let ids = projectIds(F, v);
      if (!ids.size) { const n = norm(v); Object.keys(F.projects).forEach(id => { if (norm(F.projects[id].name).startsWith(n)) projectIds(F, id).forEach(x => ids.add(x)); }); }
      return ids;
    });
    const errors = projSets.some(x => !x.size) ? [`No project matches "+${projs[projSets.findIndex(x => !x.size)]}".`] : [];
    const fn = t => labels.every(l => hier(t.tags, l) || (t.tags || []).some(x => lc(x).startsWith(l)))
      && projSets.every(ids => ids.has(t.projectId))
      && (!prios.length || prios.includes(t.priority || 0))
      && words.every(w => (textOf(t) + " " + lc(t.assignee)).includes(w));
    return { fn, errors, wantsDone: false };
  }
  /** Search-box query: Vikunja scoped prefixes when they apply (see isScoped), otherwise the filter dialects. */
  function compileSearch(query, ctx) {
    ctx = ctx || {};
    const lim = limitOf(query); if (lim.limit != null) return withLimitError(Object.assign(compileSearch(lim.query, ctx), { limit: lim.limit }), lim);
    if (lim.error) return withLimitError(compileSearch(lim.query, ctx), lim);
    query = normalizeNot(query);
    if (!isScoped(query, ctx.mode)) return compileQuery(query, ctx);
    const c = compileScoped(String(query), fctx(ctx));
    return { dialect: "vikunja-search", errors: c.errors, test: task => !!task && !task.deletedAt && !isDone(task) && !!c.fn(task) };
  }

  // Layers "filter:compile" / "filter:search" (CONTRACT.md section 5; none in Node); calls in this file use the plain functions
  const viaLayers = (n, f) => function () { const L = globalThis.Layers; return L ? L.run(n, f, arguments, this) : f.apply(this, arguments); };
  const FilterApi = { compile: viaLayers("filter:compile", compileQuery), search: viaLayers("filter:search", compileSearch), isScoped, validate, dialect, normalizeNot, limitOf, dateMath: (v, now, weekStart) => dateMath(v, fctx({ now, weekStart })), wildcard, setContext: fn => { planeContext = fn || null; }, setTasks: fn => { taskContext = fn || null; }, virtualTags: TW_VT.slice() };
  return { QuickAdd: QuickAddApi, Filter: FilterApi };
})();
if (typeof module !== "undefined") module.exports = { QuickAdd, Filter };
