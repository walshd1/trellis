/* Fixture for app/test/html-tag.smoke.js (HT-80): js/objects/objects-views.js exactly as it was before its markup moved to the html tag
 * (hand-escaped template literals); the test runs it in the same page after the current file and requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Views over any objects (object-model wave, item 3; prefix om): grid with inline editing, list, gallery, kanban (drag a card to
 * change the value), calendar, timeline, graph; per view: conditions, sorts, visible properties, group / date / start / end
 * property, default template. Also queries (set-<id>: source types and conditions, live), the library's objects tab and the views
 * of collections (coll-<id>, js/notes/docs-org.js). Part of the object-model UI: js/objects/objects-ui.js loads first and OM.ui()
 * loads this file with it, on first use. Tests: test/objects.smoke.js (OBJ-xx). */
"use strict";
(() => {
  const U = OMUI;
  const { M, IT, ld, sv, ico, fdate, keyLabel, keyFormat, kindLabel, keysFor, typeOpts } = U.h;
  /* ================================================================ owners of views */
  const libState = () => Object.assign({ views: null, viewId: null, types: [] }, ld("om-lib-v1", {}));
  /** A new view of a kind (grid by default) with its default title. */
  const defView = kind => ({ id: newId(), kind: kind || "grid", title: IT("v." + (kind || "grid"), { grid: "Grid", list: "List", gallery: "Gallery", kanban: "Kanban", calendar: "Calendar", timeline: "Timeline", graph: "Graph" }[kind || "grid"]) });
  const KINDS = ["grid", "list", "gallery", "kanban", "calendar", "timeline", "graph"];
  /** An owner: {key, views, viewId, rows(), save(views, viewId), typeIds, newType, add(rowId)?}. */
  function owner(key) {
    const [kind, id] = String(key).split(/:(.*)/s);
    if (kind === "lib") {
      const st = libState();
      return { key, views: st.views && st.views.length ? st.views : [Object.assign(defView("grid"), { id: "lib-grid", cols: ["title", "type", "modified"] })], viewId: st.viewId, typeIds: st.types, newType: st.types[0] || "page",
        rows: () => OM.objects().filter(rw => !st.types.length || st.types.includes(OM.typeIdOf(rw.rec, rw.coll))), save: (views, viewId) => sv("om-lib-v1", Object.assign(libState(), { views, viewId })) };
    }
    if (kind === "type") {
      const t = OM.type(id); if (!t) return null; const local = !!t.plane || id === "project";
      const views = local ? ld("om-tv-" + id, null) : t.views;
      return { key, views: views && views.length ? views : [Object.assign(defView("grid"), { id: "t-grid" })], viewId: local ? ld("om-tv-" + id + "-v", null) : (t.rec && t.rec.viewId) || null, typeIds: [id], newType: id,
        rows: () => OM.objects().filter(rw => OM.typeIdOf(rw.rec, rw.coll) === id),
        save: (vs, vid) => { if (local) { sv("om-tv-" + id, vs); sv("om-tv-" + id + "-v", vid); renderBody(); } else OM.updateType(id, { views: vs, viewId: vid }); } };
    }
    const r = OM.live(id); if (!r) return null;
    if (kind === "set") return { key, rec: r, views: r.views && r.views.length ? r.views : [defView("grid")], viewId: r.viewId, typeIds: (r.query && r.query.types) || [], newType: ((r.query && r.query.types) || [])[0] || "page", rows: () => OM.setRows(r), save: (vs, vid) => OM.patchRec("pages", id, { views: vs, viewId: vid }) };
    if (kind === "coll") return { key, rec: r, views: r.views && r.views.length ? r.views : [defView("grid")], viewId: r.viewId, typeIds: [], newType: "page", rows: () => (r.members || []).map(OM.row).filter(Boolean), save: (vs, vid) => OM.patchRec("pages", id, { views: vs, viewId: vid }), add: rid => { const c = OM.live(id); if (c && !(c.members || []).includes(rid)) OM.patchRec("pages", id, { members: (c.members || []).concat([rid]) }); } };
    return null;
  }
  const curView = o => o.views.find(v => v.id === o.viewId) || o.views[0];
  function saveView(o, v) { const vs = o.views.map(x => (x.id === v.id ? v : x)); if (!vs.some(x => x.id === v.id)) vs.push(v); o.save(vs, v.id); }
  /** The rows a view shows: the source's rows filtered by its conditions and sorted by its sorts. */
  function viewRows(o, v) {
    const rows = M.query(o.rows(), { conds: v.conds || [] }, OM.val, Date.now());
    return M.sortRows(rows, v.sorts || [], OM.val, cmpVals);
  }
  /** Compare two property values for sorting (lists by length, numbers, dates, text with the locale). */
  function cmpVals(a, b, f) {
    if (Array.isArray(a) || Array.isArray(b)) return (a || []).length - (b || []).length;
    if (typeof a === "number" && typeof b === "number") return a - b;
    if (typeof a === "boolean" || typeof b === "boolean") return (a ? 1 : 0) - (b ? 1 : 0);
    return String(a).localeCompare(String(b), undefined, { numeric: true });
  }
  /** Columns of a view: its own list, else name + type + the types' properties (up to 6) + last edited. */
  function cols(o, v) {
    if (Array.isArray(v.cols) && v.cols.length) return v.cols.filter(k => k === "title" || M.SYS_KEYS.includes(k) || OM.prop(String(k).slice(3)));
    const ps = keysFor(o.typeIds).filter(k => k.startsWith("cf:")).slice(0, 6);
    return ["title", "type"].concat(ps, ["modified"]);
  }

  /* ================================================================ cells */
  function cell(rw, key) {
    const r = rw.rec;
    if (key === "title") return `<button type="button" class="om-open" data-act="nav" data-route="${esc(OM.route(rw))}">${ico(OM.icon(rw))}<span>${esc(OM.title(rw))}</span></button>`;
    if (key === "type") { const t = OM.type(OM.typeIdOf(r, rw.coll)); return t ? `<span class="om-tchip">${esc(t.icon)} ${esc(t.name)}</span>` : ""; }
    if (key === "kind") return esc(kindLabel(rw.coll));
    if (key === "created" || key === "modified") return esc(fdate(OM.val(rw, key).value));
    if (key === "createdBy" || key === "modifiedBy") return esc(OM.who(OM.val(rw, key).value));
    if (key === "due") { const d = OM.val(rw, "due").value; return d ? esc(fdate(d)) : ""; }
    if (key === "done") return OM.val(rw, "done").value ? ic("check") : "";
    if (key === "tags") return (r.tags || []).map(t => `<span class="m-label">#${esc(t)}</span>`).join(" ");
    const f = OM.prop(String(key).slice(3)); if (!f) return ""; const d = PROP_TYPES[f.type];
    try { return d ? d.render(r, f) : esc(String((r.cf || {})[f.id] || "")); } catch (e) { return ""; }
  }
  const INLINE = ["text", "number", "date", "url", "email", "phone"];

  /* ================================================================ views */
  function viewsHTML(key) {
    const o = owner(key); if (!o) return "";
    const v = curView(o); const rows = viewRows(o, v); const ok = esc(key);
    const tabs = o.views.map(x => `<button type="button" class="om-vtab ${x.id === v.id ? "on" : ""}" data-act="om-v-pick" data-o="${ok}" data-v="${esc(x.id)}" ${x.id === v.id ? 'aria-current="true"' : ""}>${ic(({ grid: "table", list: "list", gallery: "afpcover", kanban: "board", calendar: "today", timeline: "gantt", graph: "zkgraph" })[x.kind] || "list")}<span>${esc(x.title || x.kind)}</span></button>`).join("");
    const add = `<select class="ctl sm om-vadd" data-act-change="om-v-add" data-o="${ok}" aria-label="${esc(LX("plx.addView", "Add a view"))}"><option value="">${esc(LX("plx.addView", "Add a view"))}</option>${KINDS.map(k => `<option value="${k}">${esc(IT("v." + k, k))}</option>`).join("")}</select>`;
    const newBtn = v.kind === "graph" ? "" : `<button type="button" class="btn sm primary" data-act="om-v-new" data-o="${ok}">${ic("plus")}${esc(IT("new", "New"))}</button>`;
    let body;
    try { body = ({ grid: gridHTML, list: listHTML, gallery: galleryHTML, kanban: kanbanHTML, calendar: calHTML, timeline: timelineHTML, graph: graphViewHTML }[v.kind] || gridHTML)(o, v, rows); } catch (e) { console.error(e); body = ""; }
    return `<div class="om-views" data-om-views="${ok}"><div class="om-vbar"><div class="om-vtabs" role="group">${tabs}</div>${add}<span class="sp"></span><span class="muted om-count">${esc(IT("countN", "{count, plural, one {# object} other {# objects}}", { count: rows.length }))}</span>${newBtn}</div>${settingsHTML(o, v)}<div class="om-vbody om-v-${esc(v.kind)}">${body}</div></div>`;
  }
  /** A view's settings: kind, conditions, sorts, visible properties, group / date / start / end property and default template. */
  function settingsHTML(o, v) {
    const ok = esc(o.key), K = keysFor(o.typeIds); const kopt = (cur, list = K) => list.map(k => `<option value="${esc(k)}" ${k === cur ? "selected" : ""}>${esc(keyLabel(k))}</option>`).join("");
    const conds = (v.conds || []).map((c, i) => condRow(o.key, "v", c, i, K)).join("");
    const sorts = (v.sorts || []).map((s, i) => `<div class="om-crow"><select class="ctl sm" data-act-change="om-sort" data-o="${ok}" data-i="${i}" data-f="key">${kopt(s.key)}</select><select class="ctl sm" data-act-change="om-sort" data-o="${ok}" data-i="${i}" data-f="dir"><option value="asc" ${s.dir !== "desc" ? "selected" : ""}>${esc(IT("asc", "Ascending"))}</option><option value="desc" ${s.dir === "desc" ? "selected" : ""}>${esc(IT("desc", "Descending"))}</option></select><button type="button" class="icon-btn sm" data-act="om-sort-del" data-o="${ok}" data-i="${i}" aria-label="${esc(IT("removeSort", "Remove sort"))}">${ic("x")}</button></div>`).join("");
    const dateKeys = K.filter(k => ["date", "created", "modified"].includes(keyFormat(k)));
    const groupKeys = K.filter(k => ["select", "multi", "checkbox"].includes(keyFormat(k)) && k !== "tags").concat(["type"]).filter((k, i, a) => a.indexOf(k) === i);
    let kind = "";
    if (v.kind === "kanban") kind = `<label class="lbl">${esc(LX("afd.groupBy", "Group by"))} <select class="ctl sm" data-act-change="om-vset" data-o="${ok}" data-f="group">${kopt(v.group || "type", groupKeys)}</select></label>`;
    if (v.kind === "calendar") kind = `<label class="lbl">${esc(LX("afd.t.date", "Date"))} <select class="ctl sm" data-act-change="om-vset" data-o="${ok}" data-f="date">${kopt(v.date || dateKeys.find(k => k === "due") || "created", dateKeys)}</select></label>`;
    if (v.kind === "timeline") kind = `<label class="lbl">${esc(LX("dx.ed.p.start", "Start"))} <select class="ctl sm" data-act-change="om-vset" data-o="${ok}" data-f="start">${kopt(v.start || "created", dateKeys)}</select></label><label class="lbl">${esc(LX("edg.tpl.end", "End"))} <select class="ctl sm" data-act-change="om-vset" data-o="${ok}" data-f="end">${kopt(v.end || "due", dateKeys)}</select></label>`;
    const shown = v.kind === "gallery" || v.kind === "list" || v.kind === "kanban" ? (v.cardProps || []) : cols(o, v);
    const props = `<div class="om-shown" role="group" aria-label="${esc(IT("shownProps", "Shown properties"))}">${K.map(k => `<label class="chip"><input type="checkbox" data-act-change="om-vcol" data-o="${ok}" data-k="${esc(k)}" ${shown.includes(k) ? "checked" : ""}> ${esc(keyLabel(k))}</label>`).join("")}</div>`;
    const tpls = OM.templatesOf(o.newType);
    const tpl = `<label class="lbl">${esc(IT("viewTpl", "Template for new objects"))} <select class="ctl sm" data-act-change="om-vset" data-o="${ok}" data-f="tplId"><option value="">${esc(IT("typeDefault", "The type's default"))}</option>${tpls.map(t => `<option value="${esc(t.id)}" ${v.tplId === t.id ? "selected" : ""}>${esc(AFP.titleOf(t))}</option>`).join("")}</select></label>`;
    const open = (S.ui.omVset || {})[o.key];
    return `<details class="om-vset" ${open ? "open" : ""} data-o="${ok}"><summary data-act="om-vset-open" data-o="${ok}">${esc(IT("viewSettings", "View settings"))}${(v.conds || []).length ? ` · ${esc(IT("nFilters", "{count, plural, one {# filter} other {# filters}}", { count: v.conds.length }))}` : ""}</summary>
      <div class="om-vgrid"><label class="lbl">${esc(IT("viewName", "View name"))} <input class="ctl sm" value="${esc(v.title || "")}" data-act-change="om-vset" data-o="${ok}" data-f="title" maxlength="60"></label>${kind}${tpl}
      <span class="hstack"><button type="button" class="btn sm" data-act="om-v-dup" data-o="${ok}">${esc(LX("w12u.dupView", "Duplicate view"))}</button>${o.views.length > 1 ? `<button type="button" class="btn sm danger" data-act="om-v-del" data-o="${ok}">${esc(IT("delView", "Delete view"))}</button>` : ""}</span></div>
      <div class="om-sec-t">${esc(LX("nav.filters", "Filters"))}</div>${conds}<button type="button" class="btn sm" data-act="om-cond-add" data-o="${ok}" data-w="v">${ic("plus")}${esc(IT("addFilter", "Add a filter"))}</button>
      <div class="om-sec-t">${esc(IT("sorts", "Sorts"))}</div>${sorts}<button type="button" class="btn sm" data-act="om-sort-add" data-o="${ok}">${ic("plus")}${esc(IT("addSort", "Add a sort"))}</button>
      <div class="om-sec-t">${esc(IT("shownProps", "Shown properties"))}</div>${props}</details>`;
  }
  /** Labels of the condition operators (is, is not, contains, is empty, before / after …). */
  const OPL = () => ({ is: LX("vx.fbIs", "is"), isnot: LX("vx.fbIsNot", "is not"), has: LX("vx.fbContains", "contains"), nothas: IT("op.nothas", "does not contain"), empty: IT("op.empty", "is empty"), notempty: IT("op.notempty", "is not empty"), "=": "=", "!=": "≠", ">": ">", "<": "<", ">=": "≥", "<=": "≤", on: IT("op.on", "is on"), before: IT("op.before", "is before"), after: IT("op.after", "is after"), within: IT("op.within", "within days"), any: LX("vx.fbAnyOf", "has any of"), all: IT("op.all", "has all of"), none: LX("vx.fbNoneOf", "has none of"), checked: IT("op.checked", "is checked"), unchecked: IT("op.unchecked", "is not checked") });
  /** One condition row: w "v" (a view's filters) or "q" (a query's source conditions). */
  function condRow(key, w, c, i, K) {
    const ok = esc(key); const fmt = keyFormat(c.key); const ops = M.OPS(fmt); const A = `data-o="${ok}" data-w="${w}" data-i="${i}"`;
    let val = "";
    if (!["empty", "notempty", "checked", "unchecked"].includes(c.op)) {
      const cur = Array.isArray(c.v) ? c.v[0] : c.v;
      if (c.key === "type") val = `<select class="ctl sm" data-act-change="om-cond" ${A} data-f="v">${typeOpts(cur)}</select>`;
      else if (c.key === "kind") val = `<select class="ctl sm" data-act-change="om-cond" ${A} data-f="v">${["pages", "tasks", "projects"].map(k => `<option value="${k}" ${cur === k ? "selected" : ""}>${esc(kindLabel(k))}</option>`).join("")}</select>`;
      else if (fmt === "select" || fmt === "multi") { const f = OM.prop(String(c.key).slice(3)); val = `<select class="ctl sm" data-act-change="om-cond" ${A} data-f="v"><option value=""></option>${((f && f.options) || []).map(x => `<option value="${esc(x.id)}" ${cur === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>`; }
      else if (fmt === "object") { const f = OM.prop(String(c.key).slice(3)); val = `<select class="ctl sm" data-act-change="om-cond" ${A} data-f="v"><option value=""></option>${OM.objects().filter(rw => OM.okType(f, rw)).slice(0, 300).map(rw => `<option value="${esc(rw.id)}" ${cur === rw.id ? "selected" : ""}>${esc(OM.title(rw))}</option>`).join("")}</select>`; }
      else val = `<input class="ctl sm" ${["date", "created", "modified"].includes(fmt) && c.op !== "within" ? 'type="date"' : fmt === "number" || c.op === "within" ? 'type="number"' : ""} value="${esc(c.v == null ? "" : c.v)}" data-act-change="om-cond" ${A} data-f="v" aria-label="${esc(LX("afd.chartValue", "Value"))}">`;
    }
    return `<div class="om-crow"><select class="ctl sm" data-act-change="om-cond" ${A} data-f="key" aria-label="${esc(LX("afd.rollTarget", "Property"))}">${K.map(k => `<option value="${esc(k)}" ${k === c.key ? "selected" : ""}>${esc(keyLabel(k))}</option>`).join("")}</select><select class="ctl sm" data-act-change="om-cond" ${A} data-f="op" aria-label="${esc(LX("vx.fbOp", "Condition"))}">${ops.map(x => `<option value="${esc(x)}" ${x === c.op ? "selected" : ""}>${esc(OPL()[x] || x)}</option>`).join("")}</select>${val}<button type="button" class="icon-btn sm" data-act="om-cond-del" ${A} aria-label="${esc(IT("removeFilter", "Remove filter"))}">${ic("x")}</button></div>`;
  }
  /** A grid view: a table with a column per visible property, cells editable in place. */
  function gridHTML(o, v, rows) {
    const cs = cols(o, v); const ok = esc(o.key);
    return `<div class="om-gridw"><table class="om-grid"><thead><tr>${cs.map(k => `<th scope="col" data-k="${esc(k)}">${esc(keyLabel(k))}</th>`).join("")}</tr></thead><tbody>${rows.slice(0, 500).map(rw => `<tr data-om-row="${esc(rw.id)}">${cs.map(k => `<td data-act="om-cell" data-o="${ok}" data-r="${esc(rw.id)}" data-k="${esc(k)}" class="om-c-${esc(keyFormat(k))}">${cell(rw, k)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${rows.length ? "" : `<p class="muted">${esc(IT("noObjects", "No objects here yet."))}</p>`}`;
  }
  /** The property chips of a card or list row (every key but the title). */
  const propsLine = (rw, ks) => ks.filter(k => k !== "title").map(k => { const h = cell(rw, k); return h ? `<span class="om-pchip" title="${esc(keyLabel(k))}">${h}</span>` : ""; }).join("");
  /** A list view: a row per object with its icon, title and property chips. */
  function listHTML(o, v, rows) {
    const ks = v.cardProps && v.cardProps.length ? v.cardProps : ["type", "modified"];
    return rows.length ? `<div class="list om-list">${rows.slice(0, 500).map(rw => `<div class="row om-lrow" data-om-row="${esc(rw.id)}"><div class="row-main"><div class="row-title">${cell(rw, "title")}</div><div class="row-meta">${propsLine(rw, ks)}</div></div></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noObjects", "No objects here yet."))}</p>`;
  }
  /** A gallery view: cards with cover, icon, title and property chips. */
  function galleryHTML(o, v, rows) {
    const ks = v.cardProps && v.cardProps.length ? v.cardProps : ["type"];
    return rows.length ? `<div class="om-gallery">${rows.slice(0, 300).map(rw => { const cov = rw.rec.cover ? AFP.coverCSS(rw.rec.cover) : ""; return `<div class="card om-card" data-om-row="${esc(rw.id)}"><div class="om-cover" ${cov ? `style="${cov}"` : ""}>${cov ? "" : `<span class="om-bigico">${ico(OM.icon(rw))}</span>`}</div><div class="om-cardb">${cell(rw, "title")}<div class="om-cardp">${propsLine(rw, ks)}</div></div></div>`; }).join("")}</div>` : `<p class="muted">${esc(IT("noObjects", "No objects here yet."))}</p>`;
  }
  /** Kanban columns for a group key: [{id, label}] and the column values of a row. */
  function groupsOf(key, rows) {
    const fmt = keyFormat(key);
    if (key === "type") { const ids = []; rows.forEach(rw => { const t = OM.typeIdOf(rw.rec, rw.coll); if (!ids.includes(t)) ids.push(t); }); return ids.map(id => ({ id, label: ((OM.type(id) || {}).icon || "") + " " + ((OM.type(id) || {}).name || id) })); }
    if (key === "done" || fmt === "checkbox") return [{ id: "1", label: LX("afd.yes", "Yes") }, { id: "", label: LX("edg.tpl.no", "No") }];
    const f = OM.prop(String(key).slice(3)); return [{ id: "", label: IT("noValue", "No value") }].concat(((f && f.options) || []).map(x => ({ id: x.id, label: x.name, color: x.color })));
  }
  /** The kanban column keys an object falls in for a property (type, a checkbox, select options, or the empty column). */
  function colOf(rw, key) { const x = OM.val(rw, key); if (key === "type") return [String(x.value)]; if (key === "done" || x.format === "checkbox") return [x.value ? "1" : ""]; const v = x.value; return Array.isArray(v) ? (v.length ? v.map(String) : [""]) : [v == null ? "" : String(v)]; }
  /** A kanban view grouped by a property, cards draggable between columns (which changes the value). */
  function kanbanHTML(o, v, rows) {
    const key = v.group || "type"; const gs = groupsOf(key, rows); const ks = v.cardProps || []; const ok = esc(o.key);
    return `<div class="om-board">${gs.map(g => { const items = rows.filter(rw => colOf(rw, key).includes(g.id)); return `<section class="om-col" data-om-col="${esc(g.id)}" data-o="${ok}" aria-label="${esc(g.label)}"><div class="om-colh">${g.color ? `<i class="pl-dot" style="background:${esc(safeColor(g.color, "#888"))}"></i>` : ""}<b>${esc(g.label)}</b><span class="muted">${items.length}</span></div>${items.slice(0, 200).map(rw => `<div class="card om-kcard" draggable="true" data-om-card="${esc(rw.id)}" data-o="${ok}">${cell(rw, "title")}<div class="om-cardp">${propsLine(rw, ks)}</div><select class="ctl sm om-kmove" data-act-change="om-kmove" data-o="${ok}" data-r="${esc(rw.id)}" aria-label="${esc(IT("moveTo", "Move to"))}">${gs.map(x => `<option value="${esc(x.id)}" ${x.id === g.id ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select></div>`).join("")}</section>`; }).join("")}</div>`;
  }
  /** Set a row's value for a group key (kanban drop): type → change type; select / checkbox → the value. */
  function applyGroup(rw, key, to) {
    if (key === "type") return !!OM.changeType(rw.coll, rw.id, to);
    if (key === "done") { if (rw.coll === "tasks" && (!isOpen(rw.rec)) !== (to === "1")) toggleDone(rw.id); return true; }
    const f = OM.prop(String(key).slice(3)); if (!f) return false;
    if (f.type === "checkbox") return OM.setVal(rw.coll, rw.id, f.id, to === "1");
    if (f.type === "multi") { const cur = ((rw.rec.cf || {})[f.id] || []).filter(x => x !== to); return OM.setVal(rw.coll, rw.id, f.id, to ? [to].concat(cur) : []); }
    return OM.setVal(rw.coll, rw.id, f.id, to || null);
  }
  /** A calendar view of a month by a date property (due for task sources, else created). */
  function calHTML(o, v, rows) {
    const key = v.date || (keysFor(o.typeIds).includes("due") && rows.some(r => r.coll === "tasks") ? "due" : "created"); const ok = esc(o.key);
    const cal = S.ui.omCal = S.ui.omCal || {}; const ym = cal[o.key] || today().slice(0, 7);
    const first = parseYmd(ym + "-01"); const ws = calWeekStart(); const lead = (first.getDay() - ws + 7) % 7; const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const by = {}; rows.forEach(rw => { const d = M.ymdOf(OM.val(rw, key).value, Date.now()); if (d && d.slice(0, 7) === ym) (by[d] = by[d] || []).push(rw); });
    const wd = [...Array(7)].map((_, k) => new Date(2024, 0, 7 + ((k + ws) % 7)).toLocaleDateString(undefined, { weekday: "short" }));
    let cells = ""; for (let k = 0; k < lead; k++) cells += `<div class="om-cald out"></div>`;
    for (let d = 1; d <= days; d++) { const k = ym + "-" + String(d).padStart(2, "0"); const its = by[k] || []; cells += `<div class="om-cald ${k === today() ? "now" : ""}" data-day="${k}"><button type="button" class="om-caln" data-act="nav" data-route="date-${k}" aria-label="${esc(fmtDate(k))}">${d}</button>${its.slice(0, 4).map(rw => `<button type="button" class="om-calt" data-act="nav" data-route="${esc(OM.route(rw))}">${esc(OM.title(rw))}</button>`).join("")}${its.length > 4 ? `<span class="muted">+${its.length - 4}</span>` : ""}</div>`; }
    return `<div class="om-cal"><div class="om-calh"><button type="button" class="icon-btn sm" data-act="om-cal" data-o="${ok}" data-v="-1" aria-label="${esc(LX("afd.prevMonth", "Previous month"))}">‹</button><b>${esc(first.toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</b><button type="button" class="icon-btn sm" data-act="om-cal" data-o="${ok}" data-v="1" aria-label="${esc(LX("afd.nextMonth", "Next month"))}">›</button></div><div class="om-calg">${wd.map(x => `<div class="om-calw">${esc(x)}</div>`).join("")}${cells}</div></div>`;
  }
  /** A timeline view: a bar per object from its start to its end property. */
  function timelineHTML(o, v, rows) {
    const sk = v.start || "created", ek = v.end || "due"; const now = Date.now();
    const items = rows.map(rw => { const a = M.ymdOf(OM.val(rw, sk).value, now), b = M.ymdOf(OM.val(rw, ek).value, now) || a; return a || b ? { rw, a: a || b, b: b < (a || b) ? a || b : b } : null; }).filter(Boolean).sort((x, y) => (x.a < y.a ? -1 : 1));
    if (!items.length) return `<p class="muted">${esc(IT("noDates", "No objects with these dates."))}</p>`;
    const lo = items.reduce((m, x) => (x.a < m ? x.a : m), items[0].a), hi = items.reduce((m, x) => (x.b > m ? x.b : m), items[0].b);
    const dn = s => Math.round(parseYmd(s).getTime() / 864e5); const span = Math.max(1, dn(hi) - dn(lo) + 1);
    return `<div class="om-tl"><div class="om-tlh"><span>${esc(fdate(lo))}</span><span>${esc(fdate(hi))}</span></div>${items.slice(0, 300).map(x => { const l = (dn(x.a) - dn(lo)) / span * 100, w = Math.max(1.5, (dn(x.b) - dn(x.a) + 1) / span * 100); return `<div class="om-tlr"><div class="om-tll">${cell(x.rw, "title")}</div><div class="om-tlt"><span class="om-tlbar" style="left:${l.toFixed(2)}%;width:${Math.min(100 - l, w).toFixed(2)}%" title="${esc(fdate(x.a) + " → " + fdate(x.b))}"></span></div></div>`; }).join("")}</div>`;
  }
  /** A graph view: a card that opens the global graph limited to these objects. */
  function graphViewHTML(o, v, rows) {
    return `<div class="card om-gview"><p>${esc(IT("graphView", "These {count, plural, one {# object} other {# objects}} and the links between them, on the graph.", { count: rows.length }))}</p><button type="button" class="btn primary" data-act="om-v-graph" data-o="${esc(o.key)}">${ic("zkgraph")}${esc(IT("openGraph", "Open the graph"))}</button></div>`;
  }

  /* ---------- view actions ---------- */
  const O = el => owner(el.dataset.o);
  /** An ACT handler factory: fn edits a copy of the view of the element's source, which is saved unless fn returns false. */
  const withV = fn => (el, e, c) => { const o = O(el); if (!o) return; const v = JSON.parse(JSON.stringify(curView(o))); if (fn(o, v, el, e, c) !== false) { saveView(o, v); refresh(el.dataset.o); } };
  /** Re-render the views of an owner in place (collection pages) or the whole body. */
  function refresh(key) { const box = document.querySelector(`[data-om-coll]`); if (box && key && key.startsWith("coll:")) { box.innerHTML = viewsHTML(key); return; } renderBody(); }
  Object.assign(ACT, {
    "om-v-pick": (el, e, c) => { const o = O(el); if (o) { o.save(o.views, c.v); refresh(el.dataset.o); } },
    "om-v-add": el => { const o = O(el); if (!o || !el.value) return; const v = defView(el.value); o.save(o.views.concat([v]), v.id); refresh(el.dataset.o); },
    "om-v-dup": el => { const o = O(el); if (!o) return; const v = Object.assign(JSON.parse(JSON.stringify(curView(o))), { id: newId() }); v.title = LX("afp.copyOf", "{title} (copy)", { title: v.title || "" }); o.save(o.views.concat([v]), v.id); refresh(el.dataset.o); },
    "om-v-del": el => { const o = O(el); if (!o || o.views.length < 2) return; const v = curView(o); const vs = o.views.filter(x => x.id !== v.id); o.save(vs, vs[0].id); refresh(el.dataset.o); },
    "om-vset-open": el => { setTimeout(() => { const d = el.closest("details"); S.ui.omVset = Object.assign({}, S.ui.omVset, { [el.dataset.o]: !!(d && d.open) }); }, 0); },
    "om-vset": withV((o, v, el) => { const f = el.dataset.f; if (!["title", "group", "date", "start", "end", "tplId"].includes(f)) return false; v[f] = f === "title" ? el.value.trim().slice(0, 60) : el.value || null; }),
    "om-vcol": withV((o, v, el) => { const k = el.dataset.k; const field = v.kind === "gallery" || v.kind === "list" || v.kind === "kanban" ? "cardProps" : "cols"; const cur = field === "cols" ? cols(o, v) : (v[field] || []); v[field] = el.checked ? cur.concat([k]).filter((x, i, a) => a.indexOf(x) === i) : cur.filter(x => x !== k); }),
    "om-cond-add": (el, e, c) => { if (el.dataset.w === "q") return qCond(el, cs => cs.concat([{ key: "title", op: "has", v: "" }])); withV((o, v) => { v.conds = (v.conds || []).concat([{ key: "title", op: "has", v: "" }]); })(el, e, c); },
    "om-cond-del": (el, e, c) => { const i = +el.dataset.i; if (el.dataset.w === "q") return qCond(el, cs => cs.filter((_, j) => j !== i)); withV((o, v) => { v.conds = (v.conds || []).filter((_, j) => j !== i); })(el, e, c); },
    "om-cond": (el, e, c) => {
      const i = +el.dataset.i, f = el.dataset.f;
      const upd = cs => cs.map((x, j) => { if (j !== i) return x; const y = Object.assign({}, x); if (f === "key") { y.key = el.value; y.op = M.OPS(keyFormat(el.value))[0]; y.v = ""; } else if (f === "op") y.op = el.value; else { const fm = keyFormat(y.key); y.v = fm === "number" || y.op === "within" ? (el.value === "" ? "" : +el.value) : ["select", "multi", "object"].includes(fm) || y.key === "type" || y.key === "kind" ? (el.value ? [el.value] : []) : el.value; } return y; });
      if (el.dataset.w === "q") return qCond(el, upd);
      withV((o, v) => { v.conds = upd(v.conds || []); })(el, e, c);
    },
    "om-sort-add": withV((o, v) => { v.sorts = (v.sorts || []).concat([{ key: "title", dir: "asc" }]); }),
    "om-sort-del": withV((o, v, el) => { v.sorts = (v.sorts || []).filter((_, j) => j !== +el.dataset.i); }),
    "om-sort": withV((o, v, el) => { const i = +el.dataset.i; v.sorts = (v.sorts || []).map((s, j) => (j === i ? Object.assign({}, s, { [el.dataset.f === "dir" ? "dir" : "key"]: el.value }) : s)); }),
    "om-cal": (el, e, c) => { const o = O(el); if (!o) return; const cal = S.ui.omCal = S.ui.omCal || {}; const d = parseYmd((cal[o.key] || today().slice(0, 7)) + "-01"); d.setMonth(d.getMonth() + +c.v); cal[o.key] = ymd(d).slice(0, 7); refresh(o.key); },
    "om-v-new": el => { const o = O(el); if (!o) return; const v = curView(o); const rw = OM.createObject(o.newType, { tplId: v.tplId || undefined }); if (o.add) o.add(rw.id); go(OM.route(rw)); },
    "om-v-graph": el => { S.ui.omG = Object.assign({}, S.ui.omG || {}, { only: el.dataset.o, center: null }); go("graph"); },
    "om-kmove": el => { const o = O(el); const rw = OM.row(el.dataset.r); if (!o || !rw) return; const v = curView(o); applyGroup(rw, v.group || "type", el.value); refresh(o.key); },
    "om-cell": (el, e) => { if (e && e.target && e.target.closest && e.target.closest("a,button,input,select")) return; cellEdit(el); },
  });
  /** Change a query's conditions through fn and save the query record. */
  function qCond(el, fn) { const o = O(el); if (!o || !o.rec) return; const q = Object.assign({ types: [], conds: [] }, o.rec.query || {}); q.conds = fn(q.conds || []); OM.patchRec("pages", o.rec.id, { query: q }); renderBody(); }
  /* inline grid editing */
  function cellEdit(td) {
    const rw = OM.row(td.dataset.r); const key = td.dataset.k; if (!rw) return;
    if (key === "title") return inlineInput(td, rw, key, OM.title(rw), "text");
    if (key === "done" && rw.coll === "tasks") { toggleDone(rw.id); return; }
    if (!key.startsWith("cf:")) return;
    const f = OM.prop(key.slice(3)); if (!f || (PROP_TYPES[f.type] && PROP_TYPES[f.type].computed)) return;
    if (f.type === "checkbox") { OM.setVal(rw.coll, rw.id, f.id, !(rw.rec.cf || {})[f.id]); return; }
    if (INLINE.includes(f.type)) return inlineInput(td, rw, key, (rw.rec.cf || {})[f.id], f.type === "date" ? (f.format && f.format.time ? "datetime-local" : "date") : f.type === "number" ? "number" : f.type === "email" ? "email" : f.type === "phone" ? "tel" : f.type === "url" ? "url" : "text");
    openModal(`<h2>${esc(f.name)}</h2><p class="sub">${esc(OM.title(rw))}</p><div class="om-props om-modal-props" data-om-props="${rw.coll}:${esc(rw.id)}" data-only="${esc(f.id)}"></div><div class="row-btns"><button class="btn primary" data-act="om-modal-done">${esc(LX("afd.done", "Done"))}</button></div>`);
    U.fillPanel(document.querySelector("#modalWrap [data-om-props]"));
  }
  /** Edit a grid cell in place with an input of type (text, number, date), saving on Enter or blur and cancelling on Escape. */
  function inlineInput(td, rw, key, v, type) {
    td.innerHTML = `<input class="ctl sm om-inl" type="${type}" data-om-inl="1" value="${esc(v == null ? "" : type === "datetime-local" && String(v).length === 10 ? v + "T09:00" : v)}" aria-label="${esc(keyLabel(key))}">`;
    const inp = td.firstElementChild; inp.focus(); if (inp.select && type === "text") inp.select();
    let done = false;
    const commit = keep => { if (done) return; done = true; if (keep) { const val = inp.value; if (key === "title") OM.patchRec(rw.coll, rw.id, rw.coll === "projects" ? { name: val.trim() || rw.rec.name } : { title: val.trim() }); else { const f = OM.prop(key.slice(3)); OM.setVal(rw.coll, rw.id, f.id, f.type === "number" ? (val === "" ? null : +val) : val.trim() || null); } } renderBody(); };
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); commit(true); } else if (e.key === "Escape") { e.preventDefault(); commit(false); } });
    inp.addEventListener("blur", () => commit(true));
  }
  /* kanban drag and drop */
  let dragId = null;
  document.addEventListener("dragstart", e => { const c = e.target && e.target.closest && e.target.closest("[data-om-card]"); if (!c) return; dragId = c.dataset.omCard; try { e.dataTransfer.setData("text/plain", "om:" + dragId); e.dataTransfer.effectAllowed = "move"; } catch (x) { /* old browser */ } });
  document.addEventListener("dragover", e => { if (!dragId) return; const col = e.target && e.target.closest && e.target.closest("[data-om-col]"); if (col) { e.preventDefault(); col.classList.add("om-over"); } });
  document.addEventListener("dragleave", e => { const col = e.target && e.target.closest && e.target.closest("[data-om-col]"); if (col) col.classList.remove("om-over"); });
  document.addEventListener("drop", e => { const col = e.target && e.target.closest && e.target.closest("[data-om-col]"); if (!col || !dragId) return; e.preventDefault(); const o = owner(col.dataset.o); const rw = OM.row(dragId); dragId = null; if (!o || !rw) return; applyGroup(rw, curView(o).group || "type", col.dataset.omCol); refresh(o.key); });
  document.addEventListener("dragend", () => { dragId = null; });

  /** A query's page (set-<id>): its source types and conditions, then its objects in its views. */
  function setBody(id) {
    const r = OM.live(id); if (!r) return ""; const q = Object.assign({ types: [], conds: [] }, r.query || {}); const K = keysFor(q.types);
    return `<div class="card om-thead"><div class="om-tgrid"><label class="om-icol">${esc(LX("afd.icon", "Icon"))}<input class="ctl om-icoin" value="${esc(r.icon || "")}" placeholder="🔎" maxlength="4" data-act-change="om-s-set" data-v="${esc(id)}" data-f="icon"></label><label class="om-grow">${esc(LX("afd.personPh", "Name"))}<input class="ctl" value="${esc(r.title || "")}" maxlength="200" data-act-change="om-s-set" data-v="${esc(id)}" data-f="title"></label></div>
      <div class="om-sec-t">${esc(IT("source", "Objects of these types (none: every type)"))}</div><div class="om-shown">${OM.types().map(t => `<label class="chip"><input type="checkbox" data-act-change="om-s-type" data-v="${esc(id)}" data-t="${esc(t.id)}" ${q.types.includes(t.id) ? "checked" : ""}> ${esc(t.icon + " " + t.name)}</label>`).join("")}</div>
      <div class="om-sec-t">${esc(LX("ix.lit.where", "Where"))} <select class="ctl sm" data-act-change="om-s-any" data-v="${esc(id)}" aria-label="${esc(LX("vx.fbMatch", "Match"))}"><option value="all" ${q.any ? "" : "selected"}>${esc(IT("matchAll", "all conditions hold"))}</option><option value="any" ${q.any ? "selected" : ""}>${esc(IT("matchAny", "any condition holds"))}</option></select></div>${(q.conds || []).map((c, i) => condRow("set:" + id, "q", c, i, K)).join("")}<button type="button" class="btn sm" data-act="om-cond-add" data-o="set:${esc(id)}" data-w="q">${ic("plus")}${esc(IT("addCond", "Add a condition"))}</button>
      <div class="hstack om-tacts"><button type="button" class="btn" data-act="om-home" data-route="set-${esc(id)}">${ic("home")}${esc(IT("setHome", "Set as homepage"))}</button><button type="button" class="btn" data-act="om-widget-add" data-v="${esc(id)}">${ic("plus")}${esc(IT("addWidget", "Add to sidebar as a widget"))}</button><button type="button" class="btn" data-act="om-s-coll" data-v="${esc(id)}">${ic("folder")}${esc(IT("toColl", "Turn into collection"))}</button><button type="button" class="btn danger" data-act="om-s-del" data-v="${esc(id)}">${ic("trash")}${esc(IT("delSet", "Delete query"))}</button></div></div>` + viewsHTML("set:" + id);
  }
  Object.assign(ACT, {
    "om-s-set": el => { const f = el.dataset.f; const v = f === "icon" ? [...el.value.trim()].slice(0, 2).join("") : el.value.trim().slice(0, 200); OM.patchRec("pages", el.dataset.v, { [f]: v }); invalidateHeader(); renderBody(); },
    "om-s-type": el => { const r = OM.live(el.dataset.v); if (!r) return; const q = Object.assign({ types: [], conds: [] }, r.query || {}); q.types = el.checked ? q.types.concat([el.dataset.t]) : q.types.filter(x => x !== el.dataset.t); OM.patchRec("pages", r.id, { query: q }); renderBody(); },
    "om-s-any": el => { const r = OM.live(el.dataset.v); if (!r) return; OM.patchRec("pages", r.id, { query: Object.assign({ types: [], conds: [] }, r.query || {}, { any: el.value === "any" }) }); renderBody(); },
    /* Turn a query into a collection: its current result is frozen as hand-picked members (same name, icon and views); the
       query goes, and Undo brings it back. Objects created later no longer join on their own. */
    "om-s-coll": el => {
      const r = OM.live(el.dataset.v); if (!r || r.otype !== "set") return;
      const snap = JSON.parse(JSON.stringify(r)); const members = OM.setRows(r).map(rw => rw.id);
      const c = OM.newRec("collection", { title: r.title || "", icon: r.icon || "", members, views: JSON.parse(JSON.stringify(r.views || [])), viewId: r.viewId });
      if (S.settings.homeRoute === "set-" + r.id) { setSetting("homeRoute", "page-" + c.id); }
      W9P.remove(r.id); go(OM.route({ id: c.id, coll: "pages", rec: c }));
      toast(IT("toCollDone", "Now a collection of {n} objects.", { n: members.length }), () => { W9P.remove(c.id); W9P.save(Object.assign(snap, { deletedAt: null, updatedAt: Date.now() })); go("set-" + snap.id); });
    },
    "om-s-del": el => { const r = OM.live(el.dataset.v); if (!r) return; if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.lastChild.textContent = LX("focus.savedConfirm", "Click again to delete"); return; } W9P.remove(r.id); go("library"); },
  });
  /* dates as objects */
  U.libObjects = () => {
    const st = libState();
    const chips = `<div class="om-tfilter" role="group" aria-label="${esc(IT("filterTypes", "Show types"))}">${OM.types().map(t => `<label class="chip"><input type="checkbox" data-act-change="om-lib-type" data-v="${esc(t.id)}" ${st.types.includes(t.id) ? "checked" : ""}> ${esc(t.icon + " " + t.name)}</label>`).join("")}</div>`;
    return `<div class="hstack om-bar"><button type="button" class="btn" data-act="om-new-object" data-v="${esc(st.types[0] || "page")}">${ic("plus")}${esc(IT("newObject", "New object"))}</button></div>` + chips + viewsHTML("lib:");
  };
  ACT["om-lib-type"] = el => { const st = libState(); st.types = el.checked ? st.types.concat([el.dataset.v]) : st.types.filter(x => x !== el.dataset.v); sv("om-lib-v1", st); renderBody(); };
  U.bodies["om-set"] = m => setBody(m.setId);
  U.afters.push(() => { document.querySelectorAll("[data-om-coll]").forEach(el => { if (el.dataset.filled !== "1") { el.innerHTML = viewsHTML("coll:" + el.dataset.omColl); el.dataset.filled = "1"; } }); });
  Object.assign(U, { viewsHTML, owner, applyGroup, viewRows, curView });

})();
