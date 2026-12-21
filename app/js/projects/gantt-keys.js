/* Gantt bars by keyboard (spv): Tab to a bar; ←/→ move it a day; Shift+→ / Shift+← extend the end / start; Ctrl/Cmd+←
 * / Ctrl/Cmd+→ shrink from the end / start.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  // Gantt keyboard (Vikunja accessibility): Tab to a bar; ←/→ move it a day; Shift+→ / Shift+← extend the end / start;
  // Ctrl/Cmd+← / Ctrl/Cmd+→ shrink from the end / start.
  AFTER.push(() => {
    $$("#viewBody [data-gbar]").forEach(b => {
      const t = S.tasks[b.dataset.gbar]; if (!t) return;
      b.tabIndex = 0; b.setAttribute("role", "button");
      b.setAttribute("aria-label", T("ganttBar", { title: t.title || "", dates: b.getAttribute("title") ? b.getAttribute("title").split(" · ").slice(1).join(" · ") : "" }));
    });
    if (S._spvGbar) { const el = $(`#viewBody [data-gbar="${S._spvGbar}"]`); S._spvGbar = null; if (el) el.focus(); }
  });
  document.addEventListener("keydown", e => {
    const b = e.target && e.target.closest && e.target.closest("[data-gbar]"); if (!b || !(e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
    if (typeof ProjectUI === "undefined" || !ProjectUI.ganttApply) return;
    const id = b.dataset.gbar; const t = S.tasks[id]; if (!t || b.closest(".pv.ro")) return;
    e.preventDefault(); e.stopPropagation();
    const d = e.key === "ArrowRight" ? 1 : -1; const shrink = e.ctrlKey || e.metaKey;
    const endKey = t.end ? "end" : t.due ? "due" : null; const startOf = () => t.start || (endKey ? t[endKey] : null);
    if (!e.shiftKey && !shrink) ProjectUI.ganttApply(id, "move", d);
    else if ((e.shiftKey && d > 0) || (shrink && d < 0)) { // the end moves (extend right / shrink from the right)
      if (shrink && endKey && t.start && dateOf(t[endKey]) <= dateOf(t.start)) return;
      ProjectUI.ganttApply(id, "resize", d);
    } else { // the start moves (extend left / shrink from the left)
      const s0 = startOf(); if (!s0) return; const ns = addDays(s0, d);
      if (endKey && dateOf(ns) > dateOf(t[endKey])) return;
      updateTask(id, { start: ns, ...(t.start || !endKey ? {} : {}) });
    }
    S._spvGbar = id; scheduleRender();
  }, true);
})();
