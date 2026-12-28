/* The Things key preset's Ctrl/Cmd+E (This Evening) and Ctrl/Cmd+Shift+M (Move), next to its Alt keys, with their Help
 * rows (w5u). Loads at start-up (an index.html script). Registers: KP.P.things keys and help rows.
 * Tests: wave5-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  /* 8c. Things preset: Ctrl/Cmd+E = This Evening, Ctrl/Cmd+Shift+M = Move (the Alt keys keep working). */
  if (KP.P && KP.P.things) {
    const k = KP.P.things.keys;
    if (k["Alt+e"] && !k["Ctrl+e"]) k["Ctrl+e"] = k["Alt+e"];
    if (k["Alt+Shift+m"] && !k["Ctrl+Shift+m"]) k["Ctrl+Shift+m"] = k["Alt+Shift+m"];
    KP.P.things.help.push(["Ctrl/Cmd+E", IT("thEvening", "This Evening (as in Things; Alt+E also works)")], ["Ctrl/Cmd+Shift+M", IT("thMove", "Move to a list or project (as in Things; Alt+Shift+M also works)")]);
  }
})();
