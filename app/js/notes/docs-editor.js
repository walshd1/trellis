/* Editor fixes and gaps (prefix dxk; FULL-AFFINE 2/24/131, FULL-ANYTYPE 45/65/66/72/73). Clean-room from the auditors' specs.
 * The block editor itself (editor.js) gained H4–H6 (#### … ######, slash, Turn into), the dots divider (* * *,
 * "*** " shortcut, slash "Dots divider") and Ctrl+Alt+0–9 turn-into (0 text, 1–3 headings, 4 quote, 5 callout, 6 to-do,
 * 7 bullets, 8 numbers, 9 toggle; only when the key is the digit itself, so AltGr layouts keep typing their characters;
 * the keyboard presets never see keys typed in an editor). This module adds, through the editor's registries:
 *  - Copy link to block / page: <app address>?docblock=<blockId>#page-<id> (and #page-<id> for the page). Opening such an
 *    address, here or on another device, opens the page and scrolls to the block (flash); clicking such a link inside the app
 *    does the same without reloading.
 *  - Block selection: Esc in a page's editor selects the block around the caret; ↑ / ↓ move, Shift+↑ / ↓ extend; Ctrl+C /
 *    Ctrl+X copy / cut the blocks as Markdown; Delete / Backspace delete them; Ctrl+D duplicates; Alt+Shift+↑ / ↓ move them;
 *    Enter or Esc goes back to typing; a click anywhere ends it.
 *  - Property block: a line `[[prop:<key>]]` shows a property of the page or task it is in, `[[prop:task:<id>:<key>]]` one of
 *    another task; task properties edit in place (status, dates, priority). Slash item "Property".
 *  - "Links to / links from" panel on every page: pages, tasks, projects and web addresses this page links to, and pages and
 *    tasks linking here.
 * API: DXK = {blockLink(pid, bid), pageLink(pid), sel(), props(kind), test}. Tests: test/docs-editor.smoke.js (DXK-xx). */
"use strict";
const DocsEditor = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1, $all } = DX;
  const W = { test: {} };

  /* ---------- links to blocks and pages ---------- */
  const appBase = () => { try { const u = new URL(location.href); u.hash = ""; u.search = ""; return u.href.replace(/#$/, ""); } catch (e) { return ""; } };
  const blockLink = (pid, bid) => `${appBase()}?docblock=${encodeURIComponent(bid)}#page-${pid}`;
  const pageLink = pid => `${appBase()}#page-${pid}`;
  AFE.registerBlockLink((st, bid) => { const d = st.wrap && st.wrap.closest && st.wrap.closest("[data-afp-doc]"); const key = d && d.dataset.afpDoc; const u = key && !key.startsWith("t:") ? blockLink(key, bid) : ""; if (u) W.lastLink = u; return u; });
  let pending = null;
  (function take() { try { const u = new URL(location.href); const b = u.searchParams.get("docblock"); const m = /^#page-([A-Za-z0-9_-]+)$/.exec(u.hash); if (!b || !/^[a-z0-9]{4,12}$/.test(b) || !m) return; u.searchParams.delete("docblock"); history.replaceState(null, "", u.href); pending = { pid: m[1], bid: b, until: Date.now() + 30000 }; } catch (e) { /* no URL API */ } })();
  /** Scroll the open page to a block (data-bid) and flash it. @param {string} bid @returns {boolean} whether the block was found */
  function flashBlock(bid) {
    const el = $1(`#viewBody .afp-seg [data-bid="${CSS.escape(bid)}"]`); if (!el) return false;
    el.scrollIntoView({ block: "center" }); el.classList.add("afe-flash", "dxk-flash"); setTimeout(() => el.classList.remove("afe-flash", "dxk-flash"), 1800); W.flashed = bid; return true;
  }
  AFTER.push(m => { if (!pending || !m || m.kind !== "afp-page" || m.pageId !== pending.pid) return; const b = pending.bid; if (Date.now() > pending.until) { pending = null; return; } setTimeout(() => { if (flashBlock(b)) pending = null; }, 80); });
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
    let u; try { u = new URL(a.getAttribute("href"), location.href); } catch (x) { return; }
    const m = /^#page-([A-Za-z0-9_-]+)$/.exec(u.hash); if (!m || u.origin !== location.origin || u.pathname !== location.pathname) return;
    e.preventDefault(); const b = u.searchParams.get("docblock");
    if (b && /^[a-z0-9]{4,12}$/.test(b)) pending = { pid: m[1], bid: b, until: Date.now() + 30000 };
    if (S.route === "page-" + m[1] && b) { pending = null; flashBlock(b); } else go("page-" + m[1]);
  }, true);
  AFP.moreItems.push((p, b) => b("dxk-pagelink", "link", IT("ed.copyPage", "Copy link to page")));
  ACT["dxk-pagelink"] = (el, e, c) => { closeModal(); DX.copy(pageLink(c.v), IT("ed.pageCopied", "Link to page copied")); };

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
  AFE.registerKey(onKey);
  document.addEventListener("mousedown", e => { if (B.st && !(e.target.closest && e.target.closest("#dxk-btb"))) clear(false); }, true);
  W.sel = () => B.sel.slice();

  /* ---------- property blocks ---------- */
  const PAGE_PROPS = { created: "Created", updated: "Last edited", words: "Words", backlinks: "Linked from", favorite: "Favourite", parent: "Parent page" };
  const TASK_PROPS = { status: "Status", due: "Due", start: "Start", planned: "Planned", priority: "Priority", project: "Project", tags: "Tags", assignee: "Assignee", estimate: "Estimate" };
  const PROP_RE = /^\s*\[\[prop:(?:task:([A-Za-z0-9_-]{1,80}):)?([a-z]+|cf:[A-Za-z0-9_-]{1,60}|om:[A-Za-z0-9_-]{1,80})\]\]\s*$/;
  AFE.registerBlock({ id: "prop", line: PROP_RE, render: (md, mode, m) => { m = m || PROP_RE.exec(md) || []; return `<span class="dxk-prop" data-task="${esc(m[1] || "")}" data-key="${esc(m[2] || "")}" data-mode="${mode}">${esc(m[2] || "")}</span>`; } });
  /* om:<propId>: a property of the object model (its type's, its own, any library property it holds), shown with the
     same editor as the panel under the title (js/objects/objects-ui.js mountPropEditor); it follows renames and says when the
     property was deleted. */
  const omProp = k => { try { return k.startsWith("om:") ? OM.prop(k.slice(3)) : null; } catch (e) { return null; } };
  /** The display name of a property key (page and task built-ins, custom fields cf:, object properties om:). @param {string} k @param {object} [task] */
  const label = (k, task) => (k.startsWith("om:") ? (omProp(k) || {}).name || IT("ed.propGone", "Deleted property") : k.startsWith("cf:") ? ((task && S.projects[task.projectId] && (S.projects[task.projectId].fields || []).find(f => "cf:" + f.id === k)) || {}).name || k : IT("ed.p." + k, (task ? TASK_PROPS : PAGE_PROPS)[k] || k));
  /** The text of a property for a property block: page facts (created, updated, words, links …) or task fields (status, dates, priority, project, tags, custom fields). @param {string} key @param {{page?, task?}} ctx */
  function valueOf(key, ctx) {
    if (ctx.page) {
      const p = ctx.page; const plain = String(p.body || "").replace(/\[\[[^\]]*\]\]/g, " ");
      if (key === "created") return DX.fmtWhenTs(p.createdAt); if (key === "updated") return DX.fmtWhenTs(p.updatedAt);
      if (key === "words") return String((plain.match(/\S+/g) || []).length); if (key === "favorite") return p.favorite ? "★" : "—";
      if (key === "backlinks") { try { return String(AFP.backlinks(p.id).length); } catch (e) { return "0"; } }
      if (key === "parent") { const q = p.parentId && DX.page(p.parentId); return q ? DX.titleOf(q) : "—"; }
      return "—";
    }
    const t = ctx.task; if (!t) return IT("ed.noTask", "Task not found");
    if (key === "status") { try { return STATUS[t.status] || t.status; } catch (e) { return t.status; } }
    if (key === "project") return (S.projects[t.projectId] || {}).name || "—";
    if (key === "tags") return (t.tags || []).join(", ") || "—";
    if (key === "priority") return t.priority ? "P" + t.priority : "—";
    if (key.startsWith("cf:")) { const f = ((S.projects[t.projectId] || {}).fields || []).find(x => "cf:" + x.id === key); if (!f) return "—"; try { const d = PROP_TYPES[f.type]; const v = AFDB.get(t, f); return d && d.text ? String(d.text(v, f) ?? "") || "—" : String(v ?? "—"); } catch (e) { return "—"; } }
    const v = t[key]; return v == null || v === "" ? "—" : /^(due|start|planned)$/.test(key) ? fmtDate(String(v).slice(0, 10)) : String(v);
  }
  /** An in-place editor for a task property (status select, date input, priority select), or "" for read-only ones. */
  function editHTML(key, t) {
    if (key === "status") return `<select class="ctl sm dxk-pe" data-k="status">${Object.keys(STATUS).map(s => `<option value="${esc(s)}" ${t.status === s ? "selected" : ""}>${esc(STATUS[s])}</option>`).join("")}</select>`;
    if (/^(due|start|planned)$/.test(key)) return `<input type="date" class="ctl sm dxk-pe" data-k="${key}" value="${esc(String(t[key] || "").slice(0, 10))}">`;
    if (key === "priority") return `<select class="ctl sm dxk-pe" data-k="priority">${[0, 1, 2, 3, 4].map(n => `<option value="${n}" ${(+t.priority || 0) === n ? "selected" : ""}>${n ? "P" + n : "—"}</option>`).join("")}</select>`;
    return "";
  }
  /** Fill every [[prop:…]] block under root with its label and value (tasks' editable ones get a control); object properties go through omFill. */
  function fillProps(root) {
    $all(".dxk-prop", root || document).forEach(el => {
      const doc = el.closest("[data-afp-doc]"); const key = el.dataset.key; const docKey = doc ? doc.dataset.afpDoc : "";
      const tid = el.dataset.task || (docKey.startsWith("t:") ? docKey.slice(2) : ""); const task = tid ? S.tasks[tid] : null;
      const ctx = tid ? { task } : { page: DX.page(docKey) };
      if (key.startsWith("om:")) { omFill(el, key, task ? "tasks" : "pages", task ? tid : docKey); return; }
      const sig = JSON.stringify([key, tid, docKey, task ? [task.status, task.due, task.start, task.planned, task.priority, task.projectId, task.tags, task.cf, task.title] : ctx.page ? [ctx.page.updatedAt, ctx.page.favorite] : 0]);
      if (el.dataset.sig === sig) return; el.dataset.sig = sig;
      const ed = task && !task.deletedAt ? editHTML(key, task) : "";
      el.innerHTML = `<span class="dxk-pl">${esc(label(key, task))}${tid && el.dataset.task ? ` · <a href="#" class="dxk-pt" data-act="open" data-id="${esc(tid)}">${esc(task ? task.title : "?")}</a>` : ""}</span>${ed || `<span class="dxk-pv">${esc(valueOf(key, ctx))}</span>`}`;
    });
  }
  /** Fill a property block of an object property (om:<id>) with the property's own editor from js/objects/objects.js, redrawn only when its definition or value changed. */
  function omFill(el, key, coll, id) {
    const f = omProp(key); const rec = coll === "tasks" ? S.tasks[id] : DX.page(id);
    const sig = JSON.stringify([key, coll, id, f ? [f.name, f.type, f.options] : 0, rec ? (rec.cf || {})[key.slice(3)] : 0]);
    const shape = JSON.stringify(f ? [f.name, f.type, f.options] : 0); // while its editor has focus, only a change of the property itself redraws it
    if (el.dataset.sig === sig || (el.contains(document.activeElement) && el.dataset.shape === shape)) return; el.dataset.sig = sig; el.dataset.shape = shape;
    if (!f || !rec) { el.innerHTML = `<span class="dxk-pl">${esc(label(key))}</span><span class="dxk-pv muted">${esc(f ? "—" : IT("ed.propDeleted", "deleted"))}</span>`; return; }
    el.innerHTML = `<span class="dxk-pl">${esc(f.name)}</span><span class="dxk-om" data-om-ped="${esc(coll + ":" + id + ":" + f.id)}"></span>`;
    OM.ui().then(U => { const box = el.querySelector(".dxk-om"); if (box && U.mountPropEditor) U.mountPropEditor(box); }, () => {});
  }
  W.fillProps = fillProps;
  AFTER.push(() => setTimeout(() => fillProps(), 0));
  Store.on("change", cs => { if (cs.ops.some(o => o.coll === "tasks" || o.coll === "pages")) setTimeout(() => fillProps(), 30); });
  // keys typed in a block's property editor belong to it, not to the page editor around it (Tab leaves, Enter confirms)
  document.addEventListener("keydown", e => { const t = e.target; if (!t.closest || !t.closest(".dxk-om") || !/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return; e.stopPropagation(); if (e.key === "Enter" && t.tagName === "INPUT") { e.preventDefault(); t.blur(); } }, true);
  document.addEventListener("change", e => {
    // an object-model property editor in a block (the editor keeps change events to itself): run its action here
    const om = e.target.closest && e.target.closest(".dxk-om [data-act-change]"); if (om && ACT[om.dataset.actChange]) { e.stopPropagation(); ACT[om.dataset.actChange](om, e, { v: om.dataset.v }); return; }
    const el = e.target.closest && e.target.closest(".dxk-pe"); if (!el) return;
    const box = el.closest(".dxk-prop"); const doc = box.closest("[data-afp-doc]"); const docKey = doc ? doc.dataset.afpDoc : "";
    const tid = box.dataset.task || (docKey.startsWith("t:") ? docKey.slice(2) : ""); if (!tid || !S.tasks[tid]) return;
    const k = el.dataset.k; const v = k === "priority" ? +el.value : el.value || null;
    updateTask(tid, { [k]: v }); W.edited = (W.edited || 0) + 1;
  }, true);
  /** The property keys a property block can show for a page or a task, built-ins first, then custom fields and object properties. @param {"page"|"task"} kind @param {string} [pid] */
  function props(kind, pid) {
    const rec = kind === "page" ? DX.page(pid) : S.tasks[pid];
    const own = (have) => { try { return rec ? OM.propsOf(rec, kind === "page" ? "pages" : "tasks").filter(id => !have.includes("cf:" + id)).map(id => ["om:" + id, OM.prop(id).name]) : []; } catch (e) { return []; } };
    if (kind === "page") return own([]).concat(Object.keys(PAGE_PROPS).map(k => [k, label(k, null)]));
    const t = rec; const cf = t && S.projects[t.projectId] ? (S.projects[t.projectId].fields || []).map(f => ["cf:" + f.id, f.name]) : [];
    return Object.keys(TASK_PROPS).map(k => [k, label(k, t)]).concat(cf, own(cf.map(x => x[0])));
  }
  AFE.registerSlash({ id: "dxk-prop", label: () => IT("ed.prop", "Property"), keywords: "property relation field created edited status due inline", icon: "≡", run: st => {
    const d = st.wrap.closest("[data-afp-doc]"); const key = d ? d.dataset.afpDoc : ""; const isTask = key.startsWith("t:");
    W.propSt = st;
    openModal(`<h2>${esc(IT("ed.propTitle", "Show a property"))}</h2><p class="sub">${esc(isTask ? IT("ed.propTask", "A property of this task, shown and edited in the text.") : IT("ed.propPage", "A property of this page, kept up to date in the text."))}</p><div class="stack afp-menu">${props(isTask ? "task" : "page", isTask ? key.slice(2) : key).map(([k, l]) => `<button type="button" class="choice afp-mi" data-act="dxk-prop-ins" data-v="${esc(k)}"><b>${esc(l)}</b></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  } });
  ACT["dxk-prop-ins"] = (el, e, c) => { const st = W.propSt; closeModal(); if (st) AFE.insertHTML(st, AFE.mdToHtml(`[[prop:${c.v}]]`)); setTimeout(() => fillProps(), 0); };

  /* ---------- links to / links from ---------- */
  function outgoing(p) {
    const body = String(p.body || ""); const out = []; const seen = new Set();
    const add = (route, label, icon) => { if (seen.has(route)) return; seen.add(route); out.push({ route, label, icon }); };
    body.replace(/\[\[page:([A-Za-z0-9_-]+)[^\]]*\]\]/g, (m, id) => { const q = DX.page(id); if (q && q.id !== p.id && !q.deletedAt) add("page-" + q.id, DX.titleOf(q), ic("afpage")); return m; });
    body.replace(/\[\[view:(project|filter):([A-Za-z0-9_-]+):[^\]]*\]\]/g, (m, k, id) => { const o = k === "project" ? S.projects[id] : (S.settings.filters || []).find(f => f.id === id); if (o) add((k === "project" ? "project-" : "filter-") + id, o.name || "", ic(k === "project" ? "folder" : "filter")); return m; });
    // [[Title]] links and ![[Title]] embeds alike (AFFiNE counts an embedded doc as a reference: FULL-AFFINE B3)
    body.replace(/\[\[([^\]|:#\n][^\]|#\n]*)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g, (m, t) => { try { const r = window.W11N && W11N.resolve ? W11N.resolve(t.trim(), p.id) : null; const q = r && (r.p !== undefined ? r.p : r); if (q && q.id && q.id !== p.id) add("page-" + q.id, DX.titleOf(q), ic("afpage")); } catch (e) { /* no resolver */ } return m; });
    body.replace(/#task-([A-Za-z0-9_-]+)/g, (m, id) => { const t = S.tasks[id]; if (t) add("taskpage-" + t.id, t.title, ic("done")); return m; });
    const web = [...new Set((body.match(/https?:\/\/[^\s)<>"']+/g) || []).map(u => u.replace(/[.,;:!?]+$/, "")))].slice(0, 50);
    return { objs: out, web };
  }
  W.outgoing = outgoing;
  AFP.pageExtras.push(p => {
    if (p.otype) return "";
    const o = outgoing(p); let inc = []; try { inc = AFP.backlinks(p.id); } catch (e) { inc = []; }
    const row = x => `<button type="button" class="afp-kid" data-act="nav" data-route="${esc(x.route)}">${x.icon}<span>${esc(x.label)}</span></button>`;
    const open = !!(S.ui.dxkLinks || {})[p.id];
    return `<details class="dxk-links" ${open ? "open" : ""} data-dxk-links="${esc(p.id)}"><summary>${esc(IT("ed.links", "Links"))} <span class="muted">${esc(IT("ed.linksN", "{out} to · {inc} from", { out: o.objs.length + o.web.length, inc: inc.length }))}</span></summary><div class="dxk-lcols"><section><h4>${esc(IT("ed.linksTo", "Links to"))}</h4>${o.objs.map(row).join("") + o.web.map(u => `<a class="afp-kid dxk-web" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${ic("link")}<span>${esc(u.replace(/^https?:\/\//, ""))}</span></a>`).join("") || `<p class="muted afp-small">${esc(IT("ed.noOut", "This page links to nothing yet."))}</p>`}</section><section><h4>${esc(IT("ed.linksFrom", "Links from"))}</h4>${inc.map(row).join("") || `<p class="muted afp-small">${esc(IT("ed.noIn", "Nothing links here yet."))}</p>`}</section></div></details>`;
  });
  document.addEventListener("toggle", e => { const d = e.target; if (!d || !d.dataset || !d.dataset.dxkLinks) return; (S.ui.dxkLinks = S.ui.dxkLinks || {})[d.dataset.dxkLinks] = d.open; }, true);

  addStyle(`
  .dxk-bsel{background:color-mix(in srgb,var(--accent) 16%,transparent)!important;border-radius:4px;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 35%,transparent)}
  .dxk-flash{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}
  .dxk-btb{position:fixed;z-index:60;display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:6px 8px;font-size:13px}
  .dxk-btb .dxk-btn-n{color:var(--muted)}.dxk-sws{display:inline-flex;gap:2px}.dxk-sw{width:22px;height:22px;border:1px solid var(--line);border-radius:5px;background:var(--surface);font-weight:600;cursor:pointer;padding:0}
  .dxk-rect{position:fixed;z-index:59;border:1px solid var(--accent);background:color-mix(in srgb,var(--accent) 12%,transparent);pointer-events:none}
  .dxk-prop{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:8px;padding:4px 10px;background:var(--surface);flex-wrap:wrap;max-width:100%}
  .dxk-pl{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}.dxk-pv{font-weight:600}.dxk-pe{width:auto;min-width:0}
  .dxk-links{margin-top:18px;border-top:1px solid var(--line);padding-top:8px}.dxk-links summary{cursor:pointer;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
  .dxk-lcols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:6px}.dxk-lcols h4{font-size:12px;margin:4px 0;color:var(--muted)}
  @media (min-width:521px){.afp-afe-doc .dxk-links{padding-left:46px}}
  @media (max-width:520px){.dxk-lcols{grid-template-columns:minmax(0,1fr)}}
  `);
  return Object.assign(W, { blockLink, pageLink, props, flashBlock });
})();
const DXK = DocsEditor;
