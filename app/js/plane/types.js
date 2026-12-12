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
  const T = LXP("plx.");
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
  // drawn by js/plane/types-pages.js (Lazy group "planepages", like the project settings that show it); the slot keeps its order
  P.psSections.push(p => (H._ps ? H._ps(p) : ""));
  Lazy.act("planepages", "plt-on", "plt-name", "plt-icon", "plt-req", "plt-field", "plt-del", "form:plt-add", "plt-init-new", "plt-init-edit", "plt-init-status", "form:plt-init");
  ["plt-epics", "plt-inits", "plt-init"].forEach(k => Lazy.body("planepages", k));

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
  H._h = { T, V, rollup, ICONS_T, INIT_STATUS, typesOf, epicProgress, bar, isEpic, inits, statusInfo, initProgress }; // js/plane/types-pages.js
  return H;
})();
try { module.exports = PLT; } catch (e) { /* browser */ }
