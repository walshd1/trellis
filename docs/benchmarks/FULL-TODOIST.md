# Full benchmark (round 3): Trellis vs Todoist

- **Reference tool:** Todoist (closed source)
- **Source basis:** knowledge-based (public docs are not reachable from this container; the checklist comes from the auditor's knowledge of Todoist as of 2025–2026). Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-16
- **Trellis commit:** `124042b` (branch feat/sync-and-native)
- **Round:** 3 (independent re-audit). Earlier reports: `scratchpad/fullbench/round2/FULL-TODOIST.md` (round 2) and `round1/FULL-TODOIST.md`. Builder claims ("Present (fixed)" / "Partial (improved)") in `docs/benchmarks/FULL-TODOIST.md` were treated as unverified; every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND3.md. Playwright/Chromium on file:///home/user/trellis/app/index.html (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860 (400×860 and dark mode for layout rows). Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Apps-only integrations ran in the PWA build (`node scripts/build-web.js pwa --out todoist-todo/pwa`, served on localhost, `TRELLIS_PLATFORM = "pwa"`) against my own Microsoft Graph fake (bearer token, `$filter`, `@odata.nextLink` paging, ETag, Prefer time zone). Google Calendar used the builders' connector fake (`app/test/fixtures/gcal-harness.js`, reviewed: it validates tool names, argument names/types/enums and local ISO times against the connector schemas) with my own scenario. E-mail reminders ran the real server process with my own SMTP sink. All round-1 and round-2 checks were re-run on this commit. Scripts in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (`node run.js` = node + todoist + mstodo + round2 + round3), tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js`, `t-round3.js` (S = Todoist, U = To Do), `s-email.js`; results `results.json` (round 2: `results-round2.json`); report `build3.js` + `rows-todoist-r3.js` (rows by `mkrows3.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 3** | 144 | 122 | 13 | 4 | 2 | 1 | 2 | 141 | 86.5% | 91.1% |
| Round 2 (same 141 rows, round-2 statuses) | 141 | 103 | 25 | 8 | 2 | 1 | 2 | 138 | 74.6% | 83.7% |
| Round 1 (same 135 rows, round-1 statuses) | 135 | 82 | 36 | 13 | 1 | 1 | 2 | 132 | 62.1% | 75.8% |
| Builder claim (round-2 statuses + their round-3 claims) | 141 | 118 | | | | | | 138 | 85.5% | 90.2% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same. 137 rows carry a test id; 124 of those pass every check (the others are failing checks or INFO probes that document a Partial/Missing gap).

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick add | 19 | 18 | 1 | 0 | 0 | 0 | 0 | 94.7% | 97.4% |
| Dates | 7 | 5 | 2 | 0 | 0 | 0 | 0 | 71.4% | 85.7% |
| Recurring | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 7 | 5 | 1 | 0 | 0 | 1 | 0 | 83.3% | 91.7% |
| Views | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Projects | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Collaboration | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0.0% | 0.0% |
| Sections | 7 | 6 | 0 | 0 | 1 | 0 | 0 | 85.7% | 85.7% |
| Sub-tasks | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Priorities | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Labels | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 90.9% | 95.5% |
| Comments | 3 | 2 | 1 | 0 | 0 | 0 | 0 | 66.7% | 83.3% |
| History | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Productivity | 5 | 4 | 1 | 0 | 0 | 0 | 0 | 80.0% | 90.0% |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 10 | 3 | 5 | 1 | 1 | 0 | 0 | 30.0% | 55.0% |
| Keyboard | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Platform | 6 | 4 | 0 | 1 | 0 | 0 | 1 | 80.0% | 80.0% |
| Customisation | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 11 | 9 | 1 | 1 | 0 | 0 | 0 | 81.8% | 86.4% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r3) | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|
| 1 | Quick add | Quick Add: a one-line composer reachable from any view (q / + button) | knowledge-based | Present | Present | Present | T1 pass (t-todoist.js); ui-base.js renderHead #qa; keys.js q |  |
| 2 | Quick add | Natural-language dates ("tomorrow", "in 3 days", "next fri") set the task date | knowledge-based | Present | Present | Present | T2 pass (t-todoist.js); parse.js scanDates | Todoist-mode dates are stored as `planned` (Todoist "date"), not `due`; see rows 73–74 for the knock-on effect in filters. |
| 3 | Quick add | Natural-language times ("at 5pm", "17:00") set a time on the date | knowledge-based | Present | Present | Present | T3 pass (t-todoist.js); parse.js TIME_PATS |  |
| 4 | Quick add | Recognised tokens are highlighted inline in the text while typing | knowledge-based | Present ¹ | Partial | Partial | R4 pass (t-round2.js); S4 pass (t-round3.js); S4n pass (t-round3.js); ui-extra.js inline highlight (mark.qa-hl over #qa) | Every Todoist token kind (date+time, p1, @label, #project, {deadline}, duration) is highlighted in place, aligned with the typed text, also at 400 px in dark mode. |
| 5 | Quick add | #Project files the task in an existing project | knowledge-based | Present | Present | Present | T5 pass (t-todoist.js); parse.js todoist branch findProjectPrefix |  |
| 6 | Quick add | Unknown #Name offers to create that project (uncertain) | knowledge-based | Present | Present | Present | T6 pass (t-todoist.js); parse.js newProjectName → ui-base.js fieldsFromParsed | Trellis creates it without asking. |
| 7 | Quick add | "#Project /Section" puts the task in that section | knowledge-based | Present | Present | Partial | T7 pass (t-todoist.js); T7b pass (t-todoist.js); R7 pass (t-round2.js); parse.js todoist /Section (title \|\| name) | Sections that only have a title (example data, Todoist CSV imports) now work with no page error (T7b, R7). |
| 8 | Quick add | @label adds labels | knowledge-based | Present | Present | Present | T8 pass (t-todoist.js); parse.js todoist addTag |  |
| 9 | Quick add | p1–p4 set priority (p1 = most urgent, red) | knowledge-based | Present | Present | Present | T9 pass (t-todoist.js); parse.js TODOIST_P; .check.p1 |  |
| 10 | Quick add | +name assigns the task to a collaborator | knowledge-based | Partial | Partial | Partial | R10 INFO (t-round2.js); parse.js takeGreedy("+", people) | Sets a free-text assignee; there are no collaborators or sharing. |
| 11 | Quick add | "!" token adds a reminder (!3pm, !30 min before) | knowledge-based | Present | Present | Partial | R11 pass (t-round2.js); parse.js todoist "!" reminder token | !3pm sets an absolute reminder; !30 min before / !1h before are turned into absolute reminders before the task time. The 10:10 reminder fired in the test. |
| 12 | Quick add | {date} sets a deadline separate from the date | knowledge-based | Present | Present | Present | T12 pass (t-todoist.js); parse.js deadlineVal → due, plain date → planned |  |
| 13 | Quick add | "for 45 min" / "for 1h 30m" sets a duration | knowledge-based | Present | Present | Present | T13 pass (t-todoist.js); parse.js todoist duration → estimate |  |
| 14 | Quick add | Description line in the composer | knowledge-based | Present | Present | Partial | R14 pass (t-round2.js); ui-sp-vik.js add-bar note field (note button / Alt+2) | The description is a note field in the add-bar under the composer (its button shows while the composer is focused), not a second line inside the box. |
| 15 | Quick add | Pasting several lines offers to add each line as a task | knowledge-based | Present | Present | Present | T15 pass (t-todoist.js); ui-base.js quickAdd + QuickAdd.parseBatch |  |
| 16 | Quick add | Click a highlighted token to keep it as plain text | knowledge-based | Present ¹ | Partial | Partial | S16 pass (t-round3.js); ui-extra.js .ux-lit (click a mark) | Clicking the highlighted "tomorrow" keeps it in the title and sets no date; the other tokens still apply. |
| 17 | Quick add | Setting to turn off smart date recognition | knowledge-based | Present | Present | Present | T17 pass (t-todoist.js); settings.detectDates (ui-flows.js:952) |  |
| 18 | Quick add | Typing # or @ suggests matching projects / labels | knowledge-based | Present | Present | Present | T18 pass (t-todoist.js); ui-interact.js token suggestions (todoist: # project, @ tag, + person) |  |
| 19 | Dates | Date picker with Today / Tomorrow / Next week / No date shortcuts and a calendar | knowledge-based | Present | Present | Present | T19 pass (t-todoist.js); ui-detail.js QDATES d-qdate + date input | No "This weekend" chip. |
| 20 | Dates | Time zone per task (floating or fixed) | knowledge-based | Present (fixed) | Partial | Partial | G-tz INFO (run.js code probe); S20 INFO (t-round3.js); CONTRACT: local wall-clock strings | Builders' "improved" confirmed as an app-wide time-zone setting (Settings). There is still no fixed zone per task, which is what the row is about. **Round 4 (wave5-big):** Present (fixed) — task panel → Time zone: floating (default, follows your zone) or a fixed zone per task (task.tz); the panel shows the time in both zones, reminders fire at the converted time, the calendar places the task at the local time and rows show a “🌐 3:00 PM here” chip. — W5B-S03 (wave5-big.smoke.js), W5B-U01 (wave5-big.test.js) |
| 21 | Dates | Separate "date" (plan) and "deadline" (must finish by), both shown | knowledge-based | Present | Present | Present | T21 pass (t-todoist.js); task.planned + due; ui-base.js BODY.today plannedTodayList |  |
| 22 | Dates | Timed tasks have a duration shown as a block in calendar layouts | knowledge-based | Present | Present | Present | T22 pass (t-todoist.js); ui-calendar.js calItems (estimate as duration) |  |
| 23 | Dates | One-click "Reschedule" of all overdue tasks in Today | knowledge-based | Present | Present | Partial | R23 pass (t-round2.js); R23b pass (t-round2.js); S23 pass (t-round3.js); ui-todo-tt.js tt-resched | Now also covers Todoist dates: a task whose *date* passed (planned) appears in Overdue and the Reschedule button moves it (S23; plannedOverdue defaults on in Todoist mode). |
| 24 | Dates | Smart reschedule suggestions (suggested days by load) | knowledge-based | Present (fixed) | Partial | Partial | R24 FAIL (t-round2.js); ui-calendar.js drag; Schedule planner | No suggested-day picker in the date menu. **Wave 5:** task details show "Suggested days": open tasks per day for the next 7 days, the two lightest marked "least busy"; a click plans the task there (Todoist style: planned date). (W5U-07, wave5-ui.smoke.js) |
| 25 | Recurring | Recurring phrases in Quick Add (every day / week / monday / month) | knowledge-based | Present | Present | Present | T25 pass (t-todoist.js); parse.js REP_SRC/ruleFromPhrase |  |
| 26 | Recurring | Complex patterns: every 2nd tue, last day, weekday, every 3 months | knowledge-based | Present | Present | Present | T26 pass (t-todoist.js); parse.js nthWeekday / byMonthDay -1 |  |
| 27 | Recurring | "every!" schedules the next date from completion | knowledge-based | Present | Present | Present | T27 pass (t-todoist.js); parse.js every! → strategy fluid |  |
| 28 | Recurring | "starting …", "until …", "for N times" bound the series | knowledge-based | Present | Present | Present | T28 pass (t-todoist.js); parse.js repeatModifiers |  |
| 29 | Recurring | Completing a recurring task moves it to the next date | knowledge-based | Present | Present | Present | T29 pass (t-todoist.js); core.js completeTask + recur.js | Trellis closes the instance and creates a new one; comments stay on the old instance. |
| 30 | Recurring | Skip one occurrence / complete forever | knowledge-based | Present | Present | Present | T30 pass (t-todoist.js); ui-detail.js d-skip, d-cancel-series |  |
| 31 | Reminders | Reminder at a set date and time, shown when due | knowledge-based | Present | Present | Present | T31 pass (t-todoist.js); ui-detail.js rem-custom; reminders.js |  |
| 32 | Reminders | Relative reminder ("15 min before") that fires | knowledge-based | Present | Present | Present | T32 pass (t-todoist.js); reminders.js rel anchor due |  |
| 33 | Reminders | Automatic default reminder for timed tasks | knowledge-based | Present | Present | Present | T33 pass (t-todoist.js); settings.remindAtDue; activeReminderTimes |  |
| 34 | Reminders | Location reminders (arrive / leave) | knowledge-based | N/A (web) | N/A (web) | N/A (web) | task.location is text only | Needs geofencing; not possible in a web page and no native code exists. |
| 35 | Reminders | Push / desktop notifications on every device, app closed | knowledge-based | Partial | Partial | Partial | Notification API while open; platform.js native scheduling | Web: only while the page is open. Native scheduling not testable here. |
| 36 | Reminders | Email reminders / daily digest by email | knowledge-based | Present (fixed) | Partial | Partial | S36 pass (s-email.js (real server)); server src/integrations.js + smtp.js (Settings → E-mail on the sync server) | Needs the self-hosted sync server with SMTP. My run of the real server process with my own SMTP sink mailed "Reminder: Call the bank" when due and an overdue/due-today digest. The digest counts deadlines (due) only, so a Todoist-mode task whose *date* (planned) passed is not in it. **Wave 5:** the digest lists planned dates (planned today or earlier under today; past planned dates overdue in the Todoist style / plannedOverdue) and a timed planned date sends an e-mail reminder — W5S-02; settings in the app: Settings → Reminders → E-mail notifications — W5D-06. |
| 37 | Views | Inbox as the default capture list | knowledge-based | Present | Present | Present | T37 pass (t-todoist.js); ui-base.js BODY.inbox |  |
| 38 | Views | Today: overdue first, then today | knowledge-based | Present | Present | Present | T38 pass (t-todoist.js); ui-base.js BODY.today |  |
| 39 | Views | Upcoming: tasks day by day | knowledge-based | Present | Present | Present | T39 pass (t-todoist.js); ui-base.js BODY.upcoming | Range chips (7/14/30, custom) instead of an endless list with a week strip. |
| 40 | Views | Calendar layout (month / week) for scheduled tasks | knowledge-based | Present | Present | Present | T40 pass (t-todoist.js); ui-calendar.js | Separate Calendar route rather than a layout of Upcoming. |
| 41 | Views | Drag tasks between days in Upcoming | knowledge-based | Present | Partial | Partial | R41 pass (t-round2.js); S41 pass (t-round3.js); ui-todo-tt.js Upcoming day groups incl. empty days | Empty days are now listed; dropping a task on an empty day moves it there and keeps the time (S41). |
| 42 | Views | Group by and sort by in a view | knowledge-based | Present | Present | Present | T42 pass (t-todoist.js); ui-base.js listToolbarHTML |  |
| 43 | Views | Per-view filter by priority / label / assignee / date | knowledge-based | Present ¹ | Partial | Partial | S43 pass (t-round3.js); views-extra.js filter popover (vx-today / vx-upcoming / vx-project) | Operated by clicks in Today, Upcoming and a project: priority and label filters, each view keeps its own state. |
| 44 | Views | Show / hide completed tasks in a project | knowledge-based | Present | Present | Present | T44 pass (t-todoist.js); ui-project.js doneToggle |  |
| 45 | Views | Search tasks by name and description | knowledge-based | Present | Present | Present | T45 pass (t-todoist.js); ui-base.js BODY.search |  |
| 46 | Views | Command menu (Ctrl/Cmd+K) | knowledge-based | Present | Present | Present | T46 pass (t-todoist.js); ui-plane.js openPalette |  |
| 47 | Projects | Create projects | knowledge-based | Present | Present | Present | T47 pass (t-todoist.js); core.js createProject; new-project modal |  |
| 48 | Projects | Sub-projects nested in the sidebar | knowledge-based | Present | Present | Present | T48 pass (t-todoist.js); ui-base.js projectNav depth |  |
| 49 | Projects | Colour per project | knowledge-based | Present | Present | Present | T49 pass (t-todoist.js); project.color → sidebar dot |  |
| 50 | Projects | Favourites for projects, labels and filters | knowledge-based | Present ¹ | Partial | Partial | S50 pass (t-round3.js); org-extra.js ox-tag-fav; sidebar Tags group | Labels can be starred on the Labels page; favourites lead the sidebar labels (Trellis keeps them in the Tags group, not in a shared Favorites block). |
| 51 | Projects | Archive and unarchive a project | knowledge-based | Present | Present | Present | T51 pass (t-todoist.js); ui-project.js pj-archive |  |
| 52 | Projects | Project description | knowledge-based | Present | Present | Present | T52 pass (t-todoist.js); project.notes |  |
| 53 | Projects | Comments on a project | knowledge-based | Present ¹ | Missing | Missing | S53 pass (t-round3.js); org-extra.js project comments | Add, persists across reload, delete. |
| 54 | Projects | Switch a project between list, board and calendar layouts | knowledge-based | Present ¹ | Partial | Partial | S54 pass (t-round3.js); views-extra.js project Calendar view | Calendar view tab with a No date tray; dragging an undated task onto a day plans it. |
| 55 | Projects | Duplicate a project with its tasks | knowledge-based | Present | Present | Present | T55 pass (t-todoist.js); core.js duplicateProject |  |
| 56 | Collaboration | Share projects, invite people, roles | knowledge-based | Missing | Missing | Missing | G-share INFO (run.js code probe); no sharing in app or server | Single-user by design, but sharing is possible on the web, so not N/A. |
| 57 | Sections | Sections inside a project | knowledge-based | Present | Present | Present | T57 pass (t-todoist.js); ui-project.js listViewHTML |  |
| 58 | Sections | Add a task directly in a section | knowledge-based | Present | Present | Present | T58 pass (t-todoist.js); ui-project.js pj-sec-add |  |
| 59 | Sections | Collapse a section | knowledge-based | Present | Present | Present | T59 pass (t-todoist.js); ui-project.js pj-twist |  |
| 60 | Sections | Reorder sections | knowledge-based | Present | Present | Present | T60 pass (t-todoist.js); ui-project.js pj-sec-move + section drag grip |  |
| 61 | Sections | Archive a finished section | knowledge-based | Present ¹ | Missing | Missing | S61 pass (t-round3.js); fixes-ui.js pj-sec-archive; org-extra.js Archived sections | Archiving completes the section's open tasks and hides it; unarchive restores it. |
| 62 | Sections | In board layout, sections are the columns | knowledge-based | Different by design | Different by design | Different by design | ui-project.js kanban buckets | Board columns are separate buckets, not the list sections. |
| 63 | Sub-tasks | Sub-tasks shown indented under the parent | knowledge-based | Present | Present | Present | T63 pass (t-todoist.js); ui-outline.js nestedRowsHTML |  |
| 64 | Sub-tasks | Indent / outdent to make a sub-task | knowledge-based | Present | Present | Present | T64 pass (t-todoist.js); T64k pass (t-todoist.js); ui-outline.js indentTask/outdentTask, Tab/Shift+Tab | No drag-to-indent. |
| 65 | Sub-tasks | Parent shows a done/total sub-task count | knowledge-based | Present | Present | Present | T65 pass (t-todoist.js); ui-outline.js subCountHTML |  |
| 66 | Sub-tasks | Collapse a parent's sub-tasks | knowledge-based | Present | Present | Present | T66 pass (t-todoist.js); ui-outline.js sub-twist |  |
| 67 | Priorities | Four priorities with distinct colours | knowledge-based | Present | Present | Present | T67 pass (t-todoist.js); core prioClass .check.p1–p4 |  |
| 68 | Labels | Labels on tasks | knowledge-based | Present | Present | Present | T68 pass (t-todoist.js); ui-detail.js d-newtag |  |
| 69 | Labels | Colour per label | knowledge-based | Present | Present | Present | T69 pass (t-todoist.js); settings.tagColors → .m-label |  |
| 70 | Labels | Open a label to see its tasks | knowledge-based | Present | Present | Partial | T70 pass (t-todoist.js); ui-flows.js tag click → tag: search |  |
| 71 | Labels | Rename and delete labels | knowledge-based | Present | Present | Present | T71 pass (t-todoist.js); ui-flows.js tag-rename / tag-del | Renaming onto an existing label merges them. |
| 72 | Filters | Saved custom filters with a query | knowledge-based | Present | Present | Present | T72 pass (t-todoist.js); save-search → filter page |  |
| 73 | Filters | Query words today / overdue / tomorrow / no date | knowledge-based | Present | Partial | Partial | T73 pass (t-todoist.js); R73b pass (t-round2.js); S73 pass (t-round3.js); fixes-data.js plannedOverdue (unset = on in Todoist mode) | "overdue" now includes a passed Todoist date, in search and in a saved filter. |
| 74 | Filters | Query "7 days" / next N days | knowledge-based | Present | Present | Present | T74 pass (t-todoist.js); parse.js compileTrellis /(\d+) days/ | Same planned-date caveat as row 73. |
| 75 | Filters | Query "due before: date" / "due after: date" | knowledge-based | Present | Present | Partial | R75 pass (t-round2.js); parse.js todoistAtom due before:/after:, date before: |  |
| 76 | Filters | Query atoms p1, #project, @label | knowledge-based | Present | Present | Partial | T76 pass (t-todoist.js); parse.js @label = tag in Todoist mode |  |
| 77 | Filters | ##project includes sub-projects | knowledge-based | Present | Present | Partial | R77 pass (t-round2.js); parse.js todoistAtom ## |  |
| 78 | Filters | Query /section | knowledge-based | Present | Present | Missing | T78 pass (t-todoist.js); R78 pass (t-round2.js); parse.js todoistAtom /section, /*, !/* |  |
| 79 | Filters | Boolean & \| ! and parentheses | knowledge-based | Present | Present | Present | T79 pass (t-todoist.js); compileTrellis tokenizer |  |
| 80 | Filters | Comma shows several lists in one filter ("today, overdue") | knowledge-based | Present | Present | Missing | T80 pass (t-todoist.js); R80 pass (t-round2.js); parse.js splitLists; ui-todo-tt.js partsHTML | One group per comma-separated part. |
| 81 | Filters | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | knowledge-based | Present | Present | Partial | R81 pass (t-round2.js); parse.js todoistAtom | "assigned to: me" returns every task (single-user: there is no assignment model). |
| 82 | Filters | Filter colours and favourites | knowledge-based | Present (fixed) | Partial | Partial | S82 FAIL (t-round3.js); pj-f-fav; bench.js filter icons | No filter colour (filters can be favourites; the filter page shows project colours only). **Wave 5:** Filters page (#filters, sidebar Extras) with a colour per saved filter (synced), shown in the sidebar and the filter header — W5D-14. |
| 83 | Comments | Comment thread on a task | knowledge-based | Present | Present | Present | T83 pass (t-todoist.js); ui-detail.js d-cmt |  |
| 84 | Comments | File attachments on comments/tasks | knowledge-based | Present | Present | Partial | Q30 pass (t-round2.js); mindwtr-gaps.js localAttach (files up to 5 MB kept in the task) | Works in local mode now (wave 1), survives a reload. Files attach to the task, not to an individual comment; 5 MB per file without an asset store. |
| 85 | Comments | Voice notes, emoji reactions, @mentions | knowledge-based | Present (fixed) | Missing | Missing | G-react INFO (run.js code probe); S85 INFO (t-round3.js); fixes-data.js fd-record (voice recording saved as a task attachment) | Voice notes can be recorded into a task (attachment), but not into a comment; no emoji reactions or @mentions. **Round 4 (wave5-big):** Present (fixed) — comments get emoji reactions (toggle, counts), @mentions with suggestions from your people list and assignees (stored on the comment, highlighted) and voice notes recorded straight into a comment (the fd-record recorder; the recording is kept with the task and removed with the comment). — W5B-S04 (wave5-big.smoke.js) |
| 86 | History | Browse completed tasks | knowledge-based | Present | Present | Present | T86 pass (t-todoist.js); ui-views.js BODY.history |  |
| 87 | History | Activity log across projects | knowledge-based | Present ¹ | Partial | Partial | S87 pass (t-round3.js); org-extra.js activity route | Added / completed / changed events across projects, filter by project, task names open the task. |
| 88 | History | Undo from the toast after complete/delete | knowledge-based | Present | Present | Present | T88 pass (t-todoist.js); main.js S.lastUndo, toast undo |  |
| 89 | Productivity | Karma points and levels | knowledge-based | Present (fixed) | Partial | Partial | R89 pass (t-round2.js); S89 INFO (t-round3.js); ui-views.js:312 points 5/task + 10/streak day | A trend line now shows, but karma never drops for overdue tasks (five overdue tasks + a day: points unchanged, S89). **Wave 5:** karma drops 2 points per task overdue 4+ days for each day it stays overdue (recorded per day on this device), explained on Progress — W5D-14. |
| 90 | Productivity | Daily goal with streak | knowledge-based | Present | Present | Present | T90 pass (t-todoist.js); ui-views.js BODY.progress |  |
| 91 | Productivity | Weekly goal | knowledge-based | Present | Present | Present | T91 pass (t-todoist.js); bench.js progressExtrasHTML |  |
| 92 | Productivity | Days off / vacation protect the streak | knowledge-based | Present | Present | Present | T92 pass (t-todoist.js); bench.js isDayOff/goalStreak |  |
| 93 | Productivity | Completed-per-day chart | knowledge-based | Present | Present | Present | T93 pass (t-todoist.js); ui-views.js last-7-days bars |  |
| 94 | Templates | Save a project as a template and start new projects from it | knowledge-based | Present | Present | Present | T94 pass (t-todoist.js); templates.js |  |
| 95 | Templates | Export / import a project as a CSV template | knowledge-based | Present (fixed) | Partial | Partial | R95 pass (t-round2.js); S95 pass (t-round3.js); io-extra.js io-export-todoist / io-export-template | Todoist CSV ZIP (one file per project) and a per-project template CSV; the template re-imports with sections. Bug: a recurring task is exported as "every monday starting 2026-11-23", which Trellis's own Todoist importer reads back with no date and no recurrence (S95r). **Wave 5:** round trip fixed: the Todoist importer reads "every … [at HH:MM] starting YYYY-MM-DD" (and plain recurring dates) with the Todoist quick-add dialect, so date and repeat come back — W5D-04. |
| 96 | Integrations | Two-way Google Calendar sync | knowledge-based | Present (fixed) | Partial | Partial | S96 pass (t-round3.js); S96p FAIL (t-round3.js); integrations-extra.js GX.cal + gcalAdapter (claude.ai connector) | Engine verified with the builders' schema-checked connector fake (reviewed): create, event→task move/resize, task→event rename, event delete clears the date. But eligible() only syncs start/due: a task added with Todoist syntax ("tomorrow at 7am", stored as planned) never reaches the calendar (S96p). Only on claude.ai (connector). Unverified against the real service. **Wave 5:** planned dates sync: GX.cal.eligible/taskToEvent use planned (timed → event, date → all-day) and calendar moves update planned — W5D-03. |
| 97 | Integrations | Outlook calendar sync | knowledge-based | Partial (improved) | Partial | Partial | S97 pass (t-round3.js); integrations-extra.js GX.cal.graphAdapter (apps/PWA) | In the PWA build with my own Graph fake: event created with the time zone, Outlook move/rename → task, task move → event, complete → event deleted (S97). Same planned-date gap as row 96; not on the web page / claude.ai. Unverified against the real service. **Wave 5:** planned dates sync (W5D-03); Outlook (Graph) also runs on the plain web page / self-hosted web app (browser CORS), not only apps/PWA (W5D-05, W5D-11). Still not on claude.ai (CSP). |
| 98 | Integrations | Calendar feed (ICS) of your tasks (uncertain) | knowledge-based | Present | Present | Present | N-ics pass (run.js node harness); server/src/ics.js; server/test/rest.test.js "calendar feed" | Needs the self-hosted server. |
| 99 | Integrations | Forward an email to create a task | knowledge-based | Present | Present | Present | N-email pass (run.js node harness); server/src/email-in.js; server/test/email-in.test.js | Needs the self-hosted server and an inbound-mail service. |
| 100 | Integrations | Gmail / Outlook add-ins | knowledge-based | Missing | Missing | Missing | G-addin INFO (run.js code probe); - |  |
| 101 | Integrations | Slack, Zapier, IFTTT and similar apps | knowledge-based | Partial | Partial | Partial | G-zapier INFO (run.js code probe); server REST + MCP | No ready-made apps. |
| 102 | Integrations | Browser extension to add the current page | knowledge-based | Different by design | Different by design | Missing | R102 pass (t-round2.js); ui-sp-vik.js bookmarklet (?title=&url=) in Settings → Integrations | No extension, but a bookmarklet opens Trellis with an add dialog prefilled with the page title and URL; the task keeps the link (R102). Same goal, different mechanism. |
| 103 | Integrations | Voice assistants (Siri / Google / Alexa) | knowledge-based | Partial | Partial | Partial | Apple Shortcuts → trellis://add | Siri via a Shortcut only. |
| 104 | Integrations | Public REST API | knowledge-based | Present | Present | Present | N-rest pass (run.js node harness); server/src/app.js /v1; server/test/rest.test.js | Self-hosted server only. |
| 105 | Integrations | AI assistant (task breakdown, voice-to-tasks) (uncertain) | knowledge-based | Partial | Partial | Partial | ui-flows.js CAP.sample AI clarify; ai-steps | Only inside claude.ai. |
| 106 | Keyboard | Shortcut cheat sheet (?) | knowledge-based | Present | Present | Present | T106 pass (t-todoist.js); main.js helpModal |  |
| 107 | Keyboard | Go-to sequences (g t, g u, g i) | knowledge-based | Present | Present | Present | T107 pass (t-todoist.js); keys.js Todoist preset |  |
| 108 | Keyboard | Keys act on the selected task (priority, complete) | knowledge-based | Present | Present | Present | T108 pass (t-todoist.js); keys.js Todoist preset 1–4, e |  |
| 109 | Keyboard | System-wide Quick Add hotkey | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | desktop Tauri Ctrl+Shift+Space |  |
| 110 | Platform | Apps for desktop, mobile, watch | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ (Tauri), mobile/ (Capacitor) | Native builds not runnable here; no watch app. |
| 111 | Platform | Home-screen widgets | knowledge-based | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 112 | Platform | Works offline | knowledge-based | Present | Present | Present | T112 pass (t-todoist.js); storage.js local-first | Checked with every network request blocked. |
| 113 | Platform | Sync across devices | knowledge-based | Present | Present | Present | N-sync pass (run.js node harness); N-authsync pass (run.js node harness); sync.js; server/test/auth-sync.test.js | Needs a user-provided sync target. |
| 114 | Platform | Automatic backups | knowledge-based | Present ¹ | Partial | Partial | S114 pass (t-round3.js); io-extra.js automatic backups (IndexedDB, daily, rotating) | One on open, another after a day with changes; restoring brings a purged task back. |
| 115 | Platform | Import from CSV / other apps | knowledge-based | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV; importers.js |  |
| 116 | Customisation | Colour themes | knowledge-based | Present | Present | Present | T116 pass (t-todoist.js); bench.js accent colours |  |
| 117 | Customisation | Follow system dark mode | knowledge-based | Present | Present | Present | T117 pass (t-todoist.js); ui-layout.js system theme | Checked at 400px. |
| 118 | Customisation | Hide / show sidebar views | knowledge-based | Present | Present | Present | T118 pass (t-todoist.js); ui-flows.js nav-hide |  |
| 119 | Customisation | Choose the start view | knowledge-based | Present | Present | Missing | T119 pass (t-todoist.js); main.js start page applied after settings load |  |
| 120 | Tasks | Markdown in the task description | knowledge-based | Present | Present | Present | T120 pass (t-todoist.js); parity.js notesMarkdownHTML |  |
| 121 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | T121 pass (t-todoist.js); ui-detail.js d-dup |  |
| 122 | Tasks | Move a task to another project | knowledge-based | Present | Present | Present | T122 pass (t-todoist.js); ui-detail.js #d-proj |  |
| 123 | Tasks | Copy a link that opens the task | knowledge-based | Present | Present | Present | T123 pass (t-todoist.js); ui-detail.js d-copy-link; hash route |  |
| 124 | Tasks | Multi-select and bulk edit | knowledge-based | Present | Present | Present | T124 pass (t-todoist.js); ui-interact.js Ctrl-click; main.js bulk-* |  |
| 125 | Tasks | Drag to reorder tasks by hand | knowledge-based | Present ¹ | Partial | Partial | R125k pass (t-round2.js); S125 pass (t-round3.js); views-extra.js drag reorder in every list | Drag reorders the Inbox and Today; the order survives a reload. |
| 126 | Tasks | Delete tasks (with undo) | knowledge-based | Present | Present | Present | T126 pass (t-todoist.js); ui-views.js Trash | Trellis keeps a 90-day trash. |
| 127 | Tasks | Print a project (uncertain) | knowledge-based | Present | Present | Missing | R127 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 128 | Views | Board layout for Today, Upcoming and filters too (uncertain) | knowledge-based | Present ¹ | Partial | Partial | S128 pass (t-round3.js); views-extra.js vx-layout board for Today / Upcoming | Board toggle in Today and Upcoming; dragging a card to another day column moves the task. |
| 129 | Views | Calendar events shown in Today and Upcoming | knowledge-based | Present | Present | Present | T129 pass (t-todoist.js); bench.js calEventsTodayHTML / calEventsDayHTML | Event sources: Google Calendar connector or native ICS feeds. |
| 130 | Sub-tasks | Completing a parent completes its sub-tasks | knowledge-based | Present | Present | Partial | R130 pass (t-round2.js); ui-todo-tt.js completeSubtasks setting | Opt-in setting (Settings → Smart lists and completion); off, a toast offers "Complete them". |
| 131 | Tasks | Reopen a completed task | knowledge-based | Present | Present | Present | T131 pass (t-todoist.js); ui-views.js history toggle → reopenTask |  |
| 132 | Sections | Sections in the Inbox (uncertain) | knowledge-based | Present (fixed) | Missing | Missing | S132 pass (t-round3.js); org-extra.js Inbox sections (settings.inboxSections) | Add a section, add a task in it (Todoist syntax still parsed), survives reload. "#Inbox /Reading" in quick add does not target the Inbox section (title keeps "/Reading"). **Wave 5:** "#Inbox /Reading" in the Todoist style files the task in that Inbox section and strips both tokens; "#Inbox" alone no longer creates a project named Inbox. (W5U-04, wave5-ui.smoke.js) |
| 133 | Dates | Type natural language in the task's date field | knowledge-based | Present | Present | Missing | R133 pass (t-round2.js); ui-todo-tt.js tt-nldate (drawer "Type a date") | Separate "Type a date" box next to the pickers; sets planned (Todoist mode default), due or start. |
| 134 | Views | Task counts next to projects and views in the sidebar | knowledge-based | Present | Present | Present | T134 pass (t-todoist.js); ui-base.js navBtn / projectNav counts |  |
| 135 | Projects | Reorder projects in the sidebar by drag | knowledge-based | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); ui-base.js sidebar order; sidebar project drag | Sidebar follows the manual order and projects can be dragged within the sidebar. |
| 136 | Tasks | Add a task directly above or below another from its menu | knowledge-based | Present (fixed) | Missing | (new row) | R136 pass (t-round2.js); S136 FAIL (t-round3.js); fixes-ui.js fx-add-above / fx-add-below | Works in a project (Pb 1/Pb 1b/Pb 2). In the Inbox the new task lands at the end instead of below the chosen task (S136). **Wave 5:** in the Inbox and other lists without a project order the new task is placed right above / below the chosen one and keeps that place after reload. (W5U-03, wave5-ui.smoke.js) |
| 137 | Quick add | Editing a task name re-reads tokens (date, #project, @label, p1) | knowledge-based | Present | Partial | (new row) | R137 pass (t-round2.js); S137 pass (t-round3.js); ui-sp-vik.js reparseTitle | Editing the name re-reads the date (next monday), labels and priority. |
| 138 | Projects | Delete a project | knowledge-based | Present | Present | (new row) | M19 pass (t-mstodo.js); ui-project.js pj-del (to Trash) |  |
| 139 | Customisation | Start-of-week setting used by dates and calendars | knowledge-based | Present | Present | (new row) | M53 pass (t-mstodo.js); R139 pass (t-round2.js); settings.weekStart |  |
| 140 | Recurring | Recurring with a time of day ("every weekday at 9am") | knowledge-based | Present | Present | (new row) | R140 pass (t-round2.js); parse.js |  |
| 141 | Keyboard | Shortcut on the selected task opens its date ("t" = schedule) | knowledge-based | Present | Present | (new row) | R141 pass (t-round2.js); keys.js Todoist preset t → #d-planned |  |
| 142 | Tasks | Uncompletable tasks: a "* " prefix makes a task a header/note without a checkbox | knowledge-based | Present (fixed) | (new row) | (new row) | S142 FAIL (t-round3.js); - | "* Packing list header" stays a normal task with the asterisk in the title. **Wave 5:** Todoist style: a title starting with "* " makes an uncompletable task (no checkbox in the row or details, completing does nothing); a switch in the details turns it back into a normal task. (W5U-06, wave5-ui.smoke.js) |
| 143 | Reminders | Snooze a reminder from the notification | knowledge-based | Present | (new row) | (new row) | S143 pass (t-round3.js); reminders.js alert snooze | "10 min" in the alert adds a snoozed reminder. |
| 144 | Views | Add a task on a day picked in the calendar layout | knowledge-based | Present (fixed) | (new row) | (new row) | S144 pass (t-round3.js); ui-calendar.js calDay → composer default | Pick a day, then the composer adds the task on that day (stored as a deadline, not the Todoist date). **Wave 5:** in the Todoist style the task added on the picked day gets the Todoist date (planned), not a deadline; other styles keep due. (W5U-05, wave5-ui.smoke.js) |

¹ Builders claim this row is fixed or improved (see "Builder claims").

## Changed vs round 2

Round 2 (commit e27fa60): 141 rows, 103 Present, 74.6% (83.7% incl. partial). Round 3 (commit 124042b): 144 rows, 122 Present, 86.5% (91.1% incl. partial).

**Status changes (19):**

| # | Feature | Round 2 | Round 3 | Reason / evidence |
|---|---|---|---|---|
| 4 | Recognised tokens are highlighted inline in the text while typing | Partial | Present | Every Todoist token kind (date+time, p1, @label, #project, {deadline}, duration) is highlighted in place, aligned with the typed text, also at 400 px in dark mode. (R4, S4, S4n) |
| 16 | Click a highlighted token to keep it as plain text | Partial | Present | Clicking the highlighted "tomorrow" keeps it in the title and sets no date; the other tokens still apply. (S16) |
| 36 | Email reminders / daily digest by email | Partial | Present | Needs the self-hosted sync server with SMTP. My run of the real server process with my own SMTP sink mailed "Reminder: Call the bank" when due and an overdue/due-today digest. The digest counts deadlines (due) only, so a Todoist-mode task whose *date* (planned) passed is not in it. (S36) |
| 41 | Drag tasks between days in Upcoming | Partial | Present | Empty days are now listed; dropping a task on an empty day moves it there and keeps the time (S41). (R41, S41) |
| 43 | Per-view filter by priority / label / assignee / date | Partial | Present | Operated by clicks in Today, Upcoming and a project: priority and label filters, each view keeps its own state. (S43) |
| 50 | Favourites for projects, labels and filters | Partial | Present | Labels can be starred on the Labels page; favourites lead the sidebar labels (Trellis keeps them in the Tags group, not in a shared Favorites block). (S50) |
| 53 | Comments on a project | Missing | Present | Add, persists across reload, delete. (S53) |
| 54 | Switch a project between list, board and calendar layouts | Partial | Present | Calendar view tab with a No date tray; dragging an undated task onto a day plans it. (S54) |
| 61 | Archive a finished section | Missing | Present | Archiving completes the section's open tasks and hides it; unarchive restores it. (S61) |
| 73 | Query words today / overdue / tomorrow / no date | Partial | Present | "overdue" now includes a passed Todoist date, in search and in a saved filter. (T73, R73b, S73) |
| 85 | Voice notes, emoji reactions, @mentions | Missing | Present (fixed) | Voice notes can be recorded into a task (attachment), but not into a comment; no emoji reactions or @mentions. (G-react, S85) **Round 4 (wave5-big):** Present (fixed) — comments get emoji reactions (toggle, counts), @mentions with suggestions from your people list and assignees (stored on the comment, highlighted) and voice notes recorded straight into a comment (the fd-record recorder; the recording is kept with the task and removed with the comment). — W5B-S04 (wave5-big.smoke.js) |
| 87 | Activity log across projects | Partial | Present | Added / completed / changed events across projects, filter by project, task names open the task. (S87) |
| 95 | Export / import a project as a CSV template | Partial | Present | Todoist CSV ZIP (one file per project) and a per-project template CSV; the template re-imports with sections. Bug: a recurring task is exported as "every monday starting 2026-11-23", which Trellis's own Todoist importer reads back with no date and no recurrence (S95r). (R95, S95) |
| 114 | Automatic backups | Partial | Present | One on open, another after a day with changes; restoring brings a purged task back. (S114) |
| 125 | Drag to reorder tasks by hand | Partial | Present | Drag reorders the Inbox and Today; the order survives a reload. (R125k, S125) |
| 128 | Board layout for Today, Upcoming and filters too | Partial | Present | Board toggle in Today and Upcoming; dragging a card to another day column moves the task. (S128) |
| 132 | Sections in the Inbox | Missing | Present | Add a section, add a task in it (Todoist syntax still parsed), survives reload. "#Inbox /Reading" in quick add does not target the Inbox section (title keeps "/Reading"). (S132) |
| 136 | Add a task directly above or below another from its menu | Missing | Partial | Works in a project (Pb 1/Pb 1b/Pb 2). In the Inbox the new task lands at the end instead of below the chosen task (S136). (R136, S136) |
| 137 | Editing a task name re-reads tokens (date, #project, @label, p1) | Partial | Present | Editing the name re-reads the date (next monday), labels and priority. (R137, S137) |

**Rows added (3):** #142 Uncompletable tasks: a "* " prefix makes a task a header/note without a checkbox (Missing); #143 Snooze a reminder from the notification (Present); #144 Add a task on a day picked in the calendar layout (Present).

**Rows removed:** none.

**Regressions vs round 2:** none. Every round-1 and round-2 check that passed in round 2 still passes on this commit (run3-full.log). Round-2 checks that now pass: R4, R23b, R41b, R43, R50, R53, R54, R61, R73b, R89 (word "trend" only), R95, R125, R128, R132, R136, R137 — the round-2 checks were mostly presence checks, so each claimed row also got a behaviour test in t-round3.js.

## Builder claims

Builders claim 16 rows as fixed or improved since round 2. Confirmed at the claimed status: 14 (#4, #16, #20, #43, #50, #53, #54, #61, #87, #95, #114, #125, #128, #132). Not confirmed: 2.

### Builder claims not confirmed

| # | Feature | Builder claim | My status | Why |
|---|---|---|---|---|
| 96 | Two-way Google Calendar sync | Present | Partial | Engine verified with the builders' schema-checked connector fake (reviewed): create, event→task move/resize, task→event rename, event delete clears the date. But eligible() only syncs start/due: a task added with Todoist syntax ("tomorrow at 7am", stored as planned) never reaches the calendar (S96p). Only on claude.ai (connector). Unverified against the real service. |
| 97 | Outlook calendar sync | Present | Partial | In the PWA build with my own Graph fake: event created with the time zone, Outlook move/rename → task, task move → event, complete → event deleted (S97). Same planned-date gap as row 96; not on the web page / claude.ai. Unverified against the real service. |

- **#96 / #97** — the sync engine itself works (create, both-way updates, newest wins, deletes) against the reviewed Google connector fake and my Graph fake. Rejected as Present because the core Todoist case fails: tasks dated with Todoist syntax are stored as `planned`, and `GX.cal.eligible()` only syncs `start`/`due`, so they never become events (S96p). #97 also only runs in the apps/PWA. Both are unverified against the real services.
- **#20** — "improved" is accurate (app-wide time zone); the row stays Partial.
- **#95** — confirmed, with a round-trip bug for recurring tasks (S95r).
- **#132** — confirmed; quick-add "#Inbox /Section" does not reach an Inbox section.

## Bugs and regressions found outside the checklist

- **Calendar sync ignores planned dates** (`integrations-extra.js` `GX.cal.eligible` checks only `start`/`due`). In Todoist quick-add style every dated task is stored as `planned`, so "Leg day tomorrow at 7am #Gym" never becomes a Google or Outlook event (S96p). The server e-mail digest has the same blind spot (`digestOf` reads `due` only).
- **Todoist CSV round trip loses recurrence:** a weekly task is exported with DATE `every monday starting 2026-11-23`; Trellis's own Todoist importer reads it back with no date and no recurrence (S95r).
- **"Add task below/above" in the Inbox** puts the new task at the bottom of the Inbox; in projects it lands in the right place (S136). `fixes-ui.js` `form:fx-ins` reorders `order` among project siblings, but the Inbox uses the per-list drag order.
- **Quick add "#Inbox /Reading"** does not file into the Inbox section; the title keeps "/Reading" (S132).
- **Calendar day + composer in Todoist style** stores the picked day as a deadline (`due`), not the Todoist date (`planned`) (S144). Minor.
- **Upcoming board at 1280 px:** day columns past the viewport need horizontal scrolling inside the board before you can drop on them. Expected for a board, noted only because drag-and-drop can't scroll it automatically.
- **Container restart:** the first full run was cut off by a container restart. Everything was re-run on commit 124042b (d297ac0 plus translation files only; English behaviour unchanged). I built the PWA into my own folder (`--out`) and the working tree stayed clean. Test harness note: board drags need the destination column measured before the mouse goes down (S128); that is a quirk of the test, not of the app.
- Layout and dark mode: the round-3 screens (Activity, Inbox sections, Today/Upcoming board, project calendar, Settings → Data / Calendar / Integrations, themed My Day) checked at 400 px in dark mode; see L400 for horizontal overflow and page errors. The themed list card stays readable in dark mode (U18d). No page errors in any round-3 browser context (errors-r3-todoist, errors-r3-mstodo, errors-pwa).


## Prioritised remaining gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Calendar sync: include planned dates (the Todoist "date") in GX.cal.eligible / taskToEvent; same for the e-mail digest (96, 97, 36) | S | Todoist users date tasks with "tomorrow at 7am"; today none of those reach Google/Outlook. |
| 2 | Todoist CSV: export recurring dates in a form the importer reads back ("every monday" + date), or teach the importer "starting …" (95) | S | Round trip silently drops recurrence and date. |
| 3 | "Add task below/above" in the Inbox and other non-project lists should use the list's manual order (136) | S | New task lands at the bottom of the Inbox. |
| 4 | Uncompletable "* " tasks (142) | S | Todoist idiom for headers/notes in a list. |
| 5 | Quick add "#Inbox /Section" → Inbox section (132) | S | Sections exist but cannot be targeted from quick add. |
| 6 | Karma: deduct for overdue tasks; filter colours (89, 82) | S | Small parity gaps in Productivity and Filters. |
| 7 | Smart reschedule suggestions by load in the date menu (24) | M | Todoist suggests lighter days. |
| 8 | Per-task fixed time zone (20) | M | App-wide zone exists; per-task zone does not. |
| 9 | Comment reactions and @mentions; voice notes inside comments (85) | M | Voice notes attach to the task only. |
| 10 | Outlook calendar sync on the web page/claude.ai (via the sync server), not only apps/PWA (97) | M | Web users cannot use it. |
| 11 | Sharing, assignees, roles (56, 10) | L | Needs a multi-user model. |
| 12 | Gmail/Outlook add-ins, Slack/Zapier apps, widgets (100, 101, 111) | L | Platform integrations. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: out of scope for a single-user app but possible on the web.
- Location reminders are the only N/A row.
- Code probes (G-*) are INFO only; they are never evidence for a Present row.
- Integration rows that need external accounts are Present only where my own realistic fake (or the reviewed builders' connector fake) exercised the full flow; all of them are "unverified against the real service".
- New rows this round: #142–#144.
