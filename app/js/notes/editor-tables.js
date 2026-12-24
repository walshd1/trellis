/* Block editor: pop-ups survive a pending save; tables get column widths and row / column drag (prefix w9u; the cell format,
 * window.W9UTable, is in js/notes/editor-core.js). Works through the block editor's registries; the widths live in the
 * table's Markdown (an alignment comment), so they sync with the page.
 * Globals: W9U.table. Lazy (not at start-up): part of the Lazy group "editor" of
 * js/notes/editor-core.js, after js/notes/editor.js. Tests: test/wave9-ui.smoke.js. */
"use strict";
(() => {
  const IT = LXP("w9u.");
  const W = W9U;

  /* ======================================================================
     EDITOR POP-UPS SURVIVE A PENDING SAVE (AppFlowy bug 5)
     ====================================================================== */
  // the TYPING_TARGETS entry (focus inside an editable editor or its pop-ups counts as typing) is in js/notes/editor-core.js:
  // the drawer's rich-text toolbar needs it before this group loads

  /* ======================================================================
     BLOCK-EDITOR TABLES: COLUMN WIDTHS, DRAG ROWS / COLUMNS, SIMPLE BLOCKS IN CELLS (AppFlowy row 16)
     ====================================================================== */
  // the cell format itself (window.W9UTable: meta / cellHTML / cellMd / metaLine) is in js/notes/editor-core.js: previews use it too
  const AFEok = () => typeof AFE === "object" && AFE && typeof AFE.state === "function";
  const edOf = el => { const ed = el && el.closest && el.closest(".afe-ed[contenteditable=true]"); return ed && AFEok() && AFE.state(ed) ? ed : null; };
  const commitEd = ed => { try { if (AFE.commit) AFE.commit(AFE.state(ed)); else ed.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) { console.error(e); } };
  /** The table cell (td / th) that holds the caret in a page editor, or null. */
  const caretCell = () => { const s = getSelection(); if (!s || !s.rangeCount) return null; const n = s.getRangeAt(0).startContainer; const el = n.nodeType === 1 ? n : n.parentElement; const c = el && el.closest && el.closest("td, th"); return c && edOf(c) ? c : null; };
  const putCaret = (node, off) => { const r = document.createRange(); r.setStart(node, off); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  /** A simple block line inside a table cell: bullet, numbered (n), to-do (with its checkbox) or text. @param {"ul"|"ol"|"todo"|"p"} kind @param {number} [n] */
  function newLine(kind, n) { const sp = document.createElement("span"); sp.className = "afe-cl"; sp.dataset.k = kind; if (kind === "ol") sp.dataset.n = n || 1; if (kind === "todo") { const cb = document.createElement("input"); cb.type = "checkbox"; sp.appendChild(cb); } const t = document.createTextNode("\u200b"); sp.appendChild(t); return { sp, t }; }
  // Typing "- ", "* ", "[] ", "- [ ] " or "1. " at the start of a cell line turns the line into a bullet / to-do / numbered item.
  document.addEventListener("input", e => {
    const cell = caretCell(); if (!cell || e.inputType !== "insertText") return;
    const s = getSelection(); const r = s.getRangeAt(0); const t = r.startContainer; if (t.nodeType !== 3 || t.parentElement !== cell) return;
    const prev = t.previousSibling; if (prev && !(prev.nodeName === "BR")) return;
    const head = t.nodeValue.slice(0, r.startOffset).replace(/[\u200b]/g, "").replace(/\u00a0/g, " ");
    const m = /^(?:(- \[ \] |\[\] )|([-*] )|(\d{1,3})\. )$/.exec(head); if (!m) return;
    const kind = m[1] ? "todo" : m[2] ? "ul" : "ol"; const rest = t.nodeValue.slice(r.startOffset);
    const { sp, t: tn } = newLine(kind, m[3]); tn.nodeValue = rest || "\u200b"; t.replaceWith(sp); putCaret(tn, rest ? 0 : 1);
  }, true);
  /** Tab / Shift+Tab in a page table cell (FULL-APPFLOWY round-11 N1, test/g-notes.smoke.js GN-07): move the caret to the end of
   *  the next / previous cell; Tab in the last cell adds an empty row and goes to its first cell (AppFlowy). Capture phase, before
   *  the editor's own Tab (which indents blocks). */
  document.addEventListener("keydown", e => {
    if (e.key !== "Tab" || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const cell = caretCell(); if (!cell) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const ed = edOf(cell); const table = cell.closest("table"); const all = [...table.querySelectorAll("th, td")]; let nx = all[all.indexOf(cell) + (e.shiftKey ? -1 : 1)];
    if (!nx && !e.shiftKey) {
      const last = table.rows[table.rows.length - 1]; const tr = document.createElement("tr");
      [...last.cells].forEach(() => { const td = document.createElement("td"); td.appendChild(document.createElement("br")); tr.appendChild(td); });
      (table.tBodies[0] || table).appendChild(tr); nx = tr.cells[0]; commitEd(ed); // (the commit saves; it does not redraw the editor)
    }
    if (!nx) return;
    const r = document.createRange(); r.selectNodeContents(nx); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, true);
  document.addEventListener("keydown", e => {
    if (e.isComposing) return;
    const cell = (e.key === "Enter" || (e.altKey && e.shiftKey && /^Arrow/.test(e.key))) ? caretCell() : null; if (!cell) return;
    const ed = edOf(cell); const table = cell.closest("table");
    // Alt+Shift+↑/↓ moves the row, Alt+Shift+←/→ the column (instead of the whole table).
    if (e.altKey && e.shiftKey) {
      e.preventDefault(); e.stopImmediatePropagation(); const row = cell.parentElement; const ci = [...row.cells].indexOf(cell);
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { const rows = [...table.rows]; const i = rows.indexOf(row); const j = i + (e.key === "ArrowUp" ? -1 : 1); if (moveRow(table, i, j)) { putCaret(row.cells[ci], 0); commitEd(ed); } }
      else { const rtl = getComputedStyle(table).direction === "rtl"; const d = (e.key === "ArrowLeft") !== rtl ? -1 : 1; if (moveCol(table, ci, ci + d)) { putCaret(row.cells[ci + d], 0); commitEd(ed); } }
      return;
    }
    // Enter at the end of a bullet / to-do / numbered line in a cell continues the list; on an empty item it ends the list.
    const s = getSelection(); const n = s.getRangeAt(0).startContainer; const sp = (n.nodeType === 1 ? n : n.parentElement).closest(".afe-cl"); if (!sp || !cell.contains(sp)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const txt = sp.textContent.replace(/\u200b/g, "").trim();
    if (!txt) { const t = document.createTextNode("\u200b"); sp.replaceWith(t); putCaret(t, 1); commitEd(ed); return; }
    const { sp: nsp, t } = newLine(sp.dataset.k, (+sp.dataset.n || 0) + 1); const br = document.createElement("br"); sp.after(br, nsp); putCaret(t, 1); commitEd(ed);
  }, true);
  /** Move body row i of a table to position j (the header row stays). @returns {boolean} whether it moved */
  function moveRow(table, i, j) {
    const rows = [...table.rows]; const a = rows[i], b = rows[j]; if (!a || !b || i === j) return false;
    if (a.parentElement.tagName === "THEAD" || b.parentElement.tagName === "THEAD") return false; // the header row stays on top
    const w = [...(rows[0] || a).cells].map(c => c.style.width); if (j < i) b.before(a); else b.after(a); keepWidths(table, w); return true;
  }
  /** Move column i of a table to position j (its cells in every row, and its alignment). @returns {boolean} whether it moved */
  function moveCol(table, i, j) {
    const rows = [...table.rows]; if (!rows.length || i === j || j < 0 || j >= rows[0].cells.length) return false;
    rows.forEach(r => { const c = r.cells[i], d = r.cells[j]; if (!c || !d) return; if (j < i) d.before(c); else d.after(c); });
    const al = (table.dataset.align || "").split(","); if (table.dataset.align) { while (al.length <= Math.max(i, j)) al.push(""); const [x] = al.splice(i, 1); al.splice(j, 0, x); table.dataset.align = al.join(","); }
    return true;
  }
  /** Widths live on the first row's cells; after a row moves to the top, put them back on the new first row. */
  function keepWidths(table, w) { const rows = [...table.rows]; rows.forEach((r, k) => [...r.cells].forEach((c, ci) => { const v = k === 0 ? w[ci] || "" : ""; if (k === 0 || c.style.width) { c.style.width = v; c.style.minWidth = v; } })); }
  /* Header column, numbered column, cell colour, sort by a column (docs/benchmarks/GAPS-INDUSTRY.md row D9).
     Header column and numbered column are options of the table, kept in its extras line ("opts=hcol,num") and drawn by
     the style rules below; a cell's colour is a comment at the start of the cell's text ("<!-- bg:yellow -->"), both
     read and written by js/notes/editor-core.js. Sorting reorders the rows once; the header row stays on top. */
  /** The options switched on for a table (from its data-opts). */
  const optsOf = t => (t.dataset.opts || "").match(/[a-z]+/g) || [];
  /** Switch a table option ("hcol": the first column is a header; "num": the rows are numbered) on or off. @returns {boolean} whether it is on now */
  function toggleOpt(table, o) { const a = optsOf(table), on = !a.includes(o), n = on ? a.concat(o) : a.filter(x => x !== o); if (n.length) table.dataset.opts = n.join(" "); else delete table.dataset.opts; return on; }
  /** The order that sorts cell texts: by value when every filled cell is a number, otherwise as text in the user's language
   *  (digits compared as numbers); empty cells last; equal cells keep their order. @param {string[]} texts @param {boolean} [desc] @returns {number[]} indices */
  function sortOrder(texts, desc) {
    const v = texts.map(t => String(t ?? "").trim()), num = s => (/^[-+]?(\d{1,3}([ ,\u00a0]\d{3})+|\d+)(\.\d+)?%?$/.test(s) ? parseFloat(s.replace(/[ ,\u00a0%]/g, "")) : NaN);
    const allNum = v.every(s => !s || !isNaN(num(s))), col = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    return v.map((s, i) => i).sort((a, b) => (!v[a] || !v[b] ? (v[a] ? -1 : v[b] ? 1 : 0) : (allNum ? num(v[a]) - num(v[b]) : col.compare(v[a], v[b])) * (desc ? -1 : 1)) || a - b);
  }
  /** Sort a table's body rows by column ci: ascending, or descending when they already are ascending. @returns {boolean} whether there was anything to sort */
  function sortBy(table, ci) {
    const tb = table.tBodies[0]; if (!tb || tb.rows.length < 2) return false;
    const rows = [...tb.rows], texts = rows.map(r => (r.cells[ci] ? r.cells[ci].textContent : ""));
    let ord = sortOrder(texts); if (ord.every((x, i) => x === i)) ord = sortOrder(texts, true);
    const w = [...table.rows[0].cells].map(c => c.style.width); ord.forEach(i => tb.appendChild(rows[i])); keepWidths(table, w); return true;
  }
  /** Give a cell a background colour (one of AFE's colour names), or none. */
  function cellColor(cell, c) { [...cell.classList].forEach(x => { if (/^afe-bg-/.test(x)) cell.classList.remove(x); }); if (c) cell.classList.add("afe-bg-" + c); if (!cell.className) cell.removeAttribute("class"); }
  const CELL_COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"];
  AFE.tableTools.push(
    { v: "hcol", label: "H▸", title: () => IT("t.hcol", "Header column on/off"), run: (st, cell, table) => { toggleOpt(table, "hcol"); } },
    { v: "num", label: "#", title: () => IT("t.num", "Numbered rows on/off"), run: (st, cell, table) => { toggleOpt(table, "num"); } },
    { v: "sort", label: "A↓", title: () => IT("t.sort", "Sort the rows by this column"), run: (st, cell, table, ci) => { if (!sortBy(table, ci)) return false; putCaret(cell, 0); } }, // a moved row loses the caret: put it back, so the toolbar stays
    { v: "bg", label: "🎨", title: () => IT("t.bg", "Cell colour"), run: st => { st.tbar.classList.toggle("w9u-pal-on"); return false; } },
    { v: "bg-none", label: "∅", cls: "w9u-sw", title: () => LX("afe.color.default", "Default"), run: (st, cell) => { cellColor(cell, ""); } },
    ...CELL_COLORS.map(c => ({ v: "bg-" + c, label: " ", cls: "w9u-sw afe-bg-" + c, title: () => LX("afe.color." + c, c), run: (st, cell) => { cellColor(cell, c); } })));
  W.table = { moveRow, moveCol, toggleOpt, sortOrder, sortBy, cellColor };
  // Column resize: drag the right edge of any cell (6 px band). Row / column grips appear on hover: drag to reorder.
  const EDGE = 6;
  /** The cell whose right edge (left in right-to-left text) the pointer is on, for resizing its column, or null. */
  const edgeCell = e => { const c = e.target.closest && e.target.closest("td, th"); if (!c || !edOf(c)) return null; const r = c.getBoundingClientRect(); const rtl = getComputedStyle(c).direction === "rtl"; return (rtl ? e.clientX - r.left : r.right - e.clientX) <= EDGE ? c : null; };
  let grips = null, gripFor = null;
  /** Show the row and column drag grips for a cell's row and column (created once per table wrapper). */
  function showGrips(cell) {
    const wrap = cell.closest(".afe-wrap"); if (!wrap) return; const table = cell.closest("table");
    if (!grips || grips.wrap !== wrap) { if (grips) { grips.row.remove(); grips.col.remove(); } const mk = (cls, label) => { const b = document.createElement("button"); b.type = "button"; b.className = "afe-ui w9u-tgrip " + cls; b.tabIndex = -1; b.textContent = cls === "w9u-tgrip-r" ? "⋮⋮" : "⋯"; b.title = label; b.setAttribute("aria-label", label); wrap.appendChild(b); return b; }; grips = { wrap, row: mk("w9u-tgrip-r", IT("tRowDrag", "Drag to move the row (Alt+Shift+↑/↓)")), col: mk("w9u-tgrip-c", IT("tColDrag", "Drag to move the column (Alt+Shift+←/→)")) }; }
    gripFor = cell; const w = wrap.getBoundingClientRect(), rr = cell.parentElement.getBoundingClientRect(), cr = cell.getBoundingClientRect(), tr = table.getBoundingClientRect();
    Object.assign(grips.row.style, { top: (rr.top - w.top + rr.height / 2 - 10) + "px", left: Math.max(0, tr.left - w.left - 18) + "px" }); grips.row.hidden = cell.parentElement.parentElement.tagName === "THEAD";
    Object.assign(grips.col.style, { top: Math.max(0, tr.top - w.top - 14) + "px", left: (cr.left - w.left + cr.width / 2 - 10) + "px" }); grips.col.hidden = false;
  }
  document.addEventListener("mousemove", e => {
    if (drag) return; const c = e.target.closest && e.target.closest(".afe-ed[contenteditable=true] td, .afe-ed[contenteditable=true] th");
    if (c && edOf(c)) { const t = c.closest("table"); t.classList.toggle("w9u-colres", !!edgeCell(e)); showGrips(c); }
    else if (grips && !(e.target.closest && e.target.closest(".w9u-tgrip")) && !(e.target.closest && e.target.closest(".afe-ed table"))) { grips.row.hidden = true; grips.col.hidden = true; }
  }, true);
  let drag = null;
  document.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const grip = e.target.closest && e.target.closest(".w9u-tgrip");
    const cell = grip ? gripFor : edgeCell(e); if (!cell || !cell.isConnected) return; const ed = edOf(cell); if (!ed) return;
    e.preventDefault(); e.stopPropagation(); const table = cell.closest("table"); const row = cell.parentElement; const ci = [...row.cells].indexOf(cell);
    if (!grip) { // resize
      const first = table.rows[0].cells[ci]; const w0 = cell.getBoundingClientRect().width; const x0 = e.clientX; const rtl = getComputedStyle(table).direction === "rtl";
      drag = { kind: "res" }; table.classList.add("w9u-resizing");
      const mv = ev => { const w = Math.max(48, Math.min(1200, Math.round(w0 + (rtl ? x0 - ev.clientX : ev.clientX - x0)))); first.style.width = w + "px"; first.style.minWidth = w + "px"; };
      const up = () => { window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); table.classList.remove("w9u-resizing"); drag = null; commitEd(ed); };
      window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true); return;
    }
    const isRow = grip.classList.contains("w9u-tgrip-r"); const line = document.createElement("div"); line.className = "afe-ui w9u-tdrop" + (isRow ? "" : " w9u-tdrop-c"); grips.wrap.appendChild(line);
    drag = { kind: isRow ? "row" : "col" }; let target = -1, moved = false; const x0 = e.clientX, y0 = e.clientY;
    const mv = ev => {
      if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return; moved = true;
      const w = grips.wrap.getBoundingClientRect(), tr = table.getBoundingClientRect();
      if (isRow) { const rows = [...table.rows]; let k = rows.findIndex(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; }); if (k < 0) k = rows.length; if (table.tHead && !table.classList.contains("afe-nohead")) k = Math.max(1, k); target = k; const ref = rows[Math.min(k, rows.length - 1)].getBoundingClientRect(); const y = k >= rows.length ? ref.bottom : ref.top; Object.assign(line.style, { top: (y - w.top - 1) + "px", left: (tr.left - w.left) + "px", width: tr.width + "px", height: "2px" }); }
      else { const cells = [...table.rows[0].cells]; let k = cells.findIndex(c => { const b = c.getBoundingClientRect(); return ev.clientX < b.left + b.width / 2; }); if (k < 0) k = cells.length; target = k; const ref = cells[Math.min(k, cells.length - 1)].getBoundingClientRect(); const x = k >= cells.length ? ref.right : ref.left; Object.assign(line.style, { left: (x - w.left - 1) + "px", top: (tr.top - w.top) + "px", height: tr.height + "px", width: "2px" }); }
    };
    const up = () => {
      window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); line.remove(); drag = null; if (!moved || target < 0) return;
      if (isRow) { const rows = [...table.rows]; const i = rows.indexOf(row); const j = target > i ? target - 1 : target; if (j !== i && moveRow(table, i, j)) commitEd(ed); }
      else { const j = target > ci ? target - 1 : target; if (j !== ci && moveCol(table, ci, j)) commitEd(ed); }
    };
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true);
  }, true);

  addStyle(`.ux-table[data-opts~="hcol"] td:first-child{font-weight:600;background:var(--surface2,var(--surface))}
  .ux-table[data-opts~="num"]{counter-reset:w9u-row}.ux-table[data-opts~="num"] tbody tr{counter-increment:w9u-row}
  .ux-table[data-opts~="num"] tbody td:first-child::before{content:counter(w9u-row) ". ";color:var(--muted);font-variant-numeric:tabular-nums}
  .afe-tbar:not(.w9u-pal-on) .w9u-sw{display:none}.afe-tb.w9u-sw{min-inline-size:24px;border:1px solid var(--line)}
  `);
  addStyle(`
  /* 4. Phone layout (AppFlowy bug 7): no block-handle gutter at <= 520 px; the + / grip handle sits at the right edge. */
  /* 6. Table extras */
  .afe-ed table.w9u-colres td,.afe-ed table.w9u-colres th,table.w9u-resizing,table.w9u-resizing *{cursor:col-resize}
  .w9u-tgrip{position:absolute;z-index:3;width:20px;height:20px;padding:0;border:1px solid var(--line);border-radius:5px;background:var(--surface);color:var(--muted);font-size:11px;line-height:1;cursor:grab;opacity:.85}
  .w9u-tgrip:hover{color:var(--fg);opacity:1} .w9u-tgrip[hidden]{display:none}
  .w9u-tdrop{position:absolute;background:var(--accent);z-index:4;pointer-events:none}
  @media (pointer:coarse){.w9u-tgrip{display:none}}
  @media (max-width:520px){
    .afe-ed.ux-rich,.afe-mounted .afe-ed{padding-left:2px}
    .afe-wrap .afe-hb{left:auto!important;right:0;background:var(--surface);border-radius:6px;box-shadow:var(--shadow)}
  }
  `);
})();
