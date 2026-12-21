/* A task in the Trash shows when it will be deleted, with a Restore button, in the details panel (spv).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  DRAWER_SECTIONS.push(t => {
    if (!t || !t.deletedAt) return "";
    const days = Engine.trashDaysLeft(t.deletedAt, new Date(), S.settings);
    return `<div class="banner spv-trash"><span>${esc(T("trashNote", { date: fmtDate(ymd(new Date(t.deletedAt))), days }))}</span><button type="button" class="btn sm" data-act="spv-restore" data-id="${esc(t.id)}">${esc(T("restore"))}</button></div>`;
  });
  ACT["spv-restore"] = (el, e, c) => { if (c.task) { restoreTask(c.id); if (S.openId) renderDrawer(); scheduleRender(); } };

  addStyle(`
  .spv-trash{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:space-between}
  `);
})();
