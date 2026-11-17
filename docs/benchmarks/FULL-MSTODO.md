# Full benchmark (round 8): Trellis vs Microsoft To Do

- **Reference tool:** Microsoft To Do (closed source)
- **Source basis:** knowledge-based. Public docs can't be reached from this container, so the checklist comes from the auditor's knowledge of Microsoft To Do as of 2025–2026. Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-11-17
- **Trellis commit:** `f8b0fa1` (branch feat/sync-and-native, "Wave 10 complete"). I audited a frozen `git archive f8b0fa1` copy (`scratchpad/fullbench/todoist-todo/trellis-r8`); /home/user/trellis was not touched.
- **Round:** 8 (independent re-audit). Earlier reports: `scratchpad/fullbench/round7/FULL-MSTODO.md`, `round6/` … `round1/`. Builder claims ("Present (fixed)" / "Partial (improved)" rows and "Wave 10" notes) in `docs/benchmarks/FULL-MSTODO.md` were treated as unverified. Every status below comes from my own tests.
- **Method:** RUBRIC.md + ROUND8.md. Playwright/Chromium on the frozen app (local mode, locale en-US), clock pinned to 2026-11-16 10:00, 1280×860; 400×860 in dark mode for layout. Any page error fails a check. Todoist-syntax tests set `S.settings.quickAddMode = "todoist"`. Microsoft Graph rows ran against my own Graph fake, on the plain web page and in the PWA rebuilt from the frozen copy. Planner create/delete ran against two versions of the fake: a lenient one, and a faithful one where `/me/planner/tasks` returns only tasks assigned to the user, as Graph documents. Google Calendar used the builders' connector fake, reviewed in round 3. E-mail and ICS fetch ran the real server process (my own SMTP sink and feed server). All round-1 to round-7 checks were re-run on this commit (no regressions). Wave-10 server features ran against the real server process (`node src/server.js` from the frozen copy) with my own receivers: a Zapier-style catch hook, a Slack incoming-webhook sink, and a fake Web Push service that verifies VAPID and decrypts RFC 8291 with my own code. A DNS preload made a public-looking name resolve to private addresses for the SSRF check. Browser sync was tested with two Chromium devices against the real server, once with the PWA served by the server and once with it on its own origin. Ramble ran in a separate Chromium with a fake microphone (`--use-fake-device-for-media-stream`). AI rows ran against my own fake Anthropic / OpenAI-compatible endpoints (Messages API, chat completions, audio transcriptions), configured through Settings → AI like a user would. Scripts are in `scratchpad/fullbench/todoist-todo/`: runner `run.js` (parts: node, todoist, mstodo, round2, round3, r4t, r4m, r5t, r5m, r6t, r6m, r7t, r7m, r8node, r8t, r8m); tests `t-todoist.js`, `t-mstodo.js`, `t-round2.js` … `t-round7.js`, `t-round8.js` (Y8 = Todoist, Y8M = To Do), `r8/s-w10.js`, `r8/t-push.js`, `r8/t-sync.js`, `r8/t-hooks-ui.js` (+ `r8/dns-fake.js`), `s-email.js`, `s-email4.js`, `s-ics5.js`; results `results.json` (copy `results-round8.json`; round 7 in `results-round7.json`); logs `run8-*.log`; report `build8.js` + `rows-*-r8.js` (made by `mkrows8.js`).

## Score

| | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| **Round 8** | 79 | 71 | 4 | 3 | 0 | 0 | 1 | 78 | 91.0% | 93.6% |
| Round 7 (same 78 rows, round-7 statuses) | 78 | 71 | 3 | 3 | 0 | 0 | 1 | 77 | 92.2% | 94.2% |
| Round 6 (same 77 rows, round-6 statuses) | 77 | 70 | 3 | 3 | 0 | 0 | 1 | 76 | 92.1% | 94.1% |
| Round 5 (same 77 rows, round-5 statuses) | 77 | 67 | 5 | 4 | 0 | 0 | 1 | 76 | 88.2% | 91.4% |
| Round 4 (same 76 rows, round-4 statuses) | 76 | 66 | 4 | 5 | 0 | 0 | 1 | 75 | 88.0% | 90.7% |
| Round 3 (same 75 rows, round-3 statuses) | 75 | 64 | 6 | 4 | 0 | 0 | 1 | 74 | 86.5% | 90.5% |
| Round 2 (same 74 rows, round-2 statuses) | 74 | 57 | 7 | 8 | 1 | 0 | 1 | 73 | 78.1% | 82.9% |
| Round 1 (same 70 rows, round-1 statuses) | 70 | 40 | 15 | 13 | 1 | 0 | 1 | 69 | 58.0% | 68.8% |
| Builder claim (round-7 statuses + their round-8 claims, 78 rows) | 78 | 71 | 3 | 3 | 0 | 0 | 1 | 77 | 92.2% | 94.2% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator. 77 rows carry a test id, and 71 of those pass every check. The rest are failing checks or INFO probes that document a Partial/Missing gap.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| My Day | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Smart lists | 10 | 9 | 1 | 0 | 0 | 0 | 0 | 90.0% | 95.0% |
| Lists | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| Tasks | 30 | 30 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 4 | 2 | 2 | 0 | 0 | 0 | 0 | 50.0% | 75.0% |
| Settings | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Keyboard | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 6 | 2 | 1 | 2 | 0 | 0 | 1 | 40.0% | 50.0% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (r8) | r7 | r6 | r5 | r4 | r3 | r2 | r1 | Evidence (test id → file; code) | Gap note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | My Day | My Day: a daily list you add tasks to | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M1 pass (t-mstodo.js); ui-sp.js / ui-base.js BODY.myday |  |
| 2 | My Day | Add any task to My Day (sun button / menu) | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M2 pass (t-mstodo.js); ui-detail.js myday-toggle |  |
| 3 | My Day | My Day starts empty each morning | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M3 pass (t-mstodo.js); ui-sp.js mydaySections "From previous days" | Yesterday's unfinished items are offered in a "From previous days" group rather than vanishing. |
| 4 | My Day | Suggestions pane (leftovers, due today/soon, starred) | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M4 pass (t-mstodo.js); BODY.myday Suggestions | Heuristic differs (starred, priority ≥ 4, due by tomorrow). |
| 5 | My Day | Setting to auto-show tasks due today in My Day | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Partial | Q5 pass (t-round2.js); ui-todo-tt.js autoMyDay setting | Overdue tasks are added too; a task you take out stays out for the day (checked across a reload). |
| 6 | My Day | Daily background image for My Day | knowledge-based | Present | Present | Present | Present | Present | Present | Missing | Missing | Q6 pass (t-round2.js); U6 pass (t-round3.js); ui-extra.js listThemes.myday = daily | Background on by default, changes each day, palette picks presets/colours/photo. |
| 7 | Smart lists | Important: starred tasks from all lists | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M7 pass (t-mstodo.js); ui-base.js BODY.important |  |
| 8 | Smart lists | Planned: dated tasks grouped Earlier / Today / Tomorrow / This week / Later | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Partial | Q8 pass (t-round2.js); ui-todo-tt.js Planned smart list | Planned-only tasks are bucketed too. |
| 9 | Smart lists | All: every open task in one list | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Partial | Q9 pass (t-round2.js); ui-todo-tt.js All smart list |  |
| 10 | Smart lists | Completed smart list | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M10 pass (t-mstodo.js); ui-views.js BODY.history |  |
| 11 | Smart lists | Assigned to me | knowledge-based | Partial | Partial | Partial | Missing | Missing | Missing | Missing | Missing | ZM48 pass (t-round6.js); Y7M11 pass (t-round7.js); G-share INFO (run.js code probe); wave9-data.js route "assigned" (assignedToMe: Planner ref.mine, settings.myName) + fixes-ui.js fx-smart-nav | Improved (wave 9) but still Partial. There is now an "Assigned to me" list, and Settings → Sidebar can put it in the Smart lists group. It shows open Planner tasks assigned to me, grouped "Marketing launch · To do", and leaves out someone else's task and the unassigned plan task, even after opting in to import it. A completed task leaves the list. Tasks whose person is my own name ("Robin") are listed too (Y7M11). Missing: assignment inside shared To Do lists (no list sharing). |
| 12 | Smart lists | Flagged email from Outlook appears as tasks | knowledge-based | Present | Present | Present | Present | Present | Present | Partial | Partial | U12 pass (t-round3.js); W12 pass (t-round4.js); Y-modal pass (t-round5.js); integrations-extra.js SOURCES.outlookMail (web page, apps/PWA; via the sync server on claude.ai) | Flagged mail becomes tasks with an "Open in Outlook" link; completing marks the flag complete (W12, my Graph fake). Round-4 bug fixed: completing the last flagged-mail task in its project no longer opens the next-action prompt, while a plain project still asks (Y-modal). Unverified against the real service. |
| 13 | Smart lists | Tasks: default list for tasks added without a list | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M13 pass (t-mstodo.js); Inbox |  |
| 14 | Smart lists | Turn smart lists on or off | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M14 pass (t-mstodo.js); ui-flows.js nav-hide |  |
| 15 | Lists | Create custom lists | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M15 pass (t-mstodo.js); new-project modal |  |
| 16 | Lists | Group lists into folders | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M16 pass (t-mstodo.js); Areas (ui-project.js new-area) |  |
| 17 | Lists | Emoji icon for a list | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M17 pass (t-mstodo.js); bench.js icon picker |  |
| 18 | Lists | Colour or photo theme per list | knowledge-based | Present | Present | Present | Present | Present | Present | Missing | Missing | Q18 pass (t-round2.js); U18 pass (t-round3.js); U18d pass (t-round3.js); ui-extra.js project.theme / settings.listThemes | Colour or picture per list and per smart list, kept after reload, readable in dark mode at 400 px. |
| 19 | Lists | Rename, duplicate and delete a list | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M19 pass (t-mstodo.js); ui-project.js edit, pj-dup, pj-del |  |
| 20 | Lists | Reorder lists by dragging in the sidebar | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Partial | T135 pass (t-todoist.js); R135s pass (t-round2.js); sidebar manual order + sidebar drag |  |
| 21 | Lists | Share a list with other people | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | Missing | Missing | G-share INFO (run.js code probe); - | Single-user; not N/A on the web. |
| 22 | Lists | Print a list | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Missing | Q22 pass (t-round2.js); ui-todo-tt.js tt-print + print CSS |  |
| 23 | Lists | Send a list by email | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Partial | Q23 pass (t-round2.js); ui-todo-tt.js tt-mail (mailto:) |  |
| 24 | Tasks | Add a task in a list with Enter | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M24 pass (t-mstodo.js); #qa in a project page |  |
| 25 | Tasks | Setting: add new tasks on top | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Missing | Q25 pass (t-round2.js); ui-sp-vik.js spvAddTop (Settings → Quick add; add-bar toggle) | Applies to tasks added from the main composer. |
| 26 | Tasks | Complete with the circle and a completion sound | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Partial | Q26 pass (t-round2.js); ui-todo-tt.js completeSound | Opt-in (To Do has it on by default). |
| 27 | Tasks | Steps inside a task | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M27 pass (t-mstodo.js); ui-detail.js d-newstep, stepDone |  |
| 28 | Tasks | Promote a step to a task | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Missing | Q28 pass (t-round2.js); ui-todo-tt.js step-promote |  |
| 29 | Tasks | Note per task | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M29 pass (t-mstodo.js); ui-detail.js #d-notes |  |
| 30 | Tasks | Attach files to a task | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Partial | Q30 pass (t-round2.js); ZM30 pass (t-round6.js); mindwtr-gaps.js localAttach + wave7-data.js IndexedDB file store | Local mode: a 20 MB file attaches from the task details and comes back byte-for-byte after a reload (ZM30, wave-7 IndexedDB store; cap 50 MB by default, To Do: 25 MB). |
| 31 | Tasks | Due date: Today / Tomorrow / Next week / pick a date | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M31 pass (t-mstodo.js); ui-detail.js d-qdate + date input |  |
| 32 | Tasks | Remind me: later today / tomorrow / next week / pick | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M32 pass (t-mstodo.js); ui-detail.js remindersEditor | "In 1 hour" instead of "Later today". |
| 33 | Tasks | Repeat: daily, weekdays, weekly, monthly, yearly | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M33 pass (t-mstodo.js); ui-detail.js rec-preset |  |
| 34 | Tasks | Coloured categories | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M34 pass (t-mstodo.js); tags + tagColors | Not shared with Outlook. |
| 35 | Tasks | Star to mark important | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M35 pass (t-mstodo.js); row star button |  |
| 36 | Tasks | Move a task to another list | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M36 pass (t-mstodo.js); ui-detail.js #d-proj |  |
| 37 | Tasks | Drag a task onto a list or My Day in the sidebar | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Partial | M37 pass (t-mstodo.js); Q37 pass (t-round2.js); ui-todo-tt.js STATUS_DROP myday/important | My Day and Important sit in the collapsed "Extras" sidebar group by default; once it is open, drops work. |
| 38 | Tasks | Duplicate a task | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M38 pass (t-mstodo.js); ui-detail.js d-dup |  |
| 39 | Tasks | Confirm before deleting | knowledge-based | Present | Present | Present | Present | Present | Present | Different by design | Different by design | U54 pass (t-round3.js); W39 pass (t-round4.js); fixes-data.js confirmDelete | Choosing the Microsoft To Do key preset turns "Confirm before deleting" on (To Do default); the delete button then needs a second click (W39). |
| 40 | Tasks | Created and completed dates shown | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M40 pass (t-mstodo.js); ui-detail.js footer / d-done-at |  |
| 41 | Tasks | Dates typed in the title are recognised (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M41 pass (t-mstodo.js); parse.js scanDates |  |
| 42 | Tasks | #tags typed in the title (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M42 pass (t-mstodo.js); parse.js (#tag in Mindwtr mode, +tag in Trellis mode) | In the default Trellis mode # means project. |
| 43 | Views | Sort a list (importance, due, alphabetical, created) | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M43 pass (t-mstodo.js); ui-base.js ltb-sort | No "added to My Day" sort. |
| 44 | Views | Group tasks (by category) (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M44 pass (t-mstodo.js); ui-base.js ltb-group tag |  |
| 45 | Views | Show / hide completed tasks | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M45 pass (t-mstodo.js); doneToggle |  |
| 46 | Views | Search tasks and notes | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M46 pass (t-mstodo.js); BODY.search |  |
| 47 | Integrations | Same tasks in Outlook (Outlook Tasks sync) | knowledge-based | Present | Present | Present | Present | Present | Partial | Missing | Missing | U47 pass (t-round3.js); W47-web pass (t-round4.js); W47-pwa pass (t-round4.js); integrations-extra.js SOURCES.mstodo push:true (Graph PATCH/POST/DELETE) | Two-way with my Graph fake, on the plain web page and in the PWA: Trellis rename + notes + importance + due → PATCH; a task added in the To Do project → POST (no duplicate after the next sync); delete → DELETE and never re-imported; a rename made in To Do comes back (W47-*). Unverified against the real service. |
| 48 | Integrations | Planner / Teams tasks | knowledge-based | Present | Present | Present | Partial | Partial | Partial | Missing | Missing | U48 pass (t-round3.js); W48 pass (t-round4.js); Y48 pass (t-round5.js); Y48f pass (t-round5.js); ZM48 pass (t-round6.js); ZM48ctx pass (t-round6.js); Y7M48 pass (t-round7.js); integrations-extra.js SOURCES.planner (GET /me, assignments, /planner/plans/{id}/tasks) + wave6-data.js "Microsoft Planner: new tasks" | As round 6 (create with assignment, complete and delete with ETags against my faithful Graph fake; ZM48). Round-6 minor gaps fixed: imported rows show "Marketing launch · To do", and so does the details panel (ZM48ctx, Y7M48). With a default plan, unassigned plan tasks now stay out unless "Also import the plan's unassigned tasks" is ticked (off by default; Y7M48). No Teams-specific UI. Unverified against the real service. |
| 49 | Integrations | Drag tasks into the Outlook calendar (uncertain) | knowledge-based | Partial | Partial | Partial | Partial | Partial | Partial | Partial | Partial | ui-calendar.js time blocking; ICS overlay | With Outlook calendar sync on (apps/PWA), scheduling a task on Trellis's calendar creates/moves its Outlook event (S97 in the Todoist report); no dragging into Outlook itself. |
| 50 | Integrations | Voice capture (Siri / Cortana) | knowledge-based | Partial | Partial | Partial | Partial | Partial | Partial | Partial | Partial | W50 INFO (t-round4.js); parity.js dictation; Shortcuts trellis://add | In-app dictation works through the Web Speech API (fake recogniser filled quick add, W50). Wave 10 adds voice settings, Gemini speech-to-text and "keep recording", all inside the app. No Siri / Cortana / assistant integration beyond the Shortcuts URL. |
| 51 | Settings | Light / dark theme | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M51 pass (t-mstodo.js); ui-layout.js set-theme |  |
| 52 | Settings | Notification / reminder settings | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M52 pass (t-mstodo.js); Settings → Reminders |  |
| 53 | Settings | First day of the week | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M53 pass (t-mstodo.js); settings.weekStart → calendar |  |
| 54 | Settings | Toggles: confirm before deleting, completion sound | knowledge-based | Present | Present | Present | Present | Present | Present | Partial | Partial | Q26 pass (t-round2.js); U54 pass (t-round3.js); W39 pass (t-round4.js); fixes-data.js confirmDelete; ui-todo-tt.js completeSound | Both toggles exist and work; confirm-delete is off by default. |
| 55 | Settings | Interface language | knowledge-based | Present | Present | Present | Present | Present | Present | Partial | Partial | M55 pass (t-mstodo.js); Q55 pass (t-round2.js); U55 pass (t-round3.js); W55 pass (t-round4.js); i18n-extra.js + locales/{es,de,fr,pt-BR,ar} | 15 languages plus "auto" (W55); with German the sidebar, My Day header and dates switch (U55). |
| 56 | Keyboard | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D due…) | knowledge-based | Present | Present | Present | Present | Present | Present | Partial | Partial | U56 pass (t-round3.js); ui-extra.js key preset mstodo | Alt+T My Day, Ctrl+I important, Ctrl+D complete, Alt+N new task, Ctrl+L new list. In a browser Ctrl+N/Ctrl+T stay with the browser, so the Alt keys stand in. |
| 57 | Platform | Apps on Windows, macOS, iOS, Android and web | knowledge-based | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | desktop/ Tauri, mobile/ Capacitor; web page tested throughout | Native builds cannot run here. |
| 58 | Platform | Widgets / live tiles | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | Missing | Missing | G-widget INFO (run.js code probe); - |  |
| 59 | Platform | Works offline and syncs | knowledge-based | Partial | Present | Present | Present | Present | Present | Present | Present | M59 pass (t-mstodo.js); N-sync pass (run.js node harness); N-authsync pass (run.js node harness); Y8-113cross pass (r8/t-sync.js (real server + PWA)); Y8-113same FAIL (r8/t-sync.js (real server + PWA)); storage.js + sync.js | Offline works (M59). Sync: Works between devices when the web app runs on its own address and talks to the server through CORS: two browser devices exchanged a new task, a completion and a task added through the REST API, and local work survived a reload (Y8-113cross). Broken in the PWA served by the sync server itself (the documented one-address setup, and the one Web Push needs): the generated sw.js answers same-origin GET requests cache-first, so GET /v1/data always returns the first snapshot it ever cached. Device B never sees A's later tasks or REST changes, and a task A creates after its first sync disappears from A after the next sync and after a reload (the server keeps it) (Y8-113same; same on 54a489e). Engine and server merge tests still pass (N-sync, N-authsync). **Fixed after round 8:** sw.js now caches only an allow-list of the app's static files (precache + versioned runtime cache); /v1/*, /push/*, /hooks/*, /caldav, /.well-known/*, /mcp, Authorization, non-GET and cache: no-store requests always go to the network, and the new cache version (r2) deletes the poisoned caches of existing installs on update (SWC-01..03, app/test/sw-cache.smoke.js: PWA served by a real sync server at "/", two devices, syncs and reloads, upgrade from a poisoned worker). |
| 60 | Platform | Import from other apps (Wunderlist/Todoist) | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | T115 pass (t-todoist.js); Settings → Data → Todoist CSV | No Wunderlist (retired). |
| 61 | Platform | Apple Watch app | knowledge-based | Missing | Missing | Missing | Missing | Missing | Missing | Missing | Missing | G-watch INFO (run.js code probe); - |  |
| 62 | Platform | AI suggestions (Copilot) (uncertain) | knowledge-based | Present | Present | Present | Partial | Partial | Partial | Partial | Partial | ZM62 pass (t-round6.js); Z105 pass (t-round6.js); appflowy-ai.js web provider (Settings → AI) → CAP.sample; ui-detail.js ai-steps | Outside claude.ai now: with my fake OpenAI-compatible endpoint and a key in Settings → AI, "Suggest steps" proposes 3 steps that are added to the task (ZM62); the Anthropic path and AI brain dump work too (Z105). Needs the user's own API key (Copilot comes with the Microsoft 365 licence). Unverified against the real service. |
| 63 | Smart lists | Auto-hide empty smart lists | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Missing | Q63 pass (t-round2.js); ui-todo-tt.js hideEmptySmart |  |
| 64 | Views | Reverse sort order | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Missing | Q64 pass (t-round2.js); ui-todo-tt.js tt-rev | Reverses within each group when the list is grouped. |
| 65 | Tasks | Step count on the task row ("1 of 2") | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M65 pass (t-mstodo.js); row meta n/m |  |
| 66 | Tasks | Overdue due dates shown in red | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M66 pass (t-mstodo.js); .m-over |  |
| 67 | Tasks | Reminder notification with snooze | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M67 pass (t-mstodo.js); reminders.js al-snooze |  |
| 68 | Tasks | Custom repeat: every N weeks on chosen days | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M68 pass (t-mstodo.js); ui-detail.js rec-interval, rec-day |  |
| 69 | Tasks | Basic formatting in notes (bold, lists) (uncertain) | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M69 pass (t-mstodo.js); parity.js notesMarkdownHTML | Markdown rather than a toolbar. |
| 70 | Lists | Task counts next to lists | knowledge-based | Present | Present | Present | Present | Present | Present | Present | Present | M73 pass (t-mstodo.js); ui-base.js projectNav count |  |
| 71 | My Day | Remove a task from My Day | knowledge-based | Present | Present | Present | Present | Present | Present | Present | (new row) | Q71 pass (t-round2.js); ui-detail.js myday-toggle |  |
| 72 | Tasks | Drag to reorder tasks in a list | knowledge-based | Present | Present | Present | Present | Present | Present | Present | (new row) | Q72 pass (t-round2.js); ui-project.js listReorder |  |
| 73 | Tasks | Select several tasks (Ctrl-click) and act on them together | knowledge-based | Present | Present | Present | Present | Present | Present | Present | (new row) | Q73 pass (t-round2.js); ui-interact.js selection; bulk bar |  |
| 74 | Smart lists | Mark a completed task as not completed | knowledge-based | Present | Present | Present | Present | Present | Present | Present | (new row) | Q74 pass (t-round2.js); ui-views.js history toggle → reopenTask |  |
| 75 | Tasks | Add-task bar buttons for due date, reminder and repeat | knowledge-based | Present | Present | Present | Present | Present | Partial | (new row) | (new row) | U75 pass (t-round3.js); W75 pass (t-round4.js); wave5-ui.js add-task bar (Add due date / Remind me / Repeat) | Due (Today/Tomorrow/Next week/pick), Remind me (Later today/Tomorrow 9:00/Next week/pick) and Repeat (Daily/Weekdays/Weekly/Monthly/Yearly) show as chips and apply to the next task (W75); fits at 400 px dark (L400b). |
| 76 | Tasks | Reorder steps inside a task by dragging | knowledge-based | Present | Present | Present | Present | Missing | (new row) | (new row) | (new row) | W76 pass (t-round4.js); Y76 pass (t-round5.js); wave6-ui.js step grips (W6U.moveStep) | Dragging a step by its grip or by its row moves it (real mouse); grip + ↑/↓ and Alt+↑/↓ in the step text move it from the keyboard, focus stays and the move is announced; the order survives a reload (Y76). |
| 77 | Settings | Setting: move starred (important) tasks to the top of lists | knowledge-based | Present | Present | Present | Partial | (new row) | (new row) | (new row) | (new row) | ZM77 pass (t-round6.js); wave7-ui.js starredTop (Settings → General → Starred tasks) | Round-5 gap fixed: the setting is off by default; switched on, starred open tasks move to the top of the project list, Next and My Day while the rest keep their manual order (A,B,D under C,E); a completed starred task drops out of the top; the setting survives a reload (ZM77). |
| 78 | Tasks | Undo a delete (toast Undo / Ctrl+Z) | knowledge-based | Present | Present | (new row) | (new row) | (new row) | (new row) | (new row) | (new row) | Y7M78 pass (t-round7.js); core.js toast(msg, undo); ui-detail.js d-trash | Deleted a task from its details panel. The toast offered Undo, and clicking it restored the task (Y7M78). Ctrl+Z does the same (Todoist row #149, Y7149). |
| 79 | Tasks | Pasting several lines into the add-task box offers to add one task per line (uncertain) | knowledge-based | Present | (new row) | (new row) | (new row) | (new row) | (new row) | (new row) | (new row) | Y8M79 pass (t-round8.js); wave9-ui.js paste handler (w9u-paste) → batch add in the current list | In the list "Groceries", pasting "Milk / Eggs / Bread" asked "Add 3 tasks?", and all three landed in that list (Y8M79). |

¹ Builders claim this row is fixed or improved since round 7 (see "Builder claims").

## Changed vs round 7

Round 7 (commit 54a489e): 78 rows, 71 Present, 92.2% (94.2% incl. partial). Round 8 (commit f8b0fa1): 79 rows, 71 Present, 91.0% (93.6% incl. partial).

**Status changes (1):**

| # | Feature | Round 7 | Round 8 | Reason / evidence |
|---|---|---|---|---|
| 59 | Works offline and syncs | Present | Partial | Offline works (M59). Sync: Works between devices when the web app runs on its own address and talks to the server through CORS: two browser devices exchanged a new task, a completion and a task added through the REST API, and local work survived a reload (Y8-113cross). Broken in the PWA served by the sync server itself (the documented one-address setup, and the one Web Push needs): the generated sw.js answers same-origin GET requests cache-first, so GET /v1/data always returns the first snapshot it ever cached. Device B never sees A's later tasks or REST changes, and a task A creates after its first sync disappears from A after the next sync and after a reload (the server keeps it) (Y8-113same; same on 54a489e). Engine and server merge tests still pass (N-sync, N-authsync). (M59, N-sync, N-authsync, Y8-113cross, Y8-113same) |

**Why #59 changed:** Not a regression. Earlier rounds evidenced sync only through engine and server tests. This round I added two-device browser tests against the real server, and they show the PWA served by the sync server losing data on the device (Y8-113same; same on 54a489e).

**Not a status change:** #50 stays Partial. Wave 10 voice settings, Gemini speech-to-text and "keep recording" are in-app only. #11 stays Partial (Y7M11 re-ran).

**Rows added (1):** #79 Pasting several lines into the add-task box offers to add one task per line (Present).

**Rows removed:** none.

**Regressions vs round 7:** none in the checks. Every round-1 to round-7 check that passed in round 7 still passes on f8b0fa1 (331 checks; `run8-a/b/c.log`; results-round7.json compared with results-r8-rerun.json), and the round-7 INFO check Y7148d now passes. Sync drops to Partial (Todoist #113, To Do #59) because of a bug that is not new: it is the same on 54a489e, and I found it this round by testing browser sync against the real server for the first time (Y8-113same; see Bugs #3).

## Builder claims

Builders claim 0 row statuses as fixed or improved for round 8. Confirmed at (or above) the claimed status: 0 (none). Not confirmed: 0.

### Builder claims not confirmed

None at row level.

- The builders made no new row claims for Microsoft To Do in wave 10. I re-tested every round-7 Partial / Missing row (#11, #21, #49, #50, #58, #61); none changed.

## Bugs and regressions

**Round-7 bugs, re-checked on f8b0fa1**

| Round-7 bug | Now | Evidence |
|---|---|---|
| Ramble saved a spoken day as the deadline (`due`) in Todoist style (Todoist #148, minor) | Fixed. "Call the plumber on Friday" now gets planned 2026-11-20 and no deadline | Y7148d |
| Upcoming board needs horizontal scrolling before you can drop on later days | Unchanged (normal for a board) | — |
| Workspace credential leak (fixed in round 5) | Still fixed | X-ws |

**New findings this round**

1. **Security: webhook, Slack and push target URLs are not DNS-checked (SSRF).** The requested check confirms the builder's note. `server/src/w10-int.js checkTarget()` refuses only `localhost`, `*.localhost` and literal private IPs. It does refuse every literal form I tried: localhost, 10.0.0.5, 169.254.169.254, [::1], 0x0a000005, 167772165, [::ffff:10.0.0.5], [fd00::1] (W8-ssrf-literal). But a public-looking host name is never resolved. On the real server, with a DNS preload that points `rebind.attacker.example` at 127.0.0.1 and `intranet.attacker.example` at 10.1.2.3, both were accepted as outgoing webhooks (200). The next task event was POSTed, with the task JSON, to my internal-only endpoint on 127.0.0.1. A Slack URL and a push endpoint on that name were accepted too (200 / 201) (W8-ssrf-dns). For comparison, `server/src/fetch-ics.js` resolves every address, refuses the request if any of them is private, and pins the connection to the checked address. On the same server and the same name, `/v1/fetch-ics` answered 403 "that address is on a private network". Webhook and push deliveries use plain `fetch` (with `redirect: "manual"`, so redirects are not followed). Fix: send deliveries through the fetch-ics resolver (resolve, check, pin). Size S.
2. **Web Push can't be turned on in the installed web app (Todoist #35).** Only the PWA build registers `sw.js` with the push handler, and the PWA sets `window.TRELLIS_PLATFORM = "pwa"`. `pushBlocker()` treats any TRELLIS_PLATFORM as "the Trellis apps", so Settings → Reminders shows "The Trellis apps schedule reminders on this device… Nothing to set up here." and no button. But the PWA only notifies while it is open (Y835-pwa). The builders' smoke test (W10I-S01) runs on the plain page with a faked environment, so it misses this. Size S.
3. **Data loss on the device: sync in the PWA served by the sync server (pre-existing, same on 54a489e).** The generated service worker answers every same-origin GET cache-first, with `ignoreSearch`, and stores the first response. It assumes the sync server is on another origin ("Anything else (sync servers…) goes straight to the network"). When the server also serves the web app at "/" (webapp.js, the documented one-address setup), `GET /v1/data` returns the first snapshot forever. Device B never receives A's later tasks or REST changes. A task created on A after its first sync disappears from A after the next sync and after a reload, although the server keeps it (Y8-113same). The same app served from its own origin syncs correctly (Y8-113cross). `GET /v1/push` and `GET /v1/hooks` are cached the same way, so device and webhook lists go stale. Fix: in `sw.js`, never cache `/v1/`, `/push/`, `/hooks/` or `/healthz`. Size S. This is why #113 (Todoist) and #59 (To Do) drop to Partial.
4. No regressions in the round 1–7 checks. All 331 re-ran on f8b0fa1 (`run8-a/b/c.log`; results-round7.json compared with results-r8-rerun.json). Every check that passed in round 7 still passes. One round-7 INFO check now passes (Y7148d).
5. No page errors in any round-8 test. At 400 px in dark mode, the 45-template gallery, its dialog and preview, Settings → Reminders (push section) and Settings → Integrations (Automation) fit the screen, with dark cards (Y8L400). The 20 MB attachment still survives a reload (ZM30).
6. Test notes: I audited a frozen `git archive f8b0fa1` copy in `todoist-todo/trellis-r8`. The PWA was rebuilt from it into `todoist-todo/pwa` (round 7's build is in `pwa-54a489e`). Service-worker notifications need Chromium's new headless mode (`channel: "chromium"`), because the headless shell denies notification permission to workers. Push delivery to the real `sw.js` used CDP `ServiceWorker.deliverPushMessage`, with the plaintext my fake push service had decrypted. Headless Chromium can't reach a real push service, so `PushManager.subscribe` was stubbed to return my own subscription keys.


## Prioritised remaining gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap (rows) | Effort | Why it matters |
|---|---|---|---|
| 1 | Fix the PWA service worker so same-origin /v1/ requests bypass the cache (59) | S | Today the PWA served by the sync server never sees remote changes and drops its own new tasks after a sync (Y8-113same). |
| 2 | Live check of the Graph and AI integrations against a real Microsoft 365 tenant / AI account (12, 47, 48, 62) | S | All evidence comes from fakes. |
| 3 | Voice capture through assistants (Siri / Cortana / Google), beyond dictation, Ramble and the Shortcuts URL (50) | M | Only in-app dictation and recording exist. |
| 4 | Assignment inside shared lists (11) | L | Needs a multi-user model. "Assigned to me" covers Planner and your own name only. |
| 5 | Share a list with other people (21) | L | Needs a multi-user model. |
| 6 | Drag tasks into Outlook itself (49) | L | Needs an Outlook add-in. Trellis calendar → Outlook event already works. |
| 7 | Widgets / live tiles (58) | L | Native work. |
| 8 | Apple Watch app (61) | L | Native work. |
| 9 | Native apps verified on real devices (57) | L | Desktop and mobile builds can't run in this container. |

## Auditor notes

- Collaboration rows (sharing, assignment) are scored Missing, not N/A: they are out of scope for a single-user app but possible on the web.
- Row 49 refers to the Todoist report's S97/V97 (Outlook calendar sync).
- Checklist: I added #79 (pasting a multi-line list adds one task per line; marked uncertain). I found no other missing personal-use features.
- Planner fidelity: my faithful fake (t-round6.js plannerFake6) is unchanged from round 7.
- AI (#62) needs the user's own API key on the web, while Copilot comes with a Microsoft 365 licence. I count this as the same user goal reached through a different mechanism.
