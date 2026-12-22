/* Settings → Focus → Play button: the section's HTML (section fd-play), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/tasks/play-button.js, which hands the names it needs over in Lazy.ctx("fd-play"). Loads lazily: the Lazy group
 * "fd-play" (js/tasks/play-button.js), when Settings first draws the section. Tests: fixes-data.smoke.js. */
"use strict";
(function () {
  const FD = LXP("fd.");
  const C = Lazy.ctx("fd-play");
  C["fd-play"] = () => {
    const v = S.settings.rowPlay === "pomodoro" ? "pomodoro" : "track";
    return `<label class="lbl">${esc(FD("rowPlay", "Row play button starts"))}<select class="ctl" data-act-change="fd-set-sel" data-k="rowPlay" style="max-width:280px">${[["track", FD("rowPlayTrack", "Plain time tracking")], ["pomodoro", FD("rowPlayPomo", "Pomodoro focus session")]].map(([k, l]) => `<option value="${k}" ${v === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted" style="margin:0;font-size:12px">${esc(FD("rowPlaySub", "Plain tracking asks about idle time after a break. A Pomodoro session also tracks the task (when the focus timer is in Pomodoro mode); idle prompts wait while it runs."))}</p>`;
  };
})();
