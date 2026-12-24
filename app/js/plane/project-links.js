"use strict";
/* Trellis: project details as a table, and projects that wait for other projects (docs/benchmarks/GAPS-INDUSTRY.md row T41).
 *
 * What it is:
 *   - three new project fields, set in project settings ("Details"): `lead` (a name), `health` ("" | "on" | "risk" |
 *     "off": on track, at risk, off track) and `priority` (0 to 4, the task scale);
 *   - a new project field `after` (a list of project ids): the projects this one waits for. A link that would close a
 *     loop is refused. The Timeline draws a line from the end of each such project's bar to the start of this one's,
 *     in the warning colour when this project starts before the other ends;
 *   - the Projects page gains a "Table" switch: the active projects with lead, health, priority, progress, dates and
 *     what each waits for, highest priority first.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds a
 * Plane.psSections entry (.plpl-ps), two AFTER entries (the table .plpl-tbl, the Timeline lines .plpl-deps) and ACT
 * plpl-set, plpl-after-add, plpl-after-del, plpl-table.
 * API: Plane.projectAfter(p, projects), Plane.afterLoops(projects, id, otherId), Plane.projectRows(projects, info).
 * Tests: test/industry-gaps.smoke.js (IG-41), test/industry-gaps.test.js (IGU-35).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.pl."), P = Plane;
  const HEALTH = [["", "Not set"], ["on", "On track"], ["risk", "At risk"], ["off", "Off track"]];
  const healthLabel = h => { const x = HEALTH.find(y => y[0] === h); return x && x[0] ? T("h." + x[0], x[1]) : ""; };
  /** The live projects p waits for, in the order they were added. */
  const projectAfter = (p, projects) => (Array.isArray(p && p.after) ? p.after : []).map(id => projects[id]).filter(q => q && !q.deletedAt && q.id !== p.id);
  /** Whether making project `id` wait for `other` would close a loop (other already waits for id, directly or through others). */
  function afterLoops(projects, id, other) {
    const seen = new Set(), walk = x => { if (x === id) return true; if (seen.has(x) || !projects[x]) return false; seen.add(x); return projectAfter(projects[x], projects).some(q => walk(q.id)); };
    return id === other || walk(other);
  }
  /** The table's rows, highest priority first then by name: {id, name, lead, health, priority, pct, start, due, after: [names]}; info(p) gives {pct}. */
  function projectRows(projects, info) {
    return Object.values(projects).filter(p => p && !p.deletedAt && p.status !== "archived").map(p => ({ id: p.id, name: p.name || "", lead: String(p.lead || ""), health: HEALTH.some(h => h[0] === p.health) ? p.health || "" : "", priority: Math.min(4, Math.max(0, +p.priority || 0)),
      pct: info(p).pct, start: p.start ? String(p.start).slice(0, 10) : "", due: p.due ? String(p.due).slice(0, 10) : "", after: projectAfter(p, projects).map(q => q.name || "") }))
      .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
  }
  Object.assign(P, { projectAfter, afterLoops, projectRows });

  P.psSections.push(p => { const waits = projectAfter(p, S.projects), can = activeProjects().filter(q => q.id !== p.id && !waits.includes(q) && !afterLoops(S.projects, p.id, q.id));
    return String(html`<section class="plpl-ps"><h3>${T("title", "Details")}</h3>
    <label class="lbl">${T("lead", "Lead")} <input class="ctl sm" data-act-change="plpl-set" data-k="lead" data-pid="${p.id}" value="${p.lead || ""}" maxlength="80"></label>
    <label class="lbl">${T("health", "Health")} <select class="ctl sm" data-act-change="plpl-set" data-k="health" data-pid="${p.id}">${HEALTH.map(([v, l]) => html`<option value="${v}" ${(p.health || "") === v ? "selected" : ""}>${v ? T("h." + v, l) : T("h.none", "Not set")}</option>`)}</select></label>
    <label class="lbl">${T("prio", "Priority")} <select class="ctl sm" data-act-change="plpl-set" data-k="priority" data-pid="${p.id}">${[0, 1, 2, 3, 4].map(n => html`<option value="${n}" ${(+p.priority || 0) === n ? "selected" : ""}>${n ? prioLabel(n) : T("h.none", "Not set")}</option>`)}</select></label>
    <div class="plpl-after"><span class="lbl">${T("after", "Starts after these projects")}</span><div class="hstack pl-wrap">${waits.map(q => html`<span class="chip plpl-chip">${q.name}<button class="icon-btn sm" data-act="plpl-after-del" data-pid="${p.id}" data-v="${q.id}" aria-label="${T("afterDel", "Stop waiting for {name}", { name: q.name })}">×</button></span>`)}
      ${can.length ? html`<select class="ctl sm" data-act-change="plpl-after-add" data-pid="${p.id}" aria-label="${T("afterAdd", "Add a project to wait for")}"><option value="">${T("afterAdd", "Add a project to wait for")}</option>${can.map(q => html`<option value="${q.id}">${q.name}</option>`)}</select>` : ""}</div></div></section>`); });
  const set = (el, f) => { const p = S.projects[el.dataset.pid]; if (p) { f(p); P._psSave(p); renderBody(); } };
  Object.assign(ACT, {
    "plpl-set": el => set(el, p => { const k = el.dataset.k; if (k === "lead") p.lead = el.value.trim().slice(0, 80); else if (k === "health") p.health = HEALTH.some(h => h[0] === el.value) ? el.value : ""; else if (k === "priority") p.priority = Math.min(4, Math.max(0, +el.value || 0)); }),
    "plpl-after-add": el => set(el, p => { const id = el.value; if (!id || !S.projects[id] || afterLoops(S.projects, p.id, id)) return; p.after = projectAfter(p, S.projects).map(q => q.id).filter(x => x !== id).concat([id]); }),
    "plpl-after-del": el => set(el, p => { p.after = projectAfter(p, S.projects).map(q => q.id).filter(x => x !== el.dataset.v); }),
    "plpl-table": () => { S.ui.plplTable = !S.ui.plplTable; renderBody(); },
  });

  /* the Projects page: the Table switch and the table */
  AFTER.push(() => { const root = document.querySelector("#viewBody [data-pjl-root]"); if (!root || S.route !== "projects" || document.querySelector("#viewBody .plpl-bar")) return;
    const on = !!S.ui.plplTable, rows = on ? projectRows(S.projects, p => ProjectUI.projProgress(p)) : [];
    root.insertAdjacentHTML("beforebegin", String(html`<div class="filters plpl-bar"><button type="button" class="btn sm ${on ? "on" : ""}" data-act="plpl-table" aria-pressed="${on}">${T("table", "Table")}</button></div>${on ? html`<table class="tb plpl-tbl"><thead><tr>${[T("cName", "Project"), T("lead", "Lead"), T("health", "Health"), T("prio", "Priority"), T("cProg", "Progress"), T("cStart", "Start"), T("cDue", "Due"), T("cAfter", "Starts after")].map(h => html`<th scope="col">${h}</th>`)}</tr></thead><tbody>${rows.map(r => html`<tr data-plpl-row="${r.id}"><th scope="row"><button class="link" data-act="nav" data-route="project-${r.id}">${r.name}</button></th><td>${r.lead}</td><td><span class="plpl-h ${r.health}">${healthLabel(r.health)}</span></td><td>${r.priority ? prioLabel(r.priority) : ""}</td><td class="mono">${r.pct}%</td><td>${r.start ? fmtDate(r.start) : ""}</td><td>${r.due ? fmtDate(r.due) : ""}</td><td>${r.after.join(", ")}</td></tr>`)}</tbody></table>` : ""}`)); });

  /* the Timeline: a line from the end of each project a project waits for to that project's start */
  AFTER.push(() => { const body = document.querySelector("#viewBody [data-tl] .g-body"); if (!body) return; const old = body.querySelector(".plpl-deps"); if (old) old.remove();
    const o = body.getBoundingClientRect(), box = id => { const el = body.querySelector(`[data-gpbar="${CSS.escape(id)}"]`), r = el && el.getBoundingClientRect(); return r ? { l: r.left - o.left, r: r.right - o.left, y: r.top - o.top + r.height / 2 } : null; };
    const lines = []; activeProjects().forEach(p => projectAfter(p, S.projects).forEach(q => { const a = box(q.id), b = box(p.id); if (!a || !b) return;
      const late = b.l < a.r - 1, x1 = a.r, x2 = b.l, mid = late ? x1 + 10 : Math.max(x1 + 6, (x1 + x2) / 2);
      lines.push(html`<path class="plpl-dep ${late ? "late" : ""}" data-plpl-dep="${q.id}>${p.id}" d="M${x1.toFixed(1)} ${a.y.toFixed(1)} H${mid.toFixed(1)} V${b.y.toFixed(1)} H${x2.toFixed(1)}"><title>${T("depTitle", "{name} starts after {other}", { name: p.name, other: q.name })}${late ? " · " + T("depLate", "it starts before that project ends") : ""}</title></path>`); }));
    if (lines.length) body.insertAdjacentHTML("beforeend", String(html`<svg class="plpl-deps" width="${body.scrollWidth}" height="${body.scrollHeight}" aria-hidden="true">${lines}</svg>`)); });
  addStyle(`.plpl-ps{display:grid;gap:6px}.plpl-bar{margin-block-end:8px}.plpl-tbl{inline-size:100%;margin-block-end:14px}.plpl-tbl th,.plpl-tbl td{text-align:start;padding:4px 8px}
  .plpl-h.on{color:var(--ok,#2e8b57)}.plpl-h.risk{color:var(--warn,#b7791f)}.plpl-h.off{color:var(--danger)}
  .plpl-deps{position:absolute;inset-block-start:0;inset-inline-start:0;pointer-events:none;overflow:visible}.plpl-dep{fill:none;stroke:var(--muted);stroke-width:1.5}.plpl-dep.late{stroke:var(--danger)}`);
})();
