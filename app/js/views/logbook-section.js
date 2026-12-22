/* Settings → Logbook: the section's HTML (section vx-logbook), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/views/logbook-and-badge.js, which hands the names it needs over in Lazy.ctx("vx-logbook"). Loads lazily: the Lazy group
 * "vx-logbook" (js/views/logbook-and-badge.js), when Settings first draws the section. Tests: views-extra.smoke.js. */
"use strict";
(function () {
  const C = Lazy.ctx("vx-logbook");
  const { VT, lbMode } = C;
  C["vx-logbook"] = () => `<label class="lbl">${esc(VT("lbMove", "Move completed items to the Logbook"))}<select class="ctl" data-act-change="vx-set-sel" data-k="logbookMove" style="max-width:280px">${[["immediately", VT("lbNow", "Immediately")], ["daily", VT("lbDaily", "Daily (at the end of the day)")], ["manual", VT("lbManual", "Manually")]].map(([v, l]) => `<option value="${v}" ${lbMode() === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted vx-note">${esc(VT("lbSub", "Daily and Manually keep checked items at the bottom of the list where you completed them, so you can see what you finished. History holds everything completed."))}</p>`;
})();
