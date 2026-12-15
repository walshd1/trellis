/* Trellis UI shell, part 7 of 9, route meta (routeMeta; layer routeMeta), the view header (renderHead) and the
 * quick-add bar (parse options, QA_LAYERS, chips, adding one task or a pasted list; pipes quickadd:chips, quickadd:fields;
 * layer quickAdd).
 * Loaded by a classic script tag in index.html after js/core/ui-rows.js. Tests: test/ui-flows.smoke.js,
 * test/features.smoke.js. */
"use strict";
/* ---------- route meta ---------- */
function routeMeta(route) { return Layers.run("routeMeta", routeMetaBase, arguments, this); }
/** The view description of a route (title, sub, quick-add defaults and placeholder, header actions, toolbar, headKey
 * …): from a registered ROUTES function first, else the built-in lists; null for an unknown route. */
function routeMetaBase(route) {
  for (const fn of ROUTES) { const m = fn(route); if (m) return m; }
  const T = today();
  const M = {
    inbox: { kind: "inbox", title: L("route.inbox.title"), sub: L("route.inbox.sub"), defaults: { status: "inbox" }, get placeholder() { return LX("ix.ph.inbox", "Capture a thought, task or idea…"); }, get actions() { return inboxActions(); }, toolbar: "inbox" },
    focus: { kind: "focus", title: L("route.focus.title"), sub: L("route.focus.sub"), defaults: { status: "next" }, get placeholder() { return LX("ix.ph.focus", "Add a next action"); }, toolbar: "focus",
      get actions() { return typeof focusActions === "function" ? focusActions() : ""; }, get headKey() { return typeof focusHeadKey === "function" ? focusHeadKey() : ""; } },
    myday: { kind: "myday", title: L("route.myday.title"), sub: calLong(T, { weekday: "long", month: "long", day: "numeric" }), defaults: { myDay: T, status: "next" }, get placeholder() { return LX("ix.ph.myday", "Add a task for today"); } },
    today: { kind: "today", title: L("route.today.title"), sub: L("route.today.sub"), get defaults() { return { due: today(), status: "next" }; }, get placeholder() { return LX("ix.ph.today", "Add a task due today"); } },
    upcoming: { kind: "upcoming", title: L("route.upcoming.title"), sub: L("route.upcoming.sub"), get defaults() { return { due: addDays(today(), 1), status: "next" }; }, get placeholder() { return LX("ix.ph.upcoming", "Add a task (defaults to tomorrow)"); } },
    important: { kind: "important", title: L("route.important.title"), sub: L("route.important.sub"), defaults: { starred: true, status: "next" }, get placeholder() { return LX("ix.ph.important", "Add an important task"); } },
    next: { kind: "next", title: L("route.next.title"), sub: L("route.next.sub"), defaults: { status: "next" }, get placeholder() { return LX("ix.ph.next", "Add a next action, e.g. Call Sam about quote @phone"); }, toolbar: "next",
      get actions() { return filtersPopHTML("next"); }, get headKey() { return filterKey("next"); } },
    waiting: { kind: "waiting", title: L("route.waiting.title"), sub: L("route.waiting.sub"), defaults: { status: "waiting" }, get placeholder() { return LX("ix.ph.waiting", "What are you waiting for?"); }, toolbar: "waiting" },
    someday: { kind: "someday", title: L("route.someday.title"), sub: L("route.someday.sub"), defaults: { status: "someday" }, get placeholder() { return LX("ix.ph.someday", "Add an idea for someday"); }, toolbar: "someday" },
    reference: { kind: "reference", title: L("route.reference.title"), sub: L("route.reference.sub"), defaults: { status: "reference" }, get placeholder() { return LX("ix.ph.reference", "Add reference material"); }, toolbar: "reference" },
    history: { kind: "history", title: L("route.history.title"), noQuickAdd: true, toolbar: "history" },
    trash: { kind: "trash", title: L("route.trash.title"), noQuickAdd: true },
    progress: { kind: "progress", title: L("route.progress.title"), noQuickAdd: true },
    contexts: { kind: "contexts", title: L("route.contexts.title"), noQuickAdd: true },
    people: { kind: "people", title: L("route.people.title"), noQuickAdd: true },
    board: { kind: "board", title: L("route.board.title"), sub: L("route.board.sub"), defaults: { status: "inbox" }, wide: true,
      get actions() { return typeof boardActions === "function" ? boardActions() : ""; }, get headKey() { return filterKey("board"); } },
    search: { kind: "search", title: L("route.search.title"), noQuickAdd: true, noHead: typeof searchHeadActions !== "function", get toolbar() { return typeof searchHeadActions === "function" ? "search" : undefined; },
      get actions() { return typeof searchHeadActions === "function" ? searchHeadActions() : ""; }, get headKey() { return filterKey("search") + "|" + S.search; } },
  };
  return M[route] || null;
}

/* ---------- head + quick add ---------- */
// "!" while the route has no meta yet: a page whose route a later script adds (js/tasks/todoist-ticktick-extras.js
// "tomorrow"), drawn while the library was still opening, got an empty head and kept it, its key being the same once
// the meta arrived (fixes-ui FX-01)
const headKeyOf = m => (S.search ? "search:" : "") + S.route + ":" + (m ? m.headKey || "" : "!") + ":" + (m && m.toolbar ? toolbarKey(m.toolbar) : "");
/** Draw the view header for route meta m: title, sub and actions, then the quick-add box with its preview and help
 * (keeping its text and focus across redraws); empty for noHead. */
function renderHead(m) {
  const vh = $("#viewHead");
  headKey = headKeyOf(m);
  $("#view").classList.toggle("wide", !!(m && m.wide));
  const tt = $("#topTitle"); if (tt) tt.textContent = m ? m.title || "" : "";
  const qaOld = $("#qa"); const qaVal = qaOld ? qaOld.value : ""; const qaFocus = qaOld && document.activeElement === qaOld;
  if (!m || m.noHead) { vh.innerHTML = ""; return; }
  const mode = S.settings.quickAddMode || "mindwtr";
  vh.innerHTML = `${m.customHead ? "" : `<div class="vh"><div class="vh-t"><h1>${esc(m.title)}</h1>${m.sub ? `<div class="sub ${m.subMono ? "mono" : ""}">${esc(m.sub)}</div>` : ""}</div><div class="vh-actions">${m.actions || ""}${m.toolbar ? listToolbarHTML(m.toolbar) : ""}</div></div>`}
    ${m.noQuickAdd ? "" : `<form class="qa" id="qaForm" autocomplete="off"><span class="plus">${ic("plus")}</span><textarea id="qa" rows="1" placeholder="${esc(m.placeholder || LX("ix.addTask", "Add a task"))}" aria-label="${esc(LX("ix.addTask", "Add a task"))}"></textarea><button type="button" class="icon-btn" data-act="qa-help" aria-label="${esc(LX("ix.qaSyntax", "Quick add syntax"))}" title="${esc(LX("ix.qaSyntaxStyle", "Quick add syntax ({mode} style)", { mode }))}"><span class="mono" style="font-size:13px;width:18px;text-align:center">?</span></button></form>
    <div class="qa-preview" id="qaPreview"></div>
    <div class="qa-help" id="qaHelp" ${S.ui.qaHelp ? "" : "hidden"}>${(typeof QuickAdd !== "undefined" ? QuickAdd.help(mode) : []).map(([a, b]) => `<div><code>${esc(a)}</code> ${esc(b)}</div>`).join("")}<div class="muted">${esc(I7("qaStyle", "Style:"))} <b>${esc(mode)}</b>. ${esc(I7("qaHelpKeys", "Change it in Settings. Enter adds the task, Shift+Enter adds it and keeps the destination, Ctrl/Cmd+Enter adds it and opens it. Paste several lines to add one task per line (Shift+Enter then adds a line); indent a line to make it a subtask."))}</div></div>`}`;
  const qa = $("#qa"); if (qa && qaVal) { qa.value = qaVal; if (qaFocus) qa.focus(); }
}
/** The quick-add parser options from the current state: token style, now, language, active projects with sections,
 * areas, people and the date settings. */
function qaOpts() {
  return { mode: S.settings.quickAddMode || "mindwtr", now: wallNow(), lang: typeof I18n !== "undefined" ? I18n.lang : "en", projects: activeProjects().map(p => ({ id: p.id, name: p.name, parentId: p.parentId || null, sections: (p.sections || []).map(x => ({ id: x.id, name: x.title || x.name || "" })) })), templates: (S.settings.templates || []).map(x => ({ id: x.id, name: x.name })), areas: visibleAreas().map(a => ({ id: a.id, name: a.name })),
    people: (S.settings.people || []).map(p => p.name), settings: { detectDates: S.settings.detectDates !== false, cleanDates: S.settings.cleanDates !== false, defaultDueTime: S.settings.defaultDueTime || null, weekStart: calWeekStart() }, plainDate: S.settings.plainDateMeans, repeatStrategy: S.settings.defaultRepeatStrategy, repeatMode: S.settings.defaultRepeatMode };
}
/* QA_LAYERS: fns(text, inner) → parsed, first pushed innermost; parseQuickBelow(fn, text): the layers pushed before fn
   (app/CONTRACT.md section 5). */
const QA_LAYERS = [];
function qaLayer(n, text) { return n > 0 ? QA_LAYERS[n - 1](text, s => qaLayer(n - 1, s)) : qaParse(text); }
function parseQuick(text) { return qaLayer(QA_LAYERS.length, text); }
const parseQuickBelow = (fn, text) => qaLayer(Math.max(0, QA_LAYERS.indexOf(fn)), text);
/** Parse quick-add text with QuickAdd (just the title when parse.js is missing); estimates are dropped while time
 * estimates are off. */
function qaParse(text) {
  const p = typeof QuickAdd !== "undefined" ? QuickAdd.parse(text, qaOpts()) : { title: text, contexts: [], tags: [], reminders: [], links: [], chips: [], warnings: [] };
  if (S.settings.estimates === false) { delete p.estimate; p.chips = (p.chips || []).filter(c => c.kind !== "estimate"); } // Time estimates feature off (Mindwtr)
  return p;
}
/** The chips (after the quickadd:chips pipe) and warnings of a parsed quick-add result as markup. */
function previewChips(p) {
  p = Pipes.run("quickadd:chips", p); // js/i18n/leftovers.js: chip labels in the UI language
  return (p.chips || []).map(ch => `<span class="chip">${esc(ch.label)}</span>`).join("") + (p.warnings || []).map(w => `<span class="chip warnchip">${esc(w)}</span>`).join("");
}
/** Turn a parse result into task fields merged over view defaults. */
function fieldsFromParsed(p, defaults = {}) {
  const f = Object.assign({}, defaults, { title: p.title });
  if (p.newProjectName) { const pr = createProject({ name: p.newProjectName.replace(/_/g, " ") }); f.projectId = pr.id; }
  ["projectId", "areaId", "priority", "energy", "estimate", "start", "due", "end", "reviewAt", "recurrence", "notes", "status", "focused", "starred"].forEach(k => { if (p[k] !== undefined) f[k] = p[k]; });
  ["planned", "sectionId"].forEach(k => { if (p[k] !== undefined) f[k] = p[k]; }); // quick-add /planned: ^date {deadline} and /section: (parse.js)
  if (p.assignee) f.assignee = ensurePerson(p.assignee);
  if (p.contexts && p.contexts.length) f.contexts = [...new Set([...(defaults.contexts || []), ...p.contexts.map(ensureContext)])];
  if (p.tags && p.tags.length) f.tags = [...new Set([...(defaults.tags || []), ...p.tags.map(ensureTag)])];
  if (p.links && p.links.length) f.links = p.links;
  if (p.reminders && p.reminders.length) f.reminders = p.reminders.map(r => Object.assign({ id: newId() }, r));
  if (p.myDay) f.myDay = today();
  if (f.recurrence && !f.recurrence.ends) f.recurrence.ends = { type: "never" };
  return Pipes.run("quickadd:fields", f, p, defaults); // time spent today, Todoist "* " titles, default times
}
function quickAdd(text, defaults = {}, opts = {}) { return Layers.run("quickAdd", quickAddBase, arguments, this); }
/** Add a task from quick-add text with its syntax (dates, #tags, several lines → several tasks). opts: silent (no toast),
 *  shared (text from a share or a trellis:// link: kept as the title, unparsed, while "Store shared text literally" is on, C08b). */
function quickAddBase(text, defaults = {}, opts = {}) {
  if (!text.trim()) return null;
  const literal = !!(opts.shared && S.settings.shareLiteral);
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (!literal && lines.length > 1 && typeof QuickAdd !== "undefined") return batchAdd(text, defaults, opts);
  const p = literal ? { title: lines.join(" ").trim() } : parseQuick(text.trim());
  if ((p.templateId || p.templateName) && typeof applyQuickTemplate === "function") return applyQuickTemplate(p, defaults, opts); // /template:Name (js/tasks/templates.js)
  if (!p.title) p.title = text.trim();
  const t = createTask(fieldsFromParsed(p, defaults), { implicitStatus: !p.status });
  if (!opts.silent) toast(I7("t.Addedto", "Added to {v}", { v: whereLabel(t) }), () => purgeTask(t.id));
  // Taskwarrior round 3 (bug 8): a virtual-tag name (#OVERDUE, +OVERDUE) was left out; say why, as the tag editors do
  if (!opts.silent && globalThis.TW2 && TW2.refuseTag) (p.warnings || []).forEach(w => { const m = /^\+([A-Z]+) is a virtual tag/.exec(w); if (m) TW2.refuseTag(m[1]); });
  return t;
}
/** Add several tasks from pasted text, one per line, indented lines as subtasks of the line above; toasts with Undo
 * unless opts.silent. Returns the first task. */
function batchAdd(text, defaults, opts = {}) {
  const rows = QuickAdd.parseBatch(text, qaOpts());
  const stack = []; const made = [];
  rows.forEach(r => {
    if (!r.parsed.title) r.parsed.title = r.line.trim();
    if (S.settings.estimates === false) delete r.parsed.estimate;
    const t = createTask(fieldsFromParsed(r.parsed, defaults), { implicitStatus: !r.parsed.status });
    while (stack.length && stack[stack.length - 1].depth >= r.depth) stack.pop();
    if (stack.length) relateTasks(stack[stack.length - 1].id, t.id, "subtask");
    stack.push({ id: t.id, depth: r.depth }); made.push(t);
  });
  if (!opts.silent) toast(I7("t.Addedtask", "{count, plural, one {Added # task} other {Added # tasks}}", { count: made.length }), () => made.forEach(t => purgeTask(t.id)));
  return made[0];
}
function whereLabel(t) { return t.status === "inbox" ? "Inbox" : t.projectId && S.projects[t.projectId] ? S.projects[t.projectId].name : STATUS[t.status]; }
