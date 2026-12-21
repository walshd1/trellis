/* Quick add suggests ~list and #tag names as you type them (tt).
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  /* ======================================================================
     TickTick quick-add hints (autocomplete for ~list and #tag)
     ====================================================================== */
  if (typeof Interact !== "undefined" && Interact.SPEC && !Interact.SPEC.ticktick) Interact.SPEC.ticktick = [{ sig: "~", kind: "project", fmt: "quote" }, { sig: "#", kind: "tag", fmt: "dash" }];

})();
