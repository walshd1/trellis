/* To Do key preset turns on Confirm before deleting once (w5u).
 * Loads at start-up (an index.html script).
 * Tests: no suite names this file; it is exercised through the pages and suites of the feature it extends.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const W = W5U;

  /* ======================================================================
     5. MICROSOFT TO DO KEYS: CONFIRM BEFORE DELETING (To Do's default)
     ====================================================================== */
  // C65: the To Do and Things keys offer their behaviours in a confirm step (js/settings/choices.js) instead of switching them on
  function msPresetChosen() {
    const k = S.settings.keyPreset; if (k !== "mstodo" && k !== "things") return;
    lzJS("settings/choices").then(() => Choices.offerKeys(k), () => {});
  }
  W.msPresetChosen = msPresetChosen;
  document.addEventListener("change", e => { const el = e.target; if (el && el.dataset && el.dataset.k === "keyPreset") setTimeout(msPresetChosen, 0); });
})();
