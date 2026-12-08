/* Quick Open: recent places first on an empty query (w7u).
 * Loads at start-up (an index.html script).
 * Registers: AFTER. Stored: trellis-w7u-recent-v1.
 * Tests: wave7-ui.smoke.js.
 */
"use strict";
(() => {
  const lsGet = lsGetJSON, lsSet = lsSetJSON; // core.js

  /* ======================================================================
     8. QUICK OPEN: RECENT PLACES FIRST WHEN THE QUERY IS EMPTY (OmniFocus)
     ====================================================================== */
  const RECENT_KEY = "trellis-w7u-recent-v1";
  const recents = () => { const v = lsGet(RECENT_KEY, []); return Array.isArray(v) ? v : []; };
  window.qoRecentRank = route => { const i = recents().indexOf(route); return i < 0 ? 1e9 : i; };
  let lastRoute = null;
  AFTER.push(() => {
    const r = String(S.route || ""); if (r === lastRoute) return; lastRoute = r;
    if (!/^(project-|tag-|filter-)/.test(r) && !["inbox", "projects", "contexts", "forecast", "important", "review-home", "next", "waiting", "someday", "calendar", "history", "summary"].includes(r)) return;
    lsSet(RECENT_KEY, [r].concat(recents().filter(x => x !== r)).slice(0, 12));
  });
})();
