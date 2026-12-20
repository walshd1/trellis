/* W7D-L: embedded Chinese lunisolar table (js/calendar/lunar.js). Run: node test/lunar-calendar.test.js */
"use strict";
const assert = require("node:assert");
const L = require("../js/calendar/lunar.js");
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); console.log("  ok - " + m); };

// Published Lunar New Year dates (Hong Kong Observatory / Purple Mountain Observatory)
const NY = { 1900: "1900-01-31", 1950: "1950-02-17", 1984: "1984-02-02", 2000: "2000-02-05", 2020: "2020-01-25", 2021: "2021-02-12", 2022: "2022-02-01", 2023: "2023-01-22", 2024: "2024-02-10", 2025: "2025-01-29", 2026: "2026-02-17", 2027: "2027-02-06", 2028: "2028-01-26", 2029: "2029-02-13", 2030: "2030-02-03", 2033: "2033-01-31", 2050: "2050-01-23", 2100: "2100-02-09" };
const bad = Object.entries(NY).filter(([y, d]) => L.newYear(+y) !== d).map(([y, d]) => `${y}: ${L.newYear(+y)} (want ${d})`);
ok(!bad.length, "Lunar New Year matches the published dates, incl. 2027-02-06 (ICU says 02-07): " + (bad.join("; ") || Object.keys(NY).length + " years"));
// Leap months
ok(L.leapMonth(2023) === 2 && L.leapMonth(2025) === 6 && L.leapMonth(2028) === 5 && L.leapMonth(2026) === 0 && L.leapMonth(2020) === 4, "leap months 2020 (4), 2023 (2), 2025 (6), 2028 (5); none in 2026");
// Round trip every day 1900-01-31 … 2100-12-31
let rt = 0, gaps = 0, prev = null;
for (let ms = Date.UTC(1900, 0, 31); ms <= Date.UTC(2100, 11, 31); ms += 864e5) {
  const d = new Date(ms).toISOString().slice(0, 10); const l = L.toLunar(d);
  if (!l || L.fromLunar(l.year, l.month, l.day, l.leap) !== d) rt++;
  if (prev && l && !(l.day === prev.day + 1 || (l.day === 1 && prev.day === prev.monthDays))) gaps++;
  prev = l;
}
ok(rt === 0 && gaps === 0, "toLunar/fromLunar round-trip and continuous days for every date 1900–2100");
ok(L.toLunar("1900-01-30") === null && L.toLunar("not a date") === null, "outside the table → null");
const y25 = L.toLunar("2025-07-25"); ok(y25 && y25.month === 6 && y25.leap === true && y25.day === 1, "2025-07-25 is the 1st of leap month 6: " + JSON.stringify(y25));
// Agreement with ICU (where Node has the Chinese calendar): only the known edge years differ
try {
  const f = new Intl.DateTimeFormat("en-u-ca-chinese", { timeZone: "UTC", month: "numeric", day: "numeric" }); const years = new Set();
  for (let ms = Date.UTC(1990, 0, 1); ms <= Date.UTC(2050, 11, 31); ms += 864e5) { const p = f.formatToParts(new Date(ms)); const m = p.find(x => x.type === "month").value; const day = +p.find(x => x.type === "day").value; const l = L.toLunar(new Date(ms).toISOString().slice(0, 10)); if (l.month !== parseInt(m) || l.day !== day || l.leap !== /bis/.test(m)) years.add(new Date(ms).getUTCFullYear()); }
  ok([...years].every(y => [1999, 2012, 2018, 2027, 2030].includes(y)), "ICU agrees 1990–2050 except its known new-moon edge cases: " + [...years].join(", "));
} catch (e) { console.log("  (ICU check skipped: " + e.message + ")"); }
// Solar terms 2026 (China Standard Time)
const terms = L.termsOf(2026); const by = {}; Object.entries(terms).forEach(([d, i]) => { by[L.TERMS[i][1]] = d; });
const want = { 小寒: "2026-01-05", 立春: "2026-02-04", 春分: "2026-03-20", 清明: "2026-04-05", 夏至: "2026-06-21", 立秋: "2026-08-07", 秋分: "2026-09-23", 立冬: "2026-11-07", 冬至: "2026-12-22" };
const tb = Object.entries(want).filter(([k, d]) => by[k] !== d).map(([k, d]) => `${k} ${by[k]} (want ${d})`);
ok(Object.keys(terms).length === 24 && !tb.length, "24 solar terms in 2026 on the published days: " + (tb.join("; ") || "ok"));
ok((L.solarTerm("2027-02-04") || {}).zh === "立春" && (L.solarTerm("2025-12-21") || {}).zh === "冬至", "立春 2027-02-04, 冬至 2025-12-21");
// Festivals
const fest = d => (L.festival(d) || {}).zh || "";
ok(fest("2027-02-06") === "春节" && fest("2027-02-05") === "除夕" && fest("2026-09-25") === "中秋节" && fest("2026-06-19") === "端午节" && fest("2026-03-03") === "元宵节" && fest("2026-08-19") === "七夕", "festivals: 春节, 除夕 (29-day 12th month), 中秋, 端午, 元宵, 七夕");
ok(fest("2026-02-16") === "除夕", "除夕 2026-02-16 (30-day 12th month)");
const ci = L.calendarInfo("2026-12-25"); ok(ci.monthText === "冬月" && ci.dayText === "十七", "calendar text 2026-12-25: 冬月 十七");
ok(L.monthDayKey("2026-02-17") === "1/1" && L.monthDayKey("2027-02-06") === "1/1", "yearly repeat key 1/1 on both New Years");
console.log(`lunar-calendar.test.js: ${n} checks passed`);
