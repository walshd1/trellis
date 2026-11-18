/* Trellis wave-9 UI fixes from the round-6 audits (docs/benchmarks/FULL-*.md), prefix w9u. Clean-room: behaviour from the
 * products' public docs and general knowledge (AppFlowy, Things 3, TickTick, Super Productivity, Mindwtr docs); nothing copied
 * from AppFlowy, Mindwtr or Vikunja (AGPL). Test ids W9U-xx (test/wave9-ui.smoke.js).
 *   1. Render fixes: the Feed view shows a new post at once; a view setting changed while another field keeps focus (board
 *      Group by while "+ Add a card" is focused) re-renders at once, keeping that field's text and caret; navigating in
 *      code while the caret is in a page editor shows the new page (go() blurs the editor first).
 *   2. Command palette: ↑ ↓ / Enter reach the Pages group (Enter opens the highlighted page); Quick Open (Ctrl/Cmd+O) lists
 *      pages. (The grid ← fix is a one-line exclusion in js/mindwtr-gaps.js pane navigation.)
 *   3. Editor pop-ups (callout icon / colour, link, colour menus) no longer close when a pending save re-renders the drawer
 *      or page right after typing.
 *   4. Phone layout: pages drop the block-handle gutter at ≤ 520 px.
 *   5. Calendar chips (database calendar view): a real mouse drag moves the chip (pointer-driven drag with a native
 *      drag-and-drop fallback).
 *   6. Block-editor tables: drag column edges to resize (widths kept in a `<!-- trellis:table widths=… -->` comment line
 *      right before the pipe table — documented in js/appflowy-editor.js STORAGE FORMAT), drag rows / columns by their grip to reorder, simple blocks inside
 *      cells (bullets, to-dos, line breaks, stored as `<br>`-separated "- " / "- [ ] " lines inside the cell).
 *   7. Project cover banner (colour, gradient or image, like pages).
 *   8. Quick tour: time tracking and Planner steps (Super Productivity SP-X04).
 *   9. Checklist: Alt+Enter then Esc no longer leaves an empty item (Mindwtr A23).
 *  10. A visible "Select" button in list headers for multi-select / bulk actions (Mindwtr A15).
 *  11. Quick add: pasting several lines offers "Add N tasks", one per line (TickTick #119, Things #69).
 *  12. Things keys: new heading = Alt+Shift+N everywhere and Ctrl/Cmd+Shift+N in the desktop app; Move = Alt+Shift+M
 *      (Ctrl/Cmd+Shift+M kept where the browser lets it through). Documented in Help and Settings → Keyboard. */
"use strict";
const Wave9UI = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w9u." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W9U = { test: {} };
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const isText = el => !!el && (el.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(el.tagName) && !["checkbox", "radio", "file", "button", "submit", "range", "color"].includes(el.type)));

  /* ======================================================================
     1. RENDER FIXES
     ====================================================================== */
  /** A stable selector for a form field so it can be found again after a body re-render. */
  function fieldKey(el) {
    if (!el || !el.closest) return null;
    if (el.id) return "#" + CSS.escape(el.id);
    const f = el.closest("form[data-form]"); const nm = el.getAttribute("name");
    if (f && nm) { let s = `form[data-form="${CSS.escape(f.dataset.form)}"]`; const tail = ` [name="${CSS.escape(nm)}"]`; return f.dataset.v != null ? [`#viewBody ${s}[data-v="${CSS.escape(f.dataset.v)}"]` + tail, `#viewBody ${s}` + tail] : `#viewBody ${s}` + tail; }
    for (const a of ["data-act-change", "data-x", "data-v", "data-afd-editor"]) if (el.hasAttribute(a)) { let s = `${el.tagName.toLowerCase()}[${a}="${CSS.escape(el.getAttribute(a))}"]`; if (a === "data-act-change" && el.dataset.v != null) s += `[data-v="${CSS.escape(el.dataset.v)}"]`; return "#viewBody " + s; }
    return null;
  }
  /** Re-render the view body now even though a field in it has focus; that field keeps its text, caret and focus. */
  function forceBody() {
    const vb = $1("#viewBody"); if (!vb || typeof renderBody !== "function") return;
    const ae = document.activeElement; const inBody = ae && vb.contains(ae) && isText(ae) && !ae.isContentEditable;
    const key = inBody ? fieldKey(ae) : null; const val = inBody ? ae.value : null;
    let ss = null, se = null; try { if (inBody) { ss = ae.selectionStart; se = ae.selectionEnd; } } catch (e) {}
    renderBody();
    if (!key) return;
    const el = [].concat(key).map(k => $1(k)).find(Boolean); if (!el) return;
    if (el.value !== val) el.value = val;
    try { el.focus({ preventScroll: true }); if (ss != null) el.setSelectionRange(ss, se); } catch (e) {}
  }
  W.forceBody = forceBody;
  // Feed view (AppFlowy row 84): the post box keeps focus, so the global render skipped the body.
  const wrapAct = (name, after) => { const o = ACT[name]; if (typeof o !== "function" || o.w9u) return false; const f = function () { const r = o.apply(this, arguments); try { after.apply(this, arguments); } catch (e) { console.error(e); } return r; }; f.w9u = true; ACT[name] = f; return true; };
  const wrapLater = (name, after) => { if (!wrapAct(name, after)) document.addEventListener("DOMContentLoaded", () => wrapAct(name, after), { once: true }); };
  wrapLater("form:afd-feed-add", () => forceBody());
  // A view setting changed (select / checkbox with data-act-change) while another text field in the body keeps focus — e.g.
  // the board's Group by while a column's "+ Add a card" box is focused (AppFlowy bug 4): render now instead of deferring.
  document.addEventListener("change", e => {
    const el = e.target; const vb = $1("#viewBody"); if (!el || !vb || !vb.contains(el) || !el.matches || !el.matches("select[data-act-change], input[type=checkbox][data-act-change], input[type=radio][data-act-change]")) return;
    const check = () => { const ae = document.activeElement; if (typeof bodyDeferred !== "undefined" && bodyDeferred && ae && ae !== el && vb.contains(ae) && isText(ae) && !ae.isContentEditable) forceBody(); };
    setTimeout(check, 0); requestAnimationFrame(() => setTimeout(check, 0));
  });
  // Navigating in code while the caret is in a page editor (AppFlowy bug 8): blur first, so the body is not held back as "typing".
  if (typeof go === "function" && !go.w9u) {
    go = (orig => { const f = function (route) { // eslint-disable-line no-global-assign
      try { const ae = document.activeElement; const vb = document.getElementById("viewBody"); if (route !== S.route && ae && ae !== document.body && vb && vb.contains(ae) && ae.blur) ae.blur(); } catch (e) {}
      return orig.apply(this, arguments);
    }; f.w9u = true; return f; })(go);
  }

  /* ======================================================================
     3. EDITOR POP-UPS SURVIVE A PENDING SAVE (AppFlowy bug 5)
     ====================================================================== */
  // Clicking a non-text control inside the block editor (the callout icon, a table grip, a pop-up button) moves focus off the
  // contenteditable, so a save landing right after the last keystroke re-rendered the drawer / page and closed the pop-up.
  // Focus anywhere inside an editable editor (or one of its open pop-ups) now counts as typing.
  if (typeof typingIn === "function" && !typingIn.w9u) {
    typingIn = (orig => { const f = function (el) { // eslint-disable-line no-global-assign
      if (orig.apply(this, arguments)) return true;
      try { const ae = document.activeElement; if (!ae || !el || !el.contains(ae) || ae === el) return false; const w = ae.closest(".afe-wrap, .ux-rt-wrap"); if (w && !w.classList.contains("afe-ro") && w.querySelector('[contenteditable="true"]')) return true; if (ae.closest(".afe-pop")) return true; } catch (e) {}
      return false;
    }; f.w9u = true; return f; })(typingIn);
  }

  /* ======================================================================
     2. COMMAND PALETTE PAGES (Enter) AND QUICK OPEN PAGES
     ====================================================================== */
  // js/appflowy-pages.js adds a "Pages" group to the palette list after js/ui-plane.js renders it; the palette's own ↑ ↓ /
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

  /* ======================================================================
     5. DATABASE CALENDAR CHIPS: REAL MOUSE DRAG (AppFlowy row 80, bug 6)
     ====================================================================== */
  // A native HTML drag of a chip was cancelled right after dragstart under a real mouse in Chromium (the drag never left the
  // chip). Chips now move with pointer events — press, move 5 px, drop on a day — and the drop goes through
  // js/appflowy-db.js's own drop handler (synthetic drag events), so the chosen date property is written exactly as before.
  // Touch: hold the chip for 0.35 s, then drag. Keyboard and synthetic drag events keep working.
  const CAL_CHIP = '[data-afd-cal] .afd-cchip, .afd-cchip[data-afd-cal]';
  if (typeof AFTER !== "undefined") AFTER.push(() => { $all('#viewBody .afd-cchip[data-afd-cal][draggable="true"]').forEach(c => { c.removeAttribute("draggable"); c.dataset.w9uDrag = "1"; }); });
  let chipSwallow = 0;
  window.addEventListener("click", e => { if (Date.now() < chipSwallow && e.target.closest && e.target.closest(CAL_CHIP)) { e.stopPropagation(); e.preventDefault(); chipSwallow = 0; } }, true);
  const dayAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest("#viewBody [data-afd-day]") : null; };
  function dropChip(chip, day) {
    const dt = typeof DataTransfer === "function" ? new DataTransfer() : null; const o = { bubbles: true, cancelable: true, dataTransfer: dt };
    chip.dispatchEvent(new DragEvent("dragstart", o)); day.dispatchEvent(new DragEvent("dragover", o)); day.dispatchEvent(new DragEvent("drop", o));
    if (chip.isConnected) chip.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt }));
  }
  W.dropChip = dropChip;
  document.addEventListener("pointerdown", e => {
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
  });

  /* ======================================================================
     6. BLOCK-EDITOR TABLES: COLUMN WIDTHS, DRAG ROWS / COLUMNS, SIMPLE BLOCKS IN CELLS (AppFlowy row 16)
     ====================================================================== */
  // Storage (plain Markdown; also listed in js/appflowy-editor.js STORAGE FORMAT):
  //   <!-- trellis:table widths=160,0,90 -->     line right before a pipe table: column widths in px (0 = automatic).
  //                                              Other Markdown tools hide the comment and show an ordinary table.
  //   | - [ ] buy paint<br>- [x] tape |          cell lines are separated by <br>; a line starting "- " is a bullet,
  //                                              "- [ ] " / "- [x] " a to-do, "1. " a numbered item (GFM keeps <br> in cells).
  // js/appflowy-editor.js calls window.W9UTable (meta / cellHTML / cellMd / metaLine) while parsing and saving.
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
      // wave 12 (js/wave12-ui.js, AppFlowy row 16): a code block inside a cell — cell lines from "```lang" to "```"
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
  const caretCell = () => { const s = getSelection(); if (!s || !s.rangeCount) return null; const n = s.getRangeAt(0).startContainer; const el = n.nodeType === 1 ? n : n.parentElement; const c = el && el.closest && el.closest("td, th"); return c && edOf(c) ? c : null; };
  const putCaret = (node, off) => { const r = document.createRange(); r.setStart(node, off); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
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
  function moveRow(table, i, j) {
    const rows = [...table.rows]; const a = rows[i], b = rows[j]; if (!a || !b || i === j) return false;
    if (a.parentElement.tagName === "THEAD" || b.parentElement.tagName === "THEAD") return false; // the header row stays on top
    const w = [...(rows[0] || a).cells].map(c => c.style.width); if (j < i) b.before(a); else b.after(a); keepWidths(table, w); return true;
  }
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
  const edgeCell = e => { const c = e.target.closest && e.target.closest("td, th"); if (!c || !edOf(c)) return null; const r = c.getBoundingClientRect(); const rtl = getComputedStyle(c).direction === "rtl"; return (rtl ? e.clientX - r.left : r.right - e.clientX) <= EDGE ? c : null; };
  let grips = null, gripFor = null;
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

  /* ======================================================================
     7. PROJECT COVER BANNER (AppFlowy row 40: pages have one; projects now too)
     ====================================================================== */
  // project.cover = null | {kind: "color" | "gradient" | "img", v, y (0..100 vertical position)} — the same shape as a page cover
  // (js/appflowy-pages.js); synced with the project. Set from the project's ⋯ menu → Cover…, or the banner's own buttons.
  const COV_COLORS = ["#E8D5C4", "#F2C4C4", "#C9DFC4", "#C4D7EA", "#DCCDEB", "#F3E3A8", "#B9D8D2", "#3E4B45"];
  const COV_GRADS = ["linear-gradient(120deg,#f6d365,#fda085)", "linear-gradient(120deg,#84fab0,#8fd3f4)", "linear-gradient(120deg,#a18cd1,#fbc2eb)", "linear-gradient(120deg,#30cfd0,#330867)", "linear-gradient(120deg,#43e97b,#38f9d7)", "linear-gradient(120deg,#fa709a,#fee140)"];
  const COV_IMG = u => /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(String(u || ""));
  function coverCSS(c) {
    if (!c || typeof c !== "object") return "";
    if (c.kind === "color" && /^#[0-9a-fA-F]{3,8}$/.test(c.v)) return `background:${c.v}`;
    if (c.kind === "gradient" && COV_GRADS.includes(c.v)) return `background:${c.v}`;
    if (c.kind === "img" && COV_IMG(c.v)) return `background-image:url(&quot;${esc(c.v)}&quot;);background-size:cover;background-position:center ${Math.max(0, Math.min(100, +c.y || 50))}%`;
    return "";
  }
  W.coverCSS = coverCSS;
  const routePid = () => { const r = String(S.route || ""); return r.startsWith("project-") ? r.slice(8) : null; };
  const projCoverHTML = p => {
    const css = coverCSS(p && p.cover); if (!css) return "";
    const img = p.cover.kind === "img";
    return `<div class="w9u-pcover" style="${css}" role="img" aria-label="${esc(IT("pCoverAria", "Cover of {name}", { name: p.name }))}"><span class="w9u-pcover-acts"><button type="button" class="btn sm" data-act="w9u-cover" data-v="${esc(p.id)}">${esc(IT("changeCover", "Change cover"))}</button>${img ? `<button type="button" class="btn sm" data-act="w9u-cover-pos" data-v="${esc(p.id)}">${esc(IT("reposition", "Reposition"))}</button>` : ""}</span></div>`;
  };
  if (BODY.project) BODY.project = (o => function (m) { const h = o.apply(this, arguments); const p = m && S.projects[m.pid || routePid()]; return typeof h === "string" && p ? projCoverHTML(p) + h : h; })(BODY.project);
  const injectCoverItem = () => {
    if (!routePid()) return; const menu = $1('#viewHead .pj-actions .pj-pop[role="menu"]'); if (!menu || menu.querySelector('[data-act="w9u-cover"]')) return;
    const p = S.projects[routePid()]; const html = `<button type="button" class="pj-mi" role="menuitem" data-act="w9u-cover" data-v="${esc(p.id)}">${typeof ic === "function" ? ic("afpcover") || ic("palette") : ""}${esc(p.cover ? IT("changeCover", "Change cover") : IT("addCover", "Add cover…"))}</button>`;
    const th = menu.querySelector('[data-act="ux-theme"]'); if (th) th.insertAdjacentHTML("afterend", html); else menu.insertAdjacentHTML("beforeend", html);
  };
  document.addEventListener("click", () => setTimeout(injectCoverItem, 0));
  if (typeof AFTER !== "undefined") AFTER.push(() => setTimeout(injectCoverItem, 0));
  const setCover = (pid, cover) => { const p = S.projects[pid]; if (!p) return; p.cover = cover; if (!cover) delete p.cover; saveProject(p); if (typeof closeModal === "function") closeModal(); if (typeof renderBody === "function") renderBody(); };
  W.setCover = setCover;
  ACT["w9u-cover"] = (el, e, c) => {
    const p = S.projects[c.v || (el && el.dataset.v) || routePid()]; if (!p) return;
    const b = (k, v, style, label) => `<button type="button" class="w9u-swb" style="${style}" data-act="w9u-cover-set" data-v="${esc(p.id)}" data-k="${k}" data-c="${esc(v)}" aria-label="${esc(label)}"></button>`;
    openModal(`<div class="w9u-cover-modal"><h2>${esc(IT("pCover", "Project cover"))}</h2><p class="sub">${esc(IT("pCoverSub", "A banner across the top of the project. It syncs with the project."))}</p>
      <div class="lbl">${esc(IT("colors", "Colours"))}</div><div class="w9u-sw">${COV_COLORS.map(x => b("color", x, `background:${x}`, x)).join("")}</div>
      <div class="lbl">${esc(IT("gradients", "Gradients"))}</div><div class="w9u-sw">${COV_GRADS.map((x, i) => b("gradient", String(i), `background:${x}`, IT("gradientN", "Gradient {n}", { n: i + 1 }))).join("")}</div>
      <div class="lbl">${esc(IT("image", "Image"))}</div><label class="btn sm">${esc(IT("upload", "Upload an image"))}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden data-act-change="w9u-cover-file" data-v="${esc(p.id)}"></label>
      <div class="row-btns">${p.cover ? `<button type="button" class="btn" data-act="w9u-cover-set" data-v="${esc(p.id)}" data-k="">${esc(IT("removeCover", "Remove cover"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`);
  };
  ACT["w9u-cover-set"] = el => { const k = el.dataset.k; setCover(el.dataset.v, k ? { kind: k, v: k === "gradient" ? COV_GRADS[+el.dataset.c] : el.dataset.c, y: 50 } : null); };
  function shrinkImg(file, max, q) {
    if (window.AFP && typeof AFP.shrink === "function") return AFP.shrink(file, max, "image/jpeg", q);
    return new Promise((res, rej) => { const url = URL.createObjectURL(file); const img = new Image(); img.onload = () => { try { const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(img.naturalWidth * sc)); cv.height = Math.max(1, Math.round(img.naturalHeight * sc)); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv.toDataURL("image/jpeg", q)); } catch (e) { rej(e); } }; img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("bad image")); }; img.src = url; });
  }
  ACT["w9u-cover-file"] = async el => { const f = el.files && el.files[0]; if (!f) return; try { const d = await shrinkImg(f, 1200, 0.72); setCover(el.dataset.v, { kind: "img", v: d, y: 50 }); } catch (e) { toast(IT("imgBad", "That image couldn't be read.")); } };
  ACT["w9u-cover-pos"] = (el, e, c) => {
    const p = S.projects[c.v]; if (!p || !p.cover) return;
    openModal(`<h2>${esc(IT("reposition", "Reposition"))}</h2><div class="w9u-pcover w9u-pcover-prev" id="w9u-cprev" style="${coverCSS(p.cover)}"></div><label class="lbl" for="w9u-cy">${esc(IT("vpos", "Vertical position"))}</label><input type="range" id="w9u-cy" min="0" max="100" value="${esc(String(p.cover.y ?? 50))}" style="width:100%"><div class="row-btns"><button type="button" class="btn primary" data-act="w9u-cover-pos-ok" data-v="${esc(p.id)}">${esc(IT("save", "Save"))}</button><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
    const r = $1("#w9u-cy"); r.addEventListener("input", () => { const pv = $1("#w9u-cprev"); if (pv) pv.style.backgroundPosition = `center ${r.value}%`; });
  };
  ACT["w9u-cover-pos-ok"] = el => { const p = S.projects[el.dataset.v]; const r = $1("#w9u-cy"); if (!p || !p.cover || !r) return; setCover(p.id, Object.assign({}, p.cover, { y: +r.value })); };

  /* ======================================================================
     8. QUICK TOUR: TIME TRACKING AND PLANNER STEPS (Super Productivity SP-X04)
     ====================================================================== */
  // js/wave7-ui.js builds the tour; these two steps go in after "Task details".
  window.tourExtraSteps = (firstVisible, narrow) => [
    { after: "details", id: "tracking", title: IT("tTrackT", "Time tracking"), text: IT("tTrack", "Press the play button on a task to track time on it. The bar at the top shows what is running; press Y to pause or resume. Pomodoro and break reminders are in Settings."),
      target: () => firstVisible(["#viewBody .row[data-id] .sp-play", ".sp-cur", "#viewBody .row[data-id]", "#viewBody .list", "#viewBody"]) },
    { after: "details", id: "planner", title: IT("tPlanT", "Planner"), text: IT("tPlan", "Planner, under Extras in the sidebar, lays out the coming days side by side. Drag a task onto a day to plan it; Today and Upcoming follow your plan."),
      target: () => {
        if (narrow()) return firstVisible(['#tabbar [data-route="planner"]', '#tabbar [data-act="menu"]', ".menu-btn"]);
        // The entry (or the folded Extras group) may sit below the sidebar's fold: scroll it into view first.
        const cand = ['#side .nav[data-route="planner"]', '#side [data-nav-group="extras"] .nav-fold']; for (const c of cand) { const el = $1(c); if (el && el.getClientRects().length && el.offsetParent) { try { el.scrollIntoView({ block: "nearest" }); } catch (e) {} break; } }
        return firstVisible(cand.concat(['#side [data-nav-group="extras"]', '#tabbar [data-act="menu"]', ".menu-btn"]));
      }, more: true },
  ];

  /* ======================================================================
     9. CHECKLIST: Alt+Enter THEN Esc LEAVES NO EMPTY ITEM (Mindwtr A23)
     ====================================================================== */
  // An item added with Alt+Enter and left empty is removed when focus leaves it (js/wave7-ui.js); Esc closes the whole drawer
  // first, so that check found no open task. Closing the drawer now drops such items too.
  function dropNewEmptySteps() {
    const ns = window.W7U && W7U.newSteps; const t = S.openId && S.tasks[S.openId]; if (!ns || !ns.size || !t || !Array.isArray(t.steps)) return;
    const val = sid => { const el = $1(`#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); return el ? el.value : null; };
    const gone = t.steps.filter(s => ns.has(s.id) && !String(val(s.id) ?? s.text ?? "").trim()).map(s => s.id);
    if (!gone.length) return; gone.forEach(id => ns.delete(id)); updateTask(t.id, { steps: t.steps.filter(s => !gone.includes(s.id)) });
  }
  W.dropNewEmptySteps = dropNewEmptySteps;
  if (typeof closeDrawer === "function" && !closeDrawer.w9u) {
    closeDrawer = (orig => { const f = function () { try { dropNewEmptySteps(); } catch (e) { console.error(e); } return orig.apply(this, arguments); }; f.w9u = true; return f; })(closeDrawer); // eslint-disable-line no-global-assign
  }
  if (typeof openDrawer === "function" && !openDrawer.w9u) { // switching to another task counts as leaving it
    openDrawer = (orig => { const f = function (id) { try { if (S.openId && id !== S.openId) dropNewEmptySteps(); } catch (e) { console.error(e); } return orig.apply(this, arguments); }; f.w9u = true; return f; })(openDrawer); // eslint-disable-line no-global-assign
  }

  /* ======================================================================
     10. A VISIBLE "SELECT" BUTTON FOR MULTI-SELECT (Mindwtr A15)
     ====================================================================== */
  // Lists with tasks get a Select button in their header. In select mode every row shows a checkbox, a click (or tap) on a row
  // selects it instead of opening it, and the bulk bar offers Select all and Done. Esc, Done, the bar's × or leaving the list
  // ends select mode. (x, Ctrl/Cmd-click, Shift-click and long-press keep working as before.)
  const selOn = () => !!S.ui.w9uSel;
  function setSel(on) { S.ui.w9uSel = !!on; if (!on && S.sel) S.sel.clear(); if (typeof render === "function") render(); const b = $1("#viewHead .w9u-selbtn"); if (b && on) b.focus(); }
  W.setSelectMode = setSel;
  ACT["w9u-select"] = () => setSel(!selOn());
  ACT["w9u-sel-all"] = () => { $all("#viewBody .row[data-id]").forEach(r => S.sel.add(r.dataset.id)); render(); };
  const oOpen = ACT.open; ACT.open = function (el, e, c) { if (selOn() && c && c.task) { togglePick(c.id); return; } return oOpen.apply(this, arguments); };
  const oClear = ACT["bulk-clear"]; if (oClear) ACT["bulk-clear"] = function () { S.ui.w9uSel = false; return oClear.apply(this, arguments); };
  if (typeof go === "function") go = (orig => { const f = function (route) { if (route !== S.route) S.ui.w9uSel = false; return orig.apply(this, arguments); }; f.w9u = true; return f; })(go); // eslint-disable-line no-global-assign
  window.addEventListener("keydown", e => { if (e.key === "Escape" && selOn() && !(S.sel && S.sel.size) && $1("#modalWrap") && $1("#modalWrap").hidden && !S.openId) { e.preventDefault(); setSel(false); } });
  if (typeof AFTER !== "undefined") AFTER.push(() => {
    const acts = $1("#viewHead .vh-actions"); const rows = $all("#viewBody .row[data-id]");
    let btn = acts && acts.querySelector(".w9u-selbtn");
    if (acts && !btn && (rows.length || selOn()) && S.route !== "trash") { acts.insertAdjacentHTML("afterbegin", `<button type="button" class="btn sm w9u-selbtn" data-act="w9u-select" aria-pressed="false" title="${esc(IT("selT", "Select several tasks for bulk actions (x, Ctrl/Cmd-click or long-press also select)"))}">${typeof ic === "function" ? ic("check") : ""}<span>${esc(IT("select", "Select"))}</span></button>`); btn = acts.querySelector(".w9u-selbtn"); }
    if (btn) { btn.setAttribute("aria-pressed", String(selOn())); btn.classList.toggle("on", selOn()); const sp = btn.querySelector("span"); if (sp) sp.textContent = selOn() ? IT("selDone", "Done") : IT("select", "Select"); }
    document.body.classList.toggle("w9u-selmode", selOn());
    if (selOn() && !S.sel.size) rows.forEach(r => { if (r.querySelector(".pick")) return; const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "pick"; cb.dataset.act = "pick"; cb.dataset.id = r.dataset.id; cb.setAttribute("aria-label", IT("selTask", "Select task")); r.insertBefore(cb, r.firstChild); });
  });
  if (typeof renderBulkBar === "function") renderBulkBar = (orig => function () { // eslint-disable-line no-global-assign
    const r = orig.apply(this, arguments); const el = document.getElementById("bulkbar"); if (!el || !selOn()) return r;
    const extra = `<button type="button" class="btn sm" data-act="w9u-sel-all">${esc(IT("selAll", "Select all"))}</button><button type="button" class="btn sm primary" data-act="w9u-select">${esc(IT("selDone", "Done"))}</button>`;
    if (!S.sel.size) el.innerHTML = `<div class="bulkbar w9u-selbar"><b>${esc(IT("selHint", "Click tasks to select them"))}</b>${extra}</div>`;
    else { const bar = el.querySelector(".bulkbar"); if (bar && !bar.querySelector('[data-act="w9u-sel-all"]')) bar.insertAdjacentHTML("beforeend", extra); }
    return r;
  })(renderBulkBar);

  /* ======================================================================
     11. QUICK ADD: PASTE SEVERAL LINES → "ADD N TASKS" (TickTick #119, Things #69)
     ====================================================================== */
  // Pasting text with two or more non-empty lines into the quick-add box asks first (as Things and TickTick do): Add N tasks
  // (one per line; list markers such as "- ", "* ", "• ", "1." and "[ ]" are dropped, quick-add syntax works per line,
  // indented lines become subtasks), Add as one task, or Edit in the box (pastes the text as is).
  const PASTE_MARK = /^(\s*)(?:[-*+•▪◦]\s+)?(?:\[[ xX]?\]\s+)?(?:\d{1,3}[.)]\s+)?/;
  function pasteLines(text) {
    return String(text || "").replace(/\r\n?/g, "\n").split("\n").filter(l => l.trim()).map(l => { const m = PASTE_MARK.exec(l); return (m[1] || "") + l.slice(m[0].length).trim(); }).filter(l => l.trim());
  }
  W.pasteLines = pasteLines;
  let PASTE = null;
  document.addEventListener("paste", e => {
    const el = e.target; if (!el || el.id !== "qa") return;
    const text = e.clipboardData && e.clipboardData.getData("text/plain"); const lines = pasteLines(text); if (lines.length < 2) return;
    e.preventDefault(); e.stopImmediatePropagation();
    PASTE = { raw: text, lines, start: el.selectionStart, end: el.selectionEnd, before: el.value };
    const prev = lines.slice(0, 12).map(l => { const pq = typeof parseQuick === "function" ? parseQuick(l.trim()) : { title: l }; return `<li style="margin-inline-start:${Math.min(4, Math.floor(/^\s*/.exec(l)[0].length / 2)) * 16}px"><span>${esc(pq.title || l.trim())}</span> <span class="qa-preview">${typeof previewChips === "function" ? previewChips(pq) : ""}</span></li>`; }).join("") + (lines.length > 12 ? `<li class="muted">${esc(IT("pasteMore", "{count, plural, one {and # more} other {and # more}}", { count: lines.length - 12 }))}</li>` : "");
    openModal(`<div class="w9u-paste"><h2>${esc(IT("pasteT", "{count, plural, one {Add # task?} other {Add # tasks?}}", { count: lines.length }))}</h2><p class="sub">${esc(IT("pasteSub", "{count, plural, one {You pasted # line.} other {You pasted # lines.}} Each line can become its own task; quick-add words such as dates and #tags work on every line.", { count: lines.length }))}</p><ul class="w9u-paste-list">${prev}</ul>
      <div class="row-btns"><button type="button" class="btn" data-act="w9u-paste" data-v="edit">${esc(IT("pasteEdit", "Edit in the box"))}</button><button type="button" class="btn" data-act="w9u-paste" data-v="one">${esc(IT("pasteOne", "Add as one task"))}</button><button type="button" class="btn primary" data-act="w9u-paste" data-v="many">${esc(IT("pasteMany", "{count, plural, one {Add # task} other {Add # tasks}}", { count: lines.length }))}</button></div></div>`);
    setTimeout(() => { const b = $1('#modalWrap [data-act="w9u-paste"][data-v="many"]'); if (b) b.focus(); }, 0);
  }, true);
  ACT["w9u-paste"] = (el, e, c) => {
    const P = PASTE; PASTE = null; if (typeof closeModal === "function") closeModal(); if (!P) return;
    const qa = $1("#qa"); const m = typeof routeMeta === "function" ? routeMeta(S.route) : null; const defaults = m && m.defaults ? Object.assign({}, m.defaults) : { status: "inbox" };
    if (c.v === "edit") { if (qa) { qa.value = P.before.slice(0, P.start) + P.raw + P.before.slice(P.end); qa.focus(); const at = P.start + P.raw.length; try { qa.setSelectionRange(at, at); } catch (x) {} qa.dispatchEvent(new Event("input", { bubbles: true })); } return; }
    if (c.v === "one") { quickAdd(P.lines.map(l => l.trim()).join(" "), defaults); }
    else quickAdd(P.lines.join("\n"), defaults);
    if (qa) { qa.focus(); }
  };

  /* ======================================================================
     12. THINGS KEYS: NEW HEADING AND MOVE WITHOUT BROWSER CLASHES (Things gaps 9 and 10)
     ====================================================================== */
  // Things uses Cmd+Shift+N (new heading) and Cmd+Shift+M (move). Browsers keep Ctrl/Cmd+Shift+N for a private window and
  // some keep Ctrl+Shift+M for the profile menu, so the page never sees them there. Key choices:
  //   New heading: Alt+Shift+N in every preset and every build (js/wave6-ui.js); with the Things preset also
  //                Ctrl/Cmd+Shift+N, which works in the desktop app (and wherever the browser lets it through).
  //   Move:        Alt+Shift+M (and M) with the Things preset; Ctrl/Cmd+Shift+M also, where the browser lets it through.
  // Both are listed in Help (?) with the Things preset and explained in Settings → Keyboard.
  const desktopApp = () => !!(window.__TAURI__ || window.TRELLIS_PLATFORM === "desktop");
  if (typeof KP !== "undefined" && KP.P && KP.P.things) {
    const k = KP.P.things.keys;
    if (!k["Ctrl+Shift+n"]) k["Ctrl+Shift+n"] = () => (window.W6U && W6U.insertHeading ? W6U.insertHeading() : false);
    KP.P.things.help.push(
      ["Ctrl/Cmd+Shift+N", IT("thHdDesk", "New heading, as in Things: works in the desktop app. In a browser it opens a private window, so use Alt+Shift+N.")],
      ["Ctrl/Cmd+Shift+M", IT("thMoveDesk", "Move, as in Things. Some browsers keep it for the profile menu; Alt+Shift+M always works.")]);
  }
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w9u-thkeys", title: () => IT("thKeysT", "Things keys in a browser"), html: () => `<p class="muted" style="margin:0">${esc(desktopApp() ? IT("thKeysDesk", "In the desktop app the Things keys Ctrl/Cmd+Shift+N (new heading) and Ctrl/Cmd+Shift+M (move) work as in Things. Alt+Shift+N and Alt+Shift+M work too.") : IT("thKeysWeb", "Browsers keep Ctrl/Cmd+Shift+N for a private window and some keep Ctrl+Shift+M for the profile menu. Use Alt+Shift+N for a new heading and Alt+Shift+M (or M with the Things preset) to move. In the desktop app the Things keys work as they are."))}</p>` });
    if (typeof SETTINGS_CATEGORY_OF !== "undefined" && SETTINGS_CATEGORY_OF) SETTINGS_CATEGORY_OF["w9u-thkeys"] = "keyboard";
  }

  /* ======================================================================
     STYLES
     ====================================================================== */
  if (typeof addStyle === "function") addStyle(`
  /* 4. Phone layout (AppFlowy bug 7): no block-handle gutter at <= 520 px; the + / grip handle sits at the right edge. */
  /* 11. Paste lines */
  .w9u-paste-list{max-height:40vh;overflow:auto;margin:0 0 10px;padding-inline-start:18px;overflow-wrap:anywhere}
  .w9u-paste-list li{margin:3px 0}
  /* 10. Select mode */
  .w9u-selbtn.on{background:var(--accent-soft);border-color:var(--accent)}
  /* 7. Project cover */
  .w9u-pcover{height:150px;border-radius:12px;margin:0 0 12px;position:relative;background:var(--surface-2)}
  .w9u-pcover-acts{position:absolute;right:10px;bottom:10px;display:flex;gap:6px;opacity:0;transition:opacity .15s}
  .w9u-pcover:hover .w9u-pcover-acts,.w9u-pcover:focus-within .w9u-pcover-acts{opacity:1}
  @media (hover:none){.w9u-pcover-acts{opacity:1}}
  .w9u-pcover-prev{height:120px}
  .w9u-sw{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px} .w9u-swb{width:44px;height:28px;border-radius:6px;border:1px solid var(--line)}
  @media (max-width:520px){.w9u-pcover{height:100px}}
  /* 6. Table extras */
  .afe-ed table.w9u-colres td,.afe-ed table.w9u-colres th,table.w9u-resizing,table.w9u-resizing *{cursor:col-resize}
  .afe-cl[data-k="ul"]::before{content:"•";margin-inline-end:6px;color:var(--muted)}
  .afe-cl[data-k="ol"]::before{content:attr(data-n) ".";margin-inline-end:6px;color:var(--muted);font-variant-numeric:tabular-nums}
  .afe-cl[data-k="todo"] > input{margin:0 6px 0 0;vertical-align:-2px;accent-color:var(--accent)}
  .w9u-tgrip{position:absolute;z-index:3;width:20px;height:20px;padding:0;border:1px solid var(--line);border-radius:5px;background:var(--surface);color:var(--muted);font-size:11px;line-height:1;cursor:grab;opacity:.85}
  .w9u-tgrip:hover{color:var(--fg);opacity:1} .w9u-tgrip[hidden]{display:none}
  .w9u-tdrop{position:absolute;background:var(--accent);z-index:4;pointer-events:none}
  @media (pointer:coarse){.w9u-tgrip{display:none}}
  .w9u-ghost{position:fixed;z-index:1200;pointer-events:none;opacity:.9;box-shadow:var(--shadow);transform:rotate(-1.5deg)}
  #viewBody .afd-cchip[data-w9u-drag]{cursor:grab;touch-action:pan-y}
  @media (max-width:520px){
    .afe-ed.ux-rich,.afe-mounted .afe-ed{padding-left:2px}
    .afe-wrap .afe-hb{left:auto!important;right:0;background:var(--surface);border-radius:6px;box-shadow:var(--shadow)}
  }
  `);

  return W;
})();
if (typeof module !== "undefined") module.exports = Wave9UI;
