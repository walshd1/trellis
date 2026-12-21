/* Parent rows show the sum of their open subtasks' estimates (spv).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  ROW_META.push(t => {
    if (S.settings.estimates === false) return "";
    const ids = Engine.subtreeIds(t.id, S.tasks).slice(1); if (!ids.length) return "";
    const sum = ids.map(id => S.tasks[id]).filter(k => k && !k.deletedAt && isOpen(k)).reduce((a, k) => a + (k.estimate || 0), 0);
    return sum ? `<span class="spv-est" title="${esc(T("estSum", { est: fmtEst(sum) }))}">Σ ${esc(fmtEst(sum))}</span>` : "";
  });

  addStyle(`
  .spv-est{color:var(--muted)}
  `);
})();
