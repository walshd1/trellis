/* Sidebar drag reorders and nests projects and reorders areas; 400 px quick-add placeholder (w6u).
 * Loads at start-up (an index.html script).
 * Registers: AFTER ×3, SIDE_AFTER ×2.
 * Tests: wave6-ui.smoke.js, wave7-ui.smoke.js (hold to nest), r10-views.smoke.js, drag-drop.smoke.js (the helper).
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = W6U;

  /* ======================================================================
     SIDEBAR: DRAG REORDERS PROJECTS; MIDDLE (OR ALT) NESTS (Things #66)
     ====================================================================== */
  const sideArea = x => (x.areaId && areaById(x.areaId) ? x.areaId : null);
  /** Move project pid before or after targetId in the sidebar (same parent and area as the target, order renumbered), refusing a move into its own sub-projects. → whether it moved */
  function sideReorder(pid, targetId, after) {
    const p = S.projects[pid], t = S.projects[targetId]; if (!p || !t || pid === targetId) return false;
    if (projectDescendants(pid).includes(targetId)) { toast(IT("sideSelf", "A project can't go inside itself or one of its sub-projects.")); return false; }
    const parentId = t.parentId && S.projects[t.parentId] && !S.projects[t.parentId].deletedAt ? t.parentId : null;
    const areaId = parentId ? (S.projects[parentId].areaId || null) : sideArea(t);
    const sibs = activeProjects().filter(x => x.id !== pid && (x.parentId && S.projects[x.parentId] && !S.projects[x.parentId].deletedAt ? x.parentId : null) === parentId && (parentId || sideArea(x) === areaId))
      .sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name)).map(x => x.id);
    let i = sibs.indexOf(targetId); if (i < 0) i = sibs.length; else if (after) i++;
    sibs.splice(i, 0, pid);
    p.parentId = parentId; p.areaId = areaId;
    sibs.forEach((id, k) => { const x = S.projects[id]; if (x.order !== k || id === pid) { x.order = k; saveProject(x); } });
    // after the drag has ended: re-rendering the sidebar mid-drop would detach the drag source (no dragend)
    setTimeout(() => { renderSide(); scheduleRender(); }, 0);
    return true;
  }
  W.sideReorder = sideReorder;
  /* Nesting needs a short hover (Things; it was js/projects/sidebar-nest-hover.js): over the middle of a row the drop
     reorders by the nearer half, with a "hold to nest" hint, until the pointer has rested there NEST_MS; then (or at once
     with Alt) the row is offered for nesting, which js/projects/project-pages.js shows and does on drop. */
  const NEST_MS = 600; let hov = null, since = 0, timer = 0;
  /** Where a sidebar drag over el lands: "before" / "after" (top / bottom 30 %), "in" (the middle after the rest, or
   *  anywhere with Alt) or "wait-before" / "wait-after" (the middle before it: the nearer half). */
  const sideZone = (el, e) => {
    const r = el.getBoundingClientRect(), y = e.clientY - r.top; if (e.altKey) return "in";
    return y < r.height * 0.3 ? "before" : y > r.height * 0.7 ? "after" : Date.now() - since >= NEST_MS ? "in" : y < r.height / 2 ? "wait-before" : "wait-after";
  };
  dragDrop({ // the row may have been re-rendered (detached) between mousedown and dragstart
    src: ".pnav[data-proj-drag]", over: ["w6u-sd-before", "w6u-sd-after", "w6u-sd-in", "w7u-sd-wait", "pj-over"], cap: true, stop: true,
    start: el => (el.closest("#side") || !el.isConnected ? el.dataset.projDrag : null),
    dst: (t, k) => { let el = t.closest("#side [data-proj-drag]"); if (el && el.dataset.projDrag === k) el = null; if (el !== hov) { hov = el; since = Date.now(); clearTimeout(timer); } return el; },
    ok: (k, el, e) => sideZone(el, e) !== "in" || (el.classList.add("w6u-sd-in"), false), // "in": not taken here, outlined and nested by project-pages.js
    mark: (el, e) => {
      const z = sideZone(el, e); try { e.dataTransfer.dropEffect = "move"; } catch (err) { /* the drag data is read-only here */ }
      if (z[0] === "w") { el.classList.add("w7u-sd-wait"); clearTimeout(timer); timer = setTimeout(() => { if (hov === el && el.classList.contains("w7u-sd-wait")) { el.classList.remove("w6u-sd-before", "w6u-sd-after", "w7u-sd-wait"); el.classList.add("w6u-sd-in"); } }, NEST_MS + 20); }
      return /before$/.test(z) ? "w6u-sd-before" : "w6u-sd-after";
    },
    drop: (id, el, e) => sideReorder(id, el.dataset.projDrag, /after$/.test(sideZone(el, e))),
    end: () => { hov = null; clearTimeout(timer); }
  });

  /* 7b. Areas reorder by drag too (Things #66, round 10): an area header is draggable; dropping it on the top or bottom half
     of another area header puts it before or after that area (the order of settings.areas, which the sidebar follows). */
  /** Move area id before or after area targetId in settings.areas; saves and re-renders the sidebar. → whether it moved */
  function areaReorder(id, targetId, after) {
    const list = (S.settings.areas || []).slice(); const a = list.find(x => x && x.id === id); if (!a || id === targetId || !list.some(x => x && x.id === targetId)) return false;
    const rest = list.filter(x => x !== a); let i = rest.findIndex(x => x && x.id === targetId); if (after) i++;
    rest.splice(i, 0, a); setSetting("areas", rest);
    setTimeout(() => { renderSide(); scheduleRender(); }, 0);
    return true;
  }
  W.areaReorder = areaReorder;
  const AH = '#side .area-name[data-area-drop]:not([data-area-drop=""])'; // an area header that can be dragged
  /** Make every area header in the sidebar draggable (once), with a hint. */
  const markAreas = () => $all(AH).forEach(el => { if (!el.draggable) { el.draggable = true; el.title = LX("r10v.areaDrag", "Drag to reorder areas"); } });
  SIDE_AFTER.push(() => { try { markAreas(); } catch (e) { /* an extra on the page: it works without */ } });
  AFTER.push(() => { try { markAreas(); } catch (e) { /* an extra on the page: it works without */ } });
  const half = (el, e) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
  dragDrop({
    src: AH, dst: AH,
    over: ["w6u-sd-before", "w6u-sd-after"], cap: true, stop: true, pre: "area:",
    start: (el, e) => (e.target === el ? el.dataset.areaDrop : null), ok: (k, el) => el.dataset.areaDrop !== k,
    mark: (el, e) => (half(el, e) ? "w6u-sd-after" : "w6u-sd-before"), drop: (id, el, e) => areaReorder(id, el.dataset.areaDrop, half(el, e))
  });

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
    const lead = full.split(/,\s|\s[—–-]\s|[;:(]|\s(?:e\.g\.|z\. B\.|p\. ex\.|p\. ej\.)/)[0].replace(/(?<![\s.…])[\s.…]+$/, "") + "…";
    const short = lead.length < full.length && c.measureText(lead).width <= room ? lead : IT("qaShort", "Add a task…");
    q.dataset.w6uPh = full; q.dataset.w6uShort = short; q.placeholder = short; q.title = full;
  }
  W.fitPlaceholder = fitPlaceholder;
  AFTER.push(() => { try { fitPlaceholder(); } catch (e) { /* an extra on the page: it works without */ } });
  window.addEventListener("resize", () => { try { fitPlaceholder(); } catch (e) { /* an extra on the page: it works without */ } });
  // Hint text for the "nest" drop zone
  AFTER.push(() => { $all("#side [data-proj-drag]:not([data-w6u-hint])").forEach(el => el.setAttribute("data-w6u-hint", IT("sideNest", "Make sub-project"))); });
  SIDE_AFTER.push(() => { try { $all("#side [data-proj-drag]").forEach(el => el.setAttribute("data-w6u-hint", IT("sideNest", "Make sub-project"))); } catch (e) { /* an extra on the page: it works without */ } });

  addStyle(`
  #side .pnav.w6u-sd-before{box-shadow:inset 0 2px 0 var(--accent)} #side .pnav.w6u-sd-after{box-shadow:inset 0 -2px 0 var(--accent)}
  #side .pnav.w6u-sd-in{outline:2px dashed var(--accent);outline-offset:-2px;border-radius:8px;position:relative}
  #side .pnav.w6u-sd-in::after{content:attr(data-w6u-hint);position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:10.5px;color:var(--accent);background:var(--surface);padding:0 4px;border-radius:4px;pointer-events:none}
  @media (max-width:520px){#qaForm .qa-cap{order:10}#qaForm .qa-cap .qa-dest{max-width:180px}#qaForm .qa-cap .qa-sec{max-width:140px}#qaForm #qa{min-width:0;flex:1 1 160px}}
  `);
})();
