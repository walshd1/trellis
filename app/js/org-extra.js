/* Trellis organisation & data-model extras (round-2 audit rows): Mindwtr 241 workspaces and 230 settings-sync groups,
 * Vikunja VK-H07 label descriptions, Things tags on areas and heading actions, Todoist favourite labels, Inbox sections,
 * archived sections, project comments and the activity log, OmniFocus tag / perspective ordering, Forecast tag and
 * availability in saved perspectives, TickTick tags in the sidebar and holiday-aware workday repeats, Super Productivity
 * project bookmarks (SP-A08) and sandboxed plugins (SP-D15).
 * Clean-room: written from the tools' public documentation and help pages; no code copied from Mindwtr or Vikunja (AGPL)
 * or any other app. Holiday rules are public calendar facts, computed here (fixed dates, Easter offsets, nth weekdays).
 *
 * Pure part (global OrgX, also module.exports for Node tests):
 *   easter(y)  nthWeekday(y, m, wd, n)  holidays(country, year) → Set<"YYYY-MM-DD">  isHoliday(date, cfg)
 *   holidayCountryFor(locale)  isWorkdayRule(rule)  skipHolidays(task, cfg) → {delta, from, to} | null  shiftDates(task, days)
 *   activityFeed(tasks, projects, opts)  tagTree(tags, meta, order)  sortByOrder(list, order)  pluginTask(t, projects)
 *   pluginFields(obj)  wsOf(record)  DEFAULT_WS
 * The UI part runs only in the browser (registries from js/core/ui-base.js); see CONTRACT.md "Workspaces" for the data model. */
"use strict";
const OrgX = (() => {
  const pad2 = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const parse = s => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
  const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const DEFAULT_WS = "default";
  const wsOf = r => (r && r.workspaceId) || DEFAULT_WS;

  /* ---------- holidays ---------- */
  /** Gregorian Easter Sunday (anonymous Gregorian algorithm). */
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }
  /** nth weekday of a month (m 0-based, wd 0=Sun); n = -1 → the last one. */
  function nthWeekday(y, m, wd, n) {
    if (n > 0) { const first = new Date(y, m, 1); return new Date(y, m, 1 + ((wd - first.getDay() + 7) % 7) + 7 * (n - 1)); }
    const last = new Date(y, m + 1, 0); return new Date(y, m, last.getDate() - ((last.getDay() - wd + 7) % 7));
  }
  const fixed = (m, d) => y => new Date(y, m - 1, d);
  const E = off => y => addD(easter(y), off);
  const N = (m, wd, n) => y => nthWeekday(y, m - 1, wd, n);
  // obs: "us" = Saturday → Friday, Sunday → Monday; "sub" = weekend (or a clash) → next free weekday; from = first year
  const COUNTRIES = {
    US: { name: "United States", rules: [[fixed(1, 1), "us"], [N(1, 1, 3)], [N(2, 1, 3)], [N(5, 1, -1)], [fixed(6, 19), "us", 2021], [fixed(7, 4), "us"], [N(9, 1, 1)], [N(10, 1, 2)], [fixed(11, 11), "us"], [N(11, 4, 4)], [fixed(12, 25), "us"]] },
    GB: { name: "United Kingdom (England and Wales)", rules: [[fixed(1, 1), "sub"], [E(-2)], [E(1)], [N(5, 1, 1)], [N(5, 1, -1)], [N(8, 1, -1)], [fixed(12, 25), "sub"], [fixed(12, 26), "sub"]] },
    CA: { name: "Canada (federal)", rules: [[fixed(1, 1), "sub"], [E(-2)], [y => { const d = new Date(y, 4, 24); return addD(d, -((d.getDay() + 6) % 7)); }], [fixed(7, 1), "sub"], [N(9, 1, 1)], [fixed(9, 30), "sub", 2021], [N(10, 1, 2)], [fixed(11, 11), "sub"], [fixed(12, 25), "sub"], [fixed(12, 26), "sub"]] },
    AU: { name: "Australia (national)", rules: [[fixed(1, 1), "sub"], [fixed(1, 26), "sub"], [E(-2)], [E(1)], [fixed(4, 25)], [N(6, 1, 2)], [fixed(12, 25), "sub"], [fixed(12, 26), "sub"]] },
    DE: { name: "Germany (national)", rules: [[fixed(1, 1)], [E(-2)], [E(1)], [fixed(5, 1)], [E(39)], [E(50)], [fixed(10, 3)], [fixed(12, 25)], [fixed(12, 26)]] },
    FR: { name: "France", rules: [[fixed(1, 1)], [E(1)], [fixed(5, 1)], [fixed(5, 8)], [E(39)], [E(50)], [fixed(7, 14)], [fixed(8, 15)], [fixed(11, 1)], [fixed(11, 11)], [fixed(12, 25)]] },
    ES: { name: "Spain (national)", rules: [[fixed(1, 1)], [fixed(1, 6)], [E(-2)], [fixed(5, 1)], [fixed(8, 15)], [fixed(10, 12)], [fixed(11, 1)], [fixed(12, 6)], [fixed(12, 8)], [fixed(12, 25)]] },
    NL: { name: "Netherlands", rules: [[fixed(1, 1)], [E(1)], [y => { const d = new Date(y, 3, 27); return d.getDay() === 0 ? new Date(y, 3, 26) : d; }], [E(39)], [E(50)], [fixed(12, 25)], [fixed(12, 26)]] },
  };
  const memo = {};
  /** Public holidays of `country` falling in `year` (observed days included). */
  function holidays(country, year) {
    const C = COUNTRIES[country]; if (!C) return new Set();
    const key = country + year; if (memo[key]) return memo[key];
    const out = new Set();
    [year - 1, year, year + 1].forEach(y => {
      const set = new Set(); const subs = [];
      C.rules.forEach(([fn, obs, from]) => { if (from && y < from) return; const d = fn(y); if (obs === "sub") subs.push(d); else { set.add(ymd(d)); if (obs === "us") { if (d.getDay() === 6) set.add(ymd(addD(d, -1))); if (d.getDay() === 0) set.add(ymd(addD(d, 1))); } } });
      subs.sort((a, b) => a - b).forEach(d => { // the day itself, then a substitute weekday when it falls on a weekend or another holiday
        const clash = set.has(ymd(d)); set.add(ymd(d)); let s = d;
        if (d.getDay() === 0 || d.getDay() === 6 || clash) { do { s = addD(s, 1); } while (s.getDay() === 0 || s.getDay() === 6 || set.has(ymd(s))); set.add(ymd(s)); }
      });
      set.forEach(x => { if (+x.slice(0, 4) === year) out.add(x); });
    });
    return (memo[key] = out);
  }
  /** Country code from a locale ("en-US" → "US", "de" → "DE"), or "" when there are no bundled rules for it. */
  function holidayCountryFor(locale) {
    const m = /^([a-z]{2,3})(?:[-_]([A-Za-z]{2}))?/i.exec(String(locale || "")); if (!m) return "";
    const region = (m[2] || "").toUpperCase(); if (COUNTRIES[region]) return region;
    if (region === "UK") return "GB";
    return region ? "" : ({ de: "DE", fr: "FR", es: "ES", nl: "NL" }[m[1].toLowerCase()] || "");
  }
  /** cfg {country, dates: ["YYYY-MM-DD" | "MM-DD" (every year)]} */
  function isHoliday(date, cfg = {}) {
    const d = String(date).slice(0, 10);
    if ((cfg.dates || []).some(x => x === d || (/^\d{2}-\d{2}$/.test(x) && d.slice(5) === x))) return true;
    return !!cfg.country && holidays(cfg.country, +d.slice(0, 4)).has(d);
  }
  /** "Every weekday" (weekly on Mon–Fri) repeats are workday repeats; any rule can opt in with skipHolidays: true. */
  function isWorkdayRule(r) {
    if (!r) return false; if (r.skipHolidays === true) return true; if (r.skipHolidays === false) return false;
    return r.freq === "week" && (r.interval || 1) === 1 && Array.isArray(r.byDay) && r.byDay.length === 5 && [1, 2, 3, 4, 5].every(x => r.byDay.includes(x));
  }
  const DATE_FIELDS = ["due", "start", "planned", "end", "reviewAt"];
  /** Move every date field by `days` (date-only stays date-only, times kept). Returns a patch. */
  function shiftDates(t, days) {
    const out = {};
    DATE_FIELDS.forEach(k => { const v = t[k]; if (!v) return; out[k] = ymd(addD(parse(v), days)) + String(v).slice(10); });
    return out;
  }
  /** For the next instance of a workday repeat that landed on a holiday: how far to move it (to the next allowed day). */
  function skipHolidays(t, cfg = {}) {
    const r = t && t.recurrence; if (!isWorkdayRule(r)) return null;
    const anchor = t.due || t.planned || t.start; if (!anchor) return null;
    const from = String(anchor).slice(0, 10); if (!isHoliday(from, cfg)) return null;
    const allowed = r.freq === "week" && Array.isArray(r.byDay) && r.byDay.length ? r.byDay : [1, 2, 3, 4, 5];
    let d = parse(from), n = 0;
    do { d = addD(d, 1); n++; } while (n < 370 && (!allowed.includes(d.getDay()) || isHoliday(ymd(d), cfg)));
    return n >= 370 ? null : { delta: n, from, to: ymd(d) };
  }

  /* ---------- activity log ---------- */
  const DONE_ST = ["done", "archived"];
  /** One feed of task history across projects (Todoist activity log). opts {projectId, kind: all|added|completed|changed|deleted|comments, limit, before} */
  function activityFeed(tasks, projects, opts = {}) {
    const out = [];
    const kindOf = e => e.field === "created" ? "added" : e.field === "deleted" ? "deleted" : e.field === "status" && DONE_ST.includes(e.to) && e.to === "done" ? "completed" : e.field === "status" && e.from === "done" ? "reopened" : "changed";
    (Array.isArray(tasks) ? tasks : Object.values(tasks || {})).forEach(t => {
      if (!t) return;
      if (opts.projectId && t.projectId !== opts.projectId) return;
      const acts = Array.isArray(t.activity) ? t.activity : [];
      acts.forEach(e => { if (e && e.at) out.push({ at: e.at, kind: kindOf(e), field: e.field, from: e.from, to: e.to, by: e.by || "you", taskId: t.id, title: t.title || "", projectId: t.projectId || null }); });
      if (!acts.some(e => e.field === "created") && t.createdAt) out.push({ at: t.createdAt, kind: "added", field: "created", taskId: t.id, title: t.title || "", projectId: t.projectId || null, by: "you" });
      if (t.completedAt && !acts.some(e => e.field === "status" && e.to === "done")) out.push({ at: t.completedAt, kind: "completed", field: "status", to: "done", taskId: t.id, title: t.title || "", projectId: t.projectId || null, by: "you" });
    });
    (Array.isArray(projects) ? projects : Object.values(projects || {})).forEach(p => {
      if (!p || (opts.projectId && p.id !== opts.projectId)) return;
      (p.comments || []).forEach(c => { if (c && c.at) out.push({ at: c.at, kind: "comments", field: "comment", to: c.text, projectId: p.id, title: p.name || "", by: c.by || "you" }); });
      if (p.createdAt) out.push({ at: p.createdAt, kind: "added", field: "project", projectId: p.id, title: p.name || "", by: "you", project: true });
      if (p.completedAt) out.push({ at: p.completedAt, kind: "completed", field: "project", projectId: p.id, title: p.name || "", by: "you", project: true });
    });
    const k = opts.kind && opts.kind !== "all" ? opts.kind : null;
    const list = out.filter(e => !k || e.kind === k || (k === "changed" && e.kind === "reopened")).filter(e => !opts.before || e.at < opts.before).sort((a, b) => b.at - a.at);
    return opts.limit ? list.slice(0, opts.limit) : list;
  }

  /* ---------- tags ---------- */
  /** Sort names by a saved order (names not in it follow, alphabetically). */
  function sortByOrder(list, order) {
    const pos = {}; (order || []).forEach((x, i) => { if (!(x in pos)) pos[x] = i; });
    return list.slice().sort((a, b) => (a in pos ? pos[a] : 1e9) - (b in pos ? pos[b] : 1e9) || String(a).localeCompare(String(b)));
  }
  /** Nested tag list: [{tag, depth}] with children under parents (meta[tag].parent), each level in saved order. Cycles are cut. */
  function tagTree(tags, meta = {}, order = []) {
    const set = new Set(tags); const parentOf = t => { const p = meta[t] && meta[t].parent; return p && set.has(p) && p !== t ? p : null; };
    const kids = {}; const roots = [];
    tags.forEach(t => { let p = parentOf(t); const seen = new Set([t]); let q = p; while (q) { if (seen.has(q)) { p = null; break; } seen.add(q); q = parentOf(q); } if (p) (kids[p] = kids[p] || []).push(t); else roots.push(t); });
    const out = []; const walk = (list, depth) => sortByOrder(list, order).forEach(t => { out.push({ tag: t, depth }); if (kids[t]) walk(kids[t], depth + 1); });
    walk(roots, 0); return out;
  }
  /** A tag and every tag nested under it. */
  function tagFamily(tag, meta = {}) {
    const out = new Set([tag]); let grew = true;
    while (grew) { grew = false; Object.keys(meta).forEach(t => { const p = meta[t] && meta[t].parent; if (p && out.has(p) && !out.has(t)) { out.add(t); grew = true; } }); }
    return out;
  }

  /* ---------- plugin API (sanitizing both directions) ---------- */
  const STATUSES = ["inbox", "next", "waiting", "someday", "reference", "done"];
  const DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
  function pluginTask(t, projects = {}) {
    const p = t.projectId && projects[t.projectId];
    return { id: t.id, title: t.title || "", notes: String(t.notes || "").slice(0, 5000), status: t.status, done: DONE_ST.includes(t.status), due: t.due || null, planned: t.planned || null, start: t.start || null,
      tags: (t.tags || []).slice(), contexts: (t.contexts || []).slice(), priority: t.priority || 0, projectId: t.projectId || null, project: p ? p.name : null, timeSpent: t.timeSpent || 0, estimate: t.estimate || null };
  }
  /** Fields a plugin may set on a task; anything else is dropped. Returns {fields, errors}. */
  function pluginFields(o) {
    const f = {}; const errors = [];
    if (!o || typeof o !== "object") return { fields: f, errors: ["fields must be an object"] };
    if (o.title !== undefined) { if (typeof o.title === "string" && o.title.trim()) f.title = o.title.trim().slice(0, 500); else errors.push("title must be text"); }
    if (o.notes !== undefined) f.notes = String(o.notes).slice(0, 20000);
    ["due", "planned", "start"].forEach(k => { if (o[k] === undefined) return; if (o[k] === null || o[k] === "") f[k] = null; else if (typeof o[k] === "string" && DATE_RE.test(o[k])) f[k] = o[k]; else errors.push(k + " must be YYYY-MM-DD or YYYY-MM-DDTHH:MM"); });
    if (o.status !== undefined) { if (STATUSES.includes(o.status)) f.status = o.status; else errors.push("unknown status"); }
    ["tags", "contexts"].forEach(k => { if (o[k] === undefined) return; if (Array.isArray(o[k])) f[k] = [...new Set(o[k].map(x => String(x).trim().replace(/^[#@]/, "").toLowerCase()).filter(Boolean))].slice(0, 30); else errors.push(k + " must be a list"); });
    if (o.priority !== undefined) { const n = Math.round(+o.priority); if (n >= 0 && n <= 5) f.priority = n; else errors.push("priority must be 0–5"); }
    if (o.estimate !== undefined) { const n = Math.round(+o.estimate); if (o.estimate === null) f.estimate = null; else if (n > 0 && n < 100000) f.estimate = n; else errors.push("estimate must be minutes"); }
    if (o.projectId !== undefined) f.projectId = o.projectId === null ? null : String(o.projectId);
    return { fields: f, errors };
  }

  return { DEFAULT_WS, wsOf, easter, nthWeekday, holidays, COUNTRIES, holidayCountryFor, isHoliday, isWorkdayRule, shiftDates, skipHolidays, activityFeed, sortByOrder, tagTree, tagFamily, pluginTask, pluginFields, ymd };
})();
if (typeof module !== "undefined") module.exports = OrgX;

/* ==========================================================================================================================
   Browser part
   ========================================================================================================================== */
if (typeof window !== "undefined" && typeof S !== "undefined" && typeof ACT !== "undefined") (() => {
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("ox." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const TS = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage : null);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const ui = () => (S.ui.ox = S.ui.ox || {});
  const curRoute = () => String(S.route || "");
  const rerender = () => { headKey = null; render(); };
  /** After a form in the list area: leave the field (renders wait while you type there) and redraw. */
  const blurBody = () => { const ae = document.activeElement; const vb = $("#viewBody"); if (ae && ae.blur && vb && vb.contains(ae)) ae.blur(); headKey = null; render(); };
  const SECTION_CAT = { "ox-ws": "data", "ox-sync": "sync", "ox-hol": "calendar", "ox-forecast": "calendar", "ox-plugins": "integrations" };
  if (window.SETTINGS_CATEGORY_OF) Object.assign(window.SETTINGS_CATEGORY_OF, SECTION_CAT);

  /* ======================================================================
     1. Workspaces (Mindwtr 241): separate sets of projects, areas and tasks
     Records carry `workspaceId` (absent = the default workspace). js/core/store.js keeps every workspace's records in its
     canonical maps; this sets its view filter to the open workspace, so S.tasks / S.projects / S.pages (the views) list
     only the open workspace's records (every list, count and view), while a lookup by id still finds any record and
     storage and sync read the canonical maps (Store.state() / Store.snapshot()). Areas live in settings.areas, which holds
     every workspace's areas (a plain array: storage, sync and backups serialise it as it is); the open workspace's areas
     are the Store view of it, visibleAreas() (js/core/core.js; the same view filter, Store.visible("areas", a)).
     ====================================================================== */
  const DEF = OrgX.DEFAULT_WS;
  const wsList = () => (Array.isArray(S.settings.workspaces) ? S.settings.workspaces : []).filter(w => w && w.id && !w.deleted);
  const multi = () => wsList().some(w => w.id !== DEF);
  let active = (TS() && TS().meta.get("workspace", DEF)) || DEF;
  const activeWs = () => (active !== DEF && !wsList().some(w => w.id === active) ? DEF : active);
  const wsName = id => { const w = wsList().find(x => x.id === id); return w ? w.name : id === DEF ? IT("wsDefault", "Personal") : id; };
  const wsOf = OrgX.wsOf;
  const visibleIn = r => !multi() || wsOf(r) === activeWs();
  /** Every record of a collection ("tasks" | "projects" | "pages"), every workspace (js/core/store.js canonical map). */
  const allRecords = name => Store.records(name);
  const recsOf = o => Object.values(o || {}).filter(Boolean);
  const seen = { settings: null };
  const knownAreaIds = new Set();
  /** The views (js/core/store.js) show the open workspace while there is more than one; the filter is set again when the open
   *  workspace or the workspace list changes (switching, a settings write, a sync, a restore). */
  let viewKey = "";
  function syncView() {
    const key = multi() ? "ws:" + activeWs() : "";
    if (key === viewKey) return; viewKey = key;
    Store.setView(key ? (coll, r) => wsOf(r) === activeWs() : null);
  }
  /** A collection replaced wholesale (live snapshot, restore; js/core/store.js replaceAll interceptor): records of other
   *  workspaces that a single-workspace dataset (a backup of one workspace) does not mention are carried over. */
  Store.intercept(op => {
    if (op.kind !== "replace" || op.coll === "settings" || !op.rec || !multi()) return;
    const prev = Store.all(op.coll); const coll = op.rec; if (prev === coll) return;
    const act = activeWs();
    if (!recsOf(coll).some(r => wsOf(r) !== act)) Object.keys(prev).forEach(k => { if (!own(coll, k) && prev[k] && wsOf(prev[k]) !== act) coll[k] = prev[k]; });
  }, Store.PRIO.INTERCEPT);
  /** settings.areas holds every workspace's areas. An area added here without a workspace (not seen before, so not a
   *  default-workspace area from storage or a sync) gets the open workspace; every area gets a tags list.
   *  full: the list came with a sync apply (authoritative: nothing in it is new here). */
  function normAreas(full) {
    const st = S.settings; if (!st) return;
    const newObj = seen.settings !== st; seen.settings = st;
    if (!Array.isArray(st.areas)) st.areas = [];
    const on = multi();
    if (on && st.areas.some(a => !a)) st.areas = st.areas.filter(Boolean);
    const arr = st.areas; const act = activeWs();
    if (on && !full && !newObj) arr.forEach(a => { if (a && !a.workspaceId && !knownAreaIds.has(a.id)) a.workspaceId = act; }); // created here
    arr.forEach(a => { if (!a) return; knownAreaIds.add(a.id); if (!Array.isArray(a.tags)) a.tags = []; });
  }
  /** A replaced settings object (a restore) whose area list holds only the open workspace's areas (an older or
   *  single-workspace backup) keeps the other workspaces' areas, as records are kept (js/core/store.js replace interceptor). */
  Store.intercept(op => {
    if (op.kind !== "replace" || op.coll !== "settings" || !op.rec || !S.settings || op.rec === S.settings) return;
    const inc = op.rec; const wl = (Array.isArray(inc.workspaces) ? inc.workspaces : []).filter(w => w && w.id && !w.deleted);
    if (!wl.some(w => w.id !== DEF)) return;
    const act = active !== DEF && !wl.some(w => w.id === active) ? DEF : active;
    const mine = (Array.isArray(inc.areas) ? inc.areas : []).filter(Boolean); if (mine.some(a => wsOf(a) !== act)) return; // a full list
    const ids = new Set(mine.map(a => a.id));
    const others = (Array.isArray(S.settings.areas) ? S.settings.areas : []).filter(a => a && wsOf(a) !== act && !ids.has(a.id));
    if (others.length) inc.areas = mine.concat(others);
  }, Store.PRIO.INTERCEPT);
  function settingsDefaults() {
    const st = S.settings; if (!st) return;
    if (st.forecastTag === undefined) st.forecastTag = "";
    if (st.tagMeta === undefined) st.tagMeta = {};
    if (st.tagOrder === undefined) st.tagOrder = [];
  }
  let normBusy = false, scopeDepth = 0, scopeRender = false;
  function normalizeAll(full) {
    if (normBusy || scopeDepth || !S.settings) return; normBusy = true;
    try { settingsDefaults(); normAreas(full); syncView(); } catch (e) { console.error(e); } finally { normBusy = false; }
  }
  /** Every workspace's data, as plain objects (sync snapshots, js/sync/sync.js syncLiveState). */
  window.wsFullState = function () {
    normalizeAll();
    const f = Store.snapshot(); // js/core/store.js: the canonical maps as plain objects
    f.settings = Object.assign({}, S.settings, { areas: Array.from(S.settings.areas || []) });
    return f;
  };
  // the sync snapshot (js/core/store.js Store.snapshot({sync: true}), js/sync/sync.js syncLiveState) is wsFullState's
  Store.snapshotHook("before", () => normalizeAll());
  Store.snapshotHook("shape", f => { f.settings = Object.assign({}, S.settings, { areas: Array.from(S.settings.areas || []) }); return f; });
  window.wsActive = activeWs;
  /** Every workspace's records as arrays (backups, exports, reminders, import dedupe; see CONTRACT.md "Workspaces"). */
  window.wsAllData = function () {
    const f = window.wsFullState();
    return { tasks: Object.values(f.tasks), projects: Object.values(f.projects), areas: f.settings.areas || [], settings: f.settings };
  };
  /** Run fn (synchronously) with every workspace visible: Object.values(S.tasks), all(), S.settings.areas and the views'
   *  helpers then see every record (the lifecycle sweep, SWEEP_HOOKS, "all workspaces" search; js/core/store.js withView(null)).
   *  Renders asked for meanwhile are deferred until the scope ends. Nested calls share one scope. */
  window.wsAllScope = function (fn) {
    if (!multi() && !viewKey) return fn();
    if (scopeDepth === 0) normalizeAll(true);
    scopeDepth++;
    try { return Store.withView(null, fn); } finally {
      if (--scopeDepth === 0) { normalizeAll(true); if (scopeRender) { scopeRender = false; if (typeof scheduleRender === "function") scheduleRender(); } }
    }
  };
  /** Records carried over by a restore: when the incoming collection holds only the open workspace (an older or
   *  single-workspace backup), the other workspaces' records are kept; a full backup replaces everything. */
  let carried = false;
  window.wsCarryOver = function (name, incoming) {
    if (name === "settings") { // called last: a restore that kept other workspaces' records keeps their workspace entries too
      const did = carried; carried = false;
      if (!did || !incoming || typeof incoming !== "object") return incoming;
      const inc = Array.isArray(incoming.workspaces) ? incoming.workspaces.slice() : [];
      ensureDefaultEntry().forEach(w => { if (!inc.some(x => x && x.id === w.id)) inc.push(w); });
      incoming.workspaces = inc; return incoming;
    }
    const prev = Store.all(name); if (!incoming || !prev || prev === incoming || !multi()) return incoming;
    const act = activeWs();
    if (!recsOf(incoming).some(r => wsOf(r) !== act)) recsOf(prev).forEach(r => { if (r.id && wsOf(r) !== act && !own(incoming, r.id)) { incoming[r.id] = r; carried = true; } });
    return incoming;
  };
  // Hooks: render (every redraw: areas and the view filter), saves (stamp new records)
  if (typeof render === "function") render = (orig => function () { if (scopeDepth) { scopeRender = true; return; } normalizeAll(); return orig.apply(this, arguments); })(render); // eslint-disable-line no-global-assign
  if (typeof renderBody === "function") renderBody = (orig => function () { if (scopeDepth) { scopeRender = true; return; } normalizeAll(); return orig.apply(this, arguments); })(renderBody); // eslint-disable-line no-global-assign
  const stampNew = (name, r, isTask) => {
    if (!r || !r.id || Store.has(name, r.id) || r.workspaceId !== undefined || !multi()) return;
    // a repeat's next copy (or a duplicate) stays with its original, wherever it was made (sweep, reminder, other workspace)
    const src = isTask && r.copiedFrom && S.tasks[r.copiedFrom];
    const p = isTask && r.projectId && S.projects[r.projectId];
    const ws = src ? wsOf(src) : p ? wsOf(p) : activeWs(); if (ws !== DEF) r.workspaceId = ws;
  };
  // a new task or project saved here gets its workspace (js/core/store.js interceptor on saves, before the record is placed in S)
  Store.intercept(op => { if (op.touch && (op.coll === "tasks" || op.coll === "projects")) { try { stampNew(op.coll, op.rec, op.coll === "tasks"); } catch (e) { /* */ } } }, Store.PRIO.INTERCEPT);
  // js/core/store.js: a settings write normalises first (interceptor; after js/wave5-big.js's own-settings check, as when these
  // were persist* wrappers); written records show or hide themselves in the views (js/core/store.js); a settings write or a
  // replaced settings object may change the workspace list, so the view filter follows it (listener)
  Store.intercept(op => { if (op.coll === "settings" && op.kind !== "replace") normalizeAll(); }, Store.PRIO.INTERCEPT);
  Store.on("change", cs => { if (cs.ops.some(op => op.coll === "settings") && !scopeDepth) { try { syncView(); } catch (e) { console.error(e); } } }, Store.PRIO.OBSERVE);
  if (typeof applySnapshot === "function") applySnapshot = (orig => function () { const r = orig.apply(this, arguments); normalizeAll(true); return r; })(applySnapshot); // eslint-disable-line no-global-assign
  normalizeAll();

  /* Holds (red team R12-01): while an import applies, the open workspace must not change (its records would be filed
     in the workspace opened halfway through). hold(message) → release(); a switch or a workspace delete asked for
     meanwhile is refused with the message. */
  const holds = new Map();
  const hold = msg => { const k = {}; holds.set(k, String(msg || "")); return () => { holds.delete(k); }; };
  const heldMsg = () => { for (const m of holds.values()) return m || IT("wsHeld", "Wait until the current task is done before switching workspace."); return null; };
  function switchWs(id) {
    if (!wsList().some(w => w.id === id) && id !== DEF) return;
    if (id !== active) { const m = heldMsg(); if (m) { toast(m); rerender(); return false; } }
    active = id; if (TS()) TS().meta.set("workspace", id);
    normalizeAll(true);
    S.sel.clear(); if (S.openId && !S.tasks[S.openId] || (S.openId && !visibleIn(S.tasks[S.openId]))) { if (typeof closeDrawer === "function") closeDrawer(); }
    S.ui.areaFilter = {};
    const r = curRoute();
    if (r.startsWith("project-") && (!S.projects[r.slice(8)] || !visibleIn(S.projects[r.slice(8)]))) go(S.settings.homeRoute || "focus"); else rerender();
    toast(IT("wsSwitched", "Switched to {name}", { name: wsName(id) }));
  }
  function ensureDefaultEntry() {
    const list = Array.isArray(S.settings.workspaces) ? S.settings.workspaces.slice() : [];
    if (!list.some(w => w.id === DEF)) list.unshift({ id: DEF, name: IT("wsDefault", "Personal"), color: PALETTE[0], updatedAt: Date.now() });
    return list;
  }
  function addWs(name) {
    name = String(name || "").trim().slice(0, 60); if (!name) return null;
    const list = ensureDefaultEntry(); const w = { id: "ws" + newId(), name, color: PALETTE[list.length % PALETTE.length], updatedAt: Date.now() };
    list.push(w); S.settings.workspaces = list; saveSettings(); return w;
  }
  const wsCounts = id => { const f = r => wsOf(r) === id && !r.deletedAt; return { tasks: allRecords("tasks").filter(f).length, projects: allRecords("projects").filter(f).length, areas: Array.from(S.settings.areas || []).filter(f).length }; };
  /** Move records into another workspace (task + subtasks; project + sub-projects + their tasks; area + its projects). */
  function moveToWs(kind, id, target) {
    const tgt = target === DEF ? undefined : target; const set = r => { if (tgt) r.workspaceId = tgt; else delete r.workspaceId; };
    const tasks = [], projects = [];
    if (kind === "task") { const t = S.tasks[id]; if (!t) return 0; Engine.subtreeIds(t.id, S.tasks).forEach(k => { const x = S.tasks[k]; if (x) tasks.push(x); }); }
    if (kind === "project" || kind === "area") {
      const roots = kind === "project" ? [id] : allRecords("projects").filter(p => p.areaId === id).map(p => p.id);
      roots.forEach(pid => [pid, ...projectDescendants(pid)].forEach(x => { const p = S.projects[x]; if (p && !projects.includes(p)) projects.push(p); }));
      const pids = new Set(projects.map(p => p.id));
      allRecords("tasks").forEach(t => { if (pids.has(t.projectId) || (kind === "area" && t.areaId === id && !t.projectId)) tasks.push(t); });
    }
    // a move into or out of a shared space is refused before anything changes (js/spaces/spaces.js would put the workspace back
    // record by record, after tasks had already lost their project here): one notice, and no "Moved" toast (round-3 fix)
    const SPX = typeof TrellisSpaces === "object" ? TrellisSpaces : null;
    if (SPX && SPX.isSpaceWs && tasks.concat(projects).some(r => wsOf(r) !== target && (SPX.isSpaceWs(wsOf(r)) || SPX.isSpaceWs(target)))) { toast(LX("sp.noMove", "Items can't move into or out of a shared space. Copy them instead.")); rerender(); return 0; }
    if (kind === "area") { const a = Array.from(S.settings.areas || []).find(x => x.id === id); if (a) { set(a); a.updatedAt = Date.now(); } }
    const areaOk = aid => { if (!aid) return true; const a = Array.from(S.settings.areas || []).find(x => x.id === aid); return a && wsOf(a) === target; };
    projects.forEach(p => { set(p); if (!areaOk(p.areaId)) p.areaId = null; saveProject(p); });
    tasks.forEach(t => { set(t); if (t.projectId && !projects.some(p => p.id === t.projectId) && S.projects[t.projectId] && wsOf(S.projects[t.projectId]) !== target) { t.projectId = null; t.sectionId = null; } if (!areaOk(t.areaId)) t.areaId = null; saveTask(t); });
    if (kind === "area") saveSettings();
    normalizeAll(true); rerender();
    return tasks.length + projects.length;
  }
  /** Show a task wherever it lives: a task of another workspace switches to that workspace first. */
  function revealTask(id) {
    const t = id && S.tasks[id]; if (!t || !multi()) return false;
    const ws = wsOf(t); if (ws === activeWs() || (ws !== DEF && !wsList().some(w => w.id === ws))) return false;
    switchWs(ws); return true;
  }
  // Opening a task of another workspace (a reminder, a notification, a deep link, an "all workspaces" search hit) switches to it.
  if (typeof openDrawer === "function") openDrawer = (orig => function (id) { try { if (!scopeDepth) revealTask(id); } catch (e) {} return orig.apply(this, arguments); })(openDrawer); // eslint-disable-line no-global-assign
  window.OrgWs = { switchTo: switchWs, add: addWs, list: wsList, active: activeWs, move: moveToWs, counts: wsCounts, multi, reveal: revealTask, name: wsName, of: wsOf, hold, held: () => !!heldMsg() };
  ACT["ox-ws-switch"] = el => switchWs(el.value);
  ACT["form:ox-ws-add"] = f => { const w = addWs(f.name.value); if (!w) return; f.name.value = ""; toast(IT("wsAdded", "Added the workspace {name}. Switch to it from the top of the sidebar.", { name: w.name })); blurBody(); };
  ACT["ox-ws-go"] = (el, e, c) => switchWs(c.v);
  ACT["ox-ws-rename"] = (el, e, c) => { ui().wsEdit = c.v; renderBody(); const i = $(`form[data-form="ox-ws-name"] input`); if (i) i.focus(); };
  ACT["form:ox-ws-name"] = f => { const list = ensureDefaultEntry(); const w = list.find(x => x.id === f.dataset.v); const n = f.name.value.trim(); ui().wsEdit = null; if (w && n) { w.name = n.slice(0, 60); w.updatedAt = Date.now(); S.settings.workspaces = list; saveSettings(); } blurBody(); };
  ACT["ox-ws-del"] = (el, e, c) => {
    const id = c.v; if (id === DEF) return; const u = ui();
    const held = heldMsg(); if (held) { toast(held); return; } // an import is filing records in the open workspace (R12-01)
    if (u.confirm !== "ws:" + id) { u.confirm = "ws:" + id; renderBody(); return; }
    u.confirm = null;
    const c0 = wsCounts(id);
    if (c0.tasks || c0.projects || c0.areas) { // move everything into the default workspace first
      allRecords("projects").filter(p => wsOf(p) === id).forEach(p => { delete p.workspaceId; saveProject(p); });
      allRecords("tasks").filter(t => wsOf(t) === id).forEach(t => { delete t.workspaceId; saveTask(t); });
      Array.from(S.settings.areas || []).filter(a => wsOf(a) === id).forEach(a => { delete a.workspaceId; a.updatedAt = Date.now(); });
    }
    S.settings.workspaces = ensureDefaultEntry().filter(w => w.id !== id);
    if (active === id) { active = DEF; if (TS()) TS().meta.set("workspace", DEF); }
    saveSettings(); normalizeAll(true); rerender();
    toast(IT("wsDeleted", "Deleted the workspace. Its items moved to {name}.", { name: wsName(DEF) }));
  };
  ACT["ox-move-ws"] = el => {
    const n = moveToWs(el.dataset.kind, el.dataset.id, el.value); if (!n) return;
    if (el.dataset.kind === "project" && curRoute() === "project-" + el.dataset.id && el.value !== activeWs()) go(S.settings.homeRoute || "focus");
    if (el.dataset.kind === "task" && S.openId === el.dataset.id && el.value !== activeWs() && typeof closeDrawer === "function") closeDrawer();
    toast(IT("wsMoved", "Moved {count} items to {name}", { count: n, name: wsName(el.value) })); };
  /* Search across workspaces: the Search page and the command palette search the open workspace; a per-device toggle
     ("All workspaces") widens them to every workspace. A hit from another workspace shows its name and opening it switches. */
  const searchAllWs = () => multi() && lpGet("oxSearchAllWs", false) === true;
  window.wsSearchAll = searchAllWs;
  window.wsSearchTasks = () => (searchAllWs() ? window.wsAllData().tasks.filter(t => !t.deletedAt) : all());
  window.wsTaskHint = t => (t && multi() && wsOf(t) !== activeWs() ? wsName(wsOf(t)) : "");
  const wsAllToggle = cls => `<label class="switch ox-ws-all ${cls || ""}"><input type="checkbox" data-act-change="ox-ws-searchall" ${searchAllWs() ? "checked" : ""}><span>${esc(IT("wsSearchAll", "Search all workspaces"))}</span></label>`;
  window.wsPalToggleHTML = () => (multi() ? wsAllToggle("ox-ws-all-pal") : "");
  ACT["ox-ws-searchall"] = el => {
    lpSet("oxSearchAllWs", el.checked ? true : null);
    const q = document.getElementById("pl-pal-q"); if (q && el.closest(".pl-pal")) { q.dispatchEvent(new Event("input", { bubbles: true })); q.focus(); return; }
    headKey = null; renderBody();
  };
  if (BODY.search) BODY.search = (orig => function () {
    if (!multi()) return orig.apply(this, arguments);
    const args = arguments; const html = searchAllWs() ? window.wsAllScope(() => orig.apply(this, args)) : orig.apply(this, args);
    return `<div class="ox-ws-search">${wsAllToggle()}</div>` + html;
  })(BODY.search);
  ROW_META.push(t => { const n = window.wsTaskHint(t); return n ? `<span class="ox-ws-chip" title="${esc(IT("wsSwitch", "Workspace"))}">${ic("folder")}${esc(n)}</span>` : ""; });

  function wsSettingsHTML() {
    const list = ensureDefaultEntry(); const act = activeWs(); const u = ui();
    const rows = list.map(w => {
      const c = wsCounts(w.id); const cur = w.id === act;
      const name = u.wsEdit === w.id ? `<form class="fl-inline" data-form="ox-ws-name" data-v="${esc(w.id)}" autocomplete="off"><input class="ctl sm" name="name" value="${esc(w.name)}" aria-label="${esc(IT("wsName", "Workspace name"))}"><button class="btn sm primary">${esc(IT("save", "Save"))}</button></form>` : `<b>${esc(w.name)}</b>`;
      return `<div class="ox-ws-row ${cur ? "on" : ""}"><span class="dot" style="background:${esc(w.color || "var(--muted)")}"></span>${name}<span class="muted ox-small">${esc(IT("wsCounts", "{projects} projects · {tasks} tasks", { projects: c.projects, tasks: c.tasks }))}</span><span class="sp"></span>
        ${cur ? `<span class="chip on">${esc(IT("wsCurrent", "Current"))}</span>` : `<button type="button" class="btn sm" data-act="ox-ws-go" data-v="${esc(w.id)}">${esc(IT("wsOpen", "Switch"))}</button>`}
        <button type="button" class="btn sm" data-act="ox-ws-rename" data-v="${esc(w.id)}">${esc(IT("rename", "Rename"))}</button>
        ${w.id === DEF ? "" : `<button type="button" class="btn sm ${u.confirm === "ws:" + w.id ? "danger" : ""}" data-act="ox-ws-del" data-v="${esc(w.id)}">${esc(u.confirm === "ws:" + w.id ? IT("wsDelConfirm", "Confirm: delete, move its items to {name}", { name: wsName(DEF) }) : IT("delete", "Delete"))}</button>`}</div>`;
    }).join("");
    return `<p class="muted ox-small">${esc(IT("wsHelp", "Each workspace has its own projects, areas and tasks, like separate libraries for Personal and Work. Switch at the top of the sidebar. Contexts, tags, saved filters and settings are shared, and every workspace syncs. This device remembers which one is open."))}</p>
      ${multi() ? `<div class="ox-ws-list">${rows}</div>` : `<p class="muted ox-small">${esc(IT("wsNone", "You have one workspace. Add another to keep a separate set of lists."))}</p>`}
      <form class="fl-inline" data-form="ox-ws-add" autocomplete="off"><input class="ctl" name="name" placeholder="${esc(IT("wsAddPh", "New workspace, e.g. Work"))}" aria-label="${esc(IT("wsAddLabel", "New workspace name"))}" maxlength="60"><button class="btn">${ic("plus")}${esc(IT("wsAdd", "Add workspace"))}</button></form>
      <p class="muted ox-small">${esc(IT("wsBackupNote", "Backups, recovery snapshots and exports from Settings → Data include every workspace, and reminders fire for every workspace."))}</p>`;
  }
  SETTINGS_SECTIONS.push({ id: "ox-ws", title: () => IT("wsTitle", "Workspaces"), html: wsSettingsHTML });
  function wsPickerHTML() {
    if (!multi()) return "";
    const act = activeWs();
    return `<label class="ox-ws-pick"><span class="sr-only">${esc(IT("wsTitle", "Workspaces"))}</span><select class="ctl sm" data-act-change="ox-ws-switch" aria-label="${esc(IT("wsSwitch", "Workspace"))}">${ensureDefaultEntry().map(w => `<option value="${esc(w.id)}" ${w.id === act ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select></label>`;
  }
  const moveSelHTML = (kind, id, cur) => `<label class="lbl ox-move-ws">${esc(IT("wsMoveTo", "Workspace"))}<select class="ctl sm" data-act-change="ox-move-ws" data-kind="${kind}" data-id="${esc(id)}">${ensureDefaultEntry().map(w => `<option value="${esc(w.id)}" ${w.id === cur ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select></label>`;

  /* ======================================================================
     2. Settings sync groups (Mindwtr 230)
     ====================================================================== */
  const GROUP_LABEL = {
    tags: () => IT("sgTags", "Contexts and tags (colours, details, order, on hold, Forecast tag)"),
    filters: () => IT("sgFilters", "Saved filters and perspectives"),
    stats: () => IT("sgStats", "Daily log and stats"),
    gtd: () => IT("sgGtd", "GTD preferences (Focus limit, review interval, archiving, clarify steps, start page)"),
    appearance: () => IT("sgLook", "Language and display (priority style, date format, density)"),
    calendar: () => IT("sgCal", "Calendar (week start, repeats, holidays)"),
  };
  const syncGroups = () => (TS() && TS().meta.get("syncGroups", null)) || {};
  const groupOn = g => (g.id in syncGroups() ? !!syncGroups()[g.id] : g.on);
  SETTINGS_SECTIONS.push({ id: "ox-sync", title: () => IT("sgTitle", "Choose which settings sync"), html: () => {
    const G = typeof TrellisSync !== "undefined" && TrellisSync.SYNC_GROUPS ? TrellisSync.SYNC_GROUPS : [];
    return `<p class="muted ox-small">${esc(IT("sgHelp", "Projects, areas, tasks and workspaces always sync. Pick which settings this device sends and takes from your other devices; turn a group off to keep it different here."))}</p>
      <div class="st-check">${G.map(g => `<label class="switch"><input type="checkbox" data-act-change="ox-sync-group" data-k="syncGroup.${esc(g.id)}" data-v="${esc(g.id)}" ${groupOn(g) ? "checked" : ""}><span>${esc((GROUP_LABEL[g.id] || (() => g.id))())}</span></label>`).join("")}</div>`;
  } });
  ACT["ox-sync-group"] = el => { if (!TS()) return; TS().meta.set("syncGroups", Object.assign({}, syncGroups(), { [el.dataset.v]: !!el.checked })); toast(IT("sgSaved", "Saved. The next sync uses this choice.")); };

  /* ======================================================================
     3. Tags: descriptions (VK-H07), favourites (Todoist 50), order (OmniFocus 44), nesting + sidebar entries (TickTick 32),
        tags on areas and inherited project/area tags (Things 28)
     ====================================================================== */
  const tagMeta = () => (S.settings.tagMeta && typeof S.settings.tagMeta === "object" ? S.settings.tagMeta : {});
  const tm = tag => tagMeta()[tag] || {};
  function setTagMeta(tag, patch) {
    const m = Object.assign({}, tagMeta()); const cur = Object.assign({}, m[tag] || {}, patch, { updatedAt: Date.now() });
    Object.keys(cur).forEach(k => { if (cur[k] === "" || cur[k] === null || cur[k] === false) delete cur[k]; });
    if (Object.keys(cur).length <= 1) delete m[tag]; else m[tag] = cur;
    S.settings.tagMeta = m; saveSettings();
  }
  const orderedTags = () => OrgX.tagTree(allTags(), tagMeta(), S.settings.tagOrder || []);
  function moveTag(tag, beforeTag, dir) {
    const list = orderedTags().map(x => x.tag); let order = list.filter(x => x !== tag);
    if (dir) { const i = list.indexOf(tag); const sib = list.filter(x => (tm(x).parent || "") === (tm(tag).parent || "")); const si = sib.indexOf(tag); const other = sib[si + dir]; if (!other) return; order = list.slice(); const j = list.indexOf(other); order[i] = other; order[j] = tag; }
    else { const j = beforeTag ? order.indexOf(beforeTag) : order.length; order.splice(j < 0 ? order.length : j, 0, tag); }
    S.settings.tagOrder = order; saveSettings();
  }
  /** Own tags plus the tags of the task's project and area (Things: a project's or area's tags match its to-dos). */
  function effectiveTags(t) {
    const out = new Set(t.tags || []); const p = t.projectId && S.projects[t.projectId];
    if (p) (p.tags || []).forEach(x => out.add(x));
    const aid = t.areaId || (p && p.areaId); const a = aid && areaById(aid);
    if (a) (a.tags || []).forEach(x => out.add(x));
    return out;
  }
  window.effectiveTags = effectiveTags;
  const tagHas = (t, tag) => { const fam = OrgX.tagFamily(tag, tagMeta()); const eff = effectiveTags(t); return [...eff].some(x => fam.has(x) || [...fam].some(f => x.startsWith(f + "/"))); };
  const tagRoute = tag => "tag-" + encodeURIComponent(tag);
  /** Open-task counts per tag (nested tags and project/area tags included), computed once per sidebar render. */
  function tagCounter() {
    const effs = heldOut(all().filter(t => isOpen(t) && t.status !== "reference")).map(effectiveTags); const meta = tagMeta();
    return tag => { const fam = OrgX.tagFamily(tag, meta); const pre = [...fam].map(f => f + "/"); return effs.filter(e => { for (const x of e) { if (fam.has(x) || pre.some(p => x.startsWith(p))) return true; } return false; }).length; };
  }
  ROUTES.push(route => {
    if (!/^tag-/.test(route)) return null; let tag; try { tag = decodeURIComponent(route.slice(4)); } catch (e) { return null; }
    return { kind: "ox-tag", tag, title: "#" + tag, sub: tm(tag).desc || IT("tagSub", "Tasks with this tag, including tags nested under it and tasks in projects or areas that carry it."), defaults: { tags: [tag], status: "next" }, placeholder: IT("tagPh", "Add a task tagged #{tag}", { tag }), headKey: tag };
  });
  BODY["ox-tag"] = m => {
    const tag = m.tag; const ts = areaFiltered(all()).filter(t => tagHas(t, tag));
    const open = ts.filter(t => !isDoneStatus(t)).sort(byDefault), done = ts.filter(isDoneStatus);
    const fav = !!tm(tag).fav;
    let h = `<div class="filters ox-tag-tools"><button type="button" class="btn sm ${fav ? "on" : ""}" data-act="ox-tag-fav" data-v="${esc(tag)}" aria-pressed="${fav}" aria-label="${esc(IT("tagFavLabel", "Favourite #{tag}", { tag }))}">${ic("star")}${esc(fav ? IT("tagUnfav", "Remove from favourites") : IT("tagFav", "Add to favourites"))}</button><button type="button" class="btn sm" data-act="ox-tag-details" data-v="${esc(tag)}">${ic("edit")}${esc(IT("tagDetails", "Details"))}</button></div>`;
    h += open.length ? listHTML(open) : emptyHTML("tag", esc(IT("tagEmpty", "Nothing tagged #{tag}", { tag })), esc(IT("tagEmptyText", "Add a task above, or tag tasks from their details.")));
    return h + doneToggle("ox-tag-" + tag, done);
  };
  ACT["ox-tag-fav"] = (el, e, c) => { e && e.stopPropagation(); const tag = c.v; setTagMeta(tag, { fav: !tm(tag).fav }); toast(tm(tag).fav ? IT("tagFaved", "#{tag} is a favourite", { tag }) : IT("tagUnfaved", "#{tag} is no longer a favourite", { tag })); rerender(); };
  ACT["ox-tag-move"] = (el, e, c) => { moveTag(c.v, null, +el.dataset.d); rerender(); };
  ACT["ox-tag-details"] = (el, e, c) => {
    const tag = c.v; const m = tm(tag); const others = allTags().filter(x => x !== tag && !OrgX.tagFamily(tag, tagMeta()).has(x));
    openModal(`<h2>#${esc(tag)}</h2><p class="sub">${esc(IT("tagDetailsSub", "A description explains what the tag is for; it shows on the Tags page and at the top of the tag's list."))}</p>
      <form class="stack" data-form="ox-tag-details" data-v="${esc(tag)}" autocomplete="off"><label class="lbl">${esc(IT("tagDesc", "Description"))}<textarea class="ctl" name="desc" rows="3" maxlength="2000" placeholder="${esc(IT("tagDescPh", "What this tag is for"))}">${esc(m.desc || "")}</textarea></label>
      <label class="lbl">${esc(IT("tagParent", "Nest under"))}<select class="ctl" name="parent"><option value="">${esc(IT("tagNoParent", "No parent (top level)"))}</option>${others.map(x => `<option value="${esc(x)}" ${m.parent === x ? "selected" : ""}>#${esc(x)}</option>`).join("")}</select></label>
      <label class="switch"><input type="checkbox" name="fav" ${m.fav ? "checked" : ""}><span>${esc(IT("tagFavOpt", "Favourite (listed first in the sidebar)"))}</span></label>
      <label class="switch"><input type="checkbox" name="forecast" ${S.settings.forecastTag === tag ? "checked" : ""}><span>${esc(IT("tagForecastOpt", "Forecast tag: open tasks with this tag show in Forecast today"))}</span></label>
      <div class="row-btns"><button class="btn primary">${esc(IT("save", "Save"))}</button><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div></form>`);
  };
  ACT["form:ox-tag-details"] = f => {
    const tag = f.dataset.v; setTagMeta(tag, { desc: f.desc.value.trim().slice(0, 2000), parent: f.parent.value || "", fav: f.fav.checked });
    if (f.forecast.checked) S.settings.forecastTag = tag; else if (S.settings.forecastTag === tag) S.settings.forecastTag = "";
    saveSettings(); closeModal(); rerender();
  };
  // Tags page: description, favourite, details, order (drag or move buttons), nesting
  AFTER.push(m => {
    if (!m || m.kind !== "contexts") return;
    const rows = $$('#viewBody .fl-node').filter(r => r.querySelector('[data-do="tag-edit"]'));
    if (!rows.length) return;
    const tree = orderedTags(); const pos = {}; tree.forEach((x, i) => { pos[x.tag] = x; x.i = i; });
    const parent = rows[0].parentNode;
    rows.sort((a, b) => ((pos[a.querySelector('[data-do="tag-edit"]').dataset.v] || {}).i ?? 1e9) - ((pos[b.querySelector('[data-do="tag-edit"]').dataset.v] || {}).i ?? 1e9)).forEach(r => parent.appendChild(r));
    rows.forEach(r => {
      const tag = r.querySelector('[data-do="tag-edit"]').dataset.v; const meta = tm(tag); const depth = (pos[tag] || {}).depth || 0;
      r.style.setProperty("--d", depth); r.classList.add("ox-tagrow"); r.dataset.oxDrop = "tag:" + tag;
      const nm = r.querySelector("button.nm"); if (nm && meta.desc) nm.insertAdjacentHTML("afterend", `<span class="ox-tagdesc muted" title="${esc(meta.desc)}">${esc(meta.desc)}</span>`);
      if (nm && depth) nm.textContent = "#" + tag;
      r.insertAdjacentHTML("afterbegin", `<span class="ox-grip" draggable="true" data-ox-drag="tag:${esc(tag)}" title="${esc(IT("tagDrag", "Drag to reorder tags"))}" aria-hidden="true">⋮⋮</span>`);
      const edit = r.querySelector('[data-do="tag-edit"]');
      edit.insertAdjacentHTML("beforebegin", `<button type="button" class="icon-btn sm ox-fav ${meta.fav ? "on" : ""}" data-act="ox-tag-fav" data-v="${esc(tag)}" aria-pressed="${!!meta.fav}" aria-label="${esc(IT("tagFavLabel", "Favourite #{tag}", { tag }))}" title="${esc(IT("tagFavLabel", "Favourite #{tag}", { tag }))}">${ic("star")}</button><button type="button" class="icon-btn sm" data-act="ox-tag-move" data-v="${esc(tag)}" data-d="-1" aria-label="${esc(IT("tagUp", "Move #{tag} up", { tag }))}">↑</button><button type="button" class="icon-btn sm" data-act="ox-tag-move" data-v="${esc(tag)}" data-d="1" aria-label="${esc(IT("tagDown", "Move #{tag} down", { tag }))}">↓</button><button type="button" class="btn sm" data-act="ox-tag-details" data-v="${esc(tag)}" aria-label="${esc(IT("tagDescEdit", "Edit description and nesting of #{tag}", { tag }))}">${esc(IT("tagDetails", "Details"))}</button>`);
    });
    if (!$("#viewBody .ox-tagopts")) {
      const ft = S.settings.forecastTag || "";
      parent.insertAdjacentHTML("afterend", `<div class="ox-tagopts"><label class="lbl">${esc(IT("forecastTag", "Forecast tag"))}<select class="ctl sm" data-act-change="ox-forecast-tag"><option value="">${esc(IT("none", "None"))}</option>${allTags().map(x => `<option value="${esc(x)}" ${ft === x ? "selected" : ""}>#${esc(x)}</option>`).join("")}</select></label><span class="muted ox-small">${esc(IT("forecastTagHelp", "Open tasks with this tag show in Forecast today (OmniFocus)."))}</span></div>`);
    }
  });
  // Sidebar: workspace switcher, Tags group (favourites first, nesting, counts), perspective order
  const sideTagsOn = () => lpGet("oxSideTags", true) !== false;
  if (typeof renderSide === "function") renderSide = (orig => function () { // eslint-disable-line no-global-assign
    const r = orig.apply(this, arguments);
    try {
      const side = $("#side"); if (!side) return r;
      const brand = side.querySelector(".brand"); const pick = wsPickerHTML(); if (brand && pick) brand.insertAdjacentHTML("afterend", `<div class="ox-ws-side">${pick}</div>`);
      // perspectives: saved order, draggable
      const fg = side.querySelector('[data-nav-group="filters"] .nav-items');
      if (fg) {
        const fs = S.settings.filters || []; const ord = id => { const f = fs.find(x => x.id === id); return f && typeof f.order === "number" ? f.order : 1e9; };
        const btns = [...fg.querySelectorAll('.nav[data-route^="filter-"]')];
        if (fs.some(f => typeof f.order === "number")) btns.sort((a, b) => { const fa = fs.find(x => x.id === a.dataset.route.slice(7)) || {}, fb = fs.find(x => x.id === b.dataset.route.slice(7)) || {}; return (fb.favorite ? 1 : 0) - (fa.favorite ? 1 : 0) || ord(a.dataset.route.slice(7)) - ord(b.dataset.route.slice(7)); }).forEach(b => fg.appendChild(b));
        btns.forEach(b => { b.setAttribute("draggable", "true"); b.dataset.oxDrag = "filter:" + b.dataset.route.slice(7); b.dataset.oxDrop = "filter:" + b.dataset.route.slice(7); });
      }
      if (sideTagsOn()) {
        const tree = orderedTags(); const inUse = new Set(); all().forEach(t => (t.tags || []).forEach(x => inUse.add(x)));
        const shown = tree.filter(x => inUse.has(x.tag) || tm(x.tag).fav || tree.some(y => y.depth > x.depth && tm(y.tag).parent === x.tag));
        if (shown.length) {
          const favs = shown.filter(x => tm(x.tag).fav); const cnt = tagCounter(); const nOf = {}; const n = tag => (tag in nOf ? nOf[tag] : (nOf[tag] = cnt(tag)));
          const item = (x, depth) => `<div class="ox-tagnav" style="--depth:${depth}" draggable="true" data-ox-drag="tag:${esc(x.tag)}" data-ox-drop="tag:${esc(x.tag)}">${navBtn(tagRoute(x.tag), "#" + x.tag, tm(x.tag).fav ? "star" : "tag", n(x.tag) || "")}</div>`;
          const inner = (favs.length ? favs.map(x => item(x, 0)).join("") + `<div class="ox-sep"></div>` : "") + shown.map(x => item(x, x.depth)).join("");
          const html = navGroupHTML("ox-tags", IT("tagsNav", "Tags"), inner, `<button data-act="nav" data-route="contexts" aria-label="${esc(IT("tagsManage", "Manage tags"))}" title="${esc(IT("tagsManage", "Manage tags"))}">${ic("edit")}</button>`);
          const before = side.querySelector('[data-nav-group="filters"]') || side.querySelector('[data-nav-group="extras"]') || side.querySelector(".side-foot");
          if (before) before.insertAdjacentHTML("beforebegin", html); else side.insertAdjacentHTML("beforeend", html);
        }
      }
    } catch (e) { console.error(e); }
    return r;
  })(renderSide);
  // Things tag bar: rows whose project or area carries the chosen tag also match
  AFTER.push(() => {
    const sel = (S.ui.tagBar || {})[S.search ? "search" : curRoute()]; if (!sel) return;
    $$("#viewBody .row.tb-hide[data-id]").forEach(r => { const t = S.tasks[r.dataset.id]; if (t && effectiveTags(t).has(sel)) { r.classList.remove("tb-hide"); const g = r.closest(".group"); if (g) g.classList.remove("tb-hide"); } });
  });
  // Areas: Tags field in the area dialog (Things)
  if (typeof openModal === "function") openModal = (orig => function (html) { // eslint-disable-line no-global-assign
    const r = orig.apply(this, arguments);
    try {
      const f = document.querySelector('#modalWrap form[data-form="pj-area"]');
      if (f && !f.querySelector('[name="oxtags"]')) {
        const a = f.dataset.id ? areaById(f.dataset.id) : null;
        const lab = f.querySelector(".lbl"); const tags = a && Array.isArray(a.tags) ? a.tags : [];
        const field = `<label class="lbl">${esc(IT("areaTags", "Tags"))}<input class="ctl" name="oxtags" value="${esc(tags.map(x => "#" + x).join(" "))}" placeholder="${esc(IT("areaTagsPh", "#home #health"))}" aria-label="${esc(IT("areaTagsLabel", "Area tags"))}"><span class="sub muted ox-small">${esc(IT("areaTagsSub", "Tasks in this area and its projects match these tags in tag lists and tag filters."))}</span></label>`;
        if (lab) lab.insertAdjacentHTML("afterend", field);
        if (a && multi()) f.querySelector(".row-btns").insertAdjacentHTML("beforebegin", moveSelHTML("area", a.id, wsOf(a)));
      }
    } catch (e) { console.error(e); }
    return r;
  })(openModal);
  const parseTagList = s => [...new Set(String(s || "").split(/[\s,]+/).map(x => x.trim().replace(/^[#+]/, "").toLowerCase()).filter(Boolean))].slice(0, 30);
  if (ACT["form:pj-area"]) ACT["form:pj-area"] = (orig => function (form) {
    const tags = form.oxtags ? parseTagList(form.oxtags.value) : null; const id = form.dataset.id; const before = new Set((S.settings.areas || []).map(a => a.id));
    const r = orig.apply(this, arguments);
    if (tags) { const a = id ? areaById(id) : (S.settings.areas || []).find(x => !before.has(x.id)); if (a) { a.tags = tags; a.updatedAt = Date.now(); tags.forEach(ensureTag); saveSettings(); } }
    return r;
  })(ACT["form:pj-area"]);
  ROW_META.push(t => { // inherited tags show as faint chips
    const own0 = new Set(t.tags || []); const inh = [...effectiveTags(t)].filter(x => !own0.has(x)); if (!inh.length) return "";
    return inh.map(x => `<span class="m-label ox-inh" title="${esc(IT("tagInherited", "From the project or area"))}" style="color:${esc(tagColor(x))}">#${esc(x)}</span>`).join("");
  });

  /* ======================================================================
     4. Forecast tag (OmniFocus): tasks with the tag show in Forecast today
     ====================================================================== */
  // Only available actions (OmniFocus): a deferred action (own start later, or a deferred project) or one later in a sequence stays out.
  const forecastTagged = T => {
    const g = S.settings.forecastTag; if (!g) return [];
    const later = Engine.laterMap(S.projects, all()); const now = typeof nowStr === "function" ? nowStr() : T;
    const deferred = t => !!t.start && (t.start.length > 10 ? t.start > now : t.start > T);
    return heldOut(areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference" && t.status !== "someday" && tagHas(t, g) && !deferred(t) && !later.has(t.id) && !(later.deferred && later.deferred.has(t.id))));
  };
  if (typeof forecastData === "function") forecastData = (orig => function () { // eslint-disable-line no-global-assign
    const F = orig.apply(this, arguments); const day = F.day;
    F.day = d => { const x = day(d); if (d === F.T && S.settings.forecastTag) { const have = new Set([...x.due, ...x.planned, ...x.defer].map(t => t.id)); x.planned = x.planned.concat(forecastTagged(F.T).filter(t => !have.has(t.id))); } return x; };
    return F;
  })(forecastData);
  ACT["ox-forecast-tag"] = el => { S.settings.forecastTag = el.value || ""; saveSettings(); };
  SETTINGS_SECTIONS.push({ id: "ox-forecast", title: () => IT("forecastTag", "Forecast tag"), html: () => {
    const ft = S.settings.forecastTag || "";
    return `<div class="fl-grid"><label class="lbl">${esc(IT("forecastTag", "Forecast tag"))}<select class="ctl" data-act-change="ox-forecast-tag"><option value="">${esc(IT("none", "None"))}</option>${allTags().map(x => `<option value="${esc(x)}" ${ft === x ? "selected" : ""}>#${esc(x)}</option>`).join("")}</select></label></div><p class="muted ox-small">${esc(IT("forecastTagHelp", "Open tasks with this tag show in Forecast today (OmniFocus)."))}</p>`;
  } });

  /* ======================================================================
     5. Saved perspectives: sidebar order (drag / move) and an availability switch (OmniFocus)
     ====================================================================== */
  function moveFilter(id, beforeId, dir) {
    const fs = (S.settings.filters || []).slice(); const ord = f => (typeof f.order === "number" ? f.order : 1e9);
    const list = fs.slice().sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || ord(a) - ord(b) || a.name.localeCompare(b.name)).map(f => f.id);
    let order = list.filter(x => x !== id);
    if (dir) { const i = list.indexOf(id); const j = i + dir; if (j < 0 || j >= list.length) return; order = list.slice(); order[i] = list[j]; order[j] = id; }
    else { const j = beforeId ? order.indexOf(beforeId) : order.length; order.splice(j < 0 ? order.length : j, 0, id); }
    order.forEach((fid, i) => { const f = fs.find(x => x.id === fid); if (f) f.order = i; });
    S.settings.filters = fs; saveSettings(); renderSide();
  }
  ACT["ox-persp-move"] = (el, e, c) => moveFilter(c.v, null, +el.dataset.d);
  const AV = [["", () => IT("avAll", "Everything matching")], ["available", () => IT("avAvail", "Available")], ["remaining", () => IT("avRemaining", "Remaining")], ["first", () => IT("avFirst", "First available")]];
  ACT["ox-persp-avail"] = (el, e, c) => { const f = (S.settings.filters || []).find(x => x.id === el.dataset.id); if (!f) return; if (c.v) f.availability = c.v; else delete f.availability; saveSettings(); rerender(); };
  if (BODY.savedfilter) BODY.savedfilter = (orig => function (m) {
    const f = (S.settings.filters || []).find(x => x.id === m.fid); const mode = f && f.availability;
    if (!mode) return orig.apply(this, arguments);
    const c = ctx(); const live = all(); const later = Engine.laterMap(S.projects, live, c);
    const keep = new Set(Engine.availabilityFilter(live, mode, c, later, S.projects).map(t => t.id));
    const args = arguments;
    return Store.withView({ tasks: t => keep.has(t.id) }, () => orig.apply(this, args)); // js/core/store.js: S.tasks lists only these
  })(BODY.savedfilter);
  AFTER.push(m => {
    if (!m || m.kind !== "savedfilter") return; const f = (S.settings.filters || []).find(x => x.id === m.fid); if (!f) return;
    const host = $("#viewBody .pj-actions") || $("#viewHead .pj-actions"); if (!host || host.querySelector(".ox-avail")) return;
    const cur = f.availability || "";
    host.insertAdjacentHTML("beforeend", `<span class="seg sm ox-avail" role="group" aria-label="${esc(IT("avLabel", "Availability"))}">${AV.map(([v, l]) => `<button type="button" class="${cur === v ? "on" : ""}" data-act="ox-persp-avail" data-id="${esc(f.id)}" data-v="${v}" aria-pressed="${cur === v}">${esc(l())}</button>`).join("")}</span><button type="button" class="icon-btn sm" data-act="ox-persp-move" data-v="${esc(f.id)}" data-d="-1" aria-label="${esc(IT("perspUp", "Move up in the sidebar"))}" title="${esc(IT("perspUp", "Move up in the sidebar"))}">↑</button><button type="button" class="icon-btn sm" data-act="ox-persp-move" data-v="${esc(f.id)}" data-d="1" aria-label="${esc(IT("perspDown", "Move down in the sidebar"))}" title="${esc(IT("perspDown", "Move down in the sidebar"))}">↓</button>`);
  });

  /* ======================================================================
     6. Sections: archive / unarchive and convert to a project (Todoist 61, Things headings); Inbox sections (Todoist 132)
     ====================================================================== */
  function archiveSectionTasks(list, secId, on) {
    if (on) list.filter(t => t.sectionId === secId && !isDoneStatus(t) && t.status !== "reference").forEach(t => { const r = Engine.complete(t, { now: new Date(), newId }); Object.assign(t, r.task, { completedBySection: secId }); logActivity(t, "status", "next", "done"); placeInBuckets(t, "done"); saveTask(t); remindersChanged(t); });
    else list.filter(t => t.completedBySection === secId).forEach(t => { Object.assign(t, Engine.reopen(t, new Date())); delete t.completedBySection; placeInBuckets(t, "reopen"); saveTask(t); remindersChanged(t); });
  }
  // Project sections: Archive heading / Convert to project live in js/fixes-ui.js (p.archivedSections); this lists the
  // archived sections under the project and restores one (Todoist "unarchive section").
  AFTER.push(m => {
    if (!m || m.kind !== "project") return; const p = S.projects[m.pid]; if (!p) return; const ro = p.status === "archived";
    const arch = (p.archivedSections || []).filter(Boolean);
    if (!arch.length || $("#viewBody .ox-secarchived")) return;
    const list = $("#viewBody .pj-list"); if (!list) return; const open = !!ui().showArch;
    list.insertAdjacentHTML("afterend", `<div class="ox-secarchived"><button type="button" class="more-toggle" data-act="ox-sec-showarch" aria-expanded="${open}">${ic("archive")}${esc(IT("secArchivedN", "Archived sections ({count})", { count: arch.length }))}</button>${open ? arch.map(s => `<div class="ox-arch-row"><span>${esc(s.title || s.name || "")}</span><span class="muted ox-small">${esc(IT("secTasksN", "{count} tasks", { count: all().filter(t => t.projectId === p.id && t.sectionId === s.id).length }))}</span><span class="sp"></span>${ro ? "" : `<button type="button" class="btn sm" data-act="ox-sec-restore" data-id="${esc(p.id)}" data-v="${esc(s.id)}">${esc(IT("secUnarchive", "Unarchive"))}</button>`}</div>`).join("") : ""}</div>`);
  });
  ACT["ox-sec-restore"] = (el, e, c) => {
    const p = S.projects[el.dataset.id]; if (!p) return; const s = (p.archivedSections || []).find(x => x.id === c.v); if (!s) return;
    const back = Object.assign({}, s); delete back.archivedAt;
    p.archivedSections = p.archivedSections.filter(x => x.id !== s.id); p.sections = (p.sections || []).concat([back]); saveProject(p);
    toast(IT("secRestored", "Restored the section “{name}” with its completed tasks", { name: back.title || back.name || "" }));
  };
  ACT["ox-sec-showarch"] = () => { ui().showArch = !ui().showArch; renderBody(); };

  // Inbox sections
  const inboxSecs = () => (Array.isArray(S.settings.inboxSections) ? S.settings.inboxSections : []).filter(s => s && !s.deleted);
  const liveInboxSecs = () => inboxSecs().filter(s => !s.archived);
  const inSec = (t, s) => t.status === "inbox" && !t.projectId && t.sectionId === s.id;
  const saveSecs = list => { S.settings.inboxSections = list; saveSettings(); };
  if (BODY.inbox) BODY.inbox = (orig => function (m) {
    const secs = liveInboxSecs(); const u = ui();
    const sectioned = all().filter(t => secs.some(s => inSec(t, s)));
    let h;
    if (sectioned.length) { const ids = new Set(sectioned.map(t => t.id)); const args = arguments; h = Store.withView({ tasks: t => !ids.has(t.id) }, () => orig.apply(this, args)); } // js/core/store.js: the sections list their own tasks
    else h = orig.apply(this, arguments);
    secs.forEach((s, i) => {
      const ts = all().filter(t => inSec(t, s)).sort(byDefault); const key = "ox-isec-" + s.id; const collapsed = S.ui.expanded[key] === false;
      const name = u.isecEdit === s.id ? `<form class="pj-inline" data-form="ox-isec-name" data-v="${esc(s.id)}"><input class="ctl sm" name="name" value="${esc(s.name)}" aria-label="${esc(IT("isecName", "Section name"))}"></form>` : `<span>${esc(s.name)}</span>`;
      const del = u.confirm === "isec:" + s.id;
      h += `<div class="group ox-isec" data-ox-isec="${esc(s.id)}"><div class="group-h"><button class="twisty ${collapsed ? "" : "open"}" data-act="twist" data-v="${esc(key)}" aria-label="${esc(IT("isecToggle", "Collapse section"))}">${ic("arrowr")}</button>${name}<span class="n">${ts.length}</span><span class="pj-sectools">
        <button type="button" class="icon-btn sm" data-act="ox-isec-add-task" data-v="${esc(s.id)}" aria-label="${esc(IT("isecAddTask", "Add a task to section {name}", { name: s.name }))}" title="${esc(IT("addTask", "Add task"))}">${ic("plus")}</button>
        <button type="button" class="icon-btn sm" data-act="ox-isec-move" data-v="${esc(s.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(IT("isecUp", "Move section up"))}">↑</button><button type="button" class="icon-btn sm" data-act="ox-isec-move" data-v="${esc(s.id)}" data-d="1" ${i === secs.length - 1 ? "disabled" : ""} aria-label="${esc(IT("isecDown", "Move section down"))}">↓</button>
        <button type="button" class="icon-btn sm" data-act="ox-isec-rename" data-v="${esc(s.id)}" aria-label="${esc(IT("isecRename", "Rename section"))}">${ic("edit")}</button>
        <button type="button" class="icon-btn sm" data-act="ox-isec-archive" data-v="${esc(s.id)}" aria-label="${esc(IT("secArchive", "Archive section"))}" title="${esc(IT("secArchiveHint", "Archive section (completes its open tasks)"))}">${ic("archive")}</button>
        ${del ? `<button type="button" class="btn sm danger" data-act="ox-isec-del" data-v="${esc(s.id)}">${esc(IT("isecDelConfirm", "Delete section, keep tasks"))}</button>` : `<button type="button" class="icon-btn sm" data-act="ox-isec-del" data-v="${esc(s.id)}" aria-label="${esc(IT("isecDel", "Delete section"))}">${ic("trash")}</button>`}</span></div>
        ${u.isecAdd === s.id ? `<form class="pj-secaddform" data-form="ox-isec-add-task" data-v="${esc(s.id)}"><input class="ctl sm" name="t" placeholder="${esc(IT("isecAddPh", "Add a task to this section, then press Enter"))}" aria-label="${esc(IT("addTask", "Add task"))}" autocomplete="off"></form>` : ""}
        ${collapsed ? "" : ts.length ? listHTML(ts) : `<p class="muted pj-drop-empty ox-small">${esc(IT("isecEmpty", "No tasks. Open a task's details to put it in this section."))}</p>`}</div>`;
    });
    const arch = inboxSecs().filter(s => s.archived);
    if (arch.length) h += `<div class="ox-secarchived"><button type="button" class="more-toggle" data-act="ox-sec-showarch">${ic("archive")}${esc(IT("secArchivedN", "Archived sections ({count})", { count: arch.length }))}</button>${u.showArch ? arch.map(s => `<div class="ox-arch-row"><span>${esc(s.name)}</span><span class="sp"></span><button type="button" class="btn sm" data-act="ox-isec-unarchive" data-v="${esc(s.id)}">${esc(IT("secUnarchive", "Unarchive"))}</button></div>`).join("") : ""}</div>`;
    h += u.isecNew ? `<form class="inline-add ox-isec-new" data-form="ox-isec-new"><input class="ctl" name="name" placeholder="${esc(IT("isecNewPh", "Section name, then press Enter"))}" aria-label="${esc(IT("isecNew", "Add section"))}" autocomplete="off"></form>`
      : `<div class="ox-isec-bar"><button type="button" class="btn sm" data-act="ox-isec-new">${ic("plus")}${esc(IT("isecNew", "Add section"))}</button></div>`;
    return h;
  })(BODY.inbox);
  const focusSoon = sel => setTimeout(() => { const i = $(sel); if (i) i.focus(); }, 30);
  ACT["ox-isec-new"] = () => { ui().isecNew = true; renderBody(); focusSoon('form[data-form="ox-isec-new"] input'); };
  ACT["form:ox-isec-new"] = f => { const n = f.name.value.trim().slice(0, 120); ui().isecNew = false; if (n) saveSecs(inboxSecs().concat([{ id: newId(), name: n, updatedAt: Date.now() }])); blurBody(); };
  ACT["ox-isec-rename"] = (el, e, c) => { ui().isecEdit = c.v; renderBody(); focusSoon('form[data-form="ox-isec-name"] input'); };
  ACT["form:ox-isec-name"] = f => { const n = f.name.value.trim(); ui().isecEdit = null; saveSecs(inboxSecs().map(s => s.id === f.dataset.v && n ? Object.assign({}, s, { name: n.slice(0, 120), updatedAt: Date.now() }) : s)); blurBody(); };
  ACT["ox-isec-move"] = (el, e, c) => { const list = inboxSecs().slice(); const i = list.findIndex(s => s.id === c.v); const j = i + (+el.dataset.d); if (i < 0 || j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; saveSecs(list); };
  ACT["ox-isec-del"] = (el, e, c) => {
    const u = ui(); if (u.confirm !== "isec:" + c.v) { u.confirm = "isec:" + c.v; renderBody(); return; } u.confirm = null;
    all().filter(t => t.sectionId === c.v && !t.projectId).forEach(t => { t.sectionId = null; saveTask(t); });
    saveSecs(inboxSecs().filter(s => s.id !== c.v));
  };
  ACT["ox-isec-archive"] = (el, e, c) => { archiveSectionTasks(all().filter(t => !t.projectId), c.v, true); saveSecs(inboxSecs().map(s => s.id === c.v ? Object.assign({}, s, { archived: Date.now(), updatedAt: Date.now() }) : s)); toast(IT("secArchivedPlain", "Archived the section"), () => ACT["ox-isec-unarchive"](el, e, c)); };
  ACT["ox-isec-unarchive"] = (el, e, c) => { archiveSectionTasks(all().filter(t => !t.projectId), c.v, false); all().filter(t => t.sectionId === c.v && !t.projectId && t.status !== "inbox" && !isDoneStatus(t)).forEach(t => { t.status = "inbox"; saveTask(t); }); saveSecs(inboxSecs().map(s => { if (s.id !== c.v) return s; const o = Object.assign({}, s, { updatedAt: Date.now() }); delete o.archived; return o; })); };
  ACT["ox-isec-add-task"] = (el, e, c) => { const u = ui(); u.isecAdd = u.isecAdd === c.v ? null : c.v; renderBody(); focusSoon(`form[data-form="ox-isec-add-task"][data-v="${c.v}"] input`); };
  ACT["form:ox-isec-add-task"] = f => { const v = f.t.value.trim(); if (!v) return; const t = quickAdd(v, { status: "inbox" }); const task = t && t.id ? S.tasks[t.id] : null; if (task) { task.sectionId = f.dataset.v; saveTask(task); } f.t.value = ""; blurBody(); focusSoon(`form[data-form="ox-isec-add-task"][data-v="${f.dataset.v}"] input`); };
  ACT["ox-isec-pick"] = (el, e, c) => { const t = S.tasks[el.dataset.id]; if (!t) return; t.sectionId = el.value || null; saveTask(t); };

  /* ======================================================================
     7. Drawer: workspace, Inbox section, skip holidays
     ====================================================================== */
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    let h = "";
    if (t.status === "inbox" && !t.projectId && liveInboxSecs().length) h += `<label class="lbl">${esc(IT("isecField", "Inbox section"))}<select class="ctl sm" data-act-change="ox-isec-pick" data-id="${esc(t.id)}"><option value="">${esc(IT("isecNone", "No section"))}</option>${liveInboxSecs().map(s => `<option value="${esc(s.id)}" ${t.sectionId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>`;
    if (t.recurrence) { const on = OrgX.isWorkdayRule(t.recurrence); h += `<label class="switch ox-hol-sw"><input type="checkbox" data-act-change="ox-skip-hol" data-id="${esc(t.id)}" ${on ? "checked" : ""}><span>${esc(IT("holSkip", "Skip public holidays"))}<div class="sub muted ox-small">${esc(holCfg().country || (S.settings.holidayDates || []).length ? IT("holSkipSub", "The next occurrence moves past holidays ({name}).", { name: holName() }) : IT("holSkipNone", "Pick a holiday calendar in Settings → Calendar."))}</div></span></label>`; }
    if (multi()) h += moveSelHTML("task", t.id, wsOf(t));
    return h ? `<div class="ox-drawer">${h}</div>` : "";
  });
  ACT["ox-skip-hol"] = el => { const t = S.tasks[el.dataset.id]; if (!t || !t.recurrence) return; t.recurrence = Object.assign({}, t.recurrence, { skipHolidays: !!el.checked }); saveTask(t); };

  /* ======================================================================
     8. Holiday-aware workday repeats (TickTick)
     ====================================================================== */
  function holCfg() {
    const st = S.settings; let c = st.holidayCountry;
    if (c === undefined || c === null || c === "" || c === "auto") { try { c = OrgX.holidayCountryFor(navigator.language || ""); } catch (e) { c = ""; } }
    if (c === "none" || !OrgX.COUNTRIES[c]) c = "";
    return { country: c, dates: Array.isArray(st.holidayDates) ? st.holidayDates : [] };
  }
  window.holidayConfig = holCfg;
  const holName = () => { const c = holCfg().country; return c ? OrgX.COUNTRIES[c].name : IT("holCustomOnly", "your own dates"); };
  COMPLETE_HOOKS.push((t, nxt) => {
    if (!nxt) return; const r = OrgX.skipHolidays(nxt, holCfg()); if (!r) return;
    Object.assign(nxt, OrgX.shiftDates(nxt, r.delta)); saveTask(nxt); remindersChanged(nxt);
    toast(IT("holMoved", "The next one falls on a holiday, so it moved to {when}", { when: fmtDate(r.to) }));
  });
  ACT["ox-hol-country"] = el => { S.settings.holidayCountry = el.value; saveSettings(); renderBody(); };
  ACT["form:ox-hol-add"] = f => { const v = f.d.value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return; const yearly = f.yearly && f.yearly.checked; const x = yearly ? v.slice(5) : v; const list = (S.settings.holidayDates || []).filter(d => d !== x).concat([x]).sort(); S.settings.holidayDates = list; saveSettings(); blurBody(); };
  ACT["ox-hol-del"] = (el, e, c) => { S.settings.holidayDates = (S.settings.holidayDates || []).filter(d => d !== c.v); saveSettings(); renderBody(); };
  SETTINGS_SECTIONS.push({ id: "ox-hol", title: () => IT("holTitle", "Holidays and workdays"), html: () => {
    const st = S.settings; const cur = st.holidayCountry || "auto"; const auto = OrgX.holidayCountryFor(navigator.language || "");
    const y = +today().slice(0, 4); const cfg = holCfg(); const up = cfg.country ? [...OrgX.holidays(cfg.country, y), ...OrgX.holidays(cfg.country, y + 1)].filter(d => d >= today()).sort().slice(0, 6) : [];
    return `<p class="muted ox-small">${esc(IT("holHelp", "“Every weekday” repeats (and any repeat with Skip public holidays on) skip these days: the next occurrence moves to the following workday."))}</p>
      <div class="fl-grid"><label class="lbl">${esc(IT("holCountry", "Holiday calendar"))}<select class="ctl" data-act-change="ox-hol-country"><option value="auto" ${cur === "auto" ? "selected" : ""}>${esc(IT("holAuto", "Automatic ({name})", { name: auto ? I7s(OrgX.COUNTRIES[auto].name) : IT("none", "None") }))}</option><option value="none" ${cur === "none" ? "selected" : ""}>${esc(IT("holOff", "None (only my dates)"))}</option>${Object.keys(OrgX.COUNTRIES).map(k => `<option value="${k}" ${cur === k ? "selected" : ""}>${esc(I7s(OrgX.COUNTRIES[k].name))}</option>`).join("")}</select></label></div>
      ${up.length ? `<p class="muted ox-small">${esc(IT("holNext", "Next: {list}", { list: up.map(d => fmtDate(d)).join(", ") }))}</p>` : ""}
      <form class="fl-inline" data-form="ox-hol-add"><input class="ctl sm" type="date" name="d" aria-label="${esc(IT("holAddDate", "Holiday date"))}"><label class="switch"><input type="checkbox" name="yearly"><span>${esc(IT("holYearly", "Every year"))}</span></label><button class="btn sm">${ic("plus")}${esc(IT("holAdd", "Add a day off"))}</button></form>
      ${(st.holidayDates || []).length ? `<div class="ox-chips">${st.holidayDates.map(d => `<span class="chip">${esc(/^\d{2}-\d{2}$/.test(d) ? IT("holEvery", "{date} every year", { date: d }) : d)}<button type="button" class="icon-btn sm" data-act="ox-hol-del" data-v="${esc(d)}" aria-label="${esc(IT("holDel", "Remove {date}", { date: d }))}">${ic("x")}</button></span>`).join("")}</div>` : ""}`;
  } });

  /* ======================================================================
     9. Projects: comments (Todoist 53) and bookmarks (Super Productivity SP-A08)
     ====================================================================== */
  const okUrl = u => /^(https?:\/\/|mailto:)/i.test(String(u || "").trim());
  ACT["ox-pcomments"] = () => { ui().pcom = !ui().pcom; ui().bm = false; renderBody(); if (ui().pcom) focusSoon("#ox-pcom-text"); };
  ACT["form:ox-pcomment"] = f => { const p = S.projects[f.dataset.id]; const v = f.text.value.trim(); if (!p || !v) return; p.comments = (p.comments || []).concat([{ id: newId(), text: v.slice(0, 10000), at: Date.now(), by: "you" }]); saveProject(p); f.text.value = ""; blurBody(); focusSoon("#ox-pcom-text"); };
  ACT["ox-pcomment-del"] = (el, e, c) => { const p = S.projects[el.dataset.id]; if (!p) return; const before = (p.comments || []).slice(); p.comments = before.filter(x => x.id !== c.v); saveProject(p); toast(IT("pcomDeleted", "Comment deleted"), () => { p.comments = before; saveProject(p); }); };
  ACT["ox-bookmarks"] = () => { ui().bm = !ui().bm; ui().pcom = false; renderBody(); if (ui().bm) focusSoon('form[data-form="ox-bm-add"] input[name="url"]'); };
  ACT["form:ox-bm-add"] = f => {
    const p = S.projects[f.dataset.id]; if (!p) return; let url = f.url.value.trim(); if (url && !/^[a-z]+:/i.test(url)) url = "https://" + url;
    if (!okUrl(url)) { toast(IT("bmBad", "Use a web address (https://…) or an email link (mailto:…).")); return; }
    let title = f.title.value.trim(); if (!title) { try { title = new URL(url).hostname || url; } catch (e) { title = url; } }
    p.bookmarks = (p.bookmarks || []).concat([{ id: newId(), title: title.slice(0, 120), url: url.slice(0, 2000) }]); saveProject(p); f.url.value = ""; f.title.value = ""; blurBody(); focusSoon('form[data-form="ox-bm-add"] input[name="url"]');
  };
  ACT["ox-bm-del"] = (el, e, c) => { const p = S.projects[el.dataset.id]; if (!p) return; p.bookmarks = (p.bookmarks || []).filter(b => b.id !== c.v); saveProject(p); };
  ACT["ox-bm-move"] = (el, e, c) => { const p = S.projects[el.dataset.id]; if (!p) return; const l = (p.bookmarks || []).slice(); const i = l.findIndex(b => b.id === c.v), j = i + (+el.dataset.d); if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; p.bookmarks = l; saveProject(p); };
  ACT["ox-bm-open"] = () => {}; // plain links; the handler only stops the row delegate
  AFTER.push(m => {
    if (!m || m.kind !== "project") return; const p = S.projects[m.pid]; if (!p) return; const u = ui(); const ro = p.status === "archived";
    const host = $("#viewBody .pj-actions") || $("#viewHead .pj-actions");
    const nC = (p.comments || []).length, nB = (p.bookmarks || []).length;
    if (host && !host.querySelector(".ox-pbtns")) host.insertAdjacentHTML("afterbegin", `<span class="ox-pbtns"><button type="button" class="btn sm ${u.pcom ? "on" : ""}" data-act="ox-pcomments" aria-pressed="${!!u.pcom}" aria-label="${esc(IT("pcomLabel", "Project comments"))}">${ic("note")}${esc(IT("pcomBtn", "Comments"))}${nC ? ` <span class="n">${nC}</span>` : ""}</button><button type="button" class="btn sm ${u.bm ? "on" : ""}" data-act="ox-bookmarks" aria-pressed="${!!u.bm}">${ic("link")}${esc(IT("bmBtn", "Bookmarks"))}</button>${multi() ? moveSelHTML("project", p.id, wsOf(p)) : ""}</span>`);
    const vb = $("#viewBody"); if (!vb || vb.querySelector(".ox-bmbar")) return;
    let h = "";
    if (nB || u.bm) h += `<div class="ox-bmbar" role="list" aria-label="${esc(IT("bmBar", "Project bookmarks"))}">${ic("link")}${(p.bookmarks || []).map((b, i) => `<span class="ox-bm" role="listitem">${b.kind && b.kind !== "link" && typeof window.w5bBookmarkHTML === "function" ? window.w5bBookmarkHTML(p, b) : `<a ${safeUrl(b.url) ? `href="${esc(safeUrl(b.url))}"` : ""} target="_blank" rel="noopener noreferrer" data-act="ox-bm-open" title="${esc(b.url)}">${esc(b.title)}</a>`}${u.bm && !ro ? `<button type="button" class="icon-btn sm" data-act="ox-bm-move" data-id="${esc(p.id)}" data-v="${esc(b.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(IT("bmLeft", "Move bookmark left"))}">‹</button><button type="button" class="icon-btn sm" data-act="ox-bm-del" data-id="${esc(p.id)}" data-v="${esc(b.id)}" aria-label="${esc(IT("bmDel", "Remove bookmark {name}", { name: b.title }))}">${ic("x")}</button>` : ""}</span>`).join("")}${!nB ? `<span class="muted ox-small">${esc(IT("bmEmpty", "No bookmarks yet. Add links to documents, boards or folders this project uses."))}</span>` : ""}</div>`;
    if (u.bm && !ro) h += `<form class="fl-inline ox-bmform" data-form="ox-bm-add" data-id="${esc(p.id)}" autocomplete="off"><input class="ctl sm" name="url" placeholder="${esc(IT("bmUrl", "https://…"))}" aria-label="${esc(IT("bmUrlLabel", "Bookmark link"))}"><input class="ctl sm" name="title" placeholder="${esc(IT("bmTitle", "Title (optional)"))}" aria-label="${esc(IT("bmTitleLabel", "Bookmark title"))}"><button class="btn sm">${ic("plus")}${esc(IT("bmAdd", "Add bookmark"))}</button></form>`;
    if (u.pcom) {
      const cs = (p.comments || []).slice().sort((a, b) => a.at - b.at);
      h += `<div class="ox-pcom card"><h3>${esc(IT("pcomTitle", "Comments on this project"))}</h3>${cs.length ? cs.map(c => `<div class="ox-pc"><div class="ox-pc-h"><span class="muted ox-small">${esc(new Date(c.at).toLocaleString())}</span><span class="sp"></span>${ro ? "" : `<button type="button" class="icon-btn sm" data-act="ox-pcomment-del" data-id="${esc(p.id)}" data-v="${esc(c.id)}" aria-label="${esc(IT("pcomDel", "Delete comment"))}">${ic("trash")}</button>`}</div><div class="ox-pc-b">${typeof mdInline === "function" ? String(c.text).split("\n").map(l => mdInline(l)).join("<br>") : esc(c.text).replace(/\n/g, "<br>")}</div></div>`).join("") : `<p class="muted ox-small">${esc(IT("pcomEmpty", "No comments yet. Notes for the whole project go here: decisions, links, status updates."))}</p>`}
        ${ro ? "" : `<form class="stack" data-form="ox-pcomment" data-id="${esc(p.id)}"><textarea id="ox-pcom-text" class="ctl" name="text" rows="2" placeholder="${esc(IT("pcomPh", "Write a comment"))}" aria-label="${esc(IT("pcomPh", "Write a comment"))}"></textarea><div class="row-btns"><button class="btn sm primary">${esc(IT("pcomAdd", "Add comment"))}</button></div></form>`}</div>`;
    }
    if (h) { const anchor = vb.querySelector(".pj-banner") || null; const box = document.createElement("div"); box.className = "ox-pextra"; box.innerHTML = h; if (anchor) anchor.after(box); else vb.prepend(box); }
  });

  /* ======================================================================
     10. Activity log across projects (Todoist 87)
     ====================================================================== */
  ICONS.oxact = '<path d="M3 12h4l3-7 4 14 3-7h4"/>';
  ROUTES.push(route => route === "activity" ? { kind: "ox-activity", title: IT("actTitle", "Activity"), sub: IT("actSub", "Everything added, completed, changed and deleted, across all projects."), noQuickAdd: true, get headKey() { return JSON.stringify(ui().act || {}); } } : null);
  NAV_EXTRA.push({ group: "extras", route: "activity", label: IT("actNav", "Activity"), icon: "oxact" });
  const ACT_KINDS = [["all", () => IT("actAll", "All events")], ["added", () => IT("actAdded", "Added")], ["completed", () => IT("actCompleted", "Completed")], ["changed", () => IT("actChanged", "Changed")], ["deleted", () => IT("actDeleted", "Deleted")], ["comments", () => IT("actComments", "Project comments")]];
  const FIELD_NAMES = () => ({ title: IT("fTitle", "name"), status: IT("fStatus", "status"), priority: IT("fPriority", "priority"), due: IT("fDue", "due date"), planned: IT("fPlanned", "planned date"), start: IT("fStart", "start date"), projectId: IT("fProject", "project"), sectionId: IT("fSection", "section"), tags: IT("fTags", "tags"), contexts: IT("fContexts", "contexts"), estimate: IT("fEstimate", "estimate"), assignee: IT("fAssignee", "assignee"), recurrence: IT("fRepeat", "repeat") });
  const valTxt = (field, v) => { if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "—"; if (field === "projectId") return (S.projects[v] || {}).name || "—"; if (Array.isArray(v)) return v.join(", "); if (typeof v === "object") return IT("actSet", "set"); if (/^(due|planned|start|end|reviewAt)$/.test(field)) return fmtWhen(v); return String(v).slice(0, 60); };
  function actLine(e) {
    if (e.project) return e.kind === "completed" ? IT("actProjDone", "Completed the project {name}", { name: e.title }) : IT("actProjAdded", "Created the project {name}", { name: e.title });
    if (e.kind === "comments") return IT("actComment", "Commented on {name}: {text}", { name: e.title, text: String(e.to || "").slice(0, 120) });
    if (e.kind === "added") return IT("actLineAdded", "Added");
    if (e.kind === "completed") return IT("actLineDone", "Completed");
    if (e.kind === "deleted") return IT("actLineDeleted", "Deleted");
    if (e.kind === "reopened") return IT("actLineReopened", "Reopened");
    const fn = FIELD_NAMES()[e.field] || e.field;
    return IT("actLineChanged", "Changed {field}: {from} → {to}", { field: fn, from: valTxt(e.field, e.from), to: valTxt(e.field, e.to) });
  }
  BODY["ox-activity"] = () => {
    const st = ui().act = ui().act || { kind: "all", project: "", limit: 100 };
    const feed = OrgX.activityFeed(Object.values(S.tasks), Object.values(S.projects), { projectId: st.project || null, kind: st.kind });
    const shown = feed.slice(0, st.limit); const days = {};
    shown.forEach(e => { const d = OrgX.ymd(new Date(e.at)); (days[d] = days[d] || []).push(e); });
    let h = `<div class="filters ox-act-f"><label class="lbl">${esc(IT("actType", "Show"))}<select class="ctl sm" data-act-change="ox-act-kind">${ACT_KINDS.map(([k, l]) => `<option value="${k}" ${st.kind === k ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label><label class="lbl">${esc(IT("actProject", "Project"))}<select class="ctl sm" data-act-change="ox-act-project"><option value="">${esc(IT("actAllProjects", "All projects"))}</option>${activeProjects().concat(Object.values(S.projects).filter(p => p.status === "archived" && !p.deletedAt)).filter((p, i, a) => a.indexOf(p) === i).sort((a, b) => a.name.localeCompare(b.name)).map(p => `<option value="${esc(p.id)}" ${st.project === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label><span class="muted ox-small">${esc(IT("actCount", "{count} events", { count: feed.length }))}</span></div>`;
    if (!shown.length) return h + emptyHTML("history", esc(IT("actEmpty", "No activity yet")), esc(IT("actEmptyText", "Changes to tasks and projects show up here.")));
    Object.keys(days).forEach(d => {
      h += `<div class="group"><div class="group-h">${esc(fmtDate(d))} <span class="muted">${esc(parseYmd(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }))}</span><span class="n">${days[d].length}</span></div><div class="ox-act-list">`;
      h += days[d].map(e => { const t = e.taskId && S.tasks[e.taskId]; const p = e.projectId && S.projects[e.projectId];
        return `<div class="ox-act ox-k-${esc(e.kind)}"><span class="ox-act-t mono">${esc(new Date(e.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}</span><span class="ox-act-main">${t && !t.deletedAt ? `<button type="button" class="ox-act-name" data-act="open" data-id="${esc(t.id)}">${esc(e.title || IT("untitled", "Untitled"))}</button>` : e.taskId ? `<span class="ox-act-name">${esc(e.title || IT("untitled", "Untitled"))}</span>` : ""}<span class="ox-act-what">${esc(actLine(e))}</span>${p && !e.project && e.kind !== "comments" ? `<span class="ox-act-proj muted"><span class="dot" style="background:${esc(p.color || "var(--muted)")}"></span>${esc(p.name)}</span>` : ""}${e.by && e.by !== "you" ? `<span class="muted ox-small">${esc(IT("actBy", "by {who}", { who: e.by }))}</span>` : ""}</span></div>`; }).join("");
      h += `</div></div>`;
    });
    if (feed.length > shown.length) h += `<button type="button" class="more-toggle" data-act="ox-act-more">${esc(IT("actMore", "Show older activity"))}</button>`;
    return h;
  };
  ACT["ox-act-kind"] = el => { ui().act = Object.assign({}, ui().act, { kind: el.value, limit: 100 }); renderBody(); };
  ACT["ox-act-project"] = el => { ui().act = Object.assign({}, ui().act, { project: el.value, limit: 100 }); renderBody(); };
  ACT["ox-act-more"] = () => { ui().act.limit += 200; renderBody(); };

  /* ======================================================================
     11. Plugins (Super Productivity SP-D15): user code in a sandboxed iframe with a narrow task API
     Off by default. Each plugin runs in <iframe sandbox="allow-scripts"> (no same-origin: no access to this page, its
     storage or the sign-in) and talks to Trellis only through postMessage calls that are checked here. Plugins and the
     switch are stored on this device only and never sync, so a plugin can't start running on another device by itself.
     ====================================================================== */
  const PKEY = "trellis-plugins-v1";
  const pstate = () => { try { return JSON.parse(localStorage.getItem(PKEY) || "null") || { enabled: false, list: [] }; } catch (e) { return { enabled: false, list: [] }; } };
  const psave = s => { try { localStorage.setItem(PKEY, JSON.stringify(s)); } catch (e) { toast(IT("plgSaveFail", "Couldn't save plugins on this device.")); } };
  const running = {}; // id → {frame, commands: [{id,label}], calls, windowStart, adds}
  const BOOT = `(function(){var n=0,p={},h={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply){var q=p[d.oxReply];if(!q)return;delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}else if(d.oxEvent){(h[d.oxEvent]||[]).forEach(function(f){try{f(d.data)}catch(x){}});}});function c(m,a){return new Promise(function(r,j){var id=++n;p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
window.trellis={tasks:{list:function(q){return c("tasks.list",[q||""])},add:function(f){return c("tasks.add",[f])},update:function(id,f){return c("tasks.update",[id,f])},complete:function(id){return c("tasks.complete",[id])}},projects:{list:function(){return c("projects.list",[])}},toast:function(m){return c("toast",[String(m)])},command:function(id,label,fn){h["command:"+id]=[fn];return c("command",[String(id),String(label)])},on:function(ev,fn){(h[ev]=h[ev]||[]).push(fn)}};})();`;
  const EXAMPLE = `// Example: a command that counts open tasks, and a log of completions.
trellis.command("count", "Count open tasks", async () => {
  const tasks = await trellis.tasks.list("done = false");
  trellis.toast(tasks.length + " open tasks");
});
trellis.on("taskCompleted", t => { document.body.textContent = "Last completed: " + t.title; });`;
  // A srcdoc frame inherits the page's CSP: when the sync server serves the app with a script nonce (server/src/webapp.js),
  // the plug-in's scripts carry the same nonce, or the browser would block them (wave 11, docs/SECURITY-MODEL.md).
  const cspNonce = () => { try { const el = document.querySelector("script[nonce]"); const n = el && (el.nonce || el.getAttribute("nonce")); return n && /^[A-Za-z0-9+/=]+$/.test(n) ? ` nonce="${n}"` : ""; } catch (e) { return ""; } };
  // Package plug-ins (installed from a manifest, js/wave10-int.js) get only what their manifest asks for (wave 11): without
  // the "network" permission their frame carries a CSP that blocks every request (fetch, images, sockets), and API calls
  // outside their permissions are refused (PLG_PERM below). Pasted plug-ins keep the full API, as their warning says.
  const NO_NET_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">`;
  function srcdoc(code, perms) { const safe = String(code).replace(/<\/script/gi, "<\\/script"); const N = cspNonce(); const net = !Array.isArray(perms) || perms.includes("network"); return `<!doctype html><html><head><meta charset="utf-8">${net ? "" : NO_NET_CSP}<style>body{font:13px system-ui,sans-serif;margin:8px;color:#333;background:#fff}</style></head><body><script${N}>${BOOT}${String(window.OXPLG_BOOT || "").replace(/<\/script/gi, "<\\/script")}<\/script><script${N}>${safe}<\/script></body></html>`; }
  function host() {
    let h = document.getElementById("oxPluginHost");
    if (!h) { h = document.createElement("div"); h.id = "oxPluginHost"; h.hidden = true; h.setAttribute("aria-label", IT("plgPanels", "Plugin panels")); document.body.appendChild(h); }
    return h;
  }
  function startPlugin(pl) {
    stopPlugin(pl.id);
    const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts"); f.setAttribute("title", IT("plgFrame", "Plugin {name}", { name: pl.name })); f.dataset.plugin = pl.id; f.referrerPolicy = "no-referrer";
    const perms = pl.pkg && Array.isArray(pl.pkg.permissions) ? pl.pkg.permissions.map(String) : null;
    f.srcdoc = srcdoc(pl.code, perms); host().appendChild(f);
    running[pl.id] = { frame: f, commands: [], calls: 0, windowStart: Date.now(), adds: 0, name: pl.name, perms };
  }
  function stopPlugin(id) { const r = running[id]; if (r) { r.frame.remove(); delete running[id]; } }
  function syncPlugins() {
    const s = pstate(); const list = s.list.concat(typeof window.OXPLG_EXTRA === "function" ? window.OXPLG_EXTRA() : []); // + plug-ins shared through sync that this device allowed (js/wave5-big.js)
    const want = new Set(s.enabled ? list.filter(p => p.on).map(p => p.id) : []);
    Object.keys(running).forEach(id => { if (!want.has(id)) stopPlugin(id); });
    list.forEach(p => { if (want.has(p.id) && !running[p.id]) startPlugin(p); });
  }
  /** The manifest permission(s) an API call needs (package plug-ins only): null = always allowed (toast), a name or a list
   * of names (all needed), false = refused: a call this table doesn't know is never granted (red team R11-01). Hooks see
   * task contents, so registering one needs tasks.read; the before* hooks (which may change a write) and their answers
   * need tasks.write as well. */
  const PLG_PERM = (call, args) => {
    const c = String(call);
    if (c === "toast") return null;
    if (c === "hooks.register") return /^before/.test(String(args && args[0])) ? ["tasks.read", "tasks.write"] : "tasks.read";
    if (c === "hooks.answer") return ["tasks.read", "tasks.write"];
    if (c === "folders.list") return "projects.read";
    if (/^folders\./.test(c)) return "projects.write";
    if (c === "tasks.list" || c === "tags.list" || c === "perspectives.list" || c === "perspectives.tasks") return "tasks.read";
    if (/^(tasks|tags|perspectives)\./.test(c)) return c === "perspectives.open" ? "ui.commands" : "tasks.write";
    if (c === "projects.list") return "projects.read";
    if (/^projects\./.test(c)) return "projects.write";
    if (c === "command") return "ui.commands";
    if (/^ui\./.test(c)) return "ui.panel";
    return false;
  };
  const API = {
    "tasks.list": ([q]) => { let list = all(); if (q) { const f = compileFilter(String(q)); list = list.filter(f.test); } return list.slice(0, 500).map(t => OrgX.pluginTask(t, S.projects)); },
    "tasks.add": ([f], r) => { if (++r.adds > 100) throw new Error("too many new tasks from one plugin"); const { fields, errors } = OrgX.pluginFields(f); if (errors.length) throw new Error(errors.join("; ")); if (!fields.title) throw new Error("title is required"); if (fields.projectId && !S.projects[fields.projectId]) delete fields.projectId; const t = createTask(Object.assign({ status: "inbox" }, fields), { by: "plugin " + r.name }); return OrgX.pluginTask(t, S.projects); },
    "tasks.update": ([id, f], r) => { const t = S.tasks[id]; if (!t || t.deletedAt) throw new Error("task not found"); const { fields, errors } = OrgX.pluginFields(f); if (errors.length) throw new Error(errors.join("; ")); if (fields.projectId && !S.projects[fields.projectId]) delete fields.projectId; updateTask(id, fields, { by: "plugin " + r.name }); return OrgX.pluginTask(S.tasks[id], S.projects); },
    "tasks.complete": ([id]) => { const t = S.tasks[id]; if (!t || t.deletedAt) throw new Error("task not found"); completeTask(id); return OrgX.pluginTask(S.tasks[id], S.projects); },
    "projects.list": () => activeProjects().map(p => ({ id: p.id, name: p.name, status: p.status })),
    toast: ([m], r) => { toast(IT("plgToast", "{name}: {msg}", { name: r.name, msg: String(m).slice(0, 200) })); return true; },
    command: ([id, label], r) => { id = String(id).slice(0, 40); r.commands = r.commands.filter(c => c.id !== id).concat([{ id, label: String(label).slice(0, 60) }]).slice(0, 10); if (/^settings/.test(curRoute())) renderBody(); return true; },
  };
  window.addEventListener("message", e => {
    const d = e.data; if (!d || typeof d !== "object" || !d.oxCall) return;
    const id = Object.keys(running).find(k => running[k].frame.contentWindow === e.source); if (!id) return;
    const r = running[id]; const reply = o => { try { e.source.postMessage(Object.assign({ oxReply: d.id }, o), "*"); } catch (x) {} };
    if (!pstate().enabled) return reply({ error: "plugins are turned off" });
    const now = Date.now(); if (now - r.windowStart > 1000) { r.windowStart = now; r.calls = 0; } if (++r.calls > 60) return reply({ error: "too many calls" });
    const fn = own(API, d.oxCall) ? API[d.oxCall] : null; if (!fn) return reply({ error: "unknown call " + String(d.oxCall).slice(0, 40) });
    if (r.perms) { const need = PLG_PERM(d.oxCall, d.args); if (need === false) return reply({ error: "package plug-ins can't use " + String(d.oxCall).slice(0, 40) }); const miss = [].concat(need || []).find(p => !r.perms.includes(p)); if (miss) return reply({ error: `this plug-in's manifest doesn't ask for the ${miss} permission` }); }
    const fail = err => reply({ error: String(err && err.message || err).slice(0, 300) });
    try { const args = Array.isArray(d.args) ? d.args.slice(0, 3) : []; Promise.resolve(fn(args, r)).then(v => reply({ result: JSON.parse(JSON.stringify(v ?? null)) }), fail); } catch (err) { fail(err); } // calls may answer later (dialogs)
  });
  COMPLETE_HOOKS.push(t => { Object.values(running).forEach(r => { try { r.frame.contentWindow.postMessage({ oxEvent: "taskCompleted", data: OrgX.pluginTask(t, S.projects) }, "*"); } catch (e) {} }); });
  ACT["ox-plg-enable"] = el => { const s = pstate(); s.enabled = !!el.checked; psave(s); syncPlugins(); renderBody(); };
  ACT["form:ox-plg-add"] = f => { const name = f.name.value.trim().slice(0, 60) || IT("plgUntitled", "Untitled plugin"); const code = f.code.value; if (!code.trim()) return; const s = pstate(); s.list.push({ id: "pl" + newId(), name, code: code.slice(0, 200000), on: true }); psave(s); syncPlugins(); blurBody(); toast(IT("plgAdded", "Added {name}", { name })); };
  ACT["ox-plg-example"] = () => { const ta = $('form[data-form="ox-plg-add"] textarea[name="code"]'); const nm = $('form[data-form="ox-plg-add"] input[name="name"]'); if (ta) ta.value = EXAMPLE; if (nm && !nm.value) nm.value = IT("plgExampleName", "Open task counter"); };
  ACT["ox-plg-toggle"] = (el, e, c) => { const s = pstate(); const p = s.list.find(x => x.id === c.v); if (!p) return; p.on = !!el.checked; psave(s); syncPlugins(); renderBody(); };
  ACT["ox-plg-del"] = (el, e, c) => { const u = ui(); if (u.confirm !== "plg:" + c.v) { u.confirm = "plg:" + c.v; renderBody(); return; } u.confirm = null; const s = pstate(); s.list = s.list.filter(x => x.id !== c.v); psave(s); syncPlugins(); renderBody(); };
  ACT["ox-plg-run"] = el => { const r = running[el.dataset.id]; if (!r) return; try { r.frame.contentWindow.postMessage({ oxEvent: "command:" + el.dataset.v, data: null }, "*"); } catch (e) {} };
  ACT["ox-plg-panel"] = el => { const r = running[el.dataset.id]; if (!r) return; const h = host(); const showing = !h.hidden && h.dataset.show === el.dataset.id; [...h.children].forEach(f => { f.hidden = f.dataset.plugin !== el.dataset.id; }); h.dataset.show = el.dataset.id; h.hidden = showing; renderBody(); };
  SETTINGS_SECTIONS.push({ id: "ox-plugins", title: () => IT("plgTitle", "Plugins"), html: () => {
    const s = pstate(); const u = ui(); const h0 = document.getElementById("oxPluginHost");
    return `<div class="callout ox-warn">${ic("lock")}<span>${esc(IT("plgWarn", "Plugins run code that you paste in. Only add code you trust and have read. Each plugin runs in a sandboxed frame without access to this page, your sign-in or your other data; it can list, add, change and complete tasks only through the plugin API, and it may reach the internet. Plugins stay on this device and don't sync."))}</span></div>
      <label class="switch"><input type="checkbox" data-act-change="ox-plg-enable" ${s.enabled ? "checked" : ""}><span>${esc(IT("plgEnable", "Allow plugins on this device"))}</span></label>
      ${s.list.length ? `<div class="ox-plg-list">${s.list.map(p => { const r = running[p.id]; return `<div class="ox-plg"><label class="switch"><input type="checkbox" data-act-change="ox-plg-toggle" data-v="${esc(p.id)}" ${p.on ? "checked" : ""} ${s.enabled ? "" : "disabled"}><span><b>${esc(p.name)}</b> <span class="muted ox-small">${esc(r ? IT("plgRunning", "running") : IT("plgStopped", "stopped"))}</span></span></label><span class="sp"></span>${r ? r.commands.map(c => `<button type="button" class="btn sm" data-act="ox-plg-run" data-id="${esc(p.id)}" data-v="${esc(c.id)}">${esc(c.label)}</button>`).join("") + `<button type="button" class="btn sm" data-act="ox-plg-panel" data-id="${esc(p.id)}">${esc(h0 && !h0.hidden && h0.dataset.show === p.id ? IT("plgHide", "Hide panel") : IT("plgShow", "Show panel"))}</button>` : ""}<button type="button" class="btn sm ${u.confirm === "plg:" + p.id ? "danger" : ""}" data-act="ox-plg-del" data-v="${esc(p.id)}">${esc(u.confirm === "plg:" + p.id ? IT("plgDelConfirm", "Confirm remove") : IT("plgDel", "Remove"))}</button></div>`; }).join("")}</div>` : ""}
      <form class="stack ox-plg-form" data-form="ox-plg-add" autocomplete="off"><label class="lbl">${esc(IT("plgName", "Plugin name"))}<input class="ctl" name="name" maxlength="60"></label><label class="lbl">${esc(IT("plgCode", "Code (JavaScript)"))}<textarea class="ctl mono" name="code" rows="6" spellcheck="false" placeholder="trellis.command(&quot;hello&quot;, &quot;Say hello&quot;, () => trellis.toast(&quot;Hello&quot;));"></textarea></label>
      <div class="row-btns"><button class="btn primary">${ic("plus")}${esc(IT("plgAdd", "Add plugin"))}</button><button type="button" class="btn" data-act="ox-plg-example">${esc(IT("plgExample", "Insert example"))}</button></div></form>
      <details class="ox-small"><summary>${esc(IT("plgApi", "Plugin API"))}</summary><pre class="code">trellis.tasks.list(query) → tasks (query uses the filter syntax, e.g. "done = false")
trellis.tasks.add({title, notes, due, planned, start, status, tags, contexts, priority, estimate, projectId})
trellis.tasks.update(id, fields) · trellis.tasks.complete(id)
trellis.projects.list() · trellis.toast(text)
trellis.command(id, label, fn) adds a button here · trellis.on("taskCompleted", fn)</pre></details>`;
  } });
  syncPlugins();
  window.OrgPlugins = { running, sync: syncPlugins, API, PLG_PERM }; // API: js/wave5-big.js adds projects, tags, perspectives and dialogs

  /* ======================================================================
     12. Drag to reorder (tags on the Tags page and in the sidebar; perspectives in the sidebar)
     ====================================================================== */
  let dragKey = null;
  document.addEventListener("dragstart", e => { const el = e.target && e.target.closest && e.target.closest("[data-ox-drag]"); if (!el) return; dragKey = el.dataset.oxDrag; try { e.dataTransfer.setData("text/x-ox", dragKey); e.dataTransfer.effectAllowed = "move"; } catch (x) {} e.stopPropagation(); }, true);
  document.addEventListener("dragover", e => { if (!dragKey) return; const el = e.target && e.target.closest && e.target.closest("[data-ox-drop]"); if (el && el.dataset.oxDrop.split(":")[0] === dragKey.split(":")[0]) { e.preventDefault(); el.classList.add("ox-over"); } }, true);
  document.addEventListener("dragleave", e => { const el = e.target && e.target.closest && e.target.closest("[data-ox-drop]"); if (el) el.classList.remove("ox-over"); }, true);
  document.addEventListener("drop", e => {
    if (!dragKey) return; const el = e.target && e.target.closest && e.target.closest("[data-ox-drop]"); const k = dragKey; dragKey = null;
    if (!el) return; const [kind, from] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)]; const to = el.dataset.oxDrop.slice(kind.length + 1);
    if (el.dataset.oxDrop.slice(0, kind.length + 1) !== kind + ":" || from === to) return;
    e.preventDefault(); e.stopPropagation();
    if (kind === "tag") { moveTag(from, to); rerender(); } else if (kind === "filter") moveFilter(from, to);
  }, true);
  document.addEventListener("dragend", () => { dragKey = null; $$(".ox-over").forEach(x => x.classList.remove("ox-over")); }, true);

  /* ---------- styles ---------- */
  addStyle(`
  .ox-small{font-size:12px}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .ox-ws-side{padding:0 10px 8px}.ox-ws-pick select{width:100%}.ox-ws-search{margin:0 0 8px}.ox-ws-all-pal{margin-top:8px;font-size:12px}.ox-ws-chip{display:inline-flex;align-items:center;gap:3px}
  .ox-ws-list{display:flex;flex-direction:column;gap:6px}.ox-ws-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--line);border-radius:8px}.ox-ws-row.on{border-color:var(--accent)}.ox-ws-row .sp,.ox-plg .sp,.ox-arch-row .sp{flex:1}
  .ox-ws-row .dot{width:10px;height:10px;border-radius:50%;display:inline-block}
  .ox-move-ws{display:inline-flex;align-items:center;gap:6px}.ox-pbtns{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center}.ox-pbtns .n{font-size:11px;opacity:.8}
  .ox-tagrow{gap:6px;flex-wrap:wrap;padding-left:calc(var(--d,0) * 18px)}.ox-tagdesc{font-size:12px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ox-grip{cursor:grab;color:var(--muted);user-select:none;padding:0 2px}.ox-fav.on{color:var(--accent)}.ox-over{outline:2px dashed var(--accent);outline-offset:-2px}
  .ox-tagopts{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px}
  .ox-tagnav{padding-left:calc(var(--depth,0) * 14px)}.ox-tagnav .nav{width:100%}.ox-sep{height:1px;background:var(--line);margin:4px 10px}
  .m-label.ox-inh{opacity:.65;font-style:italic}
  .ox-avail{margin-left:6px;flex-wrap:wrap}
  .ox-secarchived{margin-top:10px}.ox-arch-row{display:flex;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid var(--line)}
  .ox-isec-bar{margin-top:10px}.ox-isec .group-h{gap:6px}
  .ox-drawer{display:flex;flex-direction:column;gap:8px;margin-top:8px}
  .ox-pextra{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}
  .ox-bmbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 10px;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;overflow-x:auto}
  .ox-bm{display:inline-flex;align-items:center;gap:2px;background:var(--surface);border:1px solid var(--line);border-radius:999px;padding:2px 8px;max-width:100%}.ox-bm a{color:var(--accent);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px}
  .ox-pcom h3{margin:0 0 6px;font-size:14px}.ox-pc{border-top:1px solid var(--line);padding:6px 0}.ox-pc-h{display:flex;align-items:center}.ox-pc-h .sp{flex:1}.ox-pc-b{overflow-wrap:anywhere}
  .ox-act-list{display:flex;flex-direction:column}.ox-act{display:flex;gap:10px;padding:6px 10px;border-bottom:1px solid var(--line);align-items:baseline}.ox-act-t{color:var(--muted);font-size:12px;min-width:64px}
  .ox-act-main{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;min-width:0}.ox-act-name{font-weight:600;background:none;border:0;padding:0;color:var(--fg);cursor:pointer;text-align:left;overflow-wrap:anywhere}
  .ox-act-proj .dot{width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:4px}.ox-k-completed .ox-act-what{color:var(--ok)}.ox-k-deleted .ox-act-what{color:var(--warn)}
  .ox-chips{display:flex;gap:6px;flex-wrap:wrap}.ox-chips .chip{display:inline-flex;align-items:center;gap:4px}
  .ox-warn{display:flex;gap:8px;align-items:flex-start}.ox-plg-list{display:flex;flex-direction:column;gap:6px}.ox-plg{display:flex;align-items:center;gap:6px;flex-wrap:wrap;border:1px solid var(--line);border-radius:8px;padding:6px 8px}
  #oxPluginHost{position:fixed;right:12px;bottom:12px;width:min(360px,calc(100vw - 24px));height:260px;z-index:60;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);overflow:hidden}
  #oxPluginHost[hidden]{display:block;visibility:hidden;pointer-events:none;width:1px;height:1px;opacity:0}
  #oxPluginHost iframe{width:100%;height:100%;border:0;background:#fff}#oxPluginHost iframe[hidden]{display:none}
  `);
  scheduleRender();
})();
