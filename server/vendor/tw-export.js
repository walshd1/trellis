/* Vendored from the Trellis app (js/taskwarrior/taskwarrior.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Taskwarrior gap wave A (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-1 fixes"; prefix twa).
 * Taskwarrior is MIT-licensed; this is written from its documented behaviour (task(1), taskrc(5)), no code copied.
 * Module notes (the rest of this comment, moved for the start-up weight): CONTRACT.md, taskwarrior chapter, "Module notes kept out of start-up files".
 * Loads at start-up (an index.html script), main global TWA.
 * ACT handlers: twa-exp, twa-ahead, twa-qo, twa-export, twa-set. Registers: ROUTES, AFTER ×2, NAV_EXTRA,
 *   DRAWER_SECTIONS, ROW_META, SETTINGS_SECTIONS, COMPLETE_HOOKS ×2, SWEEP_HOOKS ×2, BODY. Strings: io.*, twa.*.
 *   Routes: object, blocked.
 * Tests: r11.smoke.js, r11.test.js, r12.smoke.js, safe-json.test.js, taskwarrior-r2.smoke.js, taskwarrior-r2.test.js,
 *   taskwarrior.test.js.
 */
"use strict";
const TWA = (() => {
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

  const hooks = {}; // hooks.afterApply(plan) → (rec, keyToId) => void, installed by the browser part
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
  function toExport(tasks, projects, opts = {}) {
    const P = {}; (Array.isArray(projects) ? projects : Object.values(projects || {})).forEach(p => { P[p.id] = p; });
    const byId = {}; tasks.forEach(t => { byId[t.id] = t; });
    const path = id => { const names = []; let p = P[id]; const seen = new Set(); while (p && !seen.has(p.id)) { seen.add(p.id); names.unshift(String(p.name || "").replace(/\./g, "_")); p = p.parentId ? P[p.parentId] : null; } return names.join("."); };
    const raw = t => (t.ext && t.ext.system === "taskwarrior" && t.ext.raw) || null;
    const uuidOf = t => { const r = raw(t); return r ? (r.task && r.task.uuid) || (r.template && r.template.uuid) : uuidFor(t.id); };
    // a raw date value is kept when it still means the same minute as the Trellis value (seconds survive the round trip)
    const dateOut = (rec, key, v) => { if (!v) { delete rec[key]; return; } const ms = fromLocal(v); const old = parseDate(rec[key]); if (old != null && local(old) === v) return; rec[key] = compact(ms); };
    const out = [];
    tasks.forEach(t => {
      const r = raw(t);
      const rec = Object.assign({}, (r && r.task) || {});
      rec.uuid = uuidOf(t); rec.description = t.title || "";
      if (t.projectId && P[t.projectId]) rec.project = path(t.projectId); else delete rec.project;
      if ((t.tags || []).length) rec.tags = t.tags.slice(); else delete rec.tags;
      const pl = TP.letter(t.priority || 0); if (pl) rec.priority = pl; else delete rec.priority;
      dateOut(rec, "due", t.due); dateOut(rec, "scheduled", t.planned); dateOut(rec, "until", t.expires);
      if (t.status === "someday" && !t.start) { if (!rec.wait || new Date(parseDate(rec.wait)).getUTCFullYear() < 9999) rec.wait = "99991230T000000Z"; } else dateOut(rec, "wait", t.start);
      const keep = (k, ms) => { if (ms == null) { delete rec[k]; return; } const old = parseDate(rec[k]); if (old == null || Math.floor(old / 1000) !== Math.floor(ms / 1000)) rec[k] = compact(ms); };
      // modified: the file's value while the task is unchanged since its import (ext.importedAt), else the last edit
      keep("entry", t.createdAt); const imp = t.ext && t.ext.importedAt; if (!(r && rec.modified && imp && (t.updatedAt || 0) <= imp + 5000)) keep("modified", t.updatedAt);
      const done = t.status === "done" || t.status === "archived";
      if (t.deletedAt) { rec.status = "deleted"; keep("end", t.deletedAt); } else if (done) { rec.status = "completed"; keep("end", t.completedAt); } else { rec.status = rec.status === "waiting" && rec.wait ? "waiting" : "pending"; delete rec.end; }
      const ann = (t.comments || []).filter(c => c && c.text).map(c => ({ entry: compact(c.at || t.createdAt || Date.now()), description: c.text }));
      if (ann.length) { const old = rec.annotations || []; rec.annotations = ann.map((a, i) => (old[i] && old[i].description === a.description && Math.floor((parseDate(old[i].entry) || 0) / 1000) === Math.floor(parseDate(a.entry) / 1000) ? old[i] : a)); } else delete rec.annotations;
      const dep = (t.relations || []).filter(x => x.kind === "blocked" && byId[x.taskId]).map(x => uuidOf(byId[x.taskId]));
      if (dep.length) rec.depends = dep; else delete rec.depends;
      // properties of the task's project, written under their own names (when the name is a valid UDA key)
      const p = P[t.projectId];
      ((p && p.fields) || []).forEach(f => {
        if (!/^[a-z][a-z0-9_]*$/i.test(f.name || "") || KNOWN.has(f.name)) return; const v = (t.cf || {})[f.id];
        if (v == null || v === "") { if (r && r.task && f.name in r.task) delete rec[f.name]; return; }
        if (f.type === "select") { const o = (f.options || []).find(x => x.id === v); if (o) rec[f.name] = o.name; }
        else if (f.type === "date") rec[f.name] = compact(fromLocal(v));
        else if (f.type === "number") rec[f.name] = r && r.task && typeof r.task[f.name] === "string" ? String(v) : v;
        else rec[f.name] = String(v);
      });
      if (t.recurrence && !t.deletedAt) {
        const tp = Object.assign({}, (r && r.template) || { uuid: uuidFor(t.id + "/template"), entry: rec.entry, mask: "-" });
        const was = r && r.template ? recurRule(r.template.recur) : null; // keep the file's spelling while the rule is the same
        tp.description = rec.description; tp.status = "recurring"; tp.recur = was && was.freq === t.recurrence.freq && was.interval === (t.recurrence.interval || 1) ? r.template.recur : ruleText(t.recurrence) || "weekly";
        ["project", "tags", "priority"].forEach(k => { if (rec[k] != null) tp[k] = rec[k]; else delete tp[k]; });
        if (!tp.due || !r) { if (rec.due) tp.due = rec.due; }
        const end = t.recurrence.ends && t.recurrence.ends.type === "on" && t.recurrence.ends.date;
        if (end) { const old = parseDate(tp.until); if (old == null || ymd(new Date(old)) !== end) tp.until = compact(fromLocal(end)); } else delete tp.until;
        out.push(tp);
        if (!r || r.head !== false) { rec.parent = tp.uuid; rec.recur = tp.recur; if (rec.imask == null) rec.imask = 1; out.push(rec); }
        ((r && r.history) || []).forEach(h => out.push(Object.assign({}, h)));
        return;
      }
      out.push(rec);
      ((r && r.history) || []).forEach(h => out.push(Object.assign({}, h)));
    });
    return out;
  }

  /** Task numbers from a Taskwarrior id list ("3", "2-5", "1,4,7"), or null when it is not one. */
  function parseIds(spec) {
    const s = String(spec || "").trim().replace(/^#/, ""); if (!/^\d+(?:-\d+)?(?:,\s*#?\d+(?:-\d+)?)*$/.test(s)) return null;
    const out = [];
    for (const part of s.split(/,\s*#?/)) { const [a, b] = part.split("-").map(Number); const lo = Math.min(a, b || a), hi = Math.max(a, b || a); if (hi - lo > 500) return null; for (let i = lo; i <= hi; i++) if (!out.includes(i)) out.push(i); }
    return out.length && out.length <= 500 ? out : null;
  }

  return { readExport, parseDate, recurRule, ruleText, toPlan, toExport, parseIds, uuidFor, isTw, compact, local, hooks };
})();
try { module.exports = TWA; } catch (e) { /* the browser: TWA is a global */ }

/* ======================================================================================================================
   Browser part (registries from js/core/ui-base.js and js/core/core.js).
   ====================================================================================================================== */
(function () {
  const inApp = (() => { try { return !!(ACT && BODY && SETTINGS_SECTIONS && S); } catch (e) { return false; } })();
  if (!inApp) return;
  const TT = (k, fb, v) => LX("twa." + k, fb, v);
  const W = { sid: { route: null, byNum: {}, byId: {}, next: 1 }, expired: [], ahead: 0 }; Object.assign(window, { TWAUI: W }); // state + test hooks
  const live = t => !!t && !t.deletedAt;
  /** Whether this device may write the record: a space it only views (viewer, commenter, pending) is never touched by a
      sweep here (red team R11-02: a viewer's sweep copied a space's tasks into Personal). */
  const writable = t => { const SP = typeof TrellisSpaces === "object" ? TrellisSpaces : null; return !(SP && SP.isSpaceRec && SP.isSpaceRec(t) && !SP.canEdit(t.workspaceId)); };
  /** Whether this device fills a series ahead: a writable record, and in a space only the member who made the carrier
      (the space's server keeps createdBy per record, so two members making the same occurrence id would be refused). */
  const fillsHere = t => { if (!writable(t)) return false; const SP = typeof TrellisSpaces === "object" ? TrellisSpaces : null; if (!(SP && SP.isSpaceRec && SP.isSpaceRec(t))) return true; const s = SP.get(t.workspaceId); return !t.createdBy || !!(s && s.memberId === t.createdBy); };

  /* ---------- filters: blocked / active / short-id lookups (js/core/parse.js Filter.setTasks) ---------- */
  Filter.setTasks(() => Object.assign({ byId: S.tasks, activeId: (S.settings.tracking && S.settings.tracking.taskId) || null, shortIds: S.settings.twaShortIds ? W.sid.byNum : null }, globalThis.TW2 && TW2.filterCtx ? TW2.filterCtx() : null)); // round 2: several timers, +ORPHAN (virtual-tags-and-timers.js)

  /* ---------- Blocked view (bug 4) ---------- */
  const blockedList = () => { const later = Engine.laterMap(S.projects, all(), ctx()); return all().filter(t => later.blocked.has(t.id)); };
  const blockersOf = t => (t.relations || []).filter(r => r.kind === "blocked").map(r => S.tasks[r.taskId]).filter(x => live(x) && isOpen(x));
  W.blockedList = blockedList;
  NAV_EXTRA.push({ group: "more", route: "blocked", get label() { return TT("navBlocked", "Blocked"); }, icon: "lock" });
  ROUTES.push(route => (route === "blocked" ? { kind: "twa-blocked", title: TT("navBlocked", "Blocked"), sub: TT("blockedSub", "Tasks waiting on another open task. They come back to Next when it is done."), noQuickAdd: true } : null));
  BODY["twa-blocked"] = () => {
    const ts = blockedList().sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    if (!ts.length) return emptyHTML("lock", esc(TT("blockedEmpty", "Nothing is blocked")), esc(TT("blockedEmptyText", "A task with an open “Blocked by” task waits here until that task is done.")));
    return `${listOpen(0, "twa-blocked")}${ts.map((t, i) => rowHTML(t, { ps: i + 1, sz: ts.length }) + `<div class="twa-by" role="listitem">${ic("lock")}<span>${esc(TT("waitingOn", "Waiting on"))}</span> ${blockersOf(t).map(b => `<button type="button" class="chip twa-bychip" data-act="open" data-id="${esc(b.id)}">${esc(b.title || "")}</button>`).join(" ")}</div>`).join("")}</div>`;
  };
  COMPLETE_HOOKS.push(t => {
    const freed = all().filter(x => isOpen(x) && (x.relations || []).some(r => r.kind === "blocked" && r.taskId === t.id) && !Engine.isBlocked(x, S.tasks));
    if (freed.length) toast(TT("nowAvail", "Now available: {title}", { title: freed.slice(0, 3).map(x => x.title).join(", ") + (freed.length > 3 ? " …" : "") }));
  });

  /* ---------- comment lines under titles (gap #8): the newest 1–3 comments with their dates, in every list ---------- */
  function commentLines() {
    const on = !!S.settings.twaComments;
    document.querySelectorAll("#viewBody .twa-anns").forEach(x => { if (!on) x.remove(); });
    if (!on) return;
    document.querySelectorAll("#viewBody .row[data-id]").forEach(row => {
      const t = S.tasks[row.dataset.id]; const main = row.querySelector(".row-main"); if (!t || !main) return;
      const cs = (t.comments || []).filter(c => c && c.text).slice(-3).reverse();
      const html = cs.map(c => `<span class="twa-ann"><span class="twa-ann-d">${esc(new Date(c.at || 0).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</span> ${esc(String(c.text).split(/\r?\n/)[0].slice(0, 140))}</span>`).join("");
      let box = main.querySelector(".twa-anns");
      if (!html) { if (box) box.remove(); return; }
      if (!box) { const title = main.querySelector(".row-title"); title.insertAdjacentHTML("afterend", '<div class="twa-anns"></div>'); box = main.querySelector(".twa-anns"); }
      if (box.innerHTML !== html) box.innerHTML = html;
    });
  }
  W.commentLines = commentLines;
  AFTER.push(commentLines);

  /* ---------- expiry date (gap #14, Taskwarrior until) ---------- */
  const expired = (t, now) => !!t.expires && (String(t.expires).length > 10 ? t.expires <= now.str : t.expires.slice(0, 10) < now.day);
  /** Move open tasks whose expiry passed to Trash (default) or Archive (settings.twaExpire = "archive"); one Undo toast. */
  function expireSweep() {
    const now = { str: nowStr(), day: today() }; const how = S.settings.twaExpire === "archive" ? "archive" : "trash";
    const hit = Object.values(S.tasks).filter(t => live(t) && isOpen(t) && expired(t, now) && writable(t));
    if (!hit.length) return [];
    const before = hit.map(t => clone(t));
    hit.forEach(t => {
      if (t.recurrence) t.recurrence = Object.assign({}, t.recurrence, { ends: { type: "on", date: String(t.expires).slice(0, 10) } }); // until ends the series
      logActivity(t, "expired", null, how);
      if (how === "archive") { Object.assign(t, { status: "archived", archivedAt: Date.now(), focused: false, expiredAt: Date.now() }); saveTask(t); }
      else { t.expiredAt = Date.now(); trashTask(t.id, { silent: true }); }
    });
    W.expired = hit.map(t => t.id);
    toast(TT("expiredToast", "Expired tasks moved away: {count}", { count: hit.length }), () => { before.forEach(b => { const t = S.tasks[b.id]; if (!t) return; Object.keys(t).forEach(k => { if (!(k in b)) delete t[k]; }); Object.assign(t, b); saveTask(t); }); scheduleRender(); });
    scheduleRender();
    return W.expired;
  }
  W.expireSweep = expireSweep;
  SWEEP_HOOKS.push(expireSweep);
  ROW_META.push(t => (t.expires && isOpen(t) ? `<span class="twa-exp" title="${esc(TT("expiresOn", "Expires {when}", { when: fmtExact(t.expires) }))}">${ic("clock")}${esc(TT("expiresOn", "Expires {when}", { when: fmtWhen(t.expires) }))}</span>` : ""));
  ACT["twa-exp"] = el => {
    const t = S.tasks[el.dataset.id]; if (!t) return; const v = el.value || null;
    const patch = { expires: v };
    if (t.recurrence) patch.recurrence = Object.assign({}, t.recurrence, { ends: v ? { type: "on", date: v.slice(0, 10) } : { type: "never" } });
    updateTask(t.id, patch); renderDrawer(); scheduleRender();
  };

  /* ---------- N occurrences ahead (gap #13, Taskwarrior recurrence.limit) ----------
     recurrence.ahead = N (0–10) on a repeating task keeps N future occurrences as real tasks. The rule lives on the last of
     them (the carrier); the earlier ones are plain tasks (twaSeries = the series id) that can be completed early without
     making a new one. Whenever fewer than N are open, the carrier's next occurrence is created and takes the rule over.
     Bounded: at most 10 ahead and 30 new tasks per pass, and only while the series has occurrences left.
     Only on devices that may edit the record (writable); in a shared space only the member who made the carrier fills it
     (fillsHere: one generator per series). Idempotent across that person's devices: an occurrence's id is derived from
     (series, anchor date), so two devices filling the same series make the same record, and an occurrence that already
     exists here (open, done or trashed) stops the fill instead of being made again. */
  /* Round 3 (bug 11): the series never ends because one occurrence went away, and an occurrence that exists is stepped
     over, not a stop. (a) The carrier trashed: the rule goes to the latest open occurrence left (handOver), so the
     series continues from there. (b) The next date's occurrence exists (open, done or trashed; e.g. the carrier moved
     back a day sits on the next date's id): the fill steps past it and goes on. The rule remembers the furthest date it
     has made (recurrence.twaLast), and dates up to it are never made again, so a purged middle occurrence stays gone
     (R11-02). Deterministic ids, one generator per space series and read-only spaces are unchanged. */
  const AHEAD_MAX = 10;
  const occDigits = nx => String(nx.due || nx.start || nx.reviewAt || nx.planned || "").slice(0, 16).replace(/[^0-9]/g, "");
  const occId = (sid, nx) => { const d = occDigits(nx); return d ? (String(sid) + "o" + d).slice(0, 200) : null; };
  const occKey = nx => { const d = occDigits(nx); return d ? (d + "0000").slice(0, 12) : ""; };
  /** The time a repeat counts from: its due, start, review or planned date, else now. */
  const fromAnchor = t => { const a = t.due || t.start || t.reviewAt || t.planned; if (!a) return Date.now(); const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(a); return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 23, m[5] ? +m[5] : 59).getTime(); };
  const seriesOf = t => (t.recurrence && t.recurrence.series) || t.id;
  /** (a) A trashed carrier hands its rule to the latest open occurrence of its series that is left. */
  function handOver() {
    let n = 0;
    Object.values(S.tasks).filter(t => t && t.deletedAt && t.recurrence && (t.recurrence.ahead || 0) > 0 && fillsHere(t)).forEach(gone => {
      const sid = seriesOf(gone);
      if (Object.values(S.tasks).some(x => live(x) && x.recurrence && seriesOf(x) === sid)) return; // the series still has a carrier
      // red team R12-05: only an occurrence in the carrier's workspace, and in a space one its member made, takes the rule
      const wsOf = r => (window.OrgWs && OrgWs.of ? OrgWs.of(r) : r.workspaceId || "default"); const home = wsOf(gone);
      const SPX = typeof TrellisSpaces === "object" && TrellisSpaces.isSpaceRec ? TrellisSpaces : null; const inSpace = !!(SPX && SPX.isSpaceRec(gone));
      const left = Object.values(S.tasks).filter(x => live(x) && isOpen(x) && x.twaSeries === sid && writable(x) && wsOf(x) === home && (!inSpace || x.createdBy === gone.createdBy)).sort((x, y) => (occKey(x) < occKey(y) ? 1 : occKey(x) > occKey(y) ? -1 : 0));
      if (!left.length) return;
      const to = left[0]; const last = [gone.recurrence.twaLast || "", occKey(gone)].sort().pop();
      to.recurrence = Object.assign({}, gone.recurrence, { series: sid, twaLast: last }); delete to.twaSeries; saveTask(to);
      if (!Store.get("tasks", to.id) || !Store.get("tasks", to.id).recurrence) return; // refused (roleGuard)
      gone.recurrence = null; gone.twaSeries = sid; saveTask(gone); n++; // restored later, it is a plain occurrence
    });
    return n;
  }
  /** Keep each repeating task's next occurrences made ahead of time (recurrence.ahead) on the device that fills them. → how many were made */
  function fillAhead() {
    let made = 0;
    handOver();
    const carriers = Object.values(S.tasks).filter(t => live(t) && isOpen(t) && t.recurrence && (t.recurrence.ahead || 0) > 0 && !t.recurrence.paused && fillsHere(t));
    carriers.forEach(car => {
      let cur = car, base = car; const sid = cur.recurrence.series || cur.id;
      const want = Math.min(AHEAD_MAX, Math.max(0, Math.floor(+cur.recurrence.ahead) || 0));
      const openCopies = () => Object.values(S.tasks).filter(x => live(x) && isOpen(x) && x.twaSeries === sid).length;
      let steps = 0;
      while (openCopies() < want && made < 30 && steps++ < 60) {
        const r = Engine.complete(clone(base), { now: new Date(), newId, completedAt: new Date(fromAnchor(base)) });
        if (!r.next) break;
        const nx = r.next; nx.recurrence = Object.assign({}, nx.recurrence, { series: sid }); delete nx.twaSeries;
        const oid = occId(sid, nx); const k = occKey(nx); const floor = (cur.recurrence && cur.recurrence.twaLast) || "";
        // (b) a date this series has reached already, or an occurrence that exists: step over it
        if ((k && floor && k <= floor) || (oid && Store.get("tasks", oid))) { base = nx; continue; }
        if (oid) nx.id = oid;
        nx.recurrence.twaLast = k > floor ? k : floor;
        placeInBuckets(nx, "new"); saveTask(nx); if (!Store.get("tasks", nx.id)) break; // refused (roleGuard): stop
        cur.recurrence = null; cur.twaSeries = sid; saveTask(cur);
        cur = nx; base = nx; made++;
      }
    });
    W.ahead += made; if (made) scheduleRender();
    return made;
  }
  W.fillAhead = fillAhead;
  SWEEP_HOOKS.push(fillAhead);
  COMPLETE_HOOKS.push(() => { setTimeout(fillAhead, 0); });
  ACT["twa-ahead"] = el => {
    const t = S.tasks[el.dataset.id]; if (!t || !t.recurrence) return;
    const n = Math.min(AHEAD_MAX, Math.max(0, Math.floor(+el.value) || 0));
    updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { ahead: n, series: t.recurrence.series || t.id }) }); fillAhead(); renderDrawer();
  };
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    const exp = `<label class="lbl twa-field">${esc(TT("expires", "Expires"))}<input class="ctl sm" type="date" data-act-change="twa-exp" data-id="${esc(t.id)}" value="${esc(t.expires ? String(t.expires).slice(0, 10) : "")}"></label>`;
    const ahead = t.recurrence ? `<label class="lbl twa-field">${esc(TT("ahead", "Occurrences ahead"))}<input class="ctl sm" type="number" min="0" max="${AHEAD_MAX}" data-act-change="twa-ahead" data-id="${esc(t.id)}" value="${esc(t.recurrence.ahead || 0)}"></label>` : "";
    return `<div class="twa-drawer">${exp}${ahead}</div>`;
  });

  /* ---------- short working-set ids (gap #15) ---------- */
  function numberRows() {
    const sid = W.sid; const on = !!S.settings.twaShortIds;
    if (!on) { document.querySelectorAll("#viewBody .twa-sid").forEach(x => x.remove()); return; }
    if (sid.route !== S.route) { sid.route = S.route; sid.byNum = {}; sid.byId = {}; sid.next = 1; } // renumber when the view opens
    document.querySelectorAll("#viewBody .row[data-id]").forEach(row => {
      const id = row.dataset.id; if (!S.tasks[id]) return;
      if (!sid.byId[id]) { sid.byId[id] = sid.next; sid.byNum[sid.next] = id; sid.next++; }
      const title = row.querySelector(".row-title"); if (!title) return;
      const old = title.querySelector(".twa-sid"); const n = String(sid.byId[id]);
      if (old) { if (old.textContent !== n) old.textContent = n; } else title.insertAdjacentHTML("afterbegin", `<span class="twa-sid mono">${n}</span>`);
    });
  }
  W.numberRows = numberRows;
  AFTER.push(numberRows);
  const idsFor = spec => { const ns = TWA.parseIds(spec); return ns ? ns.map(n => W.sid.byNum[n]).filter(id => live(S.tasks[id])) : null; };
  W.idsFor = idsFor;
  const isSpec = q => S.settings.twaShortIds && /^#?\d+(?:-\d+)?(?:,\s*#?\d+(?:-\d+)?)*$/.test(q) && (/^#/.test(q) || /[-,]/.test(q));
  /** In Quick Open, offer the tasks a typed id list names (#3, 2-5 …) above the other results. */
  function qoShortIds() {
    const inp = document.getElementById("w6u-qo-q"), box = document.getElementById("w6u-qo-list"); if (!inp || !box) return;
    box.querySelectorAll(".twa-qo").forEach(x => x.remove());
    const q = inp.value.trim(); if (!isSpec(q)) return;
    const ids = idsFor(q) || [];
    const one = ids.length === 1 && !/[-,]/.test(q);
    const label = !ids.length ? TT("qoNone", "No task has number {spec} in this list.", { spec: q }) : one ? TT("qoOpen", "Open task {n}: {title}", { n: q.replace(/^#/, ""), title: S.tasks[ids[0]].title || "" }) : TT("qoSelect", "Select tasks {spec} ({count})", { count: ids.length, spec: q.replace(/^#/, "") });
    box.insertAdjacentHTML("afterbegin", `<button type="button" class="w6u-qo-it twa-qo on" role="option" data-act="twa-qo" data-v="${esc(q)}" ${ids.length ? "" : "disabled"}><span class="w6u-qo-k">${ic("list")}</span><span class="w6u-qo-l">${esc(label)}</span></button>`);
    box.querySelectorAll(".w6u-qo-it:not(.twa-qo).on").forEach(x => x.classList.remove("on"));
  }
  /** Open the task a Quick Open id names, or select the tasks of an id list. → whether it named any */
  function qoPick(spec) {
    const ids = idsFor(spec) || []; if (!ids.length) return false;
    closeModal();
    if (ids.length === 1 && !/[-,]/.test(spec)) { openDrawer(ids[0]); return true; }
    S.sel = new Set(ids); scheduleRender(); return true;
  }
  W.qoPick = qoPick;
  ACT["twa-qo"] = el => qoPick(el.dataset.v);
  document.addEventListener("input", e => { if (e.target && e.target.id === "w6u-qo-q") qoShortIds(); });
  document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target && e.target.id === "w6u-qo-q" && document.querySelector("#w6u-qo-list .twa-qo:not([disabled])")) { e.preventDefault(); e.stopImmediatePropagation(); qoPick(e.target.value.trim()); } }, true);

  /* ---------- import plan extras: dependencies and properties after the tasks exist (js/io/import-ui.js applyPlan) ---------- */
  function afterApply(plan) {
    // keys: a slice of plan.twMeta's keys (js/io/import-ui.js applies them slice by slice, fn.keys() lists them); the index of
    // existing Taskwarrior tasks is built once, on the first slice (every task of the import exists by then)
    let extIdx = null;
    const fn = (rec, keyToId, keys) => {
      if (!extIdx) { extIdx = Object.create(null); Object.values(S.tasks).forEach(t => { if (live(t) && t.ext && t.ext.system === "taskwarrior") { extIdx[t.ext.id] = t.id; const r = t.ext.raw || {}; [r.task, r.template].concat(r.history || []).forEach(x => { if (x && x.uuid) extIdx[x.uuid] = t.id; }); } }); }
      const idOfUuid = u => keyToId[plan.twUuidKey[u]] || extIdx[u] || null;
      (keys || Object.keys(plan.twMeta)).forEach(key => {
        const id = keyToId[key]; const t = S.tasks[id]; if (!t) return; const m = plan.twMeta[key];
        m.depends.forEach(u => { const b = idOfUuid(u); if (b && b !== id && !(t.relations || []).some(r => r.kind === "blocked" && r.taskId === b)) relateTasks(id, b, "blocked"); });
        const p = S.projects[t.projectId];
        if (p && Object.keys(m.uda).length) {
          const cf = Object.assign({}, t.cf || {}); let grew = false; // the project is saved only when it gets a new property or option
          Object.keys(m.uda).forEach(name => {
            const def = plan.twFields.find(f => f.name === name) || { type: "text", options: [] };
            let f = (p.fields || []).find(x => String(x.name).toLowerCase() === name.toLowerCase());
            if (!f) { f = { id: newId(), name, type: def.type, icon: "" }; if (def.type === "select") f.options = []; if (def.type === "number") f.format = { style: "plain", decimals: "" }; p.fields = (p.fields || []).concat([f]); grew = true; }
            const v = m.uda[name];
            if (f.type === "select") { let o = (f.options || []).find(x => x.name === String(v)); if (!o) { o = { id: newId(), name: String(v), color: "" }; f.options = (f.options || []).concat([o]); grew = true; } cf[f.id] = o.id; }
            else if (f.type === "number") cf[f.id] = +v;
            else if (f.type === "date") { const ms = TWA.parseDate(v); cf[f.id] = ms == null ? String(v) : TWA.local(ms); }
            else cf[f.id] = String(v);
          });
          if (grew) saveProject(p); t.cf = cf;
        }
        t.ext = Object.assign({}, t.ext, { importedAt: Date.now() }); saveTask(t);
      });
    };
    fn.keys = () => Object.keys(plan.twMeta);
    fn.waits = key => ((plan.twMeta[key] || {}).depends || []).map(u => plan.twUuidKey[u]).filter(Boolean);
    return fn;
  }
  // io-extra's parseKind builds the plan through TWA.toPlan: each plan gets its after-apply step.
  TWA.hooks.afterApply = afterApply;

  /* ---------- Settings → Data → Taskwarrior ---------- */
  ACT["twa-export"] = () => {
    const d = window.IOXUI && IOXUI.dataNow ? IOXUI.dataNow() : { tasks: all(), projects: Object.values(S.projects) };
    const recs = TWA.toExport(d.tasks, d.projects);
    if (window.IOXUI && IOXUI.deliver) IOXUI.deliver(`trellis-${today()}.taskwarrior.json`, JSON.stringify(recs, null, 1), "application/json");
    return recs;
  };
  ACT["twa-set"] = el => { const k = el.dataset.k; S.settings[k] = el.type === "checkbox" ? el.checked || null : el.value || null; saveSettings(); scheduleRender(); };
  Object.assign(window.SETTINGS_CATEGORY_OF || {}, { twa: "data" });
  SETTINGS_SECTIONS.push({ id: "twa", title: () => "Taskwarrior", html: () => `<div class="fl-inline"><label class="btn sm io-file">${ic("note")}${esc(LX("io.twBtn", "Taskwarrior export (JSON)"))}<input type="file" hidden accept=".json,.jsonl,.txt,application/json,text/plain" data-act-change="io-import-taskwarrior"></label><button type="button" class="btn sm" data-act="twa-export">${ic("archive")}${esc(TT("expBtn", "Export Taskwarrior JSON"))}</button></div>
    <label class="switch"><input type="checkbox" data-act-change="twa-set" data-k="twaComments" ${S.settings.twaComments ? "checked" : ""}><span>${esc(TT("showComments", "Show comments under task titles"))}</span></label>
    <label class="switch"><input type="checkbox" data-act-change="twa-set" data-k="twaShortIds" ${S.settings.twaShortIds ? "checked" : ""}><span>${esc(TT("shortIds", "Short task numbers in lists"))}<div class="sub">${esc(TT("shortIdsSub", "Each list numbers its tasks 1, 2, 3… when you open it. Type #12 or 12-15 in Quick Open or a filter."))}</div></span></label>
    <label class="lbl">${esc(TT("expAction", "When a task's expiry date passes"))}<select class="ctl" data-act-change="twa-set" data-k="twaExpire"><option value="" ${S.settings.twaExpire !== "archive" ? "selected" : ""}>${esc(TT("expTrash", "Move it to the Trash"))}</option><option value="archive" ${S.settings.twaExpire === "archive" ? "selected" : ""}>${esc(TT("expArchive", "Archive it"))}</option></select></label>` });

  addStyle(`.twa-by{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:2px 12px 8px 44px;font-size:12px;color:var(--muted);border-bottom:1px solid var(--line)}.twa-by .i{width:13px;height:13px}
.twa-bychip{font-size:12px}.twa-anns{display:flex;flex-direction:column;gap:1px;margin-top:2px}.twa-ann{display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.twa-ann-d{font-variant-numeric:tabular-nums;opacity:.8}
.twa-sid{display:inline-block;min-width:1.6em;margin-right:6px;padding:0 4px;border-radius:4px;background:var(--surface-2);color:var(--muted);font-size:11px;text-align:center;vertical-align:1px}
.twa-drawer{display:flex;flex-wrap:wrap;gap:12px;margin:8px 0}.twa-field{display:flex;flex-direction:column;gap:4px;min-width:160px}.twa-small{font-size:12px}`);
})();
