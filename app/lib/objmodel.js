// @ts-check
/* Trellis object model, pure part (object-model wave; prefix om; CONTRACT.md "Object model"). Clean-room from the Anytype
 * audit's specs (docs/benchmarks/FULL-ANYTYPE.md gap list): behaviour only, no Anytype code read or copied.
 *
 * Every object is a task or a page (or a project), and has a type. Types and properties are records in the pages
 * collection (otype "type" / "prop", see js/objects.js), so they sync, merge per field and follow workspaces like pages.
 * This file holds what needs no DOM: the built-in types and layouts, the property formats, the migration plan from
 * per-project custom fields into the space-wide library, query conditions and sorts over any object, and the date index
 * (what was created, edited, due or mentioned on a day). Node-requireable (test/objmodel.test.js).
 *   LAYOUTS, BUILTIN, BUILTIN_PROPS, FORMATS, SYS_KEYS, builtinRecId(key), migratePlan(projects, haveIds),
 *   OPS(format), test(cond, value, format, now), query(rows, q, getV, now), sortRows(rows, sorts, getV, cmp),
 *   mentions(text) → ["YYYY-MM-DD"], links(text) → [object ids], dayOf(ms), shiftDay(ymd, n), dayIndex(objects, day) */
"use strict";
const ObjModel = (() => {
  /** Layouts an object type can have (Anytype: basic, profile, action / task, note, set / query, collection, bookmark). */
  const LAYOUTS = ["basic", "profile", "task", "note", "set", "collection", "bookmark"];
  /** Built-in types. A built-in is virtual until the user changes it (props, icon, template…): then a record with the
   * deterministic id builtinRecId(key) holds the change, so two devices customising it at once write the same record. */
  const BUILTIN = [
    { key: "page", name: "Page", plural: "Pages", icon: "📄", layout: "basic", props: [] },
    { key: "note", name: "Note", plural: "Notes", icon: "🗒️", layout: "note", props: [] },
    { key: "task", name: "Task", plural: "Tasks", icon: "☑️", layout: "task", props: [] },
    { key: "bookmark", name: "Bookmark", plural: "Bookmarks", icon: "🔖", layout: "bookmark", props: ["sp-source", "sp-desc"] },
    { key: "human", name: "Human", plural: "Humans", icon: "👤", layout: "profile", props: ["sp-email", "sp-phone"] },
    { key: "set", name: "Query", plural: "Queries", icon: "🔎", layout: "set", props: [] },
    { key: "collection", name: "Collection", plural: "Collections", icon: "🗂️", layout: "collection", props: [] },
    { key: "project", name: "Project", plural: "Projects", icon: "📁", layout: "basic", props: [] }, // projects are objects too (their own collection; not a target of "change type")
  ];
  /** Built-in library properties used by built-in types (records made on first use, deterministic ids). */
  const BUILTIN_PROPS = [
    { id: "sp-source", name: "Source", format: "url" }, { id: "sp-desc", name: "Description", format: "text" },
    { id: "sp-email", name: "Email", format: "email" }, { id: "sp-phone", name: "Phone", format: "phone" },
  ];
  const builtinRecId = (/** @type {string} */ key) => "ot-" + key;
  /** Property formats offered for library properties (js/appflowy-db.js PROP_TYPES renders and parses them; the extra
   * project formats — date range, checklist, person, relation, rollup, AI — stay available to project properties). */
  const FORMATS = ["text", "number", "date", "select", "multi", "object", "files", "checkbox", "url", "email", "phone", "createdBy", "modifiedBy", "created", "modified"];
  /** Keys every object answers in queries, besides "cf:<propId>". */
  const SYS_KEYS = ["title", "type", "kind", "created", "modified", "createdBy", "modifiedBy", "due", "done", "tags"];
  const SYS_FORMAT = /** @type {Record<string, string>} */ ({ title: "text", type: "select", kind: "select", created: "created", modified: "modified", createdBy: "text", modifiedBy: "text", due: "date", done: "checkbox", tags: "multi" });

  /**
   * Migration of per-project custom fields (project.fields) into the space-wide library: one library property per
   * field, keeping the field's id (so every task.cf[fieldId] value stays valid, and old clients keep reading
   * project.fields). Fields whose id the library already holds are skipped, so the plan is idempotent.
   * @param {Record<string, any>} projects @param {Set<string>} have @returns {any[]}
   */
  function migratePlan(projects, have) {
    const out = []; const seen = new Set(have);
    for (const p of Object.values(projects || {})) {
      if (!p || p.deletedAt || !Array.isArray(p.fields)) continue;
      for (const f of p.fields) {
        if (!f || typeof f.id !== "string" || !f.id || seen.has(f.id)) continue;
        seen.add(f.id);
        const r = { id: f.id, title: String(f.name || "").slice(0, 120) || "Property", ptype: String(f.type || "text"), src: p.id };
        for (const k of ["icon", "options", "format", "relation", "rollup", "ai"]) if (f[k] !== undefined) /** @type {any} */ (r)[k] = JSON.parse(JSON.stringify(f[k]));
        out.push(r);
      }
    }
    return out;
  }

  /* ---------- query conditions ---------- */
  const isEmptyV = (/** @type {any} */ v) => v == null || v === "" || v === false || (Array.isArray(v) && !v.length);
  const kindOfFmt = (/** @type {string} */ f) => (["number"].includes(f) ? "num" : ["date", "created", "modified"].includes(f) ? "date" : ["select", "multi", "object", "files"].includes(f) ? "list" : f === "checkbox" ? "check" : "text");
  /** The condition operators that fit a format. @param {string} fmt */
  function OPS(fmt) {
    const k = kindOfFmt(fmt);
    if (k === "num") return ["=", "!=", ">", "<", ">=", "<=", "empty", "notempty"];
    if (k === "date") return ["on", "before", "after", "within", "empty", "notempty"];
    if (k === "list") return ["any", "all", "none", "empty", "notempty"];
    if (k === "check") return ["checked", "unchecked"];
    return ["is", "isnot", "has", "nothas", "empty", "notempty"];
  }
  /** "YYYY-MM-DD" of a value: epoch ms, "YYYY-MM-DD…", or a relative word (today, tomorrow, yesterday, now±Nd / ±Nw). @param {any} v @param {number} now */
  function ymdOf(v, now) {
    if (v == null || v === "") return "";
    if (typeof v === "number") return dayOf(v);
    const s = String(v).trim().toLowerCase();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const t = dayOf(now);
    if (s === "today") return t; if (s === "tomorrow") return shiftDay(t, 1); if (s === "yesterday") return shiftDay(t, -1);
    const m = /^(?:now|today)\s*([+-])\s*(\d{1,4})\s*([dw])$/.exec(s);
    return m ? shiftDay(t, (m[1] === "-" ? -1 : 1) * +m[2] * (m[3] === "w" ? 7 : 1)) : "";
  }
  /** Whether a value meets a condition {op, v}. List values compare by id (option ids, object ids). @param {{op: string, v?: any}} c @param {any} value @param {string} fmt @param {number} now */
  function test(c, value, fmt, now) {
    const op = c.op; const k = kindOfFmt(fmt);
    if (op === "empty") return isEmptyV(value);
    if (op === "notempty") return !isEmptyV(value);
    if (op === "checked") return !!value; if (op === "unchecked") return !value;
    if (k === "num") { const a = +value, b = +c.v; if (value == null || value === "" || isNaN(a)) return op === "!="; return op === "=" ? a === b : op === "!=" ? a !== b : op === ">" ? a > b : op === "<" ? a < b : op === ">=" ? a >= b : op === "<=" ? a <= b : false; }
    if (k === "date") {
      const d = ymdOf(value, now); if (!d) return false;
      if (op === "within") { const n = Math.abs(+c.v || 7); const t = dayOf(now); return +c.v < 0 ? d >= shiftDay(t, -n) && d <= t : d >= t && d <= shiftDay(t, n); }
      const w = ymdOf(c.v, now); if (!w) return false;
      return op === "on" ? d === w : op === "before" ? d < w : op === "after" ? d > w : false;
    }
    if (k === "list") {
      const have = (Array.isArray(value) ? value : value == null || value === "" ? [] : [value]).map(String); const want = (Array.isArray(c.v) ? c.v : c.v == null || c.v === "" ? [] : [c.v]).map(String);
      if (op === "any") return want.some(x => have.includes(x)); if (op === "all") return want.every(x => have.includes(x)); if (op === "none") return !want.some(x => have.includes(x));
      return false;
    }
    const a = String(value == null ? "" : value).toLowerCase(), b = String(c.v == null ? "" : c.v).toLowerCase();
    return op === "is" ? a === b : op === "isnot" ? a !== b : op === "has" ? a.includes(b) : op === "nothas" ? !a.includes(b) : false;
  }
  /**
   * Rows matching a query: q = {types?: [typeId], conds?: [{key, op, v}], any?: bool (OR instead of AND)}. getV(row, key) →
   * {value, format}. A row's type is getV(row, "type").value.
   * @param {any[]} rows @param {any} q @param {(row: any, key: string) => {value: any, format: string}} getV @param {number} now
   */
  function query(rows, q, getV, now) {
    const types = q && Array.isArray(q.types) && q.types.length ? new Set(q.types) : null;
    const conds = q && Array.isArray(q.conds) ? q.conds.filter((/** @type {any} */ c) => c && c.key && c.op) : [];
    return rows.filter(r => {
      if (types && !types.has(getV(r, "type").value)) return false;
      if (!conds.length) return true;
      const res = conds.map((/** @type {any} */ c) => { const x = getV(r, c.key); return test(c, x.value, x.format, now); });
      return q.any ? res.some(Boolean) : res.every(Boolean);
    });
  }
  /** Sort rows by [{key, dir}] (dir "desc" = descending); cmp(a, b, format) compares two values; empty values last. */
  function sortRows(/** @type {any[]} */ rows, /** @type {any[]} */ sorts, /** @type {(row: any, key: string) => {value: any, format: string}} */ getV, /** @type {(a: any, b: any, f: string) => number} */ cmp) {
    const list = (sorts || []).filter(s => s && s.key); if (!list.length) return rows.slice();
    return rows.map((r, i) => ({ r, i })).sort((x, y) => {
      for (const s of list) {
        const a = getV(x.r, s.key), b = getV(y.r, s.key); const ea = isEmptyV(a.value), eb = isEmptyV(b.value);
        if (ea !== eb) return ea ? 1 : -1; if (ea) continue;
        const d = cmp(a.value, b.value, a.format); if (d) return s.dir === "desc" ? -d : d;
      }
      return x.i - y.i;
    }).map(x => x.r);
  }

  /* ---------- dates and links ---------- */
  const pad = (/** @type {number} */ n) => String(n).padStart(2, "0");
  /** Local "YYYY-MM-DD" of epoch ms. @param {number} ms */
  const dayOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  /** @param {string} ymd @param {number} n */
  const shiftDay = (ymd, n) => { const [y, m, d] = ymd.split("-").map(Number); const t = new Date(y, m - 1, d + n); return dayOf(t.getTime()); };
  /** Dates mentioned in a text: @date(YYYY-MM-DD …), @remind(…) and [[date:YYYY-MM-DD]] links. @param {any} text */
  function mentions(text) {
    const s = String(text || ""); const out = new Set(); let m;
    const re = /@(?:date|remind)\((\d{4}-\d{2}-\d{2})|\[\[date:(\d{4}-\d{2}-\d{2})/g;
    while ((m = re.exec(s))) out.add(m[1] || m[2]);
    return [...out];
  }
  /** Object ids a text links to: [[page:id…]], [[task:id…]], [[obj:id…]] and #page-id / #taskpage-id addresses. @param {any} text */
  function links(text) {
    const s = String(text || ""); const out = new Set(); let m;
    const re = /\[\[(?:page|task|obj):([A-Za-z0-9_-]{1,64})|#(?:page|taskpage)-([A-Za-z0-9_-]{1,64})/g;
    while ((m = re.exec(s))) out.add(m[1] || m[2]);
    return [...out];
  }
  /**
   * The date object of a day: objects created, edited, due or mentioned on it. objects: [{id, created (ms), modified (ms),
   * edits?: [ms], dates?: [ymd] (due / start / date properties), text?: string}] → {created, edited, due, mentioned} (ids).
   * @param {any[]} objects @param {string} day
   */
  function dayIndex(objects, day) {
    const out = { created: /** @type {string[]} */ ([]), edited: /** @type {string[]} */ ([]), due: /** @type {string[]} */ ([]), mentioned: /** @type {string[]} */ ([]) };
    for (const o of objects || []) {
      if (!o || !o.id) continue;
      const created = o.created && dayOf(o.created) === day; if (created) out.created.push(o.id);
      if (!created && ((o.modified && dayOf(o.modified) === day) || (o.edits || []).some((/** @type {number} */ t) => dayOf(t) === day))) out.edited.push(o.id);
      if ((o.dates || []).some((/** @type {string} */ d) => String(d || "").slice(0, 10) === day)) out.due.push(o.id);
      if (o.text && String(o.text).indexOf(day) >= 0 && mentions(o.text).includes(day)) out.mentioned.push(o.id);
    }
    return out;
  }
  return { LAYOUTS, BUILTIN, BUILTIN_PROPS, FORMATS, SYS_KEYS, SYS_FORMAT, builtinRecId, migratePlan, OPS, test, query, sortRows, ymdOf, mentions, links, dayOf, shiftDay, dayIndex, kindOfFmt };
})();
if (typeof module === "object" && module) module.exports = ObjModel;
