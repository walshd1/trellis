/* Editing a title in the details panel re-reads its quick-add tokens (spv: short syntax on edit).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Re-read quick-add tokens when a title is edited (SP short syntax on edit)
     ====================================================================== */
  function reparseTitle(t, text) {
    if (!t || S.settings.spvReparse === false || typeof QuickAdd === "undefined") return false;
    // Explicit date tokens (SP @date, Mindwtr /due:) are always read. Natural dates ("tomorrow") are re-read on edit in the
    // styles whose tool does that (Todoist, TickTick, Trellis), following Settings → Detect natural dates.
    const o = qaOpts(); const natural = ["todoist", "ticktick", "trellis"].includes(o.mode) && S.settings.detectDates !== false;
    o.settings = Object.assign({}, o.settings, { detectDates: natural });
    const p = QuickAdd.parse(String(text || "").trim(), o);
    if (p.newProjectName && o.mode === "mindwtr") { // Mindwtr: editing never creates a project from a token (clarify rule); keep it in the title
      p.title = (p.title + " +" + (/\s/.test(p.newProjectName) ? `"${p.newProjectName}"` : p.newProjectName)).trim(); delete p.newProjectName; p.chips = (p.chips || []).filter(c => !/\(new project\)$/.test(c.label || ""));
    }
    if (S.settings.estimates === false) { delete p.estimate; p.chips = (p.chips || []).filter(c => c.kind !== "estimate"); }
    if (!p.chips || !p.chips.length || !p.title) return false;
    const f = fieldsFromParsed(p, {});
    const patch = { title: p.title };
    Object.keys(f).forEach(k => { if (k !== "title" && k !== "status" && f[k] !== undefined) patch[k] = f[k]; });
    if (p.status) patch.status = p.status;
    if (patch.tags) patch.tags = [...new Set([...(t.tags || []), ...patch.tags])];
    if (patch.contexts) patch.contexts = [...new Set([...(t.contexts || []), ...patch.contexts])];
    updateTask(t.id, patch);
    toast(T("reparsed", { what: p.chips.map(c => c.label).join(", ") }));
    return true;
  }
  window.spvReparseTitle = reparseTitle;
  document.addEventListener("change", e => { if (e.target && e.target.id === "d-title" && S.openId) { if (reparseTitle(S.tasks[S.openId], e.target.value) && typeof renderDrawer === "function") renderDrawer(); } });
})();
