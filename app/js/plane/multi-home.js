"use strict";
/* Trellis: one task in several projects (docs/benchmarks/GAPS-INDUSTRY.md row T30).
 *
 * What it is: a task keeps its one home project (`projectId`) and gains the new field `alsoIn`, a list of other
 * projects it is shown in. The task is the same record everywhere: one status, one set of comments, one due date.
 * It appears in every view of each listed project (list, board, table, Gantt, calendar: they all read
 * ProjectUI.ownerTasks, which js/projects/project-pages.js extends by this field), marked there with a chip naming
 * its home project. The home project still decides its section, workflow states, rules, default assignee and billing
 * rate; in another project's list it sits outside the sections, and on a board it has its own column per view, as
 * every task does. A project's progress and totals count only its own tasks, so nothing is counted twice.
 * The task panel gets an "Also in" row: a chip per extra project (press to remove) and a list to add one.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so only the one test in ownerTasks is
 * start-up code. Adds a DRAWER_SECTIONS entry (.plmh-row), an AFTER entry (the chips on a project's page) and the
 * actions plmh-add and plmh-del.
 * API: Plane.alsoIn(task) → the ids of the extra projects that still exist (never the home project, at most 10);
 * Plane.setAlsoIn(taskId, ids) → the stored list, or null for an unknown or deleted task.
 * Tests: test/industry-gaps.smoke.js (IG-34), test/industry-gaps.test.js (IGU-29).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.mh."), P = Plane, MAX = 10;
  const live = id => { const p = S.projects[id]; return !!p && !p.deletedAt; };
  /** The extra projects a task is shown in; see the file header. */
  const alsoIn = t => (Array.isArray(t && t.alsoIn) ? [...new Set(t.alsoIn)].filter(id => id !== t.projectId && live(id)).slice(0, MAX) : []);
  /** Store the extra projects of a task, cleaned as alsoIn() reads them. */
  function setAlsoIn(id, ids) {
    const t = S.tasks[id]; if (!t || t.deletedAt) return null;
    const list = alsoIn({ projectId: t.projectId, alsoIn: ids }); updateTask(id, { alsoIn: list }); return list;
  }
  Object.assign(P, { alsoIn, setAlsoIn });
  DRAWER_SECTIONS.push(t => { if (t.deletedAt) return ""; const have = alsoIn(t), rest = activeProjects().filter(p => p.id !== t.projectId && !have.includes(p.id)).sort((a, b) => String(a.name).localeCompare(String(b.name))); // part of the drawer's own markup, so it is there in every render
    if (!t.projectId || (!have.length && !rest.length)) return "";
    return String(html`<div class="sec-row plmh-row"><span class="muted">${T("label", "Also in")}</span>${have.map(id => html`<button type="button" class="chip btnchip plmh-chip" data-act="plmh-del" data-id="${t.id}" data-v="${id}" title="${T("remove", "Remove from “{name}”", S.projects[id])}">${S.projects[id].name} ×</button>`)}${have.length < MAX && rest.length ? html`<select class="ctl sm plmh-add" data-act-change="plmh-add" data-id="${t.id}" aria-label="${T("add", "Show in another project")}"><option value="">${T("add", "Show in another project")}</option>${rest.map(p => html`<option value="${p.id}">${p.name}</option>`)}</select>` : ""}</div>`); });
  Object.assign(ACT, {
    "plmh-add": el => { const t = S.tasks[el.dataset.id]; if (t && el.value && setAlsoIn(t.id, alsoIn(t).concat([el.value]))) { renderDrawer(); renderBody(); } },
    "plmh-del": el => { const t = S.tasks[el.dataset.id]; if (t && setAlsoIn(t.id, alsoIn(t).filter(id => id !== el.dataset.v))) { renderDrawer(); renderBody(); } },
  });
  AFTER.push(() => {
    const r = String(S.route || ""), body = document.getElementById("viewBody"); if (!body || !r.startsWith("project-") || r.startsWith("project-settings-")) return;
    const pid = r.slice(8); if (!S.projects[pid]) return;
    body.querySelectorAll("[data-id]").forEach(el => { const t = S.tasks[el.dataset.id], home = t && t.projectId !== pid && S.projects[t.projectId]; if (!home || el.classList.contains("plmh-guest") || !alsoIn(t).includes(pid)) return;
      el.classList.add("plmh-guest"); const at = el.matches(".row,.kb-card") ? el : el.querySelector("td"); if (at) at.insertAdjacentHTML("beforeend", String(html`<span class="chip sm plmh-home" title="${T("home", "Lives in “{name}”", home)}">↗ ${home.name}</span>`)); });
  });
  addStyle(`.plmh-row{gap:6px;flex-wrap:wrap;align-items:center}.plmh-home{margin-inline-start:6px;opacity:.8}`);
})();
