/* Restored-server notice (prefix rsn, strings rsn.*, locales/lazy.json): a banner at the top of the view when a sync, automatic
 * ones included, refused the sync server's copy as older than one this device saw (code rollback, js/sync/sync.js: a server
 * restored from a backup, or a replay). Its button opens the same confirmation as Settings → Sync (ACT px-enc-older,
 * js/sync/sync-settings.js); it never takes the focus, so it can't interrupt typing.
 * Loaded on first use by syncNow (js/sync/sync.js) when a sync fails with rollback. Shown once per detected restore: device
 * meta sync.restoredNotice = {at, hidden} is set the first time, a later failure does not raise it again until a sync has
 * succeeded since (lastSyncAt > at), and dismissing it (or confirming) hides it for that restore.
 * Registers: RestoredNotice (raise, visible); AFTER (the banner); ACT rsn-hide. Tests: test/restored-notice.smoke.js. */
"use strict";
(() => {
  if (window.RestoredNotice) return;
  const META = () => TrellisStorage.meta;
  const cfg = () => META().get("sync", {}) || {};
  /** The notice state for the current restore ({at, hidden}), or null when there is none or a sync has succeeded since it
   * was raised (that restore is over: the next refusal is a new one). */
  function current() { const c = cfg(), n = c.restoredNotice; return n && n.at && !((c.lastSyncAt || 0) > n.at) ? n : null; }
  /** Whether the banner should show now: a current notice that was not dismissed, and Settings → Sync is not already
   * showing its own restored-server prompt ([data-px-older]) on the page. */
  const visible = () => { const n = current(); return !!n && !n.hidden && !document.querySelector("[data-px-older]"); };
  /** The banner's markup: what happened and the button that opens the confirmation (px-enc-older), plus a dismiss
   * button; plain text through LX with the English inline (locales/lazy.json). */
  function html() {
    const hide = LX("rsn.hide", "Not now");
    return `<div class="banner rsn-banner" role="status" data-rsn="1"><span>${esc(LX("rsn.text", "Sync stopped: the server's copy is older than one this device has seen. If the sync server was restored from a backup, you can use its copy."))}</span><span class="rsn-btns"><button type="button" class="btn sm" data-act="px-enc-older">${esc(LX("rsn.review", "Review…"))}</button><button type="button" class="icon-btn sm" data-act="rsn-hide" aria-label="${esc(hide)}" title="${esc(hide)}">${ic("x")}</button></span></div>`;
  }
  /** Put the banner at the top of #viewBody, or take it away, to match visible(). Inserting never moves the focus. */
  function place() {
    const vb = document.getElementById("viewBody"); if (!vb) return;
    const old = vb.querySelector(":scope > .rsn-banner"); const on = visible();
    if (!on) { if (old) old.remove(); return; }
    if (!old) vb.insertAdjacentHTML("afterbegin", html());
  }
  /** A sync failed with rollback (syncNow, any caller: automatic, at start-up, in the background or Sync now): raise the
   * notice for this restore unless it was raised already (dismissed or not), then show the banner where it applies. */
  function raise() {
    if (!current()) META().patch("sync", { restoredNotice: { at: Date.now(), hidden: false } });
    place();
  }
  /** Hide the notice for the current restore (Not now); a later restore raises it again. Confirming in the dialog needs
   * nothing here: the sync it runs succeeds, which ends this restore's notice (current()). */
  function hide() { const n = current(); if (n) META().patch("sync", { restoredNotice: Object.assign({}, n, { hidden: true }) }); place(); }
  AFTER.push(place);
  ACT["rsn-hide"] = hide;
  window.RestoredNotice = { raise, visible, hide };
  addStyle(`.rsn-banner{display:flex;align-items:center;gap:8px;justify-content:space-between}.rsn-banner>span:first-child{min-width:0;overflow-wrap:anywhere}.rsn-btns{display:flex;gap:6px;align-items:center;flex:none}`);
})();
