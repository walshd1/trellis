/* Trellis × Plane-style planning: workflow states, estimates, cycles, modules, stale automations,
   analytics, command palette, stickies, extra relations, copy to project, intake actions.
   Clean-room implementation from Plane's user-facing behaviour (Plane is AGPL-3.0; no code copied).
   Part 1 (`Plane`) is pure and testable in Node; part 2 wires the UI when loaded in the app.
 * Loads at start-up (index.html). ACT: pl-pal-run, the drawer's pl-state … pl-decline. Registers: Lazy group "planepages"
 * (js/plane/plane-pages.js: the pages and dialogs; BODY ×7 and their ACTs are Lazy.body / Lazy.act stubs here), ROUTES ×5,
 * AFTER ×2, NAV_EXTRA ×4, DRAWER_SECTIONS, ROW_META ×4, COMPLETE_HOOKS, SWEEP_HOOKS ×3, Hooks: task:save, Layers: body:inbox. Tests: test/ui-plane.smoke.js,
 * test/ui-plane.test.js, test/w13-wave-e.smoke.js, test/wave9-ai.smoke.js. */
const Plane = (() => {
  "use strict";
  const pad2 = n => String(n).padStart(2, "0");
  const ymdOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
  const addD = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymdOf(d); };
  const diffD = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const shortDate = s => { const d = parse(s); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };

  /* ---------- workflow states ---------- */
  const GROUPS = [
    { key: "backlog", label: "Backlog", color: "#d9d9d9" }, { key: "unstarted", label: "Unstarted", color: "#3f76ff" },
    { key: "started", label: "Started", color: "#f59e0b" }, { key: "completed", label: "Completed", color: "#16a34a" },
    { key: "cancelled", label: "Cancelled", color: "#dc2626" },
  ];
  const GROUP_KEYS = GROUPS.map(g => g.key);
  const groupInfo = k => GROUPS.find(g => g.key === k) || null;
  /** A new project's states: Backlog (default), Todo, In Progress, Done and Cancelled, one per group, with ids from mkId. */
  function defaultStates(mkId) {
    return [["Backlog", "backlog", true], ["Todo", "unstarted"], ["In Progress", "started"], ["Done", "completed"], ["Cancelled", "cancelled"]]
      .map(([name, group, def], i) => ({ id: mkId(), name, group, color: groupInfo(group).color, seq: (i + 1) * 1000, isDefault: !!def }));
  }
  const sortStates = states => (states || []).slice().sort((a, b) => GROUP_KEYS.indexOf(a.group) - GROUP_KEYS.indexOf(b.group) || (a.seq || 0) - (b.seq || 0));
  const defaultState = states => (states || []).find(s => s.isDefault) || sortStates(states)[0] || null;
  /** GTD status a state group maps to when the user picks a state. */
  const groupToStatus = g => g === "backlog" ? "someday" : g === "completed" ? "done" : g === "cancelled" ? "cancelled" : "next";
  const doneish = t => t.status === "done" || t.status === "archived";
  /** State groups consistent with the task's GTD status (null = any, e.g. reference). */
  function compatibleGroups(t) {
    if (doneish(t)) return t.cancelled ? ["cancelled"] : ["completed"];
    if (t.status === "someday") return ["backlog"];
    if (t.status === "inbox" || t.status === "next" || t.status === "waiting") return ["unstarted", "started"];
    return null;
  }
  /** Reverse sync: the state id a task should have after its GTD status changed elsewhere. Keeps the current state when it still fits. */
  function reconcileState(states, t) {
    if (!states || !states.length) return t.state || null;
    const cur = states.find(s => s.id === t.state);
    const groups = compatibleGroups(t);
    if (cur && (!groups || groups.includes(cur.group))) return cur.id;
    const def = defaultState(states);
    if (!groups || groups.includes(def.group)) return def.id;
    const sorted = sortStates(states);
    for (const g of groups) { const s = sorted.find(x => x.group === g); if (s) return s.id; }
    return cur ? cur.id : def.id;
  }
  /** Group for tasks without custom states (GTD fallback used by analytics/progress). */
  function fallbackGroup(t) {
    if (t.status === "reference") return null;
    if (doneish(t)) return t.cancelled ? "cancelled" : "completed";
    if (t.status === "someday") return "backlog";
    if (t.status === "inbox") return "unstarted";
    return "started";
  }

  /* ---------- estimates ---------- */
  const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i));
  const EST_TEMPLATES = {
    points: [{ key: "fib", label: "Fibonacci", values: ["1", "2", "3", "5", "8", "13"] }, { key: "linear", label: "Linear", values: seq(1, 6) }, { key: "squares", label: "Squares", values: ["1", "4", "9", "16", "25", "36"] }, { key: "custom", label: "Custom", values: [] }],
    categories: [{ key: "tshirt", label: "T-shirt sizes", values: ["XS", "S", "M", "L", "XL", "XXL"] }, { key: "difficulty", label: "Easy to hard", values: ["Easy", "Medium", "Hard", "Very Hard"] }, { key: "custom", label: "Custom", values: [] }],
    time: [{ key: "hours", label: "Hours", values: seq(1, 6) }],
  };
  const EST_TYPES = { points: "Points", categories: "Categories", time: "Time" };
  /** Problems with an estimate system: a known type (points, categories, time) and 2 to 6 non-empty values of at most 20 characters, and more. → [error] (empty when fine) */
  function validateEstimate(type, values) {
    const errs = [];
    if (!EST_TYPES[type]) return ["Pick points, categories or time."];
    const v = (values || []).map(x => String(x).trim());
    if (v.length < 2 || v.length > 6) errs.push("Add between 2 and 6 values.");
    if (v.some(x => !x)) errs.push("Values can't be empty.");
    if (v.some(x => x.length > 20)) errs.push("Keep each value to 20 characters or fewer.");
    if (new Set(v.map(x => x.toLowerCase())).size !== v.length) errs.push("Each value must be unique.");
    if (type !== "categories" && v.some(x => x && !(isFinite(Number(x)) && Number(x) > 0))) errs.push(type === "time" ? "Hours must be numbers greater than 0." : "Point values must be numbers greater than 0.");
    return errs;
  }
  const normEstimate = (type, values) => values.map(x => String(x).trim()).map(x => type === "categories" ? x : Number(x));
  const estLabel = (est, v) => v == null || v === "" ? "" : est && est.type === "time" ? `${v}h` : String(v);
  const pointsOf = t => { const n = Number(t.points); return t.points != null && t.points !== "" && isFinite(n) ? n : 0; };

  /* ---------- cycles ---------- */
  function cycleStatus(c, T) { if (!c.start || !c.end) return "draft"; if (T < c.start) return "upcoming"; if (T > c.end) return "completed"; return "current"; }
  const daysLeft = (c, T) => Math.max(0, diffD(T, c.end));
  /** A cycle's status as display text: days left (current), starts in n days (upcoming), Draft or Completed. */
  function cycleStatusLabel(c, T) {
    const s = cycleStatus(c, T);
    if (s === "current") { const n = daysLeft(c, T); return n === 0 ? "Last day" : `${n} day${n === 1 ? "" : "s"} left`; }
    if (s === "upcoming") { const n = diffD(T, c.start); return `Starts in ${n} day${n === 1 ? "" : "s"}`; }
    return s === "draft" ? "Draft" : "Completed";
  }
  const sameScope = (a, b) => (a.projectId || null) === (b.projectId || null);
  function cyclesOverlap(a, b) { return sameScope(a, b) && !!(a.start && a.end && b.start && b.end) && a.start <= b.end && b.start <= a.end; }
  const OVERLAP_MSG = "Cycle dates overlap with another cycle. Clear both dates to save it as a draft instead.";
  /** Why a cycle can't be saved (no name, only one date, end before start, overlapping another cycle in its scope), or null. */
  function validateCycle(c, cycles) {
    if (!String(c.name || "").trim()) return "Give the cycle a name.";
    if (!!c.start !== !!c.end) return "Set both dates, or clear both to save a draft.";
    if (c.start && c.end && c.start > c.end) return "The end date must be on or after the start date.";
    if ((cycles || []).some(o => o.id !== c.id && cyclesOverlap(o, c))) return OVERLAP_MSG;
    return null;
  }
  /** Day a task left the remaining scope (completed or cancelled), or null. */
  function closedDay(t) {
    if (t.completedAt && doneish(t) && !t.cancelled) return ymdOf(new Date(t.completedAt));
    if (doneish(t)) return ymdOf(new Date(t.archivedAt || t.completedAt || t.updatedAt || 0));
    return null;
  }
  /** Burndown series: ideal straight line from scope to 0 and actual remaining per day up to today. */
  function burndown(tasks, c, mode, T) {
    if (!c.start || !c.end) return null;
    const w = t => mode === "points" ? pointsOf(t) : 1;
    const scope = tasks.reduce((s, t) => s + w(t), 0);
    const days = []; for (let d = c.start; d <= c.end && days.length < 400; d = addD(d, 1)) days.push(d);
    const n = days.length;
    const ideal = days.map((d, i) => n === 1 ? 0 : +(scope * (1 - i / (n - 1))).toFixed(2));
    const actual = days.filter(d => d <= T).map(d => scope - tasks.filter(t => { const cd = closedDay(t); return cd && cd <= d; }).reduce((s, t) => s + w(t), 0));
    return { days, ideal, actual, scope };
  }
  /** Progress counts by state group. total excludes cancelled. */
  function progress(tasks, groupOf) {
    const byGroup = {}; GROUP_KEYS.forEach(k => { byGroup[k] = 0; });
    let points = 0, pointsDone = 0;
    tasks.forEach(t => { const g = groupOf(t); if (g) byGroup[g]++; if (g !== "cancelled") { points += pointsOf(t); if (g === "completed") pointsDone += pointsOf(t); } });
    const total = tasks.filter(t => groupOf(t) !== "cancelled").length;
    return { total, done: byGroup.completed, byGroup, points, pointsDone, cancelled: byGroup.cancelled };
  }
  /** For each ended cycle with unfinished tasks: the next upcoming/current cycle in the same scope. */
  function rolloverPlan(cycles, tasks, T) {
    const plan = [];
    (cycles || []).filter(c => !c.archivedAt && cycleStatus(c, T) === "completed").forEach(c => {
      const open = tasks.filter(t => t.cycleId === c.id && !t.deletedAt && !doneish(t));
      if (!open.length) return;
      const next = cycles.filter(o => o.id !== c.id && !o.archivedAt && sameScope(o, c) && ["upcoming", "current"].includes(cycleStatus(o, T)) && o.start > c.end).sort((a, b) => a.start.localeCompare(b.start))[0];
      if (next) plan.push({ from: c.id, to: next.id, taskIds: open.map(t => t.id) });
    });
    return plan;
  }

  /* ---------- modules ---------- */
  const MODULE_STATUSES = [["backlog", "Backlog", "#a3a3a3"], ["planned", "Planned", "#3f76ff"], ["in-progress", "In progress", "#f59e0b"], ["paused", "Paused", "#737373"], ["completed", "Completed", "#16a34a"], ["cancelled", "Cancelled", "#dc2626"]];
  const moduleStatusInfo = k => { const m = MODULE_STATUSES.find(x => x[0] === k) || MODULE_STATUSES[1]; return { key: m[0], label: m[1], color: m[2] }; };
  const canArchiveModule = m => m.status === "completed" || m.status === "cancelled";
  /** Why a module can't be saved (no name, target before start), or null. */
  function validateModule(m) {
    if (!String(m.name || "").trim()) return "Give the module a name.";
    if (m.start && m.target && m.start > m.target) return "The target date must be on or after the start date.";
    return null;
  }

  /* ---------- stale automations ---------- */
  const MONTH_CHOICES = [0, 1, 3, 6, 9, 12];
  const CLOSABLE = ["inbox", "next", "waiting", "someday"];
  /** Plane project automations (project.automation): items to auto-archive and items to auto-close, also by their cycle or module (opts.cycles, opts.modules). → {archive: [ids], close: [ids]} */
  function staleActions(tasks, projects, now, opts = {}) {
    const T = ymdOf(now); const t0 = now.getTime(); const out = { archive: [], close: [] };
    const cyc = {}; (opts.cycles || []).forEach(c => { cyc[c.id] = c; });
    const mod = {}; (opts.modules || []).forEach(m => { mod[m.id] = m; });
    tasks.forEach(t => {
      if (t.deletedAt) return;
      const p = projects[t.projectId]; const a = p && p.automation; if (!a) return;
      const age = t0 - (t.updatedAt || t.createdAt || 0);
      if (a.archiveMonths && t.status === "done" && age >= a.archiveMonths * 30 * 864e5) out.archive.push(t.id);
      if (a.closeMonths && CLOSABLE.includes(t.status) && age >= a.closeMonths * 30 * 864e5) {
        const c = cyc[t.cycleId]; if (c && cycleStatus(c, T) === "current") return;
        if ((t.modules || []).some(id => mod[id] && mod[id].target && mod[id].target > T)) return;
        out.close.push(t.id);
      }
    });
    return out;
  }

  /* ---------- analytics ---------- */
  const X_AXES = [["status", "Status"], ["stateGroup", "State group"], ["priority", "Priority"], ["tag", "Tag"], ["context", "Context"], ["project", "Project"], ["area", "Area"], ["points", "Estimate points"], ["cycle", "Cycle"], ["module", "Module"], ["completedWeek", "Completed date (week)"], ["dueWeek", "Due date (week)"], ["createdWeek", "Created date (week)"]];
  const STATUS_ORDER = ["inbox", "next", "waiting", "someday", "reference", "done", "archived", "cancelled"];
  function weekOf(s, weekStart = 1) { const d = parse(s); const back = (d.getDay() - weekStart + 7) % 7; d.setDate(d.getDate() - back); return ymdOf(d); }
  /** The keys an item falls under on a chart or analytics X axis (state, group, priority, labels, assignees, cycle, module, project, dates by week). → [[key, label]] */
  function xKeys(t, x, L) {
    const wk = s => { const k = weekOf(s, L.weekStart ?? 1); return [[k, shortDate(k)]]; };
    switch (x) {
      case "status": return t.cancelled ? [["cancelled", "Cancelled"]] : [[t.status, L.statusLabel ? L.statusLabel(t.status) : t.status]];
      case "stateGroup": { const g = (L.groupOf || fallbackGroup)(t); return g ? [[g, groupInfo(g).label]] : []; }
      case "priority": return [[String(t.priority || 0), t.priority ? (L.prioLabel ? L.prioLabel(t.priority) : "P" + t.priority) : "None"]];
      case "tag": return (t.tags || []).length ? t.tags.map(v => [v, "#" + v]) : [["~", "No tag"]];
      case "context": return (t.contexts || []).length ? t.contexts.map(v => [v, "@" + v]) : [["~", "No context"]];
      case "project": return t.projectId ? [[t.projectId, L.projectName ? L.projectName(t.projectId) : t.projectId]] : [["~", "No project"]];
      case "area": { const a = L.areaOf ? L.areaOf(t) : t.areaId; return a ? [[a, L.areaName ? L.areaName(a) : a]] : [["~", "No area"]]; }
      case "points": return t.points != null && t.points !== "" ? [[String(t.points), String(t.points)]] : [["~", "No estimate"]];
      case "cycle": return t.cycleId ? [[t.cycleId, L.cycleName ? L.cycleName(t.cycleId) : t.cycleId]] : [["~", "No cycle"]];
      case "module": return (t.modules || []).length ? t.modules.map(id => [id, L.moduleName ? L.moduleName(id) : id]) : [["~", "No module"]];
      case "completedWeek": return t.completedAt && doneish(t) && !t.cancelled ? wk(ymdOf(new Date(t.completedAt))) : [];
      case "dueWeek": return t.due ? wk(t.due) : [];
      case "createdWeek": return t.createdAt ? wk(ymdOf(new Date(t.createdAt))) : [];
    }
    return [];
  }
  /** Bar chart data: items grouped by X axis key, counted or summed by estimate points (y "points"); weeks by date, state groups in group order. → [{key, label, value}] */
  function chartData(tasks, x, y, L = {}) {
    const m = new Map();
    tasks.forEach(t => { const w = y === "points" ? pointsOf(t) : 1; xKeys(t, x, L).forEach(([k, label]) => { const e = m.get(k) || { key: k, label, value: 0 }; e.value += w; m.set(k, e); }); });
    const arr = [...m.values()];
    const last = (a, b) => (a.key === "~") - (b.key === "~");
    if (/Week$/.test(x)) arr.sort((a, b) => a.key.localeCompare(b.key));
    else if (x === "stateGroup") arr.sort((a, b) => GROUP_KEYS.indexOf(a.key) - GROUP_KEYS.indexOf(b.key));
    else if (x === "status") arr.sort((a, b) => STATUS_ORDER.indexOf(a.key) - STATUS_ORDER.indexOf(b.key));
    else if (x === "priority") arr.sort((a, b) => Number(b.key) - Number(a.key));
    else if (x === "points") arr.sort((a, b) => last(a, b) || (isFinite(a.key) && isFinite(b.key) ? Number(a.key) - Number(b.key) : a.key.localeCompare(b.key)));
    else arr.sort((a, b) => last(a, b) || b.value - a.value || a.label.localeCompare(b.label));
    return arr;
  }
  /** Round an axis maximum up to 1, 2, 2.5 or 5 × 10^n. */
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const e = Math.pow(10, Math.floor(Math.log10(v))); const f = v / e;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
  }

  /** Axis ticks with a 1/2/2.5/5 × 10^n step: [0, step, …, max]. */
  function axisTicks(v) {
    const step = niceMax((v > 0 ? v : 1) / 5); const max = Math.ceil((v > 0 ? v : 1) / step - 1e-9) * step;
    const out = []; for (let x = 0; x <= max + 1e-9; x += step) out.push(+x.toFixed(6));
    return out;
  }

  /* ---------- palette search ---------- */
  /** 0 = no match; higher is better. Substring beats subsequence; earlier and word-start matches score higher. */
  function fuzzyScore(q, s) {
    q = String(q || "").toLowerCase().trim(); s = String(s || "").toLowerCase();
    if (!q) return 1;
    const i = s.indexOf(q);
    if (i >= 0) return 1000 - i + (i === 0 || /\W/.test(s[i - 1]) ? 200 : 0);
    let pos = -1, gaps = 0;
    for (const ch of q) { if (ch === " ") continue; const n = s.indexOf(ch, pos + 1); if (n < 0) return 0; gaps += n - pos - 1; pos = n; }
    return Math.max(1, 500 - gaps * 5);
  }

  /* ---------- stickies & intake ---------- */
  const isEmptySticky = s => !String(s.title || "").trim() && !String(s.body || "").trim();
  const canAddSticky = list => !(list || []).some(isEmptySticky);
  const snoozed = (t, T) => !!t.snoozedUntil && t.snoozedUntil > T;
  const daysToGo = (until, T) => Math.max(0, diffD(T, until));

  return {
    GROUPS, GROUP_KEYS, groupInfo, defaultStates, sortStates, defaultState, groupToStatus, compatibleGroups, reconcileState, fallbackGroup,
    EST_TEMPLATES, EST_TYPES, validateEstimate, normEstimate, estLabel, pointsOf,
    cycleStatus, cycleStatusLabel, daysLeft, cyclesOverlap, validateCycle, OVERLAP_MSG, burndown, progress, rolloverPlan, closedDay,
    MODULE_STATUSES, moduleStatusInfo, canArchiveModule, validateModule,
    MONTH_CHOICES, staleActions, X_AXES, weekOf, xKeys, chartData, niceMax, axisTicks, fuzzyScore,
    isEmptySticky, canAddSticky, snoozed, daysToGo, shortDate, addD, diffD,
  };
})();
if (typeof module !== "undefined") module.exports = Plane;

/* ======================================================================= UI ======================================================================= */
if (typeof window !== "undefined" && typeof ROUTES !== "undefined") (() => {
  "use strict";
  const P = Plane;
  const ui = () => (S.ui.pl = S.ui.pl || { modView: "list", ax: { x: "stateGroup", y: "count", scope: "" }, burn: "count", confirm: null, transfer: null, estDraft: {}, palSel: 0 });
  const cycles = () => S.settings.cycles || (S.settings.cycles = []);
  const modules = () => S.settings.modules || (S.settings.modules = []);
  const stickies = () => S.settings.stickies || (S.settings.stickies = []);
  const cycleById = id => cycles().find(c => c.id === id);
  const moduleById = id => modules().find(m => m.id === id);
  const sd = s => s ? P.shortDate(s) : "";
  const range = (a, b) => a && b ? `${sd(a)} – ${sd(b)}` : a ? `From ${sd(a)}` : b ? `Until ${sd(b)}` : "No dates";
  const projName = id => (S.projects[id] || {}).name || "a deleted project";
  const scopeName = o => o.projectId ? projName(o.projectId) : "All projects";

  Object.assign(ICONS, {
    cycle: '<path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20 3v4h-4"/><path d="M12 8v4l2.5 1.5"/>',
    module: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    sticky: '<path d="M5 4h14v10l-6 6H5z"/><path d="M13 20v-6h6"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
  });

  /* ---------- 9. extra relation kinds ---------- */
  Object.assign(Engine.RELATIONS, {
    start_before: { inverse: "start_after", label: "Starts before" }, start_after: { inverse: "start_before", label: "Starts after" },
    finish_before: { inverse: "finish_after", label: "Finishes before" }, finish_after: { inverse: "finish_before", label: "Finishes after" },
    implements: { inverse: "implemented_by", label: "Implements" }, implemented_by: { inverse: "implements", label: "Implemented by" },
  });

  /* ---------- 1. workflow states ---------- */
  const projectStates = pid => { const p = S.projects[pid]; return p && Array.isArray(p.states) && p.states.length ? p.states : null; };
  function planeStateOf(t) { const st = t && projectStates(t.projectId); return st ? st.find(s => s.id === t.state) || null : null; }
  function planeGroupOf(t) { const s = planeStateOf(t); return s ? s.group : P.fallbackGroup(t); }
  window.planeStateOf = planeStateOf; window.planeGroupOf = planeGroupOf;
  if (typeof ACT_LABEL !== "undefined") Object.assign(ACT_LABEL, { state: "State", snoozedUntil: "Snooze" }); // capitalised: the i7.s.State / i7.s.Snooze catalogue keys translate them (wave 9)
  /* Reverse sync: every save brings t.state in line with the GTD status, whoever changed it. */
  function reconcileTask(t) { const st = projectStates(t.projectId); if (!st || t.deletedAt) return; const id = P.reconcileState(st, t); if (id !== t.state) t.state = id; }
  const baseSaveTask = saveTaskBase; // the write without the save hooks (completion and enableStates below), as before
  Hooks.on("task:save", ({ t }) => { try { reconcileTask(t); } catch (e) { console.error(e); } }); // after js/tasks/comments.js's (-10)
  COMPLETE_HOOKS.push(t => { const st = projectStates(t.projectId); if (st) { const s = planeStateOf(t); if (!s || s.group !== "completed") { t.state = P.reconcileState(st, Object.assign({}, t, { state: null })); baseSaveTask(t); } } });
  /** A Cancelled state closes the item without archiving it (Plane keeps cancelled items in their group): status done with
   * the cancelled flag (state group "cancelled", plane.js compatibleGroups), no completion logged; Archive is separate. */
  function cancelKeep(id) {
    const t = S.tasks[id]; if (!t) return; const prev = clone(t);
    Object.assign(t, { prevStatus: OPEN_STATUS.has(t.status) ? t.status : t.prevStatus || "next", status: "done", cancelled: true, cancelledAt: Date.now(), completedAt: null, archivedAt: null, focused: false });
    saveTask(t); remindersChanged(t);
    toast(tx("toast.cancelled"), () => { Object.assign(t, prev); saveTask(t); remindersChanged(t); });
  }
  const OPEN_STATUS = new Set(["inbox", "next", "waiting", "someday", "scheduled"]);
  /** Forward mapping: picking a state moves the GTD status. */
  function setTaskState(id, stateId, quiet) {
    const t = S.tasks[id]; const st = t && projectStates(t.projectId); const s = st && st.find(x => x.id === stateId); if (!s) return;
    const from = planeStateOf(t); if (from && from.id === s.id) return;
    if (!quiet) logActivity(t, "state", from ? from.name : null, s.name);
    if (s.group === "completed") {
      t.state = s.id;
      if (!isDoneStatus(t)) completeTask(id);
      else { if (t.cancelled) Object.assign(t, { cancelled: false, status: "done", completedAt: Date.now(), archivedAt: null }); saveTask(t); }
    } else if (s.group === "cancelled") {
      t.state = s.id; if (!t.cancelled || t.status !== "done") cancelKeep(id); else saveTask(t);
    } else {
      if (isDoneStatus(t)) reopenTask(id);
      const cur = S.tasks[id].status;
      updateTask(id, { state: s.id, status: s.group === "backlog" ? "someday" : cur === "waiting" ? "waiting" : "next" });
    }
  }
  function enableStates(p) {
    p.states = P.defaultStates(newId); saveProject(p);
    projectTasks(p.id).forEach(t => { const before = t.state; reconcileTask(t); if (t.state !== before) baseSaveTask(t); });
  }
  Object.assign(P, { setTaskState, cancelKeep, enableStates, projectStates, psRefresh: () => { if (P._psRefresh) P._psRefresh(); } }); // psRefresh: plane-pages.js (its dialog only exists once that has loaded); // views.js and work-items.js (state columns, board drags, bulk edit)

  /* ---------- the pages: js/plane/plane-pages.js (Lazy group "planepages") ----------
     Project settings (States, Estimates, Labels, Automations), the cycle, module, analytics and stickies pages, the cycle and
     module dialogs and their actions load on first use (a route, an action) or when the browser is idle. Their routes, sidebar
     entries, row chips, the drawer section, the sweeps, the palette and the two-key shortcuts stay here; the group reads the
     helpers it shares with this file from Plane._h (set at the end of this part). */
  Lazy.group("planepages", { files: ["js/plane/plane-pages.js", "js/plane/types-pages.js"], eager: "idle", kb: 56, area: "plane" }); // types-pages.js: js/plane/types.js's pages
  ["pl-psettings", "pl-cycles", "pl-cycle", "pl-modules", "pl-module", "pl-analytics", "pl-stickies"].forEach(k => Lazy.body("planepages", k));
  Lazy.act("planepages", "pl-nav", "pl-ps-states", "pl-ps-st-name", "pl-ps-st-color", "pl-ps-st-default", "pl-ps-st-move", "pl-ps-st-del", "form:pl-ps-st-add",
    "pl-ps-est-edit", "pl-ps-est-cancel", "pl-ps-lb-color", "pl-ps-lb-del", "pl-ps-lb-used", "form:pl-ps-lb-add", "pl-ps-est-off", "pl-ps-est-type", "pl-ps-est-tpl", "form:pl-ps-est", "pl-ps-auto",
    "pl-cycle-new", "pl-cycle-edit", "form:pl-cycle", "pl-cycle-archive", "pl-cycle-unarchive", "pl-cycle-del", "pl-transfer", "pl-transfer-go", "pl-burn", "pl-rollover",
    "pl-mod-new", "pl-mod-edit", "pl-mod-view", "pl-mod-person", "form:pl-mod", "pl-mod-status", "pl-mod-archive", "pl-mod-unarchive", "pl-mod-delete", "pl-ax",
    "pl-st-add", "pl-st-title", "pl-st-body", "pl-st-color", "pl-st-move", "pl-st-del");
  /** Open a project's settings dialog at once (as before the split), "Loading…" inside until plane-pages.js is in; its
   *  it then fills the dialog if it is still open (Plane.psRefresh); once loaded, Plane._psOpen opens it directly. */
  window.planeProjectSettings = pid => {
    if (P._psOpen) return P._psOpen(pid);
    if (!S.projects[pid]) return;
    openModal(`<div class="pl-ps-modal" data-pid="${esc(pid)}"><p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p></div>`);
    Lazy.use("planepages", () => P.psRefresh());
  };
  ACT["pl-ps"] = (el, e, c) => window.planeProjectSettings(c.v); // plane-pages.js sets the same handler

  /* ---------- 5. project settings (States, Estimates, Automations): routes and the project header button ---------- */
  ROUTES.push(r => {
    if (!r.startsWith("project-settings-")) return null;
    const p = S.projects[r.slice(17)]; if (!p || p.deletedAt) return null;
    return { kind: "pl-psettings", pid: p.id, title: "Project settings", sub: p.name, noQuickAdd: true, headKey: p.name, actions: `<button class="btn" data-act="nav" data-route="project-${p.id}">${ic("folder")}${esc(I7s("Back to project"))}</button>` };
  });
  AFTER.push(m => {
    if (!m || m.kind !== "project" || !S.route.startsWith("project-")) return;
    const box = document.querySelector("#view .pj-actions") || document.querySelector("#view .vh-actions");
    if (box && !box.querySelector('[data-act="pl-ps"]')) box.insertAdjacentHTML("afterbegin", `<button class="btn" data-act="pl-ps" data-v="${esc(m.pid)}" title="${esc(I7s("States, estimates and automations"))}">${ic("cog")}<span class="pl-hide-sm">Project settings</span></button>`);
  });

  /* ---------- drawer sections: state, estimate, cycle, modules, copy, intake ---------- */
  const cycleChoices = t => cycles().filter(c => !c.archivedAt && P.cycleStatus(c, today()) !== "completed" && (!c.projectId || c.projectId === t.projectId));
  const moduleChoices = t => modules().filter(m => !m.archivedAt && (!m.projectId || m.projectId === t.projectId) && !(t.modules || []).includes(m.id));
  DRAWER_SECTIONS.push(t => {
    if (t.deletedAt) return "";
    const p = S.projects[t.projectId]; const st = projectStates(t.projectId); const est = p && p.estimate;
    const cur = planeStateOf(t); const cyc = cycleById(t.cycleId);
    const cOpts = cycleChoices(t); if (cyc && !cOpts.includes(cyc)) cOpts.unshift(cyc);
    let h = `<div class="pl-dr"><div class="section-t">Planning${p ? ` <button class="btn sm pl-link" data-act="pl-ps" data-v="${p.id}">${ic("cog")}Project settings</button>` : ""}</div><div class="pl-fields">`;
    if (st) h += `<label for="pl-d-state">${esc(I7s("State"))}</label><div class="hstack">${cur ? `<i class="pl-dot" style="background:${esc(cur.color)}"></i>` : ""}<select id="pl-d-state" class="ctl" data-act-change="pl-state" data-id="${t.id}">${P.sortStates(st).map(s => `<option value="${s.id}" ${t.state === s.id ? "selected" : ""}>${esc(s.name)} · ${P.groupInfo(s.group).label}</option>`).join("")}</select></div>`;
    if (est) h += `<label for="pl-d-pts">${esc(I7s("Estimate"))}</label><select id="pl-d-pts" class="ctl" data-act-change="pl-points" data-id="${t.id}"><option value="">None</option>${est.values.map((v, i) => `<option value="${i}" ${String(v) === String(t.points) ? "selected" : ""}>${esc(P.estLabel(est, v))}</option>`).join("")}</select>`;
    const on = k => !P.featureOn || P.featureOn(t.projectId, k); // per-project features (home-analytics.js)
    if (on("cycles")) h += `<label for="pl-d-cycle">Cycle</label><select id="pl-d-cycle" class="ctl" data-act-change="pl-cycle" data-id="${t.id}"><option value="">No cycle</option>${cOpts.map(c => `<option value="${c.id}" ${t.cycleId === c.id ? "selected" : ""}>${esc(c.name)} · ${esc(P.cycleStatusLabel(c, today()))}</option>`).join("")}</select>`;
    const mods = (t.modules || []).map(moduleById).filter(Boolean); const mOpts = moduleChoices(t);
    if (on("modules")) h += `<label for="pl-d-mod">Modules</label><div class="hstack pl-wrap">${mods.map(m => `<span class="chip">${ic("module", "i mini")}${esc(m.name)}<button class="pl-x" data-act="pl-mod-del" data-id="${t.id}" data-v="${m.id}" aria-label="Remove from ${esc(m.name)}">${ic("x", "i mini")}</button></span>`).join("")}${mOpts.length ? `<select id="pl-d-mod" class="ctl sm" data-act-change="pl-mod-add" data-id="${t.id}"><option value="">${esc(I7s("Add to module…"))}</option>${mOpts.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select>` : mods.length ? "" : `<span class="muted pl-small">No modules yet. Create one under Modules.</span>`}</div>`;
    const others = activeProjects().filter(x => x.id !== t.projectId).sort((a, b) => a.name.localeCompare(b.name));
    if (others.length) h += `<label for="pl-d-copy">Copy</label><select id="pl-d-copy" class="ctl" data-act-change="pl-copy" data-id="${t.id}"><option value="">Copy to another project…</option>${others.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select>`;
    h += `</div></div>`;
    if (t.status === "inbox" && on("intake")) {
      const T = today(); const sn = P.snoozed(t, T); const cf = ui().confirm === "decline:" + t.id;
      h += `<div class="pl-dr pl-intake"><div class="section-t">${esc(I7s("Intake"))}</div>
        <div class="hstack pl-wrap">${sn ? `<span class="chip">${ic("clock", "i mini")}Snoozed until ${esc(fmtDate(t.snoozedUntil))}</span><button class="btn sm" data-act="pl-unsnooze" data-id="${t.id}">${esc(I7s("Unsnooze"))}</button>` : `<span class="pl-small muted">${esc(I7s("Snooze until"))}</span><button class="chip btnchip" data-act="pl-snooze" data-id="${t.id}" data-v="${addDays(T, 1)}">Tomorrow</button><button class="chip btnchip" data-act="pl-snooze" data-id="${t.id}" data-v="${addDays(T, 7)}">Next week</button><input type="date" class="ctl sm" id="pl-snooze-date" min="${addDays(T, 1)}" aria-label="${esc(I7s("Snooze until date"))}"><button class="btn sm" data-act="pl-snooze" data-id="${t.id}">${esc(I7s("Snooze"))}</button>`}</div>
        <div class="hstack pl-wrap"><input class="ctl sm" id="pl-dup-q" placeholder="${esc(I7s("Mark as duplicate of… (search)"))}" aria-label="${esc(I7s("Find the original task"))}" autocomplete="off"><span id="pl-dup-hits" class="hstack pl-wrap"></span></div>
        <div class="hstack"><button class="btn sm ${cf ? "danger" : ""}" data-act="pl-decline" data-id="${t.id}">${ic("x")}${cf ? I7s("Confirm decline") : I7s("Decline")}</button><span class="pl-small muted">${esc(I7s("Declined items are archived and stay in History."))}</span></div></div>`;
    }
    return h;
  });
  function copyToProject(id, pid) {
    const t = S.tasks[id]; const p = S.projects[pid]; if (!t || !p) return;
    const f = clone(t);
    ["id", "num", "buckets", "pos", "activity", "relations", "comments", "firedKeys", "calEvents", "state", "cycleId", "sectionId", "createdAt", "updatedAt", "completedAt", "archivedAt", "deletedAt", "snoozedUntil", "declined", "prevStatus"].forEach(k => delete f[k]);
    Object.assign(f, { projectId: pid, areaId: null, start: null, due: null, end: null, reviewAt: null, relStart: null, assignee: "", reminders: [], modules: [], focused: false, myDay: null, steps: (t.steps || []).map(s => ({ ...s, id: newId() })), attachments: [] });
    if (isDoneStatus(t)) { f.status = "next"; f.cancelled = false; f.percent = 0; }
    if (f.points != null && !(p.estimate && p.estimate.values.some(v => String(v) === String(f.points)))) f.points = null;
    const copy = createTask(f, { implicitStatus: true });
    relateTasks(copy.id, t.id, "copiedfrom");
    toast(I7("t.Copiedto", "Copied to {name}", { name: p.name }), () => purgeTask(copy.id));
    return copy;
  }
  function renderDupHits(q) {
    const box = document.getElementById("pl-dup-hits"); const t = S.tasks[S.openId]; if (!box || !t) return;
    const hits = q.trim() ? all().filter(x => x.id !== t.id && P.fuzzyScore(q, x.title) >= 500).sort((a, b) => P.fuzzyScore(q, b.title) - P.fuzzyScore(q, a.title)).slice(0, 5) : [];
    box.innerHTML = hits.map(x => `<button class="chip btnchip" data-act="pl-dup" data-id="${t.id}" data-v="${x.id}">${esc(x.title.slice(0, 48))}</button>`).join("") || (q.trim() ? `<span class="muted pl-small">No matching tasks</span>` : "");
  }
  Object.assign(ACT, {
    "pl-state": (el, e, c) => setTaskState(c.id, el.value),
    "pl-points": (el, e, c) => { const p = S.projects[c.task.projectId]; const v = el.value === "" ? null : p.estimate.values[+el.value]; updateTask(c.id, { points: v ?? null }); },
    "pl-cycle": (el, e, c) => updateTask(c.id, { cycleId: el.value || null }),
    "pl-mod-add": (el, e, c) => { if (!el.value) return; updateTask(c.id, { modules: [...new Set([...(c.task.modules || []), el.value])] }); },
    "pl-mod-del": (el, e, c) => { e.stopPropagation(); updateTask(c.id, { modules: (c.task.modules || []).filter(x => x !== c.v) }); },
    "pl-copy": (el, e, c) => { if (el.value) copyToProject(c.id, el.value); el.value = ""; },
    "pl-snooze": (el, e, c) => {
      const v = c.v || (document.getElementById("pl-snooze-date") || {}).value;
      if (!v || v <= today()) { toast("Pick a date after today to snooze until."); return; }
      logActivity(c.task, "snoozedUntil", c.task.snoozedUntil || null, v); updateTask(c.id, { snoozedUntil: v }); toast(I7("t.Snoozeduntil", "Snoozed until {v}", { v: fmtDate(v) }), () => updateTask(c.id, { snoozedUntil: null }));
    },
    "pl-unsnooze": (el, e, c) => updateTask(c.id, { snoozedUntil: null }),
    "pl-dup": (el, e, c) => { relateTasks(c.id, c.v, "duplicateof"); archiveTask(c.id); toast(I7("t.Markedasaduplicateof", "Marked as a duplicate of “{v}”", { v: (S.tasks[c.v] || {}).title || "" })); },
    "pl-decline": (el, e, c) => {
      if (ui().confirm !== "decline:" + c.id) { ui().confirm = "decline:" + c.id; renderDrawer(); return; }
      ui().confirm = null; const t = c.task; t.declined = true; logActivity(t, "status", t.status, "archived"); archiveTask(c.id); toast("Declined and archived. Find it in History.");
    },
  });
  document.addEventListener("input", e => { if (e.target.id === "pl-dup-q") renderDupHits(e.target.value); if (e.target.id === "pl-sticky-q") filterStickies(e.target.value); if (e.target.id === "pl-pal-q") { ui().palSel = 0; palRender(e.target.value); } });

  /* ---------- row chips ---------- */
  ROW_META.push(t => { const s = planeStateOf(t); return s ? `<span class="pl-chip" title="State: ${esc(s.name)}"><i class="pl-dot" style="background:${esc(s.color)}"></i>${esc(s.name)}</span>` : ""; });
  ROW_META.push(t => { if (t.points == null || t.points === "") return ""; const p = S.projects[t.projectId]; return `<span class="pl-chip" title="Estimate">${ic("chart")}${esc(P.estLabel(p && p.estimate, t.points))}</span>`; });
  ROW_META.push(t => (t.modules || []).map(moduleById).filter(Boolean).map(m => `<span class="pl-chip">${ic("module")}${esc(m.name)}</span>`).join(""));
  ROW_META.push(t => t.declined ? `<span class="pl-chip">${esc(I7s("Declined"))}</span>` : P.snoozed(t, today()) ? `<span class="pl-chip">${ic("clock")}Snoozed</span>` : "");

  /* ---------- shared progress widgets ---------- */
  function progressInfo(tasks) { return P.progress(tasks, planeGroupOf); }

  /* ---------- 3. cycles ---------- */
  const cycleTasks = c => all().filter(t => t.cycleId === c.id);
  NAV_EXTRA.push({ group: "gtd", route: "cycles", label: "Cycles", icon: "cycle", count: () => cycles().filter(c => !c.archivedAt && P.cycleStatus(c, today()) === "current").length || "" });
  NAV_EXTRA.push({ group: "gtd", route: "modules", label: "Modules", icon: "module" });
  ROUTES.push(r => {
    if (r === "cycles") return { kind: "pl-cycles", title: "Cycles", sub: I7s("Time-boxed sprints. A task belongs to at most one cycle."), noQuickAdd: true, actions: `<button class="btn primary" data-act="pl-cycle-new">${ic("plus")}New cycle</button>` };
    if (r.startsWith("cycle-")) {
      const c = cycleById(r.slice(6)); if (!c) return null; const T = today();
      return { kind: "pl-cycle", cid: c.id, wide: true, title: c.name, sub: `${P.cycleStatusLabel(c, T)} · ${range(c.start, c.end)} · ${scopeName(c)}`, headKey: [c.name, c.start, c.end, c.projectId, P.cycleStatus(c, T)].join("|"),
        placeholder: I7s("Add a task to this cycle"), get defaults() { return Object.assign({ cycleId: c.id, status: "next" }, c.projectId ? { projectId: c.projectId } : {}); },
        actions: `<button class="btn" data-act="pl-cycle-edit" data-v="${c.id}">${ic("edit")}Edit</button>` };
    }
    return null;
  });
  function snapshotOf(c) {
    const ts = cycleTasks(c); const pr = progressInfo(ts);
    return { at: Date.now(), total: ts.length, done: pr.done, cancelled: pr.cancelled, open: ts.filter(t => !isDoneStatus(t)).length, points: pr.points, pointsDone: pr.pointsDone, byGroup: pr.byGroup };
  }
  function freezeSnapshots() {
    const T = today(); let changed = false;
    cycles().forEach(c => { if (P.cycleStatus(c, T) === "completed" && !c.snapshot) { c.snapshot = snapshotOf(c); changed = true; } });
    if (changed) saveSettings();
  }
  function sweepCycles() {
    freezeSnapshots();
    if (!S.settings.cycleAutoRollover) return;
    P.rolloverPlan(cycles(), all().filter(t => !spaceRec(t)), today()).forEach(pl => {
      const to = cycleById(pl.to);
      pl.taskIds.forEach(id => updateTask(id, { cycleId: pl.to }, { by: "automation" }));
      if (pl.taskIds.length && S.ready) toast(`Moved ${I7p(pl.taskIds.length, "unfinished task")} to “${to.name}”`);
    });
  }

  /* ---------- 4. modules ---------- */
  ROUTES.push(r => {
    if (r === "modules") return { kind: "pl-modules", title: "Modules", sub: I7s("Group related tasks into features. A task can be in several modules."), noQuickAdd: true, actions: `<button class="btn primary" data-act="pl-mod-new">${ic("plus")}New module</button>` };
    if (r.startsWith("module-")) {
      const m = moduleById(r.slice(7)); if (!m) return null; const si = P.moduleStatusInfo(m.status);
      return { kind: "pl-module", mid: m.id, wide: true, title: m.name, sub: `${si.label} · ${range(m.start, m.target)} · ${scopeName(m)}`, headKey: [m.name, m.status, m.start, m.target, m.projectId].join("|"),
        placeholder: I7s("Add a task to this module"), get defaults() { return Object.assign({ modules: [m.id], status: "next" }, m.projectId ? { projectId: m.projectId } : {}); },
        actions: `<button class="btn" data-act="pl-mod-edit" data-v="${m.id}">${ic("edit")}Edit</button>` };
    }
    return null;
  });

  /* ---------- 6. analytics ---------- */
  NAV_EXTRA.push({ group: "more", route: "analytics", label: "Analytics", icon: "chart" });
  NAV_EXTRA.push({ group: "more", route: "stickies", label: "Stickies", icon: "sticky", count: () => stickies().filter(s => !P.isEmptySticky(s)).length || "" });
  ROUTES.push(r => r === "analytics" ? { kind: "pl-analytics", title: "Analytics", sub: I7s("Counts by state group, plus a chart you can slice any way."), noQuickAdd: true } : null);

  /* ---------- 8. stickies ---------- */
  ROUTES.push(r => r === "stickies" ? { kind: "pl-stickies", title: "Stickies", sub: I7s("Quick notes that aren't tasks."), noQuickAdd: true, actions: `<button class="btn primary" data-act="pl-st-add">${ic("plus")}${esc(I7s("Add sticky"))}</button>` } : null);
  function filterStickies(q) {
    ui().stickyQ = q; const w = q.trim().toLowerCase();
    document.querySelectorAll(".pl-sticky").forEach(el => { el.hidden = !!w && !el.dataset.title.includes(w); });
  }
  AFTER.push(m => { if (!m || m.kind !== "pl-stickies" || !ui().focusSticky) return; const el = document.querySelector(`[data-sticky="${ui().focusSticky}"] .pl-st-title`); ui().focusSticky = null; if (el) el.focus(); });

  /* ---------- 11. intake: hide snoozed items from the Inbox ---------- */
  Layers.add("body:inbox", (args, inner) => {
    const m = args[0]; const T = today(); const hidden = all().filter(t => t.status === "inbox" && P.snoozed(t, T));
    if (!hidden.length) return inner([m]);
    const h = Store.withView({ tasks: t => !(t.status === "inbox" && P.snoozed(t, T)) }, () => inner([m])); // js/core/store.js: S.tasks without the snoozed
    hidden.sort((a, b) => a.snoozedUntil.localeCompare(b.snoozedUntil));
    return h + groupHTML("Snoozed", hidden, { key: "pl-snoozed", collapsed: true, rowOpts: t => ({ extra: `${I7p(P.daysToGo(t.snoozedUntil, T), "day")} to go` }) });
  });

  /* ---------- sweep: snoozes, cycles, stale automations ---------- */
  SWEEP_HOOKS.push(() => {
    const T = today();
    all().filter(t => t.snoozedUntil && t.snoozedUntil <= T).forEach(t => { t.snoozedUntil = null; saveTask(t); });
  });
  SWEEP_HOOKS.push(() => sweepCycles());
  SWEEP_HOOKS.push(() => {
    const r = P.staleActions(all(), S.projects, new Date(), { cycles: cycles(), modules: modules() });
    r.archive.forEach(id => { const t = S.tasks[id]; logActivity(t, "status", t.status, "archived", "automation"); Object.assign(t, { status: "archived", archivedAt: Date.now(), focused: false }); saveTask(t); });
    r.close.forEach(id => { const t = S.tasks[id]; logActivity(t, "status", t.status, "archived", "automation"); Object.assign(t, { prevStatus: t.status, status: "archived", cancelled: true, archivedAt: Date.now(), focused: false, autoClosed: true }); saveTask(t); remindersChanged(t); });
  });

  /* ---------- 7. command palette ---------- */
  let PAL = [];
  const BASE_ROUTES = [["inbox", "Inbox"], ["focus", "Focus"], ["myday", "My Day"], ["today", "Today"], ["upcoming", "Upcoming"], ["calendar", "Calendar"], ["important", "Important"], ["next", "Next Actions"], ["waiting", "Waiting For"], ["someday", "Someday / Maybe"], ["reference", "Reference"], ["review", "Weekly Review"], ["daily", "Daily Review"], ["contexts", "Contexts & Tags"], ["people", "People"], ["board", "Board"], ["history", "History"], ["progress", "Progress"], ["trash", "Trash"]];
  const fakeEl = () => document.createElement("button");
  const callAct = (name, v) => { const el = fakeEl(); if (v) el.dataset.v = v; if (ACT[name]) ACT[name](el, new MouseEvent("click"), { v }); };
  function palAll() {
    const items = []; const add = (group, label, run, hint) => items.push({ group, label, run, hint: hint || "" });
    const t = S.openId && S.tasks[S.openId];
    if (t && !$("#drawer").hidden) {
      const nm = `“${t.title.slice(0, 30)}”`;
      Object.entries(STATUS).forEach(([k, l]) => { if (k !== t.status) add("Contextual", `Set status: ${l}`, () => k === "done" ? completeTask(t.id) : updateTask(t.id, { status: k }), nm); });
      (projectStates(t.projectId) || []).forEach(s => { if (s.id !== t.state) add("Contextual", `Set state: ${s.name}`, () => setTaskState(t.id, s.id), nm); });
      prioChoices().forEach(([v, l]) => { if (v !== (t.priority || 0)) add("Contextual", `Set priority: ${l}`, () => updateTask(t.id, { priority: v }), nm); });
      add("Contextual", VS(t, "focused") ? "Remove from Today's Focus" : "Add to Today's Focus", () => toggleFocus(t.id), nm);
      add("Contextual", I7s("Copy task ID"), () => { const p = S.projects[t.projectId]; const id = p && p.identifier && t.num ? `${p.identifier}-${t.num}` : t.id; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(id)).then(() => toast(I7("t.Copied", "Copied {s}", { s: id })), () => toast(I7("t.TaskID", "Task ID: {id}", { id: id }))); }, nm);
      activeProjects().filter(p => p.id !== t.projectId).forEach(p => add("Contextual", `Move to project: ${p.name}`, () => updateTask(t.id, { projectId: p.id }), nm));
    }
    const seen = new Set();
    const nav = (route, label, hint) => { if (seen.has(route)) return; seen.add(route); add("Navigate", label, () => go(route), hint); };
    BASE_ROUTES.forEach(([r, l]) => nav(r, l));
    NAV_EXTRA.forEach(x => nav(x.route, x.label));
    activeProjects().forEach(p => nav("project-" + p.id, p.name, "Project"));
    (S.settings.filters || []).forEach(f => nav("filter-" + f.id, f.name, I7s("Filter")));
    cycles().filter(c => !c.archivedAt).forEach(c => nav("cycle-" + c.id, c.name, I7s("Cycle · ") + P.cycleStatusLabel(c, today())));
    modules().filter(m => !m.archivedAt).forEach(m => nav("module-" + m.id, m.name, "Module"));
    add("Create", I7s("New task"), () => { const m = routeMeta(S.route); if (!m || m.noQuickAdd || !$("#qa")) go("inbox"); setTimeout(() => { const q = $("#qa"); if (q) q.focus(); }, 30); }, I7s("Focus quick add"));
    add("Create", "New project", () => callAct("new-project"));
    add("Create", I7s("New cycle"), () => ACT["pl-cycle-new"](), "n c");
    add("Create", I7s("New module"), () => ACT["pl-mod-new"](), "n m");
    add("Create", "New filter", () => callAct("new-filter"));
    add("Create", I7s("New sticky"), () => { go("stickies"); ACT["pl-st-add"](); });
    (window.PAL_EXTRA || []).forEach(x => { try { add(x.group || "Help", typeof x.label === "function" ? x.label() : x.label, x.run, typeof x.hint === "function" ? x.hint() : x.hint); if (x.w10u) items[items.length - 1].setting = true; } catch (e) {} }); // extra commands (e.g. Quick tour, js/settings/quick-tour.js)
    return items;
  }
  P.palAll = palAll; // js/taskwarrior/shortcuts.js
  function palFilter(q) {
    if (typeof palScopedItems === "function") { const sc = palScopedItems(q); if (sc) return sc; } // scoped search (+project *label …), js/tasks/sp-vikunja-extras.js
    const groups = ["Contextual", "Commands", "Navigate", "Create", "Help", "Tasks"]; /* "Commands": plug-in commands (js/integrations/plugin-commands.js) */ const lim = q.trim() ? 8 : 6;
    let scored = palAll().map(it => Object.assign(it, { score: P.fuzzyScore(q, it.label + " " + it.hint) })).filter(it => it.score > 0);
    const wsHint = t => { const n = typeof wsTaskHint === "function" ? wsTaskHint(t) : ""; return n ? " · " + n : ""; }; // js/projects/workspaces.js: "Search all workspaces"
    if (q.trim()) (typeof wsSearchTasks === "function" ? wsSearchTasks() : all()).filter(t => !isDoneStatus(t) || q.length > 2).forEach(t => { const s = P.fuzzyScore(q, t.title); if (s >= 300) scored.push({ group: "Tasks", label: t.title, hint: STATUS[t.status] + wsHint(t), score: s, run: () => openDrawer(t.id) }); });
    // Exact and prefix label matches rank first (audit round 8: "new project" + Enter ran a settings-search hit from the
    // Navigate group instead of the "New project" command). Their group moves to the top; inside a group they lead.
    const qn = q.trim().toLowerCase().replace(/\s+/g, " ");
    const tier = it => { if (!qn || it.group === "Tasks" || it.setting) return 0; /* settings-search hits (js/settings/settings-search.js) never jump ahead */ const l = String(it.label || "").trim().toLowerCase().replace(/\s+/g, " "); return l === qn ? 2 : l.startsWith(qn) ? 1 : 0; };
    scored.forEach(it => { it.tier = tier(it); });
    const best = g => Math.max(0, ...scored.filter(x => x.group === g).map(x => x.tier));
    const order = groups.map((g, i) => ({ g, i, t: best(g) })).sort((a, b) => b.t - a.t || a.i - b.i).map(x => x.g);
    const out = [];
    order.forEach(g => { out.push(...scored.filter(x => x.group === g).sort((a, b) => b.tier - a.tier || b.score - a.score).slice(0, g === "Contextual" && !q.trim() ? 8 : lim)); });
    return out;
  }
  function palRender(q) {
    const box = document.getElementById("pl-pal-list"); if (!box) return;
    PAL = palFilter(q); const u = ui(); u.palSel = Math.max(0, Math.min(PAL.length - 1, u.palSel || 0));
    let g = null, h = "";
    PAL.forEach((it, i) => { if (it.group !== g) { g = it.group; h += `<div class="pl-pal-g">${esc(I7s(g))}</div>`; } h += `<button class="pl-pal-item ${i === u.palSel ? "on" : ""}" role="option" aria-selected="${i === u.palSel}" data-act="pl-pal-run" data-v="${i}"><span>${esc(it.label)}</span>${it.hint ? `<span class="muted pl-small">${esc(it.hint)}</span>` : ""}</button>`; });
    box.innerHTML = h || `<p class="muted pad">${esc(I7s("No matches. Try another word."))}</p>`;
    const on = box.querySelector(".pl-pal-item.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  function palRun(i) { const it = PAL[i]; if (!it) return; closeModal(); try { it.run(); } catch (e) { console.error(e); toast("That command didn't work. Try again."); } }
  function openPalette() {
    ui().palSel = 0;
    openModal(`<div class="pl-pal"><input id="pl-pal-q" class="ctl" placeholder="${esc(I7s("Type a command, a page or a task…"))}" aria-label="Command palette" autocomplete="off" role="combobox" aria-controls="pl-pal-list" aria-expanded="true"><div id="pl-pal-list" class="pl-pal-list" role="listbox"></div><p class="muted pl-small pl-pal-foot">${esc(I7s("↑ ↓ to move · Enter to run · Esc to close"))}</p>${typeof wsPalToggleHTML === "function" ? wsPalToggleHTML() : ""}</div>`);
    const md = $("#modalWrap .modal"); if (md) md.classList.add("pl-pal-modal");
    palRender("");
  }
  window.openPalette = openPalette;
  ACT["pl-pal-run"] = (el, e, c) => palRun(Number(c.v));
  document.addEventListener("keydown", e => {
    if (e.target.id !== "pl-pal-q") return;
    const u = ui();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); u.palSel = Math.max(0, Math.min(PAL.length - 1, (u.palSel || 0) + (e.key === "ArrowDown" ? 1 : -1))); palRender(e.target.value); }
    else if (e.key === "Enter") { e.preventDefault(); palRun(u.palSel || 0); }
  });
  /* two-key sequences: n c, n m, g c, g m, g a (capture phase so main.js never sees the second key) */
  let plSeq = "", plSeqT = null;
  window.addEventListener("keydown", e => {
    const tag = (e.target && e.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable) || e.metaKey || e.ctrlKey || e.altKey || !$("#modalWrap").hidden || e.key.length !== 1) return;
    const k = e.key; const combo = plSeq + k;
    const map = { nc: () => ACT["pl-cycle-new"](), nm: () => ACT["pl-mod-new"](), gc: () => go("cycles"), gm: () => go("modules"), ga: () => go("analytics") };
    clearTimeout(plSeqT);
    if (plSeq && map[combo]) { e.preventDefault(); e.stopImmediatePropagation(); plSeq = ""; map[combo](); return; }
    plSeq = k === "n" || k === "g" ? k : ""; plSeqT = setTimeout(() => { plSeq = ""; }, 800);
  }, true);

  /* helpers js/plane/plane-pages.js shares with this part */
  P._h = { ui, cycles, modules, stickies, cycleById, moduleById, sd, range, projName, scopeName, projectStates, planeStateOf, planeGroupOf,
    setTaskState, enableStates, progressInfo, cycleTasks, snapshotOf, freezeSnapshots, sweepCycles };

  /* ---------- styles ---------- */
  addStyle(`
  .pl-dot{display:inline-block;width:9px;height:9px;border-radius:50%;flex:none;vertical-align:middle}
  .pl-chip{display:inline-flex;align-items:center;gap:4px}
  .pl-chip .pl-dot{width:8px;height:8px}
  .pl-small{font-size:12px}
  .pl-wrap{flex-wrap:wrap}
  .pl-err{color:var(--p1);font-size:13px;margin:0;min-height:1em}
  .pl-2col{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
  .pl-dr{display:flex;flex-direction:column;gap:6px}
  .pl-dr .section-t{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .pl-link{text-transform:none;letter-spacing:0}
  .pl-fields{display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px 10px;align-items:center}
  .pl-fields > label{font-size:13px;color:var(--muted)}
  .pl-fields .ctl{min-width:0;max-width:100%}
  .pl-intake{border-top:1px dashed var(--line);padding-top:8px}
  .pl-intake .ctl.sm{width:auto;min-width:0;max-width:100%}
  .pl-x{display:inline-flex;margin-left:2px;color:var(--muted)}
  .pl-x:hover{color:var(--p1)}
  @media (max-width:520px){.pl-fields{grid-template-columns:minmax(0,1fr)}.pl-fields > label{margin-bottom:-4px}.pl-hide-sm{display:none}}
  .pl-ps section{padding:12px 0;border-top:1px solid var(--line)}
  .pl-ps section:first-child{border-top:0;padding-top:0}
  .pl-ps h3{font-family:var(--f-display);font-size:17px;margin:0 0 8px}
  .pl-sg{margin-top:12px}
  .pl-sg-h{display:flex;align-items:center;gap:6px;font-weight:600;font-size:13px;margin-bottom:4px}
  .pl-st-row{display:flex;align-items:center;gap:6px;padding:3px 0;flex-wrap:wrap}
  .pl-st-row .pl-st-name{flex:1 1 90px;min-width:0;width:auto}
  .pl-st-acts{display:inline-flex;align-items:center;gap:2px;flex:none;margin-left:auto}
  .pl-ps .switch .sub,.pl-roll .sub{display:block}
  #pl-snooze-date{width:150px}
  .pl-color{width:28px;height:28px;padding:0;border:1px solid var(--line);border-radius:6px;background:var(--surface);flex:none}
  .pl-st-add .ctl{width:100%;margin-top:2px}
  .pl-auto{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:6px 0;font-size:14px}
  .pl-est .seg{align-self:flex-start}
  .pl-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
  .pl-card{display:flex;flex-direction:column;gap:6px;cursor:pointer;min-width:0}
  .pl-card:hover{border-color:var(--accent)}
  .pl-card-h{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
  .pl-card-h b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
  .pl-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:0}
  .pl-st-current{background:var(--accent-soft);color:var(--accent)}
  .pl-st-completed{color:var(--ok)}
  .pl-bar{display:flex;height:8px;border-radius:4px;background:var(--surface-2);overflow:hidden;width:100%;margin:4px 0}
  .pl-bar i{display:block;height:100%}
  .pl-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--muted);margin-top:6px}
  .pl-legend span{display:inline-flex;align-items:center;gap:5px}
  .pl-legend b{color:var(--fg);font-weight:500}
  .pl-line{display:inline-block;width:18px;height:0;border-top:2.5px solid var(--accent)}
  .pl-line-ideal{border-top:2px dashed var(--muted)}
  .pl-sec{margin:12px 0;display:flex;flex-direction:column;gap:4px}
  .pl-toolbar{margin:4px 0 8px}
  .pl-desc{white-space:pre-wrap;color:var(--muted);margin:4px 0 8px;overflow-wrap:anywhere}
  .pl-roll{margin:4px 0 12px}
  .pl-tagrow{display:grid;grid-template-columns:minmax(0,120px) minmax(0,1fr) auto;gap:10px;align-items:center}
  .pl-tagrow .m-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
  .pl-chart-scroll{overflow-x:auto;max-width:100%}
  .pl-chart{display:block;width:100%;min-width:480px;height:auto}
  .pl-chart .pl-grid{stroke:var(--line);stroke-width:1}
  .pl-chart .pl-axis{stroke:var(--muted);stroke-width:1}
  .pl-chart .pl-ax{fill:var(--muted);font-size:11px;font-family:var(--f-body)}
  .pl-chart .pl-ax-t{font-size:12px;fill:var(--fg)}
  .pl-chart .pl-ideal{fill:none;stroke:var(--muted);stroke-width:2;stroke-dasharray:5 4}
  .pl-chart .pl-actual{fill:none;stroke:var(--accent);stroke-width:2.5;stroke-linejoin:round}
  .pl-chart .pl-pt{fill:var(--surface);stroke:var(--accent);stroke-width:2}
  .pl-bars .pl-bar-r{fill:var(--accent)}
  .pl-bars .pl-barg:hover .pl-bar-r{fill:var(--fg)}
  .pl-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin-bottom:8px}
  .pl-tile{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:2px 6px;padding:10px 12px}
  .pl-tile b{grid-column:1 / -1;font-size:24px;font-weight:500}
  .pl-builder{flex-wrap:wrap}
  .pl-mrow{align-items:center}
  .pl-mbar{flex:0 0 120px}
  @media (max-width:520px){.pl-mbar{display:none}}
  .pl-mchip{gap:5px}
  .pl-stickies{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
  .pl-sticky{display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:12px;border:1px solid color-mix(in srgb,var(--sc) 55%,var(--line));background:color-mix(in srgb,var(--sc) 24%,var(--surface));min-width:0}
  .pl-sticky input,.pl-sticky textarea{border:0;background:transparent;outline:0;width:100%;resize:vertical;color:var(--fg)}
  .pl-sticky input:focus-visible,.pl-sticky textarea:focus-visible{outline:2px solid var(--accent);border-radius:6px}
  .pl-st-title{font-family:var(--f-display);font-weight:700;font-size:16px}
  .pl-st-body{min-height:70px;line-height:1.45}
  .pl-st-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
  .pl-swatches{display:flex;gap:4px}
  .pl-sw{width:16px;height:16px;border-radius:50%;border:1px solid var(--line)}
  .pl-sw.on{outline:2px solid var(--fg);outline-offset:1px}
  .pl-pal-modal{padding:12px}
  .pl-pal .ctl{width:100%;font-size:16px;padding:10px 12px}
  .pl-pal-list{max-height:min(60vh,420px);overflow-y:auto;margin-top:8px;display:flex;flex-direction:column}
  .pl-pal-g{font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:600;padding:8px 10px 4px}
  .pl-pal-item{display:flex;justify-content:space-between;align-items:center;gap:10px;text-align:left;padding:8px 10px;border-radius:8px;min-width:0}
  .pl-pal-item span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
  .pl-pal-item span:last-child{flex:none}
  .pl-pal-item.on,.pl-pal-item:hover{background:var(--accent-soft)}
  .pl-pal-foot{margin:8px 2px 0}
  `);
})();
