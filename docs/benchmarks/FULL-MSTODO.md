# Full benchmark (round 3): Trellis vs Microsoft To Do

- **Reference tool:** Microsoft To Do (closed source)
- **Source basis:** knowledge-based (public docs are not reachable from this container; the checklist comes from the auditor's knowledge of Microsoft To Do as of 2025–2026). Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-16
- **Trellis commit:** `124042b` (branch feat/sync-and-native)
- **Round:** 3 (independent re-audit). Earlier reports: `scratchpad/fullbench/round2/FULL-MSTODO.md` (round 2) and `round1/FULL-MSTODO.md`. Builder claims ("Present (fixed)" / "Partial (improved)") in `docs/benchmarks/FULL-MSTODO.md` were treated as unverified; every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND3.md. Playwright/Chromium on file:///home/user/trellis/app/index.html (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860 (400×860 and dark mode for layout rows). Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Apps-only integrations ran in the PWA build (`node scripts/build-web.js pwa --out todoist-todo/pwa`, served on localhost, `TRELLIS_PLATFORM = "pwa"`) against my own Microsoft Graph fake (bearer token, `$filter`, `@odata.nextLink` paging, ETag, Prefer time zone). Google Calendar used the builders' connector fake (`app/test/fixtures/gcal-harness.js`, reviewed: it validates tool names, argument names/types/enums and local ISO times against the connector schemas) with my own scenario. E-mail reminders ran the real server process with my own SMTP sink. All round-1 and round-2 checks were re-run on this commit. Scripts in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (`node run.js` = node + todoist + mstodo + round2 + round3), tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js`, `t-round3.js` (S = Todoist, U = To Do), `s-email.js`; results `results.json` (round 2: `results-round2.json`); report `build3.js` + `rows-mstodo-r3.js` (rows by `mkrows3.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 3** | 75 | 64 | 6 | 4 | 0 | 0 | 1 | 74 | 86.5% | 90.5% |
| Round 2 (same 74 rows, round-2 statuses) | 74 | 57 | 7 | 8 | 1 | 0 | 1 | 73 | 78.1% | 82.9% |
| Round 1 (same 70 rows, round-1 statuses) | 70 | 40 | 15 | 13 | 1 | 0 | 1 | 69 | 58.0% | 68.8% |
| Builder claim (round-2 statuses + their round-3 claims) | 74 | 63 | | | | | | 73 | 86.3% | 89.7% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same. 71 rows carry a test id; 65 of those pass every check (the others are failing checks or INFO probes that document a Partial/Missing gap).

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| My Day | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Smart lists | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| Lists | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| Tasks | 27 | 26 | 1 | 0 | 0 | 0 | 0 | 96.3% | 98.1% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 4 | 0 | 4 | 0 | 0 | 0 | 0 | 0.0% | 50.0% |
| Settings | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Keyboard | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 6 | 2 | 1 | 2 | 0 | 0 | 1 | 40.0% | 50.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r3) | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|
| 1 | My Day | My Day: a daily list you add tasks to | knowledge-based | Present | Present | Present | M1 pass (t-mstodo.js); ui-sp.js / ui-base.js BODY.myday |  |
| 2 | My Day | Add any task to My Day (sun button / menu) | knowledge-based | Present | Present | Present | M2 pass (t-mstodo.js); ui-detail.js myday-toggle |  |
| 3 | My Day | My Day starts empty each morning | knowledge-based | Present | Present | Present | M3 pass (t-mstodo.js); ui-sp.js mydaySections "From previous days" | Yesterday's unfinished items are offered in a "From previous days" group rather than vanishing. |
| 4 | My Day | Suggestions pane (leftovers, due today/soon, starred) | knowledge-based | Present | Present | Present | M4 pass (t-mstodo.js); BODY.myday Suggestions | Heuristic differs (starred, priority ≥ 4, due by tomorrow). |
| 5 | My Day | Setting to auto-show tasks due today in My Day | knowledge-based | Present | Present | Partial | Q5 pass (t-round2.js); ui-todo-tt.js autoMyDay setting | Overdue tasks are added too; a task you take out stays out for the day (checked across a reload). |
| 6 | My Day | Daily background image for My Day | knowledge-based | Present ¹ | Missing | Missing | Q6 pass (t-round2.js); U6 pass (t-round3.js); ui-extra.js listThemes.myday = daily | Background on by default, changes each day, palette picks presets/colours/photo. |
| 7 | Smart lists | Important: starred tasks from all lists | knowledge-based | Present | Present | Present | M7 pass (t-mstodo.js); ui-base.js BODY.important |  |
| 8 | Smart lists | Planned: dated tasks grouped Earlier / Today / Tomorrow / This week / Later | knowledge-based | Present | Present | Partial | Q8 pass (t-round2.js); ui-todo-tt.js Planned smart list | Planned-only tasks are bucketed too. |
| 9 | Smart lists | All: every open task in one list | knowledge-based | Present | Present | Partial | Q9 pass (t-round2.js); ui-todo-tt.js All smart list |  |
| 10 | Smart lists | Completed smart list | knowledge-based | Present | Present | Present | M10 pass (t-mstodo.js); ui-views.js BODY.history |  |
| 11 | Smart lists | Assigned to me | knowledge-based | Missing | Missing | Missing | G-share INFO (run.js code probe); - | No sharing or assignment between people; possible on the web, so not N/A. |
| 12 | Smart lists | Flagged email from Outlook appears as tasks | knowledge-based | Present | Partial | Partial | U12 pass (t-round3.js); integrations-extra.js SOURCES.outlookMail (apps/PWA; via the sync server on claude.ai) | PWA build + my Graph fake: only flagged mail becomes tasks with an "Open in Outlook" link; completing marks the flag complete. Unverified against the real service. **Wave 5:** Graph sources now also run directly on the plain web page / self-hosted web app (browser CORS) — W5D-05. |
| 13 | Smart lists | Tasks: default list for tasks added without a list | knowledge-based | Present | Present | Present | M13 pass (t-mstodo.js); Inbox |  |
| 14 | Smart lists | Turn smart lists on or off | knowledge-based | Present | Present | Present | M14 pass (t-mstodo.js); ui-flows.js nav-hide |  |
| 15 | Lists | Create custom lists | knowledge-based | Present | Present | Present | M15 pass (t-mstodo.js); new-project modal |  |
| 16 | Lists | Group lists into folders | knowledge-based | Present | Present | Present | M16 pass (t-mstodo.js); Areas (ui-project.js new-area) |  |
| 17 | Lists | Emoji icon for a list | knowledge-based | Present | Present | Present | M17 pass (t-mstodo.js); bench.js icon picker |  |
| 18 | Lists | Colour or photo theme per list | knowledge-based | Present ¹ | Missing | Missing | Q18 pass (t-round2.js); U18 pass (t-round3.js); U18d pass (t-round3.js); ui-extra.js project.theme / settings.listThemes | Colour or picture per list and per smart list, kept after reload, readable in dark mode at 400 px. |
| 19 | Lists | Rename, duplicate and delete a list | knowledge-based | Present | Present | Present | M19 pass (t-mstodo.js); ui-project.js edit, pj-dup, pj-del |  |
| 20 | Lists | Reorder lists by dragging in the sidebar | knowledge-based | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); sidebar manual order + sidebar drag |  |
| 21 | Lists | Share a list with other people | knowledge-based | Missing | Missing | Missing | G-share INFO (run.js code probe); - | Single-user; not N/A on the web. |
| 22 | Lists | Print a list | knowledge-based | Present | Present | Missing | Q22 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 23 | Lists | Send a list by email | knowledge-based | Present | Present | Partial | Q23 pass (t-round2.js); ui-todo-tt.js tt-mail (mailto:) |  |
| 24 | Tasks | Add a task in a list with Enter | knowledge-based | Present | Present | Present | M24 pass (t-mstodo.js); #qa in a project page |  |
| 25 | Tasks | Setting: add new tasks on top | knowledge-based | Present | Present | Missing | Q25 pass (t-round2.js); ui-sp-vik.js spvAddTop (Settings → Quick add; add-bar toggle) | Applies to tasks added from the main composer. |
| 26 | Tasks | Complete with the circle and a completion sound | knowledge-based | Present | Present | Partial | Q26 pass (t-round2.js); ui-todo-tt.js completeSound | Opt-in (To Do has it on by default). |
| 27 | Tasks | Steps inside a task | knowledge-based | Present | Present | Present | M27 pass (t-mstodo.js); ui-detail.js d-newstep, stepDone |  |
| 28 | Tasks | Promote a step to a task | knowledge-based | Present | Present | Missing | Q28 pass (t-round2.js); ui-todo-tt.js step-promote |  |
| 29 | Tasks | Note per task | knowledge-based | Present | Present | Present | M29 pass (t-mstodo.js); ui-detail.js #d-notes |  |
| 30 | Tasks | Attach files to a task | knowledge-based | Present | Present | Partial | Q30 pass (t-round2.js); mindwtr-gaps.js localAttach | Local mode keeps files up to 5 MB inside the task (To Do: 25 MB). |
| 31 | Tasks | Due date: Today / Tomorrow / Next week / pick a date | knowledge-based | Present | Present | Present | M31 pass (t-mstodo.js); ui-detail.js d-qdate + date input |  |
| 32 | Tasks | Remind me: later today / tomorrow / next week / pick | knowledge-based | Present | Present | Present | M32 pass (t-mstodo.js); ui-detail.js remindersEditor | "In 1 hour" instead of "Later today". |
| 33 | Tasks | Repeat: daily, weekdays, weekly, monthly, yearly | knowledge-based | Present | Present | Present | M33 pass (t-mstodo.js); ui-detail.js rec-preset |  |
| 34 | Tasks | Coloured categories | knowledge-based | Present | Present | Present | M34 pass (t-mstodo.js); tags + tagColors | Not shared with Outlook. |
| 35 | Tasks | Star to mark important | knowledge-based | Present | Present | Present | M35 pass (t-mstodo.js); row star button |  |
| 36 | Tasks | Move a task to another list | knowledge-based | Present | Present | Present | M36 pass (t-mstodo.js); ui-detail.js #d-proj |  |
| 37 | Tasks | Drag a task onto a list or My Day in the sidebar | knowledge-based | Present | Present | Partial | M37 pass (t-mstodo.js); Q37 pass (t-round2.js); ui-todo-tt.js STATUS_DROP myday/important | My Day and Important sit in the collapsed "Extras" sidebar group by default; once it is open, drops work. |
| 38 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | M38 pass (t-mstodo.js); ui-detail.js d-dup |  |
| 39 | Tasks | Confirm before deleting | knowledge-based | Present (fixed) | Different by design | Different by design | U54 pass (t-round3.js); fixes-data.js confirmDelete | Setting "Confirm before deleting": the delete button asks for a second click. Off by default (To Do: on). **Wave 5:** per-preset default: choosing the Microsoft To Do key preset the first time turns "Confirm before deleting" on (To Do default), with an Undo toast; later preset changes keep the user's choice. Mindwtr default stays off. (W5U-09, wave5-ui.smoke.js) |
| 40 | Tasks | Created and completed dates shown | knowledge-based | Present | Present | Present | M40 pass (t-mstodo.js); ui-detail.js footer / d-done-at |  |
| 41 | Tasks | Dates typed in the title are recognised (uncertain) | knowledge-based | Present | Present | Present | M41 pass (t-mstodo.js); parse.js scanDates |  |
| 42 | Tasks | #tags typed in the title (uncertain) | knowledge-based | Present | Present | Present | M42 pass (t-mstodo.js); parse.js (#tag in Mindwtr mode, +tag in Trellis mode) | In the default Trellis mode # means project. |
| 43 | Views | Sort a list (importance, due, alphabetical, created) | knowledge-based | Present | Present | Present | M43 pass (t-mstodo.js); ui-base.js ltb-sort | No "added to My Day" sort. |
| 44 | Views | Group tasks (by category) (uncertain) | knowledge-based | Present | Present | Present | M44 pass (t-mstodo.js); ui-base.js ltb-group tag |  |
| 45 | Views | Show / hide completed tasks | knowledge-based | Present | Present | Present | M45 pass (t-mstodo.js); doneToggle |  |
| 46 | Views | Search tasks and notes | knowledge-based | Present | Present | Present | M46 pass (t-mstodo.js); BODY.search |  |
| 47 | Integrations | Same tasks in Outlook (Outlook Tasks sync) | knowledge-based | Present (fixed) | Missing | Missing | U47 FAIL (t-round3.js); integrations-extra.js SOURCES.mstodo (Graph, apps/PWA) | To Do lists import (paging, notes, due, importance, steps) and completing in Trellis completes the To Do task. Not two-way: a title edit and a task created in Trellis never reach To Do (U47). Unverified against the real service. **Wave 5:** two-way: with write-back on, Trellis renames, notes/priority/due edits, new tasks in the To Do project and deletions are written to To Do (Graph PATCH/POST/DELETE), and deleted tasks are no longer re-imported; in the apps, on the plain web page and on the sync server — W5D-05 (local Graph fake), W5S-05. |
| 48 | Integrations | Planner / Teams tasks | knowledge-based | Partial (improved) | Missing | Missing | U48 pass (t-round3.js); integrations-extra.js SOURCES.planner | Planner tasks assigned to me import and completing sets 100 % (ETag). Edits are not written back; no Teams features. **Wave 5:** Planner title / due / priority edits are written back (If-Match ETag) — W5D-05, W5S-05. New Planner tasks need a plan and bucket and are not pushed; no Teams features. |
| 49 | Integrations | Drag tasks into the Outlook calendar (uncertain) | knowledge-based | Partial ¹ | Partial | Partial | ui-calendar.js time blocking; ICS overlay | With Outlook calendar sync on (apps/PWA), scheduling a task on Trellis's calendar creates/moves its Outlook event (S97 in the Todoist report); no dragging into Outlook itself. |
| 50 | Integrations | Voice capture (Siri / Cortana) | knowledge-based | Partial | Partial | Partial | parity.js dictation; Shortcuts trellis://add | **Wave 5:** dictation now also works outside claude.ai through the Web Speech API (quick add and notes; no button where the API is absent). (W5U-14, wave5-ui.smoke.js) |
| 51 | Settings | Light / dark theme | knowledge-based | Present | Present | Present | M51 pass (t-mstodo.js); ui-layout.js set-theme |  |
| 52 | Settings | Notification / reminder settings | knowledge-based | Present | Present | Present | M52 pass (t-mstodo.js); Settings → Reminders |  |
| 53 | Settings | First day of the week | knowledge-based | Present | Present | Present | M53 pass (t-mstodo.js); settings.weekStart → calendar |  |
| 54 | Settings | Toggles: confirm before deleting, completion sound | knowledge-based | Present (fixed) | Partial | Partial | Q26 pass (t-round2.js); U54 pass (t-round3.js); fixes-data.js confirmDelete; ui-todo-tt.js completeSound | Both toggles exist and work; confirm-delete is off by default. **Wave 5:** see #39: confirm-delete turns on with the To Do key preset. (W5U-09, wave5-ui.smoke.js) |
| 55 | Settings | Interface language | knowledge-based | Present ¹ | Partial | Partial | M55 pass (t-mstodo.js); Q55 pass (t-round2.js); U55 pass (t-round3.js); i18n-extra.js + locales/{es,de,fr,pt-BR,ar} | Six languages; with German the sidebar, My Day header and dates switch. |
| 56 | Keyboard | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D due…) | knowledge-based | Present ¹ | Partial | Partial | U56 pass (t-round3.js); ui-extra.js key preset mstodo | Alt+T My Day, Ctrl+I important, Ctrl+D complete, Alt+N new task, Ctrl+L new list. In a browser Ctrl+N/Ctrl+T stay with the browser, so the Alt keys stand in. |
| 57 | Platform | Apps on Windows, macOS, iOS, Android and web | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ Tauri, mobile/ Capacitor; web page tested throughout | Native builds cannot run here. |
| 58 | Platform | Widgets / live tiles | knowledge-based | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 59 | Platform | Works offline and syncs | knowledge-based | Present | Present | Present | M59 pass (t-mstodo.js); N-sync pass (run.js node harness); N-authsync pass (run.js node harness); storage.js + sync.js |  |
| 60 | Platform | Import from other apps (Wunderlist/Todoist) | knowledge-based | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV | No Wunderlist (retired). |
| 61 | Platform | Apple Watch app | knowledge-based | Missing | Missing | Missing | G-watch INFO (run.js code probe); - |  |
| 62 | Platform | AI suggestions (Copilot) (uncertain) | knowledge-based | Partial | Partial | Partial | ui-flows.js CAP.sample | Only inside claude.ai. |
| 63 | Smart lists | Auto-hide empty smart lists | knowledge-based | Present | Present | Missing | Q63 pass (t-round2.js); ui-todo-tt.js hideEmptySmart |  |
| 64 | Views | Reverse sort order | knowledge-based | Present | Present | Missing | Q64 pass (t-round2.js); ui-todo-tt.js tt-rev | Reverses within each group when the list is grouped. |
| 65 | Tasks | Step count on the task row ("1 of 2") | knowledge-based | Present | Present | Present | M65 pass (t-mstodo.js); row meta n/m |  |
| 66 | Tasks | Overdue due dates shown in red | knowledge-based | Present | Present | Present | M66 pass (t-mstodo.js); .m-over |  |
| 67 | Tasks | Reminder notification with snooze | knowledge-based | Present | Present | Present | M67 pass (t-mstodo.js); reminders.js al-snooze |  |
| 68 | Tasks | Custom repeat: every N weeks on chosen days | knowledge-based | Present | Present | Present | M68 pass (t-mstodo.js); ui-detail.js rec-interval, rec-day |  |
| 69 | Tasks | Basic formatting in notes (bold, lists) (uncertain) | knowledge-based | Present | Present | Present | M69 pass (t-mstodo.js); parity.js notesMarkdownHTML | Markdown rather than a toolbar. |
| 70 | Lists | Task counts next to lists | knowledge-based | Present | Present | Present | M73 pass (t-mstodo.js); ui-base.js projectNav count |  |
| 71 | My Day | Remove a task from My Day | knowledge-based | Present | Present | (new row) | Q71 pass (t-round2.js); ui-detail.js myday-toggle |  |
| 72 | Tasks | Drag to reorder tasks in a list | knowledge-based | Present | Present | (new row) | Q72 pass (t-round2.js); ui-project.js listReorder |  |
| 73 | Tasks | Select several tasks (Ctrl-click) and act on them together | knowledge-based | Present | Present | (new row) | Q73 pass (t-round2.js); ui-interact.js selection; bulk bar |  |
| 74 | Smart lists | Mark a completed task as not completed | knowledge-based | Present | Present | (new row) | Q74 pass (t-round2.js); ui-views.js history toggle → reopenTask |  |
| 75 | Tasks | Add-task bar buttons for due date, reminder and repeat | knowledge-based | Present (fixed) | (new row) | (new row) | U75 FAIL (t-round3.js); quick-add syntax; composer buttons | No date/reminder/repeat buttons on the composer; typing "tomorrow", "remind", "every week" in the title does it. **Wave 5:** the add-task bar has Add due date / Remind me / Repeat buttons (Today, Tomorrow, Next week, pick a date; Later today, Tomorrow 9:00, Next week, pick a time; Daily, Weekdays, Weekly, Monthly, Yearly) shown as chips and applied to the next task added. (W5U-08, wave5-ui.smoke.js) |

¹ Builders claim this row is fixed or improved (see "Builder claims").

## Changed vs round 2

Round 2 (commit e27fa60): 74 rows, 57 Present, 78.1% (82.9% incl. partial). Round 3 (commit 124042b): 75 rows, 64 Present, 86.5% (90.5% incl. partial).

**Status changes (9):**

| # | Feature | Round 2 | Round 3 | Reason / evidence |
|---|---|---|---|---|
| 6 | Daily background image for My Day | Missing | Present | Background on by default, changes each day, palette picks presets/colours/photo. (Q6, U6) |
| 12 | Flagged email from Outlook appears as tasks | Partial | Present | PWA build + my Graph fake: only flagged mail becomes tasks with an "Open in Outlook" link; completing marks the flag complete. Unverified against the real service. (U12) |
| 18 | Colour or photo theme per list | Missing | Present | Colour or picture per list and per smart list, kept after reload, readable in dark mode at 400 px. (Q18, U18, U18d) |
| 39 | Confirm before deleting | Different by design | Present | Setting "Confirm before deleting": the delete button asks for a second click. Off by default (To Do: on). (U54) |
| 47 | Same tasks in Outlook (Outlook Tasks sync) | Missing | Partial | To Do lists import (paging, notes, due, importance, steps) and completing in Trellis completes the To Do task. Not two-way: a title edit and a task created in Trellis never reach To Do (U47). Unverified against the real service. (U47) |
| 48 | Planner / Teams tasks | Missing | Partial | Planner tasks assigned to me import and completing sets 100 % (ETag). Edits are not written back; no Teams features. (U48) |
| 54 | Toggles: confirm before deleting, completion sound | Partial | Present | Both toggles exist and work; confirm-delete is off by default. (Q26, U54) |
| 55 | Interface language | Partial | Present | Six languages; with German the sidebar, My Day header and dates switch. (M55, Q55, U55) |
| 56 | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D due…) | Partial | Present | Alt+T My Day, Ctrl+I important, Ctrl+D complete, Alt+N new task, Ctrl+L new list. In a browser Ctrl+N/Ctrl+T stay with the browser, so the Alt keys stand in. (U56) |

**Rows added (1):** #75 Add-task bar buttons for due date, reminder and repeat (Partial).

**Rows removed:** none.

**Regressions vs round 2:** none. All round-1/round-2 To Do checks pass on this commit; Q6, Q18, Q54, Q55, Q56 and M55 now pass and each got a behaviour test in t-round3.js.

## Builder claims

Builders claim 8 rows as fixed or improved since round 2. Confirmed at the claimed status: 7 (#6, #12, #18, #48, #49, #55, #56). Not confirmed: 1.

### Builder claims not confirmed

| # | Feature | Builder claim | My status | Why |
|---|---|---|---|---|
| 47 | Same tasks in Outlook (Outlook Tasks sync) | Present | Partial | To Do lists import (paging, notes, due, importance, steps) and completing in Trellis completes the To Do task. Not two-way: a title edit and a task created in Trellis never reach To Do (U47). Unverified against the real service. |

- **#47** — rejected as Present: To Do tasks import into Trellis (with paging, notes, due, importance, steps) and completing in Trellis completes them in To Do, but it is not "the same tasks in both": a rename in Trellis and a task created in Trellis never reach To Do (U47). Apps/PWA only (claude.ai via the sync server). Unverified against the real service.
- **#12** — confirmed with my own Graph fake in the PWA build (flagged only, link, completion clears the flag); unverified against the real service.
- **#48 / #49** — "improved" is accurate; both stay Partial.
- **#55** — confirmed: six languages; the sidebar, My Day header and dates switch.
- Not claimed but changed: #39 and #54 (confirm-before-delete setting now exists, off by default).

## Bugs and regressions found outside the checklist

- **Calendar sync ignores planned dates** (`integrations-extra.js` `GX.cal.eligible` checks only `start`/`due`). In Todoist quick-add style every dated task is stored as `planned`, so "Leg day tomorrow at 7am #Gym" never becomes a Google or Outlook event (S96p). The server e-mail digest has the same blind spot (`digestOf` reads `due` only).
- **Todoist CSV round trip loses recurrence:** a weekly task is exported with DATE `every monday starting 2026-11-23`; Trellis's own Todoist importer reads it back with no date and no recurrence (S95r).
- **"Add task below/above" in the Inbox** puts the new task at the bottom of the Inbox; in projects it lands in the right place (S136). `fixes-ui.js` `form:fx-ins` reorders `order` among project siblings, but the Inbox uses the per-list drag order.
- **Quick add "#Inbox /Reading"** does not file into the Inbox section; the title keeps "/Reading" (S132).
- **Calendar day + composer in Todoist style** stores the picked day as a deadline (`due`), not the Todoist date (`planned`) (S144). Minor.
- **Upcoming board at 1280 px:** day columns past the viewport need horizontal scrolling inside the board before you can drop on them. Expected for a board, noted only because drag-and-drop can't scroll it automatically.
- **Container restart:** the first full run was cut off by a container restart. Everything was re-run on commit 124042b (d297ac0 plus translation files only; English behaviour unchanged). I built the PWA into my own folder (`--out`) and the working tree stayed clean. Test harness note: board drags need the destination column measured before the mouse goes down (S128); that is a quirk of the test, not of the app.
- Layout and dark mode: the round-3 screens (Activity, Inbox sections, Today/Upcoming board, project calendar, Settings → Data / Calendar / Integrations, themed My Day) checked at 400 px in dark mode; see L400 for horizontal overflow and page errors. The themed list card stays readable in dark mode (U18d). No page errors in any round-3 browser context (errors-r3-todoist, errors-r3-mstodo, errors-pwa).


## Prioritised remaining gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Two-way Microsoft To Do sync: push edits and new tasks to Graph, not only completion (47, 48) | M | Users expect the same tasks in both apps. |
| 2 | Add-task bar buttons for due date, reminder and repeat (75) | S | To Do's main way to set dates without typing. |
| 3 | Confirm-before-delete on by default for To Do users (39, 54) | S | To Do asks by default. |
| 4 | Outlook calendar sync and Graph sources on the web page, not only apps/PWA (49, 12, 47) | M | Web users rely on the sync server. |
| 5 | Assigned to me / sharing lists (11, 21) | L | Needs a multi-user model. |
| 6 | Widgets and watch app (58, 61) | L | Native work. |
| 7 | Voice capture beyond dictation/Shortcuts (50) | M | Partial today. |
| 8 | AI suggestions outside claude.ai (62) | M | Only in claude.ai. |
| 9 | Drag tasks into Outlook itself (49) | L | Needs an Outlook add-in. |
| 10 | Make the confirm-delete and completion-sound defaults follow the "To Do" profile when picked | S | Comfort for switchers. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: out of scope for a single-user app but possible on the web.
- My Day / Important / Planned / All are now visible in the open "Smart lists" sidebar group on first run (U-side); the round-2 note about the collapsed "Extras" group is resolved.
- Row 49 refers to the Todoist report's S97 (Outlook calendar sync in the PWA).
- New row this round: #75.
