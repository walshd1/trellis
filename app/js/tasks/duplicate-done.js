/* A Duplicate button on completed rows (W7D; prefix w7d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w7d-dup. Registers: AFTER.
 * Tests: wave7-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W7D) return;
  const W = W7D;
  const IT = LXP("w7d.");
  const { $qa } = W._h;

  /* ======================================================================
     7. DUPLICATE BUTTON ON DONE ROWS (Mindwtr A21): completed rows (Done / History lists) show a copy button on hover.
     ====================================================================== */
  AFTER.push(() => {
    $qa("#viewBody .row.is-done[data-id]").forEach(r => {
      if (r.querySelector(".w7d-dup")) return; const id = r.dataset.id; const anchor = r.querySelector(".row-acts") || r.lastElementChild;
      const b = `<button type="button" class="icon-btn sm w7d-dup" data-act="w7d-dup" data-id="${esc(id)}" aria-label="${esc(IT("dupRow", "Duplicate as a new task"))}" title="${esc(IT("dupRow", "Duplicate as a new task"))}">${ic("copy")}</button>`;
      if (anchor) anchor.insertAdjacentHTML("beforebegin", b); else r.insertAdjacentHTML("beforeend", b);
    });
  });
  ACT["w7d-dup"] = (el, e) => { if (e && e.stopPropagation) e.stopPropagation(); const c = duplicateTaskAction(el.dataset.id); if (c) W.lastDup = c.id; };

  addStyle(`
  .row .w7d-dup{opacity:0;transition:opacity .12s}.row:hover .w7d-dup,.row .w7d-dup:focus-visible{opacity:1}@media (pointer:coarse){.row .w7d-dup{opacity:.8}}
  `);
})();
