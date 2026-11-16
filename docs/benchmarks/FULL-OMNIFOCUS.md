# Trellis vs OmniFocus 4 — full benchmark

- **Tool:** OmniFocus 4
- **Source basis:** knowledge-based (the product's help site is unreachable from this environment; checklist from my own knowledge of the product as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-16
- **Trellis commit:** `103e6cb` (branch feat/sync-and-native)
- **Auditor:** independent; statuses per fullbench/RUBRIC.md. Previous report (docs/BENCH-CLOSED.md) used only as a starting checklist.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright, Chromium, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test; phone checks at 400×860, dark checks with `colorScheme: 'dark'`; server tests start the real `server/` app on a random local port; share-target, URL-scheme and PWA-sync tests use `dist/web-pwa` built with `node scripts/build-web.js pwa`). Results: `results.json`. 56 tests cited by this checklist: 54 pass, 2 fail (failing tests back Partial/Missing rows only). Any page error fails a test.

> **Update 2026-11-16 (fixes):** rows marked "Present (fixed)" were closed after this audit and are proven by `app/test/things-of.smoke.js` (check ids `TO-*`, 54 checks), `app/test/plan-engine.test.js` and `app/test/recur.test.js`, plus a rerun of the auditor runner (`H-project-when` now passes; `O-repeat-modes` unchanged). Scores below are recomputed.

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 76 | 53 | 14 | 3 | 2 | 3 | 1 | 72 | **73.6%** | **83.3%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Perspectives | 15 | 12 | 2 | 0 | 0 | 1 | 0 | 85.7% | 92.9% |
| Projects | 10 | 7 | 2 | 0 | 1 | 0 | 0 | 70.0% | 80.0% |
| Actions | 14 | 12 | 2 | 0 | 0 | 0 | 0 | 85.7% | 92.9% |
| Tags | 5 | 2 | 1 | 1 | 0 | 1 | 0 | 50.0% | 62.5% |
| Repeat | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Review | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Focus | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Capture | 5 | 3 | 1 | 0 | 0 | 0 | 1 | 75.0% | 87.5% |
| Automation | 5 | 0 | 3 | 1 | 1 | 0 | 0 | 0.0% | 30.0% |
| Sync | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Notifications | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 5 | 1 | 2 | 1 | 0 | 1 | 0 | 25.0% | 50.0% |
| Customisation | 2 | 1 | 1 | 0 | 0 | 0 | 0 | 50.0% | 75.0% |
| Search | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

Required areas checked against the checklist before scoring. Added rows are marked "new" in the Previous column of the full table below.

- **Added (3):** #28 Group completes when its last child completes; #75 Search the whole database; #76 Works on a phone-width screen.
- **Removed (0):** none.
- Rows previously split as Partial for "native only" are now scored Native — not testable here when the native code exists, or N/A (web) when nothing exists natively and a web page cannot do it (widgets, watch apps).

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id → result; file:function) | Gap note | Previous |
|---|---|---|---|---|---|---|---|
| 1 | Perspectives | Inbox perspective for unprocessed items | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present #1 |
| 2 | Perspectives | Projects perspective: one outline of folders, projects and actions | knowledge-based | Present (fixed) | TO-outline pass (app/test/things-of.smoke.js); route outline (ui-plan.js BODY.outline): areas → projects → sections → action groups → actions, collapsible |  | Partial #2 |
| 3 | Perspectives | Tags perspective: actions grouped by tag | knowledge-based | Present | O-tags-persp pass (tests-ui2.js:T['O-tags-persp']); ui-flows.js BODY.contexts; Next grouped by context |  | Present #3 |
| 4 | Perspectives | Forecast: day strip with due, deferred, planned items and calendar events | knowledge-based | Present (fixed) | TO-forecast pass (app/test/things-of.smoke.js); route forecast: 14-day strip + Past due with per-day counts of due, planned, defer, repeats and events; clicking a day lists them |  | Partial #4 |
| 5 | Perspectives | Forecast tag: actions with a chosen tag show in Forecast today | knowledge-based | Partial | Today's Focus star | No tag-driven rule. | Partial #5 |
| 6 | Perspectives | Flagged perspective | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); Important view |  | Present #6 |
| 7 | Perspectives | Review perspective | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route; Weekly Review |  | Present #7 |
| 8 | Perspectives | Completed perspective | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js history |  | Present #8 |
| 9 | Perspectives | Nearby (location) perspective | knowledge-based | N/A (web) | - | Needs location services. | N/A #9 |
| 10 | Perspectives | Custom perspectives built from rules | knowledge-based | Present | G-saved-filter pass (tests-ui.js:T['G-saved-filter']); saved filters |  | Present #10 |
| 11 | Perspectives | Rule groups: availability, status, tags, dates, duration with all/any/none | knowledge-based | Present | G-filter-logic pass (tests-ui.js:T['G-filter-logic']); O-filter-rules pass (tests-ui2.js:T['O-filter-rules']); parse.js compileQuery | Typed query instead of a rule editor. | Present #11 |
| 12 | Perspectives | Grouping and sorting in perspectives | knowledge-based | Present | G-sort-group pass (tests-ui2.js:T['G-sort-group']); ltb-group / ltb-sort |  | Present #12 |
| 13 | Perspectives | Perspective layouts (outline / columns) | knowledge-based | Present | O-layouts pass (tests-ui2.js:T['O-layouts']); filter views list/kanban/table/gantt |  | Present #13 |
| 14 | Perspectives | Perspective icons and sidebar order | knowledge-based | Partial | G-project-color-icon pass (tests-ui.js:T['G-project-color-icon']); emoji icon for saved filters; favourites | No drag ordering of perspectives in the sidebar. | Partial #14 |
| 15 | Perspectives | Availability filter: available / remaining / first available / all | knowledge-based | Present (fixed) | TO-avail pass (app/test/things-of.smoke.js); Available / Remaining / First available switch in Projects outline and Anytime (Engine.availabilityFilter) |  | Partial #15 |
| 16 | Projects | Folders nest projects | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + sub-projects |  | Present #16 |
| 17 | Projects | Parallel projects | knowledge-based | Present | O-parallel pass (tests-ui2.js:T['O-parallel']); flow parallel |  | Present #17 |
| 18 | Projects | Sequential projects: only the first action is available | knowledge-based | Present | O-sequential pass (tests-ui2.js:T['O-sequential']); engine.js flow seq-all |  | Present #18 |
| 19 | Projects | Single-action lists | knowledge-based | Different by design | parallel project / area | Same as a parallel project; no exemption from stalled checks. | Different by design #19 |
| 20 | Projects | Project status: active / on hold / completed / dropped | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); G-project-complete pass (tests-ui2.js:T['G-project-complete']); Engine.isHeld; completeProject / cancelProject |  | Present (fixed) #20 |
| 21 | Projects | Project defer and due dates | knowledge-based | Present (fixed) | TO-project-when pass (app/test/things-of.smoke.js); H-project-when pass (rerun); project.start defers the whole project (Engine.laterMap .deferred); project.due |  | Present #21 |
| 22 | Projects | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present #22 |
| 23 | Projects | Complete project when its last action is done | knowledge-based | Partial | ui-flows.js nextActionPrompt asks | Prompts; no per-project auto-complete setting. | Partial #23 |
| 24 | Projects | Stalled project detection | knowledge-based | Present | O-stalled pass (tests-ui2.js:T['O-stalled']); Weekly Review project cards | A project whose only task is Waiting For counts as having a next action. | Present #24 |
| 25 | Projects | Project templates (via plug-ins) (uncertain) | knowledge-based | Partial | G-project-template fail (tests-ui2.js:T['G-project-template']); templates.js | Bug: headings of imported/example projects come back as "Untitled section". | Present (fixed) #25 |
| 26 | Actions | Action groups: nested actions, each group sequential or parallel | knowledge-based | Present (fixed) | TO-action-group pass (app/test/things-of.smoke.js); task.sequential (drawer switch) → Engine.laterInGroup; plan-engine.test.js |  | Partial #26 |
| 27 | Actions | Outline editing: indent / outdent | knowledge-based | Present | O-indent pass (tests-ui2.js:T['O-indent']); ui-outline.js Tab / Shift+Tab |  | Present (fixed) #27 |
| 28 | Actions | Group completes when its last child completes | knowledge-based | Present | O-autocomplete-parent pass (tests-ui2.js:T['O-autocomplete-parent']); settings.autoCompleteParent |  | new |
| 29 | Actions | Defer date hides an action until then | knowledge-based | Present | O-defer pass (tests-ui2.js:T['O-defer']); task.start |  | Present #28 |
| 30 | Actions | Due date | knowledge-based | Present | O-due pass (tests-ui2.js:T['O-due']); task.due |  | Present #29 |
| 31 | Actions | Planned date: intend to work on it, without hiding or deadline | knowledge-based | Present | H-when pass (tests-ui2.js:T['H-when']); task.planned |  | Present (fixed) #30 |
| 32 | Actions | Due-soon threshold setting and overdue/due-soon styling | knowledge-based | Partial | O-overdue pass (tests-ui2.js:T['O-overdue']); overdue colour; Focus upcoming window | No configurable due-soon window. | Partial #31 |
| 33 | Actions | Flags | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); starred |  | Present #32 |
| 34 | Actions | Estimated duration | knowledge-based | Present | O-estimate pass (tests-ui2.js:T['O-estimate']); task.estimate; time<= filter |  | Present #33 |
| 35 | Actions | Rich notes | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); Markdown notes |  | Present #34 |
| 36 | Actions | Attachments in notes | knowledge-based | Partial | uploadFiles (CAP.assets) | Only inside claude.ai. | Partial #35 |
| 37 | Actions | Complete or drop an action | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); toggleDone / cancelTask |  | Present #36 |
| 38 | Actions | Batch editing several actions | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); bulk bar |  | Present #37 |
| 39 | Actions | Copy a link to an item | knowledge-based | Present | O-copy-link pass (tests-ui2.js:T['O-copy-link']); d-copy-link; #task-<id> |  | Present #38 |
| 40 | Tags | Multiple tags per action | knowledge-based | Present | G-tags pass (tests-ui.js:T['G-tags']); contexts[] and tags[] |  | Present #39 |
| 41 | Tags | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-ui.js:T['G-nested-tags']); hierarchical contexts/tags |  | Present #40 |
| 42 | Tags | Tag status active / on hold / dropped (on hold hides actions) | knowledge-based | Partial | O-tag-hold pass (tests-ui2.js:T['O-tag-hold']); settings.tagHold + Engine.tagHeld | No dropped state for tags. | Present (fixed) #41 |
| 43 | Tags | Location tags | knowledge-based | N/A (web) | - | Needs location services. | N/A #42 |
| 44 | Tags | Order tags by drag | knowledge-based | Missing | - |  | Missing #43 |
| 45 | Repeat | Repeat on a fixed schedule | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict/exact |  | Present #44 |
| 46 | Repeat | Defer another: next defer counted from completion | knowledge-based | Present (fixed) | TO-defer-another pass (app/test/things-of.smoke.js); recur.test.js defer cases; Recur strategy "defer" (start = completion + interval, due shifted by the same delta); repeat editor option |  | Present #45 |
| 47 | Repeat | Due again: next due counted from completion | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy fluid |  | Partial #46 |
| 48 | Repeat | End a repeat on a date or after N times | knowledge-based | Present | G-repeat-ends pass (tests-ui.js:T['G-repeat-ends']); recur.js ends |  | Present #47 |
| 49 | Repeat | Catch up automatically: skip missed occurrences (uncertain) | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict skips missed |  | Present #48 |
| 50 | Repeat | Rich repeat rules (weekdays, nth weekday, last day) | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); recur.js byDay / nthWeekday |  | Present #49 |
| 51 | Review | Per-project review interval | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); project.reviewEvery |  | Present (fixed) #50 |
| 52 | Review | Mark reviewed schedules the next review date | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); ui-outline.js markProjectReviewed |  | Present (fixed) #51 |
| 53 | Review | Review perspective sorted by next review date | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route |  | Present (fixed) #52 |
| 54 | Focus | Focus on chosen folders or projects, hiding everything else | knowledge-based | Present (fixed) | TO-focus pass (app/test/things-of.smoke.js); Focus picker (projects and/or areas) scopes every list (areaFiltered → focusScoped); banner with Clear focus |  | Present #53 |
| 55 | Capture | Quick Entry window (global on Mac) | knowledge-based | Native — not testable here | O-quick-entry pass (tests-ui2.js:T['O-quick-entry']); desktop global shortcut + capture window (native); in-app destination picker tested |  | Partial #54 |
| 56 | Capture | Clippings / share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share |  | Partial #55 |
| 57 | Capture | Mail Drop: email to a private address | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present (fixed) #56 |
| 58 | Capture | Inbox processing / clean up | knowledge-based | Present | O-process pass (tests-ui2.js:T['O-process']); ui-flows.js Clarify |  | Present #57 |
| 59 | Capture | Natural-language dates typed in date fields | knowledge-based | Partial | quick add parse; drawer date pickers | Drawer fields are pickers. | Partial #58 |
| 60 | Automation | Omni Automation: JavaScript plug-ins inside the app | knowledge-based | Missing | - | REST API / MCP are external, not in-app scripts. | Missing #59 |
| 61 | Automation | AppleScript | knowledge-based | Different by design | server REST API |  | Different by design #60 |
| 62 | Automation | Shortcuts actions (find / add / edit) | knowledge-based | Partial | trellis://add only |  | Partial #61 |
| 63 | Automation | URL scheme (omnifocus:///add, paste) | knowledge-based | Partial | G-url-add pass (tests-ui2.js:T['G-url-add']); trellis://add, open, go | No paste / batch or edit commands. | Partial #62 |
| 64 | Automation | TaskPaper import / export | knowledge-based | Partial | parseBatch indented paste; JSON/CSV export | No TaskPaper syntax. | Partial #63 |
| 65 | Sync | Omni Sync Server / WebDAV sync | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js providers; server |  | Present #64 |
| 66 | Sync | End-to-end encrypted sync | knowledge-based | Present | S-e2e pass (tests-server.js:T['S-e2e']); sync.js AES-GCM; server encrypted test |  | Present #65 |
| 67 | Notifications | Notifications at due / defer / planned dates | knowledge-based | Present | O-notify-due pass (tests-ui2.js:T['O-notify-due']); reminders.js remindAtDue / remindAtStart |  | Present #66 |
| 68 | Notifications | Custom notifications per action | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); multiple reminders |  | Present #67 |
| 69 | Platform | Mac, iPhone, iPad, Watch, Vision, Web | knowledge-based | Partial | docs/native.md | No watch / vision. | Partial #68 |
| 70 | Platform | Widgets / complications | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | Missing #69 |
| 71 | Platform | Print / export (CSV, HTML) | knowledge-based | Partial | G-export pass (tests-ui2.js:T['G-export']); JSON / Mindwtr CSV export | No print or HTML export. | Partial #70 |
| 72 | Platform | App badge count options | knowledge-based | Missing | - |  | Missing #71 |
| 73 | Customisation | Light / dark themes | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present #72 |
| 74 | Customisation | Keyboard shortcuts (customisable on Mac) | knowledge-based | Partial | G-keys pass (tests-ui2.js:T['G-keys']); main.js presets | Presets only; keys cannot be rebound one by one. | Present #73 |
| 75 | Search | Search the whole database | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); search box |  | new |
| 76 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | new |

### Test observations

| Test | Result | Observed |
|---|---|---|
| G-inbox | pass | status=inbox shown=1 |
| O-tags-persp | pass | Contexts & Tags page lists @phone=true; Next grouped by context heads=["@computer3","@home2","@phone2"] |
| O-forecast | pass | day view lists due=true and defer=true |
| O-flag | pass | star → listed in Important (Flagged)=1 |
| O-review-persp | pass | review list order due(Refresh the kitchen)@122 before coming-up(Launch the club newsletter)@192: the kitchen Due Nov 10every week5 open Mark reviewedComing up1Launch the club newsletter Review Fridayevery week4 open Mark review |
| G-logbook | pass | completed item listed under a date group=true |
| G-saved-filter | pass | created via modal; in sidebar=true; matches only p4=true |
| G-filter-logic | pass | saved filter "(labels in a \|\| labels in b) && labels not in c" → Alpha=true Beta=true Gamma excluded=true; search "(+a \| +b) & !+c" same=true |
| O-filter-rules | pass | search "@phone & time<=15 & 7 days" → only Short phone=true |
| G-sort-group | pass | sorts=["default","due","start","review","priority","estimate","title","created","completed"] groups=["default","none","context","area","project","tag","energy","priority","completed"]; grouped heads=["Launch the club newslette","Refresh the kitchen2","No project2"]; priority order=[3,2,0,0,0,0] |
| O-layouts | pass | filter view kinds=["list","gantt","table","kanban"]; kanban columns rendered=4 |
| G-project-color-icon | pass | project icon in sidebar=true; filter icon=true; colour applied=true; icon picker=true |
| G-areas | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 118<123; projects page groups by area=true |
| O-parallel | pass | both available=1 |
| O-sequential | pass | first available=1; second blocked=true; second available after first done=1 |
| G-held-project | pass | someday project task in Next=0; on-hold in Next=0; in Focus=0; still in project=true |
| G-project-complete | pass | {"a":"archived","ta":"done","b":"archived","bc":true,"tb":"archived"}; Logbook completed projects lists it=true |
| H-project-when | fail | project start 2026-12-01: task in Anytime/Next=1; in Focus=1 |
| H-project-notes | pass | notes saved=Budget **2k**; shown on project page=true |
| O-stalled | pass | Weekly Review projects step: "Empty projectNo next action 0 next actions0 open tasks Save & edit Complete projectReview " \| only-waiting project: "Stuck project 1 next action1 open task Only waiting Complete projectReview Nov 23 · every " |
| G-project-template | fail | UI-built project → {"secs":["Prep","Paint"],"n":2,"srcN":2,"srcSecs":["Prep","Paint"],"heads":["⋮⋮Prep0↑↓","⋮⋮Paint0↑↓","No section2"],"ok":true}; example/imported project (sections stored with "title" only) → {"secs":["","",""],"n":5,"srcN":5,"srcSecs":["Plan","Buy","Paint"],"heads":["⋮⋮Untitled section2↑","⋮⋮Untitled section2↑","⋮⋮Untitled section1↑","No section0"],"ok":false} |
| G-subtasks | pass | child listed under parent=true; nesting marker=--depth:1row 1 |
| O-indent | pass | after Tab relations=["parenttask"]; after Shift+Tab=[] |
| O-autocomplete-parent | pass | parent after 1 of 2 kids=next; after both=done |
| O-defer | pass | hidden before defer=true; available after=1 |
| O-due | pass | due set in editor → in Today=1 |
| H-when | pass | planned=2026-11-19; in Upcoming=1; in Today before=0; in Today on the day=1 |
| O-overdue | pass | overdue marker colour=rgb(207, 62, 51) |
| O-estimate | pass | estimate=10; time<=15 filter works=true |
| G-markdown | pass | preview html=<h3>Plan</h3><ul><li><strong>window</strong> seat</li><li><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></li></ul> |
| G-cancel | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-multiselect | pass | selected=2; bulk status → ["someday","someday"] |
| O-copy-link | pass | clipboard=rellis/app/index.html#task-mwj3e527uhtri; opening it opens the task=true |
| G-tags | pass | tags=travel,work; search +travel finds it=true |
| G-nested-tags | pass | +work matches child work/meetings=true |
| O-tag-hold | pass | hold button=1; tagHold={"@office":true}; task hidden from Next=true |
| O-repeat-modes | pass | completed 11-16 (start 11-08, due 11-10, weekly) → [start,due] {"strict":["2026-11-15","2026-11-17"],"fluid":["2026-11-21","2026-11-23"],"exact":["2026-11-15","2026-11-17"]} |
| G-repeat-ends | pass | {"after1":["2026-12-20"],"after2":0,"until":0} |
| G-repeat-rules | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| O-review-interval | pass | editor field=true; reviewEvery={"n":2,"unit":"week"}; Mark reviewed button=1; next review=2026-11-30 |
| O-focus-area | pass | key 1 → area filter Home {"mwj3e4qdg1z1u":"in"}; all visible rows in that area=true |
| O-quick-entry | pass | in-app quick entry destination → project match=true |
| G-share-target | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| S-email-in | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| O-process | pass | processing dialog: Item 1 of 4 Refine the task Quick-add syntax works here. Contexts and tags you type are added to the ones already picked |
| G-url-add | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |
| S-sync | pass | two devices pushed → server has 2 tasks; later edit wins on pull: "From phone edited" |
| S-sync-pwa | pass | server now has PWA task=true; PWA pulled other device's task=true;  |
| S-e2e | pass | server stores trellis-sync-enc (plaintext absent=true); device 2 decrypts+merges t2,t1; wrong passphrase → bad_passphrase |
| O-notify-due | pass | alerts at due and start: 2 remindersHideDue nowDue soon alarmDue Today 10:03 AM Done10 min1 hourTomorrowOpenStartMy DayMove to tomorrowStarts nowDefer alarm Done10 min1 hour |
| G-multi-reminders | pass | reminders=2; alert fired at 10:05=true |
| G-export | pass | export JSON length=34436 |
| G-dark | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| G-keys | pass | j Enter opened=true; ? help=Keyboard shortcutsStandard preset. Change it in Settings./ or Ctrl+K Search? Thi |
| G-search | pass | search="cabinet" rows=3 |
| G-phone | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |

## Changed vs previous report

Previous = docs/BENCH-CLOSED.md (OmniFocus 4 section). Only rows that existed before and whose status family changed.

| # | Feature | Previous | Now | Reason |
|---|---|---|---|---|
| 21 | Project defer and due dates | Present #21 | Partial | Test: a project start date in the future leaves its actions available. |
| 25 | Project templates (via plug-ins) (uncertain) | Present (fixed) #25 | Partial | Test failed for a project whose sections are stored with title only. |
| 42 | Tag status active / on hold / dropped (on hold hides actions) | Present (fixed) #41 | Partial | On hold works (tested); dropped state missing. |
| 46 | Defer another: next defer counted from completion | Present #45 | Partial | Test showed fluid is OmniFocus "Due again", not "Defer another". |
| 47 | Due again: next due counted from completion | Partial #46 | Present | Test: completed 11-16 → due 11-23, defer kept 2 days earlier, as OmniFocus Due again. |
| 54 | Focus on chosen folders or projects, hiding everything else | Present #53 | Partial | Area (folder) focus tested; single projects cannot be focused. |
| 55 | Quick Entry window (global on Mac) | Partial #54 | Native — not testable here | Global window is desktop-only code. |
| 56 | Clippings / share extension | Partial #55 | Present | PWA share target tested. |
| 70 | Widgets / complications | Missing #69 | N/A (web) | Rubric: impossible in a web page, no native implementation. |
| 74 | Keyboard shortcuts (customisable on Mac) | Present #73 | Partial | Presets only; per-key rebinding is the documented aspect. |

10 rows changed status; 3 rows added; 0 removed.

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| — | Closed 2026-11-16 (rows 2, 4, 15, 21, 26, 46, 54): project defer date, defer another, sequential action groups, Forecast strip, Focus on projects, availability switch, Projects outline | Present (fixed) | — |
| 7 | Dropped state for tags; drag ordering of tags and perspectives | Partial | S |
| 8 | Fix project templates losing heading names (section.title vs name) | Partial | S |
| 9 | In-app automation (scripts/plug-ins) and a fuller URL scheme | Missing | L |
| 10 | Forecast tag; configurable due-soon window | Partial | S |
