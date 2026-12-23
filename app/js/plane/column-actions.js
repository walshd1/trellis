"use strict";
/* Trellis: actions on one board column (docs/benchmarks/GAPS-INDUSTRY.md row T37).
 *
 * What it is: the menu of a board column (a project's or a saved filter's Kanban view with its own columns) gains
 *   - "Sort this column" by due date (earliest first, no date last), priority (highest first) or title (A to Z): the
 *     cards are put in that order once, as if dragged; nothing keeps them sorted afterwards;
 *   - "Move all cards to" another column: each card moves as a dragged card would (a column limit still stops it, and
 *     the done column completes it);
 *   - "Archive all cards", after a second press on the confirmation;
 * and the column header shows the total of the cards' estimate points when it is above zero.
 * Boards whose columns are the project's sections or saved filters have no such menu entries (their cards are placed
 * by the section or the filter). Nothing new is stored: the order is the cards' existing per-view position.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds a
 * BUCKET_MENU entry (.plca-menu), an AFTER entry (.plca-sum) and ACT plca-sort, plca-move, plca-arch-ask, plca-arch.
 * API: Plane.colOrder(tasks, key) → the tasks in the order of key ("due" | "priority" | "title"), Plane.colTotal(tasks).
 * Tests: test/industry-gaps.smoke.js (IG-38), test/industry-gaps.test.js (IGU-33).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.ca.");
  const P = Plane;
  const KEYS = [["due", "Due date"], ["priority", "Priority"], ["title", "Title"]];
  const BY = { due: (a, b) => (a.due ? String(a.due) : "\uffff").localeCompare(b.due ? String(b.due) : "\uffff"), priority: (a, b) => (+b.priority || 0) - (+a.priority || 0), title: (a, b) => String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base", numeric: true }) };
  /** The tasks in the order of key; ties keep their present order, an unknown key changes nothing. */
  const colOrder = (tasks, key) => (BY[key] ? tasks.map((t, i) => [t, i]).sort((x, y) => BY[key](x[0], y[0]) || x[1] - y[1]).map(x => x[0]) : tasks.slice());
  /** The total of the tasks' estimate points. */
  const colTotal = tasks => tasks.reduce((n, t) => n + P.pointsOf(t), 0);
  Object.assign(P, { colOrder, colTotal });

  /** The view context of a menu element and the cards of its column, in board order; null when the board is read-only or its columns are not its own. */
  function column(el) {
    const U = ProjectUI._h, c = U.ctxOf(el), v = c && c.view; if (!c || c.ro || !v || v.kind !== "kanban" || v.bucketMode === "filter" || !(v.buckets || []).some(b => b.id === el.dataset.v)) return null;
    const cards = ProjectUI._gh.shownTasks({ kind: c.kind, o: c.o }, v, U.ownerTasks(c.kind, c.o)).filter(t => U.bucketOf(v, t) === el.dataset.v).sort(U.posCmp(v.id));
    return { c, v, cards };
  }
  const shut = () => { const u = ProjectUI._gh.ui(); u.pop = null; u.confirm = null; };
  BUCKET_MENU.push((R, v, b) => { if (R.ro || v.bucketMode === "filter") return "";
    const others = v.buckets.filter(x => x.id !== b.id), asking = ProjectUI._gh.ui().confirm === "plca:" + b.id;
    return String(html`<div class="plca-menu"><div class="pj-sep"></div><span class="lbl">${T("sort", "Sort this column")}</span><div class="hstack plca-keys">${KEYS.map(([k, l]) => html`<button class="btn sm" data-act="plca-sort" data-v="${b.id}" data-k="${k}">${T("k." + k, l)}</button>`)}</div>
      ${others.length ? html`<label class="lbl">${T("move", "Move all cards to")} <select class="ctl sm" data-act-change="plca-move" data-v="${b.id}" aria-label="${T("move", "Move all cards to")}"><option value=""></option>${others.map(x => html`<option value="${x.id}">${x.name}</option>`)}</select></label>` : ""}
      ${asking ? html`<button class="btn danger sm" data-act="plca-arch" data-v="${b.id}">${T("archYes", "Archive every card in this column")}</button>` : html`<button class="pj-mi" data-act="plca-arch-ask" data-v="${b.id}"><span>${T("arch", "Archive all cards")}</span></button>`}</div>`); });
  Object.assign(ACT, {
    "plca-sort": el => { const x = column(el); if (!x) return; shut();
      Store.batch(() => colOrder(x.cards, el.dataset.k).forEach((t, i) => { if ((t.pos || {})[x.v.id] === i) return; t.pos = Object.assign({}, t.pos, { [x.v.id]: i }); saveTask(t); })); scheduleRender(); },
    "plca-move": el => { const x = column(el), to = el.value; if (!x || !to || to === el.dataset.v) return; shut(); let n = 0;
      Store.batch(() => { for (const t of x.cards) { if (!ProjectUI.kanbanMove(x.c.kind, x.c.o.id, x.v.id, t.id, to)) break; n++; } });
      toast(T("moved", "Cards moved: {n}", { n })); scheduleRender(); },
    "plca-arch-ask": el => { ProjectUI._gh.ui().confirm = "plca:" + el.dataset.v; scheduleRender(); },
    "plca-arch": el => { const x = column(el); if (!x) return; shut(); Store.batch(() => x.cards.forEach(t => archiveTask(t.id))); toast(T("archived", "Cards archived: {n}", { n: x.cards.length })); scheduleRender(); },
  });
  /* the header total: read from the cards the column shows, so it follows the view's filter */
  AFTER.push(() => { document.querySelectorAll("#viewBody .kb[data-vid] .kb-col[data-bucket]").forEach(col => { const h = col.querySelector(".kb-h"); if (!h || h.querySelector(".plca-sum")) return;
    const n = colTotal([...col.querySelectorAll("[data-kb-card]")].map(c => S.tasks[c.dataset.kbCard] || {})); if (n > 0) (h.querySelector(".sp") || h.lastElementChild || h).insertAdjacentHTML("beforebegin", String(html`<span class="n plca-sum" title="${T("sum", "Estimate points in this column")}">Σ ${n}</span>`)); }); });
  addStyle(`.plca-menu{display:grid;gap:6px;padding:0 8px 6px}.plca-keys{gap:4px;flex-wrap:wrap}.plca-sum{margin-inline-start:6px}`);
})();
