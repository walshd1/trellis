/* Fixture for app/test/html-tag.smoke.js (HT-73): js/calendar/holidays.js exactly as it was before its markup moved to the html
 * tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* Calendar holidays and lunar dates, with their Settings section (w6u).
 * Loads lazily (lazy, loaded by js/calendar/calendar.js Lazy.group("calendar")), not at start-up: with the calendar page.
 *   Its Settings section ("w6u-cal") is a Lazy.settings stub in js/calendar/calendar.js; this file gives its html
 *   (W6U.calSettingsHTML).
 * ACT handlers: w6u-set. Registers: AFTER.
 * Tests: wave6-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const $all = $$;
  const W = W6U;

  /* ======================================================================
     CALENDAR: HOLIDAYS AND LUNAR DATES (TickTick #116)
     ====================================================================== */
  const HN = { // names of OrgX.COUNTRIES rules, in rule order
    US: ["newYear", "mlk", "presidents", "memorial", "juneteenth", "independence", "labor", "columbus", "veterans", "thanksgiving", "christmas"],
    GB: ["newYear", "goodFriday", "easterMonday", "earlyMay", "springBank", "summerBank", "christmas", "boxing"],
    CA: ["newYear", "goodFriday", "victoria", "canada", "labour", "truth", "thanksgiving", "remembrance", "christmas", "boxing"],
    AU: ["newYear", "australia", "goodFriday", "easterMonday", "anzac", "kingsBirthday", "christmas", "boxing"],
    DE: ["newYear", "goodFriday", "easterMonday", "labourDay", "ascension", "whitMonday", "germanUnity", "christmas", "christmas2"],
    FR: ["newYear", "easterMonday", "labourDay", "veDay", "ascension", "whitMonday", "bastille", "assumption", "allSaints", "armistice", "christmas"],
    ES: ["newYear", "epiphany", "goodFriday", "labourDay", "assumption", "spainDay", "allSaints", "constitution", "immaculate", "christmas"],
    NL: ["newYear", "easterMonday", "kingsDay", "ascension", "whitMonday", "christmas", "christmas2"],
  };
  const HNAME = {
    newYear: "New Year's Day", mlk: "Martin Luther King Jr. Day", presidents: "Presidents' Day", memorial: "Memorial Day", juneteenth: "Juneteenth",
    independence: "Independence Day", labor: "Labor Day", columbus: "Columbus Day", veterans: "Veterans Day", thanksgiving: "Thanksgiving", christmas: "Christmas Day",
    goodFriday: "Good Friday", easterMonday: "Easter Monday", earlyMay: "Early May bank holiday", springBank: "Spring bank holiday", summerBank: "Summer bank holiday",
    boxing: "Boxing Day", victoria: "Victoria Day", canada: "Canada Day", labour: "Labour Day", truth: "National Day for Truth and Reconciliation",
    remembrance: "Remembrance Day", australia: "Australia Day", anzac: "Anzac Day", kingsBirthday: "King's Birthday", labourDay: "Labour Day",
    ascension: "Ascension Day", whitMonday: "Whit Monday", germanUnity: "German Unity Day", christmas2: "Second Day of Christmas", veDay: "Victory in Europe Day",
    bastille: "Bastille Day", assumption: "Assumption Day", allSaints: "All Saints' Day", armistice: "Armistice Day", epiphany: "Epiphany",
    spainDay: "National Day of Spain", constitution: "Constitution Day", immaculate: "Immaculate Conception", kingsDay: "King's Day",
  };
  const holName = k => IT("hol." + k, HNAME[k] || k);
  const hmemo = {};
  /** {"YYYY-MM-DD": name} for one country and year: the rule days, observed substitutes, and the user's own holiday dates. */
  function holidayNames(country, year) {
    const key = country + year; if (hmemo[key]) return hmemo[key];
    const out = {}; const OX = typeof OrgX !== "undefined" ? OrgX : null; const C = OX && OX.COUNTRIES && OX.COUNTRIES[country];
    if (C) {
      const names = HN[country] || [];
      C.rules.forEach(([fn, , from], i) => { if (from && year < from) return; try { const d = OX.ymd(fn(year)); out[d] = names[i] ? holName(names[i]) : IT("holiday", "Holiday"); } catch (e) {} });
      const direct = Object.assign({}, out); const all = OX.holidays(country, year);
      all.forEach(d => {
        if (out[d]) return; let near = null;
        for (let k = 1; k <= 3 && !near; k++) near = direct[addDays(d, -k)] || direct[addDays(d, k)] || null;
        out[d] = near ? IT("holObserved", "{name} (observed)", { name: near }) : IT("holiday", "Holiday");
      });
    }
    return (hmemo[key] = out);
  }
  W.holidayNames = holidayNames;
  const holOn = () => S.settings.calHolidays !== false;
  const lunarOn = () => !!S.settings.calLunar;
  /** The holiday name on day d (the user's own dates, then the country's holidays), or "" when holidays are off or there is none. */
  function holidayOn(d) {
    if (!holOn()) return "";
    const cfg = typeof window.holidayConfig === "function" ? window.holidayConfig() : { country: "", dates: [] };
    const own = (cfg.dates || []).some(x => x === d || (/^\d{2}-\d{2}$/.test(x) && d.slice(5) === x));
    const n = cfg.country ? holidayNames(cfg.country, +d.slice(0, 4))[d] : "";
    return n || (own ? IT("holiday", "Holiday") : "");
  }
  W.holidayOn = holidayOn;
  const cnDay = n => W7Lunar.cnDay(n); // js/calendar/lunar.js (loads later; called only when drawing)
  let lunarFmt = null;
  /** Chinese lunisolar date (Intl): day 1 shows the month name. → {text, label} | null */
  function lunarOf(d) {
    if (typeof window.w7dLunarOf === "function") { const r = window.w7dLunarOf(d); if (r) return r; } // w7d: embedded table + festivals and solar terms (js/calendar/lunar-festivals.js)
    try {
      if (!lunarFmt) lunarFmt = new Intl.DateTimeFormat("zh-u-ca-chinese", { month: "long", day: "numeric" });
      const p = lunarFmt.formatToParts(parseYmd(d)); const day = +((p.find(x => x.type === "day") || {}).value); const mon = (p.find(x => x.type === "month") || {}).value || "";
      if (!day) return null;
      return { text: day === 1 ? mon : cnDay(day), label: IT("lunarLabel", "Lunar date: {month} {day}", { month: mon, day: cnDay(day) }) };
    } catch (e) { return null; }
  }
  W.lunarOf = lunarOf;
  /** The lunar date and holiday shown in a calendar day cell, or "". */
  function calExtrasHTML(d) {
    const h = holidayOn(d); const l = lunarOn() ? lunarOf(d) : null; if (!h && !l) return "";
    return `<span class="w6u-calx">${l ? `<span class="w6u-lunar" title="${esc(l.label)}">${esc(l.text)}</span>` : ""}${h ? `<span class="w6u-hol" title="${esc(h)}">${esc(h)}</span>` : ""}</span>`;
  }
  /** Add the lunar date and holiday to every month-view day cell drawn. */
  function calendarExtras() {
    $all("#viewBody .tc-cell[data-v]").forEach(c => { if (c.querySelector(".w6u-calx")) return; const x = calExtrasHTML(c.dataset.v); if (!x) return; const dn = c.querySelector(".tc-dn"); if (dn) dn.insertAdjacentHTML("afterend", x); if (holidayOn(c.dataset.v)) c.classList.add("w6u-holday"); });
    $all("#viewBody .tc-dh[data-v]").forEach(c => { if (c.querySelector(".w6u-calx")) return; const x = calExtrasHTML(c.dataset.v); if (x) c.insertAdjacentHTML("beforeend", x); });
    $all("#viewBody .tc-ag-day[data-day] > h3").forEach(h => { if (h.querySelector(".w6u-calx")) return; const x = calExtrasHTML(h.parentElement.dataset.day); if (x) h.insertAdjacentHTML("beforeend", " " + x); });
  }
  AFTER.push(meta => { if (!meta || (meta.kind !== "calendar" && !/^calendar/.test(String(S.route || "")))) return; try { calendarExtras(); } catch (e) { console.error(e); } });

  /** The "Holidays and lunar dates in the calendar" Settings section (its Lazy.settings stub is in js/calendar/calendar.js). */
  W.calSettingsHTML = () => {
    const cfg = typeof window.holidayConfig === "function" ? window.holidayConfig() : { country: "" };
    const cn = cfg.country && typeof OrgX !== "undefined" && OrgX.COUNTRIES[cfg.country] ? OrgX.COUNTRIES[cfg.country].name : "";
    return `<label class="switch"><input type="checkbox" data-act-change="w6u-set" data-k="calHolidays" data-def="1" ${holOn() ? "checked" : ""}><span>${esc(IT("calHol", "Show public holidays"))}</span></label>
      <p class="muted w6u-small">${esc(cn ? IT("calHolFrom", "From the holiday calendar: {name}. Change it under Holidays and workdays.", { name: cn }) : IT("calHolNone", "Pick a holiday calendar under Holidays and workdays to see public holidays."))}</p>
      <label class="switch"><input type="checkbox" data-act-change="w6u-set" data-k="calLunar" ${lunarOn() ? "checked" : ""}><span>${esc(IT("calLunar", "Show Chinese lunar dates"))}</span></label>`;
  };
  ACT["w6u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };

  addStyle(`
  .w6u-calx{display:flex;flex-direction:column;gap:1px;min-width:0;font-size:10.5px;line-height:1.2}
  .tc-dh .w6u-calx{align-items:center}
  .w6u-hol{color:oklch(from var(--p1) clamp(var(--ink-min),l,var(--ink-max)) c h);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
  .w6u-lunar{color:var(--muted)}
  .tc-ag-day h3 .w6u-calx{display:inline-flex;flex-direction:row;gap:6px;vertical-align:middle}
  .tc-cell.w6u-holday .tc-dn{color:var(--p1)}
  .w6u-small{font-size:12.5px;margin:4px 0}
  `);
})();
