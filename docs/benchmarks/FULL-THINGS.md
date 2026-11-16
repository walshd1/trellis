# Trellis vs Things 3 — full benchmark, round 2

- **Tool:** Things 3
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-16
- **Trellis commit:** `e27fa60` (branch feat/sync-and-native)
- **Auditor:** independent, round 2. Round-1 report: `fullbench/round1/FULL-THINGS.md`. Builder claims ("Present (fixed)") read from `docs/benchmarks/FULL-THINGS.md` and treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test; round-2 tests in `tests-r2.js` and `tests-r2b.js` override round-1 tests of the same id; server tests run the real `server/`; PWA tests use `dist/web-pwa` rebuilt with `node scripts/build-web.js pwa`). Results: `results.json` (full run: 170 pass / 24 fail; every failure backs a Partial/Missing row). 65 tests cited here: 56 pass, 9 fail. Any page error fails a test.
- **Test fixes since round 1:** Mindwtr syntax is now the default quick-add mode, so tests that type another syntax set `S.settings.quickAddMode` explicitly (TickTick rows use "ticktick"; tag searches use the default "#tag"); the calendar resize test now drags exactly 48 px from where the pointer went down (5-minute snap); the convert-to-project test goes through the new dialog.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 62 | 36 | 15 | 7 | 2 | 1 | 1 | 60 | 60.0% | 72.5% |
| **Round 2 (e27fa60)** | 64 | 46 | 10 | 4 | 2 | 1 | 1 | 62 | **74.2%** | **82.3%** |
| Round 2, round-1 rows only | 62 | 45 | 9 | 4 | 2 | 1 | 1 | 60 | 75.0% | 82.5% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 2)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Lists | 11 | 9 | 2 | 0 | 0 | 0 | 0 | 81.8% | 90.9% |
| Structure | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| To-dos | 17 | 15 | 1 | 0 | 1 | 0 | 0 | 88.2% | 91.2% |
| Capture | 6 | 3 | 0 | 2 | 0 | 0 | 1 | 60.0% | 60.0% |
| Navigation | 9 | 7 | 2 | 0 | 0 | 0 | 0 | 77.8% | 88.9% |
| Automation | 4 | 0 | 3 | 0 | 1 | 0 | 0 | 0.0% | 37.5% |
| Platform | 7 | 3 | 2 | 1 | 0 | 1 | 0 | 50.0% | 66.7% |

## Checklist completeness

Round-1 checklist re-checked against the product's personal-use features.

- **Added in round 2 (2):** #63 Undo (Cmd+Z); #64 Quick Move: keyboard picker to move a to-do to another list.
- **Removed:** none in round 2.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (round 2) | Evidence (test id → result; file:test) | Gap note | Round 1 | Builder claim |
|---|---|---|---|---|---|---|---|---|
| 1 | Lists | Inbox for unsorted to-dos | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present |  |
| 2 | Lists | Today: to-dos whose When is today plus deadlines due, in one list | knowledge-based | Present | H-today pass (tests-ui2.js:T['H-today']); task.planned → Today "Planned for today"; due today/overdue in Today |  | Present |  |
| 3 | Lists | This Evening: a manual bucket at the bottom of Today | knowledge-based | Present | TH-evening pass (tests-r2b.js:T['TH-evening']); ui-plan.js setEvening / This Evening group at the bottom of Today; Things preset Alt+E | Shortcut is Alt+E (Cmd+E in Things). | Partial | Present (fixed) |
| 4 | Lists | Upcoming: future to-dos by day, then by month | knowledge-based | Present | H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-base.js BODY.upcoming | No month roll-up past the range. | Present |  |
| 5 | Lists | Upcoming shows future repeats of repeating to-dos | knowledge-based | Present | TH-upcoming-repeat pass (tests-r2b.js:T['TH-upcoming-repeat']); ui-plan.js upcomingRepeats ghost rows |  | Partial | Present (fixed) |
| 6 | Lists | Calendar events shown read-only in Today and Upcoming | knowledge-based | Partial | H-cal-events pass (tests-ui2.js:T['H-cal-events']); bench.js calEventsTodayHTML / calEventsDayHTML; VX-05 views-extra.smoke.js (js/views-extra.js) | Web/PWA builds now have an event source: calendar subscriptions by iCal URL or .ics import (Settings → Calendar). | Partial | Present (fixed) |
| 7 | Lists | Anytime: everything available now | knowledge-based | Present | H-anytime pass (tests-ui2.js:T['H-anytime']); ui-base.js BODY.next |  | Present |  |
| 8 | Lists | Someday: parked to-dos | knowledge-based | Present | H-someday pass (tests-ui2.js:T['H-someday']); status someday |  | Present |  |
| 9 | Lists | Logbook: completed and cancelled items by date | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js BODY.history |  | Present |  |
| 10 | Lists | Trash | knowledge-based | Present | G-trash pass (tests-ui.js:T['G-trash']); ui-views.js trash |  | Present |  |
| 11 | Lists | Today count badge on the app icon | knowledge-based | Partial | TH-badge fail (tests-r2b.js:T['TH-badge']); sidebar counts only; VX-15 views-extra.smoke.js (js/views-extra.js) | App icon badge via the Badging API (Today, Today+Inbox, Inbox, Overdue or Off; Settings → Appearance), refreshed on changes and every minute. | Partial | Present (fixed) |
| 12 | Structure | Areas holding projects and to-dos | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + areaId |  | Present |  |
| 13 | Structure | Projects with a progress pie | knowledge-based | Present | H-progress pass (tests-ui2.js:T['H-progress']); ui-project.js projects page n/m and project header % done |  | Present |  |
| 14 | Structure | Headings inside projects | knowledge-based | Present | G-sections pass (tests-ui.js:T['G-sections']); project sections |  | Present |  |
| 15 | Structure | Heading actions: archive heading, convert heading to project | knowledge-based | Missing | TH-heading-actions fail (tests-r2b.js:T['TH-heading-actions']); pj-sec-* has rename/move/delete/flow only |  | Missing |  |
| 16 | Structure | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present |  |
| 17 | Structure | Project deadline | knowledge-based | Present | H-project-deadline pass (tests-ui2.js:T['H-project-deadline']); project.due |  | Present |  |
| 18 | Structure | Project When date; later projects stay out of Today/Anytime until then | knowledge-based | Present | TH-project-when pass (tests-r2b.js:T['TH-project-when']); H-project-when pass (tests-ui2.js:T['H-project-when']); Engine.laterMap .deferred / projectDeferredUntil |  | Partial | Present (fixed) |
| 19 | Structure | Someday projects hide their to-dos from Anytime | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); Engine.isHeld |  | Present |  |
| 20 | Structure | Complete or cancel a project (remaining to-dos follow) | knowledge-based | Present | G-project-complete pass (tests-ui2.js:T['G-project-complete']); core.js completeProject / cancelProject |  | Present |  |
| 21 | Structure | Convert a to-do into a project | knowledge-based | Present | H-to-project pass (tests-r2.js:T['H-to-project']); mindwtr-gaps.js d-to-project dialog (expand checklist) | Turning checklist items into to-dos is an opt-in checkbox in the dialog (Things always does it). | Present |  |
| 22 | To-dos | Notes with Markdown formatting | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); parity.js markdown |  | Present |  |
| 23 | To-dos | Checklists inside a to-do | knowledge-based | Present | G-checklist pass (tests-ui.js:T['G-checklist']); task.steps |  | Present |  |
| 24 | To-dos | Paste several lines into a checklist to make several items | knowledge-based | Present | TH-paste pass (tests-r2b.js:T['TH-paste']); H-paste-checklist pass (tests-ui2.js:T['H-paste-checklist']); mindwtr-gaps.js / ui-plan.js paste handler on #d-newstep |  | Missing | Present (fixed) |
| 25 | To-dos | When date: the day you plan to do it | knowledge-based | Present | TH-when pass (tests-r2b.js:T['TH-when']); H-when pass (tests-ui2.js:T['H-when']); H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-plan.js When control (Today / This Evening / Tomorrow / Anytime / Someday / date) → planned |  | Partial | Present (fixed) |
| 26 | To-dos | Deadline separate from When, with days-left indicator | knowledge-based | Present | H-deadline pass (tests-ui2.js:T['H-deadline']); task.due vs task.planned |  | Present |  |
| 27 | To-dos | Reminder at a time on the When date | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); reminders.js abs/rel |  | Present |  |
| 28 | To-dos | Tags on to-dos, projects and areas | knowledge-based | Present (fixed) | G-tags pass (tests-r2.js:T['G-tags']); TH-area-tags fail (tests-r2b.js:T['TH-area-tags']); task tags; project editor Tags field; OX-S05 (app/test/org-extra.smoke.js) | Areas have tags (area dialog → Tags); a project's or area's tags count for its to-dos in tag lists (#tag pages, sidebar counts) and in the tag filter bar, shown as faint inherited chips. | Partial | Present (fixed) |
| 29 | To-dos | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); parse.js hier() |  | Present |  |
| 30 | To-dos | Tag keyboard shortcuts (assign a key to a tag) | knowledge-based | Present | TH-tagkeys pass (tests-r2b.js:T['TH-tagkeys']); ui-plan.js settings.tagKeys; ' + key filters, " + key tags |  | Missing | Present (fixed) |
| 31 | To-dos | Filter any list by tag | knowledge-based | Present | TH-tagbar pass (tests-r2b.js:T['TH-tagbar']); H-tag-filter pass (tests-ui2.js:T['H-tag-filter']); ui-plan.js tag filter bar (AFTER hook on every list) |  | Partial | Present (fixed) |
| 32 | To-dos | Repeating to-dos: fixed schedule or after completion | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); G-repeat-fluid pass (tests-ui.js:T['G-repeat-fluid']); recur.js |  | Present |  |
| 33 | To-dos | Repeating template you edit for future instances | knowledge-based | Different by design | next occurrence spawned on completion | Edits go to the live instance; no separate template object. | Different by design |  |
| 34 | To-dos | Repeating projects | knowledge-based | Present | TH-project-repeat pass (tests-r2b.js:T['TH-project-repeat']); ui-plan.js project Repeat field + repeatProject on completeProject |  | Missing | Present (fixed) |
| 35 | To-dos | Duplicate | knowledge-based | Present | G-duplicate pass (tests-ui.js:T['G-duplicate']); d-dup |  | Present |  |
| 36 | To-dos | Move to another project or area | knowledge-based | Present | G-move pass (tests-ui.js:T['G-move']); drawer project/area fields |  | Present |  |
| 37 | To-dos | Cancel a to-do (kept in Logbook as cancelled) | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); core.js cancelTask |  | Present |  |
| 38 | To-dos | Drag to reorder to-dos in Today and in projects | knowledge-based | Present | G-drag-order pass (tests-ui.js:T['G-drag-order']); project list drag order |  | Present |  |
| 39 | Capture | Quick Entry: a system-wide capture window | knowledge-based | Native — not testable here | desktop/src-tauri/src/lib.rs global shortcut + capture window |  | Native — not testable here |  |
| 40 | Capture | Quick Entry with Autofill (grabs link/title from the frontmost app) | knowledge-based | Missing | desktop/src-tauri/src/lib.rs capture window has no autofill |  | Missing |  |
| 41 | Capture | Magic Plus: drag + to insert a to-do or heading anywhere | knowledge-based | Missing | TH-magic-plus fail (tests-r2b.js:T['TH-magic-plus']); - |  | Missing |  |
| 42 | Capture | Type natural language in the When field ("tomorrow") | knowledge-based | Present | TH-nl-when pass (tests-r2b.js:T['TH-nl-when']); ui-todo-tt.js "Type a date" field in the details (sets planned, due or start) | A separate typed field beside the date pickers, not typing into the When popover itself. | Partial |  |
| 43 | Capture | Mail to Things (personal address) | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present |  |
| 44 | Capture | Share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share intent |  | Present |  |
| 45 | Navigation | Type Travel: start typing anywhere to jump to a list or to-do | knowledge-based | Present | H-type-travel pass (tests-ui2.js:T['H-type-travel']); keys.js Things preset letters → palette | Needs the Things keyboard preset. | Present |  |
| 46 | Navigation | Quick Find search across to-dos, lists, tags | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); H-palette pass (tests-ui2.js:T['H-palette']); search + palette |  | Present |  |
| 47 | Navigation | Rich keyboard control (arrows, Space for new, schedule keys) | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Things preset |  | Present |  |
| 48 | Navigation | Keyboard jump to Inbox/Today/Upcoming/Anytime/Someday/Logbook | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Alt+1…6 (Cmd+1…6 in Things) |  | Present |  |
| 49 | Navigation | Multi-select and drag several items | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); ui-interact.js bulk bar |  | Present |  |
| 50 | Navigation | Slim mode (hide sidebar) | knowledge-based | Present | G-zen pass (tests-ui2.js:T['G-zen']); main.js zen |  | Present |  |
| 51 | Navigation | Drag to-dos onto sidebar lists (Today, Someday, a project) to move or schedule | knowledge-based | Partial | H-drag-sidebar pass (tests-ui2.js:T['H-drag-sidebar']); TH-drag-today fail (tests-r2b.js:T['TH-drag-today']); ui-interact.js dropTasks | Drops onto sidebar projects, contexts, Someday, My Day and Important work; dropping on Today or Upcoming does nothing. | Partial |  |
| 52 | Automation | URL scheme (things:///add, update, show, json) | knowledge-based | Partial | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update fail (tests-r2b.js:T['TH-url-update']); platform.js trellis://add, open, go | Add, open and go only; trellis://update did nothing (tested); no show/json. | Partial |  |
| 53 | Automation | Shortcuts actions | knowledge-based | Partial | Shortcuts via URL only | No native Shortcuts actions. | Partial |  |
| 54 | Automation | AppleScript | knowledge-based | Different by design | server REST API / MCP |  | Different by design |  |
| 55 | Automation | Siri | knowledge-based | Partial | Shortcut + URL | No Siri intents. | Partial |  |
| 56 | Platform | Cloud sync between devices | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js + server /v1/data |  | Present |  |
| 57 | Platform | Mac, iPhone, iPad, Watch, Vision apps | knowledge-based | Partial | Tauri + Capacitor + PWA | No watch / visionOS. | Partial |  |
| 58 | Platform | Widgets | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) |  |
| 59 | Platform | Dark mode | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present |  |
| 60 | Platform | Import from Apple Reminders | knowledge-based | Missing | IO-S04 (io-extra.smoke.js); IO-U06, IO-U07 (io-extra.test.js); Importers.ics / Importers.remindersCSV | .ics (VTODO) export of a Reminders list or a Reminders CSV: list → project, flags, priority, alarms, RRULE repeats, subtasks, completed; preview, dedupe, undo. No direct iCloud/EventKit access (web). | Present (fixed) |  |
| 61 | Platform | Logbook timing: move completed items immediately or daily | knowledge-based | Partial | TH-logbook-delay fail (tests-r2b.js:T['TH-logbook-delay']); completed items leave lists at once; VX-15 views-extra.smoke.js (js/views-extra.js) | Settings → Logbook: move completed items Immediately, Daily (stay at the bottom of the list until the day ends) or Manually (Move to Logbook button). | Partial | Present (fixed) |
| 62 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present |  |
| 63 | Navigation | Undo (Cmd+Z) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new |  |
| 64 | Navigation | Quick Move: keyboard picker to move a to-do to another list | knowledge-based | Partial | TH-quick-move fail (tests-r2b.js:T['TH-quick-move']); G-move pass (tests-ui.js:T['G-move']); right-click menu "Move to project" (ui-interact.js), drawer project field, bulk bar | No keyboard Quick Move picker; moving needs the menu, the details or the bulk bar. | new |  |

### Test observations (round 2)

| Test | File | Result | Observed |
|---|---|---|---|
| G-inbox | tests-ui.js | pass | status=inbox shown=1 |
| H-today | tests-ui2.js | pass | When=today shown=true; deadline today shown=true; later When hidden=true |
| TH-evening | tests-r2b.js | pass | Today groups=["Overdue1Reschedule Book a dentist check-","Today Mon, Nov 161 Water the plantsToday","Planned for today2 Morning runPlanned To","This Evening1 Call grandmaPlanned Today "]; last group="This Evening1 Call grandmaPlanned Today Actions"; Alt+E on "Read a novel" → evening=2026-11-16; last group after="This Evening2 Call grandmaPlanned Today Actions Read a novelPlanned To" |
| H-upcoming | tests-ui2.js | pass | Upcoming: planned=true deadline=true deferred(start)=true; Focus Upcoming has deferred=true |
| TH-upcoming-repeat | tests-r2b.js | pass | Upcoming 21 days: ["R:Tomorrow Tue, Nov 172","G:Nov 24 Tue, Nov 240","G:Dec 1 Tue, Dec 11"]; tasks in store=1 (ghosts are not real tasks) |
| H-cal-events | tests-ui2.js | pass | ICS-style overlay event in Today=true; all-day event in Upcoming=true (overlay injected the way platform.js ICS feeds register) |
| H-anytime | tests-ui2.js | pass | available=true; deferred hidden=true; someday hidden=true |
| H-someday | tests-ui2.js | pass | status=someday; listed=1; not in Anytime=true |
| G-logbook | tests-ui.js | pass | completed item listed under a date group=true |
| G-trash | tests-ui.js | pass | listed in trash=1; restored=true |
| TH-badge | tests-r2b.js | fail | navigator.setAppBadge calls in the PWA build=[] |
| G-areas | tests-ui.js | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 118<123; projects page groups by area=true |
| H-progress | tests-ui2.js | pass | projects page progress marker=true: ⋮⋮ Refresh the kitchen Choose a paint colour 1/5  |
| G-sections | tests-ui.js | pass | section=["Prep"]; heading + task shown=true |
| TH-heading-actions | tests-r2b.js | fail | section actions=["pj-sec-rename","form:pj-sec-name","pj-sec-flow","pj-sec-move","pj-sec-del-ask","pj-sec-del","pj-sec-add","form:pj-sec-add","sec-note","sdsec-proj"] |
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
| G-tags | tests-r2.js | pass | tags=travel,work; default-mode search #travel finds it=true; TickTick-mode search #travel finds it=false (observation) |
| TH-area-tags | tests-r2b.js | fail | {"areaKeys":["id","name","color","example"],"acts":["pj-area-sel","new-area","edit-area","form:pj-area","pj-area-del","area-cycle","f-area"]} |
| G-nested-tags | tests-r2.js | pass | #work matches child work/meetings=true; parent=true; other excluded=true |
| TH-tagkeys | tests-r2b.js | pass | tagKeys={"errand":"e"}; ' + e filters Next: errand=1 other=0; " + e on highlighted "Write memo" → tags=["errand"] |
| TH-tagbar | tests-r2b.js | pass | tag bar filter per list: {"today":true,"inbox":true,"upcoming":true,"project-mwj3e70zujd7f":true,"anytime":true} |
| H-tag-filter | tests-ui2.js | pass | Next tag filter works=true; filter button on Today=false |
| G-repeat-rules | tests-ui.js | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| G-repeat-fluid | tests-ui.js | pass | completed 11-16, due 11-01 weekly fluid → 2026-11-23; quick add "after completion" → {"freq":"month","interval":1,"strategy":"fluid","ends":{"type":"never"}} |
| TH-project-repeat | tests-r2b.js | pass | rule={"freq":"week","interval":1,"strategy":"strict","ends":{"type":"never"}}; completed project status=archived; next copy={"status":"active","due":"2026-11-27","rec":true,"tasks":["Pay rent:next:2026-11-25","Pay power:next:"]} |
| G-duplicate | tests-ui.js | pass | copies found=2 |
| G-move | tests-ui.js | pass | projectId set from drawer=true |
| G-cancel | tests-ui.js | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-drag-order | tests-ui.js | pass | before=["One","Two","Three"] after drag=["Three","One","Two"] |
| TH-magic-plus | tests-r2b.js | fail | insert actions=[]; floating add buttons=0 |
| TH-nl-when | tests-r2b.js | pass | "tomorrow" → planned=2026-11-17; "next fri 3pm" → due=2026-11-20T15:00; "in 3 days" → start=2026-11-19 |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| H-type-travel | tests-ui2.js | pass | typed "kitch" with no field focused + Enter → project-mwj3e5beteqo2 (Refresh the kitchen) |
| G-search | tests-ui.js | pass | search="cabinet" rows=4 |
| H-palette | tests-ui2.js | pass | palette results include task=true; Enter opened "Paint the cabinet doors" |
| H-keys-things | tests-ui2.js | pass | jumps={"Alt+2":true,"Alt+3":true,"Alt+4":true,"Alt+5":true,"Alt+6":true,"Alt+1":true}; Alt+T → planned=2026-11-16; Space focuses qa |
| G-multiselect | tests-ui.js | pass | selected=2; bulk status → ["someday","someday"] |
| G-zen | tests-ui2.js | pass | zen class + sidebar display=none |
| H-drag-sidebar | tests-ui2.js | pass | row dragged onto a sidebar project → moved=true; context drop=true; Today/Someday are not drop targets (dropTasks handles kinds project and context only) |
| TH-drag-today | tests-r2b.js | fail | drops: {"someday":{"status":"someday","myDay":null},"today":{"status":"next","myDay":null}}; status drop targets=["inbox","next","waiting","someday","reference","history","myday","important"] |
| G-url-add | tests-ui2.js | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |
| TH-url-update | tests-r2b.js | fail | trellis://update?id=…&title=Renamed → title=URL target |
| S-sync | tests-server.js | pass | two devices pushed → server has 2 tasks; later edit wins on pull: "From phone edited" |
| S-sync-pwa | tests-server.js | pass | server now has PWA task=true; PWA pulled other device's task=true;  |
| G-dark | tests-ui2.js | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| TH-reminders-import | tests-r2b.js | fail | importers={"importers":["parseCSV","detectDelimiter","toCSVText","parseDate","todoist","ticktick","mindwtrCSV","toMindwtrCSV","dgtGTD","csvDetect","csvBuild","backup","mergeBackup","mergeBackupWithStats"],"integ":["pure","JIRA_TOOLS","ATLASSIAN","MANIFEST","drawerSection","settingsHTML","applyPlan","undoImport","jiraPage","syncNow","connect","closeInJira","errMsg","_resetDescriptions"]} |
| TH-logbook-delay | tests-r2b.js | fail | logbook timing settings=[]; completed row still listed right after checking=0 |
| G-phone | tests-ui2.js | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |
| G-undo | tests-r2b.js | pass | complete → done; Ctrl+Z → next; trash then Ctrl+Z → deletedAt=null |
| TH-quick-move | tests-r2b.js | fail | highlighted "Move with keys", pressed m → ""; projectId match=false |

## Changed vs round 1

Rows whose status changed between round 1 (commit 103e6cb) and round 2.

| # | Feature | Round 1 | Round 2 | Reason (round-2 test) |
|---|---|---|---|---|
| 3 | This Evening: a manual bucket at the bottom of Today | Partial | Present | When → This Evening put the to-do in a This Evening group at the bottom of Today; Alt+E moved a highlighted to-do there. (TH-evening) |
| 5 | Upcoming shows future repeats of repeating to-dos | Partial | Present | Upcoming shows the live instance plus greyed future repeats on 11-24 and 12-1; only one real task exists. (TH-upcoming-repeat) |
| 18 | Project When date; later projects stay out of Today/Anytime until then | Partial | Present | Project starting 12-01 keeps its to-do out of Today/Anytime/Next, lists it in Upcoming on Dec 1, and releases it on the day. (TH-project-when, H-project-when) |
| 24 | Paste several lines into a checklist to make several items | Missing | Present | A real Ctrl+V of three lines made three items (list markers stripped, [x] kept as done). (TH-paste, H-paste-checklist) |
| 25 | When date: the day you plan to do it | Partial | Present | A later When keeps the to-do out of Anytime and Today, lists it in Upcoming and moves it to Today on the day; start-dated to-dos also show in Upcoming. (TH-when, H-when, H-upcoming) |
| 30 | Tag keyboard shortcuts (assign a key to a tag) | Missing | Present | Assigned "e" to #errand in Settings; ' then e filtered Next, " then e tagged the highlighted to-do. (TH-tagkeys) |
| 31 | Filter any list by tag | Partial | Present | Tag bar filtered Today, Inbox, Upcoming, a project and Anytime. (TH-tagbar, H-tag-filter) |
| 34 | Repeating projects | Missing | Present | A weekly project, once completed, came back as an active copy with its to-dos reopened and dates moved a week. (TH-project-repeat) |
| 42 | Type natural language in the When field ("tomorrow") | Partial | Present | "tomorrow" set the planned (When) date; "next fri 3pm" and "in 3 days" set due and start. (TH-nl-when) |

9 rows changed status (9 up to Present, 0 other); 2 rows added. No row went down.

Round-1 tests that failed on this commit only because of the new default quick-add mode, the 5-minute calendar snap or the new convert-to-project dialog were rewritten (not counted as regressions): G-tags, G-nested-tags, H-to-project.

## Builder claims

8 rows are marked "Present (fixed)" in docs/benchmarks/FULL-THINGS.md since round 1. Confirmed by my own tests: **8**; rejected: **0**.

| # | Feature | My status | Test |
|---|---|---|---|
| 3 | This Evening: a manual bucket at the bottom of Today | Present | TH-evening |
| 5 | Upcoming shows future repeats of repeating to-dos | Present | TH-upcoming-repeat |
| 18 | Project When date; later projects stay out of Today/Anytime until then | Present | TH-project-when, H-project-when |
| 24 | Paste several lines into a checklist to make several items | Present | TH-paste, H-paste-checklist |
| 25 | When date: the day you plan to do it | Present | TH-when, H-when, H-upcoming |
| 30 | Tag keyboard shortcuts (assign a key to a tag) | Present | TH-tagkeys |
| 31 | Filter any list by tag | Present | TH-tagbar, H-tag-filter |
| 34 | Repeating projects | Present | TH-project-repeat |

### Builder claims not confirmed

None. Every "Present (fixed)" claim held up in my own browser test. Caveats on confirmed claims are in the gap notes (#3).

## Prioritised gap list (round 2)

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | Heading actions: archive a heading, convert a heading to a project | Missing | S |
| 2 | Drop to-dos on sidebar Today / Upcoming to schedule them (Someday and My Day already work) | Partial | S |
| 3 | Keyboard Quick Move picker (Shift+Cmd+M) to move the highlighted to-do | Partial | S |
| 4 | Tags on areas, and project/area tags matching their to-dos in tag filters | Partial | S |
| 5 | URL scheme update / show / json commands (trellis://update tested: no effect) | Partial | M |
| 6 | App icon badge with the Today count (Badging API in the PWA) | Partial | S |
| 7 | Logbook timing setting (move completed items immediately / daily) | Partial | S |
| 8 | Import from Apple Reminders (ICS VTODO / Reminders export) | Missing | M |
| 9 | Magic Plus (drag + to insert anywhere) and Quick Entry with Autofill | Missing | L |
| 10 | Calendar events in Today/Upcoming without claude.ai or native apps (ICS feed in the PWA) | Partial | M |
