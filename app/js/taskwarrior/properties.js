/* Taskwarrior gap wave B, item 5: global properties (Taskwarrior UDAs; audit rows 23, 26, 28, 31; prefix twp, strings
 * twb.p.*). Clean-room from taskrc(5) "uda.*": type, label, values, default, indicator, colours.
 * One system with the property library (js/objects/objects.js, lib/objmodel.js), no parallel store:
 *   - a library property record (otype "prop") with `global: true` is added to every project's fields with the same id
 *     (so project tables, the property panel, the Display menu, cf.<Name> filters and saved-filter columns all have it),
 *     and tasks without a project get it in the task panel;
 *   - `def`: the value a new task gets unless it sets one (Taskwarrior uda.X.default); `indicator`: a short mark shown on
 *     rows that have a value, in the value's colour (uda.X.indicator, colour per value); options are the allowed values
 *     (uda.X.values, sort in list order);
 *   - types: text (string), number (numeric), date, duration (new PROP_TYPES entry: minutes, typed as 1h30m / PT1H30M),
 *     select (list of values);
 *   - filters: `name:value`, `name:` (no value) and comparisons `name > 3`, `name <= 2h`, `name = high` in every filter and
 *     saved filter; sorting: one entry per global property in every list's Sort menu; urgency per property (value)
 *     coefficients read them (urgency.js).
 * Settings → General → Global properties defines them. API: TWP = {globals(), valueOf(task, prop), textOf(task, prop),
 * define(o), update(id, patch), ensure()}. Tests: test/objmodel.test.js TWP-xx, test/taskwarrior-b.smoke.js TWB-2x. */
"use strict";
const TWP = (() => {
  if (!globalThis.document) return {};
  const M = ObjModel, A = AFDB;
  const T = (k, fb, v) => LX("twb.p." + k, fb, v);
  const COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#6250d6", "#e34948", "#8a8a85"];
  const TYPES = ["text", "number", "date", "duration", "select"];

  /* ---------------------------------------------------------------- the duration type */
  A.registerType("duration", { label: () => T("tDuration", "Duration"), icon: "⧗", inline: "text", calc: "number", group: true,
    parse: s => M.parseDuration(s), compare: (a, b) => (+a || 0) - (+b || 0), text: v => M.fmtDuration(v),
    render: (t, f) => esc(M.fmtDuration(A.getV(t, f))) });

  /* ---------------------------------------------------------------- the global properties */
  /* the global properties, kept until a page or the settings change (rows, filters and sorts read them often) */
  let memo = null;
  Store.on("change", cs => { if (cs.ops.some(o => o.coll === "pages" || o.coll === "settings" || o.kind === "replace")) memo = null; }, Store.PRIO.INTERCEPT);
  const wsKey = () => (OrgWs.multi() ? OrgWs.active() : "");
  /** The global property records of the current workspace (memoised per workspace). */
  function recs() {
    const k = wsKey(); if (memo && memo.k === k) return memo.recs;
    const r = M.globalProps(Object.values(Store.all("pages")).filter(x => x && x.otype === "prop" && (!k || (x.workspaceId || "default") === k)));
    memo = { k, recs: r, fields: null }; return r;
  }
  const globals = () => { const r = recs(); if (!memo.fields) memo.fields = r.map(x => OM.asField(x)); return memo.fields; };
  const rec = id => { const r = Store.get("pages", id); return r && r.otype === "prop" ? r : null; };
  const valueOf = (t, f) => (t && t.cf ? t.cf[f.id] : undefined);
  const has = v => !(v == null || v === "" || (Array.isArray(v) && !v.length));
  const optName = (f, id) => ((f.options || []).find(o => o.id === id) || {}).name || "";
  const textOf = (t, f) => { const v = valueOf(t, f); if (!has(v)) return ""; try { return A.textOf(t, f); } catch (e) { return String(v); } };
  /** Every project carries each global property (the same id), so every project view and filter sees it. The copies are
   *  marked twpGlobal (round 3). */
  /* Round 3 (bug 9): a global property deleted from the library (its record trashed) is gone everywhere at once: its
     project copies stop counting as project properties (formerGlobal, read by +ORPHAN and the Properties report) and
     ensure() takes them out of the projects. The values stay on the tasks (orphan values, listed by the report and
     found by +ORPHAN); restoring the property from the Trash brings the copies, and so the values, back. */
  const formerGlobal = id => { const r = Store.get("pages", id); return !!r && r.otype === "prop" && !!r.deletedAt && !!r.global; };
  /** Add each global property to every project that lacks it (with its default). → how many projects changed */
  function ensure() {
    if (!S.ready) return 0; const gs = globals(); let n = 0;
    Object.values(S.projects).forEach(p => {
      if (!p || p.deletedAt) return; const fs0 = Array.isArray(p.fields) ? p.fields : [];
      const fs = fs0.filter(f => !(f && formerGlobal(f.id))); const miss = gs.filter(g => !fs.some(f => f.id === g.id));
      if (!miss.length && fs.length === fs0.length) return;
      p.fields = fs.concat(miss.map(g => ({ id: g.id, name: g.name, type: g.type, icon: g.icon || "", options: g.options || [], format: g.format, twpGlobal: true }))); saveProject(p); n++;
    });
    return n;
  }
  let ensureT = null; const ensureSoon = () => { clearTimeout(ensureT); ensureT = setTimeout(ensure, 0); };
  Store.on("change", cs => {
    if (!S.ready || Store.from(cs, "remote", "load", "restore", "sandbox")) return;
    if (cs.ops.some(o => (o.coll === "projects" && o.kind === "put") || (o.coll === "pages" && o.rec && o.rec.otype === "prop" && (o.rec.global || o.rec.deletedAt)))) ensureSoon();
    if (cs.ops.some(o => o.coll === "pages" && o.rec && o.rec.otype === "prop")) syncSorts();
  });
  whenReady(() => { ensureSoon(); syncSorts(); });

  /* defaults on new local tasks (Taskwarrior uda.X.default) */
  Store.intercept((op, origins) => {
    if (op.coll !== "tasks" || op.kind !== "put" || !op.rec || !op.touch || Store.committed("tasks", op.id) !== undefined) return;
    if (origins.some(o => o !== "local")) return;
    const add = M.defaultsFor(recs(), op.rec.cf); if (Object.keys(add).length) op.rec.cf = Object.assign({}, op.rec.cf || {}, add);
  }, Store.PRIO.INTERCEPT + 1);

  /* urgency per property reads global values on any task */
  Layers.add("twu:propsOf", (args, inner) => { const t = args[0]; const o = inner([t]); globals().forEach(f => { const v = textOf(t, f); if (v) o[f.name] = f.type === "multi" ? v.split(/\s*,\s*/) : v; }); return o; });

  /* ---------------------------------------------------------------- filters: name:value, name: and comparisons */
  const nameRe = () => { const ns = globals().map(f => f.name).filter(n => /^[\p{L}\p{N}_-]+$/u.test(n)).sort((a, b) => b.length - a.length); return ns.length ? new RegExp(`(?<![\\w.#@+-])(${ns.map(n => n.replace(/[-]/g, "\\-")).join("|")})\\s*(:|!=|>=|<=|=|>|<)\\s*("[^"]*"|[^\\s&|)]*)`, "giu") : /(?!)/g; };
  /** A filter test for property f compared with raw by op (=, !=, <, >, … or : for empty), typed by the property. */
  function cond(f, op, raw) {
    const val = String(raw || "").replace(/^"(.*)"$/, "$1").trim();
    if (op === ":" && !val) return t => !has(valueOf(t, f));
    if (op === ":") op = "=";
    const cmp = (a, b) => (op === "=" ? a === b : op === "!=" ? a !== b : op === ">" ? a > b : op === ">=" ? a >= b : op === "<" ? a < b : a <= b);
    if (f.type === "number" || f.type === "duration") { const b = f.type === "duration" ? M.parseDuration(val) : parseFloat(val); return t => { const v = valueOf(t, f); if (!has(v) || b == null || isNaN(b)) return op === "!="; return cmp(+v, b); }; }
    if (f.type === "date") { const b = /^\d{4}-\d{2}-\d{2}/.test(val) ? val.slice(0, 10) : (() => { try { const d = Filter.dateMath(val, new Date(), S.settings.weekStart || 1); return d ? ymd(d) : null; } catch (e) { return null; } })(); return t => { const v = valueOf(t, f); if (!has(v) || !b) return op === "!="; return cmp(String(v).slice(0, 10), b); }; }
    if (f.type === "select" || f.type === "multi") {
      const idx = id => (f.options || []).findIndex(o => o.id === id); const want = (f.options || []).find(o => lc(o.name) === lc(val));
      return t => { const v = valueOf(t, f); const ids = Array.isArray(v) ? v : has(v) ? [v] : []; if (!ids.length || !want) return op === "!="; if (op === "=" || op === "!=") return (op === "=") === ids.includes(want.id); return cmp(Math.min(...ids.map(idx)), idx(want.id)); };
    }
    return t => { const v = lc(textOf(t, f)); if (!v) return op === "!="; return cmp(v, lc(val)); };
  }
  TWU.TERMS.push({ get re() { return nameRe(); }, make: m => { const f = globals().find(g => lc(g.name) === lc(m[1])); return f ? { fn: cond(f, m[2], m[3]) } : null; } });
  /* round-2 bug 5 (prefix tw2): Taskwarrior modifiers on properties, name.mod:value, with the built-in attributes' meaning:
     is / equals, not / isnt (a task without a value is "not"), before / under / below, after / over / above, by (<=) in the
     property's own order (numbers, durations, dates, select option order), any / none, has / contains, hasnt, startswith /
     left, endswith / right, word, noword (on the shown text). name.is: (no value) = none, name.not: = any. Global properties
     first, then a property of that name in the task's project. */
  const MODS = { is: "=", equals: "=", not: "!=", isnt: "!=", before: "<", under: "<", below: "<", after: ">", over: ">", above: ">", by: "<=", any: "any", none: "none", has: "has", contains: "has", hasnt: "hasnt", startswith: "sw", left: "sw", endswith: "ew", right: "ew", word: "word", noword: "noword" };
  const BUILTIN = new Set(["description", "desc", "title", "notes", "project", "proj", "tags", "tag", "priority", "pri", "status", "uuid", "id", "due", "scheduled", "sched", "planned", "wait", "start", "until", "expires", "entry", "created", "modified", "updated", "end", "completed", "review", "urgency"]);
  const modRe = /(?<![\w.#@+-])([\p{L}_][\p{L}\p{N}_-]*)\.([a-z]+):("[^"]*"|[^\s&|)]*)/giu;
  /** A filter test for a Taskwarrior attribute modifier on property f: any, none, = and != (and the other modifiers it knows). */
  function modCond(f, mod, raw) {
    const val = String(raw || "").replace(/^"(.*)"$/, "$1").trim(), lv = lc(val);
    if (mod === "any" || (mod === "!=" && !val)) return t => has(valueOf(t, f));
    if (mod === "none" || (mod === "=" && !val)) return t => !has(valueOf(t, f));
    if (["=", "!=", "<", ">", "<="].includes(mod)) return cond(f, mod, val);
    const lre = lv.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
    const wre = new RegExp("(^|[^\\p{L}\\p{N}_])" + lre + "($|[^\\p{L}\\p{N}_])", "u");
    const test = { has: x => x.includes(lv), hasnt: x => !x.includes(lv), sw: x => x.startsWith(lv), ew: x => x.endsWith(lv), word: x => wre.test(x), noword: x => !wre.test(x) }[mod];
    return t => test(lc(textOf(t, f)));
  }
  const projField = (t, name) => { const p = S.projects[t && t.projectId]; return p && A.fieldsOf ? A.fieldsOf(p).find(x => lc(x.name) === lc(name)) || null : null; };
  TWU.TERMS.push({ re: modRe, make: m => {
    const mod = MODS[lc(m[2])]; const name = m[1];
    if (BUILTIN.has(lc(name))) return null; // built-in attributes win over a property of the same name (js/core/parse.js)
    const g = globals().find(x => lc(x.name) === lc(name));
    const known = g || Object.values(S.projects).some(p => p && !p.deletedAt && A.fieldsOf && A.fieldsOf(p).some(x => lc(x.name) === lc(name)));
    if (!known) return null; // a built-in attribute (project.not:, due.before: …) or an unknown name: js/core/parse.js answers
    if (!mod) return { fn: () => false, error: T("badMod", "Unknown modifier '.{mod}'. Use is, not, before, after, by, has, hasnt, startswith, endswith, word, noword, any or none.", { mod: m[2] }) };
    if (g) return { fn: modCond(g, mod, m[3]) };
    const memo = new Map();
    return { fn: t => { const f = projField(t, name); if (!f) return mod === "!=" || mod === "none" || mod === "hasnt" || mod === "noword"; if (!memo.has(f.id)) memo.set(f.id, modCond(f, mod, m[3])); return memo.get(f.id)(t); } };
  } });

  /* ---------------------------------------------------------------- sorting: one Sort entry per global property */
  function sortCmp(f) {
    const blank = (a, b) => (has(a) === has(b) ? 0 : has(a) ? -1 : 1);
    if (f.type === "select" || f.type === "multi") { const idx = v => (f.options || []).findIndex(o => o.id === (Array.isArray(v) ? v[0] : v)); return (a, b) => { const x = valueOf(a, f), y = valueOf(b, f); return blank(x, y) || (has(x) ? idx(x) - idx(y) : 0); }; }
    if (f.type === "number" || f.type === "duration") return (a, b) => { const x = valueOf(a, f), y = valueOf(b, f); return blank(x, y) || (has(x) ? +x - +y : 0); };
    return (a, b) => { const x = valueOf(a, f), y = valueOf(b, f); return blank(x, y) || (has(x) ? String(textOf(a, f)).localeCompare(String(textOf(b, f))) : 0); };
  }
  /** Offer a sort for each global property (SORT_EXTRA twp:<id>), removing old ones. */
  function syncSorts() {
    Object.keys(SORT_EXTRA).filter(k => k.startsWith("twp:")).forEach(k => delete SORT_EXTRA[k]);
    globals().forEach(f => { SORT_EXTRA["twp:" + f.id] = { label: () => f.name, cmp: sortCmp(f) }; });
  }

  /* ---------------------------------------------------------------- row indicators (in the value's colour) */
  ROW_META.push(t => globals().filter(f => f.rec && f.rec.indicator && has(valueOf(t, f))).map(f => {
    const v = valueOf(t, f); const o = (f.type === "select" || f.type === "multi") ? (f.options || []).find(x => x.id === (Array.isArray(v) ? v[0] : v)) : null;
    return `<span class="twp-ind" title="${esc(f.name + ": " + textOf(t, f))}"${o && o.color ? ` style="color:${esc(safeColor(o.color))}"` : ""}>${esc(String(f.rec.indicator).slice(0, 3))}</span>`;
  }).join(""));

  /* ---------------------------------------------------------------- tasks without a project: the global properties in the panel */
  const inputHTML = (t, f) => {
    const v = valueOf(t, f); const id = `twp-${esc(f.id)}`;
    if (f.type === "select") return `<select class="ctl sm" id="${id}" data-act-change="twp-val" data-id="${esc(t.id)}" data-f="${esc(f.id)}"><option value=""></option>${(f.options || []).map(o => `<option value="${esc(o.id)}" ${(Array.isArray(v) ? v[0] : v) === o.id ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select>`;
    const shown = f.type === "duration" ? M.fmtDuration(v) : has(v) ? String(v) : "";
    return `<input class="ctl sm" id="${id}" ${f.type === "date" ? 'type="date"' : f.type === "number" ? 'type="number" step="any"' : ""} value="${esc(shown)}" data-act-change="twp-val" data-id="${esc(t.id)}" data-f="${esc(f.id)}">`;
  };
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt || S.projects[t.projectId]) return ""; const gs = globals(); if (!gs.length) return "";
    return `<div class="afd-drawer twp-drawer"><div class="section-t"><span>${esc(T("title", "Global properties"))}</span></div><div class="afd-dprops">${gs.map(f => `<div class="afd-dprop"><label class="afd-dlab" for="twp-${esc(f.id)}">${esc(f.name)}</label><div class="afd-dval">${inputHTML(t, f)}</div></div>`).join("")}</div></div>`;
  });
  /** A typed value of property f from text (a select's option by id or name, a number, a date, a duration …), or null. */
  function parseFor(f, raw) {
    const s = String(raw == null ? "" : raw).trim(); if (!s) return null;
    if (f.type === "select") return (f.options || []).some(o => o.id === s) ? s : (() => { const o = (f.options || []).find(x => lc(x.name) === lc(s)); return o ? o.id : null; })(); // a select value is one option id (js/projects/database.js)
    if (f.type === "duration") return M.parseDuration(s);
    if (f.type === "number") return isFinite(+s) ? +s : null;
    if (f.type === "date") return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
    return s;
  }
  ACT["twp-val"] = el => { const t = S.tasks[el.dataset.id]; const f = globals().find(g => g.id === el.dataset.f); if (!t || !f) return; const v = parseFor(f, el.value); const cf = Object.assign({}, t.cf || {}); if (v == null) delete cf[f.id]; else cf[f.id] = v; updateTask(t.id, { cf }); };

  /* ---------------------------------------------------------------- Settings → General → Global properties */
  function define(o) {
    const type = TYPES.includes(o.type) ? o.type : "text";
    const f = OM.createProp({ name: o.name, ptype: type }); const r = rec(f.id); if (!r) return null;
    memo = null; r.global = true; if (o.options) r.options = o.options; if (o.indicator) r.indicator = String(o.indicator).slice(0, 3); if (o.def !== undefined) r.def = o.def;
    r.updatedAt = Date.now(); W9P.save(r); ensure(); syncSorts(); scheduleRender(); return OM.asField(r);
  }
  /** Change a property record's global flag, default or indicator (null or "" removes it). → the record */
  function update(id, patch) {
    const r = rec(id); if (!r) return null; memo = null;
    ["global", "def", "indicator"].forEach(k => { if (patch[k] === undefined) return; if (patch[k] === null || patch[k] === "") delete r[k]; else r[k] = patch[k]; });
    const lib = {}; ["title", "options", "ptype"].forEach(k => { if (patch[k] !== undefined) lib[k] = patch[k]; });
    r.updatedAt = Date.now(); W9P.save(r); if (Object.keys(lib).length) OM.updateProp(id, lib);
    ensure(); syncSorts(); scheduleRender(); return OM.asField(rec(id));
  }
  /** A property's default value as text. */
  const defText = f => { const d = f.rec && f.rec.def; if (!has(d)) return ""; if (f.type === "select") return optName(f, Array.isArray(d) ? d[0] : d); if (f.type === "duration") return M.fmtDuration(d); return String(d); };
  const typeLabel = k => (PROP_TYPES[k] && PROP_TYPES[k].label ? PROP_TYPES[k].label() : k);
  /** Settings → Global properties: each global one (name, type, default, indicator, options) and the project properties that could become global. */
  function settingsHTML() {
    const gs = globals(); const others = OM.props().filter(f => f.rec && !f.rec.global && TYPES.includes(f.type));
    const row = f => `<div class="twp-row stack" data-twp="${esc(f.id)}"><div class="hstack"><b>${esc(f.name)}</b><span class="muted">${esc(typeLabel(f.type))}</span><button type="button" class="btn sm" data-act="twp-unglobal" data-v="${esc(f.id)}">${esc(T("unglobal", "Not global"))}</button></div>
      <div class="hstack twp-edit"><label class="lbl">${esc(T("def", "Default for new tasks"))}<input class="ctl sm" value="${esc(defText(f))}" data-act-change="twp-def" data-v="${esc(f.id)}"></label><label class="lbl">${esc(T("indicator", "Row mark"))}<input class="ctl sm" maxlength="3" style="max-width:70px" value="${esc((f.rec && f.rec.indicator) || "")}" data-act-change="twp-ind" data-v="${esc(f.id)}"></label></div>
      ${f.type === "select" ? `<div class="hstack twp-opts">${(f.options || []).map(o => `<label class="twp-opt"><input type="color" value="${esc(safeColor(o.color, COLORS[0]))}" data-act-change="twp-color" data-v="${esc(f.id)}" data-o="${esc(o.id)}" aria-label="${esc(LX("afd.optColor", "Option colour"))}: ${esc(o.name)}">${esc(o.name)}</label>`).join("")}<input class="ctl sm" placeholder="${esc(LX("afd.addOption", "Add an option"))}" data-act-change="twp-addopt" data-v="${esc(f.id)}"></div>` : ""}</div>`;
    return `<p class="muted">${esc(T("intro", "Global properties exist on every task, in every project and saved filter. Filter with name:value or name > 3, sort by them, and use them in urgency weights."))}</p>
      <div class="stack">${gs.map(row).join("") || `<p class="muted">${esc(T("none", "No global properties yet"))}</p>`}</div>
      <form class="hstack twp-new" data-form="twp-new" autocomplete="off"><input class="ctl sm" name="name" required placeholder="${esc(LX("afd.propName", "Property name"))}" aria-label="${esc(LX("afd.propName", "Property name"))}"><select class="ctl sm" name="type" aria-label="${esc(T("type", "Type"))}">${TYPES.map(k => `<option value="${k}">${esc(typeLabel(k))}</option>`).join("")}</select><input class="ctl sm" name="values" placeholder="${esc(T("values", "Allowed values, comma-separated"))}" aria-label="${esc(T("values", "Allowed values, comma-separated"))}"><button class="btn sm">${ic("plus")}${esc(T("add", "Add global property"))}</button></form>
      ${others.length ? `<label class="lbl">${esc(T("makeGlobal", "Make a library property global"))}<select class="ctl sm" data-act-change="twp-mk"><option value=""></option>${others.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("")}</select></label>` : ""}`;
  }
  SETTINGS_SECTIONS.push({ id: "twp-global", title: () => T("title", "Global properties"), html: settingsHTML });
  SETTINGS_CATEGORY_OF["twp-global"] = "general";
  const refresh = () => (window.refreshSettings || Object)();
  /** Select options from comma-separated names (at most 40), with colours in turn. */
  const optsFrom = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean).slice(0, 40).map((name, i) => ({ id: "o" + newId().slice(-8), name, color: COLORS[i % COLORS.length] }));
  Object.assign(ACT, {
    "form:twp-new": f => { const name = f.name.value.trim(); if (!name) return; const type = f.type.value === "text" && f.values.value.trim() ? "select" : f.type.value; define({ name, type, options: type === "select" ? optsFrom(f.values.value) : undefined }); refresh(); toast(LX("afd.added", "Added {name}.", { name })); },
    "twp-unglobal": el => { update(el.dataset.v, { global: null }); refresh(); },
    "twp-mk": el => { if (el.value) { update(el.value, { global: true }); refresh(); } },
    "twp-def": el => { const f = globals().find(g => g.id === el.dataset.v); if (!f) return; const v = parseFor(f, el.value); update(f.id, { def: v == null ? null : v }); refresh(); },
    "twp-ind": el => { update(el.dataset.v, { indicator: el.value.trim().slice(0, 3) || null }); scheduleRender(); },
    "twp-color": el => { const f = globals().find(g => g.id === el.dataset.v); if (!f) return; update(f.id, { options: (f.options || []).map(o => (o.id === el.dataset.o ? Object.assign({}, o, { color: el.value }) : o)) }); },
    "twp-addopt": el => { const f = globals().find(g => g.id === el.dataset.v); const name = el.value.trim(); if (!f || !name) return; update(f.id, { options: (f.options || []).concat(optsFrom(name).map((o, i) => Object.assign(o, { color: COLORS[((f.options || []).length + i) % COLORS.length] }))) }); refresh(); },
  });
  addStyle(`.twp-ind{font-weight:600;font-variant-numeric:tabular-nums}.twp-row{border-bottom:1px solid var(--line);padding:6px 0}.twp-edit,.twp-opts,.twp-new{flex-wrap:wrap;gap:8px}
  .twp-opt{display:inline-flex;align-items:center;gap:4px;font-size:12.5px}.twp-opt input[type=color]{width:22px;height:22px;padding:0;border:0;background:none}`);
  return { globals, valueOf, textOf, define, update, ensure, parseFor, formerGlobal };
})();
