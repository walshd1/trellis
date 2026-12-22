/* Settings → Date format: the section's HTML (section datefmt), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/views/view-options.js, which hands the names it needs over in Lazy.ctx("datefmt"). Loads lazily: the Lazy group
 * "datefmt" (js/views/view-options.js), when Settings first draws the section. Tests: extension-order.smoke.js, mindwtr-gaps.smoke.js. */
"use strict";
(function () {
  const MGX = LXP("mg.");
  const C = Lazy.ctx("datefmt");
  const { DATE_FMTS } = C;
  C["datefmt"] = () => `<label class="lbl">${esc(MGX("dateFmt", "Date format"))}<select class="ctl" data-act-change="mg-datefmt">${DATE_FMTS.map(([v, l]) => `<option value="${v}" ${(S.settings.dateFormat || "") === v ? "selected" : ""}>${esc(v ? l : MGX("dateSystem", "System (your browser's format)"))}</option>`).join("")}</select></label><p class="muted" style="margin:0;font-size:12px">${esc(MGX("dateFmtSub", "Used for dates beyond the coming week; Today, Tomorrow and weekday names stay as they are. Hover a relative date to see the exact date."))}</p>`;
})();
