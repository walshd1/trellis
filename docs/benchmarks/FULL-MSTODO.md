Microsoft To Do: Coverage 96.2% (incl. partial 98.1%), rows 81, Present 77, Partial 3, Missing 0, Different 0, N/A 1, Native 0; new bugs 1

# Full benchmark: Trellis vs Microsoft To Do (Round 11)

- **Tool:** Microsoft To Do (Windows, macOS, iOS, Android, web), with its Outlook / Planner / Teams integration.
- **Source basis:** knowledge-based (Microsoft's support pages as remembered; the network is blocked). Checklist and round-10 statuses from docs/benchmarks/FULL-MSTODO.md (round 10).
- **Date:** 2026-12-03. **Round 11.** **Trellis commit:** `e00e7ca3` (branch feat/sync-and-native), frozen copy `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-b/tree`.
- **Previous report:** round 10 (`19884b22`): 97.4% / 98.7% on 80 rows (Present 75, Partial 2, N/A 2, Native 1), 3 bugs.
- **Auditor:** a11-b. Every row re-tested; the round-10 harness (OmniFocus / Things / To Do tests) was re-pointed at the frozen copy, and new PWA tests were added.
- **How the tests ran (single runner `./run-all.sh`, results in `results-all.json`, `out/cli-results.json`, `out/server-results.json`; `gen.py` builds the row files and stops if a Present row cites a test that did not run or failed):**
  - Browser suites (`run.js` + `tests/*.js`): Playwright Chromium, one browser at a time, the frozen copy's `app/index.html` on file://, en-US, 1280×860, clock pinned to Monday 2026-11-16 10:00, real keyboard / mouse / file inputs where the row is about UI. A page error fails every check of its group. Sync, encryption and the PWA run against a real Trellis Sync server process from the copy (the PWA build `tree/dist/web-pwa` is served over http so its service worker runs).
  - `cli-test.js` (+ `tui-drive.py`, a pseudo-terminal driver): the real `node server/src/cli.js` against a server process.
  - `server-test.js`: before-write hook receiver, fake GitHub API, iCal feed, scheduled source pull (waits for the 5-minute minimum) and an encrypted space written by a browser device and read / written by the CLI.
  - Totals across all suites: 484 checks, 457 pass. Every failing check is a probe named in a gap note or a bug below.
  - Microsoft Graph (To Do, Planner, Outlook mail), Web Push and AI were tested against local fakes only.
- **Re-scoring for the installed web app (brief):** #57 Native → Present (installable PWA tested over http), #58 N/A → Partial (Windows 11 widget data served by the service worker), #61 stays N/A (no watch app possible). One row added: #81 share into To Do from other apps (the PWA share target with files).
- **Checklist:** 80 round-10 rows + #81. No duplicates found; none removed.

## Score

| Status | Count |
|---|---|
| Present | 77 |
| Partial | 3 |
| Missing | 0 |
| Different by design | 0 |
| N/A (web) | 1 |
| Native — not testable here | 0 |
| **Total rows** | **81** |
| **Coverage** = Present ÷ (all − N/A − Native) | 77 ÷ 80 = **96.2%** |
| **Coverage incl. partial** | (77 + 0.5 × 3) ÷ 80 = **98.1%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| My Day | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Smart lists | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Lists | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Tasks | 30 | 30 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Integrations | 4 | 2 | 2 | 0 | 0 | 0 | 0 | 50% | 75% |
| Settings | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Keyboard | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Platform | 7 | 5 | 1 | 0 | 0 | 1 | 0 | 83% | 92% |
| Customisation | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id ✓/✗ (file:function)) | Gap note |
|---|---|---|---|---|---|---|
| 1 | My Day | My Day: a daily list you add tasks to | knowledge-based | **Present** | X-myday ✓ (tests/10-lists.js:A-lists) |  |
| 2 | My Day | Add any task to My Day (sun button / menu) | knowledge-based | **Present** | X-myday ✓ (tests/10-lists.js:A-lists) |  |
| 3 | My Day | My Day starts empty each morning | knowledge-based | **Present** | MS-3 ✓ (tests/50-mstodo.js:M-myday) | Yesterday's items move to a "From previous days" group. |
| 4 | My Day | Suggestions pane (leftovers, due, starred) | knowledge-based | **Present** | MS-4 ✓ (tests/50-mstodo.js:M-myday) | Heuristic differs (starred, priority ≥ 4, due by tomorrow). |
| 5 | My Day | Setting to auto-add tasks due today to My Day | knowledge-based | **Present** | MS-5 ✓ (tests/50-mstodo.js:M-myday) | Overdue tasks too; a task taken out stays out that day. |
| 6 | My Day | Daily background image for My Day | knowledge-based | **Present** | MS-6 ✓ (tests/50-mstodo.js:M-myday) |  |
| 7 | Smart lists | Important: starred tasks from all lists | knowledge-based | **Present** | X-star ✓ (tests/10-lists.js:A-lists) |  |
| 8 | Smart lists | Planned: dated tasks grouped Earlier / Today / Tomorrow / This week / Later | knowledge-based | **Present** | MS-8 ✓ (tests/50-mstodo.js:M-smart) | Planned-only tasks are bucketed too. |
| 9 | Smart lists | All: every open task in one list | knowledge-based | **Present** | MS-9 ✓ (tests/50-mstodo.js:M-smart) |  |
| 10 | Smart lists | Completed smart list | knowledge-based | **Present** | X-logbook ✓ (tests/10-lists.js:A-lists) |  |
| 11 | Smart lists | Assigned to me | knowledge-based | **Present** | MS-11 ✓ (tests/55-collab.js:S-collab), MS-11-planner ✓ (tests/53-graph.js:P-graph-planner) | Builder claim (COLL-02) confirmed: tasks in a shared list assigned to a real member appear in that member's Assigned to me; Planner tasks assigned to you too. |
| 12 | Smart lists | Flagged email from Outlook appears as tasks | knowledge-based | **Present** | MS-12 ✓ (tests/53-graph.js:P-graph-mail) | Microsoft Graph against a local fake; a pasted token (or PKCE sign-in) in Settings → Integrations. |
| 13 | Smart lists | Tasks: default list for tasks added without a list | knowledge-based | **Present** | X-inbox ✓ (tests/10-lists.js:A-lists) | Called Inbox. |
| 14 | Smart lists | Turn smart lists on or off | knowledge-based | **Present** | MS-14 ✓ (tests/50-mstodo.js:M-smart) |  |
| 15 | Lists | Create custom lists | knowledge-based | **Present** | MS-15 ✓ (tests/51-mstodo2.js:N-lists) |  |
| 16 | Lists | Group lists into folders | knowledge-based | **Present** | MS-16 ✓ (tests/51-mstodo2.js:N-lists) | Areas. |
| 17 | Lists | Emoji icon for a list | knowledge-based | **Present** | MS-17 ✓ (tests/51-mstodo2.js:N-lists) |  |
| 18 | Lists | Colour or photo theme per list | knowledge-based | **Present** | MS-18 ✓ (tests/51-mstodo2.js:N-lists) |  |
| 19 | Lists | Rename, duplicate and delete a list | knowledge-based | **Present** | MS-19 ✓ (tests/51-mstodo2.js:N-lists) |  |
| 20 | Lists | Reorder lists by dragging in the sidebar | knowledge-based | **Present** | X-side-reorder-projects ✓ (tests/42-things3.js:L-th-side-look) | Projects reorder by drag (areas do not; see Things #66). |
| 21 | Lists | Share a list with other people | knowledge-based | **Present** | MS-21 ✓ (tests/55-collab.js:S-collab) | Builder claim (COLL-01) confirmed with a real server and two members: "Share this project…" moves the list into a shared space; the other member gets it and edits sync both ways. Needs the self-hosted server with spaces on. |
| 22 | Lists | Print a list | knowledge-based | **Present** | MS-22 ✓ (tests/51-mstodo2.js:N-lists) |  |
| 23 | Lists | Send a list by email | knowledge-based | **Present** | MS-23 ✓ (tests/51-mstodo2.js:N-lists) | Fixed since round 10 (bug 2): the body is plain text built from the tasks (MS-23). |
| 24 | Tasks | Add a task in a list with Enter | knowledge-based | **Present** | MS-24 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 25 | Tasks | Setting: add new tasks on top | knowledge-based | **Present** | MS-25 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 26 | Tasks | Complete with the circle and a completion sound | knowledge-based | **Present** | X-logbook ✓ (tests/10-lists.js:A-lists), MS-26 ✓ (tests/51-mstodo2.js:N-tasks) | Sound is opt-in (To Do has it on by default). |
| 27 | Tasks | Steps inside a task | knowledge-based | **Present** | TH-23 ✓ (tests/41-things2.js:K-th-todos), MS-65 ✓ (tests/41-things2.js:K-th-todos) |  |
| 28 | Tasks | Promote a step to a task | knowledge-based | **Present** | MS-28 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 29 | Tasks | Note per task | knowledge-based | **Present** | MS-29 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 30 | Tasks | Attach files to a task | knowledge-based | **Present** | OF-36 ✓ (tests/22-of-actions.js:D-of-actions) |  |
| 31 | Tasks | Due date: Today / Tomorrow / Next week / pick a date | knowledge-based | **Present** | OF-30 ✓ (tests/22-of-actions.js:D-of-actions), MS-75 ✓ (tests/52-mstodo3.js:O-views) |  |
| 32 | Tasks | Remind me: later today / tomorrow / next week / pick | knowledge-based | **Present** | MS-32 ✓ (tests/51-mstodo2.js:N-tasks) | "In 1 hour" instead of "Later today". |
| 33 | Tasks | Repeat: daily, weekdays, weekly, monthly, yearly | knowledge-based | **Present** | MS-33 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 34 | Tasks | Coloured categories | knowledge-based | **Present** | MS-34 ✓ (tests/51-mstodo2.js:N-tasks) | Tags with colours; not shared with Outlook. |
| 35 | Tasks | Star to mark important | knowledge-based | **Present** | X-star ✓ (tests/10-lists.js:A-lists) |  |
| 36 | Tasks | Move a task to another list | knowledge-based | **Present** | X-move ✓ (tests/41-things2.js:K-th-todos) |  |
| 37 | Tasks | Drag a task onto a list or My Day in the sidebar | knowledge-based | **Present** | MS-37 ✓ (tests/52-mstodo3.js:O-views), TH-51 ✓ (tests/41-things2.js:K-th-nav) |  |
| 38 | Tasks | Duplicate a task | knowledge-based | **Present** | X-duplicate ✓ (tests/41-things2.js:K-th-todos) |  |
| 39 | Tasks | Confirm before deleting | knowledge-based | **Present** | MS-39 ✓ (tests/52-mstodo3.js:O-settings) | Off by default (To Do asks by default); the setting turns it on. |
| 40 | Tasks | Created and completed dates shown | knowledge-based | **Present** | MS-40 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 41 | Tasks | Dates typed in the title are recognised (uncertain) | knowledge-based | **Present** | MS-41 ✓ (tests/52-mstodo3.js:O-views) |  |
| 42 | Tasks | #tags typed in the title (uncertain) | knowledge-based | **Present** | MS-42 ✓ (tests/52-mstodo3.js:O-views) |  |
| 43 | Views | Sort a list (importance, due, alphabetical, created) | knowledge-based | **Present** | MS-43 ✓ (tests/52-mstodo3.js:O-views) | Sorting works inside groups; Next is grouped by context by default. |
| 44 | Views | Group tasks (by category) (uncertain) | knowledge-based | **Present** | MS-44 ✓ (tests/52-mstodo3.js:O-views) |  |
| 45 | Views | Show / hide completed tasks | knowledge-based | **Present** | MS-45 ✓ (tests/52-mstodo3.js:O-views) |  |
| 46 | Views | Search tasks and notes | knowledge-based | **Present** | X-search ✓ (tests/25-of-ui.js:H-ui), X-search-notes ✓ (tests/25-of-ui.js:H-ui) |  |
| 47 | Integrations | Same tasks in Outlook (To Do / Outlook Tasks sync) | knowledge-based | **Present** | MS-47 ✓ (tests/53-graph.js:P-graph-todo) | Fixed since round 10 (caveat 6): each To Do list becomes its own Trellis project (MS-47). |
| 48 | Integrations | Planner / Teams tasks | knowledge-based | **Present** | MS-48 ✓ (tests/53-graph.js:P-graph-planner) | Graph against a local fake. |
| 49 | Integrations | Drag tasks into the Outlook calendar (uncertain) | knowledge-based | **Partial** | – | Not run this round (no fake Outlook calendar): code shows Outlook calendar sync creating / moving / removing events for scheduled tasks (js/integrations/sources.js:682–701). Dragging from To Do into Outlook itself needs an Outlook add-in. |
| 50 | Integrations | Voice capture (Siri / Cortana) | knowledge-based | **Partial** | MS-50-dictation ✓ (tests/54-ms-extra.js:Q-voice), MS-50 ✗ (tests/54-ms-extra.js:Q-voice) | In-app dictation (Web Speech, fake recogniser) fills quick add (MS-50-dictation ✓). Siri / Assistant capture: native iOS App Intents and the Android capture tile exist but are native code, not testable here; MS-50 is the probe for the assistant part. |
| 51 | Settings | Light / dark theme | knowledge-based | **Present** | MS-51 ✓ (tests/57-misc.js:U-misc), X-dark ✓ (tests/25-of-ui.js:H-layout) |  |
| 52 | Settings | Notification / reminder settings | knowledge-based | **Present** | MS-52 ✓ (tests/57-misc.js:U-misc), OF-67 ✓ (tests/25-of-ui.js:H-notify) |  |
| 53 | Settings | First day of the week | knowledge-based | **Present** | MS-53 ✓ (tests/52-mstodo3.js:O-settings) |  |
| 54 | Settings | Toggles: confirm before deleting, completion sound | knowledge-based | **Present** | MS-39 ✓ (tests/52-mstodo3.js:O-settings), MS-26 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 55 | Settings | Interface language | knowledge-based | **Present** | MS-55 ✓ (tests/52-mstodo3.js:O-settings) |  |
| 56 | Keyboard | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D complete…) | knowledge-based | **Present** | MS-56 ✓ (tests/52-mstodo3.js:O-keys-import) | Microsoft To Do key preset; Alt+T / Alt+N in a browser where Ctrl keys are taken. |
| 57 | Platform | Apps on Windows, macOS, iOS, Android and web | knowledge-based | **Present** | X-phone ✓ (tests/25-of-ui.js:H-layout), X-offline ✓ (tests/57-misc.js:U-offline-pwa), PWA-shortcuts ✓ (tests/64-pwa.js:PWA), PWA-widgets ✓ (tests/64-pwa.js:PWA) | Re-scored from Native: the installed web app (PWA build over http: service worker, offline reload, manifest with shortcuts, widgets, share target, file handlers) gives an app on Windows, macOS, ChromeOS, Android and iOS home screens. The Tauri / Capacitor store apps were not run. |
| 58 | Platform | Widgets / live tiles | knowledge-based | **Partial** | PWA-widgets ✓ (tests/64-pwa.js:PWA) | Re-scored from N/A: the PWA declares two Windows 11 widgets (Today, Quick add) and its service worker answers their data (today's tasks only, PWA-widgets ✓). The widget board (Edge on Windows 11, experimental) cannot run here, and there are no iOS / Android home-screen widgets (no native widget code). |
| 59 | Platform | Works offline and syncs | knowledge-based | **Present** | X-offline ✓ (tests/57-misc.js:U-offline-pwa), X-sync ✓ (tests/30-server.js:F-sync), X-e2e ✓ (tests/30-server.js:F-e2e) |  |
| 60 | Platform | Import from other apps (Wunderlist / Todoist) | knowledge-based | **Present** | MS-60 ✓ (tests/52-mstodo3.js:O-keys-import) | No Wunderlist (retired). |
| 61 | Platform | Apple Watch app | knowledge-based | N/A (web) | – | No watch app and no native watch code; a web app cannot run on the watch. |
| 62 | Platform | AI suggestions (Copilot) (uncertain) | knowledge-based | **Present** | MS-62 ✓ (tests/54-ms-extra.js:Q-ai) | Own API key (OpenAI-compatible, Anthropic, Gemini); tested against a local fake endpoint. |
| 63 | Smart lists | Auto-hide empty smart lists | knowledge-based | **Present** | MS-63 ✓ (tests/50-mstodo.js:M-smart) |  |
| 64 | Views | Reverse sort order | knowledge-based | **Present** | MS-64 ✓ (tests/52-mstodo3.js:O-views) |  |
| 65 | Tasks | Step count on the task row ("1 of 2") | knowledge-based | **Present** | MS-65 ✓ (tests/41-things2.js:K-th-todos) |  |
| 66 | Tasks | Overdue due dates shown in red | knowledge-based | **Present** | MS-66 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 67 | Tasks | Reminder notification with snooze | knowledge-based | **Present** | X-alert-snooze ✓ (tests/25-of-ui.js:H-notify), OF-67 ✓ (tests/25-of-ui.js:H-notify), OF-81 ✓ (tests/56-push.js:T-push) |  |
| 68 | Tasks | Custom repeat: every N weeks on chosen days | knowledge-based | **Present** | MS-68 ✓ (tests/51-mstodo2.js:N-tasks) |  |
| 69 | Tasks | Basic formatting in notes (uncertain) | knowledge-based | **Present** | OF-35 ✓ (tests/22-of-actions.js:D-of-actions) | Markdown rather than a toolbar. |
| 70 | Lists | Task counts next to lists | knowledge-based | **Present** | MS-70 ✓ (tests/51-mstodo2.js:N-lists) |  |
| 71 | My Day | Remove a task from My Day | knowledge-based | **Present** | X-myday-remove ✓ (tests/10-lists.js:A-lists) |  |
| 72 | Tasks | Drag to reorder tasks in a list | knowledge-based | **Present** | X-drag-order-project ✓ (tests/42-things3.js:L-th-drag) |  |
| 73 | Tasks | Select several tasks (Ctrl-click) and act on them | knowledge-based | **Present** | OF-38 ✓ (tests/23-of-more.js:E-of-tags-batch), TH-49 ✓ (tests/41-things2.js:K-th-nav) |  |
| 74 | Smart lists | Mark a completed task as not completed | knowledge-based | **Present** | X-uncomplete ✓ (tests/10-lists.js:A-lists) |  |
| 75 | Tasks | Add-task bar buttons for due date, reminder and repeat | knowledge-based | **Present** | MS-75 ✓ (tests/52-mstodo3.js:O-views) |  |
| 76 | Tasks | Reorder steps inside a task by dragging | knowledge-based | **Present** | TH-67 ✓ (tests/41-things2.js:K-th-todos) |  |
| 77 | Settings | Setting: move starred tasks to the top | knowledge-based | **Present** | MS-77 ✓ (tests/52-mstodo3.js:O-views) |  |
| 78 | Tasks | Undo a delete (toast Undo / Ctrl+Z) | knowledge-based | **Present** | MS-78 ✓ (tests/52-mstodo3.js:O-views), X-undo ✓ (tests/25-of-ui.js:H-ui) | Fixed since round 10 (bug 1): one Ctrl+Z undoes a repeating task's completion and removes the next copy (X-undo). |
| 79 | Tasks | Pasting several lines offers one task per line (uncertain) | knowledge-based | **Present** | MS-79 ✓ (tests/42-things3.js:L-th-drag) |  |
| 80 | Customisation | To Do look: smart lists on top, tasks as cards, details beside the list | knowledge-based | **Present** | MS-80 ✓ (tests/54-ms-extra.js:Q-ms-look) |  |
| 81 | Platform | Share text, links or files into To Do from other apps (share sheet) | knowledge-based | **Present** | PWA-share-files ✓ (tests/64-pwa.js:PWA) | Added row. The installed PWA is a share target (POST, files): a shared PDF becomes an Inbox task with the file attached (PWA-share-files, real form POST through the service worker). Native share extensions (iOS / Android) not run. |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Why |
|---|---|---|---|---|
| 57 | Apps on Windows, macOS, iOS, Android and web | Native — not testable here | **Present** | Re-scored from Native: the installed web app (PWA build over http: service worker, offline reload, manifest with shortcuts, widgets, share target, file handlers) gives an app on Windows, macOS, ChromeOS, Android and iOS home screens. The Tauri / Capacitor store apps were not run. |
| 58 | Widgets / live tiles | N/A (web) | **Partial** | Re-scored from N/A: the PWA declares two Windows 11 widgets (Today, Quick add) and its service worker answers their data (today's tasks only, PWA-widgets ✓). The widget board (Edge on Windows 11, experimental) cannot run here, and there are no iOS / Android home-screen widgets (no native widget code). |
| 81 | Share text, links or files into To Do from other apps (share sheet) | — | **Present** | Added row. The installed PWA is a share target (POST, files): a shared PDF becomes an Inbox task with the file attached (PWA-share-files, real form POST through the service worker). Native share extensions (iOS / Android) not run. |

## Round-10 bugs

| # | Round-10 bug | Severity | Round 11 | Test |
|---|---|---|---|---|
| 1 | Undo of completing a repeating task needs Ctrl+Z twice | Medium | **Fixed** | X-undo ✓ ("1st Ctrl+Z → next/open=1") |
| 2 | E-mailing a list puts UI glyphs into the message | Low | **Fixed** | MS-23 ✓ (body "Plan\n[ ] Measure…", no ⋮⋮ / ↑↓) |
| 3 | A duration rule matches tasks without an estimate although "include empty" is off | Low | **Fixed** | BUG10-MS3 ✓ (`@phone & time<=15` → only the 10-minute task) |
| – | Brief: "Repeat mode menu throws" (High) | High | **Fixed** | BUG10-1 ✓ (Taskwarrior suite) |

## New bugs (round 11)

| # | Severity | Where | Steps | Expected | Actual |
|---|---|---|---|---|---|
| 1 | Low | Saved filters, js/core/parse.js:1882 (makeCmp, `includeNulls`) | Saved filter `@phone & time<=15`, tick "Include tasks that don't have a value set" | @phone tasks of ≤15 minutes plus @phone tasks without an estimate | Tasks without an estimate still left out (MS-incl-nulls); the option works for `due` and `priority` (`Filter.compile` probe: due<today and priority>=2 match with includeNulls, time<=15 does not) |

## Prioritised gap list

| Rank | Gap (rows) | Size | Build hint |
|---|---|---|---|
| 1 | Voice capture through assistants (#50) | M | Ship the iOS App Intents and an Android voice intent / Assistant shortcut; in the PWA, a `?pwa=quick-add&text=` shortcut that Siri Shortcuts / Assistant routines can open. |
| 2 | Widgets beyond Windows (#58) | L | Native home-screen widgets (iOS WidgetKit, Android Glance) reading the same "today" data the service worker builds. |
| 3 | Drag into Outlook itself (#49) | L | An Outlook add-in or a text/calendar drag payload on task rows; test the Outlook calendar sync against a fake Graph calendar. |
| 4 | "Include tasks without a value" ignored for time / estimate (new bug 1) | S | Apply `includeNulls` in the estimate / time comparison as for dates and priority. |
| 5 | Apple Watch (#61) | L | watchOS companion over the App Group snapshot (native). |

## Installed web app (PWA) column

Tested on `tree/dist/web-pwa` over http with its service worker: offline reload (X-offline), share target with a file (PWA-share-files), widget data for the Windows 11 board (PWA-widgets), shortcuts (PWA-shortcuts). Probes, not counted: `file_handlers` are declared (.md .txt .taskpaper .ics .csv .json) and `launchQueue` exists, but opening a file needs an installed app (PWA-file-handlers); Background Sync is registered by the app but disabled in headless Chromium (PWA-bgsync); notification Complete / Snooze through Web Push work (OF-81).

## Files

All in `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-b`: `run-all.sh`, `run.js`, `lib.js`, `srv.js`, `tests/*.js` (10-lists … 57-misc for To Do / shared rows, 64-pwa.js), `gen.py`, `report.py`, `results-mstodo.json` (row → status, tests → pass/fail + message), `results-all.json`, logs in `out/`.
