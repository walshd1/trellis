"use strict";
/* Trellis: three more property types for a project's tables (docs/benchmarks/GAPS-INDUSTRY.md row T39).
 *
 * What it is: new entries of PROP_TYPES (js/projects/database.js registerType), so they appear in the property type
 * list and work in tables, boards, the task panel, sorting, grouping and column calculations like the other types:
 *   - "rating": a whole number from 1 to 5, shown as stars; typed as a number (0 or nothing clears it);
 *   - "progress": a whole number from 0 to 100, shown as a bar with the percentage;
 *   - "autonumber": read-only, the task's number in its project (the same number as in its key, WEB-12 → 12).
 * A device that has not loaded this file yet shows such a property as text and changes nothing (database.js typeOf).
 * What loads it: the Lazy group "database" (js/projects/database.js; eager "idle"), so it is no start-up code.
 * Tests: test/industry-gaps.smoke.js (IG-39), test/industry-gaps.test.js (IGU-34).
 */
(function () {
  const A = AFDB; // js/projects/database.js (start-up)
  const T = LXP("plx.pt.");
  /** A whole number between lo and hi from what was typed (a decimal comma is accepted), or null when it is not a number. */
  const whole = (s, lo, hi) => { const n = typeof s === "number" ? s : parseFloat(String(s == null ? "" : s).replace(",", ".")); return isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : null; };
  const num = (a, b) => (+a || 0) - (+b || 0);
  A.registerType("rating", { label: () => T("rating", "Rating"), icon: "★", inline: "number", calc: "number", group: true, compare: num,
    parse: s => whole(s, 0, 5) || null, text: v => (v ? String(v) : ""),
    render: (t, f) => { const v = whole(A.getV(t, f), 0, 5) || 0; return v ? `<span class="ptm-rate" role="img" aria-label="${esc(T("ratingOf", "{n} of 5", { n: v }))}">${"★".repeat(v)}<i>${"★".repeat(5 - v)}</i></span>` : ""; } });
  A.registerType("progress", { label: () => T("progress", "Progress bar"), icon: "▰", inline: "number", calc: "number", group: true, compare: num,
    parse: s => whole(s, 0, 100), text: v => (v == null || v === "" ? "" : v + "%"),
    render: (t, f) => { const v = whole(A.getV(t, f), 0, 100); return v == null ? "" : `<span class="ptm-prog"><span class="ptm-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"><i style="width:${v}%"></i></span><span class="afd-num">${v}%</span></span>`; } });
  A.registerType("autonumber", { label: () => T("autonumber", "Auto-number"), icon: "№", computed: true, calc: "number", group: false, compare: num,
    value: t => t.num || null, text: v => (v ? String(v) : ""), render: t => (t.num ? `<span class="afd-num">${esc(t.num)}</span>` : "") });
  addStyle(`.ptm-rate{color:var(--warn,#e8a33d);letter-spacing:1px}.ptm-rate i{font-style:normal;opacity:.25}
  .ptm-prog{display:inline-flex;align-items:center;gap:6px}.ptm-bar{display:inline-block;inline-size:64px;block-size:6px;border-radius:3px;background:var(--line);overflow:hidden}.ptm-bar i{display:block;block-size:100%;background:var(--accent)}`);
})();
