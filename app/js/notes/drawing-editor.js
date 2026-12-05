/* The drawing editor (prefix dxe): "Edit drawing" on a ```drawing block opens a modal canvas with pen, rectangle, ellipse, arrow,
 * text, eraser, six colours, undo and clear; Save drawing writes the block back (AFE.replaceBlock), checked by DXE.drawing.parse.
 * Loads lazily (lazy, loaded by js/notes/docs-embeds.js lzJS("notes/drawing-editor")), not at start-up: on the first "Edit
 * drawing" (the block's button or the Drawing slash item). js/notes/docs-embeds.js keeps the ```drawing block, its parse / svg
 * (DXE._draw helpers) and DXE.drawing.open, which loads this file and then calls DXE._drawEd.open(blockEl).
 * Exposes: DXE._drawEd = {open}; DXE.saved counts saves (tests). ACT handlers: dxe-tool, dxe-col, dxe-undo, dxe-clear, dxe-save.
 * Tests: test/docs-embeds.smoke.js (DXE-04).
 */
"use strict";
(function () {
  if (!globalThis.document || !DXE._draw) return;
  const W = DXE;
  const { IT, esc, $1, $all } = DX;
  const { COLORS, num, col, drawParse, itemSvg, drawSvg, drawMd } = W._draw;
  const DS = { d: null, tool: "pen", c: COLORS[0], undo: [], el: null, st: null, cur: null };
  /** Open the drawing editor for a ```drawing block: tools, colours, undo, and Save writes the block back. */
  function openEditor(blockEl) {
    const ed = blockEl.closest(".afe-ed"); DS.st = ed ? AFE.state(ed) : null; DS.el = blockEl; DS.d = drawParse(blockEl.dataset.md || ""); DS.undo = []; DS.tool = "pen";
    openModal(`<div class="dxe-de"><h2>${esc(IT("em.editDrawing", "Edit drawing"))}</h2><div class="dxe-tools" role="toolbar">${[["pen", "✎", IT("em.tPen", "Pen")], ["rect", "▭", IT("em.tRect", "Rectangle")], ["ellipse", "◯", IT("em.tEllipse", "Ellipse")], ["arrow", "➝", IT("em.tArrow", "Arrow")], ["text", "T", IT("em.tText", "Text")], ["erase", "⌫", IT("em.tErase", "Eraser")]].map(([t, i, l]) => `<button type="button" class="btn sm dxe-tool ${t === "pen" ? "on" : ""}" data-act="dxe-tool" data-v="${t}" title="${esc(l)}" aria-label="${esc(l)}">${i}</button>`).join("")}<span class="dxe-sep"></span>${COLORS.map((c, i) => `<button type="button" class="dxe-col ${i ? "" : "on"}" data-act="dxe-col" data-v="${c}" style="background:${c}" aria-label="${esc(IT("em.colour", "Colour {n}", { n: i + 1 }))}"></button>`).join("")}<span class="dxe-sep"></span><button type="button" class="btn sm" data-act="dxe-undo">${esc(IT("em.undo", "Undo"))}</button><button type="button" class="btn sm" data-act="dxe-clear">${esc(IT("em.clear", "Clear"))}</button></div><input class="ctl dxe-text" id="dxe-text" placeholder="${esc(IT("em.textPh", "Text to place (then click the drawing)"))}" hidden><div class="dxe-stage">${drawSvg(DS.d)}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("em.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="dxe-save">${esc(IT("em.save", "Save drawing"))}</button></div></div>`);
    const m = $1("#modalWrap .modal"); if (m) m.classList.add("dxe-modal");
    bindStage();
  }
  function redraw() { const stage = $1("#modalWrap .dxe-stage"); if (stage) { stage.innerHTML = drawSvg(DS.d); bindStage(); } }
  /** The drawing-space point of a pointer event on the drawing stage (clamped a little past the edges). */
  function pt(svg, e) { const r = svg.getBoundingClientRect(); return [num((e.clientX - r.left) / r.width * DS.d.w, -50, DS.d.w + 50), num((e.clientY - r.top) / r.height * DS.d.h, -50, DS.d.h + 50)]; }
  /** The drawing stage's pointer handling: draw with the current tool (pen, arrow, box, ellipse, text) or erase. */
  function bindStage() {
    const svg = $1("#modalWrap .dxe-stage svg"); if (!svg) return;
    svg.addEventListener("pointerdown", e => {
      e.preventDefault(); const p = pt(svg, e);
      if (DS.tool === "erase") { const k = e.target.dataset && e.target.dataset.k; if (k != null) { DS.undo.push(JSON.stringify(DS.d.items)); DS.d.items.splice(+k, 1); redraw(); } return; }
      if (DS.tool === "text") { const s = ($1("#dxe-text") || {}).value || ""; if (!s.trim()) { toast(IT("em.textFirst", "Type the text above first.")); return; } DS.undo.push(JSON.stringify(DS.d.items)); DS.d.items.push({ t: "text", c: DS.c, x: p[0], y: p[1], s: s.trim().slice(0, 200), fs: 18 }); redraw(); return; }
      DS.undo.push(JSON.stringify(DS.d.items));
      DS.cur = DS.tool === "pen" ? { t: "path", c: DS.c, sw: 2.5, d: [p] } : DS.tool === "arrow" ? { t: "arrow", c: DS.c, sw: 2, x1: p[0], y1: p[1], x2: p[0], y2: p[1] } : { t: DS.tool, c: DS.c, sw: 2, x: p[0], y: p[1], w: 0, h: 0, ox: p[0], oy: p[1] };
      DS.d.items.push(DS.cur); svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointermove", e => {
      if (!DS.cur) return; const p = pt(svg, e); const c = DS.cur;
      if (c.t === "path") { const l = c.d[c.d.length - 1]; if (Math.hypot(l[0] - p[0], l[1] - p[1]) > 1.5) c.d.push(p); }
      else if (c.t === "arrow") { c.x2 = p[0]; c.y2 = p[1]; }
      else { c.x = Math.min(c.ox, p[0]); c.y = Math.min(c.oy, p[1]); c.w = Math.abs(p[0] - c.ox); c.h = Math.abs(p[1] - c.oy); }
      const k = DS.d.items.length - 1; const old = svg.querySelector(`[data-k="${k}"]`); const t = document.createElementNS("http://www.w3.org/2000/svg", "g"); t.innerHTML = itemSvg(c, k); const nw = t.firstChild; if (old && nw) old.replaceWith(nw); else if (nw) svg.appendChild(nw);
    });
    const end = () => { if (!DS.cur) return; const c = DS.cur; delete c.ox; delete c.oy; DS.cur = null; if ((c.t === "rect" || c.t === "ellipse") && (c.w < 3 || c.h < 3)) DS.d.items.pop(); redraw(); };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
  }
  ACT["dxe-tool"] = (el, e, c) => { DS.tool = c.v; $all("#modalWrap .dxe-tool").forEach(b => b.classList.toggle("on", b.dataset.v === c.v)); const t = $1("#dxe-text"); if (t) { t.hidden = c.v !== "text"; if (!t.hidden) t.focus(); } };
  ACT["dxe-col"] = (el, e, c) => { DS.c = col(c.v); $all("#modalWrap .dxe-col").forEach(b => b.classList.toggle("on", b.dataset.v === c.v)); };
  ACT["dxe-undo"] = () => { const u = DS.undo.pop(); if (u) { DS.d.items = JSON.parse(u); redraw(); } };
  ACT["dxe-clear"] = () => { DS.undo.push(JSON.stringify(DS.d.items)); DS.d.items = []; redraw(); };
  ACT["dxe-save"] = () => {
    const md = drawMd(drawParse(JSON.stringify(DS.d)));
    closeModal();
    if (DS.el && DS.el.isConnected && DS.st) { AFE.replaceBlock(DS.st, DS.el, md); W.saved = (W.saved || 0) + 1; }
  };
  W._drawEd = { open: openEditor };

  addStyle(`
  .modal.dxe-modal{max-width:min(900px,96vw);width:96vw}
  .dxe-tools{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:8px}.dxe-tool.on{background:var(--accent-soft);color:var(--accent)}
  .dxe-col{width:22px;height:22px;border-radius:50%;border:2px solid transparent}.dxe-col.on{border-color:var(--fg)}.dxe-sep{width:8px}
  .dxe-stage svg{touch-action:none;cursor:crosshair;width:100%}.dxe-text{margin-bottom:6px}
  `);
})();
