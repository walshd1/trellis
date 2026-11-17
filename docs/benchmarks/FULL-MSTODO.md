# Full benchmark (round 6): Trellis vs Microsoft To Do

- **Reference tool:** Microsoft To Do (closed source)
- **Source basis:** knowledge-based. Public docs can't be reached from this container, so the checklist comes from the auditor's knowledge of Microsoft To Do as of 2025–2026. Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-17
- **Trellis commit:** `307fb75` (branch feat/sync-and-native, "WIP: wave 8 AppFlowy"). I audited a frozen `git archive 307fb75` copy (`scratchpad/fullbench/todoist-todo/trellis-r6`); /home/user/trellis was not touched.
- **Round:** 6 (independent re-audit). Earlier reports: `scratchpad/fullbench/round5/FULL-MSTODO.md`, `round4/` … `round1/`. Builder claims ("Present (fixed)" rows and "wave 7" notes) in `docs/benchmarks/FULL-MSTODO.md` were treated as unverified. Every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND6.md. Playwright/Chromium on the frozen app (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860; 400×860 in dark mode for layout. Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Microsoft Graph rows ran against my own Graph fake, on the plain web page and in the PWA rebuilt from the frozen copy. Planner create/delete ran against two versions of the fake: a lenient one, and a faithful one where `/me/planner/tasks` returns only tasks assigned to the user, as Graph documents. Google Calendar used the builders' connector fake, reviewed in round 3. E-mail and ICS fetch ran the real server process (my own SMTP sink and feed server). All round-1 to round-5 checks were re-run on this commit (no regressions). AI rows ran against my own fake Anthropic / OpenAI-compatible endpoints (Messages API, chat completions, audio transcriptions), configured through Settings → AI like a user would. Scripts are in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (parts: node, todoist, mstodo, round2, round3, r4t, r4m, r5t, r5m, r6t, r6m); tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js` … `t-round5.js`, `t-round6.js` (Z = Todoist, ZM = To Do), `s-email.js`, `s-email4.js`, `s-ics5.js`; results `results.json` (copy `results-round6.json`; round 5 in `results-round5-final.json`); logs `run6-*.log`; report `build6.js` + `rows-*-r6.js` (made by `mkrows6.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 6** | 77 | 70 | 3 | 3 | 0 | 0 | 1 | 76 | 92.1% | 94.1% |
| Round 5 (same 77 rows, round-5 statuses) | 77 | 67 | 5 | 4 | 0 | 0 | 1 | 76 | 88.2% | 91.4% |
| Round 4 (same 76 rows, round-4 statuses) | 76 | 66 | 4 | 5 | 0 | 0 | 1 | 75 | 88.0% | 90.7% |
| Round 3 (same 75 rows, round-3 statuses) | 75 | 64 | 6 | 4 | 0 | 0 | 1 | 74 | 86.5% | 90.5% |
| Round 2 (same 74 rows, round-2 statuses) | 74 | 57 | 7 | 8 | 1 | 0 | 1 | 73 | 78.1% | 82.9% |
| Round 1 (same 70 rows, round-1 statuses) | 70 | 40 | 15 | 13 | 1 | 0 | 1 | 69 | 58.0% | 68.8% |
| Builder claim (round-5 statuses + their round-6 claims, 77 rows) | 77 | 69 | 3 | 4 | 0 | 0 | 1 | 76 | 90.8% | 92.8% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator. 75 rows carry a test id, and 70 of those pass every check. The rest are failing checks or INFO probes that document a Partial/Missing gap.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| My Day | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Smart lists | 10 | 9 | 1 | 0 | 0 | 0 | 0 | 90.0% | 95.0% |
| Lists | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| Tasks | 28 | 28 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 4 | 2 | 2 | 0 | 0 | 0 | 0 | 50.0% | 75.0% |
| Settings | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Keyboard | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 6 | 3 | 0 | 2 | 0 | 0 | 1 | 60.0% | 60.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r6) | r5 | r4 | r3 | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | My Day | My Day: a daily list you add tasks to | knowledge-based | Present | Present | Present | Present | Present | Present | M1 pass (t-mstodo.js); ui-sp.js / ui-base.js BODY.myday |  |
| 2 | My Day | Add any task to My Day (sun button / menu) | knowledge-based | Present | Present | Present | Present | Present | Present | M2 pass (t-mstodo.js); ui-detail.js myday-toggle |  |
| 3 | My Day | My Day starts empty each morning | knowledge-based | Present | Present | Present | Present | Present | Present | M3 pass (t-mstodo.js); ui-sp.js mydaySections "From previous days" | Yesterday's unfinished items are offered in a "From previous days" group rather than vanishing. |
| 4 | My Day | Suggestions pane (leftovers, due today/soon, starred) | knowledge-based | Present | Present | Present | Present | Present | Present | M4 pass (t-mstodo.js); BODY.myday Suggestions | Heuristic differs (starred, priority ≥ 4, due by tomorrow). |
| 5 | My Day | Setting to auto-show tasks due today in My Day | knowledge-based | Present | Present | Present | Present | Present | Partial | Q5 pass (t-round2.js); ui-todo-tt.js autoMyDay setting | Overdue tasks are added too; a task you take out stays out for the day (checked across a reload). |
| 6 | My Day | Daily background image for My Day | knowledge-based | Present | Present | Present | Present | Missing | Missing | Q6 pass (t-round2.js); U6 pass (t-round3.js); ui-extra.js listThemes.myday = daily | Background on by default, changes each day, palette picks presets/colours/photo. |
| 7 | Smart lists | Important: starred tasks from all lists | knowledge-based | Present | Present | Present | Present | Present | Present | M7 pass (t-mstodo.js); ui-base.js BODY.important |  |
| 8 | Smart lists | Planned: dated tasks grouped Earlier / Today / Tomorrow / This week / Later | knowledge-based | Present | Present | Present | Present | Present | Partial | Q8 pass (t-round2.js); ui-todo-tt.js Planned smart list | Planned-only tasks are bucketed too. |
| 9 | Smart lists | All: every open task in one list | knowledge-based | Present | Present | Present | Present | Present | Partial | Q9 pass (t-round2.js); ui-todo-tt.js All smart list |  |
| 10 | Smart lists | Completed smart list | knowledge-based | Present | Present | Present | Present | Present | Present | M10 pass (t-mstodo.js); ui-views.js BODY.history |  |
| 11 | Smart lists | Assigned to me | knowledge-based | Partial (improved) (wave 9, W9D-09) | Missing | Missing | Missing | Missing | Missing | ZM48 pass (t-round6.js); G-share INFO (run.js code probe); integrations-extra.js SOURCES.planner (GET /me/planner/tasks = tasks assigned to me) | Re-scored (judgment, not only code): To Do's "Assigned to me" list shows Planner tasks assigned to you. Trellis's Planner source imports exactly those (a task assigned to someone else stays out; ZM48), into the Planner project rather than a smart list. Assignment inside shared To Do lists is missing (no sharing). **Wave 9 (W9D-09):** an “Assigned to me” list (Extras, can be moved to Smart lists): open Planner tasks assigned to you, grouped by plan and bucket, plus tasks whose person is your own name. Left: assignment inside shared To Do lists (no list sharing). |
| 12 | Smart lists | Flagged email from Outlook appears as tasks | knowledge-based | Present | Present | Present | Present | Partial | Partial | U12 pass (t-round3.js); W12 pass (t-round4.js); Y-modal pass (t-round5.js); integrations-extra.js SOURCES.outlookMail (web page, apps/PWA; via the sync server on claude.ai) | Flagged mail becomes tasks with an "Open in Outlook" link; completing marks the flag complete (W12, my Graph fake). Round-4 bug fixed: completing the last flagged-mail task in its project no longer opens the next-action prompt, while a plain project still asks (Y-modal). Unverified against the real service. |
| 13 | Smart lists | Tasks: default list for tasks added without a list | knowledge-based | Present | Present | Present | Present | Present | Present | M13 pass (t-mstodo.js); Inbox |  |
| 14 | Smart lists | Turn smart lists on or off | knowledge-based | Present | Present | Present | Present | Present | Present | M14 pass (t-mstodo.js); ui-flows.js nav-hide |  |
| 15 | Lists | Create custom lists | knowledge-based | Present | Present | Present | Present | Present | Present | M15 pass (t-mstodo.js); new-project modal |  |
| 16 | Lists | Group lists into folders | knowledge-based | Present | Present | Present | Present | Present | Present | M16 pass (t-mstodo.js); Areas (ui-project.js new-area) |  |
| 17 | Lists | Emoji icon for a list | knowledge-based | Present | Present | Present | Present | Present | Present | M17 pass (t-mstodo.js); bench.js icon picker |  |
| 18 | Lists | Colour or photo theme per list | knowledge-based | Present | Present | Present | Present | Missing | Missing | Q18 pass (t-round2.js); U18 pass (t-round3.js); U18d pass (t-round3.js); ui-extra.js project.theme / settings.listThemes | Colour or picture per list and per smart list, kept after reload, readable in dark mode at 400 px. |
| 19 | Lists | Rename, duplicate and delete a list | knowledge-based | Present | Present | Present | Present | Present | Present | M19 pass (t-mstodo.js); ui-project.js edit, pj-dup, pj-del |  |
| 20 | Lists | Reorder lists by dragging in the sidebar | knowledge-based | Present | Present | Present | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); sidebar manual order + sidebar drag |  |
| 21 | Lists | Share a list with other people | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); - | Single-user; not N/A on the web. |
| 22 | Lists | Print a list | knowledge-based | Present | Present | Present | Present | Present | Missing | Q22 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 23 | Lists | Send a list by email | knowledge-based | Present | Present | Present | Present | Present | Partial | Q23 pass (t-round2.js); ui-todo-tt.js tt-mail (mailto:) |  |
| 24 | Tasks | Add a task in a list with Enter | knowledge-based | Present | Present | Present | Present | Present | Present | M24 pass (t-mstodo.js); #qa in a project page |  |
| 25 | Tasks | Setting: add new tasks on top | knowledge-based | Present | Present | Present | Present | Present | Missing | Q25 pass (t-round2.js); ui-sp-vik.js spvAddTop (Settings → Quick add; add-bar toggle) | Applies to tasks added from the main composer. |
| 26 | Tasks | Complete with the circle and a completion sound | knowledge-based | Present | Present | Present | Present | Present | Partial | Q26 pass (t-round2.js); ui-todo-tt.js completeSound | Opt-in (To Do has it on by default). |
| 27 | Tasks | Steps inside a task | knowledge-based | Present | Present | Present | Present | Present | Present | M27 pass (t-mstodo.js); ui-detail.js d-newstep, stepDone |  |
| 28 | Tasks | Promote a step to a task | knowledge-based | Present | Present | Present | Present | Present | Missing | Q28 pass (t-round2.js); ui-todo-tt.js step-promote |  |
| 29 | Tasks | Note per task | knowledge-based | Present | Present | Present | Present | Present | Present | M29 pass (t-mstodo.js); ui-detail.js #d-notes |  |
| 30 | Tasks | Attach files to a task | knowledge-based | Present | Present | Present | Present | Present | Partial | Q30 pass (t-round2.js); ZM30 pass (t-round6.js); mindwtr-gaps.js localAttach + wave7-data.js IndexedDB file store | Local mode: a 20 MB file attaches from the task details and comes back byte-for-byte after a reload (ZM30, wave-7 IndexedDB store; cap 50 MB by default, To Do: 25 MB). |
| 31 | Tasks | Due date: Today / Tomorrow / Next week / pick a date | knowledge-based | Present | Present | Present | Present | Present | Present | M31 pass (t-mstodo.js); ui-detail.js d-qdate + date input |  |
| 32 | Tasks | Remind me: later today / tomorrow / next week / pick | knowledge-based | Present | Present | Present | Present | Present | Present | M32 pass (t-mstodo.js); ui-detail.js remindersEditor | "In 1 hour" instead of "Later today". |
| 33 | Tasks | Repeat: daily, weekdays, weekly, monthly, yearly | knowledge-based | Present | Present | Present | Present | Present | Present | M33 pass (t-mstodo.js); ui-detail.js rec-preset |  |
| 34 | Tasks | Coloured categories | knowledge-based | Present | Present | Present | Present | Present | Present | M34 pass (t-mstodo.js); tags + tagColors | Not shared with Outlook. |
| 35 | Tasks | Star to mark important | knowledge-based | Present | Present | Present | Present | Present | Present | M35 pass (t-mstodo.js); row star button |  |
| 36 | Tasks | Move a task to another list | knowledge-based | Present | Present | Present | Present | Present | Present | M36 pass (t-mstodo.js); ui-detail.js #d-proj |  |
| 37 | Tasks | Drag a task onto a list or My Day in the sidebar | knowledge-based | Present | Present | Present | Present | Present | Partial | M37 pass (t-mstodo.js); Q37 pass (t-round2.js); ui-todo-tt.js STATUS_DROP myday/important | My Day and Important sit in the collapsed "Extras" sidebar group by default; once it is open, drops work. |
| 38 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | Present | Present | Present | M38 pass (t-mstodo.js); ui-detail.js d-dup |  |
| 39 | Tasks | Confirm before deleting | knowledge-based | Present | Present | Present | Present | Different by design | Different by design | U54 pass (t-round3.js); W39 pass (t-round4.js); fixes-data.js confirmDelete | Choosing the Microsoft To Do key preset turns "Confirm before deleting" on (To Do default); the delete button then needs a second click (W39). |
| 40 | Tasks | Created and completed dates shown | knowledge-based | Present | Present | Present | Present | Present | Present | M40 pass (t-mstodo.js); ui-detail.js footer / d-done-at |  |
| 41 | Tasks | Dates typed in the title are recognised (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | M41 pass (t-mstodo.js); parse.js scanDates |  |
| 42 | Tasks | #tags typed in the title (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | M42 pass (t-mstodo.js); parse.js (#tag in Mindwtr mode, +tag in Trellis mode) | In the default Trellis mode # means project. |
| 43 | Views | Sort a list (importance, due, alphabetical, created) | knowledge-based | Present | Present | Present | Present | Present | Present | M43 pass (t-mstodo.js); ui-base.js ltb-sort | No "added to My Day" sort. |
| 44 | Views | Group tasks (by category) (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | M44 pass (t-mstodo.js); ui-base.js ltb-group tag |  |
| 45 | Views | Show / hide completed tasks | knowledge-based | Present | Present | Present | Present | Present | Present | M45 pass (t-mstodo.js); doneToggle |  |
| 46 | Views | Search tasks and notes | knowledge-based | Present | Present | Present | Present | Present | Present | M46 pass (t-mstodo.js); BODY.search |  |
| 47 | Integrations | Same tasks in Outlook (Outlook Tasks sync) | knowledge-based | Present | Present | Present | Partial | Missing | Missing | U47 pass (t-round3.js); W47-web pass (t-round4.js); W47-pwa pass (t-round4.js); integrations-extra.js SOURCES.mstodo push:true (Graph PATCH/POST/DELETE) | Two-way with my Graph fake, on the plain web page and in the PWA: Trellis rename + notes + importance + due → PATCH; a task added in the To Do project → POST (no duplicate after the next sync); delete → DELETE and never re-imported; a rename made in To Do comes back (W47-*). Unverified against the real service. |
| 48 | Integrations | Planner / Teams tasks | knowledge-based | Present (fixed) (wave 9, W9D-09) | Partial | Partial | Partial | Missing | Missing | U48 pass (t-round3.js); W48 pass (t-round4.js); Y48 pass (t-round5.js); Y48f pass (t-round5.js); ZM48 pass (t-round6.js); integrations-extra.js SOURCES.planner (GET /me, assignments, /planner/plans/{id}/tasks) + wave6-data.js "Microsoft Planner: new tasks" | Round-5 bug fixed. Faithful Graph fake (GET /me; /me/planner/tasks = tasks assigned to me; ETags on PATCH/DELETE): tasks assigned to me import, someone else's do not; two tasks added in Trellis are POSTed to the chosen plan/bucket with an assignment for the signed-in user and stay in the feed with no duplicate; completing one sends percentComplete 100 with the ETag; deleting the other sends DELETE with the ETag and it is not re-imported (ZM48; Y48f also passes now). Edits as before (W48). Minor: the plan and bucket name are not shown on imported tasks (ZM48ctx); no Teams-specific UI. Unverified against the real service. **Wave 9 (W9D-09):** imported Planner tasks show “plan · bucket” (row and details); with a default plan, unassigned plan tasks import only when the source opts in (“Also import the plan's unassigned tasks”, off by default; W7D-01 updated). |
| 49 | Integrations | Drag tasks into the Outlook calendar (uncertain) | knowledge-based | Partial | Partial | Partial | Partial | Partial | Partial | ui-calendar.js time blocking; ICS overlay | With Outlook calendar sync on (apps/PWA), scheduling a task on Trellis's calendar creates/moves its Outlook event (S97 in the Todoist report); no dragging into Outlook itself. |
| 50 | Integrations | Voice capture (Siri / Cortana) | knowledge-based | Partial | Partial | Partial | Partial | Partial | Partial | W50 INFO (t-round4.js); parity.js dictation; Shortcuts trellis://add | In-app dictation now also works through the Web Speech API (fake recogniser filled quick add, W50). No Siri/Cortana/assistant integration beyond the Shortcuts URL. |
| 51 | Settings | Light / dark theme | knowledge-based | Present | Present | Present | Present | Present | Present | M51 pass (t-mstodo.js); ui-layout.js set-theme |  |
| 52 | Settings | Notification / reminder settings | knowledge-based | Present | Present | Present | Present | Present | Present | M52 pass (t-mstodo.js); Settings → Reminders |  |
| 53 | Settings | First day of the week | knowledge-based | Present | Present | Present | Present | Present | Present | M53 pass (t-mstodo.js); settings.weekStart → calendar |  |
| 54 | Settings | Toggles: confirm before deleting, completion sound | knowledge-based | Present | Present | Present | Present | Partial | Partial | Q26 pass (t-round2.js); U54 pass (t-round3.js); W39 pass (t-round4.js); fixes-data.js confirmDelete; ui-todo-tt.js completeSound | Both toggles exist and work; confirm-delete is off by default. |
| 55 | Settings | Interface language | knowledge-based | Present | Present | Present | Present | Partial | Partial | M55 pass (t-mstodo.js); Q55 pass (t-round2.js); U55 pass (t-round3.js); W55 pass (t-round4.js); i18n-extra.js + locales/{es,de,fr,pt-BR,ar} | 15 languages plus "auto" (W55); with German the sidebar, My Day header and dates switch (U55). |
| 56 | Keyboard | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D due…) | knowledge-based | Present | Present | Present | Present | Partial | Partial | U56 pass (t-round3.js); ui-extra.js key preset mstodo | Alt+T My Day, Ctrl+I important, Ctrl+D complete, Alt+N new task, Ctrl+L new list. In a browser Ctrl+N/Ctrl+T stay with the browser, so the Alt keys stand in. |
| 57 | Platform | Apps on Windows, macOS, iOS, Android and web | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ Tauri, mobile/ Capacitor; web page tested throughout | Native builds cannot run here. |
| 58 | Platform | Widgets / live tiles | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 59 | Platform | Works offline and syncs | knowledge-based | Present | Present | Present | Present | Present | Present | M59 pass (t-mstodo.js); N-sync pass (run.js node harness); N-authsync pass (run.js node harness); storage.js + sync.js |  |
| 60 | Platform | Import from other apps (Wunderlist/Todoist) | knowledge-based | Present | Present | Present | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV | No Wunderlist (retired). |
| 61 | Platform | Apple Watch app | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | G-watch INFO (run.js code probe); - |  |
| 62 | Platform | AI suggestions (Copilot) (uncertain) | knowledge-based | Present | Partial | Partial | Partial | Partial | Partial | ZM62 pass (t-round6.js); Z105 pass (t-round6.js); appflowy-ai.js web provider (Settings → AI) → CAP.sample; ui-detail.js ai-steps | Outside claude.ai now: with my fake OpenAI-compatible endpoint and a key in Settings → AI, "Suggest steps" proposes 3 steps that are added to the task (ZM62); the Anthropic path and AI brain dump work too (Z105). Needs the user's own API key (Copilot comes with the Microsoft 365 licence). Unverified against the real service. |
| 63 | Smart lists | Auto-hide empty smart lists | knowledge-based | Present | Present | Present | Present | Present | Missing | Q63 pass (t-round2.js); ui-todo-tt.js hideEmptySmart |  |
| 64 | Views | Reverse sort order | knowledge-based | Present | Present | Present | Present | Present | Missing | Q64 pass (t-round2.js); ui-todo-tt.js tt-rev | Reverses within each group when the list is grouped. |
| 65 | Tasks | Step count on the task row ("1 of 2") | knowledge-based | Present | Present | Present | Present | Present | Present | M65 pass (t-mstodo.js); row meta n/m |  |
| 66 | Tasks | Overdue due dates shown in red | knowledge-based | Present | Present | Present | Present | Present | Present | M66 pass (t-mstodo.js); .m-over |  |
| 67 | Tasks | Reminder notification with snooze | knowledge-based | Present | Present | Present | Present | Present | Present | M67 pass (t-mstodo.js); reminders.js al-snooze |  |
| 68 | Tasks | Custom repeat: every N weeks on chosen days | knowledge-based | Present | Present | Present | Present | Present | Present | M68 pass (t-mstodo.js); ui-detail.js rec-interval, rec-day |  |
| 69 | Tasks | Basic formatting in notes (bold, lists) (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | M69 pass (t-mstodo.js); parity.js notesMarkdownHTML | Markdown rather than a toolbar. |
| 70 | Lists | Task counts next to lists | knowledge-based | Present | Present | Present | Present | Present | Present | M73 pass (t-mstodo.js); ui-base.js projectNav count |  |
| 71 | My Day | Remove a task from My Day | knowledge-based | Present | Present | Present | Present | Present | (new row) | Q71 pass (t-round2.js); ui-detail.js myday-toggle |  |
| 72 | Tasks | Drag to reorder tasks in a list | knowledge-based | Present | Present | Present | Present | Present | (new row) | Q72 pass (t-round2.js); ui-project.js listReorder |  |
| 73 | Tasks | Select several tasks (Ctrl-click) and act on them together | knowledge-based | Present | Present | Present | Present | Present | (new row) | Q73 pass (t-round2.js); ui-interact.js selection; bulk bar |  |
| 74 | Smart lists | Mark a completed task as not completed | knowledge-based | Present | Present | Present | Present | Present | (new row) | Q74 pass (t-round2.js); ui-views.js history toggle → reopenTask |  |
| 75 | Tasks | Add-task bar buttons for due date, reminder and repeat | knowledge-based | Present | Present | Present | Partial | (new row) | (new row) | U75 pass (t-round3.js); W75 pass (t-round4.js); wave5-ui.js add-task bar (Add due date / Remind me / Repeat) | Due (Today/Tomorrow/Next week/pick), Remind me (Later today/Tomorrow 9:00/Next week/pick) and Repeat (Daily/Weekdays/Weekly/Monthly/Yearly) show as chips and apply to the next task (W75); fits at 400 px dark (L400b). |
| 76 | Tasks | Reorder steps inside a task by dragging | knowledge-based | Present | Present | Missing | (new row) | (new row) | (new row) | W76 pass (t-round4.js); Y76 pass (t-round5.js); wave6-ui.js step grips (W6U.moveStep) | Dragging a step by its grip or by its row moves it (real mouse); grip + ↑/↓ and Alt+↑/↓ in the step text move it from the keyboard, focus stays and the move is announced; the order survives a reload (Y76). |
| 77 | Settings | Setting: move starred (important) tasks to the top of lists | knowledge-based | Present ¹ | Partial | (new row) | (new row) | (new row) | (new row) | ZM77 pass (t-round6.js); wave7-ui.js starredTop (Settings → General → Starred tasks) | Round-5 gap fixed: the setting is off by default; switched on, starred open tasks move to the top of the project list, Next and My Day while the rest keep their manual order (A,B,D under C,E); a completed starred task drops out of the top; the setting survives a reload (ZM77). |

¹ Builders claim this row is fixed or improved since round 5 (see "Builder claims").

## Changed vs round 5

Round 5 (commit c5b1d82): 77 rows, 67 Present, 88.2% (91.4% incl. partial). Round 6 (commit 307fb75): 77 rows, 70 Present, 92.1% (94.1% incl. partial).

**Status changes (4):**

| # | Feature | Round 5 | Round 6 | Reason / evidence |
|---|---|---|---|---|
| 11 | Assigned to me | Missing | Partial | Re-scored (judgment, not only code): To Do's "Assigned to me" list shows Planner tasks assigned to you. Trellis's Planner source imports exactly those (a task assigned to someone else stays out; ZM48), into the Planner project rather than a smart list. Assignment inside shared To Do lists is missing (no sharing). (ZM48, G-share) |
| 48 | Planner / Teams tasks | Partial | Present | Round-5 bug fixed. Faithful Graph fake (GET /me; /me/planner/tasks = tasks assigned to me; ETags on PATCH/DELETE): tasks assigned to me import, someone else's do not; two tasks added in Trellis are POSTed to the chosen plan/bucket with an assignment for the signed-in user and stay in the feed with no duplicate; completing one sends percentComplete 100 with the ETag; deleting the other sends DELETE with the ETag and it is not re-imported (ZM48; Y48f also passes now). Edits as before (W48). Minor: the plan and bucket name are not shown on imported tasks (ZM48ctx); no Teams-specific UI. Unverified against the real service. (U48, W48, Y48, Y48f, ZM48) |
| 62 | AI suggestions (Copilot) | Partial | Present | Outside claude.ai now: with my fake OpenAI-compatible endpoint and a key in Settings → AI, "Suggest steps" proposes 3 steps that are added to the task (ZM62); the Anthropic path and AI brain dump work too (Z105). Needs the user's own API key (Copilot comes with the Microsoft 365 licence). Unverified against the real service. (ZM62, Z105) |
| 77 | Setting: move starred (important) tasks to the top of lists | Partial | Present | Round-5 gap fixed: the setting is off by default; switched on, starred open tasks move to the top of the project list, Next and My Day while the rest keep their manual order (A,B,D under C,E); a completed starred task drops out of the top; the setting survives a reload (ZM77). (ZM77) |

**Re-scored by judgment:** #11 "Assigned to me" Missing → Partial. To Do's list is fed largely by Planner assignments, and Trellis's Planner source imports exactly the tasks assigned to me (ZM48). Shared-list assignment is still missing. **Not a status change:** #30 keeps Present, and the round-5 note about the 5 MB cap is outdated: 20 MB now works (ZM30).

**Rows added (0):** none.

**Rows removed:** none.

**Regressions vs round 5:** none. Every round-1 to round-5 check that passed in round 5 still passes on 307fb75 (`run6-*.log`; results-round5-final.json compared with results.json). Three round-5 checks now pass: X146, Y48f and X145c. Each claimed row also got its own behaviour test in t-round6.js.

## Builder claims

Builders claim 2 row statuses as fixed or improved for round 6. Confirmed at (or above) the claimed status: 2 (#48, #77). Not confirmed: 0.

### Builder claims not confirmed

None at row level.

- **#48** confirmed against my faithful Graph fake. It provides GET /me; /me/planner/tasks returns only tasks assigned to the user; ETags are enforced. Create (with an assignment), completion and delete all reach Planner, with no duplicates and no re-import (ZM48, Y48f). Minor: the plan/bucket name is not shown on imported tasks (ZM48ctx).
- **#77** confirmed. The setting is off by default. When on, starred tasks go first in the project list, Next and My Day while the manual order below them stays, and the setting survives a reload (ZM77).
- **#30** wave-7 note (files up to 50 MB in IndexedDB): confirmed with a 20 MB file (ZM30).
- **Not claimed, but improved by wave 8:** #62 AI suggestions now work outside claude.ai with the user's own key: Partial → Present (ZM62, Z105).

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
| 1 | Show the plan and bucket on imported Planner tasks, and offer an "Assigned to me" smart list (48, 11) | S | Planner tasks arrive without their plan context, in a project instead of a smart list. |
| 2 | Live check of the Graph and AI integrations against a real Microsoft 365 tenant / AI account (12, 47, 48, 62) | S | All evidence comes from fakes. |
| 3 | Voice capture through assistants (Siri / Cortana / Google), beyond dictation and the Shortcuts URL (50) | M | Only in-app dictation exists. |
| 4 | Assignment inside shared lists (11) | L | Needs a multi-user model. |
| 5 | Share a list with other people (21) | L | Needs a multi-user model. |
| 6 | Drag tasks into Outlook itself (49) | L | Needs an Outlook add-in. Trellis calendar → Outlook event already works. |
| 7 | Widgets / live tiles (58) | L | Native work. |
| 8 | Apple Watch app (61) | L | Native work. |
| 9 | Native apps verified on real devices (57) | L | Desktop and mobile builds can't run in this container. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: they are out of scope for a single-user app but possible on the web.
- Row 49 refers to the Todoist report's S97/V97 (Outlook calendar sync).
- Checklist: I re-checked it and added no rows. Copilot (#62) covers the AI features, and "Assigned to me" (#11) covers Planner assignments.
- Planner fidelity: my round-6 fake (t-round6.js plannerFake6) adds GET /me, /planner/plans/{id}/tasks, a task assigned to someone else, an unassigned plan task, and ETag checks on PATCH and DELETE.
- AI (#62) needs the user's own API key on the web, while Copilot comes with a Microsoft 365 licence. I count this as the same user goal reached through a different mechanism.
