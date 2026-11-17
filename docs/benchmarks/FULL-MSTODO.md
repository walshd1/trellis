# Full benchmark (round 5): Trellis vs Microsoft To Do

- **Reference tool:** Microsoft To Do (closed source)
- **Source basis:** knowledge-based. Public docs can't be reached from this container, so the checklist comes from the auditor's knowledge of Microsoft To Do as of 2025–2026. Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-17
- **Trellis commit:** `c5b1d82` (branch feat/sync-and-native). I audited a frozen `git archive c5b1d82` copy (`scratchpad/fullbench/todoist-todo/src`), so translation-only commits made during the audit don't affect the results.
- **Round:** 5 (independent re-audit). Earlier reports: `scratchpad/fullbench/round4/FULL-MSTODO.md`, `round3/`, `round2/`, `round1/`. Builder claims ("Present (fixed)" / "Partial (improved)", "Wave 6" notes) in `docs/benchmarks/FULL-MSTODO.md` were treated as unverified. Every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND5.md. Playwright/Chromium on the frozen app (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860; 400×860 in dark mode for layout. Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Microsoft Graph rows ran against my own Graph fake, on the plain web page and in the PWA rebuilt from the frozen copy. Planner create/delete ran against two versions of the fake: a lenient one, and a faithful one where `/me/planner/tasks` returns only tasks assigned to the user, as Graph documents. Google Calendar used the builders' connector fake, reviewed in round 3. E-mail and ICS fetch ran the real server process (my own SMTP sink and feed server). All round-1 to round-4 checks were re-run on this commit. Scripts are in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (parts: node, todoist, mstodo, round2, round3, r4t, r4m, r5t, r5m); tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js`, `t-round3.js`, `t-round4.js`, `t-round5.js` (X = Todoist, Y = To Do), `s-email.js`, `s-email4.js`, `s-ics5.js`; results `results.json` (copy `results-round5.json`; round 4 in `results-round4.json`); logs `run5-*.log`; report `build5.js` + `rows-*-r5.js` (made by `mkrows5.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 5** | 77 | 67 | 5 | 4 | 0 | 0 | 1 | 76 | 88.2% | 91.4% |
| Round 4 (same 76 rows, round-4 statuses) | 76 | 66 | 4 | 5 | 0 | 0 | 1 | 75 | 88.0% | 90.7% |
| Round 3 (same 75 rows, round-3 statuses) | 75 | 64 | 6 | 4 | 0 | 0 | 1 | 74 | 86.5% | 90.5% |
| Round 2 (same 74 rows, round-2 statuses) | 74 | 57 | 7 | 8 | 1 | 0 | 1 | 73 | 78.1% | 82.9% |
| Round 1 (same 70 rows, round-1 statuses) | 70 | 40 | 15 | 13 | 1 | 0 | 1 | 69 | 58.0% | 68.8% |
| Builder claim (round-4 statuses + their round-5 claims, 76 rows) | 76 | 67 | 4 | 4 | 0 | 0 | 1 | 75 | 89.3% | 92.0% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator. 74 rows carry a test id, and 67 of those pass every check. The rest are failing checks or INFO probes that document a Partial/Missing gap.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| My Day | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Smart lists | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| Lists | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| Tasks | 28 | 28 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 4 | 1 | 3 | 0 | 0 | 0 | 0 | 25.0% | 62.5% |
| Settings | 6 | 5 | 1 | 0 | 0 | 0 | 0 | 83.3% | 91.7% |
| Keyboard | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 6 | 2 | 1 | 2 | 0 | 0 | 1 | 40.0% | 50.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r5) | r4 | r3 | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | My Day | My Day: a daily list you add tasks to | knowledge-based | Present | Present | Present | Present | Present | M1 pass (t-mstodo.js); ui-sp.js / ui-base.js BODY.myday |  |
| 2 | My Day | Add any task to My Day (sun button / menu) | knowledge-based | Present | Present | Present | Present | Present | M2 pass (t-mstodo.js); ui-detail.js myday-toggle |  |
| 3 | My Day | My Day starts empty each morning | knowledge-based | Present | Present | Present | Present | Present | M3 pass (t-mstodo.js); ui-sp.js mydaySections "From previous days" | Yesterday's unfinished items are offered in a "From previous days" group rather than vanishing. |
| 4 | My Day | Suggestions pane (leftovers, due today/soon, starred) | knowledge-based | Present | Present | Present | Present | Present | M4 pass (t-mstodo.js); BODY.myday Suggestions | Heuristic differs (starred, priority ≥ 4, due by tomorrow). |
| 5 | My Day | Setting to auto-show tasks due today in My Day | knowledge-based | Present | Present | Present | Present | Partial | Q5 pass (t-round2.js); ui-todo-tt.js autoMyDay setting | Overdue tasks are added too; a task you take out stays out for the day (checked across a reload). |
| 6 | My Day | Daily background image for My Day | knowledge-based | Present | Present | Present | Missing | Missing | Q6 pass (t-round2.js); U6 pass (t-round3.js); ui-extra.js listThemes.myday = daily | Background on by default, changes each day, palette picks presets/colours/photo. |
| 7 | Smart lists | Important: starred tasks from all lists | knowledge-based | Present | Present | Present | Present | Present | M7 pass (t-mstodo.js); ui-base.js BODY.important |  |
| 8 | Smart lists | Planned: dated tasks grouped Earlier / Today / Tomorrow / This week / Later | knowledge-based | Present | Present | Present | Present | Partial | Q8 pass (t-round2.js); ui-todo-tt.js Planned smart list | Planned-only tasks are bucketed too. |
| 9 | Smart lists | All: every open task in one list | knowledge-based | Present | Present | Present | Present | Partial | Q9 pass (t-round2.js); ui-todo-tt.js All smart list |  |
| 10 | Smart lists | Completed smart list | knowledge-based | Present | Present | Present | Present | Present | M10 pass (t-mstodo.js); ui-views.js BODY.history |  |
| 11 | Smart lists | Assigned to me | knowledge-based | Missing | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); - | No sharing or assignment between people; possible on the web, so not N/A. |
| 12 | Smart lists | Flagged email from Outlook appears as tasks | knowledge-based | Present | Present | Present | Partial | Partial | U12 pass (t-round3.js); W12 pass (t-round4.js); Y-modal pass (t-round5.js); integrations-extra.js SOURCES.outlookMail (web page, apps/PWA; via the sync server on claude.ai) | Flagged mail becomes tasks with an "Open in Outlook" link; completing marks the flag complete (W12, my Graph fake). Round-4 bug fixed: completing the last flagged-mail task in its project no longer opens the next-action prompt, while a plain project still asks (Y-modal). Unverified against the real service. |
| 13 | Smart lists | Tasks: default list for tasks added without a list | knowledge-based | Present | Present | Present | Present | Present | M13 pass (t-mstodo.js); Inbox |  |
| 14 | Smart lists | Turn smart lists on or off | knowledge-based | Present | Present | Present | Present | Present | M14 pass (t-mstodo.js); ui-flows.js nav-hide |  |
| 15 | Lists | Create custom lists | knowledge-based | Present | Present | Present | Present | Present | M15 pass (t-mstodo.js); new-project modal |  |
| 16 | Lists | Group lists into folders | knowledge-based | Present | Present | Present | Present | Present | M16 pass (t-mstodo.js); Areas (ui-project.js new-area) |  |
| 17 | Lists | Emoji icon for a list | knowledge-based | Present | Present | Present | Present | Present | M17 pass (t-mstodo.js); bench.js icon picker |  |
| 18 | Lists | Colour or photo theme per list | knowledge-based | Present | Present | Present | Missing | Missing | Q18 pass (t-round2.js); U18 pass (t-round3.js); U18d pass (t-round3.js); ui-extra.js project.theme / settings.listThemes | Colour or picture per list and per smart list, kept after reload, readable in dark mode at 400 px. |
| 19 | Lists | Rename, duplicate and delete a list | knowledge-based | Present | Present | Present | Present | Present | M19 pass (t-mstodo.js); ui-project.js edit, pj-dup, pj-del |  |
| 20 | Lists | Reorder lists by dragging in the sidebar | knowledge-based | Present | Present | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); sidebar manual order + sidebar drag |  |
| 21 | Lists | Share a list with other people | knowledge-based | Missing | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); - | Single-user; not N/A on the web. |
| 22 | Lists | Print a list | knowledge-based | Present | Present | Present | Present | Missing | Q22 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 23 | Lists | Send a list by email | knowledge-based | Present | Present | Present | Present | Partial | Q23 pass (t-round2.js); ui-todo-tt.js tt-mail (mailto:) |  |
| 24 | Tasks | Add a task in a list with Enter | knowledge-based | Present | Present | Present | Present | Present | M24 pass (t-mstodo.js); #qa in a project page |  |
| 25 | Tasks | Setting: add new tasks on top | knowledge-based | Present | Present | Present | Present | Missing | Q25 pass (t-round2.js); ui-sp-vik.js spvAddTop (Settings → Quick add; add-bar toggle) | Applies to tasks added from the main composer. |
| 26 | Tasks | Complete with the circle and a completion sound | knowledge-based | Present | Present | Present | Present | Partial | Q26 pass (t-round2.js); ui-todo-tt.js completeSound | Opt-in (To Do has it on by default). |
| 27 | Tasks | Steps inside a task | knowledge-based | Present | Present | Present | Present | Present | M27 pass (t-mstodo.js); ui-detail.js d-newstep, stepDone |  |
| 28 | Tasks | Promote a step to a task | knowledge-based | Present | Present | Present | Present | Missing | Q28 pass (t-round2.js); ui-todo-tt.js step-promote |  |
| 29 | Tasks | Note per task | knowledge-based | Present | Present | Present | Present | Present | M29 pass (t-mstodo.js); ui-detail.js #d-notes |  |
| 30 | Tasks | Attach files to a task | knowledge-based | Present | Present | Present | Present | Partial | Q30 pass (t-round2.js); mindwtr-gaps.js localAttach | Local mode keeps files up to 5 MB inside the task (To Do: 25 MB). (wave 7: files over 5 MB are kept on the device in IndexedDB up to a configurable cap, default 50 MB; W7D-07) |
| 31 | Tasks | Due date: Today / Tomorrow / Next week / pick a date | knowledge-based | Present | Present | Present | Present | Present | M31 pass (t-mstodo.js); ui-detail.js d-qdate + date input |  |
| 32 | Tasks | Remind me: later today / tomorrow / next week / pick | knowledge-based | Present | Present | Present | Present | Present | M32 pass (t-mstodo.js); ui-detail.js remindersEditor | "In 1 hour" instead of "Later today". |
| 33 | Tasks | Repeat: daily, weekdays, weekly, monthly, yearly | knowledge-based | Present | Present | Present | Present | Present | M33 pass (t-mstodo.js); ui-detail.js rec-preset |  |
| 34 | Tasks | Coloured categories | knowledge-based | Present | Present | Present | Present | Present | M34 pass (t-mstodo.js); tags + tagColors | Not shared with Outlook. |
| 35 | Tasks | Star to mark important | knowledge-based | Present | Present | Present | Present | Present | M35 pass (t-mstodo.js); row star button |  |
| 36 | Tasks | Move a task to another list | knowledge-based | Present | Present | Present | Present | Present | M36 pass (t-mstodo.js); ui-detail.js #d-proj |  |
| 37 | Tasks | Drag a task onto a list or My Day in the sidebar | knowledge-based | Present | Present | Present | Present | Partial | M37 pass (t-mstodo.js); Q37 pass (t-round2.js); ui-todo-tt.js STATUS_DROP myday/important | My Day and Important sit in the collapsed "Extras" sidebar group by default; once it is open, drops work. |
| 38 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | Present | Present | M38 pass (t-mstodo.js); ui-detail.js d-dup |  |
| 39 | Tasks | Confirm before deleting | knowledge-based | Present | Present | Present | Different by design | Different by design | U54 pass (t-round3.js); W39 pass (t-round4.js); fixes-data.js confirmDelete | Choosing the Microsoft To Do key preset turns "Confirm before deleting" on (To Do default); the delete button then needs a second click (W39). |
| 40 | Tasks | Created and completed dates shown | knowledge-based | Present | Present | Present | Present | Present | M40 pass (t-mstodo.js); ui-detail.js footer / d-done-at |  |
| 41 | Tasks | Dates typed in the title are recognised (uncertain) | knowledge-based | Present | Present | Present | Present | Present | M41 pass (t-mstodo.js); parse.js scanDates |  |
| 42 | Tasks | #tags typed in the title (uncertain) | knowledge-based | Present | Present | Present | Present | Present | M42 pass (t-mstodo.js); parse.js (#tag in Mindwtr mode, +tag in Trellis mode) | In the default Trellis mode # means project. |
| 43 | Views | Sort a list (importance, due, alphabetical, created) | knowledge-based | Present | Present | Present | Present | Present | M43 pass (t-mstodo.js); ui-base.js ltb-sort | No "added to My Day" sort. |
| 44 | Views | Group tasks (by category) (uncertain) | knowledge-based | Present | Present | Present | Present | Present | M44 pass (t-mstodo.js); ui-base.js ltb-group tag |  |
| 45 | Views | Show / hide completed tasks | knowledge-based | Present | Present | Present | Present | Present | M45 pass (t-mstodo.js); doneToggle |  |
| 46 | Views | Search tasks and notes | knowledge-based | Present | Present | Present | Present | Present | M46 pass (t-mstodo.js); BODY.search |  |
| 47 | Integrations | Same tasks in Outlook (Outlook Tasks sync) | knowledge-based | Present | Present | Partial | Missing | Missing | U47 pass (t-round3.js); W47-web pass (t-round4.js); W47-pwa pass (t-round4.js); integrations-extra.js SOURCES.mstodo push:true (Graph PATCH/POST/DELETE) | Two-way with my Graph fake, on the plain web page and in the PWA: Trellis rename + notes + importance + due → PATCH; a task added in the To Do project → POST (no duplicate after the next sync); delete → DELETE and never re-imported; a rename made in To Do comes back (W47-*). Unverified against the real service. |
| 48 | Integrations | Planner / Teams tasks | knowledge-based | Present (fixed) | Partial | Partial | Missing | Missing | U48 pass (t-round3.js); W48 pass (t-round4.js); Y48 pass (t-round5.js); Y48f FAIL (t-round5.js); integrations-extra.js SOURCES.planner create/remove + wave6-data.js "Microsoft Planner: new tasks"; W7D-01 pass (app/test/wave7-data.smoke.js, faithful Graph fake: /me/planner/tasks = assigned to me) | (wave 7) Fixed: tasks created from Trellis are POSTed with `assignments` for the signed-in user (GET /me, else the one assignee shared by the feed), so they stay in /me/planner/tasks; with a default plan the plan's own unassigned tasks (/planner/plans/{id}/tasks) are read too. Completion (PATCH percentComplete 100) and delete (DELETE with the current ETag) round trips verified against a fake that follows Graph (W7D-01; auditor Y48f now passes on the live tree). Improved: Settings → Integrations loads plans and buckets; a task added in the Planner project is POSTed with planId/bucketId, no duplicate on re-sync, and (with a fake that returns every task) a Trellis delete sends DELETE with the ETag (Y48). But Graph's GET /me/planner/tasks returns only tasks assigned to the user and Trellis creates tasks with no assignment, so with a faithful fake the new task never comes back in the feed and deleting it in Trellis never reaches Planner (Y48f; completion takes the same path in planSource). Edits as before (W48). No Teams context. Unverified against the real service. |
| 49 | Integrations | Drag tasks into the Outlook calendar (uncertain) | knowledge-based | Partial | Partial | Partial | Partial | Partial | ui-calendar.js time blocking; ICS overlay | With Outlook calendar sync on (apps/PWA), scheduling a task on Trellis's calendar creates/moves its Outlook event (S97 in the Todoist report); no dragging into Outlook itself. |
| 50 | Integrations | Voice capture (Siri / Cortana) | knowledge-based | Partial | Partial | Partial | Partial | Partial | W50 INFO (t-round4.js); parity.js dictation; Shortcuts trellis://add | In-app dictation now also works through the Web Speech API (fake recogniser filled quick add, W50). No Siri/Cortana/assistant integration beyond the Shortcuts URL. |
| 51 | Settings | Light / dark theme | knowledge-based | Present | Present | Present | Present | Present | M51 pass (t-mstodo.js); ui-layout.js set-theme |  |
| 52 | Settings | Notification / reminder settings | knowledge-based | Present | Present | Present | Present | Present | M52 pass (t-mstodo.js); Settings → Reminders |  |
| 53 | Settings | First day of the week | knowledge-based | Present | Present | Present | Present | Present | M53 pass (t-mstodo.js); settings.weekStart → calendar |  |
| 54 | Settings | Toggles: confirm before deleting, completion sound | knowledge-based | Present | Present | Present | Partial | Partial | Q26 pass (t-round2.js); U54 pass (t-round3.js); W39 pass (t-round4.js); fixes-data.js confirmDelete; ui-todo-tt.js completeSound | Both toggles exist and work; confirm-delete is off by default. |
| 55 | Settings | Interface language | knowledge-based | Present | Present | Present | Partial | Partial | M55 pass (t-mstodo.js); Q55 pass (t-round2.js); U55 pass (t-round3.js); W55 pass (t-round4.js); IX-U1, IX-U3, IX-U10 pass (app/test/i18n-extra.test.js); IX-D1, IX-D2 pass (app/test/i18n-extra.dom.smoke.js); i18n-extra.js + locales/*.json | 15 languages plus "auto" (W55); with German the sidebar, My Day header and dates switch (U55). Wave 7: 30 languages plus "auto" (Indonesian, Thai, Greek, Romanian, Hebrew, Bulgarian and Finnish added; Hebrew right-to-left). Every language covers every EN key (locales/pending.json is empty), and a scan of the rendered screens finds no leftover English UI text (IX-D1, IX-D2). |
| 56 | Keyboard | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D due…) | knowledge-based | Present | Present | Present | Partial | Partial | U56 pass (t-round3.js); ui-extra.js key preset mstodo | Alt+T My Day, Ctrl+I important, Ctrl+D complete, Alt+N new task, Ctrl+L new list. In a browser Ctrl+N/Ctrl+T stay with the browser, so the Alt keys stand in. |
| 57 | Platform | Apps on Windows, macOS, iOS, Android and web | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ Tauri, mobile/ Capacitor; web page tested throughout | Native builds cannot run here. |
| 58 | Platform | Widgets / live tiles | knowledge-based | Missing | Missing | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 59 | Platform | Works offline and syncs | knowledge-based | Present | Present | Present | Present | Present | M59 pass (t-mstodo.js); N-sync pass (run.js node harness); N-authsync pass (run.js node harness); storage.js + sync.js |  |
| 60 | Platform | Import from other apps (Wunderlist/Todoist) | knowledge-based | Present | Present | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV | No Wunderlist (retired). |
| 61 | Platform | Apple Watch app | knowledge-based | Missing | Missing | Missing | Missing | Missing | G-watch INFO (run.js code probe); - |  |
| 62 | Platform | AI suggestions (Copilot) (uncertain) | knowledge-based | Partial | Partial | Partial | Partial | Partial | ui-flows.js CAP.sample | Only inside claude.ai. |
| 63 | Smart lists | Auto-hide empty smart lists | knowledge-based | Present | Present | Present | Present | Missing | Q63 pass (t-round2.js); ui-todo-tt.js hideEmptySmart |  |
| 64 | Views | Reverse sort order | knowledge-based | Present | Present | Present | Present | Missing | Q64 pass (t-round2.js); ui-todo-tt.js tt-rev | Reverses within each group when the list is grouped. |
| 65 | Tasks | Step count on the task row ("1 of 2") | knowledge-based | Present | Present | Present | Present | Present | M65 pass (t-mstodo.js); row meta n/m |  |
| 66 | Tasks | Overdue due dates shown in red | knowledge-based | Present | Present | Present | Present | Present | M66 pass (t-mstodo.js); .m-over |  |
| 67 | Tasks | Reminder notification with snooze | knowledge-based | Present | Present | Present | Present | Present | M67 pass (t-mstodo.js); reminders.js al-snooze |  |
| 68 | Tasks | Custom repeat: every N weeks on chosen days | knowledge-based | Present | Present | Present | Present | Present | M68 pass (t-mstodo.js); ui-detail.js rec-interval, rec-day |  |
| 69 | Tasks | Basic formatting in notes (bold, lists) (uncertain) | knowledge-based | Present | Present | Present | Present | Present | M69 pass (t-mstodo.js); parity.js notesMarkdownHTML | Markdown rather than a toolbar. |
| 70 | Lists | Task counts next to lists | knowledge-based | Present | Present | Present | Present | Present | M73 pass (t-mstodo.js); ui-base.js projectNav count |  |
| 71 | My Day | Remove a task from My Day | knowledge-based | Present | Present | Present | Present | (new row) | Q71 pass (t-round2.js); ui-detail.js myday-toggle |  |
| 72 | Tasks | Drag to reorder tasks in a list | knowledge-based | Present | Present | Present | Present | (new row) | Q72 pass (t-round2.js); ui-project.js listReorder |  |
| 73 | Tasks | Select several tasks (Ctrl-click) and act on them together | knowledge-based | Present | Present | Present | Present | (new row) | Q73 pass (t-round2.js); ui-interact.js selection; bulk bar |  |
| 74 | Smart lists | Mark a completed task as not completed | knowledge-based | Present | Present | Present | Present | (new row) | Q74 pass (t-round2.js); ui-views.js history toggle → reopenTask |  |
| 75 | Tasks | Add-task bar buttons for due date, reminder and repeat | knowledge-based | Present | Present | Partial | (new row) | (new row) | U75 pass (t-round3.js); W75 pass (t-round4.js); wave5-ui.js add-task bar (Add due date / Remind me / Repeat) | Due (Today/Tomorrow/Next week/pick), Remind me (Later today/Tomorrow 9:00/Next week/pick) and Repeat (Daily/Weekdays/Weekly/Monthly/Yearly) show as chips and apply to the next task (W75); fits at 400 px dark (L400b). |
| 76 | Tasks | Reorder steps inside a task by dragging | knowledge-based | Present ¹ | Missing | (new row) | (new row) | (new row) | W76 pass (t-round4.js); Y76 pass (t-round5.js); wave6-ui.js step grips (W6U.moveStep) | Dragging a step by its grip or by its row moves it (real mouse); grip + ↑/↓ and Alt+↑/↓ in the step text move it from the keyboard, focus stays and the move is announced; the order survives a reload (Y76). |
| 77 | Settings | Setting: move starred (important) tasks to the top of lists | knowledge-based | Present (fixed) | (new row) | (new row) | (new row) | (new row) | Y77 INFO (t-round5.js); W7U-09 (test/wave7-ui.smoke.js); wave7-ui.js starredTop | Fixed in wave 7: Settings → General → Starred tasks → "Move starred (important) tasks to the top of lists" (off by default); open starred tasks show first in every list (project, Next, Today…), the rest keep their manual order below (W7U-09). Round 5: No such setting: in a manually ordered list a starred task stays where it is (Y77). Sorting a list by importance puts starred tasks first (row 43), but that replaces the manual order. |

¹ Builders claim this row is fixed or improved in round 5 (see "Builder claims").

## Changed vs round 4

Round 4 (commit d4d5aea): 76 rows, 66 Present, 88.0% (90.7% incl. partial). Round 5 (commit c5b1d82): 77 rows, 67 Present, 88.2% (91.4% incl. partial).

**Status changes (1):**

| # | Feature | Round 4 | Round 5 | Reason / evidence |
|---|---|---|---|---|
| 76 | Reorder steps inside a task by dragging | Missing | Present | Dragging a step by its grip or by its row moves it (real mouse); grip + ↑/↓ and Alt+↑/↓ in the step text move it from the keyboard, focus stays and the move is announced; the order survives a reload (Y76). (W76, Y76) |

**Rows added (1):** #77 Setting: move starred (important) tasks to the top of lists (Partial).

**Rows removed:** none.

**Regressions vs round 4:** none. Every round-1 to round-4 check that passed in round 4 still passes on c5b1d82 (`run5-todoist/mstodo/round2/round3/r4t/r4m.log`, results-round4.json compared with results.json). Four round-4 checks now pass: V20p, V89p, V145 and W76. Each claimed row also got its own behaviour test in t-round5.js.

## Builder claims

Builders claim 2 row statuses as fixed or improved in round 5. Confirmed at (or above) the claimed status: 2 (#48, #76). Not confirmed: 0.

### Builder claims not confirmed

None at row level.

- **#76** confirmed. Steps reorder by real mouse drag (grip or row) and by keyboard, focus is kept and the move is announced, and the order survives a reload (Y76).
- **#48** "improved" is confirmed only in part. Plans and buckets load, a new task is created in the chosen plan and bucket with no duplicate, and with a lenient fake the delete reaches Planner (Y48). The claim that "deletions are deleted there" fails with Graph's documented behaviour: `/me/planner/tasks` lists only tasks assigned to the user, and Trellis creates unassigned tasks, so the delete never goes out (Y48f). The row stays Partial (also no Teams context).
- Wave-6 bug fix: the next-action prompt no longer opens for task-source projects, and a plain project still asks (Y-modal, row 12).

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

- **Planner create/delete fails with real Graph behaviour** (MS To Do #48, Y48f). Trellis creates Planner tasks with no `assignments`. Graph's `GET /me/planner/tasks`, which the source sync reads, returns only tasks assigned to the signed-in user. So with a fake that follows that rule, the task created from Trellis never comes back in the feed, and deleting it in Trellis never sends DELETE: it stays in Planner. Completing it takes the same path in `planSource`, so that would not reach Planner either. The builders' fake (`wave6-data.smoke.js`) returns every task, which hides the problem. Possible fixes: assign the new task to the signed-in user (`assignments: {<me>: {orderHint: " !"}}`), or also read `/planner/plans/{planId}/tasks` for the chosen plan. **Fixed in wave 7** (W7D-01): new tasks are assigned to the signed-in user and the default plan's tasks are read.
- **Quick add in other languages stops at dates** (Todoist #146, X146). With the UI in German, French or Spanish, "morgen", "demain" and "mañana" parse, but "um 15 Uhr" and "à 15h" stay in the title with no time. "a las 15:00" sets 15:00 but leaves "a las" in the title.
- **Markdown task names show raw markup in calendar chips** (minor, X145c). Lists render `**rent**` in bold, but the calendar month chip shows `Pay **rent** [link](https://example.com)`. **Fixed in wave 7:** calendar chips, week blocks, the schedule, Gantt / Timeline bars render it (links as plain underlined text inside chips); notifications, tooltips and the window title get plain text (W7U-03).
- The SSRF-safe ICS fetch through the real sync server (`GET /v1/fetch-ics`) held up: an operator-allowed host returns the feed as text/calendar. It refused all of these: no token (401); 127.0.0.1, ::1, 0x7f000001, 2130706433, 127.1, ::ffff:127.0.0.1 and 169.254.169.254 (403); port 22; user:password URLs; file://; a redirect from an allowed host to 127.0.0.1 (403); and an HTML body (422) (X-ics).
- No data loss, crashes or page errors in any round-5 context (errors-r5-todoist; the round-1–4 suites re-ran on c5b1d82 with no regressions). Layout: the wave-6 screens have no horizontal overflow at 400 px in dark mode. I checked Markdown rows in Today, Quick Open (Ctrl+O), task details with step grips and a time zone on a Todoist date, the calendar with holidays, and Settings → Integrations with the Planner section (L400c). L400 and L400b still pass.
- Test notes: I audited a frozen `git archive c5b1d82` copy in `todoist-todo/src` (the builders' tree stayed untouched). The PWA was rebuilt from it into `todoist-todo/pwa`. The container clock reads 2026-11-17 UTC, so the server e-mail test uses real dates (V36).


## Prioritised remaining gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Planner: assign tasks created from Trellis to the user (or read the chosen plan's tasks) so later deletes and completions reach Planner (48) | S | Against real Graph the new task drops out of /me/planner/tasks; deletes and completions then never go out. (fixed in wave 7, W7D-01) |
| 2 | Live check of the Graph integrations against a real Microsoft 365 tenant (12, 47, 48, 49) | S | All Graph evidence comes from fakes. |
| 3 | Setting "Move starred tasks to top" that keeps the manual order beneath (77) — fixed in wave 7 (W7U-09) | S | To Do users expect starred tasks to float up without re-sorting the list. |
| 4 | Planner/Teams context: plan and bucket shown on imported tasks, "Assigned to me" style list (48) | M | Planner tasks arrive without their plan context. |
| 5 | Voice capture through assistants (Siri/Cortana/Google), beyond dictation and the Shortcuts URL (50) | M | Only in-app dictation exists. |
| 6 | AI suggestions outside claude.ai (62) | M | Only available inside claude.ai. |
| 7 | Assigned to me / sharing lists (11, 21) | L | Needs a multi-user model. |
| 8 | Drag tasks into Outlook itself (49) | L | Needs an Outlook add-in. Trellis calendar → Outlook event already works. |
| 9 | Widgets / live tiles (58) | L | Native work. |
| 10 | Apple Watch app (61) | L | Native work. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: they are out of scope for a single-user app but possible on the web.
- Row 49 refers to the Todoist report's S97/V97 (Outlook calendar sync).
- Checklist: I added #77 (setting "Move starred tasks to top").
- Planner fidelity: my faithful fake follows Graph's documented rule that GET /me/planner/tasks lists the signed-in user's assigned tasks. The builders' fake in app/test/wave6-data.smoke.js returns every task.
