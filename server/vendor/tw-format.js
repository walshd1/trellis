/* Vendored from the Trellis app (js/taskwarrior/tw-format.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Taskwarrior import and export formats (prefix twa; split out of js/taskwarrior/taskwarrior.js for the start-up weight).
 * Taskwarrior is MIT-licensed; this is written from its documented behaviour (task(1), taskrc(5)), no code copied.
 * Reading `task export` output (a JSON array or JSON lines) into an import plan (projects, tags, dates, recurrence,
 * dependencies, annotations, UDAs), and writing Trellis tasks back as Taskwarrior records.
 * Loads lazily, not at start-up: with the "importers" Lazy group (js/io/import-ui.js; js/io/import-preview.js builds the
 * Taskwarrior plan) and on Settings → Data → Taskwarrior → Export (taskwarrior.js ACT twa-export loads it). In the browser it
 * adds its functions to the start-up global TWA (taskwarrior.js: parseIds, hooks); in Node, taskwarrior.js requires it.
 * Adds to TWA: readExport, parseDate, recurRule, ruleText, toPlan, toExport, uuidFor, isUuidPrefix, uuidMatch, uuidAtom (uuid:<prefix>
 * in filters), isTw, compact, local.
 * Tests: taskwarrior.test.js, r11.test.js, safe-json.test.js, taskwarrior-r2.test.js, taskwarrior.smoke.js, r11.smoke.js. */
"use strict";
(() => {
  const T = typeof TWA === "object" && TWA ? TWA : { hooks: {} }; // the browser: the start-up TWA (js/taskwarrior/taskwarrior.js)
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  // dup-ok: Node-required by unit tests (no core.js there)
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  // dup-ok: Node-required by unit tests (no core.js there)
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const local = ms => { const d = new Date(ms); const day = ymd(d); return d.getHours() || d.getMinutes() ? `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}` : day; };
  /** A time as Taskwarrior's compact UTC form (YYYYMMDDTHHMMSSZ). */
  const compact = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
  /** A Trellis local date or date-time as milliseconds, or null. */
  const fromLocal = s => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(s || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0).getTime() : null; };
  /** FNV-1a hash of a string with a seed (for stable ids from text). */
  function fnv(str, seed) { let h = 0x811c9dc5 ^ seed; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; }
  /** A stable RFC-4122-shaped (version 4 layout) uuid for a Trellis id. */
  function uuidFor(id) {
    const hex = [0, 1, 2, 3].map(i => fnv(String(id), i * 0x9e3779b1).toString(16).padStart(8, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${"89ab"[parseInt(hex[16], 16) & 3]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }
  /** Whether v is a Taskwarrior uuid prefix: 8 or more hex digits, dashes where the uuid has them (3f2a91bc, 3f2a91bc-1d2e …). */
  const isUuidPrefix = v => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){0,3}(?:-[0-9a-f]{0,12})?$/i.test(String(v || ""));
  /** The ids of the tasks (an array or an id map) whose Taskwarrior uuid starts with prefix: an imported task's own uuid
      (ext.id, the raw record's task / template uuid) or the export uuid uuidFor(id) (FULL-TASKWARRIOR row 49). */
  function uuidMatch(prefix, tasks) {
    const p = String(prefix || "").toLowerCase(); const out = [];
    (Array.isArray(tasks) ? tasks : Object.values(tasks || {})).forEach(t => {
      if (!t || !t.id) return;
      const e = t.ext && t.ext.system === "taskwarrior" ? t.ext : {}; const r = e.raw || {};
      if ([uuidFor(t.id), e.id, r.task && r.task.uuid, r.template && r.template.uuid].some(u => typeof u === "string" && u.toLowerCase().startsWith(p))) out.push(t.id);
    });
    return out;
  }
  /** The filter test for uuid:<prefix> (js/core/parse.js twAttrAtom calls it once this file is in): the one task whose uuid
      starts with v; more than one adds an error naming the count; null when v is no uuid prefix or matches nothing. */
  function uuidAtom(v, byId, errors) {
    if (!isUuidPrefix(v)) return null;
    const ids = uuidMatch(v, byId);
    if (ids.length > 1) { const fb = "The uuid prefix '{prefix}' matches {count} tasks. Type more of it."; const vars = { prefix: v, count: ids.length }; errors.push(typeof I18n === "object" && I18n.t ? I18n.t("tw.uuidAmbig", vars) : fb.replace(/\{(\w+)\}/g, (m, n) => vars[n])); return () => false; }
    return ids.length ? t => t.id === ids[0] : null;
  }
  /** Whether y-mo-d (and h:mi:s) name a real moment: an impossible date ("2026-99-99", "2026-02-30") is refused, never
      rolled over into another date. */
  const realDate = (y, mo, d, h = 0, mi = 0, s = 0) => mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate() && h >= 0 && h <= 23 && mi >= 0 && mi <= 59 && s >= 0 && s <= 59;
  const MIN_MS = Date.UTC(1000, 0, 1), MAX_MS = Date.UTC(9999, 11, 31, 23, 59, 59);
  /** A Taskwarrior date (compact form, ISO, or epoch seconds or milliseconds) as milliseconds, or null. */
  function parseDate(s) {
    if (s == null || s === "") return null;
    if (typeof s === "number") { const ms = s < 1e11 ? s * 1000 : s; return ms >= MIN_MS && ms <= MAX_MS ? ms : null; } // years 1000-9999 (fuzzing: 8.64e15 gave "275760-09-13")
    const v = String(s).trim(); let m;
    if ((m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/i.exec(v))) return realDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
    if ((m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})$/i.exec(v))) { const off = m[3].toUpperCase() === "Z" ? "Z" : m[3].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2"); const [y, mo, d] = m[1].split("-").map(Number), [h, mi, sec] = m[2].split(":").map(x => Math.floor(+x)); if (!realDate(y, mo, d, h, mi, sec || 0)) return null; const t = Date.parse(`${m[1]}T${m[2]}${off}`); return isFinite(t) ? t : null; }
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v))) return realDate(+m[1], +m[2], +m[3]) ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null;
    return null;
  }
  let readDropped = []; // prototype keys the safe parser removed from the last text read (listed as skipped)
  /** The task records of a Taskwarrior export: a JSON array, one object per line, or a single object (unreadable lines noted as dropped); {error} when there is none. */
  function readExport(text) {
    readDropped = [];
    if (Array.isArray(text)) return text;
    if (text && typeof text === "object") return [text];
    const s = String(text || "").replace(/^﻿/, "").trim();
    if (!s) return { error: "The file is empty." };
    try { const r = SJ.parse(s); if (!r.ok) throw 0; readDropped = r.dropped; const d = r.value; return Array.isArray(d) ? d : d && typeof d === "object" ? [d] : { error: "This is not a Taskwarrior export." }; } catch (e) { /* one object per line */ }
    const out = [];
    for (const line of s.split(/\r?\n/)) { const l = line.trim().replace(/,$/, ""); if (!l || l === "[" || l === "]") continue; try { const r = SJ.parse(l, { maxBytes: 1048576, maxDepth: 32 }); if (!r.ok) throw 0; readDropped = readDropped.concat(r.dropped); const o = r.value; if (o && typeof o === "object" && !Array.isArray(o)) out.push(o); else return { error: "This is not a Taskwarrior export." }; } catch (e) { return { error: "The file is not valid JSON (an array, or one task per line)." }; } }
    return out.length ? out : { error: "This is not a Taskwarrior export." };
  }
  /** Whether records look like a Taskwarrior export (each with a uuid and a description, some with entry or status). */
  const isTw = recs => Array.isArray(recs) && recs.length > 0 && recs.every(r => r && typeof r === "object" && typeof r.uuid === "string" && "description" in r) && recs.some(r => "entry" in r || "status" in r);

  /** A Trellis repeat rule (strict, never ending) from a Taskwarrior recur value: daily, weekdays, weekly, monthly, yearly or a count and unit (2w, 3d …); null for none. */
  function recurRule(s) {
    const v = String(s || "").trim().toLowerCase(); if (!v) return null;
    const R = (freq, interval, extra) => Object.assign({ freq, interval: interval || 1, strategy: "strict", ends: { type: "never" } }, extra || {});
    const named = { daily: ["day", 1], day: ["day", 1], hourly: ["hour", 1], weekly: ["week", 1], week: ["week", 1], biweekly: ["week", 2], fortnight: ["week", 2], fortnightly: ["week", 2],
      monthly: ["month", 1], month: ["month", 1], quarterly: ["month", 3], semiannual: ["month", 6], semiannually: ["month", 6], annual: ["year", 1], annually: ["year", 1], yearly: ["year", 1], year: ["year", 1],
      biannual: ["year", 2], biannually: ["year", 2], biyearly: ["year", 2] };
    if (Object.hasOwn(named, v)) return R(named[v][0], named[v][1]); // own keys only ("constructor" is no repeat: red team R11-06)
    if (v === "weekdays") return R("week", 1, { byDay: [1, 2, 3, 4, 5] });
    const m = /^(\d+)\s*([a-z]+)$/.exec(v); if (!m) return null;
    const n = +m[1] || 1, u = m[2];
    if (/^(?:d|da|days?)$/.test(u)) return R("day", n);
    if (/^(?:h|hrs?|hours?)$/.test(u)) return R("hour", n);
    if (/^(?:w|wks?|weeks?)$/.test(u)) return R("week", n);
    if (/^(?:mo|mos|mths?|months?)$/.test(u)) return R("month", n);
    if (/^(?:q|qtrs?|quarters?)$/.test(u)) return R("month", 3 * n);
    if (/^(?:y|yrs?|years?)$/.test(u)) return R("year", n);
    return null;
  }
  /** A Trellis repeat rule as a Taskwarrior recur value, or null when it has none. */
  function ruleText(r) {
    if (!r || !r.freq) return null;
    const n = r.interval || 1;
    if (r.freq === "week" && (r.byDay || []).join() === "1,2,3,4,5" && n === 1) return "weekdays";
    if (r.freq === "day") return n === 1 ? "daily" : n + "d";
    if (r.freq === "hour") return n === 1 ? "hourly" : n + "h";
    if (r.freq === "week") return n === 1 ? "weekly" : n === 2 ? "biweekly" : n + "wks";
    if (r.freq === "month") return n === 1 ? "monthly" : n === 3 ? "quarterly" : n === 6 ? "semiannual" : n + "mo";
    if (r.freq === "year") return n === 1 ? "yearly" : n + "yrs";
    return null;
  }

  const hooks = T.hooks; // hooks.afterApply(plan) → (rec, keyToId) => void, installed by taskwarrior.js's browser part
  const KNOWN = new Set(["id", "uuid", "description", "entry", "modified", "end", "start", "due", "scheduled", "wait", "until", "status", "project", "tags", "priority", "depends", "annotations", "recur", "mask", "imask", "parent", "urgency", "rtype", "template", "last"]);
  const TP = globalThis.TwPrio || require("../../lib/tw-prio.js");
  const PRIO = TP.LEVEL; // one table for import, export, filters, urgency and contexts (lib/tw-prio.js)
  const dateish = v => typeof v === "string" && /^\d{8}T\d{6}Z$/.test(v);
  const deps = r => (Array.isArray(r.depends) ? r.depends : typeof r.depends === "string" ? r.depends.split(",") : []).map(x => String(x).trim()).filter(Boolean);
  const clean = r => { const o = Object.assign({}, r); delete o.urgency; delete o.id; return o; };
  const L = (o, k, fb, v) => (o && o.t ? o.t(k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));

  /* Robustness (red team R11-06, Taskwarrior round-2 re-audit): keys that name Object.prototype's own machinery
     ("__proto__", "constructor", "prototype") are dropped from every record (as the sync server and backup restore do) and
     listed in the preview; lookup tables keyed by the file are prototype-free; a file that still can't be planned is
     an error in the preview, never an exception. ext.raw (every original record, kept for re-import and export) is capped
     at RAW_MAX bytes of JSON per task: past it only the standard Taskwarrior fields are kept (uuid alone if even those are
     too big), marked truncated, and the preview says how many. */
  const RAW_MAX = 32 * 1024;
  // dup-ok: Node-required; a prototype-key guard kept next to the code it protects
  const UNSAFE = k => k === "__proto__" || k === "constructor" || k === "prototype";
  /** The import plan of a Taskwarrior export, or {error} when it can't be read. */
  function toPlan(input, opts = {}) {
    try { return planOf(input, opts); } catch (e) { return { error: L(opts, "badFile", "This file could not be read as a Taskwarrior export: {msg}", { msg: String((e && e.message) || e).slice(0, 200) }) }; }
  }
  /** Build the import plan of a Taskwarrior export: tasks with their fields, dates, tags, annotations, dependencies and repeats, projects, UDAs, counts and warnings. */
  function planOf(input, opts) {
    let recs = readExport(input);
    if (recs.error) return recs;
    const dropped = new Set(readDropped);
    recs = recs.map(r => (r && typeof r === "object" ? JSON.parse(JSON.stringify(r), (k, v) => { if (UNSAFE(k)) { dropped.add(k); return undefined; } return v; }) : r));
    if (!isTw(recs)) return { error: L(opts, "notTw", "This is not a Taskwarrior export (no uuid / description fields).") };
    const plan = { source: "taskwarrior", src: "Taskwarrior", areas: [], projects: [], tasks: [], warnings: [], counts: {}, twMeta: Object.create(null), twFields: [], twUuidKey: Object.create(null),
      mapping: [["description", "Title"], ["project a.b.c", "Nested projects"], ["tags", "Tags"], ["priority H / M / L", "Priority high / medium / low"], ["due · scheduled · wait · until", "Due · planned · start · expires"],
        ["entry · modified · end", "Created · updated · completed"], ["status", "Next · done · Trash · Someday"], ["depends", "Blocked by"], ["annotations", "Comments"], ["recur · mask · imask · parent", "One repeating task per series"], ["UDAs", "Project properties"], ["uuid and unknown keys", "Kept for re-import and export"]] };
    let n = 0;
    const projKey = Object.create(null); // "a.b" → key (lookup tables keyed by the file are prototype-free: red team R11-06)
    const projFor = path => {
      if (!path) return null; const parts = String(path).split(".").filter(Boolean); let parent = null, acc = "";
      parts.forEach(name => { acc = acc ? acc + "." + name : name; if (!projKey[acc]) { const key = `p${++n}`; plan.projects.push({ key, name, sections: [], status: "active", parentKey: parent }); projKey[acc] = key; } parent = projKey[acc]; });
      return parent;
    };
    const byUuid = Object.create(null); recs.forEach(r => { byUuid[r.uuid] = r; });
    const templates = recs.filter(r => r.status === "recurring" && !r.parent);
    const childrenOf = Object.create(null); recs.forEach(r => { if (r.parent && byUuid[r.parent]) (childrenOf[r.parent] = childrenOf[r.parent] || []).push(r); });
    const folded = new Set(); const series = [];
    templates.forEach(tp => {
      const kids = childrenOf[tp.uuid] || [];
      const pending = kids.filter(k => k.status === "pending" || k.status === "waiting").sort((a, b) => (+a.imask || 0) - (+b.imask || 0));
      const head = pending[0] || null;
      folded.add(tp.uuid); kids.forEach(k => folded.add(k.uuid));
      series.push({ tp, head, rest: kids.filter(k => k !== head) });
    });
    const uda = Object.create(null); // name → {values: []}
    let deleted = 0, notes = 0, depCount = 0, badDates = 0, bigRaw = 0;
    const DATE_KEYS = ["due", "scheduled", "wait", "until", "entry", "modified", "end"];
    const slim = x => { if (!x || typeof x !== "object") return x; const o = {}; Object.keys(x).forEach(k => { if (KNOWN.has(k)) o[k] = x[k]; }); return o; };
    const mk = (r, extra) => {
      const key = `t${++n}`;
      const t = { key, title: String(r.description || "").replace(/\s+/g, " ").trim() || "(untitled)", notes: "", status: "next", tags: [], contexts: [], steps: [], reminders: [], links: [], priority: (typeof r.priority === "string" && Object.hasOwn(PRIO, r.priority) ? PRIO[r.priority] : 0) };
      t.projectKey = projFor(r.project);
      t.tags = [...new Set((Array.isArray(r.tags) ? r.tags : typeof r.tags === "string" ? r.tags.split(",") : []).map(x => String(x).trim().toLowerCase()).filter(Boolean))];
      const d = k => { const ms = parseDate(r[k]); return ms == null ? null : local(ms); };
      if (r.due) t.due = d("due");
      if (r.scheduled) t.planned = d("scheduled");
      if (r.wait) { const w = parseDate(r.wait); if (w != null && new Date(w).getUTCFullYear() >= 9999) t.status = "someday"; else if (w != null) t.start = local(w); }
      if (r.until && !(extra && extra.series)) t.expires = d("until");
      const e = parseDate(r.entry); if (e != null) t.createdAt = e;
      const mo = parseDate(r.modified); if (mo != null) t.updatedAt = mo;
      if (r.status === "completed") { t.status = "done"; t.completedAt = parseDate(r.end) || mo || Date.now(); }
      if (r.status === "deleted") { t.deletedAt = parseDate(r.end) || mo || Date.now(); deleted++; }
      const ann = Array.isArray(r.annotations) ? r.annotations : [];
      if (ann.length) { t.comments = ann.map((a, i) => ({ id: `${key}-c${i + 1}`, text: String((a && a.description) || "").trim(), at: parseDate(a && a.entry) || t.createdAt || Date.now() })).filter(c => c.text); notes += t.comments.length; }
      const u = Object.create(null); Object.keys(r).forEach(k => { if (!KNOWN.has(k) && r[k] != null && r[k] !== "") { u[k] = r[k]; (uda[k] = uda[k] || { values: [] }).values.push(r[k]); } });
      DATE_KEYS.forEach(k => { if (r[k] != null && r[k] !== "" && parseDate(r[k]) == null) badDates++; }); // left empty; the value stays in ext.raw
      t.ext = { system: "taskwarrior", id: (extra && extra.series ? extra.series.tp.uuid : r.uuid), raw: Object.assign({ task: clean(r) }, extra && extra.raw) };
      if (JSON.stringify(t.ext.raw).length > RAW_MAX) {
        const raw = t.ext.raw; bigRaw++;
        t.ext.raw = { task: slim(raw.task), template: slim(raw.template), head: raw.head, truncated: true };
        if (JSON.stringify(t.ext.raw).length > RAW_MAX) t.ext.raw = { task: raw.task ? { uuid: raw.task.uuid } : null, template: raw.template ? { uuid: raw.template.uuid } : undefined, head: raw.head, truncated: true };
      }
      plan.tasks.push(t);
      plan.twMeta[key] = { depends: [], uda: u };
      return t;
    };
    recs.forEach(r => {
      if (folded.has(r.uuid)) return;
      const t = mk(r); plan.twUuidKey[r.uuid] = t.key;
    });
    series.forEach(s => {
      const base = s.head || Object.assign({}, s.tp, { status: "pending" });
      const t = mk(base, { series: s, raw: { template: clean(s.tp), history: s.rest.map(clean), head: !!s.head } });
      if (!s.head) t.ext.raw.task = null;
      const rule = recurRule(s.tp.recur || base.recur);
      if (rule) { const until = parseDate(s.tp.until); if (until != null) rule.ends = { type: "on", date: ymd(new Date(until)) }; t.recurrence = rule; }
      else plan.warnings.push(L(opts, "badRecur", "“{title}”: the repeat “{recur}” could not be read, so it was imported once.", { title: t.title, recur: s.tp.recur || "" }));
      [s.tp].concat(s.head ? [s.head] : [], s.rest).forEach(r => { plan.twUuidKey[r.uuid] = t.key; });
    });
    // dependencies (resolved by uuid after the tasks exist; a uuid not in the file may still name a task imported before)
    recs.forEach(r => { const key = plan.twUuidKey[r.uuid]; if (!key) return; deps(r).forEach(u => { const m = plan.twMeta[key]; if (!m.depends.includes(u) && plan.twUuidKey[u] !== key) { m.depends.push(u); depCount++; } }); });
    // properties: inferred type per UDA
    Object.keys(uda).forEach(name => {
      const vals = uda[name].values;
      let type = "text";
      if (vals.every(v => typeof v === "number" || (typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v)))) type = "number";
      else if (vals.every(dateish)) type = "date";
      else if (vals.every(v => typeof v === "string" && v.length <= 24 && !/\s/.test(v)) && new Set(vals).size <= 20) type = "select";
      plan.twFields.push({ name, type, options: type === "select" ? [...new Set(vals.map(String))] : [] });
    });
    const c = plan.counts; c.tasks = plan.tasks.length; c.projects = plan.projects.length; c.areas = 0; c.sections = 0; c.steps = 0; c.subtasks = 0; c.done = plan.tasks.filter(t => t.status === "done").length;
    if (series.length) plan.warnings.push(L(opts, "wSeries", "Repeating series (each becomes one repeating task): {count}", { count: series.length }));
    if (depCount) plan.warnings.push(L(opts, "wDeps", "Dependencies (they become “Blocked by” links): {count}", { count: depCount }));
    if (notes) plan.warnings.push(L(opts, "wAnn", "Annotations (they become comments): {count}", { count: notes }));
    if (plan.twFields.length) plan.warnings.push(L(opts, "wUda", "UDAs become project properties: {names}", { names: plan.twFields.map(f => f.name).join(", ") }));
    if (deleted) plan.warnings.push(L(opts, "wDel", "Deleted tasks (they go to the Trash): {count}", { count: deleted }));
    if (badDates) plan.warnings.push(L(opts, "wBadDate", "Dates that are not real dates (left empty; the original value is kept for export): {count}", { count: badDates }));
    if (bigRaw) plan.warnings.push(L(opts, "wRaw", "Records over {kb} KB (only their standard fields are kept for export): {count}", { count: bigRaw, kb: RAW_MAX / 1024 }));
    if (dropped.size) plan.warnings.push(L(opts, "wKeys", "Keys that can't be stored were skipped: {names}", { names: [...dropped].join(", ") }));
    if (hooks.afterApply) plan.afterApply = hooks.afterApply(plan); // the app links dependencies and properties once the tasks exist
    return plan;
  }

  /* ---------- export ---------- */
  /** What a task kept of the Taskwarrior file it came from: {task, template, head, history}, or null. */
  const rawOf = t => (t.ext && t.ext.system === "taskwarrior" && t.ext.raw) || null;
  const uuidOf = t => { const r = rawOf(t); return r ? (r.task && r.task.uuid) || (r.template && r.template.uuid) : uuidFor(t.id); };
  /** Write a field, or take it out when has is false. */
  const put = (rec, key, has, value) => { if (has) rec[key] = value; else delete rec[key]; };
  /** A due, planned or start value. A raw date value is kept when it still means the same minute as the Trellis value (seconds survive the round trip). */
  function putDate(rec, key, v) {
    if (!v) { delete rec[key]; return; }
    const ms = fromLocal(v), old = parseDate(rec[key]); if (old == null || local(old) !== v) rec[key] = compact(ms);
  }
  const sameSecond = (a, b) => Math.floor(a / 1000) === Math.floor(b / 1000);
  /** A moment in ms; the raw value is kept when it is the same second. */
  function putStamp(rec, key, ms) {
    if (ms == null) { delete rec[key]; return; }
    const old = parseDate(rec[key]); if (old == null || !sameSecond(old, ms)) rec[key] = compact(ms);
  }
  const isDone = t => ["done", "archived"].includes(t.status);
  /** The dates of a task; a someday task waits until 9999 (Taskwarrior's "someday"). */
  function putDates(rec, t, r) {
    putDate(rec, "due", t.due); putDate(rec, "scheduled", t.planned); putDate(rec, "until", t.expires);
    if (t.status !== "someday" || t.start) putDate(rec, "wait", t.start);
    else if (!rec.wait || new Date(parseDate(rec.wait)).getUTCFullYear() < 9999) rec.wait = "99991230T000000Z";
    putStamp(rec, "entry", t.createdAt);
    // modified: the file's value while the task is unchanged since its import (ext.importedAt), else the last edit
    const imp = t.ext && t.ext.importedAt, unchanged = r && rec.modified && imp && (t.updatedAt || 0) <= imp + 5000;
    if (!unchanged) putStamp(rec, "modified", t.updatedAt);
  }
  /** status and end, as Taskwarrior has them; a record that says waiting stays so while it has a wait date. */
  function putStatus(rec, t) {
    if (t.deletedAt) { rec.status = "deleted"; putStamp(rec, "end", t.deletedAt); }
    else if (isDone(t)) { rec.status = "completed"; putStamp(rec, "end", t.completedAt); }
    else { rec.status = rec.status === "waiting" && rec.wait ? "waiting" : "pending"; delete rec.end; }
  }
  /** Comments as annotations; one that is unchanged stays as the file had it. */
  function putAnnotations(rec, t) {
    const ann = (t.comments || []).filter(c => c && c.text).map(c => ({ entry: compact(c.at || t.createdAt || Date.now()), description: c.text })), old = rec.annotations || [];
    const same = (o, a) => o && o.description === a.description && sameSecond(parseDate(o.entry) || 0, parseDate(a.entry));
    put(rec, "annotations", ann.length, ann.map((a, i) => (same(old[i], a) ? old[i] : a)));
  }
  /** One property of the task's project, written under its own name (when the name is a valid UDA key). @param {any} f the property @param {any} v its value on the task @param {any} task the file's record, if the task came from one */
  function putField(rec, f, v, task) {
    if (!/^[a-z][a-z0-9_]*$/i.test(f.name || "") || KNOWN.has(f.name)) return;
    if (v == null || v === "") { if (task && f.name in task) delete rec[f.name]; return; }
    if (f.type === "select") { const o = (f.options || []).find(x => x.id === v); if (o) rec[f.name] = o.name; }
    else if (f.type === "date") rec[f.name] = compact(fromLocal(v));
    else if (f.type === "number") rec[f.name] = task && typeof task[f.name] === "string" ? String(v) : v;
    else rec[f.name] = String(v);
  }
  /** The repeat and its end date on the series template; the file's spelling of the repeat stays while the rule is the same. */
  function putRecurrence(tp, rule, r) {
    const was = r && r.template ? recurRule(r.template.recur) : null;
    tp.recur = was && was.freq === rule.freq && was.interval === (rule.interval || 1) ? r.template.recur : ruleText(rule) || "weekly";
    return rule.ends && rule.ends.type === "on" && rule.ends.date;
  }
  /** The template record (status "recurring") of a repeating task, or null when it does not repeat. */
  function templateOf(t, r, rec) {
    // a series whose repeat Trellis cannot read stays the series it was in the file (fuzzing: its template came out as a
    // plain pending task and every past instance as a task of its own)
    const kept = !t.recurrence && !isDone(t) && r && r.template && r.template.recur && !recurRule(r.template.recur);
    if (!(t.recurrence || kept) || t.deletedAt) return null;
    const tp = Object.assign({}, (r && r.template) || { uuid: uuidFor(t.id + "/template"), entry: rec.entry, mask: "-" });
    tp.description = rec.description; tp.status = "recurring"; const end = kept ? null : putRecurrence(tp, t.recurrence, r);
    ["project", "tags", "priority"].forEach(k => put(tp, k, rec[k] != null, rec[k]));
    if ((!tp.due || !r) && rec.due) tp.due = rec.due;
    if (end) { const old = parseDate(tp.until); if (old == null || ymd(new Date(old)) !== end) tp.until = compact(fromLocal(end)); } else if (!kept) delete tp.until;
    return tp;
  }
  /** Tasks and projects as `task export` records; a task that came from a file keeps what Trellis does not know about it. */
  function toExport(tasks, projects, opts = {}) {
    const P = {}; (Array.isArray(projects) ? projects : Object.values(projects || {})).forEach(p => { P[p.id] = p; });
    const byId = {}; tasks.forEach(t => { byId[t.id] = t; });
    const path = id => { const names = []; let p = P[id]; const seen = new Set(); while (p && !seen.has(p.id)) { seen.add(p.id); names.unshift(String(p.name || "").replace(/\./g, "_")); p = p.parentId ? P[p.parentId] : null; } return names.join("."); };
    const recordOf = (t, r) => {
      const rec = Object.assign({}, (r && r.task) || {}), p = P[t.projectId], tags = t.tags || [], letter = TP.letter(t.priority || 0);
      rec.uuid = uuidOf(t); rec.description = t.title || "";
      put(rec, "project", t.projectId && p, p && path(t.projectId)); put(rec, "tags", tags.length, tags.slice()); put(rec, "priority", letter, letter);
      putDates(rec, t, r); putStatus(rec, t); putAnnotations(rec, t);
      const dep = (t.relations || []).filter(x => x.kind === "blocked" && byId[x.taskId]).map(x => uuidOf(byId[x.taskId])); put(rec, "depends", dep.length, dep);
      ((p && p.fields) || []).forEach(f => putField(rec, f, (t.cf || {})[f.id], r && r.task));
      return rec;
    };
    const out = [];
    tasks.forEach(t => {
      const r = rawOf(t), rec = recordOf(t, r), tp = templateOf(t, r, rec);
      if (tp) { out.push(tp); rec.parent = tp.uuid; rec.recur = tp.recur; if (rec.imask == null) rec.imask = 1; }
      if (!tp || !r || r.head !== false) out.push(rec);
      ((r && r.history) || []).forEach(h => out.push(Object.assign({}, h)));
    });
    return out;
  }


  Object.assign(T, { readExport, parseDate, recurRule, ruleText, toPlan, toExport, uuidFor, isUuidPrefix, uuidMatch, uuidAtom, isTw, compact, local });
  try { module.exports = T; } catch (e) { /* the browser: T is the start-up TWA */ }
})();
