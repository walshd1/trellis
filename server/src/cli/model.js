"use strict";
/**
 * Reports, filters, modifications, urgency and export for the `trellis` command-line client. Pure: works on plain task and
 * project records (the shapes GET /v1/tasks and the snapshot hold) and takes `now` explicitly.
 *
 * Reused from the app (vendored by scripts/vendor.js, so the server package runs without app/):
 *   vendor/parse.js     Filter.compile: the app's filter language with its Taskwarrior terms (project:, +tag, -tag,
 *                       due.before:fri, priority:H, virtual tags +OVERDUE …) and QuickAdd.twDate (Taskwarrior date words);
 *   vendor/urgency.js   the urgency formula and Taskwarrior's default coefficients (app/lib/urgency.js);
 *   vendor/tw-prio.js   the shared H / M / L priority table (app/lib/tw-prio.js);
 *   vendor/taskwarrior.js the app's Taskwarrior export mapping (app/js/taskwarrior/taskwarrior.js TWA.toExport);
 *   vendor/twb.js       impliedDefaults: the tags, contexts, project and priority a context's filter gives a new task.
 */
const { QuickAdd, Filter } = require("../../vendor/parse.js");
const { ymd, stamp: ymdhm } = require("../../vendor/engine.js"); // local "YYYY-MM-DD" and "YYYY-MM-DDTHH:MM"
const U = require("../../vendor/urgency.js");
const TP = require("../../vendor/tw-prio.js");
const { CliError } = require("./config");

// the app's Taskwarrior module looks these up as browser globals (lib/sync-merge.js, lib/tw-prio.js)
globalThis.TrellisSyncMerge = globalThis.TrellisSyncMerge || require("../../vendor/sync-merge.js");
globalThis.TwPrio = globalThis.TwPrio || TP;
const TWA = require("../../vendor/taskwarrior.js");
globalThis.TWA = globalThis.TWA || TWA; // vendor/parse.js finds uuidAtom (uuid:<Taskwarrior uuid prefix>) on it, as in the app
const TWB = require("../../vendor/twb.js"); // app/lib/twb.js: a context's write defaults (impliedDefaults)

const DAY = 86400000;
const toMs = s => { if (!s) return null; const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(s)); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime() : null; };

const isDone = t => t.status === "done" || t.status === "archived";
const isOpen = t => !t.deletedAt && !isDone(t);
/** A start (defer) date still ahead: Taskwarrior's "waiting" (wait:). */
const deferred = (t, now) => !!t.start && (String(t.start).length > 10 ? String(t.start).slice(0, 16) > ymdhm(now) : String(t.start).slice(0, 10) > ymd(now));
/** Taskwarrior's status words for a Trellis task. */
const twStatus = (t, now) => (t.deletedAt ? "deleted" : isDone(t) ? "completed" : t.status === "waiting" || deferred(t, now) ? "waiting" : "pending");

/* ---------- reports ---------- */
const REPORTS = {
  next: { title: "Next", about: "actionable tasks (Inbox and Next, not deferred), most urgent first", base: (t, now) => isOpen(t) && (t.status === "next" || t.status === "inbox") && !deferred(t, now), sort: "urgency", page: true },
  list: { title: "List", about: "every open task", base: t => isOpen(t), sort: "urgency", status: true },
  all: { title: "All", about: "every task, done and deleted ones too", base: () => true, sort: "entry", status: true, done: true, deleted: true },
  completed: { title: "Completed", about: "done and archived tasks, newest first", base: t => !t.deletedAt && isDone(t), sort: "end", done: true },
  waiting: { title: "Waiting", about: "Waiting-for tasks and tasks deferred to a later start date", base: (t, now) => isOpen(t) && (t.status === "waiting" || deferred(t, now)), sort: "start" },
  someday: { title: "Someday", about: "Someday / Maybe", base: t => isOpen(t) && t.status === "someday", sort: "entry" },
};
const REPORT_NAMES = Object.keys(REPORTS);

/* ---------- urgency (app/lib/urgency.js with the app's Trellis → Taskwarrior facts, js/taskwarrior/urgency.js) ---------- */
function projPath(projects, id) { const out = []; let p = projects[id]; let n = 0; while (p && n++ < 20) { out.push(p.name || ""); p = p.parentId ? projects[p.parentId] : null; } return out; }
function urgencies(tasks, { projects = {}, active = {}, settings = {}, now = new Date() } = {}) {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const openRel = (t, kind) => (Array.isArray(t.relations) ? t.relations : []).filter(r => r && r.kind === kind && byId.has(r.taskId) && isOpen(byId.get(r.taskId))).map(r => r.taskId);
  const facts = {}, blocks = {};
  for (const t of tasks) {
    if (!isOpen(t)) continue;
    facts[t.id] = factsOf(t, { projects, active, now, openRel });
    blocks[t.id] = openRel(t, "blocking");
  }
  return U.scoreAll(facts, blocks, U.normalize(settings.urgency), now.getTime());
}
function factsOf(t, { projects = {}, active = {}, now = new Date(), openRel = () => [] }) {
  return { id: t.id, due: toMs(t.due), tags: t.tags || [], next: !!t.focused, annotations: (t.comments || []).length, project: projPath(projects, t.projectId), active: Object.hasOwn(active, t.id),
    scheduled: toMs(t.planned), created: t.createdAt || null, waiting: deferred(t, now), blocked: openRel(t, "blocked").length > 0, blocking: openRel(t, "blocking").length > 0,
    priority: TP.letter(t.priority || 0), text: t.title || "", props: {} };
}
function urgencyTerms(t, tasks, { projects = {}, active = {}, settings = {}, now = new Date() } = {}) {
  const byId = new Map(tasks.map(x => [x.id, x]));
  const openRel = (x, kind) => (Array.isArray(x.relations) ? x.relations : []).filter(r => r && r.kind === kind && byId.has(r.taskId) && isOpen(byId.get(r.taskId))).map(r => r.taskId);
  return U.terms(factsOf(t, { projects, active, now, openRel }), U.normalize(settings.urgency), now.getTime());
}

/* ---------- filters ---------- */
const STATUS_WORDS = {
  pending: (t, now) => isOpen(t) && !(t.status === "waiting" || deferred(t, now)), completed: t => !t.deletedAt && isDone(t), deleted: t => !!t.deletedAt,
  waiting: (t, now) => isOpen(t) && (t.status === "waiting" || deferred(t, now)), recurring: t => !t.deletedAt && !!t.recurrence,
  inbox: t => !t.deletedAt && t.status === "inbox", next: t => !t.deletedAt && t.status === "next", someday: t => !t.deletedAt && t.status === "someday", reference: t => !t.deletedAt && t.status === "reference",
  done: t => !t.deletedAt && t.status === "done", archived: t => !t.deletedAt && t.status === "archived", open: t => isOpen(t),
};
const GROUPING = /(^|\s)(?:or|and|xor)(\s|$)|[()]|\|\||&&/i;

/**
 * Compile filter words (Taskwarrior style: terms joined by spaces mean AND) into {test(task), limit, wantsDone, wantsDeleted}.
 *   status:<pending|completed|deleted|waiting|recurring|inbox|next|someday|reference|done|archived|open>
 *   uuid:<id or prefix>          a Trellis task id
 *   limit:<n|page>
 *   anything else                one term of the app's filter language (vendor/parse.js Filter.compile): project:Home,
 *                                +tag, -tag, @context, due.before:fri, priority:H, description.has:x, +OVERDUE, a bare word …
 * A filter with grouping (or, and, xor, parentheses, ||, &&) is handed to Filter.compile whole.
 */
function compileFilter(words, { projects = {}, tasks = [], active = {}, now = new Date() } = {}) {
  const src = words.join(" ").trim();
  const lim = Filter.limitOf(src);
  if (lim.error) throw new CliError(lim.error, 2);
  // project:Home.Garden (Taskwarrior's dotted path) names the project by its path: the filter language takes its id
  const rest = lim.query.replace(/(^|\s)((?:project|proj|pro)(?:\.[a-z]+)?):("[^"]+"|[^\s"()]+)/gi, (all, sp, key, v) => {
    const name = v.replace(/^"(.*)"$/, "$1");
    if (!name.includes(".")) return all;
    const p = projectByName(projects, name);
    return p ? `${sp}${key}:${p.id}` : all;
  });
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const ids = Object.keys(active);
  const ctx = { projects, now, weekStart: 1, tasks: byId, activeId: ids[0] || null, activeIds: ids }; // every started task is +ACTIVE
  const tests = []; let wantsDone = false, wantsDeleted = false;
  const tokens = GROUPING.test(rest) ? [] : (rest.match(/(?:[^\s"]+(?:"[^"]*")?|"[^"]*")+/g) || []);
  if (GROUPING.test(rest)) {
    const c = Filter.compile(rest, ctx);
    if (c.errors && c.errors.length) throw new CliError(c.errors.join(" "), 2);
    const real = /[+-](?:COMPLETED|PENDING)\b/.test(rest); // a status virtual tag inside a group: test the real record
    if (/\+COMPLETED\b/.test(rest)) wantsDone = true;
    tests.push(real ? t => c.test(t) : t => c.test(asOpen(t)));
  }
  for (const tok of tokens) {
    let m;
    if ((m = /^status:(\w*)$/i.exec(tok))) {
      const k = m[1].toLowerCase();
      if (!Object.hasOwn(STATUS_WORDS, k)) throw new CliError(`unknown status '${m[1]}': use ${Object.keys(STATUS_WORDS).join(", ")}`, 2);
      if (["completed", "done", "archived"].includes(k)) wantsDone = true;
      if (k === "deleted") wantsDeleted = true;
      tests.push(t => STATUS_WORDS[k](t, now)); continue;
    }
    if ((m = /^uuid:(\S+)$/i.exec(tok))) { // a Trellis id prefix, or a prefix of the Taskwarrior uuid (8+ hex digits)
      const v = m[1].toLowerCase(); const tw = TWA.isUuidPrefix(v) ? TWA.uuidMatch(v, tasks) : [];
      if (tw.length > 1) throw new CliError(`the uuid prefix '${m[1]}' matches ${tw.length} tasks; type more of it`, 2);
      tests.push(t => String(t.id).toLowerCase().startsWith(v) || t.id === tw[0]); continue;
    }
    // +tag / -tag (Taskwarrior): tagged / not tagged ("a" also matches the nested tag "a/b"); +UPPER / -UPPER are virtual tags
    if ((m = /^([+-])([^\s:@"+-][^\s:"]*)$/.exec(tok)) && !/^[A-Z]{2,}$/.test(m[2])) {
      const v = m[2].toLowerCase(), neg = m[1] === "-";
      const has = t => (t.tags || []).some(x => { const s = String(x).toLowerCase(); return s === v || s.startsWith(v + "/"); });
      tests.push(neg ? t => !has(t) : has); continue;
    }
    // +PENDING / +COMPLETED / +DELETED / +WAITING (and -…): Taskwarrior's status virtual tags, tested on the real record
    // (the open-looking copy below would never be completed or deleted)
    if ((m = /^([+-])(PENDING|COMPLETED|DELETED|WAITING)$/.exec(tok))) {
      const k = m[2].toLowerCase(), neg = m[1] === "-";
      if (!neg && k === "completed") wantsDone = true;
      if (!neg && k === "deleted") wantsDeleted = true;
      tests.push(neg ? t => !STATUS_WORDS[k](t, now) : t => STATUS_WORDS[k](t, now)); continue;
    }
    if ((m = /^-([A-Z]{2,})$/.exec(tok))) { const c = Filter.compile("+" + m[1], ctx); if (c.errors && c.errors.length) throw new CliError(`filter term '${tok}': ${c.errors.join(" ")}`, 2); tests.push(t => !c.test(asOpen(t))); continue; }
    const c = Filter.compile(tok, ctx);
    if (c.errors && c.errors.length) throw new CliError(`filter term '${tok}': ${c.errors.join(" ")}`, 2);
    tests.push(t => c.test(asOpen(t)));
  }
  return { test: t => tests.every(f => f(t)), limit: lim.limit, wantsDone, wantsDeleted, empty: !tests.length };
}
/** Filter.compile leaves done and deleted tasks out of every match; a report that shows them tests an open-looking copy. */
const asOpen = t => (isDone(t) || t.deletedAt ? Object.assign({}, t, { status: isDone(t) ? "next" : t.status, deletedAt: null }) : t);

/** Run a report: base set ∩ filter (∩ also, the active context), sorted. Returns the tasks with their urgency. */
function runReport(name, data, words, { active = {}, now = new Date(), also = null } = {}) {
  const R = REPORTS[name]; if (!R) throw new CliError(`unknown report '${name}'`, 2);
  const f = compileFilter(words, { projects: data.projects, tasks: data.tasks, active, now });
  const urg = urgencies(data.tasks, { projects: data.projects, active, settings: data.settings || {}, now });
  // an explicit status: term widens the report's base (`trellis list status:completed`)
  const base = f.wantsDone || f.wantsDeleted ? t => (f.wantsDeleted || !t.deletedAt) : t => R.base(t, now);
  let rows = data.tasks.filter(t => base(t) && f.test(t) && (!also || also(t))); // also: the active context's filter
  const by = {
    urgency: (a, b) => (urg[b.id] || 0) - (urg[a.id] || 0) || (a.createdAt || 0) - (b.createdAt || 0),
    entry: (a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)),
    end: (a, b) => (b.completedAt || b.archivedAt || b.deletedAt || 0) - (a.completedAt || a.archivedAt || a.deletedAt || 0),
    start: (a, b) => String(a.start || "9999").localeCompare(String(b.start || "9999")) || (a.createdAt || 0) - (b.createdAt || 0),
  }[R.sort];
  rows.sort(by);
  return { rows, urg, limit: f.limit != null ? f.limit : null };
}

/* ---------- working set: short numeric ids (Taskwarrior's working set) ---------- */
/** Every open task numbered 1… in creation order. Rebuilt by the report commands; other commands keep using the saved one. */
const buildWorkingSet = tasks => tasks.filter(isOpen).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id))).map(t => t.id);

/** Parse id words: 3, 3,5, 1-4, uuid:<id or unique prefix of ≥ 4 characters>, a full Trellis id (letters and digits, ≥ 12) or
 *  the Taskwarrior uuid the export gives a task, or a prefix of it (8 or more hex digits). null when a word is not an id. */
function parseIdWords(words) {
  const out = [];
  for (const w of words) {
    if (/^\d{1,6}(?:-\d{1,6})?(?:,\d{1,6}(?:-\d{1,6})?)*$/.test(w)) {
      for (const part of w.split(",")) { const [a, b] = part.split("-").map(Number); const lo = Math.min(a, b || a), hi = Math.max(a, b || a); if (hi - lo > 1000) throw new CliError(`the range ${part} is too long`, 2); for (let i = lo; i <= hi; i++) out.push({ num: i }); }
    } else if (/^uuid:[A-Za-z0-9_-]{4,80}$/i.test(w)) out.push({ ref: w.slice(5) });
    else if (/^(?=.*\d)(?=.*[a-z])[a-z0-9]{12,80}$/i.test(w) || TWA.isUuidPrefix(w)) out.push({ ref: w });
    else return null;
  }
  return out;
}
function resolveIds(refs, tasks, ws) {
  const out = [];
  for (const r of refs) {
    let t = null;
    if (r.num != null) { const id = ws[r.num - 1]; t = id ? tasks.find(x => x.id === id) : null; if (!t) throw new CliError(`no task ${r.num} in the working set: run \`trellis\` (or another report) to number the open tasks again`, 2); }
    else {
      const v = r.ref.toLowerCase();
      const exact = tasks.find(x => String(x.id).toLowerCase() === v || TWA.uuidFor(x.id) === v);
      let pre = exact ? [exact] : tasks.filter(x => String(x.id).toLowerCase().startsWith(v));
      if (!exact && TWA.isUuidPrefix(v)) { const tw = TWA.uuidMatch(v, tasks); pre = pre.concat(tasks.filter(x => tw.includes(x.id) && !pre.includes(x))); } // a Taskwarrior uuid prefix
      if (pre.length > 1) throw new CliError(`the id '${r.ref}' matches ${pre.length} tasks; type more of it`, 2);
      t = pre[0]; if (!t) throw new CliError(`no task with id '${r.ref}'`, 2);
    }
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/* ---------- modifications (add / modify) ---------- */
const ATTR = { project: "project", pro: "project", proj: "project", due: "due", scheduled: "planned", sched: "planned", planned: "planned", wait: "start", start: "start", priority: "priority", pri: "priority", status: "status", description: "title", desc: "title", title: "title", energy: "energy", estimate: "estimate", est: "estimate" };
const STATUS_SET = { pending: "next", next: "next", inbox: "inbox", waiting: "waiting", someday: "someday", reference: "reference", done: "done", completed: "done", archived: "archived" };
/**
 * Taskwarrior-style modifications: project:Name, +tag, -tag, @context, -@context, due:fri, scheduled:…, wait:… (the Trellis
 * start date), priority:H|M|L|none|0–5, status:…, energy:low|medium|high, estimate:<minutes>, description:"text"; an empty value
 * clears (due:). Other words are text (the new title for modify; the quick-add input for add). "--" ends modifications: the
 * rest is text as typed. Returns {set: {field: value}, project?: name|null, addTags, delTags, addCtx, delCtx, text}.
 */
function parseMods(words, { now = new Date(), forAdd = false } = {}) {
  const r = { set: {}, addTags: [], delTags: [], addCtx: [], delCtx: [], text: [] };
  let literal = false;
  for (const raw of words) {
    if (literal) { r.text.push(raw); continue; }
    if (raw === "--") { literal = true; continue; }
    let m;
    if ((m = /^\+([^\s+@:][^\s]*)$/.exec(raw))) { r.addTags.push(m[1].toLowerCase()); continue; }
    if (!forAdd && (m = /^-@([^\s]+)$/.exec(raw))) { r.delCtx.push(m[1].toLowerCase()); continue; }
    if (!forAdd && (m = /^-([^\s\-@:][^\s]*)$/.exec(raw)) && !/^\d/.test(m[1])) { r.delTags.push(m[1].toLowerCase()); continue; }
    if (!forAdd && (m = /^@([^\s]+)$/.exec(raw))) { r.addCtx.push(m[1].toLowerCase()); continue; }
    if ((m = /^([a-z]+):(.*)$/i.exec(raw)) && Object.hasOwn(ATTR, m[1].toLowerCase())) {
      const key = ATTR[m[1].toLowerCase()], val = m[2].replace(/^"(.*)"$/, "$1").trim();
      if (key === "project") { r.project = val || null; continue; }
      if (key === "title") { if (!val) throw new CliError("description can't be empty", 2); r.set.title = val; continue; }
      if (key === "priority") { const lv = val === "" ? 0 : TP.level(val); if (lv == null) throw new CliError(`priority '${val}': use H, M, L, none or 0–5`, 2); r.set.priority = lv; continue; }
      if (key === "status") { const st = STATUS_SET[val.toLowerCase()]; if (!st) throw new CliError(`status '${val}': use ${Object.keys(STATUS_SET).join(", ")}`, 2); r.set.status = st; continue; }
      if (key === "energy") { if (val && !["low", "medium", "high"].includes(val.toLowerCase())) throw new CliError("energy: use low, medium or high", 2); r.set.energy = val ? val.toLowerCase() : null; continue; }
      if (key === "estimate") { const n = val === "" ? null : Number(val.replace(/m(in)?$/i, "")); if (n !== null && !(n >= 0)) throw new CliError("estimate: a number of minutes", 2); r.set.estimate = n; continue; }
      if (val === "") { r.set[key] = null; continue; }
      const d = QuickAdd.twDate(val, now, { weekStart: 1 });
      if (!d) throw new CliError(`can't read the date '${val}' in ${m[1]}: (try fri, tomorrow, eom, now+2d, 2026-12-24)`, 2);
      r.set[key] = d; continue;
    }
    r.text.push(raw);
  }
  r.text = r.text.join(" ").trim();
  return r;
}
const projectByName = (projects, name) => {
  const v = String(name).toLowerCase();
  const live = Object.values(projects).filter(p => !p.deletedAt);
  return live.find(p => projPath(projects, p.id).reverse().join(".").toLowerCase() === v) || live.find(p => String(p.name || "").toLowerCase() === v) || null;
};
/** The PATCH fields a modification makes on task t (projectId resolved by the caller: see cli.js). */
function patchFor(t, mods) {
  const p = Object.assign({}, mods.set);
  if (mods.addTags.length || mods.delTags.length) p.tags = [...new Set((t.tags || []).filter(x => !mods.delTags.includes(String(x).toLowerCase())).concat(mods.addTags))];
  if (mods.addCtx.length || mods.delCtx.length) p.contexts = [...new Set((t.contexts || []).filter(x => !mods.delCtx.includes(String(x).toLowerCase())).concat(mods.addCtx))];
  if (mods.text) p.title = mods.text;
  return p;
}

/* ---------- formatting ---------- */
function ago(ms, now) {
  const d = Math.max(0, now.getTime() - ms);
  return d < 3600000 ? Math.max(1, Math.round(d / 60000)) + "min" : d < DAY ? Math.round(d / 3600000) + "h" : d < 14 * DAY ? Math.round(d / DAY) + "d" : d < 90 * DAY ? Math.round(d / (7 * DAY)) + "w" : d < 365 * DAY ? Math.round(d / (30 * DAY)) + "mo" : (d / (365 * DAY)).toFixed(1).replace(/\.0$/, "") + "y";
}
function relDate(s, now) {
  const ms = toMs(s); if (ms == null) return "";
  const timed = String(s).length > 10;
  if (!timed) {
    const days = Math.round((ms - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / DAY);
    return days === 0 ? "today" : days === 1 ? "tomorrow" : days === -1 ? "yesterday" : Math.abs(days) < 14 ? days + "d" : Math.abs(days) < 90 ? Math.round(days / 7) + "w" : Math.round(days / 30) + "mo";
  }
  const d = ms - now.getTime(), a = Math.abs(d), sg = d < 0 ? "-" : "";
  return a < 3600000 ? sg + Math.round(a / 60000) + "min" : a < DAY ? sg + Math.round(a / 3600000) + "h" : a < 14 * DAY ? sg + Math.round(a / DAY) + "d" : sg + Math.round(a / (7 * DAY)) + "w";
}
const overdue = (t, now) => !!t.due && isOpen(t) && (String(t.due).length > 10 ? String(t.due).slice(0, 16) < ymdhm(now) : String(t.due).slice(0, 10) < ymd(now));
const dueToday = (t, now) => !!t.due && isOpen(t) && String(t.due).slice(0, 10) === ymd(now) && !overdue(t, now);
const fmtUrg = v => (Math.round((v || 0) * 10) / 10).toFixed(1);

/* ---------- export ---------- */
/** Taskwarrior `task export` JSON (array) through the app's mapping (TWA.toExport). */
const twExport = (tasks, projects) => TWA.toExport(tasks, projects);

module.exports = {
  REPORTS, REPORT_NAMES, STATUS_WORDS, isDone, isOpen, deferred, twStatus, toMs, ymd, projPath, urgencies, urgencyTerms, compileFilter, runReport, buildWorkingSet,
  parseIdWords, resolveIds, parseMods, patchFor, projectByName, ago, relDate, overdue, dueToday, fmtUrg, twExport, uuidFor: TWA.uuidFor, QuickAdd, TP, impliedDefaults: TWB.impliedDefaults,
};
