"use strict";
/* Trellis: backlog and cycle planning on one screen (docs/benchmarks/GAPS-INDUSTRY.md row T29).
 *
 * What it is: a cycle's page gains a "Plan this cycle" button. It opens a planning panel with two lists side by side:
 * the backlog (the open tasks of the cycle's project that are in no cycle; of every project for a cycle with no project)
 * and this cycle. A task moves across with its arrow button or by dragging it into the other list. Each list's heading
 * keeps a running total of tasks and points; the cycle's total is set beside what recent cycles completed on average
 * (the capacity hint of js/plane/plane-pages.js) and is marked when the plan is above it. The backlog can be narrowed
 * with a search box. Nothing new is stored: a move sets or clears the task's cycle (`cycleId`).
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds an AFTER
 * entry (the button and the panel), three document listeners for dragging, and the actions plsp-open, plsp-move, plsp-q.
 * API: Plane.planModel(cycle, tasks, query) → {backlog, cycle, totals: {backlog: {n, points}, cycle: {n, points}}}.
 * UI state: S.ui.plsp = {id: the cycle whose panel is open, q: the backlog search}.
 * Tests: test/industry-gaps.smoke.js (IG-30), test/industry-gaps.test.js (IGU-25).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.sp."), P = Plane, CAP = 300;
  /** The two lists of the planning panel and their running totals. Done, deleted and reference tasks are in neither. */
  function planModel(c, tasks, q) {
    const open = tasks.filter(t => !t.deletedAt && !isDoneStatus(t) && t.status !== "reference"), needle = String(q || "").trim().toLowerCase();
    const order = (a, b) => (b.priority || 0) - (a.priority || 0) || String(a.title || "").localeCompare(String(b.title || ""));
    const cycle = open.filter(t => t.cycleId === c.id).sort(order);
    const backlog = open.filter(t => !t.cycleId && t.projectId && (!c.projectId || t.projectId === c.projectId) && (!needle || String(t.title || "").toLowerCase().includes(needle))).sort(order);
    const sum = list => ({ n: list.length, points: list.reduce((n, t) => n + P.pointsOf(t), 0) });
    return { backlog, cycle, totals: { backlog: sum(backlog), cycle: sum(cycle) } };
  }
  P.planModel = planModel;
  const st = () => S.ui.plsp || (S.ui.plsp = { id: null, q: "" });
  const cycleOf = id => (S.settings.cycles || []).find(c => c.id === id);
  /** One list of the panel: its heading with the running total, then a row per task with the move button. */
  function column(key, title, list, tot, c, extra) {
    const to = key === "backlog" ? c.id : "", shown = list.slice(0, CAP);
    return html`<div class="plsp-col" data-plsp="${key}" data-v="${key === "backlog" ? "" : c.id}"><div class="hstack plsp-h"><b>${title}</b><span class="chip plsp-tot" data-plsp-tot="${key}">${T("tot", "Tasks: {n} · Points: {points}", tot)}</span>${extra || ""}</div>
      ${shown.length ? shown.map(t => { const p = S.projects[t.projectId], pts = P.pointsOf(t); return html`<div class="plsp-row" draggable="true" data-id="${t.id}"><span class="plsp-t">${t.title}${p && !c.projectId ? html` <span class="muted">· ${p.name}</span>` : ""}</span>${pts ? html`<span class="chip sm">${pts}</span>` : ""}<button class="btn sm" data-act="plsp-move" data-id="${t.id}" data-v="${to}" aria-label="${key === "backlog" ? T("add", "Add “{title}” to the cycle", t) : T("remove", "Move “{title}” back to the backlog", t)}">${key === "backlog" ? "→" : "←"}</button></div>`; })
        : html`<div class="muted plsp-empty">${key === "backlog" ? T("noBacklog", "Nothing in the backlog.") : T("noCycle", "Nothing planned yet. Add tasks from the backlog.")}</div>`}
      ${list.length > CAP ? html`<div class="muted pl-small">${T("more", "{n} more not shown: narrow the search.", { n: list.length - CAP })}</div>` : ""}</div>`;
  }
  /** The planning panel of a cycle. */
  function panel(c) {
    const m = planModel(c, all(), st().q), k = P._capacity ? P._capacity(c, all().filter(t => t.cycleId === c.id)) : null;
    return html`<div class="card pl-sec plsp-box" data-plsp-box="${c.id}"><div class="hstack plsp-top"><div class="section-t">${T("title", "Plan this cycle")}</div><span class="grow"></span><button class="btn sm" data-act="plsp-open" data-v="">${T("close", "Close planning")}</button></div>
      <div class="plsp-cols">${column("backlog", T("backlog", "Backlog"), m.backlog, m.totals.backlog, c, html`<input class="ctl sm plsp-q" type="search" data-act-change="plsp-q" value="${st().q}" placeholder="${T("search", "Search the backlog")}" aria-label="${T("search", "Search the backlog")}">`)}
      ${column("cycle", c.name, m.cycle, m.totals.cycle, c, k ? html`<span class="chip plsp-cap ${k.over ? "over" : ""}" data-plsp-cap="${k.over ? "over" : "ok"}">${T("avg", "Recent cycles completed {avg}", k)}</span>` : "")}</div></div>`;
  }
  AFTER.push(() => {
    const r = String(S.route || ""), body = document.getElementById("viewBody"), c = r.startsWith("cycle-") && cycleOf(r.slice(6)); if (!c || !body || c.archivedAt) return;
    body.querySelectorAll(".plsp-box,.plsp-open").forEach(x => x.remove());
    body.insertAdjacentHTML("afterbegin", String(st().id === c.id ? panel(c) : html`<button class="btn sm plsp-open" data-act="plsp-open" data-v="${c.id}">${T("title", "Plan this cycle")}</button>`));
  });
  /** Put a task in a cycle, or back in the backlog with "". */
  const move = (id, cid) => { const t = S.tasks[id]; if (!t || (t.cycleId || "") === cid || (cid && !cycleOf(cid))) return false; updateTask(id, { cycleId: cid || null }); renderBody(); return true; };
  Object.assign(ACT, {
    "plsp-open": el => { st().id = el.dataset.v || null; st().q = ""; renderBody(); },
    "plsp-move": el => { move(el.dataset.id, el.dataset.v || ""); },
    "plsp-q": el => { st().q = el.value.slice(0, 80); renderBody(); },
  });
  let dragged = null;
  document.addEventListener("dragstart", e => { const row = e.target && e.target.closest ? e.target.closest(".plsp-row") : null; dragged = row ? row.dataset.id : null; if (row && e.dataTransfer) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dragged); } });
  document.addEventListener("dragover", e => { if (dragged && e.target && e.target.closest && e.target.closest(".plsp-col")) e.preventDefault(); });
  document.addEventListener("drop", e => { const col = dragged && e.target && e.target.closest ? e.target.closest(".plsp-col") : null; if (!col) return; e.preventDefault(); const id = dragged; dragged = null; move(id, col.dataset.v || ""); });
  P._planMove = move; // test/industry-gaps.test.js
  addStyle(`.plsp-open{margin-bottom:10px}.plsp-top .grow{flex:1}.plsp-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:720px){.plsp-cols{grid-template-columns:1fr}}.plsp-col{border:1px solid var(--line);border-radius:10px;padding:8px;min-height:120px;max-height:60vh;overflow:auto}.plsp-h{gap:8px;flex-wrap:wrap;margin-bottom:6px}.plsp-q{flex:1;min-width:120px}.plsp-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;cursor:grab}.plsp-row:hover{background:var(--surface-2)}.plsp-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.plsp-cap.over{color:var(--danger);border-color:var(--danger)}.plsp-empty{padding:10px}`);
})();
