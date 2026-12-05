/* Plane-style work-item types, epics and initiatives (docs/benchmarks/FULL-PLANE.md group 7; prefix plt, strings plx.*).
 * Plane is AGPL-3.0: behaviour from its documentation only, no code copied.
 *   Types: per project, project.itemTypes = [{id, name, icon, fields: [project field ids]}] (project settings → Work item
 *     types). Each type shows its own custom properties (the project's AppFlowy-style property machinery, js/projects/database.js:
 *     a type lists which of them its items carry); task.typeId picks it. Type icon on rows and cards, a Type column, group by
 *     type, and the filter field `type`.
 *   Epic: a built-in type (typeId "epic") in every project; its progress rolls up from its sub-items (all levels). The
 *     Epics page lists them with progress.
 *   Initiatives: settings.initiatives = [{id, name, description, status, lead, start, target, projectIds, epicIds}] above
 *     projects and epics, with progress rolled up from their projects' items and their epics' sub-items, and a status.
 * Tests: test/plane-b.smoke.js (PLB-7x). */
"use strict";
const PLT = (() => {
  const H = {};
  /** Progress over a set of items: {total, done, pct} (cancelled items left out). Pure. */
  function rollup(items, groupOf) {
    const work = items.filter(t => !t.deletedAt && groupOf(t) !== "cancelled");
    const done = work.filter(t => groupOf(t) === "completed").length;
    return { total: work.length, done, pct: work.length ? Math.round(done / work.length * 100) : 0 };
  }
  H.rollup = rollup;
  if (!globalThis.document) return H;
  const T = (k, fb, v) => LX("plx." + k, fb, v);
  const P = Plane, V = PLV, AF = AFDB, PU = ProjectUI;
  const ICONS_T = ["✅", "🐞", "📖", "🧩", "🎯", "🛠", "📌", "💡", "⚡"];
  const EPIC = () => ({ id: "epic", name: T("epic", "Epic"), icon: "⚡", builtin: true, fields: null });
  const typesOf = p => (p && Array.isArray(p.itemTypes) ? p.itemTypes : null);
  const typesFor = p => (typesOf(p) ? typesOf(p).concat([EPIC()]) : [EPIC()]);
  /** A task's work-item type (its project's types, or the built-in epic). → type or null */
  const typeById = (t, id = t && t.typeId) => { if (!id) return null; if (id === "epic") return EPIC(); return (typesOf(S.projects[t.projectId]) || []).find(x => x.id === id) || null; };
  const typeOf = t => (typeById(t) ? t.typeId : null);
  const isEpic = t => !!t && t.typeId === "epic";
  V.typeList = () => { const out = [EPIC()]; Object.values(S.projects).forEach(p => (typesOf(p) || []).forEach(x => out.push({ id: x.id, name: x.name }))); return out; };
  V.typeOf = typeOf;
  Object.assign(H, { typesFor, typeById, isEpic });

  /* ---------------------------------------------------------------- properties per type (js/projects/database.js drawer, grid) */
  AF.fieldVisible = (t, f) => { const ty = typeById(t); return !ty || !Array.isArray(ty.fields) || ty.fields.includes(f.id); };

  /* ---------------------------------------------------------------- project settings: Work item types */
  P.psSections = P.psSections || [];
  P.psSections.push(p => {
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
  });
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

  /* ---------------------------------------------------------------- the item: type picker, epic progress */
  function epicChildren(t) { return Engine.subtreeIds(t.id, S.tasks).filter(id => id !== t.id).map(id => S.tasks[id]).filter(x => x && !x.deletedAt); }
  const epicProgress = t => rollup(epicChildren(t), planeGroupOf);
  H.epicProgress = epicProgress; H.epicChildren = epicChildren;
  /** A progress bar (done of total) for an epic or initiative. */
  const bar = pr => `<span class="pj-prog plt-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${pr.total}" aria-valuenow="${pr.done}" aria-label="${esc(T("progressOf", "{done} of {total} done", pr))}"><i style="width:${pr.pct}%"></i></span>`;
  DRAWER_SECTIONS.push(t => {
    if (t.deletedAt || !t.projectId) return "";
    const p = S.projects[t.projectId]; const list = typesFor(p); const cur = typeById(t);
    let h = `<div class="plt-dr"><label class="lbl">${esc(T("type", "Type"))} <select id="plt-d-type" class="ctl sm" data-act-change="plt-type" data-id="${esc(t.id)}"><option value="">${esc(T("noType", "No type"))}</option>${list.map(x => `<option value="${esc(x.id)}" ${t.typeId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>`;
    if (isEpic(t)) { const pr = epicProgress(t); h += `<div class="plt-epic"><div class="section-t">${esc(T("epicProgress", "Epic progress"))}</div>${bar(pr)}<span class="muted">${esc(T("progressOf", "{done} of {total} done", pr))}</span></div>`; }
    return h + (cur && cur.builtin === undefined ? "" : "") + `</div>`;
  });
  ACT["plt-type"] = el => { const t = S.tasks[el.dataset.id]; if (t) { updateTask(t.id, { typeId: el.value || null }); renderDrawer(); } };
  ROW_META.push(t => { const ty = typeById(t); if (!ty) return ""; const pr = isEpic(t) ? epicProgress(t) : null; return `<span class="plt-chip" title="${esc(ty.name)}">${ty.icon} ${esc(ty.name)}${pr && pr.total ? ` · ${pr.done}/${pr.total}` : ""}</span>`; });
  PU.TCOLS["pl:type"] = { label: "Type", lx: () => T("type", "Type"), val: t => { const ty = typeById(t); return ty ? ty.name.toLowerCase() : null; }, html: t => { const ty = typeById(t); return ty ? `<span class="plt-chip">${ty.icon} ${esc(ty.name)}</span>` : ""; } };
  AF.BI["pl:type"] = { kind: "text", get: t => (typeById(t) || {}).name || "", inline: "choice", choices: t => [["", T("noType", "No type")]].concat(typesFor(S.projects[t.projectId]).map(x => [x.id, `${x.icon} ${x.name}`])), value: t => t.typeId || "", set: (t, v) => updateTask(t.id, { typeId: v || null }) };
  AF.EXTRA_COLS.push("pl:type");
  AF.GROUPERS["pl:type"] = {
    label: () => T("type", "Type"),
    groups: (R, tasks) => { const m = new Map(); (R.kind === "project" ? typesFor(R.o) : V.typeList()).forEach(x => { if (!m.has(x.id)) m.set(x.id, { id: x.id, label: `${x.icon || ""} ${x.name}`.trim() }); }); tasks.forEach(t => { const ty = typeById(t); if (ty && !m.has(ty.id)) m.set(ty.id, { id: ty.id, label: `${ty.icon} ${ty.name}` }); }); return [{ id: "", label: T("noType", "No type") }].concat([...m.values()]); },
    of: t => [typeOf(t) || ""],
    apply: (t, from, to) => { if (to && to !== "epic" && !(typesOf(S.projects[t.projectId]) || []).some(x => x.id === to)) { toast(T("noSuchType", "That type isn't in this item's project.")); return false; } updateTask(t.id, { typeId: to || null }); return true; },
  };

  /* ---------------------------------------------------------------- Epics page */
  NAV_EXTRA.push({ group: "gtd", route: "epics", get label() { return T("epics", "Epics"); }, icon: "module", count: () => all().filter(t => isEpic(t) && isOpen(t)).length || "" });
  ROUTES.push(r => (r === "epics" ? { kind: "plt-epics", title: T("epics", "Epics"), sub: T("epicsSub", "Large work items that group sub-items across cycles. Progress comes from their sub-items."), noQuickAdd: true } : null));
  /** An epic as a row with its project and progress. */
  const epicRow = t => { const pr = epicProgress(t); const p = S.projects[t.projectId]; return `<div class="row plt-erow" data-act="open" data-id="${esc(t.id)}"><div class="row-main"><div class="row-title">⚡ ${esc(t.title || T("untitled", "Untitled"))}</div><div class="row-meta">${p ? `<span>${esc(p.name)}</span>` : ""}${V.stateIcon ? `<span>${planeStateOf(t) ? V.stateIcon(planeStateOf(t).group, planeStateOf(t).color) + esc(planeStateOf(t).name) : ""}</span>` : ""}<span>${esc(T("progressOf", "{done} of {total} done", pr))}</span></div></div><div class="plt-ebar">${bar(pr)}</div></div>`; };
  BODY["plt-epics"] = () => {
    const eps = all().filter(isEpic); const open = eps.filter(isOpen), done = eps.filter(t => !isOpen(t));
    if (!eps.length) return emptyHTML("module", T("noEpics", "No epics yet"), T("noEpicsSub", "Set an item's type to Epic in its details, then add sub-items to it."));
    return `<div class="list">${open.map(epicRow).join("")}</div>` + doneToggle("plt-epics", done);
  };

  /* ---------------------------------------------------------------- Initiatives */
  const inits = () => S.settings.initiatives || [];
  const INIT_STATUS = [["planned", () => T("is.planned", "Planned"), "#3f76ff"], ["active", () => T("is.active", "Active"), "#f59e0b"], ["paused", () => T("is.paused", "Paused"), "#737373"], ["completed", () => T("is.completed", "Completed"), "#16a34a"], ["cancelled", () => T("is.cancelled", "Cancelled"), "#dc2626"]];
  const statusInfo = k => { const s = INIT_STATUS.find(x => x[0] === k) || INIT_STATUS[0]; return { key: s[0], label: s[1](), color: s[2] }; };
  /** The work items of an initiative: its projects' items and its epics' children, once each. */
  function initItems(ini) {
    const ids = new Set(); const out = [];
    (ini.projectIds || []).forEach(pid => all().forEach(t => { if (t.projectId === pid && t.status !== "reference" && !ids.has(t.id)) { ids.add(t.id); out.push(t); } }));
    (ini.epicIds || []).forEach(eid => { const e = S.tasks[eid]; if (e) epicChildren(e).forEach(t => { if (!ids.has(t.id)) { ids.add(t.id); out.push(t); } }); });
    return out;
  }
  const initProgress = ini => rollup(initItems(ini), planeGroupOf);
  H.initProgress = initProgress;
  NAV_EXTRA.push({ group: "gtd", route: "initiatives", get label() { return T("initiatives", "Initiatives"); }, icon: "flag" });
  ROUTES.push(r => {
    if (r === "initiatives") return { kind: "plt-inits", title: T("initiatives", "Initiatives"), sub: T("initsSub", "Goals above projects and epics, with progress rolled up from them."), noQuickAdd: true, actions: `<button class="btn primary" data-act="plt-init-new">${ic("plus")}${esc(T("newInit", "New initiative"))}</button>` };
    if (r.startsWith("initiative-")) { const ini = inits().find(x => x.id === r.slice(11)); if (!ini) return null; return { kind: "plt-init", iid: ini.id, title: ini.name, sub: statusInfo(ini.status).label, headKey: ini.name + "|" + ini.status, noQuickAdd: true, actions: `<button class="btn" data-act="plt-init-edit" data-v="${esc(ini.id)}">${ic("edit")}${esc(T("edit", "Edit"))}</button>` }; }
    return null;
  });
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
    h += `<div class="group"><div class="group-h">${esc(T("epics", "Epics"))}<span class="n">${(ini.epicIds || []).length}</span></div><div class="list">${(ini.epicIds || []).map(id => S.tasks[id]).filter(Boolean).map(epicRow).join("")}</div></div>`;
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
    "plt-init-status": el => { const ini = inits().find(x => x.id === el.dataset.v); if (ini) { ini.status = el.value; saveSettings(); headKey = null; render(); } },
    "form:plt-init": f => {
      const id = f.dataset.v; const o = { name: f.name.value.trim(), description: f.description.value.trim(), status: f.status.value, lead: f.lead.value.trim() || null, start: f.start.value || null, target: f.target.value || null,
        projectIds: [...f.querySelectorAll('[name="pj"]:checked')].map(x => x.value), epicIds: [...f.querySelectorAll('[name="ep"]:checked')].map(x => x.value) };
      if (!o.name) return;
      const old = inits().find(x => x.id === id);
      if (old) Object.assign(old, o); else { o.id = newId(); o.createdAt = Date.now(); S.settings.initiatives = inits().concat([o]); }
      saveSettings(); closeModal(); headKey = null; go("initiative-" + (old ? old.id : o.id));
    },
  });

  addStyle(`
  .plt-type{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:4px 0;border-bottom:1px solid var(--line)}
  .plt-type input.ctl{width:150px}
  .plt-icon{width:auto}
  .plt-fields{display:flex;flex-wrap:wrap;gap:4px;flex:1}.plt-req{margin-left:8px}.plt-reql{font-size:11px;color:var(--muted)}
  .plt-chip{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
  .plt-dr{display:flex;flex-direction:column;gap:8px}
  .plt-prog{display:inline-block;width:120px}
  .plt-ebar{width:140px;flex:0 0 auto}
  .plt-erow{display:flex;gap:10px;align-items:center}
  .plt-pick{display:flex;flex-wrap:wrap;gap:6px;border:1px solid var(--line);border-radius:8px;padding:8px}
  `);
  return H;
})();
try { module.exports = PLT; } catch (e) { /* browser */ }
