# Trellis vs Things 3 — full benchmark, round 4

- **Tool:** Things 3
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-17
- **Trellis commit:** `d4d5aea` (branch feat/sync-and-native)
- **Auditor:** independent, round 4. Previous reports: `fullbench/round1/`, `round2/`, `round3/FULL-THINGS.md`. Builder claims new since round 3 ("Present (fixed)" / "Partial (improved)" added at d4d5aea in `docs/benchmarks/FULL-THINGS.md`) treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test unless noted; later files override earlier tests of the same id: tests-ui → tests-ui2 → tests-server → tests-r2 → tests-r2b → tests-r3 → **tests-r4**). All round-1–3 tests re-run on this commit (in four chunks), plus 26 new round-4 tests (K4-, TH4-, OF4-, G4-). Server tests start the real `server/`; PWA tests use `dist/web-pwa` (same JS as app/ at this commit); K4-voice injects a fake Web Speech recogniser (headless Chromium has no speech service). Results: `results.json` (full run: 232 pass / 2 fail; both failures back a Partial/Missing row). 74 tests cited here: 73 pass, 1 fail. Any page error fails a test.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 62 | 36 | 15 | 7 | 2 | 1 | 1 | 60 | 60.0% | 72.5% |
| Round 2 | 64 | 46 | 10 | 4 | 2 | 1 | 1 | 62 | 74.2% | 82.3% |
| Round 3 (d297ac0) | 65 | 55 | 5 | 1 | 2 | 1 | 1 | 63 | 87.3% | 91.3% |
| **Round 4 (d4d5aea)** | 66 | 57 | 4 | 1 | 2 | 1 | 1 | 64 | **89.1%** | **92.2%** |
| Round 4, round-3 rows only | 65 | 57 | 3 | 1 | 2 | 1 | 1 | 63 | 90.5% | 92.9% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 4)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Lists | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Structure | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| To-dos | 17 | 16 | 0 | 0 | 1 | 0 | 0 | 94.1% | 94.1% |
| Capture | 6 | 4 | 0 | 1 | 0 | 0 | 1 | 80.0% | 80.0% |
| Navigation | 10 | 9 | 1 | 0 | 0 | 0 | 0 | 90.0% | 95.0% |
| Automation | 4 | 1 | 2 | 0 | 1 | 0 | 0 | 25.0% | 50.0% |
| Platform | 7 | 5 | 1 | 0 | 0 | 1 | 0 | 83.3% | 91.7% |

## Checklist completeness

Re-checked against the product's personal-use features.

- **Added in round 4 (1):** #66 Reorder projects and areas in the sidebar by drag (Partial).
- **Added in rounds 2–3:** #63, #64, #65.
- **Removed:** none.

## Changed vs round 3

| # | Feature | Round 3 | Round 4 | Reason (round-4 test) |
|---|---|---|---|---|
| 6 | Calendar events shown read-only in Today and Upcoming | Partial | Present | Round-3 bug fixed: the first .ics import shows in Today / Upcoming at once (also on a fresh profile), read-only, kept after reload. (H-cal-events, TH-ics-events, G4-ics-first) |
| 41 | Magic Plus: drag + to insert a to-do or heading anywhere | Partial | Present | Dragging the floating + onto a row edge inserted a to-do there (kept after reload); dropping it at the left edge made a heading that took the to-dos below it; a click focuses quick add. (TH-insert, TH4-magic-plus) |

2 rows changed status (2 up to Present, 0 up to Partial); 1 rows added. No row went down. Status unchanged but evidence or gap changed: #3 (Things preset: Ctrl+E and Cmd(Meta)+E put the highlighted to-do in This Evening.); #21 (With the Things keys the "Turn checklist items into project tasks" box starts checked; both items became project to-dos.); #42 (The When section itself takes typed days: fri, in 3 days, this evening, someday.); #64 (Things preset: Ctrl+Shift+M opens Quick Move.).

## Builder claims (new since round 3)

6 rows carry a new claim in docs/benchmarks/FULL-THINGS.md. Confirmed by my own tests: **6**; not confirmed: **0**.

| # | Feature | Builder claim | My status | Test |
|---|---|---|---|---|
| 3 | This Evening: a manual bucket at the bottom of Today | Present (fixed) | Present | TH-evening, TH4-evening-cmd |
| 6 | Calendar events shown read-only in Today and Upcoming | Present (fixed) | Present | H-cal-events, TH-ics-events, G4-ics-first |
| 21 | Convert a to-do into a project | Present (fixed) | Present | H-to-project, TH4-to-project |
| 41 | Magic Plus: drag + to insert a to-do or heading anywhere | Present (fixed) | Present | TH-insert, TH4-magic-plus |
| 42 | Type natural language in the When field ("tomorrow") | Present (fixed) | Present | TH-nl-when, TH4-when-typed |
| 64 | Quick Move: keyboard picker to move a to-do to another list | Present (fixed) | Present | TH-quick-move, G-move, TH4-quick-move |

### Builder claims not confirmed

None: every new claim held up in my own tests (Partial (improved) claims stay Partial).

## Prioritised remaining gaps

S ≤ 1 day, M ≤ 1 week, L > 1 week. Rows still Partial / Missing first, then caveats on Present rows.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | Sidebar drag should reorder projects (nest only on an explicit target / modifier) | Partial | S |
| 2 | ~~Calendar URL subscriptions without CORS: a fetch path through the sync server / desktop shell~~ Fixed in wave 6 (W6D-05, W6S-01) | Partial | S |
| 3 | Quick Entry with Autofill (link / title from the frontmost app) in the desktop shell | Missing | M |
| 4 | Shortcuts actions and Siri intents in the native apps | Partial | L |
| 5 | Watch / Vision apps (widgets N/A on the web) | Partial | L |
| 6 | Repeating template you edit for future instances (edits go to the live instance) | Different by design | M |
| 7 | AppleScript (REST API / MCP instead) | Different by design | L |
| 8 | Ctrl+Shift+M may be taken by the browser profile menu on some systems (Alt+Shift+M / M still work) | Present | S |
| 9 | Convert to project keeps checklist items unchecked by default outside the Things keys | Present | S |
| 10 | Magic Plus has no keyboard equivalent for "insert heading here" (menu Add task above / below covers to-dos) | Present | S — **Fixed (wave 6):** Alt+Shift+N inserts a heading above the highlighted to-do (or at the end of the project), every preset; Things' Cmd+Shift+N is reserved by browsers (W6U-08). |

## Round-3 bugs, regressions and other findings

- **Round-3 bug fixed:** first .ics file imported in Settings → Calendar showed no events until a reload. Now events show at once in Today / Upcoming, also on a fresh profile without example data (G4-ics-first, TH-ics-events).
- **Round-3 bug fixed:** the "What's the next action?" prompt appeared a moment later over an unrelated page after an API completion. Now it shows after a UI completion on the project page and not after an API completion followed by a page switch (G4-nap).
- No regressions: all 208 round-1–3 tests pass on this commit (round 3: every failure backed a Partial/Missing row; several of those old tests were code probes that now find the new code, so statuses come from the round-4 behaviour tests).
- Layout: at 400 px in dark mode, Habits (with the archived list open), Focus statistics, a project page with Magic Plus, Next, Today, Forecast and the General / Integrations / Appearance settings have no horizontal page scroll; the Add focus record dialog fits; the floating + does not cover the quick-add bar; no page errors (G4-sweep). Round-3 sweep (G3-sweep) also passes.
- Design note, not a bug: dragging a project onto another project in the sidebar nests it as a sub-project (Mindwtr behaviour); there is no drop-between-rows reorder in the sidebar (Things row added, Partial).
- Test note: my first OmniFocus forecast-tag test built the sequential project with `flow: "sequential"`, which Trellis does not use (`seq-all`); corrected before scoring. Not an app issue.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (round 4) | Evidence (test id → result; file:test) | Gap note | Round 1 | Round 2 | Round 3 | New builder claim |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Lists | Inbox for unsorted to-dos | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present | Present | Present |  |
| 2 | Lists | Today: to-dos whose When is today plus deadlines due, in one list | knowledge-based | Present | H-today pass (tests-ui2.js:T['H-today']); task.planned → Today "Planned for today"; due today/overdue in Today |  | Present | Present | Present |  |
| 3 | Lists | This Evening: a manual bucket at the bottom of Today | knowledge-based | Present | TH-evening pass (tests-r2b.js:T['TH-evening']); TH4-evening-cmd pass (tests-r4.js:T['TH4-evening-cmd']); ui-plan.js setEvening / This Evening group at the bottom of Today; Things preset Alt+E |  | Partial | Present | Present | Present (fixed) |
| 4 | Lists | Upcoming: future to-dos by day, then by month | knowledge-based | Present | H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-base.js BODY.upcoming | No month roll-up past the range. | Present | Present | Present |  |
| 5 | Lists | Upcoming shows future repeats of repeating to-dos | knowledge-based | Present | TH-upcoming-repeat pass (tests-r2b.js:T['TH-upcoming-repeat']); ui-plan.js upcomingRepeats ghost rows |  | Partial | Present | Present |  |
| 6 | Lists | Calendar events shown read-only in Today and Upcoming | knowledge-based | Present | H-cal-events pass (tests-ui2.js:T['H-cal-events']); TH-ics-events pass (tests-r3.js:T['TH-ics-events']); G4-ics-first pass (tests-r4.js:T['G4-ics-first']); views-extra.js iCal subscriptions / .ics import (Settings → Calendar) | URL subscriptions only load from hosts that allow cross-origin requests (.ics file import and CORS-friendly feeds work). Wave 6: URL feeds whose host blocks browser requests (no CORS) now load through the user's Trellis Sync server (GET /v1/fetch-ics: authenticated, http(s) only, public addresses only incl. after DNS and redirects, 5 MB / 10 s limits) or the desktop shell (Tauri command fetch_ics); the app falls back automatically (W6D-05, W6D-05b, W6D-05c; server W6S-01). | Partial | Partial | Partial | Present (fixed) |
| 7 | Lists | Anytime: everything available now | knowledge-based | Present | H-anytime pass (tests-ui2.js:T['H-anytime']); ui-base.js BODY.next |  | Present | Present | Present |  |
| 8 | Lists | Someday: parked to-dos | knowledge-based | Present | H-someday pass (tests-ui2.js:T['H-someday']); status someday |  | Present | Present | Present |  |
| 9 | Lists | Logbook: completed and cancelled items by date | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js BODY.history |  | Present | Present | Present |  |
| 10 | Lists | Trash | knowledge-based | Present | G-trash pass (tests-ui.js:T['G-trash']); ui-views.js trash |  | Present | Present | Present |  |
| 11 | Lists | Today count badge on the app icon | knowledge-based | Present | TH-badge pass (tests-r3.js:T['TH-badge']); views-extra.js updateBadge (navigator.setAppBadge) + Settings → Appearance → App icon badge |  | Partial | Partial | Present |  |
| 12 | Structure | Areas holding projects and to-dos | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + areaId |  | Present | Present | Present |  |
| 13 | Structure | Projects with a progress pie | knowledge-based | Present | H-progress pass (tests-ui2.js:T['H-progress']); ui-project.js projects page n/m and project header % done |  | Present | Present | Present |  |
| 14 | Structure | Headings inside projects | knowledge-based | Present | G-sections pass (tests-ui.js:T['G-sections']); project sections |  | Present | Present | Present |  |
| 15 | Structure | Heading actions: archive heading, convert heading to project | knowledge-based | Present | TH-heading-actions pass (tests-r3.js:T['TH-heading-actions']); fixes-ui.js pj-sec-archive / pj-sec-to-proj |  | Missing | Missing | Present |  |
| 16 | Structure | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present | Present | Present |  |
| 17 | Structure | Project deadline | knowledge-based | Present | H-project-deadline pass (tests-ui2.js:T['H-project-deadline']); project.due |  | Present | Present | Present |  |
| 18 | Structure | Project When date; later projects stay out of Today/Anytime until then | knowledge-based | Present | TH-project-when pass (tests-r2b.js:T['TH-project-when']); H-project-when pass (tests-ui2.js:T['H-project-when']); Engine.laterMap .deferred / projectDeferredUntil |  | Partial | Present | Present |  |
| 19 | Structure | Someday projects hide their to-dos from Anytime | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); Engine.isHeld |  | Present | Present | Present |  |
| 20 | Structure | Complete or cancel a project (remaining to-dos follow) | knowledge-based | Present | G-project-complete pass (tests-ui2.js:T['G-project-complete']); core.js completeProject / cancelProject |  | Present | Present | Present |  |
| 21 | Structure | Convert a to-do into a project | knowledge-based | Present | H-to-project pass (tests-r2.js:T['H-to-project']); TH4-to-project pass (tests-r4.js:T['TH4-to-project']); mindwtr-gaps.js d-to-project dialog (expand checklist) | Default Mindwtr keys keep the box unchecked (setting can make it always on). | Present | Present | Present | Present (fixed) |
| 22 | To-dos | Notes with Markdown formatting | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); parity.js markdown |  | Present | Present | Present |  |
| 23 | To-dos | Checklists inside a to-do | knowledge-based | Present | G-checklist pass (tests-ui.js:T['G-checklist']); task.steps |  | Present | Present | Present |  |
| 24 | To-dos | Paste several lines into a checklist to make several items | knowledge-based | Present | TH-paste pass (tests-r2b.js:T['TH-paste']); H-paste-checklist pass (tests-ui2.js:T['H-paste-checklist']); mindwtr-gaps.js / ui-plan.js paste handler on #d-newstep |  | Missing | Present | Present |  |
| 25 | To-dos | When date: the day you plan to do it | knowledge-based | Present | TH-when pass (tests-r2b.js:T['TH-when']); H-when pass (tests-ui2.js:T['H-when']); H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-plan.js When control (Today / This Evening / Tomorrow / Anytime / Someday / date) → planned |  | Partial | Present | Present |  |
| 26 | To-dos | Deadline separate from When, with days-left indicator | knowledge-based | Present | H-deadline pass (tests-ui2.js:T['H-deadline']); task.due vs task.planned |  | Present | Present | Present |  |
| 27 | To-dos | Reminder at a time on the When date | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); reminders.js abs/rel |  | Present | Present | Present |  |
| 28 | To-dos | Tags on to-dos, projects and areas | knowledge-based | Present | G-tags pass (tests-r2.js:T['G-tags']); TH-area-tags pass (tests-r3.js:T['TH-area-tags']); org-extra.js area.tags + effectiveTags |  | Partial | Partial | Present |  |
| 29 | To-dos | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); parse.js hier() |  | Present | Present | Present |  |
| 30 | To-dos | Tag keyboard shortcuts (assign a key to a tag) | knowledge-based | Present | TH-tagkeys pass (tests-r2b.js:T['TH-tagkeys']); ui-plan.js settings.tagKeys; ' + key filters, " + key tags |  | Missing | Present | Present |  |
| 31 | To-dos | Filter any list by tag | knowledge-based | Present | TH-tagbar pass (tests-r2b.js:T['TH-tagbar']); H-tag-filter pass (tests-ui2.js:T['H-tag-filter']); ui-plan.js tag filter bar (AFTER hook on every list) |  | Partial | Present | Present |  |
| 32 | To-dos | Repeating to-dos: fixed schedule or after completion | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); G-repeat-fluid pass (tests-ui.js:T['G-repeat-fluid']); recur.js |  | Present | Present | Present |  |
| 33 | To-dos | Repeating template you edit for future instances | knowledge-based | Different by design | next occurrence spawned on completion | Edits go to the live instance; no separate template object. | Different by design | Different by design | Different by design |  |
| 34 | To-dos | Repeating projects | knowledge-based | Present | TH-project-repeat pass (tests-r2b.js:T['TH-project-repeat']); ui-plan.js project Repeat field + repeatProject on completeProject |  | Missing | Present | Present |  |
| 35 | To-dos | Duplicate | knowledge-based | Present | G-duplicate pass (tests-ui.js:T['G-duplicate']); d-dup |  | Present | Present | Present |  |
| 36 | To-dos | Move to another project or area | knowledge-based | Present | G-move pass (tests-ui.js:T['G-move']); drawer project/area fields |  | Present | Present | Present |  |
| 37 | To-dos | Cancel a to-do (kept in Logbook as cancelled) | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); core.js cancelTask |  | Present | Present | Present |  |
| 38 | To-dos | Drag to reorder to-dos in Today and in projects | knowledge-based | Present | G-drag-order pass (tests-ui.js:T['G-drag-order']); project list drag order |  | Present | Present | Present |  |
| 39 | Capture | Quick Entry: a system-wide capture window | knowledge-based | Native — not testable here | desktop/src-tauri/src/lib.rs global shortcut + capture window |  | Native — not testable here | Native — not testable here | Native — not testable here |  |
| 40 | Capture | Quick Entry with Autofill (grabs link/title from the frontmost app) | knowledge-based | Missing | desktop/src-tauri/src/lib.rs capture window has no autofill |  | Missing | Missing | Missing |  |
| 41 | Capture | Magic Plus: drag + to insert a to-do or heading anywhere | knowledge-based | Present | TH-insert pass (tests-r3.js:T['TH-insert']); TH4-magic-plus pass (tests-r4.js:T['TH4-magic-plus']); wave5-ui.js §8a floating + (magic-plus): click, drag between rows, drag to the left edge for a heading |  | Missing | Missing | Partial | Present (fixed) |
| 42 | Capture | Type natural language in the When field ("tomorrow") | knowledge-based | Present | TH-nl-when pass (tests-r2b.js:T['TH-nl-when']); TH4-when-typed pass (tests-r4.js:T['TH4-when-typed']); ui-todo-tt.js "Type a date" field in the details (sets planned, due or start) |  | Partial | Present | Present | Present (fixed) |
| 43 | Capture | Mail to Things (personal address) | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present | Present | Present |  |
| 44 | Capture | Share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share intent |  | Present | Present | Present |  |
| 45 | Navigation | Type Travel: start typing anywhere to jump to a list or to-do | knowledge-based | Present | H-type-travel pass (tests-ui2.js:T['H-type-travel']); keys.js Things preset letters → palette | Needs the Things keyboard preset. | Present | Present | Present |  |
| 46 | Navigation | Quick Find search across to-dos, lists, tags | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); H-palette pass (tests-ui2.js:T['H-palette']); search + palette |  | Present | Present | Present |  |
| 47 | Navigation | Rich keyboard control (arrows, Space for new, schedule keys) | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Things preset |  | Present | Present | Present |  |
| 48 | Navigation | Keyboard jump to Inbox/Today/Upcoming/Anytime/Someday/Logbook | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Alt+1…6 (Cmd+1…6 in Things) |  | Present | Present | Present |  |
| 49 | Navigation | Multi-select and drag several items | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); ui-interact.js bulk bar |  | Present | Present | Present |  |
| 50 | Navigation | Slim mode (hide sidebar) | knowledge-based | Present | G-zen pass (tests-ui2.js:T['G-zen']); main.js zen |  | Present | Present | Present |  |
| 51 | Navigation | Drag to-dos onto sidebar lists (Today, Someday, a project) to move or schedule | knowledge-based | Present | H-drag-sidebar pass (tests-ui2.js:T['H-drag-sidebar']); TH-drag-today pass (tests-r2b.js:T['TH-drag-today']); fixes-ui.js STATUS_DROP today / tomorrow / upcoming / calendar |  | Partial | Partial | Present |  |
| 52 | Automation | URL scheme (things:///add, update, show, json) | knowledge-based | Present | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update pass (tests-r3.js:T['TH-url-update']); fixes-ui.js trellis://update (auth token from Settings), show, json; platform.js / ?link= | trellis:// instead of things:///; update needs the URL token (as Things' auth-token). | Partial | Partial | Present |  |
| 53 | Automation | Shortcuts actions | knowledge-based | Partial | Shortcuts via URL only | URL scheme covers add / update / show / json now, but there are no Shortcuts actions. | Partial | Partial | Partial |  |
| 54 | Automation | AppleScript | knowledge-based | Different by design | server REST API / MCP |  | Different by design | Different by design | Different by design |  |
| 55 | Automation | Siri | knowledge-based | Partial | Shortcut + URL | No Siri intents. | Partial | Partial | Partial |  |
| 56 | Platform | Cloud sync between devices | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js + server /v1/data |  | Present | Present | Present |  |
| 57 | Platform | Mac, iPhone, iPad, Watch, Vision apps | knowledge-based | Partial | Tauri + Capacitor + PWA | No watch / visionOS. | Partial | Partial | Partial |  |
| 58 | Platform | Widgets | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) | N/A (web) | N/A (web) |  |
| 59 | Platform | Dark mode | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present | Present | Present |  |
| 60 | Platform | Import from Apple Reminders | knowledge-based | Present | TH-reminders-import pass (tests-r3.js:T['TH-reminders-import']); io-extra.js Importers.ics / remindersCSV, Settings → Data → Import from Apple Reminders | From a Reminders .ics / CSV export (no direct iCloud access in a web page). | Missing | Missing | Present |  |
| 61 | Platform | Logbook timing: move completed items immediately or daily | knowledge-based | Present | TH-logbook-delay pass (tests-r3.js:T['TH-logbook-delay']); views-extra.js settings.logbookMove (Immediately / Daily / Manually) |  | Partial | Partial | Present |  |
| 62 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present | Present | Present |  |
| 63 | Navigation | Undo (Cmd+Z) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new | Present | Present |  |
| 64 | Navigation | Quick Move: keyboard picker to move a to-do to another list | knowledge-based | Present | TH-quick-move pass (tests-r2b.js:T['TH-quick-move']); G-move pass (tests-ui.js:T['G-move']); TH4-quick-move pass (tests-r4.js:T['TH4-quick-move']); fixes-ui.js Quick Move (M; Alt+Shift+M in the Things preset) |  | new | Partial | Present | Present (fixed) |
| 65 | Structure | Show logged (completed) items inside a project | knowledge-based | Present | TH3-logged pass (tests-r3.js:T['TH3-logged']); ui-base.js show-done toggle ("Show completed (n)") |  | new | new | Present |  |
| 66 | Navigation | Reorder projects and areas in the sidebar by drag | knowledge-based | Present (fixed) | TH4-side-reorder fail in round 4, passes after wave 6 (tests-r4.js:T['TH4-side-reorder']); ui-project.js sidebar drag (nestProject) and Projects page drag (projectsReorder); wave6-ui.js sidebar drop zones; W6U-07 (wave6-ui.smoke.js) | **Wave 6:** dropping a project on the top or bottom edge of another in the sidebar reorders it (a line shows where); the middle of a project, or holding Alt, nests it as a sub-project (dashed outline labelled "Make sub-project"); kept after reload. Was: Dropping a project on another in the sidebar nests it as a sub-project instead of reordering; reordering works on the Projects page and the sidebar follows (kept after reload). | new | new | new | Present (fixed)

### Test observations (round 4)

| Test | File | Result | Observed |
|---|---|---|---|
| G-inbox | tests-ui.js | pass | status=inbox shown=1 |
| H-today | tests-ui2.js | pass | When=today shown=true; deadline today shown=true; later When hidden=true |
| TH-evening | tests-r2b.js | pass | Today groups=["Overdue1Reschedule Book a dentist check-","Today Mon, Nov 161 Water the plantsToday","Planned for today2 Morning runPlanned To","This Evening1 Call grandmaPlanned Today "]; last group="This Evening1 Call grandmaPlanned Today Actions"; Alt+E on "Read a novel" → evening=2026-11-16; last group after="This Evening2 Call grandmaPlanned Today Actions Read a novelPlanned To" |
| TH4-evening-cmd | tests-r4.js | pass | Things keys: highlighted "Read a novel", Ctrl+E → evening=2026-11-16; "Cook dinner" Cmd(Meta)+E → evening=2026-11-16; last Today group="This Evening 2 Read a novel Planned Today Actions Cook dinner Planned Today Acti" |
| H-upcoming | tests-ui2.js | pass | Upcoming: planned=true deadline=true deferred(start)=true; Focus Upcoming has deferred=true |
| TH-upcoming-repeat | tests-r2b.js | pass | Upcoming 21 days: ["R:Tomorrow Tue, Nov 172","G:Nov 24 Tue, Nov 240","G:Dec 1 Tue, Dec 11"]; tasks in store=1 (ghosts are not real tasks) |
| H-cal-events | tests-ui2.js | pass | ICS-style overlay event in Today=true; all-day event in Upcoming=true (overlay injected the way platform.js ICS feeds register) |
| TH-ics-events | tests-r3.js | pass | .ics file in Settings → Calendar (local page): Today shows Team call=true (not Dentist=true); Upcoming shows Dentist visit=true; stored as tasks=false; checkable=0; kept after reload=true |
| G4-ics-first | tests-r4.js | pass | fresh profile without examples: first .ics import → Today shows Team call=true; Upcoming shows Dentist visit=true (no reload) |
| H-anytime | tests-ui2.js | pass | available=true; deferred hidden=true; someday hidden=true |
| H-someday | tests-ui2.js | pass | status=someday; listed=1; not in Anytime=true |
| G-logbook | tests-ui.js | pass | completed item listed under a date group=true |
| G-trash | tests-ui.js | pass | listed in trash=1; restored=true |
| TH-badge | tests-r3.js | pass | PWA: badge after a minute=3 (Today rows=3); options=["today","today-inbox","inbox","overdue","duesoon","flagged","off"]; Inbox → 5 (inbox open=5); Off → clear |
| G-areas | tests-ui.js | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 218<223; projects page groups by area=true |
| H-progress | tests-ui2.js | pass | projects page progress marker=true: ⋮⋮ Refresh the kitchen Choose a paint colour 1/5  |
| G-sections | tests-ui.js | pass | section=["Prep"]; heading + task shown=true |
| TH-heading-actions | tests-r3.js | pass | archive heading → sections ["Utilities"], to-do status archived, in Logbook=true; convert heading → {"np":true,"c":true,"d":true,"left":[]} |
| H-project-notes | tests-ui2.js | pass | notes saved=Budget **2k**; shown on project page=true |
| H-project-deadline | tests-ui2.js | pass | due=2026-11-30; shown=true |
| TH-project-when | tests-r2b.js | pass | project starts 12-01: before {"today":0,"anytime":0,"next":0}; Upcoming group="Dec 1 Tue, Dec 12"; on 12-01 {"today":0,"anytime":1,"next":1} |
| H-project-when | tests-ui2.js | pass | project start 2026-12-01: task in Anytime/Next=0; in Focus=0 |
| G-held-project | tests-ui2.js | pass | someday project task in Next=0; on-hold in Next=0; in Focus=0; still in project=true |
| G-project-complete | tests-ui2.js | pass | {"a":"archived","ta":"done","b":"archived","bc":true,"tb":"archived"}; Logbook completed projects lists it=true |
| H-to-project | tests-r2.js | pass | dialog "Turn checklist items into project tasks" (default off) → project tasks=["Invite friends:next","Buy cake:done"] |
| TH4-to-project | tests-r4.js | pass | Things keys: "Turn checklist items into project tasks" checked by default=true; accept → project tasks=["Invite friends","Buy cake"]; default keys: checked=false |
| G-markdown | tests-ui.js | pass | preview html=<h3>Plan</h3><ul><li><strong>window</strong> seat</li><li><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></li></ul> |
| G-checklist | tests-ui.js | pass | [["Passport",true],["Charger",false]] |
| TH-paste | tests-r2b.js | pass | steps after Ctrl+V of 3 lines=["Milk","Eggs","Bread✓"] |
| H-paste-checklist | tests-ui2.js | pass | steps after pasting 3 lines=["Milk","Eggs","Bread"] |
| TH-when | tests-r2b.js | pass | When buttons=["today","evening","tomorrow","anytime","someday"]; planned=2026-11-19; before the day {"anytime":0,"next":1,"today":0,"upcoming":1}; start-dated in Upcoming=1; Someday button → status=someday; in Today on the day=1 |
| H-when | tests-ui2.js | pass | planned=2026-11-19; in Upcoming=1; in Today before=0; in Today on the day=1 |
| H-deadline | tests-ui2.js | pass | row shows deadline: "Report due Friday Planned Tomorrow Actions"; overdue grouping=Overdue2Reschedule \|true |
| G-multi-reminders | tests-ui.js | pass | reminders=2; alert fired at 10:05=true |
| G-tags | tests-r2.js | pass | tags=travel,work; default-mode search #travel finds it=true; TickTick-mode search #travel finds it=true (observation) |
| TH-area-tags | tests-r3.js | pass | area tags=["wellbeing"]; #wellbeing page lists project to-do=true; project tag #fitness page lists it=true; tag bar #wellbeing on Next → ["Buy shoes"] |
| G-nested-tags | tests-r2.js | pass | #work matches child work/meetings=true; parent=true; other excluded=true |
| TH-tagkeys | tests-r2b.js | pass | tagKeys={"errand":"e"}; ' + e filters Next: errand=1 other=0; " + e on highlighted "Write memo" → tags=["errand"] |
| TH-tagbar | tests-r2b.js | pass | tag bar filter per list: {"today":true,"inbox":true,"upcoming":true,"project-mwj3e4rblhuhk":true,"anytime":true} |
| H-tag-filter | tests-ui2.js | pass | Next tag filter works=true; filter button on Today=false |
| G-repeat-rules | tests-ui.js | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| G-repeat-fluid | tests-ui.js | pass | completed 11-16, due 11-01 weekly fluid → 2026-11-23; quick add "after completion" → {"freq":"month","interval":1,"strategy":"fluid","ends":{"type":"never"}} |
| TH-project-repeat | tests-r2b.js | pass | rule={"freq":"week","interval":1,"strategy":"strict","ends":{"type":"never"}}; completed project status=archived; next copy={"status":"active","due":"2026-11-27","rec":true,"tasks":["Pay rent:next:2026-11-25","Pay power:next:"]} |
| G-duplicate | tests-ui.js | pass | copies found=2 |
| G-move | tests-ui.js | pass | projectId set from drawer=true |
| G-cancel | tests-ui.js | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-drag-order | tests-ui.js | pass | before=["One","Two","Three"] after drag=["Three","One","Two"] |
| TH-insert | tests-r3.js | pass | Add task above "Three" → ["One","Two","Two and a half","Three"]; draggable + button=1 |
| TH4-magic-plus | tests-r4.js | pass | drag + onto the top edge of "Three" (drop line shown=1) → input=1 → order ["One","Two","Two and a half","Three"]; after reload ["One","Two","Two and a half","Three"]; drag to the left edge above "Two" (line=1) → heading input=1 → heading made=true, to-dos under it=["Two","Three","Two and a half"]; click + → focus=qa |
| TH-nl-when | tests-r2b.js | pass | "tomorrow" → planned=2026-11-17; "next fri 3pm" → due=2026-11-20T15:00; "in 3 days" → start=2026-11-19 |
| TH4-when-typed | tests-r4.js | pass | field inside the When section=true; "fri" → planned 2026-11-20; "in 3 days" → 2026-11-19; "this evening" → planned 2026-11-16 evening 2026-11-16; "someday" → status someday |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| H-type-travel | tests-ui2.js | pass | typed "kitch" with no field focused + Enter → project-mwj3e4u93rqnl (Refresh the kitchen) |
| G-search | tests-ui.js | pass | search="cabinet" rows=4 |
| H-palette | tests-ui2.js | pass | palette results include task=true; Enter opened "Paint the cabinet doors" |
| H-keys-things | tests-ui2.js | pass | jumps={"Alt+2":true,"Alt+3":true,"Alt+4":true,"Alt+5":true,"Alt+6":true,"Alt+1":true}; Alt+T → planned=2026-11-16; Space focuses qa |
| G-multiselect | tests-ui.js | pass | selected=2; bulk status → ["someday","someday"] |
| G-zen | tests-ui2.js | pass | zen class + sidebar display=none |
| H-drag-sidebar | tests-ui2.js | pass | row dragged onto a sidebar project → moved=true; context drop=true; Today/Someday are not drop targets (dropTasks handles kinds project and context only) |
| TH-drag-today | tests-r2b.js | pass | drops: {"someday":{"status":"someday","myDay":null},"today":{"status":"next","planned":"2026-11-16","myDay":null}}; status drop targets=["inbox","next","waiting","someday","reference","history","myday","important","today","tomorrow","upcoming","calendar"] |
| G-url-add | tests-ui2.js | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |
| TH-url-update | tests-r3.js | pass | token made in Settings=true; update without token → "URL target"; with token → "Renamed" planned=2026-11-17 tags=["errand"]; show?id=upcoming → upcoming; json → {"secs":["Packing"],"tasks":["Pack charger"]} |
| S-sync | tests-server.js | pass | two devices pushed → server has 2 tasks; later edit wins on pull: "From phone edited" |
| S-sync-pwa | tests-server.js | pass | server now has PWA task=true; PWA pulled other device's task=true;  |
| G-dark | tests-ui2.js | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| TH-reminders-import | tests-r3.js | pass | preview: "Import from Apple Reminders reminders-mine.ics · Check the preview. Nothing is added until"; imported: {"proj":"Groceries","due":"2026-11-19","prio":3,"notes":"The barista one","rem":1,"rep":"week","done":"done"} |
| TH-logbook-delay | tests-r3.js | pass | Settings → Logbook = Daily: completed row stays in Next=true (heading mentions Logbook=true); next morning gone=true; in Logbook=true |
| G-phone | tests-ui2.js | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |
| G-undo | tests-r2b.js | pass | complete → done; Ctrl+Z → next; trash then Ctrl+Z → deletedAt=null |
| TH-quick-move | tests-r2b.js | pass | highlighted "Move with keys", pressed m → "Move 1 task to… Inbox Today Next action Waiting for Someday / Maybe Reference Launch the club newsletter Refresh the kit"; projectId match=true |
| TH4-quick-move | tests-r4.js | pass | Things keys: highlighted "Move with keys", Ctrl+Shift+M → "Move 1 task to… Inbox Today Next action Waiting for Someday "; typed kitchen + Enter → moved=true |
| TH3-logged | tests-r3.js | pass | project view: completed to-do hidden by default=true; show-completed control=1; shown after toggling=true |
| TH4-side-reorder | tests-r4.js | fail | sidebar before=["Alpha side","Omega side"]; dragged Omega onto the top of Alpha in the sidebar → ["Alpha side","Omega side"] (nested as sub-project=true); Projects page drag (rows=1) → sidebar ["Omega side","Alpha side"], after reload ["Omega side","Alpha side"] (Omega first=true) |
| G4-nap | tests-r4.js | pass | UI completion on the project page → prompt "What's the next action for Prompt proj? This proje"; API completion then switch to Summary → modal after 3 s="" |
| G4-sweep | tests-r4.js | pass | routes with horizontal scroll at 400px dark: []; Add focus record dialog width 400/400; Magic Plus over the quick-add bar on: []; body bg=rgb(17, 22, 19) |
| G3-sweep | tests-r3.js | pass | routes with horizontal page scroll at 400px: []; dark body background=rgb(17, 22, 19) |
