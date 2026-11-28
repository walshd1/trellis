/* Block editor: pop-ups survive a pending save; tables get column widths, row / column drag and simple blocks in cells
 * (window.W9UTable; prefix w9u). Works through js/notes/editor.js's registries; the widths live in the table's Markdown
 * (an alignment comment), so they sync with the page.
 * Globals: W9UTable. Registers: TYPING_TARGETS. Loads at start-up. Tests: test/wave9-ui.smoke.js. */
"use strict";
(() => {
  const IT = LXP("w9u.");
  const W = W9U;

  /* ======================================================================
     3. EDITOR POP-UPS SURVIVE A PENDING SAVE (AppFlowy bug 5)
     ====================================================================== */
  // Clicking a non-text control inside the block editor (the callout icon, a table grip, a pop-up button) moves focus off the
  // contenteditable, so a save landing right after the last keystroke re-rendered the drawer / page and closed the pop-up.
  // Focus anywhere inside an editable editor (or one of its open pop-ups) now counts as typing.
  TYPING_TARGETS.push(el => {
    try { const ae = document.activeElement; if (!ae || !el || !el.contains(ae) || ae === el) return false; const w = ae.closest(".afe-wrap, .ux-rt-wrap"); if (w && !w.classList.contains("afe-ro") && w.querySelector('[contenteditable="true"]')) return true; if (ae.closest(".afe-pop")) return true; } catch (e) {}
    return false;
  });

  /* ======================================================================
     6. BLOCK-EDITOR TABLES: COLUMN WIDTHS, DRAG ROWS / COLUMNS, SIMPLE BLOCKS IN CELLS (AppFlowy row 16)
     ====================================================================== */
  // Storage (plain Markdown; also listed in js/notes/editor.js STORAGE FORMAT):
  //   <!-- trellis:table widths=160,0,90 -->     line right before a pipe table: column widths in px (0 = automatic).
  //                                              Other Markdown tools hide the comment and show an ordinary table.
  //   | - [ ] buy paint<br>- [x] tape |          cell lines are separated by <br>; a line starting "- " is a bullet,
  //                                              "- [ ] " / "- [x] " a to-do, "1. " a numbered item (GFM keeps <br> in cells).
  // js/notes/editor.js calls window.W9UTable (meta / cellHTML / cellMd / metaLine) while parsing and saving.
  const CL_RE = [["todo", /^[-*+] \[( |x|X)\] (.*)$/], ["ul", /^[-*+] (.*)$/], ["ol", /^(\d{1,4})[.)] (.*)$/]];
  const T9 = window.W9UTable = {
    meta(str) { const m = /\bwidths=([\d,\s]+)/.exec(String(str || "")); const widths = m ? m[1].split(",").map(x => Math.max(0, Math.min(2000, parseInt(x, 10) || 0))) : []; return widths.some(w => w > 0) ? { widths } : null; },
    metaLine(table) {
      const r = table && table.rows && table.rows[0]; if (!r) return "";
      const w = [...r.cells].map(c => Math.round(parseFloat(c.style.width) || 0)); return w.some(x => x > 0) ? `<!-- trellis:table widths=${w.join(",")} -->` : "";
    },
    cellHTML(c, mode, inl) {
      const lines = String(c || "").split(/<br\s*\/?>/i); const kindOf = ln => { for (const [k, re] of CL_RE) { const m = re.exec(ln); if (m) return [k, m]; } return null; };
      if (lines.length === 1 && !kindOf(lines[0])) return inl(c, mode);
      // wave 12 (AppFlowy row 16): a code block inside a cell — cell lines from "```lang" to "```"
      const out = [];
      for (let i = 0; i < lines.length; i++) {
        const f = /^```([\w+#.-]{0,30})\s*$/.exec(lines[i]);
        if (f) { let j = i + 1; while (j < lines.length && !/^```\s*$/.test(lines[j])) j++; out.push(`<pre class="afe-cl-code" data-k="code"${f[1] ? ` data-lang="${esc(f[1])}"` : ""} spellcheck="false"><code>${esc(lines.slice(i + 1, j).join("\n")) || (mode === "edit" ? "<br>" : "")}</code></pre>`); i = j; continue; }
        out.push(null, lines[i]);
      }
      if (out.some(x => x && x.startsWith && x.startsWith("<pre"))) {
        let h = ""; let prevBlock = true; const plain = [];
        for (let i = 0; i < out.length; i++) { if (out[i] === null) { plain.push(out[++i]); continue; } if (plain.length) { h += (prevBlock ? "" : "<br>") + T9.cellHTML(plain.join("<br>"), mode, inl); plain.length = 0; } h += out[i]; prevBlock = true; }
        if (plain.length) h += T9.cellHTML(plain.join("<br>"), mode, inl);
        return h;
      }
      return lines.map(ln => {
        const k = kindOf(ln); if (!k) return inl(ln, mode);
        const [kind, m] = k; const body = inl(kind === "todo" || kind === "ol" ? m[2] : m[1], mode);
        if (kind === "todo") return `<span class="afe-cl" data-k="todo"><input type="checkbox"${/x/i.test(m[1]) ? " checked" : ""}${mode === "edit" ? "" : " disabled"}>${body}</span>`;
        return `<span class="afe-cl" data-k="${kind}"${kind === "ol" ? ` data-n="${+m[1]}"` : ""}>${body}</span>`;
      }).join("<br>");
    },
    cellMd(cell, inlOf) {
      const lines = []; let run = [], afterBlock = false;
      const md = nodes => inlOf(nodes).replace(/\s*\n\s*/g, " ").trim();
      const flush = () => { lines.push({ t: md(run) }); run = []; };
      cell.childNodes.forEach(n => {
        if (n.nodeType === 1 && n.classList.contains("afe-ui")) return;
        if (n.nodeType === 1 && n.tagName === "BR") { if (afterBlock && !run.length) afterBlock = false; else flush(); return; }
        if (n.nodeType === 1 && n.tagName === "PRE") { // a code block in the cell (wave 12)
          if (run.length && md(run)) flush(); run = []; afterBlock = true;
          const code = n.innerText.replace(/\u200b/g, "").replace(/\n$/, "");
          lines.push({ k: "code", t: "```" + (n.dataset.lang || ""), code: code.split("\n").map(x => x.replace(/<br\s*\/?>/gi, "")) });
          return;
        }
        const isCl = n.nodeType === 1 && n.classList.contains("afe-cl"), isDiv = n.nodeType === 1 && /^(DIV|P)$/.test(n.tagName);
        if (isCl || isDiv) {
          if (run.length && md(run)) flush(); run = []; afterBlock = true;
          if (isCl) lines.push({ k: n.dataset.k, t: md([...n.childNodes].filter(x => x.nodeName !== "INPUT")), x: !!(n.querySelector("input") || {}).checked }); else lines.push({ t: md([...n.childNodes]) });
          return;
        }
        if (n.nodeType === 3 && !n.nodeValue.replace(/\u200b/g, "") && !run.length) return;
        run.push(n); afterBlock = false;
      });
      if (run.length) flush();
      // drop trailing empty lines
      while (lines.length && !lines[lines.length - 1].t && !lines[lines.length - 1].k) lines.pop();
      if (lines.length <= 1 && !(lines[0] && lines[0].k)) return lines.length ? lines[0].t : "";
      let n = 0; return lines.map(l => { if (l.k !== "ol") n = 0; return l.k === "code" ? [l.t].concat(l.code, ["```"]).join("<br>") : l.k === "todo" ? `- [${l.x ? "x" : " "}] ${l.t}` : l.k === "ul" ? `- ${l.t}` : l.k === "ol" ? `${++n}. ${l.t}` : l.t; }).join("<br>");
    },
  };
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
  W.table = { moveRow, moveCol };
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

  addStyle(`
  /* 4. Phone layout (AppFlowy bug 7): no block-handle gutter at <= 520 px; the + / grip handle sits at the right edge. */
  /* 6. Table extras */
  .afe-ed table.w9u-colres td,.afe-ed table.w9u-colres th,table.w9u-resizing,table.w9u-resizing *{cursor:col-resize}
  .afe-cl[data-k="ul"]::before{content:"•";margin-inline-end:6px;color:var(--muted)}
  .afe-cl[data-k="ol"]::before{content:attr(data-n) ".";margin-inline-end:6px;color:var(--muted);font-variant-numeric:tabular-nums}
  .afe-cl[data-k="todo"] > input{margin:0 6px 0 0;vertical-align:-2px;accent-color:var(--accent)}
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
