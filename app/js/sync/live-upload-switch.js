/* Trellis wave 12, builder A: hardening + platform (prefix w12c). Tests: test/live-upload-switch.smoke.js (W12C-xx) and
 * test/live-upload-switch.test.js. Most of this wave's fixes live in the files they fix:
 *   - DOMPurify 3.5.0 (npm audit), SRI pins in index.html / scripts/build-web.js;
 *   - the plain page moves its data from localStorage to IndexedDB when the blob outgrows the quota (js/core/storage.js);
 *   - the one-time API token is shown in a read-only field the redactor leaves alone (js/notes/pages-store.js, VK-S15);
 *   - cold start: <link rel="preload"> for every script, because the meta CSP turns off Chromium's preload scanner
 *     (index.html, kept in step by scripts/preload-sync.js).
 * This module only adds what has no home elsewhere:
 *   1. Settings → Sync → "Live upload" switch for js/sync/live-upload.js (RenderPerf.setLiveUpload was console-only; TickTick audit).
 * API window.LiveUploadSwitch: {liveUpload(), setLiveUpload(on), storageWhere()}. */
"use strict";
/* Loaded after js/core/ui-base.js (LX, esc, ACT, SETTINGS_SECTIONS), js/core/storage.js and js/sync/live-upload.js (RenderPerf): no load-order guards. */
const LiveUploadSwitch = (() => {
  const IT = LXP("w12c.");
  const W = {};

  /* ======================================================================
     LIVE UPLOAD SWITCH (Settings → Sync)
     ====================================================================== */
  /** On unless the user turned it off on this device (js/sync/live-upload.js reads the same meta key). */
  W.liveUpload = () => TrellisStorage.meta.get("w11pLiveUpload", null) !== false;
  W.setLiveUpload = on => RenderPerf.setLiveUpload(!!on);
  const channel = () => (window.ServerFeatures && ServerFeatures.push && ServerFeatures.push.state) || "";
  /** Settings → Sync: the "Upload changes right away" switch and whether the live channel to the sync server is
   * connected now. */
  function liveHTML() {
    const on = W.liveUpload(); const st = channel();
    const state = st === "live" ? IT("liveConnected", "The live channel to your Trellis Sync server is connected.") : IT("liveIdle", "Works while the live channel to a Trellis Sync server is connected (not connected now).");
    return `<label class="switch"><input type="checkbox" data-act-change="w12c-live" ${on ? "checked" : ""}><span>${esc(IT("live", "Upload changes right away"))}<div class="sub">${esc(IT("liveSub", "Your edits go to the sync server about 1.5 seconds after you stop typing, so other devices see them within seconds. Turn off to upload only when this device syncs (Sync now or automatic sync)."))}</div></span></label>
      <p class="muted w12c-live-state" data-w12c-live-state="${esc(st || "off")}" style="margin:4px 0 0;font-size:12px">${esc(state)}</p>`;
  }
  SETTINGS_SECTIONS.push({ id: "w12c-live", title: () => IT("liveTitle", "Live upload"), html: liveHTML });
  if (window.SETTINGS_CATEGORY_OF) SETTINGS_CATEGORY_OF["w12c-live"] = "sync";
  ACT["w12c-live"] = el => { W.setLiveUpload(!!(el && el.checked)); };

  /** Where the plain page keeps its data now: "localStorage", "indexeddb" (js/core/storage.js moved it), or the backend kind. */
  W.storageWhere = () => { const st = TrellisStorage.current; return st ? (st.where ? st.where() : st.kind) : ""; };

  return W;
})();
