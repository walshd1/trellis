/* Fixture for app/test/html-tag.smoke.js (HT-18): js/plane/types-pages.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals), run in the same page after the current file to require the same markup.
 * Never loaded by the app. The original header follows. */
/* Plane-style work-item types, the part loaded on first use (prefix plt, strings plx.*; split out of js/plane/types.js for the
 * start-up weight): the Work item types section of project settings with its actions, the Epics page, and the Initiatives and
 * initiative pages with the initiative dialog.
 * Loads lazily (lazy, loaded by js/plane/plane.js Lazy.group("planepages"), after js/plane/plane-pages.js), not at start-up.
 * js/plane/types.js keeps the type model, the drawer's type picker, row chips, columns, grouping, routes and sidebar entries, the
 * project-settings slot (P.psSections, drawn through PLT._ps) and stubs every BODY (Lazy.body) and ACT (Lazy.act) defined here;
 * shared helpers come from PLT._h. Tests: test/plane-b.smoke.js (PLB-7x). */
"use strict";
(() => {
  const H = PLT, P = Plane;
  const { T, V, rollup, ICONS_T, INIT_STATUS, typesOf, epicProgress, bar, isEpic, inits, statusInfo, initProgress } = H._h;
  H._ps = p => {
    const list = typesOf(p); const fs = Array.isArray(p.fields) ? p.fields : [];
    let h = `<section class="plt-ps"><h3>${esc(T("itemTypes", "Work item types"))}</h3><label class="switch"><input type="checkbox" data-act-change="plt-on" data-pid="${esc(p.id)}" ${list ? "checked" : ""}><span>${esc(T("useTypes", "Use work item types"))}<span class="sub">${esc(T("useTypesSub", "Each type (Bug, Story…) has an icon and its own set of the project's properties. Epic is always available."))}</span></span></label>`;
    if (!list) return h + `</section>`;
    h += list.map(ty => `<div class="plt-type" data-plt="${esc(ty.id)}"><select class="ctl sm plt-icon" data-act-change="plt-icon" data-pid="${esc(p.id)}" data-v="${esc(ty.id)}" aria-label="${esc(T("typeIcon", "Icon"))}">${ICONS_T.map(i => `<option ${ty.icon === i ? "selected" : ""}>${i}</option>`).join("")}</select>
      <input class="ctl sm" value="${esc(ty.name)}" maxlength="40" data-act-change="plt-name" data-pid="${esc(p.id)}" data-v="${esc(ty.id)}" aria-label="${esc(T("typeName", "Type name"))}">
      <span class="plt-fields">${fs.length ? fs.map(f => `<label class="chip"><input type="checkbox" data-act-change="plt-field" data-pid="${esc(p.id)}" data-v="${esc(ty.id)}" data-f="${esc(f.id)}" ${!Array.isArray(ty.fields) || ty.fields.includes(f.id) ? "checked" : ""}> ${esc(f.name)}<input type="checkbox" class="plt-req" data-act-change="plt-req" data-pid="${esc(p.id)}" data-v="${esc(ty.id)}" data-f="${esc(f.id)}" ${(ty.required || []).includes(f.id) ? "checked" : ""} aria-label="${esc(T("reqA", "{name} is required", { name: f.name }))}" title="${esc(T("req", "Required"))}"><span class="plt-reql">${esc(T("req", "Required"))}</span></label>`).join("") : `<span class="muted">${esc(T("noProps", "Add properties to the project to give types their own fields."))}</span>`}</span>
      <button class="btn sm" data-act="plt-del" data-pid="${esc(p.id)}" data-v="${esc(ty.id)}" aria-label="${esc(T("delType", "Delete type {name}", { name: ty.name }))}">${ic("trash")}</button></div>`).join("");
    h += `<div class="plt-type"><span class="plt-icon">⚡</span><b>${esc(T("epic", "Epic"))}</b><span class="muted">${esc(T("epicSub", "Built in: progress rolls up from its sub-items."))}</span></div>`;
    h += `<form class="hstack" data-form="plt-add"><input type="hidden" name="pid" value="${esc(p.id)}"><input class="ctl sm" name="name" maxlength="40" placeholder="${esc(T("addType", "+ Add a type (e.g. Bug)"))}" aria-label="${esc(T("addTypeA", "New work item type"))}"></form></section>`;
    return h;
  };
  const psProj = el => S.projects[el.dataset.pid || (el.form && el.form.pid.value)];
  const refreshPs = () => { if (document.querySelector("#modalWrap .pl-ps-modal")) P.psRefresh(); renderBody(); };
  const tyOf = el => { const p = psProj(el); return p && (typesOf(p) || []).find(x => x.id === el.dataset.v); };
  Object.assign(ACT, {
    "plt-on": el => { const p = psProj(el); if (!p) return; p.itemTypes = el.checked ? (typesOf(p) || [{ id: newId(), name: T("task", "Task"), icon: "✅", fields: null }]) : null; saveProject(p); refreshPs(); },
    "plt-name": el => { const p = psProj(el), ty = tyOf(el); const v = el.value.trim(); if (ty && v) { ty.name = v.slice(0, 40); saveProject(p); refreshPs(); } },
    "plt-icon": el => { const p = psProj(el), ty = tyOf(el); if (ty) { ty.icon = el.value; saveProject(p); refreshPs(); } },
    "plt-req": el => { const p = psProj(el), ty = tyOf(el); if (!ty) return; const set = new Set(ty.required || []); if (el.checked) set.add(el.dataset.f); else set.delete(el.dataset.f); ty.required = [...set]; if (!ty.required.length) delete ty.required; saveProject(p); refreshPs(); },
    "plt-field": el => { const p = psProj(el), ty = tyOf(el); if (!ty) return; const all = (p.fields || []).map(f => f.id); const cur = Array.isArray(ty.fields) ? ty.fields.slice() : all.slice(); const f = el.dataset.f; ty.fields = el.checked ? [...new Set(cur.concat(f))] : cur.filter(x => x !== f); saveProject(p); refreshPs(); },
    "plt-del": el => { const p = psProj(el); const id = el.dataset.v; p.itemTypes = (typesOf(p) || []).filter(x => x.id !== id); saveProject(p); all().filter(t => t.projectId === p.id && t.typeId === id).forEach(t => updateTask(t.id, { typeId: null })); refreshPs(); },
    "form:plt-add": f => { const p = S.projects[f.pid.value]; const n = f.name.value.trim(); if (!p || !n) return; p.itemTypes = (typesOf(p) || []).concat([{ id: newId(), name: n.slice(0, 40), icon: ICONS_T[(typesOf(p) || []).length % ICONS_T.length], fields: null }]); saveProject(p); refreshPs(); },
  });

  /** An epic as a row with its project and progress. */
  const epicRow = t => { const pr = epicProgress(t); const p = S.projects[t.projectId]; return `<div class="row plt-erow" data-act="open" data-id="${esc(t.id)}"><div class="row-main"><div class="row-title">⚡ ${esc(t.title || T("untitled", "Untitled"))}</div><div class="row-meta">${p ? `<span>${esc(p.name)}</span>` : ""}${V.stateIcon ? `<span>${planeStateOf(t) ? V.stateIcon(planeStateOf(t).group, planeStateOf(t).color) + esc(planeStateOf(t).name) : ""}</span>` : ""}<span>${esc(T("progressOf", "{done} of {total} done", pr))}</span></div></div><div class="plt-ebar">${bar(pr)}</div></div>`; };
  BODY["plt-epics"] = () => {
    const eps = all().filter(isEpic); const open = eps.filter(isOpen), done = eps.filter(t => !isOpen(t));
    if (!eps.length) return emptyHTML("module", T("noEpics", "No epics yet"), T("noEpicsSub", "Set an item's type to Epic in its details, then add sub-items to it."));
    return flatList(0, open, epicRow) + doneToggle("plt-epics", done);
  };

  /** An initiative's status chip. */
  const chipS = ini => { const s = statusInfo(ini.status); return `<span class="chip plt-ist" style="--ic:${s.color}"><i class="pl-dot" style="background:${s.color}"></i>${esc(s.label)}</span>`; };
  BODY["plt-inits"] = () => {
    if (!inits().length) return emptyHTML("flag", T("noInits", "No initiatives yet"), T("noInitsSub", "Create one to track a goal across several projects and epics."));
    return `<div class="pl-cards">${inits().map(ini => { const pr = initProgress(ini); return `<div class="card pl-card plt-icard" data-act="nav" data-route="initiative-${esc(ini.id)}" role="link" tabindex="0"><div class="pl-card-h"><b>${esc(ini.name)}</b>${chipS(ini)}</div><div class="pl-small muted">${esc(T("linked", "{projects} projects · {epics} epics", { projects: (ini.projectIds || []).length, epics: (ini.epicIds || []).length }))}${ini.lead ? " · " + esc(ini.lead) : ""}</div>${bar(pr)}<div class="pl-small">${esc(T("progressOf", "{done} of {total} done", pr))}</div></div>`; }).join("")}</div>`;
  };
  BODY["plt-init"] = m => {
    const ini = inits().find(x => x.id === m.iid); if (!ini) return ""; const pr = initProgress(ini);
    let h = `<div class="hstack pl-wrap"><label class="lbl">${esc(T("status", "Status"))} <select class="ctl sm" data-act-change="plt-init-status" data-v="${esc(ini.id)}">${INIT_STATUS.map(([k, l]) => `<option value="${k}" ${ini.status === k ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label>${ini.start || ini.target ? `<span class="chip">${esc([ini.start, ini.target].filter(Boolean).map(fmtDate).join(" – "))}</span>` : ""}${ini.lead ? `<span class="chip">${esc(T("lead", "Lead"))}: ${esc(ini.lead)}</span>` : ""}</div>`;
    if (ini.description) h += `<p class="pl-desc">${esc(ini.description)}</p>`;
    h += `<div class="card pl-sec"><div class="section-t">${esc(T("progress", "Progress"))}</div>${bar(pr)}<div>${esc(T("progressOf", "{done} of {total} done", pr))}</div></div>`;
    h += `<div class="group"><div class="group-h">${esc(T("projects", "Projects"))}<span class="n">${(ini.projectIds || []).length}</span></div><div class="list">${(ini.projectIds || []).map(pid => S.projects[pid]).filter(Boolean).map(p => { const r2 = rollup(all().filter(t => t.projectId === p.id && t.status !== "reference"), planeGroupOf); return `<div class="row" data-act="nav" data-route="project-${esc(p.id)}"><div class="row-main"><div class="row-title">${esc(p.name)}</div><div class="row-meta"><span>${esc(T("progressOf", "{done} of {total} done", r2))}</span></div></div><div class="plt-ebar">${bar(r2)}</div></div>`; }).join("")}</div></div>`;
    h += `<div class="group"><div class="group-h">${esc(T("epics", "Epics"))}<span class="n">${(ini.epicIds || []).length}</span></div>${flatList(esc(T("epics", "Epics")), (ini.epicIds || []).map(id => S.tasks[id]).filter(Boolean), epicRow)}</div>`;
    return h;
  };
  /** The new / edit initiative dialog: name, status, projects and epics. */
  function initModal(ini) {
    const eps = all().filter(isEpic);
    openModal(`<h2>${esc(ini ? T("editInit", "Edit initiative") : T("newInit", "New initiative"))}</h2><form class="stack" data-form="plt-init" data-v="${esc(ini ? ini.id : "")}">
      <label>${esc(T("name", "Name"))}<input class="ctl" name="name" required maxlength="120" value="${esc(ini ? ini.name : "")}"></label>
      <label>${esc(T("description", "Description"))}<textarea class="ctl" name="description" rows="2">${esc(ini ? ini.description || "" : "")}</textarea></label>
      <div class="pl-2col"><label>${esc(T("status", "Status"))}<select class="ctl" name="status">${INIT_STATUS.map(([k, l]) => `<option value="${k}" ${(ini ? ini.status : "planned") === k ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label><label>${esc(T("lead", "Lead"))}<input class="ctl" name="lead" value="${esc(ini ? ini.lead || "" : "")}"></label></div>
      <div class="pl-2col"><label>${esc(T("startDate", "Start date"))}<input type="date" class="ctl" name="start" value="${esc(ini ? ini.start || "" : "")}"></label><label>${esc(T("targetDate", "Target date"))}<input type="date" class="ctl" name="target" value="${esc(ini ? ini.target || "" : "")}"></label></div>
      <fieldset class="plt-pick"><legend>${esc(T("projects", "Projects"))}</legend>${activeProjects().map(p => `<label class="chip"><input type="checkbox" name="pj" value="${esc(p.id)}" ${ini && (ini.projectIds || []).includes(p.id) ? "checked" : ""}> ${esc(p.name)}</label>`).join("")}</fieldset>
      <fieldset class="plt-pick"><legend>${esc(T("epics", "Epics"))}</legend>${eps.length ? eps.map(e => `<label class="chip"><input type="checkbox" name="ep" value="${esc(e.id)}" ${ini && (ini.epicIds || []).includes(e.id) ? "checked" : ""}> ⚡ ${esc(e.title)}</label>`).join("") : `<span class="muted">${esc(T("noEpics", "No epics yet"))}</span>`}</fieldset>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(T("cancel", "Cancel"))}</button><button class="btn primary">${esc(ini ? T("save", "Save") : T("create", "Create"))}</button></div></form>`);
  }
  Object.assign(ACT, {
    "plt-init-new": () => initModal(null),
    "plt-init-edit": (el, e, c) => initModal(inits().find(x => x.id === c.v)),
    "plt-init-status": el => { const ini = inits().find(x => x.id === el.dataset.v); if (ini) { ini.status = el.value; saveSettings(); invalidateHeader(); render(); } },
    "form:plt-init": f => {
      const id = f.dataset.v; const o = { name: f.name.value.trim(), description: f.description.value.trim(), status: f.status.value, lead: f.lead.value.trim() || null, start: f.start.value || null, target: f.target.value || null,
        projectIds: [...f.querySelectorAll('[name="pj"]:checked')].map(x => x.value), epicIds: [...f.querySelectorAll('[name="ep"]:checked')].map(x => x.value) };
      if (!o.name) return;
      const old = inits().find(x => x.id === id);
      if (old) Object.assign(old, o); else { o.id = newId(); o.createdAt = Date.now(); S.settings.initiatives = inits().concat([o]); }
      saveSettings(); closeModal(); invalidateHeader(); go("initiative-" + (old ? old.id : o.id));
    },
  });
})();
