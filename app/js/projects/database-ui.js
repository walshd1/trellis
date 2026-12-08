/* Database views and property editors, the part loaded on first use (prefix afd, strings afd.*, plx.*, w12u.*, xo.*): the grid
 * (inline cell editing with a keyboard cursor, column picker, drag to reorder and resize, sort, column calculations, grouping,
 * CSV / XLSX export), a board grouped by a property (swimlanes, card drag between groups), gallery, feed, form and chart views,
 * the database calendar (month grid, drag to another day), the property editors in the task drawer and the cell dialog, and the
 * property manager (add, rename, retype with conversion, options, number formats, relations, rollups, duplicate, delete).
 * js/projects/database.js (AFDB, PROP_TYPES) keeps the values, property types, columns, grouping, property writes, the list views,
 * the office export's sheets and the Filter.compile / Filter.search replacement, and stubs every ACT, AFTER, DRAWER_SECTIONS entry
 * and document listener this file fills in, at its old place: it loads this file as the Lazy group "database" (with
 * js/projects/database-calendar.js) on first use (a database view, the drawer of a project task, an action) or when idle.
 * Exposes on AFDB: openProperties, editorHTML, calcValue, lastRows, moveCard, calMove, resizeColumn, saved (exports, a test hook),
 *   _ui {view, drawer, mountExt, afterGrid} and _ev (DOM handlers) for database.js's stubs. Uses AFDB._h (database.js helpers).
 * Registers: ACT afd-set, afd-multi, form:afd-addopt, afd-range, afd-cl-tog, afd-cl-del, form:afd-cl-add, afd-rel-del, afd-rel-add,
 *   afd-file-del, form:afd-file-add, afd-file-att, afd-modal-done, afd-pm-*, form:afd-pm-add, form:afd-opt-add, afd-opt-name,
 *   afd-opt-color, afd-opt-move, afd-opt-del, afd-fmt, afd-rel-target, afd-roll, afd-selall, afd-noop, afd-calc, afd-colmove, pj-tcol,
 *   pj-tsort, afd-csv, afd-xlsx, afd-cell, form:afd-kb-add, afd-form-edit, afd-form-again, afd-form-meta,
 *   afd-form-field, form:afd-form-submit, afd-chart, afd-chart-sel, afd-cal-nav (each replacing database.js's Lazy.act stub); the
 *   views' style rules (appended to database.js's style element, so the cascade order is unchanged).
 * Lazy (not at start-up). Tests: appflowy-db.smoke.js (AFD-xx), wave9-ui.smoke.js, wave9-ai.smoke.js, objects.smoke.js,
 *   r2-bugs.smoke.js, plane-a.smoke.js, wave12-ui.smoke.js, features.smoke.js. Design notes: CONTRACT.md, projects chapter. */
"use strict";
(() => {
  if (typeof window === "undefined") return;
  const W = AFDB, EV = W._ev;
  const { IT, PU, st, OPT_COLORS, SERIES, nid, isEmpty, msDay, fieldsOf, projOf, typeOf, fieldFor, getV, setV, optOf, optByName, fmtNum, parseNum, fmtD, safeUrl, taskTitle, pl, fileHref, numAgg, typeLabel,
    PRIOS, BI, biLabel, ownerFields, colDef, colTextR, groupables, gkey, canGroup, groupsFor, applyGroup, ownerTasksAll, addField, convertField, duplicateField, deleteField,
    viewOf, vset, propsBtn, groupSelect, cardPicker, coverOf, cardPropsHTML, viewTasks, orderCmp, gridCols, sortRows, ui0, shownGroups, calSettingsHTML, css } = W._h;
  /* ================================================================ full editors (drawer, cell pop-up, PROP_TYPES.edit) */
  const peopleList = () => `<datalist id="afd-people">${[...new Set(TrellisSpaces.membersOf(TrellisSpaces.openWs()).map(m => m.name).concat((S.settings.people || []).map(p => p.name)))].map(n => `<option value="${esc(n)}"></option>`).join("")}</datalist>`;
  /** The editor for task t's property f in the drawer and the cell dialog, by type (number, select, multi-select, status, date, date range, checkbox, URL, e-mail, phone, person, relation, files, text); computed types read-only. */
  function editorHTML(t, f) {
    const v = getV(t, f), d = typeOf(f), A = `data-id="${esc(t.id)}" data-x="${esc(f.id)}"`, lab = esc(f.name);
    if (d.computed) return `<span class="afd-ro">${d.render(t, f) || `<span class="muted">${esc(IT("empty", "Empty"))}</span>`}</span>`;
    switch (f.type) {
      case "number": return `<input class="ctl sm" type="number" step="any" ${A} data-act-change="afd-set" value="${esc(v == null ? "" : v)}" aria-label="${lab}">`;
      case "select": return `<select class="ctl sm" ${A} data-act-change="afd-set" aria-label="${lab}"><option value="">${esc(IT("none", "None"))}</option>${(f.options || []).map(o => `<option value="${esc(o.id)}" ${v === o.id ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select>`;
      case "multi": return `<div class="afd-multi" role="group" aria-label="${lab}">${(f.options || []).map(o => `<label class="afd-mopt" style="--oc:${esc(safeColor(o.color, OPT_COLORS[0]))}"><input type="checkbox" ${A} data-v="${esc(o.id)}" data-act-change="afd-multi" ${(v || []).includes(o.id) ? "checked" : ""}><span>${esc(o.name)}</span></label>`).join("")}<form class="afd-inline" data-form="afd-addopt" ${A}><input class="ctl sm" name="n" placeholder="${esc(IT("addOption", "Add an option"))}" aria-label="${esc(IT("addOption", "Add an option"))}"></form></div>`;
      case "date": return `<input class="ctl sm" type="${f.format && f.format.time ? "datetime-local" : "date"}" ${A} data-act-change="afd-set" value="${esc(v ? (f.format && f.format.time ? (String(v).length > 10 ? v : v + "T09:00") : String(v).slice(0, 10)) : "")}" aria-label="${lab}">`;
      case "daterange": return `<span class="afd-range"><input class="ctl sm" type="date" ${A} data-v="start" data-act-change="afd-range" value="${esc((v && v.start) || "")}" aria-label="${esc(IT("rangeStart", "{name} start", { name: f.name }))}"><span aria-hidden="true">→</span><input class="ctl sm" type="date" ${A} data-v="end" data-act-change="afd-range" value="${esc((v && v.end) || "")}" aria-label="${esc(IT("rangeEnd", "{name} end", { name: f.name }))}"></span>`;
      case "checkbox": return `<label class="switch"><input type="checkbox" ${A} data-act-change="afd-set" ${v ? "checked" : ""}><span>${lab}</span></label>`;
      case "url": { const u = safeUrl(v); return `<span class="afd-urled"><input class="ctl sm" type="url" ${A} data-act-change="afd-set" value="${esc(v || "")}" placeholder="https://" aria-label="${lab}">${u ? `<a class="btn sm" href="${esc(u)}" target="_blank" rel="noopener" data-act="afd-link">${esc(IT("openLink", "Open"))}</a>` : ""}</span>`; }
      case "person": return `<input class="ctl sm" list="afd-people" ${A} data-act-change="afd-set" value="${esc(pl(v))}" aria-label="${lab}" placeholder="${esc(IT("personPh", "Name"))}">${peopleList()}`;
      case "checklist": return `<div class="afd-cl">${(v || []).map(i => `<div class="afd-cli"><input type="checkbox" ${A} data-v="${esc(i.id)}" data-act-change="afd-cl-tog" ${i.done ? "checked" : ""} aria-label="${esc(i.text)}"><span class="${i.done ? "done" : ""}">${esc(i.text)}</span><button class="icon-btn sm" data-act="afd-cl-del" ${A} data-v="${esc(i.id)}" aria-label="${esc(IT("removeItem", "Remove {name}", { name: i.text }))}">${ic("x")}</button></div>`).join("")}<form class="afd-inline" data-form="afd-cl-add" ${A}><input class="ctl sm" name="n" placeholder="${esc(IT("addItem", "Add an item"))}" aria-label="${esc(IT("addItem", "Add an item"))}"></form></div>`;
      case "relation": { const ids = (v || []).filter(id => taskTitle(id)); return `<div class="afd-rel">${ids.map(id => `<span class="afd-relchip"><button class="afd-rellink" data-act="open" data-id="${esc(id)}">${esc(taskTitle(id))}</button><button class="icon-btn sm" data-act="afd-rel-del" ${A} data-v="${esc(id)}" aria-label="${esc(IT("removeItem", "Remove {name}", { name: taskTitle(id) }))}">${ic("x")}</button></span>`).join("")}<input class="ctl sm" data-afd-relq ${A} placeholder="${esc(IT("relFind", "Find a task to link"))}" aria-label="${esc(IT("relFind", "Find a task to link"))}" autocomplete="off"><div class="afd-relres" data-afd-relres="${esc(t.id + ":" + f.id)}"></div></div>`; }
      case "files": { const atts = (t.attachments || []).filter(a => !(v || []).some(x => x.url === "att:" + a.id)); return `<div class="afd-files">${(v || []).map(x => { const h = fileHref(t, x); return `<span class="afd-filechip">${h ? `<a href="${esc(h)}" target="_blank" rel="noopener" data-act="afd-link">${ic("clip")}${esc(x.name || x.url)}</a>` : esc(x.name || "")}<button class="icon-btn sm" data-act="afd-file-del" ${A} data-v="${esc(x.id)}" aria-label="${esc(IT("removeItem", "Remove {name}", { name: x.name || x.url }))}">${ic("x")}</button></span>`; }).join("")}
        <form class="afd-inline" data-form="afd-file-add" ${A}><input class="ctl sm" name="u" placeholder="${esc(IT("fileUrl", "Paste a link to a file"))}" aria-label="${esc(IT("fileUrl", "Paste a link to a file"))}"></form>${atts.length ? `<select class="ctl sm" ${A} data-act-change="afd-file-att" aria-label="${esc(IT("fileAtt", "Add one of the task's attachments"))}"><option value="">${esc(IT("fileAtt", "Add one of the task's attachments"))}</option>${atts.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select>` : ""}</div>`; }
      default:
        if (f.type !== "text" && d.edit && d.edit !== PROP_TYPES.text.edit && !d.inline) return `<div class="afd-ext" data-afd-ext="${esc(t.id + ":" + f.id)}">${d.render(t, f)}</div>`;
        return `<input class="ctl sm" ${A} data-act-change="afd-set" value="${esc(v == null ? "" : v)}" aria-label="${lab}">`;
    }
  }
  /** Wrap an editor handler fn(t, f, el, e) for the task and property named on the element (data-id, data-x); a drawer form is redrawn afterwards with the same field focused. */
  const withTF = fn => (el, e) => {
    const t = S.tasks[el.dataset.id]; const f = t && fieldsOf(projOf(t)).find(x => x.id === el.dataset.x); if (!t || !f) return; fn(t, f, el, e);
    if (el.closest && el.closest("#drawer") && el.tagName === "FORM" && typeof renderDrawer === "function") { const sel = `[data-form="${CSS.escape(String(el.dataset.form))}"][data-id="${CSS.escape(String(t.id))}"][data-x="${CSS.escape(String(f.id))}"] input`; st().refocus = null; renderDrawer(); const x = document.querySelector("#drawer " + sel); if (x) x.focus(); return; }
    refreshModal();
  };
  ACT["afd-set"] = withTF((t, f, el) => { const d = typeOf(f); let v = el.type === "checkbox" ? el.checked : el.value; if (f.type === "date") v = el.value ? el.value : null; else if (f.type === "select") v = el.value || null; else if (f.type === "person") { v = el.value.trim(); if (v && typeof ensurePerson === "function") ensurePerson(v); } else if (f.type !== "checkbox") v = d.parse(v, f); setV(t, f, v); });
  ACT["afd-multi"] = withTF((t, f, el) => { let v = (getV(t, f) || []).filter(x => x !== el.dataset.v); if (el.checked) v.push(el.dataset.v); setV(t, f, v); });
  ACT["form:afd-addopt"] = withTF((t, f, form) => { const n = form.n.value.trim(); if (!n) return; const p = projOf(t); const pf = fieldsOf(p).find(x => x.id === f.id); let o = optByName(pf, n); if (!o) { o = { id: nid(), name: n, color: OPT_COLORS[((pf.options || []).length + 1) % OPT_COLORS.length] }; pf.options = (pf.options || []).concat([o]); saveProject(p); } setV(t, pf, [...new Set((getV(t, pf) || []).concat([o.id]))]); form.n.value = ""; });
  ACT["afd-range"] = withTF((t, f, el) => { const v = Object.assign({ start: null, end: null }, getV(t, f) || {}); v[el.dataset.v] = el.value || null; if (v.start && v.end && v.end < v.start) [v.start, v.end] = [v.end, v.start]; setV(t, f, v.start || v.end ? v : null); });
  ACT["afd-cl-tog"] = withTF((t, f, el) => setV(t, f, (getV(t, f) || []).map(i => (i.id === el.dataset.v ? Object.assign({}, i, { done: el.checked }) : i))));
  ACT["afd-cl-del"] = withTF((t, f, el) => setV(t, f, (getV(t, f) || []).filter(i => i.id !== el.dataset.v)));
  ACT["form:afd-cl-add"] = withTF((t, f, form) => { const n = form.n.value.trim(); if (!n) return; setV(t, f, (getV(t, f) || []).concat([{ id: nid(), text: n, done: false }])); form.n.value = ""; st().refocus = `[data-form="afd-cl-add"][data-id="${CSS.escape(String(t.id))}"][data-x="${CSS.escape(String(f.id))}"] input`; });
  ACT["afd-rel-del"] = withTF((t, f, el) => setV(t, f, (getV(t, f) || []).filter(id => id !== el.dataset.v)));
  ACT["afd-rel-add"] = withTF((t, f, el) => { if (el.dataset.v === t.id) return; setV(t, f, [...new Set((getV(t, f) || []).concat([el.dataset.v]))]); });
  ACT["afd-file-del"] = withTF((t, f, el) => setV(t, f, (getV(t, f) || []).filter(x => x.id !== el.dataset.v)));
  ACT["form:afd-file-add"] = withTF((t, f, form) => { const u = form.u.value.trim(); if (!u) return; const url = safeUrl(u); if (!url) { toast(IT("badUrl", "That doesn't look like a web address.")); return; } setV(t, f, (getV(t, f) || []).concat([{ id: nid(), name: decodeURIComponent(url.replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/^.*\//, "")) || url, url }])); form.u.value = ""; });
  ACT["afd-file-att"] = withTF((t, f, el) => { const a = (t.attachments || []).find(x => x.id === el.value); if (!a) return; setV(t, f, (getV(t, f) || []).concat([{ id: nid(), name: a.name, url: "att:" + a.id }])); });
  // links in cells carry data-act="afd-link" with no handler, so the cell's own action doesn't fire and the browser follows them
  EV.relq = e => { // the relation editor: matching tasks as you type
    const q = e.target.closest && e.target.closest("[data-afd-relq]"); if (!q) return;
    const t = S.tasks[q.dataset.id]; const f = t && fieldsOf(projOf(t)).find(x => x.id === q.dataset.x); const box = q.parentNode.querySelector("[data-afd-relres]"); if (!f || !box) return;
    const s = lc(q.value.trim()); const have = new Set(getV(t, f) || []); const pid = f.relation && f.relation.projectId;
    const hits = s ? all().filter(x => x.id !== t.id && !have.has(x.id) && (!pid || x.projectId === pid) && lc(x.title).includes(s)).slice(0, 8) : [];
    box.innerHTML = hits.map(x => `<button class="afd-relhit" data-act="afd-rel-add" data-id="${esc(t.id)}" data-x="${esc(f.id)}" data-v="${esc(x.id)}">${esc(x.title || IT("untitled", "Untitled"))}${S.projects[x.projectId] ? ` <span class="muted">${esc(S.projects[x.projectId].name)}</span>` : ""}</button>`).join("") || (s ? `<span class="muted">${esc(IT("relNone", "No matching tasks"))}</span>` : "");
  };
  /* cell pop-up editor for complex types (multi-select, checklist, files, relation, date range) */
  function openCellEditor(t, f) { st().modal = { id: t.id, x: f.id }; renderCellModal(); }
  /** Open (or redraw) the cell dialog for st().modal: the property's editor for one task, with Done. */
  function renderCellModal() {
    const m = st().modal; const t = m && S.tasks[m.id]; const f = t && fieldsOf(projOf(t)).find(x => x.id === m.x); if (!f) return;
    openModal(`<div class="afd-modal"><h2>${esc(f.icon || typeOf(f).icon)} ${esc(f.name)}</h2><p class="sub">${esc(t.title || IT("untitled", "Untitled"))}</p><div class="afd-edbox" data-afd-edbox></div><div class="row-btns"><button class="btn primary" data-act="afd-modal-done">${esc(IT("done", "Done"))}</button></div></div>`);
    const box = document.querySelector("#modalWrap [data-afd-edbox]"); if (box) typeOf(f).edit(t, f, box);
    const r = st().refocus; st().refocus = null; if (r) { const el = document.querySelector("#modalWrap " + r); if (el) el.focus(); }
  }
  /** After a change, redraw whichever database dialog is open (cell dialog or property manager) on the next tick. */
  function refreshModal() { const mw = document.getElementById("modalWrap"); if (st().modal && mw && !mw.hidden && mw.querySelector("[data-afd-edbox]")) setTimeout(renderCellModal, 0); else if (st().pm && mw && !mw.hidden && mw.querySelector("[data-afd-pm]")) setTimeout(renderPM, 0); }
  ACT["afd-modal-done"] = () => { st().modal = null; closeModal(); };
  /* ================================================================ drawer: the task's properties */
  /** The drawer's Properties section for task t: each property of its project (those its work-item type shows) with its editor,
   *  read-only in an archived project, and the Edit properties button; "" for a task outside a project. */
  const drawerHTML = t => {
    if (!t || t.deletedAt) return ""; const p = projOf(t); if (!p) return "";
    const fs = fieldsOf(p).filter(f => !W.fieldVisible || W.fieldVisible(t, f)); const ro = p.status === "archived"; // js/plane/types.js: each work-item type shows its own properties
    const head = `<div class="section-t afd-dhead"><span>${esc(IT("props", "Properties"))}</span>${ro ? "" : `<button class="btn sm" data-act="afd-pm-open" data-v="${esc(p.id)}">${ic("edit")}${esc(fs.length ? IT("editProps", "Edit properties") : IT("addProp", "Add a property"))}</button>`}</div>`;
    if (!fs.length) return `<div class="afd-drawer">${head}</div>`;
    return `<div class="afd-drawer">${head}<div class="afd-dprops">${fs.map(f => `<div class="afd-dprop"><span class="afd-dlab" title="${esc(typeLabel(f.type))}"><span class="afd-ficon" aria-hidden="true">${esc(f.icon || typeOf(f).icon || "")}</span>${esc(f.name)}</span><div class="afd-dval">${ro ? typeOf(f).render(t, f) : editorHTML(t, f)}</div></div>`).join("")}</div></div>`;
  };
  /** After a render: extension types (js/ai/ai-writer.js) mount their own editors in the drawer, once per element. */
  const mountExt = () => {
    document.querySelectorAll("#drawer [data-afd-ext]:not([data-mounted])").forEach(el => { const [id, x] = el.dataset.afdExt.split(":"); const t = S.tasks[id]; const f = t && fieldsOf(projOf(t)).find(y => y.id === x); el.dataset.mounted = "1"; if (f) try { typeOf(f).edit(t, f, el); } catch (e) { console.error(e); } });
  };

  /* ================================================================ property manager (modal) */
  const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CNY", "INR", "CAD", "AUD", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "BRL", "MXN", "KRW", "RUB", "TRY", "ZAR", "IDR", "THB", "VND", "ILS", "UAH", "AED", "SGD", "HKD", "NZD"];
  /** The rollup calculations [fn, label] a rollup property offers (count rows or values, sum, average, median, min, max, percent checked, show values). */
  const ROLLUP_FNS = () => [["count", IT("r.count", "Count rows")], ["countValues", IT("r.countValues", "Count values")], ["sum", IT("c.sum", "Sum")], ["avg", IT("c.avg", "Average")], ["median", IT("c.median", "Median")], ["min", IT("c.min", "Min")], ["max", IT("c.max", "Max")], ["pctChecked", IT("c.pctChecked", "Percent checked")], ["show", IT("r.show", "Show values")]];
  /** The <option>s of every registered property type (icon and label), cur selected. */
  const typeOptions = cur => Object.keys(PROP_TYPES).map(k => `<option value="${esc(k)}" ${cur === k ? "selected" : ""}>${esc(PROP_TYPES[k].icon || "")} ${esc(typeLabel(k))}</option>`).join("");
  function pmProject() { const pm = st().pm; return pm && S.projects[pm.pid]; }
  /** The property manager dialog for the open project: each property with type, icon, rename, options, number format, rollup / formula settings, duplicate and delete (with confirmation), plus the add form and pmExtras rows. */
  function pmHTML() {
    const p = pmProject(); if (!p) return ""; const pm = st().pm; const fs = fieldsOf(p);
    const rows = fs.map((f, i) => {
      const open = pm.open === f.id; const d = typeOf(f);
      let more = "";
      if (open) {
        if (d.options) more += `<div class="afd-pm-sub"><div class="lbl">${esc(IT("options", "Options"))}</div>${(f.options || []).map((o, j) => `<div class="afd-pm-opt"><span class="afd-swatch" style="background:${esc(safeColor(o.color, OPT_COLORS[0]))}"></span><input class="ctl sm" value="${esc(o.name)}" data-act-change="afd-opt-name" data-x="${esc(f.id)}" data-v="${esc(o.id)}" aria-label="${esc(IT("optName", "Option name"))}"><select class="ctl sm" data-act-change="afd-opt-color" data-x="${esc(f.id)}" data-v="${esc(o.id)}" aria-label="${esc(IT("optColor", "Option colour"))}">${OPT_COLORS.map((c, k) => `<option value="${c}" ${o.color === c ? "selected" : ""}>${esc([IT("col.gray", "Grey"), IT("col.blue", "Blue"), IT("col.orange", "Orange"), IT("col.aqua", "Aqua"), IT("col.yellow", "Yellow"), IT("col.pink", "Pink"), IT("col.green", "Green"), IT("col.violet", "Violet"), IT("col.red", "Red")][k])}</option>`).join("")}</select><button class="icon-btn sm" data-act="afd-opt-move" data-x="${esc(f.id)}" data-v="${esc(o.id)}" data-d="-1" ${j === 0 ? "disabled" : ""} aria-label="${esc(IT("moveUp", "Move up"))}">↑</button><button class="icon-btn sm" data-act="afd-opt-del" data-x="${esc(f.id)}" data-v="${esc(o.id)}" aria-label="${esc(IT("optDel", "Delete option {name}", { name: o.name }))}">${ic("trash")}</button></div>`).join("")}<form class="afd-inline" data-form="afd-opt-add" data-x="${esc(f.id)}"><input class="ctl sm" name="n" placeholder="${esc(IT("addOption", "Add an option"))}" aria-label="${esc(IT("addOption", "Add an option"))}"></form></div>`;
        if (f.type === "number" || f.type === "rollup") { const fm = f.format || {}; more += `<div class="afd-pm-sub hstack"><label class="lbl">${esc(IT("numFormat", "Number format"))}<select class="ctl sm" data-act-change="afd-fmt" data-x="${esc(f.id)}" data-v="style">${[["plain", IT("fmt.plain", "Number")], ["thousands", IT("fmt.thousands", "Number with thousands separator")], ["percent", IT("fmt.percent", "Percent")], ["currency", IT("fmt.currency", "Currency")]].map(([k, l]) => `<option value="${k}" ${(fm.style || "plain") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>${fm.style === "currency" ? `<label class="lbl">${esc(IT("currency", "Currency"))}<select class="ctl sm" data-act-change="afd-fmt" data-x="${esc(f.id)}" data-v="currency">${CURRENCIES.map(c => `<option ${(fm.currency || "USD") === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>` : ""}<label class="lbl">${esc(IT("decimals", "Decimal places"))}<select class="ctl sm" data-act-change="afd-fmt" data-x="${esc(f.id)}" data-v="decimals"><option value="">${esc(IT("auto", "Automatic"))}</option>${[0, 1, 2, 3, 4].map(n => `<option value="${n}" ${String(fm.decimals) === String(n) ? "selected" : ""}>${n}</option>`).join("")}</select></label><span class="muted">${esc(IT("example", "Example: {v}", { v: fmtNum(1234.5, f) }))}</span></div>`; }
        if (f.type === "date") more += `<div class="afd-pm-sub"><label class="switch"><input type="checkbox" data-act-change="afd-fmt" data-x="${esc(f.id)}" data-v="time" ${f.format && f.format.time ? "checked" : ""}><span>${esc(IT("withTime", "Include a time"))}</span></label></div>`;
        if (f.type === "relation") more += `<div class="afd-pm-sub"><label class="lbl">${esc(IT("relTarget", "Link to tasks in"))}<select class="ctl sm" data-act-change="afd-rel-target" data-x="${esc(f.id)}"><option value="">${esc(IT("anyProject", "Any project"))}</option>${Object.values(S.projects).filter(x => !x.deletedAt).sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option value="${esc(x.id)}" ${f.relation && f.relation.projectId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label></div>`;
        if (f.type === "rollup") {
          const r = f.rollup || {}; const rels = fs.filter(x => x.type === "relation"); const rel = rels.find(x => x.id === r.rel);
          const tp = rel && rel.relation && rel.relation.projectId ? S.projects[rel.relation.projectId] : p;
          const targets = [["title", biLabel("title")], ["done", biLabel("done")], ["percent", biLabel("percent")], ["estimate", biLabel("estimate")], ["priority", biLabel("priority")], ["due", biLabel("due")]].concat(fieldsOf(tp).filter(x => x.type !== "rollup").map(x => ["cf:" + x.id, x.name]));
          more += `<div class="afd-pm-sub hstack">${rels.length ? `<label class="lbl">${esc(IT("rollRel", "Relation"))}<select class="ctl sm" data-act-change="afd-roll" data-x="${esc(f.id)}" data-v="rel"><option value="">—</option>${rels.map(x => `<option value="${esc(x.id)}" ${r.rel === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label><label class="lbl">${esc(IT("rollTarget", "Property"))}<select class="ctl sm" data-act-change="afd-roll" data-x="${esc(f.id)}" data-v="target"><option value="">—</option>${targets.map(([k, l]) => `<option value="${esc(k)}" ${r.target === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><label class="lbl">${esc(IT("rollFn", "Calculate"))}<select class="ctl sm" data-act-change="afd-roll" data-x="${esc(f.id)}" data-v="fn">${ROLLUP_FNS().map(([k, l]) => `<option value="${k}" ${(r.fn || "count") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>` : `<span class="muted">${esc(IT("rollNeedRel", "Add a Relation property first; a rollup summarises the tasks it links to."))}</span>`}</div>`;
        }
        if (!more) more = `<div class="afd-pm-sub muted">${esc(IT("noSettings", "This type has no other settings."))}</div>`;
      }
      const del = pm.confirm === f.id ? `<button class="btn danger sm" data-act="afd-pm-del" data-x="${esc(f.id)}">${esc(IT("delConfirm", "Delete property and its values"))}</button>` : `<button class="icon-btn sm" data-act="afd-pm-del" data-x="${esc(f.id)}" aria-label="${esc(IT("delProp", "Delete property {name}", { name: f.name }))}" title="${esc(IT("delete", "Delete"))}">${ic("trash")}</button>`;
      return `<div class="afd-pm-row" data-afd-f="${esc(f.id)}"><div class="afd-pm-main"><input class="ctl sm afd-pm-icon" value="${esc(f.icon || "")}" placeholder="${esc(d.icon || "")}" maxlength="4" data-act-change="afd-pm-icon" data-x="${esc(f.id)}" aria-label="${esc(IT("icon", "Icon"))}" title="${esc(IT("iconTip", "Type or paste an emoji"))}"><input class="ctl sm afd-pm-name" value="${esc(f.name)}" data-act-change="afd-pm-name" data-x="${esc(f.id)}" aria-label="${esc(IT("propName", "Property name"))}"><select class="ctl sm" data-act-change="afd-pm-type" data-x="${esc(f.id)}" aria-label="${esc(IT("propType", "Property type"))}">${typeOptions(f.type)}</select>${typeof d.pmRow === "function" ? d.pmRow(f) : "" /* per-type control, e.g. AI translation language (js/ai/ai-writer.js, wave 9) */}
        <span class="afd-pm-btns"><button class="icon-btn sm" data-act="afd-pm-move" data-x="${esc(f.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(IT("moveUp", "Move up"))}">↑</button><button class="icon-btn sm" data-act="afd-pm-move" data-x="${esc(f.id)}" data-d="1" ${i === fs.length - 1 ? "disabled" : ""} aria-label="${esc(IT("moveDown", "Move down"))}">↓</button><button class="icon-btn sm ${open ? "on" : ""}" data-act="afd-pm-more" data-x="${esc(f.id)}" aria-expanded="${open}" aria-label="${esc(IT("propSettings", "Settings for {name}", { name: f.name }))}" title="${esc(IT("settings", "Settings"))}">${ic("dots")}</button><button class="icon-btn sm" data-act="afd-pm-dup" data-x="${esc(f.id)}" aria-label="${esc(IT("dupProp", "Duplicate property {name}", { name: f.name }))}" title="${esc(IT("duplicate", "Duplicate"))}">${ic("copy")}</button>${del}</span></div>${more}</div>`;
    }).join("");
    return `<div class="afd-pm" data-afd-pm><h2>${esc(IT("propsOf", "Properties of {name}", { name: p.name }))}</h2><p class="sub">${esc(IT("pmSub", "Every task in this project can hold a value for each property. Changing a type converts the values that fit."))}</p>
      <div class="afd-pm-list">${rows || `<p class="muted">${esc(IT("noProps", "No properties yet."))}</p>`}</div>
      <form class="afd-pm-add hstack" data-form="afd-pm-add"><input class="ctl" name="n" placeholder="${esc(IT("newPropPh", "New property name"))}" aria-label="${esc(IT("newPropPh", "New property name"))}" required><select class="ctl" name="type" aria-label="${esc(IT("propType", "Property type"))}">${typeOptions("text")}</select><button class="btn primary">${ic("plus")}${esc(IT("addProp", "Add a property"))}</button></form>
      ${W.pmExtras.map(f => { try { return f(p) || ""; } catch (e) { console.error(e); return ""; } }).join("")}
      ${pm.msg ? `<p class="afd-pm-msg" role="status">${esc(pm.msg)}</p>` : ""}<div class="row-btns"><button class="btn" data-act="afd-pm-close">${esc(IT("done", "Done"))}</button></div></div>`;
  }
  /** Open (or redraw) the property manager and move focus to the element it asked for (st().pm.focus). */
  function renderPM() { const h = pmHTML(); if (h) openModal(h); const f = st().pm && st().pm.focus; if (f) { st().pm.focus = null; const el = document.querySelector("#modalWrap " + f); if (el) el.focus(); } }
  W.openProperties = pid => { st().pm = { pid, open: null, confirm: null, msg: "" }; renderPM(); };
  ACT["afd-pm-open"] = el => { let pid = el.dataset.v; if (!pid || !S.projects[pid]) { const c = PU().ctxOf && PU().ctxOf(el); pid = c && c.kind === "project" ? c.o.id : null; } if (!pid) { toast(IT("pmNeedProject", "Properties belong to projects. Open a project to add or change them.")); return; } st().pop = null; W.openProperties(pid); if (el.dataset.focus === "add") { st().pm.focus = '[data-form="afd-pm-add"] input'; renderPM(); } };
  ACT["afd-pm-close"] = () => { st().pm = null; closeModal(); renderBody(); };
  /** Wrap a property manager handler fn(project, field, el) for the property named on the element; saves the project and redraws unless it returns false. */
  const withF = fn => el => { const p = pmProject(); const f = p && fieldsOf(p).find(x => x.id === el.dataset.x); if (!f) return; st().pm.msg = ""; const r = fn(p, f, el); if (r !== false) { saveProject(p); renderPM(); } };
  ACT["form:afd-pm-add"] = form => { const p = pmProject(); if (!p) return; const n = form.n.value.trim(); if (!n) return; const f = addField(p, n, form.type.value); st().pm.open = typeOf(f).options || f.type === "number" || f.type === "rollup" || f.type === "relation" ? f.id : null; st().pm.msg = IT("added", "Added {name}.", { name: f.name }); st().pm.focus = '[data-form="afd-pm-add"] input'; renderPM(); };
  ACT["afd-pm-name"] = withF((p, f, el) => { const n = el.value.trim(); if (!n) { el.value = f.name; return false; } f.name = n.slice(0, 80); });
  ACT["afd-pm-icon"] = withF((p, f, el) => { f.icon = [...el.value.trim()].slice(0, 2).join(""); });
  ACT["afd-pm-type"] = withF((p, f, el) => { const old = f.type; const n = convertField(p, f, el.value); st().pm.msg = IT("converted", "Changed {name} from {from} to {to}; {n, plural, one {# value kept} other {# values kept}}.", { name: f.name, from: typeLabel(old), to: typeLabel(f.type), n }); if (typeOf(f).options || f.type === "rollup" || f.type === "number") st().pm.open = f.id; });
  ACT["afd-pm-more"] = withF((p, f) => { st().pm.open = st().pm.open === f.id ? null : f.id; return true; });
  ACT["afd-pm-dup"] = withF((p, f) => { const c = duplicateField(p, f); st().pm.msg = IT("added", "Added {name}.", { name: c.name }); });
  ACT["afd-pm-del"] = withF((p, f) => { if (st().pm.confirm !== f.id) { st().pm.confirm = f.id; return true; } st().pm.confirm = null; deleteField(p, f); st().pm.msg = IT("deleted", "Deleted {name}.", { name: f.name }); });
  ACT["afd-pm-move"] = withF((p, f, el) => { const a = p.fields, i = a.indexOf(f), j = i + (+el.dataset.d); if (j < 0 || j >= a.length) return false; a.splice(i, 1); a.splice(j, 0, f); });
  ACT["form:afd-opt-add"] = el => withF((p, f) => { const n = el.n.value.trim(); if (!n || optByName(f, n)) return false; f.options = (f.options || []).concat([{ id: nid(), name: n.slice(0, 80), color: OPT_COLORS[((f.options || []).length + 1) % OPT_COLORS.length] }]); st().pm.focus = `[data-form="afd-opt-add"][data-x="${f.id}"] input`; })(el);
  ACT["afd-opt-name"] = withF((p, f, el) => { const o = optOf(f, el.dataset.v); const n = el.value.trim(); if (!o || !n) return false; o.name = n.slice(0, 80); });
  ACT["afd-opt-color"] = withF((p, f, el) => { const o = optOf(f, el.dataset.v); if (!o) return false; o.color = el.value; });
  ACT["afd-opt-move"] = withF((p, f, el) => { const a = f.options || [], o = optOf(f, el.dataset.v), i = a.indexOf(o), j = i + (+el.dataset.d); if (!o || j < 0 || j >= a.length) return false; a.splice(i, 1); a.splice(j, 0, o); });
  ACT["afd-opt-del"] = withF((p, f, el) => { const id = el.dataset.v; f.options = (f.options || []).filter(o => o.id !== id); ownerTasksAll(p).forEach(t => { const v = (t.cf || {})[f.id]; if (v === id || (Array.isArray(v) && v.includes(id))) { const cf = Object.assign({}, t.cf); if (Array.isArray(v) && v.length > 1) cf[f.id] = v.filter(x => x !== id); else delete cf[f.id]; t.cf = cf; saveTask(t); } }); });
  ACT["afd-fmt"] = withF((p, f, el) => { f.format = Object.assign({}, f.format, { [el.dataset.v]: el.type === "checkbox" ? el.checked : el.value }); });
  ACT["afd-rel-target"] = withF((p, f, el) => { f.relation = { projectId: el.value || "" }; });
  ACT["afd-roll"] = withF((p, f, el) => { f.rollup = Object.assign({ fn: "count" }, f.rollup, { [el.dataset.v]: el.value }); if (el.dataset.v === "target") { const tf = Object.values(S.projects).flatMap(fieldsOf).find(x => "cf:" + x.id === el.value); f.rollup.targetName = tf ? tf.name : ""; } });
  /** A board / gallery card for task t: cover, title, done box, property chips and subtask count; draggable when the view allows moving cards. */
  function cardHTML(t, v, R, draggable) {
    const cover = coverOf(t, v) || ((t.coverId && (t.attachments || []).find(a => a.id === t.coverId)) ? (typeof attSrc === "function" ? attSrc(t.attachments.find(a => a.id === t.coverId)) : "/_blob/" + t.coverId) : "");
    const props = cardPropsHTML(t, { cardProps: Array.isArray(v.cardProps) ? v.cardProps : Array.isArray(v.displayProps) ? v.displayProps : (W.defaultProps && W.defaultProps(R, v)) || ["due", "priority", "tags", "assignee"] }, R); // displayProps: the Plane Display menu (js/plane/views.js)
    return `<div class="kb-card afd-card ${isDoneStatus(t) ? "is-done" : ""}" data-act="open" data-id="${esc(t.id)}" data-afd-card="${esc(t.id)}" ${draggable ? `draggable="true"` : ""} tabindex="0">${cover ? `<img class="kb-cover" src="${esc(cover)}" alt="">` : ""}<div class="kb-title">${isDoneStatus(t) ? ic("check", "i kb-done") : ""}${esc(t.title) || `<em>${esc(IT("untitled", "Untitled"))}</em>`}</div>${props ? `<div class="row-meta afd-cprops">${props}</div>` : ""}</div>`;
  }

  /* ================================================================ Grid (table view): editing, reorder, resize, hide, calculations, grouping */
  /** The labels of the column calculations (Calculate, Count, Empty, Sum, Average, Earliest …) in the interface language. */
  const CALC_LABEL = () => ({ none: IT("c.none", "Calculate"), count: IT("c.count", "Count"), empty: IT("c.empty", "Empty"), filled: IT("c.filled", "Not empty"), pctEmpty: IT("c.pctEmpty", "Percent empty"), pctFilled: IT("c.pctFilled", "Percent not empty"), sum: IT("c.sum", "Sum"), avg: IT("c.avg", "Average"), median: IT("c.median", "Median"), min: IT("c.min", "Min"), max: IT("c.max", "Max"), checked: IT("c.checked", "Checked"), unchecked: IT("c.unchecked", "Unchecked"), pctChecked: IT("c.pctChecked", "Percent checked"), earliest: IT("c.earliest", "Earliest"), latest: IT("c.latest", "Latest") });
  /** The calculations a column offers: the counts for every column, plus number, checkbox or date calculations by its kind. */
  const calcsFor = c => ["none", "count", "empty", "filled", "pctEmpty", "pctFilled"].concat(c.kind === "number" ? ["sum", "avg", "median", "min", "max"] : c.kind === "check" ? ["checked", "unchecked", "pctChecked"] : c.kind === "date" ? ["earliest", "latest"] : []);
  /** The text of calculation fn over column c for rows (counts, percentages, sums and averages formatted like the column, checked counts, earliest / latest dates). */
  function calcValue(fn, c, rows) {
    const vals = rows.map(t => c.raw(t)); const n = rows.length; const filled = vals.filter(v => !isEmpty(v) && !(c.key === "priority" && !v)).length;
    const pct = x => (n ? Math.round((x / n) * 1000) / 10 + "%" : "—");
    const numFmt = x => (x == null ? "—" : c.prop ? fmtNum(x, c.prop) || String(x) : c.key === "estimate" ? fmtEst(Math.round(x)) : c.key === "percent" ? Math.round(x * 10) / 10 + "%" : String(Math.round(x * 100) / 100));
    switch (fn) {
      case "count": return String(n); case "empty": return String(n - filled); case "filled": return String(filled);
      case "pctEmpty": return pct(n - filled); case "pctFilled": return pct(filled);
      case "sum": case "avg": case "median": case "min": case "max": return numFmt(numAgg(fn, vals.map(v => (typeof v === "boolean" ? (v ? 1 : 0) : parseNum(v))).filter(v => v != null)));
      case "checked": return String(vals.filter(Boolean).length); case "unchecked": return String(n - vals.filter(Boolean).length); case "pctChecked": return pct(vals.filter(Boolean).length);
      case "earliest": case "latest": { const ds = vals.map(v => (typeof v === "number" ? msDay(v) : v && typeof v === "object" ? v.start : v)).filter(Boolean).sort(); const d = fn === "earliest" ? ds[0] : ds[ds.length - 1]; return d ? fmtD(d) : "—"; }
    }
    return "";
  }
  W.calcValue = calcValue;
  /** The inline editor for a grid cell (priority / status select, list, date, number, text…), focused by the caller; data-afd-editor marks it. */
  function cellEditorHTML(t, c) {
    const ed = `data-afd-editor class="afd-ed"`; const raw = c.raw(t);
    const kind = c.builtin ? c.inline : c.inline;
    if (kind === "prio") return `<select ${ed} aria-label="${esc(c.label)}">${PRIOS.map(p => `<option value="${p}" ${(raw || 0) === p ? "selected" : ""}>${esc(p ? prioLabel(p) : IT("noPriority", "No priority"))}</option>`).join("")}</select>`;
    if (kind === "status") return `<select ${ed} aria-label="${esc(c.label)}">${["inbox", "next", "waiting", "someday", "reference", "done"].map(s => `<option value="${s}" ${(isDoneStatus(t) ? "done" : t.status) === s ? "selected" : ""}>${esc(STATUS[s])}</option>`).join("")}</select>`;
    if (kind === "select") { const f = c.fOf(t); return f ? `<select ${ed} aria-label="${esc(c.label)}"><option value="">${esc(IT("none", "None"))}</option>${(f.options || []).map(o => `<option value="${esc(o.id)}" ${raw === o.id ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select>` : ""; }
    if (kind === "date") { const timed = (raw && String(raw).length > 10) || (c.prop && c.prop.format && c.prop.format.time); return `<input ${ed} type="${timed ? "datetime-local" : "date"}" value="${esc(raw ? (timed ? (String(raw).length > 10 ? raw : raw + "T09:00") : String(raw).slice(0, 10)) : "")}" aria-label="${esc(c.label)}">`; }
    if (kind === "number") return `<input ${ed} type="text" inputmode="decimal" value="${esc(raw == null ? "" : c.key === "estimate" ? fmtEst(raw) : raw)}" aria-label="${esc(c.label)}">`;
    if (kind === "list") return `<input ${ed} type="text" value="${esc((raw || []).join(", "))}" aria-label="${esc(c.label)}">`;
    // Plane columns (js/plane/views.js): a choice list from the column (state, cycle, estimate, parent) and comma-separated names (assignees, modules)
    if (kind === "choice") { const cur = c.b.value ? c.b.value(t) : raw; return `<select ${ed} aria-label="${esc(c.label)}">${c.b.choices(t).map(([v, l]) => `<option value="${esc(v)}" ${String(cur == null ? "" : cur) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`; }
    if (kind === "names") { const id = "afd-dl-" + c.key.replace(/\W/g, ""); return `<input ${ed} type="text" list="${id}" value="${esc((raw || []).join(", "))}" aria-label="${esc(c.label)}"><datalist id="${id}">${(c.b.options ? c.b.options(t) : []).map(n => `<option value="${esc(n)}">`).join("")}</datalist>`; }
    if (kind === "person") return `<input ${ed} type="text" list="afd-people" value="${esc(pl(raw))}" aria-label="${esc(c.label)}">${peopleList()}`;
    return `<input ${ed} type="${kind === "url" ? "url" : "text"}" value="${esc(raw == null ? "" : raw)}" aria-label="${esc(c.label)}">`;
  }
  /** The grid (table) view: header with sort, resize and menus, rows grouped or flat with the cursor and inline editing, calculations row, add row, and the view toolbar. */
  function gridHTML(R, v, tasks) {
    const u = st(), pu = ui0(); const cols = gridCols(R, v).map(k => colDef(k, R)); const sort = Array.isArray(v.sort) ? v.sort.filter(s => colDef(s[0], R)) : [];
    const rows = sortRows(viewTasks(R, v, tasks), cols, sort, R, v);
    const ed = u.edit && u.edit.vid === v.id ? u.edit : null; const cur = u.cursor && u.cursor.vid === v.id ? u.cursor : null;
    const all = ["done", "num", "title", "status", "priority", "tags", "contexts", "assignee", "due", "start", "end", "percent", "estimate", "doneAt", "created", "updated"].concat(W.EXTRA_COLS).filter(k => (PU().TCOLS || {})[k]).concat(ownerFields(R).map(f => "cf:" + f.id));
    const vis = cols.map(c => c.key);
    const pick = pu.pop === "cols" ? `<div class="pj-pop afd-pop" role="menu"><div class="afd-colpick">${vis.map((k, i) => { const c = colDef(k, R); return `<div class="afd-colrow"><label><input type="checkbox" data-act-change="pj-tcol" data-v="${esc(k)}" checked> ${esc(c.label)}</label><span><label class="afd-wrapsw" title="${esc(LX("w12u.wrapTip", "Long text in {name} wraps onto several lines; off keeps each cell on one line.", { name: c.label }))}"><input type="checkbox" data-act-change="w12u-wrap" data-v="${esc(k)}" ${(v.nowrap || {})[k] ? "" : "checked"} aria-label="${esc(LX("w12u.wrapFor", "Wrap text in {name}", { name: c.label }))}">${esc(LX("w12u.wrap", "Wrap text"))}</label><button class="icon-btn sm" data-act="afd-colmove" data-v="${esc(k)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(IT("colLeft", "Move {name} left", { name: c.label }))}">←</button><button class="icon-btn sm" data-act="afd-colmove" data-v="${esc(k)}" data-d="1" ${i === vis.length - 1 ? "disabled" : ""} aria-label="${esc(IT("colRight", "Move {name} right", { name: c.label }))}">→</button></span></div>`; }).join("")}${all.filter(k => !vis.includes(k)).map(k => { const c = colDef(k, R); return c ? `<div class="afd-colrow"><label><input type="checkbox" data-act-change="pj-tcol" data-v="${esc(k)}"> ${esc(c.label)}</label></div>` : ""; }).join("")}</div><p class="muted afd-hint">${esc(IT("colHint", "Drag a column header to move it; drag its right edge to resize."))}</p></div>` : "";
    const W0 = v.colW || {}; const NW = v.nowrap || {}; // NW: columns with Wrap text off (wave 12)
    const wcss = k => (W0[k] ? `style="width:${+W0[k]}px;min-width:${+W0[k]}px;max-width:${+W0[k]}px"` : "");
    const th = cols.map(c => { const i = sort.findIndex(s => s[0] === c.key); const s = sort[i]; return `<th class="${s ? "sorted" : ""} tc-${esc(c.key.startsWith("cf:") ? "cf" : c.key)}" data-act="pj-tsort" data-v="${esc(c.key)}" data-afd-col="${esc(c.key)}" draggable="${R.ro ? "false" : "true"}" ${wcss(c.key)} title="${esc(IT("thTip", "Click to sort; Shift-click adds a second sort. Drag to move."))}" aria-sort="${s ? (s[1] === "asc" ? "ascending" : "descending") : "none"}">${c.icon ? `<span class="afd-ficon" aria-hidden="true">${esc(c.icon)}</span>` : ""}${esc(c.label)}${s ? `<span class="tb-arrow">${s[1] === "asc" ? "▲" : "▼"}${sort.length > 1 ? `<sub>${i + 1}</sub>` : ""}</span>` : ""}<span class="col-resize" data-act="afd-noop" data-afd-resize="${esc(c.key)}" aria-hidden="true"></span></th>`; }).join("") + (R.kind === "project" && !R.ro ? `<th class="afd-addcol"><button class="icon-btn sm" data-act="afd-pm-open" data-v="${esc(R.o.id)}" data-focus="add" aria-label="${esc(IT("addProp", "Add a property"))}" title="${esc(IT("addProp", "Add a property"))}">${ic("plus")}</button></th>` : "");
    const ncol = cols.length + 1 + (R.kind === "project" && !R.ro ? 1 : 0); // + the selection column (Plane spreadsheet: select rows, then bulk edit)
    W.lastRows[v.id] = rows.map(t => t.id);
    const selTd = t => `<td class="afd-selc"><input type="checkbox" class="pick" data-act="pick" data-id="${esc(t.id)}" ${S.sel.has(t.id) ? "checked" : ""} aria-label="${esc(IT("selRow", "Select {name}", { name: t.title || IT("untitled", "Untitled") }))}"></td>`;
    const rowHTML = t => `<tr data-id="${esc(t.id)}" class="${isDoneStatus(t) ? "is-done" : ""} ${S.openId === t.id ? "sel" : ""} ${S.sel.has(t.id) ? "picked" : ""}">${selTd(t)}${cols.map(c => {
      const editing = ed && ed.r === t.id && ed.c === c.key; const isCur = cur && cur.r === t.id && cur.c === c.key;
      let inner = editing ? cellEditorHTML(t, c) : c.html(t);
      if (!editing && c.key === "title") inner = `<span class="afd-tcell">${inner}<button class="icon-btn sm afd-open" data-act="open" data-id="${esc(t.id)}" aria-label="${esc(IT("openRow", "Open {name}", { name: t.title || IT("untitled", "Untitled") }))}" title="${esc(IT("openRowT", "Open"))}">${ic("arrowr")}</button></span>`;
      return `<td class="tc-${esc(c.key.startsWith("cf:") ? "cf" : c.key)} ${isCur ? "afd-cur" : ""} ${editing ? "afd-editing" : ""} ${NW[c.key] ? "afd-nowrap" : ""}" data-act="afd-cell" data-afd-cell data-r="${esc(t.id)}" data-c="${esc(c.key)}" tabindex="${isCur || (!cur && false) ? 0 : -1}" ${wcss(c.key)}>${inner}</td>`; }).join("")}${ncol > cols.length + 1 ? "<td></td>" : ""}</tr>`;
    let body = "";
    const groups = v.groupBy ? groupsFor(v.groupBy, rows, R) : null;
    if (groups) groups.forEach(g => { const key = "afdg-" + v.id + "-" + g.id; const col = S.ui.expanded[key] === false; body += `<tr class="afd-grow"><td colspan="${ncol}"><button class="twisty ${col ? "" : "open"}" data-act="afd-gtwist" data-v="${esc(key)}" aria-label="${esc(IT("toggleGroup", "Show or hide {name}", { name: g.label }))}">${ic("arrowr")}</button>${g.color ? `<span class="afd-gdot" style="background:${esc(safeColor(g.color))}"></span>` : ""}<b>${esc(g.label)}</b> <span class="n">${g.items.length}</span></td></tr>` + (col ? "" : g.items.map(rowHTML).join("")); });
    else body = typeof W11P !== "undefined" && W11P.win ? W11P.win(rows, rowHTML, { kind: "tr", cols: ncol, keep: t => !!((ed && ed.r === t.id) || (cur && cur.r === t.id)) }) : rows.map(rowHTML).join(""); // long grids in windows (js/core/render-perf.js)
    const calcs = v.calcs || {}; const CL = CALC_LABEL();
    const foot = `<tr class="afd-calc"><td class="afd-selc"></td>${cols.map(c => { const fn = calcs[c.key] || "none"; return `<td class="tc-${esc(c.key.startsWith("cf:") ? "cf" : c.key)}" ${wcss(c.key)}><select class="afd-calcsel ${fn === "none" ? "" : "on"}" data-act-change="afd-calc" data-v="${esc(c.key)}" aria-label="${esc(IT("calcFor", "Calculation for {name}", { name: c.label }))}">${calcsFor(c).map(k => `<option value="${k}" ${fn === k ? "selected" : ""}>${esc(k === "none" ? CL.none : CL[k] + (fn === k ? ": " + calcValue(k, c, rows) : ""))}</option>`).join("")}</select>${fn !== "none" ? `<span class="afd-calcv" data-afd-calc="${esc(c.key)}">${esc(calcValue(fn, c, rows))}</span>` : ""}</td>`; }).join("")}${ncol > cols.length + 1 ? "<td></td>" : ""}</tr>`;
    const bar = `<div class="filters pj-toolbar afd-bar"><span class="pj-popwrap afd-popwrap"><button class="btn sm" data-act="pj-pop" data-v="cols" aria-expanded="${pu.pop === "cols"}">${ic("table")}${esc(IT("columns", "Columns"))}</button>${pick}</span>${propsBtn(R)}${groupSelect(R, v, IT("noGroup", "No grouping"))}<button class="btn sm" data-act="afd-csv">${ic("archive")}${esc(IT("csv", "Export CSV"))}</button><button class="btn sm" data-act="afd-xlsx">${ic("archive")}${esc(IT("xlsx", "Export XLSX"))}</button><button class="btn sm" data-act="xo-open-view" data-ok="${esc(R.kind)}" data-oid="${esc(R.o.id)}" data-vid="${esc(v.id)}">${ic("archive")}${esc(LX("xo.export", "Export…"))}</button>${sort.length ? `<button class="btn sm" data-act="pj-tsort-clear">${esc(IT("clearSort", "Clear sort"))}</button><span class="muted">${sort.map(([k, d]) => `${esc(colDef(k, R).label)} ${d === "asc" ? "↑" : "↓"}`).join(", ")}</span>` : ""}</div>`;
    return `${bar}<div class="tb-wrap"><table class="tb afd-grid" data-afd-grid="${esc(v.id)}"><thead><tr><th class="afd-selc"><input type="checkbox" data-act="afd-selall" data-v="${esc(v.id)}" ${rows.length && rows.every(t => S.sel.has(t.id)) ? "checked" : ""} aria-label="${esc(IT("selAll", "Select all rows"))}"></th>${th}</tr></thead><tbody>${body || `<tr><td colspan="${ncol}" class="muted">${esc(IT("noRows", "No tasks to show."))}</td></tr>`}</tbody><tfoot>${foot}</tfoot></table></div>
      ${R.kind === "project" && !R.ro ? `<form class="inline-add" data-form="pj-add-row"><input class="ctl" name="t" placeholder="${esc(IT("addRow", "+ Add a task"))}" aria-label="${esc(IT("addRowA", "Add a task"))}"></form>` : ""}`;
  }
  W.lastRows = {};
  ACT["afd-selall"] = (el, e) => { e.stopPropagation(); const ids = W.lastRows[el.dataset.v] || []; const all = ids.length && ids.every(id => S.sel.has(id)); ids.forEach(id => (all ? S.sel.delete(id) : S.sel.add(id))); render(); };
  ACT["afd-noop"] = () => {};
  ACT["afd-calc"] = el => vset(el, v => { v.calcs = Object.assign({}, v.calcs); if (el.value === "none") delete v.calcs[el.dataset.v]; else v.calcs[el.dataset.v] = el.value; });
  ACT["afd-colmove"] = el => vset(el, (v, c) => { const R = { kind: c.kind, o: c.o }; const a = gridCols(R, v).slice(); const i = a.indexOf(el.dataset.v), j = i + (+el.dataset.d); if (i < 0 || j < 0 || j >= a.length) return; a.splice(i, 1); a.splice(j, 0, el.dataset.v); v.cols = a; });
  // column picker and sort: same action names as project-pages.js (kept for its tests), extended to property columns and a custom order
  ACT["pj-tcol"] = el => vset(el, (v, c) => { const R = { kind: c.kind, o: c.o }; let a = gridCols(R, v).slice(); const k = el.dataset.v; if (el.checked && !a.includes(k)) a.push(k); if (!el.checked) a = a.filter(x => x !== k); if (!a.length) a = ["title"]; v.cols = a;
    if (k.startsWith("cf:")) { const h = (v.hiddenProps || []).filter(x => x !== k); if (!el.checked) h.push(k); v.hiddenProps = h; } });
  ACT["pj-tsort"] = (el, ev) => {
    if (S.ui.afdNoSort) { S.ui.afdNoSort = false; return; }
    vset(el, (v, c) => { const R = { kind: c.kind, o: c.o }; const col = el.dataset.v; let s = (Array.isArray(v.sort) ? v.sort : []).filter(x => colDef(x[0], R)); const multi = ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey); const i = s.findIndex(x => x[0] === col);
      if (multi) { if (i >= 0) s[i] = [col, s[i][1] === "asc" ? "desc" : "asc"]; else s.push([col, "asc"]); } else s = i >= 0 && s.length === 1 ? [[col, s[0][1] === "asc" ? "desc" : "asc"]] : [[col, "asc"]];
      v.sort = s; });
  };
  /** What a grid export holds: the view of el (c, v), its visible columns, its rows in the order shown, and a file name without an extension. Null off a view. */
  function gridExport(el) {
    const c = viewOf(el); if (!c) return null; const R = { kind: c.kind, o: c.o }; const v = c.view;
    const cols = gridCols(R, v).map(k => colDef(k, R)); const rows = sortRows(viewTasks(R, v, PU().ownerTasks(c.kind, c.o)), cols, Array.isArray(v.sort) ? v.sort : [], R, v);
    const fileSafe = s => s.replace(/[\\/:*?"<>|]+/g, " ").trim();
    return { c, v, cols, rows, name: `${fileSafe(c.o.name || "view")} - ${fileSafe(v.title || "grid")}` };
  }
  ACT["afd-csv"] = el => {
    const g = gridExport(el); if (!g) return; const { cols, rows, name } = g;
    const cell = s => { s = String(s == null ? "" : s); { const f = s.replace(/^[\t\r]+/, ""); if (/^=/.test(f) || (/^[+\-@]/.test(f) && /[(|!]/.test(f))) s = "'" + s; } /* no formulas in Excel / LibreOffice (as importers.js formulaLike) */ return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [cols.map(x => cell(x.label)).join(",")].concat(rows.map(t => cols.map(x => cell(colTextR(t, x))).join(",")));
    deliver(name + ".csv", lines.join("\r\n") + "\r\n", "text/csv");
  };

  /* XLSX of the same visible columns and rows (lib/ooxml.js through lib/docmodel.js). */
  ACT["afd-xlsx"] = el => {
    const g = gridExport(el); if (!g) return; const { c, v, cols, rows, name } = g;
    const table = rows.map(t => cols.map(x => colTextR(t, x)));
    Lazy.use("office", () => { // the writers load with the office exports (js/notes/docs-io.js)
      const model = TrellisDocModel.sheetModel({ title: c.o.name || "", sheets: [{ name: v.title || "Grid", columns: cols.map(x => ({ label: x.label })), rows: table }] });
      deliver(name + ".xlsx", TrellisOoxml.xlsx(model), TrellisOoxml.MIME.xlsx);
    });
  };
  /** Save an exported file (saveDownload) and toast whether it was saved; also records it in AFDB.saved for tests. */
  function deliver(filename, data, type) {
    W.saved.push({ filename, type, text: data });
    saveDownload(filename, data, type).then(ok => toast(ok ? IT("saved", "Saved {name}", { name: filename }) : IT("notSaved", "The file wasn't saved.")));
  }

  /* --- grid cell interaction --- */
  const gridCtx = td => { const tb = td && td.closest("[data-afd-grid]"); if (!tb) return null; const c = PU().ctxOf(tb); if (!c) return null; const R = { kind: c.kind, o: c.o, ro: c.ro }; return { c, R, v: c.view, t: S.tasks[td.dataset.r], col: colDef(td.dataset.c, R) }; };
  /** Start editing the grid cell td (seed: the first typed character): toggles checkboxes at once, focuses read-only cells, else opens the inline editor. */
  function startEdit(td, seed) {
    const g = gridCtx(td); if (!g || !g.t || !g.col || g.R.ro) return;
    const { t, col, v } = g; st().cursor = { vid: v.id, r: t.id, c: col.key, active: true };
    if (col.toggle) { if (col.builtin) BI.done.set(t, !isDoneStatus(t)); else { const f = col.fOf(t); if (f) setV(t, f, !getV(t, f)); } return; }
    if (col.computed || (col.builtin && !col.inline)) { focusCell(); return; }
    if (col.complex || (!col.builtin && !col.inline)) {
      const f = col.fOf(t); if (!f) { toast(IT("noProp", "This task's project has no {name} property.", { name: col.label })); return; }
      openCellEditor(t, f); return;
    }
    if (!col.builtin && !col.fOf(t)) { toast(IT("noProp", "This task's project has no {name} property.", { name: col.label })); return; }
    st().edit = { vid: v.id, r: t.id, c: col.key, seed: seed == null ? null : seed }; renderBody();
  }
  /** Commit the inline editor's value to its task (built-in setter or property, parsed by type), close the editor and move the cursor (Enter / Tab directions). */
  function commitEdit(input, move) {
    const e = st().edit; if (!e) return; st().edit = null;
    const td = input.closest("td[data-afd-cell]"); const g = td && gridCtx(td);
    if (g && g.t && g.col) {
      const { t, col } = g; const val = input.value;
      try {
        if (col.builtin) {
          const b = col.b; if (col.inline === "list") b.set(t, [...new Set(val.split(/[,\s]+/).map(x => x.replace(/^[#@]/, "").trim()).filter(Boolean))]); else if (col.inline === "names") b.set(t, [...new Set(val.split(",").map(x => x.trim()).filter(Boolean))]); else if (b.set) b.set(t, val);
        } else {
          const f = col.fOf(t); const d = typeOf(f);
          if (f.type === "select") setV(t, f, val || null); else if (f.type === "date") setV(t, f, val || null); else if (f.type === "person") { const n = val.trim(); if (n && typeof ensurePerson === "function") ensurePerson(n); setV(t, f, n || null); } else setV(t, f, d.parse(val, f));
        }
      } catch (err) { console.error(err); }
    }
    moveCursor(move || [0, 0]); input.blur(); renderBody();
  }
  function cancelEdit(input) { st().edit = null; input.blur(); renderBody(); }
  /** Move the grid cursor by [rows, columns] within the rendered grid (clamped) and focus the cell. */
  function moveCursor([dr, dc]) {
    const cur = st().cursor; if (!cur) return; const tb = document.querySelector(`[data-afd-grid="${CSS.escape(cur.vid)}"]`); if (!tb) return;
    const rows = [...tb.querySelectorAll("tbody tr[data-id]")].map(r => r.dataset.id); const cols = [...tb.querySelectorAll("thead th[data-afd-col]")].map(h => h.dataset.afdCol);
    let r = rows.indexOf(cur.r), c = cols.indexOf(cur.c); if (r < 0 || c < 0) return;
    c += dc; if (c >= cols.length) { c = 0; r++; } if (c < 0) { c = cols.length - 1; r--; } r = Math.max(0, Math.min(rows.length - 1, r + dr));
    cur.r = rows[r]; cur.c = cols[c]; cur.active = true;
  }
  /** Mark and focus the grid cell under the cursor (tabindex roving), unless focus is in an editor. */
  function focusCell() {
    const cur = st().cursor; if (!cur) return; const td = document.querySelector(`[data-afd-grid="${CSS.escape(cur.vid)}"] td[data-r="${CSS.escape(cur.r)}"][data-c="${CSS.escape(cur.c)}"]`); if (!td) return;
    document.querySelectorAll("[data-afd-grid] td.afd-cur").forEach(x => { x.classList.remove("afd-cur"); x.tabIndex = -1; }); td.classList.add("afd-cur"); td.tabIndex = 0; if (document.activeElement !== td) td.focus({ preventScroll: false });
  }
  ACT["afd-cell"] = (el, e) => {
    if (e && e.target && e.target.closest && e.target.closest("[data-afd-editor]")) return;
    const ed = st().edit; if (ed && ed.r === el.dataset.r && ed.c === el.dataset.c) return;
    startEdit(el);
  };
  /** After a render (eager AFTER stub): focus the open inline editor (seeding its first typed key), or the cell under the cursor. */
  const afterGrid = () => {
    const u = st(); const inp = document.querySelector("#viewBody [data-afd-editor]");
    if (u.edit && inp) { if (document.activeElement !== inp) { inp.focus(); if (u.edit.seed != null && inp.tagName === "INPUT") { inp.value = u.edit.seed; u.edit.seed = null; } else if (inp.select && inp.tagName === "INPUT" && inp.type !== "date" && inp.type !== "datetime-local") inp.select(); } return; }
    if (u.edit && !inp) u.edit = null;
    if (u.cursor && u.cursor.active && (!document.activeElement || document.activeElement === document.body)) focusCell();
  };
  EV.focusin = e => { const u = st(); if (!u.cursor) return; const td = e.target.closest && e.target.closest("td[data-afd-cell]"); if (td) { u.cursor = { vid: td.closest("[data-afd-grid]").dataset.afdGrid, r: td.dataset.r, c: td.dataset.c, active: true }; } else if (!(e.target.closest && e.target.closest("[data-afd-editor]"))) u.cursor.active = false; };
  EV.focusout = e => { const inp = e.target.closest && e.target.closest("[data-afd-editor]"); if (!inp || !st().edit) return; setTimeout(() => { if (st().edit && document.activeElement !== inp && inp.isConnected) commitEdit(inp); }, 0); };
  EV.change = e => { const inp = e.target.closest && e.target.closest("select[data-afd-editor]"); if (inp && st().edit) commitEdit(inp); };
  /** Grid keys (capture phase): arrows move the cursor, Enter / F2 edit, Space toggles, Delete clears, a typed key starts editing; in an editor Enter / Tab commit and Escape cancels. */
  EV.keydown = e => {
    const inp = e.target.closest && e.target.closest("[data-afd-editor]");
    if (inp) {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); e.stopPropagation(); commitEdit(inp, [1, 0]); }
      else if (e.key === "Tab") { e.preventDefault(); e.stopPropagation(); commitEdit(inp, [0, e.shiftKey ? -1 : 1]); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelEdit(inp); }
      else e.stopPropagation();
      return;
    }
    const td = e.target.closest && e.target.closest("td[data-afd-cell]"); if (!td) return;
    const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    st().cursor = { vid: td.closest("[data-afd-grid]").dataset.afdGrid, r: td.dataset.r, c: td.dataset.c, active: true };
    if (mv && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); moveCursor(mv); focusCell(); return; }
    if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); e.stopPropagation(); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { openDrawer(td.dataset.r); return; } startEdit(td); return; }
    if (e.key === " ") { const g = gridCtx(td); if (g && g.col && g.col.toggle) { e.preventDefault(); e.stopPropagation(); startEdit(td); } return; }
    if (e.key === "Escape") { st().cursor.active = false; td.blur(); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && !e.ctrlKey && !e.metaKey) {
      const g = gridCtx(td); if (!g || !g.col || g.R.ro || g.col.computed || g.col.key === "title") return; e.preventDefault(); e.stopPropagation();
      if (g.col.builtin) { if (g.col.b.set) g.col.b.set(g.t, g.col.inline === "list" ? [] : g.col.key === "priority" ? 0 : ""); } else { const f = g.col.fOf(g.t); if (f) setV(g.t, f, null); }
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const g = gridCtx(td); if (g && g.col && (g.col.inline === "text" || g.col.inline === "number" || g.col.inline === "url" || g.col.inline === "person" || g.col.inline === "list")) { e.preventDefault(); e.stopPropagation(); startEdit(td, e.key); } }
  };
  /* --- column drag to reorder, drag edge to resize --- */
  let colDrag = null;
  EV.colDragstart = e => { const th = e.target.closest && e.target.closest("th[data-afd-col]"); if (!th || e.target.closest(".col-resize")) return; colDrag = th.dataset.afdCol; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", colDrag); } catch (err) {} th.classList.add("afd-dragging"); };
  EV.colDragover = e => { if (!colDrag) return; const th = e.target.closest && e.target.closest("th[data-afd-col]"); document.querySelectorAll(".afd-over-l,.afd-over-r").forEach(x => x.classList.remove("afd-over-l", "afd-over-r")); if (!th || th.dataset.afdCol === colDrag) return; e.preventDefault(); const r = th.getBoundingClientRect(); th.classList.add(e.clientX < r.left + r.width / 2 ? "afd-over-l" : "afd-over-r"); };
  /** Drop a dragged column header before or after the header under the pointer (the view's column order is saved). */
  EV.colDrop = e => {
    if (!colDrag) return; const th = e.target.closest && e.target.closest("th[data-afd-col]"); const k = colDrag; colDrag = null; document.querySelectorAll(".afd-over-l,.afd-over-r,.afd-dragging").forEach(x => x.classList.remove("afd-over-l", "afd-over-r", "afd-dragging"));
    if (!th || th.dataset.afdCol === k) return; e.preventDefault(); const r = th.getBoundingClientRect(); const after = e.clientX >= r.left + r.width / 2;
    vset(th, (v, c) => { const a = gridCols({ kind: c.kind, o: c.o }, v).filter(x => x !== k); let j = a.indexOf(th.dataset.afdCol); if (j < 0) return; if (after) j++; a.splice(j, 0, k); v.cols = a; });
  };
  EV.colDragend = () => { colDrag = null; document.querySelectorAll(".afd-dragging,.afd-over-l,.afd-over-r").forEach(x => x.classList.remove("afd-dragging", "afd-over-l", "afd-over-r")); };
  /** Drag a column header's right edge to resize the column (48 to 800 px, saved in the view's colW; a click right after doesn't sort). */
  EV.colResize = e => {
    const h = e.target.closest && e.target.closest("[data-afd-resize]"); if (!h || e.button !== 0) return;
    const th = h.closest("th"); const key = h.dataset.afdResize; const x0 = e.clientX, w0 = th.getBoundingClientRect().width; let w = w0; e.preventDefault(); S.dragging = true;
    const cells = () => [...th.closest("table").querySelectorAll(`[data-afd-col="${CSS.escape(key)}"], td[data-c="${CSS.escape(key)}"]`)];
    const mvf = ev => { w = Math.max(48, Math.min(800, Math.round(w0 + ev.clientX - x0))); cells().forEach(c => { c.style.width = c.style.minWidth = c.style.maxWidth = w + "px"; }); };
    const up = () => { document.removeEventListener("pointermove", mvf); document.removeEventListener("pointerup", up); S.dragging = false; S.ui.afdNoSort = Math.abs(w - w0) > 2; setTimeout(() => { S.ui.afdNoSort = false; }, 50); if (Math.abs(w - w0) > 2) vset(th, v => { v.colW = Object.assign({}, v.colW, { [key]: w }); }); };
    document.addEventListener("pointermove", mvf); document.addEventListener("pointerup", up);
  };
  W.resizeColumn = (vid, key, w) => { const tb = document.querySelector(`[data-afd-grid="${CSS.escape(vid)}"]`); if (tb) vset(tb, v => { v.colW = Object.assign({}, v.colW, { [key]: Math.max(48, Math.min(800, Math.round(w))) }); }); };

  /* ================================================================ Board grouped by a property */
  /** A board column / lane header: the group's icon or colour dot, its label and its card count, plus extra HTML. */
  const gHead = (g, extra = "") => `${W.groupIcon ? W.groupIcon(g) : g.color ? `<span class="afd-gdot" style="background:${esc(safeColor(g.color))}"></span>` : ""}<b>${esc(g.label)}</b><span class="n kb-count">${g.items.length}</span>${extra}`;
  /** The board view: columns by the group key (optional swimlanes by a sub-group), cards in order, add-card inputs, collapsed and hidden groups. */
  function boardHTML(R, v, tasks) {
    const key = gkey(R, v), sub = v.subGroupBy && v.subGroupBy !== key && canGroup(v.subGroupBy, R) ? v.subGroupBy : "";
    const shown = viewTasks(R, v, tasks); const groups = shownGroups(key, shown, R, v); const cmp = orderCmp(v);
    const canAdd = R.kind === "project" && !R.ro;
    const cell = (g, lane) => `<div class="afd-kbbody" data-afd-group="${esc(g.id)}">${g.items.slice().sort(cmp).map(t => cardHTML(t, v, R, !R.ro)).join("")}</div>`;
    if (sub) { // swimlanes: one row per sub-group, one cell per group; a card dropped in a cell takes both values
      const lanes = shownGroups(sub, shown, R, v);
      const head = `<div class="kb afd-kb afd-swim-head">${groups.map(g => `<div class="kb-col afd-kbcol afd-kbhonly" style="${g.color ? `--gc:${esc(safeColor(g.color))}` : ""}"><div class="afd-kbh">${gHead(g)}</div></div>`).join("")}</div>`;
      const rows = lanes.map(l => {
        const k = "afdl-" + v.id + "-" + l.id, shut = S.ui.expanded[k] === false, ids = new Set(l.items.map(t => t.id));
        return `<div class="afd-lane" data-afd-lane="${esc(l.id)}"><div class="afd-lane-h"><button class="twisty ${shut ? "" : "open"}" data-act="afd-gtwist" data-v="${esc(k)}" aria-label="${esc(IT("toggleGroup", "Show or hide {name}", { name: l.label }))}">${ic("arrowr")}</button>${gHead(l)}</div>${shut ? "" : `<div class="kb afd-kb afd-lane-row">${groups.map(g => `<div class="kb-col afd-kbcol" data-afd-group="${esc(g.id)}" data-afd-sub="${esc(l.id)}">${cell({ id: g.id, items: g.items.filter(t => ids.has(t.id)) })}</div>`).join("")}</div>`}</div>`;
      }).join("");
      return `<div class="kanban-wrap afd-swim-wrap"><div class="afd-swim" data-vid="${esc(v.id)}" data-afd-board="${esc(key)}" data-afd-sub="${esc(sub)}">${head}${rows || `<p class="muted">${esc(IT("noGroups", "Nothing to group yet."))}</p>`}</div></div>`;
    }
    const cols = groups.map(g => `<div class="kb-col afd-kbcol" data-afd-group="${esc(g.id)}" style="${g.color ? `--gc:${esc(safeColor(g.color))}` : ""}"><div class="afd-kbh">${gHead(g)}</div>
      ${cell(g)}
      ${canAdd && !g.id.startsWith("m:") && g.drop !== false ? `<form class="kb-add" data-form="afd-kb-add" data-v="${esc(g.id)}"><input class="ctl sm" name="t" placeholder="${esc(IT("addCard", "+ Add a card"))}" aria-label="${esc(IT("addCardTo", "Add a card to {name}", { name: g.label }))}"></form>` : ""}</div>`).join("");
    return `<div class="kanban-wrap"><div class="kb afd-kb" data-vid="${esc(v.id)}" data-afd-board="${esc(key)}">${cols || `<p class="muted">${esc(IT("noGroups", "Nothing to group yet."))}</p>`}</div></div>`;
  }
  ACT["form:afd-kb-add"] = form => {
    const c = viewOf(form); const text = form.t.value; if (!c || c.ro || c.kind !== "project" || !text.trim()) return; const gid = form.dataset.v;
    const t = quickAdd(text, { projectId: c.o.id, status: "next" }, { silent: true }); if (t && gid) applyGroup(S.tasks[t.id] || t, gkey({ kind: c.kind, o: c.o }, c.view), { kind: c.kind, o: c.o }, "", gid);
    form.t.value = ""; renderBody(); const el = document.querySelector(`#viewBody [data-form="afd-kb-add"][data-v="${CSS.escape(gid)}"] input`); if (el) el.focus();
  };
  let cardDrag = null;
  /** Start dragging a board card or calendar chip (remembers its group, swimlane and whether it came from a calendar). */
  EV.cardDragstart = e => { const card = e.target.closest && e.target.closest("[data-afd-card]"); if (!card) return; const col = card.closest("[data-afd-group]"); const cell = card.closest("[data-afd-sub]"); cardDrag = { id: card.dataset.afdCard, from: col ? col.dataset.afdGroup : "", fromSub: cell ? cell.dataset.afdSub : null, cal: card.closest("[data-afd-cal]") ? 1 : 0 }; S.dragging = true; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", cardDrag.id); } catch (err) {} card.classList.add("pj-dragging"); };
  EV.cardDragover = e => { if (!cardDrag) return; const col = e.target.closest && e.target.closest(".afd-kbcol[data-afd-group], [data-afd-day]"); document.querySelectorAll(".afd-kbcol.pj-over,[data-afd-day].pj-over").forEach(x => x !== col && x.classList.remove("pj-over")); if (!col) return; e.preventDefault(); col.classList.add("pj-over"); };
  /** Drop a card on a calendar day (moves its date) or a board column / swimlane cell (sets its group values). */
  EV.cardDrop = e => {
    if (!cardDrag) return; const d = cardDrag; cardDrag = null; S.dragging = false; document.querySelectorAll(".pj-over,.pj-dragging").forEach(x => x.classList.remove("pj-over", "pj-dragging"));
    const day = e.target.closest && e.target.closest("[data-afd-day]"); const col = e.target.closest && e.target.closest(".afd-kbcol[data-afd-group]");
    const t = S.tasks[d.id]; const c = viewOf(day || col); if (!t || !c || c.ro) return; e.preventDefault();
    if (day) { calMove(t, c, day.dataset.afdDay); renderBody(); return; }
    if (!col) return; const R = { kind: c.kind, o: c.o }; let moved = false;
    if (col.dataset.afdGroup !== d.from) moved = applyGroup(t, gkey(R, c.view), R, d.from, col.dataset.afdGroup) || moved;
    if (col.dataset.afdSub != null && d.fromSub != null && col.dataset.afdSub !== d.fromSub) moved = applyGroup(S.tasks[d.id], c.view.subGroupBy, R, d.fromSub, col.dataset.afdSub) || moved;
    if (moved) renderBody();
  };
  EV.cardDragend = () => { if (cardDrag) { cardDrag = null; S.dragging = false; renderBody(); } };
  W.moveCard = (vid, taskId, from, to, fromSub, toSub) => { const c = viewOf(document.querySelector(`[data-pv][data-vid="${CSS.escape(vid)}"]`)); if (!c) return false; const R = { kind: c.kind, o: c.o }; let ok = from !== to ? applyGroup(S.tasks[taskId], gkey(R, c.view), R, from, to) : false; if (toSub != null && fromSub !== toSub) ok = applyGroup(S.tasks[taskId], c.view.subGroupBy, R, fromSub, toSub) || ok; return !!ok; };

  /* ================================================================ Gallery, Feed, Form, Chart, Calendar */
  function galleryHTML(R, v, tasks) {
    const rows = viewTasks(R, v, tasks).sort((a, b) => isDoneStatus(a) - isDoneStatus(b) || (R.kind === "project" ? PU().manualCmp(v.id)(a, b) : byDefault(a, b)));
    const bar = `<div class="filters afd-bar">${cardPicker(R, v)}${propsBtn(R)}</div>`;
    return bar + (rows.length ? `<div class="afd-gallery">${rows.map(t => cardHTML(t, v, R, false).replace('class="kb-card afd-card', 'class="kb-card afd-card afd-gcard')).join("")}</div>` : emptyHTML("list", IT("noRowsT", "Nothing here"), IT("noRows", "No tasks to show.")))
      + (R.kind === "project" && !R.ro ? `<form class="inline-add" data-form="pj-add-row"><input class="ctl" name="t" placeholder="${esc(IT("addRow", "+ Add a task"))}" aria-label="${esc(IT("addRowA", "Add a task"))}"></form>` : "");
  }
  /** The feed view: posts newest first (title, plain-text excerpt, properties, comments count), with a post form for projects. */
  function feedHTML(R, v, tasks) {
    const rows = viewTasks(R, v, tasks).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const plain = s => String(s || "").replace(/[#*_>`[\]()]/g, " ").replace(/\s+/g, " ").trim();
    const props = ownerFields(R);
    const post = R.kind === "project" && !R.ro ? `<form class="afd-feedadd card" data-form="afd-feed-add"><input class="ctl" name="t" placeholder="${esc(IT("feedPh", "Share an update or add a task"))}" aria-label="${esc(IT("feedPh", "Share an update or add a task"))}"><textarea class="ctl" name="n" rows="2" placeholder="${esc(IT("feedNotes", "Details (optional)"))}" aria-label="${esc(IT("feedNotes", "Details (optional)"))}"></textarea><div class="row-btns"><button class="btn primary sm">${esc(IT("post", "Post"))}</button></div></form>` : "";
    return `<div class="afd-feed">${post}${rows.map(t => { const who = t.assignee || IT("you", "You"); const ex = plain(t.notes).slice(0, 280);
      const chips = props.map(f0 => { const f = fieldFor(t, "cf:" + f0.id, f0); if (!f) return ""; const h = typeOf(f).render(t, f); return h && !(f.type === "checkbox" && !getV(t, f)) ? `<span class="afd-cprop"><span class="afd-cplab">${esc(f.name)}</span>${h}</span>` : ""; }).join("");
      return `<article class="afd-post card" data-id="${esc(t.id)}"><div class="afd-ph"><span class="afd-av" aria-hidden="true">${esc([...who][0] || "?").toUpperCase()}</span><b>${esc(who)}</b><span class="muted">${esc(t.createdAt ? new Date(t.createdAt).toLocaleString() : "")}</span></div><h3><button class="afd-ptitle" data-act="open" data-id="${esc(t.id)}">${isDoneStatus(t) ? ic("check") : ""}${esc(t.title || IT("untitled", "Untitled"))}</button></h3>${ex ? `<p>${esc(ex)}</p>` : ""}${chips ? `<div class="row-meta">${chips}</div>` : ""}<div class="afd-pf muted">${(t.comments || []).length ? `${ic("note")}${esc(IT("comments", "{n, plural, one {# comment} other {# comments}}", { n: t.comments.length }))}` : ""}${t.due ? `<span>${ic("today")}${esc(fmtWhen(t.due))}</span>` : ""}</div></article>`; }).join("") || emptyHTML("note", IT("noRowsT", "Nothing here"), IT("noRows", "No tasks to show."))}</div>`;
  }

  const FORM_BUILTIN = ["notes", "due", "priority", "tags", "assignee"];
  const formLabel = (k, R) => (k === "notes" ? IT("notes", "Notes") : (colDef(k, R) || {}).label || k);
  /** The form view of a project: the form editor (title, description, fields, required, after-submit) and its preview, or the filled-in form; projects only. */
  function formHTML(R, v) {
    if (R.kind !== "project") return `<div class="callout">${esc(IT("formProjectOnly", "A form adds tasks to one project. Add Form views to a project."))}</div>`;
    const u = st(), fm = v.form || {}; const keys = (Array.isArray(fm.fields) ? fm.fields : FORM_BUILTIN.slice(0, 2).concat(fieldsOf(R.o).filter(f => !typeOf(f).computed).map(f => "cf:" + f.id))).filter(k => k === "notes" || colDef(k, R));
    const editing = u.formEdit[v.id] && !R.ro; const done = u.formDone[v.id];
    const title = fm.title || R.o.name; const desc = fm.desc || IT("formDesc", "Fill in the form to add a task to {name}.", { name: R.o.name });
    if (editing) {
      const avail = FORM_BUILTIN.concat(fieldsOf(R.o).filter(f => !typeOf(f).computed).map(f => "cf:" + f.id));
      return `<div class="afd-form card"><div class="filters"><b>${esc(IT("formEditT", "Edit form"))}</b><span class="sp"></span><button class="btn sm primary" data-act="afd-form-edit">${esc(IT("done", "Done"))}</button></div>
        <label class="lbl">${esc(IT("formTitle", "Form title"))}<input class="ctl" data-act-change="afd-form-meta" data-v="title" value="${esc(fm.title || "")}" placeholder="${esc(R.o.name)}"></label><label class="lbl">${esc(IT("formDescL", "Description"))}<textarea class="ctl" data-act-change="afd-form-meta" data-v="desc" rows="2">${esc(fm.desc || "")}</textarea></label>
        <div class="lbl">${esc(IT("formFields", "Questions (the task name is always asked)"))}</div><div class="afd-colpick">${avail.map(k => `<label><input type="checkbox" data-act-change="afd-form-field" data-v="${esc(k)}" ${keys.includes(k) ? "checked" : ""}> ${esc(formLabel(k, R))}</label>`).join("")}</div></div>`;
    }
    if (done) { const t = S.tasks[done]; return `<div class="afd-form card afd-form-done" role="status"><h2>${esc(IT("formThanks", "Response added"))}</h2><p>${esc(IT("formAdded", "“{name}” is now a task in {project}.", { name: t ? t.title : "", project: R.o.name }))}</p><div class="row-btns">${t ? `<button class="btn" data-act="open" data-id="${esc(t.id)}">${esc(IT("openRowT", "Open"))}</button>` : ""}<button class="btn primary" data-act="afd-form-again">${esc(IT("formAgain", "Submit another response"))}</button></div></div>`; }
    const q = k => {
      const id = "afdq-" + v.id + "-" + k.replace(/[^\w-]/g, "_"); const lab = esc(formLabel(k, R));
      if (k === "notes") return `<label class="lbl" for="${id}">${lab}</label><textarea class="ctl" id="${id}" name="${esc(k)}" rows="3"></textarea>`;
      if (k === "due") return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" type="date" id="${id}" name="due">`;
      if (k === "priority") return `<label class="lbl" for="${id}">${lab}</label><select class="ctl" id="${id}" name="priority">${PRIOS.map(p => `<option value="${p}">${esc(p ? prioLabel(p) : IT("noPriority", "No priority"))}</option>`).join("")}</select>`;
      if (k === "tags") return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" id="${id}" name="tags" placeholder="${esc(IT("tagsPh", "Comma-separated"))}">`;
      if (k === "assignee") return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" id="${id}" name="assignee" list="afd-people">${peopleList()}`;
      const f = fieldsOf(R.o).find(x => "cf:" + x.id === k); if (!f) return "";
      switch (f.type) {
        case "number": return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" type="number" step="any" id="${id}" name="${esc(k)}">`;
        case "select": return `<label class="lbl" for="${id}">${lab}</label><select class="ctl" id="${id}" name="${esc(k)}"><option value=""></option>${(f.options || []).map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join("")}</select>`;
        case "multi": return `<fieldset class="afd-fs"><legend class="lbl">${lab}</legend>${(f.options || []).map(o => `<label class="afd-mopt" style="--oc:${esc(safeColor(o.color, OPT_COLORS[0]))}"><input type="checkbox" name="${esc(k)}" value="${esc(o.id)}"><span>${esc(o.name)}</span></label>`).join("")}</fieldset>`;
        case "date": return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" type="${f.format && f.format.time ? "datetime-local" : "date"}" id="${id}" name="${esc(k)}">`;
        case "daterange": return `<fieldset class="afd-fs"><legend class="lbl">${lab}</legend><input class="ctl" type="date" name="${esc(k)}:start" aria-label="${esc(IT("rangeStart", "{name} start", { name: f.name }))}"> → <input class="ctl" type="date" name="${esc(k)}:end" aria-label="${esc(IT("rangeEnd", "{name} end", { name: f.name }))}"></fieldset>`;
        case "checkbox": return `<label class="switch"><input type="checkbox" name="${esc(k)}" id="${id}"><span>${lab}</span></label>`;
        case "url": return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" type="url" id="${id}" name="${esc(k)}" placeholder="https://">`;
        case "person": return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" id="${id}" name="${esc(k)}" list="afd-people">${peopleList()}`;
        case "checklist": case "files": case "relation": return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" id="${id}" name="${esc(k)}" placeholder="${esc(IT("listPh", "Separate items with commas"))}">`;
        default: return `<label class="lbl" for="${id}">${lab}</label><input class="ctl" id="${id}" name="${esc(k)}">`;
      }
    };
    return `<form class="afd-form card stack" data-form="afd-form-submit" data-afd-form="${esc(v.id)}"><div class="afd-fhead"><h2>${esc(title)}</h2>${R.ro ? "" : `<button type="button" class="btn sm" data-act="afd-form-edit">${ic("edit")}${esc(IT("formEditT", "Edit form"))}</button>`}</div><p class="sub">${esc(desc)}</p>
      <label class="lbl" for="afdq-${esc(v.id)}-title">${esc(IT("formName", "Task name"))} *</label><input class="ctl" id="afdq-${esc(v.id)}-title" name="__title" required>
      ${keys.map(k => `<div class="afd-q">${q(k)}</div>`).join("")}<div class="row-btns"><button class="btn primary" ${R.ro ? "disabled" : ""}>${esc(IT("submit", "Submit"))}</button></div></form>`;
  }
  ACT["afd-form-edit"] = el => { const c = viewOf(el); if (!c) return; st().formEdit[c.view.id] = !st().formEdit[c.view.id]; renderBody(); };
  ACT["afd-form-again"] = el => { const c = viewOf(el); if (!c) return; delete st().formDone[c.view.id]; renderBody(); };
  ACT["afd-form-meta"] = el => vset(el, v => { v.form = Object.assign({}, v.form, { [el.dataset.v]: el.value.trim() }); });
  ACT["afd-form-field"] = el => vset(el, (v, c) => { const R = { kind: c.kind, o: c.o }; const cur = Array.isArray((v.form || {}).fields) ? v.form.fields : FORM_BUILTIN.slice(0, 2).concat(fieldsOf(c.o).filter(f => !typeOf(f).computed).map(f => "cf:" + f.id)); let a = cur.filter(k => k !== el.dataset.v); if (el.checked) a.push(el.dataset.v); v.form = Object.assign({}, v.form, { fields: a.filter(k => k === "notes" || colDef(k, R)) }); });
  ACT["form:afd-form-submit"] = form => {
    const c = viewOf(form); if (!c || c.ro || c.kind !== "project") return; const p = c.o; const fd = new FormData(form); const title = String(fd.get("__title") || "").trim(); if (!title) return;
    const fields = { title, projectId: p.id, status: "next" }; const cf = {};
    if (fd.get("notes")) fields.notes = String(fd.get("notes")); if (fd.get("due")) fields.due = String(fd.get("due")); if (+fd.get("priority")) fields.priority = +fd.get("priority");
    if (fd.get("tags")) fields.tags = [...new Set(String(fd.get("tags")).split(/[,\s]+/).map(x => x.replace(/^#/, "").trim().toLowerCase()).filter(Boolean))];
    if (fd.get("assignee")) { fields.assignee = String(fd.get("assignee")).trim(); if (typeof ensurePerson === "function") ensurePerson(fields.assignee); }
    fieldsOf(p).forEach(f => { const k = "cf:" + f.id; let v = null;
      if (f.type === "multi") v = fd.getAll(k).map(String); else if (f.type === "checkbox") v = fd.get(k) ? true : null; else if (f.type === "daterange") { const a = fd.get(k + ":start"), b = fd.get(k + ":end"); v = a || b ? { start: a || b, end: b || a } : null; }
      else if (fd.has(k)) { const s = String(fd.get(k)); v = f.type === "select" ? s || null : f.type === "date" ? s || null : s.trim() ? typeOf(f).parse(s, f) : null; if (f.type === "person" && v && typeof ensurePerson === "function") ensurePerson(v); }
      if (!isEmpty(v)) cf[f.id] = v; });
    if (Object.keys(cf).length) fields.cf = cf;
    const missing = W.requiredMissing ? W.requiredMissing(Object.assign({ projectId: p.id, typeId: fd.get("typeId") || null }, fields)) : []; // js/plane/required-and-updates.js: required properties of the item's type
    if (missing.length) { form.querySelectorAll(".afd-req-err").forEach(x => x.classList.remove("afd-req-err")); missing.forEach(f => { const el = form.querySelector(`[name="cf:${CSS.escape(f.id)}"]`); if (el) el.classList.add("afd-req-err"); }); toast(LX("plx.reqMissing", "Fill in the required properties: {names}", { names: missing.map(f => f.name).join(", ") })); return; }
    const t = createTask(fields, { by: IT("formBy", "form") }); st().formDone[c.view.id] = t.id; renderBody();
  };

  /** A chart's tooltip text for one group. */
  const chartTip = (d, fmtV) => `${d.label}: ${fmtV(d.v)}`;
  /** A donut of the eight largest groups (the rest summed as Other) with its legend. c: {fmtV, metricLabel, byLabel}. Sets d.col on the groups it draws. */
  function pieChartHTML(data, { fmtV, metricLabel, byLabel }) {
    const tip = d => chartTip(d, fmtV);
    const top = data.slice().sort((a, b) => b.v - a.v); let parts = top.slice(0, 8); if (top.length > 8) parts = top.slice(0, 7).concat([{ id: "other", label: IT("other", "Other"), v: top.slice(7).reduce((a, b) => a + b.v, 0) }]);
    const total = parts.reduce((a, b) => a + b.v, 0); let ang = -Math.PI / 2; const R0 = 90, r0 = 52, cx = 110, cy = 110;
    const arcs = parts.map((d, i) => { const a = (d.v / total) * Math.PI * 2; const a2 = ang + a; const large = a > Math.PI ? 1 : 0; const p = (r, t) => `${cx + r * Math.cos(t)},${cy + r * Math.sin(t)}`; const col = SERIES[i % 8]; d.col = col;
      const path = a >= Math.PI * 2 - 1e-6 ? `M${p(R0, 0)}A${R0},${R0} 0 1 1 ${p(R0, Math.PI)}A${R0},${R0} 0 1 1 ${p(R0, 0)}M${p(r0, 0)}A${r0},${r0} 0 1 0 ${p(r0, Math.PI)}A${r0},${r0} 0 1 0 ${p(r0, 0)}Z` : `M${p(R0, ang)}A${R0},${R0} 0 ${large} 1 ${p(R0, a2)}L${p(r0, a2)}A${r0},${r0} 0 ${large} 0 ${p(r0, ang)}Z`; ang = a2;
      return `<path class="afd-mark" d="${path}" fill="${col}" stroke="var(--surface)" stroke-width="2" tabindex="0"><title>${esc(tip(d))} (${Math.round((d.v / total) * 100)}%)</title></path>`; }).join("");
    return `<div class="afd-pie"><svg viewBox="0 0 220 220" width="220" height="220" role="img" aria-label="${esc(IT("chartAria", "{type} chart of {value} by {by}", { type: IT("chPie", "Pie"), value: metricLabel, by: byLabel }))}">${arcs}<text x="110" y="106" text-anchor="middle" class="afd-ctot">${esc(fmtV(total))}</text><text x="110" y="124" text-anchor="middle" class="afd-csub">${esc(metricLabel)}</text></svg><ul class="afd-legend">${parts.map(d => `<li><span class="afd-gdot" style="background:${d.col}"></span>${esc(d.label)} <b>${esc(fmtV(d.v))}</b></li>`).join("")}</ul></div>`;
  }
  /** A bar chart, or with c.line a line chart, over a value axis of three ticks. c: {fmtV, metricLabel, byLabel, line}. */
  function axisChartHTML(data, { fmtV, metricLabel, byLabel, line }) {
    const max = Math.max(...data.map(d => d.v), 1); const tip = d => chartTip(d, fmtV);
    const n = data.length, bw = Math.max(28, Math.min(72, Math.floor(560 / n))), gap = 8, H = 200, L = 12 + 6.5 * Math.max(fmtV(max).length, fmtV(max / 2).length, 1), Wd = L + n * (bw + gap) + 10;
    const y = val => H - (val / max) * (H - 20); const ticks = [0, max / 2, max];
    const grid = ticks.map(tk => `<line x1="${L}" x2="${Wd}" y1="${y(tk)}" y2="${y(tk)}" class="afd-gridl"/><text x="${L - 6}" y="${y(tk) + 4}" text-anchor="end" class="afd-axis">${esc(fmtV(tk))}</text>`).join("");
    const labels = data.map((d, i) => `<text x="${L + i * (bw + gap) + bw / 2}" y="${H + 16}" text-anchor="middle" class="afd-axis">${esc(d.label.length > 12 ? d.label.slice(0, 11) + "…" : d.label)}<title>${esc(d.label)}</title></text>`).join("");
    let marks;
    if (line) { const pts = data.map((d, i) => [L + i * (bw + gap) + bw / 2, y(d.v)]); marks = `<polyline points="${pts.map(p => p.join(",")).join(" ")}" fill="none" stroke="${SERIES[0]}" stroke-width="2"/>` + pts.map((p, i) => `<circle class="afd-mark" cx="${p[0]}" cy="${p[1]}" r="5" fill="${SERIES[0]}" stroke="var(--surface)" stroke-width="2" tabindex="0"><title>${esc(tip(data[i]))}</title></circle>`).join(""); }
    else marks = data.map((d, i) => { const x = L + i * (bw + gap), h = Math.max(0, H - y(d.v)); const r = Math.min(4, h); return `<path class="afd-mark" d="M${x},${H}V${H - h + r}Q${x},${H - h} ${x + r},${H - h}H${x + bw - r}Q${x + bw},${H - h} ${x + bw},${H - h + r}V${H}Z" fill="${SERIES[0]}" tabindex="0"><title>${esc(tip(d))}</title></path>${d.v ? `<text x="${x + bw / 2}" y="${H - h - 5}" text-anchor="middle" class="afd-val">${esc(fmtV(d.v))}</text>` : ""}`; }).join("");
    return `<div class="afd-chartwrap"><svg viewBox="0 0 ${Wd} ${H + 26}" width="${Wd}" height="${H + 26}" role="img" aria-label="${esc(IT("chartAria", "{type} chart of {value} by {by}", { type: line ? IT("chLine", "Line") : IT("chBar", "Bar"), value: metricLabel, by: byLabel }))}">${grid}${marks}${labels}</svg></div>`;
  }
  /** The chart view: a bar, line or pie chart of a metric (count, sum or average of a number column) by a group key, with its settings and an accessible table. */
  function chartHTML(R, v, tasks) {
    const ch = Object.assign({ type: "bar", by: "", metric: "count" }, v.chart); const gb = groupables(R);
    const by = ch.by && colDef(ch.by, R) ? ch.by : (gb.find(([k]) => k.startsWith("cf:")) || gb[0])[0];
    const nums = [["percent", biLabel("percent")], ["estimate", biLabel("estimate")]].concat(ownerFields(R).filter(f => typeOf(f).calc === "number").map(f => ["cf:" + f.id, f.name]));
    const shown = viewTasks(R, v, tasks); const groups = (groupsFor(by, shown, R) || []).filter(g => g.items.length || !String(g.id).startsWith("v:"));
    const mi = String(ch.metric).indexOf(":"); const agg = mi < 0 ? String(ch.metric) : String(ch.metric).slice(0, mi), mk = mi < 0 ? "" : String(ch.metric).slice(mi + 1); const mc = mk ? colDef(mk, R) : null;
    const valOf = g => { if (!mc || agg === "count") return g.items.length; const ns = g.items.map(t => parseNum(mc.raw(t))).filter(x => x != null); return numAgg(agg, ns) || 0; };
    const data = groups.map((g, i) => ({ id: g.id, label: g.label, v: valOf(g), color: g.color })).filter(d => ch.type !== "pie" || d.v > 0);
    const fmtV = x => (mc && mc.prop ? fmtNum(x, mc.prop) : mc && mc.key === "estimate" ? fmtEst(Math.round(x)) : String(Math.round(x * 100) / 100));
    const metricLabel = mc ? `${CALC_LABEL()[agg] || agg} · ${mc.label}` : IT("c.count", "Count");
    const bar = `<div class="filters afd-bar"><span class="seg sm" role="group" aria-label="${esc(IT("chartType", "Chart type"))}">${[["bar", IT("chBar", "Bar")], ["pie", IT("chPie", "Pie")], ["line", IT("chLine", "Line")]].map(([k, l]) => `<button class="${ch.type === k ? "on" : ""}" data-act="afd-chart" data-k="type" data-v="${k}" aria-pressed="${ch.type === k}">${esc(l)}</button>`).join("")}</span>
      <label class="lbl afd-lbl">${esc(IT("chartBy", "By"))}<select class="ctl sm" data-act-change="afd-chart-sel" data-k="by">${gb.map(([k, l]) => `<option value="${esc(k)}" ${by === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="lbl afd-lbl">${esc(IT("chartValue", "Value"))}<select class="ctl sm" data-act-change="afd-chart-sel" data-k="metric"><option value="count">${esc(IT("c.count", "Count"))}</option>${nums.map(([k, l]) => ["sum", "avg"].map(a => `<option value="${a}:${esc(k)}" ${ch.metric === a + ":" + k ? "selected" : ""}>${esc((a === "sum" ? IT("c.sum", "Sum") : IT("c.avg", "Average")) + " · " + l)}</option>`).join("")).join("")}</select></label>${propsBtn(R)}</div>`;
    if (!data.length || !data.some(d => d.v)) return bar + emptyHTML("chart", IT("chartEmpty", "Nothing to chart"), IT("chartEmptySub", "No tasks in this view have a value for this property."));
    const c = { fmtV, metricLabel, byLabel: colDef(by, R).label, line: ch.type === "line" };
    const svg = ch.type === "pie" ? pieChartHTML(data, c) : axisChartHTML(data, c);
    const table = `<details class="afd-ctable"><summary>${esc(IT("asTable", "Show as a table"))}</summary><table class="tb"><thead><tr><th>${esc(c.byLabel)}</th><th>${esc(metricLabel)}</th></tr></thead><tbody>${data.map(d => `<tr><td>${esc(d.label)}</td><td>${esc(fmtV(d.v))}</td></tr>`).join("")}</tbody></table></details>`;
    return bar + `<div class="afd-chart card" data-afd-chart="${esc(ch.type)}"><div class="afd-ctitle">${esc(metricLabel)} · ${esc(c.byLabel)}</div>${svg}</div>` + table;
  }
  ACT["afd-chart"] = el => vset(el, v => { v.chart = Object.assign({ type: "bar", by: "", metric: "count" }, v.chart, { [el.dataset.k]: el.dataset.v }); });
  ACT["afd-chart-sel"] = el => vset(el, v => { v.chart = Object.assign({ type: "bar", by: "", metric: "count" }, v.chart, { [el.dataset.k]: el.value }); });

  /* calendar view: chooses its date property and can hide weekends */
  /** The day range {s, e} task t covers in a calendar view by date key (a built-in date, a date or date range property; none: due, planned or start); null without a date. */
  function calRange(t, key, R) {
    if (!key) { const v = t.due || t.planned || t.start; return v ? { s: dateOf(v), e: dateOf(v) } : null; }
    if (BI[key]) { const v = BI[key].get(t); return v ? { s: dateOf(v), e: dateOf(v) } : null; }
    const c = colDef(key, R); const f = c && c.fOf(t); const v = f && getV(t, f); if (!v) return null;
    if (f.type === "daterange") { const s = v.start || v.end, e = v.end || v.start; return s ? { s: dateOf(s), e: dateOf(e) < dateOf(s) ? dateOf(s) : dateOf(e) } : null; }
    return { s: dateOf(v), e: dateOf(v) };
  }
  /** Move task t to day in a calendar view: shifts the view's date key (keeping the time, and the length of a date range). */
  function calMove(t, c, day) {
    const R = { kind: c.kind, o: c.o }; const key = c.view.dateProp && (BI[c.view.dateProp] || colDef(c.view.dateProp, R)) ? c.view.dateProp : (t.due || !(t.planned || t.start) ? "due" : t.planned ? "planned" : "start");
    const keepTime = v => (v && String(v).length > 10 ? day + String(v).slice(10) : day);
    if (BI[key]) { BI[key].set(t, keepTime(BI[key].get(t))); return; }
    const col = colDef(key, R); const f = col && col.fOf(t); if (!f) { toast(IT("noProp", "This task's project has no {name} property.", { name: col ? col.label : key })); return; }
    const v = getV(t, f);
    if (f.type === "daterange") { const r = calRange(t, key, R); const len = r ? diffDays(r.s, r.e) : 0; setV(t, f, { start: day, end: addDays(day, len) }); }
    else setV(t, f, keepTime(v));
  }
  /** The calendar (month) view: weeks from the view's week start (weekends optional), each day's tasks by the date key, month navigation and the settings bar. */
  function calendarHTML(R, v, tasks) {
    const u = st(); const T = today(); const cur = u.cal[v.id] || T.slice(0, 7); const [y, m] = cur.split("-").map(Number);
    const key = v.dateProp && (BI[v.dateProp] || colDef(v.dateProp, R)) ? v.dateProp : ""; const hide = !!v.hideWeekends;
    const ws = S.settings.weekStart ?? 1; const first = ymd(new Date(y, m - 1, 1)); const start = addDays(first, -((parseYmd(first).getDay() - ws + 7) % 7));
    const rows = viewTasks(R, v, tasks); const by = {}; const undated = [];
    rows.forEach(t => { const r = calRange(t, key, R); if (!r) { undated.push(t); return; } let d = r.s; for (let i = 0; i < 62 && d <= r.e; i++) { (by[d] = by[d] || []).push(t); d = addDays(d, 1); } });
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter(d => !hide || ![0, 6].includes(parseYmd(d).getDay()));
    const wd = days.map(d => `<div class="afd-cwd">${esc(parseYmd(d).toLocaleDateString(undefined, { weekday: "short" }))}</div>`).join("");
    let cells = ""; for (let i = 0; i < 42; i++) { const d = addDays(start, i); if (hide && [0, 6].includes(parseYmd(d).getDay())) continue; const its = (by[d] || []).sort(byDefault);
      cells += `<div class="afd-cday ${d.slice(0, 7) !== cur ? "out" : ""} ${d === T ? "is-today" : ""}" data-afd-day="${d}" aria-label="${esc(fmtDate(d))}"><span class="afd-cdn">${+d.slice(8)}</span>${its.map(t => `<div role="button" tabindex="0" class="afd-cchip ${isDoneStatus(t) ? "is-done" : ""}" data-act="open" data-id="${esc(t.id)}" data-afd-card="${esc(t.id)}" data-afd-cal="1" ${R.ro ? "" : `draggable="true"`}>${esc(t.title || IT("untitled", "Untitled"))}</div>`).join("")}</div>`; }
    const title = parseYmd(first).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const bar = `<div class="filters afd-bar"><button class="icon-btn" data-act="afd-cal-nav" data-v="-1" aria-label="${esc(IT("prevMonth", "Previous month"))}">‹</button><b class="afd-ctitle">${esc(title)}</b><button class="icon-btn" data-act="afd-cal-nav" data-v="1" aria-label="${esc(IT("nextMonth", "Next month"))}">›</button><button class="btn sm" data-act="afd-cal-nav" data-v="0">${esc(IT("today", "Today"))}</button>${calSettingsHTML(R, v)}</div>`;
    return `${bar}<div class="afd-calwrap"><div class="afd-cal" style="--cd:${days.length}">${wd}${cells}</div></div>
      <div class="afd-tray" data-afd-tray><div class="group-h">${esc(IT("noDateT", "No date"))} <span class="n">${undated.length}</span></div>${undated.slice(0, 50).map(t => `<div role="button" tabindex="0" class="afd-cchip" data-act="open" data-id="${esc(t.id)}" data-afd-card="${esc(t.id)}" data-afd-cal="1" ${R.ro ? "" : `draggable="true"`}>${esc(t.title || IT("untitled", "Untitled"))}</div>`).join("")}</div>`;
  }
  ACT["afd-cal-nav"] = el => { const c = viewOf(el); if (!c) return; const u = st(); const cur = u.cal[c.view.id] || today().slice(0, 7); const [y, m] = cur.split("-").map(Number); const d = +el.dataset.v; u.cal[c.view.id] = !d ? today().slice(0, 7) : ymd(new Date(y, m - 1 + d, 1)).slice(0, 7); renderBody(); };
  W.calMove = (vid, taskId, day) => { const c = viewOf(document.querySelector(`[data-pv][data-vid="${CSS.escape(vid)}"]`)); if (c && S.tasks[taskId]) calMove(S.tasks[taskId], c, day); };

  /* ================================================================ the views database.js's PROJECT_VIEW_EXT hands over */
  /** The HTML of view v of owner R (table: grid; kanban: pre, the board toolbar, and the board grouped by a property; gallery,
   *  feed, form, chart, calendar); null for any other kind. */
  const view = (R, v, tasks, pre) => (v.kind === "table" ? gridHTML(R, v, tasks) : v.kind === "kanban" ? pre + boardHTML(R, v, tasks) : v.kind === "gallery" ? galleryHTML(R, v, tasks)
    : v.kind === "feed" ? feedHTML(R, v, tasks) : v.kind === "form" ? formHTML(R, v, tasks) : v.kind === "chart" ? chartHTML(R, v, tasks) : v.kind === "calendar" ? calendarHTML(R, v, tasks) : null);

  /* ================================================================ styles: the views' rules, after database.js's in the same element */
  css.textContent += `
  .afd-colrow{display:flex;justify-content:space-between;align-items:center;gap:6px}
  .afd-hint{font-size:11.5px;margin:4px 0 0}
  .afd-ficon{margin-right:4px}
  .afd-grid td{position:relative;outline:none}
  .afd-grid th.tc-title,.afd-grid td.tc-title{font-family:inherit;font-size:inherit;margin:0;white-space:normal}.afd-grid td.tc-title{font-weight:inherit}.afd-grid th.tc-title{font-weight:600}
  .afd-grid td[data-afd-cell]{cursor:cell;max-width:360px;overflow:hidden;text-overflow:ellipsis}
  .afd-grid td.afd-cur{box-shadow:inset 0 0 0 2px var(--accent)}
  .afd-grid td.afd-editing{padding:2px 4px;overflow:visible}
  .afd-ed{width:100%;min-width:90px;font:inherit;padding:4px 6px;border:1px solid var(--accent);border-radius:6px;background:var(--surface);color:var(--fg)}
  .afd-tcell{display:inline-flex;align-items:center;gap:4px;max-width:100%}
  .afd-open{opacity:0}.afd-grid tr:hover .afd-open,.afd-open:focus{opacity:1}
  .afd-grid th{position:sticky;top:0}
  .afd-grid th[draggable="true"]{cursor:grab}
  .col-resize{position:absolute;right:-3px;top:0;bottom:0;width:7px;cursor:col-resize;z-index:2}
  .col-resize:hover{background:var(--accent-soft)}
  .afd-grid th{position:relative}
  .afd-over-l{box-shadow:inset 3px 0 0 var(--accent)}.afd-over-r{box-shadow:inset -3px 0 0 var(--accent)}.afd-dragging{opacity:.5}
  .afd-addcol{width:36px}
  .afd-grow td{background:var(--surface-2);font-size:13px}
  .afd-calc td{border-top:1px solid var(--line);border-bottom:0;padding:4px 10px;font-size:12px;white-space:nowrap}
  .afd-calcsel{border:0;background:transparent;color:var(--muted);font:inherit;font-size:12px;max-width:130px;cursor:pointer}
  .afd-calcsel:not(.on){opacity:0}.afd-grid tfoot:hover .afd-calcsel,.afd-calcsel:focus{opacity:1}
  .afd-calcv{display:none}
  .afd-multi{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .afd-inline{display:inline-flex}.afd-inline .ctl{min-width:140px}
  .afd-range,.afd-urled{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap}
  .afd-cl{display:flex;flex-direction:column;gap:4px}.afd-cli{display:flex;gap:6px;align-items:center}.afd-cli .done{text-decoration:line-through;color:var(--muted)}
  .afd-rel,.afd-files{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .afd-relres{display:flex;flex-direction:column;gap:2px;width:100%}
  .afd-relhit{text-align:left;background:var(--surface-2);border:1px solid var(--line);border-radius:6px;padding:4px 8px;color:var(--fg);cursor:pointer}
  .afd-rellink{background:none;border:0;color:var(--fg);cursor:pointer;padding:0}
  .afd-pm{max-width:720px}
  .afd-pm-list{display:flex;flex-direction:column;gap:8px;margin:10px 0}
  .afd-pm-row{border:1px solid var(--line);border-radius:10px;padding:8px;background:var(--surface)}
  .afd-pm-main{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  .afd-pm .afd-pm-icon{width:52px;max-width:52px;flex:0 0 52px;text-align:center}.afd-pm-name{flex:1;min-width:120px}
  .afd-pm-btns{display:inline-flex;gap:2px;margin-left:auto}
  .afd-pm-sub{margin-top:8px;padding-top:8px;border-top:1px dashed var(--line);display:flex;flex-direction:column;gap:6px}
  .afd-pm-sub.hstack{flex-direction:row;flex-wrap:wrap;align-items:flex-end}
  .afd-pm-opt{display:flex;gap:6px;align-items:center}.afd-pm-opt .ctl{min-width:0}
  .afd-swatch{width:14px;height:14px;border-radius:4px;flex:none}
  .afd-pm-add{flex-wrap:wrap}.afd-pm-add .ctl{flex:1;min-width:140px}
  .afd-pm-msg{color:var(--muted);font-size:13px}
  .afd-kbh{display:flex;align-items:center;gap:6px;min-height:30px;padding:0 4px}
  .afd-kbbody{display:flex;flex-direction:column;gap:8px;overflow-y:auto;min-height:40px}
  .afd-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
  .afd-gcard .kb-cover{max-height:160px}
  .afd-feed{display:flex;flex-direction:column;gap:12px;max-width:720px}
  .afd-post{padding:12px 14px}.afd-post h3{margin:6px 0 4px;font-size:16px}.afd-post p{margin:0 0 6px;color:var(--fg)}
  .afd-ph{display:flex;align-items:center;gap:8px;font-size:13px}
  .afd-av{width:26px;height:26px;border-radius:50%;background:var(--accent-soft);color:var(--fg);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px}
  .afd-ptitle{background:none;border:0;padding:0;font:inherit;color:var(--fg);cursor:pointer;text-align:left;display:inline-flex;gap:6px;align-items:center}
  .afd-pf{display:flex;gap:12px;font-size:12px;align-items:center}.afd-pf .i{width:13px;height:13px}
  .afd-feedadd{display:flex;flex-direction:column;gap:6px;padding:12px}
  .afd-form{max-width:640px;padding:16px}
  .afd-fhead{display:flex;justify-content:space-between;align-items:center;gap:8px}.afd-fhead h2{margin:0}
  .afd-q{display:flex;flex-direction:column;gap:4px}
  .afd-fs{border:0;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .afd-chart{padding:12px;overflow-x:auto}
  .afd-ctitle{font-weight:600;font-size:13px;margin-bottom:6px}
  .afd-chartwrap{overflow-x:auto}
  .afd-chart svg{display:block;max-width:none}
  .afd-gridl{stroke:var(--line);stroke-width:1}
  .afd-axis,.afd-csub{fill:var(--muted);font-size:11px}
  .afd-val{fill:var(--fg);font-size:11px}
  .afd-ctot{fill:var(--fg);font-size:18px;font-weight:700}
  .afd-mark{cursor:default}.afd-mark:hover,.afd-mark:focus{opacity:.8;outline:none}
  .afd-pie{display:flex;flex-wrap:wrap;gap:16px;align-items:center}
  .afd-legend{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;font-size:13px}
  .afd-ctable{margin-top:8px;font-size:13px}.afd-ctable .tb{min-width:0;max-width:420px}
  .afd-calwrap{overflow-x:auto}
  .afd-cal{display:grid;grid-template-columns:repeat(var(--cd),minmax(88px,1fr));border:1px solid var(--line);border-radius:10px;overflow:hidden;min-width:calc(var(--cd) * 88px)}
  .afd-cwd{background:var(--surface-2);font-size:12px;font-weight:600;padding:6px;border-bottom:1px solid var(--line)}
  .afd-cday{min-height:92px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);padding:4px;display:flex;flex-direction:column;gap:3px;background:var(--surface)}
  .afd-cday.out{background:var(--surface-2)}.afd-cday.out .afd-cdn{color:var(--muted)}
  .afd-cday.is-today .afd-cdn{background:var(--accent);color:var(--accent-ink);border-radius:999px;padding:0 6px}
  .afd-cday.pj-over{outline:2px dashed var(--accent);outline-offset:-2px}
  .afd-cdn{font-size:12px;align-self:flex-start}
  .afd-cchip{font-size:12px;text-align:left;background:var(--accent-soft);color:var(--fg);border:0;border-radius:5px;padding:2px 6px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
  .afd-cchip.is-done{text-decoration:line-through;color:var(--muted)}
  .afd-tray{margin-top:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}.afd-tray .group-h{width:100%}
  .afd-modal .afd-edbox{margin:10px 0}
  `;
  W.editorHTML = editorHTML;
  W._ui = { view, drawer: drawerHTML, mountExt, afterGrid };
})();
