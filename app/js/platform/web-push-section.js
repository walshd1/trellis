/* Settings → Reminders → Notifications with Trellis closed (prefix w10i, part of W10IUI): the section's HTML. Subscribing,
 * unsubscribing and the handlers stay at start-up in js/platform/web-push-settings.js, which shares pushBlocker through
 * Lazy.ctx("w10i-push"). Loads lazily: the Lazy group "w10i-push" (js/platform/web-push-settings.js), when Settings first draws the
 * section. Tests: test/wave10-int.smoke.js, test/applock.smoke.js, test/audit8-app.smoke.js. */
"use strict";
(function () {
  const IT = LXP("w10i.");
  const W = W10IUI;
  const { META, msgHTML } = W._h;
  const C = Lazy.ctx("w10i-push");
  const { pushBlocker } = C;
  C["w10i-push"] = () => {
    const why = pushBlocker(); const mine = META().get("w10iPush", null); const on = !!mine;
    const list = W.push.subs;
    return `<p class="muted w10i-small">${esc(IT("pushHelp", "Your Trellis Sync server sends due reminders to this device as push notifications, so they appear even when Trellis is closed. Each notification has Complete and Snooze buttons."))}</p>
      ${why ? `<p class="callout w10i-note" data-w10i-why>${esc(why)}</p>` : `<div class="fl-inline"><button type="button" class="btn ${on ? "" : "primary"}" data-act="${on ? "w10i-push-off" : "w10i-push-on"}" ${W.busy.push ? "disabled" : ""}>${esc(on ? IT("pushTurnOff", "Turn off on this device") : IT("pushTurnOn", "Turn on for this device"))}</button>${on ? `<button type="button" class="btn sm" data-act="w10i-push-test">${esc(IT("pushTest", "Send a test notification"))}</button>` : ""}<button type="button" class="btn sm" data-act="w10i-push-load">${esc(IT("pushDevices", "Show devices"))}</button></div>`}
      ${Array.isArray(list) ? (list.length ? `<div class="stack w10i-list">${list.map(s => `<div class="hstack w10i-row"><span class="w10i-grow">${esc(s.label || s.endpointHost)}${mine && mine.id === s.id ? ` <span class="chip on">${esc(IT("pushThis", "this device"))}</span>` : ""}</span><span class="muted w10i-small">${esc(s.lastError ? IT("pushErr", "last send failed: {e}", { e: s.lastError }) : s.lastOk ? IT("pushOk", "working") : IT("pushNew", "no reminders yet"))}</span><button type="button" class="btn sm" data-act="w10i-push-off" data-v="${esc(s.id)}">${esc(IT("remove", "Remove"))}</button></div>`).join("")}</div>` : `<p class="muted w10i-small">${esc(IT("pushNone", "No device gets push reminders yet."))}</p>`) : ""}
      ${msgHTML("push")}`;
  };
})();
