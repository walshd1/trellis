/* Settings → Smart lists: the section's HTML (section tt-lists), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/settings/smart-lists-and-completion.js, which hands the names it needs over in Lazy.ctx("tt-lists"). Loads lazily: the Lazy group
 * "tt-lists" (js/settings/smart-lists-and-completion.js), when Settings first draws the section. Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js. */
"use strict";
(function () {
  const TT = LXP("tt.");
  const C = Lazy.ctx("tt-lists");
  C["tt-lists"] = () => {
    const sw = (k, l, sub) => `<label class="switch"><input type="checkbox" data-act-change="tt-set" data-k="${k}" ${S.settings[k] ? "checked" : ""}><span>${esc(l)}${sub ? `<div class="sub muted" style="font-size:12px">${esc(sub)}</div>` : ""}</span></label>`;
    return sw("autoMyDay", TT("setAutoMyDay", "Add tasks due today to My Day"), TT("setAutoMyDaySub", "Overdue tasks too. A task you take out of My Day stays out until tomorrow.")) + sw("hideEmptySmart", TT("setHideEmpty", "Hide empty smart lists"), TT("setHideEmptySub", "My Day, Today, Important, Tomorrow, Planned and All leave the sidebar while they have nothing in them.")) + sw("completeSound", TT("setSound", "Play a sound when you complete a task")) + sw("completeSubtasks", TT("setSubs", "Completing a task completes its open sub-tasks"));
  };
})();
