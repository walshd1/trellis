# Full benchmark (round 4): Trellis vs Microsoft To Do

- **Reference tool:** Microsoft To Do (closed source)
- **Source basis:** knowledge-based (public docs are not reachable from this container; the checklist comes from the auditor's knowledge of Microsoft To Do as of 2025–2026). Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-17
- **Trellis commit:** `d4d5aea` (branch feat/sync-and-native). A builder WIP commit (`db27540`: translations and non-English date words in parse.js, plus uncommitted locale edits) landed while I was testing; I re-ran the Todoist quick-add suite and all round-4 Todoist tests on it with identical results.
- **Round:** 4 (independent re-audit). Earlier reports: `scratchpad/fullbench/round3/FULL-MSTODO.md`, `round2/`, `round1/`. Builder claims ("Present (fixed)" / "Partial (improved)", "Wave 5" / "Round 4" notes) in `docs/benchmarks/FULL-MSTODO.md` were treated as unverified; every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND4.md. Playwright/Chromium on file:///home/user/trellis/app/index.html (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860 (400×860 and dark mode for layout rows). Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Microsoft Graph rows ran against my own Graph fake (bearer token, `$filter`, `@odata.nextLink` paging, PATCH/POST/DELETE on To Do, Planner If-Match ETags, Prefer time zone) both on the plain web page and in the PWA build (`node scripts/build-web.js pwa --out todoist-todo/pwa`, served on localhost). Google Calendar used the builders' connector fake (`app/test/fixtures/gcal-harness.js`, reviewed in round 3: it checks tool names, argument names/types/enums and local ISO times against the connector schemas) with my own scenario. E-mail ran the real server process with my own SMTP sink. All round-1, -2 and -3 checks were re-run on this commit (no regressions). Scripts in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (`node run.js` = everything; parts: node, todoist, mstodo, round2, round3, r4t, r4m), tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js`, `t-round3.js`, `t-round4.js` (V = Todoist, W = To Do), `s-email.js`, `s-email4.js`; results `results.json` (earlier: `results-round3.json`, `results-round2.json`); report `build4.js` + `rows-mstodo-r4.js` (rows by `mkrows4.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 4** | 76 | 66 | 4 | 5 | 0 | 0 | 1 | 75 | 88.0% | 90.7% |
| Round 3 (same 75 rows, round-3 statuses) | 75 | 64 | 6 | 4 | 0 | 0 | 1 | 74 | 86.5% | 90.5% |
| Round 2 (same 74 rows, round-2 statuses) | 74 | 57 | 7 | 8 | 1 | 0 | 1 | 73 | 78.1% | 82.9% |
| Round 1 (same 70 rows, round-1 statuses) | 70 | 40 | 15 | 13 | 1 | 0 | 1 | 69 | 58.0% | 68.8% |
| Builder claim (round-3 statuses + their round-4 claims, 75 rows) | 75 | 66 | 4 | 4 | 0 | 0 | 1 | 74 | 89.2% | 91.9% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same. 73 rows carry a test id; 67 of those pass every check (the others are failing checks or INFO probes that document a Partial/Missing gap).

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| My Day | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Smart lists | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| Lists | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| Tasks | 28 | 27 | 0 | 1 | 0 | 0 | 0 | 96.4% | 96.4% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 4 | 1 | 3 | 0 | 0 | 0 | 0 | 25.0% | 62.5% |
| Settings | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Keyboard | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 6 | 2 | 1 | 2 | 0 | 0 | 1 | 40.0% | 50.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r4) | r3 | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|---|
| 1 | My Day | My Day: a daily list you add tasks to | knowledge-based | Present | Present | Present | Present | M1 pass (t-mstodo.js); ui-sp.js / ui-base.js BODY.myday |  |
| 2 | My Day | Add any task to My Day (sun button / menu) | knowledge-based | Present | Present | Present | Present | M2 pass (t-mstodo.js); ui-detail.js myday-toggle |  |
| 3 | My Day | My Day starts empty each morning | knowledge-based | Present | Present | Present | Present | M3 pass (t-mstodo.js); ui-sp.js mydaySections "From previous days" | Yesterday's unfinished items are offered in a "From previous days" group rather than vanishing. |
| 4 | My Day | Suggestions pane (leftovers, due today/soon, starred) | knowledge-based | Present | Present | Present | Present | M4 pass (t-mstodo.js); BODY.myday Suggestions | Heuristic differs (starred, priority ≥ 4, due by tomorrow). |
| 5 | My Day | Setting to auto-show tasks due today in My Day | knowledge-based | Present | Present | Present | Partial | Q5 pass (t-round2.js); ui-todo-tt.js autoMyDay setting | Overdue tasks are added too; a task you take out stays out for the day (checked across a reload). |
| 6 | My Day | Daily background image for My Day | knowledge-based | Present | Present | Missing | Missing | Q6 pass (t-round2.js); U6 pass (t-round3.js); ui-extra.js listThemes.myday = daily | Background on by default, changes each day, palette picks presets/colours/photo. |
| 7 | Smart lists | Important: starred tasks from all lists | knowledge-based | Present | Present | Present | Present | M7 pass (t-mstodo.js); ui-base.js BODY.important |  |
| 8 | Smart lists | Planned: dated tasks grouped Earlier / Today / Tomorrow / This week / Later | knowledge-based | Present | Present | Present | Partial | Q8 pass (t-round2.js); ui-todo-tt.js Planned smart list | Planned-only tasks are bucketed too. |
| 9 | Smart lists | All: every open task in one list | knowledge-based | Present | Present | Present | Partial | Q9 pass (t-round2.js); ui-todo-tt.js All smart list |  |
| 10 | Smart lists | Completed smart list | knowledge-based | Present | Present | Present | Present | M10 pass (t-mstodo.js); ui-views.js BODY.history |  |
| 11 | Smart lists | Assigned to me | knowledge-based | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); - | No sharing or assignment between people; possible on the web, so not N/A. |
| 12 | Smart lists | Flagged email from Outlook appears as tasks | knowledge-based | Present | Present | Partial | Partial | U12 pass (t-round3.js); W12 pass (t-round4.js); integrations-extra.js SOURCES.outlookMail (web page, apps/PWA; via the sync server on claude.ai) | Now also on the plain web page: with my Graph fake only flagged mail becomes tasks with an "Open in Outlook" link, and completing marks the flag complete (W12). Unverified against the real service. Bug: completing the last flagged-mail task opened the "What's the next action for Flagged email (Outlook)?" prompt (W-modal). |
| 13 | Smart lists | Tasks: default list for tasks added without a list | knowledge-based | Present | Present | Present | Present | M13 pass (t-mstodo.js); Inbox |  |
| 14 | Smart lists | Turn smart lists on or off | knowledge-based | Present | Present | Present | Present | M14 pass (t-mstodo.js); ui-flows.js nav-hide |  |
| 15 | Lists | Create custom lists | knowledge-based | Present | Present | Present | Present | M15 pass (t-mstodo.js); new-project modal |  |
| 16 | Lists | Group lists into folders | knowledge-based | Present | Present | Present | Present | M16 pass (t-mstodo.js); Areas (ui-project.js new-area) |  |
| 17 | Lists | Emoji icon for a list | knowledge-based | Present | Present | Present | Present | M17 pass (t-mstodo.js); bench.js icon picker |  |
| 18 | Lists | Colour or photo theme per list | knowledge-based | Present | Present | Missing | Missing | Q18 pass (t-round2.js); U18 pass (t-round3.js); U18d pass (t-round3.js); ui-extra.js project.theme / settings.listThemes | Colour or picture per list and per smart list, kept after reload, readable in dark mode at 400 px. |
| 19 | Lists | Rename, duplicate and delete a list | knowledge-based | Present | Present | Present | Present | M19 pass (t-mstodo.js); ui-project.js edit, pj-dup, pj-del |  |
| 20 | Lists | Reorder lists by dragging in the sidebar | knowledge-based | Present | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); sidebar manual order + sidebar drag |  |
| 21 | Lists | Share a list with other people | knowledge-based | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); - | Single-user; not N/A on the web. |
| 22 | Lists | Print a list | knowledge-based | Present | Present | Present | Missing | Q22 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 23 | Lists | Send a list by email | knowledge-based | Present | Present | Present | Partial | Q23 pass (t-round2.js); ui-todo-tt.js tt-mail (mailto:) |  |
| 24 | Tasks | Add a task in a list with Enter | knowledge-based | Present | Present | Present | Present | M24 pass (t-mstodo.js); #qa in a project page |  |
| 25 | Tasks | Setting: add new tasks on top | knowledge-based | Present | Present | Present | Missing | Q25 pass (t-round2.js); ui-sp-vik.js spvAddTop (Settings → Quick add; add-bar toggle) | Applies to tasks added from the main composer. |
| 26 | Tasks | Complete with the circle and a completion sound | knowledge-based | Present | Present | Present | Partial | Q26 pass (t-round2.js); ui-todo-tt.js completeSound | Opt-in (To Do has it on by default). |
| 27 | Tasks | Steps inside a task | knowledge-based | Present | Present | Present | Present | M27 pass (t-mstodo.js); ui-detail.js d-newstep, stepDone |  |
| 28 | Tasks | Promote a step to a task | knowledge-based | Present | Present | Present | Missing | Q28 pass (t-round2.js); ui-todo-tt.js step-promote |  |
| 29 | Tasks | Note per task | knowledge-based | Present | Present | Present | Present | M29 pass (t-mstodo.js); ui-detail.js #d-notes |  |
| 30 | Tasks | Attach files to a task | knowledge-based | Present | Present | Present | Partial | Q30 pass (t-round2.js); mindwtr-gaps.js localAttach | Local mode keeps files up to 5 MB inside the task (To Do: 25 MB). |
| 31 | Tasks | Due date: Today / Tomorrow / Next week / pick a date | knowledge-based | Present | Present | Present | Present | M31 pass (t-mstodo.js); ui-detail.js d-qdate + date input |  |
| 32 | Tasks | Remind me: later today / tomorrow / next week / pick | knowledge-based | Present | Present | Present | Present | M32 pass (t-mstodo.js); ui-detail.js remindersEditor | "In 1 hour" instead of "Later today". |
| 33 | Tasks | Repeat: daily, weekdays, weekly, monthly, yearly | knowledge-based | Present | Present | Present | Present | M33 pass (t-mstodo.js); ui-detail.js rec-preset |  |
| 34 | Tasks | Coloured categories | knowledge-based | Present | Present | Present | Present | M34 pass (t-mstodo.js); tags + tagColors | Not shared with Outlook. |
| 35 | Tasks | Star to mark important | knowledge-based | Present | Present | Present | Present | M35 pass (t-mstodo.js); row star button |  |
| 36 | Tasks | Move a task to another list | knowledge-based | Present | Present | Present | Present | M36 pass (t-mstodo.js); ui-detail.js #d-proj |  |
| 37 | Tasks | Drag a task onto a list or My Day in the sidebar | knowledge-based | Present | Present | Present | Partial | M37 pass (t-mstodo.js); Q37 pass (t-round2.js); ui-todo-tt.js STATUS_DROP myday/important | My Day and Important sit in the collapsed "Extras" sidebar group by default; once it is open, drops work. |
| 38 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | Present | M38 pass (t-mstodo.js); ui-detail.js d-dup |  |
| 39 | Tasks | Confirm before deleting | knowledge-based | Present ¹ | Present | Different by design | Different by design | U54 pass (t-round3.js); W39 pass (t-round4.js); fixes-data.js confirmDelete | Choosing the Microsoft To Do key preset turns "Confirm before deleting" on (To Do default); the delete button then needs a second click (W39). |
| 40 | Tasks | Created and completed dates shown | knowledge-based | Present | Present | Present | Present | M40 pass (t-mstodo.js); ui-detail.js footer / d-done-at |  |
| 41 | Tasks | Dates typed in the title are recognised (uncertain) | knowledge-based | Present | Present | Present | Present | M41 pass (t-mstodo.js); parse.js scanDates |  |
| 42 | Tasks | #tags typed in the title (uncertain) | knowledge-based | Present | Present | Present | Present | M42 pass (t-mstodo.js); parse.js (#tag in Mindwtr mode, +tag in Trellis mode) | In the default Trellis mode # means project. |
| 43 | Views | Sort a list (importance, due, alphabetical, created) | knowledge-based | Present | Present | Present | Present | M43 pass (t-mstodo.js); ui-base.js ltb-sort | No "added to My Day" sort. |
| 44 | Views | Group tasks (by category) (uncertain) | knowledge-based | Present | Present | Present | Present | M44 pass (t-mstodo.js); ui-base.js ltb-group tag |  |
| 45 | Views | Show / hide completed tasks | knowledge-based | Present | Present | Present | Present | M45 pass (t-mstodo.js); doneToggle |  |
| 46 | Views | Search tasks and notes | knowledge-based | Present | Present | Present | Present | M46 pass (t-mstodo.js); BODY.search |  |
| 47 | Integrations | Same tasks in Outlook (Outlook Tasks sync) | knowledge-based | Present ¹ | Partial | Missing | Missing | U47 pass (t-round3.js); W47-web pass (t-round4.js); W47-pwa pass (t-round4.js); integrations-extra.js SOURCES.mstodo push:true (Graph PATCH/POST/DELETE) | Two-way with my Graph fake, on the plain web page and in the PWA: Trellis rename + notes + importance + due → PATCH; a task added in the To Do project → POST (no duplicate after the next sync); delete → DELETE and never re-imported; a rename made in To Do comes back (W47-*). Unverified against the real service. |
| 48 | Integrations | Planner / Teams tasks | knowledge-based | Partial (improved) | Partial | Missing | Missing | U48 pass (t-round3.js); W48 pass (t-round4.js); integrations-extra.js SOURCES.planner; W6D-06 (wave6-data.smoke.js); W6S-02 (server/test/wave6-data.test.js) | Title and due edits in Trellis are written to Planner with If-Match (W48). Tasks created in Trellis are not pushed (Planner needs plan/bucket); no Teams features. **Wave 6:** Settings → Integrations → "Microsoft Planner: new tasks": pick a default plan and bucket per Planner source (loaded from Graph /me/planner/plans and /planner/plans/{id}/buckets); tasks added to the source's project are then created in Planner (POST /planner/tasks with planId, bucketId, due, priority) and linked, deletions are deleted there (If-Match), no duplicates on re-sync (W6D-06, Graph fake; also via the sync server). Left: Teams context. |
| 49 | Integrations | Drag tasks into the Outlook calendar (uncertain) | knowledge-based | Partial | Partial | Partial | Partial | ui-calendar.js time blocking; ICS overlay | With Outlook calendar sync on (apps/PWA), scheduling a task on Trellis's calendar creates/moves its Outlook event (S97 in the Todoist report); no dragging into Outlook itself. |
| 50 | Integrations | Voice capture (Siri / Cortana) | knowledge-based | Partial | Partial | Partial | Partial | W50 INFO (t-round4.js); parity.js dictation; Shortcuts trellis://add | In-app dictation now also works through the Web Speech API (fake recogniser filled quick add, W50). No Siri/Cortana/assistant integration beyond the Shortcuts URL. |
| 51 | Settings | Light / dark theme | knowledge-based | Present | Present | Present | Present | M51 pass (t-mstodo.js); ui-layout.js set-theme |  |
| 52 | Settings | Notification / reminder settings | knowledge-based | Present | Present | Present | Present | M52 pass (t-mstodo.js); Settings → Reminders |  |
| 53 | Settings | First day of the week | knowledge-based | Present | Present | Present | Present | M53 pass (t-mstodo.js); settings.weekStart → calendar |  |
| 54 | Settings | Toggles: confirm before deleting, completion sound | knowledge-based | Present ¹ | Present | Partial | Partial | Q26 pass (t-round2.js); U54 pass (t-round3.js); W39 pass (t-round4.js); fixes-data.js confirmDelete; ui-todo-tt.js completeSound | Both toggles exist and work; confirm-delete is off by default. |
| 55 | Settings | Interface language | knowledge-based | Present | Present | Partial | Partial | M55 pass (t-mstodo.js); Q55 pass (t-round2.js); U55 pass (t-round3.js); W55 pass (t-round4.js); i18n-extra.js + locales/{es,de,fr,pt-BR,ar} | 15 languages plus "auto" (W55); with German the sidebar, My Day header and dates switch (U55). |
| 56 | Keyboard | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D due…) | knowledge-based | Present | Present | Partial | Partial | U56 pass (t-round3.js); ui-extra.js key preset mstodo | Alt+T My Day, Ctrl+I important, Ctrl+D complete, Alt+N new task, Ctrl+L new list. In a browser Ctrl+N/Ctrl+T stay with the browser, so the Alt keys stand in. |
| 57 | Platform | Apps on Windows, macOS, iOS, Android and web | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ Tauri, mobile/ Capacitor; web page tested throughout | Native builds cannot run here. |
| 58 | Platform | Widgets / live tiles | knowledge-based | Missing | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 59 | Platform | Works offline and syncs | knowledge-based | Present | Present | Present | Present | M59 pass (t-mstodo.js); N-sync pass (run.js node harness); N-authsync pass (run.js node harness); storage.js + sync.js |  |
| 60 | Platform | Import from other apps (Wunderlist/Todoist) | knowledge-based | Present | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV | No Wunderlist (retired). |
| 61 | Platform | Apple Watch app | knowledge-based | Missing | Missing | Missing | Missing | G-watch INFO (run.js code probe); - |  |
| 62 | Platform | AI suggestions (Copilot) (uncertain) | knowledge-based | Partial | Partial | Partial | Partial | ui-flows.js CAP.sample | Only inside claude.ai. |
| 63 | Smart lists | Auto-hide empty smart lists | knowledge-based | Present | Present | Present | Missing | Q63 pass (t-round2.js); ui-todo-tt.js hideEmptySmart |  |
| 64 | Views | Reverse sort order | knowledge-based | Present | Present | Present | Missing | Q64 pass (t-round2.js); ui-todo-tt.js tt-rev | Reverses within each group when the list is grouped. |
| 65 | Tasks | Step count on the task row ("1 of 2") | knowledge-based | Present | Present | Present | Present | M65 pass (t-mstodo.js); row meta n/m |  |
| 66 | Tasks | Overdue due dates shown in red | knowledge-based | Present | Present | Present | Present | M66 pass (t-mstodo.js); .m-over |  |
| 67 | Tasks | Reminder notification with snooze | knowledge-based | Present | Present | Present | Present | M67 pass (t-mstodo.js); reminders.js al-snooze |  |
| 68 | Tasks | Custom repeat: every N weeks on chosen days | knowledge-based | Present | Present | Present | Present | M68 pass (t-mstodo.js); ui-detail.js rec-interval, rec-day |  |
| 69 | Tasks | Basic formatting in notes (bold, lists) (uncertain) | knowledge-based | Present | Present | Present | Present | M69 pass (t-mstodo.js); parity.js notesMarkdownHTML | Markdown rather than a toolbar. |
| 70 | Lists | Task counts next to lists | knowledge-based | Present | Present | Present | Present | M73 pass (t-mstodo.js); ui-base.js projectNav count |  |
| 71 | My Day | Remove a task from My Day | knowledge-based | Present | Present | Present | (new row) | Q71 pass (t-round2.js); ui-detail.js myday-toggle |  |
| 72 | Tasks | Drag to reorder tasks in a list | knowledge-based | Present | Present | Present | (new row) | Q72 pass (t-round2.js); ui-project.js listReorder |  |
| 73 | Tasks | Select several tasks (Ctrl-click) and act on them together | knowledge-based | Present | Present | Present | (new row) | Q73 pass (t-round2.js); ui-interact.js selection; bulk bar |  |
| 74 | Smart lists | Mark a completed task as not completed | knowledge-based | Present | Present | Present | (new row) | Q74 pass (t-round2.js); ui-views.js history toggle → reopenTask |  |
| 75 | Tasks | Add-task bar buttons for due date, reminder and repeat | knowledge-based | Present ¹ | Partial | (new row) | (new row) | U75 pass (t-round3.js); W75 pass (t-round4.js); wave5-ui.js add-task bar (Add due date / Remind me / Repeat) | Due (Today/Tomorrow/Next week/pick), Remind me (Later today/Tomorrow 9:00/Next week/pick) and Repeat (Daily/Weekdays/Weekly/Monthly/Yearly) show as chips and apply to the next task (W75); fits at 400 px dark (L400b). |
| 76 | Tasks | Reorder steps inside a task by dragging | knowledge-based | Present (fixed) | (new row) | (new row) | (new row) | W76 FAIL (t-round4.js); -; wave6-ui.js step grips; W6U-02 (wave6-ui.smoke.js) | **Wave 6:** every step has a grip: drag a step (or its grip) onto another to move it; grip + ↑/↓ or Alt+↑/↓ in a step moves it from the keyboard (announced). Was: Steps have no drag handle or move control; dragging does not change the order. |

¹ Builders claim this row is fixed or improved in round 4 (see "Builder claims").

## Changed vs round 3

Round 3 (commit 124042b): 75 rows, 64 Present, 86.5% (90.5% incl. partial). Round 4 (commit d4d5aea): 76 rows, 66 Present, 88.0% (90.7% incl. partial).

**Status changes (2):**

| # | Feature | Round 3 | Round 4 | Reason / evidence |
|---|---|---|---|---|
| 47 | Same tasks in Outlook (Outlook Tasks sync) | Partial | Present | Two-way with my Graph fake, on the plain web page and in the PWA: Trellis rename + notes + importance + due → PATCH; a task added in the To Do project → POST (no duplicate after the next sync); delete → DELETE and never re-imported; a rename made in To Do comes back (W47-*). Unverified against the real service. (U47, W47-web, W47-pwa) |
| 75 | Add-task bar buttons for due date, reminder and repeat | Partial | Present | Due (Today/Tomorrow/Next week/pick), Remind me (Later today/Tomorrow 9:00/Next week/pick) and Repeat (Daily/Weekdays/Weekly/Monthly/Yearly) show as chips and apply to the next task (W75); fits at 400 px dark (L400b). (U75, W75) |

**Rows added (1):** #76 Reorder steps inside a task by dragging (Missing).

**Rows removed:** none.

**Regressions vs round 3:** none. Every round-1, -2 and -3 check that passed in round 3 still passes on this commit (run4-a/b/c.log; diff of results-round3.json vs results-r4-rerun.json). Round-3 checks that now pass: S24, S82, S95r, S96p, S136, S142, U47, U75, R24 — several were weak presence checks, so each claimed row also got a behaviour test in t-round4.js.

## Builder claims

Builders claim 5 rows as fixed or improved in round 4. Confirmed at (or above) the claimed status: 5 (#39, #47, #48, #54, #75). Not confirmed: 0.

### Builder claims not confirmed

None.

- **#47** — confirmed with my Graph fake on the plain web page and in the PWA: edits, new tasks and deletions reach To Do, remote renames come back, no duplicates, deleted tasks stay deleted (W47-web, W47-pwa). Unverified against the real service.
- **#48** — "improved" confirmed (title/due written back with If-Match, W48); stays Partial (no new Planner tasks, no Teams).
- **#39 / #54** were already Present in round 3; the claim (To Do preset turns confirm-delete on) is confirmed (W39).
- Wave-5 notes without a status claim: **#12** Graph sources on the plain web page (confirmed, W12); **#50** Web Speech dictation (works, W50) but the row stays Partial.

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

- **Per-task time zone does not reach Todoist dates** (V20p). The Time zone section in task details only appears when the task has a timed `due`, `start` or `end`. In Todoist style "Call New York office tomorrow at 9am" is stored as `planned`, so there is no picker, no row chip and no converted reminder for it. The zone works for deadline/start times (V20).
- **Karma penalty ignores Todoist dates** (V89p). `wave5-data.js` `overdueLong()` counts `t.due` only. With `plannedOverdue` on (the Todoist default) a passed planned date is "overdue" everywhere else in the app, but it costs no karma.
- **Next-action prompt for an integration project** (W-modal). *Wave 6: fixed — no prompt for projects fed by a task source, calendar import/sync, Obsidian watch or Jira (W6D-04).* Completing the last imported flagged-mail task right after pressing "Sync now" opened "What's the next action for Flagged email (Outlook)? This project has no next action left." A project fed by a task source should not ask for a next action.
- **Bare weekday abbreviations** (minor, documented in parse.js): "mon", "wed", "sat", "sun" count only after on/by/due/next/this. "Dentist wed at 3pm" in Todoist style gives the title "Dentist wed" and a time today at 15:00, with no warning. Todoist reads "wed". Trellis has click-to-keep-as-text for false positives (row 16), so the Todoist dialect could parse them.
- No data loss, crashes or page errors in any round-4 context (errors-r4-todoist, errors-r4-mstodo, errors-r4-graph-web; the round-1–3 suites re-ran with no regressions). Layout: the new wave-5 screens (Filters page, a filter view, task details with time zone, reactions and comment tools, Suggested days, the add-task bar popover) have no horizontal overflow at 400 px in dark mode (L400b); the round-3 screens still pass (L400).
- Test notes: the PWA was rebuilt into my own folder (`node scripts/build-web.js pwa --out todoist-todo/pwa`); the working tree stayed clean. The container clock reads 2026-11-17 00:16 UTC, so the server e-mail test uses real dates (V36).


## Prioritised remaining gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Reorder steps by dragging (76) | S | To Do lets you drag steps; Trellis has no way to reorder them. — **Fixed (wave 6):** drag or keyboard reorder (W6U-02). |
| 2 | ~~No next-action prompt for task-source projects (bug, W-modal)~~ Fixed in wave 6 (W6D-04) | S | Prompt appears after completing the last flagged mail. |
| 3 | Planner: ~~create tasks (pick plan/bucket)~~ (wave 6, W6D-06); show Teams context (48) | M | New tasks, edits and deletions now flow both ways; Teams context is left. |
| 4 | Live check of the Graph integrations against a real Microsoft 365 tenant (12, 47, 48, 49) | S | All Graph evidence comes from fakes. |
| 5 | Voice capture through assistants (Siri/Cortana/Google) beyond dictation and the Shortcuts URL (50) | M | In-app dictation only. |
| 6 | AI suggestions outside claude.ai (62) | M | Only in claude.ai. |
| 7 | Assigned to me / sharing lists (11, 21) | L | Needs a multi-user model. |
| 8 | Drag tasks into Outlook itself (49) | L | Needs an Outlook add-in; Trellis calendar → Outlook event works. |
| 9 | Widgets / live tiles (58) | L | Native work. |
| 10 | Apple Watch app (61) | L | Native work. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: out of scope for a single-user app but possible on the web.
- Row 49 refers to the Todoist report's S97/V97 (Outlook calendar sync).
- Checklist: added #76 (reorder steps by dragging).
