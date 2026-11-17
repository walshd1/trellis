# Trellis vs TickTick — full benchmark, round 7

- **Tool:** TickTick
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-17
- **Trellis commit:** `54a489e` (branch feat/sync-and-native; audited as a frozen copy)
- **Auditor:** independent, round 7. Previous reports: `fullbench/round1/` … `round6/FULL-TICKTICK.md`. Builder claims new since round 6 (wave 9 "Present (fixed)" rows and "wave 9" notes on gap lines at 54a489e in `docs/benchmarks/FULL-TICKTICK.md`) treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test unless noted; later files override earlier tests of the same id: tests-ui → tests-ui2 → tests-server → tests-r2 → tests-r2b → tests-r3 → tests-r4 → tests-r5 → tests-r6 → **tests-r7**). App under test: a frozen `git archive` copy of 54a489e (`trellis-r7/`, linked as `frozen/`; PWA rebuilt from it). All 267 round-1–6 tests re-run (four chunks, `chunks.js`), plus 11 new round-7 tests (K7-, TH7-, OF7-, G7-). Results: `results-r7.json` (full run: 273 pass / 5 fail; the 5 failures are 2 behaviour changes kept from round 6 (G-export, TH5-side-reorder) and 3 round-6 tests superseded by wave-9 behaviour or test artefacts (K6-paste-lines picks the dialog's first "Add…" button, which is now "Add as one task"; OF6-plugin-model sends an unsupported field, which is now refused as intended; OF6-default-times looks for a defer-time key before one is set) — each replaced by a round-7 test). 141 tests cited here: 141 pass, 0 fail. Any page error fails a test.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 107 | 73 | 21 | 8 | 0 | 4 | 1 | 102 | 71.6% | 81.9% |
| Round 2 | 111 | 93 | 13 | 0 | 0 | 4 | 1 | 106 | 87.7% | 93.9% |
| Round 3 (d297ac0) | 114 | 100 | 7 | 2 | 0 | 4 | 1 | 109 | 91.7% | 95.0% |
| Round 4 (d4d5aea) | 116 | 106 | 4 | 1 | 0 | 4 | 1 | 111 | 95.5% | 97.3% |
| Round 5 (c5b1d82) | 118 | 108 | 4 | 1 | 0 | 4 | 1 | 113 | 95.6% | 97.3% |
| Round 6 (307fb75) | 119 | 109 | 5 | 0 | 0 | 4 | 1 | 114 | 95.6% | 97.8% |
| **Round 7 (54a489e)** | 119 | 110 | 4 | 0 | 0 | 4 | 1 | 114 | **96.5%** | **98.2%** |
| Round 7, round-6 rows only | 119 | 110 | 4 | 0 | 0 | 4 | 1 | 114 | 96.5% | 98.2% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 7)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture | 10 | 9 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Lists | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Smart lists | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tags | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 5 | 4 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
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
| Customisation | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 4 | 1 | 2 | 0 | 0 | 1 | 0 | 33.3% | 66.7% |

## Checklist completeness

Re-checked against the product's personal-use features.

- **Added in round 7 (0):** none. Wave 9 adds no TickTick features outside the checklist that a personal user would miss. TickTick's collaboration features (shared lists, assigning tasks, the "Assigned to Me" smart list) stay out of scope as before: they are team features, not personal use (Trellis now has an "Assigned to me" list for Planner imports and named assignees, untested here).
- **Added in rounds 2–6:** #108, #109, #110, #111, #112, #113, #114, #115, #116, #117, #118, #119.
- **Removed:** none.

## Changed vs round 6

| # | Feature | Round 6 | Round 7 | Reason (round-7 test) |
|---|---|---|---|---|
| 119 | Paste several lines into quick add → offered as several tasks | Partial | Present | A real Ctrl+V of 4 lines into quick add asks "Add 4 tasks?"; Add 4 tasks makes one task per line with markers dropped, "tomorrow #errands" and "!high" parsed per line, the indented line as a subtask; "Add as one task" and "Edit in the box" work; one line pastes normally; Esc creates nothing. (K7-paste-lines, G7-paste-edge) |

1 rows changed status (1 up to Present, 0 up to Partial); 0 rows added. No row went down. Status unchanged but evidence or gap changed: #15 (Round-6 bug fixed: after archiving, the list is gone from the sidebar Recent group (another visited list stays there); a list hidden from the sidebar also leaves Recent; G-project-archive passes again.); #45 (Evidence added: the new visible Select button (wave 9) puts the list in select mode; clicks select instead of opening, the bulk bar offers Select all.).

## Builder claims (new since round 6)

2 rows carry a new wave-9 status claim in docs/benchmarks/FULL-TICKTICK.md; claims on gap lines are listed under the table. Confirmed by my own tests: **2**; not confirmed: **0**.

| # | Feature | Builder claim | My status | Test |
|---|---|---|---|---|
| 15 | Archive a list | Present (fixed) — wave 9 | Present | K6-archive, K7-archive-recent, G-project-archive |
| 119 | Paste several lines into quick add → offered as several tasks | Present (fixed) — wave 9 | Present | K7-paste-lines, G7-paste-edge |

## Builder claims not confirmed

None: every new claim held up in my own tests (Partial (improved) claims stay Partial).

**Claims on gap lines (wave 9):**

- Gap 6 "Bug: archived (and other inactive) lists stay in the sidebar Recent group" — claimed Present (fixed): **confirmed** (K7-archive-recent; see #15).

## Prioritised remaining gaps

S ≤ 1 day, M ≤ 1 week, L > 1 week. Rows still Partial / Missing first, then caveats on Present rows.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | Calendar subscriptions: two-way Google Calendar outside claude.ai; verify the Outlook (Graph) flow against the real service; a no-CORS feed in the plain web build still needs a sync server | Partial | L |
| 2 | Floating sticky-note windows in the desktop shell | Partial | M |
| 3 | Siri intents / Shortcuts actions in the native apps | Partial | L |
| 4 | Watch app (and widgets, N/A on the web) | Partial | L |
| 5 | Attachments over 5 MB stay on one device (no cloud copy without a sync server / claude.ai); the new ZIP export carries them as files — wave 10: with a sync server they now upload to its blob store and reach other devices (W10D-04) | Present | M |
| 6 | Voice input in Firefox (no Web Speech API; would need a server or native speech path) | Present | M |
| 7 | Recorded ambient-sound library (today seven generated sounds) | Present | S |
| 8 | Paste several lines → several tasks only in the quick-add box (not in subtask / checklist fields) | Present (fixed in wave 10: inline add fields in projects, sections, boards and Add a subtask, W10U-09) | S |
| 9 | Lunar day numbers shown in Chinese numerals also in the English UI | Present (fixed in wave 10: numbers outside Chinese, W10U-08) | S |
| 10 | Global quick-add hotkey exists only in the desktop shell (not testable here) | Native — not testable here | S |

## Round-6 bugs, regressions and other findings

- **Round-6 bug (sidebar Recent group keeps archived lists): fixed.** An archived list leaves Recent while another visited list stays listed; a list hidden from the sidebar leaves it too; G-project-archive passes again (K7-archive-recent, K6-archive).
- **Round-6 API footgun (plug-in updates silently dropped unknown fields): fixed.** `tasks.update(id, {title, colour})` now fails with "unsupported field: colour" and changes nothing (title kept); read-only fields and over-limit items are errors too (OF7-plugin-model). Behaviour change for plug-in authors: my round-6 probe OF6-plugin-model now fails because it sent `reviewEvery` to tasks.update (a project field), which is refused as intended.
- Behaviour change kept from round 6, not a bug: Settings → Data → Export backup (JSON) downloads a file instead of filling a text box, so G-export fails; K6-export reads the download (all tasks present). Wave 9 adds a ZIP export (not scored here).
- Behaviour change kept from round 6, by design (Things #66): a quick drop on the middle of a sidebar project reorders, so TH5-side-reorder's last step fails; nesting needs a 0.6 s hold or Alt (TH6-side-nest).
- Test artefacts, not app bugs: K6-paste-lines (round 6) clicks the first button matching "Add …", which is now "Add as one task" (so it makes 1 task); OF6-default-times looked for a defer-time setting key that only exists once a value is set. Both behaviours are covered by K7-paste-lines and OF7-default-times, which pass.
- **Regressions:** none found. 262 of the 267 round-1–6 tests pass on 54a489e; the 5 failures are the two behaviour changes and three superseded round-6 probes above. Round-6 failures that now pass: G-project-archive, TH6-cal-choose.
- Paste dialog edge cases (G7-paste-edge): Esc closes the "Add N tasks?" dialog and creates nothing (the text is not put in the box, but it is still on the clipboard); text typed before the paste stays in the box after "Add N tasks"; Enter takes the focused default (Add N tasks).
- Layout: at 400 px in dark mode, Settings → General (default times) / Calendar (per-calendar switches) / Keyboard (Things keys note) / Integrations / Data, Inbox, Today, Upcoming, Forecast, Projects and Inbox in select mode have no horizontal page scroll; the paste dialog is 368 px wide; no page errors (G7-sweep). The round-6 sweep (calendar with week numbers and lunar line, drawer with block editor, Quick Open) still passes (G6-sweep).
- Audit note: tests ran against a frozen `git archive` copy of 54a489e (`ticktick-things-of/trellis-r7/`, PWA rebuilt from it with `scripts/build-web.js pwa` using the vendored libraries of the round-6 copy, the CDN being unreachable). Real paste tests put text on the system clipboard and press Ctrl+V (no synthetic events needed).

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (round 7) | Evidence (test id → result; file:test) | Gap note | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 | Round 6 | New builder claim |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Capture | Quick add recognises dates and times typed in the title ("tomorrow 3pm") and strips them | knowledge-based | Present | K-qa-date pass (tests-ui.js:T['K-qa-date']); parse.js QuickAdd.parse via #qa |  | Present | Present | Present | Present | Present | Present |  |
| 2 | Capture | Quick-add symbols: #tag, ~list, !priority, ^section set fields while typing | knowledge-based | Present | K-qa-symbols pass (tests-r2.js:T['K-qa-symbols']); parse.js ticktick mode (~List, ^Section, #tag, !high/!medium/!low/!none) + ui-todo-tt.js ~ / # autocomplete |  | Partial | Present | Present | Present | Present | Present |  |
| 3 | Capture | Natural-language repeat in quick add ("every Monday", "daily") | knowledge-based | Present | K-qa-repeat pass (tests-ui.js:T['K-qa-repeat']); parse.js recurrence phrases |  | Present | Present | Present | Present | Present | Present |  |
| 4 | Capture | Time range in quick add sets start and end ("3pm-5pm") (uncertain) | knowledge-based | Present | K-qa-range pass (tests-r2.js:T['K-qa-range']); parse.js ticktick mode time range → start/end/estimate | TickTick style only (the default Mindwtr style keeps "3pm-5pm" as text). | Missing | Present | Present | Present | Present | Present |  |
| 5 | Capture | Voice input: dictate a task | knowledge-based | Present | K4-voice pass (tests-r4.js:T['K4-voice']); K4-voice-none pass (tests-r4.js:T['K4-voice-none']); wave5-ui.js §9 Web Speech API dictation (parity.js DICT buttons in quick add and notes) | Needs a browser with the Web Speech API (Chromium, Safari); Firefox shows no button. Tested with a fake recogniser (headless Chromium has no speech service). | Partial | Partial | Partial | Present | Present | Present |  |
| 6 | Capture | Email tasks to a personal TickTick address | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server/src/email-in.js; real server run | Needs the self-hosted sync server. | Present | Present | Present | Present | Present | Present |  |
| 7 | Capture | Global quick-add hotkey on desktop | knowledge-based | Native — not testable here | desktop/src-tauri/src/lib.rs DEFAULT_SHORTCUT CommandOrControl+Shift+Space opens capture window |  | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here |  |
| 8 | Capture | Add from the share sheet of other apps | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA manifest share_target + platform.js handleLaunchParams (dist/web-pwa); Android share intent native |  | Present | Present | Present | Present | Present | Present |  |
| 9 | Lists | Inbox as the default list for new tasks | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present | Present | Present | Present | Present | Present |  |
| 10 | Lists | Custom task lists | knowledge-based | Present | G-project-create pass (tests-ui.js:T['G-project-create']); core.js createProject; new-project modal |  | Present | Present | Present | Present | Present | Present |  |
| 11 | Lists | Folders group lists in the sidebar | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas; sidebar groups projects by area |  | Present | Present | Present | Present | Present | Present |  |
| 12 | Lists | Note lists / note items (lists of notes, not tasks) | knowledge-based | Present | K-note-list pass (tests-r3.js:T['K-note-list']); views-extra.js note lists (project.noteList, Projects → New note list, .vx-note cards) |  | Partial | Partial | Present | Present | Present | Present |  |
| 13 | Lists | Sections (columns) inside a list | knowledge-based | Present | G-sections pass (tests-ui.js:T['G-sections']); ui-project.js sections |  | Present | Present | Present | Present | Present | Present |  |
| 14 | Lists | List colour and icon | knowledge-based | Present | G-project-color-icon pass (tests-ui.js:T['G-project-color-icon']); project colour + bench.js emoji icon |  | Present | Present | Present | Present | Present | Present |  |
| 15 | Lists | Archive a list | knowledge-based | Present | K6-archive pass (tests-r6.js:T['K6-archive']); K7-archive-recent pass (tests-r7.js:T['K7-archive-recent']); G-project-archive pass (tests-ui.js:T['G-project-archive']); core.js archiveProject; appflowy-pages.js routeItem skips archived and sidebar-hidden lists (wave 9 W9U-06) |  | Present | Present | Present | Present | Present | Present | Present (fixed) |
| 16 | Smart lists | Today: tasks due today plus overdue | knowledge-based | Present | K-today pass (tests-ui.js:T['K-today']); ui-base.js BODY.today |  | Present | Present | Present | Present | Present | Present |  |
| 17 | Smart lists | Tomorrow smart list | knowledge-based | Present | K-tomorrow pass (tests-r2.js:T['K-tomorrow']); ui-todo-tt.js route tomorrow (BODY["tt-tomorrow"]) | Listed under the collapsed Extras group of the sidebar by default. | Partial | Present | Present | Present | Present | Present |  |
| 18 | Smart lists | Next 7 Days grouped by day | knowledge-based | Present | K-next7 pass (tests-ui.js:T['K-next7']); ui-base.js BODY.upcoming |  | Present | Present | Present | Present | Present | Present |  |
| 19 | Smart lists | All: every open task in one list | knowledge-based | Present | K-all pass (tests-r2.js:T['K-all']); ui-todo-tt.js route all (BODY["tt-all"]) |  | Partial | Present | Present | Present | Present | Present |  |
| 20 | Smart lists | Completed list | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js BODY.history |  | Present | Present | Present | Present | Present | Present |  |
| 21 | Smart lists | Won't Do: mark a task abandoned and list it separately | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); core.js cancelTask; History |  | Present | Present | Present | Present | Present | Present |  |
| 22 | Smart lists | Trash with restore | knowledge-based | Present | G-trash pass (tests-ui.js:T['G-trash']); ui-views.js trash |  | Present | Present | Present | Present | Present | Present |  |
| 23 | Smart lists | Show or hide smart lists in the sidebar | knowledge-based | Present | G-nav-hide pass (tests-ui.js:T['G-nav-hide']); ui-base.js nav-hide |  | Present | Present | Present | Present | Present | Present |  |
| 24 | Smart lists | Summary: generate a report of completed work for a period | knowledge-based | Present | K-summary pass (tests-r3.js:T['K-summary']); K5-summary-smart pass (tests-r5.js:T['K5-summary-smart']); views-extra.js route summary (#vxSumOut, period / group selects, Copy); wave6-ui.js §6 Summary in SMART_NAV_DEFAULT |  | Partial | Partial | Present | Present | Present | Present |  |
| 25 | Filters | Custom filters saved as smart lists in the sidebar | knowledge-based | Present | G-saved-filter pass (tests-ui.js:T['G-saved-filter']); ui-project.js filters |  | Present | Present | Present | Present | Present | Present |  |
| 26 | Filters | Filter conditions: list, tag, date, priority | knowledge-based | Present | K-filter-conds pass (tests-ui.js:T['K-filter-conds']); parse.js compileQuery |  | Present | Present | Present | Present | Present | Present |  |
| 27 | Filters | Advanced filter logic (AND / OR / NOT) | knowledge-based | Present | G-filter-logic pass (tests-r2.js:T['G-filter-logic']); parse.js Filter; search uses the active quick-add syntax (#tag in the default Mindwtr style) |  | Present | Present | Present | Present | Present | Present |  |
| 28 | Filters | Point-and-click filter builder | knowledge-based | Present | K-filter-builder pass (tests-r3.js:T['K-filter-builder']); views-extra.js filter builder rows (data-vx-fb) in the New filter dialog |  | Partial | Partial | Present | Present | Present | Present |  |
| 29 | Tags | Several tags per task | knowledge-based | Present | G-tags pass (tests-r2.js:T['G-tags']); task.tags; drawer #d-newtag | In the TickTick quick-add style a search for "#tag" matches project names, not tags (search sigils follow trellis rules there), although TickTick-style capture uses #tag. | Present | Present | Present | Present | Present | Present |  |
| 30 | Tags | Nested tags (parent/child) | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); parse.js hier() for tags and contexts |  | Present | Present | Present | Present | Present | Present |  |
| 31 | Tags | Tag colours | knowledge-based | Present | G-tag-color pass (tests-ui.js:T['G-tag-color']); core.js tagColors |  | Present | Present | Present | Present | Present | Present |  |
| 32 | Tags | Tags listed in the sidebar, one entry per tag | knowledge-based | Present | K-tags-sidebar pass (tests-r3.js:T['K-tags-sidebar']); org-extra.js sidebar Tags group (ox-tags) + tag-<tag> routes, tagMeta.parent nesting |  | Partial | Partial | Present | Present | Present | Present |  |
| 33 | Tasks | Priorities none / low / medium / high | knowledge-based | Present | G-priority pass (tests-ui.js:T['G-priority']); priority 0–5, drawer d-prio |  | Present | Present | Present | Present | Present | Present |  |
| 34 | Tasks | Nested subtasks | knowledge-based | Present | G-subtasks pass (tests-ui.js:T['G-subtasks']); Engine.nestTasks; ui-outline.js |  | Present | Present | Present | Present | Present | Present |  |
| 35 | Tasks | Checklist items inside a task | knowledge-based | Present | G-checklist pass (tests-ui.js:T['G-checklist']); task.steps; #d-newstep |  | Present | Present | Present | Present | Present | Present |  |
| 36 | Tasks | Markdown description | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); parity.js markdown preview |  | Present | Present | Present | Present | Present | Present |  |
| 37 | Tasks | Attachments (images, files, recordings) | knowledge-based | Present | G-attach-local pass (tests-r2.js:T['G-attach-local']); K-record pass (tests-r3.js:T['K-record']); G6-attach-large pass (tests-r6.js:T['G6-attach-large']); mindwtr-gaps.js localAttach + fixes-data.js MediaRecorder recording (fd-record); wave7-data.js §6 large files in IndexedDB (Settings → Data → Large attachments) | Files up to 5 MB live inside the task and sync; bigger files (up to a per-device cap, default 50 MB) stay on the device that added them — other devices see the name and which device holds it. TickTick uploads every attachment to its cloud. (Wave 10, improved: with a Trellis Sync server set up, files over 5 MB are also uploaded to the server's blob store — stored once per SHA-256, hash checked, per-file and per-account size limits, token auth — and other devices download them when the task is opened and keep them; without a server, or in the claude.ai artifact, they stay on their device as before — W10D-04 in app/test/wave10-data.smoke.js, W10D-S4 in server/test/wave10-data.test.js.) | Partial | Partial | Present | Present | Present | Present |  |
| 38 | Tasks | Comments on a task | knowledge-based | Present | G-comments pass (tests-ui.js:T['G-comments']); ui-detail.js #d-cmt |  | Present | Present | Present | Present | Present | Present |  |
| 39 | Tasks | Pin a task to the top of its list | knowledge-based | Present | K-pin pass (tests-r3.js:T['K-pin']); K4-pin pass (tests-r4.js:T['K4-pin']); views-extra.js pin-task + wave5-ui.js §1 "Pinned" group |  | Partial | Partial | Partial | Present | Present | Present |  |
| 40 | Tasks | Start and end date (duration) | knowledge-based | Present | K-start-end pass (tests-ui.js:T['K-start-end']); task.start/end; drawer fields |  | Present | Present | Present | Present | Present | Present |  |
| 41 | Tasks | All-day vs timed tasks | knowledge-based | Present | K-allday-timed pass (tests-ui.js:T['K-allday-timed']); date-only vs timed strings; drawer date+time inputs |  | Present | Present | Present | Present | Present | Present |  |
| 42 | Tasks | Duplicate, move to another list, convert to note | knowledge-based | Present | G-duplicate pass (tests-ui.js:T['G-duplicate']); G-move pass (tests-ui.js:T['G-move']); K-to-note pass (tests-r3.js:T['K-to-note']); d-dup, d-proj; row menu Convert to note (vx-note) / details Convert to task |  | Partial | Partial | Present | Present | Present | Present |  |
| 43 | Tasks | Estimated pomodoros per task | knowledge-based | Present | K-pomos pass (tests-r2.js:T['K-pomos']); ui-todo-tt.js estimatePomos drawer field + row chip done/estimated |  | Partial | Present | Present | Present | Present | Present |  |
| 44 | Tasks | Task activity history | knowledge-based | Present | G-activity pass (tests-ui.js:T['G-activity']); core.js logActivity; drawer activity feed |  | Present | Present | Present | Present | Present | Present |  |
| 45 | Tasks | Multi-select and batch edit | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); G7-select pass (tests-r7.js:T['G7-select']); ui-interact.js bulk bar |  | Present | Present | Present | Present | Present | Present |  |
| 46 | Tasks | Manual drag-and-drop ordering in a list | knowledge-based | Present | G-drag-order pass (tests-ui.js:T['G-drag-order']); project list drag (pos) |  | Present | Present | Present | Present | Present | Present |  |
| 47 | Tasks | Search across all tasks | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); search box / S.search |  | Present | Present | Present | Present | Present | Present |  |
| 48 | Reminders | Several reminders per task | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); reminders.js; drawer rem-add |  | Present | Present | Present | Present | Present | Present |  |
| 49 | Reminders | Constant reminder that keeps alerting until handled | knowledge-based | Present | K-nag pass (tests-ui.js:T['K-nag']); ui-detail.js nagMin |  | Present | Present | Present | Present | Present | Present |  |
| 50 | Reminders | Snooze a reminder | knowledge-based | Present | G-snooze pass (tests-ui.js:T['G-snooze']); reminders.js al-snooze |  | Present | Present | Present | Present | Present | Present |  |
| 51 | Reminders | Location reminders | knowledge-based | N/A (web) | - | Needs geofencing; no native implementation. | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 52 | Reminders | Daily planning reminder notification | knowledge-based | Present | K-digest pass (tests-ui.js:T['K-digest']); reminders.js digests.morning |  | Present | Present | Present | Present | Present | Present |  |
| 53 | Recurrence | Repeat daily / weekly / monthly / yearly / custom | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); recur.js; drawer repeat editor |  | Present | Present | Present | Present | Present | Present |  |
| 54 | Recurrence | Repeat from completion date | knowledge-based | Present | G-repeat-fluid pass (tests-ui.js:T['G-repeat-fluid']); recur.js strategy fluid |  | Present | Present | Present | Present | Present | Present |  |
| 55 | Recurrence | Ebbinghaus forgetting-curve repeat | knowledge-based | Present | K-ebb pass (tests-r2.js:T['K-ebb']); ui-todo-tt.js special repeat "Forgetting curve" (COMPLETE_HOOKS) | Gaps count from the completion day, so late reviews push later ones back. | Missing | Present | Present | Present | Present | Present |  |
| 56 | Recurrence | Workdays-only / skip-holidays repeat (uncertain) | knowledge-based | Present | K-weekday-repeat pass (tests-ui.js:T['K-weekday-repeat']); K-holiday pass (tests-r3.js:T['K-holiday']); org-extra.js holiday calendar (holidayCountry auto from locale, holidayDates) + recurrence.skipHolidays | Bundled rules for 8 countries plus own days off. | Partial | Partial | Present | Present | Present | Present |  |
| 57 | Recurrence | Lunar calendar repeat | knowledge-based | Present | K-lunar pass (tests-r2.js:T['K-lunar']); K4-lunar-month pass (tests-r4.js:T['K4-lunar-month']); K6-lunar-repeat pass (tests-r6.js:T['K6-lunar-repeat']); ui-todo-tt.js special repeats "Every year on this lunar date" + wave5-ui.js §7c "Every month on this lunar day"; wave7-lunar.js embedded 1900–2100 table |  | Missing | Present | Present | Present | Present | Present |  |
| 58 | Recurrence | End repeat on a date or after N times | knowledge-based | Present | G-repeat-ends pass (tests-ui.js:T['G-repeat-ends']); recur.js ends |  | Present | Present | Present | Present | Present | Present |  |
| 59 | Calendar | Month view | knowledge-based | Present | K-cal-month pass (tests-ui2.js:T['K-cal-month']); ui-calendar.js |  | Present | Present | Present | Present | Present | Present |  |
| 60 | Calendar | Week time grid | knowledge-based | Present | K-cal-week pass (tests-ui2.js:T['K-cal-week']); ui-calendar.js |  | Present | Present | Present | Present | Present | Present |  |
| 61 | Calendar | Day view | knowledge-based | Present | K-cal-day pass (tests-ui2.js:T['K-cal-day']); ui-calendar.js |  | Present | Present | Present | Present | Present | Present |  |
| 62 | Calendar | Multi-day (N-day) view | knowledge-based | Present | K-cal-ndays pass (tests-ui2.js:T['K-cal-ndays']); ui-calendar.js tc-days |  | Present | Present | Present | Present | Present | Present |  |
| 63 | Calendar | Agenda / list view | knowledge-based | Present | K-cal-agenda pass (tests-ui2.js:T['K-cal-agenda']); ui-calendar.js schedule mode |  | Present | Present | Present | Present | Present | Present |  |
| 64 | Calendar | Year view | knowledge-based | Present | K-cal-year pass (tests-ui2.js:T['K-cal-year']); K-cal-year2 pass (tests-r2.js:T['K-cal-year2']); ui-todo-tt.js Calendar Year mode |  | Missing | Present | Present | Present | Present | Present |  |
| 65 | Calendar | Time blocking: drag a task onto a time slot | knowledge-based | Present | K-cal-block pass (tests-ui2.js:T['K-cal-block']); ui-calendar.js |  | Present | Present | Present | Present | Present | Present |  |
| 66 | Calendar | Resize a block to change its duration | knowledge-based | Present | K-cal-resize pass (tests-r2.js:T['K-cal-resize']); ui-calendar.js calBindPointer (5-minute snap) |  | Present | Present | Present | Present | Present | Present |  |
| 67 | Calendar | Arrange-tasks panel of unscheduled tasks beside the calendar | knowledge-based | Present | K-cal-panel pass (tests-ui2.js:T['K-cal-panel']); ui-calendar.js tc-panel |  | Present | Present | Present | Present | Present | Present |  |
| 68 | Calendar | Subscribe to / sync external calendars (Google, Outlook, iCloud) | knowledge-based | Partial | K-caldav pass (tests-r3.js:T['K-caldav']); TH-ics-events pass (tests-r3.js:T['TH-ics-events']); G4-ics-first pass (tests-r4.js:T['G4-ics-first']); K5-ics-proxy pass (tests-r5.js:T['K5-ics-proxy']); K5-ics-ssrf pass (tests-r5.js:T['K5-ics-ssrf']); server/src/caldav.js (VTODO collections), views-extra.js iCal subscriptions / .ics import, integrations-extra.js Google (claude.ai) / Outlook (Graph, apps) two-way sync | CalDAV on the sync server works for tasks; .ics files and URL feeds load, and feeds whose host sends no CORS headers now load through the user's Trellis Sync server (real server run: no-CORS feed → via "server", event in Upcoming; 127.0.0.1 / DNS-to-private / redirect-to-private / metadata IP / file:// / port 22 refused; no token → 401). Still: two-way Google Calendar only inside claude.ai; the Outlook (Graph) flow is unverified against the real service; without a sync server (or the desktop shell, not testable here) a no-CORS feed still cannot load in the web build. | Partial | Partial | Partial | Partial | Partial | Partial |  |
| 69 | Calendar | Show tasks in other calendars (iCal feed) | knowledge-based | Present | S-ics pass (tests-server.js:T['S-ics']); server/src/ics.js; real server run | Needs the self-hosted server. | Present | Present | Present | Present | Present | Present |  |
| 70 | Calendar | Show completed tasks in the calendar | knowledge-based | Present | K-cal-done pass (tests-ui2.js:T['K-cal-done']); ui-calendar.js tc-done |  | Present | Present | Present | Present | Present | Present |  |
| 71 | Views | Kanban view with columns | knowledge-based | Present | G-kanban pass (tests-r3.js:T['G-kanban']); ui-project.js kanban |  | Present | Present | Present | Present | Present | Present |  |
| 72 | Views | Timeline (Gantt) view | knowledge-based | Present | G-gantt pass (tests-ui2.js:T['G-gantt']); ui-project.js gantt; Timeline page |  | Present | Present | Present | Present | Present | Present |  |
| 73 | Views | List view | knowledge-based | Present | G-project-list pass (tests-ui2.js:T['G-project-list']); ui-project.js list |  | Present | Present | Present | Present | Present | Present |  |
| 74 | Views | Sort and group by date, priority, tag, list | knowledge-based | Present | G-sort-group pass (tests-ui2.js:T['G-sort-group']); ltb-sort / ltb-group |  | Present | Present | Present | Present | Present | Present |  |
| 75 | Views | Hide completed / show details toggles | knowledge-based | Present | G-show-done pass (tests-ui2.js:T['G-show-done']); doneToggle |  | Present | Present | Present | Present | Present | Present |  |
| 76 | Eisenhower | Eisenhower matrix with four quadrants | knowledge-based | Present | K-matrix pass (tests-ui2.js:T['K-matrix']); ui-sp.js SP.PRESETS.eisenhower | Quadrants default to urgent/important tags, not priority as in TickTick. | Present | Present | Present | Present | Present | Present |  |
| 77 | Eisenhower | Edit quadrant rules (priority, tags, dates) | knowledge-based | Present | K-matrix-rules pass (tests-ui2.js:T['K-matrix-rules']); ui-sp.js board panel editor |  | Present | Present | Present | Present | Present | Present |  |
| 78 | Eisenhower | Drag a task to another quadrant to change it | knowledge-based | Present | K-matrix-move pass (tests-ui2.js:T['K-matrix-move']); ui-sp.js board drag and drop (spApplyPanel) + Move… select |  | Present | Present | Present | Present | Present | Present |  |
| 79 | Pomodoro | Pomodoro timer with breaks and long breaks | knowledge-based | Present | K-pomo pass (tests-ui2.js:T['K-pomo']); ui-views.js POMO |  | Present | Present | Present | Present | Present | Present |  |
| 80 | Pomodoro | Stopwatch (count-up) focus mode | knowledge-based | Present | K-stopwatch pass (tests-ui2.js:T['K-stopwatch']); ui-views.js flowtime |  | Present | Present | Present | Present | Present | Present |  |
| 81 | Pomodoro | Link a focus session to a task | knowledge-based | Present | K-pomo pass (tests-ui2.js:T['K-pomo']); pomoStartFor → timeSpent |  | Present | Present | Present | Present | Present | Present |  |
| 82 | Pomodoro | Pomodoro settings: lengths, long-break interval, auto-start | knowledge-based | Present | K-pomo-settings pass (tests-ui2.js:T['K-pomo-settings']); K-pomo-settings2 pass (tests-r2.js:T['K-pomo-settings2']); K-pomo-noautobreak pass (tests-r2.js:T['K-pomo-noautobreak']); ui-todo-tt.js Settings → Pomodoro breaks and sounds (long, cycles, autoBreak, autoWork) |  | Partial | Present | Present | Present | Present | Present |  |
| 83 | Pomodoro | White noise / ambient sounds | knowledge-based | Present | K-noise pass (tests-r2.js:T['K-noise']); K4-noise pass (tests-r4.js:T['K4-noise']); ui-todo-tt.js ambient noise + wave5-ui.js §7d (ocean, wind, fireplace, stream) | Seven generated sounds; TickTick has a larger library of recorded sounds. | Missing | Present | Present | Present | Present | Present |  |
| 84 | Pomodoro | Focus statistics: daily/weekly time, sessions, trend charts | knowledge-based | Present | K-focus-stats pass (tests-r2.js:T['K-focus-stats']); ui-todo-tt.js route focus-stats (bar chart, tiles, by task) |  | Partial | Present | Present | Present | Present | Present |  |
| 85 | Pomodoro | Note on a focus record | knowledge-based | Present | K-focus-note pass (tests-r2.js:T['K-focus-note']); ui-todo-tt.js tt-fnote |  | Missing | Present | Present | Present | Present | Present |  |
| 86 | Pomodoro | Strict mode / app blocking | knowledge-based | N/A (web) | - | OS-level. | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 87 | Pomodoro | Focus timer on watch / widget | knowledge-based | N/A (web) | - | No watch app or widget, native or web. | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 88 | Habits | Habit tracker with daily check-in | knowledge-based | Present | K-habit pass (tests-ui2.js:T['K-habit']); ui-sp.js counters |  | Present | Present | Present | Present | Present | Present |  |
| 89 | Habits | Habit goal amount per day with unit | knowledge-based | Present | K-habit-goal pass (tests-ui2.js:T['K-habit-goal']); ui-sp.js streakMin + unit |  | Present | Present | Present | Present | Present | Present |  |
| 90 | Habits | Habit frequency: specific weekdays or X days per week | knowledge-based | Present | K-habit-sched pass (tests-ui2.js:T['K-habit-sched']); ui-sp.js streakWeekDays / weeklyTarget |  | Present | Present | Present | Present | Present | Present |  |
| 91 | Habits | Habit reminder at a clock time | knowledge-based | Present | K-habit-remind pass (tests-ui2.js:T['K-habit-remind']); ui-sp.js spHabitReminders |  | Present | Present | Present | Present | Present | Present |  |
| 92 | Habits | Habit streaks, monthly calendar, completion rate; check in past days | knowledge-based | Present | K-habit-cal pass (tests-r2.js:T['K-habit-cal']); ui-todo-tt.js habit Calendar modal (tt-hcal / tt-hday / tt-hmon) |  | Partial | Present | Present | Present | Present | Present |  |
| 93 | Habits | Habit log note per check-in | knowledge-based | Present | K-habit-note pass (tests-ui2.js:T['K-habit-note']); ui-sp.js sp-c-note |  | Present | Present | Present | Present | Present | Present |  |
| 94 | Habits | Habit sections (morning / afternoon / evening) | knowledge-based | Present | K-habit-sections pass (tests-r2.js:T['K-habit-sections']); ui-todo-tt.js habit Section field + grouped Habits page |  | Missing | Present | Present | Present | Present | Present |  |
| 95 | Countdown | Countdowns: days until / since an event (uncertain) | knowledge-based | Present | K-countdown pass (tests-r2.js:T['K-countdown']); ui-todo-tt.js route countdowns |  | Missing | Present | Present | Present | Present | Present |  |
| 96 | Sticky notes | Sticky notes floating on the desktop | knowledge-based | Partial | K-stickies pass (tests-ui2.js:T['K-stickies']); ui-plane.js Stickies page | In-app page, not floating desktop windows. | Partial | Partial | Partial | Partial | Partial | Partial |  |
| 97 | Templates | Task templates | knowledge-based | Present | G-task-template pass (tests-ui2.js:T['G-task-template']); templates.js |  | Present | Present | Present | Present | Present | Present |  |
| 98 | Templates | List (project) templates | knowledge-based | Present | G-project-template pass (tests-ui2.js:T['G-project-template']); templates.js fromProject/applyTemplate (reads section.title) |  | Partial | Present | Present | Present | Present | Present |  |
| 99 | Statistics | Achievement score and completion statistics | knowledge-based | Present | K-progress pass (tests-ui2.js:T['K-progress']); ui-views.js Progress; ui-plane.js Analytics |  | Present | Present | Present | Present | Present | Present |  |
| 100 | Customisation | Keyboard shortcuts | knowledge-based | Present | G-keys pass (tests-ui2.js:T['G-keys']); main.js |  | Present | Present | Present | Present | Present | Present |  |
| 101 | Customisation | Colour themes (incl. dark) | knowledge-based | Present | G-accent pass (tests-ui2.js:T['G-accent']); G-dark pass (tests-ui2.js:T['G-dark']); bench.js accent colours; dark theme | No seasonal / photo themes. | Present | Present | Present | Present | Present | Present |  |
| 102 | Customisation | Hide the sidebar for a focused layout | knowledge-based | Present | G-zen pass (tests-ui2.js:T['G-zen']); main.js Ctrl+\ |  | Present | Present | Present | Present | Present | Present |  |
| 103 | Customisation | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present | Present | Present | Present | Present | Present |  |
| 104 | Platform | Apps on every platform incl. watch | knowledge-based | Partial | docs/native.md (Tauri, Capacitor, PWA) | No watch app. | Partial | Partial | Partial | Partial | Partial | Partial |  |
| 105 | Platform | Home-screen widgets | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 106 | Platform | Import from TickTick backup; export backup | knowledge-based | Present | K-import pass (tests-ui2.js:T['K-import']); K6-export pass (tests-r6.js:T['K6-export']); importers.js ticktick; export JSON |  | Present | Present | Present | Present | Present | Present |  |
| 107 | Platform | Siri / Shortcuts automation | knowledge-based | Partial | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update pass (tests-r3.js:T['TH-url-update']); trellis://add, update (token), show, json | URL scheme now has update / show / json (tested), but there are still no Siri intents or Shortcuts actions. | Partial | Partial | Partial | Partial | Partial | Partial |  |
| 108 | Views | Print a list | knowledge-based | Present | OF-print pass (tests-r2b.js:T['OF-print']); ui-todo-tt.js tt-print (list header button + print stylesheet) |  | new | Present | Present | Present | Present | Present |  |
| 109 | Tags | Rename a tag; renaming onto an existing tag merges them | knowledge-based | Present | K-tag-rename pass (tests-r2b.js:T['K-tag-rename']); ui-flows.js Contexts & Tags DO["tag-rename"] |  | new | Present | Present | Present | Present | Present |  |
| 110 | Customisation | Completion sound | knowledge-based | Present | K-done-sound pass (tests-r2b.js:T['K-done-sound']); ui-todo-tt.js completeSound (Settings → Smart lists and completion) |  | new | Present | Present | Present | Present | Present |  |
| 111 | Tasks | Undo the last change (complete, delete) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new | Present | Present | Present | Present | Present |  |
| 112 | Capture | Option to keep the recognised date words in the title | knowledge-based | Present | K4-keep-date pass (tests-r4.js:T['K4-keep-date']); Settings → Quick add → "Clean up date text" (settings.cleanDates) |  | new | new | Partial | Present | Present | Present |  |
| 113 | Habits | Archive a habit (hide it, keep its history) | knowledge-based | Present | K4-habit-archive pass (tests-r4.js:T['K4-habit-archive']); wave5-ui.js §7a Archive / Unarchive, "Archived habits (n)" |  | new | new | Missing | Present | Present | Present |  |
| 114 | Pomodoro | Add or edit a focus record by hand (uncertain) | knowledge-based | Present | K4-focus-manual pass (tests-r4.js:T['K4-focus-manual']); wave5-ui.js §7b Add focus record / Edit / Delete |  | new | new | Missing | Present | Present | Present |  |
| 115 | Habits | Check in a habit for a past day (make up a missed day) | knowledge-based | Present | K4-habit-backfill pass (tests-r4.js:T['K4-habit-backfill']); ui-todo-tt.js habit calendar (tt-hcal / tt-hday) |  | new | new | new | Present | Present | Present |  |
| 116 | Calendar | Show public holidays and lunar dates in the calendar (uncertain) | knowledge-based | Present | K4-cal-holidays pass (tests-r4.js:T['K4-cal-holidays']); K5-holidays pass (tests-r5.js:T['K5-holidays']); K6-agenda-holiday pass (tests-r6.js:T['K6-agenda-holiday']); K6-lunar-fest pass (tests-r6.js:T['K6-lunar-fest']); wave6-ui.js §5 holidayNames / calendarExtras (holiday rules from org-extra.js); ui-calendar.js schedule view calHolidayAt (wave7-ui.js); wave7-data.js §8 w7dLunarOf + wave7-lunar.js festivals / solar terms | Lunar day numbers are shown in Chinese numerals (廿五) also in the English UI, as TickTick does in Chinese; festival and term names are translated. Wave 10 (W10U-08): outside a Chinese UI the day is a number ("25", the 1st "Month 12") with the Chinese date in the tooltip; Chinese keeps 廿五. | new | new | new | Missing | Present | Present |  |
| 117 | Tasks | Reorder checklist items by drag (and keyboard) | knowledge-based | Present | TH5-step-reorder pass (tests-r5.js:T['TH5-step-reorder']); wave6-ui.js §1 step grip (pointer drag, Alt+↑/↓ in a step field), W6U.moveStep |  | new | new | new | new | Present | Present |  |
| 118 | Calendar | Show week numbers in the calendar (uncertain) | knowledge-based | Present | K5-weeknum pass (tests-r5.js:T['K5-weeknum']); K6-weeknum pass (tests-r6.js:T['K6-weeknum']); wave7-ui.js §1 weekNumber / calendarWeekNumbers; Settings → Calendar → Week numbers (ISO / by language and region / off) |  | new | new | new | new | Missing | Present |  |
| 119 | Capture | Paste several lines into quick add → offered as several tasks | knowledge-based | Present | K7-paste-lines pass (tests-r7.js:T['K7-paste-lines']); G7-paste-edge pass (tests-r7.js:T['G7-paste-edge']); wave9-ui.js §11 paste handler on the quick-add box (W9U-14); ui-flows.js "Paste a list" dialog | Only the quick-add box asks; pasting into other fields (a subtask or checklist field) does not offer several tasks. Wave 10 (W10U-09): the inline new-task fields (project section add, list/table/timeline add rows, board "+ Add a card", Add a subtask) ask "Add N tasks?" too; each line lands where a typed task would, and an indented line becomes a subtask. The checklist field already split lines. | new | new | new | new | new | Partial | Present (fixed) |

### Test observations (round 7)

| Test | File | Result | Observed |
|---|---|---|---|
| K-qa-date | tests-ui.js | pass | title=Send invoice due=2026-11-17T15:00 |
| K-qa-symbols | tests-r2.js | pass | TickTick mode: "~Ref" suggestions="Project ~~"Refresh the kitchen"Home"; a: title="Buy grout" project=true section(^Buy)=true tags=diy prio=3; b (~"quoted" !low #nested): project=true prio=1 tags=home/repairs |
| K-qa-repeat | tests-ui.js | pass | title=Water plants rec={"freq":"week","interval":1,"byDay":[1],"strategy":"strict","ends":{"type":"never"}} |
| K-qa-range | tests-r2.js | pass | "Workshop tomorrow 3pm-5pm" → title=Workshop start=2026-11-17T15:00 end=2026-11-17T17:00 due=2026-11-17 est=120; "Standup 11-1pm" → start=2026-11-16T11:00 end=2026-11-16T13:00 |
| K4-voice | tests-r4.js | pass | fake Web Speech API (local page, no claude.ai): mic button=1; recognition started=true lang=en-US aria-pressed=true; interim shown="buy oat"; final → #qa="buy oat milk tomorrow"; Enter → task "buy oat milk" due=2026-11-17; notes mic=1 → notes="remember the receipt"; not in claude.ai=true |
| K4-voice-none | tests-r4.js | pass | browser without SpeechRecognition: mic buttons in quick add=0 |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| G-inbox | tests-ui.js | pass | status=inbox shown=1 |
| G-project-create | tests-ui.js | pass | project created via modal, in sidebar=true, quick add on project page → projectId match=true |
| G-areas | tests-ui.js | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 226<231; projects page groups by area=true |
| K-note-list | tests-r3.js | pass | New note list → route project-mwj3e5ry334bf, noteList=true; quick add there → note=true status=reference; note cards=1; listed in Next=false |
| G-sections | tests-ui.js | pass | section=["Prep"]; heading + task shown=true |
| G-project-color-icon | tests-ui.js | pass | project icon in sidebar=true; filter icon=true; colour applied=true; icon picker=true |
| K6-archive | tests-r6.js | pass | status=archived; in Projects group=false; in Lists group=false; in Recent group=null; sidebar groups naming it: [] |
| K7-archive-recent | tests-r7.js | pass | Recent before archive=true; after archive status=archived, in Recent=false (null = Recent group gone, nothing left in it), sidebar groups naming it []; "Launch the club newsletter" in Recent=true, after hiding from the sidebar=null |
| G-project-archive | tests-ui.js | pass | status=archived; gone from sidebar=true |
| K-today | tests-ui.js | pass | today=true overdue=true future hidden=true |
| K-tomorrow | tests-r2.js | pass | sidebar entry=true; due/planned tomorrow listed=true; today/later excluded=true; quick add on the list → due=2026-11-17 |
| K-next7 | tests-ui.js | pass | in-range only; day headings=["Overdue1","Today Mon, Nov 161","Tomorrow Tue, Nov 171","Wednesday Wed, Nov 180","Thursday Thu, Nov 191","Friday Fri, Nov 200","Saturday Sat, Nov 211","Sunday Sun, Nov 221"] |
| K-all | tests-r2.js | pass | inbox task=true; completed hidden=true; every open kitchen task listed=true; someday listed=true; group heads=["No project11","Launch the club newsletter4","Refresh the kitchen5"] |
| G-logbook | tests-ui.js | pass | completed item listed under a date group=true |
| G-cancel | tests-ui.js | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-trash | tests-ui.js | pass | listed in trash=1; restored=true |
| G-nav-hide | tests-ui.js | pass | control=ok; Important hidden from sidebar=true |
| K-summary | tests-r3.js | pass | by list: "Summary: Today\n2 tasks completed\n\nGarage (1)\n- Fixed the shelf\n\nNo list (1)\n- Paid water bill"; by date: "Summary: Today\n2 tasks completed\n\nToday · Monday (2)\n- Fixed the shelf\n- Paid water bill"; selects=period:today/yesterday/week/lastweek/month/lastmonth/custom group:list/date; copied 88 chars |
| K5-summary-smart | tests-r5.js | pass | Smart lists group=true open=true text="SMART LISTS Today 2 Tomorrow 1 Upcoming My Day Important Planned 4 All 18 Forecast Projects outline Summary"; Summary entry visible=true → route summary, report shown=true |
| G-saved-filter | tests-ui.js | pass | created via modal; in sidebar=true; matches only p4=true |
| K-filter-conds | tests-ui.js | pass | query "project in "Refresh the kitchen" && labels in diy && priority >= 3 && dueDate < now+7d" → only match shown=true; body=You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep |
| G-filter-logic | tests-r2.js | pass | saved filter "(labels in a \|\| labels in b) && labels not in c" ok=true; search "(#a \| #b) & !#c" ok=true |
| K-filter-builder | tests-r3.js | pass | builder rows=2; query written="done = false && priority >= 4"; saved filter lists Urgent=true, Calm=false |
| G-tags | tests-r2.js | pass | tags=travel,work; default-mode search #travel finds it=true; TickTick-mode search #travel finds it=true (observation) |
| G-nested-tags | tests-r2.js | pass | #work matches child work/meetings=true; parent=true; other excluded=true |
| G-tag-color | tests-ui.js | pass | row tag chip carries the tag colour=true |
| K-tags-sidebar | tests-r3.js | pass | sidebar tag entries: tag-errand=2 tag-post=1 tag-example=18; #errand list shows its own and nested #post task: true/true |
| G-priority | tests-ui.js | pass | priority=3; label P2; row badge="Prio me P2 Actions" |
| G-subtasks | tests-ui.js | pass | child listed under parent=true; nesting marker=--depth:1row 1 |
| G-checklist | tests-ui.js | pass | [["Passport",true],["Charger",false]] |
| G-markdown | tests-ui.js | pass | preview html=<h1>Plan</h1><ul><li><strong>window</strong> seat</li><li><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></li></ul> |
| G-attach-local | tests-r2.js | pass | local attachments=receipt.png:image/png,memo.m4a:audio/mp4,plan.pdf:application/pdf; drawer image preview=1, audio player=1; kept after reload=3; in-app voice recording control=true |
| K-record | tests-r3.js | pass | record → recording UI=true; attachments=["Voice note 2026-11-16 10-00.webm:audio/webm"]; audio player in panel=1; page errors=0 |
| G6-attach-large | tests-r6.js | pass | attachments [{"n":"small.png","local":"","size":70,"data":"data:image"},{"n":"clip.mp4","local":"idb","size":8388731,"data":""}]; drawer note "LARGE FILES clip.mp4 (8.0 MB) is on this device only; it doesn't sync."; after reload the 8 MB file reads back 8388731:HELLO-START; cap input=1; 12 MB with cap 10 MB → attachments 2→2 (msg cap); other device: "LARGE FILES clip.mp4 is stored on Office PC only (over 5 MB, files that size don't sync). Open it on that device." |
| G-comments | tests-ui.js | pass | comments=["First note"] |
| K-pin | tests-r3.js | pass | position before=5; after Pin: sectioned project first row=Pinned chore (pinned task first in its own group=true), Next (grouped by context) first=Pinned chore, after reload=Pinned chore; Inbox (ungrouped) first=Inbox pinned; pinned=true |
| K4-pin | tests-r4.js | pass | project sections=["Plan","Buy","Paint"] (task in the last one): after Pin first group="Pinned 1" rows=["Pinned chore"]; Next (grouped) first group="Pinned 1" rows=["Pinned next"]; after reload first group="Pinned 1"; shown once=true; Unpin → first group="⋮⋮ Plan 2 ↑ ↓" |
| K-start-end | tests-ui.js | pass | start=2026-11-18 end=2026-11-20 |
| K-allday-timed | tests-ui.js | pass | all-day=2026-11-18; after time=2026-11-18T14:30 |
| G-duplicate | tests-ui.js | pass | copies found=2 |
| G-move | tests-ui.js | pass | projectId set from drawer=true |
| K-to-note | tests-r3.js | pass | row menu Convert to note → note=true status=reference, still in Next=0; details "Convert to task" button=1 → note=false status=next |
| K-pomos | tests-r2.js | pass | estimatePomos=3; estimate=75 min; row chip after one finished pomodoro="1/3" |
| G-activity | tests-ui.js | pass | activity entries=3; drawer shows=true |
| G-multiselect | tests-ui.js | pass | selected=2; bulk status → ["someday","someday"] |
| G7-select | tests-r7.js | pass | Select button=1; rows 3; two clicks → selected 2, drawer opened=false; bulk bar "2 selected Status…InboxNext actionWaiting forSomeday / MaybeReferenceArchived Move to…No projectRefresh the kitchenLaunch the club newsletterArea: HomeArea: Wor" |
| G-drag-order | tests-ui.js | pass | before=["One","Two","Three"] after drag=["Three","One","Two"] |
| G-search | tests-ui.js | pass | search="cabinet" rows=4 |
| G-multi-reminders | tests-ui.js | pass | reminders=2; alert fired at 10:05=true |
| K-nag | tests-ui.js | pass | nagMin=5; keys=["due@2026-11-16T10:02","nag-next@2026-11-16T10:07"]; re-alert after dismiss=true |
| G-snooze | tests-ui.js | pass | snooze button v=10; hidden after snooze=true; returns later=true; t.snooze=null |
| K-digest | tests-ui.js | pass | alert at 10:05: Morning briefing1 due today · 1 overdue · 1 in Today's FocusOpen Focus |
| G-repeat-rules | tests-ui.js | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| G-repeat-fluid | tests-ui.js | pass | completed 11-16, due 11-01 weekly fluid → 2026-11-23; quick add "after completion" → {"freq":"month","interval":1,"strategy":"fluid","ends":{"type":"never"}} |
| K-ebb | tests-r2.js | pass | completing on each review day → next reviews ["2026-11-17","2026-11-18","2026-11-20","2026-11-23","2026-12-01","2026-12-16","stop"] (expected day +1,+2,+4,+7,+15,+30 then stop) |
| K-weekday-repeat | tests-ui.js | pass | Fri → next 2026-11-23 (skips weekend); quick add every weekday → [1,2,3,4,5] |
| K-holiday | tests-r3.js | pass | en-US automatic holidays: Thu 12-24 → 2026-12-28 (skips Christmas); Wed 11-25 → 2026-11-27 (skips Thanksgiving); own day off 12-29 added in Settings: Mon 12-28 → 2026-12-30 |
| K-lunar | tests-r2.js | pass | lunar yearly: 2026-09-25 → 2027-09-15 (want 2027-09-15) → 2028-10-03 (want 2028-10-03); observation: 2026-02-17 → 2027-02-06 (published lunar New Year 2027 = Feb 6; ICU gives Feb 7) |
| K4-lunar-month | tests-r4.js | pass | lunar day of 2026-11-16 = 8; complete → next due 2026-12-16 (Intl: 2026-12-16) → 2027-01-15 (Intl: 2027-01-15); lunar 1st 2026-02-17 → 2026-03-19 (Intl: 2026-03-19; 2nd lunar month 2026 starts Mar 19) |
| K6-lunar-repeat | tests-r6.js | pass | lunar New Year 2026-02-17 → 2027-02-06 (published 2027-02-06) → 2028-01-26 (2028-01-26); Mid-Autumn 2026-09-25 → 2027-09-15 (2027-09-15) |
| G-repeat-ends | tests-ui.js | pass | {"after1":["2026-12-20"],"after2":0,"until":0} |
| K-cal-month | tests-ui2.js | pass | month cells=42; task shown=true |
| K-cal-week | tests-ui2.js | pass | week cols=7; block= Weekly team sync3:00 PM – 3:30 PM\| Outline the newsletter9:00 AM – 11:0 |
| K-cal-day | tests-ui2.js | pass | {"cols":1,"blk":2} |
| K-cal-ndays | tests-ui2.js | pass | 3-day view columns=3 |
| K-cal-agenda | tests-ui2.js | pass | schedule (agenda) mode lists task=true: ov 17 – Jan 15, 2027 MonthWeekDayScheduleYear Completed Google CalendarTomorrow Tue, Nov 17 W479:00 AM – 11:00 AMOutline the newsl |
| K-cal-year | tests-ui2.js | pass | modes=["month","week","day","schedule","year"] |
| K-cal-year2 | tests-r2.js | pass | year view months=12; busy day class="tt-yd lv1"; free="tt-yd lv0"; next-year nav → 2027-11-16; click day → {"mode":"day","day":"2026-12-03"}; day shows task=true |
| K-cal-block | tests-ui2.js | pass | dragged from the plan panel onto Wed's grid → start=2026-11-18T06:50; block shown=1 |
| K-cal-resize | tests-r2.js | pass | resize handle dragged +48px (1 h) → estimate=120 (was 60); block dragged +48px → start=2026-11-18T10:00 |
| K-cal-panel | tests-ui2.js | pass | in plan panel=1; one-click schedule → start=2026-11-17T11:00 |
| K-caldav | tests-r3.js | pass | PROPFIND home=207; REPORT lists server task=true; PUT VTODO → 201; task via REST: ["From a CalDAV client@2026-11-21"] |
| TH-ics-events | tests-r3.js | pass | .ics file in Settings → Calendar (local page): Today shows Team call=true (not Dentist=true); Upcoming shows Dentist visit=true; stored as tasks=false; checkable=0; kept after reload=true |
| G4-ics-first | tests-r4.js | pass | fresh profile without examples: first .ics import → Today shows Team call=true; Upcoming shows Dentist visit=true (no reload) |
| K5-ics-proxy | tests-r5.js | pass | feed with no CORS → via={"mwj3e662gygcn":"server"}; feed row="Work cal Show in Today and Upcoming http://localhost:41037/… 1 event Refresh Remove"; Upcoming shows Board meeting=true; 127.0.0.1 feed row="Private Show in Today and Upcoming http://127.0.0.1:41037/… Your Trellis Sync server couldn't fetch the calendar: that address is on a private network Refresh Remove"; HTML page row="Html Show in Today and Upcoming http://localhost:41037/… Your Trellis Sync server couldn't fetch the calendar: that address did not return a calendar (.ics) Refresh Remove"; API no token=401, file://=400, 169.254.1 |
| K5-ics-ssrf | tests-r5.js | pass | [["allowed","OK BEGIN:VCALENDAR"],["dns-private","403 that address is on a private network"],["dns-mixed","403 that address is on a private network"],["redirect-private","403 that address is on a private network"],["ipv6-mapped","403 that address is on a private network"],["port-22","400 that port is not allowed"]] |
| S-ics | tests-server.js | pass | feed text/calendar; charset=utf-8; events: SUMMARY:Standup, SUMMARY:Pay rent |
| K-cal-done | tests-ui2.js | pass | completed hidden by default=true; shown after toggle=true |
| G-kanban | tests-r3.js | pass | columns=["To-Do","Doing","Done"]; card dragged to column 2=true; bucket {"mwj3e7670vzu2":"mwj3e7676yi8i"} → {"mwj3e7670vzu2":"mwj3e767vkybj"} |
| G-gantt | tests-ui2.js | pass | gantt {"rows":2,"bars":2}; Timeline page renders=true |
| G-project-list | tests-ui2.js | pass | list rows=5 |
| G-sort-group | tests-ui2.js | pass | sorts=["default","due","start","review","priority","estimate","title","created","completed"] groups=["default","none","context","area","project","tag","energy","priority","completed"]; grouped heads=["Refresh the kitchen2","Launch the club newslette","No project2"]; priority order=[3,2,0,0,0,0] |
| G-show-done | tests-ui2.js | pass | completed hidden=true; shown after "show completed" toggle=true |
| K-matrix | tests-ui2.js | pass | ["Do1Tax deadline#urgent#important Move…Sc","Schedule1Learn piano#important Move…DoDe","Delegate1Reply ping#urgent Move…DoSchedu","Eliminate19Pay the rentDec 1Nov 30 9:00 "] |
| K-matrix-rules | tests-ui2.js | pass | edited Do panel to priority=4 → item in Do=true |
| K-matrix-move | tests-ui2.js | pass | dragged Schedule → Do; tags=important,urgent |
| K-pomo | tests-ui2.js | pass | start={"running":true,"kind":"pomodoro"}; after 26 min {"mode":"brk","spent":25,"sp":25}; after 4 cycles {"mode":"long","cycle":4,"running":true,"afterBreaks":[{"mode":"work","running":false},{"mode":"work","running":false},{"mode":"work","running":false}]} |
| K-stopwatch | tests-ui2.js | pass | count-up display after 40 min=40:00; timeSpent=40 |
| K-pomo-settings | tests-ui2.js | pass | preset 50/10 → work=50 brk=10 long=15 cycles=4; session length=3000s; long-break/cycles controls in Settings=true |
| K-pomo-settings2 | tests-r2.js | pass | settings → long=20 cycles=2 autoWork=true; phases: after focus brk+, after break work+ (auto-started), after 2nd focus long+ length 1200s |
| K-pomo-noautobreak | tests-r2.js | pass | auto-start breaks off → after focus {"mode":"brk","running":false} |
| K-noise | tests-r2.js | pass | noise before start=null; while focusing=rain; after pause=null; AudioContext=true |
| K4-noise | tests-r4.js | pass | noise options=["white","rain","brown","ocean","wind","fire","stream"]; Ocean selected, focusing → noise=ocean; generated buffers=["ocean:12"] |
| K-focus-stats | tests-r2.js | pass | 7-day chart bars=7 (non-empty 2); 30-day bars=30; tiles=["25mToday","1Sessions today","1h 15mLast 7 days","11mDaily average","1h 15mAll time"]; by task="No task50mThesis chapter25m" |
| K-focus-note | tests-r2.js | pass | record notes=["Outlined section 2"]; shown in records list=true |
| K-habit | tests-ui2.js | pass | check-ins today={"2026-11-16":3} |
| K-habit-goal | tests-ui2.js | pass | WaWater 8goal met · of 8 glasses today Due today · Mon, Tue, Wed, Thu, Fri1−1CalendarNote2026-11-03: 02026-11-04: 02026- |
| K-habit-sched | tests-ui2.js | pass | Mon: true; Tue: true |
| K-habit-remind | tests-ui2.js | pass | remindedOn=2026-11-16 (reminder fired at 10:05) |
| K-habit-cal | tests-r2.js | pass | tiles after back-filling 14th, 15th and 3rd=["25%This month","4/16Days met","3Current streak","3Best streak","4Total check-ins"]; cleared 3rd=true; future day disabled=true; previous month="October 2026" cells=31 |
| K-habit-note | tests-ui2.js | pass | {"2026-11-16":"Felt strong"} |
| K-habit-sections | tests-r2.js | pass | section headings=["Morning 1","Evening 1","Any time 1"]; Morning>Stretch>Evening>Journal>Any time>Water order=true [122,133,399,410,676,688] |
| K-countdown | tests-r2.js | pass | sidebar=true; cards=["4Mum birthday4 days left · Fri, Nov 20, 2026 · every year","15Trip to Lisbon15 days left · Tue, Dec 1, 2026","15Quit sugar15 days ago · Sun, Nov 1, 2026"] |
| K-stickies | tests-ui2.js | pass | stickies=Gift ideas |
| G-task-template | tests-ui2.js | pass | copy from template: {"tags":["work"],"est":30,"steps":["Gather numbers"],"notes":"Use the sheet"} |
| G-project-template | tests-ui2.js | pass | UI-built project → {"secs":["Prep","Paint"],"n":2,"srcN":2,"srcSecs":["Prep","Paint"],"heads":["⋮⋮Prep0↑↓","⋮⋮Paint0↑↓","No section2"],"ok":true}; example/imported project (sections stored with "title" only) → {"secs":["Plan","Buy","Paint"],"n":5,"srcN":5,"srcSecs":["Plan","Buy","Paint"],"heads":["⋮⋮Plan2↑↓","⋮⋮Buy2↑↓","⋮⋮Paint1↑↓","No section0"],"ok":true} |
| K-progress | tests-ui2.js | pass | Progress: ay1 / 5 Goal streak0 days All-time completed1 Focus time logged0m Growth levelSeedling5 pts · 245 to next Last 7 days0Tue0Wed0Thu0 |
| G-keys | tests-ui2.js | pass | j Enter opened=true; ? help=Keyboard shortcutsQuick tourA short walk through capture, lists, the sidebar, de |
| G-accent | tests-ui2.js | pass | accent #2C6A55 → #8E5BB5 |
| G-dark | tests-ui2.js | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| G-zen | tests-ui2.js | pass | zen class + sidebar display=none |
| G-phone | tests-ui2.js | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |
| K-import | tests-ui2.js | pass | {"n":1,"t":{"title":"Fix tap","prio":3,"due":"2026-11-20","tags":["diy"],"rec":"week"}}; TickTick import in Settings=true |
| K6-export | tests-r6.js | pass | downloaded trellis-backup-2026-11-16.json (34724 bytes): keys ["version","exportedAt","tasks","projects","areas","settings"], tasks 19 of 19 |
| G-url-add | tests-ui2.js | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |
| TH-url-update | tests-r3.js | pass | token made in Settings=true; update without token → "URL target"; with token → "Renamed" planned=2026-11-17 tags=["errand"]; show?id=upcoming → upcoming; json → {"secs":["Packing"],"tasks":["Pack charger"]} |
| OF-print | tests-r2b.js | pass | Print list button → window.print called 1×; print stylesheet=true; HTML export actions=["io-export-html"] |
| K-tag-rename | tests-r2b.js | pass | rename #shop → #shopping (an existing tag, i.e. merge): {"t1":["shopping"],"t2":["shopping","x"],"all":["example","finance","health","learning","shopping","urgent","x"]} |
| K-done-sound | tests-r2b.js | pass | completion sound switch on; sounds played on completing a task: 1 → 2 |
| G-undo | tests-r2b.js | pass | complete → done; Ctrl+Z → next; trash then Ctrl+Z → deletedAt=null |
| K4-keep-date | tests-r4.js | pass | TickTick style, switch on: "Call mom" due=2026-11-17; Settings → "Clean up date text" off (switch=1): "Email Ana tomorrow 3pm" due=2026-11-17T15:00 |
| K4-habit-archive | tests-r4.js | pass | Archive → card gone=true; toggle "Archived habits (1)"; archived list "St Stretch · archived 11/16/2026 Unarchive"; history kept={"2026-11-16":2}; reminder off=true; Focus chip=0; archived after reload=true; Unarchive → card back=1, history={"2026-11-16":2}, reminder=18:00 |
| K4-focus-manual | tests-r4.js | pass | added record=[{"start":1794648600000,"minutes":45,"mode":"pomodoro","taskId":"mwj3e60z4h8gh","manual":true,"note":"deep work"}]; page lists it=true; future day refused=true; edit (moved to Nov 15, 50 min) → {"a":0,"b":[50]}; delete (two clicks) → records left on Nov 15=0 |
| K4-habit-backfill | tests-r4.js | pass | habit calendar: clicked Nov 12 (button=1) → countOnDay={"2026-11-12":1} (future day Nov 20 not set=true) |
| K4-cal-holidays | tests-r4.js | pass | December month view mentions Christmas=true; holiday/lunar settings=[]; calendar controls=["px-gcal-toggle:"] |
| K5-holidays | tests-r5.js | pass | month Dec 25="Christmas Day", Dec 22=""; week view headers=["THANKSGIVING"]; schedule=["2026-12-25:Christmas Day","2027-01-01:New Year's Day","2027-01-18:Martin Luther King Jr. Day"]; settings switches=2; holidays off → Dec 25="十七"; lunar on → "Lunar date: 冬月 十七 / 十七" (Intl says 十一月17日); GB → Dec 26="Boxing Day" |
| K6-agenda-holiday | tests-r6.js | pass | Dec 25 section={"txt":"Dec 25 Fri, Dec 25 Christmas Day","items":0,"holonly":true}; gaps ["Dec 11 – Dec 13: nothing scheduled","Dec 15 – Dec 16: nothing scheduled","Dec 18 – Dec 20: nothing scheduled","Dec 22 – Dec 23: nothing scheduled"] |
| K6-lunar-fest | tests-r6.js | pass | Feb 17="Spring Festival \| Lunar date: 正月 初一 · Spring Festival (春节)"; Feb 16="Lunar New Year's Eve \| Lunar date: 腊月 廿九 · Lunar New Year's Eve (除夕)"; Feb 12="廿五 \| Lunar date: 腊月 廿五"; Feb 4="Start of Spring \| Lunar date: 腊月 十七 · Solar term: Start of Spring (立春)"; Sep 25="Mid-Autumn Festival \| Lunar date: 八月 十五 · Mid-Autumn Festival (中秋节)"; Sep 23="Autumn Equinox \| Lunar date: 八月 十三 · Solar term: Autumn Equinox (秋分)" |
| TH5-step-reorder | tests-r5.js | pass | grips=3; drag Snacks onto Passport → ["Snacks","Passport","Charger"]; Alt+Down on the first step → ["Passport","Snacks","Charger"]; after reload ["Passport","Snacks","Charger"] |
| K5-weeknum | tests-r5.js | pass | month view shows ISO week numbers=true; a "week number" option in Settings → Calendar=true |
| K6-weeknum | tests-r6.js | pass | month view (Dec 2026) ["2026-11-30=W49","2026-12-07=W50","2026-12-14=W51","2026-12-21=W52","2026-12-28=W53","2027-01-04=W1"]; week view ["W50"]; schedule ["2026-12-10=W50","2026-12-14=W51","2026-12-21=W52","2026-12-28=W53"]; Settings options ["iso","locale","off"]; off → 0 labels; by language and region (en-US) → ["2026-11-30=W49","2026-12-07=W50","2026-12-14=W51","2026-12-21=W52","2026-12-28=W53","2027-01-04=W1"] |
| K7-paste-lines | tests-r7.js | pass | [real Ctrl+V] dialog "Add 4 tasks? You pasted 4 lines. Each line can become its own task; quick-add words such as dates and #tags wo" button "Add 4 tasks" → 4 tasks [{"t":"Buy milk","due":null,"tags":[],"pri":null,"sub":null},{"t":"Call Ana","due":"2026-11-17","tags":["errands"],"pri":null,"sub":null},{"t":"Bring the documents","due":null,"tags":[],"pri":null,"sub":"Call Ana"},{"t":"Book dentist","due":null,"tags":[],"pri":3,"sub":null}]; "Add as one task" → 1 ["Paint the fence with two coats"]; "Edit in the box" → field "Line A\nLine B"; single line → dialog="", field "Just one line" |
| G7-paste-edge | tests-r7.js | pass | [real Ctrl+V] Esc → created 0, dialog closed=true, field ""; with "Typed first" in the box, paste + Enter → dialog "Add 2 tasks? You pasted 2 lines. Each li" → tasks ["Gamma three","Delta four"], box now "Typed first" |
| G7-sweep | tests-r7.js | pass | settings/general:0, settings/calendar:0, settings/keyboard:0, settings/integrations:0, settings/data:0, inbox:0, today:0, upcoming:0, forecast:0, projects:0, select-mode:0, paste-dialog-w:368, paste-scroll:0; paste dialog "Add 3 tasks? You pasted 3 lines. Each li"; body colours rgb(17, 22, 19) / rgb(228, 233, 229) |
| G6-sweep | tests-r6.js | pass | calendar/month:0, calendar/week:0, calendar/schedule:0, today:0, forecast:0, settings/calendar:0, settings/integrations:0, settings/data:0, settings/general:0, pages:0, inbox:0, drawer:0, quickopen-w:368 |
| G6-notes-editor | tests-r6.js | pass | AFE loaded=true; round trip "# Plan\n\n- [ ] buy paint\n- [x] measure\n\n**bold** and [link](https://example.com)"; drawer shows ["INPUT:false","H1","INPUT:false","INPUT:true","STRONG","A","INPUT:false","INPUT:true"]; notes kept as Markdown=true |
| G-export | tests-ui2.js | fail | export JSON length=0 |
| TH5-side-reorder | tests-r5.js | fail | start ["Alpha side","Omega side","Zeta side"]; Zeta dropped on Alpha's top edge → ["Zeta side","Alpha side","Omega side"] (nested=false); Alpha dropped on Omega's bottom edge → ["Zeta side","Omega side","Alpha side"]; after reload ["Zeta side","Omega side","Alpha side"]; Omega dropped on Zeta's middle → sub-project of Zeta=false |
| G5-ws-leak | tests-r5.js | pass | Work open=true, sees server {}; after setting Work's own: syncServer()={"base":"https://work.example","token":"tok-work"}; back in Personal: {"url":"https://personal.example","token":"tok-personal"} |
| G5-sweep | tests-r5.js | pass | horizontal overflow px ["calendar:0","settings/calendar:0","settings/appearance:0","settings/integrations:0","summary:0","today:0","forecast:0","cal-month:0","cal-week:0","cal-schedule:0"]; Quick Open box {"w":324,"right":362,"vw":400}; dark body=true; holiday label colour none |
| G4-sweep | tests-r4.js | pass | routes with horizontal scroll at 400px dark: []; Add focus record dialog width 400/400; Magic Plus over the quick-add bar on: []; body bg=rgb(17, 22, 19) |
| TH6-cal-choose | tests-r6.js | pass | feeds ok; Today before: Standup=true, Piano=true; Settings rows ["Work Show in Today and Upcoming Imported file 1 event Remove [w9d-cal-show:true,vx-ics-del]","Family Show in Today and Upcoming Imported file 1 event Remove [w9d-cal-show:true,vx-ics-del]"]; per-calendar toggle: clicked w9d-cal-show; Today after: Standup=true, Piano=false; global events toggle in Today: clicked → Standup=false, Piano=false |
| K6-paste-lines | tests-r6.js | fail | paste into quick add → dialog "Add 3 tasks? You pasted 3 lines. Each line can become its own task; quick-add words such as dates and #tags work on ever"; field value ""; tasks created 1 ["Buy milk Call Ana Book dentist@2026-11-17"]; "Paste a list" dialog → 3 tasks ["Buy milk Call Ana Book dentist@2026-11-17","Buy milk","Call Ana@2026-11-17","Book dentist"] |
| OF6-plugin-model | tests-r6.js | fail | plug-in sees task fields ["attachments","completedAt","contexts","createdAt","done","due","estimate","flagged","focused","id","notes","planned","priority","project","projectId","recurrence","reminders","repeat","reviewAt","rrule","starred","start","status","tags","timeSpent","title","updatedAt"]; update(flag off, repeat off, reminder, review) → "err unsupported field: reviewEvery"; task after: starred=true, recurrence=true, reminders=[] |
| OF6-default-times | tests-r6.js | fail | time settings in General: ["defaultDueTime","defaultStartTime","defaultPlannedTime"]; quick add "tomorrow" with default 17:00 → due 2026-11-17T17:00; drawer date → 2026-11-20T17:00; defer/start default-time settings [] |
