/* The html tag in the browser: render functions converted to it give the same markup as before, checked in the real
 * page because the code they use (Plane, PLV, rowsList, the Home layout, the Plane page helpers, the device settings, the task lists) is too wide to stand in for in a vm.
 *   HT-15 js/plane/home-ui.js custom analytics (every X axis, with and without a segment, count and points, all projects
 *         and one), the Home page (editing on and off) and each built-in widget: the same HTML as before
 *   HT-16 js/plane/home-widgets.js quick links, dashboards (bars, pie, line, table, number; a project, a filter, no
 *         source), status updates, the Add a widget bar and the edit-link dialog: the same HTML as before
 *   HT-17 js/plane/plane-pages.js project settings (states, estimates and their draft, labels, automations; page and
 *         dialog), the Cycles and cycle pages (burndown, transfer, by tag), Modules (list, gallery) and module pages, the
 *         cycle and module dialogs, Analytics (every X axis) and Stickies: the same HTML as before
 *   HT-18 js/plane/types-pages.js the Work item types section, Epics, Initiatives, an initiative page and its dialog
 *   HT-19 js/sync/devices-ui.js the Devices section (removed, legacy and no credential; the list with renaming, the
 *         current device, an error, tokens not tied to a device, activity and the administration link), the removal
 *         notices, the activity notices, the Remove dialog and every step of both pairing dialogs: the same HTML as before
 *   HT-20 js/review/review-wizard.js every step of the weekly and daily reviews (skipped steps, AI suggestions, a project
 *         to confirm, the Contexts step, no Focus step), the finished screens and the review overview with each filter
 *   HT-21 js/review/clarify.js every Clarify step (contexts and tags, a project's sections, people, extra project
 *         lines), Quick mode with each destination, an incubated item back to clarify and the inbox zero screen
 *   HT-22 js/notes/docs-publish-ui.js the Share dialog (no server, not yet published, published with a custom address,
 *         confirm unpublish, page or board, a view and a form), the share chooser and Settings → Published to the web
 *   HT-23 js/review/agendas.js the Agendas list, an agenda page (each item's options, confirm delete, history with minutes,
 *         the Minutes panel and its review), a meeting, a finished meeting, the templates page and its editor, the Finish,
 *         Save as template and Add to agenda dialogs, the drawer section and menu item and the People page button
 *   HT-24 js/notes/docs-org-ui.js All docs (list and grid, every grouping, filters, nothing found, a selection and its
 *         confirm), tag pages, collection and folder pages (list, grid, views, rules), the Add docs picker as it filters,
 *         Save as view, Rename and the page's Add to collection and Move to folder dialogs
 *   HT-25 js/notes/zettel-views.js every slip-box tab (filters, search and Create note, the inbox with its source form,
 *         the graph bar local and global with colour groups), a note page's head and panel of each kind, the hover
 *         preview and the Link a note, Merge, Make a task and Import dialogs
 *   HT-26 js/notes/zettel-more-ui.js the table and card views (filters, columns, selection, nothing found), the keyword
 *         register, writing statistics, the ID and folder settings, CSS snippets, note properties, the note tools and the
 *         Add property, Extract heading, Export, Compile and whiteboard dialogs and the focus bar
 *   HT-27 js/tasks/template-gallery-categories.js the Templates page's gallery and the gallery dialog (all, a search, a
 *         category, nothing found), the preview and the Use dialog, dated and undated
 *   HT-28 js/notes/zettel-note-tools.js the note head's tools (word goal set or not, source mode), the sidebar outline and
 *         local graph, the ID and word goal dialogs, ```query results, source mode and the #tag list
 *   HT-29 js/notes/citations.js citation chips, the References section, the hover card, the @ list in the editor and the
 *         bibliography page (all, filtered, nothing found, empty)
 *   HT-30 js/io/import-preview.js the import preview (new tasks, duplicates skipped or updated, Obsidian options, nothing
 *         to import, an error) and the progress and result dialogs
 *   HT-31 js/views/smart-list-pages.js the Countdowns page (with and without countdowns) and its delete confirmation,
 *         the habit calendar (two habits, two months), the focus note dialog and the Reschedule overdue dialog
 *   HT-32 js/taskwarrior/reports-ui.js the Report view (closed, options open, a saved filter's, empty) and History and
 *         burndown (every period, a project, a typed filter, nothing found)
 *   HT-33 js/taskwarrior/timers-and-stats-ui.js Active timers (with and without timers), the statistics, the properties
 *         report and the interval dialog (add, change)
 *   HT-35 js/notes/docs-ai-ui.js the "AI is not available" dialogs, the mind map menu, the thinking and answer dialogs, the
 *         slides deck and the chat panel (AI off, on, thinking, with and without messages and context)
 *   HT-36 js/integrations/plugins-api.js the shared plug-ins section (every approval state, the confirm steps, nothing
 *         shared) and the plug-in dialogs (alert, confirm, prompt, a form with every field type)
 *   HT-37 js/review/flows-data.js the Settings → Data dialogs: the export copy box, restore (unreadable, to review,
 *         merged), an import plan (long, short), its result, an import error and the CSV column mapper (with and
 *         without a title column)
 *   HT-38 js/integrations/omniproject.js the OmniProject section (before loading, not connected, connected with and
 *         without the catalogue, notifications and webhook)
 *   HT-39 js/tasks/time-tracking-pages.js the Habits page, the Boards list, a board, the board editor and the note
 *         dialog (each with and without content)
 *   HT-40 the same file: a counter's unit is escaped on the Habits page (it went in unescaped before the html tag)
 *   HT-41 js/integrations/nextcloud.js the Nextcloud section (before loading, loaded with two accounts, busy, bare) and
 *         the file picker (loading, listing a folder and the top, failing)
 *   HT-42 js/sync/account.js the Account section (loading, signed out in each view, signed in with and without
 *         devices, passkeys, organisations and billing) and its dialogs (passphrase steps, Add a passkey, the e-mail link
 *         dialogs, the organisation dialog as owner and as admin)
 *   HT-43 js/integrations/plugin-packages.js the plug-in packages section (a package under review in each form, the
 *         catalogue with installed, updatable and new entries, empty and not loaded, its address, messages, as an artifact)
 *   HT-44 js/integrations/workspace.js the Microsoft 365 and Google Workspace section (before loading, as an artifact,
 *         not set up, the connect forms, connected with every feature on and off, without push) and Link a cloud file
 *   HT-45 js/ai/chat.js the saved-chats list (each state), the answer actions, Add to page, the "Make changes" switch,
 *         the library's AI start button and the page chat's extra context options
 *   HT-46 js/notes/docs-comments-ui.js the comment panel (open threads with replies, mentions and links, editing, a
 *         delete to confirm, a thread selected, a draft, resolved, empty)
 *   HT-47 js/calendar/external-calendars-ui.js Settings → External calendars (no feeds; a coloured feed, a feed split
 *         into categories, a plain one; no areas) and the Link calendar event picker (events, none)
 *   HT-48 js/integrations/plugin-commands.js the plug-in commands section (none, with and without keys, waiting for a
 *         key), the task menu entries and the plug-in catalogue (installed, out of date, to confirm, a message)
 *   HT-49 js/notes/docs-history-ui.js the page history dialog (the version list, each version's changes and the
 *         comparison with now, a title change, a restored version, the restore confirm step, an empty page)
 *   HT-50 js/views/filter-builder.js the filter builder (every field, any or all, every property condition, a date property's own
 *         date, a query too complex for it, Add condition, remove) and Manage views' Build filter button and builder
 *   HT-51 js/tasks/spv-pages.js the Recurring tasks page (with tasks, none) and the notification history dialog
 *         (unread and read, a reminder whose task is gone, none)
 *   HT-52 js/calendar/subscriptions-ui.js the calendar subscriptions section (no feeds; address feeds, a failing one, an
 *         imported file with unreadable repeat rules; unnamed feeds)
 *   HT-53 js/calendar/two-way-sync.js the two-way calendar sync section (off; each provider; a hostile calendar ID and
 *         message; projects that sync or not; a run in progress)
 *   HT-54 js/review/mind-sweep.js Mind Sweep and Paste a list (the sweep's pages with typed lines, the done page with and
 *         without items; Paste a list and its preview of a file's lines)
 *   HT-55 js/integrations/google-tasks-ui.js the Google Tasks sync section (off; no lists; lists and their targets; import
 *         only; failures, a message and a run in progress)
 *   HT-56 js/notes/docs-views.js the peek dialog's header, the linked-doc view switch (inline, embed, card), the page
 *         info list and a journal page's activity (pages made and edited that day)
 *   HT-57 js/integrations/plugin-runner.js the plug-ins section (off; none; stopped and running plug-ins with their
 *         commands and panel; the remove confirm; switched off with a list)
 *   HT-58 js/ai/voice-capture.js the Voice capture section (offline; no provider; each provider with its model, language
 *         and note; recordings kept or not)
 *   HT-59 js/tasks/email-reminders-ui.js the e-mail reminders section (not loaded; settings; an address not confirmed
 *         yet; a call in progress; a message)
 *   HT-60 js/integrations/slack.js the Slack section (not loaded; no webhook; reminders; capture on or off; the request
 *         URL shown once; a message)
 *   HT-61 js/integrations/tracker-sources.js the Add a source form's account field and each issue source's title,
 *         project and label fields
 *   HT-62 js/integrations/obsidian-watch.js the Obsidian vault section (no folder access; no vault; waiting for
 *         permission; watched, with the last change and each option)
 *   HT-63 js/notes/wikilinks.js the [[ picker (pages, Create, headings, blocks, notices) and the Aliases row
 *   HT-64 js/projects/activity-log-ui.js the Activity page (each Show filter, a project, Show older activity, no events)
 *   HT-65 js/ai/ramble.js the Ramble dialog in each state (idle, recording, transcribing, finding tasks, the review) and
 *         the quick-add bar's Ramble button
 *   HT-66 js/views/views-pages.js the History page (each tab, grouped and not, empty), the Trash (each tab, picked rows,
 *         empty) and the Progress page
 *   HT-67 js/taskwarrior/shortcuts.js the user shortcuts section (slots with each kind of target, a key clash, a key being
 *         recorded, scripts, an unknown target, nothing bound) and a slot number with markup, which is now escaped
 *   HT-68 js/views/reports.js the Impact and energy charts (with ratings and without), the Summary page (each period,
 *         grouping and option), the worklog's Share summary and row export buttons and Finish day's celebration switch
 *   HT-69 js/tasks/planning-pages.js the Forecast (the day strip, today, past due, a later day, an empty day) and the
 *         Projects outline (areas, sections, sub-projects, chips, a closed project, single actions, nothing to show)
 *   HT-70 js/projects/project-gantt.js a project's Gantt view (bars, a summary bar over subtasks, a closed group, arrows,
 *         off-screen markers, the undated list, read-only) and the Timeline at each zoom, empty
 *   HT-71 js/notes/citation-styles.js Settings → Citation styles (the style picker with each choice, the CSL locale line
 *         with and without a locale file, the loaded styles)
 *   HT-72 js/ai/copilot.js the task panel's Suggestions box (ready, thinking, suggested contexts, tags and an estimate,
 *         nothing to add, an error, too many requests)
 *   HT-73 js/calendar/holidays.js and js/calendar/week-numbers.js the holiday, lunar date and week number marks drawn into
 *         the calendar's month, week and schedule cells, and the two Settings sections
 *   HT-74 js/notes/docs-code-blocks.js the code block bar's line number, wrap and HTML preview buttons and the line number
 *         gutter, with each setting
 *   HT-75 js/notes/pages-view.js a page with each kind of block, cover and icon, plain, locked, in the Trash and full
 *         width, with registered extras; task pages; and the page dialogs (More, Move, Turn into, the page picker, Linked
 *         view, the layout picker, Icon, Cover, Reposition, Import)
 *   HT-76 js/projects/project-pages-ui.js the Projects page (each status, tags, areas, search, empty) and its rows, and the
 *         project and saved filter page headers (menu, archived, complete and delete confirms), the list, board and table
 *         views, and the views, project, area and saved filter dialogs
 *   HT-77 js/ai/ai-writer.js the writer and picture dialogs in each state, the AI Settings section, the AI field types, AI
 *         chat, the search overview and meeting notes
 *   HT-78 js/plane/dashboards.js the Dashboards list (with a delete confirm), a dashboard viewed and customised, an empty
 *         one, a missing one, and the Your work page on each tab, for you and for another assignee
 *   HT-79 js/objects/objects-ui.js the property editor of every format (set and empty), the property panel, the object
 *         search under an object property, the featured lines and their editor, every dialog (change type, add property,
 *         new type, new object, property settings, widget, layout, related, featured, delete type), the Library tabs and
 *         type pages (custom, built-in, Plane, project)
 *   HT-80 js/objects/objects-views.js every view kind (grid filtered, sorted and empty, list, gallery, kanban by type, option
 *         and checkbox, calendar, timeline with and without dates, graph) with its open settings and each kind of filter
 *         row, the Library objects tab, a query page, a collection, a Plane type's views, the cell dialog and the inline editor
 *   HT-81 js/objects/objects-dates.js and objects-graph.js: the page of a day (busy, with a due item, today, empty, with a
 *         daily note) and the global graph's settings bar (default, local with depth, one view's objects, every switch off)
 *   HT-82 js/integrations/jira-omni.js: the task drawer's Jira and OpenProject sections, the Jira page in each state,
 *         Settings → Integrations, the Create issue, transition, import preview and Import & export dialogs, the issue-type
 *         list and the toast offering to close an issue in Jira as well
 *   HT-83 js/tasks/time-tracking-ui.js: Finish day on each tab (with and without counters, with the unfinished-day offer),
 *         Finish week's plan, the Worklog (closed, open, a time being edited), the Export worklog dialog as CSV and as text
 *         and Settings → Time tracking, breaks and timers
 *   HT-84 js/plane/importers.js: the Jira, Linear and Asana import wizard for CSV and JSON exports, with and without
 *         labels and people
 *   HT-85 js/tasks/drawer-ui.js: the task drawer for a task with every field set and in each state (menu, completion
 *         time, backdating, read-only and archived, in the Trash, no project, linked to Jira, closed sections, notes
 *         both ways, a comment being edited, the activity, a relation search), each repeat shape and the Link a task
 *         dialog; and an unknown relation kind, which used to reach the drawer unescaped
 *   HT-87 js/calendar/calendar-page.js: the calendar page in each mode (month with a busy, an empty and today's day; week
 *         of 7 and 3 days; day; schedule) with timed and all-day items, blocks, repeats, done tasks, working hours, capacity,
 *         Flow my day and the Plan panel (open with Show more, and closed), and the year mode's toolbar, at a held clock
 *   HT-88 js/projects/places.js: the Nearby page (off, no geolocation, no places, idle, finding, denied, unavailable, too
 *         slow, near two places with a farther one, far from all) and the place editor (a place, an odd radius, none)
 *   HT-89 js/whiteboard/edgeless-templates.js: the Templates dialog with and without templates of the user's, Save as
 *         template and the whiteboards list (and an empty one), on a board with hostile names
 *   HT-90 js/whiteboard/edgeless-inspector.js: a board's top bar (minimap off and on), tool bar, each tool's sub-toolbar,
 *         zoom bar, the inspector for each kind of element and for several, and the board's menus
 *   HT-91 js/projects/database-ui.js, its editors: the drawer's Properties section (filled, empty, read-only in an archived
 *         project), every property type's editor, the relation search, the cell dialog of each complex type and the
 *         property manager (each property's settings open, a delete waiting for confirmation, a message, no properties)
 *   HT-92 js/projects/database-ui.js, its grid: the table view (every column, Plane's included) plain, sorted by two
 *         columns, with the column picker open and widths set, grouped with a group closed, with calculations, with a
 *         row selected and the cursor on it, empty and read-only, and the inline editor of every column
 *   HT-93 js/projects/database-ui.js, its other views: a board (with swimlanes, a lane closed, read-only, empty), a gallery,
 *         a feed, a form (filling in, editing, sent, outside a project), charts (bar, line, pie, empty) and a calendar
 *   HT-94 js/settings/settings-page.js: every Settings category (hostile setting values, a hostile section title) and
 *         About's update check (an error, a newer version, the latest, busy)
 * Each test renders with the current files, then runs app/test/fixtures/html-tag/<file>.before.js (the file before the
 * conversion) in the same page over the same data, hostile names, colours and addresses included (ids with markup are dropped when settings load), and requires
 * every piece of markup to match. The vm tests of the html tag are app/test/html-tag.test.js.
 * Run: node app/test/html-tag.smoke.js   (ONLY=HT-15 runs one). */
"use strict";
const { addScript } = require("./browser-lib.js");
const path = require("path");
const { suite } = require("./smoke-lib.js");
const { poll } = require("./wait-lib.js");
const { T, run } = suite("html-tag smoke");
/** The fixture's address on the page's own origin (the page's CSP allows no inline script): a file, or over HTTP the
 *  test/ folder the app server serves (test/browser-lib.js servedFile). */
const fixture = (name, page) => { const u = page && page.url(); return u && /^https?:/.test(u) ? new URL("/test/fixtures/html-tag/" + name + ".before.js", u).href : "file://" + path.join(__dirname, "fixtures", "html-tag", name + ".before.js"); };
const O = { time: "2026-11-16T10:00:00" };

/* The same data for both tests: a project, fourteen items (more than a widget lists), a cycle, stickies, a saved filter,
   status updates and every Home widget kind, with markup, quotes and ampersands in every name the user can type. */
const SEED = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const p = createProject({ name: "Web " + X }); p.identifier = "WEB"; p.states = Plane.defaultStates(newId); p.estimate = { type: "points", values: [1, 2, 3, 5, 8] };
  p.updates = [{ id: "u1", at: Date.now() - 864e5, status: "risk", text: "Late " + X }]; saveProject(p);
  S.settings.myName = "Priya";
  S.settings.cycles = [{ id: "cy1", name: "Sprint " + X, start: "2026-11-09", end: "2026-11-22", updates: [{ id: "u2", at: Date.now(), status: "on", text: X }] }];
  S.settings.stickies = [{ id: "st1", title: "Note " + X, body: "Body " + X, color: "red;background:url(x)" }, { id: "st2", title: "Plain", body: "", color: "#a3e635" }];
  S.settings.filters = [{ id: "f1", name: "Filter " + X, query: "status:next" }];
  const ids = [];
  for (let i = 0; i < 14; i++) {
    ids.push(createTask({ title: `Item ${i} ${X}`, status: i % 3 ? "next" : "done", projectId: p.id, priority: (i % 4) + 1, points: [1, 2, 3, 5, 8][i % 5], assignees: i % 2 ? ["Priya", "Ann " + X] : [], createdBy: i % 3 ? "me" : "Other " + X, cycleId: i < 5 ? "cy1" : "" }).id);
  }
  S.settings.homeWidgets = [
    { id: "assigned", on: true }, { id: "created", on: true }, { id: "recent", on: false }, { id: "stickies", on: true }, { id: "cycles", on: true }, { id: "work", on: true },
    { id: "plr-links-1", on: true, kind: "links", name: "Links " + X, links: [{ id: "l1", title: "Docs " + X, url: `https://example.com/?a=1&b="x"` }, { id: "l2", title: "", url: "javascript:alert(1)" }] },
    { id: "plr-links-2", on: true, kind: "links", links: [] },
    { id: "plr-updates-1", on: true, kind: "updates" },
  ].concat(["bar", "pie", "line", "table", "number"].flatMap((c, i) => [
    { id: `plr-dash-${c}-p`, on: true, kind: "dash", name: c + " " + X, chart: c, src: "project:" + p.id, axis: ["state", "priority", "assignee", "label", "project"][i] },
    { id: `plr-dash-${c}-f`, on: true, kind: "dash", chart: c, src: "filter:f1", axis: "assignee" },
    { id: `plr-dash-${c}-0`, on: i % 2 === 0, kind: "dash", chart: c, src: "project:none" },
  ]));
  saveSettings();
  return { pid: p.id };
};

/* Every piece of Home markup the two files make, keyed by what it is. Runs in the page. */
const SNAP = ([pid, which]) => {
  const out = {}; const u = PLH._h.ui();
  if (which === "ui") {
    const axes = Plane.X_AXES.map(a => a[0]).concat(["assignee"]);
    axes.forEach((x, i) => [["", "count", ""], [axes[(i + 1) % axes.length], "points", pid], ["assignee", "count", pid]].forEach(([seg, y, scope]) => {
      Object.assign(u, { x, seg: seg === x ? "" : seg, y, scope });
      out[`analytics x=${x} seg=${u.seg} y=${y} scope=${scope}`] = PLH.analyticsHTML();
    }));
    Object.assign(u, { x: "stateGroup", seg: "priority", y: "count", scope: "" });
    [false, true].forEach(ed => { u.edit = ed; out["home edit=" + ed] = BODY["plh-home"]({ kind: "plh-home" }); });
    u.edit = false;
    ["assigned", "created", "recent", "stickies", "cycles", "work"].forEach(id => { out["widget " + id] = PLH.wdef({ id }).html(); });
    const keep = S.settings.stickies, cy = S.settings.cycles; S.settings.stickies = []; S.settings.cycles = [];
    ["stickies", "cycles"].forEach(id => { out["widget empty " + id] = PLH.wdef({ id }).html(); });
    S.settings.stickies = keep; S.settings.cycles = cy;
  } else {
    S.settings.homeWidgets.filter(w => w.kind).forEach(w => { const d = PLH.wdef(w); out["title " + w.id] = d.title(); out["widget " + w.id] = d.html(); });
    let vb = document.getElementById("viewBody"); vb.querySelectorAll(".plr-addw").forEach(e => e.remove());
    AFTER.filter(f => String(f).includes("plr-addw")).pop()({ kind: "plh-home" }); const bar = vb.querySelector(".plr-addw"); out.addBar = bar ? bar.outerHTML : "(none)"; if (bar) bar.remove();
    const om = openModal; let got = "(none)"; openModal = h => { got = h; };
    try { ACT["plr-l-edit"]({ dataset: { w: "plr-links-1", v: "l1" } }); } finally { openModal = om; }
    out.editLink = got;
  }
  return out;
};

/** Where two strings first differ, with some context. */
const at = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return `\nat ${i}\nnow:    ${a.slice(Math.max(0, i - 200), i + 300)}\nbefore: ${b.slice(Math.max(0, i - 200), i + 300)}`; };

/* Plane pages data (HT-17, HT-18): a project with states, estimates, labels, properties and work item types; cycles in
   every status (one completed with a snapshot and open items, one archived), modules with links, people and statuses,
   stickies, epics and initiatives; hostile names everywhere a user types one. */
const SEED_PAGES = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`; const day = d => addDays(today(), d);
  const p = createProject({ name: "Web " + X }); p.identifier = "WEB"; p.states = Plane.defaultStates(newId); p.states[1].name = "Todo " + X; p.states[1].color = "#3f76ff";
  p.estimate = { type: "points", values: [1, 2, 3, 5, 8] }; p.labels = ["ui", "x" + X]; p.automation = { archiveMonths: 3, closeMonths: 0 };
  p.fields = [{ id: "fd1", name: "Field " + X, type: "text" }, { id: "fd2", name: "Size", type: "number" }];
  p.itemTypes = [{ id: "ty1", name: "Bug " + X, icon: "🐞", fields: ["fd1"], required: ["fd1"] }, { id: "ty2", name: "Story", icon: "📘", fields: null }]; saveProject(p);
  const q = createProject({ name: "Second" });
  S.settings.people = [{ name: "Ann " + X }, { name: "Bo" }];
  S.settings.cycles = [
    { id: "cy1", name: "Now " + X, description: "About " + X, start: day(-7), end: day(6), projectId: p.id },
    { id: "cy2", name: "Done " + X, start: day(-30), end: day(-17), snapshot: { done: 2, total: 5, cancelled: 1, points: 8, pointsDone: 3.5 } },
    { id: "cy3", name: "Next", start: day(7), end: day(20) }, { id: "cy4", name: "Draft " + X },
    { id: "cy5", name: "Old", start: day(-60), end: day(-47), archivedAt: Date.now() - 864e5 },
  ];
  S.settings.modules = [
    { id: "mo1", name: "Login " + X, description: "Desc " + X, status: "in-progress", start: day(-3), target: day(30), projectId: p.id, lead: "Ann " + X, members: ["Bo", "Cy " + X],
      links: [{ title: "Spec " + X, url: `https://example.com/?a=1&b="x"` }, { title: "", url: "javascript:alert(1)" }] },
    { id: "mo2", name: "Billing", status: "completed" }, { id: "mo3", name: "Gone " + X, status: "cancelled", archivedAt: Date.now() - 864e5 },
  ];
  S.settings.stickies = [{ id: "st1", title: "Note " + X, body: "Body " + X, color: "red;background:url(x)", order: 0 }, { id: "st2", title: "Plain", body: "", color: "#7CB7F5", order: 1 }];
  const ids = [];
  for (let i = 0; i < 9; i++) ids.push(createTask({ title: `Item ${i} ${X}`, status: i % 4 ? "next" : "done", projectId: i % 3 ? p.id : q.id, priority: (i % 4) + 1, points: [1, 2, 3, 5, 8][i % 5], tags: i % 2 ? ["ui", "x" + X] : ["ui"], cycleId: i < 3 ? "cy1" : i < 6 ? "cy2" : "", modules: i % 2 ? ["mo1"] : [], typeId: i === 7 ? "epic" : i === 8 ? "ty1" : null, assignees: i % 2 ? ["Ann " + X] : [] }).id);
  updateTask(ids[8], { parentId: ids[7] });
  ids.forEach(id => { S.tasks[id].createdAt = Date.now() - 400 * 864e5; }); // made long before any cycle here began: none counts as added late (scope changes came after the conversion; industry-gaps.smoke.js IG-05)
  S.settings.initiatives = [{ id: "in1", name: "Grow " + X, description: "Why " + X, status: "active", lead: "Ann " + X, start: day(-10), target: day(50), projectIds: [p.id, q.id], epicIds: [ids[7]] }, { id: "in2", name: "Later", status: "planned", projectIds: [], epicIds: [] }];
  saveSettings();
  return { pid: p.id, ids };
};

/* Every piece of Plane pages markup, keyed by what it is. Runs in the page. */
const SNAP_PAGES = ([pid, which]) => {
  const out = {}; const P = Plane; const u = P._h.ui(); const pv = P.pageViews;
  const modal = (k, f) => { f(); out[k] = document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#"); closeModal(); }; // the dialog title's id is a counter
  if (which === "plane") {
    [false, true].forEach(lb => { S.settings.projectLabels = lb; out["settings labels=" + lb] = BODY["pl-psettings"]({ pid }); });
    u.confirm = "st:" + S.projects[pid].states[1].id; u.estDraft[pid] = { type: "categories", values: "S, M, " + `<b>`, err: "Bad <i>value</i>" };
    out["settings draft"] = BODY["pl-psettings"]({ pid }); modal("settings dialog", () => P._psOpen(pid));
    u.estDraft[pid] = { type: "points", values: "1, 2" }; out["settings points draft"] = BODY["pl-psettings"]({ pid }); delete u.estDraft[pid]; u.confirm = null;
    const est = S.projects[pid].estimate, sts = S.projects[pid].states; S.projects[pid].estimate = null; S.projects[pid].states = null;
    out["settings bare"] = BODY["pl-psettings"]({ pid }); S.projects[pid].estimate = est; S.projects[pid].states = sts;
    [false, true].forEach(x => { S.ui.expanded["pl-carch"] = x; out["cycles archived=" + x] = String(BODY["pl-cycles"]()).replace(/<label class="switch pl-auto">.*?<\/label>/s, ""); }); // the schedule switch came after the conversion (industry-gaps.smoke.js IG-03 covers it)
    ["cy1", "cy2", "cy3", "cy4", "cy5"].forEach(cid => [pv, null].forEach(v => { P.pageViews = v; out[`cycle ${cid} views=${!!v}`] = BODY["pl-cycle"]({ cid }); }));
    const noCap = h => String(h).replace(/<p class="pl-small pl-cap [^>]*>.*?<\/p>/s, ""); // the capacity hint came after the conversion (industry-gaps.smoke.js IG-08 covers it)
    Object.keys(out).forEach(k => { if (/^cycle cy/.test(k)) out[k] = noCap(out[k]); });
    u.transfer = "cy2"; u.burn = "points"; u.confirm = "cdel:cy2"; P.pageViews = null; out["cycle cy2 transfer"] = BODY["pl-cycle"]({ cid: "cy2" }); out["cycle cy1 points"] = BODY["pl-cycle"]({ cid: "cy1" });
    u.transfer = null; u.burn = "count"; u.confirm = null;
    modal("cycle new", () => ACT["pl-cycle-new"]()); modal("cycle edit", () => ACT["pl-cycle-edit"](null, null, { v: "cy1" }));
    ["list", "gallery"].forEach(v => ["", "ann " + `<img src=x onerror="alert(1)">'&amp;"`].forEach(who => { u.modView = v; u.modPerson = who; S.ui.expanded["pl-march"] = !!who; out[`modules ${v} ${!!who}`] = BODY["pl-modules"](); }));
    u.modPerson = null; u.modView = "list";
    ["mo1", "mo2", "mo3"].forEach(mid => [pv, null].forEach(v => { P.pageViews = v; out[`module ${mid} views=${!!v}`] = BODY["pl-module"]({ mid }); }));
    u.confirm = "mdel:mo1"; out["module mo1 confirm"] = BODY["pl-module"]({ mid: "mo1" }); u.confirm = null; P.pageViews = pv;
    modal("module new", () => ACT["pl-mod-new"]()); modal("module edit", () => ACT["pl-mod-edit"](null, null, { v: "mo1" }));
    P.X_AXES.forEach(([x], i) => { Object.assign(u.ax, { x, y: i % 2 ? "points" : "count", scope: i % 3 ? pid : "" }); out[`analytics ${x} ${u.ax.y} ${u.ax.scope}`] = BODY["pl-analytics"](); });
    Object.assign(u.ax, { x: "cycle", y: "points", scope: "none" }); out["analytics empty"] = BODY["pl-analytics"](); Object.assign(u.ax, { x: "stateGroup", y: "count", scope: "" });
    ["", "note"].forEach(q => { u.stickyQ = q; out["stickies " + q] = BODY["pl-stickies"](); }); u.stickyQ = "";
  } else {
    out["types on"] = PLT._ps(S.projects[pid]); const it = S.projects[pid].itemTypes, fs = S.projects[pid].fields;
    S.projects[pid].fields = []; out["types no fields"] = PLT._ps(S.projects[pid]); S.projects[pid].fields = fs;
    S.projects[pid].itemTypes = null; out["types off"] = PLT._ps(S.projects[pid]); S.projects[pid].itemTypes = it;
    out.epics = BODY["plt-epics"](); out.inits = BODY["plt-inits"](); out["init in1"] = BODY["plt-init"]({ iid: "in1" }); out["init in2"] = BODY["plt-init"]({ iid: "in2" });
    modal("init new", () => ACT["plt-init-new"]()); modal("init edit", () => ACT["plt-init-edit"](null, null, { v: "in1" }));
  }
  return out;
};

/* Devices (HT-19): every state of the Devices section and of its dialogs, over hostile device names, platforms, addresses,
   token labels and activity. Nothing is fetched: the list counts as just loaded, and the pairing steps are drawn through
   the form handlers' own check of a bad code or address, which redraws the current step. */
const SNAP_DEVICES = () => {
  const bad = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, U = globalThis.DevicesUI, meta = TrellisDevices.meta(), keep = meta.get("w5dServer", {});
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#"); // the dialog title's id is a counter
  const modal = (k, f) => { closeModal(); f(); out[k] = wrap(); closeModal(); };
  const set = c => meta.set("w5dServer", c), D = U._D, P = U._P, A = U._A, tt = globalThis.TrellisTrust;
  if (typeof AccessUI === "object") AccessUI._A.at = Date.now(); // js/sync/access-ui.js (test/access-ui.smoke.js) asks the server for nothing here: the request would load the real TrellisTrust
  set({ url: "https://s.example", removed: { at: 1, reason: "removed", prev: bad } }); out["no device removed"] = U.settingsHTML();
  set({ url: "https://s.example", token: "t" }); out["no device legacy"] = U.settingsHTML();
  set({}); out["no device none"] = U.settingsHTML();
  ["rotated", "signed-out", "removed"].forEach(reason => modal("wiped " + reason, () => { set({}); U.afterWipe({ dvWiped: { reason, prev: bad, url: "https://s.example" } }); }));
  modal("removed not wiped", () => { set({ url: "https://s.example", token: "t", deviceId: "d1" }); U.removed({ reason: "removed" }); });
  const when = "2026-11-01T10:00:00Z", act = ["removed", "signed-out", "added", "readded", "renamed", "rekeyed", "pair-locked", bad].map((kind, i) => ({ id: "e" + i, kind, at: when, name: bad, byName: bad, prev: bad, device: "dx" + i, wipe: i === 0, minutes: i === 6 ? 5 : 1, by: "device:other" }));
  set({ url: "https://s.example/sync", token: "t", deviceId: "d1" });
  Object.assign(D, { at: Date.now(), busy: false, err: "", renaming: null, list: [], untied: [], act: [], settings: { wipe: true } });
  out["list empty"] = U.settingsHTML();
  out.notices = act.concat({ id: "e9", kind: "pair-locked", at: when }).map(e => { U.notices([e], false); const box = document.getElementById("dvNotices"), one = box ? box.innerHTML : ""; if (box) box.remove(); return one; }).join(""); // one at a time: the corner keeps the newest four
  Object.assign(D, { at: Date.now(), err: bad, settings: { wipe: false }, act,
    list: [{ id: "d1", name: bad, current: true, platform: bad, how: "paired", createdAt: when, lastSeenAt: when, lastIp: bad }, { id: "d2", name: "", how: bad }, { id: "d3", name: bad, how: "token", createdAt: "not a date" }],
    untied: [{ id: "u1", label: bad, kind: "api", createdAt: when, legacy: true, endsAt: when }, { id: "u2", kind: bad }] });
  out.list = U.settingsHTML(); D.renaming = "d1"; out["list renaming"] = U.settingsHTML(); D.renaming = null;
  set({ url: "file:///" + bad, token: "t", deviceId: "d1" }); D.at = Date.now(); out["list no admin link"] = U.settingsHTML();
  modal("remove self", () => ACT["dv-remove"]({ dataset: { v: "d1", n: bad } }));
  modal("remove other", () => ACT["dv-remove"]({ dataset: { v: "d2", n: bad } }));
  D.untied = []; modal("remove other no tokens", () => ACT["dv-remove"]({ dataset: { v: "d2" } }));
  globalThis.TrellisTrust = { fp: () => bad }; meta.set("deviceName", bad);
  modal("pair form", () => U.startPair({ prev: bad }));
  ["form", "code", "sas", "working", "err"].forEach(step => modal("pair " + step, () => { Object.assign(P, { step, code: bad, sas: bad, prev: bad }); ACT["form:dv-pair-start"]({ url: { value: " javascript:" + bad + "/ " }, name: { value: bad } }); }));
  modal("add code", () => ACT["dv-add"]());
  const draw = (k, o) => modal("add " + k, () => { Object.assign(A, { err: "", name: bad, platform: bad, prev: bad, sas: bad }, o); ACT["form:dv-claim"]({ code: { value: "1" } }); });
  ["code", "wait", "confirm", "sending", "done", "err"].forEach(step => draw(step, { step }));
  draw("confirm bare", { step: "confirm", platform: "", prev: null });
  [{ pin: "pin", passkey: true }, { pin: "pass" }, { passkey: true }, {}].forEach(factors => draw("factor " + JSON.stringify(factors), { step: "factor", factors }));
  if (tt) globalThis.TrellisTrust = tt; else delete globalThis.TrellisTrust;
  meta.set("deviceName", ""); set(keep);
  return out;
};

/* Weekly and Daily Review (HT-20): tasks in every list the review walks through (inbox, stale, dated, waiting and
   someday, due and not yet, done this week with estimates and time), projects with and without a next action,
   hostile names, a reflection note, skipped-step messages and an AI suggestion. */
const SEED_REVIEW = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, day = 864e5, now = Date.now(), T = Flows.T0();
  const p1 = createProject({ name: "Quiet " + X, color: "red;background:url(x)" }), p2 = createProject({ name: "Busy " + X }); createProject({ name: "Empty " + X });
  const add = (o, patch) => { const id = createTask(o).id; Object.assign(S.tasks[id], patch || {}); return id; };
  for (let i = 0; i < 10; i++) add({ title: `Inbox ${i} ${X}`, status: "inbox" });
  const st = add({ title: "Stale " + X, status: "next", projectId: p1.id }, { updatedAt: now - 30 * day, createdAt: now - 40 * day });
  p1.updatedAt = now - 30 * day; saveProject(p1);
  ["next", "next", "next", "next", "waiting"].forEach((status, i) => add({ title: `Busy ${i} ${X}`, status, projectId: p2.id, focused: i === 0 }));
  add({ title: "Past " + X, status: "next", due: addDays(T, -3) }); add({ title: "Soon " + X, status: "next", due: addDays(T, 3), start: T });
  add({ title: "Due " + X, status: "next", due: T, estimate: 30 });
  add({ title: "Chase " + X, status: "waiting", reviewAt: addDays(T, -1) }, { updatedAt: now - 20 * day });
  add({ title: "Later " + X, status: "waiting", reviewAt: addDays(T, 5) });
  add({ title: "Maybe " + X, status: "someday" }); add({ title: "Incubated " + X, status: "someday", reviewAt: addDays(T, 9) });
  for (let i = 0; i < 2; i++) add({ title: `Done ${i} ${X}`, status: "done", projectId: p2.id }, { completedAt: now - 3600e3, estimate: 45, timeSpent: 1800 });
  S.settings.reviewNotes = { [T]: "Note " + X }; S.settings.includeFocusStep = true; S.settings.reviewContexts = false;
  saveSettings();
  return { pid: p1.id, st };
};
const SNAP_REVIEW = ([pid]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, F = Flows, u = F.U(), T = F.T0();
  const stale = Object.values(S.tasks).find(t => t.title.startsWith("Stale"));
  const step = (kind, id) => { S.settings.reviewState = Object.assign({}, S.settings.reviewState, { [kind]: { step: id, date: T, started: 1 } }); return kind === "weekly" ? BODY.review() : BODY.daily(); };
  u.finished = {}; u.skipped = { weekly: ["Skipped " + X], daily: [] }; u.ai = { [stale.id]: { action: "someday", reason: "Why " + X } }; u.confirm = null;
  ["inbox", "stale", "calendar", "waiting", "projects", "someday", "done"].forEach(id => { out["weekly " + id] = step("weekly", id); });
  u.confirm = "cp-" + Object.values(S.projects).find(p => p.name.startsWith("Busy")).id; out["weekly projects confirm"] = step("weekly", "projects"); u.confirm = null;
  S.settings.reviewContexts = true; out["weekly contexts"] = step("weekly", "contexts"); S.settings.reviewContexts = false;
  ["today", "inbox", "waiting", "focus", "done"].forEach(id => { out["daily " + id] = step("daily", id); });
  S.settings.includeFocusStep = false; out["daily no focus"] = step("daily", "done"); S.settings.includeFocusStep = true;
  u.finished = { weekly: true, daily: true }; out["weekly finished"] = BODY.review(); out["daily finished"] = BODY.daily(); u.finished = {};
  ["all", "inbox", "next", "waiting", "someday", "noNext", "stale", "nope"].forEach(f => { u.rh = f; out["home " + f] = BODY["review-home"](); });
  S.settings.lastReview = T; S.settings.lastDailyReview = F.T0(); out["home done"] = BODY["review-home"](); delete S.settings.lastReview; delete S.settings.lastDailyReview;
  u.rh = null; u.ai = {}; u.skipped = { weekly: [], daily: [] }; delete S.settings.reviewState;
  return out;
};

/* Clarify (HT-21): inbox items with notes, links (one not http), tags and a similar task, an incubated item due back, a
   project with sections, contexts and people, all with hostile names. The steps are reached through Clarify's own
   buttons (cl-go, cl-qstatus …), as a click would. */
const SEED_CLARIFY = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, T = Flows.T0();
  const p = createProject({ name: "Car " + X }); p.sections = [{ id: "sec1", title: "Part " + X }, { id: "sec2", name: "Other" }]; saveProject(p);
  const add = (o, patch) => { const id = createTask(o).id; Object.assign(S.tasks[id], patch || {}); return id; };
  add({ title: "Call dealer about the car " + X, status: "inbox", notes: "Notes " + X, tags: ["tag" + X] }, { links: [{ url: `https://example.com/?a=1&b="x"`, title: "Docs " + X }, { url: "javascript:alert(1)", title: "" }] });
  add({ title: "Call dealer book car service", status: "next", tags: ["plain"] });
  add({ title: "Back " + X, status: "someday", incubated: true, reviewAt: addDays(T, -2) });
  S.settings.contexts = ["home" + X, "calls"]; S.settings.people = [{ name: "Ann " + X }, { name: "Bob" }];
  saveSettings();
  return { pid: p.id };
};
const SNAP_CLARIFY = ([pid]) => {
  const out = {}, D = Flows.DO, wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const keep = { mode: S.settings.clarifyMode, steps: S.settings.clarifySteps };
  const go = v => D["cl-go"]({ dataset: { v } }), start = mode => { S.settings.clarifyMode = mode; ACT.process(); };
  S.settings.clarifySteps = {}; start("steps"); out.actionable = wrap();
  ["no", "reference", "incubate", "later", "multi", "project", "twomin", "who", "me", "delegate"].forEach(v => { go(v); out[v] = wrap(); });
  go("project"); D["cl-addline"](); out["project lines"] = wrap();
  go("me"); D["cl-energy"]({ dataset: { v: "high" } }); D["cl-ctx"]({ dataset: { v: "calls" } }); const sel = document.querySelector('#modalWrap [data-fd="projectId"]'); sel.value = pid; D["cl-refresh"](); out["me project"] = wrap();
  go("delegate"); D["cl-person"]({ dataset: { v: S.settings.people[0].name } }); out["delegate person"] = wrap();
  go("reference"); out["reference project"] = wrap();
  S.settings.clarifySteps = { twoMin: false, projectEarly: false, contexts: false, schedule: false, reference: false }; go("actionable"); out["actionable bare"] = wrap(); go("no"); out["no bare"] = wrap(); go("me"); out["me bare"] = wrap();
  for (let i = 0; i < 5 && !/fl-back/.test(wrap()); i++) D["cl-skip"](); out.back = wrap();
  D["cl-close"](); S.settings.clarifySteps = {};
  start("quick"); ["next", "waiting", "someday", "reference", "done"].forEach(v => { D["cl-qstatus"]({ dataset: { v } }); out["quick " + v] = wrap(); }); D["cl-close"]();
  const st = Object.values(S.tasks).filter(t => t.status === "inbox" || t.incubated).map(t => [t, t.status, t.incubated]);
  st.forEach(([t]) => { t.status = "next"; t.incubated = false; }); start("steps"); out.zero = wrap(); D["cl-close"](); st.forEach(([t, s0, inc]) => { t.status = s0; t.incubated = inc; });
  S.settings.clarifyMode = keep.mode; S.settings.clarifySteps = keep.steps;
  return out;
};

/* Publish to the web (HT-22): a page (also with a board), a project's view and form, a published record with hostile
   address, alias and title, and the published list (DocsPublish.listAll stood in for before the group loads, so both
   copies of the file use it). The dialog is drawn through its own actions; no request reaches a server. */
const SEED_PUBLISH = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const pg = AFP.create({ title: "Plan " + X, body: "Body" }), pg2 = AFP.create({ title: "Board " + X, body: "" }); W9P.flush();
  const p = createProject({ name: "Proj " + X });
  window.__pubList = [{ title: "Pub " + X, kind: "page", views: 3, expiresAt: Date.UTC(2026, 11, 1), pending: 2, url: `https://s.example/p/a?b="c"&d`, id: "i" + X, ws: "ws" + X }, { title: "Plain", kind: "form", views: 0, url: "https://s.example/p/b", id: "i2" }];
  DocsPublish.listAll = async () => window.__pubList;
  return { pid: [pg.id, pg2.id, p.id] };
};
const SNAP_PUBLISH = async ([[pg, pg2, prj]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = DocsPublish, M = TrellisStorage.meta;
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const dlg = async (k, ref) => { closeModal(); ACT["dxp-mode"](null, null, { v: ref }); await W.draw(); out[k] = wrap(); };
  const keepSrv = M.get("w5dServer", {}), keepBoard = DX.page(pg2).edgeless;
  M.set("w5dServer", {}); DX.sl("dxp-pubs-v1", null);
  await dlg("page no server", "page:" + pg);
  M.set("w5dServer", { url: "http://127.0.0.1:9", token: "t" });
  const srv = !!(await DX.server()); out.server = String(srv);
  await dlg("page new", "page:" + pg); await dlg("view new", "view:project:" + prj); await dlg("form new", "form:" + prj);
  DX.page(pg2).edgeless = [{ id: "e1", type: "note", x: 0, y: 0, w: 10, h: 10, text: X }];
  await dlg("board new", "board:" + pg2); await dlg("board page", "page:" + pg2);
  DX.sl("dxp-pubs-v1", { ["page:" + pg]: { id: "i1", url: `https://s.example/p/abc?x="1"&y`, alias: "a" + X, aliasUrl: "https://s.example/p/" + X }, ["form:" + prj]: { id: "i3", url: "https://s.example/p/f" } });
  await dlg("page live", "page:" + pg); ACT["dxp-unpublish"](); await W.draw(); out["page confirm"] = wrap(); await dlg("form live", "form:" + prj);
  closeModal(); ACT["dxp-share-view"](null, null, { v: "project:" + prj }); out["share project"] = wrap(); closeModal();
  ACT["dxp-share-view"](null, null, { v: "filter:f" + X }); out["share filter"] = wrap(); closeModal();
  out["settings before"] = W.pubsSection();
  for (const [k, list] of [["list", window.__pubList], ["empty", []]]) { const keep = window.__pubList; window.__pubList = list; await ACT["dxp-load"](); out["settings " + k] = W.pubsSection(); window.__pubList = keep; }
  DX.page(pg2).edgeless = keepBoard; DX.sl("dxp-pubs-v1", null); M.set("w5dServer", keepSrv);
  return out;
};

/* Agendas (HT-23): a person agenda with talking points (a note, a standing item), a live task reference with a due date
   and a captured @ task, a recurring meeting, a one-off meeting, a finished one with dated records and minutes, a person
   with captured items but no agenda, and templates of the user's own; all with hostile names. The AI group is loaded
   with a stand-in status so the Minutes panel and its review are drawn too (no provider is called). */
const SEED_AGENDAS = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  await Lazy.load("agendas"); await Lazy.load("ai");
  AFA.status = () => ({ stt: "Stt " + X, ok: true, label: "Ai " + X });
  S.settings.people = [{ id: "pp1", name: "Ann " + X }, { id: "pp2", name: "Bob " + X }, { id: "pp3", name: "Cat" }];
  const add = (o, patch) => { const id = createTask(o).id; Object.assign(S.tasks[id], patch || {}); return id; };
  const t1 = add({ title: "Ref " + X, status: "next", due: "2026-11-20" }), t2 = add({ title: "Cap " + X, status: "next" });
  add({ title: "Wait " + X, status: "next", contexts: ["cat"] });
  const a = Agendas.create({ kind: "person", name: "Ann " + X, personId: "pp1", tpl: "b:1on1" });
  S.tasks[t2].contexts = AgendaCore.tagsOf(a, S.settings.people); a.tpl = "Tpl " + X; a.next = "2026-11-24"; a.every = 14;
  a.items = (a.items || []).concat([{ id: "it1", sec: a.sections[0].id, text: "Point " + X, note: "Note " + X, done: true }, { id: "it2", sec: a.sections[1].id, text: "Stand " + X, standing: true }, { id: "it3", sec: a.sections[0].id, task: t1 }]);
  a.history = [{ date: "2026-11-01", items: [{ done: true, sec: "Sec " + X, text: "Old " + X, status: "done", note: "Out " + X }, { done: false, text: "Plain" }], minutes: { summary: "Sum " + X, actions: [{ title: "Act " + X, owner: "Bob " + X, task: t2 }, { title: "Gone " + X, owner: "" }], transcript: "Tx " + X } }, { date: "2026-10-01", items: [] }];
  a.minutes = { summary: "Now " + X, actions: [] };
  Agendas.save(a);
  const m = Agendas.create({ kind: "meeting", name: "Sync " + X, tpl: "b:team" });
  const o = Agendas.create({ kind: "oneoff", name: "Once " + X, tpl: "b:team" }); o.closed = true; o.history = a.history; Agendas.save(o);
  S.settings.agendaTemplates = [{ id: "u1", name: "Mine " + X, sections: [{ id: "s1", title: "Sec " + X, items: [{ text: "Std " + X }] }, { id: "s2", title: "Empty", items: [] }] }];
  saveSettings();
  return { pid: [a.id, m.id, o.id, t1, "t:" + t2] };
};
const SNAP_AGENDAS = ([[a, m, o, t1, cap]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, D = Flows.DO, u = S.ui.agd = S.ui.agd || {};
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const mine = (l, k) => l.filter(f => String(f).includes(k)).pop(); // the newest hook of this file (other groups add theirs too)
  const keep = S.route, body = r => { S.route = r; return BODY.agenda(); };
  Object.assign(u, { open: null, confirm: null, tpl: null, pre: null, min: {}, rec: null });
  out.list = body("agendas"); u.pre = { kind: "meeting", name: "Pre " + X, tpl: "u1" }; out["list pre"] = body("agendas"); u.pre = null;
  out.agenda = body("agenda-" + a);
  ["it1", "it2", "it3", cap].forEach(k => { u.open = k; out["agenda open " + k.replace(/:.*/, "")] = body("agenda-" + a); }); u.open = null;
  u.confirm = "del"; out["agenda confirm"] = body("agenda-" + a); u.confirm = null;
  u.min[a] = { tx: "Tx " + X, busy: "Busy " + X, err: "Err " + X, keepTx: true, keep: true, review: null }; out["agenda minutes"] = body("agenda-" + a);
  u.min[a].review = { summary: "Sum " + X, items: [{ key: "it1", discussed: true, outcome: "Out " + X }, { key: "zz", discussed: false, outcome: "" }], topics: ["Topic " + X], actions: [{ title: "Act " + X, owner: "Bob " + X, due: "2026-12-01", said: "Said " + X }, { title: "Mine", owner: "", due: null }] };
  out["agenda review"] = body("agenda-" + a); u.min = {};
  out.meeting = body("agenda-" + m); out.closed = body("agenda-" + o); out.gone = body("agenda-nope");
  out.templates = body("agenda-templates"); u.confirm = "tpl-u1"; out["templates confirm"] = body("agenda-templates"); u.confirm = null;
  u.tpl = { name: "Ed " + X, sections: [{ title: "S " + X, items: [{ text: "I " + X }] }] }; out["templates editor"] = body("agenda-templates"); u.tpl = null;
  S.route = "agenda-" + a; D["agd-finish"](); out.finish = wrap(); closeModal(); D["agd-save-tpl"](); out["save template"] = wrap(); closeModal();
  D["agd-pick"]({ dataset: { id: t1 } }); out.pick = wrap(); closeModal();
  const keepL = S.settings.agendas; S.settings.agendas = []; D["agd-pick"]({ dataset: { id: t1 } }); out["pick none"] = wrap(); closeModal(); S.settings.agendas = keepL;
  out.drawer = mine(DRAWER_SECTIONS, "agd-on")(S.tasks[t1]);
  const dr = document.createElement("div"); dr.innerHTML = '<div class="menu"><button>x</button><hr></div>'; S.ui.drawerMenu = true;
  mine(DRAWER_AFTER, "agd-pick")(S.tasks[t1], dr); out["drawer menu"] = dr.innerHTML; S.ui.drawerMenu = false;
  const vb = document.getElementById("viewBody"), keepVb = vb.innerHTML; vb.innerHTML = '<div class="fl-person"><button data-do="person-edit" data-id="pp2">e</button></div>';
  mine(AFTER, "agd-person")({ kind: "people" }); out.people = vb.innerHTML; vb.innerHTML = keepVb;
  S.route = keep;
  return out;
};

/* Organising docs (HT-24): pages with hostile titles, bodies, icons and tags (one coloured), a favourite and a child page,
   a collection with rules and a task member, a folder with a sub-folder, a collection and a tag, a collection outside it, and a saved view. */
const SEED_DOCSORG = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, W = DocsOrg;
  const a = AFP.create({ title: "Doc " + X, body: "Body " + X + " [[x]] **b**" }), b = AFP.create({ title: "Child " + X, body: "" }), c = AFP.create({ title: "Icon", body: "" });
  AFP.update(a.id, { favorite: true }); AFP.update(b.id, { parentId: a.id }); AFP.update(c.id, { icon: "★" + X }); W9P.flush();
  W.setTags(a.id, ["t" + X, "plain"]); W.setTags(c.id, ["plain"]);
  S.settings.tagColors = { plain: "#ff0000", ["t" + X]: "red" + X };
  const t = createTask({ title: "Task " + X, status: "next" }).id;
  const k = W.create("collection", "Coll " + X); W.add(k.id, a.id); W.add(k.id, t); k.rules = { tag: "plain", when: "7", fav: true }; W.write(k);
  const f = W.create("folder", "Fold " + X), sub = W.create("folder", "Sub " + X, f.id); W.add(f.id, k.id); W.add(f.id, "tag:t" + X); W.moveToFolder(b.id, f.id); W.create("collection", "Other " + X);
  S.settings.docViews = [{ id: "v1", name: "View " + X, u: {} }, { id: "v2", name: "Plain", u: {} }];
  saveSettings();
  return { pid: [a.id, b.id, k.id, f.id, sub.id, t] };
};
const SNAP_DOCSORG = ([[a, b, k, f, sub]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, W = DocsOrg, out = {}, keepU = W.U();
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  // the Not linked switch came after the conversion (WKT-07): left out of both sides
  const docs = () => String(BODY["dxo-docs"]()).replace(/<label class="switch dxo-orphan".*?<\/label>/, "").replace(/<label class="switch dxo-cloudsw".*?<\/label>/, ""); // switches added after the checked copy was taken
  S.ui.dxoView = "v1";
  for (const view of ["list", "grid"]) for (const group of ["", "parent", "tag", "fav", "coll", "edited"]) { W.setU({ view, group }); out[`docs ${view} ${group}`] = docs(); }
  W.setU({ view: "list", group: "", tag: "plain", when: "7", coll: k, folder: f, fav: true, q: "Doc" }); out["docs filtered"] = docs();
  W.setU({ tag: "", when: "", coll: "", folder: "", fav: false, q: "zzz" }); out["docs none"] = docs(); W.setU({ q: "" });
  S.ui.dxoSel = new Set([a]); out["docs selected"] = docs(); S.ui.dxoConfirm = true; out["docs confirm"] = docs(); S.ui.dxoConfirm = false; S.ui.dxoSel = new Set();
  out["tag hostile"] = BODY["dxo-tag"]({ tag: "t" + X }); out["tag plain"] = BODY["dxo-tag"]({ tag: "plain" }); out["tag none"] = BODY["dxo-tag"]({ tag: "nope" + X });
  for (const v of ["list", "grid", "views"]) { S.ui.dxoObjView = v; out["coll " + v] = BODY["dxo-obj"]({ oid: k }); out["folder " + v] = BODY["dxo-obj"]({ oid: f }); }
  S.ui.dxoObjView = "list"; out["sub folder"] = BODY["dxo-obj"]({ oid: sub });
  ACT["dxo-save-view"](); out["save view"] = wrap(); closeModal();
  ACT["dxo-rename"](null, null, { v: k }); out.rename = wrap(); closeModal();
  ACT["dxo-addm"](null, null, { v: f }); out.add = wrap();
  const q = document.getElementById("dxo-pq");
  for (const v of ["o", "zzz", "task"]) { q.value = v; q.dispatchEvent(new Event("input", { bubbles: true })); out["add " + v] = wrap(); }
  closeModal(); ACT["dxo-addm"](null, null, { v: k }); out["add coll"] = wrap(); closeModal();
  ACT["dxo-pg-coll"](null, null, { v: a }); out["page coll"] = wrap(); closeModal();
  ACT["dxo-pg-folder"](null, null, { v: b }); out["page folder"] = wrap(); closeModal();
  S.ui.dxoView = null; W.setU(keepU);
  return out;
};

/* Slip-box views (HT-25): Zettelkasten mode on, notes of every type with hostile titles, a literature note's source, a
   sequence with a branch, links (one to a note not created yet), an unlinked mention, tags, a task made from a line and
   colour groups. The hover preview is drawn at once (ZK.test.popDelay 0). */
const SEED_ZK = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  ZK.setCfg({ on: true, idStyle: "luhmann", gGroups: [{ q: "tag:ai", color: "#ff0000" }, { q: "", color: "red" + X }] }); ZK.test.popDelay = 0; ZK.test.noDownload = true;
  const a = ZK.createNote({ title: "Hub " + X, type: "structure", body: "Hub body " + X + " #ai/ml" });
  const b = ZK.createNote({ title: "Lit " + X, type: "literature", body: `See [[${a.zk.id}]] and [[Missing ${X}]].\n- [ ] Do ${X}\n- [ ] Plain line` });
  ZK._h.setZk(b.id, { src: { author: "Ann " + X, title: "Book " + X, year: "2020", url: "https://e.example/?a=1&b=" + X, page: "7" } });
  const c = ZK.newRelated(a.id, "seq"), d = ZK.newRelated(a.id, "branch");
  AFP.update(c.id, { title: "Seq " + X, body: "Mentions Hub " + X + " here." }); AFP.update(d.id, { title: "Branch " + X, body: "" });
  ZK.createNote({ title: "Fleet " + X, body: "Quick " + X + " on the plain idea" }); ZK.createNote({ title: "Fleet two", body: "" });
  ZK._h.lineToTask(b.id, ZK._h.taskLines(AFP.get(b.id).body)[0].i);
  const e = ZK.createNote({ title: "Plain idea", type: "permanent", body: "" }), plain = AFP.create({ title: "Plain " + X, body: "" });
  W9P.flush(); ZK._h.ixDirty();
  return { pid: [a.id, b.id, c.id, d.id, plain.id, e.id] };
};
const SNAP_ZK = async ([[a, b, c, d, plain, e]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {};
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const body = (zk, k) => { out[k || zk] = BODY.zk({ kind: "zk", zk }); };
  ["zk", "zk-inbox", "zk-graph", "zk-tree", "zk-review", "zk-tags"].forEach(r => body(r));
  S.ui.zkType = "literature"; body("zk", "notes literature"); S.ui.zkType = ""; S.ui.zkTag = "ai"; body("zk", "notes tag"); S.ui.zkTag = "";
  S.ui.zkQ = "New " + X; body("zk", "notes omni"); S.ui.zkQ = "Hub"; body("zk", "notes search"); S.ui.zkQ = "";
  const fl = ZK._h.index().ns.filter(p => ZK._h.typeOf(p) === "fleeting").sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
  S.ui.zkLit = fl[0] && fl[0].id; body("zk-inbox", "inbox source"); S.ui.zkLit = null;
  const keep = S.ui.zkG; // the graph settings (zettel.js gui() reads them afresh each time)
  S.ui.zkG = { center: a, depth: 2, color: "query", tag: "ai", q: "Hub " + X, orphans: false, arrows: true }; S.ui.zkGset = true; body("zk-graph", "graph local");
  S.ui.zkG.color = "tag"; body("zk-graph", "graph tag"); S.ui.zkG = keep; S.ui.zkGset = false;
  const page = id => ZK._page([{ pageId: id }], () => `<article class="afp-doc"><section class="afp-back">x</section><div class="afp-tools"></div></article>`);
  [a, b, c, d, e].forEach((id, i) => { out["page " + i] = page(id); });
  out["page plain"] = page(plain);
  ZK.setCfg({ wordLimit: 2 }); out["page over"] = page(a); ZK.setCfg({ wordLimit: 0 });
  const host = document.createElement("div"); host.innerHTML = `<button data-zk-prev="${a}" data-zk-ctx="Ctx ${X.replace(/"/g, "&quot;")}">x</button><button data-zk-prev="${d}">y</button>`; document.body.appendChild(host);
  let prev = null; const until = async f => { for (let i = 0; i < 600 && !f(); i++) await new Promise(requestAnimationFrame); return f(); };
  for (const [k, el] of [["pop ctx", host.children[0]], ["pop empty", host.children[1]]]) { el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); await until(() => { const q = document.getElementById("zk-pop"); return q && !q.hidden && q.innerHTML && q.innerHTML !== prev; }); const pop = document.getElementById("zk-pop"); out[k] = prev = pop ? pop.innerHTML : ""; }
  host.remove(); const pop = document.getElementById("zk-pop"); if (pop) pop.hidden = true;
  ACT["zk-link-note"](null, null, { v: a }); out.link = wrap();
  const q = document.getElementById("zk-pick-q"); for (const v of ["Lit", "zzz"]) { q.value = v; q.dispatchEvent(new Event("input", { bubbles: true })); out["link " + v] = wrap(); } closeModal();
  ACT["zk-merge"](null, null, { v: a }); out.merge = wrap(); closeModal();
  ACT["zk-task"](null, null, { v: b }); out.task = wrap(); closeModal(); ACT["zk-task"](null, null, { v: d }); out["task none"] = wrap(); closeModal();
  ACT["zk-import"](); out.import = wrap(); closeModal();
  return out;
};

/* Slip-box extras (HT-26): notes with hostile titles, tags, headings and properties of every type, property definitions
   (a select with hostile choices), a table base with filters, entry notes in the register, a writing log with a goal,
   the custom ID settings with an error, and CSS snippets (one unbalanced). */
const SEED_ZKX = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  ZK.setCfg({ on: true }); ZK.test.popDelay = 0; ZK.test.noDownload = true;
  await Lazy.load("zkview"); await Lazy.load("zettelkasten"); ZKX.test.noDownload = true; ZKX.test.noFullscreen = true;
  const a = ZK.createNote({ title: "Hub " + X, type: "structure", body: "# Head " + X + "\nText\n## Sub " + X + "\nMore #ai/ml" });
  const b = ZK.createNote({ title: "Lit " + X, type: "literature", body: `Uses [[${a.zk.id}]] #ai #t${X.replace(/[^a-z]/gi, "")}` });
  const c = ZK.createNote({ title: "Perm " + X, type: "permanent", body: `See [[${b.zk.id}]] #ai` });
  ZK.setCfg({ props: [{ k: "status", t: "select", o: ["a" + X, "b"] }, { k: "link", t: "url" }, { k: "done", t: "checkbox" }, { k: "due", t: "date" }, { k: "n", t: "number" }, { k: "note", t: "text" }] });
  [["status", "a" + X], ["link", "https://e.example/?q=" + X], ["done", true], ["due", "2026-11-20"], ["n", 3], ["note", "N " + X]].forEach(([k, v]) => ZKX.setProp(a.id, k, v));
  ZKX.setProp(b.id, "status", "Other " + X);
  ZK.setCfg({ base: { view: "table", cols: ["id", "title", "type", "tags", "words", "status", "link", "done", "note"], sort: { k: "title", d: 1 }, f: [{ k: "type", op: "is", v: "x" + X }, { k: "status", op: "empty" }] }, reg: { ai: [String(a.zk.id)] }, dailyGoal: 100 });
  TrellisStorage.meta.set("zkxWords", { "2026-11-16": 120, "2026-11-15": 40, "2026-11-10": 300 });
  S.settings.customCss = { on: true, items: [{ id: "c1", name: "N " + X, css: "a{color:red}/* " + X + " */", on: true, scope: "app" }, { id: "c2", name: "", css: "b{", on: false, scope: "notes" }] };
  W9P.flush(); ZK._h.ixDirty();
  return { pid: [a.id, b.id, c.id] };
};
const SNAP_ZKX = ([[a, b, c]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, M = ZKX.M;
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const keepBase = ZK.cfg().base;
  out.table = M.table(); S.ui.zkxSel = [a]; S.ui.zkxDd = { cols: true, f: true, p: true }; out["table open"] = M.table();
  ZK.setCfg({ base: Object.assign({}, keepBase, { view: "cards", f: [] }) }); out.cards = M.table();
  ZK.setCfg({ base: Object.assign({}, keepBase, { f: [{ k: "title", op: "has", v: "zzz" }] }) }); out["table none"] = M.table(); out["cards none"] = (ZK.setCfg({ base: Object.assign({}, keepBase, { view: "cards", f: [{ k: "title", op: "has", v: "zzz" }] }) }), M.table());
  ZK.setCfg({ base: keepBase }); S.ui.zkxSel = []; S.ui.zkxDd = {};
  out.reg = M.reg(); S.ui.zkxRq = "#ai"; out["reg find"] = M.reg(); S.ui.zkxRq = "zzz"; out["reg none"] = M.reg(); S.ui.zkxRq = "";
  out.stats = M.stats(); S.ui.zkxSs = "t"; out["stats title"] = M.stats(); S.ui.zkxSs = "";
  ZKX.idErr = "Err " + X; out.settings = M.setHTML({ idStyle: "custom", idPattern: "%Y" + X, idRegex: "(" + X + ")" }); ZKX.idErr = ""; out["settings plain"] = M.setHTML({});
  out.css = M.cssHTML();
  out.props = M.propsHTML(AFP.get(a)); out["props none"] = M.propsHTML(AFP.get(c));
  const vb = document.getElementById("viewBody"), keepVb = vb.innerHTML;
  vb.innerHTML = `<div><div class="zk-head" data-zk-note="${a}"></div></div>`; M.after({ kind: "afp-page", pageId: a }); out.after = vb.innerHTML; vb.innerHTML = keepVb;
  ACT["zkx-padd"](null, null, { v: a }); out["add property"] = wrap(); closeModal();
  ACT["zkx-xh"](null, null, { v: a }); out.extract = wrap(); closeModal(); ACT["zkx-xh"](null, null, { v: c }); out["extract none"] = wrap(); closeModal();
  ACT["zkx-exp"](null, null, { v: b }); out.export = wrap(); closeModal();
  ACT["zkx-compile"](null, null, { v: a }); out.compile = wrap(); closeModal(); ACT["zkx-compile"](null, null, { v: c }); out["compile one"] = wrap(); closeModal();
  ACT["zkx-board"](); out.board = wrap(); const q = document.getElementById("zkx-bq");
  for (const v of ["Lit", "zzz"]) { q.value = v; q.dispatchEvent(new Event("input")); out["board " + v] = wrap(); } closeModal();
  ACT["zkx-focus"](null, null, { v: a }); const fb = document.querySelector(".zkx-fbar"); out.focus = fb ? fb.outerHTML : ""; ACT["zkx-focus"](null, null, { v: a });
  return out;
};

/* Template gallery (HT-27): the gallery's data stood in for with hostile templates (a dated one with sections, steps and
   days, an undated one), drawn as the Templates page section, the dialog (all, a search, a category, nothing found), the
   preview and the Use dialog. Each copy of the file takes W7U.galleryTemplates (js/tasks/template-gallery.js) as its base
   and replaces it with base plus gallery, so before the fixture runs that base is put back (PRE_GALLERY). */
const SEED_GALLERY = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  window.__gal = [["h1", "work", "Plan " + X, "Desc " + X, ["Sec " + X, "Two"], [[0, "Task " + X, 0, ["Step " + X, "b"]], [1, "Later", 6], [null, "Loose " + X, 13]]], ["h2", "home", "Undated", "Plain", [], [[null, "One " + X]]]];
  return { pid: "gallery-h1" };
};
const PRE_GALLERY = () => { const all = W10A.allTemplates; W7U.galleryTemplates = () => all().filter(t => !window.__gal.some(g => "gallery-" + g[0] === t.id)); };
const SNAP_GALLERY = ([id]) => {
  const out = {}, W = W10A, st = S.ui.w10aGal = S.ui.w10aGal || { q: "", cat: "" };
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  W.setGallery(window.__gal);
  const both = k => { out["page " + k] = W.galleryHTML(); ACT["w7u-gallery"](); out["dialog " + k] = wrap(); closeModal(); };
  both("all"); st.q = "plan"; both("search"); st.q = ""; st.cat = "home"; both("home"); st.cat = ""; st.q = "zzz"; both("none"); st.q = "";
  ACT["w10a-gal-prev"]({ dataset: { g: id } }); out.preview = wrap(); closeModal(); ACT["w10a-gal-prev"]({ dataset: { g: "gallery-h2" } }); out["preview undated"] = wrap(); closeModal();
  ACT["w7u-gal-use"](null, null, { v: id }); out.use = wrap(); closeModal(); ACT["w7u-gal-use"](null, null, { v: "gallery-h2" }); out["use undated"] = wrap(); closeModal();
  return out;
};

/* Slip-box note tools (HT-28): Zettelkasten mode on with the Obsidian notes look (so the sidebar shows the outline), a
   note with a hostile title, headings, tags, a word goal and a query block, a second note it finds and an empty one. The
   note head's tools, the sidebar outline and local graph, the ID and goal dialogs, query results, source mode and the
   #tag list are drawn. The hooks are taken by their source text, the last match being the copy that loaded last. */
const SEED_ZKTOOLS = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  ZK.setCfg({ on: true }); ZK.test.popDelay = 0; ZK.test.noDownload = true; if (window.LF && LF.setNotesLook) LF.setNotesLook("obsidian"); else S.settings.notesLook = "obsidian";
  const a = ZK.createNote({ title: "Tools " + X, type: "permanent", body: "# Head " + X + "\nText #ai/ml and #aim\n## Sub " + X + "\nEnd" });
  ZK.setZk(a.id, { goal: 5 });
  const b = ZK.createNote({ title: "Hub " + X, type: "permanent", body: "Hub text #ai" });
  const c = ZK.createNote({ title: "Empty", type: "permanent", body: "" });
  W9P.flush(); ZK._h.ixDirty();
  return { pid: [a.id, b.id, c.id] };
};
const SNAP_ZKTOOLS = async ([[a, b, c]]) => {
  const out = {}, until = async f => { for (let i = 0; i < 600 && !f(); i++) await new Promise(requestAnimationFrame); return f(); };
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const last = (list, s) => list.filter(f => String(f).includes(s)).pop();
  const head = last(ZK.headExtra, "w12n-idtools"), side = last(ZK.panelTop, "w12n-outline");
  for (const [k, id] of [["a", a], ["b", b], ["c", c]]) { out["head " + k] = String(head(AFP.get(id))); out["side " + k] = String(side(AFP.get(id))); }
  S.ui.w12nSrc = a; out["head source"] = String(head(AFP.get(a))); S.ui.w12nSrc = null;
  ACT["w12n-edit-id"](null, null, { v: a }); out.id = wrap(); closeModal();
  ACT["w12n-goal"](null, null, { v: a }); out.goal = wrap(); closeModal(); ACT["w12n-goal"](null, null, { v: c }); out["goal none"] = wrap(); closeModal();
  const root = document.createElement("div");
  root.innerHTML = '<div class="afe-code" data-lang="query"><pre>Hub</pre></div><div class="afe-code" data-lang="query"><pre>zzz</pre></div>';
  W12N.queries(root, a); out.query = root.innerHTML;
  const body0 = AFP.get(a).body;
  const doc = () => document.querySelector(`#viewBody .afp-doc[data-afp-page="${CSS.escape(a)}"]`);
  go("page-" + a); await until(() => doc() && doc().querySelector(".afp-seg"));
  S.ui.w12nSrc = a; renderBody(); await until(() => document.querySelector(`textarea[data-w12n-src="${CSS.escape(a)}"]`));
  const bd = document.querySelector(`#viewBody .afp-doc[data-afp-page="${CSS.escape(a)}"] .afp-body`); out.source = bd ? bd.innerHTML : "";
  const edOf = () => document.querySelector(`#viewBody .afp-doc[data-afp-page="${CSS.escape(a)}"] .afp-seg [contenteditable="true"], #viewBody .afp-doc[data-afp-page="${CSS.escape(a)}"] .afp-seg[contenteditable="true"]`);
  S.ui.w12nSrc = null; renderBody(); await until(() => !document.querySelector("textarea[data-w12n-src]") && edOf());
  const ed = edOf();
  if (ed) {
    const blk = ed.querySelector("p") || ed, t = document.createTextNode(" #ai"); blk.appendChild(t);
    const sel = getSelection(), rg = document.createRange(); rg.setStart(t, t.length); rg.collapse(true); sel.removeAllRanges(); sel.addRange(rg);
    blk.dispatchEvent(new InputEvent("input", { bubbles: true })); await until(() => document.querySelector(".w12n-tac .w12n-tac-i"));
    const tacs = [...document.querySelectorAll(".w12n-tac")]; out.tags = tacs.length ? tacs[tacs.length - 1].innerHTML : "";
    tacs.forEach(el => el.remove()); t.remove(); sel.removeAllRanges();
  }
  AFP.update(a, { body: body0 }, true); W9P.flush(); go("home"); await until(() => !doc());
  return out;
};

/* Citations (HT-29): a bibliography of CSL JSON entries with hostile titles and authors, a page that cites one known
   and one unknown key. The chips, the References section under the page, the hover card, the @ list in the editor and
   the bibliography page (all, filtered, nothing found, empty) are drawn. */
const SEED_CITE = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  await Lazy.load("cite");
  W11S.importText(JSON.stringify([{ id: "doe2020", type: "book", title: "Notes " + X, author: [{ family: "Doe " + X, given: "Jane" }], issued: { "date-parts": [[2020]] }, publisher: "Pub " + X },
    { id: "roe2019", type: "article-journal", title: "Paper " + X, author: [{ family: "Roe", given: "Ann" }], issued: { "date-parts": [[2019]] }, "container-title": "Journal " + X }]));
  const a = AFP.create({ title: "Cites " + X, body: "See [@doe2020] and [@nope; @roe2019, p. 4] " + X + "\n\nMore" });
  W9P.flush();
  return { pid: a.id };
};
const SNAP_CITE = async ([a]) => {
  const out = {}, until = async f => { for (let i = 0; i < 600 && !f(); i++) await new Promise(requestAnimationFrame); return f(); };
  const root = document.createElement("div"); root.innerHTML = "<p>See [@doe2020] and [@nope; @roe2019, p. 4] &lt;b&gt;x&lt;/b&gt; @doe2020.</p>";
  W11S.atomize(root); out.chips = root.innerHTML;
  out.refs = W11S.refsLayer([{ kind: "afp-page", pageId: a }], () => "<article>x</article>");
  for (const k of ["doe2020", "nope roe2019"]) { const chip = document.createElement("span"); chip.dataset.w11sKeys = k; document.body.appendChild(chip); ACT["w11s-cite-pop"](chip); const pops = [...document.querySelectorAll(".w11s-pop")]; out["pop " + k] = pops.length ? pops[pops.length - 1].innerHTML : ""; pops.forEach(el => el.remove()); W11S.pop = null; chip.remove(); }
  const q0 = S.ui.w11sBibQ;
  out.bib = BODY["w11s-bib"](); S.ui.w11sBibQ = "roe"; out["bib filter"] = BODY["w11s-bib"](); S.ui.w11sBibQ = "zzz"; out["bib none"] = BODY["w11s-bib"](); S.ui.w11sBibQ = q0;
  const body0 = AFP.get(a).body;
  const doc = () => document.querySelector(`#viewBody .afp-doc[data-afp-page="${CSS.escape(a)}"]`);
  const edOf = () => document.querySelector(`#viewBody .afp-doc[data-afp-page="${CSS.escape(a)}"] .afp-seg [contenteditable="true"], #viewBody .afp-doc[data-afp-page="${CSS.escape(a)}"] .afp-seg[contenteditable="true"]`);
  go("page-" + a); await until(edOf);
  const ed = edOf();
  if (ed) {
    const blk = [...ed.querySelectorAll("p")].pop() || ed, t = document.createTextNode(" @"); blk.appendChild(t);
    const sel = getSelection(), rg = document.createRange(); rg.setStart(t, t.length); rg.collapse(true); sel.removeAllRanges(); sel.addRange(rg);
    blk.dispatchEvent(new InputEvent("input", { bubbles: true })); await until(() => document.querySelector(".w11s-ac .w11s-aci"));
    const acs = [...document.querySelectorAll(".w11s-ac")]; out.ac = acs.length ? acs[acs.length - 1].innerHTML : "";
    acs.forEach(el => el.remove()); t.remove(); sel.removeAllRanges();
  }
  AFP.update(a, { body: body0 }, true); W9P.flush(); go("home"); await until(() => !doc());
  const bib0 = S.settings.w11sBib; S.settings.w11sBib = {}; out["bib empty"] = BODY["w11s-bib"](); S.settings.w11sBib = bib0;
  return out;
};

/* Import preview (HT-30): a hand-made import plan with a hostile source name, file name, projects, tasks, tags, field
   mapping and warnings, matched against a live and a trashed task imported before and an existing project of the same
   name. The preview (new, duplicates skipped or updated, Obsidian options, nothing to import, an error) and the progress
   and result dialogs of applying an empty plan are drawn. */
const SEED_IMPORT = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  createProject({ name: "Proj " + X });
  createTask({ title: "Old " + X, status: "next", ext: { system: "todoist", id: "e1" } });
  const t2 = createTask({ title: "Gone " + X, status: "next", ext: { system: "todoist", id: "e2" } }); S.tasks[t2.id].deletedAt = Date.now();
  W9P.flush && W9P.flush();
  return { pid: "import" };
};
const SNAP_IMPORT = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = IOXUI;
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const task = (i, o) => Object.assign({ key: "t" + i, title: "Task " + i + " " + X, projectKey: "p1", status: "next", tags: ["tag" + X], contexts: ["ctx" + X], due: "2026-11-2" + (i % 9) }, o);
  const plan = () => ({ src: "Src " + X, projects: [{ key: "p1", name: "Proj " + X }, { key: "p2", name: "New " + X }],
    tasks: [task(0, { ext: { system: "todoist", id: "e1" } }), task(1, { ext: { system: "todoist", id: "e2" } }), task(2, { parentKey: "t0", projectKey: "p2", status: "done" + X }), ...[3, 4, 5, 6, 7, 8, 9].map(i => task(i, { projectKey: null }))],
    counts: { sections: 2, subtasks: 1, steps: 3, done: 1, skipped: 4 }, mapping: [["Due " + X, "Due date"], ["Label", "Tag " + X]], warnings: Array.from({ length: 10 }, (_, i) => "Warn " + i + " " + X) });
  const show = (k, pd) => { W.pending = Object.assign({ kind: "todoist", name: "File " + X + ".json", files: [], opts: {}, update: false }, pd); W.preview(); out[k] = wrap(); closeModal(); };
  show("preview", { plan: plan() }); show("update", { plan: plan(), update: true });
  show("obsidian", { kind: "obsidian", plan: plan(), opts: { group: "folder", requiredTag: "#t" + X } });
  show("empty", { plan: { src: "Src " + X, projects: [], tasks: [], counts: {}, mapping: [], warnings: [] } });
  show("small", { plan: { src: "Src " + X, projects: [], tasks: [task(3, { projectKey: null, tags: [], contexts: [], due: "" })], counts: {}, warnings: [] } });
  show("error", { plan: { src: "Src " + X, error: "Bad " + X } }); show("error obsidian", { kind: "obsidian", plan: { error: "Bad " + X } });
  W.pending = { kind: "todoist", name: "E", files: [], opts: {}, update: false, plan: { src: "Src " + X, projects: [], tasks: [], counts: {}, mapping: [], warnings: [] } };
  const run = ACT["io-apply"](); out.progress = wrap(); await run; out.done = wrap(); closeModal(); W.last = null; W.pending = null;
  return out;
};

/* Todoist / TickTick pages (HT-31): countdowns with hostile names (yearly, past, today), a click habit and a stopwatch
   habit with hostile titles and check-ins, a focus session with a hostile note and overdue tasks. The Countdowns page
   (with and without countdowns), the delete confirmation, the habit calendar (this month and the one before), the focus
   note dialog and the Reschedule overdue dialog are drawn. */
const SEED_TTPAGES = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, T = today();
  S.settings.countdowns = [{ id: "cd1", title: "Trip " + X, date: addDays(T, 12), yearly: false, createdAt: 1 }, { id: "cd2", title: "Born " + X, date: "1990-" + T.slice(5), yearly: true, createdAt: 2 }, { id: "cd3", title: "Past", date: addDays(T, -3), yearly: false, createdAt: 3 }];
  S.settings.counters = (S.settings.counters || []).concat([{ id: "hx1", title: "Read " + X, type: "click", countOnDay: { [addDays(T, -1)]: 1, [addDays(T, -2)]: 1, [addDays(T, -40)]: 1 }, streakMin: 1, trackStreaks: true, streakWeekDays: [0, 1, 2, 3, 4, 5, 6] },
    { id: "hx2", title: "Run " + X, type: "stopwatch", countOnDay: { [addDays(T, -1)]: 1800 }, streakMin: 600, trackStreaks: true, streakWeekDays: [1, 3, 5] }]);
  S.settings.metrics = Object.assign({}, S.settings.metrics, { [addDays(T, -1)]: { focusSessions: [{ start: Date.now() - 86400000, minutes: 25, mode: "pomodoro", note: "Note " + X }] } });
  createTask({ title: "Late " + X, status: "next", due: addDays(T, -2) });
  saveSettings();
  return { pid: addDays(T, -1) };
};
const SNAP_TTPAGES = ([d]) => {
  const out = {};
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  out.countdowns = BODY["tt-countdowns"]();
  const keep = S.settings.countdowns; S.settings.countdowns = []; out["countdowns none"] = BODY["tt-countdowns"](); S.settings.countdowns = keep;
  const b = document.createElement("button"); ACT["tt-cd-del"](b, null, { v: "cd1" }); out["delete confirm"] = b.innerHTML;
  S.ui.ttHMonth = null;
  for (const id of ["hx1", "hx2"]) { ACT["tt-hcal"](null, null, { v: id }); out["calendar " + id] = wrap(); const nav = document.createElement("button"); nav.dataset.v = id + "|-1"; ACT["tt-hmon"](nav); out["calendar " + id + " before"] = wrap(); closeModal(); }
  S.ui.ttHMonth = null;
  ACT["tt-fnote"](null, null, { v: d + "|0" }); out["focus note"] = wrap(); closeModal();
  ACT["tt-resched"](); out.reschedule = wrap(); closeModal();
  return out;
};

/* Taskwarrior reports (HT-32): the Taskwarrior switch on, a project and a saved filter with hostile names, tasks with
   hostile titles, tags and identifiers added, done and deleted on different days, and a report view with hostile column
   labels, every format and a row limit below the task count. The Report view (closed, options open, empty) and History
   and burndown (all tasks, a project, a typed filter, every period, nothing found) are drawn. */
const SEED_TWR = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, day = 86400000, now = Date.now();
  S.settings.featTaskwarrior = true;
  const p = createProject({ name: "Job " + X }); p.identifier = "J" + X.slice(0, 4); saveProject(p);
  S.settings.filters = (S.settings.filters || []).concat([{ id: "fx1", name: "Saved " + X, query: "+work" }]);
  const add = (o, patch) => { const id = createTask(Object.assign({ projectId: p.id }, o)).id; Object.assign(S.tasks[id], patch || {}); return id; };
  add({ title: "Write " + X, tags: ["work", "t" + X], due: addDays(today(), 3), priority: 1 }, { createdAt: now - 20 * day, num: 7, comments: [{ id: "c1", text: "x" }] });
  add({ title: "Done " + X, status: "done", tags: ["work"] }, { createdAt: now - 12 * day, completedAt: now - 2 * day });
  add({ title: "Gone " + X, tags: [] }, { createdAt: now - 9 * day, deletedAt: now - day });
  add({ title: "Plain", tags: ["work"] }, { createdAt: now - 3 * day });
  add({ title: "Third " + X, tags: [], planned: addDays(today(), -1) }, { createdAt: now - 40 * day });
  saveSettings();
  return { pid: p.id };
};
const SNAP_TWR = ([pid]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, U = TWRUI, p = S.projects[pid];
  const tasks = Object.values(S.tasks).filter(t => t.projectId === pid);
  const v = { id: "vx1", kind: "report", report: { cols: [{ key: "num" }, { key: "title", label: "T " + X, fmt: "count" }, { key: "project", fmt: "indented" }, { key: "due", fmt: "iso" }, { key: "priority" }, { key: "tags", fmt: "list" }, { key: "status" }, { key: "urgency" }], sort: [{ key: "urgency", dir: "desc" }, { key: "title", dir: "asc" }], limit: 2 } };
  const R = { kind: "project", o: p }, u = S.ui.twr = { scope: "all", period: "week", q: "", more: {}, opts: null };
  out.report = U.reportHTML(R, v, tasks); u.opts = v.id; out["report options"] = U.reportHTML(R, v, tasks); u.opts = null;
  out["report filter"] = U.reportHTML({ kind: "filter", o: { id: "fx1" } }, v, tasks); out["report empty"] = U.reportHTML(R, v, []);
  for (const per of ["day", "week", "month", "year"]) { u.period = per; out["history " + per] = U.historyHTML(); }
  u.period = "week"; u.scope = "project:" + pid; out["history project"] = U.historyHTML();
  u.scope = "q"; u.q = "+work " + X; out["history q"] = U.historyHTML(); u.q = "zzzz"; out["history none"] = U.historyHTML();
  S.ui.twr = { scope: "all", period: "week", q: "", more: {}, opts: null };
  return out;
};

/* Taskwarrior timers and statistics (HT-33): the Taskwarrior switch on, tasks with hostile titles, a main timer, a timer
   alongside, a timer without a task and a logged interval with hostile notes and tags, a finished interval on a task and
   a stored value whose property is gone (an orphan with a hostile key). Active timers (with and without timers), the
   statistics, the properties report and the interval dialog (add, change) are drawn with the clock pinned, so elapsed
   times match. */
const SEED_TW2 = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, F = window.__twFix = Date.now(), m = 60000;
  S.settings.featTaskwarrior = true;
  const a = createTask({ title: "Along " + X, status: "next", tags: ["t1"] }), b = createTask({ title: "Main " + X, status: "next" });
  Object.assign(S.tasks[a.id], { intervals: [{ s: F - 30 * m, e: F - 25 * m }], cf: { ["gone" + X]: "v " + X } });
  S.settings.tracking = { taskId: b.id, since: F - 15 * m };
  S.settings.twTimers = [{ id: "tm1", taskId: null, since: F - 20 * m, note: "Note " + X, tags: ["g" + X] }, { id: "tm2", taskId: a.id, since: F - 10 * m, note: "", tags: [] }];
  S.settings.twTimeLog = [{ s: F - 50 * m, e: F - 40 * m, note: "Log " + X, tags: ["l" + X] }];
  saveSettings();
  return { pid: a.id };
};
const SNAP_TW2 = ([a]) => {
  const out = {}, U = TW2UI, real = Date.now; Date.now = () => window.__twFix;
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  try {
    out.active = U.active(); out.stats = U.stats(); out.udas = U.udas();
    const keep = [S.settings.tracking, S.settings.twTimers, S.settings.twTimeLog]; S.settings.tracking = null; S.settings.twTimers = []; S.settings.twTimeLog = [];
    out["active none"] = U.active(); [S.settings.tracking, S.settings.twTimers, S.settings.twTimeLog] = keep;
    S.settings.twTimers = [keep[1][0]]; S.settings.tracking = null; out["active free only"] = U.active(); S.settings.twTimers = []; S.settings.tracking = keep[0]; out["active main only"] = U.active(); [S.settings.tracking, S.settings.twTimers] = keep;
    const cf = S.tasks[a].cf; S.tasks[a].cf = {}; out["udas none"] = U.udas(); S.tasks[a].cf = cf;
    const iv = S.tasks[a].intervals[0];
    U.ivDialog(a, ""); out["interval add"] = wrap(); closeModal(); U.ivDialog(a, iv.s + "-" + iv.e); out["interval change"] = wrap(); closeModal();
  } finally { Date.now = real; }
  return out;
};

/* Page AI tools (HT-35): pages, a tag and a slides page with hostile names, and a stand-in AI connection that is off (its
   reason hostile) or on (its answer and the outside-content note hostile). The "AI is not available" dialogs of every
   tool, the mind map menu, the thinking and answer dialogs, the slides deck and the chat panel (off, on, thinking, with
   and without messages and context) are drawn. */
const SEED_DXA = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  S.settings.featAI = true; S.settings.featDocsAI = true;
  const p = AFP.create({ title: "Deck " + X, body: "# One " + X + "\n\n- a\n\n---\n\n# Two\n\n- b " + X });
  const q = AFP.create({ title: "Other " + X, body: "Other body" });
  createTask({ title: "Tagged " + X, tags: ["t" + X] });
  await lzSrc("lib/doc-render.js");
  return { pid: [p.id, q.id] };
};
const SNAP_DXA = async ([[pid, qid]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = DocsAI, real = window.AFA, realPid = DX.pageIdNow;
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const panel = () => { W.draw(); const e = document.getElementById("dxa-panel"); return e ? e.innerHTML : ""; };
  const blk = document.createElement("div"); blk.innerHTML = '<img src="data:,"><pre>let a = 1;</pre>'; blk.dataset.lang = "js";
  let answer = new Promise(() => {});
  const on = { status: () => ({ ok: true }), ask: () => answer, outsideNote: () => '<p class="afa-outside">Outside ' + X + "</p>" };
  try {
    window.AFA = { status: () => ({ ok: false, why: "why " + X }) };
    W.describeImage(null, blk); out["describe off"] = wrap(); closeModal();
    W.codeAction(null, blk, "check"); out["code off"] = wrap(); closeModal();
    W.mindmap(pid, "outline"); out["mind off"] = wrap(); closeModal();
    W.slides(pid); out["slides off"] = wrap(); closeModal();
    ACT["dxa-mind"](null, null, { v: pid + X }); out["mind menu"] = wrap(); closeModal();
    out.deck = W.deckHTML(pid);
    DX.pageIdNow = () => pid; S.ui.dxaOpen = pid;
    const c = W.chat.state(pid), ctx = c.ctx.slice();
    c.ctx.push({ kind: "tag", id: "t" + X, label: "t" + X }, { kind: "page", id: qid, label: "Other " + X });
    c.msgs = [{ role: "user", content: "Q " + X }, { role: "assistant", content: "**A** " + X + "\n\n<script>x()</script>", outside: true }, { role: "assistant", content: "Err " + X, err: true }];
    out["chat off"] = panel();
    window.AFA = on; out["chat on"] = panel(); c.busy = true; out["chat busy"] = panel(); c.busy = false;
    const msgs = c.msgs; c.msgs = []; c.ctx.splice(0, c.ctx.length, ...ctx); out["chat empty"] = panel(); c.msgs = msgs;
    W.codeAction(null, blk, "explain"); out.thinking = wrap(); closeModal();
    answer = Promise.resolve("## Answer " + X + "\n\n<img src=x onerror=alert(2)> text");
    await W.codeAction(null, blk, "check"); out.answer = wrap(); closeModal();
  } finally { window.AFA = real; DX.pageIdNow = realPid; S.ui.dxaOpen = null; W.draw(); }
  return out;
};

/* Plug-in dialogs and shared plug-ins (HT-36): two plug-ins of this device (one shared with an older copy), and shared
   plug-ins from other devices with hostile names, devices and code: one allowed here, one whose code changed since it
   was allowed (with the line diff), one allowed under the old fingerprint, one new and one too large to review. The
   Settings section (as is, with each confirm step, with nothing shared) and every plug-in dialog (alert, confirm,
   prompt, a form with every field type) are drawn once the SHA-256 of every code is known. */
const SEED_PLG = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, H = c => TrellisSafe.sha256Hex(c);
  S.settings.featPlugins = true;
  localStorage.setItem("trellis-plugins-v1", JSON.stringify({ list: [{ id: "pm1", name: "Mine " + X, code: "a()" }, { id: "pm2", name: "Other " + X, code: "b()" }] }));
  S.settings.syncedPlugins = [{ id: "pm1", name: "Mine " + X, code: "a()", hash: "sha256:old", by: "here" },
    { id: "in1", name: "Allowed " + X, code: "ok()", by: "Phone " + X }, { id: "in2", name: "Changed " + X, code: "keep()\nnew() // " + X, by: "" },
    { id: "in3", name: "Legacy " + X, code: "leg()" }, { id: "in4", name: "Fresh " + X, code: "fresh() // " + X, by: "Tablet" },
    { id: "in5", name: "Big " + X, code: "x".repeat(200001) }];
  localStorage.setItem("w5b-plg-ok-v2", JSON.stringify({ in1: { sha: await H("ok()"), code: "ok()", at: 1 }, in2: { sha: await H("keep()\nold() // " + X), code: "keep()\nold() // " + X, at: 1 } }));
  localStorage.setItem("w5b-plg-ok-v1", JSON.stringify({ in3: 12345 }));
  saveSettings();
  return { pid: null };
};
const SNAP_PLG = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = W5BUI, u = S.ui.w5b = S.ui.w5b || {};
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const sec = () => OrgPlugins.sections["w5b-plg"]();
  for (const c of S.settings.syncedPlugins.map(p => p.code).concat(["b()"])) for (let i = 0; i < 600 && !W.shaOf(c); i++) await new Promise(requestAnimationFrame);
  out.section = sec();
  u.plgShare = "pm2"; u.plgAllow = "in4"; out["section confirm"] = sec(); u.plgShare = "pm1"; u.plgAllow = "in2"; out["section confirm changed"] = sec(); u.plgShare = u.plgAllow = null;
  const sp = S.settings.syncedPlugins, mine = localStorage.getItem("trellis-plugins-v1");
  S.settings.syncedPlugins = []; localStorage.setItem("trellis-plugins-v1", JSON.stringify({ list: [] })); out["section empty"] = sec();
  S.settings.syncedPlugins = sp; localStorage.setItem("trellis-plugins-v1", mine);
  const r = { name: "Helper " + X }, A = W.API_X;
  const dlgs = { alert: ["T " + X, "M " + X], "alert bare": ["", ""], confirm: ["Sure " + X, "M " + X], prompt: ["Ask " + X, "Label " + X, "Value " + X],
    form: [{ title: "Form " + X, submit: "Go " + X, fields: [{ key: "t", label: "Title " + X, type: "text", value: "v " + X, required: true }, { key: "n", label: "N", type: "textarea", value: "</textarea>" + X },
      { key: "num", label: "Num", type: "number", value: 3 }, { key: "d", label: "Day", type: "date" }, { key: "s", label: "Pick " + X, type: "select", options: ["a" + X, "b"], value: "a" + X }, { key: "c", label: "On " + X, type: "checkbox", value: true }] }] };
  for (const k of Object.keys(dlgs)) { A["ui." + k.split(" ")[0]](k === "form" ? [dlgs[k][0]] : dlgs[k], r); out["dialog " + k] = wrap(); ACT["w5b-plg-dlg"]({ dataset: { v: "cancel" } }); }
  return out;
};

/* Settings → Data dialogs (HT-37): tasks and a project with hostile names; the Mindwtr CSV export drawn in the copy box
   (as where nothing can download), a backup that can't be read and one to restore (merged, then undone), Todoist and
   generic CSV files with hostile titles, columns and file names (the plan, the plan applied then undone, a plan that
   can't be built, the CSV column mapper with and without a title column). Every dialog goes through its real handler,
   with the files handed over as File objects. */
const SEED_FLD = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const pr = createProject({ name: "Proj " + X });
  createTask({ title: "Task " + X, projectId: pr.id, tags: ["t" + X], notes: "n " + X });
  return { pid: null };
};
const SNAP_FLD = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, DO = Flows.DO;
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const until = async f => { for (let i = 0; i < 600 && !f(); i++) await new Promise(requestAnimationFrame); return f(); };
  const shown = async (k, run) => { closeModal(); await run(); await until(() => document.querySelector("#modalWrap h2")); out[k] = wrap(); };
  const el = (name, text) => ({ files: [new File([text], name)], value: "" });
  const cl = window.claude; window.claude = { use: () => {} };
  try { await shown("copy box", () => DO["export-mwcsv"]()); } finally { if (cl === undefined) delete window.claude; else window.claude = cl; }
  await shown("restore bad", () => DO["restore-file"](el("bad " + X + ".json", "not json")));
  const backup = { version: 2, exportedAt: "2026-01-02T00:00:00Z" + X, tasks: [{ id: "rb1", title: "Restored " + X, status: "next", createdAt: 1 }], projects: [{ id: "rp1", name: "RP " + X }], areas: [], settings: {} };
  await shown("restore", () => DO["restore-file"](el("backup " + X + ".json", JSON.stringify(backup))));
  await shown("restore merged", () => DO["restore-merge"]()); DO["restore-undo"]();
  const head = "TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE\n";
  const rows = Array.from({ length: 12 }, (_, i) => `task,"Todo ${i} ${X.replace(/"/g, '""')} @lab${i}",d,4,1,,,2026-03-0${(i % 9) + 1},en,\n`).join("");
  await shown("todoist plan", () => DO["imp-todoist"](el("Inbox " + X + ".csv", head + rows)));
  await shown("todoist applied", () => DO["imp-apply"]()); DO["imp-undo"]();
  await shown("todoist small", () => DO["imp-todoist"](el("Small.csv", head + rows.split("\n")[0] + "\n")));
  await shown("ticktick error", () => DO["imp-ticktick"](el("tt " + X + ".csv", "nothing,here\n1,2\n")));
  const gen = `Title,Due date,Labels,<i>Odd</i> ${X.replace(/"/g, '""')}\n"Gen ${X.replace(/"/g, '""')}",2026-04-05,"a,b",x\nSecond,2026-04-06,,y\n`;
  await shown("csv mapper", () => DO["imp-generic"](el("gen " + X + ".csv", gen)));
  DO["csv-map"]({ dataset: { i: "0" }, value: "ignore" }); out["csv mapper no title"] = wrap();
  closeModal();
  return out;
};

/* OmniProject settings (HT-38): the section before loading (idle, busy, with a hostile error message), not connected,
   and connected with hostile addresses, names, errors, a listed catalogue, notification settings and a webhook address
   shown once (with and without the saved secrets). */
const SNAP_OMNI = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = W10IUI, O = W.omni, keep = Object.assign({}, O);
  const H = () => W.omniHTML();
  try {
    Object.assign(O, { v: null, cat: null, hookUrl: null, busy: false }); out.idle = H(); O.busy = true; out.busy = H(); O.busy = false;
    W._h.say("omni", "Failed " + X, "err"); out["idle message"] = H(); W._h.say("omni", "", "");
    O.v = { source: null }; out["not connected"] = H();
    O.v = { source: { baseUrl: "https://omni.test/" + X, hasToken: true, user: "me " + X, projects: "P1," + X, includeUnassigned: true, writeBack: true, lastSync: 0, lastError: "Err " + X },
      notify: { hasSecret: true, kind: "k " + X, target: "t" + X + "@x.test", on: true, fallbackSlack: false, lastAt: 0, lastVia: "via " + X, lastError: "NErr " + X }, webhook: { hasSecret: true, address: "a" } };
    O.cat = { connectors: [{ name: "Jira " + X, projects: 2 }], projects: [{ id: "id" + X, name: "Name " + X, via: "via " + X }] }; O.hookUrl = "https://omni.test/hook?" + X;
    out.connected = H();
    O.hookUrl = null; out["connected no hook address"] = H();
    O.v.notify = { hasSecret: false, on: false }; O.v.webhook = { hasSecret: false }; out["connected no secrets"] = H();
    O.v.source = Object.assign({}, O.v.source, { lastError: "", hasToken: false, includeUnassigned: false, writeBack: false }); O.cat = null; out["connected no catalogue"] = H();
    O.v = { source: { baseUrl: "", user: "", projects: "" }, notify: {}, webhook: {} }; O.cat = { connectors: [], projects: [] }; O.hookUrl = null;
    out["connected bare"] = H();
  } finally { Object.assign(O, keep); }
  return out;
};

/* Habits and Boards pages (HT-39): counters with hostile titles, icons, colours and notes (a click counter with a goal,
   scheduled weekdays, a reminder and a streak, a running stopwatch, a countdown), tasks with hostile titles and tags,
   a board with hostile panel names (one panel with no matches) and a project to pick. The Habits page, the Boards list,
   a board, the board editor and the note dialog are drawn, then each again with nothing in it. A counter's unit is
   checked on its own (HT-40): before the html tag it reached the page unescaped. */
const SEED_TTP2 = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, d = SP._h.spDay();
  S.settings.counters = [{ id: "c1", title: "Water " + X, type: "click", color: "#1188ff", icon: "W" + X, countOnDay: { [d]: 3, [addDays(d, -2)]: 5 }, trackStreaks: true, streakMin: 2, unit: "glasses",
      streakWeekDays: [1, 2, 3], remindAt: "09:30", notes: { [d]: "Note " + X } },
    { id: "c2", title: "Read " + X, type: "stopwatch", color: "red" + X, countOnDay: { [d]: 1500 }, streakMin: 20 },
    { id: "c3", title: "Stretch " + X, type: "countdown", countdownMin: 30, isOn: false, countOnDay: {} }];
  const pr = createProject({ name: "Proj " + X });
  createTask({ title: "Urgent " + X, tags: ["urgent", "u" + X], projectId: pr.id, priority: 4 }); createTask({ title: "Plain " + X, tags: ["b"] });
  S.settings.boards = [{ id: "b1", title: "Board " + X, panels: [{ id: "p1", title: "Hot " + X, includeTags: ["urgent", "x" + X], tagMode: "any", excludeTags: ["e" + X], projectId: pr.id, done: "no", scheduled: "any", priority: 4 },
    { id: "p2", title: "None " + X, includeTags: ["nothing-has-this"], tagMode: "all", excludeTags: [], projectId: null, done: "any", scheduled: "yes", priority: null }, { id: "p3", title: "All", includeTags: [], tagMode: "all", excludeTags: [], projectId: null, done: "any", scheduled: "any", priority: null }] }];
  saveSettings();
  return { pid: null };
};
const SNAP_TTP2 = () => {
  const out = {}, wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const b = S.settings.boards[0];
  out.habits = LZ_BODY.habits(); out.boards = LZ_BODY.boards(); out.board = LZ_BODY["sp-board"]({ board: b });
  ACT["sp-b-edit"](null, null, { v: "b1" }); out["board editor"] = wrap(); closeModal();
  ACT["sp-c-note"](null, null, { v: "c1" }); out.note = wrap(); closeModal();
  ACT["sp-c-note"](null, null, { v: "c3" }); out["note empty"] = wrap(); closeModal();
  const cs = S.settings.counters, bs = S.settings.boards;
  S.settings.counters = []; S.settings.boards = []; out["habits none"] = LZ_BODY.habits(); out["boards none"] = LZ_BODY.boards();
  out["board no panels match"] = LZ_BODY["sp-board"]({ board: { id: "b2", title: "x", panels: [b.panels[1]] } });
  S.settings.counters = cs; S.settings.boards = bs;
  return out;
};

/* Nextcloud and CalDAV settings (HT-41): projects with hostile names; the section before loading (idle, with a message)
   and loaded: a Nextcloud account (task list, events calendar, a calendar that does neither, Deck, backups, a sync
   result) and a CalDAV account (no calendars, a failed sync) with hostile labels, users, addresses and calendar names,
   Talk and Matrix forms with hostile values, the openDesk / La Suite checklist and a sign-in waiting; then busy and with
   nothing optional. The file picker is drawn loading, listing hostile folder and file names (from an in-page stand-in
   for the sync server) and failing. */
const SEED_QNC = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const a = createProject({ name: "Alpha " + X }), b = createProject({ name: "Beta " + X });
  return { pid: [a.id, b.id] };
};
const SNAP_QNC = async ([[pa, pb]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = W10IUI, Q = W.qnc, keep = Object.assign({}, Q), srv = W.test.server, ft = W.fetch;
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const until = async f => { for (let i = 0; i < 600 && !f(); i++) await new Promise(requestAnimationFrame); return f(); };
  const H = () => W.qncHTML();
  try {
    Object.assign(Q, { data: null, chat: null, suites: null, busy: false, flow: null, pick: null }); out.idle = H();
    W._h.say("qnc", "Failed " + X, "err"); out["idle message"] = H(); W._h.say("qnc", "", "");
    const nc = { id: "a1", kind: "nextcloud", label: "NC " + X, user: "u " + X, server: "https://cloud.test/" + X, files: true, deckSource: false, auto: 15, lastSync: 0,
      lastResult: { tasks: [{ created: 1, pushed: 2, conflicts: 1 }], events: { created: 1 } }, backup: { on: true, folder: "/B " + X, keep: 7, last: 0 }, events: { inbox: true, projects: [pa] },
      calendars: [{ name: "Cal " + X, url: "u" + X, color: "#123456", comps: ["VTODO", "VEVENT"], mode: "tasks", projectId: pb }, { name: "Ev " + X, url: "e" + X, color: "#654321", comps: ["VEVENT"], mode: "events" }, { name: "Off " + X, url: "o", comps: [], mode: "off" }] };
    const cd = { id: "a2", kind: "caldav", label: "", user: "x" + X, server: "s" + X, files: false, auto: 0, lastSync: 0, lastResult: { error: "E " + X }, calendars: [], events: { inbox: false, projects: [] }, backup: {} };
    Object.assign(Q, { data: { accounts: [nc, cd] }, flow: { loginUrl: "https://cloud.test/login?" + X },
      chat: { talk: { server: "https://talk.test/" + X, conversation: "c" + X, hasSecret: true, reminders: true, digest: true, digestTime: "07:30", lastError: "TErr " + X }, matrix: { homeserver: "https://mx.test/" + X, room: "#r" + X, hasToken: false } },
      suites: { status: { opendesk: [{ done: true, what: "What " + X, how: "How " + X }], lasuite: [{ done: false, what: "W2", how: "H2" }] } } });
    out.loaded = H();
    Q.busy = true; nc.deckSource = true; out["loaded busy"] = H(); Q.busy = false;
    Object.assign(Q, { chat: null, suites: null, flow: null, data: { accounts: [cd] } }); out["loaded bare"] = H();
    W.test.server = { base: "https://sync.test", token: "tok" };
    let fail = false;
    W.fetch = async url => { const u = new URL(url); if (fail || !/\/files$/.test(u.pathname)) return { ok: false, status: 500, text: async () => JSON.stringify(({ error: "Broken " + X }) )};
      return { ok: true, status: 200, text: async () => JSON.stringify(({ items: [{ dir: true, path: "/D " + X, name: "Dir " + X }, { dir: false, path: "/f " + X, name: "File " + X }] }) )}; };
    Q.pick = { taskId: "t1", acct: "a1", path: "/", items: null, pub: true };
    ACT["qnc-pick-dir"]({ dataset: { v: "/Docs " + X + "/Sub" } }); out["picker loading"] = wrap();
    await until(() => /qnc-pick-file/.test(wrap())); out.picker = wrap();
    ACT["qnc-pick-dir"]({ dataset: { v: "/" } }); await until(() => /qnc-pick-file/.test(wrap())); out["picker root"] = wrap();
    fail = true; ACT["qnc-pick-dir"]({ dataset: { v: "/" } }); await until(() => /class="callout"/.test(wrap())); out["picker error"] = wrap();
    closeModal();
  } finally { Object.assign(Q, keep); W.test.server = srv; W.fetch = ft; }
  return out;
};

/* Hosted account (HT-42): an in-page stand-in for the account server says the page is in hosted mode, so the Account
   section is added. Its views are drawn from the account state: loading, signed out (sign in, create an account, forgot
   passphrase, with a hostile message) and signed in with hostile e-mail, plan, device, passkey, organisation and
   billing names (with a pending deletion, then with nothing listed); then the dialogs: each passphrase step, Add a
   passkey, the e-mail link dialogs (verify, reset, join an organisation) and the organisation dialog (owner, admin with
   no invitations). The fixture's copy is named TrellisAccountBefore, as two top-level consts of one name can't load. */
const SEED_ACCT = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, real = window.fetch;
  const F = window.__acctFake = { org: null };
  window.fetch = async (url, o) => {
    const u = new URL(String(url), location.href); if (!u.pathname.startsWith("/account/api/")) return real(url, o);
    const J = (status, j) => new Response(JSON.stringify(j), { status, headers: { "Content-Type": "application/json" } }), k = u.pathname.slice(12);
    if (k === "/info") return J(200, { saas: true, signup: true, passkeys: true, billing: true, name: "Host " + X, deleteGraceDays: 9 });
    if (k.startsWith("/orgs/") && F.org) return J(200, F.org);
    return J(401, { error: "signed out" });
  };
  return { pid: null };
};
const SNAP_ACCT = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, A = window.TrellisAccountBefore || TrellisAccount, F = window.__acctFake;
  const until = async f => { for (let i = 0; i < 600 && !f(); i++) await new Promise(requestAnimationFrame); return f(); };
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const secs = () => SETTINGS_SECTIONS.filter(x => x.id === "acct");
  await until(() => secs().length === (window.TrellisAccountBefore ? 2 : 1) && A._st.loaded);
  const st = A._st, keep = Object.assign({}, st), sec = () => secs()[secs().length - 1].html();
  try {
    st.loaded = false; out.loading = sec(); st.loaded = true;
    st.me = null; st.msg = null; for (const v of ["signin", "signup", "forgot"]) { st.view = v; out["signed out " + v] = sec(); }
    st.view = "signin"; st.msg = { msg: "Msg " + X, kind: "err" }; out["signed out message"] = sec(); st.msg = null;
    st.me = { email: "me" + X + "@x.test", plan: "pro " + X, passkeys: [{ id: "pk1", name: "Key " + X }], limits: { maxDevices: 3 }, deletion: null };
    st.devices = [{ id: "d1", name: "Laptop " + X, lastSeenAt: "2026-11-01T10:00:00Z" }, { id: "d2" }]; st.orgs = [{ id: "o1", name: "Org " + X, role: "owner" }];
    st.bill = { testMode: true, plans: [{ id: "free", name: "Free", for: "account", intervals: [] }, { id: "pro", name: "Pro " + X, for: "account", intervals: ["month", "year"] }, { id: "team", name: "Team " + X, for: "org", intervals: ["year"] }],
      account: { plan: "free", status: "" }, orgs: [{ id: "o1" + X, name: "Org " + X, plan: "team", status: "active", currentPeriodEnd: "2026-12-01", cancelAtPeriodEnd: true, portal: true, comp: true }] };
    out["signed in"] = sec();
    st.me = Object.assign({}, st.me, { deletion: { purgeAt: "2027-01-01T00:00:00Z" }, passkeys: [] }); st.devices = []; st.orgs = []; st.bill = Object.assign({}, st.bill, { testMode: false, account: { plan: "pro", status: "past_due", graceUntil: "2026-12-24" }, orgs: [] });
    out["signed in bare"] = sec();
    for (const v of ["pass", "export", "del"]) { ACT["acct-step"]({ dataset: { v } }); out["step " + v] = wrap(); closeModal(); }
    ACT["acct-pk-add"](); out["passkey add"] = wrap(); closeModal();
    A.hash("#trellis-verify=" + "v".repeat(30)); out["link verify"] = wrap(); closeModal();
    A.hash("#trellis-reset=" + "r".repeat(30)); out["link reset"] = wrap(); closeModal();
    A.hash("#trellis-invite=" + "i".repeat(30)); out["link invite"] = wrap(); closeModal();
    F.org = { id: "o1", name: "Org " + X, myRole: "owner", seats: { used: 2, limit: 5 }, plan: "team " + X, members: [{ id: "m1", email: "me" + X, role: "owner", you: true }, { id: "m2", email: "a" + X, role: "admin" }, { id: "m3", email: "b" + X, role: "member" }],
      invites: [{ id: "i1", email: "inv" + X, role: "member" }], spaces: [{ id: "s1", name: "Space " + X }] };
    await ACT["acct-org"]({ dataset: { v: "o1" } }); out["org owner"] = wrap(); closeModal();
    F.org = Object.assign({}, F.org, { myRole: "admin", invites: [], spaces: [], seats: { used: 1 } });
    await ACT["acct-org"]({ dataset: { v: "o1" } }); out["org admin"] = wrap(); closeModal();
  } finally { Object.assign(st, keep); F.org = null; }
  return out;
};

/* Plug-in packages (HT-43): two installed packages with hostile names and a pasted plug-in; the section with the
   built-in catalogue; a package under review with a hostile id, name, description, author, permissions, SHA-256,
   warnings and code (pinned by the catalogue, of the ZIP), then with nothing optional (of the code, of named files); a
   catalogue with a hostile name listing one installed package, one with an update and a new one; an empty catalogue;
   no catalogue (idle, loading); a catalogue address set; messages; and the page as a claude.ai artifact. */
const SEED_PKG = () => { S.settings.featPlugins = true; saveSettings(); return { pid: null }; };
const SNAP_PKG = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = W10IUI, K = "trellis-plugins-v1", M = W._h.META();
  const keep = { list: localStorage.getItem(K), review: W.plg.review, index: W.plg.index, busy: W.busy.idx, url: M.get("w10iIndexUrl", ""), claude: window.claude };
  const sec = () => OrgPlugins.sections["w10i-plg"]();
  try {
    localStorage.setItem(K, JSON.stringify({ enabled: true, list: [{ id: "p1", name: "Pasted " + X, code: "a()" },
      { id: "pkg-one", name: "One " + X, code: "b()", v: "1.0.0", pkg: { id: "one" } }, { id: "pkg-two", name: "Two " + X, code: "c()", v: "", pkg: { id: "two" } }] }));
    W.plg.review = null; out.plain = sec();
    W.plg.review = { id: "rev" + X, name: "Rev " + X, version: "1.2.3" + X, description: "Desc " + X, author: "Auth " + X, permissions: ["network", "p" + X], sha: "ab" + X, shaCovers: "zip", shaPinned: true,
      warnings: ["Warn " + X, "W2"], code: "run() // " + X + "</pre>" };
    out.review = sec();
    W.plg.review = { id: "r2", name: "R2", version: "0.0.1", permissions: [], sha: "", shaCovers: "code", warnings: [], code: "" }; out["review bare"] = sec();
    W.plg.review.shaCovers = "manifest.json, " + X; out["review files"] = sec();
    W.plg.review.shaCovers = undefined; out["review default"] = sec(); W.plg.review = null;
    W.plg.index = { from: "https://idx.test/" + X, name: "Index " + X, plugins: [{ id: "one", name: "One " + X, version: "1.0.0", description: "D1 " + X },
      { id: "two", name: "Two " + X, version: "2.0.0", description: "D2 " + X }, { id: "new" + X, name: "New " + X, version: "0.1.0" + X, description: "" }], errors: [] };
    out.catalogue = sec();
    W.plg.index = { from: "", plugins: [], errors: [] }; out["catalogue empty"] = sec();
    W.plg.index = null; W.busy.idx = false; out["no catalogue"] = sec(); W.busy.idx = true; out["no catalogue loading"] = sec(); W.busy.idx = false;
    M.set("w10iIndexUrl", "https://idx.test/a?b=" + X); out["catalogue address"] = sec();
    W._h.say("plg", "Plg " + X, "err"); W._h.say("cat", "Cat " + X, "ok"); out.messages = sec(); W._h.say("plg", "", ""); W._h.say("cat", "", "");
    window.claude = { use: () => null }; out.artifact = sec();
  } finally {
    if (keep.list == null) localStorage.removeItem(K); else localStorage.setItem(K, keep.list);
    Object.assign(W.plg, { review: keep.review, index: keep.index }); W.busy.idx = keep.busy; M.set("w10iIndexUrl", keep.url); window.claude = keep.claude;
  }
  return out;
};

/* Microsoft 365 and Google Workspace (HT-44): the section before loading (with a message), as a claude.ai artifact, with
   neither provider set up, with both offering the connect form, connected (hostile account names, errors, webhook
   errors and times; every feature on, then off, then without push or a sign-in needed) and the Link a cloud file
   dialog (before loading, with one account, with both) for a task with a hostile id. */
const SNAP_WS = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = W10IUI, keep = { ws: W.ws, claude: window.claude };
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  try {
    W.ws = null; out.idle = W.wsHTML(); W._h.say("qws", "Oops " + X, "err"); out["idle message"] = W.wsHTML(); W._h.say("qws", "", "");
    window.claude = { use: () => null }; out.artifact = W.wsHTML(); window.claude = keep.claude;
    const off = { configured: false, digest: false, reminders: false };
    W.ws = { available: { microsoft: false, google: false, push: false }, microsoft: { connected: false }, google: { connected: false }, notify: { teams: off, gchat: off } }; out["not set up"] = W.wsHTML();
    W.ws.available = { microsoft: true, google: true, push: true }; out.connect = W.wsHTML();
    const ms = { connected: true, needsReauth: true, account: { email: "me" + X }, features: ["calendar", "files", "todo", "odd" + X], calendar: { on: true, linked: 3, lastSync: "2026-01-02T03:04:05Z", lastError: "CalErr " + X }, subscriptions: [1, 2] };
    const gg = { connected: true, account: { name: "G " + X }, features: ["gmail", "drive", "calendar"], gmail: { on: true, imported: 4, lastPoll: "2026-02-03T04:05:06Z", lastError: "GErr " + X }, calendarWatch: { on: true } };
    W.ws = { available: { microsoft: true, google: true, push: true }, microsoft: ms, google: gg,
      notify: { teams: { configured: true, digest: true, reminders: true, time: "07:15", lastError: "TErr " + X }, gchat: { configured: false, time: "" } } };
    out.connected = W.wsHTML();
    ms.calendar.on = false; gg.gmail.on = false; gg.calendarWatch.on = false; ms.calendar.lastError = gg.gmail.lastError = ""; ms.calendar.lastSync = gg.gmail.lastPoll = null; out["connected off"] = W.wsHTML();
    W.ws.available.push = false; ms.needsReauth = false; ms.account = null; gg.account = {}; out["no push"] = W.wsHTML();
    ms.features = []; gg.features = []; out["no features"] = W.wsHTML();
    W.ws = null; W.wsLink("t" + X); out["link before load"] = wrap(); closeModal();
    W.ws = { microsoft: { connected: false }, google: { connected: true } }; W.wsLink("t2"); out["link google"] = wrap(); closeModal();
    W.ws = { microsoft: { connected: true }, google: { connected: true } }; W.wsLink("t3"); out["link both"] = wrap(); closeModal();
  } finally { W.ws = keep.ws; window.claude = keep.claude; }
  return out;
};

/* AI chat extras (HT-45): two saved chats and two pages with hostile titles, a conversation with hostile text. The
   saved-chats list (as is, one open, while an answer is on its way, a delete to confirm, renaming, renamed, empty), the
   answer actions (each answer, while busy), the Add to page dialog, the "Make changes" switch (off, on), the library's
   AI start button and the page chat's extra context options. The chat page carries both copies' layers once the fixture
   has loaded, so the last list and switch drawn are the ones compared, and the last AFTER hook of each kind is run. */
const SEED_W10A = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  S.settings.featAI = true; saveSettings();
  AFP.create({ title: "Page " + X, body: "x" }); AFP.create({ title: "", body: "y" });
  return { pid: null };
};
const SNAP_W10A = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, K = "w10a-chats-v1", A = AFA.chat, keep = { list: localStorage.getItem(K), msgs: A.st.msgs, busy: A.st.busy };
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const last = (h, sel) => { const d = document.createElement("div"); d.innerHTML = h; const e = [...d.querySelectorAll(sel)].pop(); return e ? e.outerHTML : ""; };
  const list = () => last(BODY["afa-chat"](), ".w10a-chats"), mode = () => last(BODY["afa-chat"](), ".aib-mode");
  const after = (re, m) => AFTER.filter(f => re.test(String(f))).pop()(m);
  const msgs = [{ role: "user", content: "Q " + X }, { role: "assistant", content: "A " + X }, { role: "user", content: "Q2" }, { role: "assistant", content: "A2" }];
  const at = Date.UTC(2026, 0, 5);
  try {
    localStorage.setItem(K, JSON.stringify({ v: 1, list: [{ id: "c1" + X, title: "Chat " + X, at, msgs }, { id: "c2" + X, title: "", at, msgs: [] }] }));
    A.st.msgs = msgs.slice(); A.st.busy = false;
    out.list = list();
    ACT["w10a-chat-open"](null, null, { v: "c1" + X }); A.st.msgs = msgs.slice(); out["list open"] = list();
    A.st.busy = true; out["list busy"] = list(); A.st.busy = false;
    ACT["w10a-chat-del"](null, null, { v: "c2" + X }); out["list delete"] = list();
    ACT["w10a-chat-ren"](null, null, { v: "c1" + X }); out["list rename"] = list();
    ACT["form:w10a-chat-ren"]({ dataset: { id: "c1" + X }, t: { value: "Renamed " + X } }); out["list renamed"] = list();
    localStorage.setItem(K, JSON.stringify({ v: 1, list: [] })); out["list empty"] = list();
    const box = document.createElement("div"); box.className = "afa-chat-log"; box.innerHTML = '<div class="afa-msg user">q</div><div class="afa-msg assistant">a</div><div class="afa-msg user">q</div><div class="afa-msg assistant">b</div>';
    document.body.appendChild(box); after(/w10a-acts/, { kind: "afa-chat" }); out.actions = box.innerHTML;
    box.querySelectorAll(".w10a-acts").forEach(e => e.remove()); A.st.busy = true; after(/w10a-acts/, { kind: "afa-chat" }); out["actions busy"] = box.innerHTML; A.st.busy = false; box.remove();
    ACT["w10a-ans-page"](null, null, { v: 1 }); out["to page"] = wrap(); closeModal();
    ACT["aib-mode"]({ checked: false }); out["mode off"] = mode(); ACT["aib-mode"]({ checked: true }); out["mode on"] = mode(); ACT["aib-mode"]({ checked: false });
    const vb = document.getElementById("viewBody"), bar = document.createElement("div"); bar.className = "om-bar"; vb.appendChild(bar);
    after(/aib-st/, { kind: "om-lib" }); out["library start"] = bar.innerHTML; bar.remove();
    out["context options"] = DocsAI.ctxMore.filter(x => x.id === "aib").pop().opts();
  } finally {
    if (keep.list == null) localStorage.removeItem(K); else localStorage.setItem(K, keep.list);
    A.st.msgs = keep.msgs; A.st.busy = keep.busy;
  }
  return out;
};

/* Page comments (HT-46): a page whose comments have hostile authors, text (a link and a mention) and quotes; the
   panel's Open tab (a detached quoted thread with an edited reply, a whole-page thread), with a comment being edited,
   a delete to confirm and a thread selected, a new comment's draft, the Resolved tab, and both tabs of a page with no
   comments. */
const SEED_DXC = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  S.settings.featDocComments = true; S.settings.people = [{ name: "Ann" }]; saveSettings();
  const at = Date.UTC(2026, 0, 5);
  const p = AFP.create({ title: "Commented " + X, body: "Some text" }), q = AFP.create({ title: "Bare", body: "x" });
  AFP.update(p.id, { comments: [
    { id: "c1", at, by: "Bob " + X, dev: "d", text: "Look " + X + " https://ex.test/a?b=1 @Ann\nline", bid: "b", start: 0, end: 4, quote: "Some " + X },
    { id: "r1", parent: "c1", at: at + 1, by: "", dev: "d", text: "Reply " + X, editedAt: at + 2 },
    { id: "c2", at: at + 3, by: "Cy", dev: "d", text: "Whole page" },
    { id: "c3", at: at + 4, by: "Di " + X, dev: "d", text: "Done " + X, resolved: true, resolvedAt: at + 5, quote: "q " + X }] });
  return { pid: [p.id, q.id] };
};
const SNAP_DXC = async ([[pid, qid]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, real = DX.pageIdNow, W = DocsComments;
  const panel = id => { DX.pageIdNow = () => id; W.force = true; W.refresh(); W.force = false; const e = document.getElementById("dxc-panel"); return e ? e.innerHTML : ""; };
  const ui = () => Object.assign(S.ui, { dxcOpen: true, dxcTab: "open", dxcEdit: null, dxcConfirm: null, dxcSel: null, dxcDraft: null });
  try {
    ui(); out.open = panel(pid);
    S.ui.dxcEdit = "r1"; out.editing = panel(pid); ui();
    S.ui.dxcConfirm = "c1"; out.confirm = panel(pid); ui();
    S.ui.dxcSel = "c1"; out.selected = panel(pid); ui();
    S.ui.dxcDraft = { pid, anchor: { bid: "b", start: 0, end: 4, quote: "Draft " + X } }; out.draft = panel(pid); ui();
    S.ui.dxcTab = "res"; out.resolved = panel(pid); ui();
    out["empty open"] = panel(qid); S.ui.dxcTab = "res"; out["empty resolved"] = panel(qid); ui();
    S.ui.dxcEdit = "c3"; S.ui.dxcTab = "res"; S.ui.dxcConfirm = "c3"; out["resolved editing"] = panel(pid);
  } finally { ui(); S.ui.dxcOpen = false; DX.pageIdNow = real; W.refresh(); }
  return out;
};

/* External calendars (HT-47): two subscribed feeds and the Google Calendar overlay with hostile names, areas with
   hostile names, and a stand-in for the page's calendar events (hostile titles, sources and categories). Settings →
   External calendars with no feeds, with every feed (a coloured one shown in an area, one split into categories with
   one hidden, a plain one) and then other settings, with no areas, with only Google Calendar, and the project's Link
   calendar event picker (events, one without a source, none). */
const SEED_GXF = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const p = createProject({ name: "Proj " + X });
  return { pid: p.id };
};
const SNAP_GXF = async ([pid]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, st = S.settings, keep = { ics: st.vxIcs, g: st.gcalOverlay, cfg: st.gxFeeds, areas: st.areas, route: S.route, list: window.listCalEvents, hid: localStorage.getItem("trellis-gx-hidden-cal-v1") };
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const H = () => GXUI._h.feedsHTML(), d = today(), day = n => GX.addDays(d, n);
  let evs = [];
  try {
    window.listCalEvents = () => evs.slice();
    Object.assign(st, { vxIcs: [], gcalOverlay: false, gxFeeds: {}, areas: [] }); out.none = H();
    Object.assign(st, { vxIcs: [{ id: "f1", name: "Feed " + X }, { id: "f2", name: "Split " + X }, { id: "f3", name: "" }], gcalOverlay: true,
      gxFeeds: { f1: { color: "#112233", areas: ["arW"] }, f2: { areas: ["gone"] } }, areas: [{ id: "arW", name: "Work " + X }, { id: "arH", name: "Home" }] });
    evs = [{ id: "e1@" + day(1), feedId: "f1", title: "Meet " + X, start: day(1) + "T09:30", end: day(1) + "T10:00", source: "Feed " + X },
      { id: "e2", feedId: "f2", title: "Cat one", start: day(2), categories: ["Cat " + X], catColor: "#445566" },
      { id: "e3", feedId: "f2", title: "Cat two " + X, start: day(3), categories: ["Other"] }, { id: "e4", feedId: "f3", title: "Plain", start: day(4) }];
    localStorage.setItem("trellis-gx-hidden-cal-v1", JSON.stringify({ "f2::Other": true }));
    out.feeds = H();
    localStorage.removeItem("trellis-gx-hidden-cal-v1"); out["feeds nothing hidden"] = H();
    st.gxFeeds = { f2: { areas: ["arW", "arH"], color: "#000000" }, f3: { color: "#abcdef" } }; out["feeds other settings"] = H();
    st.areas = []; out["feeds no areas"] = H();
    const ics = st.vxIcs; st.vxIcs = []; out["google only"] = H(); st.vxIcs = ics;
    S.route = "project:" + pid;
    ACT["gx-plink-pick"](); out.picker = wrap(); closeModal();
    evs = [{ id: "e9", title: "No source " + X, start: day(5) + "T23:59" }]; ACT["gx-plink-pick"](); out["picker no source"] = wrap(); closeModal();
    evs = []; ACT["gx-plink-pick"](); out["picker empty"] = wrap(); closeModal();
  } finally {
    window.listCalEvents = keep.list; Object.assign(st, { vxIcs: keep.ics, gcalOverlay: keep.g, gxFeeds: keep.cfg, areas: keep.areas }); S.route = keep.route;
    if (keep.hid == null) localStorage.removeItem("trellis-gx-hidden-cal-v1"); else localStorage.setItem("trellis-gx-hidden-cal-v1", keep.hid);
  }
  return out;
};

/* Plug-in commands and the catalogue (HT-48): two running plug-ins (stand-ins) with hostile names and command labels,
   one command for the task menu; the commands section (none, two with and without keys, one waiting for a key), the
   task menu entries; the catalogue with nothing installed, one installed, one out of date, one to confirm, and a
   message. */
const SNAP_PCMD = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, R = OrgPlugins.running, K = "trellis-plugins-v1", keep = { list: localStorage.getItem(K), ui: S.ui.w7d, rec: window.UX && UX.rec };
  const sec = k => OrgPlugins.sections[k](), mb = (a, l, i, at) => `<button data-act="${a}" data-i="${i}" ${at}>${l}</button>`;
  try {
    out["commands none"] = sec("w7d-plgcmd"); out["menu none"] = W7D.taskMenu.html({}, mb);
    R["hx1"] = { commands: [{ id: "c1" + X, label: "Do " + X, context: "task" }, { id: "c2" + X, label: "Other " + X }], name: "Plug " + X };
    R["hx2"] = { commands: [{ id: "c3", label: "Third" }], name: "" };
    out.commands = sec("w7d-plgcmd"); out.menu = W7D.taskMenu.html({}, mb);
    if (window.UX) { UX.rec = "plg.hx2.c3"; out["commands recording"] = sec("w7d-plgcmd"); UX.rec = keep.rec; }
    S.ui.w7d = {}; localStorage.setItem(K, JSON.stringify({ enabled: true, list: [] })); out.catalogue = sec("w7d-catalog");
    localStorage.setItem(K, JSON.stringify({ enabled: true, list: [{ id: "cat-sort-priority", v: 1, name: "a", code: "" }, { id: "cat-archive-old", v: 0, name: "b", code: "" }] }));
    out["catalogue installed"] = sec("w7d-catalog");
    S.ui.w7d.catConfirm = "daily-summary"; out["catalogue confirm"] = sec("w7d-catalog"); S.ui.w7d.catConfirm = "archive-old"; out["catalogue confirm update"] = sec("w7d-catalog");
    W7D._h.say("cat", "Msg " + X, "err"); out["catalogue message"] = sec("w7d-catalog"); W7D._h.say("cat", "", "");
  } finally {
    delete R.hx1; delete R.hx2; S.ui.w7d = keep.ui;
    if (keep.list == null) localStorage.removeItem(K); else localStorage.setItem(K, keep.list);
  }
  return out;
};

/* Page history (HT-49): a page with a hostile title and four versions (hostile headings, text, a script tag and a
   title change, one restored) and an empty page. The history dialog with the newest version (its changes, compared
   with now), an older version picked (its changes, compared with now, the restore confirm step) and the empty page's
   dialog. Each pane is read once it has stopped loading. */
const SEED_DXH = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  S.settings.featDocsHistory = true; saveSettings();
  await Lazy.load("history");
  DXH.cfg.coalesceMs = 0;
  const p = AFP.create({ title: "Hist " + X, body: "# Head " + X + "\n\nfirst" });
  await DXH.close(p.id);
  AFP.update(p.id, { body: "# Head " + X + "\n\nsecond " + X + "\n\n<script>x()</script>" }); await DXH.close(p.id);
  AFP.update(p.id, { title: "Renamed " + X, body: "# Head " + X + "\n\nthird" }); await DXH.close(p.id);
  const l = await DXH.list(p.id); await DXH.restore(p.id, l[l.length - 1].id);
  const q = AFP.create({ title: "", body: "" });
  return { pid: [p.id, q.id] };
};
const SNAP_DXH = async ([[pid, qid]]) => {
  const out = {};
  // the third mode button, the tools row (WKT-03), Keep / Delete (WKT-06) and the name form (IG-49) came after the conversion: left out of both sides
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#").replace(/<button type="button"[^>]*data-v="pick">[^<]*<\/button>/, "").replace(/<button type="button"[^>]*data-v="blame">[^<]*<\/button>/, "").replace(/<div class="dxh-tools">.*?<\/button><\/div>/, "").replace(/<button type="button" class="btn[^"]*"[^>]*data-act="dxh-(keep|del)"[^>]*>[^<]*<\/button>/g, "").replace(/\s*<form data-form="dxh-name".*?<\/form>/, "");
  const until = async f => { for (let i = 0; i < 600 && !f(); i++) await new Promise(requestAnimationFrame); return f(); };
  const settled = async () => { await until(() => { const d = document.querySelector("#modalWrap .dxh-diff"); return d && d.innerHTML && !/Loading…/.test(d.innerHTML); }); return wrap(); };
  const rows = (await DXH.list(pid)).map(v => v.id);
  await DXH.open(pid); out.newest = await settled();
  ACT["dxh-mode"](null, null, { v: "now" }); out["newest now"] = await settled();
  ACT["dxh-pick"](null, null, { v: rows[2] }); out["older now"] = await settled();
  ACT["dxh-mode"](null, null, { v: "prev" }); out.older = await settled();
  ACT["dxh-pick"](null, null, { v: rows[rows.length - 1] }); out.oldest = await settled();
  ACT["dxh-restore"](); out["oldest confirm"] = await settled();
  ACT["dxh-pick"](null, null, { v: rows[1] }); out.second = await settled();
  closeModal();
  await DXH.open(qid); out.empty = await settled(); ACT["dxh-mode"](null, null, { v: "now" }); out["empty now"] = await settled(); closeModal();
  return out;
};

/* Filter builder (HT-50): tags, a project, a person and project properties (text, number, date, select, multi-select,
   checkbox) with hostile names and values. The builder in a stand-in saved filter dialog for an empty query, every field
   (all, then any), every property condition, a date property's own date, a query too complex to show, after Add condition and
   after a remove; and Manage views' Build filter button and the builder it opens. */
const SEED_FB = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, Y = "<img src=x>&amp;"; // Y: what the filter syntax can quote
  S.settings.people = [{ name: "Ann " + Y }]; saveSettings();
  const p = createProject({ name: "P " + Y });
  p.fields = [{ name: "Text " + Y, type: "text" }, { name: "Num", type: "number" }, { name: "When", type: "date" }, { name: "Pick", type: "select", options: ["Opt " + Y, "B"] },
    { name: "Many", type: "multi", options: ["M " + Y] }, { name: "Done", type: "checkbox" }];
  saveProject(p);
  createTask({ title: "T", tags: ["t" + Y], projectId: p.id });
  return { pid: p.id };
};
const SNAP_FB = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, Y = "<img src=x>&amp;", out = {};
  const dlg = q => { openModal(String(HtmlTag.html`<form data-form="pj-filter"><label>Q<input name="query" value="${q}"></label></form>`)); VX._h.mountBuilder(); }; // the dialog's MODAL_AFTER hook mounts it first
  const box = () => document.querySelector("#modalWrap .vx-fb-box").innerHTML;
  const props = [{ name: "Text " + Y, type: "text" }, { name: "Num", type: "number" }, { name: "When", type: "date" }, { name: "Pick", type: "select", options: ["Opt " + Y, "B"] }, { name: "Many", type: "multi", options: ["M " + Y] }, { name: "Done", type: "checkbox" }];
  const Q = (join, rows) => VX.fbQuery({ join, rows, props });
  const fields = [{ f: "priority", op: ">=", v: "3" }, { f: "dueDate", op: "<", v: "now+7d/d" }, { f: "labels", op: "in", v: "t" + Y }, { f: "project", op: "in", v: "P " + Y }, { f: "assignees", op: "in", v: "Ann " + Y }, { f: "title", op: "like", v: "Hello " + Y }, { f: "done", op: "=", v: "true" }];
  dlg(""); out.empty = box(); closeModal();
  dlg(Q("&&", fields)); out.fields = box(); closeModal();
  dlg(Q("||", fields)); out["fields any"] = box(); closeModal();
  dlg(Q("&&", [{ f: "cf:Text " + Y, op: "like", v: "x " + Y }, { f: "cf:Num", op: ">", v: "5" }, { f: "cf:When", op: "<", v: "now/d" }, { f: "cf:Pick", op: "=", v: "Opt " + Y }, { f: "cf:Many", op: "!=", v: "M " + Y }, { f: "cf:Done", op: "true", v: "" }, { f: "cf:Text " + Y, op: "empty", v: "" }])); out.properties = box(); closeModal();
  dlg(Q("&&", [{ f: "cf:When", op: ">=", v: "2026-01-01" }])); out["own date"] = box(); closeModal();
  dlg("((weird " + X); out.unparsed = box();
  document.querySelector("#modalWrap [data-vx-fbadd]").click(); out.added = box();
  document.querySelector("#modalWrap [data-vx-fbx]").click(); out.removed = box(); closeModal();
  openModal('<div class="pj-vrow"><input data-act-change="pj-v-filter" value="priority >= 2"></div>');
  VX._h.mountViewBuilders(); const row = document.querySelector("#modalWrap .pj-vrow"); out["view button"] = row.innerHTML;
  row.querySelector("[data-vx-fbv]").click(); out["view builder"] = (row.nextElementSibling || {}).innerHTML || ""; closeModal();
  return out;
};

/* Recurring tasks and notification history (HT-51): repeating tasks with hostile titles (one in a project with a
   hostile name, one paused, one with each behind setting, one undated) and reminders with hostile titles and labels.
   The Recurring tasks page (with tasks, none) and the notification history dialog (unread and read reminders, one for a
   task that is gone, none). */
const SEED_SPV = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const p = createProject({ name: "Proj " + X });
  const R = o => Object.assign({ freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1 }, o);
  const a = createTask({ title: "Rep " + X, status: "next", due: today(), projectId: p.id, recurrence: R({ behind: "all" }) });
  createTask({ title: "Paused " + X, status: "next", due: addDays(today(), 3) + "T09:30", recurrence: R({ paused: true, behind: "wait" }) });
  createTask({ title: "", status: "next", recurrence: R({ freq: "month", behind: "latest" }) });
  createTask({ title: "One " + X, status: "next", due: addDays(today(), 1), recurrence: R({ freq: "day", behind: "one" }) });
  return { pid: a.id };
};
const SNAP_SPV = async ([tid]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, H = spvChecklist._h, keep = lpGet(H.NOTE_KEY, null);
  const wrap = () => document.getElementById("modalWrap").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const at = Date.UTC(2026, 0, 5, 9, 30);
  try {
    out.recurring = BODY["spv-recurring"]();
    const notes = [{ id: tid, title: "Note " + X, label: "Due " + X, at, read: false }, { id: "gone" + X, title: "Gone " + X, label: "", at: at + 60000, read: true }, { title: "Plain", label: "L", at }];
    lpSet(H.NOTE_KEY, notes); ACT["spv-notes"](); out.notes = wrap(); closeModal();
    lpSet(H.NOTE_KEY, notes.map(x => Object.assign({}, x, { read: true }))); ACT["spv-notes"](); out["notes read"] = wrap(); closeModal();
    lpSet(H.NOTE_KEY, notes.slice(1)); ACT["spv-notes"](); out["notes gone"] = wrap(); closeModal();
    lpSet(H.NOTE_KEY, []); ACT["spv-notes"](); out["notes none"] = wrap(); closeModal();
    const live = Object.values(S.tasks).filter(t => t.recurrence && !t.deletedAt), rec = live.map(t => [t, t.recurrence]);
    live.forEach(t => { t.recurrence = null; }); out["recurring none"] = BODY["spv-recurring"](); rec.forEach(([t, r]) => { t.recurrence = r; });
    const tk = S.tasks[tid], pj = tk.projectId; tk.projectId = null; out["recurring no project"] = BODY["spv-recurring"](); tk.projectId = pj;
    tk.recurrence = Object.assign({}, tk.recurrence, { paused: true }); out["recurring paused"] = BODY["spv-recurring"](); tk.recurrence.paused = false;
    const tl = tk.title; tk.title = "<b>T</b> " + X; out["recurring title"] = BODY["spv-recurring"](); tk.title = tl;
  } finally { lpSet(H.NOTE_KEY, keep); }
  return out;
};

/* Calendar subscriptions (HT-52): feeds with hostile names and addresses, and a stand-in for their cache (events, a
   hostile error, unreadable repeat rules). The Settings section with no feeds, with an address feed and its events, a
   failing feed, an imported file with unreadable rules, and unnamed feeds. */
const SNAP_VXS = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, st = S.settings, C = VX._ics.cache(), keep = { ics: st.vxIcs, cache: Object.assign({}, C) };
  const H = () => VX.icsSettingsHTML();
  try {
    st.vxIcs = []; out.none = H();
    st.vxIcs = [{ id: "s1", name: "Feed " + X, url: "https://cal.test" + X + "/a.ics" }, { id: "s2" + X, name: "Bad " + X, url: "webcal://w.test/" + X }, { id: "s3", name: "File " + X, url: "" }];
    Object.assign(C, { s1: { events: [{}, {}] }, ["s2" + X]: { error: "Broke " + X }, s3: { events: [{}], warn: 2 } });
    out.feeds = H();
    C.s1 = { events: [{}] }; C.s3 = { events: [], warn: 1 }; out["feeds one"] = H();
    delete C.s1; delete C["s2" + X]; delete C.s3; out["feeds no cache"] = H();
    st.vxIcs = [{ id: "s4", name: "", url: "http://x.test/" }, { id: "s5", url: "" }]; out.unnamed = H();
    st.vxIcs = [{ id: "s6", name: "Only " + X, url: "https://only.test/c" + X }]; C.s6 = { error: "", events: [], warn: 0 }; out.single = H();
    C.s6 = { error: "E2 " + X, warn: 3 }; out["single error and rules"] = H();
    st.vxIcs = [{ id: "s7", name: X, url: "" }]; C.s7 = { events: [{}, {}, {}] }; out["file only"] = H();
    st.vxIcs = [{ id: "s8", name: "Long", url: "https://long.test/" + "p/".repeat(40) + X }]; out["long address"] = H();
  } finally { st.vxIcs = keep.ics; Object.keys(C).forEach(k => delete C[k]); Object.assign(C, keep.cache); }
  return out;
};

/* Two-way calendar sync (HT-53): its Settings section with sync off and on, each provider, a hostile calendar ID and
   message, projects with hostile names (synced or not), the inbox, import and automatic switches, and a run in progress. */
const SEED_CAL = () => { const X = `<img src=x onerror="alert(1)">'&amp;"`; createProject({ name: "Cal " + X }); createProject({ name: "Other " + X }); return {}; };
const SNAP_CAL = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, st = S.settings, W = GXUI, keep = { cal: st.gxCal, msg: W.msg.cal, busy: W.busy.cal };
  const ps = ["Cal " + X, "Other " + X].map(n => Object.values(S.projects).find(q => q.name === n)); ps[0].gxCalSync = true; ps[1].gxCalSync = false; ps.forEach(saveProject);
  const H = () => W._h.calHTML();
  try {
    st.gxCal = {}; out.off = H();
    st.gxCal = { on: true, provider: "gcal", calendarId: "cal" + X, inbox: true, importNew: true, auto: true, lastRun: Date.now() - 36e5 }; out.gcal = H();
    st.gxCal = { on: true, provider: "google", calendarId: "", lastRun: 0 }; W.msg.cal = { msg: "Broke " + X, kind: "err" }; out.google = H();
    st.gxCal = { on: true, provider: "outlook", calendarId: X }; W.msg.cal = { msg: "Done " + X, kind: "ok" }; out.outlook = H();
    W.busy.cal = true; out.busy = H();
    st.gxCal = { on: false, provider: "outlook" }; W.busy.cal = false; W.msg.cal = null; out["outlook off"] = H();
    ps[1].gxCalSync = true; saveProject(ps[1]); st.gxCal = { on: true, provider: "other" + X, inbox: false }; out["unknown provider"] = H();
    st.gxCal = { on: true, provider: "gcal", auto: true, importNew: false, lastRun: Date.now() }; out["gcal ran now"] = H();
    W.busy.cal = true; st.gxCal = { on: false }; out["busy off"] = H();
  } finally { st.gxCal = keep.cal; W.msg.cal = keep.msg; W.busy.cal = keep.busy; ps.forEach(q => { q.gxCalSync = false; saveProject(q); }); }
  return out;
};

/* Mind Sweep and Paste a list (HT-54): the sweep's pages with hostile lines typed in, Back / Next / Add to inbox, the done
   page with and without captured items, and Paste a list with a preview of a hostile file's lines. */
const SNAP_SWEEP = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, D = Flows.DO;
  const box = () => { const m = document.querySelector("#modalWrap [data-flm]"); return m ? m.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#") : ""; }; // the dialog title's id is a counter
  const type = v => document.querySelectorAll("#modalWrap [data-sw]").forEach((el, i) => { el.value = i % 2 ? "" : v + " " + i; });
  try {
    D["sweep-open"](); out["sweep first"] = box();
    type("Call " + X); D["sweep-nav"]({ dataset: { v: 0 } }); out["sweep typed"] = box();
    D["sweep-nav"]({ dataset: { v: 1 } }); out["sweep second"] = box();
    type("Fix " + X + " #Home"); D["sweep-nav"]({ dataset: { v: 9 } }); out["sweep last"] = box();
    D["sweep-nav"]({ dataset: { v: -1 } }); out["sweep back"] = box();
    D["sweep-finish"](); out["sweep done"] = box(); closeModal();
    D["sweep-open"](); D["sweep-finish"](); out["sweep done empty"] = box(); closeModal();
    ACT.braindump(); out.dump = box();
    const file = (name, text) => ({ files: [{ name, text: async () => text }], value: "" });
    await D["bd-file"](file("List " + X + ".txt", "- [ ] Buy " + X + " tomorrow #Home\n* Call " + X + " @phone !1\n\nPlain " + X));
    out["dump preview"] = box();
    await D["bd-file"](file("one.txt", "Only " + X)); out["dump preview one"] = box();
  } finally { closeModal(); }
  return out;
};

/* Google Tasks sync (HT-55): its Settings section with sync off and no lists, then lists with hostile titles and ids
   mapped to the Inbox, a new project, a project with a hostile name or a gone one, import only, a run in progress, failed
   items and a message. */
const SEED_GT = () => { createProject({ name: "GT " + `<img src=x onerror="alert(1)">'&amp;"` }); return {}; };
const SNAP_GT = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, st = S.settings, W = GXUI, keep = { gt: st.gxTasks, msg: W.msg.gt, busy: W.busy.gt };
  const pid = Object.values(S.projects).find(q => q.name === "GT " + X).id, H = () => W._h.gtHTML();
  const known = [{ id: "l1", title: "Work " + X }, { id: "l2" + X, title: "" }, { id: "l3", title: "Home" }, { id: "l4", title: X }];
  try {
    st.gxTasks = {}; out.off = H();
    st.gxTasks = { on: true, known: [], lastRun: Date.now() - 6e4 }; out["on no lists"] = H();
    st.gxTasks = { on: true, auto: true, known, lists: { l1: { on: true, target: "" }, ["l2" + X]: { on: false }, l3: { on: true, target: pid }, l4: { target: "gone" } }, lastRun: Date.now() - 36e5 }; out.lists = H();
    st.gxTasks = { on: true, direction: "import", known, lists: { l1: { target: "new" } }, lastResult: { errors: [1, 2] } }; W.msg.gt = { msg: "Broke " + X, kind: "err" }; out["import errors"] = H();
    W.busy.gt = true; out.busy = H();
    st.gxTasks = { on: false, known: known.slice(0, 1), lastResult: { errors: [] } }; W.busy.gt = false; W.msg.gt = { msg: "Done " + X, kind: "ok" }; out["off with list"] = H();
    W.busy.gt = true; W.msg.gt = null; out["busy off"] = H();
    st.gxTasks = { on: true, known: [{ id: "l5" }], lists: { l5: { on: true, target: pid } }, lastResult: { errors: [1] } }; W.busy.gt = false; out["untitled list"] = H();
    st.gxTasks = { on: true, direction: "two", auto: false, known: known.slice(1) }; out["two-way"] = H();
  } finally { st.gxTasks = keep.gt; W.msg.gt = keep.msg; W.busy.gt = keep.busy; }
  return out;
};

/* Docs views (HT-56): pages with hostile titles and authors, a journal page of the test's day with pages made and
   edited that day (more than the 20 it lists), the peek dialog's header, the linked-doc view switch over an inline link,
   a card and an embed, the page info list, and the journal activity. */
const SEED_DXV = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, day = Date.parse("2026-11-16T09:00:00");
  const j = AFP.create({ title: "Journal " + X }); AFP.update(j.id, { daily: "2026-11-16", createdBy: "Ann " + X });
  const a = AFP.create({ title: "Made " + X, body: "one two three" }), b = AFP.create({ title: "Edited " + X });
  AFP.update(b.id, { createdAt: day - 3 * 864e5 });
  for (let i = 0; i < 21; i++) AFP.create({ title: "Many " + i + " " + X });
  return { pid: [j.id, a.id, b.id] };
};
const SNAP_DXV = async ([[jid, aid, bid]]) => {
  const out = {}, vb = document.getElementById("viewBody"), host = document.createElement("div");
  const head = id => `<article class="afp-doc" data-afp-page="${id}"><div data-om-head="pages:${id}"><span class="sp"></span></div></article>`;
  try {
    DocsViews.peek(aid); out.peek = document.querySelector("#modalWrap .dxr-peek-h").outerHTML + document.querySelector("#modalWrap .dxr-peek").dataset.pid; closeModal();
    DocsViews.peek(bid); out["peek edited"] = document.querySelector("#modalWrap .dxr-peek-h").outerHTML; closeModal();
    host.innerHTML = head(jid) + head(aid) + `<div class="dxr-journal" data-dxr-j="${jid}"></div><div class="dxr-journal" data-dxr-j="${aid}"></div>`
      + `<div class="afp-seg"><span class="afp-mention" data-route="page-${aid}" data-md="1">m</span><span class="afp-mention w11n-embed" data-route="page-${bid}" data-afp-tok="1">e</span></div><div class="afp-doc"><div class="afp-card" id="htc">c</div></div>`;
    vb.appendChild(host);
    const toggle = () => document.dispatchEvent(new Event("toggle"));
    // Last edited by, the lists of linking and embedded pages and the Embeds row came after the conversion (WKT-08): left out of both sides
    const infoNow = () => [...host.querySelectorAll(".dxr-info[data-dxr-info] dl")].map(d => d.innerHTML.replace(/<div><dt>(Last edited by|Embeds)<\/dt><dd>.*?<\/dd><\/div>/g, "").replace(/<div class="dxr-info-l">.*?<\/div>/g, "")).join("|");
    const probe = document.createElement("details"); probe.className = "dxr-info"; host.appendChild(probe);
    probe.dispatchEvent(new Event("toggle", { bubbles: false })); host.querySelectorAll(".dxr-info[data-dxr-info]").forEach(d => { d.open = true; });
    probe.dispatchEvent(new Event("toggle", { bubbles: false })); toggle();
    out.info = infoNow();
    out.journal = host.querySelectorAll(".dxr-journal")[0].innerHTML; out["journal other"] = host.querySelectorAll(".dxr-journal")[1].innerHTML;
    host.querySelectorAll(".afp-mention, .afp-card").forEach((c, i) => { c.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); const b = document.getElementById("dxr-lvs"); out["switch " + i] = b ? b.innerHTML : ""; });
    AFP.update(aid, { createdBy: "Bob " + `<b>&amp;"` }); probe.dispatchEvent(new Event("toggle", { bubbles: false }));
    out["info author"] = infoNow();
  } finally { host.remove(); closeModal(); }
  return out;
};

/* The plug-ins section (HT-57): plug-ins off and none; plug-ins with hostile names and ids, one running (a stand-in with
   hostile command labels) with its panel shown or hidden, one stopped and one waiting for the remove confirm; plug-ins
   switched off with a list. */
const SNAP_PRUN = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, K = "trellis-plugins-v1", u = OrgWs._h.ui(), keep = { list: localStorage.getItem(K), confirm: u.confirm };
  const sec = () => OrgPlugins.sections["ox-plugins"](), set = v => localStorage.setItem(K, JSON.stringify(v));
  const list = [{ id: "p1", name: "Plug " + X, code: "", on: true }, { id: "p2" + X, name: "Two " + X, code: "", on: false }, { id: "p3", name: "", code: "", on: true }];
  try {
    set({ enabled: false, list: [] }); out.none = sec();
    set({ enabled: true, list: [] }); out["on none"] = sec();
    set({ enabled: true, list }); out.stopped = sec();
    OrgPlugins.running.p1 = { commands: [{ id: "c1" + X, label: "Do " + X }, { id: "c2", label: "" }], frame: null };
    out.running = sec();
    ACT["ox-plg-panel"]({ dataset: { id: "p1" } }); out["panel shown"] = sec();
    ACT["ox-plg-panel"]({ dataset: { id: "p1" } }); out["panel hidden"] = sec();
    u.confirm = "plg:p2" + X; out.confirm = sec(); u.confirm = "plg:p1"; out["confirm running"] = sec();
    OrgPlugins.running.p3 = { commands: [], frame: null }; u.confirm = null; out["no commands"] = sec();
    set({ enabled: false, list }); out["off with list"] = sec();
  } finally {
    delete OrgPlugins.running.p1; delete OrgPlugins.running.p3; u.confirm = keep.confirm;
    const h = document.getElementById("oxPluginHost"); if (h) h.hidden = true;
    if (keep.list == null) localStorage.removeItem(K); else localStorage.setItem(K, keep.list);
  }
  return out;
};

/* The Voice capture section (HT-58): the AI provider's settings and status are stand-ins: offline transcription, no
   provider, a provider that is not a web one, Anthropic, an OpenAI-compatible endpoint with a hostile speech model and a
   language, Gemini with a hostile model as the placeholder, with recordings kept or not. */
const SNAP_VOICE = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, A = AFA, keep = { cfg: A.cfg, status: A.status, loc: W13C.localStt };
  let cfg = {}, st = {}, loc = false;
  for (let i = 0; i < 600 && !W13C.sttHTML(); i++) await new Promise(requestAnimationFrame); // the offline engine's part loads on first use
  A.cfg = () => cfg; A.status = () => st; W13C.localStt = () => loc;
  const H = () => AiSwitch.slot("voice:settings")(), keepRec = on => ACT["w10a-v"]({ dataset: { k: "keep" }, checked: on });
  try {
    loc = true; keepRec(true); out.offline = H();
    loc = false; out["no provider"] = H();
    st = { ok: true, kind: "claude" }; out["not web"] = H();
    st = { ok: true, kind: "web" }; cfg = { provider: "anthropic" }; out.anthropic = H();
    cfg = { provider: "openai", sttModel: "whisper " + X, sttLang: "de" }; out.openai = H();
    cfg = { provider: "gemini", model: "gem " + X }; out.gemini = H();
    keepRec(false); cfg = { provider: "gemini", sttModel: X, sttLang: "fr" }; out["gemini own model"] = H();
    cfg = { provider: "openai" }; out["openai plain"] = H();
    loc = true; out["offline not kept"] = H();
    st = { ok: false }; loc = false; cfg = { provider: "openai", sttModel: X }; out["status failed"] = H();
  } finally { Object.assign(A, { cfg: keep.cfg, status: keep.status }); W13C.localStt = keep.loc; keepRec(false); }
  return out;
};

/* E-mail reminders (HT-59): the section before the server's settings are loaded (idle and asking), then settings with a
   hostile address and digest time, reminders and digest on or off, an address not confirmed yet (link sent or not), no
   address, a call in progress and a message. */
const SNAP_MAIL = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = W5D, keep = { mail: W.mail, busy: W.busy.mail };
  const H = () => W.mailHTML(), set = email => { W.mail = { email }; };
  try {
    W.mail = null; W.busy.mail = false; out.unloaded = H();
    W.busy.mail = true; out.loading = H(); W.busy.mail = false;
    set({ to: "a" + X + "@ex.test", digestTime: "07:30" + X, reminders: true, digest: true, verified: true }); out.confirmed = H();
    set({ to: "b" + X + "@ex.test", verified: false }); out.unconfirmed = H();
    set({ to: "c" + X + "@ex.test", verified: false, verifyPending: true, digest: true }); out.pending = H();
    W.busy.mail = true; out["pending busy"] = H(); W.busy.mail = false;
    set({}); out["no address"] = H();
    set({ to: "d@ex.test", reminders: false, digest: false }); W._h.say("mail", "Sent " + X, "ok"); out.message = H();
    W._h.say("mail", "Broke " + X, "err"); W.busy.mail = true; out["error busy"] = H();
  } finally { W.mail = keep.mail; W.busy.mail = keep.busy; W._h.say("mail", "", ""); }
  return out;
};

/* Slack (HT-60): the section before the server's hook settings are loaded (idle and loading, with a message), then no
   webhook, a webhook with reminders on or off, capture on or off, a hostile request URL shown once and a message. */
const SNAP_SLACK = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, W = W10IUI, keep = { hooks: W.hooks, url: W.slackCapUrl, busy: W.busy.hooks };
  const H = () => W.slackHTML(), say = (m, k) => W._h.say("slk", m, k);
  try {
    W.hooks = null; W.slackCapUrl = null; W.busy.hooks = false; out.unloaded = H();
    W.busy.hooks = true; say("Broke " + X, "err"); out.loading = H(); W.busy.hooks = false; say("", "");
    W.hooks = {}; out["no slack"] = H();
    W.hooks = { slack: { configured: false } }; out["no webhook"] = H();
    W.hooks = { slack: { configured: true, reminders: true } }; out.reminders = H();
    W.hooks = { slack: { configured: true, reminders: false, capture: true } }; out.capture = H();
    W.slackCapUrl = "https://sync.test/v1/slack/" + X; out["capture url"] = H();
    W.hooks = { slack: { configured: false, capture: true } }; say("Saved " + X, "ok"); out["capture no webhook"] = H();
    W.slackCapUrl = null; W.hooks = { slack: { configured: true } }; out["webhook only"] = H();
  } finally { W.hooks = keep.hooks; W.slackCapUrl = keep.url; W.busy.hooks = keep.busy; say("", ""); }
  return out;
};

/* Tracker sources (HT-61): the Account e-mail field added to the Add a source form, and the "Title, project and labels"
   fields of issue source rows (a stand-in list of sources) with hostile ids, templates, label maps and project names.
   AFTER runs newest first, so the fixture's handlers draw the before markup (each skips a row already drawn). */
const SNAP_TRK = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, G = GXUI, keep = G.srcList, host = document.createElement("div");
  const types = Object.keys(GX.SOURCES).filter(k => { const d = GX.SOURCES[k]; return !d.update && !d.graph; });
  const list = [
    { id: "s1", type: types[0], titleTpl: "{title} " + X, projectTpl: "{repo}" + X, labelMap: [{ label: "bug" + X, to: "tag:defect" }, { label: "p1", to: "priority:H" }], projectName: "Proj " + X },
    { id: "s2" + X, type: types[1 % types.length] }, { id: "s3", type: types[2 % types.length], projectName: "" },
    { id: "s4", type: types[0], titleTpl: X }, { id: "s5", type: types[0], projectTpl: "{nope} " + X },
    { id: "s6", type: types[0], labelMap: [{ label: X, to: "prop:Area=" + X }] }, { id: "s7", type: types[0], projectName: X },
    { id: "s8", type: types[types.length - 1] }];
  host.innerHTML = `<form data-form="gx-src-add"><div class="fl-grid"></div></form>` + list.map(x => `<div class="gx-src" data-gx-src="${x.id.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"></div>`).join("");
  document.body.appendChild(host); G.srcList = () => list;
  try {
    [...AFTER].reverse().forEach(f => { try { f(); } catch (e) { /* another page part */ } });
    out.user = host.querySelector(".fl-grid").innerHTML;
    host.querySelectorAll(".gx-src").forEach((r, i) => { out["row " + i] = r.innerHTML; });
  } finally { G.srcList = keep; host.remove(); }
  return out;
};

/* The Obsidian vault section (HT-62): a browser that can't open folders; no vault; a vault with a hostile folder name
   waiting for permission, then watched (notes, last check, the last change), with each grouping, a hostile required tag
   and write-back off. The folder handle and the folder picker are stand-ins. */
const SNAP_OBS = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, K = "w5b-obs-v1", keep = { pick: window.showDirectoryPicker, cfg: localStorage.getItem(K) };
  const O = () => W5BUI.obs, H = () => W5BUI.obsSettingsHTML(), cfg = v => localStorage.setItem(K, JSON.stringify(v));
  const o0 = Object.assign({}, O());
  try {
    window.showDirectoryPicker = undefined; out["no folders"] = H();
    window.showDirectoryPicker = () => null; localStorage.removeItem(K); out.none = H();
    Object.assign(O(), { handle: { name: "Vault " + X }, perm: "prompt" }); out.permission = H();
    Object.assign(O(), { perm: "granted", files: 12, last: 0 }); out.watching = H();
    Object.assign(O(), { last: Date.parse("2026-11-16T09:15:30"), lastRes: { created: 1, updated: X, removed: 0 } }); out["last change"] = H();
    cfg({ group: "folder", requiredTag: "#t" + X, writeBack: false }); out.folder = H();
    cfg({ group: "inbox" }); out.inbox = H();
    cfg({ group: "other" + X }); O().perm = "denied"; out["denied unknown group"] = H();
    O().handle = null; O().lastRes = null; cfg({ writeBack: true, requiredTag: X }); out["no vault with options"] = H();
  } finally { window.showDirectoryPicker = keep.pick; Object.assign(O(), o0); if (keep.cfg == null) localStorage.removeItem(K); else localStorage.setItem(K, keep.cfg); }
  return out;
};

/* Wiki links (HT-63): pages with hostile titles, headings and blocks; the [[ picker in a stand-in page editor for no
   query, a query that matches, one that matches nothing (Create), a page's headings and blocks, an unknown page and
   headings that don't match; the Aliases row of notes with hostile ids and aliases. */
const SEED_WL = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const a = AFP.create({ title: "Alpha " + X }); AFP.create({ title: "Alpha two " + X, parentId: a.id, body: "# Head " + X + "\n\nSome text " + X + " ^blk1\n\n## Sub " + X + "\n\nMore words" });
  AFP.create({ title: "Beta" }); return {};
};
const SNAP_WL = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, host = document.createElement("div");
  host.className = "afp-body"; host.innerHTML = `<div class="afp-seg"><div contenteditable="true"><p>x</p></div></div>`; document.body.appendChild(host);
  const ed = host.querySelector("[contenteditable]"), para = ed.querySelector("p");
  const until = async f => { for (let i = 0; i < 600 && !f(); i++) await new Promise(requestAnimationFrame); return f(); };
  const at = q => { para.textContent = "see [[" + q; ed.focus(); const r = document.createRange(); r.setStart(para.firstChild, para.firstChild.length); r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); };
  const picker = async q => {
    W11N.closePicker(); at(""); W11N.onBracket({ target: ed });
    if (q) { at(q); document.dispatchEvent(new Event("selectionchange")); await until(() => W11N.picker && W11N.picker.q === q); }
    const el = document.getElementById("w11n-lp"); return el ? el.innerHTML : "";
  };
  try {
    out["picker empty"] = await picker("");
    out["picker alpha"] = await picker("Alpha");
    out["picker none"] = await picker("Zzqx");
    out["picker headings"] = await picker("Alpha two#");
    out["picker blocks"] = await picker("Alpha two#^");
    out["picker unknown page"] = await picker("Nobody here#");
    out["picker no heading"] = await picker("Alpha two#qqqzz");
    out.aliases = W11N.aliasHTML({ id: "p1" + X, zk: { aliases: [X, "two", "Al " + X] } });
    out["aliases none"] = W11N.aliasHTML({ id: "p2", zk: {} });
  } finally { W11N.closePicker(); host.remove(); }
  return out;
};

/* The Activity page (HT-64): a project with a hostile name, colour and comment, tasks with hostile titles and history
   (added, changed fields with hostile values, completed, reopened, by someone else, deleted) over two days; every Show
   filter, the project filter, Show older activity and an empty feed. */
const SEED_ACT = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, at = Date.parse("2026-11-16T09:00:00"), day = 864e5;
  const p = createProject({ name: "Act " + X }); p.color = "red;background:url(x)"; p.comments = [{ id: "c1", at: at - 3600e3, text: "Note " + X, by: "Bo " + X }]; saveProject(p);
  const a = createTask({ title: "Task " + X, projectId: p.id }), b = createTask({ title: "" }), c = createTask({ title: "Gone " + X, projectId: p.id });
  a.activity = [{ at: at - day, field: "created" }, { at: at - 7200e3, field: "title", from: "Old " + X, to: "Task " + X, by: "Ann " + X }, { at: at - 3000e3, field: "status", from: "next", to: "done" }, { at: at - 2000e3, field: "status", from: "done", to: "next" }, { at: at - 1000e3, field: "priority", from: 1, to: 3 }];
  b.activity = [{ at: at - day - 5000, field: "created", by: "you" }, { at: at - 500e3, field: "due", from: "", to: "2026-11-20" }];
  c.activity = [{ at: at - 100e3, field: "deleted" }]; c.deletedAt = at - 100e3;
  [a, b, c].forEach(t => { S.tasks[t.id] = t; });
  return { pid: p.id };
};
const SNAP_ACT = ([pid]) => {
  const out = {}, u = OrgWs._h.ui(), pr = S.projects[pid], keep = { act: u.act, color: pr.color }, H = () => BODY["ox-activity"]();
  pr.color = `red;" data-x="<b>&amp;`; // here, not in the seed: saving keeps only colours
  try {
    ["all", "added", "completed", "changed", "deleted", "comments"].forEach(kind => { u.act = { kind, project: "", limit: 100 }; out[kind] = H(); });
    u.act = { kind: "all", project: pid, limit: 100 }; out.project = H();
    u.act = { kind: "all", project: "", limit: 2 }; out.older = H();
    u.act = { kind: "comments", project: "none", limit: 100 }; out.empty = H();
  } finally { u.act = keep.act; pr.color = keep.color; }
  return out;
};

/* History, Trash and Progress (HT-66): done tasks over two days, archived tasks (one cancelled, one skipped), archived
   projects (cancelled, completed), tasks and a project in the Trash with tasks inside it, a picked row, a week of the
   completion log; hostile titles, names and colours throughout. Each History tab grouped and not, each Trash tab, both
   pages empty, and the Progress page. */
const SEED_VP = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, at = Date.now(), day = 864e5;
  const mk = (title, f) => { const t = createTask({ title }); Object.assign(t, f); S.tasks[t.id] = t; return t; };
  mk("Done " + X, { status: "done", completedAt: at - 3600e3 }); mk("Older " + X, { status: "done", completedAt: at - 3 * day });
  mk("Arch " + X, { status: "archived", archivedAt: at - day, cancelled: true }); mk("Skip " + X, { status: "archived", archivedAt: at - 2 * day, skipped: true }); mk(X, { status: "archived", archivedAt: at - 3 * day });
  const p1 = createProject({ name: "Old " + X }); Object.assign(p1, { status: "archived", cancelled: true }); saveProject(p1);
  const p2 = createProject({ name: "Shipped " + X }); Object.assign(p2, { status: "archived", completedAt: at - day }); saveProject(p2);
  const p3 = createProject({ name: "Binned " + X }); Object.assign(p3, { deletedAt: at - 2 * day, trashedWith: p3.id }); saveProject(p3);
  mk("Inside " + X, { projectId: p3.id, deletedAt: at - 2 * day, trashedWith: p3.id });
  const g = mk("Gone " + X, { deletedAt: at - day }); mk("Gone too", { deletedAt: at - 5 * day });
  const log = {}; for (let i = 0; i < 7; i++) log[addDays(today(), -i)] = [6, 5, 0, 7, 2, 5, 9][i];
  S.settings.log = log; S.settings.dailyGoal = 5; S.settings.autoArchiveDays = 14;
  return { pid: [g.id, p1.id, p3.id] };
};
const SNAP_VP = ([[picked, p1, p3]]) => {
  const out = {}, keep = { h: S.ui.histTab, t: S.ui.trashTab, g: lpGet("group:history"), log: S.settings.log }, c1 = S.projects[p1].color, c3 = S.projects[p3].color;
  S.projects[p1].color = `red;" data-x="<b>&amp;`; S.projects[p3].color = `blue;" data-y="<i>`; // here, not in the seed: saving keeps only colours
  try {
    ["done", "archived", "projects"].forEach(tab => { S.ui.histTab = tab; out["history " + tab] = BODY.history(); });
    lpSet("group:history", "none"); S.ui.histTab = "done"; out["history ungrouped"] = BODY.history(); lpSet("group:history", keep.g);
    ["tasks", "projects"].forEach(tab => { S.ui.trashTab = tab; out["trash " + tab] = LZ_BODY.trash(); S.sel.add(tab === "tasks" ? picked : p3); out["trash picked " + tab] = LZ_BODY.trash(); S.sel.clear(); });
    out.progress = LZ_BODY.progress();
    const tasks = S.tasks, projects = S.projects; S.tasks = {}; S.projects = {}; S.settings.log = {};
    try {
      ["done", "archived", "projects"].forEach(tab => { S.ui.histTab = tab; out["empty history " + tab] = BODY.history(); });
      ["tasks", "projects"].forEach(tab => { S.ui.trashTab = tab; out["empty trash " + tab] = LZ_BODY.trash(); });
      out["empty progress"] = LZ_BODY.progress();
    } finally { S.tasks = tasks; S.projects = projects; }
  } finally { S.ui.histTab = keep.h; S.ui.trashTab = keep.t; S.settings.log = keep.log; S.projects[p1].color = c1; S.projects[p3].color = c3; S.sel.clear(); }
  return out;
};

/* User shortcuts (HT-67): slots with hostile names running a key action, a script, a command and an unknown target, two
   slots on the same key (the clash warning), a key being recorded, scripts with hostile names and changes, and nothing
   bound. The settings are set here, not saved: saving would tidy them. */
const SNAP_USC = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, keep = { c: S.settings.userShortcuts, km: S.settings.keyMap }, u = globalThis.UX, rec = u && u.rec;
  try {
    S.settings.keyMap = Object.assign({}, keep.km, { "usc.1": "Alt+7", "usc.2": "Alt+7" });
    S.settings.userShortcuts = { slots: [{ n: 2, name: "Two " + X, target: "script:us1" }, { n: 1, name: "", target: "key:complete" }, { n: 3, name: X, target: "cmd:" + X }, { n: 4, name: "", target: "plg:nobody|" + X }],
      scripts: [{ id: "us1", name: "Call " + X, modify: "@phone " + X, run: "key:complete" }, { id: "us2", name: "", modify: "", run: "script:us1" }] };
    out.full = TW4U.html();
    if (u) { u.rec = "usc.3"; out.recording = TW4U.html(); u.rec = rec; }
    const full = S.settings.userShortcuts;
    full.slots.forEach((sl, i) => { S.settings.userShortcuts = { slots: [sl], scripts: full.scripts }; out["slot " + i] = TW4U.html(); });
    full.scripts.forEach((sc, i) => { S.settings.userShortcuts = { slots: [], scripts: [sc] }; out["script " + i] = TW4U.html(); });
    S.settings.userShortcuts = { slots: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ({ n, name: "S" + n + X, target: "" })), scripts: [] }; out.nine = TW4U.html();
    S.settings.userShortcuts = { slots: [], scripts: [] }; out.none = TW4U.html();
  } finally { S.settings.userShortcuts = keep.c; S.settings.keyMap = keep.km; if (u) u.rec = rec; }
  return out;
};

/* Reports (HT-68): completed tasks this week with hostile titles and notes in a project with a hostile name, time
   tracked, an open task due this week, and a month of Impact and energy ratings with gaps. The charts for 30 and 7 days
   and with no ratings; the Summary page for each period and grouping, with each option on and off and custom dates with
   markup; the worklog's Share summary button and a row's export button, and Finish day's celebration switch, each drawn
   into a stand-in. */
const SEED_RPT = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, now = Date.now();
  S.settings.featReports = true;
  const p = createProject({ name: "Rep " + X });
  const mk = (title, f) => { const t = createTask({ title, projectId: p.id }); Object.assign(t, f); S.tasks[t.id] = t; return t; };
  mk("Won " + X, { status: "done", completedAt: now - 3600e3, timeSpent: 95, notes: "Note " + X });
  mk(X, { status: "done", completedAt: now - 7200e3 }); mk("Loose " + X, { status: "done", completedAt: now - 1800e3, projectId: null });
  mk("Open " + X, { status: "next", due: today() });
  const met = {}; for (let i = 0; i < 30; i += 2) met[addDays(today(), -i)] = { impact: 1 + (i % 4), energy: 1 + (i % 3) };
  S.settings.metrics = met;
  return {};
};
const SNAP_RPT = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, keep = { sum: S.ui.vxSum, met: S.settings.metrics };
  try {
    out.metrics30 = VX.metricsHTML(30); out.metrics7 = VX.metricsHTML(7); out.metrics1 = VX.metricsHTML(1);
    S.settings.metrics = {}; out["metrics none"] = VX.metricsHTML(14); S.settings.metrics = keep.met;
    ["today", "yesterday", "week", "lastweek", "month", "lastmonth"].forEach(period => { S.ui.vxSum = { period }; out["summary " + period] = BODY["vx-summary"](); });
    S.ui.vxSum = { period: "week", group: "date", notes: true, open: true, counts: false, time: false }; out["summary options"] = BODY["vx-summary"]();
    S.ui.vxSum = { period: "custom", from: "2026-01-01\"><b>" + X, to: today() }; out["summary custom"] = BODY["vx-summary"]();
    const made = [], el = (sel, parent) => { let e = document.querySelector(sel); if (!e) { e = document.createElement("div"); e.id = sel.slice(1); (parent || document.body).appendChild(e); made.push(e); } return e; };
    const head = el("#viewHead"), body = el("#viewBody");
    try {
      let a = head.querySelector(".vh-actions"); if (!a) { a = document.createElement("div"); a.className = "vh-actions"; head.appendChild(a); made.push(a); }
      a.querySelectorAll('[data-act="vx-share-summary"]').forEach(b => b.remove());
      VX.wlLayer({}, () => ""); const key = new Date().toISOString().slice(0, 7);
      const sm = document.createElement("summary"); sm.dataset.act = "sp-wl-tog"; sm.dataset.v = key; body.appendChild(sm); made.push(sm);
      VX.wlAfter({ kind: "worklog" });
      const b = a.querySelector('[data-act="vx-share-summary"]'); out.share = b ? b.outerHTML : ""; if (b) b.remove();
      out.export = sm.innerHTML;
      body.querySelectorAll(".vx-celebrate").forEach(c => c.remove());
      const rb = document.createElement("div"); rb.className = "row-btns"; body.appendChild(rb); made.push(rb);
      VX.fdAfter({ kind: "finish-day" }); const c = rb.nextElementSibling; out.celebrate = c ? c.outerHTML : ""; if (c && c.classList.contains("vx-celebrate")) c.remove();
    } finally { made.reverse().forEach(e => e.remove()); }
  } finally { S.ui.vxSum = keep.sum; S.settings.metrics = keep.met; }
  return out;
};

/* Forecast and the Projects outline (HT-69): an area and projects with hostile names, a sub-project, a project on hold,
   sequential, due, deferred and repeating, sections with hostile titles, and tasks past due, due today, planned, starting
   and repeating later in the week, and single actions. The Forecast for today, past due, a later day and an empty day;
   the outline open, with a project closed, and with no projects. */
const SEED_PN = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, T = today();
  S.settings.areas = (S.settings.areas || []).concat([{ id: "arPN", name: "Area " + X }]);
  const a = createProject({ name: "Plan " + X }); Object.assign(a, { areaId: "arPN", due: addDays(T, 3), sections: [{ id: "sc1", title: "Sec " + X }, { id: "sc2", name: "" }] }); saveProject(a);
  const b = createProject({ name: "Sub " + X }); Object.assign(b, { parentId: a.id, status: "waiting", start: addDays(T, 2), recurrence: { freq: "weekly", interval: 1 } }); saveProject(b);
  const c = createProject({ name: "Loose " + X }); c.flow = "sequential"; saveProject(c);
  const mk = (title, f) => { const t = createTask({ title }); Object.assign(t, { status: "next" }, f); S.tasks[t.id] = t; return t; };
  mk("Late " + X, { projectId: a.id, due: addDays(T, -2), sectionId: "sc1" }); mk("Today " + X, { projectId: a.id, due: T, sectionId: "sc2" });
  mk("Plan " + X, { projectId: c.id, planned: addDays(T, 1) }); mk("Start " + X, { projectId: b.id, start: addDays(T, 1) });
  mk("Rep " + X, { due: T, recurrence: { freq: "daily", interval: 1 } }); mk("Single " + X, { status: "next" });
  return { pid: [a.id, c.id] };
};
const SNAP_PN = ([[pa]]) => {
  const out = {}, T = today(), keep = { d: S.ui.fcDay, e: Object.assign({}, S.ui.expanded) }, pr = S.projects[pa], col = pr.color;
  pr.color = `red;" data-x="<b>&amp;`; // here, not in the seed: saving keeps only colours
  try {
    [["today", T], ["past", "past"], ["tomorrow", addDays(T, 1)], ["later", addDays(T, 2)], ["empty", addDays(T, 6)]].forEach(([n, d]) => { S.ui.fcDay = d; out["forecast " + n] = LZ_BODY.forecast(); });
    out.outline = BODY.outline(); S.ui.expanded["olp-" + pa] = false; out["outline closed"] = BODY.outline(); S.ui.expanded = Object.assign({}, keep.e);
    const projects = S.projects, tasks = S.tasks; S.projects = {};
    try { out["outline singles"] = BODY.outline(); S.tasks = {}; out["outline none"] = BODY.outline(); S.ui.fcDay = T; out["forecast none"] = LZ_BODY.forecast(); } finally { S.projects = projects; S.tasks = tasks; }
  } finally { S.ui.fcDay = keep.d; S.ui.expanded = keep.e; pr.color = col; }
  return out;
};

/* Gantt and Timeline (HT-70): a project with a hostile name, a start and a due date; tasks with hostile titles and
   colours: dated, open-ended, done with a percent, a parent with dated subtasks, one linked to another by "precedes", one
   far outside the range and one undated; a second project and a dated task with no project. The project's Gantt view
   (subtask group open and closed, with and without undated tasks, read-only, a range with nothing in it) and the Timeline
   at each zoom and with nothing dated. */
const SEED_PGT = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, T = today();
  const p = createProject({ name: "Gantt " + X }); Object.assign(p, { start: addDays(T, -3), due: addDays(T, 20) }); saveProject(p);
  const q = createProject({ name: "Other " + X }); Object.assign(q, { start: addDays(T, 2) }); saveProject(q);
  const mk = (title, f) => { const t = createTask({ title, projectId: p.id }); Object.assign(t, { status: "next" }, f); S.tasks[t.id] = t; return t; };
  const a = mk("Bar " + X, { start: addDays(T, -1), due: addDays(T, 4) });
  const b = mk("Open " + X, { start: addDays(T, 6) });
  mk("Done " + X, { start: addDays(T, 1), due: addDays(T, 2), status: "done", completedAt: Date.now(), percent: 40 });
  const par = mk("Parent " + X, {}), k1 = mk("Kid " + X, { start: addDays(T, 3), due: addDays(T, 5) }), k2 = mk("Kid two", { due: addDays(T, 9) });
  par.relations = [{ kind: "subtask", taskId: k1.id }, { kind: "subtask", taskId: k2.id }];
  a.relations = [{ kind: "precedes", taskId: b.id }];
  mk("Far " + X, { due: addDays(T, 200) }); mk("Undated " + X, {}); mk("", { due: addDays(T, 7) });
  const o = createTask({ title: "Other task " + X, projectId: q.id }); Object.assign(o, { status: "next", due: addDays(T, 5) }); S.tasks[o.id] = o;
  const l = createTask({ title: "Loose " + X }); Object.assign(l, { status: "next", due: addDays(T, 1) }); S.tasks[l.id] = l;
  return { pid: [p.id, par.id] };
};
const SNAP_PGT = ([[pid, par]]) => {
  const out = {}, G = ProjectUI._gantt, p = S.projects[pid], keep = { col: p.color, tl: S.ui.tl, ex: Object.assign({}, S.ui.expanded) }, T = today();
  const ts = () => Object.values(S.tasks).filter(t => t.projectId === pid && !t.deletedAt);
  p.color = `red;" data-x="<b>&amp;`; // here, not in the seed: saving keeps only colours
  Object.values(S.tasks).forEach(t => { if (/^Bar /.test(t.title)) t.color = `blue;" data-y="<i>`; });
  const R = { kind: "project", o: p }, v = { id: "gv" + `"<x>`, filter: "", showUndated: true };
  try {
    out.gantt = G.ganttHTML(R, v, ts());
    out["gantt no undated"] = G.ganttHTML(R, Object.assign({}, v, { showUndated: false }), ts());
    out["gantt read-only"] = G.ganttHTML(Object.assign({}, R, { ro: true }), v, ts());
    S.ui.expanded[`g-${v.id}-${par}`] = false; out["gantt closed"] = G.ganttHTML(R, v, ts()); S.ui.expanded = Object.assign({}, keep.ex);
    out["gantt range"] = G.ganttHTML(R, Object.assign({}, v, { range: { from: addDays(T, 40), to: addDays(T, 50) } }), ts());
    out["gantt empty"] = G.ganttHTML({ kind: "filter", o: { name: "F" } }, v, []);
    out["gantt one"] = G.ganttHTML({ kind: "filter", o: { name: "F" } }, v, ts().filter(t => /^Bar /.test(t.title)));
    // dependency dates came after the conversion (industry-gaps.smoke.js IG-07 covers them): the switch and the conflict mark are left out of both sides
    Object.keys(out).forEach(k => { out[k] = String(out[k]).replace(/<label class="lbl pj-check g-dep">.*?<\/label>/s, "").replace(/(class="g-arrow \w+) conflict"/g, '$1"').replace(/ · Date conflict(<\/title>)/g, "$1"); });
    ["day", "week", "month"].forEach(zoom => { S.ui.tl = { zoom, center: false }; out["timeline " + zoom] = G.timelineHTML(); });
    const tasks = S.tasks, projects = S.projects; S.tasks = {}; S.projects = {};
    try { out["timeline empty"] = G.timelineHTML(); } finally { S.tasks = tasks; S.projects = projects; }
  } finally { p.color = keep.col; S.ui.tl = keep.tl; S.ui.expanded = keep.ex; Object.values(S.tasks).forEach(t => { if (/^Bar /.test(t.title)) delete t.color; }); }
  return out;
};

/* Citation styles (HT-71): Settings → Citation styles with no CSL files, then with a locale file whose language has
   markup and loaded styles with hostile titles and keys (the list shows the settings as they are), each built-in
   choice picked. */
const SNAP_CSL = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, st = S.settings, keep = { c: st.w12nCsl, l: st.w12nCslLocale, s: st.w11sStyle };
  try {
    delete st.w12nCsl; delete st.w12nCslLocale;
    ["chicago", "apa", "ieee", "harvard", "gone" + X].forEach(k => { st.w11sStyle = k; out["plain " + k] = W12N.cslSettingsHTML(); });
    st.w12nCslLocale = { lang: "de" + X, xml: "<locale/>" }; out.locale = W12N.cslSettingsHTML();
    st.w12nCslLocale = { lang: "", xml: "<locale/>" }; out["locale no lang"] = W12N.cslSettingsHTML();
    st.w12nCsl = { ["csl:a" + X]: { title: "Style " + X, xml: "" }, "csl:b": { title: "", xml: "" } }; out.styles = W12N.cslSettingsHTML();
    st.w12nCslLocale = { lang: "fr", xml: "" }; out["styles no locale"] = W12N.cslSettingsHTML();
  } finally { st.w12nCsl = keep.c; st.w12nCslLocale = keep.l; st.w11sStyle = keep.s; if (st.w12nCsl === undefined) delete st.w12nCsl; if (st.w12nCslLocale === undefined) delete st.w12nCslLocale; }
  return out;
};

/* Copilot (HT-72): Suggestions under the open task's title, the model a stand-in: ready, thinking (an answer not back
   yet), contexts and tags with hostile names and an estimate, only some of them, the task already having them, nothing
   to add, an error and too many requests. */
const SEED_COP = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const t0 = createTask({ title: "seed" }); Object.assign(t0, { status: "next", contexts: ["ph" + X], tags: ["err" + X, "plain"] }); S.tasks[t0.id] = t0;
  const t = createTask({ title: "Copilot " + X }); t.status = "next"; S.tasks[t.id] = t;
  const u = createTask({ title: "Has them" }); Object.assign(u, { status: "next", contexts: ["ph" + X], tags: ["plain"], estimate: 30 }); S.tasks[u.id] = u;
  return { pid: [t.id, u.id] };
};
const SNAP_COP = async ([[id, has]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, keep = { s: CAP.sample, on: S.settings.aiSuggest };
  const box = () => { const b = document.querySelector("#drawer #w9aCop"); return b ? b.innerHTML : ""; };
  const shown = () => new Promise(r => { const f = (n = 0) => (box() || n > 120 ? r() : requestAnimationFrame(() => f(n + 1))); f(); }); // the drawer paints the box
  let answer = null;
  CAP.sample = { json: () => answer() }; S.settings.aiSuggest = true;
  const ask = async (tid, fn) => { answer = fn; await W9A.copSuggest(tid); return box(); };
  try {
    openDrawer(id); await shown(); out.ready = box();
    let release; const pending = new Promise(r => { release = r; });
    answer = () => pending; const p1 = W9A.copSuggest(id); out.thinking = box(); release({ contexts: [], tags: [] }); await p1;
    out.all = await ask(id, async () => ({ contexts: ["@ph" + X, "nobody"], tags: ["#err" + X, "+plain", "plain"], estimateMinutes: 14 }));
    out.tags = await ask(id, async () => ({ contexts: [], tags: ["plain"], estimateMinutes: null }));
    out.estimate = await ask(id, async () => ({ estimateMinutes: 200 }));
    out.none = await ask(id, async () => ({ contexts: ["nobody"], tags: [] }));
    out.error = await ask(id, async () => { throw new Error("broke " + X); });
    out.rate = await ask(id, async () => { throw Object.assign(new Error("rate"), { code: "rate_limited" }); });
    closeDrawer(); openDrawer(has); await shown();
    out["already has"] = await ask(has, async () => ({ contexts: ["ph" + X], tags: ["plain"], estimateMinutes: 15 }));
  } finally { CAP.sample = keep.s; S.settings.aiSuggest = keep.on; closeDrawer(); }
  return out;
};

/* Calendar marks (HT-73): holidays (a country's and the user's own dates), Chinese lunar dates and week numbers (ISO, by
   language, off) drawn by the two files' AFTER entries into stand-in month, week and schedule cells, and their Settings
   sections. The newest AFTER entries run first, so the fixtures draw when they are loaded. */
const SNAP_CALX = () => {
  const out = {}, st = S.settings, keep = { c: st.holidayCountry, d: st.holidayDates, h: st.calHolidays, l: st.calLunar, w: st.calWeekNumbers };
  const days = ["2026-01-01", "2026-02-17", "2026-03-10", "2026-07-04", "2026-12-25"];
  const draw = () => {
    const host = document.createElement("div"); host.className = "htcalx"; document.getElementById("viewBody").appendChild(host);
    host.innerHTML = `<div class="tc-month">${days.map(d => `<div class="tc-mrow"><div class="tc-cell" data-v="${d}"><span class="tc-dn">1</span></div></div>`).join("")}</div>`
      + `<div class="tc-wk-head"><div class="tc-gut"></div>${days.map(d => `<div class="tc-dh" data-v="${d}"></div>`).join("")}</div>`
      + `<div class="tc-agenda">${days.map(d => `<div class="tc-ag-day" data-day="${d}"><h3>${d}</h3></div>`).join("")}</div>`;
    [...AFTER].reverse().forEach(f => { try { f({ kind: "calendar" }); } catch (e) { /* another page part */ } });
    const h = host.innerHTML; host.remove(); return h;
  };
  try {
    st.holidayCountry = "US"; st.holidayDates = ["03-10"]; st.calHolidays = true; st.calLunar = true; delete st.calWeekNumbers;
    out["all iso"] = draw(); out["settings all"] = W6U.calSettingsHTML(); out["weeks iso"] = W7U.wkSettingsHTML();
    st.calWeekNumbers = "locale"; out["all locale"] = draw(); out["weeks locale"] = W7U.wkSettingsHTML();
    st.calWeekNumbers = "off"; st.calLunar = false; out["holidays only"] = draw(); out["weeks off"] = W7U.wkSettingsHTML(); out["settings no lunar"] = W6U.calSettingsHTML();
    st.calHolidays = false; st.calLunar = true; out["lunar only"] = draw();
    st.holidayCountry = "none"; st.holidayDates = []; st.calHolidays = true; out["settings no country"] = W6U.calSettingsHTML(); out["own dates none"] = draw();
  } finally { Object.assign(st, { holidayCountry: keep.c, holidayDates: keep.d, calHolidays: keep.h, calLunar: keep.l, calWeekNumbers: keep.w }); ["holidayCountry", "holidayDates", "calHolidays", "calLunar", "calWeekNumbers"].forEach(k => { if (st[k] === undefined) delete st[k]; }); }
  return out;
};

/* Code blocks (HT-74): stand-in HTML and JavaScript code blocks in a page, decorated with line numbers and wrapping on and
   off (the Settings defaults, then a block's own choice). Built, decorated and read in one go, before the page's
   MutationObserver gets to them. */
const SNAP_CODE = () => {
  const out = {}, st = S.settings, keep = { ln: st.codeLn, wrap: st.codeWrap, u: S.ui.dxrCode };
  const draw = () => {
    const host = document.createElement("div"); host.className = "md-notes"; document.getElementById("viewBody").appendChild(host);
    host.innerHTML = ["html", "js"].map(l => `<div class="afe-code" data-lang="${l}"><div class="afe-code-bar"><span>${l}</span></div><pre>a\nb\nc\n</pre></div>`).join("");
    DocsViews.decorateCode(); const h = host.innerHTML; host.remove(); return h;
  };
  try {
    delete S.ui.dxrCode;
    [[false, false], [true, false], [false, true], [true, true]].forEach(([ln, wrap]) => { st.codeLn = ln; st.codeWrap = wrap; out[`defaults ${ln} ${wrap}`] = draw(); });
    st.codeLn = false; st.codeWrap = false;
    [[true, false], [false, true], [true, true], [false, false]].forEach(([ln, wrap]) => { S.ui.dxrCode = { ln, wrap }; out[`own ${ln} ${wrap}`] = draw(); });
    S.ui.dxrCode = { ln: true }; st.codeWrap = true; out.mixed = draw();
  } finally { st.codeLn = keep.ln; st.codeWrap = keep.wrap; S.ui.dxrCode = keep.u; ["codeLn", "codeWrap"].forEach(k => { if (st[k] === undefined) delete st[k]; }); if (keep.u === undefined) delete S.ui.dxrCode; }
  return out;
};

/* Pages (HT-75): a page with every kind of block (a page card, a missing one, an outline, linked views in a project's
   view, the month calendar and a gone owner), crumbs, sub-pages and backlinks, drawn plain, locked, in the Trash, full
   width, and with each kind of cover (a colour, a picture with a bad and a good credit link) and an icon; registered head
   and page extras; two task pages; and the page dialogs (More plain, locked, in the Trash and with a registered item, Move,
   Turn into, the page picker empty and searched, Linked view, the layout picker, Icon, Cover, Reposition and Import). */
const SEED_PV = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, A = AFP, H = A._h;
  const pj = createProject({ name: "Proj " + X }); const views = H.ensureOwnerViews("project", pj);
  ["2026-03-05", "2026-03-05", "2026-03-05", "2026-03-05", "2026-03-09"].forEach((d, i) => { const t = createTask({ title: "Cal " + i + X, projectId: pj.id }); Object.assign(t, { status: i === 4 ? "done" : "next", due: d }); S.tasks[t.id] = t; });
  const top = A.create({ title: "Top " + X, icon: "📚" }), main = A.create({ title: "Main " + X, parentId: top.id });
  const kid = A.create({ title: "Kid " + X, parentId: main.id, body: "Kid body " + X }); A.create({ title: "", parentId: main.id });
  A.update(main.id, { body: `Intro ${X}\n\n[[page:${kid.id}|Kid]]\n[[page:gone1|Gone ${X.replace(/[\]|]/g, "")}]]\n[[toc]]\n# Head ${X}\n## Sub\n- item\n[[view:project:${pj.id}:${views[0].id}]]\n[[view:project:${pj.id}:cal]]\n[[view:filter:nofilter:v1]]\n\nEnd` });
  A.create({ title: "Links " + X, body: `See [[page:${main.id}|Main]]` });
  const cov = A.create({ title: "Cover", cover: { kind: "color", v: "#e8a", y: 50 } });
  const bad = A.create({ title: "Bad", cover: { kind: "url", v: "https://img.example/a.jpg?w=1&h=2", y: 30, credit: { author: "Ann " + X, authorUrl: "javascript:alert(1)" } } });
  const good = A.create({ title: "Good", icon: "🚀", cover: { kind: "url", v: "https://img.example/b.jpg", y: 70, credit: { author: "Bo", authorUrl: "https://unsplash.com/@bo" } } });
  const empty = A.create({ title: "" });
  const t1 = createTask({ title: "Task " + X, projectId: pj.id }); Object.assign(t1, { status: "next", due: "2026-03-05", notes: "Notes " + X }); S.tasks[t1.id] = t1;
  const t2 = createTask({ title: "Done" }); Object.assign(t2, { status: "done", pageFav: true }); S.tasks[t2.id] = t2;
  return { pid: [main.id, kid.id, cov.id, bad.id, good.id, empty.id, t1.id, t2.id, pj.id] };
};
const SNAP_PV = async ([[main, kid, cov, bad, good, empty, t1, t2, pj]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, A = AFP, V = A._v, out = {}, keep = { cal: S.ui.afpCal, m: A.moreItems.length, h: A.headExtras.length, x: A.pageExtras.length };
  const norm = h => { const t = document.createElement("template"); t.innerHTML = h; return t.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#"); };
  // the Watch items (WKT-05), Hide from lists (WKT-13), Page status (WKT-14) and .odt (WKT-10), .enex (IG-54) and .canvas (IG-57) in the import picker came after the conversion: left out of both sides
  const modal = () => norm(document.querySelector("#modalWrap .modal").innerHTML).replace(/<button type="button" class="choice afp-mi "[^>]*data-act="afp-(?:watch|hide|pstatus)"[^>]*>.*?<\/button>/g, "").replace(".docx,.odt,.enex,.canvas,", ".docx,").replace(",application/vnd.oasis.opendocument.text", "");
  const act = (name, v, ds = {}) => { ACT[name]({ dataset: ds }, null, { v }); const h = modal(); closeModal(); return h; };
  S.ui.afpCal = "2026-03";
  try {
    const page = id => norm(V.pageHTML(A._h.get(id)));
    out["page main"] = page(main); out["page kid"] = page(kid); out["page cover"] = page(cov); out["page bad credit"] = page(bad); out["page good credit"] = page(good); out["page empty"] = page(empty);
    const p = A._h.get(main), was = { locked: p.locked, full: p.full, favorite: p.favorite, deletedAt: p.deletedAt };
    p.locked = true; out["page locked"] = page(main); p.locked = false; p.full = true; p.favorite = true; out["page full fav"] = page(main);
    p.deletedAt = 1; out["page trash"] = page(main); out["more trash"] = act("afp-more", main); Object.assign(p, was);
    A.headExtras.push((r, c) => `<span class="htpv-head">${c}</span>`); A.pageExtras.push(() => `<span class="htpv-extra">x</span>`); A.moreItems.push((pg, b) => b("htpv-act", "star", "Plugin " + X));
    out["page extras"] = page(empty); out["task extras"] = norm(V.taskPageHTML(S.tasks[t1])); out["more plugin"] = act("afp-more", empty);
    A.headExtras.length = keep.h; A.pageExtras.length = keep.x; A.moreItems.length = keep.m;
    out["task one"] = norm(V.taskPageHTML(S.tasks[t1])); out["task two"] = norm(V.taskPageHTML(S.tasks[t2]));
    out.more = act("afp-more", main); p.locked = true; out["more locked"] = act("afp-more", main); p.locked = was.locked;
    out.move = act("afp-move", kid); out["move top"] = act("afp-move", A._h.ancestors(p)[0].id);
    out.turn = act("afp-turn", main); out["turn empty"] = act("afp-turn", empty);
    ACT["afp-link"]({ dataset: {} }, null, { v: main }); out.picker = modal(); const q = document.getElementById("afp-pq"); q.value = "Kid"; q.dispatchEvent(new Event("input")); out["picker searched"] = modal(); closeModal();
    out.view = act("afp-view", main); out["view own"] = act("afp-view-own", undefined, { ok: "project", v: pj });
    out.icon = act("afp-icon", main); out["icon set"] = act("afp-icon", good);
    out.cover = act("afp-cover", main); out["cover set"] = act("afp-cover", cov); out["cover pos"] = act("afp-cover-pos", bad);
    out["import here"] = act("afp-import", main); out.import = act("afp-import", undefined);
    S.ui.afpCal = "2026-04"; out["page other month"] = page(main);
  } finally { S.ui.afpCal = keep.cal; if (keep.cal === undefined) delete S.ui.afpCal; A.headExtras.length = keep.h; A.pageExtras.length = keep.x; A.moreItems.length = keep.m; closeModal(); }
  return out;
};

/* Projects index and page headers (HT-76): the Projects page in each status, with tags, a tag filter, areas (one folded),
   projects without an area, a search, and no projects; rows with a next action, none, review and due dates, tags, a
   colour, starred, cancelled and completed; a project's header (area, parent, tags, priority, notes, dates, identifier,
   favourite) plain, with its menu open, archived, and asking to complete; a saved filter's header plain, home, a
   favourite with its delete confirm; and the list view: sections (notes, flow, reorder), loose tasks, references (a
   shared tag's too), the sort menu, renaming, deleting and adding to a section, a folded section, a sort by title, a
   filter with a problem, no tasks, no view, archived, and a saved filter's list; the board (cards with every mark,
   limits, a folded column, the column menu with a registered item, delete confirms, renaming, sections as columns, a
   saved filter's, archived) and the table (sorted, the column picker, empty, archived); and the dialogs: views (a view
   filter with a problem), new and edit project (a preset parent or area, the area's colour), new and edit area and its
   delete confirm, new and edit saved filter (a query that matches, has a problem, is empty). */
const SEED_PJX = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, st = S.settings;
  st.areas = (st.areas || []).concat([{ id: "ar1", name: "Area " + X, color: "#a3c" }, { id: "ar2", name: "Folded " + X, color: "" }]);
  const a = createProject({ name: "Alpha " + X }); Object.assign(a, { areaId: "ar1", tags: ["t" + X, "plain"], color: "#c33", focused: true, reviewAt: "2026-01-02", due: "2026-02-03", notes: "Notes **bold** " + X, identifier: "ALP", favorite: true });
  const n = createTask({ title: "Next " + X, projectId: a.id }); n.status = "next"; S.tasks[n.id] = n;
  const d = createTask({ title: "Done", projectId: a.id }); d.status = "done"; S.tasks[d.id] = d;
  const b = createProject({ name: "Bare " + X }); b.areaId = "ar2";
  const c = createProject({ name: "Child " + X }); Object.assign(c, { parentId: a.id, areaId: "gone" });
  const w = createProject({ name: "Wait " + X }); w.status = "waiting";
  const x1 = createProject({ name: "Cancelled " + X }); Object.assign(x1, { status: "archived", cancelled: true });
  const x2 = createProject({ name: "Completed " + X }); Object.assign(x2, { status: "archived", completedAt: Date.now() });
  const views = defaultViews(); const f = { id: "fx" + Date.now().toString(36), name: "Filter " + X, query: "tag:" + X, description: "Line one\nTwo " + X, favorite: true, views, viewId: views[0].id };
  st.filters = (st.filters || []).concat([f]);
  const lv = createProject({ name: "Lists " + X }); Object.assign(lv, { flow: "per-section", tags: ["shared"], sections: [{ id: "sa" + X.length, title: "Sec " + X, notes: "Sec notes " + X, flow: "sequential" }, { id: "sb", name: "" }] });
  if (!lv.views) { lv.views = defaultViews(); lv.viewId = lv.views[0].id; }
  [["One " + X, "sa" + X.length, "next"], ["Two", "sa" + X.length, "next"], ["Loose " + X, null, "next"], ["Ref " + X, null, "reference"], ["Old", null, "done"]].forEach(([title, sec, status]) => { const t = createTask({ title, projectId: lv.id }); Object.assign(t, { status, sectionId: sec }); S.tasks[t.id] = t; });
  lv.identifier = "LV";
  const rich = createTask({ title: "Rich " + X, projectId: lv.id }); Object.assign(rich, { status: "next", due: "2020-01-02", priority: 3, tags: ["t" + X], steps: [{ title: "s", done: true }, { title: "u" }], percent: 40, comments: [{ text: "c" }], assignee: "Ann " + X, color: "#3a6", num: 7, sectionId: "sb" }); S.tasks[rich.id] = rich;
  const nt = createTask({ title: "x", projectId: lv.id }); Object.assign(nt, { title: "", status: "next" }); S.tasks[nt.id] = nt;
  const r = createTask({ title: "Shared ref " + X }); Object.assign(r, { status: "reference", tags: ["shared"] }); S.tasks[r.id] = r;
  const em = createProject({ name: "Empty " + X }); if (!em.views) { em.views = defaultViews(); em.viewId = em.views[0].id; }
  return { pid: [a.id, c.id, x1.id, f.id, lv.id, em.id] };
};
const SNAP_PJX = ([[aid, cid, xid, fid, lid, eid]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, PU = ProjectUI._ui, L = ProjectUI._h.pjl(), U = ProjectUI._h.ui();
  const keepL = { ...L }, keepU = { ...U }, keepE = S.ui.expanded["pjl-a-ar2"], keepHome = S.settings.homeRoute;
  const f = S.settings.filters.find(x => x.id === fid);
  try {
    delete S.ui.expanded["pjl-a-ar2"];
    [["active", ""], ["waiting", ""], ["someday", ""], ["archived", ""], ["active", "plain"], ["active", "t" + X], ["active", "nothing"]].forEach(([st, tag]) => { Object.assign(L, { status: st, tag, q: "" }); out[`index ${st} ${tag.length > 10 ? "hostile" : tag}`] = LZ_BODY.projects(); });
    Object.assign(L, { status: "active", tag: "", q: "Find " + X }); S.ui.expanded["pjl-a-ar2"] = false; out["index searched folded"] = LZ_BODY.projects();
    Object.assign(U, { pop: null, confirm: null }); out.head = PU.projectHeadHTML(S.projects[aid]); out["head child"] = PU.projectHeadHTML(S.projects[cid]);
    U.pop = "menu"; out["head menu"] = PU.projectHeadHTML(S.projects[aid]); out["head menu archived"] = PU.projectHeadHTML(S.projects[xid]);
    U.confirm = "pcomplete"; out["head complete"] = PU.projectHeadHTML(S.projects[aid]); U.pop = null;
    U.confirm = null; out.filter = PU.filterHeadHTML(f);
    S.settings.homeRoute = "filter-" + fid; U.confirm = "fdel"; out["filter home"] = PU.filterHeadHTML(f);
    const lp = S.projects[lid], sa = lp.sections[0].id, lview = lp.views.find(v => v.kind === "list") || lp.views[0];
    const list = (o, v = lview, kind = "project") => PU.projectViewHTML(Object.assign({}, o, { kind }), v, kind === "project" ? all().filter(t => t.projectId === o.id) : all());
    Object.assign(U, { pop: null, confirm: null, rename: null, secAdd: null }); out["list plain"] = list(lp);
    U.pop = "sort"; out["list sort menu"] = list(lp); U.pop = null;
    U.rename = "sec:" + sa; out["list renaming"] = list(lp); U.rename = null;
    U.confirm = "secdel:" + sa; out["list delete section"] = list(lp); U.confirm = null;
    U.secAdd = sa; out["list adding"] = list(lp); U.secAdd = null;
    S.ui.expanded["sec-" + sa] = false; out["list folded"] = list(lp); delete S.ui.expanded["sec-" + sa];
    out["list by title"] = list(lp, Object.assign({}, lview, { sort: { by: "title", dir: "desc" } }));
    out["list bad filter"] = list(lp, Object.assign({}, lview, { filter: "((" }));
    out["list empty"] = list(S.projects[eid]); out["list no view"] = PU.projectViewHTML(Object.assign({}, lp, { kind: "project" }), null, []);
    lp.status = "archived"; out["list archived"] = list(lp); lp.status = "active";
    out["list filter"] = list(f, f.views.find(v => v.kind === "list") || f.views[0], "filter");
    const kv = lp.views.find(v => v.kind === "kanban"), tv = lp.views.find(v => v.kind === "table"), b0 = kv.buckets[0].id;
    const board = (o = lp, v = kv, kind = "project") => list(o, JSON.parse(JSON.stringify(v)), kind), keepAlways = S.settings.alwaysShowBucketCount;
    out["board plain"] = board();
    S.settings.alwaysShowBucketCount = true; out["board limits"] = board(lp, Object.assign({}, kv, { buckets: kv.buckets.map((b, i) => Object.assign({}, b, i === 0 ? { limit: 1 } : i === 1 ? { collapsed: true, limit: 3 } : {})) })); S.settings.alwaysShowBucketCount = keepAlways;
    BUCKET_MENU.push((R, v, b) => `<span class="htpj-bm">${R.kind}</span>`);
    try { U.pop = "pop-b:" + b0; out["board menu"] = board(); U.confirm = "bdel:" + b0; out["board delete column"] = board(); U.confirm = null; out["board last column"] = board(lp, Object.assign({}, kv, { buckets: [kv.buckets[0]] })); U.pop = null; } finally { BUCKET_MENU.pop(); }
    U.rename = "b:" + b0; out["board renaming"] = board(); U.rename = null;
    out["board sections"] = board(lp, Object.assign({}, kv, { bucketMode: "sections" })); out["board filter"] = board(f, f.views.find(v => v.kind === "kanban"), "filter");
    lp.status = "archived"; out["board archived"] = board(); lp.status = "active";
    const dbExt = window.PROJECT_VIEW_EXT; window.PROJECT_VIEW_EXT = undefined; // the file's own table, not js/projects/database.js's grid
    try {
      lp.status = "archived"; out["table archived"] = list(lp, tv); lp.status = "active";
      out["table plain"] = list(lp, tv); U.pop = "cols"; out["table columns"] = list(lp, Object.assign({}, tv, { sort: [["title", "desc"], ["due", "asc"]] })); U.pop = null;
      out["table one sort"] = list(lp, Object.assign({}, tv, { sort: [["priority", "asc"]] })); out["table empty"] = list(S.projects[eid], S.projects[eid].views.find(v => v.kind === "table"));
    } finally { window.PROJECT_VIEW_EXT = dbExt; }
    const dlg = (name, el = { dataset: {} }) => { PU[name](el); const m = document.querySelector("#modalWrap .modal"), h = m ? m.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#") : ""; closeModal(); return h; };
    const keepRoute = S.route, keepF = lview.filter;
    try {
      S.route = "project-" + lid; lview.filter = "((" + X; out["dialog views"] = dlg("pj-views");
      S.route = "filter-" + fid; out["dialog views filter"] = dlg("pj-views");
    } finally { S.route = keepRoute; lview.filter = keepF; }
    U.confirm = null; out["dialog new project"] = dlg("new-project", { dataset: { parent: aid } }); out["dialog new project in area"] = dlg("new-project", { dataset: { area: "ar1" } });
    out["dialog edit project"] = dlg("edit-project", { dataset: { id: aid } }); const inh = S.projects[cid].inheritColor; S.projects[cid].inheritColor = true; out["dialog edit project area colour"] = dlg("edit-project", { dataset: { id: cid } }); S.projects[cid].inheritColor = inh;
    out["dialog new area"] = dlg("new-area"); out["dialog edit area"] = dlg("edit-area", { dataset: { id: "ar1" } });
    PU["pj-area-del"]({ dataset: { id: "ar1" } }); { const m = document.querySelector("#modalWrap .modal"); out["dialog area delete confirm"] = m ? m.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#") : ""; } closeModal(); U.confirm = null;
    out["dialog new filter"] = dlg("new-filter"); out["dialog edit filter"] = dlg("edit-filter", { dataset: { id: fid } });
    const fq = f.query; f.query = "(("; out["dialog filter bad query"] = dlg("edit-filter", { dataset: { id: fid } }); f.query = "  "; out["dialog filter empty query"] = dlg("edit-filter", { dataset: { id: fid } }); f.query = fq;
  } finally { Object.assign(L, keepL); Object.assign(U, keepU); if (keepE === undefined) delete S.ui.expanded["pjl-a-ar2"]; else S.ui.expanded["pjl-a-ar2"] = keepE; S.settings.homeRoute = keepHome; }
  return out;
};

/* AI writer (HT-77): the writer dialog in each state (pinned like Ramble's: idle, thinking, an error, items found with and
   without a task's project, none found, a picture, an answer with and without a place to put it, one that loads remote
   images, a selection, outside text, AI not available), the picture dialog (restyle and new, thinking, an error, a result,
   inside claude.ai, no image model), the AI Settings section (off, Anthropic, OpenAI-compatible with images), the AI field
   types (a value, empty, filling, the edit box, the translation language row), AI chat (empty, thinking, an answer citing a task
   and a page, an error, chosen sources, not available), the search overview (ask, thinking, an answer, an error, not
   available) and meeting notes with an audio attachment. The model is a stand-in. */
const SEED_AIW = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const pj = createProject({ name: "AI proj " + X });
  const t = createTask({ title: "AI task " + X, projectId: pj.id }); Object.assign(t, { status: "next", cf: { f1: "Value " + X }, attachments: [{ id: "au" + X.length, name: "Meeting " + X, type: "audio/webm" }] }); S.tasks[t.id] = t;
  const u = createTask({ title: "Loose" }); u.status = "next"; S.tasks[u.id] = u;
  const pg = window.AFP && AFP.create ? AFP.create({ title: "AI page " + X }) : null;
  return { pid: [t.id, u.id, pj.id, pg ? pg.id : ""] };
};
const SNAP_AIW = async ([[tid, uid, pjid, pgid]]) => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, A = AFA, T = A.test, WS = T.WS, IMG = T.IMG;
  const keep = { cap: CAP.sample, cfg: A.cfg(), search: S.search, route: S.route, src: lpGet("afaChatSrc", null) };
  const norm = h => h.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const modal = () => { const m = document.querySelector("#modalWrap .modal"); return m ? norm(m.innerHTML) : ""; };
  const tick = () => new Promise(r => requestAnimationFrame(() => r()));
  const chatBody = () => { const t = document.createElement("template"); t.innerHTML = BODY["afa-chat"](); const c = t.content.querySelector(".afa-chat"); return c ? c.outerHTML : ""; }; // without the saved-chats list js/ai/chat.js adds
  let answer = async () => "";
  const host = () => { CAP.sample = { text: (...a) => answer(...a), json: async () => ({ text: await answer() }) }; };
  const web = () => { CAP.sample = null; A.setCfg({ enabled: true, provider: "openai", baseUrl: "https://ai.example/v1", model: "m-" + X, images: true, imageModel: "img-" + X }); };
  const off = () => { CAP.sample = null; A.setCfg({ enabled: false }); };
  const pin = (obj, keys, v) => keys.forEach(k => Object.defineProperty(obj, k, { configurable: true, get: () => v[k], set() { /* pinned */ } }));
  const unpin = (obj, keys) => keys.forEach(k => { delete obj[k]; });
  const WK = ["action", "result", "items", "error", "busy", "img"];
  const writer = (name, tgt, v) => { pin(WS, WK, Object.assign({ action: null, result: "", items: null, error: "", busy: false, img: null }, v)); A.openWriter(tgt); out["writer " + name] = modal(); closeModal(); unpin(WS, WK); };
  const IK = ["style", "busy", "error", "out"];
  const picture = (name, o, v) => { pin(IMG, IK, Object.assign({ style: "sketch", busy: false, error: "", out: null }, v)); A.imageDialog(o); out["picture " + name] = modal(); closeModal(); unpin(IMG, IK); };
  try {
    host(); const apply = () => {};
    const tgt = { text: "Hello " + X, apply, taskId: tid };
    writer("idle", tgt, {}); writer("thinking", tgt, { busy: true, action: "summarize" }); writer("error", tgt, { error: "Broke " + X });
    writer("items", tgt, { items: [{ title: "Do " + X, due: "2026-01-02" }, { title: "Plain" }] }); writer("items loose", { text: "x", apply, taskId: uid }, { items: [{ title: "One" }] }); writer("no items", tgt, { items: [] });
    writer("picture", tgt, { img: { url: "blob:https://x/1", prompt: "Draw " + X } });
    writer("answer", tgt, { action: "summarize", result: "Answer " + X }); writer("answer continue", tgt, { action: "continue", result: "More" }); writer("answer selection", { text: "Hello", sel: { text: "Hel" }, apply }, { action: "summarize", result: "A" });
    writer("answer copy", { text: "Hello" }, { action: "ask", result: "Copy " + X }); writer("answer remote image", tgt, { action: "summarize", result: "See ![](https://evil.example/a.png) " + X });
    writer("empty", { text: "" }, {}); writer("outside", { text: "x", outside: true, apply }, {});
    off(); writer("unavailable", tgt, {});
    web(); writer("web images", tgt, {});
    const src = { mode: "restyle", src: "https://img.example/a.png?x=1&y=" + X, prompt: "Cat " + X, replace: true };
    picture("restyle", src, {}); picture("restyle thinking", src, { busy: true, style: "clay" }); picture("restyle error", src, { error: "Bad " + X }); picture("restyle result", src, { out: { url: "blob:https://x/2" } });
    picture("new", { mode: "gen", prompt: "Dog " + X }, { out: { url: "blob:https://x/3" } });
    const sec = SETTINGS_SECTIONS.find(x => x.id === "afa-ai");
    out["settings openai"] = sec.html(); A.setCfg({ provider: "anthropic", images: false }); out["settings anthropic"] = sec.html(); off(); out["settings off"] = sec.html();
    const meet = DRAWER_SECTIONS.find(f => /writer:meet/.test(String(f)));
    out["meeting off"] = meet(S.tasks[tid]); web(); out["meeting web"] = meet(S.tasks[tid]);
    host(); picture("host", src, {}); off(); picture("no model", src, {});
    host();
    if (typeof PROP_TYPES === "object" && PROP_TYPES) {
      const kp = { s: PROP_TYPES.aiSummary, t: PROP_TYPES.aiTranslate }; delete PROP_TYPES.aiSummary; delete PROP_TYPES.aiTranslate;
      try {
        A.registerProps(); const ty = PROP_TYPES.aiSummary, tr = PROP_TYPES.aiTranslate, task = S.tasks[tid];
        out["field value"] = ty.render(task, { id: "f1" }); out["field empty"] = ty.render(task, { id: "f2" });
        const el = document.createElement("div"); ty.edit(task, { id: "f1" }, el); out["field edit"] = el.innerHTML; ty.edit(task, { id: "f2" }, el); out["field edit empty"] = el.innerHTML;
        out["field language"] = tr.pmRow({ id: "x" + X, lang: "French" });
      } finally { PROP_TYPES.aiSummary = kp.s; PROP_TYPES.aiTranslate = kp.t; if (!kp.s) delete PROP_TYPES.aiSummary; if (!kp.t) delete PROP_TYPES.aiTranslate; }
    }
    ACT["afa-chat-clear"](); out["chat empty"] = chatBody();
    answer = async () => `Done in [t:${tid}] and [p:${pgid || "gone"}] and [t:gone] ` + X;
    ACT["form:afa-chat"]({ q: { value: "Q " + X } }); out["chat thinking"] = chatBody(); for (let i = 0; i < 20 && /afa-msg assistant muted/.test(chatBody()); i++) await tick();
    out["chat answer"] = chatBody();
    answer = async () => { throw new Error("Chat broke " + X); }; ACT["form:afa-chat"]({ q: { value: "Again" } }); for (let i = 0; i < 20 && !/afa-err/.test(chatBody()); i++) await tick(); out["chat error"] = chatBody();
    lpSet("afaChatSrc", ["__loose", pjid]); out["chat sources"] = chatBody(); ACT["afa-chat-clear"](); lpSet("afaChatSrc", keep.src);
    off(); out["chat unavailable"] = chatBody(); host();
    const ovBox = () => { renderBody(); const b = document.querySelector("#viewBody .afa-ov"); return b ? b.outerHTML : ""; };
    S.search = "Find " + X; ACT["afa-ov-x"](); out["overview ask"] = ovBox();
    answer = async () => `See [t:${tid}] ` + X; ACT["afa-ov"](); out["overview thinking"] = ovBox(); for (let i = 0; i < 20 && /afa-ov-t/.test(ovBox()) === false; i++) await tick(); out["overview answer"] = ovBox();
    answer = async () => { throw new Error("Ov broke " + X); }; ACT["afa-ov"](); for (let i = 0; i < 20 && !/afa-err/.test(ovBox()); i++) await tick(); out["overview error"] = ovBox();
    off(); out["overview unavailable"] = ovBox(); host(); ACT["afa-ov-x"](); S.search = keep.search; renderBody();
  } finally { CAP.sample = keep.cap; A.setCfg(keep.cfg); unpin(WS, WK); unpin(IMG, IK); closeModal(); }
  return out;
};

/* Dashboards (HT-78): dashboards and the Your work page drawn by PlaneDash.body for each route and state. The page reads
   globalThis.PlaneDash, not the name, so the old copy (loaded with its one top-level const made a global assignment, see
   LOAD_AS) is the one drawn the second time. */
const SEED_PLD = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, now = Date.now();
  S.settings.myName = "Priya";
  const p = createProject({ name: "Dash " + X }); p.identifier = "DSH"; p.states = Plane.defaultStates(newId); saveProject(p);
  const mk = (title, f) => { const t = createTask({ title, projectId: p.id }); Object.assign(t, f); S.tasks[t.id] = t; return t; };
  mk("Mine " + X, { assignees: ["Priya"], assignee: "Priya", priority: "high", due: "2026-11-01", createdBy: "Priya", activity: [{ at: now - 3600e3, by: "Priya", kind: "added" }, { at: now - 1800e3, by: "Priya", field: "title", from: "Old " + X, to: "Mine " + X }] });
  mk("Low " + X, { assignees: ["Priya"], assignee: "Priya", priority: "low", status: "next" });
  mk("Done " + X, { assignees: ["Priya"], assignee: "Priya", status: "done", completedAt: now - 9 * 864e5 });
  mk("Made " + X, { createdBy: "Priya", subscribed: true });
  mk("Theirs " + X, { assignees: ["Bob " + X], assignee: "Bob " + X, priority: "medium", createdBy: "Bob " + X, activity: [{ at: now - 7200e3, by: "Bob " + X, kind: "completed" }] });
  S.settings.dashboards = [
    { id: "pldA", name: "Board " + X, updatedAt: now, widgets: [{ id: "w1", kind: "assigned", w: 2, h: 2 }, { id: "w2", kind: "work", w: 4, h: 1 }, { id: "w3", kind: "links", w: 1, h: 1, links: [] }, { id: "w4", kind: "nothing-" + X, w: 1, h: 1 }, { id: "w5", kind: "stickies", w: 9, h: 0 }] },
    { id: "pldB", name: "Empty " + X, updatedAt: now, widgets: [] }];
  return { pid: p.id };
};
const SNAP_PLD = async () => {
  if (!globalThis.PlaneDash) await lzJS("core/html-tag").then(() => lzJS("plane/dashboards"));
  const D = globalThis.PlaneDash, out = {}, u = S.ui.pld = S.ui.pld || {}, keep = { ...u };
  const b = route => D.body({ route });
  try {
    Object.assign(u, { edit: false, del: null, who: "", tab: "assigned" });
    out.list = b("dashboards"); u.del = "pldA"; out["list confirm"] = b("dashboards"); u.del = null;
    out["dash view"] = b("dash-pldA"); out["empty view"] = b("dash-pldB"); out.gone = b("dash-nope");
    u.edit = true; out["dash edit"] = b("dash-pldA"); out["empty edit"] = b("dash-pldB"); u.edit = false;
    ["assigned", "created", "subscribed", "activity"].forEach(t => { u.tab = t; out["work " + t] = b("your-work"); });
    const bob = D.people().find(x => /^Bob/.test(x.name)); u.who = bob ? bob.key : "";
    ["assigned", "activity"].forEach(t => { u.tab = t; out["work of " + t] = b("your-work"); });
    u.who = ""; const name = S.settings.myName; S.settings.myName = ""; u.tab = "assigned"; out["work no name"] = b("your-work"); S.settings.myName = name;
  } finally { Object.keys(u).forEach(k => delete u[k]); Object.assign(u, keep); }
  return out;
};
/* Objects UI (HT-79): every part drawn through OMUI (globalThis.OMUI, which the old copy replaces; js/objects/objects-views.js
   adds its parts to the current one, and LOAD_AS copies them to the old one so both draw the same objects list and views). */
const SEED_OMUI = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, now = Date.now();
  const P = (name, ptype, o) => OM.createProp(Object.assign({ name: name + " " + X, ptype }, o));
  const fx = {
    text: P("Text", "text"), number: P("Number", "number"), date: P("Date", "date"), dtime: P("When", "date"), url: P("Url", "url"), email: P("Email", "email"), phone: P("Phone", "phone"),
    check: P("Check", "checkbox"), select: P("Stage", "select", { options: [{ id: "o1", name: "Idea " + X, color: "red;background:url(x)" }, { id: "o2", name: "Done", color: "#2a78d6" }] }),
    multi: P("Tags", "multi", { options: [{ id: "m1", name: "One " + X, color: "#888" }, { id: "m2", name: "Two", color: "javascript:x" }] }),
    obj: P("About", "object"), refs: P("Refs", "object"), files: P("Files", "files"), by: P("Maker", "createdBy"), list: P("List", "checklist"), unused: P("Unused", "text"),
  };
  OM.updateProp(fx.dtime.id, { format: { time: true } }); OM.updateProp(fx.obj.id, { objTypes: ["page"] });
  const ids = Object.keys(fx).filter(k => k !== "unused").map(k => fx[k].id);
  const t = OM.createType({ name: "Book " + X, plural: "Books " + X, icon: "📘", layout: "basic", props: ids });
  const hub = AFP.create({ title: "Linked " + X });
  const o = OM.createObject(t.id, { title: "Emma " + X }), e = OM.createObject(t.id, { title: "" });
  const v = { text: "Hello " + X, number: 42, date: "2026-11-20", dtime: "2026-11-20T10:30", url: "https://example.com/?q=" + X, email: "a@example.com", phone: "+1 555",
    check: true, select: "o1", multi: ["m1", "m2"], obj: [hub.id], list: [{ id: "c1", text: X, done: false }],
    files: [{ id: "f1", name: "Web " + X, url: "https://example.com/a.pdf" }, { id: "f2", name: "Pic", url: "data:image/png;base64,AA==" }, { id: "f3", name: "Sheet " + X + ".csv", url: "data:text/csv;base64,YSxi" }, { id: "f4", name: "Old", url: "javascript:alert(1)" }, { id: "f5", name: "Kept " + X, file: "att1" }] };
  Object.keys(v).forEach(k => OM.setVal("pages", o.id, fx[k].id, v[k]));
  AFP.update(hub.id, { body: `See [[page:${o.id}|Emma]]` });
  OM.patchRec("pages", o.id, { featured: [fx.text.id, fx.select.id, fx.obj.id, fx.check.id], createdBy: "Ann " + X }); // a maker name with markup: the computed editor
  OM.patchRec("pages", e.id, { featured: [fx.text.id, fx.number.id] }); // empty values: the dash
  const tk = createTask({ title: "Task " + X }); tk.attachments = [{ id: "att1", name: "Doc " + X + ".pdf", type: "application/pdf", size: 10, data: "data:application/pdf;base64,AA==", addedAt: now }]; S.tasks[tk.id] = tk;
  try { OM.useAsTemplate("pages", e.id); } catch (err) { /* no template box */ }
  const pj = createProject({ name: "App " + X }); pj.itemTypes = [{ id: "bugT", name: "Bug " + X, icon: "🐞", fields: null }]; saveProject(pj);
  return { pid: JSON.stringify({ t: t.id, o: o.id, e: e.id, hub: hub.id, tk: tk.id, fx: Object.fromEntries(Object.entries(fx).map(([k, f]) => [k, f.id])) }) };
};
const SNAP_OMUI = async ([pid]) => {
  const I = JSON.parse(pid), U = globalThis.OMUI, out = {}, keep = { route: S.route };
  try { await OM.loadFiles(); } catch (e) { /* no file index */ }
  const dlg = () => { const m = document.querySelector("#modalWrap"); const h = m ? m.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT") : ""; closeModal(); return h; };
  const made = [], mk = (tag, attrs, parent) => { const el = document.createElement(tag); Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v)); (parent || document.body).appendChild(el); made.push(el); return el; };
  try {
    Object.entries(I.fx).forEach(([k, p]) => { [["set", I.o], ["empty", I.e]].forEach(([w, id]) => { const el = mk("div", { "data-om-ped": "pages:" + id + ":" + p }); U.mountPropEditor(el); out["editor " + k + " " + w] = el.innerHTML; }); });
    const oe = mk("div", { "data-om-objed": "pages:" + I.o + ":" + I.fx.obj }); U.mountObjEditor(oe); out["object editor"] = oe.innerHTML;
    [["panel", { "data-om-props": "pages:" + I.o }], ["panel only", { "data-om-props": "pages:" + I.o, "data-only": I.fx.unused }], ["panel empty", { "data-om-props": "pages:" + I.e }], ["panel task", { "data-om-props": "tasks:" + I.tk, "data-drawer": "1" }], ["panel gone", { "data-om-props": "pages:nope" }]]
      .forEach(([k, a]) => { const el = mk("div", a); el.innerHTML = "x"; U.fillPanel(el); out[k] = el.innerHTML; });
    ["Link", "Doc", "zzz", ""].forEach(q => { const box = mk("div"); const inp = mk("input", { "data-om-objq": "1", "data-coll": "pages", "data-id": I.e, "data-p": I.fx.refs }, box); mk("div", { class: "om-objhits" }, box); inp.value = q; inp.dispatchEvent(new Event("input", { bubbles: true })); out["hits " + (q || "none")] = box.querySelector(".om-objhits").innerHTML; });
    const ule = mk("ul", { "data-om-feat": "pages:" + I.e }); const ul = mk("ul", { "data-om-feat": "pages:" + I.o }); U.fillFeat(); out.featured = ul.innerHTML; out["featured empty"] = ule.innerHTML;
    const b = ul.querySelector('[data-act="om-feat-ed"]'); if (b) { ACT["om-feat-ed"](b); out["featured editor"] = ul.innerHTML; }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    OM.patchRec("pages", I.o, { locked: true }); U.fillFeat(); out["featured locked"] = ul.innerHTML; OM.patchRec("pages", I.o, { locked: false });
    U.typePicker("pages", I.o); out["dialog type"] = dlg();
    U.addPropModal("pages", I.o); out["dialog add property"] = dlg();
    U.newTypeModal(); out["dialog new type"] = dlg();
    U.newObjectModal(I.t); out["dialog new object"] = dlg(); U.newObjectModal(); out["dialog new object default"] = dlg();
    ["select", "multi", "obj", "dtime", "text", "unused", "by"].forEach(k => { U.propModal(I.fx[k]); out["dialog property " + k] = dlg(); });
    U.widgetModal(I.o); out["dialog widget"] = dlg(); U.widgetModal(); out["dialog widget none"] = dlg();
    U.layoutModal(I.o); out["dialog layout"] = dlg(); OM.patchRec("pages", I.o, { layout: "note", width: 900, align: "center" }); U.layoutModal(I.o); out["dialog layout set"] = dlg();
    U.relatedModal(I.o); out["dialog related"] = dlg(); U.relatedModal(I.e); out["dialog related none"] = dlg();
    U.featModal("pages", I.o); out["dialog featured"] = dlg(); U.featModal("type", I.t); out["dialog featured type"] = dlg(); U.featModal("pages", I.hub); out["dialog featured page"] = dlg();
    ACT["om-t-del"]({ dataset: { t: I.t } }); out["dialog delete type"] = dlg();
    [["library", undefined], ["library-types", "types"], ["library-props", "props"]].forEach(([r, tab]) => { S.route = r; out["library " + r] = U.body({ kind: "om-lib", tab }); });
    S.route = keep.route;
    [I.t, "page", "task", "set", "project", "bugT", "nope"].forEach(id => { out["type " + (id === I.t ? "custom" : id)] = U.body({ kind: "om-type", typeId: id }); });
  } finally { made.reverse().forEach(e => e.remove()); S.route = keep.route; closeModal(); }
  return out;
};
/* Object views (HT-80): HT-79's objects plus a query and a collection; each view kind drawn through OMUI.viewsHTML with its
   settings open. The old copy registers its renderers on the same OMUI, so the second run draws with them. Page code cannot
   call another seed, so this one is a string that runs HT-79's seed first. */
const SEED_OMV = `(() => {
  const r = JSON.parse((${SEED_OMUI.toString()})().pid), X = '<img src=x onerror="alert(1)">';
  const q = OM.createObject("set", { title: "Query " + X }); OM.patchRec("pages", q.id, { query: { types: [r.t], conds: [{ key: "title", op: "has", v: "Emma" }] } });
  const c = OM.createObject("collection", { title: "Shelf " + X }); OM.patchRec("pages", c.id, { members: [r.o, r.hub] });
  OM.patchRec("pages", r.o, { cover: { kind: "img", v: "data:image/png;base64,AAAA" } }); // a gallery cover: its CSS is already escaped
  return { pid: JSON.stringify(Object.assign(r, { q: q.id, c: c.id })) };
})()`;
const SNAP_OMV = ([pid]) => {
  const I = JSON.parse(pid), U = globalThis.OMUI, out = {}, F = I.fx, t = I.t, key = "type:" + t;
  const keep = { vset: S.ui.omVset, cal: S.ui.omCal, lib: localStorage.getItem("om-lib-v1") };
  const dlg = () => { const m = document.querySelector("#modalWrap"); const h = m ? m.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT") : ""; closeModal(); return h; };
  const conds = [{ key: "type", op: "is", v: [t] }, { key: "kind", op: "is", v: ["pages"] }, { key: "cf:" + F.select, op: "is", v: ["o1"] }, { key: "cf:" + F.obj, op: "isnot", v: ["none"] },
    { key: "cf:" + F.date, op: "before", v: "2026-12-01" }, { key: "cf:" + F.number, op: ">", v: 1 }, { key: "cf:" + F.date, op: "within", v: 400 }, { key: "title", op: "has", v: "E" }];
  const V = [
    { id: "g1", kind: "grid", title: "All <b>" + I.o, sorts: [{ key: "title", dir: "desc" }, { key: "cf:" + F.number, dir: "asc" }], cols: ["title", "type", "kind", "created", "createdBy", "due", "done", "tags", "cf:" + F.text, "cf:" + F.select, "cf:" + F.multi, "cf:" + F.obj, "cf:" + F.check, "cf:" + F.url, "cf:" + F.files] },
    { id: "g2", kind: "grid", title: "Filtered", conds },
    { id: "g3", kind: "grid", title: "None", conds: [{ key: "title", op: "empty" }, { key: "cf:" + F.check, op: "checked" }] },
    { id: "l1", kind: "list", title: "List", cardProps: ["title", "type", "cf:" + F.select, "cf:" + F.text] }, { id: "l2", kind: "list", title: "List none", conds: [{ key: "title", op: "has", v: "zzz" }] },
    { id: "ga", kind: "gallery", title: "Gallery", cardProps: ["cf:" + F.multi], tplId: "nope" },
    { id: "k1", kind: "kanban", title: "Board", group: "type" }, { id: "k2", kind: "kanban", title: "Stages", group: "cf:" + F.select, cardProps: ["cf:" + F.text] }, { id: "k3", kind: "kanban", title: "Checks", group: "cf:" + F.check },
    { id: "c1", kind: "calendar", title: "Month", date: "cf:" + F.date }, { id: "t1", kind: "timeline", title: "Time", start: "cf:" + F.date, end: "cf:" + F.dtime }, { id: "t2", kind: "timeline", title: "No dates", start: "cf:" + F.unused, end: "cf:" + F.unused },
    { id: "gr", kind: "graph", title: "Graph" }];
  try {
    S.ui.omVset = { [key]: true, ["set:" + I.q]: true }; S.ui.omCal = {};
    V.forEach(v => { OM.updateType(t, { views: V, viewId: v.id }); out["view " + v.id] = U.viewsHTML(key); });
    OM.updateType(t, { views: [], viewId: null }); out["view default"] = U.viewsHTML(key);
    out["view plane type"] = U.viewsHTML("type:bugT"); out["view gone"] = U.viewsHTML("type:nope");
    localStorage.removeItem("om-lib-v1"); out["lib objects"] = U.libObjects();
    localStorage.setItem("om-lib-v1", JSON.stringify({ types: [t] })); out["lib objects filtered"] = U.libObjects();
    out.query = U.body({ kind: "om-set", setId: I.q }); out["query gone"] = U.body({ kind: "om-set", setId: "nope" });
    out.collection = U.viewsHTML("coll:" + I.c);
    const td = document.createElement("td"); document.body.appendChild(td);
    try {
      [["multi", "cf:" + F.multi], ["select", "cf:" + F.select]].forEach(([n, k]) => { td.dataset.r = I.o; td.dataset.k = k; ACT["om-cell"](td, { target: td }); out["cell dialog " + n] = dlg(); });
      [["title", "title"], ["date", "cf:" + F.dtime], ["number", "cf:" + F.number]].forEach(([n, k]) => { td.dataset.r = I.o; td.dataset.k = k; td.innerHTML = ""; ACT["om-cell"](td, { target: td }); out["cell inline " + n] = td.innerHTML; const i = td.querySelector("input"); if (i) i.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    } finally { td.remove(); }
  } finally { S.ui.omVset = keep.vset; S.ui.omCal = keep.cal; if (keep.lib == null) localStorage.removeItem("om-lib-v1"); else localStorage.setItem("om-lib-v1", keep.lib); closeModal(); }
  return out;
};
/* Dates and the graph bar (HT-81): HT-80's objects; each day page through OMUI's om-date body and the graph bar through
   ZK.objGraphBar, both of which the old copies register again. */
const SNAP_OMDG = ([pid]) => {
  const I = JSON.parse(pid), U = globalThis.OMUI, out = {}, X = '<img src=x onerror="alert(1)">';
  const day = d => U.body({ kind: "om-date", day: d });
  out["day today"] = day(today()); out["day due"] = day("2026-11-20"); out["day empty"] = day("2025-02-01"); out["day month start"] = day("2026-03-01");
  let dn = Object.values(Store.all("pages")).find(x => x && !x.deletedAt && x.daily === "2026-11-21");
  if (!dn) { dn = AFP.create({ title: "Daily " + X }); AFP.update(dn.id, { daily: "2026-11-21" }); }
  out["day daily note"] = day("2026-11-21");
  const bar = u => ZK.objGraphBar(u);
  out["graph bar"] = bar({}); out["graph bar local"] = bar({ center: I.o, depth: 3, q: "Find " + X, hideTypes: { [I.t]: true }, kinds: { tasks: false } });
  out["graph bar view"] = bar({ only: "type:" + I.t, titles: false, icons: true, rels: false, files: true, cluster: true, orphans: false });
  out["graph bar gone"] = bar({ center: "nope" });
  return out;
};
/* Jira and the imports (HT-82): through Integrations (globalThis.Integrations once the old copy has replaced it, see LOAD_AS)
   and the actions it registers again: the drawer's Jira and OpenProject sections in each state, the Jira page (connected,
   with a sync result and conflicts, the site and project pickers, a message, not connected), Settings → Integrations, the
   Create issue, transition, import preview and Import & export dialogs, the issue-type list and the "still open" toast. A
   stand-in for the claude.ai MCP client answers every tool with nothing but two transitions that both lead to done. */
const SEED_JIRA = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  window.claude = { use: n => Promise.resolve(n === "mcp" ? {
    describeTool: async () => ({ inputSchema: {} }),
    callTool: async (srv, tool) => ({ payload: tool === "getTransitionsForJiraIssue" ? { transitions: [{ id: "41", name: "Finish " + X, to: { name: "Closed " + X, statusCategory: { key: "done" } } }, { id: "42", name: "Drop", to: { name: "Dropped", statusCategory: { key: "done" } } }] } : {} }),
  } : null) };
  S.settings.jira = { server: "", cloudId: "c1", siteUrl: "https://acme.example/" + X, siteName: "Acme " + X, projects: [{ key: "ABC", name: "Alpha " + X, issueTypes: ["Task", "Bug " + X] }, { key: "DEF", name: "Delta" }], jql: "project = " + X, lastSync: 1789000000000 };
  const p = createProject({ name: "Jira " + X });
  const mk = (title, f) => { const t = createTask({ title, projectId: p.id }); Object.assign(t, f); S.tasks[t.id] = t; return t.id; };
  return { pid: JSON.stringify({ p: p.id,
    j: mk("Linked " + X, { notes: "Notes " + X, ext: { system: "jira", key: "ABC-1", url: "https://acme.example/browse/ABC-1?x=" + X, status: "In " + X, statusCategory: "indeterminate" } }),
    d: mk("Done " + X, { status: "done", completedAt: Date.now(), ext: { system: "jira", key: "ABC-2", status: "Done", statusCategory: "done" } }),
    w: mk("Was open " + X, { status: "done", completedAt: Date.now(), ext: { system: "jira", key: "ABC-" + X, status: "Open", statusCategory: "new" } }),
    o: mk("OP " + X, { ext: { system: "openproject", id: "7" + X, url: "https://op.example/wp/7?x=" + X } }),
    n: mk("OP bare", { ext: { system: "openproject", id: "8" } }),
    t: mk("Plain " + X, {}) }) };
};
const SNAP_JIRA = async ([pid]) => {
  const I = globalThis.Integrations || Integrations, X = `<img src=x onerror="alert(1)">'&amp;"`, id = JSON.parse(pid), out = {}, c = S.settings.jira;
  I.jiraPage(); const u = S.ui.jira; // the page creates the Jira UI state
  const modal = () => { const m = document.querySelector("#modalWrap .modal"); const h = m ? m.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#") : ""; closeModal(); return h; };
  const dr = k => I.drawerSection(S.tasks[id[k]]);
  const keep = { cloudId: c.cloudId, ui: JSON.stringify(u), openId: S.openId, sel: [...S.sel], last: S.ui.intLast };
  try {
    ["j", "d", "o", "n", "t"].forEach(k => { out["drawer " + k] = dr(k); }); out["drawer none"] = I.drawerSection(null);
    u.dmsg[id.j] = { msg: "Broke " + X, kind: "err" }; out["drawer message"] = dr("j"); u.dmsg[id.t] = { msg: "Made " + X, kind: "ok" }; out["drawer plain message"] = dr("t");
    u.busy = "push"; S.openId = id.j; out["drawer busy"] = dr("j"); u.busy = ""; S.openId = keep.openId;
    out.page = I.jiraPage();
    u.result = { created: 1, updated: 2, completed: 0, unchanged: 3, conflicts: [{ id: id.j, key: "ABC-1", title: "Gone " + X }, { id: "nope", key: "ABC-" + X, title: "Gone " + X }] };
    out["page result"] = I.jiraPage(); u.result = { created: 0, conflicts: [] }; out["page result clean"] = I.jiraPage(); u.result = null;
    u.sites = [{ id: "s1", name: "Site " + X, url: "https://" + X }, { id: "s2", name: "Plain", url: "http://plain.example" }];
    u.projects = [{ key: "ABC", name: "Alpha " + X }, { key: "Q" + X, name: "Q" }]; c.projects[0].trellisProjectId = id.p;
    out["page pickers"] = I.jiraPage(); u.sites = null; u.projects = null;
    u.msg = "Note " + X; u.kind = "err"; out["page message"] = I.jiraPage(); u.busy = "sync"; out["page busy"] = I.jiraPage(); u.busy = ""; u.msg = "";
    c.cloudId = null; out["page not connected"] = I.jiraPage(); out["drawer not connected"] = dr("j"); out["drawer plain not connected"] = dr("t"); c.cloudId = keep.cloudId;
    const jql = c.jql; c.jql = ""; out["page default search"] = I.jiraPage(); c.jql = jql;
    out.settings = I.settingsHTML(); S.ui.intLast = { summary: "Last " + X }; S.sel.add(id.t); out["settings last"] = I.settingsHTML();
    ACT["jira-new"](null, null, { id: id.j }); out["dialog create"] = modal();
    const sel = document.createElement("select"); ACT["jira-new"](null, null, { id: id.j }); ACT["jira-new-proj"]({ form: { type: sel }, value: "ABC" }); out["issue types"] = sel.innerHTML; closeModal();
    ACT.integrations(); out["dialog integrations"] = modal();
    const csv = "ID,Subject,Status,Finish date\n#5,Ship " + X + ",Closed,2026-11-20\n,No id,New,\n#5,Dup,New,\nbad,,,\n" + Array.from({ length: 9 }, (_, i) => "1" + i + ",Row " + i + ",New,13/45/2026").join("\n");
    S.ui.intPending = { kind: "openproject", name: "wp " + X + ".csv", text: csv }; ACT["op-base-preview"]({ value: "https://op.example/" + X + "/" }); out["dialog preview"] = modal();
    S.ui.intPending = { kind: "omniplan", name: "e.csv", text: "nothing" }; ACT["op-base-preview"]({ value: "" }); out["dialog preview error"] = modal();
    S.ui.intPending = { kind: "omnifocus", name: "o.csv", text: "Task ID,Type,Name\n" }; ACT["op-base-preview"]({ value: "" }); out["dialog preview empty"] = modal(); S.ui.intPending = null;
    await I.closeInJira(id.j); out["dialog transitions"] = modal();
    const box = document.getElementById("toasts"); if (box) box.innerHTML = "";
    I.offerClose({ id: id.w, jiraWasOpen: true }); // shown after 80 ms
    for (let i = 0; i < 100 && box && !box.querySelector(".toast"); i++) await new Promise(requestAnimationFrame);
    out.toast = box ? [...box.querySelectorAll(".toast")].map(e => e.innerHTML).join("|") : "";
  } finally {
    c.cloudId = keep.cloudId; S.ui.jira = JSON.parse(keep.ui); S.openId = keep.openId; S.sel.clear(); keep.sel.forEach(x => S.sel.add(x)); S.ui.intLast = keep.last; S.ui.intPending = null;
  }
  return out;
};
/* Finish day and the Worklog (HT-83): BODY["finish-day"] and BODY.worklog, which the old copy sets again, on each tab and
   in each state (the unfinished-day offer, Finish week's plan, a day's work hours, a time being edited, closed and open
   months), the Export worklog dialog in both formats and Settings → Time tracking, breaks and timers. Tracked time on four
   days, counters, a reflection and tags, task and project names carry markup. */
const SEED_TTUI = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, h = SP._h, d = h.spDay(), T = today();
  const pr = createProject({ name: "Client " + X }), pr2 = createProject({ name: "Other" });
  const mk = (title, f) => { const t = createTask(Object.assign({ title }, f)); return S.tasks[t.id]; };
  const a = mk("Worked " + X, { projectId: pr.id, tags: ["t" + X, "plain"], estimate: 90 }), b = mk("Done " + X, { projectId: pr2.id }), c = mk("Due " + X, { due: T, estimate: 30 });
  const z = mk("Old " + X, {}); mk("Tomorrow " + X, { due: addDays(T, 1) }); mk("Mine " + X, { myDay: T });
  h.spAddSec(a, d, 5400); h.spAddSec(a, addDays(d, -1), 600); h.spAddSec(b, d, 1200); h.spAddSec(z, addDays(d, -45), 3600); h.spAddSec(z, addDays(d, -400), 60);
  Object.assign(b, { status: "done", completedAt: Date.now() }); Object.assign(z, { status: "archived", archivedAt: Date.now() });
  [a, b, z].forEach(saveTask);
  S.settings.counters = [{ id: "c1", title: "Water " + X, type: "click", color: "#18f" + X, countOnDay: { [d]: 3 } }, { id: "c2", title: "Read", type: "stopwatch", countOnDay: { [d]: 1500 } }];
  const at = (hh, mm) => { const x = parseYmd(d); x.setHours(hh, mm, 0, 0); return x.getTime(); };
  S.settings.workDays = { [d]: { s: at(9, 5), e: at(17, 30), b: 2, bt: 1200 } };
  S.settings.metrics = { [d]: { impact: 3, energy: 1, reflection: "Went " + X, focusSessions: [{ minutes: 25 }, { minutes: 50 }] } };
  saveSettings();
  return { pid: JSON.stringify({ a: a.id, d }) };
};
const SNAP_TTUI = ([pid]) => {
  const I = JSON.parse(pid), out = {}, X = `<img src=x onerror="alert(1)">'&amp;"`, u = S.ui, keep = { tab: u.fdTab, week: u.fdWeek, open: u.wlOpen, edit: u.wlEdit, ex: u.spEx, warn: S.settings.warnUnfinishedDay };
  const modal = () => { const m = document.querySelector("#modalWrap .modal"); const h = m ? m.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#") : ""; closeModal(); return h; };
  try {
    u.fdWeek = false; S.settings.warnUnfinishedDay = true;
    ["review", "evaluate", "plan"].forEach(t => { u.fdTab = t; out["day " + t] = BODY["finish-day"](); });
    u.fdWeek = true; out["week plan"] = BODY["finish-day"](); u.fdTab = "review"; out["week review"] = BODY["finish-day"]();
    u.fdWeek = false; S.settings.warnUnfinishedDay = null; lpSet("fdOfferShown", false); out["day offer"] = BODY["finish-day"]();
    const cs = S.settings.counters; S.settings.counters = []; out["day no counters"] = BODY["finish-day"](); S.settings.counters = cs;
    u.wlOpen = null; u.wlEdit = null; out.worklog = BODY.worklog();
    const all = {}; [...BODY.worklog().matchAll(/data-v="([^"]+)"/g)].forEach(m => { all[m[1]] = true; }); u.wlOpen = all; out["worklog more open"] = BODY.worklog();
    const tree = SP.worklogTree(Object.values(S.tasks).filter(t => !t.deletedAt)); u.wlOpen = {}; tree.forEach(Y => { u.wlOpen[Y.key] = true; Y.months.forEach(M => { u.wlOpen[M.key] = true; M.weeks.forEach(W => { u.wlOpen[M.key + "-w" + W.key] = true; }); }); });
    out["worklog all open"] = BODY.worklog(); u.wlEdit = I.d + "|" + I.a; out["worklog editing"] = BODY.worklog(); u.wlEdit = null;
    u.spEx = null; ACT["sp-export"](); out["export csv"] = modal();
    Object.assign(u.spEx, { fmt: "text", cols: ["DATE", "TITLES", "TIME_STR"], roundTime: 15, sep: " " + X, projectId: Object.values(S.projects).find(p => p.name === "Client " + X).id }); ACT["sp-export"](); out["export text"] = modal();
    out.settings = SP._h.settingsHTML();
  } finally {
    Object.assign(u, { fdTab: keep.tab, fdWeek: keep.week, wlOpen: keep.open, wlEdit: keep.edit, spEx: keep.ex }); S.settings.warnUnfinishedDay = keep.warn;
  }
  return out;
};
/* Plane-style imports (HT-84): the mapping wizard PLI.start opens (globalThis.PLI once the old copy has replaced it, see
   LOAD_AS) for Jira, Linear and Asana exports as CSV and as JSON, with statuses in every state group, named and numbered
   priorities, labels and people, and none of them; names, labels and the file name carry markup. */
const SNAP_PLI = async () => {
  await Lazy.load("importers"); // Importers.parseCSV
  const I = globalThis.PLI || PLI, X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const csv = rows => rows.map(r => r.map(q).join(",")).join("\n");
  const wiz = (name, text) => { I.start(text, "file " + X + ".csv"); const m = document.querySelector("#modalWrap .modal"); out[name] = m ? m.innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#") : ""; closeModal(); S.ui.pli = null; };
  wiz("jira csv", csv([["Issue key", "Summary", "Status", "Status Category", "Priority", "Labels", "Labels", "Assignee", "Parent"],
    ["WEB-1", "Fix " + X, "In " + X, "In Progress", "High", "lab" + X, "ui", "Ann " + X, ""], ["WEB-2", "Ship", "Done", "Done", "Lowest", "", "", "Bob", "WEB-1"],
    ["WEB-3", "Drop", "Won't do", "", "", "", "", "", ""], ["WEB-4", "Later", "Backlog", "", "p0", "", "", "", ""]]));
  wiz("jira one", csv([["Issue key", "Summary", "Status"], ["W-9", "Only " + X, "To Do"]]));
  wiz("jira json", JSON.stringify({ issues: [{ key: "J-1", fields: { summary: "Json " + X, status: { name: "Review " + X, statusCategory: { key: "indeterminate" } }, priority: { name: "Critical" }, labels: ["x" + X], assignee: { displayName: "Cy " + X } } }] }));
  wiz("linear json", JSON.stringify([{ identifier: "LIN-1", title: "Lin " + X, state: { name: "Todo " + X, type: "unstarted" }, priority: 1 }, { identifier: "LIN-2", title: "Two", state: { name: "Canceled", type: "canceled" }, priority: 0 }]));
  wiz("linear csv", csv([["ID", "Title", "Status", "Priority", "Labels", "Assignee"], ["L-1", "Row " + X, "In Review", "Urgent", "a, b" + X, "Di " + X]]));
  wiz("linear graphql", JSON.stringify({ data: { issues: { nodes: [{ identifier: "G-1", title: "Graph " + X, state: { name: "Started", type: "started" }, priority: 3, labels: { nodes: [{ name: "gl" + X }] }, assignee: { name: "Gus " + X } }] } } }));
  wiz("jira json bare", JSON.stringify([{ key: "B-1", fields: { summary: "Bare " + X, status: { name: "Open" } } }]));
  wiz("asana json", JSON.stringify({ data: [{ gid: "1", name: "Asana " + X, completed: false, assignee: { name: "Ed " + X }, tags: [{ name: "t" + X }], memberships: [{ section: { name: "Sec " + X } }] }, { gid: "2", name: "Done", completed: true }] }));
  wiz("asana csv", csv([["Task ID", "Name", "Section/Column", "Completed At", "Assignee", "Tags"], ["1", "Row " + X, "Doing " + X, "", "Flo " + X, "tg" + X], ["2", "Old", "", "2026-01-02", "", ""]]));
  const keep = S.settings.people; S.settings.people = [{ name: "Hal " + X }, { name: "Gil" }];
  try { wiz("people list", csv([["Issue key", "Summary", "Status", "Assignee"], ["P-1", "With people " + X, "To Do", "Gil"]])); } finally { S.settings.people = keep; }
  return out;
};
/* The task drawer (HT-85): drawTask into #drawer (the old copy's drawTask once the fixture has run, see LOAD_AS) for a task
   with every field set and in each state (the menu, editing the completion time, backdating, a read-only archived project,
   archived, in the Trash, without a project, linked to Jira (the connectors group is loaded for its section), closed sections with their summaries, notes as markdown and as text, a comment
   being edited, the activity filtered and in full, a relation search) and each repeat shape, plus the Link a task dialog. */
const SEED_DRW = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, T = today(), now = Date.parse("2026-11-16T10:00:00");
  S.settings.people = [{ name: "Ann " + X.replace(";", "") }]; S.settings.somedaySections = [{ id: "sd1", name: "Later " + X }]; // no ";": the plane group splits an assignee with one into several on save
  const area = { id: "drwA", name: "Area " + X }; S.settings.areas = (S.settings.areas || []).concat([area]);
  const p = createProject({ name: "Drawer " + X }); p.identifier = "DRW"; p.sections = [{ id: "s1", title: "Sec " + X }, { id: "s2", name: "Two" }];
  p.views = [{ id: "kv", kind: "kanban", title: "Board " + X, buckets: [{ id: "b1", name: "Todo " + X }, { id: "b2", name: "Done" }], doneBucket: "b2" }]; saveProject(p);
  const ap = createProject({ name: "Old " + X }); Object.assign(ap, { status: "archived", archivedAt: now }); saveProject(ap);
  const other = createTask({ title: "Other " + X, projectId: p.id });
  // each task saved now, through the interceptors (a later save would change it between the two renders: an unsafe link loses its address)
  const mk = (title, f) => { const t = createTask({ title, projectId: p.id }); Object.assign(t, { createdAt: now - 864e5 }, f); Store.put("tasks", t, { touch: false }); return t.id; };
  const full = mk("Full " + X, {
    num: 7, contexts: ["home" + X], tags: ["t" + X, "plain"], priority: 3, due: T + "T14:30", planned: addDays(T, 1), start: addDays(T, -1), reviewAt: addDays(T, 3), end: addDays(T, 9),
    relStart: { amount: -1, unit: "day" }, recurrence: { freq: "week", interval: 2, byDay: [1, 3], strategy: "strict", ends: { type: "after", count: 4 }, occurrence: 2 },
    reminders: [{ id: "r1", type: "abs", at: T + "T09:00" }, { id: "r2", type: "rel", anchor: "due", offsetMin: -15 }, { id: "r3", type: "rel", anchor: "start", offsetMin: -5 }], remindMode: "send", nagMin: 10,
    relations: [{ kind: "blocking", taskId: other.id }, { kind: "related", taskId: "gone" }, { kind: "custom", taskId: other.id }], sectionId: "s1", buckets: { kv: "b1" },
    notes: "See [[task:" + other.id + "|Other]] and [[project:" + p.id + "]] and [[task:missing1]] " + X, steps: [{ id: "st1", text: "Step " + X, done: true }, { id: "st2", text: "Two", done: false }],
    links: [{ id: "l1", title: "Site " + X, url: "https://example.com/?q=" + X }, { id: "l2", title: "", url: "javascript:alert(1)" }],
    attachments: [{ id: "att1", name: "pic " + X + ".png", type: "image/png", size: 2048 }, { id: "att2", name: "doc " + X + ".pdf", type: "application/pdf", size: 5e6 }], coverId: "att1",
    comments: [{ id: "c1", at: now - 3600e3, text: "Hello **" + X + "**", editedAt: now }, { id: "c2", at: now - 60e3, text: "Voice note", voice: true }],
    activity: [{ at: now - 7200e3, field: "created", to: "Inbox " + X }, { at: now - 5400e3, field: "status", from: "inbox", to: "next", by: "Bob " + X }, { at: now - 3600e3, field: "due", from: "2026-11-01", to: T + "T14:30" },
      { at: now - 1800e3, field: "ai", to: "model " + X }, { at: now - 900e3, field: "title", from: "Old " + X, to: "Full " + X }, { at: now - 600e3, field: "deleted" }, { at: now - 300e3, field: "x" + X, from: "a", to: "b" }],
    assignee: "Ann " + X.replace(";", ""), energy: "high", estimate: 47, location: "Desk " + X, color: "#e11d48", percent: 40, timeSpent: 95, starred: true, pushCount: 3, status: "next" });
  const done = mk("Done " + X, { status: "done", completedAt: now - 3600e3, recurrence: { freq: "month", interval: 1, byMonthDay: [1, -1], strategy: "fluid", ends: { type: "on", date: "2027-06-30" } } });
  const nth = mk("Nth", { recurrence: { freq: "month", interval: 1, nthWeekday: { n: -1, wd: 5 }, strategy: "defer" }, due: T });
  const lwd = mk("Lwd", { recurrence: { freq: "month", interval: 3, lastWeekdayOfMonth: true, strategy: "exact" }, due: T });
  const yr = mk("Yearly", { recurrence: { freq: "year", interval: 1 } });
  const arch = mk("Arch " + X, { status: "archived", archivedAt: now, cancelled: true });
  const trash = mk("Trash " + X, { deletedAt: now });
  const ro = createTask({ title: "Ro " + X, projectId: ap.id }).id;
  const loose = createTask({ title: "Loose " + X, areaId: area.id, status: "someday", somedaySection: "sd1" }).id;
  const jira = mk("Jira " + X, { ext: { system: "jira", key: "DRW-" + X, url: "https://example.atlassian.net/browse/DRW-1", status: "In " + X, statusCategory: "indeterminate" } });
  return { pid: JSON.stringify({ full, done, nth, lwd, yr, arch, trash, ro, loose, jira }) };
};
const SNAP_DRW = async ([pid]) => {
  await Lazy.load("connectors"); // the Jira section, which the drawer takes as markup
  const I = JSON.parse(pid), D = globalThis.__oldDrawerUI || { drawTask, linkTaskPicker }, out = {}, u = S.ui, dr = $("#drawer");
  const K = ["drawerMenu", "doneEdit", "backdate", "dsec", "notesMode", "cmtEdit", "cmtNewest", "actFilter", "actAll", "actOpen", "relQuery", "relKind"], keep = {}; K.forEach(k => { keep[k] = u[k]; });
  const keepOpen = S.openId;
  // the Copy branch name button came after the conversion (industry-gaps.smoke.js IG-02 covers it): left out of both sides
  const draw = (name, id) => { S.openId = id; D.drawTask(S.tasks[id], dr); out[name] = dr.innerHTML.replace(/<button class="chip btnchip" data-act="copy-branch"[^>]*>.*?<\/button>/g, ""); };
  try {
    K.forEach(k => { delete u[k]; }); u.dsec = { basic: true, scheduling: true, organization: true, details: true };
    draw("full", I.full); u.notesMode = { [I.full]: "edit" }; draw("full notes edit", I.full);
    u.drawerMenu = true; draw("menu", I.full); draw("menu done", I.done); draw("menu trash", I.trash); u.drawerMenu = false;
    u.doneEdit = I.done; draw("done editing", I.done); u.doneEdit = null; u.backdate = true; draw("backdate", I.full); u.backdate = false;
    draw("jira", I.jira); draw("read-only project", I.ro); draw("archived", I.arch); draw("trash", I.trash); draw("loose", I.loose);
    ["done", "nth", "lwd", "yr"].forEach(k => draw("repeat " + k, I[k]));
    u.dsec = { basic: false, scheduling: false, organization: false, details: false }; draw("closed", I.full); draw("closed empty", I.yr); u.dsec = { basic: true, scheduling: true, organization: true, details: true };
    u.cmtEdit = "c1"; u.cmtNewest = true; draw("comment editing", I.full); u.cmtEdit = null;
    u.actOpen = true; u.actAll = true; draw("activity all", I.full); u.actFilter = "status"; draw("activity status", I.full); u.actFilter = "updates"; u.actAll = false; draw("activity updates", I.full);
    u.relQuery = "other"; u.relKind = "blocked"; draw("relation search", I.full);
    S.openId = I.full; D.linkTaskPicker(null); const q = $("#lp-q"); out["link picker"] = document.querySelector("#modalWrap .modal").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
    if (q) { q.value = "drawer"; q.dispatchEvent(new Event("input")); out["link picker search"] = $("#lp-res").innerHTML; }
    closeModal(); S.ui.linkPick = false;
  } finally { K.forEach(k => { if (keep[k] === undefined) delete u[k]; else u[k] = keep[k]; }); S.openId = keepOpen; }
  return out;
};
/* The calendar page (HT-87): BODY.calendar (the old copy's once the fixture has run, see LOAD_AS) in each mode (month with
   the selected day busy, empty and today; week of 7 and 3 days; day; schedule) over hostile tasks: timed and all-day due
   dates, timed starts as blocks (one past midnight), planned days and planned blocks, future repeats, done tasks, a full
   day ("+2 more") and next actions for the Plan panel (with its Show more button, and closed); working hours with lunch,
   capacity and Flow my day, and with working hours off; completed shown and starts hidden; and the year mode, which
   js/calendar/year-view.js draws with this file's toolbar (its Previous / Next labels). The clock is held at 10:30
   today while it draws, so the current-time line and the flow stay put. */
const SEED_CALP = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, T = today();
  const p = createProject({ name: "Cal " + X }); saveProject(p);
  const mk = (title, f) => { const t = createTask({ title: title + " " + X, projectId: p.id }); Object.assign(t, f); Store.put("tasks", t, { touch: false }); return t.id; }; // saved now (see SEED_DRW)
  mk("Due timed", { due: T + "T14:30", priority: 3, status: "next" });
  mk("Due day", { due: T, status: "next", estimate: 40 });
  mk("Block", { start: T + "T09:15", estimate: 90, priority: 2 });
  mk("Late", { start: T + "T23:00", estimate: 120 });
  mk("Planned", { planned: addDays(T, 1) });
  mk("Planned block", { planned: T + "T15:00", estimate: 45 });
  mk("Repeat", { due: T + "T08:00", recurrence: { freq: "week", interval: 1 } });
  mk("Done", { status: "done", completedAt: Date.now(), due: T });
  ["One", "Two", "Three", "Four", "Five"].forEach((n, i) => mk("Busy " + n, { due: addDays(T, 2) + (i % 2 ? "T1" + i + ":00" : ""), priority: i % 4 }));
  ["Next a", "Next b", "Next c"].forEach((n, i) => mk(n, { status: "next", estimate: i ? 25 * i : 0, due: i === 2 ? addDays(T, 5) : undefined }));
  return { pid: JSON.stringify({ T }) };
};
const SNAP_CALP = ([pid]) => {
  const { T } = JSON.parse(pid), out = {}, u = S.ui, st = S.settings, RD = Date;
  const K = ["calMode", "calDay", "calDays", "calShowDone", "calFlow", "calPanelClosed", "calPlanCap"], keep = {}; K.forEach(k => { keep[k] = u[k]; });
  const keepWH = st.workHours, keepRec = st.showFutureRecurrence, keepStarts = lpGet("calStarts");
  const fixed = new RD(T + "T10:30:00").getTime();
  globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
  const draw = name => { out[name] = String(BODY.calendar()); };
  try {
    K.forEach(k => { delete u[k]; }); st.workHours = { enabled: true, start: "09:00", end: "17:00", lunch: true, lunchStart: "12:00", lunchEnd: "13:00" }; st.showFutureRecurrence = true;
    u.calMode = "month"; u.calDay = T; draw("month today"); u.calDay = addDays(T, 2); draw("month busy day"); u.calDay = addDays(T, 20); draw("month empty day");
    u.calShowDone = true; lpSet("calStarts", false); u.calDay = T; draw("month done, no starts"); u.calShowDone = false; lpSet("calStarts", null);
    u.calMode = "week"; u.calDays = 7; u.calFlow = true; u.calPlanCap = 2; draw("week 7 flow"); u.calFlow = false; u.calPlanCap = 50; u.calDays = 3; draw("week 3");
    u.calPanelClosed = true; draw("week closed panel"); u.calPanelClosed = false;
    u.calMode = "day"; draw("day"); u.calDay = addDays(T, 1); draw("day after");
    st.workHours = { enabled: false }; u.calDay = T; draw("day no work hours");
    u.calMode = "schedule"; draw("schedule"); u.calShowDone = true; draw("schedule done");
    u.calMode = "year"; u.calDay = T; draw("year"); // js/calendar/year-view.js draws it around calToolbar
  } finally {
    globalThis.Date = RD; K.forEach(k => { if (keep[k] === undefined) delete u[k]; else u[k] = keep[k]; });
    if (keepWH === undefined) delete st.workHours; else st.workHours = keepWH; if (keepRec === undefined) delete st.showFutureRecurrence; else st.showFutureRecurrence = keepRec; lpSet("calStarts", keepStarts === undefined ? null : keepStarts);
  }
  return out;
};
/* Nearby (HT-88): the Nearby page (BODY "plc-near") with the feature off, without geolocation, without places, idle,
   finding the position, each kind of failure (denied, unavailable, too slow), a position near two tagged places (one with
   tasks, one without) with a farther one listed, and a position far from all of them; and the place editor for a tag with
   a place, one with an odd radius and one without. A stand-in navigator.geolocation answers at once; renderBody is held
   while it draws (any other route's AFTER entry forgets the position). */
const SEED_PLC = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, near = "near" + X, st = S.settings;
  st.featPlaces = true;
  st.tagMeta = Object.assign(st.tagMeta || {}, { [near]: { place: { lat: 48.8584, lng: 2.2945, r: 500 } }, ["quiet" + X]: { place: { lat: 48.8586, lng: 2.2948, r: 1000 } },
    ["far" + X]: { place: { lat: 40.7128, lng: -74.006, r: 250 } }, odd: { place: { lat: 51.5, lng: -0.12, r: 333 } } });
  ["Near one " + X, "Near two"].forEach((title, i) => { const t = createTask({ title, tags: [near], status: "next", priority: i }); S.tasks[t.id] = t; });
  return { pid: JSON.stringify({ near, quiet: "quiet" + X, none: "none" + X }) };
};
const SNAP_PLC = ([pid]) => {
  const I = JSON.parse(pid), out = {}, st = S.settings, nav = navigator, rb = window.renderBody, keepFeat = st.featPlaces, keepMeta = st.tagMeta;
  let mode = "ok", pos = { latitude: 48.8585, longitude: 2.2946 };
  const geo = { watchPosition(ok, err) { if (mode === "ok") ok({ coords: pos }); else if (mode !== "wait") err({ code: mode }); return 1; }, clearWatch() {}, getCurrentPosition() {} };
  const setGeo = v => Object.defineProperty(nav, "geolocation", { configurable: true, value: v });
  const body = name => { out[name] = String(BODY["plc-near"]()); };
  try {
    window.renderBody = () => {}; Object.defineProperty(nav, "permissions", { configurable: true, value: { query: () => new Promise(() => {}) } });
    st.featPlaces = false; body("off"); st.featPlaces = true;
    setGeo(undefined); body("no geolocation"); setGeo(geo);
    st.tagMeta = {}; body("no places"); st.tagMeta = keepMeta;
    ACT["plc-stop"](); body("idle");
    mode = "wait"; ACT["plc-locate"](); body("finding"); ACT["plc-stop"]();
    [[1, "denied"], [2, "unavailable"], [3, "too slow"]].forEach(([code, name]) => { mode = code; ACT["plc-locate"](); body(name); ACT["plc-stop"](); });
    mode = "ok"; ACT["plc-locate"](); body("near"); ACT["plc-stop"]();
    pos = { latitude: 0, longitude: 0 }; ACT["plc-locate"](); body("far from all"); ACT["plc-stop"]();
    [I.near, "odd", I.none].forEach(v => { ACT["plc-edit"]({ dataset: {} }, null, { v }); out["editor " + v] = document.querySelector("#modalWrap .modal").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#"); closeModal(); });
  } finally {
    window.renderBody = rb; delete nav.geolocation; delete nav.permissions; st.featPlaces = keepFeat; st.tagMeta = keepMeta;
  }
  return out;
};
/* Database properties (HT-91): a project with one property of every built-in type (hostile names, options, values),
   a second project for the relation to point at and an empty one, a task with every value set and one with none, and a
   table view of the project. The snapshot draws the drawer's Properties section, each editor, the relation search, the
   property manager in each state and, once the grid is drawn, the cell dialog of each complex type (ACT afd-cell). */
const SEED_DBUI = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const other = createProject({ name: "Other " + X }), empty = createProject({ name: "Empty " + X }), p = createProject({ name: "Props " + X });
  const pr = S.projects[p.id], F = {};
  // a type of another file's (as js/ai/ai-writer.js registers): its own editor, its render and its row in the property manager come in as markup
  AFDB.registerType("htx", { label: () => "Extension", icon: "E", edit: () => {}, render: () => "<i>ext</i>", pmRow: () => "<em>row</em>" });
  S.settings.people = (S.settings.people || []).concat([{ id: "htp1", name: "Bea " + X }]); // the person editor's list
  ["htx", "text", "number", "select", "multi", "date", "daterange", "checkbox", "url", "checklist", "person", "relation", "files", "created", "modified", "rollup"].forEach(k => { F[k] = AFDB.addField(pr, k + " " + X, k).id; });
  const f = k => pr.fields.find(x => x.id === F[k]);
  f("select").options = [{ id: "o1", name: "One " + X, color: "#2a78d6" }, { id: "o2", name: "Two", color: "bad\"color" }];
  f("multi").options = [{ id: "m1", name: "Red " + X, color: "#e34948" }, { id: "m2", name: "Green", color: "#1baf7a" }];
  f("number").format = { style: "currency", currency: "EUR", decimals: 2 }; f("date").format = { time: true }; f("text").icon = "<b>";
  f("relation").relation = { projectId: other.id }; f("rollup").rollup = { rel: F.relation, target: "title", fn: "show" };
  saveProject(pr);
  const linked = createTask({ title: "Linked " + X, projectId: other.id, status: "next" }), find = createTask({ title: "Findable " + X, projectId: other.id, status: "next" });
  const full = createTask({ title: "Full " + X, projectId: p.id, status: "next", tags: ["a\"b&c<i>"], attachments: [{ id: "a1", name: "Att " + X, type: "text/plain", size: 3 }, { id: "a2", name: "Spare " + X, type: "text/plain", size: 3 }],
    cf: { [F.text]: "Text " + X, [F.number]: 1234.5, [F.select]: "o1", [F.multi]: ["m1", "m2"], [F.date]: "2026-03-04T10:30", [F.daterange]: { start: "2026-03-01", end: "2026-03-09" }, [F.checkbox]: true,
      [F.url]: "https://example.org/a?b=1&c=" + X, [F.checklist]: [{ id: "c1", text: "Item " + X, done: true }, { id: "c2", text: "Two", done: false }], [F.person]: "Ann " + X.replace(/[;,]/g, ""), [F.relation]: [linked.id],
      [F.files]: [{ id: "f1", name: "File " + X, url: "https://example.org/f.pdf" }, { id: "f2", name: "Bad " + X, url: "javascript:alert(1)" }, { id: "f3", name: "Att " + X, url: "att:a1" }] } });
  const none = createTask({ title: "None " + X, projectId: p.id, status: "next" });
  const v = ProjectUI.makeView("Grid " + X, "table", ""); pr.views = (pr.views || []).concat([v]); pr.viewId = v.id; saveProject(pr);
  return { pid: JSON.stringify({ pid: p.id, empty: empty.id, full: full.id, none: none.id, find: find.id, F }) };
};
const SNAP_DBUI = ([pid]) => {
  const I = JSON.parse(pid), out = {}, W = AFDB, st = W._h.st(), pr = S.projects[I.pid], t = S.tasks[I.full], u = S.tasks[I.none];
  if (S.route !== "project-" + I.pid) go("project-" + I.pid);
  if (!document.querySelector("#viewBody [data-afd-grid] td[data-c]")) return { wait: ">Loading…<" }; // the grid: drawn after the route
  const modal = () => document.querySelector("#modalWrap .modal").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const keepStatus = pr.status;
  try {
    out.drawer = W._ui.drawer(t); out["drawer empty"] = W._ui.drawer(u); pr.status = "archived"; out["drawer archived"] = W._ui.drawer(t); pr.status = keepStatus;
    pr.fields.forEach(f => { out["editor " + f.type] = W.editorHTML(t, f); out["editor empty " + f.type] = W.editorHTML(u, f); });
    { const tf = pr.fields.find(f => f.type === "text"), cf = t.cf; t.cf = Object.assign({}, cf, { [tf.id]: ["a", "b"] }); out["editor text holding a list"] = W.editorHTML(t, tf); t.cf = cf; } // reads "a,b", as esc() wrote it
    const rel = pr.fields.find(f => f.type === "relation"), box = document.createElement("div"); document.body.appendChild(box);
    box.innerHTML = W.editorHTML(t, rel); const q = box.querySelector("[data-afd-relq]"), res = box.querySelector("[data-afd-relres]");
    [["hits", "findable"], ["none", "zzz"], ["empty", ""]].forEach(([k, v]) => { q.value = v; W._ev.relq({ target: q }); out["relation search " + k] = res.innerHTML; }); box.remove();
    ["multi", "checklist", "files", "relation", "daterange"].forEach(k => {
      const f = pr.fields.find(x => x.type === k), td = document.querySelector(`#viewBody td[data-r="${CSS.escape(t.id)}"][data-c="${CSS.escape("cf:" + f.id)}"]`);
      if (!td) { out["cell " + k] = "no cell"; return; }
      ACT["afd-cell"](td); out["cell " + k] = modal(); st.modal = null; closeModal();
    });
    st.cursor = null; st.edit = null;
    W.openProperties(pr.id); out.pm = modal();
    pr.fields.forEach(f => { ACT["afd-pm-more"]({ dataset: { x: f.id } }); out["pm open " + f.type] = modal(); });
    ACT["afd-pm-more"]({ dataset: { x: pr.fields[pr.fields.length - 1].id } });
    ACT["afd-pm-del"]({ dataset: { x: pr.fields[0].id } }); out["pm confirm"] = modal(); st.pm.confirm = null;
    ACT["afd-pm-type"]({ dataset: { x: pr.fields[0].id }, value: pr.fields[0].type }); out["pm message"] = modal(); // the same type: nothing converts, the message names the property
    st.pm = null; closeModal(); W.openProperties(I.empty); out["pm no properties"] = modal(); st.pm = null; closeModal();
  } finally { pr.status = keepStatus; st.pm = null; st.modal = null; st.cursor = null; }
  return out;
};
/* The database grid (HT-92): the table view of HT-91's project (SEED_DBUI) drawn through window.PROJECT_VIEW_EXT, as
   js/projects/project-pages.js does, with the view's settings changed piece by piece and put back afterwards. */
const SNAP_GRID = ([pid]) => {
  const I = JSON.parse(pid), out = {}, W = AFDB, st = W._h.st(), pu = W._h.ui0(), pr = S.projects[I.pid], t = S.tasks[I.full];
  const v = pr.views.find(x => x.kind === "table"), keep = JSON.parse(JSON.stringify(v)), keepPop = pu.pop;
  const tasks = Object.values(S.tasks).filter(x => x.projectId === pr.id && !x.deletedAt);
  const draw = (R = { kind: "project", o: pr, ro: false }, list = tasks) => String(window.PROJECT_VIEW_EXT(R, v, list));
  const keys = ["done", "num", "title", "status", "priority", "tags", "contexts", "assignee", "due", "start", "end", "percent", "estimate", "doneAt", "created", "updated"].concat(W.EXTRA_COLS);
  try {
    v.cols = keys; out.plain = draw();
    v.sort = [["title", "asc"], ["cf:" + I.F.number, "desc"]]; out.sorted = draw(); v.sort = [];
    pu.pop = "cols"; v.colW = { title: 200, ["cf:" + I.F.text]: 90 }; v.nowrap = { title: true }; v.hiddenProps = ["cf:" + I.F.text]; v.cols = keys.filter(k => k !== "due"); // hidden: a property and a built-in column
    out["picker and widths"] = draw(); pu.pop = keepPop; delete v.colW; delete v.nowrap; delete v.hiddenProps; v.cols = keys;
    v.groupBy = "cf:" + I.F.select; const g = draw(), twists = [...g.matchAll(/data-act="afd-gtwist" data-v="([^"]+)"/g)].map(m => m[1]);
    out.grouped = g; if (twists[1]) S.ui.expanded[twists[1]] = false; out["grouped, one closed"] = draw(); twists.forEach(k => delete S.ui.expanded[k]); delete v.groupBy;
    v.calcs = { title: "count", ["cf:" + I.F.number]: "sum", ["cf:" + I.F.checkbox]: "pctChecked", ["cf:" + I.F.date]: "earliest", due: "latest", priority: "filled" }; out.calculations = draw(); delete v.calcs;
    S.sel.add(t.id); st.cursor = { vid: v.id, r: t.id, c: "title", active: true }; out["selected, cursor"] = draw(); S.sel.delete(t.id); st.cursor = null;
    out.empty = draw(undefined, []); out["read-only"] = draw({ kind: "project", o: pr, ro: true });
    const box = document.createElement("div");
    v.cols.concat(pr.fields.map(f => "cf:" + f.id)).forEach(c => { st.edit = { vid: v.id, r: t.id, c, seed: null }; box.innerHTML = draw(); const td = box.querySelector("td.afd-editing"); out["edit " + c] = td ? td.outerHTML : "none"; });
  } finally { Object.keys(v).forEach(k => delete v[k]); Object.assign(v, keep); pu.pop = keepPop; st.edit = null; st.cursor = null; S.sel.delete(t.id); }
  return out;
};
/* The database views (HT-93): HT-91's project (SEED_DBUI) drawn through window.PROJECT_VIEW_EXT as a board (grouped by a
   property, with swimlanes and one lane closed, read-only, empty), a gallery, a feed, a form (filling in, editing, sent,
   outside a project), a chart (bar, line, pie, by a sum, empty) and a calendar (a month with tasks, weekends hidden). */
const SNAP_VIEWS = ([pid]) => {
  const I = JSON.parse(pid), out = {}, W = AFDB, st = W._h.st(), pr = S.projects[I.pid], t = S.tasks[I.full];
  const v = pr.views.find(x => x.kind === "table"), keep = JSON.parse(JSON.stringify(v)), keepT = { assignee: t.assignee, due: t.due, comments: t.comments, notes: t.notes, coverId: t.coverId };
  const tasks = Object.values(S.tasks).filter(x => x.projectId === pr.id && !x.deletedAt);
  const R = { kind: "project", o: pr, ro: false }, draw = (r = R, list = tasks) => String(window.PROJECT_VIEW_EXT(r, v, list));
  try {
    Object.assign(t, { assignee: "'<b>Zed &amp;" /* an initial whose escape has no letters: the old copy upper-cased esc()'s output */, due: "2026-03-05", comments: [{ id: "k1", text: "c" }], notes: "# Head <i>x</i> & *more*", coverId: "a1" });
    v.kind = "kanban"; v.groupBy = "cf:" + I.F.select; v.cardProps = ["due", "priority", "tags", "assignee", "cf:" + I.F.select, "cf:" + I.F.multi, "cf:" + I.F.htx];
    out.board = draw(); out["board read-only"] = draw({ kind: "project", o: pr, ro: true }); out["board empty"] = draw(R, []);
    v.subGroupBy = "cf:" + I.F.multi; const sw = draw(), lanes = [...sw.matchAll(/data-act="afd-gtwist" data-v="([^"]+)"/g)].map(m => m[1]);
    out.swimlanes = sw; if (lanes[0]) S.ui.expanded[lanes[0]] = false; out["swimlanes, one closed"] = draw(); out["swimlanes empty"] = draw(R, []); lanes.forEach(k => delete S.ui.expanded[k]); delete v.subGroupBy;
    v.kind = "gallery"; out.gallery = draw(); out["gallery empty"] = draw(R, []); out["gallery read-only"] = draw({ kind: "project", o: pr, ro: true });
    v.kind = "feed"; out.feed = draw(); out["feed empty"] = draw(R, []);
    v.kind = "form"; v.form = { title: "Form " + pr.name, desc: "Desc " + pr.name, fields: ["notes", "due", "priority", "tags", "assignee"].concat(pr.fields.map(f => "cf:" + f.id)) };
    out.form = draw(); out["form read-only"] = draw({ kind: "project", o: pr, ro: true });
    st.formEdit[v.id] = true; out["form editing"] = draw(); delete st.formEdit[v.id]; delete v.form; out["form default"] = draw();
    st.formDone[v.id] = t.id; out["form sent"] = draw(); st.formDone[v.id] = "gone"; out["form sent, task gone"] = draw(); delete st.formDone[v.id];
    out["form outside a project"] = String(window.PROJECT_VIEW_EXT({ kind: "area", o: { id: "ar", name: "Area" }, ro: false }, v, tasks));
    v.kind = "chart"; v.chart = { type: "bar", by: "cf:" + I.F.select, metric: "count" }; out["chart bar"] = draw();
    v.chart = { type: "line", by: "cf:" + I.F.select, metric: "sum:cf:" + I.F.number }; out["chart line, sum"] = draw();
    v.chart = { type: "pie", by: "tags", metric: "count" }; out["chart pie"] = draw(); out["chart empty"] = draw(R, []);
    v.kind = "calendar"; delete v.chart; st.cal[v.id] = "2026-03"; out.calendar = draw();
    v.dateProp = "cf:" + I.F.daterange; v.hideWeekends = true; out["calendar by a range, no weekends"] = draw(); out["calendar read-only"] = draw({ kind: "project", o: pr, ro: true });
  } finally { Object.keys(v).forEach(k => delete v[k]); Object.assign(v, keep); Object.assign(t, keepT); delete st.formEdit[v.id]; delete st.formDone[v.id]; delete st.cal[v.id]; }
  return out;
};
/* The Settings page (HT-94): hostile values in the settings its own controls show (start page, a due time, a number,
   the weekly reminder), a section of another file's with a hostile title, and each About state of the update check
   (an error, a newer version with a hostile address, the latest). The snapshot draws every category's page. */
const SEED_SET = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  Object.assign(S.settings, { homeRoute: "nowhere" + X, defaultDueTime: "09:00" + X, focusLimit: "7" + X, quickAddMode: "todoist", digests: { morning: X, weeklyDay: 2, weeklyTime: "18:00" }, gcal: true, estimates: true });
  SETTINGS_SECTIONS.push({ id: "htx-sec", title: () => "Section " + X, html: () => "<p>section body</p>" });
  return {};
};
const SNAP_SET = () => {
  const out = {}, keepRoute = S.route, u = Flows.U(), keepUp = u.update, X = `<img src=x onerror="alert(1)">'&amp;"`;
  try {
    Flows.SETTINGS_CATS.forEach(([c]) => { S.route = "settings/" + c; out[c] = BODY.settings(); });
    S.route = "settings"; out.list = BODY.settings();
    S.route = "settings/about";
    [["error", { error: "Failed " + X }], ["newer", { newer: true, latest: "9" + X, url: "https://example.org/?a=1&b=" + X }], ["latest", { latest: "1" }], ["busy", "busy"]].forEach(([k, v]) => {
      u.update = v; out["about " + k] = (BODY.settings().match(/<section[^>]*data-sec="about"[\s\S]*?<\/section>/) || ["no about"])[0]; });
  } finally { S.route = keepRoute; u.update = keepUp; }
  return out;
};
/* Edgeless whiteboards (HT-89, HT-90): a board with a hostile title, a second one and templates of the user's with hostile
   names (seed); the snapshot opens the board, inserts the four built-in templates once (shapes, sticky notes, a connector,
   frames, a mind map) and reads the chrome (top bar with the minimap off and on, tool bar, each tool's sub-toolbar, zoom
   bar), the inspector for each kind of element and for all of them, the board's menu with and without a selection, the
   align and layer menus, the Templates dialog with and without the user's templates, Save as template and the whiteboards
   list (and with no boards). Each copy pushes its own R.hooks entries; compare() puts the old copy's in the current ones'
   places (see EDG_HOOKS). */
const SEED_EDG = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const p = AFP.create({ title: "Board " + X }); AFP.update(p.id, { mode: "edgeless", edgeless: [] });
  const q = AFP.create({ title: "Second " + X }); AFP.update(q.id, { mode: "edgeless", edgeless: [] });
  S.settings.edgTemplates = [{ id: "t1" + X, name: "Mine " + X, els: [], updatedAt: 1 }, { id: "t2", name: "Plain", els: [], updatedAt: 2 }];
  return { pid: p.id };
};
const SNAP_EDG = ([pid]) => {
  const R = Edgeless._, out = {}, at = { getBoundingClientRect: () => ({ left: 10, bottom: 10 }) };
  if (location.hash !== "#page-" + pid) go("page-" + pid);
  if (!(R.st && R.st.host.isConnected && R.st.host.querySelector(".edg-top"))) return { wait: ">Loading…<" }; // not drawn yet: stable() asks again
  if (!R.st.els.size) ["flowchart", "kanban", "mindmap", "retro"].forEach(k => ACT["edg-tpl"](null, null, { v: "b:" + k }));
  const host = R.st.host, q = s => host.querySelector(s).innerHTML, modal = () => document.querySelector("#modalWrap .modal").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  const sel = ids => { R.st.sel = new Set(ids); R.renderInspector(); };
  const keepMini = R.st.mini, keepTpl = S.settings.edgTemplates;
  try {
    sel([]); R.st.view.s = 1; R.renderChrome(); out.top = q(".edg-top"); out.tools = q(".edg-tools"); out.zoom = q(".edg-zoom");
    R.st.mini = !keepMini; R.renderChrome(); out["top minimap " + R.st.mini] = q(".edg-top"); R.st.mini = keepMini;
    Object.keys(R.tools).filter(n => R.tools[n].sub).forEach(n => { R.setTool(n); R.renderChrome(); out["sub " + n] = q(".edg-sub"); });
    R.setTool("select"); R.renderChrome();
    const els = [...R.st.els.values()], kinds = [...new Set(els.map(e => e.type))].sort();
    kinds.forEach(k => { sel([els.find(e => e.type === k).id]); out["inspector " + k] = q(".edg-insp"); });
    sel(els.filter(e => e.type !== "mmnode").map(e => e.id)); out["inspector all"] = q(".edg-insp");
    ACT["edg-menu"](at); out["menu selection"] = q(".edg-menu"); R.closeMenus();
    ACT["edg-align-m"](at); out["menu align"] = q(".edg-menu"); R.closeMenus();
    ACT["edg-layer-m"](at); out["menu layer"] = q(".edg-menu"); R.closeMenus();
    ACT["edg-tpl-save"](); out["save as template"] = modal(); closeModal();
    sel([]); ACT["edg-menu"](at); out["menu empty"] = q(".edg-menu"); R.closeMenus();
    ACT["edg-templates"](); out.templates = modal(); closeModal();
    S.settings.edgTemplates = []; ACT["edg-templates"](); out["templates none of yours"] = modal(); closeModal(); S.settings.edgTemplates = keepTpl;
    out.list = String(BODY["edg-list"]());
  } finally { R.st.mini = keepMini; S.settings.edgTemplates = keepTpl; }
  return out;
};
/* The R.hooks entries a whiteboard file pushes are the same functions in the old copy (their source did not change):
   each one the old copy pushes takes the place of the current one with the same source, so the markup keeps its order.
   The sources are compared without comments and white space: a bundled build (run-tests.js --bundled) serves the
   current file stripped and minified (scripts/bundle.js minify), the old copy as written. */
const EDG_HOOKS = {
  before: () => Object.fromEntries(Object.entries(Edgeless._.hooks).map(([k, a]) => [k, a.length])),
  after: n => {
    const src = f => String(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/[^\n]*/g, "$1").replace(/\s+/g, "");
    Object.entries(n).forEach(([k, len]) => { const a = Edgeless._.hooks[k]; a.splice(len).forEach(f => { const i = a.findIndex(g => src(g) === src(f)); if (i < 0) throw Error("no hook " + k + " like " + String(f).slice(0, 80)); a[i] = f; }); });
  },
};
/* Files with a top-level declaration that the old copy would declare again: the copy is loaded, from a blob: address, with
   it rewritten. */
const LOAD_AS = {
  dashboards: src => src.replace(/^const PlaneDash = /m, "globalThis.PlaneDash = ").replace(/^globalThis\.PlaneDash = PlaneDash;.*$/m, ""),
  "objects-ui": src => src.replace(/^const OMUI = /m, "globalThis.OMUI = ").replace(/^globalThis\.OMUI = OMUI;.*$/m, "")
    + "\nObject.keys(OMUI).forEach(k => { if (!(k in globalThis.OMUI)) globalThis.OMUI[k] = OMUI[k]; }); globalThis.OMUI.ready = true;\n", // OMUI here is the current copy's
  "drawer-ui": src => "(() => {\n" + src + "\nglobalThis.__oldDrawerUI = { drawTask, linkTaskPicker };\n})();\n", // every declaration is top-level: kept inside a function
  places: src => src.replace(/^const Places = /m, "globalThis.Places = ").replace(/^if \(typeof module === "object" && module\.exports\) module\.exports = Places;$/m, ""),
  "calendar-page": src => "(() => {\n" + src + "\nglobalThis.calToolbar = calToolbar;\n})();\n", // top-level declarations, kept inside a function; it sets BODY.calendar itself, and the year mode (js/tasks/todoist-ticktick-extras.js) reads calToolbar
  importers: src => src.replace(/^const PLI = /m, "globalThis.PLI = ").replace(/^try \{ module\.exports = PLI; \}.*$/m, "").replace(/^if \(globalThis\.document\) PLI\.viaServer = .*$/m, ""),
  "jira-omni": src => src.replace(/^const Integrations = /m, "globalThis.Integrations = ").replace(/^if \(typeof module !== "undefined"\) module\.exports = Integrations;$/m, ""),
};

/* Ramble (HT-65): the dialog in each state, drawn by its own Open action while the state's fields are pinned (the action
   resets them): idle, an error, recording (a pinned start, so the timer reads the same), transcribing, finding tasks, the
   review with a hostile transcript and tasks (dates, a project with a hostile name), no tasks found and not searched yet;
   and the quick-add bar's Ramble button. The AI provider's status is a stand-in. */
const SEED_RB = () => { createProject({ name: "Ramble " + `<img src=x onerror="alert(1)">'&amp;"` }); return {}; };
const SNAP_RB = async () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`, out = {}, A = AFA, keep = A.status, RB = W9A.test.RB, K = ["state", "transcript", "items", "error", "started"];
  const pid = Object.values(S.projects).find(q => q.name === "Ramble " + X).id;
  const draw = (v, name) => {
    const pin = Object.assign({ state: "idle", transcript: "", items: null, error: "", started: 0 }, v);
    K.forEach(k => Object.defineProperty(RB, k, { configurable: true, get: () => (k === "started" ? Date.now() - 5500 : pin[k]), set() { /* pinned */ } }));
    ACT["w9a-ramble"](); out[name] = document.querySelector("#modalWrap .modal").innerHTML.replace(/a11yDlgT\d+/g, "a11yDlgT#");
  };
  A.status = () => ({ ok: true, stt: true });
  try {
    draw({}, "idle"); draw({ error: "Broke " + X }, "error");
    draw({ state: "recording" }, "recording"); draw({ state: "transcribing" }, "transcribing"); draw({ state: "extracting", error: X }, "extracting");
    const items = [{ title: "Buy " + X, due: "2026-11-20" }, { title: X, projectId: pid }, { title: "Plain", projectId: "gone" }];
    draw({ state: "review", transcript: "I said " + X, items }, "review");
    draw({ state: "review", transcript: X, items: [] }, "review none"); draw({ state: "review", transcript: "" }, "review not searched");
    const old = document.getElementById("w9aRambleBtn"); if (old) old.remove();
    [...AFTER].reverse().forEach(f => { try { f(); } catch (e) { /* another page part */ } });
    const b = document.getElementById("w9aRambleBtn"); out.button = b ? b.outerHTML : "";
  } finally {
    K.forEach(k => { delete RB[k]; }); Object.assign(RB, { state: "idle", transcript: "", items: null, error: "", started: 0 });
    A.status = keep; closeModal();
  }
  return out;
};

/* Renders with the current files, swaps in the fixtures (for the Home files, dropping the current file's widget kind and
   Add a widget bar so the fixture's own are the ones used) and renders again. */
/** snap(arg) once what it draws has stopped changing: a page part another Lazy group draws shows "Loading…" first. */
const stable = async (ev, snap, arg) => {
  let last = "", cur;
  await poll(async () => { cur = await ev(snap, arg); const j = JSON.stringify(cur), same = j === last; last = j; return same && !/data-pj-lz|>Loading…</.test(j); }, { timeout: 20000, interval: 250 });
  return cur;
};
const compare = async (p, ev, ok, which, files) => {
  const home = files[0].startsWith("home");
  const [seed, snap, group, pre] = home ? [SEED, SNAP, "planehome"] : files[0] === "devices-ui" ? [() => ({}), SNAP_DEVICES, "devices"]
    : files[0] === "review-wizard" ? [SEED_REVIEW, SNAP_REVIEW, "review"] : files[0] === "clarify" ? [SEED_CLARIFY, SNAP_CLARIFY, "clarify"]
    : files[0] === "docs-publish-ui" ? [SEED_PUBLISH, SNAP_PUBLISH, "publish"] : files[0] === "agendas" ? [SEED_AGENDAS, SNAP_AGENDAS, "agendas"]
    : files[0] === "docs-org-ui" ? [SEED_DOCSORG, SNAP_DOCSORG, "docsorg"]
    : files[0] === "zettel-views" ? [SEED_ZK, SNAP_ZK, "zkview"]
    : files[0] === "zettel-more-ui" ? [SEED_ZKX, SNAP_ZKX, "zettelkasten"]
    : files[0] === "template-gallery-categories" ? [SEED_GALLERY, SNAP_GALLERY, "gallery", PRE_GALLERY]
    : files[0] === "zettel-note-tools" ? [SEED_ZKTOOLS, SNAP_ZKTOOLS, "editor"]
    : files[0] === "citations" ? [SEED_CITE, SNAP_CITE, "cite"]
    : files[0] === "import-preview" ? [SEED_IMPORT, SNAP_IMPORT, "importers"]
    : files[0] === "todoist-ticktick-pages" ? [SEED_TTPAGES, SNAP_TTPAGES, "ttpages"]
    : files[0] === "reports-ui" ? [SEED_TWR, SNAP_TWR, "taskwarrior"]
    : files[0] === "timers-and-stats-ui" ? [SEED_TW2, SNAP_TW2, "taskwarrior"]
    : files[0] === "docs-ai-ui" ? [SEED_DXA, SNAP_DXA, "docsai"]
    : files[0] === "plugins-api" ? [SEED_PLG, SNAP_PLG, "plugins"]
    : files[0] === "flows-data" ? [SEED_FLD, SNAP_FLD, "flowsdata"]
    : files[0] === "omniproject" ? [() => ({}), SNAP_OMNI, "omniproject"]
    : files[0] === "time-tracking-pages" ? [SEED_TTP2, SNAP_TTP2, "sppages"]
    : files[0] === "nextcloud" ? [SEED_QNC, SNAP_QNC, "nextcloud"]
    : files[0] === "account" ? [SEED_ACCT, SNAP_ACCT, "acct"]
    : files[0] === "plugin-packages" ? [SEED_PKG, SNAP_PKG, "plugins"]
    : files[0] === "workspace" ? [() => ({}), SNAP_WS, "workspace"]
    : files[0] === "chat" ? [SEED_W10A, SNAP_W10A, "ai"]
    : files[0] === "docs-comments-ui" ? [SEED_DXC, SNAP_DXC, "comments"]
    : files[0] === "external-calendars-ui" ? [SEED_GXF, SNAP_GXF, "calendar"]
    : files[0] === "plugin-commands" ? [SEED_PKG, SNAP_PCMD, "plugins"]
    : files[0] === "docs-history-ui" ? [SEED_DXH, SNAP_DXH, "history"]
    : files[0] === "filter-builder" ? [SEED_FB, SNAP_FB, "filterbuilder"]
    : files[0] === "sp-vikunja-pages" ? [SEED_SPV, SNAP_SPV, "spvpages"]
    : files[0] === "subscriptions-ui" ? [() => ({}), SNAP_VXS, "calendar"]
    : files[0] === "two-way-sync" ? [SEED_CAL, SNAP_CAL, "calsync"]
    : files[0] === "mind-sweep" ? [() => ({}), SNAP_SWEEP, "sweep"]
    : files[0] === "google-tasks-ui" ? [SEED_GT, SNAP_GT, "gtasks"]
    : files[0] === "docs-views" ? [SEED_DXV, SNAP_DXV, "editor"]
    : files[0] === "plugin-runner" ? [() => ({}), SNAP_PRUN, "plugins"]
    : files[0] === "voice-capture" ? [() => ({}), SNAP_VOICE, "ai"]
    : files[0] === "email-reminders-ui" ? [() => ({}), SNAP_MAIL, "w5d-mail"]
    : files[0] === "slack" ? [() => ({}), SNAP_SLACK, "slack"]
    : files[0] === "tracker-sources" ? [() => ({}), SNAP_TRK, "trackers"]
    : files[0] === "obsidian-watch" ? [() => ({}), SNAP_OBS, "obsidian"]
    : files[0] === "wikilinks" ? [SEED_WL, SNAP_WL, "editor"]
    : files[0] === "activity-log-ui" ? [SEED_ACT, SNAP_ACT, "activity"]
    : files[0] === "ramble" ? [SEED_RB, SNAP_RB, "ai"]
    : files[0] === "views-pages" ? [SEED_VP, SNAP_VP, "vwpages"]
    : files[0] === "docs-code-blocks" ? [() => ({}), SNAP_CODE, "editor"]
    : files[0] === "holidays" ? [() => ({}), SNAP_CALX, "calendar"]
    : files[0] === "copilot" ? [SEED_COP, SNAP_COP, "ai"]
    : files[0] === "citation-styles" ? [() => ({}), SNAP_CSL, "cite"]
    : files[0] === "project-gantt" ? [SEED_PGT, SNAP_PGT, "gantt"]
    : files[0] === "planning-pages" ? [SEED_PN, SNAP_PN, "pnpages"]
    : files[0] === "reports" ? [SEED_RPT, SNAP_RPT, "reports"]
    : files[0] === "ai-writer" ? [SEED_AIW, SNAP_AIW, "ai"]
    : files[0] === "dashboards" ? [SEED_PLD, SNAP_PLD, "planehome"]
    : files[0] === "objects-ui" ? [SEED_OMUI, SNAP_OMUI, () => OM.ui().then(() => true)] // not a Lazy group: OM.ui() loads it
    : files[0] === "objects-views" ? [SEED_OMV, SNAP_OMV, () => OM.ui().then(() => true)]
    : files[0] === "objects-dates" ? [SEED_OMV, SNAP_OMDG, () => OM.ui().then(() => true)]
    : files[0] === "jira-omni" ? [SEED_JIRA, SNAP_JIRA, "connectors"]
    : files[0] === "time-tracking-ui" ? [SEED_TTUI, SNAP_TTUI, "timetracking"]
    : files[0] === "importers" ? [() => ({}), SNAP_PLI, "planeimport"]
    : files[0] === "drawer-ui" ? [SEED_DRW, SNAP_DRW, "drawer"]
    : files[0] === "calendar-page" ? [SEED_CALP, SNAP_CALP, "calendar"]
    : files[0] === "places" ? [SEED_PLC, SNAP_PLC, "places"]
    : files[0].startsWith("edgeless-") ? [SEED_EDG, SNAP_EDG, "whiteboard"]
    : files[0] === "settings-page" ? [SEED_SET, SNAP_SET, "settingspage"]
    : files[0] === "database-ui" ? [SEED_DBUI, which === "grid" ? SNAP_GRID : which === "views" ? SNAP_VIEWS : SNAP_DBUI, "database"]
    : files[0] === "project-pages-ui" ? [SEED_PJX, SNAP_PJX, "pjpages"]
    : files[0] === "pages-view" ? [SEED_PV, SNAP_PV, "editor"]
    : files[0] === "shortcuts" ? [() => { S.settings.featTaskwarrior = true; return {}; }, SNAP_USC, "taskwarrior"]
    : [SEED_PAGES, SNAP_PAGES, "planepages"];
  const { pid } = await ev(seed);
  await (typeof group === "function" ? ev(group) : ev(g => Lazy.load(g), group));
  const now = await stable(ev, snap, [pid, which]);
  const k0 = home ? await ev(() => [PLH.kinds.length, AFTER.length]) : null;
  if (pre) await ev(pre); // state a file captures when it loads, put back for its second copy
  const hooks = files[0].startsWith("edgeless-") ? await ev(EDG_HOOKS.before) : null;
  for (const f of files) {
    if (!LOAD_AS[f]) { await addScript(p, fixture(f, p)); continue; }
    const src = LOAD_AS[f](require("fs").readFileSync(path.join(__dirname, "fixtures", "html-tag", f + ".before.js"), "utf8"));
    await ev(code => new Promise((res, rej) => { const s = document.createElement("script"); const u = URL.createObjectURL(new Blob([code], { type: "text/javascript" })); s.src = window.trustedTypes ? trustedTypes.createPolicy("dompurify", { createScript: x => x, createScriptURL: x => x }).createScriptURL(u) : u; s.onload = res; s.onerror = rej; document.head.appendChild(s); }), src); // the page's CSP allows blob: scripts, not inline ones
  }
  if (hooks) await ev(EDG_HOOKS.after, hooks);
  if (files.includes("home-widgets")) await ev(([k, a]) => { PLH.kinds.splice(k - 1, 1); AFTER.splice(a - 1, 1); }, k0);
  const before = await stable(ev, snap, [pid, which]);
  // the slides page has carried a script ban since (js/security/no-code.js, no-code.test.js NCU-05); the rest is compared as it is
  if (now.deck) now.deck = now.deck.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "");
  const keys = Object.keys(now);
  ok(keys.length > 8 && keys.join() === Object.keys(before).join(), `${keys.length} pieces of markup rendered both ways`);
  const diff = keys.filter(k => now[k] !== before[k]);
  ok(!diff.length, "the same HTML as before the html tag" + (diff.length ? ": differs in " + diff.join(", ") + at(now[diff[0]], before[diff[0]]) : ""));
  const bad = keys.filter(k => !k.startsWith("title ") && /<img src=x/.test(now[k])); // a title is text: the Home page escapes it
  ok(!bad.length, "no hostile name reaches the markup unescaped (titles are text)" + (bad.length ? ": " + bad.map(k => k + " " + now[k].slice(Math.max(0, now[k].indexOf("<img src=x") - 300), now[k].indexOf("<img src=x") + 60)).join("\n") : ""));
  return now;
};

run(async () => {
  await T("HT-15", async ({ p, ev, ok }) => { // js/plane/home-ui.js
    const now = await compare(p, ev, ok, "ui", ["home-ui"]);
    ok(/plh-stickies/.test(now["widget stickies"]) && /<svg/.test(now["analytics x=stateGroup seg= y=count scope="]) && /and \d+ more/.test(now["widget created"]), "the checked markup holds the widgets, the chart and the and-more line");
  }, O);
  await T("HT-16", async ({ p, ev, ok }) => { // js/plane/home-widgets.js (home-ui.js's fixture first: the group's order)
    const now = await compare(p, ev, ok, "widgets", ["home-ui", "home-widgets"]);
    ok(["pie", "line", "table", "number", "bar"].every(c => Object.keys(now).some(k => k.includes("dash-" + c))) && /plr-addw/.test(now.addBar) && /plr-l-save/.test(now.editLink), "every dashboard chart, the Add a widget bar and the edit-link dialog are checked");
  }, O);
  await T("HT-17", async ({ p, ev, ok }) => { // js/plane/plane-pages.js
    const now = await compare(p, ev, ok, "plane", ["plane-pages"]);
    ok(/pl-st-row/.test(now["settings labels=true"]) && /pl-est/.test(now["settings draft"]) && /pl-ps-modal/.test(now["settings dialog"]) && /pl-actual|pl-ideal/.test(now["cycle cy1 views=false"]) && /pl-transfer-to/.test(now["cycle cy2 transfer"]) && /plv-person/.test(now["module mo1 views=false"]) && /pl-barg/.test(now["analytics status count "]) && /pl-sticky/.test(now["stickies "]), "the checked markup holds settings, a burndown, the transfer picker, people, a bar chart and stickies");
  }, O);
  await T("HT-18", async ({ p, ev, ok }) => { // js/plane/types-pages.js
    const now = await compare(p, ev, ok, "types", ["types-pages"]);
    ok(/plt-type/.test(now["types on"]) && /plt-erow/.test(now.epics) && /plt-icard/.test(now.inits) && /plt-ist/.test(now.inits) && /pl-desc/.test(now["init in1"]) && /plt-pick/.test(now["init edit"]), "the checked markup holds the types section, epics, initiatives and the dialog");
  }, O);
  await T("HT-19", async ({ p, ev, ok }) => { // js/sync/devices-ui.js
    const now = await compare(p, ev, ok, "devices", ["devices-ui"]);
    ok(/data-dv-state="removed"/.test(now["no device removed"]) && /dv-rename/.test(now["list renaming"]) && /data-dv-untied-id/.test(now.list) && /data-dv-admin/.test(now.list) && !/data-dv-admin/.test(now["list no admin link"]) && /dv-notice-x|dv-remove/.test(now.notices) && /data-dv-srvfp/.test(now["pair code"]) && /dv-pk/.test(now['add factor {"pin":"pin","passkey":true}']) && /data-dv-nofactor/.test(now["add factor {}"]) && /data-dv-notice="wiped"/.test(now["wiped rotated"]), "the checked markup holds each state of the section, the notices and both pairing dialogs");
  }, O);
  await T("HT-20", async ({ p, ev, ok }) => { // js/review/review-wizard.js
    const now = await compare(p, ev, ok, "review", ["review-wizard"]);
    ok(/fl-skip/.test(now["weekly inbox"]) && /and \d+ more/.test(now["weekly inbox"]) && /fl-ai/.test(now["weekly stale"]) && /fl-card flag/.test(now["weekly projects"]) && /rv-padd/.test(now["weekly projects"]) && /rv-pcancel/.test(now["weekly projects confirm"]) && /flReflect/.test(now["weekly done"]) && /fl-kpi/.test(now["weekly done"]) && /dv-focus/.test(now["daily focus"]) && /rh-pill/.test(now["home all"]) && /fl-zero/.test(now["weekly finished"]), "the checked markup holds skipped steps, the AI suggestion, the project cards, the look back, the focus picker and the overview");
  }, O);
  await T("HT-21", async ({ p, ev, ok }) => { // js/review/clarify.js
    const now = await compare(p, ev, ok, "clarify", ["clarify"]);
    ok(/fl-links/.test(now.actionable) && /fl-sim/.test(now.actionable) && /data-fl-line/.test(now["project lines"]) && /sectionId/.test(now["me project"]) && /cl-ctx/.test(now.me) && /cl-person/.test(now.delegate) && /fl-back/.test(now.back) && /fl-zero/.test(now.zero) && /cl-qstatus/.test(now["quick waiting"]), "the checked markup holds links, similar tasks, project lines, sections, contexts, people, an incubated item, Quick mode and inbox zero");
  }, O);
  await T("HT-22", async ({ p, ev, ok }) => { // js/notes/docs-publish-ui.js
    const now = await compare(p, ev, ok, "publish", ["docs-publish-ui"]);
    ok(now.server === "true" && /dxp-alias/.test(now["page live"]) && /danger/.test(now["page confirm"]) && /dxp-mode/.test(now["board new"]) && /dxp-publish/.test(now["page new"]) && /data-act="dxp-open"/.test(now["share project"]) && /dxp-un-id/.test(now["settings list"]) && /dxp-pull/.test(now["settings list"]), "the checked markup holds every state of the Share dialog, the chooser and the published list");
  }, O);
  await T("HT-23", async ({ p, ev, ok }) => { // js/review/agendas.js
    const now = await compare(p, ev, ok, "agendas", ["agendas"]);
    ok(/agd-opts/.test(now["agenda open it1"]) && /agd-due/.test(now.agenda) && /agd-cap"/.test(now.agenda) && /agd-rec/.test(now.agenda) && /agd-min/.test(now.agenda) && /agd-tx/.test(now["agenda minutes"]) && /agd-review/.test(now["agenda review"]) && /agd-tpl-ed/.test(now["templates editor"]) && /agd-start/.test(now.list) && /agd-fin/.test(now.finish) && /agd-ref/.test(now.pick) && /agd-on/.test(now.drawer) && /agd-pick/.test(now["drawer menu"]) && /agd-person/.test(now.people), "the checked markup holds item options, a task reference, a captured item, history with minutes, the Minutes panel and review, the template editor, the dialogs and the drawer and People additions");
  }, O);
  await T("HT-24", async ({ p, ev, ok }) => { // js/notes/docs-org-ui.js
    const now = await compare(p, ev, ok, "docsorg", ["docs-org-ui"]);
    ok(/dxo-vchip on/.test(now["docs list "]) && /dxo-card/.test(now["docs grid "]) && /dxo-gh/.test(now["docs list tag"]) && /dxo-tag/.test(now["docs list "]) && /dxo-bulk "/.test(now["docs selected"]) && /danger/.test(now["docs confirm"]) && /dxo-tagbar/.test(now["tag plain"]) && /dxo-rules/.test(now["coll list"]) && /data-om-coll/.test(now["coll views"]) && /dxo-addtagl/.test(now["folder list"]) && /folder-/.test(now["folder list"]) && /dxo-addm-do/.test(now["add o"]) && /muted/.test(now["add zzz"]) && /dxo-pg-coll-tg/.test(now["page coll"]) && /dxo-pg-folder-do/.test(now["page folder"]), "the checked markup holds saved views, list and grid, groups, tags, the bulk bar, a tag page, a collection with rules and views, a folder, the picker and the page dialogs");
  }, O);
  await T("HT-25", async ({ p, ev, ok }) => { // js/notes/zettel-views.js
    const now = await compare(p, ev, ok, "zk", ["zettel-views"]);
    ok(/zk-tabs/.test(now.zk) && /zk-proc/.test(now["zk-inbox"]) && /zk-src card/.test(now["inbox source"]) && /zk-ggroups/.test(now["graph local"]) && /zk-tree/.test(now["zk-tree"]) && /zk-sec/.test(now["zk-review"]) && /zk-tagtree/.test(now["zk-tags"]) && /zk-omni/.test(now["notes omni"]) && /zk-head/.test(now["page 0"]) && /zk-panel/.test(now["page 0"]) && /zk-srcbox/.test(now["page 1"]) && /zk-unres/.test(now["page 1"]) && /zk-um/.test(now["page 4"]) && /zk-boxlink/.test(now["page plain"]) && /zk-pop-ctx/.test(now["pop ctx"]) && /zk-pick/.test(now["link Lit"]) && /zk-task-do/.test(now.task), "the checked markup holds every tab, the inbox source form, the graph bar and colour groups, the note head and panel, the hover preview and the dialogs");
  }, O);
  await T("HT-26", async ({ p, ev, ok }) => { // js/notes/zettel-more-ui.js
    const now = await compare(p, ev, ok, "zkx", ["zettel-more-ui"]);
    ok(/zkx-tab/.test(now.table) && /zkx-frow/.test(now.table) && /zkx-cards/.test(now.cards) && /zkx-rk/.test(now.reg) && /zkx-entry/.test(now.reg) && /zkx-bars/.test(now.stats) && /zkx-iderr/.test(now.settings) && /zkx-snip/.test(now.css) && /zkx-props/.test(now.props) && /zkx-tools/.test(now.after) && /zkx-props/.test(now.after) && /data-act="zkx-xh"/.test(now.extract) && /zkx-ci/.test(now.compile) && /zkx-bp/.test(now["board Lit"]) && /zkx-fbar/.test(now.focus), "the checked markup holds the table and cards, the register, the statistics, the settings, CSS snippets, properties, the note tools and every dialog");
  }, O);
  await T("HT-27", async ({ p, ev, ok }) => { // js/tasks/template-gallery-categories.js
    const now = await compare(p, ev, ok, "gallery", ["template-gallery-categories"]);
    ok(/w7u-gal-card/.test(now["page all"]) && /w10a-gal-row/.test(now["dialog all"]) && /w10a-gal-none/.test(now["page none"]) && /<span class="chip">Day 14<\/span>/.test(now.preview) && /2 checklist items/.test(now.preview) && /name="anchor"/.test(now.use) && !/name="anchor"/.test(now["use undated"]), "the checked markup holds the cards, the dialog rows, the empty line, the preview with days and steps and both Use dialogs");
  }, O);
  await T("HT-28", async ({ p, ev, ok }) => { // js/notes/zettel-note-tools.js
    const now = await compare(p, ev, ok, "zktools", ["zettel-note-tools"]);
    ok(/w12n-idtools/.test(now["head a"]) && /<progress/.test(now["head a"]) && /w12n-goalb/.test(now["head c"]) && /w12n-oh/.test(now["side a"]) && /No headings/.test(now["side c"]) && /w12n-qi/.test(now.query) && /No notes match/.test(now.query) && /w12n-srcta/.test(now.source) && /w12n-tac-i/.test(now.tags) && /name="goal"/.test(now.goal), "the checked markup holds the note head, the outline, both dialogs, query results, source mode and the tag list");
  }, O);
  await T("HT-29", async ({ p, ev, ok }) => { // js/notes/citations.js
    const now = await compare(p, ev, ok, "cite", ["citations"]);
    ok(/w11s-cite-miss/.test(now.chips) && /w11s-reflist/.test(now.refs) && /w11s-err/.test(now.refs) && /w11s-pop-e/.test(now["pop doe2020"]) && /w11s-err/.test(now["pop nope roe2019"]) && /w11s-aci/.test(now.ac) && /w11s-bibitem/.test(now.bib) && /No results/.test(now["bib none"]) && /No references yet/.test(now["bib empty"]), "the checked markup holds the chips, the References section, both hover cards, the @ list and the bibliography page");
  }, O);
  await T("HT-30", async ({ p, ev, ok }) => { // js/io/import-preview.js
    const now = await compare(p, ev, ok, "import", ["import-preview"]);
    ok(/io-kpi/.test(now.preview) && /data-act="io-dupes"/.test(now.preview) && /io-map/.test(now.preview) && /and 2 more/.test(now.preview) && /io-obs-opt/.test(now.obsidian) && /Nothing to import/.test(now.empty) && /io-err/.test(now.error) && /io-obs-opt/.test(now["error obsidian"]) && /io-prog/.test(now.progress) && /io-undo/.test(now.done), "the checked markup holds the preview with duplicates, mapping, warnings and sample, the Obsidian options, the empty and error dialogs and the progress and result dialogs");
  }, O);
  await T("HT-31", async ({ p, ev, ok }) => { // js/views/smart-list-pages.js (fixture: its earlier name)
    const now = await compare(p, ev, ok, "ttpages", ["todoist-ticktick-pages"]);
    ok(/tt-cd-form/.test(now.countdowns) && /tt-cds/.test(now.countdowns) && !/tt-cds/.test(now["countdowns none"]) && /Delete\?/.test(now["delete confirm"]) && /tt-hwd/.test(now["calendar hx1"]) && /tt-hd /.test(now["calendar hx1"]) && /tt-tile/.test(now["calendar hx2"]) && /name="note"/.test(now["focus note"]) && /tt-resched-go/.test(now.reschedule), "the checked markup holds the countdowns, the delete confirmation, both habit calendars, the focus note and the Reschedule dialog");
  }, O);
  await T("HT-32", async ({ p, ev, ok }) => { // js/taskwarrior/reports-ui.js
    const now = await compare(p, ev, ok, "twr", ["reports-ui"]);
    ok(/twr-table/.test(now.report) && /more-toggle/.test(now.report) && /twr-opts/.test(now["report options"]) && /class="empty"/.test(now["report empty"]) && /<rect /.test(now["history week"]) && /twr-hist/.test(now["history day"]) && /twr-legend/.test(now["history project"]) && /data-op="q"/.test(now["history q"]) && /class="empty"/.test(now["history none"]), "the checked markup holds the report table, its options, the empty states, the charts and the history table");
  }, O);
  await T("HT-33", async ({ p, ev, ok }) => { // js/taskwarrior/timers-and-stats-ui.js
    const now = await compare(p, ev, ok, "tw2", ["timers-and-stats-ui"]);
    ok(/stop-main/.test(now.active) && /class="chip"/.test(now.active) && /· alongside/.test(now.active) && /class="empty"/.test(now["active none"]) && /tw2-kv/.test(now.stats) && /\+ORPHAN/.test(now.udas) && /tw2-ivdel/.test(now["interval change"]) && !/tw2-ivdel/.test(now["interval add"]), "the checked markup holds the timers, today's intervals, the statistics, the orphan values and both interval dialogs");
  }, O);
  await T("HT-35", async ({ p, ev, ok }) => { // js/notes/docs-ai-ui.js
    const now = await compare(p, ev, ok, "dxa", ["docs-ai-ui"]);
    ok(/afa-err/.test(now["describe off"]) && /data-k="board"/.test(now["mind menu"]) && /<section aria-label="2">/.test(now.deck) && /optgroup/.test(now["chat on"]) && /dxa-x/.test(now["chat on"]) && /afa-outside/.test(now["chat on"]) && /afa-err/.test(now["chat off"]) && /role="status"/.test(now["chat busy"]) && /disabled/.test(now["chat busy"]) && /dxa-ins/.test(now.answer) && /role="status"/.test(now.thinking), "the checked markup holds the AI-off dialogs, the mind map menu, the deck, the chat panel in every state and the thinking and answer dialogs");
  }, O);
  await T("HT-36", async ({ p, ev, ok }) => { // js/integrations/plugins-api.js
    const now = await compare(p, ev, ok, "plg", ["plugins-api"]);
    const n = (k, re) => (now[k].match(re) || []).length;
    ok(n("section", /w5b-plg-in card/g) === 5 && /data-rtc-plg="changed"/.test(now.section) && /data-rtc-plg="legacy"/.test(now.section) && /rtc-da/.test(now.section) && /rtc-dr/.test(now.section) && /rtc-sha/.test(now.section) && /disabled/.test(now.section)
      && /btn sm danger/.test(now["section confirm"]) && /btn sm danger/.test(now["section confirm changed"]) && !/w5b-plg-in/.test(now["section empty"])
      && /w5b-plg-from/.test(now["dialog alert"]) && !/<p>/.test(now["dialog alert bare"]) && /data-v="cancel"/.test(now["dialog confirm"]) && /name="value"/.test(now["dialog prompt"])
      && /type="checkbox"/.test(now["dialog form"]) && /<select/.test(now["dialog form"]) && /<textarea/.test(now["dialog form"]) && /type="date"/.test(now["dialog form"]) && /required/.test(now["dialog form"]), "the checked markup holds every kind of shared plug-in, the confirm steps, the line diff and every dialog and field type");
  }, O);
  await T("HT-37", async ({ p, ev, ok }) => { // js/review/flows-data.js
    const now = await compare(p, ev, ok, "fld", ["flows-data"]);
    ok(/flExportText/.test(now["copy box"]) && /fl-err/.test(now["restore bad"]) && /fl-kpis/.test(now.restore) && /restore-merge/.test(now.restore) && /fl-table/.test(now["todoist plan"]) && /and \d+ more/.test(now["todoist plan"]) && /imp-undo/.test(now["todoist applied"]) && /restore-undo/.test(now["restore merged"]) && !/more<\/p>/.test(now["todoist small"]) && /fl-err/.test(now["ticktick error"]) && /csv-map/.test(now["csv mapper"]) && /fl-table/.test(now["csv mapper"]) && now["csv mapper no title"] !== now["csv mapper"], "the checked markup holds the copy box, both restore dialogs, the import plan, its result, an import error and the CSV mapper in two states");
  }, O);
  await T("HT-38", async ({ p, ev, ok }) => { // js/integrations/omniproject.js
    const now = await compare(p, ev, ok, "omni", ["omniproject"]);
    ok(/omni-load/.test(now.idle) && /disabled/.test(now.busy) && /Failed/.test(now["idle message"]) && /omni-connect/.test(now["not connected"]) && !/omni-sync/.test(now["not connected"]) && /data-omni-projects/.test(now.connected) && /data-omni-hook/.test(now.connected) && /omni-ntest/.test(now.connected) && /omni-hook-off/.test(now.connected) && !/omni-ntest/.test(now["connected bare"]), "the checked markup holds every state of the OmniProject section");
  }, O);
  await T("HT-39", async ({ p, ev, ok }) => { // js/tasks/time-tracking-pages.js
    const now = await compare(p, ev, ok, "ttp2", ["time-tracking-pages"]);
    ok(/sp-spark/.test(now.habits) && /sp-streak/.test(now.habits) && /sp-hinfo/.test(now.habits) && /sp-hnote/.test(now.habits) && /<rect /.test(now.habits) && /sp-bcard/.test(now.boards) && /kcard/.test(now.board) && /No matching tasks/.test(now.board) && /sp-pform/.test(now["board editor"]) && /sp-b-del/.test(now["board editor"]) && /name="note"/.test(now.note) && /sp-c-new/.test(now["habits none"]) && /sp-b-preset/.test(now["boards none"]), "the checked markup holds the counters, their sparklines, streaks and notes, the boards, a board, the board editor and the note dialog");
  }, O);
  await T("HT-40", async ({ ev, ok }) => { // js/tasks/time-tracking-pages.js: a counter's unit is escaped
    await ev(SEED_TTP2); await ev(() => Lazy.load("sppages"));
    const h = await ev(() => { const c = S.settings.counters[0]; const u = c.unit; c.unit = `<img src=x onerror="alert(1)">`; try { return LZ_BODY.habits(); } finally { c.unit = u; } });
    ok(!/<img src=x/.test(h) && /of 2 &lt;img src=x/.test(h), "a counter's unit reaches the Habits page as text (it used to go in unescaped)");
  }, O);
  await T("HT-41", async ({ p, ev, ok }) => { // js/integrations/nextcloud.js
    const now = await compare(p, ev, ok, "qnc", ["nextcloud"]);
    ok(/qnc-load/.test(now.idle) && /Failed/.test(now["idle message"]) && /qnc-proj/.test(now.loaded) && /qnc-evproj/.test(now.loaded) && /qnc-bk-now/.test(now.loaded) && /qnc-deck/.test(now.loaded) && /qnc-suites/.test(now.loaded) && /qnc-chat-test/.test(now.loaded) && /callout/.test(now.loaded) && /disabled/.test(now["loaded busy"]) && /noCals|No calendars/.test(now["loaded bare"])
      && /Loading/.test(now["picker loading"]) && /qnc-pick-dir/.test(now.picker) && /qnc-pick-file/.test(now.picker) && /Up one folder/.test(now.picker) && !/Up one folder/.test(now["picker root"]) && /class="callout"/.test(now["picker error"]), "the checked markup holds both accounts with every calendar mode, the chat forms, the checklist, the sign-in wait and the file picker in its three states");
  }, O);
  await T("HT-42", async ({ p, ev, ok }) => { // js/sync/account.js
    const now = await compare(p, ev, ok, "acct", ["account"]);
    ok(/Loading/.test(now.loading) && /acct-signin/.test(now["signed out signin"]) && /acct-signup/.test(now["signed out signup"]) && /acct-forgot/.test(now["signed out forgot"]) && /data-acct-msg/.test(now["signed out message"])
      && /acct-dev-rm/.test(now["signed in"]) && /acct-pk-rm/.test(now["signed in"]) && /acct-org/.test(now["signed in"]) && /acct-buy/.test(now["signed in"]) && /acct-portal/.test(now["signed in"]) && /acct-del-cancel/.test(now["signed in bare"])
      && /name="next"/.test(now["step pass"]) && /danger/.test(now["step del"]) && /acct-pk-add/.test(now["passkey add"]) && /acct-verify/.test(now["link verify"]) && /acct-reset/.test(now["link reset"]) && /acct-accept/.test(now["link invite"])
      && /acct-transfer/.test(now["org owner"]) && /acct-irm/.test(now["org owner"]) && /acct-org-del/.test(now["org owner"]) && !/acct-org-del/.test(now["org admin"]), "the checked markup holds every account view, step, link dialog and both organisation dialogs");
  }, Object.assign({ http: true }, O));
  await T("HT-43", async ({ p, ev, ok }) => { // js/integrations/plugin-packages.js
    const now = await compare(p, ev, ok, "pkg", ["plugin-packages"]);
    ok(/w10i-cat-pick/.test(now.plain) && /w10i-plg-install/.test(now.review) && /data-w10i-sha-ok/.test(now.review) && /px-msg err/.test(now.review) && !/data-w10i-sha-ok/.test(now["review bare"])
      && /chip on/.test(now.catalogue) && /Review update/.test(now.catalogue) && /This catalogue lists no plug-ins/.test(now["catalogue empty"]) && /w10i-idx-load/.test(now["no catalogue"]) && /disabled/.test(now["no catalogue loading"])
      && /w10i-idx-reset/.test(now["catalogue address"]) && /Installed packages/.test(now.plain) && /installed web app/.test(now.artifact), "the checked markup holds the review in each form, the catalogue in each state, the address, the messages and the artifact note");
  }, O);
  await T("HT-44", async ({ p, ev, ok }) => { // js/integrations/workspace.js
    const now = await compare(p, ev, ok, "ws", ["workspace"]);
    ok(/qws-load/.test(now.idle) && /callout/.test(now.artifact) && /qws-connect/.test(now.connect) && /qws-cal-sync/.test(now.connected) && /qws-gmail-now/.test(now.connected) && /qws-subs/.test(now.connected) && /qws-chat-test/.test(now.connected)
      && !/qws-cal-sync/.test(now["connected off"]) && /disabled/.test(now["no push"]) && /<option value="google">/.test(now["link google"]) && /<option value="microsoft">/.test(now["link both"]), "the checked markup holds each state of the section and the link dialog");
  }, O);
  await T("HT-45", async ({ p, ev, ok }) => { // js/ai/chat.js
    const now = await compare(p, ev, ok, "w10a", ["chat"]);
    ok(/w10a-chat-open/.test(now.list) && /aria-current="true"/.test(now["list open"]) && /disabled/.test(now["list busy"]) && /btn sm danger/.test(now["list delete"]) && /w10a-ren/.test(now["list rename"]) && /Renamed/.test(now["list renamed"])
      && /chatsEmpty|saved here/.test(now["list empty"]) && (now.actions.match(/w10a-acts/g) || []).length === 2 && /w10a-ans-regen/.test(now.actions) && !/w10a-acts/.test(now["actions busy"])
      && /w10a-pg-pick/.test(now["to page"]) && / checked/.test(now["mode on"]) && /aib-start/.test(now["library start"]) && /x:aib:file/.test(now["context options"]), "the checked markup holds the saved chats in each state, the answer actions, the dialog, the switch, the start button and the context options");
  }, O);
  await T("HT-46", async ({ p, ev, ok }) => { // js/notes/docs-comments-ui.js
    const now = await compare(p, ev, ok, "dxc", ["docs-comments-ui"]);
    ok(/dxc-det/.test(now.open) && /dxc-at/.test(now.open) && /<a href="https:\/\/ex.test/.test(now.open) && /dxc-reply/.test(now.open) && /dxc-ed/.test(now.editing) && /danger/.test(now.confirm) && /dxc-th on/.test(now.selected)
      && /dxc-new/.test(now.draft) && /Reopen/.test(now.resolved) && /dxc-empty/.test(now["empty open"]) && /dxc-empty/.test(now["empty resolved"]), "the checked markup holds the threads, replies, mentions, links, the edit box, the confirm step, the draft and both tabs");
  }, O);
  await T("HT-47", async ({ p, ev, ok }) => { // js/calendar/external-calendars-ui.js
    const now = await compare(p, ev, ok, "gxf", ["external-calendars-ui"]);
    ok(/gx-note/.test(now.none) && !/gx-feed"/.test(now.none) && /gx-feed-auto/.test(now.feeds) && /gx-cat-show/.test(now.feeds) && /gx-feed-area/.test(now.feeds) && /No areas yet/.test(now["feeds no areas"])
      && /gx-plink-set/.test(now.picker) && /class="muted">\(/.test(now.picker) && !/gx-plink-set/.test(now["picker empty"]), "the checked markup holds the feeds in each form and the picker with and without events");
  }, O);
  await T("HT-48", async ({ p, ev, ok }) => { // js/integrations/plugin-commands.js
    const now = await compare(p, ev, ok, "pcmd", ["plugin-commands"]);
    ok(/w7d-small/.test(now["commands none"]) && now["menu none"] === "" && /ox-plg-run/.test(now.commands) && /ux-rebind/.test(now.commands) && /^<hr>/.test(now.menu) && (now.menu.match(/w7d-plg/g) || []).length === 1
      && /w7d-cat-install/.test(now.catalogue) && /w7d-cat-remove/.test(now["catalogue installed"]) && /update available/.test(now["catalogue installed"]) && /btn sm primary/.test(now["catalogue confirm"]) && /px-msg|Msg/.test(now["catalogue message"]), "the checked markup holds the commands, the task menu entry and the catalogue in each state");
  }, O);
  await T("HT-49", async ({ p, ev, ok }) => { // js/notes/docs-history-ui.js
    const now = await compare(p, ev, ok, "dxh", ["docs-history-ui"]);
    ok(/dxh-day/.test(now.newest) && /chip/.test(now.newest) && /dxh-sum/.test(now.newest) && /data-op="add"/.test(now.older) && /data-op="del"/.test(now["older now"]) && /dxh-tag/.test(now.second) && /Restored from/.test(now.newest)
      && !/<script>x/.test(now.older) && /Empty page/.test(now.empty), "the checked markup holds the version list, the diffs (added, removed, a title change), the restored label and the empty page");
  }, O);
  await T("HT-50", async ({ p, ev, ok }) => { // js/views/filter-builder.js
    const now = await compare(p, ev, ok, "fb", ["filter-builder"]);
    ok(/vx-fb-row/.test(now.empty) && (now.fields.match(/vx-fb-row/g) || []).length === 7 && /vx-fb-j/.test(now["fields any"]) && /optgroup/.test(now.properties) && /type="number" step="any"/.test(now.properties) && /2026-01-01/.test(now["own date"])
      && /vx-note/.test(now.unparsed) && (now.added.match(/vx-fb-row/g) || []).length === (now.unparsed.match(/vx-fb-row/g) || []).length + 1 && /data-vx-fbv/.test(now["view button"]) && /vx-fb-row/.test(now["view builder"]), "the checked markup holds every field, every property condition, the note, added and removed rows and the view builder");
  }, O);
  await T("HT-51", async ({ p, ev, ok }) => { // js/tasks/spv-pages.js
    const now = await compare(p, ev, ok, "spv", ["sp-vikunja-pages"]);
    ok((now.recurring.match(/<tr>/g) || []).length >= 5 && /spv-small/.test(now.recurring) && /class="chip"/.test(now.recurring) && /class="unread"/.test(now.notes) && /spv-note-open/.test(now.notes) && /<b>Gone/.test(now.notes)
      && !/unread/.test(now["notes read"]) && /spv-notes-clear/.test(now.notes) && !/spv-notes-clear/.test(now["notes none"]) && /empty|repeat/i.test(now["recurring none"]), "the checked markup holds the recurring tasks table, the notification history and their empty states");
  }, O);
  await T("HT-52", async ({ p, ev, ok }) => { // js/calendar/subscriptions-ui.js
    const now = await compare(p, ev, ok, "vxs", ["subscriptions-ui"]);
    ok(!/vx-feed"/.test(now.none) && (now.feeds.match(/class="vx-feed"/g) || []).length === 3 && /vx-ics-refresh/.test(now.feeds) && /warnchip/.test(now.feeds) && /2 events/.test(now.feeds) && /vx-ics-file/.test(now.none) && /cal\.test/.test(now.feeds), "the checked markup holds each feed, its events, errors and unreadable rules, and the forms");
  }, O);
  await T("HT-53", async ({ p, ev, ok }) => { // js/calendar/two-way-sync.js
    const now = await compare(p, ev, ok, "cal", ["two-way-sync"]);
    ok(/gx-cal-provider/.test(now.off) && (now.gcal.match(/data-act-change="gx-cal-proj"/g) || []).length >= 2 && /gx-msg/.test(now.google) && /disabled/.test(now.busy) && /disabled/.test(now["outlook off"]) && !/ disabled>/.test(now.gcal)
      && /value="cal&lt;img/.test(now.gcal) && /&lt;img/.test(now.google), "the checked markup holds the provider choice, the calendar ID, the projects, the switches, the message and Sync now");
  }, O);
  await T("HT-54", async ({ p, ev, ok }) => { // js/review/mind-sweep.js
    const now = await compare(p, ev, ok, "sweep", ["mind-sweep"]);
    ok(/fl-prog/.test(now["sweep first"]) && /Call &lt;img/.test(now["sweep typed"]) && /data-v="-1"/.test(now["sweep second"]) && /sweep-finish/.test(now["sweep last"]) && /class="chip"/.test(now["sweep done"])
      && !/sweep-process/.test(now["sweep done empty"]) && /flBdText/.test(now.dump) && (now["dump preview"].match(/data-bd=/g) || []).length === 3 && /List &lt;img/.test(now["dump preview"]) && /qa-preview/.test(now["dump preview one"]),
    "the checked markup holds the sweep's pages, typed lines, the done page and the paste list preview");
  }, O);
  await T("HT-55", async ({ p, ev, ok }) => { // js/integrations/google-tasks-ui.js
    const now = await compare(p, ev, ok, "gt", ["google-tasks-ui"]);
    ok(/gt-lists/.test(now.off) && /gx-note/.test(now["on no lists"]) && (now.lists.match(/data-gt-list=/g) || []).length === 4 && /Work &lt;img/.test(now.lists) && /GT &lt;img/.test(now.lists)
      && / · /.test(now["import errors"]) && /gx-msg/.test(now["import errors"]) && /disabled/.test(now.busy) && /value="import" selected/.test(now["import errors"]),
    "the checked markup holds the lists and their targets, the direction, the switches, the failures, the message and Sync now");
  }, O);
  await T("HT-56", async ({ p, ev, ok }) => { // js/notes/docs-views.js
    const now = await compare(p, ev, ok, "dxv", ["docs-views"]);
    ok(/dxr-peek-open/.test(now.peek) && /Made &lt;img/.test(now.peek) && (now.info.match(/<dt>/g) || []).length >= 10 && /Ann &lt;img/.test(now.info) && (now.journal.match(/btnchip/g) || []).length === 21
      && /dxr-jl/.test(now.journal) && /Edited &lt;img/.test(now.journal) && /data-act="dxr-lv"/.test(now["switch 0"]) && /aria-pressed="true"/.test(now["switch 2"]),
    "the checked markup holds the peek header, the page info, the journal activity and the view switch");
  }, O);
  await T("HT-57", async ({ p, ev, ok }) => { // js/integrations/plugin-runner.js
    const now = await compare(p, ev, ok, "plg", ["plugin-runner"]);
    ok(!/ox-plg-list/.test(now.none) && (now.stopped.match(/class="ox-plg"/g) || []).length === 3 && /Do &lt;img/.test(now.running) && /ox-plg-panel/.test(now.running) && now["panel shown"] !== now["panel hidden"]
      && /danger/.test(now.confirm) && /disabled/.test(now["off with list"]) && /ox-plg-form/.test(now.none), "the checked markup holds each plug-in, its commands, the panel button, the remove confirm and the form");
  }, O);
  await T("HT-58", async ({ p, ev, ok }) => { // js/ai/voice-capture.js
    const now = await compare(p, ev, ok, "voice", ["voice-capture"]);
    ok(/data-k="sttLang"/.test(now.offline) && /data-k="keep" checked/.test(now.offline) && !/data-k="keep" checked/.test(now["offline not kept"]) && /value="whisper &lt;img/.test(now.openai) && /value="de" selected/.test(now.openai)
      && /placeholder="gem &lt;img/.test(now.gemini) && !/sttModel/.test(now.anthropic) && /w10a-small/.test(now["not web"]), "the checked markup holds the engine, the model, the language, keep the recording and each provider's note");
  }, O);
  await T("HT-59", async ({ p, ev, ok }) => { // js/tasks/email-reminders-ui.js
    const now = await compare(p, ev, ok, "mail", ["email-reminders-ui"]);
    ok(/w5d-mail-load/.test(now.unloaded) && /disabled/.test(now.loading) && /value="a&lt;img/.test(now.confirmed) && !/w5d-unconf/.test(now.confirmed) && /w5d-unconf/.test(now.unconfirmed) && /b&lt;img/.test(now.unconfirmed)
      && /c&lt;img/.test(now.pending) && /Sent &lt;img/.test(now.message) && /name="reminders" checked/.test(now.confirmed), "the checked markup holds the address, the switches, the confirm step, the buttons and the message");
  }, O);
  await T("HT-60", async ({ p, ev, ok }) => { // js/integrations/slack.js
    const now = await compare(p, ev, ok, "slack", ["slack"]);
    ok(/w10i-slk-load/.test(now.unloaded) && /disabled/.test(now.loading) && /Broke &lt;img/.test(now.loading) && /w10i-slk-rem" checked/.test(now.reminders) && /w10i-slk-cap-off/.test(now.capture) && !/w10i-slk-cap-off/.test(now.reminders)
      && /data-w10i-slkurl>https:\/\/sync\.test\/v1\/slack\/&lt;img/.test(now["capture url"]) && /Saved &lt;img/.test(now["capture no webhook"]), "the checked markup holds the reminders switch, the capture form, the request URL and the message");
  }, O);
  await T("HT-61", async ({ p, ev, ok }) => { // js/integrations/tracker-sources.js
    const now = await compare(p, ev, ok, "trk", ["tracker-sources"]);
    ok(/w10iUser/.test(now.user) && Object.keys(now).filter(k => /^row/.test(k) && /bwt-form/.test(now[k])).length === 8 && /value="\{title\} &lt;img/.test(now["row 0"]) && /data-proj="Proj &lt;img/.test(now["row 0"])
      && /bug&lt;img/.test(now["row 0"]) && /data-v="s2&lt;img/.test(now["row 1"]), "the checked markup holds the account field and each source's templates, label map and project");
  }, O);
  await T("HT-62", async ({ p, ev, ok }) => { // js/integrations/obsidian-watch.js
    const now = await compare(p, ev, ok, "obs", ["obsidian-watch"]);
    ok(/disabled/.test(now["no folders"]) && !/w5b-obs-opt/.test(now["no folders"]) && /w5b-obs-again/.test(now.permission) && /Vault &lt;img/.test(now.permission) && /w5b-obs-scan/.test(now.watching)
      && /&lt;img/.test(now["last change"]) && /value="folder" selected/.test(now.folder) && /value="#t&lt;img/.test(now.folder) && !/data-k="writeBack" checked/.test(now.folder), "the checked markup holds the vault state, the last change, the options and the buttons");
  }, O);
  await T("HT-63", async ({ p, ev, ok }) => { // js/notes/wikilinks.js
    const now = await compare(p, ev, ok, "wl", ["wikilinks"]);
    ok(/Alpha &lt;img/.test(now["picker alpha"]) && /w11n-lp-create/.test(now["picker none"]) && /w11n-lp-heading/.test(now["picker headings"]) && /style="--l:1">#<\/span><span class="w11n-lp-t">Head /.test(now["picker headings"]) && /w11n-lp-block/.test(now["picker blocks"])
      && /disabled/.test(now["picker unknown page"]) && /w11n-lp-f/.test(now["picker empty"]) && (now.aliases.match(/w11n-al-chip/g) || []).length === 3 && /data-v="p1&lt;img/.test(now.aliases) && !/w11n-al-chip/.test(now["aliases none"]),
    "the checked markup holds the picker's pages, Create, headings, blocks and notices, and the aliases row");
  }, O);
  await T("HT-64", async ({ p, ev, ok }) => { // js/projects/activity-log-ui.js
    const now = await compare(p, ev, ok, "act", ["activity-log-ui"]);
    ok((now.all.match(/class="group"/g) || []).length >= 2 && /Task &lt;img/.test(now.all) && /Old &lt;img/.test(now.all) && /Ann &lt;img/.test(now.all) && /ox-act-proj/.test(now.all) && /<span class="ox-act-name">Gone/.test(now.deleted)
      && /Note &lt;img/.test(now.comments) && /more-toggle/.test(now.older) && /class="empty"/.test(now.empty) && /Act &lt;img/.test(now.project), "the checked markup holds the filters, each day's events, their tasks, projects and people, Show older and the empty feed");
  }, O);
  await T("HT-65", async ({ p, ev, ok }) => { // js/ai/ramble.js
    const now = await compare(p, ev, ok, "rb", ["ramble"]);
    ok(/w9a-rb-start/.test(now.idle) && /Broke &lt;img/.test(now.error) && /0:05/.test(now.recording) && /data-w13c-tx/.test(now.transcribing) && !/data-w13c-tx/.test(now.extracting)
      && /I said &lt;img/.test(now.review) && (now.review.match(/data-w9a-rb=/g) || []).length === 3 && /Ramble &lt;img/.test(now.review) && /w9a-rb-add/.test(now.review) && !/w9a-rb-add/.test(now["review none"]) && /w9aRambleBtn/.test(now.button),
    "the checked markup holds each state, the transcript, the tasks with their dates and projects, and the Ramble button");
  }, O);
  await T("HT-66", async ({ p, ev, ok }) => { // js/views/views-pages.js
    const now = await compare(p, ev, ok, "vp", ["views-pages"]);
    ok(/Done &lt;img/.test(now["history done"]) && /Older &lt;img/.test(now["history ungrouped"]) && /hist-restore/.test(now["history archived"]) && /Skip &lt;img/.test(now["history archived"]) && /Old &lt;img/.test(now["history projects"]) && /hist-ptrash|proj-reactivate/.test(now["history projects"])
      && /Gone &lt;img/.test(now["trash tasks"]) && /picked/.test(now["trash picked tasks"]) && /Binned &lt;img/.test(now["trash projects"]) && /picked/.test(now["trash picked projects"]) && /class="week"/.test(now.progress)
      && /class="empty"/.test(now["empty history done"]) && /class="empty"/.test(now["empty trash projects"]),
    "the checked markup holds each History and Trash tab with its rows, picked rows, the Progress page and the empty pages");
  }, O);
  await T("HT-67", async ({ p, ev, ok }) => { // js/taskwarrior/shortcuts.js
    // A slot number from synced settings used to go into its attributes as it was; it is escaped now.
    await ev(() => { S.settings.featTaskwarrior = true; return Lazy.load("taskwarrior"); }); // before the fixture replaces TW4U
    await ev(() => Lazy.load("editor")); // its files add palette commands, which the section lists: loaded now, not by the idle load between the two renderings
    const bad = await ev(() => { const keep = S.settings.userShortcuts; S.settings.userShortcuts = { slots: [{ n: '1"><img src=x onerror=alert(1)>', name: "", target: "" }], scripts: [] };
      try { return TW4U.html(); } finally { S.settings.userShortcuts = keep; } });
    ok(!/<img/.test(bad) && /data-n="1&quot;&gt;&lt;img/.test(bad), "a slot number with markup is escaped in the shortcuts section");
    const now = await compare(p, ev, ok, "usc", ["shortcuts"]);
    ok((now.full.match(/class="tw4u-row"/g) || []).length === 4 && /value="Two &lt;img/.test(now.full) && /warnchip/.test(now.full) && /Call &lt;img/.test(now.full) && /@phone &lt;img/.test(now.full) && /<optgroup/.test(now.full)
      && /selected>/.test(now.full) && /data-v="usc\.3"/.test(now.recording) && /Nothing bound yet|tw4u-small/.test(now.none) && !/class="tw4u-row"/.test(now.none) && /data-op="add" disabled/.test(now.nine),
    "the checked markup holds the slots, their targets, the key clash, the scripts, the key being recorded and the empty list");
  }, O);
  await T("HT-68", async ({ p, ev, ok }) => { // js/views/reports.js
    const now = await compare(p, ev, ok, "rpt", ["reports"]);
    ok((now.metrics30.match(/class="vx-pt"/g) || []).length >= 20 && /<svg/.test(now.metrics30) && /<td>/.test(now.metrics7) && /colspan="3"/.test(now["metrics none"]) && !/class="vx-pt"/.test(now["metrics none"])
      && /Won &lt;img/.test(now["summary week"]) && /Note &lt;img/.test(now["summary options"]) && /Open &lt;img/.test(now["summary options"]) && /type="date"/.test(now["summary custom"]) && /value="2026-01-01&quot;&gt;/.test(now["summary custom"])
      && /vx-share-summary/.test(now.share) && /vx-celebrate-set/.test(now.celebrate),
    "the checked markup holds the charts and their tables, the Summary page with its tasks, options and custom dates, and the worklog and Finish day buttons");
  }, O);
  await T("HT-69", async ({ p, ev, ok }) => { // js/tasks/planning-pages.js
    const now = await compare(p, ev, ok, "pn", ["planning-pages"]);
    ok((now["forecast today"].match(/class="fc-day /g) || []).length >= 8 && /Today &lt;img/.test(now["forecast today"]) && /Late &lt;img/.test(now["forecast past"]) && /Plan &lt;img/.test(now["forecast tomorrow"])
      && /Area &lt;img/.test(now.outline) && /Sec &lt;img/.test(now.outline) && /Sub &lt;img/.test(now.outline) && /warnchip/.test(now.outline) && /Single actions/.test(now.outline) && /class="empty"/.test(now["outline none"])
      && (now.outline.match(/ol-proj/g) || []).length > (now["outline closed"].match(/ol-proj/g) || []).length - 1,
    "the checked markup holds the day strip, each day's groups, the outline's areas, sections, sub-projects, chips and single actions, and the empty pages");
  }, O);
  await T("HT-70", async ({ p, ev, ok }) => { // js/projects/project-gantt.js
    const now = await compare(p, ev, ok, "gt", ["project-gantt"]);
    ok(/Bar &lt;img/.test(now.gantt) && /g-sum/.test(now.gantt) && /g-arrow precedes/.test(now.gantt) && /g-off r/.test(now.gantt) && /Undated &lt;img/.test(now.gantt) && /g-pbar/.test(now.gantt) && /g-rs/.test(now.gantt)
      && !/g-rs/.test(now["gantt read-only"]) && !/Kid &lt;img/.test(now["gantt closed"]) && !/Undated &lt;img/.test(now["gantt no undated"]) && /No dated tasks/.test(now["gantt empty"])
      && /Other &lt;img/.test(now["timeline day"]) && /Loose &lt;img/.test(now["timeline week"]) && /tl-wk/.test(now["timeline week"]) && /class="empty"/.test(now["timeline empty"]),
    "the checked markup holds the bars, the summary bar, arrows, off-screen markers, the undated list, the closed group, and the Timeline at each zoom and empty");
  }, O);
  await T("HT-71", async ({ p, ev, ok }) => { // js/notes/citation-styles.js
    const now = await compare(p, ev, ok, "csl", ["citation-styles"]);
    ok(/value="apa" selected/.test(now["plain apa"]) && /data-ix-skip/.test(now["plain chicago"]) && /w12n-csl-loc-del/.test(now.locale) && /de&lt;img/.test(now.locale) && /\?/.test(now["locale no lang"])
      && /Style &lt;img/.test(now.styles) && /data-v="csl:a&lt;img/.test(now.styles) && /<span>csl:b<\/span>/.test(now.styles) && !/w12n-csl-list/.test(now["plain apa"]) && !/w12n-csl-loc-del/.test(now["styles no locale"]),
    "the checked markup holds the style picker, the locale line with and without a file, and the loaded styles");
  }, O);
  await T("HT-72", async ({ p, ev, ok }) => { // js/ai/copilot.js
    const now = await compare(p, ev, ok, "cop", ["copilot"]);
    ok(/w9a-cop-go/.test(now.ready) && /w9a-small/.test(now.thinking) && !/w9a-cop-go/.test(now.thinking) && /data-v="ph&lt;img/.test(now.all) && /data-v="err&lt;img/.test(now.all) && /data-k="estimate" data-v="15"/.test(now.all)
      && (now.tags.match(/w9a-sugg/g) || []).length === 1 && /data-k="estimate"/.test(now.estimate) && /w9a-small/.test(now.none) && /w9a-small/.test(now.error) && /w9a-small/.test(now.rate) && now.error !== now.rate && !/w9a-sugg/.test(now["already has"]),
    "the checked markup holds the ready, thinking, suggested, nothing to add, error and too many requests states");
  }, O);
  await T("HT-73", async ({ p, ev, ok }) => { // js/calendar/holidays.js, js/calendar/week-numbers.js
    const now = await compare(p, ev, ok, "calx", ["holidays", "week-numbers"]);
    ok(/w6u-hol/.test(now["all iso"]) && /w6u-lunar/.test(now["all iso"]) && /w7u-wk-m/.test(now["all iso"]) && /w7u-wk-g/.test(now["all iso"]) && /w7u-wk-a/.test(now["all iso"]) && !/w7u-wknum/.test(now["holidays only"]) && !/w6u-lunar/.test(now["holidays only"])
      && !/w6u-hol/.test(now["lunar only"]) && /value="locale" selected/.test(now["weeks locale"]) && /checked/.test(now["settings all"]) && now["settings all"] !== now["settings no country"],
    "the checked markup holds the holiday, lunar and week number marks in each kind of cell, and both Settings sections");
  }, O);
  await T("HT-74", async ({ p, ev, ok }) => { // js/notes/docs-code-blocks.js
    const now = await compare(p, ev, ok, "code", ["docs-code-blocks"]);
    ok((now["defaults false false"].match(/dxr-pvbtn/g) || []).length === 1 && /data-v="wrap"/.test(now["defaults false false"]) && /dxr-gut/.test(now["defaults true false"]) && !/dxr-gut/.test(now["defaults false true"])
      && /dxr-wrap/.test(now["own false true"]) && /aria-pressed="true"/.test(now["own true true"]) && /dxr-ln/.test(now.mixed) && /dxr-wrap/.test(now.mixed),
    "the checked markup holds the bar's buttons, the HTML preview button, the gutter and the line number and wrap classes");
  }, O);
  await T("HT-75", async ({ p, ev, ok }) => { // js/notes/pages-view.js
    const now = await compare(p, ev, ok, "pv", ["pages-view"]);
    const m = now["page main"];
    ok(/afp-crumb/.test(m) && /<span class="muted">\/<\/span>/.test(now["page kid"]) && /afp-card gone/.test(m) && /afp-toc-l2/.test(m) && /afp-embed card/.test(m) && /afp-cal-t/.test(m) && /afp-small">\+2</.test(m) && /afp-embed gone/.test(m) && /afp-kids/.test(m) && /afp-back/.test(m)
      && /afp-cover"/.test(now["page cover"]) && /href="https:\/\/unsplash.com\?utm_source/.test(now["page bad credit"]) && /href="https:\/\/unsplash.com\/@bo\?utm_source/.test(now["page good credit"]) && /Ann &lt;img/.test(now["page bad credit"])
      && /readonly/.test(now["page locked"]) && /afp-full/.test(now["page full fav"]) && /afp-trash-banner/.test(now["page trash"]) && /htpv-head">pages/.test(now["page extras"]) && /htpv-extra/.test(now["page extras"]) && /htpv-head">tasks/.test(now["task extras"])
      && /afp-chips"><span class="chip">/.test(now["task one"]) && /aria-haspopup="dialog"/.test(m) && /data-act="htpv-act"/.test(now["more plugin"]) && /Plugin &lt;img/.test(now["more plugin"]) && !/afp-turn"/.test(now["more locked"]) && !/afp-trash"/.test(now["more trash"])
      && /padding-left:26px/.test(now.move) && !/padding-left:26px/.test(now["move top"]) && /afp-turn-b/.test(now.turn) && /afp-pick-new/.test(now["picker searched"]) && !/afp-pick-new/.test(now.picker) && /afp-view-add/.test(now["view own"]) && /data-i=""/.test(now["icon set"]) && !/data-i=""/.test(now.icon)
      && /data-k=""/.test(now["cover set"]) && /afp-cy/.test(now["cover pos"]) && /afp-import-files/.test(now.import) && now.import !== now["import here"] && now["page other month"] !== m,
    "the checked markup holds the crumbs, each kind of block, the calendar, sub-pages, backlinks, covers and credits, the locked, Trash and full width pages, the extras, task pages and every dialog");
  }, O);
  await T("HT-76", async ({ p, ev, ok }) => { // js/projects/project-pages-ui.js (the Projects page and the headers)
    const now = await compare(p, ev, ok, "pjx", ["project-pages-ui"]);
    const a = now["index active "];
    ok(/pjl-next/.test(a) && /m-over/.test(a) && /pjl-grip/.test(a) && /tog focus on/.test(a) && /m-label/.test(a) && /data-pjl-area="ar2"/.test(a) && /data-pjl-group=""/.test(a) && /pjl-tags/.test(a) && /pjl-progwrap"><span class="pj-prog/.test(a)
      && /st-cancelled/.test(now["index archived "]) && /st-completed/.test(now["index archived "]) && !/pjl-grip/.test(now["index archived "]) && /No projects here/.test(now["index someday "]) && !/No projects here/.test(a) && !/data-pjl-area="ar2"/.test(now["index searched folded"]) && /value="Find &lt;img/.test(now["index searched folded"])
      && /pj-ident/.test(now.head) && /pj-fav/.test(now.head) && /pj-tagchip/.test(now.head) && /pj-notes"><[a-z]/.test(now.head) && /pj-prog/.test(now.head) && /pj-tablist/.test(now.head) && /data-route="project-/.test(now["head child"])
      && /pj-pop/.test(now["head menu"]) && /data-parent=/.test(now["head menu"]) && /pj-unarchive|pj-reactivate/.test(now["head menu archived"]) && /pj-confirm/.test(now["head complete"])
      && /<br>/.test(now.filter) && /pj-ficon/.test(now.filter) && /disabled/.test(now["filter home"]) && /btn danger/.test(now["filter home"])
      && /pj-secgrip/.test(now["list plain"]) && /pj-secflow/.test(now["list plain"]) && /pj-refs/.test(now["list plain"]) && /Shared ref/.test(now["list plain"]) && /pj-sortrow/.test(now["list sort menu"]) && /pj-inline/.test(now["list renaming"]) && /pj-sec-del"/.test(now["list delete section"])
      && /pj-secaddform/.test(now["list adding"]) && now["list folded"] !== now["list plain"] && now["list by title"] !== now["list plain"] && /banner/.test(now["list bad filter"]) && /No tasks yet/.test(now["list empty"]) && /No views/.test(now["list no view"]) && !/pj-secgrip/.test(now["list archived"]) && /data-ok="filter"/.test(now["list filter"])
      && /kb-card/.test(now["board plain"]) && /<em>Untitled<\/em>/.test(now["board plain"]) && /kb-ref">LV-7/.test(now["board plain"]) && /m-over/.test(now["board plain"]) && /prio /.test(now["board plain"]) && /--tc:/.test(now["board plain"]) && /kb-role/.test(now["board plain"]) && /is-full/.test(now["board limits"]) && /kb-col collapsed/.test(now["board limits"])
      && /htpj-bm">project/.test(now["board menu"]) && /pj-limit/.test(now["board menu"]) && /pj-b-del"/.test(now["board delete column"]) && /can't be deleted/.test(now["board last column"]) && /pj-inline/.test(now["board renaming"]) && /kb-secs/.test(now["board sections"]) && /pj-kbsrc/.test(now["board sections"])
      && !/kb-new/.test(now["board archived"]) && /class="dot"/.test(now["board filter"]) && /<th /.test(now["table plain"]) && /pj-colpick/.test(now["table columns"]) && /, then /.test(now["table columns"]) && /<sub>2/.test(now["table columns"]) && /tb-arrow/.test(now["table one sort"]) && /No tasks to show/.test(now["table empty"]) && !/pj-add-row/.test(now["table archived"])
      && /pj-vrow/.test(now["dialog views"]) && /pj-err">[^<]/.test(now["dialog views"]) && /data-act="pj-v-del"[^>]*title="Delete view"/.test(now["dialog views"]) && /pj-vrow/.test(now["dialog views filter"]) && /pj-swatches/.test(now["dialog new project"]) && /pj-sw-area/.test(now["dialog new project"]) && /value="ar1" selected/.test(now["dialog new project in area"])
      && /value="Alpha &lt;img/.test(now["dialog edit project"]) && /<textarea[^>]*>Notes/.test(now["dialog edit project"]) && /value="__area" checked/.test(now["dialog edit project area colour"]) && /pj-arealist/.test(now["dialog new area"]) && /pj-area-del/.test(now["dialog edit area"]) && /Confirm: delete area/.test(now["dialog area delete confirm"])
      && /pj-ok/.test(now["dialog new filter"]) && /pj-f-del-m/.test(now["dialog edit filter"]) && /pj-err/.test(now["dialog filter bad query"]) && /Enter a query/.test(now["dialog filter empty query"]),
    "the checked markup holds the rows, tags, areas, search and empty states, and each header with its menu and confirms");
  }, O);
  await T("HT-77", async ({ p, ev, ok }) => { // js/ai/ai-writer.js
    const now = await compare(p, ev, ok, "aiw", ["ai-writer"]);
    const w = k => now["writer " + k], pc = k => now["picture " + k];
    ok(/afaAsk/.test(w("idle")) && /afaTone/.test(w("idle")) && /afa-busy/.test(w("thinking")) && /afa-err/.test(w("error")) && /afa-items/.test(w("items")) && /value="project"/.test(w("items")) && /<span class="chip">2026-01-02/.test(w("items"))
      && !/value="project"/.test(w("items loose")) && !/afa-items/.test(w("no items")) && /afa-img-insert/.test(w("picture")) && /afa-replace/.test(w("answer")) && !/afa-replace/.test(w("answer continue")) && /afa-insert/.test(w("answer continue"))
      && w("answer selection") !== w("answer") && /afa-copy/.test(w("answer copy")) && /data-rtc-remote-img/.test(w("answer remote image")) && /afa-outside/.test(w("outside")) && /afa-off/.test(w("unavailable")) && /data-v="image"/.test(w("web images"))
      && /aimg-src/.test(pc("restyle")) && /role="radio"/.test(pc("restyle")) && /afa-busy/.test(pc("restyle thinking")) && /afa-err/.test(pc("restyle error")) && /data-v="replace"/.test(pc("restyle result")) && !/aimg-src/.test(pc("new")) && /data-aimg="host"/.test(pc("host"))
      && /data-k="imageModel"/.test(now["settings openai"]) && /afa-key-clear|keyNote|afaKey/.test(now["settings openai"]) && /data-k="baseUrl"/.test(now["settings anthropic"]) && !/data-k="imageModel"/.test(now["settings anthropic"]) && !/data-k="baseUrl"/.test(now["settings off"])
      && /afa-stt/.test(now["meeting web"]) && /afa-off/.test(now["meeting off"]) && (!now["field value"] || (/afa-field" title/.test(now["field value"]) && /afa-field muted/.test(now["field empty"]) && /data-afa-fill/.test(now["field edit"]) && /value="French" selected/.test(now["field language"])))
      && /afa-msg assistant muted/.test(now["chat thinking"]) && (now["chat answer"].match(/afa-cite/g) || []).length >= 2 && /afa-err/.test(now["chat error"]) && /btnchip on/.test(now["chat sources"]) && /afa-off/.test(now["chat unavailable"])
      && /data-act="afa-ov"/.test(now["overview ask"]) && /muted/.test(now["overview thinking"]) && /afa-cite/.test(now["overview answer"]) && /afa-err/.test(now["overview error"]) && /afa-ov card/.test(now["overview unavailable"]) && now["overview unavailable"] !== now["overview ask"],
    "the checked markup holds each writer and picture state, the three Settings forms, meeting notes, the AI fields, each chat state and the search overview");
  }, O);
  await T("HT-78", async ({ p, ev, ok }) => { // js/plane/dashboards.js
    const now = await compare(p, ev, ok, "pld", ["dashboards"]);
    ok(/pld-new/.test(now.list) && /pld-open/.test(now.list) && /btn sm danger/.test(now["list confirm"]) && /pld-grid/.test(now["dash view"]) && !/pld-tools/.test(now["dash view"])
      && /pld-tools/.test(now["dash edit"]) && /pld-rz/.test(now["dash edit"]) && /data-form="pld-ren"/.test(now["dash edit"]) && /<option value="links">/.test(now["dash edit"])
      && !/pld-grid/.test(now["empty view"]) && /data-form="pld-ren"/.test(now["empty edit"]) && /muted/.test(now.gone) && now.gone !== now["empty view"]
      && /pld-stats/.test(now["work assigned"]) && /plr-bars/.test(now["work assigned"]) && /pld-wk/.test(now["work assigned"]) && /pld-who/.test(now["work assigned"]) && /class="n"/.test(now["work assigned"])
      && /pld-act/.test(now["work activity"]) && now["work created"] !== now["work subscribed"] && /selected/.test(now["work of assigned"]) && /pld-act/.test(now["work of activity"])
      && /pl-small/.test(now["work no name"]),
    "the checked markup holds the list and its confirm, each dashboard state and the Your work page on each tab, for you and another assignee");
  }, O);
  await T("HT-79", async ({ p, ev, ok }) => { // js/objects/objects-ui.js
    const now = await compare(p, ev, ok, "omui", ["objects-ui"]);
    const ed = k => now["editor " + k + " set"];
    ok(/om-filepick/.test(ed("files")) && /data-act="om-file-dl"/.test(ed("files")) && /href="#" data-act="nav" data-route="file-att1"/.test(ed("files")) && /target="_blank"/.test(ed("files"))
      && /datetime-local/.test(ed("dtime")) && /data-route="date-2026-11-20"/.test(ed("date")) && /om-urled/.test(ed("url")) && /checked/.test(ed("check")) && /selected/.test(ed("select")) && /afd-mopt/.test(ed("multi"))
      && /om-objchip/.test(ed("obj")) && /om-ro/.test(ed("by")) && /om-ro/.test(ed("list")) && /om-plist/.test(now.panel) && now["panel gone"] === "" && /om-objhit/.test(now["hits Link"]) && /data-file="att1"/.test(now["hits Doc"])
      && /om-small/.test(now["hits zzz"]) && now["hits none"] === "" && /om-featv/.test(now.featured) && /muted">—/.test(now["featured empty"]) && /Ann &lt;img/.test(now["editor by set"]) && !/om-featv/.test(now["featured locked"]) && /om-featv on/.test(now["featured editor"] || "")
      && /om-tp /.test(now["dialog type"]) && /om-ap/.test(now["dialog add property"]) && /om-nt/.test(now["dialog new type"]) && /om-no/.test(now["dialog new object"]) && /om-optrow/.test(now["dialog property select"])
      && /om-pm-types/.test(now["dialog property obj"]) && /om-pm-time/.test(now["dialog property dtime"]) && /om-pm-del/.test(now["dialog property unused"]) && /om-w-add/.test(now["dialog widget"]) && /om-wout/.test(now["dialog layout"])
      && /om-rel-go/.test(now["dialog related"]) && /om-feat/.test(now["dialog featured"]) && /om-feats/.test(now["dialog featured"]) && !/om-feats/.test(now["dialog featured type"]) && /om-del-objs/.test(now["dialog delete type"])
      && /om-trow2/.test(now["library library-types"]) && /om-prow2/.test(now["library library-props"]) && /om-thead/.test(now["type custom"]) && /om-tplc/.test(now["type custom"]) && /om-tprop/.test(now["type custom"])
      && /disabled/.test(now["type project"]) && /om-small/.test(now["type bugT"]) && now["type nope"] === "",
    "the checked markup holds every editor, the panel, the object search, the featured lines, every dialog, the Library tabs and each kind of type page");
  }, O);
  await T("HT-80", async ({ p, ev, ok }) => { // js/objects/objects-views.js
    const now = await compare(p, ev, ok, "omv", ["objects-views"]);
    const v = k => now["view " + k];
    ok(/om-grid/.test(v("g1")) && /om-vset" open/.test(v("g1")) && /aria-current="true"/.test(v("g1")) && /om-crow/.test(v("g2")) && /type="date"/.test(v("g2")) && /type="number"/.test(v("g2"))
      && /No objects here yet|om-grid/.test(v("g3")) && /om-lrow/.test(v("l1")) && /om-pchip/.test(v("l1")) && /muted/.test(v("l2")) && /om-cover" style="background-image:url\(&quot;data/.test(v("ga")) && /om-board/.test(v("k1")) && /pl-dot/.test(v("k2"))
      && /om-col/.test(v("k3")) && /om-calg/.test(v("c1")) && /om-calt/.test(v("c1")) && /om-tlbar/.test(v("t1")) && !/om-tlbar/.test(v("t2")) && /om-gview/.test(v("gr")) && /om-views/.test(v("plane type")) && v("gone") === ""
      && /om-tfilter/.test(now["lib objects"]) && /checked/.test(now["lib objects filtered"]) && /om-s-any/.test(now.query) && /om-views/.test(now.query) && now["query gone"] === "" && /om-views/.test(now.collection)
      && /om-modal-props/.test(now["cell dialog multi"]) && /om-inl/.test(now["cell inline title"]) && /datetime-local/.test(now["cell inline date"]) && /type="number"/.test(now["cell inline number"]),
    "the checked markup holds each view kind with its settings and filter rows, the Library objects tab, a query, a collection, the cell dialog and the inline editors");
  }, O);
  await T("HT-81", async ({ p, ev, ok }) => { // js/objects/objects-dates.js, objects-graph.js
    const now = await compare(p, ev, ok, "omdg", ["objects-dates", "objects-graph"]);
    ok(/om-dnav/.test(now["day today"]) && /om-md on/.test(now["day today"]) && /data-route="page-/.test(now["day today"]) && /om-sec/.test(now["day due"]) && /class="row"/.test(now["day due"])
      && /muted">Nothing/.test(now["day empty"]) && /w11n-day-/.test(now["day empty"]) && /<span><\/span>/.test(now["day month start"]) && /data-route="page-/.test(now["day daily note"])
      && /om-gbar/.test(now["graph bar"]) && /zk-g-depth/.test(now["graph bar local"]) && /☐/.test(now["graph bar local"]) && /om-g-all/.test(now["graph bar view"]) && !/zk-g-depth/.test(now["graph bar gone"]),
    "the checked markup holds each day page and each state of the graph bar");
  }, O);
  await T("HT-82", async ({ p, ev, ok }) => { // js/integrations/jira-omni.js
    const now = await compare(p, ev, ok, "jira", ["jira-omni"]);
    ok(/jira-close/.test(now["drawer j"]) && /int-st indeterminate/.test(now["drawer j"]) && /target="_blank"/.test(now["drawer j"]) && !/jira-close/.test(now["drawer d"]) && /mono int-key">ABC-2/.test(now["drawer d"])
      && /OpenProject/.test(now["drawer o"]) && /href=/.test(now["drawer o"]) && !/href=/.test(now["drawer n"]) && /jira-new/.test(now["drawer t"]) && now["drawer none"] === ""
      && /int-msg err/.test(now["drawer message"]) && /int-msg ok/.test(now["drawer plain message"]) && /disabled/.test(now["drawer busy"]) && /Working with Jira/.test(now["drawer busy"])
      && /int-jql/.test(now.page) && /jira-jql-reset/.test(now.page) && /int-stats/.test(now["page result"]) && /jira-use-remote/.test(now["page result"]) && !/int-conf/.test(now["page result clean"])
      && /jira-site/.test(now["page pickers"]) && /checked/.test(now["page pickers"]) && /selected/.test(now["page pickers"]) && /role="status"/.test(now["page message"]) && /Not connected/.test(now["page not connected"])
      && now["drawer plain not connected"] === "" && /Connect Jira on the Jira page/.test(now["drawer not connected"]) && !/jira-jql-reset/.test(now["page default search"])
      && /int-file/.test(now.settings) && /Undo import/.test(now["settings last"]) && /Export 1 selected/.test(now["settings last"]) && /data-form="jira-create"/.test(now["dialog create"])
      && /<option>Bug &lt;img/.test(now["issue types"]) && /int-wrap/.test(now["dialog integrations"]) && /int-chips/.test(now["dialog preview"]) && /int-warn/.test(now["dialog preview"]) && /int-sample/.test(now["dialog preview"])
      && /int-msg err/.test(now["dialog preview error"]) && /disabled/.test(now["dialog preview empty"]) && /jira-trans/.test(now["dialog transitions"]) && /<button>/.test(now.toast),
    "the checked markup holds the drawer sections, the Jira page in each state, Settings, every dialog, the issue-type list and the toast");
  }, O);
  await T("HT-83", async ({ p, ev, ok }) => { // js/tasks/time-tracking-ui.js
    const now = await compare(p, ev, ok, "ttui", ["time-tracking-ui"]);
    ok(/sp-fd-grid/.test(now["day review"]) && /sp-cdot/.test(now["day review"]) && /sp-table/.test(now["day review"]) && /class='muted'>No tag/.test(now["day review"]) && /sp-hl/.test(now["day review"])
      && /value="09:05"/.test(now["day review"]) && /seg/.test(now["day evaluate"]) && /class="on"/.test(now["day evaluate"]) && /spReflect/.test(now["day evaluate"]) && /sp-fd-add/.test(now["day plan"])
      && /sp-fd-move/.test(now["day plan"]) && /sp-days/.test(now["week plan"]) && /sp-fd-day/.test(now["week plan"]) && /sp-fd-offer/.test(now["day offer"]) && !/sp-fd-offer/.test(now["day review"])
      && !/sp-cdot/.test(now["day no counters"]) && /sp-wl-day/.test(now.worklog) && /<details class="sp-wl" open>/.test(now.worklog) && /sp-wl-restore/.test(now["worklog all open"])
      && /<input class="ctl sm"/.test(now["worklog editing"]) && /sp-ex-grid/.test(now["export csv"]) && /btnchip on/.test(now["export text"]) && /class="mono">2</.test(now["export text"])
      && /sp-set/.test(now.settings) && /checked/.test(now.settings) && /type="time"/.test(now.settings),
    "the checked markup holds each Finish day tab, Finish week's plan, the offer, the Worklog closed, open and editing, the export dialog both ways and the settings");
  }, O);
  await T("HT-84", async ({ p, ev, ok }) => { // js/plane/importers.js
    const now = await compare(p, ev, ok, "pli", ["importers"]);
    ok(Object.values(now).every(h => /pli-wiz/.test(h) && (h.match(/pli-step/g) || []).length === 5) && /selected/.test(now["jira csv"]) && /data-k="label"/.test(now["jira csv"]) && /data-k="user"/.test(now["jira csv"])
      && /muted/.test(now["jira one"]) && /Import from Linear/.test(now["linear json"]) && /Import from Asana/.test(now["asana csv"]) && /<option value="Hal &lt;img/.test(now["people list"]),
    "the checked markup holds the five steps for each tool and format, with and without labels and people");
  }, O);
  await T("HT-85", async ({ p, ev, ok }) => { // js/tasks/drawer-ui.js
    const now = await compare(p, ev, ok, "drw", ["drawer-ui"]);
    const f = now.full;
    ok(/d-top/.test(f) && /copy-ident/.test(f) && /d-datecol/.test(f) && /qdates/.test(f) && /title="/.test(f) && /rec-day/.test(f) && /rem-row/.test(f) && /needs a timed|before/.test(f) && /rel-row/.test(f)
      && /md-notes/.test(f) && /data-act="nav" data-route="project-/.test(f) && /disabled/.test(f) && /mono">1\/2/.test(f) && /href="https:/.test(f) && /<img src="/.test(f) && /class="sz"/.test(f)
      && /cmt-edited/.test(f) && /cmt-body/.test(f) && /class="activity"/.test(f) && /<b>/.test(f) && /d-done-at|d-foot/.test(f) && /d-notes/.test(now["full notes edit"]) && /class="menu"/.test(now.menu)
      && /d-done-edit/.test(now["menu done"]) && /d-restore/.test(now["menu trash"]) && /d-done-at/.test(now["done editing"]) && /d-backdate/.test(now.backdate) && /read-only/.test(now["read-only project"])
      && /d-archived/.test(now.archived) && /inert/.test(now.archived) && /d-area/.test(now.loose) && /somedaySection/.test(now.loose) && /rec-mdays/.test(now["repeat done"]) && /rec-nth-n/.test(now["repeat nth"])
      && /dsec-sum/.test(now.closed) && !/dsec-b/.test(now.closed) && /d-cmt-edit/.test(now["comment editing"]) && /act-filter/.test(now["activity all"]) && /rel-add/.test(now["relation search"])
      && /lp-q/.test(now["link picker"]) && /lp-pick/.test(now["link picker search"] || ""),
    "the checked markup holds every field and editor, the menu, the banners, each repeat shape, closed sections, a comment being edited, the activity and the Link a task dialog");
    const kind = await ev(() => { const t = Object.values(S.tasks).find(x => /^Full /.test(x.title)), keep = t.relations; t.relations = [{ kind: '<img src=x onerror="alert(1)">', taskId: keep[0].taskId }]; S.openId = t.id; drawTask(t, $("#drawer")); const h = $("#drawer").innerHTML; t.relations = keep; return h; });
    ok(!/<img src=x/.test(kind) && /&lt;img src=x/.test(kind), "an unknown relation kind reaches the drawer as text (it used to go in unescaped)");
  }, O);
  await T("HT-87", async ({ p, ev, ok }) => { // js/calendar/calendar-page.js
    const now = await compare(p, ev, ok, "calp", ["calendar-page"]);
    const m = now["month today"], w = now["week 7 flow"];
    ok(/tc-bar/.test(m) && /role="grid"/.test(m) && /aria-current="date"/.test(m) && /tc-chip/.test(m) && /draggable="true"/.test(m) && /tabindex="-1"/.test(m) && /tc-daylist/.test(m)
      && /tc-more/.test(now["month busy day"]) && /Nothing on this day/.test(now["month empty day"]) && /tc-chip [^"]*done/.test(now["month done, no starts"])
      && /tc-wk-head/.test(w) && /tc-cap/.test(w) && /tc-off/.test(w) && /tc-lunch/.test(w) && /tc-block/.test(w) && /data-cal-block/.test(w) && /data-cal-cont/.test(now["week 3"] + now["day after"])
      && /tc-due/.test(w) && /tc-now/.test(w) && /tc-flowb/.test(w) && /tc-pin/.test(w) && /tc-plan-more/.test(w) && /tc-plan-list/.test(now["week 3"]) && /tc-plan closed/.test(now["week closed panel"])
      && /tc-ad/.test(now.day) && !/tc-off/.test(now["day no work hours"]) && /tc-agenda/.test(now.schedule) && /tc-gap/.test(now.schedule) && /ghost/.test(now.schedule) && /tc-ag-k/.test(now.schedule)
      && /data-mode="year"/.test(now.year) && /aria-label="Previous year"/.test(now.year) && /title="Next year"/.test(now.year),
    "the checked markup holds the toolbar, each grid, chips, blocks (one carried past midnight), due flags, working hours, capacity, Flow my day, the Plan panel, the schedule and the year mode's Previous year / Next year labels");
  }, O);
  await T("HT-88", async ({ p, ev, ok }) => { // js/projects/places.js
    const now = await compare(p, ev, ok, "plc", ["places"]);
    ok(/class="empty"/.test(now.off) && /class="empty"/.test(now["no geolocation"]) && /data-route="contexts"/.test(now["no places"]) && /plc-locate/.test(now.idle)
      && /role="status"/.test(now.finding) && /plc-msg/.test(now.denied) && /plc-msg/.test(now.unavailable) && /took too long/.test(now["too slow"])
      && (now.near.match(/class="group"/g) || []).length === 2 && /Near one/.test(now.near) && /plc-far/.test(now.near) && /plc-stop/.test(now.near)
      && /Nothing nearby/.test(now["far from all"]) && /data-form="plc-edit"/.test(now["editor odd"]) && /value="333" selected/.test(now["editor odd"])
      && /plc-clear/.test(Object.keys(now).filter(k => /^editor near/.test(k)).map(k => now[k]).join("")) && !/plc-clear/.test(Object.keys(now).filter(k => /^editor none/.test(k)).map(k => now[k]).join("")),
    "the checked markup holds each state of the Nearby page and the place editor with and without a place");
  }, O);
  await T("HT-89", async ({ p, ev, ok }) => { // js/whiteboard/edgeless-templates.js
    const now = await compare(p, ev, ok, "edg", ["edgeless-templates"]);
    ok(/data-v="b:kanban"/.test(now.templates) && /edg-tpl-del/.test(now.templates) && /Mine &lt;img/.test(now.templates) && !/edg-tpl-del/.test(now["templates none of yours"])
      && /id="edg-tpl-name"/.test(now["save as template"]) && (now.list.match(/class="afp-ix"/g) || []).length >= 2 && /Board &lt;img/.test(now.list) && /edg-templates/.test(now.top),
    "the checked markup holds both template lists, Save as template, the whiteboards list and the Templates button");
  }, O);
  await T("HT-90", async ({ p, ev, ok }) => { // js/whiteboard/edgeless-inspector.js
    const now = await compare(p, ev, ok, "edg", ["edgeless-inspector"]);
    const k = Object.keys(now);
    ok(/data-edg-title/.test(now.top) && /value="Board &lt;img/.test(now.top) && /aria-pressed="true"/.test(now.top) && /edg-tool/.test(now.tools) && /edg-zpct/.test(now.zoom) && /100%/.test(now.zoom)
      && k.some(x => x.startsWith("sub ")) && ["shape", "sticky", "connector", "frame", "mindmap"].every(t => k.includes("inspector " + t)) && /edg-swatch/.test(now["inspector shape"]) && /edg-selc/.test(now["inspector all"])
      && /aria-haspopup="menu"/.test(now["inspector all"]) && /role="menuitem"/.test(now["menu selection"]) && /<hr>/.test(now["menu selection"]) && /edg-zoom|edg-paste/.test(now["menu empty"]) && /role="menuitem"/.test(now["menu align"]),
    "the checked markup holds the top bar, tool bar, sub-toolbars, zoom bar, the inspector for each kind and the menus");
  }, O);
  await T("HT-91", async ({ p, ev, ok }) => { // js/projects/database-ui.js: the editors and the property manager
    const now = await compare(p, ev, ok, "dbui", ["database-ui"]);
    const k = Object.keys(now);
    ok(/afd-dprops/.test(now.drawer) && !/afd-pm-open/.test(now["drawer archived"]) && k.filter(x => x.startsWith("editor ")).length >= 30 && /afd-relhit/.test(now["relation search hits"]) && /muted/.test(now["relation search none"])
      && ["multi", "checklist", "files", "relation", "daterange"].every(x => /data-afd-edbox/.test(now["cell " + x]) && /afd-modal-done/.test(now["cell " + x])) && /afd-pm-row/.test(now.pm)
      && /afd-opt-color/.test(now["pm open select"]) && /data-v="currency"/.test(now["pm open number"]) && /afd-roll/.test(now["pm open rollup"]) && /btn danger/.test(now["pm confirm"]) && /afd-pm-msg/.test(now["pm message"]) && !/afd-pm-row/.test(now["pm no properties"]),
    "the checked markup holds the drawer section, every editor, the relation search, each cell dialog and the property manager's states");
  }, O);
  await T("HT-92", async ({ p, ev, ok }) => { // js/projects/database-ui.js: the grid
    const now = await compare(p, ev, ok, "grid", ["database-ui"]);
    const k = Object.keys(now), eds = k.filter(x => x.startsWith("edit ") && now[x] !== "none");
    ok(/data-afd-grid/.test(now.plain) && /<sub>2<\/sub>/.test(now.sorted) && /pj-tsort-clear/.test(now.sorted) && /afd-colpick/.test(now["picker and widths"]) && /width:200px/.test(now["picker and widths"])
      && /afd-grow/.test(now.grouped) && now["grouped, one closed"] !== now.grouped && /afd-calcv/.test(now.calculations) && /afd-cur/.test(now["selected, cursor"]) && /picked/.test(now["selected, cursor"])
      && /No tasks to show/.test(now.empty) && !/afd-addcol/.test(now["read-only"]) && eds.length >= 15 && eds.some(x => /<select/.test(now[x])) && eds.some(x => /<datalist/.test(now[x])),
    "the checked markup holds each state of the grid and " + eds.length + " inline editors");
  }, O);
  await T("HT-93", async ({ p, ev, ok }) => { // js/projects/database-ui.js: the board, gallery, feed, form, chart and calendar views
    const now = await compare(p, ev, ok, "views", ["database-ui"]);
    ok(/data-afd-board/.test(now.board) && /kb-add/.test(now.board) && !/kb-add/.test(now["board read-only"]) && /afd-lane/.test(now.swimlanes) && now["swimlanes, one closed"] !== now.swimlanes
      && /afd-gcard/.test(now.gallery) && /kb-cover/.test(now.gallery) && /afd-post/.test(now.feed) && /afd-av/.test(now.feed) && /afd-feedadd/.test(now.feed) && /afd-q/.test(now.form) && /afd-mopt/.test(now.form)
      && /afd-colpick/.test(now["form editing"]) && /afd-form-done/.test(now["form sent"]) && /callout/.test(now["form outside a project"]) && /<path class="afd-mark"/.test(now["chart bar"])
      && /<polyline/.test(now["chart line, sum"]) && /afd-legend/.test(now["chart pie"]) && /afd-cchip/.test(now.calendar) && /draggable="true"/.test(now.calendar) && !/draggable/.test(now["calendar read-only"]),
    "the checked markup holds each view kind and its states");
  }, O);
  await T("HT-94", async ({ p, ev, ok }) => { // js/settings/settings-page.js: the Settings page
    const now = await compare(p, ev, ok, "settings", ["settings-page"]);
    ok(/st-cats/.test(now.list) && /data-sec="home"/.test(now.general) && /data-sec="qa"/.test(now.quickadd) && /fl-ex/.test(now.quickadd) && /theme-seg/.test(now.appearance)
      && /data-act-change="nav-hide"/.test(Object.values(now).join("")) && /about-upd/.test(now["about error"]) && /example\.org/.test(now["about newer"]) && /about-upd/.test(now["about latest"]) && !/about-upd/.test(now["about busy"])
      && /Section &lt;img/.test(Object.values(now).join("")),
    "the checked markup holds every category, the extra section and each update state");
  }, O);
});
