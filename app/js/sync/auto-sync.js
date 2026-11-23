/* Auto-sync on the claude.ai page: on open, heartbeat, retry backoff; GXUI's Settings sections and boot (prefix gx). */
"use strict";
(function () {
  if (!window.GXUI) return;
  const W = GXUI;
  const { IT, META, apps, calHTML, feedsHTML, finishSignIn, sourcesHTML, sw, when } = W._h;
  /* ---------------- Auto-sync on the claude.ai page (Mindwtr 228): on open, heartbeat, retry backoff ---------------- */
  const autoCfg = () => META().get("gxAutoSync", {}) || {};
  function autoHTML() {
    const a = autoCfg();
    return `${sw("gx-auto-open", a.onOpen !== false, IT("autoOpen", "Sync when this page opens"), IT("autoOpenSub", "With automatic sync on (above) and after one sync on this device, Trellis also syncs as soon as the page opens, every 15 minutes while it is open, and retries failed syncs after 1, 2, 4, 8 and then every 10 minutes."))}
      ${a.failures ? `<p class="muted gx-note">${esc(IT("autoRetry", "Last automatic sync failed {count} time(s); next try {when}.", { count: a.failures, when: when(a.nextAt) }))}</p>` : ""}`;
  }
  ACT["gx-auto-open"] = el => META().patch("gxAutoSync", { onOpen: !!el.checked });
  async function autoRun(reason) {
    const sc = META().get("sync", {}) || {};
    if (apps() || !sc.auto || !sc.provider || typeof pxRunSync !== "function" || typeof PX === "undefined" || PX.syncBusy) return false;
    if (typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked) return false;
    PX.syncConsent = true; // the viewer opted in to automatic sync and has synced on this device before
    W.autoRuns.push({ reason, at: Date.now() });
    const before = (META().get("sync", {}) || {}).lastSyncAt || 0;
    await pxRunSync(false);
    const after = META().get("sync", {}) || {};
    const ok = (after.lastSyncAt || 0) > before && !(after.lastError && after.lastError.at >= (after.lastSyncAt || 0));
    const a = autoCfg();
    if (ok) META().set("gxAutoSync", Object.assign(a, { failures: 0, nextAt: null }));
    else { const n = (a.failures || 0) + 1; META().set("gxAutoSync", Object.assign(a, { failures: n, nextAt: Date.now() + GX.backoffMs(n) })); }
    return ok;
  }
  W.autoRun = autoRun;
  function autoTick() {
    const sc = META().get("sync", {}) || {}; const a = autoCfg();
    if (apps() || !sc.auto || !sc.provider || !S.ready || document.hidden) return;
    if (a.failures && a.nextAt && Date.now() >= a.nextAt) { autoRun("retry"); return; }
    if (!a.failures && sc.lastSyncAt && Date.now() - sc.lastSyncAt >= 15 * 60000 && (typeof PX === "undefined" || PX.syncConsent)) autoRun("heartbeat");
  }
  setInterval(autoTick, 30000);
  function autoOnOpen() {
    const sc = META().get("sync", {}) || {}; const a = autoCfg();
    if (apps() || a.onOpen === false || !sc.auto || !sc.provider || !sc.lastSyncAt) return;
    autoRun("open");
  }
  W.autoOnOpen = autoOnOpen;

  /* ---------------- Settings sections ---------------- */
  SETTINGS_SECTIONS.push(
    { id: "gx-cal", title: () => IT("calTitle", "Two-way calendar sync"), html: calHTML },
    { id: "gx-feeds", title: () => IT("feedsTitle", "External calendars: areas, categories and colours"), html: feedsHTML },
    { id: "gx-sources", title: () => IT("srcTitle", "Issues and Microsoft 365 tasks"), html: sourcesHTML },
    { id: "gx-auto", title: () => IT("autoTitle", "Automatic sync on this page"), html: autoHTML },
  );

  /* boot */
  setTimeout(() => {
    finishSignIn();
    const go = () => { if (S.ready) autoOnOpen(); else setTimeout(go, 300); };
    setTimeout(go, W.bootDelayMs || 1200);
  }, 0);
})();
