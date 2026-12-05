/* Save-failure banner with Try again, instead of a passing toast; it stays until a save works again (prefix w10u).
 * Loaded by a classic script tag in index.html after core.js. A failed or quota-exceeded write shows the banner; Try again
 * writes every record again and flushes; the next change in the Store retries on its own (Store.on change).
 * ACT: w10u-save-retry, w10u-save-hide. No settings. Tests: test/wave10-ui.smoke.js, test/extension-order.smoke.js. */
"use strict";
(() => {
  const IT = LXP("w10u.");
  const W = W10U;

  /* ======================================================================
     4. SAVE-FAILURE BANNER WITH TRY AGAIN (Mindwtr A31)
     ====================================================================== */
  // core.js reports a failed write with toast(toast.saveFailed | toast.saveQuota). Those two messages now raise a banner
  // that stays until a save works: "Try again" writes every task, project, page and the settings again; the next edit
  // does the same in the background. The banner closes itself once a full write goes through.
  const SV = { failing: false, quota: false, errAt: 0, busy: false, still: false, auto: null };
  const txk = k => (typeof tx === "function" ? tx(k) : k);
  /** The save-failure banner: the message (a storage-full one for quota errors, "Still couldn't …" after a failed
   * retry) and the Try again button (Saving… while busy). */
  function bannerHTML() {
    const head = SV.still ? IT("sbStill", "Still couldn't save your latest changes.") : IT("sbHead", "Your latest changes could not be saved.");
    const body = SV.quota ? IT("sbQuota", "Storage is full. Empty the trash or delete old tasks, then try again.") : IT("sbBody", "They are kept in this window for now. Check your storage or connection, then try again.");
    return `<div class="w10u-sb-t"><b>${esc(head)}</b> <span>${esc(body)}</span></div><div class="w10u-sb-b"><button type="button" class="btn sm primary" data-act="w10u-save-retry" ${SV.busy ? "disabled" : ""}>${esc(SV.busy ? IT("sbBusy", "Saving…") : IT("sbRetry", "Try again"))}</button><button type="button" class="icon-btn" data-act="w10u-save-hide" aria-label="${esc(IT("sbHide", "Hide this message"))}" title="${esc(IT("sbHide", "Hide this message"))}">${typeof ic === "function" ? ic("x") : "×"}</button></div>`;
  }
  /** Show the save-failure banner (created once, role alert). */
  function showBanner() {
    let el = document.getElementById("w10u-savebar");
    if (!el) { el = document.createElement("div"); el.id = "w10u-savebar"; el.className = "w10u-savebar"; el.setAttribute("role", "alert"); document.body.appendChild(el); }
    el.innerHTML = bannerHTML(); el.hidden = false;
  }
  function hideBanner() { const el = document.getElementById("w10u-savebar"); if (el) el.remove(); }
  /** Called when a save fails (quota: storage is full): record it and show the banner, unless a retry is running (it
   * reports the outcome). */
  function saveFailed(quota) {
    SV.errAt = Date.now(); SV.quota = !!quota;
    if (SV.busy) return; // the retry in progress reports the outcome
    SV.failing = true; showBanner();
  }
  W.saveState = SV;
  Hooks.on("toast:show", c => { // a throw in saveFailed is logged and still shows no toast; one in txk leaves toast (c.error), as before
    const msg = c.msg; let hit;
    try { hit = typeof msg === "string" && (msg === txk("toast.saveFailed") || msg === txk("toast.saveQuota")); } catch (e) { c.error = e; return false; }
    if (hit) { try { saveFailed(msg === txk("toast.saveQuota")); } catch (e) { console.error(e); } return false; }
  });
  const curStore = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.current) || null;
  /** Try again: write every task, project, page and the settings again and flush the store, then wait 350 ms. Resolves
   * true (banner hidden, a "saved" toast when it had failed) or false (banner shown again). silent: no banner while it
   * runs. */
  function retrySave(silent) {
    if (SV.busy) return Promise.resolve(false);
    SV.busy = true; const t0 = Date.now(); SV.errAt = 0; if (!silent) showBanner();
    try {
      Object.values(S.tasks || {}).forEach(t => persistTask(t));
      Object.values(S.projects || {}).forEach(p => persistProject(p));
      if (typeof persistPage === "function") Object.values(S.pages || {}).forEach(g => persistPage(g));
      persistSettings();
    } catch (e) { SV.errAt = Date.now(); }
    const st = curStore();
    return Promise.resolve().then(() => (st && st.flush ? st.flush() : null)).catch(() => { SV.errAt = Date.now(); })
      .then(() => new Promise(r => setTimeout(r, 350)))
      .then(() => {
        SV.busy = false;
        if (SV.errAt >= t0) { SV.failing = true; SV.still = !silent || SV.still; showBanner(); return false; }
        const was = SV.failing; SV.failing = false; SV.still = false; hideBanner();
        if (was && typeof toast === "function") toast(IT("sbSaved", "Your changes are saved."));
        return true;
      });
  }
  W.retrySave = retrySave;
  ACT["w10u-save-retry"] = () => { retrySave(false); };
  ACT["w10u-save-hide"] = () => hideBanner();
  // the next edit while saves are failing retries everything in the background: any task, project or settings write
  // (js/core/store.js change event from core.js's base persist*); the retry's own writes run while SV.busy
  const autoRetry = () => { if (!SV.failing || SV.busy) return; clearTimeout(SV.auto); SV.auto = setTimeout(() => retrySave(true), 1200); };
  Store.on("change", cs => { if (!SV.busy && cs.ops.some(op => op.coll !== "pages" && op.kind !== "replace")) autoRetry(); });

  addStyle(`
  .w10u-savebar{position:fixed;z-index:900;top:12px;left:50%;transform:translateX(-50%);width:min(640px,calc(100vw - 24px));display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--warn);border-inline-start-width:4px;border-radius:10px;background:var(--surface);color:var(--fg);box-shadow:var(--shadow);font-size:14px}
  .w10u-sb-t{flex:1;min-width:200px;overflow-wrap:anywhere}.w10u-sb-b{display:flex;gap:6px;align-items:center;margin-inline-start:auto}
  `);
})();
