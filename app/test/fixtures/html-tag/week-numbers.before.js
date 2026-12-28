/* Fixture for app/test/html-tag.smoke.js (HT-73): js/calendar/week-numbers.js exactly as it was before its markup moved to the html
 * tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* Calendar week numbers; holidays on empty schedule days (w7u; adds to W7U, the merged test hook made at start-up by
 * js/tasks/task-names-in-views.js).
 * Loads lazily (lazy, loaded by js/calendar/calendar.js Lazy.group("calendar")), not at start-up: with the calendar page.
 *   Its Settings section ("w7u-wk") is a Lazy.settings stub in js/calendar/calendar.js; this file gives its html
 *   (W7U.wkSettingsHTML).
 * ACT handlers: w7u-wk. Registers: AFTER. Settings written: calWeekNumbers (not in SYNC_KEYS).
 * Tests: extension-order.smoke.js, globals.smoke.js, wave6-ui.smoke.js, wave7-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = W7U; // made at start-up by js/tasks/task-names-in-views.js

  /* ======================================================================
     WEEK NUMBERS (TickTick) AND HOLIDAYS ON EMPTY SCHEDULE DAYS
     ====================================================================== */
  const wkMode = () => { const v = S.settings.calWeekNumbers; return v === "off" || v === "locale" ? v : "iso"; };
  const pd = s => parseYmd(String(s)); // core.js
  const dayDiff = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  /** Locale week rule: {first: 0..6 (0 = Sunday), minDays: 1..7}. */
  function localeWeekRule() {
    const first = typeof calWeekStart === "function" ? calWeekStart() : 1;
    let minDays = null;
    try {
      const lang = (typeof I18n !== "undefined" && I18n.lang) || navigator.language || "en-US";
      const loc = new Intl.Locale(lang.includes("-") ? lang : (navigator.language && navigator.language.startsWith(lang) ? navigator.language : lang));
      const wi = typeof loc.getWeekInfo === "function" ? loc.getWeekInfo() : loc.weekInfo;
      if (wi && wi.minimalDays) minDays = wi.minimalDays;
    } catch (e) {}
    if (!minDays) minDays = first === 1 ? 4 : 1;
    return { first, minDays };
  }
  /** Week number of a date under a rule {first, minDays}; ISO 8601 = {first: 1, minDays: 4}. */
  function weekNumber(d, rule) {
    const r = rule || { first: 1, minDays: 4 }; const dt = pd(d);
    const sow = x => { const k = (x.getDay() - r.first + 7) % 7; return new Date(x.getFullYear(), x.getMonth(), x.getDate() - k); };
    const w1 = y => { const j = new Date(y, 0, 1); const s = sow(j); const inYear = 7 - dayDiff(s, j); return inYear >= r.minDays ? s : new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7); };
    const s = sow(dt); const y = dt.getFullYear();
    let start = w1(y + 1); if (dayDiff(start, s) >= 0) return 1;
    start = w1(y); if (dayDiff(start, s) < 0) start = w1(y - 1);
    return Math.floor(dayDiff(start, s) / 7) + 1;
  }
  W.weekNumber = weekNumber;
  const ISO = { first: 1, minDays: 4 };
  /** Week number for the calendar row/column that starts on `rowStart` (the app's week start), or null when off. */
  function weekOfRow(rowStart) {
    const m = wkMode(); if (m === "off") return null;
    const rule = m === "iso" ? ISO : localeWeekRule();
    const ws = typeof calWeekStart === "function" ? calWeekStart() : 1;
    const dt = pd(rowStart); const off = (rule.first - ws + 7) % 7;
    return weekNumber(ymd(new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + off)), rule);
  }
  W.weekOfRow = weekOfRow;
  const wkLabel = n => IT("wkShort", "W{n}", { n });
  const wkTitle = n => IT("wkLong", "Week {n}", { n });
  const wkSpan = (n, cls = "") => `<span class="w7u-wknum ${cls}" title="${esc(wkTitle(n))}" aria-label="${esc(wkTitle(n))}">${esc(wkLabel(n))}</span>`;
  /** Add the week number (ISO or the locale's) to each row of the month view drawn, unless week numbers are off. */
  function calendarWeekNumbers() {
    if (wkMode() === "off") return;
    $all("#viewBody .tc-month .tc-mrow").forEach(row => {
      if (row.classList.contains("tc-wd") || row.querySelector(".w7u-wknum")) return;
      const c = row.querySelector(".tc-cell[data-v]"); if (!c) return; const n = weekOfRow(c.dataset.v); if (n == null) return;
      c.insertAdjacentHTML("afterbegin", wkSpan(n, "w7u-wk-m"));
    });
    const gut = $1("#viewBody .tc-wk-head > .tc-gut:first-child"); const dh = $1("#viewBody .tc-wk-head .tc-dh[data-v]");
    if (gut && dh && !gut.querySelector(".w7u-wknum")) { const ws = typeof calStartOfWeek === "function" ? calStartOfWeek(dh.dataset.v) : dh.dataset.v; const n = weekOfRow(ws); if (n != null) gut.insertAdjacentHTML("afterbegin", wkSpan(n, "w7u-wk-g")); }
    let last = null;
    $all("#viewBody .tc-agenda .tc-ag-day[data-day] > h3").forEach(h => {
      const d = h.parentElement.dataset.day; const ws = typeof calStartOfWeek === "function" ? calStartOfWeek(d) : d;
      if (ws === last) return; last = ws; if (h.querySelector(".w7u-wknum")) return; const n = weekOfRow(ws); if (n != null) h.insertAdjacentHTML("beforeend", " " + wkSpan(n, "w7u-wk-a"));
    });
  }
  window.calHolidayAt = d => { try { return window.W6U && W6U.holidayOn ? W6U.holidayOn(d) : ""; } catch (e) { return ""; } };
  AFTER.push(meta => { if (!meta || (meta.kind !== "calendar" && !/^calendar/.test(String(S.route || "")))) return; try { calendarWeekNumbers(); } catch (e) { console.error(e); } });
  W.test.calendarWeekNumbers = calendarWeekNumbers;

  /** The "Week numbers" Settings section (its Lazy.settings stub is in js/calendar/calendar.js): ISO, by language, or off. */
  W.wkSettingsHTML = () => {
    const cur = wkMode(); const opts = [["iso", IT("wkIso", "ISO 8601 (weeks start on Monday)")], ["locale", IT("wkLocale", "By language and region")], ["off", IT("wkOff", "Don't show week numbers")]];
    return `<label class="lbl">${esc(IT("wkLabel", "Show week numbers in the calendar"))}<select class="ctl sm" data-act-change="w7u-wk" style="max-width:320px">${opts.map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted w7u-small">${esc(IT("wkSub", "Shown beside each row of the month view, in the week and day views and in the schedule."))}</p>`;
  };
  ACT["w7u-wk"] = el => { if (el.value === "iso") delete S.settings.calWeekNumbers; else S.settings.calWeekNumbers = el.value; saveSettings(); scheduleRender(); };

  addStyle(`
  .w7u-small{font-size:12.5px;margin:4px 0}
  .w7u-wknum{font-size:10.5px;color:var(--muted);font-family:var(--f-mono);line-height:1.2;white-space:nowrap}
  .tc-cell{position:relative}
  .w7u-wk-m{position:absolute;top:6px;inset-inline-end:5px;pointer-events:none}
  .tc-wk-head > .tc-gut:first-child{display:flex;align-items:center;justify-content:center}
  .w7u-wk-a{margin-inline-start:6px;vertical-align:middle}
  .tc-ag-holonly .list:empty{display:none}
  `);
})();
