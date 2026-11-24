/* Tracking presence published sooner: a sync right after the timer starts or stops (W9D; prefix w9d). */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const { META, deviceId } = W._h;

  /* ======================================================================
     10. TRACKING PRESENCE SOONER (SP-X05). js/tasks/tracking-presence.js publishes settings.trackPresence and kicks a sync when
         tracking starts or stops. Here: starting / stopping publishes at once (not on the next 3-second check), and
         while another device is tracking (or this one is, so a "stop" from elsewhere arrives) a light sync runs every
         20 s (60 s when only this device tracks) while the page is visible, and when it becomes visible again.
         No push channel exists on the sync server, so this is polling; each poll is one normal sync.
     ====================================================================== */
  const POLL_OTHER = 20000, POLL_SELF = 60000, STALE = 18 * 3600e3;
  const provider = () => { try { return (META().get("sync", {}) || {}).provider || ""; } catch (e) { return ""; } };
  function othersTracking() {
    const P = S.settings.trackPresence && typeof S.settings.trackPresence === "object" ? S.settings.trackPresence : {}; const me = deviceId(); const now = Date.now();
    return Object.keys(P).filter(k => !k.startsWith("stop:") && k !== me).map(k => Object.assign({ id: k }, P[k])).filter(e => e && e.on && e.taskId && e.since && now - e.since < STALE && !((P["stop:" + e.id] || {}).at >= e.since));
  }
  W.othersTracking = othersTracking;
  let lastPoll = 0, polling = false;
  function lightSync(why) {
    const p = provider(); if (!p || polling || window.W5B_SANDBOX || typeof syncNow !== "function") return false;
    polling = true; lastPoll = Date.now(); W.polls++; W.lastPollWhy = why;
    Promise.resolve().then(() => syncNow(p)).then(() => { if (window.W7D && W7D.presenceCheck) W7D.presenceCheck(); }, () => {}).finally(() => { polling = false; });
    return true;
  }
  W.lightSync = lightSync;
  function pollTick() {
    if (!S.ready || document.visibilityState === "hidden") return;
    const others = othersTracking().length > 0, self = !!S.settings.tracking;
    if (!others && !self) return;
    const every = others ? POLL_OTHER : POLL_SELF;
    if (Date.now() - lastPoll >= every) lightSync(others ? "other" : "self");
  }
  W.pollTick = pollTick;
  setInterval(() => { try { pollTick(); } catch (e) {} }, 5000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && (othersTracking().length || S.settings.tracking) && Date.now() - lastPoll > 5000) lightSync("visible"); });
  ["spStart", "spStop"].forEach(name => {
    if (typeof window[name] !== "function") return;
    const f0 = window[name];
    window[name] = function () { const before = S.settings.tracking ? S.settings.tracking.since : 0; const r = f0.apply(this, arguments); const after = S.settings.tracking ? S.settings.tracking.since : 0; if (before !== after && window.W7D && W7D.presenceCheck) { try { W7D.presenceCheck(); } catch (e) {} } return r; };
  });
})();
