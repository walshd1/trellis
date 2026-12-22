/* Milestones (docs/benchmarks/GAPS-INDUSTRY.md row T1): dated markers inside a project, each with its own progress. A
 * project keeps project.milestones = [{id, name, date}] and a task names its milestone in task.milestoneId (both new fields).
 * This file draws the Milestones section of project settings (Plane.psSections), the Milestone field of the task panel
 * (DRAWER_SECTIONS, shown only for a task whose project has milestones) and sets Plane.milestones / Plane.msProgress, which
 * js/projects/project-gantt.js reads to draw a diamond for each milestone on the project's row of the Gantt and the Timeline.
 * Loads lazily (lazy, loaded by js/plane/plane.js Lazy.group("planepages")), not at start-up; every control it handles is
 * drawn by this file, so no Lazy.act stub is needed.
 * ACT handlers: form:plm-add, plm-name, plm-date, plm-del, plm-set. Strings: plx.ms.* (locales/lazy.json).
 * Tests: test/industry-gaps.smoke.js (IG-04).
 */
"use strict";
(() => {
  const P = Plane;
  const { html } = HtmlTag;
  const T = LXP("plx.ms.");
  /** A project's milestones, soonest first (undated last). @param {object} p @returns {{id: string, name: string, date: string|null}[]} */
  const milestones = p => ((p && p.milestones) || []).slice().sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.name.localeCompare(b.name));
  /** How far a milestone is: its tasks that are not cancelled or in Trash, how many are done, and whether its date passed with work left. */
  const msProgress = m => {
    const ts = all().filter(t => t.milestoneId === m.id && !t.deletedAt && !t.cancelled); const done = ts.filter(isDoneStatus).length;
    return { total: ts.length, done, late: !!m.date && m.date < today() && done < ts.length };
  };
  Object.assign(P, { milestones, msProgress });

  P.psSections = P.psSections || [];
  P.psSections.push(p => {
    const rows = milestones(p).map(m => { const g = msProgress(m);
      return html`<div class="pl-st-row plm-row" data-plm="${m.id}"><span class="plm-dia ${g.late ? "late" : ""}" aria-hidden="true"></span><input class="ctl sm plm-name" value="${m.name}" maxlength="80" data-act-change="plm-name" data-pid="${p.id}" data-v="${m.id}" aria-label="${T("name", "Milestone name")}"><input type="date" class="ctl sm" value="${m.date || ""}" data-act-change="plm-date" data-pid="${p.id}" data-v="${m.id}" aria-label="${T("date", "Date of {name}", { name: m.name })}"><span class="pl-small muted plm-prog">${T("prog", "{done} of {total} done", g)}${g.late ? " · " + T("late", "late") : ""}</span><button type="button" class="btn sm" data-act="plm-del" data-pid="${p.id}" data-v="${m.id}" aria-label="${T("del", "Delete {name}", { name: m.name })}">${HtmlTag.rawOf(ic)("trash")}</button></div>`; });
    return String(html`<section class="plm-ps"><h3>${T("title", "Milestones")}</h3><p class="muted pl-small">${T("sub", "Dated markers in this project. Give a task a milestone in its panel; the Gantt and the Timeline draw each one as a diamond.")}</p>${rows}<form class="pl-st-add hstack plm-add" data-form="plm-add" autocomplete="off"><input type="hidden" name="pid" value="${p.id}"><input class="ctl sm" name="name" maxlength="80" required placeholder="${T("add", "+ Add a milestone")}" aria-label="${T("new", "New milestone")}"><input type="date" class="ctl sm" name="date" aria-label="${T("newDate", "Its date")}"><button class="btn sm">${T("addBtn", "Add")}</button></form></section>`);
  });

  /** Save the project, redraw the open settings dialog (or page) and whatever shows milestones. */
  const save = p => { saveProject(p); P.psRefresh(); scheduleRender(); };
  const find = el => { const p = S.projects[el.dataset.pid]; const m = p && (p.milestones || []).find(x => x.id === el.dataset.v); return m ? { p, m } : null; };
  Object.assign(ACT, {
    "form:plm-add": f => { const p = S.projects[f.pid.value]; const name = f.name.value.trim().slice(0, 80); if (!p || !name) return; p.milestones = (p.milestones || []).concat([{ id: "ms" + newId(), name, date: f.date.value || null }]); save(p); },
    "plm-name": el => { const x = find(el); const name = el.value.trim().slice(0, 80); if (!x || !name) return; x.m.name = name; save(x.p); },
    "plm-date": el => { const x = find(el); if (!x) return; x.m.date = el.value || null; save(x.p); },
    "plm-del": el => { const x = find(el); if (!x) return; all().filter(t => t.milestoneId === x.m.id).forEach(t => updateTask(t.id, { milestoneId: null })); x.p.milestones = x.p.milestones.filter(m => m !== x.m); save(x.p); },
    "plm-set": el => { updateTask(el.dataset.id, { milestoneId: el.value || null }); renderDrawer(); scheduleRender(); },
  });

  DRAWER_SECTIONS.push(t => {
    const ms = t.deletedAt ? [] : milestones(S.projects[t.projectId]); if (!ms.length) return "";
    return String(html`<div class="pl-dr plm-dr"><div class="pl-fields"><label for="plm-d">${T("one", "Milestone")}</label><select id="plm-d" class="ctl" data-act-change="plm-set" data-id="${t.id}"><option value="">${T("none", "No milestone")}</option>${ms.map(m => html`<option value="${m.id}" ${t.milestoneId === m.id ? "selected" : ""}>${m.name}${m.date ? " · " + fmtDate(m.date) : ""}</option>`)}</select></div></div>`);
  });

  addStyle(`
  .plm-dia{width:10px;height:10px;transform:rotate(45deg);background:var(--accent);flex:none;margin:0 4px}.plm-dia.late{background:var(--p1)}
  .plm-row .plm-name{flex:1 1 140px;min-width:0}.plm-prog{min-width:90px}
  .plm-add{margin-top:6px;flex-wrap:wrap}
  `);
})();
