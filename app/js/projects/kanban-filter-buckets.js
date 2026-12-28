/* Filter-based Kanban buckets (spv); the call sites are in js/projects/project-pages.js (kbFilterGroups, BUCKET_MENU,
 * kanbanMove).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Filter-based Kanban buckets (call sites in js/projects/project-pages.js: kbFilterGroups, BUCKET_MENU, kanbanMove)
     ====================================================================== */
  window.kbFilterGroups = (R, v, tasks, compile) => {
    const g = {};
    v.buckets.forEach(b => { g[b.id] = b.filter ? tasks.filter(compile(b.filter, R.o.includeNulls).test).sort(byDefault) : []; });
    return g;
  };
  BUCKET_MENU.push((R, v, b) => {
    const fm = v.bucketMode === "filter";
    return `<div class="pj-sep"></div><button type="button" class="pj-mi" data-act="spv-kb-mode" data-v="${esc(b.id)}">${ic("filter")}${esc(fm ? T("kbManual") : T("kbFilter"))}</button>${fm ? `<form data-form="spv-kb-filter" data-v="${esc(b.id)}" class="pj-limit spv-kbf"><label class="lbl">${esc(T("kbFilterQ"))}<input class="ctl sm mono" name="q" data-spv-fq value="${esc(b.filter || "")}" placeholder="${esc(T("kbFilterPh"))}" aria-label="${esc(T("kbFilterQ"))}" autocomplete="off"></label><button class="btn sm">${esc(T("set"))}</button><span class="pj-err spv-small"></span></form>` : ""}`;
  });
  window.kbNoDragNote = () => toast(T("kbNoDrag"));
  /** The kanban owner of an element: project or saved filter, its view and save(), from the element's [data-pv] root; null outside one. */
  function kbOwner(el) {
    const pv = el.closest("[data-pv]"); if (!pv) return null;
    const kind = pv.dataset.ok, oid = pv.dataset.oid, vid = pv.dataset.vid;
    const o = kind === "project" ? S.projects[oid] : (S.settings.filters || []).find(f => f.id === oid);
    const v = o && (o.views || []).find(x => x.id === vid); if (!v) return null;
    return { o, v, save: () => { if (kind === "project") saveProject(o); else saveSettings(); scheduleRender(); } };
  }
  AFTER.push(() => {
    $$("#viewBody .pv-kanban[data-pv]").forEach(pv => {
      const c = kbOwner(pv.firstElementChild || pv); if (!c || c.v.bucketMode !== "filter") return;
      if (!pv.querySelector(".spv-kb-note")) pv.insertAdjacentHTML("afterbegin", `<p class="muted spv-small spv-kb-note">${ic("filter")} ${esc(T("kbFilterNote"))}</p>`);
      c.v.buckets.forEach(b => { const h = pv.querySelector(`.kb-col[data-bucket="${CSS.escape(b.id)}"] .kb-h`); if (h && !h.nextElementSibling.classList.contains("spv-kbq")) h.insertAdjacentHTML("afterend", `<div class="spv-kbq mono spv-small">${esc(b.filter || T("kbNoFilter"))}</div>`); });
      pv.querySelectorAll(".kb-card").forEach(card => card.removeAttribute("draggable"));
    });
  });
  Object.assign(spvChecklist._h, { kbOwner });

  addStyle(`
  .spv-kbq{padding:0 10px 6px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .spv-kb-note{margin:0 0 8px;display:flex;align-items:center;gap:6px}
  .spv-kbf .lbl{flex:1 1 auto}
  `);
})();
