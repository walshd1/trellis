/* Database calendar view: a real mouse drag moves a chip (pointer-driven, native drag-and-drop fallback; prefix w9u).
 * Loads lazily, with js/projects/database-ui.js, as the Lazy group "database" of js/projects/database.js (not at start-up).
 * database.js keeps this file's AFTER entry and its window click / document pointerdown listeners at start-up and delegates to
 * the handlers set here (AFDB._ev.calAfter, calClick, calDown), so their order is unchanged. Exposes W9U.dropChip.
 * Tests: wave9-ui.smoke.js (W9U-xx).
 */
"use strict";
(() => {
  const W = W9U, EV = AFDB._ev;
  const $all = $$;

  /* ======================================================================
     5. DATABASE CALENDAR CHIPS: REAL MOUSE DRAG (AppFlowy row 80, bug 6)
     ====================================================================== */
  // A native HTML drag of a chip was cancelled right after dragstart under a real mouse in Chromium (the drag never left the
  // chip). Chips now move with pointer events — press, move 5 px, drop on a day — and the drop goes through
  // js/projects/database.js's own drop handler (synthetic drag events), so the chosen date property is written exactly as before.
  // Touch: hold the chip for 0.35 s, then drag. Keyboard and synthetic drag events keep working.
  const CAL_CHIP = '[data-afd-cal] .afd-cchip, .afd-cchip[data-afd-cal]';
  EV.calAfter = () => { $all('#viewBody .afd-cchip[data-afd-cal][draggable="true"]').forEach(c => { c.removeAttribute("draggable"); c.dataset.w9uDrag = "1"; }); };
  let chipSwallow = 0;
  EV.calClick = e => { if (Date.now() < chipSwallow && e.target.closest && e.target.closest(CAL_CHIP)) { e.stopPropagation(); e.preventDefault(); chipSwallow = 0; } }; // the click right after a drag
  const dayAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest("#viewBody [data-afd-day]") : null; };
  /** Move a database calendar chip to day by dispatching the native drag events (dragstart, dragover, drop, dragend) the view already handles. */
  function dropChip(chip, day) {
    const dt = typeof DataTransfer === "function" ? new DataTransfer() : null; const o = { bubbles: true, cancelable: true, dataTransfer: dt };
    chip.dispatchEvent(new DragEvent("dragstart", o)); day.dispatchEvent(new DragEvent("dragover", o)); day.dispatchEvent(new DragEvent("drop", o));
    if (chip.isConnected) chip.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt }));
  }
  W.dropChip = dropChip;
  /** Press on a chip: after 5 px (touch: a 0.35 s hold first) a ghost follows the pointer and the day under it lights up; on
   *  release over another day the chip drops there (dropChip), else the view redraws. */
  EV.calDown = e => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const chip = e.target.closest && e.target.closest('#viewBody .afd-cchip[data-w9u-drag="1"]'); if (!chip) return;
    const sx = e.clientX, sy = e.clientY, touch = e.pointerType === "touch", t0 = Date.now(); let ghost = null, over = null, dead = false;
    const clear = () => { document.querySelectorAll("#viewBody [data-afd-day].pj-over").forEach(x => x.classList.remove("pj-over")); };
    const mv = ev => {
      if (dead) return; const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!ghost) {
        if (Math.abs(dx) + Math.abs(dy) < 5) return;
        if (touch && Date.now() - t0 < 350) { dead = true; return end(); } // a swipe scrolls
        const r = chip.getBoundingClientRect(); ghost = chip.cloneNode(true); ghost.classList.add("w9u-ghost"); ghost.removeAttribute("data-act"); ghost.removeAttribute("data-w9u-drag");
        Object.assign(ghost.style, { width: r.width + "px", left: r.left + "px", top: r.top + "px" }); ghost.dataset.ox = sx - r.left; ghost.dataset.oy = sy - r.top;
        document.body.appendChild(ghost); chip.classList.add("pj-dragging"); S.dragging = true;
      }
      ev.preventDefault();
      const sc = document.getElementById("scroll"); if (sc) { if (ev.clientY > innerHeight - 36) sc.scrollTop += 14; else if (ev.clientY < 60) sc.scrollTop -= 14; }
      ghost.style.left = (ev.clientX - ghost.dataset.ox) + "px"; ghost.style.top = (ev.clientY - ghost.dataset.oy) + "px";
      const d = dayAt(ev.clientX, ev.clientY); if (d !== over) { clear(); over = d; if (d) d.classList.add("pj-over"); }
    };
    const end = () => {
      window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", cancel, true);
      if (ghost) { ghost.remove(); chip.classList.remove("pj-dragging"); S.dragging = false; clear(); }
    };
    const up = ev => { const had = !!ghost; const d = had ? dayAt(ev.clientX, ev.clientY) : null; end(); if (!had) return; chipSwallow = Date.now() + 400; if (d && d.dataset.afdDay !== (chip.closest("[data-afd-day]") || {}).dataset?.afdDay) dropChip(chip, d); else if (typeof renderBody === "function") renderBody(); };
    const cancel = () => { end(); if (typeof scheduleRender === "function") scheduleRender(); };
    window.addEventListener("pointermove", mv, { capture: true, passive: false }); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", cancel, true);
  };

  addStyle(`
  .w9u-ghost{position:fixed;z-index:1200;pointer-events:none;opacity:.9;box-shadow:var(--shadow);transform:rotate(-1.5deg)}
  #viewBody .afd-cchip[data-w9u-drag]{cursor:grab;touch-action:pan-y}
  `);
})();
