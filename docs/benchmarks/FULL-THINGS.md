# Trellis vs Things 3 — full benchmark

- **Tool:** Things 3
- **Source basis:** knowledge-based (the product's help site is unreachable from this environment; checklist from my own knowledge of the product as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-16
- **Trellis commit:** `103e6cb` (branch feat/sync-and-native)
- **Auditor:** independent; statuses per fullbench/RUBRIC.md. Previous report (docs/BENCH-CLOSED.md) used only as a starting checklist.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright, Chromium, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test; phone checks at 400×860, dark checks with `colorScheme: 'dark'`; server tests start the real `server/` app on a random local port; share-target, URL-scheme and PWA-sync tests use `dist/web-pwa` built with `node scripts/build-web.js pwa`). Results: `results.json`. 49 tests cited by this checklist: 46 pass, 3 fail (failing tests back Partial/Missing rows only). Any page error fails a test.

> **Update 2026-11-16 (fixes):** rows marked "Present (fixed)" were closed after this audit and are proven by `app/test/things-of.smoke.js` (check ids `TO-*`, 54 checks) plus a rerun of the auditor runner (`H-project-when`, `H-upcoming-repeat`, `H-paste-checklist`, `H-when` now pass). Scores below are recomputed.

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 62 | 44 | 10 | 4 | 2 | 1 | 1 | 60 | **73.3%** | **81.7%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Lists | 11 | 9 | 2 | 0 | 0 | 0 | 0 | 81.8% | 90.9% |
| Structure | 10 | 9 | 0 | 1 | 0 | 0 | 0 | 90.0% | 90.0% |
| To-dos | 17 | 15 | 1 | 0 | 1 | 0 | 0 | 88.2% | 91.2% |
| Capture | 6 | 2 | 1 | 2 | 0 | 0 | 1 | 40.0% | 50.0% |
| Navigation | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 85.7% | 92.9% |
| Automation | 4 | 0 | 3 | 0 | 1 | 0 | 0 | 0.0% | 37.5% |
| Platform | 7 | 3 | 2 | 1 | 0 | 1 | 0 | 50.0% | 66.7% |

## Checklist completeness

Required areas checked against the checklist before scoring. Added rows are marked "new" in the Previous column of the full table below.

- **Added (7):** #5 Upcoming shows future repeats of repeating to-dos; #19 Someday projects hide their to-dos from Anytime; #20 Complete or cancel a project (remaining to-dos follow); #37 Cancel a to-do (kept in Logbook as cancelled); #38 Drag to reorder to-dos in Today and in projects; #48 Keyboard jump to Inbox/Today/Upcoming/Anytime/Someday/Logbook; #62 Works on a phone-width screen.
- **Removed (0):** none.
- Rows previously split as Partial for "native only" are now scored Native — not testable here when the native code exists, or N/A (web) when nothing exists natively and a web page cannot do it (widgets, watch apps).

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id → result; file:function) | Gap note | Previous |
|---|---|---|---|---|---|---|---|
| 1 | Lists | Inbox for unsorted to-dos | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present #1 |
| 2 | Lists | Today: to-dos whose When is today plus deadlines due, in one list | knowledge-based | Present | H-today pass (tests-ui2.js:T['H-today']); task.planned → Today "Planned for today"; due today/overdue in Today |  | Present #2 |
| 3 | Lists | This Evening: a manual bucket at the bottom of Today | knowledge-based | Present (fixed) | TO-evening pass (app/test/things-of.smoke.js); ui-plan.js setEvening / eveningList; task.evening → This Evening section at the bottom of Today; Things preset Alt+E |  | Partial #3 |
| 4 | Lists | Upcoming: future to-dos by day, then by month | knowledge-based | Present | H-upcoming pass (tests-ui2.js:T['H-upcoming']); ui-base.js BODY.upcoming | No month roll-up past the range. | Present #4 |
| 5 | Lists | Upcoming shows future repeats of repeating to-dos | knowledge-based | Present (fixed) | TO-upcoming-repeat pass (app/test/things-of.smoke.js); H-upcoming-repeat pass (rerun); ui-plan.js upcomingRepeats (Recur.occurrences ghost rows per day) |  | new |
| 6 | Lists | Calendar events shown read-only in Today and Upcoming | knowledge-based | Partial | H-cal-events pass (tests-ui2.js:T['H-cal-events']); bench.js calEventsTodayHTML / calEventsDayHTML | Rendering works (tested with an injected overlay), but events only come from the claude.ai Google Calendar connector or native-app ICS feeds; the local page and PWA have no event source. | Present (fixed) #5 |
| 7 | Lists | Anytime: everything available now | knowledge-based | Present | H-anytime pass (tests-ui2.js:T['H-anytime']); ui-base.js BODY.next |  | Present #6 |
| 8 | Lists | Someday: parked to-dos | knowledge-based | Present | H-someday pass (tests-ui2.js:T['H-someday']); status someday |  | Present #7 |
| 9 | Lists | Logbook: completed and cancelled items by date | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js BODY.history |  | Present #8 |
| 10 | Lists | Trash | knowledge-based | Present | G-trash pass (tests-ui.js:T['G-trash']); ui-views.js trash |  | Present #9 |
| 11 | Lists | Today count badge on the app icon | knowledge-based | Partial | sidebar counts only | No app-icon badge (Badging API is available to the PWA but unused). | Partial #10 |
| 12 | Structure | Areas holding projects and to-dos | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + areaId |  | Present #11 |
| 13 | Structure | Projects with a progress pie | knowledge-based | Present | H-progress pass (tests-ui2.js:T['H-progress']); ui-project.js projects page n/m and project header % done |  | Partial #12 |
| 14 | Structure | Headings inside projects | knowledge-based | Present | G-sections pass (tests-ui.js:T['G-sections']); project sections |  | Present #13 |
| 15 | Structure | Heading actions: archive heading, convert heading to project | knowledge-based | Missing | pj-sec-* has rename/move/delete/flow only |  | Missing #14 |
| 16 | Structure | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present #15 |
| 17 | Structure | Project deadline | knowledge-based | Present | H-project-deadline pass (tests-ui2.js:T['H-project-deadline']); project.due |  | Present #16 |
| 18 | Structure | Project When date; later projects stay out of Today/Anytime until then | knowledge-based | Present (fixed) | TO-project-when pass (app/test/things-of.smoke.js); H-project-when pass (rerun); Engine.laterMap(...).deferred / projectDeferredUntil; tasks listed in Upcoming on the start day |  | Present #17 |
| 19 | Structure | Someday projects hide their to-dos from Anytime | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); Engine.isHeld |  | new |
| 20 | Structure | Complete or cancel a project (remaining to-dos follow) | knowledge-based | Present | G-project-complete pass (tests-ui2.js:T['G-project-complete']); core.js completeProject / cancelProject |  | new |
| 21 | Structure | Convert a to-do into a project | knowledge-based | Present | H-to-project pass (tests-ui2.js:T['H-to-project']); ui-detail.js d-to-project |  | Present #18 |
| 22 | To-dos | Notes with Markdown formatting | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); parity.js markdown |  | Present #19 |
| 23 | To-dos | Checklists inside a to-do | knowledge-based | Present | G-checklist pass (tests-ui.js:T['G-checklist']); task.steps |  | Present #20 |
| 24 | To-dos | Paste several lines into a checklist to make several items | knowledge-based | Present (fixed) | TO-paste pass (app/test/things-of.smoke.js); H-paste-checklist pass (rerun); ui-plan.js paste handler on #d-newstep (list markers stripped) |  | Partial #21 |
| 25 | To-dos | When date: the day you plan to do it | knowledge-based | Present (fixed) | TO-when pass (app/test/things-of.smoke.js); TO-anytime pass; H-when pass (rerun); drawer When control (Today / This Evening / Tomorrow / Anytime / Someday / day) → task.planned; a later When leaves Anytime (Engine.isAnytime) and shows in Upcoming; start-dated tasks also show in Upcoming (ui-outline.js upcomingDay) |  | Present #22 |
| 26 | To-dos | Deadline separate from When, with days-left indicator | knowledge-based | Present | H-deadline pass (tests-ui2.js:T['H-deadline']); task.due vs task.planned |  | Present #23 |
| 27 | To-dos | Reminder at a time on the When date | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); reminders.js abs/rel |  | Present #24 |
| 28 | To-dos | Tags on to-dos, projects and areas | knowledge-based | Partial | G-tags pass (tests-ui.js:T['G-tags']); task tags; project editor Tags field | No tags on areas; project tags do not flow to their to-dos. | Partial #25 |
| 29 | To-dos | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-ui.js:T['G-nested-tags']); parse.js hier() |  | Present #26 |
| 30 | To-dos | Tag keyboard shortcuts (assign a key to a tag) | knowledge-based | Present (fixed) | TO-tagkeys pass (app/test/things-of.smoke.js); settings.tagKeys (Settings → Tags & planning); ' + key filters the list, " + key tags the task (ui-plan.js openTagJump) |  | Missing #27 |
| 31 | To-dos | Filter any list by tag | knowledge-based | Present (fixed) | TO-tagbar pass (app/test/things-of.smoke.js); ui-plan.js tag filter bar on every list (Today, Upcoming, Inbox, projects, Anytime, Forecast…) |  | Present #28 |
| 32 | To-dos | Repeating to-dos: fixed schedule or after completion | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); G-repeat-fluid pass (tests-ui.js:T['G-repeat-fluid']); recur.js |  | Present #29 |
| 33 | To-dos | Repeating template you edit for future instances | knowledge-based | Different by design | next occurrence spawned on completion | Edits go to the live instance; no separate template object. | Different by design #30 |
| 34 | To-dos | Repeating projects | knowledge-based | Present (fixed) | TO-project-repeat pass (app/test/things-of.smoke.js); project.recurrence (project editor Repeat field); completeProject → repeatProject; Engine.projectNextDates |  | Missing #31 |
| 35 | To-dos | Duplicate | knowledge-based | Present | G-duplicate pass (tests-ui.js:T['G-duplicate']); d-dup |  | Present #32 |
| 36 | To-dos | Move to another project or area | knowledge-based | Present | G-move pass (tests-ui.js:T['G-move']); drawer project/area fields |  | Present #33 |
| 37 | To-dos | Cancel a to-do (kept in Logbook as cancelled) | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); core.js cancelTask |  | new |
| 38 | To-dos | Drag to reorder to-dos in Today and in projects | knowledge-based | Present | G-drag-order pass (tests-ui.js:T['G-drag-order']); project list drag order |  | new |
| 39 | Capture | Quick Entry: a system-wide capture window | knowledge-based | Native — not testable here | desktop/src-tauri/src/lib.rs global shortcut + capture window |  | Partial #34 |
| 40 | Capture | Quick Entry with Autofill (grabs link/title from the frontmost app) | knowledge-based | Missing | - |  | Missing #35 |
| 41 | Capture | Magic Plus: drag + to insert a to-do or heading anywhere | knowledge-based | Missing | - |  | Missing #36 |
| 42 | Capture | Type natural language in the When field ("tomorrow") | knowledge-based | Partial | K-qa-date pass (tests-ui.js:T['K-qa-date']); quick add parses dates; drawer uses pickers | Drawer date fields are pickers; no typed phrases. | Partial #37 |
| 43 | Capture | Mail to Things (personal address) | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present (fixed) #38 |
| 44 | Capture | Share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share intent |  | Partial #39 |
| 45 | Navigation | Type Travel: start typing anywhere to jump to a list or to-do | knowledge-based | Present | H-type-travel pass (tests-ui2.js:T['H-type-travel']); keys.js Things preset letters → palette | Needs the Things keyboard preset. | Partial #40 |
| 46 | Navigation | Quick Find search across to-dos, lists, tags | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); H-palette pass (tests-ui2.js:T['H-palette']); search + palette |  | Present #41 |
| 47 | Navigation | Rich keyboard control (arrows, Space for new, schedule keys) | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Things preset |  | Present #42 |
| 48 | Navigation | Keyboard jump to Inbox/Today/Upcoming/Anytime/Someday/Logbook | knowledge-based | Present | H-keys-things pass (tests-ui2.js:T['H-keys-things']); keys.js Alt+1…6 (Cmd+1…6 in Things) |  | new |
| 49 | Navigation | Multi-select and drag several items | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); ui-interact.js bulk bar |  | Present #43 |
| 50 | Navigation | Slim mode (hide sidebar) | knowledge-based | Present | G-zen pass (tests-ui2.js:T['G-zen']); main.js zen |  | Present #44 |
| 51 | Navigation | Drag to-dos onto sidebar lists (Today, Someday, a project) to move or schedule | knowledge-based | Partial | H-drag-sidebar pass (tests-ui2.js:T['H-drag-sidebar']); ui-interact.js dropTasks | Drops onto sidebar projects and contexts work; Today, Someday and Upcoming are not drop targets. | Partial #45 |
| 52 | Automation | URL scheme (things:///add, update, show, json) | knowledge-based | Partial | G-url-add pass (tests-ui2.js:T['G-url-add']); platform.js trellis://add, open, go | Add, open and go only; no update or JSON batch commands. | Partial #46 |
| 53 | Automation | Shortcuts actions | knowledge-based | Partial | Shortcuts via URL only | No native Shortcuts actions. | Partial #47 |
| 54 | Automation | AppleScript | knowledge-based | Different by design | server REST API / MCP |  | Different by design #48 |
| 55 | Automation | Siri | knowledge-based | Partial | Shortcut + URL | No Siri intents. | Partial #49 |
| 56 | Platform | Cloud sync between devices | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js + server /v1/data |  | Present #50 |
| 57 | Platform | Mac, iPhone, iPad, Watch, Vision apps | knowledge-based | Partial | Tauri + Capacitor + PWA | No watch / visionOS. | Partial #51 |
| 58 | Platform | Widgets | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | Missing #52 |
| 59 | Platform | Dark mode | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present #53 |
| 60 | Platform | Import from Apple Reminders | knowledge-based | Missing | - |  | Missing #54 |
| 61 | Platform | Logbook timing: move completed items immediately or daily | knowledge-based | Partial | completed items leave lists at once | No delay setting. | Partial #55 |
| 62 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | new |

### Test observations

| Test | Result | Observed |
|---|---|---|
| G-inbox | pass | status=inbox shown=1 |
| H-today | pass | When=today shown=true; deadline today shown=true; later When hidden=true |
| H-evening | pass | groups=["From previous days1Add all to My Day Book a dentist check-up","Later today1 Evening callToday 7:00 PMToday 7:00 PM Actions ","Suggestions2 Pay the rentDec 1Nov 30 9:00 AM#exampleP1 My Da"]; manual evening actions=[] |
| H-upcoming | pass | Upcoming: planned=true deadline=true deferred(start)=false; Focus Upcoming has deferred=true |
| H-upcoming-repeat | fail | Upcoming (14 days) rows for weekly repeat=1; calendar month occurrences=4 |
| H-cal-events | pass | ICS-style overlay event in Today=true; all-day event in Upcoming=true (overlay injected the way platform.js ICS feeds register) |
| H-anytime | pass | available=true; deferred hidden=true; someday hidden=true |
| H-someday | pass | status=someday; listed=1; not in Anytime=true |
| G-logbook | pass | completed item listed under a date group=true |
| G-trash | pass | listed in trash=1; restored=true |
| G-areas | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 118<123; projects page groups by area=true |
| H-progress | pass | projects page progress marker=true: ⋮⋮ Refresh the kitchen Choose a paint colour 1/5  |
| G-sections | pass | section=["Prep"]; heading + task shown=true |
| H-project-notes | pass | notes saved=Budget **2k**; shown on project page=true |
| H-project-deadline | pass | due=2026-11-30; shown=true |
| H-project-when | fail | project start 2026-12-01: task in Anytime/Next=1; in Focus=1 |
| G-held-project | pass | someday project task in Next=0; on-hold in Next=0; in Focus=0; still in project=true |
| G-project-complete | pass | {"a":"archived","ta":"done","b":"archived","bc":true,"tb":"archived"}; Logbook completed projects lists it=true |
| H-to-project | pass | new project tasks=["Invite friends","Buy cake"] |
| G-markdown | pass | preview html=<h3>Plan</h3><ul><li><strong>window</strong> seat</li><li><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></li></ul> |
| G-checklist | pass | [["Passport",true],["Charger",false]] |
| H-paste-checklist | fail | steps after pasting 3 lines=["MilkEggsBread"] |
| H-when | pass | planned=2026-11-19; in Upcoming=1; in Today before=0; in Today on the day=1 |
| H-deadline | pass | row shows deadline: "Report due Friday Planned Tomorrow Actions"; overdue grouping=Overdue2 \|true |
| G-multi-reminders | pass | reminders=2; alert fired at 10:05=true |
| G-tags | pass | tags=travel,work; search +travel finds it=true |
| G-nested-tags | pass | +work matches child work/meetings=true |
| H-tag-filter | pass | Next tag filter works=true; filter button on Today=false |
| G-repeat-rules | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| G-repeat-fluid | pass | completed 11-16, due 11-01 weekly fluid → 2026-11-23; quick add "after completion" → {"freq":"month","interval":1,"strategy":"fluid","ends":{"type":"never"}} |
| G-duplicate | pass | copies found=2 |
| G-move | pass | projectId set from drawer=true |
| G-cancel | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-drag-order | pass | before=["One","Two","Three"] after drag=["Three","One","Two"] |
| K-qa-date | pass | title=Send invoice due=2026-11-17T15:00 |
| S-email-in | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| G-share-target | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| H-type-travel | pass | typed "kitch" with no field focused + Enter → project-mwj3e4qi04zis (Refresh the kitchen) |
| G-search | pass | search="cabinet" rows=3 |
| H-palette | pass | palette results include task=true; Enter opened "Paint the cabinet doors" |
| H-keys-things | pass | jumps={"Alt+2":true,"Alt+3":true,"Alt+4":true,"Alt+5":true,"Alt+6":true,"Alt+1":true}; Alt+T → planned=2026-11-16; Space focuses qa |
| G-multiselect | pass | selected=2; bulk status → ["someday","someday"] |
| G-zen | pass | zen class + sidebar display=none |
| H-drag-sidebar | pass | row dragged onto a sidebar project → moved=true; context drop=true; Today/Someday are not drop targets (dropTasks handles kinds project and context only) |
| G-url-add | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |
| S-sync | pass | two devices pushed → server has 2 tasks; later edit wins on pull: "From phone edited" |
| S-sync-pwa | pass | server now has PWA task=true; PWA pulled other device's task=true;  |
| G-dark | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| G-phone | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |

## Changed vs previous report

Previous = docs/BENCH-CLOSED.md (Things 3 section). Only rows that existed before and whose status family changed.

| # | Feature | Previous | Now | Reason |
|---|---|---|---|---|
| 6 | Calendar events shown read-only in Today and Upcoming | Present (fixed) #5 | Partial | Only works in some modes; no event source runnable here. |
| 13 | Projects with a progress pie | Partial #12 | Present | Projects page shows done/total per project and the header shows % done (tested). |
| 18 | Project When date; later projects stay out of Today/Anytime until then | Present #17 | Partial | Test: to-do of a project starting Dec 1 still listed in Next and Focus. |
| 24 | Paste several lines into a checklist to make several items | Partial #21 | Missing | Test: no multi-line paste handling. |
| 25 | When date: the day you plan to do it | Present #22 | Partial | Neither field alone matches When: planned does not leave Anytime; start does not appear in Upcoming. |
| 31 | Filter any list by tag | Present #28 | Partial | Only works in some views. |
| 39 | Quick Entry: a system-wide capture window | Partial #34 | Native — not testable here | Desktop-only code. |
| 44 | Share extension | Partial #39 | Present | PWA share target tested. |
| 45 | Type Travel: start typing anywhere to jump to a list or to-do | Partial #40 | Present | Things keyboard preset: typing with nothing focused opens the jump list (tested). |
| 58 | Widgets | Missing #52 | N/A (web) | Rubric: impossible in a web page, no native implementation. |

10 rows changed status; 7 rows added; 0 removed.

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| — | Closed 2026-11-16 (rows 3, 5, 18, 24, 25, 30, 31, 34): When/Anytime/Upcoming, This Evening, checklist paste, tag shortcuts, project When, repeating projects, tag filter bar, future repeats in Upcoming | Present (fixed) | — |
| 5 | Tags on areas; project tags flowing to their to-dos | Partial | S |
| 7 | Heading actions: archive heading, convert heading to project | Missing | S |
| 8 | Magic Plus (drag to insert) and Quick Entry with Autofill | Missing | L |
| 9 | URL scheme update/show/json commands | Partial | M |
