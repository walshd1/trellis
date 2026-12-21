/* Settings sections of the w5u features: "Adding and planning" (Magic Plus, suggested days, create project from task) under
 * General and "Completion sound" (the rising pitch) under Time tracking.
 * Loads at start-up (an index.html script).
 * ACT handlers: w5u-set, w5u-set-sel. Registers: SETTINGS_SECTIONS ×2.
 * Tests: wave5-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const cat = settingsCategory;
  /** A switch row of the Things lists settings for key k. */
  const sw = (k, on, label, sub) => `<label class="switch"><input type="checkbox" data-act-change="w5u-set" data-k="${k}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  SETTINGS_SECTIONS.push({ id: "w5u-lists", title: () => IT("setListsTitle", "Adding and planning"), html: () =>
    sw("magicPlus", S.settings.magicPlus !== false, IT("setMagic", "Floating + button (Magic Plus)"), IT("setMagicSub", "Click it to add a to-do, or drag it between rows to insert one there; drag it to the left edge of a project list to add a heading."))
    + sw("suggestDays", S.settings.suggestDays !== false, IT("setSugg", "Suggested days in task details"), IT("setSuggSub", "Shows how busy each of the next 7 days is and points out the lightest ones."))
    + `<label class="lbl">${esc(IT("setToProj", "Create project from task: turn checklist items into tasks"))}<select class="ctl sm" data-act-change="w5u-set-sel" data-k="toProjExpand">${[["", IT("tpAuto", "On with the Things keys, otherwise off (Mindwtr)")], ["on", IT("tpOn", "On by default")], ["off", IT("tpOff", "Off by default")]].map(([v, l]) => `<option value="${v}" ${(S.settings.toProjExpand || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>` });
  SETTINGS_SECTIONS.push({ id: "w5u-sound", title: () => IT("setSoundTitle", "Completion sound"), html: () =>
    sw("doneSoundRise", S.settings.doneSoundRise !== false, IT("setRise", "Raise the pitch for tasks completed in a row"), IT("setRiseSub", "With the completion sound on, each task completed within two minutes of the last sounds a semitone higher (Super Productivity).")) });
  cat("w5u-lists", "general"); cat("w5u-sound", "time");
  ACT["w5u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };
  ACT["w5u-set-sel"] = el => { if (el.value) S.settings[el.dataset.k] = el.value; else delete S.settings[el.dataset.k]; saveSettings(); };
})();
