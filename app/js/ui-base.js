/* Trellis UI shell: registries, render loop, sidebar, quick add, task rows, core list views. */
"use strict";
/* ---------- plug-in registries ---------- */
const ROUTES = [];   // fns(route) → meta | null   (meta: {kind, title, sub, defaults, placeholder, wide, noQuickAdd})
const BODY = {};     // kind → (meta) → html
const ACT = {};      // data-act name → (el, event, ctx {id, v, task}) → void
const AFTER = [];    // fns(meta) run after body render (bind non-delegated widgets)
const NAV_EXTRA = []; // sidebar items: {group, route, label, icon, count?: () => n}
const DRAWER_SECTIONS = []; // fns(task) → html inserted in the task drawer (after Relations)
const ROW_META = []; // fns(task) → html string (extra row-meta chips) or ""
const SETTINGS_SECTIONS = []; // {id, title: () => string, html: () => string} — extra Settings sections (rendered by ui-flows.js)
const L = (k, v) => (typeof I18n !== "undefined" ? I18n.t(k, v) : k); // shell i18n shorthand (see js/i18n.js)
function addStyle(css) { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); }

/* ---------- render loop ---------- */
let rq = false, bodyDeferred = false, headKey = null;
function scheduleRender() { if (rq) return; rq = true; requestAnimationFrame(() => { rq = false; render(); }); }
function typingIn(el) { const ae = document.activeElement; return ae && el.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !["checkbox", "radio", "file", "button"].includes(ae.type); }
function render() {
  if (document.body) { const dn = S.settings.density; document.body.classList.toggle("dens-compact", dn === "compact"); document.body.classList.toggle("dens-spacious", dn === "spacious"); }
  renderSide(); renderSync();
  if (S.dragging || typingIn($("#viewBody"))) bodyDeferred = true; else renderBody();
  const dr = $("#drawer"); if (S.openId && !dr.hidden && !typingIn(dr) && typeof renderDrawer === "function") renderDrawer();
  if (typeof renderAlerts === "function") renderAlerts();
  if (typeof renderBulkBar === "function") renderBulkBar();
}
document.addEventListener("focusout", () => setTimeout(() => { if (bodyDeferred && !typingIn($("#viewBody")) && !S.dragging) { bodyDeferred = false; renderBody(); } }, 0));
function renderSync() {
  const el = $("#sync"); if (!el) return;
  el.className = "sync " + (S.mode === "db" || S.mode === "device" ? "ok" : S.mode === "local" ? "local" : "");
  el.querySelector(".lbl").textContent = S.mode === "db" ? (S.ready ? L("shell.synced") : L("shell.openingLists")) : S.mode === "device" ? L("shell.device") : S.mode === "local" ? L("shell.local") : L("shell.opening");
}

/* ---------- area filter (Mindwtr: Selected → Excluded → Off; not applied to Inbox) ---------- */
function taskAreaId(t) { const p = S.projects[t.projectId]; return (p && p.areaId) || t.areaId || null; }
function areaFiltered(list) {
  const f = S.ui.areaFilter || {}; const sel = Object.keys(f).filter(k => f[k] === "in"), exc = Object.keys(f).filter(k => f[k] === "out");
  if (!sel.length && !exc.length || S.route === "inbox") return list;
  return list.filter(t => { const a = taskAreaId(t) || "__none"; if (exc.includes(a)) return false; return !sel.length || sel.includes(a); });
}

/* ---------- sidebar ---------- */
function counts() {
  const c = Engine.ctxOf(new Date(), S.settings); const ts = areaFiltered(all()); const later = Engine.laterMap(S.projects, all());
  const r = { inbox: all().filter(t => t.status === "inbox").length, myday: 0, today: 0, important: 0, next: 0, waiting: 0, someday: 0, reference: 0, focus: 0, proj: {} };
  ts.forEach(t => {
    if (t.status === "reference") r.reference++;
    if (!isOpen(t)) return;
    if (t.myDay === c.today) r.myday++;
    if (t.due && dateOf(t.due) <= c.today && t.status !== "someday" && t.status !== "reference") r.today++;
    if (t.starred) r.important++;
    if (Engine.isAvailable(t, c, later)) r.next++;
    if (t.status === "waiting") r.waiting++;
    if (t.status === "someday") r.someday++;
    if (t.focused && Engine.startDayArrived(t, c)) r.focus++;
    if (t.projectId) r.proj[t.projectId] = (r.proj[t.projectId] || 0) + 1;
  });
  return r;
}
function navBtn(route, label, icon, n, hot) {
  return `<button class="nav ${S.route === route ? "on" : ""}" data-act="nav" data-route="${esc(route)}">${ic(icon)}<span class="t">${esc(label)}</span>${n ? `<span class="n ${hot ? "hot" : ""}">${esc(n)}</span>` : ""}</button>`;
}
function projectNav(p, c, depth) {
  const kids = activeProjects().filter(x => x.parentId === p.id).sort((a, b) => a.name.localeCompare(b.name));
  const open = S.ui.expanded["p-" + p.id] !== false;
  let h = `<div class="pnav" style="--depth:${depth}" draggable="true" data-proj-drag="${p.id}">${kids.length ? `<button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="p-${p.id}" aria-label="Show sub-projects">${ic("arrowr")}</button>` : `<span class="twisty"></span>`}<button class="nav ${S.route === "project-" + p.id ? "on" : ""}" data-act="nav" data-route="project-${p.id}"><span class="dot" style="background:${esc(p.color || areaColor(p.areaId) || "var(--muted)")}"></span><span class="t">${esc(p.name)}</span>${p.focused ? ic("focus", "i mini") : ""}${p.status !== "active" ? `<span class="n">${esc(p.status)}</span>` : c.proj[p.id] ? `<span class="n">${c.proj[p.id]}</span>` : ""}</button></div>`;
  if (open) kids.forEach(k => { h += projectNav(k, c, depth + 1); });
  return h;
}
const areaColor = id => { const a = areaById(id); return a && a.color; };
function renderSide() {
  const c = counts(); const T = today(); const st = S.settings;
  const reviewDue = !st.lastReview || diffDays(st.lastReview, T) >= 7;
  let h = `<div class="brand"><svg viewBox="0 0 26 26" aria-hidden="true"><path d="M4 22 22 4M4 13l9 9M13 4l9 9M4 4l18 18M13 22 22 13M4 13 13 4"/><rect x="2.5" y="2.5" width="21" height="21" rx="4"/></svg><b>Trellis</b></div>`;
  h += `<div class="nav-group">${navBtn("inbox", L("nav.inbox"), "inbox", c.inbox, c.inbox > 0)}${navBtn("focus", L("nav.focus"), "focus", c.focus)}${navBtn("myday", L("nav.myday"), "sun", c.myday)}${navBtn("today", L("nav.today"), "today", c.today)}${navBtn("upcoming", L("nav.upcoming"), "upcoming", "")}${navBtn("calendar", L("nav.calendar"), "cal", "")}${navBtn("important", L("nav.important"), "star", c.important)}</div>`;
  h += `<div class="nav-group"><div class="nav-label">${esc(L("nav.gtd"))}</div>${navBtn("next", L("nav.next"), "next", c.next)}${navBtn("waiting", L("nav.waiting"), "wait", c.waiting)}${navBtn("someday", L("nav.someday"), "someday", c.someday)}${navBtn("reference", L("nav.reference"), "ref", c.reference)}
    ${navBtn("review", L("nav.weeklyReview"), "review", reviewDue ? L("nav.reviewDue") : "", reviewDue)}${navBtn("daily", L("nav.dailyReview"), "sun", "")}${NAV_EXTRA.filter(x => x.group === "gtd").map(x => navBtn(x.route, x.label, x.icon, x.count ? x.count() : "")).join("")}</div>`;
  const areas = st.areas || [];
  const roots = activeProjects().filter(p => !p.parentId || !S.projects[p.parentId] || S.projects[p.parentId].deletedAt || S.projects[p.parentId].status === "archived");
  let ph = "";
  const favs = roots.filter(p => p.favorite);
  if (favs.length) ph += `<div class="area-name">${ic("star", "i mini")} ${esc(L("nav.favourites"))}</div>` + favs.map(p => projectNav(p, c, 0)).join("");
  areas.forEach(a => {
    const ps = roots.filter(p => p.areaId === a.id && !p.favorite).sort((x, y) => (y.focused - x.focused) || (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
    const f = (S.ui.areaFilter || {})[a.id];
    ph += `<div class="area-name area-drop" data-area-drop="${a.id}"><button class="area-filter ${f || ""}" data-act="area-cycle" data-v="${a.id}" title="Filter by area: selected → excluded → off">${f === "in" ? ic("check", "i mini") : f === "out" ? ic("x", "i mini") : `<span class="dot" style="background:${esc(a.color || "var(--muted)")};margin:0"></span>`}</button><span>${esc(a.name)}</span></div>` + ps.map(p => projectNav(p, c, 0)).join("");
  });
  const loose = roots.filter(p => (!p.areaId || !areaById(p.areaId)) && !p.favorite).sort((x, y) => (y.focused - x.focused) || x.name.localeCompare(y.name));
  if (loose.length) ph += `<div class="area-name area-drop" data-area-drop="">${areas.length ? esc(L("nav.noArea")) : ""}</div>` + loose.map(p => projectNav(p, c, 0)).join("");
  h += `<div class="nav-group"><div class="nav-label">${esc(L("nav.projects"))}<span><button data-act="new-area" aria-label="${esc(L("nav.newArea"))}" title="${esc(L("nav.newArea"))}">${ic("area")}</button><button data-act="new-project" aria-label="${esc(L("nav.newProject"))}" title="${esc(L("nav.newProject"))}">${ic("plus")}</button></span></div>${ph || `<div class="area-name">${esc(L("nav.noProjects"))}</div>`}</div>`;
  h += `<div class="nav-group"><div class="nav-label">${esc(L("nav.filters"))}<button data-act="new-filter" aria-label="${esc(L("nav.newFilter"))}" title="${esc(L("nav.newFilter"))}">${ic("plus")}</button></div>${(st.filters || []).slice().sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || a.name.localeCompare(b.name)).map(f => navBtn("filter-" + f.id, f.name, f.favorite ? "star" : "filter", safeCount(f.query))).join("")}</div>`;
  h += `<div class="nav-group"><div class="nav-label">${esc(L("nav.more"))}</div>${navBtn("contexts", L("nav.contexts"), "at", "")}${navBtn("people", L("nav.people"), "people", "")}${navBtn("board", L("nav.board"), "board", "")}${navBtn("history", L("nav.history"), "history", "")}${navBtn("progress", L("nav.progress"), "chart", "")}${navBtn("trash", L("nav.trash"), "trash", Object.values(S.tasks).filter(t => t.deletedAt).length || "")}${NAV_EXTRA.filter(x => x.group === "more").map(x => navBtn(x.route, x.label, x.icon, x.count ? x.count() : "")).join("")}</div>`;
  $("#side").innerHTML = h;
}
function safeCount(q) { try { return all().filter(compileFilter(q).test).length; } catch (e) { return ""; } }
function compileFilter(q) {
  const projects = {}; Object.values(S.projects).forEach(p => { projects[p.id] = { name: p.name, parentId: p.parentId }; });
  const areas = {}; (S.settings.areas || []).forEach(a => { areas[a.id] = { name: a.name }; });
  if (typeof Filter === "undefined") return { test: () => true, errors: [] };
  return Filter.compile(q, { now: new Date(), projects, areas, includeNulls: false, weekStart: S.settings.weekStart || 1 });
}

/* ---------- task rows ---------- */
function rowMeta(t, o = {}) {
  const T = today(); const p = S.projects[t.projectId]; const meta = [];
  const overdue = isOpen(t) && t.due && dateOf(t.due) < T;
  if (t.due) meta.push(`<span class="${overdue ? "m-over" : dateOf(t.due) === T ? "m-today" : ""}">${overdue ? ic("clock") : ic("today")}${fmtWhen(t.due)}</span>`);
  if (t.recurrence) meta.push(`<span title="${esc(typeof Recur !== "undefined" ? Recur.describe(t.recurrence) : "Repeats")}">${ic("repeat")}</span>`);
  if (t.start && !Engine.startPassed(t, ctx())) meta.push(`<span>${ic("play")}Starts ${fmtWhen(t.start)}</span>`);
  if (t.reviewAt && isOpen(t)) meta.push(`<span class="${dateOf(t.reviewAt) <= T ? "m-today" : ""}">${ic("review")}Review ${fmtDate(t.reviewAt)}</span>`);
  const rems = activeReminderTimes(t).filter(x => x.at > nowStr());
  if (rems.length && isOpen(t)) meta.push(`<span title="Reminder">${ic("bell")}${fmtWhen(rems[0].at)}${rems.length > 1 ? ` +${rems.length - 1}` : ""}</span>`);
  if (t.myDay === T && S.route !== "myday") meta.push(`<span>${ic("sun")}My Day</span>`);
  if (t.assignee && !o.noPerson) meta.push(`<span>${ic("person")}${esc(t.assignee)}</span>`);
  (t.contexts || []).forEach(c => meta.push(`<span>@${esc(c)}</span>`));
  (t.tags || []).forEach(l => meta.push(`<span class="m-label" style="color:${esc(tagColor(l))}">#${esc(l)}</span>`));
  if (t.priority && S.settings.priorities && t.priority >= (S.settings.minPriorityBadge || 1)) meta.push(`<span class="prio ${prioClass(t.priority)}">${esc(prioLabel(t.priority))}</span>`);
  if (t.estimate) meta.push(`<span>${ic("clock")}${fmtEst(t.estimate)}</span>`);
  if (t.energy) meta.push(`<span>${ic("bolt")}${esc(t.energy)}</span>`);
  if ((t.steps || []).length) { const d = t.steps.filter(s => s.done).length; meta.push(`<span class="${d === t.steps.length ? "m-today" : ""}">${ic("steps")}${d}/${t.steps.length}</span>`); }
  if (t.notes) meta.push(`<span>${ic("note")}</span>`);
  if ((t.attachments || []).length + (t.links || []).length) meta.push(`<span>${ic("clip")}${t.attachments.length + t.links.length}</span>`);
  if ((t.comments || []).length) meta.push(`<span>${ic("note")}${t.comments.length}</span>`);
  if ((t.pushCount || 0) >= 3) meta.push(`<span class="m-over" title="Postponed ${t.pushCount} times">${ic("hourglass")}${t.pushCount}</span>`);
  if (Engine.isBlocked(t, S.tasks)) meta.push(`<span class="m-over">${ic("lock")}Blocked</span>`);
  if (o.showStatus && !["next", "done"].includes(t.status)) meta.push(`<span>${esc(STATUS[t.status])}</span>`);
  if (t.cancelled) meta.push(`<span>Cancelled</span>`);
  if (p && !o.noProject) meta.push(`<span><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin:0;width:8px;height:8px"></span>${esc(p.name)}${p.identifier && t.num ? ` <span class="mono">${esc(p.identifier)}-${t.num}</span>` : ""}</span>`);
  ROW_META.forEach(fn => { try { const x = fn(t); if (x) meta.push(x); } catch (e) {} });
  if (o.extra) meta.push(o.extra);
  return meta;
}
function rowHTML(t, o = {}) {
  const meta = rowMeta(t, o); const done = isDoneStatus(t);
  return `<div class="row ${done ? "is-done" : ""} ${S.openId === t.id ? "sel" : ""} ${o.later ? "is-later" : ""} ${S.sel.has(t.id) ? "picked" : ""}" data-act="open" data-id="${t.id}" ${t.color ? `style="--tc:${esc(t.color)}"` : ""} ${o.drag ? `draggable="true" data-drag-task="${t.id}"` : ""}>
    ${S.sel.size ? `<input type="checkbox" class="pick" data-act="pick" data-id="${t.id}" ${S.sel.has(t.id) ? "checked" : ""} aria-label="Select task">` : ""}
    <button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="${done ? "Mark not done" : "Complete"}">${ic("check")}</button>
    <div class="row-main"><div class="row-title">${t.color ? `<span class="tdot"></span>` : ""}${esc(t.title) || "<em>Untitled</em>"}${o.later ? ` <span class="later-tag">Later in sequence</span>` : ""}</div>${meta.length ? `<div class="row-meta">${meta.join("")}</div>` : ""}</div>
    ${o.actions || ""}
    ${t.status !== "reference" && !done ? `<button class="tog focus ${t.focused ? "on" : ""}" data-act="focus" data-id="${t.id}" aria-label="Today's Focus" title="Today's Focus">${ic("focus")}</button>` : ""}
    <button class="tog star ${t.starred ? "on" : ""}" data-act="star" data-id="${t.id}" aria-label="Important" title="Important">${ic("star")}</button></div>`;
}
const listHTML = (ts, o) => `<div class="list">${ts.map(t => rowHTML(t, typeof o === "function" ? o(t) : o)).join("")}</div>`;
function groupHTML(title, ts, o = {}) {
  if (!ts.length && !o.always) return "";
  const key = o.key; const collapsed = key && S.ui.expanded[key] === false || (key && o.collapsed && S.ui.expanded[key] !== true);
  return `<div class="group"><div class="group-h ${o.cls || ""}">${key ? `<button class="twisty ${collapsed ? "" : "open"}" data-act="twist" data-v="${esc(key)}" data-default="${o.collapsed ? "closed" : "open"}" aria-label="Toggle group">${ic("arrowr")}</button>` : ""}${title}<span class="n">${ts.length}</span>${o.right || ""}</div>${collapsed ? "" : ts.length ? listHTML(ts, o.rowOpts || o) : (o.emptyText ? `<p class="muted pad">${o.emptyText}</p>` : "")}</div>`;
}
function doneToggle(key, done, o) {
  if (!done.length) return "";
  const on = S.ui.showDone[key];
  return `<button class="more-toggle" data-act="show-done" data-v="${esc(key)}">${ic(on ? "x" : "done")}${on ? "Hide" : "Show"} completed (${done.length})</button>${on ? listHTML(done.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)), o) : ""}`;
}
function emptyHTML(icon, title, text) { return `<div class="empty">${ic(icon, "art i")}<h3>${title}</h3><p>${text}</p></div>`; }

/* ---------- route meta ---------- */
function routeMeta(route) {
  for (const fn of ROUTES) { const m = fn(route); if (m) return m; }
  const T = today();
  const M = {
    inbox: { kind: "inbox", title: L("route.inbox.title"), sub: L("route.inbox.sub"), defaults: { status: "inbox" }, placeholder: "Capture a thought, task or idea…", get actions() { return inboxActions(); } },
    focus: { kind: "focus", title: L("route.focus.title"), sub: L("route.focus.sub"), defaults: { status: "next" }, placeholder: "Add a next action" },
    myday: { kind: "myday", title: L("route.myday.title"), sub: parseYmd(T).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }), defaults: { myDay: T, status: "next" }, placeholder: "Add a task for today" },
    today: { kind: "today", title: L("route.today.title"), sub: L("route.today.sub"), get defaults() { return { due: today(), status: "next" }; }, placeholder: "Add a task due today" },
    upcoming: { kind: "upcoming", title: L("route.upcoming.title"), sub: L("route.upcoming.sub"), get defaults() { return { due: addDays(today(), 1), status: "next" }; }, placeholder: "Add a task (defaults to tomorrow)" },
    important: { kind: "important", title: L("route.important.title"), sub: L("route.important.sub"), defaults: { starred: true, status: "next" }, placeholder: "Add an important task" },
    next: { kind: "next", title: L("route.next.title"), sub: L("route.next.sub"), defaults: { status: "next" }, placeholder: "Add a next action, e.g. Call Sam about quote @phone" },
    waiting: { kind: "waiting", title: L("route.waiting.title"), sub: L("route.waiting.sub"), defaults: { status: "waiting" }, placeholder: "What are you waiting for?" },
    someday: { kind: "someday", title: L("route.someday.title"), sub: L("route.someday.sub"), defaults: { status: "someday" }, placeholder: "Add an idea for someday" },
    reference: { kind: "reference", title: L("route.reference.title"), sub: L("route.reference.sub"), defaults: { status: "reference" }, placeholder: "Add reference material" },
    history: { kind: "history", title: L("route.history.title"), noQuickAdd: true },
    trash: { kind: "trash", title: L("route.trash.title"), noQuickAdd: true },
    progress: { kind: "progress", title: L("route.progress.title"), noQuickAdd: true },
    contexts: { kind: "contexts", title: L("route.contexts.title"), noQuickAdd: true },
    people: { kind: "people", title: L("route.people.title"), noQuickAdd: true },
    board: { kind: "board", title: L("route.board.title"), sub: L("route.board.sub"), defaults: { status: "inbox" }, wide: true },
    search: { kind: "search", title: L("route.search.title"), noQuickAdd: true },
  };
  return M[route] || null;
}

/* ---------- head + quick add ---------- */
function renderHead(m) {
  const vh = $("#viewHead");
  headKey = (S.search ? "search:" : "") + S.route + ":" + (m && m.headKey || "");
  $("#view").classList.toggle("wide", !!(m && m.wide));
  if (!m || m.noHead) { vh.innerHTML = ""; return; }
  const mode = S.settings.quickAddMode || "trellis";
  vh.innerHTML = `${m.customHead ? "" : `<div class="vh"><div><h1>${esc(m.title)}</h1>${m.sub ? `<div class="sub ${m.subMono ? "mono" : ""}">${esc(m.sub)}</div>` : ""}</div><div class="vh-actions">${m.actions || ""}</div></div>`}
    ${m.noQuickAdd ? "" : `<form class="qa" id="qaForm" autocomplete="off"><span class="plus">${ic("plus")}</span><textarea id="qa" rows="1" placeholder="${esc(m.placeholder || "Add a task")}" aria-label="Add a task"></textarea><button type="button" class="icon-btn" data-act="qa-help" aria-label="Quick add syntax" title="Quick add syntax (${esc(mode)} style)"><span class="mono" style="font-size:13px;width:18px;text-align:center">?</span></button></form>
    <div class="qa-preview" id="qaPreview"></div>
    <div class="qa-help" id="qaHelp" ${S.ui.qaHelp ? "" : "hidden"}>${(typeof QuickAdd !== "undefined" ? QuickAdd.help(mode) : []).map(([a, b]) => `<div><code>${esc(a)}</code> ${esc(b)}</div>`).join("")}<div class="muted">Style: <b>${esc(mode)}</b>. Change it in Settings. Shift+Enter or paste several lines to add one task per line; indent a line to make it a subtask.</div></div>`}`;
}
function qaOpts() {
  return { mode: S.settings.quickAddMode || "trellis", now: new Date(), projects: activeProjects().map(p => ({ id: p.id, name: p.name })), areas: (S.settings.areas || []).map(a => ({ id: a.id, name: a.name })),
    people: (S.settings.people || []).map(p => p.name), settings: { detectDates: S.settings.detectDates !== false, cleanDates: S.settings.cleanDates !== false, defaultDueTime: S.settings.defaultDueTime || null, weekStart: S.settings.weekStart || 1 } };
}
function parseQuick(text) { return typeof QuickAdd !== "undefined" ? QuickAdd.parse(text, qaOpts()) : { title: text, contexts: [], tags: [], reminders: [], links: [], chips: [], warnings: [] }; }
function previewChips(p) {
  return (p.chips || []).map(ch => `<span class="chip">${esc(ch.label)}</span>`).join("") + (p.warnings || []).map(w => `<span class="chip warnchip">${esc(w)}</span>`).join("");
}
/** Turn a parse result into task fields merged over view defaults. */
function fieldsFromParsed(p, defaults = {}) {
  const f = Object.assign({}, defaults, { title: p.title });
  if (p.newProjectName) { const pr = createProject({ name: p.newProjectName.replace(/_/g, " ") }); f.projectId = pr.id; }
  ["projectId", "areaId", "priority", "energy", "estimate", "start", "due", "end", "reviewAt", "recurrence", "notes", "status", "focused", "starred"].forEach(k => { if (p[k] !== undefined) f[k] = p[k]; });
  if (p.assignee) f.assignee = ensurePerson(p.assignee);
  if (p.contexts && p.contexts.length) f.contexts = [...new Set([...(defaults.contexts || []), ...p.contexts.map(ensureContext)])];
  if (p.tags && p.tags.length) f.tags = [...new Set([...(defaults.tags || []), ...p.tags.map(ensureTag)])];
  if (p.links && p.links.length) f.links = p.links;
  if (p.reminders && p.reminders.length) f.reminders = p.reminders.map(r => Object.assign({ id: newId() }, r));
  if (p.myDay) f.myDay = today();
  if (f.recurrence && !f.recurrence.ends) f.recurrence.ends = { type: "never" };
  return f;
}
function quickAdd(text, defaults = {}, opts = {}) {
  if (!text.trim()) return null;
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (lines.length > 1 && typeof QuickAdd !== "undefined") return batchAdd(text, defaults, opts);
  const p = parseQuick(text.trim());
  if (!p.title) p.title = text.trim();
  const t = createTask(fieldsFromParsed(p, defaults), { implicitStatus: !p.status });
  if (!opts.silent) toast(`Added to ${whereLabel(t)}`, () => purgeTask(t.id));
  return t;
}
function batchAdd(text, defaults, opts = {}) {
  const rows = QuickAdd.parseBatch(text, qaOpts());
  const stack = []; const made = [];
  rows.forEach(r => {
    if (!r.parsed.title) r.parsed.title = r.line.trim();
    const t = createTask(fieldsFromParsed(r.parsed, defaults), { implicitStatus: !r.parsed.status });
    while (stack.length && stack[stack.length - 1].depth >= r.depth) stack.pop();
    if (stack.length) relateTasks(stack[stack.length - 1].id, t.id, "subtask");
    stack.push({ id: t.id, depth: r.depth }); made.push(t);
  });
  if (!opts.silent) toast(`Added ${made.length} task${made.length === 1 ? "" : "s"}`, () => made.forEach(t => purgeTask(t.id)));
  return made[0];
}
function whereLabel(t) { return t.status === "inbox" ? "Inbox" : t.projectId && S.projects[t.projectId] ? S.projects[t.projectId].name : STATUS[t.status]; }

/* ---------- body ---------- */
function renderBody() {
  bodyDeferred = false;
  const vb = $("#viewBody");
  const m = routeMeta(S.search ? "search" : S.route);
  const key = (S.search ? "search:" : "") + S.route + ":" + (m && m.headKey || "");
  if (key !== headKey) renderHead(m);
  if (!S.ready) { vb.innerHTML = S.loadError ? `<div class="banner">Couldn't reach your saved tasks. Check your connection, then reopen this page.</div>` : `<div class="empty"><p>Opening your lists…</p></div>`; return; }
  if (!m) { go(S.settings.homeRoute || "focus"); return; }
  let h = "";
  if (S.mode === "local") h += `<div class="banner">${esc(L("shell.localBanner"))}</div>`;
  const fn = BODY[m.kind];
  h += fn ? fn(m) : `<p class="muted">This view is loading.</p>`;
  vb.innerHTML = h;
  AFTER.forEach(f => { try { f(m); } catch (e) { console.error(e); } });
}
function onboarding() {
  if (Object.keys(S.tasks).length || Object.keys(S.projects).length) return "";
  return `<div class="callout" style="margin-top:18px"><p><b>Your lists are empty.</b> Type in the box above to capture your first task, or load a few example tasks to see how everything fits together.</p><button class="btn primary" data-act="examples">Load example tasks</button></div>`;
}

/* ---------- list views ---------- */
const byDefault = (a, b) => isDoneStatus(a) - isDoneStatus(b) || (b.priority || 0) - (a.priority || 0) || (a.due || "9999").localeCompare(b.due || "9999") || (a.createdAt || 0) - (b.createdAt || 0);
BODY.inbox = m => {
  const ts = all().filter(t => t.status === "inbox").sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const back = Engine.clarifyQueue(all(), ctx()).filter(t => t.status === "someday");
  const session = all().filter(t => (S.sessionDone || []).includes(t.id));
  let h = ts.length ? listHTML(ts) : emptyHTML("inbox", "Inbox zero", "Nothing waiting to be clarified. Capture anything on your mind above, or run a Mind Sweep.");
  if (back.length) h += groupHTML("Back to clarify", back, { rowOpts: { showStatus: true } });
  if (session.length) h += groupHTML("Completed in this session", session, { key: "inbox-session", collapsed: true });
  return h + onboarding();
};
const inboxActions = () => `<button class="btn" data-act="mindsweep">${ic("sweep")}Mind sweep</button><button class="btn" data-act="braindump">${ic(CAP.sample ? "spark" : "list")}Paste list</button><button class="btn primary" data-act="process">${ic("arrowr")}Process inbox</button>`;
BODY.myday = () => {
  const T = today(); const ts = areaFiltered(all()).filter(t => t.myDay === T);
  const open = ts.filter(isOpen).sort(byDefault), done = ts.filter(t => !isOpen(t));
  const sugg = areaFiltered(all()).filter(t => isOpen(t) && t.myDay !== T && (t.status === "next" || t.status === "inbox") && ((t.due && dateOf(t.due) <= addDays(T, 1)) || t.starred || t.priority >= 4)).sort(byDefault).slice(0, 6);
  let h = open.length ? listHTML(open) : emptyHTML("sun", "Plan your day", "Add a few tasks you want to finish today. My Day starts fresh every morning.");
  h += doneToggle("myday", done);
  if (sugg.length) h += `<div class="group"><div class="group-h">Suggestions<span class="n">${sugg.length}</span></div>${listHTML(sugg, t => ({ actions: `<button class="btn sm" data-act="myday-add" data-id="${t.id}">${ic("plus")}My Day</button>` }))}</div>`;
  return h + onboarding();
};
BODY.today = () => {
  const T = today(); const ts = areaFiltered(all()).filter(t => t.due && dateOf(t.due) <= T && !["someday", "reference"].includes(t.status));
  const over = ts.filter(t => isOpen(t) && dateOf(t.due) < T).sort(byDefault), tod = ts.filter(t => isOpen(t) && dateOf(t.due) === T).sort((a, b) => (a.due || "").localeCompare(b.due || "") || byDefault(a, b));
  const done = all().filter(t => t.status === "done" && t.completedAt && ymd(new Date(t.completedAt)) === T && t.due && dateOf(t.due) <= T);
  let h = groupHTML("Overdue", over, { cls: "overdue" }) + groupHTML(`Today <span class="n">${parseYmd(T).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>`, tod);
  if (!over.length && !tod.length) h += emptyHTML("today", "Nothing due today", "Enjoy the space, or pick something from Next Actions.");
  return h + doneToggle("today", done) + onboarding();
};
/* Vikunja Upcoming: date range (default today → +7 days) with "show overdue" and "show tasks without dates" */
BODY.upcoming = () => {
  const u = S.ui.upcoming; const T = today(); const end = addDays(T, u.days);
  const ts = areaFiltered(all()).filter(isOpen).filter(t => t.status !== "reference");
  const inRange = ts.filter(t => t.due && dateOf(t.due) >= T && dateOf(t.due) <= end);
  let h = `<div class="filters"><span class="lbl">Show</span>${[7, 14, 30].map(d => `<button class="chip btnchip ${u.days === d ? "on" : ""}" data-act="up-days" data-v="${d}">Next ${d} days</button>`).join("")}<label class="chip btnchip ${u.overdue ? "on" : ""}"><input type="checkbox" data-act="up-flag" data-v="overdue" ${u.overdue ? "checked" : ""} hidden>Overdue</label><label class="chip btnchip ${u.undated ? "on" : ""}"><input type="checkbox" data-act="up-flag" data-v="undated" ${u.undated ? "checked" : ""} hidden>Without dates</label></div>`;
  if (u.overdue) h += groupHTML("Overdue", ts.filter(t => t.due && dateOf(t.due) < T).sort(byDefault), { cls: "overdue" });
  for (let d = T; d <= end; d = addDays(d, 1)) { const g = inRange.filter(t => dateOf(t.due) === d).sort((a, b) => (a.due || "").localeCompare(b.due || "")); h += groupHTML(`${fmtDate(d)} <span class="n">${parseYmd(d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>`, g); }
  if (u.undated) h += groupHTML("Without a due date", ts.filter(t => !t.due).sort(byDefault), { key: "up-undated" });
  if (!inRange.length) h += `<p class="muted">Nothing due in the next ${u.days} days.</p>`;
  return h + onboarding();
};
BODY.important = () => { const ts = areaFiltered(all()).filter(t => t.starred); return (ts.filter(isOpen).length ? listHTML(ts.filter(isOpen).sort(byDefault), { showStatus: true }) : emptyHTML("star", "No important tasks", "Tap the star on any task to see it here.")) + doneToggle("important", ts.filter(t => !isOpen(t))); };

/* Next actions: Mindwtr include/exclude context chips (All/Any), hierarchy, group-by, energy/time */
function contextMatch(t, sel) { return (t.contexts || []).some(c => c === sel || c.startsWith(sel + "/")); }
function applyNextFilters(list) {
  const f = S.ui.nextFilter;
  const inc = f.ctx.filter(x => x.mode === "in").map(x => x.v), exc = f.ctx.filter(x => x.mode === "out").map(x => x.v);
  if (f.noContext) list = list.filter(t => !(t.contexts || []).length);
  if (inc.length) list = list.filter(t => f.ctxMode === "all" ? inc.every(c => contextMatch(t, c)) : inc.some(c => contextMatch(t, c)));
  if (exc.length) list = list.filter(t => !exc.some(c => contextMatch(t, c)));
  if (f.energy) { const order = { low: 1, medium: 2, high: 3 }; list = list.filter(t => !t.energy || order[t.energy] <= order[f.energy]); }
  if (f.time) list = list.filter(t => t.estimate && t.estimate <= f.time);
  return list;
}
function contextChips() {
  const f = S.ui.nextFilter; const used = allContexts();
  return `<div class="filters"><span class="lbl">Contexts</span>${used.map(c => { const s = f.ctx.find(x => x.v === c); return `<button class="chip btnchip ${s ? (s.mode === "in" ? "on" : "excl") : ""}" data-act="ctx-cycle" data-v="${esc(c)}" title="Click: include → exclude → off">@${esc(c)}</button>`; }).join("")}<button class="chip btnchip ${f.noContext ? "on" : ""}" data-act="no-ctx">No context</button>
    ${f.ctx.filter(x => x.mode === "in").length > 1 ? `<span class="seg sm">${["any", "all"].map(m => `<button class="${f.ctxMode === m ? "on" : ""}" data-act="ctx-mode" data-v="${m}">${m === "any" ? "Any" : "All"}</button>`).join("")}</span>` : ""}</div>
    <div class="filters"><span class="lbl">Energy I have</span>${["low", "medium", "high"].map(e => `<button class="chip btnchip ${f.energy === e ? "on" : ""}" data-act="nf" data-k="energy" data-v="${e}">${ic("bolt")}${e}</button>`).join("")}<span class="lbl" style="margin-left:10px">Time I have</span>${[15, 30, 60].map(v => `<button class="chip btnchip ${f.time === v ? "on" : ""}" data-act="nf" data-k="time" data-v="${v}">≤ ${fmtEst(v)}</button>`).join("")}</div>`;
}
function groupBy(list, how) {
  const groups = new Map(); const add = (k, label, t) => { if (!groups.has(k)) groups.set(k, { label, items: [] }); groups.get(k).items.push(t); };
  list.forEach(t => {
    if (how === "context") { const cs = (t.contexts || []).length ? t.contexts : [null]; cs.forEach(c => add(c || "~", c ? "@" + c : "No context", t)); }
    else if (how === "project") { const p = S.projects[t.projectId]; add(p ? p.id : "~", p ? p.name : "No project", t); }
    else if (how === "area") { const a = areaById(taskAreaId(t)); add(a ? a.id : "~", a ? a.name : "No area", t); }
    else if (how === "energy") add(t.energy || "~", t.energy ? t.energy[0].toUpperCase() + t.energy.slice(1) + " energy" : "No energy set", t);
    else if (how === "priority") add(String(9 - (t.priority || 0)), t.priority ? prioLabel(t.priority) : "No priority", t);
    else add("all", "", t);
  });
  return [...groups.entries()].sort((a, b) => (a[0] === "~") - (b[0] === "~") || a[0].localeCompare(b[0])).map(([, g]) => g);
}
function groupSelect(cur, act) { return `<label class="lbl">Group by <select class="ctl sm" data-act-change="${act}">${["none", "context", "project", "area", "energy", "priority"].map(g => `<option value="${g}" ${cur === g ? "selected" : ""}>${g === "none" ? "Nothing" : g[0].toUpperCase() + g.slice(1)}</option>`).join("")}</select></label>`; }
BODY.next = () => {
  const c = ctx(); const later = Engine.laterMap(S.projects, all());
  const avail = Engine.sortNext(applyNextFilters(areaFiltered(all()).filter(t => Engine.isAvailable(t, c, later))), c, S.settings.priorities);
  const how = S.ui.nextGroup || "context";
  let h = contextChips() + `<div class="filters">${groupSelect(how, "next-group")}</div>`;
  if (!avail.length) h += emptyHTML("next", "Nothing to do here", "Clear a filter, process your inbox, or add the next step for a project.");
  else if (how === "none") h += listHTML(avail);
  else groupBy(avail, how).forEach(g => { h += groupHTML(esc(g.label), g.items, { rowOpts: { noProject: how === "project" } }); });
  const deferred = areaFiltered(all()).filter(t => t.status === "next" && !Engine.isAvailable(t, c, later) && !later.has(t.id)).length;
  if (deferred) h += `<p class="muted" style="margin-top:14px">${deferred} deferred action${deferred > 1 ? "s" : ""} will appear on their start date. See Upcoming or Focus.</p>`;
  return h + onboarding();
};
BODY.waiting = () => {
  const c = ctx(); const ts = areaFiltered(all()).filter(t => t.status === "waiting");
  const due = ts.filter(t => Engine.followUpDue(t, c)), notYet = ts.filter(t => !Engine.followUpDue(t, c));
  const groups = {}; due.forEach(t => { const k = t.assignee || "Someone"; (groups[k] = groups[k] || []).push(t); });
  let h = Object.keys(groups).sort().map(k => groupHTML(`${ic("person")} ${esc(k)}`, groups[k].sort(byDefault), { rowOpts: { noPerson: true } })).join("");
  if (!due.length) h += emptyHTML("wait", notYet.length ? "No follow-ups due" : "Not waiting on anyone", notYet.length ? "Everything you're waiting for has a later follow-up date." : "Delegate a task from its details panel or while processing your inbox.");
  h += groupHTML("Not due yet", notYet.sort((a, b) => (a.reviewAt || a.start || "").localeCompare(b.reviewAt || b.start || "")), { key: "wait-notyet", collapsed: true });
  return h;
};
BODY.someday = () => {
  const c = ctx(); const ts = areaFiltered(all()).filter(t => t.status === "someday");
  const ready = ts.filter(t => !Engine.notDueYet(t, c)), notYet = ts.filter(t => Engine.notDueYet(t, c));
  const secs = S.settings.somedaySections || [];
  let h = "";
  secs.forEach(s => { h += groupHTML(esc(s.name), ready.filter(t => t.somedaySection === s.id), { key: "sd-" + s.id, always: true, emptyText: "Nothing here yet.", right: `<button class="icon-btn sm" data-act="del-sdsec" data-v="${s.id}" aria-label="Delete section">${ic("x")}</button>` }); });
  const loose = ready.filter(t => !secs.some(s => s.id === t.somedaySection));
  h += secs.length ? groupHTML("Unsorted", loose, { key: "sd-none" }) : (loose.length ? listHTML(loose) : "");
  const sp = Object.values(S.projects).filter(p => !p.deletedAt && p.status === "someday");
  if (sp.length) h += `<div class="group"><div class="group-h">Someday projects<span class="n">${sp.length}</span></div><div class="list">${sp.map(p => `<button class="row" data-act="nav" data-route="project-${p.id}" style="width:100%;text-align:left"><span class="dot" style="background:${esc(p.color)};margin-top:5px"></span><div class="row-main"><div class="row-title">${esc(p.name)}</div></div></button>`).join("")}</div></div>`;
  if (!ready.length && !sp.length) h += emptyHTML("someday", "No someday ideas", "Park ideas here so they stop nagging you.");
  h += groupHTML("Not due yet", notYet, { key: "sd-notyet", collapsed: true });
  h += `<form class="inline-add" data-form="sdsec"><input class="ctl" name="name" placeholder="+ New someday section" aria-label="New someday section"></form>`;
  return h;
};
BODY.reference = () => {
  const q = (S.ui.refSearch || "").toLowerCase().split(/\s+/).filter(Boolean);
  const ts = areaFiltered(all()).filter(t => t.status === "reference").filter(t => q.every(w => (t.title + " " + (t.notes || "")).toLowerCase().includes(w))).sort((a, b) => a.title.localeCompare(b.title));
  return `<div class="filters"><input class="ctl" id="refSearch" placeholder="Search reference…" value="${esc(S.ui.refSearch || "")}" aria-label="Search reference"></div>` + (ts.length ? listHTML(ts) : emptyHTML("ref", "No reference items", "Keep notes and info here that need no action."));
};
BODY.search = () => {
  const q = S.search; let list = [];
  let errs = [];
  try { const f = compileFilter(q); errs = f.errors || []; list = Object.values(S.tasks).filter(t => !t.deletedAt).filter(f.test); } catch (e) { errs = [String(e.message || e)]; }
  if (!list.length && !errs.length) { const w = q.toLowerCase(); list = all().filter(t => (t.title + " " + (t.notes || "") + " " + (t.assignee || "")).toLowerCase().includes(w)); }
  list.sort(byDefault);
  return `<div class="vh"><div><h1>Search</h1><div class="sub">${list.length} result${list.length === 1 ? "" : "s"} for <span class="mono">${esc(q)}</span>${errs.length ? ` · ${esc(errs[0])}` : ""}</div></div><div class="vh-actions"><button class="btn" data-act="save-search">${ic("filter")}Save as filter</button></div></div>
    <p class="muted" style="font-size:12px">Search operators: <span class="code">status:next</span> <span class="code">@phone</span> <span class="code">#tag</span> <span class="code">project:Home</span> <span class="code">due:&lt;=7d</span> <span class="code">-status:done</span> <span class="code">OR</span>, or Vikunja filters like <span class="code">priority &gt;= 3 &amp;&amp; dueDate &lt; now+7d</span>.</p>` + (list.length ? listHTML(list, { showStatus: true }) : emptyHTML("filter", "No results", "Try a different word or operator."));
};
