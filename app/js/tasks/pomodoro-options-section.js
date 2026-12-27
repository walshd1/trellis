/* Settings → Focus → Pomodoro: the section's HTML (section tt-pomo), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/tasks/pomodoro-options.js, which hands the names it needs over in Lazy.ctx("tt-pomo"). Loads lazily: the Lazy group
 * "tt-pomo" (js/tasks/pomodoro-options.js), when Settings first draws the section. Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js. */
"use strict";
(function () {
  const TT = LXP("tt.");
  const C = Lazy.ctx("tt-pomo");
  const { pc } = C;
  C["tt-pomo"] = () => {
    const p = pc(); const num = (k, l, min, max) => `<label class="lbl sp-fl">${esc(l)}<input type="number" class="ctl sm" min="${min}" max="${max}" value="${esc(p[k])}" data-act-change="tt-pomo-set" data-k="${k}" data-type="num" data-min="${min}" data-max="${max}" style="width:90px"></label>`;
    const sw = (k, l, def) => `<label class="switch"><input type="checkbox" data-act-change="tt-pomo-set" data-k="${k}" data-type="bool" ${(p[k] === undefined ? def : p[k]) ? "checked" : ""}><span>${esc(l)}</span></label>`;
    return `<div class="fl-grid">${num("long", TT("pomoLong", "Long break minutes"), 1, 120)}${num("cycles", TT("pomoCycles", "Focus sessions before a long break"), 1, 12)}</div>${sw("autoBreak", TT("pomoAutoBreak", "Start breaks automatically"), true)}${sw("autoWork", TT("pomoAutoWork", "Start the next focus session automatically after a break"), false)}
      <label class="lbl">${esc(TT("pomoNoise", "Ambient sound during focus"))}<select class="ctl sm" data-act-change="tt-pomo-set" data-k="noise" data-type="str">${[["", TT("noiseOff", "Off")], ["white", TT("noiseWhite", "White noise")], ["rain", TT("noiseRain", "Rain")], ["brown", TT("noiseBrown", "Brown noise")]].map(([v, l]) => `<option value="${v}" ${(p.noise || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  };
})();
