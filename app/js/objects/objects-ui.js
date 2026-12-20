/* Object model UI (object-model wave; prefix om, strings om.*). Loaded on first use by js/objects/objects.js (OM.ui()), not at
 * start; the model, migration and routes stay in objects.js. Clean-room from the Anytype audit's gap list
 * (docs/benchmarks/FULL-ANYTYPE.md): behaviour only, no Anytype code.
 *  - Library (routes library, library-types, library-props): all objects with type filters and views; types; properties.
 *  - Type pages (type-<id>): icon, name, plural, layout, default template, properties, templates, and the type's objects.
 *  - The property panel of pages, task pages and the task drawer; editors per format; add a property (local or to the type).
 *  - Modals: change type, new type, new object, add property, property settings, widgets.
 * The views, queries, dates and the global graph are js/objects/objects-views.js, objects-dates.js and objects-graph.js, loaded
 * with it. State per device: localStorage om-lib-v1 (library views and type filter), om-tv-<typeId> (views of Plane types).
 * Markup is built with the html tag (js/core/html-tag.js, which objects.js loads before this file); U.h.typeOpts and U.h.ico stay
 * strings for the other objects files' templates.
 * Globals: OMUI (U.h: helpers shared with the other objects files). Tests: test/objects.smoke.js (OBJ-xx), test/files.smoke.js,
 * test/link-checks.test.js, test/html-tag.smoke.js (HT-79). */
"use strict";
const OMUI = (() => {
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/objects/objects.js loads before this file
  const M = ObjModel; const IT = LXP("om.");
  const U = { test: {}, bodies: {} };
  const ld = lsGetJSON; // core.js
  const sv = lsSetJSON; // core.js (null removes the key)
  const OPT_COLORS = ["#8a8a85", "#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
  const ico = s => AFP.iconHTML(s);
  const icH = rawOf(ic), icoH = rawOf(ico);
  const dayOf = ms => M.dayOf(ms);
  const fdate = ms => (ms ? fmtDate(typeof ms === "number" ? dayOf(ms) : String(ms).slice(0, 10)) : "");
  /** A file chip's link: web links and files the browser can show safely (images, PDF, audio, video) open in a new tab; any
   * other uploaded file (a data: URL the page must not navigate to, e.g. CSV or HTML) downloads through om-file-dl. */
  /** "An existing file…": a Files property can hold a file object of the workspace (a link to its file page), not only uploads. */
  const filePickHTML = A => { const fs = OM.fileList().slice(0, 200); return fs.length ? html`<select class="ctl sm om-filepick" ${A} data-act-change="om-file-pick" aria-label="${IT("fileExisting", "Add an existing file")}"><option value="">${IT("fileExisting", "Add an existing file")}…</option>${fs.map(f => html`<option value="${f.id}">${f.name}</option>`)}</select>` : ""; };
  /** The link attributes of a Files property value: its file page, a download for a stored non-viewable file, else its address. */
  const fileLink = (x, A) => {
    if (x.file) return html`href="#" data-act="nav" data-route="file-${x.file}"`; // an existing file object (FULL-ANYTYPE 10)
    const u = String(x.url || "");
    if (/^data:/i.test(u) && !/^data:(image\/(png|jpe?g|gif|webp|bmp|avif)|application\/pdf|audio\/[\w.+-]+|video\/[\w.+-]+)[;,]/i.test(u)) return html`href="#" data-act="om-file-dl" ${A} data-v="${x.id}" download="${x.name || "file"}"`;
    // a viewable upload (data: of the types above) opens as it is; any other address only through the link allow-list
    return html`href="${/^data:/i.test(u) ? u : safeUrl(u) || "#"}" target="_blank" rel="noopener"`;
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
  const typeOpts = (cur, o = {}) => OM.types({ noPlane: !!o.noPlane }).filter(t => !o.creatable || t.id !== "epic").map(t => html`<option value="${t.id}" ${t.id === cur ? "selected" : ""}>${t.icon + " " + t.name}</option>`).join(""); // a string: js/objects/objects-views.js puts it in its own templates

  U.h = { M, IT, ld, sv, OPT_COLORS, ico, dayOf, fdate, fmtLabel, keyLabel, keyFormat, kindLabel, keysFor, typeOpts };
  ACT["om-modal-done"] = () => { closeModal(); renderBody(); };
  /* ================================================================ the property panel and editors */
  function editorHTML(coll, id, f, rec) {
    const v = (rec.cf || {})[f.id]; const A = html`data-coll="${coll}" data-id="${id}" data-p="${f.id}"`; const d = PROP_TYPES[f.type] || {}; const lab = f.name;
    if (d.computed) return html`<span class="om-ro">${raw(d.render(rec, f) || String(html`<span class="muted">${LX("afd.c.empty", "Empty")}</span>`))}</span>`;
    switch (f.type) {
      case "text": return html`<input class="ctl sm" ${A} data-act-change="om-set" value="${v == null ? "" : v}" aria-label="${lab}" placeholder="${LX("afd.c.empty", "Empty")}">`;
      case "number": return html`<input class="ctl sm" type="number" step="any" ${A} data-act-change="om-set" value="${v == null ? "" : v}" aria-label="${lab}">`;
      case "date": { const tm = f.format && f.format.time; return html`<input class="ctl sm" type="${tm ? "datetime-local" : "date"}" ${A} data-act-change="om-set" value="${v ? (tm ? (String(v).length > 10 ? v : v + "T09:00") : String(v).slice(0, 10)) : ""}" aria-label="${lab}">${v ? html`<button type="button" class="icon-btn sm" data-act="nav" data-route="date-${String(v).slice(0, 10)}" aria-label="${IT("openDate", "Open this date")}">${icH("today")}</button>` : ""}`; }
      case "url": case "email": case "phone": return html`<span class="om-urled"><input class="ctl sm" type="${f.type === "url" ? "url" : f.type === "email" ? "email" : "tel"}" ${A} data-act-change="om-set" value="${v || ""}" aria-label="${lab}" placeholder="${f.type === "url" ? "https://" : f.type === "email" ? "name@example.com" : "+1 555 0100"}">${v ? raw(d.render(rec, f)) : ""}</span>`;
      case "checkbox": return html`<label class="switch"><input type="checkbox" ${A} data-act-change="om-set" ${v ? "checked" : ""}><span class="om-sr">${lab}</span></label>`;
      case "select": return html`<select class="ctl sm" ${A} data-act-change="om-set" aria-label="${lab}"><option value="">${LX("afd.none", "None")}</option>${(f.options || []).map(o => html`<option value="${o.id}" ${v === o.id ? "selected" : ""}>${o.name}</option>`)}</select>${optForm(A)}`;
      case "multi": return html`<span class="om-multi" role="group" aria-label="${lab}">${(f.options || []).map(o => html`<label class="afd-mopt" style="--oc:${safeColor(o.color, OPT_COLORS[0])}"><input type="checkbox" ${A} data-v="${o.id}" data-act-change="om-multi" ${(v || []).includes(o.id) ? "checked" : ""}> ${o.name}</label>`)}</span>${optForm(A)}`;
      case "object": return objEditorHTML(coll, id, f, rec);
      case "files": return html`<span class="om-files">${(v || []).map(x => html`<span class="afd-filechip"><a ${fileLink(x, A)}>${icH("clip")}${x.name || x.url}</a><button type="button" class="icon-btn sm" data-act="om-file-del" ${A} data-v="${x.id}" aria-label="${LX("afd.removeItem", "Remove {name}", { name: x.name || "" })}">${icH("x")}</button></span>`)}</span><form class="om-inline" data-form="om-file-url" ${A}><input class="ctl sm" name="u" placeholder="${LX("afd.fileUrl", "Paste a link to a file")}" aria-label="${LX("afd.fileUrl", "Paste a link to a file")}"></form><label class="btn sm om-up">${icH("clip")}${IT("upload", "Upload")}<input type="file" hidden ${A} data-act-change="om-file-up"></label>${filePickHTML(A)}`;
      default: return html`<span class="om-ro">${d.render ? raw(d.render(rec, f)) : ""}</span>`;
    }
  }
  /** The inline "+ Option" form of a select property's editor (A: its data attributes). */
  const optForm = A => html`<form class="om-inline" data-form="om-opt" ${A}><input class="ctl sm" name="n" placeholder="${IT("addOption", "+ Option")}" aria-label="${LX("afd.addOption", "Add an option")}" maxlength="60"></form>`;
  /** The editor of an object or relation property: chips of the linked objects with remove buttons and a search box to add one. */
  function objEditorHTML(coll, id, f, rec) {
    const v = (rec.cf || {})[f.id] || []; const A = html`data-coll="${coll}" data-id="${id}" data-p="${f.id}"`;
    return html`<div class="om-obj"><span class="om-objchips">${v.map(OM.row).filter(Boolean).map(rw => html`<span class="om-objchip"><button type="button" class="afd-relchip om-chip" data-act="nav" data-route="${OM.route(rw)}">${icoH(OM.icon(rw))}${OM.title(rw)}</button><button type="button" class="icon-btn sm" data-act="om-obj-del" ${A} data-v="${rw.id}" aria-label="${IT("unlink", "Remove link to {name}", { name: OM.title(rw) })}">${icH("x")}</button></span>`)}</span><input class="ctl sm om-objq" data-om-objq="1" ${A} placeholder="${IT("linkObj", "Link an object…")}" aria-label="${IT("linkObj", "Link an object…")}" autocomplete="off"><div class="om-objhits" role="listbox"></div></div>`;
  }
  /** The search results under an object property's search box: matching objects of the allowed types, best first. */
  function objHits(inp) {
    const f = OM.prop(inp.dataset.p); const q = inp.value.trim().toLowerCase(); const box = inp.parentElement.querySelector(".om-objhits"); if (!box) return;
    const rec = (OM.row(inp.dataset.id) || {}).rec || {}; const have = new Set(((rec.cf || {})[inp.dataset.p]) || []);
    const hits = q ? OM.objects().filter(rw => rw.id !== inp.dataset.id && !have.has(rw.id) && OM.okType(f, rw) && OM.title(rw).toLowerCase().includes(q)).slice(0, 8) : [];
    // files (FULL-ANYTYPE gap 3): with no file record yet (made when one is picked) or with one, as files added in the Files library have (round-11 bug, test/g-notes.smoke.js GN-02)
    const fileOk = !f || !Array.isArray(f.objTypes) || !f.objTypes.length || f.objTypes.includes("file");
    const files = q && fileOk ? OM.fileList().filter(x => !have.has("fo-" + x.id) && !hits.some(h => h.id === "fo-" + x.id) && x.name.toLowerCase().includes(q)).slice(0, Math.max(0, 8 - hits.length)) : [];
    box.innerHTML = String(html`${hits.map(rw => html`<button type="button" class="om-objhit" role="option" data-act="om-obj-add" data-coll="${inp.dataset.coll}" data-id="${inp.dataset.id}" data-p="${inp.dataset.p}" data-v="${rw.id}">${icoH(OM.icon(rw))}<span>${OM.title(rw)}</span><span class="muted">${(OM.type(OM.typeIdOf(rw.rec, rw.coll)) || {}).name || ""}</span></button>`)}${files.map(x => html`<button type="button" class="om-objhit" role="option" data-act="om-obj-add" data-coll="${inp.dataset.coll}" data-id="${inp.dataset.id}" data-p="${inp.dataset.p}" data-v="fo-${x.id}" data-file="${x.id}"><span aria-hidden="true">📎</span><span>${x.name}</span><span class="muted">${LX("om.bt.file", "File")}</span></button>`)}`) || (q ? String(html`<p class="muted om-small">${IT("noHits", "No matching objects.")}</p>`) : "");
  }
  document.addEventListener("input", e => { const el = e.target; if (el && el.dataset && el.dataset.omObjq) objHits(el); });
  /** Fill a panel element ([data-om-props="coll:id"], optional data-only="propId", data-drawer: leave out project fields). */
  function fillPanel(el) {
    if (!el) return; const [coll, id] = el.dataset.omProps.split(":"); const rec = coll === "tasks" ? S.tasks[id] : OM.live(id); if (!rec) { el.innerHTML = ""; return; }
    const t = OM.type(OM.typeIdOf(rec, coll)); const pfs = coll === "tasks" && el.dataset.drawer ? (AFDB.fieldsOf(S.projects[rec.projectId]) || []).map(f => f.id) : [];
    let ids = OM.propsOf(rec, coll).filter(p => !pfs.includes(p)); if (el.dataset.only) ids = ids.filter(p => p === el.dataset.only).concat(ids.includes(el.dataset.only) ? [] : [el.dataset.only]);
    el.innerHTML = ids.length ? String(html`<div class="om-plist">${ids.map(pid => { const f = OM.prop(pid); if (!f) return ""; const local = !(t && t.props.includes(pid)); const d = PROP_TYPES[f.type] || {}; return html`<div class="om-prow" data-om-p="${pid}"><button type="button" class="om-pl" data-act="om-prop-edit" data-v="${pid}" title="${IT("propSettings", "Property settings")}"><span class="om-pi">${f.icon || d.icon || ""}</span>${f.name}</button><div class="om-pv">${editorHTML(coll, id, f, rec)}</div>${local && !el.dataset.only ? html`<button type="button" class="icon-btn sm" data-act="om-prop-rm" data-coll="${coll}" data-id="${id}" data-p="${pid}" aria-label="${IT("removeProp", "Remove {name} from this object", { name: f.name })}">${icH("x")}</button>` : ""}</div>`; })}</div>`) : "";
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
      ImportUI.deliver(x.name || "file", bytes, "application/octet-stream"); // saved as a file, never opened as a page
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
  U.mountPropEditor = el => { const [coll, id, p] = el.dataset.omPed.split(":"); const rec = recOf(coll, id); const f = OM.prop(p); if (rec && f) el.innerHTML = String(editorHTML(coll, id, f, rec)); };
  U.mountObjEditor = el => { const [coll, id, p] = el.dataset.omObjed.split(":"); const rec = recOf(coll, id); const f = OM.prop(p); if (rec && f) el.innerHTML = String(objEditorHTML(coll, id, f, rec)); };

  /* ================================================================ modals */
  function typePicker(coll, id) {
    const rw = OM.row(id); if (!rw) return; const cur = OM.typeIdOf(rw.rec, rw.coll);
    const list = OM.types().filter(t => t.id !== "project" && (rw.coll !== "projects")); const grp = (title, ts) => ts.length ? html`<div class="om-sec-t">${title}</div><div class="om-tpick">${ts.map(t => html`<button type="button" class="choice om-tp ${t.id === cur ? "on" : ""}" data-act="om-type-set" data-coll="${rw.coll}" data-id="${id}" data-v="${t.id}" data-q="${(t.name + " " + t.plural).toLowerCase()}"><span class="om-tpi">${t.icon}</span><span>${t.name}</span>${t.plane && t.plane !== "*" ? html`<span class="muted om-small">${(S.projects[t.plane] || {}).name || ""}</span>` : ""}</button>`)}</div>` : "";
    openModal(String(html`<h2>${IT("changeType", "Change type")}</h2><input class="ctl" id="om-tp-q" placeholder="${IT("findType", "Find a type")}" aria-label="${IT("findType", "Find a type")}" autocomplete="off">${grp(IT("pageTypes", "Pages and notes"), list.filter(t => t.layout !== "task" && t.layout !== "set" && t.layout !== "collection"))}${grp(LX("lf.s.tasks", "Tasks"), list.filter(t => t.layout === "task"))}${grp(IT("listTypes", "Queries and collections"), list.filter(t => t.layout === "set" || t.layout === "collection"))}<div class="row-btns"><button class="btn" data-act="om-new-type">${icH("plus")}${IT("newType", "New type")}</button><button class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button></div>`));
  }
  document.addEventListener("input", e => { if (e.target && e.target.id === "om-tp-q") { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll("#modalWrap .om-tp").forEach(b => { b.hidden = !!q && !b.dataset.q.includes(q); }); } });
  ACT["om-type-set"] = el => { closeModal(); const before = OM.row(el.dataset.id); const out = OM.changeType(el.dataset.coll, el.dataset.id, el.dataset.v); if (!out) return; toast(IT("typeChanged", "Now a {type}.", { type: (OM.type(el.dataset.v) || {}).name || "" })); if (before && out.coll !== before.coll) go(OM.route(out)); else { renderBody(); try { renderDrawer(); } catch (e) { /* no drawer */ } } };
  /** The Add property dialog of an object: existing properties not on it yet, or a new one, added to this object or to its type. */
  function addPropModal(coll, id) {
    const rw = OM.row(id); if (!rw) return; const have = new Set(OM.propsOf(rw.rec, rw.coll)); const t = OM.type(OM.typeIdOf(rw.rec, rw.coll));
    const list = OM.props().filter(f => !have.has(f.id));
    openModal(String(html`<h2>${IT("addProp", "Add property")}</h2>      <label class="switch"><input type="checkbox" id="om-ap-type" ${t && !t.plane ? "" : "disabled"}><span>${IT("toType", "Add to the type {type} (every object of it)", { type: t ? t.name : "" })}</span></label>
      <input class="ctl" id="om-ap-q" placeholder="${IT("findProp", "Find a property")}" aria-label="${IT("findProp", "Find a property")}" autocomplete="off">
      <div class="om-aplist">${list.length ? list.map(f => html`<button type="button" class="choice om-ap" data-act="om-ap-pick" data-coll="${rw.coll}" data-id="${id}" data-p="${f.id}" data-q="${f.name.toLowerCase()}"><span class="om-pi">${f.icon || (PROP_TYPES[f.type] || {}).icon || ""}</span><span>${f.name}</span><span class="muted om-small">${fmtLabel(f.type)}</span></button>`) : html`<p class="muted">${IT("allPropsUsed", "Every library property is already here.")}</p>`}</div>
      <form class="hstack om-newp" data-form="om-ap-new" data-coll="${rw.coll}" data-id="${id}"><input class="ctl" name="n" required maxlength="120" placeholder="${LX("afd.newPropPh", "New property name")}" aria-label="${LX("afd.newPropPh", "New property name")}"><select class="ctl" name="f" aria-label="${LX("i7.s.Format", "Format")}">${M.FORMATS.map(x => html`<option value="${x}">${fmtLabel(x)}</option>`)}</select><button class="btn primary">${icH("plus")}${LX("dx.org.create", "Create")}</button></form>
      <div class="row-btns"><button class="btn" data-act="close-modal">${LX("common.close", "Close")}</button></div>`));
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
    openModal(String(html`<h2>${IT("newType", "New type")}</h2><form class="stack" data-form="om-nt">
      <div class="hstack"><label class="om-icol">${LX("afd.icon", "Icon")}<input class="ctl om-icoin" name="i" value="📘" maxlength="4"></label><label class="om-grow">${LX("afd.personPh", "Name")}<input class="ctl" name="n" required maxlength="80" placeholder="${LX("w7u.g.tBook", "Book")}"></label><label class="om-grow">${IT("plural", "Plural")}<input class="ctl" name="p" maxlength="80" placeholder="${IT("pluralPh", "Books")}"></label></div>
      <label>${LX("afp.layout", "Layout")}<select class="ctl" name="l">${M.LAYOUTS.map(l => html`<option value="${l}">${IT("lay." + l, l)}</option>`)}</select></label>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${LX("dx.org.create", "Create")}</button></div></form>`));
  }
  ACT["form:om-nt"] = f => { const n = f.n.value.trim(); if (!n) return; const t = OM.createType({ name: n, plural: f.p.value, icon: [...f.i.value.trim()].slice(0, 2).join("") || "📄", layout: f.l.value }); closeModal(); go("type-" + t.id); };
  /** The New object dialog: type, name and template. */
  function newObjectModal(typeId) {
    const tid = typeId || "page"; const tpls = OM.templatesOf(tid);
    openModal(String(html`<h2>${IT("newObject", "New object")}</h2><form class="stack" data-form="om-no"><label>${LX("dx.pub.colType", "Type")}<select class="ctl" name="t" data-act-change="om-no-type">${raw(typeOpts(tid, { creatable: true }))}</select></label><label>${LX("afd.personPh", "Name")}<input class="ctl" name="n" maxlength="300"></label>
      <label>${LX("w11n.slashTpl", "Template")}<select class="ctl" name="tpl"><option value="">${IT("typeDefault", "The type's default")}</option><option value="-">${IT("blank", "Blank")}</option>${tpls.map(t => html`<option value="${t.id}">${AFP.titleOf(t)}</option>`)}</select></label>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${LX("dx.org.create", "Create")}</button></div></form>`));
  }
  ACT["om-no-type"] = el => newObjectModal(el.value);
  ACT["form:om-no"] = f => { const tpl = f.tpl.value; closeModal(); OM.createObject(f.t.value, { title: f.n.value, tplId: tpl === "-" ? null : tpl || undefined, open: true }); };
  /** The property settings dialog: name, format, options, which types use it, and delete. */
  function propModal(id) {
    const f = OM.prop(id); if (!f) return; const d = PROP_TYPES[f.type] || {};
    const used = OM.types({ noPlane: true }).filter(t => t.props.includes(id));
    openModal(String(html`<h2>${IT("propSettings", "Property settings")}</h2>
      <div class="stack"><div class="hstack"><input class="ctl sm om-icoin" value="${f.icon || ""}" placeholder="${d.icon || ""}" maxlength="4" data-act-change="om-pm" data-v="${id}" data-f="icon" aria-label="${LX("afd.icon", "Icon")}"><input class="ctl" value="${f.name}" maxlength="120" data-act-change="om-pm" data-v="${id}" data-f="title" aria-label="${LX("afd.personPh", "Name")}"></div>
      <label>${LX("i7.s.Format", "Format")}<select class="ctl" data-act-change="om-pm" data-v="${id}" data-f="ptype">${[...new Set(M.FORMATS.concat(Object.keys(PROP_TYPES)))].filter(k => PROP_TYPES[k]).map(k => html`<option value="${k}" ${k === f.type ? "selected" : ""}>${fmtLabel(k)}</option>`)}</select></label>
      ${d.options ? html`<div class="om-sec-t">${LX("afd.options", "Options")}</div>${(f.options || []).map(o => html`<div class="hstack om-optrow"><input type="color" value="${safeColor(o.color, OPT_COLORS[0])}" data-act-change="om-pm-opt" data-v="${id}" data-o="${o.id}" data-f="color" aria-label="${LX("gx.feedColor", "Colour of {name}", { name: o.name })}"><input class="ctl sm" value="${o.name}" data-act-change="om-pm-opt" data-v="${id}" data-o="${o.id}" data-f="name" aria-label="${LX("afd.optName", "Option name")}"><button type="button" class="icon-btn sm" data-act="om-pm-optdel" data-v="${id}" data-o="${o.id}" aria-label="${LX("afd.optDel", "Delete option {name}", { name: o.name })}">${icH("trash")}</button></div>`)}<form class="hstack" data-form="om-pm-optadd" data-v="${id}"><input class="ctl sm" name="n" maxlength="60" placeholder="${IT("addOption", "+ Option")}" aria-label="${LX("afd.addOption", "Add an option")}"></form>` : ""}
      ${f.type === "object" ? html`<div class="om-sec-t">${IT("limitTypes", "Only objects of these types (none: any object)")}</div><div class="om-shown">${OM.types().map(t => html`<label class="chip"><input type="checkbox" data-act-change="om-pm-types" data-v="${id}" data-t="${t.id}" ${(f.objTypes || []).includes(t.id) ? "checked" : ""}> ${t.icon + " " + t.name}</label>`)}</div>` : ""}
      ${f.type === "date" ? html`<label class="switch"><input type="checkbox" data-act-change="om-pm-time" data-v="${id}" ${f.format && f.format.time ? "checked" : ""}><span>${LX("afd.withTime", "Include a time")}</span></label>` : ""}
      <p class="muted om-small">${used.length ? IT("usedBy", "Used by: {types}", { types: used.map(t => t.name).join(", ") }) : IT("usedByNone", "No type uses it yet.")}</p></div>
      <div class="row-btns">${OM.live(id) ? html`<button class="btn danger" data-act="om-pm-del" data-v="${id}">${IT("delProp", "Delete from the library")}</button>` : ""}<button class="btn primary" data-act="om-modal-done">${LX("afd.done", "Done")}</button></div>`));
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
    openModal(String(html`<h2>${IT("addWidgetShort", "Add a widget")}</h2><form class="stack" data-form="om-w-add"><label>${LX("plx.show", "Show")}<select class="ctl" name="r">${opts.map(([v, l]) => html`<option value="${v}" ${v === ref ? "selected" : ""}>${l}</option>`)}</select></label><label>${IT("wStyle", "Widget style")}<select class="ctl" name="s">${OM.STYLES.map(s => html`<option value="${s}" ${s === "list" ? "selected" : ""}>${IT("ws." + s, s)}</option>`)}</select></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${LX("capture.add", "Add")}</button></div></form>`));
  }
  /** A page's layout dialog: layout (from its type by default), width and title alignment. */
  function layoutModal(id) {
    const p = OM.live(id); if (!p) return; const tl = (OM.type(OM.typeIdOf(p, "pages")) || {}).layout || "basic"; const w = Math.round(+p.width || 780);
    openModal(String(html`<h2>${LX("afp.layout", "Layout")}</h2><div class="stack">
      <label>${LX("afp.layout", "Layout")}<select class="ctl" data-act-change="om-lay" data-v="${id}" data-f="layout"><option value="">${IT("typeLayout", "The type's ({layout})", { layout: IT("lay." + tl, tl) })}</option>${["basic", "profile", "note", "bookmark"].map(l => html`<option value="${l}" ${p.layout === l ? "selected" : ""}>${IT("lay." + l, l)}</option>`)}</select></label>
      <label>${IT("width", "Width")} <output id="om-wout">${w}px</output><input type="range" min="480" max="1600" step="20" value="${w}" data-act-change="om-lay" data-v="${id}" data-f="width" aria-label="${IT("width", "Width")}"></label>
      <div class="seg" role="group" aria-label="${IT("align", "Title alignment")}">${["left", "center", "right"].map(a => html`<button type="button" class="${(p.align || "left") === a ? "on" : ""}" data-act="om-lay-align" data-v="${id}" data-a="${a}">${IT("al." + a, a)}</button>`)}</div>
      <button type="button" class="btn sm" data-act="om-lay-reset" data-v="${id}">${LX("ux.resetKey", "Reset")}</button></div><div class="row-btns"><button class="btn primary" data-act="close-modal">${LX("afd.done", "Done")}</button></div>`));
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
    const li = list => list.length ? html`<div class="list">${list.map(o => html`<div class="row" data-act="om-rel-go" data-route="${OM.route(o)}"><div class="row-main"><div class="row-title">${icoH(OM.icon(o))} ${OM.title(o)}</div><div class="row-meta"><span>${(OM.type(OM.typeIdOf(o.rec, o.coll)) || {}).name || ""}</span></div></div></div>`)}</div>` : html`<p class="muted">${IT("nothingDay", "Nothing.")}</p>`;
    openModal(String(html`<h2>${IT("relatedOf", "Related to {name}", { name: OM.title(rw) })}</h2><h3>${LX("dx.ed.linksTo", "Links to")}</h3>${li([...outIds].map(OM.row).filter(Boolean))}<h3>${LX("afp.backlinks", "Linked from")}</h3>${li(inn)}<div class="row-btns"><button class="btn" data-act="close-modal">${LX("common.close", "Close")}</button></div>`));
  }
  ACT["om-rel-go"] = el => { closeModal(); go(el.dataset.route); };
  /** Featured properties (FULL-ANYTYPE 131): which properties show under the title, for this object or for every object of
      its type (coll "type": a type's own choice, from its page). */
  function featModal(coll, id) {
    const isType = coll === "type"; const rw = isType ? null : OM.row(id) || (coll === "pages" && OM.live(id) ? { coll, id, rec: OM.live(id) } : null);
    const t = OM.type(isType ? id : rw && OM.typeIdOf(rw.rec, coll)); if (!t || (!isType && !rw)) return;
    const ids = isType ? t.props : OM.propsOf(rw.rec, coll); const cur = isType ? ((OM.typeRecPeek(t.id) || {}).featured || []) : OM.featOf(rw.rec, coll);
    const own = !isType && Array.isArray(rw.rec.featured);
    openModal(String(html`<form class="stack om-featf" data-form="om-feat" data-coll="${coll}" data-id="${id}"><h2>${IT("feat", "Featured properties")}</h2>
      ${ids.length ? html`<fieldset class="stack"><legend class="sr-only">${IT("feat", "Featured properties")}</legend>${ids.map(p => { const f = OM.prop(p); return f ? html`<label class="switch"><input type="checkbox" name="p" value="${p}" ${cur.includes(p) ? "checked" : ""}><span>${f.name}</span></label>` : ""; })}</fieldset>` : html`<p class="muted">${LX("afd.noProps", "No properties yet.")}</p>`}
      ${isType ? "" : html`<fieldset class="hstack om-feats"><legend>${IT("feat", "Featured properties")}</legend><label><input type="radio" name="s" value="o" ${own ? "checked" : ""}> ${IT("featObj", "This object")}</label><label><input type="radio" name="s" value="t" ${own ? "" : "checked"}> ${IT("featType", "Every {type}", { type: t.name })}</label></fieldset>`}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${LX("dx.cm.save", "Save")}</button></div></form>`));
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
      el.innerHTML = String(html`${OM.featOf(rw.rec, coll).map(p => { const f = OM.prop(p); if (!f) return ""; const t = ptxt(f, OM.val(rw, "cf:" + p).value); const shown = t ? t : html`<span class="muted">—</span>`;
        const edit = !ro && !["object", "relation", "files"].includes(f.type) && !(PROP_TYPES[f.type] || {}).computed;
        return html`<li class="om-featp"><span class="muted">${f.name}</span> ${edit ? html`<button type="button" class="om-featv" data-act="om-feat-ed" data-coll="${coll}" data-id="${id}" data-p="${p}" aria-label="${IT("featEdit", "Edit {name}", { name: f.name })}">${shown}</button>` : shown}</li>`; })}`);
    });
  }
  /* a featured value clicked: its editor in place, focused; leaving the line draws the values again */
  ACT["om-feat-ed"] = el => {
    const { coll, id, p } = el.dataset; const f = OM.prop(p); const rec = recOf(coll, id); if (!f || !rec) return;
    const box = document.createElement("span"); box.className = "om-featv on"; box.innerHTML = String(editorHTML(coll, id, f, rec)); el.replaceWith(box);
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
    const tabs = html`<nav class="zk-tabs om-tabs" aria-label="${IT("library", "Library")}">${[["library", IT("tabObjects", "Objects")], ["library-types", IT("types", "Types")], ["library-props", LX("afd.props", "Properties")]].map(([r, l]) => html`<button type="button" class="zk-tab ${S.route === r ? "on" : ""}" data-act="nav" data-route="${r}" ${S.route === r ? html`aria-current="page"` : ""}>${l}</button>`)}</nav>`;
    if (tab === "types") {
      const counts = new Map(); OM.objects().forEach(rw => { const t = OM.typeIdOf(rw.rec, rw.coll); counts.set(t, (counts.get(t) || 0) + 1); });
      return String(html`${tabs}<div class="hstack om-bar"><button type="button" class="btn primary" data-act="om-new-type">${icH("plus")}${IT("newType", "New type")}</button></div><div class="list">${OM.types().map(t => html`<div class="row om-trow2" data-act="nav" data-route="type-${t.id}" role="link" tabindex="0"><div class="row-main"><div class="row-title">${t.icon} ${t.name}${t.plural ? html` <span class="muted">· ${t.plural}</span>` : ""}</div><div class="row-meta"><span>${IT("lay." + t.layout, t.layout)}</span><span>${IT("countN", "{count, plural, one {# object} other {# objects}}", { count: counts.get(t.id) || 0 })}</span>${t.builtin ? html`<span>${IT("builtIn", "Built in")}</span>` : ""}${t.plane ? html`<span>${t.plane === "*" ? IT("everyProject", "Every project") : (S.projects[t.plane] || {}).name || ""}</span>` : ""}</div></div></div>`)}</div>`);
    }
    if (tab === "props") {
      const ps = OM.props();
      return String(html`${tabs}<form class="hstack om-bar" data-form="om-lp-new"><input class="ctl" name="n" required maxlength="120" placeholder="${LX("afd.newPropPh", "New property name")}" aria-label="${LX("afd.newPropPh", "New property name")}"><select class="ctl" name="f" aria-label="${LX("i7.s.Format", "Format")}">${M.FORMATS.map(x => html`<option value="${x}">${fmtLabel(x)}</option>`)}</select><button class="btn primary">${icH("plus")}${LX("dx.org.create", "Create")}</button></form><div class="list">${ps.map(f => { const used = OM.types({ noPlane: true }).filter(t => t.props.includes(f.id)).length; return html`<div class="row om-prow2" data-act="om-prop-edit" data-v="${f.id}" role="button" tabindex="0"><div class="row-main"><div class="row-title"><span class="om-pi">${f.icon || (PROP_TYPES[f.type] || {}).icon || ""}</span> ${f.name}</div><div class="row-meta"><span>${fmtLabel(f.type)}</span><span>${IT("nTypes", "{count, plural, one {# type} other {# types}}", { count: used })}</span>${f.rec && f.rec.src && S.projects[f.rec.src] ? html`<span>${IT("fromProject", "From {project}", { project: S.projects[f.rec.src].name })}</span>` : ""}</div></div></div>`; })}</div>`);
    }
    return String(html`${tabs}${raw(U.libObjects ? U.libObjects() : "")}`); // the objects tab is js/objects/objects-views.js's
  }
  ACT["form:om-lp-new"] = f => { const n = f.n.value.trim(); if (!n) return; const p = OM.createProp({ name: n, ptype: f.f.value }); renderBody(); propModal(p.id); };
  /** A type's page: icon, name, plural, layout, default template, its properties (add, order, remove), its templates and its objects in a view. */
  function typeBody(id) {
    const t = OM.type(id); if (!t) return ""; const tpls = OM.templatesOf(id); const ro = t.id === "project";
    const pchips = t.props.map((pid, i) => { const f = OM.prop(pid); return f ? html`<span class="chip om-tprop"><button type="button" class="om-pl" data-act="om-prop-edit" data-v="${pid}">${f.icon || (PROP_TYPES[f.type] || {}).icon || ""} ${f.name}</button><button type="button" class="icon-btn sm" data-act="om-tp-move" data-t="${id}" data-v="${pid}" data-d="-1" ${i ? "" : "disabled"} aria-label="${LX("afd.moveUp", "Move up")}">↑</button><button type="button" class="icon-btn sm" data-act="om-tp-rm" data-t="${id}" data-v="${pid}" aria-label="${IT("removeFromType", "Remove {name} from the type", { name: f.name })}">${icH("x")}</button></span>` : ""; }).filter(Boolean);
    const avail = OM.props().filter(f => !t.props.includes(f.id));
    const head = html`<div class="card om-thead"><div class="om-tgrid">
      <label class="om-icol">${LX("afd.icon", "Icon")}<input class="ctl om-icoin" value="${t.icon}" maxlength="4" data-act-change="om-t-set" data-t="${id}" data-f="icon" ${ro ? "disabled" : ""}></label>
      <label class="om-grow">${LX("afd.personPh", "Name")}<input class="ctl" value="${t.name}" maxlength="80" data-act-change="om-t-set" data-t="${id}" data-f="title" ${ro ? "disabled" : ""}></label>
      ${t.plane ? "" : html`<label class="om-grow">${IT("plural", "Plural")}<input class="ctl" value="${t.plural}" maxlength="80" data-act-change="om-t-set" data-t="${id}" data-f="plural" ${ro ? "disabled" : ""}></label>`}
      <label>${LX("afp.layout", "Layout")}<select class="ctl" data-act-change="om-t-set" data-t="${id}" data-f="layout" ${t.builtin || t.plane ? "disabled" : ""}>${M.LAYOUTS.map(l => html`<option value="${l}" ${l === t.layout ? "selected" : ""}>${IT("lay." + l, l)}</option>`)}</select></label>
      ${t.plane || ro ? "" : html`<label>${IT("defTpl", "Default template")}<select class="ctl" data-act-change="om-t-set" data-t="${id}" data-f="tplId"><option value="">${IT("blank", "Blank")}</option>${tpls.map(p => html`<option value="${p.id}" ${t.tplId === p.id ? "selected" : ""}>${AFP.titleOf(p)}</option>`)}</select></label>`}</div>
      ${t.plane ? html`<p class="muted om-small">${IT("planeNote", "Work-item type of {project}", { project: t.plane === "*" ? IT("everyProject", "Every project") : (S.projects[t.plane] || {}).name || "" })}</p>` : ""}
      <div class="hstack om-tacts">${ro ? "" : html`<button type="button" class="btn primary" data-act="om-t-new" data-t="${id}">${icH("plus")}${IT("newOf", "New {type}", { type: t.name })}</button>`}${ro || t.plane ? "" : html`<button type="button" class="btn" data-act="om-feat-pick" data-coll="type" data-id="${id}">${icH("star")}${IT("feat", "Featured properties")}</button>`}<button type="button" class="btn" data-act="om-home" data-route="type-${id}">${icH("home")}${IT("setHome", "Set as homepage")}</button>${t.plane || t.id === "project" || ro ? "" : OM.defType().id === id ? html`<span class="chip om-defchip">${icH("check")}${IT("isDefType", "Default type")}</span>` : html`<button type="button" class="btn" data-act="om-deftype" data-v="${id}">${icH("star")}${IT("setDefType", "Set as default type")}</button>`}${t.plane || t.id === "project" || ro ? "" : html`<label class="switch om-descdef"><input type="checkbox" data-act-change="om-t-desc" data-t="${id}" ${(OM.typeRecPeek(id) || {}).showDesc ? "checked" : ""}><span>${IT("descDefault", "Show the description under the title")}</span></label>`}<button type="button" class="btn" data-act="om-widget-add" data-v="type:${id}">${icH("plus")}${IT("addWidget", "Add to sidebar as a widget")}</button>${t.builtin || t.plane ? "" : html`<button type="button" class="btn danger" data-act="om-t-del" data-t="${id}">${icH("trash")}${IT("delType", "Delete type")}</button>`}</div></div>`;
    const props = ro ? "" : html`<section class="om-sec"><h3>${LX("afd.props", "Properties")}</h3><div class="om-tprops">${pchips.length ? pchips : html`<span class="muted">${LX("afd.noProps", "No properties yet.")}</span>`}</div><div class="hstack"><select class="ctl sm" data-act-change="om-tp-add" data-t="${id}" aria-label="${IT("addFromLib", "Add from the library")}"><option value="">${IT("addFromLib", "Add from the library")}</option>${avail.map(f => html`<option value="${f.id}">${f.name} · ${fmtLabel(f.type)}</option>`)}</select><form class="hstack" data-form="om-tp-new" data-t="${id}"><input class="ctl sm" name="n" maxlength="120" placeholder="${LX("afd.newPropPh", "New property name")}" aria-label="${LX("afd.newPropPh", "New property name")}" required><select class="ctl sm" name="f" aria-label="${LX("i7.s.Format", "Format")}">${M.FORMATS.map(x => html`<option value="${x}">${fmtLabel(x)}</option>`)}</select><button class="btn sm">${icH("plus")}${LX("dx.org.create", "Create")}</button></form></div></section>`;
    const tsec = t.plane || ro ? "" : html`<section class="om-sec"><h3>${LX("w11n.tplBox", "Templates")}</h3><div class="om-tpls">${tpls.map(p => html`<div class="om-tplc card"><button type="button" class="om-open" data-act="nav" data-route="page-${p.id}">${icoH(p.icon || "📋")}<span>${AFP.titleOf(p)}</span></button><label class="switch sm"><input type="radio" name="om-def-${id}" data-act-change="om-t-def" data-t="${id}" data-v="${p.id}" ${t.tplId === p.id ? "checked" : ""}><span>${LX("afe.color.default", "Default")}</span></label></div>`)}<button type="button" class="btn" data-act="om-tpl-new" data-t="${id}">${icH("plus")}${LX("w11n.tplAdd", "New template")}</button></div></section>`;
    return String(html`${head}${props}${tsec}<section class="om-sec"><h3>${t.plural || t.name}</h3>${raw(U.viewsHTML ? U.viewsHTML("type:" + id) : "")}</section>`); // the views are js/objects/objects-views.js's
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
    "om-tpl-new": el => { const t = OM.type(el.dataset.t); if (!t) return; const box = NoteTemplates.tplBox(); const p = AFP.create({ title: IT("tplName", "{type} template", { type: t.name }), parentId: box.id }); AFP.update(p.id, { tplType: t.id }); if (!t.tplId) OM.updateType(t.id, { tplId: p.id }); go("page-" + p.id); },
    "om-t-del": el => { const t = OM.type(el.dataset.t); if (!t) return; const n = OM.objects().filter(rw => OM.typeIdOf(rw.rec, rw.coll) === t.id).length; openModal(String(html`<h2>${IT("delTypeQ", "Delete the type {type}?", { type: t.name })}</h2><p>${IT("delTypeSub", "{count, plural, one {# object has this type.} other {# objects have this type.}}", { count: n })}</p><label class="switch"><input type="checkbox" id="om-del-objs"><span>${IT("delTypeObjs", "Also move its objects to the Trash")}</span></label><div class="row-btns"><button class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn danger" data-act="om-t-del-go" data-t="${t.id}">${IT("delType", "Delete type")}</button></div>`)); },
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
