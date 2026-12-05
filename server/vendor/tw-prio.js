/* Vendored from the Trellis app (lib/tw-prio.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* One Taskwarrior priority table (round-2 audit bug 2; prefix tw2). Every module that reads or writes Taskwarrior's
 * H / M / L uses this: the importer and exporter (js/taskwarrior/taskwarrior.js), the filter term priority:H (js/core/parse.js), urgency
 * (js/taskwarrior/urgency.js) and context write defaults (lib/twb.js). Documented in app/CONTRACT.md "Taskwarrior priority".
 *   Trellis 3 High, 4 Urgent, 5 Do now  <->  H      (import: H -> 3)
 *   Trellis 2 Medium                    <->  M      (import: M -> 2)
 *   Trellis 1 Low                       <->  L      (import: L -> 1)
 *   Trellis 0 None                      <->  no priority
 * API (global TwPrio, module.exports in Node):
 *   LEVEL {H, M, L}           the Trellis level a letter imports as (and a context write default sets)
 *   letter(p) -> "H"|"M"|"L"|null   the letter a Trellis level exports as (and urgency scores)
 *   band(word) -> [lo, hi] | null   the Trellis levels a filter word matches: H/M/L, the Trellis names (low, medium,
 *                                   high, urgent, none) and digits 0–5. Round-3 bug 10: the letter H is the H band, 3–5
 *                                   (High, Urgent and Do now), the same levels export and urgency fold into H, so a
 *                                   Taskwarrior user's priority:H context keeps the most urgent tasks. M and L stay exact
 *                                   (2 and 1); the Trellis names stay exact too (priority:high = 3 only, urgent = 4 only);
 *                                   priority.over:M takes 3–5 and priority.under:H takes 0–2.
 *   level(word) -> number | null    the level a word writes (a band's low end)
 *
 * Loaded by a classic script tag in index.html right before js/core/parse.js (preloaded); vendored to the server as
 * vendor/tw-prio.js. No ACT handlers, hooks or settings. Tests: test/taskwarrior-r2.test.js, test/taskwarrior-r3.test.js,
 * test/twb.test.js. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else /** @type {any} */ (root).TwPrio = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const LEVEL = Object.freeze({ H: 3, M: 2, L: 1 });
  /** @type {Record<string, [number, number]>} */
  const BANDS = { h: [3, 5], m: [2, 2], l: [1, 1], none: [0, 0], low: [1, 1], medium: [2, 2], med: [2, 2], high: [3, 3], urgent: [4, 4] };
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
