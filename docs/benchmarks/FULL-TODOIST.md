# Full benchmark (round 2): Trellis vs Todoist

- **Reference tool:** Todoist (closed source)
- **Source basis:** knowledge-based — the help site is unreachable from this container, so the checklist comes from the auditor's knowledge of Todoist as of 2025–2026. Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-16
- **Trellis commit:** `e27fa60` (branch feat/sync-and-native)
- **Round:** 2 (independent re-audit). Round-1 report: `scratchpad/fullbench/round1/FULL-TODOIST.md` (commit 103e6cb). Builder claims checked: `docs/benchmarks/FULL-TODOIST.md` rows marked "Present (fixed)" — treated as unverified; every status below comes from my own tests.
- **Method:** RUBRIC.md. Playwright/Chromium on file:///home/user/trellis/app/index.html (local mode), clock pinned to 2026-11-16 10:00, 1280×860 (400×860 and dark mode for layout rows). Any page error fails a check. Server/sync rows ran the real Node test suites. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"` (Mindwtr syntax is now the default). All round-1 tests were re-run on this commit. Scripts in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (`node run.js` runs node, todoist, mstodo, round2), tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js` (round-2 tests: R = Todoist, Q = To Do; G = code probes in run.js), results `results.json` (round 1: `results-round1.json`), report `build2.js` + `rows-todoist.js`.

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 2** | 141 | 103 | 25 | 8 | 2 | 1 | 2 | 138 | **74.6%** | **83.7%** |
| Round 1 (same 135 rows, round-1 statuses) | 135 | 82 | 36 | 13 | 1 | 1 | 2 | 132 | 62.1% | 75.8% |
| Builder claim (docs/benchmarks) | 135 | 98 | | | | | | 132 | 74.2% | 83.7% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same. 133 rows carry a test id; 104 of those pass every check (the others are failing checks or INFO probes that document a Partial/Missing gap).

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick add | 19 | 15 | 4 | 0 | 0 | 0 | 0 | 78.9% | 89.5% |
| Dates | 7 | 5 | 2 | 0 | 0 | 0 | 0 | 71.4% | 85.7% |
| Recurring | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 6 | 3 | 2 | 0 | 0 | 1 | 0 | 60.0% | 80.0% |
| Views | 13 | 10 | 3 | 0 | 0 | 0 | 0 | 76.9% | 88.5% |
| Projects | 11 | 8 | 2 | 1 | 0 | 0 | 0 | 72.7% | 81.8% |
| Collaboration | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0.0% | 0.0% |
| Sections | 7 | 4 | 0 | 2 | 1 | 0 | 0 | 57.1% | 57.1% |
| Sub-tasks | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Priorities | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Labels | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 11 | 9 | 2 | 0 | 0 | 0 | 0 | 81.8% | 90.9% |
| Comments | 3 | 2 | 0 | 1 | 0 | 0 | 0 | 66.7% | 66.7% |
| History | 3 | 2 | 1 | 0 | 0 | 0 | 0 | 66.7% | 83.3% |
| Productivity | 5 | 4 | 1 | 0 | 0 | 0 | 0 | 80.0% | 90.0% |
| Templates | 2 | 1 | 1 | 0 | 0 | 0 | 0 | 50.0% | 75.0% |
| Integrations | 10 | 3 | 5 | 1 | 1 | 0 | 0 | 30.0% | 55.0% |
| Keyboard | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Platform | 6 | 3 | 1 | 1 | 0 | 0 | 1 | 60.0% | 70.0% |
| Customisation | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 10 | 8 | 1 | 1 | 0 | 0 | 0 | 80.0% | 85.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Round 1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|
| 1 | Quick add | Quick Add: a one-line composer reachable from any view (q / + button) | knowledge-based | Present | Present | T1 pass (t-todoist.js); ui-base.js renderHead #qa; keys.js q |  |
| 2 | Quick add | Natural-language dates ("tomorrow", "in 3 days", "next fri") set the task date | knowledge-based | Present | Present | T2 pass (t-todoist.js); parse.js scanDates | Todoist-mode dates are stored as `planned` (Todoist "date"), not `due`; see rows 73–74 for the knock-on effect in filters. |
| 3 | Quick add | Natural-language times ("at 5pm", "17:00") set a time on the date | knowledge-based | Present | Present | T3 pass (t-todoist.js); parse.js TIME_PATS |  |
| 4 | Quick add | Recognised tokens are highlighted inline in the text while typing | knowledge-based | Present (fixed) | Partial | R4 FAIL (t-round2.js); UX-04 (app/test/ui-extra.smoke.js; js/ui-extra.js) | Recognised tokens (dates, priority, labels, project, estimate…) are highlighted inside the composer as you type, coloured by kind, in every quick-add style and in the capture sheet; the preview chips stay below. Off switch in Settings → Quick add. |
| 5 | Quick add | #Project files the task in an existing project | knowledge-based | Present | Present | T5 pass (t-todoist.js); parse.js todoist branch findProjectPrefix |  |
| 6 | Quick add | Unknown #Name offers to create that project (uncertain) | knowledge-based | Present | Present | T6 pass (t-todoist.js); parse.js newProjectName → ui-base.js fieldsFromParsed | Trellis creates it without asking. |
| 7 | Quick add | "#Project /Section" puts the task in that section | knowledge-based | Present ¹ | Partial | T7 pass (t-todoist.js); T7b pass (t-todoist.js); R7 pass (t-round2.js); parse.js todoist /Section (title \|\| name) | Sections that only have a title (example data, Todoist CSV imports) now work with no page error (T7b, R7). |
| 8 | Quick add | @label adds labels | knowledge-based | Present | Present | T8 pass (t-todoist.js); parse.js todoist addTag |  |
| 9 | Quick add | p1–p4 set priority (p1 = most urgent, red) | knowledge-based | Present | Present | T9 pass (t-todoist.js); parse.js TODOIST_P; .check.p1 |  |
| 10 | Quick add | +name assigns the task to a collaborator | knowledge-based | Partial | Partial | R10 INFO (t-round2.js); parse.js takeGreedy("+", people) | Sets a free-text assignee; there are no collaborators or sharing. |
| 11 | Quick add | "!" token adds a reminder (!3pm, !30 min before) | knowledge-based | Present ¹ | Partial | R11 pass (t-round2.js); parse.js todoist "!" reminder token | !3pm sets an absolute reminder; !30 min before / !1h before are turned into absolute reminders before the task time. The 10:10 reminder fired in the test. |
| 12 | Quick add | {date} sets a deadline separate from the date | knowledge-based | Present | Present | T12 pass (t-todoist.js); parse.js deadlineVal → due, plain date → planned |  |
| 13 | Quick add | "for 45 min" / "for 1h 30m" sets a duration | knowledge-based | Present | Present | T13 pass (t-todoist.js); parse.js todoist duration → estimate |  |
| 14 | Quick add | Description line in the composer | knowledge-based | Present | Partial | R14 pass (t-round2.js); ui-sp-vik.js add-bar note field (note button / Alt+2) | The description is a note field in the add-bar under the composer (its button shows while the composer is focused), not a second line inside the box. |
| 15 | Quick add | Pasting several lines offers to add each line as a task | knowledge-based | Present | Present | T15 pass (t-todoist.js); ui-base.js quickAdd + QuickAdd.parseBatch |  |
| 16 | Quick add | Click a highlighted token to keep it as plain text | knowledge-based | Present (fixed) | Partial | R16 INFO (t-round2.js); UX-04 (app/test/ui-extra.smoke.js; js/ui-extra.js) | Clicking a highlighted token un-highlights it: it stays in the title as typed and sets no field (preview chips update); clicking it again re-highlights. The choice follows edits elsewhere in the text. Backslash escapes still work. |
| 17 | Quick add | Setting to turn off smart date recognition | knowledge-based | Present | Present | T17 pass (t-todoist.js); settings.detectDates (ui-flows.js:952) |  |
| 18 | Quick add | Typing # or @ suggests matching projects / labels | knowledge-based | Present | Present | T18 pass (t-todoist.js); ui-interact.js token suggestions (todoist: # project, @ tag, + person) |  |
| 19 | Dates | Date picker with Today / Tomorrow / Next week / No date shortcuts and a calendar | knowledge-based | Present | Present | T19 pass (t-todoist.js); ui-detail.js QDATES d-qdate + date input | No "This weekend" chip. |
| 20 | Dates | Time zone per task (floating or fixed) | knowledge-based | Partial | Partial (improved) | G-tz INFO (run.js code probe); IX-07 (app/test/i18n-extra.smoke.js); CONTRACT: Time zone | All times float; there is now an app-wide time-zone setting (Today, overdue and reminders follow it), but no fixed zone per task. |
| 21 | Dates | Separate "date" (plan) and "deadline" (must finish by), both shown | knowledge-based | Present | Present | T21 pass (t-todoist.js); task.planned + due; ui-base.js BODY.today plannedTodayList |  |
| 22 | Dates | Timed tasks have a duration shown as a block in calendar layouts | knowledge-based | Present | Present | T22 pass (t-todoist.js); ui-calendar.js calItems (estimate as duration) |  |
| 23 | Dates | One-click "Reschedule" of all overdue tasks in Today | knowledge-based | Present ¹ | Partial | R23 pass (t-round2.js); ui-todo-tt.js tt-resched | Reschedule on Today's Overdue group moves every past-deadline task to Today / Tomorrow / Next week / a date, keeps times, with Undo. A Todoist-mode task whose *date* passed never reaches the Overdue group (it rolls into "Planned for today", R23b), so the button does not touch it; that difference is scored under row 73. |
| 24 | Dates | Smart reschedule suggestions (suggested days by load) | knowledge-based | Partial | Partial | R24 FAIL (t-round2.js); ui-calendar.js drag; Schedule planner | No suggested-day picker in the date menu. |
| 25 | Recurring | Recurring phrases in Quick Add (every day / week / monday / month) | knowledge-based | Present | Present | T25 pass (t-todoist.js); parse.js REP_SRC/ruleFromPhrase |  |
| 26 | Recurring | Complex patterns: every 2nd tue, last day, weekday, every 3 months | knowledge-based | Present | Present | T26 pass (t-todoist.js); parse.js nthWeekday / byMonthDay -1 |  |
| 27 | Recurring | "every!" schedules the next date from completion | knowledge-based | Present | Present | T27 pass (t-todoist.js); parse.js every! → strategy fluid |  |
| 28 | Recurring | "starting …", "until …", "for N times" bound the series | knowledge-based | Present | Present | T28 pass (t-todoist.js); parse.js repeatModifiers |  |
| 29 | Recurring | Completing a recurring task moves it to the next date | knowledge-based | Present | Present | T29 pass (t-todoist.js); core.js completeTask + recur.js | Trellis closes the instance and creates a new one; comments stay on the old instance. |
| 30 | Recurring | Skip one occurrence / complete forever | knowledge-based | Present | Present | T30 pass (t-todoist.js); ui-detail.js d-skip, d-cancel-series |  |
| 31 | Reminders | Reminder at a set date and time, shown when due | knowledge-based | Present | Present | T31 pass (t-todoist.js); ui-detail.js rem-custom; reminders.js |  |
| 32 | Reminders | Relative reminder ("15 min before") that fires | knowledge-based | Present | Present | T32 pass (t-todoist.js); reminders.js rel anchor due |  |
| 33 | Reminders | Automatic default reminder for timed tasks | knowledge-based | Present | Present | T33 pass (t-todoist.js); settings.remindAtDue; activeReminderTimes |  |
| 34 | Reminders | Location reminders (arrive / leave) | knowledge-based | N/A (web) | N/A (web) | task.location is text only | Needs geofencing; not possible in a web page and no native code exists. |
| 35 | Reminders | Push / desktop notifications on every device, app closed | knowledge-based | Partial | Partial | Notification API while open; platform.js native scheduling | Web: only while the page is open. Native scheduling not testable here. |
| 36 | Reminders | Email reminders / daily digest by email | knowledge-based | Partial | Partial | G-emailrem INFO (run.js code probe); reminders.js in-app digests | In-app only, no email. |
| 37 | Views | Inbox as the default capture list | knowledge-based | Present | Present | T37 pass (t-todoist.js); ui-base.js BODY.inbox |  |
| 38 | Views | Today: overdue first, then today | knowledge-based | Present | Present | T38 pass (t-todoist.js); ui-base.js BODY.today |  |
| 39 | Views | Upcoming: tasks day by day | knowledge-based | Present | Present | T39 pass (t-todoist.js); ui-base.js BODY.upcoming | Range chips (7/14/30, custom) instead of an endless list with a week strip. |
| 40 | Views | Calendar layout (month / week) for scheduled tasks | knowledge-based | Present | Present | T40 pass (t-todoist.js); ui-calendar.js | Separate Calendar route rather than a layout of Upcoming. |
| 41 | Views | Drag tasks between days in Upcoming | knowledge-based | Partial ¹ | Partial | R41 pass (t-round2.js); R41b FAIL (t-round2.js); ui-todo-tt.js Upcoming day-group drop targets | Dragging a task onto another day group works (time kept, Undo; R41). Upcoming lists only days that already hold tasks, so an empty day cannot be a drop target (R41b). Todoist shows every day and you can drop on any of them. |
| 42 | Views | Group by and sort by in a view | knowledge-based | Present | Present | T42 pass (t-todoist.js); ui-base.js listToolbarHTML |  |
| 43 | Views | Per-view filter by priority / label / assignee / date | knowledge-based | Present (fixed) | Partial | R43 FAIL (t-round2.js); ui-base.js filterBodyHTML (Focus, Next, Board); VX-01 views-extra.smoke.js (js/views-extra.js) | Filters popover (priority, labels, contexts, assignee, date, project) in Today, Upcoming and project pages, each with its own state. |
| 44 | Views | Show / hide completed tasks in a project | knowledge-based | Present | Present | T44 pass (t-todoist.js); ui-project.js doneToggle |  |
| 45 | Views | Search tasks by name and description | knowledge-based | Present | Present | T45 pass (t-todoist.js); ui-base.js BODY.search |  |
| 46 | Views | Command menu (Ctrl/Cmd+K) | knowledge-based | Present | Present | T46 pass (t-todoist.js); ui-plane.js openPalette |  |
| 47 | Projects | Create projects | knowledge-based | Present | Present | T47 pass (t-todoist.js); core.js createProject; new-project modal |  |
| 48 | Projects | Sub-projects nested in the sidebar | knowledge-based | Present | Present | T48 pass (t-todoist.js); ui-base.js projectNav depth |  |
| 49 | Projects | Colour per project | knowledge-based | Present | Present | T49 pass (t-todoist.js); project.color → sidebar dot |  |
| 50 | Projects | Favourites for projects, labels and filters | knowledge-based | Present (fixed) | Partial | R50 FAIL (t-round2.js); ui-project.js pj-fav, pj-f-fav; OX-S04 (app/test/org-extra.smoke.js) | Projects, saved filters and now labels can be favourited (star on the Tags page and on a label's page); favourite labels lead the sidebar Tags group. |
| 51 | Projects | Archive and unarchive a project | knowledge-based | Present | Present | T51 pass (t-todoist.js); ui-project.js pj-archive |  |
| 52 | Projects | Project description | knowledge-based | Present | Present | T52 pass (t-todoist.js); project.notes |  |
| 53 | Projects | Comments on a project | knowledge-based | Present (fixed) | Missing | R53 FAIL (t-round2.js); -; OX-S10 (app/test/org-extra.smoke.js) | Project page Comments panel: add and delete comments on the project (stored on the project, synced); they also appear in the activity log. |
| 54 | Projects | Switch a project between list, board and calendar layouts | knowledge-based | Present (fixed) | Partial | R54 FAIL (t-round2.js); ui-project.js KINDS list/kanban/table/gantt; VX-09 views-extra.smoke.js (js/views-extra.js) | Project pages offer a Calendar layout (month grid + No date tray, drag to plan); Views → Add a view lists Calendar. |
| 55 | Projects | Duplicate a project with its tasks | knowledge-based | Present | Present | T55 pass (t-todoist.js); core.js duplicateProject |  |
| 56 | Collaboration | Share projects, invite people, roles | knowledge-based | Missing | Missing | G-share INFO (run.js code probe); no sharing in app or server | Single-user by design, but sharing is possible on the web, so not N/A. |
| 57 | Sections | Sections inside a project | knowledge-based | Present | Present | T57 pass (t-todoist.js); ui-project.js listViewHTML |  |
| 58 | Sections | Add a task directly in a section | knowledge-based | Present | Present | T58 pass (t-todoist.js); ui-project.js pj-sec-add |  |
| 59 | Sections | Collapse a section | knowledge-based | Present | Present | T59 pass (t-todoist.js); ui-project.js pj-twist |  |
| 60 | Sections | Reorder sections | knowledge-based | Present | Present | T60 pass (t-todoist.js); ui-project.js pj-sec-move + section drag grip |  |
| 61 | Sections | Archive a finished section | knowledge-based | Present (fixed) | Missing | R61 FAIL (t-round2.js); -; FX-12 (app/test/fixes-ui.smoke.js); OX-S08 (app/test/org-extra.smoke.js) | Archive section (js/fixes-ui.js: completes its open tasks and files the section away, with Undo); archived sections are listed under the project ("Archived sections") and can be unarchived. Inbox sections can be archived too (OX-S09). |
| 62 | Sections | In board layout, sections are the columns | knowledge-based | Different by design | Different by design | ui-project.js kanban buckets | Board columns are separate buckets, not the list sections. |
| 63 | Sub-tasks | Sub-tasks shown indented under the parent | knowledge-based | Present | Present | T63 pass (t-todoist.js); ui-outline.js nestedRowsHTML |  |
| 64 | Sub-tasks | Indent / outdent to make a sub-task | knowledge-based | Present | Present | T64 pass (t-todoist.js); T64k pass (t-todoist.js); ui-outline.js indentTask/outdentTask, Tab/Shift+Tab | No drag-to-indent. |
| 65 | Sub-tasks | Parent shows a done/total sub-task count | knowledge-based | Present | Present | T65 pass (t-todoist.js); ui-outline.js subCountHTML |  |
| 66 | Sub-tasks | Collapse a parent's sub-tasks | knowledge-based | Present | Present | T66 pass (t-todoist.js); ui-outline.js sub-twist |  |
| 67 | Priorities | Four priorities with distinct colours | knowledge-based | Present | Present | T67 pass (t-todoist.js); core prioClass .check.p1–p4 |  |
| 68 | Labels | Labels on tasks | knowledge-based | Present | Present | T68 pass (t-todoist.js); ui-detail.js d-newtag |  |
| 69 | Labels | Colour per label | knowledge-based | Present | Present | T69 pass (t-todoist.js); settings.tagColors → .m-label |  |
| 70 | Labels | Open a label to see its tasks | knowledge-based | Present ¹ | Partial | T70 pass (t-todoist.js); ui-flows.js tag click → tag: search |  |
| 71 | Labels | Rename and delete labels | knowledge-based | Present | Present | T71 pass (t-todoist.js); ui-flows.js tag-rename / tag-del | Renaming onto an existing label merges them. |
| 72 | Filters | Saved custom filters with a query | knowledge-based | Present | Present | T72 pass (t-todoist.js); save-search → filter page |  |
| 73 | Filters | Query words today / overdue / tomorrow / no date | knowledge-based | Partial ¹ | Partial | T73 pass (t-todoist.js); R73b FAIL (t-round2.js); parse.js compileTrellis date words (planned + due) | "today", "tomorrow" and "N days" now include the planned date (the Todoist "date"; T73 passes). "overdue" still means a past deadline only: a Todoist-mode task whose date has passed is not returned by "overdue" (R73b) and appears under "Planned for today" instead of Overdue (R23b). In Todoist that is the most common kind of overdue task. |
| 74 | Filters | Query "7 days" / next N days | knowledge-based | Present | Present | T74 pass (t-todoist.js); parse.js compileTrellis /(\d+) days/ | Same planned-date caveat as row 73. |
| 75 | Filters | Query "due before: date" / "due after: date" | knowledge-based | Present ¹ | Partial | R75 pass (t-round2.js); parse.js todoistAtom due before:/after:, date before: |  |
| 76 | Filters | Query atoms p1, #project, @label | knowledge-based | Present ¹ | Partial | T76 pass (t-todoist.js); parse.js @label = tag in Todoist mode |  |
| 77 | Filters | ##project includes sub-projects | knowledge-based | Present ¹ | Partial | R77 pass (t-round2.js); parse.js todoistAtom ## |  |
| 78 | Filters | Query /section | knowledge-based | Present ¹ | Missing | T78 pass (t-todoist.js); R78 pass (t-round2.js); parse.js todoistAtom /section, /*, !/* |  |
| 79 | Filters | Boolean & \| ! and parentheses | knowledge-based | Present | Present | T79 pass (t-todoist.js); compileTrellis tokenizer |  |
| 80 | Filters | Comma shows several lists in one filter ("today, overdue") | knowledge-based | Present ¹ | Missing | T80 pass (t-todoist.js); R80 pass (t-round2.js); parse.js splitLists; ui-todo-tt.js partsHTML | One group per comma-separated part. |
| 81 | Filters | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | knowledge-based | Present ¹ | Partial | R81 pass (t-round2.js); parse.js todoistAtom | "assigned to: me" returns every task (single-user: there is no assignment model). |
| 82 | Filters | Filter colours and favourites | knowledge-based | Partial | Partial | pj-f-fav; bench.js filter icons | No filter colour. |
| 83 | Comments | Comment thread on a task | knowledge-based | Present | Present | T83 pass (t-todoist.js); ui-detail.js d-cmt |  |
| 84 | Comments | File attachments on comments/tasks | knowledge-based | Present | Partial | Q30 pass (t-round2.js); mindwtr-gaps.js localAttach (files up to 5 MB kept in the task) | Works in local mode now (wave 1), survives a reload. Files attach to the task, not to an individual comment; 5 MB per file without an asset store. |
| 85 | Comments | Voice notes, emoji reactions, @mentions | knowledge-based | Missing | Missing | G-react INFO (run.js code probe); - |  |
| 86 | History | Browse completed tasks | knowledge-based | Present | Present | T86 pass (t-todoist.js); ui-views.js BODY.history |  |
| 87 | History | Activity log across projects | knowledge-based | Present (fixed) | Partial | R87 FAIL (t-round2.js); ui-detail.js per-task activity; OX-S11 (app/test/org-extra.smoke.js), OX-U05 (app/test/org-extra.test.js) | Activity route (Extras → Activity): added / completed / changed / deleted events and project comments across all projects, grouped by day, filter by event type and project, task names open the task. |
| 88 | History | Undo from the toast after complete/delete | knowledge-based | Present | Present | T88 pass (t-todoist.js); main.js S.lastUndo, toast undo |  |
| 89 | Productivity | Karma points and levels | knowledge-based | Partial | Partial | R89 FAIL (t-round2.js); ui-views.js:312 points 5/task + 10/streak day | No karma loss for overdue tasks, no trend graph. |
| 90 | Productivity | Daily goal with streak | knowledge-based | Present | Present | T90 pass (t-todoist.js); ui-views.js BODY.progress |  |
| 91 | Productivity | Weekly goal | knowledge-based | Present | Present | T91 pass (t-todoist.js); bench.js progressExtrasHTML |  |
| 92 | Productivity | Days off / vacation protect the streak | knowledge-based | Present | Present | T92 pass (t-todoist.js); bench.js isDayOff/goalStreak |  |
| 93 | Productivity | Completed-per-day chart | knowledge-based | Present | Present | T93 pass (t-todoist.js); ui-views.js last-7-days bars |  |
| 94 | Templates | Save a project as a template and start new projects from it | knowledge-based | Present | Present | T94 pass (t-todoist.js); templates.js |  |
| 95 | Templates | Export / import a project as a CSV template | knowledge-based | Partial | Present (fixed) | IO-S07 (io-extra.smoke.js); IO-U12 (io-extra.test.js); importers.js todoist CSV import | Settings → Data → Export formats: Todoist CSV (ZIP, one file per project) and "Export as Todoist template (CSV)" for one project (no dates/assignees); both re-import with the Todoist importer. |
| 96 | Integrations | Two-way Google Calendar sync | knowledge-based | Present (fixed) | Partial | G-gcal2 INFO (run.js code probe); reminders.js GCal mirror (connector); parity.js overlay; GX-U01 (app/test/integrations-extra.test.js), GX-S02 (app/test/integrations-extra.smoke.js) | Two-way Google Calendar sync through the claude.ai connector, opt-in per project (and tasks without a project): dated tasks become events (timed start/due → timed event with the estimate, date-only → all-day), event moves/renames update the task, task edits update the event, newest change wins, completing/deleting removes the event, deleting the event clears the date; optional import of new events from a dedicated calendar; auto every 15 min / after edits. |
| 97 | Integrations | Outlook calendar sync | knowledge-based | Present (fixed) | Partial | G-gcal2 INFO (run.js code probe); platform.js ICS overlay; server ics.js; GX-U02 (app/test/integrations-extra.test.js); CD-01..11 (server/test/caldav.test.js) | Two-way Outlook / Microsoft 365 calendar sync over Microsoft Graph (same engine as Google: create/update/delete, newest wins) in the apps and PWA with a Microsoft sign-in (PKCE) or token; Apple/Thunderbird/DAVx5 sync tasks through the server's CalDAV. Not on the claude.ai page (no Outlook connector there). |
| 98 | Integrations | Calendar feed (ICS) of your tasks (uncertain) | knowledge-based | Present | Present | N-ics pass (run.js node harness); server/src/ics.js; server/test/rest.test.js "calendar feed" | Needs the self-hosted server. |
| 99 | Integrations | Forward an email to create a task | knowledge-based | Present | Present | N-email pass (run.js node harness); server/src/email-in.js; server/test/email-in.test.js | Needs the self-hosted server and an inbound-mail service. |
| 100 | Integrations | Gmail / Outlook add-ins | knowledge-based | Missing | Missing | G-addin INFO (run.js code probe); - |  |
| 101 | Integrations | Slack, Zapier, IFTTT and similar apps | knowledge-based | Partial | Partial | G-zapier INFO (run.js code probe); server REST + MCP | No ready-made apps. |
| 102 | Integrations | Browser extension to add the current page | knowledge-based | Different by design | Missing | R102 pass (t-round2.js); ui-sp-vik.js bookmarklet (?title=&url=) in Settings → Integrations | No extension, but a bookmarklet opens Trellis with an add dialog prefilled with the page title and URL; the task keeps the link (R102). Same goal, different mechanism. |
| 103 | Integrations | Voice assistants (Siri / Google / Alexa) | knowledge-based | Partial | Partial | Apple Shortcuts → trellis://add | Siri via a Shortcut only. |
| 104 | Integrations | Public REST API | knowledge-based | Present | Present | N-rest pass (run.js node harness); server/src/app.js /v1; server/test/rest.test.js | Self-hosted server only. |
| 105 | Integrations | AI assistant (task breakdown, voice-to-tasks) (uncertain) | knowledge-based | Partial | Partial | ui-flows.js CAP.sample AI clarify; ai-steps | Only inside claude.ai. |
| 106 | Keyboard | Shortcut cheat sheet (?) | knowledge-based | Present | Present | T106 pass (t-todoist.js); main.js helpModal |  |
| 107 | Keyboard | Go-to sequences (g t, g u, g i) | knowledge-based | Present | Present | T107 pass (t-todoist.js); keys.js Todoist preset |  |
| 108 | Keyboard | Keys act on the selected task (priority, complete) | knowledge-based | Present | Present | T108 pass (t-todoist.js); keys.js Todoist preset 1–4, e |  |
| 109 | Keyboard | System-wide Quick Add hotkey | knowledge-based | Native — not testable here | Native — not testable here | desktop Tauri Ctrl+Shift+Space |  |
| 110 | Platform | Apps for desktop, mobile, watch | knowledge-based | Native — not testable here | Native — not testable here | desktop/ (Tauri), mobile/ (Capacitor) | Native builds not runnable here; no watch app. |
| 111 | Platform | Home-screen widgets | knowledge-based | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 112 | Platform | Works offline | knowledge-based | Present | Present | T112 pass (t-todoist.js); storage.js local-first | Checked with every network request blocked. |
| 113 | Platform | Sync across devices | knowledge-based | Present | Present | N-sync pass (run.js node harness); N-authsync pass (run.js node harness); sync.js; server/test/auth-sync.test.js | Needs a user-provided sync target. |
| 114 | Platform | Automatic backups | knowledge-based | Partial | Present (fixed) | IO-S08 (io-extra.smoke.js); mindwtr-gaps.js recovery snapshots | Periodic automatic backups on this device (daily by default, configurable, rotating), plus the recovery snapshots before risky actions; restore and download from Settings → Data. |
| 115 | Platform | Import from CSV / other apps | knowledge-based | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV; importers.js |  |
| 116 | Customisation | Colour themes | knowledge-based | Present | Present | T116 pass (t-todoist.js); bench.js accent colours |  |
| 117 | Customisation | Follow system dark mode | knowledge-based | Present | Present | T117 pass (t-todoist.js); ui-layout.js system theme | Checked at 400px. |
| 118 | Customisation | Hide / show sidebar views | knowledge-based | Present | Present | T118 pass (t-todoist.js); ui-flows.js nav-hide |  |
| 119 | Customisation | Choose the start view | knowledge-based | Present ¹ | Missing | T119 pass (t-todoist.js); main.js start page applied after settings load |  |
| 120 | Tasks | Markdown in the task description | knowledge-based | Present | Present | T120 pass (t-todoist.js); parity.js notesMarkdownHTML |  |
| 121 | Tasks | Duplicate a task | knowledge-based | Present | Present | T121 pass (t-todoist.js); ui-detail.js d-dup |  |
| 122 | Tasks | Move a task to another project | knowledge-based | Present | Present | T122 pass (t-todoist.js); ui-detail.js #d-proj |  |
| 123 | Tasks | Copy a link that opens the task | knowledge-based | Present | Present | T123 pass (t-todoist.js); ui-detail.js d-copy-link; hash route |  |
| 124 | Tasks | Multi-select and bulk edit | knowledge-based | Present | Present | T124 pass (t-todoist.js); ui-interact.js Ctrl-click; main.js bulk-* |  |
| 125 | Tasks | Drag to reorder tasks by hand | knowledge-based | Present (fixed) | Partial | R125 FAIL (t-round2.js); R125k pass (t-round2.js); ui-project.js listReorder; ui-sp-vik.js Ctrl+Shift+↑/↓; VX-11 views-extra.smoke.js (js/views-extra.js) | Rows can be dragged to reorder in every list (Inbox, Next, Today…), stored like the keyboard order; subtasks reorder within their parent. |
| 126 | Tasks | Delete tasks (with undo) | knowledge-based | Present | Present | T126 pass (t-todoist.js); ui-views.js Trash | Trellis keeps a 90-day trash. |
| 127 | Tasks | Print a project (uncertain) | knowledge-based | Present ¹ | Missing | R127 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 128 | Views | Board layout for Today, Upcoming and filters too (uncertain) | knowledge-based | Present (fixed) | Partial | R128 FAIL (t-round2.js); ui-project.js projectViewHTML for saved filters; VX-02 views-extra.smoke.js (js/views-extra.js) | Today and Upcoming have a List/Board toggle (remembered per device); board shows day columns with drag between days. |
| 129 | Views | Calendar events shown in Today and Upcoming | knowledge-based | Present | Present | T129 pass (t-todoist.js); bench.js calEventsTodayHTML / calEventsDayHTML | Event sources: Google Calendar connector or native ICS feeds. |
| 130 | Sub-tasks | Completing a parent completes its sub-tasks | knowledge-based | Present ¹ | Partial | R130 pass (t-round2.js); ui-todo-tt.js completeSubtasks setting | Opt-in setting (Settings → Smart lists and completion); off, a toast offers "Complete them". |
| 131 | Tasks | Reopen a completed task | knowledge-based | Present | Present | T131 pass (t-todoist.js); ui-views.js history toggle → reopenTask |  |
| 132 | Sections | Sections in the Inbox (uncertain) | knowledge-based | Present (fixed) | Missing | R132 FAIL (t-round2.js); BODY.inbox is a flat list; OX-S09 (app/test/org-extra.smoke.js) | Inbox sections: Add section in the Inbox, rename, reorder, archive, delete (tasks kept); add a task straight into a section or pick the section in the task details. |
| 133 | Dates | Type natural language in the task's date field | knowledge-based | Present ¹ | Missing | R133 pass (t-round2.js); ui-todo-tt.js tt-nldate (drawer "Type a date") | Separate "Type a date" box next to the pickers; sets planned (Todoist mode default), due or start. |
| 134 | Views | Task counts next to projects and views in the sidebar | knowledge-based | Present | Present | T134 pass (t-todoist.js); ui-base.js navBtn / projectNav counts |  |
| 135 | Projects | Reorder projects in the sidebar by drag | knowledge-based | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); ui-base.js sidebar order; sidebar project drag | Sidebar follows the manual order and projects can be dragged within the sidebar. |
| 136 | Tasks | Add a task directly above or below another from its menu | knowledge-based | Missing | (new row) | R136 FAIL (t-round2.js); task context menu | Menu has no "Add task above/below" (R136). |
| 137 | Quick add | Editing a task name re-reads tokens (date, #project, @label, p1) | knowledge-based | Partial | (new row) | R137 FAIL (t-round2.js); ui-sp-vik.js reparseTitle (detectDates: false) | Labels, priority and project are re-read on edit; dates are deliberately not ("Edit me tomorrow" keeps the word, no date set; R137). |
| 138 | Projects | Delete a project | knowledge-based | Present | (new row) | M19 pass (t-mstodo.js); ui-project.js pj-del (to Trash) |  |
| 139 | Customisation | Start-of-week setting used by dates and calendars | knowledge-based | Present | (new row) | M53 pass (t-mstodo.js); R139 pass (t-round2.js); settings.weekStart |  |
| 140 | Recurring | Recurring with a time of day ("every weekday at 9am") | knowledge-based | Present | (new row) | R140 pass (t-round2.js); parse.js |  |
| 141 | Keyboard | Shortcut on the selected task opens its date ("t" = schedule) | knowledge-based | Present | (new row) | R141 pass (t-round2.js); keys.js Todoist preset t → #d-planned |  |

¹ Builders claim this row is "Present (fixed)".

## Changed vs round 1

Round 1 (commit 103e6cb): 135 rows, 82 Present, 62.1% (75.8% incl. partial). Round 2 (commit e27fa60): 141 rows, 103 Present, 74.6% (83.7% incl. partial).

**Status changes (18):**

| # | Feature | Round 1 | Round 2 | Reason / evidence |
|---|---|---|---|---|
| 7 | "#Project /Section" puts the task in that section | Partial | Present | Sections that only have a title (example data, Todoist CSV imports) now work with no page error (T7b, R7). |
| 11 | "!" token adds a reminder (!3pm, !30 min before) | Partial | Present | !3pm sets an absolute reminder; !30 min before / !1h before are turned into absolute reminders before the task time. The 10:10 reminder fired in the test. |
| 14 | Description line in the composer | Partial | Present | The description is a note field in the add-bar under the composer (its button shows while the composer is focused), not a second line inside the box. |
| 23 | One-click "Reschedule" of all overdue tasks in Today | Partial | Present | Reschedule on Today's Overdue group moves every past-deadline task to Today / Tomorrow / Next week / a date, keeps times, with Undo. A Todoist-mode task whose *date* passed never reaches the Overdue group (it rolls into "Planned for today", R23b), so the button does not touch it; that difference is scored under row 73. |
| 70 | Open a label to see its tasks | Partial | Present | Test passes: T70 |
| 75 | Query "due before: date" / "due after: date" | Partial | Present | Test passes: R75 |
| 76 | Query atoms p1, #project, @label | Partial | Present | Test passes: T76 |
| 77 | ##project includes sub-projects | Partial | Present | Test passes: R77 |
| 78 | Query /section | Missing | Present | Test passes: T78, R78 |
| 80 | Comma shows several lists in one filter ("today, overdue") | Missing | Present | One group per comma-separated part. |
| 81 | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | Partial | Present | "assigned to: me" returns every task (single-user: there is no assignment model). |
| 84 | File attachments on comments/tasks | Partial | Present | Local file attachments (≤ 5 MB, stored in the task) work without claude.ai since wave 1; tested with a reload (Q30). |
| 102 | Browser extension to add the current page | Missing | Different by design | A bookmarklet (Settings → Integrations) opens Trellis with a prefilled add dialog for the current page (R102). Not an extension, same goal. |
| 119 | Choose the start view | Missing | Present | Test passes: T119 |
| 127 | Print a project | Missing | Present | Test passes: R127 |
| 130 | Completing a parent completes its sub-tasks | Partial | Present | Opt-in setting (Settings → Smart lists and completion); off, a toast offers "Complete them". |
| 133 | Type natural language in the task's date field | Missing | Present | Separate "Type a date" box next to the pickers; sets planned (Todoist mode default), due or start. |
| 135 | Reorder projects in the sidebar by drag | Partial | Present | Sidebar follows the manual order and projects can be dragged within the sidebar. |

**Rows added (6):** #136 Add a task directly above or below another from its menu (Missing); #137 Editing a task name re-reads tokens (date, #project, @label, p1) (Partial); #138 Delete a project (Present); #139 Start-of-week setting used by dates and calendars (Present); #140 Recurring with a time of day ("every weekday at 9am") (Present); #141 Shortcut on the selected task opens its date ("t" = schedule) (Present).

**Rows removed:** none.

**Regressions:** none found. All 90 round-1 Todoist browser checks and the 5 Node suites were re-run on this commit: every check that passed in round 1 still passes, and 8 checks that failed in round 1 now pass (T7b, T70, T73, T76, T78, T80, T119, T135). T11/T14 are INFO checks (T11 now shows "!3pm" parsed as a reminder; T14 tests the /note: token, which is still ignored in Todoist mode, the description is entered through the add-bar note field instead).

## Builder claims not confirmed

Builders claim 16 rows as "Present (fixed)". Confirmed by my tests: 14 (#7, #11, #23, #70, #75, #76, #77, #78, #80, #81, #119, #127, #130, #133). Not confirmed: 2.

| # | Feature | Builder claim | My status | Why |
|---|---|---|---|---|
| 41 | Drag tasks between days in Upcoming | Present (fixed) | Partial | Dragging a task onto another day group works (time kept, Undo; R41). Upcoming lists only days that already hold tasks, so an empty day cannot be a drop target (R41b). Todoist shows every day and you can drop on any of them. |
| 73 | Query words today / overdue / tomorrow / no date | Present (fixed) | Partial | "today", "tomorrow" and "N days" now include the planned date (the Todoist "date"; T73 passes). "overdue" still means a past deadline only: a Todoist-mode task whose date has passed is not returned by "overdue" (R73b) and appears under "Planned for today" instead of Overdue (R23b). In Todoist that is the most common kind of overdue task. |

- **#41** — the claim says "day groups in Upcoming that hold tasks are drop targets"; that is accurate, but Todoist lets you drop on any day, and Trellis's Upcoming has no empty days to drop on.
- **#73** — the claim itself says "overdue stays about deadlines". In Todoist mode the Todoist "date" is stored as `planned`, so a task whose date passed is not overdue in Trellis: "overdue" misses it and Today shows it under "Planned for today". That is the core meaning of overdue in Todoist.
- **#23** — confirmed for tasks Trellis treats as overdue (past deadline); see the #73 caveat for passed Todoist dates.
- **#130** — confirmed as an opt-in setting.

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Todoist mode: treat a passed planned date (Todoist "date") as overdue — Overdue group, "overdue" filter word, Reschedule (73, 23) | S | The first thing a Todoist user sees each morning; today the tasks silently roll into "Planned for today". |
| 2 | Upcoming: show every day in the range (empty days too) so tasks can be dropped on any day (41) | S | Drag-to-reschedule is the main Upcoming interaction in Todoist. |
| 3 | Re-read dates when a task name is edited, with an escape for literal words (137) | S | Todoist parses dates on edit; labels/priority already work. |
| 4 | Add task above / below from the task menu (136) | S | Common Todoist list action. |
| 5 | Filter popover in Today, Upcoming and projects; board layout for Today/Upcoming; calendar layout in projects (43, 128, 54) | M | Todoist 2024+ view options. |
| 6 | Drag reordering in Inbox/Today/filters, not only projects (125) | S | Keyboard move exists; drag is the expected gesture. |
| 7 | Favourite labels; sections in the Inbox; archive a section (50, 132, 61) | S | Navigation and housekeeping. |
| 8 | Project comments and a global activity log (53, 87) | M | Project housekeeping and history. |
| 9 | Inline token highlighting in the composer (4, 16) | M | Todoist's signature quick-add affordance; chips below the box today. |
| 10 | Todoist/template CSV export; periodic automatic backups (95, 114) | S | Round-trip with Todoist; safety. |
| 11 | Two-way Google/Outlook calendar sync (96, 97) | L | Currently one-way/read-only. |
| 12 | Sharing, assignees, comment reactions/mentions (56, 10, 85) | L | Needs a multi-user model. |

## Auditor notes

- Collaboration rows (sharing, assignment, Outlook/Planner) are scored Missing, not N/A: out of scope for a single-user app but possible on the web.
- Location reminders are the only N/A row.
- Code probes (G-*) are recorded as INFO; they confirm that no code exists for an integration row, they are not evidence for a Present row.
- Test-harness note: Playwright's dragTo did not work for the sidebar targets because the page scrolls during a drag; round-2 drags use explicit mouse moves (t-round2.js drag()), and the round-1 M37 check was updated to use it.
- New rows this round: #136–#141 (see "Rows added").
