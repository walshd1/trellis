/* Lunar festivals and solar terms for the calendar (window.w7dLunarOf; prefix w7d).
 * Loads lazily (lazy, loaded by js/calendar/calendar.js Lazy.group("calendar")), not at start-up: with the calendar page
 *   (js/calendar/holidays.js asks it for the calendar's lunar line; dates in rows use W7Lunar and Pipes "lunar:label").
 * Tests: wave7-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W7D) return;
  const IT = LXP("w7d.");

  /* ======================================================================
     8. LUNAR CALENDAR (TickTick 116 / 57): js/calendar/holidays.js asks w7dLunarOf(d) for the calendar's lunar line. The
        date comes from the embedded 1900–2100 table (js/calendar/lunar.js); a lunar festival or solar term replaces
        the day number, as in TickTick.
     ====================================================================== */
  const FEST_EN = { springFestival: "Spring Festival", lantern: "Lantern Festival", dragonHead: "Dragon Raises Head", dragonBoat: "Dragon Boat Festival", qixi: "Qixi Festival", ghost: "Ghost Festival", midAutumn: "Mid-Autumn Festival", doubleNinth: "Double Ninth Festival", laba: "Laba Festival", littleNewYear: "Little New Year", newYearsEve: "Lunar New Year's Eve" };
  const TERM_EN = { minorCold: "Minor Cold", majorCold: "Major Cold", springBegins: "Start of Spring", rainWater: "Rain Water", insectsAwaken: "Awakening of Insects", springEquinox: "Spring Equinox", clearBright: "Qingming", grainRain: "Grain Rain", summerBegins: "Start of Summer", grainBuds: "Grain Buds", grainInEar: "Grain in Ear", summerSolstice: "Summer Solstice", minorHeat: "Minor Heat", majorHeat: "Major Heat", autumnBegins: "Start of Autumn", heatEnds: "End of Heat", whiteDew: "White Dew", autumnEquinox: "Autumn Equinox", coldDew: "Cold Dew", frostDescends: "Frost's Descent", winterBegins: "Start of Winter", minorSnow: "Minor Snow", majorSnow: "Major Snow", winterSolstice: "Winter Solstice" };
  const festName = f => IT("fest." + f.key, FEST_EN[f.key] || f.key);
  const termName = t => IT("term." + t.key, TERM_EN[t.key] || t.key);
  const zhUI = () => /^zh/.test(String((typeof I18n !== "undefined" && I18n.lang) || S.settings.language || ""));
  window.w7dLunarOf = d => Pipes.run("lunar:label", lunarLabel(d), d);
  /** A day's lunar label: the month name on the first day, else the day, with its festival or solar term in the interface language; null without W7Lunar. */
  const lunarLabel = d => {
    if (typeof W7Lunar === "undefined") return null;
    const c = W7Lunar.calendarInfo(d); if (!c) return null;
    const base = c.lunar.day === 1 ? c.monthText : c.dayText;
    const special = c.festival ? (zhUI() ? c.festival.zh : festName(c.festival)) : c.term ? (zhUI() ? c.term.zh : termName(c.term)) : "";
    const parts = [IT("lunarLabel", "Lunar date: {month} {day}", { month: c.monthText, day: c.dayText })];
    if (c.festival) parts.push(festName(c.festival) + " (" + c.festival.zh + ")");
    if (c.term) parts.push(IT("termLabel", "Solar term: {name}", { name: termName(c.term) + " (" + c.term.zh + ")" }));
    return { text: special || base, label: parts.join(" · "), festival: c.festival ? c.festival.key : null, term: c.term ? c.term.key : null };
  };
})();
