/* List toolbar tools (tt): Reverse order when a sort is chosen, and print or e-mail the list on screen.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  /* Reverse sort order (Microsoft To Do): a toggle in the list toolbar when a sort is chosen. */
  const revMap = () => lpGet("sortRev", {});
  const revOn = v => !!revMap()[v];
  Pipes.add("tasks:sort", (r, list, how) => (how && how !== "default" && revOn(typeof curView === "function" ? curView() : S.route) ? r.slice().reverse() : r));
  Pipes.add("toolbar:html", (h, view) => {
    if (typeof viewSort !== "function" || viewSort(view) === "default") return h;
    const on = revOn(view);
    const btn = `<button type="button" class="btn sm tt-rev ${on ? "on" : ""}" data-act="tt-rev" data-v="${esc(view)}" aria-pressed="${on}">${ic("sort")}${esc(TT("reverse", "Reverse order"))}</button>`;
    const i = h.lastIndexOf("</span></span>"); return i < 0 ? h : h.slice(0, i) + btn + h.slice(i);
  });
  ACT["tt-rev"] = (el, e, c) => { const m = Object.assign({}, revMap()); if (m[c.v]) delete m[c.v]; else m[c.v] = true; lpSet("sortRev", m); invalidateHeader(); scheduleRender(); };

  /* Print or email the list on screen (Microsoft To Do, Todoist). */
  const PRINTABLE = ["project", "savedfilter", "myday", "today", "important", "tt-planned", "tt-all", "tt-tomorrow", "next", "waiting", "someday", "inbox", "upcoming", "reference"];
  AFTER.push(m => {
    if (!m || !PRINTABLE.includes(m.kind)) return;
    const box = $("#viewHead .vh-actions"); if (!box || box.querySelector(".tt-share")) return;
    box.insertAdjacentHTML("beforeend", `<span class="tt-share hstack"><button type="button" class="icon-btn" data-act="tt-print" aria-label="${esc(TT("print", "Print list"))}" title="${esc(TT("print", "Print list"))}">${ic("note")}</button><button type="button" class="icon-btn" data-act="tt-mail" aria-label="${esc(TT("email", "Email list"))}" title="${esc(TT("email", "Email list"))}">${ic("link")}</button></span>`);
  });
  /** A heading's own text: its words, without controls, counts or decorative glyphs (drag grips ⋮⋮, move arrows ↑↓ in buttons nested in tool groups). */
  const headText = el => [...el.childNodes].map(n => (n.nodeType === 3 ? n.textContent : n.nodeType === 1 && !n.matches("button,select,input,textarea,.n,[aria-hidden='true'],[draggable='true'],svg") ? headText(n) : "")).join("");
  /** The open list as plain text (its title, groups and task titles), for copying. */
  function listText() {
    const m = routeMeta(S.search ? "search" : S.route) || {}; const title = m.title || "Trellis";
    const lines = []; let cur = null;
    $$("#viewBody .group-h, #viewBody .row[data-id]").forEach(el => {
      if (el.classList.contains("group-h")) { cur = headText(el).replace(/\s+/g, " ").trim(); if (cur) lines.push("", cur); return; }
      const t = S.tasks[el.dataset.id]; if (t) lines.push(`${isDoneStatus(t) ? "[x]" : "[ ]"} ${t.title}${t.due ? " (" + fmtWhen(t.due) + ")" : ""}`);
    });
    return { title, body: lines.join("\n").trim() };
  }
  W.listText = listText;

  Object.assign(TTX._h, { listText });

  addStyle(`
  .tt-share{gap:2px}
  @media print{#side,#topbar,.tabbar,#tabbar,#drawer,#alerts,.qa,#qaForm,.qa-preview,#viewHead .vh-actions,.local-banner,.bulkbar,.more-toggle{display:none!important}body,#view,#main{background:#fff!important;color:#000!important}#view{margin:0!important;max-width:none!important}.row{break-inside:avoid}}
  `);
})();
