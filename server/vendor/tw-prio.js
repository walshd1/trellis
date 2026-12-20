/* Vendored from the Trellis app (lib/tw-prio.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/tw-prio.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
(api => { if (typeof module === "object" && module) module.exports = api; else globalThis.TwPrio = api; })((() => {
"use strict";
const LEVEL = Object.freeze({ H: 3, M: 2, L: 1 });
const BANDS = { h: [3, 5], m: [2, 2], l: [1, 1], none: [0, 0], low: [1, 1], medium: [2, 2], med: [2, 2], high: [3, 3], urgent: [4, 4] };
const letter = p => (p >= 3 ? "H" : p === 2 ? "M" : p === 1 ? "L" : null);
function band(w) {
  const s = String(w == null ? "" : w).trim().toLowerCase();
  if (/^[0-5]$/.test(s)) return ([+s, +s]);
  return Object.prototype.hasOwnProperty.call(BANDS, s) ? BANDS[s] : null;
}
const level = w => { const b = band(w); return b ? b[0] : null; };

return { LEVEL, letter, band, level };
})());
