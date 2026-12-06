/* Keyboard and screen-reader glue for WCAG 2.2 AA, with dialog names, focus trap and return, keyboard row focus, tab
 * arrows and a sync live region. A11y (prefix a11y; package k-a11y; docs/ACCESSIBILITY.md) names each dialog after its
 * heading, keeps Tab inside the open dialog (modal, capture sheet), gives focus back to the control that opened a dialog
 * or the task drawer when it closes, moves focus into the drawer when the keyboard opened it, makes the keyboard task row
 * (j / k) the real focus (Esc leaves the list), arrow keys between the tabs of a [role=tablist], and a polite live region
 * that announces sync status changes (A11y.announce for others), and list semantics for the task lists in #viewBody
 * (role list named after its heading, rows as listitems with aria-level for subtasks; a MutationObserver keeps them on
 * after renders and hydrated light rows). The skip link and the main landmark are
 * js/tasks/sp-vikunja-extras.js's. The Lazy group "a11y" (js/core/ui-layout.js; no switch, eager: "idle"). Registers:
 * MODAL_AFTER, Pipes: modal:html, Hooks: capture:open, capture:opened, drawer:open, drawer:closed, render:end. Tests:
 * test/k-a11y.smoke.js KA11Y-05 … KA11Y-08, test/a11y-gaps.smoke.js A11YG-01. */
"use strict";
const A11y = (function () {
  const $1 = (s, r = document) => r.querySelector(s);
  const mw = document.getElementById("modalWrap");
  const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"]),[contenteditable="true"]';
  /** The visible, focusable elements inside root, in DOM order. */
  const focusables = root => [...root.querySelectorAll(FOCUSABLE)].filter(e => e.getClientRects().length && !e.closest("[hidden],[inert]"));
  /** A way back to el after a re-render replaced it: its id, else its data-act / data-v / data-id selector. */
  function anchor(el) {
    if (!el || el === document.body || !el.isConnected) return null;
    const d = el.dataset || {}; const q = v => CSS.escape(v);
    const sel = el.id ? "#" + q(el.id) : d.act ? `[data-act="${q(d.act)}"]${d.v != null ? `[data-v="${q(d.v)}"]` : ""}${d.id != null ? `[data-id="${q(d.id)}"]` : ""}` : d.id ? `[data-id="${q(d.id)}"]` : null;
    return { el, sel };
  }
  /** Focus the anchored element again (or its re-rendered twin); false when neither is on the page. */
  function restore(a) {
    if (!a) return false;
    let el = a.el && a.el.isConnected && a.el.getClientRects().length ? a.el : null;
    if (!el && a.sel) try { el = [...document.querySelectorAll(a.sel)].find(x => x.getClientRects().length && !x.closest("#modalWrap,#capSheet")) || null; } catch (e) { el = null; }
    if (!el) return false;
    el.focus({ preventScroll: false }); return document.activeElement === el;
  }

  /* ---------- 1. dialogs: name, focus in, Tab trap, focus back ---------- */
  let modalBack = null;
  // the first thing openModal does: remember the opener while no dialog is open (a refresh of an open one keeps it)
  Pipes.add("modal:html", h => { if (mw && mw.hidden) modalBack = anchor(document.activeElement); return h; });
  let seq = 0;
  MODAL_AFTER.push(() => {
    const m = mw && $1(".modal", mw); if (!m) return;
    if (!m.hasAttribute("aria-labelledby") && !m.hasAttribute("aria-label")) {
      const h = $1("h1,h2,h3,legend", m);
      if (h) { if (!h.id) h.id = "a11yDlgT" + ++seq; m.setAttribute("aria-labelledby", h.id); }
      else { const l = $1("[aria-label]", m); if (l) m.setAttribute("aria-label", l.getAttribute("aria-label")); }
    }
    if (!m.contains(document.activeElement)) { const f = focusables(m)[0]; if (f) f.focus(); else { m.tabIndex = -1; m.focus(); } }
  });
  if (mw) new MutationObserver(() => { if (mw.hidden && modalBack) { const a = modalBack; modalBack = null; if (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected) restore(a); } }).observe(mw, { attributes: true, attributeFilter: ["hidden"] });

  // the capture sheet (js/core/ui-layout.js openCapture): the same, keyed on its hidden attribute
  let capBack = null;
  Hooks.on("capture:open", () => { const w = document.getElementById("capSheet"); if (!w || w.hidden) capBack = anchor(document.activeElement); });
  Hooks.on("capture:opened", () => { const w = document.getElementById("capSheet"); if (!w || w._a11y) return; w._a11y = true; new MutationObserver(() => { if (w.hidden && capBack) { const a = capBack; capBack = null; if (!document.activeElement || document.activeElement === document.body || w.contains(document.activeElement)) restore(a); } }).observe(w, { attributes: true, attributeFilter: ["hidden"] }); });

  /** The open dialog Tab must stay in: the modal, else the capture sheet; null when none. */
  function trapRoot() {
    if (mw && !mw.hidden) return $1(".modal", mw);
    const w = document.getElementById("capSheet"); if (w && !w.hidden) return $1(".cap", w) || w;
    return null;
  }
  document.addEventListener("keydown", e => {
    if (e.key !== "Tab" || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const root = trapRoot(); if (!root) return;
    const f = focusables(root); if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (!root.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  });

  /* ---------- 2. the task drawer: focus in when the keyboard opened it, back to the row when it closes ---------- */
  let lastKey = 0, drawerBack = null;
  document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " " || e.key === "o" || e.key === "e") && !isTypingEl(e.target)) lastKey = Date.now(); }, true);
  Hooks.on("drawer:open", id => {
    const d = document.getElementById("drawer"); if (!d) return;
    if (d.hidden || !d.contains(document.activeElement)) drawerBack = anchor(document.activeElement) || { sel: `#viewBody [data-id="${CSS.escape(String(id))}"]` };
    if (Date.now() - lastKey < 600) setTimeout(() => { if (d.hidden || d.contains(document.activeElement)) return; if (!d.hasAttribute("tabindex")) d.tabIndex = -1; d.focus({ preventScroll: true }); }, 0);
  });
  Hooks.on("drawer:closed", () => {
    const a = drawerBack; drawerBack = null; const ae = document.activeElement;
    if (a && (!ae || ae === document.body || !ae.isConnected || ae.closest("#drawer"))) { if (a.el && a.el.classList && a.el.classList.contains("row")) rowFocus = true; setTimeout(() => { if (!restore(a) && rowFocus) focusKbRow(); }, 0); }
  });

  /* ---------- 3. task rows: the keyboard row (j / k / arrows, js/core/main.js kbMove) takes the real focus, so screen
     readers read it and focus comes back to it after a render or a closed drawer ---------- */
  let rowFocus = false;
  /** Focus the keyboard row (.row.kb) without scrolling; true when it took the focus. */
  const focusKbRow = () => { const r = $1("#viewBody .row.kb"); if (!r) return false; if (!r.hasAttribute("tabindex")) r.tabIndex = -1; r.focus({ preventScroll: true }); rowFocus = document.activeElement === r; return rowFocus; };
  document.addEventListener("keydown", e => {
    if (!/^(j|k|ArrowDown|ArrowUp)$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || isTypingEl(e.target) || (mw && !mw.hidden)) return;
    const ae = document.activeElement; if (ae && ae.closest && ae.closest("#drawer, #capSheet")) return;
    setTimeout(focusKbRow, 0);
  });
  // Esc on the keyboard row (nothing else open): leave the list, so Tab moves on instead of indenting (js/tasks/outline.js)
  document.addEventListener("keydown", e => {
    const r = e.target; if (e.key !== "Escape" || !(r.classList && r.classList.contains("row") && r.closest("#viewBody")) || S.openId || (mw && !mw.hidden)) return;
    S.kb = -1; document.querySelectorAll("#viewBody .row.kb").forEach(x => x.classList.remove("kb")); rowFocus = false;
    const v = document.getElementById("view"); if (v) { if (!v.hasAttribute("tabindex")) v.tabIndex = -1; v.focus({ preventScroll: true }); }
  });
  document.addEventListener("focusin", e => { if (!(e.target.classList && e.target.classList.contains("row"))) rowFocus = false; });
  Hooks.on("render:end", () => { if (rowFocus && (document.activeElement === document.body || !document.activeElement)) focusKbRow(); });

  /* ---------- 4. tabs: arrow keys move between the tabs of a tablist ---------- */
  document.addEventListener("keydown", e => {
    const t = e.target; if (!t || !t.getAttribute || t.getAttribute("role") !== "tab" || e.ctrlKey || e.metaKey || e.altKey) return;
    const list = t.closest('[role="tablist"]'); if (!list) return;
    const tabs = [...list.querySelectorAll('[role="tab"]')].filter(x => x.closest('[role="tablist"]') === list && !x.disabled);
    const i = tabs.indexOf(t); const k = e.key;
    const j = k === "ArrowRight" || k === "ArrowDown" ? (i + 1) % tabs.length : k === "ArrowLeft" || k === "ArrowUp" ? (i - 1 + tabs.length) % tabs.length : k === "Home" ? 0 : k === "End" ? tabs.length - 1 : -1;
    if (j < 0 || !tabs[j]) return;
    e.preventDefault(); e.stopPropagation(); tabs[j].focus();
  }, true);

  /* ---------- 5. live region: sync status changes ---------- */
  const live = document.createElement("div");
  live.id = "a11yLive"; live.className = "a11y-sr"; live.setAttribute("role", "status"); live.setAttribute("aria-live", "polite"); live.setAttribute("aria-atomic", "true");
  /** Say msg to screen readers (polite), once per change; the region is visually hidden. */
  function announce(msg) { msg = String(msg || "").trim(); if (!msg || msg === live.textContent) return; live.textContent = msg; }
  let lastSync = "";
  /** Announce the sync indicator's text when it changes (not its first value). */
  const syncWatch = () => { const s = document.getElementById("sync"); if (!s) return; const txt = (s.innerText || s.textContent || "").replace(/\s+/g, " ").trim(); if (txt && txt !== lastSync) { const first = !lastSync; lastSync = txt; if (!first) announce(txt); } };
  /** Put the live region on the page and start watching the sync indicator (once). */
  const mount = () => {
    if (!live.isConnected) document.body.appendChild(live);
    const s = document.getElementById("sync"); if (s && !s._a11y) { s._a11y = true; new MutationObserver(syncWatch).observe(s, { childList: true, characterData: true, subtree: true }); syncWatch(); }
  };
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);

  /* ---------- 6. task lists: list semantics (role list / listitem, outline depth as aria-level) ---------- */
  const isRow = el => el.classList.contains("row") && el.hasAttribute("data-id");
  /** The visible text of a heading without its count badge, buttons and icons, squeezed to one line ("" when none). */
  const headText = h => { let s = ""; h.childNodes.forEach(c => { if (c.nodeType === 3) s += c.textContent; else if (c.nodeType === 1 && !c.matches(".n,button,svg,input,select,[aria-hidden=true]")) s += " " + (c.textContent || ""); }); return s.replace(/\s+/g, " ").trim(); };
  /** A task list's accessible name: the heading of its group or section (.group-h, h2, h3), else the page's level-1 heading; "" when neither has text. */
  function listName(l) {
    const g = l.closest(".group, section"); const h = g && g.querySelector(":scope > .group-h, :scope > h2, :scope > h3");
    return (h && headText(h)) || (($1("#view h1") || $1("main h1") || { textContent: "" }).textContent || "").replace(/\s+/g, " ").trim();
  }
  /** Give a task list (a .list whose own children include task rows, .row[data-id]) list semantics without changing its
   * markup: role list named after its heading; each row a listitem with aria-level (outline depth + 1) and its place among
   * its siblings at that level (aria-posinset / aria-setsize); other children with text become listitems, empty ones none.
   * A list (or row) whose markup already has another role is left alone; a list that lost its rows loses the roles. */
  /** setAttribute only when the value differs (a render keeps most of them). */
  const setA = (el, a, v) => { if (el.getAttribute(a) !== v) el.setAttribute(a, v); };
  function listify(l) {
    const mine = l.hasAttribute("data-a11y-list");
    if (l.hasAttribute("role") && !mine) return;
    const kids = [...l.children]; const rows = kids.filter(isRow);
    if (!rows.length || rows.some(r => r.hasAttribute("role") && r.getAttribute("role") !== "listitem")) { if (mine) ["role", "data-a11y-list", "aria-label"].forEach(a => l.removeAttribute(a)); return; }
    setA(l, "role", "list"); setA(l, "data-a11y-list", "");
    const name = listName(l); if (name) setA(l, "aria-label", name); else l.removeAttribute("aria-label");
    const path = [], sets = [];
    for (const k of kids) {
      if (!isRow(k)) { if (!k.hasAttribute("role") || k.hasAttribute("data-a11y-li")) { setA(k, "role", k.textContent.trim() || k.querySelector("button,input,a,select") ? "listitem" : "none"); setA(k, "data-a11y-li", ""); } continue; }
      const lv = Math.max(0, parseInt(k.dataset.depth, 10) || 0) + 1;
      path.length = Math.min(path.length, lv); // a row ends the deeper levels' sibling sets
      if (!path[lv - 1]) { path[lv - 1] = []; sets.push(path[lv - 1]); }
      path[lv - 1].push(k);
      setA(k, "role", "listitem"); setA(k, "aria-level", String(lv));
    }
    sets.forEach(s => s.forEach((r, i) => { setA(r, "aria-posinset", String(i + 1)); setA(r, "aria-setsize", String(s.length)); }));
  }
  /** Run listify on every task list in or around the nodes a render (or a hydrated light row) changed, at most once each
   * (a node inside one already looked at adds nothing: its lists were found there). */
  function listifyIn(nodes) {
    const todo = new Set(), seen = new Set();
    nodes.forEach(n => {
      if (n.nodeType !== 1) return;
      for (let a = n; a; a = a.parentElement) if (seen.has(a)) return;
      seen.add(n);
      const up = n.closest(".list"); if (up) todo.add(up); n.querySelectorAll(".list").forEach(l => todo.add(l));
    });
    todo.forEach(l => { if (l.isConnected) listify(l); });
  }
  const vb = document.getElementById("viewBody");
  if (vb) { new MutationObserver(ms => listifyIn(ms.flatMap(m => [m.target, ...m.addedNodes]))).observe(vb, { childList: true, subtree: true }); listifyIn([vb]); }
  addStyle(".a11y-sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}");
  return { announce, focusables, anchor, restore };
})();
