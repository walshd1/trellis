/* Time tracking switch and focus sessions with tracking (W5D: merged test hook; prefix w5d).
 * Loads at start-up (an index.html script), main global W5D.
 * ACT handlers: w5d-set. Registers: SETTINGS_SECTIONS.
 * Tests: extension-order.smoke.js, globals.smoke.js, integrations-extra.smoke.js, ui-flows.smoke.js,
 *   wave5-data.smoke.js, wave6-data.smoke.js.
 */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return;
  const W5 = LXP("w5d.");
  /** @type {any} open namespace: other code adds members (window.W5D is any in app/types/globals.d.ts) */ const W = window.W5D = { msg: {}, busy: {}, mail: null, calls: [] };
  const { META, refresh, msgHTML, cat } = settingsKit(W, "w5d");
  /** A switch row of the time-tracking switch settings (data-act-change act). */
  const sw = (act, on, label, sub, extra = "") => `<label class="switch"><input type="checkbox" data-act-change="${act}" ${on ? "checked" : ""} ${extra}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  const say = (k, msg, kind = "") => { W.msg[k] = { msg, kind }; refresh(); };

  /* ======================================================================
     1. TIME TRACKING SWITCH AND FOCUS SESSIONS (Super Productivity SP-TT14, SP-F06)
     ====================================================================== */
  const trackingOn = () => S.settings.timeTracking !== false;
  const focusOnTrack = () => (S.settings.trackFocus == null ? S.settings.rowPlay === "pomodoro" : !!S.settings.trackFocus);
  W.focusStarts = 0;
  window.spStartGuard = () => {
    if (trackingOn()) return true;
    if (typeof toast === "function") toast(W5("trackingOff", "Time tracking is off. Turn it on in Settings → Time tracking."));
    return false;
  };
  window.spStarted = (id, opts = {}) => {
    if (opts.silent || !focusOnTrack() || typeof pomoStartFor !== "function" || typeof POMO === "undefined") return;
    if (S.settings.trackFocus == null && POMO.kind !== "pomodoro") return; // derived from "Row play: Pomodoro": only in Pomodoro mode (like the row button)
    if (typeof pomoCfg === "function" && pomoCfg().enabled === false) return;
    if (POMO.running && POMO.mode === "work") return; // a session is already running
    setTimeout(() => {
      try {
        Object.assign(POMO, { running: false, remaining: null, mode: "work", over: false, base: 0, brkLen: null });
        pomoStartFor(id, "pomodoro"); W.focusStarts++;
        if (typeof toast === "function") toast(W5("focusStarted", "Focus session started"));
        if (typeof scheduleRender === "function") scheduleRender();
      } catch (e) { /* the focus timer isn't available here */ }
    }, 0);
  };
  cat("w5d-track", "time");
  SETTINGS_SECTIONS.push({ id: "w5d-track", title: () => W5("trackTitle", "Focus sessions and tracking"), html: () =>
    sw("w5d-set", focusOnTrack(), W5("trackFocus", "Start a focus session whenever tracking starts"), W5("trackFocusSub", "Starting time tracking on a task (Y, the play button or the task panel) also starts a Pomodoro focus session for it, like Super Productivity."), `data-k="trackFocus"`) });
  ACT["w5d-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); refresh(); };
  W._h = { $1: $, $all: $$, META, cat, refresh, sw, msgHTML, say }; // shared with the other w5d files (which destructure $1 / $all)
})();
