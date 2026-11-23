/* Round 10 clean-room build, wave A: display dates in another calendar (A35, core.js fmtDateCal) and the row-12 guard
   (Mindwtr quick-add style with "Clean up date text" off keeps the date words and still sets the date).
   Run: node app/test/w13-dates.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
try { global.Recur = require("../js/recur.js"); } catch (e) { /* parse.js has a fallback */ }
const { QuickAdd } = require("../js/parse.js");

let pass = 0; const fails = [];
const T = (name, fn) => { try { fn(); pass++; console.log("  ok - " + name); } catch (e) { fails.push(name + ": " + e.message); console.log("FAIL " + name + ": " + e.message); } };

/* fmtDateCal straight from core.js, with the two things it reads (S.settings, parseYmd) */
const src = fs.readFileSync(path.join(__dirname, "..", "js", "core.js"), "utf8");
const block = src.slice(src.indexOf("const CALF = {};"), src.indexOf("function fmtTime("));
const ctx = { S: { settings: {} }, Intl, JSON, Object };
vm.createContext(ctx);
vm.runInContext(`const parseYmd = s => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };\n${block}\nthis.fmtDateCal = fmtDateCal;`, ctx);
const cal = (sys, fmt, s, o) => { ctx.S.settings = { calendarSystem: sys, dateFormat: fmt }; return ctx.fmtDateCal(s, o); };
const supported = c => { try { return new Intl.DateTimeFormat("en", { calendar: c }).resolvedOptions().calendar === c; } catch (e) { return false; } };

T("W13D-01 Gregorian (unset or gregory) leaves the date to the existing formatter", () => {
  assert.strictEqual(cal(undefined, null, "2026-11-21"), null);
  assert.strictEqual(cal("gregory", "dmy", "2026-11-21"), null);
  assert.strictEqual(cal(null, null, "2026-11-21", { month: "long" }), null);
});
T("W13D-02 Persian: the short date carries the Solar Hijri year", () => {
  const s = cal("persian", null, "2026-11-21");
  assert.match(s, /1405/); assert.match(s, /Aban/); assert.match(s, /30/);
  assert.match(cal("persian", null, "2026-11-21T09:30"), /1405/, "a timed value uses its date");
});
T("W13D-03 Date format presets apply to the other calendar's day, month and year", () => {
  assert.strictEqual(cal("persian", "dmy", "2026-11-21"), "30/08/1405");
  assert.strictEqual(cal("persian", "mdy", "2026-11-21"), "08/30/1405");
  assert.match(cal("persian", "dmon", "2026-11-21"), /^30 Aban 1405$/);
  assert.strictEqual(cal("persian", "iso", "2026-11-21"), null, "ISO stays Gregorian (core.js falls through to it)");
});
T("W13D-04 Intl options pass through (calendar headers)", () => {
  assert.match(cal("persian", null, "2026-11-01", { month: "long", year: "numeric" }), /Aban 1405/);
  assert.match(cal("hebrew", null, "2026-11-21", { month: "long", year: "numeric" }), /5787/);
  if (supported("islamic-umalqura")) assert.match(cal("islamic-umalqura", null, "2026-11-21"), /1448/);
  if (supported("buddhist")) assert.match(cal("buddhist", null, "2026-11-21"), /2569/);
  if (supported("japanese")) assert.match(cal("japanese", "dmy", "2026-11-21"), /^21\/11\/R?\S* ?8$|Reiwa|R 8|R8/);
});
T("W13D-05 an unknown calendar id never throws", () => {
  const r = cal("not-a-calendar", null, "2026-11-21");
  assert.ok(r === null || typeof r === "string");
});

/* row 12: Mindwtr style, "Clean up date text" off */
const NOW = new Date(2026, 10, 17, 10, 0); // Tuesday 17 Nov 2026 10:00
T("W13D-06 cleanDates:false (Mindwtr style) keeps the date words in the title and still sets the date", () => {
  const r = QuickAdd.parse("Call the bank tomorrow", { mode: "mindwtr", now: NOW, projects: [], settings: { detectDates: true, cleanDates: false } });
  assert.strictEqual(String(r.due || r.start || "").slice(0, 10), "2026-11-18", JSON.stringify(r));
  assert.match(r.title, /tomorrow/, "the word stays: " + r.title);
  const c = QuickAdd.parse("Call the bank tomorrow", { mode: "mindwtr", now: NOW, projects: [], settings: { detectDates: true, cleanDates: true } });
  assert.strictEqual(c.title, "Call the bank", "with clean-up on the word goes");
  assert.strictEqual(String(c.due || c.start || "").slice(0, 10), "2026-11-18");
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
