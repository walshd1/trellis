# Trellis vs Vikunja (personal use): feature benchmark

> **Superseded: kept for history only. Don't plan from this file.** This audit is from 2026-11-15. Nearly every Partial / Missing row it lists has been built since. The current status is in [`docs/benchmarks/FULL-VIKUNJA.md`](benchmarks/FULL-VIKUNJA.md) (re-audited over eleven benchmark rounds) and in [`docs/GAP-REAUDIT-2026-12.md`](GAP-REAUDIT-2026-12.md), which checked every open row against the code. As of 2026-12-11 no buildable gap is left; what remains needs native devices, real accounts or human review, or is a won't-fix by design.

Audit date: 2026-11-15 (browser clock pinned to Mon 2026-11-16 10:00). Reference: Vikunja help docs only (AGPL, behaviour read, nothing copied): `scratchpad/ref/src/website/src/content/help/*.mdx` and `docs/integrations/filters.mdx`. **Personal, single-user features only**: sharing, teams, link shares, user assignees, webhooks, CalDAV server, bot users and Pro features are out of scope (one summary row at the end). Trellis: `app` (mainly `js/projects/project-pages.js` views, `js/core/parse.js` vikunja quick add and filter dialect, `js/core/core.js`, `js/tasks/drawer.js`, `js/core/ui-base.js`, `js/review/flows.js`). I changed no app code. One run hit a transient `ReferenceError` caused by another agent's concurrent edit; the re-run against the current code passed.

## Summary

**117 feature rows.**

| Status | Rows |
|---|---|
| Present | 79 (of which **Verified in browser: 36**) |
| Partial | 21 |
| Missing | 11 |
| Different by design | 5 |
| Not applicable to Trellis | 1 |

Coverage of applicable rows (Present + half of Partial, over rows that are not N/A or Different): **81%**.

| Group | Present (Verified) | Partial | Missing | Different | N/A |
|---|---|---|---|---|---|
| Quick Add Magic | 10 (8) | 1 | 0 | 0 | 0 |
| Tasks | 16 (5) | 4 | 1 | 0 | 0 |
| Dates, reminders & repeat | 7 (3) | 1 | 0 | 1 | 0 |
| Projects | 5 (3) | 1 | 1 | 1 | 0 |
| Views | 17 (9) | 3 | 3 | 0 | 0 |
| Filters | 4 (1) | 1 | 0 | 0 | 0 |
| Saved filters | 6 (3) | 0 | 0 | 0 | 0 |
| Home, upcoming & labels | 2 (1) | 4 | 1 | 0 | 0 |
| Search & keyboard | 4 (0) | 3 | 2 | 0 | 0 |
| Trash | 3 (2) | 1 | 0 | 1 | 0 |
| Import, export & settings | 5 (1) | 2 | 3 | 2 | 0 |
| Out of scope (multi-user / server) | 0 (0) | 0 | 0 | 0 | 1 |

## Findings worth reading first

- **Project views are strong.** All four views exist per project and per saved filter. Verified: list sort by priority, table Ctrl-click multi-sort, gantt range/undated toggle/drag, kanban done bucket in both directions, WIP limit (count `1/1`, add disabled, drag-in refused), default bucket and bucket deletion moving tasks back.
- **Quick Add Magic matches the docs**, including quoted multi-word labels and projects, quoted-title skip, default due time, and multi-line input with indented subtasks (two levels verified). One drift: repeats typed in Vikunja mode get Trellis's `strict` strategy rather than Vikunja's default "add the interval to the current dates" (`exact`).
- **Filter dialect is complete** for single-user fields: `&&`/`||`/parentheses, `like`, `in`/`not in`, `now+7d/d` math, include-nulls. New saved filters default include-nulls off; Vikunja's UI defaults it on.
- **Search is the weakest area.** Ctrl+K is a fuzzy command palette; Vikunja's scoped prefixes (`*label`, `+project`, `!3`) return nothing. The single-key shortcuts on an open task (`t`, `l`, `d`, `p`, `m`, `s`, `.` to copy the identifier) and the `g o/u/p/a` and `g l/t/k/g` chords are not mapped.
- **Bug:** the "Always show bucket count" setting does nothing because `kanbanHTML` computes `!!S.settings.alwaysShowBucketCount || true` (`js/projects/project-pages.js`). Counts always show.
- **Missing personal features:** filter-based Kanban buckets, default project and default view settings, hover preview, project background images, recently viewed projects, `?title=&url=&description=` bookmarklet parameters, Trello / Microsoft To Do / WeKan / Planka / Vikunja-export importers.
- **Different by design:** repeating tasks create a new instance on completion (Vikunja moves the same task's dates forward); trash keeps items 90 days by default (configurable) instead of a fixed 30; export is JSON/CSV instead of ZIP; Inbox is a GTD status rather than a project.

## Prioritized fix list

Effort: **S** = under half a day, **M** = one to three days, **L** = more than three days.

| # | Gap | Effort | Why it matters / what to do |
|---|---|---|---|
| 1 | Scoped search prefixes in Ctrl+K and the search box (`*label`, `+project`, `!n`, Todoist variants) | S | Reuse `QuickAdd.parse` tokens to pre-filter `palFilter` results. |
| 2 | Vikunja key preset: task keys `t`, `Shift+T`, `l`, `d`, `Alt+R`, `e`, `p`, `c`, `f`, `r`, `m`, `s`, `u`, `.`/`Ctrl+.`, Delete; chords `g o/u/p/a`, `g l/t/k/g` | M | Keyboard parity is a core Vikunja accessibility promise. |
| 3 | Vikunja-mode quick-add repeats should use the `exact` strategy (Vikunja default mode) | S | One line in the vikunja branch of `parse.js`; add a test. |
| 4 | Fix `alwaysShowBucketCount` (`|| true` makes the setting dead) | S | Remove the `|| true`. |
| 5 | Default project and default view settings | S | Settings + `createProject`/route handling. |
| 6 | Filter-based Kanban buckets | M | A bucket `filter` compiled with `fCompile`; disable dragging when set. |
| 7 | Bookmarklet parameters `?title=&url=&description=` open a prefilled add form (task created on Enter) | S | Extend `platform.js handleLaunchParams`; quote the title so dates aren't parsed. |
| 8 | Upcoming: custom start/end date pickers | S | Add two date inputs next to the 7/14/30 presets. |
| 9 | Include-nulls on by default for new saved filters | S | Match the Vikunja UI default. |
| 10 | Hover preview card in list view | S | Title, notes excerpt, labels on hover/focus. |
| 11 | Project delete dialog with sub-project and task counts; drag to reorder buckets | S | Small UX parity items. |
| 12 | Attachments without the host asset store; PDF/video/audio previews | M | Today uploads need `CAP.assets`. |
| 13 | Gantt keyboard move/resize | M | Tab to a bar, arrows move a day, Shift resizes. |
| 14 | Importers: Trello, Microsoft To Do, WeKan, Vikunja ZIP export | L | Each is its own parser. |
| 15 | Dashboard: recently viewed projects; overdue-first upcoming list as an optional home | S | Cosmetic but documented. |

## Feature checklist

Status rules: **Present** only when the code does what the tool does for a single user. **Verified** means a Playwright check exercised it in Chromium against `file:///<checkout>/app/index.html` (local mode, `ACT.examples()` data, pinned or installed clock). Bench IDs in the Evidence column point to the verification log below. **Partial** means a user would notice a difference; the Gap column says what.

### Quick Add Magic

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 1 | *label syntax · *"multi word" label | `*label` adds a label, created if missing. Quoted multi-word labels. | `website/src/content/help/quick-add-magic.mdx` | **Present (Verified)** | parse.js vikunja branch; bench VK-QA1; parse.js; VK-QA2 |  |
| 2 | +Project / +"Office Move" | Moves the task into an existing project. | `website/src/content/help/quick-add-magic.mdx` | **Present (Verified)** | parse.js takeGreedy('+'); VK-QA2 |  |
| 3 | !1-!5 priority | Priority 1 low to 5 urgent. | `website/src/content/help/quick-add-magic.mdx` | **Present (Verified)** | parse.js `!([1-5])`; VK-QA1 |  |
| 4 | Relative dates · Amounts in words · Specific dates · Combined example | today, tonight, tomorrow, next monday, this weekend, later this week, next week/month, end of month, in 5 days. in two weeks, in an hour, in 30 minutes. 17/02/2025, Feb 17, 17th. `Moving check-in +"Office Move" *urgent every week monday at 10am`. | `website/src/content/help/quick-add-magic.mdx` | **Present** | parse.js scanDates (node: tonight 20:00, end of month, this weekend, later this week); node: 'in two weeks' -> +14d, 'in 30 minutes' -> 10:30; node: all three parsed; node: weekly Mon 10:00, project, label |  |
| 5 | Time with 'at' | tomorrow at 5pm, next monday at 17:00. | `website/src/content/help/quick-add-magic.mdx` | **Present (Verified)** | VK-QA1 (tomorrow at 5pm -> 17:00) |  |
| 6 | every <interval> repeat | every day / 3 days / week / 2 weeks / month. | `website/src/content/help/quick-add-magic.mdx` | **Present (fixed)** | parse.js vikunja branch: strategy "exact" (from completion → fluid); parse.test.js; bench-features.smoke.js |  |
| 7 | Quoted title skips parsing | `"Buy milk tomorrow"` stays literal. | `website/src/content/help/quick-add-magic.mdx` | **Present (Verified)** | parse.js quote guard; VK-QA4 |  |
| 8 | Multiple lines -> multiple tasks | Each line becomes a task (Shift+Enter / paste). | `website/src/content/help/quick-add-magic.mdx` | **Present (Verified)** | ui-base.js quickAdd multi-line; VK-QA5 |  |
| 9 | Indented lines -> subtasks | Indentation nests subtasks (any depth). | `website/src/content/help/quick-add-magic.mdx` | **Present (Verified)** | ui-base.js relateTasks(...,'subtask'); VK-QA5 |  |
| 10 | Todoist mode · Quick-add help | Switch to Todoist keywords in settings. Syntax reference near the input. | `website/src/content/help/quick-add-magic.mdx` | **Present** | parse.js mode 'todoist'; settings quickAddMode; QuickAdd.help('vikunja') in #qaHelp |  |
| 11 | Default due time applied · Default due time setting | Date without time gets the default due time. Settings default time for date-only picks. | `website/src/content/help/dates-and-reminders.mdx; website/src/content/help/settings.mdx` | **Present (Verified)** | parse.js defaultDueTime; VK-DUEDEF; settings.defaultDueTime; VK-DUEDEF |  |

### Tasks

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 12 | Task detail view · Inline title edit · Done / undone button | Click a task to open details (Gantt: double-click). Click title to edit. Mark done and reopen. | `website/src/content/help/tasks.mdx` | **Present** | ui-detail.js openDrawer; ui-detail.js data-f=title; core.js toggleDone |  |
| 13 | Rich description (markdown shortcuts) | Rich text with headings, lists, pasted markdown. | `website/src/content/help/tasks.mdx` | **Partial** | ui-detail.js notes textarea + markdown render | Plain markdown textarea, no WYSIWYG editor. |
| 14 | Favorite a task | Favorite adds it to a Favorites list. | `website/src/content/help/tasks.mdx` | **Present (Verified)** | starred + Important view; VK-FAV | Called Important, not a Favorites pseudo-project. |
| 15 | Duplicate task | Copies dates, repeat, priority, progress, color, reminders, labels; not comments/relations. | `website/src/content/help/tasks.mdx` | **Present (Verified)** | core.js duplicateTaskAction; VK-TDUP | Adds a 'copied from' relation (Vikunja docs say relations aren't copied; the copied_from link is Vikunja behaviour too). |
| 16 | Delete with Undo, no confirm | Delete moves to trash with Undo toast. | `website/src/content/help/tasks.mdx` | **Present** | core.js trashTask toast undo |  |
| 17 | Labels field with inline create | Search/add labels, create new. | `website/src/content/help/tasks.mdx` | **Present** | ui-detail.js tag chips + ensureTag |  |
| 18 | Priority Unset..Do Now · Progress percent · Task color · Start / end / due dates · Type dates without the grid | Five levels plus unset. 0-100% manual progress. Colour shown in Kanban and Gantt. Three date fields. Date pickers accept typed dates. | `website/src/content/help/tasks.mdx; website/src/content/help/accessibility.mdx` | **Present** | CONTRACT priority 0..5; ui-detail.js d-pct (step 10); ui-detail.js swatches; ui-project.js card --tc; CONTRACT start/due/end; native date inputs | Slider steps of 10. |
| 19 | Attachments upload · Attachment previews (image/PDF/video/audio) | Upload files; drag into editor. Inline previews with zoom. | `website/src/content/help/tasks.mdx` | **Partial** | ui-detail.js CAP.assets.upload; ui-detail.js image thumbnails | Needs the host asset store; not available in local file mode. Images only. |
| 20 | Relations with automatic inverse | Add relation; linked task shows opposite. | `website/src/content/help/relation_kinds.mdx` | **Present (Verified)** | Engine.RELATIONS + relateTasks; VK-REL |  |
| 21 | All 11 relation kinds | subtask/parent, related, duplicate of/duplicates, blocking/blocked by, precedes/follows, copied from/to. | `website/src/content/help/relation_kinds.mdx` | **Present (Verified)** | Engine.RELATIONS; VK-REL | Trellis adds Plane kinds too. |
| 22 | Remove relation · Default relation type setting | Remove button per relation. Settings -> default relation type. | `website/src/content/help/relation_kinds.mdx` | **Present** | core.js unrelateTasks; ui-detail.js d-relkind uses S.settings.defaultRelation |  |
| 23 | Move task to another project | Project field or drag to sidebar project. | `website/src/content/help/tasks.mdx` | **Present** | drawer projectId; ui-project.js sidebar drop |  |
| 24 | Kanban bucket picker in detail | Change bucket from the task. | `website/src/content/help/tasks.mdx` | **Present** | ui-detail.js data-f=bucket |  |
| 25 | Comments | Comments under description; order toggle. | `website/src/content/help/tasks.mdx` | **Present** | ui-detail.js comments + cmtNewest |  |
| 26 | Checklists with progress on card | Checkbox list; progress shown in list. | `website/src/content/help/tasks.mdx` | **Present** | steps; ui-project.js cardHTML x/y; row meta |  |
| 27 | Hover preview in list | Hover shows a preview card. | `website/src/content/help/tasks.mdx` | **Present (fixed)** | bench.js hover card after 500 ms (title, first notes lines, meta), desktop only; bench-features.smoke.js |  |
| 28 | Save web page as task (bookmarklet / ?title=) | URL params title/url/description open a prefilled task. | `website/src/content/help/tasks.mdx` | **Partial** | platform.js handleLaunchParams (share-target, link) | Only `share-target`/`link` params, not `?title=&url=&description=`; adds immediately. |
| 29 | Android share target | Share a page into a new task. | `website/src/content/help/tasks.mdx` | **Present** | platform.js share-target |  |
| 30 | Task identifier (MOVE-42) | Project identifier + number. | `website/src/content/help/projects.mdx` | **Present (Verified)** | core.js num/nextNum; VK-IDENT |  |
| 31 | Copy identifier (.) | `.` copies identifier; twice adds title; thrice URL. | `website/src/content/help/accessibility.mdx` | **Present (fixed)** | keys.js Vikunja preset: . / . . / . . . and Ctrl+. |  |
| 32 | Overdue highlighting | Overdue tasks highlighted in all views. | `website/src/content/help/views.mdx` | **Present** | ui-base.js m-over; ui-project.js cards/table |  |

### Dates, reminders & repeat

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 33 | Absolute reminders · Relative reminders to due/start/end | Remind at a date/time. e.g. 1 hour before due; needs that date. | `website/src/content/help/dates-and-reminders.mdx` | **Present (Verified)** | reminders.js abs; VK-REMIND; activeReminderTimes rel; VK-REMIND |  |
| 34 | Multiple reminders · Reminder notification in app | Several reminders per task. In-app notification when due. | `website/src/content/help/dates-and-reminders.mdx` | **Present** | t.reminders[]; reminders.js renderAlerts |  |
| 35 | Email reminders / overdue digest | Daily overdue email. | `website/src/content/help/settings.mdx` | **Partial** | settings.digests (in-page) | No email; in-page digest only. |
| 36 | Repeat quick buttons | Every Day / Week / 30 Days + custom hours/days/weeks. | `website/src/content/help/dates-and-reminders.mdx` | **Present** | ui-detail.js repeat editor (recur.js freq hour..year) |  |
| 37 | Repeat mode: default | Add interval to the task's current dates. | `website/src/content/help/dates-and-reminders.mdx` | **Present** | Rule.strategy 'exact' | Not the default for Vikunja-mode quick add. |
| 38 | Repeat mode: monthly | Same day each month, clamps to month end. | `website/src/content/help/dates-and-reminders.mdx` | **Present (Verified)** | recur.js byMonthDay/anchorDay; VK-REPEAT (31 Jan -> 28 Feb) |  |
| 39 | Repeat mode: from completion | Interval counted from done date. | `website/src/content/help/dates-and-reminders.mdx` | **Present (Verified)** | Rule.strategy 'fluid'; VK-REPEAT |  |
| 40 | Repeat keeps same task | Done moves dates/reminders forward on the same task. | `website/src/content/help/dates-and-reminders.mdx` | **Different by design** | core.js completeTask creates a new instance | Trellis keeps a done copy; reminders and checklist still advance. |
| 41 | Checklist reset on repeat | Checklist items unchecked on repeat. | `website/src/content/help/dates-and-reminders.mdx` | **Present** | Rule.resetChecklist |  |

### Projects

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 42 | Inbox project | Default capture place. | `website/src/content/help/projects.mdx` | **Different by design** | Inbox status | GTD inbox instead of a project. |
| 43 | Create project · Project settings: title, parent, description, identifier, color · Create sub-project from menu · Projects overview page | New project button. Edit dialog. Three-dot -> Create sub-project. List of all projects. | `website/src/content/help/projects.mdx` | **Present** | ui-project.js new-project; ui-project.js projectModalHTML; ACT new-project data-parent; projects route |  |
| 44 | Sub-projects (any depth) | Nest projects; drag in sidebar. | `website/src/content/help/projects.mdx` | **Present (Verified)** | parentId + nestProject; VK-SUBPROJ |  |
| 45 | Background image (upload / Unsplash) | Per-project background. | `website/src/content/help/projects.mdx` | **Missing** | - |  |
| 46 | Archive project (read-only) | Hidden and read-only; unarchive later. | `website/src/content/help/projects.mdx` | **Present (Verified)** | archiveProject; VK-ARCHIVE |  |
| 47 | Duplicate project | Copies tasks, views, sub-projects, settings. | `website/src/content/help/projects.mdx` | **Present (Verified)** | duplicateProject; VK-PDUP | Sub-projects not checked. |
| 48 | Favorite project | Star; shown at top of sidebar. | `website/src/content/help/projects.mdx` | **Present** | ui-project.js pj-fav |  |
| 49 | Delete project to trash with counts | Dialog shows sub-project and task counts; Undo. | `website/src/content/help/projects.mdx` | **Partial** | ui-project.js pj-del-ask confirm / trashProject | Confirm names sub-projects but gives no counts. |

### Views

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 50 | Four default views per project | List, Gantt, Table, Kanban tabs. | `website/src/content/help/views.mdx` | **Present (Verified)** | core.js defaultViews; VK-VIEWS |  |
| 51 | Manage views: create/edit/delete/reorder | Title, type, filter per view. | `website/src/content/help/views.mdx` | **Present** | ui-project.js manage views modal (pj-v-*) |  |
| 52 | Per-view filter | Only matching tasks show. | `website/src/content/help/views.mdx` | **Present (Verified)** | view.filter + fCompile; VK-VIEWFILTER |  |
| 53 | Default view setting | Which view opens first. | `website/src/content/help/settings.mdx` | **Present (fixed)** | bench.js Settings → General → Defaults (Projects open in); bench-features.smoke.js |  |
| 54 | Remembered view state | Sort/filter/page/range remembered per view. | `website/src/content/help/views.mdx` | **Present** | view.sort / range saved on project | Stored in data, so it syncs (Vikunja keeps it per browser). |
| 55 | List: drag to reorder · List: done tasks hidden by default | Manual order. Default filter done = false. | `website/src/content/help/views.mdx` | **Present** | ProjectUI.listReorder; defaultViews list filter 'done = false' |  |
| 56 | List: sort options | Manual, title, due/start/end, priority, % done, created, updated; asc/desc. | `website/src/content/help/views.mdx` | **Present (Verified)** | SORTS + pj-sort; VK-LISTSORT |  |
| 57 | Table: configurable columns · Table: filter | Choose columns. Filter option. | `website/src/content/help/views.mdx` | **Present** | ui-project.js TCOLS + pj-tcol; view.filter |  |
| 58 | Table: click/Ctrl-click multi sort | Sort by several columns. | `website/src/content/help/views.mdx` | **Present (Verified)** | pj-tsort; VK-TABLE |  |
| 59 | Gantt: date range controls · Gantt: show tasks without dates | Set range. Toggle undated. | `website/src/content/help/views.mdx` | **Present (Verified)** | pj-grange; VK-GANTT; pj-gundated; VK-GANTT |  |
| 60 | Gantt: drag/resize bars | Drag changes start/end. | `website/src/content/help/views.mdx` | **Present (Verified)** | ganttApply; VK-GANTT (move +2 days) |  |
| 61 | Gantt: subtask hierarchy with summary bars · Gantt: partial-date fade · Gantt: add task input | Parents group children. Open-ended bars fade. Create from the gantt. | `website/src/content/help/views.mdx` | **Present** | ui-project.js kidsOf / g-group; ui-project.js span(); form:pj-add-gantt |  |
| 62 | Gantt: dependency arrows | Relations drawn as arrows. | `website/src/content/help/views.mdx` | **Present** | ui-project.js gantt svg.g-arrows (precedes/blocking elbows) | Arrows follow precedes/blocking only. |
| 63 | Gantt: keyboard move | Tab to bar, arrows move a day. | `website/src/content/help/accessibility.mdx` | **Missing** | - |  |
| 64 | Kanban: drag between buckets · Kanban: create / rename buckets · Kanban: collapse bucket | Move cards. Add column field; inline rename. Collapse to save space. | `website/src/content/help/views.mdx` | **Present** | ProjectUI.kanbanMove; form:pj-add-col, pj-b-rename; pj-b-collapse |  |
| 65 | Kanban: reorder buckets | Drag headers. | `website/src/content/help/views.mdx` | **Partial** | pj-b-move (Move left/right menu) | Menu, not drag. |
| 66 | Kanban: WIP limit | Count turns red, add disabled, drag-in refused. | `website/src/content/help/views.mdx` | **Present (Verified)** | form:pj-b-limit + kanbanMove; VK-WIP |  |
| 67 | Kanban: default bucket · Kanban: delete bucket (not last) | New tasks and deleted-bucket tasks go there. Tasks move to default bucket. | `website/src/content/help/views.mdx` | **Present (Verified)** | defBucket + deleteBucket; VK-BUCKETDEL; deleteBucket; VK-BUCKETDEL |  |
| 68 | Kanban: done bucket | Moving in marks done; done elsewhere moves in; reopen moves to default. | `website/src/content/help/views.mdx` | **Present (Verified)** | bucketOf/kanbanMove; VK-KANBAN-DONE |  |
| 69 | Kanban: always show bucket count setting | Count even without limit. | `website/src/content/help/settings.mdx` | **Present (fixed)** | ui-project.js kanbanHTML (removed the always-true fallback); bench-features.smoke.js |  |
| 70 | Kanban: card details | Colour, due, comments, labels on cards. | `website/src/content/help/views.mdx` | **Present** | ui-project.js cardHTML |  |
| 71 | Kanban: cover image | Attachment as card cover. | `website/src/content/help/views.mdx` | **Partial** | ui-detail.js d-cover; cardHTML cover | Depends on attachments (host asset store). |
| 72 | Kanban: filter-based buckets | Buckets filled by filter queries. | `website/src/content/help/views.mdx` | **Missing** | - | SP-style rule boards exist separately (ui-sp.js). |

### Filters

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 73 | Filter query syntax field op value | `priority >= 3` etc. | `website/src/content/help/filters.mdx` | **Present (Verified)** | parse.js compileVikunja; node + VK-SFILTER |  |
| 74 | && / \|\| and parentheses · Fields done/priority/percentDone/dates/doneAt/labels/created/updated · project field (saved filters) · reminders field · Operators = != > >= < <= like in not in | Combine and group. All documented fields. Limit by project. Filter by reminders. All operators. | `website/src/content/help/filters.mdx` | **Present** | node: `(priority = 1 \|\| priority = 4) && done = false`; parse.js VK_FIELDS; fOpts projects; node: like, in, not in |  |
| 75 | Relative date math now+7d, now/d, units s..y · Fixed-date anchor `2024-03-11\|\|+1w` | Date math incl. rounding. Anchor arithmetic. | `website/src/content/docs/integrations/filters.mdx` | **Present** | parse.js vikunja date math; node `dueDate < now+7d/d`; parse.js date math |  |
| 76 | Include tasks without a value | Toggle (on by default in UI). | `website/src/content/help/filters.mdx` | **Partial** | includeNulls in saved filter modal | Default off in Trellis. |
| 77 | Autocomplete in filter editor | Fields, labels, projects suggested. | `website/src/content/help/filters.mdx` | **Present** | parse.js suggest / fValidate errors |  |

### Saved filters

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 78 | Create saved filter (title, description, query) | Personal cross-project view. | `website/src/content/help/saved-filters.mdx` | **Present (Verified)** | ui-project.js filter modal; VK-SFILTER |  |
| 79 | Default query done = false · Edit / delete with confirm | New filter starts with done = false. Edit page; delete asks. | `website/src/content/help/saved-filters.mdx` | **Present** | filter modal default; edit-filter, pj-f-del-m confirm |  |
| 80 | Sidebar with filter icon; Ctrl+K | Listed in sidebar and quick actions. | `website/src/content/help/saved-filters.mdx` | **Present (Verified)** | sidebar filter-*; VK-SFILTER |  |
| 81 | Views inside saved filters | List/Gantt/Table/Kanban. | `website/src/content/help/saved-filters.mdx` | **Present (Verified)** | VK-SFILTER tabs |  |
| 82 | Kanban on filter stays in sync | Tasks entering/leaving the filter move. | `website/src/content/help/saved-filters.mdx` | **Present** | shownTasks per view filter |  |
| 83 | Favorite saved filter · Saved filter as home screen | Star to Favorites section. Dashboard shows the filter. | `website/src/content/help/saved-filters.mdx` | **Present** | pj-f-fav; pj-f-home (homeRoute) |  |

### Home, upcoming & labels

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 84 | Dashboard quick-add to default project | Home quick add goes to the default project. | `website/src/content/help/dashboard.mdx` | **Present (fixed)** | bench.js default project wraps quickAdd; bench-features.smoke.js |  |
| 85 | Dashboard upcoming list | Overdue first, then by due date. | `website/src/content/help/dashboard.mdx` | **Partial** | Today/Upcoming views | Home is Focus by default, not this list. |
| 86 | Rotating greeting · Recently viewed projects | Time-of-day greeting. Last viewed section, can hide. | `website/src/content/help/dashboard.mdx` | **Missing** | - | Cosmetic. |
| 87 | Upcoming view date range | Pick custom start/end. | `website/src/content/help/dashboard.mdx` | **Present (fixed)** | bench.js upRange/upRangeHTML custom start and end; bench-features.smoke.js |  |
| 88 | Upcoming: overdue and no-date checkboxes | Include overdue / undated. | `website/src/content/help/dashboard.mdx` | **Present (Verified)** | ui-base.js up-flag; VK-UPCOMING |  |
| 89 | Labels overview page | Create/edit/delete labels with colour and description. | `website/src/content/help/labels.mdx` | **Partial** | contexts route (tags section), tagColors; VK-LABELS | No label description. |
| 90 | Browse tasks by label | Click a label to see its tasks. | `website/src/content/help/labels.mdx` | **Present** | tag filter / contexts route |  |

### Search & keyboard

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 91 | Global search Ctrl+K | Search tasks and projects, grouped. | `website/src/content/help/search-and-navigation.mdx` | **Present** | ui-plane.js openPalette (Navigate/Create/Tasks) |  |
| 92 | Scoped search prefixes | `+Project`, `*label`, `!3` narrow results. | `website/src/content/help/search-and-navigation.mdx` | **Present (fixed)** | parse.js Filter.search (*label, +project, !n) used by the search box; parse.test.js; bench-features.smoke.js | Not in the Ctrl+K palette. |
| 93 | Quick actions: new task / project | Create from the palette. | `website/src/content/help/search-and-navigation.mdx` | **Present** | palette 'Create' group |  |
| 94 | ? shortcut reference | Context shortcut popup. | `website/src/content/help/accessibility.mdx` | **Present** | main.js helpModal |  |
| 95 | Ctrl+E toggle menu | Toggle sidebar. | `website/src/content/help/accessibility.mdx` | **Present (fixed)** | keys.js Vikunja preset Ctrl+E |  |
| 96 | g-chords (g o, g u, g p, g a; g l/t/k/g views) | Navigate with chords. | `website/src/content/help/accessibility.mdx` | **Present (fixed)** | keys.js Vikunja preset chords; bench-features.smoke.js |  |
| 97 | List j/k + Enter | Highlight and open. | `website/src/content/help/accessibility.mdx` | **Present** | main.js kbMove / Enter |  |
| 98 | Task field shortcuts (t, l, d, p, c, f, r, m, s, u, Shift+T) | Single keys on an open task. | `website/src/content/help/accessibility.mdx` | **Present (fixed)** | keys.js Vikunja preset (fields open in the drawer); bench-features.smoke.js |  |
| 99 | Ctrl+S save / Delete key | Save and delete open task. | `website/src/content/help/accessibility.mdx` | **Present (fixed)** | keys.js Vikunja preset Delete/Backspace; autosave |  |

### Trash

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 100 | Trash for deleted tasks and projects | Tabs Tasks / Projects. | `website/src/content/help/trash.mdx` | **Present (Verified)** | trash route; VK-TRASH |  |
| 101 | Restore | Restore button; projects bring sub-projects. | `website/src/content/help/trash.mdx` | **Present (Verified)** | restoreTask/restoreProject; VK-TRASH |  |
| 102 | Delete forever / Empty trash · No reminders for trashed tasks | Permanent delete with confirm. Reminders stop. | `website/src/content/help/trash.mdx` | **Present** | purgeTask; 'Empty trash' button; core.js trashTask -> remindersChanged |  |
| 103 | 30-day automatic purge | Fixed 30 days, days-left shown. | `website/src/content/help/trash.mdx` | **Different by design** | settings.trashDays default 90 (configurable) |  |
| 104 | Deleted-task notice when opened | 'This task is in the trash' banner. | `website/src/content/help/trash.mdx` | **Partial** | drawer shows deleted state | Not confirmed. |

### Import, export & settings

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 105 | Export all data | ZIP with all data. | `website/src/content/help/import-and-export.mdx` | **Different by design** | JSON backup + CSV export (ui-flows.js) | JSON, not ZIP. |
| 106 | Import Vikunja export | Re-import ZIP. | `website/src/content/help/import-and-export.mdx` | **Missing** | - |  |
| 107 | CSV import with mapping | Auto-detect delimiter/date format; map columns; skip rows; preview. | `website/src/content/help/import-and-export.mdx` | **Present** | Importers.csvDetect/csvBuild; ui-flows.js FL.csv |  |
| 108 | Import Todoist · Import TickTick | Todoist importer. TickTick importer. | `website/src/content/help/import-and-export.mdx` | **Present** | Importers.todoist; Importers.ticktick |  |
| 109 | Import Trello / Microsoft To Do / WeKan / Planka | Other importers. | `website/src/content/help/import-and-export.mdx` | **Missing** | - |  |
| 110 | Color scheme System/Light/Dark | Theme choice. | `website/src/content/help/settings.mdx` | **Present (Verified)** | ui-layout.js applyTheme; VK-THEME |  |
| 111 | Week start day · Minimum priority badge · Quick Add Magic mode setting · Completion sound toggle | Sunday/Monday. Hide badges below a level. Vikunja / Todoist. Turn off the done pop. | `website/src/content/help/settings.mdx; website/src/content/help/accessibility.mdx` | **Present** | settings.weekStart; settings.minPriorityBadge (ui-base.js rowHTML); settings.quickAddMode; settings.sound |  |
| 112 | Language | UI language. | `website/src/content/help/settings.mdx` | **Partial** | i18n.js, en only |  |
| 113 | Timezone / date format | Display settings. | `website/src/content/help/settings.mdx` | **Partial** | browser locale | No explicit setting. |
| 114 | Default project setting | Where home quick-add goes. | `website/src/content/help/settings.mdx` | **Present (fixed)** | bench.js Settings → General → Defaults; bench-features.smoke.js |  |
| 115 | Accessibility: landmarks, skip link, live regions | Semantic structure. | `website/src/content/help/accessibility.mdx` | **Present** | index.html landmarks; toast role=status |  |
| 116 | MCP / API tokens | Connect AI clients. | `website/src/content/help/mcp.mdx` | **Different by design** | server/ MCP + Claude host |  |

### Out of scope (multi-user / server)

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 117 | Subscribe to task · assignees / createdBy · Desktop quick-entry window / tray · CalDAV server | Notifications for followed tasks. User fields. Global shortcut popup. Sync with CalDAV clients. | `website/src/content/help/tasks.mdx; website/src/content/help/filters.mdx; website/src/content/help/desktop.mdx; website/src/content/help/caldav.mdx` | **Not applicable** | -; assignee is a name string; desktop/ native shell | Multi-user feature. Multi-user. Not in the web page. Excluded (server feature). |

## Verification log

Scripts: `bench-os/vk-verify.js`, `bench-os/theme.js` (shared helpers in `bench-os/lib.js`). Raw results: `scratchpad/bench-os/res-*.json`. Every check passed against the current code unless shown otherwise.

| Check | Result | Observed |
|---|---|---|
| VK-THEME | Verified | dark button=1 {"attr":"dark","bg":"rgb(17, 22, 19)"} |
| VK-SEARCH | Info | search "*example" → You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account.Search0 results for *exampleSave as filterView SortDefault orderDue dateStart  |
| VK-QA1 | Verified | {"title":"Order packing supplies","tags":["logistics"],"prio":3,"due":"2026-11-17T17:00"} |
| VK-QA2 | Verified | {"title":"Pack boxes","tags":["waiting on others"],"pid":"mwj3e4g0baomy"} |
| VK-QA3 | Verified | {"title":"Water ferns","due":"2026-11-16","rec":{"freq":"day","interval":3,"strategy":"strict","ends":{"type":"never"}}} |
| VK-QA4 | Verified | {"title":"Buy milk tomorrow","due":null} |
| VK-QA5 | Verified | {"plan":["Reserve loading dock","Notify departments"],"notify":["Print labels"]} |
| VK-DUEDEF | Verified | due=2026-11-17T09:00 |
| VK-REPMODE | Partial | Vikunja-mode quick add repeat strategy=strict (Vikunja default mode adds the interval to current dates) |
| VK-VIEWS | Verified | tabs=List,Gantt,Table,Kanban |
| VK-LISTSORT | Verified | sort={"by":"priority","dir":"desc"} first rows= Measure the cabinet doors@home#exampleP130mlow Actions / Choose a paint colo options= |
| VK-TABLE | Verified | heads=Done\|Title\|Priority\|Tags\|Due\|Start\|End\|% done sort=[["priority","asc"],["due","asc"]] |
| VK-KANBAN-DONE | Verified | moved into done bucket → status=done; reopened → default bucket=true; completed elsewhere → done bucket=true |
| VK-WIP | Verified | first move=true; second refused=true; ui={"full":true,"count":"1/1","add":true} |
| VK-BUCKETDEL | Verified | {"n":2,"back":true,"inB":1} |
| VK-GANTT | Verified | undated toggle=1 range inputs=2 ganttApply=["2026-11-19","2026-11-21"] |
| VK-IDENT | Verified | num=1; drawer shows MOVE-1=true |
| VK-SUBPROJ | Verified | sidebar entry for sub-project: 8px Packing |
| VK-ARCHIVE | Verified | {"st":"archived","qa":false,"ro":true} |
| VK-PDUP | Verified | {"n0":6,"n1":6,"views":4,"name":"Refresh the kitchen (Copy)"} |
| VK-TRASH | Verified | trash shows task=true; restored=true; You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account.Tasks (1)Projects (0)Select allEmpty t |
| VK-REL | Verified | {"a":["precedes"],"b":["follows"],"kinds":["subtask","parenttask","related","duplicateof","duplicates","blocking","blocked","precedes","follows","copiedfrom","copiedto","start_before","start_after","finish_before","finish_after","implements","implemented_by"]} |
| VK-TDUP | Verified | {"due":"2026-11-19T17:00","pct":40,"color":"#ff0000","prio":2,"rel":["copiedfrom"],"cm":0,"pid":true} |
| VK-UPCOMING | Verified (preset ranges, no custom picker) | Next 7 days\|Next 14 days\|Next 30 days\|Overdue\|Without dates |
| VK-FAV | Verified | You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your accoun |
| VK-SFILTER | Verified | fields=name,description,query,includeNulls,favorite; saved=true; sidebar=true; tabs=List,Gantt,Table,Kanban; body=You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep |
| VK-VIEWFILTER | Verified | rows=1 expected=1 |
| VK-REMIND | Verified | ["2026-11-16T10:30","2026-11-16T11:00","2026-11-16T12:00"] |
| VK-REPEAT | Verified | monthly 31 Jan → 2027-02-28; from completion (every 3 days, done 16 Nov) → 2026-11-19 |
| VK-LABELS | Verified | You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account.ContextsAdd@anywhere0RenameDelete@computer6RenameDelete@errands2RenameDelete@h |

