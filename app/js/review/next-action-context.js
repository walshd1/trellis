/* "What's the next action?" only in context (napInContext).
 * Loads at start-up (an index.html script).
 * Tests: wave5-ui.smoke.js.
 */
"use strict";
(() => {
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     10. "WHAT'S THE NEXT ACTION?" ONLY IN CONTEXT
     ====================================================================== */
  let lastInput = 0;
  ["pointerdown", "keydown"].forEach(k => document.addEventListener(k, e => { if (e.isTrusted) lastInput = Date.now(); }, true));
  /** Called synchronously when a project's last next action is completed; returns the check made when the prompt is due. */
  window.napInContext = (p, t) => {
    const route0 = S.route; const pr = "project-" + p.id;
    const shown = !!$1(`#viewBody .row[data-id="${CSS.escape(t.id)}"]`) || S.openId === t.id || route0 === pr;
    const byUser = Date.now() - lastInput < 1500;
    return () => { const mw = $1("#modalWrap"); return S.route === route0 && (shown || byUser) && (!mw || mw.hidden); };
  };
})();
