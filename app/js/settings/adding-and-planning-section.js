/* Settings → Adding and planning: the section's HTML (section w5u-lists), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/settings/adding-and-planning.js, which hands the names it needs over in Lazy.ctx("w5u-lists"). Loads lazily: the Lazy group
 * "w5u-lists" (js/settings/adding-and-planning.js), when Settings first draws the section. Tests: wave5-ui.smoke.js. */
"use strict";
(function () {
  const IT = LXP("w5u.");
  const C = Lazy.ctx("w5u-lists");
  const { sw } = C;
  C["w5u-lists"] = () =>
    sw("magicPlus", S.settings.magicPlus !== false, IT("setMagic", "Floating + button (Magic Plus)"), IT("setMagicSub", "Click it to add a to-do, or drag it between rows to insert one there; drag it to the left edge of a project list to add a heading."))
    + sw("suggestDays", S.settings.suggestDays !== false, IT("setSugg", "Suggested days in task details"), IT("setSuggSub", "Shows how busy each of the next 7 days is and points out the lightest ones."))
    + `<label class="lbl">${esc(IT("setToProj", "Create project from task: turn checklist items into tasks"))}<select class="ctl sm" data-act-change="w5u-set-sel" data-k="toProjExpand">${[["", IT("tpAuto", "On with the Things keys, otherwise off (Mindwtr)")], ["on", IT("tpOn", "On by default")], ["off", IT("tpOff", "Off by default")]].map(([v, l]) => `<option value="${v}" ${(S.settings.toProjExpand || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
})();
