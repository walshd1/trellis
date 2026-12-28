/* Row play button: plain tracking or a Pomodoro focus session (prefix fd).
 * Loads at start-up (an index.html script).
 * Registers: SETTINGS_SECTIONS.
 * Tests: fixes-data.smoke.js.
 */
"use strict";
(() => {
  const FD = LXP("fd.");

  /* ======================================================================
     Row play button: plain tracking (default) or a Pomodoro focus session
     ====================================================================== */
  // Settings → Focus → Play button: its HTML is in js/tasks/play-button-section.js, loaded when the section is first drawn
  Lazy.group("fd-play", { files: ["js/tasks/play-button-section.js"], area: "tasks", kb: 1 });
  Lazy.settings("fd-play", { id: "fd-play", title: () => FD("playTitle", "Row play button") });
})();
