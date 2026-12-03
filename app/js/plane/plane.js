/* Trellis × Plane-style planning: workflow states, estimates, cycles, modules, stale automations,
   analytics, command palette, stickies, extra relations, copy to project, intake actions.
   Clean-room implementation from Plane's user-facing behaviour (Plane is AGPL-3.0; no code copied).
   Part 1 (`Plane`) is pure and testable in Node; part 2 wires the UI when loaded in the app.
 * Loads at start-up (index.html). ACT: pl-ax, pl-pal-run. Registers: ROUTES ×5, AFTER ×2, NAV_EXTRA ×4, DRAWER_SECTIONS,
 * ROW_META ×4, COMPLETE_HOOKS, SWEEP_HOOKS ×3, BODY ×7, Hooks: task:save, Layers: body:inbox. Tests: test/ui-plane.smoke.js,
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
  const plural = (n, w) => (typeof I7p === "function" ? I7p(n, w) : `${n} ${w}${n === 1 ? "" : "s"}`);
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
  Object.assign(P, { setTaskState, cancelKeep, enableStates, projectStates, psRefresh: () => psRefresh() }); // views.js and work-items.js (state columns, board drags, bulk edit)

  /* ---------- 5. project settings (States, Estimates, Automations) ---------- */
  function statesHTML(p) {
    const st = projectStates(p.id);
    let h = `<label class="switch"><input type="checkbox" data-act-change="pl-ps-states" data-pid="${p.id}" ${st ? "checked" : ""}><span>${esc(I7s("Use workflow states"))}<span class="sub">${esc(I7s("Group work into Backlog, Unstarted, Started, Completed and Cancelled. Picking a state also sets the task's GTD status."))}</span></span></label>`;
    if (!st) return h;
    const cf = ui().confirm;
    P.GROUPS.forEach(g => {
      const list = P.sortStates(st).filter(s => s.group === g.key);
      h += `<div class="pl-sg"><div class="pl-sg-h"><i class="pl-dot" style="background:${g.color}"></i>${g.label}<span class="muted">${list.length}</span></div>`;
      list.forEach((s, i) => {
        h += `<div class="pl-st-row" data-pid="${p.id}"><input type="color" class="pl-color" value="${esc(s.color)}" data-act-change="pl-ps-st-color" data-pid="${p.id}" data-v="${s.id}" aria-label="Colour of ${esc(s.name)}">
          <input class="ctl sm pl-st-name" value="${esc(s.name)}" maxlength="40" data-act-change="pl-ps-st-name" data-pid="${p.id}" data-v="${s.id}" aria-label="${esc(I7s("State name"))}">
          <button class="chip btnchip ${s.isDefault ? "on" : ""}" data-act="pl-ps-st-default" data-pid="${p.id}" data-v="${s.id}" ${s.isDefault ? "aria-pressed=\"true\"" : ""} title="${esc(I7s("Default state for new tasks"))}">${s.isDefault ? "Default" : I7s("Make default")}</button>
          <span class="pl-st-acts">${list.length > 1 ? `<button class="icon-btn sm" data-act="pl-ps-st-move" data-pid="${p.id}" data-v="${s.id}" data-k="-1" ${i === 0 ? "disabled" : ""} aria-label="Move up">${ic("up")}</button>
          <button class="icon-btn sm" data-act="pl-ps-st-move" data-pid="${p.id}" data-v="${s.id}" data-k="1" ${i === list.length - 1 ? "disabled" : ""} aria-label="Move down">${ic("arrowd")}</button>` : ""}
          <button class="btn sm ${cf === "st:" + s.id ? "danger" : ""}" data-act="pl-ps-st-del" data-pid="${p.id}" data-v="${s.id}" aria-label="Delete state ${esc(s.name)}">${cf === "st:" + s.id ? "Confirm delete" : ic("trash")}</button></span></div>`;
      });
      h += `<form class="pl-st-add" data-form="pl-ps-st-add"><input type="hidden" name="pid" value="${p.id}"><input type="hidden" name="group" value="${g.key}"><input class="ctl sm" name="name" maxlength="40" placeholder="+ Add a state to ${g.label}" aria-label="New ${g.label} state"></form></div>`;
    });
    return h;
  }
  function estimatesHTML(p) {
    const est = p.estimate; const d = ui().estDraft[p.id];
    let h = est ? `<p>${esc(I7s("Using"))} <b>${P.EST_TYPES[est.type]}</b>: ${est.values.map(v => `<span class="chip">${esc(P.estLabel(est, v))}</span>`).join(" ")}</p>` : `<p class="muted">${esc(I7s("No estimates for this project yet."))}</p>`;
    if (!d) return h + `<div class="hstack"><button class="btn sm" data-act="pl-ps-est-edit" data-pid="${p.id}">${est ? I7s("Change estimates") : I7s("Set up estimates")}</button>${est ? `<button class="btn sm" data-act="pl-ps-est-off" data-pid="${p.id}">${esc(I7s("Remove estimates"))}</button>` : ""}</div>`;
    h += `<form class="stack pl-est" data-form="pl-ps-est"><input type="hidden" name="pid" value="${p.id}">
      <div class="seg sm">${Object.entries(P.EST_TYPES).map(([k, l]) => `<button type="button" class="${d.type === k ? "on" : ""}" data-act="pl-ps-est-type" data-pid="${p.id}" data-v="${k}">${l}</button>`).join("")}</div>
      <div class="hstack">${P.EST_TEMPLATES[d.type].map(tp => `<button type="button" class="chip btnchip" data-act="pl-ps-est-tpl" data-pid="${p.id}" data-v="${tp.key}">${tp.label}${tp.values.length ? ` <span class="muted">${tp.values.join(", ")}</span>` : ""}</button>`).join("")}</div>
      <label>${esc(I7s("Values, separated by commas"))}<input class="ctl" name="values" value="${esc(d.values)}" placeholder="${d.type === "categories" ? "S, M, L" : "1, 2, 3"}" aria-label="${esc(I7s("Estimate values"))}"></label>
      <p class="pl-err" role="alert">${esc(d.err || "")}</p>
      <div class="hstack"><button class="btn sm primary">${esc(I7s("Save estimates"))}</button><button type="button" class="btn sm" data-act="pl-ps-est-cancel" data-pid="${p.id}">Cancel</button></div></form>`;
    return h;
  }
  function automationHTML(p) {
    const a = p.automation || {};
    const sel = (k, label) => `<label class="pl-auto">${label}<select class="ctl sm" data-act-change="pl-ps-auto" data-pid="${p.id}" data-k="${k}">${P.MONTH_CHOICES.map(n => `<option value="${n}" ${(a[k] || 0) === n ? "selected" : ""}>${n ? plural(n, "month") : "Never"}</option>`).join("")}</select></label>`;
    return `${sel("archiveMonths", I7s("Archive done tasks not updated for"))}${sel("closeMonths", I7s("Close open tasks not updated for"))}<p class="muted pl-small">${esc(I7s("Closing cancels the task. Tasks in a current cycle, or in a module whose target date is still ahead, are left alone. Changes are logged as made by automation."))}</p>`;
  }
  /** Project settings → Labels (Plane 104; wave G): the project's own labels (project.labels, tag names; colours stay the
   * workspace's tagColors), each with its colour and Remove, an add box, and "Add the labels its tasks use". The task's
   * label picker shows them when "Labels belong to a project" (projectLabels, on in the Plane look) is on. */
  function labelsHTML(p) {
    const own = projectLabelList(p); const used = [...new Set(projectTasks(p.id).flatMap(t => t.tags || []))].filter(x => !own.includes(x));
    const note = S.settings.projectLabels ? "" : `<p class="muted pl-small">${esc(LX("gco.pjLabelsOff", "Every label is shared by all projects now. Turn on “Labels belong to a project” in Settings → Choose how Trellis works to pick only these."))}</p>`;
    const rows = own.map(l => `<div class="pl-st-row pl-lb-row" data-pid="${p.id}"><input type="color" class="pl-color" value="${esc(/^#[0-9a-f]{6}$/i.test(tagColor(l)) ? tagColor(l) : "#888888")}" data-act-change="pl-ps-lb-color" data-pid="${p.id}" data-v="${esc(l)}" aria-label="${esc(LX("gco.lbColor", "Colour of {name}", { name: l }))}"><span class="pl-lb-name">#${esc(l)}</span><button class="btn sm" data-act="pl-ps-lb-del" data-pid="${p.id}" data-v="${esc(l)}" aria-label="${esc(LX("gco.lbDel", "Remove the label {name} from this project", { name: l }))}">${ic("trash")}</button></div>`).join("");
    return `${note}${rows || `<p class="muted">${esc(LX("gco.lbNone", "No labels for this project yet."))}</p>`}<form class="pl-st-add" data-form="pl-ps-lb-add"><input type="hidden" name="pid" value="${p.id}"><input class="ctl sm" name="name" maxlength="60" placeholder="${esc(LX("gco.lbAdd", "+ Add a label"))}" aria-label="${esc(LX("gco.lbNew", "New label"))}"></form>${used.length ? `<button class="btn sm" data-act="pl-ps-lb-used" data-pid="${p.id}">${esc(LX("gco.lbUsed", "Add the labels its tasks use ({count})", { count: used.length }))}</button>` : ""}`;
  }
  function psHTML(p) {
    return `<div class="pl-ps" data-pid="${p.id}"><section><h3>${esc(I7s("States"))}</h3>${statesHTML(p)}</section><section><h3>${esc(I7s("Estimates"))}</h3>${estimatesHTML(p)}</section><section class="pl-ps-labels"><h3>${esc(LX("gco.labels", "Labels"))}</h3>${labelsHTML(p)}</section><section><h3>${esc(I7s("Automations"))}</h3>${automationHTML(p)}</section>${(P.psSections || []).map(f => f(p)).join("")}</div>`; // types.js, home-analytics.js
  }
  function planeProjectSettings(pid) {
    const p = S.projects[pid]; if (!p) return;
    openModal(`<div class="pl-ps-modal" data-pid="${pid}"></div>`);
    psRefresh();
  }
  window.planeProjectSettings = planeProjectSettings;
  function psRefresh() {
    const box = document.querySelector("#modalWrap .pl-ps-modal"); if (!box) return;
    const p = S.projects[box.dataset.pid]; if (!p) return;
    box.innerHTML = `<h2>Project settings</h2><p class="sub">${esc(p.name)}</p>${psHTML(p)}<div class="row-btns"><button class="btn" data-act="pl-nav" data-v="project-settings-${p.id}">${esc(I7s("Open as page"))}</button><button class="btn primary" data-act="close-modal">Done</button></div>`;
  }
  const psProject = el => S.projects[(el.closest("[data-pid]") || el).dataset.pid];
  const psSave = p => { saveProject(p); psRefresh(); };
  ROUTES.push(r => {
    if (!r.startsWith("project-settings-")) return null;
    const p = S.projects[r.slice(17)]; if (!p || p.deletedAt) return null;
    return { kind: "pl-psettings", pid: p.id, title: "Project settings", sub: p.name, noQuickAdd: true, headKey: p.name, actions: `<button class="btn" data-act="nav" data-route="project-${p.id}">${ic("folder")}${esc(I7s("Back to project"))}</button>` };
  });
  BODY["pl-psettings"] = m => { const p = S.projects[m.pid]; return p ? `<div class="card">${psHTML(p)}</div>` : ""; };
  AFTER.push(m => {
    if (!m || m.kind !== "project" || !S.route.startsWith("project-")) return;
    const box = document.querySelector("#view .pj-actions") || document.querySelector("#view .vh-actions");
    if (box && !box.querySelector('[data-act="pl-ps"]')) box.insertAdjacentHTML("afterbegin", `<button class="btn" data-act="pl-ps" data-v="${esc(m.pid)}" title="${esc(I7s("States, estimates and automations"))}">${ic("cog")}<span class="pl-hide-sm">Project settings</span></button>`);
  });
  Object.assign(ACT, {
    "pl-ps": (el, e, c) => planeProjectSettings(c.v),
    "pl-nav": (el, e, c) => { closeModal(); go(c.v); },
    "pl-ps-states": el => { const p = psProject(el); if (!p) return; if (el.checked) enableStates(p); else { p.states = null; saveProject(p); } psRefresh(); },
    "pl-ps-st-name": (el, e, c) => { const p = psProject(el); const s = (p.states || []).find(x => x.id === c.v); const v = el.value.trim(); if (!s) return; if (!v) { toast("A state needs a name."); psRefresh(); return; } s.name = v.slice(0, 40); psSave(p); },
    "pl-ps-st-color": (el, e, c) => { const p = psProject(el); const s = (p.states || []).find(x => x.id === c.v); if (s) { s.color = el.value; psSave(p); } },
    "pl-ps-st-default": (el, e, c) => { const p = psProject(el); (p.states || []).forEach(s => { s.isDefault = s.id === c.v; }); psSave(p); },
    "pl-ps-st-move": (el, e, c) => {
      const p = psProject(el); const s = p.states.find(x => x.id === c.v); if (!s) return;
      const list = P.sortStates(p.states).filter(x => x.group === s.group); const i = list.indexOf(s); const j = i + Number(el.dataset.k);
      if (j < 0 || j >= list.length) return; const o = list[j]; const tmp = s.seq; s.seq = o.seq; o.seq = tmp; if (s.seq === o.seq) s.seq += Number(el.dataset.k); psSave(p);
    },
    "pl-ps-st-del": (el, e, c) => {
      const p = psProject(el); const s = (p.states || []).find(x => x.id === c.v); if (!s) return;
      if (s.isDefault) { toast("Pick another default state before deleting this one."); return; }
      if (ui().confirm !== "st:" + s.id) { ui().confirm = "st:" + s.id; psRefresh(); renderBody(); return; }
      ui().confirm = null; const def = P.defaultState(p.states);
      p.states = p.states.filter(x => x.id !== s.id); saveProject(p);
      const moved = projectTasks(p.id).filter(t => t.state === s.id);
      moved.forEach(t => { t.state = null; logActivity(t, "state", s.name, def.name); setTaskState(t.id, def.id, true); });
      toast(`Deleted “${s.name}”.${moved.length ? ` Moved ${plural(moved.length, "task")} to ${def.name}.` : ""}`); psRefresh();
    },
    "form:pl-ps-st-add": f => {
      const p = S.projects[f.pid.value]; const name = f.name.value.trim(); if (!p || !name) return;
      if ((p.states || []).some(s => s.name.toLowerCase() === name.toLowerCase())) { toast("A state with that name already exists."); return; }
      const g = f.group.value; const max = Math.max(0, ...p.states.filter(s => s.group === g).map(s => s.seq || 0));
      p.states.push({ id: newId(), name: name.slice(0, 40), group: g, color: P.groupInfo(g).color, seq: max + 1000, isDefault: false }); psSave(p);
    },
    "pl-ps-est-edit": el => { const p = psProject(el); const est = p.estimate; ui().estDraft[p.id] = est ? { type: est.type, values: est.values.join(", ") } : { type: "points", values: P.EST_TEMPLATES.points[0].values.join(", ") }; psRefresh(); renderBody(); },
    "pl-ps-est-cancel": el => { delete ui().estDraft[psProject(el).id]; psRefresh(); renderBody(); },
    "pl-ps-lb-color": (el, e, c) => { S.settings.tagColors = Object.assign({}, S.settings.tagColors || {}, { [c.v]: el.value }); saveSettings(); psRefresh(); },
    "pl-ps-lb-del": (el, e, c) => { const p = psProject(el); if (!p) return; p.labels = projectLabelList(p).filter(x => x !== c.v); psSave(p); },
    "pl-ps-lb-used": el => { const p = psProject(el); if (!p) return; p.labels = [...new Set(projectLabelList(p).concat(projectTasks(p.id).flatMap(t => t.tags || [])))]; psSave(p); },
    "form:pl-ps-lb-add": f => { const p = S.projects[f.pid.value]; const v = f.name.value.trim(); if (!p || !v) return; addProjectLabel(p, ensureTag(v.replace(/\s+/g, "-"))); psSave(p); },
    "pl-ps-est-off": el => { const p = psProject(el); p.estimate = null; psSave(p); },
    "pl-ps-est-type": (el, e, c) => { const p = psProject(el); ui().estDraft[p.id] = { type: c.v, values: P.EST_TEMPLATES[c.v][0].values.join(", ") }; psRefresh(); renderBody(); },
    "pl-ps-est-tpl": (el, e, c) => { const p = psProject(el); const d = ui().estDraft[p.id]; const tp = P.EST_TEMPLATES[d.type].find(x => x.key === c.v); d.values = tp.values.join(", "); d.err = ""; psRefresh(); renderBody(); if (!tp.values.length) setTimeout(() => { const i = document.querySelector('.pl-est input[name="values"]'); if (i) i.focus(); }, 0); },
    "form:pl-ps-est": f => {
      const p = S.projects[f.pid.value]; const d = ui().estDraft[p.id]; d.values = f.values.value;
      const vals = d.values.split(",").map(x => x.trim()); if (vals.length > 1 && vals[vals.length - 1] === "") vals.pop();
      const errs = P.validateEstimate(d.type, vals);
      if (errs.length) { d.err = errs[0]; psRefresh(); renderBody(); return; }
      p.estimate = { type: d.type, values: P.normEstimate(d.type, vals) }; delete ui().estDraft[p.id]; saveProject(p);
      projectTasks(p.id).filter(t => t.points != null && !p.estimate.values.some(v => String(v) === String(t.points))).forEach(t => updateTask(t.id, { points: null }));
      toast("Estimates saved"); psRefresh();
    },
    "pl-ps-auto": el => { const p = psProject(el); p.automation = Object.assign({ archiveMonths: 0, closeMonths: 0 }, p.automation, { [el.dataset.k]: Number(el.value) }); psSave(p); },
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
  function progressBar(tasks) {
    const pr = progressInfo(tasks); const n = tasks.length;
    if (!n) return `<div class="pl-bar" aria-label="No tasks"></div>`;
    const useStates = tasks.some(t => planeStateOf(t));
    const segs = useStates ? P.GROUPS.filter(g => g.key !== "backlog").map(g => ({ label: g.label, n: pr.byGroup[g.key], color: g.color })).concat([{ label: "Backlog", n: pr.byGroup.backlog, color: P.groupInfo("backlog").color }])
      : [{ label: "Done", n: pr.done, color: "var(--ok)" }];
    return `<div class="pl-bar" role="img" aria-label="${pr.done} of ${pr.total} done">${segs.filter(s => s.n).map(s => `<i style="width:${(s.n / n * 100).toFixed(1)}%;background:${s.color}" title="${s.label}: ${s.n}"></i>`).join("")}</div>`;
  }
  function progressText(tasks) {
    const pr = progressInfo(tasks);
    return `${pr.done} of ${pr.total} done${pr.points ? ` · ${fmtNum(pr.pointsDone)} of ${fmtNum(pr.points)} points done` : ""}`;
  }
  const fmtNum = n => Number.isInteger(n) ? String(n) : n.toFixed(1);
  function groupLegend(tasks) {
    const pr = progressInfo(tasks);
    return `<div class="pl-legend">${P.GROUPS.map(g => `<span><i class="pl-dot" style="background:${g.color}"></i>${g.label} <b class="mono">${pr.byGroup[g.key]}</b></span>`).join("")}</div>`;
  }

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
  function cycleCard(c) {
    const ts = cycleTasks(c); const T = today(); const s = P.cycleStatus(c, T);
    return `<div class="card pl-card" data-act="nav" data-route="cycle-${c.id}" role="link" tabindex="0"><div class="pl-card-h"><b>${esc(c.name)}</b><span class="chip pl-st-${s}">${esc(P.cycleStatusLabel(c, T))}</span>${(P.statusBadge || (() => ""))(c)}</div>
      <div class="pl-small muted">${esc(range(c.start, c.end))} · ${esc(scopeName(c))}${c.archivedAt ? " · archived" : ""}</div>${progressBar(ts)}<div class="pl-small">${esc(progressText(ts))}</div></div>`;
  }
  BODY["pl-cycles"] = () => {
    const T = today(); const featOn = c => !c.projectId || !P.featureOn || P.featureOn(c.projectId, "cycles"); // Cycles switched off in a project: its cycles are hidden here too
    const live = cycles().filter(c => !c.archivedAt && featOn(c)); const arch = cycles().filter(c => c.archivedAt && featOn(c));
    let h = `<label class="switch pl-roll"><input type="checkbox" data-act-change="pl-rollover" ${S.settings.cycleAutoRollover ? "checked" : ""}><span>${esc(I7s("Move unfinished tasks to the next cycle automatically"))}<span class="sub">${esc(I7s("When a cycle ends, its open tasks go to the next upcoming cycle in the same scope."))}</span></span></label>`;
    if (!cycles().length) return h + emptyHTML("cycle", "No cycles yet", "Create a cycle to time-box a week or two of work, then add tasks to it from their details panel or the cycle page.");
    [["current", "Current"], ["upcoming", "Upcoming"], ["draft", I7s("Drafts")], ["completed", "Completed"]].forEach(([k, l]) => {
      const list = live.filter(c => P.cycleStatus(c, T) === k).sort((a, b) => (a.start || "").localeCompare(b.start || "") * (k === "completed" ? -1 : 1));
      if (list.length) h += `<div class="group"><div class="group-h">${l}<span class="n">${list.length}</span></div><div class="pl-cards">${list.map(cycleCard).join("")}</div></div>`;
    });
    if (arch.length) { const open = S.ui.expanded["pl-carch"] === true; h += `<div class="group"><div class="group-h"><button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="pl-carch" data-default="closed" aria-label="${esc(I7s("Toggle archived cycles"))}">${ic("arrowr")}</button>Archived<span class="n">${arch.length}</span></div>${open ? `<div class="pl-cards">${arch.map(cycleCard).join("")}</div>` : ""}</div>`; }
    return h;
  };
  function snapshotOf(c) {
    const ts = cycleTasks(c); const pr = progressInfo(ts);
    return { at: Date.now(), total: ts.length, done: pr.done, cancelled: pr.cancelled, open: ts.filter(t => !isDoneStatus(t)).length, points: pr.points, pointsDone: pr.pointsDone, byGroup: pr.byGroup };
  }
  function freezeSnapshots() {
    const T = today(); let changed = false;
    cycles().forEach(c => { if (P.cycleStatus(c, T) === "completed" && !c.snapshot) { c.snapshot = snapshotOf(c); changed = true; } });
    if (changed) saveSettings();
  }
  function burndownSVG(b, unit) {
    const W = 640, H = 240, L = 44, R = 14, Tp = 14, B = 36; const n = b.days.length; const ticks = P.axisTicks(b.scope); const max = ticks[ticks.length - 1];
    const x = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); const y = v => Tp + (1 - v / max) * (H - Tp - B);
    const xl = [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
    const pts = arr => arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    return `<div class="pl-chart-scroll"><svg class="pl-chart" viewBox="0 0 ${W} ${H}" style="max-width:${W + 80}px" role="img" aria-label="Burndown chart: remaining ${unit} per day">
      ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="pl-grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="pl-ax">${fmtNum(v)}</text>`).join("")}
      ${xl.map(i => `<text x="${x(i)}" y="${H - B + 16}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}" class="pl-ax">${esc(sd(b.days[i]))}</text>`).join("")}
      <text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" class="pl-ax">Day</text>
      <text x="12" y="${(Tp + H - B) / 2}" text-anchor="middle" class="pl-ax" transform="rotate(-90 12 ${(Tp + H - B) / 2})">Remaining ${unit}</text>
      <polyline points="${pts(b.ideal)}" class="pl-ideal"/>
      ${b.actual.length ? `<polyline points="${pts(b.actual)}" class="pl-actual"/>${b.actual.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" class="pl-pt"><title>${esc(sd(b.days[i]))}: ${fmtNum(v)} ${unit} remaining (ideal ${fmtNum(b.ideal[i])})</title></circle>`).join("")}` : ""}
    </svg></div><div class="pl-legend"><span><i class="pl-line pl-line-ideal"></i>${esc(I7s("Ideal"))}</span><span><i class="pl-line"></i>${esc(I7s("Actual remaining"))}</span></div>`;
  }
  BODY["pl-cycle"] = m => {
    const c = cycleById(m.cid); if (!c) return "";
    const T = today(); const s = P.cycleStatus(c, T); const ts = cycleTasks(c); const u = ui();
    const open = ts.filter(t => !isDoneStatus(t)).sort(byDefault), done = ts.filter(isDoneStatus);
    if (s === "completed" && !c.snapshot) setTimeout(freezeSnapshots, 0);
    let h = `<div class="hstack pl-wrap pl-toolbar">${s === "completed" && !c.archivedAt ? `<button class="btn sm" data-act="pl-cycle-archive" data-v="${c.id}">${ic("archive")}Archive</button>` : ""}${c.archivedAt ? `<button class="btn sm" data-act="pl-cycle-unarchive" data-v="${c.id}">${esc(I7s("Restore from archive"))}</button>` : ""}<button class="btn sm ${u.confirm === "cdel:" + c.id ? "danger" : ""}" data-act="pl-cycle-del" data-v="${c.id}">${ic("trash")}${u.confirm === "cdel:" + c.id ? "Confirm delete" : "Delete"}</button></div>`;
    if (c.description) h += `<p class="pl-desc">${esc(c.description)}</p>`;
    h += `<div class="card pl-sec"><div class="section-t">Progress</div>${progressBar(ts)}<div>${esc(progressText(ts))}</div>${groupLegend(ts)}`;
    if (c.snapshot) h += `<p class="pl-small muted">Frozen when the cycle ended: ${c.snapshot.done} of ${c.snapshot.total - (c.snapshot.cancelled || 0)} done${c.snapshot.points ? `, ${fmtNum(c.snapshot.pointsDone)} of ${fmtNum(c.snapshot.points)} points` : ""}.</p>`;
    if (s === "completed" && open.length) {
      const targets = cycles().filter(o => o.id !== c.id && !o.archivedAt && ["upcoming", "current"].includes(P.cycleStatus(o, T)));
      h += u.transfer === c.id ? `<div class="hstack pl-wrap">${targets.length ? `<select class="ctl sm" id="pl-transfer-to" aria-label="${esc(I7s("Move to cycle"))}">${targets.map(o => `<option value="${o.id}">${esc(o.name)} · ${esc(P.cycleStatusLabel(o, T))}</option>`).join("")}</select><button class="btn sm primary" data-act="pl-transfer-go" data-v="${c.id}">Move ${plural(open.length, "task")}</button>` : `<span class="muted">${esc(I7s("Create an upcoming cycle first, then transfer the tasks."))}</span>`}<button class="btn sm" data-act="pl-transfer" data-v="">Cancel</button></div>`
        : `<button class="btn sm" data-act="pl-transfer" data-v="${c.id}">${ic("next")}Transfer ${plural(open.length, "incomplete task")}</button>`;
    }
    h += `</div>`;
    const hasPts = ts.some(t => P.pointsOf(t));
    const mode = hasPts && u.burn === "points" ? "points" : "count";
    const b = P.burndown(ts, c, mode, T);
    h += `<div class="card pl-sec"><div class="pl-card-h"><div class="section-t">${esc(I7s("Burndown"))}</div>${hasPts ? `<span class="seg sm"><button class="${mode === "count" ? "on" : ""}" data-act="pl-burn" data-v="count">Tasks</button><button class="${mode === "points" ? "on" : ""}" data-act="pl-burn" data-v="points">${esc(I7s("Points"))}</button></span>` : ""}</div>${b ? (b.scope ? burndownSVG(b, mode === "points" ? "points" : "tasks") : `<p class="muted">${esc(I7s("Add tasks to this cycle to see its burndown."))}</p>`) : `<p class="muted">${esc(I7s("Set start and end dates to see a burndown."))}</p>`}</div>`;
    const tags = {}; ts.forEach(t => (t.tags || []).forEach(g => { const e = tags[g] = tags[g] || { n: 0, d: 0 }; e.n++; if (planeGroupOf(t) === "completed") e.d++; }));
    const tk = Object.keys(tags).sort((a, b2) => tags[b2].n - tags[a].n);
    if (tk.length) h += `<div class="card pl-sec"><div class="section-t">By tag</div>${tk.map(g => `<div class="pl-tagrow"><span class="m-label" style="color:${esc(tagColor(g))}">#${esc(g)}</span><div class="pl-bar"><i style="width:${(tags[g].d / tags[g].n * 100).toFixed(1)}%;background:var(--ok)"></i></div><span class="mono pl-small">${tags[g].d}/${tags[g].n}</span></div>`).join("")}</div>`;
    h += (P.updatesHTML || (() => ""))("cycle", c); // js/plane/required-and-updates.js: status updates (on track, at risk, off track) with a feed
    if (P.pageViews) return h + P.pageViews("cycle", c, ts); // views.js: every layout and filter, analytics by assignee, label and state
    h += groupHTML("Tasks", open, { always: true, emptyText: "No open tasks in this cycle. Add one above, or pick this cycle in a task's details." }) + doneToggle("pl-cycle-" + c.id, done);
    const hi = open.filter(t => (t.priority || 0) >= 3);
    h += groupHTML("High priority", hi, { key: "pl-chi-" + c.id });
    return h;
  };
  function cycleModal(c) {
    const T = today();
    openModal(`<h2>${c ? I7s("Edit cycle") : I7s("New cycle")}</h2><p class="sub">${esc(I7s("Leave both dates empty to save it as a draft."))}</p><form data-form="pl-cycle" class="stack"><input type="hidden" name="id" value="${c ? c.id : ""}">
      <label>Name<input class="ctl" name="name" maxlength="120" value="${esc(c ? c.name : "")}" placeholder="${esc(I7s("e.g. Sprint 12"))}" required></label>
      <label>Description<textarea class="ctl" name="description" rows="2">${esc(c ? c.description || "" : "")}</textarea></label>
      <div class="pl-2col"><label>Start date<input type="date" class="ctl" name="start" value="${c ? c.start || "" : T}"></label><label>End date<input type="date" class="ctl" name="end" value="${c ? c.end || "" : addDays(T, 13)}"></label></div>
      <label>Scope<select class="ctl" name="projectId"><option value="">All projects</option>${activeProjects().filter(p => !P.featureOn || P.featureOn(p.id, "cycles") || (c && c.projectId === p.id)).map(p => `<option value="${p.id}" ${c && c.projectId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
      <p class="pl-err" id="pl-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">${c ? I7s("Save cycle") : I7s("Create cycle")}</button></div></form>`);
  }
  function freshDefaults(T) { // next free two-week slot in the global scope
    let start = T; const g = cycles().filter(c => !c.projectId && c.end && c.end >= T);
    g.forEach(c => { if (c.end >= start) start = addDays(c.end, 1); });
    return start;
  }
  Object.assign(ACT, {
    "pl-cycle-new": () => { cycleModal(null); const s = freshDefaults(today()); const f = document.querySelector('[data-form="pl-cycle"]'); if (f) { f.start.value = s; f.end.value = addDays(s, 13); } },
    "pl-cycle-edit": (el, e, c) => cycleModal(cycleById(c.v)),
    "form:pl-cycle": f => {
      const old = cycleById(f.id.value);
      const o = { id: f.id.value || newId(), name: f.name.value.trim(), description: f.description.value.trim(), start: f.start.value || null, end: f.end.value || null, projectId: f.projectId.value || null };
      const err = P.validateCycle(o, cycles());
      if (err) { const el = document.getElementById("pl-err"); if (el) el.textContent = err; return; }
      if (old) { Object.assign(old, o); if (P.cycleStatus(old, today()) !== "completed") old.snapshot = null; } else S.settings.cycles = cycles().concat([Object.assign(o, { archivedAt: null, snapshot: null, createdAt: Date.now() })]);
      saveSettings(); closeModal(); headKey = null;
      if (!old) { toast(I7("t.Createdcycle", "Created cycle “{name}”", { name: o.name })); go("cycle-" + o.id); } else render();
    },
    "pl-cycle-archive": (el, e, c) => { const cy = cycleById(c.v); if (!cy || P.cycleStatus(cy, today()) !== "completed") { toast("Only completed cycles can be archived."); return; } if (!cy.snapshot) cy.snapshot = snapshotOf(cy); cy.archivedAt = Date.now(); saveSettings(); toast(I7("t.Archived", "Archived “{name}”", { name: cy.name })); },
    "pl-cycle-unarchive": (el, e, c) => { const cy = cycleById(c.v); if (cy) { cy.archivedAt = null; saveSettings(); } },
    "pl-cycle-del": (el, e, c) => {
      const cy = cycleById(c.v); if (!cy) return;
      if (ui().confirm !== "cdel:" + cy.id) { ui().confirm = "cdel:" + cy.id; renderBody(); return; }
      ui().confirm = null; S.settings.cycles = cycles().filter(x => x.id !== cy.id);
      all().filter(t => t.cycleId === cy.id).forEach(t => { t.cycleId = null; saveTask(t); });
      saveSettings(); toast(I7("t.DeletedcycleItstaskswerekept", "Deleted cycle “{name}”. Its tasks were kept.", { name: cy.name })); go("cycles");
    },
    "pl-transfer": (el, e, c) => { ui().transfer = c.v || null; renderBody(); },
    "pl-transfer-go": (el, e, c) => {
      const to = cycleById((document.getElementById("pl-transfer-to") || {}).value); const from = cycleById(c.v); if (!to || !from) return;
      const ids = cycleTasks(from).filter(t => !isDoneStatus(t)).map(t => t.id);
      ids.forEach(id => updateTask(id, { cycleId: to.id })); ui().transfer = null;
      toast(`Moved ${plural(ids.length, "task")} to “${to.name}”`, () => ids.forEach(id => updateTask(id, { cycleId: from.id })));
    },
    "pl-burn": (el, e, c) => { ui().burn = c.v; renderBody(); },
    "pl-rollover": el => { S.settings.cycleAutoRollover = el.checked; saveSettings(); if (el.checked) sweepCycles(); },
  });
  function sweepCycles() {
    freezeSnapshots();
    if (!S.settings.cycleAutoRollover) return;
    P.rolloverPlan(cycles(), all().filter(t => !spaceRec(t)), today()).forEach(pl => {
      const to = cycleById(pl.to);
      pl.taskIds.forEach(id => updateTask(id, { cycleId: pl.to }, { by: "automation" }));
      if (pl.taskIds.length && S.ready) toast(`Moved ${plural(pl.taskIds.length, "unfinished task")} to “${to.name}”`);
    });
  }

  /* ---------- 4. modules ---------- */
  const moduleTasks = m => all().filter(t => (t.modules || []).includes(m.id));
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
  const modStatusChip = m => { const si = P.moduleStatusInfo(m.status); return `<span class="chip pl-mchip" style="--mc:${si.color}"><i class="pl-dot" style="background:${si.color}"></i>${si.label}</span>`; };
  BODY["pl-modules"] = () => {
    const u = ui(); const who = u.modPerson ? String(u.modPerson).toLowerCase() : ""; const mine = m => (!m.projectId || !P.featureOn || P.featureOn(m.projectId, "modules")) && (!who || String(m.lead || "").toLowerCase() === who || (m.members || []).some(n => n.toLowerCase() === who)); // a project with Modules switched off hides its modules here too
    const live = modules().filter(m => !m.archivedAt && mine(m)); const arch = modules().filter(m => m.archivedAt && mine(m));
    const ppl = [...new Set(modules().flatMap(m => [m.lead].concat(m.members || [])).filter(Boolean))].sort();
    let h = `<div class="filters"><span class="seg sm"><button class="${u.modView === "list" ? "on" : ""}" data-act="pl-mod-view" data-v="list">${ic("list", "i mini")} ${esc(I7s("List"))}</button><button class="${u.modView === "gallery" ? "on" : ""}" data-act="pl-mod-view" data-v="gallery">${ic("area", "i mini")} ${esc(I7s("Gallery"))}</button></span>${ppl.length ? `<label class="lbl">${esc(LX("plx.leadOrMember", "Lead or member"))} <select class="ctl sm" data-act-change="pl-mod-person"><option value="">${esc(LX("plx.anyone", "Anyone"))}</option>${ppl.map(n => `<option value="${esc(n)}" ${u.modPerson === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>` : ""}</div>`;
    if (!modules().length) return h + emptyHTML("module", "No modules yet", "Create a module for a feature or deliverable, then add tasks to it. A task can belong to several modules.");
    const order = P.MODULE_STATUSES.map(x => x[0]);
    const sorted = list => list.slice().sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));
    const item = m => { const ts = moduleTasks(m); return u.modView === "gallery"
      ? `<div class="card pl-card" data-act="nav" data-route="module-${m.id}" role="link" tabindex="0"><div class="pl-card-h"><b>${esc(m.name)}</b>${modStatusChip(m)}</div>${m.description ? `<p class="pl-small muted pl-clamp">${esc(m.description)}</p>` : ""}<div class="pl-small muted">${esc(range(m.start, m.target))} · ${esc(scopeName(m))}${m.lead ? ` · ${esc(LX("plx.lead", "Lead"))}: ${esc(m.lead)}` : ""}</div>${progressBar(ts)}<div class="pl-small">${esc(progressText(ts))}</div></div>`
      : `<div class="row pl-mrow" data-act="nav" data-route="module-${m.id}"><div class="row-main"><div class="row-title">${esc(m.name)}</div><div class="row-meta">${modStatusChip(m)}<span>${esc(range(m.start, m.target))}</span><span>${esc(scopeName(m))}</span>${m.lead ? `<span class="pl-lead">${P.personChip ? P.personChip(m.lead) : esc(m.lead)}</span>` : ""}<span>${esc(progressText(ts))}</span></div></div><div class="pl-mbar">${progressBar(ts)}</div></div>`; };
    const wrap = list => u.modView === "gallery" ? `<div class="pl-cards">${list.map(item).join("")}</div>` : `<div class="list">${list.map(item).join("")}</div>`;
    h += wrap(sorted(live));
    if (arch.length) { const open = S.ui.expanded["pl-march"] === true; h += `<div class="group"><div class="group-h"><button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="pl-march" data-default="closed" aria-label="${esc(I7s("Toggle archived modules"))}">${ic("arrowr")}</button>Archived<span class="n">${arch.length}</span></div>${open ? wrap(sorted(arch)) : ""}</div>`; }
    return h;
  };
  BODY["pl-module"] = mt => {
    const m = moduleById(mt.mid); if (!m) return ""; const u = ui(); const ts = moduleTasks(m);
    const open = ts.filter(t => !isDoneStatus(t)).sort(byDefault), done = ts.filter(isDoneStatus);
    let h = `<div class="hstack pl-wrap pl-toolbar"><label class="lbl">Status <select class="ctl sm" data-act-change="pl-mod-status" data-v="${m.id}">${P.MODULE_STATUSES.map(([k, l]) => `<option value="${k}" ${m.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${m.archivedAt ? `<button class="btn sm" data-act="pl-mod-unarchive" data-v="${m.id}">${esc(I7s("Restore from archive"))}</button>` : P.canArchiveModule(m) ? `<button class="btn sm" data-act="pl-mod-archive" data-v="${m.id}">${ic("archive")}Archive</button>` : ""}
      <button class="btn sm ${u.confirm === "mdel:" + m.id ? "danger" : ""}" data-act="pl-mod-delete" data-v="${m.id}">${ic("trash")}${u.confirm === "mdel:" + m.id ? "Confirm delete" : "Delete"}</button></div>`;
    if (m.description) h += `<p class="pl-desc">${esc(m.description)}</p>`;
    if ((m.links || []).length) h += `<div class="hstack pl-wrap">${m.links.map(l => `<a class="chip" ${linkHref(l.url) ? `href="${esc(linkHref(l.url))}"` : ""} target="_blank" rel="noopener">${ic("link", "i mini")}${esc(l.title || l.url)}</a>`).join("")}</div>`;
    h += `<div class="card pl-sec"><div class="section-t">Progress</div>${progressBar(ts)}<div>${esc(progressText(ts))}</div>${groupLegend(ts)}</div>`;
    if (m.lead || (m.members || []).length) h += `<div class="hstack pl-wrap pl-people">${m.lead ? `<span class="chip">${esc(LX("plx.lead", "Lead"))}: ${P.personChip ? P.personChip(m.lead) : esc(m.lead)}</span>` : ""}${(m.members || []).length ? `<span class="chip">${esc(LX("plx.members", "Members"))}: ${m.members.map(n => (P.personChip ? P.personChip(n) : esc(n))).join(" ")}</span>` : ""}</div>`;
    if (P.pageViews) return h + P.pageViews("module", m, ts);
    h += groupHTML("Tasks", open, { always: true, emptyText: "No open tasks in this module. Add one above, or add this module from a task's details." }) + doneToggle("pl-mod-" + m.id, done);
    return h;
  };
  function moduleModal(m) {
    openModal(`<h2>${m ? I7s("Edit module") : I7s("New module")}</h2><p class="sub">${esc(I7s("A module groups the tasks for one feature or deliverable."))}</p><form data-form="pl-mod" class="stack"><input type="hidden" name="id" value="${m ? m.id : ""}">
      <label>Name<input class="ctl" name="name" maxlength="120" value="${esc(m ? m.name : "")}" required></label>
      <label>Description<textarea class="ctl" name="description" rows="2">${esc(m ? m.description || "" : "")}</textarea></label>
      <div class="pl-2col"><label>Status<select class="ctl" name="status">${P.MODULE_STATUSES.map(([k, l]) => `<option value="${k}" ${(m ? m.status : "planned") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label><label>Scope<select class="ctl" name="projectId"><option value="">All projects</option>${activeProjects().filter(p => !P.featureOn || P.featureOn(p.id, "modules") || (m && m.projectId === p.id)).map(p => `<option value="${p.id}" ${m && m.projectId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label></div>
      <div class="pl-2col"><label>Start date<input type="date" class="ctl" name="start" value="${m ? m.start || "" : ""}"></label><label>${esc(I7s("Target date"))}<input type="date" class="ctl" name="target" value="${m ? m.target || "" : ""}"></label></div>
      <div class="pl-2col"><label>${esc(LX("plx.lead", "Lead"))}<input class="ctl" name="lead" list="pl-people" value="${esc(m ? m.lead || "" : "")}" placeholder="${esc(LX("plx.personName", "A person's name"))}"></label><label>${esc(LX("plx.members", "Members"))}<input class="ctl" name="members" list="pl-people" value="${esc(m ? (m.members || []).join(", ") : "")}" placeholder="${esc(LX("plx.namesComma", "Names, separated by commas"))}"></label></div><datalist id="pl-people">${(S.settings.people || []).map(p => `<option value="${esc(p.name)}">`).join("")}</datalist>
      <label>${esc(I7s("Links, one per line"))}<textarea class="ctl" name="links" rows="2" placeholder="${esc(I7s("Spec | https://example.com/spec"))}">${esc(m ? (m.links || []).map(l => l.title && l.title !== l.url ? `${l.title} | ${l.url}` : l.url).join("\n") : "")}</textarea></label>
      <p class="pl-err" id="pl-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">${m ? I7s("Save module") : I7s("Create module")}</button></div></form>`);
  }
  Object.assign(ACT, {
    "pl-mod-new": () => moduleModal(null),
    "pl-mod-edit": (el, e, c) => moduleModal(moduleById(c.v)),
    "pl-mod-view": (el, e, c) => { ui().modView = c.v; renderBody(); },
    "pl-mod-person": el => { ui().modPerson = el.value || null; renderBody(); },
    "form:pl-mod": f => {
      const old = moduleById(f.id.value);
      const links = f.links.value.split(/\n/).map(x => x.trim()).filter(Boolean).map(x => { const [a, b] = x.includes("|") ? x.split("|").map(s => s.trim()) : [x, x]; return { title: a, url: b || a }; });
      const o = { id: f.id.value || newId(), name: f.name.value.trim(), description: f.description.value.trim(), status: f.status.value, start: f.start.value || null, target: f.target.value || null, projectId: f.projectId.value || null, links, lead: f.lead.value.trim() || null, members: [...new Set(f.members.value.split(",").map(x => x.trim()).filter(Boolean))] };
      if (o.lead) ensurePerson(o.lead); o.members.forEach(n => ensurePerson(n));
      const err = P.validateModule(o); if (err) { document.getElementById("pl-err").textContent = err; return; }
      if (old) Object.assign(old, o); else S.settings.modules = modules().concat([Object.assign(o, { archivedAt: null, createdAt: Date.now() })]);
      saveSettings(); closeModal(); headKey = null;
      if (!old) { toast(I7("t.Createdmodule", "Created module “{name}”", { name: o.name })); go("module-" + o.id); } else render();
    },
    "pl-mod-status": (el, e, c) => { const m = moduleById(c.v); if (!m) return; m.status = el.value; if (m.archivedAt && !P.canArchiveModule(m)) m.archivedAt = null; saveSettings(); headKey = null; },
    "pl-mod-archive": (el, e, c) => { const m = moduleById(c.v); if (!m || !P.canArchiveModule(m)) { toast("Only completed or cancelled modules can be archived."); return; } m.archivedAt = Date.now(); saveSettings(); toast(I7("t.Archived", "Archived “{name}”", { name: m.name })); },
    "pl-mod-unarchive": (el, e, c) => { const m = moduleById(c.v); if (m) { m.archivedAt = null; saveSettings(); } },
    "pl-mod-delete": (el, e, c) => {
      const m = moduleById(c.v); if (!m) return;
      if (ui().confirm !== "mdel:" + m.id) { ui().confirm = "mdel:" + m.id; renderBody(); return; }
      ui().confirm = null; S.settings.modules = modules().filter(x => x.id !== m.id);
      all().filter(t => (t.modules || []).includes(m.id)).forEach(t => { t.modules = t.modules.filter(x => x !== m.id); saveTask(t); });
      saveSettings(); toast(I7("t.DeletedmoduleItstaskswerekept", "Deleted module “{name}”. Its tasks were kept.", { name: m.name })); go("modules");
    },
  });

  /* ---------- 6. analytics ---------- */
  NAV_EXTRA.push({ group: "more", route: "analytics", label: "Analytics", icon: "chart" });
  NAV_EXTRA.push({ group: "more", route: "stickies", label: "Stickies", icon: "sticky", count: () => stickies().filter(s => !P.isEmptySticky(s)).length || "" });
  ROUTES.push(r => r === "analytics" ? { kind: "pl-analytics", title: "Analytics", sub: I7s("Counts by state group, plus a chart you can slice any way."), noQuickAdd: true } : null);
  const chartLookups = () => ({
    groupOf: planeGroupOf, statusLabel: s => STATUS[s] || s, prioLabel: p => prioLabel(p) || "None", projectName: projName,
    areaOf: t => taskAreaId(t), areaName: id => (areaById(id) || {}).name || I7s("Deleted area"), cycleName: id => (cycleById(id) || {}).name || I7s("Deleted cycle"),
    moduleName: id => (moduleById(id) || {}).name || I7s("Deleted module"), weekStart: S.settings.weekStart ?? 1,
  });
  function barChartSVG(data, yLabel, xLabel) {
    const n = data.length; const BW = 52; const L = 48, R = 12, Tp = 16, B = 64; const W = Math.max(480, L + R + n * BW); const H = 300;
    const ticks = P.axisTicks(Math.max(...data.map(d => d.value), 0)); const max = ticks[ticks.length - 1]; const y = v => Tp + (1 - v / max) * (H - Tp - B);
    const bw = Math.min(36, BW - 14);
    return `<div class="pl-chart-scroll"><svg class="pl-chart pl-bars" viewBox="0 0 ${W} ${H}" style="width:${W}px;min-width:${W}px" role="img" aria-label="${esc(I7("chartBy", "{y} by {x}", { y: yLabel, x: xLabel }))}">
      ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="pl-grid"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="pl-ax">${fmtNum(v)}</text>`).join("")}
      ${data.map((d, i) => { const cx = L + i * BW + BW / 2; const top = y(d.value); const lab = d.label.length > 9 ? d.label.slice(0, 8) + "…" : d.label;
        return `<g class="pl-barg"><rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw}" height="${Math.max(0, H - B - top).toFixed(1)}" rx="3" class="pl-bar-r"><title>${esc(d.label)}: ${fmtNum(d.value)}</title></rect><text x="${cx}" y="${H - B + 14}" text-anchor="middle" class="pl-ax">${esc(lab)}<title>${esc(d.label)}</title></text></g>`; }).join("")}
      <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="pl-axis"/>
      <text x="${(L + W - R) / 2}" y="${H - 18}" text-anchor="middle" class="pl-ax pl-ax-t">${esc(xLabel)}</text>
      <text x="13" y="${(Tp + H - B) / 2}" text-anchor="middle" class="pl-ax pl-ax-t" transform="rotate(-90 13 ${(Tp + H - B) / 2})">${esc(yLabel)}</text></svg></div>`;
  }
  BODY["pl-analytics"] = () => {
    const u = ui(); const ax = u.ax;
    const scope = all().filter(t => !ax.scope || t.projectId === ax.scope);
    const pr = progressInfo(scope);
    const tiles = [["Total", scope.filter(t => t.status !== "reference").length, ""], ["Backlog", pr.byGroup.backlog, "backlog"], ["Unstarted", pr.byGroup.unstarted, "unstarted"], ["Started", pr.byGroup.started, "started"], ["Completed", pr.byGroup.completed, "completed"]];
    let h = `<div class="pl-tiles">${tiles.map(([l, n, g]) => `<div class="card pl-tile">${g ? `<i class="pl-dot" style="background:${P.groupInfo(g).color}"></i>` : ""}<span class="pl-small muted">${esc(I7s(l))}</span><b class="mono">${n}</b></div>`).join("")}</div>`;
    h += `<p class="pl-small muted">${esc(I7s("Tasks in projects with workflow states use their state group. Others map from their GTD status: Someday is Backlog, Inbox is Unstarted, Next and Waiting are Started, Done is Completed."))}</p>`;
    const xl = (P.X_AXES.find(x => x[0] === ax.x) || P.X_AXES[0])[1]; const yl = ax.y === "points" ? I7s("Estimate points") : I7s("Tasks"); const xl_ = I7s(xl);
    h += `<div class="card pl-sec"><div class="filters pl-builder"><label class="lbl">${esc(I7s("X axis"))} <select class="ctl sm" data-act-change="pl-ax" data-k="x">${P.X_AXES.map(([k, l]) => `<option value="${k}" ${ax.x === k ? "selected" : ""}>${esc(I7s(l))}</option>`).join("")}</select></label>
      <label class="lbl">${esc(I7s("Y axis"))} <select class="ctl sm" data-act-change="pl-ax" data-k="y"><option value="count" ${ax.y === "count" ? "selected" : ""}>${esc(I7s("Task count"))}</option><option value="points" ${ax.y === "points" ? "selected" : ""}>${esc(I7s("Points sum"))}</option></select></label>
      <label class="lbl">${esc(I7s("Project"))} <select class="ctl sm" data-act-change="pl-ax" data-k="scope"><option value="">${esc(I7s("All projects"))}</option>${activeProjects().map(p => `<option value="${p.id}" ${ax.scope === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label></div>`;
    const data = P.chartData(scope, ax.x, ax.y, chartLookups()).filter(d => ax.y !== "points" || d.value);
    h += data.length ? barChartSVG(data.map(d => Object.assign({}, d, { label: I7s(d.label) })), yl, xl_) + `<p class="pl-small muted">${esc(I7("barsHover", "{count, plural, one {# bar} other {# bars}} · hover a bar for its value.", { count: data.length }))}</p>` : `<p class="muted">${esc(I7s("Nothing to chart for this combination yet."))}${ax.y === "points" ? " " + esc(I7s("Set up estimates in a project's settings and give tasks points.")) : ""}</p>`;
    return h + `</div>` + (P.analyticsSections || []).map(f => f()).join(""); // home-analytics.js: custom analytics with a segment, CSV / XLSX
  };
  ACT["pl-ax"] = el => { ui().ax[el.dataset.k] = el.value; renderBody(); };

  /* ---------- 8. stickies ---------- */
  const STICKY_COLORS = ["#F5C443", "#7CB7F5", "#7FD19B", "#F59EB8", "#B9A3F2", "#BDBDBD"];
  ROUTES.push(r => r === "stickies" ? { kind: "pl-stickies", title: "Stickies", sub: I7s("Quick notes that aren't tasks."), noQuickAdd: true, actions: `<button class="btn primary" data-act="pl-st-add">${ic("plus")}${esc(I7s("Add sticky"))}</button>` } : null);
  const sortedStickies = () => stickies().slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  function filterStickies(q) {
    ui().stickyQ = q; const w = q.trim().toLowerCase();
    document.querySelectorAll(".pl-sticky").forEach(el => { el.hidden = !!w && !el.dataset.title.includes(w); });
  }
  BODY["pl-stickies"] = () => {
    const list = sortedStickies(); const q = (ui().stickyQ || "").trim().toLowerCase();
    let h = `<div class="filters"><input class="ctl" id="pl-sticky-q" placeholder="${esc(I7s("Search stickies by title…"))}" value="${esc(ui().stickyQ || "")}" aria-label="${esc(I7s("Search stickies"))}"></div>`;
    if (!list.length) return h + emptyHTML("sticky", "No stickies yet", "Jot down a thought, a snippet or a reminder that doesn't need to be a task.");
    h += `<div class="pl-stickies">${list.map((s, i) => `<div class="pl-sticky" style="--sc:${esc(s.color || STICKY_COLORS[0])}" data-sticky="${s.id}" data-title="${esc((s.title || "").toLowerCase())}" ${q && !(s.title || "").toLowerCase().includes(q) ? "hidden" : ""}>
      <input class="pl-st-title" maxlength="100" value="${esc(s.title || "")}" placeholder="Title" data-act-change="pl-st-title" data-v="${s.id}" aria-label="${esc(I7s("Sticky title"))}">
      <textarea class="pl-st-body" rows="4" placeholder="${esc(I7s("Write a note…"))}" data-act-change="pl-st-body" data-v="${s.id}" aria-label="${esc(I7s("Sticky note"))}">${esc(s.body || "")}</textarea>
      <div class="pl-st-foot"><span class="pl-swatches">${STICKY_COLORS.map(col => `<button class="pl-sw ${col === s.color ? "on" : ""}" style="background:${col}" data-act="pl-st-color" data-v="${s.id}" data-k="${col}" aria-label="Colour ${col}"></button>`).join("")}</span>
      <span class="hstack"><button class="icon-btn sm" data-act="pl-st-move" data-v="${s.id}" data-k="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(I7s("Move earlier"))}">${ic("up")}</button><button class="icon-btn sm" data-act="pl-st-move" data-v="${s.id}" data-k="1" ${i === list.length - 1 ? "disabled" : ""} aria-label="${esc(I7s("Move later"))}">${ic("arrowd")}</button><button class="icon-btn sm" data-act="pl-st-del" data-v="${s.id}" aria-label="${esc(I7s("Delete sticky"))}">${ic("trash")}</button></span></div></div>`).join("")}</div>`;
    return h;
  };
  const stickyById = id => stickies().find(s => s.id === id);
  Object.assign(ACT, {
    "pl-st-add": () => {
      const empty = stickies().find(P.isEmptySticky);
      if (empty) { toast("Fill in your empty sticky first."); const el = document.querySelector(`[data-sticky="${empty.id}"] .pl-st-title`); if (el) el.focus(); return; }
      const s = { id: newId(), title: "", body: "", color: STICKY_COLORS[stickies().length % STICKY_COLORS.length], order: Math.min(0, ...stickies().map(x => x.order ?? 0)) - 1 };
      S.settings.stickies = stickies().concat([s]); ui().focusSticky = s.id; ui().stickyQ = ""; saveSettings();
    },
    "pl-st-title": (el, e, c) => { const s = stickyById(c.v); if (s) { s.title = el.value.slice(0, 100); saveSettings(); } },
    "pl-st-body": (el, e, c) => { const s = stickyById(c.v); if (s) { s.body = el.value; saveSettings(); } },
    "pl-st-color": (el, e, c) => { const s = stickyById(c.v); if (s) { s.color = el.dataset.k; saveSettings(); } },
    "pl-st-move": (el, e, c) => { const list = sortedStickies(); list.forEach((s, i) => { s.order = i; }); const i = list.findIndex(s => s.id === c.v); const j = i + Number(el.dataset.k); if (j < 0 || j >= list.length) return; list[i].order = j; list[j].order = i; saveSettings(); },
    "pl-st-del": (el, e, c) => { const s = stickyById(c.v); if (!s) return; S.settings.stickies = stickies().filter(x => x.id !== s.id); saveSettings(); if (!P.isEmptySticky(s)) toast("Sticky deleted", () => { S.settings.stickies = stickies().concat([s]); saveSettings(); }); },
  });
  AFTER.push(m => { if (!m || m.kind !== "pl-stickies" || !ui().focusSticky) return; const el = document.querySelector(`[data-sticky="${ui().focusSticky}"] .pl-st-title`); ui().focusSticky = null; if (el) el.focus(); });

  /* ---------- 11. intake: hide snoozed items from the Inbox ---------- */
  Layers.add("body:inbox", (args, inner) => {
    const m = args[0]; const T = today(); const hidden = all().filter(t => t.status === "inbox" && P.snoozed(t, T));
    if (!hidden.length) return inner([m]);
    const h = Store.withView({ tasks: t => !(t.status === "inbox" && P.snoozed(t, T)) }, () => inner([m])); // js/core/store.js: S.tasks without the snoozed
    hidden.sort((a, b) => a.snoozedUntil.localeCompare(b.snoozedUntil));
    return h + groupHTML("Snoozed", hidden, { key: "pl-snoozed", collapsed: true, rowOpts: t => ({ extra: `${plural(P.daysToGo(t.snoozedUntil, T), "day")} to go` }) });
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
    add("Create", I7s("New module"), () => moduleModal(null), "n m");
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
    const map = { nc: () => ACT["pl-cycle-new"](), nm: () => moduleModal(null), gc: () => go("cycles"), gm: () => go("modules"), ga: () => go("analytics") };
    clearTimeout(plSeqT);
    if (plSeq && map[combo]) { e.preventDefault(); e.stopImmediatePropagation(); plSeq = ""; map[combo](); return; }
    plSeq = k === "n" || k === "g" ? k : ""; plSeqT = setTimeout(() => { plSeq = ""; }, 800);
  }, true);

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
