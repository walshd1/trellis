/* Trellis UI shell, part 5 of 9, the area filter (areaFiltered; pipe areas:filter, layer areaFiltered), the sidebar
 * (renderSide, its groups and entries) and compileFilter.
 * Loaded by a classic script tag in index.html after js/core/ui-render.js. Tests: test/ui-layout.smoke.js,
 * test/features.smoke.js, test/ui-flows.smoke.js. */
"use strict";
/* ---------- area filter (Mindwtr: Selected → Excluded → Off; not applied to Inbox) ---------- */
function taskAreaId(t) { const p = S.projects[t.projectId]; return (p && p.areaId) || t.areaId || null; }
function areaFiltered(list) { return Layers.run("areaFiltered", areaFilteredBase, arguments, this); }
/** Filter tasks by the area chips (included / excluded areas, after the areas:filter pipe) and the OmniFocus-style
 * Focus; the Inbox is never filtered. */
function areaFilteredBase(list) {
  if (typeof focusScoped === "function" && S.route !== "inbox") list = focusScoped(list); // OmniFocus "Focus" on projects/areas (js/tasks/planning.js)
  const f = Pipes.run("areas:filter", S.ui.areaFilter || {}); const sel = Object.keys(f).filter(k => f[k] === "in"), exc = Object.keys(f).filter(k => f[k] === "out");
  if (!sel.length && !exc.length || S.route === "inbox") return list;
  return list.filter(t => { const a = taskAreaId(t) || "__none"; if (exc.includes(a)) return false; return !sel.length || sel.includes(a); });
}

/* ---------- sidebar ---------- */
function counts() { return RenderPass.outer("counts", () => { // js/core/render-perf.js memoises it within a pass
  const c = Engine.ctxOf(wallNow(), S.settings); const ts = areaFiltered(all()); const later = Engine.laterMap(S.projects, all());
  const r = { inbox: all().filter(t => t.status === "inbox").length, myday: 0, today: 0, important: 0, next: 0, waiting: 0, someday: 0, reference: 0, focus: 0, proj: {} };
  ts.forEach(t => {
    if (t.status === "reference") r.reference++;
    if (!isOpen(t)) return;
    if (VS(t, "myDay") === c.today) r.myday++;
    const held = Engine.isHeld(t, c, later); // js/tasks/outline.js: paused project / on-hold tag
    if (((t.due && dateOf(t.due) <= c.today) || Engine.plannedBy(t, c.today)) && t.status !== "someday" && t.status !== "reference" && !held) r.today++;
    if (t.starred) r.important++;
    if (Engine.isAvailable(t, c, later)) r.next++;
    if (t.status === "waiting") r.waiting++;
    if (t.status === "someday") r.someday++;
    if (VS(t, "focused") && Engine.startDayArrived(t, c) && !held) r.focus++;
    if (t.projectId) r.proj[t.projectId] = (r.proj[t.projectId] || 0) + 1;
  });
  return r;
}); }
/** A sidebar navigation button for route with label, icon and count (hot: highlighted); on overrides whether it is the
 * current page. */
function navBtn(route, label, icon, n, hot, on) {
  const active = on !== undefined ? on : S.route === route || (route === "calendar" && /^calendar-/.test(S.route || ""));
  return `<button class="nav ${active ? "on" : ""}" data-act="nav" data-route="${esc(route)}" ${active ? 'aria-current="page"' : ""}>${ic(icon)}<span class="t">${esc(label)}</span>${n ? `<span class="n ${hot ? "hot" : ""}">${esc(n)}</span>` : ""}</button>`;
}
/** A project's sidebar entry (draggable, with a twisty when it has sub-projects) followed, when expanded, by its
 * sub-projects at depth + 1. */
function projectNav(p, c, depth) {
  const kids = activeProjects().filter(x => x.parentId === p.id).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name));
  const open = S.ui.expanded["p-" + p.id] !== false;
  let h = `<div class="pnav" style="--depth:${depth}" draggable="true" data-proj-drag="${p.id}">${kids.length ? `<button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="p-${p.id}" aria-label="Show sub-projects">${ic("arrowr")}</button>` : `<span class="twisty"></span>`}<button class="nav ${S.route === "project-" + p.id ? "on" : ""}" data-act="nav" data-route="project-${p.id}"><span class="dot" style="background:${esc(p.color || areaColor(p.areaId) || "var(--muted)")}"></span><span class="t">${esc(p.name)}</span>${p.focused ? ic("focus", "i mini") : ""}${p.status !== "active" ? `<span class="n">${esc(p.status)}</span>` : c.proj[p.id] ? `<span class="n">${c.proj[p.id]}</span>` : ""}</button></div>`;
  if (open) kids.forEach(k => { h += projectNav(k, c, depth + 1); });
  return h;
}
const areaColor = id => { const a = areaById(id); return a && a.color; };
/* Sidebar entries that can be hidden from "Show in sidebar" (Settings → Appearance). Inbox and Projects always stay. */
const NAV_EXTRAS_ORDER = ["myday", "today", "upcoming", "important", "cycles", "modules", "habits", "worklog", "finish-day", "boards", "analytics", "stickies", "jira", "progress", "history", "trash", "people"];
/** Every sidebar item (route, label, icon, count, fixed or extra) and their groups: top, lists, smart lists, organize,
 * work (once a project uses workflow states) and extras. */
function navCatalog() {
  const c = counts(); const st = S.settings; const T = today();
  const reviewDue = !st.lastReview || diffDays(st.lastReview, T) >= 7;
  const trashN = Object.values(S.tasks).filter(t => t.deletedAt).length || "";
  const core = {
    inbox: { route: "inbox", label: L("nav.inbox"), icon: "inbox", n: c.inbox, hot: c.inbox > 0, fixed: true },
    focus: { route: "focus", label: L("nav.focus"), icon: "focus", n: c.focus },
    next: { route: "next", label: L("nav.next"), icon: "next", n: c.next },
    waiting: { route: "waiting", label: L("nav.waiting"), icon: "wait", n: c.waiting },
    someday: { route: "someday", label: L("nav.someday"), icon: "someday", n: c.someday },
    reference: { route: "reference", label: L("nav.reference"), icon: "ref", n: c.reference },
    projects: { route: "projects", label: L("nav.projects"), icon: "folder", n: activeProjects().filter(p => p.status === "active").length || "", fixed: true },
    contexts: { route: "contexts", label: L("nav.contexts"), icon: "at" },
    calendar: { route: "calendar", label: L("nav.calendar"), icon: "cal" },
    board: { route: "board", label: L("nav.board"), icon: "board" },
    review: { route: "review-home", label: L("nav.review"), icon: "review", n: reviewDue ? L("nav.reviewDue") : "", hot: reviewDue, on: ["review-home", "review", "daily"].includes(S.route) },
    myday: { route: "myday", label: L("nav.myday"), icon: "sun", n: c.myday },
    today: { route: "today", label: L("nav.today"), icon: "today", n: c.today },
    upcoming: { route: "upcoming", label: L("nav.upcoming"), icon: "upcoming" },
    important: { route: "important", label: L("nav.important"), icon: "star", n: c.important },
    progress: { route: "progress", label: L("nav.progress"), icon: "chart" },
    history: { route: "history", label: L("nav.history"), icon: "history" },
    trash: { route: "trash", label: L("nav.trash"), icon: "trash", n: trashN },
    people: { route: "people", label: L("nav.people"), icon: "people" },
  };
  // Every module-registered route (NAV_EXTRA, any group) lands in Extras.
  NAV_EXTRA.forEach(x => { if (!core[x.route] && lazyShown(x)) core[x.route] = { route: x.route, label: x.label, icon: x.icon, count: x.count, extra: true }; });
  const smart = smartNavKeys().filter(k => core[k]);
  // once a project uses workflow states, the work-tracking pages sit in an open "Work" group (not the folded Extras), so
  // the Notifications badge shows
  const work = Object.values(S.projects).some(p => p && !p.deletedAt && Array.isArray(p.states) && p.states.length) ? WORK_NAV.filter(k => core[k]) : [];
  const extras = NAV_EXTRAS_ORDER.filter(k => core[k]).concat(Object.keys(core).filter(k => core[k].extra && !NAV_EXTRAS_ORDER.includes(k))).filter(k => !smart.includes(k) && !work.includes(k));
  return { items: core, groups: { top: ["inbox", "focus"], lists: ["next", "waiting", "someday", "reference", "projects"], smart, organize: ["contexts", "calendar", "board", "review"], work, extras } };
}
/* "Smart lists" sidebar group (open by default): date and collection lists people look for first. Which lists it holds is a
   per-device choice (Settings → Appearance → Sidebar lists); the rest stay in Extras. */
const WORK_NAV = ["inbox-notifications", "epics", "initiatives", "drafts"];
const SMART_NAV_ALL = ["today", "tomorrow", "upcoming", "myday", "important", "planned", "all", "anytime", "forecast", "outline"];
const SMART_NAV_DEFAULT = ["today", "tomorrow", "upcoming", "myday", "important", "planned", "all", "forecast", "outline"];
const smartNavKeys = () => { const v = lpGet("smartNav", null); return Array.isArray(v) ? SMART_NAV_ALL.filter(k => v.includes(k)) : SMART_NAV_DEFAULT.slice(); };
const navHidden = () => lpGet("navHidden", []);
const navFolded = g => { const f = lpGet("navFolded", {}); return f[g] !== undefined ? f[g] : g === "extras"; };
/** The buttons of the listed sidebar items, leaving out hidden ones (fixed items always show) and the Today-model
 * alternatives not in use. */
function navItemsHTML(cat, keys) {
  const hid = navHidden().concat({ focus: ["myday", "today"], myday: ["focus", "today"], today: ["focus", "myday"] }[S.settings.todayModel] || []);
  return keys.filter(k => cat.items[k] && (cat.items[k].fixed || !hid.includes(k))).map(k => { const x = cat.items[k]; let n = x.n; if (x.count) { try { n = x.count(); } catch (e) { n = ""; } } return navBtn(x.route, x.label, x.icon, n, x.hot, x.on); }).join("");
}
/** A foldable sidebar group with its label, inner items and optional tool buttons; empty when it has neither. */
function navGroupHTML(id, label, inner, tools) {
  if (!inner && !tools) return "";
  const folded = navFolded(id);
  return `<div class="nav-group" data-nav-group="${id}"><div class="nav-label"><button class="nav-fold" data-act="nav-fold" data-v="${id}" aria-expanded="${!folded}"><svg class="i mini fold ${folded ? "" : "open"}" viewBox="0 0 24 24" aria-hidden="true">${ICONS.arrowr}</svg><span>${esc(label)}</span></button>${tools ? `<span>${tools}</span>` : ""}</div><div class="nav-items" ${folded ? "hidden" : ""}>${inner}</div></div>`;
}
/** Remember which entry of the sidebar has the focus; the function it returns focuses the same entry (the same data-
 * attributes, and the same one of several alike) once the sidebar is redrawn, unless the focus is somewhere else by then. */
function sideFocus(side) {
  const ae = document.activeElement; if (!ae || ae === side || !side.contains(ae)) return () => {};
  const key = e => e.id + JSON.stringify(e.dataset) + (e.dataset.act ? "" : JSON.stringify((e.parentElement || e).dataset));
  const k = key(ae), alike = () => [...side.querySelectorAll(ae.tagName)].filter(e => key(e) === k), i = alike().indexOf(ae);
  return () => { if (document.activeElement && document.activeElement !== document.body) return; const l = alike(), e = l[i] || l[0]; if (e) e.focus({ preventScroll: true }); };
}
/** Draw the sidebar (in a render pass): brand, Add task, the item groups, favourite and area-grouped projects, context
 * drop targets, saved filters, extras, the area switcher and Settings; then run the SIDE_AFTER callbacks. */
function renderSide() { return RenderPass.outer("side", () => RenderPass.pass(() => { // render-perf's sidebar layer, then the pass
  const c = counts(); const st = S.settings; const cat = navCatalog();
  let h = `<div class="brand"><svg viewBox="0 0 26 26" aria-hidden="true"><path d="M4 22 22 4M4 13l9 9M13 4l9 9M4 4l18 18M13 22 22 13M4 13 13 4"/><rect x="2.5" y="2.5" width="21" height="21" rx="4"/></svg><b>Trellis</b><button class="icon-btn side-close" data-act="menu" aria-label="${esc(L("nav.close"))}">${ic("x")}</button></div>`;
  h += `<button class="btn side-add" data-act="capture">${ic("plus")}${esc(L("nav.addTask"))}</button>`;
  h += `<div class="nav-group">${navItemsHTML(cat, cat.groups.top)}</div>`;
  h += navGroupHTML("lists", L("nav.lists"), navItemsHTML(cat, cat.groups.lists));
  h += navGroupHTML("smart", LX("nav.smart", "Smart lists"), navItemsHTML(cat, cat.groups.smart));
  const areas = visibleAreas(), sw = areaSw();
  const roots = activeProjects().filter(p => !p.parentId || !S.projects[p.parentId] || S.projects[p.parentId].deletedAt || S.projects[p.parentId].status === "archived");
  let ph = "";
  const favs = roots.filter(p => p.favorite).sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
  if (favs.length) ph += `<div class="area-name">${ic("star", "i mini")} ${esc(L("nav.favourites"))}</div>` + favs.map(p => projectNav(p, c, 0)).join("");
  areas.forEach(a => {
    const ps = roots.filter(p => p.areaId === a.id && !p.favorite).sort((x, y) => (y.focused - x.focused) || (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
    const f = (S.ui.areaFilter || {})[a.id];
    ph += `<div class="area-name area-drop" data-area-drop="${esc(a.id)}">${sw ? "" : `<button class="area-filter ${f || ""}" data-act="area-cycle" data-v="${esc(a.id)}" title="${esc(LX("ix.areaFilter", "Filter by area: selected → excluded → off"))}">${f === "in" ? ic("check", "i mini") : f === "out" ? ic("x", "i mini") : `<span class="dot" style="background:${esc(a.color || "var(--muted)")};margin:0"></span>`}</button>`}<button type="button" class="w12u-alink" data-act="nav" data-route="area-${esc(a.id)}" title="${esc(LX("w12u.openArea", "Open the area: its projects and pages"))}">${esc(a.name)}</button></div>` + ps.map(p => projectNav(p, c, 0)).join("");
  });
  const loose = roots.filter(p => (!p.areaId || !areaById(p.areaId)) && !p.favorite).sort((x, y) => (y.focused - x.focused) || (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
  if (loose.length) ph += `<div class="area-name area-drop" data-area-drop="">${areas.length ? esc(L("nav.noArea")) : ""}</div>` + loose.map(p => projectNav(p, c, 0)).join("");
  h += navGroupHTML("projects", L("nav.projects"), ph || `<div class="area-name">${esc(L("nav.noProjects"))}</div>`, `<button data-act="new-area" aria-label="${esc(L("nav.newArea"))}" title="${esc(L("nav.newArea"))}">${ic("area")}</button><button data-act="new-project" aria-label="${esc(L("nav.newProject"))}" title="${esc(L("nav.newProject"))}">${ic("plus")}</button>`);
  const dropCtx = allContexts();
  if (dropCtx.length) h += `<div class="nav-ctx-drops" aria-hidden="true"><div class="area-name">${esc(LX("nav.dropContext", "Drop on a context to add it"))}</div>${dropCtx.map(x => `<div class="nav ctx-drop" data-ctx-drop="${esc(x)}">${ic("at")}<span class="t">@${esc(x)}</span></div>`).join("")}</div>`;
  h += navGroupHTML("organize", L("nav.organize"), navItemsHTML(cat, cat.groups.organize));
  if (cat.groups.work.length) h += navGroupHTML("work", LX("nav.work", "Work"), navItemsHTML(cat, cat.groups.work));
  h += navGroupHTML("filters", L("nav.filters"), (st.filters || []).slice().sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || a.name.localeCompare(b.name)).map(f => navBtn("filter-" + f.id, filterLabel(f), f.favorite ? "star" : "filter", safeCount(f.query))).join(""), `<button data-act="new-filter" aria-label="${esc(L("nav.newFilter"))}" title="${esc(L("nav.newFilter"))}">${ic("plus")}</button>`);
  h += navGroupHTML("extras", L("nav.extras"), navItemsHTML(cat, cat.groups.extras));
  if (sw) h += `<div class="w13b-asw" data-w13b-asw="side">${w13h("aswHTML")}</div>`; else if ($(".top>.w13b-asw")) $(".top>.w13b-asw").remove();
  h += `<div class="side-foot">${navBtn("settings", L("nav.settings"), "gear", "", false, /^settings/.test(S.route))}</div>`;
  const side = $("#side"), back = sideFocus(side); side.innerHTML = h;
  SIDE_AFTER.forEach(f => { try { f(side); } catch (e) { console.error(e); } });
  back();
})); }
function safeCount(q) { try { return all().filter(compileFilter(q).test).length; } catch (e) { return ""; } }
/** Compile filter query q with Filter.compile against the current projects, visible areas, week start and filter mode;
 * matches everything when parse.js is missing. */
function compileFilter(q) {
  const projects = {}; Object.values(S.projects).forEach(p => { projects[p.id] = { name: p.name, parentId: p.parentId, inbox: p.inbox }; });
  const areas = {}; visibleAreas().forEach(a => { areas[a.id] = { name: a.name }; });
  if (typeof Filter === "undefined") return { test: () => true, errors: [] };
  return Filter.compile(q, { now: wallNow(), projects, areas, includeNulls: false, weekStart: calWeekStart(), mode: filterMode() });
}
