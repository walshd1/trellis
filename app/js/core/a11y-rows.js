/* Task lists for a keyboard, a switch or a voice: each list is one Tab stop, arrows move inside it, and every button of a
 * row is named with its task (docs/ACCESSIBILITY.md; audit AX-05, AX-06). Up / Down go to the same button of the next
 * task, Left / Right to the buttons of this one, Left of the first one to the row itself (Enter opens the task), and Left again to the sidebar (js/views/view-options.js); Tab
 * leaves the list. "Skip to tasks" follows "Skip to content". A11yRows = {refresh}. Per device: layout ax.tabs "all"
 * makes every button a Tab stop again (js/settings/accessibility.js). Part of the Lazy group "a11y"
 * (js/core/ui-layout.js), after js/core/a11y.js. Registers: AFTER, Hooks: key:down. ACT ax-skip.
 * Tests: test/accessibility.smoke.js AX-S01 … AX-S03. */
"use strict";
const A11yRows = (() => {
  const ROW = "#viewBody .list .row[data-id]", CONTROL = "button,a[href],summary,select,input:not([type=text]):not([type=hidden])";
  const body = document.getElementById("viewBody"); let seq = 0;
  const everyStop = () => lpGet("ax", {}).tabs === "all";
  const rowOf = el => (el && el.closest ? el.closest(ROW) : null);
  const visible = el => el.getClientRects().length > 0;
  /** The controls of a row that can take the focus now, in reading order. */
  const controlsOf = row => [...row.querySelectorAll(CONTROL)].filter(el => !el.disabled && visible(el));
  const listOf = row => row.closest(".list");
  const setTab = (el, n) => { if (el.getAttribute("tabindex") !== String(n)) el.tabIndex = n; };

  /** Name a row's icon buttons with the task too ("Complete Water the plants"), so that a voice command finds one button. */
  function nameControls(row) {
    const title = row.querySelector(".row-title"), text = title && title.textContent.trim(); if (!text) return;
    for (const el of row.querySelectorAll("button,input[type=checkbox]")) {
      const own = el.getAttribute("aria-label") || el.title || el.textContent;
      if (el.hasAttribute("aria-labelledby") || title.contains(el) || own.includes(text)) continue;
      el.id ||= "axc" + ++seq; title.id ||= "axt" + ++seq;
      el.setAttribute("aria-labelledby", el.id + " " + title.id);
    }
  }
  /** Make row the one Tab stop of its list: its first control, or the control el. */
  function setStop(list, row, el) {
    const keep = el || controlsOf(row)[0];
    list.querySelectorAll(CONTROL).forEach(c => { if (rowOf(c)) setTab(c, c === keep ? 0 : -1); });
  }
  /** Name the controls of the rows on the page and leave one Tab stop per list. */
  function refresh() {
    if (!body) return;
    const all = everyStop();
    body.querySelectorAll(".list").forEach(list => {
      const rows = [...list.querySelectorAll(".row[data-id]")]; if (!rows.length) return;
      rows.forEach(nameControls);
      if (all) { rows.forEach(r => r.querySelectorAll(CONTROL).forEach(c => setTab(c, 0))); return; }
      const here = list.contains(document.activeElement) ? rowOf(document.activeElement) : null;
      const row = here || rows.find(r => r.classList.contains("kb")) || rows.find(visible) || rows[0];
      setStop(list, row, here && here !== document.activeElement ? document.activeElement : null);
    });
    const skip = document.querySelector(".ax-skip"); if (skip) skip.hidden = !body.querySelector(".list .row[data-id]");
  }

  /* ---------- arrows ---------- */
  let byArrow = false; // the row itself was reached from one of its buttons: Tab then leaves the list instead of indenting the task
  const rtl = () => document.documentElement.dir === "rtl";
  /** Move from control el of row to the same control d rows further (kbMove keeps the highlighted task in step). */
  function moveRow(row, el, d) {
    const rows = visibleRows(), at = rows.indexOf(row), act = el.dataset.act; if (!rows[at + d]) return;
    S.kb = at; kbMove(d);
    const next = visibleRows()[S.kb], list = controlsOf(next), to = (act && list.find(c => c.dataset.act === act)) || list[0];
    if (!to) return;
    setStop(listOf(next) || next, next, to); to.focus();
  }
  /** Move d controls along the row; before the first one comes the row itself. */
  function moveAlong(row, el, d) {
    const list = controlsOf(row), i = list.indexOf(el) + d;
    if (i < 0) { byArrow = true; S.kb = visibleRows().indexOf(row); if (!row.hasAttribute("tabindex")) row.tabIndex = -1; row.classList.add("kb"); row.focus(); return; }
    if (!list[i]) return;
    setStop(listOf(row), row, list[i]); list[i].focus();
  }
  const ARROWS = { ArrowDown: [moveRow, 1], ArrowUp: [moveRow, -1], ArrowRight: [moveAlong, 1], ArrowLeft: [moveAlong, -1] };
  /** What an arrow key does from el, the row itself or one of its controls → [move, d], or null: the key is not ours. Up and
   *  Down on the row itself are the list's own keys, and Left of it goes to the sidebar (js/views/view-options.js). */
  function arrowFrom(el, row, key) {
    const a = ARROWS[key]; if (!a || everyStop()) return null;
    const [move, step] = a, d = move === moveAlong && rtl() ? -step : step;
    if (el === row) return move === moveAlong && d > 0 ? [move, d] : null;
    return el.matches(CONTROL) && !el.matches("select") ? [move, d] : null;
  }
  const plain = e => !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented);
  Hooks.on("key:down", e => {
    const row = rowOf(e.target); if (!row || !plain(e)) return;
    if (e.key === "Tab" && e.target === row && byArrow) { e.stopImmediatePropagation(); return; } // not js/tasks/outline.js's indent
    const to = arrowFrom(e.target, row, e.key); if (!to) return;
    e.preventDefault(); e.stopImmediatePropagation();
    to[0](row, e.target, to[1]);
  });

  /* ---------- the focus stays in the list when a task leaves it ---------- */
  let last = null; // {id, act, at}: the control a key was last pressed on
  document.addEventListener("focusin", e => {
    const row = rowOf(e.target); if (e.target !== row) byArrow = false;
    last = row && row !== e.target ? { id: row.dataset.id, act: e.target.dataset.act, at: visibleRows().indexOf(row) } : null;
    if (row && row !== e.target && !everyStop() && e.target.matches(CONTROL)) setStop(listOf(row), row, e.target);
  });
  document.addEventListener("pointerdown", () => { last = null; }, true);
  /** After a render that removed the focused button: the same button of the same task, else of the task now in its place. */
  function keepFocus() {
    if (!last || (document.activeElement && document.activeElement !== document.body)) return;
    const rows = visibleRows(), row = rows.find(r => r.dataset.id === last.id) || rows[Math.min(last.at, rows.length - 1)]; if (!row) return;
    const list = controlsOf(row), to = list.find(c => c.dataset.act === last.act) || list[0]; if (to) to.focus({ preventScroll: true });
  }

  /* ---------- Skip to tasks ---------- */
  ACT["ax-skip"] = () => { const c = body && body.querySelector('.list .row[data-id] [tabindex="0"]'); if (c) c.focus(); };
  const first = document.querySelector(".spv-skip");
  if (first) { const a = document.createElement("a"); a.className = "spv-skip ax-skip"; a.href = "#viewBody"; a.dataset.act = "ax-skip"; a.textContent = LX("ax.skip", "Skip to tasks"); first.after(a); }

  let due = 0;
  const soon = () => { if (!due) due = requestAnimationFrame(() => { due = 0; refresh(); }); };
  if (body) new MutationObserver(soon).observe(body, { childList: true, subtree: true }); // a row drawn again on its own
  AFTER.push(() => { refresh(); keepFocus(); }); refresh();
  return { refresh };
})();
