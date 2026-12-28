/* Settings → Sandbox (sample data): the section's HTML (section w5b-sandbox), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/core/sandbox.js, which hands the names it needs over in Lazy.ctx("w5b-sandbox"). Loads lazily: the Lazy group
 * "w5b-sandbox" (js/core/sandbox.js), when Settings first draws the section. Tests: test/wave5-big.smoke.js. */
"use strict";
(function () {
  const W = globalThis.W5BUI;
  const { IT } = W._h;
  const C = Lazy.ctx("w5b-sandbox");
  C["w5b-sandbox"] = () => `<p class="muted w5b-small">${esc(IT("sbHelp", "Try Trellis, record a video or take screenshots with fictional sample data. Your library stays separate: nothing you do in the sandbox is saved or synced."))}</p>
    <div class="fl-inline">${W.sandbox ? `<button type="button" class="btn" data-act="w5b-sb-reset">${esc(IT("sbReset", "Reset"))}</button><button type="button" class="btn primary" data-act="w5b-sb-exit">${esc(IT("sbExit", "Exit"))}</button>` : `<button type="button" class="btn" data-act="w5b-sb-open">${esc(IT("sbOpen", "Open sandbox…"))}</button>`}</div>`;
})();
