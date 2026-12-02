TickTick: Coverage 96.6% (incl. partial 98.3%), rows 124, Present 115, Partial 4, Missing 0, Different 0, N/A 4, Native 1; bugs 3

# Trellis vs TickTick — full benchmark, round 10

- **Tool:** TickTick (closed source)
- **Source basis:** knowledge-based. Outside documentation could not be fetched from this container (outbound hosts blocked), so the checklist comes from the round-9 report and my own knowledge of TickTick as of 2025–2026; rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-12-01
- **Trellis commit:** `19884b22` (frozen copy in `fullbench/r10/ticktick-todoist/trellis`, no .git; app/vendor included; PWA built from it with `node scripts/build-web.js pwa`).
- **Auditor:** independent, round 10. Previous report and builder claims (`docs/benchmarks/FULL-TICKTICK.md`) used only as a starting checklist; every status below comes from my own tests.
- **Method:** RUBRIC.md + R10-BRIEF.md. Playwright Chromium on the frozen copy (file:// local mode, locale en-US, 1280×860; 400×860 dark for layout rows; clock pinned to 2026-11-16 10:00 except real-time server/sync tests). CDN libraries were served from the copy's app/vendor through request routing (the container blocks the CDNs). TickTick-syntax tests set quickAddMode "ticktick"; look rows choose the look through Settings → Appearance like a user. Server rows ran against the copy's real server (`node src/server.js`, PWA served at /) with my own fakes: SMTP sink, webhook / Slack catch server, an HTTPS Web Push service (self-signed CA; VAPID checked, aes128gcm payload decrypted with my own RFC 8291 code), a Microsoft Graph calendar fake, an iCal feed and an OpenAI-compatible AI fake. Lazy modules were not preloaded except where a test says so (first use loaded them). Any page error fails a test.
- **Tests:** folder `fullbench/r10/ticktick-todoist/`: single runner `run.js` (`NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]`), shared harness `lib.js`, server fakes `srv.js`, test files `tests-*.js`, mapping `rows.js`, report generator `gen.js`. Results: `results-ticktick.json` (row → status + each test pass/fail + message) and `results-all.json` (every test).

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 124 | 115 | 4 | 0 | 0 | 4 | 1 | 119 | **96.6%** | **98.3%** |

Round 9 (b99e899, other auditor): 124 rows, Present 115, Partial 4, Missing 0, Different 0, N/A 4, Native 1 → 96.6% (98.3% incl. partial).

Coverage = Present ÷ (rows − N/A − Native). Incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture | 10 | 9 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Lists | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Smart lists | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tags | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 7 | 6 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Recurrence | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Calendar | 14 | 13 | 1 | 0 | 0 | 0 | 0 | 92.9% | 96.4% |
| Views | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Eisenhower | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Pomodoro | 10 | 8 | 0 | 0 | 0 | 2 | 0 | 100.0% | 100.0% |
| Habits | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Countdown | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Sticky notes | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0.0% | 50.0% |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Statistics | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Customisation | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 5 | 2 | 2 | 0 | 0 | 1 | 0 | 50.0% | 75.0% |

## Checklist completeness

Re-checked against TickTick's personal-use features (lists, smart lists, filters, tags, tasks, reminders, repeats, calendar, views, Eisenhower, Pomodoro, habits, countdowns, sticky notes, templates, statistics, look, platform). No rows added or removed: the 124 round-9 rows still cover the product; I found no new personal-use TickTick feature missing from the list. Row wording is my own.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → result, file:test) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Capture | Quick add reads dates and times typed in the title ("tomorrow 3pm") and removes them | knowledge-based | Present | A-tt-date pass (tests-a-capture.js:T['A-tt-date']) |  |
| 2 | Capture | Quick-add symbols: #tag, ~list, !priority, ^section fill fields while typing | knowledge-based | Present | A-tt-symbols pass (tests-a-capture.js:T['A-tt-symbols']) |  |
| 3 | Capture | Natural-language repeat in quick add ("every Monday", "daily") | knowledge-based | Present | A-tt-repeat pass (tests-a-capture.js:T['A-tt-repeat']) |  |
| 4 | Capture | Time range in quick add sets start and end ("3pm-5pm") (uncertain) | knowledge-based | Present | A-tt-range pass (tests-a-capture.js:T['A-tt-range']) | TickTick syntax only. |
| 5 | Capture | Voice input: dictate a task | knowledge-based | Present | A-voice pass (tests-a-capture.js:T['A-voice']) | Needs the Web Speech API (Chromium, Safari); tested with a fake recogniser. |
| 6 | Capture | Email tasks to a personal address | knowledge-based | Present | G-email-in pass (tests-g-server.js:T['G-email-in']) | Needs the self-hosted sync server. |
| 7 | Capture | Global quick-add hotkey on desktop | knowledge-based | Native — not testable here | — | PWA: no (no global-shortcut API for installed web apps). |
| 8 | Capture | Add from the share sheet of other apps | knowledge-based | Present | G-share-target pass (tests-g-server.js:T['G-share-target']) | Installed web app (manifest share_target, text/URL only, no files) or native shells. |
| 9 | Lists | Inbox is the default list for new tasks | knowledge-based | Present | B-inbox-default pass (tests-b-lists.js:T['B-inbox-default']) |  |
| 10 | Lists | Custom task lists | knowledge-based | Present | B-create-project pass (tests-b-lists.js:T['B-create-project']) |  |
| 11 | Lists | Folders group lists in the sidebar | knowledge-based | Present | B-areas-folders pass (tests-b-lists.js:T['B-areas-folders']) |  |
| 12 | Lists | Note lists (lists of notes instead of tasks) | knowledge-based | Present | B-note-list pass (tests-b-lists.js:T['B-note-list']) |  |
| 13 | Lists | Sections inside a list | knowledge-based | Present | B-sections pass (tests-b-lists.js:T['B-sections']) |  |
| 14 | Lists | List colour and icon | knowledge-based | Present | B-color-icon pass (tests-b-lists.js:T['B-color-icon']) |  |
| 15 | Lists | Archive a list | knowledge-based | Present | B-archive-list pass (tests-b-lists.js:T['B-archive-list']) |  |
| 16 | Smart lists | Today: due today plus overdue | knowledge-based | Present | B-today pass (tests-b-lists.js:T['B-today']) |  |
| 17 | Smart lists | Tomorrow smart list | knowledge-based | Present | B-tomorrow pass (tests-b-lists.js:T['B-tomorrow']) |  |
| 18 | Smart lists | Next 7 Days grouped by day | knowledge-based | Present | B-next7 pass (tests-b-lists.js:T['B-next7']) |  |
| 19 | Smart lists | All: every open task in one list | knowledge-based | Present | B-all pass (tests-b-lists.js:T['B-all']) |  |
| 20 | Smart lists | Completed list | knowledge-based | Present | B-completed pass (tests-b-lists.js:T['B-completed']) |  |
| 21 | Smart lists | Won't Do: mark a task abandoned and list it separately | knowledge-based | Present | B-wontdo pass (tests-b-lists.js:T['B-wontdo']) | Called "Cancel task"; listed under History → Archived. |
| 22 | Smart lists | Trash with restore | knowledge-based | Present | B-trash pass (tests-b-lists.js:T['B-trash']) |  |
| 23 | Smart lists | Show or hide smart lists in the sidebar | knowledge-based | Present | B-navhide pass (tests-b-lists.js:T['B-navhide']) |  |
| 24 | Smart lists | Summary: a report of completed work for a period | knowledge-based | Present | B-summary pass (tests-b-lists.js:T['B-summary']) |  |
| 25 | Filters | Custom filters saved as sidebar smart lists | knowledge-based | Present | B-tt-filter-save pass (tests-b-lists.js:T['B-tt-filter-save']) |  |
| 26 | Filters | Filter conditions: list, tag, date, priority | knowledge-based | Present | B-tt-filter-conds pass (tests-b-lists.js:T['B-tt-filter-conds']) |  |
| 27 | Filters | Advanced filter logic (AND / OR / NOT) | knowledge-based | Present | B-tt-filter-logic pass (tests-b-lists.js:T['B-tt-filter-logic']) |  |
| 28 | Filters | Point-and-click filter builder | knowledge-based | Present | B-tt-filter-builder pass (tests-b-lists.js:T['B-tt-filter-builder']) |  |
| 29 | Tags | Several tags per task | knowledge-based | Present | B-multi-tags pass (tests-b-lists.js:T['B-multi-tags']) |  |
| 30 | Tags | Nested tags (parent/child) | knowledge-based | Present | B-nested-tags pass (tests-b-lists.js:T['B-nested-tags']) | "#work" matches work/meetings; the Vikunja-style "labels in work" does not. |
| 31 | Tags | Tag colours | knowledge-based | Present | B-tag-color pass (tests-b-lists.js:T['B-tag-color']) |  |
| 32 | Tags | Tags listed in the sidebar, one entry per tag | knowledge-based | Present | B-tags-sidebar pass (tests-b-lists.js:T['B-tags-sidebar']) |  |
| 33 | Tasks | Priorities none / low / medium / high | knowledge-based | Present | C-prio4 pass (tests-c-tasks.js:T['C-prio4']) |  |
| 34 | Tasks | Nested subtasks | knowledge-based | Present | C-subtasks pass (tests-c-tasks.js:T['C-subtasks']) |  |
| 35 | Tasks | Checklist items inside a task | knowledge-based | Present | C-checklist pass (tests-c-tasks.js:T['C-checklist']) |  |
| 36 | Tasks | Markdown description | knowledge-based | Present | C-markdown pass (tests-c-tasks.js:T['C-markdown']) |  |
| 37 | Tasks | Attachments (images, files, recordings) | knowledge-based | Present | C-attach pass (tests-c-tasks.js:T['C-attach']); K-voice-note-comment pass (tests-k-misc.js:T['K-voice-note-comment']) | Files over 5 MB reach other devices only through a Trellis Sync server. |
| 38 | Tasks | Comments on a task | knowledge-based | Present | C-comments pass (tests-c-tasks.js:T['C-comments']) |  |
| 39 | Tasks | Pin a task to the top of its list | knowledge-based | Present | C-pin pass (tests-c-tasks.js:T['C-pin']) |  |
| 40 | Tasks | Start and end date (duration) | knowledge-based | Present | C-start-end pass (tests-c-tasks.js:T['C-start-end']) |  |
| 41 | Tasks | All-day vs timed tasks | knowledge-based | Present | C-allday-timed pass (tests-c-tasks.js:T['C-allday-timed']) |  |
| 42 | Tasks | Duplicate, move to another list, convert to note | knowledge-based | Present | C-dup-move-note pass (tests-c-tasks.js:T['C-dup-move-note']) |  |
| 43 | Tasks | Estimated pomodoros per task | knowledge-based | Present | C-pomos pass (tests-c-tasks.js:T['C-pomos']) |  |
| 44 | Tasks | Task activity history | knowledge-based | Present | C-activity pass (tests-c-tasks.js:T['C-activity']) |  |
| 45 | Tasks | Multi-select and batch edit | knowledge-based | Present | C-multiselect pass (tests-c-tasks.js:T['C-multiselect']) |  |
| 46 | Tasks | Manual drag-and-drop ordering in a list | knowledge-based | Present | C-drag-order pass (tests-c-tasks.js:T['C-drag-order']) |  |
| 47 | Tasks | Search across all tasks | knowledge-based | Present | C-search pass (tests-c-tasks.js:T['C-search']) |  |
| 48 | Reminders | Several reminders per task | knowledge-based | Present | D-multi-rem pass (tests-d-time.js:T['D-multi-rem']) |  |
| 49 | Reminders | Constant reminder that keeps alerting until handled | knowledge-based | Present | D-nag pass (tests-d-time.js:T['D-nag']) |  |
| 50 | Reminders | Snooze a reminder | knowledge-based | Present | D-snooze pass (tests-d-time.js:T['D-snooze']) |  |
| 51 | Reminders | Location reminders | knowledge-based | N/A (web) | — | Needs geofencing; no native implementation. PWA: no (no background geolocation or geofencing for web apps). |
| 52 | Reminders | Daily planning reminder notification | knowledge-based | Present | D-digest pass (tests-d-time.js:T['D-digest']) |  |
| 53 | Recurrence | Repeat daily / weekly / monthly / yearly / custom | knowledge-based | Present | D-repeat-basic pass (tests-d-time.js:T['D-repeat-basic']) |  |
| 54 | Recurrence | Repeat from the completion date | knowledge-based | Present | D-repeat-completion pass (tests-d-time.js:T['D-repeat-completion']) |  |
| 55 | Recurrence | Ebbinghaus forgetting-curve repeat | knowledge-based | Present | D-ebbinghaus pass (tests-d-time.js:T['D-ebbinghaus']) | Gaps count from the completion day. |
| 56 | Recurrence | Workdays-only / skip-holidays repeat (uncertain) | knowledge-based | Present | D-workdays-holidays pass (tests-d-time.js:T['D-workdays-holidays']) |  |
| 57 | Recurrence | Lunar calendar repeat | knowledge-based | Present | D-lunar pass (tests-d-time.js:T['D-lunar']) |  |
| 58 | Recurrence | End repeat on a date or after N times | knowledge-based | Present | D-end-repeat pass (tests-d-time.js:T['D-end-repeat']) |  |
| 59 | Calendar | Month view | knowledge-based | Present | D-cal-month pass (tests-d-time.js:T['D-cal-month']) |  |
| 60 | Calendar | Week time grid | knowledge-based | Present | D-cal-week pass (tests-d-time.js:T['D-cal-week']) |  |
| 61 | Calendar | Day view | knowledge-based | Present | D-cal-day pass (tests-d-time.js:T['D-cal-day']) |  |
| 62 | Calendar | Multi-day (N-day) view | knowledge-based | Present | D-cal-nday pass (tests-d-time.js:T['D-cal-nday']) |  |
| 63 | Calendar | Agenda / list view | knowledge-based | Present | D-cal-agenda pass (tests-d-time.js:T['D-cal-agenda']) |  |
| 64 | Calendar | Year view | knowledge-based | Present | D-cal-year pass (tests-d-time.js:T['D-cal-year']) |  |
| 65 | Calendar | Time blocking: drag a task onto a time slot | knowledge-based | Present | D-cal-timeblock pass (tests-d-time.js:T['D-cal-timeblock']) |  |
| 66 | Calendar | Resize a block to change its duration | knowledge-based | Present | D-cal-resize pass (tests-d-time.js:T['D-cal-resize']) |  |
| 67 | Calendar | Panel of unscheduled tasks beside the calendar | knowledge-based | Present | D-cal-arrange pass (tests-d-time.js:T['D-cal-arrange']) |  |
| 68 | Calendar | Subscribe to / sync external calendars (Google, Outlook, iCloud) | knowledge-based | Partial | D-cal-ics pass (tests-d-time.js:T['D-cal-ics']); D-cal-ics-reload pass (tests-d-time.js:T['D-cal-ics-reload']); J-ics-url pass (tests-j-graph.js:T['J-ics-url']); J-outlook-2way pass (tests-j-graph.js:T['J-outlook-2way']) | .ics files and iCal URLs (incl. Google / iCloud secret addresses) show and survive a reload; Outlook two-way through Microsoft Graph. Google two-way only through the claude.ai connector; a no-CORS feed in the plain web page needs the sync server. |
| 69 | Calendar | Show tasks in other calendars (iCal feed) | knowledge-based | Present | G-ical-feed pass (tests-g-server.js:T['G-ical-feed']) | Needs the self-hosted server. |
| 70 | Calendar | Show completed tasks in the calendar | knowledge-based | Present | D-cal-completed pass (tests-d-time.js:T['D-cal-completed']) |  |
| 71 | Views | Kanban view with columns | knowledge-based | Present | F-kanban pass (tests-f-views.js:T['F-kanban']) |  |
| 72 | Views | Timeline (Gantt) view | knowledge-based | Present | F-timeline pass (tests-f-views.js:T['F-timeline']) |  |
| 73 | Views | List view | knowledge-based | Present | F-td-switch-layouts pass (tests-f-views.js:T['F-td-switch-layouts']) |  |
| 74 | Views | Sort and group by date, priority, tag, list | knowledge-based | Present | F-sort-group pass (tests-f-views.js:T['F-sort-group']) |  |
| 75 | Views | Hide completed / show details toggles | knowledge-based | Present | F-hide-done-details pass (tests-f-views.js:T['F-hide-done-details']) |  |
| 76 | Eisenhower | Eisenhower matrix with four quadrants | knowledge-based | Present | F-eisenhower pass (tests-f-views.js:T['F-eisenhower']) | Quadrants default to urgent/important tags, not priority as in TickTick. |
| 77 | Eisenhower | Edit quadrant rules (priority, tags, dates) | knowledge-based | Present | F-eisen-rules pass (tests-f-views.js:T['F-eisen-rules']) |  |
| 78 | Eisenhower | Drag a task to another quadrant to change it | knowledge-based | Present | F-eisen-drag pass (tests-f-views.js:T['F-eisen-drag']) |  |
| 79 | Pomodoro | Pomodoro timer with breaks and long breaks | knowledge-based | Present | E-pomo pass (tests-e-focus.js:T['E-pomo']); E-longbreak-run pass (tests-e-focus.js:T['E-longbreak-run']) |  |
| 80 | Pomodoro | Stopwatch (count-up) focus mode | knowledge-based | Present | E-stopwatch pass (tests-e-focus.js:T['E-stopwatch']) |  |
| 81 | Pomodoro | Link a focus session to a task | knowledge-based | Present | E-link-task pass (tests-e-focus.js:T['E-link-task']) |  |
| 82 | Pomodoro | Pomodoro settings: lengths, long-break interval, auto-start | knowledge-based | Present | E-longbreak pass (tests-e-focus.js:T['E-longbreak']); E-longbreak-run pass (tests-e-focus.js:T['E-longbreak-run']) |  |
| 83 | Pomodoro | White noise / ambient sounds | knowledge-based | Present | E-ambient pass (tests-e-focus.js:T['E-ambient']) | Generated noise only (white / brown); TickTick has a large recorded library. |
| 84 | Pomodoro | Focus statistics: daily/weekly time, sessions, charts | knowledge-based | Present | E-focus-stats pass (tests-e-focus.js:T['E-focus-stats']); E-pomo pass (tests-e-focus.js:T['E-pomo']) |  |
| 85 | Pomodoro | Note on a focus record | knowledge-based | Present | E-focus-note pass (tests-e-focus.js:T['E-focus-note']) |  |
| 86 | Pomodoro | Strict mode / app blocking | knowledge-based | N/A (web) | — | OS-level. PWA: no (no API to block other apps or sites). |
| 87 | Pomodoro | Focus timer on watch / widget | knowledge-based | N/A (web) | — | No watch app or widget. PWA: partial (Windows 11 Widgets board for PWAs in Edge only, experimental; no watch). |
| 88 | Habits | Habit tracker with daily check-in | knowledge-based | Present | E-habit-checkin pass (tests-e-focus.js:T['E-habit-checkin']) |  |
| 89 | Habits | Habit goal amount per day with unit | knowledge-based | Present | E-habit-goal pass (tests-e-focus.js:T['E-habit-goal']) |  |
| 90 | Habits | Habit frequency: chosen weekdays or X days per week | knowledge-based | Present | E-habit-freq pass (tests-e-focus.js:T['E-habit-freq']) |  |
| 91 | Habits | Habit reminder at a clock time | knowledge-based | Present | E-habit-reminder pass (tests-e-focus.js:T['E-habit-reminder']) |  |
| 92 | Habits | Habit streaks, monthly calendar, completion rate | knowledge-based | Present | E-habit-stats pass (tests-e-focus.js:T['E-habit-stats']) |  |
| 93 | Habits | Habit log note per check-in | knowledge-based | Present | E-habit-note pass (tests-e-focus.js:T['E-habit-note']) |  |
| 94 | Habits | Habit sections (morning / afternoon / evening) | knowledge-based | Present | E-habit-sections pass (tests-e-focus.js:T['E-habit-sections']) |  |
| 95 | Countdown | Countdowns: days until / since an event (uncertain) | knowledge-based | Present | E-countdown pass (tests-e-focus.js:T['E-countdown']) |  |
| 96 | Sticky notes | Sticky notes floating on the desktop | knowledge-based | Partial | E-stickies pass (tests-e-focus.js:T['E-stickies']) | In-app Stickies page, not floating desktop windows. PWA: partial (Document Picture-in-Picture can float one always-on-top window, Chromium only). |
| 97 | Templates | Task templates | knowledge-based | Present | E-task-template pass (tests-e-focus.js:T['E-task-template']) |  |
| 98 | Templates | List (project) templates | knowledge-based | Present | E-project-template pass (tests-e-focus.js:T['E-project-template']); E-save-proj-template pass (tests-e-focus.js:T['E-save-proj-template']) |  |
| 99 | Statistics | Achievement score and completion statistics | knowledge-based | Present | E-stats pass (tests-e-focus.js:T['E-stats']) |  |
| 100 | Customisation | Keyboard shortcuts | knowledge-based | Present | F-shortcuts pass (tests-f-views.js:T['F-shortcuts']) |  |
| 101 | Customisation | Colour themes (incl. dark) | knowledge-based | Present | F-themes pass (tests-f-views.js:T['F-themes']); F-dark-system pass (tests-f-views.js:T['F-dark-system']) | No seasonal / photo themes. |
| 102 | Customisation | Hide the sidebar for a focused layout | knowledge-based | Present | F-hide-sidebar pass (tests-f-views.js:T['F-hide-sidebar']) |  |
| 103 | Customisation | Works on a phone-width screen | knowledge-based | Present | F-phone pass (tests-f-views.js:T['F-phone']) |  |
| 104 | Platform | Apps on every platform incl. watch | knowledge-based | Partial | — | Web, installable web app, desktop and mobile shells; no watch app. PWA: partial (installable on desktop and phones; no watch). |
| 105 | Platform | Home-screen widgets | knowledge-based | N/A (web) | — | Impossible in a web page; native shells have none. PWA: partial (Windows 11 Widgets board, Edge only; no iOS/Android home-screen widgets). |
| 106 | Platform | Import from a TickTick backup; export a backup | knowledge-based | Present | K-tt-import-export pass (tests-k-misc.js:T['K-tt-import-export']) | TickTick subtasks come in as checklist items. |
| 107 | Platform | Siri / Shortcuts automation | knowledge-based | Partial | K-url-scheme pass (tests-k-misc.js:T['K-url-scheme']) | URL scheme (add / show / update) works; no Siri intents or Shortcuts actions. PWA: partial (web+trellis protocol handler and URLs that Shortcuts can open; no App Intents). |
| 108 | Views | Print a list | knowledge-based | Present | F-print pass (tests-f-views.js:T['F-print']) |  |
| 109 | Tags | Rename a tag; renaming onto an existing tag merges them | knowledge-based | Present | F-tag-rename-merge pass (tests-f-views.js:T['F-tag-rename-merge']) |  |
| 110 | Customisation | Completion sound | knowledge-based | Present | F-completion-sound pass (tests-f-views.js:T['F-completion-sound']) |  |
| 111 | Tasks | Undo the last change (complete, delete) | knowledge-based | Present | C-undo pass (tests-c-tasks.js:T['C-undo']) |  |
| 112 | Capture | Option to keep the recognised date words in the title | knowledge-based | Present | A-tt-keepdate pass (tests-a-capture.js:T['A-tt-keepdate']) |  |
| 113 | Habits | Archive a habit (hide it, keep its history) | knowledge-based | Present | E-habit-archive pass (tests-e-focus.js:T['E-habit-archive']) |  |
| 114 | Pomodoro | Add or edit a focus record by hand (uncertain) | knowledge-based | Present | E-focus-stats pass (tests-e-focus.js:T['E-focus-stats']) |  |
| 115 | Habits | Check in a habit for a past day | knowledge-based | Present | E-habit-stats pass (tests-e-focus.js:T['E-habit-stats']) |  |
| 116 | Calendar | Public holidays and lunar dates in the calendar (uncertain) | knowledge-based | Present | D-cal-holidays-lunar pass (tests-d-time.js:T['D-cal-holidays-lunar']); D-cal-lunar-on pass (tests-d-time.js:T['D-cal-lunar-on']) |  |
| 117 | Tasks | Reorder checklist items by drag (and keyboard) | knowledge-based | Present | C-checklist-reorder pass (tests-c-tasks.js:T['C-checklist-reorder']) |  |
| 118 | Calendar | Week numbers in the calendar (uncertain) | knowledge-based | Present | D-cal-weeknum pass (tests-d-time.js:T['D-cal-weeknum']) |  |
| 119 | Capture | Paste several lines into quick add → offered as several tasks | knowledge-based | Present | A-paste-lines pass (tests-a-capture.js:T['A-paste-lines']) |  |
| 120 | Reminders | Default reminder for all-day tasks at a set time | knowledge-based | Present | D-default-allday pass (tests-d-time.js:T['D-default-allday']) | Off by default. |
| 121 | Customisation | 12- or 24-hour time format, independent of the language | knowledge-based | Present | F-timeformat pass (tests-f-views.js:T['F-timeformat']); F-timeformat-de pass (tests-f-views.js:T['F-timeformat-de']) |  |
| 122 | Reminders | Complete or snooze from the notification, also with the app closed | knowledge-based | Present | G-push pass (tests-g-server.js:T['G-push']); G-sw-actions pass (tests-g-server.js:T['G-sw-actions']) | Needs a Trellis Sync server and the installed web app; tested against my own push-service fake (VAPID + RFC 8291 decrypted), not real FCM / Mozilla / Apple. |
| 123 | Platform | Real-time sync: a change on one device shows on the others within seconds | knowledge-based | Present | G-sync-2dev pass (tests-g-server.js:T['G-sync-2dev']) | Needs a Trellis Sync server. |
| 124 | Customisation | TickTick look: compact rows, square priority boxes, details docked beside the list | knowledge-based | Present | F-tt-look pass (tests-f-views.js:T['F-tt-look']); F-look-phone pass (tests-f-views.js:T['F-look-phone']) | Choosing the look does not offer to switch quick add to TickTick syntax (Todoist look does). |

## Changed vs previous report (round 9)

None.

## Builder claims

No new TickTick row claims since round 9 in docs/benchmarks/FULL-TICKTICK.md. The round-9 gap line "Live upload switch (wave 12, W12C-04)" is confirmed: Settings → Sync shows a checked live-upload switch and a task reached the second device in about 2 s (G-sync-2dev). The round-9 regression (calendar subscriptions vanish after reload) is **fixed** (D-cal-ics-reload, J-ics-url).

## Bugs

| # | Severity | Bug | Steps | Expected | Actual |
|---|---|---|---|---|---|
| 1 | Low | TickTick look does not offer TickTick quick-add syntax | Settings → Appearance → TickTick-style, then "Apply all" in the offer card | Quick add switches to TickTick syntax (~list, !priority, ^section), as the Todoist look switches to Todoist syntax | quickAddMode stays "mindwtr" (the TickTick mode spec names no qa); the user has to find Settings → Quick add (F-tt-look) |
| 2 | Low | TickTick backup subtasks become checklist items | Settings → Data → TickTick CSV or ZIP with a row whose parentId points at another task | A subtask under its parent | The child is imported as a checklist step of the parent ("Buy gloves" in Plant tulips' checklist), losing its own dates/priority (K-tt-import-export) |
| 3 | Low | Dragging a repeating task in Upcoming to another day does nothing | Todoist style, example data; Upcoming; drag "Water the plants" onto Wed 18 | Its next date moves to 18 Nov (as a one-off task does: F-td-upcoming-drag) | The drop is received (drop event on the Wed group, task id in the data) but the date stays 2026-11-16; the dragged row is the Thu 19 repeat preview (probe25.js) |

## PWA column (rows scored N/A (web) or Native)

- #7 Global quick-add hotkey on desktop — Native — not testable here. PWA: no (no global-shortcut API for installed web apps).
- #51 Location reminders — N/A (web). PWA: no (no background geolocation or geofencing for web apps).
- #86 Strict mode / app blocking — N/A (web). PWA: no (no API to block other apps or sites).
- #87 Focus timer on watch / widget — N/A (web). PWA: partial (Windows 11 Widgets board for PWAs in Edge only, experimental; no watch).
- #96 Sticky notes floating on the desktop — Partial. PWA: partial (Document Picture-in-Picture can float one always-on-top window, Chromium only).
- #104 Apps on every platform incl. watch — Partial. PWA: partial (installable on desktop and phones; no watch).
- #105 Home-screen widgets — N/A (web). PWA: partial (Windows 11 Widgets board, Edge only; no iOS/Android home-screen widgets).
- #107 Siri / Shortcuts automation — Partial. PWA: partial (web+trellis protocol handler and URLs that Shortcuts can open; no App Intents).

Existing PWA build tested over http://127.0.0.1 (served by the sync server): service worker install and offline reload (G-pwa-offline), share target (G-share-target), Web Push with notification actions (G-push, G-sw-actions), two-device sync (G-sync-2dev).

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week; most user-visible first.

| Priority | Gap (rows) | Effort | Build hint |
|---|---|---|---|
| 1 | Google Calendar two-way sync outside claude.ai (68) | L | Google OAuth (PKCE) in the web / PWA / native builds and a Google adapter beside graphAdapter in js/integrations/sources.js |
| 2 | Floating sticky notes (96) | M | Document Picture-in-Picture window for a sticky in Chromium; a Tauri always-on-top window in the desktop shell |
| 3 | Siri / Shortcuts actions (107) | L | App Intents in the iOS shell mapping to the existing URL actions (add / show / update) |
| 4 | Watch app (104) and widgets (105, N/A) | L | WidgetKit / Glance widgets in the mobile shell reading the local store; Windows 11 PWA widget via manifest "widgets" |
| 5 | TickTick look should offer TickTick quick-add syntax | S | Add qa: "ticktick" (and keys) to the ticktick entry of LF.MODES in js/settings/look-and-feel.js |
| 6 | TickTick import keeps subtasks as subtasks | S | In the TickTick importer map parentId to a parenttask relation instead of a checklist step (keep checklist for "Is Check list" items) |
| 7 | Recorded ambient-sound library (83, Present) | S | Ship a few small recorded loops (rain, café, forest) next to the generated noise |
| 8 | Repeating-task drag in Upcoming | S | In moveToDay (js/tasks/todoist-ticktick-extras.js) resolve a repeat preview row to its source task |
| 9 | Global quick-add hotkey (7, Native) | S | Already in the desktop shell; nothing possible for the web build |

## Test observations

- 218 tests in results-all.json: one full run of 215 (213 pass; D-td-duration-block is a real Todoist finding, G-email-reminders failed because my own SMTP sink mixed two parallel connections and my check did not decode the base64 body; both harness faults fixed and the test re-run green), then the three L- filter tests and fixed reruns of A-td-nodetect, G-email-reminders, L-td-filter-colour. Every Present row's tests pass.
- Phone width (400 px, dark): Inbox, Today, Upcoming, Calendar, Habits, Focus stats, All and the task panel have no horizontal scroll (F-phone); the TickTick and Todoist looks too (F-look-phone).
- Lazy loading: habits, focus stats, templates gallery, filter builder, activity and importers worked on first use without Lazy.loadAll().
- Look: TickTick-style gives 3 px square checkboxes, 39 px rows and the task panel docked at the right (x = 880, 400 px wide) with no scrim.
- Nothing was written outside the audit folder.
