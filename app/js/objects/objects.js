/* Object model: types, the property library, objects, widgets (object-model wave; prefix om, strings om.*; CONTRACT.md
 * "Object model"). Clean-room from the Anytype audit's gap list (docs/benchmarks/FULL-ANYTYPE.md): behaviour only.
 *
 * One system on what exists, no parallel store:
 *  - Objects are the records Trellis already has: pages (pages collection), tasks and projects. Every object has a type:
 *    page.typeId / task.typeId (absent: the built-in Page / Task type; a page record with otype "set" / "collection" is a
 *    Query / Collection). Plane work-item types (project.itemTypes, js/plane/types.js) and Epic are task types of this
 *    system, scoped to their project: the same typeId field, listed with every other type.
 *  - Types and library properties are records in the pages collection with an otype (like js/notes/docs-org.js collections),
 *    so they sync, merge per field (lib/crdt-fields.js: props / options / views per item), back up and follow workspaces:
 *      type {id, otype: "type", title, plural, icon, layout, props: [propIds], tplId, views, viewId, builtin?: key}
 *      prop {id, otype: "prop", title, ptype (a js/projects/database.js PROP_TYPES key), icon, options, format, relation,
 *            objTypes: [typeIds] (object properties), src?: project id it was migrated from}
 *    A built-in type is virtual until changed; its record has the deterministic id "ot-<key>" (+ "-<workspace>").
 *  - Values: record.cf = {propId: value} on tasks AND pages, the store task custom fields always used, merged per property
 *    (lib/crdt-fields.js kind "map"). record.lprops = [propIds]: properties added to one object only.
 *  - Migration (idempotent, every start and after project edits): each project field (project.fields) gets a library
 *    property with the same id, so every task.cf value stays valid and old clients keep reading project.fields; renames,
 *    icons and options are mirrored both ways between the library property and the project fields that share its id.
 *  - createdBy / modifiedBy are stamped on local task and page writes (S.settings.myName, else "me").
 * The heavy UI (type pages, the library, query views, the property panel, date pages, the graph source, widget editor)
 * is objects-ui.js, loaded on first use (OM.ui()). This file: the model API, migration, routes, sidebar widgets, the
 * Home widget kinds (js/plane/home-analytics.js H.kinds: one widget system), palette and slash commands.
 * API: OM = {types(), type(id), typeIdOf(rec, coll), collOfType(t), props(), prop(id), asField(rec), propsOf(rec, coll),
 *   val(row, key) → {value, format}, setVal(coll, id, propId, value), objects(), row(id), title(row), icon(row), route(row),
 *   createType(o), updateType(id, patch), removeType(id, {trashObjects}), createProp(o), updateProp(id, patch),
 *   removeProp(id), createObject(typeId, o), changeType(coll, id, typeId), setRows(rec), migrate(), ui(), widgets...}
 * Tests: test/objmodel.test.js, test/objects.smoke.js (OBJ-xx), OMC-01 in test/crdt-fields.test.js. */
"use strict";
const OM = (() => {
  if (!globalThis.document) return {};
  const M = ObjModel;
  const IT = LXP("om.");
  const W = { test: {}, M };
  const PG = () => Store.all("pages");
  const wsNow = () => { try { return OrgWs.active() || "default"; } catch (e) { return "default"; } };
  const multiWs = () => { try { return !!OrgWs.multi(); } catch (e) { return false; } };
  const inWs = r => !multiWs() || (r.workspaceId || "default") === wsNow();
  const wsSuffix = () => { const w = wsNow(); return w === "default" ? "" : "-" + String(w).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20); };
  const recsOf = otype => Object.values(PG()).filter(r => r && r.otype === otype && !r.deletedAt && inWs(r));
  const rid = () => "pg" + newId();
  const live = id => { const r = id ? PG()[id] : null; return r && !r.deletedAt ? r : null; };
  function writeRec(r) { r.updatedAt = Date.now(); PagesStore.save(r); scheduleRender(); sideSoon(); return r; }
  /** A new object record of a kind (type, prop, set, …) in the pages collection, in the open workspace, saved. @returns {object} the record */
  function newRec(otype, fields, id) {
    const r = Object.assign({ id: id || rid(), otype, title: "", body: "", createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null }, fields);
    const ws = wsNow(); if (ws !== "default" && !r.workspaceId) r.workspaceId = ws;
    return writeRec(r);
  }
  const me = () => String((S.settings && S.settings.myName) || "").trim() || "me";
  const who = v => (!v ? "" : v === "me" ? LX("plx.me", "Me") : (typeof TrellisSpaces === "object" && TrellisSpaces.memberName(v)) || String(v)); // a shared space's member id → its name (js/spaces/spaces.js)

  /* ================================================================ types */
  const BT = k => M.BUILTIN.find(b => b.key === k);
  const bRecId = key => M.builtinRecId(key) + wsSuffix();
  /** A built-in type as a type object, with the name, icon, layout and properties its stored record overrides. */
  function builtin(b) {
    const r = live(bRecId(b.key));
    return { id: b.key, key: b.key, builtin: true, name: (r && r.title) || IT("bt." + b.key, b.name), plural: (r && r.plural) || IT("btp." + b.key, b.plural), icon: (r && r.icon) || b.icon,
      layout: b.layout, props: r && Array.isArray(r.props) ? r.props.slice() : b.props.map(p => p + wsSuffix()), tplId: (r && r.tplId) || null, rec: r, views: r && Array.isArray(r.views) ? r.views : null };
  }
  /** A user-made type record → the type object (name, plural, icon, layout, properties, template, views). */
  function fromRec(r) {
    return { id: r.id, name: String(r.title || "").trim() || IT("untitledType", "Untitled type"), plural: r.plural || "", icon: r.icon || "📄", layout: M.LAYOUTS.includes(r.layout) ? r.layout : "basic",
      props: Array.isArray(r.props) ? r.props.slice() : [], tplId: r.tplId || null, rec: r, views: Array.isArray(r.views) ? r.views : null };
  }
  /** Plane work-item types: task types scoped to their project (props = the project fields the type shows). */
  function planeTypes() {
    const out = [];
    Object.values(S.projects).forEach(p => { if (!p || p.deletedAt || !Array.isArray(p.itemTypes)) return; p.itemTypes.forEach(x => { if (x && x.id) out.push({ id: x.id, name: x.name || IT("untitledType", "Untitled type"), plural: "", icon: x.icon || "✅", layout: "task", props: Array.isArray(x.fields) ? x.fields.slice() : (p.fields || []).map(f => f.id), plane: p.id, tplId: null, views: null }); }); });
    return out;
  }
  /** The Plane epic type (work items marked as epics). */
  const epic = () => ({ id: "epic", name: LX("plx.epic", "Epic"), plural: LX("plx.epics", "Epics"), icon: "⚡", layout: "task", props: [], plane: "*", tplId: null, views: null });
  /** Every type: built-in (system ones with o.sys), user-made by name, and the Plane work-item types (unless o.noPlane). */
  function types(o = {}) { return M.BUILTIN.filter(b => o.sys || !b.sys).map(builtin).concat(recsOf("type").filter(r => !r.builtin).map(fromRec).sort((a, b) => a.name.localeCompare(b.name)), o.noPlane ? [] : planeTypes().concat([epic()])); }
  /** A type by id (built-in, user-made or a Plane work-item type), or null. */
  function type(id) {
    if (!id) return null; const b = BT(id); if (b) return builtin(b);
    const r = live(id); if (r && r.otype === "type") return r.builtin && BT(r.builtin) ? builtin(BT(r.builtin)) : fromRec(r);
    if (id === "epic") return epic();
    return planeTypes().find(x => x.id === id) || null;
  }
  /** The type id of a record: its own typeId when that type exists, else the built-in of its kind. */
  function typeIdOf(rec, coll) {
    if (!rec) return null;
    if (coll === "projects") return "project";
    if (rec.typeId && type(rec.typeId)) return rec.typeId;
    if (coll === "tasks") return "task";
    return rec.otype === "set" || rec.otype === "collection" || rec.otype === "file" ? rec.otype : "page";
  }
  const collOfType = t => (!t ? "pages" : t.id === "project" ? "projects" : t.layout === "task" ? "tasks" : "pages");
  /** The record holding a type's own settings (built-ins get theirs on first change). */
  function typeRec(id) {
    const b = BT(id); if (b) { const r = live(bRecId(b.key)); if (r) return r; const dead = PG()[bRecId(b.key)]; const keep = dead ? { workspaceId: dead.workspaceId } : {}; return newRec("type", Object.assign(keep, { builtin: b.key, title: "", props: b.props.map(p => p + wsSuffix()) }), bRecId(b.key)); }
    const r = live(id); return r && r.otype === "type" ? r : null;
  }
  /** The same record without creating one (for reads during render). */
  function typeRecPeek(id) { const b = BT(id); if (b) return live(bRecId(b.key)); const r = live(id); return r && r.otype === "type" ? r : null; }
  /** Create a user type (name, plural, icon, layout, properties) and save it. @returns {object} the type */
  function createType(o = {}) {
    const name = String(o.name || "").trim().slice(0, 80) || IT("newType", "New type");
    const r = newRec("type", { title: name, plural: String(o.plural || "").trim().slice(0, 80), icon: o.icon || "📄", layout: M.LAYOUTS.includes(o.layout) ? o.layout : "basic", props: Array.isArray(o.props) ? o.props.slice() : [], tplId: null });
    regSlash(); return fromRec(r);
  }
  /** Change a type's settings (a Plane work-item type's stay in its project's itemTypes, a built-in gets an override record). @returns {object|null} the type */
  function updateType(id, patch) {
    const t = type(id); if (!t) return null;
    if (t.plane) { // a Plane work-item type: its settings stay in project.itemTypes (old clients read them there)
      const p = S.projects[t.plane]; const x = p && (p.itemTypes || []).find(y => y.id === id); if (!x) return null;
      if (patch.title != null) x.name = String(patch.title).slice(0, 40) || x.name; if (patch.icon) x.icon = patch.icon; if (Array.isArray(patch.props)) x.fields = patch.props.slice();
      saveProject(p); return type(id);
    }
    const r = typeRec(id); if (!r) return null;
    ["title", "plural", "icon", "layout", "props", "tplId", "views", "viewId"].forEach(k => { if (patch[k] !== undefined) r[k] = patch[k]; });
    writeRec(r); return type(id);
  }
  /** Delete a type: its record goes (a tombstone); its objects keep their content and fall back to Page / Task, or go to
   * the Trash with trashObjects. Built-in types cannot be deleted (their changes can be reset). */
  function removeType(id, o = {}) {
    const t = type(id); if (!t || t.builtin || t.plane) return false;
    const objs = objects().filter(rw => typeIdOf(rw.rec, rw.coll) === id);
    objs.forEach(rw => { if (o.trashObjects) { if (rw.coll === "tasks") trashTask(rw.id); else if (rw.coll === "pages") AFP.trash(rw.id); } else patchRec(rw.coll, rw.id, { typeId: null }); });
    PagesStore.remove(id); scheduleRender(); sideSoon(); return true;
  }

  /* ================================================================ the property library */
  const BP = id => M.BUILTIN_PROPS.find(p => p.id + wsSuffix() === id || p.id === id);
  /** A property record → the field shape the database views use (name, type, icon, options, format, relation). */
  function asField(r) {
    return { id: r.id, name: String(r.title || "").trim() || LX("afd.rollTarget", "Property"), type: PROP_TYPES[r.ptype] ? r.ptype : "text", icon: r.icon || "", options: Array.isArray(r.options) ? r.options : [],
      format: r.format, relation: r.relation, rollup: r.rollup, ai: r.ai, objTypes: Array.isArray(r.objTypes) ? r.objTypes : [], rec: r };
  }
  const virtualProp = b => ({ id: b.id + wsSuffix(), name: IT("bp." + b.id, b.name), type: b.format, icon: "", options: [], objTypes: [], rec: null, builtin: true });
  /** Every property: the stored ones and the built-in ones not stored yet, by name. */
  function props() {
    const have = recsOf("prop"); const ids = new Set(have.map(r => r.id));
    return have.map(asField).concat(M.BUILTIN_PROPS.map(virtualProp).filter(f => !ids.has(f.id))).sort((a, b) => a.name.localeCompare(b.name));
  }
  /** A property by id: the library's, else a project field that is not migrated yet. */
  function prop(id) {
    if (!id) return null; const r = live(id); if (r && r.otype === "prop") return asField(r);
    const b = BP(id); if (b) return virtualProp(b);
    for (const p of Object.values(S.projects)) { const f = p && !p.deletedAt && (p.fields || []).find(x => x.id === id); if (f) return Object.assign({}, f, { objTypes: [] }); }
    return null;
  }
  /** A property's record (a built-in one gets an unsaved record to edit), or null. */
  function propRec(id) { const r = live(id); if (r && r.otype === "prop") return r; const b = BP(id); return b ? newRec("prop", { title: "", ptype: b.format, options: [] }, b.id + wsSuffix()) : null; }
  /** Create a property (name, format, options, relation) and save it. @returns {object} the property as a field */
  function createProp(o = {}) {
    const ptype = PROP_TYPES[o.ptype] ? o.ptype : "text";
    const r = newRec("prop", { title: String(o.name || "").trim().slice(0, 120) || LX("afd.rollTarget", "Property"), ptype, icon: "", options: Array.isArray(o.options) ? o.options : [], objTypes: Array.isArray(o.objTypes) ? o.objTypes : [] });
    if (ptype === "number") r.format = { style: "plain", decimals: "" };
    W.mirror(); return asField(r);
  }
  /** Change a property's name, format, icon, options or relation, save it and mirror it to the projects that use it. @returns {object|null} */
  function updateProp(id, patch) {
    const r = propRec(id); if (!r) return null;
    ["title", "ptype", "icon", "options", "format", "relation", "objTypes"].forEach(k => { if (patch[k] !== undefined) r[k] = patch[k]; });
    writeRec(r); mirrorToProjects(r); return asField(r);
  }
  /** Delete a library property: removed from every type and every object's own list; values stay in records (unused). */
  function removeProp(id) {
    const r = live(id); if (!r || r.otype !== "prop") return false;
    types({ noPlane: true }).forEach(t => { if (t.props.includes(id)) updateType(t.id, { props: t.props.filter(x => x !== id) }); });
    objects().forEach(rw => { if ((rw.rec.lprops || []).includes(id)) patchRec(rw.coll, rw.id, { lprops: rw.rec.lprops.filter(x => x !== id) }); });
    Object.values(S.projects).forEach(p => { if (p && (p.fields || []).some(f => f.id === id)) { p.fields = p.fields.filter(f => f.id !== id); saveProject(p); } });
    PagesStore.remove(id); scheduleRender(); return true;
  }
  /* Migration of project fields into the library, and the mirror between the two (see the header). */
  let mirroring = false;
  /** Copy a shared property's name, format and options into the project fields that use it (old clients read them there). */
  function mirrorToProjects(r) {
    if (mirroring) return; mirroring = true;
    try {
      Object.values(S.projects).forEach(p => {
        if (!p || p.deletedAt || !Array.isArray(p.fields)) return; const f = p.fields.find(x => x.id === r.id); if (!f) return;
        const want = { name: String(r.title || "").trim() || f.name, icon: r.icon || "", type: PROP_TYPES[r.ptype] ? r.ptype : f.type, options: Array.isArray(r.options) ? r.options : f.options };
        if (JSON.stringify([f.name, f.icon || "", f.type, f.options || null]) === JSON.stringify([want.name, want.icon, want.type, want.options || null])) return;
        Object.assign(f, want); if (!f.options) delete f.options; saveProject(p);
      });
    } finally { mirroring = false; }
  }
  /** Move project fields into shared property records once per start (lib/objmodel.js migratePlan). @returns {number} properties made */
  function migrate() {
    if (!S.ready || mirroring) return 0;
    const have = new Set(Object.keys(PG()).filter(id => PG()[id] && PG()[id].otype === "prop"));
    const plan = M.migratePlan(S.projects, have); if (!plan.length) return 0;
    mirroring = true;
    try { plan.forEach(x => { const p = S.projects[x.src]; const fields = Object.assign({}, x); if (p && p.workspaceId) fields.workspaceId = p.workspaceId; delete fields.id; newRec("prop", fields, x.id); }); } finally { mirroring = false; }
    return plan.length;
  }
  /** After a local project write: new fields join the library; renamed / recoloured fields update their library property,
   * and from there every other project that shares the property (one name per property everywhere). `only` limits the
   * scan to the projects just written, so an older name in another project never wins over the edit. */
  W.mirror = only => {
    if (mirroring) return; migrate(); mirroring = true; const changed = [];
    try {
      Object.values(S.projects).forEach(p => (p && !p.deletedAt && Array.isArray(p.fields) && (!only || only.has(p.id)) ? p.fields : []).forEach(f => {
        const r = live(f.id); if (!r || r.otype !== "prop") return;
        const want = { title: f.name, icon: f.icon || "", ptype: f.type, options: Array.isArray(f.options) ? f.options : r.options || [] };
        if (JSON.stringify([r.title, r.icon || "", r.ptype, r.options || []]) !== JSON.stringify([want.title, want.icon, want.ptype, want.options])) { Object.assign(r, want); writeRec(r); changed.push(r); }
      }));
    } finally { mirroring = false; }
    changed.forEach(mirrorToProjects);
  };
  Store.on("change", cs => {
    if (!S.ready || !Store.from(cs, "local") || Store.from(cs, "remote", "load", "restore", "migrate", "sandbox")) return;
    const ids = new Set(cs.ops.filter(o => o.coll === "projects" && o.kind === "put").map(o => o.id || (o.rec && o.rec.id)));
    if (ids.size) setTimeout(() => W.mirror(ids.has(undefined) ? null : ids), 0);
  });
  /* createdBy / modifiedBy on local writes of tasks and pages (js/plane/home-analytics.js stamps a new task's createdBy the same way) */
  Store.intercept((op, origins) => {
    if (op.kind !== "put" || !op.rec || (op.coll !== "tasks" && op.coll !== "pages") || (op.coll === "tasks" && !op.touch)) return; // pages are written with touch: false (PagesStore.save)
    if (origins.some(o => o === "remote" || o === "load" || o === "import" || o === "restore" || o === "migrate" || o === "sandbox" || o === "timer")) return;
    const n = me(); if (op.coll === "pages" && !op.rec.createdBy && !Store.committed("pages", op.rec.id)) op.rec.createdBy = n;
    if (op.rec.modifiedBy !== n) op.rec.modifiedBy = n;
  });

  /* ================================================================ property formats (one registry: PROP_TYPES) */
  const AF = AFDB;
  const okMail = v => /^[^\s@<>"]+@[^\s@<>"][^\s@<>".]*\.[^\s@<>"]+$/.test(String(v || "").trim());
  const telOf = v => String(v || "").replace(/[^\d+*#]/g, "");
  const rawV = (t, f) => ((t && t.cf) || {})[f.id];
  AF.registerType("email", { label: () => LX("w7u.g.w2a", "Email"), icon: "✉", inline: "text", group: true, parse: s => String(s == null ? "" : s).trim() || null,
    render: (t, f) => { const v = rawV(t, f); return v ? (okMail(v) ? `<a class="afd-link" href="mailto:${esc(String(v).trim())}" data-act="afd-link">${esc(v)}</a>` : `<span class="om-bad" title="${esc(IT("badMail", "Not an email address"))}">${esc(v)}</span>`) : ""; } });
  AF.registerType("phone", { label: () => IT("t.phone", "Phone"), icon: "☎", inline: "text", group: true, parse: s => String(s == null ? "" : s).trim() || null,
    render: (t, f) => { const v = rawV(t, f); return v ? (telOf(v).length >= 3 ? `<a class="afd-link" href="tel:${esc(telOf(v))}" data-act="afd-link">${esc(v)}</a>` : esc(v)) : ""; } });
  const objTitle = id => { const rw = row(id); return rw ? title(rw) : ""; };
  AF.registerType("object", { label: () => IT("t.object", "Object"), icon: "◇",
    parse: (s, f) => { const names = String(s == null ? "" : s).split(/\s*[,;\n]\s*/).filter(Boolean).map(x => x.toLowerCase()); const ids = objects().filter(rw => names.includes(title(rw).toLowerCase()) && okType(f, rw)).map(rw => rw.id); return ids.length ? [...new Set(ids)] : null; },
    text: v => (Array.isArray(v) ? v.map(objTitle).filter(Boolean).join(", ") : ""), compare: (a, b) => ((a || []).length - (b || []).length),
    render: (t, f) => (rawV(t, f) || []).map(id => row(id)).filter(Boolean).map(rw => `<button class="afd-relchip om-chip" data-act="nav" data-route="${esc(route(rw))}">${AFP.iconHTML(icon(rw))}${esc(title(rw))}</button>`).join(" "),
    edit: (t, f, el) => { el.innerHTML = `<div class="om-objed" data-om-objed="tasks:${esc(t.id)}:${esc(f.id)}"></div>`; ui().then(U => U.mountObjEditor(el.firstElementChild)); } });
  AF.registerType("createdBy", { label: () => IT("k.createdBy", "Created by"), icon: "👤", computed: true, group: true, value: t => t.createdBy || null, text: v => who(v), render: t => esc(who(t.createdBy)) });
  // in a shared space the newest clock's node names who last edited (authoritative in plain spaces: the server checks clock ownership)
  const editedBy = t => (typeof TrellisSpaces === "object" && TrellisSpaces.lastEditor(t)) || t.modifiedBy || null;
  AF.registerType("modifiedBy", { label: () => IT("k.modifiedBy", "Last edited by"), icon: "✍", computed: true, group: true, value: t => editedBy(t), text: v => who(v), render: t => esc(who(editedBy(t))) });
  /* a project's property manager offers the library's properties (the same id: values stay where they are) */
  AF.pmExtras.push(p => { const have = new Set((p.fields || []).map(f => f.id)); const list = props().filter(f => !have.has(f.id) && !(PROP_TYPES[f.type] || {}).computed); return list.length ? `<label class="lbl om-pmlib">${esc(IT("addFromLib", "Add from the library"))} <select class="ctl sm" data-act-change="om-pm-lib" data-v="${esc(p.id)}"><option value=""></option>${list.map(f => `<option value="${esc(f.id)}">${esc(f.name)} · ${esc(((l => l && (l.call ? l() : String(l)))((PROP_TYPES[f.type] || {}).label)) || f.type)}</option>`).join("")}</select></label>` : ""; });
  ACT["om-pm-lib"] = el => { const p = S.projects[el.dataset.v]; const f = el.value && prop(el.value); if (!p || !f) return; if (!live(f.id)) propRec(f.id); const fld = { id: f.id, name: f.name, type: f.type, icon: f.icon || "" }; if (f.options && f.options.length) fld.options = JSON.parse(JSON.stringify(f.options)); else if ((PROP_TYPES[f.type] || {}).options) fld.options = []; if (f.format) fld.format = JSON.parse(JSON.stringify(f.format)); p.fields = (p.fields || []).concat([fld]); saveProject(p); AF.openProperties(p.id); };
  const okType = (f, rw) => !f || !Array.isArray(f.objTypes) || !f.objTypes.length || f.objTypes.includes(typeIdOf(rw.rec, rw.coll));

  /* ================================================================ objects */
  const isBox = p => !!(p.tplBox || p.dailyBox || (p.zk && p.zk.box));
  let tplBoxIds = null;
  /** Whether a page is a template (it lives under a templates box). */
  const isTplPage = p => { if (!tplBoxIds) tplBoxIds = new Set(Object.values(PG()).filter(x => x && x.tplBox).map(x => x.id)); return !!(p.parentId && tplBoxIds.has(p.parentId)); };
  Store.on("change", () => { tplBoxIds = null; });
  /** Every object of the open workspace: pages (not the Templates / daily / slip-box containers, not templates), queries,
   * collections, tasks and projects, as rows {id, coll, rec}. */
  function objects() {
    const out = [];
    AFP.pages().forEach(p => { if (!isBox(p) && !isTplPage(p)) out.push({ id: p.id, coll: "pages", rec: p }); });
    recsOf("set").concat(recsOf("collection")).forEach(r => out.push({ id: r.id, coll: "pages", rec: r }));
    all().forEach(t => out.push({ id: t.id, coll: "tasks", rec: t }));
    activeProjects().forEach(p => out.push({ id: p.id, coll: "projects", rec: p }));
    return out;
  }
  /** Any object id → {id, coll, rec} (a page or set, a task or a project), or null for types, properties, folders and missing ids. */
  function row(id) {
    if (!id) return null; const p = live(id);
    if (p) return p.otype === "type" || p.otype === "prop" || p.otype === "folder" ? null : { id, coll: "pages", rec: p };
    const t = S.tasks[id]; if (t && !t.deletedAt) return { id, coll: "tasks", rec: t };
    const pj = S.projects[id]; if (pj && !pj.deletedAt) return { id, coll: "projects", rec: pj };
    return null;
  }
  const title = rw => (rw.coll === "projects" ? rw.rec.name || "" : rw.coll === "pages" ? AFP.titleOf(rw.rec) : rw.rec.title || LX("afd.untitled", "Untitled"));
  const icon = rw => rw.rec.icon || (type(typeIdOf(rw.rec, rw.coll)) || {}).icon || "📄";
  /** The route that opens an object row. */
  const route = rw => (rw.coll === "projects" ? "project-" + rw.id : rw.coll === "tasks" ? "taskpage-" + rw.id : rw.rec.otype === "set" ? "set-" + rw.id : rw.rec.otype === "collection" ? "coll-" + rw.id : rw.rec.otype === "file" ? "file-" + rw.rec.att : "page-" + rw.id);
  /** Merge fields into an object's record in its own collection (task, project or page) and save. @returns {object|null} */
  function patchRec(coll, id, patch) {
    if (coll === "tasks") return updateTask(id, patch);
    if (coll === "projects") { const p = S.projects[id]; if (!p) return null; Object.assign(p, patch); saveProject(p); return p; }
    const r = live(id); if (!r) return null; Object.assign(r, patch); Object.keys(patch).forEach(k => { if (patch[k] == null) delete r[k]; }); return writeRec(r);
  }
  /* ---------- values ---------- */
  const fmtOf = f => (f ? f.type : "text");
  /** A row's value for a query key: title, type, kind, created, modified, createdBy, modifiedBy, due, done, tags, or
   * "cf:<propId>" → {value, format}. */
  function val(rw, key) {
    const r = rw.rec;
    switch (key) {
      case "title": return { value: title(rw), format: "text" };
      case "type": return { value: typeIdOf(r, rw.coll), format: "select" };
      case "kind": return { value: rw.coll, format: "select" };
      case "created": return { value: r.createdAt || null, format: "created" };
      case "modified": return { value: r.updatedAt || null, format: "modified" };
      case "createdBy": return { value: r.createdBy || null, format: "text" };
      case "modifiedBy": return { value: r.modifiedBy || null, format: "text" };
      case "due": return { value: rw.coll === "tasks" ? r.due || null : rw.coll === "projects" ? r.due || null : null, format: "date" };
      case "done": return { value: rw.coll === "tasks" ? !isOpen(r) : rw.coll === "projects" ? r.status === "done" || r.status === "completed" : false, format: "checkbox" };
      case "tags": return { value: Array.isArray(r.tags) ? r.tags : [], format: "multi" };
    }
    if (String(key).startsWith("cf:")) { const f = prop(key.slice(3)); if (!f) return { value: null, format: "text" }; const d = PROP_TYPES[f.type]; let v = null; try { v = d && d.computed ? d.value(r, f) : (r.cf || {})[f.id]; } catch (e) { v = null; } return { value: v == null ? null : v, format: fmtOf(f) }; }
    return { value: r[key] == null ? null : r[key], format: "text" };
  }
  const blank = v => v == null || v === "" || (Array.isArray(v) && !v.length) || (v === false);
  /** Set a property value on an object (normalised by the property's format; relations keep both sides in step) and save. @returns {boolean} */
  function setVal(coll, id, propId, v) {
    const rw = row(id) || (coll === "pages" && live(id) ? { coll, rec: live(id) } : null); const f = prop(propId); if (!rw || !f) return false;
    if (PROP_TYPES[f.type] && PROP_TYPES[f.type].computed) return false;
    if (!live(propId) && BP(propId)) propRec(propId);
    const cf = Object.assign({}, rw.rec.cf || {}); if (blank(v)) delete cf[propId]; else cf[propId] = v;
    patchRec(rw.coll, rw.rec.id, { cf }); return true;
  }
  /** The properties an object shows, in order: its type's, then its own (lprops), then any other library property it holds a value for. */
  function propsOf(rec, coll) {
    const t = type((coll === "pages" && rec.tplType) || typeIdOf(rec, coll)); const out = []; // a template shows the properties of the type it is for
    const add = id => { if (id && !out.includes(id) && prop(id)) out.push(id); };
    (t ? t.props : []).forEach(add); (rec.lprops || []).forEach(add);
    Object.keys(rec.cf || {}).forEach(id => { const r = live(id); if (r && r.otype === "prop") add(id); });
    return out;
  }
  /** The rows of a query record (set): its source types and conditions, live. */
  function setRows(rec) {
    const q = (rec && rec.query) || {}; const now = Date.now();
    return M.query(objects().filter(rw => rw.id !== (rec && rec.id)), q, val, now);
  }

  /* ================================================================ creating objects and changing type */
  function tplBody(tid, ttl, id) { const t = AFP.get(tid); if (!t) return null; try { return NoteTemplates.core.expand(t.body || "", { date: new Date(Date.now()), title: ttl, id }).marked; } catch (e) { return String(t.body || ""); } }
  /** Create an object of a type (o: {title, tplId, open, parentId, task}) → row. The type's default template (or o.tplId)
   * gives its body and property values. */
  function createObject(typeId, o = {}) {
    const t = type(typeId) || type("page"); const ttl = String(o.title || "").trim().slice(0, 300);
    const tid = o.tplId !== undefined ? o.tplId : t.tplId; const tpl = tid ? AFP.get(tid) : null;
    const cf = tpl && tpl.cf ? JSON.parse(JSON.stringify(tpl.cf)) : null;
    let rw;
    if (t.id === "project") { const p = createProject({ name: ttl || LX("nav.newProject", "New project") }); rw = { id: p.id, coll: "projects", rec: p }; }
    else if (t.layout === "task") {
      const f = Object.assign({ title: ttl || LX("afd.untitled", "Untitled") }, o.task || {});
      if (t.id !== "task") f.typeId = t.id; if (t.plane && t.plane !== "*") f.projectId = t.plane;
      const tk = createTask(f); const patch = {}; if (cf) patch.cf = cf; if (tpl) patch.notes = tplBody(tid, ttl, tk.id) || "";
      if (Object.keys(patch).length) updateTask(tk.id, patch);
      rw = { id: tk.id, coll: "tasks", rec: S.tasks[tk.id] };
    } else if (t.layout === "set" || t.layout === "collection") {
      const r = newRec(t.layout, { title: ttl || (t.layout === "set" ? IT("newSet", "New query") : LX("dx.org.newColl", "New collection")), icon: "", members: [], views: [{ id: newId(), kind: "grid", title: IT("v.grid", "Grid") }], query: t.layout === "set" ? { types: o.types || [], conds: [] } : undefined, typeId: t.builtin ? undefined : t.id });
      if (r.query === undefined) delete r.query; if (r.typeId === undefined) delete r.typeId; rw = { id: r.id, coll: "pages", rec: r };
    } else {
      const p = AFP.create({ title: ttl, parentId: o.parentId || null });
      const patch = {}; if (!t.builtin || t.id !== "page") patch.typeId = t.id; if (cf) patch.cf = cf; if (tpl) { patch.body = tplBody(tid, ttl, p.id) || ""; if (tpl.icon) patch.icon = tpl.icon; if (tpl.cover) patch.cover = JSON.parse(JSON.stringify(tpl.cover)); if (tpl.lprops) patch.lprops = tpl.lprops.slice(); }
      if (Object.keys(patch).length) AFP.update(p.id, patch);
      rw = { id: p.id, coll: "pages", rec: AFP.get(p.id) };
    }
    if (o.open) go(route(rw));
    return rw;
  }
  /** Change an object's type, keeping its title, text, icon, property values and links. Between page and task kinds the
   * record moves collection under the same id (so links, collections and relations still find it). → the new row. */
  function changeType(coll, id, typeId) {
    const rw = row(id); const t = type(typeId); if (!rw || !t) return null;
    const want = collOfType(t); const tv = t.id === "task" || t.id === "page" ? null : t.id;
    if (want === rw.coll || (rw.coll === "pages" && want === "pages")) {
      if (rw.coll === "projects") return rw;
      if (rw.coll === "pages" && (t.layout === "set" || t.layout === "collection") !== !!(rw.rec.otype === "set" || rw.rec.otype === "collection")) { toast(IT("noConvert", "This object can't change to that type.")); return null; }
      patchRec(rw.coll, id, { typeId: tv, cf: rw.rec.cf }); if (t.plane && t.plane !== "*" && rw.coll === "tasks" && rw.rec.projectId !== t.plane) updateTask(id, { projectId: t.plane });
      return row(id);
    }
    if (rw.coll === "projects" || want === "projects" || rw.rec.otype) { toast(IT("noConvert", "This object can't change to that type.")); return null; }
    const r = rw.rec; const keep = { id, cf: r.cf ? Object.assign({}, r.cf) : undefined, lprops: r.lprops, icon: r.icon, createdAt: r.createdAt, createdBy: r.createdBy, typeId: tv || undefined };
    Object.keys(keep).forEach(k => { if (keep[k] === undefined) delete keep[k]; });
    let out;
    if (want === "tasks") {
      const tk = { id, title: AFP.titleOf(r) === LX("afd.untitled", "Untitled") && !r.title ? "" : r.title || "", notes: r.body || "", status: "inbox", tags: [], contexts: [], steps: [], attachments: [] };
      Object.assign(tk, keep); if (t.plane && t.plane !== "*") tk.projectId = t.plane;
      PagesStore.remove(id); const made = createTask(tk); out = { id: made.id, coll: "tasks", rec: S.tasks[made.id] };
    } else {
      const pg = Object.assign({ title: r.title || "", body: r.notes || "", parentId: null, order: Date.now(), cover: null, full: false, locked: false, favorite: false, updatedAt: Date.now(), deletedAt: null }, keep);
      if (r.workspaceId) pg.workspaceId = r.workspaceId;
      purgeTask(id); PagesStore.save(pg); const made = pg;
      out = { id: made.id, coll: "pages", rec: AFP.get(made.id) };
    }
    scheduleRender(); sideSoon(); return out;
  }
  /** "Use as template": a copy of the object among the templates, tied to its type (tplType). */
  function useAsTemplate(coll, id) {
    const rw = row(id); if (!rw || rw.coll === "projects") return null;
    const box = NoteTemplates.tplBox(); const r = rw.rec;
    const p = AFP.create({ title: title(rw), parentId: box.id });
    AFP.update(p.id, { body: rw.coll === "tasks" ? r.notes || "" : r.body || "", icon: r.icon || "", cf: r.cf ? JSON.parse(JSON.stringify(r.cf)) : undefined, tplType: typeIdOf(r, rw.coll) });
    return AFP.get(p.id);
  }
  const templatesOf = typeId => (NoteTemplates.templates() || []).filter(p => (p.tplType || "page") === typeId);

  /* ================================================================ lazy UI */
  let uiP = null;
  /** The UI parts, loaded on first use: objects-ui.js (panel, modals, library, type pages) first, then the views,
   * dates and graph parts (they extend OMUI). */
  const PARTS = ["js/objects/objects-views.js", "js/objects/objects-dates.js", "js/objects/objects-graph.js"];
  /** Load a script by address. @returns {Promise<void>} */
  const loadJs = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error(src)); document.head.appendChild(s); });
  /** Load the objects UI (the html tag js/core/html-tag.js, js/objects/objects-ui.js and its parts) once. @returns {Promise<object>} OMUI */
  function ui() {
    if (globalThis.OMUI && globalThis.OMUI.ready) return Promise.resolve(globalThis.OMUI);
    if (!uiP) uiP = lzSrc("js/core/html-tag.js").then(() => loadJs("js/objects/objects-ui.js")).then(() => Promise.allSettled(PARTS.map(loadJs))).then(() => { if (!globalThis.OMUI) throw new Error("objects-ui"); globalThis.OMUI.ready = true; return globalThis.OMUI; }, e => { uiP = null; throw e; });
    return uiP;
  }
  /** A "Loading…" body that loads the objects UI and re-renders. */
  const loading = () => { ui().then(() => renderBody(), () => toast(IT("loadFail", "That part of Trellis didn't load. Try again."))); return `<p class="muted om-loading" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`; };
  const viaUI = (fn, ...a) => ui().then(U => U[fn](...a));

  /* ---------- routes (bodies in objects-ui.js) ---------- */
  ROUTES.push(r => {
    r = String(r || ""); let m;
    if (r === "library" || r === "library-types" || r === "library-props") return { kind: "om-lib", tab: r === "library" ? "objects" : r.slice(8), title: IT("library", "Library"), noQuickAdd: true, wide: true, headKey: "om-lib-" + r };
    if ((m = /^type-(.+)$/.exec(r))) { const t = type(m[1]); if (!t) return null; return { kind: "om-type", typeId: t.id, title: `${t.icon} ${t.name}`, noQuickAdd: true, wide: true, headKey: "om-type" + t.id + t.name + t.icon }; }
    if ((m = /^set-(.+)$/.exec(r))) { const s = live(m[1]); if (!s || s.otype !== "set") return null; return { kind: "om-set", setId: s.id, title: s.title || IT("newSet", "New query"), noQuickAdd: true, wide: true, headKey: "om-set" + s.id + s.title }; }
    if (r === "files") return { kind: "om-files", title: LX("om.g.files", "Files"), noQuickAdd: true, wide: true, headKey: "om-files" };
    if ((m = /^file-(.+)$/.exec(r))) return { kind: "om-file", attId: m[1], title: LX("afe.slash.file", "File"), noQuickAdd: true, wide: true, headKey: "om-file" + m[1] };
    if ((m = /^date-(\d{4}-\d{2}-\d{2})$/.exec(r))) return { kind: "om-date", day: m[1], title: fmtDate ? fmtDate(m[1]) : m[1], noQuickAdd: true, headKey: "om-date" + m[1] };
    return null;
  });
  const UI = () => (globalThis.OMUI && globalThis.OMUI.ready ? globalThis.OMUI : null);
  ["om-lib", "om-type", "om-set", "om-date"].forEach(k => { BODY[k] = m => (UI() ? UI().body(m) : loading()); });
  /* Files as objects: the library (route files) and file pages (file-<attachment id>) are files.js, loaded on first use */
  let foP = null;
  const FU = () => { try { return FilesUI; } catch (e) { return null; } };
  /** Load the file objects (lib/fileobj.js, the html tag js/core/html-tag.js, js/objects/files.js) once. @returns {Promise<object>} */
  const files = () => foP || (foP = loadFi().then(() => lzSrc("js/core/html-tag.js")).then(() => loadJs("js/objects/files.js")).then(() => FU() || Promise.reject(new Error("files")), e => { foP = null; throw e; }));
  ["om-files", "om-file"].forEach(k => { BODY[k] = m => { if (FU()) return FU().body(m); files().then(() => renderBody(), () => toast(IT("loadFail", "That part of Trellis didn't load. Try again."))); return `<p class="muted om-loading" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`; }; });
  AFTER.push(m => { if (m && (m.kind === "om-files" || m.kind === "om-file")) files().then(U => U.after(m)); });
  AFTER.push(m => { if (UI()) UI().after(m); else if (document.querySelector("[data-om-coll],[data-om-feat]")) ui().then(U => U.after(m)); fillPanels(); });

  /* ---------- the type chip and property panel on pages and task pages, and in the task drawer ---------- */
  const chipHTML = (rec, coll) => { const t = type(typeIdOf(rec, coll)); return t ? `<button type="button" class="btn sm om-typechip" data-act="om-type-pick" data-coll="${coll}" data-id="${esc(rec.id)}" aria-haspopup="dialog" title="${esc(IT("changeType", "Change type"))}">${esc(t.icon)} ${esc(t.name)}</button>` : ""; };
  /* A description under the title (Anytype: "Show description"): the built-in Description property as one line of text,
     on when the object asks for it (showDesc) or its type does by default. */
  const descOn = (rec, coll) => (rec.showDesc != null ? !!rec.showDesc : !!(typeRecPeek(typeIdOf(rec, coll)) || {}).showDesc);
  /** The description field under an object's title (where its type shows descriptions). */
  const descHTML = (rec, coll) => { if (!descOn(rec, coll)) return ""; const d = prop("sp-desc"); return d ? `<div class="om-desc"><input class="ctl om-descin" data-act-change="om-desc" data-coll="${coll}" data-id="${esc(rec.id)}" value="${esc((rec.cf || {})[d.id] || "")}" placeholder="${esc(IT("descPh", "Add a description"))}" aria-label="${esc(IT("bp.desc", "Description"))}" maxlength="500"></div>` : ""; };
  // featured properties under the title (FULL-ANYTYPE 131; objects-ui.js featModal / fillFeat)
  const featOf = W.featOf = (rec, coll) => (Array.isArray(rec.featured) ? rec.featured : (typeRecPeek(typeIdOf(rec, coll)) || {}).featured || []).filter(id => prop(id));
  /** The banner on a type's template page. */
  const tplBar = rec => (rec.tplType ? `<div class="banner om-tplbar">${ic("copy")}<span>${esc(IT("tplEditing", "You are editing a template of {type}. Property values set here are copied into each new object.", { type: (type(rec.tplType) || {}).name || "" }))}</span></div>` : "");
  AFP.headExtras.push((rec, coll) => { if (rec.deletedAt) return ""; return `${tplBar(rec)}${descHTML(rec, coll)}${featOf(rec, coll).length ? `<ul class="om-feat" data-om-feat="${coll}:${esc(rec.id)}"></ul>` : ""}<div class="om-head" data-om-head="${coll}:${esc(rec.id)}">${chipHTML(rec, coll)}<button type="button" class="btn sm afp-ghost om-addprop" data-act="om-prop-add" data-coll="${coll}" data-id="${esc(rec.id)}">${ic("plus")}${esc(IT("addProp", "Add property"))}</button><button type="button" class="icon-btn sm" data-act="om-feat-pick" data-coll="${coll}" data-id="${esc(rec.id)}" title="${esc(IT("feat"))}" aria-label="${esc(IT("feat"))}">${ic("star")}</button><span class="sp"></span><button type="button" class="btn sm afp-ghost" data-act="om-graph-local" data-v="${esc(rec.id)}" title="${esc(LX("zk.local", "Local graph"))}">${ic("zkgraph")}<span class="om-hide-sm">${esc(LX("zk.local", "Local graph"))}</span></button></div><div class="om-props" data-om-props="${coll}:${esc(rec.id)}"></div>`; });
  DRAWER_SECTIONS.push(t => { if (t.deletedAt) return ""; setTimeout(fillPanels, 0); return `<div class="om-drawer"><div class="om-head" data-om-head="tasks:${esc(t.id)}">${chipHTML(t, "tasks")}<button type="button" class="btn sm afp-ghost om-addprop" data-act="om-prop-add" data-coll="tasks" data-id="${esc(t.id)}">${ic("plus")}${esc(IT("addProp", "Add property"))}</button></div><div class="om-props" data-om-props="tasks:${esc(t.id)}" data-drawer="1"></div></div>`; });
  /** Fill every property panel on screen (pages, task pages, the drawer) with the object's properties, loading the UI when one has any. */
  function fillPanels() {
    const els = [...document.querySelectorAll("[data-om-props]")]; if (!els.length) return;
    const need = els.filter(el => { const [coll, id] = el.dataset.omProps.split(":"); const rec = coll === "tasks" ? S.tasks[id] : live(id); return rec && propsOf(rec, coll).filter(p => !(el.dataset.drawer && coll === "tasks" && (AF.fieldsOf(S.projects[rec.projectId]) || []).some(f => f.id === p))).length; });
    els.forEach(el => { if (!need.includes(el)) el.innerHTML = ""; });
    if (need.length) ui().then(U => need.forEach(el => { if (el.isConnected) U.fillPanel(el); }));
  }
  W.fillPanels = fillPanels;

  /* ---------- layouts: the type's layout (or the object's own), width and title alignment on pages ---------- */
  /** The layout an object shows: its own (page.layout) or its type's. */
  const layoutOf = (rec, coll) => (rec && M.LAYOUTS.includes(rec.layout) ? rec.layout : (type(typeIdOf(rec, coll)) || {}).layout || "basic");
  /** Apply each open page's layout (basic, profile, note, task) as a data attribute, and its header extras. */
  function applyLayouts() {
    document.querySelectorAll("#viewBody article.afp-doc[data-afp-page]").forEach(a => {
      const p = live(a.dataset.afpPage); if (!p) return; const lay = layoutOf(p, "pages");
      if (a.dataset.omLayout !== lay) a.dataset.omLayout = lay;
      const w = Math.round(+p.width || 0); a.style.maxWidth = w >= 480 && w <= 1600 && !p.full ? w + "px" : "";
      if (["left", "center", "right"].includes(p.align)) a.dataset.omAlign = p.align; else delete a.dataset.omAlign;
    });
  }
  AFTER.push(applyLayouts);
  /* ---------- actions that open UI ---------- */
  Object.assign(ACT, {
    "om-type-pick": (el, e, c) => viaUI("typePicker", el.dataset.coll, el.dataset.id),
    "om-prop-add": el => viaUI("addPropModal", el.dataset.coll, el.dataset.id),
    "om-feat-pick": el => viaUI("featModal", el.dataset.coll, el.dataset.id),
    "om-new-type": () => viaUI("newTypeModal"),
    "om-new-object": el => viaUI("newObjectModal", el && el.dataset ? el.dataset.v : null),
    "om-graph-local": (el, e, c) => { S.ui.omG = Object.assign({}, S.ui.omG || {}, { center: c.v || el.dataset.v }); go("graph"); },
    "om-tpl-use": (el, e, c) => { closeModal(); const coll = el.dataset.coll || "pages"; const p = useAsTemplate(coll, c.v); if (p) toast(IT("tplMade", "Saved as a template of {type}.", { type: (type(p.tplType) || {}).name || "" })); },
    "om-home": (el, e, c) => { closeModal(); setHome(el.dataset.route || ""); },
    "om-widget-add": el => viaUI("widgetModal", el && el.dataset ? el.dataset.v : null),
    "om-layout": (el, e, c) => { closeModal(); viaUI("layoutModal", c.v); },
    "om-related": (el, e, c) => { closeModal(); viaUI("relatedModal", c.v || (curObj() || {}).id); },
  });
  function setHome(r) { if (!r) return; setSetting("homeRoute", r); toast(IT("homeSet", "This is now your homepage.")); }
  ACT["om-desc"] = el => { const d = prop("sp-desc"); if (d) setVal(el.dataset.coll, el.dataset.id, d.id, el.value.trim().slice(0, 500)); };
  ACT["om-desc-tg"] = (el, e, c) => { closeModal(); const rw = row(c.v); if (!rw || rw.coll === "projects") return; patchRec(rw.coll, rw.id, { showDesc: !descOn(rw.rec, rw.coll) }); scheduleRender(); };
  AFP.moreItems.push((p, b) => b("om-desc-tg", "edit", descOn(p, "pages") ? IT("descHide", "Hide description") : IT("descShow", "Show description")));
  /* The default object type: Ctrl+N (and the palette's "New object") makes one of it, from its default template, and opens it. */
  const defType = () => { const t = type(S.settings.omDefaultType || "page"); return t && t.id !== "project" ? t : type("page"); };
  /** Create an object of the default type and open it. */
  function newDefault() { const t = defType(); const rw = createObject(t.id, { open: true }); if (rw && rw.coll === "tasks" && S.route !== "taskpage-" + rw.id) go("taskpage-" + rw.id); return rw; }
  document.addEventListener("keydown", e => {
    if (!e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || e.code !== "KeyN" || e.defaultPrevented) return;
    const tg = e.target; if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
    const mw = document.getElementById("modalWrap"); if (mw && !mw.hidden) return;
    e.preventDefault(); newDefault();
  });
  SETTINGS_SECTIONS.push({ id: "om-deftype", title: () => IT("defType", "Default object type"), html: () => `<p class="muted">${esc(IT("defTypeSub", "Ctrl+N and New object make an object of this type, from its default template."))}</p><select class="ctl" data-act-change="om-deftype" aria-label="${esc(IT("defType", "Default object type"))}">${types({ noPlane: true }).filter(t => t.id !== "project").map(t => `<option value="${esc(t.id)}" ${defType().id === t.id ? "selected" : ""}>${esc(t.icon + " " + t.name)}</option>`).join("")}</select>` });
  try { SETTINGS_CATEGORY_OF["om-deftype"] = "general"; } catch (e) { /* older settings layout */ }
  ACT["om-deftype"] = (el, e, c) => { const t = type(el.value || (c && c.v)); if (!t) return; setSetting("omDefaultType", t.id); if (!el.value) { toast(IT("defTypeSet", "New objects are now {type}.", { type: t.name })); renderBody(); } };
  AFP.moreItems.push((p, b) => `<button type="button" class="choice" data-act="om-type-pick" data-coll="pages" data-id="${esc(p.id)}">${ic("tag")}<span>${esc(IT("changeType", "Change type"))}…</span></button>` + b("om-tpl-use", "copy", IT("useTpl", "Use as template")) + `<button type="button" class="choice" data-act="om-home" data-route="page-${esc(p.id)}">${ic("home")}<span>${esc(IT("setHome", "Set as homepage"))}</span></button>` + `<button type="button" class="choice" data-act="om-widget-add" data-v="${esc(p.id)}">${ic("plus")}<span>${esc(IT("addWidget", "Add to sidebar as a widget"))}</span></button>` + b("om-layout", "afpwide", IT("layoutWidth", "Layout, width and alignment…")) + b("om-related", "link", IT("related", "Related objects")));

  /* ---------- palette, slash menu ---------- */
  const curObj = () => { const r = String(S.route || ""); let m; if ((m = /^page-(.+)$/.exec(r))) return row(m[1]); if ((m = /^taskpage-(.+)$/.exec(r))) return row(m[1]); if ((m = /^(?:set|coll)-(.+)$/.exec(r))) return row(m[1]); return null; };
  /* Ctrl+K commands (PALETTE_PROVIDERS, js/core/ui-base.js) */
  PALETTE_PROVIDERS.push(() => [
    { group: "Create", label: () => IT("palNewType", "New object type"), run: () => setTimeout(() => viaUI("newTypeModal"), 0) },
    { group: "Create", label: () => IT("palNewObj", "New object…"), run: () => setTimeout(() => viaUI("newObjectModal", null), 0) },
    { group: "Create", label: () => IT("palNewDef", "New {type}", { type: defType().name }), hint: "Ctrl+N", run: () => newDefault() },
    { group: "Create", label: () => IT("palNewSet", "New query (set)"), run: () => createObject("set", { open: true }) },
    { group: "Navigate", label: () => IT("palLibrary", "Library: all objects"), run: () => go("library") },
    { group: "Navigate", label: () => IT("palTypes", "Library: types"), run: () => go("library-types") },
    { group: "Navigate", label: () => IT("palProps", "Library: properties"), run: () => go("library-props") },
    { group: "Navigate", label: () => IT("palFiles", "Library: files"), run: () => go("files") },
    { group: "Navigate", label: () => IT("palGraph", "Graph of all objects"), run: () => { S.ui.omG = Object.assign({}, S.ui.omG || {}, { center: null }); go("graph"); } },
    { group: "Navigate", label: () => IT("palToday", "Today's date page"), run: () => go("date-" + today()) },
    { group: "Contextual", label: () => { if (!curObj()) throw new Error("none"); return IT("changeType", "Change type") + "…"; }, run: () => { const rw = curObj(); if (rw) setTimeout(() => viaUI("typePicker", rw.coll, rw.id), 0); } },
    { group: "Contextual", label: () => { const rw = curObj(); if (!rw || rw.coll === "projects") throw new Error("none"); return IT("useTpl", "Use as template"); }, run: () => { const rw = curObj(); if (rw) { const p = useAsTemplate(rw.coll, rw.id); if (p) toast(IT("tplMade", "Saved as a template of {type}.", { type: (type(p.tplType) || {}).name || "" })); } } },
    { group: "Contextual", label: () => { if (!curObj()) throw new Error("none"); return IT("setHome", "Set as homepage"); }, run: () => setHome(S.route) },
    { group: "Contextual", label: () => { if (!curObj()) throw new Error("none"); return IT("related", "Related objects"); }, run: () => { const rw = curObj(); if (rw) setTimeout(() => viaUI("relatedModal", rw.id), 0); } },
  ]);

  /** Register a slash item "New <type>" for each type (not projects). */
  function regSlash() {
    if (!globalThis.AFE || !AFE.registerSlash) return;
    types({ noPlane: true }).filter(t => t.id !== "project").forEach(t => AFE.registerSlash({ id: "om-type-" + t.id, label: () => { const x = type(t.id); return IT("slashNew", "New {type}", { type: x ? x.name : t.name }); }, keywords: "object type new " + t.name.toLowerCase() + " " + (t.plural || "").toLowerCase(), icon: t.icon, run: st => slashCreate(st, t.id) }));
  }
  /** Slash "New <type>": create the object and insert a mention of it at the caret. */
  function slashCreate(st, typeId) {
    if (!type(typeId)) { toast(IT("typeGone", "That type no longer exists.")); return; }
    const rw = createObject(typeId, { title: type(typeId).name });
    const md = rw.coll === "pages" && !rw.rec.otype ? `[[page:${rw.id}|${title(rw).replace(/[\]|]/g, " ")}]]` : `[${title(rw).replace(/[[\]]/g, " ")}](#${route(rw)})`;
    try { AFE.insertHTML(st, AFE.mdToHtml(md)); AFE.commit(st); } catch (e) { console.error(e); }
  }
  W.regSlash = regSlash;

  /* ================================================================ widgets (sidebar + Home: one list, settings.homeWidgets) */
  const wlist = () => (Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets : []).filter(w => w && w.ref);
  const STYLES = ["link", "list", "compact", "tree"];
  /** The objects a widget's object lists: a query's rows, a collection's members, a type's objects, a page's links. */
  function widgetItems(ref) {
    let m;
    if ((m = /^type:(.+)$/.exec(ref))) return objects().filter(rw => typeIdOf(rw.rec, rw.coll) === m[1]);
    if (ref === "recent") return objects().filter(rw => rw.coll !== "projects").sort((a, b) => (b.rec.updatedAt || 0) - (a.rec.updatedAt || 0)).slice(0, 12);
    if (ref === "favs") return objects().filter(rw => rw.rec.favorite || rw.rec.pageFav);
    const rw = row(ref); if (!rw) return [];
    if (rw.rec.otype === "set") return setRows(rw.rec);
    if (rw.rec.otype === "collection") return (rw.rec.members || []).map(row).filter(Boolean);
    if (rw.coll === "projects") return all().filter(t => t.projectId === rw.id && isOpen(t)).map(t => ({ id: t.id, coll: "tasks", rec: t }));
    return M.links(rw.coll === "tasks" ? rw.rec.notes : rw.rec.body).map(row).filter(Boolean);
  }
  /** A sidebar widget reference (type:…, set:…, recent, favourites, …) → {label, icon, route}, or null when gone. */
  function refLabel(ref) {
    let m; if ((m = /^type:(.+)$/.exec(ref))) { const t = type(m[1]); return t ? { label: t.plural || t.name, icon: t.icon, route: "type-" + t.id } : null; }
    if (ref === "recent") return { label: IT("w.recent", "Recently edited"), icon: "🕘", route: "library" };
    if (ref === "favs") return { label: LX("afp.favs", "Favourites"), icon: "⭐", route: "library" };
    const rw = row(ref); return rw ? { label: title(rw), icon: icon(rw), route: route(rw) } : null;
  }
  /** One object entry in a sidebar widget. */
  const navItem = (rw, depth, wid) => `<button class="nav om-wi" data-act="nav" data-route="${esc(route(rw))}" style="--om-d:${depth || 0}">${AFP.iconHTML(icon(rw))}<span class="t">${esc(title(rw))}</span></button>`;
  /** A sidebar widget: its heading and objects as a list, tree or count (with move / style / remove in edit mode). */
  function widgetSide(w, edit) {
    const L = refLabel(w.ref); if (!L) return "";
    const style = STYLES.includes(w.style) ? w.style : "list";
    const open = !(S.ui.omWFold || {})[w.id];
    const tools = edit ? `<span class="om-wtools"><select class="ctl sm" data-act-change="om-w-style" data-v="${esc(w.id)}" aria-label="${esc(IT("wStyle", "Widget style"))}">${STYLES.map(s => `<option value="${s}" ${s === style ? "selected" : ""}>${esc(IT("ws." + s, s))}</option>`).join("")}</select><button class="icon-btn sm" data-act="om-w-move" data-v="${esc(w.id)}" data-d="-1" aria-label="${esc(LX("afd.moveUp", "Move up"))}">↑</button><button class="icon-btn sm" data-act="om-w-move" data-v="${esc(w.id)}" data-d="1" aria-label="${esc(LX("afd.moveDown", "Move down"))}">↓</button><button class="icon-btn sm" data-act="om-w-del" data-v="${esc(w.id)}" aria-label="${esc(IT("wRemove", "Remove widget"))}">${ic("x")}</button></span>` : "";
    const head = `<div class="om-wh"><button class="nav om-wt" data-act="nav" data-route="${esc(L.route)}">${AFP.iconHTML(L.icon)}<span class="t">${esc(L.label)}</span></button>${style === "link" ? "" : `<button class="icon-btn sm om-wfold" data-act="om-w-fold" data-v="${esc(w.id)}" aria-expanded="${open}" aria-label="${esc(IT("wFold", "Show or hide the objects"))}">${open ? "▾" : "▸"}</button>`}</div>${tools}`;
    if (style === "link" || !open) return `<div class="om-w om-w-${style}" data-om-w="${esc(w.id)}">${head}</div>`;
    const items = widgetItems(w.ref); const lim = style === "compact" ? 10 : 6;
    let body;
    if (style === "tree") { const tr = S.ui.omTree || {}; body = items.slice(0, 8).map(rw => { const kids = tr[w.id + ":" + rw.id] ? widgetItems(rw.id).slice(0, 8) : []; return `<div class="om-trow"><button class="icon-btn sm om-tx" data-act="om-w-tree" data-v="${esc(w.id + ":" + rw.id)}" aria-expanded="${!!tr[w.id + ":" + rw.id]}" aria-label="${esc(IT("wExpand", "Expand {name}", { name: title(rw) }))}">${tr[w.id + ":" + rw.id] ? "▾" : "▸"}</button>${navItem(rw, 0)}</div>${kids.map(k => navItem(k, 1)).join("")}`; }).join(""); }
    else body = items.slice(0, lim).map(rw => navItem(rw, 0)).join("");
    return `<div class="om-w om-w-${style}" data-om-w="${esc(w.id)}">${head}<div class="om-wb">${body || `<div class="area-name">${esc(IT("wEmpty", "Nothing here yet"))}</div>`}${items.length > lim ? `<button class="nav om-wmore" data-act="nav" data-route="${esc(L.route)}"><span class="t">${esc(IT("wMore", "{count} more", { count: items.length - lim }))}</span></button>` : ""}</div></div>`;
  }
  /** The sidebar's Library group: Library, the widgets and the edit toggle. */
  function sideHTML() {
    const edit = !!S.ui.omWEdit;
    const inner = `<button class="nav ${S.route === "library" ? "on" : ""}" data-act="nav" data-route="library"><span class="afp-nic">${ic("list")}</span><span class="t">${esc(IT("allObjects", "All objects"))}</span></button>`
      + `<button class="nav ${S.route === "library-types" ? "on" : ""}" data-act="nav" data-route="library-types"><span class="afp-nic">${ic("tag")}</span><span class="t">${esc(IT("types", "Types"))}</span></button>`
      + `<button class="nav ${S.route === "files" ? "on" : ""}" data-act="nav" data-route="files"><span class="afp-nic">${ic("clip")}</span><span class="t">${esc(LX("om.g.files", "Files"))}</span></button>`
      + `<button class="nav ${S.route === "graph" ? "on" : ""}" data-act="nav" data-route="graph"><span class="afp-nic">${ic("zkgraph")}</span><span class="t">${esc(LX("dx.em.graph", "Graph"))}</span></button>`
      + wlist().filter(w => w.side !== false && (w.on !== false || edit)).map(w => widgetSide(w, edit)).join("");
    const tools = `<button data-act="om-widget-add" aria-label="${esc(IT("addWidgetShort", "Add a widget"))}" title="${esc(IT("addWidgetShort", "Add a widget"))}">${ic("plus")}</button><button data-act="om-w-edit" aria-pressed="${edit}" aria-label="${esc(IT("editWidgets", "Edit widgets"))}" title="${esc(IT("editWidgets", "Edit widgets"))}">${ic("edit")}</button>`;
    return navGroupHTML("om-side", IT("objects", "Objects"), inner, tools);
  }
  /** Put or refresh the Library group in the sidebar (redrawn only when it changed). */
  function ensureSide() {
    const side = document.getElementById("side"); if (!side) return;
    const cur = side.querySelector('[data-nav-group="om-side"]'); const h = sideHTML(); const sig = h.length + ":" + S.route + ":" + JSON.stringify(wlist().map(w => w.id));
    if (cur && cur.dataset.sig === sig && cur.dataset.h === String(hashS(h))) return;
    const tpl = document.createElement("template"); tpl.innerHTML = h; const el = tpl.content.firstElementChild; if (!el) return; el.dataset.sig = sig; el.dataset.h = String(hashS(h));
    if (cur) cur.replaceWith(el); else { const a = side.querySelector('[data-nav-group="dxo-org"]') || side.querySelector('[data-nav-group="afp-pages"]') || side.querySelector('[data-nav-group="projects"]'); if (a) a.after(el); else side.appendChild(el); }
  }
  const hashS = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; };
  let sideT = null; function sideSoon() { clearTimeout(sideT); sideT = setTimeout(ensureSide, 60); }
  W.ensureSide = ensureSide;
  let mo = null;
  AFTER.push(() => { ensureSide(); const side = document.getElementById("side"); if (side && !mo) { mo = new MutationObserver(() => { if (!side.querySelector('[data-nav-group="om-side"]')) ensureSide(); }); mo.observe(side, { childList: true }); } });
  /** Save the sidebar widgets into the home widgets setting (merged into the Plane home order when that is in use). */
  function saveW(list) { const rest = (Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets : []).filter(w => !w || !w.ref); setSetting("homeWidgets", PLH.layout ? orderMerge(list) : rest.concat(list)); ensureSide(); }
  /** Keep built-in Home widgets where they are; object widgets in the order given. */
  function orderMerge(list) { const all0 = (Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets : []).filter(w => w && (!w.ref || list.some(x => x.id === w.id))); let k = 0; const res = all0.map(w => (w.ref ? list[k++] : w)); list.slice(k).forEach(w => res.push(w)); return res; }
  /** Add a sidebar widget for a reference. @returns {object|null} the widget */
  function addWidget(ref, style = "list") { if (!refLabel(ref)) return null; const w = { id: "ow" + newId(), on: true, ref, style: STYLES.includes(style) ? style : "list", side: true }; saveW(wlist().concat([w])); return w; }
  Object.assign(ACT, {
    "om-w-edit": () => { S.ui.omWEdit = !S.ui.omWEdit; ensureSide(); },
    "om-w-fold": (el, e, c) => { S.ui.omWFold = Object.assign({}, S.ui.omWFold, { [c.v]: !(S.ui.omWFold || {})[c.v] }); ensureSide(); },
    "om-w-tree": (el, e, c) => { S.ui.omTree = Object.assign({}, S.ui.omTree, { [c.v]: !(S.ui.omTree || {})[c.v] }); ensureSide(); },
    "om-w-style": el => { const l = wlist(); const w = l.find(x => x.id === el.dataset.v); if (w) { w.style = STYLES.includes(el.value) ? el.value : "list"; saveW(l); } },
    "om-w-del": (el, e, c) => saveW(wlist().filter(w => w.id !== c.v)),
    "om-w-move": (el, e, c) => { const l = wlist(); const i = l.findIndex(w => w.id === c.v); const j = i + Number(el.dataset.d); if (i < 0 || j < 0 || j >= l.length) return; const [w] = l.splice(i, 1); l.splice(j, 0, w); saveW(l); },
  });
  /* Home (js/plane/home-analytics.js): object widgets are Home widgets too */
  PLH.kinds.push(w => (w && w.ref && refLabel(w.ref) ? { title: () => refLabel(w.ref).label, html: () => { const items = widgetItems(w.ref).slice(0, 8); return items.length ? `<div class="list">${items.map(rw => `<div class="row" data-act="nav" data-route="${esc(route(rw))}"><div class="row-main"><div class="row-title">${AFP.iconHTML(icon(rw))} ${esc(title(rw))}</div><div class="row-meta"><span>${esc((type(typeIdOf(rw.rec, rw.coll)) || {}).name || "")}</span></div></div></div>`).join("")}</div>` : `<p class="muted">${esc(IT("wEmpty", "Nothing here yet"))}</p>`; } } : null));

  /* ---------- start: migration, slash items ---------- */
  let started = false;
  AFTER.push(() => { if (started || !S.ready) return; started = true; setTimeout(() => { try { migrate(); regSlash(); } catch (e) { console.error(e); } }, 0); });

  addStyle(`
  .om-head{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0 2px}.om-head .sp{flex:1}.om-typechip{font-weight:600}
  .om-props:empty{display:none}.om-props{margin:4px 0 10px}
  .om-drawer{display:flex;flex-direction:column;gap:6px}
  .om-w{margin:2px 0}.om-wh{display:flex;align-items:center}.om-wh .om-wt{flex:1;min-width:0;font-weight:600}.om-wb .nav{padding-left:calc(14px + var(--om-d,0) * 14px)}
  .om-w-compact .om-wb .nav{min-height:24px;padding-top:1px;padding-bottom:1px;font-size:.92em}.om-w-compact .om-wb .nav .afp-nic,.om-w-compact .om-wb .nav img{display:none}
  .om-trow{display:flex;align-items:center}.om-trow .nav{flex:1;min-width:0;padding-left:2px}.om-tx{flex:0 0 auto}
  .om-wtools{display:flex;gap:2px;align-items:center;padding:0 6px 4px}.om-wtools .ctl.sm{width:auto;max-width:100%}
  .om-chip{display:inline-flex;align-items:center;gap:3px}.om-bad{text-decoration:underline wavy var(--danger, #c33)}
  @media (max-width:560px){.om-hide-sm{display:none}}
  .afp-doc[data-om-layout="profile"] .afp-head{align-items:center;text-align:center}.afp-doc[data-om-layout="profile"] .afp-icon-big{border-radius:50%;width:96px;height:96px;display:flex;align-items:center;justify-content:center;background:var(--surface);align-self:center;overflow:hidden}.afp-doc[data-om-layout="profile"] .afp-title{text-align:center}
  .afp-doc[data-om-layout="note"] .afp-title{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none}.afp-doc[data-om-layout="note"] .afp-addrow{display:none}
  .afp-doc[data-om-layout="bookmark"] .om-props{border-left:3px solid var(--accent);padding-left:8px}
  .afp-doc[data-om-align="center"] .afp-title{text-align:center}.afp-doc[data-om-align="right"] .afp-title{text-align:right}
  `);
  /* File objects in pickers and search (FULL-ANYTYPE gap 3): the file index (lib/fileobj.js) loads on the first call;
     until it has loaded fileList() is empty, and an open search is drawn again once it has. */
  let fiP = null, fiC = null;
  const FI = () => { try { return FileObj; } catch (e) { return null; } };
  const loadFi = () => fiP || (fiP = FI() ? Promise.resolve() : loadJs("lib/fileobj.js").catch(e => { fiP = null; throw e; }));
  if (globalThis.document && typeof Store === "object" && Store && Store.on) { Store.on("change", () => { fiC = null; }); }
  /** The open workspace's file objects [{id (attachment id), name, kind, type}], newest first. */
  function fileList() {
    const F = FI(); if (!F) { if (!fiP) loadFi().then(() => { if (S.search) try { renderBody(); } catch (e) { /* no view */ } }, () => {}); return []; }
    if (!fiC) fiC = F.index({ tasks: S.tasks, projects: S.projects, pages: Store.all("pages") });
    let ws = "default"; try { ws = OrgWs.multi() ? OrgWs.active() || "default" : null; } catch (e) { ws = null; }
    return fiC.filter(e => !ws || e.ws === ws).slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  }
  /* the search page lists the file objects whose name has every plain word of the search (fields such as tag: are left to
     the notes and tasks search) */
  if (globalThis.Layers && Layers.add) Layers.add("body:search", (a, inner) => {
    const html = inner(a);
    try {
      const ws = String(S.search || "").toLowerCase().split(/\s+/).filter(w => w && !/[:"/()]/.test(w) && !/^-/.test(w) && w !== "or"); if (!ws.length) return html;
      const hits = fileList().filter(f => ws.every(w => f.name.toLowerCase().includes(w))).slice(0, 20); if (!hits.length) return html;
      return html + `<div class="group om-fsearch"><div class="group-h">${esc(LX("om.btp.file", "Files"))}</div><div class="list">${hits.map(f => `<button type="button" class="row om-frow" data-act="nav" data-route="file-${esc(f.id)}"><span aria-hidden="true">📎</span><span class="row-title">${esc(f.name)}</span></button>`).join("")}</div></div>`;
    } catch (e) { return html; }
  });
  return Object.assign(W, { fileList, loadFiles: () => files(), types, type, typeIdOf, collOfType, typeRec, createType, updateType, removeType, props, prop, propRec, asField, createProp, updateProp, removeProp, propsOf, val, setVal, objects, row, title, icon, route, patchRec,
    setRows, typeRecPeek, defType, newDefault, descOn, createObject, changeType, layoutOf, useAsTemplate, templatesOf, migrate, ui, loading, live, recsOf, newRec, writeRec, widgetItems, refLabel, addWidget, wlist, saveW, STYLES, setHome, who, okType, curObj });
})();
try { module.exports = OM; } catch (e) { /* browser */ }
