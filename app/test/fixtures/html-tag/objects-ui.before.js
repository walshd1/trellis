/* Fixture for app/test/html-tag.smoke.js (HT-79): js/objects/objects-ui.js exactly as it was before its markup moved to the html tag
 * (hand-escaped template literals); the test runs it in the same page after the current file and requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Object model UI (object-model wave; prefix om, strings om.*). Loaded on first use by js/objects/objects.js (OM.ui()), not at
 * start; the model, migration and routes stay in objects.js. Clean-room from the Anytype audit's gap list
 * (docs/benchmarks/FULL-ANYTYPE.md): behaviour only, no Anytype code.
 *  - Library (routes library, library-types, library-props): all objects with type filters and views; types; properties.
 *  - Type pages (type-<id>): icon, name, plural, layout, default template, properties, templates, and the type's objects.
 *  - The property panel of pages, task pages and the task drawer; editors per format; add a property (local or to the type).
 *  - Modals: change type, new type, new object, add property, property settings, widgets.
 * The views, queries, dates and the global graph are js/objects/objects-views.js, objects-dates.js and objects-graph.js, loaded
 * with it. State per device: localStorage om-lib-v1 (library views and type filter), om-tv-<typeId> (views of Plane types).
 * Globals: OMUI (U.h: helpers shared with the other objects files). Tests: test/objects.smoke.js (OBJ-xx), test/files.smoke.js, test/link-checks.test.js. */
"use strict";
const OMUI = (() => {
  const M = ObjModel; const IT = LXP("om.");
  const U = { test: {}, bodies: {} };
  const ld = lsGetJSON; // core.js
  const sv = lsSetJSON; // core.js (null removes the key)
  const OPT_COLORS = ["#8a8a85", "#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
  const ico = s => AFP.iconHTML(s);
  const dayOf = ms => M.dayOf(ms);
  const fdate = ms => (ms ? fmtDate(typeof ms === "number" ? dayOf(ms) : String(ms).slice(0, 10)) : "");
  /** A file chip's link: web links and files the browser can show safely (images, PDF, audio, video) open in a new tab; any
   * other uploaded file (a data: URL the page must not navigate to, e.g. CSV or HTML) downloads through om-file-dl. */
  /** "An existing file…": a Files property can hold a file object of the workspace (a link to its file page), not only uploads. */
  const filePickHTML = A => { const fs = OM.fileList().slice(0, 200); return fs.length ? `<select class="ctl sm om-filepick" ${A} data-act-change="om-file-pick" aria-label="${esc(IT("fileExisting", "Add an existing file"))}"><option value="">${esc(IT("fileExisting", "Add an existing file"))}…</option>${fs.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("")}</select>` : ""; };
  /** The link attributes of a Files property value: its file page, a download for a stored non-viewable file, else its address. */
  const fileLink = (x, A) => {
    if (x.file) return `href="#" data-act="nav" data-route="file-${esc(x.file)}"`; // an existing file object (FULL-ANYTYPE 10)
    const u = String(x.url || "");
    if (/^data:/i.test(u) && !/^data:(image\/(png|jpe?g|gif|webp|bmp|avif)|application\/pdf|audio\/[\w.+-]+|video\/[\w.+-]+)[;,]/i.test(u)) return `href="#" data-act="om-file-dl" ${A} data-v="${esc(x.id)}" download="${esc(x.name || "file")}"`;
    // a viewable upload (data: of the types above) opens as it is; any other address only through the link allow-list
    return `href="${esc(/^data:/i.test(u) ? u : safeUrl(u) || "#")}" target="_blank" rel="noopener"`;
  };
  /** A format's display name: PROP_TYPES labels are functions (localised at call time) or plain strings (some add-on formats). */
  const fmtLabel = f => { const l = PROP_TYPES[f] && PROP_TYPES[f].label; return (l && (l.call ? l() : String(l))) || f; };
  /** Labels of the built-in property keys every object has (name, type, kind, created, modified …). */
  const SYS = () => ({ title: LX("afd.personPh", "Name"), type: LX("dx.pub.colType", "Type"), kind: LX("w5u.frecKind", "Kind"), created: LX("dx.ed.p.created", "Created"), modified: LX("dx.ed.p.updated", "Last edited"), createdBy: IT("k.createdBy", "Created by"), modifiedBy: IT("k.modifiedBy", "Last edited by"), due: LX("vx.dueRange", "Due date"), done: LX("afd.done", "Done"), tags: LX("dx.ai.tags", "Tags") });
  const keyLabel = k => (String(k).startsWith("cf:") ? (OM.prop(k.slice(3)) || {}).name || "?" : SYS()[k] || k);
  const keyFormat = k => (String(k).startsWith("cf:") ? (OM.prop(k.slice(3)) || {}).type || "text" : M.SYS_FORMAT[k] || "text");
  const kindLabel = c => ({ pages: LX("afp.page", "Page"), tasks: LX("dx.org.k_task", "Task"), projects: LX("afp.project", "Project") })[c] || c;
  /** Keys a view can show / filter / sort for objects of these types (all library properties when none). */
  function keysFor(typeIds) {
    const ts = (typeIds || []).map(OM.type).filter(Boolean); const ps = new Set();
    if (ts.length) ts.forEach(t => t.props.forEach(p => ps.add(p))); else OM.props().forEach(f => ps.add(f.id));
    return M.SYS_KEYS.concat([...ps].filter(id => OM.prop(id)).map(id => "cf:" + id));
  }
  /** The <option>s of the object types (cur selected; o.noPlane leaves out Plane types, o.creatable the ones that cannot be created). */
  const typeOpts = (cur, o = {}) => OM.types({ noPlane: !!o.noPlane }).filter(t => !o.creatable || t.id !== "epic").map(t => `<option value="${esc(t.id)}" ${t.id === cur ? "selected" : ""}>${esc(t.icon + " " + t.name)}</option>`).join("");

  U.h = { M, IT, ld, sv, OPT_COLORS, ico, dayOf, fdate, fmtLabel, keyLabel, keyFormat, kindLabel, keysFor, typeOpts };
  ACT["om-modal-done"] = () => { closeModal(); renderBody(); };
  /* ================================================================ the property panel and editors */
  function editorHTML(coll, id, f, rec) {
    const v = (rec.cf || {})[f.id]; const A = `data-coll="${coll}" data-id="${esc(id)}" data-p="${esc(f.id)}"`; const d = PROP_TYPES[f.type] || {}; const lab = esc(f.name);
    if (d.computed) return `<span class="om-ro">${d.render(rec, f) || `<span class="muted">${esc(LX("afd.c.empty", "Empty"))}</span>`}</span>`;
    switch (f.type) {
      case "text": return `<input class="ctl sm" ${A} data-act-change="om-set" value="${esc(v == null ? "" : v)}" aria-label="${lab}" placeholder="${esc(LX("afd.c.empty", "Empty"))}">`;
      case "number": return `<input class="ctl sm" type="number" step="any" ${A} data-act-change="om-set" value="${esc(v == null ? "" : v)}" aria-label="${lab}">`;
      case "date": { const tm = f.format && f.format.time; return `<input class="ctl sm" type="${tm ? "datetime-local" : "date"}" ${A} data-act-change="om-set" value="${esc(v ? (tm ? (String(v).length > 10 ? v : v + "T09:00") : String(v).slice(0, 10)) : "")}" aria-label="${lab}">${v ? `<button type="button" class="icon-btn sm" data-act="nav" data-route="date-${esc(String(v).slice(0, 10))}" aria-label="${esc(IT("openDate", "Open this date"))}">${ic("today")}</button>` : ""}`; }
      case "url": case "email": case "phone": return `<span class="om-urled"><input class="ctl sm" type="${f.type === "url" ? "url" : f.type === "email" ? "email" : "tel"}" ${A} data-act-change="om-set" value="${esc(v || "")}" aria-label="${lab}" placeholder="${esc(f.type === "url" ? "https://" : f.type === "email" ? "name@example.com" : "+1 555 0100")}">${v ? d.render(rec, f) : ""}</span>`;
      case "checkbox": return `<label class="switch"><input type="checkbox" ${A} data-act-change="om-set" ${v ? "checked" : ""}><span class="om-sr">${lab}</span></label>`;
      case "select": return `<select class="ctl sm" ${A} data-act-change="om-set" aria-label="${lab}"><option value="">${esc(LX("afd.none", "None"))}</option>${(f.options || []).map(o => `<option value="${esc(o.id)}" ${v === o.id ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select>${optForm(A)}`;
      case "multi": return `<span class="om-multi" role="group" aria-label="${lab}">${(f.options || []).map(o => `<label class="afd-mopt" style="--oc:${esc(safeColor(o.color, OPT_COLORS[0]))}"><input type="checkbox" ${A} data-v="${esc(o.id)}" data-act-change="om-multi" ${(v || []).includes(o.id) ? "checked" : ""}> ${esc(o.name)}</label>`).join("")}</span>${optForm(A)}`;
      case "object": return objEditorHTML(coll, id, f, rec);
      case "files": return `<span class="om-files">${(v || []).map(x => `<span class="afd-filechip"><a ${fileLink(x, A)}>${ic("clip")}${esc(x.name || x.url)}</a><button type="button" class="icon-btn sm" data-act="om-file-del" ${A} data-v="${esc(x.id)}" aria-label="${esc(LX("afd.removeItem", "Remove {name}", { name: x.name || "" }))}">${ic("x")}</button></span>`).join("")}</span><form class="om-inline" data-form="om-file-url" ${A}><input class="ctl sm" name="u" placeholder="${esc(LX("afd.fileUrl", "Paste a link to a file"))}" aria-label="${esc(LX("afd.fileUrl", "Paste a link to a file"))}"></form><label class="btn sm om-up">${ic("clip")}${esc(IT("upload", "Upload"))}<input type="file" hidden ${A} data-act-change="om-file-up"></label>${filePickHTML(A)}`;
      default: return `<span class="om-ro">${d.render ? d.render(rec, f) : ""}</span>`;
    }
  }
  /** The inline "+ Option" form of a select property's editor (A: its data attributes). */
  const optForm = A => `<form class="om-inline" data-form="om-opt" ${A}><input class="ctl sm" name="n" placeholder="${esc(IT("addOption", "+ Option"))}" aria-label="${esc(LX("afd.addOption", "Add an option"))}" maxlength="60"></form>`;
  /** The editor of an object or relation property: chips of the linked objects with remove buttons and a search box to add one. */
  function objEditorHTML(coll, id, f, rec) {
    const v = (rec.cf || {})[f.id] || []; const A = `data-coll="${coll}" data-id="${esc(id)}" data-p="${esc(f.id)}"`;
    return `<div class="om-obj"><span class="om-objchips">${v.map(OM.row).filter(Boolean).map(rw => `<span class="om-objchip"><button type="button" class="afd-relchip om-chip" data-act="nav" data-route="${esc(OM.route(rw))}">${ico(OM.icon(rw))}${esc(OM.title(rw))}</button><button type="button" class="icon-btn sm" data-act="om-obj-del" ${A} data-v="${esc(rw.id)}" aria-label="${esc(IT("unlink", "Remove link to {name}", { name: OM.title(rw) }))}">${ic("x")}</button></span>`).join("")}</span><input class="ctl sm om-objq" data-om-objq="1" ${A} placeholder="${esc(IT("linkObj", "Link an object…"))}" aria-label="${esc(IT("linkObj", "Link an object…"))}" autocomplete="off"><div class="om-objhits" role="listbox"></div></div>`;
  }
  /** The search results under an object property's search box: matching objects of the allowed types, best first. */
  function objHits(inp) {
    const f = OM.prop(inp.dataset.p); const q = inp.value.trim().toLowerCase(); const box = inp.parentElement.querySelector(".om-objhits"); if (!box) return;
    const rec = (OM.row(inp.dataset.id) || {}).rec || {}; const have = new Set(((rec.cf || {})[inp.dataset.p]) || []);
    const hits = q ? OM.objects().filter(rw => rw.id !== inp.dataset.id && !have.has(rw.id) && OM.okType(f, rw) && OM.title(rw).toLowerCase().includes(q)).slice(0, 8) : [];
    // files (FULL-ANYTYPE gap 3): with no file record yet (made when one is picked) or with one, as files added in the Files library have (round-11 bug, test/g-notes.smoke.js GN-02)
    const fileOk = !f || !Array.isArray(f.objTypes) || !f.objTypes.length || f.objTypes.includes("file");
    const files = q && fileOk ? OM.fileList().filter(x => !have.has("fo-" + x.id) && !hits.some(h => h.id === "fo-" + x.id) && x.name.toLowerCase().includes(q)).slice(0, Math.max(0, 8 - hits.length)) : [];
    box.innerHTML = hits.map(rw => `<button type="button" class="om-objhit" role="option" data-act="om-obj-add" data-coll="${esc(inp.dataset.coll)}" data-id="${esc(inp.dataset.id)}" data-p="${esc(inp.dataset.p)}" data-v="${esc(rw.id)}">${ico(OM.icon(rw))}<span>${esc(OM.title(rw))}</span><span class="muted">${esc((OM.type(OM.typeIdOf(rw.rec, rw.coll)) || {}).name || "")}</span></button>`).join("")
      + files.map(x => `<button type="button" class="om-objhit" role="option" data-act="om-obj-add" data-coll="${esc(inp.dataset.coll)}" data-id="${esc(inp.dataset.id)}" data-p="${esc(inp.dataset.p)}" data-v="fo-${esc(x.id)}" data-file="${esc(x.id)}"><span aria-hidden="true">📎</span><span>${esc(x.name)}</span><span class="muted">${esc(LX("om.bt.file", "File"))}</span></button>`).join("") || (q ? `<p class="muted om-small">${esc(IT("noHits", "No matching objects."))}</p>` : "");
  }
  document.addEventListener("input", e => { const el = e.target; if (el && el.dataset && el.dataset.omObjq) objHits(el); });
  /** Fill a panel element ([data-om-props="coll:id"], optional data-only="propId", data-drawer: leave out project fields). */
  function fillPanel(el) {
    if (!el) return; const [coll, id] = el.dataset.omProps.split(":"); const rec = coll === "tasks" ? S.tasks[id] : OM.live(id); if (!rec) { el.innerHTML = ""; return; }
    const t = OM.type(OM.typeIdOf(rec, coll)); const pfs = coll === "tasks" && el.dataset.drawer ? (AFDB.fieldsOf(S.projects[rec.projectId]) || []).map(f => f.id) : [];
    let ids = OM.propsOf(rec, coll).filter(p => !pfs.includes(p)); if (el.dataset.only) ids = ids.filter(p => p === el.dataset.only).concat(ids.includes(el.dataset.only) ? [] : [el.dataset.only]);
    el.innerHTML = ids.length ? `<div class="om-plist">${ids.map(pid => { const f = OM.prop(pid); if (!f) return ""; const local = !(t && t.props.includes(pid)); const d = PROP_TYPES[f.type] || {}; return `<div class="om-prow" data-om-p="${esc(pid)}"><button type="button" class="om-pl" data-act="om-prop-edit" data-v="${esc(pid)}" title="${esc(IT("propSettings", "Property settings"))}"><span class="om-pi">${esc(f.icon || d.icon || "")}</span>${esc(f.name)}</button><div class="om-pv">${editorHTML(coll, id, f, rec)}</div>${local && !el.dataset.only ? `<button type="button" class="icon-btn sm" data-act="om-prop-rm" data-coll="${coll}" data-id="${esc(id)}" data-p="${esc(pid)}" aria-label="${esc(IT("removeProp", "Remove {name} from this object", { name: f.name }))}">${ic("x")}</button>` : ""}</div>`; }).join("")}</div>` : "";
  }
  const refreshPanels = () => document.querySelectorAll("[data-om-props]").forEach(fillPanel);
  const tgt = el => ({ coll: el.dataset.coll, id: el.dataset.id, p: el.dataset.p, f: OM.prop(el.dataset.p) });
  const recOf = (coll, id) => (coll === "tasks" ? S.tasks[id] : OM.live(id) || (S.projects[id] || null));
  function setAndRefresh(coll, id, p, v) { OM.setVal(coll, id, p, v); setTimeout(() => { refreshPanels(); fillFeat(); }, 0); } // the featured line and the panel show the same value
  Object.assign(ACT, {
    "om-set": el => { const { coll, id, f } = tgt(el); if (!f) return; let v = el.type === "checkbox" ? el.checked : el.value; if (f.type === "number") v = el.value === "" ? null : +el.value; else if (typeof v === "string") v = v.trim() || null; setAndRefresh(coll, id, f.id, v); },
    "om-multi": el => { const { coll, id, f } = tgt(el); const rec = recOf(coll, id); if (!f || !rec) return; let v = ((rec.cf || {})[f.id] || []).filter(x => x !== el.dataset.v); if (el.checked) v.push(el.dataset.v); setAndRefresh(coll, id, f.id, v); },
    "form:om-opt": form => { const { coll, id, f } = tgt(form); const n = form.n.value.trim(); if (!f || !n) return; let o = (f.options || []).find(x => x.name.toLowerCase() === n.toLowerCase()); if (!o) { o = { id: newId(), name: n.slice(0, 60), color: OPT_COLORS[((f.options || []).length + 1) % OPT_COLORS.length] }; OM.updateProp(f.id, { options: (f.options || []).concat([o]) }); } const rec = recOf(coll, id); setAndRefresh(coll, id, f.id, f.type === "multi" ? [...new Set(((rec.cf || {})[f.id] || []).concat([o.id]))] : o.id); },
    "om-obj-add": el => { const { coll, id, p } = tgt(el); const rec = recOf(coll, id); if (!rec) return; const v = el.dataset.v, fid = el.dataset.file; const put = () => { const r2 = recOf(coll, id) || rec; setAndRefresh(coll, id, p, [...new Set(((r2.cf || {})[p] || []).concat([v]))]); }; if (fid && !OM.row(v)) { OM.loadFiles().then(U => { U.ensureRec(fid); put(); }, () => {}); return; } put(); },
    "om-obj-del": el => { const { coll, id, p } = tgt(el); const rec = recOf(coll, id); if (!rec) return; setAndRefresh(coll, id, p, ((rec.cf || {})[p] || []).filter(x => x !== el.dataset.v)); },
    "form:om-file-url": form => { const { coll, id, p } = tgt(form); const u = form.u.value.trim(); const rec = recOf(coll, id); if (!u || !rec || !/^(https?:|mailto:)/i.test(u) && !/^[\w.-]+\.[a-z]{2,}/i.test(u)) return; const url = /^[a-z]+:/i.test(u) ? u : "https://" + u; setAndRefresh(coll, id, p, ((rec.cf || {})[p] || []).concat([{ id: newId(), name: url.replace(/^.*\//, "") || url, url }])); },
    "om-file-dl": (el, e) => {
      if (e && e.preventDefault) e.preventDefault();
      const { coll, id, p } = tgt(el); const rec = recOf(coll, id); const x = rec && ((rec.cf || {})[p] || []).find(f => f.id === el.dataset.v); if (!x) return;
      const m = /^data:([^;,]*)(;base64)?,(.*)$/is.exec(String(x.url || "")); if (!m) return;
      let bytes; try { bytes = m[2] ? Uint8Array.from(atob(m[3]), c => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[3])); } catch (err) { return; }
      IOXUI.deliver(x.name || "file", bytes, "application/octet-stream"); // saved as a file, never opened as a page
    },
    "om-file-del": el => { const { coll, id, p } = tgt(el); const rec = recOf(coll, id); if (rec) setAndRefresh(coll, id, p, ((rec.cf || {})[p] || []).filter(x => x.id !== el.dataset.v)); },
    "om-file-pick": el => { const { coll, id, p } = tgt(el); const f = OM.fileList().find(x => x.id === el.value); const rec = recOf(coll, id); if (!f || !rec || ((rec.cf || {})[p] || []).some(x => x.file === f.id)) return; setAndRefresh(coll, id, p, ((rec.cf || {})[p] || []).concat([{ id: newId(), name: f.name.slice(0, 120), file: f.id }])); },
    "om-file-up": el => {
      const { coll, id, p } = tgt(el); const file = el.files && el.files[0]; if (!file) return;
      if (file.size > 256 * 1024) { toast(IT("tooBig", "Files over 256 KB can't be stored in a property.")); return; }
      const rd = new FileReader(); rd.onload = () => { const rec = recOf(coll, id); if (rec) setAndRefresh(coll, id, p, ((rec.cf || {})[p] || []).concat([{ id: newId(), name: file.name.slice(0, 120), url: String(rd.result), size: file.size }])); }; rd.readAsDataURL(file);
    },
    "om-prop-rm": el => { const { coll, id, p } = tgt(el); const rec = recOf(coll, id); if (!rec) return; const cf = Object.assign({}, rec.cf || {}); delete cf[p]; OM.patchRec(coll, id, { lprops: (rec.lprops || []).filter(x => x !== p), cf }); setTimeout(refreshPanels, 0); },
    "om-prop-edit": (el, e, c) => propModal(c.v),
  });
  /** A property block in a page's text (js/notes/docs-editor.js, [[prop:om:<id>]]): the same editor as the panel. */
  U.mountPropEditor = el => { const [coll, id, p] = el.dataset.omPed.split(":"); const rec = recOf(coll, id); const f = OM.prop(p); if (rec && f) el.innerHTML = editorHTML(coll, id, f, rec); };
  U.mountObjEditor = el => { const [coll, id, p] = el.dataset.omObjed.split(":"); const rec = recOf(coll, id); const f = OM.prop(p); if (rec && f) el.innerHTML = objEditorHTML(coll, id, f, rec); };

  /* ================================================================ modals */
  function typePicker(coll, id) {
    const rw = OM.row(id); if (!rw) return; const cur = OM.typeIdOf(rw.rec, rw.coll);
    const list = OM.types().filter(t => t.id !== "project" && (rw.coll !== "projects")); const grp = (title, ts) => ts.length ? `<div class="om-sec-t">${esc(title)}</div><div class="om-tpick">${ts.map(t => `<button type="button" class="choice om-tp ${t.id === cur ? "on" : ""}" data-act="om-type-set" data-coll="${esc(rw.coll)}" data-id="${esc(id)}" data-v="${esc(t.id)}" data-q="${esc((t.name + " " + t.plural).toLowerCase())}"><span class="om-tpi">${esc(t.icon)}</span><span>${esc(t.name)}</span>${t.plane && t.plane !== "*" ? `<span class="muted om-small">${esc((S.projects[t.plane] || {}).name || "")}</span>` : ""}</button>`).join("")}</div>` : "";
    openModal(`<h2>${esc(IT("changeType", "Change type"))}</h2><input class="ctl" id="om-tp-q" placeholder="${esc(IT("findType", "Find a type"))}" aria-label="${esc(IT("findType", "Find a type"))}" autocomplete="off">`
      + grp(IT("pageTypes", "Pages and notes"), list.filter(t => t.layout !== "task" && t.layout !== "set" && t.layout !== "collection")) + grp(LX("lf.s.tasks", "Tasks"), list.filter(t => t.layout === "task")) + grp(IT("listTypes", "Queries and collections"), list.filter(t => t.layout === "set" || t.layout === "collection"))
      + `<div class="row-btns"><button class="btn" data-act="om-new-type">${ic("plus")}${esc(IT("newType", "New type"))}</button><button class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button></div>`);
  }
  document.addEventListener("input", e => { if (e.target && e.target.id === "om-tp-q") { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll("#modalWrap .om-tp").forEach(b => { b.hidden = !!q && !b.dataset.q.includes(q); }); } });
  ACT["om-type-set"] = el => { closeModal(); const before = OM.row(el.dataset.id); const out = OM.changeType(el.dataset.coll, el.dataset.id, el.dataset.v); if (!out) return; toast(IT("typeChanged", "Now a {type}.", { type: (OM.type(el.dataset.v) || {}).name || "" })); if (before && out.coll !== before.coll) go(OM.route(out)); else { renderBody(); try { renderDrawer(); } catch (e) { /* no drawer */ } } };
  /** The Add property dialog of an object: existing properties not on it yet, or a new one, added to this object or to its type. */
  function addPropModal(coll, id) {
    const rw = OM.row(id); if (!rw) return; const have = new Set(OM.propsOf(rw.rec, rw.coll)); const t = OM.type(OM.typeIdOf(rw.rec, rw.coll));
    const list = OM.props().filter(f => !have.has(f.id));
    openModal(`<h2>${esc(IT("addProp", "Add property"))}</h2>      <label class="switch"><input type="checkbox" id="om-ap-type" ${t && !t.plane ? "" : "disabled"}><span>${esc(IT("toType", "Add to the type {type} (every object of it)", { type: t ? t.name : "" }))}</span></label>
      <input class="ctl" id="om-ap-q" placeholder="${esc(IT("findProp", "Find a property"))}" aria-label="${esc(IT("findProp", "Find a property"))}" autocomplete="off">
      <div class="om-aplist">${list.map(f => `<button type="button" class="choice om-ap" data-act="om-ap-pick" data-coll="${esc(rw.coll)}" data-id="${esc(id)}" data-p="${esc(f.id)}" data-q="${esc(f.name.toLowerCase())}"><span class="om-pi">${esc(f.icon || (PROP_TYPES[f.type] || {}).icon || "")}</span><span>${esc(f.name)}</span><span class="muted om-small">${esc(fmtLabel(f.type))}</span></button>`).join("") || `<p class="muted">${esc(IT("allPropsUsed", "Every library property is already here."))}</p>`}</div>
      <form class="hstack om-newp" data-form="om-ap-new" data-coll="${esc(rw.coll)}" data-id="${esc(id)}"><input class="ctl" name="n" required maxlength="120" placeholder="${esc(LX("afd.newPropPh", "New property name"))}" aria-label="${esc(LX("afd.newPropPh", "New property name"))}"><select class="ctl" name="f" aria-label="${esc(LX("i7.s.Format", "Format"))}">${M.FORMATS.map(x => `<option value="${x}">${esc(fmtLabel(x))}</option>`).join("")}</select><button class="btn primary">${ic("plus")}${esc(LX("dx.org.create", "Create"))}</button></form>
      <div class="row-btns"><button class="btn" data-act="close-modal">${esc(LX("common.close", "Close"))}</button></div>`);
  }
  document.addEventListener("input", e => { if (e.target && e.target.id === "om-ap-q") { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll("#modalWrap .om-ap").forEach(b => { b.hidden = !!q && !b.dataset.q.includes(q); }); } });
  /** Add property pid to an object, or to its type when "add to the type" is ticked, then refresh. */
  function attachProp(coll, id, pid) {
    const rw = OM.row(id); if (!rw) return; const toType = !!(document.getElementById("om-ap-type") || {}).checked; const tid = OM.typeIdOf(rw.rec, rw.coll);
    if (toType) { const t = OM.type(tid); OM.updateType(tid, { props: t.props.concat([pid]).filter((x, i, a) => a.indexOf(x) === i) }); }
    else OM.patchRec(rw.coll, id, { lprops: (rw.rec.lprops || []).concat([pid]).filter((x, i, a) => a.indexOf(x) === i) });
    closeModal(); renderBody(); try { renderDrawer(); } catch (e) { /* none */ }
  }
  ACT["om-ap-pick"] = el => { if (!OM.live(el.dataset.p)) OM.propRec(el.dataset.p); attachProp(el.dataset.coll, el.dataset.id, el.dataset.p); };
  ACT["form:om-ap-new"] = form => { const n = form.n.value.trim(); if (!n) return; const f = OM.createProp({ name: n, ptype: form.f.value }); attachProp(form.dataset.coll, form.dataset.id, f.id); };
  /** The New type dialog: icon, name, plural and layout. */
  function newTypeModal() {
    openModal(`<h2>${esc(IT("newType", "New type"))}</h2><form class="stack" data-form="om-nt">
      <div class="hstack"><label class="om-icol">${esc(LX("afd.icon", "Icon"))}<input class="ctl om-icoin" name="i" value="📘" maxlength="4"></label><label class="om-grow">${esc(LX("afd.personPh", "Name"))}<input class="ctl" name="n" required maxlength="80" placeholder="${esc(LX("w7u.g.tBook", "Book"))}"></label><label class="om-grow">${esc(IT("plural", "Plural"))}<input class="ctl" name="p" maxlength="80" placeholder="${esc(IT("pluralPh", "Books"))}"></label></div>
      <label>${esc(LX("afp.layout", "Layout"))}<select class="ctl" name="l">${M.LAYOUTS.map(l => `<option value="${l}">${esc(IT("lay." + l, l))}</option>`).join("")}</select></label>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("dx.org.create", "Create"))}</button></div></form>`);
  }
  ACT["form:om-nt"] = f => { const n = f.n.value.trim(); if (!n) return; const t = OM.createType({ name: n, plural: f.p.value, icon: [...f.i.value.trim()].slice(0, 2).join("") || "📄", layout: f.l.value }); closeModal(); go("type-" + t.id); };
  /** The New object dialog: type, name and template. */
  function newObjectModal(typeId) {
    const tid = typeId || "page"; const tpls = OM.templatesOf(tid);
    openModal(`<h2>${esc(IT("newObject", "New object"))}</h2><form class="stack" data-form="om-no"><label>${esc(LX("dx.pub.colType", "Type"))}<select class="ctl" name="t" data-act-change="om-no-type">${typeOpts(tid, { creatable: true })}</select></label><label>${esc(LX("afd.personPh", "Name"))}<input class="ctl" name="n" maxlength="300"></label>
      <label>${esc(LX("w11n.slashTpl", "Template"))}<select class="ctl" name="tpl"><option value="">${esc(IT("typeDefault", "The type's default"))}</option><option value="-">${esc(IT("blank", "Blank"))}</option>${tpls.map(t => `<option value="${esc(t.id)}">${esc(AFP.titleOf(t))}</option>`).join("")}</select></label>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("dx.org.create", "Create"))}</button></div></form>`);
  }
  ACT["om-no-type"] = el => newObjectModal(el.value);
  ACT["form:om-no"] = f => { const tpl = f.tpl.value; closeModal(); OM.createObject(f.t.value, { title: f.n.value, tplId: tpl === "-" ? null : tpl || undefined, open: true }); };
  /** The property settings dialog: name, format, options, which types use it, and delete. */
  function propModal(id) {
    const f = OM.prop(id); if (!f) return; const d = PROP_TYPES[f.type] || {};
    const used = OM.types({ noPlane: true }).filter(t => t.props.includes(id));
    openModal(`<h2>${esc(IT("propSettings", "Property settings"))}</h2>
      <div class="stack"><div class="hstack"><input class="ctl sm om-icoin" value="${esc(f.icon || "")}" placeholder="${esc(d.icon || "")}" maxlength="4" data-act-change="om-pm" data-v="${esc(id)}" data-f="icon" aria-label="${esc(LX("afd.icon", "Icon"))}"><input class="ctl" value="${esc(f.name)}" maxlength="120" data-act-change="om-pm" data-v="${esc(id)}" data-f="title" aria-label="${esc(LX("afd.personPh", "Name"))}"></div>
      <label>${esc(LX("i7.s.Format", "Format"))}<select class="ctl" data-act-change="om-pm" data-v="${esc(id)}" data-f="ptype">${[...new Set(M.FORMATS.concat(Object.keys(PROP_TYPES)))].filter(k => PROP_TYPES[k]).map(k => `<option value="${k}" ${k === f.type ? "selected" : ""}>${esc(fmtLabel(k))}</option>`).join("")}</select></label>
      ${d.options ? `<div class="om-sec-t">${esc(LX("afd.options", "Options"))}</div>${(f.options || []).map(o => `<div class="hstack om-optrow"><input type="color" value="${esc(safeColor(o.color, OPT_COLORS[0]))}" data-act-change="om-pm-opt" data-v="${esc(id)}" data-o="${esc(o.id)}" data-f="color" aria-label="${esc(LX("gx.feedColor", "Colour of {name}", { name: o.name }))}"><input class="ctl sm" value="${esc(o.name)}" data-act-change="om-pm-opt" data-v="${esc(id)}" data-o="${esc(o.id)}" data-f="name" aria-label="${esc(LX("afd.optName", "Option name"))}"><button type="button" class="icon-btn sm" data-act="om-pm-optdel" data-v="${esc(id)}" data-o="${esc(o.id)}" aria-label="${esc(LX("afd.optDel", "Delete option {name}", { name: o.name }))}">${ic("trash")}</button></div>`).join("")}<form class="hstack" data-form="om-pm-optadd" data-v="${esc(id)}"><input class="ctl sm" name="n" maxlength="60" placeholder="${esc(IT("addOption", "+ Option"))}" aria-label="${esc(LX("afd.addOption", "Add an option"))}"></form>` : ""}
      ${f.type === "object" ? `<div class="om-sec-t">${esc(IT("limitTypes", "Only objects of these types (none: any object)"))}</div><div class="om-shown">${OM.types().map(t => `<label class="chip"><input type="checkbox" data-act-change="om-pm-types" data-v="${esc(id)}" data-t="${esc(t.id)}" ${(f.objTypes || []).includes(t.id) ? "checked" : ""}> ${esc(t.icon + " " + t.name)}</label>`).join("")}</div>` : ""}
      ${f.type === "date" ? `<label class="switch"><input type="checkbox" data-act-change="om-pm-time" data-v="${esc(id)}" ${f.format && f.format.time ? "checked" : ""}><span>${esc(LX("afd.withTime", "Include a time"))}</span></label>` : ""}
      <p class="muted om-small">${esc(used.length ? IT("usedBy", "Used by: {types}", { types: used.map(t => t.name).join(", ") }) : IT("usedByNone", "No type uses it yet."))}</p></div>
      <div class="row-btns">${OM.live(id) ? `<button class="btn danger" data-act="om-pm-del" data-v="${esc(id)}">${esc(IT("delProp", "Delete from the library"))}</button>` : ""}<button class="btn primary" data-act="om-modal-done">${esc(LX("afd.done", "Done"))}</button></div>`);
  }
  const pmUpd = (id, patch) => { OM.updateProp(id, patch); propModal(id); };
  Object.assign(ACT, {
    "om-pm": el => { const f = el.dataset.f; const v = f === "icon" ? [...el.value.trim()].slice(0, 2).join("") : el.value.trim(); if (f === "title" && !v) return; pmUpd(el.dataset.v, { [f]: v }); },
    "om-pm-opt": el => { const f = OM.prop(el.dataset.v); if (!f) return; pmUpd(f.id, { options: (f.options || []).map(o => (o.id === el.dataset.o ? Object.assign({}, o, { [el.dataset.f]: el.dataset.f === "name" ? el.value.trim().slice(0, 60) || o.name : el.value }) : o)) }); },
    "om-pm-optdel": el => { const f = OM.prop(el.dataset.v); if (f) pmUpd(f.id, { options: (f.options || []).filter(o => o.id !== el.dataset.o) }); },
    "form:om-pm-optadd": form => { const f = OM.prop(form.dataset.v); const n = form.n.value.trim(); if (f && n) pmUpd(f.id, { options: (f.options || []).concat([{ id: newId(), name: n.slice(0, 60), color: OPT_COLORS[((f.options || []).length + 1) % OPT_COLORS.length] }]) }); },
    "om-pm-types": el => { const f = OM.prop(el.dataset.v); if (!f) return; const cur = (f.objTypes || []).filter(x => x !== el.dataset.t); pmUpd(f.id, { objTypes: el.checked ? cur.concat([el.dataset.t]) : cur }); },
    "om-pm-time": el => { const f = OM.prop(el.dataset.v); if (f) pmUpd(f.id, { format: Object.assign({}, f.format || {}, { time: el.checked }) }); },
    "om-pm-del": el => { if (el.dataset.sure !== "1") { el.dataset.sure = "1"; el.textContent = IT("delPropSure", "Delete it everywhere? Click again"); return; } OM.removeProp(el.dataset.v); closeModal(); renderBody(); },
  });
  /** The add-widget dialog of the home page: recent, favourites or a type's objects, with a view and a count. */
  function widgetModal(ref) {
    const opts = [["recent", "🕘 " + IT("w.recent", "Recently edited")], ["favs", "⭐ " + LX("afp.favs", "Favourites")]].concat(OM.types().map(t => ["type:" + t.id, t.icon + " " + (t.plural || t.name)]), OM.objects().filter(rw => rw.coll !== "tasks" || ref === rw.id).slice(0, 400).map(rw => [rw.id, (rw.rec.otype === "set" ? "🔎 " : rw.rec.otype === "collection" ? "🗂️ " : "") + OM.title(rw)]));
    openModal(`<h2>${esc(IT("addWidgetShort", "Add a widget"))}</h2><form class="stack" data-form="om-w-add"><label>${esc(LX("plx.show", "Show"))}<select class="ctl" name="r">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === ref ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><label>${esc(IT("wStyle", "Widget style"))}<select class="ctl" name="s">${OM.STYLES.map(s => `<option value="${s}" ${s === "list" ? "selected" : ""}>${esc(IT("ws." + s, s))}</option>`).join("")}</select></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("capture.add", "Add"))}</button></div></form>`);
  }
  /** A page's layout dialog: layout (from its type by default), width and title alignment. */
  function layoutModal(id) {
    const p = OM.live(id); if (!p) return; const tl = (OM.type(OM.typeIdOf(p, "pages")) || {}).layout || "basic"; const w = Math.round(+p.width || 780);
    openModal(`<h2>${esc(LX("afp.layout", "Layout"))}</h2><div class="stack">
      <label>${esc(LX("afp.layout", "Layout"))}<select class="ctl" data-act-change="om-lay" data-v="${esc(id)}" data-f="layout"><option value="">${esc(IT("typeLayout", "The type's ({layout})", { layout: IT("lay." + tl, tl) }))}</option>${["basic", "profile", "note", "bookmark"].map(l => `<option value="${l}" ${p.layout === l ? "selected" : ""}>${esc(IT("lay." + l, l))}</option>`).join("")}</select></label>
      <label>${esc(IT("width", "Width"))} <output id="om-wout">${w}px</output><input type="range" min="480" max="1600" step="20" value="${w}" data-act-change="om-lay" data-v="${esc(id)}" data-f="width" aria-label="${esc(IT("width", "Width"))}"></label>
      <div class="seg" role="group" aria-label="${esc(IT("align", "Title alignment"))}">${["left", "center", "right"].map(a => `<button type="button" class="${(p.align || "left") === a ? "on" : ""}" data-act="om-lay-align" data-v="${esc(id)}" data-a="${a}">${esc(IT("al." + a, a))}</button>`).join("")}</div>
      <button type="button" class="btn sm" data-act="om-lay-reset" data-v="${esc(id)}">${esc(LX("ux.resetKey", "Reset"))}</button></div><div class="row-btns"><button class="btn primary" data-act="close-modal">${esc(LX("afd.done", "Done"))}</button></div>`);
  }
  document.addEventListener("input", e => { const el = e.target; if (el && el.dataset && el.dataset.actChange === "om-lay" && el.dataset.f === "width") { const o = document.getElementById("om-wout"); if (o) o.textContent = el.value + "px"; const a = document.querySelector(`article.afp-doc[data-afp-page="${CSS.escape(el.dataset.v)}"]`); if (a) a.style.maxWidth = el.value + "px"; } });
  Object.assign(ACT, {
    "om-lay": el => { const f = el.dataset.f; OM.patchRec("pages", el.dataset.v, { [f]: f === "width" ? Math.max(480, Math.min(1600, +el.value || 780)) : el.value || null }); layoutModal(el.dataset.v); },
    "om-lay-align": el => { OM.patchRec("pages", el.dataset.v, { align: el.dataset.a === "left" ? null : el.dataset.a }); layoutModal(el.dataset.v); },
    "om-lay-reset": el => { OM.patchRec("pages", el.dataset.v, { width: null, align: null, layout: null }); layoutModal(el.dataset.v); },
  });
  /** Related objects (search by links): what an object links to and what links to it, through text and relation properties. */
  function relatedModal(id) {
    const rw = OM.row(id); if (!rw) return; const objProps = OM.props().filter(f => f.type === "object" || f.type === "relation").map(f => f.id);
    const outIds = new Set(M.links(rw.coll === "tasks" ? rw.rec.notes : rw.rec.body)); objProps.forEach(p => ((rw.rec.cf || {})[p] || []).forEach(x => outIds.add(x)));
    const inn = OM.objects().filter(o => o.id !== id && (M.links(o.coll === "tasks" ? o.rec.notes : o.rec.body).includes(id) || objProps.some(p => ((o.rec.cf || {})[p] || []).includes(id)) || (o.rec.otype === "collection" && (o.rec.members || []).includes(id))));
    const li = list => list.length ? `<div class="list">${list.map(o => `<div class="row" data-act="om-rel-go" data-route="${esc(OM.route(o))}"><div class="row-main"><div class="row-title">${ico(OM.icon(o))} ${esc(OM.title(o))}</div><div class="row-meta"><span>${esc((OM.type(OM.typeIdOf(o.rec, o.coll)) || {}).name || "")}</span></div></div></div>`).join("")}</div>` : `<p class="muted">${esc(IT("nothingDay", "Nothing."))}</p>`;
    openModal(`<h2>${esc(IT("relatedOf", "Related to {name}", { name: OM.title(rw) }))}</h2><h3>${esc(LX("dx.ed.linksTo", "Links to"))}</h3>${li([...outIds].map(OM.row).filter(Boolean))}<h3>${esc(LX("afp.backlinks", "Linked from"))}</h3>${li(inn)}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(LX("common.close", "Close"))}</button></div>`);
  }
  ACT["om-rel-go"] = el => { closeModal(); go(el.dataset.route); };
  /** Featured properties (FULL-ANYTYPE 131): which properties show under the title, for this object or for every object of
      its type (coll "type": a type's own choice, from its page). */
  function featModal(coll, id) {
    const isType = coll === "type"; const rw = isType ? null : OM.row(id) || (coll === "pages" && OM.live(id) ? { coll, id, rec: OM.live(id) } : null);
    const t = OM.type(isType ? id : rw && OM.typeIdOf(rw.rec, coll)); if (!t || (!isType && !rw)) return;
    const ids = isType ? t.props : OM.propsOf(rw.rec, coll); const cur = isType ? ((OM.typeRecPeek(t.id) || {}).featured || []) : OM.featOf(rw.rec, coll);
    const own = !isType && Array.isArray(rw.rec.featured);
    openModal(`<form class="stack om-featf" data-form="om-feat" data-coll="${esc(coll)}" data-id="${esc(id)}"><h2>${esc(IT("feat", "Featured properties"))}</h2>
      ${ids.length ? `<fieldset class="stack"><legend class="sr-only">${esc(IT("feat", "Featured properties"))}</legend>${ids.map(p => { const f = OM.prop(p); return f ? `<label class="switch"><input type="checkbox" name="p" value="${esc(p)}" ${cur.includes(p) ? "checked" : ""}><span>${esc(f.name)}</span></label>` : ""; }).join("")}</fieldset>` : `<p class="muted">${esc(LX("afd.noProps", "No properties yet."))}</p>`}
      ${isType ? "" : `<fieldset class="hstack om-feats"><legend>${esc(IT("feat", "Featured properties"))}</legend><label><input type="radio" name="s" value="o" ${own ? "checked" : ""}> ${esc(IT("featObj", "This object"))}</label><label><input type="radio" name="s" value="t" ${own ? "" : "checked"}> ${esc(IT("featType", "Every {type}", { type: t.name }))}</label></fieldset>`}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("dx.cm.save", "Save"))}</button></div></form>`);
  }
  /** A property value as plain text (linked objects by title, dates and options by label), "" when empty. */
  function ptxt(f, v) {
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "";
    try { if (f.type === "object" || f.type === "relation") return [].concat(v).map(id => { const r = OM.row(id); return r ? OM.title(r) : ""; }).filter(Boolean).join(", "); const d = PROP_TYPES[f.type]; return String((d && d.text ? d.text(v, f) : Array.isArray(v) ? v.join(", ") : v) ?? ""); } catch (e) { return String(v); }
  }
  /** Fill the featured-property lines under titles ([data-om-feat], drawn by objects.js): "name value" per property; a value is
   *  a button that turns into the property's editor in place, the same one the property panel shows (FULL-ANYTYPE 131).
   *  Plain text for a locked object and for links and files; a line being edited (focus inside) is left alone. */
  function fillFeat() {
    document.querySelectorAll("[data-om-feat]").forEach(el => {
      if (el.contains(document.activeElement)) return;
      const [coll, id] = el.dataset.omFeat.split(":"); const rw = OM.row(id) || (coll === "pages" && OM.live(id) ? { coll, id, rec: OM.live(id) } : null); if (!rw) return;
      el.setAttribute("aria-label", IT("feat", "Featured properties"));
      const ro = !!rw.rec.locked;
      el.innerHTML = OM.featOf(rw.rec, coll).map(p => { const f = OM.prop(p); if (!f) return ""; const t = ptxt(f, OM.val(rw, "cf:" + p).value); const shown = t ? esc(t) : '<span class="muted">—</span>';
        const edit = !ro && !["object", "relation", "files"].includes(f.type) && !(PROP_TYPES[f.type] || {}).computed;
        return `<li class="om-featp"><span class="muted">${esc(f.name)}</span> ${edit ? `<button type="button" class="om-featv" data-act="om-feat-ed" data-coll="${esc(coll)}" data-id="${esc(id)}" data-p="${esc(p)}" aria-label="${esc(IT("featEdit", "Edit {name}", { name: f.name }))}">${shown}</button>` : shown}</li>`; }).join("");
    });
  }
  /* a featured value clicked: its editor in place, focused; leaving the line draws the values again */
  ACT["om-feat-ed"] = el => {
    const { coll, id, p } = el.dataset; const f = OM.prop(p); const rec = recOf(coll, id); if (!f || !rec) return;
    const box = document.createElement("span"); box.className = "om-featv on"; box.innerHTML = editorHTML(coll, id, f, rec); el.replaceWith(box);
    const c = box.querySelector("input:not([type=hidden]),select,textarea"); if (c) c.focus();
  };
  document.addEventListener("focusout", e => { const li = e.target && e.target.closest && e.target.closest("[data-om-feat]"); if (li) setTimeout(() => { if (!li.contains(document.activeElement)) fillFeat(); }, 0); });
  U.ptxt = ptxt; U.fillFeat = fillFeat;
  ACT["form:om-feat"] = f => {
    const coll = f.dataset.coll, id = f.dataset.id; const ids = [...f.querySelectorAll("input[name=p]:checked")].map(x => x.value); closeModal();
    const toType = coll === "type" || (f.querySelector("input[name=s]:checked") || {}).value === "t";
    if (toType) { const rw = coll === "type" ? null : OM.row(id) || { coll, rec: OM.live(id) }; const r = OM.typeRec(coll === "type" ? id : OM.typeIdOf(rw.rec, coll)); if (!r) return; r.featured = ids; OM.writeRec(r); if (rw && Array.isArray(rw.rec.featured)) OM.patchRec(coll, id, { featured: null }); }
    else OM.patchRec(coll, id, { featured: ids });
    invalidateHeader(); renderBody();
  };
  ACT["form:om-w-add"] = f => { closeModal(); if (OM.addWidget(f.r.value, f.s.value)) toast(IT("widgetAdded", "Widget added.")); };

  /* ================================================================ pages: library, type, query, date */
  function libBody(tab) {
    const tabs = `<nav class="zk-tabs om-tabs" aria-label="${esc(IT("library", "Library"))}">${[["library", IT("tabObjects", "Objects")], ["library-types", IT("types", "Types")], ["library-props", LX("afd.props", "Properties")]].map(([r, l]) => `<button type="button" class="zk-tab ${S.route === r ? "on" : ""}" data-act="nav" data-route="${r}" ${S.route === r ? 'aria-current="page"' : ""}>${esc(l)}</button>`).join("")}</nav>`;
    if (tab === "types") {
      const counts = new Map(); OM.objects().forEach(rw => { const t = OM.typeIdOf(rw.rec, rw.coll); counts.set(t, (counts.get(t) || 0) + 1); });
      return tabs + `<div class="hstack om-bar"><button type="button" class="btn primary" data-act="om-new-type">${ic("plus")}${esc(IT("newType", "New type"))}</button></div><div class="list">${OM.types().map(t => `<div class="row om-trow2" data-act="nav" data-route="type-${esc(t.id)}" role="link" tabindex="0"><div class="row-main"><div class="row-title">${esc(t.icon)} ${esc(t.name)}${t.plural ? ` <span class="muted">· ${esc(t.plural)}</span>` : ""}</div><div class="row-meta"><span>${esc(IT("lay." + t.layout, t.layout))}</span><span>${esc(IT("countN", "{count, plural, one {# object} other {# objects}}", { count: counts.get(t.id) || 0 }))}</span>${t.builtin ? `<span>${esc(IT("builtIn", "Built in"))}</span>` : ""}${t.plane ? `<span>${esc(t.plane === "*" ? IT("everyProject", "Every project") : (S.projects[t.plane] || {}).name || "")}</span>` : ""}</div></div></div>`).join("")}</div>`;
    }
    if (tab === "props") {
      const ps = OM.props();
      return tabs + `<form class="hstack om-bar" data-form="om-lp-new"><input class="ctl" name="n" required maxlength="120" placeholder="${esc(LX("afd.newPropPh", "New property name"))}" aria-label="${esc(LX("afd.newPropPh", "New property name"))}"><select class="ctl" name="f" aria-label="${esc(LX("i7.s.Format", "Format"))}">${M.FORMATS.map(x => `<option value="${x}">${esc(fmtLabel(x))}</option>`).join("")}</select><button class="btn primary">${ic("plus")}${esc(LX("dx.org.create", "Create"))}</button></form><div class="list">${ps.map(f => { const used = OM.types({ noPlane: true }).filter(t => t.props.includes(f.id)).length; return `<div class="row om-prow2" data-act="om-prop-edit" data-v="${esc(f.id)}" role="button" tabindex="0"><div class="row-main"><div class="row-title"><span class="om-pi">${esc(f.icon || (PROP_TYPES[f.type] || {}).icon || "")}</span> ${esc(f.name)}</div><div class="row-meta"><span>${esc(fmtLabel(f.type))}</span><span>${esc(IT("nTypes", "{count, plural, one {# type} other {# types}}", { count: used }))}</span>${f.rec && f.rec.src && S.projects[f.rec.src] ? `<span>${esc(IT("fromProject", "From {project}", { project: S.projects[f.rec.src].name }))}</span>` : ""}</div></div></div>`; }).join("")}</div>`;
    }
    return tabs + (U.libObjects ? U.libObjects() : "");
  }
  ACT["form:om-lp-new"] = f => { const n = f.n.value.trim(); if (!n) return; const p = OM.createProp({ name: n, ptype: f.f.value }); renderBody(); propModal(p.id); };
  /** A type's page: icon, name, plural, layout, default template, its properties (add, order, remove), its templates and its objects in a view. */
  function typeBody(id) {
    const t = OM.type(id); if (!t) return ""; const tpls = OM.templatesOf(id); const ro = t.id === "project";
    const pchips = t.props.map((pid, i) => { const f = OM.prop(pid); return f ? `<span class="chip om-tprop"><button type="button" class="om-pl" data-act="om-prop-edit" data-v="${esc(pid)}">${esc(f.icon || (PROP_TYPES[f.type] || {}).icon || "")} ${esc(f.name)}</button><button type="button" class="icon-btn sm" data-act="om-tp-move" data-t="${esc(id)}" data-v="${esc(pid)}" data-d="-1" ${i ? "" : "disabled"} aria-label="${esc(LX("afd.moveUp", "Move up"))}">↑</button><button type="button" class="icon-btn sm" data-act="om-tp-rm" data-t="${esc(id)}" data-v="${esc(pid)}" aria-label="${esc(IT("removeFromType", "Remove {name} from the type", { name: f.name }))}">${ic("x")}</button></span>` : ""; }).join("");
    const avail = OM.props().filter(f => !t.props.includes(f.id));
    const head = `<div class="card om-thead"><div class="om-tgrid">
      <label class="om-icol">${esc(LX("afd.icon", "Icon"))}<input class="ctl om-icoin" value="${esc(t.icon)}" maxlength="4" data-act-change="om-t-set" data-t="${esc(id)}" data-f="icon" ${ro ? "disabled" : ""}></label>
      <label class="om-grow">${esc(LX("afd.personPh", "Name"))}<input class="ctl" value="${esc(t.name)}" maxlength="80" data-act-change="om-t-set" data-t="${esc(id)}" data-f="title" ${ro ? "disabled" : ""}></label>
      ${t.plane ? "" : `<label class="om-grow">${esc(IT("plural", "Plural"))}<input class="ctl" value="${esc(t.plural)}" maxlength="80" data-act-change="om-t-set" data-t="${esc(id)}" data-f="plural" ${ro ? "disabled" : ""}></label>`}
      <label>${esc(LX("afp.layout", "Layout"))}<select class="ctl" data-act-change="om-t-set" data-t="${esc(id)}" data-f="layout" ${t.builtin || t.plane ? "disabled" : ""}>${M.LAYOUTS.map(l => `<option value="${l}" ${l === t.layout ? "selected" : ""}>${esc(IT("lay." + l, l))}</option>`).join("")}</select></label>
      ${t.plane || ro ? "" : `<label>${esc(IT("defTpl", "Default template"))}<select class="ctl" data-act-change="om-t-set" data-t="${esc(id)}" data-f="tplId"><option value="">${esc(IT("blank", "Blank"))}</option>${tpls.map(p => `<option value="${esc(p.id)}" ${t.tplId === p.id ? "selected" : ""}>${esc(AFP.titleOf(p))}</option>`).join("")}</select></label>`}</div>
      ${t.plane ? `<p class="muted om-small">${esc(IT("planeNote", "Work-item type of {project}", { project: t.plane === "*" ? IT("everyProject", "Every project") : (S.projects[t.plane] || {}).name || "" }))}</p>` : ""}
      <div class="hstack om-tacts">${ro ? "" : `<button type="button" class="btn primary" data-act="om-t-new" data-t="${esc(id)}">${ic("plus")}${esc(IT("newOf", "New {type}", { type: t.name }))}</button>`}${ro || t.plane ? "" : `<button type="button" class="btn" data-act="om-feat-pick" data-coll="type" data-id="${esc(id)}">${ic("star")}${esc(IT("feat", "Featured properties"))}</button>`}<button type="button" class="btn" data-act="om-home" data-route="type-${esc(id)}">${ic("home")}${esc(IT("setHome", "Set as homepage"))}</button>${t.plane || t.id === "project" || ro ? "" : OM.defType().id === id ? `<span class="chip om-defchip">${ic("check")}${esc(IT("isDefType", "Default type"))}</span>` : `<button type="button" class="btn" data-act="om-deftype" data-v="${esc(id)}">${ic("star")}${esc(IT("setDefType", "Set as default type"))}</button>`}${t.plane || t.id === "project" || ro ? "" : `<label class="switch om-descdef"><input type="checkbox" data-act-change="om-t-desc" data-t="${esc(id)}" ${(OM.typeRecPeek(id) || {}).showDesc ? "checked" : ""}><span>${esc(IT("descDefault", "Show the description under the title"))}</span></label>`}<button type="button" class="btn" data-act="om-widget-add" data-v="type:${esc(id)}">${ic("plus")}${esc(IT("addWidget", "Add to sidebar as a widget"))}</button>${t.builtin || t.plane ? "" : `<button type="button" class="btn danger" data-act="om-t-del" data-t="${esc(id)}">${ic("trash")}${esc(IT("delType", "Delete type"))}</button>`}</div></div>`;
    const props = ro ? "" : `<section class="om-sec"><h3>${esc(LX("afd.props", "Properties"))}</h3><div class="om-tprops">${pchips || `<span class="muted">${esc(LX("afd.noProps", "No properties yet."))}</span>`}</div><div class="hstack"><select class="ctl sm" data-act-change="om-tp-add" data-t="${esc(id)}" aria-label="${esc(IT("addFromLib", "Add from the library"))}"><option value="">${esc(IT("addFromLib", "Add from the library"))}</option>${avail.map(f => `<option value="${esc(f.id)}">${esc(f.name)} · ${esc(fmtLabel(f.type))}</option>`).join("")}</select><form class="hstack" data-form="om-tp-new" data-t="${esc(id)}"><input class="ctl sm" name="n" maxlength="120" placeholder="${esc(LX("afd.newPropPh", "New property name"))}" aria-label="${esc(LX("afd.newPropPh", "New property name"))}" required><select class="ctl sm" name="f" aria-label="${esc(LX("i7.s.Format", "Format"))}">${M.FORMATS.map(x => `<option value="${x}">${esc(fmtLabel(x))}</option>`).join("")}</select><button class="btn sm">${ic("plus")}${esc(LX("dx.org.create", "Create"))}</button></form></div></section>`;
    const tsec = t.plane || ro ? "" : `<section class="om-sec"><h3>${esc(LX("w11n.tplBox", "Templates"))}</h3><div class="om-tpls">${tpls.map(p => `<div class="om-tplc card"><button type="button" class="om-open" data-act="nav" data-route="page-${esc(p.id)}">${ico(p.icon || "📋")}<span>${esc(AFP.titleOf(p))}</span></button><label class="switch sm"><input type="radio" name="om-def-${esc(id)}" data-act-change="om-t-def" data-t="${esc(id)}" data-v="${esc(p.id)}" ${t.tplId === p.id ? "checked" : ""}><span>${esc(LX("afe.color.default", "Default"))}</span></label></div>`).join("")}<button type="button" class="btn" data-act="om-tpl-new" data-t="${esc(id)}">${ic("plus")}${esc(LX("w11n.tplAdd", "New template"))}</button></div></section>`;
    return head + props + tsec + `<section class="om-sec"><h3>${esc(t.plural || t.name)}</h3>${U.viewsHTML ? U.viewsHTML("type:" + id) : ""}</section>`;
  }
  Object.assign(ACT, {
    "om-t-set": el => { const f = el.dataset.f; let v = el.value; if (f === "icon") v = [...v.trim()].slice(0, 2).join("") || "📄"; if (f === "title" && !v.trim()) { renderBody(); return; } OM.updateType(el.dataset.t, { [f]: f === "tplId" ? v || null : typeof v === "string" ? v.trim().slice(0, 80) : v }); invalidateHeader(); renderBody(); },
    "om-t-def": el => { OM.updateType(el.dataset.t, { tplId: el.dataset.v }); renderBody(); },
    "om-t-new": el => OM.createObject(el.dataset.t, { open: true }),
    "om-tp-add": el => { const t = OM.type(el.dataset.t); if (!t || !el.value) return; if (!OM.live(el.value)) OM.propRec(el.value); OM.updateType(t.id, { props: t.props.concat([el.value]) }); renderBody(); },
    "form:om-tp-new": f => { const t = OM.type(f.dataset.t); const n = f.n.value.trim(); if (!t || !n) return; const p = OM.createProp({ name: n, ptype: f.f.value }); OM.updateType(t.id, { props: t.props.concat([p.id]) }); renderBody(); },
    "om-tp-rm": el => { const t = OM.type(el.dataset.t); if (t) { OM.updateType(t.id, { props: t.props.filter(x => x !== el.dataset.v) }); renderBody(); } },
    "om-tp-move": el => { const t = OM.type(el.dataset.t); if (!t) return; const ps = t.props.slice(); const i = ps.indexOf(el.dataset.v); const j = i + +el.dataset.d; if (i < 0 || j < 0 || j >= ps.length) return; [ps[i], ps[j]] = [ps[j], ps[i]]; OM.updateType(t.id, { props: ps }); renderBody(); },
    "om-t-desc": el => { const r = OM.typeRec(el.dataset.t); if (r) { r.showDesc = el.checked; OM.writeRec(r); } },
    "om-tpl-new": el => { const t = OM.type(el.dataset.t); if (!t) return; const box = W11N.tplBox(); const p = AFP.create({ title: IT("tplName", "{type} template", { type: t.name }), parentId: box.id }); AFP.update(p.id, { tplType: t.id }); if (!t.tplId) OM.updateType(t.id, { tplId: p.id }); go("page-" + p.id); },
    "om-t-del": el => { const t = OM.type(el.dataset.t); if (!t) return; const n = OM.objects().filter(rw => OM.typeIdOf(rw.rec, rw.coll) === t.id).length; openModal(`<h2>${esc(IT("delTypeQ", "Delete the type {type}?", { type: t.name }))}</h2><p>${esc(IT("delTypeSub", "{count, plural, one {# object has this type.} other {# objects have this type.}}", { count: n }))}</p><label class="switch"><input type="checkbox" id="om-del-objs"><span>${esc(IT("delTypeObjs", "Also move its objects to the Trash"))}</span></label><div class="row-btns"><button class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn danger" data-act="om-t-del-go" data-t="${esc(t.id)}">${esc(IT("delType", "Delete type"))}</button></div>`); },
    "om-t-del-go": el => { const trash = !!(document.getElementById("om-del-objs") || {}).checked; closeModal(); if (OM.removeType(el.dataset.t, { trashObjects: trash })) { toast(IT("typeDeleted", "Type deleted.")); go("library-types"); } },
  });
  U.bodies["om-lib"] = m => libBody(m.tab);
  U.bodies["om-type"] = m => typeBody(m.typeId);
  U.body = m => { try { const f = U.bodies[m.kind]; return f ? f(m) : ""; } catch (e) { console.error(e); return ""; } };
  U.afters = [];
  U.after = m => U.afters.forEach(f => { try { f(m); } catch (e) { console.error(e); } });
  U.afters.push(fillFeat);
  Object.assign(U, { fillPanel, refreshPanels, typePicker, addPropModal, newTypeModal, newObjectModal, widgetModal, propModal, layoutModal, relatedModal, featModal });
  addStyle(`.om-feat{display:flex;flex-wrap:wrap;gap:4px 14px;list-style:none;margin:2px 0 4px;padding:0;font-size:13px}.om-featp{min-width:0;overflow-wrap:anywhere}.om-featv{border:0;background:none;padding:0 2px;font:inherit;color:inherit;cursor:text;border-radius:4px}button.om-featv:hover,button.om-featv:focus-visible{background:var(--surface-2)}.om-featv.on .ctl{max-width:200px}
  .om-bar{margin:0 0 10px;flex-wrap:wrap;gap:6px}.om-bar .ctl{width:auto;flex:1 1 160px;min-width:0}
  .om-tfilter,.om-shown{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 8px}
  .om-views{margin-top:6px}.om-vbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}.om-vbar .sp{flex:1}.om-vtabs{display:flex;flex-wrap:wrap;gap:2px}
  .om-vtab{display:inline-flex;align-items:center;gap:4px;border:1px solid transparent;background:none;border-radius:6px;padding:3px 8px;cursor:pointer;color:inherit}.om-vtab.on{border-color:var(--line);background:var(--surface);font-weight:600}
  .om-vadd{width:auto}.om-count{font-size:.9em}
  .om-vset{border:1px solid var(--line);border-radius:8px;padding:6px 10px;margin-bottom:8px}.om-vset summary{cursor:pointer}.om-vgrid{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:6px 0}
  .om-vgrid .ctl.sm{width:auto;max-width:100%}.om-sec-t{font-weight:600;margin:8px 0 4px;font-size:.92em}
  .om-crow{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:3px 0}.om-crow .ctl.sm{width:auto;max-width:100%;flex:0 1 auto}
  .om-gridw{overflow-x:auto;max-width:100%}.om-grid{border-collapse:collapse;width:100%;font-size:.94em}.om-grid th,.om-grid td{border-bottom:1px solid var(--line);padding:4px 6px;text-align:left;vertical-align:top;min-width:90px}.om-grid th{font-weight:600;color:var(--muted)}
  .om-grid td{cursor:default}.om-grid td.om-c-text,.om-grid td.om-c-number,.om-grid td.om-c-date,.om-grid td.om-c-url,.om-grid td.om-c-email,.om-grid td.om-c-phone,.om-grid td.om-c-select,.om-grid td.om-c-multi,.om-grid td.om-c-object,.om-grid td.om-c-checkbox{cursor:pointer}
  .om-open{display:inline-flex;align-items:center;gap:5px;background:none;border:0;padding:0;color:inherit;font:inherit;cursor:pointer;text-align:left}.om-open:hover span{text-decoration:underline}
  .om-tchip{white-space:nowrap}.om-pchip{display:inline-flex;align-items:center;gap:3px}.om-inl{width:100%}
  .om-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}.om-card{padding:0;overflow:hidden}.om-cover{height:84px;background:var(--surface);display:flex;align-items:center;justify-content:center}.om-bigico{font-size:30px}.om-cardb{padding:8px}.om-cardp{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;font-size:.9em}
  .om-board{display:flex;gap:10px;overflow-x:auto;align-items:flex-start;padding-bottom:6px}.om-col{flex:0 0 230px;background:var(--surface);border-radius:8px;padding:6px;min-height:80px}.om-col.om-over{outline:2px dashed var(--accent)}.om-colh{display:flex;gap:6px;align-items:center;margin-bottom:6px}.om-kcard{padding:8px;margin-bottom:6px;cursor:grab}.om-kmove{margin-top:4px;width:100%}
  .om-calh{display:flex;gap:8px;align-items:center;margin-bottom:6px}.om-calg{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}.om-calw{font-size:.8em;color:var(--muted);text-align:center}.om-cald{min-height:70px;border:1px solid var(--line);border-radius:4px;padding:2px;overflow:hidden}.om-cald.out{border:0}.om-cald.now{border-color:var(--accent)}
  .om-caln{background:none;border:0;color:var(--muted);cursor:pointer;font-size:.8em;padding:0 2px}.om-calt{display:block;width:100%;text-align:left;background:var(--surface);border:0;border-radius:3px;margin:1px 0;font-size:.8em;padding:1px 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;color:inherit}
  .om-tl{display:flex;flex-direction:column;gap:3px}.om-tlh{display:flex;justify-content:space-between;color:var(--muted);font-size:.85em;margin-left:34%}.om-tlr{display:flex;gap:6px;align-items:center}.om-tll{flex:0 0 33%;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.om-tlt{flex:1;position:relative;height:18px;background:var(--surface);border-radius:4px}.om-tlbar{position:absolute;top:3px;height:12px;border-radius:6px;background:var(--accent)}
  .om-plist{display:grid;grid-template-columns:minmax(90px,170px) 1fr auto;gap:4px 8px;align-items:center}.om-prow{display:contents}.om-pl{background:none;border:0;padding:2px 0;text-align:left;color:var(--muted);cursor:pointer;font:inherit;display:inline-flex;gap:4px;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.om-pv{min-width:0;display:flex;flex-wrap:wrap;gap:4px;align-items:center}.om-pv .ctl.sm{width:auto;flex:1 1 140px;min-width:0;max-width:100%}
  .om-pi{display:inline-block;min-width:1.2em;text-align:center}.om-inline{display:inline-flex}.om-inline .ctl.sm{width:110px}.om-multi{display:flex;flex-wrap:wrap;gap:4px}.om-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .om-obj{position:relative;display:flex;flex-wrap:wrap;gap:4px;align-items:center;flex:1}.om-objchips{display:flex;flex-wrap:wrap;gap:4px}.om-objchip{display:inline-flex;align-items:center}.om-objq{flex:1 1 140px;min-width:0}.om-objhits{position:absolute;top:100%;left:0;right:0;z-index:20;background:var(--bg);border-radius:6px;box-shadow:0 4px 14px rgba(0,0,0,.18)}.om-objhits:empty{display:none}
  .om-objhit{display:flex;gap:6px;align-items:center;width:100%;padding:5px 8px;border:0;background:none;color:inherit;text-align:left;cursor:pointer}.om-objhit:hover,.om-objhit:focus{background:var(--surface)}.om-small{font-size:.86em}
  .om-urled,.om-files{display:inline-flex;flex-wrap:wrap;gap:4px;align-items:center}.om-up{cursor:pointer}
  .om-tpick{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:4px}.om-tp{display:flex;gap:6px;align-items:center}.om-tp.on{outline:2px solid var(--accent)}.om-tpi{font-size:1.1em}
  .om-aplist{max-height:40vh;overflow:auto;display:flex;flex-direction:column;gap:2px;margin:6px 0}.om-ap{display:flex;gap:6px;align-items:center}.om-ap span:nth-child(2){flex:1}.om-newp{flex-wrap:wrap}.om-newp .ctl{flex:1 1 140px;width:auto;min-width:0}
  .om-thead{margin-bottom:10px}.om-tgrid{display:flex;flex-wrap:wrap;gap:8px;align-items:end}.om-tgrid label{display:flex;flex-direction:column;gap:2px;min-width:0}.om-grow{flex:1 1 160px}.om-icol{flex:0 0 64px}.om-icoin{width:56px;text-align:center;font-size:1.2em}.om-tacts{flex-wrap:wrap;gap:6px;margin-top:8px}
  .om-sec{margin:12px 0}.om-sec h3{margin:0 0 6px}.om-tprops{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px}.om-tprop{display:inline-flex;align-items:center;gap:2px}.om-tpls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.om-tplc{display:flex;flex-direction:column;gap:4px;padding:8px}
  .om-dnav{flex-wrap:wrap;gap:6px;margin-bottom:8px}.om-dgrid{display:grid;grid-template-columns:1fr 230px;gap:14px}.om-mini{padding:8px;align-self:start}.om-minig{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;margin-top:6px}.om-md{border:0;background:none;border-radius:4px;cursor:pointer;padding:3px 0;color:inherit}.om-md.on{background:var(--accent);color:var(--on-accent,#fff)}.om-md.now{font-weight:700}
  .om-gbar{flex-wrap:wrap}.om-gview{padding:14px}.om-optrow input[type=color]{width:32px;height:28px;padding:0;border:0;background:none}
  @media (max-width:700px){.om-dgrid{grid-template-columns:1fr}.om-plist{grid-template-columns:minmax(80px,120px) 1fr auto}}
  `);
  return U;
})();
globalThis.OMUI = OMUI;
