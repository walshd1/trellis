/* Auto-sync on the claude.ai page; SourcesUI's Settings sections and boot (prefix gx, strings gx.*). Loads at start-up. Also registers
 * the Lazy group "calsync" (js/calendar/google-calendar.js, js/calendar/two-way-sync.js; Settings → Choose how Trellis works → Features → Two-way calendar sync,
 * featCalSync, on by default): once sync is switched on in its section (settings gxCal.on) the group loads at start-up
 * (eagerWhen), so its task:saved hook and 15-minute run work from boot; otherwise its Settings section (gx-cal, a Lazy.settings
 * stub at its old place) loads it. gx-feeds is a Lazy.settings stub of the "calendar" group (js/calendar/external-calendars-ui.js).
 * And the Lazy group "gtasks" (js/integrations/google-tasks.js, js/integrations/google-tasks-ui.js: Google Tasks two-way sync;
 * no switch of its own, on while featCalSync is; needs "calsync" for the shared Google account; loads at start-up once
 * settings gxTasks.on, else from its Settings section gx-gtasks, a Lazy.settings stub filed under Integrations).
 * Registers: SETTINGS_SECTIONS gx-cal, gx-gtasks, gx-feeds, gx-sources, gx-auto; ACT gx-auto-open; Pipes gcal:raw
 * (the two-way sync's own events stay out of the Google Calendar overlay).
 * Tests: test/integrations-extra.smoke.js, test/wave9-data.smoke.js, test/features.smoke.js. */
"use strict";
(function () {
  if (!window.SourcesUI) return;
  const W = SourcesUI;
  const { IT, META, apps, finishSignIn, sw, when } = W._h;
  /* ---------------- Auto-sync on the claude.ai page (Mindwtr 228): on open, heartbeat, retry backoff ---------------- */
  const autoCfg = () => META().get("gxAutoSync", {}) || {};
  /** The automatic-sync part of Settings → Sync: the "Sync when this page opens" switch and, after failed automatic
   * syncs, how many failed and when the next try is. */
  function autoHTML() {
    const a = autoCfg();
    return `${sw("gx-auto-open", a.onOpen !== false, IT("autoOpen", "Sync when this page opens"), IT("autoOpenSub", "With automatic sync on (above) and after one sync on this device, Trellis also syncs as soon as the page opens, every 15 minutes while it is open, and retries failed syncs after 1, 2, 4, 8 and then every 10 minutes."))}
      ${a.failures ? `<p class="muted gx-note">${esc(IT("autoRetry", "Last automatic sync failed {count} time(s); next try {when}.", { count: a.failures, when: when(a.nextAt) }))}</p>` : ""}`;
  }
  ACT["gx-auto-open"] = el => META().patch("gxAutoSync", { onOpen: !!el.checked });
  /** Run one automatic sync (reason: open, heartbeat, retry) in the web page when automatic sync is on, a provider is
   * chosen, no sync is running and encryption is unlocked. Records success, or counts the failure and sets the next try
   * with Sources.backoffMs. Resolves to whether lastSyncAt moved without a newer error. */
  async function autoRun(reason) {
    const sc = META().get("sync", {}) || {};
    if (apps() || !sc.auto || !sc.provider || typeof pxRunSync !== "function" || typeof PX === "undefined" || PX.syncBusy) return false;
    if (typeof TrellisTabs === "object" && !TrellisTabs.writer()) return false; // another tab is the writer (js/core/tab-writer.js)
    if (typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked) return false;
    if (SYNC_PROVIDERS.find(p => p.id === sc.provider)?.paused?.()) return false; // e.g. the web folder waits for its permission (js/sync/folder-fsa.js)
    PX.syncConsent = true; // the viewer opted in to automatic sync and has synced on this device before
    W.autoRuns.push({ reason, at: Date.now() });
    const before = (META().get("sync", {}) || {}).lastSyncAt || 0;
    await pxRunSync(false);
    const after = META().get("sync", {}) || {};
    const ok = (after.lastSyncAt || 0) > before && !(after.lastError && after.lastError.at >= (after.lastSyncAt || 0));
    const a = autoCfg();
    if (ok) META().set("gxAutoSync", Object.assign(a, { failures: 0, nextAt: null }));
    else { const n = (a.failures || 0) + 1; META().set("gxAutoSync", Object.assign(a, { failures: n, nextAt: Date.now() + Sources.backoffMs(n) })); }
    return ok;
  }
  W.autoRun = autoRun;
  /** Periodic check (web page, visible, ready): retry after failures once the back-off time has passed, else sync when
   * the last sync is 15 minutes old and the viewer has consented. */
  function autoTick() {
    const sc = META().get("sync", {}) || {}; const a = autoCfg();
    if (apps() || !sc.auto || !sc.provider || !S.ready || document.hidden) return;
    if (a.failures && a.nextAt && Date.now() >= a.nextAt) { autoRun("retry"); return; }
    if (!a.failures && sc.lastSyncAt && Date.now() - sc.lastSyncAt >= 15 * 60000 && (typeof PX === "undefined" || PX.syncConsent)) autoRun("heartbeat");
  }
  setInterval(autoTick, 30000);
  /** Sync once when the page opens, if automatic sync and "Sync when this page opens" are on and this device has synced
   * before. */
  function autoOnOpen() {
    const sc = META().get("sync", {}) || {}; const a = autoCfg();
    if (apps() || a.onOpen === false || !sc.auto || !sc.provider || !sc.lastSyncAt) return;
    autoRun("open");
  }
  W.autoOnOpen = autoOnOpen;

  /* ---------------- Settings sections ---------------- */
  // Trellis's own synced events stay out of the read-only Google Calendar overlay (also while js/calendar/two-way-sync.js isn't loaded).
  Pipes.add("gcal:raw", list => { const mine = new Set((typeof allWorkspacesData === "function" ? allWorkspacesData().tasks : Object.values(S.tasks)).map(t => t.gxCal && t.gxCal.id).filter(Boolean)); return (list || []).filter(e => e && !mine.has(e.id) && !Sources.cal.MARKER.test(String(e.description || ""))); });
  Lazy.group("calsync", { files: ["js/integrations/sources-cal.js", "js/calendar/google-calendar.js", "js/calendar/two-way-sync.js"], key: "featCalSync", kb: 30, area: "calendar", eagerWhen: s => !!(s.gxCal && s.gxCal.on),
    label: () => LX("lzf.cals", "Two-way calendar sync"), help: () => LX("lzf.calsH", "Keep tasks with dates in step with a Google or Outlook calendar. Tasks already linked keep their events while this is off.") });
  Lazy.settings("calsync", { id: "gx-cal", title: () => IT("calTitle", "Two-way calendar sync"), html: () => W._h.calHTML() }); // js/calendar/two-way-sync.js
  // Google Tasks sync: behind the same Features switch, sharing calsync's Google account; loads at boot once switched on.
  Lazy.group("gtasks", { files: ["js/integrations/google-tasks.js", "js/integrations/google-tasks-ui.js"], needs: ["calsync"], when: s => s.featCalSync !== false, kb: 21, area: "integrations", eagerWhen: s => !!(s.gxTasks && s.gxTasks.on) });
  Lazy.settings("gtasks", { id: "gx-gtasks", title: () => LX("gt.title", "Google Tasks sync"), html: () => W._h.gtHTML() }); // js/integrations/google-tasks-ui.js
  Lazy.settings("calendar", { id: "gx-feeds", title: () => IT("feedsTitle", "External calendars: areas, categories and colours"), html: () => W._h.feedsHTML() }); // js/calendar/external-calendars-ui.js
  Lazy.settings("sources", { id: "gx-sources", title: () => IT("srcTitle", "Issues and Microsoft 365 tasks"), html: () => W._h.sourcesHTML() }); // js/integrations/task-sources-run.js
  SETTINGS_SECTIONS.push(
    { id: "gx-auto", title: () => IT("autoTitle", "Automatic sync on this page"), html: autoHTML },
  );

  Lazy.group("tabs", { files: ["js/core/tab-writer.js"], eager: "idle" }); // one writer tab, change notices
  /* boot */
  setTimeout(() => {
    // Finish an OAuth sign-in only once the app is ready: every start-up script has run by then, among them
    // js/calendar/ics-fetch.js, which gives W6D.syncServer to the token exchange through the sync server. Earlier, a sign-in
    // that came back to a freshly loaded page found no sync server, said "can't be reached" and lost the one-time code.
    const finish = () => { if (S.ready) finishSignIn(); else setTimeout(finish, 50); };
    finish();
    const go = () => { if (S.ready) autoOnOpen(); else setTimeout(go, 300); };
    setTimeout(go, W.bootDelayMs || 1200);
  }, 0);
})();
