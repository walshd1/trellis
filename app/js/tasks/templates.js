/* Trellis templates (Todoist / TickTick / Things / OmniFocus): save a task (checklist, subtasks, tags, contexts, estimate,
   notes, recurrence) or a whole project (sections, tasks, subtasks, dates) as a template, then create copies from the
   Templates page, the quick-add token /template:Name, the capture sheet or the New project dialog.
   Storage: S.settings.templates (synced with the rest of the settings):
     { id, name, kind: "task"|"project", createdAt, updatedAt, ref: {first, lastDue}, project?: {...}, tasks: [{key, parent, section, f}] }
   Dates are stored as they were when saved. Applying shifts every date by the same number of days so that the template's
   first date (anchor "start") or its last due date (anchor "due") lands on the chosen day: relative offsets are preserved.
   Template.pure is unit-testable in Node.
   Loads at start-up (an index.html script), main global Template.
   ACT handlers: tpl-save-task, tpl-save-project, form:tpl-save, form:tpl-apply, tpl-apply, tpl-rename,
     form:tpl-rename, tpl-del, tpl-pick. Registers: ROUTES, NAV_EXTRA, DRAWER_SECTIONS, Hooks: capture:opened, Layers:
     act:new-project, body:templates, act:tpl-pick, Layer points: body:templates, act:tpl-pick. Settings written:
     templates (not in SYNC_KEYS). Strings: common.*, lzf.*, tpl.*, w7u.*. Routes: templates, project-<id>.
   Tests: bench-features.smoke.js, globals.smoke.js, parse.test.js, sp-vik.smoke.js, todo-tt.smoke.js,
     wave11-notes.smoke.js. */
"use strict";
const Template = (() => {
  const DATE_FIELDS = ["due", "start", "planned", "end"];
  const KEEP = ["title", "notes", "tags", "contexts", "estimate", "priority", "energy", "recurrence", "taskMode", "links", "assignee", "color", "starred", "status", "points", "location", ...DATE_FIELDS];
  const dOf = s => String(s).slice(0, 10);
  /** Day s ("YYYY-MM-DD", time ignored) plus n days. */
  const addD = (s, n) => { const [y, m, d] = dOf(s).split("-").map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const diff = (a, b) => { const p = s => { const [y, m, d] = dOf(s).split("-").map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 864e5); };
  const cp = clone;
  /** Snapshot the fields a template keeps from one task. */
  function snap(t) {
    const f = {};
    KEEP.forEach(k => { if (t[k] != null && t[k] !== "" && !(Array.isArray(t[k]) && !t[k].length)) f[k] = cp(t[k]); });
    if (["done", "archived", "inbox"].includes(f.status)) f.status = "next";
    if ((t.steps || []).length) f.steps = t.steps.map(s => s.text);
    if ((t.reminders || []).length) f.reminders = t.reminders.map(r => { const x = cp(r); delete x.id; return x; });
    if (f.recurrence) { delete f.recurrence.cancelledSeries; if (f.recurrence.ends && f.recurrence.ends.type === "after") f.recurrence.occurrence = 1; }
    return f;
  }
  /** A template's reference dates: the earliest date in its items and the latest due date, for shifting dates when it is used. */
  function refOf(items) {
    const ds = [], dues = [];
    items.forEach(f => { DATE_FIELDS.forEach(k => { if (f[k]) ds.push(dOf(f[k])); }); if (f.due) dues.push(dOf(f.due)); (f.reminders || []).forEach(r => { if (r.type === "abs" && r.at) ds.push(dOf(r.at)); }); });
    ds.sort(); dues.sort();
    return { first: ds[0] || null, lastDue: dues[dues.length - 1] || null };
  }
  /** Build a task template from a root task and a children lookup (id → child tasks). */
  function fromTask(root, childrenOf, name) {
    const tasks = [], seen = new Set();
    const walk = (t, parent) => { if (seen.has(t.id)) return; seen.add(t.id); const key = "k" + tasks.length; tasks.push({ key, parent, section: null, f: snap(t) }); childrenOf(t).forEach(c => walk(c, key)); };
    walk(root, null);
    return { kind: "task", name: name || root.title || "Template", ref: refOf(tasks.map(x => x.f).concat([])), tasks };
  }
  /** Build a project template: project fields, sections, tasks (with subtask nesting inside the project). */
  function fromProject(p, ptasks, childrenOf, name) {
    const sections = (p.sections || []).map((s, i) => ({ key: "s" + i, id: s.id, name: s.title || s.name || "" })); // sections store `title` (older data: `name`)
    const secKey = id => (sections.find(s => s.id === id) || {}).key || null;
    const ids = new Set(ptasks.map(t => t.id)); const isChild = new Set();
    ptasks.forEach(t => childrenOf(t).forEach(c => { if (ids.has(c.id)) isChild.add(c.id); }));
    const tasks = [], seen = new Set();
    const walk = (t, parent) => { if (seen.has(t.id)) return; seen.add(t.id); const key = "k" + tasks.length; tasks.push({ key, parent, section: secKey(t.sectionId), f: snap(t) }); childrenOf(t).filter(c => ids.has(c.id)).forEach(c => walk(c, key)); };
    ptasks.filter(t => !isChild.has(t.id)).forEach(t => walk(t, null));
    ptasks.forEach(t => walk(t, null)); // anything left (cycles)
    const project = { name: p.name, notes: p.notes || "", color: p.color || null, flow: p.flow || "parallel", tags: cp(p.tags || []), start: p.start || null, due: p.due || null, sections: sections.map(({ key, name }) => ({ key, name })) };
    return { kind: "project", name: name || p.name || "Template", ref: refOf(tasks.map(x => x.f).concat([{ start: project.start, due: project.due }])), project, tasks };
  }
  /** Day shift that puts the template's anchor on `anchor` ("YYYY-MM-DD"). */
  function shiftFor(tpl, anchor, kind) {
    if (!anchor) return 0;
    const ref = kind === "due" ? (tpl.ref.lastDue || tpl.ref.first) : (tpl.ref.first || tpl.ref.lastDue);
    return ref ? diff(ref, anchor) : 0;
  }
  const shiftVal = (v, n) => (v ? addD(v, n) + String(v).slice(10) : v);
  /** Plain field objects for each task of a template, dates shifted. Returns [{key, parent, section, f}]. */
  function plan(tpl, { anchor = null, kind = "start" } = {}) {
    const n = shiftFor(tpl, anchor, kind); const undated = !tpl.ref.first && !tpl.ref.lastDue;
    return tpl.tasks.map((x, i) => {
      const f = cp(x.f);
      DATE_FIELDS.forEach(k => { if (f[k]) f[k] = shiftVal(f[k], n); });
      if (f.reminders) f.reminders = f.reminders.map(r => (r.type === "abs" && r.at ? Object.assign(r, { at: shiftVal(r.at, n) }) : r));
      if (f.recurrence && f.recurrence.ends && f.recurrence.ends.type === "on" && f.recurrence.ends.date) f.recurrence.ends.date = shiftVal(f.recurrence.ends.date, n);
      if (i === 0 && undated && anchor && tpl.kind === "task") { if (kind === "due") f.due = anchor; else f.planned = anchor; }
      return { key: x.key, parent: x.parent, section: x.section, f };
    });
  }
  /** A template's one-line summary: tasks, subtasks, checklist steps and the span from first date to last due date. */
  function summary(tpl) {
    const tasks = tpl.tasks.length, subs = tpl.tasks.filter(x => x.parent).length, steps = tpl.tasks.reduce((a, x) => a + (x.f.steps || []).length, 0);
    const span = tpl.ref.first && tpl.ref.lastDue ? diff(tpl.ref.first, tpl.ref.lastDue) : null;
    return { tasks, subs, steps, sections: tpl.project ? tpl.project.sections.length : 0, span };
  }
  return { pure: { snap, fromTask, fromProject, plan, shiftFor, summary, refOf, addD, diff } };
})();
if (typeof module !== "undefined") module.exports = Template;

/* ======================= UI (browser only) ======================= */
if (typeof window !== "undefined" && typeof ACT !== "undefined") (() => {
  const TP = Template.pure;
  const tpls = () => (S.settings.templates = S.settings.templates || []);
  const TL = (k, fb, v) => (typeof LX === "function" ? LX("tpl." + k, fb, v) : fb);
  const liveTask = id => { const t = S.tasks[id]; return t && !t.deletedAt ? t : null; };
  const childrenOf = t => (t.relations || []).filter(r => r.kind === "subtask").map(r => liveTask(r.taskId)).filter(Boolean);
  const routePid = () => { const r = String(S.route || ""); return r.startsWith("project-") ? r.slice(8) : null; };
  const plural = (n, w) => (typeof I7p === "function" ? I7p(n, w) : `${n} ${w}${n === 1 ? "" : "s"}`);
  const sumText = tpl => { const s = TP.summary(tpl); return [plural(s.tasks, "task"), s.subs ? plural(s.subs, "subtask") : "", s.steps ? plural(s.steps, "checklist item") : "", s.sections ? plural(s.sections, "section") : "", s.span ? TL("span", "dates span {n} days", { n: s.span }) : ""].filter(Boolean).join(" · "); };

  /* ---------- save ---------- */
  function saveModal(tpl, sub) {
    S.ui.tplDraft = tpl;
    openModal(`<h2>${esc(TL("saveTitle", "Save as template"))}</h2><p class="sub">${esc(sub)}</p><form class="stack" data-form="tpl-save" autocomplete="off"><label class="lbl">${esc(TL("name", "Template name"))}<input class="ctl" name="name" value="${esc(tpl.name)}" required maxlength="120"></label><p class="muted" style="margin:0;font-size:13px">${esc(sumText(tpl))}. ${esc(TL("saveNote", "Dates keep their spacing: when you use the template you pick the day they start from."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button><button class="btn primary">${esc(TL("save", "Save template"))}</button></div></form>`);
  }
  ACT["tpl-save-task"] = (el, e, c) => { const t = liveTask(c.id || S.openId); if (!t) return; saveModal(TP.fromTask(t, childrenOf), TL("saveTaskSub", "The task with its checklist, subtasks, tags, contexts, estimate, notes and repeat.")); };
  ACT["tpl-save-project"] = el => {
    const pid = (el && el.dataset && el.dataset.id) || routePid(); const p = S.projects[pid]; if (!p) return;
    if (typeof closePop === "function") try { closePop(); } catch (e) {}
    const ts = all().filter(t => t.projectId === pid && !t.cancelled);
    saveModal(TP.fromProject(p, ts, childrenOf), TL("saveProjectSub", "The project with its sections, tasks, subtasks and dates."));
  };
  ACT["form:tpl-save"] = f => {
    const d = S.ui.tplDraft; if (!d) return closeModal();
    const t = Object.assign({ id: newId(), createdAt: Date.now(), updatedAt: Date.now() }, d, { name: f.name.value.trim() || d.name });
    tpls().push(t); S.ui.tplDraft = null; saveSettings(); closeModal();
    toast(TL("saved", "Saved template “{name}”", { name: t.name }), () => { S.settings.templates = tpls().filter(x => x.id !== t.id); saveSettings(); });
  };
  DRAWER_SECTIONS.push(t => t && !t.deletedAt ? `<div class="tpl-drawer"><button type="button" class="btn sm" data-act="tpl-save-task" data-id="${esc(t.id)}">${ic("copy")}${esc(TL("saveBtn", "Save as template"))}</button></div>` : "");

  /* ---------- apply ---------- */
  /** Create tasks (and the project) from a template. o: {anchor, kind, name, title, projectId, sectionId, extra (root fields)} → {project, root, made} */
  function applyTemplate(tpl, o = {}) {
    const rows = TP.plan(tpl, { anchor: o.anchor || null, kind: o.kind || "start" });
    let project = null; const secMap = {};
    if (tpl.kind === "project") {
      const pj = tpl.project; const n = TP.shiftFor(tpl, o.anchor, o.kind || "start");
      const sections = (pj.sections || []).map(s => { const id = newId(); secMap[s.key] = id; const nm = s.name || s.title || ""; return { id, title: nm, name: nm }; });
      project = createProject({ name: o.name || pj.name || tpl.name, notes: pj.notes || "", flow: pj.flow || "parallel", sections, tags: pj.tags || [], start: pj.start ? TP.addD(pj.start, n) : null, due: pj.due ? TP.addD(pj.due, n) : null, ...(pj.color ? { color: pj.color } : {}), ...(o.areaId ? { areaId: o.areaId } : {}) });
    }
    const made = {}; const list = [];
    rows.forEach((r, i) => {
      const f = Object.assign({}, r.f);
      f.steps = (f.steps || []).map(text => ({ id: newId(), text, done: false }));
      f.reminders = (f.reminders || []).map(x => Object.assign({ id: newId() }, x));
      (f.tags || []).forEach(ensureTag); (f.contexts || []).forEach(ensureContext);
      if (project) { f.projectId = project.id; f.sectionId = r.section ? secMap[r.section] || null : null; }
      else { f.projectId = o.projectId !== undefined ? o.projectId : (S.projects[f.projectId] ? f.projectId : null); f.sectionId = o.sectionId || null; }
      if (i === 0 && !project) { if (o.title) f.title = o.title; Object.assign(f, o.extra || {}); }
      delete f.projectIdOrig;
      const t = createTask(f, { implicitStatus: !f.status, by: "template" });
      made[r.key] = t.id; list.push(t);
      if (r.parent && made[r.parent]) relateTasks(made[r.parent], t.id, "subtask");
    });
    return { project, root: list[0] || null, made: list };
  }
  window.applyTemplate = applyTemplate;
  const tplById = id => tpls().find(x => x.id === id);
  function applyModal(tpl) {
    const dated = !!(tpl.ref.first || tpl.ref.lastDue); const first = tpl.tasks[0];
    const projOpts = `<option value="">${esc(TL("noProject", "No project (Inbox rules apply)"))}</option>` + activeProjects().map(p => `<option value="${esc(p.id)}" ${routePid() === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("");
    openModal(`<h2>${esc(TL("applyTitle", "Use “{name}”", { name: tpl.name }))}</h2><p class="sub">${esc(sumText(tpl))}</p>
      <form class="stack" data-form="tpl-apply" data-id="${esc(tpl.id)}" autocomplete="off">
      ${tpl.kind === "project" ? `<label class="lbl">${esc(TL("projectName", "Project name"))}<input class="ctl" name="name" value="${esc(tpl.project.name || tpl.name)}" required></label>`
        : `<label class="lbl">${esc(TL("taskTitle", "Task title"))}<input class="ctl" name="title" value="${esc(first ? first.f.title || "" : "")}"></label><label class="lbl">${esc(TL("project", "Project"))}<select class="ctl" name="projectId">${projOpts}</select></label>`}
      <div class="tpl-anchor"><label class="lbl">${esc(dated ? TL("anchorDate", "Schedule from") : TL("anchorDateOpt", "Date (optional)"))}<input class="ctl" type="date" name="anchor" value="${dated ? today() : ""}" ${dated ? "required" : ""}></label>
      <fieldset class="tpl-kind"><legend class="lbl">${esc(TL("anchorIs", "This date is"))}</legend><label class="switch"><input type="radio" name="kind" value="start" checked><span>${esc(dated ? TL("anchorStart", "the first date (start)") : TL("anchorPlanned", "the planned date"))}</span></label><label class="switch"><input type="radio" name="kind" value="due"><span>${esc(dated ? TL("anchorDue", "the last deadline (due)") : TL("anchorDueOnly", "the due date"))}</span></label></fieldset></div>
      ${dated ? `<p class="muted" style="margin:0;font-size:12px">${esc(TL("anchorNote", "Every date moves by the same number of days, so the gaps between them stay as saved."))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button><button class="btn primary">${esc(tpl.kind === "project" ? TL("createProject", "Create project") : TL("createTask", "Create task"))}</button></div></form>`);
  }
  ACT["form:tpl-apply"] = f => {
    const tpl = tplById(f.dataset.id); if (!tpl) return closeModal();
    const kind = (f.querySelector('input[name="kind"]:checked') || {}).value || "start";
    const o = { anchor: f.anchor.value || null, kind };
    if (tpl.kind === "project") o.name = f.name.value.trim(); else { o.title = f.title.value.trim(); o.projectId = f.projectId.value || null; }
    const r = applyTemplate(tpl, o); closeModal();
    const undo = () => { r.made.forEach(t => purgeTask(t.id)); if (r.project && typeof purgeProject === "function") purgeProject(r.project.id); };
    toast(TL("applied", "Created {what} from “{name}”", { what: r.project ? `“${r.project.name}”` : plural(r.made.length, "task"), name: tpl.name }), undo);
    if (r.project) go("project-" + r.project.id); else if (r.root && typeof openDrawer === "function") openDrawer(r.root.id);
  };
  ACT["tpl-apply"] = (el, e, c) => { const t = tplById(c.v); if (t) applyModal(t); };
  /** Quick add "/template:Name": typed title, dates and fields go onto the copy (ui-base.js quickAdd). */
  window.applyQuickTemplate = (p, defaults = {}, opts = {}) => {
    const tpl = (p.templateId && tplById(p.templateId)) || tpls().find(x => norm(x.name) === norm(p.templateName)) || tpls().find(x => norm(x.name).startsWith(norm(p.templateName || "")));
    if (!tpl) { toast(TL("none", "No template named “{name}”. Open Templates to see yours.", { name: p.templateName || "" })); return null; }
    const anchor = p.due ? dateOf(p.due) : p.planned ? dateOf(p.planned) : p.start ? dateOf(p.start) : (tpl.ref.first || tpl.ref.lastDue ? today() : null);
    const kind = p.due ? "due" : "start";
    const extra = {}; const fx = fieldsFromParsed(Object.assign({}, p, { due: undefined, planned: undefined, start: undefined }), {});
    ["priority", "energy", "estimate", "assignee", "starred", "focused", "status", "notes", "recurrence", "areaId"].forEach(k => { if (fx[k] !== undefined && fx[k] !== "" && k !== "title") extra[k] = fx[k]; });
    if (fx.tags && fx.tags.length) extra.tags = [...new Set([...(tpl.tasks[0] && tpl.tasks[0].f.tags || []), ...fx.tags])];
    if (fx.contexts && fx.contexts.length) extra.contexts = [...new Set([...(tpl.tasks[0] && tpl.tasks[0].f.contexts || []), ...fx.contexts])];
    if (!tpl.ref.first && !tpl.ref.lastDue) { if (p.due) extra.due = p.due; if (p.planned) extra.planned = p.planned; if (p.start) extra.start = p.start; }
    const pid = fx.projectId || defaults.projectId;
    const r = applyTemplate(tpl, { anchor, kind, title: p.title || "", name: p.title || "", projectId: pid !== undefined ? pid : undefined, sectionId: fx.sectionId || defaults.sectionId || null, extra });
    if (!opts.silent) toast(TL("applied", "Created {what} from “{name}”", { what: r.project ? `“${r.project.name}”` : plural(r.made.length, "task"), name: tpl.name }), () => { r.made.forEach(t => purgeTask(t.id)); if (r.project && typeof purgeProject === "function") purgeProject(r.project.id); });
    return r.root;
  };

  /* ---------- library page ---------- */
  NAV_EXTRA.push({ group: "more", route: "templates", label: "Templates", icon: "copy", count: () => tpls().length || "" });
  ROUTES.push(route => route === "templates" ? { kind: "templates", title: TL("pageTitle", "Templates"), sub: TL("pageSub", "Reusable tasks and projects. Save one from a task's details or a project's menu."), noQuickAdd: true } : null);
  BODY.templates = () => {
    const list = tpls().slice().sort((a, b) => a.name.localeCompare(b.name));
    if (!list.length) return emptyHTML("copy", TL("emptyTitle", "No templates yet"), TL("emptyText", "Open a task and choose Save as template, or use Save as template in a project's menu. Then add copies here, with /template:Name in quick add, or from New project."));
    const row = t => {
      const ren = S.ui.tplRename === t.id;
      return `<div class="card tpl-card" data-tpl="${esc(t.id)}"><div class="tpl-main">${ren ? `<form data-form="tpl-rename" data-id="${esc(t.id)}" class="hstack"><input class="ctl" name="name" value="${esc(t.name)}" aria-label="${esc(TL("name", "Template name"))}" required><button class="btn sm primary">${esc(TL("saveName", "Save"))}</button><button type="button" class="btn sm" data-act="tpl-rename" data-v="">${esc(L("common.cancel"))}</button></form>`
        : `<b>${esc(t.name)}</b> <span class="chip">${esc(t.kind === "project" ? TL("kindProject", "Project") : TL("kindTask", "Task"))}</span>`}<div class="muted tpl-sum">${esc(sumText(t))}</div><div class="muted mono tpl-tok">/template:${esc(t.name.replace(/\s+/g, "_"))}</div></div>
        <div class="tpl-acts"><button class="btn sm primary" data-act="tpl-apply" data-v="${esc(t.id)}">${ic("plus")}${esc(TL("use", "Use"))}</button>${ren ? "" : `<button class="btn sm" data-act="tpl-rename" data-v="${esc(t.id)}">${ic("edit")}${esc(TL("rename", "Rename"))}</button>`}<button class="btn sm danger" data-act="tpl-del" data-v="${esc(t.id)}">${ic("trash")}${esc(TL("delete", "Delete"))}</button></div></div>`;
    };
    return `<div class="tpl-list">${list.map(row).join("")}</div>`;
  };
  bodyLayers("templates");
  ACT["tpl-rename"] = (el, e, c) => { S.ui.tplRename = c.v || null; renderBody(); if (c.v) setTimeout(() => { const i = $(`[data-form="tpl-rename"] input`); if (i) { i.focus(); i.select(); } }, 20); };
  ACT["form:tpl-rename"] = f => { const t = tplById(f.dataset.id); const v = f.name.value.trim(); if (t && v) { t.name = v; t.updatedAt = Date.now(); saveSettings(); } S.ui.tplRename = null; renderBody(); };
  ACT["tpl-del"] = (el, e, c) => {
    if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = TL("confirmDel", "Confirm delete"); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = `${ic("trash")}${esc(TL("delete", "Delete"))}`; } }, 3500); return; }
    const t = tplById(c.v); if (!t) return; const at = tpls().indexOf(t);
    S.settings.templates = tpls().filter(x => x.id !== c.v); saveSettings();
    toast(TL("deleted", "Deleted template “{name}”", { name: t.name }), () => { tpls().splice(at, 0, t); saveSettings(); });
  };

  /* ---------- "From template…" in capture and New project ---------- */
  function pickerModal(kind) {
    const list = tpls().filter(t => !kind || t.kind === kind);
    openModal(`<h2>${esc(TL("pickTitle", "From template"))}</h2>${list.length ? `<div class="stack tpl-pick">${list.map(t => `<button type="button" class="choice" data-act="tpl-apply" data-v="${esc(t.id)}"><b>${esc(t.name)}</b><span class="muted">${esc((t.kind === "project" ? TL("kindProject", "Project") : TL("kindTask", "Task")) + " · " + sumText(t))}</span></button>`).join("")}</div>`
      : `<p class="muted">${esc(kind === "project" ? TL("noneProject", "No project templates yet. Use Save as template in a project's menu.") : TL("noneAny", "No templates yet. Open a task and choose Save as template."))}</p>`}<div class="row-btns"><button type="button" class="btn" data-act="nav" data-route="templates">${esc(TL("manage", "Manage templates"))}</button><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button></div>`);
  }
  ACT["tpl-pick"] = el => { const kind = el && el.dataset ? el.dataset.v || "" : ""; if (typeof closeCapture === "function") closeCapture(); pickerModal(kind); };
  actLayers("tpl-pick");
  Hooks.on("capture:opened", () => { const top = $("#capSheet .cap-dest"); if (top && !$("#capSheet .tpl-capbtn")) top.insertAdjacentHTML("beforebegin", `<div class="tpl-capbtn"><button type="button" class="btn sm" data-act="tpl-pick">${ic("copy")}${esc(TL("from", "From template…"))}</button></div>`); });
  Layers.add("act:new-project", (a, inner) => { const r = inner(a); const h = $("#modalWrap .pj-modal h2"); if (h && !$("#modalWrap .tpl-npbtn")) h.insertAdjacentHTML("afterend", `<div class="tpl-npbtn"><button type="button" class="btn sm" data-act="tpl-pick" data-v="project">${ic("copy")}${esc(TL("from", "From template…"))}</button></div>`); return r; });
  /* Template gallery (Todoist #147): js/tasks/template-gallery.js (5 templates) and js/tasks/template-gallery-categories.js
     (40 more in 11 categories, search, preview; its data file loads on first use) are the "gallery" Lazy group, loaded when
     the browser is idle while Settings → Choose how Trellis works → Features → Template gallery (featGallery, on by default)
     is on, and by their first action either way. Its Templates page section, the New project dialog's and the project
     template picker's Template gallery buttons stay here, at their places in the layer order; off, none of them shows. */
  const GT = () => LX("w7u.galTitle", "Template gallery");
  Lazy.group("gallery", { files: ["js/tasks/template-gallery.js", "js/tasks/template-gallery-categories.js"], key: "featGallery", eager: "idle", kb: 22, area: "tasks",
    label: () => LX("lzf.gallery", "Template gallery"), help: () => LX("lzf.galleryH", "Ready-made projects. Use one as it is, or save a copy to your templates and change it.") });
  Lazy.act("gallery", "w7u-gallery", "w7u-gal-use", "w7u-gal-copy");
  Layers.add("body:templates", (args, inner) => inner(args) + (!Lazy.on("gallery") ? "" : Lazy.loaded("gallery") ? (window.galleryHTML || W7U.galleryHTML)() : (Lazy.use("gallery", renderBody), "")));
  Layers.add("act:new-project", (a, inner) => { const r = inner(a); if (Lazy.on("gallery")) try { const b = $("#modalWrap .tpl-npbtn"); if (b && !b.querySelector(".w7u-galbtn")) b.insertAdjacentHTML("beforeend", ` <button type="button" class="btn sm w7u-galbtn" data-act="w7u-gallery">${ic("copy")}${esc(GT())}</button>`); } catch (e) {} return r; });
  Layers.add("act:tpl-pick", (a, inner) => { const el = a[0]; const r = inner(a); if (Lazy.on("gallery")) try { const kind = el && el.dataset ? el.dataset.v || "" : ""; const rb = $("#modalWrap .row-btns"); if (kind !== "task" && rb && !$("#modalWrap .w7u-galbtn")) rb.insertAdjacentHTML("afterbegin", `<button type="button" class="btn w7u-galbtn" data-act="w7u-gallery">${esc(GT())}</button>`); } catch (e) {} return r; });

  addStyle(`.tpl-list{display:flex;flex-direction:column;gap:10px}.tpl-card{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
  .tpl-main{min-width:0;flex:1 1 220px}.tpl-main b{overflow-wrap:anywhere}.tpl-sum{font-size:13px;margin-top:4px}.tpl-tok{font-size:11px;margin-top:2px;overflow-wrap:anywhere}
  .tpl-acts{display:flex;gap:6px;flex-wrap:wrap}.tpl-drawer{padding:8px 16px 0}.tpl-capbtn{margin:4px 0}.tpl-npbtn{margin:-4px 0 8px}
  .tpl-kind{border:0;padding:0;margin:0;display:flex;gap:12px;flex-wrap:wrap}.tpl-anchor{display:flex;flex-direction:column;gap:8px}
  .tpl-pick .choice{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left}`);
})();
