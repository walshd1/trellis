/* Settings → Forecast tag: the section's HTML (section ox-forecast), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/projects/tags.js, which hands the names it needs over in Lazy.ctx("ox-forecast"). Loads lazily: the Lazy group
 * "ox-forecast" (js/projects/tags.js), when Settings first draws the section. Tests: org-extra.smoke.js, places.smoke.js. */
"use strict";
(function () {
  const { IT } = OrgWs._h;
  const C = Lazy.ctx("ox-forecast");
  C["ox-forecast"] = () => {
    const ft = S.settings.forecastTag || "";
    return `<div class="fl-grid"><label class="lbl">${esc(IT("forecastTag", "Forecast tag"))}<select class="ctl" data-act-change="ox-forecast-tag"><option value="">${esc(IT("none", "None"))}</option>${allTags().map(x => `<option value="${esc(x)}" ${ft === x ? "selected" : ""}>#${esc(x)}</option>`).join("")}</select></label></div><p class="muted ox-small">${esc(IT("forecastTagHelp", "Open tasks with this tag show in Forecast today (OmniFocus)."))}</p>`;
  };
})();
