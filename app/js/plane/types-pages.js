/* Plane-style work-item types, the part loaded on first use (prefix plt, strings plx.*; split out of js/plane/types.js for the
 * start-up weight): the Work item types section of project settings with its actions, the Epics page, and the Initiatives and
 * initiative pages with the initiative dialog.
 * Loads lazily (lazy, loaded by js/plane/plane.js Lazy.group("planepages"), after js/plane/plane-pages.js), not at start-up.
 * js/plane/types.js keeps the type model, the drawer's type picker, row chips, columns, grouping, routes and sidebar entries, the
 * project-settings slot (P.psSections, drawn through PLT._ps) and stubs every BODY (Lazy.body) and ACT (Lazy.act) defined here;
 * shared helpers come from PLT._h. Markup is built with the html tag (js/core/html-tag.js).
 * Tests: test/plane-b.smoke.js (PLB-7x), test/html-tag.smoke.js (HT-18: the same markup as before the html tag). */
"use strict";
(() => {
  const H = PLT, P = Plane;
  const { T, V, rollup, ICONS_T, INIT_STATUS, typesOf, epicProgress, bar, isEpic, inits, statusInfo, initProgress } = H._h;
  const { html, raw } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  H._ps = p => {
    const list = typesOf(p); const fs = Array.isArray(p.fields) ? p.fields : [];
    const head = html`<section class="plt-ps"><h3>${T("itemTypes", "Work item types")}</h3><label class="switch"><input type="checkbox" data-act-change="plt-on" data-pid="${p.id}" ${list ? "checked" : ""}><span>${T("useTypes", "Use work item types")}<span class="sub">${T("useTypesSub", "Each type (Bug, Story…) has an icon and its own set of the project's properties. Epic is always available.")}</span></span></label>`;
    if (!list) return String(html`${head}</section>`);
    return String(html`${head}${list.map(ty => html`<div class="plt-type" data-plt="${ty.id}"><select class="ctl sm plt-icon" data-act-change="plt-icon" data-pid="${p.id}" data-v="${ty.id}" aria-label="${T("typeIcon", "Icon")}">${ICONS_T.map(i => html`<option ${ty.icon === i ? "selected" : ""}>${raw(i)}</option>`)}</select>
      <input class="ctl sm" value="${ty.name}" maxlength="40" data-act-change="plt-name" data-pid="${p.id}" data-v="${ty.id}" aria-label="${T("typeName", "Type name")}">
      <span class="plt-fields">${fs.length ? fs.map(f => html`<label class="chip"><input type="checkbox" data-act-change="plt-field" data-pid="${p.id}" data-v="${ty.id}" data-f="${f.id}" ${!Array.isArray(ty.fields) || ty.fields.includes(f.id) ? "checked" : ""}> ${f.name}<input type="checkbox" class="plt-req" data-act-change="plt-req" data-pid="${p.id}" data-v="${ty.id}" data-f="${f.id}" ${(ty.required || []).includes(f.id) ? "checked" : ""} aria-label="${T("reqA", "{name} is required", { name: f.name })}" title="${T("req", "Required")}"><span class="plt-reql">${T("req", "Required")}</span></label>`) : html`<span class="muted">${T("noProps", "Add properties to the project to give types their own fields.")}</span>`}</span>
      <button class="btn sm" data-act="plt-del" data-pid="${p.id}" data-v="${ty.id}" aria-label="${T("delType", "Delete type {name}", { name: ty.name })}">${raw(ic("trash"))}</button></div>`)}<div class="plt-type"><span class="plt-icon">⚡</span><b>${T("epic", "Epic")}</b><span class="muted">${T("epicSub", "Built in: progress rolls up from its sub-items.")}</span></div><form class="hstack" data-form="plt-add"><input type="hidden" name="pid" value="${p.id}"><input class="ctl sm" name="name" maxlength="40" placeholder="${T("addType", "+ Add a type (e.g. Bug)")}" aria-label="${T("addTypeA", "New work item type")}"></form></section>`);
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
  const epicRow = t => { const pr = epicProgress(t); const p = S.projects[t.projectId]; const st = planeStateOf(t); return String(html`<div class="row plt-erow" data-act="open" data-id="${t.id}"><div class="row-main"><div class="row-title">⚡ ${t.title || T("untitled", "Untitled")}</div><div class="row-meta">${p ? html`<span>${p.name}</span>` : ""}${V.stateIcon ? html`<span>${st ? html`${raw(V.stateIcon(st.group, st.color))}${st.name}` : ""}</span>` : ""}<span>${T("progressOf", "{done} of {total} done", pr)}</span></div></div><div class="plt-ebar">${raw(bar(pr))}</div></div>`); };
  BODY["plt-epics"] = () => {
    const eps = all().filter(isEpic); const open = eps.filter(isOpen), done = eps.filter(t => !isOpen(t));
    if (!eps.length) return emptyHTML("module", T("noEpics", "No epics yet"), T("noEpicsSub", "Set an item's type to Epic in its details, then add sub-items to it."));
    return flatList(0, open, epicRow) + doneToggle("plt-epics", done);
  };

  /** An initiative's status chip. */
  const chipS = ini => { const s = statusInfo(ini.status); return html`<span class="chip plt-ist" style="--ic:${s.color}"><i class="pl-dot" style="background:${s.color}"></i>${s.label}</span>`; };
  BODY["plt-inits"] = () => {
    if (!inits().length) return emptyHTML("flag", T("noInits", "No initiatives yet"), T("noInitsSub", "Create one to track a goal across several projects and epics."));
    return String(html`<div class="pl-cards">${inits().map(ini => { const pr = initProgress(ini); return html`<div class="card pl-card plt-icard" data-act="nav" data-route="initiative-${ini.id}" role="link" tabindex="0"><div class="pl-card-h"><b>${ini.name}</b>${chipS(ini)}</div><div class="pl-small muted">${T("linked", "{projects} projects · {epics} epics", { projects: (ini.projectIds || []).length, epics: (ini.epicIds || []).length })}${ini.lead ? html` · ${ini.lead}` : ""}</div>${raw(bar(pr))}<div class="pl-small">${T("progressOf", "{done} of {total} done", pr)}</div></div>`; })}</div>`);
  };
  BODY["plt-init"] = m => {
    const ini = inits().find(x => x.id === m.iid); if (!ini) return ""; const pr = initProgress(ini);
    const projRow = p => { const r2 = rollup(all().filter(t => t.projectId === p.id && t.status !== "reference"), planeGroupOf); return html`<div class="row" data-act="nav" data-route="project-${p.id}"><div class="row-main"><div class="row-title">${p.name}</div><div class="row-meta"><span>${T("progressOf", "{done} of {total} done", r2)}</span></div></div><div class="plt-ebar">${raw(bar(r2))}</div></div>`; };
    return String(html`<div class="hstack pl-wrap"><label class="lbl">${T("status", "Status")} <select class="ctl sm" data-act-change="plt-init-status" data-v="${ini.id}">${INIT_STATUS.map(([k, l]) => html`<option value="${k}" ${ini.status === k ? "selected" : ""}>${l()}</option>`)}</select></label>${ini.start || ini.target ? html`<span class="chip">${[ini.start, ini.target].filter(Boolean).map(fmtDate).join(" – ")}</span>` : ""}${ini.lead ? html`<span class="chip">${T("lead", "Lead")}: ${ini.lead}</span>` : ""}</div>${ini.description ? html`<p class="pl-desc">${ini.description}</p>` : ""}<div class="card pl-sec"><div class="section-t">${T("progress", "Progress")}</div>${raw(bar(pr))}<div>${T("progressOf", "{done} of {total} done", pr)}</div></div><div class="group"><div class="group-h">${T("projects", "Projects")}<span class="n">${(ini.projectIds || []).length}</span></div><div class="list">${(ini.projectIds || []).map(pid => S.projects[pid]).filter(Boolean).map(projRow)}</div></div><div class="group"><div class="group-h">${T("epics", "Epics")}<span class="n">${(ini.epicIds || []).length}</span></div>${raw(flatList(esc(T("epics", "Epics")), (ini.epicIds || []).map(id => S.tasks[id]).filter(Boolean), epicRow))}</div>`);
  };
  /** The new / edit initiative dialog: name, status, projects and epics. */
  function initModal(ini) {
    const eps = all().filter(isEpic);
    openModal(String(html`<h2>${ini ? T("editInit", "Edit initiative") : T("newInit", "New initiative")}</h2><form class="stack" data-form="plt-init" data-v="${ini ? ini.id : ""}">
      <label>${T("name", "Name")}<input class="ctl" name="name" required maxlength="120" value="${ini ? ini.name : ""}"></label>
      <label>${T("description", "Description")}<textarea class="ctl" name="description" rows="2">${ini ? ini.description || "" : ""}</textarea></label>
      <div class="pl-2col"><label>${T("status", "Status")}<select class="ctl" name="status">${INIT_STATUS.map(([k, l]) => html`<option value="${k}" ${(ini ? ini.status : "planned") === k ? "selected" : ""}>${l()}</option>`)}</select></label><label>${T("lead", "Lead")}<input class="ctl" name="lead" value="${ini ? ini.lead || "" : ""}"></label></div>
      <div class="pl-2col"><label>${T("startDate", "Start date")}<input type="date" class="ctl" name="start" value="${ini ? ini.start || "" : ""}"></label><label>${T("targetDate", "Target date")}<input type="date" class="ctl" name="target" value="${ini ? ini.target || "" : ""}"></label></div>
      <fieldset class="plt-pick"><legend>${T("projects", "Projects")}</legend>${activeProjects().map(p => html`<label class="chip"><input type="checkbox" name="pj" value="${p.id}" ${ini && (ini.projectIds || []).includes(p.id) ? "checked" : ""}> ${p.name}</label>`)}</fieldset>
      <fieldset class="plt-pick"><legend>${T("epics", "Epics")}</legend>${eps.length ? eps.map(e => html`<label class="chip"><input type="checkbox" name="ep" value="${e.id}" ${ini && (ini.epicIds || []).includes(e.id) ? "checked" : ""}> ⚡ ${e.title}</label>`) : html`<span class="muted">${T("noEpics", "No epics yet")}</span>`}</fieldset>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${T("cancel", "Cancel")}</button><button class="btn primary">${ini ? T("save", "Save") : T("create", "Create")}</button></div></form>`));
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
// The styles of this file's markup, loaded with it (start-up CSS in js/plane/types.js until 2026-12).
addStyle(`
  .plt-fields{display:flex;flex-wrap:wrap;gap:4px;flex:1}
  .plt-reql{font-size:11px;color:var(--muted)}
  .plt-ebar{width:140px;flex:0 0 auto}
  .plt-erow{display:flex;gap:10px;align-items:center}
  .plt-pick{display:flex;flex-wrap:wrap;gap:6px;border:1px solid var(--line);border-radius:8px;padding:8px}
`);
