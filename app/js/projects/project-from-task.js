/* Create project from task: whether its "turn checklist items into tasks" box starts ticked (w5u). The setting
 * toProjExpand (Settings → General → Adding and planning) says on, off, or on only with the Things keys.
 * Loads at start-up (an index.html script). Registers: Layers: act:d-to-project.
 * Tests: wave5-ui.smoke.js.
 */
"use strict";
(() => {
  /* 8d. Convert to project: checklist items become to-dos by default with the Things keys (Settings can make it always on
     or always off; Mindwtr's default keeps it opt-in, unchecked each time). */
  const expandDefault = () => { const v = S.settings.toProjExpand; return v === "on" ? true : v === "off" ? false : S.settings.keyPreset === "things"; };
  if (ACT["d-to-project"]) Layers.add("act:d-to-project", (a, inner) => { const r = inner(a); const x = $('#modalWrap input[name="expand"]'); if (x && !x.disabled && expandDefault()) x.checked = true; return r; });
})();
