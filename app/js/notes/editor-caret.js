/* Where the caret is in the block editor (AFE._k.caret; split out of js/notes/editor.js): the editor, block and line that hold a
 * node, the first and last place for a caret inside one, and a selection saved as child indexes so that it can be put back
 * after a redraw. Everything here works on the elements it is given and keeps nothing.
 * Loaded by js/notes/editor-core.js in the Lazy group "editor", before js/notes/editor.js. Tests: test/block-editor.smoke.js,
 * test/docs-editor.smoke.js. */
(function () {
  "use strict";
  if (!globalThis.document || !globalThis.AFE || !AFE._k) return;
  const isEd = n => n && n.nodeType === 1 && n.hasAttribute && n.hasAttribute("data-afe");
  const edOf = n => { while (n && !isEd(n)) n = n.parentNode; return n || null; };
  /** Whether a node holds blocks: the editor itself, a callout or toggle body, a column or a quote. */
  const CONTAINER = n => isEd(n) || (n.classList && (n.classList.contains("afe-co-body") || n.classList.contains("afe-tg-body") || n.classList.contains("afe-col"))) || n.tagName === "BLOCKQUOTE";
  /** The selection range when it is inside the editor, else null. */
  function selRange(ed) { const s = getSelection(); if (!s || !s.rangeCount) return null; const r = s.getRangeAt(0); return ed.contains(r.startContainer) ? r : null; }
  /** Focus the editor again and put back the selection saved (st.savedRange) before a panel or menu took the focus. */
  function restoreSel(st) { st.ed.focus(); if (st.savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(st.savedRange); } }
  /** The top-level block (child of a block container) that holds a node, or null. */
  function blockOf(ed, node) { let n = node; while (n && n !== ed && !(n.parentNode && CONTAINER(n.parentNode))) n = n.parentNode; return n && n !== ed ? n : null; }
  function curBlock(st) { const r = selRange(st.ed); return r ? blockOf(st.ed, r.startContainer) : null; }
  /** The innermost text-bearing line element (p, heading, li, summary, cell, pre, quote, caption) that holds a node; a summary maps to its toggle. */
  function lineEl(ed, node) { // innermost text-bearing block: p, h, li, summary, td, pre
    let n = node; while (n && n !== ed && !(n.nodeType === 1 && /^(P|H[1-6]|LI|SUMMARY|TD|TH|PRE|BLOCKQUOTE|FIGCAPTION)$/.test(n.tagName))) n = n.parentNode;
    if (n && n.nodeType === 1 && n.tagName === "SUMMARY") return n;
    return n && n !== ed ? n : null;
  }
  const skip = c => c && c.nodeType === 1 && (c.tagName === "INPUT" || c.contentEditable === "false" || c.classList.contains("afe-tw"));
  /** Put the caret at the start or end of a node (inside its deepest text). */
  function placeCaret(node, atEnd) {
    if (!node) return; const r = document.createRange();
    if (node.nodeType === 3) r.setStart(node, atEnd ? node.length : 0);
    else {
      const t = atEnd ? deepLast(node) : deepFirst(node);
      if (t.nodeType === 3) r.setStart(t, atEnd ? t.length : 0);
      else if (t.nodeName === "BR") r.setStartBefore(t);
      else { let idx = 0; const k = t.childNodes; if (atEnd) { idx = k.length; if (idx && k[idx - 1].nodeName === "BR") idx--; } else while (idx < k.length && skip(k[idx])) idx++; r.setStart(t, idx); }
    }
    r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  /** The first caret position inside a node: its deepest first text node, skipping UI parts. */
  function deepFirst(n) {
    for (;;) { let f = n.firstChild; while (f && skip(f)) f = f.nextSibling; if (!f) return n; if (f.nodeType === 3) return f; if (f.nodeName === "BR" || /^(INPUT|IMG|HR)$/.test(f.tagName)) return n; n = f; }
  }
  /** The last caret position inside a node: its deepest last text node (a trailing <br> skipped). */
  function deepLast(n) {
    for (;;) { let l = n.lastChild; if (l && l.nodeName === "BR") l = l.previousSibling; if (!l || skip(l) || /^(IMG|HR)$/.test(l.nodeName)) return n; if (l.nodeType === 3) return l; n = l; }
  }
  /* caret ↔ path (child indexes) so history and re-renders can put the cursor back */
  function pathOf(ed, node) { const p = []; while (node && node !== ed) { const par = node.parentNode; if (!par) return null; p.unshift([...par.childNodes].indexOf(node)); node = par; } return node === ed ? p : null; }
  function nodeAt(ed, p) { let n = ed; for (const i of p || []) { if (!n.childNodes[i]) break; n = n.childNodes[i]; } return n; }
  /** The selection as node paths from the editor root, to restore after a re-render. */
  function selSnap(ed) { const r = selRange(ed); if (!r) return null; const a = pathOf(ed, r.startContainer), b = pathOf(ed, r.endContainer); return a && b ? { a, ao: r.startOffset, b, bo: r.endOffset } : null; }
  /** Restore a selection saved by selSnap (the caret at the end when it cannot be). */
  function selRestore(ed, sn) {
    if (!sn) { placeCaret(ed, true); return; }
    try { const len = n => (n.nodeType === 3 ? n.length : n.childNodes.length); const s = nodeAt(ed, sn.a), e = nodeAt(ed, sn.b); const r = document.createRange(); r.setStart(s, Math.min(sn.ao, len(s))); r.setEnd(e, Math.min(sn.bo, len(e))); const g = getSelection(); g.removeAllRanges(); g.addRange(r); } catch (e) { placeCaret(ed, true); }
  }

  AFE._k.caret = { edOf, selRange, restoreSel, blockOf, curBlock, lineEl, placeCaret, selSnap, selRestore };
})();
