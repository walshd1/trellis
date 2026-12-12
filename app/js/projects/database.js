/* AppFlowy-style database features for projects, start-up part (package C of docs/benchmarks/FULL-APPFLOWY.md; prefix afd).
 * AppFlowy is AGPL-3.0: behaviour from its public documentation and product knowledge only, no code copied.
 * Module notes: CONTRACT.md, projects chapter, "Module notes kept out of start-up files".
 * Loads at start-up (an index.html script), main global AFDB; Node (require) sees only the empty PROP_TYPES registry.
 * Keeps what start-up files and synced data need: property values and the PROP_TYPES registry (W.registerType), built-in and
 *   property columns (colDef, BI, EXTRA_COLS), grouping (groupsFor, applyGroup, GROUPERS), property writes (addField,
 *   convertField, duplicateField, deleteField, setV), the list views (plain or grouped by a property), plain boards' card
 *   properties and column colours, the view toolbar pieces, the calendar settings bar, the office export's sheets (sheetSpec),
 *   the view kinds and icons, and the Filter.compile / Filter.search replacement (property conditions, outside Layers).
 * The grid, a board grouped by a property, gallery, feed, form, chart and calendar views, the property editors and the property
 *   manager are js/projects/database-ui.js (+ js/projects/database-calendar.js), the Lazy group "database" registered here
 *   (no switch; first use: a database view, a project task's drawer, an action; prefetched when idle). Its ACT handlers are
 *   Lazy.act stubs and its AFTER ×3, DRAWER_SECTIONS entry and document listeners delegate (W._ui, W._ev), each at its old place.
 * Exposes AFDB: saved (exported files, a test hook), pmExtras, registerType, BI, EXTRA_COLS, GROUPERS, gkey, groupables,
 *   groupsFor, fieldsOf, getV, setV, get, set, fieldFor, addField, convertField, duplicateField, deleteField, applyGroup, fmtNum,
 *   rollupValue, colDef, textOf, ORDER, orderCmp, viewTasks, sheetSpec, gridCSV, openProperties (loads the dialog), cfText,
 *   PROP_TYPES, typeLabel; _h (helpers for database-ui.js), _ev, _ui. Hooks other files set: fieldVisible, defaultGroup,
 *   defaultProps, groupIcon, rowProps, viewFiltered, requiredMissing.
 * Registers: Lazy.group "database"; ACT afd-pop, afd-groupby, afd-card-default, afd-card-prop, afd-card-cover, afd-gtwist,
 *   afd-bcolor, form:afd-feed-add, afd-cal-prop, afd-cal-weekends (plus the stubs above); AFTER ×5 (3 stubs), DRAWER_SECTIONS (stub), BUCKET_MENU,
 *   Layers: body:project; window.PROJECT_VIEW_EXT, PROJECT_WIDE_KINDS, ICONS. Strings: afd.*, plx.*, w12u.*, xo.*.
 * Tests: appflowy-ai.smoke.js, appflowy-db.smoke.js, collab.smoke.js, extension-order.smoke.js, globals.smoke.js,
 *   objects.smoke.js, plane-b.smoke.js, r2-bugs.smoke.js, r2-plane.smoke.js, taskwarrior-b.smoke.js, features.smoke.js,
 *   wave9-ai.smoke.js, wave9-ui.smoke.js.
 */
"use strict";
const PROP_TYPES = {};
(() => {
  if (typeof window === "undefined") return; // UI module; Node only sees the empty registry
  window.PROP_TYPES = PROP_TYPES;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("afd." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const PU = () => window.ProjectUI || {};
  const st = () => (S.ui.afd = S.ui.afd || { cursor: null, edit: null, pm: null, pop: null, modal: null, cal: {}, formDone: {}, formEdit: {} });
  const OPT_COLORS = ["#8a8a85", "#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
  const SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
  const nid = () => (typeof newId === "function" ? newId() : Math.random().toString(36).slice(2, 10));
  /** Whether a property value counts as empty: null, "", false, [] or an object with no filled value (checkbox false included). */
  const isEmpty = v => v == null || v === "" || v === false || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.values(v).some(x => x != null && x !== ""));
  const msDay = ms => (ms ? ymd(new Date(ms)) : "");
  /** @type {any} open namespace: other code adds members (window.AFDB is any in app/types/globals.d.ts) */ const W = window.AFDB = { saved: [], pmExtras: [] }; // pmExtras: [project → html] in the property manager (js/objects/objects.js: add a property from the space's library)

  /* ================================================================ values */
  const fieldsOf = p => (p && Array.isArray(p.fields) ? p.fields : []);
  const projOf = t => (t && t.projectId ? S.projects[t.projectId] : null);
  const typeOf = f => PROP_TYPES[f && f.type] || PROP_TYPES.text;
  /** The property of task t that column key "cf:<id>" stands for (ref: the column's own field, used to match by name). */
  function fieldFor(t, key, ref) {
    const fs = fieldsOf(projOf(t)); const id = String(key || "").slice(3);
    return fs.find(f => f.id === id) || (ref ? fs.find(f => lc(f.name) === lc(ref.name)) : null) || null;
  }
  function getV(t, f) { if (!t || !f) return null; const d = typeOf(f); return typeof d.value === "function" ? d.value(t, f) : (t.cf || {})[f.id]; }
  /** Set task t's property f to v through updateTask (computed properties are read-only; a person becomes a space member value; an empty value, or an unticked checkbox, removes the key). */
  function setV(t, f, v) {
    if (!t || !f || typeOf(f).computed) return;
    const cf = Object.assign({}, t.cf || {});
    if (f.type === "person" && v) v = TrellisSpaces.personValue(v, t.workspaceId); // a space member: by id
    if (isEmpty(v) && f.type !== "checkbox") delete cf[f.id]; else if (f.type === "checkbox" && !v) delete cf[f.id]; else cf[f.id] = v;
    updateTask(t.id, { cf });
  }
  const textOf = (t, f) => { const d = typeOf(f); const v = getV(t, f); try { return d.text ? d.text(v, f, t) : v == null ? "" : String(v); } catch (e) { return ""; } };
  const optOf = (f, id) => (f.options || []).find(o => o.id === id);
  const optByName = (f, name) => (f.options || []).find(o => lc(o.name) === lc(String(name).trim()));
  const chip = o => `<span class="afd-opt" style="--oc:${esc(safeColor(o.color, OPT_COLORS[0]))}">${esc(o.name)}</span>`;

  /* number formats (AppFlowy NumberFormat: plain, thousands, percent, currency, decimals) */
  /** A number property's display text by its format (plain, comma, percent, currency, decimals, bar / ring style), in the interface locale; "" for a non-number. */
  function fmtNum(n, f) {
    if (n == null || n === "" || isNaN(+n)) return "";
    n = +n; const fm = (f && f.format) || {}; const dec = fm.decimals === "" || fm.decimals == null ? null : +fm.decimals;
    const o = {}; if (dec != null) { o.minimumFractionDigits = dec; o.maximumFractionDigits = dec; } else o.maximumFractionDigits = 4;
    const loc = (typeof I18n !== "undefined" && (typeof I18n.lang === "function" ? I18n.lang() : I18n.lang)) || undefined;
    try {
      if (fm.style === "currency") return new Intl.NumberFormat(loc, Object.assign({ style: "currency", currency: fm.currency || "USD" }, dec != null ? o : {})).format(n);
      if (fm.style === "percent") return new Intl.NumberFormat(loc, Object.assign(o, { useGrouping: true })).format(n) + "%";
      if (fm.style === "thousands") return new Intl.NumberFormat(loc, Object.assign(o, { useGrouping: true })).format(n);
      return new Intl.NumberFormat("en-US", Object.assign(o, { useGrouping: false })).format(n);
    } catch (e) { return String(n); }
  }
  /** Text (or a number / boolean) → a finite number, ignoring spaces, thousands separators and units; null when nothing numeric is left. */
  const parseNum = s => { if (typeof s === "number") return isFinite(s) ? s : null; if (typeof s === "boolean") return s ? 1 : 0; const c = String(s == null ? "" : s).replace(/[\s,\u00a0]/g, "").replace(/[^\d.eE+-]/g, ""); if (!c) return null; const n = parseFloat(c); return isFinite(n) ? n : null; };
  /** Text → "YYYY-MM-DD" (with "THH:MM" when the text has a time), from ISO text, a millisecond timestamp or anything Date.parse reads; null otherwise. */
  const parseDate = s => {
    s = String(s == null ? "" : s).trim(); if (!s) return null;
    const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/); if (m) return m[1] + (m[2] ? "T" + m[2] : "");
    const n = /^\d{12,}$/.test(s) ? +s : Date.parse(s); return isNaN(n) ? null : ymd(new Date(n));
  };
  const fmtD = v => (v ? fmtWhen(v) : "");
  /** A URL property value safe to link: http(s), mailto and tel as they are, a bare domain with https:// added; "" for anything else. */
  const safeUrl = u => { u = String(u || "").trim(); if (!u) return ""; if (/^(https?:|mailto:|tel:)/i.test(u)) return u; if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)) return "https://" + u; return ""; };
  const taskTitle = id => { const x = S.tasks[id]; return x && !x.deletedAt ? x.title || IT("untitled", "Untitled") : ""; };

  /* ================================================================ PROP_TYPES */
  const def = (id, o) => { PROP_TYPES[id] = Object.assign({ id, calc: "text", compare: (a, b) => String(a).localeCompare(String(b)), parse: s => (String(s == null ? "" : s).trim() || null), text: v => (v == null ? "" : String(v)) }, o); PROP_TYPES[id].render = o.render || ((t, f) => esc(PROP_TYPES[id].text(getV(t, f), f, t))); PROP_TYPES[id].edit = o.edit || ((t, f, el) => { el.innerHTML = W.editorHTML ? W.editorHTML(t, f) : ""; }); }; // edit: the editors are database-ui.js
  /** text: string */
  def("text", { label: () => IT("t.text", "Text"), icon: "Aa", inline: "text", group: true });
  /** number: number (format on the property) */
  def("number", { label: () => IT("t.number", "Number"), icon: "#", inline: "number", calc: "number", group: true, parse: parseNum, compare: (a, b) => a - b, text: (v, f) => fmtNum(v, f), render: (t, f) => `<span class="afd-num">${esc(fmtNum(getV(t, f), f))}</span>` });
  /** select: option id */
  def("select", { label: () => IT("t.select", "Select"), icon: "◉", inline: "select", group: true, options: true,
    parse: (s, f) => { const o = f && optByName(f, s); return o ? o.id : null; }, text: (v, f) => { const o = f && optOf(f, v); return o ? o.name : ""; },
    compare: (a, b, f) => { const os = (f && f.options) || []; return os.findIndex(o => o.id === a) - os.findIndex(o => o.id === b); },
    render: (t, f) => { const o = optOf(f, getV(t, f)); return o ? chip(o) : ""; } });
  /** multi: [option id] */
  def("multi", { label: () => IT("t.multi", "Multi-select"), icon: "☰", group: true, options: true,
    parse: (s, f) => [...new Set(String(s == null ? "" : s).split(/\s*[,;\n]\s*/).map(x => f && optByName(f, x)).filter(Boolean).map(o => o.id))],
    text: (v, f) => (Array.isArray(v) ? v.map(id => (optOf(f, id) || {}).name).filter(Boolean).join(", ") : ""),
    compare: (a, b, f) => { const os = (f && f.options) || []; const i = x => (Array.isArray(x) && x.length ? os.findIndex(o => o.id === x[0]) : 1e9); return i(a) - i(b); },
    render: (t, f) => (getV(t, f) || []).map(id => optOf(f, id)).filter(Boolean).map(chip).join(" ") });
  /** date: "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM" */
  def("date", { label: () => IT("t.date", "Date"), icon: "▦", inline: "date", calc: "date", group: true, parse: parseDate, text: v => v || "", render: (t, f) => esc(fmtD(getV(t, f))) });
  /** daterange: {start, end} */
  def("daterange", { label: () => IT("t.daterange", "Date range"), icon: "↔", calc: "date", group: true,
    parse: s => { const p = String(s == null ? "" : s).split(/\s*(?:→|->|–|—|\bto\b|\s-\s)\s*/); const a = parseDate(p[0]), b = parseDate(p[1] || ""); return a || b ? { start: a || b, end: b || a } : null; },
    text: v => (v && (v.start || v.end) ? `${v.start || ""} → ${v.end || ""}` : ""), compare: (a, b) => String((a && a.start) || "").localeCompare(String((b && b.start) || "")),
    render: (t, f) => { const v = getV(t, f); return v && (v.start || v.end) ? esc(`${fmtD(v.start)} → ${fmtD(v.end)}`) : ""; } });
  /** checkbox: true (unchecked = no value) */
  def("checkbox", { label: () => IT("t.checkbox", "Checkbox"), icon: "☑", calc: "check", group: true, toggle: true,
    parse: s => (typeof s === "boolean" ? s : typeof s === "number" ? s !== 0 : /^(yes|true|1|x|✓|✔|checked|on|done|y)$/i.test(String(s == null ? "" : s).trim()) || (parseNum(s) || 0) !== 0),
    text: v => (v ? IT("yes", "Yes") : ""), compare: (a, b) => (a ? 1 : 0) - (b ? 1 : 0),
    render: (t, f) => { const v = !!getV(t, f); return `<span class="afd-cb ${v ? "on" : ""}" role="img" aria-label="${esc(v ? IT("checked", "Checked") : IT("unchecked", "Not checked"))}">${v ? ic("check") : ""}</span>`; } });
  /** url: string */
  def("url", { label: () => IT("t.url", "URL"), icon: "🔗", inline: "url", group: true, parse: s => safeUrl(s) || (String(s == null ? "" : s).trim() || null),
    render: (t, f) => { const v = getV(t, f); const u = safeUrl(v); return u ? `<a class="afd-link" href="${esc(u)}" target="_blank" rel="noopener" data-act="afd-link">${esc(String(v).replace(/^https?:\/\//, ""))}</a>` : esc(v || ""); } });
  /** checklist: [{id, text, done}] */
  def("checklist", { label: () => IT("t.checklist", "Checklist"), icon: "☷", calc: "text",
    parse: s => { const items = String(s == null ? "" : s).split(/\s*[;\n]\s*|,\s+/).map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^\[([ xX✓])\]\s*(?!\s)(.*)$/); return { id: nid(), text: m ? m[2] : x, done: !!m && m[1] !== " " }; }); return items.length ? items : null; },
    text: v => (Array.isArray(v) ? v.map(i => `[${i.done ? "x" : " "}] ${i.text}`).join("; ") : ""), compare: (a, b) => { const r = x => (Array.isArray(x) && x.length ? x.filter(i => i.done).length / x.length : -1); return r(a) - r(b); },
    render: (t, f) => { const v = getV(t, f); if (!Array.isArray(v) || !v.length) return ""; const d = v.filter(i => i.done).length; const pc = Math.round((d / v.length) * 100); return `<span class="afd-clp"><span class="tb-pc"><i style="width:${pc}%"></i></span>${d}/${v.length}</span>`; } });
  /** person: a person's name (People list), or a shared space's member id (shown by name) */
  const pl = v => TrellisSpaces.personLabel(v) || "";
  def("person", { label: () => IT("t.person", "Person"), icon: "@", inline: "person", group: true, text: v => (v ? String(pl(v)) : ""), render: (t, f) => { const v = getV(t, f); return v ? `<span class="afd-person${v !== pl(v) ? " afd-member" : ""}">${ic("person")}${esc(pl(v))}</span>` : ""; } });
  /** relation: [task id] (rows anywhere, or in the project named by prop.relation.projectId) */
  def("relation", { label: () => IT("t.relation", "Relation"), icon: "⇄",
    parse: s => { const names = String(s == null ? "" : s).split(/\s*[,;\n]\s*/).filter(Boolean); const ids = names.map(n => all().find(x => lc(x.title) === lc(n))).filter(Boolean).map(x => x.id); return ids.length ? [...new Set(ids)] : null; },
    text: v => (Array.isArray(v) ? v.map(taskTitle).filter(Boolean).join(", ") : ""), compare: (a, b) => ((a || []).length - (b || []).length),
    render: (t, f) => (getV(t, f) || []).filter(id => taskTitle(id)).map(id => `<button class="afd-relchip" data-act="open" data-id="${esc(id)}">${ic("link")}${esc(taskTitle(id))}</button>`).join(" ") });
  /** files: [{id, name, url}] (url: a web link, or "att:<attachment id>" for one of the task's attachments) */
  const fileHref = (t, x) => { if (/^att:/.test(x.url || "")) { const a = ((t && t.attachments) || []).find(a => a.id === x.url.slice(4)); return a ? (typeof attSrc === "function" ? attSrc(a) : "/_blob/" + a.id) : ""; } return safeUrl(x.url); };
  def("files", { label: () => IT("t.files", "Files & media"), icon: "📎",
    parse: s => { const items = String(s == null ? "" : s).split(/\s*[,;\n]\s*/).filter(Boolean).map(u => ({ id: nid(), name: u.replace(/^.*\//, "") || u, url: safeUrl(u) || u })); return items.length ? items : null; },
    text: v => (Array.isArray(v) ? v.map(x => (/^att:/.test(x.url || "") ? x.name : x.url || x.name)).join(", ") : ""), compare: (a, b) => ((a || []).length - (b || []).length),
    render: (t, f) => (getV(t, f) || []).map(x => { const h = fileHref(t, x); return h ? `<a class="afd-file" href="${esc(h)}" target="_blank" rel="noopener" data-act="afd-link">${ic("clip")}${esc(x.name || x.url)}</a>` : `<span class="afd-file">${ic("clip")}${esc(x.name || "")}</span>`; }).join(" ") });
  /** created / modified time: computed from the task */
  def("created", { label: () => IT("t.created", "Created time"), icon: "⏱", computed: true, calc: "date", group: true, value: t => t.createdAt || null, text: v => msDay(v), compare: (a, b) => a - b, render: t => esc(t.createdAt ? fmtDate(msDay(t.createdAt)) : "") });
  def("modified", { label: () => IT("t.modified", "Last edited time"), icon: "✎", computed: true, calc: "date", group: true, value: t => t.updatedAt || null, text: v => msDay(v), compare: (a, b) => a - b, render: t => esc(t.updatedAt ? fmtDate(msDay(t.updatedAt)) : "") });
  /** rollup: computed over the rows a relation property links to */
  def("rollup", { label: () => IT("t.rollup", "Rollup"), icon: "Σ", computed: true, calc: "number",
    value: (t, f) => rollupValue(t, f), text: (v, f) => (typeof v === "number" ? fmtNum(v, f) : v == null ? "" : String(v)),
    compare: (a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b))) });
  /** A rollup property's value: f.rollup.fn (count, sum, avg, min, max, median, percent checked, earliest / latest, show values…) over the target column of the tasks its relation property points to; null without that relation. */
  function rollupValue(t, f) {
    const r = f.rollup || {}; const rel = fieldsOf(projOf(t)).find(x => x.id === r.rel && x.type === "relation"); if (!rel) return null;
    const rows = ((t.cf || {})[rel.id] || []).map(id => S.tasks[id]).filter(x => x && !x.deletedAt);
    const fn = r.fn || "count"; if (fn === "count") return rows.length;
    const vals = rows.map(x => rawCol(x, r.target, r.targetName));
    if (fn === "countValues") return vals.filter(v => !isEmpty(v)).length;
    if (fn === "pctChecked") return rows.length ? Math.round((vals.filter(v => !!v).length / rows.length) * 100) : null;
    if (fn === "show") return rows.map(x => colText(x, r.target, r.targetName)).filter(Boolean).join(", ");
    const nums = vals.map(v => (typeof v === "boolean" ? (v ? 1 : 0) : parseNum(v))).filter(v => v != null);
    return numAgg(fn, nums);
  }
  /** Aggregate a list of numbers by fn (sum, avg to 2 decimals, min, max, median, range); null for an empty list. */
  function numAgg(fn, nums) {
    if (!nums.length) return null;
    if (fn === "sum") return nums.reduce((a, b) => a + b, 0);
    if (fn === "avg") return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
    if (fn === "min") return Math.min(...nums);
    if (fn === "max") return Math.max(...nums);
    if (fn === "median") { const s = nums.slice().sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
    return null;
  }
  W.registerType = (id, d) => { if (!id || !d) return; def(id, d); if (d.render) PROP_TYPES[id].render = d.render; if (d.edit) PROP_TYPES[id].edit = d.edit; return PROP_TYPES[id]; };
  const typeLabel = id => { const d = PROP_TYPES[id]; if (!d) return id; return typeof d.label === "function" ? d.label() : d.label || id; };

  /* ================================================================ built-in columns (raw values, editing, grouping) */
  const PRIOS = [0, 1, 2, 3, 4, 5];
  const BI = {
    title: { kind: "text", get: t => t.title || "", set: (t, v) => updateTask(t.id, { title: String(v || "").trim() || t.title }), inline: "text" },
    priority: { kind: "prio", get: t => t.priority || 0, set: (t, v) => updateTask(t.id, { priority: +v || 0 }), inline: "prio", group: true },
    status: { kind: "status", get: t => t.status, set: (t, v) => { if (v === "done") completeTask(t.id); else updateTask(t.id, { status: v }); }, inline: "status", group: true },
    tags: { kind: "list", get: t => t.tags || [], set: (t, v) => updateTask(t.id, { tags: v }), inline: "list", group: true },
    contexts: { kind: "list", get: t => t.contexts || [], set: (t, v) => updateTask(t.id, { contexts: v }), inline: "list", group: true },
    assignee: { kind: "person", get: t => t.assignee || "", set: (t, v) => { if (v && typeof ensurePerson === "function") ensurePerson(v); updateTask(t.id, { assignee: v || "" }); }, inline: "person", group: true },
    due: { kind: "date", get: t => t.due, set: (t, v) => updateTask(t.id, { due: v || null }), inline: "date", group: true },
    start: { kind: "date", get: t => t.start, set: (t, v) => updateTask(t.id, { start: v || null }), inline: "date", group: true },
    end: { kind: "date", get: t => t.end, set: (t, v) => updateTask(t.id, { end: v || null }), inline: "date", group: true },
    planned: { kind: "date", get: t => t.planned, set: (t, v) => updateTask(t.id, { planned: v || null }) },
    percent: { kind: "number", get: t => (isDoneStatus(t) ? 100 : t.percent || 0), set: (t, v) => updateTask(t.id, { percent: Math.max(0, Math.min(100, Math.round(parseNum(v) || 0))) }), inline: "number" },
    estimate: { kind: "number", get: t => t.estimate || null, set: (t, v) => { const m = typeof SP !== "undefined" && SP.parseDuration && /[a-z]/i.test(String(v)) ? SP.parseDuration(String(v)) : parseNum(v); updateTask(t.id, { estimate: m ? Math.round(m) : null }); }, inline: "number" },
    done: { kind: "check", get: t => isDoneStatus(t), set: (t, v) => { if (!!v !== isDoneStatus(t)) toggleDone(t.id); }, group: true },
    num: { kind: "number", get: t => t.num || null },
    doneAt: { kind: "date", get: t => msDay(t.completedAt) || null },
    created: { kind: "date", get: t => msDay(t.createdAt) || null, group: true },
    updated: { kind: "date", get: t => msDay(t.updatedAt) || null, group: true },
  };
  W.BI = BI; W.EXTRA_COLS = []; // js/plane/views.js adds Plane columns (state, cycle, modules, estimate points, assignees, parent, sub-items); each has a ProjectUI.TCOLS entry too
  const biLabel = k => { const c = (PU().TCOLS || {})[k]; return k === "planned" ? IT("planned", "Planned") : c ? (c.lx ? c.lx() : I7s(c.label)) : k; };

  /* column abstraction over built-ins and properties; R = {kind, o} */
  function ownerFields(R) {
    if (!R || !R.o) return [];
    if (R.kind === "project") return fieldsOf(R.o);
    const seen = new Map(); (PU().ownerTasks ? PU().ownerTasks("filter", R.o) : []).forEach(t => fieldsOf(projOf(t)).forEach(f => { if (!seen.has(lc(f.name))) seen.set(lc(f.name), f); }));
    return [...seen.values()];
  }
  /** The column definition for a grid / card key: a built-in task column (TCOLS plus BI getter and setter), "cf:<id>" for a property of the owner (label, html, raw, sortVal, kind, inline editor) or a GROUPERS column; null for an unknown key. */
  function colDef(key, R) {
    const TC = PU().TCOLS || {};
    if (TC[key]) { const b = BI[key] || {}; return { key, label: biLabel(key), builtin: true, b, html: t => TC[key].html(t), raw: t => (b.get ? b.get(t) : TC[key].val(t)), sortVal: TC[key].val, kind: b.kind || "text", group: !!b.group, inline: b.inline || null, toggle: key === "done" }; }
    if (String(key).startsWith("cf:")) {
      const ref = ownerFields(R).find(f => "cf:" + f.id === key); if (!ref) return null; const d = typeOf(ref);
      const fOf = t => fieldFor(t, key, ref);
      return { key, label: ref.name, icon: ref.icon || d.icon, prop: ref, fOf, html: t => { const f = fOf(t); try { return f ? typeOf(f).render(t, f) : ""; } catch (e) { return ""; } }, raw: t => getV(t, fOf(t)), text: t => { const f = fOf(t); return f ? textOf(t, f) : ""; },
        kind: d.calc === "number" || d.calc === "check" || d.calc === "date" ? d.calc : "text", group: !!d.group, inline: d.inline || null, toggle: !!d.toggle, computed: !!d.computed, complex: !d.inline && !d.toggle && !d.computed };
    }
    return null;
  }
  /** A column's raw value for task t: a built-in getter, or the property value for "cf:<id>" (name: match by name across projects); null otherwise. */
  function rawCol(t, key, name) {
    if (!key) return null;
    if (BI[key]) return BI[key].get(t);
    if (String(key).startsWith("cf:")) { const f = fieldFor(t, key, name ? { name } : null); return f ? getV(t, f) : null; }
    return null;
  }
  /** A column's value as plain text (priority label, status name, Yes, estimate, dates, property text), for sorting, export and rollups. */
  function colText(t, key, name) {
    if (String(key).startsWith("cf:")) { const f = fieldFor(t, key, name ? { name } : null); return f ? textOf(t, f) : ""; }
    const v = rawCol(t, key);
    if (key === "priority") return v ? prioLabel(v) : ""; if (key === "status") return STATUS[v] || v || ""; if (key === "done") return v ? IT("yes", "Yes") : "";
    if (key === "estimate") return v ? fmtEst(v) : "";
    return Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v);
  }
  const colTextR = (t, c) => (c.builtin ? colText(t, c.key) : c.text(t));

  /* ================================================================ grouping (board, list, grid, chart) */
  const monthLabel = ym => { const [y, m] = ym.split("-").map(Number); try { return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" }); } catch (e) { return ym; } };
  /** The [key, label] pairs a board / grid can group by: status, priority, tags, contexts, assignee, done, due, start, the owner's groupable properties and the registered GROUPERS. */
  function groupables(R) {
    const out = [["status", biLabel("status")], ["priority", biLabel("priority")], ["tags", biLabel("tags")], ["contexts", biLabel("contexts")], ["assignee", biLabel("assignee")], ["done", biLabel("done")], ["due", biLabel("due")], ["start", biLabel("start")]];
    ownerFields(R).forEach(f => { if (typeOf(f).group) out.push(["cf:" + f.id, f.name]); });
    Object.entries(W.GROUPERS).forEach(([k, g]) => { if (!g.avail || g.avail(R)) out.splice(g.at == null ? out.length : g.at, 0, [k, g.label()]); });
    return out;
  }
  /* Grouping registry (js/plane/views.js: workflow state, state group, assignees, cycle, module, estimate points):
     GROUPERS[key] = {label(), avail(R)?, at?, groups(R, tasks) → [{id, label, color, drop?}] (every group, empty ones too),
     of(t, R) → [group ids] ("" = none), apply(t, from, to, R) → false when refused}. */
  W.GROUPERS = {};
  /** The view's group key: its own choice ("" = none), else the default a GROUPERS module offers (Plane: state when the project uses states). */
  const gkey = (R, v) => (v.groupBy != null ? v.groupBy : (W.defaultGroup && W.defaultGroup(R, v)) || "");
  W.gkey = gkey; W.groupables = groupables; W.groupsFor = (key, tasks, R) => groupsFor(key, tasks, R);
  const canGroup = (key, R) => !!key && !!(W.GROUPERS[key] || colDef(key, R));
  /** [{id, label, color, items, drop}] for column key; a task may sit in several groups (multi-select, tags). */
  function groupsFor(key, tasks, R) {
    const G0 = W.GROUPERS[key];
    if (G0) {
      const list = G0.groups(R, tasks).map(g => Object.assign({ drop: true }, g, { items: [] })); const by = new Map(list.map(g => [g.id, g]));
      tasks.forEach(t => G0.of(t, R).forEach(id => { let g = by.get(id); if (!g) { g = { id, label: id || IT("noValue", "No {name}", { name: G0.label() }), color: null, drop: true, items: [] }; by.set(id, g); list.push(g); } g.items.push(t); }));
      return list;
    }
    const c = colDef(key, R); if (!c) return null;
    const G = new Map(); const add = (id, label, color, drop = true) => { if (!G.has(id)) G.set(id, { id, label, color, items: [], drop }); return G.get(id); };
    const noneLabel = IT("noValue", "No {name}", { name: c.label });
    const month = v => { const d = typeof v === "number" ? msDay(v) : v && typeof v === "object" ? v.start : v; return d ? String(d).slice(0, 7) : ""; };
    if (c.prop) {
      const f0 = c.prop, d = typeOf(f0);
      if (f0.type === "select" || f0.type === "multi") (f0.options || []).forEach(o => add(o.id, o.name, o.color));
      if (f0.type === "checkbox") { add("1", IT("checked", "Checked"), SERIES[2]); add("0", IT("unchecked", "Not checked"), OPT_COLORS[0]); }
      tasks.forEach(t => {
        const f = c.fOf(t); const v = f ? getV(t, f) : null;
        if (!f || isEmpty(v)) { if (f0.type === "checkbox") add("0").items.push(t); else add("", noneLabel, null).items.push(t); return; }
        if (f.type === "select") { const o = optOf(f, v) || optByName(f0, (optOf(f, v) || {}).name || ""); const g = o ? (optOf(f0, o.id) ? o.id : (optByName(f0, o.name) || o).id) : ""; add(g, o ? o.name : noneLabel, o && o.color).items.push(t); }
        else if (f.type === "multi") v.forEach(id => { const o = optOf(f, id); if (o) { const g = optOf(f0, o.id) ? o.id : (optByName(f0, o.name) || o).id; add(g, o.name, o.color).items.push(t); } });
        else if (f.type === "checkbox") add("1").items.push(t);
        else if (d.calc === "date" || f.type === "daterange") { const m = month(v); add("m:" + m, monthLabel(m), null, false).items.push(t); }
        else { const s = textOf(t, f); add("v:" + s, s, null).items.push(t); }
      });
    } else if (key === "priority") { [...PRIOS].reverse().forEach(p => add(String(p), p ? prioLabel(p) : IT("noPriority", "No priority"), p >= 4 ? "#e34948" : p === 3 ? "#eb6834" : p === 2 ? "#2a78d6" : null)); tasks.forEach(t => add(String(Math.min(5, t.priority || 0))).items.push(t)); }
    else if (key === "status") { ["inbox", "next", "waiting", "someday", "reference", "done"].forEach(s => add(s, STATUS[s], null)); tasks.forEach(t => add(isDoneStatus(t) ? "done" : t.status, STATUS[t.status] || t.status, null).items.push(t)); }
    else if (key === "done") { add("0", IT("notDone", "Not done"), null); add("1", biLabel("done"), SERIES[2]); tasks.forEach(t => add(isDoneStatus(t) ? "1" : "0").items.push(t)); }
    else if (key === "tags" || key === "contexts") { tasks.forEach(t => { const v = t[key] || []; if (!v.length) add("", noneLabel, null).items.push(t); else v.forEach(x => add("v:" + x, (key === "tags" ? "#" : "@") + x, key === "tags" && typeof tagColor === "function" ? tagColor(x) : null).items.push(t)); }); }
    else if (BI[key] && BI[key].kind === "date") { tasks.forEach(t => { const m = month(BI[key].get(t)); add(m ? "m:" + m : "", m ? monthLabel(m) : noneLabel, null, !m).items.push(t); }); }
    else if (BI[key]) { tasks.forEach(t => { const v = BI[key].get(t); add(v ? "v:" + v : "", v ? String(v) : noneLabel, null).items.push(t); }); }
    let out = [...G.values()];
    const none = out.filter(g => g.id === "");
    out = out.filter(g => g.id !== "");
    if (out.some(g => g.id.startsWith("m:"))) out.sort((a, b) => a.id.localeCompare(b.id));
    else if (out.some(g => g.id.startsWith("v:")) && !(c.prop && (c.prop.type === "select" || c.prop.type === "multi"))) out.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    return none.concat(out);
  }
  /** Move task t from group `from` to group `to` of column key (board drag, card added in a column). */
  function applyGroup(t, key, R, from, to) {
    if (from === to || !t) return false;
    if (W.GROUPERS[key]) return W.GROUPERS[key].apply(t, from, to, R) !== false;
    const c = colDef(key, R); if (!c) return false;
    if (String(to).startsWith("m:")) { toast(IT("noDateDrop", "Cards can't be dragged between date groups. Change the date on the card.")); return false; }
    const val = String(to).startsWith("v:") ? to.slice(2) : to;
    if (c.prop) {
      const f = c.fOf(t); if (!f || typeOf(f).computed) { toast(IT("noProp", "This task's project has no {name} property.", { name: c.label })); return false; }
      if (f.type === "select") setV(t, f, to ? (optOf(f, to) ? to : (optByName(f, (optOf(c.prop, to) || {}).name || "") || {}).id || null) : null);
      else if (f.type === "multi") { let v = (getV(t, f) || []).filter(x => x !== from); if (to) v.push(optOf(f, to) ? to : (optByName(f, (optOf(c.prop, to) || {}).name || "") || {}).id); else v = []; setV(t, f, [...new Set(v.filter(Boolean))]); }
      else if (f.type === "checkbox") setV(t, f, to === "1");
      else if (f.type === "number") setV(t, f, to ? parseNum(val) : null);
      else setV(t, f, to ? val : null);
      return true;
    }
    if (key === "priority") updateTask(t.id, { priority: +to || 0 });
    else if (key === "status") { if (to === "done") completeTask(t.id); else { if (isDoneStatus(t)) reopenTask(t.id); updateTask(t.id, { status: to }); } }
    else if (key === "done") BI.done.set(t, to === "1");
    else if (key === "tags" || key === "contexts") { let v = (t[key] || []).filter(x => "v:" + x !== from); if (to) v.push(val); else v = []; updateTask(t.id, { [key]: [...new Set(v)] }); }
    else if (BI[key] && BI[key].set) { if (BI[key].kind === "date" && to) return false; BI[key].set(t, to ? val : ""); }
    else return false;
    return true;
  }

  /* ================================================================ property definitions: add, rename, retype, duplicate, delete */
  function ownerTasksAll(p) { return Object.values(S.tasks).filter(t => t.projectId === p.id); }
  /** Add a property named name of type type to project p (options, number format, rollup and formula defaults by type) and return it; the caller saves p. */
  function addField(p, name, type) {
    p.fields = fieldsOf(p).slice(); const f = { id: nid(), name: String(name || "").trim() || typeLabel(type), type: PROP_TYPES[type] ? type : "text", icon: "" };
    if (typeOf(f).options) f.options = [];
    if (type === "number") f.format = { style: "plain", decimals: "" };
    if (type === "rollup") f.rollup = { rel: (fieldsOf(p).find(x => x.type === "relation") || {}).id || "", target: "", fn: "count" };
    p.fields.push(f);
    // grid views show it automatically (gridCols) unless a view hides it
    saveProject(p); return f;
  }
  /** Convert every stored value of field f to newType, keeping what can be kept (AppFlowy: change a property's type keeping data). */
  function convertField(p, f, newType) {
    if (!PROP_TYPES[newType] || f.type === newType) return 0;
    const from = typeOf(f), to = PROP_TYPES[newType];
    const tasks = ownerTasksAll(p); const texts = new Map(); let n = 0;
    tasks.forEach(t => { const v = getV(t, f); if (isEmpty(v) && !(from.computed && v)) return; let s; try { s = from.text ? from.text(v, f, t) : String(v); } catch (e) { s = ""; }
      if (f.type === "number" && newType !== "text") s = String(v); // keep the raw number (not "1,234.00 USD") for number targets
      if (from.calc === "date" && typeof v === "number") s = msDay(v);
      texts.set(t.id, s); });
    const nf = Object.assign({}, f, { type: newType });
    if (to.options) {
      nf.options = (f.options || []).slice();
      const names = []; texts.forEach(s => String(s).split(newType === "multi" ? /\s*[,;\n]\s*/ : /\n/).map(x => x.trim()).filter(Boolean).forEach(x => names.push(x)));
      names.forEach(x => { if (!optByName(nf, x)) nf.options.push({ id: nid(), name: x.slice(0, 80), color: OPT_COLORS[(nf.options.length + 1) % OPT_COLORS.length] }); });
      if (nf.options.length > 200) nf.options = nf.options.slice(0, 200);
    }
    if (newType === "number" && !nf.format) nf.format = { style: "plain", decimals: "" };
    if (newType === "rollup" && !nf.rollup) nf.rollup = { rel: "", target: "", fn: "count" };
    Object.assign(f, nf);
    tasks.forEach(t => {
      const cf = Object.assign({}, t.cf || {}); const had = f.id in cf;
      if (to.computed) { if (had) { delete cf[f.id]; t.cf = cf; saveTask(t); } return; }
      const s = texts.get(t.id); if (s == null) { if (had) { delete cf[f.id]; t.cf = cf; saveTask(t); } return; }
      let v = null; try { v = to.parse(s, f); } catch (e) { v = null; }
      if (newType === "checkbox") v = v ? true : null;
      if (isEmpty(v)) delete cf[f.id]; else { cf[f.id] = v; n++; }
      t.cf = cf; saveTask(t);
    });
    saveProject(p); return n;
  }
  /** Copy property f of project p right after it, with each task's value copied and the copy added to the views that show f; saves the tasks. */
  function duplicateField(p, f) {
    const c = clone(f); c.id = nid(); c.name = IT("copyOf", "{name} (copy)", { name: f.name });
    p.fields = fieldsOf(p).slice(); p.fields.splice(p.fields.indexOf(f) + 1, 0, c);
    ownerTasksAll(p).forEach(t => { if (t.cf && f.id in t.cf) { t.cf = Object.assign({}, t.cf, { [c.id]: clone(t.cf[f.id]) }); saveTask(t); } });
    (p.views || []).forEach(v => { if (Array.isArray(v.cols) && v.cols.includes("cf:" + f.id)) v.cols.splice(v.cols.indexOf("cf:" + f.id) + 1, 0, "cf:" + c.id); });
    saveProject(p); return c;
  }
  /** Remove property f from project p: from its views (columns, hidden props, calculations, widths, group / sub-group / sort / card / calendar keys, form fields), from every task's values and from rollups and formulas that use it. */
  function deleteField(p, f) {
    p.fields = fieldsOf(p).filter(x => x !== f); const k = "cf:" + f.id;
    (p.views || []).forEach(v => {
      if (Array.isArray(v.cols)) v.cols = v.cols.filter(x => x !== k); if (Array.isArray(v.hiddenProps)) v.hiddenProps = v.hiddenProps.filter(x => x !== k); if (v.calcs) delete v.calcs[k]; if (v.colW) delete v.colW[k];
      if (v.groupBy === k) delete v.groupBy; if (Array.isArray(v.cardProps)) v.cardProps = v.cardProps.filter(x => x !== k); if (v.cardCover === k) v.cardCover = ""; if (v.dateProp === k) delete v.dateProp;
      if (v.chart && (v.chart.by === k || String(v.chart.metric || "").endsWith(k))) v.chart = Object.assign({}, v.chart, { by: "", metric: "count" });
      if (v.form && Array.isArray(v.form.fields)) v.form.fields = v.form.fields.filter(x => x !== k);
    });
    fieldsOf(p).forEach(x => { if (x.type === "rollup" && x.rollup && x.rollup.rel === f.id) x.rollup.rel = ""; });
    ownerTasksAll(p).forEach(t => { if (t.cf && f.id in t.cf) { const cf = Object.assign({}, t.cf); delete cf[f.id]; t.cf = cf; saveTask(t); } });
    saveProject(p);
  }
  Object.assign(W, { fieldsOf, getV, setV, fieldFor, addField, convertField, duplicateField, deleteField, groupsFor, applyGroup, fmtNum, rollupValue, colDef, textOf });
  W.get = (t, f) => getV(typeof t === "string" ? S.tasks[t] : t, f);
  W.set = (t, f, v) => setV(typeof t === "string" ? S.tasks[t] : t, f, v);

  /* ================================================================ the views, editors and dialogs: js/projects/database-ui.js */
  // The grid, board, gallery, feed, form, chart and calendar views, the property editors (drawer and cell dialog) and the property
  // manager are js/projects/database-ui.js (with js/projects/database-calendar.js), the Lazy group "database": loaded on first use
  // and prefetched when the browser is idle. Every ACT, AFTER, DRAWER_SECTIONS entry and document listener it needs is stubbed
  // here at its old place (Lazy.act; the others delegate to W._ui / W._ev once it is loaded), so registry order is unchanged.
  Lazy.group("database", { files: ["js/projects/database-ui.js", "js/projects/database-calendar.js"], eager: "idle", kb: 100, area: "projects" });
  const EV = (W._ev = {}); // DOM event handlers database-ui.js and database-calendar.js fill in: name → fn(event)
  const ev = k => e => { const f = EV[k]; if (f) f(e); };
  const LZ = "<span data-afd-lz hidden></span>"; // marks a drawer section drawn before the group loaded
  /** Whether focus is in a field (input, select, text area or editable text) inside the element sel. */
  const busy = sel => { const a = document.activeElement; return !!(a && a.closest && a.closest(sel) && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))); };
  const shown = inDrawer => [...document.querySelectorAll("[data-afd-lz]")].some(x => !!x.closest("#drawer") === inDrawer);
  const redraw = new Set();
  /** Load the "database" group, then redraw once what asked for it meanwhile ("body": a database view, "drawer": the task's
   *  properties), each only while its placeholder is still on screen and no field there has focus (so typing is never lost). → "" */
  const need = what => {
    if (!redraw.size) Lazy.use("database", () => {
      const r = new Set(redraw); redraw.clear();
      if (r.has("drawer") && S.openId && shown(true) && !busy("#drawer")) renderDrawer();
      if (r.has("body") && shown(false) && !busy("#viewBody")) renderBody();
    }).finally(() => redraw.clear());
    redraw.add(what); return "";
  };
  /* full editors (drawer, cell pop-up, PROP_TYPES.edit) */
  Lazy.act("database", "afd-set", "afd-multi", "form:afd-addopt", "afd-range", "afd-cl-tog", "afd-cl-del", "form:afd-cl-add", "afd-rel-del", "afd-rel-add", "afd-file-del", "form:afd-file-add", "afd-file-att");
  document.addEventListener("input", ev("relq")); // the relation editor's task search
  Lazy.act("database", "afd-modal-done");

  /* ================================================================ drawer: the task's properties */
  // database-ui.js draws the section; before it has loaded a project task gets a placeholder and the drawer is redrawn once it has.
  DRAWER_SECTIONS.push(t => (Lazy.loaded("database") ? W._ui.drawer(t) : t && !t.deletedAt && projOf(t) ? need("drawer") + LZ : ""));
  AFTER.push(m => { if (Lazy.loaded("database")) W._ui.mountExt(m); }); // extension types (js/ai/ai-writer.js) mount their own editors

  /* ================================================================ property manager (modal) */
  /** Open the property manager of project pid: loads database-ui.js, whose W.openProperties replaces this one. → Promise */
  const pmStub = (W.openProperties = pid => Lazy.use("database", () => { if (W.openProperties !== pmStub) W.openProperties(pid); }));
  Lazy.act("database", "afd-pm-open", "afd-pm-close", "form:afd-pm-add", "afd-pm-name", "afd-pm-icon", "afd-pm-type", "afd-pm-more", "afd-pm-dup", "afd-pm-del", "afd-pm-move", "form:afd-opt-add", "afd-opt-name", "afd-opt-color", "afd-opt-move", "afd-opt-del", "afd-fmt", "afd-rel-target", "afd-roll");

  /* ================================================================ views: toolbar pieces */
  const popOpen = name => st().pop === name;
  /** A toolbar button that opens or closes the named popover (afd-pop), with aria-expanded. */
  const popBtn = (name, label, icon) => `<button class="btn sm" data-act="afd-pop" data-v="${esc(name)}" aria-expanded="${popOpen(name)}">${icon ? ic(icon) : ""}${esc(label)}</button>`;
  ACT["afd-pop"] = (el, e) => { e.stopPropagation(); st().pop = popOpen(el.dataset.v) ? null : el.dataset.v; renderBody(); };
  document.addEventListener("click", e => { if (!st().pop || (e.target.closest && e.target.closest(".afd-popwrap"))) return; st().pop = null; scheduleRender(); }, true);
  const viewOf = el => { const c = PU().ctxOf && PU().ctxOf(el); return c && c.view ? c : null; };
  /** Change the view the element belongs to with fn(view, ctx), blurring a text control first, then save it. */
  const vset = (el, fn) => { const c = viewOf(el); if (!c) return; if (el && el.blur && /^(SELECT|INPUT|TEXTAREA)$/.test(el.tagName) && el.type !== "checkbox") el.blur(); fn(c.view, c); c.save(); };
  /** The Properties button of a project's database toolbar (opens the property manager); "" for read-only or non-project views. */
  const propsBtn = R => (R.kind === "project" && !R.ro ? `<button class="btn sm" data-act="afd-pm-open" data-v="${esc(R.o.id)}">${ic("sliders") || ic("edit")}${esc(IT("props", "Properties"))}</button>` : "");
  /** The "Group by" select for view v (afd-groupby), with an optional "none" option first. */
  function groupSelect(R, v, withNone) {
    return `<label class="lbl afd-lbl">${esc(IT("groupBy", "Group by"))}<select class="ctl sm" data-act-change="afd-groupby" aria-label="${esc(IT("groupBy", "Group by"))}">${withNone ? `<option value="">${esc(withNone)}</option>` : ""}${groupables(R).map(([k, l]) => `<option value="${esc(k)}" ${gkey(R, v) === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  }
  ACT["afd-groupby"] = el => vset(el, v => { v.groupBy = el.value; if (v.subGroupBy === el.value) delete v.subGroupBy; }); // "" = no grouping (unset = the default, see gkey)
  const CARD_BUILTIN = ["due", "priority", "tags", "assignee", "start", "estimate", "percent", "status"];
  /** The Card properties popover for a board / gallery view: default or chosen properties, the cover (none, first image, a files property) and fit. */
  function cardPicker(R, v) {
    const keys = CARD_BUILTIN.concat(ownerFields(R).map(f => "cf:" + f.id)); const on = Array.isArray(v.cardProps) ? v.cardProps : null;
    const files = ownerFields(R).filter(f => f.type === "files");
    const inner = `<div class="afd-pop" role="dialog" aria-label="${esc(IT("cardProps", "Card properties"))}"><label class="switch"><input type="checkbox" data-act-change="afd-card-default" ${on ? "" : "checked"}><span>${esc(IT("cardDefault", "Show the standard chips"))}</span></label>
      ${on ? `<div class="afd-colpick">${keys.map(k => { const c = colDef(k, R); return c ? `<label><input type="checkbox" data-act-change="afd-card-prop" data-v="${esc(k)}" ${on.includes(k) ? "checked" : ""}> ${esc(c.label)}</label>` : ""; }).join("")}</div>` : ""}
      <label class="lbl">${esc(IT("cover", "Card cover"))}<select class="ctl sm" data-act-change="afd-card-cover"><option value="">${esc(IT("coverNone", "Task cover only"))}</option><option value="att" ${v.cardCover === "att" ? "selected" : ""}>${esc(IT("coverAtt", "First image attachment"))}</option>${files.map(f => `<option value="cf:${esc(f.id)}" ${v.cardCover === "cf:" + f.id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></label></div>`;
    return `<span class="afd-popwrap">${popBtn("cards:" + v.id, IT("cardProps", "Card properties"), "board")}${popOpen("cards:" + v.id) ? inner : ""}</span>`;
  }
  ACT["afd-card-default"] = el => vset(el, v => { if (el.checked) delete v.cardProps; else v.cardProps = ["due", "priority", "tags"]; });
  ACT["afd-card-prop"] = el => vset(el, v => { const a = (v.cardProps || []).filter(k => k !== el.dataset.v); if (el.checked) a.push(el.dataset.v); v.cardProps = a; });
  ACT["afd-card-cover"] = el => vset(el, v => { v.cardCover = el.value; });
  /** The cover image src of task t's card in view v (first image attachment, or the first image of a files property); "" for none. */
  function coverOf(t, v) {
    const isImg = a => /^image\//.test(a.type || "") || /\.(png|jpe?g|gif|webp|svg|avif)(\?|$)/i.test(a.name || a.url || "");
    let src = "";
    if (v.cardCover === "att") { const a = (t.attachments || []).find(isImg); if (a) src = typeof attSrc === "function" ? attSrc(a, t) : "/_blob/" + a.id; }
    else if (String(v.cardCover || "").startsWith("cf:")) { const f = fieldFor(t, v.cardCover, null); const x = f && (getV(t, f) || []).find(isImg); if (x) src = fileHref(t, x); }
    return src;
  }
  /** The property chips of a card: each chosen column's HTML, skipping empty values and unticked checkboxes. */
  function cardPropsHTML(t, v, R) {
    return (v.cardProps || []).map(k => { const c = colDef(k, R); if (!c) return ""; const h = c.html(t); if (!h || (c.kind === "check" && !c.raw(t))) return ""; return `<span class="afd-cprop" title="${esc(c.label)}">${c.prop ? `<span class="afd-cplab">${esc(c.label)}</span>` : ""}${h}</span>`; }).filter(Boolean).join("");
  }
  /** The tasks view v shows: its filter (with the owner's includeNulls), no archived cancelled tasks, and subtasks only when the view shows them. */
  const viewTasks = (R, v, tasks) => tasks.filter(PU().fCompile(v.filter, R.o.includeNulls).test).filter(t => (t.status !== "archived" || !t.cancelled) && (v.showSub !== false || !Engine.parentOf(t, S.tasks)));
  /** Order inside a group (Plane "Order by"): manual (drag order), or a field (v.orderBy = {by, dir}). */
  const ORDER = { created: t => t.createdAt || null, updated: t => t.updatedAt || null, start: t => t.start || null, due: t => t.due || null, priority: t => t.priority || null, title: t => (t.title || "").toLowerCase() };
  /** The comparator for cards inside a group: by v.orderBy (created, updated, priority, urgency… with its direction) or the view's manual order. */
  const orderCmp = v => { const o = v.orderBy; return o && ORDER[o.by] && PU().cmpBy ? PU().cmpBy([[ORDER[o.by], o.dir || (o.by === "priority" || o.by === "created" || o.by === "updated" || o.by === "urgency" ? "desc" : "asc")]]) : PU().manualCmp(v.id); };
  W.ORDER = ORDER; W.orderCmp = orderCmp; W.viewTasks = viewTasks;

  /* ================================================================ Grid (table view): columns and row order (shared with the office export) */
  const DEF_COLS = () => (PU().DEFAULT_COLS || ["done", "title", "priority", "tags", "due"]).slice();
  /** Visible grid columns: the view's own list, then (in a project) every property not hidden in this view, so new properties show up. */
  const gridCols = (R, v) => { const base = (Array.isArray(v.cols) && v.cols.length ? v.cols : DEF_COLS()).filter(k => colDef(k, R)); if (R.kind !== "project") return base; const hid = v.hiddenProps || []; return base.concat(fieldsOf(R.o).map(f => "cf:" + f.id).filter(k => !base.includes(k) && !hid.includes(k))); };
  /** Sort grid rows by the view's sort keys (blanks last, each key's direction), else done last and the manual / default order. */
  function sortRows(rows, cols, sort, R, v) {
    if (!sort.length) return rows.sort((a, b) => isDoneStatus(a) - isDoneStatus(b) || (R.kind === "project" ? PU().manualCmp(v.id)(a, b) : byDefault(a, b)));
    const cs = sort.map(([k, d]) => [colDef(k, R), d]).filter(x => x[0]);
    const blank = x => x == null || x === "" || (Array.isArray(x) && !x.length);
    return rows.sort((a, b) => {
      for (const [c, dir] of cs) {
        let x, y, r;
        if (c.builtin) { x = c.sortVal(a); y = c.sortVal(b); } else { x = c.raw(a); y = c.raw(b); }
        if (blank(x) || blank(y)) { if (blank(x) !== blank(y)) return blank(x) ? 1 : -1; continue; }
        if (c.builtin) r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
        else { const fa = c.fOf(a) || c.prop; try { r = typeOf(fa).compare(x, y, fa); } catch (e) { r = 0; } }
        if (r) return dir === "desc" ? -r : r;
      }
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
  }

  const ui0 = () => (S.ui.pj = S.ui.pj || {});
  Lazy.act("database", "afd-selall", "afd-noop");
  ACT["afd-gtwist"] = el => { S.ui.expanded[el.dataset.v] = S.ui.expanded[el.dataset.v] === false; renderBody(); };
  // column picker and sort keep project-pages.js's action names (pj-tcol, pj-tsort); database-ui.js extends them to properties
  Lazy.act("database", "afd-calc", "afd-colmove", "pj-tcol", "pj-tsort", "afd-csv");
  W.gridCSV = el => ACT["afd-csv"](el);
  Lazy.act("database", "afd-xlsx");
  /** Office exports (js/notes/office-export.js, CONTRACT.md "Office exports"): one TrellisDocModel sheet spec per view of an owner, with
      the view's columns, filter and sort as shown and typed values (numbers, check boxes, dates; labels for status / priority).
      opts.views (default: the owner's views), opts.tasks (default: the owner's tasks). */
  const SHEET_TYPE = { number: "number", check: "bool", date: "date" };
  /** A cell's value for spreadsheet export: booleans, numbers, ISO dates and plain text by column kind; null for empty. */
  function sheetValue(t, c) {
    const raw = c.raw(t);
    if (c.kind === "check") return !!raw;
    if (c.kind === "number" && c.key !== "priority") { const n = typeof raw === "number" ? raw : parseNum(raw); return n == null || isNaN(n) ? null : n; }
    if (c.kind === "date") { if (typeof raw === "number") return msDay(raw) || null; if (typeof raw === "string") return raw || null; return colTextR(t, c) || null; }
    return colTextR(t, c);
  }
  W.sheetSpec = (kind, o, opts = {}) => {
    const R = { kind, o }; const all = opts.tasks || (PU().ownerTasks ? PU().ownerTasks(kind, o) : []);
    const views = opts.views || (o.views && o.views.length ? o.views : [{ id: "all", kind: "table", title: o.name }]);
    return views.map(v => {
      const cols = gridCols(R, v).map(k => colDef(k, R)).filter(Boolean);
      const rows = sortRows(viewTasks(R, v, all), cols, Array.isArray(v.sort) ? v.sort.filter(x => colDef(x[0], R)) : [], R, v);
      const type = c => (c.key === "priority" || c.key === "status" ? "text" : SHEET_TYPE[c.kind] || "text");
      return { name: v.title || o.name || "", filter: true, columns: cols.map(c => ({ label: c.label, type: type(c), px: +((v.colW || {})[c.key]) || 0 })), rows: rows.map(t => cols.map(c => sheetValue(t, c))) };
    });
  };
  /* --- grid cell interaction, column drag to reorder and drag edge to resize (database-ui.js) --- */
  Lazy.act("database", "afd-cell");
  AFTER.push(m => { if (Lazy.loaded("database")) W._ui.afterGrid(m); }); // focus the inline editor / the cell under the cursor
  document.addEventListener("focusin", ev("focusin"));
  document.addEventListener("focusout", ev("focusout"));
  document.addEventListener("change", ev("change"));
  document.addEventListener("keydown", ev("keydown"), true);
  document.addEventListener("dragstart", ev("colDragstart"));
  document.addEventListener("dragover", ev("colDragover"));
  document.addEventListener("drop", ev("colDrop"));
  document.addEventListener("dragend", ev("colDragend"));
  document.addEventListener("pointerdown", ev("colResize"));

  /* ================================================================ Board grouped by a property */
  /** Groups of a view, without empty ones when the view hides them (Plane "Show empty groups" off). */
  const shownGroups = (key, list, R, v) => { const g = groupsFor(key, list, R) || []; return v.showEmpty === false ? g.filter(x => x.items.length) : g; };
  Lazy.act("database", "form:afd-kb-add");
  document.addEventListener("dragstart", ev("cardDragstart")); // board cards and calendar chips (database-ui.js)
  document.addEventListener("dragover", ev("cardDragover"));
  document.addEventListener("drop", ev("cardDrop"));
  document.addEventListener("dragend", ev("cardDragend"));
  /* bucket boards (project-pages.js) keep their renderer; chosen card properties and the cover are added after render */
  AFTER.push(m => {
    if (!m || (m.kind !== "project" && m.kind !== "savedfilter")) return;
    document.querySelectorAll("#viewBody .pv-kanban[data-pv]").forEach(root => {
      const c = PU().ctxOf(root); if (!c || !c.view || gkey({ kind: c.kind, o: c.o }, c.view)) return; const v = c.view; const R = { kind: c.kind, o: c.o };
      if (!Array.isArray(v.cardProps) && !v.cardCover) return;
      root.querySelectorAll(".kb-card[data-kb-card]").forEach(card => {
        const t = S.tasks[card.dataset.kbCard]; if (!t || card.dataset.afd) return; card.dataset.afd = "1";
        if (Array.isArray(v.cardProps)) { const meta = card.querySelector(".row-meta"); const h = cardPropsHTML(t, v, R); if (meta) meta.remove(); if (h) card.insertAdjacentHTML("beforeend", `<div class="row-meta afd-cprops">${h}</div>`); }
        const src = coverOf(t, v); if (src && !card.querySelector(".kb-cover")) card.insertAdjacentHTML("afterbegin", `<img class="kb-cover" src="${esc(src)}" alt="">`);
      });
    });
  });
  /* bucket columns can carry a colour (AppFlowy board column colours) */
  BUCKET_MENU.push((R, v, b) => (R.ro ? "" : `<div class="afd-bcolors" role="group" aria-label="${esc(IT("colColor", "Column colour"))}"><span class="lbl">${esc(IT("colColor", "Column colour"))}</span>${["", ...OPT_COLORS.slice(1)].map(c => `<button class="afd-bsw ${(b.color || "") === c ? "on" : ""}" data-act="afd-bcolor" data-v="${esc(b.id)}" data-c="${esc(c)}" style="background:${c || "var(--surface-2)"}" aria-label="${esc(c ? IT("colorN", "Colour {c}", { c }) : IT("colorNone", "No colour"))}"></button>`).join("")}</div>`));
  ACT["afd-bcolor"] = el => vset(el, v => { const b = (v.buckets || []).find(x => x.id === el.dataset.v); if (b) { if (el.dataset.c) b.color = el.dataset.c; else delete b.color; } ui0().pop = null; });
  AFTER.push(() => document.querySelectorAll("#viewBody .pv-kanban[data-pv] .kb-col[data-bucket]").forEach(col => { const c = PU().ctxOf(col); const b = c && c.view && (c.view.buckets || []).find(x => x.id === col.dataset.bucket); if (b && b.color) { col.style.setProperty("--gc", b.color); col.classList.add("afd-colored"); } }));

  /* ================================================================ List grouped by a property */
  function groupedListHTML(R, v, tasks) {
    const key0 = gkey(R, v), sub = v.subGroupBy && v.subGroupBy !== key0 && canGroup(v.subGroupBy, R) ? v.subGroupBy : "";
    const shown = viewTasks(R, v, tasks); const isP = R.kind === "project"; const cmp = v.orderBy ? orderCmp(v) : byDefault;
    const rowOpts = t => ({ noProject: isP, extra: W.rowProps ? W.rowProps(t, R, v) : "" });
    const level = (key, list, pre, depth) => shownGroups(key, list, R, v).map(g => {
      const k = pre + g.id; const col = S.ui.expanded[k] === false;
      const inner = depth === 0 && sub ? `<div class="afd-subgroups">${level(sub, g.items, k + "~", 1)}</div>` : `${listOpen(esc(g.label))}${nestedRowsHTML(g.items.slice().sort(cmp), rowOpts)}</div>`;
      return `<div class="group ${depth ? "afd-subg" : ""}" data-afd-lgroup="${esc(g.id)}"><div class="group-h"><button class="twisty ${col ? "" : "open"}" data-act="afd-gtwist" data-v="${esc(k)}" aria-label="${esc(IT("toggleGroup", "Show or hide {name}", { name: g.label }))}">${ic("arrowr")}</button>${W.groupIcon ? W.groupIcon(g) : g.color ? `<span class="afd-gdot" style="background:${esc(safeColor(g.color))}"></span>` : ""}<span>${esc(g.label)}</span><span class="n">${g.items.length}</span></div>${col ? "" : inner}</div>`;
    }).join("");
    return `<div class="pj-list afd-glist">${level(key0, shown, "afdg-" + v.id + "-", 0) || emptyHTML("list", IT("noRowsT", "Nothing here"), IT("noRows", "No tasks to show."))}</div>`;
  }
  /* ================================================================ Gallery, Feed, Form, Chart, Calendar (database-ui.js) */
  // a Feed post stays here: js/core/render-fixes.js wraps this handler at start-up (the body re-renders while the post box keeps focus)
  ACT["form:afd-feed-add"] = form => { const c = viewOf(form); const text = form.t.value.trim(); if (!c || c.ro || c.kind !== "project" || !text) return; const t = createTask({ title: text, notes: form.n.value.trim(), projectId: c.o.id, status: "next" }); form.t.value = ""; form.n.value = ""; toast(IT("posted", "Posted “{name}”", { name: t.title })); };
  Lazy.act("database", "afd-form-edit", "afd-form-again", "afd-form-meta", "afd-form-field", "form:afd-form-submit", "afd-chart", "afd-chart-sel");

  /* calendar view: chooses its date property and can hide weekends (the settings bar is shared with js/projects/project-views.js's calendar) */
  /* calendar view: chooses its date property and can hide weekends */
  function dateProps(R) { return [["", IT("calAuto", "Automatic (due, planned or start)")], ["due", biLabel("due")], ["start", biLabel("start")], ["end", biLabel("end")], ["planned", IT("planned", "Planned")]].concat(ownerFields(R).filter(f => f.type === "date" || f.type === "daterange").map(f => ["cf:" + f.id, f.name])); }
  /** The calendar view's settings: date property, hide weekends, and the colour by property. */
  function calSettingsHTML(R, v) {
    const key = v.dateProp && (BI[v.dateProp] || colDef(v.dateProp, R)) ? v.dateProp : "";
    return `<label class="lbl afd-lbl">${esc(IT("calDate", "Date property"))}<select class="ctl sm" data-act-change="afd-cal-prop" aria-label="${esc(IT("calDate", "Date property"))}">${dateProps(R).map(([k, l]) => `<option value="${esc(k)}" ${key === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="switch afd-lbl"><input type="checkbox" data-act-change="afd-cal-weekends" ${v.hideWeekends ? "checked" : ""}><span>${esc(IT("hideWeekends", "Hide weekends"))}</span></label>`;
  }
  Lazy.act("database", "afd-cal-nav");
  ACT["afd-cal-prop"] = el => vset(el, v => { v.dateProp = el.value; });
  ACT["afd-cal-weekends"] = el => vset(el, v => { v.hideWeekends = el.checked; });
  /* ================================================================ hook into project-pages.js */
  const NEW_KINDS = [["gallery", () => IT("k.gallery", "Gallery")], ["feed", () => IT("k.feed", "Feed")], ["form", () => IT("k.form", "Form")], ["chart", () => IT("k.chart", "Chart")]];
  /** Name the database view kinds (gallery, feed, form, chart, calendar…) in project pages' view kind list, adding the ones it lacks. */
  function addKinds() { const K = PU().KINDS; if (!Array.isArray(K)) return; NEW_KINDS.forEach(([k, l]) => { const e = K.find(x => x[0] === k); if (e) e[1] = l(); else K.push([k, l()]); }); }
  addKinds();
  window.PROJECT_WIDE_KINDS = ["gallery", "chart", "calendar"];
  Object.assign(ICONS, {
    gallery: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="13" width="7.5" height="7.5" rx="1.5"/>',
    feed: '<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/>',
    form: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
    calendar: ICONS.cal || "",
  });
  const UI_KINDS = ["table", "kanban", "gallery", "feed", "form", "chart", "calendar"]; // drawn by database-ui.js (kanban: grouped by a property)
  /** project-pages.js's view hook: list views (plain or grouped) and plain boards here, the grid, a board grouped by a property,
   *  gallery, feed, form, chart and calendar by database-ui.js (the first one loads it: "Loading…", then the view redraws);
   *  null for kinds it doesn't draw. An error shows as a banner. */
  window.PROJECT_VIEW_EXT = (R, v, tasks) => {
    try {
      const pre = (v.kind === "kanban" || v.kind === "list") ? `<div class="filters afd-bar afd-vbar">${groupSelect(R, v, v.kind === "kanban" ? IT("noGroupBoard", "Board columns") : IT("noGroupList", "Sections"))}${v.kind === "kanban" ? cardPicker(R, v) : ""}${propsBtn(R)}</div>` : "";
      const gk = gkey(R, v);
      if (v.kind === "kanban" && !canGroup(gk, R)) return pre + PU().kanbanHTML(R, v, tasks);
      if (v.kind === "list" && canGroup(gk, R)) return pre + groupedListHTML(R, v, tasks);
      if (v.kind === "list") return pre + PU().listViewHTML(R, v, tasks);
      if (!UI_KINDS.includes(v.kind)) return null;
      if (Lazy.loaded("database")) return W._ui.view(R, v, tasks, pre);
      return pre + need("body") + `<p class="muted" role="status" data-afd-lz>${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
    } catch (e) { console.error(e); return `<div class="banner">${esc(IT("viewError", "This view couldn't be shown: {msg}", { msg: String(e.message || e) }))}</div>`; }
    return null;
  };
  // js/projects/project-views.js draws project calendar views itself (before js/projects/project-pages.js); keep its bar and use the calendar above
  {
    Layers.add("body:project", (a, inner) => {
      const m = a[0]; const html = inner(a); const p = S.projects[m.pid]; if (!p || typeof html !== "string") return html;
      const v = (p.views || []).find(x => x.id === p.viewId) || (p.views || [])[0];
      if (!v || v.kind !== "calendar" || p.noteList) return html;
      const i = html.indexOf('<div class="vx-pcal">'); if (i < 0) return html;
      // default settings: keep js/projects/project-views.js's calendar and add the settings above it; otherwise draw the calendar here
      if (!v.dateProp && !v.hideWeekends && !(W.viewFiltered && W.viewFiltered(v))) return html.slice(0, i) + `<div class="filters afd-bar afd-calset" data-pv data-ok="project" data-oid="${esc(p.id)}" data-vid="${esc(v.id)}">${calSettingsHTML({ kind: "project", o: p }, v)}</div>` + html.slice(i);
      return html.slice(0, i) + window.projectViewHTML(Object.assign({ kind: "project" }, p), v, PU().ownerTasks("project", p));
    });
  }

  /* ================================================================ filters and search see properties */
  const CF_RE = /\b(?:cf|prop)\.(?:"([^"]+)"|([\p{L}\p{N}_-]+))\s*(!=|>=|<=|=|>|<|(?<=\s)like(?=\s)|(?<=\s)is\s+not(?=\s)|(?<=\s)is(?=\s))\s*(?!\s)("[^"]*"|(?:[^&|)\s]|\s+(?=[^&|)\s]))*)\s*(?=&&|\|\||\)|$)/giu; // value: up to the trailing blanks
  /** Every project property whose name matches name (case-insensitive; "_" may stand for a space), for queries across projects. */
  const allFieldsByName = name => { const n = lc(name), n2 = n.replace(/_/g, " "); const out = []; Object.values(S.projects).forEach(p => fieldsOf(p).forEach(f => { if (lc(f.name) === n || lc(f.name) === n2) out.push(f); })); return out; };
  /** Compile one property condition of a filter query (name op value: =, !=, <, >, contains, is empty …) into a test on tasks, with an error for an unknown property. */
  function cfCond(name, op, raw, ctx) {
    op = op.trim().toLowerCase(); let val = String(raw || "").trim().replace(/^"(.*)"$/, "$1"); const n = lc(name), n2 = n.replace(/_/g, " ");
    if (op === "is") op = "="; if (op === "is not") op = "!=";
    const known = allFieldsByName(name); const error = known.length ? null : IT("unknownProp", "Unknown property '{name}'.", { name });
    const wantEmpty = /^(empty|null|none)$/i.test(val);
    const toDay = s => { if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); try { const d = Filter.dateMath(s, (ctx && ctx.now) || new Date(), (ctx && ctx.weekStart) || 1); return d ? ymd(d) : null; } catch (e) { return null; } };
    const like = s => Filter.wildcard(s, "%", "_"); // SQL LIKE without a RegExp from user text (js/core/parse.js)
    const cmp = (a, b) => (op === "=" ? a === b : op === "!=" ? a !== b : op === ">" ? a > b : op === ">=" ? a >= b : op === "<" ? a < b : a <= b);
    const fn = t => {
      const f = fieldsOf(projOf(t)).find(x => lc(x.name) === n || lc(x.name) === n2); const v = f ? getV(t, f) : null;
      if (wantEmpty) return (op === "!=") !== isEmpty(v);
      if (!f) return op === "!=";
      const d = typeOf(f);
      if (f.type === "checkbox") { const want = /^(true|yes|1|checked)$/i.test(val); return (op === "!=") !== (!!v === want); }
      if (d.calc === "number" && typeof v !== "string") { const b = parseNum(val); if (b == null || v == null || v === "") return op === "!="; return cmp(+v, b); }
      if (d.calc === "date") { const b = toDay(val); const a = typeof v === "number" ? msDay(v) : v && typeof v === "object" ? (v.start || "").slice(0, 10) : String(v || "").slice(0, 10); if (!a || !b) return op === "!="; return cmp(a, b); }
      if (Array.isArray(v) || f.type === "multi") { const items = String(textOf(t, f)).split(/\s*,\s*|;\s*/).map(lc).filter(Boolean); const hit = op === "like" ? items.some(x => like(val).test(x)) : items.includes(lc(val)); return op === "!=" ? !hit : op === "like" || op === "=" ? hit : false; }
      const a = lc(textOf(t, f));
      if (op === "like") return like(val.includes("%") ? val : "%" + val + "%").test(a);
      return cmp(a, lc(val));
    };
    return { fn, error };
  }
  const isPlain = q => /^[\p{L}\p{N}\s'’.\-_/]+$/u.test(q) && !/^\s*$/.test(q);
  function cfText(t) { return fieldsOf(projOf(t)).map(f => textOf(t, f)).filter(Boolean).join(" "); }
  /** Filter.compile with property conditions: each name-op-value term becomes a placeholder label the original compiler parses, then its test is applied; plain queries go straight through. */
  function withCf(orig, q, ctx) {
    q = String(q == null ? "" : q); const conds = [];
    const q2 = q.replace(CF_RE, (m, qn, wn, op, val) => { conds.push(cfCond(qn || wn, op, val, ctx)); return `labels in afdq${conds.length - 1}z`; });
    const plain = !conds.length && isPlain(q);
    if (!conds.length && !plain) return orig(q, ctx);
    const r = orig(q2, ctx); const test = r.test;
    const errors = (r.errors || []).concat(conds.map(c => c.error).filter(Boolean));
    return Object.assign({}, r, { errors, test: t => {
      if (!t) return test(t); const hasCf = t.cf && Object.keys(t.cf).length;
      if (!conds.length && !hasCf) return test(t);
      const aug = Object.assign({}, t);
      if (conds.length) aug.tags = (t.tags || []).concat(conds.map((c, i) => { try { return c.fn(t) ? "afdq" + i + "z" : null; } catch (e) { return null; } }).filter(Boolean));
      if (plain && hasCf) aug.notes = (t.notes || "") + "\n" + cfText(t);
      return test(aug);
    } });
  }
  if (typeof Filter !== "undefined" && Filter && !Filter.__afd) {
    const oc = Filter.compile, os = Filter.search;
    Filter.compile = (q, ctx) => withCf(oc, q, ctx);
    if (os) Filter.search = (q, ctx) => withCf(os, q, ctx);
    Filter.validate = (q, ctx) => Filter.compile(q, ctx).errors;
    Filter.__afd = true;
  }
  W.cfText = cfText;

  /* ================================================================ styles (database-ui.js appends the views' rules to the same element: W._h.css) */
  addStyle(`
  .afd-bar{gap:8px;flex-wrap:wrap;align-items:center}
  .afd-lbl{display:inline-flex;align-items:center;gap:6px;font-size:12.5px}
  .afd-popwrap{position:relative;display:inline-block}
  .afd-pop{position:absolute;z-index:30;top:calc(100% + 4px);left:0;min-width:240px;max-width:min(340px,86vw);max-height:60vh;overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:10px;display:flex;flex-direction:column;gap:8px}
  .afd-colpick{display:flex;flex-direction:column;gap:4px}
  .afd-colpick label{display:flex;gap:6px;align-items:center;font-size:13px}
  .afd-opt{display:inline-block;padding:0 7px;border-radius:999px;font-size:12px;line-height:19px;background:color-mix(in srgb,var(--oc) 22%,transparent);border:1px solid color-mix(in srgb,var(--oc) 55%,transparent);color:var(--fg);white-space:nowrap;margin:1px 0}
  .afd-cb{display:inline-flex;width:16px;height:16px;border:1.5px solid var(--muted);border-radius:4px;align-items:center;justify-content:center;vertical-align:middle}
  .afd-cb.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}.afd-cb .i{width:12px;height:12px}
  .afd-num{font-variant-numeric:tabular-nums}
  .afd-person,.afd-file,.afd-relchip{display:inline-flex;align-items:center;gap:3px;font-size:12.5px}
  .afd-relchip{background:var(--surface-2);border:1px solid var(--line);border-radius:6px;padding:0 5px;color:var(--fg);cursor:pointer}
  .afd-person .i,.afd-file .i,.afd-relchip .i{width:12px;height:12px}
  .afd-gdot{display:inline-block;width:9px;height:9px;border-radius:50%;margin:0 6px 0 2px;vertical-align:middle}
  .afd-clp{display:inline-flex;align-items:center;font-size:12px}
  .afd-drawer{margin-top:12px}
  .afd-dhead{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .afd-dhead .btn{text-transform:none;letter-spacing:0}
  .afd-dprops{display:grid;grid-template-columns:minmax(90px,140px) minmax(0,1fr);gap:8px 10px;align-items:center}
  .afd-dlab{font-size:13px;color:var(--muted);overflow-wrap:anywhere}
  .afd-dval{min-width:0}.afd-dval .ctl{max-width:100%}
  @media (max-width:520px){.afd-dprops{grid-template-columns:minmax(0,1fr)}.afd-dlab{margin-bottom:-4px}}
  .afd-mopt{display:inline-flex;align-items:center;gap:4px;padding:1px 8px 1px 4px;border-radius:999px;border:1px solid color-mix(in srgb,var(--oc) 55%,transparent);background:color-mix(in srgb,var(--oc) 14%,transparent);font-size:12.5px;cursor:pointer}
  .afd-filechip{display:inline-flex;align-items:center;gap:2px;background:var(--surface-2);border:1px solid var(--line);border-radius:6px;padding:0 2px 0 6px}
  .afd-kbcol,.kb-col.afd-colored{border-top:3px solid var(--gc,var(--line))}
  .afd-cprops{display:flex;flex-wrap:wrap;gap:4px 8px}
  .afd-cprop{display:inline-flex;align-items:center;gap:4px;font-size:12px}
  .afd-cplab{color:var(--muted);font-size:11px}
  .afd-bcolors{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:4px 6px}
  .afd-bsw{width:18px;height:18px;border-radius:5px;border:1px solid var(--line);cursor:pointer}.afd-bsw.on{outline:2px solid var(--fg);outline-offset:1px}
  .afd-glist .group-h{display:flex;align-items:center;gap:4px}
  `);
  const CSS_EL = document.head.lastElementChild; // the element just added (addStyle appends to <head>)

  /* ================================================================ script order note: js/ai/ai-writer.js (D) may register types after this */
  W.PROP_TYPES = PROP_TYPES; W.typeLabel = typeLabel;
  /* js/projects/database-calendar.js (in the group): chip drag in the database calendar; its old start-up place came after this */
  AFTER.push(m => { const f = EV.calAfter; if (f) f(m); });
  window.addEventListener("click", ev("calClick"), true);
  document.addEventListener("pointerdown", ev("calDown"));
  // The closure helpers database-ui.js uses (not an API: other files use the AFDB members above).
  W._h = { IT, PU, st, OPT_COLORS, SERIES, nid, isEmpty, msDay, fieldsOf, projOf, typeOf, fieldFor, getV, setV, optOf, optByName, fmtNum, parseNum, fmtD, safeUrl, taskTitle, pl, fileHref, numAgg, typeLabel,
    PRIOS, BI, biLabel, ownerFields, colDef, colTextR, groupables, gkey, canGroup, groupsFor, applyGroup, ownerTasksAll, addField, convertField, duplicateField, deleteField,
    viewOf, vset, propsBtn, groupSelect, cardPicker, coverOf, cardPropsHTML, viewTasks, orderCmp, gridCols, sortRows, ui0, shownGroups, calSettingsHTML, css: CSS_EL };
})();
if (typeof module !== "undefined") module.exports = { PROP_TYPES };