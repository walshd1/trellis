# Full benchmark: Trellis vs Todoist

- **Reference tool:** Todoist (closed source)
- **Source basis:** knowledge-based — the help site is unreachable from this container (only GitHub is), so the checklist comes from the auditor's knowledge of Todoist as of 2025–2026. Rows marked "(uncertain)" are features I am not sure the product has; nothing was invented.
- **Date:** 2026-11-16
- **Trellis commit:** `103e6cb` (branch feat/sync-and-native)
- **Method:** independent audit per RUBRIC.md. Every Present row has a test that ran and passed (Playwright/Chromium, file:///home/user/trellis/app/index.html in local mode, clock pinned to 2026-11-16 10:00, 1280×860; layout rows also at 400×860 and dark mode). Server/sync rows ran the real Node test suites. Any page error fails a check. Scripts: `scratchpad/fullbench/todoist-todo/` — runner `run.js`, tests `t-todoist.js`, results `results.json`, this report `build.js` + `rows-todoist.js`.

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 135 | 98 | 25 | 8 | 1 | 1 | 2 | 132 | **74.2%** | **83.7%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same. Tests run for this tool: 90 rows carry a test id; 82 of those pass every check (the rest are failing checks that document a Partial/Missing gap).

**Follow-up (gap closing, same day, branch feat/sync-and-native, uncommitted):** 16 Partial/Missing rows were closed and are marked **Present (fixed)** with the test that proves them — `TT-xx` in `app/test/todo-tt.smoke.js` (new module `app/js/ui-todo-tt.js`, Todoist filter atoms in `app/js/parse.js` `todoistAtom` / `splitLists`). Present is now 98; coverage **74.2%** (83.7% incl. partial). The counts above are recomputed from the full table.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick add | 18 | 14 | 4 | 0 | 0 | 0 | 0 | 77.8% | 88.9% |
| Dates | 7 | 5 | 2 | 0 | 0 | 0 | 0 | 71.4% | 85.7% |
| Recurring | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 6 | 3 | 2 | 0 | 0 | 1 | 0 | 60.0% | 80.0% |
| Views | 13 | 11 | 2 | 0 | 0 | 0 | 0 | 84.6% | 92.3% |
| Projects | 10 | 6 | 3 | 1 | 0 | 0 | 0 | 60.0% | 75.0% |
| Collaboration | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0.0% | 0.0% |
| Sections | 7 | 4 | 0 | 2 | 1 | 0 | 0 | 57.1% | 57.1% |
| Sub-tasks | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Priorities | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Labels | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 90.9% | 95.5% |
| Comments | 3 | 1 | 1 | 1 | 0 | 0 | 0 | 33.3% | 50.0% |
| History | 3 | 2 | 1 | 0 | 0 | 0 | 0 | 66.7% | 83.3% |
| Productivity | 5 | 4 | 1 | 0 | 0 | 0 | 0 | 80.0% | 90.0% |
| Templates | 2 | 1 | 1 | 0 | 0 | 0 | 0 | 50.0% | 75.0% |
| Integrations | 10 | 3 | 5 | 2 | 0 | 0 | 0 | 30.0% | 55.0% |
| Keyboard | 4 | 3 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Platform | 6 | 3 | 1 | 1 | 0 | 0 | 1 | 60.0% | 70.0% |
| Customisation | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 9 | 8 | 1 | 0 | 0 | 0 | 0 | 88.9% | 94.4% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Quick add | Quick Add: a one-line composer reachable from any view (q / + button) | knowledge-based | Present | T1 pass (t-todoist.js); ui-base.js renderHead #qa; keys.js q |  |
| 2 | Quick add | Natural-language dates ("tomorrow", "in 3 days", "next fri") set the task date | knowledge-based | Present | T2 pass (t-todoist.js); parse.js scanDates | Todoist-mode dates are stored as `planned` (Todoist "date"), not `due`; see rows 73–74 for the knock-on effect in filters. |
| 3 | Quick add | Natural-language times ("at 5pm", "17:00") set a time on the date | knowledge-based | Present | T3 pass (t-todoist.js); parse.js TIME_PATS |  |
| 4 | Quick add | Recognised tokens are highlighted inline in the text while typing | knowledge-based | Partial | main.js #qaPreview → ui-base.js previewChips | Chips under the box instead of inline highlighting. |
| 5 | Quick add | #Project files the task in an existing project | knowledge-based | Present | T5 pass (t-todoist.js); parse.js todoist branch findProjectPrefix |  |
| 6 | Quick add | Unknown #Name offers to create that project (uncertain) | knowledge-based | Present | T6 pass (t-todoist.js); parse.js newProjectName → ui-base.js fieldsFromParsed | Trellis creates it without asking. |
| 7 | Quick add | "#Project /Section" puts the task in that section | knowledge-based | **Present (fixed)** | TT-02 (app/test/todo-tt.smoke.js) · was: T7 pass (t-todoist.js); T7b FAIL (t-todoist.js); parse.js:783 takeGreedy over sections.map(x => x.name) | Sections stored as `title` (example data, CSV imports) work: the task lands in the section and no page error. |
| 8 | Quick add | @label adds labels | knowledge-based | Present | T8 pass (t-todoist.js); parse.js todoist addTag |  |
| 9 | Quick add | p1–p4 set priority (p1 = most urgent, red) | knowledge-based | Present | T9 pass (t-todoist.js); parse.js TODOIST_P; .check.p1 |  |
| 10 | Quick add | +name assigns the task to a collaborator | knowledge-based | Partial | parse.js takeGreedy("+", people) | Sets a free-text assignee; there are no collaborators or sharing. |
| 11 | Quick add | "!" token adds a reminder (!3pm, !30 min before) | knowledge-based | **Present (fixed)** | TT-21 (app/test/todo-tt.smoke.js) · was: parse.js r: token (trellis mode only) | Todoist mode reads !3pm, !15:30, !30 min before and !1h before (before the task's time, planned or due) as reminders. |
| 12 | Quick add | {date} sets a deadline separate from the date | knowledge-based | Present | T12 pass (t-todoist.js); parse.js deadlineVal → due, plain date → planned |  |
| 13 | Quick add | "for 45 min" / "for 1h 30m" sets a duration | knowledge-based | Present | T13 pass (t-todoist.js); parse.js todoist duration → estimate |  |
| 14 | Quick add | Description line in the composer | knowledge-based | Partial | parse.js /note: (trellis, mindwtr modes) | No description field in the composer; /note: is ignored in Todoist mode (T14 info). |
| 15 | Quick add | Pasting several lines offers to add each line as a task | knowledge-based | Present | T15 pass (t-todoist.js); ui-base.js quickAdd + QuickAdd.parseBatch |  |
| 16 | Quick add | Click a highlighted token to keep it as plain text | knowledge-based | Partial | parse.js backslash escapes; "quoted title" | Backslash or quotes instead of un-highlighting a single token. |
| 17 | Quick add | Setting to turn off smart date recognition | knowledge-based | Present | T17 pass (t-todoist.js); settings.detectDates (ui-flows.js:952) |  |
| 18 | Quick add | Typing # or @ suggests matching projects / labels | knowledge-based | Present | T18 pass (t-todoist.js); ui-interact.js token suggestions (todoist: # project, @ tag, + person) |  |
| 19 | Dates | Date picker with Today / Tomorrow / Next week / No date shortcuts and a calendar | knowledge-based | Present | T19 pass (t-todoist.js); ui-detail.js QDATES d-qdate + date input | No "This weekend" chip. |
| 20 | Dates | Time zone per task (floating or fixed) | knowledge-based | Partial | CONTRACT: local wall-clock strings | All times float; no fixed-zone option. |
| 21 | Dates | Separate "date" (plan) and "deadline" (must finish by), both shown | knowledge-based | Present | T21 pass (t-todoist.js); task.planned + due; ui-base.js BODY.today plannedTodayList |  |
| 22 | Dates | Timed tasks have a duration shown as a block in calendar layouts | knowledge-based | Present | T22 pass (t-todoist.js); ui-calendar.js calItems (estimate as duration) |  |
| 23 | Dates | One-click "Reschedule" of all overdue tasks in Today | knowledge-based | **Present (fixed)** | TT-13 (app/test/todo-tt.smoke.js) · was: main.js bulk-dates (select, then set dates) | A Reschedule button on Today's Overdue group moves every overdue task to Today, Tomorrow, Next week or a picked date (times kept), with Undo. |
| 24 | Dates | Smart reschedule suggestions (suggested days by load) | knowledge-based | Partial | ui-calendar.js drag; Schedule planner | No suggested-day picker in the date menu. |
| 25 | Recurring | Recurring phrases in Quick Add (every day / week / monday / month) | knowledge-based | Present | T25 pass (t-todoist.js); parse.js REP_SRC/ruleFromPhrase |  |
| 26 | Recurring | Complex patterns: every 2nd tue, last day, weekday, every 3 months | knowledge-based | Present | T26 pass (t-todoist.js); parse.js nthWeekday / byMonthDay -1 |  |
| 27 | Recurring | "every!" schedules the next date from completion | knowledge-based | Present | T27 pass (t-todoist.js); parse.js every! → strategy fluid |  |
| 28 | Recurring | "starting …", "until …", "for N times" bound the series | knowledge-based | Present | T28 pass (t-todoist.js); parse.js repeatModifiers |  |
| 29 | Recurring | Completing a recurring task moves it to the next date | knowledge-based | Present | T29 pass (t-todoist.js); core.js completeTask + recur.js | Trellis closes the instance and creates a new one; comments stay on the old instance. |
| 30 | Recurring | Skip one occurrence / complete forever | knowledge-based | Present | T30 pass (t-todoist.js); ui-detail.js d-skip, d-cancel-series |  |
| 31 | Reminders | Reminder at a set date and time, shown when due | knowledge-based | Present | T31 pass (t-todoist.js); ui-detail.js rem-custom; reminders.js |  |
| 32 | Reminders | Relative reminder ("15 min before") that fires | knowledge-based | Present | T32 pass (t-todoist.js); reminders.js rel anchor due |  |
| 33 | Reminders | Automatic default reminder for timed tasks | knowledge-based | Present | T33 pass (t-todoist.js); settings.remindAtDue; activeReminderTimes |  |
| 34 | Reminders | Location reminders (arrive / leave) | knowledge-based | N/A (web) | task.location is text only | Needs geofencing; not possible in a web page and no native code exists. |
| 35 | Reminders | Push / desktop notifications on every device, app closed | knowledge-based | Partial | Notification API while open; platform.js native scheduling | Web: only while the page is open. Native scheduling not testable here. |
| 36 | Reminders | Email reminders / daily digest by email | knowledge-based | Partial | reminders.js in-app digests | In-app only, no email. |
| 37 | Views | Inbox as the default capture list | knowledge-based | Present | T37 pass (t-todoist.js); ui-base.js BODY.inbox |  |
| 38 | Views | Today: overdue first, then today | knowledge-based | Present | T38 pass (t-todoist.js); ui-base.js BODY.today |  |
| 39 | Views | Upcoming: tasks day by day | knowledge-based | Present | T39 pass (t-todoist.js); ui-base.js BODY.upcoming | Range chips (7/14/30, custom) instead of an endless list with a week strip. |
| 40 | Views | Calendar layout (month / week) for scheduled tasks | knowledge-based | Present | T40 pass (t-todoist.js); ui-calendar.js | Separate Calendar route rather than a layout of Upcoming. |
| 41 | Views | Drag tasks between days in Upcoming | knowledge-based | **Present (fixed)** | TT-14 (app/test/todo-tt.smoke.js) · was: ui-calendar.js drag | Day groups in Upcoming that hold tasks are drop targets; the task's due (or planned) day moves, its time is kept, with Undo. |
| 42 | Views | Group by and sort by in a view | knowledge-based | Present | T42 pass (t-todoist.js); ui-base.js listToolbarHTML |  |
| 43 | Views | Per-view filter by priority / label / assignee / date | knowledge-based | Partial | ui-base.js filterBodyHTML (Focus, Next, Board) | Popover only in Focus, Next and Board; not in Today, Upcoming or projects. |
| 44 | Views | Show / hide completed tasks in a project | knowledge-based | Present | T44 pass (t-todoist.js); ui-project.js doneToggle |  |
| 45 | Views | Search tasks by name and description | knowledge-based | Present | T45 pass (t-todoist.js); ui-base.js BODY.search |  |
| 46 | Views | Command menu (Ctrl/Cmd+K) | knowledge-based | Present | T46 pass (t-todoist.js); ui-plane.js openPalette |  |
| 47 | Projects | Create projects | knowledge-based | Present | T47 pass (t-todoist.js); core.js createProject; new-project modal |  |
| 48 | Projects | Sub-projects nested in the sidebar | knowledge-based | Present | T48 pass (t-todoist.js); ui-base.js projectNav depth |  |
| 49 | Projects | Colour per project | knowledge-based | Present | T49 pass (t-todoist.js); project.color → sidebar dot |  |
| 50 | Projects | Favourites for projects, labels and filters | knowledge-based | Partial | ui-project.js pj-fav, pj-f-fav | Labels cannot be favourited. |
| 51 | Projects | Archive and unarchive a project | knowledge-based | Present | T51 pass (t-todoist.js); ui-project.js pj-archive |  |
| 52 | Projects | Project description | knowledge-based | Present | T52 pass (t-todoist.js); project.notes |  |
| 53 | Projects | Comments on a project | knowledge-based | Missing | - | Comments exist on tasks only. |
| 54 | Projects | Switch a project between list, board and calendar layouts | knowledge-based | Partial | ui-project.js KINDS list/kanban/table/gantt | No calendar layout inside a project. |
| 55 | Projects | Duplicate a project with its tasks | knowledge-based | Present | T55 pass (t-todoist.js); core.js duplicateProject |  |
| 56 | Collaboration | Share projects, invite people, roles | knowledge-based | Missing | no sharing in app or server | Single-user by design, but sharing is possible on the web, so not N/A. |
| 57 | Sections | Sections inside a project | knowledge-based | Present | T57 pass (t-todoist.js); ui-project.js listViewHTML |  |
| 58 | Sections | Add a task directly in a section | knowledge-based | Present | T58 pass (t-todoist.js); ui-project.js pj-sec-add |  |
| 59 | Sections | Collapse a section | knowledge-based | Present | T59 pass (t-todoist.js); ui-project.js pj-twist |  |
| 60 | Sections | Reorder sections | knowledge-based | Present | T60 pass (t-todoist.js); ui-project.js pj-sec-move + section drag grip |  |
| 61 | Sections | Archive a finished section | knowledge-based | Missing | - |  |
| 62 | Sections | In board layout, sections are the columns | knowledge-based | Different by design | ui-project.js kanban buckets | Board columns are separate buckets, not the list sections. |
| 63 | Sub-tasks | Sub-tasks shown indented under the parent | knowledge-based | Present | T63 pass (t-todoist.js); ui-outline.js nestedRowsHTML |  |
| 64 | Sub-tasks | Indent / outdent to make a sub-task | knowledge-based | Present | T64 pass (t-todoist.js); T64k pass (t-todoist.js); ui-outline.js indentTask/outdentTask, Tab/Shift+Tab | No drag-to-indent. |
| 65 | Sub-tasks | Parent shows a done/total sub-task count | knowledge-based | Present | T65 pass (t-todoist.js); ui-outline.js subCountHTML |  |
| 66 | Sub-tasks | Collapse a parent's sub-tasks | knowledge-based | Present | T66 pass (t-todoist.js); ui-outline.js sub-twist |  |
| 67 | Priorities | Four priorities with distinct colours | knowledge-based | Present | T67 pass (t-todoist.js); core prioClass .check.p1–p4 |  |
| 68 | Labels | Labels on tasks | knowledge-based | Present | T68 pass (t-todoist.js); ui-detail.js d-newtag |  |
| 69 | Labels | Colour per label | knowledge-based | Present | T69 pass (t-todoist.js); settings.tagColors → .m-label |  |
| 70 | Labels | Open a label to see its tasks | knowledge-based | **Present (fixed)** | TT-20 (app/test/todo-tt.smoke.js) · was: T70 FAIL (t-todoist.js); ui-flows.js Contexts & Tags DO.search | Clicking a tag searches tag:… (fixed in wave 1), so the label's tasks are listed in every quick-add mode. |
| 71 | Labels | Rename and delete labels | knowledge-based | Present | T71 pass (t-todoist.js); ui-flows.js tag-rename / tag-del | Renaming onto an existing label merges them. |
| 72 | Filters | Saved custom filters with a query | knowledge-based | Present | T72 pass (t-todoist.js); save-search → filter page |  |
| 73 | Filters | Query words today / overdue / tomorrow / no date | knowledge-based | **Present (fixed)** | TT-02 · TT-00 (app/test/todo-tt.smoke.js) · was: T73 FAIL (t-todoist.js); parse.js compileTrellis | today / tomorrow / N days also match the planned day (the Todoist "date"); overdue stays about deadlines; "no date" means neither. |
| 74 | Filters | Query "7 days" / next N days | knowledge-based | Present | T74 pass (t-todoist.js); parse.js compileTrellis /(\d+) days/ | Same planned-date caveat as row 73. |
| 75 | Filters | Query "due before: date" / "due after: date" | knowledge-based | **Present (fixed)** | TT-00 · TT-01 (app/test/todo-tt.smoke.js) · was: mindwtr due:<=…; vikunja dueDate < | due before: / due after: / date before: / date: / deadline before: take natural phrases (next monday, Nov 20 4pm, -7 days); bad dates report an error. |
| 76 | Filters | Query atoms p1, #project, @label | knowledge-based | **Present (fixed)** | TT-02 · TT-00 (app/test/todo-tt.smoke.js) · was: T76 FAIL (t-todoist.js); parse.js compileTrellis | In Todoist mode @label matches labels (tags) and #project matches projects; p1–p4 work. |
| 77 | Filters | ##project includes sub-projects | knowledge-based | **Present (fixed)** | TT-00 · TT-01 (app/test/todo-tt.smoke.js) · was: compileTrellis #prefix; mindwtr project: | ##Project matches the project and all its sub-projects ("*" wildcard allowed); #Project alone stays the one project. |
| 78 | Filters | Query /section | knowledge-based | **Present (fixed)** | TT-00 · TT-01 (app/test/todo-tt.smoke.js) · was: T78 FAIL (t-todoist.js); - | /Section (prefix or "*" wildcard), /* = any section, !/* = no section; works with title-only sections. |
| 79 | Filters | Boolean & \| ! and parentheses | knowledge-based | Present | T79 pass (t-todoist.js); compileTrellis tokenizer |  |
| 80 | Filters | Comma shows several lists in one filter ("today, overdue") | knowledge-based | **Present (fixed)** | TT-00 · TT-01 (app/test/todo-tt.smoke.js) · was: T80 FAIL (t-todoist.js); - | Comma-separated parts become one group per part in saved filters (list view) and search; a Mindwtr status:next,waiting keeps its comma. |
| 81 | Filters | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | knowledge-based | **Present (fixed)** | TT-00 · TT-01 (app/test/todo-tt.smoke.js) · was: compileTrellis search:/recurring/no label; mindwtr created:, assigned: | search:, assigned to: me/others/name, assigned, created before:/after:, recurring, subtask, no labels, no time, no deadline, no priority, #Inbox. |
| 82 | Filters | Filter colours and favourites | knowledge-based | Partial | pj-f-fav; bench.js filter icons | No filter colour. |
| 83 | Comments | Comment thread on a task | knowledge-based | Present | T83 pass (t-todoist.js); ui-detail.js d-cmt |  |
| 84 | Comments | File attachments on comments/tasks | knowledge-based | Partial | ui-detail.js uploadFiles (CAP.assets) | Only inside claude.ai with the assets capability. |
| 85 | Comments | Voice notes, emoji reactions, @mentions | knowledge-based | Missing | - |  |
| 86 | History | Browse completed tasks | knowledge-based | Present | T86 pass (t-todoist.js); ui-views.js BODY.history |  |
| 87 | History | Activity log across projects | knowledge-based | Partial | ui-detail.js per-task activity | Per task only. |
| 88 | History | Undo from the toast after complete/delete | knowledge-based | Present | T88 pass (t-todoist.js); main.js S.lastUndo, toast undo |  |
| 89 | Productivity | Karma points and levels | knowledge-based | Partial | ui-views.js:312 points 5/task + 10/streak day | No karma loss for overdue tasks, no trend graph. |
| 90 | Productivity | Daily goal with streak | knowledge-based | Present | T90 pass (t-todoist.js); ui-views.js BODY.progress |  |
| 91 | Productivity | Weekly goal | knowledge-based | Present | T91 pass (t-todoist.js); bench.js progressExtrasHTML |  |
| 92 | Productivity | Days off / vacation protect the streak | knowledge-based | Present | T92 pass (t-todoist.js); bench.js isDayOff/goalStreak |  |
| 93 | Productivity | Completed-per-day chart | knowledge-based | Present | T93 pass (t-todoist.js); ui-views.js last-7-days bars |  |
| 94 | Templates | Save a project as a template and start new projects from it | knowledge-based | Present | T94 pass (t-todoist.js); templates.js |  |
| 95 | Templates | Export / import a project as a CSV template | knowledge-based | Partial | importers.js todoist CSV import | Import only; no CSV export. |
| 96 | Integrations | Two-way Google Calendar sync | knowledge-based | Partial | reminders.js GCal mirror (connector); parity.js overlay | One-way, claude.ai connector only. |
| 97 | Integrations | Outlook calendar sync | knowledge-based | Partial | platform.js ICS overlay; server ics.js | Read-only both ways. |
| 98 | Integrations | Calendar feed (ICS) of your tasks (uncertain) | knowledge-based | Present | N-ics pass (run.js (node harness)); server/src/ics.js; server/test/rest.test.js "calendar feed" | Needs the self-hosted server. |
| 99 | Integrations | Forward an email to create a task | knowledge-based | Present | N-email pass (run.js (node harness)); server/src/email-in.js; server/test/email-in.test.js | Needs the self-hosted server and an inbound-mail service. |
| 100 | Integrations | Gmail / Outlook add-ins | knowledge-based | Missing | - |  |
| 101 | Integrations | Slack, Zapier, IFTTT and similar apps | knowledge-based | Partial | server REST + MCP | No ready-made apps. |
| 102 | Integrations | Browser extension to add the current page | knowledge-based | Missing | docs/native.md bookmarklet (needs native trellis://) |  |
| 103 | Integrations | Voice assistants (Siri / Google / Alexa) | knowledge-based | Partial | Apple Shortcuts → trellis://add | Siri via a Shortcut only. |
| 104 | Integrations | Public REST API | knowledge-based | Present | N-rest pass (run.js (node harness)); server/src/app.js /v1; server/test/rest.test.js | Self-hosted server only. |
| 105 | Integrations | AI assistant (task breakdown, voice-to-tasks) (uncertain) | knowledge-based | Partial | ui-flows.js CAP.sample AI clarify; ai-steps | Only inside claude.ai. |
| 106 | Keyboard | Shortcut cheat sheet (?) | knowledge-based | Present | T106 pass (t-todoist.js); main.js helpModal |  |
| 107 | Keyboard | Go-to sequences (g t, g u, g i) | knowledge-based | Present | T107 pass (t-todoist.js); keys.js Todoist preset |  |
| 108 | Keyboard | Keys act on the selected task (priority, complete) | knowledge-based | Present | T108 pass (t-todoist.js); keys.js Todoist preset 1–4, e |  |
| 109 | Keyboard | System-wide Quick Add hotkey | knowledge-based | Native — not testable here | desktop Tauri Ctrl+Shift+Space |  |
| 110 | Platform | Apps for desktop, mobile, watch | knowledge-based | Native — not testable here | desktop/ (Tauri), mobile/ (Capacitor) | Native builds not runnable here; no watch app. |
| 111 | Platform | Home-screen widgets | knowledge-based | Missing | - |  |
| 112 | Platform | Works offline | knowledge-based | Present | T112 pass (t-todoist.js); storage.js local-first | Checked with every network request blocked. |
| 113 | Platform | Sync across devices | knowledge-based | Present | N-sync pass (run.js (node harness)); N-authsync pass (run.js (node harness)); sync.js; server/test/auth-sync.test.js | Needs a user-provided sync target. |
| 114 | Platform | Automatic backups | knowledge-based | Partial | ui-flows.js export-json/restore | Manual backups only. |
| 115 | Platform | Import from CSV / other apps | knowledge-based | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV; importers.js |  |
| 116 | Customisation | Colour themes | knowledge-based | Present | T116 pass (t-todoist.js); bench.js accent colours |  |
| 117 | Customisation | Follow system dark mode | knowledge-based | Present | T117 pass (t-todoist.js); ui-layout.js system theme | Checked at 400px. |
| 118 | Customisation | Hide / show sidebar views | knowledge-based | Present | T118 pass (t-todoist.js); ui-flows.js nav-hide |  |
| 119 | Customisation | Choose the start view | knowledge-based | **Present (fixed)** | TT-20 (app/test/todo-tt.smoke.js) · was: T119 FAIL (t-todoist.js); main.js:268 reads settings.homeRoute before settings load | Fixed in wave 1 (main.js applies the saved start page once settings load); re-checked by a reload test. |
| 120 | Tasks | Markdown in the task description | knowledge-based | Present | T120 pass (t-todoist.js); parity.js notesMarkdownHTML |  |
| 121 | Tasks | Duplicate a task | knowledge-based | Present | T121 pass (t-todoist.js); ui-detail.js d-dup |  |
| 122 | Tasks | Move a task to another project | knowledge-based | Present | T122 pass (t-todoist.js); ui-detail.js #d-proj |  |
| 123 | Tasks | Copy a link that opens the task | knowledge-based | Present | T123 pass (t-todoist.js); ui-detail.js d-copy-link; hash route |  |
| 124 | Tasks | Multi-select and bulk edit | knowledge-based | Present | T124 pass (t-todoist.js); ui-interact.js Ctrl-click; main.js bulk-* |  |
| 125 | Tasks | Drag to reorder tasks by hand | knowledge-based | Partial | ui-project.js listReorder | Only inside project views. |
| 126 | Tasks | Delete tasks (with undo) | knowledge-based | Present | T126 pass (t-todoist.js); ui-views.js Trash | Trellis keeps a 90-day trash. |
| 127 | Tasks | Print a project (uncertain) | knowledge-based | **Present (fixed)** | TT-17 (app/test/todo-tt.smoke.js) · was: - | Print list button on project, filter and smart-list headers (print styles hide the app chrome), plus Email list. |
| 128 | Views | Board layout for Today, Upcoming and filters too (uncertain) | knowledge-based | Partial | ui-project.js projectViewHTML for saved filters | Saved filters and projects only. |
| 129 | Views | Calendar events shown in Today and Upcoming | knowledge-based | Present | T129 pass (t-todoist.js); bench.js calEventsTodayHTML / calEventsDayHTML | Event sources: Google Calendar connector or native ICS feeds. |
| 130 | Sub-tasks | Completing a parent completes its sub-tasks | knowledge-based | **Present (fixed)** | TT-21 (app/test/todo-tt.smoke.js) · was: ui-outline.js:154 toast "Complete them" | Opt-in setting (Settings → Smart lists and completion): completing a task completes its open sub-tasks; off, Trellis offers Complete them in a toast. |
| 131 | Tasks | Reopen a completed task | knowledge-based | Present | T131 pass (t-todoist.js); ui-views.js history toggle → reopenTask |  |
| 132 | Sections | Sections in the Inbox (uncertain) | knowledge-based | Missing | BODY.inbox is a flat list |  |
| 133 | Dates | Type natural language in the task's date field | knowledge-based | **Present (fixed)** | TT-21 (app/test/todo-tt.smoke.js) · was: ui-detail.js dateField uses <input type=date> | A Type a date box in the task details reads phrases (next fri 3pm, in 3 days, Dec 24) and sets the due, planned or start date; the picker stays next to it. |
| 134 | Views | Task counts next to projects and views in the sidebar | knowledge-based | Present | T134 pass (t-todoist.js); ui-base.js navBtn / projectNav counts |  |
| 135 | Projects | Reorder projects in the sidebar by drag | knowledge-based | Partial | T135 FAIL (t-todoist.js); ui-project.js projectsReorder; ui-base.js sidebar sort | Drag reorders the Projects page, but projects without an area are sorted by name in the sidebar, so the sidebar ignores the order (T135). |

## Changed vs previous report (docs/BENCH-CLOSED.md, Todoist section)

Previous: 127 rows: 68 Present, 40 Partial, 16 Missing, 1 Different, 2 N/A (statuses partly from code reading; 37 Present rows browser-verified). Now: 135 rows, 82 Present, coverage 62.1% (75.8% incl. partial).

**Status changes (10):**

| # | Feature | Previous | Now | Reason |
|---|---|---|---|---|
| 7 | "#Project /Section" puts the task in that section | Present | Partial | Page error: "#Project /Section" crashes for sections that only have a title (example data, Todoist CSV imports). Works for sections made in Trellis. |
| 50 | Favourites for projects, labels and filters | Present | Partial | Labels cannot be favourited — a documented aspect is missing. |
| 56 | Share projects, invite people, roles | N/A (web) | Missing | Collaboration rows (sharing, assignment, Outlook/Planner) are scored Missing, not N/A: they are out of scope for a single-user app but entirely possible on the web, and the rubric reserves N/A for things a web page cannot do. |
| 60 | Reorder sections | Partial | Present | Section reordering now exists (arrow buttons and drag grip); tested. |
| 70 | Open a label to see its tasks | Present | Partial | Clicking a tag in Contexts & Tags gives "0 results" because "#tag" is read as a project. |
| 73 | Query words today / overdue / tomorrow / no date | Present | Partial | Todoist-mode quick add stores the date as `planned`, but the filter words only look at `due`. |
| 76 | Query atoms p1, #project, @label | Present | Partial | "@label" in filters matches contexts, while Todoist-mode @label creates a tag. |
| 109 | System-wide Quick Add hotkey | Partial | Native — not testable here | Desktop-only (Tauri); rubric scores native-only rows as not testable. |
| 110 | Apps for desktop, mobile, watch | Partial | Native — not testable here | Native builds; rubric scores native-only rows as not testable. |
| 119 | Choose the start view | Present | Missing | The start-view setting is ignored at startup (main.js:268 reads it before settings load). |

**Rows added (8):** #128 Board layout for Today, Upcoming and filters too (Partial); #129 Calendar events shown in Today and Upcoming (Present); #130 Completing a parent completes its sub-tasks (Partial); #131 Reopen a completed task (Present); #132 Sections in the Inbox (Missing); #133 Type natural language in the task's date field (Missing); #134 Task counts next to projects and views in the sidebar (Present); #135 Reorder projects in the sidebar by drag (Partial).

**Rows removed:** none. The old duplicate concern (row 12 {deadline} vs row 21 deadlines, row 13 duration token vs row 22 duration) was checked: each pair is a token vs a data-model/display behaviour, so both stay.

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Fix "#Project /Section" crash on title-only sections (7) — use `x.title || x.name` in parse.js:783/537/898 | S | A page error that loses the task; hits every user who imported from Todoist. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 2 | Make filter words respect the Todoist "date" (planned) and @ = label in Todoist mode (73, 74, 76) | S | Todoist users' first filters ("today", "@errands") silently miss tasks they just added. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 3 | Start view setting ignored on load (119) | S | Saved setting has no effect. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 4 | Tag click in Contexts & Tags shows 0 results (70) | S | Label view is a core Todoist navigation path. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 5 | Filter syntax: /section, comma-separated lists, ##project, due before:/after:, subtask (78, 80, 77, 75, 81) | M | Power users port Todoist filters verbatim. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 6 | Quick add in Todoist mode: "!" reminders and a description line (11, 14); natural language in the date field (133) | S | Common Todoist capture habits. **Partly closed: ! reminders (11) and typed dates (133); the description line (14) is open.** |
| 7 | Sidebar honours manual project order; favourite labels; inbox sections (135, 50, 132) | S | Navigation polish. |
| 8 | Calendar layout inside projects; board layout for Today/Upcoming; drag between days in Upcoming (54, 128, 41) | M | Todoist 2024+ layouts. **Drag between days (41) closed; 54 and 128 open.** |
| 9 | Reschedule-overdue button and complete-parent-completes-children (23, 130) | S | Daily-use shortcuts. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 10 | Project comments, section archive, global activity log (53, 61, 87) | M | Project housekeeping. |
| 11 | Two-way Google/Outlook calendar sync (96, 97) | L | Big integration; currently one-way/read-only. |
| 12 | Sharing and collaboration (56, 10, 85) | L | Requires multi-user server model. |

## Auditor notes

- Collaboration rows (sharing, assignment, Outlook/Planner) are scored Missing, not N/A: they are out of scope for a single-user app but entirely possible on the web, and the rubric reserves N/A for things a web page cannot do.
- Location reminders are the only N/A row: geofencing needs native code and none exists.
- Bugs found during testing (not in the previous report): parse.js crash on title-only sections (T7b, page error); start view ignored (T119); tag click shows 0 results (T70); sidebar ignores manual order for area-less projects (T135); Todoist-mode dates invisible to the "today" filter (T73).
- T11 and T14 are informational checks confirming the stated Partial gaps (they are recorded as FAIL in results.json by design).
