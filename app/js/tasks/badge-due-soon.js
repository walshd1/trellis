/* Due-soon window for the app badge (badgeIsDueSoon; w6u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w6u-bsoon. Registers: Layers: settings:vx-badge.html. Settings written: badgeSoonDays (not in
 *   SYNC_KEYS).
 * Tests: wave6-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");

  /* ======================================================================
     9a. DUE-SOON WINDOW FOR THE APP BADGE (OmniFocus)
     ====================================================================== */
  const badgeSoon = () => { const v = S.settings.badgeSoonDays; return v === undefined || v === null || v === "" ? null : Math.max(0, Math.min(14, +v || 0)); };
  window.badgeIsDueSoon = t => {
    const n = badgeSoon(); if (n === null) return typeof isDueSoon === "function" && isDueSoon(t);
    if (!t || !t.due || !isOpen(t)) return false; const d = dateOf(t.due), T = today(); return d >= T && d <= addDays(T, n);
  };
  /** The badge's due-soon choices (same as the app, today, 24 hours, 2 to 7 days) with their labels. */
  const BADGE_OPTS = () => [["", IT("bsSame", "Same as the app (Settings → General)")], ["0", IT("bsToday", "Today")], ["1", IT("bs1", "24 hours")], ["2", IT("bsN", "{n} days", { n: 2 })], ["3", IT("bsN", "{n} days", { n: 3 })], ["5", IT("bsN", "{n} days", { n: 5 })], ["7", IT("bsWeek", "1 week")], ["14", IT("bs2w", "2 weeks")]];
  /** The badge's "due soon means due within" select. */
  function badgeSoonHTML() {
    const cur = badgeSoon(); return `<label class="lbl w6u-bsoon">${esc(IT("bsLabel", "Due soon for the badge means due within"))}<select class="ctl" data-act-change="w6u-bsoon" style="max-width:280px">${BADGE_OPTS().map(([v, l]) => `<option value="${v}" ${String(cur === null ? "" : cur) === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  }
  ACT["w6u-bsoon"] = el => { S.settings.badgeSoonDays = el.value === "" ? null : +el.value; saveSettings(); if (window.VX && VX.updateBadge) VX.updateBadge(true); scheduleRender(); };
  (() => { const s = (typeof SETTINGS_SECTIONS !== "undefined" ? SETTINGS_SECTIONS : []).find(x => x.id === "vx-badge"); if (!s) return; Layers.add("settings:vx-badge.html", (args, inner) => inner(args) + badgeSoonHTML()); })();
})();
