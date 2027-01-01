/* The Planned (Earlier / Today / Tomorrow / This week / Later), All (by list) and Tomorrow smart lists (tt). Creates TTX,
 * the namespace of the tt features and their test hooks, and the "ttpages" Lazy group that holds their pages
 * (js/views/smart-list-pages.js).
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  /** @type {any} open namespace: other code adds members (window.TTX is any in app/types/globals.d.ts) */ const W = window.TTX = { opened: [], printed: 0, sounds: 0 }; // test hooks
  const openUrl = url => { W.opened.push(url); if (!W.noNav) { try { window.open(url, "_blank"); } catch (e) { /* the browser refused the window */ } } };
  const dayKey = t => (t.due ? dateOf(t.due) : t.planned ? dateOf(t.planned) : null);
  const weekStart = () => calWeekStart();
  const endOfWeek = d => { const dow = parseYmd(d).getDay(); return addDays(d, 6 - ((dow - weekStart() + 7) % 7)); };
  const shortDate = d => parseYmd(d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "tt-pomo": "time", "tt-lists": "general" });

  /* ======================================================================
     Smart lists: Planned, All, Tomorrow
     ====================================================================== */
  const openTasks = () => areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference");
  /** Open dated tasks in buckets for the Planned view: earlier, today, tomorrow, this week, later. */
  function plannedBuckets(T = today()) {
    const tom = addDays(T, 1), eow = endOfWeek(T);
    const b = { earlier: [], today: [], tomorrow: [], week: [], later: [] };
    openTasks().forEach(t => { const d = dayKey(t); if (!d) return; (d < T ? b.earlier : d === T ? b.today : d === tom ? b.tomorrow : d <= eow ? b.week : b.later).push(t); });
    const byDate = (a, c) => (dayKey(a) || "").localeCompare(dayKey(c) || "") || (a.due || "").localeCompare(c.due || "") || byDefault(a, c);
    Object.values(b).forEach(l => l.sort(byDate));
    return b;
  }
  W.plannedBuckets = plannedBuckets;
  /** Tasks due, planned or starting tomorrow (references left out), area filter applied. */
  const tomorrowTasks = (T = today()) => { const d = addDays(T, 1); return areaFiltered(all()).filter(t => t.status !== "reference" && [t.due, t.planned, t.start].some(x => x && dateOf(x) === d)); };
  NAV_EXTRA.push({ group: "more", route: "tomorrow", label: TT("navTomorrow", "Tomorrow"), icon: "upcoming", count: () => tomorrowTasks().filter(isOpen).length || "" });
  NAV_EXTRA.push({ group: "more", route: "planned", label: TT("navPlanned", "Planned"), icon: "cal", count: /** @type {any} "" hides the count */ (() => { const b = plannedBuckets(); return b.earlier.length + b.today.length + b.tomorrow.length + b.week.length + b.later.length || ""; }) });
  NAV_EXTRA.push({ group: "more", route: "all", label: TT("navAll", "All"), icon: "list", count: () => openTasks().length || "" });
  NAV_EXTRA.push({ group: "more", route: "countdowns", label: TT("navCountdowns", "Countdowns"), icon: "hourglass" });
  NAV_EXTRA.push({ group: "more", route: "focus-stats", label: TT("navFocusStats", "Focus stats"), icon: "chart" });
  if (typeof NAV_EXTRAS_ORDER !== "undefined") { const i = NAV_EXTRAS_ORDER.indexOf("upcoming"); NAV_EXTRAS_ORDER.splice(i < 0 ? NAV_EXTRAS_ORDER.length : i + 1, 0, "tomorrow", "planned", "all"); }
  ROUTES.push(route => {
    if (route === "planned") return { kind: "tt-planned", title: TT("plannedTitle", "Planned"), sub: TT("plannedSub", "Tasks with a date, from overdue to later."), toolbar: undefined, get defaults() { return { due: today(), status: "next" }; }, placeholder: TT("plannedPh", "Add a task due today") };
    if (route === "all") return { kind: "tt-all", title: TT("allTitle", "All"), sub: TT("allSub", "Every open task, grouped by list."), defaults: { status: "inbox" }, placeholder: TT("allPh", "Add a task") };
    if (route === "tomorrow") return { kind: "tt-tomorrow", title: TT("tomorrowTitle", "Tomorrow"), sub: parseYmd(addDays(today(), 1)).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }), get defaults() { return { due: addDays(today(), 1), status: "next" }; }, placeholder: TT("tomorrowPh", "Add a task for tomorrow") };
    return null;
  });
  /* The Planned / Tomorrow / All and Countdowns pages, the habit month calendar, focus-record notes, Reschedule all overdue,
     the natural-language date field, step promotion, print and e-mail a list: js/views/smart-list-pages.js (no switch;
     loaded when the browser is idle, or on first use through these stubs). Everything that decorates other pages stays here. */
  Lazy.group("ttpages", { files: ["js/views/smart-list-pages.js"], eager: "idle", eagerWhen: s => ["planned", "all", "tomorrow", "countdowns"].includes(s.homeRoute), kb: 13, area: "tasks" }); // eagerWhen: one of its pages is the start page
  Lazy.act("ttpages", "step-promote", "form:tt-cd-add", "tt-cd-del", "tt-hcal", "tt-hmon", "tt-hday", "tt-fs-range", "tt-fnote", "form:tt-fnote", "tt-resched", "tt-resched-go", "form:tt-resched", "tt-nldate", "tt-print", "tt-mail");
  Lazy.body("ttpages", "tt-planned");
  Lazy.body("ttpages", "tt-tomorrow");
  Lazy.body("ttpages", "tt-all");
  Lazy.body("ttpages", "tt-countdowns");

  TTX._h = Object.assign(TTX._h || {}, { TT, W, dayKey, openTasks, openUrl, plannedBuckets, shortDate, tomorrowTasks, weekStart });
})();
