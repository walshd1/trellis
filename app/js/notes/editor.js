/* Trellis block editor, the editing part (AFE.mount): the editor itself (typing, Markdown shortcuts, the slash, "@" and emoji
 * menus, inline marks, the block handle and its menu, drag and drop, find and replace, undo, paste, tables, math, media and
 * date panels), the task drawer's rich notes (attachDrawer) and the synced-edit tracking of open editors. The renderer, the
 * registries (AFE.registerSlash / registerBlock / registerPreview / registerKey / registerAt / registerBlockLink /
 * registerBlockMenu / registerLive), the Markdown preview layer and the start-up hooks stay in js/notes/editor-core.js, which
 * loads this file with js/notes/editor-tables.js as the Lazy group "editor" (always on; on first use: a page or task page, the
 * drawer's rich notes, a page peek; otherwise when the browser is idle). Behaviour modelled on AppFlowy's public documentation
 * and release notes only (AppFlowy is AGPL-3.0, no code copied).
 * Globals: adds AFE.mount, insertHTML, commit, replaceBlock, patch, liveApplied (and AFE._k.attachDrawer). Registers: document
 * selectionchange listeners. Lazy (not at start-up). Tests: test/block-editor.smoke.js, test/page-tree.smoke.js,
 * test/docs-editor.smoke.js, test/docs-embeds.smoke.js, test/wave10-ui.smoke.js, test/wave11-notes.smoke.js,
 * test/ui-extra.smoke.js. */
(function () {
  "use strict";
  if (!globalThis.document || !globalThis.AFE || !AFE._k) return;
  /* the renderer and registries of js/notes/editor-core.js (AFE._k) */
  const K = AFE._k;
  const { $1, $all, AT_HOOKS, BLOCK_TAGS, CALLOUTS, COLORS, E, EXTRA_SLASH, IT, KEY_HOOKS, LINK_HOOKS, LIVE_HOOKS, MENU_HOOKS,
    PREVIEWS, STATES, ZW, addDays, atom, attData, blocksHTML, copyOut, dateLabel, embedHTML, emptyP, figHTML,
    galleryHTML, held, highlight, hostOf, htmlToMd, inl, liveKeep, mathHTML, mdToHtml, parse, parseWhen, renderHTML,
    renderMermaid, runPreviews, sanitizeHTML, stats, textOf, todayStr, wantKatex } = K;
  /* the emoji list of the ":" menu and the callout icon picker (moved here from js/notes/editor-core.js: only the editor uses it) */
  const EMOJI = ("😀 grinning smile happy|😃 smiley smile happy|😄 smile happy joy|😁 grin|😆 laughing|😅 sweat smile|😂 joy tears laugh|🙂 slightly smiling|😉 wink|😊 blush smile|😇 innocent halo|😍 heart eyes love|🤩 star struck|😘 kiss|😋 yum|😎 sunglasses cool|🤔 thinking|🤨 raised eyebrow|😐 neutral|😴 sleeping|😌 relieved|😔 pensive|😢 cry sad|😭 sob|😤 triumph|😠 angry|😡 rage|🤯 exploding head mind blown|😱 scream|😳 flushed|🥳 partying party|🤗 hugging hug|🤫 shushing|🙄 eye roll|😬 grimacing|🤒 sick|🥱 yawning tired|👍 thumbs up yes ok like|👎 thumbs down no|👏 clap applause|🙌 raised hands hooray|🙏 pray thanks please|💪 muscle strong|👋 wave hello bye|✌️ victory peace|🤝 handshake deal|👀 eyes look|🧠 brain|❤️ heart love red|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|💔 broken heart|✨ sparkles|⭐ star|🌟 glowing star|🔥 fire hot|💯 hundred perfect|✅ check mark done yes|☑️ ballot check|✔️ heavy check|❌ cross no wrong|❗ exclamation important|❓ question|⚠️ warning|🚫 prohibited no|💡 bulb idea|📌 pushpin pin|📍 round pin location|📎 paperclip attachment|🔗 link|📝 memo note write|📄 page document|📅 calendar date|📆 tear-off calendar|⏰ alarm clock reminder|⏳ hourglass waiting|⌛ hourglass done|🕒 clock time|📊 bar chart|📈 chart up|📉 chart down|📋 clipboard|📁 folder|🗂️ dividers|🗒️ notepad|📚 books|📖 book open read|✏️ pencil|🖊️ pen|🔍 search magnifier|🔒 lock|🔓 unlock|🔑 key|🛠️ tools|⚙️ gear settings|🧩 puzzle|🎯 target goal|🏆 trophy win|🎉 tada party celebrate|🎁 gift present|🚀 rocket launch ship|✈️ airplane travel|🚗 car|🏠 house home|🏢 office building work|🌍 earth globe world|☀️ sun|🌙 moon night|⛅ cloud sun weather|🌧️ rain|❄️ snowflake cold|🌈 rainbow|🌱 seedling grow|🌸 blossom flower|🍀 clover luck|🍎 apple|🍕 pizza|☕ coffee|🍺 beer|🎂 birthday cake|🐶 dog|🐱 cat|🦄 unicorn|🐛 bug|📞 phone call|💬 speech chat comment|📧 email mail|📣 megaphone announce|🔔 bell notification|💰 money bag|💳 card payment|🛒 cart shopping|🎵 music note|🎬 clapper movie video|📷 camera photo|💻 laptop computer|📱 phone mobile|🧪 test tube experiment|🩺 stethoscope health|💊 pill medicine|🏃 running exercise|🧘 yoga meditate|😺 smiley cat|🙈 see no evil|➡️ right arrow|⬅️ left arrow|⬆️ up arrow|⬇️ down arrow|🔄 repeat cycle|➕ plus add|➖ minus|🟢 green circle|🟡 yellow circle|🔴 red circle|🔵 blue circle").split("|").map(x => { const i = x.indexOf(" "); return { e: x.slice(0, i), k: x.slice(i + 1) }; });
  /** Emoji whose keywords start with or contain the query (12 at most for a query, the whole list without). */
  function emojiMatches(q) { q = String(q || "").toLowerCase(); return EMOJI.filter(x => !q || x.k.split(" ").some(w => w.startsWith(q)) || x.k.includes(q)).slice(0, q ? 12 : 400); }
  /* ======================================================================
     THE EDITOR
     ====================================================================== */
  const HIST = new Map();   // history key → {undo, redo}; survives the drawer re-rendering the editor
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

  /** Mount the block editor on an element (AFE.mount): state, history, listeners, toolbar and live hooks; returns the editor state with its API (get / set / commit / destroy). */
  function create(ed, opts) {
    opts = opts || {};
    const key = opts.key || ed;
    const h = HIST.get(key) || { undo: [], redo: [] }; HIST.set(key, h);
    const st = { ed, opts, key, h, wrap: opts.wrap || ed.parentElement, last: null, lastT: 0, lastKind: "", menu: null, savedRange: null };
    ed.setAttribute("data-afe", "1"); ed.classList.add("afe-ed");
    st.wrap.classList.add("afe-wrap");
    if (!opts.readOnly) normalize(st);
    st.last = { html: curHTML(st), sel: null };
    STATES.set(ed, st);
    // events of an editor nested inside this one (a synced embed edited in place, js/notes/docs-views.js) are that editor's: the outer
    // editor's handlers leave them alone, so Ctrl+End, Enter or a paste there never move the caret into, or write, the host
    // page (round-3 audit fix, FULL-AFFINE B4)
    const mine = e => !e.target || edOf(e.target.nodeType === 1 ? e.target : e.target.parentNode) === ed;
    const on = (t, f, o) => { const g = e => { if (mine(e)) f(e); }; ed.addEventListener(t, g, o); (st.offs = st.offs || []).push(() => ed.removeEventListener(t, g, o)); };
    on("keydown", e => onKey(st, e));
    on("input", e => onInput(st, e));
    on("beforeinput", e => {
      const pc = st.pendCode; st.pendCode = null; if (!pc || e.inputType !== "insertText" || !e.data) return;
      const r = selRange(st.ed); if (!r || !r.collapsed || r.startContainer !== pc.n || r.startOffset !== pc.o) return;
      e.preventDefault(); const code = document.createElement("code"); code.textContent = e.data; r.insertNode(code);
      const nr = document.createRange(); nr.setStart(code.firstChild, e.data.length); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr);
      commit(st, true);
    });
    on("paste", e => onPaste(st, e));
    on("click", e => onClick(st, e));
    on("change", e => { if (e.target && e.target.type === "checkbox") { e.target.toggleAttribute("checked", e.target.checked); commit(st, true); } });
    on("focusout", () => setTimeout(() => { if (!st.ed.contains(document.activeElement) && !st.wrap.contains(document.activeElement)) { hideFloat(st); flush(st); } }, 0));
    on("focusin", () => { if (st.codeTimer) clearTimeout(st.codeTimer); });
    const mm = e => onHover(st, e); st.wrap.addEventListener("mousemove", mm); st.offs.push(() => st.wrap.removeEventListener("mousemove", mm));
    const ml = () => { if (st.hb && !st.dragging) st.hb.hidden = true; }; st.wrap.addEventListener("mouseleave", ml); st.offs.push(() => st.wrap.removeEventListener("mouseleave", ml));
    const uiClick = e => onUiClick(st, e); st.wrap.addEventListener("click", uiClick); st.offs.push(() => st.wrap.removeEventListener("click", uiClick));
    const uiDown = e => { const t = e.target; if (t.closest && t.closest(".afe-float, .afe-pop, .afe-hb, .afe-tbar, .afe-ibar, .afe-find, .afe-count") && !/^(INPUT|SELECT|TEXTAREA|LABEL)$/.test(t.tagName) && !t.closest("label")) e.preventDefault(); if (t.closest && t.closest(".afe-grip")) startDrag(st, e); if (t.classList && t.classList.contains("afe-turn")) { const r = selRange(st.ed); st.turnRange = r ? r.cloneRange() : null; } };
    st.wrap.addEventListener("mousedown", uiDown); st.offs.push(() => st.wrap.removeEventListener("mousedown", uiDown));
    const uiKey = e => onUiKey(st, e); st.wrap.addEventListener("keydown", uiKey); st.offs.push(() => st.wrap.removeEventListener("keydown", uiKey));
    const uiInput = e => { if (e.target.classList && e.target.classList.contains("afe-find-q")) findRun(st); }; st.wrap.addEventListener("input", uiInput); st.offs.push(() => st.wrap.removeEventListener("input", uiInput));
    const uiChange = e => onUiChange(st, e); st.wrap.addEventListener("change", uiChange); st.offs.push(() => st.wrap.removeEventListener("change", uiChange));
    afterRender(st);
    updateCount(st);
    return st;
  }
  function destroy(st) { (st.offs || []).forEach(f => f()); STATES.delete(st.ed); $all(".afe-ui", st.wrap).forEach(x => x.remove()); }

  /** Light clean-up after edits: stray text at the top level goes into a paragraph; to-do items always have their checkbox. */
  function normalize(st) {
    const ed = st.ed;
    if (!ed.firstChild || (ed.childNodes.length === 1 && ed.firstChild.nodeName === "BR")) { ed.innerHTML = emptyP(); return; }
    [...ed.childNodes].forEach(n => { if (n.nodeType === 3 && n.nodeValue.trim()) { const p = document.createElement("p"); p.dir = "auto"; n.replaceWith(p); p.appendChild(n); } });
    ed.querySelectorAll("li.ux-task").forEach(li => { if (!li.querySelector(":scope > input[type=checkbox]")) { const cb = document.createElement("input"); cb.type = "checkbox"; li.insertBefore(cb, li.firstChild); } });
    ed.querySelectorAll(":scope > div:not([class]):not([data-md])").forEach(d => { if (![...d.children].some(c => BLOCK_TAGS.test(c.tagName))) { const p = document.createElement("p"); p.dir = "auto"; while (d.firstChild) p.appendChild(d.firstChild); d.replaceWith(p); } });
    ed.querySelectorAll("[style]").forEach(x => { if (!x.closest(".afe-fig, .afe-atom, .afe-mermaid, .afe-ext, .afe-pv, math, .katex, svg") && !(x.tagName === "TD" || x.tagName === "TH") && !x.dataset.w) x.removeAttribute("style"); });
    ed.querySelectorAll("span:not([class]):not([data-md])").forEach(sp => { if (!sp.attributes.length) sp.replaceWith(...sp.childNodes); });
    ed.querySelectorAll("font").forEach(f => f.replaceWith(...f.childNodes));
    const last = ed.lastElementChild; if (last && (last.contentEditable === "false" || /^(TABLE|HR|DETAILS)$/.test(last.tagName) || last.classList.contains("afe-code") || last.classList.contains("afe-callout") || last.classList.contains("afe-cols"))) ed.insertAdjacentHTML("beforeend", emptyP());
  }
  /** After the editor's HTML changed: previews, Mermaid diagrams, math and the extension blocks' after-render hooks. */
  function afterRender(st) {
    runPreviews(st.ed, "edit");
    $all(".afe-mermaid", st.ed).forEach(m => { const code = m.parentElement && $1("pre", m.parentElement); const src = code ? textOf(code) : m.dataset.src; if (m.dataset.done === src) return; m.dataset.done = src; renderMermaid(m, src); });
    if (st.ed.querySelector(".afe-math, .afe-imath") && !window.katex) wantKatex();
  }

  /* ---------- history ---------- */
  /* The block selection of js/notes/docs-editor.js paints a class (dxk-bsel) on the selected blocks, and taking it off leaves
     an empty class attribute: neither is an edit. History compares and stores the editor's HTML without them, so the undo
     step a command records while blocks are selected (align, colour, turn into) is taken back by the first Ctrl+Z
     (FULL-ANYTYPE round-10 bug: aligning a block selection, then Ctrl+Z did nothing). */
  const bare = h => h.replace(/ class="(?:dxk-bsel)?"/g, "").replace(/ dxk-bsel(?=[ "])|(?<=class=")dxk-bsel /g, "");
  /** The editor's HTML as history sees it (block-selection marks left out). */
  const curHTML = st => bare(st.ed.innerHTML);
  function snapshot(st) { return { html: curHTML(st), sel: selSnap(st.ed) }; }
  /** Record a change: the state before it goes on the undo stack when a new typing group starts (pause > 500 ms, a
   *  different kind of edit, or a forced boundary for commands). Then save. */
  function commit(st, force, kind) {
    const now = Date.now(); const html = curHTML(st);
    if (st.last && st.last.html !== html) {
      if (force || now - st.lastT > 500 || now - (st.groupT || 0) > 4000 || (kind || "") !== st.lastKind || !st.h.undo.length) { st.h.undo.push(st.last); st.groupT = now; if (st.h.undo.length > 200) st.h.undo.shift(); }
      st.h.redo.length = 0;
    }
    st.lastT = force ? 0 : now; st.lastKind = force ? "" : kind || "";
    st.last = snapshot(st);
    change(st);
  }
  /** The editor changed: live hooks, Markdown recomputed, the word count and onChange. */
  function change(st) { if (st.hb && !st.dragging) st.hb.hidden = true; LIVE_HOOKS.forEach(h => { try { if (h.change) h.change(st); } catch (e) { console.error(e); } }); const md = htmlToMd(st.ed); st.h.md = md; updateCount(st); if (st.opts.onChange) { try { st.opts.onChange(md); } catch (e) { console.error(e); } } if (st.find) findRun(st, true); }
  const flush = st => { if (st.last && st.last.html !== curHTML(st)) commit(st, true); };
  /** Undo (or redo) one step of the editor's history, keeping the caret. */
  function undo(st, redo) {
    const from = redo ? st.h.redo : st.h.undo, to = redo ? st.h.undo : st.h.redo;
    if (st.last && st.last.html !== curHTML(st)) { st.h.undo.push(st.last); st.last = snapshot(st); if (!redo) st.h.redo.length = 0; }
    const s = from.pop(); if (!s) return false;
    to.push(snapshot(st)); st.ed.innerHTML = s.html; selRestore(st.ed, s.sel); st.last = { html: s.html, sel: s.sel }; st.lastT = 0; st.lastKind = "";
    afterRender(st); change(st); return true;
  }
  document.addEventListener("selectionchange", () => { const a = document.activeElement; const st = a && STATES.get(a); if (!st) return; if (st.last && st.last.html === curHTML(st)) st.last.sel = selSnap(st.ed); floatSoon(st); });

  /* ---------- keyboard ---------- */
  const mod = e => (e.ctrlKey || e.metaKey) && !e.altKey;
  /** Ctrl+Alt+digit: turn the block into DIGIT_TURN's kind; a callout stays one. */
  function turnByDigit(st, digit) {
    const k = DIGIT_TURN[digit]; if (k !== "callout") { turnInto(st, k); return; }
    const b = curBlock(st); if (!(b && b.classList && b.classList.contains("afe-callout"))) turnInto(st, "callout");
  }
  /** Ctrl (or Cmd) shortcuts by key, "shift+" before it with Shift held. */
  const SHORTCUTS = {
    __proto__: null,
    z: st => undo(st, false), "shift+z": st => undo(st, true), y: st => undo(st, true), "shift+y": st => undo(st, true),
    b: st => exec(st, "bold"), i: st => exec(st, "italic"), u: st => exec(st, "underline"), "shift+s": st => exec(st, "strikeThrough"),
    e: toggleCode, "shift+h": st => applyColor(st, "bg", "yellow"), k: st => openLink(st), f: st => openFind(st, false), h: st => openFind(st, true),
  };
  /** What a key with modifiers does to the editor: a shortcut, Alt+Shift+arrows move the block, Ctrl+Alt+digit turns it; null: nothing. */
  function shortcutOf(e, k) {
    if (mod(e)) return SHORTCUTS[(e.shiftKey ? "shift+" : "") + k];
    if (!e.altKey) return null;
    if (e.shiftKey) return e.key === "ArrowUp" || e.key === "ArrowDown" ? st => moveBlock(st, curBlock(st), e.key === "ArrowUp" ? -1 : 1) : null;
    return (e.ctrlKey || e.metaKey) && /^[0-9]$/.test(e.key) ? st => turnByDigit(st, +e.key) : null;
  }
  /** Ctrl+Home / Ctrl+End in an editor nested in another (a synced embed edited in place): the browser would go to the start
   *  or end of the outer editor and the next typing into the host page (round-3 audit fix, FULL-AFFINE B4). */
  const isNestedEdge = (st, e, k) => mod(e) && !e.shiftKey && (k === "end" || k === "home") && st.ed.parentNode && edOf(st.ed.parentNode);
  /** Whether a registered key hook (AFE.registerKey) handled the key. */
  function hookTook(st, e) {
    for (const f of KEY_HOOKS) { try { if (f(st, e)) return true; } catch (x) { console.error(x); } }
    return false;
  }
  /** Tab, Enter, Backspace and Escape. */
  function onEditKey(st, e, stop) {
    if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.defaultPrevented) { e.stopPropagation(); return; } // table cells: js/notes/editor-tables.js (pages) and js/tasks/rich-notes.js (task notes) move between cells
      stop(); tab(st, e.shiftKey);
    } else if (e.key === "Escape") { if (hideFloat(st)) stop(); } else if (e.isComposing) return;
    else if (e.key === "Enter") { if (enter(st, e)) stop(); } else if (e.key === "Backspace") { if (backspace(st)) stop(); }
  }
  /** The editor's keydown handler: menus, find, block selection, formatting shortcuts, Enter / Backspace / Tab, turn-into and markdown shortcuts. */
  function onKey(st, e) {
    if (st.opts.readOnly) return;
    const k = (e.key || "").toLowerCase();
    if (isNestedEdge(st, e, k)) { e.preventDefault(); placeCaret(st.ed, k === "end"); return; }
    if (st.menu && menuKey(st, e)) return;
    if (hookTook(st, e)) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); }, run = shortcutOf(e, k);
    if (run) { stop(); run(st); } else onEditKey(st, e, stop);
  }
  function exec(st, cmd) { st.ed.focus(); document.execCommand(cmd); commit(st, true); }
  /** Toggle inline code on the selection (or unwrap the code it is in). */
  function toggleCode(st) {
    const r = selRange(st.ed); if (!r) return; const s = getSelection();
    const inCode = (() => { let n = r.startContainer; while (n && n !== st.ed) { if (n.nodeName === "CODE") return n; n = n.parentNode; } return null; })();
    if (inCode && r.collapsed) { let after = inCode.nextSibling; if (!after || after.nodeType !== 3) { after = document.createTextNode("\u200b"); inCode.after(after); } else if (after.nodeValue[0] !== "\u200b") after.nodeValue = "\u200b" + after.nodeValue; const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true); s.removeAllRanges(); s.addRange(nr); return; }
    if (inCode) { inCode.replaceWith(...inCode.childNodes); commit(st, true); return; }
    const code = document.createElement("code");
    if (r.collapsed) { st.pendCode = { n: r.startContainer, o: r.startOffset }; return; } // the next typed text starts an inline code span (see beforeinput)
    else { code.textContent = r.toString(); r.deleteContents(); r.insertNode(code); const nr = document.createRange(); nr.setStartAfter(code); nr.collapse(true); s.removeAllRanges(); s.addRange(nr); }
    commit(st, true);
  }
  /** The text of a line element before the range start. */
  const textBefore = (el, r) => { const x = document.createRange(); try { x.setStart(el, 0); x.setEnd(r.startContainer, r.startOffset); } catch (e) { return ""; } return x.toString().replace(/\u00a0/g, " ").replace(ZW, ""); };
  /** The text of a line element after the range end. */
  const textAfter = (el, r) => { const x = document.createRange(); try { x.setStart(r.endContainer, r.endOffset); x.setEnd(el, el.childNodes.length); } catch (e) { return ""; } return x.toString().replace(ZW, ""); };
  const isEmptyLine = el => !el.textContent.replace(ZW, "").replace(/\u00a0/g, " ").trim() && !el.querySelector("img, .afe-atom, hr");
  /** Enter: split the line (lists continue, empty items exit, headings end, code and quotes keep going); false when the browser should handle it. */
  function enter(st, e) {
    const r = selRange(st.ed); if (!r) return false;
    const line = lineEl(st.ed, r.startContainer);
    if (!line) return false;
    const pre = line.closest("pre");
    if (pre) { // code block: newline; Enter on a trailing empty line twice leaves the block
      if (e.shiftKey || e.ctrlKey) { exitAfter(st, pre.closest(".afe-code") || pre); return true; }
      const before = textBefore(pre, r), all = textOf(pre).replace(/\n$/, "");
      if (before.length >= all.length && /\n\n$/.test(before + "\n") && before.endsWith("\n") && all.endsWith("\n")) { const c = pre.querySelector("code") || pre; c.textContent = all.replace(/(?<!\n)\n+$/, ""); exitAfter(st, pre.closest(".afe-code") || pre); return true; }
      if (!r.collapsed) r.deleteContents();
      const tn = document.createTextNode("\n" + (before.length >= all.length && !all.endsWith("\n") ? "\n" : "")); r.insertNode(tn);
      const nr = document.createRange(); nr.setStart(tn, 1); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr);
      commit(st, false, "type"); codeSoon(st, pre); return true;
    }
    if (e.shiftKey) return false;
    if (line.tagName === "SUMMARY") { const d = line.parentElement; d.open = true; let body = $1(":scope > .afe-tg-body", d); if (!body) { body = document.createElement("div"); body.className = "afe-tg-body"; d.appendChild(body); } const f = body.firstElementChild; if (f && f.tagName === "P" && isEmptyLine(f)) { placeCaret(f); commit(st, true); return true; } const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; body.insertBefore(p, body.firstChild); placeCaret(p); commit(st, true); return true; }
    const txt = line.textContent.replace(ZW, "").replace(/\u00a0/g, " ");
    if (line.tagName === "P" && /^\s*-{3,}\s*$/.test(txt)) { const hr = document.createElement("hr"); const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; line.replaceWith(hr); hr.after(p); placeCaret(p); commit(st, true); return true; }
    let m;
    if (line.tagName === "P" && (m = /^\s*```\s*(?!\s)([\w+#.-]*)\s*$/.exec(txt))) { insertCode(st, m[1], line); return true; }
    if (line.tagName === "P" && (m = /^\s*\$\$\s*$/.exec(txt))) { line.innerHTML = "<br>"; placeCaret(line); insertMath(st); return true; }
    if (line.tagName === "LI") {
      const li = line;
      if (isEmptyLine(li)) { outdentOrExit(st, li); return true; }
      if (li.classList.contains("ux-task")) { splitTask(st, li, r); return true; }
      return false;
    }
    // leave a callout, toggle body, column or quote with Enter on an empty last paragraph
    if (line.tagName === "P" && isEmptyLine(line) && !line.nextElementSibling) {
      const box = line.parentElement; const outer = box && (box.classList.contains("afe-co-body") ? box.parentElement : box.classList.contains("afe-tg-body") ? box.parentElement : box.tagName === "BLOCKQUOTE" ? box : null);
      if (outer && line.previousElementSibling) { line.remove(); exitAfter(st, outer); return true; }
    }
    if (line.tagName === "BLOCKQUOTE" && isEmptyLine(line)) { const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; line.replaceWith(p); placeCaret(p); commit(st, true); return true; }
    if (/^H[1-6]$/.test(line.tagName) && !textAfter(line, r).trim()) { const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; line.after(p); placeCaret(p); commit(st, true); return true; }
    return false;
  }
  function exitAfter(st, block) { const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; block.after(p); placeCaret(p); commit(st, true); }
  /** Split a to-do or list item at the caret into two items (the tail and any sub-list move to the new one). */
  function splitTask(st, li, r) {
    const tail = document.createRange(); tail.setStart(r.endContainer, r.endOffset);
    const sub = li.querySelector(":scope > ul, :scope > ol"); if (sub) tail.setEndBefore(sub); else tail.setEnd(li, li.childNodes.length);
    if (!r.collapsed) r.deleteContents();
    const frag = tail.extractContents();
    const nli = document.createElement("li"); nli.className = "ux-task"; const cb = document.createElement("input"); cb.type = "checkbox";
    if (!frag.textContent.replace(/[\u200b\s]/g, "") && !frag.querySelector("img,.afe-atom")) while (frag.firstChild) frag.removeChild(frag.firstChild);
    nli.appendChild(cb); nli.appendChild(frag);
    const f0 = cb.nextSibling; if (f0 && f0.nodeType === 3) f0.nodeValue = f0.nodeValue.replace(/^[ \u00a0]+/, "");
    if (!nli.textContent.trim() && !nli.querySelector("img")) nli.appendChild(document.createElement("br"));
    if (sub) nli.appendChild(sub);
    if (!li.textContent.trim()) li.appendChild(document.createElement("br"));
    li.after(nli); placeCaret(nli);
    commit(st, true);
  }
  /** An empty list item: outdent it, or at top level turn it into a paragraph after the list. */
  function outdentOrExit(st, li) {
    const list = li.parentElement; const parentLi = list.parentElement && list.parentElement.tagName === "LI" ? list.parentElement : null;
    if (parentLi) { outdent(st, li); return; }
    const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>";
    const after = [...list.children].slice([...list.children].indexOf(li) + 1);
    li.remove();
    if (after.length) { const nl = document.createElement(list.tagName); after.forEach(x => nl.appendChild(x)); list.after(nl); }
    list.after(p); if (!list.children.length) list.remove();
    placeCaret(p); commit(st, true);
  }
  /** Tab / Shift+Tab: indent or outdent list items (in a table, move between cells; in code, insert or remove spaces). */
  function tab(st, shift) {
    const r = selRange(st.ed); if (!r) return;
    const line = lineEl(st.ed, r.startContainer);
    if (line && line.closest("pre")) { if (!shift) { const tn = document.createTextNode("  "); r.deleteContents(); r.insertNode(tn); const nr = document.createRange(); nr.setStartAfter(tn); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); commit(st, false, "type"); } return; }
    let li = line && line.tagName === "LI" ? line : line && line.closest && line.closest("li");
    if (li && st.ed.contains(li)) { if (shift) outdent(st, li); else indent(st, li); return; }
    if (!shift && line && line.tagName === "P") { // nest a paragraph under the list above it
      const prev = line.previousElementSibling;
      if (prev && /^(UL|OL)$/.test(prev.tagName)) { const nli = document.createElement("li"); while (line.firstChild) nli.appendChild(line.firstChild); const host = prev.lastElementChild; let sub = host && host.querySelector(":scope > ul, :scope > ol"); if (!sub && host) { sub = document.createElement(prev.tagName); host.appendChild(sub); } (sub || prev).appendChild(nli); line.remove(); placeCaret(nli, true); commit(st, true); }
    }
  }
  /** Indent a list item under the item before it. */
  function indent(st, li) {
    const prev = li.previousElementSibling; if (!prev || prev.tagName !== "LI") return;
    const snap = selSnapRel(li);
    let sub = [...prev.children].reverse().find(c => /^(UL|OL)$/.test(c.tagName));
    if (!sub) { sub = document.createElement(li.parentElement.tagName); prev.appendChild(sub); }
    sub.appendChild(li); restoreRel(li, snap); commit(st, true);
  }
  /** Outdent a list item (at top level it becomes a paragraph). */
  function outdent(st, li) {
    const list = li.parentElement; const parentLi = list.parentElement && list.parentElement.tagName === "LI" ? list.parentElement : null;
    if (!parentLi) { // top level: becomes a paragraph
      if (li.classList.contains("ux-task")) { const cb = li.querySelector(":scope > input"); if (cb) cb.remove(); li.classList.remove("ux-task"); if (!li.className) li.removeAttribute("class"); commit(st, true); return; }
      outdentOrExit(st, li); const p = curBlock(st); if (p && p.tagName === "P") { /* keep the text */ } return;
    }
    const snap = selSnapRel(li);
    const after = [...list.children].slice([...list.children].indexOf(li) + 1);
    if (after.length) { let sub = [...li.children].find(c => /^(UL|OL)$/.test(c.tagName)); if (!sub) { sub = document.createElement(list.tagName); li.appendChild(sub); } after.forEach(x => sub.appendChild(x)); }
    parentLi.after(li); if (!list.children.length) list.remove();
    restoreRel(li, snap); commit(st, true);
  }
  /** The caret as (node, offset), to restore after moving an element. */
  function selSnapRel(el) { const r = getSelection().rangeCount ? getSelection().getRangeAt(0) : null; return r ? { n: r.startContainer, o: r.startOffset } : null; }
  /** Restore a caret saved by selSnapRel (end of el when the node is gone). */
  function restoreRel(el, sn) { if (!sn || !document.contains(sn.n)) { placeCaret(el, true); return; } const r = document.createRange(); r.setStart(sn.n, Math.min(sn.o, sn.n.nodeType === 3 ? sn.n.length : sn.n.childNodes.length)); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); }
  /** Backspace at the start of a line: join it with the line before, outdent list items, turn special blocks back into paragraphs; false to let the browser act. */
  function backspace(st) {
    const r = selRange(st.ed); if (!r || !r.collapsed) return false;
    const line = lineEl(st.ed, r.startContainer); if (!line || line.closest("pre")) return false;
    if (textBefore(line, r).length) return false;
    if (/^H[1-6]$/.test(line.tagName) || (line.tagName === "BLOCKQUOTE" && !line.querySelector("p"))) { turnEl(st, line, "p"); return true; }
    if (line.tagName === "LI" && line.classList.contains("ux-task")) { const cb = line.querySelector(":scope > input"); if (cb) cb.remove(); line.classList.remove("ux-task"); if (!line.className) line.removeAttribute("class"); const f = line.firstChild; if (f && f.nodeType === 3) f.nodeValue = f.nodeValue.replace(/^[ \u00a0]/, ""); placeCaret(line); commit(st, true); return true; }
    if (line.tagName === "P") {
      const box = line.parentElement; const first = !line.previousElementSibling;
      if (first && box && (box.classList.contains("afe-co-body") || box.classList.contains("afe-tg-body") || box.tagName === "BLOCKQUOTE")) { // unwrap the container
        const outer = box.tagName === "BLOCKQUOTE" ? box : box.parentElement; const kids = [...box.childNodes]; outer.after(...kids); outer.remove(); placeCaret(line); commit(st, true); return true;
      }
      const prev = line.previousElementSibling;
      if (prev && (prev.contentEditable === "false" || prev.tagName === "HR")) { if (isEmptyLine(line)) { line.remove(); } prev.remove(); const n = line.isConnected ? line : null; if (n) placeCaret(n); commit(st, true); return true; }
    }
    return false;
  }

  /* ---------- input: Markdown shortcuts, menus, clean-up ---------- */
  function onInput(st, e) {
    const kind = /^delete/.test(e.inputType || "") ? "del" : e.inputType === "insertText" || e.inputType === "insertCompositionText" ? "type" : e.inputType || "type";
    if (e.inputType === "insertText" && e.data === " ") mdShortcut(st);
    if (e.inputType === "insertParagraph" || e.inputType === "insertFromPaste" || e.inputType === "insertText" && !st.ed.firstElementChild) normalize(st);
    if (e.inputType === "insertParagraph") { const r = selRange(st.ed); const li = r && lineEl(st.ed, r.startContainer); if (li && li.tagName === "LI" && li.classList.contains("ux-task")) { const cb = li.querySelector(":scope > input"); if (cb) cb.checked = false; } }
    const r = selRange(st.ed); const pre = r && r.startContainer.parentElement && r.startContainer.parentElement.closest && r.startContainer.parentElement.closest("pre"); if (pre && st.ed.contains(pre)) codeSoon(st, pre);
    triggerMenus(st, e);
    commit(st, false, kind);
  }
  /** Markdown shortcuts typed at the start of a line (# , - , 1. , [] , > , ``` , --- , $$ …) and inline ones (**bold**, `code`), turning the line into its block. */
  function mdShortcut(st) {
    const r = selRange(st.ed); if (!r || !r.collapsed) return false;
    const node = r.startContainer; if (node.nodeType !== 3) return false;
    const line = lineEl(st.ed, node); if (!line || line.closest("pre")) return false;
    const before = textBefore(line, r);
    const blockRules = [[/^# $/, "h1"], [/^## $/, "h2"], [/^### $/, "h3"], [/^#### $/, "h4"], [/^##### $/, "h5"], [/^###### $/, "h6"], [/^\*\*\* $/, "dots"], [/^[-*+] $/, "ul"], [/^1[.)] $/, "ol"], [/^> $/, "quote"], [/^" $/, "quote"], [/^\[ ?\] $/, "todo"], [/^\[[xX]\] $/, "todox"], [/^>> $/, "toggle"], [/^-{3,} $/, "hr"], [/^```([\w+#.-]*) $/, "code"], [/^\$\$ $/, "math"]];
    for (const [re, kind] of blockRules) {
      const m = re.exec(before); if (!m) continue;
      if (line.tagName === "LI" && !/todo/.test(kind)) continue;
      if (line.tagName !== "P" && line.tagName !== "LI" && !/^H/.test(line.tagName)) continue;
      const del = document.createRange(); del.setStart(line, 0); del.setEnd(r.startContainer, r.startOffset); del.deleteContents();
      if (!line.textContent && !line.querySelector("br,img,.afe-atom")) line.appendChild(document.createElement("br"));
      placeCaret(line);
      if (kind === "hr" || kind === "dots") { const hr = document.createElement("hr"); if (kind === "dots") hr.className = "afe-dots"; line.before(hr); if (isEmptyLine(line)) { /* keep the paragraph for typing */ } commit(st, true); }
      else if (kind === "code") insertCode(st, m[1], line);
      else if (kind === "math") insertMath(st);
      else if (kind === "todox") { turnInto(st, "todo"); const li = lineEl(st.ed, getSelection().anchorNode); const cb = li && li.querySelector("input"); if (cb) cb.checked = true; }
      else turnInto(st, kind);
      return true;
    }
    const txt = node.nodeValue.slice(0, r.startOffset).replace(/\u00a0/g, " ");
    const m = /(\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|==([^=\n]+)==|`([^`\n]+)`|(^|[^*\w])\*([^*\s](?:[^*\n]*[^*\s])?)\*|(^|[^\w$\\])\$([^\s$](?:[^$\n]*[^\s$])?)\$) $/.exec(txt);
    if (!m) return false;
    const lead = m[6] != null ? m[6] : m[8] != null ? m[8] : "";
    const start = m.index + lead.length; const end = r.startOffset;
    let el;
    if (m[2]) { el = document.createElement("strong"); el.textContent = m[2]; }
    else if (m[3]) { el = document.createElement("del"); el.textContent = m[3]; }
    else if (m[4]) { el = document.createElement("mark"); el.textContent = m[4]; }
    else if (m[5]) { el = document.createElement("code"); el.textContent = m[5]; }
    else if (m[7]) { el = document.createElement("em"); el.textContent = m[7]; }
    else if (m[9]) { const t = document.createElement("template"); t.innerHTML = atom("$" + m[9] + "$", "afe-imath", mathHTML(m[9], false)); el = t.content.firstChild; }
    if (!el) return false;
    const rest = node.nodeValue.slice(end);
    const beforeTxt = node.nodeValue.slice(0, start);
    const after = document.createTextNode("\u00a0" + rest);
    node.nodeValue = beforeTxt; node.after(el); el.after(after);
    const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr);
    return true;
  }

  /* ---------- block conversion ("Turn into") ---------- */
  const DIGIT_TURN = ["p", "h1", "h2", "h3", "quote", "callout", "todo", "ul", "ol", "toggle"]; // Ctrl+Alt+0 … 9
  const TURN = [["p", "Text"], ["h1", "Heading 1"], ["h2", "Heading 2"], ["h3", "Heading 3"], ["h4", "Heading 4"], ["h5", "Heading 5"], ["h6", "Heading 6"], ["ul", "Bulleted list"], ["ol", "Numbered list"], ["todo", "To-do list"], ["toggle", "Toggle list"], ["quote", "Quote"], ["callout", "Callout"], ["code", "Code block"]];
  const turnLabel = k => IT("slash." + (k === "p" ? "text" : k), (TURN.find(x => x[0] === k) || [k, k])[1]);
  /** The inline content of a line element as a fragment (checkbox and nested lists left out). */
  function inlineOf(el) { // inline content nodes of a line element (no checkbox, no nested lists)
    const frag = document.createDocumentFragment();
    [...el.childNodes].forEach(c => { if (c.nodeType === 1 && (/^(UL|OL|INPUT)$/.test(c.tagName) || c.classList.contains("afe-tw"))) return; if (c.nodeType === 1 && c.classList.contains("afe-sum")) { [...c.childNodes].forEach(x => frag.appendChild(x.cloneNode(true))); return; } frag.appendChild(c.cloneNode(true)); });
    const f = frag.firstChild; if (f && f.nodeType === 3) f.nodeValue = f.nodeValue.replace(/^[ \u00a0]+/, "");
    while (frag.lastChild && (frag.lastChild.nodeName === "BR" || (frag.lastChild.nodeType === 3 && !frag.lastChild.nodeValue))) frag.removeChild(frag.lastChild);
    return frag;
  }
  /** Put text that stands in the page without a paragraph (what a browser can leave after a large delete) into one, the
   *  selection r where it was → the paragraph. */
  function wrapText(r, text) {
    const at = r.startContainer === text ? [r.startOffset, r.endContainer === text ? r.endOffset : text.length] : null;
    const p = document.createElement("p"); p.dir = "auto"; text.replaceWith(p); p.append(text);
    if (at) { r.setStart(text, at[0]); r.setEnd(text, at[1]); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    return p;
  }
  /** Turn the line (or block) at the caret into another kind. */
  function turnInto(st, kind) {
    const r = selRange(st.ed); let line = r ? lineEl(st.ed, r.startContainer) : null;
    if (!line) line = curBlock(st);
    if (line && line.nodeType === 3) line = wrapText(r, line);
    if (!line || line.closest("pre") || /^(TD|TH|FIGCAPTION)$/.test(line.tagName)) return;
    turnEl(st, line, kind);
  }
  /** Turn a line element into another block kind (paragraph, heading, list, to-do, quote, callout, toggle, code), keeping its text, metadata and caret offset. */
  function turnEl(st, line, kind) {
    const off = (() => { const r = selRange(st.ed); return r && line.contains(r.startContainer) ? textBefore(line, r).length : null; })();
    const content = inlineOf(line); const sub = line.tagName === "LI" ? line.querySelector(":scope > ul, :scope > ol") : null;
    let unit = line;
    if (line.tagName === "SUMMARY") unit = line.parentElement;
    if (line.tagName === "LI") { // take the item out of its list
      const list = line.parentElement; const after = [...list.children].slice([...list.children].indexOf(line) + 1);
      if (["ul", "ol", "todo"].includes(kind)) { // stay a list item; just change the list type / checkbox
        const want = kind === "ol" ? "OL" : "UL";
        line.classList.toggle("ux-task", kind === "todo"); if (!line.className) line.removeAttribute("class");
        const cb = line.querySelector(":scope > input[type=checkbox]"); if (kind === "todo" && !cb) { const c = document.createElement("input"); c.type = "checkbox"; line.insertBefore(c, line.firstChild); } if (kind !== "todo" && cb) { if (cb.nextSibling && cb.nextSibling.nodeType === 3) cb.nextSibling.nodeValue = cb.nextSibling.nodeValue.replace(/^[ \u00a0]/, ""); cb.remove(); }
        if (list.tagName !== want) { const before = [...list.children].slice(0, [...list.children].indexOf(line)); const nl = document.createElement(want); nl.appendChild(line); if (before.length) list.after(nl); else list.before(nl); if (after.length) { const rest = document.createElement(list.tagName); after.forEach(x => rest.appendChild(x)); nl.after(rest); } if (!list.children.length) list.remove(); }
        placeAt(st, line, off); commit(st, true); return;
      }
      const marker = document.createComment("afe");
      if (after.length) { const rest = document.createElement(list.tagName); after.forEach(x => rest.appendChild(x)); list.after(rest); }
      list.after(marker); line.remove(); if (!list.children.length) list.remove();
      const el = buildBlock(kind, content); keepMeta(line, el); marker.replaceWith(el); if (sub) el.after(sub);
      placeAt(st, el, off); commit(st, true); return;
    }
    if (line.tagName === "BLOCKQUOTE" && line.querySelector("p")) unit = line;
    const par = line.parentElement; // the only paragraph of a quote or callout: the whole box changes (Ctrl+Alt+0 after Ctrl+Alt+4)
    if (line.tagName === "P" && par && par.parentElement === st.ed && par.tagName === "BLOCKQUOTE" && par.children.length === 1) unit = par;
    if (line.tagName === "P" && par && par.classList.contains("afe-co-body") && par.children.length === 1 && par.parentElement.parentElement === st.ed) unit = par.parentElement;
    const el = buildBlock(kind, content); keepMeta(line, el);
    unit.replaceWith(el); placeAt(st, el, off); commit(st, true);
  }
  /** Copy a block's id, direction and alignment from the old element to the element that replaces it. */
  function keepMeta(from, el) {
    const bid = from.dataset && from.dataset.bid; const dir = from.getAttribute && from.getAttribute("dir");
    const t = el.tagName === "DETAILS" ? $1(".afe-sum", el) && el : el.tagName === "BLOCKQUOTE" || el.classList.contains("afe-callout") ? $1("p", el) : /^(UL|OL)$/.test(el.tagName) ? $1("li", el) : el;
    if (!t) return; if (bid && t.tagName !== "DETAILS") t.dataset.bid = bid; if (dir && dir !== "auto") t.setAttribute("dir", dir);
    const al = from.dataset && from.dataset.align; if (al && /^(P|H[1-6])$/.test(t.tagName)) t.dataset.align = al;
  }
  /** A new block element of a kind with the given inline content. */
  function buildBlock(kind, content) {
    const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
    const fill = (e, c) => { e.appendChild(c); if (!e.textContent.trim() && !e.querySelector("img,.afe-atom")) e.appendChild(document.createElement("br")); return e; };
    let el;
    if (/^h[1-6]$/.test(kind)) el = fill(mk(kind), content);
    else if (kind === "p") { el = fill(mk("p"), content); el.dir = "auto"; }
    else if (kind === "quote") { el = mk("blockquote"); const p = fill(mk("p"), content); p.dir = "auto"; el.appendChild(p); }
    else if (kind === "ul" || kind === "ol" || kind === "todo") { el = mk(kind === "ol" ? "ol" : "ul"); const li = mk("li", kind === "todo" ? "ux-task" : ""); if (!li.className) li.removeAttribute("class"); if (kind === "todo") { const cb = document.createElement("input"); cb.type = "checkbox"; li.appendChild(cb); } fill(li, content); el.appendChild(li); }
    else if (kind === "toggle" || /^toggleh[1-3]$/.test(kind)) { el = mk("details", "afe-toggle"); el.open = true; if (kind !== "toggle") el.dataset.h = kind.slice(-1); el.innerHTML = `<summary><span class="afe-tw" contenteditable="false" data-afe-cmd="tg-flip" role="button" tabindex="-1" aria-label="${E(IT("toggleOpen", "Show or hide"))}"></span><span class="afe-sum"></span></summary><div class="afe-tg-body">${emptyP()}</div>`; fill($1(".afe-sum", el), content); }
    else if (kind === "callout") { el = mk("div", "afe-callout"); el.dataset.kind = "note"; el.dataset.emoji = CALLOUTS.note; el.innerHTML = `<span class="afe-co-ic" contenteditable="false" data-afe-cmd="co-menu" role="button" tabindex="-1" aria-label="${E(IT("calloutIcon", "Callout icon and colour"))}">${CALLOUTS.note}</span><div class="afe-co-body"></div>`; const p = fill(mk("p"), content); p.dir = "auto"; $1(".afe-co-body", el).appendChild(p); }
    else if (kind === "code") { const d = document.createElement("div"); d.textContent = ""; d.appendChild(content); const t = document.createElement("template"); t.innerHTML = blocksHTML([{ t: "code", lang: "", text: d.textContent }], "edit"); el = t.content.firstChild; }
    else el = fill(mk("p"), content);
    return el;
  }
  /** Put the caret at a text offset inside a block (the right inner element for toggles, quotes, lists and callouts). */
  function placeAt(st, el, off) {
    const target = el.tagName === "DETAILS" ? $1(".afe-sum", el) : el.tagName === "BLOCKQUOTE" || el.classList.contains("afe-callout") ? $1("p", el) : /^(UL|OL)$/.test(el.tagName) ? $1("li", el) : el.classList.contains("afe-code") ? $1("code", el) : el;
    if (!target) return; st.ed.focus();
    if (off == null) { placeCaret(target, true); return; }
    const w = document.createTreeWalker(target, NodeFilter.SHOW_TEXT); let n, left = off;
    while ((n = w.nextNode())) { const v = n.nodeValue.replace(ZW, ""); if (left <= v.length) { const r = document.createRange(); r.setStart(n, Math.min(left, n.length)); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); return; } left -= v.length; }
    placeCaret(target, true);
  }

  /* ---------- inserting blocks ---------- */
  function insertNodes(st, html, ref) {
    const t = document.createElement("template"); t.innerHTML = html; const nodes = [...t.content.childNodes];
    let blk = ref || curBlock(st);
    if (blk && blk.parentNode && blk.parentNode.tagName === "BLOCKQUOTE") blk = blk.parentNode;
    const lone = blk && blk.tagName === "P" && isEmptyLine(blk);
    if (lone) blk.replaceWith(...nodes); else if (blk) blk.after(...nodes); else st.ed.append(...nodes);
    const last = nodes[nodes.length - 1];
    if (last && last.nodeType === 1 && (!last.nextElementSibling || last.nextElementSibling.contentEditable === "false") && last.tagName !== "P") last.after(Object.assign(document.createElement("p"), { dir: "auto", innerHTML: "<br>" }));
    return nodes;
  }
  /** Insert block HTML at the caret (after the current block), render its extras and focus it. */
  function insertBlock(st, html, focusSel) {
    st.ed.focus(); const nodes = insertNodes(st, html);
    const first = nodes[0];
    const target = focusSel && first.querySelector ? first.querySelector(focusSel) : null;
    if (target) placeCaret(target, true);
    else if (first && (first.contentEditable === "false" || first.tagName === "HR")) { const n = first.nextElementSibling; if (n) placeCaret(n); }
    else if (first) placeCaret(first, true);
    afterRender(st); commit(st, true); return first;
  }
  /** Insert a code block (the default code language from Settings → Editor), moving the current line's text into it. */
  function insertCode(st, lang, line) {
    st.ed.focus(); const l = (lang || S.settings.codeLang || "").toLowerCase(); // Settings → Editor: the default code language
    const t = document.createElement("template"); t.innerHTML = blocksHTML([{ t: "code", lang: l, text: "" }], "edit");
    const el = t.content.firstChild; const ref = line || curBlock(st);
    if (ref && ref.tagName === "P" && isEmptyLine(ref)) ref.replaceWith(el); else if (ref && ref.tagName === "P" && line) ref.replaceWith(el); else if (ref) ref.after(el); else st.ed.appendChild(el);
    if (!el.nextElementSibling) el.after(Object.assign(document.createElement("p"), { dir: "auto", innerHTML: "<br>" }));
    const code = $1("code", el); placeCaret(code); afterRender(st); commit(st, true);
  }
  function insertMath(st) { const el = insertBlock(st, blocksHTML([{ t: "math", tex: "" }], "edit")); openMathEdit(st, el); }
  const BLOCK_SNIPPET = {
    divider: () => "<hr>",
    dots: () => '<hr class="afe-dots">',
    callout: () => blocksHTML([{ t: "callout", kind: "note", emoji: CALLOUTS.note, blocks: [] }], "edit"),
    toggle: () => blocksHTML([{ t: "toggle", open: true, level: 0, summary: "", blocks: [] }], "edit"),
    toggleh1: () => blocksHTML([{ t: "toggle", open: true, level: 1, summary: "", blocks: [] }], "edit"),
    toggleh2: () => blocksHTML([{ t: "toggle", open: true, level: 2, summary: "", blocks: [] }], "edit"),
    toggleh3: () => blocksHTML([{ t: "toggle", open: true, level: 3, summary: "", blocks: [] }], "edit"),
    table: () => blocksHTML([{ t: "table", head: [IT("col", "Column {n}", { n: 1 }), IT("col", "Column {n}", { n: 2 }), IT("col", "Column {n}", { n: 3 })], rows: [["", "", ""], ["", "", ""]], align: [] }], "edit"),
    cols2: () => blocksHTML([{ t: "cols", cols: [[], []] }], "edit"),
    cols3: () => blocksHTML([{ t: "cols", cols: [[], [], []] }], "edit"),
    cols4: () => blocksHTML([{ t: "cols", cols: [[], [], [], []] }], "edit")
  };
  const FOCUS_OF = { callout: ".afe-co-body p", toggle: ".afe-sum", toggleh1: ".afe-sum", toggleh2: ".afe-sum", toggleh3: ".afe-sum", table: "th", cols2: ".afe-col p", cols3: ".afe-col p", cols4: ".afe-col p" };

  /* ---------- slash menu ---------- */
  const SLASH = [
    ["text", "Text", "paragraph plain", "¶", st => turnInto(st, "p")],
    ["h1", "Heading 1", "title big h1 #", "H1", st => turnInto(st, "h1")],
    ["h2", "Heading 2", "subtitle h2 ##", "H2", st => turnInto(st, "h2")],
    ["h3", "Heading 3", "h3 ###", "H3", st => turnInto(st, "h3")],
    ["h4", "Heading 4", "h4 #### other headings small", "H4", st => turnInto(st, "h4")],
    ["h5", "Heading 5", "h5 ##### other headings small", "H5", st => turnInto(st, "h5")],
    ["h6", "Heading 6", "h6 ###### other headings small", "H6", st => turnInto(st, "h6")],
    ["ul", "Bulleted list", "bullet unordered list -", "•", st => turnInto(st, "ul")],
    ["ol", "Numbered list", "number ordered list 1.", "1.", st => turnInto(st, "ol")],
    ["todo", "To-do list", "checkbox task check todo []", "☐", st => turnInto(st, "todo")],
    ["toggle", "Toggle list", "collapse details expand", "▸", st => insertBlock(st, BLOCK_SNIPPET.toggle(), FOCUS_OF.toggle)],
    ["toggleh1", "Toggle heading 1", "collapse heading", "▸H1", st => insertBlock(st, BLOCK_SNIPPET.toggleh1(), ".afe-sum")],
    ["toggleh2", "Toggle heading 2", "collapse heading", "▸H2", st => insertBlock(st, BLOCK_SNIPPET.toggleh2(), ".afe-sum")],
    ["toggleh3", "Toggle heading 3", "collapse heading", "▸H3", st => insertBlock(st, BLOCK_SNIPPET.toggleh3(), ".afe-sum")],
    ["quote", "Quote", "blockquote citation \"", "❝", st => turnInto(st, "quote")],
    ["callout", "Callout", "note tip warning info box emoji", "💡", st => insertBlock(st, BLOCK_SNIPPET.callout(), FOCUS_OF.callout)],
    ["divider", "Divider", "line separator hr ---", "—", st => insertBlock(st, BLOCK_SNIPPET.divider())],
    ["dots", "Dots divider", "dots separator asterisks *** divider", "•••", st => insertBlock(st, BLOCK_SNIPPET.dots())],
    ["code", "Code block", "snippet program ``` pre", "{ }", st => insertCode(st, "")],
    ["mermaid", "Mermaid diagram", "chart flowchart graph diagram", "⎔", st => insertCode(st, "mermaid")],
    ["math", "Math equation", "formula latex katex tex $$", "∑", st => insertMath(st)],
    ["imath", "Inline formula", "math latex inline $", "x²", st => openMathInline(st)],
    ["table", "Table", "grid rows columns", "▦", st => insertBlock(st, BLOCK_SNIPPET.table(), FOCUS_OF.table)],
    ["image", "Image", "picture photo upload url", "🖼", st => openMedia(st, "image")],
    ["gallery", "Photo gallery", "images photos grid", "🖼🖼", st => openMedia(st, "gallery")],
    ["file", "File", "attachment upload document", "📎", st => openMedia(st, "file")],
    ["video", "Video", "movie clip embed", "🎬", st => openMedia(st, "video")],
    ["audio", "Audio", "sound music recording", "🎵", st => openMedia(st, "audio")],
    ["pdf", "PDF", "document embed", "📄", st => openMedia(st, "pdf")],
    ["card", "Link preview", "bookmark link card url embed", "🔗", st => openMedia(st, "card")],
    ["date", "Date or reminder", "today tomorrow reminder alarm @", "📅", st => openDateMenu(st, "")],
    ["now", "Now (date and time)", "time current clock timestamp", "🕒", st => insertDate(st, todayStr(), nowHM(), false)],
    ["emoji", "Emoji", "smiley icon :", "😀", st => openEmojiMenu(st, "")],
    ["cols2", "2 columns", "columns layout side", "▥", st => insertBlock(st, BLOCK_SNIPPET.cols2(), FOCUS_OF.cols2)],
    ["cols3", "3 columns", "columns layout side", "▥", st => insertBlock(st, BLOCK_SNIPPET.cols3(), FOCUS_OF.cols3)],
    ["cols4", "4 columns", "columns layout side", "▥", st => insertBlock(st, BLOCK_SNIPPET.cols4(), FOCUS_OF.cols4)]
  ];
  /** Whether a registered slash item shows now: no when(), or when() is true (a throw hides it). */
  const slashShown = x => { try { return !x.when || !!x.when(); } catch (e) { return false; } };
  /** The slash menu's items for a query: built-in commands and registered ones (AFE.registerSlash), matched on label and keywords. */
  function slashItems(q) {
    q = String(q || "").toLowerCase().trim();
    const all = SLASH.map(([id, label, kw, icon, run]) => ({ id, label: IT("slash." + id, label), kw: label.toLowerCase() + " " + kw, icon, run })).concat(EXTRA_SLASH.filter(slashShown).map(x => ({ id: x.id, label: typeof x.label === "function" ? x.label() : x.label, kw: String(x.keywords || "") + " " + String(typeof x.label === "function" ? x.label() : x.label).toLowerCase(), icon: x.icon || "•", run: x.run })));
    if (!q) return all;
    const score = x => { const l = x.label.toLowerCase(); return l === q ? 0 : l.startsWith(q) ? 1 : l.includes(q) ? 2 : x.id.startsWith(q) ? 3 : x.kw.split(/\s+/).some(w => w.startsWith(q)) ? 4 : 9; };
    return all.map((x, i) => ({ x, i, s: score(x) })).filter(o => o.s < 9).sort((a, b) => a.s - b.s || a.i - b.i).map(o => o.x);
  }

  /* ---------- popup menus (slash, emoji, @date, mention-paste) ---------- */
  function caretRect(st) {
    const r = selRange(st.ed); let rect = null;
    if (r) { const rr = r.cloneRange(); rr.collapse(true); rect = rr.getClientRects()[0] || null; if (!rect) { const ln = lineEl(st.ed, r.startContainer) || r.startContainer.parentElement; rect = ln && ln.getBoundingClientRect ? ln.getBoundingClientRect() : null; } }
    return rect || st.ed.getBoundingClientRect();
  }
  /** Position a pop-up inside the editor wrapper next to a rectangle (above or below). */
  function posIn(st, el, rect, above) {
    const w = st.wrap.getBoundingClientRect(); el.style.left = Math.max(0, Math.min(rect.left - w.left, w.width - Math.min(el.offsetWidth || 240, w.width))) + "px";
    el.style.top = (above ? rect.top - w.top - (el.offsetHeight || 36) - 6 : rect.bottom - w.top + 4) + "px";
  }
  /** Open a pop-up menu (slash, mention, date, emoji, …) at the caret with its items and pick handler. */
  function openMenu(st, type, items, opts) {
    closeMenu(st);
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-menu afe-m-" + type; el.setAttribute("role", "listbox"); el.setAttribute("aria-label", opts.label || type);
    st.wrap.appendChild(el);
    st.menu = { type, el, items, i: 0, start: opts.start || null, q: opts.q || "", onPick: opts.onPick, extra: opts.extra || "" };
    renderMenu(st); posIn(st, el, caretRect(st)); return st.menu;
  }
  /** Draw the open menu's items (or "No matches") with the active one marked. */
  function renderMenu(st) {
    const m = st.menu; if (!m) return;
    if (!m.items.length && !m.extra) { m.el.innerHTML = `<div class="afe-mi-none muted">${E(IT("noMatch", "No matches"))}</div>`; return; }
    m.el.innerHTML = m.items.map((x, k) => `<button type="button" class="afe-mi${k === m.i ? " on" : ""}" role="option" aria-selected="${k === m.i}" data-k="${k}">${x.icon ? `<span class="afe-mi-ic">${E(x.icon)}</span>` : ""}<span class="afe-mi-l">${E(x.label)}</span>${x.hint ? `<span class="afe-mi-h muted">${E(x.hint)}</span>` : ""}</button>`).join("") + (m.extra || "");
    const on = m.el.querySelector(".afe-mi.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  function closeMenu(st) { if (st.menu) { st.menu.el.remove(); st.menu = null; } }
  /** Keyboard in an open menu: ↑ / ↓ move, Enter / Tab pick, Esc closes. @returns {boolean} whether the key was handled */
  function menuKey(st, e) {
    const m = st.menu;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!m.items.length) { closeMenu(st); return false; } e.preventDefault(); e.stopPropagation(); m.i = (m.i + (e.key === "ArrowDown" ? 1 : -1) + m.items.length) % m.items.length; renderMenu(st); return true; }
    if (e.key === "Enter" || (e.key === "Tab" && m.items.length)) { if (!m.items.length) { closeMenu(st); return false; } e.preventDefault(); e.stopPropagation(); pickMenu(st, m.i); return true; }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(st); return true; }
    return false;
  }
  /** Delete the trigger text ("/que", ":smi", "@tom") typed since the menu opened, and save that at once (no undo step: the
   *  command that follows records one). Some picks change nothing more right away (the emoji grid, the date picker), and
   *  the typing save of the trigger, written ~400 ms later, then no longer matched the editor's text: js/sync/edit-merge.js
   *  took it for someone else's edit and merged it back in, so the paragraph showed twice ("nice /emoji" above
   *  "nice 🚀", appflowy-editor AFE-17). */
  function eatTrigger(st) {
    const m = st.menu; if (!m || !m.start) return; const r = selRange(st.ed); if (!r) return;
    try { const del = document.createRange(); del.setStart(m.start.node, m.start.off); del.setEnd(r.startContainer, r.startOffset); del.deleteContents(); const line = lineEl(st.ed, m.start.node); if (line && !line.textContent && !line.querySelector("br,img,.afe-atom,input")) { line.appendChild(document.createElement("br")); placeCaret(line); } } catch (e) { /* the caret moved on: the text stays as typed */ }
    change(st);
  }
  function pickMenu(st, k) { const m = st.menu; if (!m) return; const it = m.items[k]; if (!it) return; eatTrigger(st); closeMenu(st); m.onPick(it); }
  /** Open or update the menu a typed trigger asks for: / commands, @ mentions and dates, :emoji:, [[ links; closes it when the trigger is gone. */
  function triggerMenus(st, e) {
    const r = selRange(st.ed); if (!r || !r.collapsed) { closeMenu(st); return; }
    const node = r.startContainer; const line = lineEl(st.ed, node);
    if (st.menu && st.menu.start) { // update the query
      if (!st.menu.start.node.isConnected || !line || !line.contains(st.menu.start.node)) { closeMenu(st); return; }
      let q = ""; try { const x = document.createRange(); x.setStart(st.menu.start.node, st.menu.start.off); x.setEnd(r.startContainer, r.startOffset); q = x.toString().replace(/\u00a0/g, " "); } catch (er) { closeMenu(st); return; }
      if (!q || q.length > 40) { closeMenu(st); return; }
      q = q.slice(1); const m = st.menu;
      if (m.type === "slash") { if (/\s{2}|^\s/.test(q)) { closeMenu(st); return; } m.items = slashItems(q); m.i = 0; if (!m.items.length && q.length > 3 && /\s$/.test(q)) { closeMenu(st); return; } renderMenu(st); return; }
      if (m.type === "emoji") { if (/\s/.test(q)) { closeMenu(st); return; } m.items = emojiMatches(q).map(x => ({ icon: x.e, label: ":" + x.k.split(" ")[0] + ":", e: x.e })); m.i = 0; if (!m.items.length) { closeMenu(st); return; } renderMenu(st); return; }
      if (m.type === "date") {
        if (!q.trim()) { closeMenu(st); return; }
        if (/\s$/.test(q) && e.data === " ") { const w = parseWhen(q.trim()); if (w && !w.tm) { eatTrigger(st); closeMenu(st); insertDate(st, w.d, "", false); return; } }
        m.items = dateItems(q, st); m.i = 0; if (!m.items.length && (q.split(/\s+/).length > 3 || /\s$/.test(q) && q.trim().split(/\s+/).length > 1)) { closeMenu(st); return; } renderMenu(st); return;
      }
      return;
    }
    if (e.inputType !== "insertText" || !e.data || node.nodeType !== 3 || (line && line.closest("pre, code"))) return;
    const off = r.startOffset; const prevCh = node.nodeValue.slice(0, off - 1).slice(-1);
    const atStart = !prevCh || /[\s\u00a0(]/.test(prevCh);
    const start = { node, off: off - 1 };
    if (e.data === "/" && atStart) { openMenu(st, "slash", slashItems(""), { start, label: IT("slashMenu", "Insert a block"), onPick: it => it.run(st) }); return; }
    if (e.data === "@" && atStart) { StCur = st; openMenu(st, "date", dateItems("", st), { start, label: IT("dateMenu", "Insert a date or reminder"), onPick: it => it.run(st) }); return; }
    if (e.data === ":" && atStart) { openMenu(st, "emoji", [], { start, label: IT("slash.emoji", "Emoji"), onPick: it => insertText(st, it.e) }); st.menu.items = []; renderMenu(st); st.menu.el.innerHTML = ""; return; }
  }
  /** Insert plain text at the caret. */
  function insertText(st, s) { st.ed.focus(); const r = selRange(st.ed); if (!r) return; r.deleteContents(); const tn = document.createTextNode(s); r.insertNode(tn); const nr = document.createRange(); nr.setStartAfter(tn); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); commit(st, true); }
  /** Insert an atom (non-editable inline element) at the caret, followed by a space. @returns {Element|null} */
  function insertAtomHTML(st, html) { st.ed.focus(); const r = selRange(st.ed); if (!r) return null; r.deleteContents(); const t = document.createElement("template"); t.innerHTML = html; const el = t.content.firstChild; r.insertNode(el); const sp = document.createTextNode("\u00a0"); el.after(sp); const nr = document.createRange(); nr.setStart(sp, 1); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); commit(st, true); return el; }
  /** The date menu's items for what was typed after @ (today, tomorrow, weekdays, a parsed date or time, reminders). */
  function dateItems(q, st) {
    const T = todayStr(); const items = []; const add = (d, tm, label, remind) => items.push({ icon: remind ? "⏰" : "📅", label, hint: dateLabel(d, tm), run: () => null, d, tm, remind });
    const w = parseWhen(q);
    if (w) { add(w.d, w.tm, w.tm ? IT("dateAt", "Date and time") : IT("date", "Date"), false); add(w.d, w.tm || "09:00", IT("remindMe", "Remind me"), true); }
    else if (!String(q || "").trim()) {
      add(T, "", IT("today", "Today"), false); add(T, nowHM(), IT("now", "Now"), false); add(addDays(T, 1), "", IT("tomorrow", "Tomorrow"), false);
      const wd = new Date(T + "T12:00:00").getDay(); add(addDays(T, ((8 - wd) % 7) || 7), "", IT("nextWeek", "Next week"), false);
      add(addDays(T, 1), "09:00", IT("remindTomorrow", "Remind me tomorrow"), true);
    } else { if ("now".startsWith(String(q).toLowerCase().trim())) add(T, nowHM(), IT("now", "Now"), false); [["today", T], ["tomorrow", addDays(T, 1)]].forEach(([w2, d]) => { if (w2.startsWith(String(q).toLowerCase().trim())) { add(d, "", IT(w2, w2[0].toUpperCase() + w2.slice(1)), false); add(d, "09:00", IT("remindMe", "Remind me"), true); } }); }
    items.forEach(it => { it.run = () => insertDate(st || StCur, it.d, it.tm, it.remind); });
    return AT_HOOKS.reduce((l, fn) => fn(q).concat(l), items); // registerAt: people first
  }
  /** The current local time as HH:MM (the "Now" date chip, AFFiNE row 30). */
  const nowHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  let StCur = null;
  /** Open the date / reminder menu with a date and time picker under the items. */
  function openDateMenu(st, q) {
    StCur = st; const m = openMenu(st, "date", dateItems(q, st), { label: IT("dateMenu", "Insert a date or reminder"), onPick: it => it.run(st), extra: `<div class="afe-date-pick"><label class="afe-small">${E(IT("pickDate", "Pick a date"))} <input type="date" class="afe-date-in" value="${todayStr()}"></label> <input type="time" class="afe-time-in" aria-label="${E(IT("time", "Time"))}"> <label class="afe-small"><input type="checkbox" class="afe-date-rem"> ${E(IT("remind", "Reminder"))}</label> <button type="button" class="btn sm afe-date-ok">${E(IT("insert", "Insert"))}</button></div>` });
    st.savedRange = selRange(st.ed) && selRange(st.ed).cloneRange(); return m;
  }
  /** Insert a date or reminder chip (@date(…) / @remind(…)) at the caret. */
  function insertDate(st, d, tm, remind) {
    st = st || StCur; if (!st) return;
    const md = `@${remind ? "remind" : "date"}(${d}${tm ? " " + tm : ""})`;
    insertAtomHTML(st, atom(md, "afe-date" + (remind ? " afe-remind" : ""), (remind ? "⏰ " : "📅 ") + E(dateLabel(d, tm)), ` data-date="${d}"${tm ? ` data-time="${tm}"` : ""}`));
    if (remind) makeReminder(st, d, tm || "09:00");
  }
  /** "@remind" writes a real Trellis reminder: on the open task (task notes), else through opts.onReminder, else a new Inbox task. */
  function makeReminder(st, d, tm) {
    const at = d + "T" + tm; const line = (() => { const r = selRange(st.ed); const l = r && lineEl(st.ed, r.startContainer); return l ? l.textContent.replace(/[⏰📅]/gu, "").replace(/\s+/g, " ").trim() : ""; })();
    try {
      if (st.opts.onReminder) { st.opts.onReminder(at, line); return; }
      const t = st.opts.task ? S.tasks[st.opts.task] : null;
      if (t) {
        const rem = (t.reminders || []).slice(); if (!rem.some(x => x.type === "abs" && x.at === at)) rem.push({ id: newId(), type: "abs", at });
        if (typeof updateTask === "function") updateTask(t.id, { reminders: rem }); else { t.reminders = rem; saveTask(t); }
        if (typeof remindersChanged === "function") remindersChanged(S.tasks[t.id]);
        toast(IT("remSet", "Reminder set for {when}", { when: dateLabel(d, tm) }));
      } else if (typeof createTask === "function") {
        const nt = createTask({ title: line || IT("remind", "Reminder"), status: "inbox", reminders: [{ id: newId(), type: "abs", at }] });
        if (typeof remindersChanged === "function") remindersChanged(nt);
        toast(IT("remTask", "Reminder added to the Inbox for {when}", { when: dateLabel(d, tm) }));
      }
    } catch (e) { console.error(e); }
  }
  /** Open the emoji picker at the caret. */
  function openEmojiMenu(st) {
    const items = emojiMatches("").map(x => ({ icon: x.e, label: "", e: x.e }));
    const m = openMenu(st, "emoji", items, { label: IT("slash.emoji", "Emoji"), onPick: it => insertText(st, it.e) }); m.el.classList.add("afe-emoji-grid"); renderMenu(st);
  }

  const looksMd = t => /^\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|```|\$\$|:::|<details)|\*\*(?<!\*\*[^*]*?\*\*)[^*]+\*\*|\[(?<!\[[^\]]*?\[)[^\]]+\]\(https?:|^[^\n|]*\|[^\n]*\n\s*(?:\|\s*)?:?-{3,}/m.test(t); // eslint-disable-line regexp/no-super-linear-move -- each line is read once
  /** Paste: files and images become attachments, a bare link offers link / mention / card / embed, HTML and Markdown become blocks; plain text otherwise. */
  function onPaste(st, e) {
    if (st.opts.readOnly || !e.clipboardData) return;
    const files = [...(e.clipboardData.files || [])];
    if (files.length) { if (st.opts.attach || st.opts.task) { e.preventDefault(); e.stopPropagation(); files.forEach(f => attachAndInsert(st, f, /^image\//.test(f.type) ? "image" : /^video\//.test(f.type) ? "video" : /^audio\//.test(f.type) ? "audio" : f.type === "application/pdf" ? "pdf" : "file")); } return; }
    e.preventDefault(); e.stopPropagation();
    const html = TrellisInbound.pasteText(e, { type: "text/html", max: 8388608 }) || "", text = TrellisInbound.pasteText(e) || ""; // inbound boundary (lib/inbound.js); HTML then only through the sanitiser
    const r = selRange(st.ed); const inPre = r && r.startContainer.parentElement && r.startContainer.parentElement.closest("pre");
    if (inPre) { document.execCommand("insertText", false, text); commit(st, true); return; }
    const url = text.trim();
    if (/^https?:\/\/\S+$/.test(url) && !/\s/.test(url)) {
      if (r && !r.collapsed) { const a = document.createElement("a"); a.href = url; a.appendChild(r.extractContents()); r.insertNode(a); commit(st, true); return; }
      const el = insertAtomless(st, `<a href="${E(url)}">${E(url)}</a>`);
      if (el) openPasteChoice(st, el, url);
      return;
    }
    if (html && /<[a-z]/i.test(html) && !(text && looksMd(text) && !/<(table|ul|ol|h\d|strong|b|em)\b/i.test(html))) {
      const clean = sanitizeHTML(html); const tmp = document.createElement("div"); tmp.innerHTML = clean;
      const md = htmlToMd(tmp); // round trip through Markdown so pasted content is exactly what the notes can store
      insertFragment(st, held(st, mdToHtml(md)), /\n/.test(md) || /^(#|>|-|\d+\.|```|\|)/.test(md));
    } else if (looksMd(text)) insertFragment(st, held(st, mdToHtml(text)), true);
    else { document.execCommand("insertText", false, text); }
    normalize(st); afterRender(st); commit(st, true);
  }
  /** Insert inline HTML at the caret followed by a space, leaving the caret after it. @returns {Element|null} */
  function insertAtomless(st, html) { const r = selRange(st.ed); if (!r) return null; r.deleteContents(); const t = document.createElement("template"); t.innerHTML = html; const el = t.content.firstChild; r.insertNode(el); const sp = document.createTextNode("\u00a0"); el.after(sp); const nr = document.createRange(); nr.setStart(sp, 1); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); commit(st, true); return el; }
  /** Insert pasted HTML: inline content into the line, block content as blocks after it. */
  function insertFragment(st, html, blocks) {
    const r = selRange(st.ed); if (!r) { st.ed.insertAdjacentHTML("beforeend", html); return; }
    const t = document.createElement("template"); t.innerHTML = html;
    const kids = [...t.content.childNodes];
    if (!blocks && kids.length === 1 && kids[0].tagName === "P") { const frag = document.createDocumentFragment(); [...kids[0].childNodes].forEach(n => frag.appendChild(n)); const last = frag.lastChild; r.deleteContents(); r.insertNode(frag); if (last) { const nr = document.createRange(); nr.setStartAfter(last); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); } return; }
    r.deleteContents();
    const blk = curBlock(st); const line = blk && lineEl(st.ed, r.startContainer);
    if (blk && blk.tagName === "P" && isEmptyLine(blk)) { blk.replaceWith(...kids); }
    else if (blk && line && blk.tagName === "P" && textAfter(blk, r).trim()) { // split the paragraph around the pasted blocks
      const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEnd(blk, blk.childNodes.length); const rest = tail.extractContents(); const p2 = document.createElement("p"); p2.dir = "auto"; p2.appendChild(rest); blk.after(...kids, p2);
    } else if (blk) blk.after(...kids); else st.ed.append(...kids);
    const last = kids[kids.length - 1]; if (last) placeCaret(last.nodeType === 1 && /^(UL|OL)$/.test(last.tagName) ? last.lastElementChild : last, true);
  }
  /** After pasting a link, offer to keep it as a link or turn it into a mention, card or embed. */
  function openPasteChoice(st, a, url) {
    closeMenu(st); StCur = st;
    const items = [{ icon: "🔗", label: IT("link", "Link"), v: "link" }, { icon: "@", label: IT("pasteMention", "Mention"), v: "mention" }, { icon: "▭", label: IT("pasteCard", "Link preview card"), v: "card" }];
    const m = openMenu(st, "paste", items, { label: IT("pasteAs", "Paste as"), onPick: it => {
      if (!a.isConnected) return;
      if (it.v === "mention") { const t = document.createElement("template"); t.innerHTML = inl(`[${hostOf(url) || url}](${url} "mention")`, "edit"); a.replaceWith(t.content.firstChild); commit(st, true); }
      else if (it.v === "card") { const blk = blockOf(st.ed, a); a.remove(); if (blk && isEmptyLine(blk) && blk.tagName === "P") blk.remove(); const t = document.createElement("template"); t.innerHTML = embedHTML({ kind: "card", name: hostOf(url), src: url }, "edit"); const card = t.content.firstChild; if (blk && blk.isConnected) blk.after(card); else st.ed.appendChild(card); if (!card.nextElementSibling) card.after(Object.assign(document.createElement("p"), { dir: "auto", innerHTML: "<br>" })); placeCaret(card.nextElementSibling); commit(st, true); }
    } });
    m.el.classList.add("afe-paste-menu");
  }

  /* ---------- clicks inside the editor ---------- */
  function onClick(st, e) {
    const t = e.target;
    if (t.tagName === "INPUT" && t.type === "checkbox") { if (st.opts.readOnly) { e.preventDefault(); return; } st.ed.focus({ preventScroll: true }); setTimeout(() => { t.toggleAttribute("checked", t.checked); commit(st, true); }, 0); return; }
    const cmd = t.closest && t.closest("[data-afe-cmd]");
    if (cmd && st.ed.contains(cmd)) { e.preventDefault(); runCmd(st, cmd.dataset.afeCmd, cmd, e); return; }
    if (t.tagName === "SUMMARY" || (t.closest && t.closest("summary") && !st.opts.readOnly)) { if (!st.opts.readOnly) e.preventDefault(); return; }
    const fig = t.closest && t.closest(".afe-fig"); if (fig && !st.opts.readOnly) { openImageBar(st, fig); return; }
    const embed = t.closest && t.closest(".afe-embed a, .afe-mention"); if (embed && !st.opts.readOnly && !(e.ctrlKey || e.metaKey)) { e.preventDefault(); }
    const dt = t.closest && t.closest(".afe-date"); if (dt && !st.opts.readOnly) { openDateEdit(st, dt); return; }
    const copy = t.closest && t.closest(".afe-code-copy"); if (copy && !st.opts.readOnly) { e.preventDefault(); const pre = copy.closest(".afe-code").querySelector("pre"); copyOut(textOf(pre).replace(/\n$/, "")); return; }
  }
  /** Run a block command from its button (toggle open, callout menu, math and date edits, media and code actions). */
  function runCmd(st, cmd, el) {
    if (st.opts.readOnly && cmd !== "tg-flip") return;
    if (cmd === "tg-flip") { const d = el.closest("details"); d.open = !d.open; commit(st, true); return; }
    if (cmd === "co-menu") { openCalloutMenu(st, el.closest(".afe-callout")); return; }
    if (cmd === "math-edit") { openMathEdit(st, el.closest(".afe-math")); return; }
    if (cmd === "gal-del") { const g = el.closest(".afe-gallery"); const b = parse(g.dataset.md)[0]; if (!b) return; b.imgs.splice(+el.dataset.v, 1); replaceAtom(st, g, b.imgs.length ? galleryHTML(b, "edit") : emptyP()); return; }
    if (cmd === "gal-add") { st.galTarget = el.closest(".afe-gallery"); openMedia(st, "gallery-add"); return; }
  }
  /** Replace an atom element with new HTML, re-render the extras and save. */
  function replaceAtom(st, el, html) { const t = document.createElement("template"); t.innerHTML = held(st, html); const n = t.content.firstChild; el.replaceWith(n); afterRender(st); commit(st, true); return n; }

  /* ---------- callout menu (emoji + colour) ---------- */
  function openCalloutMenu(st, co) {
    closeMenu(st); const emojis = ["💡", "🌱", "📌", "⚠️", "🛑", "ℹ️", "✅", "❗", "🔥", "📝", "🎯", "🚀", "❤️", "⭐", "🤔", "📣"];
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-co-pop";
    el.innerHTML = `<div class="afe-pop-h">${E(IT("calloutIcon", "Callout icon and colour"))}</div><div class="afe-emoji-row">${emojis.map(x => `<button type="button" class="afe-co-e" data-e="${x}">${x}</button>`).join("")}</div><div class="afe-co-kinds">${Object.keys(CALLOUTS).map(k => `<button type="button" class="afe-co-k afe-co-${k}${co.dataset.kind === k ? " on" : ""}" data-k="${k}">${E(IT("co." + k, k[0].toUpperCase() + k.slice(1)))}</button>`).join("")}</div>`;
    st.wrap.appendChild(el); posIn(st, el, co.getBoundingClientRect());
    st.menu = { type: "callout", el, items: [], i: 0, onPick: () => {} };
    el.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.e) { co.dataset.emoji = b.dataset.e; $1(".afe-co-ic", co).textContent = b.dataset.e; }
      if (b.dataset.k) { const old = CALLOUTS[co.dataset.kind]; co.dataset.kind = b.dataset.k; if (co.dataset.emoji === old) { co.dataset.emoji = CALLOUTS[b.dataset.k]; $1(".afe-co-ic", co).textContent = CALLOUTS[b.dataset.k]; } }
      closeMenu(st); commit(st, true);
    });
  }

  /* ---------- math editing ---------- */
  function openMathEdit(st, box) {
    if (!box) return; closePanel(st);
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-math-pop";
    el.innerHTML = `<label class="afe-small">${E(IT("mathLabel", "LaTeX formula"))}<textarea class="ctl afe-math-in" rows="3" spellcheck="false">${E(box.dataset.tex || "")}</textarea></label><div class="afe-math-prev"></div><div class="hstack"><button type="button" class="btn sm primary afe-math-ok">${E(IT("done", "Done"))}</button><button type="button" class="btn sm afe-math-del">${E(IT("delete", "Delete"))}</button></div>`;
    st.wrap.appendChild(el); posIn(st, el, box.getBoundingClientRect()); st.panel = { el, box };
    const ta = $1("textarea", el); const prev = $1(".afe-math-prev", el); const upd = () => { prev.innerHTML = mathHTML(ta.value, true); };
    upd(); ta.addEventListener("input", upd); setTimeout(() => ta.focus(), 0);
    const apply = () => { const tex = ta.value.trim(); closePanel(st); if (!box.isConnected) return; if (box.classList.contains("afe-math")) { if (!tex) { box.remove(); commit(st, true); return; } box.dataset.tex = tex; box.innerHTML = mathHTML(tex, true); } else { box.dataset.md = "$" + tex + "$"; box.innerHTML = mathHTML(tex, false); } st.ed.focus(); const n = box.nextElementSibling || box.nextSibling; if (n) placeCaret(n); commit(st, true); };
    $1(".afe-math-ok", el).addEventListener("click", apply);
    $1(".afe-math-del", el).addEventListener("click", () => { closePanel(st); box.remove(); commit(st, true); st.ed.focus(); });
    ta.addEventListener("keydown", ev => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey || box.classList.contains("afe-imath"))) { ev.preventDefault(); apply(); } if (ev.key === "Escape") { ev.preventDefault(); closePanel(st); st.ed.focus(); } ev.stopPropagation(); });
  }
  /** Insert an inline formula and open its editor. */
  function openMathInline(st) { const el = insertAtomHTML(st, atom("$x$", "afe-imath", mathHTML("x", false))); if (el) { el.dataset.afeCmd = "math-edit"; openMathEdit(st, el); } }
  function closePanel(st) { if (st.panel) { st.panel.el.remove(); st.panel = null; } }

  /* ---------- media: image, gallery, file, video, audio, PDF, link card ---------- */
  function attachAndInsert(st, file, kind) {
    const put = a => { if (!a) return; insertMediaFrom(st, kind, a.src, a.name); };
    if (st.opts.attach) { Promise.resolve(st.opts.attach(file)).then(put, () => {}); return; }
    const t = st.opts.task && S.tasks[st.opts.task];
    if (t && window.uploadFiles) {
      const before = new Set((t.attachments || []).map(a => a.id)); const html0 = st.ed.innerHTML; const sn = selSnap(st.ed);
      Promise.resolve(uploadFiles(t, [file])).then(() => {
        const a = (S.tasks[t.id].attachments || []).find(x => !before.has(x.id)); if (!a) return;
        const cur = STATES.get($1("#ux-rich")) || st; if (cur !== st && cur.ed.innerHTML !== html0) { cur.ed.innerHTML = html0; } if (cur.ed !== document.activeElement) { cur.ed.focus(); selRestore(cur.ed, sn); }
        insertMediaFrom(cur, kind, "attachment:" + a.id, a.name);
      });
      return;
    }
    if (file.size > 2 * 1024 * 1024) { toast(IT("tooBig", "Files over 2 MB can only be added to a task's attachments.")); return; }
    const fr = new FileReader(); fr.onload = () => put({ src: fr.result, name: file.name }); fr.readAsDataURL(file);
  }
  /** Insert an image, file, video or audio block from a source (or an image into the table cell being edited). */
  function insertMediaFrom(st, kind, src, name) {
    const cell = st.cellImg; st.cellImg = null;
    if (kind === "image" && cell && cell.isConnected) { // wave 12: an image inside a table cell (stored as ![name](src) in the cell)
      if (cell.innerHTML === "<br>") cell.innerHTML = ""; if (cell.lastChild && cell.lastChild.nodeName !== "BR" && cell.textContent.trim()) cell.appendChild(document.createElement("br"));
      cell.insertAdjacentHTML("beforeend", inl(`![${String(name || "").replace(/[\[\]\n]/g, "")}](${src})`, "edit")); commit(st, true); return;
    }
    if (kind === "image") { insertBlock(st, figHTML({ src, cap: "", w: "", align: "" }, "edit")); return; }
    if (kind === "gallery" || kind === "gallery-add") {
      const g = st.galTarget && st.galTarget.isConnected ? st.galTarget : null;
      if (g) { const b = parse(g.dataset.md)[0] || { imgs: [] }; b.imgs.push({ alt: name || "", src }); st.galTarget = replaceAtom(st, g, galleryHTML({ t: "gallery", imgs: b.imgs }, "edit")); return; }
      st.galTarget = insertBlock(st, galleryHTML({ t: "gallery", imgs: [{ alt: name || "", src }] }, "edit")); return;
    }
    insertBlock(st, embedHTML({ kind, name: name || hostOf(src) || src, src }, "edit"));
  }
  /** The media panel: upload from the device, a link, or recent attachments, for an image, file, video, audio or PDF block. */
  function openMedia(st, kind) {
    closePanel(st); closeMenu(st);
    const r = selRange(st.ed); st.savedRange = r ? r.cloneRange() : null;
    const t = st.opts.task && S.tasks[st.opts.task];
    const atts = t ? (t.attachments || []).filter(a => kind === "image" || /^gallery/.test(kind) ? /^image\//.test(a.type || "") : kind === "video" ? /^video\//.test(a.type || "") : kind === "audio" ? /^audio\//.test(a.type || "") : kind === "pdf" ? a.type === "application/pdf" : kind !== "card") : [];
    const title = { image: IT("slash.image", "Image"), gallery: IT("slash.gallery", "Photo gallery"), "gallery-add": IT("galAdd", "+ Add image"), file: IT("slash.file", "File"), video: IT("slash.video", "Video"), audio: IT("slash.audio", "Audio"), pdf: IT("slash.pdf", "PDF"), card: IT("slash.card", "Link preview") }[kind];
    const accept = { image: "image/*", gallery: "image/*", "gallery-add": "image/*", video: "video/*", audio: "audio/*", pdf: "application/pdf", file: "" }[kind];
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-media-pop"; el.dataset.kind = kind;
    el.innerHTML = `<div class="afe-pop-h">${E(title)}</div>
      <form class="afe-media-url hstack"><input class="ctl" name="url" type="url" placeholder="https://…" aria-label="${E(IT("mediaUrl", "Web address"))}"><button class="btn sm primary">${E(kind === "card" ? IT("insert", "Insert") : IT("embed", "Embed"))}</button></form>
      ${kind === "card" ? `<p class="muted afe-small">${E((window.PagesStore && PagesStore.cardNote && PagesStore.cardNote()) || IT("cardNote", "The card shows the page's address; previews are not fetched, so nothing leaves your device."))}</p>` : `<label class="btn sm afe-media-up">${E(IT("upload", "Upload from this device…"))}<input type="file" hidden ${accept ? `accept="${accept}"` : ""} class="afe-media-file"></label>
      ${atts.length ? `<div class="afe-small muted">${E(IT("fromAtt", "From this item's attachments"))}</div><div class="afe-media-atts">${atts.map(a => `<button type="button" class="afe-att" data-id="${E(a.id)}" title="${E(a.name)}">${/^image\//.test(a.type || "") ? `<img src="${E(attData(a.id) || (typeof attSrc === "function" ? attSrc(a) : ""))}" alt="">` : "📎"}<span>${E(a.name)}</span></button>`).join("")}</div>` : ""}`}`;
    st.wrap.appendChild(el); posIn(st, el, caretRect(st)); st.panel = { el, kind };
    const restore = () => restoreSel(st);
    $1("form", el).addEventListener("submit", ev => { ev.preventDefault(); let url = ev.target.url.value.trim(); if (!url) return; if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url; if (!/^https?:/i.test(url)) { toast(IT("badUrl", "Use a web address that starts with http or https.")); return; } closePanel(st); restore(); insertMediaFrom(st, kind, url, kind === "card" ? hostOf(url) : decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || hostOf(url))); });
    const f = $1(".afe-media-file", el); if (f) f.addEventListener("change", () => { const file = f.files && f.files[0]; if (!file) return; closePanel(st); restore(); attachAndInsert(st, file, kind); });
    $all(".afe-att", el).forEach(b => b.addEventListener("click", () => { const a = atts.find(x => x.id === b.dataset.id); closePanel(st); restore(); if (a) insertMediaFrom(st, kind, "attachment:" + a.id, a.name); }));
    setTimeout(() => { const i = $1("input[name=url]", el); if (i) i.focus(); }, 0);
  }
  /* image toolbar: align, width, caption, replace, delete */
  function openImageBar(st, fig) {
    closePanel(st); const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-ibar"; st.panel = { el, fig };
    const cur = { w: fig.dataset.w || "", align: fig.dataset.align || "" };
    el.innerHTML = `<div class="hstack afe-ibar-row" role="toolbar" aria-label="${E(IT("slash.image", "Image"))}">${["left", "center", "right"].map(a => `<button type="button" class="afe-ib${cur.align === a ? " on" : ""}" data-align="${a}" title="${E(IT("align." + a, { left: "Align left", center: "Centre", right: "Align right" }[a]))}" aria-label="${E(IT("align." + a, { left: "Align left", center: "Centre", right: "Align right" }[a]))}">${{ left: "⇤", center: "↔", right: "⇥" }[a]}</button>`).join("")}<span class="afe-sep"></span>${["25%", "50%", "75%", "100%"].map(w => `<button type="button" class="afe-ib${cur.w === w ? " on" : ""}" data-w="${w}">${w}</button>`).join("")}<span class="afe-sep"></span><button type="button" class="afe-ib" data-del="1" aria-label="${E(IT("delete", "Delete"))}" title="${E(IT("delete", "Delete"))}">🗑</button>${aiImg() && fig.querySelector("img") ? `<span class="afe-sep"></span><button type="button" class="afe-ib" data-aimg="1">✦ ${E(LX("aimg.restyle"))}</button>` : ""}</div>
      <form class="hstack afe-cap-f"><input class="ctl" name="cap" value="${E(fig.dataset.cap || "")}" placeholder="${E(IT("caption", "Add a caption"))}" aria-label="${E(IT("caption", "Add a caption"))}"><button class="btn sm">${E(IT("save", "Save"))}</button></form>`;
    st.wrap.appendChild(el); posIn(st, el, fig.getBoundingClientRect(), false);
    const upd = patch => { const b = { src: fig.dataset.src, cap: fig.dataset.cap || "", w: fig.dataset.w || "", align: fig.dataset.align || "" }; Object.assign(b, patch); const n = replaceAtom(st, fig, figHTML(b, "edit")); closePanel(st); openImageBar(st, n); };
    el.addEventListener("click", ev => { const b = ev.target.closest("button"); if (!b) return; if (b.dataset.align) upd({ align: cur.align === b.dataset.align ? "" : b.dataset.align }); else if (b.dataset.w) upd({ w: cur.w === b.dataset.w ? "" : b.dataset.w }); else if (b.dataset.del) { closePanel(st); fig.remove(); normalize(st); commit(st, true); } else if (b.dataset.aimg) { closePanel(st); restyle(st, fig); } });
    $1("form", el).addEventListener("submit", ev => { ev.preventDefault(); upd({ cap: ev.target.cap.value.trim() }); closePanel(st); st.ed.focus(); });
  }
  /* "Restyle with AI…" (gap G7): AFA.imageDialog of js/ai/ai-writer.js (the "ai" Lazy group; hidden until it has loaded, while
     AI is off or the endpoint makes no pictures). Insert adds the new picture below this one, Replace swaps it in; either is
     stored as an uploaded picture is (blobSrc). */
  const aiImg = () => (window.AFA && AFA.imgAvail ? AFA.imgAvail() : null);
  /** A picture blob as an image source here, stored the way an upload is: the editor's attach hook, the task's attachments,
   *  else a data URL of at most 1,280 px (a page keeps pictures in its text). → Promise<string> ("" when it could not be stored) */
  async function blobSrc(st, blob) {
    const file = new File([blob], "ai-image-" + Date.now() + ".png", { type: blob.type || "image/png" });
    if (st.opts.attach) { const a = await st.opts.attach(file); return (a && a.src) || ""; }
    const t = st.opts.task && S.tasks[st.opts.task];
    if (t && window.uploadFiles) { const before = new Set((t.attachments || []).map(a => a.id)); await uploadFiles(t, [file]); const a = (S.tasks[t.id].attachments || []).find(x => !before.has(x.id)); return a ? "attachment:" + a.id : ""; }
    try { return await DX.shrinkImage(blob, 1280, "image/jpeg", 0.85); } catch (e) { /* js/notes/docs-core.js (a script const) not loaded: a data URL below */ }
    return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || "")); fr.onerror = () => res(""); fr.readAsDataURL(file); });
  }
  /** Restyle the picture of block blk: a figure, or a paragraph holding a picture (Replace swaps that picture in place). */
  function restyle(st, blk) {
    const fig = blk.tagName === "FIGURE" ? blk : null; const img = fig ? fig.querySelector("img") : blk.querySelector(":scope > img");
    if (!img || !window.AFA || !AFA.imageDialog) return;
    const tpl = html => { const t = document.createElement("template"); t.innerHTML = held(st, html); return t.content.firstChild; };
    const put = async (blob, swap) => {
      const src = await blobSrc(st, blob); if (!src || !blk.isConnected) return;
      if (swap && fig) { replaceAtom(st, fig, figHTML({ src, cap: fig.dataset.cap || "", w: fig.dataset.w || "", align: fig.dataset.align || "" }, "edit")); return; }
      if (swap) { const n = tpl(inl(`![${String(img.getAttribute("alt") || "").replace(/[[\]\n]/g, "")}](${src})`, "edit")); if (n && img.isConnected) img.replaceWith(n); }
      else blk.after(tpl(figHTML({ src, cap: "", w: "", align: "" }, "edit")));
      afterRender(st); commit(st, true);
    };
    AFA.imageDialog({ mode: "restyle", src: img.src, insert: blob => put(blob, false), replace: blob => put(blob, true) });
  }
  // also in the block menu of a picture block (figures and paragraphs holding a picture)
  AFE.registerBlockMenu((st, b) => (aiImg() && (b.tagName === "FIGURE" || b.querySelector(":scope > img")) ? [{ icon: "✦", label: LX("aimg.restyle"), run: (s, x) => restyle(s, x) }] : []));
  /** Edit a date or reminder chip: date, time, reminder offset; Save or Remove. */
  function openDateEdit(st, chip) {
    closePanel(st); const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-date-pop"; st.panel = { el };
    const remind = chip.classList.contains("afe-remind");
    el.innerHTML = `<div class="hstack"><input type="date" class="ctl afe-de-d" value="${E(chip.dataset.date || todayStr())}" aria-label="${E(IT("date", "Date"))}"><input type="time" class="ctl afe-de-t" value="${E(chip.dataset.time || "")}" aria-label="${E(IT("time", "Time"))}"></div><label class="afe-small"><input type="checkbox" class="afe-de-r" ${remind ? "checked" : ""}> ${E(IT("remind", "Reminder"))}</label><div class="hstack"><button type="button" class="btn sm primary afe-de-ok">${E(IT("save", "Save"))}</button><button type="button" class="btn sm afe-de-x">${E(IT("delete", "Delete"))}</button><button type="button" class="btn sm afe-de-open">${E(LX("om.openDate", "Open this date"))}</button></div>`; // the date's own page (js/objects/objects.js route date-<day>)
    st.wrap.appendChild(el); posIn(st, el, chip.getBoundingClientRect());
    $1(".afe-de-ok", el).addEventListener("click", () => { const d = $1(".afe-de-d", el).value, tm = $1(".afe-de-t", el).value, rem = $1(".afe-de-r", el).checked; closePanel(st); if (!d) return; const md = `@${rem ? "remind" : "date"}(${d}${tm || rem ? " " + (tm || "09:00") : ""})`; const n = replaceAtom(st, chip, atom(md, "afe-date" + (rem ? " afe-remind" : ""), (rem ? "⏰ " : "📅 ") + E(dateLabel(d, tm || (rem ? "09:00" : ""))), ` data-date="${d}"${tm || rem ? ` data-time="${tm || "09:00"}"` : ""}`)); if (rem && (!remind || chip.dataset.date !== d || (chip.dataset.time || "") !== (tm || "09:00"))) { st.ed.focus(); placeCaret(n.nextSibling || n.parentNode); makeReminder(st, d, tm || "09:00"); } });
    $1(".afe-de-x", el).addEventListener("click", () => { closePanel(st); chip.remove(); commit(st, true); });
    $1(".afe-de-open", el).addEventListener("click", () => { const d = chip.dataset.date; closePanel(st); if (/^\d{4}-\d{2}-\d{2}$/.test(d || "")) go("date-" + d); });
  }

  /* ---------- colours ---------- */
  function applyColor(st, kind, color) {
    const r = selRange(st.ed); if (!r || r.collapsed) return;
    const frag = r.extractContents();
    frag.querySelectorAll(kind === "text" ? "span[class*='afe-c-']" : "mark").forEach(x => x.replaceWith(...x.childNodes));
    if (!color) { r.insertNode(frag); commit(st, true); return; }
    const el = document.createElement(kind === "text" ? "span" : "mark"); if (kind === "text" || color !== "yellow") el.className = (kind === "text" ? "afe-c-" : "afe-bg-") + color;
    if (kind === "bg" && color === "yellow") el.removeAttribute("class");
    el.appendChild(frag); r.insertNode(el);
    const s = getSelection(); const nr = document.createRange(); nr.selectNodeContents(el); s.removeAllRanges(); s.addRange(nr);
    commit(st, true);
  }
  /** The text and background colour swatches of the colour panel. */
  function colorPanelHTML() {
    const sw = (k, c) => `<button type="button" class="afe-sw afe-sw-${k} ${c ? (k === "text" ? "afe-c-" : "afe-bg-") + c : ""}" data-ck="${k}" data-c="${c}" title="${E(c ? IT("color." + c, c === "gray" ? "Grey" : c[0].toUpperCase() + c.slice(1)) : IT("color.default", "Default"))}" aria-label="${E((k === "text" ? IT("textColor", "Text colour") : IT("bgColor", "Background colour")) + ": " + (c ? IT("color." + c, c === "gray" ? "Grey" : c[0].toUpperCase() + c.slice(1)) : IT("color.default", "Default")))}">A</button>`;
    return `<div class="afe-pop-h">${E(IT("textColor", "Text colour"))}</div><div class="afe-sws">${[""].concat(COLORS).map(c => sw("text", c)).join("")}</div><div class="afe-pop-h">${E(IT("bgColor", "Background colour"))}</div><div class="afe-sws">${[""].concat(COLORS).map(c => sw("bg", c)).join("")}</div>`;
  }

  /* ---------- floating selection toolbar ---------- */
  const alSvg = d => `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="${d}"/></svg>`;
  const ALIGN_SVG = { left: alSvg("M2 3h12M2 6.5h8M2 10h12M2 13.5h8"), center: alSvg("M2 3h12M4 6.5h8M2 10h12M4 13.5h8"), right: alSvg("M2 3h12M6 6.5h8M2 10h12M6 13.5h8") };
  function floatSoon(st) { clearTimeout(st.floatT); st.floatT = setTimeout(() => showFloat(st), 60); }
  /** Show the floating format bar over a text selection (bold, italic, code, link, colour, comment, turn into). */
  function showFloat(st) {
    if (st.opts.readOnly) return;
    const r = selRange(st.ed); if (!r || r.collapsed || !r.toString().trim() || (r.startContainer.parentElement && r.startContainer.parentElement.closest("pre"))) { if (st.float && !st.float.contains(document.activeElement)) { st.float.remove(); st.float = null; } return; }
    if (!st.float) {
      const el = document.createElement("div"); el.className = "afe-float afe-ui"; el.setAttribute("role", "toolbar"); el.setAttribute("aria-label", IT("floatBar", "Format selection"));
      const b = (v, l, n) => `<button type="button" class="afe-fb" data-fv="${v}" title="${E(n)}" aria-label="${E(n)}">${l}</button>`;
      el.innerHTML = `<select class="afe-turn" aria-label="${E(IT("turnInto", "Turn into"))}"><option value="">${E(IT("turnInto", "Turn into"))}</option>${TURN.map(([k]) => `<option value="${k}">${E(turnLabel(k))}</option>`).join("")}</select>${b("bold", "<b>B</b>", IT("bold", "Bold") + " (Ctrl+B)")}${b("italic", "<i>I</i>", IT("italic", "Italic") + " (Ctrl+I)")}${b("underline", "<u>U</u>", IT("underline", "Underline") + " (Ctrl+U)")}${b("strike", "<s>S</s>", IT("strike", "Strikethrough") + " (Ctrl+Shift+S)")}${b("code", "&lt;/&gt;", IT("code", "Inline code") + " (Ctrl+E)")}${b("link", "🔗", IT("link", "Link") + " (Ctrl+K)")}${b("imath", "∑", IT("slash.imath", "Inline formula"))}${b("hl", "<mark>H</mark>", IT("highlight", "Highlight") + " (Ctrl+Shift+H)")}${b("color", '<span class="afe-c-red">A</span>', IT("colors", "Colours"))}${b("al-left", ALIGN_SVG.left, IT("balign.left", "Align left"))}${b("al-center", ALIGN_SVG.center, IT("balign.center", "Align centre"))}${b("al-right", ALIGN_SVG.right, IT("balign.right", "Align right"))}`;
      st.wrap.appendChild(el); st.float = el;
    }
    const rect = r.getBoundingClientRect(); posIn(st, st.float, rect, true);
    if (parseFloat(st.float.style.top) < -8) posIn(st, st.float, rect, false);
  }
  /** Hide the floating bar, menu and panel. @returns {boolean} whether anything was open */
  function hideFloat(st) { let any = false; if (st.float) { st.float.remove(); st.float = null; any = true; } if (st.menu) { closeMenu(st); any = true; } if (st.panel) { closePanel(st); any = true; } return any; }
  /** Run a floating bar command on the selection. */
  function floatCmd(st, v, btn) {
    if (v === "bold" || v === "italic" || v === "underline") exec(st, v);
    else if (v === "strike") exec(st, "strikeThrough");
    else if (v === "code") toggleCode(st);
    else if (v === "link") openLink(st);
    else if (v === "hl") applyColor(st, "bg", "yellow");
    else if (v === "imath") { const r = selRange(st.ed); const tex = r ? r.toString() : ""; if (r) { r.deleteContents(); } const el = insertAtomHTML(st, atom("$" + tex + "$", "afe-imath", mathHTML(tex, false))); if (el) el.dataset.afeCmd = "math-edit"; }
    else if (v.startsWith("al-")) { const bs = selBlocks(st); bs.forEach(el => setAlign(el, v.slice(3))); if (bs.length) commit(st, true); }
    else if (v === "color") { closePanel(st); const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-color-pop"; el.innerHTML = colorPanelHTML(); st.wrap.appendChild(el); posIn(st, el, btn.getBoundingClientRect()); st.panel = { el }; }
    showFloat(st);
  }
  /** The link panel: edit or remove the link on the selection (address checked by safeHref). */
  function openLink(st) {
    const r = selRange(st.ed); st.savedRange = r ? r.cloneRange() : null; closePanel(st);
    const cur = r && (r.startContainer.parentElement || {}).closest ? r.startContainer.parentElement.closest("a") : null;
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-link-pop";
    el.innerHTML = `<form class="hstack"><input class="ctl" name="url" placeholder="https://…" value="${E(cur ? cur.getAttribute("href") : "")}" aria-label="${E(IT("linkUrl", "Link address"))}"><button class="btn sm primary">${E(IT("save", "Save"))}</button>${cur ? `<button type="button" class="btn sm afe-unlink">${E(IT("unlink", "Remove link"))}</button>` : ""}</form>`;
    st.wrap.appendChild(el); posIn(st, el, caretRect(st)); st.panel = { el };
    const restore = () => restoreSel(st);
    $1("form", el).addEventListener("submit", ev => {
      ev.preventDefault(); let url = ev.target.url.value.trim(); closePanel(st); restore(); if (!url) return;
      if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url; if (!/^(https?:|mailto:)/i.test(url)) { toast(IT("badUrl", "Use a web address that starts with http or https.")); return; }
      if (cur) cur.setAttribute("href", url);
      else { const rr = selRange(st.ed); if (rr && !rr.collapsed) { const a = document.createElement("a"); a.href = url; a.appendChild(rr.extractContents()); rr.insertNode(a); } else insertAtomless(st, `<a href="${E(url)}">${E(url)}</a>`); }
      commit(st, true);
    });
    const un = $1(".afe-unlink", el); if (un) un.addEventListener("click", () => { closePanel(st); restore(); cur.replaceWith(...cur.childNodes); commit(st, true); });
    setTimeout(() => $1("input", el).focus(), 0);
  }

  /* ---------- block handles: + and drag, block menu ---------- */
  function topBlockAt(st, y) {
    const kids = [...st.ed.children].filter(c => !c.classList.contains("afe-ui"));
    for (const c of kids) { const r = c.getBoundingClientRect(); if (y >= r.top - 2 && y <= r.bottom + 2) return c; }
    return null;
  }
  /** Show the block handle (drag, + and menu) next to the block under the pointer. */
  function onHover(st, e) {
    if (st.opts.readOnly || st.dragging) return;
    if (e.target.closest && e.target.closest(".afe-hb, .afe-pop, .afe-float")) return;
    const er = st.ed.getBoundingClientRect();
    if (e.clientY < er.top || e.clientY > er.bottom || e.clientX < er.left || e.clientX > er.right) { if (st.hb) st.hb.hidden = true; return; }
    const blk = topBlockAt(st, e.clientY); if (!blk) { if (st.hb) st.hb.hidden = true; return; }
    showHandle(st, blk);
  }
  /** Place (creating once) the block handle beside a block. */
  function showHandle(st, blk) {
    let hb = st.hb;
    if (!hb) {
      hb = document.createElement("div"); hb.className = "afe-hb afe-ui";
      hb.innerHTML = `<button type="button" class="afe-plus" title="${E(IT("addBelow", "Click to add a block below"))}" aria-label="${E(IT("addBelow", "Click to add a block below"))}">+</button><button type="button" class="afe-grip afe-handle block-handle" title="${E(IT("dragHint", "Drag to move · click for the block menu"))}" aria-label="${E(IT("blockMenu", "Block menu"))}">⋮⋮</button>`;
      st.wrap.appendChild(hb); st.hb = hb;
    }
    st.hbBlock = blk; const w = st.wrap.getBoundingClientRect(), r = blk.getBoundingClientRect(), er = st.ed.getBoundingClientRect();
    hb.style.top = (r.top - w.top + Math.min(4, r.height / 2 - 10)) + "px"; hb.style.left = Math.max(0, er.left - w.left + 3) + "px"; hb.hidden = false;
  }
  /** Drag a block by its handle to a new place (a drop line shows where), then save. */
  function startDrag(st, e) {
    const blk = st.hbBlock; if (!blk || e.button !== 0) return;
    const y0 = e.clientY; let moved = false, target = null, after = false;
    const line = document.createElement("div"); line.className = "afe-drop afe-ui";
    const mm = ev => {
      if (!moved && Math.abs(ev.clientY - y0) < 5) return;
      if (!moved) { moved = true; st.dragging = true; blk.classList.add("afe-dragging"); st.wrap.appendChild(line); }
      const t = topBlockAt(st, ev.clientY) || (ev.clientY < st.ed.getBoundingClientRect().top ? st.ed.firstElementChild : st.ed.lastElementChild); if (!t) return;
      const r = t.getBoundingClientRect(); target = t; after = ev.clientY > r.top + r.height / 2;
      const w = st.wrap.getBoundingClientRect(); line.style.top = ((after ? r.bottom : r.top) - w.top - 1) + "px"; line.style.left = (r.left - w.left) + "px"; line.style.width = r.width + "px";
    };
    const up = () => {
      document.removeEventListener("mousemove", mm, true); document.removeEventListener("mouseup", up, true);
      line.remove(); blk.classList.remove("afe-dragging"); st.dragging = false;
      if (!moved) { openBlockMenu(st, blk); return; }
      if (target && target !== blk) { if (after) target.after(blk); else target.before(blk); normalize(st); commit(st, true); showHandle(st, blk); }
    };
    document.addEventListener("mousemove", mm, true); document.addEventListener("mouseup", up, true);
    e.preventDefault();
  }
  /** Move a top-level block up or down by one. */
  function moveBlock(st, blk, d) {
    if (!blk) return; while (blk.parentNode !== st.ed && blk.parentNode) blk = blk.parentNode;
    const sib = d < 0 ? blk.previousElementSibling : blk.nextElementSibling; if (!sib) return;
    const sn = selSnapRel(blk); if (d < 0) sib.before(blk); else sib.after(blk); restoreRel(blk, sn); commit(st, true);
  }
  function newBid() { return Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, "x").padEnd(6, "0"); }
  /** The block menu of a block: turn into, colour, duplicate, copy link, move, delete, plus registered items (AFE.registerBlockMenu). */
  function openBlockMenu(st, blk) {
    closeMenu(st); closePanel(st);
    const textual = /^(P|H[1-6]|BLOCKQUOTE|UL|OL)$/.test(blk.tagName) || blk.classList.contains("afe-callout") || blk.tagName === "DETAILS";
    const items = [];
    if (textual) TURN.forEach(([k]) => items.push({ icon: "↻", label: IT("turnIntoX", "Turn into: {name}", { name: turnLabel(k) }), v: "turn:" + k }));
    items.push({ icon: "⧉", label: IT("duplicate", "Duplicate"), v: "dup" }, { icon: "🗑", label: IT("delete", "Delete"), v: "del" }, { icon: "🔗", label: IT("copyLink", "Copy link to block"), v: "link" }, { icon: "↑", label: IT("moveUp", "Move up"), v: "up" }, { icon: "↓", label: IT("moveDown", "Move down"), v: "down" });
    if (textual) { items.push({ icon: "A", label: IT("colors", "Colours") + "…", v: "color" }); [["auto", "Text direction: automatic"], ["ltr", "Text direction: left to right"], ["rtl", "Text direction: right to left"]].forEach(([d, l]) => items.push({ icon: d === "rtl" ? "⇠" : d === "ltr" ? "⇢" : "⇄", label: IT("dir." + d, l), v: "dir:" + d })); }
    if (/^(P|H[1-6])$/.test(blk.tagName)) [["left", "Align left", "⇤"], ["center", "Align centre", "↔"], ["right", "Align right", "⇥"]].forEach(([a, l, icon]) => items.push({ icon, label: IT("balign." + a, l), v: "align:" + a }));
    const extra = []; MENU_HOOKS.forEach(f => { try { (f(st, blk) || []).forEach(x => { if (x && x.label && x.run instanceof Function) extra.push(x); }); } catch (e) { console.error(e); } });
    extra.forEach((x, k) => items.push({ icon: x.icon || "•", label: x.label, v: "ext:" + k }));
    st.menuExtra = extra;
    const m = openMenu(st, "block", items, { label: IT("blockMenu", "Block menu"), onPick: it => blockAction(st, blk, it.v) });
    posIn(st, m.el, (st.hb || blk).getBoundingClientRect()); m.el.classList.add("afe-block-menu");
  }
  /** Run a block menu action on a block. */
  function blockAction(st, blk, v) {
    if (!blk.isConnected) return;
    if (v.startsWith("ext:")) { const x = (st.menuExtra || [])[+v.slice(4)]; if (x) x.run(st, blk); return; }
    if (v.startsWith("turn:")) { const k = v.slice(5); const line = /^(UL|OL)$/.test(blk.tagName) ? blk.querySelector("li") : blk.tagName === "DETAILS" ? $1("summary", blk) : blk.classList.contains("afe-callout") ? $1(".afe-co-body > p", blk) || blk : blk.tagName === "BLOCKQUOTE" ? blk : blk; if (blk.classList.contains("afe-callout") && line !== blk) { const p = line; blk.replaceWith(p); turnEl(st, p, k); return; } turnEl(st, line, k); return; }
    if (v === "dup") { const c = blk.cloneNode(true); c.querySelectorAll("[data-bid]").forEach(x => x.removeAttribute("data-bid")); c.removeAttribute("data-bid"); blk.after(c); afterRender(st); commit(st, true); return; }
    if (v === "del") { const n = blk.nextElementSibling || blk.previousElementSibling; blk.remove(); normalize(st); if (n && n.isConnected) placeCaret(n, true); commit(st, true); if (st.hb) st.hb.hidden = true; return; }
    if (v === "up" || v === "down") { moveBlock(st, blk, v === "up" ? -1 : 1); return; }
    if (v === "link") {
      const target = /^(UL|OL)$/.test(blk.tagName) ? blk.querySelector("li") : blk;
      if (!target.dataset.bid) { target.dataset.bid = newBid(); commit(st, true); }
      const hooked = LINK_HOOKS.map(f => { try { return f(st, target.dataset.bid); } catch (e) { return ""; } }).find(Boolean);
      const link = st.opts.blockLink ? st.opts.blockLink(target.dataset.bid) : st.opts.task ? blockLink(st.opts.task, target.dataset.bid) : hooked || "#^" + target.dataset.bid;
      copyOut(link, IT("linkCopied", "Link to block copied")); return;
    }
    if (v === "color") { const r = document.createRange(); r.selectNodeContents(blk.tagName === "DETAILS" ? $1(".afe-sum", blk) : blk); const s = getSelection(); s.removeAllRanges(); s.addRange(r); floatCmd(st, "color", st.hb || blk); return; }
    if (v.startsWith("align:")) { setAlign(blk, v.slice(6)); commit(st, true); return; }
    if (v.startsWith("dir:")) { const d = v.slice(4); const els = /^(UL|OL)$/.test(blk.tagName) ? $all("li", blk) : [blk]; els.forEach(x => { if (d === "auto") { if (x.tagName === "P") x.dir = "auto"; else x.removeAttribute("dir"); } else x.dir = d; }); commit(st, true); }
  }

  /** Paragraph / heading alignment (FULL-APPFLOWY 170): data-align, saved as a trailing <!-- align:x --> comment. Left is the
   * default for left-to-right text, so it is only written for right-to-left paragraphs. */
  function setAlign(el, a) {
    if (!el || !/^(P|H[1-6])$/.test(el.tagName)) return;
    if (a === "left" && el.getAttribute("dir") !== "rtl") delete el.dataset.align; else if (/^(left|center|right)$/.test(a)) el.dataset.align = a; else delete el.dataset.align;
  }
  /** Top-level paragraphs / headings the selection touches (for the floating toolbar's align buttons). */
  function selBlocks(st) {
    const r = selRange(st.ed); if (!r) return []; const out = [];
    const edge = (el, atEnd) => { const x = document.createRange(); x.selectNodeContents(el); if (atEnd) x.setEnd(r.endContainer, r.endOffset); else x.setStart(r.startContainer, r.startOffset); return !x.toString(); };
    $all("p, h1, h2, h3, h4, h5, h6", st.ed).forEach(el => {
      if (el.closest(".afe-ui") || !r.intersectsNode(el)) return;
      if (!r.collapsed && el.contains(r.endContainer) && !el.contains(r.startContainer) && edge(el, true)) return; // a triple-click selection ends at the start of the next block
      if (!r.collapsed && el.contains(r.startContainer) && !el.contains(r.endContainer) && edge(el, false)) return;
      out.push(el);
    });
    return out;
  }

  /* ---------- table tools ---------- */
  function tableBar(st) {
    const r = selRange(st.ed); const cell = r && r.startContainer && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest("td, th");
    if (!cell || !st.ed.contains(cell) || st.opts.readOnly) { if (st.tbar) { st.tbar.remove(); st.tbar = null; } return; }
    const table = cell.closest("table"); st.tcell = cell;
    if (!st.tbar) {
      const el = document.createElement("div"); el.className = "afe-tbar afe-ui"; el.setAttribute("role", "toolbar"); el.setAttribute("aria-label", IT("slash.table", "Table"));
      const b = (v, l, n, cls) => `<button type="button" class="afe-tb${cls ? " " + cls : ""}" data-tv="${v}" title="${E(n)}" aria-label="${E(n)}">${l}</button>`;
      el.innerHTML = b("rowAbove", "↑+", IT("t.rowAbove", "Add row above")) + b("rowBelow", "↓+", IT("t.rowBelow", "Add row below")) + b("colLeft", "←+", IT("t.colLeft", "Add column left")) + b("colRight", "→+", IT("t.colRight", "Add column right")) + b("delRow", "−row", IT("t.delRow", "Delete row")) + b("delCol", "−col", IT("t.delCol", "Delete column")) + b("head", "H", IT("t.head", "Header row on/off")) + b("cellCode", "{ }", LX("w12u.cellCode", "Code block in this cell")) + b("cellImg", "🖼", LX("w12u.cellImg", "Image in this cell")) + b("alignL", "⇤", IT("t.alignL", "Align column left")) + b("alignC", "↔", IT("t.alignC", "Centre column")) + b("alignR", "⇥", IT("t.alignR", "Align column right")) + AFE.tableTools.map(x => b(x.v, x.label, x.title(), x.cls)).join("") + b("delTable", "🗑", IT("t.delTable", "Delete table"));
      st.wrap.appendChild(el); st.tbar = el;
    }
    placeTableBar(st, table);
  }
  /** Put the table toolbar under the table, inside the editor and the visible window (the narrow task drawer included), and
   *  follow the table when it changes size (a column resize, a cell that wraps) — w10u, AppFlowy bug 3. */
  function placeTableBar(st, table) {
    const bar = st.tbar; if (!bar || !table || !table.isConnected) return;
    const w = st.wrap.getBoundingClientRect(), tr = table.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const room = Math.max(0, Math.min(w.right, vw - 4) - w.left); bar.style.maxWidth = room + "px";
    bar.style.top = (tr.bottom - w.top + 2) + "px";
    bar.style.left = Math.max(0, Math.min(tr.left - w.left, room - bar.offsetWidth)) + "px";
    if (typeof ResizeObserver === "undefined") return;
    if (!st.tbarRO) st.tbarRO = new ResizeObserver(() => { if (st.tbar && st.tbarT && st.tbarT.isConnected) placeTableBar(st, st.tbarT); });
    if (st.tbarT !== table) { st.tbarRO.disconnect(); st.tbarRO.observe(table); st.tbarRO.observe(st.wrap); st.tbarT = table; }
  }
  /** Table commands on the current cell: add / delete rows and columns, header row, alignment, sort, cell colour. */
  function tableCmd(st, v) {
    const cell = st.tcell; if (!cell || !cell.isConnected) return; const table = cell.closest("table"); const row = cell.parentElement; const ci = [...row.children].indexOf(cell);
    const rows = $all("tr", table); const mkCell = tag => { const c = document.createElement(tag); c.innerHTML = "<br>"; return c; };
    AFE.tableOps.forEach(o => o.before && o.before(table, v, cell));
    const al = (table.dataset.align || "").split(","); const setAl = (k, a) => { while (al.length <= k) al.push(""); al[k] = a; table.dataset.align = al.join(","); rows.forEach(r => { const c = r.children[k]; if (c) c.style.textAlign = a; }); };
    if (v === "rowAbove" || v === "rowBelow") { const nr = document.createElement("tr"); [...row.children].forEach(() => nr.appendChild(mkCell("td"))); if (row.parentElement.tagName === "THEAD") { const tb = table.tBodies[0] || table.appendChild(document.createElement("tbody")); tb.insertBefore(nr, tb.firstChild); } else if (v === "rowAbove") row.before(nr); else row.after(nr); placeCaret(nr.children[Math.min(ci, nr.children.length - 1)]); }
    else if (v === "colLeft" || v === "colRight") { rows.forEach(r => { const ref = r.children[ci]; const c = mkCell(ref ? ref.tagName.toLowerCase() : "td"); if (r.parentElement.tagName === "THEAD") c.textContent = IT("col", "Column {n}", { n: r.children.length + 1 }); if (!ref) r.appendChild(c); else if (v === "colLeft") ref.before(c); else ref.after(c); }); al.splice(v === "colLeft" ? ci : ci + 1, 0, ""); table.dataset.align = al.join(","); }
    else if (v === "delRow") { if (row.parentElement.tagName === "THEAD" || rows.length <= 1) return; const n = row.nextElementSibling || row.previousElementSibling; row.remove(); if (n) placeCaret(n.children[Math.min(ci, n.children.length - 1)]); }
    else if (v === "delCol") { if (row.children.length <= 1) return; rows.forEach(r => { if (r.children[ci]) r.children[ci].remove(); }); al.splice(ci, 1); table.dataset.align = al.join(","); placeCaret(row.children[Math.max(0, ci - 1)]); }
    else if (v === "head") {
      const thead = table.tHead;
      if (thead && !table.classList.contains("afe-nohead")) { const hr = thead.rows[0]; const nr = document.createElement("tr"); [...hr.children].forEach(c => { const d = document.createElement("td"); d.innerHTML = c.innerHTML; if (c.colSpan > 1) d.colSpan = c.colSpan; d.style.textAlign = c.style.textAlign; d.style.width = c.style.width; d.style.minWidth = c.style.minWidth; nr.appendChild(d); }); const tb = table.tBodies[0] || table.appendChild(document.createElement("tbody")); tb.insertBefore(nr, tb.firstChild); thead.remove(); table.classList.add("afe-nohead"); }
      else { const tb = table.tBodies[0]; const fr = tb && tb.rows[0]; if (!fr) return; const th = document.createElement("thead"); const nr = document.createElement("tr"); [...fr.children].forEach(c => { const h = document.createElement("th"); h.innerHTML = c.innerHTML; if (c.colSpan > 1) h.colSpan = c.colSpan; h.style.textAlign = c.style.textAlign; h.style.width = c.style.width; h.style.minWidth = c.style.minWidth; nr.appendChild(h); }); th.appendChild(nr); table.insertBefore(th, tb); fr.remove(); table.classList.remove("afe-nohead"); }
    }
    else if (v === "alignL" || v === "alignC" || v === "alignR") setAl(ci, { alignL: "left", alignC: "center", alignR: "right" }[v]);
    else if (v === "cellCode") { // wave 12 (AppFlowy row 16): a code block inside the cell
      if (cell.innerHTML === "<br>") cell.innerHTML = "";
      const pre = document.createElement("pre"); pre.className = "afe-cl-code"; pre.dataset.k = "code"; pre.spellcheck = false; pre.innerHTML = "<code><br></code>"; cell.appendChild(pre); placeCaret(pre.firstChild);
    }
    else if (v === "cellImg") { st.cellImg = cell; openMedia(st, "image"); return; } // an image inside the cell (insertMediaFrom)
    else if (v === "delTable") { const n = table.nextElementSibling; table.remove(); if (st.tbar) { st.tbar.remove(); st.tbar = null; } normalize(st); if (n) placeCaret(n); }
    const tool = AFE.tableTools.find(x => x.v === v); if (tool && tool.run(st, cell, table, ci) === false) return; // false: nothing to save
    AFE.tableOps.forEach(o => o.after && o.after(table, v));
    commit(st, true); tableBar(st);
  }
  document.addEventListener("selectionchange", () => { const a = document.activeElement; const st = a && STATES.get(a); if (st) tableBar(st); });

  /* ---------- find and replace ---------- */
  function openFind(st, replace) {
    if (!st.find) {
      const el = document.createElement("div"); el.className = "afe-find afe-ui"; el.setAttribute("role", "search");
      el.innerHTML = `<input class="ctl afe-find-q" placeholder="${E(IT("find", "Find in note"))}" aria-label="${E(IT("find", "Find in note"))}"><span class="afe-find-n muted" aria-live="polite"></span><button type="button" class="afe-fbtn" data-fd="prev" aria-label="${E(IT("findPrev", "Previous match"))}" title="${E(IT("findPrev", "Previous match"))}">↑</button><button type="button" class="afe-fbtn" data-fd="next" aria-label="${E(IT("findNext", "Next match"))}" title="${E(IT("findNext", "Next match"))}">↓</button><input class="ctl afe-find-r" placeholder="${E(IT("replaceWith", "Replace with"))}" aria-label="${E(IT("replaceWith", "Replace with"))}"><button type="button" class="btn sm" data-fd="rep">${E(IT("replace", "Replace"))}</button><button type="button" class="btn sm" data-fd="all">${E(IT("replaceAll", "Replace all"))}</button><button type="button" class="afe-fbtn" data-fd="close" aria-label="${E(IT("close", "Close"))}" title="${E(IT("close", "Close"))}">×</button>`;
      st.wrap.insertBefore(el, st.wrap.firstChild); st.find = { el, i: 0, hits: [] };
    }
    const r = selRange(st.ed); const sel = r && !r.collapsed ? r.toString() : ""; const q = $1(".afe-find-q", st.find.el); if (sel && sel.length < 80) q.value = sel;
    setTimeout(() => { (replace ? $1(".afe-find-r", st.find.el) : q).focus(); q.select(); }, 0); findRun(st);
  }
  /** Text ranges matching the find query in the editor (case-insensitive, UI parts skipped). */
  function findHits(st, q) {
    const hits = []; if (!q) return hits; const ql = q.toLowerCase();
    const w = document.createTreeWalker(st.ed, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement && n.parentElement.closest("[contenteditable=false]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) }); let n;
    while ((n = w.nextNode())) { const v = n.nodeValue.toLowerCase(); let i = v.indexOf(ql); while (i >= 0) { hits.push({ n, i, len: q.length }); i = v.indexOf(ql, i + ql.length); } }
    return hits;
  }
  /** Run the find bar: highlight every hit (CSS highlights), mark the current one and update the count. */
  function findRun(st, keep) {
    const f = st.find; if (!f) return; const q = $1(".afe-find-q", f.el).value; f.hits = findHits(st, q); if (!keep) f.i = 0; f.i = Math.min(f.i, Math.max(0, f.hits.length - 1));
    $1(".afe-find-n", f.el).textContent = q ? (f.hits.length ? IT("findN", "{n} of {total}", { n: f.i + 1, total: f.hits.length }) : IT("noMatch", "No matches")) : "";
    try {
      if (window.CSS && CSS.highlights && typeof Highlight === "function") {
        const ranges = f.hits.map(h => { const r = document.createRange(); r.setStart(h.n, h.i); r.setEnd(h.n, h.i + h.len); return r; });
        CSS.highlights.set("afe-find", new Highlight(...ranges)); if (ranges[f.i]) CSS.highlights.set("afe-find-cur", new Highlight(ranges[f.i])); else CSS.highlights.delete("afe-find-cur");
        const cur = ranges[f.i]; if (cur && !keep) { const rect = cur.getBoundingClientRect(); const el = cur.startContainer.parentElement; if (el && (rect.top < 0 || rect.bottom > innerHeight)) el.scrollIntoView({ block: "center" }); }
      }
    } catch (e) { /* no highlights in this browser: the count is shown */ }
  }
  /** Find bar commands: next, previous, replace, replace all, close. */
  function findCmd(st, v) {
    const f = st.find; if (!f) return;
    if (v === "close") { f.el.remove(); st.find = null; try { CSS.highlights.delete("afe-find"); CSS.highlights.delete("afe-find-cur"); } catch (e) { /* the browser does not have this */ } st.ed.focus(); return; }
    if (!f.hits.length) return;
    if (v === "next" || v === "prev") { f.i = (f.i + (v === "next" ? 1 : -1) + f.hits.length) % f.hits.length; findRun(st, true); return; }
    const rep = $1(".afe-find-r", f.el).value;
    if (v === "rep") { const h = f.hits[f.i]; h.n.nodeValue = h.n.nodeValue.slice(0, h.i) + rep + h.n.nodeValue.slice(h.i + h.len); commit(st, true); findRun(st, true); return; }
    if (v === "all") { const n = f.hits.length; for (let k = f.hits.length - 1; k >= 0; k--) { const h = f.hits[k]; h.n.nodeValue = h.n.nodeValue.slice(0, h.i) + rep + h.n.nodeValue.slice(h.i + h.len); } commit(st, true); findRun(st); toast(IT("replacedN", "Replaced {count} matches", { count: n })); }
  }

  /** Minutes to read a Markdown text at 200 words a minute, the words counted as the word count does (so a script written
   *  without spaces is split by the browser's word rules); 0 for a text without words, else at least 1
   *  (docs/benchmarks/GAPS-INDUSTRY.md row D15). */
  const readMinutes = md => { const w = stats(md).words; return w ? Math.max(1, Math.ceil(w / 200)) : 0; };
  /** Update the editor's word count line, with the reading time after it (unless the editor is mounted with count: false). */
  function updateCount(st) {
    if (st.opts.count === false) return;
    let el = st.countEl; if (!el || !el.isConnected) { el = document.createElement("div"); el.className = "afe-count afe-ui muted"; el.setAttribute("aria-live", "polite"); st.wrap.appendChild(el); st.countEl = el; }
    const md = st.opts.readOnly && st.opts.value != null ? st.opts.value : htmlToMd(st.ed), s = stats(md), min = readMinutes(md); let txt = IT("count", "{words, plural, one {# word} other {# words}} · {chars, plural, one {# character} other {# characters}}", { words: s.words, chars: s.chars });
    if (!/\d/.test(txt)) txt = s.words + " words · " + s.chars + " characters";
    el.textContent = min ? txt + " · " + IT("readTime", "{min} min read", { min }) : txt; // one write, so the line changes once
  }

  /* ---------- live code highlighting (keeps the caret) ---------- */
  function codeSoon(st, pre) { clearTimeout(st.codeTimer); st.codeTimer = setTimeout(() => rehighlight(st, pre), 350); }
  /** Re-highlight a code block after typing, keeping the caret's text offset. */
  function rehighlight(st, pre) {
    if (!pre || !pre.isConnected) return; const box = pre.closest(".afe-code"); const lang = box ? box.dataset.lang : ""; const code = $1("code", pre) || pre;
    const r = selRange(st.ed); let off = null; if (r && pre.contains(r.startContainer)) off = textBefore(pre, r).length;
    const txt = textOf(pre); code.innerHTML = highlight(txt, lang) || "<br>"; if (/\n$/.test(txt) && !/\n\n$/.test(txt)) { /* keep a trailing line visible */ code.appendChild(document.createTextNode("")); }
    if (off != null) { const w = document.createTreeWalker(code, NodeFilter.SHOW_TEXT); let n, left = off; while ((n = w.nextNode())) { if (left <= n.length) { const nr = document.createRange(); nr.setStart(n, left); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); break; } left -= n.length; } }
    if (box && lang === "mermaid") { const m = $1(".afe-mermaid", box); if (m) { m.dataset.done = txt; renderMermaid(m, txt); } }
    if (box && PREVIEWS[lang]) { syncPv(box, lang); runPreviews(box, "edit"); } // registered previews (```dot, …) draw live too
    if (st.last) st.last.html = curHTML(st);
  }

  /* ---------- toolbar / UI clicks and keys outside the editable area ---------- */
  function onUiClick(st, e) {
    const t = e.target; if (st.ed.contains(t)) return;
    const fb = t.closest(".afe-fb"); if (fb) { floatCmd(st, fb.dataset.fv, fb); return; }
    const sw = t.closest(".afe-sw"); if (sw) { const pnl = st.panel; applyColor(st, sw.dataset.ck, sw.dataset.c); if (pnl) closePanel(st); return; }
    const mi = t.closest(".afe-mi"); if (mi && st.menu) { pickMenu(st, +mi.dataset.k); return; }
    const plus = t.closest(".afe-plus"); if (plus && st.hbBlock) { const blk = st.hbBlock; const p = Object.assign(document.createElement("p"), { dir: "auto" }); p.textContent = "/"; blk.after(p); st.ed.focus(); placeCaret(p, true); commit(st, true); openMenu(st, "slash", slashItems(""), { start: { node: p.firstChild, off: 0 }, label: IT("slashMenu", "Insert a block"), onPick: it => it.run(st) }); return; }
    const tb = t.closest(".afe-tb"); if (tb) { tableCmd(st, tb.dataset.tv); return; }
    const fd = t.closest("[data-fd]"); if (fd) { findCmd(st, fd.dataset.fd); return; }
    const rt = t.closest("[data-afe-rt]"); if (rt) { toolbarCmd(st, rt.dataset.afeRt, rt); return; }
    const ok = t.closest(".afe-date-ok"); if (ok && st.menu) { const pop = st.menu.el; const d = $1(".afe-date-in", pop).value, tm = $1(".afe-time-in", pop).value, rem = $1(".afe-date-rem", pop).checked; closeMenu(st); restoreSel(st); if (d) insertDate(st, d, tm || (rem ? "09:00" : ""), rem); return; }
  }
  /** Keep a code block's registered preview box (AFE.registerPreview: Graphviz and others) in step with its language. */
  function syncPv(box, lang) {
    let pv = $1(".afe-pv", box);
    if (pv && pv.dataset.pv !== lang) { pv.remove(); pv = null; }
    if (!pv && PREVIEWS[lang]) { pv = document.createElement("div"); pv.className = "afe-pv"; pv.dataset.pv = lang; pv.contentEditable = "false"; box.appendChild(pv); }
  }
  /** Changes in the editor's own UI (turn-into picker, code language, colour inputs). */
  function onUiChange(st, e) {
    const t = e.target;
    if (t.classList.contains("afe-turn")) { const v = t.value; t.value = ""; if (v) { st.ed.focus(); if (st.turnRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(st.turnRange); } turnInto(st, v); } return; }
    if (t.classList.contains("afe-code-lang")) { const box = t.closest(".afe-code"); box.dataset.lang = t.value; const code = $1("pre code", box); if (code) code.className = t.value ? "language-" + t.value : ""; let mm = $1(".afe-mermaid", box); if (t.value === "mermaid" && !mm) { mm = document.createElement("div"); mm.className = "afe-mermaid"; mm.contentEditable = "false"; box.appendChild(mm); } else if (t.value !== "mermaid" && mm) mm.remove(); syncPv(box, t.value); rehighlight(st, $1("pre", box)); afterRender(st); commit(st, true); }
  }
  /** Keys in the editor's own UI fields (find bar, link and media panels). */
  function onUiKey(st, e) {
    const t = e.target; if (st.ed.contains(t)) return;
    if (t.classList && t.classList.contains("afe-find-q")) { if (e.key === "Enter") { e.preventDefault(); findCmd(st, e.shiftKey ? "prev" : "next"); } if (e.key === "Escape") { e.preventDefault(); findCmd(st, "close"); } e.stopPropagation(); return; }
    if (t.classList && t.classList.contains("afe-find-r")) { if (e.key === "Enter") { e.preventDefault(); findCmd(st, "rep"); } if (e.key === "Escape") { e.preventDefault(); findCmd(st, "close"); } e.stopPropagation(); return; }
    if (e.key === "Escape" && (st.panel || st.menu)) { e.preventDefault(); e.stopPropagation(); closePanel(st); closeMenu(st); st.ed.focus(); }
    if (/^(INPUT|TEXTAREA)$/.test(t.tagName)) e.stopPropagation();
  }
  /* extra buttons added to the drawer's fixed toolbar (js/tasks/rich-text-editor.js .ux-rt-bar) */
  const RT_EXTRA = [["underline", "U", "Underline (Ctrl+U)"], ["color", "A", "Text and background colour"], ["divider", "—", "Divider", "slash.divider"], ["codeblock", "{ }", "Code block", "slash.code"], ["callout", "💡", "Callout", "slash.callout"], ["toggle", "▸", "Toggle list", "slash.toggle"], ["math", "∑", "Math equation", "slash.math"], ["insert", "+", "Insert a block (or type /)"], ["find", "🔍", "Find and replace (Ctrl+F)"]];
  /** Run a toolbar button's command (marks, headings, lists, blocks, undo / redo, find). */
  function toolbarCmd(st, v, btn) {
    st.ed.focus(); if (!selRange(st.ed)) placeCaret(st.ed, true);
    if (v === "underline") exec(st, "underline");
    else if (v === "color") { const r = selRange(st.ed); if (!r || r.collapsed) { toast(IT("selectFirst", "Select some text first.")); return; } floatCmd(st, "color", btn); }
    else if (v === "divider") insertBlock(st, "<hr>");
    else if (v === "codeblock") insertCode(st, "");
    else if (v === "callout") insertBlock(st, BLOCK_SNIPPET.callout(), FOCUS_OF.callout);
    else if (v === "toggle") insertBlock(st, BLOCK_SNIPPET.toggle(), FOCUS_OF.toggle);
    else if (v === "math") insertMath(st);
    else if (v === "insert") openMenu(st, "slash", slashItems(""), { label: IT("slashMenu", "Insert a block"), onPick: it => it.run(st) });
    else if (v === "find") openFind(st);
  }

  /* ---------- taking in a synced text while open (round-3 audit fix; js/sync/edit-merge.js) ---------- */
  /** Show md in an open editor block by block: top-level blocks whose Markdown is unchanged keep their nodes (and the caret
   *  and selection in them); changed, new and removed blocks are replaced, inserted, dropped. When the caret's block itself
   *  is replaced the caret goes to the same text offset in the block that takes its place. The undo baseline moves on (an
   *  undo does not bring back another person's removed text). */
  function patchState(st, md) {
    const ed = st.ed; const isBlock = n => n.nodeType === 1 ? !n.classList.contains("afe-ui") : n.nodeType === 3 && !!n.nodeValue.trim();
    const t = document.createElement("template"); t.innerHTML = held(st, mdToHtml(md));
    const nw = [...t.content.childNodes].filter(isBlock), old = [...ed.childNodes].filter(isBlock);
    const mdOf = n => { const d = document.createElement("div"); d.appendChild(n.cloneNode(true)); return htmlToMd(d); };
    const om = old.map(mdOf), nm = nw.map(mdOf);
    if (om.length === nm.length && om.every((x, i) => x === nm[i])) return false;
    // the caret: its top-level block and text offset in it
    const s = getSelection(); let cb = -1, off = 0;
    if (s && s.rangeCount && ed.contains(s.anchorNode)) {
      cb = old.findIndex(n => n === s.anchorNode || n.contains(s.anchorNode));
      if (cb >= 0) { try { const r = document.createRange(); r.setStart(old[cb], 0); r.setEnd(s.anchorNode, s.anchorOffset); off = r.toString().length; } catch (e) { off = 0; } }
    }
    // unchanged blocks: a longest common subsequence of the two Markdown lists
    const n = om.length, m = nm.length, match = new Array(m).fill(-1);
    if (n * m <= 250000) {
      const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = om[i] === nm[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      for (let i = 0, j = 0; i < n && j < m;) { if (om[i] === nm[j]) { match[j] = i; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
    }
    const kept = new Set(match.filter(x => x >= 0));
    /** The new block that takes old block i's place: the one in the same changed stretch at the same position. */
    const placeOf = i => {
      let before = -1; for (let j = 0; j < m; j++) if (match[j] >= 0 && match[j] < i) before = j;
      let prevOld = -1; for (let k = i - 1; k >= 0; k--) if (kept.has(k)) { prevOld = k; break; }
      const j = before + 1 + (i - prevOld - 1); return j < m && match[j] < 0 ? j : before + 1 < m && match[before + 1] < 0 ? before + 1 : null;
    };
    // a block holding a live co-editing session (step S7, js/spaces/live-edit.js) keeps its node, whose text the session owns, in
    // place of the changed block of the same kind at its position (a synced save can be a moment older than the session)
    if (LIVE_HOOKS.length) old.forEach((o, i) => { if (kept.has(i) || !liveKeep(o)) return; const j = placeOf(i); if (j != null && nw[j].nodeName === o.nodeName) { match[j] = i; kept.add(i); } });
    // where the caret's block goes when it is replaced
    let caretTo = null;
    if (cb >= 0 && !kept.has(cb)) caretTo = placeOf(cb);
    old.forEach((o, i) => { if (!kept.has(i)) o.remove(); });
    let ref = null; const placed = [];
    for (let j = m - 1; j >= 0; j--) {
      const node = match[j] >= 0 ? old[match[j]] : nw[j];
      if (match[j] < 0 || node.nextSibling !== ref) ed.insertBefore(node, ref);
      placed[j] = node; ref = node;
    }
    if (caretTo != null && placed[caretTo]) {
      const host = placed[caretTo]; const tw = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let left = off, tn = null, at = 0;
      for (let x = tw.nextNode(); x; x = tw.nextNode()) { tn = x; if (left <= x.length) { at = left; break; } left -= x.length; at = x.length; }
      try { const r = document.createRange(); if (tn) r.setStart(tn, Math.min(at, tn.length)); else r.setStart(host, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r); } catch (e) { /* caret stays where the browser put it */ }
    }
    if (!st.opts.readOnly) normalize(st);
    afterRender(st); st.last = snapshot(st); st.h.md = htmlToMd(ed); updateCount(st);
    return true;
  }
  /** Register an editor with js/sync/edit-merge.js: o.track = {coll, id, field}; the editor shows synced changes block by block and
   *  its saves are rebased on the stored text (write = the host's onChange). */
  function trackEditor(st, tr, value, write) {
    if (!tr || !tr.coll || tr.id == null || !tr.field || typeof EditMerge !== "object" || !EditMerge.track) return null;
    // what the editor would save: the Markdown it was last given while its DOM is untouched since (a Markdown → HTML →
    // Markdown round trip may write a block slightly differently, which must not read as the user's edit)
    st.shownMd = { md: value, html: st.ed.innerHTML };
    const get = () => (st.shownMd && st.shownMd.html === st.ed.innerHTML ? st.shownMd.md : htmlToMd(st.ed));
    return EditMerge.track(tr.coll, tr.id, tr.field, { value, get, set: md => { patchState(st, md); if (tr.after) tr.after(st.ed); st.shownMd = { md, html: st.ed.innerHTML }; }, write, alive: () => st.ed.isConnected && STATES.get(st.ed) === st });
  }

  /* ======================================================================
     HOSTS: AFE.mount AND THE TASK DRAWER
     ====================================================================== */
  function mount(host, opts) {
    opts = Object.assign({ value: "" }, opts || {});
    const wrap = document.createElement("div"); wrap.className = "afe-wrap afe-mounted" + (opts.readOnly ? " afe-ro" : "");
    const ed = document.createElement("div"); ed.className = "afe-ed md-notes"; ed.setAttribute("role", "textbox"); ed.setAttribute("aria-multiline", "true");
    ed.setAttribute("aria-label", opts.label || IT("aria", "Document"));
    if (opts.placeholder !== false) ed.dataset.ph = opts.placeholder || IT("ph", "Type / for blocks, @ for dates, : for emoji");
    wrap.appendChild(ed); host.innerHTML = ""; host.appendChild(wrap);
    let st = null;
    const setRO = ro => {
      if (ro) { ed.removeAttribute("contenteditable"); ed.setAttribute("aria-readonly", "true"); ed.innerHTML = held({ opts }, window.RTC && opts.hold ? RTC.hold(opts.hold(), () => renderHTML(opts.value)) : renderHTML(opts.value)); ed.setAttribute("data-afe", "1"); $all(".afe-mermaid", ed).forEach(m => renderMermaid(m, m.dataset.src || "")); if (ed.querySelector(".afe-math,.afe-imath") && !window.katex) wantKatex(); }
      else { ed.contentEditable = "true"; ed.removeAttribute("aria-readonly"); ed.innerHTML = held({ opts }, mdToHtml(opts.value)); }
    };
    setRO(!!opts.readOnly);
    st = create(ed, Object.assign({}, opts, { wrap, key: opts.key || ed, onChange: md => { opts.value = md; if (opts.onChange) opts.onChange(md); } }));
    const tracked = opts.readOnly ? null : trackEditor(st, opts.track, String(opts.value || ""), md => { opts.value = md; if (opts.onChange) opts.onChange(md); });
    const api = {
      el: ed,
      getValue: () => (opts.readOnly ? String(opts.value || "") : htmlToMd(ed)),
      setValue: v => { opts.value = String(v || ""); setRO(!!opts.readOnly); st.last = snapshot(st); afterRender(st); updateCount(st); },
      /** Show v block by block, keeping the caret (js/sync/edit-merge.js; no onChange). */
      patch: v => { opts.value = String(v || ""); if (opts.readOnly) { setRO(true); return true; } return patchState(st, opts.value); },
      setReadOnly: ro => { if (!opts.readOnly) opts.value = htmlToMd(ed); opts.readOnly = !!ro; st.opts.readOnly = !!ro; wrap.classList.toggle("afe-ro", !!ro); setRO(!!ro); afterRender(st); },
      focus: () => { ed.focus(); placeCaret(ed, true); },
      undo: () => undo(st, false), redo: () => undo(st, true),
      destroy: () => { if (tracked) tracked.close(); destroy(st); wrap.remove(); }
    };
    return api;
  }
  /** Take over the drawer's rich editor (#ux-rich, js/tasks/rich-text-editor.js): AFE renders and saves the notes; the fixed toolbar stays. */
  function attachDrawer() {
    const ed = $1("#drawer #ux-rich"); const t = S.tasks[S.openId]; if (!ed || !t || ed.hasAttribute("data-afe")) return;
    ed.innerHTML = window.RTC ? RTC.holdHTML(t, mdToHtml(t.notes || "")) : mdToHtml(t.notes || "");
    ed.dataset.ph = IT("phDrawer", "Add notes… Type / for blocks, # for a heading, - for a list, [] for a to-do");
    const wrap = ed.parentElement;
    const bar = $1(".ux-rt-bar", wrap);
    if (bar && !bar.querySelector("[data-afe-rt]")) bar.insertAdjacentHTML("beforeend", RT_EXTRA.map(([v, l, n, key]) => `<button type="button" class="ux-rt-b afe-rtb" data-afe-rt="${v}" data-v="afe-${v}" title="${E(IT(key || "rt." + v, n))}" aria-label="${E(IT(key || "rt." + v, n))}">${E(l)}</button>`).join(""));
    const ro = !!(t.deletedAt);
    if (ro) ed.contentEditable = "false";
    const save = md => { const cur = S.tasks[t.id]; if (!cur || md === (cur.notes || "")) return; cur.notes = md; if (typeof saveTaskSoon === "function") saveTaskSoon(cur); else saveTask(cur); scheduleRender(); };
    const st = create(ed, { wrap, key: "task:" + t.id, task: t.id, readOnly: ro, onChange: save });
    // synced changes to the notes while the drawer is open (js/sync/edit-merge.js): taken in block by block; saves rebased
    if (drawerTrack) drawerTrack.close();
    drawerTrack = ro ? null : trackEditor(st, { coll: "tasks", id: t.id, field: "notes" }, t.notes || "", save);

    const h = HIST.get("task:" + t.id); if (h && h.md != null && h.md !== (t.notes || "")) { h.undo.length = 0; h.redo.length = 0; }
    st.last = snapshot(st);
    const pb = K.pendingBlock; if (pb && pb.task === t.id) { const b = ed.querySelector(`[data-bid="${CSS.escape(pb.bid)}"]`); K.pendingBlock = null; if (b) setTimeout(() => { b.scrollIntoView({ block: "center" }); b.classList.add("afe-flash"); setTimeout(() => b.classList.remove("afe-flash"), 1600); }, 50); }
  }
  let drawerTrack = null;
  /** A link to a block of a task's notes: this app's address with ?afeblock=<id>#task-<id>. */
  function blockLink(taskId, bid) { try { const u = new URL(location.href); u.hash = ""; u.searchParams.set("afeblock", bid); return u.href.replace(/#$/, "") + "#task-" + taskId; } catch (e) { return "#task-" + taskId; } }

  /* the editing API (js/notes/editor-core.js documents each) and the drawer hook editor-core.js's DRAWER_AFTER entry calls */
  Object.assign(AFE, {
    tableOps: [], // around every table toolbar command: {before?(table, v, cell), after?(table, v)} (merged cells, js/notes/editor-tables.js)
    tableTools: [], // more table toolbar buttons: {v, label, title(), cls?, run(st, cell, table, column) → false when nothing changed} (js/notes/editor-tables.js)
    mount, readMinutes, insertHTML: (st, html) => insertBlock(st, html), insertInline: (st, html) => insertAtomHTML(st, html), // insertInline: an atom at the caret (js/notes/page-marks.js)
    commit: st => { if (st && st.ed) { normalize(st); commit(st, true); } },
    replaceBlock: (st, el, md) => { const t = document.createElement("template"); t.innerHTML = held(st, mdToHtml(md)); const nodes = [...t.content.childNodes]; el.replaceWith(...nodes); afterRender(st); normalize(st); commit(st, true); return nodes; },
    patch: (st, md) => patchState(st, md),
    liveApplied: st => { if (!st || !st.ed) return; st.last = snapshot(st); change(st); }
  });
  K.attachDrawer = attachDrawer;
  /* the editing UI's rules (menus, pop-ups, toolbars, block handles, find bar), moved here from js/notes/editor-core.js */
  addStyle(`
  .afe-mi{display:flex;gap:8px;align-items:center;width:100%;padding:6px 8px;border-radius:6px;text-align:start;color:var(--fg)} .afe-mi.on,.afe-mi:hover{background:var(--accent-soft)}
  .afe-mi-ic{width:26px;text-align:center;font-weight:600;color:var(--muted)} .afe-mi-l{flex:1;min-width:0} .afe-mi-h{font-size:12px} .afe-mi-none{padding:8px}
  .afe-emoji-grid,.afe-m-emoji{display:grid;grid-template-columns:repeat(8,1fr);min-width:0;width:min(300px,100%)} .afe-m-emoji .afe-mi{justify-content:center;padding:4px} .afe-m-emoji .afe-mi-ic{width:auto;font-size:18px;color:inherit} .afe-m-emoji .afe-mi-l{display:none}
  .afe-m-emoji:empty{display:none}
  .afe-date-pick{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 8px;border-top:1px solid var(--line)}
  .afe-float{display:flex;flex-wrap:wrap;gap:1px;padding:3px;max-width:100%}
  .afe-fb,.afe-tb,.afe-ib,.afe-fbtn{min-width:28px;height:28px;padding:0 6px;border-radius:6px;color:var(--fg);font:600 13px var(--f-body)} .afe-fb:hover,.afe-tb:hover,.afe-ib:hover,.afe-fbtn:hover,.afe-ib.on{background:var(--surface-2)}
  .afe-turn{height:28px;border:0;background:transparent;color:var(--fg);font:13px var(--f-body);max-width:120px}
  .afe-panel{padding:8px;display:flex;flex-direction:column;gap:6px;min-width:240px;max-width:min(360px,100%)} .afe-pop-h{font-weight:600;font-size:12px;color:var(--muted)}
  .afe-sws{display:grid;grid-template-columns:repeat(10,1fr);gap:3px} .afe-sw{width:26px;height:26px;border-radius:6px;border:1px solid var(--line);font-weight:700}
  .afe-emoji-row{display:grid;grid-template-columns:repeat(8,1fr);gap:2px} .afe-co-e{font-size:18px;padding:3px;border-radius:6px} .afe-co-e:hover{background:var(--surface-2)}
  .afe-co-kinds{display:flex;flex-wrap:wrap;gap:4px} .afe-co-k{padding:3px 8px;border-radius:12px;border:1px solid var(--line);font-size:12px} .afe-co-k.on{outline:2px solid var(--accent)}
  .afe-co-note{background:color-mix(in srgb,#1c7ed6 15%,var(--surface))} .afe-co-tip{background:color-mix(in srgb,#2f9e44 15%,var(--surface))} .afe-co-important{background:color-mix(in srgb,#7048e8 15%,var(--surface))} .afe-co-warning{background:color-mix(in srgb,#d9a400 18%,var(--surface))} .afe-co-caution{background:color-mix(in srgb,#e03131 15%,var(--surface))}
  .afe-math-prev{min-height:28px;text-align:center;overflow-x:auto} .afe-math-in{font:12.5px var(--f-mono);width:100%}
  .afe-media-atts{display:flex;flex-wrap:wrap;gap:4px} .afe-att{display:flex;flex-direction:column;align-items:center;gap:2px;width:72px;font-size:11px;padding:3px;border:1px solid var(--line);border-radius:6px;overflow:hidden} .afe-att img{width:64px;height:44px;object-fit:cover} .afe-att span{max-width:66px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .afe-plus,.afe-grip{width:17px;height:22px;border-radius:5px;color:var(--muted);font:600 14px var(--f-body);cursor:pointer;line-height:1} .afe-grip{cursor:grab;letter-spacing:-3px;font-size:12px} .afe-plus:hover,.afe-grip:hover{background:var(--surface-2);color:var(--fg)}
  .afe-dragging{opacity:.4} .afe-drop{position:absolute;height:2px;background:var(--accent);border-radius:2px;pointer-events:none}
  .afe-tbar{display:flex;flex-wrap:nowrap;gap:1px;padding:2px;max-width:100%;overflow-x:auto}
  .afe-find{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:4px;margin-bottom:4px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2)} .afe-find .ctl{flex:1 1 110px;min-width:0;height:28px} .afe-find-n{font-size:12px;min-width:56px}
  .afe-ibar{min-width:0} .afe-ibar-row{flex-wrap:wrap;gap:1px} .afe-cap-f .ctl{flex:1;min-width:0}
  .afe-rtb{opacity:.92}
  `);
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/notes/editor-core.js, js/notes/pages.js until 2026-12).
addStyle(`
  .afe-hb{position:absolute;display:flex;gap:0;opacity:.0;transition:opacity .12s;pointer-events:none}
  .afe-wrap:hover .afe-hb:not([hidden]){opacity:1;pointer-events:auto}
  .afe-count{font-size:11.5px;text-align:end;margin-top:2px}
  .afe-sep{width:1px;align-self:stretch;background:var(--line);margin:0 2px}
  .afe-ro .afe-hb,.afe-ro .afe-float{display:none}
  .afp-seg:last-child .afe-mounted .afe-ed{min-height:96px}
  .afp-seg .afe-count{display:none}
`);
