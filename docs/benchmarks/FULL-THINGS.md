# Trellis vs Things 3 — full benchmark, round 5

- **Tool:** Things 3
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-17
- **Trellis commit:** `c5b1d82` (branch feat/sync-and-native)
- **Auditor:** independent, round 5. Previous reports: `fullbench/round1/` … `round4/FULL-THINGS.md`. Builder claims new since round 4 (wave 6 "Present (fixed)" / "Partial (improved)" / "Fixed (wave 6)" notes at c5b1d82 in `docs/benchmarks/FULL-THINGS.md`) treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test unless noted; later files override earlier tests of the same id: tests-ui → tests-ui2 → tests-server → tests-r2 → tests-r2b → tests-r3 → tests-r4 → **tests-r5**). App under test: a frozen `git archive` copy of c5b1d82 (`frozen/`; PWA rebuilt from it with `scripts/build-web.js pwa`). All 234 round-1–4 tests re-run (four chunks, `chunks.js`), plus 15 new round-5 tests (K5-, TH5-, OF5-, G5-). Server tests start the real `server/` (K5-ics-proxy: real sync server + a local feed server without CORS headers; the feed host is allowed through the operator setting `TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS=localhost`, everything else goes through the normal SSRF checks); OF5-badge-soon uses the PWA with `navigator.setAppBadge` captured. Results: `results-r5.json` (full run: 248 pass / 1 fail; the failure backs a Missing row). 78 tests cited here: 78 pass, 0 fail. Any page error fails a test.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 62 | 36 | 15 | 7 | 2 | 1 | 1 | 60 | 60.0% | 72.5% |
| Round 2 | 64 | 46 | 10 | 4 | 2 | 1 | 1 | 62 | 74.2% | 82.3% |
| Round 3 (d297ac0) | 65 | 55 | 5 | 1 | 2 | 1 | 1 | 63 | 87.3% | 91.3% |
| Round 4 (d4d5aea) | 66 | 57 | 4 | 1 | 2 | 1 | 1 | 64 | 89.1% | 92.2% |
| **Round 5 (c5b1d82)** | 67 | 59 | 3 | 1 | 2 | 1 | 1 | 65 | **90.8%** | **93.1%** |
| Round 5, round-4 rows only | 66 | 58 | 3 | 1 | 2 | 1 | 1 | 64 | 90.6% | 93.0% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 5)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Lists | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Structure | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| To-dos | 18 | 17 | 0 | 0 | 1 | 0 | 0 | 94.4% | 94.4% |
| Capture | 6 | 4 | 0 | 1 | 0 | 0 | 1 | 80.0% | 80.0% |
| Navigation | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Automation | 4 | 1 | 2 | 0 | 1 | 0 | 0 | 25.0% | 50.0% |
| Platform | 7 | 5 | 1 | 0 | 0 | 1 | 0 | 83.3% | 91.7% |

## Checklist completeness

Re-checked against the product's personal-use features.

- **Added in round 5 (1):** #67 Reorder checklist items by drag (Present).
- **Added in rounds 2–4:** #63, #64, #65, #66.
- **Removed:** none.

## Changed vs round 4

| # | Feature | Round 4 | Round 5 | Reason (round-5 test) |
|---|---|---|---|---|
| 66 | Reorder projects and areas in the sidebar by drag | Partial | Present | Dropping on the top / bottom edge of a project reorders it (kept after reload); dropping on the middle still nests it as a sub-project. (TH4-side-reorder, TH5-side-reorder) |

1 rows changed status (1 up to Present, 0 up to Partial); 1 rows added. No row went down. Status unchanged but evidence or gap changed: #6 (Round-4 caveat (no-CORS feeds) fixed when a sync server is configured (real server run).); #41 (Round-4 caveat fixed: Alt+Shift+N inserts a heading above the highlighted to-do (inline field) or, with nothing highlighted, at the end of the project through a dialog.).

## Builder claims (new since round 4)

3 rows carry a new wave-6 claim in docs/benchmarks/FULL-THINGS.md (status claims and "Fixed (wave 6)" notes on Present rows' caveats). Confirmed by my own tests: **3**; not confirmed: **0**.

| # | Feature | Builder claim | My status | Test |
|---|---|---|---|---|
| 6 | Calendar events shown read-only in Today and Upcoming | Present (fixed) | Present | H-cal-events, TH-ics-events, G4-ics-first, K5-ics-proxy |
| 41 | Magic Plus: drag + to insert a to-do or heading anywhere | Present (fixed) | Present | TH-insert, TH4-magic-plus, TH5-heading-key |
| 66 | Reorder projects and areas in the sidebar by drag | Present (fixed) | Present | TH4-side-reorder, TH5-side-reorder |

## Builder claims not confirmed

None: every new claim held up in my own tests (Partial (improved) claims stay Partial).

## Prioritised remaining gaps

S ≤ 1 day, M ≤ 1 week, L > 1 week. Rows still Partial / Missing first, then caveats on Present rows.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | Quick Entry with Autofill (link / title from the frontmost app) in the desktop shell | Missing | M |
| 2 | Shortcuts actions and Siri intents in the native apps | Partial | L |
| 3 | Watch / Vision apps (widgets N/A on the web) | Partial | L |
| 4 | Repeating template you edit for future instances (edits go to the live instance) | Different by design | M |
| 5 | AppleScript (REST API / MCP instead) | Different by design | L |
| 6 | Calendar URL feeds without CORS still need a sync server or the desktop shell in the plain web build | Present | M |
| 7 | New heading key is Alt+Shift+N (Cmd+Shift+N is reserved by browsers) | Present | S |
| 8 | Ctrl+Shift+M may be taken by the browser profile menu on some systems (Alt+Shift+M / M still work) | Present | S |
| 9 | Convert to project: checklist default follows the key preset (on with the Things keys); wave 7 says so in the dialog with a link to the setting (W7U-11) | Present | S |
| 10 | Sidebar drag: nesting now needs a short hover (0.6 s) on a project's middle, or Alt; a quick drop reorders (wave 7, W7U-11) | Present | S |

## Round-4 bugs, regressions and other findings

- **Round-4 bug lists:** my round-4 reports listed no open bugs (both round-3 bugs were fixed then). Re-checked: G4-ics-first and G4-nap still pass.
- **Workspace credential leak (round-4 Mindwtr audit, fix 7d67c22): fixed.** With a second workspace set to its own sync target, it starts with no sync-server address/token, its own server is used by the calendar fetch fallback, and switching back to Personal finds Personal's token untouched (G5-ws-leak).
- **Bug (new, OmniFocus #60):** a plug-in shared through sync runs on the second device once allowed, but the commands it registers cannot be run there: the run buttons are drawn only for the device's own plug-ins (org-extra.js settings list uses `s.list`, not the shared ones) and plug-in commands are not in the command palette (OF5-plugin-share).
- Minor: the calendar schedule (agenda) view shows a holiday only on a day that already lists items, so Christmas is missing there when nothing is planned that day (K5-holidays).
- Markdown in task names (wave 6, on by default): `2*3*4`, `file_name_v2 and my_var` stay as typed; `**milk**` renders bold; a `[docs](https://…)` link opens a new tab without opening the row; raw HTML in a title stays text; the detail field keeps the raw Markdown (G5-md-titles). Not a bug; TickTick and Things show task names as plain text.
- **No regressions:** all 234 round-1–4 tests pass on c5b1d82 (round 4: 232 / 2; the two round-4 failures — holidays in the calendar, sidebar reorder — now pass).
- Layout: at 400 px in dark mode, Calendar (month / week / schedule with holidays and lunar dates), Settings → Calendar / Appearance / Integrations, Summary, Today and Forecast have no horizontal page scroll; the Quick Open dialog fits (324 px wide); no page errors (G5-sweep). G4-sweep and G3-sweep also pass.
- Audit note: tests ran against a frozen `git archive` copy of c5b1d82 (`ticktick-things-of/frozen/`, PWA rebuilt from it) so translation-only commits during the audit could not change behaviour.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (round 5) | Evidence (test id → result; file:test) | Gap note | Round 1 | Round 2 | Round 3 | Round 4 | New builder claim |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Lists | Inbox for unsorted to-dos | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present | Present | Present | Present |  |
| 2 | Lists | Today: to-dos whose When is today plus deadlines due, in one list | knowledge-based | Present | H-today pass (tests-ui2.js:T['H-today']); task.planned → Today "Planned for today"; due today/overdue in Today |  | Present | Present | Present | Present |  |
| 3 | Lists | This Evening: a manual bucket at the bottom of Today | knowledge-based | Present | TH-evening pass (tests-r2b.js:T['TH-evening']); TH4-evening-cmd pass (tests-r4.js:T['TH4-evening-cmd']); ui-plan.js setEvening / This Evening group at the bottom of Today; Things preset Alt+E |  | Partial | Present | Present | Present |  |
| 4 | Lists | Upcoming: future to-dos by day, then by month | knowledge-based | Present | H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-base.js BODY.upcoming | No month roll-up past the range. | Present | Present | Present | Present |  |
| 5 | Lists | Upcoming shows future repeats of repeating to-dos | knowledge-based | Present | TH-upcoming-repeat pass (tests-r2b.js:T['TH-upcoming-repeat']); ui-plan.js upcomingRepeats ghost rows |  | Partial | Present | Present | Present |  |
| 6 | Lists | Calendar events shown read-only in Today and Upcoming | knowledge-based | Present | H-cal-events pass (tests-ui2.js:T['H-cal-events']); TH-ics-events pass (tests-r3.js:T['TH-ics-events']); G4-ics-first pass (tests-r4.js:T['G4-ics-first']); K5-ics-proxy pass (tests-r5.js:T['K5-ics-proxy']); views-extra.js iCal subscriptions / .ics import (Settings → Calendar) | Feeds whose host sends no CORS headers now load through the user's Trellis Sync server (tested with the real server) or the desktop shell (not testable here). Without either, such a feed still cannot load in the plain web build (.ics file import works). | Partial | Partial | Partial | Present | Present (fixed) |
| 7 | Lists | Anytime: everything available now | knowledge-based | Present | H-anytime pass (tests-ui2.js:T['H-anytime']); ui-base.js BODY.next |  | Present | Present | Present | Present |  |
| 8 | Lists | Someday: parked to-dos | knowledge-based | Present | H-someday pass (tests-ui2.js:T['H-someday']); status someday |  | Present | Present | Present | Present |  |
| 9 | Lists | Logbook: completed and cancelled items by date | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js BODY.history |  | Present | Present | Present | Present |  |
| 10 | Lists | Trash | knowledge-based | Present | G-trash pass (tests-ui.js:T['G-trash']); ui-views.js trash |  | Present | Present | Present | Present |  |
| 11 | Lists | Today count badge on the app icon | knowledge-based | Present | TH-badge pass (tests-r3.js:T['TH-badge']); views-extra.js updateBadge (navigator.setAppBadge) + Settings → Appearance → App icon badge |  | Partial | Partial | Present | Present |  |
| 12 | Structure | Areas holding projects and to-dos | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + areaId |  | Present | Present | Present | Present |  |
| 13 | Structure | Projects with a progress pie | knowledge-based | Present | H-progress pass (tests-ui2.js:T['H-progress']); ui-project.js projects page n/m and project header % done |  | Present | Present | Present | Present |  |
| 14 | Structure | Headings inside projects | knowledge-based | Present | G-sections pass (tests-ui.js:T['G-sections']); project sections |  | Present | Present | Present | Present |  |
| 15 | Structure | Heading actions: archive heading, convert heading to project | knowledge-based | Present | TH-heading-actions pass (tests-r3.js:T['TH-heading-actions']); fixes-ui.js pj-sec-archive / pj-sec-to-proj |  | Missing | Missing | Present | Present |  |
| 16 | Structure | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present | Present | Present | Present |  |
| 17 | Structure | Project deadline | knowledge-based | Present | H-project-deadline pass (tests-ui2.js:T['H-project-deadline']); project.due |  | Present | Present | Present | Present |  |
| 18 | Structure | Project When date; later projects stay out of Today/Anytime until then | knowledge-based | Present | TH-project-when pass (tests-r2b.js:T['TH-project-when']); H-project-when pass (tests-ui2.js:T['H-project-when']); Engine.laterMap .deferred / projectDeferredUntil |  | Partial | Present | Present | Present |  |
| 19 | Structure | Someday projects hide their to-dos from Anytime | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); Engine.isHeld |  | Present | Present | Present | Present |  |
| 20 | Structure | Complete or cancel a project (remaining to-dos follow) | knowledge-based | Present | G-project-complete pass (tests-ui2.js:T['G-project-complete']); core.js completeProject / cancelProject |  | Present | Present | Present | Present |  |
| 21 | Structure | Convert a to-do into a project | knowledge-based | Present | H-to-project pass (tests-r2.js:T['H-to-project']); TH4-to-project pass (tests-r4.js:T['TH4-to-project']); mindwtr-gaps.js d-to-project dialog (expand checklist) | Default Mindwtr keys keep the box unchecked (setting can make it always on). | Present | Present | Present | Present |  |
| 22 | To-dos | Notes with Markdown formatting | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); parity.js markdown |  | Present | Present | Present | Present |  |
| 23 | To-dos | Checklists inside a to-do | knowledge-based | Present | G-checklist pass (tests-ui.js:T['G-checklist']); task.steps |  | Present | Present | Present | Present |  |
| 24 | To-dos | Paste several lines into a checklist to make several items | knowledge-based | Present | TH-paste pass (tests-r2b.js:T['TH-paste']); H-paste-checklist pass (tests-ui2.js:T['H-paste-checklist']); mindwtr-gaps.js / ui-plan.js paste handler on #d-newstep |  | Missing | Present | Present | Present |  |
| 25 | To-dos | When date: the day you plan to do it | knowledge-based | Present | TH-when pass (tests-r2b.js:T['TH-when']); H-when pass (tests-ui2.js:T['H-when']); H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-plan.js When control (Today / This Evening / Tomorrow / Anytime / Someday / date) → planned |  | Partial | Present | Present | Present |  |
| 26 | To-dos | Deadline separate from When, with days-left indicator | knowledge-based | Present | H-deadline pass (tests-ui2.js:T['H-deadline']); task.due vs task.planned |  | Present | Present | Present | Present |  |
| 27 | To-dos | Reminder at a time on the When date | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); reminders.js abs/rel |  | Present | Present | Present | Present |  |
| 28 | To-dos | Tags on to-dos, projects and areas | knowledge-based | Present | G-tags pass (tests-r2.js:T['G-tags']); TH-area-tags pass (tests-r3.js:T['TH-area-tags']); org-extra.js area.tags + effectiveTags |  | Partial | Partial | Present | Present |  |
| 29 | To-dos | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); parse.js hier() |  | Present | Present | Present | Present |  |
| 30 | To-dos | Tag keyboard shortcuts (assign a key to a tag) | knowledge-based | Present | TH-tagkeys pass (tests-r2b.js:T['TH-tagkeys']); ui-plan.js settings.tagKeys; ' + key filters, " + key tags |  | Missing | Present | Present | Present |  |
| 31 | To-dos | Filter any list by tag | knowledge-based | Present | TH-tagbar pass (tests-r2b.js:T['TH-tagbar']); H-tag-filter pass (tests-ui2.js:T['H-tag-filter']); ui-plan.js tag filter bar (AFTER hook on every list) |  | Partial | Present | Present | Present |  |
| 32 | To-dos | Repeating to-dos: fixed schedule or after completion | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); G-repeat-fluid pass (tests-ui.js:T['G-repeat-fluid']); recur.js |  | Present | Present | Present | Present |  |
| 33 | To-dos | Repeating template you edit for future instances | knowledge-based | Different by design | next occurrence spawned on completion | Edits go to the live instance; no separate template object. | Different by design | Different by design | Different by design | Different by design |  |
| 34 | To-dos | Repeating projects | knowledge-based | Present | TH-project-repeat pass (tests-r2b.js:T['TH-project-repeat']); ui-plan.js project Repeat field + repeatProject on completeProject |  | Missing | Present | Present | Present |  |
| 35 | To-dos | Duplicate | knowledge-based | Present | G-duplicate pass (tests-ui.js:T['G-duplicate']); d-dup |  | Present | Present | Present | Present |  |
| 36 | To-dos | Move to another project or area | knowledge-based | Present | G-move pass (tests-ui.js:T['G-move']); drawer project/area fields |  | Present | Present | Present | Present |  |
| 37 | To-dos | Cancel a to-do (kept in Logbook as cancelled) | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); core.js cancelTask |  | Present | Present | Present | Present |  |
| 38 | To-dos | Drag to reorder to-dos in Today and in projects | knowledge-based | Present | G-drag-order pass (tests-ui.js:T['G-drag-order']); project list drag order |  | Present | Present | Present | Present |  |
| 39 | Capture | Quick Entry: a system-wide capture window | knowledge-based | Native — not testable here | desktop/src-tauri/src/lib.rs global shortcut + capture window |  | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here |  |
| 40 | Capture | Quick Entry with Autofill (grabs link/title from the frontmost app) | knowledge-based | Missing | desktop/src-tauri/src/lib.rs capture window has no autofill |  | Missing | Missing | Missing | Missing |  |
| 41 | Capture | Magic Plus: drag + to insert a to-do or heading anywhere | knowledge-based | Present | TH-insert pass (tests-r3.js:T['TH-insert']); TH4-magic-plus pass (tests-r4.js:T['TH4-magic-plus']); TH5-heading-key pass (tests-r5.js:T['TH5-heading-key']); wave5-ui.js §8a floating + (magic-plus): click, drag between rows, drag to the left edge for a heading |  | Missing | Missing | Partial | Present | Present (fixed) |
| 42 | Capture | Type natural language in the When field ("tomorrow") | knowledge-based | Present | TH-nl-when pass (tests-r2b.js:T['TH-nl-when']); TH4-when-typed pass (tests-r4.js:T['TH4-when-typed']); ui-todo-tt.js "Type a date" field in the details (sets planned, due or start) |  | Partial | Present | Present | Present |  |
| 43 | Capture | Mail to Things (personal address) | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present | Present | Present | Present |  |
| 44 | Capture | Share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share intent |  | Present | Present | Present | Present |  |
| 45 | Navigation | Type Travel: start typing anywhere to jump to a list or to-do | knowledge-based | Present | H-type-travel pass (tests-ui2.js:T['H-type-travel']); keys.js Things preset letters → palette | Needs the Things keyboard preset. | Present | Present | Present | Present |  |
| 46 | Navigation | Quick Find search across to-dos, lists, tags | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); H-palette pass (tests-ui2.js:T['H-palette']); search + palette |  | Present | Present | Present | Present |  |
| 47 | Navigation | Rich keyboard control (arrows, Space for new, schedule keys) | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); TH5-heading-key pass (tests-r5.js:T['TH5-heading-key']); keys.js Things preset |  | Present | Present | Present | Present |  |
| 48 | Navigation | Keyboard jump to Inbox/Today/Upcoming/Anytime/Someday/Logbook | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Alt+1…6 (Cmd+1…6 in Things) |  | Present | Present | Present | Present |  |
| 49 | Navigation | Multi-select and drag several items | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); ui-interact.js bulk bar |  | Present | Present | Present | Present |  |
| 50 | Navigation | Slim mode (hide sidebar) | knowledge-based | Present | G-zen pass (tests-ui2.js:T['G-zen']); main.js zen |  | Present | Present | Present | Present |  |
| 51 | Navigation | Drag to-dos onto sidebar lists (Today, Someday, a project) to move or schedule | knowledge-based | Present | H-drag-sidebar pass (tests-ui2.js:T['H-drag-sidebar']); TH-drag-today pass (tests-r2b.js:T['TH-drag-today']); fixes-ui.js STATUS_DROP today / tomorrow / upcoming / calendar |  | Partial | Partial | Present | Present |  |
| 52 | Automation | URL scheme (things:///add, update, show, json) | knowledge-based | Present | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update pass (tests-r3.js:T['TH-url-update']); fixes-ui.js trellis://update (auth token from Settings), show, json; platform.js / ?link= | trellis:// instead of things:///; update needs the URL token (as Things' auth-token). | Partial | Partial | Present | Present |  |
| 53 | Automation | Shortcuts actions | knowledge-based | Partial | Shortcuts via URL only | URL scheme covers add / update / show / json now, but there are no Shortcuts actions. | Partial | Partial | Partial | Partial |  |
| 54 | Automation | AppleScript | knowledge-based | Different by design | server REST API / MCP |  | Different by design | Different by design | Different by design | Different by design |  |
| 55 | Automation | Siri | knowledge-based | Partial | Shortcut + URL | No Siri intents. | Partial | Partial | Partial | Partial |  |
| 56 | Platform | Cloud sync between devices | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js + server /v1/data |  | Present | Present | Present | Present |  |
| 57 | Platform | Mac, iPhone, iPad, Watch, Vision apps | knowledge-based | Partial | Tauri + Capacitor + PWA | No watch / visionOS. | Partial | Partial | Partial | Partial |  |
| 58 | Platform | Widgets | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 59 | Platform | Dark mode | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present | Present | Present | Present |  |
| 60 | Platform | Import from Apple Reminders | knowledge-based | Present | TH-reminders-import pass (tests-r3.js:T['TH-reminders-import']); io-extra.js Importers.ics / remindersCSV, Settings → Data → Import from Apple Reminders | From a Reminders .ics / CSV export (no direct iCloud access in a web page). | Missing | Missing | Present | Present |  |
| 61 | Platform | Logbook timing: move completed items immediately or daily | knowledge-based | Present | TH-logbook-delay pass (tests-r3.js:T['TH-logbook-delay']); views-extra.js settings.logbookMove (Immediately / Daily / Manually) |  | Partial | Partial | Present | Present |  |
| 62 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present | Present | Present | Present |  |
| 63 | Navigation | Undo (Cmd+Z) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new | Present | Present | Present |  |
| 64 | Navigation | Quick Move: keyboard picker to move a to-do to another list | knowledge-based | Present | TH-quick-move pass (tests-r2b.js:T['TH-quick-move']); G-move pass (tests-ui.js:T['G-move']); TH4-quick-move pass (tests-r4.js:T['TH4-quick-move']); fixes-ui.js Quick Move (M; Alt+Shift+M in the Things preset) |  | new | Partial | Present | Present |  |
| 65 | Structure | Show logged (completed) items inside a project | knowledge-based | Present | TH3-logged pass (tests-r3.js:T['TH3-logged']); ui-base.js show-done toggle ("Show completed (n)") |  | new | new | Present | Present |  |
| 66 | Navigation | Reorder projects and areas in the sidebar by drag | knowledge-based | Present | TH4-side-reorder pass (tests-r4.js:T['TH4-side-reorder']); TH5-side-reorder pass (tests-r5.js:T['TH5-side-reorder']); wave6-ui.js §7 sidebar drop zones (top / bottom 30 % reorder, middle or Alt nests), ui-project.js Projects page drag; W7U-11 (test/wave7-ui.smoke.js) | Things' Cmd-drag conventions differ: here the middle of a row (or Alt) makes a sub-project. Wave 7: the middle nests only after a 0.6 s hover (the row shows the reorder line and "Hold to make a sub-project" meanwhile, then the dashed outline) or with Alt; a quick drop reorders, so accidental nesting is gone. Note: TH5-side-reorder's quick middle drop now reorders (by design) (W7U-11). | new | new | new | Partial | Present (fixed) |
| 67 | To-dos | Reorder checklist items by drag | knowledge-based | Present | TH5-step-reorder pass (tests-r5.js:T['TH5-step-reorder']); wave6-ui.js §1 step grip (pointer drag, Alt+↑/↓ in a step field), W6U.moveStep |  | new | new | new | new |  |

### Test observations (round 5)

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
| K5-ics-proxy | tests-r5.js | pass | feed with no CORS → via={"mwj3e5zvj8x33":"server"}; feed row="Work cal http://localhost:42897/… 1 event Refresh Remove"; Upcoming shows Board meeting=true; 127.0.0.1 feed row="Private http://127.0.0.1:42897/… Your Trellis Sync server couldn't fetch the calendar: that address is on a private network Refresh Remove"; HTML page row="Html http://localhost:42897/… Your Trellis Sync server couldn't fetch the calendar: that address did not return a calendar (.ics) Refresh Remove"; API no token=401, file://=400, 169.254.169.254=403; feed server hits=5 |
| H-anytime | tests-ui2.js | pass | available=true; deferred hidden=true; someday hidden=true |
| H-someday | tests-ui2.js | pass | status=someday; listed=1; not in Anytime=true |
| G-logbook | tests-ui.js | pass | completed item listed under a date group=true |
| G-trash | tests-ui.js | pass | listed in trash=1; restored=true |
| TH-badge | tests-r3.js | pass | PWA: badge after a minute=3 (Today rows=3); options=["today","today-inbox","inbox","overdue","duesoon","flagged","off"]; Inbox → 5 (inbox open=5); Off → clear |
| G-areas | tests-ui.js | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 226<231; projects page groups by area=true |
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
| TH-tagbar | tests-r2b.js | pass | tag bar filter per list: {"today":true,"inbox":true,"upcoming":true,"project-mwj3e4rrfowdj":true,"anytime":true} |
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
| TH5-heading-key | tests-r5.js | pass | highlighted "Choose a paint colour"; Alt+Shift+N → inline field (w5u-hd-ins); typed "Paint" → sections 3→4, to-dos under Paint=["Choose a paint colour"]; headings shown ["⋮⋮\nPlan\n1\n↑\n↓","⋮⋮\nPaint\n1\n↑\n↓","⋮⋮\nBuy\n2\n↑\n↓","⋮⋮\nPaint\n1\n↑\n↓","No section\n0"]; with nothing highlighted → dialog "New heading Adds a heading at the end of “Refresh the kitche" → sections ["Plan","Paint","Buy","Paint","Finish"] |
| TH-nl-when | tests-r2b.js | pass | "tomorrow" → planned=2026-11-17; "next fri 3pm" → due=2026-11-20T15:00; "in 3 days" → start=2026-11-19 |
| TH4-when-typed | tests-r4.js | pass | field inside the When section=true; "fri" → planned 2026-11-20; "in 3 days" → 2026-11-19; "this evening" → planned 2026-11-16 evening 2026-11-16; "someday" → status someday |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| H-type-travel | tests-ui2.js | pass | typed "kitch" with no field focused + Enter → project-mwj3e56l5jcp3 (Refresh the kitchen) |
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
| TH4-side-reorder | tests-r4.js | pass | sidebar before=["Alpha side","Omega side"]; dragged Omega onto the top of Alpha in the sidebar → ["Omega side","Alpha side"] (nested as sub-project=false); Projects page drag (rows=1) → sidebar ["Omega side","Alpha side"], after reload ["Omega side","Alpha side"] (Omega first=true) |
| TH5-side-reorder | tests-r5.js | pass | start ["Alpha side","Omega side","Zeta side"]; Zeta dropped on Alpha's top edge → ["Zeta side","Alpha side","Omega side"] (nested=false); Alpha dropped on Omega's bottom edge → ["Zeta side","Omega side","Alpha side"]; after reload ["Zeta side","Omega side","Alpha side"]; Omega dropped on Zeta's middle → sub-project of Zeta=true |
| TH5-step-reorder | tests-r5.js | pass | grips=3; drag Snacks onto Passport → ["Snacks","Passport","Charger"]; Alt+Down on the first step → ["Passport","Snacks","Charger"]; after reload ["Passport","Snacks","Charger"] |
| G5-ws-leak | tests-r5.js | pass | Work open=true, sees server {}; after setting Work's own: syncServer()={"base":"https://work.example","token":"tok-work"}; back in Personal: {"url":"https://personal.example","token":"tok-personal"} |
| G5-md-titles | tests-r5.js | pass | rows [{"txt":"Multiply 2*3*4 today Actions","html":""},{"txt":"Rename file_name_v2 and my_var Actions","html":""},{"txt":"Buy milk and eggs Actions","html":"<strong>milk</strong>"},{"txt":"Read docs now Actions","html":"<a href=\"https://example.com/x\" target=\"_blank\" rel=\"noopener noreferrer\" class=\"w6u-tl\" data-act=\"w6u-link\">docs</a>"},{"txt":"Use npm i <b>x</b> Actions","html":"<code>npm i</code>"}]; link count=1, opened new tab=true (url chrome-error://chromewebdata/), drawer opened by link click=false; drawer title raw="Buy **milk** and *eggs*" |
| G5-sweep | tests-r5.js | pass | horizontal overflow px ["calendar:0","settings/calendar:0","settings/appearance:0","settings/integrations:0","summary:0","today:0","forecast:0","cal-month:0","cal-week:0","cal-schedule:0"]; Quick Open box {"w":324,"right":362,"vw":400}; dark body=true; holiday label colour none |
| G4-nap | tests-r4.js | pass | UI completion on the project page → prompt "What's the next action for Prompt proj? This proje"; API completion then switch to Summary → modal after 3 s="" |
| G4-sweep | tests-r4.js | pass | routes with horizontal scroll at 400px dark: []; Add focus record dialog width 400/400; Magic Plus over the quick-add bar on: []; body bg=rgb(17, 22, 19) |
| G3-sweep | tests-r3.js | pass | routes with horizontal page scroll at 400px: []; dark body background=rgb(17, 22, 19) |
