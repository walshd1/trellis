/* Sidebar drag reorders and nests projects and reorders areas; 400 px quick-add placeholder (w6u).
 * Loads at start-up (an index.html script).
 * Registers: AFTER ×3, SIDE_AFTER ×2.
 * Tests: wave6-ui.smoke.js, r10-views.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = W6U;

  /* ======================================================================
     7. SIDEBAR: DRAG REORDERS PROJECTS; MIDDLE (OR ALT) NESTS (Things #66)
     ====================================================================== */
  let sdrag = null;
  const sideArea = x => (x.areaId && typeof areaById === "function" && areaById(x.areaId) ? x.areaId : null);
  /** Move project pid before or after targetId in the sidebar (same parent and area as the target, order renumbered), refusing a move into its own sub-projects. → whether it moved */
  function sideReorder(pid, targetId, after) {
    const p = S.projects[pid], t = S.projects[targetId]; if (!p || !t || pid === targetId) return false;
    if (typeof projectDescendants === "function" && projectDescendants(pid).includes(targetId)) { toast(IT("sideSelf", "A project can't go inside itself or one of its sub-projects.")); return false; }
    const parentId = t.parentId && S.projects[t.parentId] && !S.projects[t.parentId].deletedAt ? t.parentId : null;
    const areaId = parentId ? (S.projects[parentId].areaId || null) : sideArea(t);
    const sibs = activeProjects().filter(x => x.id !== pid && (x.parentId && S.projects[x.parentId] && !S.projects[x.parentId].deletedAt ? x.parentId : null) === parentId && (parentId || sideArea(x) === areaId))
      .sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name)).map(x => x.id);
    let i = sibs.indexOf(targetId); if (i < 0) i = sibs.length; else if (after) i++;
    sibs.splice(i, 0, pid);
    p.parentId = parentId; p.areaId = areaId;
    sibs.forEach((id, k) => { const x = S.projects[id]; if (x.order !== k || id === pid) { x.order = k; saveProject(x); } });
    // after the drag has ended: re-rendering the sidebar mid-drop would detach the drag source (no dragend)
    setTimeout(() => { if (typeof renderSide === "function") renderSide(); scheduleRender(); }, 0);
    return true;
  }
  W.sideReorder = sideReorder;
  /** Where a sidebar drag over el lands: "before" (top 30%), "after" (bottom 30%) or "in" (the middle, or anywhere with Alt). */
  const sideZone = (el, e) => { const r = el.getBoundingClientRect(); const y = e.clientY - r.top; if (e.altKey) return "in"; return y < r.height * 0.3 ? "before" : y > r.height * 0.7 ? "after" : "in"; };
  const clearSide = () => $all("#side .w6u-sd-before, #side .w6u-sd-after, #side .w6u-sd-in").forEach(x => x.classList.remove("w6u-sd-before", "w6u-sd-after", "w6u-sd-in"));
  document.addEventListener("dragstart", e => { // the row may have been re-rendered (detached) between mousedown and dragstart
    const el = e.target.closest && e.target.closest(".pnav[data-proj-drag]"); sdrag = el && (el.closest("#side") || !el.isConnected) ? el.dataset.projDrag : null;
  }, true);
  document.addEventListener("dragover", e => {
    if (!sdrag) return; const el = e.target.closest && e.target.closest("#side [data-proj-drag]"); clearSide();
    if (!el || el.dataset.projDrag === sdrag) return;
    const z = sideZone(el, e); if (z === "in") { el.classList.add("w6u-sd-in"); return; } // js/projects/project-pages.js shows its outline and nests on drop
    e.preventDefault(); e.stopImmediatePropagation(); el.classList.add(z === "before" ? "w6u-sd-before" : "w6u-sd-after");
    try { e.dataTransfer.dropEffect = "move"; } catch (err) {}
  }, true);
  document.addEventListener("drop", e => {
    if (!sdrag) return; const el = e.target.closest && e.target.closest("#side [data-proj-drag]"); clearSide();
    if (!el || el.dataset.projDrag === sdrag) return; const z = sideZone(el, e); if (z === "in") return;
    e.preventDefault(); e.stopImmediatePropagation(); const id = sdrag; sdrag = null; $all(".pj-over").forEach(x => x.classList.remove("pj-over"));
    sideReorder(id, el.dataset.projDrag, z === "after");
  }, true);
  document.addEventListener("dragend", () => { sdrag = null; clearSide(); }, true);

  /* 7b. Areas reorder by drag too (Things #66, round 10): an area header is draggable; dropping it on the top or bottom half
     of another area header puts it before or after that area (the order of settings.areas, which the sidebar follows). */
  let adrag = null;
  /** Move area id before or after area targetId in settings.areas; saves and re-renders the sidebar. → whether it moved */
  function areaReorder(id, targetId, after) {
    const list = (S.settings.areas || []).slice(); const a = list.find(x => x && x.id === id); if (!a || id === targetId || !list.some(x => x && x.id === targetId)) return false;
    const rest = list.filter(x => x !== a); let i = rest.findIndex(x => x && x.id === targetId); if (after) i++;
    rest.splice(i, 0, a); S.settings.areas = rest; saveSettings();
    setTimeout(() => { renderSide(); scheduleRender(); }, 0);
    return true;
  }
  W.areaReorder = areaReorder;
  const areaHead = t => t && t.closest && t.closest('#side .area-name[data-area-drop]:not([data-area-drop=""])');
  /** Make every area header in the sidebar draggable (once), with a hint. */
  const markAreas = () => $all('#side .area-name[data-area-drop]:not([data-area-drop=""])').forEach(el => { if (!el.draggable) { el.draggable = true; el.title = LX("r10v.areaDrag", "Drag to reorder areas"); } });
  SIDE_AFTER.push(() => { try { markAreas(); } catch (e) {} });
  AFTER.push(() => { try { markAreas(); } catch (e) {} });
  document.addEventListener("dragstart", e => { const el = areaHead(e.target); adrag = el && e.target === el ? el.dataset.areaDrop : null; if (adrag) try { e.dataTransfer.setData("text/plain", "area:" + adrag); e.dataTransfer.effectAllowed = "move"; } catch (err) {} }, true);
  document.addEventListener("dragover", e => {
    if (!adrag) return; const el = areaHead(e.target); clearSide(); if (!el || el.dataset.areaDrop === adrag) return;
    e.preventDefault(); e.stopImmediatePropagation(); const r = el.getBoundingClientRect(); el.classList.add(e.clientY > r.top + r.height / 2 ? "w6u-sd-after" : "w6u-sd-before");
  }, true);
  document.addEventListener("drop", e => {
    if (!adrag) return; const el = areaHead(e.target); clearSide(); const id = adrag; adrag = null; if (!el || el.dataset.areaDrop === id) return;
    e.preventDefault(); e.stopImmediatePropagation(); const r = el.getBoundingClientRect(); areaReorder(id, el.dataset.areaDrop, e.clientY > r.top + r.height / 2);
  }, true);
  document.addEventListener("dragend", () => { adrag = null; }, true);

  /* 12. 400 px quick-add bar: a placeholder too long for the input becomes a short one (the full text stays as the tooltip). */
  let phCanvas = null;
  /** Fit the quick-add placeholder to narrow windows: the short text when the full one would overflow (decided from the width first, to avoid a layout read on wide windows). */
  function fitPlaceholder() {
    const q = $1("#qa"); if (!q) return;
    const full = q.dataset.w6uPh && (q.placeholder === q.dataset.w6uShort) ? q.dataset.w6uPh : q.placeholder; if (!full) return;
    // wide windows keep the full text: decide before reading layout (clientWidth / getComputedStyle force a layout of the whole page)
    if (window.innerWidth > 600) { if (q.placeholder !== full) q.placeholder = full; return; } // wave 11 (js/core/render-perf.js)
    if (!q.clientWidth) return;
    const cs = getComputedStyle(q); phCanvas = phCanvas || document.createElement("canvas"); const c = phCanvas.getContext("2d"); c.font = cs.fontSize + " " + cs.fontFamily;
    const room = q.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - 4;
    if (window.innerWidth > 600 || c.measureText(full).width <= room) { if (q.placeholder !== full) q.placeholder = full; return; }
    // the leading clause first ("Add next action, e.g. …" → "Add next action…"), then a generic short text
    const lead = full.split(/,\s|\s[—–-]\s|[;:(]|\s(?:e\.g\.|z\. B\.|p\. ex\.|p\. ej\.)/)[0].replace(/[\s.…]+$/, "") + "…";
    const short = lead.length < full.length && c.measureText(lead).width <= room ? lead : IT("qaShort", "Add a task…");
    q.dataset.w6uPh = full; q.dataset.w6uShort = short; q.placeholder = short; q.title = full;
  }
  W.fitPlaceholder = fitPlaceholder;
  AFTER.push(() => { try { fitPlaceholder(); } catch (e) {} });
  window.addEventListener("resize", () => { try { fitPlaceholder(); } catch (e) {} });
  // Hint text for the "nest" drop zone
  AFTER.push(() => { $all("#side [data-proj-drag]:not([data-w6u-hint])").forEach(el => el.setAttribute("data-w6u-hint", IT("sideNest", "Make sub-project"))); });
  SIDE_AFTER.push(() => { try { $all("#side [data-proj-drag]").forEach(el => el.setAttribute("data-w6u-hint", IT("sideNest", "Make sub-project"))); } catch (e) {} });

  addStyle(`
  #side .pnav.w6u-sd-before{box-shadow:inset 0 2px 0 var(--accent)} #side .pnav.w6u-sd-after{box-shadow:inset 0 -2px 0 var(--accent)}
  #side .pnav.w6u-sd-in{outline:2px dashed var(--accent);outline-offset:-2px;border-radius:8px;position:relative}
  #side .pnav.w6u-sd-in::after{content:attr(data-w6u-hint);position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:10.5px;color:var(--accent);background:var(--surface);padding:0 4px;border-radius:4px;pointer-events:none}
  @media (max-width:520px){#qaForm .qa-cap{order:10}#qaForm .qa-cap .qa-dest{max-width:180px}#qaForm .qa-cap .qa-sec{max-width:140px}#qaForm #qa{min-width:0;flex:1 1 160px}}
  `);
})();
