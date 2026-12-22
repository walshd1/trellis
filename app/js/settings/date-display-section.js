/* Settings → Appearance → Time format and task rows: the section's HTML (section w10u-display), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/settings/date-display.js, which hands the names it needs over in Lazy.ctx("w10u-display"). Loads lazily: the Lazy group
 * "w10u-display" (js/settings/date-display.js), when Settings first draws the section. Tests: test/wave10-ui.smoke.js. */
"use strict";
(function () {
  const IT = LXP("w10u.");
  const C = Lazy.ctx("w10u-display");
  C["w10u-display"] = () => {
      const tf = S.settings.timeFormat || ""; const sample = h => { try { const d = new Date(2026, 0, 5, 14, 30); return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hourCycle: h }); } catch (e) { return ""; } };
      return `<div class="fl-grid"><label>${esc(IT("tf", "Time format"))}<select class="ctl" data-act-change="fl-change" data-do="set" data-k="timeFormat" data-type="strnull">
          <option value="" ${tf ? "" : "selected"}>${esc(IT("tfAuto", "Follow the language"))}</option><option value="12" ${tf === "12" ? "selected" : ""}>${esc(IT("tf12", "12-hour ({ex})", { ex: sample("h12") }))}</option><option value="24" ${tf === "24" ? "selected" : ""}>${esc(IT("tf24", "24-hour ({ex})", { ex: sample("h23") }))}</option></select></label></div>
        <p class="muted" style="margin:0;font-size:12px">${esc(IT("tfSub", "Used for every time Trellis shows: task dates, the calendar, reminders and history. Time fields you type in follow your device."))}</p>
        <label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="showTaskAge" data-type="bool" ${S.settings.showTaskAge ? "checked" : ""}><span>${esc(IT("age", "Show task age"))}<div class="sub">${esc(IT("ageSub", "Open tasks show how long ago they were added, such as “12 days old”."))}</div></span></label>`;
    };
})();
