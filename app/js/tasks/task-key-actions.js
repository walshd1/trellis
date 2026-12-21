/* Task key actions in the Super Productivity style (w5u): track time, estimate, schedule, tags, move to project, subtask,
 * notes, backlog and move up / down / top / bottom, rebindable in Settings → Keyboard → Customise shortcuts
 * (js/settings/key-rebinding.js), with defaults for the standard, Vim and Super Productivity key presets.
 * Loads at start-up (an index.html script). Registers: UX.addKeyActions, the superprod preset's G key and help rows.
 * Tests: wave5-ui.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");

  /* 6a. SP task keys become rebindable (js/settings/key-rebinding.js Customise shortcuts). */
  const spKey = k => () => { const f = KP.P && KP.P.superprod && KP.P.superprod.keys[k]; return f ? f() : false; };
  /** The Super Productivity tags key: Vikunja's labels picker when its preset is loaded, else the drawer of the current task. → false with no task */
  const spTags = () => { const t = curTask(); if (!t) return false; const f = KP.P && KP.P.vikunja && KP.P.vikunja.keys.l; if (f) f(); else openDrawer(t.id); };
  const spMove = where => () => { const t = curTask(); if (!t || typeof spvMoveTask !== "function") return false; spvMoveTask(t, where); };
  const SP_ACTIONS = [
    ["spTrack", "Start or stop time tracking", () => { const t = curTask(); if (t && typeof spToggle === "function") spToggle(t.id); else if (S.settings.tracking && typeof spStop === "function") spStop(); else return false; scheduleRender(); }],
    ["spEstimate", "Estimate and time spent", () => { const t = curTask(); if (!t || typeof spDurDialog !== "function") return false; spDurDialog(t.id); }],
    ["spSchedule", "Schedule (planned date)", spKey("s")], ["spTags", "Edit tags", spTags], ["spMoveProject", "Move to project", spKey("e")],
    ["spSubtask", "Add a subtask", spKey("a")], ["spNotes", "Notes", spKey("n")], ["spBacklog", "Move to or from the backlog", spKey("B")],
    ["spMoveUp", "Move task up", spMove("up")], ["spMoveDown", "Move task down", spMove("down")], ["spMoveTop", "Move task to the top", spMove("top")], ["spMoveBottom", "Move task to the bottom", spMove("bottom")],
  ].map(a => [a[0], a[1], a[2], () => IT("k." + a[0], a[1])]);
  const MOVES = { spMoveUp: "Ctrl+Shift+ArrowUp", spMoveDown: "Ctrl+Shift+ArrowDown", spMoveTop: "Ctrl+Alt+ArrowUp", spMoveBottom: "Ctrl+Alt+ArrowDown" };
  if (window.UX && typeof UX.addKeyActions === "function") UX.addKeyActions(SP_ACTIONS, {
    standard: Object.assign({ spTrack: "y", spEstimate: "t" }, MOVES), vim: { spTrack: "Y", spEstimate: "T" },
    superprod: { spTrack: "y", spEstimate: "t", spSchedule: "s", spTags: "g", spMoveProject: "e", spSubtask: "a", spNotes: "n", spBacklog: "B" },
  });
  if (KP.P && KP.P.superprod) {
    if (!KP.P.superprod.keys.g) KP.P.superprod.keys.g = spTags;
    KP.P.superprod.help.push(["G", IT("spTagsHelp", "Edit tags")], ["", IT("spRebindHelp", "Every task key can be changed in Settings → Keyboard → Customise shortcuts")]);
  }
})();
