/* Pinned tasks gather in a Pinned group at the top (w5u; W5U: merged test hook).
 * Loads at start-up (an index.html script), main global W5U.
 * Registers: AFTER.
 * Tests: extension-order.smoke.js, globals.smoke.js, wave5-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const $all = $$;
  const W = window.W5U = { sounds: [], pitches: [], dict: null };
  const isRow = el => !!(el && el.classList && el.classList.contains("row") && el.dataset.id);
  const depthOf = el => +(el.dataset.depth || 0);

  /* ======================================================================
     1. PINNED GROUP AT THE TOP (TickTick #39)
     ====================================================================== */
  const NO_PIN = /^(upcoming|calendar|forecast|history|logbook|board|boards|habits|focus-stats|settings|trash|review|daily|progress|activity|summary)/;
  /** Gather pinned open tasks of the rendered list into a Pinned group at the top (not in search or routes that keep their own order). */
  function pinnedGroup() {
    if (S.search || NO_PIN.test(String(S.route || ""))) return;
    const groups = $all("#viewBody .group").filter(g => !g.classList.contains("w5u-pinned") && !g.closest(".w5u-pinned") && g.querySelector(":scope > .list > .row[data-id]"));
    if (groups.length < 2) return; // a single list or group: js/tasks/row-order.js already puts pinned rows first
    const picked = []; const seen = new Set();
    groups.forEach(g => {
      const rows = [...g.querySelector(":scope > .list").children].filter(isRow); if (!rows.length) return;
      const min = Math.min(...rows.map(depthOf));
      rows.forEach((el, i) => {
        if (depthOf(el) !== min) return; const t = S.tasks[el.dataset.id]; if (!t || !VS(t, "pinned") || !isOpen(t)) return;
        const block = [el]; for (let j = i + 1; j < rows.length && depthOf(rows[j]) > min; j++) block.push(rows[j]);
        if (seen.has(t.id)) { block.forEach(x => x.remove()); } else { seen.add(t.id); picked.push(block); }
        const n = g.querySelector(":scope > .group-h .n"); if (n && /^\d+$/.test(n.textContent.trim())) n.textContent = String(Math.max(0, +n.textContent.trim() - 1));
      });
    });
    if (!picked.length) return;
    const pg = document.createElement("div"); pg.className = "group w5u-pinned"; pg.dataset.w5uPinned = "1";
    const nm = esc(IT("pinned", "Pinned"));
    pg.innerHTML = `<div class="group-h">${typeof ICONS !== "undefined" && ICONS.pin ? ic("pin") : ic("star")}${nm}<span class="n">${picked.length}</span></div>${listOpen(nm)}</div>`;
    const list = pg.querySelector(".list"); picked.forEach(b => b.forEach(el => list.appendChild(el)));
    groups[0].parentElement.insertBefore(pg, groups[0]); // js/core/a11y.js renumbers the moved rows (its AFTER entry runs later)
  }
  AFTER.push(() => { try { pinnedGroup(); } catch (e) { console.error(e); } });

  addStyle(`
  .w5u-pinned>.group-h{color:var(--accent)}
  `);
})();
