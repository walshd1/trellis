// @ts-check
/* One Taskwarrior priority table (round-2 audit bug 2; prefix tw2). Every module that reads or writes Taskwarrior's
 * H / M / L uses this: the importer and exporter (js/taskwarrior-a.js), the filter term priority:H (js/parse.js), urgency
 * (js/tw-urgency.js) and context write defaults (lib/twb.js). Documented in app/CONTRACT.md "Taskwarrior priority".
 *   Trellis 3 High, 4 Urgent, 5 Do now  <->  H      (import: H -> 3)
 *   Trellis 2 Medium                    <->  M      (import: M -> 2)
 *   Trellis 1 Low                       <->  L      (import: L -> 1)
 *   Trellis 0 None                      <->  no priority
 * API (global TwPrio, module.exports in Node):
 *   LEVEL {H, M, L}           the Trellis level a letter imports as (and a context write default sets)
 *   letter(p) -> "H"|"M"|"L"|null   the letter a Trellis level exports as (and urgency scores)
 *   band(word) -> [lo, hi] | null   the Trellis levels a filter word matches: H/M/L, the Trellis names (low, medium,
 *                                   high, urgent, none) and digits 0–5. Urgent (4) and Do now (5) lie above Taskwarrior's
 *                                   scale: the filter priority:H is exactly High and priority.over:M takes 3, 4 and 5,
 *                                   while export and urgency fold 4 and 5 into H.
 *   level(word) -> number | null    the level a word writes (a band's low end) */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else /** @type {any} */ (root).TwPrio = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const LEVEL = Object.freeze({ H: 3, M: 2, L: 1 });
  /** @type {Record<string, [number, number]>} */
  const BANDS = { h: [3, 3], m: [2, 2], l: [1, 1], none: [0, 0], low: [1, 1], medium: [2, 2], med: [2, 2], high: [3, 3], urgent: [4, 4] };
  /** @param {number} p */
  const letter = p => (p >= 3 ? "H" : p === 2 ? "M" : p === 1 ? "L" : null);
  /** @param {string} w */
  function band(w) {
    const s = String(w == null ? "" : w).trim().toLowerCase();
    if (/^[0-5]$/.test(s)) return /** @type {[number, number]} */ ([+s, +s]);
    return Object.prototype.hasOwnProperty.call(BANDS, s) ? BANDS[s] : null;
  }
  /** @param {string} w */
  const level = w => { const b = band(w); return b ? b[0] : null; };
  return { LEVEL, letter, band, level };
});
