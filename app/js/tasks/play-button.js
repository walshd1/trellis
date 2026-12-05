/* Row play button: plain tracking or a Pomodoro focus session (prefix fd).
 * Loads at start-up (an index.html script).
 * Registers: SETTINGS_SECTIONS.
 * Tests: fixes-data.smoke.js.
 */
"use strict";
(() => {
  const FD = LXP("fd.");

  /* ======================================================================
     2. Row play button: plain tracking (default) or a Pomodoro focus session
     ====================================================================== */
  SETTINGS_SECTIONS.push({ id: "fd-play", title: () => FD("playTitle", "Row play button"), html: () => {
    const v = S.settings.rowPlay === "pomodoro" ? "pomodoro" : "track";
    return `<label class="lbl">${esc(FD("rowPlay", "Row play button starts"))}<select class="ctl" data-act-change="fd-set-sel" data-k="rowPlay" style="max-width:280px">${[["track", FD("rowPlayTrack", "Plain time tracking")], ["pomodoro", FD("rowPlayPomo", "Pomodoro focus session")]].map(([k, l]) => `<option value="${k}" ${v === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted" style="margin:0;font-size:12px">${esc(FD("rowPlaySub", "Plain tracking asks about idle time after a break. A Pomodoro session also tracks the task (when the focus timer is in Pomodoro mode); idle prompts wait while it runs."))}</p>`;
  } });
})();
