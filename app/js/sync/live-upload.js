/* Upload at once while the live channel to a Trellis Sync server is connected (W11P.upload / setLiveUpload; meta w11pLiveUpload).
 * Loads at start-up (index.html). Tests: test/perf-w11p.smoke.js. */
"use strict";
(() => {
  const W = W11P;
  /* ======================================================================
     4. UPLOAD AT ONCE WHILE THE LIVE CHANNEL IS CONNECTED (TickTick #123)
     ====================================================================== */
  const U = W.upload = { state: "idle", edits: 0, runs: 0, skipped: 0, pending: false, delay: 1500, minGap: 1500, last: 0, lastWhy: "" };
  const meta = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : null);
  const provider = () => { try { return ((meta() && meta().get("sync", {})) || {}).provider || ""; } catch (e) { return ""; } };
  const liveOn = () => { try { const m = meta(); const v = m && m.get("w11pLiveUpload", null); return v !== false; } catch (e) { return true; } };
  W.setLiveUpload = on => { const m = meta(); if (m) m.set("w11pLiveUpload", on ? null : false); };
  const live = () => !!(window.W10D && W10D.push && W10D.push.state === "live");
  let timer = null;
  /* Every write reaches js/core/store.js (core.js's base persist*), tagged with its origin. Records written by a sync
     (applySnapshot: "remote"; the synchronous start of syncNow: "sync") are not local edits. The timer's own saves
     (spTick: "timer", tracked time every 10 s) wait up to a minute; starting / stopping it is an ordinary edit. */
  const WHY = { tasks: "persistTask", projects: "persistProject", pages: "persistPage", settings: "persistSettings" };
  Store.on("change", cs => { cs.ops.forEach(op => { if (op.kind === "replace") return; try { edited(WHY[op.coll] || op.coll, cs); } catch (e) { /* */ } }); });
  /** Store change listener: a local edit (not from sync) schedules an upload after U.delay while live upload is on and
   * the live channel is up; timer-only changes upload at most once a minute. */
  function edited(why, cs) {
    if (Store.from(cs, "remote", "sync") || !S.ready || window.W5B_SANDBOX) return;
    if (!liveOn() || !provider() || !live()) return;
    if (Store.from(cs, "timer")) { if (!U.pending) { U.pending = true; U.lastWhy = "tracking"; if (!timer) timer = setTimeout(flushUpload, 60000); } return; }
    U.edits++; U.pending = true; U.lastWhy = why;
    clearTimeout(timer); timer = setTimeout(flushUpload, U.delay);
  }
  /** Upload pending edits with syncNow: at least minGap (and twice the last sync's duration) apart, paused while
   * encryption is locked; edits made during the upload schedule one more. */
  function flushUpload() {
    timer = null; if (!U.pending) return;
    if (!live() || !provider() || typeof syncNow !== "function") { U.pending = false; return; }
    // uploads at least 1.5 s apart, and further apart when a sync takes long (a large library): never back to back
    const minGap = Math.max(U.minGap, 2 * (U.lastMs || 0)); const gap = Date.now() - U.last; if (gap < minGap) { timer = setTimeout(flushUpload, minGap - gap); return; }
    if (typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked) { U.skipped++; return; } // paused until the passphrase is entered
    U.pending = false; U.last = Date.now(); U.runs++; U.state = "uploading";
    const t0 = Date.now();
    Promise.resolve().then(() => syncNow(provider())).then(() => { U.state = "idle"; U.lastMs = Date.now() - t0; if (typeof scheduleRender === "function") scheduleRender(); }, e => { U.state = "error"; U.lastMs = Date.now() - t0; U.lastError = String((e && (e.message || e.code)) || e); })
      .then(() => { if (U.pending && !timer) timer = setTimeout(flushUpload, U.delay); }); // edits made during the upload: one more
  }
  W.flushUpload = flushUpload;
  // any sync that starts now (Sync now, a push nudge, auto-sync) carries the edits made so far: no separate upload for them
  // (js/sync/sync.js SYNC_HOOKS.start; the sync run's own writes are origin "sync", set by syncNow)
  if (typeof SYNC_HOOKS === "object") SYNC_HOOKS.start.push(() => { if (U.pending) { U.pending = false; clearTimeout(timer); timer = null; U.carried = (U.carried || 0) + 1; } });
})();
