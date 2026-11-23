/* To Do key preset turns on Confirm before deleting once (w5u). */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const W = W5U;

  /* ======================================================================
     5. MICROSOFT TO DO KEYS: CONFIRM BEFORE DELETING (To Do's default)
     ====================================================================== */
  function msPresetChosen() {
    if (S.settings.keyPreset !== "mstodo" || S.settings.w5uMsDelOffered) return;
    S.settings.w5uMsDelOffered = true;
    const was = S.settings.confirmDelete === true;
    if (!was) S.settings.confirmDelete = true;
    saveSettings();
    if (!was) toast(IT("msDelOn", "Microsoft To Do keys are on. Confirm before deleting is now on too, as in To Do. Change it in Settings → General → Deleting."), () => { S.settings.confirmDelete = false; saveSettings(); scheduleRender(); });
    scheduleRender();
  }
  W.msPresetChosen = msPresetChosen;
  document.addEventListener("change", e => { const el = e.target; if (el && el.dataset && el.dataset.k === "keyPreset") setTimeout(msPresetChosen, 0); });
})();
