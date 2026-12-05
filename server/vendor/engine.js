/* Vendored from the Trellis app (js/core/engine.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis engine: pure GTD rules (availability, Focus sections, sequential projects,
   lifecycle, relations, review queues, v1 → v2 migration). Clean-room implementation
   from Mindwtr / Vikunja user documentation. No DOM access.
   Loaded by a classic script tag in index.html before core.js (global Engine; core.js, render-perf.js, repeat-modes.js
   and single-action-lists.js call it); Node: module.exports = Engine (also vendored by the server). No ACT, hooks or
   settings. Tests: test/engine.test.js, test/plan-engine.test.js, test/bench-engine.test.js, test/helpers.test.js,
   test/fixes-data.test.js, test/taskwarrior.test.js. */
const Engine = (() => {
  "use strict";
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const stamp = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const parseYmd = s => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d) + (s.length > 10 ? s.slice(10) : ""); };
  const dateOf = s => (s ? s.slice(0, 10) : null);
  const hasTime = s => !!s && s.length > 10;
  const toDate = s => { const d = parseYmd(s); if (hasTime(s)) { const [h, m] = s.slice(11, 16).split(":").map(Number); d.setHours(h, m, 0, 0); } return d; };
  const minutesBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 60000);
  const shiftStr = (s, mins) => { if (!s) return s; if (!hasTime(s)) return addDays(s, Math.round(mins / 1440)); return stamp(new Date(toDate(s).getTime() + mins * 60000)); };

  const OPEN = new Set(["inbox", "next", "waiting", "someday", "reference"]);
  const isLive = t => !t.deletedAt;
  const isOpen = t => isLive(t) && OPEN.has(t.status);
  const isDone = t => t.status === "done" || t.status === "archived";

  function ctxOf(now, settings = {}) {
    return { now, today: ymd(now), nowStr: stamp(now), settings };
  }
  /** start passed: date-only starts open at the start of their day; timed starts at that minute */
  function startPassed(t, c) {
    if (!t.start) return true;
    return hasTime(t.start) ? t.start <= c.nowStr : t.start <= c.today;
  }
  function startDayArrived(t, c) { return !t.start || dateOf(t.start) <= c.today; }

  /* ---------- sequential projects (Mindwtr flow modes) ---------- */
  // project.flow: "parallel" | "seq-all" | "seq-section" | "per-section"; section.flow: "parallel"|"sequential"
  const isStep = t => isLive(t) && (t.status === "next" || t.status === "waiting");
  /** The open steps (live next / waiting tasks) of a project in order: by section position (tasks outside a section
   * last), then order, then creation time. */
  function orderedSteps(project, tasks) {
    const secIndex = new Map((project.sections || []).map((s, i) => [s.id, i]));
    return tasks.filter(t => t.projectId === project.id && isStep(t)).sort((a, b) => {
      const sa = secIndex.has(a.sectionId) ? secIndex.get(a.sectionId) : 1e6;
      const sb = secIndex.has(b.sectionId) ? secIndex.get(b.sectionId) : 1e6;
      return sa - sb || (a.order ?? 1e9) - (b.order ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0);
    });
  }
  /** Returns Set of task ids that are "later in sequence" (blocked by an earlier open step). */
  function laterInSequence(project, tasks) {
    const later = new Set();
    const flow = project.flow || "parallel";
    if (flow === "parallel") return later;
    const steps = orderedSteps(project, tasks);
    const sections = project.sections || [];
    const seqFor = secId => {
      if (flow === "seq-all") return "all";
      if (flow === "seq-section") return "section";
      const s = sections.find(x => x.id === secId);
      return s && s.flow === "sequential" ? "section" : "none"; // per-section; no-section tasks are parallel
    };
    if (flow === "seq-all") { steps.slice(1).forEach(t => later.add(t.id)); return later; }
    const seenHead = new Set();
    for (const t of steps) {
      const key = t.sectionId && sections.some(s => s.id === t.sectionId) ? t.sectionId : "__none";
      if (seqFor(key === "__none" ? null : key) === "none") continue;
      if (seenHead.has(key)) later.add(t.id); else seenHead.add(key);
    }
    return later;
  }
  /* ---------- sequential action groups (OmniFocus): a parent task with `sequential: true` unlocks its subtasks one at a time ---------- */
  /** Ids of a sequential group's open children after the first open one (children in relation order). */
  function laterInGroup(parent, byId) {
    const later = new Set(); if (!parent || !parent.sequential || !isLive(parent)) return later;
    let head = false;
    (parent.relations || []).filter(r => r.kind === "subtask").forEach(r => {
      const k = byId[r.taskId]; if (!k || !isOpen(k) || k.status === "reference" || k.status === "someday") return;
      if (head) later.add(k.id); else head = true;
    });
    return later;
  }
  /* ---------- deferred projects (OmniFocus project defer date / Things project When date) ---------- */
  /** The future start day that holds a project's tasks back (its own or an ancestor's, latest wins), or null. */
  function projectDeferredUntil(p, projects, c) {
    let x = p, best = null; const seen = new Set();
    while (x && !seen.has(x.id)) { seen.add(x.id); if (x.start && dateOf(x.start) > c.today && (!best || dateOf(x.start) > best)) best = dateOf(x.start); x = x.parentId ? (projects || {})[x.parentId] : null; }
    return best;
  }
  /** Map task id → day its project opens, for tasks of projects that start later. */
  function deferredByProject(projects, tasks, c) {
    const out = new Map(); const memo = {};
    (tasks || []).forEach(t => {
      const p = t.projectId && projects ? projects[t.projectId] : null; if (!p) return;
      if (!(p.id in memo)) memo[p.id] = projectDeferredUntil(p, projects, c);
      if (memo[p.id]) out.set(t.id, memo[p.id]);
    });
    return out;
  }
  /**
   * Later-in-sequence ids (sequential projects, sections and action groups). The returned Set also carries `.held`
   * (ids of tasks in paused projects) and `.deferred` (Map id → day, tasks of projects whose start date is later).
   * `c` (ctxOf) dates the project defer check; it defaults to the current time.
   */
  function laterMap(projects, tasks, c) {
    const all = new Set();
    Object.values(projects || {}).forEach(p => { if (!p.deletedAt) laterInSequence(p, tasks).forEach(id => all.add(id)); });
    const byId = {}; (tasks || []).forEach(t => { byId[t.id] = t; });
    (tasks || []).forEach(t => { if (t.sequential) laterInGroup(t, byId).forEach(id => all.add(id)); });
    all.held = heldByProject(projects, tasks);
    all.deferred = deferredByProject(projects, tasks, c || ctxOf(new Date()));
    all.blocked = blockedIds(tasks, byId);
    return all;
  }
  /* ---------- dependencies (Taskwarrior depends / "Blocked by"): an open blocker makes a task unavailable ----------
     Only direct blockers count: a task is blocked while any task it is "blocked" by is open (not done, archived or in
     Trash). Nothing walks dependency chains, so a cycle (A blocked by B, B blocked by A) cannot loop: both stay blocked
     (neither is available) until one is completed, trashed or the relation is removed. */
  function blockedIds(tasks, byId) {
    const out = new Set();
    (tasks || []).forEach(t => { if (isOpen(t) && isBlocked(t, byId)) out.add(t.id); });
    return out;
  }
  /** Ids of open tasks that block at least one open task (Taskwarrior +BLOCKING). */
  function blockingIds(tasks) {
    const byId = {}; (tasks || []).forEach(t => { byId[t.id] = t; });
    const out = new Set();
    (tasks || []).forEach(t => { if (isOpen(t) && (t.relations || []).some(r => r.kind === "blocking" && byId[r.taskId] && isOpen(byId[r.taskId]))) out.add(t.id); });
    return out;
  }

  /* ---------- paused containers (OmniFocus on-hold projects and tags; Things/Mindwtr someday projects) ---------- */
  // A project with status someday, waiting (on hold) or archived pauses its tasks, and so does any ancestor project.
  const HELD_PROJECT = new Set(["someday", "waiting", "archived"]);
  /** Whether project p or any ancestor (via parentId, cycle-safe) is someday, waiting or archived, which holds its
   * tasks. */
  function projectHeld(p, projects) {
    let x = p; const seen = new Set();
    while (x && !seen.has(x.id)) { seen.add(x.id); if (HELD_PROJECT.has(x.status)) return true; x = x.parentId ? (projects || {})[x.parentId] : null; }
    return false;
  }
  /** The ids of the tasks whose project is held (projectHeld, memoised per project). */
  function heldByProject(projects, tasks) {
    const held = new Set(); const memo = {};
    (tasks || []).forEach(t => {
      const p = t.projectId && projects ? projects[t.projectId] : null; if (!p) return;
      if (!(p.id in memo)) memo[p.id] = projectHeld(p, projects);
      if (memo[p.id]) held.add(t.id);
    });
    return held;
  }
  /** settings.tagHold = {tag: true, "@context": true}; a held context also pauses its sub-contexts ("@work" holds "work/calls"). */
  function tagHeld(t, settings) {
    if (tagDropped(t, settings)) return true;
    const h = settings && settings.tagHold; if (!h) return false;
    if ((t.tags || []).some(g => h[g])) return true;
    return (t.contexts || []).some(c => { const parts = c.split("/"); for (let i = 1; i <= parts.length; i++) if (h["@" + parts.slice(0, i).join("/")]) return true; return false; });
  }
  /** settings.tagDropped = {tag: true, "@context": true} (OmniFocus dropped tag; a dropped context also drops its
   *  sub-contexts). A task is unavailable when every tag and context it has is dropped; one active tag keeps it available. */
  function tagDropped(t, settings) {
    const d = settings && settings.tagDropped; if (!d) return false;
    const keys = (t.tags || []).map(g => [g]).concat((t.contexts || []).map(c => { const parts = c.split("/"); return parts.map((x, i) => "@" + parts.slice(0, i + 1).join("/")); }));
    return keys.length > 0 && keys.every(ks => ks.some(k => d[k]));
  }
  /** Paused by its project (needs `later` from laterMap) or by an on-hold tag/context. */
  function isHeld(t, c, later) { return !!(later && later.held && later.held.has(t.id)) || tagHeld(t, c && c.settings) || !!(t.backlog && t.projectId); } // backlog: Super Productivity per-project backlog (js/tasks/cross-tool-extras.js)

  /* ---------- planned date ("I plan to do it on"; never hides the task, unlike start) ---------- */
  /** Planned day for list placement: a past planned day rolls forward to today while the task is open. */
  function plannedDay(t, today) { if (!t.planned) return null; const d = dateOf(t.planned); return isOpen(t) && d < today ? today : d; }
  const plannedBy = (t, today) => !!t.planned && dateOf(t.planned) <= today;
  /** Things "This Evening": t.evening holds the day it was put there; it stays in the evening bucket while open. */
  const eveningOn = (t, today) => !!t.evening && isOpen(t) && dateOf(t.evening) <= today;
  /** Things Anytime: available now and not scheduled (When / planned) for a later day. */
  function isAnytime(t, c, later) { return isAvailable(t, c, later) && !(t.planned && dateOf(t.planned) > c.today); }

  /* ---------- availability (Mindwtr Focus rules) ---------- */
  function isAvailable(t, c, later) {
    if (!isLive(t) || t.status !== "next" || t.cancelled) return false;
    if (!startPassed(t, c)) return false;
    if (later && later.has(t.id)) return false;
    if (later && later.deferred && later.deferred.has(t.id)) return false;
    if (later && later.blocked && later.blocked.has(t.id)) return false;
    if (isHeld(t, c, later)) return false;
    if (t.recurrence && !t.start) {
      const gates = [t.due, t.reviewAt].filter(Boolean).map(dateOf).sort();
      if (gates.length && gates[0] > c.today) return false;
    }
    return true;
  }
  /** Date a not-yet-available next task will surface (for Upcoming), or null. */
  function surfaceDate(t, c, later) {
    const pd = later && later.deferred && later.deferred.get(t.id);
    if (t.start && !startPassed(t, c)) return pd && pd > dateOf(t.start) ? pd : dateOf(t.start);
    if (pd) return pd;
    if (t.recurrence && !t.start) { const g = [t.due, t.reviewAt].filter(Boolean).map(dateOf).sort()[0]; if (g && g > c.today) return g; }
    return null;
  }

  const prioDesc = (a, b) => (b.priority || 0) - (a.priority || 0);
  const cmpStr = (a, b) => (a || "").localeCompare(b || "");
  /** Next Actions sort: due ≤ 30 days (earliest first) → undated → due later; then priority, start, created, title, id */
  function sortNext(list, c, usePriority = true) {
    const horizon = addDays(c.today, 30);
    const bucket = t => !t.due ? 1 : dateOf(t.due) <= horizon ? 0 : 2;
    return list.slice().sort((a, b) => bucket(a) - bucket(b)
      || (bucket(a) !== 1 ? cmpStr(a.due, b.due) : 0)
      || (usePriority ? prioDesc(a, b) : 0)
      || cmpStr(a.start || "9999", b.start || "9999")
      || (a.createdAt || 0) - (b.createdAt || 0)
      || cmpStr(a.title, b.title) || cmpStr(a.id, b.id));
  }
  /** Today sort: earliest due/start time, then priority, then oldest created */
  function sortToday(list, usePriority = true) {
    const key = t => [t.due, t.start, t.planned].filter(Boolean).sort()[0] || "9999";
    return list.slice().sort((a, b) => cmpStr(key(a), key(b)) || (usePriority ? prioDesc(a, b) : 0) || (a.createdAt || 0) - (b.createdAt || 0));
  }

  /**
   * Mindwtr Focus screen. Returns exclusive sections:
   * focus (Today's Focus, manual order), queued (starred, future start), today, laterToday, next, reviewDue, upcoming [{task, day}]
   */
  function focusSections(tasks, projects, c) {
    const s = c.settings || {};
    const later = laterMap(projects, tasks, c);
    const usePriority = !!s.priorities;
    const used = new Set();
    const live = tasks.filter(isLive);
    const fv = (t, k) => (c.vs ? c.vs(t, k) : t[k]); // c.vs: the app's per-member view of a shared space's task (C68)
    const focus = live.filter(t => fv(t, "focused") && isOpen(t) && t.status !== "reference" && startDayArrived(t, c) && !later.blocked.has(t.id) && !isHeld(t, c, later))
      .sort((a, b) => (fv(a, "focusOrder") ?? 1e9) - (fv(b, "focusOrder") ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0));
    focus.forEach(t => used.add(t.id));
    const queued = live.filter(t => fv(t, "focused") && isOpen(t) && (!startDayArrived(t, c) || later.blocked.has(t.id)) && !isHeld(t, c, later)); // starred but not yet startable or still blocked;
    queued.forEach(t => used.add(t.id));
    const includeStarting = s.includeStartingToday !== false;
    const avail = live.filter(t => !used.has(t.id) && isAvailable(t, c, later));
    const today = sortToday(avail.filter(t => (t.due && dateOf(t.due) <= c.today) || (includeStarting && t.start && dateOf(t.start) === c.today) || plannedBy(t, c.today)), usePriority);
    today.forEach(t => used.add(t.id));
    const laterToday = sortToday(live.filter(t => !used.has(t.id) && t.status === "next" && !t.cancelled && hasTime(t.start) && dateOf(t.start) === c.today && t.start > c.nowStr && !later.has(t.id) && !later.deferred.has(t.id) && !later.blocked.has(t.id) && !isHeld(t, c, later)), usePriority);
    laterToday.forEach(t => used.add(t.id));
    // A review date that has arrived is a tickler: the task waits in Review Due (Mindwtr), not in Next Actions.
    const reviewArrived = t => !!t.reviewAt && dateOf(t.reviewAt) <= c.today;
    const next = sortNext(avail.filter(t => !used.has(t.id) && !reviewArrived(t)), c, usePriority);
    next.forEach(t => used.add(t.id));
    const reviewDue = live.filter(t => !used.has(t.id) && isOpen(t) && t.reviewAt && dateOf(t.reviewAt) <= c.today).sort((a, b) => cmpStr(a.reviewAt, b.reviewAt));
    reviewDue.forEach(t => used.add(t.id));
    const end = addDays(c.today, 7);
    const upcoming = live.filter(t => !used.has(t.id) && t.status === "next" && !t.cancelled && !isHeld(t, c, later)).map(t => ({ task: t, day: surfaceDate(t, c, later) }))
      .filter(x => x.day && x.day > c.today && x.day <= end).sort((a, b) => cmpStr(a.day, b.day));
    return { focus, queued, today, laterToday, next, reviewDue, upcoming, later };
  }
  const focusLimit = s => (s && s.focusLimit) || 5;

  /* ---------- review queues ---------- */
  /** Waiting follow-up due: review date (else start) has arrived, or the task has neither */
  function followUpDue(t, c) { const d = t.reviewAt || t.start; return !d || dateOf(d) <= c.today; }
  /** Someday/Waiting "Not due yet": a future review date (waiting also: future start) */
  function notDueYet(t, c) {
    if (t.status === "someday") return !!t.reviewAt && dateOf(t.reviewAt) > c.today;
    if (t.status === "waiting") return !followUpDue(t, c);
    return false;
  }
  /** Items to clarify: inbox + incubated someday items whose review date arrived ("Back to clarify") */
  function clarifyQueue(tasks, c) {
    const inbox = tasks.filter(t => isLive(t) && t.status === "inbox").sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const back = tasks.filter(t => isLive(t) && t.status === "someday" && t.incubated && t.reviewAt && dateOf(t.reviewAt) <= c.today);
    return inbox.concat(back);
  }
  /** Weekly review stale items: next/waiting untouched ≥ 14 days, excluding future review, future start, later-in-sequence */
  function staleItems(tasks, projects, c, days = 14) {
    const cutoff = c.now.getTime() - days * 864e5;
    const later = laterMap(projects, tasks);
    const staleTasks = tasks.filter(t => isLive(t) && (t.status === "next" || t.status === "waiting") && (t.updatedAt || t.createdAt || 0) < cutoff
      && !(t.reviewAt && dateOf(t.reviewAt) > c.today) && startPassed(t, c) && !later.has(t.id));
    const staleProjects = Object.values(projects || {}).filter(p => !p.deletedAt && p.status === "active" && !(p.reviewAt && dateOf(p.reviewAt) > c.today)).filter(p => {
      const last = Math.max(p.updatedAt || p.createdAt || 0, ...tasks.filter(t => t.projectId === p.id).map(t => t.updatedAt || t.createdAt || 0));
      return last < cutoff;
    });
    return { tasks: staleTasks, projects: staleProjects };
  }
  function projectHasNextAction(p, tasks) { return tasks.some(t => t.projectId === p.id && isLive(t) && t.status === "next" && !t.cancelled); }

  /* ---------- per-project review intervals (OmniFocus "review every") ---------- */
  const REVIEW_DEFAULT = { n: 1, unit: "week" };
  /** project.reviewEvery, else settings.reviewEvery, else every week. */
  function reviewInterval(p, settings) {
    const r = (p && p.reviewEvery) || (settings && settings.reviewEvery) || REVIEW_DEFAULT;
    return { n: Math.max(1, Math.floor(+r.n) || 1), unit: ["day", "week", "month"].includes(r.unit) ? r.unit : "week" };
  }
  /** Add a review interval (reviewEvery {n, unit}, normalised by reviewInterval) to a YYYY-MM-DD day; months clamp to
   * the target month's last day. */
  function addInterval(day, every) {
    const e = reviewInterval({ reviewEvery: every });
    if (e.unit === "day") return addDays(day, e.n);
    if (e.unit === "week") return addDays(day, 7 * e.n);
    const d = parseYmd(day); const dd = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + e.n);
    d.setDate(Math.min(dd, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return ymd(d);
  }
  /** Date "Mark reviewed" sets: today + the project's interval. */
  function nextReviewDate(p, c) { return addInterval(c.today, reviewInterval(p, c.settings)); }
  /** When a project's review is due: its reviewAt, else one interval after it was created. */
  function reviewDueDate(p, c) {
    if (p.reviewAt) return dateOf(p.reviewAt);
    return p.createdAt ? addInterval(ymd(new Date(p.createdAt)), reviewInterval(p, c.settings)) : c.today;
  }
  /** Projects due for review (active, on hold or someday; not archived or trashed), earliest first. */
  function projectsDueForReview(projects, c) {
    return Object.values(projects || {}).filter(p => !p.deletedAt && !p.inbox && ["active", "waiting", "someday"].includes(p.status || "active") && reviewDueDate(p, c) <= c.today)
      .sort((a, b) => cmpStr(reviewDueDate(a, c), reviewDueDate(b, c)) || cmpStr(a.name, b.name));
  }

  /* ---------- status/date edit rules (Mindwtr "Dates vs. Status") ---------- */
  /** Apply implicit rules after an edit. `explicitStatus` = the user chose status in this edit. Mutates and returns `t`. */
  function applyEditRules(prev, t, explicitStatus) {
    if (!explicitStatus) {
      if (t.status === "inbox" && t.start && (!prev || !prev.start || prev.start !== t.start)) t.status = "next";
      if (t.status === "inbox" && t.focused && !(prev && prev.focused)) t.status = "next";
    }
    if (t.status === "inbox" && prev && prev.status !== "inbox") t.focused = false;
    if (t.status === "reference") t.focused = false;
    if (prev && prev.due && t.due && dateOf(t.due) > dateOf(prev.due)) t.pushCount = (t.pushCount || 0) + 1;
    if (t.relStart && t.due && (!prev || prev.due !== t.due || JSON.stringify(prev.relStart) !== JSON.stringify(t.relStart))) t.start = computeRelStart(t.due, t.relStart);
    if (t.status === "someday" && !t.reviewAt) t.incubated = false;
    return t;
  }
  /** The start date implied by a relative start rel {amount, unit} before due (positive amounts count as 0): a
   * date-only shift for whole days on a date-only due, else a time (date-only dues count from 09:00). */
  function computeRelStart(due, rel) {
    const mult = { minute: 1, hour: 60, day: 1440, week: 10080 }[rel.unit] || 1440;
    const mins = Math.min(0, rel.amount || 0) * mult;
    if (!hasTime(due) && mins % 1440 === 0) return addDays(due, mins / 1440);
    const base = hasTime(due) ? due : due + "T09:00";
    return shiftStr(base, mins);
  }

  /* ---------- completion & recurrence ---------- */
  /**
   * Complete a task. Returns {task (updated original), next (new instance or null), ended}.
   * Mindwtr semantics: one live instance; completing creates the next copy.
   */
  function complete(t, { now, newId, completedAt }) {
    const at = completedAt || now;
    const done = Object.assign({}, t, { prevStatus: t.status, status: "done", completedAt: at.getTime(), focused: false, percent: 100, updatedAt: now.getTime() });
    if (t.recurrence && t.recurrence.paused) return { task: done, next: null, ended: false, paused: true }; // paused series: no successor
    if (!t.recurrence || typeof Recur === "undefined") return { task: done, next: null, ended: false };
    // Repeat modes (js/tasks/repeat-modes.js): "byDate" (Super Productivity) adds each instance on its date whether or not the
    // previous one is done, so completing adds nothing; "inPlace" (Vikunja) moves this same task's dates forward.
    if (t.recurrence.mode === "byDate") return { task: done, next: null, ended: false, byDate: true };
    const r = Recur.next(t, { now, completedAt: at });
    if (!r || r.ended) return { task: done, next: null, ended: true };
    if (t.recurrence.mode === "inPlace") return { task: advanceInPlace(t, r, now, at, newId), next: null, ended: false, inPlace: true };
    return { task: done, next: buildNext(t, r, now, newId), ended: false };
  }
  /** Vikunja repeat: the same task (same id, comments, relations, history) stays open with its dates moved to the next
   *  occurrence; reminders, checklist and start move like a new instance would. lastDoneAt / doneCount record it. */
  function advanceInPlace(t, r, now, at, newId) {
    const nx = buildNext(t, r, now, newId);
    return Object.assign({}, nx, { id: t.id, status: OPEN.has(t.status) ? t.status : "next", createdAt: t.createdAt, copiedFrom: t.copiedFrom || undefined,
      relations: t.relations || [], comments: t.comments || [], timeSpent: t.timeSpent || 0, myDay: null, lastDoneAt: at.getTime(), doneCount: (t.doneCount || 0) + 1 });
  }
  /** The next live instance of a series from a Recur result `r` (dates, occurrence, reset checklist, shifted reminders and planned day). */
  function buildNext(t, r, now, newId) {
    const anchorOld = t.due || t.start || t.reviewAt;
    const anchorNew = r.due || r.start || r.reviewAt;
    const delta = anchorOld && anchorNew ? minutesBetween(anchorOld, anchorNew) : null;
    const reset = t.taskMode === "list" || t.recurrence.resetChecklist !== false;
    const next = Object.assign({}, t, {
      id: newId(), status: t.status === "waiting" ? "waiting" : (t.status === "inbox" ? "inbox" : "next"),
      start: r.start || null, due: r.due || null, end: r.end || null, reviewAt: r.reviewAt || null,
      recurrence: Object.assign({}, t.recurrence, { occurrence: r.occurrence }, r.anchorDay ? { anchorDay: r.anchorDay } : {}),
      steps: (t.steps || []).map(s => Object.assign({}, s, { done: reset ? false : s.done })),
      reminders: (t.reminders || []).map(x => x.type === "abs" && delta != null ? Object.assign({}, x, { id: newId(), at: shiftStr(x.at, delta) }) : Object.assign({}, x, { id: newId() })),
      firedKeys: {}, calEvents: {}, focused: false, myDay: null, completedAt: null, archivedAt: null, percent: 0, pushCount: 0, timeSpent: 0,
      createdAt: now.getTime(), updatedAt: now.getTime(), copiedFrom: t.id, relations: [], comments: [],
    });
    if (next.relStart && next.due) next.start = computeRelStart(next.due, next.relStart);
    // The planned day ("I plan to do it on") moves by the same step as the series' anchor (Taskwarrior scheduled moves with due).
    if (t.planned && delta != null) next.planned = hasTime(anchorOld) ? shiftStr(t.planned, delta) : addDays(t.planned, Math.round(delta / 1440));
    return next;
  }
  /**
   * Resume a paused series whose last instance was completed: the next occurrence on or after today.
   * Missed occurrences are not backfilled. Returns the new instance or null (series ended / no rule).
   */
  function resumeNext(t, { now, newId }) {
    if (!t.recurrence || typeof Recur === "undefined") return null;
    const today = ymd(now);
    let cur = Object.assign({}, t, { recurrence: Object.assign({}, t.recurrence, { paused: false }), status: t.prevStatus && OPEN.has(t.prevStatus) ? t.prevStatus : "next" });
    for (let i = 0; i < 1000; i++) {
      const r = Recur.next(cur, { now, completedAt: now });
      if (!r || r.ended) return null;
      const nx = buildNext(cur, r, now, newId);
      const a = nx.due || nx.start || nx.reviewAt;
      if (!a || dateOf(a) >= today) return nx;
      cur = nx;
    }
    return null;
  }
  /**
   * OmniFocus availability modes for a project's tasks. mode: "available" (actionable now), "remaining" (every open
   * task, including deferred, blocked and later-in-sequence ones), "first" (the first available task of each project),
   * "all" (also completed). Returns the filtered list (input order kept).
   */
  function availabilityFilter(list, mode, c, later, projects) {
    if (mode === "all") return list.filter(isLive);
    if (mode === "remaining") return list.filter(t => isOpen(t) && t.status !== "reference");
    const avail = list.filter(t => isAvailable(t, c, later));
    if (mode !== "first") return avail;
    const seen = new Set(); const order = {};
    Object.values(projects || {}).forEach(p => orderedSteps(p, list).forEach((t, i) => { order[t.id] = i; }));
    const sorted = avail.slice().sort((a, b) => (order[a.id] ?? 1e9) - (order[b.id] ?? 1e9));
    const keep = new Set(sorted.filter(t => { const k = t.projectId || "__single:" + t.id; if (seen.has(k)) return false; seen.add(k); return true; }).map(t => t.id));
    return avail.filter(t => keep.has(t.id));
  }
  /**
   * Repeating projects (Things): dates for the next copy of a project whose `recurrence` rule fires on completion.
   * Uses the project's start/due like a task's dates. Returns {start, due, occurrence, delta (minutes, or null when
   * the project had no dates), ended} or null when the project does not repeat.
   */
  function projectNextDates(p, { now, completedAt }) {
    if (!p || !p.recurrence || typeof Recur === "undefined") return null;
    const pseudo = { start: p.start || null, due: p.due || null, end: null, reviewAt: null, recurrence: p.recurrence };
    const r = Recur.next(pseudo, { now, completedAt: completedAt || now });
    if (!r || r.ended) return { ended: true, start: null, due: null, occurrence: null, delta: null };
    const a = p.due || p.start; const b = r.due || r.start;
    return { ended: false, start: r.start || null, due: r.due || null, occurrence: r.occurrence, delta: a && b ? minutesBetween(a, b) : null, anchorDay: r.anchorDay };
  }
  /**
   * Detach the current occurrence (Super Productivity "separate task for this date"): it becomes a one-off
   * task and the series moves on to the following occurrence. Returns {task, next|null}.
   */
  function detachOccurrence(t, { now, newId }) {
    if (!t.recurrence || typeof Recur === "undefined") return null;
    const r = Recur.skip(t, { now });
    const next = r && !r.ended ? Object.assign(buildNext(t, r, now, newId), { status: OPEN.has(t.status) ? t.status : "next" }) : null;
    const task = Object.assign({}, t, { recurrence: null, detachedFrom: next ? next.id : null, updatedAt: now.getTime() });
    return { task, next };
  }
  /** A reopened copy of task t: its previous open status (else next), completion, archive and cancelled cleared, 100%
   * progress reset to 0. */
  function reopen(t, now) {
    return Object.assign({}, t, { status: t.prevStatus && OPEN.has(t.prevStatus) ? t.prevStatus : "next", completedAt: null, archivedAt: null, cancelled: false, percent: t.percent === 100 ? 0 : t.percent, updatedAt: now.getTime() });
  }

  /* ---------- lifecycle (archive / trash) ---------- */
  /**
   * settings: autoArchiveDays (default 7; null = never), trashDays (default 90, Mindwtr), archiveRetentionDays (null = never)
   * Returns {archive: [ids], purge: [ids]} for tasks; {purgeProjects: [ids]} for trashed projects.
   */
  function lifecycle(tasks, projects, now, s = {}) {
    const day = 864e5; const t0 = now.getTime();
    const auto = s.autoArchiveDays === undefined ? 7 : s.autoArchiveDays;
    const trash = s.trashDays || 90;
    const ret = s.archiveRetentionDays || null;
    const archive = auto == null ? [] : tasks.filter(t => isLive(t) && t.status === "done" && t.completedAt && t0 - t.completedAt >= auto * day).map(t => t.id);
    const purge = tasks.filter(t => (t.deletedAt && t0 - t.deletedAt >= trash * day) || (ret && !t.deletedAt && t.status === "archived" && t.archivedAt && t0 - t.archivedAt >= ret * day)).map(t => t.id);
    const purgeProjects = Object.values(projects || {}).filter(p => p.deletedAt && t0 - p.deletedAt >= trash * day).map(p => p.id);
    return { archive, purge, purgeProjects };
  }
  function trashDaysLeft(deletedAt, now, s = {}) { return Math.max(0, (s.trashDays || 90) - Math.floor((now.getTime() - deletedAt) / 864e5)); }

  /* ---------- relations (Vikunja kinds with automatic inverses) ---------- */
  const RELATIONS = {
    subtask: { inverse: "parenttask", label: "Subtask" }, parenttask: { inverse: "subtask", label: "Parent task" },
    related: { inverse: "related", label: "Related" },
    duplicateof: { inverse: "duplicates", label: "Duplicate of" }, duplicates: { inverse: "duplicateof", label: "Duplicates" },
    blocking: { inverse: "blocked", label: "Blocking" }, blocked: { inverse: "blocking", label: "Blocked by" },
    precedes: { inverse: "follows", label: "Precedes" }, follows: { inverse: "precedes", label: "Follows" },
    copiedfrom: { inverse: "copiedto", label: "Copied from" }, copiedto: { inverse: "copiedfrom", label: "Copied to" },
  };
  /** Returns [updatedA, updatedB] with the relation and its inverse added (idempotent). */
  function relate(a, b, kind) {
    if (!RELATIONS[kind] || a.id === b.id) return [a, b];
    const inv = RELATIONS[kind].inverse;
    const add = (t, k, other) => { const rel = (t.relations || []).filter(r => !(r.taskId === other && r.kind === k)); rel.push({ kind: k, taskId: other }); return Object.assign({}, t, { relations: rel }); };
    return [add(a, kind, b.id), add(b, inv, a.id)];
  }
  /** Remove the relation of kind from a to b and its inverse from b to a; returns the two updated copies [a, b]. */
  function unrelate(a, b, kind) {
    const inv = RELATIONS[kind] ? RELATIONS[kind].inverse : kind;
    const rm = (t, k, other) => Object.assign({}, t, { relations: (t.relations || []).filter(r => !(r.taskId === other && r.kind === k)) });
    return [rm(a, kind, b.id), rm(b, inv, a.id)];
  }
  /** Blocked = has an open "blocked" relation to a task that is not done */
  function isBlocked(t, byId) { return (t.relations || []).some(r => r.kind === "blocked" && byId[r.taskId] && isOpen(byId[r.taskId])); }

  /* ---------- duplicate ---------- */
  /** Vikunja duplicate: keep dates/repeat/priority/progress/colour/reminders/labels/attachments; drop comments/relations; add copiedfrom. */
  function duplicateTask(t, now, newId) {
    const copy = Object.assign({}, JSON.parse(JSON.stringify(t)), { id: newId(), createdAt: now.getTime(), updatedAt: now.getTime(), comments: [], relations: [], firedKeys: {}, calEvents: {}, focused: false });
    if (isDone(t)) { copy.status = "inbox"; copy.completedAt = null; copy.archivedAt = null; copy.percent = 0; } // Mindwtr: done source → copy in Inbox
    copy.reminders = (copy.reminders || []).map(r => Object.assign({}, r, { id: newId() }));
    // Mindwtr: file attachments stay with the original (link-type ones are kept); checklist items get fresh ids (w7d A21)
    copy.attachments = (copy.attachments || []).filter(a => a && a.kind === "link");
    copy.steps = (copy.steps || []).map(s => Object.assign({}, s, { id: newId() }));
    const [c2, src] = relate(copy, t, "copiedfrom");
    return { copy: c2, source: src };
  }

  /* ---------- nested subtasks (subtask / parenttask relations) ---------- */
  /** Parent id (first live "parenttask" relation), or null. */
  function parentOf(t, byId) { const r = (t.relations || []).find(x => x.kind === "parenttask" && byId[x.taskId] && isLive(byId[x.taskId])); return r ? r.taskId : null; }
  /** Live child tasks in relation order. */
  function childrenOf(t, byId) {
    const seen = new Set();
    return (t.relations || []).filter(x => x.kind === "subtask").map(x => byId[x.taskId]).filter(c => c && isLive(c) && !seen.has(c.id) && seen.add(c.id));
  }
  /** Ancestors nearest first (cycle-safe). */
  function ancestorsOf(t, byId) { const out = []; const seen = new Set([t.id]); let p = parentOf(t, byId); while (p && !seen.has(p)) { seen.add(p); out.push(byId[p]); p = parentOf(byId[p], byId); } return out; }
  /** Ids of the task and all its descendants (cycle-safe, breadth first). */
  function subtreeIds(rootId, byId) {
    const out = [rootId]; const seen = new Set(out);
    for (let i = 0; i < out.length; i++) childrenOf(byId[out[i]], byId).forEach(c => { if (!seen.has(c.id)) { seen.add(c.id); out.push(c.id); } });
    return out;
  }
  /**
   * Nest a flat list for display. A task whose parent is also in `list` is rendered under it (list order is kept
   * among siblings); others stay top level with `crumb` = ancestor titles (outermost first) when they have a parent.
   * opts.collapsed: {id: true} hides that task's children; opts.hideDone hides completed subtasks.
   * Returns [{task, depth, parentId, crumb, kids (visible child count), collapsed}].
   */
  function nestTasks(list, byId, opts = {}) {
    const inList = new Map(list.map((t, i) => [t.id, i]));
    const col = opts.collapsed || {};
    const kidsOf = new Map(); const tops = [];
    list.forEach(t => {
      const anc = ancestorsOf(t, byId); const pid = anc.length ? anc[0].id : null;
      if (pid && inList.has(pid) && !anc.some(a => a.id === t.id)) { if (!kidsOf.has(pid)) kidsOf.set(pid, []); kidsOf.get(pid).push(t); }
      else tops.push({ t, crumb: anc.length ? anc.slice(0, 3).reverse().map(a => a.title || "") : null });
    });
    const out = []; const emitted = new Set();
    const visibleKids = id => (kidsOf.get(id) || []).filter(k => !(opts.hideDone && isDone(k)));
    const walk = (t, depth, parentId, crumb) => {
      if (emitted.has(t.id)) return; emitted.add(t.id);
      const kids = visibleKids(t.id); const collapsed = !!col[t.id] && kids.length > 0;
      out.push({ task: t, depth, parentId, crumb, kids: kids.length, collapsed });
      if (!collapsed) kids.forEach(k => walk(k, depth + 1, t.id, null));
    };
    tops.forEach(x => walk(x.t, 0, null, x.crumb));
    list.forEach(t => { if (!emitted.has(t.id) && !(opts.hideDone && isDone(t))) { const hidden = ancestorsOf(t, byId).some(a => col[a.id]); if (!hidden) walk(t, 0, null, null); } }); // cycle leftovers
    return out;
  }
  /**
   * Duplicate a task with all its subtasks. Relations inside the subtree are remapped to the copies; a copied
   * subtask stays under the original's parent. Returns {root, copies, sources, parent|null} (updated objects to save).
   */
  function duplicateTree(rootId, byId, now, newId) {
    const ids = subtreeIds(rootId, byId); const map = {}; const copies = {}; const sources = {};
    ids.forEach(id => { const { copy, source } = duplicateTask(byId[id], now, newId); map[id] = copy.id; copies[id] = copy; sources[id] = source; });
    const rootStatus = copies[rootId].status;
    ids.forEach(id => {
      if (id !== rootId && isDone(byId[id])) Object.assign(copies[id], { status: OPEN.has(rootStatus) ? rootStatus : "next", completedAt: null, archivedAt: null, percent: 0 });
      (byId[id].relations || []).forEach(r => { if (map[r.taskId] && r.kind !== "copiedfrom" && r.kind !== "copiedto") copies[id].relations.push({ kind: r.kind, taskId: map[r.taskId] }); });
    });
    let parent = null; const pid = parentOf(byId[rootId], byId);
    if (pid && !map[pid]) { const [c, p] = relate(copies[rootId], byId[pid], "parenttask"); copies[rootId] = c; parent = p; }
    return { root: copies[rootId], copies: ids.map(id => copies[id]), sources: ids.map(id => sources[id]), parent };
  }

  /* ---------- v1 → v2 migration ---------- */
  const PRIO_V1 = { 1: 4, 2: 3, 3: 2, 4: 0 };
  /** Migrate a v1 task to schema 2 (a v2 task is returned as is): due time folded into due, labels → tags, priority
   * mapped, waitingOn → assignee, repeat → recurrence, remindAt → reminders (with fired keys and calendar ids), focus
   * minutes into timeSpent, plus defaults for the new fields. Returns a copy. */
  function migrateTask(t) {
    if (t.v === 2) return t;
    const n = Object.assign({}, t);
    n.v = 2;
    if (t.dueTime && t.due) n.due = `${t.due}T${t.dueTime}`;
    delete n.dueTime;
    n.tags = t.tags || t.labels || []; delete n.labels;
    n.priority = PRIO_V1[t.priority] ?? 0;
    n.assignee = t.assignee || t.waitingOn || ""; delete n.waitingOn;
    if (t.repeat && !t.recurrence) {
      const u = t.repeat.unit;
      n.recurrence = u === "weekday" ? { freq: "week", interval: 1, byDay: [1, 2, 3, 4, 5], strategy: "strict", ends: { type: "never" } }
        : { freq: u, interval: t.repeat.every || 1, strategy: "strict", ends: { type: "never" } };
    }
    delete n.repeat;
    n.reminders = t.reminders || (t.remindAt ? [{ id: "r" + t.id, type: "abs", at: t.remindAt }] : []);
    n.firedKeys = t.firedKeys || (t.remindAt && t.remindFired ? { [`r${t.id}@${t.remindAt}`]: true } : {});
    n.calEvents = t.calEvents || (t.calEventId && t.remindAt ? { [`r${t.id}`]: t.calEventId } : {});
    delete n.remindAt; delete n.remindFired; delete n.calEventId;
    n.timeSpent = (t.timeSpent || 0) + (t.focusMin || 0); delete n.focusMin;
    n.energy = t.energy === "med" ? "medium" : (t.energy || null);
    if (n.myDay === undefined) n.myDay = null;
    n.relations = t.relations || []; n.comments = t.comments || []; n.links = t.links || [];
    n.taskMode = t.taskMode || "task";
    n.focused = !!t.focused;
    return n;
  }
  /** Migrate a v1 project to schema 2 (v2 returned as is): area name → areaId, done → archived with a completion time,
   * flow / sections / parent defaults, and the old buckets and view turned into the four default views. Returns a copy. */
  function migrateProject(p, areaIdByName) {
    if (p.v === 2) return p;
    const n = Object.assign({}, p, { v: 2 });
    n.areaId = p.areaId || (p.area ? areaIdByName[p.area.toLowerCase()] : null) || null; delete n.area;
    if (p.status === "done") { n.status = "archived"; n.completedAt = p.completedAt || p.updatedAt || Date.now(); }
    n.flow = p.flow || "parallel"; n.sections = p.sections || []; n.parentId = p.parentId || null;
    n.notes = p.notes || ""; n.reviewAt = p.reviewAt || null;
    const buckets = (p.buckets || ["To-Do", "Doing", "Done"]).map((name, i) => ({ id: "b" + i, name, limit: 0 }));
    if (!p.views) {
      n.views = [
        { id: "v-list", kind: "list", title: "List", filter: "done = false" },
        { id: "v-gantt", kind: "gantt", title: "Gantt", showUndated: false },
        { id: "v-table", kind: "table", title: "Table" },
        { id: "v-kanban", kind: "kanban", title: "Kanban", buckets, doneBucket: buckets[buckets.length - 1].id, defaultBucket: buckets[0].id },
      ];
      n.viewId = { list: "v-list", kanban: "v-kanban", table: "v-table", gantt: "v-gantt" }[p.view] || "v-list";
    }
    delete n.buckets; delete n.view;
    return n;
  }
  /** Migrates task bucket names (v1) into per-view bucket ids. Call after projects are migrated. */
  function migrateTaskBuckets(t, project) {
    if (!project || t.buckets) return t;
    const kv = (project.views || []).find(v => v.kind === "kanban");
    const n = Object.assign({}, t, { buckets: {} });
    if (kv && t.bucket) { const b = kv.buckets.find(x => x.name === t.bucket); if (b) n.buckets[kv.id] = b.id; }
    delete n.bucket;
    return n;
  }
  /** Migrate a whole v1 state {tasks, projects, settings}: areas created for project area names, labels → tagColors,
   * settings marked schema 2, every project and task migrated (task buckets after projects). newId makes area ids.
   * Returns the new state. */
  function migrateAll(state, newId) {
    const s = Object.assign({}, state.settings || {});
    const areas = s.areas || [];
    const byName = {}; areas.forEach(a => { byName[a.name.toLowerCase()] = a.id; });
    Object.values(state.projects || {}).forEach(p => { if (p.area && !byName[p.area.toLowerCase()]) { const a = { id: newId(), name: p.area, color: p.color || null }; areas.push(a); byName[p.area.toLowerCase()] = a.id; } });
    s.areas = areas;
    if (s.labels && !s.tagColors) { s.tagColors = {}; s.labels.forEach(l => { s.tagColors[l.name] = l.color; }); }
    delete s.labels;
    s.schema = 2;
    const projects = {}; Object.values(state.projects || {}).forEach(p => { const m = migrateProject(p, byName); projects[m.id] = m; });
    const tasks = {}; Object.values(state.tasks || {}).forEach(t => { const m = migrateTaskBuckets(migrateTask(t), projects[t.projectId]); tasks[m.id] = m; });
    return { tasks, projects, settings: s };
  }

  // Inbox mode (CONTRACT.md): the live system project of a workspace (project.inbox), else the Inbox is a status
  const wsKey = w => w || "default";
  const inboxId = ws => (wsKey(ws) === "default" ? "inbox" : "inbox-" + ws);
  /** The live Inbox project of workspace ws: the one at its usual id, else the first (by id) live inbox project of that
   * workspace; null when there is none. */
  function inboxProject(projects, ws) {
    const k = wsKey(ws), own = p => !!p && p.inbox === true && !p.deletedAt && wsKey(p.workspaceId) === k;
    const p = projects && projects[inboxId(ws)];
    return own(p) ? p : Object.values(projects || {}).filter(own).sort((a, b) => cmpStr(a.id, b.id))[0] || null;
  }
  const liveInbox = (projects, ws) => { const p = inboxProject(projects, ws); return p && p.status !== "archived" ? p : null; };

  // Layers around two exports (CONTRACT.md section 5; none in Node); calls in this file use the plain functions
  const viaLayers = (n, f) => function () { const L = globalThis.Layers; return L ? L.run(n, f, arguments, this) : f.apply(this, arguments); };
  return {
    pad, parseYmd, ymd, stamp, addDays, dateOf, hasTime, toDate, shiftStr, minutesBetween,
    isOpen, isLive, isDone, ctxOf, startPassed, startDayArrived,
    orderedSteps, laterInSequence, laterMap: viaLayers("engine:laterMap", laterMap), isAvailable, surfaceDate, laterInGroup, projectDeferredUntil, deferredByProject,
    eveningOn, isAnytime, availabilityFilter, projectNextDates, sortNext, sortToday, focusSections, focusLimit,
    followUpDue, notDueYet, clarifyQueue, staleItems, projectHasNextAction: viaLayers("engine:projectHasNextAction", projectHasNextAction),
    HELD_PROJECT, projectHeld, heldByProject, tagHeld, tagDropped, isHeld, plannedDay, plannedBy,
    reviewInterval, addInterval, nextReviewDate, reviewDueDate, projectsDueForReview,
    applyEditRules, computeRelStart, complete, buildNext, advanceInPlace, resumeNext, detachOccurrence, reopen, lifecycle, trashDaysLeft,
    RELATIONS, relate, unrelate, isBlocked, blockedIds, blockingIds, duplicateTask,
    parentOf, childrenOf, ancestorsOf, subtreeIds, nestTasks, duplicateTree,
    migrateTask, migrateProject, migrateTaskBuckets, migrateAll, inboxId, inboxProject, liveInbox,
  };
})();
if (typeof module !== "undefined") module.exports = Engine;
