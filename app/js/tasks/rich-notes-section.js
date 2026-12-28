/* Settings → Background sync of rich notes: the section's HTML (section w5b-bg), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/tasks/rich-notes.js, which hands the names it needs over in Lazy.ctx("w5b-bg"). Loads lazily: the Lazy group
 * "w5b-bg" (js/tasks/rich-notes.js), when Settings first draws the section. Tests: csl-citations.smoke.js, wave5-big.smoke.js. */
"use strict";
(function () {
  const C = Lazy.ctx("w5b-bg");
  const { IT, bgList, bgSyncOn } = C;
  C["w5b-bg"] = () => {
    const UXo = window.UX || {}; const synced = new Set(bgList().map(p => p.id)); const local = (UXo.imgMeta || []).filter(m => !synced.has(m.id));
    const used = bgList().reduce((n, p) => n + (p.size || 0), 0);
    return `<label class="switch"><input type="checkbox" data-act-change="w5b-bg-sync" ${bgSyncOn() ? "checked" : ""}><span>${esc(IT("bgSyncLbl", "Sync photos I upload as backgrounds"))}<div class="sub">${esc(IT("bgSyncSub", "Photos are made smaller (up to 400 KB each, 6 photos and 1.6 MB in all) and travel with your settings, so backgrounds show on your other devices."))}</div></span></label>
      <p class="muted w5b-small">${esc(IT("bgUsed", "Synced: {n} photos, {size}.", { n: synced.size, size: fmtSize(used) }))}</p>
      ${local.length ? `<div class="stack">${local.map(m => `<div class="hstack"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(m.name)}</span><span class="muted w5b-small">${esc(IT("bgLocal", "this device only"))}</span><button type="button" class="btn sm" data-act="w5b-bg-share" data-v="${esc(m.id)}">${esc(IT("bgShare", "Sync this photo"))}</button></div>`).join("")}</div>` : ""}`;
  };
})();
