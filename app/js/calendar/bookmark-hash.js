/* A freshly opened calendar bookmark keeps its own hash (prefix w5d).
 * Loads at start-up (an index.html script).
 * Registers: AFTER, Layers: act:tc-nav, act:tc-mode, act:tc-day, act:tc-today, act:tt-yday, act:nav.
 * Tests: extension-order.smoke.js, wave5-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W5D) return;
  const W = W5D;

  /* ======================================================================
     CALENDAR URL: A FRESHLY OPENED BOOKMARK KEEPS ITS OWN HASH (Mindwtr 195)
     ====================================================================== */
  const BOOT_HASH = String(location.hash || "").slice(1);
  const bootCal = /^calendar-(month|week|day|schedule|year)-(\d{4}-\d{2}-\d{2})$/.exec(BOOT_HASH);
  W.bootCal = bootCal ? BOOT_HASH : null;
  if (bootCal) {
    let touched = false, t0 = 0;
    ["tc-nav", "tc-mode", "tc-day", "tc-today", "tt-yday", "nav"].forEach(n => { if (typeof ACT[n] === "function") Layers.add("act:" + n, (a, inner) => { touched = true; return inner(a); }); });
    document.addEventListener("keydown", () => { touched = true; }, { capture: true });
    window.addEventListener("hashchange", () => { if (location.hash.slice(1) !== BOOT_HASH) touched = true; }); // a link or a typed address
    /** For the first five seconds after a calendar bookmark opens (counted from when the app is ready: a slow device can
     *  take longer than that to load, and the state that would override the bookmark arrives after it; wave5-data W5D-09),
     *  unless the person went elsewhere or the address changed: put back the bookmark's mode, day and route. */
    const enforce = () => {
      if (touched || typeof S === "undefined") return;
      if (!t0 && S.ready) { t0 = Date.now(); [150, 400, 900, 1800].forEach(ms => setTimeout(enforce, ms)); } // checks again in the window
      if (t0 && Date.now() - t0 > 5000) return;
      const r = String(S.route || "");
      if (r && !/^calendar(-|$)/.test(r)) return; // the person went somewhere else
      if (location.hash.slice(1) !== BOOT_HASH) { touched = true; return; } // the address changed (a link or a typed URL)
      if (S.ui.calMode !== bootCal[1] || S.ui.calDay !== bootCal[2] || (r && r !== BOOT_HASH)) {
        S.ui.calMode = bootCal[1]; S.ui.calDay = bootCal[2]; S.route = BOOT_HASH;
        try { if (location.hash.slice(1) !== BOOT_HASH) history.replaceState(null, "", "#" + BOOT_HASH); } catch (e) { /* the address bar stays as it is */ }
        if (typeof invalidateHeader === "function") invalidateHeader();
        if (typeof render === "function" && S.ready) render();
      }
    };
    [0, 150, 400, 900, 1800].forEach(ms => setTimeout(enforce, ms));
    if (typeof AFTER !== "undefined") AFTER.push(m => { if (m && m.kind === "calendar") enforce(); });
  }
})();
