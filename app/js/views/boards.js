/* Boards: more panel rules, list layout, keyboard (prefix vx). */
"use strict";
(function () {
  const W = VX;
  const { VT, spentMin } = W._h;
  /* ======================================================================
     5. Boards: more panel rules, list layout, keyboard (SP-B04, SP-B05, SP-B06)
     ====================================================================== */
  const isSub = t => (t.relations || []).some(r => r.kind === "parenttask" && S.tasks[r.taskId] && !S.tasks[r.taskId].deletedAt);
  function extraMatch(t, p) {
    const est = t.estimate || 0, sp = spentMin(t);
    if (p.estMin != null && p.estMin !== "" && est < +p.estMin) return false;
    if (p.estMax != null && p.estMax !== "" && (!est || est > +p.estMax)) return false;
    if (p.spentMin != null && p.spentMin !== "" && sp < +p.spentMin) return false;
    if (p.spentMax != null && p.spentMax !== "" && sp > +p.spentMax) return false;
    if (p.backlog === "only" && !t.backlog) return false;
    if (p.backlog === "exclude" && t.backlog) return false;
    if (p.parentOnly && isSub(t)) return false;
    if (p.dueRange) {
      const T = today(); const d = t.due ? dateOf(t.due) : null;
      const ok = { overdue: d && d < T, today: d && d <= T, tomorrow: d === addDays(T, 1), week: d && d >= T && d <= addDays(T, 7), none: !d }[p.dueRange];
      if (!ok) return false;
    }
    return true;
  }
  if (typeof SP !== "undefined" && SP.matchPanel) { const oM = SP.matchPanel; SP.matchPanel = (t, p) => oM(t, p) && extraMatch(t, p); }
  W.extraMatch = extraMatch;
  const RULE_LABELS = () => [["estMin", VT("estAbove", "Estimate above (min)"), "num"], ["estMax", VT("estBelow", "Estimate below (min)"), "num"], ["spentMin", VT("spentAbove", "Time spent above (min)"), "num"], ["spentMax", VT("spentBelow", "Time spent below (min)"), "num"],
    ["dueRange", VT("dueRange", "Due date"), [["", VT("any", "Any")], ["overdue", VT("fOverdue", "Overdue")], ["today", VT("dueToday", "Today or earlier")], ["tomorrow", VT("tomorrow", "Tomorrow")], ["week", VT("next7", "Next 7 days")], ["none", VT("fNoDate", "No due date")]]],
    ["backlog", VT("backlog", "Backlog"), [["", VT("any", "Any")], ["only", VT("blOnly", "Only backlog tasks")], ["exclude", VT("blExclude", "Leave out backlog tasks")]]], ["parentOnly", VT("parentOnly", "Parent only (no subtasks)"), "bool"]];
  function rulesHTML(b, p) {
    const on = RULE_LABELS().filter(([k]) => p[k] != null && p[k] !== "" && p[k] !== false);
    return `<details class="vx-prules"><summary>${esc(VT("moreRules", "More rules"))}${on.length ? ` <span class="badge">${on.length}</span>` : ""}</summary><div class="vx-prules-g">${RULE_LABELS().map(([k, l, type]) => type === "bool"
      ? `<label class="switch"><input type="checkbox" data-act-change="vx-prule" data-b="${esc(b.id)}" data-p="${esc(p.id)}" data-k="${k}" data-type="bool" ${p[k] ? "checked" : ""}><span>${esc(l)}</span></label>`
      : Array.isArray(type) ? `<label class="lbl">${esc(l)}<select class="ctl sm" data-act-change="vx-prule" data-b="${esc(b.id)}" data-p="${esc(p.id)}" data-k="${k}">${type.map(([v, t]) => `<option value="${v}" ${String(p[k] || "") === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`
      : `<label class="lbl">${esc(l)}<input type="number" min="0" class="ctl sm" value="${esc(p[k] ?? "")}" data-act-change="vx-prule" data-b="${esc(b.id)}" data-p="${esc(p.id)}" data-k="${k}" data-type="num"></label>`).join("")}</div></details>`;
  }
  ACT["vx-prule"] = el => {
    const b = (S.settings.boards || []).find(x => x.id === el.dataset.b); const p = b && b.panels.find(x => x.id === el.dataset.p); if (!p) return;
    const k = el.dataset.k; p[k] = el.dataset.type === "bool" ? el.checked : el.dataset.type === "num" ? (el.value === "" ? null : Math.max(0, +el.value)) : el.value || null;
    saveSettings(); renderBody();
  };
  ACT["vx-b-layout"] = (el, e, c) => { const m = routeMeta(S.route); if (!m || !m.board) return; m.board.layout = c.v === "list" ? "list" : "board"; saveSettings(); renderBody(); };
  if (BODY["sp-board"]) {
    const oB = BODY["sp-board"];
    BODY["sp-board"] = function (m) {
      const b = m.board; const lay = b.layout === "list" ? "list" : "board";
      const bar = `<div class="filters vx-bar"><span class="seg sm" role="group" aria-label="${esc(VT("layout", "Layout"))}">${[["board", VT("boardLayout", "Board layout")], ["list", VT("listLayout", "List layout")]].map(([v, l]) => `<button type="button" class="${lay === v ? "on" : ""}" data-act="vx-b-layout" data-v="${v}" aria-pressed="${lay === v}">${esc(l)}</button>`).join("")}</span><span class="muted vx-hint">${esc(VT("boardKeys", "Arrow keys or J/K move between cards and panels; Enter opens a card."))}</span></div>`;
      const rules = `<div class="vx-rules-row">${b.panels.map(p => `<div class="vx-rules-p"><b>${esc(p.title)}</b>${rulesHTML(b, p)}</div>`).join("")}</div>`;
      if (lay === "board") return bar + oB.call(this, m) + rules;
      const ts = typeof spBoardTasks === "function" ? spBoardTasks() : all().filter(t => !t.cancelled && t.status !== "archived");
      return bar + b.panels.map(p => { const items = ts.filter(t => SP.matchPanel(t, p)).sort(byDefault).slice(0, 200); return `<div class="vx-lrow" data-vx-lpanel="${esc(p.id)}">${groupHTML(esc(p.title), items, { key: "vxb-" + p.id, always: true, emptyText: VT("noMatch", "No matching tasks") })}</div>`; }).join("") + rules;
    };
  }
  if (BODY.boards) {
    const oBs = BODY.boards;
    BODY.boards = function () {
      const h = oBs.apply(this, arguments);
      const lay = (S.settings.boards || []).filter(b => b.layout === "list").map(b => b.title);
      return h + `<p class="muted vx-note">${esc(VT("boardsHint", "Each board can show its panels in board layout or list layout (sections). To make a view from a list, open Today, Upcoming or a project, set its Filters, then choose Save as view."))}${lay.length ? " " + esc(VT("listLayoutOn", "List layout: {names}.", { names: lay.join(", ") })) : ""}</p>`;
    };
  }

  addStyle(`
  .vx-rules-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.vx-rules-p{flex:1 1 220px;min-width:0;font-size:13px}
  .vx-prules summary{cursor:pointer;font-size:12px;color:var(--muted)}.vx-prules-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin-top:6px}
  .vx-lrow .group{margin-top:8px}
  `);
})();
