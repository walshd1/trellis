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
  // Settings → Adding and planning: its HTML is in js/settings/adding-and-planning-section.js, loaded when the section is first drawn
  Lazy.group("w5u-lists", { files: ["js/settings/adding-and-planning-section.js"], area: "settings", kb: 1, ctx: { sw } });
  Lazy.settings("w5u-lists", { id: "w5u-lists", title: () => IT("setListsTitle", "Adding and planning") });
  SETTINGS_SECTIONS.push({ id: "w5u-sound", title: () => IT("setSoundTitle", "Completion sound"), html: () =>
    sw("doneSoundRise", S.settings.doneSoundRise !== false, IT("setRise", "Raise the pitch for tasks completed in a row"), IT("setRiseSub", "With the completion sound on, each task completed within two minutes of the last sounds a semitone higher (Super Productivity).")) });
  cat("w5u-lists", "general"); cat("w5u-sound", "time");
  ACT["w5u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };
  ACT["w5u-set-sel"] = el => { if (el.value) S.settings[el.dataset.k] = el.value; else delete S.settings[el.dataset.k]; saveSettings(); };
})();
