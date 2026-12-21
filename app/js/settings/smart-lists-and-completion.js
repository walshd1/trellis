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
  SETTINGS_SECTIONS.push({ id: "tt-lists", title: () => TT("listsTitle", "Smart lists and completion"), html: () => {
    const sw = (k, l, sub) => `<label class="switch"><input type="checkbox" data-act-change="tt-set" data-k="${k}" ${S.settings[k] ? "checked" : ""}><span>${esc(l)}${sub ? `<div class="sub muted" style="font-size:12px">${esc(sub)}</div>` : ""}</span></label>`;
    return sw("autoMyDay", TT("setAutoMyDay", "Add tasks due today to My Day"), TT("setAutoMyDaySub", "Overdue tasks too. A task you take out of My Day stays out until tomorrow.")) + sw("hideEmptySmart", TT("setHideEmpty", "Hide empty smart lists"), TT("setHideEmptySub", "My Day, Today, Important, Tomorrow, Planned and All leave the sidebar while they have nothing in them.")) + sw("completeSound", TT("setSound", "Play a sound when you complete a task")) + sw("completeSubtasks", TT("setSubs", "Completing a task completes its open sub-tasks"));
  } });
  ACT["tt-set"] = el => { S.settings[el.dataset.k] = el.checked; saveSettings(); if (el.dataset.k === "autoMyDay" && el.checked) autoMyDay(); if (el.dataset.k === "completeSound" && el.checked) doneSound(); scheduleRender(); };

})();
