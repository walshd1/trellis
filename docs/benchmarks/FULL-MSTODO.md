Microsoft To Do: Coverage 97.4% (incl. partial 98.7%), rows 80, Present 75, Partial 2, Missing 0, Different 0, N/A 2, Native 1; bugs 3

# Trellis vs Microsoft To Do: full benchmark, round 10

- **Tool:** Microsoft To Do
- **Source basis:** knowledge-based (closed-source product; public documentation and product knowledge as of 2025–2026; outside fetches are blocked in this container, so no live docs were read). Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-12-01
- **Trellis commit:** `19884b22` (frozen copy at `fullbench/r10/omnifocus-things-mstodo/trellis`, no .git; PWA built from it with `node scripts/build-web.js pwa`)
- **Auditor:** independent, round 10. Starting checklist: `docs/benchmarks/FULL-MSTODO.md` (round 9, b99e899) and its builder notes, treated as unverified claims.
- **Tests:** `fullbench/r10/omnifocus-things-mstodo/` — single runner `run.js` over `tests/*.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00 unless the test needs the real clock; 400×860 dark for layout), results in `results-all.json` and `results-mstodo.json`. Server rows ran the frozen copy's real `server/src/server.js` (temp data dir); Microsoft Graph, AI, Web Push, speech recognition and inbound mail were local fakes. Any page error fails a check. All tests were written fresh this round (the round-9 scripts were not available).
- **Full run:** 231 of 241 result rows pass across the three reports.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 9 (b99e899), as reported | 80 | 73 | 3 | 3 | 0 | 0 | 1 | 79 | 92.4% | 94.3% |
| **Round 10 (19884b22)** | 80 | 75 | 2 | 0 | 0 | 2 | 1 | 77 | **97.4%** | **98.7%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| My Day | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Smart lists | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Lists | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 30 | 30 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 4 | 2 | 2 | 0 | 0 | 0 | 0 | 50.0% | 75.0% |
| Settings | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Keyboard | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 6 | 3 | 0 | 0 | 0 | 2 | 1 | 100.0% | 100.0% |
| Customisation | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

- Re-checked against Microsoft To Do personal-use features. No rows added or removed (80 rows, same numbering as round 9).
- Reclassified: #58 Widgets / live tiles and #61 Apple Watch app moved from Missing to N/A (web): neither is possible in a web page and no native code exists, which is how the OmniFocus and Things reports score the same features.

## Full table

For a Partial row, a FAIL in the evidence is the probe that shows the missing part. Every Present row cites only passing tests.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id → result, file:group) | Gap note (PWA column for N/A and Native rows) |
|---|---|---|---|---|---|---|
| 1 | My Day | My Day: a daily list you add tasks to | knowledge-based | Present | X-myday pass (10-lists.js:A-lists) |  |
| 2 | My Day | Add any task to My Day (sun button / menu) | knowledge-based | Present | X-myday pass (10-lists.js:A-lists) |  |
| 3 | My Day | My Day starts empty each morning | knowledge-based | Present | MS-3 pass (50-mstodo.js:M-myday) | Yesterday's items move to a "From previous days" group. |
| 4 | My Day | Suggestions pane (leftovers, due, starred) | knowledge-based | Present | MS-4 pass (50-mstodo.js:M-myday) | Heuristic differs (starred, priority ≥ 4, due by tomorrow). |
| 5 | My Day | Setting to auto-add tasks due today to My Day | knowledge-based | Present | MS-5 pass (50-mstodo.js:M-myday) | Overdue tasks too; a task taken out stays out that day. |
| 6 | My Day | Daily background image for My Day | knowledge-based | Present | MS-6 pass (50-mstodo.js:M-myday) |  |
| 7 | Smart lists | Important: starred tasks from all lists | knowledge-based | Present | X-star pass (10-lists.js:A-lists) |  |
| 8 | Smart lists | Planned: dated tasks grouped Earlier / Today / Tomorrow / This week / Later | knowledge-based | Present | MS-8 pass (50-mstodo.js:M-smart) | Planned-only tasks are bucketed too. |
| 9 | Smart lists | All: every open task in one list | knowledge-based | Present | MS-9 pass (50-mstodo.js:M-smart) |  |
| 10 | Smart lists | Completed smart list | knowledge-based | Present | X-logbook pass (10-lists.js:A-lists) |  |
| 11 | Smart lists | Assigned to me | knowledge-based | Present | MS-11 pass (55-collab.js:S-collab); MS-11-planner pass (53-graph.js:P-graph-planner) | Builder claim (COLL-02) confirmed: tasks in a shared list assigned to a real member appear in that member's Assigned to me; Planner tasks assigned to you too. |
| 12 | Smart lists | Flagged email from Outlook appears as tasks | knowledge-based | Present | MS-12 pass (53-graph.js:P-graph-mail) | Microsoft Graph against a local fake; a pasted token (or PKCE sign-in) in Settings → Integrations. |
| 13 | Smart lists | Tasks: default list for tasks added without a list | knowledge-based | Present | X-inbox pass (10-lists.js:A-lists) | Called Inbox. |
| 14 | Smart lists | Turn smart lists on or off | knowledge-based | Present | MS-14 pass (50-mstodo.js:M-smart) |  |
| 15 | Lists | Create custom lists | knowledge-based | Present | MS-15 pass (51-mstodo2.js:N-lists) |  |
| 16 | Lists | Group lists into folders | knowledge-based | Present | MS-16 pass (51-mstodo2.js:N-lists) | Areas. |
| 17 | Lists | Emoji icon for a list | knowledge-based | Present | MS-17 pass (51-mstodo2.js:N-lists) |  |
| 18 | Lists | Colour or photo theme per list | knowledge-based | Present | MS-18 pass (51-mstodo2.js:N-lists) |  |
| 19 | Lists | Rename, duplicate and delete a list | knowledge-based | Present | MS-19 pass (51-mstodo2.js:N-lists) |  |
| 20 | Lists | Reorder lists by dragging in the sidebar | knowledge-based | Present | X-side-reorder-projects pass (42-things3.js:L-th-side-look) | Projects reorder by drag (areas do not; see Things #66). |
| 21 | Lists | Share a list with other people | knowledge-based | Present | MS-21 pass (55-collab.js:S-collab) | Builder claim (COLL-01) confirmed with a real server and two members: "Share this project…" moves the list into a shared space; the other member gets it and edits sync both ways. Needs the self-hosted server with spaces on. |
| 22 | Lists | Print a list | knowledge-based | Present | MS-22 pass (51-mstodo2.js:N-lists) |  |
| 23 | Lists | Send a list by email | knowledge-based | Present | MS-23 pass (51-mstodo2.js:N-lists) | Bug: the e-mail body contains UI glyphs (⋮⋮ and ↑↓) around headings. |
| 24 | Tasks | Add a task in a list with Enter | knowledge-based | Present | MS-24 pass (51-mstodo2.js:N-tasks) |  |
| 25 | Tasks | Setting: add new tasks on top | knowledge-based | Present | MS-25 pass (51-mstodo2.js:N-tasks) |  |
| 26 | Tasks | Complete with the circle and a completion sound | knowledge-based | Present | X-logbook pass (10-lists.js:A-lists); MS-26 pass (51-mstodo2.js:N-tasks) | Sound is opt-in (To Do has it on by default). |
| 27 | Tasks | Steps inside a task | knowledge-based | Present | TH-23 pass (41-things2.js:K-th-todos); MS-65 pass (41-things2.js:K-th-todos) |  |
| 28 | Tasks | Promote a step to a task | knowledge-based | Present | MS-28 pass (51-mstodo2.js:N-tasks) |  |
| 29 | Tasks | Note per task | knowledge-based | Present | MS-29 pass (51-mstodo2.js:N-tasks) |  |
| 30 | Tasks | Attach files to a task | knowledge-based | Present | OF-36 pass (22-of-actions.js:D-of-actions) |  |
| 31 | Tasks | Due date: Today / Tomorrow / Next week / pick a date | knowledge-based | Present | OF-30 pass (22-of-actions.js:D-of-actions); MS-75 pass (52-mstodo3.js:O-views) |  |
| 32 | Tasks | Remind me: later today / tomorrow / next week / pick | knowledge-based | Present | MS-32 pass (51-mstodo2.js:N-tasks) | "In 1 hour" instead of "Later today". |
| 33 | Tasks | Repeat: daily, weekdays, weekly, monthly, yearly | knowledge-based | Present | MS-33 pass (51-mstodo2.js:N-tasks) |  |
| 34 | Tasks | Coloured categories | knowledge-based | Present | MS-34 pass (51-mstodo2.js:N-tasks) | Tags with colours; not shared with Outlook. |
| 35 | Tasks | Star to mark important | knowledge-based | Present | X-star pass (10-lists.js:A-lists) |  |
| 36 | Tasks | Move a task to another list | knowledge-based | Present | X-move pass (41-things2.js:K-th-todos) |  |
| 37 | Tasks | Drag a task onto a list or My Day in the sidebar | knowledge-based | Present | MS-37 pass (52-mstodo3.js:O-views); TH-51 pass (41-things2.js:K-th-nav) |  |
| 38 | Tasks | Duplicate a task | knowledge-based | Present | X-duplicate pass (41-things2.js:K-th-todos) |  |
| 39 | Tasks | Confirm before deleting | knowledge-based | Present | MS-39 pass (52-mstodo3.js:O-settings) | Off by default (To Do asks by default); the setting turns it on. |
| 40 | Tasks | Created and completed dates shown | knowledge-based | Present | MS-40 pass (51-mstodo2.js:N-tasks) |  |
| 41 | Tasks | Dates typed in the title are recognised (uncertain) | knowledge-based | Present | MS-41 pass (52-mstodo3.js:O-views) |  |
| 42 | Tasks | #tags typed in the title (uncertain) | knowledge-based | Present | MS-42 pass (52-mstodo3.js:O-views) |  |
| 43 | Views | Sort a list (importance, due, alphabetical, created) | knowledge-based | Present | MS-43 pass (52-mstodo3.js:O-views) | Sorting works inside groups; Next is grouped by context by default. |
| 44 | Views | Group tasks (by category) (uncertain) | knowledge-based | Present | MS-44 pass (52-mstodo3.js:O-views) |  |
| 45 | Views | Show / hide completed tasks | knowledge-based | Present | MS-45 pass (52-mstodo3.js:O-views) |  |
| 46 | Views | Search tasks and notes | knowledge-based | Present | X-search pass (25-of-ui.js:H-ui); X-search-notes pass (25-of-ui.js:H-ui) |  |
| 47 | Integrations | Same tasks in Outlook (To Do / Outlook Tasks sync) | knowledge-based | Present | MS-47 pass (53-graph.js:P-graph-todo) | Graph against a local fake: import, rename and new tasks written back. All To Do lists land in one Trellis project. |
| 48 | Integrations | Planner / Teams tasks | knowledge-based | Present | MS-48 pass (53-graph.js:P-graph-planner) | Graph against a local fake. |
| 49 | Integrations | Drag tasks into the Outlook calendar (uncertain) | knowledge-based | Partial | – | Not re-tested this round (code reading): scheduling a task on Trellis's own calendar creates / moves its Outlook event when Outlook calendar sync is on; no drag into Outlook itself (needs an Outlook add-in). |
| 50 | Integrations | Voice capture (Siri / Cortana) | knowledge-based | Partial | MS-50-dictation pass (54-ms-extra.js:Q-voice) | In-app dictation (Web Speech API) fills quick add (fake recogniser); Siri App Intents exist in native iOS code (not testable); no Cortana / Google Assistant. |
| 51 | Settings | Light / dark theme | knowledge-based | Present | MS-51 pass (57-misc.js:U-misc); X-dark pass (25-of-ui.js:H-layout) |  |
| 52 | Settings | Notification / reminder settings | knowledge-based | Present | MS-52 pass (57-misc.js:U-misc); OF-67 pass (25-of-ui.js:H-notify) |  |
| 53 | Settings | First day of the week | knowledge-based | Present | MS-53 pass (52-mstodo3.js:O-settings) |  |
| 54 | Settings | Toggles: confirm before deleting, completion sound | knowledge-based | Present | MS-39 pass (52-mstodo3.js:O-settings); MS-26 pass (51-mstodo2.js:N-tasks) |  |
| 55 | Settings | Interface language | knowledge-based | Present | MS-55 pass (52-mstodo3.js:O-settings) |  |
| 56 | Keyboard | Shortcuts (Ctrl+N new, Ctrl+T My Day, Ctrl+D complete…) | knowledge-based | Present | MS-56 pass (52-mstodo3.js:O-keys-import) | Microsoft To Do key preset; Alt+T / Alt+N in a browser where Ctrl keys are taken. |
| 57 | Platform | Apps on Windows, macOS, iOS, Android and web | knowledge-based | Native — not testable here | X-phone pass (25-of-ui.js:H-layout); X-offline pass (57-misc.js:U-offline-pwa) | Web and installed web app tested; Tauri desktop and Capacitor mobile shells not runnable here. PWA: yes (installable on Windows, macOS, Android, ChromeOS; iOS via Add to Home Screen). |
| 58 | Platform | Widgets / live tiles | knowledge-based | N/A (web) | – | Reclassified from Missing: impossible in a web page and no native widget code. PWA: partial (Edge on Windows 11 PWA widgets via the manifest "widgets" member, experimental). |
| 59 | Platform | Works offline and syncs | knowledge-based | Present | X-offline pass (57-misc.js:U-offline-pwa); X-sync pass (30-server.js:F-sync) |  |
| 60 | Platform | Import from other apps (Wunderlist / Todoist) | knowledge-based | Present | MS-60 pass (52-mstodo3.js:O-keys-import) | No Wunderlist (retired). |
| 61 | Platform | Apple Watch app | knowledge-based | N/A (web) | – | Reclassified from Missing: impossible for a web page and no native watch code. PWA: no. |
| 62 | Platform | AI suggestions (Copilot) (uncertain) | knowledge-based | Present | MS-62 pass (54-ms-extra.js:Q-ai) | Own API key (OpenAI-compatible, Anthropic, Gemini); tested against a local fake endpoint. |
| 63 | Smart lists | Auto-hide empty smart lists | knowledge-based | Present | MS-63 pass (50-mstodo.js:M-smart) |  |
| 64 | Views | Reverse sort order | knowledge-based | Present | MS-64 pass (52-mstodo3.js:O-views) |  |
| 65 | Tasks | Step count on the task row ("1 of 2") | knowledge-based | Present | MS-65 pass (41-things2.js:K-th-todos) |  |
| 66 | Tasks | Overdue due dates shown in red | knowledge-based | Present | MS-66 pass (51-mstodo2.js:N-tasks) |  |
| 67 | Tasks | Reminder notification with snooze | knowledge-based | Present | X-alert-snooze pass (25-of-ui.js:H-notify); OF-67 pass (25-of-ui.js:H-notify); OF-81 pass (56-push.js:T-push) |  |
| 68 | Tasks | Custom repeat: every N weeks on chosen days | knowledge-based | Present | MS-68 pass (51-mstodo2.js:N-tasks) |  |
| 69 | Tasks | Basic formatting in notes (uncertain) | knowledge-based | Present | OF-35 pass (22-of-actions.js:D-of-actions) | Markdown rather than a toolbar. |
| 70 | Lists | Task counts next to lists | knowledge-based | Present | MS-70 pass (51-mstodo2.js:N-lists) |  |
| 71 | My Day | Remove a task from My Day | knowledge-based | Present | X-myday-remove pass (10-lists.js:A-lists) |  |
| 72 | Tasks | Drag to reorder tasks in a list | knowledge-based | Present | X-drag-order-project pass (42-things3.js:L-th-drag) |  |
| 73 | Tasks | Select several tasks (Ctrl-click) and act on them | knowledge-based | Present | OF-38 pass (23-of-more.js:E-of-tags-batch); TH-49 pass (41-things2.js:K-th-nav) |  |
| 74 | Smart lists | Mark a completed task as not completed | knowledge-based | Present | X-uncomplete pass (10-lists.js:A-lists) |  |
| 75 | Tasks | Add-task bar buttons for due date, reminder and repeat | knowledge-based | Present | MS-75 pass (52-mstodo3.js:O-views) |  |
| 76 | Tasks | Reorder steps inside a task by dragging | knowledge-based | Present | TH-67 pass (41-things2.js:K-th-todos) |  |
| 77 | Settings | Setting: move starred tasks to the top | knowledge-based | Present | MS-77 pass (52-mstodo3.js:O-views) |  |
| 78 | Tasks | Undo a delete (toast Undo / Ctrl+Z) | knowledge-based | Present | MS-78 pass (52-mstodo3.js:O-views); X-undo pass (25-of-ui.js:H-ui) |  |
| 79 | Tasks | Pasting several lines offers one task per line (uncertain) | knowledge-based | Present | MS-79 pass (42-things3.js:L-th-drag) |  |
| 80 | Customisation | To Do look: smart lists on top, tasks as cards, details beside the list | knowledge-based | Present | MS-80 pass (54-ms-extra.js:Q-ms-look) |  |

### Test observations (cited tests)

| Test | Result | Observed |
|---|---|---|
| X-myday | pass | sun button → myDay=2026-11-16; My Day rows=["Book a dentist check-up","Pick a newsletter tool","Planned today X","Pay the rent","Draft the first issue","Water the plants"] |
| MS-3 | pass | Nov 16 My Day has it=true; next morning groups ["From previous days:Book a dentist check-up\|Water the plants\|Yesterday pick","Suggestions:Pay the rent"] main list [] |
| MS-4 | pass | groups ["From previous days:Book a dentist check-up\|Water the plants\|Yesterday pick","Suggestions:Pay the rent\|Draft the first issue"]; + My Day on a suggestion → myDay 2026-11-17 |
| MS-5 | pass | Settings switch=true; task due today → myDay 2026-11-17 / 2026-11-17 My Day lists it=true; removed by hand → after the next hourly sweep myDay=null |
| MS-6 | pass | My Day background on by default {"cls":true,"bg":"linear-gradient(165deg,#1b4332 0%,#40916c 52%,#b7e4c7 100%)","kind":"daily"}; next day --ux-bg "url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww" (changed=true) |
| X-star | pass | drawer star → Important rows=["Draft the first issue"] |
| MS-8 | pass | Planned groups ["Earlier:Book a dentist check-up","Today:Water the plants","Tomorrow:P tomorrow","This week:P planned only\|Draft the first issue\|P thisweek","Later:Pay the rent\|P later"] |
| MS-9 | pass | All: rows 22 of 22 open; groups ["No project","Launch the club newsletter","Refresh the kitchen"] |
| X-logbook | pass | clicked circle → done; history lists it=true head=You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your accoun |
| MS-11 | pass | drawer member picker ["No assignee","Alice Archer (You)","Bob Baker"] → {"a":"Bob Baker","id":"m3ab8fbb82e36b071"}; Bob's Assigned to me lists it=true |
| MS-11-planner | pass | Planner task (assigned to me) in Assigned to me=true |
| MS-12 | pass | token field=true; Sync now "Flagged email (Outlook): 1 new, 0 updated, 0 completed, 0 closed there" → {"id":"ohzenuy3ylqghpzv","title":"Contract to sign","notes":"Please sign by Friday","links":[{"title":"Open in Outlook","url":"https://outlook.office.com/mail/M1","id":"ee5vji3t64xko664"}],"project":"Flagged email (Outlook)"}; unflagged mail imported=false; completing it → Graph flag complete; calls ["GET /me/messages","GET /me/messages","PATCH /me/messages/M1 {\"flag\":{\"flagStatus\":\"complete\"}}"] |
| X-inbox | pass | typed in #qa on Inbox → status=inbox, listed=true |
| MS-14 | pass | Settings sidebar switch for Planned: "clicked" → shown in sidebar=false |
| MS-15 | pass | New project dialog → list "Groceries" created=true in sidebar=true |
| MS-16 | pass | New area dialog (pj-area) → folder; list placed in it shows under it=true |
| MS-17 | pass | icon dialog → {"icon":"🛒","side":true}; icon button on the list page=true |
| MS-18 | pass | theme presets ["none","daily","preset:sunrise","preset:ocean","preset:meadow","preset:aurora","preset:forest","preset:waves"] → {"theme":{"bg":"preset:sunrise"},"themed":true}; photo upload input=true |
| MS-19 | pass | rename → Groceries weekly; duplicate → ["Groceries weekly:1","Groceries weekly (Copy):1"]; delete dialog ["Keep the tasks, without a project","Move the tasks to Trash too","Cancel"] → deleted=true |
| X-side-reorder-projects | pass | projects ["Alpha side","Omega side","Zeta side"] → drag (ok) Zeta onto Alpha top → ["Zeta side","Alpha side","Omega side"] |
| MS-21 | pass | invite link → Bob joined; "Share this project…" dialog "Share “Weekend shopping” 1 project and 2 tasks move into a shared space. Its members see them with their roles there. Th" → Bob has the list=true with 2 tasks; Bob completes one → Alice sees done |
| MS-22 | pass | list Print button=true window.print ×1 |
| MS-23 | pass | Email button=true → mailto:?subject=Refresh the kitchen&body=⋮⋮Plan↑↓ [ ] Measure the cabinet doors [ ] Choose a paint colour  ⋮⋮Buy↑↓ [ ] Order paint, primer a |
| MS-24 | pass | typed in the list's box + Enter → in this list=true |
| MS-25 | pass | add-on-top=true → list ["Goes on top","Pick a newsletter tool","Draft the first issue"] |
| MS-26 | pass | completeSound on → sound calls 2 (setting control in Settings=true); off by default |
| TH-23 | pass | typed steps ["Passport","Charger"]; ticked=1 |
| MS-65 | pass | row meta "1/5" |
| MS-28 | pass | promote buttons ["sA","sB"] → {"steps":["Rent car"],"task":true} |
| MS-29 | pass | drawer notes → "Hotel near the station" |
| OF-36 | pass | file input=true stored=[{"id":"y9yk6odhmsa8s3l4","name":"attach.txt","size":16,"type":"text/plain","data":"data:text/plain;base64,aGVsbG8gYXR0YWNobWVudA==","addedAt":1794823214821}] listed in drawer=true |
| OF-30 | pass | drawer date buttons ["d-qdate=today:Today","d-qdate=tomorrow:Tomorrow","d-qdate=d2:+2 days","d-qdate=d3:+3 days","d-qdate=week:Next week","d-qdate=month:Next month","d-qdate=today:Today","d-qdate=tomorrow:Tomorrow","d-qd → due=2026-11-16 in Today=true |
| MS-75 | pass | add bar buttons ["due","rem","rep"]; due choices ["2026-11-16:Today\n16 Mon","2026-11-17:Tomorrow\n17 Tue","2026-11-23:Next week\n23 Mon"]; repeat choices ["day","wd","week","month","year"] → {"due":"2026-11-16","rec":"week"} |
| MS-32 | pass | reminder presets ["In 1 hour","Tomorrow 9:00","Next week"] + custom picker; click → 1 reminder |
| MS-33 | pass | repeat presets ["","day","weekday","week","month","year","custom"] |
| MS-34 | pass | tag chip {"text":"#finance","color":"rgb(44, 106, 85)"} |
| X-move | pass | drawer Project select → projectId ok=true (area options in that select: 0) |
| MS-37 | pass | My Day nav in sidebar=true (inside a collapsed group=false); drag onto My Day (ok) → myDay 2026-11-16; onto Important (ok) → starred true |
| TH-51 | pass | drag onto Today → planned 2026-11-16; drag onto a project → moved=true |
| X-duplicate | pass | drawer Duplicate → ["Pack for trip:5","Pack for trip:5"] |
| MS-39 | pass | MS To Do preset → confirmDelete=false; first click deletedAt=null ask "Confirm delete"; confirm → true |
| MS-40 | pass | drawer footer "Created 11/16/2026"; after completing ["Done Nov 16, 2026, 10:00 AM"] |
| MS-41 | pass |  quick add "Renew insurance #finance next friday" → {"title":"Renew insurance","due":"2026-11-20","tags":["finance"]} |
| MS-42 | pass | #tag recognised (default Mindwtr syntax) → {"title":"Renew insurance","due":"2026-11-20","tags":["finance"]} |
| MS-43 | pass | sorts ["default","due","start","review","priority","estimate","title","created","completed","urgency"]; title sort → ["Book a dentist check-up","Measure the cabinet doors","Order paint, primer and brushes","Pick a newsletter tool"] |
| MS-44 | pass | group by tag → heads ["#example"] |
| MS-45 | pass | rows 3 → show completed → 4 |
| X-search | pass | search "cabinet" → ["Measure the cabinet doors","Pick up new cabinet handles","Paint the cabinet doors"] |
| X-search-notes | pass | search a word only in notes → ["Plain title"] |
| MS-47 | pass | Sync now "Microsoft To Do: 2 new, 0 updated, 0 completed, 0 closed the" → imported [{"id":"juzthuv2o4uy24vf","title":"File expenses","due":"2026-11-20","prio":3,"steps":1,"project":"Microsoft To Do"},{"id":"ofs8z4wxw03q4c9p","title":"Milk","due":null,"prio":0,"steps":0,"project":"Microsoft To Do"}]; rename + new task, 2nd sync "Microsoft To Do: 0 new, 0 updated, 0 completed, 0 closed the" → To Do titles ["File expenses (Nov)","New from Trellis","Milk"]; calls ["PATCH /me/todo/lists/L1/tasks/T1 {\"title\":\"File expenses (Nov)\"}","POST /me/todo/lists/L1/tasks {\"title\":\"New from Trellis\",\" |
| MS-48 | pass | Planner source Sync now "Microsoft Planner: 1 new, 0 updated, 0 completed, 0 closed t" → {"title":"Prepare slides","due":"2026-11-21","project":"Microsoft Planner","meta":""}; in Assigned to me=true; calls ["GET /me/planner/tasks","GET /me","GET /me/planner/plans","GET /planner/plans/PL1/buckets"] |
| MS-50-dictation | pass | in-app dictation (Web Speech, fake recogniser): mic button=true starts=1 → quick add box "buy batteries tomorrow"; no Siri / Cortana / Google Assistant voice capture (native App Intents exist for Siri: mobile/native/ios/Intents, not testable) |
| MS-51 | pass | theme choices ["system","light","dark"] → Dark → body rgb(17, 22, 19) (OS scheme light) |
| X-dark | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| MS-52 | pass | Settings → Reminders "Remind at a timed due date" switched off=true → notifications for a task due 10:30 at 10:31: 0 (with it on they fire: OF-67) |
| OF-67 | pass | system notifications fired: Due now: Due at 10:30 \| Starts now: Starts 10:40 \| Reminder: Custom reminder task \| 1 hour before due: Custom reminder task |
| MS-53 | pass | calendar first weekday with Sunday ["SUN\nMON\nTUE\nWED\nTHU\nFRI\nSAT"] / Monday ["MON\nTUE\nWED\nTHU\nFRI\nSAT\nSUN"] |
| MS-55 | pass | languages 31 ["auto","en","es","de","fr","pt-BR"]; German sidebar: Trellis\|Aufgabe hinzufügen\|Eingang\|3\|Fokus\|1\|LISTEN\|Nächste Schritte |
| MS-56 | pass | MS To Do preset keys ["Ctrl+n","Alt+n","Ctrl+t","Alt+t","Ctrl+d","Ctrl+r","F5","Ctrl+f","Ctrl+l","Alt+l","Ctrl+i","Delete","ArrowDown","ArrowUp","Ctrl+1","Ctrl+2","Ctrl+3","Ctrl+4","Ctrl+5","Alt+1","Alt+2","Alt+3","Alt+4","Alt+5","Ctrl+/","Ctrl+Shift+?","Ctrl+Shift+/"] → {"ctrlI":true,"altT":"2026-11-16","ctrlD":"done","altN":"qa"} |
| X-phone | pass | 400px dark horizontal overflow {"inbox":0,"next":0,"today":0,"upcoming":0,"calendar":0,"forecast":0,"outline":0,"myday":0,"planned":0,"projects":0,"drawer":0} bottom tab bar=true |
| X-offline | pass | PWA build served over http: service worker controls the page; offline reload → app loaded=true keeps data=true new task offline shown=true |
| X-sync | pass | Settings → Sync UI configure A=ok B=ok; Sync now A: "Synced: 0 added, 0 updated, 0 removed. [ok]"; B got A's task=true; B completes → A sees status=done; live upload without Sync now=true after 1531 ms |
| MS-60 | pass | Todoist CSV file input=true → [{"t":"Buy stamps","pr":4,"p":"Errands"},{"t":"Write thank-you notes","pr":0,"p":"Errands"}] |
| MS-62 | pass | Settings → AI key field=true; drawer Suggest steps=true → modal "Suggested steps  Pick the steps to add to “Renew passport”.  Find the passport Check the expiry date Book an appointment Cancel Add selected" → steps ["Find the passport","Check the expiry date","Book an appointment"]; fake endpoint calls ["POST /v1/chat/completions"] |
| MS-63 | pass | {"ui":false,"hiddenWhenEmpty":true,"shownWhenNot":true} |
| MS-64 | pass | reverse button=true → ["Water the plants","Pick a newsletter tool","Order paint, primer and brushes","Measure the cabinet doors"] |
| MS-66 | pass | overdue chip colour rgb(207, 62, 51) |
| X-alert-snooze | pass | in-app alert Snooze button → task tccgseqru4ogtbg0 reminders [{"id":"ljso3nz8gw2chlu8","type":"abs","at":"2026-11-16T11:12","snooze":true}] |
| OF-81 | pass | subscribe → 201; fake push service got 1 POST (Content-Encoding aes128gcm, vapid=true); decrypted {"title":"Take medicine","body":"Due 22:45","tag":"trellis-mx5adyo40b9efd57","taskId":"mx5adyo40b9efd57","at":"2026-12-01T22:45","actionUrl":"http://127.0.0.1:3; SW notification "Take medicine" actions [{"action":"complete","title":"Complete"},{"action":"snooze","title":"Snooze 10 min"}]; Complete → POST http://127.0.0.1:36567/push/action/<token>?a=complete → task status "done" |
| MS-68 | pass | Custom… every 2 weeks on Tue+Thu → {"freq":"week","interval":2,"strategy":"strict","ends":{"type":"never"},"resetChecklist":true,"occurrence":1,"byDay":[2,4]} |
| OF-35 | pass | rendered notes {"strong":true,"a":true,"h":true,"cb":true} |
| MS-70 | pass | sidebar count for Refresh the kitchen "5" (open tasks 5) |
| X-myday-remove | pass | second click removes: rows=["Book a dentist check-up","Planned today X","Pay the rent","Draft the first issue","Water the plants"] |
| X-drag-order-project | pass | project list before ["Pick a newsletter tool","Draft the first issue","Logo files for the masthead","Outline the newsletter","Write intro","Pick a font"] → drag last onto first → ["Pick a font","Pick a newsletter tool","Draft the first issue","Logo files for the masthead","Outline the newsletter","Write intro"]; after reload ["Pick a font","Pick a newsletter tool","Draft the first issue","Logo files for the masthead","Outline the newsletter","Write intro"] |
| OF-38 | pass | Ctrl-click 2 rows → selected=2; bulk tag select → tags [["example","finance"],["example","finance"]] |
| TH-49 | pass | Ctrl-click 2 → selected 2; drag (ok) onto Someday → ["someday","someday"] |
| X-uncomplete | pass | circle in Completed list → status next |
| TH-67 | pass | grips=5 drag last step to the top → ["Hat","Passport","Charger","Socks","Shoes"] |
| MS-77 | pass | Settings switch=true; list starts with the starred task ["Outline the newsletter","Draft the first issue","Logo files for the masthead"] (starred: Outline the newsletter) |
| MS-78 | pass | trash from details → toast Undo=Moved to TrashUndo → deletedAt=null |
| X-undo | pass | complete → done; Ctrl+Z → next/open=1; trash then Ctrl+Z → deletedAt=null; repeating task: complete → done, 1st Ctrl+Z → done/open=1, 2nd Ctrl+Z → next/open=1 |
| MS-79 | pass | paste dialog "Add 3 tasks?  You pasted 3 lines. Each line can become its o" → ["Buy milk","Call Ana@2026-11-17","Book dentist"]; in a project → in that project [true,true] |
| MS-80 | pass | offer ["keys","no"]; sidebar ["Trellis","Add task","My Day","Important","Planned","4","Assigned to me","All","18","Inbox","3","Focus","1","LISTS"]; {"mode":"mstodo","cardBg":"rgb(239, 246, 252)","radius":"4px","gap":2,"drawer":[920,1280],"listRight":896} |

## Changed vs previous report (round 9)

| # | Feature | Round 9 | Round 10 | Reason |
|---|---|---|---|---|
| 11 | Assigned to me | Partial | Present | Builder claim (COLL-02) confirmed: tasks in a shared list assigned to a real member appear in that member's Assigned to me; Planner tasks assigned to you too. (MS-11, MS-11-planner) |
| 21 | Share a list with other people | Missing | Present | Builder claim (COLL-01) confirmed with a real server and two members: "Share this project…" moves the list into a shared space; the other member gets it and edits sync both ways. Needs the self-hosted server with spaces on. (MS-21) |
| 58 | Widgets / live tiles | Missing | N/A (web) | Reclassified from Missing: impossible in a web page and no native widget code. PWA: partial (Edge on Windows 11 PWA widgets via the manifest "widgets" member, experimental). (no test) |
| 61 | Apple Watch app | Missing | N/A (web) | Reclassified from Missing: impossible for a web page and no native watch code. PWA: no. (no test) |

4 rows changed status.

**Builder claims since round 9 checked:** the round-9 calendar regression (subscriptions vanish after reopening) is fixed: two imported .ics calendars still show in Today, Upcoming and Forecast after a reload, and a hidden calendar stays hidden (TH-6, OF-4b, TH-68). Wave-12 lazy loading: Clarify, importers and plug-in UI load on first use without `Lazy.loadAll()` (OF-58, OF-64, TH-60). Not checked here: the wave-12 performance claim (W12U-10) and the QuotaExceeded → IndexedDB move (W12C-01/02); no row depends on them.

**Harness note:** contexts were created with `serviceWorkers: "block"` except the PWA, push and plug-in tests. Playwright then touches `navigator.serviceWorker` in every frame, which throws inside the sandboxed plug-in iframe; that page error came from the harness, so the plug-in test runs with service workers allowed (OF-60).

**Builder claims COLL-01 / COLL-02 confirmed** with my own two-member test on the real server with spaces on (S-collab): an invite link, "Share this project…", the other member receiving and editing the list, and assignment to a member showing in their Assigned to me.


## PWA column (rows scored N/A or Native)

- #57 Apps on Windows, macOS, iOS, Android and web — Native — not testable here. PWA: yes (installable on Windows, macOS, Android, ChromeOS; iOS via Add to Home Screen).
- #58 Widgets / live tiles — N/A (web). PWA: partial (Edge on Windows 11 PWA widgets via the manifest "widgets" member, experimental).
- #61 Apple Watch app — N/A (web). PWA: no.

Tested PWA build (dist/web-pwa served by the sync server over http://127.0.0.1): service worker registers and controls the page, the app reloads offline with its data and accepts new tasks offline (X-offline), the share target turns a shared title/text/link into an Inbox task (X-share), the Badging API receives the chosen count (OF-72, init-script spy), Web Push reminders with Complete / Snooze actions work end to end against a fake push service (OF-81). Manifest has share_target (GET, text only), protocol_handlers (web+trellis), shortcuts and window-controls-overlay; it has no file_handlers, launch_handler, share_target files, periodic background sync or widgets.

## Bugs

| # | Severity | Bug | Steps | Expected | Actual |
|---|---|---|---|---|---|
| 1 | Medium | Undo of completing a repeating task needs Ctrl+Z twice | Today → tick "Water the plants" (repeats weekly) → press Ctrl+Z once (focus on the page) | The completion is undone and the next copy disappears | Nothing visible changes after the first press (the original stays done, the next copy stays open); the second press restores it. Non-repeating tasks undo with one press (X-undo). |
| 2 | Low | E-mailing a list puts UI glyphs into the message | Open "Refresh the kitchen" → Email list | Plain text: heading names and tasks | The body has "⋮⋮Plan↑↓" (drag grip and move arrows) around each heading (MS-23) |
| 3 | Low | A saved filter with a duration rule matches tasks without an estimate although "Include tasks that don't have a value set" is off | New saved filter, query "@phone & time<=15", leave the include-empty box unchecked | Only @phone tasks with an estimate of 15 min or less | Also lists "Book a dentist check-up" (@phone, no estimate) (OF-10) |

## Prioritised gap list

Most user-visible first. S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Row status | Effort | Build hint |
|---|---|---|---|---|
| 1 | Voice capture through assistants (#50) | Partial | M | Ship the iOS App Intents (Siri) and an Android "Add to Trellis" voice intent; Web Speech dictation already works in the page. |
| 2 | Drag into Outlook itself (#49) | Partial | L | An Outlook add-in, or an ICS drag payload (text/calendar) on task rows for desktop Outlook. |
| 3 | Undo of a repeating task completion needs two Ctrl+Z presses | Present (bug) | S | One undo step for complete + next copy. |
| 4 | E-mail list body contains UI glyphs (#23) | Present (bug) | S | Build the mail body from task data (listText) instead of the rendered DOM text. |
| 5 | Completion sound and delete confirmation are off by default (#26, #39); To Do has both on | Present (caveat) | S | Offer both in the Microsoft To Do look-and-feel offer (lf-offer) alongside keys and details. |
| 6 | All Microsoft To Do lists land in one Trellis project (#47) | Present (caveat) | S | Map each To Do list to its own Trellis project (listId on ref). |
| 7 | Widgets / live tiles (#58) | N/A (web) | L | Edge PWA widget (Adaptive Card) on Windows 11; native widgets later. |
| 8 | Apple Watch app (#61) | N/A (web) | L | watchOS companion over the App Group snapshot. |
| 9 | Sharing and assignment need the self-hosted server with spaces on (#21, #11) | Present (caveat) | M | A hosted sync option or clearer setup guidance in Settings → Spaces. |
| 10 | Native apps not verified on real devices (#57) | Native | L | Run the Tauri and Capacitor builds in CI with device farms. |

