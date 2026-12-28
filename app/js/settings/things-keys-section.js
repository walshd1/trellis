/* Settings → Things keys in a browser: the section's HTML (section w9u-thkeys), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/settings/things-keys.js, which hands the names it needs over in Lazy.ctx("w9u-thkeys"). Loads lazily: the Lazy group
 * "w9u-thkeys" (js/settings/things-keys.js), when Settings first draws the section. Tests: test/wave9-ui.smoke.js. */
"use strict";
(function () {
  const IT = LXP("w9u.");
  const C = Lazy.ctx("w9u-thkeys");
  const { desktopApp } = C;
  C["w9u-thkeys"] = () => `<p class="muted" style="margin:0">${esc(desktopApp() ? IT("thKeysDesk", "In the desktop app the Things keys Ctrl/Cmd+Shift+N (new heading) and Ctrl/Cmd+Shift+M (move) work as in Things. Alt+Shift+N and Alt+Shift+M work too.") : IT("thKeysWeb", "Browsers keep Ctrl/Cmd+Shift+N for a private window and some keep Ctrl+Shift+M for the profile menu. Use Alt+Shift+N for a new heading and Alt+Shift+M (or M with the Things preset) to move. In the desktop app the Things keys work as they are."))}</p>`;
})();
