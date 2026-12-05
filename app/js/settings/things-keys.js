/* Things keys in a browser: new heading and Move without browser clashes, in Help and Settings → Keyboard (prefix w9u). Adds
 * Ctrl+Shift+N (new heading, W6U.insertHeading) and two help rows to the Things key preset (KP.P.things, js/settings/key-presets.js)
 * and explains the browser-reserved keys. Loads at start-up (index.html). Registers: SETTINGS_SECTIONS w9u-thkeys (Keyboard).
 * Tests: test/wave9-ui.smoke.js. */
"use strict";
(() => {
  const IT = LXP("w9u.");

  /* ======================================================================
     12. THINGS KEYS: NEW HEADING AND MOVE WITHOUT BROWSER CLASHES (Things gaps 9 and 10)
     ====================================================================== */
  // Things uses Cmd+Shift+N (new heading) and Cmd+Shift+M (move). Browsers keep Ctrl/Cmd+Shift+N for a private window and
  // some keep Ctrl+Shift+M for the profile menu, so the page never sees them there. Key choices:
  //   New heading: Alt+Shift+N in every preset and every build (js/projects/sections.js); with the Things preset also
  //                Ctrl/Cmd+Shift+N, which works in the desktop app (and wherever the browser lets it through).
  //   Move:        Alt+Shift+M (and M) with the Things preset; Ctrl/Cmd+Shift+M also, where the browser lets it through.
  // Both are listed in Help (?) with the Things preset and explained in Settings → Keyboard.
  const desktopApp = () => !!(window.__TAURI__ || window.TRELLIS_PLATFORM === "desktop");
  if (typeof KP !== "undefined" && KP.P && KP.P.things) {
    const k = KP.P.things.keys;
    if (!k["Ctrl+Shift+n"]) k["Ctrl+Shift+n"] = () => (window.W6U && W6U.insertHeading ? W6U.insertHeading() : false);
    KP.P.things.help.push(
      ["Ctrl/Cmd+Shift+N", IT("thHdDesk", "New heading, as in Things: works in the desktop app. In a browser it opens a private window, so use Alt+Shift+N.")],
      ["Ctrl/Cmd+Shift+M", IT("thMoveDesk", "Move, as in Things. Some browsers keep it for the profile menu; Alt+Shift+M always works.")]);
  }
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w9u-thkeys", title: () => IT("thKeysT", "Things keys in a browser"), html: () => `<p class="muted" style="margin:0">${esc(desktopApp() ? IT("thKeysDesk", "In the desktop app the Things keys Ctrl/Cmd+Shift+N (new heading) and Ctrl/Cmd+Shift+M (move) work as in Things. Alt+Shift+N and Alt+Shift+M work too.") : IT("thKeysWeb", "Browsers keep Ctrl/Cmd+Shift+N for a private window and some keep Ctrl+Shift+M for the profile menu. Use Alt+Shift+N for a new heading and Alt+Shift+M (or M with the Things preset) to move. In the desktop app the Things keys work as they are."))}</p>` });
    if (typeof SETTINGS_CATEGORY_OF !== "undefined" && SETTINGS_CATEGORY_OF) SETTINGS_CATEGORY_OF["w9u-thkeys"] = "keyboard";
  }
})();
