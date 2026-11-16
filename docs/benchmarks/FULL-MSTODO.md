# Full benchmark: Trellis vs Microsoft To Do

- **Reference tool:** Microsoft To Do (closed source)
- **Source basis:** knowledge-based — the help site is unreachable from this container (only GitHub is), so the checklist comes from the auditor's knowledge of Microsoft To Do as of 2025–2026. Rows marked "(uncertain)" are features I am not sure the product has; nothing was invented.
- **Date:** 2026-11-16
- **Trellis commit:** `103e6cb` (branch feat/sync-and-native)
- **Method:** independent audit per RUBRIC.md. Every Present row has a test that ran and passed (Playwright/Chromium, file:///home/user/trellis/app/index.html in local mode, clock pinned to 2026-11-16 10:00, 1280×860; layout rows also at 400×860 and dark mode). Server/sync rows ran the real Node test suites. Any page error fails a check. Scripts: `scratchpad/fullbench/todoist-todo/` — runner `run.js`, tests `t-mstodo.js`, results `results.json`, this report `build.js` + `rows-mstodo.js`.

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 70 | 50 | 9 | 9 | 1 | 0 | 1 | 69 | **72.5%** | **79.0%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same. Tests run for this tool: 43 rows carry a test id; 40 of those pass every check (the rest are failing checks that document a Partial/Missing gap).

**Follow-up (gap closing, same day, branch feat/sync-and-native, uncommitted):** 10 Partial/Missing rows were closed and are marked **Present (fixed)** with the test that proves them — `TT-xx` in `app/test/todo-tt.smoke.js` (new module `app/js/ui-todo-tt.js`). Present is now 50; coverage **72.5%** (79.0% incl. partial). The counts above are recomputed from the full table.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| My Day | 6 | 5 | 0 | 1 | 0 | 0 | 0 | 83.3% | 83.3% |
| Smart lists | 9 | 7 | 1 | 1 | 0 | 0 | 0 | 77.8% | 83.3% |
| Lists | 10 | 7 | 1 | 2 | 0 | 0 | 0 | 70.0% | 75.0% |
| Tasks | 24 | 21 | 1 | 1 | 1 | 0 | 0 | 87.5% | 89.6% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 4 | 0 | 2 | 2 | 0 | 0 | 0 | 0.0% | 25.0% |
| Settings | 5 | 3 | 2 | 0 | 0 | 0 | 0 | 60.0% | 80.0% |
| Keyboard | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0.0% | 50.0% |
| Platform | 6 | 2 | 1 | 2 | 0 | 0 | 1 | 40.0% | 50.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|
| 1 | My Day | My Day: a daily list you add tasks to | knowledge-based | Present | M1 pass (t-mstodo.js); ui-sp.js / ui-base.js BODY.myday |  |
| 2 | My Day | Add any task to My Day (sun button / menu) | knowledge-based | Present | M2 pass (t-mstodo.js); ui-detail.js myday-toggle |  |
| 3 | My Day | My Day starts empty each morning | knowledge-based | Present | M3 pass (t-mstodo.js); ui-sp.js mydaySections "From previous days" | Yesterday's unfinished items are offered in a "From previous days" group rather than vanishing. |
| 4 | My Day | Suggestions pane (leftovers, due today/soon, starred) | knowledge-based | Present | M4 pass (t-mstodo.js); BODY.myday Suggestions | Heuristic differs (starred, priority ≥ 4, due by tomorrow). |
| 5 | My Day | Setting to auto-show tasks due today in My Day | knowledge-based | **Present (fixed)** | TT-15 (app/test/todo-tt.smoke.js) · was: Suggestions include due-today | Settings → Smart lists: "Add tasks due today to My Day" adds due-today and overdue tasks automatically; a task you take out stays out until tomorrow. |
| 6 | My Day | Daily background image for My Day | knowledge-based | Missing | - |  |
| 7 | Smart lists | Important: starred tasks from all lists | knowledge-based | Present | M7 pass (t-mstodo.js); ui-base.js BODY.important |  |
| 8 | Smart lists | Planned: dated tasks grouped Earlier / Today / Tomorrow / This week / Later | knowledge-based | **Present (fixed)** | TT-03 (app/test/todo-tt.smoke.js) · was: BODY.upcoming (per-day for 7/14/30 days) | Planned smart list with Earlier / Today / Tomorrow / This week / Later buckets (due date, or planned date), in date order; adding there dates the task today. |
| 9 | Smart lists | All: every open task in one list | knowledge-based | **Present (fixed)** | TT-04 (app/test/todo-tt.smoke.js) · was: search / saved filter | All smart list: every open task (inbox, next, waiting, someday) grouped by list, completed ones behind a toggle. |
| 10 | Smart lists | Completed smart list | knowledge-based | Present | M10 pass (t-mstodo.js); ui-views.js BODY.history |  |
| 11 | Smart lists | Assigned to me | knowledge-based | Missing | - | No sharing or assignment between people; possible on the web, so not N/A. |
| 12 | Smart lists | Flagged email from Outlook appears as tasks | knowledge-based | Partial | parity.js Gmail label import (connector) | Gmail labels via claude.ai connector; no Outlook flags. |
| 13 | Smart lists | Tasks: default list for tasks added without a list | knowledge-based | Present | M13 pass (t-mstodo.js); Inbox |  |
| 14 | Smart lists | Turn smart lists on or off | knowledge-based | Present | M14 pass (t-mstodo.js); ui-flows.js nav-hide |  |
| 15 | Lists | Create custom lists | knowledge-based | Present | M15 pass (t-mstodo.js); new-project modal |  |
| 16 | Lists | Group lists into folders | knowledge-based | Present | M16 pass (t-mstodo.js); Areas (ui-project.js new-area) |  |
| 17 | Lists | Emoji icon for a list | knowledge-based | Present | M17 pass (t-mstodo.js); bench.js icon picker |  |
| 18 | Lists | Colour or photo theme per list | knowledge-based | Missing | project colour dot; global accent/tint only |  |
| 19 | Lists | Rename, duplicate and delete a list | knowledge-based | Present | M19 pass (t-mstodo.js); ui-project.js edit, pj-dup, pj-del |  |
| 20 | Lists | Reorder lists by dragging in the sidebar | knowledge-based | Partial | T135 FAIL (t-todoist.js); ui-project.js projectsReorder | Order set on the Projects page; sidebar ignores it for lists without an area (Todoist T135). |
| 21 | Lists | Share a list with other people | knowledge-based | Missing | - | Single-user; not N/A on the web. |
| 22 | Lists | Print a list | knowledge-based | **Present (fixed)** | TT-17 (app/test/todo-tt.smoke.js) · was: - | Print list button in list headers; print styles leave only the list. |
| 23 | Lists | Send a list by email | knowledge-based | **Present (fixed)** | TT-17 (app/test/todo-tt.smoke.js) · was: Ctrl+C copies titles (ui-interact.js) | Email list opens a mail (mailto:) with the list title as subject and the tasks as a checklist. |
| 24 | Tasks | Add a task in a list with Enter | knowledge-based | Present | M24 pass (t-mstodo.js); #qa in a project page |  |
| 25 | Tasks | Setting: add new tasks on top | knowledge-based | Missing | - |  |
| 26 | Tasks | Complete with the circle and a completion sound | knowledge-based | **Present (fixed)** | TT-15 (app/test/todo-tt.smoke.js) · was: row toggle; chime() for alerts only | Opt-in completion sound (Settings → Smart lists and completion). |
| 27 | Tasks | Steps inside a task | knowledge-based | Present | M27 pass (t-mstodo.js); ui-detail.js d-newstep, stepDone |  |
| 28 | Tasks | Promote a step to a task | knowledge-based | **Present (fixed)** | TT-05 (app/test/todo-tt.smoke.js) · was: steps: add/toggle/edit/delete only | Each checklist step has a Promote to task button: a new task in the same list (tags, contexts, section kept) and the step leaves the checklist, with Undo. |
| 29 | Tasks | Note per task | knowledge-based | Present | M29 pass (t-mstodo.js); ui-detail.js #d-notes |  |
| 30 | Tasks | Attach files to a task | knowledge-based | Partial | ui-detail.js uploadFiles (CAP.assets) | Only inside claude.ai. |
| 31 | Tasks | Due date: Today / Tomorrow / Next week / pick a date | knowledge-based | Present | M31 pass (t-mstodo.js); ui-detail.js d-qdate + date input |  |
| 32 | Tasks | Remind me: later today / tomorrow / next week / pick | knowledge-based | Present | M32 pass (t-mstodo.js); ui-detail.js remindersEditor | "In 1 hour" instead of "Later today". |
| 33 | Tasks | Repeat: daily, weekdays, weekly, monthly, yearly | knowledge-based | Present | M33 pass (t-mstodo.js); ui-detail.js rec-preset |  |
| 34 | Tasks | Coloured categories | knowledge-based | Present | M34 pass (t-mstodo.js); tags + tagColors | Not shared with Outlook. |
| 35 | Tasks | Star to mark important | knowledge-based | Present | M35 pass (t-mstodo.js); row star button |  |
| 36 | Tasks | Move a task to another list | knowledge-based | Present | M36 pass (t-mstodo.js); ui-detail.js #d-proj |  |
| 37 | Tasks | Drag a task onto a list or My Day in the sidebar | knowledge-based | **Present (fixed)** | TT-06 (app/test/todo-tt.smoke.js) · was: M37 FAIL (t-mstodo.js); ui-interact.js sideTarget (projects, contexts) | Dropping rows on My Day adds them to My Day; dropping on Important stars them (with Undo). |
| 38 | Tasks | Duplicate a task | knowledge-based | Present | M38 pass (t-mstodo.js); ui-detail.js d-dup |  |
| 39 | Tasks | Confirm before deleting | knowledge-based | Different by design | Trash + undo toast | No confirmation; deleted tasks go to a restorable trash instead. |
| 40 | Tasks | Created and completed dates shown | knowledge-based | Present | M40 pass (t-mstodo.js); ui-detail.js footer / d-done-at |  |
| 41 | Tasks | Dates typed in the title are recognised (uncertain) | knowledge-based | Present | M41 pass (t-mstodo.js); parse.js scanDates |  |
| 42 | Tasks | #tags typed in the title (uncertain) | knowledge-based | Present | M42 pass (t-mstodo.js); parse.js (#tag in Mindwtr mode, +tag in Trellis mode) | In the default Trellis mode # means project. |
| 43 | Views | Sort a list (importance, due, alphabetical, created) | knowledge-based | Present | M43 pass (t-mstodo.js); ui-base.js ltb-sort | No "added to My Day" sort. |
| 44 | Views | Group tasks (by category) (uncertain) | knowledge-based | Present | M44 pass (t-mstodo.js); ui-base.js ltb-group tag |  |
| 45 | Views | Show / hide completed tasks | knowledge-based | Present | M45 pass (t-mstodo.js); doneToggle |  |
| 46 | Views | Search tasks and notes | knowledge-based | Present | M46 pass (t-mstodo.js); BODY.search |  |
| 47 | Integrations | Same tasks in Outlook (Outlook Tasks sync) | knowledge-based | Missing | - | Would need Microsoft Graph; possible on the web, so not N/A. |
| 48 | Integrations | Planner / Teams tasks | knowledge-based | Missing | - | Same as row 47. |
| 49 | Integrations | Drag tasks into the Outlook calendar (uncertain) | knowledge-based | Partial | ui-calendar.js time blocking; ICS overlay | Only inside Trellis's own calendar. |
| 50 | Integrations | Voice capture (Siri / Cortana) | knowledge-based | Partial | parity.js dictation; Shortcuts trellis://add |  |
| 51 | Settings | Light / dark theme | knowledge-based | Present | M51 pass (t-mstodo.js); ui-layout.js set-theme |  |
| 52 | Settings | Notification / reminder settings | knowledge-based | Present | M52 pass (t-mstodo.js); Settings → Reminders |  |
| 53 | Settings | First day of the week | knowledge-based | Present | M53 pass (t-mstodo.js); settings.weekStart → calendar |  |
| 54 | Settings | Toggles: confirm before deleting, completion sound | knowledge-based | Partial | TT-15 (app/test/todo-tt.smoke.js) · chime setting (alerts) | Completion sound toggle now exists; there is no confirm-before-deleting toggle (deletes go to a restorable trash with Undo). |
| 55 | Settings | Interface language | knowledge-based | Partial | M55 FAIL (t-mstodo.js); i18n.js; locales/en.json | The language picker exists but only English ships ("More languages coming") (M55). |
| 56 | Keyboard | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D due…) | knowledge-based | Partial | keys.js presets | Different keys; no To Do preset, no My Day key. |
| 57 | Platform | Apps on Windows, macOS, iOS, Android and web | knowledge-based | Native — not testable here | desktop/ Tauri, mobile/ Capacitor; web page tested throughout | Native builds cannot run here. |
| 58 | Platform | Widgets / live tiles | knowledge-based | Missing | - |  |
| 59 | Platform | Works offline and syncs | knowledge-based | Present | M59 pass (t-mstodo.js); N-sync pass (run.js (node harness)); N-authsync pass (run.js (node harness)); storage.js + sync.js |  |
| 60 | Platform | Import from other apps (Wunderlist/Todoist) | knowledge-based | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV | No Wunderlist (retired). |
| 61 | Platform | Apple Watch app | knowledge-based | Missing | - |  |
| 62 | Platform | AI suggestions (Copilot) (uncertain) | knowledge-based | Partial | ui-flows.js CAP.sample | Only inside claude.ai. |
| 63 | Smart lists | Auto-hide empty smart lists | knowledge-based | **Present (fixed)** | TT-15 (app/test/todo-tt.smoke.js) · was: nav-hide is manual only | Setting "Hide empty smart lists": My Day, Today, Important, Tomorrow, Planned and All leave the sidebar while empty. |
| 64 | Views | Reverse sort order | knowledge-based | **Present (fixed)** | TT-16 (app/test/todo-tt.smoke.js) · was: SORTS has no direction toggle | Reverse order toggle in the list toolbar once a sort is chosen, remembered per list. |
| 65 | Tasks | Step count on the task row ("1 of 2") | knowledge-based | Present | M65 pass (t-mstodo.js); row meta n/m |  |
| 66 | Tasks | Overdue due dates shown in red | knowledge-based | Present | M66 pass (t-mstodo.js); .m-over |  |
| 67 | Tasks | Reminder notification with snooze | knowledge-based | Present | M67 pass (t-mstodo.js); reminders.js al-snooze |  |
| 68 | Tasks | Custom repeat: every N weeks on chosen days | knowledge-based | Present | M68 pass (t-mstodo.js); ui-detail.js rec-interval, rec-day |  |
| 69 | Tasks | Basic formatting in notes (bold, lists) (uncertain) | knowledge-based | Present | M69 pass (t-mstodo.js); parity.js notesMarkdownHTML | Markdown rather than a toolbar. |
| 70 | Lists | Task counts next to lists | knowledge-based | Present | M73 pass (t-mstodo.js); ui-base.js projectNav count |  |

## Changed vs previous report (docs/BENCH-CLOSED.md, Microsoft To Do section)

Previous: 62 rows: 36 Present, 15 Partial, 7 Missing, 0 Different, 4 N/A (21 Present rows browser-verified). Now: 70 rows, 40 Present, coverage 58.0% (68.8% incl. partial).

**Status changes (7):**

| # | Feature | Previous | Now | Reason |
|---|---|---|---|---|
| 11 | Assigned to me | N/A (web) | Missing | Collaboration rows (sharing, assignment, Outlook/Planner) are scored Missing, not N/A: they are out of scope for a single-user app but entirely possible on the web, and the rubric reserves N/A for things a web page cannot do. |
| 21 | Share a list with other people | N/A (web) | Missing | Collaboration rows (sharing, assignment, Outlook/Planner) are scored Missing, not N/A: they are out of scope for a single-user app but entirely possible on the web, and the rubric reserves N/A for things a web page cannot do. |
| 39 | Confirm before deleting | Present | Different by design | Trellis never confirms; it achieves the same goal (no accidental loss) with a restorable trash + undo. |
| 47 | Same tasks in Outlook (Outlook Tasks sync) | N/A (web) | Missing | Collaboration rows (sharing, assignment, Outlook/Planner) are scored Missing, not N/A: they are out of scope for a single-user app but entirely possible on the web, and the rubric reserves N/A for things a web page cannot do. |
| 48 | Planner / Teams tasks | N/A (web) | Missing | Collaboration rows (sharing, assignment, Outlook/Planner) are scored Missing, not N/A: they are out of scope for a single-user app but entirely possible on the web, and the rubric reserves N/A for things a web page cannot do. |
| 55 | Interface language | Present | Partial | Only English ships; the picker lists one language. |
| 57 | Apps on Windows, macOS, iOS, Android and web | Present | Native — not testable here | Native builds; rubric scores native-only rows as not testable. |

**Rows added (8):** #63 Auto-hide empty smart lists (Missing); #64 Reverse sort order (Missing); #65 Step count on the task row ("1 of 2") (Present); #66 Overdue due dates shown in red (Present); #67 Reminder notification with snooze (Present); #68 Custom repeat: every N weeks on chosen days (Present); #69 Basic formatting in notes (bold, lists) (Present); #70 Task counts next to lists (Present).

**Rows removed:** none.

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Planned smart list with Earlier / Today / Tomorrow / This week / Later buckets and an "All" list (8, 9) | S | Two of To Do's five default smart lists. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 2 | Promote a step to a task (28) | S | Common To Do action. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 3 | Drop a task on My Day in the sidebar (37) | S | Drag handler already exists for lists. **Closed (TT-xx, app/test/todo-tt.smoke.js).** |
| 4 | Sidebar honours manual list order (20) | S | Same fix as Todoist row 135. |
| 5 | Reverse sort, add-on-top setting, completion sound, auto-hide empty smart lists (64, 25, 26, 63) | S | Small settings users notice. **64, 26, 63 closed; add-on-top (25) open.** |
| 6 | Per-list colour/photo themes and My Day background (18, 6) | M | To Do's signature look. |
| 7 | Ship at least one more language (55) | M | Picker exists with nothing to pick. |
| 8 | Attachments outside claude.ai; print and email a list (30, 22, 23) | M | File storage needs a local/server store. **Print and email (22, 23) closed; attachments (30) open.** |
| 9 | Outlook / Microsoft Graph integration: tasks, flagged email, Planner (47, 12, 48) | L | Big integration. |
| 10 | Sharing and Assigned to me (21, 11) | L | Multi-user model. |
| 11 | Widgets and watch app (58, 61) | L | Native work. |

## Auditor notes

- Collaboration rows (sharing, assignment, Outlook/Planner) are scored Missing, not N/A: they are out of scope for a single-user app but entirely possible on the web, and the rubric reserves N/A for things a web page cannot do.
- Phone-width check (M-400): My Day, Important, Upcoming and Completed have no horizontal scroll at 400px; dark mode checked under Todoist T117.
- Rows 20 and 60 reuse Todoist checks T135 and T115 (same feature).
