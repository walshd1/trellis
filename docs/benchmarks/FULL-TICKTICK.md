TickTick: Coverage 95.0% (incl. partial 97.5%), rows 124, Present 114, Partial 6, Missing 0, Different 0, N/A 3, Native 1; new bugs 2

# Trellis vs TickTick — full benchmark, round 11

- **Tool:** TickTick (closed source). **Source basis:** knowledge-based (my own knowledge of TickTick 2025–2026 and the round-10 checklist; outside documentation could not be fetched).
- **Date:** 2026-12-03 · **Trellis commit:** `e00e7ca3` (round 10 was `19884b22`) · **Auditor:** a11-f, independent.
- **Method:** RUBRIC.md and the round-11 brief. Frozen copy of `e00e7ca3` in `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-f/tree` (git archive, app/vendor copied, node_modules linked). Playwright Chromium, en-US, 1280×860; layout rows also at 400×860 and dark mode; clock pinned to 2026-11-16 10:00 except real-time server, sync and OAuth tests. Outside hosts are blocked in every page; integrations run against local fakes I wrote (Google OAuth + Calendar API v3, Slack webhook receiver, an article server, an iCal server, a fake AI endpoint). Real sync servers: `server/src/server.js` from the copy, one per test, own data folder. PWA rows: `node scripts/build-web.js pwa` inside the copy, served over http by the sync server (service worker, share target, file handlers, shortcuts, widgets, notification actions, Picture-in-Picture, OPFS live folder).
- **Tests:** `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-f`: single runner `run.js` (`NODE_PATH=/opt/node22/lib/node_modules JSONL=results.jsonl node run.js [file-substring]`, `ONLY=regex` to pick tests), harness `lib.js`, test files `t-*.js`, fake AI `mock.js`. `results.jsonl` holds the last result of every test id (one consolidated run of all files on 2026-12-03, then TB-01/TB-02 re-run after a harness fix, and TD-04 and TE-01..03 added); `gen.py` turns it into `results-affine.json` / `results-ticktick.json` (row → tests, pass/fail, message). A check fails on any page error. 133 test ids, 132 pass; the failing one (TD-02) is the evidence that a round-10 bug is still there.
- **Clean room:** no code of the reference tools was read; only my own knowledge of their user docs. The previous report was used as the starting checklist only.

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable here | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 124 | 114 | 6 | 0 | 0 | 3 | 1 | 120 | **95.0%** | **97.5%** |

Round 10 (`19884b22`): 124 rows, Present 115, Partial 4, Missing 0, Different 0, N/A 4, Native 1 → **96.6%** (98.3% incl. partial).

Coverage = Present ÷ (rows − N/A − Native). Incl. partial = (Present + 0.5 × Partial) ÷ the same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture | 10 | 8 | 1 | 0 | 0 | 0 | 1 | 88.9% | 94.4% |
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
| Platform | 5 | 2 | 3 | 0 | 0 | 0 | 0 | 40.0% | 70.0% |

## Checklist completeness

Re-checked against TickTick's personal-use features (capture, lists, smart lists, filters, tags, tasks, reminders, repeats, calendar, views, Eisenhower, Pomodoro, habits, countdowns, sticky notes, templates, statistics, look, platform). No rows added or removed.

## Full table

Every Present row's tests ran in the final run and passed. Rows 7, 51, 86 and 87 need no test (Native / N/A, re-scored against the PWA build). Test files are in the audit folder (`/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-f`).

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → result, file:test) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Capture | Quick add reads dates and times typed in the title ("tomorrow 3pm") and removes them | knowledge-based | Present | TA-01 pass (t-tt-a.js:T['TA-01']) |  |
| 2 | Capture | Quick-add symbols: #tag, ~list, !priority, ^section fill fields while typing | knowledge-based | Present | TA-01 pass (t-tt-a.js:T['TA-01']) |  |
| 3 | Capture | Natural-language repeat in quick add ("every Monday", "daily") | knowledge-based | Present | TA-01 pass (t-tt-a.js:T['TA-01']) |  |
| 4 | Capture | Time range in quick add sets start and end ("3pm-5pm") (uncertain) | knowledge-based | Present | TA-01 pass (t-tt-a.js:T['TA-01']) |  |
| 5 | Capture | Voice input: dictate a task | knowledge-based | Present | TA-02 pass (t-tt-a.js:T['TA-02']) |  |
| 6 | Capture | Email tasks to a personal address | knowledge-based | Partial | TC-17 pass (t-tt-c.js:T['TC-17']) | The sync server gives a personal e-mail address and a posted e-mail becomes an Inbox task on the device (TC-17). In the web / PWA build the address can only be created with an API call (POST /v1/email-in); Settings → Email to Trellis says a server is needed even when the page is connected to one (bug K2). The apps' Settings button is native and not testable here. |
| 7 | Capture | Global quick-add hotkey on desktop | knowledge-based | Native — not testable here | — | Desktop shell only. PWA: no (no global-shortcut API for installed web apps). |
| 8 | Capture | Add from the share sheet of other apps | knowledge-based | Present | PW-02 pass (t-pwa.js:T['PW-02']) | Share target now takes files too: photo and Markdown file attached, an .exe left out (PW-02). |
| 9 | Lists | Inbox is the default list for new tasks | knowledge-based | Present | TA-03 pass (t-tt-a.js:T['TA-03']) |  |
| 10 | Lists | Custom task lists | knowledge-based | Present | TA-03 pass (t-tt-a.js:T['TA-03']) |  |
| 11 | Lists | Folders group lists in the sidebar | knowledge-based | Present | TA-03 pass (t-tt-a.js:T['TA-03']) |  |
| 12 | Lists | Note lists (lists of notes instead of tasks) | knowledge-based | Present | TA-04 pass (t-tt-a.js:T['TA-04']) |  |
| 13 | Lists | Sections inside a list | knowledge-based | Present | TA-03 pass (t-tt-a.js:T['TA-03']) |  |
| 14 | Lists | List colour and icon | knowledge-based | Present | TA-03 pass (t-tt-a.js:T['TA-03']) |  |
| 15 | Lists | Archive a list | knowledge-based | Present | TA-03 pass (t-tt-a.js:T['TA-03']) |  |
| 16 | Smart lists | Today: due today plus overdue | knowledge-based | Present | TA-05 pass (t-tt-a.js:T['TA-05']) |  |
| 17 | Smart lists | Tomorrow smart list | knowledge-based | Present | TA-05 pass (t-tt-a.js:T['TA-05']) |  |
| 18 | Smart lists | Next 7 Days grouped by day | knowledge-based | Present | TA-05 pass (t-tt-a.js:T['TA-05']) |  |
| 19 | Smart lists | All: every open task in one list | knowledge-based | Present | TA-05 pass (t-tt-a.js:T['TA-05']) |  |
| 20 | Smart lists | Completed list | knowledge-based | Present | TA-05 pass (t-tt-a.js:T['TA-05']) |  |
| 21 | Smart lists | Won't Do: mark a task abandoned and list it separately | knowledge-based | Present | TA-06 pass (t-tt-a.js:T['TA-06']) |  |
| 22 | Smart lists | Trash with restore | knowledge-based | Present | TA-05 pass (t-tt-a.js:T['TA-05']) |  |
| 23 | Smart lists | Show or hide smart lists in the sidebar | knowledge-based | Present | TA-05 pass (t-tt-a.js:T['TA-05']) |  |
| 24 | Smart lists | Summary: a report of completed work for a period | knowledge-based | Present | TA-07 pass (t-tt-a.js:T['TA-07']) |  |
| 25 | Filters | Custom filters saved as sidebar smart lists | knowledge-based | Present | TA-08 pass (t-tt-a.js:T['TA-08']) |  |
| 26 | Filters | Filter conditions: list, tag, date, priority | knowledge-based | Present | TA-08 pass (t-tt-a.js:T['TA-08']) |  |
| 27 | Filters | Advanced filter logic (AND / OR / NOT) | knowledge-based | Present | TA-08 pass (t-tt-a.js:T['TA-08']) |  |
| 28 | Filters | Point-and-click filter builder | knowledge-based | Present | TA-09 pass (t-tt-a.js:T['TA-09']) |  |
| 29 | Tags | Several tags per task | knowledge-based | Present | TA-10 pass (t-tt-a.js:T['TA-10']) |  |
| 30 | Tags | Nested tags (parent/child) | knowledge-based | Present | TA-10 pass (t-tt-a.js:T['TA-10']) |  |
| 31 | Tags | Tag colours | knowledge-based | Present | TA-10 pass (t-tt-a.js:T['TA-10']) |  |
| 32 | Tags | Tags listed in the sidebar, one entry per tag | knowledge-based | Present | TA-10 pass (t-tt-a.js:T['TA-10']) |  |
| 33 | Tasks | Priorities none / low / medium / high | knowledge-based | Present | TB-01 pass (t-tt-b.js:T['TB-01']) |  |
| 34 | Tasks | Nested subtasks | knowledge-based | Present | TB-01 pass (t-tt-b.js:T['TB-01']) |  |
| 35 | Tasks | Checklist items inside a task | knowledge-based | Present | TB-01 pass (t-tt-b.js:T['TB-01']) |  |
| 36 | Tasks | Markdown description | knowledge-based | Present | TB-02 pass (t-tt-b.js:T['TB-02']) |  |
| 37 | Tasks | Attachments (images, files, recordings) | knowledge-based | Present | TB-02 pass (t-tt-b.js:T['TB-02']) |  |
| 38 | Tasks | Comments on a task | knowledge-based | Present | TB-02 pass (t-tt-b.js:T['TB-02']) |  |
| 39 | Tasks | Pin a task to the top of its list | knowledge-based | Present | TB-03 pass (t-tt-b.js:T['TB-03']) |  |
| 40 | Tasks | Start and end date (duration) | knowledge-based | Present | TB-04 pass (t-tt-b.js:T['TB-04']) |  |
| 41 | Tasks | All-day vs timed tasks | knowledge-based | Present | TB-04 pass (t-tt-b.js:T['TB-04']) |  |
| 42 | Tasks | Duplicate, move to another list, convert to note | knowledge-based | Present | TB-05 pass (t-tt-b.js:T['TB-05']) |  |
| 43 | Tasks | Estimated pomodoros per task | knowledge-based | Present | TE-01 pass (t-tt-e.js:T['TE-01']) | Estimate in the task panel; the row shows done / estimated after a focus session. |
| 44 | Tasks | Task activity history | knowledge-based | Present | TB-06 pass (t-tt-b.js:T['TB-06']) |  |
| 45 | Tasks | Multi-select and batch edit | knowledge-based | Present | TB-06 pass (t-tt-b.js:T['TB-06']) |  |
| 46 | Tasks | Manual drag-and-drop ordering in a list | knowledge-based | Present | TB-03 pass (t-tt-b.js:T['TB-03']) |  |
| 47 | Tasks | Search across all tasks | knowledge-based | Present | TB-06 pass (t-tt-b.js:T['TB-06']) |  |
| 48 | Reminders | Several reminders per task | knowledge-based | Present | TB-07 pass (t-tt-b.js:T['TB-07']) |  |
| 49 | Reminders | Constant reminder that keeps alerting until handled | knowledge-based | Present | TB-07 pass (t-tt-b.js:T['TB-07']) |  |
| 50 | Reminders | Snooze a reminder | knowledge-based | Present | TB-07 pass (t-tt-b.js:T['TB-07']) |  |
| 51 | Reminders | Location reminders | knowledge-based | N/A (web) | — | Needs geofencing; no native implementation. PWA: no. |
| 52 | Reminders | Daily planning reminder notification | knowledge-based | Present | TB-08 pass (t-tt-b.js:T['TB-08']) |  |
| 53 | Recurrence | Repeat daily / weekly / monthly / yearly / custom | knowledge-based | Present | TB-09 pass (t-tt-b.js:T['TB-09']) |  |
| 54 | Recurrence | Repeat from the completion date | knowledge-based | Present | TB-10 pass (t-tt-b.js:T['TB-10']) |  |
| 55 | Recurrence | Ebbinghaus forgetting-curve repeat | knowledge-based | Present | TB-10 pass (t-tt-b.js:T['TB-10']) |  |
| 56 | Recurrence | Workdays-only / skip-holidays repeat (uncertain) | knowledge-based | Present | TB-11 pass (t-tt-b.js:T['TB-11']) |  |
| 57 | Recurrence | Lunar calendar repeat | knowledge-based | Present | TB-10 pass (t-tt-b.js:T['TB-10']) |  |
| 58 | Recurrence | End repeat on a date or after N times | knowledge-based | Present | TB-09 pass (t-tt-b.js:T['TB-09']) |  |
| 59 | Calendar | Month view | knowledge-based | Present | TB-12 pass (t-tt-b.js:T['TB-12']) |  |
| 60 | Calendar | Week time grid | knowledge-based | Present | TB-12 pass (t-tt-b.js:T['TB-12']) |  |
| 61 | Calendar | Day view | knowledge-based | Present | TB-12 pass (t-tt-b.js:T['TB-12']) |  |
| 62 | Calendar | Multi-day (N-day) view | knowledge-based | Present | TB-12 pass (t-tt-b.js:T['TB-12']) |  |
| 63 | Calendar | Agenda / list view | knowledge-based | Present | TB-12 pass (t-tt-b.js:T['TB-12']) |  |
| 64 | Calendar | Year view | knowledge-based | Present | TB-12 pass (t-tt-b.js:T['TB-12']) |  |
| 65 | Calendar | Time blocking: drag a task onto a time slot | knowledge-based | Present | TB-13 pass (t-tt-b.js:T['TB-13']) |  |
| 66 | Calendar | Resize a block to change its duration | knowledge-based | Present | TB-13 pass (t-tt-b.js:T['TB-13']) |  |
| 67 | Calendar | Panel of unscheduled tasks beside the calendar | knowledge-based | Present | TB-13 pass (t-tt-b.js:T['TB-13']) |  |
| 68 | Calendar | Subscribe to / sync external calendars (Google, Outlook, iCloud) | knowledge-based | Partial | TD-01 pass (t-tt-d.js:T['TD-01']); TE-03 pass (t-tt-e.js:T['TE-03']) | iCal URL subscriptions show in the calendar and survive a reload (TE-03). Google Calendar two-way with your own OAuth client works once signed in: task → event, event move / rename → task, new event → task, rename and complete carry over, token refresh through the server (TD-01). But the web / PWA sign-in hand-off fails every time (bug K1), so a user cannot connect Google from the web app. Outlook two-way (Graph) not re-tested this round. |
| 69 | Calendar | Show tasks in other calendars (iCal feed) | knowledge-based | Present | TE-02 pass (t-tt-e.js:T['TE-02']) | Address created with POST /v1/calendar-feed (no button in the web build; see K2 for the same pattern). |
| 70 | Calendar | Show completed tasks in the calendar | knowledge-based | Present | TB-14 pass (t-tt-b.js:T['TB-14']) |  |
| 71 | Views | Kanban view with columns | knowledge-based | Present | TC-01 pass (t-tt-c.js:T['TC-01']) |  |
| 72 | Views | Timeline (Gantt) view | knowledge-based | Present | TC-01 pass (t-tt-c.js:T['TC-01']) |  |
| 73 | Views | List view | knowledge-based | Present | TC-01 pass (t-tt-c.js:T['TC-01']) |  |
| 74 | Views | Sort and group by date, priority, tag, list | knowledge-based | Present | TC-01 pass (t-tt-c.js:T['TC-01']) |  |
| 75 | Views | Hide completed / show details toggles | knowledge-based | Present | TC-01 pass (t-tt-c.js:T['TC-01']) |  |
| 76 | Eisenhower | Eisenhower matrix with four quadrants | knowledge-based | Present | TC-02 pass (t-tt-c.js:T['TC-02']) |  |
| 77 | Eisenhower | Edit quadrant rules (priority, tags, dates) | knowledge-based | Present | TC-02 pass (t-tt-c.js:T['TC-02']) |  |
| 78 | Eisenhower | Drag a task to another quadrant to change it | knowledge-based | Present | TC-02 pass (t-tt-c.js:T['TC-02']) |  |
| 79 | Pomodoro | Pomodoro timer with breaks and long breaks | knowledge-based | Present | TC-03 pass (t-tt-c.js:T['TC-03']) |  |
| 80 | Pomodoro | Stopwatch (count-up) focus mode | knowledge-based | Present | TC-03 pass (t-tt-c.js:T['TC-03']) |  |
| 81 | Pomodoro | Link a focus session to a task | knowledge-based | Present | TC-03 pass (t-tt-c.js:T['TC-03']) |  |
| 82 | Pomodoro | Pomodoro settings: lengths, long-break interval, auto-start | knowledge-based | Present | TC-03 pass (t-tt-c.js:T['TC-03']) |  |
| 83 | Pomodoro | White noise / ambient sounds | knowledge-based | Present | TC-04 pass (t-tt-c.js:T['TC-04']) |  |
| 84 | Pomodoro | Focus statistics: daily/weekly time, sessions, charts | knowledge-based | Present | TC-04 pass (t-tt-c.js:T['TC-04']) |  |
| 85 | Pomodoro | Note on a focus record | knowledge-based | Present | TC-04 pass (t-tt-c.js:T['TC-04']) |  |
| 86 | Pomodoro | Strict mode / app blocking | knowledge-based | N/A (web) | — | OS-level app blocking. PWA: no. |
| 87 | Pomodoro | Focus timer on watch / widget | knowledge-based | N/A (web) | — | No watch app; the PWA widgets are Today and Quick add, no focus-timer widget (PW-05). The timer can float in a Picture-in-Picture window (PW-06), which is not a watch / widget. |
| 88 | Habits | Habit tracker with daily check-in | knowledge-based | Present | TC-05 pass (t-tt-c.js:T['TC-05']) |  |
| 89 | Habits | Habit goal amount per day with unit | knowledge-based | Present | TC-05 pass (t-tt-c.js:T['TC-05']) |  |
| 90 | Habits | Habit frequency: chosen weekdays or X days per week | knowledge-based | Present | TC-05 pass (t-tt-c.js:T['TC-05']) |  |
| 91 | Habits | Habit reminder at a clock time | knowledge-based | Present | TC-05 pass (t-tt-c.js:T['TC-05']) |  |
| 92 | Habits | Habit streaks, monthly calendar, completion rate | knowledge-based | Present | TC-06 pass (t-tt-c.js:T['TC-06']) |  |
| 93 | Habits | Habit log note per check-in | knowledge-based | Present | TC-06 pass (t-tt-c.js:T['TC-06']) |  |
| 94 | Habits | Habit sections (morning / afternoon / evening) | knowledge-based | Present | TC-05 pass (t-tt-c.js:T['TC-05']) |  |
| 95 | Countdown | Countdowns: days until / since an event (uncertain) | knowledge-based | Present | TC-07 pass (t-tt-c.js:T['TC-07']) |  |
| 96 | Sticky notes | Sticky notes floating on the desktop | knowledge-based | Partial | PW-06 pass (t-pwa.js:T['PW-06']); TC-08 pass (t-tt-c.js:T['TC-08']) | Stickies page with text and colours (TC-08); task notes and the focus timer float in an always-on-top Picture-in-Picture window (PW-06), but a sticky note itself has no Float button. |
| 97 | Templates | Task templates | knowledge-based | Present | TC-09 pass (t-tt-c.js:T['TC-09']) |  |
| 98 | Templates | List (project) templates | knowledge-based | Present | TC-09 pass (t-tt-c.js:T['TC-09']) |  |
| 99 | Statistics | Achievement score and completion statistics | knowledge-based | Present | TC-10 pass (t-tt-c.js:T['TC-10']) |  |
| 100 | Customisation | Keyboard shortcuts | knowledge-based | Present | TC-11 pass (t-tt-c.js:T['TC-11']) |  |
| 101 | Customisation | Colour themes (incl. dark) | knowledge-based | Present | TC-11 pass (t-tt-c.js:T['TC-11']) |  |
| 102 | Customisation | Hide the sidebar for a focused layout | knowledge-based | Present | TC-11 pass (t-tt-c.js:T['TC-11']) |  |
| 103 | Customisation | Works on a phone-width screen | knowledge-based | Present | TC-12 pass (t-tt-c.js:T['TC-12']) |  |
| 104 | Platform | Apps on every platform incl. watch | knowledge-based | Partial | PW-01 pass (t-pwa.js:T['PW-01']) | Web, installable PWA on desktop and phones (PW-01), desktop and mobile shells (native, not testable); no watch app. |
| 105 | Platform | Home-screen widgets | knowledge-based | Partial | PW-05 pass (t-pwa.js:T['PW-05']) | PWA: Windows 11 widgets (Today list, Quick add that queues a capture which becomes an Inbox task) (PW-05). No iOS / Android home-screen widgets. |
| 106 | Platform | Import from a TickTick backup; export a backup | knowledge-based | Present | TC-14 pass (t-tt-c.js:T['TC-14']) | Round-10 bug 2 fixed: child rows import as subtasks (TC-14). |
| 107 | Platform | Siri / Shortcuts automation | knowledge-based | Partial | TC-15 pass (t-tt-c.js:T['TC-15']) | web+trellis:// links (add / show) that Shortcuts or automations can open work (TC-15). No Siri intents or Shortcuts actions. |
| 108 | Views | Print a list | knowledge-based | Present | TC-01 pass (t-tt-c.js:T['TC-01']) |  |
| 109 | Tags | Rename a tag; renaming onto an existing tag merges them | knowledge-based | Present | TA-10 pass (t-tt-a.js:T['TA-10']) |  |
| 110 | Customisation | Completion sound | knowledge-based | Present | TC-11 pass (t-tt-c.js:T['TC-11']) |  |
| 111 | Tasks | Undo the last change (complete, delete) | knowledge-based | Present | TB-06 pass (t-tt-b.js:T['TB-06']) |  |
| 112 | Capture | Option to keep the recognised date words in the title | knowledge-based | Present | TA-01 pass (t-tt-a.js:T['TA-01']) |  |
| 113 | Habits | Archive a habit (hide it, keep its history) | knowledge-based | Present | TC-06 pass (t-tt-c.js:T['TC-06']) |  |
| 114 | Pomodoro | Add or edit a focus record by hand (uncertain) | knowledge-based | Present | TC-04 pass (t-tt-c.js:T['TC-04']) |  |
| 115 | Habits | Check in a habit for a past day | knowledge-based | Present | TC-06 pass (t-tt-c.js:T['TC-06']) |  |
| 116 | Calendar | Public holidays and lunar dates in the calendar (uncertain) | knowledge-based | Present | TB-12 pass (t-tt-b.js:T['TB-12']) |  |
| 117 | Tasks | Reorder checklist items by drag (and keyboard) | knowledge-based | Present | TB-01 pass (t-tt-b.js:T['TB-01']) |  |
| 118 | Calendar | Week numbers in the calendar (uncertain) | knowledge-based | Present | TB-12 pass (t-tt-b.js:T['TB-12']) |  |
| 119 | Capture | Paste several lines into quick add → offered as several tasks | knowledge-based | Present | TA-11 pass (t-tt-a.js:T['TA-11']) |  |
| 120 | Reminders | Default reminder for all-day tasks at a set time | knowledge-based | Present | TB-08 pass (t-tt-b.js:T['TB-08']) |  |
| 121 | Customisation | 12- or 24-hour time format, independent of the language | knowledge-based | Present | TC-11 pass (t-tt-c.js:T['TC-11']) |  |
| 122 | Reminders | Complete or snooze from the notification, also with the app closed | knowledge-based | Present | PW-04 pass (t-pwa.js:T['PW-04']) | Done / Snooze from the notification with no window open: queued in the service worker and applied at the next start (PW-04). |
| 123 | Platform | Real-time sync: a change on one device shows on the others within seconds | knowledge-based | Present | TC-16 pass (t-tt-c.js:T['TC-16']) | Live channel: about 2 s between devices without pressing Sync (TC-16). |
| 124 | Customisation | TickTick look: compact rows, square priority boxes, details docked beside the list | knowledge-based | Present | TC-13 pass (t-tt-c.js:T['TC-13']) | Round-10 bug 1 fixed: the TickTick look switches quick add to TickTick syntax (TC-13). |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Why |
|---|---|---|---|---|
| 6 | Email tasks to a personal address | Present | **Partial** | Stricter reading for the testable build: the web / PWA app cannot create the address itself and its Settings text is wrong when connected (K2). |
| 105 | Home-screen widgets | N/A (web) | **Partial** | Re-scored against the PWA build: Windows widgets (PW-05). |

## Round-10 bugs

| # | Round-10 bug | Round 11 | Test |
|---|---|---|---|
| 1 (Low) | TickTick look did not offer TickTick quick-add syntax | **Fixed.** Choosing the TickTick look sets quick add to TickTick syntax. | TC-13 (t-tt-c.js) |
| 2 (Low) | TickTick import made subtasks into checklist items | **Fixed.** A child row becomes a subtask with its own date and priority. | TC-14 (t-tt-c.js) |
| 3 (Low) | Dragging a repeating task in Upcoming did nothing | **Still there (partly fixed).** Dragging the task's own row (Today) to Wed 18 now moves its next date; a one-off task moves too. Dragging its Thu 19 repeat preview (the row used in round 10) still does nothing: preview rows are not draggable and carry no task id (`js/tasks/planning.js:123`, `.up-ghost`). | TD-02 (t-tt-d.js), FAIL on the preview step |
| Brief High 1 | The Repeat mode menu threw | **Fixed.** The menu switches the mode with no error. | TB-09 (t-tt-b.js) |
| Brief High 2 | Completing a repeating task kept the old planned date | **Fixed.** The next repeat's planned date moves with the due date. | TB-09 (t-tt-b.js) |

## New bugs

| # | Severity | Bug | Steps | Expected | Actual / where |
|---|---|---|---|---|---|
| K1 | High | Google Calendar sign-in from the web app / PWA never completes | Web app served by and synced to a Trellis Sync server configured with a Google client (TRELLIS_SYNC_GOOGLE_CLIENT_ID / _SECRET). Settings → Calendar → Two-way calendar sync on, “Google Calendar (sign in with Google)”, enter your client ID, switch on “Exchange sign-in codes through my Trellis Sync server”, Sign in with Google, consent | Back on the page the code is exchanged and “Connected” shows | Toast “Google can't be reached from a web page. Connect a Trellis Sync server…”; no token request is made and the one-time code is thrown away; a second attempt fails the same way. Cause: `finishSignIn()` runs from a `setTimeout(0)` at script load (`js/sync/auto-sync.js:75`), before `js/review/next-action-fed.js` (index.html line 960, after auto-sync.js at 925) has defined `W6D`, so `tokenVia` (`js/integrations/accounts.js:47`) finds no sync server. Finishing the same flow after start-up works and the whole two-way sync then passes (TD-01). The repo's own smoke test calls `GXUI.finishSignIn()` later by hand, which hides this. |
| K2 | Low | Settings → Email to Trellis says a server is needed although the page is connected to one | Web app served by a Trellis Sync server and syncing with it; Settings → Integrations → Email to Trellis | A button to create / show the capture address | “Email to Trellis needs a self-hosted Trellis Sync Server … Without the apps, create the address on the server with POST /v1/email-in”; `emailInServer()` only looks at `TrellisPlatform` (`js/tasks/cross-tool-extras.js:96`). The same holds for the iCal feed address (row 69). |

## Round-11 claims checked (TickTick-relevant)

- **Google Calendar two-way with your own client ID:** the sync works against my local Google fake (PKCE, code exchange through the server that holds the secret, events list / insert / patch / delete, token refresh), but the web sign-in hand-off is broken (K1). Row 68 stays Partial.
- **Slack:** webhook saved on the server and not read back; reminders switch; Send to Slack from the task menu posted “*Send the slides* (due 2026-12-05)”; capture URL shown once; a slash command with a bad signature is refused (401) and a correctly signed one becomes an Inbox task (TD-03).
- **PWA wave:** share target with files (PW-02), file handlers and shortcuts (PW-03), notification Done / Snooze with no window open (PW-04), Windows widgets and capture queue (PW-05; Background Sync itself is off in headless Chromium, fallback works), floating notes and timer (PW-06).
- **Quit guard and Android capture tile:** native code, not testable here.
- **Lazy loading, Wave E, Wave F, translations:** see TD-04 (drawing editor on first use, External calendars settings, AI switch-off hides AI in the slash menu, 30 languages with Japanese, Arabic and Polish menus translated).

## PWA column (rows scored N/A (web), Native or Partial for platform reasons)

- #7 Global quick-add hotkey — Native. PWA: no global-shortcut API.
- #51 Location reminders — N/A. PWA: no geofencing.
- #86 Strict mode — N/A. PWA: no app blocking.
- #87 Focus timer on watch / widget — N/A. PWA widgets are Today and Quick add only (PW-05).
- #96 Floating sticky notes — Partial. PiP floats notes and the timer, not stickies (PW-06).
- #104 Apps everywhere incl. watch — Partial. PWA installable on desktop and phones (PW-01).
- #105 Home-screen widgets — **N/A → Partial**: Windows 11 widgets from the PWA (PW-05).
- #107 Siri / Shortcuts — Partial. web+trellis links (TC-15).

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week; most user-visible first.

| Priority | Gap (rows) | Effort | Build hint |
|---|---|---|---|
| 1 | Google sign-in hand-off in the web app / PWA (68, bug K1) | S | Run `finishSignIn()` after start-up (e.g. on `S.ready` or after all modules load), or have `tokenVia` read the server config directly instead of through `W6D` |
| 2 | Create the e-mail and iCal addresses from the web / PWA Settings when connected to a server (6, 69, bug K2) | S | In `emailInServer()` fall back to the web page's own server config (`w5dServer` meta) and call POST /v1/email-in and /v1/calendar-feed from there |
| 3 | Drag a repeat preview in Upcoming (round-10 bug 3) | S | Make `.up-ghost` rows draggable with their source task id (`js/tasks/planning.js:123`) and let the Upcoming drop handler move the series' next date |
| 4 | Float a sticky note (96) | S | Reuse the Picture-in-Picture Float button of task notes on each sticky |
| 5 | Siri / Shortcuts actions (107) | L | App Intents in the iOS shell mapping to the existing add / show URLs |
| 6 | Watch app and phone home-screen widgets (104, 105, 87) | L | WidgetKit / Glance widgets reading the local store; a timer widget for 87 |
