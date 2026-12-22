/* Hide empty smart lists in the sidebar, and the Settings section "Smart lists and completion" (tt).
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const { autoMyDay, doneSound } = TTX._h;
  /* Hide empty smart lists in the sidebar (Microsoft To Do: "Auto-hide empty smart lists"). */
  const SMART = ["myday", "today", "important", "tomorrow", "planned", "all"];
  SIDE_AFTER.push(() => { if (S.settings.hideEmptySmart) SMART.forEach(k => { const b = $(`#side .nav[data-route="${k}"]`); if (b && !b.querySelector(".n") && S.route !== k) b.remove(); }); });
  // Settings → Smart lists: its HTML is in js/settings/smart-lists-and-completion-section.js, loaded when the section is first drawn
  Lazy.group("tt-lists", { files: ["js/settings/smart-lists-and-completion-section.js"], area: "settings", kb: 1 });
  Lazy.settings("tt-lists", { id: "tt-lists", title: () => TT("listsTitle", "Smart lists and completion") });
  ACT["tt-set"] = el => { S.settings[el.dataset.k] = el.checked; saveSettings(); if (el.dataset.k === "autoMyDay" && el.checked) autoMyDay(); if (el.dataset.k === "completeSound" && el.checked) doneSound(); scheduleRender(); };

})();
