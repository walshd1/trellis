/* Docs: More → Export as PNG, the page drawn on a canvas at 2× (prefix dxr). The drawing, js/notes/docs-png-render.js, loads on
 * the first export (start-up weight); DXR.exportPng(pid) → Promise loads it, then runs it.
 * Registers: ACT dxr-png, AFP.moreItems (its menu entry). Loads at start-up.
 * Tests: test/r2-affine.smoke.js, test/r3-affine.smoke.js, test/extension-order.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const { IT } = DX;
  const W = DocsViews;

  /* ---------- export as PNG ---------- */
  AFP.moreItems.push((p, b) => b("dxr-png", "edgExport", IT("png.menu", "Export as PNG")));
  ACT["dxr-png"] = (el, e, c) => { closeModal(); W.exportPng(c.v); };
  W.exportPng = pid => lzJS("notes/docs-png-render").then(() => W.exportPng(pid));
})();
const DXR = DocsR2;
