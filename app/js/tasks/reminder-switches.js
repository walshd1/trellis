/* Reminder switches (spv): one setting turns off every reminder, and an optional reminder to track time after N
 * minutes without a timer.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  Pipes.add("reminders:claim", own => own || (S.settings.spvRemOff ? [] : null), -10);
  // Tracking reminder (SP): nothing tracked for N minutes → a reminder (repeats every N minutes while untracked).
  let spvUntracked = Date.now();
  /** Every minute: remind to track time after spvTrackRemind minutes without a timer (not while the page is hidden); the untracked clock restarts with each reminder. */
  function trackRemindTick() {
    const min = +S.settings.spvTrackRemind || 0;
    if (!S.ready || S.settings.tracking || !min) { spvUntracked = Date.now(); return; }
    if (Date.now() - spvUntracked < min * 60000 || (typeof document !== "undefined" && document.hidden)) return;
    spvUntracked = Date.now();
    toast(T("trackRemind", { min }));
    if (typeof sysNotify === "function") try { sysNotify(T("trackRemindTitle"), T("trackRemind", { min })); } catch (e) { /* no system notifications */ }
  }
  window.spvTrackRemindTick = trackRemindTick;
  setInterval(trackRemindTick, 30000);
})();
