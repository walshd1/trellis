/* Trellis ↔ Todoist / Microsoft To Do / TickTick gap closers (clean-room: behaviour from the tools' public help and
 * general knowledge only, no code copied; docs/benchmarks/FULL-TODOIST.md, FULL-MSTODO.md, FULL-TICKTICK.md).
 *   1. Todoist filters: section names for /Section, comma-separated lists shown as one group per part (saved filters
 *      and search). The query atoms themselves live in js/core/parse.js (todoistAtom, splitLists).
 *   2. Smart lists: Planned (Earlier / Today / Tomorrow / This week / Later), All (by list), Tomorrow.
 *   3. Calendar Year view (#calendar-year-<date>): twelve months with a dot per busy day; a day opens Day view.
 *   4. Drag tasks onto My Day / Important in the sidebar; promote a checklist step to a task.
 *   5. TickTick: countdowns (days until / since a date, yearly repeat), habit sections, habit month calendar with
 *      stats and back-filling past days, focus statistics (charts, per-task split, notes on focus records),
 *      Pomodoro long break / interval / auto-start, ambient noise during focus, estimated pomodoros per task.
 *   6. Smaller rows: Reschedule all overdue (Today), drag between days in Upcoming, completion sound, auto-add tasks
 *      due today to My Day, hide empty smart lists, reverse sort, print and email a list, ticktick quick-add hints.
 * Loaded after js/views/view-options.js; plugs in through ROUTES / BODY / ACT / AFTER / NAV_EXTRA / SETTINGS_SECTIONS /
 * COMPLETE_HOOKS / SWEEP_HOOKS and a few wrappers, so other modules keep working when this file is absent.
 * Loads at start-up (an index.html script), main global TTX.
 * ACT handlers: tt-yday, step-promote, form:tt-cd-add, tt-cd-del, tt-hcal, tt-hmon, tt-hday, tt-fs-range, tt-fnote,
 *   form:tt-fnote, tt-pomo-set, tt-pomos, tt-resched, tt-resched-go, form:tt-resched, tt-nldate, tt-srep, tt-set,
 *   tt-rev, tt-print, tt-mail. Registers: ROUTES ×4, AFTER ×3, NAV_EXTRA ×5, DRAWER_SECTIONS ×3, ROW_META,
 *   SETTINGS_SECTIONS ×2, COMPLETE_HOOKS ×2, SWEEP_HOOKS ×2, SIDE_AFTER, DROP_TARGETS, BODY ×5, Hooks: pomo:finish,
 *   pomo:finished, task:beforeComplete, Pipes: cal:title, tasks:sort, toolbar:html, Layers: filter:compile,
 *   filter:search, body:savedfilter, body:search, body:calendar, act:tc-nav, body:habits, act:sp-c-new,
 *   act:sp-c-edit, act:form:sp-c-save, Layer points: act:tt-yday, body:tt-focus, settings:tt-pomo.html, act:tt-srep.
 *   Settings written: autoMyDayLog (not in SYNC_KEYS), countdowns, counters, metrics, pomo (not in SYNC_KEYS).
 *   Stored: layout sortRev. Strings: tt.*. Routes: planned, all, tomorrow, myday, countdowns, focus-stats, focus.
 * Tests: fixes-data.smoke.js, globals.smoke.js, todo-tt.smoke.js.
 */
"use strict";
(function () {
  const TT = (k, fb, v) => (typeof LX === "function" ? LX("tt." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = window.TTX = { opened: [], printed: 0, sounds: 0 }; // test hooks
  const openUrl = url => { W.opened.push(url); if (!W.noNav) { try { window.open(url, "_blank"); } catch (e) {} } };
  const dayKey = t => (t.due ? dateOf(t.due) : t.planned ? dateOf(t.planned) : null);
  const weekStart = () => (S.settings.weekStart === 0 ? 0 : 1);
  const endOfWeek = d => { const dow = parseYmd(d).getDay(); return addDays(d, 6 - ((dow - weekStart() + 7) % 7)); };
  const plural = (n, one, many) => (typeof I7p === "function" ? I7p(n, one, many) : `${n} ${n === 1 ? one : many}`);
  const shortDate = d => parseYmd(d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "tt-pomo": "time", "tt-lists": "general" });

  /* ======================================================================
     1. Todoist filters: section names and comma-separated lists
     ====================================================================== */
  const secMap = () => { const m = {}; Object.values(S.projects).forEach(p => (p.sections || []).forEach(x => { if (x && x.id) m[x.id] = x.title || x.name || ""; })); return m; };
  ["compile", "search"].forEach(k => Layers.add("filter:" + k, (a, inner) => inner([a[0], Object.assign({ sections: secMap() }, a[1] || {})])));
  /** The parts of a multi-part search ("a, b": compileSearchQuery or compileFilter); null for a single query or one that doesn't compile. */
  const partsOf = q => { try { const c = typeof compileSearchQuery === "function" ? compileSearchQuery(q) : compileFilter(q); return c && c.parts && c.parts.length > 1 ? c.parts : null; } catch (e) { return null; } };
  /** One group per query part, each listing the matching tasks (narrowed by the view's own filter when it compiles). */
  function partsHTML(parts, key, viewFilter) {
    let pool = Object.values(S.tasks).filter(t => !t.deletedAt);
    if (viewFilter) { try { const vf = compileFilter(viewFilter); if (!(vf.errors || []).length) pool = pool.filter(vf.test); } catch (e) {} }
    return parts.map((p, i) => groupHTML(`<span class="mono">${esc(p.query)}</span>`, pool.filter(p.test).sort(byDefault), { key: `${key}-${i}`, always: true, emptyText: esc(TT("partEmpty", "Nothing matches this part.")), rowOpts: { showStatus: true } })).join("");
  }
  Layers.add("body:savedfilter", (a, inner) => {
    const m = a[0]; const f = (S.settings.filters || []).find(x => x.id === m.fid);
    const v = f && (f.views || []).find(x => x.id === f.viewId);
    const parts = f && (!v || v.kind === "list") && viewSort("filter-" + f.id) === "default" && viewGroup("filter-" + f.id) === "default" ? partsOf(f.query) : null;
    if (!parts) return inner([m]);
    return `<div class="pv pv-list tt-parts">${partsHTML(parts, "ttp-" + f.id, v && v.filter)}</div>`;
  });
  Layers.add("body:search", (a, inner) => {
    const q = S.search; const parts = q ? partsOf(q) : null;
    if (!parts) return inner(a);
    const n = new Set(); const pool = Object.values(S.tasks).filter(t => !t.deletedAt); parts.forEach(p => pool.filter(p.test).forEach(t => n.add(t.id)));
    return `<div class="filters search-sub"><span class="sub muted">${esc(TT("partsCount", "{count} results in {lists} lists for", { count: n.size, lists: parts.length }))} <span class="mono">${esc(q)}</span></span><button class="btn sm" data-act="save-search">${ic("filter")}${esc(TT("saveFilter", "Save as filter"))}</button></div>` + partsHTML(parts, "ttps");
  });

  /* ======================================================================
     2. Smart lists: Planned, All, Tomorrow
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
  NAV_EXTRA.push({ group: "more", route: "planned", label: TT("navPlanned", "Planned"), icon: "cal", count: () => { const b = plannedBuckets(); return b.earlier.length + b.today.length + b.tomorrow.length + b.week.length + b.later.length || ""; } });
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
  BODY["tt-planned"] = () => {
    const T = today(), b = plannedBuckets(T);
    const labels = [["earlier", TT("bEarlier", "Earlier"), "overdue"], ["today", TT("bToday", "Today"), ""], ["tomorrow", TT("bTomorrow", "Tomorrow"), ""], ["week", TT("bWeek", "This week"), ""], ["later", TT("bLater", "Later"), ""]];
    const h = labels.map(([k, l, cls]) => groupHTML(esc(l), b[k], { key: "ttpl-" + k, cls: "tt-b-" + k + (cls ? " " + cls : ""), rowOpts: { showStatus: true } })).join("");
    return (h || emptyHTML("cal", esc(TT("plannedEmpty", "Nothing planned")), esc(TT("plannedEmptyText", "Tasks with a due or planned date show here, grouped from overdue to later.")))) + onboarding();
  };
  BODY["tt-tomorrow"] = () => {
    const ts = tomorrowTasks(); const open = ts.filter(isOpen).sort(byDefault), done = ts.filter(t => !isOpen(t));
    return (open.length ? listHTML(open, { showStatus: true }) : emptyHTML("upcoming", esc(TT("tomorrowEmpty", "Nothing for tomorrow yet")), esc(TT("tomorrowEmptyText", "Tasks due, planned or starting tomorrow show here.")))) + doneToggle("tt-tomorrow", done);
  };
  BODY["tt-all"] = () => {
    const ts = openTasks(); if (!ts.length) return emptyHTML("list", esc(TT("allEmpty", "No open tasks")), esc(TT("allEmptyText", "Everything is done. Add a task above.")));
    const groups = new Map(); groups.set("", []);
    ts.forEach(t => { const k = t.projectId && S.projects[t.projectId] && !S.projects[t.projectId].deletedAt ? t.projectId : ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    const keys = [...groups.keys()].sort((a, c) => (a === "" ? -1 : c === "" ? 1 : S.projects[a].name.localeCompare(S.projects[c].name)));
    const done = areaFiltered(all()).filter(t => !isOpen(t) && t.status !== "reference" && !t.deletedAt);
    return keys.map(k => groupHTML(k ? `${ic("folder")} ${esc(S.projects[k].name)}` : `${ic("inbox")} ${esc(TT("allNoList", "No project"))}`, groups.get(k).sort(byDefault), { key: "ttall-" + (k || "none"), rowOpts: { noProject: !!k, showStatus: true } })).join("") + doneToggle("tt-all", done);
  };

  /* ======================================================================
     3. Calendar: Year view
     ====================================================================== */
  if (typeof CAL_MODES !== "undefined" && !CAL_MODES.some(x => x[0] === "year")) CAL_MODES.push(["year", TT("calYear", "Year")]);
  ROUTES.push(route => {
    const m = /^calendar-year(?:-(\d{4}-\d{2}-\d{2}))?$/.exec(route || ""); if (!m) return null;
    if (W.yearApplied !== route) { W.yearApplied = route; S.ui.calMode = "year"; if (m[1]) S.ui.calDay = m[1]; }
    return routeMeta("calendar");
  });
  /** Tasks per day of year y ({day: count}) from the calendar's items, each task once per day, repeat ghosts left out. */
  function yearCounts(y) {
    const lo = `${y}-01-01`, hi = `${y}-12-31`, c = {};
    const items = typeof calItems === "function" ? calItems(lo, hi) : [];
    const seen = new Set(); items.forEach(i => { const k = i.day + "|" + i.id; if (seen.has(k) || i.ghost) return; seen.add(k); c[i.day] = (c[i.day] || 0) + 1; });
    return c;
  }
  /** The calendar's year mode: twelve month grids with each day's task count shaded, today marked; a day opens the day view. */
  function yearHTML() {
    const d = calDay(), y = parseYmd(d).getFullYear(), T = today(), c = yearCounts(y), ws = weekStart();
    const wd = Array.from({ length: 7 }, (_, i) => parseYmd(addDays("2026-11-15", (i + ws) % 7)).toLocaleDateString(undefined, { weekday: "narrow" })); // 2026-11-15 is a Sunday
    let h = `<div class="tt-year" role="grid" aria-label="${esc(String(y))}">`;
    for (let mo = 0; mo < 12; mo++) {
      const first = new Date(y, mo, 1), n = new Date(y, mo + 1, 0).getDate(), lead = (first.getDay() - ws + 7) % 7;
      h += `<section class="tt-ym"><h3>${esc(first.toLocaleDateString(undefined, { month: "long" }))}</h3><div class="tt-yg">${wd.map(x => `<span class="tt-ywd" aria-hidden="true">${esc(x)}</span>`).join("")}${"<span></span>".repeat(lead)}`;
      for (let day = 1; day <= n; day++) {
        const k = ymd(new Date(y, mo, day)), cnt = c[k] || 0, lvl = cnt ? Math.min(3, cnt) : 0;
        h += `<button type="button" class="tt-yd ${k === T ? "today" : ""} ${k === d ? "sel" : ""} lv${lvl}" data-act="tt-yday" data-v="${k}" aria-label="${esc(parseYmd(k).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }))}${cnt ? ", " + esc(plural(cnt, TT("item", "item"), TT("items", "items"))) : ""}">${day}</button>`;
      }
      h += `</div></section>`;
    }
    return h + `</div>`;
  }
  Pipes.add("cal:title", v => (calMode() === "year" ? String(parseYmd(calDay()).getFullYear()) : v));
  Layers.add("body:calendar", (a, inner) => {
    if (typeof calMode !== "function" || calMode() !== "year") return inner(a);
    const bar = calToolbar().replace(/Previous undefined/g, esc(TT("prevYear", "Previous year"))).replace(/Next undefined/g, esc(TT("nextYear", "Next year")));
    return `<div class="tcal" data-mode="year">${bar}${yearHTML()}</div>`;
  });
  Layers.add("act:tc-nav", (a, inner) => {
    const el = a[0]; if (calMode() !== "year" || !Number(el.dataset.v)) return inner(a);
    S.ui.calDay = addMonths(calDay(), 12 * Number(el.dataset.v)); scheduleRender(); if (typeof calSyncHash === "function") calSyncHash();
  });
  ACT["tt-yday"] = (el, e, c) => { S.ui.calDay = c.v; S.ui.calMode = "day"; scheduleRender(); if (typeof calSyncHash === "function") calSyncHash(); };
  actLayers("tt-yday");

  /* ======================================================================
     4. Sidebar drops on My Day / Important; promote a step to a task
     ====================================================================== */
  if (typeof STATUS_DROP !== "undefined") { STATUS_DROP.myday = "myday"; STATUS_DROP.important = "important"; }
  DROP_TARGETS.push({ routes: ["myday", "important"], drop: (ts, route) => {
    const T = today(); const key = route === "myday" ? "myDay" : "starred", val = route === "myday" ? T : true;
    const moving = ts.filter(t => !isDoneStatus(t) && VS(t, key) !== val); if (!moving.length) return false;
    const before = moving.map(t => [t.id, VS(t, key) === undefined ? null : VS(t, key)]);
    moving.forEach(t => updateTask(t.id, { [key]: val }));
    toast(route === "myday" ? TT("droppedMyDay", "Added {count} to My Day", { count: moving.length }) : TT("droppedImportant", "Marked {count} as important", { count: moving.length }), () => before.forEach(([id, v]) => updateTask(id, { [key]: v })));
    scheduleRender(); return true;
  } });
  ACT["step-promote"] = (el, e, c) => {
    const t = S.openId && S.tasks[S.openId]; if (!t) return; const s = (t.steps || []).find(x => x.id === c.v); if (!s) return;
    const prev = clone(t.steps);
    const f = { title: s.text || TT("untitled", "Untitled"), projectId: t.projectId || null, sectionId: t.sectionId || null, areaId: t.areaId || null, status: s.done ? "done" : t.status === "inbox" ? "inbox" : "next", contexts: (t.contexts || []).slice(), tags: (t.tags || []).slice() };
    if (s.done) f.completedAt = Date.now();
    const nt = createTask(f, { implicitStatus: false });
    t.steps = t.steps.filter(x => x.id !== s.id); saveTask(t);
    toast(TT("promoted", "“{title}” is now a task", { title: f.title.slice(0, 40) }), () => { purgeTask(nt.id); const p = S.tasks[t.id]; if (p) { p.steps = prev; saveTask(p); } if (typeof renderDrawer === "function") renderDrawer(); });
    if (typeof renderDrawer === "function") renderDrawer(); scheduleRender();
  };

  /* ======================================================================
     5a. TickTick quick-add hints (autocomplete for ~list and #tag)
     ====================================================================== */
  if (typeof Interact !== "undefined" && Interact.SPEC && !Interact.SPEC.ticktick) Interact.SPEC.ticktick = [{ sig: "~", kind: "project", fmt: "quote" }, { sig: "#", kind: "tag", fmt: "dash" }];

  /* ======================================================================
     5b. Countdowns (TickTick): days until or since a date, optionally every year
     ====================================================================== */
  const cds = () => (S.settings.countdowns = S.settings.countdowns || []);
  /** {date: next occurrence (or the date), days: signed days from today} */
  function cdNext(c, T = today()) {
    let d = c.date;
    if (c.yearly && d < T) { const p = parseYmd(d), ty = parseYmd(T).getFullYear(); for (let y = ty; y <= ty + 1; y++) { const md = new Date(y, p.getMonth(), Math.min(p.getDate(), new Date(y, p.getMonth() + 1, 0).getDate())); d = ymd(md); if (d >= T) break; } }
    return { date: d, days: diffDays(T, d) };
  }
  W.cdNext = cdNext;
  /** A countdown's day label: "Today", "{n} days left" or "{n} days ago". */
  const cdLabel = n => (n === 0 ? TT("cdToday", "Today") : n > 0 ? TT("cdLeft", "{count, plural, one {# day left} other {# days left}}", { count: n }) : TT("cdAgo", "{count, plural, one {# day ago} other {# days ago}}", { count: -n }));
  const fmtPlural = (s, n) => (typeof I18n !== "undefined" ? I18n.format(s, { count: n }) : s);
  ROUTES.push(route => route === "countdowns" ? { kind: "tt-countdowns", title: TT("cdTitle", "Countdowns"), sub: TT("cdSub", "Days until, or since, the dates that matter."), noQuickAdd: true } : null);
  BODY["tt-countdowns"] = () => {
    const T = today(); const list = cds().map(c => Object.assign({ c }, cdNext(c, T))).sort((a, b) => (a.days < 0) - (b.days < 0) || Math.abs(a.days) - Math.abs(b.days));
    const form = `<form class="card tt-cd-form" data-form="tt-cd-add"><label class="lbl">${esc(TT("cdName", "Name"))}<input class="ctl" name="title" required maxlength="120" placeholder="${esc(TT("cdNamePh", "Trip to Lisbon"))}"></label><label class="lbl">${esc(TT("cdDate", "Date"))}<input class="ctl" type="date" name="date" required></label><label class="switch"><input type="checkbox" name="yearly"><span>${esc(TT("cdYearly", "Every year (birthdays, anniversaries)"))}</span></label><button class="btn primary">${ic("plus")}${esc(TT("cdAdd", "Add countdown"))}</button></form>`;
    const cards = list.map(({ c, date, days }) => `<div class="card tt-cd ${days < 0 ? "past" : days === 0 ? "now" : ""}" data-cd="${esc(c.id)}"><div class="tt-cd-n mono">${days === 0 ? "0" : Math.abs(days)}</div><div class="tt-cd-t"><b>${esc(c.title)}</b><span class="muted">${esc(fmtPlural(cdLabel(days), Math.abs(days)))} · ${esc(parseYmd(date).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" }))}${c.yearly ? " · " + esc(TT("cdEveryYear", "every year")) : ""}</span></div><button type="button" class="icon-btn sm" data-act="tt-cd-del" data-v="${esc(c.id)}" aria-label="${esc(TT("cdDelete", "Delete countdown"))}" title="${esc(TT("cdDelete", "Delete countdown"))}">${ic("trash")}</button></div>`).join("");
    return form + (cards ? `<div class="tt-cds">${cards}</div>` : emptyHTML("hourglass", esc(TT("cdEmpty", "No countdowns yet")), esc(TT("cdEmptyText", "Add a date above to count the days to it, or since it."))));
  };
  ACT["form:tt-cd-add"] = f => {
    const title = f.title.value.trim(), date = f.date.value; if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    cds().push({ id: newId(), title: title.slice(0, 120), date, yearly: f.yearly.checked, createdAt: Date.now() }); saveSettings(); scheduleRender();
  };
  ACT["tt-cd-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.innerHTML = `<span style="font-size:12px;color:var(--p1)">${esc(TT("cdConfirm", "Delete?"))}</span>`; setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = ic("trash"); } }, 3000); return; } S.settings.countdowns = cds().filter(x => x.id !== c.v); saveSettings(); scheduleRender(); };

  /* ======================================================================
     5c. Habits: sections, month calendar, stats, back-filling past days
     ====================================================================== */
  const HSECS = [["morning", () => TT("hMorning", "Morning")], ["afternoon", () => TT("hAfternoon", "Afternoon")], ["evening", () => TT("hEvening", "Evening")], ["", () => TT("hOther", "Any time")]];
  const hNeed = c => (c.type === "stopwatch" ? Math.max(1, c.streakMin || 1) * 60 : Math.max(1, c.streakMin || 1));
  const hMet = (c, d) => ((c.countOnDay || {})[d] || 0) >= hNeed(c);
  const hSched = (c, d) => !(c.streakWeekDays && c.streakWeekDays.length && c.streakWeekDays.length < 7) || c.streakWeekDays.includes(parseYmd(d).getDay());
  const hToday = () => (typeof spDay === "function" ? spDay() : today());
  /** Stats for one habit: month rate, days met, current and best streaks, total check-in days. */
  function habitStats(c, month = hToday().slice(0, 7), T = hToday()) {
    const cod = c.countOnDay || {}; const keys = Object.keys(cod).filter(k => cod[k] > 0).sort();
    const first = keys[0] || T; let best = 0, run = 0;
    for (let d = first; d <= T; d = addDays(d, 1)) { if (!hSched(c, d)) continue; if (hMet(c, d)) { run++; best = Math.max(best, run); } else if (d !== T) run = 0; }
    let cur = 0; for (let d = T, i = 0; i < 3660; i++, d = addDays(d, -1)) { if (!hSched(c, d)) continue; if (hMet(c, d)) cur++; else if (d !== T) break; }
    const mStart = month + "-01", mEnd = ymd(new Date(+month.slice(0, 4), +month.slice(5, 7), 0)); let sched = 0, met = 0;
    for (let d = mStart; d <= mEnd && d <= T; d = addDays(d, 1)) { if (!hSched(c, d)) continue; sched++; if (hMet(c, d)) met++; }
    return { month, met, sched, rate: sched ? Math.round(met / sched * 100) : 0, current: cur, best, total: keys.filter(k => hMet(c, k)).length };
  }
  W.habitStats = habitStats;
  Layers.add("body:habits", (args, inner) => {
    const m = args[0];
    const cs = S.settings.counters || [];
    const addCal = h => h.replace(/<button class="btn sm" data-act="sp-c-note" data-v="([^"]+)">/g, (x, id) => `<button class="btn sm" data-act="tt-hcal" data-v="${id}">${ic("cal")}${esc(TT("hCalBtn", "Calendar"))}</button>` + x);
    if (!cs.some(c => c.section)) return addCal(inner([m]));
    let h = "";
    HSECS.forEach(([k, label]) => { const sub = cs.filter(c => (c.section || "") === k); if (!sub.length) return; S.settings.counters = sub; try { h += `<h3 class="tt-hsec">${esc(label())}<span class="muted"> ${sub.length}</span></h3>` + addCal(inner([m])); } finally { S.settings.counters = cs; } });
    return h;
  });
  // The counter form lives inside js/tasks/time-tracking.js's block scope: add the Section field to the open dialog instead.
  function addSectionField(c) {
    const f = $1('#modalWrap [data-form="sp-c-save"]'); if (!f || f.ttSection) return;
    const cur = (c && c.section) || "";
    const btns = [...f.querySelectorAll(".row-btns")].pop();
    const html = `<label class="lbl">${esc(TT("hSection", "Section"))}<select class="ctl" name="ttSection">${HSECS.map(([k, l]) => `<option value="${k}" ${cur === k ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label>`;
    if (btns) btns.insertAdjacentHTML("beforebegin", html); else f.insertAdjacentHTML("beforeend", html);
  }
  ["sp-c-new", "sp-c-edit"].forEach(k => { if (ACT[k]) Layers.add("act:" + k, (args, inner) => { const c = args[2]; const r = inner(args); addSectionField(k === "sp-c-edit" && c ? hById(c.v) : null); return r; }); });
  if (ACT["form:sp-c-save"]) Layers.add("act:form:sp-c-save", (args, inner) => {
    const f = args[0]; const sec = f.ttSection ? f.ttSection.value : null; const id = f.dataset.v; const n0 = (S.settings.counters || []).length;
    const r = inner(args);
    if (sec !== null) { const cs = S.settings.counters || []; const c = id ? cs.find(x => x.id === id) : cs.length > n0 ? cs[cs.length - 1] : null; if (c) { if (sec) c.section = sec; else delete c.section; saveSettings(); } }
    return r;
  });
  /** A habit's month calendar: days done / missed / not scheduled, month navigation and the month's stats (done, rate, streaks). */
  function habitCalHTML(c) {
    const T = hToday(); const month = S.ui.ttHMonth && S.ui.ttHMonth.id === c.id ? S.ui.ttHMonth.m : T.slice(0, 7);
    const st = habitStats(c, month, T); const y = +month.slice(0, 4), mo = +month.slice(5, 7) - 1; const ws = weekStart();
    const first = new Date(y, mo, 1), n = new Date(y, mo + 1, 0).getDate(), lead = (first.getDay() - ws + 7) % 7;
    const wd = Array.from({ length: 7 }, (_, i) => parseYmd(addDays("2026-11-15", (i + ws) % 7)).toLocaleDateString(undefined, { weekday: "short" }));
    let g = wd.map(x => `<span class="tt-hwd">${esc(x)}</span>`).join("") + "<span></span>".repeat(lead);
    for (let day = 1; day <= n; day++) {
      const k = ymd(new Date(y, mo, day)), v = (c.countOnDay || {})[k] || 0, met = hMet(c, k), fut = k > T, sch = hSched(c, k);
      const val = c.type === "stopwatch" ? (v ? Math.round(v / 60) + "m" : "") : v ? String(v) : "";
      g += `<button type="button" class="tt-hd ${met ? "met" : v ? "part" : ""} ${k === T ? "today" : ""} ${sch ? "" : "off"}" data-act="tt-hday" data-v="${esc(c.id)}|${k}" ${fut ? "disabled" : ""} aria-pressed="${met}" aria-label="${esc(parseYmd(k).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }))}: ${met ? esc(TT("hDone", "done")) : esc(TT("hNotDone", "not done"))}"><b>${day}</b><small>${esc(val)}</small></button>`;
    }
    const tile = (n2, l) => `<div class="tt-tile"><b class="mono">${esc(String(n2))}</b><span class="muted">${esc(l)}</span></div>`;
    return `<h2>${esc(c.title)}</h2><p class="sub">${esc(TT("hCalSub", "Tap a past day to check it in or clear it."))}</p>
      <div class="tt-tiles">${tile(st.rate + "%", TT("hRate", "This month"))}${tile(st.met + "/" + st.sched, TT("hMetDays", "Days met"))}${tile(st.current, TT("hCurrent", "Current streak"))}${tile(st.best, TT("hBest", "Best streak"))}${tile(st.total, TT("hTotal", "Total check-ins"))}</div>
      <div class="tt-hnav"><button type="button" class="icon-btn" data-act="tt-hmon" data-v="${esc(c.id)}|-1" aria-label="${esc(TT("prevMonth", "Previous month"))}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button><b>${esc(first.toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</b><button type="button" class="icon-btn" data-act="tt-hmon" data-v="${esc(c.id)}|1" aria-label="${esc(TT("nextMonth", "Next month"))}" ${month >= T.slice(0, 7) ? "disabled" : ""}>${ic("arrowr")}</button></div>
      <div class="tt-hcal" role="grid">${g}</div><div class="row-btns"><button class="btn primary" data-act="close-modal">${esc(TT("close", "Close"))}</button></div>`;
  }
  const hById = id => (S.settings.counters || []).find(x => x.id === id);
  ACT["tt-hcal"] = (el, e, c) => { const h = hById(c.v); if (!h) return; S.ui.ttHMonth = { id: h.id, m: hToday().slice(0, 7) }; openModal(habitCalHTML(h)); };
  ACT["tt-hmon"] = el => { const [id, dv] = el.dataset.v.split("|"); const h = hById(id); if (!h) return; const cur = S.ui.ttHMonth && S.ui.ttHMonth.id === id ? S.ui.ttHMonth.m : hToday().slice(0, 7); S.ui.ttHMonth = { id, m: addMonths(cur + "-01", +dv).slice(0, 7) }; openModal(habitCalHTML(h)); };
  ACT["tt-hday"] = el => {
    const [id, d] = el.dataset.v.split("|"); const h = hById(id); if (!h || d > hToday()) return;
    h.countOnDay = Object.assign({}, h.countOnDay); if (hMet(h, d)) delete h.countOnDay[d]; else h.countOnDay[d] = hNeed(h);
    saveSettings(); openModal(habitCalHTML(h));
  };

  /* ======================================================================
     5d. Focus statistics (TickTick): charts, per-task split, notes on focus records
     ====================================================================== */
  function focusRecords() {
    const out = []; const m = S.settings.metrics || {};
    Object.keys(m).forEach(d => ((m[d] || {}).focusSessions || []).forEach((s, i) => out.push(Object.assign({ day: d, idx: i }, s))));
    return out.sort((a, b) => (b.start || 0) - (a.start || 0));
  }
  W.focusRecords = focusRecords;
  ROUTES.push(route => route === "focus-stats" ? { kind: "tt-focus", title: TT("fsTitle", "Focus statistics"), sub: TT("fsSub", "Time spent in focus sessions: daily trend, tasks and notes."), noQuickAdd: true, get headKey() { return S.ui.ttFsRange || "week"; } } : null);
  const fmtMin = m => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + "m" : ""}`.trim() : `${m}m`);
  /** A bar chart (SVG) of vals over days with a label every fifth day for long ranges, and an accessible table of the same values. */
  function barChart(days, vals, label) {
    const max = Math.max(1, ...vals), H0 = 120, bw = days.length > 14 ? 14 : 34, gap = days.length > 14 ? 4 : 10, Wd = days.length * (bw + gap);
    const step = days.length > 14 ? 5 : 1;
    return `<div class="tt-chart" style="overflow-x:auto"><svg viewBox="0 0 ${Wd} ${H0 + 30}" width="${Wd}" height="${H0 + 30}" role="img" aria-label="${esc(label)}">${[0.5, 1].map(f => `<line x1="0" x2="${Wd}" y1="${H0 - f * H0 + 4}" y2="${H0 - f * H0 + 4}" stroke="var(--line)" stroke-dasharray="3 3"/>`).join("")}
      ${vals.map((v, i) => { const h = v ? Math.max(3, Math.round(v / max * H0)) : 1; const x = i * (bw + gap) + gap / 2; return `<rect class="tt-bar" x="${x}" y="${H0 - h + 4}" width="${bw}" height="${h}" rx="3" fill="${v ? "var(--accent)" : "var(--line)"}"><title>${esc(shortDate(days[i]))}: ${esc(fmtMin(v))}</title></rect>${i % step === 0 || i === days.length - 1 ? `<text x="${x + bw / 2}" y="${H0 + 22}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(days.length > 14 ? String(parseYmd(days[i]).getDate()) : parseYmd(days[i]).toLocaleDateString(undefined, { weekday: "short" }))}</text>` : ""}`; }).join("")}
      <text x="2" y="12" font-size="10" fill="var(--muted)">${esc(fmtMin(max))}</text></svg></div>`;
  }
  BODY["tt-focus"] = () => {
    const recs = focusRecords(); const T = hToday(); const range = S.ui.ttFsRange === "month" ? 30 : 7;
    const days = Array.from({ length: range }, (_, i) => addDays(T, i - range + 1));
    const perDay = {}; recs.forEach(r => { perDay[r.day] = (perDay[r.day] || 0) + (r.minutes || 0); });
    const vals = days.map(d => perDay[d] || 0); const inRange = recs.filter(r => r.day >= days[0] && r.day <= T);
    const total = vals.reduce((a, b) => a + b, 0); const all0 = recs.reduce((a, r) => a + (r.minutes || 0), 0);
    const tile = (v, l) => `<div class="tt-tile"><b class="mono">${esc(v)}</b><span class="muted">${esc(l)}</span></div>`;
    const todayRecs = recs.filter(r => r.day === T);
    let h = `<div class="filters"><span class="seg" role="group" aria-label="${esc(TT("fsRange", "Range"))}">${[["week", TT("fsWeek", "Last 7 days")], ["month", TT("fsMonth", "Last 30 days")]].map(([k, l]) => `<button class="${(S.ui.ttFsRange || "week") === k ? "on" : ""}" data-act="tt-fs-range" data-v="${k}" aria-pressed="${(S.ui.ttFsRange || "week") === k}">${esc(l)}</button>`).join("")}</span></div>`;
    h += `<div class="tt-tiles">${tile(fmtMin(perDay[T] || 0), TT("fsToday", "Today"))}${tile(String(todayRecs.length), TT("fsTodaySessions", "Sessions today"))}${tile(fmtMin(total), range === 7 ? TT("fsWeekTotal", "Last 7 days") : TT("fsMonthTotal", "Last 30 days"))}${tile(fmtMin(Math.round(total / range)), TT("fsAvg", "Daily average"))}${tile(fmtMin(all0), TT("fsAll", "All time"))}</div>`;
    if (!recs.length) return h + emptyHTML("chart", esc(TT("fsEmpty", "No focus sessions yet")), esc(TT("fsEmptyText", "Start a Pomodoro or Flowtime session in Focus. Each finished session is counted here.")));
    h += `<div class="card"><div class="section-t">${esc(TT("fsTrend", "Focus time per day"))}</div>${barChart(days, vals, TT("fsTrendAria", "Focus minutes per day: {list}", { list: days.map((d, i) => shortDate(d) + " " + fmtMin(vals[i])).join(", ") }))}</div>`;
    const by = new Map(); inRange.forEach(r => { const k = r.taskId && S.tasks[r.taskId] ? r.taskId : ""; by.set(k, (by.get(k) || 0) + (r.minutes || 0)); });
    const rows = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8); const mx = Math.max(1, ...rows.map(r => r[1]));
    h += `<div class="card"><div class="section-t">${esc(TT("fsByTask", "By task"))}</div><div class="tt-dist">${rows.map(([k, v]) => `<div class="tt-dist-r"><span class="tt-dist-l">${esc(k ? S.tasks[k].title : TT("fsNoTask", "No task"))}</span><span class="tt-dist-b"><i style="width:${Math.round(v / mx * 100)}%"></i></span><span class="mono">${esc(fmtMin(v))}</span></div>`).join("") || `<p class="muted">${esc(TT("fsNone", "No sessions in this range."))}</p>`}</div></div>`;
    h += `<div class="card"><div class="section-t">${esc(TT("fsRecords", "Focus records"))}</div><div class="tt-recs">${recs.slice(0, 30).map(r => `<div class="tt-rec"><span class="mono">${esc(shortDate(r.day))} ${r.start ? esc(fmtTime(new Date(r.start).toTimeString().slice(0, 5))) : ""}</span><span>${esc(fmtMin(r.minutes || 0))} · ${esc(r.taskId && S.tasks[r.taskId] ? S.tasks[r.taskId].title : TT("fsNoTask", "No task"))}${r.note ? `<span class="tt-rec-note">${esc(r.note)}</span>` : ""}</span><button type="button" class="btn sm" data-act="tt-fnote" data-v="${esc(r.day)}|${r.idx}">${ic("note")}${esc(r.note ? TT("fsEditNote", "Edit note") : TT("fsNote", "Note"))}</button></div>`).join("")}</div></div>`;
    return h;
  };
  bodyLayers("tt-focus");
  ACT["tt-fs-range"] = (el, e, c) => { S.ui.ttFsRange = c.v; scheduleRender(); };
  /** The focus session record named by "day|index" ({d, i, r}); null when it is gone. */
  const recAt = v => { const [d, i] = v.split("|"); const m = (S.settings.metrics || {})[d]; return m && (m.focusSessions || [])[+i] ? { d, i: +i, r: m.focusSessions[+i] } : null; };
  ACT["tt-fnote"] = (el, e, c) => { const x = recAt(c.v); if (!x) return; openModal(`<h2>${esc(TT("fsNoteTitle", "Note on this focus session"))}</h2><p class="sub">${esc(shortDate(x.d))} · ${esc(fmtMin(x.r.minutes || 0))}</p><form class="stack" data-form="tt-fnote" data-v="${esc(c.v)}"><textarea class="ctl" name="note" rows="3" maxlength="1000" placeholder="${esc(TT("fsNotePh", "What did you get done?"))}">${esc(x.r.note || "")}</textarea><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(TT("cancel", "Cancel"))}</button><button class="btn primary">${esc(TT("fsSaveNote", "Save note"))}</button></div></form>`); };
  ACT["form:tt-fnote"] = f => { const x = recAt(f.dataset.v); if (!x) return; const m = S.settings.metrics[x.d] = Object.assign({}, S.settings.metrics[x.d]); m.focusSessions = m.focusSessions.slice(); const v = f.note.value.trim(); m.focusSessions[x.i] = Object.assign({}, x.r); if (v) m.focusSessions[x.i].note = v.slice(0, 1000); else delete m.focusSessions[x.i].note; saveSettings(); closeModal(); scheduleRender(); };

  /* ======================================================================
     5e. Pomodoro: long break, interval, auto-start; ambient noise; estimated pomodoros
     ====================================================================== */
  const pc = () => (typeof pomoCfg === "function" ? pomoCfg() : Object.assign({ work: 25, brk: 5, long: 15, cycles: 4 }, S.settings.pomo || {}));
  Hooks.on("pomo:finish", c => { const p = c.ttCfg = pc(); c.ttWasPomoWork = POMO.kind === "pomodoro" && POMO.mode === "work" && !POMO.over && !(p.overtime && !c.skipped); c.ttWasBreak = POMO.mode !== "work"; });
  Hooks.on("pomo:finished", c => {
    const p = c.ttCfg;
    if (c.ttWasPomoWork && POMO.mode !== "work" && POMO.running && p.autoBreak === false) { POMO.running = false; POMO.remaining = null; if (typeof releaseWake === "function") releaseWake(); }
    if (c.ttWasBreak && POMO.kind === "pomodoro" && POMO.mode === "work" && !POMO.running && p.autoWork) { pomoRun("work"); toast(TT("autoNext", "Next focus session started.")); }
    if (S.route === "focus") renderBody();
  });
  /* Ambient noise generated in the browser (no files): white, pink-ish "rain" and brown noise while a focus session runs. */
  const NOISE = { ctx: null, src: null, kind: null };
  /** A two-second looping noise buffer of kind (white, brown, pink, rain…), from habits-and-focus.js's extra sounds first. */
  function noiseBuffer(ac, kind) {
    if (typeof w5uNoiseBuffer === "function") { const extra = w5uNoiseBuffer(ac, kind); if (extra) return extra; } // more ambient sounds (js/tasks/habits-and-focus.js)
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0); let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else if (kind === "rain") { b0 = 0.997 * b0 + 0.029 * w; b1 = 0.985 * b1 + 0.032 * w; b2 = 0.95 * b2 + 0.048 * w; d[i] = (b0 + b1 + b2 + w * 0.05) * 0.6; } else d[i] = w * 0.5; }
    return buf;
  }
  function noiseStop() { try { if (NOISE.src) NOISE.src.stop(); } catch (e) {} NOISE.src = null; NOISE.kind = null; }
  /** Play the ambient sound kind on a loop (stopping any other), resuming a suspended audio context; nothing without Web Audio. */
  function noiseStart(kind) {
    noiseStop(); if (!kind) return;
    try { const AC2 = window.AudioContext || window.webkitAudioContext; if (!AC2) return; NOISE.ctx = NOISE.ctx || new AC2(); if (NOISE.ctx.state === "suspended") NOISE.ctx.resume(); const s = NOISE.ctx.createBufferSource(); s.buffer = noiseBuffer(NOISE.ctx, kind); s.loop = true; const g = NOISE.ctx.createGain(); g.gain.value = 0.15; s.connect(g); g.connect(NOISE.ctx.destination); s.start(); NOISE.src = s; NOISE.kind = kind; } catch (e) {}
  }
  W.noise = () => NOISE.kind;
  setInterval(() => { // follow the timer: noise only while a focus phase runs
    if (typeof POMO === "undefined") return; const want = (S.settings.pomo || {}).noise || ""; const on = want && POMO.running && POMO.mode === "work";
    if (on && NOISE.kind !== want) noiseStart(want); else if (!on && NOISE.kind) noiseStop();
  }, 1000);
  SETTINGS_SECTIONS.push({ id: "tt-pomo", title: () => TT("pomoTitle", "Pomodoro breaks and sounds"), html: () => {
    const p = pc(); const num = (k, l, min, max) => `<label class="lbl sp-fl">${esc(l)}<input type="number" class="ctl sm" min="${min}" max="${max}" value="${esc(p[k])}" data-act-change="tt-pomo-set" data-k="${k}" data-type="num" data-min="${min}" data-max="${max}" style="width:90px"></label>`;
    const sw = (k, l, def) => `<label class="switch"><input type="checkbox" data-act-change="tt-pomo-set" data-k="${k}" data-type="bool" ${(p[k] === undefined ? def : p[k]) ? "checked" : ""}><span>${esc(l)}</span></label>`;
    return `<div class="fl-grid">${num("long", TT("pomoLong", "Long break minutes"), 1, 120)}${num("cycles", TT("pomoCycles", "Focus sessions before a long break"), 1, 12)}</div>${sw("autoBreak", TT("pomoAutoBreak", "Start breaks automatically"), true)}${sw("autoWork", TT("pomoAutoWork", "Start the next focus session automatically after a break"), false)}
      <label class="lbl">${esc(TT("pomoNoise", "Ambient sound during focus"))}<select class="ctl sm" data-act-change="tt-pomo-set" data-k="noise" data-type="str">${[["", TT("noiseOff", "Off")], ["white", TT("noiseWhite", "White noise")], ["rain", TT("noiseRain", "Rain")], ["brown", TT("noiseBrown", "Brown noise")]].map(([v, l]) => `<option value="${v}" ${(p.noise || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  } });
  entryLayers(SETTINGS_SECTIONS.find(x => x.id === "tt-pomo"), "settings:tt-pomo.")("html");
  ACT["tt-pomo-set"] = el => {
    const k = el.dataset.k, t = el.dataset.type; const v = t === "bool" ? el.checked : t === "num" ? Math.max(+el.dataset.min, Math.min(+el.dataset.max, Math.round(+el.value || +el.dataset.min))) : el.value;
    S.settings.pomo = Object.assign({}, S.settings.pomo || {}, { [k]: v }); saveSettings();
    if (k === "noise" && !v) noiseStop();
  };
  /* Estimated pomodoros: a task's estimate shown as pomodoros, with the sessions already focused on it. */
  const pomosDone = t => focusRecords().filter(r => r.taskId === t.id && r.mode === "pomodoro").length;
  W.pomosDone = pomosDone;
  ROW_META.push(t => { if (!t || !isOpen(t)) return ""; const est = t.estimatePomos || 0; const done = est ? pomosDone(t) : 0; return est ? `<span class="chip tt-pomos" title="${esc(TT("pomosTitle", "Pomodoros done / estimated"))}">${ic("hourglass")}${done}/${est}</span>` : ""; });
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    return `<div class="tt-dpomo"><label class="lbl">${esc(TT("pomosLabel", "Estimated pomodoros"))}<input type="number" class="ctl sm" min="0" max="99" value="${esc(t.estimatePomos || "")}" data-act-change="tt-pomos" data-id="${esc(t.id)}" style="width:80px" aria-label="${esc(TT("pomosLabel", "Estimated pomodoros"))}"></label><span class="muted">${esc(TT("pomosDone", "{count} done", { count: pomosDone(t) }))}</span></div>`;
  });
  ACT["tt-pomos"] = (el, e, c) => { const t = S.tasks[c.id]; if (!t) return; const n = Math.max(0, Math.min(99, Math.round(+el.value || 0))); const patch = { estimatePomos: n || null }; if (n && !t.estimate) patch.estimate = n * (pc().work || 25); updateTask(t.id, patch); };

  /* ======================================================================
     6. Smaller rows
     ====================================================================== */
  /* Reschedule every overdue task (Todoist: "Reschedule" on the Overdue group in Today). */
  AFTER.push(m => {
    if (!m || m.kind !== "today") return;
    const gh = $1("#viewBody .group-h.overdue"); if (!gh || gh.querySelector('[data-act="tt-resched"]')) return;
    gh.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm tt-resched" data-act="tt-resched">${ic("cal")}${esc(TT("resched", "Reschedule"))}</button>`);
  });
  // Past-deadline tasks, plus tasks whose planned date passed when that counts as overdue (Todoist date; js/tasks/planned-overdue.js).
  const overdueTasks = () => { const T = today(); return heldOut(areaFiltered(all()).filter(t => isOpen(t) && ((t.due && dateOf(t.due) < T) || (typeof isPlannedOverdue === "function" && isPlannedOverdue(t))) && !["someday", "reference"].includes(t.status))); };
  const reschedField = t => (t.due && dateOf(t.due) < today()) || !t.planned ? "due" : "planned";
  ACT["tt-resched"] = () => {
    const n = overdueTasks().length; if (!n) return; const T = today();
    openModal(`<h2>${esc(TT("reschedTitle", "Reschedule {count} overdue tasks", { count: n }))}</h2><p class="sub">${esc(TT("reschedSub", "Each task keeps its time of day."))}</p><div class="choice-grid">${[[T, TT("bToday", "Today")], [addDays(T, 1), TT("bTomorrow", "Tomorrow")], [addDays(T, 7), TT("nextWeek", "Next week")]].map(([d, l]) => `<button class="choice" data-act="tt-resched-go" data-v="${d}"><b>${esc(l)}</b><span class="muted">${esc(shortDate(d))}</span></button>`).join("")}</div><form class="hstack" data-form="tt-resched"><input class="ctl" type="date" name="d" required aria-label="${esc(TT("pickDate", "Pick a date"))}"><button class="btn primary">${esc(TT("reschedBtn", "Reschedule"))}</button></form><div class="row-btns"><button class="btn" data-act="close-modal">${esc(TT("cancel", "Cancel"))}</button></div>`);
  };
  /** Move every overdue task to day d (the field that made it overdue, keeping its time), close the dialog and toast with Undo. */
  function reschedTo(d) {
    const ts = overdueTasks(); if (!ts.length || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const before = ts.map(t => { const f = reschedField(t); return [t.id, f, t[f]]; });
    before.forEach(([id, f, v]) => updateTask(id, { [f]: d + String(v).slice(10) }));
    closeModal(); toast(TT("reschedDone", "Moved {count} tasks to {when}", { count: ts.length, when: fmtDate(d).toLowerCase() }), () => before.forEach(([id, f, v]) => updateTask(id, { [f]: v })));
  }
  ACT["tt-resched-go"] = (el, e, c) => reschedTo(c.v);
  ACT["form:tt-resched"] = f => reschedTo(f.d.value);

  /* Drag tasks between days in Upcoming (Todoist): each day group with tasks becomes a drop target. */
  AFTER.push(m => {
    if (!m || m.kind !== "upcoming") return;
    const T = today();
    $all("#viewBody .group").forEach(g => {
      const row = g.querySelector(".row[data-id]"); if (!row || g.querySelector(".group-h.overdue")) return;
      const t = S.tasks[row.dataset.id]; const d = t && (typeof upcomingDay === "function" ? upcomingDay(t, T) : dayKey(t)); if (!d) return;
      if (!t.due && !t.planned) return;
      g.dataset.ttDay = d;
    });
  });
  const dragId = e => { try { return e.dataTransfer.getData("application/x-trellis-task") || e.dataTransfer.getData("text/plain"); } catch (err) { return ""; } };
  document.addEventListener("dragover", e => { const g = e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (!g) return; e.preventDefault(); g.classList.add("tt-over"); });
  document.addEventListener("dragleave", e => { const g = e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (g && !g.contains(e.relatedTarget)) g.classList.remove("tt-over"); });
  document.addEventListener("drop", e => {
    const g = e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (!g) return;
    e.preventDefault(); g.classList.remove("tt-over"); const id = dragId(e); const t = S.tasks[id]; if (!t) return; moveToDay(t, g.dataset.ttDay);
  });
  /** Move task t to day d in Upcoming: its planned date when that is what shows it there, else its due date (time kept). → whether it moved */
  function moveToDay(t, d) {
    const key = t.planned && (!t.due || dateOf(t.planned) <= dateOf(t.due)) && typeof upcomingDay === "function" && upcomingDay(t, today()) === dateOf(t.planned) ? "planned" : "due";
    const old = t[key]; if (!old || dateOf(old) === d) return false;
    updateTask(t.id, { [key]: d + String(old).slice(10) });
    toast(TT("movedDay", "Moved “{title}” to {when}", { title: t.title.slice(0, 40), when: fmtDate(d).toLowerCase() }), () => updateTask(t.id, { [key]: old }));
    return true;
  }
  W.moveToDay = moveToDay;

  /* Completion sound (Microsoft To Do). */
  function doneSound() {
    W.sounds++;
    try { const AC2 = window.AudioContext || window.webkitAudioContext; const ac = (typeof AC !== "undefined" && AC) || (NOISE.ctx = NOISE.ctx || (AC2 ? new AC2() : null)); if (!ac) return; const t0 = ac.currentTime; const pitch = typeof w5uDonePitch === "function" ? w5uDonePitch() : 1; [[660, 0], [990, 0.09]].forEach(([f, dt]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = "triangle"; o.frequency.value = f * pitch; g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.18, t0 + dt + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.25); o.connect(g); g.connect(ac.destination); o.start(t0 + dt); o.stop(t0 + dt + 0.3); }); } catch (e) {}
  }
  COMPLETE_HOOKS.push(() => { if (S.settings.completeSound) doneSound(); });

  /* Add tasks due today to My Day automatically (Microsoft To Do setting); a task you remove stays removed that day. */
  function autoMyDay() {
    if (!S.settings.autoMyDay || !S.ready) return 0;
    const T = today(); const st = S.settings.autoMyDayLog && S.settings.autoMyDayLog.day === T ? S.settings.autoMyDayLog : { day: T, ids: [] }; let n = 0;
    all().forEach(t => { if (!isOpen(t) || st.ids.includes(t.id) || VS(t, "myDay") === T || ["someday", "reference"].includes(t.status)) return; const due = t.due && dateOf(t.due) <= T; if (!due) return; st.ids.push(t.id); updateTask(t.id, { myDay: T }); n++; });
    S.settings.autoMyDayLog = st; if (n) saveSettings(); return n;
  }
  W.autoMyDay = autoMyDay;
  SWEEP_HOOKS.push(autoMyDay);
  /* C14: open tasks from an earlier My Day move to today */
  SWEEP_HOOKS.push(() => { if (!S.settings.myDayCarryOver) return; const T = today(); all().forEach(t => { if (VS(t, "myDay") && VS(t, "myDay") < T && isOpen(t)) updateTask(t.id, { myDay: T }); }); });

  /* Completing a task completes its open sub-tasks (Todoist; opt-in setting). */
  let inBulk = false;
  Hooks.on("task:beforeComplete", c => {
    const id = c.id;
    if (parentCompleteMode() === "complete" && !inBulk && S.tasks[id] && typeof Engine.subtreeIds === "function") {
      try {
        const open = Engine.subtreeIds(id, S.tasks).slice(1).filter(k => S.tasks[k] && isOpen(S.tasks[k]) && S.tasks[k].status !== "reference");
        if (open.length) { inBulk = true; const bulk = S.olBulk; S.olBulk = true; try { open.reverse().forEach(k => { if (S.tasks[k] && isOpen(S.tasks[k])) completeTaskNow(k); }); } finally { S.olBulk = bulk; inBulk = false; } }
      } catch (e) { console.error(e); return false; }
    }
  }, -10);

  /* Type a date in words in the task details (Todoist: natural language in the date field). */
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    const def = plainDateField();
    return `<div class="tt-nl"><label class="lbl">${esc(TT("nlLabel", "Type a date"))}<input class="ctl sm" data-act-change="tt-nldate" data-id="${esc(t.id)}" placeholder="${esc(TT("nlPh", "next fri 3pm, in 3 days, Dec 24"))}" aria-label="${esc(TT("nlLabel", "Type a date"))}"></label><label class="lbl">${esc(TT("nlField", "Sets"))}<select class="ctl sm" data-tt-nlfield="${esc(t.id)}" aria-label="${esc(TT("nlField", "Sets"))}">${[["due", TT("nlDue", "Due date")], ["planned", TT("nlPlanned", "Planned date")], ["start", TT("nlStart", "Start date")]].map(([v, l]) => `<option value="${v}" ${v === def ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div>`;
  });
  ACT["tt-nldate"] = (el, e, c) => {
    const t = S.tasks[c.id]; const txt = el.value.trim(); if (!t || !txt || typeof QuickAdd === "undefined") return;
    const v = QuickAdd.parseDate(txt, new Date(), { weekStart: S.settings.weekStart || 1, dateFormat: S.settings.dateFormat });
    if (!v) { toast(TT("nlBad", "Couldn't read “{text}” as a date", { text: txt.slice(0, 40) })); return; }
    const sel = $1(`[data-tt-nlfield="${c.id}"]`); const field = sel ? sel.value : "due";
    updateTask(t.id, { [field]: v }); el.value = "";
    toast(TT("nlSet", "Set to {when}", { when: fmtWhen(v) })); if (typeof renderDrawer === "function") renderDrawer();
  };

  /* Special repeats (TickTick): the forgetting curve (review after 1, 2, 4, 7, 15 and 30 days) and yearly on a lunar date. */
  const EBB = [1, 1, 2, 3, 8, 15]; // gaps between reviews: days 1, 2, 4, 7, 15 and 30 after the first time
  /** The Chinese lunar month and day of d ("M-D"), from the embedded table (W7Lunar) or Intl's Chinese calendar; null when neither knows. */
  const lunarMD = d => { if (typeof W7Lunar !== "undefined") { const k = W7Lunar.monthDayKey(d); if (k) return k; } /* w7d: embedded 1900–2100 table, not ICU */ try { const p = new Intl.DateTimeFormat("en-u-ca-chinese", { month: "numeric", day: "numeric" }).formatToParts(parseYmd(d)); return (p.find(x => x.type === "month") || {}).value + "/" + (p.find(x => x.type === "day") || {}).value; } catch (e) { return null; } };
  /** The next day after d (300 to 420 days on) with the same lunar month and day; null when none is found. */
  function lunarNext(d) { const want = lunarMD(d); if (!want) return null; for (let i = 300; i <= 420; i++) { const x = addDays(d, i); if (lunarMD(x) === want) return x; } return null; }
  W.lunarNext = lunarNext;
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return ""; const k = (t.ttRepeat || {}).kind || "";
    return `<div class="tt-srep"><label class="lbl">${esc(TT("srLabel", "Special repeat"))}<select class="ctl sm" data-act-change="tt-srep" data-id="${esc(t.id)}">${[["", TT("srNone", "None")], ["ebb", TT("srEbb", "Forgetting curve (1, 2, 4, 7, 15, 30 days)")], ["lunar", TT("srLunar", "Every year on this lunar date")]].map(([v, l]) => `<option value="${v}" ${k === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>${k === "ebb" ? `<span class="muted">${esc(t.ttRepeat.stage ? TT("srStage", "Review {n} of {total}", { n: t.ttRepeat.stage, total: EBB.length }) : TT("srFirst", "First time; 6 reviews follow"))}</span>` : ""}</div>`;
  });
  ACT["tt-srep"] = (el, e, c) => { const t = S.tasks[c.id]; if (!t) return; const v = el.value; const patch = { ttRepeat: v ? { kind: v, stage: 0 } : null }; if (v && t.recurrence) patch.recurrence = null; if (v === "lunar" && !t.due) patch.due = today(); updateTask(t.id, patch); if (typeof renderDrawer === "function") renderDrawer(); };
  actLayers("tt-srep");
  COMPLETE_HOOKS.push((t, next) => {
    const r = t && t.ttRepeat; if (!r || next || t.recurrence) return;
    const T = today(); let due = null, nr = null;
    if (r.kind === "ebb") { const st = r.stage || 0; if (st >= EBB.length) { toast(TT("srDone", "Finished the review cycle for “{title}”", { title: t.title.slice(0, 40) })); return; } due = addDays(T, EBB[st]); nr = { kind: "ebb", stage: st + 1 }; }
    else if (r.kind === "lunar") { due = lunarNext(t.due ? dateOf(t.due) : T); nr = { kind: "lunar" }; }
    if (!due) return;
    if (t.due && t.due.length > 10) due += t.due.slice(10);
    const f = { title: t.title, notes: t.notes || "", projectId: t.projectId || null, sectionId: t.sectionId || null, areaId: t.areaId || null, status: "next", contexts: (t.contexts || []).slice(), tags: (t.tags || []).slice(), priority: t.priority || 0, steps: (t.steps || []).map(s => Object.assign({}, s, { done: false })), due, ttRepeat: nr };
    const nt = createTask(f, { implicitStatus: false });
    toast(TT("srNext", "Next review {when}", { when: fmtWhen(due).toLowerCase() }), () => purgeTask(nt.id));
  });

  /* Hide empty smart lists in the sidebar (Microsoft To Do: "Auto-hide empty smart lists"). */
  const SMART = ["myday", "today", "important", "tomorrow", "planned", "all"];
  SIDE_AFTER.push(() => { if (S.settings.hideEmptySmart) SMART.forEach(k => { const b = $1(`#side .nav[data-route="${k}"]`); if (b && !b.querySelector(".n") && S.route !== k) b.remove(); }); });
  SETTINGS_SECTIONS.push({ id: "tt-lists", title: () => TT("listsTitle", "Smart lists and completion"), html: () => {
    const sw = (k, l, sub) => `<label class="switch"><input type="checkbox" data-act-change="tt-set" data-k="${k}" ${S.settings[k] ? "checked" : ""}><span>${esc(l)}${sub ? `<div class="sub muted" style="font-size:12px">${esc(sub)}</div>` : ""}</span></label>`;
    return sw("autoMyDay", TT("setAutoMyDay", "Add tasks due today to My Day"), TT("setAutoMyDaySub", "Overdue tasks too. A task you take out of My Day stays out until tomorrow.")) + sw("hideEmptySmart", TT("setHideEmpty", "Hide empty smart lists"), TT("setHideEmptySub", "My Day, Today, Important, Tomorrow, Planned and All leave the sidebar while they have nothing in them.")) + sw("completeSound", TT("setSound", "Play a sound when you complete a task")) + sw("completeSubtasks", TT("setSubs", "Completing a task completes its open sub-tasks"));
  } });
  ACT["tt-set"] = el => { S.settings[el.dataset.k] = el.checked; saveSettings(); if (el.dataset.k === "autoMyDay" && el.checked) autoMyDay(); if (el.dataset.k === "completeSound" && el.checked) doneSound(); scheduleRender(); };

  /* Reverse sort order (Microsoft To Do): a toggle in the list toolbar when a sort is chosen. */
  const revMap = () => lpGet("sortRev", {});
  const revOn = v => !!revMap()[v];
  Pipes.add("tasks:sort", (r, list, how) => (how && how !== "default" && revOn(typeof curView === "function" ? curView() : S.route) ? r.slice().reverse() : r));
  Pipes.add("toolbar:html", (h, view) => {
    if (typeof viewSort !== "function" || viewSort(view) === "default") return h;
    const on = revOn(view);
    const btn = `<button type="button" class="btn sm tt-rev ${on ? "on" : ""}" data-act="tt-rev" data-v="${esc(view)}" aria-pressed="${on}">${ic("sort")}${esc(TT("reverse", "Reverse order"))}</button>`;
    const i = h.lastIndexOf("</span></span>"); return i < 0 ? h : h.slice(0, i) + btn + h.slice(i);
  });
  ACT["tt-rev"] = (el, e, c) => { const m = Object.assign({}, revMap()); if (m[c.v]) delete m[c.v]; else m[c.v] = true; lpSet("sortRev", m); invalidateHeader(); scheduleRender(); };

  /* Print or email the list on screen (Microsoft To Do, Todoist). */
  const PRINTABLE = ["project", "savedfilter", "myday", "today", "important", "tt-planned", "tt-all", "tt-tomorrow", "next", "waiting", "someday", "inbox", "upcoming", "reference"];
  AFTER.push(m => {
    if (!m || !PRINTABLE.includes(m.kind)) return;
    const box = $1("#viewHead .vh-actions"); if (!box || box.querySelector(".tt-share")) return;
    box.insertAdjacentHTML("beforeend", `<span class="tt-share hstack"><button type="button" class="icon-btn" data-act="tt-print" aria-label="${esc(TT("print", "Print list"))}" title="${esc(TT("print", "Print list"))}">${ic("note")}</button><button type="button" class="icon-btn" data-act="tt-mail" aria-label="${esc(TT("email", "Email list"))}" title="${esc(TT("email", "Email list"))}">${ic("link")}</button></span>`);
  });
  /** A heading's own text: its words, without controls, counts or decorative glyphs (drag grips ⋮⋮, move arrows ↑↓ in buttons nested in tool groups). */
  const headText = el => [...el.childNodes].map(n => (n.nodeType === 3 ? n.textContent : n.nodeType === 1 && !n.matches("button,select,input,textarea,.n,[aria-hidden='true'],[draggable='true'],svg") ? headText(n) : "")).join("");
  /** The open list as plain text (its title, groups and task titles), for copying. */
  function listText() {
    const m = routeMeta(S.search ? "search" : S.route) || {}; const title = m.title || "Trellis";
    const lines = []; let cur = null;
    $all("#viewBody .group-h, #viewBody .row[data-id]").forEach(el => {
      if (el.classList.contains("group-h")) { cur = headText(el).replace(/\s+/g, " ").trim(); if (cur) lines.push("", cur); return; }
      const t = S.tasks[el.dataset.id]; if (t) lines.push(`${isDoneStatus(t) ? "[x]" : "[ ]"} ${t.title}${t.due ? " (" + fmtWhen(t.due) + ")" : ""}`);
    });
    return { title, body: lines.join("\n").trim() };
  }
  W.listText = listText;
  ACT["tt-print"] = () => { W.printed++; document.body.classList.add("tt-printing"); try { if (!W.noNav) window.print(); } finally { setTimeout(() => document.body.classList.remove("tt-printing"), 500); } };
  ACT["tt-mail"] = () => { const { title, body } = listText(); openUrl(`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`); };

  addStyle(`
  .tt-year{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px;margin-top:10px}
  .tt-ym{border:1px solid var(--line);border-radius:12px;background:var(--surface);padding:10px}
  .tt-ym h3{margin:0 0 6px;font-size:13px;font-family:var(--f-display)}
  .tt-yg{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}
  .tt-ywd{font-size:10px;color:var(--muted);text-align:center}
  .tt-yd{border:0;background:none;color:var(--fg);font:inherit;font-size:11px;padding:3px 0;border-radius:6px;cursor:pointer;min-width:0}
  .tt-yd:hover{background:var(--surface-2)} .tt-yd.lv1{background:var(--accent-soft)} .tt-yd.lv2{background:var(--accent-soft);font-weight:700} .tt-yd.lv3{background:var(--accent);color:var(--accent-ink);font-weight:700}
  .tt-yd.today{outline:2px solid var(--accent);outline-offset:-2px} .tt-yd.sel{box-shadow:inset 0 -2px 0 var(--fg)}
  .tt-cd-form{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:14px}
  .tt-cd-form .lbl{flex:1 1 160px}
  .tt-cds{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
  .tt-cd{display:flex;align-items:center;gap:12px}
  .tt-cd-n{font-size:28px;font-weight:700;min-width:56px;text-align:center;color:var(--accent)}
  .tt-cd.past .tt-cd-n{color:var(--muted)} .tt-cd.now .tt-cd-n{color:var(--ok)}
  .tt-cd-t{display:flex;flex-direction:column;flex:1;min-width:0} .tt-cd-t b{overflow:hidden;text-overflow:ellipsis}
  .tt-hsec{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:16px 0 8px}
  .tt-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;margin:10px 0}
  .tt-tile{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface);display:flex;flex-direction:column}
  .tt-tile b{font-size:18px}
  .tt-hnav{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}
  .tt-hcal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
  .tt-hwd{font-size:11px;color:var(--muted);text-align:center}
  .tt-hd{border:1px solid var(--line);background:var(--surface);color:var(--fg);border-radius:8px;padding:4px 0;display:flex;flex-direction:column;align-items:center;font:inherit;cursor:pointer;min-width:0}
  .tt-hd small{font-size:10px;color:var(--muted);min-height:12px}
  .tt-hd.met{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)} .tt-hd.met small{color:var(--accent-ink)}
  .tt-hd.part{background:var(--accent-soft)} .tt-hd.off{opacity:.55} .tt-hd.today{outline:2px solid var(--accent);outline-offset:1px}
  .tt-hd:disabled{opacity:.35;cursor:default}
  .tt-chart svg{display:block;max-width:none}
  .tt-dist{display:flex;flex-direction:column;gap:6px}
  .tt-dist-r{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(60px,2fr) auto;gap:8px;align-items:center;font-size:13px}
  .tt-dist-l{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tt-dist-b{background:var(--surface-2);border-radius:6px;height:10px;overflow:hidden} .tt-dist-b i{display:block;height:100%;background:var(--accent);border-radius:6px}
  .tt-recs{display:flex;flex-direction:column;gap:6px}
  .tt-rec{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;font-size:13px;border-bottom:1px solid var(--line);padding-bottom:6px}
  .tt-rec-note{display:block;color:var(--muted);font-size:12px}
  .tt-dpomo,.tt-nl,.tt-srep{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;margin-top:8px}
  .tt-resched{margin-left:auto}
  .group.tt-over{outline:2px dashed var(--accent);outline-offset:2px;border-radius:10px}
  .tt-share{gap:2px}
  @media (max-width:700px){.tt-rec{grid-template-columns:minmax(0,1fr) auto}.tt-rec>.mono{grid-column:1/-1}}
  @media print{#side,#topbar,.tabbar,#tabbar,#drawer,#alerts,.qa,#qaForm,.qa-preview,#viewHead .vh-actions,.local-banner,.bulkbar,.more-toggle{display:none!important}body,#view,#main{background:#fff!important;color:#000!important}#view{margin:0!important;max-width:none!important}.row{break-inside:avoid}}
  `);
})();
