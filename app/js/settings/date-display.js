/* How dates show (prefix w10u, strings w10u.*; adds to the W10U hook of js/settings/settings-search.js): the 12 / 24-hour time
 * format (wraps Date#toLocaleTimeString / toLocaleString / toLocaleDateString to add an hourCycle when S.settings.timeFormat is
 * set; W10U.hourCycle), task age in rows (S.settings.showTaskAge; ROW_META chip; W10U.ageText) with their Settings section, and
 * lunar dates in the UI language outside a Chinese UI (Pipes "lunar:label"). Loads at start-up (index.html, after
 * settings-search.js). Registers: SETTINGS_SECTIONS w10u-display (Appearance), ROW_META, Pipes lunar:label.
 * Tests: test/wave10-ui.smoke.js. */
"use strict";
(() => {
  const IT = LXP("w10u.");
  const W = W10U;
  const lang = () => String((typeof I18n !== "undefined" && I18n.lang) || "en");
  const cat = settingsCategory; // js/core/core.js

  /* ======================================================================
     2. TIME FORMAT 12 / 24 HOURS (Mindwtr A27)
     ====================================================================== */
  // js/i18n/languages.js already routes Date#toLocale*String through the chosen language. On top of that, when a time format is
  // chosen, any call that shows a time gets hourCycle h12 / h23 (unless the caller fixed one itself).
  const hourCycle = () => { const f = S.settings && S.settings.timeFormat; return f === "24" ? "h23" : f === "12" ? "h12" : null; };
  const COMP = ["weekday", "era", "year", "month", "day", "dayPeriod", "hour", "minute", "second", "fractionalSecondDigits", "dateStyle", "timeStyle"];
  /** Whether a Date#toLocale*String call (method name fn, options opt) shows a time and has no hour12 / hourCycle of
   * its own, so the chosen 12/24-hour format may be added to it. */
  function showsTime(fn, opt) {
    if (opt && (opt.hour12 !== undefined || opt.hourCycle)) return false;
    if (fn === "toLocaleTimeString") return true;
    if (opt && (opt.hour || opt.timeStyle)) return true;
    return fn === "toLocaleString" && (!opt || !COMP.some(k => k in opt));
  }
  (function patchDates() {
    const DP = Date.prototype;
    ["toLocaleTimeString", "toLocaleString", "toLocaleDateString"].forEach(fn => {
      const orig = DP[fn]; if (orig.__w10u) return;
      const w = function (loc, opt) { const hc = hourCycle(); if (hc && showsTime(fn, opt)) opt = Object.assign({}, opt || {}, { hourCycle: hc }); return orig.call(this, loc, opt); };
      w.__w10u = true; w.__ix = orig.__ix; DP[fn] = w;
    });
  })();
  W.hourCycle = hourCycle;

  /* ======================================================================
     3. SHOW TASK AGE (Mindwtr A26)
     ====================================================================== */
  function ageText(ms, now) {
    const d = Math.floor(((now || Date.now()) - ms) / 864e5); if (!(d >= 1)) return "";
    if (d < 14) return IT("ageDays", "{count, plural, one {# day old} other {# days old}}", { count: d });
    if (d < 60) return IT("ageWeeks", "{count, plural, one {# week old} other {# weeks old}}", { count: Math.floor(d / 7) });
    if (d < 730) return IT("ageMonths", "{count, plural, one {# month old} other {# months old}}", { count: Math.floor(d / 30.44) });
    return IT("ageYears", "{count, plural, one {# year old} other {# years old}}", { count: Math.floor(d / 365.25) });
  }
  W.ageText = ageText;
  if (typeof ROW_META !== "undefined") ROW_META.push(t => {
    if (!S.settings.showTaskAge || !t || !t.createdAt || t.deletedAt || (typeof isDoneStatus === "function" ? isDoneStatus(t) : /^(done|archived)$/.test(t.status))) return "";
    const a = ageText(t.createdAt); if (!a) return "";
    let when = ""; try { when = new Date(t.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); } catch (e) {}
    return `<span class="chip w10u-age" title="${esc(IT("ageTitle", "Added {date}", { date: when }))}">${esc(a)}</span>`;
  });

  /* Settings → Appearance: time format and task age */
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w10u-display", title: () => IT("dispTitle", "Time format and task rows"), html: () => {
      const tf = S.settings.timeFormat || ""; const sample = h => { try { const d = new Date(2026, 0, 5, 14, 30); return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hourCycle: h }); } catch (e) { return ""; } };
      return `<div class="fl-grid"><label>${esc(IT("tf", "Time format"))}<select class="ctl" data-act-change="fl-change" data-do="set" data-k="timeFormat" data-type="strnull">
          <option value="" ${tf ? "" : "selected"}>${esc(IT("tfAuto", "Follow the language"))}</option><option value="12" ${tf === "12" ? "selected" : ""}>${esc(IT("tf12", "12-hour ({ex})", { ex: sample("h12") }))}</option><option value="24" ${tf === "24" ? "selected" : ""}>${esc(IT("tf24", "24-hour ({ex})", { ex: sample("h23") }))}</option></select></label></div>
        <p class="muted" style="margin:0;font-size:12px">${esc(IT("tfSub", "Used for every time Trellis shows: task dates, the calendar, reminders and history. Time fields you type in follow your device."))}</p>
        <label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="showTaskAge" data-type="bool" ${S.settings.showTaskAge ? "checked" : ""}><span>${esc(IT("age", "Show task age"))}<div class="sub">${esc(IT("ageSub", "Open tasks show how long ago they were added, such as “12 days old”."))}</div></span></label>`;
    } });
    cat("w10u-display", "appearance");
  }

  /* ======================================================================
     7. LUNAR DATES IN THE UI LANGUAGE (TickTick #116, gap 9)
     ====================================================================== */
  // Outside a Chinese UI the calendar shows the lunar day as a number ("25"; the 1st as "Month 12"), and the tooltip spells
  // it out with the Chinese date in brackets. Festival and solar-term names were already translated (js/calendar/lunar-festivals.js).
  const zhUI = () => /^zh/.test(lang());
  const num = n => { try { return Number(n).toLocaleString(); } catch (e) { return String(n); } };
  Pipes.add("lunar:label", (r, d) => {
    if (!r || zhUI() || typeof W7Lunar === "undefined") return r;
    const c = W7Lunar.calendarInfo(d); if (!c) return r;
    const l = c.lunar; const m = num(l.month), dd = num(l.day);
    const base = l.day === 1 ? (l.leap ? IT("lunarLeapMonth", "Leap month {month}", { month: m }) : IT("lunarMonth", "Month {month}", { month: m })) : dd;
    const special = r.festival || r.term ? r.text : "";
    const parts = String(r.label || "").split(" · "); parts[0] = (l.leap ? IT("lunarLabelLeap", "Lunar date: day {day} of leap month {month}", { day: dd, month: m }) : IT("lunarLabelNum", "Lunar date: day {day} of month {month}", { day: dd, month: m })) + " (" + c.monthText + " " + c.dayText + ")";
    return Object.assign({}, r, { text: special || base, label: parts.join(" · ") });
  });

  addStyle(`
  .chip.w10u-age{color:var(--muted)}
  `);
})();
