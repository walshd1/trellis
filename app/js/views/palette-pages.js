/* Command palette: ↑ ↓ / Enter reach the Pages group; Quick Open lists pages (window.qoExtraItems; prefix w9u).
 * Loads at start-up (an index.html script).
 * Tests: wave9-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w9u.");
  const $all = $$;

  /* ======================================================================
     2. COMMAND PALETTE PAGES (Enter) AND QUICK OPEN PAGES
     ====================================================================== */
  // js/notes/pages.js adds a "Pages" group to the palette list after js/plane/plane.js renders it; the palette's own ↑ ↓ /
  // Enter only knew its own items. When page hits are listed, keys walk every item in list order and Enter clicks it.
  document.addEventListener("keydown", e => {
    if (!e.target || e.target.id !== "pl-pal-q" || e.isComposing) return;
    if (!["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
    const box = document.getElementById("pl-pal-list"); if (!box || !box.querySelector(".afp-pal")) return;
    const items = $all(".pl-pal-item", box); if (!items.length) return;
    let i = items.findIndex(x => x.classList.contains("on")); if (i < 0) i = 0;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === "Enter") { items[i].click(); return; }
    i = Math.max(0, Math.min(items.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
    items.forEach((x, k) => { x.classList.toggle("on", k === i); x.setAttribute("aria-selected", String(k === i)); });
    if (!items[i].classList.contains("afp-pal") && S.ui.pl) S.ui.pl.palSel = +items[i].dataset.v || 0;
    if (items[i].scrollIntoView) items[i].scrollIntoView({ block: "nearest" });
  }, true);
  // When only pages match, the first page is highlighted so Enter opens it.
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "pl-pal-q") return;
    setTimeout(() => { const box = document.getElementById("pl-pal-list"); if (!box || box.querySelector(".pl-pal-item.on")) return; const f = box.querySelector(".pl-pal-item"); if (f) { f.classList.add("on"); f.setAttribute("aria-selected", "true"); } }, 5);
  });
  window.qoExtraItems = () => {
    const A = window.AFP; if (!A || typeof A.pages !== "function") return [];
    return A.pages().map(p => ({ kind: "page", label: A.titleOf(p), route: "page-" + p.id, hint: IT("qoPage", "Page"), icon: typeof ic === "function" ? ic("afpage") : "" }));
  };
})();
