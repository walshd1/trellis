# Full benchmark (round 5): Trellis vs Todoist

- **Reference tool:** Todoist (closed source)
- **Source basis:** knowledge-based. Public docs can't be reached from this container, so the checklist comes from the auditor's knowledge of Todoist as of 2025–2026. Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-17
- **Trellis commit:** `c5b1d82` (branch feat/sync-and-native). I audited a frozen `git archive c5b1d82` copy (`scratchpad/fullbench/todoist-todo/src`), so translation-only commits made during the audit don't affect the results.
- **Round:** 5 (independent re-audit). Earlier reports: `scratchpad/fullbench/round4/FULL-TODOIST.md`, `round3/`, `round2/`, `round1/`. Builder claims ("Present (fixed)" / "Partial (improved)", "Wave 6" notes) in `docs/benchmarks/FULL-TODOIST.md` were treated as unverified. Every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND5.md. Playwright/Chromium on the frozen app (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860; 400×860 in dark mode for layout. Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Microsoft Graph rows ran against my own Graph fake, on the plain web page and in the PWA rebuilt from the frozen copy. Planner create/delete ran against two versions of the fake: a lenient one, and a faithful one where `/me/planner/tasks` returns only tasks assigned to the user, as Graph documents. Google Calendar used the builders' connector fake, reviewed in round 3. E-mail and ICS fetch ran the real server process (my own SMTP sink and feed server). All round-1 to round-4 checks were re-run on this commit. Scripts are in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (parts: node, todoist, mstodo, round2, round3, r4t, r4m, r5t, r5m); tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js`, `t-round3.js`, `t-round4.js`, `t-round5.js` (X = Todoist, Y = To Do), `s-email.js`, `s-email4.js`, `s-ics5.js`; results `results.json` (copy `results-round5.json`; round 4 in `results-round4.json`); logs `run5-*.log`; report `build5.js` + `rows-*-r5.js` (made by `mkrows5.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 5** | 147 | 132 | 6 | 4 | 2 | 1 | 2 | 144 | 91.7% | 93.8% |
| Round 4 (same 145 rows, round-4 statuses) | 145 | 129 | 7 | 4 | 2 | 1 | 2 | 142 | 90.8% | 93.3% |
| Round 3 (same 144 rows, round-3 statuses) | 144 | 122 | 13 | 4 | 2 | 1 | 2 | 141 | 86.5% | 91.1% |
| Round 2 (same 141 rows, round-2 statuses) | 141 | 103 | 25 | 8 | 2 | 1 | 2 | 138 | 74.6% | 83.7% |
| Round 1 (same 135 rows, round-1 statuses) | 135 | 82 | 36 | 13 | 1 | 1 | 2 | 132 | 62.1% | 75.8% |
| Builder claim (round-4 statuses + their round-5 claims, 145 rows) | 145 | 132 | 5 | 3 | 2 | 1 | 2 | 142 | 93.0% | 94.7% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator. 140 rows carry a test id, and 133 of those pass every check. The rest are failing checks or INFO probes that document a Partial/Missing gap.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick add | 20 | 18 | 2 | 0 | 0 | 0 | 0 | 90.0% | 95.0% |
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
| Templates | 3 | 2 | 0 | 1 | 0 | 0 | 0 | 66.7% | 66.7% |
| Integrations | 10 | 5 | 3 | 1 | 1 | 0 | 0 | 50.0% | 65.0% |
| Keyboard | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Platform | 6 | 4 | 0 | 1 | 0 | 0 | 1 | 80.0% | 80.0% |
| Customisation | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r5) | r4 | r3 | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Quick add | Quick Add: a one-line composer reachable from any view (q / + button) | knowledge-based | Present | Present | Present | Present | Present | T1 pass (t-todoist.js); ui-base.js renderHead #qa; keys.js q |  |
| 2 | Quick add | Natural-language dates ("tomorrow", "in 3 days", "next fri") set the task date | knowledge-based | Present | Present | Present | Present | Present | T2 pass (t-todoist.js); X2 pass (t-round5.js); parse.js scanDates; Todoist style bare mon/wed/sat/sun (wave 6, C.after) | Round-4 minor gap fixed: "Dentist wed at 3pm" → "Dentist", Wed 18 Nov 15:00; "Pay rent sat", "Brunch sun 11am", "Call mom mon" parse; "Sun cream for the trip" and "Wed anniversary gift ideas" stay text (X2). |
| 3 | Quick add | Natural-language times ("at 5pm", "17:00") set a time on the date | knowledge-based | Present | Present | Present | Present | Present | T3 pass (t-todoist.js); parse.js TIME_PATS |  |
| 4 | Quick add | Recognised tokens are highlighted inline in the text while typing | knowledge-based | Present | Present | Present | Partial | Partial | R4 pass (t-round2.js); S4 pass (t-round3.js); S4n pass (t-round3.js); ui-extra.js inline highlight (mark.qa-hl over #qa) | Every Todoist token kind (date+time, p1, @label, #project, {deadline}, duration) is highlighted in place, aligned with the typed text, also at 400 px in dark mode. |
| 5 | Quick add | #Project files the task in an existing project | knowledge-based | Present | Present | Present | Present | Present | T5 pass (t-todoist.js); parse.js todoist branch findProjectPrefix |  |
| 6 | Quick add | Unknown #Name offers to create that project (uncertain) | knowledge-based | Present | Present | Present | Present | Present | T6 pass (t-todoist.js); parse.js newProjectName → ui-base.js fieldsFromParsed | Trellis creates it without asking. |
| 7 | Quick add | "#Project /Section" puts the task in that section | knowledge-based | Present | Present | Present | Present | Partial | T7 pass (t-todoist.js); T7b pass (t-todoist.js); R7 pass (t-round2.js); parse.js todoist /Section (title \|\| name) | Sections that only have a title (example data, Todoist CSV imports) now work with no page error (T7b, R7). |
| 8 | Quick add | @label adds labels | knowledge-based | Present | Present | Present | Present | Present | T8 pass (t-todoist.js); parse.js todoist addTag |  |
| 9 | Quick add | p1–p4 set priority (p1 = most urgent, red) | knowledge-based | Present | Present | Present | Present | Present | T9 pass (t-todoist.js); parse.js TODOIST_P; .check.p1 |  |
| 10 | Quick add | +name assigns the task to a collaborator | knowledge-based | Partial | Partial | Partial | Partial | Partial | R10 INFO (t-round2.js); parse.js takeGreedy("+", people) | Sets a free-text assignee; there are no collaborators or sharing. |
| 11 | Quick add | "!" token adds a reminder (!3pm, !30 min before) | knowledge-based | Present | Present | Present | Present | Partial | R11 pass (t-round2.js); parse.js todoist "!" reminder token | !3pm sets an absolute reminder; !30 min before / !1h before are turned into absolute reminders before the task time. The 10:10 reminder fired in the test. |
| 12 | Quick add | {date} sets a deadline separate from the date | knowledge-based | Present | Present | Present | Present | Present | T12 pass (t-todoist.js); parse.js deadlineVal → due, plain date → planned |  |
| 13 | Quick add | "for 45 min" / "for 1h 30m" sets a duration | knowledge-based | Present | Present | Present | Present | Present | T13 pass (t-todoist.js); parse.js todoist duration → estimate |  |
| 14 | Quick add | Description line in the composer | knowledge-based | Present | Present | Present | Present | Partial | R14 pass (t-round2.js); ui-sp-vik.js add-bar note field (note button / Alt+2) | The description is a note field in the add-bar under the composer (its button shows while the composer is focused), not a second line inside the box. |
| 15 | Quick add | Pasting several lines offers to add each line as a task | knowledge-based | Present | Present | Present | Present | Present | T15 pass (t-todoist.js); ui-base.js quickAdd + QuickAdd.parseBatch |  |
| 16 | Quick add | Click a highlighted token to keep it as plain text | knowledge-based | Present | Present | Present | Partial | Partial | S16 pass (t-round3.js); ui-extra.js .ux-lit (click a mark) | Clicking the highlighted "tomorrow" keeps it in the title and sets no date; the other tokens still apply. |
| 17 | Quick add | Setting to turn off smart date recognition | knowledge-based | Present | Present | Present | Present | Present | T17 pass (t-todoist.js); settings.detectDates (ui-flows.js:952) |  |
| 18 | Quick add | Typing # or @ suggests matching projects / labels | knowledge-based | Present | Present | Present | Present | Present | T18 pass (t-todoist.js); ui-interact.js token suggestions (todoist: # project, @ tag, + person) |  |
| 19 | Dates | Date picker with Today / Tomorrow / Next week / No date shortcuts and a calendar | knowledge-based | Present | Present | Present | Present | Present | T19 pass (t-todoist.js); ui-detail.js QDATES d-qdate + date input | No "This weekend" chip. |
| 20 | Dates | Time zone per task (floating or fixed) | knowledge-based | Present ¹ | Partial | Partial | Partial | Partial | V20 pass (t-round4.js); V20p pass (t-round4.js); X20 pass (t-round5.js); wave5-big.js task.tz + wave6-data.js (timed planned dates) | Round-4 gap fixed: Todoist quick add "Call New York office tomorrow at 9am" (planned) now has the Time zone section; New York gives "9:00 AM in New York = 2:00 PM", the row chip, the calendar at 14:00; kept after reload; floating puts it back at 9:00 (X20). Deadlines/start as before (V20). |
| 21 | Dates | Separate "date" (plan) and "deadline" (must finish by), both shown | knowledge-based | Present | Present | Present | Present | Present | T21 pass (t-todoist.js); task.planned + due; ui-base.js BODY.today plannedTodayList |  |
| 22 | Dates | Timed tasks have a duration shown as a block in calendar layouts | knowledge-based | Present | Present | Present | Present | Present | T22 pass (t-todoist.js); ui-calendar.js calItems (estimate as duration) |  |
| 23 | Dates | One-click "Reschedule" of all overdue tasks in Today | knowledge-based | Present | Present | Present | Present | Partial | R23 pass (t-round2.js); R23b pass (t-round2.js); S23 pass (t-round3.js); ui-todo-tt.js tt-resched | Now also covers Todoist dates: a task whose *date* passed (planned) appears in Overdue and the Reschedule button moves it (S23; plannedOverdue defaults on in Todoist mode). |
| 24 | Dates | Smart reschedule suggestions (suggested days by load) | knowledge-based | Present | Present | Partial | Partial | Partial | S24 pass (t-round3.js); V24 pass (t-round4.js); wave5-ui.js Suggested days (task details) | "Suggested days" lists open tasks per day for 7 days and marks the least busy; a click sets the Todoist date (planned). Todoist itself has since dropped Smart Schedule, so this row is about the older feature. |
| 25 | Recurring | Recurring phrases in Quick Add (every day / week / monday / month) | knowledge-based | Present | Present | Present | Present | Present | T25 pass (t-todoist.js); parse.js REP_SRC/ruleFromPhrase |  |
| 26 | Recurring | Complex patterns: every 2nd tue, last day, weekday, every 3 months | knowledge-based | Present | Present | Present | Present | Present | T26 pass (t-todoist.js); parse.js nthWeekday / byMonthDay -1 |  |
| 27 | Recurring | "every!" schedules the next date from completion | knowledge-based | Present | Present | Present | Present | Present | T27 pass (t-todoist.js); parse.js every! → strategy fluid |  |
| 28 | Recurring | "starting …", "until …", "for N times" bound the series | knowledge-based | Present | Present | Present | Present | Present | T28 pass (t-todoist.js); parse.js repeatModifiers |  |
| 29 | Recurring | Completing a recurring task moves it to the next date | knowledge-based | Present | Present | Present | Present | Present | T29 pass (t-todoist.js); core.js completeTask + recur.js | Trellis closes the instance and creates a new one; comments stay on the old instance. |
| 30 | Recurring | Skip one occurrence / complete forever | knowledge-based | Present | Present | Present | Present | Present | T30 pass (t-todoist.js); ui-detail.js d-skip, d-cancel-series |  |
| 31 | Reminders | Reminder at a set date and time, shown when due | knowledge-based | Present | Present | Present | Present | Present | T31 pass (t-todoist.js); ui-detail.js rem-custom; reminders.js |  |
| 32 | Reminders | Relative reminder ("15 min before") that fires | knowledge-based | Present | Present | Present | Present | Present | T32 pass (t-todoist.js); reminders.js rel anchor due |  |
| 33 | Reminders | Automatic default reminder for timed tasks | knowledge-based | Present | Present | Present | Present | Present | T33 pass (t-todoist.js); settings.remindAtDue; activeReminderTimes |  |
| 34 | Reminders | Location reminders (arrive / leave) | knowledge-based | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | task.location is text only | Needs geofencing; not possible in a web page and no native code exists. |
| 35 | Reminders | Push / desktop notifications on every device, app closed | knowledge-based | Partial | Partial | Partial | Partial | Partial | Notification API while open; platform.js native scheduling | Web: only while the page is open. Native scheduling not testable here. |
| 36 | Reminders | Email reminders / daily digest by email | knowledge-based | Present | Present | Present | Partial | Partial | S36 pass (s-email.js (real server)); V36 pass (s-email4.js (real server)); server src/integrations.js + smtp.js (Settings → E-mail on the sync server) | Real server + my SMTP sink, Todoist style synced to the server: REST input "Book dentist next friday #Home @health" is parsed with Todoist syntax (planned date); a timed planned date mails "Reminder: Call the bank"; the digest lists a past planned date under Overdue and today's planned dates under Due today (V36). Round-3 gap (digest read due only) fixed. |
| 37 | Views | Inbox as the default capture list | knowledge-based | Present | Present | Present | Present | Present | T37 pass (t-todoist.js); ui-base.js BODY.inbox |  |
| 38 | Views | Today: overdue first, then today | knowledge-based | Present | Present | Present | Present | Present | T38 pass (t-todoist.js); ui-base.js BODY.today |  |
| 39 | Views | Upcoming: tasks day by day | knowledge-based | Present | Present | Present | Present | Present | T39 pass (t-todoist.js); ui-base.js BODY.upcoming | Range chips (7/14/30, custom) instead of an endless list with a week strip. |
| 40 | Views | Calendar layout (month / week) for scheduled tasks | knowledge-based | Present | Present | Present | Present | Present | T40 pass (t-todoist.js); ui-calendar.js | Separate Calendar route rather than a layout of Upcoming. |
| 41 | Views | Drag tasks between days in Upcoming | knowledge-based | Present | Present | Present | Partial | Partial | R41 pass (t-round2.js); S41 pass (t-round3.js); ui-todo-tt.js Upcoming day groups incl. empty days | Empty days are now listed; dropping a task on an empty day moves it there and keeps the time (S41). |
| 42 | Views | Group by and sort by in a view | knowledge-based | Present | Present | Present | Present | Present | T42 pass (t-todoist.js); ui-base.js listToolbarHTML |  |
| 43 | Views | Per-view filter by priority / label / assignee / date | knowledge-based | Present | Present | Present | Partial | Partial | S43 pass (t-round3.js); views-extra.js filter popover (vx-today / vx-upcoming / vx-project) | Operated by clicks in Today, Upcoming and a project: priority and label filters, each view keeps its own state. |
| 44 | Views | Show / hide completed tasks in a project | knowledge-based | Present | Present | Present | Present | Present | T44 pass (t-todoist.js); ui-project.js doneToggle |  |
| 45 | Views | Search tasks by name and description | knowledge-based | Present | Present | Present | Present | Present | T45 pass (t-todoist.js); ui-base.js BODY.search |  |
| 46 | Views | Command menu (Ctrl/Cmd+K) | knowledge-based | Present | Present | Present | Present | Present | T46 pass (t-todoist.js); ui-plane.js openPalette |  |
| 47 | Projects | Create projects | knowledge-based | Present | Present | Present | Present | Present | T47 pass (t-todoist.js); core.js createProject; new-project modal |  |
| 48 | Projects | Sub-projects nested in the sidebar | knowledge-based | Present | Present | Present | Present | Present | T48 pass (t-todoist.js); ui-base.js projectNav depth |  |
| 49 | Projects | Colour per project | knowledge-based | Present | Present | Present | Present | Present | T49 pass (t-todoist.js); project.color → sidebar dot |  |
| 50 | Projects | Favourites for projects, labels and filters | knowledge-based | Present | Present | Present | Partial | Partial | S50 pass (t-round3.js); org-extra.js ox-tag-fav; sidebar Tags group | Labels can be starred on the Labels page; favourites lead the sidebar labels (Trellis keeps them in the Tags group, not in a shared Favorites block). |
| 51 | Projects | Archive and unarchive a project | knowledge-based | Present | Present | Present | Present | Present | T51 pass (t-todoist.js); ui-project.js pj-archive |  |
| 52 | Projects | Project description | knowledge-based | Present | Present | Present | Present | Present | T52 pass (t-todoist.js); project.notes |  |
| 53 | Projects | Comments on a project | knowledge-based | Present | Present | Present | Missing | Missing | S53 pass (t-round3.js); org-extra.js project comments | Add, persists across reload, delete. |
| 54 | Projects | Switch a project between list, board and calendar layouts | knowledge-based | Present | Present | Present | Partial | Partial | S54 pass (t-round3.js); views-extra.js project Calendar view | Calendar view tab with a No date tray; dragging an undated task onto a day plans it. |
| 55 | Projects | Duplicate a project with its tasks | knowledge-based | Present | Present | Present | Present | Present | T55 pass (t-todoist.js); core.js duplicateProject |  |
| 56 | Collaboration | Share projects, invite people, roles | knowledge-based | Missing | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); no sharing in app or server | Single-user by design, but sharing is possible on the web, so not N/A. |
| 57 | Sections | Sections inside a project | knowledge-based | Present | Present | Present | Present | Present | T57 pass (t-todoist.js); ui-project.js listViewHTML |  |
| 58 | Sections | Add a task directly in a section | knowledge-based | Present | Present | Present | Present | Present | T58 pass (t-todoist.js); ui-project.js pj-sec-add |  |
| 59 | Sections | Collapse a section | knowledge-based | Present | Present | Present | Present | Present | T59 pass (t-todoist.js); ui-project.js pj-twist |  |
| 60 | Sections | Reorder sections | knowledge-based | Present | Present | Present | Present | Present | T60 pass (t-todoist.js); ui-project.js pj-sec-move + section drag grip |  |
| 61 | Sections | Archive a finished section | knowledge-based | Present | Present | Present | Missing | Missing | S61 pass (t-round3.js); fixes-ui.js pj-sec-archive; org-extra.js Archived sections | Archiving completes the section's open tasks and hides it; unarchive restores it. |
| 62 | Sections | In board layout, sections are the columns | knowledge-based | Different by design | Different by design | Different by design | Different by design | Different by design | ui-project.js kanban buckets | Board columns are separate buckets, not the list sections. |
| 63 | Sub-tasks | Sub-tasks shown indented under the parent | knowledge-based | Present | Present | Present | Present | Present | T63 pass (t-todoist.js); ui-outline.js nestedRowsHTML |  |
| 64 | Sub-tasks | Indent / outdent to make a sub-task | knowledge-based | Present | Present | Present | Present | Present | T64 pass (t-todoist.js); T64k pass (t-todoist.js); ui-outline.js indentTask/outdentTask, Tab/Shift+Tab | No drag-to-indent. |
| 65 | Sub-tasks | Parent shows a done/total sub-task count | knowledge-based | Present | Present | Present | Present | Present | T65 pass (t-todoist.js); ui-outline.js subCountHTML |  |
| 66 | Sub-tasks | Collapse a parent's sub-tasks | knowledge-based | Present | Present | Present | Present | Present | T66 pass (t-todoist.js); ui-outline.js sub-twist |  |
| 67 | Priorities | Four priorities with distinct colours | knowledge-based | Present | Present | Present | Present | Present | T67 pass (t-todoist.js); core prioClass .check.p1–p4 |  |
| 68 | Labels | Labels on tasks | knowledge-based | Present | Present | Present | Present | Present | T68 pass (t-todoist.js); ui-detail.js d-newtag |  |
| 69 | Labels | Colour per label | knowledge-based | Present | Present | Present | Present | Present | T69 pass (t-todoist.js); settings.tagColors → .m-label |  |
| 70 | Labels | Open a label to see its tasks | knowledge-based | Present | Present | Present | Present | Partial | T70 pass (t-todoist.js); ui-flows.js tag click → tag: search |  |
| 71 | Labels | Rename and delete labels | knowledge-based | Present | Present | Present | Present | Present | T71 pass (t-todoist.js); ui-flows.js tag-rename / tag-del | Renaming onto an existing label merges them. |
| 72 | Filters | Saved custom filters with a query | knowledge-based | Present | Present | Present | Present | Present | T72 pass (t-todoist.js); save-search → filter page |  |
| 73 | Filters | Query words today / overdue / tomorrow / no date | knowledge-based | Present | Present | Present | Partial | Partial | T73 pass (t-todoist.js); R73b pass (t-round2.js); S73 pass (t-round3.js); fixes-data.js plannedOverdue (unset = on in Todoist mode) | "overdue" now includes a passed Todoist date, in search and in a saved filter. |
| 74 | Filters | Query "7 days" / next N days | knowledge-based | Present | Present | Present | Present | Present | T74 pass (t-todoist.js); parse.js compileTrellis /(\d+) days/ | Same planned-date caveat as row 73. |
| 75 | Filters | Query "due before: date" / "due after: date" | knowledge-based | Present | Present | Present | Present | Partial | R75 pass (t-round2.js); parse.js todoistAtom due before:/after:, date before: |  |
| 76 | Filters | Query atoms p1, #project, @label | knowledge-based | Present | Present | Present | Present | Partial | T76 pass (t-todoist.js); parse.js @label = tag in Todoist mode |  |
| 77 | Filters | ##project includes sub-projects | knowledge-based | Present | Present | Present | Present | Partial | R77 pass (t-round2.js); parse.js todoistAtom ## |  |
| 78 | Filters | Query /section | knowledge-based | Present | Present | Present | Present | Missing | T78 pass (t-todoist.js); R78 pass (t-round2.js); parse.js todoistAtom /section, /*, !/* |  |
| 79 | Filters | Boolean & \| ! and parentheses | knowledge-based | Present | Present | Present | Present | Present | T79 pass (t-todoist.js); compileTrellis tokenizer |  |
| 80 | Filters | Comma shows several lists in one filter ("today, overdue") | knowledge-based | Present | Present | Present | Present | Missing | T80 pass (t-todoist.js); R80 pass (t-round2.js); parse.js splitLists; ui-todo-tt.js partsHTML | One group per comma-separated part. |
| 81 | Filters | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | knowledge-based | Present | Present | Present | Present | Partial | R81 pass (t-round2.js); parse.js todoistAtom | "assigned to: me" returns every task (single-user: there is no assignment model). |
| 82 | Filters | Filter colours and favourites | knowledge-based | Present | Present | Partial | Partial | Partial | S82 pass (t-round3.js); V82 pass (t-round4.js); wave5-data.js Filters page (#filters) colour + favourite | Colour and favourite set on the Filters page; after reload the colour shows on the sidebar icon and the filter header. |
| 83 | Comments | Comment thread on a task | knowledge-based | Present | Present | Present | Present | Present | T83 pass (t-todoist.js); ui-detail.js d-cmt |  |
| 84 | Comments | File attachments on comments/tasks | knowledge-based | Present | Present | Present | Present | Partial | Q30 pass (t-round2.js); mindwtr-gaps.js localAttach (files up to 5 MB kept in the task) | Works in local mode now (wave 1), survives a reload. Files attach to the task, not to an individual comment; 5 MB per file without an asset store. |
| 85 | Comments | Voice notes, emoji reactions, @mentions | knowledge-based | Present | Present | Partial | Missing | Missing | V85 pass (t-round4.js); wave5-big.js comment reactions / @mentions / voice notes | "@Sa" suggests "Sam Lee"; the posted comment stores and highlights the mention (kept after reload); 👍 reaction with count, click again removes it; a voice note recorded with the fake microphone becomes its own comment with an audio player, and deleting that comment removes the recording. |
| 86 | History | Browse completed tasks | knowledge-based | Present | Present | Present | Present | Present | T86 pass (t-todoist.js); ui-views.js BODY.history |  |
| 87 | History | Activity log across projects | knowledge-based | Present | Present | Present | Partial | Partial | S87 pass (t-round3.js); org-extra.js activity route | Added / completed / changed events across projects, filter by project, task names open the task. |
| 88 | History | Undo from the toast after complete/delete | knowledge-based | Present | Present | Present | Present | Present | T88 pass (t-todoist.js); main.js S.lastUndo, toast undo |  |
| 89 | Productivity | Karma points and levels | knowledge-based | Present ¹ | Partial | Partial | Partial | Partial | R89 pass (t-round2.js); V89 pass (t-round4.js); V89p pass (t-round4.js); X89 pass (t-round5.js); wave5-data.js karmaPenalty + wave6-data.js (passed planned dates) | Round-4 gap fixed: three Todoist dates passed 11 days ago cost 6 points (60 → 54); a date passed 2 days ago costs nothing yet; rescheduling does not give the karma back, as in Todoist (X89, V89p). |
| 90 | Productivity | Daily goal with streak | knowledge-based | Present | Present | Present | Present | Present | T90 pass (t-todoist.js); ui-views.js BODY.progress |  |
| 91 | Productivity | Weekly goal | knowledge-based | Present | Present | Present | Present | Present | T91 pass (t-todoist.js); bench.js progressExtrasHTML |  |
| 92 | Productivity | Days off / vacation protect the streak | knowledge-based | Present | Present | Present | Present | Present | T92 pass (t-todoist.js); bench.js isDayOff/goalStreak |  |
| 93 | Productivity | Completed-per-day chart | knowledge-based | Present | Present | Present | Present | Present | T93 pass (t-todoist.js); ui-views.js last-7-days bars |  |
| 94 | Templates | Save a project as a template and start new projects from it | knowledge-based | Present | Present | Present | Present | Present | T94 pass (t-todoist.js); templates.js |  |
| 95 | Templates | Export / import a project as a CSV template | knowledge-based | Present | Present | Present | Partial | Partial | R95 pass (t-round2.js); S95 pass (t-round3.js); V95 pass (t-round4.js); io-extra.js io-export-todoist / io-export-template | Round-3 bug fixed: "every monday starting 2026-11-23" and "every day at 07:30 starting 2026-11-17" now come back with date, time and repeat (S95r, V95). |
| 96 | Integrations | Two-way Google Calendar sync | knowledge-based | Present | Present | Partial | Partial | Partial | S96 pass (t-round3.js); S96p pass (t-round3.js); V96 pass (t-round4.js); integrations-extra.js GX.cal (planned dates) + gcalAdapter (claude.ai connector) | Round-3 gap fixed: Todoist-style "Dentist wednesday at 3pm for 45 min" becomes a 15:00–15:45 event, "Buy stamps thursday" an all-day event; moving the event updates the planned date and duration; moving the task in Trellis moves the all-day event (V96). Builders' connector fake (reviewed). Google sync runs through the claude.ai connector only. Unverified against the real service. |
| 97 | Integrations | Outlook calendar sync | knowledge-based | Present | Present | Partial | Partial | Partial | S97 pass (t-round3.js); V97 pass (t-round4.js); integrations-extra.js GX.cal.graphAdapter (web page, self-hosted web app, apps/PWA) | Now also on the plain web page (file://, browser CORS) with my Graph fake: a Todoist-dated (planned) 9:00 task becomes a 9:00–9:30 event in Europe/London and an Outlook move updates the planned time (V97); PWA run as before (S97). Not inside claude.ai (CSP). Unverified against the real service. |
| 98 | Integrations | Calendar feed (ICS) of your tasks (uncertain) | knowledge-based | Present | Present | Present | Present | Present | N-ics pass (run.js node harness); server/src/ics.js; server/test/rest.test.js "calendar feed" | Needs the self-hosted server. |
| 99 | Integrations | Forward an email to create a task | knowledge-based | Present | Present | Present | Present | Present | N-email pass (run.js node harness); server/src/email-in.js; server/test/email-in.test.js | Needs the self-hosted server and an inbound-mail service. |
| 100 | Integrations | Gmail / Outlook add-ins | knowledge-based | Missing | Missing | Missing | Missing | Missing | G-addin INFO (run.js code probe); - |  |
| 101 | Integrations | Slack, Zapier, IFTTT and similar apps | knowledge-based | Partial | Partial | Partial | Partial | Partial | G-zapier INFO (run.js code probe); server REST + MCP | No ready-made apps. |
| 102 | Integrations | Browser extension to add the current page | knowledge-based | Different by design | Different by design | Different by design | Different by design | Missing | R102 pass (t-round2.js); ui-sp-vik.js bookmarklet (?title=&url=) in Settings → Integrations | No extension, but a bookmarklet opens Trellis with an add dialog prefilled with the page title and URL; the task keeps the link (R102). Same goal, different mechanism. |
| 103 | Integrations | Voice assistants (Siri / Google / Alexa) | knowledge-based | Partial | Partial | Partial | Partial | Partial | Apple Shortcuts → trellis://add | Siri via a Shortcut only. |
| 104 | Integrations | Public REST API | knowledge-based | Present | Present | Present | Present | Present | N-rest pass (run.js node harness); server/src/app.js /v1; server/test/rest.test.js | Self-hosted server only. |
| 105 | Integrations | AI assistant (task breakdown, voice-to-tasks) (uncertain) | knowledge-based | Partial | Partial | Partial | Partial | Partial | ui-flows.js CAP.sample AI clarify; ai-steps | Only inside claude.ai. |
| 106 | Keyboard | Shortcut cheat sheet (?) | knowledge-based | Present | Present | Present | Present | Present | T106 pass (t-todoist.js); main.js helpModal |  |
| 107 | Keyboard | Go-to sequences (g t, g u, g i) | knowledge-based | Present | Present | Present | Present | Present | T107 pass (t-todoist.js); keys.js Todoist preset |  |
| 108 | Keyboard | Keys act on the selected task (priority, complete) | knowledge-based | Present | Present | Present | Present | Present | T108 pass (t-todoist.js); keys.js Todoist preset 1–4, e |  |
| 109 | Keyboard | System-wide Quick Add hotkey | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop Tauri Ctrl+Shift+Space |  |
| 110 | Platform | Apps for desktop, mobile, watch | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ (Tauri), mobile/ (Capacitor) | Native builds not runnable here; no watch app. |
| 111 | Platform | Home-screen widgets | knowledge-based | Missing | Missing | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 112 | Platform | Works offline | knowledge-based | Present | Present | Present | Present | Present | T112 pass (t-todoist.js); storage.js local-first | Checked with every network request blocked. |
| 113 | Platform | Sync across devices | knowledge-based | Present | Present | Present | Present | Present | N-sync pass (run.js node harness); N-authsync pass (run.js node harness); sync.js; server/test/auth-sync.test.js | Needs a user-provided sync target. |
| 114 | Platform | Automatic backups | knowledge-based | Present | Present | Present | Partial | Partial | S114 pass (t-round3.js); io-extra.js automatic backups (IndexedDB, daily, rotating) | One on open, another after a day with changes; restoring brings a purged task back. |
| 115 | Platform | Import from CSV / other apps | knowledge-based | Present | Present | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV; importers.js |  |
| 116 | Customisation | Colour themes | knowledge-based | Present | Present | Present | Present | Present | T116 pass (t-todoist.js); bench.js accent colours |  |
| 117 | Customisation | Follow system dark mode | knowledge-based | Present | Present | Present | Present | Present | T117 pass (t-todoist.js); ui-layout.js system theme | Checked at 400px. |
| 118 | Customisation | Hide / show sidebar views | knowledge-based | Present | Present | Present | Present | Present | T118 pass (t-todoist.js); ui-flows.js nav-hide |  |
| 119 | Customisation | Choose the start view | knowledge-based | Present | Present | Present | Present | Missing | T119 pass (t-todoist.js); main.js start page applied after settings load |  |
| 120 | Tasks | Markdown in the task description | knowledge-based | Present | Present | Present | Present | Present | T120 pass (t-todoist.js); parity.js notesMarkdownHTML |  |
| 121 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | Present | Present | T121 pass (t-todoist.js); ui-detail.js d-dup |  |
| 122 | Tasks | Move a task to another project | knowledge-based | Present | Present | Present | Present | Present | T122 pass (t-todoist.js); ui-detail.js #d-proj |  |
| 123 | Tasks | Copy a link that opens the task | knowledge-based | Present | Present | Present | Present | Present | T123 pass (t-todoist.js); ui-detail.js d-copy-link; hash route |  |
| 124 | Tasks | Multi-select and bulk edit | knowledge-based | Present | Present | Present | Present | Present | T124 pass (t-todoist.js); ui-interact.js Ctrl-click; main.js bulk-* |  |
| 125 | Tasks | Drag to reorder tasks by hand | knowledge-based | Present | Present | Present | Partial | Partial | R125k pass (t-round2.js); S125 pass (t-round3.js); views-extra.js drag reorder in every list | Drag reorders the Inbox and Today; the order survives a reload. |
| 126 | Tasks | Delete tasks (with undo) | knowledge-based | Present | Present | Present | Present | Present | T126 pass (t-todoist.js); ui-views.js Trash | Trellis keeps a 90-day trash. |
| 127 | Tasks | Print a project (uncertain) | knowledge-based | Present | Present | Present | Present | Missing | R127 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 128 | Views | Board layout for Today, Upcoming and filters too (uncertain) | knowledge-based | Present | Present | Present | Partial | Partial | S128 pass (t-round3.js); views-extra.js vx-layout board for Today / Upcoming | Board toggle in Today and Upcoming; dragging a card to another day column moves the task. |
| 129 | Views | Calendar events shown in Today and Upcoming | knowledge-based | Present | Present | Present | Present | Present | T129 pass (t-todoist.js); bench.js calEventsTodayHTML / calEventsDayHTML | Event sources: Google Calendar connector or native ICS feeds. |
| 130 | Sub-tasks | Completing a parent completes its sub-tasks | knowledge-based | Present | Present | Present | Present | Partial | R130 pass (t-round2.js); ui-todo-tt.js completeSubtasks setting | Opt-in setting (Settings → Smart lists and completion); off, a toast offers "Complete them". |
| 131 | Tasks | Reopen a completed task | knowledge-based | Present | Present | Present | Present | Present | T131 pass (t-todoist.js); ui-views.js history toggle → reopenTask |  |
| 132 | Sections | Sections in the Inbox (uncertain) | knowledge-based | Present | Present | Present | Missing | Missing | S132 pass (t-round3.js); V132 pass (t-round4.js); org-extra.js Inbox sections (settings.inboxSections) | Round-3 bug fixed: "#Inbox /Errands p3 @post" from Today files the task in the Inbox section and strips the tokens; multi-word section names work; "#Inbox" alone creates no project (V132). |
| 133 | Dates | Type natural language in the task's date field | knowledge-based | Present | Present | Present | Present | Missing | R133 pass (t-round2.js); ui-todo-tt.js tt-nldate (drawer "Type a date") | Separate "Type a date" box next to the pickers; sets planned (Todoist mode default), due or start. |
| 134 | Views | Task counts next to projects and views in the sidebar | knowledge-based | Present | Present | Present | Present | Present | T134 pass (t-todoist.js); ui-base.js navBtn / projectNav counts |  |
| 135 | Projects | Reorder projects in the sidebar by drag | knowledge-based | Present | Present | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); ui-base.js sidebar order; sidebar project drag | Sidebar follows the manual order and projects can be dragged within the sidebar. |
| 136 | Tasks | Add a task directly above or below another from its menu | knowledge-based | Present | Present | Partial | Missing | (new row) | R136 pass (t-round2.js); S136 pass (t-round3.js); V136 pass (t-round4.js); fixes-ui.js fx-add-above / fx-add-below | Round-3 bug fixed: above/below in the Inbox lands next to the chosen task and the order survives a reload (V136). |
| 137 | Quick add | Editing a task name re-reads tokens (date, #project, @label, p1) | knowledge-based | Present | Present | Present | Partial | (new row) | R137 pass (t-round2.js); S137 pass (t-round3.js); ui-sp-vik.js reparseTitle | Editing the name re-reads the date (next monday), labels and priority. |
| 138 | Projects | Delete a project | knowledge-based | Present | Present | Present | Present | (new row) | M19 pass (t-mstodo.js); ui-project.js pj-del (to Trash) |  |
| 139 | Customisation | Start-of-week setting used by dates and calendars | knowledge-based | Present | Present | Present | Present | (new row) | M53 pass (t-mstodo.js); R139 pass (t-round2.js); settings.weekStart |  |
| 140 | Recurring | Recurring with a time of day ("every weekday at 9am") | knowledge-based | Present | Present | Present | Present | (new row) | R140 pass (t-round2.js); parse.js |  |
| 141 | Keyboard | Shortcut on the selected task opens its date ("t" = schedule) | knowledge-based | Present | Present | Present | Present | (new row) | R141 pass (t-round2.js); keys.js Todoist preset t → #d-planned |  |
| 142 | Tasks | Uncompletable tasks: a "* " prefix makes a task a header/note without a checkbox | knowledge-based | Present | Present | Missing | (new row) | (new row) | S142 pass (t-round3.js); V142 pass (t-round4.js); wave5-ui.js uncompletable (Todoist style "* ") | "* Groceries:" → task without a checkbox; the complete key "e" leaves it open; the details switch makes it a normal task again. |
| 143 | Reminders | Snooze a reminder from the notification | knowledge-based | Present | Present | Present | (new row) | (new row) | S143 pass (t-round3.js); reminders.js alert snooze | "10 min" in the alert adds a snoozed reminder. |
| 144 | Views | Add a task on a day picked in the calendar layout | knowledge-based | Present | Present | Present | (new row) | (new row) | S144 pass (t-round3.js); V144 pass (t-round4.js); ui-calendar.js calDay → composer default | Round-3 bug fixed: in Todoist style the task gets the picked day as its Todoist date (planned), not a deadline. |
| 145 | Tasks | Markdown formatting in task names (bold, italic, links) shown formatted in lists | knowledge-based | Present ¹ | Missing | (new row) | (new row) | (new row) | V145 pass (t-round4.js); X145 pass (t-round5.js); wave6-ui.js rowHTML wrapper (mdInline), Settings → "Formatting in task names" | **bold**, *italic*, `code`, ~~strike~~ and [links](https://…) render in list rows (Inbox, Today, Upcoming, projects); a link opens a new tab without opening the task; javascript: links and raw HTML stay inert; the editor keeps the raw text; the setting switches it off (X145). Minor: calendar chips still show the raw markup (X145c) — fixed in wave 7: calendar chips/blocks/schedule, Gantt and Timeline bars render it; notifications, tooltips and the window title are plain text (W7U-03, test/wave7-ui.smoke.js). |
| 146 | Quick add | Quick Add understands dates and times in the app language (Todoist parses its supported languages) | knowledge-based | Present (fixed) | (new row) | (new row) | (new row) | (new row) | X146 FAIL (t-round5.js); IX-U11 pass, IX-U10 pass (app/test/i18n-extra.test.js); parse.js LOC_WORDS + TIME_WORDS (I18n.lang) | **Fixed in wave 7:** quick add reads a time of day in the words of all 29 UI languages as well as English: "um 15 Uhr", "à 15h", "a las 3 de la tarde", "alle 15", "om 15 uur", "o 15:00", "明日午後3時", "下午3点", "오후 3시", "saat 15:00", "ساعت ۱۵", "दोपहर 3 बजे", "lúc 15:00", "kl 15", "délután 3-kor", "jam 15:00", "บ่าย 3 โมง", "στις 3 μ.μ.", "la ora 15", "בשעה 15:00", "в 15 ч", "klo 15". The time words are removed from the title and #project/p1 still apply (IX-U11 checks one sentence per language in the Todoist and Mindwtr styles). Round-5 note kept below: With the UI in German/French/Spanish the date words work ("morgen", "demain", "mañana" → tomorrow) and #project/p1 still apply, but local time phrases do not: "um 15 Uhr" and "à 15h" stay in the title with no time, and "a las 15:00" sets 15:00 but leaves "a las" in the title (X146). |
| 147 | Templates | Template gallery: ready-made project templates to start from | knowledge-based | Present (fixed) | (new row) | (new row) | (new row) | (new row) | X147 INFO (t-round5.js); W7U-08 (test/wave7-ui.smoke.js); wave7-ui.js galleryTemplates | Fixed in wave 7: Templates page and New project → Template gallery list five bundled project templates (Weekly review, Trip planning, Moving house, Product launch, Reading list) with sections, checklists and relative due dates from a start day; created through the templates engine (applyTemplate); Save a copy puts one in your own templates to edit (W7U-08). Round 5 found none (X147). |

¹ Builders claim this row is fixed or improved in round 5 (see "Builder claims").

## Changed vs round 4

Round 4 (commit d4d5aea): 145 rows, 129 Present, 90.8% (93.3% incl. partial). Round 5 (commit c5b1d82): 147 rows, 132 Present, 91.7% (93.8% incl. partial).

**Status changes (3):**

| # | Feature | Round 4 | Round 5 | Reason / evidence |
|---|---|---|---|---|
| 20 | Time zone per task (floating or fixed) | Partial | Present | Round-4 gap fixed: Todoist quick add "Call New York office tomorrow at 9am" (planned) now has the Time zone section; New York gives "9:00 AM in New York = 2:00 PM", the row chip, the calendar at 14:00; kept after reload; floating puts it back at 9:00 (X20). Deadlines/start as before (V20). (V20, V20p, X20) |
| 89 | Karma points and levels | Partial | Present | Round-4 gap fixed: three Todoist dates passed 11 days ago cost 6 points (60 → 54); a date passed 2 days ago costs nothing yet; rescheduling does not give the karma back, as in Todoist (X89, V89p). (R89, V89, V89p, X89) |
| 145 | Markdown formatting in task names (bold, italic, links) shown formatted in lists | Missing | Present | **bold**, *italic*, `code`, ~~strike~~ and [links](https://…) render in list rows (Inbox, Today, Upcoming, projects); a link opens a new tab without opening the task; javascript: links and raw HTML stay inert; the editor keeps the raw text; the setting switches it off (X145). Minor: calendar chips still show the raw markup (X145c). (V145, X145) |

**Rows added (2):** #146 Quick Add understands dates and times in the app language (Todoist parses its supported languages) (Partial); #147 Template gallery: ready-made project templates to start from (Missing).

**Rows removed:** none.

**Regressions vs round 4:** none. Every round-1 to round-4 check that passed in round 4 still passes on c5b1d82 (`run5-todoist/mstodo/round2/round3/r4t/r4m.log`, results-round4.json compared with results.json). Four round-4 checks now pass: V20p, V89p, V145 and W76. Each claimed row also got its own behaviour test in t-round5.js.

## Builder claims

Builders claim 3 row statuses as fixed or improved in round 5. Confirmed at (or above) the claimed status: 3 (#20, #89, #145). Not confirmed: 0.

### Builder claims not confirmed

None at row level.

- **#20** confirmed. A Todoist-style quick-add date (planned) now gets the Time zone section, the row chip, the converted calendar time, persistence and a way back to floating (X20).
- **#89** confirmed. Passed planned dates cost karma after 4 days, and lost karma is not given back on reschedule, as in Todoist (X89).
- **#145** confirmed. Markdown renders in list rows, links are safe and open a new tab, and the setting turns it off (X145). Calendar chips still show the raw markup (minor, X145c).
- Wave-6 notes without a status change: **#2** bare weekday abbreviations (confirmed, X2); the next-action-prompt bug (confirmed fixed, Y-modal, see the To Do report).

## Bugs and regressions

**Round-4 bugs, re-checked on c5b1d82**

| Round-4 bug | Now | Evidence |
|---|---|---|
| Per-task time zone did not reach Todoist dates (planned) | Fixed | X20, V20p |
| Karma penalty ignored passed Todoist dates (planned) | Fixed | X89, V89p |
| Next-action prompt after completing the last task of an integration project ("Flagged email (Outlook)") | Fixed (a plain project still asks) | Y-modal |
| Bare "mon/wed/sat/sun" not read in the Todoist style | Fixed ("Sun cream…" stays text) | X2 |
| Upcoming board needs horizontal scrolling before dropping on later days | Unchanged (expected for a board) | — |
| Workspace credential leak (round-4 Mindwtr audit, fixed in 7d67c22) | Fixed: an isolated workspace starts without Personal's sync-server URL/token, Microsoft account token or task sources, and its own values don't overwrite Personal's | X-ws |

**New findings this round**

- **Planner create/delete fails with real Graph behaviour** (MS To Do #48, Y48f). Trellis creates Planner tasks with no `assignments`. Graph's `GET /me/planner/tasks`, which the source sync reads, returns only tasks assigned to the signed-in user. So with a fake that follows that rule, the task created from Trellis never comes back in the feed, and deleting it in Trellis never sends DELETE: it stays in Planner. Completing it takes the same path in `planSource`, so that would not reach Planner either. The builders' fake (`wave6-data.smoke.js`) returns every task, which hides the problem. Possible fixes: assign the new task to the signed-in user (`assignments: {<me>: {orderHint: " !"}}`), or also read `/planner/plans/{planId}/tasks` for the chosen plan.
- **Quick add in other languages stops at dates** (Todoist #146, X146). With the UI in German, French or Spanish, "morgen", "demain" and "mañana" parse, but "um 15 Uhr" and "à 15h" stay in the title with no time. "a las 15:00" sets 15:00 but leaves "a las" in the title.
- **Markdown task names show raw markup in calendar chips** (minor, X145c). Lists render `**rent**` in bold, but the calendar month chip shows `Pay **rent** [link](https://example.com)`. **Fixed in wave 7** (W7U-03).
- The SSRF-safe ICS fetch through the real sync server (`GET /v1/fetch-ics`) held up: an operator-allowed host returns the feed as text/calendar. It refused all of these: no token (401); 127.0.0.1, ::1, 0x7f000001, 2130706433, 127.1, ::ffff:127.0.0.1 and 169.254.169.254 (403); port 22; user:password URLs; file://; a redirect from an allowed host to 127.0.0.1 (403); and an HTML body (422) (X-ics).
- No data loss, crashes or page errors in any round-5 context (errors-r5-todoist; the round-1–4 suites re-ran on c5b1d82 with no regressions). Layout: the wave-6 screens have no horizontal overflow at 400 px in dark mode. I checked Markdown rows in Today, Quick Open (Ctrl+O), task details with step grips and a time zone on a Todoist date, the calendar with holidays, and Settings → Integrations with the Planner section (L400c). L400 and L400b still pass.
- Test notes: I audited a frozen `git archive c5b1d82` copy in `todoist-todo/src` (the builders' tree stayed untouched). The PWA was rebuilt from it into `todoist-todo/pwa`. The container clock reads 2026-11-17 UTC, so the server e-mail test uses real dates (V36).


## Prioritised remaining gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Quick add in the app language: local time phrases ("um 15 Uhr", "à 15h", "a las 15:00") (146) | S | Date words already work; the time words stay in the title. |
| 2 | Render Markdown names in calendar chips too (145, minor) | S | Lists show formatting; the calendar shows raw `**…**`. |
| 3 | Web push notifications with the app closed (35) | M | Needs a push service on the sync server; reminders fire only while the page is open. |
| 4 | Template gallery: a set of ready-made project templates (147) — fixed in wave 7 (W7U-08) | M | Five bundled project templates; Todoist's gallery is larger and community-made. |
| 5 | Voice assistants / AI assistant outside claude.ai (103, 105) | M | Siri works only through a Shortcut; the AI features work only inside claude.ai. |
| 6 | Slack / Zapier / IFTTT apps (101) | M | The REST API and webhooks exist, but there are no ready-made apps. |
| 7 | Live check of the calendar integrations against real Google/Microsoft accounts (96, 97) | S | All evidence comes from fakes. |
| 8 | Sharing, collaborators, assignees (56, 10) | L | Needs a multi-user model. |
| 9 | Gmail/Outlook add-ins (100) | L | Platform integrations. |
| 10 | Home-screen widgets (111) | L | Native work. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: they are out of scope for a single-user app but possible on the web.
- Location reminders are the only N/A row.
- Code probes (G-*) and INFO messages are never evidence for a Present row.
- Integration rows that need external accounts are Present only where my own realistic fake (or the reviewed builders' connector fake) exercised the full flow. All of them are "unverified against the real service".
- Checklist: I added #146 (quick add in the app language; Todoist parses dates in its supported languages) and #147 (template gallery). Team features (workspaces, roles) stay out of scope beyond #56.
- Karma (#89): I first expected rescheduling to give the points back. Todoist does not, and neither does Trellis, so the test checks for Todoist's behaviour.
