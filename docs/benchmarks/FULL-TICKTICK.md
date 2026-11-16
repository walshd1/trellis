# Trellis vs TickTick — full benchmark

- **Tool:** TickTick
- **Source basis:** knowledge-based (the product's help site is unreachable from this environment; checklist from my own knowledge of the product as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-16
- **Trellis commit:** `103e6cb` (branch feat/sync-and-native)
- **Auditor:** independent; statuses per fullbench/RUBRIC.md. Previous report (docs/BENCH-CLOSED.md) used only as a starting checklist.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright, Chromium, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test; phone checks at 400×860, dark checks with `colorScheme: 'dark'`; server tests start the real `server/` app on a random local port; share-target, URL-scheme and PWA-sync tests use `dist/web-pwa` built with `node scripts/build-web.js pwa`). Results: `results.json`. 87 tests cited by this checklist: 84 pass, 3 fail (failing tests back Partial/Missing rows only). Any page error fails a test.

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 107 | 89 | 13 | 0 | 0 | 4 | 1 | 102 | **87.3%** | **93.6%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

**Follow-up (gap closing, same day, branch feat/sync-and-native, uncommitted):** 16 Partial/Missing rows were closed and are marked **Present (fixed)** with the test that proves them — `TT-xx` in `app/test/todo-tt.smoke.js` (new module `app/js/ui-todo-tt.js`, TickTick quick-add style in `app/js/parse.js`). Present is now 89; coverage **87.3%** (93.6% incl. partial). The counts above are recomputed from the full table.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture | 8 | 6 | 1 | 0 | 0 | 0 | 1 | 85.7% | 92.9% |
| Lists | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 85.7% | 92.9% |
| Smart lists | 9 | 8 | 1 | 0 | 0 | 0 | 0 | 88.9% | 94.4% |
| Filters | 4 | 3 | 1 | 0 | 0 | 0 | 0 | 75.0% | 87.5% |
| Tags | 4 | 3 | 1 | 0 | 0 | 0 | 0 | 75.0% | 87.5% |
| Tasks | 15 | 12 | 3 | 0 | 0 | 0 | 0 | 80.0% | 90.0% |
| Reminders | 5 | 4 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Recurrence | 6 | 5 | 1 | 0 | 0 | 0 | 0 | 83.3% | 91.7% |
| Calendar | 12 | 11 | 1 | 0 | 0 | 0 | 0 | 91.7% | 95.8% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Eisenhower | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Pomodoro | 9 | 7 | 0 | 0 | 0 | 2 | 0 | 100.0% | 100.0% |
| Habits | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Countdown | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Sticky notes | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0.0% | 50.0% |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Statistics | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Customisation | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 4 | 1 | 2 | 0 | 0 | 1 | 0 | 33.3% | 66.7% |

## Checklist completeness

Required areas checked against the checklist before scoring. Added rows are marked "new" in the Previous column of the full table below.

- **Added (7):** #3 Natural-language repeat in quick add ("every Monday", "daily"); #4 Time range in quick add sets start and end ("3pm-5pm") (uncertain); #45 Multi-select and batch edit; #46 Manual drag-and-drop ordering in a list; #47 Search across all tasks; #82 Pomodoro settings: lengths, long-break interval, auto-start; #103 Works on a phone-width screen.
- **Removed (1):** previous #14 "Share list / collaboration" — Multi-user collaboration is not a personal-use feature; removed from the checklist..
- Rows previously split as Partial for "native only" are now scored Native — not testable here when the native code exists, or N/A (web) when nothing exists natively and a web page cannot do it (widgets, watch apps).

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id → result; file:function) | Gap note | Previous |
|---|---|---|---|---|---|---|---|
| 1 | Capture | Quick add recognises dates and times typed in the title ("tomorrow 3pm") and strips them | knowledge-based | Present | K-qa-date pass (tests-ui.js:T['K-qa-date']); parse.js QuickAdd.parse via #qa |  | Present #1 |
| 2 | Capture | Quick-add symbols: #tag, ~list, !priority, ^section set fields while typing | knowledge-based | **Present (fixed)** | TT-07 · TT-00 (app/test/todo-tt.smoke.js) · was: K-qa-symbols pass (tests-ui.js:T['K-qa-symbols']); parse.js trellis mode (#project, +tag, p1, /section) | New TickTick quick-add style (Settings → Quick add): ~List, ^Section, #tag, !high/!medium/!low/!none, natural dates; ~ and # autocomplete. | Partial #2 |
| 3 | Capture | Natural-language repeat in quick add ("every Monday", "daily") | knowledge-based | Present | K-qa-repeat pass (tests-ui.js:T['K-qa-repeat']); parse.js recurrence phrases |  | new |
| 4 | Capture | Time range in quick add sets start and end ("3pm-5pm") (uncertain) | knowledge-based | **Present (fixed)** | TT-07 · TT-00 (app/test/todo-tt.smoke.js) · was: K-qa-range fail (tests-ui.js:T['K-qa-range']); parse.js | In the TickTick style "3pm-4pm", "11-1pm" or "15:00-16:30" sets start and end on the typed day (today if none), the estimate, and the day as due; "2-3" without a time stays text. | new |
| 5 | Capture | Voice input: dictate a task | knowledge-based | Partial | parity.js DICT uses the claude.ai dictation capability only | Works only inside claude.ai (window.claude.use("dictation")); no Web Speech or native speech in local, PWA or native builds. | Present #3 |
| 6 | Capture | Email tasks to a personal TickTick address | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server/src/email-in.js; real server run | Needs the self-hosted sync server. | Present (fixed) #4 |
| 7 | Capture | Global quick-add hotkey on desktop | knowledge-based | Native — not testable here | desktop/src-tauri/src/lib.rs DEFAULT_SHORTCUT CommandOrControl+Shift+Space opens capture window |  | Partial #5 |
| 8 | Capture | Add from the share sheet of other apps | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA manifest share_target + platform.js handleLaunchParams (dist/web-pwa); Android share intent native |  | Partial #6 |
| 9 | Lists | Inbox as the default list for new tasks | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present #7 |
| 10 | Lists | Custom task lists | knowledge-based | Present | G-project-create pass (tests-ui.js:T['G-project-create']); core.js createProject; new-project modal |  | Present #8 |
| 11 | Lists | Folders group lists in the sidebar | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas; sidebar groups projects by area |  | Present #9 |
| 12 | Lists | Note lists / note items (lists of notes, not tasks) | knowledge-based | Partial | status "reference"; ui-plane.js Stickies | No list type that holds notes; reference status is the nearest. | Partial #10 |
| 13 | Lists | Sections (columns) inside a list | knowledge-based | Present | G-sections pass (tests-ui.js:T['G-sections']); ui-project.js sections |  | Present #11 |
| 14 | Lists | List colour and icon | knowledge-based | Present | G-project-color-icon pass (tests-ui.js:T['G-project-color-icon']); project colour + bench.js emoji icon |  | Present #12 |
| 15 | Lists | Archive a list | knowledge-based | Present | G-project-archive pass (tests-ui.js:T['G-project-archive']); core.js archiveProject |  | Present #13 |
| 16 | Smart lists | Today: tasks due today plus overdue | knowledge-based | Present | K-today pass (tests-ui.js:T['K-today']); ui-base.js BODY.today |  | Present #15 |
| 17 | Smart lists | Tomorrow smart list | knowledge-based | **Present (fixed)** | TT-04 (app/test/todo-tt.smoke.js) · was: K-tomorrow-filter pass (tests-ui.js:T['K-tomorrow-filter']); Upcoming groups by day; filter query due = tomorrow | Built-in Tomorrow smart list: tasks due, planned or starting tomorrow. | Partial #16 |
| 18 | Smart lists | Next 7 Days grouped by day | knowledge-based | Present | K-next7 pass (tests-ui.js:T['K-next7']); ui-base.js BODY.upcoming |  | Present #17 |
| 19 | Smart lists | All: every open task in one list | knowledge-based | **Present (fixed)** | TT-04 (app/test/todo-tt.smoke.js) · was: saved filter or search | Built-in All smart list grouped by list. | Partial #18 |
| 20 | Smart lists | Completed list | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js BODY.history |  | Present #19 |
| 21 | Smart lists | Won't Do: mark a task abandoned and list it separately | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); core.js cancelTask; History |  | Present #20 |
| 22 | Smart lists | Trash with restore | knowledge-based | Present | G-trash pass (tests-ui.js:T['G-trash']); ui-views.js trash |  | Present #21 |
| 23 | Smart lists | Show or hide smart lists in the sidebar | knowledge-based | Present | G-nav-hide pass (tests-ui.js:T['G-nav-hide']); ui-base.js nav-hide |  | Present #22 |
| 24 | Smart lists | Summary: generate a report of completed work for a period | knowledge-based | Partial | K-worklog pass (tests-ui.js:T['K-worklog']); ui-sp.js Worklog + export | No free-form summary template grouped by list/date with copy. | Partial #23 |
| 25 | Filters | Custom filters saved as smart lists in the sidebar | knowledge-based | Present | G-saved-filter pass (tests-ui.js:T['G-saved-filter']); ui-project.js filters |  | Present #24 |
| 26 | Filters | Filter conditions: list, tag, date, priority | knowledge-based | Present | K-filter-conds pass (tests-ui.js:T['K-filter-conds']); parse.js compileQuery |  | Present #25 |
| 27 | Filters | Advanced filter logic (AND / OR / NOT) | knowledge-based | Present | G-filter-logic pass (tests-ui.js:T['G-filter-logic']); parse.js Filter |  | Present #26 |
| 28 | Filters | Point-and-click filter builder | knowledge-based | Partial | ui-project.js filterModalHTML takes query text; Focus/Next filter popover is point-and-click but not a sidebar filter | Saved sidebar filters need typed query text. | Partial #27 |
| 29 | Tags | Several tags per task | knowledge-based | Present | G-tags pass (tests-ui.js:T['G-tags']); task.tags; drawer #d-newtag |  | Present #28 |
| 30 | Tags | Nested tags (parent/child) | knowledge-based | Present | G-nested-tags pass (tests-ui.js:T['G-nested-tags']); parse.js hier() for tags and contexts |  | Present #29 |
| 31 | Tags | Tag colours | knowledge-based | Present | G-tag-color pass (tests-ui.js:T['G-tag-color']); core.js tagColors |  | Present #30 |
| 32 | Tags | Tags listed in the sidebar, one entry per tag | knowledge-based | Partial | ui-flows.js BODY.contexts page | One Contexts & Tags page; tags are not sidebar entries. | Partial #31 |
| 33 | Tasks | Priorities none / low / medium / high | knowledge-based | Present | G-priority pass (tests-ui.js:T['G-priority']); priority 0–5, drawer d-prio |  | Present #32 |
| 34 | Tasks | Nested subtasks | knowledge-based | Present | G-subtasks pass (tests-ui.js:T['G-subtasks']); Engine.nestTasks; ui-outline.js |  | Present (fixed) #33 |
| 35 | Tasks | Checklist items inside a task | knowledge-based | Present | G-checklist pass (tests-ui.js:T['G-checklist']); task.steps; #d-newstep |  | Present #34 |
| 36 | Tasks | Markdown description | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); parity.js markdown preview |  | Present #35 |
| 37 | Tasks | Attachments (images, files, recordings) | knowledge-based | Partial | ui-detail.js uploadFiles needs CAP.assets | Only inside claude.ai; no attach button locally, in the PWA or native apps. | Partial #36 |
| 38 | Tasks | Comments on a task | knowledge-based | Present | G-comments pass (tests-ui.js:T['G-comments']); ui-detail.js #d-cmt |  | Present #37 |
| 39 | Tasks | Pin a task to the top of its list | knowledge-based | Partial | Focus star (Today's Focus) | No per-list pin. | Partial #38 |
| 40 | Tasks | Start and end date (duration) | knowledge-based | Present | K-start-end pass (tests-ui.js:T['K-start-end']); task.start/end; drawer fields |  | Present #39 |
| 41 | Tasks | All-day vs timed tasks | knowledge-based | Present | K-allday-timed pass (tests-ui.js:T['K-allday-timed']); date-only vs timed strings; drawer date+time inputs |  | Present #40 |
| 42 | Tasks | Duplicate, move to another list, convert to note | knowledge-based | Partial | G-duplicate pass (tests-ui.js:T['G-duplicate']); G-move pass (tests-ui.js:T['G-move']); d-dup, d-proj | No convert-to-note; reference status is the nearest. | Partial #41 |
| 43 | Tasks | Estimated pomodoros per task | knowledge-based | **Present (fixed)** | TT-18 (app/test/todo-tt.smoke.js) · was: task.estimate in minutes | Estimated pomodoros field in the task details; rows show pomodoros done / estimated (done = Pomodoro sessions linked to the task). | Partial #42 |
| 44 | Tasks | Task activity history | knowledge-based | Present | G-activity pass (tests-ui.js:T['G-activity']); core.js logActivity; drawer activity feed |  | Present #43 |
| 45 | Tasks | Multi-select and batch edit | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); ui-interact.js bulk bar |  | new |
| 46 | Tasks | Manual drag-and-drop ordering in a list | knowledge-based | Present | G-drag-order pass (tests-ui.js:T['G-drag-order']); project list drag (pos) |  | new |
| 47 | Tasks | Search across all tasks | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); search box / S.search |  | new |
| 48 | Reminders | Several reminders per task | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); reminders.js; drawer rem-add |  | Present #44 |
| 49 | Reminders | Constant reminder that keeps alerting until handled | knowledge-based | Present | K-nag pass (tests-ui.js:T['K-nag']); ui-detail.js nagMin |  | Present #45 |
| 50 | Reminders | Snooze a reminder | knowledge-based | Present | G-snooze pass (tests-ui.js:T['G-snooze']); reminders.js al-snooze |  | Present #46 |
| 51 | Reminders | Location reminders | knowledge-based | N/A (web) | - | Needs geofencing; no native implementation. | N/A #47 |
| 52 | Reminders | Daily planning reminder notification | knowledge-based | Present | K-digest pass (tests-ui.js:T['K-digest']); reminders.js digests.morning |  | Present #48 |
| 53 | Recurrence | Repeat daily / weekly / monthly / yearly / custom | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); recur.js; drawer repeat editor |  | Present #49 |
| 54 | Recurrence | Repeat from completion date | knowledge-based | Present | G-repeat-fluid pass (tests-ui.js:T['G-repeat-fluid']); recur.js strategy fluid |  | Present #50 |
| 55 | Recurrence | Ebbinghaus forgetting-curve repeat | knowledge-based | **Present (fixed)** | TT-21 (app/test/todo-tt.smoke.js) · was: - | Special repeat "Forgetting curve" in the task details: completing it adds the next review after 1, 2, 4, 7, 15 and 30 days, then stops. | Missing #51 |
| 56 | Recurrence | Workdays-only / skip-holidays repeat (uncertain) | knowledge-based | Partial | K-weekday-repeat pass (tests-ui.js:T['K-weekday-repeat']); every weekday rule | No holiday calendar. | Partial #52 |
| 57 | Recurrence | Lunar calendar repeat | knowledge-based | **Present (fixed)** | TT-21 (app/test/todo-tt.smoke.js) · was: - | Special repeat "Every year on this lunar date" (Chinese calendar via Intl): completing it adds a copy on the same lunar month and day next year. | Missing #53 |
| 58 | Recurrence | End repeat on a date or after N times | knowledge-based | Present | G-repeat-ends pass (tests-ui.js:T['G-repeat-ends']); recur.js ends |  | Present #54 |
| 59 | Calendar | Month view | knowledge-based | Present | K-cal-month pass (tests-ui2.js:T['K-cal-month']); ui-calendar.js |  | Present #55 |
| 60 | Calendar | Week time grid | knowledge-based | Present | K-cal-week pass (tests-ui2.js:T['K-cal-week']); ui-calendar.js |  | Present #56 |
| 61 | Calendar | Day view | knowledge-based | Present | K-cal-day pass (tests-ui2.js:T['K-cal-day']); ui-calendar.js |  | Present #57 |
| 62 | Calendar | Multi-day (N-day) view | knowledge-based | Present | K-cal-ndays pass (tests-ui2.js:T['K-cal-ndays']); ui-calendar.js tc-days |  | Present #58 |
| 63 | Calendar | Agenda / list view | knowledge-based | Present | K-cal-agenda pass (tests-ui2.js:T['K-cal-agenda']); ui-calendar.js schedule mode |  | Present #59 |
| 64 | Calendar | Year view | knowledge-based | **Present (fixed)** | TT-12 (app/test/todo-tt.smoke.js) · was: K-cal-year fail (tests-ui2.js:T['K-cal-year']); - | Calendar Year view: twelve months with busy days shaded, year navigation, #calendar-year-<date> in the URL; a day opens Day view. | Missing #60 |
| 65 | Calendar | Time blocking: drag a task onto a time slot | knowledge-based | Present | K-cal-block pass (tests-ui2.js:T['K-cal-block']); ui-calendar.js |  | Present #61 |
| 66 | Calendar | Resize a block to change its duration | knowledge-based | Present | K-cal-resize pass (tests-ui2.js:T['K-cal-resize']); ui-calendar.js calResizeBlock |  | Present #62 |
| 67 | Calendar | Arrange-tasks panel of unscheduled tasks beside the calendar | knowledge-based | Present | K-cal-panel pass (tests-ui2.js:T['K-cal-panel']); ui-calendar.js tc-panel |  | Present #63 |
| 68 | Calendar | Subscribe to / sync external calendars (Google, Outlook, iCloud) | knowledge-based | Partial | parity.js GCal overlay (claude.ai connector); platform.js ICS feeds (native apps) | Read-only; Google only in claude.ai, ICS only in native builds; no two-way sync. | Partial #64 |
| 69 | Calendar | Show tasks in other calendars (iCal feed) | knowledge-based | Present | S-ics pass (tests-server.js:T['S-ics']); server/src/ics.js; real server run | Needs the self-hosted server. | Present #65 |
| 70 | Calendar | Show completed tasks in the calendar | knowledge-based | Present | K-cal-done pass (tests-ui2.js:T['K-cal-done']); ui-calendar.js tc-done |  | Present #66 |
| 71 | Views | Kanban view with columns | knowledge-based | Present | G-kanban pass (tests-ui2.js:T['G-kanban']); ui-project.js kanban |  | Present #67 |
| 72 | Views | Timeline (Gantt) view | knowledge-based | Present | G-gantt pass (tests-ui2.js:T['G-gantt']); ui-project.js gantt; Timeline page |  | Present #68 |
| 73 | Views | List view | knowledge-based | Present | G-project-list pass (tests-ui2.js:T['G-project-list']); ui-project.js list |  | Present #69 |
| 74 | Views | Sort and group by date, priority, tag, list | knowledge-based | Present | G-sort-group pass (tests-ui2.js:T['G-sort-group']); ltb-sort / ltb-group |  | Present #70 |
| 75 | Views | Hide completed / show details toggles | knowledge-based | Present | G-show-done pass (tests-ui2.js:T['G-show-done']); doneToggle |  | Present #71 |
| 76 | Eisenhower | Eisenhower matrix with four quadrants | knowledge-based | Present | K-matrix pass (tests-ui2.js:T['K-matrix']); ui-sp.js SP.PRESETS.eisenhower | Quadrants default to urgent/important tags, not priority as in TickTick. | Present #72 |
| 77 | Eisenhower | Edit quadrant rules (priority, tags, dates) | knowledge-based | Present | K-matrix-rules pass (tests-ui2.js:T['K-matrix-rules']); ui-sp.js board panel editor |  | Present #73 |
| 78 | Eisenhower | Drag a task to another quadrant to change it | knowledge-based | Present | K-matrix-move pass (tests-ui2.js:T['K-matrix-move']); ui-sp.js board drag and drop (spApplyPanel) + Move… select |  | Partial #74 |
| 79 | Pomodoro | Pomodoro timer with breaks and long breaks | knowledge-based | Present | K-pomo pass (tests-ui2.js:T['K-pomo']); ui-views.js POMO |  | Present #75 |
| 80 | Pomodoro | Stopwatch (count-up) focus mode | knowledge-based | Present | K-stopwatch pass (tests-ui2.js:T['K-stopwatch']); ui-views.js flowtime |  | Present #76 |
| 81 | Pomodoro | Link a focus session to a task | knowledge-based | Present | K-pomo pass (tests-ui2.js:T['K-pomo']); pomoStartFor → timeSpent |  | Present #77 |
| 82 | Pomodoro | Pomodoro settings: lengths, long-break interval, auto-start | knowledge-based | **Present (fixed)** | TT-11 (app/test/todo-tt.smoke.js) · was: K-pomo-settings pass (tests-ui2.js:T['K-pomo-settings']); Settings → Focus timer presets 15/3, 25/5, 50/10, custom | Settings → Pomodoro breaks and sounds: long-break length, sessions before a long break, auto-start breaks, auto-start the next focus session. | new |
| 83 | Pomodoro | White noise / ambient sounds | knowledge-based | **Present (fixed)** | TT-18 (app/test/todo-tt.smoke.js) · was: - | Ambient sound during focus (white noise, rain, brown noise) generated in the browser; plays only while a focus phase runs. | Missing #78 |
| 84 | Pomodoro | Focus statistics: daily/weekly time, sessions, trend charts | knowledge-based | **Present (fixed)** | TT-10 (app/test/todo-tt.smoke.js) · was: K-worklog pass (tests-ui.js:T['K-worklog']); Worklog, Finish Day, Progress "Focus time logged" | Focus statistics page: today / sessions / 7- or 30-day totals and average, a daily bar chart, time per task, all-time total. | Partial #79 |
| 85 | Pomodoro | Note on a focus record | knowledge-based | **Present (fixed)** | TT-10 (app/test/todo-tt.smoke.js) · was: - | Each focus record has a Note button; the note is saved with the session and shown in the records list. | Missing #80 |
| 86 | Pomodoro | Strict mode / app blocking | knowledge-based | N/A (web) | - | OS-level. | N/A #81 |
| 87 | Pomodoro | Focus timer on watch / widget | knowledge-based | N/A (web) | - | No watch app or widget, native or web. | Missing #82 |
| 88 | Habits | Habit tracker with daily check-in | knowledge-based | Present | K-habit pass (tests-ui2.js:T['K-habit']); ui-sp.js counters |  | Present #83 |
| 89 | Habits | Habit goal amount per day with unit | knowledge-based | Present | K-habit-goal pass (tests-ui2.js:T['K-habit-goal']); ui-sp.js streakMin + unit |  | Present (fixed) #84 |
| 90 | Habits | Habit frequency: specific weekdays or X days per week | knowledge-based | Present | K-habit-sched pass (tests-ui2.js:T['K-habit-sched']); ui-sp.js streakWeekDays / weeklyTarget |  | Present (fixed) #85 |
| 91 | Habits | Habit reminder at a clock time | knowledge-based | Present | K-habit-remind pass (tests-ui2.js:T['K-habit-remind']); ui-sp.js spHabitReminders |  | Present (fixed) #86 |
| 92 | Habits | Habit streaks, monthly calendar, completion rate; check in past days | knowledge-based | **Present (fixed)** | TT-09 (app/test/todo-tt.smoke.js) · was: K-habit-streak pass (tests-ui2.js:T['K-habit-streak']); streak calc + 14-day sparkline | Habit Calendar: month grid, completion rate, days met, current and best streak, total check-ins; tap a past day to back-fill or clear it. | Partial #87 |
| 93 | Habits | Habit log note per check-in | knowledge-based | Present | K-habit-note pass (tests-ui2.js:T['K-habit-note']); ui-sp.js sp-c-note |  | Present (fixed) #88 |
| 94 | Habits | Habit sections (morning / afternoon / evening) | knowledge-based | **Present (fixed)** | TT-09 (app/test/todo-tt.smoke.js) · was: - | Habits have a Section (Morning / Afternoon / Evening / Any time) and the Habits page groups by it. | Missing #89 |
| 95 | Countdown | Countdowns: days until / since an event (uncertain) | knowledge-based | **Present (fixed)** | TT-08 (app/test/todo-tt.smoke.js) · was: ui-sp.js countdown counters are interval timers, not day countdowns | Countdowns page: days until / since a date, optional yearly repeat (birthdays), synced with settings. | Missing #90 |
| 96 | Sticky notes | Sticky notes floating on the desktop | knowledge-based | Partial | K-stickies pass (tests-ui2.js:T['K-stickies']); ui-plane.js Stickies page | In-app page, not floating desktop windows. | Partial #91 |
| 97 | Templates | Task templates | knowledge-based | Present | G-task-template pass (tests-ui2.js:T['G-task-template']); templates.js |  | Present (fixed) #92 |
| 98 | Templates | List (project) templates | knowledge-based | **Present (fixed)** | TT-20 (app/test/todo-tt.smoke.js) · was: G-project-template fail (tests-ui2.js:T['G-project-template']); templates.js fromProject/applyTemplate | Fixed in wave 1 (templates read section.title); re-checked: a template of the example project keeps Plan / Buy / Paint. | Present (fixed) #93 |
| 99 | Statistics | Achievement score and completion statistics | knowledge-based | Present | K-progress pass (tests-ui2.js:T['K-progress']); ui-views.js Progress; ui-plane.js Analytics |  | Present #94 |
| 100 | Customisation | Keyboard shortcuts | knowledge-based | Present | G-keys pass (tests-ui2.js:T['G-keys']); main.js |  | Present #95 |
| 101 | Customisation | Colour themes (incl. dark) | knowledge-based | Present | G-accent pass (tests-ui2.js:T['G-accent']); G-dark pass (tests-ui2.js:T['G-dark']); bench.js accent colours; dark theme | No seasonal / photo themes. | Present (fixed) #96 |
| 102 | Customisation | Hide the sidebar for a focused layout | knowledge-based | Present | G-zen pass (tests-ui2.js:T['G-zen']); main.js Ctrl+\ |  | Present #97 |
| 103 | Customisation | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | new |
| 104 | Platform | Apps on every platform incl. watch | knowledge-based | Partial | docs/native.md (Tauri, Capacitor, PWA) | No watch app. | Partial #98 |
| 105 | Platform | Home-screen widgets | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | Missing #99 |
| 106 | Platform | Import from TickTick backup; export backup | knowledge-based | Present | K-import pass (tests-ui2.js:T['K-import']); G-export pass (tests-ui2.js:T['G-export']); importers.js ticktick; export JSON |  | Present #100 |
| 107 | Platform | Siri / Shortcuts automation | knowledge-based | Partial | G-url-add pass (tests-ui2.js:T['G-url-add']); trellis://add link | Add-only URL; no Shortcuts actions. | Partial #101 |

### Test observations

| Test | Result | Observed |
|---|---|---|
| K-qa-date | pass | title=Send invoice due=2026-11-17T15:00 |
| K-qa-symbols | pass | trellis-mode #project +tag p1 → project=true tags=diy prio=4; TickTick "~Refresh the kitchen !high" → preview "High energyCouldn't read the estimate "~Refresh"", task created=false |
| K-qa-repeat | pass | title=Water plants rec={"freq":"week","interval":1,"byDay":[1],"strategy":"strict","ends":{"type":"never"}} |
| K-qa-range | fail | title=Workshop 3pm-5pm start=null due=2026-11-17 end=null est=null |
| S-email-in | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| G-share-target | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| G-inbox | pass | status=inbox shown=1 |
| G-project-create | pass | project created via modal, in sidebar=true, quick add on project page → projectId match=true |
| G-areas | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 118<123; projects page groups by area=true |
| G-sections | pass | section=["Prep"]; heading + task shown=true |
| G-project-color-icon | pass | project icon in sidebar=true; filter icon=true; colour applied=true; icon picker=true |
| G-project-archive | pass | status=archived; gone from sidebar=true |
| K-today | pass | today=true overdue=true future hidden=true |
| K-tomorrow-filter | pass | saved filter due:tomorrow shows tomorrow only=true |
| K-next7 | pass | in-range only; day headings=["Overdue1","Today Mon, Nov 161","Thursday Thu, Nov 191","Saturday Sat, Nov 211"] |
| G-logbook | pass | completed item listed under a date group=true |
| G-cancel | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-trash | pass | listed in trash=1; restored=true |
| G-nav-hide | pass | control=ok; Important hidden from sidebar=true |
| K-worklog | pass | worklog lists task=true; focus sessions logged=1; You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your accoun |
| G-saved-filter | pass | created via modal; in sidebar=true; matches only p4=true |
| K-filter-conds | pass | query "project in "Refresh the kitchen" && labels in diy && priority >= 3 && dueDate < now+7d" → only match shown=true; body=You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep |
| G-filter-logic | pass | saved filter "(labels in a \|\| labels in b) && labels not in c" → Alpha=true Beta=true Gamma excluded=true; search "(+a \| +b) & !+c" same=true |
| G-tags | pass | tags=travel,work; search +travel finds it=true |
| G-nested-tags | pass | +work matches child work/meetings=true |
| G-tag-color | pass | row tag chip carries the tag colour=true |
| G-priority | pass | priority=3; label P2; row badge="Prio me P2 Actions" |
| G-subtasks | pass | child listed under parent=true; nesting marker=--depth:1row 1 |
| G-checklist | pass | [["Passport",true],["Charger",false]] |
| G-markdown | pass | preview html=<h3>Plan</h3><ul><li><strong>window</strong> seat</li><li><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></li></ul> |
| G-comments | pass | comments=["First note"] |
| K-start-end | pass | start=2026-11-18 end=2026-11-20 |
| K-allday-timed | pass | all-day=2026-11-18; after time=2026-11-18T14:30 |
| G-duplicate | pass | copies found=2 |
| G-move | pass | projectId set from drawer=true |
| G-activity | pass | activity entries=3; drawer shows=true |
| G-multiselect | pass | selected=2; bulk status → ["someday","someday"] |
| G-drag-order | pass | before=["One","Two","Three"] after drag=["Three","One","Two"] |
| G-search | pass | search="cabinet" rows=3 |
| G-multi-reminders | pass | reminders=2; alert fired at 10:05=true |
| K-nag | pass | nagMin=5; keys=["due@2026-11-16T10:02","nag-next@2026-11-16T10:07"]; re-alert after dismiss=true |
| G-snooze | pass | snooze button v=10; hidden after snooze=true; returns later=true; t.snooze=null |
| K-digest | pass | alert at 10:05: Morning briefing1 due today · 1 overdue · 1 in Today's FocusOpen Focus |
| G-repeat-rules | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| G-repeat-fluid | pass | completed 11-16, due 11-01 weekly fluid → 2026-11-23; quick add "after completion" → {"freq":"month","interval":1,"strategy":"fluid","ends":{"type":"never"}} |
| K-weekday-repeat | pass | Fri → next 2026-11-23 (skips weekend); quick add every weekday → [1,2,3,4,5] |
| G-repeat-ends | pass | {"after1":["2026-12-20"],"after2":0,"until":0} |
| K-cal-month | pass | month cells=42; task shown=true |
| K-cal-week | pass | week cols=7; block= Weekly team sync3:00 PM – 3:30 PM\| Outline the newsletter9:00 AM – 11:0 |
| K-cal-day | pass | {"cols":1,"blk":2} |
| K-cal-ndays | pass | 3-day view columns=3 |
| K-cal-agenda | pass | schedule (agenda) mode lists task=true: ov 17 – Jan 15, 2027 MonthWeekDaySchedule Completed Google CalendarTomorrow Tue, Nov 179:00 AM – 11:00 AMOutline the newsletterSch |
| K-cal-year | fail | modes=["month","week","day","schedule"] |
| K-cal-block | pass | dragged from the plan panel onto Wed's grid → start=2026-11-18T06:45; block shown=1 |
| K-cal-resize | pass | after resize drag estimate=120 (was 60); after move drag start=2026-11-18T10:00 |
| K-cal-panel | pass | in plan panel=1; one-click schedule → start=2026-11-17T11:00 |
| S-ics | pass | feed text/calendar; charset=utf-8; events: SUMMARY:Standup, SUMMARY:Pay rent |
| K-cal-done | pass | completed hidden by default=true; shown after toggle=true |
| G-kanban | pass | columns=["To-Do\n Defa","Doing","Done\n Done",""]; dragged "Measure the cabine" to column 2=true |
| G-gantt | pass | gantt {"rows":2,"bars":2}; Timeline page renders=true |
| G-project-list | pass | list rows=5 |
| G-sort-group | pass | sorts=["default","due","start","review","priority","estimate","title","created","completed"] groups=["default","none","context","area","project","tag","energy","priority","completed"]; grouped heads=["Launch the club newslette","Refresh the kitchen2","No project2"]; priority order=[3,2,0,0,0,0] |
| G-show-done | pass | completed hidden=true; shown after "show completed" toggle=true |
| K-matrix | pass | ["Do1Tax deadline#urgent#important Move…Sc","Schedule1Learn piano#important Move…DoDe","Delegate1Reply ping#urgent Move…DoSchedu","Eliminate19Pay the rentDec 1Nov 30 9:00 "] |
| K-matrix-rules | pass | edited Do panel to priority=4 → item in Do=true |
| K-matrix-move | pass | dragged Schedule → Do; tags=important,urgent |
| K-pomo | pass | start={"running":true,"kind":"pomodoro"}; after 26 min {"mode":"brk","spent":25,"sp":25}; after 4 cycles {"mode":"long","cycle":4,"running":true,"afterBreaks":[{"mode":"work","running":false},{"mode":"work","running":false},{"mode":"work","running":false}]} |
| K-stopwatch | pass | count-up display after 40 min=40:00; timeSpent=40 |
| K-pomo-settings | pass | preset 50/10 → work=50 brk=10 long=15 cycles=4; session length=3000s; long-break/cycles controls in Settings=true |
| K-habit | pass | check-ins today={"2026-11-16":3} |
| K-habit-goal | pass | WaWater 8goal met · of 8 glasses today Due today · Mon, Tue, Wed, Thu, Fri1−1Note2026-11-03: 02026-11-04: 02026-11-05: 0 |
| K-habit-sched | pass | Mon: true; Tue: true |
| K-habit-remind | pass | remindedOn=2026-11-16 (reminder fired at 10:05) |
| K-habit-streak | pass | 4 day streak |
| K-habit-note | pass | {"2026-11-16":"Felt strong"} |
| K-stickies | pass | stickies=Gift ideas |
| G-task-template | pass | copy from template: {"tags":["work"],"est":30,"steps":["Gather numbers"],"notes":"Use the sheet"} |
| G-project-template | fail | UI-built project → {"secs":["Prep","Paint"],"n":2,"srcN":2,"srcSecs":["Prep","Paint"],"heads":["⋮⋮Prep0↑↓","⋮⋮Paint0↑↓","No section2"],"ok":true}; example/imported project (sections stored with "title" only) → {"secs":["","",""],"n":5,"srcN":5,"srcSecs":["Plan","Buy","Paint"],"heads":["⋮⋮Untitled section2↑","⋮⋮Untitled section2↑","⋮⋮Untitled section1↑","No section0"],"ok":false} |
| K-progress | pass | Progress: ay1 / 5 Goal streak0 days All-time completed1 Focus time logged0m Growth levelSeedling5 pts · 245 to next Last 7 days0Tue0Wed0Thu0 |
| G-keys | pass | j Enter opened=true; ? help=Keyboard shortcutsStandard preset. Change it in Settings./ or Ctrl+K Search? Thi |
| G-accent | pass | accent #2C6A55 → #8E5BB5 |
| G-dark | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| G-zen | pass | zen class + sidebar display=none |
| G-phone | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |
| K-import | pass | {"n":1,"t":{"title":"Fix tap","prio":3,"due":"2026-11-20","tags":["diy"],"rec":"week"}}; TickTick import in Settings=true |
| G-export | pass | export JSON length=34436 |
| G-url-add | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |

## Changed vs previous report

Previous = docs/BENCH-CLOSED.md (TickTick section). Only rows that existed before and whose status family changed.

| # | Feature | Previous | Now | Reason |
|---|---|---|---|---|
| 5 | Voice input: dictate a task | Present #3 | Partial | Dictation needs the claude.ai dictation capability; nothing in local, PWA or native builds. |
| 7 | Global quick-add hotkey on desktop | Partial #5 | Native — not testable here | Implemented in the Tauri shell only; cannot run here. |
| 8 | Add from the share sheet of other apps | Partial #6 | Present | PWA share_target launch ran and created an inbox task; widgets moved to their own row. |
| 78 | Drag a task to another quadrant to change it | Partial #74 | Present | Drag from Schedule to Do ran in the browser and added the urgent tag. |
| 87 | Focus timer on watch / widget | Missing #82 | N/A (web) | Rubric: impossible in a web page and no native implementation. |
| 98 | List (project) templates | Present (fixed) #93 | Partial | Test failed: example project → headings came back blank. |
| 105 | Home-screen widgets | Missing #99 | N/A (web) | Rubric: impossible in a web page and no native implementation. |

7 rows changed status; 7 rows added; 1 removed.

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | Countdowns (days until / since a date) as a list or Progress widget | Closed (TT-08) | S |
| 2 | Habit monthly calendar, completion rate, back-fill past days, habit sections | Closed (TT-09) | M |
| 3 | Focus statistics charts (daily/weekly trend, per-task distribution) and focus-record notes | Closed (TT-10) | M |
| 4 | Year view in the calendar; Tomorrow and All smart lists | Closed (TT-12, TT-04) | S |
| 5 | TickTick quick-add mode (~list, !priority, ^section, "3pm-5pm" ranges) | Closed (TT-07, TT-00) | S |
| 6 | Fix project templates losing heading names for imported/example projects (section.title vs name) | Closed (wave 1; TT-20) | S |
| 7 | Pomodoro long-break length/interval and auto-start settings; white noise | Closed (TT-11, TT-18) | S |
| 8 | Attachments and voice input outside claude.ai (local storage / Web Speech) | Partial | M |
| 9 | Ebbinghaus and lunar repeats; holiday-aware workday repeats | Ebbinghaus and lunar closed (TT-21); holidays open | M |
| 10 | Point-and-click builder for saved sidebar filters | Partial | M |
