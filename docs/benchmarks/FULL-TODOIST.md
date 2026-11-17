# Full benchmark (round 6): Trellis vs Todoist

- **Reference tool:** Todoist (closed source)
- **Source basis:** knowledge-based. Public docs can't be reached from this container, so the checklist comes from the auditor's knowledge of Todoist as of 2025–2026. Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-17
- **Trellis commit:** `307fb75` (branch feat/sync-and-native, "WIP: wave 8 AppFlowy"). I audited a frozen `git archive 307fb75` copy (`scratchpad/fullbench/todoist-todo/trellis-r6`); /home/user/trellis was not touched.
- **Round:** 6 (independent re-audit). Earlier reports: `scratchpad/fullbench/round5/FULL-TODOIST.md`, `round4/` … `round1/`. Builder claims ("Present (fixed)" rows and "wave 7" notes) in `docs/benchmarks/FULL-TODOIST.md` were treated as unverified. Every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND6.md. Playwright/Chromium on the frozen app (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860; 400×860 in dark mode for layout. Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Microsoft Graph rows ran against my own Graph fake, on the plain web page and in the PWA rebuilt from the frozen copy. Planner create/delete ran against two versions of the fake: a lenient one, and a faithful one where `/me/planner/tasks` returns only tasks assigned to the user, as Graph documents. Google Calendar used the builders' connector fake, reviewed in round 3. E-mail and ICS fetch ran the real server process (my own SMTP sink and feed server). All round-1 to round-5 checks were re-run on this commit (no regressions). AI rows ran against my own fake Anthropic / OpenAI-compatible endpoints (Messages API, chat completions, audio transcriptions), configured through Settings → AI like a user would. Scripts are in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (parts: node, todoist, mstodo, round2, round3, r4t, r4m, r5t, r5m, r6t, r6m); tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js` … `t-round5.js`, `t-round6.js` (Z = Todoist, ZM = To Do), `s-email.js`, `s-email4.js`, `s-ics5.js`; results `results.json` (copy `results-round6.json`; round 5 in `results-round5-final.json`); logs `run6-*.log`; report `build6.js` + `rows-*-r6.js` (made by `mkrows6.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 6** | 148 | 135 | 5 | 3 | 2 | 1 | 2 | 145 | 93.1% | 94.8% |
| Round 5 (same 147 rows, round-5 statuses) | 147 | 132 | 6 | 4 | 2 | 1 | 2 | 144 | 91.7% | 93.8% |
| Round 4 (same 145 rows, round-4 statuses) | 145 | 129 | 7 | 4 | 2 | 1 | 2 | 142 | 90.8% | 93.3% |
| Round 3 (same 144 rows, round-3 statuses) | 144 | 122 | 13 | 4 | 2 | 1 | 2 | 141 | 86.5% | 91.1% |
| Round 2 (same 141 rows, round-2 statuses) | 141 | 103 | 25 | 8 | 2 | 1 | 2 | 138 | 74.6% | 83.7% |
| Round 1 (same 135 rows, round-1 statuses) | 135 | 82 | 36 | 13 | 1 | 1 | 2 | 132 | 62.1% | 75.8% |
| Builder claim (round-5 statuses + their round-6 claims, 147 rows) | 147 | 134 | 5 | 3 | 2 | 1 | 2 | 144 | 93.1% | 94.8% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator. 142 rows carry a test id, and 136 of those pass every check. The rest are failing checks or INFO probes that document a Partial/Missing gap.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick add | 20 | 19 | 1 | 0 | 0 | 0 | 0 | 95.0% | 97.5% |
| Dates | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Recurring | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 7 | 5 | 1 | 0 | 0 | 1 | 0 | 83.3% | 91.7% |
| Views | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Projects | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Collaboration | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0.0% | 0.0% |
| Sections | 7 | 6 | 0 | 0 | 1 | 0 | 0 | 85.7% | 85.7% |
| Sub-tasks | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Priorities | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Labels | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Comments | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| History | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Productivity | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Templates | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 11 | 6 | 3 | 1 | 1 | 0 | 0 | 54.5% | 68.2% |
| Keyboard | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Platform | 6 | 4 | 0 | 1 | 0 | 0 | 1 | 80.0% | 80.0% |
| Customisation | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r6) | r5 | r4 | r3 | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Quick add | Quick Add: a one-line composer reachable from any view (q / + button) | knowledge-based | Present | Present | Present | Present | Present | Present | T1 pass (t-todoist.js); ui-base.js renderHead #qa; keys.js q |  |
| 2 | Quick add | Natural-language dates ("tomorrow", "in 3 days", "next fri") set the task date | knowledge-based | Present | Present | Present | Present | Present | Present | T2 pass (t-todoist.js); X2 pass (t-round5.js); parse.js scanDates; Todoist style bare mon/wed/sat/sun (wave 6, C.after) | Round-4 minor gap fixed: "Dentist wed at 3pm" → "Dentist", Wed 18 Nov 15:00; "Pay rent sat", "Brunch sun 11am", "Call mom mon" parse; "Sun cream for the trip" and "Wed anniversary gift ideas" stay text (X2). |
| 3 | Quick add | Natural-language times ("at 5pm", "17:00") set a time on the date | knowledge-based | Present | Present | Present | Present | Present | Present | T3 pass (t-todoist.js); parse.js TIME_PATS |  |
| 4 | Quick add | Recognised tokens are highlighted inline in the text while typing | knowledge-based | Present | Present | Present | Present | Partial | Partial | R4 pass (t-round2.js); S4 pass (t-round3.js); S4n pass (t-round3.js); ui-extra.js inline highlight (mark.qa-hl over #qa) | Every Todoist token kind (date+time, p1, @label, #project, {deadline}, duration) is highlighted in place, aligned with the typed text, also at 400 px in dark mode. |
| 5 | Quick add | #Project files the task in an existing project | knowledge-based | Present | Present | Present | Present | Present | Present | T5 pass (t-todoist.js); parse.js todoist branch findProjectPrefix |  |
| 6 | Quick add | Unknown #Name offers to create that project (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | T6 pass (t-todoist.js); parse.js newProjectName → ui-base.js fieldsFromParsed | Trellis creates it without asking. |
| 7 | Quick add | "#Project /Section" puts the task in that section | knowledge-based | Present | Present | Present | Present | Present | Partial | T7 pass (t-todoist.js); T7b pass (t-todoist.js); R7 pass (t-round2.js); parse.js todoist /Section (title \|\| name) | Sections that only have a title (example data, Todoist CSV imports) now work with no page error (T7b, R7). |
| 8 | Quick add | @label adds labels | knowledge-based | Present | Present | Present | Present | Present | Present | T8 pass (t-todoist.js); parse.js todoist addTag |  |
| 9 | Quick add | p1–p4 set priority (p1 = most urgent, red) | knowledge-based | Present | Present | Present | Present | Present | Present | T9 pass (t-todoist.js); parse.js TODOIST_P; .check.p1 |  |
| 10 | Quick add | +name assigns the task to a collaborator | knowledge-based | Partial | Partial | Partial | Partial | Partial | Partial | R10 INFO (t-round2.js); parse.js takeGreedy("+", people) | Sets a free-text assignee; there are no collaborators or sharing. |
| 11 | Quick add | "!" token adds a reminder (!3pm, !30 min before) | knowledge-based | Present | Present | Present | Present | Present | Partial | R11 pass (t-round2.js); parse.js todoist "!" reminder token | !3pm sets an absolute reminder; !30 min before / !1h before are turned into absolute reminders before the task time. The 10:10 reminder fired in the test. |
| 12 | Quick add | {date} sets a deadline separate from the date | knowledge-based | Present | Present | Present | Present | Present | Present | T12 pass (t-todoist.js); parse.js deadlineVal → due, plain date → planned |  |
| 13 | Quick add | "for 45 min" / "for 1h 30m" sets a duration | knowledge-based | Present | Present | Present | Present | Present | Present | T13 pass (t-todoist.js); parse.js todoist duration → estimate |  |
| 14 | Quick add | Description line in the composer | knowledge-based | Present | Present | Present | Present | Present | Partial | R14 pass (t-round2.js); ui-sp-vik.js add-bar note field (note button / Alt+2) | The description is a note field in the add-bar under the composer (its button shows while the composer is focused), not a second line inside the box. |
| 15 | Quick add | Pasting several lines offers to add each line as a task | knowledge-based | Present | Present | Present | Present | Present | Present | T15 pass (t-todoist.js); ui-base.js quickAdd + QuickAdd.parseBatch |  |
| 16 | Quick add | Click a highlighted token to keep it as plain text | knowledge-based | Present | Present | Present | Present | Partial | Partial | S16 pass (t-round3.js); ui-extra.js .ux-lit (click a mark) | Clicking the highlighted "tomorrow" keeps it in the title and sets no date; the other tokens still apply. |
| 17 | Quick add | Setting to turn off smart date recognition | knowledge-based | Present | Present | Present | Present | Present | Present | T17 pass (t-todoist.js); settings.detectDates (ui-flows.js:952) |  |
| 18 | Quick add | Typing # or @ suggests matching projects / labels | knowledge-based | Present | Present | Present | Present | Present | Present | T18 pass (t-todoist.js); ui-interact.js token suggestions (todoist: # project, @ tag, + person) |  |
| 19 | Dates | Date picker with Today / Tomorrow / Next week / No date shortcuts and a calendar | knowledge-based | Present | Present | Present | Present | Present | Present | T19 pass (t-todoist.js); ui-detail.js QDATES d-qdate + date input | No "This weekend" chip. |
| 20 | Dates | Time zone per task (floating or fixed) | knowledge-based | Present | Present | Partial | Partial | Partial | Partial | V20 pass (t-round4.js); V20p pass (t-round4.js); X20 pass (t-round5.js); wave5-big.js task.tz + wave6-data.js (timed planned dates) | Round-4 gap fixed: Todoist quick add "Call New York office tomorrow at 9am" (planned) now has the Time zone section; New York gives "9:00 AM in New York = 2:00 PM", the row chip, the calendar at 14:00; kept after reload; floating puts it back at 9:00 (X20). Deadlines/start as before (V20). |
| 21 | Dates | Separate "date" (plan) and "deadline" (must finish by), both shown | knowledge-based | Present | Present | Present | Present | Present | Present | T21 pass (t-todoist.js); task.planned + due; ui-base.js BODY.today plannedTodayList |  |
| 22 | Dates | Timed tasks have a duration shown as a block in calendar layouts | knowledge-based | Present | Present | Present | Present | Present | Present | T22 pass (t-todoist.js); ui-calendar.js calItems (estimate as duration) |  |
| 23 | Dates | One-click "Reschedule" of all overdue tasks in Today | knowledge-based | Present | Present | Present | Present | Present | Partial | R23 pass (t-round2.js); R23b pass (t-round2.js); S23 pass (t-round3.js); ui-todo-tt.js tt-resched | Now also covers Todoist dates: a task whose *date* passed (planned) appears in Overdue and the Reschedule button moves it (S23; plannedOverdue defaults on in Todoist mode). |
| 24 | Dates | Smart reschedule suggestions (suggested days by load) | knowledge-based | Present | Present | Present | Partial | Partial | Partial | S24 pass (t-round3.js); V24 pass (t-round4.js); wave5-ui.js Suggested days (task details) | "Suggested days" lists open tasks per day for 7 days and marks the least busy; a click sets the Todoist date (planned). Todoist itself has since dropped Smart Schedule, so this row is about the older feature. |
| 25 | Recurring | Recurring phrases in Quick Add (every day / week / monday / month) | knowledge-based | Present | Present | Present | Present | Present | Present | T25 pass (t-todoist.js); parse.js REP_SRC/ruleFromPhrase |  |
| 26 | Recurring | Complex patterns: every 2nd tue, last day, weekday, every 3 months | knowledge-based | Present | Present | Present | Present | Present | Present | T26 pass (t-todoist.js); parse.js nthWeekday / byMonthDay -1 |  |
| 27 | Recurring | "every!" schedules the next date from completion | knowledge-based | Present | Present | Present | Present | Present | Present | T27 pass (t-todoist.js); parse.js every! → strategy fluid |  |
| 28 | Recurring | "starting …", "until …", "for N times" bound the series | knowledge-based | Present | Present | Present | Present | Present | Present | T28 pass (t-todoist.js); parse.js repeatModifiers |  |
| 29 | Recurring | Completing a recurring task moves it to the next date | knowledge-based | Present | Present | Present | Present | Present | Present | T29 pass (t-todoist.js); core.js completeTask + recur.js | Trellis closes the instance and creates a new one; comments stay on the old instance. |
| 30 | Recurring | Skip one occurrence / complete forever | knowledge-based | Present | Present | Present | Present | Present | Present | T30 pass (t-todoist.js); ui-detail.js d-skip, d-cancel-series |  |
| 31 | Reminders | Reminder at a set date and time, shown when due | knowledge-based | Present | Present | Present | Present | Present | Present | T31 pass (t-todoist.js); ui-detail.js rem-custom; reminders.js |  |
| 32 | Reminders | Relative reminder ("15 min before") that fires | knowledge-based | Present | Present | Present | Present | Present | Present | T32 pass (t-todoist.js); reminders.js rel anchor due |  |
| 33 | Reminders | Automatic default reminder for timed tasks | knowledge-based | Present | Present | Present | Present | Present | Present | T33 pass (t-todoist.js); settings.remindAtDue; activeReminderTimes |  |
| 34 | Reminders | Location reminders (arrive / leave) | knowledge-based | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | task.location is text only | Needs geofencing; not possible in a web page and no native code exists. |
| 35 | Reminders | Push / desktop notifications on every device, app closed | knowledge-based | Partial | Partial | Partial | Partial | Partial | Partial | Notification API while open; platform.js native scheduling | Web: only while the page is open. Native scheduling not testable here. |
| 36 | Reminders | Email reminders / daily digest by email | knowledge-based | Present | Present | Present | Present | Partial | Partial | S36 pass (s-email.js (real server)); V36 pass (s-email4.js (real server)); server src/integrations.js + smtp.js (Settings → E-mail on the sync server) | Real server + my SMTP sink, Todoist style synced to the server: REST input "Book dentist next friday #Home @health" is parsed with Todoist syntax (planned date); a timed planned date mails "Reminder: Call the bank"; the digest lists a past planned date under Overdue and today's planned dates under Due today (V36). Round-3 gap (digest read due only) fixed. |
| 37 | Views | Inbox as the default capture list | knowledge-based | Present | Present | Present | Present | Present | Present | T37 pass (t-todoist.js); ui-base.js BODY.inbox |  |
| 38 | Views | Today: overdue first, then today | knowledge-based | Present | Present | Present | Present | Present | Present | T38 pass (t-todoist.js); ui-base.js BODY.today |  |
| 39 | Views | Upcoming: tasks day by day | knowledge-based | Present | Present | Present | Present | Present | Present | T39 pass (t-todoist.js); ui-base.js BODY.upcoming | Range chips (7/14/30, custom) instead of an endless list with a week strip. |
| 40 | Views | Calendar layout (month / week) for scheduled tasks | knowledge-based | Present | Present | Present | Present | Present | Present | T40 pass (t-todoist.js); ui-calendar.js | Separate Calendar route rather than a layout of Upcoming. |
| 41 | Views | Drag tasks between days in Upcoming | knowledge-based | Present | Present | Present | Present | Partial | Partial | R41 pass (t-round2.js); S41 pass (t-round3.js); ui-todo-tt.js Upcoming day groups incl. empty days | Empty days are now listed; dropping a task on an empty day moves it there and keeps the time (S41). |
| 42 | Views | Group by and sort by in a view | knowledge-based | Present | Present | Present | Present | Present | Present | T42 pass (t-todoist.js); ui-base.js listToolbarHTML |  |
| 43 | Views | Per-view filter by priority / label / assignee / date | knowledge-based | Present | Present | Present | Present | Partial | Partial | S43 pass (t-round3.js); views-extra.js filter popover (vx-today / vx-upcoming / vx-project) | Operated by clicks in Today, Upcoming and a project: priority and label filters, each view keeps its own state. |
| 44 | Views | Show / hide completed tasks in a project | knowledge-based | Present | Present | Present | Present | Present | Present | T44 pass (t-todoist.js); ui-project.js doneToggle |  |
| 45 | Views | Search tasks by name and description | knowledge-based | Present | Present | Present | Present | Present | Present | T45 pass (t-todoist.js); ui-base.js BODY.search |  |
| 46 | Views | Command menu (Ctrl/Cmd+K) | knowledge-based | Present | Present | Present | Present | Present | Present | T46 pass (t-todoist.js); ui-plane.js openPalette |  |
| 47 | Projects | Create projects | knowledge-based | Present | Present | Present | Present | Present | Present | T47 pass (t-todoist.js); core.js createProject; new-project modal |  |
| 48 | Projects | Sub-projects nested in the sidebar | knowledge-based | Present | Present | Present | Present | Present | Present | T48 pass (t-todoist.js); ui-base.js projectNav depth |  |
| 49 | Projects | Colour per project | knowledge-based | Present | Present | Present | Present | Present | Present | T49 pass (t-todoist.js); project.color → sidebar dot |  |
| 50 | Projects | Favourites for projects, labels and filters | knowledge-based | Present | Present | Present | Present | Partial | Partial | S50 pass (t-round3.js); org-extra.js ox-tag-fav; sidebar Tags group | Labels can be starred on the Labels page; favourites lead the sidebar labels (Trellis keeps them in the Tags group, not in a shared Favorites block). |
| 51 | Projects | Archive and unarchive a project | knowledge-based | Present | Present | Present | Present | Present | Present | T51 pass (t-todoist.js); ui-project.js pj-archive |  |
| 52 | Projects | Project description | knowledge-based | Present | Present | Present | Present | Present | Present | T52 pass (t-todoist.js); project.notes |  |
| 53 | Projects | Comments on a project | knowledge-based | Present | Present | Present | Present | Missing | Missing | S53 pass (t-round3.js); org-extra.js project comments | Add, persists across reload, delete. |
| 54 | Projects | Switch a project between list, board and calendar layouts | knowledge-based | Present | Present | Present | Present | Partial | Partial | S54 pass (t-round3.js); views-extra.js project Calendar view | Calendar view tab with a No date tray; dragging an undated task onto a day plans it. |
| 55 | Projects | Duplicate a project with its tasks | knowledge-based | Present | Present | Present | Present | Present | Present | T55 pass (t-todoist.js); core.js duplicateProject |  |
| 56 | Collaboration | Share projects, invite people, roles | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); no sharing in app or server | Single-user by design, but sharing is possible on the web, so not N/A. |
| 57 | Sections | Sections inside a project | knowledge-based | Present | Present | Present | Present | Present | Present | T57 pass (t-todoist.js); ui-project.js listViewHTML |  |
| 58 | Sections | Add a task directly in a section | knowledge-based | Present | Present | Present | Present | Present | Present | T58 pass (t-todoist.js); ui-project.js pj-sec-add |  |
| 59 | Sections | Collapse a section | knowledge-based | Present | Present | Present | Present | Present | Present | T59 pass (t-todoist.js); ui-project.js pj-twist |  |
| 60 | Sections | Reorder sections | knowledge-based | Present | Present | Present | Present | Present | Present | T60 pass (t-todoist.js); ui-project.js pj-sec-move + section drag grip |  |
| 61 | Sections | Archive a finished section | knowledge-based | Present | Present | Present | Present | Missing | Missing | S61 pass (t-round3.js); fixes-ui.js pj-sec-archive; org-extra.js Archived sections | Archiving completes the section's open tasks and hides it; unarchive restores it. |
| 62 | Sections | In board layout, sections are the columns | knowledge-based | Different by design | Different by design | Different by design | Different by design | Different by design | Different by design | ui-project.js kanban buckets | Board columns are separate buckets, not the list sections. |
| 63 | Sub-tasks | Sub-tasks shown indented under the parent | knowledge-based | Present | Present | Present | Present | Present | Present | T63 pass (t-todoist.js); ui-outline.js nestedRowsHTML |  |
| 64 | Sub-tasks | Indent / outdent to make a sub-task | knowledge-based | Present | Present | Present | Present | Present | Present | T64 pass (t-todoist.js); T64k pass (t-todoist.js); ui-outline.js indentTask/outdentTask, Tab/Shift+Tab | No drag-to-indent. |
| 65 | Sub-tasks | Parent shows a done/total sub-task count | knowledge-based | Present | Present | Present | Present | Present | Present | T65 pass (t-todoist.js); ui-outline.js subCountHTML |  |
| 66 | Sub-tasks | Collapse a parent's sub-tasks | knowledge-based | Present | Present | Present | Present | Present | Present | T66 pass (t-todoist.js); ui-outline.js sub-twist |  |
| 67 | Priorities | Four priorities with distinct colours | knowledge-based | Present | Present | Present | Present | Present | Present | T67 pass (t-todoist.js); core prioClass .check.p1–p4 |  |
| 68 | Labels | Labels on tasks | knowledge-based | Present | Present | Present | Present | Present | Present | T68 pass (t-todoist.js); ui-detail.js d-newtag |  |
| 69 | Labels | Colour per label | knowledge-based | Present | Present | Present | Present | Present | Present | T69 pass (t-todoist.js); settings.tagColors → .m-label |  |
| 70 | Labels | Open a label to see its tasks | knowledge-based | Present | Present | Present | Present | Present | Partial | T70 pass (t-todoist.js); ui-flows.js tag click → tag: search |  |
| 71 | Labels | Rename and delete labels | knowledge-based | Present | Present | Present | Present | Present | Present | T71 pass (t-todoist.js); ui-flows.js tag-rename / tag-del | Renaming onto an existing label merges them. |
| 72 | Filters | Saved custom filters with a query | knowledge-based | Present | Present | Present | Present | Present | Present | T72 pass (t-todoist.js); save-search → filter page |  |
| 73 | Filters | Query words today / overdue / tomorrow / no date | knowledge-based | Present | Present | Present | Present | Partial | Partial | T73 pass (t-todoist.js); R73b pass (t-round2.js); S73 pass (t-round3.js); fixes-data.js plannedOverdue (unset = on in Todoist mode) | "overdue" now includes a passed Todoist date, in search and in a saved filter. |
| 74 | Filters | Query "7 days" / next N days | knowledge-based | Present | Present | Present | Present | Present | Present | T74 pass (t-todoist.js); parse.js compileTrellis /(\d+) days/ | Same planned-date caveat as row 73. |
| 75 | Filters | Query "due before: date" / "due after: date" | knowledge-based | Present | Present | Present | Present | Present | Partial | R75 pass (t-round2.js); parse.js todoistAtom due before:/after:, date before: |  |
| 76 | Filters | Query atoms p1, #project, @label | knowledge-based | Present | Present | Present | Present | Present | Partial | T76 pass (t-todoist.js); parse.js @label = tag in Todoist mode |  |
| 77 | Filters | ##project includes sub-projects | knowledge-based | Present | Present | Present | Present | Present | Partial | R77 pass (t-round2.js); parse.js todoistAtom ## |  |
| 78 | Filters | Query /section | knowledge-based | Present | Present | Present | Present | Present | Missing | T78 pass (t-todoist.js); R78 pass (t-round2.js); parse.js todoistAtom /section, /*, !/* |  |
| 79 | Filters | Boolean & \| ! and parentheses | knowledge-based | Present | Present | Present | Present | Present | Present | T79 pass (t-todoist.js); compileTrellis tokenizer |  |
| 80 | Filters | Comma shows several lists in one filter ("today, overdue") | knowledge-based | Present | Present | Present | Present | Present | Missing | T80 pass (t-todoist.js); R80 pass (t-round2.js); parse.js splitLists; ui-todo-tt.js partsHTML | One group per comma-separated part. |
| 81 | Filters | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | knowledge-based | Present | Present | Present | Present | Present | Partial | R81 pass (t-round2.js); parse.js todoistAtom | "assigned to: me" returns every task (single-user: there is no assignment model). |
| 82 | Filters | Filter colours and favourites | knowledge-based | Present | Present | Present | Partial | Partial | Partial | S82 pass (t-round3.js); V82 pass (t-round4.js); wave5-data.js Filters page (#filters) colour + favourite | Colour and favourite set on the Filters page; after reload the colour shows on the sidebar icon and the filter header. |
| 83 | Comments | Comment thread on a task | knowledge-based | Present | Present | Present | Present | Present | Present | T83 pass (t-todoist.js); ui-detail.js d-cmt |  |
| 84 | Comments | File attachments on comments/tasks | knowledge-based | Present | Present | Present | Present | Present | Partial | Q30 pass (t-round2.js); mindwtr-gaps.js localAttach (files up to 5 MB kept in the task) | Works in local mode now (wave 1), survives a reload. Files attach to the task, not to an individual comment; 5 MB per file without an asset store. |
| 85 | Comments | Voice notes, emoji reactions, @mentions | knowledge-based | Present | Present | Present | Partial | Missing | Missing | V85 pass (t-round4.js); wave5-big.js comment reactions / @mentions / voice notes | "@Sa" suggests "Sam Lee"; the posted comment stores and highlights the mention (kept after reload); 👍 reaction with count, click again removes it; a voice note recorded with the fake microphone becomes its own comment with an audio player, and deleting that comment removes the recording. |
| 86 | History | Browse completed tasks | knowledge-based | Present | Present | Present | Present | Present | Present | T86 pass (t-todoist.js); ui-views.js BODY.history |  |
| 87 | History | Activity log across projects | knowledge-based | Present | Present | Present | Present | Partial | Partial | S87 pass (t-round3.js); org-extra.js activity route | Added / completed / changed events across projects, filter by project, task names open the task. |
| 88 | History | Undo from the toast after complete/delete | knowledge-based | Present | Present | Present | Present | Present | Present | T88 pass (t-todoist.js); main.js S.lastUndo, toast undo |  |
| 89 | Productivity | Karma points and levels | knowledge-based | Present | Present | Partial | Partial | Partial | Partial | R89 pass (t-round2.js); V89 pass (t-round4.js); V89p pass (t-round4.js); X89 pass (t-round5.js); wave5-data.js karmaPenalty + wave6-data.js (passed planned dates) | Round-4 gap fixed: three Todoist dates passed 11 days ago cost 6 points (60 → 54); a date passed 2 days ago costs nothing yet; rescheduling does not give the karma back, as in Todoist (X89, V89p). |
| 90 | Productivity | Daily goal with streak | knowledge-based | Present | Present | Present | Present | Present | Present | T90 pass (t-todoist.js); ui-views.js BODY.progress |  |
| 91 | Productivity | Weekly goal | knowledge-based | Present | Present | Present | Present | Present | Present | T91 pass (t-todoist.js); bench.js progressExtrasHTML |  |
| 92 | Productivity | Days off / vacation protect the streak | knowledge-based | Present | Present | Present | Present | Present | Present | T92 pass (t-todoist.js); bench.js isDayOff/goalStreak |  |
| 93 | Productivity | Completed-per-day chart | knowledge-based | Present | Present | Present | Present | Present | Present | T93 pass (t-todoist.js); ui-views.js last-7-days bars |  |
| 94 | Templates | Save a project as a template and start new projects from it | knowledge-based | Present | Present | Present | Present | Present | Present | T94 pass (t-todoist.js); templates.js |  |
| 95 | Templates | Export / import a project as a CSV template | knowledge-based | Present | Present | Present | Present | Partial | Partial | R95 pass (t-round2.js); S95 pass (t-round3.js); V95 pass (t-round4.js); io-extra.js io-export-todoist / io-export-template | Round-3 bug fixed: "every monday starting 2026-11-23" and "every day at 07:30 starting 2026-11-17" now come back with date, time and repeat (S95r, V95). |
| 96 | Integrations | Two-way Google Calendar sync | knowledge-based | Present | Present | Present | Partial | Partial | Partial | S96 pass (t-round3.js); S96p pass (t-round3.js); V96 pass (t-round4.js); integrations-extra.js GX.cal (planned dates) + gcalAdapter (claude.ai connector) | Round-3 gap fixed: Todoist-style "Dentist wednesday at 3pm for 45 min" becomes a 15:00–15:45 event, "Buy stamps thursday" an all-day event; moving the event updates the planned date and duration; moving the task in Trellis moves the all-day event (V96). Builders' connector fake (reviewed). Google sync runs through the claude.ai connector only. Unverified against the real service. |
| 97 | Integrations | Outlook calendar sync | knowledge-based | Present | Present | Present | Partial | Partial | Partial | S97 pass (t-round3.js); V97 pass (t-round4.js); integrations-extra.js GX.cal.graphAdapter (web page, self-hosted web app, apps/PWA) | Now also on the plain web page (file://, browser CORS) with my Graph fake: a Todoist-dated (planned) 9:00 task becomes a 9:00–9:30 event in Europe/London and an Outlook move updates the planned time (V97); PWA run as before (S97). Not inside claude.ai (CSP). Unverified against the real service. |
| 98 | Integrations | Calendar feed (ICS) of your tasks (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | N-ics pass (run.js node harness); server/src/ics.js; server/test/rest.test.js "calendar feed" | Needs the self-hosted server. |
| 99 | Integrations | Forward an email to create a task | knowledge-based | Present | Present | Present | Present | Present | Present | N-email pass (run.js node harness); server/src/email-in.js; server/test/email-in.test.js | Needs the self-hosted server and an inbound-mail service. |
| 100 | Integrations | Gmail / Outlook add-ins | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | G-addin INFO (run.js code probe); - |  |
| 101 | Integrations | Slack, Zapier, IFTTT and similar apps | knowledge-based | Partial | Partial | Partial | Partial | Partial | Partial | G-zapier INFO (run.js code probe); server REST + MCP | No ready-made apps. |
| 102 | Integrations | Browser extension to add the current page | knowledge-based | Different by design | Different by design | Different by design | Different by design | Different by design | Missing | R102 pass (t-round2.js); ui-sp-vik.js bookmarklet (?title=&url=) in Settings → Integrations | No extension, but a bookmarklet opens Trellis with an add dialog prefilled with the page title and URL; the task keeps the link (R102). Same goal, different mechanism. |
| 103 | Integrations | Voice assistants (Siri / Google / Alexa) | knowledge-based | Partial | Partial | Partial | Partial | Partial | Partial | Apple Shortcuts → trellis://add | Siri via a Shortcut only. |
| 104 | Integrations | Public REST API | knowledge-based | Present | Present | Present | Present | Present | Present | N-rest pass (run.js node harness); server/src/app.js /v1; server/test/rest.test.js | Self-hosted server only. |
| 105 | Integrations | AI assistant (task breakdown, voice-to-tasks) (uncertain) | knowledge-based | Present | Partial | Partial | Partial | Partial | Partial | Z105 pass (t-round6.js); appflowy-ai.js web provider (Settings → AI → "Use my own AI provider") → CAP.sample; ui-detail.js ai-steps; ui-flows.js bd-ai | Outside claude.ai now: with my fake Anthropic endpoint and a key entered in Settings → AI (stored AES-GCM encrypted, never in plain text), "Suggest steps" breaks "Plan the team offsite" into 3 picked checklist steps, and Paste list → "Sort it out with AI" turns a rambling note into 3 tasks (one with a date). Before setup the AI buttons are hidden and Settings says why (Z105). Needs the user's own API key (Todoist bundles the model). Voice-to-tasks is now scored on its own row (#148). Unverified against the real service. |
| 106 | Keyboard | Shortcut cheat sheet (?) | knowledge-based | Present | Present | Present | Present | Present | Present | T106 pass (t-todoist.js); main.js helpModal |  |
| 107 | Keyboard | Go-to sequences (g t, g u, g i) | knowledge-based | Present | Present | Present | Present | Present | Present | T107 pass (t-todoist.js); keys.js Todoist preset |  |
| 108 | Keyboard | Keys act on the selected task (priority, complete) | knowledge-based | Present | Present | Present | Present | Present | Present | T108 pass (t-todoist.js); keys.js Todoist preset 1–4, e |  |
| 109 | Keyboard | System-wide Quick Add hotkey | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop Tauri Ctrl+Shift+Space |  |
| 110 | Platform | Apps for desktop, mobile, watch | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ (Tauri), mobile/ (Capacitor) | Native builds not runnable here; no watch app. |
| 111 | Platform | Home-screen widgets | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 112 | Platform | Works offline | knowledge-based | Present | Present | Present | Present | Present | Present | T112 pass (t-todoist.js); storage.js local-first | Checked with every network request blocked. |
| 113 | Platform | Sync across devices | knowledge-based | Present | Present | Present | Present | Present | Present | N-sync pass (run.js node harness); N-authsync pass (run.js node harness); sync.js; server/test/auth-sync.test.js | Needs a user-provided sync target. |
| 114 | Platform | Automatic backups | knowledge-based | Present | Present | Present | Present | Partial | Partial | S114 pass (t-round3.js); io-extra.js automatic backups (IndexedDB, daily, rotating) | One on open, another after a day with changes; restoring brings a purged task back. |
| 115 | Platform | Import from CSV / other apps | knowledge-based | Present | Present | Present | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV; importers.js |  |
| 116 | Customisation | Colour themes | knowledge-based | Present | Present | Present | Present | Present | Present | T116 pass (t-todoist.js); bench.js accent colours |  |
| 117 | Customisation | Follow system dark mode | knowledge-based | Present | Present | Present | Present | Present | Present | T117 pass (t-todoist.js); ui-layout.js system theme | Checked at 400px. |
| 118 | Customisation | Hide / show sidebar views | knowledge-based | Present | Present | Present | Present | Present | Present | T118 pass (t-todoist.js); ui-flows.js nav-hide |  |
| 119 | Customisation | Choose the start view | knowledge-based | Present | Present | Present | Present | Present | Missing | T119 pass (t-todoist.js); main.js start page applied after settings load |  |
| 120 | Tasks | Markdown in the task description | knowledge-based | Present | Present | Present | Present | Present | Present | T120 pass (t-todoist.js); parity.js notesMarkdownHTML |  |
| 121 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | Present | Present | Present | T121 pass (t-todoist.js); ui-detail.js d-dup |  |
| 122 | Tasks | Move a task to another project | knowledge-based | Present | Present | Present | Present | Present | Present | T122 pass (t-todoist.js); ui-detail.js #d-proj |  |
| 123 | Tasks | Copy a link that opens the task | knowledge-based | Present | Present | Present | Present | Present | Present | T123 pass (t-todoist.js); ui-detail.js d-copy-link; hash route |  |
| 124 | Tasks | Multi-select and bulk edit | knowledge-based | Present | Present | Present | Present | Present | Present | T124 pass (t-todoist.js); ui-interact.js Ctrl-click; main.js bulk-* |  |
| 125 | Tasks | Drag to reorder tasks by hand | knowledge-based | Present | Present | Present | Present | Partial | Partial | R125k pass (t-round2.js); S125 pass (t-round3.js); views-extra.js drag reorder in every list | Drag reorders the Inbox and Today; the order survives a reload. |
| 126 | Tasks | Delete tasks (with undo) | knowledge-based | Present | Present | Present | Present | Present | Present | T126 pass (t-todoist.js); ui-views.js Trash | Trellis keeps a 90-day trash. |
| 127 | Tasks | Print a project (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Missing | R127 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 128 | Views | Board layout for Today, Upcoming and filters too (uncertain) | knowledge-based | Present | Present | Present | Present | Partial | Partial | S128 pass (t-round3.js); views-extra.js vx-layout board for Today / Upcoming | Board toggle in Today and Upcoming; dragging a card to another day column moves the task. |
| 129 | Views | Calendar events shown in Today and Upcoming | knowledge-based | Present | Present | Present | Present | Present | Present | T129 pass (t-todoist.js); bench.js calEventsTodayHTML / calEventsDayHTML | Event sources: Google Calendar connector or native ICS feeds. |
| 130 | Sub-tasks | Completing a parent completes its sub-tasks | knowledge-based | Present | Present | Present | Present | Present | Partial | R130 pass (t-round2.js); ui-todo-tt.js completeSubtasks setting | Opt-in setting (Settings → Smart lists and completion); off, a toast offers "Complete them". |
| 131 | Tasks | Reopen a completed task | knowledge-based | Present | Present | Present | Present | Present | Present | T131 pass (t-todoist.js); ui-views.js history toggle → reopenTask |  |
| 132 | Sections | Sections in the Inbox (uncertain) | knowledge-based | Present | Present | Present | Present | Missing | Missing | S132 pass (t-round3.js); V132 pass (t-round4.js); org-extra.js Inbox sections (settings.inboxSections) | Round-3 bug fixed: "#Inbox /Errands p3 @post" from Today files the task in the Inbox section and strips the tokens; multi-word section names work; "#Inbox" alone creates no project (V132). |
| 133 | Dates | Type natural language in the task's date field | knowledge-based | Present | Present | Present | Present | Present | Missing | R133 pass (t-round2.js); ui-todo-tt.js tt-nldate (drawer "Type a date") | Separate "Type a date" box next to the pickers; sets planned (Todoist mode default), due or start. |
| 134 | Views | Task counts next to projects and views in the sidebar | knowledge-based | Present | Present | Present | Present | Present | Present | T134 pass (t-todoist.js); ui-base.js navBtn / projectNav counts |  |
| 135 | Projects | Reorder projects in the sidebar by drag | knowledge-based | Present | Present | Present | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); ui-base.js sidebar order; sidebar project drag | Sidebar follows the manual order and projects can be dragged within the sidebar. |
| 136 | Tasks | Add a task directly above or below another from its menu | knowledge-based | Present | Present | Present | Partial | Missing | (new row) | R136 pass (t-round2.js); S136 pass (t-round3.js); V136 pass (t-round4.js); fixes-ui.js fx-add-above / fx-add-below | Round-3 bug fixed: above/below in the Inbox lands next to the chosen task and the order survives a reload (V136). |
| 137 | Quick add | Editing a task name re-reads tokens (date, #project, @label, p1) | knowledge-based | Present | Present | Present | Present | Partial | (new row) | R137 pass (t-round2.js); S137 pass (t-round3.js); ui-sp-vik.js reparseTitle | Editing the name re-reads the date (next monday), labels and priority. |
| 138 | Projects | Delete a project | knowledge-based | Present | Present | Present | Present | Present | (new row) | M19 pass (t-mstodo.js); ui-project.js pj-del (to Trash) |  |
| 139 | Customisation | Start-of-week setting used by dates and calendars | knowledge-based | Present | Present | Present | Present | Present | (new row) | M53 pass (t-mstodo.js); R139 pass (t-round2.js); settings.weekStart |  |
| 140 | Recurring | Recurring with a time of day ("every weekday at 9am") | knowledge-based | Present | Present | Present | Present | Present | (new row) | R140 pass (t-round2.js); parse.js |  |
| 141 | Keyboard | Shortcut on the selected task opens its date ("t" = schedule) | knowledge-based | Present | Present | Present | Present | Present | (new row) | R141 pass (t-round2.js); keys.js Todoist preset t → #d-planned |  |
| 142 | Tasks | Uncompletable tasks: a "* " prefix makes a task a header/note without a checkbox | knowledge-based | Present | Present | Present | Missing | (new row) | (new row) | S142 pass (t-round3.js); V142 pass (t-round4.js); wave5-ui.js uncompletable (Todoist style "* ") | "* Groceries:" → task without a checkbox; the complete key "e" leaves it open; the details switch makes it a normal task again. |
| 143 | Reminders | Snooze a reminder from the notification | knowledge-based | Present | Present | Present | Present | (new row) | (new row) | S143 pass (t-round3.js); reminders.js alert snooze | "10 min" in the alert adds a snoozed reminder. |
| 144 | Views | Add a task on a day picked in the calendar layout | knowledge-based | Present | Present | Present | Present | (new row) | (new row) | S144 pass (t-round3.js); V144 pass (t-round4.js); ui-calendar.js calDay → composer default | Round-3 bug fixed: in Todoist style the task gets the picked day as its Todoist date (planned), not a deadline. |
| 145 | Tasks | Markdown formatting in task names (bold, italic, links) shown formatted in lists | knowledge-based | Present | Present | Missing | (new row) | (new row) | (new row) | V145 pass (t-round4.js); X145 pass (t-round5.js); Z145c pass (t-round6.js); wave6-ui.js rowHTML wrapper (mdInline), Settings → "Formatting in task names" | **bold**, *italic*, `code`, ~~strike~~ and [links](https://…) render in list rows (Inbox, Today, Upcoming, projects); a link opens a new tab without opening the task; javascript: links and raw HTML stay inert; the editor keeps the raw text; the setting switches it off (X145). Round-5 minor gap fixed: calendar chips render it too (bold; links as plain underlined text inside the chip) (Z145c). |
| 146 | Quick add | Quick Add understands dates and times in the app language (Todoist parses its supported languages) | knowledge-based | Present ¹ | Partial | (new row) | (new row) | (new row) | (new row) | X146 pass (t-round5.js); Z146 pass (t-round6.js); parse.js LOC_WORDS + TIME_WORDS (I18n.lang) | Round-5 gap fixed. Todoist style with the UI language switched in Settings: "Zahnarzt morgen um 15 Uhr #Arbeit p1" → "Zahnarzt", 17 Nov 15:00, p1, #Arbeit; "Dentiste demain à 15h #Arbeit"; "Dentista mañana a las 3 de la tarde"; "Llamar a Ana mañana a las 15:00 p2"; "Dentista domani alle 15"; "Tandarts morgen om 15 uur"; "歯医者 明日午後3時" all give 15:00 tomorrow with the time words removed from the title (Z146, X146). |
| 147 | Templates | Template gallery: ready-made project templates to start from | knowledge-based | Present ¹ | Missing | (new row) | (new row) | (new row) | (new row) | Z147 pass (t-round6.js); wave7-ui.js galleryTemplates / galleryHTML / w7u-gal-use (applyTemplate) | Templates page and New project → "Template gallery" list five ready-made projects (Weekly review, Trip planning, Moving house, Product launch, Reading list). "Use template" on Trip planning with start 1 Dec created "Lisbon trip" with 3 sections, 7 tasks, a checklist and due dates 1–21 Dec keeping their spacing; "Save a copy" put Weekly review in my own templates (Z147). Much smaller than Todoist's categorised gallery (5 vs. dozens, no categories or community templates). |
| 148 | Integrations | Ramble / voice to tasks: speak freely and AI turns it into separate tasks (uncertain) | knowledge-based | Present (fixed) | (new row) | (new row) | (new row) | (new row) | (new row) | Z148 pass (t-round6.js); W50 INFO (t-round4.js); appflowy-ai.js meeting notes (afa-stt, afa-meet, afa-items-apply); quick-add dictation (W50) | With an OpenAI-compatible provider, a recorded audio file attached to a task is transcribed ("Transcribe memo.webm", my STT fake), and "Turn into notes and action items" adds meeting notes and creates the 2 action items as tasks, one with its date (Z148). But outside claude.ai there is no live "speak now" capture into this flow: the recording has to be made elsewhere and attached. Live dictation into quick add (Web Speech, W50) makes one task per utterance. Unverified against the real service. **Wave 9 (W9A-05, test/wave9-ai.smoke.js):** live capture outside claude.ai: a Ramble button in quick add (shown when the provider is OpenAI-compatible, i.e. has speech to text, and the browser has a microphone and MediaRecorder) records the microphone, sends the recording to <base>/audio/transcriptions, shows the editable transcript, has the model split it into separate tasks (date and existing project when said), and adds the ticked ones to the Inbox. Tested with Chromium's fake microphone and a mocked endpoint; unverified against a real service. |

¹ Builders claim this row is fixed or improved since round 5 (see "Builder claims").

## Changed vs round 5

Round 5 (commit c5b1d82): 147 rows, 132 Present, 91.7% (93.8% incl. partial). Round 6 (commit 307fb75): 148 rows, 135 Present, 93.1% (94.8% incl. partial).

**Status changes (3):**

| # | Feature | Round 5 | Round 6 | Reason / evidence |
|---|---|---|---|---|
| 105 | AI assistant (task breakdown, voice-to-tasks) | Partial | Present | Outside claude.ai now: with my fake Anthropic endpoint and a key entered in Settings → AI (stored AES-GCM encrypted, never in plain text), "Suggest steps" breaks "Plan the team offsite" into 3 picked checklist steps, and Paste list → "Sort it out with AI" turns a rambling note into 3 tasks (one with a date). Before setup the AI buttons are hidden and Settings says why (Z105). Needs the user's own API key (Todoist bundles the model). Voice-to-tasks is now scored on its own row (#148). Unverified against the real service. (Z105) |
| 146 | Quick Add understands dates and times in the app language (Todoist parses its supported languages) | Partial | Present | Round-5 gap fixed. Todoist style with the UI language switched in Settings: "Zahnarzt morgen um 15 Uhr #Arbeit p1" → "Zahnarzt", 17 Nov 15:00, p1, #Arbeit; "Dentiste demain à 15h #Arbeit"; "Dentista mañana a las 3 de la tarde"; "Llamar a Ana mañana a las 15:00 p2"; "Dentista domani alle 15"; "Tandarts morgen om 15 uur"; "歯医者 明日午後3時" all give 15:00 tomorrow with the time words removed from the title (Z146, X146). (X146, Z146) |
| 147 | Template gallery: ready-made project templates to start from | Missing | Present | Templates page and New project → "Template gallery" list five ready-made projects (Weekly review, Trip planning, Moving house, Product launch, Reading list). "Use template" on Trip planning with start 1 Dec created "Lisbon trip" with 3 sections, 7 tasks, a checklist and due dates 1–21 Dec keeping their spacing; "Save a copy" put Weekly review in my own templates (Z147). Much smaller than Todoist's categorised gallery (5 vs. dozens, no categories or community templates). (Z147) |

**Not a status change:** #145 keeps Present. The round-5 minor gap (calendar chips) is fixed (Z145c).

**Rows added (1):** #148 Ramble / voice to tasks: speak freely and AI turns it into separate tasks (Partial).

**Rows removed:** none.

**Regressions vs round 5:** none. Every round-1 to round-5 check that passed in round 5 still passes on 307fb75 (`run6-*.log`; results-round5-final.json compared with results.json). Three round-5 checks now pass: X146, Y48f and X145c. Each claimed row also got its own behaviour test in t-round6.js.

## Builder claims

Builders claim 2 row statuses as fixed or improved for round 6. Confirmed at (or above) the claimed status: 2 (#146, #147). Not confirmed: 0.

### Builder claims not confirmed

None at row level.

- **#146** confirmed. Seven Todoist-style sentences in German, French, Spanish, Italian, Dutch and Japanese get tomorrow at 15:00. The time words are removed from the title, and #project and p1/p2 still apply (Z146).
- **#147** confirmed. A gallery of 5 ready-made project templates sits on the Templates page and in the New project dialog. "Use template" creates sections, tasks, a checklist and due dates spaced from the chosen start day, and "Save a copy" adds the template to your own (Z147). It is far smaller than Todoist's gallery.
- **Calendar chips render Markdown** (wave-7 note on #145): confirmed (Z145c).
- **Not claimed, but improved by wave 8:** #105 AI assistant now works outside claude.ai with the user's own Anthropic or OpenAI-compatible key: Partial → Present (Z105). I split voice-to-tasks out into the new row #148 (Partial, Z148).

## Bugs and regressions

**Round-5 bugs, re-checked on 307fb75**

| Round-5 bug | Now | Evidence |
|---|---|---|
| Planner tasks created from Trellis had no assignment, so with Graph's real behaviour (`/me/planner/tasks` = tasks assigned to me) deletes and completions never reached Planner (MS To Do #48) | Fixed. New tasks are POSTed with an assignment for the signed-in user (from GET /me); completion PATCH and DELETE go out with the ETag | ZM48, Y48f |
| Quick add in other languages read date words but not time words (Todoist #146) | Fixed for the 6 languages I tried (de, fr, es, it, nl, ja) | Z146, X146 |
| Markdown task names showed raw markup in calendar chips (minor) | Fixed: bold renders; a link shows as underlined text, not a live link, inside the chip | Z145c |
| Upcoming board needs horizontal scrolling before dropping on later days | Unchanged (normal for a board) | — |
| Workspace credential leak (fixed in round 5) | Still fixed | X-ws |

**New findings this round**

- No regressions. All 1–5 round checks re-ran on 307fb75, and every check that passed in round 5 still passes (`run6-*.log`; `results-round5-final.json` compared with `results.json`). Three round-5 checks that failed now pass: X146, Y48f and X145c.
- No page errors in any round-6 context. No data loss: a 20 MB attachment comes back byte-for-byte after a reload (ZM30), and opening and closing a task with Markdown notes leaves the notes unchanged under the new wave-8 editor code. At 400 px in dark mode, the template gallery, Settings → AI, Settings → General, AI chat, the calendar, Today and task details have no horizontal overflow, and the gallery cards are dark (L400d).
- The AI key is handled correctly. The key entered in Settings → AI never appears in plain text in localStorage (it is stored AES-GCM-encrypted), and every provider call carried it (Z105, ZM62).
- Minor (MS To Do #48): imported Planner tasks don't show which plan or bucket they belong to. Only the internal `ext` record has the ids (ZM48ctx).
- Minor (MS To Do #48): when a default plan is chosen, unassigned tasks from that plan are imported along with tasks assigned to me ("Unassigned plan task" in ZM48). The builders intend this, but To Do's "Assigned to me" would not show them.
- Test notes: I audited a frozen `git archive 307fb75` copy in `todoist-todo/trellis-r6`. The PWA was rebuilt from it into `todoist-todo/pwa` (the round-5 build is kept in `pwa-c5b1d82`). The 307fb75 commit message says "WIP … A in progress, untested". The block editor (package A) is not the default notes editor, and nothing in these two checklists depends on it.


## Prioritised remaining gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Live voice capture into AI task extraction outside claude.ai (record in the app → transcribe → tasks) (148) | S | The STT and action-item flow works, but only on an audio file recorded elsewhere and attached. |
| 2 | Web push notifications with the app closed (35) | M | Needs a push service on the sync server. Reminders fire only while the page is open (Z35: no push subscription code). |
| 3 | Larger, categorised template gallery (147) | M | There are 5 bundled templates. Todoist has dozens, in categories. |
| 4 | Slack / Zapier / IFTTT apps (101) | M | The REST API and webhooks exist, but there are no ready-made apps. |
| 5 | Voice assistants (Siri / Google / Alexa) beyond the Shortcuts URL (103) | M | Only a Siri Shortcut is possible. |
| 6 | Live check of the calendar and AI integrations against real Google / Microsoft / AI accounts (96, 97, 105) | S | All evidence comes from fakes. |
| 7 | Collaborators for +name assignment (10) | L | Needs a multi-user model. Today the assignee is free text. |
| 8 | Sharing, collaborators, roles (56) | L | Needs a multi-user model. |
| 9 | Gmail / Outlook add-ins (100) | L | Platform integrations. |
| 10 | Home-screen widgets (111) | L | Native work. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: they are out of scope for a single-user app but possible on the web.
- Location reminders are the only N/A row.
- Code probes (G-*, Z35) and INFO messages are never evidence for a Present row.
- Integration rows that need external accounts (calendar, AI) are Present only where my own realistic fake (or the reviewed builders' connector fake) exercised the full flow. All of them are "unverified against the real service".
- Checklist: I added #148 (Todoist Ramble: voice → several tasks; marked uncertain because I am not sure of its exact shape) and narrowed #105 to the text assistant. I found no other missing personal-use features. Team-only features (workspaces, roles, folders) stay out of scope beyond #56.
- AI rows (#105, #148) need the user's own API key on the web, while Todoist includes the model. I count this as the same user goal reached through a different mechanism, not as a missing aspect.
