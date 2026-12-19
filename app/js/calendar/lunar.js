/* Chinese lunisolar calendar from an embedded table (TickTick lunar dates; w7d). Pure module, no DOM.
 *
 * LUNAR_INFO holds the standard 1900–2100 lunar data used by most open calendars (public astronomical data, as
 * published by the Purple Mountain Observatory / Hong Kong Observatory tables): per lunar year,
 *   bits 0–3  leap month number (0 = none)
 *   bits 4–15 months 1..12 (bit 15 = month 1): 1 = 30 days, 0 = 29 days
 *   bit 16    the leap month has 30 days
 * Lunar year 1900 begins on 1900-01-31. The table does not depend on ICU, so it also gives the published
 * Lunar New Year 2027 (Feb 6) where some ICU versions say Feb 7.
 *
 * Solar terms (节气) are computed from the Sun's apparent longitude (Meeus, "Astronomical Algorithms" ch. 25, low
 * accuracy, ~0.01°, ≈ 15 min) in China Standard Time (UTC+8).
 *
 * W7Lunar.toLunar("2027-02-06") → {year: 2027, month: 1, day: 1, leap: false, monthDays: 30}
 * W7Lunar.fromLunar(2027, 1, 1) → "2027-02-06"; W7Lunar.festival(d), W7Lunar.solarTerm(d), W7Lunar.calendarInfo(d)
 * Loads at start-up (an index.html script), main global W7Lunar.
 * Tests: globals.smoke.js, todo-tt.smoke.js, wave7-data.smoke.js, lunar-calendar.test.js.
 */
"use strict";
const W7Lunar = (() => {
  const LUNAR_INFO = [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, // 1900-1909
    0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, // 1910-1919
    0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, // 1920-1929
    0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, // 1930-1939
    0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, // 1940-1949
    0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, // 1950-1959
    0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, // 1960-1969
    0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, // 1970-1979
    0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, // 1980-1989
    0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0, // 1990-1999
    0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, // 2000-2009
    0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, // 2010-2019
    0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, // 2020-2029
    0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, // 2030-2039
    0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, // 2040-2049
    0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0, // 2050-2059
    0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, // 2060-2069
    0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, // 2070-2079
    0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, // 2080-2089
    0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252, // 2090-2099
    0x0d520, // 2100
  ];
  const FIRST = 1900, LAST = 2100;
  const DAY = 864e5;
  const BASE = Date.UTC(1900, 0, 31); // lunar 1900-01-01
  const dnum = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const ymd = ms => new Date(ms).toISOString().slice(0, 10);
  const info = y => LUNAR_INFO[y - FIRST];
  const leapMonth = y => info(y) & 0xf;
  const leapDays = y => (leapMonth(y) ? (info(y) & 0x10000 ? 30 : 29) : 0);
  const monthDays = (y, m) => (info(y) & (0x10000 >> m) ? 30 : 29);
  function yearDays(y) { let n = 348; for (let b = 0x8000; b > 0x8; b >>= 1) if (info(y) & b) n++; return n + leapDays(y); }
  // Cumulative day offset of each lunar new year from BASE
  const NY = [0];
  for (let y = FIRST; y <= LAST; y++) NY.push(NY[NY.length - 1] + yearDays(y));
  /** Lunar date of a Gregorian "YYYY-MM-DD" (1900-01-31 … 2101-01-28), or null outside the table. */
  function toLunar(d) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(d || ""))) return null;
    let off = Math.round((dnum(String(d).slice(0, 10)) - BASE) / DAY); if (off < 0 || off >= NY[NY.length - 1]) return null;
    let i = 0; while (NY[i + 1] <= off) i++;
    const year = FIRST + i; off -= NY[i];
    const lm = leapMonth(year);
    for (let m = 1; m <= 12; m++) {
      let n = monthDays(year, m);
      if (off < n) return { year, month: m, day: off + 1, leap: false, monthDays: n };
      off -= n;
      if (m === lm) { n = leapDays(year); if (off < n) return { year, month: m, day: off + 1, leap: true, monthDays: n }; off -= n; }
    }
    return null;
  }
  /** Gregorian date of lunar year/month/day (leap = the leap month of that number). Days past the month end clamp. */
  function fromLunar(year, month, day, leap) {
    if (year < FIRST || year > LAST || month < 1 || month > 12) return null;
    if (leap && leapMonth(year) !== month) return null;
    let off = NY[year - FIRST]; const lm = leapMonth(year);
    for (let m = 1; m < month; m++) { off += monthDays(year, m); if (m === lm) off += leapDays(year); }
    if (leap) off += monthDays(year, month);
    const n = leap ? leapDays(year) : monthDays(year, month);
    return ymd(BASE + (off + Math.max(1, Math.min(n, day)) - 1) * DAY);
  }
  const newYear = y => fromLunar(y, 1, 1, false);

  /* ---------- solar terms ---------- */
  // 24 terms by solar longitude 15k°, starting at 小寒 (285°) so index 0..23 runs through the Gregorian year.
  const TERMS = [
    ["minorCold", "小寒", 285], ["majorCold", "大寒", 300], ["springBegins", "立春", 315], ["rainWater", "雨水", 330], ["insectsAwaken", "惊蛰", 345], ["springEquinox", "春分", 0],
    ["clearBright", "清明", 15], ["grainRain", "谷雨", 30], ["summerBegins", "立夏", 45], ["grainBuds", "小满", 60], ["grainInEar", "芒种", 75], ["summerSolstice", "夏至", 90],
    ["minorHeat", "小暑", 105], ["majorHeat", "大暑", 120], ["autumnBegins", "立秋", 135], ["heatEnds", "处暑", 150], ["whiteDew", "白露", 165], ["autumnEquinox", "秋分", 180],
    ["coldDew", "寒露", 195], ["frostDescends", "霜降", 210], ["winterBegins", "立冬", 225], ["minorSnow", "小雪", 240], ["majorSnow", "大雪", 255], ["winterSolstice", "冬至", 270],
  ];
  const rad = x => (x * Math.PI) / 180;
  const norm = x => ((x % 360) + 360) % 360;
  /** Apparent geocentric longitude of the Sun (degrees) at Julian Ephemeris Day jde. */
  function sunLon(jde) {
    const T = (jde - 2451545.0) / 36525;
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(rad(M)) + (0.019993 - 0.000101 * T) * Math.sin(rad(2 * M)) + 0.000289 * Math.sin(rad(3 * M));
    const om = 125.04 - 1934.136 * T;
    return norm(L0 + C - 0.00569 - 0.00478 * Math.sin(rad(om)));
  }
  const JD_UNIX = 2440587.5;
  const deltaT = y => { const t = (y - 2000) / 100; return 64.7 + 64.3 * t + 30 * t * t; }; // seconds, rough (adequate 1900–2100 at day resolution)
  const termMemo = {};
  /** {"YYYY-MM-DD": termIndex} of a Gregorian year, dates in China Standard Time. */
  function termsOf(year) {
    if (termMemo[year]) return termMemo[year];
    const out = {};
    TERMS.forEach(([, , lon], i) => {
      // first guess: terms are ~15.2 days apart from 小寒 (~Jan 5-6)
      let jd = Date.UTC(year, 0, 6) / DAY + JD_UNIX + i * 15.2184;
      for (let k = 0; k < 6; k++) { let diff = norm(lon - sunLon(jd)); if (diff > 180) diff -= 360; jd += diff / 0.98564736; if (Math.abs(diff) < 1e-6) break; }
      const utcMs = (jd - JD_UNIX) * DAY - deltaT(year) * 1000; // TT → UT
      out[ymd(utcMs + 8 * 3600e3)] = i;
    });
    return (termMemo[year] = out);
  }
  /** The solar term that falls on date d, as {key, zh, index}, or null. */
  function solarTerm(d) {
    const s = String(d || "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const i = termsOf(+s.slice(0, 4))[s]; if (i == null) return null;
    return { key: TERMS[i][0], zh: TERMS[i][1], index: i };
  }

  /* ---------- festivals ---------- */
  const FEST = [[1, 1, "springFestival", "春节"], [1, 15, "lantern", "元宵节"], [2, 2, "dragonHead", "龙抬头"], [5, 5, "dragonBoat", "端午节"], [7, 7, "qixi", "七夕"], [7, 15, "ghost", "中元节"],
    [8, 15, "midAutumn", "中秋节"], [9, 9, "doubleNinth", "重阳节"], [12, 8, "laba", "腊八节"], [12, 23, "littleNewYear", "小年"]];
  /** Lunar festival on a Gregorian date (not in a leap month), incl. 除夕 on the last day of the 12th month. */
  function festival(d) {
    const l = toLunar(d); if (!l || l.leap) return null;
    const f = FEST.find(x => x[0] === l.month && x[1] === l.day); if (f) return { key: f[2], zh: f[3] };
    if (l.month === 12 && l.day === l.monthDays && !(leapMonth(l.year) === 12)) return { key: "newYearsEve", zh: "除夕" };
    return null;
  }
  const CN_NUM = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  const CN_MON = ["", "正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "冬", "腊"];
  const cnDay = n => (n <= 10 ? "初" + CN_NUM[n] : n < 20 ? "十" + CN_NUM[n - 10] : n === 20 ? "二十" : n < 30 ? "廿" + CN_NUM[n - 20] : "三十");
  const cnMonth = (m, leap) => (leap ? "闰" : "") + CN_MON[m] + "月";
  /** Everything the calendar shows for a date: {lunar, dayText, monthText, festival, term} or null. */
  function calendarInfo(d) {
    const l = toLunar(d); if (!l) return null;
    return { lunar: l, dayText: cnDay(l.day), monthText: cnMonth(l.month, l.leap), festival: festival(d), term: solarTerm(d) };
  }
  /** "M/D" key for yearly lunar repeats (a leap month counts as its regular month). */
  const monthDayKey = d => { const l = toLunar(d); return l ? l.month + "/" + l.day : null; };
  return { LUNAR_INFO, TERMS, toLunar, fromLunar, newYear, leapMonth, monthDays, leapDays, yearDays, solarTerm, termsOf, festival, calendarInfo, cnDay, cnMonth, monthDayKey, sunLon };
})();
if (typeof module !== "undefined") module.exports = W7Lunar;
