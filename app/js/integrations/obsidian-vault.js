/* Obsidian vault at start-up: the "obsidian" Lazy group (watch a vault folder and write completions back, all in
 * js/integrations/obsidian-watch.js on W5B / W5BUI) and its Settings section, at the position the whole file used to hold in
 * index.html so the section keeps its place. Settings → Choose how Trellis works → Features → Obsidian vault (featObsidian, on
 * by default): on, the group loads at start-up once a vault has been connected on this device (localStorage w5b-obs-v1 names
 * it), so watching and write-back resume as before, and otherwise when its Settings section is drawn; off, nothing loads and
 * the section hides (imported tasks stay and sync). Node: requiring this file gives obsidian-watch.js's pure part (W5B
 * toggleCheckbox, setTaskNoteStatus, normTitle). Registers: SETTINGS_SECTIONS w5b-obs (Lazy.settings), COMPLETE_HOOKS and
 * Hooks "task:reopened" (write-back of a vault task, at their old place in the hook order).
 * Tests: test/wave5-big.test.js, test/wave5-big.smoke.js W5B-S06, test/features.smoke.js. CONTRACT.md section 5 "Lazy groups". */
"use strict";
if (!globalThis.window) module.exports = require("./obsidian-watch.js");
else {
  Lazy.group("obsidian", { files: ["js/integrations/obsidian-watch.js"], key: "featObsidian", kb: 12, area: "integrations",
    label: () => LX("lzf.obs", "Obsidian vault"), help: () => LX("lzf.obsH", "Watch an Obsidian vault folder and write completions back to its notes.") });
  Lazy.settings("obsidian", { id: "w5b-obs", title: () => LX("w5b.obsTitle", "Obsidian vault (watch and write back)"), html: () => W5BUI.obsSettingsHTML() });
  /** Completing or reopening a task imported from a vault writes it back (W5BUI.writeBack, which does nothing without a
   *  connected vault): the group loads first. W5BUI.lastWb is the write's promise (tests). */
  const wb = (t, done) => { if (t && t.ext && t.ext.system === "obsidian" && Lazy.on("obsidian")) W5BUI.lastWb = Lazy.use("obsidian", () => W5BUI.writeBack(t, done)); };
  COMPLETE_HOOKS.push(t => wb(t, true));
  Hooks.on("task:reopened", ({ id }) => wb(S.tasks[id], false));
  whenReady(() => { if (Lazy.on("obsidian") && (lsGetJSON("w5b-obs-v1", null) || {}).vault) Lazy.load("obsidian").catch(() => {}); });
}
