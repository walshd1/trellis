/* Boards: more panel rules, list layout, keyboard (prefix vx).
 * Loads at start-up (an index.html script).
 * ACT handlers: vx-prule, vx-b-layout. Registers: ROUTES, AFTER ×2, Layers: sp:matchPanel, body:sp-board,
 *   body:boards, body:progress, body:worklog, act:sp-fd-save. Routes: summary.
 * Tests: views-extra.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { VT, spentMin } = W._h;
  /* ======================================================================
     5. Boards: more panel rules, list layout, keyboard (SP-B04, SP-B05, SP-B06)
     ====================================================================== */
  const isSub = t => (t.relations || []).some(r => r.kind === "parenttask" && S.tasks[r.taskId] && !S.tasks[r.taskId].deletedAt);
  /** Whether task t passes a board panel's extra rules p (estimate and time spent ranges, and the other rule kinds of RULE_LABELS). */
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
  if (typeof SP !== "undefined" && SP.matchPanel) Layers.add("sp:matchPanel", (args, inner) => inner([args[0], args[1]]) && extraMatch(args[0], args[1]));
  W.extraMatch = extraMatch;
  /** The extra board panel rules: [key, label, input kind] (estimate and time spent above / below, …). */
  const RULE_LABELS = () => [["estMin", VT("estAbove", "Estimate above (min)"), "num"], ["estMax", VT("estBelow", "Estimate below (min)"), "num"], ["spentMin", VT("spentAbove", "Time spent above (min)"), "num"], ["spentMax", VT("spentBelow", "Time spent below (min)"), "num"],
    ["dueRange", VT("dueRange", "Due date"), [["", VT("any", "Any")], ["overdue", VT("fOverdue", "Overdue")], ["today", VT("dueToday", "Today or earlier")], ["tomorrow", VT("tomorrow", "Tomorrow")], ["week", VT("next7", "Next 7 days")], ["none", VT("fNoDate", "No due date")]]],
    ["backlog", VT("backlog", "Backlog"), [["", VT("any", "Any")], ["only", VT("blOnly", "Only backlog tasks")], ["exclude", VT("blExclude", "Leave out backlog tasks")]]], ["parentOnly", VT("parentOnly", "Parent only (no subtasks)"), "bool"]];
  /** A board panel's More rules editor (a details box with a badge counting the rules in use). */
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
  if (BODY["sp-board"]) Layers.add("body:sp-board", (args, inner) => {
      const m = args[0]; const b = m.board; const lay = b.layout === "list" ? "list" : "board";
      const bar = `<div class="filters vx-bar"><span class="seg sm" role="group" aria-label="${esc(VT("layout", "Layout"))}">${[["board", VT("boardLayout", "Board layout")], ["list", VT("listLayout", "List layout")]].map(([v, l]) => `<button type="button" class="${lay === v ? "on" : ""}" data-act="vx-b-layout" data-v="${v}" aria-pressed="${lay === v}">${esc(l)}</button>`).join("")}</span><span class="muted vx-hint">${esc(VT("boardKeys", "Arrow keys or J/K move between cards and panels; Enter opens a card."))}</span></div>`;
      const rules = `<div class="vx-rules-row">${b.panels.map(p => `<div class="vx-rules-p"><b>${esc(p.title)}</b>${rulesHTML(b, p)}</div>`).join("")}</div>`;
      if (lay === "board") return bar + inner([m]) + rules;
      const ts = typeof spBoardTasks === "function" ? spBoardTasks() : all().filter(t => !t.cancelled && t.status !== "archived");
      return bar + b.panels.map(p => { const items = ts.filter(t => SP.matchPanel(t, p)).sort(byDefault).slice(0, 200); return `<div class="vx-lrow" data-vx-lpanel="${esc(p.id)}">${groupHTML(esc(p.title), items, { key: "vxb-" + p.id, always: true, emptyText: VT("noMatch", "No matching tasks") })}</div>`; }).join("") + rules;
  });
  if (BODY.boards) Layers.add("body:boards", (args, inner) => {
      const h = inner(args);
      const lay = (S.settings.boards || []).filter(b => b.layout === "list").map(b => b.title);
      return h + `<p class="muted vx-note">${esc(VT("boardsHint", "Each board can show its panels in board layout or list layout (sections). To make a view from a list, open Today, Upcoming or a project, set its Filters, then choose Save as view."))}${lay.length ? " " + esc(VT("listLayoutOn", "List layout: {names}.", { names: lay.join(", ") })) : ""}</p>`;
  });

  addStyle(`
  .vx-rules-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.vx-rules-p{flex:1 1 220px;min-width:0;font-size:13px}
  .vx-prules summary{cursor:pointer;font-size:12px;color:var(--muted)}.vx-prules-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin-top:6px}
  .vx-lrow .group{margin-top:8px}
  `);
  /* ---------- Reports (js/views/reports.js, the "reports" Lazy group) ----------
     Metrics charts on Progress, the Summary page, worklog Share summary and row exports, the Finish day celebration. The
     group loads when the browser is idle while Settings → Choose how Trellis works → Features → Summary (featReports, on by
     default) is on, and on first use either way; these stubs keep its registrations at their places in the layer and
     AFTER order and hand over to what reports.js puts on VX (metricsHTML, wlLayer, wlAfter, fdAfter, confetti). The group
     itself is defined in js/views/planner.js, before the Summary sidebar entry that names it. */
  const rOn = () => Lazy.on("reports");
  /** VX[f] once reports.js is loaded, else null (and the group starts loading, then the body redraws). */
  const rFn = f => (W[f] ? W[f] : (rOn() && Lazy.use("reports", renderBody), null));
  if (BODY.progress) Layers.add("body:progress", (args, inner) => inner(args) + (rOn() && rFn("metricsHTML") ? W.metricsHTML(30) : ""));
  ROUTES.push(route => route === "summary" ? { kind: "vx-summary", title: VT("summary", "Summary"), sub: VT("summarySub", "A report of what you completed, grouped by list or by date, ready to copy or share."), noQuickAdd: true } : null);
  Lazy.body("reports", "vx-summary");
  Lazy.act("reports", "vx-sum", "vx-sum-copy", "vx-sum-share", "vx-sum-dl", "vx-share-summary", "vx-wl-export", "vx-celebrate-set");
  if (BODY.worklog) Layers.add("body:worklog", (args, inner) => (rOn() && rFn("wlLayer") ? W.wlLayer(args, inner) : inner(args)));
  AFTER.push(m => { if (m && m.kind === "worklog" && rOn() && rFn("wlAfter")) W.wlAfter(m); });
  AFTER.push(m => { if (m && m.kind === "finish-day" && rOn() && rFn("fdAfter")) W.fdAfter(m); });
  if (ACT["sp-fd-save"]) Layers.add("act:sp-fd-save", (args, inner) => { const r = inner(args); if (rOn() && S.settings.vxCelebrate !== false) { if (W.confetti) W.confetti(); else Lazy.use("reports", () => W.confetti()); } return r; });
})();
