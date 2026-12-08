/* Archived project sections (list and restore), Inbox sections (prefix ox) and the Inbox mode setting (prefix ibx).
 * Loads at start-up (an index.html script).
 * ACT handlers: ox-sec-restore, ox-sec-showarch, ox-isec-new, form:ox-isec-new, ox-isec-rename, form:ox-isec-name,
 *   ox-isec-move, ox-isec-del, ox-isec-archive, ox-isec-unarchive, ox-isec-add-task, form:ox-isec-add-task,
 *   ox-isec-pick, ibx-mode. Registers: AFTER, SETTINGS_SECTIONS, Store.on, Layers: body:inbox. Settings written:
 *   inboxSections. Strings: ibx.*.
 * Tests: inbox-mode.smoke.js, org-extra.smoke.js.
 */
"use strict";
(() => {
  if (!globalThis.OrgWs) return; // Node
  const { IT, blurBody, ui } = OrgWs._h;
  /* 6. Sections: archive / unarchive and convert to a project (Todoist 61, Things headings); Inbox sections (Todoist 132) */
  function archiveSectionTasks(list, secId, on) {
    if (on) list.filter(t => t.sectionId === secId && !isDoneStatus(t) && t.status !== "reference").forEach(t => { const r = Engine.complete(t, { now: new Date(), newId }); Object.assign(t, r.task, { completedBySection: secId }); logActivity(t, "status", "next", "done"); placeInBuckets(t, "done"); saveTask(t); remindersChanged(t); });
    else list.filter(t => t.completedBySection === secId).forEach(t => { Object.assign(t, Engine.reopen(t, new Date())); delete t.completedBySection; placeInBuckets(t, "reopen"); saveTask(t); remindersChanged(t); });
  }
  // Project sections: Archive heading / Convert to project live in js/projects/heading-actions.js (p.archivedSections); this lists the
  // archived sections under the project and restores one (Todoist "unarchive section").
  AFTER.push(m => {
    if (!m || m.kind !== "project") return; const p = S.projects[m.pid]; if (!p) return; const ro = p.status === "archived";
    const arch = (p.archivedSections || []).filter(Boolean);
    if (!arch.length || $("#viewBody .ox-secarchived")) return;
    const list = $("#viewBody .pj-list"); if (!list) return; const open = !!ui().showArch;
    list.insertAdjacentHTML("afterend", `<div class="ox-secarchived"><button type="button" class="more-toggle" data-act="ox-sec-showarch" aria-expanded="${open}">${ic("archive")}${esc(IT("secArchivedN", "Archived sections ({count})", { count: arch.length }))}</button>${open ? arch.map(s => `<div class="ox-arch-row"><span>${esc(s.title || s.name || "")}</span><span class="muted ox-small">${esc(IT("secTasksN", "{count} tasks", { count: all().filter(t => t.projectId === p.id && t.sectionId === s.id).length }))}</span><span class="sp"></span>${ro ? "" : `<button type="button" class="btn sm" data-act="ox-sec-restore" data-id="${esc(p.id)}" data-v="${esc(s.id)}">${esc(IT("secUnarchive", "Unarchive"))}</button>`}</div>`).join("") : ""}</div>`);
  });
  ACT["ox-sec-restore"] = (el, e, c) => {
    const p = S.projects[el.dataset.id]; if (!p) return; const s = (p.archivedSections || []).find(x => x.id === c.v); if (!s) return;
    const back = Object.assign({}, s); delete back.archivedAt;
    p.archivedSections = p.archivedSections.filter(x => x.id !== s.id); p.sections = (p.sections || []).concat([back]); saveProject(p);
    toast(IT("secRestored", "Restored the section “{name}” with its completed tasks", { name: back.title || back.name || "" }));
  };
  ACT["ox-sec-showarch"] = () => { ui().showArch = !ui().showArch; renderBody(); };

  // Inbox sections
  const inboxSecs = () => (Array.isArray(S.settings.inboxSections) ? S.settings.inboxSections : []).filter(s => s && !s.deleted);
  const liveInboxSecs = () => inboxSecs().filter(s => !s.archived);
  const inSec = (t, s) => t.status === "inbox" && !t.projectId && t.sectionId === s.id;
  const saveSecs = list => { S.settings.inboxSections = list; saveSettings(); };
  if (BODY.inbox) Layers.add("body:inbox", (args, inner) => {
    const m = args[0]; const secs = liveInboxSecs(); const u = ui();
    const sectioned = all().filter(t => secs.some(s => inSec(t, s)));
    let h;
    if (sectioned.length) { const ids = new Set(sectioned.map(t => t.id)); h = Store.withView({ tasks: t => !ids.has(t.id) }, () => inner(args)); } // js/core/store.js: the sections list their own tasks
    else h = inner(args);
    secs.forEach((s, i) => {
      const ts = all().filter(t => inSec(t, s)).sort(byDefault); const key = "ox-isec-" + s.id; const collapsed = S.ui.expanded[key] === false;
      const name = u.isecEdit === s.id ? `<form class="pj-inline" data-form="ox-isec-name" data-v="${esc(s.id)}"><input class="ctl sm" name="name" value="${esc(s.name)}" aria-label="${esc(IT("isecName", "Section name"))}"></form>` : `<span>${esc(s.name)}</span>`;
      const del = u.confirm === "isec:" + s.id;
      h += `<div class="group ox-isec" data-ox-isec="${esc(s.id)}"><div class="group-h"><button class="twisty ${collapsed ? "" : "open"}" data-act="twist" data-v="${esc(key)}" aria-label="${esc(IT("isecToggle", "Collapse section"))}">${ic("arrowr")}</button>${name}<span class="n">${ts.length}</span><span class="pj-sectools">
        <button type="button" class="icon-btn sm" data-act="ox-isec-add-task" data-v="${esc(s.id)}" aria-label="${esc(IT("isecAddTask", "Add a task to section {name}", { name: s.name }))}" title="${esc(IT("addTask", "Add task"))}">${ic("plus")}</button>
        <button type="button" class="icon-btn sm" data-act="ox-isec-move" data-v="${esc(s.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(IT("isecUp", "Move section up"))}">↑</button><button type="button" class="icon-btn sm" data-act="ox-isec-move" data-v="${esc(s.id)}" data-d="1" ${i === secs.length - 1 ? "disabled" : ""} aria-label="${esc(IT("isecDown", "Move section down"))}">↓</button>
        <button type="button" class="icon-btn sm" data-act="ox-isec-rename" data-v="${esc(s.id)}" aria-label="${esc(IT("isecRename", "Rename section"))}">${ic("edit")}</button>
        <button type="button" class="icon-btn sm" data-act="ox-isec-archive" data-v="${esc(s.id)}" aria-label="${esc(IT("secArchive", "Archive section"))}" title="${esc(IT("secArchiveHint", "Archive section (completes its open tasks)"))}">${ic("archive")}</button>
        ${del ? `<button type="button" class="btn sm danger" data-act="ox-isec-del" data-v="${esc(s.id)}">${esc(IT("isecDelConfirm", "Delete section, keep tasks"))}</button>` : `<button type="button" class="icon-btn sm" data-act="ox-isec-del" data-v="${esc(s.id)}" aria-label="${esc(IT("isecDel", "Delete section"))}">${ic("trash")}</button>`}</span></div>
        ${u.isecAdd === s.id ? `<form class="pj-secaddform" data-form="ox-isec-add-task" data-v="${esc(s.id)}"><input class="ctl sm" name="t" placeholder="${esc(IT("isecAddPh", "Add a task to this section, then press Enter"))}" aria-label="${esc(IT("addTask", "Add task"))}" autocomplete="off"></form>` : ""}
        ${collapsed ? "" : ts.length ? listHTML(ts, 0, name) : `<p class="muted pj-drop-empty ox-small">${esc(IT("isecEmpty", "No tasks. Open a task's details to put it in this section."))}</p>`}</div>`;
    });
    const arch = inboxSecs().filter(s => s.archived);
    if (arch.length) h += `<div class="ox-secarchived"><button type="button" class="more-toggle" data-act="ox-sec-showarch">${ic("archive")}${esc(IT("secArchivedN", "Archived sections ({count})", { count: arch.length }))}</button>${u.showArch ? arch.map(s => `<div class="ox-arch-row"><span>${esc(s.name)}</span><span class="sp"></span><button type="button" class="btn sm" data-act="ox-isec-unarchive" data-v="${esc(s.id)}">${esc(IT("secUnarchive", "Unarchive"))}</button></div>`).join("") : ""}</div>`;
    h += u.isecNew ? `<form class="inline-add ox-isec-new" data-form="ox-isec-new"><input class="ctl" name="name" placeholder="${esc(IT("isecNewPh", "Section name, then press Enter"))}" aria-label="${esc(IT("isecNew", "Add section"))}" autocomplete="off"></form>`
      : `<div class="ox-isec-bar"><button type="button" class="btn sm" data-act="ox-isec-new">${ic("plus")}${esc(IT("isecNew", "Add section"))}</button></div>`;
    return h;
  });
  const focusSoon = sel => setTimeout(() => { const i = $(sel); if (i) i.focus(); }, 30);
  ACT["ox-isec-new"] = () => { ui().isecNew = true; renderBody(); focusSoon('form[data-form="ox-isec-new"] input'); };
  ACT["form:ox-isec-new"] = f => { const n = f.name.value.trim().slice(0, 120); ui().isecNew = false; if (n) saveSecs(inboxSecs().concat([{ id: newId(), name: n, updatedAt: Date.now() }])); blurBody(); };
  ACT["ox-isec-rename"] = (el, e, c) => { ui().isecEdit = c.v; renderBody(); focusSoon('form[data-form="ox-isec-name"] input'); };
  ACT["form:ox-isec-name"] = f => { const n = f.name.value.trim(); ui().isecEdit = null; saveSecs(inboxSecs().map(s => s.id === f.dataset.v && n ? Object.assign({}, s, { name: n.slice(0, 120), updatedAt: Date.now() }) : s)); blurBody(); };
  ACT["ox-isec-move"] = (el, e, c) => { const list = inboxSecs().slice(); const i = list.findIndex(s => s.id === c.v); const j = i + (+el.dataset.d); if (i < 0 || j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; saveSecs(list); };
  ACT["ox-isec-del"] = (el, e, c) => {
    const u = ui(); if (u.confirm !== "isec:" + c.v) { u.confirm = "isec:" + c.v; renderBody(); return; } u.confirm = null;
    all().filter(t => t.sectionId === c.v && !t.projectId).forEach(t => { t.sectionId = null; saveTask(t); });
    saveSecs(inboxSecs().filter(s => s.id !== c.v));
  };
  ACT["ox-isec-archive"] = (el, e, c) => { archiveSectionTasks(all().filter(t => !t.projectId), c.v, true); saveSecs(inboxSecs().map(s => s.id === c.v ? Object.assign({}, s, { archived: Date.now(), updatedAt: Date.now() }) : s)); toast(IT("secArchivedPlain", "Archived the section"), () => ACT["ox-isec-unarchive"](el, e, c)); };
  ACT["ox-isec-unarchive"] = (el, e, c) => { archiveSectionTasks(all().filter(t => !t.projectId), c.v, false); all().filter(t => t.sectionId === c.v && !t.projectId && t.status !== "inbox" && !isDoneStatus(t)).forEach(t => { t.status = "inbox"; saveTask(t); }); saveSecs(inboxSecs().map(s => { if (s.id !== c.v) return s; const o = Object.assign({}, s, { updatedAt: Date.now() }); delete o.archived; return o; })); };
  ACT["ox-isec-add-task"] = (el, e, c) => { const u = ui(); u.isecAdd = u.isecAdd === c.v ? null : c.v; renderBody(); focusSoon(`form[data-form="ox-isec-add-task"][data-v="${c.v}"] input`); };
  ACT["form:ox-isec-add-task"] = f => { const v = f.t.value.trim(); if (!v) return; const t = quickAdd(v, { status: "inbox" }); const task = t && t.id ? S.tasks[t.id] : null; if (task) { task.sectionId = f.dataset.v; saveTask(task); } f.t.value = ""; blurBody(); focusSoon(`form[data-form="ox-isec-add-task"][data-v="${f.dataset.v}"] input`); };
  ACT["ox-isec-pick"] = (el, e, c) => { const t = S.tasks[el.dataset.id]; if (!t) return; t.sectionId = el.value || null; saveTask(t); };
  Object.assign(OrgWs._h, { liveInboxSecs, focusSoon });

  addStyle(`
  .ox-secarchived{margin-top:10px}.ox-arch-row{display:flex;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid var(--line)}
  .ox-isec-bar{margin-top:10px}.ox-isec .group-h{gap:6px}
  `);
})();

// Inbox mode, start-up part: the setting; js/projects/inbox-project.js does the rest (CONTRACT.md "Inbox mode")
(() => {
  if (!globalThis.OrgWs) return;
  const IT = k => L("ibx." + k), load = () => lzJS("projects/inbox-project");
  let asked = 0;
  Store.on("change", cs => { if (!asked && cs.ops.some(o => o.coll === "projects") && Store.records("projects").some(p => p && p.inbox === true)) { asked = 1; load().then(() => render(), () => { asked = 0; }); } });
  SETTINGS_SECTIONS.push({ id: "ibx-mode", title: () => IT("title"), html: () => { const v = Engine.liveInbox(Store.all("projects"), wsActive()) ? "project" : "status"; load().catch(() => {}); // ready before a switch made offline
    return `<label class="lbl">${esc(IT("as"))} <select class="ctl" data-act-change="ibx-mode">${["status", "project"].map(k => `<option value="${k}" ${v === k ? "selected" : ""}>${esc(IT(k))}</option>`).join("")}</select></label><p class="muted">${esc(IT("sub"))}</p>`; } });
  ACT["ibx-mode"] = el => load().then(() => TrellisInbox.ask(el.value), () => {});
})();
