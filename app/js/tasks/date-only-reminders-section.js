/* Settings → Reminders → Date-only reminders: the section's HTML (section w10d-daterem), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/tasks/date-only-reminders.js, which hands the names it needs over in Lazy.ctx("w10d-daterem"). Loads lazily: the Lazy group
 * "w10d-daterem" (js/tasks/date-only-reminders.js), when Settings first draws the section. Tests: test/features.smoke.js. */
"use strict";
(function () {
  const IT = LXP("w10d.");
  const C = Lazy.ctx("w10d-daterem");
  const { remCfg } = C;
  C["w10d-daterem"] = () => {
    const c = S.settings.w10dDateRem || {}; const on = !!remCfg();
    return `<p class="muted w10d-small">${esc(IT("remSub", "A start or due date without a time reminds you at this time on its day. The date itself stays date-only. Leave the time empty to turn this off."))}</p>
      <label class="lbl">${esc(IT("remTime", "Remind at"))}<input class="ctl" type="time" id="w10dRemTime" value="${esc(c.time || "")}" data-act-change="w10d-rem" data-k="time" style="max-width:160px"></label>
      <div class="stack w10d-rem-f"${on ? "" : " hidden"}><label class="switch"><input type="checkbox" data-act-change="w10d-rem" data-k="start" ${c.start !== false ? "checked" : ""}><span>${esc(IT("remForStart", "Start dates"))}</span></label>
      <label class="switch"><input type="checkbox" data-act-change="w10d-rem" data-k="due" ${c.due !== false ? "checked" : ""}><span>${esc(IT("remForDue", "Due dates"))}</span></label></div>`;
  };
})();
