/* Worklog: time per tag under the Worklog page (spv).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  AFTER.push(m => {
    if (!m || m.kind !== "worklog" || typeof SP === "undefined" || !SP.sumTsd) return;
    const tt = {}; Object.values(S.tasks).filter(t => !t.deletedAt).forEach(t => { const s = SP.sumTsd(SP.tsdOf(t)); if (!s) return; const tags = (t.tags || []).length ? t.tags : [null]; tags.forEach(g => { const k = g ? "#" + g : T("wlNoTag"); tt[k] = (tt[k] || 0) + s; }); });
    if (!Object.keys(tt).length || $("#viewBody .spv-wl-tags")) return;
    const fmt = SP.fmtHM;
    $("#viewBody").insertAdjacentHTML("beforeend", `<div class="spv-wl-tags"><div class="section-t">${esc(T("wlTags"))}</div><div class="sp-tw"><table class="sp-table"><thead><tr><th>${esc(T("wlTag"))}</th><th>${esc(T("wlTime"))}</th></tr></thead><tbody>${Object.entries(tt).sort((a, b) => b[1] - a[1]).map(([k, s]) => `<tr><td>${esc(k)}</td><td class="mono">${esc(fmt(s))}</td></tr>`).join("")}</tbody></table></div></div>`);
  });

  addStyle(`
  .spv-wl-tags{margin-top:14px}
  `);
})();
