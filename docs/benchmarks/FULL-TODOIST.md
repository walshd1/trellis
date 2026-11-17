# Full benchmark (round 4): Trellis vs Todoist

- **Reference tool:** Todoist (closed source)
- **Source basis:** knowledge-based (public docs are not reachable from this container; the checklist comes from the auditor's knowledge of Todoist as of 2025–2026). Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-17
- **Trellis commit:** `d4d5aea` (branch feat/sync-and-native). A builder WIP commit (`db27540`: translations and non-English date words in parse.js, plus uncommitted locale edits) landed while I was testing; I re-ran the Todoist quick-add suite and all round-4 Todoist tests on it with identical results.
- **Round:** 4 (independent re-audit). Earlier reports: `scratchpad/fullbench/round3/FULL-TODOIST.md`, `round2/`, `round1/`. Builder claims ("Present (fixed)" / "Partial (improved)", "Wave 5" / "Round 4" notes) in `docs/benchmarks/FULL-TODOIST.md` were treated as unverified; every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND4.md. Playwright/Chromium on file:///home/user/trellis/app/index.html (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860 (400×860 and dark mode for layout rows). Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Microsoft Graph rows ran against my own Graph fake (bearer token, `$filter`, `@odata.nextLink` paging, PATCH/POST/DELETE on To Do, Planner If-Match ETags, Prefer time zone) both on the plain web page and in the PWA build (`node scripts/build-web.js pwa --out todoist-todo/pwa`, served on localhost). Google Calendar used the builders' connector fake (`app/test/fixtures/gcal-harness.js`, reviewed in round 3: it checks tool names, argument names/types/enums and local ISO times against the connector schemas) with my own scenario. E-mail ran the real server process with my own SMTP sink. All round-1, -2 and -3 checks were re-run on this commit (no regressions). Scripts in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (`node run.js` = everything; parts: node, todoist, mstodo, round2, round3, r4t, r4m), tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js`, `t-round3.js`, `t-round4.js` (V = Todoist, W = To Do), `s-email.js`, `s-email4.js`; results `results.json` (earlier: `results-round3.json`, `results-round2.json`); report `build4.js` + `rows-todoist-r4.js` (rows by `mkrows4.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 4** | 145 | 129 | 7 | 4 | 2 | 1 | 2 | 142 | 90.8% | 93.3% |
| Round 3 (same 144 rows, round-3 statuses) | 144 | 122 | 13 | 4 | 2 | 1 | 2 | 141 | 86.5% | 91.1% |
| Round 2 (same 141 rows, round-2 statuses) | 141 | 103 | 25 | 8 | 2 | 1 | 2 | 138 | 74.6% | 83.7% |
| Round 1 (same 135 rows, round-1 statuses) | 135 | 82 | 36 | 13 | 1 | 1 | 2 | 132 | 62.1% | 75.8% |
| Builder claim (round-3 statuses + their round-4 claims, 144 rows) | 144 | 130 | 6 | 3 | 2 | 1 | 2 | 141 | 92.2% | 94.3% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same. 138 rows carry a test id; 130 of those pass every check (the others are failing checks or INFO probes that document a Partial/Missing gap).

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick add | 19 | 18 | 1 | 0 | 0 | 0 | 0 | 94.7% | 97.4% |
| Dates | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 85.7% | 92.9% |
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
| Productivity | 5 | 4 | 1 | 0 | 0 | 0 | 0 | 80.0% | 90.0% |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 10 | 5 | 3 | 1 | 1 | 0 | 0 | 50.0% | 65.0% |
| Keyboard | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Platform | 6 | 4 | 0 | 1 | 0 | 0 | 1 | 80.0% | 80.0% |
| Customisation | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 12 | 11 | 0 | 1 | 0 | 0 | 0 | 91.7% | 91.7% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r4) | r3 | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Quick add | Quick Add: a one-line composer reachable from any view (q / + button) | knowledge-based | Present | Present | Present | Present | T1 pass (t-todoist.js); ui-base.js renderHead #qa; keys.js q |  |
| 2 | Quick add | Natural-language dates ("tomorrow", "in 3 days", "next fri") set the task date | knowledge-based | Present | Present | Present | Present | T2 pass (t-todoist.js); parse.js scanDates; W6D-03 (wave6-data.smoke.js) | Minor: bare "mon", "wed", "sat", "sun" count only after "on/by/next/this" (documented in parse.js), so "Dentist wed at 3pm" becomes "Dentist wed" today at 15:00. Todoist reads them. **Wave 6:** In the Todoist style bare mon/wed/sat/sun are dates at the end of the text or before a time ("Dentist wed at 3pm" → Wednesday 15:00, "Call mum sun" → Sunday), and stay words before another word ("sun cream", "sat nav"); other styles unchanged (W6D-03, documented in parse.js). |
| 3 | Quick add | Natural-language times ("at 5pm", "17:00") set a time on the date | knowledge-based | Present | Present | Present | Present | T3 pass (t-todoist.js); parse.js TIME_PATS |  |
| 4 | Quick add | Recognised tokens are highlighted inline in the text while typing | knowledge-based | Present | Present | Partial | Partial | R4 pass (t-round2.js); S4 pass (t-round3.js); S4n pass (t-round3.js); ui-extra.js inline highlight (mark.qa-hl over #qa) | Every Todoist token kind (date+time, p1, @label, #project, {deadline}, duration) is highlighted in place, aligned with the typed text, also at 400 px in dark mode. |
| 5 | Quick add | #Project files the task in an existing project | knowledge-based | Present | Present | Present | Present | T5 pass (t-todoist.js); parse.js todoist branch findProjectPrefix |  |
| 6 | Quick add | Unknown #Name offers to create that project (uncertain) | knowledge-based | Present | Present | Present | Present | T6 pass (t-todoist.js); parse.js newProjectName → ui-base.js fieldsFromParsed | Trellis creates it without asking. |
| 7 | Quick add | "#Project /Section" puts the task in that section | knowledge-based | Present | Present | Present | Partial | T7 pass (t-todoist.js); T7b pass (t-todoist.js); R7 pass (t-round2.js); parse.js todoist /Section (title \|\| name) | Sections that only have a title (example data, Todoist CSV imports) now work with no page error (T7b, R7). |
| 8 | Quick add | @label adds labels | knowledge-based | Present | Present | Present | Present | T8 pass (t-todoist.js); parse.js todoist addTag |  |
| 9 | Quick add | p1–p4 set priority (p1 = most urgent, red) | knowledge-based | Present | Present | Present | Present | T9 pass (t-todoist.js); parse.js TODOIST_P; .check.p1 |  |
| 10 | Quick add | +name assigns the task to a collaborator | knowledge-based | Partial | Partial | Partial | Partial | R10 INFO (t-round2.js); parse.js takeGreedy("+", people) | Sets a free-text assignee; there are no collaborators or sharing. |
| 11 | Quick add | "!" token adds a reminder (!3pm, !30 min before) | knowledge-based | Present | Present | Present | Partial | R11 pass (t-round2.js); parse.js todoist "!" reminder token | !3pm sets an absolute reminder; !30 min before / !1h before are turned into absolute reminders before the task time. The 10:10 reminder fired in the test. |
| 12 | Quick add | {date} sets a deadline separate from the date | knowledge-based | Present | Present | Present | Present | T12 pass (t-todoist.js); parse.js deadlineVal → due, plain date → planned |  |
| 13 | Quick add | "for 45 min" / "for 1h 30m" sets a duration | knowledge-based | Present | Present | Present | Present | T13 pass (t-todoist.js); parse.js todoist duration → estimate |  |
| 14 | Quick add | Description line in the composer | knowledge-based | Present | Present | Present | Partial | R14 pass (t-round2.js); ui-sp-vik.js add-bar note field (note button / Alt+2) | The description is a note field in the add-bar under the composer (its button shows while the composer is focused), not a second line inside the box. |
| 15 | Quick add | Pasting several lines offers to add each line as a task | knowledge-based | Present | Present | Present | Present | T15 pass (t-todoist.js); ui-base.js quickAdd + QuickAdd.parseBatch |  |
| 16 | Quick add | Click a highlighted token to keep it as plain text | knowledge-based | Present | Present | Partial | Partial | S16 pass (t-round3.js); ui-extra.js .ux-lit (click a mark) | Clicking the highlighted "tomorrow" keeps it in the title and sets no date; the other tokens still apply. |
| 17 | Quick add | Setting to turn off smart date recognition | knowledge-based | Present | Present | Present | Present | T17 pass (t-todoist.js); settings.detectDates (ui-flows.js:952) |  |
| 18 | Quick add | Typing # or @ suggests matching projects / labels | knowledge-based | Present | Present | Present | Present | T18 pass (t-todoist.js); ui-interact.js token suggestions (todoist: # project, @ tag, + person) |  |
| 19 | Dates | Date picker with Today / Tomorrow / Next week / No date shortcuts and a calendar | knowledge-based | Present | Present | Present | Present | T19 pass (t-todoist.js); ui-detail.js QDATES d-qdate + date input | No "This weekend" chip. |
| 20 | Dates | Time zone per task (floating or fixed) | knowledge-based | Present (fixed) | Partial | Partial | Partial | G-tz INFO (run.js code probe); V20 pass (t-round4.js); V20p FAIL (t-round4.js); wave5-big.js task.tz (Time zone section, row chip, activeReminderTimes / calItems wrappers); W6D-01 (wave6-data.smoke.js) | A fixed zone per task now works for timed deadlines/start: New York 9:00 shows "= 2:00 PM your time", the reminder fires at 14:00 London, the calendar puts it at 14:00, the row shows "🌐 2:00 PM here", floating restores 9:00 (V20). But a Todoist *date* can't get a zone: "Call New York office tomorrow at 9am" is stored as planned and its details have no time-zone picker (V20p). In Todoist style every quick-add date is a planned date, so the core case is not covered. **Wave 6:** The Time zone section, row chip, calendar placement and reminder conversion now also apply to a timed Todoist date (planned): "Call New York office tomorrow at 9am" → New York → "Date: 9:00 AM in New York = 2:00 PM your time", calendar 14:00 London, 8:30 NY reminder at 13:30 (W6D-01). |
| 21 | Dates | Separate "date" (plan) and "deadline" (must finish by), both shown | knowledge-based | Present | Present | Present | Present | T21 pass (t-todoist.js); task.planned + due; ui-base.js BODY.today plannedTodayList |  |
| 22 | Dates | Timed tasks have a duration shown as a block in calendar layouts | knowledge-based | Present | Present | Present | Present | T22 pass (t-todoist.js); ui-calendar.js calItems (estimate as duration) |  |
| 23 | Dates | One-click "Reschedule" of all overdue tasks in Today | knowledge-based | Present | Present | Present | Partial | R23 pass (t-round2.js); R23b pass (t-round2.js); S23 pass (t-round3.js); ui-todo-tt.js tt-resched | Now also covers Todoist dates: a task whose *date* passed (planned) appears in Overdue and the Reschedule button moves it (S23; plannedOverdue defaults on in Todoist mode). |
| 24 | Dates | Smart reschedule suggestions (suggested days by load) | knowledge-based | Present ¹ | Partial | Partial | Partial | S24 pass (t-round3.js); V24 pass (t-round4.js); wave5-ui.js Suggested days (task details) | "Suggested days" lists open tasks per day for 7 days and marks the least busy; a click sets the Todoist date (planned). Todoist itself has since dropped Smart Schedule, so this row is about the older feature. |
| 25 | Recurring | Recurring phrases in Quick Add (every day / week / monday / month) | knowledge-based | Present | Present | Present | Present | T25 pass (t-todoist.js); parse.js REP_SRC/ruleFromPhrase |  |
| 26 | Recurring | Complex patterns: every 2nd tue, last day, weekday, every 3 months | knowledge-based | Present | Present | Present | Present | T26 pass (t-todoist.js); parse.js nthWeekday / byMonthDay -1 |  |
| 27 | Recurring | "every!" schedules the next date from completion | knowledge-based | Present | Present | Present | Present | T27 pass (t-todoist.js); parse.js every! → strategy fluid |  |
| 28 | Recurring | "starting …", "until …", "for N times" bound the series | knowledge-based | Present | Present | Present | Present | T28 pass (t-todoist.js); parse.js repeatModifiers |  |
| 29 | Recurring | Completing a recurring task moves it to the next date | knowledge-based | Present | Present | Present | Present | T29 pass (t-todoist.js); core.js completeTask + recur.js | Trellis closes the instance and creates a new one; comments stay on the old instance. |
| 30 | Recurring | Skip one occurrence / complete forever | knowledge-based | Present | Present | Present | Present | T30 pass (t-todoist.js); ui-detail.js d-skip, d-cancel-series |  |
| 31 | Reminders | Reminder at a set date and time, shown when due | knowledge-based | Present | Present | Present | Present | T31 pass (t-todoist.js); ui-detail.js rem-custom; reminders.js |  |
| 32 | Reminders | Relative reminder ("15 min before") that fires | knowledge-based | Present | Present | Present | Present | T32 pass (t-todoist.js); reminders.js rel anchor due |  |
| 33 | Reminders | Automatic default reminder for timed tasks | knowledge-based | Present | Present | Present | Present | T33 pass (t-todoist.js); settings.remindAtDue; activeReminderTimes |  |
| 34 | Reminders | Location reminders (arrive / leave) | knowledge-based | N/A (web) | N/A (web) | N/A (web) | N/A (web) | task.location is text only | Needs geofencing; not possible in a web page and no native code exists. |
| 35 | Reminders | Push / desktop notifications on every device, app closed | knowledge-based | Partial | Partial | Partial | Partial | Notification API while open; platform.js native scheduling | Web: only while the page is open. Native scheduling not testable here. |
| 36 | Reminders | Email reminders / daily digest by email | knowledge-based | Present ¹ | Present | Partial | Partial | S36 pass (s-email.js (real server)); V36 pass (s-email4.js (real server)); server src/integrations.js + smtp.js (Settings → E-mail on the sync server) | Real server + my SMTP sink, Todoist style synced to the server: REST input "Book dentist next friday #Home @health" is parsed with Todoist syntax (planned date); a timed planned date mails "Reminder: Call the bank"; the digest lists a past planned date under Overdue and today's planned dates under Due today (V36). Round-3 gap (digest read due only) fixed. |
| 37 | Views | Inbox as the default capture list | knowledge-based | Present | Present | Present | Present | T37 pass (t-todoist.js); ui-base.js BODY.inbox |  |
| 38 | Views | Today: overdue first, then today | knowledge-based | Present | Present | Present | Present | T38 pass (t-todoist.js); ui-base.js BODY.today |  |
| 39 | Views | Upcoming: tasks day by day | knowledge-based | Present | Present | Present | Present | T39 pass (t-todoist.js); ui-base.js BODY.upcoming | Range chips (7/14/30, custom) instead of an endless list with a week strip. |
| 40 | Views | Calendar layout (month / week) for scheduled tasks | knowledge-based | Present | Present | Present | Present | T40 pass (t-todoist.js); ui-calendar.js | Separate Calendar route rather than a layout of Upcoming. |
| 41 | Views | Drag tasks between days in Upcoming | knowledge-based | Present | Present | Partial | Partial | R41 pass (t-round2.js); S41 pass (t-round3.js); ui-todo-tt.js Upcoming day groups incl. empty days | Empty days are now listed; dropping a task on an empty day moves it there and keeps the time (S41). |
| 42 | Views | Group by and sort by in a view | knowledge-based | Present | Present | Present | Present | T42 pass (t-todoist.js); ui-base.js listToolbarHTML |  |
| 43 | Views | Per-view filter by priority / label / assignee / date | knowledge-based | Present | Present | Partial | Partial | S43 pass (t-round3.js); views-extra.js filter popover (vx-today / vx-upcoming / vx-project) | Operated by clicks in Today, Upcoming and a project: priority and label filters, each view keeps its own state. |
| 44 | Views | Show / hide completed tasks in a project | knowledge-based | Present | Present | Present | Present | T44 pass (t-todoist.js); ui-project.js doneToggle |  |
| 45 | Views | Search tasks by name and description | knowledge-based | Present | Present | Present | Present | T45 pass (t-todoist.js); ui-base.js BODY.search |  |
| 46 | Views | Command menu (Ctrl/Cmd+K) | knowledge-based | Present | Present | Present | Present | T46 pass (t-todoist.js); ui-plane.js openPalette |  |
| 47 | Projects | Create projects | knowledge-based | Present | Present | Present | Present | T47 pass (t-todoist.js); core.js createProject; new-project modal |  |
| 48 | Projects | Sub-projects nested in the sidebar | knowledge-based | Present | Present | Present | Present | T48 pass (t-todoist.js); ui-base.js projectNav depth |  |
| 49 | Projects | Colour per project | knowledge-based | Present | Present | Present | Present | T49 pass (t-todoist.js); project.color → sidebar dot |  |
| 50 | Projects | Favourites for projects, labels and filters | knowledge-based | Present | Present | Partial | Partial | S50 pass (t-round3.js); org-extra.js ox-tag-fav; sidebar Tags group | Labels can be starred on the Labels page; favourites lead the sidebar labels (Trellis keeps them in the Tags group, not in a shared Favorites block). |
| 51 | Projects | Archive and unarchive a project | knowledge-based | Present | Present | Present | Present | T51 pass (t-todoist.js); ui-project.js pj-archive |  |
| 52 | Projects | Project description | knowledge-based | Present | Present | Present | Present | T52 pass (t-todoist.js); project.notes |  |
| 53 | Projects | Comments on a project | knowledge-based | Present | Present | Missing | Missing | S53 pass (t-round3.js); org-extra.js project comments | Add, persists across reload, delete. |
| 54 | Projects | Switch a project between list, board and calendar layouts | knowledge-based | Present | Present | Partial | Partial | S54 pass (t-round3.js); views-extra.js project Calendar view | Calendar view tab with a No date tray; dragging an undated task onto a day plans it. |
| 55 | Projects | Duplicate a project with its tasks | knowledge-based | Present | Present | Present | Present | T55 pass (t-todoist.js); core.js duplicateProject |  |
| 56 | Collaboration | Share projects, invite people, roles | knowledge-based | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); no sharing in app or server | Single-user by design, but sharing is possible on the web, so not N/A. |
| 57 | Sections | Sections inside a project | knowledge-based | Present | Present | Present | Present | T57 pass (t-todoist.js); ui-project.js listViewHTML |  |
| 58 | Sections | Add a task directly in a section | knowledge-based | Present | Present | Present | Present | T58 pass (t-todoist.js); ui-project.js pj-sec-add |  |
| 59 | Sections | Collapse a section | knowledge-based | Present | Present | Present | Present | T59 pass (t-todoist.js); ui-project.js pj-twist |  |
| 60 | Sections | Reorder sections | knowledge-based | Present | Present | Present | Present | T60 pass (t-todoist.js); ui-project.js pj-sec-move + section drag grip |  |
| 61 | Sections | Archive a finished section | knowledge-based | Present | Present | Missing | Missing | S61 pass (t-round3.js); fixes-ui.js pj-sec-archive; org-extra.js Archived sections | Archiving completes the section's open tasks and hides it; unarchive restores it. |
| 62 | Sections | In board layout, sections are the columns | knowledge-based | Different by design | Different by design | Different by design | Different by design | ui-project.js kanban buckets | Board columns are separate buckets, not the list sections. |
| 63 | Sub-tasks | Sub-tasks shown indented under the parent | knowledge-based | Present | Present | Present | Present | T63 pass (t-todoist.js); ui-outline.js nestedRowsHTML |  |
| 64 | Sub-tasks | Indent / outdent to make a sub-task | knowledge-based | Present | Present | Present | Present | T64 pass (t-todoist.js); T64k pass (t-todoist.js); ui-outline.js indentTask/outdentTask, Tab/Shift+Tab | No drag-to-indent. |
| 65 | Sub-tasks | Parent shows a done/total sub-task count | knowledge-based | Present | Present | Present | Present | T65 pass (t-todoist.js); ui-outline.js subCountHTML |  |
| 66 | Sub-tasks | Collapse a parent's sub-tasks | knowledge-based | Present | Present | Present | Present | T66 pass (t-todoist.js); ui-outline.js sub-twist |  |
| 67 | Priorities | Four priorities with distinct colours | knowledge-based | Present | Present | Present | Present | T67 pass (t-todoist.js); core prioClass .check.p1–p4 |  |
| 68 | Labels | Labels on tasks | knowledge-based | Present | Present | Present | Present | T68 pass (t-todoist.js); ui-detail.js d-newtag |  |
| 69 | Labels | Colour per label | knowledge-based | Present | Present | Present | Present | T69 pass (t-todoist.js); settings.tagColors → .m-label |  |
| 70 | Labels | Open a label to see its tasks | knowledge-based | Present | Present | Present | Partial | T70 pass (t-todoist.js); ui-flows.js tag click → tag: search |  |
| 71 | Labels | Rename and delete labels | knowledge-based | Present | Present | Present | Present | T71 pass (t-todoist.js); ui-flows.js tag-rename / tag-del | Renaming onto an existing label merges them. |
| 72 | Filters | Saved custom filters with a query | knowledge-based | Present | Present | Present | Present | T72 pass (t-todoist.js); save-search → filter page |  |
| 73 | Filters | Query words today / overdue / tomorrow / no date | knowledge-based | Present | Present | Partial | Partial | T73 pass (t-todoist.js); R73b pass (t-round2.js); S73 pass (t-round3.js); fixes-data.js plannedOverdue (unset = on in Todoist mode) | "overdue" now includes a passed Todoist date, in search and in a saved filter. |
| 74 | Filters | Query "7 days" / next N days | knowledge-based | Present | Present | Present | Present | T74 pass (t-todoist.js); parse.js compileTrellis /(\d+) days/ | Same planned-date caveat as row 73. |
| 75 | Filters | Query "due before: date" / "due after: date" | knowledge-based | Present | Present | Present | Partial | R75 pass (t-round2.js); parse.js todoistAtom due before:/after:, date before: |  |
| 76 | Filters | Query atoms p1, #project, @label | knowledge-based | Present | Present | Present | Partial | T76 pass (t-todoist.js); parse.js @label = tag in Todoist mode |  |
| 77 | Filters | ##project includes sub-projects | knowledge-based | Present | Present | Present | Partial | R77 pass (t-round2.js); parse.js todoistAtom ## |  |
| 78 | Filters | Query /section | knowledge-based | Present | Present | Present | Missing | T78 pass (t-todoist.js); R78 pass (t-round2.js); parse.js todoistAtom /section, /*, !/* |  |
| 79 | Filters | Boolean & \| ! and parentheses | knowledge-based | Present | Present | Present | Present | T79 pass (t-todoist.js); compileTrellis tokenizer |  |
| 80 | Filters | Comma shows several lists in one filter ("today, overdue") | knowledge-based | Present | Present | Present | Missing | T80 pass (t-todoist.js); R80 pass (t-round2.js); parse.js splitLists; ui-todo-tt.js partsHTML | One group per comma-separated part. |
| 81 | Filters | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | knowledge-based | Present | Present | Present | Partial | R81 pass (t-round2.js); parse.js todoistAtom | "assigned to: me" returns every task (single-user: there is no assignment model). |
| 82 | Filters | Filter colours and favourites | knowledge-based | Present ¹ | Partial | Partial | Partial | S82 pass (t-round3.js); V82 pass (t-round4.js); wave5-data.js Filters page (#filters) colour + favourite | Colour and favourite set on the Filters page; after reload the colour shows on the sidebar icon and the filter header. |
| 83 | Comments | Comment thread on a task | knowledge-based | Present | Present | Present | Present | T83 pass (t-todoist.js); ui-detail.js d-cmt |  |
| 84 | Comments | File attachments on comments/tasks | knowledge-based | Present | Present | Present | Partial | Q30 pass (t-round2.js); mindwtr-gaps.js localAttach (files up to 5 MB kept in the task) | Works in local mode now (wave 1), survives a reload. Files attach to the task, not to an individual comment; 5 MB per file without an asset store. |
| 85 | Comments | Voice notes, emoji reactions, @mentions | knowledge-based | Present ¹ | Partial | Missing | Missing | V85 pass (t-round4.js); wave5-big.js comment reactions / @mentions / voice notes | "@Sa" suggests "Sam Lee"; the posted comment stores and highlights the mention (kept after reload); 👍 reaction with count, click again removes it; a voice note recorded with the fake microphone becomes its own comment with an audio player, and deleting that comment removes the recording. |
| 86 | History | Browse completed tasks | knowledge-based | Present | Present | Present | Present | T86 pass (t-todoist.js); ui-views.js BODY.history |  |
| 87 | History | Activity log across projects | knowledge-based | Present | Present | Partial | Partial | S87 pass (t-round3.js); org-extra.js activity route | Added / completed / changed events across projects, filter by project, task names open the task. |
| 88 | History | Undo from the toast after complete/delete | knowledge-based | Present | Present | Present | Present | T88 pass (t-todoist.js); main.js S.lastUndo, toast undo |  |
| 89 | Productivity | Karma points and levels | knowledge-based | Present (fixed) | Partial | Partial | Partial | R89 pass (t-round2.js); S89 INFO (t-round3.js); V89 pass (t-round4.js); V89p FAIL (t-round4.js); wave5-data.js karmaPenalty (overdue 4+ days, 2 points/task/day); W6D-02 (wave6-data.smoke.js) | Karma now drops for tasks with a deadline overdue 4+ days (60 → 54 for three tasks, V89). Tasks whose Todoist *date* (planned) passed don't count (V89p), and in Todoist style that is how every dated task is stored. **Wave 6:** Passed Todoist dates (planned, no deadline) count too whenever past planned dates count as overdue (the Todoist style default): 3 tasks dated 11 days ago cost 6 points (W6D-02). |
| 90 | Productivity | Daily goal with streak | knowledge-based | Present | Present | Present | Present | T90 pass (t-todoist.js); ui-views.js BODY.progress |  |
| 91 | Productivity | Weekly goal | knowledge-based | Present | Present | Present | Present | T91 pass (t-todoist.js); bench.js progressExtrasHTML |  |
| 92 | Productivity | Days off / vacation protect the streak | knowledge-based | Present | Present | Present | Present | T92 pass (t-todoist.js); bench.js isDayOff/goalStreak |  |
| 93 | Productivity | Completed-per-day chart | knowledge-based | Present | Present | Present | Present | T93 pass (t-todoist.js); ui-views.js last-7-days bars |  |
| 94 | Templates | Save a project as a template and start new projects from it | knowledge-based | Present | Present | Present | Present | T94 pass (t-todoist.js); templates.js |  |
| 95 | Templates | Export / import a project as a CSV template | knowledge-based | Present ¹ | Present | Partial | Partial | R95 pass (t-round2.js); S95 pass (t-round3.js); V95 pass (t-round4.js); io-extra.js io-export-todoist / io-export-template | Round-3 bug fixed: "every monday starting 2026-11-23" and "every day at 07:30 starting 2026-11-17" now come back with date, time and repeat (S95r, V95). |
| 96 | Integrations | Two-way Google Calendar sync | knowledge-based | Present ¹ | Partial | Partial | Partial | S96 pass (t-round3.js); S96p pass (t-round3.js); V96 pass (t-round4.js); integrations-extra.js GX.cal (planned dates) + gcalAdapter (claude.ai connector) | Round-3 gap fixed: Todoist-style "Dentist wednesday at 3pm for 45 min" becomes a 15:00–15:45 event, "Buy stamps thursday" an all-day event; moving the event updates the planned date and duration; moving the task in Trellis moves the all-day event (V96). Builders' connector fake (reviewed). Google sync runs through the claude.ai connector only. Unverified against the real service. |
| 97 | Integrations | Outlook calendar sync | knowledge-based | Present ¹ | Partial | Partial | Partial | S97 pass (t-round3.js); V97 pass (t-round4.js); integrations-extra.js GX.cal.graphAdapter (web page, self-hosted web app, apps/PWA) | Now also on the plain web page (file://, browser CORS) with my Graph fake: a Todoist-dated (planned) 9:00 task becomes a 9:00–9:30 event in Europe/London and an Outlook move updates the planned time (V97); PWA run as before (S97). Not inside claude.ai (CSP). Unverified against the real service. |
| 98 | Integrations | Calendar feed (ICS) of your tasks (uncertain) | knowledge-based | Present | Present | Present | Present | N-ics pass (run.js node harness); server/src/ics.js; server/test/rest.test.js "calendar feed" | Needs the self-hosted server. |
| 99 | Integrations | Forward an email to create a task | knowledge-based | Present | Present | Present | Present | N-email pass (run.js node harness); server/src/email-in.js; server/test/email-in.test.js | Needs the self-hosted server and an inbound-mail service. |
| 100 | Integrations | Gmail / Outlook add-ins | knowledge-based | Missing | Missing | Missing | Missing | G-addin INFO (run.js code probe); - |  |
| 101 | Integrations | Slack, Zapier, IFTTT and similar apps | knowledge-based | Partial | Partial | Partial | Partial | G-zapier INFO (run.js code probe); server REST + MCP | No ready-made apps. |
| 102 | Integrations | Browser extension to add the current page | knowledge-based | Different by design | Different by design | Different by design | Missing | R102 pass (t-round2.js); ui-sp-vik.js bookmarklet (?title=&url=) in Settings → Integrations | No extension, but a bookmarklet opens Trellis with an add dialog prefilled with the page title and URL; the task keeps the link (R102). Same goal, different mechanism. |
| 103 | Integrations | Voice assistants (Siri / Google / Alexa) | knowledge-based | Partial | Partial | Partial | Partial | Apple Shortcuts → trellis://add | Siri via a Shortcut only. |
| 104 | Integrations | Public REST API | knowledge-based | Present | Present | Present | Present | N-rest pass (run.js node harness); server/src/app.js /v1; server/test/rest.test.js | Self-hosted server only. |
| 105 | Integrations | AI assistant (task breakdown, voice-to-tasks) (uncertain) | knowledge-based | Partial | Partial | Partial | Partial | ui-flows.js CAP.sample AI clarify; ai-steps | Only inside claude.ai. |
| 106 | Keyboard | Shortcut cheat sheet (?) | knowledge-based | Present | Present | Present | Present | T106 pass (t-todoist.js); main.js helpModal |  |
| 107 | Keyboard | Go-to sequences (g t, g u, g i) | knowledge-based | Present | Present | Present | Present | T107 pass (t-todoist.js); keys.js Todoist preset |  |
| 108 | Keyboard | Keys act on the selected task (priority, complete) | knowledge-based | Present | Present | Present | Present | T108 pass (t-todoist.js); keys.js Todoist preset 1–4, e |  |
| 109 | Keyboard | System-wide Quick Add hotkey | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop Tauri Ctrl+Shift+Space |  |
| 110 | Platform | Apps for desktop, mobile, watch | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ (Tauri), mobile/ (Capacitor) | Native builds not runnable here; no watch app. |
| 111 | Platform | Home-screen widgets | knowledge-based | Missing | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 112 | Platform | Works offline | knowledge-based | Present | Present | Present | Present | T112 pass (t-todoist.js); storage.js local-first | Checked with every network request blocked. |
| 113 | Platform | Sync across devices | knowledge-based | Present | Present | Present | Present | N-sync pass (run.js node harness); N-authsync pass (run.js node harness); sync.js; server/test/auth-sync.test.js | Needs a user-provided sync target. |
| 114 | Platform | Automatic backups | knowledge-based | Present | Present | Partial | Partial | S114 pass (t-round3.js); io-extra.js automatic backups (IndexedDB, daily, rotating) | One on open, another after a day with changes; restoring brings a purged task back. |
| 115 | Platform | Import from CSV / other apps | knowledge-based | Present | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV; importers.js |  |
| 116 | Customisation | Colour themes | knowledge-based | Present | Present | Present | Present | T116 pass (t-todoist.js); bench.js accent colours |  |
| 117 | Customisation | Follow system dark mode | knowledge-based | Present | Present | Present | Present | T117 pass (t-todoist.js); ui-layout.js system theme | Checked at 400px. |
| 118 | Customisation | Hide / show sidebar views | knowledge-based | Present | Present | Present | Present | T118 pass (t-todoist.js); ui-flows.js nav-hide |  |
| 119 | Customisation | Choose the start view | knowledge-based | Present | Present | Present | Missing | T119 pass (t-todoist.js); main.js start page applied after settings load |  |
| 120 | Tasks | Markdown in the task description | knowledge-based | Present | Present | Present | Present | T120 pass (t-todoist.js); parity.js notesMarkdownHTML |  |
| 121 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | Present | T121 pass (t-todoist.js); ui-detail.js d-dup |  |
| 122 | Tasks | Move a task to another project | knowledge-based | Present | Present | Present | Present | T122 pass (t-todoist.js); ui-detail.js #d-proj |  |
| 123 | Tasks | Copy a link that opens the task | knowledge-based | Present | Present | Present | Present | T123 pass (t-todoist.js); ui-detail.js d-copy-link; hash route |  |
| 124 | Tasks | Multi-select and bulk edit | knowledge-based | Present | Present | Present | Present | T124 pass (t-todoist.js); ui-interact.js Ctrl-click; main.js bulk-* |  |
| 125 | Tasks | Drag to reorder tasks by hand | knowledge-based | Present | Present | Partial | Partial | R125k pass (t-round2.js); S125 pass (t-round3.js); views-extra.js drag reorder in every list | Drag reorders the Inbox and Today; the order survives a reload. |
| 126 | Tasks | Delete tasks (with undo) | knowledge-based | Present | Present | Present | Present | T126 pass (t-todoist.js); ui-views.js Trash | Trellis keeps a 90-day trash. |
| 127 | Tasks | Print a project (uncertain) | knowledge-based | Present | Present | Present | Missing | R127 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 128 | Views | Board layout for Today, Upcoming and filters too (uncertain) | knowledge-based | Present | Present | Partial | Partial | S128 pass (t-round3.js); views-extra.js vx-layout board for Today / Upcoming | Board toggle in Today and Upcoming; dragging a card to another day column moves the task. |
| 129 | Views | Calendar events shown in Today and Upcoming | knowledge-based | Present | Present | Present | Present | T129 pass (t-todoist.js); bench.js calEventsTodayHTML / calEventsDayHTML | Event sources: Google Calendar connector or native ICS feeds. |
| 130 | Sub-tasks | Completing a parent completes its sub-tasks | knowledge-based | Present | Present | Present | Partial | R130 pass (t-round2.js); ui-todo-tt.js completeSubtasks setting | Opt-in setting (Settings → Smart lists and completion); off, a toast offers "Complete them". |
| 131 | Tasks | Reopen a completed task | knowledge-based | Present | Present | Present | Present | T131 pass (t-todoist.js); ui-views.js history toggle → reopenTask |  |
| 132 | Sections | Sections in the Inbox (uncertain) | knowledge-based | Present ¹ | Present | Missing | Missing | S132 pass (t-round3.js); V132 pass (t-round4.js); org-extra.js Inbox sections (settings.inboxSections) | Round-3 bug fixed: "#Inbox /Errands p3 @post" from Today files the task in the Inbox section and strips the tokens; multi-word section names work; "#Inbox" alone creates no project (V132). |
| 133 | Dates | Type natural language in the task's date field | knowledge-based | Present | Present | Present | Missing | R133 pass (t-round2.js); ui-todo-tt.js tt-nldate (drawer "Type a date") | Separate "Type a date" box next to the pickers; sets planned (Todoist mode default), due or start. |
| 134 | Views | Task counts next to projects and views in the sidebar | knowledge-based | Present | Present | Present | Present | T134 pass (t-todoist.js); ui-base.js navBtn / projectNav counts |  |
| 135 | Projects | Reorder projects in the sidebar by drag | knowledge-based | Present | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); ui-base.js sidebar order; sidebar project drag | Sidebar follows the manual order and projects can be dragged within the sidebar. |
| 136 | Tasks | Add a task directly above or below another from its menu | knowledge-based | Present ¹ | Partial | Missing | (new row) | R136 pass (t-round2.js); S136 pass (t-round3.js); V136 pass (t-round4.js); fixes-ui.js fx-add-above / fx-add-below | Round-3 bug fixed: above/below in the Inbox lands next to the chosen task and the order survives a reload (V136). |
| 137 | Quick add | Editing a task name re-reads tokens (date, #project, @label, p1) | knowledge-based | Present | Present | Partial | (new row) | R137 pass (t-round2.js); S137 pass (t-round3.js); ui-sp-vik.js reparseTitle | Editing the name re-reads the date (next monday), labels and priority. |
| 138 | Projects | Delete a project | knowledge-based | Present | Present | Present | (new row) | M19 pass (t-mstodo.js); ui-project.js pj-del (to Trash) |  |
| 139 | Customisation | Start-of-week setting used by dates and calendars | knowledge-based | Present | Present | Present | (new row) | M53 pass (t-mstodo.js); R139 pass (t-round2.js); settings.weekStart |  |
| 140 | Recurring | Recurring with a time of day ("every weekday at 9am") | knowledge-based | Present | Present | Present | (new row) | R140 pass (t-round2.js); parse.js |  |
| 141 | Keyboard | Shortcut on the selected task opens its date ("t" = schedule) | knowledge-based | Present | Present | Present | (new row) | R141 pass (t-round2.js); keys.js Todoist preset t → #d-planned |  |
| 142 | Tasks | Uncompletable tasks: a "* " prefix makes a task a header/note without a checkbox | knowledge-based | Present ¹ | Missing | (new row) | (new row) | S142 pass (t-round3.js); V142 pass (t-round4.js); wave5-ui.js uncompletable (Todoist style "* ") | "* Groceries:" → task without a checkbox; the complete key "e" leaves it open; the details switch makes it a normal task again. |
| 143 | Reminders | Snooze a reminder from the notification | knowledge-based | Present | Present | (new row) | (new row) | S143 pass (t-round3.js); reminders.js alert snooze | "10 min" in the alert adds a snoozed reminder. |
| 144 | Views | Add a task on a day picked in the calendar layout | knowledge-based | Present ¹ | Present | (new row) | (new row) | S144 pass (t-round3.js); V144 pass (t-round4.js); ui-calendar.js calDay → composer default | Round-3 bug fixed: in Todoist style the task gets the picked day as its Todoist date (planned), not a deadline. |
| 145 | Tasks | Markdown formatting in task names (bold, italic, links) shown formatted in lists | knowledge-based | Present (fixed) | (new row) | (new row) | (new row) | V145 FAIL in round 4 (t-round4.js); -; wave6-ui.js rowHTML wrapper (mdInline); W6U-01 (wave6-ui.smoke.js) | **Wave 6:** **bold**, *italic*, `code`, ~~strike~~ and [links](https://…) render in rows (links open in a new tab without opening the task); the editor keeps the raw text; Settings → Appearance → Formatting in task names can turn it off. Was: "Read **this** [article](…)" shows the raw asterisks and brackets in the row. |

¹ Builders claim this row is fixed or improved in round 4 (see "Builder claims").

## Changed vs round 3

Round 3 (commit 124042b): 144 rows, 122 Present, 86.5% (91.1% incl. partial). Round 4 (commit d4d5aea): 145 rows, 129 Present, 90.8% (93.3% incl. partial).

**Status changes (7):**

| # | Feature | Round 3 | Round 4 | Reason / evidence |
|---|---|---|---|---|
| 24 | Smart reschedule suggestions (suggested days by load) | Partial | Present | "Suggested days" lists open tasks per day for 7 days and marks the least busy; a click sets the Todoist date (planned). Todoist itself has since dropped Smart Schedule, so this row is about the older feature. (S24, V24) |
| 82 | Filter colours and favourites | Partial | Present | Colour and favourite set on the Filters page; after reload the colour shows on the sidebar icon and the filter header. (S82, V82) |
| 85 | Voice notes, emoji reactions, @mentions | Partial | Present | "@Sa" suggests "Sam Lee"; the posted comment stores and highlights the mention (kept after reload); 👍 reaction with count, click again removes it; a voice note recorded with the fake microphone becomes its own comment with an audio player, and deleting that comment removes the recording. (V85) |
| 96 | Two-way Google Calendar sync | Partial | Present | Round-3 gap fixed: Todoist-style "Dentist wednesday at 3pm for 45 min" becomes a 15:00–15:45 event, "Buy stamps thursday" an all-day event; moving the event updates the planned date and duration; moving the task in Trellis moves the all-day event (V96). Builders' connector fake (reviewed). Google sync runs through the claude.ai connector only. Unverified against the real service. (S96, S96p, V96) |
| 97 | Outlook calendar sync | Partial | Present | Now also on the plain web page (file://, browser CORS) with my Graph fake: a Todoist-dated (planned) 9:00 task becomes a 9:00–9:30 event in Europe/London and an Outlook move updates the planned time (V97); PWA run as before (S97). Not inside claude.ai (CSP). Unverified against the real service. (S97, V97) |
| 136 | Add a task directly above or below another from its menu | Partial | Present | Round-3 bug fixed: above/below in the Inbox lands next to the chosen task and the order survives a reload (V136). (R136, S136, V136) |
| 142 | Uncompletable tasks: a "* " prefix makes a task a header/note without a checkbox | Missing | Present | "* Groceries:" → task without a checkbox; the complete key "e" leaves it open; the details switch makes it a normal task again. (S142, V142) |

**Rows added (1):** #145 Markdown formatting in task names (bold, italic, links) shown formatted in lists (Missing).

**Rows removed:** none.

**Regressions vs round 3:** none. Every round-1, -2 and -3 check that passed in round 3 still passes on this commit (run4-a/b/c.log; diff of results-round3.json vs results-r4-rerun.json). Round-3 checks that now pass: S24, S82, S95r, S96p, S136, S142, U47, U75, R24 — several were weak presence checks, so each claimed row also got a behaviour test in t-round4.js.

## Builder claims

Builders claim 13 rows as fixed or improved in round 4. Confirmed at (or above) the claimed status: 11 (#24, #36, #82, #85, #95, #96, #97, #132, #136, #142, #144). Not confirmed: 2 (#20, #89).

### Builder claims not confirmed

| # | Feature | Builder claim | My status | Why |
|---|---|---|---|---|
| 20 | Time zone per task (floating or fixed) | Present | Partial | A fixed zone per task now works for timed deadlines/start: New York 9:00 shows "= 2:00 PM your time", the reminder fires at 14:00 London, the calendar puts it at 14:00, the row shows "🌐 2:00 PM here", floating restores 9:00 (V20). But a Todoist *date* can't get a zone: "Call New York office tomorrow at 9am" is stored as planned and its details have no time-zone picker (V20p). In Todoist style every quick-add date is a planned date, so the core case is not covered. |
| 89 | Karma points and levels | Present | Partial | Karma now drops for tasks with a deadline overdue 4+ days (60 → 54 for three tasks, V89). Tasks whose Todoist *date* (planned) passed don't count (V89p), and in Todoist style that is how every dated task is stored. |

- **#20** — rejected: the zone mechanism works for timed deadlines/start (V20), but the Time zone section never appears for a Todoist date (planned), which is how Todoist-style quick add stores every date (V20p).
- **#89** — rejected: the penalty counts deadlines (`due`) only; tasks whose Todoist date (planned) is long past cost nothing (V89p).
- **#97** — builders claim Partial (improved); I score it Present: the full two-way flow passes on the plain web page (V97) and in the PWA (S97); only the claude.ai sandbox lacks it (CSP). #96 is the mirror case (Google only through the claude.ai connector) and is also Present. Both unverified against the real services.
- **#36, #95, #132, #144** were already Present in round 3; the claims fix the round-3 bugs in those rows, all confirmed (V36, V95, V132, V144).

## Bugs and regressions

**Round-3 bugs, re-checked on d4d5aea**

| Round-3 bug | Now | Evidence |
|---|---|---|
| Calendar sync ignored planned dates (Todoist "date"); the e-mail digest too | Fixed | S96p, V96 (Google, timed and all-day), V97 (Outlook, web page), V36 (digest + reminder on the real server) |
| Todoist CSV round trip lost recurrence | Fixed | S95r, V95 (also "every day at 07:30 starting …") |
| "Add task below/above" in the Inbox landed at the bottom | Fixed | S136, V136 (kept after reload) |
| Quick add "#Inbox /Reading" did not reach the Inbox section | Fixed | V132 |
| Calendar day + composer stored a deadline in Todoist style | Fixed | V144 |
| Upcoming board needs horizontal scrolling before dropping on later days | Unchanged (expected for a board) | — |

**New findings this round**

- **Per-task time zone does not reach Todoist dates** (V20p). *Wave 6: fixed (W6D-01).* The Time zone section in task details only appears when the task has a timed `due`, `start` or `end`. In Todoist style "Call New York office tomorrow at 9am" is stored as `planned`, so there is no picker, no row chip and no converted reminder for it. The zone works for deadline/start times (V20).
- **Karma penalty ignores Todoist dates** (V89p). *Wave 6: fixed (W6D-02).* `wave5-data.js` `overdueLong()` counts `t.due` only. With `plannedOverdue` on (the Todoist default) a passed planned date is "overdue" everywhere else in the app, but it costs no karma.
- **Next-action prompt for an integration project** (W-modal). *Wave 6: fixed — projects fed by a task source, calendar import/sync, Obsidian watch or Jira get no prompt (W6D-04).* Completing the last imported flagged-mail task right after pressing "Sync now" opened "What's the next action for Flagged email (Outlook)? This project has no next action left." A project fed by a task source should not ask for a next action.
- **Bare weekday abbreviations** (minor, documented in parse.js): *Wave 6: fixed for the Todoist style (W6D-03).* "mon", "wed", "sat", "sun" count only after on/by/due/next/this. "Dentist wed at 3pm" in Todoist style gives the title "Dentist wed" and a time today at 15:00, with no warning. Todoist reads "wed". Trellis has click-to-keep-as-text for false positives (row 16), so the Todoist dialect could parse them.
- No data loss, crashes or page errors in any round-4 context (errors-r4-todoist, errors-r4-mstodo, errors-r4-graph-web; the round-1–3 suites re-ran with no regressions). Layout: the new wave-5 screens (Filters page, a filter view, task details with time zone, reactions and comment tools, Suggested days, the add-task bar popover) have no horizontal overflow at 400 px in dark mode (L400b); the round-3 screens still pass (L400).
- Test notes: the PWA was rebuilt into my own folder (`node scripts/build-web.js pwa --out todoist-todo/pwa`); the working tree stayed clean. The container clock reads 2026-11-17 00:16 UTC, so the server e-mail test uses real dates (V36).


## Prioritised remaining gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | ~~Per-task time zone for Todoist dates (20)~~ Fixed in wave 6 (W6D-01) | S | In Todoist style every date is planned, so the new feature is unreachable from quick add. |
| 2 | ~~Karma penalty for passed planned dates (89)~~ Fixed in wave 6 (W6D-02) | S | One-line fix in overdueLong(); otherwise Todoist-style users never lose karma. |
| 3 | Markdown in task names: render **bold**, *italic*, [links](url) in rows (145) | S | Common Todoist habit; raw markup shows today. — **Fixed (wave 6):** rows render inline Markdown (W6U-01). |
| 4 | ~~Parse bare "mon/wed/sat/sun" in the Todoist dialect (2, minor)~~ Fixed in wave 6 (W6D-03) | S | "Dentist wed at 3pm" silently lands today. |
| 5 | ~~Do not ask for a next action in projects fed by task sources (bug, W-modal)~~ Fixed in wave 6 (W6D-04) | S | Prompt after completing the last flagged-mail task. |
| 6 | Web push notifications with the app closed (35) | M | Needs a push service on the sync server; reminders only fire with the page open. |
| 7 | Voice assistants / AI assistant outside claude.ai (103, 105) | M | Siri via Shortcut only; AI only inside claude.ai. |
| 8 | Slack / Zapier / IFTTT apps (101) | M | REST API and webhooks exist, but no ready-made apps. |
| 9 | Sharing, collaborators, assignees (56, 10) | L | Needs a multi-user model. |
| 10 | Gmail/Outlook add-ins and home-screen widgets (100, 111) | L | Platform integrations / native work. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: out of scope for a single-user app but possible on the web.
- Location reminders are the only N/A row.
- Code probes (G-*) and INFO messages are never evidence for a Present row.
- Integration rows that need external accounts are Present only where my own realistic fake (or the reviewed builders' connector fake) exercised the full flow; all of them are "unverified against the real service".
- Checklist: added #145 (Markdown in task names). I found no other missing personal-use Todoist features; team features (workspaces, roles) stay out of scope beyond #56.
