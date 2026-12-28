/* Settings → Focus → Tracking: the section's HTML (section vx-track), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/views/focus-page.js, which hands the names it needs over in Lazy.ctx("vx-track"). Loads lazily: the Lazy group
 * "vx-track" (js/views/focus-page.js), when Settings first draws the section. Tests: views-extra.smoke.js. */
"use strict";
(function () {
  const C = Lazy.ctx("vx-track");
  const { VT, trackingOn, domina } = C;
  C["vx-track"] = () => {
    const d = domina();
    return `<label class="switch"><input type="checkbox" data-act-change="vx-set" data-k="timeTracking" ${trackingOn() ? "checked" : ""}><span>${esc(VT("trackOn", "Time tracking"))}<div class="sub muted">${esc(VT("trackOnSub", "When off, play buttons are hidden and time tracking can't start."))}</div></span></label>
      <label class="switch"><input type="checkbox" data-act-change="vx-domina" data-k="on" ${d.on ? "checked" : ""}><span>${esc(VT("domina", "Domina mode: speak the tracked task out loud"))}<div class="sub muted">${esc(VT("dominaSub", "Uses your browser's speech. Write ${title} where the task title goes."))}</div></span></label>
      <div class="hstack"><label class="lbl">${esc(VT("dominaEvery", "Every (minutes)"))}<input type="number" class="ctl sm" min="1" max="120" value="${esc(d.every)}" data-act-change="vx-domina" data-k="every" style="width:80px"></label><label class="lbl" style="flex:1">${esc(VT("dominaText", "Text"))}<input class="ctl sm" value="${esc(d.text)}" data-act-change="vx-domina" data-k="text"></label></div>`;
  };
})();
