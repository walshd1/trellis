# Trellis vs Things 3 — full benchmark, round 3

- **Tool:** Things 3
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-16
- **Trellis commit:** `d297ac0` (branch feat/sync-and-native)
- **Auditor:** independent, round 3. Previous reports: `fullbench/round1/FULL-THINGS.md`, `fullbench/round2/FULL-THINGS.md`. Builder claims new since round 2 ("Present (fixed)" / "Partial (improved)" in `docs/benchmarks/FULL-THINGS.md`) treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test; later files override earlier tests of the same id: tests-ui → tests-ui2 → tests-server → tests-r2 → tests-r2b → **tests-r3**). Round-3 tests replace the round-2 code probes with UI-driven behaviour tests; server tests start the real `server/`; PWA tests use `dist/web-pwa` rebuilt at this commit; K-record runs its own Chromium with a fake microphone. Fixtures (my own): `fixtures/reminders-mine.ics`, `events-mine.ics`, `garden.taskpaper`. Results: `results.json` (full run: 200 pass / 8 fail; every failure backs a Partial/Missing row). 68 tests cited here: 65 pass, 3 fail. Any page error fails a test.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 62 | 36 | 15 | 7 | 2 | 1 | 1 | 60 | 60.0% | 72.5% |
| Round 2 | 64 | 46 | 10 | 4 | 2 | 1 | 1 | 62 | 74.2% | 82.3% |
| **Round 3 (d297ac0)** | 65 | 55 | 5 | 1 | 2 | 1 | 1 | 63 | **87.3%** | **91.3%** |
| Round 3, round-2 rows only | 64 | 54 | 5 | 1 | 2 | 1 | 1 | 62 | 87.1% | 91.1% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 3)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Lists | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 90.9% | 95.5% |
| Structure | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| To-dos | 17 | 16 | 0 | 0 | 1 | 0 | 0 | 94.1% | 94.1% |
| Capture | 6 | 3 | 1 | 1 | 0 | 0 | 1 | 60.0% | 70.0% |
| Navigation | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Automation | 4 | 1 | 2 | 0 | 1 | 0 | 0 | 25.0% | 50.0% |
| Platform | 7 | 5 | 1 | 0 | 0 | 1 | 0 | 83.3% | 91.7% |

## Checklist completeness

Re-checked against the product's personal-use features.

- **Added in round 3 (1):** #65 Show logged (completed) items inside a project.
- **Added in round 2:** #63 Undo (Cmd+Z); #64 Quick Move: keyboard picker to move a to-do to another list.
- **Removed:** none.

## Changed vs round 2

| # | Feature | Round 2 | Round 3 | Reason (round-3 test) |
|---|---|---|---|---|
| 11 | Today count badge on the app icon | Partial | Present | PWA: badge set to the Today count within a minute; Inbox option gave the Inbox count; Off cleared it. (TH-badge) |
| 15 | Heading actions: archive heading, convert heading to project | Missing | Present | Archive heading removed it and sent its to-dos to History (Archived); Convert to project moved the heading's to-dos into a new project. (TH-heading-actions) |
| 28 | Tags on to-dos, projects and areas | Partial | Present | Area dialog has Tags; area and project tags count for their to-dos on tag pages and in the tag filter bar. (G-tags, TH-area-tags) |
| 41 | Magic Plus: drag + to insert a to-do or heading anywhere | Missing | Partial | Insertion at a position now possible, without the drag gesture. (TH-magic-plus, TH-insert) |
| 51 | Drag to-dos onto sidebar lists (Today, Someday, a project) to move or schedule | Partial | Present | Dropping a to-do on sidebar Today planned it for today; Someday and projects already worked. (H-drag-sidebar, TH-drag-today) |
| 52 | URL scheme (things:///add, update, show, json) | Partial | Present | PWA ?link=: update without token refused, with token renamed / planned / tagged; show?id=upcoming opened Upcoming; json created a project with a heading and a to-do. (G-url-add, TH-url-update) |
| 60 | Import from Apple Reminders | Missing | Present | My own VTODO export: list → project "Groceries", due, priority, alarm, weekly repeat, completed item; preview before import. (TH-reminders-import) |
| 61 | Logbook timing: move completed items immediately or daily | Partial | Present | Daily: a checked to-do stayed in Next under a "moves to the Logbook" heading, was gone the next morning and is in History. (TH-logbook-delay) |
| 64 | Quick Move: keyboard picker to move a to-do to another list | Partial | Present | Highlighted to-do, pressed M, typed "kitchen", Enter → moved to the project. (TH-quick-move, G-move) |

9 rows changed status (8 up to Present, 1 up to Partial); 1 rows added. No row went down. Status unchanged but evidence or gap changed: #6 (Web build now has an event source, but the first import is invisible until reload.).

## Builder claims (new since round 2)

5 rows carry a new claim in docs/benchmarks/FULL-THINGS.md. Confirmed by my own tests: **4**; not confirmed: **1**.

| # | Feature | Builder claim | My status | Test |
|---|---|---|---|---|
| 6 | Calendar events shown read-only in Today and Upcoming | Present (fixed) | Partial | H-cal-events, TH-ics-events |
| 11 | Today count badge on the app icon | Present (fixed) | Present | TH-badge |
| 28 | Tags on to-dos, projects and areas | Present (fixed) | Present | G-tags, TH-area-tags |
| 60 | Import from Apple Reminders | Present (fixed) | Present | TH-reminders-import |
| 61 | Logbook timing: move completed items immediately or daily | Present (fixed) | Present | TH-logbook-delay |

### Builder claims not confirmed

- **#6 Calendar events shown read-only in Today and Upcoming** — claimed Present (fixed), I find **Partial**: Bug: the first .ics file imported shows nothing in Today / Upcoming / Calendar until the page is reloaded (addFeedText runs before the feed is added to settings, so the overlay is never registered); after a reload events show read-only and later imports show at once. URL subscriptions only load from hosts that allow cross-origin requests (Google/iCloud ICS links usually do not).

Rows that improved without a builder claim in this tool's doc (fixed in shared modules): #15 Heading actions: archive heading, convert heading to project → Present; #41 Magic Plus: drag + to insert a to-do or heading anywhere → Partial; #51 Drag to-dos onto sidebar lists (Today, Someday, a project) to move or schedule → Present; #52 URL scheme (things:///add, update, show, json) → Present; #64 Quick Move: keyboard picker to move a to-do to another list → Present.

## Prioritised remaining gaps

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | First .ics import invisible until reload (one-line ordering fix in views-extra.js vx-ics-file); URL feeds need a CORS-friendly fetch path in the web build | Partial | S |
| 2 | Magic Plus: draggable + button that inserts a to-do or heading where it is dropped | Partial | M |
| 3 | Quick Entry with Autofill (link / title from the frontmost app) in the desktop shell | Missing | M |
| 4 | Shortcuts actions and Siri intents in the native apps | Partial | L |
| 5 | Watch / Vision apps; widgets (N/A on web) | Partial | L |
| 6 | Convert to project: turn checklist items into to-dos by default (today an opt-in checkbox) | Present | S |
| 7 | Type natural language into the When popover itself (today a separate "Type a date" field) | Present | S |
| 8 | Things key bindings: Cmd+E / Shift+Cmd+M equivalents instead of Alt+E / M | Present | S |
| 9 | Repeating template you edit for future instances (edits go to the live instance) | Different by design | M |
| 10 | AppleScript (REST API / MCP instead) | Different by design | L |

## Bugs, regressions and test notes outside the checklist

- Things #6 / TickTick #68: the first .ics file imported in Settings → Calendar shows no events anywhere until the page is reloaded. Cause: `ACT["vx-ics-file"]` (js/views-extra.js) calls `addFeedText(f, text)` before `feeds().push(f)`, so `syncOverlay()` sees no feed with events and never registers the overlay; after a reload (or once any feed exists) imports show at once. Test TH-ics-events; reproduced with and without example data.
- Not a bug, test note: round-1/2 test G-kanban failed on this commit because Kanban bucket headers became draggable (VX-12) and the test grabbed the first draggable element (a header). Rewritten to drag a card (tests-r3.js); the card moves and `task.buckets` changes. Not counted as a regression.
- Not a bug, test note: two round-2 tests (G-move, G-multiselect) timed out on page load in the first parallel run (4 workers) and passed on rerun; no app change involved.
- Setup-related, low severity: completing the last open task of a project through the API opens the "What's the next action?" prompt, which can appear a moment later on another page (it covered the Summary page and a project page in my tests). Expected Mindwtr behaviour, but the delayed prompt over an unrelated page is surprising. **Wave 5 (fixed):** the prompt now appears only in context: the route must be unchanged and the task visible there (its row, its details or its project page) or completed by the user just before; API completions on another page show nothing. (W5U-15, wave5-ui.smoke.js)
- Layout: new pages (Summary, Focus statistics, Countdowns, Habits, Forecast, Outline, Anytime, Due soon, tag lists, Tags, Settings → Calendar / Data / Keyboard / Integrations / General, Calendar, Today, Upcoming) have no horizontal page scroll at 400 px in dark mode and threw no page errors (G3-sweep).

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (round 3) | Evidence (test id → result; file:test) | Gap note | Round 1 | Round 2 | New builder claim |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Lists | Inbox for unsorted to-dos | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present | Present |  |
| 2 | Lists | Today: to-dos whose When is today plus deadlines due, in one list | knowledge-based | Present | H-today pass (tests-ui2.js:T['H-today']); task.planned → Today "Planned for today"; due today/overdue in Today |  | Present | Present |  |
| 3 | Lists | This Evening: a manual bucket at the bottom of Today | knowledge-based | Present | TH-evening pass (tests-r2b.js:T['TH-evening']); ui-plan.js setEvening / This Evening group at the bottom of Today; Things preset Alt+E | Shortcut is Alt+E (Cmd+E in Things). **Wave 5:** Things preset: Ctrl/Cmd+E (as in Things) puts the highlighted to-do in This Evening; Alt+E still works. (W5U-13, wave5-ui.smoke.js) | Partial | Present | Present (fixed) |
| 4 | Lists | Upcoming: future to-dos by day, then by month | knowledge-based | Present | H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-base.js BODY.upcoming | No month roll-up past the range. | Present | Present |  |
| 5 | Lists | Upcoming shows future repeats of repeating to-dos | knowledge-based | Present | TH-upcoming-repeat pass (tests-r2b.js:T['TH-upcoming-repeat']); ui-plan.js upcomingRepeats ghost rows |  | Partial | Present |  |
| 6 | Lists | Calendar events shown read-only in Today and Upcoming | knowledge-based | Present (fixed) | H-cal-events pass (tests-ui2.js:T['H-cal-events']); TH-ics-events fail (tests-r3.js:T['TH-ics-events']); views-extra.js iCal subscriptions / .ics import (Settings → Calendar) | Bug: the first .ics file imported shows nothing in Today / Upcoming / Calendar until the page is reloaded (addFeedText runs before the feed is added to settings, so the overlay is never registered); after a reload events show read-only and later imports show at once. URL subscriptions only load from hosts that allow cross-origin requests (Google/iCloud ICS links usually do not). | Partial | Partial | Present (fixed) first .ics import shows its events at once (views-extra.js pushes the feed before addFeedText) — W5D-08. |
| 7 | Lists | Anytime: everything available now | knowledge-based | Present | H-anytime pass (tests-ui2.js:T['H-anytime']); ui-base.js BODY.next |  | Present | Present |  |
| 8 | Lists | Someday: parked to-dos | knowledge-based | Present | H-someday pass (tests-ui2.js:T['H-someday']); status someday |  | Present | Present |  |
| 9 | Lists | Logbook: completed and cancelled items by date | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js BODY.history |  | Present | Present |  |
| 10 | Lists | Trash | knowledge-based | Present | G-trash pass (tests-ui.js:T['G-trash']); ui-views.js trash |  | Present | Present |  |
| 11 | Lists | Today count badge on the app icon | knowledge-based | Present | TH-badge pass (tests-r3.js:T['TH-badge']); views-extra.js updateBadge (navigator.setAppBadge) + Settings → Appearance → App icon badge |  | Partial | Partial | Present (fixed) |
| 12 | Structure | Areas holding projects and to-dos | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + areaId |  | Present | Present |  |
| 13 | Structure | Projects with a progress pie | knowledge-based | Present | H-progress pass (tests-ui2.js:T['H-progress']); ui-project.js projects page n/m and project header % done |  | Present | Present |  |
| 14 | Structure | Headings inside projects | knowledge-based | Present | G-sections pass (tests-ui.js:T['G-sections']); project sections |  | Present | Present |  |
| 15 | Structure | Heading actions: archive heading, convert heading to project | knowledge-based | Present | TH-heading-actions pass (tests-r3.js:T['TH-heading-actions']); fixes-ui.js pj-sec-archive / pj-sec-to-proj |  | Missing | Missing |  |
| 16 | Structure | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present | Present |  |
| 17 | Structure | Project deadline | knowledge-based | Present | H-project-deadline pass (tests-ui2.js:T['H-project-deadline']); project.due |  | Present | Present |  |
| 18 | Structure | Project When date; later projects stay out of Today/Anytime until then | knowledge-based | Present | TH-project-when pass (tests-r2b.js:T['TH-project-when']); H-project-when pass (tests-ui2.js:T['H-project-when']); Engine.laterMap .deferred / projectDeferredUntil |  | Partial | Present |  |
| 19 | Structure | Someday projects hide their to-dos from Anytime | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); Engine.isHeld |  | Present | Present |  |
| 20 | Structure | Complete or cancel a project (remaining to-dos follow) | knowledge-based | Present | G-project-complete pass (tests-ui2.js:T['G-project-complete']); core.js completeProject / cancelProject |  | Present | Present |  |
| 21 | Structure | Convert a to-do into a project | knowledge-based | Present | H-to-project pass (tests-r2.js:T['H-to-project']); mindwtr-gaps.js d-to-project dialog (expand checklist) | Turning checklist items into to-dos is an opt-in checkbox in the dialog (Things always does it). **Wave 5:** with the Things keys the "Turn checklist items into project tasks" box starts checked (Things behaviour; Settings → General → Adding and planning can make it always on or off). Mindwtr's default stays unchecked each time, as its docs say. (W5U-13, wave5-ui.smoke.js) | Present | Present | Present (fixed) |
| 22 | To-dos | Notes with Markdown formatting | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); parity.js markdown |  | Present | Present |  |
| 23 | To-dos | Checklists inside a to-do | knowledge-based | Present | G-checklist pass (tests-ui.js:T['G-checklist']); task.steps |  | Present | Present |  |
| 24 | To-dos | Paste several lines into a checklist to make several items | knowledge-based | Present | TH-paste pass (tests-r2b.js:T['TH-paste']); H-paste-checklist pass (tests-ui2.js:T['H-paste-checklist']); mindwtr-gaps.js / ui-plan.js paste handler on #d-newstep |  | Missing | Present |  |
| 25 | To-dos | When date: the day you plan to do it | knowledge-based | Present | TH-when pass (tests-r2b.js:T['TH-when']); H-when pass (tests-ui2.js:T['H-when']); H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-plan.js When control (Today / This Evening / Tomorrow / Anytime / Someday / date) → planned |  | Partial | Present |  |
| 26 | To-dos | Deadline separate from When, with days-left indicator | knowledge-based | Present | H-deadline pass (tests-ui2.js:T['H-deadline']); task.due vs task.planned |  | Present | Present |  |
| 27 | To-dos | Reminder at a time on the When date | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); reminders.js abs/rel |  | Present | Present |  |
| 28 | To-dos | Tags on to-dos, projects and areas | knowledge-based | Present | G-tags pass (tests-r2.js:T['G-tags']); TH-area-tags pass (tests-r3.js:T['TH-area-tags']); org-extra.js area.tags + effectiveTags |  | Partial | Partial | Present (fixed) |
| 29 | To-dos | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); parse.js hier() |  | Present | Present |  |
| 30 | To-dos | Tag keyboard shortcuts (assign a key to a tag) | knowledge-based | Present | TH-tagkeys pass (tests-r2b.js:T['TH-tagkeys']); ui-plan.js settings.tagKeys; ' + key filters, " + key tags |  | Missing | Present |  |
| 31 | To-dos | Filter any list by tag | knowledge-based | Present | TH-tagbar pass (tests-r2b.js:T['TH-tagbar']); H-tag-filter pass (tests-ui2.js:T['H-tag-filter']); ui-plan.js tag filter bar (AFTER hook on every list) |  | Partial | Present |  |
| 32 | To-dos | Repeating to-dos: fixed schedule or after completion | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); G-repeat-fluid pass (tests-ui.js:T['G-repeat-fluid']); recur.js |  | Present | Present |  |
| 33 | To-dos | Repeating template you edit for future instances | knowledge-based | Different by design | next occurrence spawned on completion | Edits go to the live instance; no separate template object. | Different by design | Different by design |  |
| 34 | To-dos | Repeating projects | knowledge-based | Present | TH-project-repeat pass (tests-r2b.js:T['TH-project-repeat']); ui-plan.js project Repeat field + repeatProject on completeProject |  | Missing | Present |  |
| 35 | To-dos | Duplicate | knowledge-based | Present | G-duplicate pass (tests-ui.js:T['G-duplicate']); d-dup |  | Present | Present |  |
| 36 | To-dos | Move to another project or area | knowledge-based | Present | G-move pass (tests-ui.js:T['G-move']); drawer project/area fields |  | Present | Present |  |
| 37 | To-dos | Cancel a to-do (kept in Logbook as cancelled) | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); core.js cancelTask |  | Present | Present |  |
| 38 | To-dos | Drag to reorder to-dos in Today and in projects | knowledge-based | Present | G-drag-order pass (tests-ui.js:T['G-drag-order']); project list drag order |  | Present | Present |  |
| 39 | Capture | Quick Entry: a system-wide capture window | knowledge-based | Native — not testable here | desktop/src-tauri/src/lib.rs global shortcut + capture window |  | Native — not testable here | Native — not testable here |  |
| 40 | Capture | Quick Entry with Autofill (grabs link/title from the frontmost app) | knowledge-based | Missing | desktop/src-tauri/src/lib.rs capture window has no autofill |  | Missing | Missing |  |
| 41 | Capture | Magic Plus: drag + to insert a to-do or heading anywhere | knowledge-based | Partial | TH-magic-plus fail (tests-r2b.js:T['TH-magic-plus']); TH-insert fail (tests-r3.js:T['TH-insert']); fixes-ui.js task menu Add task above / below | Inserting at a chosen position works from the task menu (Add task above / below); there is no draggable + button and no heading insert. **Wave 5:** Magic Plus: a floating + button; click = new to-do, drag it between rows to insert a to-do there, or to the left edge of a project list to insert a heading (the to-dos below join it). (W5U-13, wave5-ui.smoke.js) | Missing | Missing | Present (fixed) |
| 42 | Capture | Type natural language in the When field ("tomorrow") | knowledge-based | Present | TH-nl-when pass (tests-r2b.js:T['TH-nl-when']); ui-todo-tt.js "Type a date" field in the details (sets planned, due or start) | A separate typed field beside the date pickers, not typing into the When popover itself. **Wave 5:** the When section itself takes typed days ("fri", "in 3 days", "someday", "this evening"). (W5U-13, wave5-ui.smoke.js) | Partial | Present | Present (fixed) |
| 43 | Capture | Mail to Things (personal address) | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present | Present |  |
| 44 | Capture | Share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share intent |  | Present | Present |  |
| 45 | Navigation | Type Travel: start typing anywhere to jump to a list or to-do | knowledge-based | Present | H-type-travel pass (tests-ui2.js:T['H-type-travel']); keys.js Things preset letters → palette | Needs the Things keyboard preset. | Present | Present |  |
| 46 | Navigation | Quick Find search across to-dos, lists, tags | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); H-palette pass (tests-ui2.js:T['H-palette']); search + palette |  | Present | Present |  |
| 47 | Navigation | Rich keyboard control (arrows, Space for new, schedule keys) | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Things preset |  | Present | Present |  |
| 48 | Navigation | Keyboard jump to Inbox/Today/Upcoming/Anytime/Someday/Logbook | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Alt+1…6 (Cmd+1…6 in Things) |  | Present | Present |  |
| 49 | Navigation | Multi-select and drag several items | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); ui-interact.js bulk bar |  | Present | Present |  |
| 50 | Navigation | Slim mode (hide sidebar) | knowledge-based | Present | G-zen pass (tests-ui2.js:T['G-zen']); main.js zen |  | Present | Present |  |
| 51 | Navigation | Drag to-dos onto sidebar lists (Today, Someday, a project) to move or schedule | knowledge-based | Present | H-drag-sidebar pass (tests-ui2.js:T['H-drag-sidebar']); TH-drag-today pass (tests-r2b.js:T['TH-drag-today']); fixes-ui.js STATUS_DROP today / tomorrow / upcoming / calendar |  | Partial | Partial |  |
| 52 | Automation | URL scheme (things:///add, update, show, json) | knowledge-based | Present | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update pass (tests-r3.js:T['TH-url-update']); fixes-ui.js trellis://update (auth token from Settings), show, json; platform.js / ?link= | trellis:// instead of things:///; update needs the URL token (as Things' auth-token). | Partial | Partial |  |
| 53 | Automation | Shortcuts actions | knowledge-based | Partial | Shortcuts via URL only | URL scheme covers add / update / show / json now, but there are no Shortcuts actions. | Partial | Partial |  |
| 54 | Automation | AppleScript | knowledge-based | Different by design | server REST API / MCP |  | Different by design | Different by design |  |
| 55 | Automation | Siri | knowledge-based | Partial | Shortcut + URL | No Siri intents. | Partial | Partial |  |
| 56 | Platform | Cloud sync between devices | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js + server /v1/data |  | Present | Present |  |
| 57 | Platform | Mac, iPhone, iPad, Watch, Vision apps | knowledge-based | Partial | Tauri + Capacitor + PWA | No watch / visionOS. | Partial | Partial |  |
| 58 | Platform | Widgets | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) | N/A (web) |  |
| 59 | Platform | Dark mode | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present | Present |  |
| 60 | Platform | Import from Apple Reminders | knowledge-based | Present | TH-reminders-import pass (tests-r3.js:T['TH-reminders-import']); io-extra.js Importers.ics / remindersCSV, Settings → Data → Import from Apple Reminders | From a Reminders .ics / CSV export (no direct iCloud access in a web page). | Missing | Missing | Present (fixed) |
| 61 | Platform | Logbook timing: move completed items immediately or daily | knowledge-based | Present | TH-logbook-delay pass (tests-r3.js:T['TH-logbook-delay']); views-extra.js settings.logbookMove (Immediately / Daily / Manually) |  | Partial | Partial | Present (fixed) |
| 62 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present | Present |  |
| 63 | Navigation | Undo (Cmd+Z) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new | Present |  |
| 64 | Navigation | Quick Move: keyboard picker to move a to-do to another list | knowledge-based | Present | TH-quick-move pass (tests-r2b.js:T['TH-quick-move']); G-move pass (tests-ui.js:T['G-move']); fixes-ui.js Quick Move (M; Alt+Shift+M in the Things preset) | Key M instead of Shift+Cmd+M. **Wave 5:** Things preset: Ctrl/Cmd+Shift+M opens Quick Move (browsers may keep Ctrl+Shift+M for the profile menu on some systems; Alt+Shift+M and M still work). (W5U-13, wave5-ui.smoke.js) | new | Partial | Present (fixed) |
| 65 | Structure | Show logged (completed) items inside a project | knowledge-based | Present | TH3-logged pass (tests-r3.js:T['TH3-logged']); ui-base.js show-done toggle ("Show completed (n)") |  | new | new |  |

### Test observations (round 3)

| Test | File | Result | Observed |
|---|---|---|---|
| G-inbox | tests-ui.js | pass | status=inbox shown=1 |
| H-today | tests-ui2.js | pass | When=today shown=true; deadline today shown=true; later When hidden=true |
| TH-evening | tests-r2b.js | pass | Today groups=["Overdue1Reschedule Book a dentist check-","Today Mon, Nov 161 Water the plantsToday","Planned for today2 Morning runPlanned To","This Evening1 Call grandmaPlanned Today "]; last group="This Evening1 Call grandmaPlanned Today Actions"; Alt+E on "Read a novel" → evening=2026-11-16; last group after="This Evening2 Call grandmaPlanned Today Actions Read a novelPlanned To" |
| H-upcoming | tests-ui2.js | pass | Upcoming: planned=true deadline=true deferred(start)=true; Focus Upcoming has deferred=true |
| TH-upcoming-repeat | tests-r2b.js | pass | Upcoming 21 days: ["R:Tomorrow Tue, Nov 172","G:Nov 24 Tue, Nov 240","G:Dec 1 Tue, Dec 11"]; tasks in store=1 (ghosts are not real tasks) |
| H-cal-events | tests-ui2.js | pass | ICS-style overlay event in Today=true; all-day event in Upcoming=true (overlay injected the way platform.js ICS feeds register) |
| TH-ics-events | tests-r3.js | fail | .ics file in Settings → Calendar (local page): Today shows Team call=false (not Dentist=true); Upcoming shows Dentist visit=false; stored as tasks=false; checkable=0; kept after reload=true |
| H-anytime | tests-ui2.js | pass | available=true; deferred hidden=true; someday hidden=true |
| H-someday | tests-ui2.js | pass | status=someday; listed=1; not in Anytime=true |
| G-logbook | tests-ui.js | pass | completed item listed under a date group=true |
| G-trash | tests-ui.js | pass | listed in trash=1; restored=true |
| TH-badge | tests-r3.js | pass | PWA: badge after a minute=3 (Today rows=3); options=["today","today-inbox","inbox","overdue","off"]; Inbox → 5 (inbox open=5); Off → clear |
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
| TH-tagbar | tests-r2b.js | pass | tag bar filter per list: {"today":true,"inbox":true,"upcoming":true,"project-mwj3e4pgi2nrc":true,"anytime":true} |
| H-tag-filter | tests-ui2.js | pass | Next tag filter works=true; filter button on Today=false |
| G-repeat-rules | tests-ui.js | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| G-repeat-fluid | tests-ui.js | pass | completed 11-16, due 11-01 weekly fluid → 2026-11-23; quick add "after completion" → {"freq":"month","interval":1,"strategy":"fluid","ends":{"type":"never"}} |
| TH-project-repeat | tests-r2b.js | pass | rule={"freq":"week","interval":1,"strategy":"strict","ends":{"type":"never"}}; completed project status=archived; next copy={"status":"active","due":"2026-11-27","rec":true,"tasks":["Pay rent:next:2026-11-25","Pay power:next:"]} |
| G-duplicate | tests-ui.js | pass | copies found=2 |
| G-move | tests-ui.js | pass | projectId set from drawer=true |
| G-cancel | tests-ui.js | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-drag-order | tests-ui.js | pass | before=["One","Two","Three"] after drag=["Three","One","Two"] |
| TH-magic-plus | tests-r2b.js | fail | insert actions=[]; floating add buttons=0 |
| TH-insert | tests-r3.js | fail | Add task above "Three" → ["One","Two","Two and a half","Three"]; draggable + button=0 |
| TH-nl-when | tests-r2b.js | pass | "tomorrow" → planned=2026-11-17; "next fri 3pm" → due=2026-11-20T15:00; "in 3 days" → start=2026-11-19 |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| H-type-travel | tests-ui2.js | pass | typed "kitch" with no field focused + Enter → project-mwj3e4r5bnlxb (Refresh the kitchen) |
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
| TH3-logged | tests-r3.js | pass | project view: completed to-do hidden by default=true; show-completed control=1; shown after toggling=true |
