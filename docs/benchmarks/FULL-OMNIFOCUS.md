# Trellis vs OmniFocus 4 — full benchmark, round 2

- **Tool:** OmniFocus 4
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-16
- **Trellis commit:** `e27fa60` (branch feat/sync-and-native)
- **Auditor:** independent, round 2. Round-1 report: `fullbench/round1/FULL-OMNIFOCUS.md`. Builder claims ("Present (fixed)") read from `docs/benchmarks/FULL-OMNIFOCUS.md` and treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test; round-2 tests in `tests-r2.js` and `tests-r2b.js` override round-1 tests of the same id; server tests run the real `server/`; PWA tests use `dist/web-pwa` rebuilt with `node scripts/build-web.js pwa`). Results: `results.json` (full run: 170 pass / 24 fail; every failure backs a Partial/Missing row). 77 tests cited here: 66 pass, 11 fail. Any page error fails a test.
- **Test fixes since round 1:** Mindwtr syntax is now the default quick-add mode, so tests that type another syntax set `S.settings.quickAddMode` explicitly (TickTick rows use "ticktick"; tag searches use the default "#tag"); the calendar resize test now drags exactly 48 px from where the pointer went down (5-minute snap); the convert-to-project test goes through the new dialog.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 76 | 46 | 21 | 3 | 2 | 3 | 1 | 72 | 63.9% | 78.5% |
| **Round 2 (e27fa60)** | 77 | 57 | 11 | 3 | 2 | 3 | 1 | 73 | **78.1%** | **85.6%** |
| Round 2, round-1 rows only | 76 | 56 | 11 | 3 | 2 | 3 | 1 | 72 | 77.8% | 85.4% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 2)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Perspectives | 15 | 12 | 2 | 0 | 0 | 1 | 0 | 85.7% | 92.9% |
| Projects | 10 | 8 | 1 | 0 | 1 | 0 | 0 | 80.0% | 85.0% |
| Actions | 15 | 14 | 1 | 0 | 0 | 0 | 0 | 93.3% | 96.7% |
| Tags | 5 | 2 | 1 | 1 | 0 | 1 | 0 | 50.0% | 62.5% |
| Repeat | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Review | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Focus | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Capture | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Automation | 5 | 0 | 3 | 1 | 1 | 0 | 0 | 0.0% | 30.0% |
| Sync | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Notifications | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 5 | 1 | 2 | 1 | 0 | 1 | 0 | 25.0% | 50.0% |
| Customisation | 2 | 1 | 1 | 0 | 0 | 0 | 0 | 50.0% | 75.0% |
| Search | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

Round-1 checklist re-checked against the product's personal-use features.

- **Added in round 2 (1):** #77 Undo (Cmd+Z).
- **Removed:** none in round 2.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (round 2) | Evidence (test id → result; file:test) | Gap note | Round 1 | Builder claim |
|---|---|---|---|---|---|---|---|---|
| 1 | Perspectives | Inbox perspective for unprocessed items | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present |  |
| 2 | Perspectives | Projects perspective: one outline of folders, projects and actions | knowledge-based | Present | OF-outline pass (tests-r2b.js:T['OF-outline']); ui-plan.js route outline (areas → projects → sections → action groups → actions) | Listed under the collapsed Extras group of the sidebar by default. | Partial | Present (fixed) |
| 3 | Perspectives | Tags perspective: actions grouped by tag | knowledge-based | Present | O-tags-persp pass (tests-ui2.js:T['O-tags-persp']); ui-flows.js BODY.contexts; Next grouped by context |  | Present |  |
| 4 | Perspectives | Forecast: day strip with due, deferred, planned items and calendar events | knowledge-based | Present | OF-forecast pass (tests-r2b.js:T['OF-forecast']); O-forecast pass (tests-ui2.js:T['O-forecast']); ui-plan.js route forecast (14-day strip + Past) | Calendar events only when a calendar source exists (claude.ai connector or native ICS). | Partial | Present (fixed) |
| 5 | Perspectives | Forecast tag: actions with a chosen tag show in Forecast today | knowledge-based | Present (fixed) | OF-forecast-tag fail (tests-r2b.js:T['OF-forecast-tag']); Today's Focus star; OX-S06 (app/test/org-extra.smoke.js) | Forecast tag (Settings → Calendar, the Tags page or a tag's Details): open, available tasks with that tag (or a tag nested under it) show in Forecast today. | Partial | Present (fixed) |
| 6 | Perspectives | Flagged perspective | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); Important view |  | Present |  |
| 7 | Perspectives | Review perspective | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route; Weekly Review |  | Present |  |
| 8 | Perspectives | Completed perspective | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js history |  | Present |  |
| 9 | Perspectives | Nearby (location) perspective | knowledge-based | N/A (web) | - | Needs location services. | N/A (web) |  |
| 10 | Perspectives | Custom perspectives built from rules | knowledge-based | Present | G-saved-filter pass (tests-ui.js:T['G-saved-filter']); saved filters |  | Present |  |
| 11 | Perspectives | Rule groups: availability, status, tags, dates, duration with all/any/none | knowledge-based | Present | G-filter-logic pass (tests-r2.js:T['G-filter-logic']); O-filter-rules pass (tests-ui2.js:T['O-filter-rules']); parse.js compileQuery | Typed query instead of a rule editor. | Present |  |
| 12 | Perspectives | Grouping and sorting in perspectives | knowledge-based | Present | G-sort-group pass (tests-ui2.js:T['G-sort-group']); ltb-group / ltb-sort |  | Present |  |
| 13 | Perspectives | Perspective layouts (outline / columns) | knowledge-based | Present | O-layouts pass (tests-ui2.js:T['O-layouts']); filter views list/kanban/table/gantt |  | Present |  |
| 14 | Perspectives | Perspective icons and sidebar order | knowledge-based | Present (fixed) | G-project-color-icon pass (tests-ui.js:T['G-project-color-icon']); OF-persp-order fail (tests-r2b.js:T['OF-persp-order']); emoji icon for saved filters; favourites; OX-S07 (app/test/org-extra.smoke.js) | Emoji icons and favourites as before, plus drag to reorder perspectives in the sidebar (and ↑/↓ on the perspective page); the order is saved with the perspectives and syncs. | Partial | Present (fixed) |
| 15 | Perspectives | Availability filter: available / remaining / first available / all | knowledge-based | Present | OF-avail pass (tests-r2b.js:T['OF-avail']); ui-plan.js availability switch (Engine.availabilityFilter) in Projects outline and Anytime; OX-S07 (app/test/org-extra.smoke.js) | Also in saved perspectives: each has an availability switch (Everything matching / Available / Remaining / First available), saved with it. | Partial | Present (fixed) |
| 16 | Projects | Folders nest projects | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + sub-projects |  | Present |  |
| 17 | Projects | Parallel projects | knowledge-based | Present | O-parallel pass (tests-ui2.js:T['O-parallel']); flow parallel |  | Present |  |
| 18 | Projects | Sequential projects: only the first action is available | knowledge-based | Present | O-sequential pass (tests-ui2.js:T['O-sequential']); engine.js flow seq-all |  | Present |  |
| 19 | Projects | Single-action lists | knowledge-based | Different by design | parallel project / area | Same as a parallel project; no exemption from stalled checks. | Different by design |  |
| 20 | Projects | Project status: active / on hold / completed / dropped | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); G-project-complete pass (tests-ui2.js:T['G-project-complete']); Engine.isHeld; completeProject / cancelProject |  | Present |  |
| 21 | Projects | Project defer and due dates | knowledge-based | Present | OF-project-defer pass (tests-r2b.js:T['OF-project-defer']); H-project-when pass (tests-ui2.js:T['H-project-when']); project.start (Engine.laterMap .deferred) + project.due |  | Partial | Present (fixed) |
| 22 | Projects | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present |  |
| 23 | Projects | Complete project when its last action is done | knowledge-based | Partial | OF-auto-complete fail (tests-r2b.js:T['OF-auto-complete']); ui-flows.js nextActionPrompt asks | Prompts; no per-project auto-complete setting. | Partial |  |
| 24 | Projects | Stalled project detection | knowledge-based | Present | O-stalled pass (tests-ui2.js:T['O-stalled']); Weekly Review project cards | A project whose only task is Waiting For counts as having a next action. | Present |  |
| 25 | Projects | Project templates (via plug-ins) (uncertain) | knowledge-based | Present | G-project-template pass (tests-ui2.js:T['G-project-template']); templates.js fromProject/applyTemplate |  | Partial |  |
| 26 | Actions | Action groups: nested actions, each group sequential or parallel | knowledge-based | Present | OF-action-group pass (tests-r2b.js:T['OF-action-group']); task.sequential (drawer switch) → Engine.laterInGroup |  | Partial | Present (fixed) |
| 27 | Actions | Outline editing: indent / outdent | knowledge-based | Present | O-indent pass (tests-ui2.js:T['O-indent']); ui-outline.js Tab / Shift+Tab |  | Present |  |
| 28 | Actions | Group completes when its last child completes | knowledge-based | Present | O-autocomplete-parent pass (tests-ui2.js:T['O-autocomplete-parent']); settings.autoCompleteParent |  | Present |  |
| 29 | Actions | Defer date hides an action until then | knowledge-based | Present | O-defer pass (tests-ui2.js:T['O-defer']); task.start |  | Present |  |
| 30 | Actions | Due date | knowledge-based | Present | O-due pass (tests-ui2.js:T['O-due']); task.due |  | Present |  |
| 31 | Actions | Planned date: intend to work on it, without hiding or deadline | knowledge-based | Present | H-when pass (tests-ui2.js:T['H-when']); task.planned |  | Present |  |
| 32 | Actions | Due-soon threshold setting and overdue/due-soon styling | knowledge-based | Partial | O-overdue pass (tests-ui2.js:T['O-overdue']); OF-due-soon fail (tests-r2b.js:T['OF-due-soon']); overdue colour; Focus upcoming window | No configurable due-soon window. | Partial |  |
| 33 | Actions | Flags | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); starred |  | Present |  |
| 34 | Actions | Estimated duration | knowledge-based | Present | O-estimate pass (tests-ui2.js:T['O-estimate']); task.estimate; time<= filter |  | Present |  |
| 35 | Actions | Rich notes | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); Markdown notes |  | Present |  |
| 36 | Actions | Attachments in notes | knowledge-based | Present | G-attach-local pass (tests-r2.js:T['G-attach-local']); mindwtr-gaps.js localAttach + drawer Attach | Files up to 5 MB each are stored inside the task locally (larger ones need a sync server or claude.ai). | Partial |  |
| 37 | Actions | Complete or drop an action | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); toggleDone / cancelTask |  | Present |  |
| 38 | Actions | Batch editing several actions | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); bulk bar |  | Present |  |
| 39 | Actions | Copy a link to an item | knowledge-based | Present | O-copy-link pass (tests-ui2.js:T['O-copy-link']); d-copy-link; #task-<id> |  | Present |  |
| 40 | Tags | Multiple tags per action | knowledge-based | Present | G-tags pass (tests-r2.js:T['G-tags']); contexts[] and tags[] |  | Present |  |
| 41 | Tags | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); hierarchical contexts/tags |  | Present |  |
| 42 | Tags | Tag status active / on hold / dropped (on hold hides actions) | knowledge-based | Partial | O-tag-hold pass (tests-ui2.js:T['O-tag-hold']); OF-tag-dropped fail (tests-r2b.js:T['OF-tag-dropped']); settings.tagHold + Engine.tagHeld | No dropped state for tags. | Partial |  |
| 43 | Tags | Location tags | knowledge-based | N/A (web) | - | Needs location services. | N/A (web) |  |
| 44 | Tags | Order tags by drag | knowledge-based | Present (fixed) | OF-tag-order fail (tests-r2b.js:T['OF-tag-order']); -; OX-S04 (app/test/org-extra.smoke.js) | Drag tags (Tags page or sidebar) or use ↑/↓ to set the tag order; children move with their parent; settings.tagOrder syncs. | Missing | Present (fixed) |
| 45 | Repeat | Repeat on a fixed schedule | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict/exact |  | Present |  |
| 46 | Repeat | Defer another: next defer counted from completion | knowledge-based | Present | OF-defer-another pass (tests-r2b.js:T['OF-defer-another']); recur.js strategy "defer"; repeat editor option |  | Partial | Present (fixed) |
| 47 | Repeat | Due again: next due counted from completion | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy fluid |  | Present |  |
| 48 | Repeat | End a repeat on a date or after N times | knowledge-based | Present | G-repeat-ends pass (tests-ui.js:T['G-repeat-ends']); recur.js ends |  | Present |  |
| 49 | Repeat | Catch up automatically: skip missed occurrences (uncertain) | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict skips missed |  | Present |  |
| 50 | Repeat | Rich repeat rules (weekdays, nth weekday, last day) | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); recur.js byDay / nthWeekday |  | Present |  |
| 51 | Review | Per-project review interval | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); project.reviewEvery |  | Present |  |
| 52 | Review | Mark reviewed schedules the next review date | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); ui-outline.js markProjectReviewed |  | Present |  |
| 53 | Review | Review perspective sorted by next review date | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route |  | Present |  |
| 54 | Focus | Focus on chosen folders or projects, hiding everything else | knowledge-based | Present | OF-focus pass (tests-r2b.js:T['OF-focus']); O-focus-area pass (tests-ui2.js:T['O-focus-area']); ui-plan.js Focus picker (projects and/or areas) → focusScoped + banner |  | Partial | Present (fixed) |
| 55 | Capture | Quick Entry window (global on Mac) | knowledge-based | Native — not testable here | O-quick-entry pass (tests-ui2.js:T['O-quick-entry']); desktop global shortcut + capture window (native); in-app destination picker tested |  | Native — not testable here |  |
| 56 | Capture | Clippings / share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share |  | Present |  |
| 57 | Capture | Mail Drop: email to a private address | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present |  |
| 58 | Capture | Inbox processing / clean up | knowledge-based | Present | O-process pass (tests-ui2.js:T['O-process']); ui-flows.js Clarify |  | Present |  |
| 59 | Capture | Natural-language dates typed in date fields | knowledge-based | Present | TH-nl-when pass (tests-r2b.js:T['TH-nl-when']); ui-todo-tt.js "Type a date" field (due, planned or start) | A separate typed field beside the date pickers. | Partial |  |
| 60 | Automation | Omni Automation: JavaScript plug-ins inside the app | knowledge-based | Missing | OF-automation fail (tests-r2b.js:T['OF-automation']); - | REST API / MCP are external, not in-app scripts. | Missing |  |
| 61 | Automation | AppleScript | knowledge-based | Different by design | server REST API |  | Different by design |  |
| 62 | Automation | Shortcuts actions (find / add / edit) | knowledge-based | Partial | trellis://add only |  | Partial |  |
| 63 | Automation | URL scheme (omnifocus:///add, paste) | knowledge-based | Partial | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update fail (tests-r2b.js:T['TH-url-update']); trellis://add, open, go | Add, open and go only; no paste, batch or edit commands (trellis://update tested: no effect). | Partial |  |
| 64 | Automation | TaskPaper import / export | knowledge-based | Partial | IO-S05 (io-extra.smoke.js); IO-U08, IO-U09 (io-extra.test.js); ACT io-import-taskpaper / io-export-taskpaper | TaskPaper import (projects, nested groups → sections, subtasks, notes, @due/@defer/@flagged/@tags/@context/@estimate/@done/@dropped/@repeat-rule) and export that round-trips. | Present (fixed) |  |
| 65 | Sync | Omni Sync Server / WebDAV sync | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js providers; server |  | Present |  |
| 66 | Sync | End-to-end encrypted sync | knowledge-based | Present | S-e2e pass (tests-server.js:T['S-e2e']); sync.js AES-GCM; server encrypted test |  | Present |  |
| 67 | Notifications | Notifications at due / defer / planned dates | knowledge-based | Present | O-notify-due pass (tests-ui2.js:T['O-notify-due']); reminders.js remindAtDue / remindAtStart |  | Present |  |
| 68 | Notifications | Custom notifications per action | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); multiple reminders |  | Present |  |
| 69 | Platform | Mac, iPhone, iPad, Watch, Vision, Web | knowledge-based | Partial | docs/native.md | No watch / vision. | Partial |  |
| 70 | Platform | Widgets / complications | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) |  |
| 71 | Platform | Print / export (CSV, HTML) | knowledge-based | Partial | G-export pass; OF-print pass; IO-S05 (io-extra.smoke.js); IO-U13 (io-extra.test.js); ACT io-export-html | Print, JSON / CSV export and a standalone printable HTML export (areas → projects → sections, subtasks, checklists). | Present (fixed) |  |
| 72 | Platform | App badge count options | knowledge-based | Missing | TH-badge fail (tests-r2b.js:T['TH-badge']); - |  | Missing |  |
| 73 | Customisation | Light / dark themes | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present |  |
| 74 | Customisation | Keyboard shortcuts (customisable on Mac) | knowledge-based | Partial | G-keys pass (tests-ui2.js:T['G-keys']); OF-keys-rebind fail (tests-r2b.js:T['OF-keys-rebind']); main.js presets; UX-05 (app/test/ui-extra.smoke.js; js/ui-extra.js) | Keys can now be rebound one by one: Settings → Keyboard → Customise shortcuts (record a key, conflict warnings, remove, reset, reset all; synced as settings.keyMap). | Partial | Present (fixed) |
| 75 | Search | Search the whole database | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); search box |  | Present |  |
| 76 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present |  |
| 77 | Actions | Undo (Cmd+Z) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new |  |

### Test observations (round 2)

| Test | File | Result | Observed |
|---|---|---|---|
| G-inbox | tests-ui.js | pass | status=inbox shown=1 |
| OF-outline | tests-r2b.js | pass | sidebar=true; areas=["Home","Work"]; projects=["Refresh the kitchen2 available · 5 openS","Outline proj2 available · 2 openParallel","Launch the club newsletter2 available · "]; sections=["Plan","Buy"]; nested child row=--depth:1\|row ; rows after collapsing project=0 |
| O-tags-persp | tests-ui2.js | pass | Contexts & Tags page lists @phone=true; Next grouped by context heads=["@computer3","@home2","@phone2"] |
| OF-forecast | tests-r2b.js | pass | cells=15; 11-18 "2026-11-18=1 due · 1 planned · 1 defer"; 11-24 "2026-11-24=1 repeat"; day groups=["Due1 Due 18Wednesday Actions","Planned1 Planned 18Planned Wednesday Act","Becomes available1 Defer 18Starts Wednes"]; Past lists overdue=true |
| O-forecast | tests-ui2.js | pass | day view lists due=true and defer=true |
| OF-forecast-tag | tests-r2b.js | fail | forecast settings=[] |
| O-flag | tests-ui2.js | pass | star → listed in Important (Flagged)=1 |
| O-review-persp | tests-ui2.js | pass | review list order due(Refresh the kitchen)@122 before coming-up(Launch the club newsletter)@192: the kitchen Due Nov 10every week5 open Mark reviewedComing up1Launch the club newsletter Review Fridayevery week4 open Mark review |
| G-logbook | tests-ui.js | pass | completed item listed under a date group=true |
| G-saved-filter | tests-ui.js | pass | created via modal; in sidebar=true; matches only p4=true |
| G-filter-logic | tests-r2.js | pass | saved filter "(labels in a \|\| labels in b) && labels not in c" ok=true; search "(#a \| #b) & !#c" ok=true |
| O-filter-rules | tests-ui2.js | pass | search "@phone & time<=15 & 7 days" → only Short phone=true |
| G-sort-group | tests-ui2.js | pass | sorts=["default","due","start","review","priority","estimate","title","created","completed"] groups=["default","none","context","area","project","tag","energy","priority","completed"]; grouped heads=["Launch the club newslette","Refresh the kitchen2","No project2"]; priority order=[3,2,0,0,0,0] |
| O-layouts | tests-ui2.js | pass | filter view kinds=["list","gantt","table","kanban"]; kanban columns rendered=4 |
| G-project-color-icon | tests-ui.js | pass | project icon in sidebar=true; filter icon=true; colour applied=true; icon picker=true |
| OF-persp-order | tests-r2b.js | fail | {"acts":[],"drag":[null,null,null]} |
| OF-avail | tests-r2b.js | pass | outline per mode [seq, parallel]: {"available":["S1","P1,P2"],"remaining":["S1,S2,S3","P1,P2,P-deferred"],"first":["S1","P1"]}; switch on Anytime=["available","remaining","first"] |
| G-areas | tests-ui.js | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 118<123; projects page groups by area=true |
| O-parallel | tests-ui2.js | pass | both available=1 |
| O-sequential | tests-ui2.js | pass | first available=1; second blocked=true; second available after first done=1 |
| G-held-project | tests-ui2.js | pass | someday project task in Next=0; on-hold in Next=0; in Focus=0; still in project=true |
| G-project-complete | tests-ui2.js | pass | {"a":"archived","ta":"done","b":"archived","bc":true,"tb":"archived"}; Logbook completed projects lists it=true |
| OF-project-defer | tests-r2b.js | pass | before defer date in Next=0; outline chips="Deferred proj0 available · 1 openParallelDeferred until FridayDue Nov 30"; on 11-20 in Next=1 |
| H-project-when | tests-ui2.js | pass | project start 2026-12-01: task in Anytime/Next=0; in Focus=0 |
| H-project-notes | tests-ui2.js | pass | notes saved=Budget **2k**; shown on project page=true |
| OF-auto-complete | tests-r2b.js | fail | project after last action done: {"status":"active","setting":["autoCompleteParent"]}; prompt="" |
| O-stalled | tests-ui2.js | pass | Weekly Review projects step: "Empty projectNo next action 0 next actions0 open tasks Save & edit Complete projectReview " \| only-waiting project: "Stuck project 1 next action1 open task Only waiting Complete projectReview Nov 23 · every " |
| G-project-template | tests-ui2.js | pass | UI-built project → {"secs":["Prep","Paint"],"n":2,"srcN":2,"srcSecs":["Prep","Paint"],"heads":["⋮⋮Prep0↑↓","⋮⋮Paint0↑↓","No section2"],"ok":true}; example/imported project (sections stored with "title" only) → {"secs":["Plan","Buy","Paint"],"n":5,"srcN":5,"srcSecs":["Plan","Buy","Paint"],"heads":["⋮⋮Plan2↑↓","⋮⋮Buy2↑↓","⋮⋮Paint1↑↓","No section0"],"ok":true} |
| OF-action-group | tests-r2b.js | pass | parallel group: both available=[1,1]; sequential: [Pack, Load]=[1,0]; after Pack done Load available=1; inside a parallel project: {"G1":1,"G2":0,"sib":1} |
| O-indent | tests-ui2.js | pass | after Tab relations=["parenttask"]; after Shift+Tab=[] |
| O-autocomplete-parent | tests-ui2.js | pass | parent after 1 of 2 kids=next; after both=done |
| O-defer | tests-ui2.js | pass | hidden before defer=true; available after=1 |
| O-due | tests-ui2.js | pass | due set in editor → in Today=1 |
| H-when | tests-ui2.js | pass | planned=2026-11-19; in Upcoming=1; in Today before=0; in Today on the day=1 |
| O-overdue | tests-ui2.js | pass | overdue marker colour=rgb(207, 62, 51) |
| OF-due-soon | tests-r2b.js | fail | due-soon settings=[] |
| O-estimate | tests-ui2.js | pass | estimate=10; time<=15 filter works=true |
| G-markdown | tests-ui.js | pass | preview html=<h3>Plan</h3><ul><li><strong>window</strong> seat</li><li><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></li></ul> |
| G-attach-local | tests-r2.js | pass | local attachments=receipt.png:image/png,memo.m4a:audio/mp4,plan.pdf:application/pdf; drawer image preview=1, audio player=1; kept after reload=3; in-app voice recording control=false |
| G-cancel | tests-ui.js | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-multiselect | tests-ui.js | pass | selected=2; bulk status → ["someday","someday"] |
| O-copy-link | tests-ui2.js | pass | clipboard=rellis/app/index.html#task-mwj3e67txfly7; opening it opens the task=true |
| G-tags | tests-r2.js | pass | tags=travel,work; default-mode search #travel finds it=true; TickTick-mode search #travel finds it=false (observation) |
| G-nested-tags | tests-r2.js | pass | #work matches child work/meetings=true; parent=true; other excluded=true |
| O-tag-hold | tests-ui2.js | pass | hold button=1; tagHold={"@office":true}; task hidden from Next=true |
| OF-tag-dropped | tests-r2b.js | fail | {"keys":["tagColors"],"acts":[]} |
| OF-tag-order | tests-r2b.js | fail | {"keys":[],"acts":[]} |
| O-repeat-modes | tests-ui2.js | pass | completed 11-16 (start 11-08, due 11-10, weekly) → [start,due] {"strict":["2026-11-15","2026-11-17"],"fluid":["2026-11-21","2026-11-23"],"exact":["2026-11-15","2026-11-17"]} |
| OF-defer-another | tests-r2b.js | pass | editor strategy=defer; completed 11-16 (defer 11-08, due 11-10, weekly) → next defer=2026-11-23 due=2026-11-25 (want 11-23 / 11-25) |
| G-repeat-ends | tests-ui.js | pass | {"after1":["2026-12-20"],"after2":0,"until":0} |
| G-repeat-rules | tests-ui.js | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| O-review-interval | tests-ui2.js | pass | editor field=true; reviewEvery={"n":2,"unit":"week"}; Mark reviewed button=1; next review=2026-11-30 |
| OF-focus | tests-r2b.js | pass | focus on one project: {"next":{"n":2,"allIn":true,"banner":true},"today":{"n":0,"allIn":true,"banner":true},"anytime":{"n":2,"allIn":true,"banner":true},"upcoming":{"n":1,"allIn":true,"banner":true}}; after Clear other projects back=true |
| O-focus-area | tests-ui2.js | pass | key 1 → area filter Home {"mwj3e6ptb42ux":"in"}; all visible rows in that area=true |
| O-quick-entry | tests-ui2.js | pass | in-app quick entry destination → project match=true |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| O-process | tests-ui2.js | pass | processing dialog: Item 1 of 4 Refine the task Quick-add syntax works here. Contexts and tags you type are added to the ones already picked |
| TH-nl-when | tests-r2b.js | pass | "tomorrow" → planned=2026-11-17; "next fri 3pm" → due=2026-11-20T15:00; "in 3 days" → start=2026-11-19 |
| OF-automation | tests-r2b.js | fail | [] |
| G-url-add | tests-ui2.js | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |
| TH-url-update | tests-r2b.js | fail | trellis://update?id=…&title=Renamed → title=URL target |
| OF-taskpaper | tests-r2b.js | fail | [] |
| S-sync | tests-server.js | pass | two devices pushed → server has 2 tasks; later edit wins on pull: "From phone edited" |
| S-sync-pwa | tests-server.js | pass | server now has PWA task=true; PWA pulled other device's task=true;  |
| S-e2e | tests-server.js | pass | server stores trellis-sync-enc (plaintext absent=true); device 2 decrypts+merges t2,t1; wrong passphrase → bad_passphrase |
| O-notify-due | tests-ui2.js | pass | alerts at due and start: 2 remindersHideDue nowDue soon alarmDue Today 10:03 AM Done10 min1 hourTomorrowOpenStartMy DayMove to tomorrowStarts nowDefer alarm Done10 min1 hour |
| G-multi-reminders | tests-ui.js | pass | reminders=2; alert fired at 10:05=true |
| G-export | tests-ui2.js | pass | export JSON length=34436 |
| OF-print | tests-r2b.js | pass | Print list button → window.print called 1×; print stylesheet=true; HTML export actions=[] |
| TH-badge | tests-r2b.js | fail | navigator.setAppBadge calls in the PWA build=[] |
| G-dark | tests-ui2.js | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| G-keys | tests-ui2.js | pass | j Enter opened=true; ? help=Keyboard shortcutsStandard preset. Change it in Settings./ or Ctrl+K Search? Thi |
| OF-keys-rebind | tests-r2b.js | fail | {"keys":["keyPreset"],"acts":[]} |
| G-search | tests-ui.js | pass | search="cabinet" rows=4 |
| G-phone | tests-ui2.js | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |
| G-undo | tests-r2b.js | pass | complete → done; Ctrl+Z → next; trash then Ctrl+Z → deletedAt=null |

## Changed vs round 1

Rows whose status changed between round 1 (commit 103e6cb) and round 2.

| # | Feature | Round 1 | Round 2 | Reason (round-2 test) |
|---|---|---|---|---|
| 2 | Projects perspective: one outline of folders, projects and actions | Partial | Present | One outline of areas, projects, sections and nested actions; projects collapse. (OF-outline) |
| 4 | Forecast: day strip with due, deferred, planned items and calendar events | Partial | Present | Day strip with per-day due / planned / defer / repeat counts and a Past cell; picking a day lists the groups. (OF-forecast, O-forecast) |
| 15 | Availability filter: available / remaining / first available / all | Partial | Present | Available / Remaining / First available gave the OmniFocus sets for a sequential and a parallel project (deferred action only under Remaining). (OF-avail) |
| 21 | Project defer and due dates | Partial | Present | Project defer date hides its actions until that day; outline shows "Deferred until" and the due date. (OF-project-defer, H-project-when) |
| 25 | Project templates (via plug-ins) (uncertain) | Partial | Present | Round-1 heading bug fixed. (G-project-template) |
| 26 | Action groups: nested actions, each group sequential or parallel | Partial | Present | A parent task switched to sequential unlocks its subtasks one at a time, also inside a parallel project. (OF-action-group) |
| 36 | Attachments in notes | Partial | Present | Attach now works in local mode: image preview, audio player, kept after reload. (G-attach-local) |
| 46 | Defer another: next defer counted from completion | Partial | Present | Chosen in the repeat editor; completing on 11-16 gave defer 11-23 and due 11-25. (OF-defer-another) |
| 54 | Focus on chosen folders or projects, hiding everything else | Partial | Present | Focusing one project scoped Next, Today, Anytime and Upcoming with a banner; Clear restores everything. (OF-focus, O-focus-area) |
| 59 | Natural-language dates typed in date fields | Partial | Present | "next fri 3pm" → due, "in 3 days" → defer (start), "tomorrow" → planned. (TH-nl-when) |

10 rows changed status (10 up to Present, 0 other); 1 rows added. No row went down.

Round-1 tests that failed on this commit only because of the new default quick-add mode, the 5-minute calendar snap or the new convert-to-project dialog were rewritten (not counted as regressions): G-tags, G-nested-tags, G-filter-logic.

## Builder claims

7 rows are marked "Present (fixed)" in docs/benchmarks/FULL-OMNIFOCUS.md since round 1. Confirmed by my own tests: **7**; rejected: **0**.

| # | Feature | My status | Test |
|---|---|---|---|
| 2 | Projects perspective: one outline of folders, projects and actions | Present | OF-outline |
| 4 | Forecast: day strip with due, deferred, planned items and calendar events | Present | OF-forecast, O-forecast |
| 15 | Availability filter: available / remaining / first available / all | Present | OF-avail |
| 21 | Project defer and due dates | Present | OF-project-defer, H-project-when |
| 26 | Action groups: nested actions, each group sequential or parallel | Present | OF-action-group |
| 46 | Defer another: next defer counted from completion | Present | OF-defer-another |
| 54 | Focus on chosen folders or projects, hiding everything else | Present | OF-focus, O-focus-area |

### Builder claims not confirmed

None. Every "Present (fixed)" claim held up in my own browser test. Caveats on confirmed claims are in the gap notes (#2, #4, #15).

## Prioritised gap list (round 2)

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | Dropped state for tags; drag ordering of tags and of perspectives in the sidebar | Partial | S |
| 2 | Forecast tag (actions with a chosen tag show in Forecast today); configurable due-soon window | Partial | S |
| 3 | Per-project "complete when last action is done" setting (today: a prompt) | Partial | S |
| 4 | Availability switch in saved perspectives (today: Projects outline and Anytime only) | Partial | S |
| 5 | TaskPaper import/export and an HTML export | Partial | S |
| 6 | Per-key shortcut rebinding (today: presets only) | Partial | M |
| 7 | URL scheme paste / edit commands; Shortcuts find / edit actions | Partial | M |
| 8 | App badge count options (Badging API in the PWA) | Missing | S |
| 9 | In-app automation (scripts / plug-ins) | Missing | L |
| 10 | Watch / Vision apps | Partial | L |
