/* Settings → Sync → Live push: the section's HTML (section w10d-push), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/sync/live-push.js, which hands the names it needs over in Lazy.ctx("w10d-push"). Loads lazily: the Lazy group
 * "w10d-push" (js/sync/live-push.js), when Settings first draws the section. Tests: test/sw-cache.smoke.js, test/wave10-data.smoke.js. */
"use strict";
(function () {
  const IT = LXP("w10d.");
  const C = Lazy.ctx("w10d-push");
  const { hasServerCfg, P } = C;
  C["w10d-push"] = () => {
    if (!hasServerCfg()) return `<p class="muted w10d-small">${esc(IT("pushNone", "With a Trellis Sync server set up, changes from your other devices arrive within seconds. Other sync services are checked on a schedule."))}</p>`;
    const s = P.state === "live" ? IT("pushLive", "Connected: changes from your other devices arrive within seconds.") : P.state === "connecting" ? IT("pushConnecting", "Connecting…") : IT("pushPolling", "Live updates aren't available right now, so Trellis checks for changes on a schedule.");
    return `<p class="muted w10d-small" data-w10d-push="${esc(P.state)}">${esc(s)}</p>`;
  };
})();
