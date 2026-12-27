/* Hide a project from the sidebar without archiving it (spv); it stays on the Projects page and in search.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  // Hide one project from the sidebar without archiving it (SP); it stays on the Projects page and in search.
  SIDE_AFTER.push(() => Object.values(S.projects).filter(p => p.sideHidden && S.route !== "project-" + p.id).forEach(p => { const el = $(`#side .pnav[data-proj-drag="${CSS.escape(p.id)}"]`); if (el) el.remove(); }));
  AFTER.push(m => {
    if (!m || m.kind !== "project" || !m.pid) return; const p = S.projects[m.pid]; if (!p || $("#viewBody .spv-sidehide, #viewHead .spv-sidehide")) return;
    const host = $("#viewBody .pj-actions") || $("#viewHead .pj-actions"); if (!host) return;
    host.insertAdjacentHTML("afterbegin", `<button type="button" class="btn sm spv-sidehide ${p.sideHidden ? "on" : ""}" data-act="spv-sidehide" data-id="${esc(p.id)}" aria-pressed="${!!p.sideHidden}" title="${esc(T(p.sideHidden ? "sideShowHint" : "sideHideHint"))}">${esc(T(p.sideHidden ? "sideShow" : "sideHide"))}</button>`);
  });
})();
