/* Trellis UI shell, part 9 of 9, the view body (renderBody; fires body:guard, body:draw) and the core list views
 * (BODY.inbox, myday, today, upcoming, important, next, waiting, someday, reference, search).
 * Loaded by a classic script tag in index.html after js/core/ui-filters.js. Tests: test/ui-flows.smoke.js,
 * test/features.smoke.js, test/bench-engine.smoke.js. */
"use strict";
/* ---------- body ---------- */
function renderBody() { return RenderPass.outer("body", () => RenderPass.pass(() => { // render-perf's windowing layer, then the pass
  const g = {}; if (!Hooks.ask("body:guard", g)) { if (g.error) throw g.error; return; } // g.error: a guard that failed; before withoutRender's check, as js/projects/workspaces.js's guard was
  if (renderOff || isLocked()) return; // withoutRender (js/core/render-perf.js's body layer checks it first, before the pass)
  bodyDeferred = false;
  const vb = $("#viewBody");
  const m = routeMeta(S.search ? "search" : S.route); viewTitle = esc(m && m.title || "");
  if (headKeyOf(m) !== headKey) renderHead(m);
  if (!S.ready) { vb.innerHTML = S.loadError ? `<div class="banner">Couldn't reach your saved tasks. Check your connection, then reopen this page.</div>` : `<div class="empty"><p>Opening your lists…</p></div>`; return; }
  // Routes registered by scripts that load after main.js (e.g. #calendar-week-<date>, #tomorrow) are unknown while the page
  // is still parsing: wait for the rest of the scripts instead of falling back to Focus (bookmarked / reloaded URLs).
  if (!m && document.readyState === "loading") { vb.innerHTML = `<div class="empty"><p>Opening your lists…</p></div>`; if (!S._routeWait) { S._routeWait = true; document.addEventListener("DOMContentLoaded", () => { S._routeWait = false; headKey = null; render(); }, { once: true }); } return; }
  if (!m) { const home = S.settings.homeRoute; go(home && home !== S.route && routeMeta(home) ? home : "focus"); return; }
  let h = "";
  if (S.mode === "local" && !S.ui.bannerHidden) h += `<div class="banner local-banner"><span>${esc(L("shell.localBanner"))}</span><button type="button" class="icon-btn sm" data-act="banner-hide" aria-label="${esc(L("shell.hideBanner"))}" title="${esc(L("shell.hideBanner"))}">${ic("x")}</button></div>`;
  const fn = BODY[m.kind];
  h += fn ? fn(m) : `<p class="muted">This view is loading.</p>`;
  if (Hooks.ask("body:draw", { vb, html: h, meta: m })) vb.innerHTML = h; // a "body:draw" listener that returns false drew it itself (js/settings/settings-page.js: only the changed Settings sections)
  AFTER.concat(AFTER_LAST).forEach(f => { try { f(m); } catch (e) { console.error(e); } });
})); }
/** The empty-library callout (load examples or open getting started); empty once there are tasks or projects. */
function onboarding() {
  if (Object.keys(S.tasks).length || Object.keys(S.projects).length) return "";
  return `<div class="callout" style="margin-top:18px"><p><b>${esc(I7("emptyLists", "Your lists are empty."))}</b> ${esc(I7("emptyListsSub", "Type in the box above to capture your first task, or load a few example tasks to see how everything fits together."))}</p><p class="muted">${esc(I7("qaTokens", "Quick add understands tokens, for example"))} <code>Call Sam @phone #errands +Groceries /due:friday</code>: <code>@</code> ${esc(I7("qaTokCtx", "context,"))} <code>#</code> ${esc(I7("qaTokTag", "tag,"))} <code>+</code> ${esc(I7("qaTokProj", "project,"))} <code>!</code> ${esc(I7("qaTokArea", "area,"))} <code>%</code> ${esc(I7("qaTokPerson", "person. Change the style in Settings → Quick add."))}</p><div class="row-btns" style="justify-content:flex-start"><button class="btn primary" data-act="examples">${esc(I7("loadExamples", "Load example tasks"))}</button>${ACT["getting-started"] ? `<button class="btn" data-act="getting-started">${esc(I7("gettingStarted", "Start with a Getting Started project"))}</button>` : ""}</div></div>`;
}

/* ---------- list views ---------- */
/** Drop tasks paused by an on-hold/someday project or an on-hold tag (Engine.isHeld). */
function heldOut(list) { const c = ctx(); const later = Engine.laterMap(S.projects, all()); return list.filter(t => !Engine.isHeld(t, c, later)); }
/** The default task order: open before done, higher priority, earlier due (none last), then creation time. */
const byDefault = (a, b) => isDoneStatus(a) - isDoneStatus(b) || (b.priority || 0) - (a.priority || 0) || (a.due || "9999").localeCompare(b.due || "9999") || (a.createdAt || 0) - (b.createdAt || 0);
BODY.inbox = m => {
  const created = (a, b) => (a.createdAt || 0) - (b.createdAt || 0);
  const ts = sortedFor("inbox", all().filter(t => t.status === "inbox"), created);
  const back = Engine.clarifyQueue(all(), ctx()).filter(t => t.status === "someday");
  const session = all().filter(t => (S.sessionDone || []).includes(t.id) && isDoneStatus(t)); // reopened tasks leave the recap
  const zero = emptyHTML("inbox", I7("inboxZero", "Inbox zero"), I7("inboxZeroSub", "Nothing waiting to be clarified. Capture anything on your mind above, or run a Mind Sweep."));
  let h = toolbarList("inbox", ts, { native: created, empty: zero }) ?? (ts.length ? listHTML(ts) : zero);
  if (back.length) h += groupHTML("Back to clarify", back, { rowOpts: { showStatus: true } });
  if (session.length) h += groupHTML("Completed in this session", session, { key: "inbox-session", collapsed: true });
  return h + onboarding();
};
bodyLayers("inbox");
/** The Inbox header buttons: Mind sweep, Paste list (AI-assisted when available) and Process. */
const inboxActions = () => `<button class="btn sm" data-act="mindsweep">${ic("sweep")}Mind sweep</button><button class="btn sm" data-act="braindump">${ic(CAP.sample && aiOn() ? "spark" : "list")}Paste list</button><button class="btn sm primary" data-act="process">${ic("arrowr")}Process inbox</button>`;
BODY.myday = () => {
  const T = today(); const ts = areaFiltered(all()).filter(t => VS(t, "myDay") === T);
  const open = ts.filter(isOpen).sort(byDefault), done = ts.filter(t => !isOpen(t));
  const sugg = areaFiltered(all()).filter(t => isOpen(t) && VS(t, "myDay") !== T && (t.status === "next" || t.status === "inbox") && ((t.due && dateOf(t.due) <= addDays(T, 1)) || t.starred || t.priority >= 4)).sort(byDefault).slice(0, 6);
  let h = open.length ? listHTML(open) : emptyHTML("sun", I7("planDay", "Plan your day"), I7("planDaySub", "Add a few tasks you want to finish today. My Day starts fresh every morning."));
  h += doneToggle("myday", done);
  h += groupHTML("Suggestions", sugg, { rowOpts: t => ({ actions: `<button class="btn sm" data-act="myday-add" data-id="${t.id}">${ic("plus")}My Day</button>` }) });
  return h + onboarding();
};
BODY.today = () => {
  const T = today(); const blk = Engine.laterMap(S.projects, all()).blocked; // a task with an open "Blocked by" task waits in Blocked (js/taskwarrior/taskwarrior.js)
  const ts = heldOut(areaFiltered(all()).filter(t => t.due && dateOf(t.due) <= T && !["someday", "reference"].includes(t.status) && !blk.has(t.id)));
  const eve = typeof eveningList === "function" ? eveningList() : []; const notEve = t => !eve.includes(t); // Things "This Evening" (js/tasks/planning.js)
  const pod = (typeof plannedOverdueTasks === "function" ? plannedOverdueTasks() : []).filter(notEve); // past planned dates as overdue (js/tasks/planned-overdue.js)
  const plan = (typeof plannedTodayList === "function" ? plannedTodayList() : []).filter(t => notEve(t) && !pod.includes(t));
  const over = ts.filter(t => isOpen(t) && dateOf(t.due) < T && notEve(t)).concat(pod).sort(byDefault), tod = ts.filter(t => isOpen(t) && dateOf(t.due) === T && notEve(t)).sort((a, b) => (a.due || "").localeCompare(b.due || "") || byDefault(a, b));
  const done = all().filter(t => t.status === "done" && t.completedAt && ymd(new Date(t.completedAt)) === T && t.due && dateOf(t.due) <= T);
  let h = groupHTML(esc(LX("ix.overdue", "Overdue")), over, { cls: "overdue" }) + groupHTML(`${esc(LX("ix.today", "Today"))} <span class="n">${calLong(T, { weekday: "short", month: "short", day: "numeric" })}</span>`, tod);
  h += groupHTML(esc(LX("today.planned", "Planned for today")), plan, { key: "today-planned" });
  h += groupHTML(`${ic("moon")}${esc(LX("today.evening", "This Evening"))}`, eve, { key: "today-evening", cls: "evening" });
  if (!over.length && !tod.length && !plan.length && !eve.length) h += emptyHTML("today", I7("nothingToday", "Nothing due today"), I7("nothingTodaySub", "Enjoy the space, or pick something from Next Actions."));
  return h + doneToggle("today", done) + onboarding();
};
/** Things Upcoming past the day range (round 10, Things #4): the open tasks whose Upcoming day falls after `end`, grouped
 *  like Things: up to four week groups ("Week of Dec 14", the first one starting the day after `end`), then one group per
 *  calendar month ("Rest of January" when it starts mid-month, else "February 2027") for a year, then "Later". */
function upcomingLaterHTML(ts, end, upDay) {
  const later = ts.map(t => [t, upDay(t)]).filter(([, d]) => d && d > end).sort((a, b) => a[1].localeCompare(b[1]) || byDefault(a[0], b[0]));
  if (!later.length) return "";
  const ws = calWeekStart(); const groups = []; let from = addDays(end, 1);
  for (let i = 0; i < 4; i++) { const to = addDays(from, 6 - ((parseYmd(from).getDay() - ws + 7) % 7)); groups.push({ from, to, label: LX("r10v.weekOf", "Week of {date}", { date: calLong(from, { month: "short", day: "numeric" }) }), key: "w" }); from = addDays(to, 1); }
  for (let i = 0; i < 12; i++) {
    const d = parseYmd(from); const last = ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    const month = calLong(from, { month: "long" }), my = calLong(from, { month: "long", year: "numeric" });
    groups.push({ from, to: last, label: d.getDate() === 1 ? my : LX("r10v.restOf", "Rest of {month}", { month }), key: "m" }); from = addDays(last, 1);
  }
  groups.push({ from, to: "9999-12-31", label: LX("r10v.later", "Later"), key: "l" });
  return groups.map(g => { const list = later.filter(([, d]) => d >= g.from && d <= g.to).map(([t]) => t); const h = groupHTML(esc(g.label), list); return h ? h.replace('<div class="group">', `<div class="group up-later up-later-${g.key}" data-up-from="${g.from}">`) : ""; }).join("");
}
/* Vikunja Upcoming: date range (default today → +7 days) with "show overdue" and "show tasks without dates" */
BODY.upcoming = () => {
  const u = S.ui.upcoming; const T = today(); const rs = (typeof upRange === "function" && upRange()) || { from: T, to: addDays(T, u.days) }; const end = rs.to; // custom range: js/tasks/cross-tool-extras.js
  const ts = heldOut(areaFiltered(all()).filter(isOpen).filter(t => t.status !== "reference"));
  const upDay = t => typeof upcomingDay === "function" ? upcomingDay(t, T) : (t.due ? dateOf(t.due) : null); // planned day or due day (js/tasks/outline.js)
  const inRange = ts.filter(t => { const k = upDay(t); return k && k >= rs.from && k <= end; });
  const laterOn = !(u.from || u.to) && (u.later ?? S.settings.lookFeel === "things"); // Things: weeks and months after the days (on by default in the Things look)
  let h = `<div class="filters"><span class="lbl">${esc(LX("ix.show", "Show"))}</span>${[7, 14, 30].map(d => `<button class="chip btnchip ${u.days === d ? "on" : ""}" data-act="up-days" data-v="${d}">${esc(LX("ix.nextDays", "Next {count} days", { count: d }))}</button>`).join("")}<label class="chip btnchip ${u.overdue ? "on" : ""}"><input type="checkbox" data-act="up-flag" data-v="overdue" ${u.overdue ? "checked" : ""} hidden>${esc(LX("ix.overdue", "Overdue"))}</label><label class="chip btnchip ${u.undated ? "on" : ""}"><input type="checkbox" data-act="up-flag" data-v="undated" ${u.undated ? "checked" : ""} hidden>${esc(LX("ix.withoutDates", "Without dates"))}</label>${!(u.from || u.to) ? `<label class="chip btnchip ${laterOn ? "on" : ""}"><input type="checkbox" data-act="up-flag" data-v="later" ${laterOn ? "checked" : ""} hidden>${esc(LX("r10v.laterChip", "Later"))}</label>` : ""}${typeof upRangeHTML === "function" ? upRangeHTML() : ""}</div>`;
  if (u.overdue) h += groupHTML(esc(LX("ix.overdue", "Overdue")), ts.filter(t => (t.due && dateOf(t.due) < T) || (typeof isPlannedOverdue === "function" && isPlannedOverdue(t))).sort(byDefault), { cls: "overdue" });
  const reps = typeof upcomingRepeats === "function" ? upcomingRepeats(ts, rs.from, end, upDay) : {}; // future repeats (js/tasks/planning.js)
  for (let d = rs.from; d <= end; d = addDays(d, 1)) { const g = inRange.filter(t => upDay(t) === d).sort((a, b) => (a.due || "").localeCompare(b.due || "")); const ev = typeof calEventsDayHTML === "function" ? calEventsDayHTML(d) : ""; const rp = reps[d] || ""; let gh = groupHTML(`${fmtDate(d)} <span class="n">${calLong(d, { weekday: "short", month: "short", day: "numeric" })}</span>`, g, ev || rp ? { always: true } : d < addDays(rs.from, 14) ? { always: true, emptyText: esc(LX("up.emptyDay", "Nothing planned. Drop a task here.")) } : {}); if (gh) gh = gh.replace('<div class="group">', `<div class="group up-day" data-tt-day="${d}">`); if (rp) gh = gh.replace(/<\/div>$/, rp + "</div>"); h += ev ? gh.replace("</div>", "</div>" + ev) : gh; } // ev: read-only calendar events (js/tasks/cross-tool-extras.js)
  const laterH = laterOn ? upcomingLaterHTML(ts, end, upDay) : ""; h += laterH; // weeks, then months
  if (u.undated) h += groupHTML(esc(LX("ix.withoutDue", "Without a due date")), ts.filter(t => !t.due && !t.planned).sort(byDefault), { key: "up-undated" });
  if (!inRange.length && !laterH) h += `<p class="muted">${esc(I7("nothingNextDays", "Nothing due in the next {n} days.", { n: u.days }))}</p>`;
  return h + onboarding();
};
bodyLayers("today", "upcoming");
BODY.important = () => { const ts = areaFiltered(all()).filter(t => t.starred); return (ts.filter(isOpen).length ? listHTML(ts.filter(isOpen).sort(byDefault), { showStatus: true }) : emptyHTML("star", I7("noImportant", "No important tasks"), I7("noImportantSub", "Tap the star on any task to see it here."))) + doneToggle("important", ts.filter(t => !isOpen(t))); };

BODY.next = () => {
  const c = ctx(); const later = Engine.laterMap(S.projects, all());
  const avail = sortedFor("next", Engine.sortNext(applyNextFilters(areaFiltered(all()).filter(t => Engine.isAvailable(t, c, later))), c, S.settings.priorities));
  const g = viewGroup("next"); const how = g === "default" ? (S.ui.nextGroup || "context") : g;
  let h = "";
  if (!avail.length) h += emptyHTML("next", esc(LX("ix.nextEmpty", "Nothing to do here")), esc(LX("ix.nextEmptySub", "Clear a filter, process your inbox, or add the next step for a project.")));
  else if (how === "none") h += listHTML(avail);
  else groupBy(avail, how).forEach(g => { h += groupHTML(esc(g.label), g.items, { key: `ng-${how}-${g.key}`, rowOpts: { noProject: how === "project" } }); }); // foldable, remembered per grouping
  const deferred = areaFiltered(all()).filter(t => t.status === "next" && !Engine.isAvailable(t, c, later) && !later.has(t.id)).length;
  if (deferred) h += `<p class="muted" style="margin-top:14px">${esc(LX("ix.deferred", "{count, plural, one {# deferred action} other {# deferred actions}} will appear on their start date. See Upcoming or Focus.", { count: deferred }))}</p>`;
  return h + onboarding();
};
BODY.waiting = () => {
  const c = ctx(); const ts = sortedFor("waiting", areaFiltered(all()).filter(t => t.status === "waiting"));
  const tl = toolbarList("waiting", ts, { empty: emptyHTML("wait", I7("notWaiting", "Not waiting on anyone"), I7("notWaitingSub", "Delegate a task from its details panel or while processing your inbox.")), rowOpts: { showStatus: false } }); if (tl !== null) return tl;
  const srt = viewSort("waiting") !== "default";
  const due = ts.filter(t => Engine.followUpDue(t, c)), notYet = ts.filter(t => !Engine.followUpDue(t, c));
  const groups = {}; due.forEach(t => { const k = t.assignee || I7("someone", "Someone"); (groups[k] = groups[k] || []).push(t); });
  let h = Object.keys(groups).sort().map(k => groupHTML(`${ic("person")} ${esc(k)}`, srt ? groups[k] : groups[k].sort(byDefault), { key: "wp-" + k, rowOpts: { noPerson: true } })).join("");
  if (!due.length) h += emptyHTML("wait", notYet.length ? I7("noFollowUps", "No follow-ups due") : I7("notWaiting", "Not waiting on anyone"), notYet.length ? I7("noFollowUpsSub", "Everything you're waiting for has a later follow-up date.") : I7("notWaitingSub", "Delegate a task from its details panel or while processing your inbox."));
  h += groupHTML(I7("notDueYet", "Not due yet"), srt ? notYet : notYet.sort((a, b) => (a.reviewAt || a.start || "").localeCompare(b.reviewAt || b.start || "")), { key: "wait-notyet", collapsed: true });
  h += projectsGroupHTML(L("lists.waitingProjects"), Object.values(S.projects).filter(p => !p.deletedAt && p.status === "waiting"), "wait-projects");
  return h;
};
/** Collapsible project rows inside Someday / Waiting For (Mindwtr: a Projects heading in those lists). */
function projectsGroupHTML(title, ps, key) {
  if (!ps.length) return "";
  const collapsed = S.ui.expanded[key] === false;
  return `<div class="group"><div class="group-h"><button class="twisty ${collapsed ? "" : "open"}" data-act="twist" data-v="${esc(key)}" data-default="open" aria-label="${esc(L("lists.toggleGroup"))}" aria-expanded="${!collapsed}">${ic("arrowr")}</button>${esc(title)}<span class="n">${ps.length}</span></div>${collapsed ? "" : `<div class="list">${ps.map(p => `<button class="row" data-act="nav" data-route="project-${p.id}" style="width:100%;text-align:left"><span class="dot" style="background:${esc(p.color || areaColor(p.areaId) || "var(--muted)")};margin-top:5px"></span><div class="row-main"><div class="row-title">${esc(p.name)}</div></div></button>`).join("")}</div>`}</div>`;
}
BODY.someday = () => {
  const c = ctx(); const ts = sortedFor("someday", areaFiltered(all()).filter(t => t.status === "someday"));
  const tl = toolbarList("someday", ts, { empty: emptyHTML("someday", I7("noSomeday", "No someday ideas"), I7("noSomedaySub", "Park ideas here so they stop nagging you.")) }); if (tl !== null) return tl;
  const ready = ts.filter(t => !Engine.notDueYet(t, c)), notYet = ts.filter(t => Engine.notDueYet(t, c));
  const secs = S.settings.somedaySections || [];
  let h = "";
  secs.forEach(s => { h += groupHTML(esc(s.name), ready.filter(t => t.somedaySection === s.id), { key: "sd-" + s.id, always: true, emptyText: "Nothing here yet.", right: `<button class="icon-btn sm" data-act="del-sdsec" data-v="${s.id}" aria-label="Delete section">${ic("x")}</button>` }); });
  const loose = ready.filter(t => !secs.some(s => s.id === t.somedaySection));
  h += secs.length ? groupHTML("Unsorted", loose, { key: "sd-none" }) : (loose.length ? listHTML(loose) : "");
  const sp = Object.values(S.projects).filter(p => !p.deletedAt && p.status === "someday");
  h += projectsGroupHTML(L("lists.somedayProjects"), sp, "sd-projects");
  if (!ready.length && !sp.length) h += emptyHTML("someday", I7("noSomeday", "No someday ideas"), I7("noSomedaySub", "Park ideas here so they stop nagging you."));
  h += groupHTML(I7("notDueYet", "Not due yet"), notYet, { key: "sd-notyet", collapsed: true });
  h += `<form class="inline-add" data-form="sdsec"><input class="ctl" name="name" placeholder="${esc(I7("newSomedaySec", "+ New someday section"))}" aria-label="${esc(I7("newSomedaySecA", "New someday section"))}"></form>`;
  return h;
};
bodyLayers("someday");
BODY.reference = () => {
  const q = (S.ui.refSearch || "").toLowerCase().split(/\s+/).filter(Boolean);
  const alpha = (a, b) => a.title.localeCompare(b.title);
  const inclArch = !!S.ui.refArchived; const archived = t => { const p = S.projects[t.projectId]; return !!(p && (p.status === "archived" || p.deletedAt)); };
  const ts = sortedFor("reference", areaFiltered(all()).filter(t => t.status === "reference" && (inclArch || !archived(t))).filter(t => q.every(w => (t.title + " " + (t.notes || "")).toLowerCase().includes(w))), alpha);
  const none = emptyHTML("ref", I7("noRef", "No reference items"), I7("noRefSub", "Keep notes and info here that need no action."));
  const nArch = all().filter(t => t.status === "reference" && archived(t)).length;
  return `<div class="filters"><input class="ctl" id="refSearch" placeholder="${esc(I7("searchRefPh", "Search reference…"))}" value="${esc(S.ui.refSearch || "")}" aria-label="${esc(I7("searchRef", "Search reference"))}"><label class="switch ref-arch"><input type="checkbox" data-act-change="ref-archived" ${inclArch ? "checked" : ""}><span>${esc(L("ref.includeArchived", { count: nArch }))}</span></label></div>` + (toolbarList("reference", ts, { native: alpha, empty: none }) ?? (ts.length ? listHTML(ts) : none));
};
BODY.search = () => {
  const q = S.search; let list = [];
  let errs = [];
  try { const f = typeof compileSearchQuery === "function" ? compileSearchQuery(q) : compileFilter(q); errs = f.errors || []; list = Object.values(S.tasks).filter(t => !t.deletedAt || f.wantsDeleted).filter(f.test); } catch (e) { errs = [String(e.message || e)]; }
  if (!list.length && !errs.length) { const w = q.toLowerCase(); list = all().filter(t => (t.title + " " + (t.notes || "") + " " + (t.assignee || "")).toLowerCase().includes(w)); }
  if (typeof searchFilterList === "function") list = searchFilterList(list, q); // Filters panel (js/views/view-options.js)
  list = sortedFor("search", list, byDefault);
  if (typeof searchHeadActions === "function") return `<div class="filters search-sub"><span class="sub muted">${list.length} result${list.length === 1 ? "" : "s"} for <span class="mono">${esc(q)}</span>${errs.length ? ` · ${esc(errs[0])}` : ""}</span><button class="btn sm" data-act="save-search">${ic("filter")}Save as filter</button></div>
    <p class="muted" style="font-size:12px">Search operators: <span class="code">status:next</span> <span class="code">@phone</span> <span class="code">#tag</span> <span class="code">project:Home</span> <span class="code">due:&lt;=7d</span> <span class="code">-status:done</span> <span class="code">OR</span>, or Vikunja filters like <span class="code">priority &gt;= 3 &amp;&amp; dueDate &lt; now+7d</span>.</p>` + (toolbarList("search", list, { native: byDefault, rowOpts: { showStatus: true }, empty: emptyHTML("filter", "No results", "Try a different word or operator, or change the filters.") }) ?? (list.length ? listHTML(list, { showStatus: true }) : emptyHTML("filter", "No results", "Try a different word or operator, or change the filters.")));
  return `<div class="vh"><div class="vh-t"><h1>Search</h1><div class="sub">${list.length} result${list.length === 1 ? "" : "s"} for <span class="mono">${esc(q)}</span>${errs.length ? ` · ${esc(errs[0])}` : ""}</div></div><div class="vh-actions"><button class="btn sm" data-act="save-search">${ic("filter")}Save as filter</button>${listToolbarHTML("search")}</div></div>
    <p class="muted" style="font-size:12px">Search operators: <span class="code">status:next</span> <span class="code">@phone</span> <span class="code">#tag</span> <span class="code">project:Home</span> <span class="code">due:&lt;=7d</span> <span class="code">-status:done</span> <span class="code">OR</span>, or Vikunja filters like <span class="code">priority &gt;= 3 &amp;&amp; dueDate &lt; now+7d</span>.</p>` + (toolbarList("search", list, { native: byDefault, rowOpts: { showStatus: true }, empty: emptyHTML("filter", "No results", "Try a different word or operator.") }) ?? (list.length ? listHTML(list, { showStatus: true }) : emptyHTML("filter", "No results", "Try a different word or operator.")));
};
bodyLayers("search");
