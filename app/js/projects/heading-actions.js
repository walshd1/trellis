/* Heading actions: Archive heading, Convert to project (prefix fx).
 * Loads at start-up (an index.html script).
 * ACT handlers: pj-sec-archive, fx-sec-archive-go, pj-sec-to-proj. Registers: AFTER.
 * Tests: fixes-ui.smoke.js, org-extra.smoke.js.
 */
"use strict";
(() => {
  const FX = LXP("fx.");
  const $all = $$;

  /* ======================================================================
     8. Heading actions: Archive heading, Convert to project (Things)
     ====================================================================== */
  const projOf = () => { const m = /^project-(.+)$/.exec(S.route || ""); return m && S.projects[m[1]]; };
  AFTER.push(m => {
    const p = projOf(); if (!p || p.status === "archived") return;
    $all("#viewBody .pj-sectools").forEach(tools => {
      const rn = tools.querySelector('[data-act="pj-sec-rename"]'); if (!rn || tools.querySelector('[data-act="pj-sec-archive"]')) return;
      const sid = rn.dataset.v; const sec = (p.sections || []).find(s => s.id === sid); if (!sec) return;
      rn.insertAdjacentHTML("afterend", `<button class="icon-btn sm" data-act="pj-sec-archive" data-v="${esc(sid)}" aria-label="${esc(FX("secArchiveAria", "Archive heading {name}", { name: sec.title }))}" title="${esc(FX("secArchive", "Archive heading"))}">${ic("archive")}</button><button class="icon-btn sm" data-act="pj-sec-to-proj" data-v="${esc(sid)}" aria-label="${esc(FX("secToProjAria", "Convert heading {name} to a project", { name: sec.title }))}" title="${esc(FX("secToProj", "Convert to project"))}">${ic("folder")}</button>`);
    });
  });
  const secTasks = (p, sid) => Object.values(S.tasks).filter(t => t.projectId === p.id && t.sectionId === sid && !t.deletedAt);
  ACT["pj-sec-archive"] = el => {
    const p = projOf(); const sec = p && (p.sections || []).find(s => s.id === el.dataset.v); if (!sec) return;
    const ts = secTasks(p, sec.id); const open = ts.filter(t => !isDoneStatus(t));
    openModal(`<h2>${esc(FX("secArchiveTitle", "Archive “{name}”", { name: sec.title }))}</h2><p class="sub">${esc(open.length ? FX("secArchiveOpen", "{open} of its {count} to-dos are still open. Archiving marks them complete, then moves the heading and its to-dos to the Logbook (History).", { open: open.length, count: ts.length }) : FX("secArchiveSub", "The heading and its {count} completed to-dos move to the Logbook (History).", { count: ts.length }))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(FX("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="fx-sec-archive-go" data-p="${esc(p.id)}" data-v="${esc(sec.id)}">${esc(open.length ? FX("secArchiveGoOpen", "Complete and archive") : FX("secArchiveGo", "Archive heading"))}</button></div>`);
  };
  ACT["fx-sec-archive-go"] = el => {
    const p = S.projects[el.dataset.p]; const sec = p && (p.sections || []).find(s => s.id === el.dataset.v); if (!sec) return closeModal();
    const before = { p: clone(p), ts: secTasks(p, sec.id).map(t => clone(t)) }; const ids0 = new Set(Object.keys(S.tasks));
    secTasks(p, sec.id).forEach(t => { if (!isDoneStatus(t)) completeTask(t.id); });
    secTasks(p, sec.id).forEach(t => { if (S.tasks[t.id].status !== "archived") archiveTask(t.id); });
    const made = Object.keys(S.tasks).filter(id => !ids0.has(id)); // repeating successors stay open, out of the archived heading
    made.forEach(id => { const n = S.tasks[id]; if (n && n.sectionId === sec.id) { n.sectionId = null; saveTask(n); } });
    p.sections = (p.sections || []).filter(s => s.id !== sec.id); p.archivedSections = (p.archivedSections || []).concat([Object.assign({}, sec, { archivedAt: Date.now() })]); saveProject(p);
    closeModal();
    toast(FX("secArchived", "Archived “{name}”", { name: sec.title }), () => { made.forEach(id => purgeTask(id)); Store.place("projects", before.p); saveProject(before.p); before.ts.forEach(b => { Store.place("tasks", b); saveTask(b); if (typeof remindersChanged === "function") remindersChanged(b); }); scheduleRender(); });
    scheduleRender();
  };
  ACT["pj-sec-to-proj"] = el => {
    const p = projOf(); const sec = p && (p.sections || []).find(s => s.id === el.dataset.v); if (!sec) return;
    const before = { p: clone(p), ts: secTasks(p, sec.id).map(t => clone(t)) };
    const np = createProject({ name: sec.title || FX("untitled", "Untitled"), areaId: p.areaId || null, notes: sec.notes || "" });
    secTasks(p, sec.id).forEach(t => { const x = S.tasks[t.id]; x.projectId = np.id; x.sectionId = null; x.buckets = {}; if (typeof placeInBuckets === "function") placeInBuckets(x, "new"); saveTask(x); });
    p.sections = (p.sections || []).filter(s => s.id !== sec.id); saveProject(p);
    toast(FX("secToProjDone", "“{name}” is now a project with {count} to-dos", { name: np.name, count: before.ts.length }), () => { Store.place("projects", before.p); saveProject(before.p); before.ts.forEach(b => { Store.place("tasks", b); saveTask(b); }); if (typeof purgeProject === "function") purgeProject(np.id); scheduleRender(); });
    scheduleRender();
  };
})();
