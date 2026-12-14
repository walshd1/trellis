/* Drops on sidebar status lists; project right-click menu, section notes (prefix mg).
 * Loads at start-up (an index.html script), main global STATUS_DROP.
 * ACT handlers: mg-tosec-review, form:mg-tosec, pj-to-section, sec-note, form:mg-secnote. Registers: Store.on.
 *   Strings: sp.*.
 * Tests: mindwtr-gaps.smoke.js.
 */
"use strict";
(function () {
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const MGX = LXP("mg.");
  /* ---------- Drag tasks onto sidebar status lists (js/tasks/interact.js sideTarget calls dropOnStatus) ---------- */
  window.STATUS_DROP = { inbox: "inbox", next: "next", waiting: "waiting", someday: "someday", reference: "reference", history: "done" };
  window.dropOnStatus = (ts, route) => {
    for (let i = DROP_TARGETS.length - 1; i >= 0; i--) if (DROP_TARGETS[i].routes.includes(route)) return DROP_TARGETS[i].drop(ts, route);
    const st = STATUS_DROP[route]; if (!st) return false;
    const moving = ts.filter(t => st === "done" ? !isDoneStatus(t) : t.status !== st || isDoneStatus(t)); if (!moving.length) return false;
    const before = moving.map(t => clone(t)); const ids0 = new Set(Object.keys(S.tasks));
    moving.forEach(t => { if (st === "done") completeTask(t.id); else if (isDoneStatus(t)) { reopenTask(t.id); updateTask(t.id, { status: st }); } else updateTask(t.id, { status: st }); });
    const made = Object.keys(S.tasks).filter(id => !ids0.has(id)); // recurring successors
    toast(MGX("droppedStatus", "Moved {count} to {where}", { count: moving.length, where: st === "done" ? "Done" : STATUS[st] }), () => { made.forEach(id => purgeTask(id)); before.forEach(b => { Store.place("tasks", b); saveTask(b); }); });
    if (S.openId && typeof renderDrawer === "function") renderDrawer();
    scheduleRender(); return true;
  };

  /* ---------- Project right-click menu (sidebar), Convert to section, section notes ---------- */
  function closeProjMenu() { const m = $1("#pjMenu"); if (m) m.remove(); }
  /** Open the project context menu at (x, y): open, edit, add task, status changes, favourite, duplicate, move to area, delete; keyboard navigable. */
  function openProjMenu(pid, x, y) {
    const p = S.projects[pid]; if (!p) return; closeProjMenu();
    if (typeof Interact !== "undefined" && Interact.closeMenu) Interact.closeMenu();
    const it = (v, label, icon, cls = "") => `<button type="button" role="menuitem" class="pm-i ${cls}" data-pm="${v}">${ic(icon)}<span>${esc(label)}</span></button>`;
    const st = p.status || "active";
    let h = `<div class="cm-h">${esc(p.name)}</div>` + it("open", MGX("pmOpen", "Open"), "folder") + it("edit", MGX("pmEdit", "Edit project…"), "edit") + it("add", MGX("pmAdd", "Add a task"), "plus");
    h += "<hr>" + it("focus", p.focused ? MGX("pmUnstar", "Unstar priority project") : MGX("pmStar", "Star as priority project"), "focus") + it("fav", p.favorite ? MGX("pmUnfav", "Remove from favourites") : MGX("pmFav", "Add to favourites"), "star");
    h += "<hr>" + [["active", "Active"], ["waiting", "On hold"], ["someday", "Someday"]].map(([v, l]) => it("st-" + v, MGX("pmSt." + v, l), st === v ? "check" : "next")).join("");
    h += "<hr>" + it("complete", MGX("pmComplete", "Complete project"), "done") + it("archive", MGX("pmArchive", "Archive"), "archive") + it("dup", MGX("pmDup", "Duplicate"), "copy") + it("tosec", MGX("pmToSec", "Convert to section…"), "list") + (TrellisSpaces.isSpaceRec(p) ? "" : it("share", LX("sp.shareProject", "Share this project…"), "people"));
    h += "<hr>" + it("trash", MGX("pmTrash", "Move to Trash"), "trash", "danger");
    const m = document.createElement("div"); m.id = "pjMenu"; m.className = "ctx-menu pj-menu"; m.setAttribute("role", "menu"); m.dataset.id = pid; m.innerHTML = h;
    document.body.appendChild(m);
    m.style.left = Math.max(8, Math.min(x, window.innerWidth - m.offsetWidth - 8)) + "px";
    m.style.top = Math.max(8, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + "px";
    const first = m.querySelector("[data-pm]"); if (first) first.focus();
  }
  window.openProjMenu = openProjMenu;
  /** Run a project menu choice v for project pid (open, edit, add a task, set status, favourite, duplicate, move, delete) and close the menu. */
  function runProjMenu(pid, v, btn) {
    const p = S.projects[pid]; if (!p) return closeProjMenu();
    closeProjMenu();
    if (v === "open") go("project-" + pid);
    else if (v === "edit") ACT["edit-project"]({ dataset: { id: pid } }, {}, {});
    else if (v === "add") { go("project-" + pid); setTimeout(() => { const q = $1("#qa"); if (q) q.focus(); }, 30); }
    else if (v === "focus") { p.focused = !p.focused; saveProject(p); }
    else if (v === "fav") { p.favorite = !p.favorite; saveProject(p); }
    else if (v.startsWith("st-")) { const prev = p.status; p.status = v.slice(3); saveProject(p); toast(MGX("pmStatus", "{name} is now {status}", { name: p.name, status: MGX("pmSt." + p.status, { active: "Active", waiting: "On hold", someday: "Someday" }[p.status] || p.status) }), () => { const q = S.projects[pid]; if (q) { q.status = prev; saveProject(q); } }); }
    else if (v === "complete") { completeProject(pid); toast(MGX("pmCompleted", "Completed {name}", { name: p.name }), () => reactivateProject(pid)); }
    else if (v === "archive") { archiveProject(pid, true); toast(MGX("pmArchived", "Archived {name}", { name: p.name }), () => archiveProject(pid, false)); }
    else if (v === "dup") { const np = duplicateProject(pid); if (np) go("project-" + np.id); }
    else if (v === "tosec") convertToSectionAsk(pid);
    else if (v === "share") ACT["sp-share"](null, null, { v: pid });
    else if (v === "trash") w13b().then(W => W.delProject(pid)); // js/projects/project-tools.js: keep or trash its tasks
    scheduleRender();
  }
  document.addEventListener("contextmenu", e => {
    const el = e.target.closest && e.target.closest("#side [data-proj-drag], .pjl-row[data-pjl]"); if (!el) return;
    e.preventDefault(); e.stopPropagation(); openProjMenu(el.dataset.projDrag || el.dataset.pjl, e.clientX, e.clientY);
  }, true);
  document.addEventListener("click", e => {
    const m = $1("#pjMenu"); if (!m) return;
    const b = e.target.closest("#pjMenu [data-pm]");
    if (b) { e.stopPropagation(); e.preventDefault(); runProjMenu(m.dataset.id, b.dataset.pm, b); return; }
    if (!e.target.closest("#pjMenu")) closeProjMenu();
  }, true);
  document.addEventListener("keydown", e => {
    const m = $1("#pjMenu"); if (!m) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); const id = m.dataset.id; closeProjMenu(); const t = $1(`#side [data-proj-drag="${id}"] .nav, #side [data-proj-drag="${id}"]`); if (t && t.focus) t.focus(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); const items = $all("[data-pm]", m); const i = items.indexOf(document.activeElement); const n = items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]; if (n) n.focus(); }
  }, true);
  // Keyboard on a focused sidebar project: Shift+F10 / context-menu key (menu), Delete
  document.addEventListener("keydown", e => {
    const del = e.key === "Delete" && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!(del || (e.shiftKey && e.key === "F10") || e.key === "ContextMenu")) return;
    const el = document.activeElement && document.activeElement.closest && document.activeElement.closest("#side [data-proj-drag]"); if (!el) return;
    e.preventDefault(); e.stopImmediatePropagation(); const r = el.getBoundingClientRect(), id = el.dataset.projDrag;
    if (del) w13b().then(W => W.delProject(id)); else openProjMenu(id, r.left + 20, r.bottom);
  }, true);
  /* A project restored from Trash takes back the tasks its deletion left without a project (prevProjectId), if they still have none. */
  Store.on("change", cs => { if (!Store.from(cs, "remote", "sync", "load")) cs.ops.forEach(o => { const p = o.coll === "projects" && o.kind === "put" && o.rec; if (p && !p.deletedAt && (o.fields || []).includes("deletedAt")) setTimeout(() => Store.batch(() => all().filter(t => t.prevProjectId === p.id && !t.projectId).forEach(t => { t.projectId = p.id; delete t.prevProjectId; saveTask(t); }))); }); });

  /* Convert a simple project into a section of another project (Mindwtr): its tasks move there, the project goes to Trash. */
  function convertToSectionAsk(pid) {
    const p = S.projects[pid]; if (!p) return;
    const kids = typeof projectDescendants === "function" ? projectDescendants(pid) : [];
    const simple = !kids.length && !(p.sections || []).length;
    const dests = activeProjects().filter(x => x.id !== pid && !kids.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
    openModal(`<h2>${esc(MGX("tsTitle", "Convert “{name}” to a section", { name: p.name }))}</h2>
      ${simple ? `<p class="sub">${esc(MGX("tsSub", "Its tasks move into a new section named “{name}” in the project you choose, and this project moves to Trash. You can undo right after.", { name: p.name }))}</p>
      <form data-form="mg-tosec" data-v="${esc(pid)}" class="stack"><label class="lbl">${esc(MGX("tsDest", "Destination project"))}<select class="ctl" name="dest" required data-act-change="mg-tosec-review">${dests.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select></label>
      <label class="lbl">${esc(MGX("tsName", "Section name"))}<input class="ctl" name="section" required maxlength="200" value="${esc(p.name)}" data-act-change="mg-tosec-review"></label>
      <p class="callout mg-tosec-review" aria-live="polite">${esc(convertReviewText(pid, dests[0] && dests[0].id, p.name))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(MGX("cancel", "Cancel"))}</button><button class="btn primary" ${dests.length ? "" : "disabled"}>${esc(MGX("tsGo", "Convert to section"))}</button></div></form>`
      : `<p class="sub">${esc(MGX("tsNotSimple", "Only a simple project can become a section: move its sub-projects and sections out first."))}</p><div class="row-btns"><button class="btn primary" data-act="close-modal">${esc(MGX("close", "Close"))}</button></div>`}`);
  }
  window.convertToSectionAsk = convertToSectionAsk;
  /** Review line shown before confirming: how many tasks move, into which section of which project. */
  function convertReviewText(pid, destId, name) {
    const ts = Object.values(S.tasks).filter(t => t.projectId === pid && !t.deletedAt); const done = ts.filter(isDoneStatus).length; const d = S.projects[destId];
    return MGX("tsReview", "{count} tasks ({done} completed) will move into the section “{section}” of {dest}.", { count: ts.length, done, section: String(name || "").trim() || "…", dest: d ? d.name : "…" });
  }
  ACT["mg-tosec-review"] = el => { const f = el.form; const r = f && f.querySelector(".mg-tosec-review"); if (r) r.textContent = convertReviewText(f.dataset.v, f.dest.value, f.section.value); };
  document.addEventListener("input", e => { if (e.target && e.target.name === "section" && e.target.closest('[data-form="mg-tosec"]')) ACT["mg-tosec-review"](e.target); });
  ACT["form:mg-tosec"] = f => {
    const pid = f.dataset.v, dest = S.projects[f.dest.value], p = S.projects[pid]; if (!p || !dest) return;
    const beforeDest = clone(dest), beforeP = clone(p); const moved = Object.values(S.tasks).filter(t => t.projectId === pid && !t.deletedAt);
    const beforeTasks = moved.map(t => clone(t));
    const secName = (f.section && f.section.value.trim()) || p.name;
    const sec = { id: newId(), title: secName }; if (p.notes) sec.notes = p.notes;
    dest.sections = (dest.sections || []).concat([sec]); saveProject(dest);
    moved.forEach(t => { const x = S.tasks[t.id]; x.projectId = dest.id; x.sectionId = sec.id; x.buckets = {}; if (typeof placeInBuckets === "function") placeInBuckets(x, "new"); saveTask(x); });
    p.deletedAt = Date.now(); p.trashedWith = pid; saveProject(p);
    closeModal(); go("project-" + dest.id);
    toast(MGX("tsDone", "“{name}” is now a section of {dest}", { name: secName, dest: dest.name }), () => { Store.place("projects", beforeDest); saveProject(beforeDest); Store.place("projects", beforeP); saveProject(beforeP); beforeTasks.forEach(b => { Store.place("tasks", b); saveTask(b); }); go("project-" + pid); });
  };
  ACT["pj-to-section"] = () => { const p = curProject(); if (p) convertToSectionAsk(p.id); };
  /* Section notes (Mindwtr: section headers carry notes). */
  window.secNoteBtnHTML = (p, sec) => `<button class="icon-btn sm pj-secnote" data-act="sec-note" data-p="${esc(p.id)}" data-v="${esc(sec.id)}" aria-label="${esc(MGX("secNotes", "Section notes"))}" title="${esc(MGX("secNotes", "Section notes"))}">${ic("note")}</button>`;
  window.secNotesHTML = sec => `<div class="pj-secnotes">${esc(sec.notes).replace(/\r?\n/g, "<br>")}</div>`;
  ACT["sec-note"] = el => {
    const p = S.projects[el.dataset.p]; const sec = p && (p.sections || []).find(s => s.id === el.dataset.v); if (!sec) return;
    openModal(`<form data-form="mg-secnote" data-p="${esc(p.id)}" data-v="${esc(sec.id)}" class="stack"><h2>${esc(MGX("secNotesFor", "Notes for {name}", { name: sec.title || sec.name || "section" }))}</h2><textarea class="ctl" name="notes" rows="6" aria-label="${esc(MGX("secNotes", "Section notes"))}">${esc(sec.notes || "")}</textarea><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(MGX("cancel", "Cancel"))}</button><button class="btn primary">${esc(MGX("save", "Save"))}</button></div></form>`);
  };
  ACT["form:mg-secnote"] = f => { const p = S.projects[f.dataset.p]; const sec = p && (p.sections || []).find(s => s.id === f.dataset.v); if (!sec) return; sec.notes = f.notes.value.trim(); if (!sec.notes) delete sec.notes; saveProject(p); closeModal(); };

  addStyle(`
  .pj-menu{position:fixed;z-index:90;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px;min-width:220px;max-width:min(320px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow-y:auto;display:flex;flex-direction:column}
  .pj-menu .cm-h{font-size:12px;color:var(--muted);padding:6px 8px 4px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pj-menu hr{border:0;border-top:1px solid var(--line);margin:4px 0;width:100%}
  .pm-i{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:6px;text-align:left;color:var(--fg)} .pm-i:hover,.pm-i:focus-visible{background:var(--accent-soft)} .pm-i.danger{color:var(--p1)}
  .pm-i .i{width:16px;height:16px;color:var(--muted)}
  .pj-secnotes{font-size:13px;color:var(--muted);padding:2px 10px 8px 36px;white-space:normal}
  `);
})();
