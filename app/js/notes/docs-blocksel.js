/* Block selection in page editors (prefix dxk; FULL-AFFINE 2, FULL-ANYTYPE 73; split out of js/notes/docs-editor.js, whose
 * header describes the keys): Esc selects the block at the caret, arrows move or extend, Ctrl+C / X / D, Delete, Alt+Shift+arrows,
 * a drag from the page margin selects with the mouse, and the selection bar (#dxk-btb) turns the blocks into another kind,
 * colours them, aligns them, moves them to another object, duplicates or deletes them, or turns a list into a database.
 * Ctrl+Z / Ctrl+Y end the selection and go to the editor's history (js/notes/editor.js).
 * Globals: adds sel, selKey, turnInto, colour, toDatabase to DXK (js/notes/docs-editor.js, which keeps the AFE.registerKey
 * stub at its place). Lazy: in the Lazy group "editor" of js/notes/editor-core.js (loaded before a page editor mounts).
 * A block's own menu (the grip) has "Move to…" too: the same dialog and move for that one block, without selecting it
 * first (docs/benchmarks/GAPS-INDUSTRY.md row D16; AFE.registerBlockMenu).
 * Tests: test/docs-editor.smoke.js (DXK-xx), test/notes-lazy.smoke.js (the align undo), test/industry-gaps.smoke.js (IG-59). */
"use strict";
(() => {
  if (!globalThis.document) return;
  const { IT, esc, $all } = DX;
  const W = DXK;

  // one block from its own menu: the selection bar's "Move to…" (js/notes/pages-extras.js) for that block alone
  AFE.registerBlockMenu((st, blk) => (st.opts.readOnly || !st.ed.closest("[data-afp-doc]") ? [] : [{ icon: "➜", label: LX("afp.moveTo", "Move to…"), run: (s, b) => lzJS("notes/pages-extras").then(() => PagesX.blocks("move", s, [b], () => {})) }]));

  /* ---------- block selection ---------- */
  const B = { st: null, sel: [], anchor: null };
  /** The top-level block of editor st that holds node n (not the editor's own UI), or null. */
  const topOf = (st, n) => { let el = n && (n.nodeType === 1 ? n : n.parentElement); while (el && el.parentElement !== st.ed) el = el.parentElement; return el && el.parentElement === st.ed && !el.classList.contains("afe-ui") ? el : null; };
  const blocks = st => [...st.ed.children].filter(x => !x.classList.contains("afe-ui"));
  function paint() { $all(".dxk-bsel").forEach(x => x.classList.remove("dxk-bsel")); B.sel.forEach(x => x.classList.add("dxk-bsel")); bar(); }
  /* The block toolbar: with blocks selected (Esc, Shift+arrows or a mouse drag from the margin) — turn into, text and
     background colour, duplicate, delete; one undo step for all the selected blocks. */
  const TURN = [["p", "Text"], ["h1", "Heading 1"], ["h2", "Heading 2"], ["h3", "Heading 3"], ["ul", "Bulleted list"], ["ol", "Numbered list"], ["todo", "To-do list"], ["quote", "Quote"], ["callout", "Callout"]];
  const COLS = ["", "gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"];
  const unpaint = () => $all(".dxk-bsel").forEach(x => x.classList.remove("dxk-bsel")); // the undo snapshot holds no selection marks
  /** Draw, place or remove the block-selection toolbar (#dxk-btb: Turn into, text and highlight colours, copy, duplicate, delete, to database) for the selected blocks. */
  function bar() {
    let el = document.getElementById("dxk-btb");
    if (!B.st || !B.sel.length || !B.sel[0].isConnected) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "dxk-btb"; el.className = "dxk-btb"; el.setAttribute("role", "toolbar"); el.addEventListener("mousedown", e => { if (!e.target.closest("select")) e.preventDefault(); }); el.addEventListener("click", barClick); el.addEventListener("change", barChange); document.body.appendChild(el); }
    const sw = (k, c) => `<button type="button" class="dxk-sw ${c ? (k === "text" ? "afe-c-" : "afe-bg-") + c : ""}" data-bk="${k}" data-c="${c}" title="${esc(c ? LX("afe.color." + c, c) : LX("afe.color.default", "Default"))}" aria-label="${esc((k === "text" ? LX("afe.textColor", "Text colour") : LX("afe.bgColor", "Background colour")) + ": " + (c || LX("afe.color.default", "Default")))}">A</button>`;
    el.setAttribute("aria-label", IT("ed.blocksBar", "{n, plural, one {# block selected} other {# blocks selected}}", { n: B.sel.length }));
    el.innerHTML = `<span class="dxk-btn-n">${esc(IT("ed.blocksBar", "{n, plural, one {# block selected} other {# blocks selected}}", { n: B.sel.length }))}</span><select class="ctl sm dxk-turn" aria-label="${esc(LX("afe.turnInto", "Turn into"))}"><option value="">${esc(LX("afe.turnInto", "Turn into"))}…</option>${TURN.map(([k, l]) => `<option value="${k}">${esc(LX(k === "p" ? "afe.slash.text" : "afe.slash." + k, l))}</option>`).join("")}</select><span class="dxk-sws" role="group" aria-label="${esc(LX("afe.textColor", "Text colour"))}">${COLS.map(c => sw("text", c)).join("")}</span><span class="dxk-sws" role="group" aria-label="${esc(LX("afe.bgColor", "Background colour"))}">${COLS.map(c => sw("bg", c)).join("")}</span>${[["al-left", "⇤", "afe.balign.left"], ["al-center", "↔", "afe.balign.center"], ["al-right", "⇥", "afe.balign.right"], ["move", "↗", "afp.moveTo"]].map(([v, i, k]) => `<button type="button" class="btn sm" data-bx="${v}" title="${esc(LX(k))}" aria-label="${esc(LX(k))}">${i}</button>`).join("")}<button type="button" class="btn sm" data-bx="dup">${ic("copy")}${esc(LX("afp.duplicate", "Duplicate"))}</button><button type="button" class="btn sm" data-bx="del">${ic("trash")}${esc(LX("afd.delete", "Delete"))}</button>${B.sel.some(x => /^(UL|OL)$/.test(x.tagName)) ? `<button type="button" class="btn sm" data-bx="db">${ic("table")}${esc(IT("ed.toDb", "Turn into database"))}</button>` : ""}`;
    // a bar at the bottom of the window: it never covers the text being selected or clicked
    const w = Math.min(640, innerWidth - 16); el.style.maxWidth = w + "px"; el.style.left = Math.max(8, Math.round((innerWidth - el.offsetWidth) / 2)) + "px"; el.style.top = ""; el.style.bottom = "16px";
  }
  const textOf = el => AFE.blockMd(el).replace(/^\s*(#{1,6}\s+|>\s*(\[![A-Za-z]+\]\s*)?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/gm, "").trim();
  /** The Markdown of a block's text turned into another kind (h1–h3, bullets, numbers, to-dos, quote, callout, code, text). @param {string} kind @param {string} txt */
  function turnMd(kind, txt) {
    const lines = txt.split("\n").filter(x => x.trim());
    if (kind === "h1" || kind === "h2" || kind === "h3") return "#".repeat(+kind[1]) + " " + lines.join(" ");
    if (kind === "ul") return lines.map(x => "- " + x).join("\n"); if (kind === "ol") return lines.map((x, i) => (i + 1) + ". " + x).join("\n");
    if (kind === "todo") return lines.map(x => "- [ ] " + x).join("\n"); if (kind === "quote") return lines.map(x => "> " + x).join("\n");
    if (kind === "callout") return "> [!NOTE]\n" + lines.map(x => "> " + x).join("\n");
    return lines.join("\n\n");
  }
  /** Turn every selected block into kind (re-rendered from Markdown), keep them selected and save the editor. */
  function turnInto(kind) {
    const st = B.st; if (!st) return; const out = [];
    B.sel.forEach(el => { const t = document.createElement("template"); t.innerHTML = AFE.mdToHtml(turnMd(kind, textOf(el) || " ")); const nodes = [...t.content.children]; if (!nodes.length) return; el.replaceWith(...nodes); out.push(...nodes); });
    unpaint(); AFE.commit(st); if (out.length) select(st, out.filter(x => x.isConnected));
  }
  /** Set (or clear, with c empty) the text or highlight colour of every selected block, list items one by one, and save. @param {"text"|"bg"} kind @param {string} c */
  function colour(kind, c) {
    const st = B.st; if (!st) return;
    B.sel.forEach(el => {
      const boxes = /^(UL|OL)$/.test(el.tagName) ? [...el.querySelectorAll(":scope > li")] : [el];
      boxes.forEach(b => {
        b.querySelectorAll(kind === "text" ? "span[class*='afe-c-']" : "mark").forEach(x => x.replaceWith(...x.childNodes));
        if (!c) return;
        const w = document.createElement(kind === "text" ? "span" : "mark"); if (kind === "text" || c !== "yellow") w.className = (kind === "text" ? "afe-c-" : "afe-bg-") + c;
        [...b.childNodes].filter(n => !(n.nodeType === 1 && (n.tagName === "INPUT" || /^(UL|OL)$/.test(n.tagName)))).forEach(n => w.appendChild(n));
        if (w.childNodes.length) { const cb = b.querySelector(":scope > input"); if (cb) cb.after(w); else b.prepend(w); }
      });
    });
    unpaint(); AFE.commit(st); paint();
  }
  /** A click on the block toolbar: colour swatches, then the actions (turn into, copy, cut, duplicate, delete, move up / down, to database). */
  function barClick(e) {
    const s = e.target.closest("[data-bk]"); if (s) { colour(s.dataset.bk, s.dataset.c); return; }
    const x = e.target.closest("[data-bx]"); if (!x || !B.st) return; const st = B.st; const first = B.sel[0], last = B.sel[B.sel.length - 1];
    if (x.dataset.bx === "db") { toDatabase(st); return; }
    if (/^(al-|move)/.test(x.dataset.bx)) { const ns = B.sel.slice(); lzJS("notes/pages-extras").then(() => PagesX.blocks(x.dataset.bx, st, ns, pre => { if (pre) unpaint(); else paint(); if (pre && x.dataset.bx === "move") clear(false); })); return; } // align, move to another object (FULL-ANYTYPE 73)
    if (x.dataset.bx === "dup") { const copies = B.sel.map(n => { const c = n.cloneNode(true); c.removeAttribute("data-bid"); c.querySelectorAll("[data-bid]").forEach(y => y.removeAttribute("data-bid")); return c; }); last.after(...copies); AFE.commit(st); select(st, copies); }
    else { const next = last.nextElementSibling || first.previousElementSibling; B.sel.forEach(n => n.remove()); AFE.commit(st); if (next && next.isConnected && !next.classList.contains("afe-ui")) select(st, [next]); else clear(false); }
  }
  function barChange(e) { const t = e.target.closest(".dxk-turn"); if (t && t.value) turnInto(t.value); }
  W.turnInto = turnInto; W.colour = colour;
  /* Turn a list into a database (FULL-AFFINE 85): a new project with one task per item (title, done), shown where the list
     was as a linked table view. */
  function toDatabase(st) {
    const lists = B.sel.filter(x => /^(UL|OL)$/.test(x.tagName)); if (!lists.length) return;
    const items = []; lists.forEach(l => l.querySelectorAll(":scope > li").forEach(li => { const cb = li.querySelector(":scope > input[type=checkbox]"); const c = li.cloneNode(true); c.querySelectorAll("ul,ol,input").forEach(n => n.remove()); const t = (c.textContent || "").replace(/\s+/g, " ").trim(); if (t) items.push({ t: t.slice(0, 300), done: !!(cb && cb.checked) }); }));
    if (!items.length) return;
    const doc = st.ed.closest(".afp-doc[data-afp-page]"); const pg = doc && DX.page(doc.dataset.afpPage);
    const p = createProject({ name: IT("ed.dbName", "{title} list", { title: pg ? DX.titleOf(pg) : LX("afd.untitled", "Untitled") }).slice(0, 120) });
    try { ProjectUI.ensureViews(S.projects[p.id]); } catch (e) { /* the default views come with the project */ }
    const pj = S.projects[p.id]; let v = (pj.views || []).find(x => x.kind === "table"); if (!v) { v = ProjectUI.makeView(LX("afe.slash.table", "Table"), "table"); pj.views = (pj.views || []).concat([v]); } pj.viewId = v.id; saveProject(pj);
    items.forEach(x => { const t = createTask({ title: x.t, projectId: p.id, status: "next" }); if (x.done) completeTask(t.id); });
    const tpl = document.createElement("template"); tpl.innerHTML = AFE.mdToHtml(`[[view:project:${p.id}:${v.id}]]`); const nodes = [...tpl.content.children];
    lists[0].replaceWith(...(nodes.length ? nodes : [Object.assign(document.createElement("p"), { textContent: `[[view:project:${p.id}:${v.id}]]` })])); lists.slice(1).forEach(l => l.remove());
    clear(false); unpaint(); AFE.commit(st); W.lastDb = p.id;
    toast(IT("ed.dbMade", "Made a database of {n} items.", { n: items.length })); setTimeout(() => { if (document.activeElement) document.activeElement.blur(); renderBody(); }, 50);
  }
  W.toDatabase = toDatabase;
  /* Drag a rectangle from the page margin (left of the text) to select whole blocks with the mouse. */
  let drag = null;
  document.addEventListener("mousedown", e => {
    if (e.button !== 0 || e.target.closest(".afe-ui, button, a, input, select, .afe-atom, #dxk-btb")) return;
    // in the editor's own left padding, or beside it in the page (left of the text, at the height of one of its editors)
    const doc = e.target.closest("#viewBody"); if (!doc) return;
    const ed = e.target.closest("#viewBody .afp-seg [contenteditable=true]") || [...doc.querySelectorAll(".afp-seg [contenteditable=true]")].find(x => { const r = x.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom && e.clientX < r.left + 2 && e.clientX > r.left - 160; });
    const st = ed && AFE.state && AFE.state(ed); if (!st) return; const bl = blocks(st); if (!bl.length) return;
    const left = Math.min(...bl.map(b => b.getBoundingClientRect().left)); if (e.clientX >= left - 2) return; // in the text: normal caret
    e.preventDefault(); drag = { st, y0: e.clientY, x0: e.clientX, box: null };
  }, true);
  document.addEventListener("mousemove", e => {
    if (!drag) return; const y0 = Math.min(drag.y0, e.clientY), y1 = Math.max(drag.y0, e.clientY);
    if (!drag.box && Math.abs(e.clientY - drag.y0) < 4) return;
    if (!drag.box) { drag.box = document.createElement("div"); drag.box.className = "dxk-rect"; document.body.appendChild(drag.box); }
    const x0 = Math.min(drag.x0, e.clientX), x1 = Math.max(drag.x0, e.clientX);
    Object.assign(drag.box.style, { left: x0 + "px", top: y0 + "px", width: Math.max(2, x1 - x0) + "px", height: (y1 - y0) + "px" });
    const hit = blocks(drag.st).filter(b => { const r = b.getBoundingClientRect(); return r.bottom > y0 && r.top < y1; });
    if (hit.length) select(drag.st, hit); else if (B.st) clear(false);
  });
  document.addEventListener("mouseup", () => { if (!drag) return; if (drag.box) drag.box.remove(); drag = null; });
  /** End block selection; with place, put the caret at the end of the last selected block. */
  function clear(place) {
    const st = B.st, last = B.sel[B.sel.length - 1]; B.st = null; B.sel = []; B.anchor = null; paint();
    if (place && st && last && last.isConnected) { const r = document.createRange(); r.selectNodeContents(last); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); st.ed.focus(); }
  }
  /** Select blocks list of editor st (anchor = where Shift extends from), drop the text selection and keep the editor focused. */
  function select(st, list, anchor) { B.st = st; B.sel = list; B.anchor = anchor || list[0]; paint(); try { getSelection().removeAllRanges(); } catch (e) { /* none */ } st.ed.focus({ preventScroll: true }); if (list[list.length - 1]) list[list.length - 1].scrollIntoView({ block: "nearest" }); }
  const mdOf = list => list.map(el => AFE.blockMd(el)).filter(x => x.trim()).join("\n\n");
  /** Block selection keys in a page editor (AFE.registerKey): Esc selects the block at the caret; with blocks selected, arrows move / extend, Ctrl+C / X / D, Delete, Alt+Shift+arrows move them, Enter or Esc go back to typing. @returns {boolean} whether it handled the key */
  function onKey(st, e) {
    if (!st.ed.closest("#viewBody .afp-seg")) return false;
    const k = e.key;
    if (B.st !== st) {
      if (k !== "Escape" || st.menu || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false;
      const s = getSelection(); const el = s && s.rangeCount ? topOf(st, s.getRangeAt(0).startContainer) : null; if (!el) return false;
      e.preventDefault(); e.stopPropagation(); select(st, [el]); return true;
    }
    const all = blocks(st); const first = B.sel[0], last = B.sel[B.sel.length - 1];
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (k === "Escape" || k === "Enter") { stop(); clear(true); return true; }
    if ((k === "ArrowUp" || k === "ArrowDown") && e.altKey && e.shiftKey) {
      stop(); if (k === "ArrowUp") { const prev = first.previousElementSibling; if (prev && !prev.classList.contains("afe-ui")) { prev.before(...B.sel); AFE.commit(st); } } else { const next = last.nextElementSibling; if (next && !next.classList.contains("afe-ui")) { next.after(...B.sel); AFE.commit(st); } }
      paint(); return true;
    }
    if (k === "ArrowUp" || k === "ArrowDown") {
      stop(); const d = k === "ArrowUp" ? -1 : 1;
      if (e.shiftKey) { const ai = all.indexOf(B.anchor); const edge = all.indexOf(B.anchor === first ? last : first); let ni = Math.max(0, Math.min(all.length - 1, edge + d)); const [a, b] = ai < ni ? [ai, ni] : [ni, ai]; select(st, all.slice(a, b + 1), B.anchor); }
      else { const i = all.indexOf(d < 0 ? first : last) + d; if (i >= 0 && i < all.length) select(st, [all[i]]); }
      return true;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (k === "c" || k === "C" || k === "x" || k === "X")) {
      stop(); DX.copy(mdOf(B.sel), (k === "x" || k === "X") ? IT("ed.cut", "Blocks cut") : IT("ed.copied", "Blocks copied")); W.lastCopy = mdOf(B.sel);
      if (k === "x" || k === "X") { const next = last.nextElementSibling || first.previousElementSibling; B.sel.forEach(x => x.remove()); AFE.commit(st); if (next && next.isConnected) select(st, [next]); else clear(false); }
      return true;
    }
    if (mod && (k === "d" || k === "D")) { stop(); const copies = B.sel.map(x => { const c = x.cloneNode(true); c.removeAttribute("data-bid"); c.querySelectorAll("[data-bid]").forEach(y => y.removeAttribute("data-bid")); return c; }); last.after(...copies); AFE.commit(st); select(st, copies); return true; }
    if (k === "Delete" || k === "Backspace") { stop(); const next = last.nextElementSibling || first.previousElementSibling; B.sel.forEach(x => x.remove()); AFE.commit(st); if (next && next.isConnected && !next.classList.contains("afe-ui")) select(st, [next]); else clear(false); return true; }
    if (mod && !e.altKey && (k === "z" || k === "Z" || k === "y" || k === "Y")) { clear(false); return false; } // undo / redo: the editor's history (js/notes/editor.js), selection ended first
    if (k === "Shift" || k === "Control" || k === "Alt" || k === "Meta" || mod) return true;
    stop(); clear(true); return true; // a typed character ends block selection without replacing anything
  }
  W.selKey = onKey; // AFE.registerKey stub at the old place in js/notes/docs-editor.js
  document.addEventListener("mousedown", e => { if (B.st && !(e.target.closest && e.target.closest("#dxk-btb"))) clear(false); }, true);
  W.sel = () => B.sel.slice();

  addStyle(`
  .dxk-bsel{background:color-mix(in srgb,var(--accent) 16%,transparent)!important;border-radius:4px;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 35%,transparent)}
  .dxk-btb{position:fixed;z-index:60;display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:6px 8px;font-size:13px}
  .dxk-btb .dxk-btn-n{color:var(--muted)}.dxk-sws{display:inline-flex;gap:2px}.dxk-sw{width:22px;height:22px;border:1px solid var(--line);border-radius:5px;background:var(--surface);font-weight:600;cursor:pointer;padding:0}
  .dxk-rect{position:fixed;z-index:59;border:1px solid var(--accent);background:color-mix(in srgb,var(--accent) 12%,transparent);pointer-events:none}
  `);
})();
