# Trellis vs OmniFocus 4 — full benchmark, round 9

- **Tool:** OmniFocus 4
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-18
- **Trellis commit:** `b99e899` (branch feat/sync-and-native; audited as a frozen copy)
- **Auditor:** independent, round 9. Previous reports: `fullbench/round1/` … `round8/FULL-OMNIFOCUS.md`. Builder claims new since round 8 (wave 11 "Present (fixed)" rows / gap lines at b99e899 in `docs/benchmarks/FULL-OMNIFOCUS.md`) treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test unless noted; later files override earlier tests of the same id: tests-ui → tests-ui2 → tests-server → tests-r2 → tests-r2b → tests-r3 → tests-r4 → tests-r5 → tests-r6 → tests-r7 → tests-r8 → **tests-r9**). App under test: a frozen `git archive` copy of b99e899 (`trellis-r9/`, linked as `frozen/`; vendor libraries copied from the repo's gitignored app/vendor; PWA rebuilt from it). All 289 round-1–8 tests re-run (four chunks, `chunks.js`), plus 14 new round-9 tests (K9-, TH9-, OF9-, G9-; tests-r9.js). Results: `results-r9.json` (full run: 294 pass / 9 fail; the 9 failures are 5 behaviour changes / superseded probes kept from earlier rounds (G-export, TH5-side-reorder, K6-paste-lines, OF6-plugin-model, OF6-default-times; see bugs list) and one new regression shown by 4 tests: TH-ics-events and TH7-cal-choose (round-7/8 tests, passed at f8b0fa1) plus my G9-ics-reload and G9-ics-reload-pwa: calendar subscriptions vanish after reload. Harness change: the page-load timeout was raised from 6 s to 30 s (the first full run timed out loading pages with a cold cache while other audits loaded the machine; no behaviour check changed)). 107 tests cited here: 105 pass, 2 fail. Any page error fails a test.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 76 | 46 | 21 | 3 | 2 | 3 | 1 | 72 | 63.9% | 78.5% |
| Round 2 | 77 | 57 | 11 | 3 | 2 | 3 | 1 | 73 | 78.1% | 85.6% |
| Round 3 (d297ac0) | 78 | 68 | 4 | 0 | 2 | 3 | 1 | 74 | 91.9% | 94.6% |
| Round 4 (d4d5aea) | 79 | 71 | 3 | 0 | 1 | 3 | 1 | 75 | 94.7% | 96.7% |
| Round 5 (c5b1d82) | 79 | 71 | 3 | 0 | 1 | 3 | 1 | 75 | 94.7% | 96.7% |
| Round 6 (307fb75) | 80 | 71 | 4 | 0 | 1 | 3 | 1 | 76 | 93.4% | 96.1% |
| Round 7 (54a489e) | 80 | 73 | 2 | 0 | 1 | 3 | 1 | 76 | 96.1% | 97.4% |
| Round 8 (f8b0fa1) | 81 | 74 | 2 | 0 | 1 | 3 | 1 | 77 | 96.1% | 97.4% |
| **Round 9 (b99e899)** | 82 | 74 | 3 | 0 | 1 | 3 | 1 | 78 | **94.9%** | **96.8%** |
| Round 9, round-8 rows only | 81 | 73 | 3 | 0 | 1 | 3 | 1 | 77 | 94.8% | 96.8% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 9)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Perspectives | 15 | 13 | 1 | 0 | 0 | 1 | 0 | 92.9% | 96.4% |
| Projects | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Actions | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tags | 5 | 4 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Repeat | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Review | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Focus | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Capture | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Automation | 5 | 3 | 1 | 0 | 1 | 0 | 0 | 60.0% | 70.0% |
| Sync | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Notifications | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 5 | 3 | 1 | 0 | 0 | 1 | 0 | 75.0% | 87.5% |
| Customisation | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Search | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Navigation | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

Re-checked against the product's personal-use features.

- **Added in round 9 (1):** #82 OmniFocus look: perspective tiles in the sidebar, outline rows with status circles, inspector beside the outline (Present). Added #82 (OmniFocus's visual layout: perspectives sidebar, outline + inspector), judged against the "OmniFocus-style" mode. No other missing OmniFocus features found.
- **Added in rounds 2–8:** #77, #78, #79, #80, #81.
- **Removed:** none.

## Changed vs round 8

| # | Feature | Round 8 | Round 9 | Reason (round-9 test) |
|---|---|---|---|---|
| 4 | Forecast: day strip with due, deferred, planned items and calendar events | Present | Partial | Regression: G9-ics-reload shows Forecast loses calendar events after reload (worked at f8b0fa1, see TH-ics-events). (OF-forecast, O-forecast, G9-ics-reload, G9-ics-reload-pwa) |

1 rows changed status (0 to Present, 1 to Partial); 1 rows added. Some rows went down (see table). Status unchanged but evidence or gap changed: #65 (Evidence added (wave 11): edits upload by themselves ~1.5 s after the change with the Trellis Sync server.).

## Builder claims (new since round 8)

 0 rows carry a new wave-11 claim in docs/benchmarks/FULL-OMNIFOCUS.md. Confirmed by my own tests: **0**; not confirmed: **0**.

| # | Feature | Builder claim | My status | Test |
|---|---|---|---|---|
| – | no row claims on this tool | | | |

## Builder claims not confirmed

None: OmniFocus has no new row claim; the shared wave-11 live-upload fix narrows the #65 gap.

**Other builder fixes since round 8 (bug fixes, gap lines):**

- Round-8 security bug "webhook / Slack / Web Push targets not DNS-checked" — **fixed, confirmed**: with intranet.example.com resolving to 127.0.0.1 the webhook PATCH, Slack URL and push endpoint are refused (400), no request reaches the private listener (G8-ssrf-hooks now passes); literal private forms ([::ffff:127.0.0.1], 2130706433, 0x7f.0.0.1, 169.254.169.254, [::1], 10.x) are refused too (G9-ssrf-literals). server/src/w10-int.js now uses the resolve-and-pin fetcher on save and on every delivery.
- Round-8 finding "a web device uploads its edits only on Sync now / after 30 s" — **fixed, confirmed** with the Trellis Sync server (G9-live-upload, G9-live-reopen; G8-live-upload now 1.6 s instead of 30 s).
- Round-8 note "plain app loads js/i18n/languages.js (7 MB) on every start" — **fixed**: languages load on demand (i18n-extra.js is 31 KB; English only in the page). Side effect: this delay caused the calendar-subscription regression below.
- Wave-11 security hardening checked against these tools' rows: Markdown notes, attachments (incl. 6 MB blob sync), plug-ins (OmniFocus), push reminders and import/export rows all still pass; no row lost core value, so none is marked Different by design.

## Prioritised remaining gaps

S ≤ 1 day, M ≤ 1 week, L > 1 week. Rows still Partial / Missing first, then caveats on Present rows.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | REGRESSION (S): calendar subscriptions vanish after reopening the app — register the views-extra overlay and refreshAll() after settings load (on S.ready), not in setTimeout(0) | Partial | S |
| 2 | Native Shortcuts find / add / edit actions | Partial | L |
| 3 | Watch / Vision apps (widgets N/A on the web) | Partial | L |
| 4 | AppleScript (REST API / MCP instead) | Different by design | L |
| 5 | Location tags and Nearby perspective (need native geofencing) | N/A (web) | L |
| 6 | Global Quick Entry window (desktop shell only, not testable here) | Native — not testable here | S |
| 7 | Plug-in API is not Omni Automation compatible (no Task / Project classes); plug-ins cannot add attachment files | Present | L |
| 8 | Notification actions with the app closed need a sync server + installed web app; unverified against real push services | Present | M |
| 9 | Single-action list is a project switch, not a separate project type in the sidebar | Present | S |
| 10 | Plug-in quotas: 500 new tasks a minute, 100 items per call (bulk plug-ins must batch) | Present | S |
| 11 | Live upload is limited to the Trellis Sync server; WebDAV sync (OmniFocus's own model) still uploads on Sync now / 30 s | Present | S |

## Round-8 bugs, new bugs, regressions and other findings

- **New regression (data appears lost): calendar subscriptions vanish after reopening the app.** Import an .ics file (or subscribe a URL feed) in Settings → Calendar: events show in Today, Upcoming, Forecast and Calendar; reload the page (or open the app the next day) and they are gone everywhere, although the feed and its cached events are still in S.settings.vxIcs and localStorage trellis-vx-ics-v1. Reproduced with a real clock in the plain web page and in the installed web app build served by the sync server (G9-ics-reload, G9-ics-reload-pwa); the same steps at f8b0fa1 keep the events (probe9f.js). Cause: views-extra.js line 433 `setTimeout(() => { syncOverlay(); refreshAll(false); }, 0)` runs before the saved settings are loaded now that core.js waits for I18nX.preload (wave 11) before S.ready, so it sees no feeds: the overlay is never registered and URL feeds are never refreshed. Workaround for users: remove and re-import. Fix: run it on S.ready (S)
- **Round-8 security bug fixed:** outgoing webhook / Slack / push targets are now DNS-resolved and pinned (G8-ssrf-hooks passes; G9-ssrf-literals: alternative literal spellings of private addresses refused).
- **Round-8 sync finding fixed:** with a Trellis Sync server, edits upload ~1.5 s after the last change without Sync now and with auto-sync off; five quick edits = one upload; idle devices do not upload (G9-live-upload); works again after reopening both pages (G9-live-reopen). No Settings switch for it (console API only; G9-live-switch).
- Behaviour changes / superseded probes kept from earlier rounds, not bugs: G-export (backup downloads a file), TH5-side-reorder (quick drop reorders; nesting needs hold / Alt), K6-paste-lines, OF6-plugin-model, OF6-default-times (replaced by K7-/OF7- tests that pass).
- **No other regressions:** 282 of the 289 round-1–8 tests pass on b99e899; the 7 failures are the 5 kept items above and the 2 calendar tests of the regression.
- Performance (G9-perf, 10,019 tasks, machine shared with other audits): opening a 3,000-task project 631 ms (light rows after the first 150), Inbox 518 ms, search 235 ms, completing a task 691 ms. Builder benchmark (npm run perf:quick, startup/views/typing/sync): 25 of 27 metrics within budget + 20 % on this shared machine; views 190–370 ms (Inbox 255, Next 369, 2,000-task project list 234, month calendar 255), quick-add typing p50 29 ms / p95 185 ms, search 71 ms; only cold start is over budget (1,820 ms EN / 1,462 ms DE vs 850 ms; likely machine load). A one-edit sync round trip on a 10,000-task library takes 3.6 s, so live upload of large libraries lands in ~4–5 s rather than 2 s (perf-r9.txt)
- Look-and-feel modes at 400 px in dark mode (TickTick-, Things-, OmniFocus-style): Inbox, Today, Upcoming, Calendar and the detail pane have no horizontal scroll; dark backgrounds; no page errors (G9-look-phone). Wave-11 surfaces (Settings → Appearance / Sync / Integrations / Data, Today, Upcoming, Calendar, Forecast, Review, Tags, Habits, Pomodoro, search) at 400 px dark: no horizontal scroll (G9-sweep).
- Cosmetic: in Things-style the in-place card opens ~40 px below its row and is the full editor (2,000+ px tall) rather than a compact card.
- Native sources (desktop/, mobile/) changed since f8b0fa1 (9 files, host approval etc.) but still contain no Watch, Siri / App Intents, Shortcuts, widget, Autofill or floating sticky-window code (G9-native-scan).
- Audit note: frozen `git archive` copy of b99e899 in `ticktick-things-of/trellis-r9/` (linked as `frozen/`), app/vendor copied from the repo, PWA rebuilt with scripts/build-web.js pwa. Nothing was written under /home/user/trellis.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (round 9) | Evidence (test id → result; file:test) | Gap note | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 | Round 6 | Round 7 | Round 8 | New builder claim (wave 11) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Perspectives | Inbox perspective for unprocessed items | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 2 | Perspectives | Projects perspective: one outline of folders, projects and actions | knowledge-based | Present | OF-outline pass (tests-r2b.js:T['OF-outline']); ui-plan.js route outline (areas → projects → sections → action groups → actions) | Listed under the collapsed Extras group of the sidebar by default. | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 3 | Perspectives | Tags perspective: actions grouped by tag | knowledge-based | Present | O-tags-persp pass (tests-ui2.js:T['O-tags-persp']); ui-flows.js BODY.contexts; Next grouped by context |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 4 | Perspectives | Forecast: day strip with due, deferred, planned items and calendar events | knowledge-based | Partial | OF-forecast pass (tests-r2b.js:T['OF-forecast']); O-forecast pass (tests-ui2.js:T['O-forecast']); G9-ics-reload fail (tests-r9.js:T['G9-ics-reload']); G9-ics-reload-pwa fail (tests-r9.js:T['G9-ics-reload-pwa']); ui-plan.js route forecast (14-day strip + Past) | Calendar events in Forecast disappear after the app is reopened (subscribed .ics / URL feeds). Regression at b99e899: imported .ics files and calendar URL feeds disappear from Today, Upcoming, Forecast and Calendar after the app is reopened (still stored, but not shown until re-imported; plain web page and installed web app build). Cause: views-extra.js registers the calendar overlay in setTimeout(0) at load, which now runs before settings are loaded (I18nX.preload delays S.ready, wave 11), so it sees no feeds and never registers or refreshes them. | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 5 | Perspectives | Forecast tag: actions with a chosen tag show in Forecast today | knowledge-based | Present | OF-forecast-tag pass (tests-r3.js:T['OF-forecast-tag']); OF4-forecast-tag pass (tests-r4.js:T['OF4-forecast-tag']); org-extra.js settings.forecastTag (Settings → Calendar, tag Details) |  | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 6 | Perspectives | Flagged perspective | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); Important view |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 7 | Perspectives | Review perspective | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route; Weekly Review |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 8 | Perspectives | Completed perspective | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js history |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 9 | Perspectives | Nearby (location) perspective | knowledge-based | N/A (web) | - | Needs location services. | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 10 | Perspectives | Custom perspectives built from rules | knowledge-based | Present | G-saved-filter pass (tests-ui.js:T['G-saved-filter']); saved filters |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 11 | Perspectives | Rule groups: availability, status, tags, dates, duration with all/any/none | knowledge-based | Present | G-filter-logic pass (tests-r2.js:T['G-filter-logic']); O-filter-rules pass (tests-ui2.js:T['O-filter-rules']); parse.js compileQuery | Typed query instead of a rule editor. | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 12 | Perspectives | Grouping and sorting in perspectives | knowledge-based | Present | G-sort-group pass (tests-ui2.js:T['G-sort-group']); ltb-group / ltb-sort |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 13 | Perspectives | Perspective layouts (outline / columns) | knowledge-based | Present | O-layouts pass (tests-ui2.js:T['O-layouts']); filter views list/kanban/table/gantt |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 14 | Perspectives | Perspective icons and sidebar order | knowledge-based | Present | G-project-color-icon pass (tests-ui.js:T['G-project-color-icon']); OF-persp-order pass (tests-r3.js:T['OF-persp-order']); org-extra.js draggable sidebar perspectives (filter.order) |  | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 15 | Perspectives | Availability filter: available / remaining / first available / all | knowledge-based | Present | OF-avail pass (tests-r2b.js:T['OF-avail']); OF-persp-avail pass (tests-r3.js:T['OF-persp-avail']); Engine.availabilityFilter in Projects outline / Anytime + per-perspective switch (filter.availability) |  | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 16 | Projects | Folders nest projects | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); OF7-nested-folders pass (tests-r7.js:T['OF7-nested-folders']); areas = folders; wave9-data.js §8 area.parentId (folders inside folders, "Inside" in the folder dialog, fold button) |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 17 | Projects | Parallel projects | knowledge-based | Present | O-parallel pass (tests-ui2.js:T['O-parallel']); flow parallel |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 18 | Projects | Sequential projects: only the first action is available | knowledge-based | Present | O-sequential pass (tests-ui2.js:T['O-sequential']); engine.js flow seq-all |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 19 | Projects | Single-action lists | knowledge-based | Present | OF4-single pass (tests-r4.js:T['OF4-single']); wave5-data.js §5 project.singleActions (Edit project → Single-action list) |  | Different by design | Different by design | Different by design | Present | Present | Present | Present | Present |  |
| 20 | Projects | Project status: active / on hold / completed / dropped | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); G-project-complete pass (tests-ui2.js:T['G-project-complete']); Engine.isHeld; completeProject / cancelProject |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 21 | Projects | Project defer and due dates | knowledge-based | Present | OF-project-defer pass (tests-r2b.js:T['OF-project-defer']); H-project-when pass (tests-ui2.js:T['H-project-when']); project.start (Engine.laterMap .deferred) + project.due |  | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 22 | Projects | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 23 | Projects | Complete project when its last action is done | knowledge-based | Present | OF-auto-complete pass (tests-r3.js:T['OF-auto-complete']); fixes-data.js project.autoComplete (COMPLETE_HOOKS) + Settings default projectAutoComplete | A completed project goes to status "archived", as a manually completed one does. | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 24 | Projects | Stalled project detection | knowledge-based | Present | O-stalled pass (tests-ui2.js:T['O-stalled']); Weekly Review project cards | A project whose only task is Waiting For counts as having a next action. | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 25 | Projects | Project templates (via plug-ins) (uncertain) | knowledge-based | Present | G-project-template pass (tests-ui2.js:T['G-project-template']); templates.js fromProject/applyTemplate |  | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 26 | Actions | Action groups: nested actions, each group sequential or parallel | knowledge-based | Present | OF-action-group pass (tests-r2b.js:T['OF-action-group']); task.sequential (drawer switch) → Engine.laterInGroup |  | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 27 | Actions | Outline editing: indent / outdent | knowledge-based | Present | O-indent pass (tests-ui2.js:T['O-indent']); ui-outline.js Tab / Shift+Tab |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 28 | Actions | Group completes when its last child completes | knowledge-based | Present | O-autocomplete-parent pass (tests-ui2.js:T['O-autocomplete-parent']); settings.autoCompleteParent |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 29 | Actions | Defer date hides an action until then | knowledge-based | Present | O-defer pass (tests-ui2.js:T['O-defer']); task.start |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 30 | Actions | Due date | knowledge-based | Present | O-due pass (tests-ui2.js:T['O-due']); task.due |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 31 | Actions | Planned date: intend to work on it, without hiding or deadline | knowledge-based | Present | H-when pass (tests-ui2.js:T['H-when']); task.planned |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 32 | Actions | Due-soon threshold setting and overdue/due-soon styling | knowledge-based | Present | O-overdue pass (tests-ui2.js:T['O-overdue']); OF-due-soon pass (tests-r3.js:T['OF-due-soon']); fixes-data.js settings.dueSoonDays (Due soon view, Forecast, row colour) |  | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 33 | Actions | Flags | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); starred |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 34 | Actions | Estimated duration | knowledge-based | Present | O-estimate pass (tests-ui2.js:T['O-estimate']); task.estimate; time<= filter |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 35 | Actions | Rich notes | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); Markdown notes |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 36 | Actions | Attachments in notes | knowledge-based | Present | G-attach-local pass (tests-r2.js:T['G-attach-local']); G6-attach-large pass (tests-r6.js:T['G6-attach-large']); G8-blob pass (tests-r8.js:T['G8-blob']); mindwtr-gaps.js localAttach + drawer Attach | Files up to 5 MB are stored inside the action and sync everywhere; bigger ones reach other devices only through a Trellis Sync server (blob store, fetched when the action is opened); without one they stay on the device that added them. | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 37 | Actions | Complete or drop an action | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); toggleDone / cancelTask |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 38 | Actions | Batch editing several actions | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); G7-select pass (tests-r7.js:T['G7-select']); bulk bar |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 39 | Actions | Copy a link to an item | knowledge-based | Present | O-copy-link pass (tests-ui2.js:T['O-copy-link']); d-copy-link; #task-<id> |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 40 | Tags | Multiple tags per action | knowledge-based | Present | G-tags pass (tests-r2.js:T['G-tags']); contexts[] and tags[] |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 41 | Tags | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); hierarchical contexts/tags |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 42 | Tags | Tag status active / on hold / dropped (on hold hides actions) | knowledge-based | Present | O-tag-hold pass (tests-ui2.js:T['O-tag-hold']); OF-tag-dropped pass (tests-r3.js:T['OF-tag-dropped']); fixes-data.js settings.tagDropped (Engine.tagDropped), Tags page Drop |  | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 43 | Tags | Location tags | knowledge-based | N/A (web) | - | Needs location services. | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 44 | Tags | Order tags by drag | knowledge-based | Present | OF-tag-order pass (tests-r3.js:T['OF-tag-order']); org-extra.js settings.tagOrder (drag on the Tags page / sidebar, ↑/↓) |  | Missing | Missing | Present | Present | Present | Present | Present | Present |  |
| 45 | Repeat | Repeat on a fixed schedule | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict/exact |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 46 | Repeat | Defer another: next defer counted from completion | knowledge-based | Present | OF-defer-another pass (tests-r2b.js:T['OF-defer-another']); recur.js strategy "defer"; repeat editor option |  | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 47 | Repeat | Due again: next due counted from completion | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy fluid |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 48 | Repeat | End a repeat on a date or after N times | knowledge-based | Present | G-repeat-ends pass (tests-ui.js:T['G-repeat-ends']); recur.js ends |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 49 | Repeat | Catch up automatically: skip missed occurrences (uncertain) | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict skips missed |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 50 | Repeat | Rich repeat rules (weekdays, nth weekday, last day) | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); recur.js byDay / nthWeekday |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 51 | Review | Per-project review interval | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); project.reviewEvery |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 52 | Review | Mark reviewed schedules the next review date | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); ui-outline.js markProjectReviewed |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 53 | Review | Review perspective sorted by next review date | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 54 | Focus | Focus on chosen folders or projects, hiding everything else | knowledge-based | Present | OF-focus pass (tests-r2b.js:T['OF-focus']); O-focus-area pass (tests-ui2.js:T['O-focus-area']); ui-plan.js Focus picker (projects and/or areas) → focusScoped + banner |  | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 55 | Capture | Quick Entry window (global on Mac) | knowledge-based | Native — not testable here | O-quick-entry pass (tests-ui2.js:T['O-quick-entry']); desktop global shortcut + capture window (native); in-app destination picker tested |  | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here |  |
| 56 | Capture | Clippings / share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 57 | Capture | Mail Drop: email to a private address | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 58 | Capture | Inbox processing / clean up | knowledge-based | Present | O-process pass (tests-ui2.js:T['O-process']); ui-flows.js Clarify |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 59 | Capture | Natural-language dates typed in date fields | knowledge-based | Present | TH-nl-when pass (tests-r2b.js:T['TH-nl-when']); ui-todo-tt.js "Type a date" field (due, planned or start) | A separate typed field beside the date pickers. | Partial | Present | Present | Present | Present | Present | Present | Present |  |
| 60 | Automation | Omni Automation: JavaScript plug-ins inside the app | knowledge-based | Present | OF-automation pass (tests-r3.js:T['OF-automation']); OF4-plugins pass (tests-r4.js:T['OF4-plugins']); OF5-plugins pass (tests-r5.js:T['OF5-plugins']); OF5-plugin-share pass (tests-r5.js:T['OF5-plugin-share']); OF6-plugin-cmds pass (tests-r6.js:T['OF6-plugin-cmds']); OF6-plugin-share-cmds pass (tests-r6.js:T['OF6-plugin-share-cmds']); OF7-plugin-model pass (tests-r7.js:T['OF7-plugin-model']); org-extra.js plug-ins (Settings → Integrations, sandboxed iframe, postMessage API) | A sandboxed postMessage API, not Omni Automation's object classes, so OmniFocus plug-ins do not run unchanged; plug-ins can rename or remove attachments but not add files. | Missing | Missing | Partial | Partial | Partial | Partial | Present | Present |  |
| 61 | Automation | AppleScript | knowledge-based | Different by design | server REST API |  | Different by design | Different by design | Different by design | Different by design | Different by design | Different by design | Different by design | Different by design |  |
| 62 | Automation | Shortcuts actions (find / add / edit) | knowledge-based | Partial | trellis://add only | URL scheme covers add / update / json; no native Shortcuts find / add / edit actions. | Partial | Partial | Partial | Partial | Partial | Partial | Partial | Partial |  |
| 63 | Automation | URL scheme (omnifocus:///add, paste) | knowledge-based | Present | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update pass (tests-r3.js:T['TH-url-update']); OF4-paste pass (tests-r4.js:T['OF4-paste']); trellis://add, update (token), show, json, paste (wave5-data.js urlPaste) |  | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 64 | Automation | TaskPaper import / export | knowledge-based | Present | OF-taskpaper pass (tests-r3.js:T['OF-taskpaper']); io-extra.js Importers.taskpaper + io-export-taskpaper | @tags map to Trellis contexts and @flagged to the star. | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 65 | Sync | Omni Sync Server / WebDAV sync | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); G8-live-sync pass (tests-r8.js:T['G8-live-sync']); G9-live-upload pass (tests-r9.js:T['G9-live-upload']); sync.js providers; server | Trellis Sync server or WebDAV/folder/Drive. With the Trellis server a web device uploads ~1.5 s after each change (wave 11) and others receive it at once; with WebDAV etc. on Sync now or 30 s after the last edit with auto-sync on. | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 66 | Sync | End-to-end encrypted sync | knowledge-based | Present | S-e2e pass (tests-server.js:T['S-e2e']); sync.js AES-GCM; server encrypted test |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 67 | Notifications | Notifications at due / defer / planned dates | knowledge-based | Present | O-notify-due pass (tests-ui2.js:T['O-notify-due']); reminders.js remindAtDue / remindAtStart |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 68 | Notifications | Custom notifications per action | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); multiple reminders |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 69 | Platform | Mac, iPhone, iPad, Watch, Vision, Web | knowledge-based | Partial | docs/native.md | No watch / vision. | Partial | Partial | Partial | Partial | Partial | Partial | Partial | Partial |  |
| 70 | Platform | Widgets / complications | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 71 | Platform | Print / export (CSV, HTML) | knowledge-based | Present | OF-print pass (tests-r2b.js:T['OF-print']); OF-html-export pass (tests-r3.js:T['OF-html-export']); K6-export pass (tests-r6.js:T['K6-export']); io-extra.js io-export-html |  | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 72 | Platform | App badge count options | knowledge-based | Present | TH-badge pass (tests-r3.js:T['TH-badge']); OF4-badge pass (tests-r4.js:T['OF4-badge']); OF5-badge-soon pass (tests-r5.js:T['OF5-badge-soon']); views-extra.js badge options incl. "Overdue and due soon" and "Flagged" |  | Missing | Missing | Partial | Present | Present | Present | Present | Present |  |
| 73 | Customisation | Light / dark themes | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 74 | Customisation | Keyboard shortcuts (customisable on Mac) | knowledge-based | Present | G-keys pass (tests-ui2.js:T['G-keys']); OF-keys-rebind pass (tests-r3.js:T['OF-keys-rebind']); ui-extra.js settings.keyMap (Settings → Keyboard → Customise shortcuts) |  | Partial | Partial | Present | Present | Present | Present | Present | Present |  |
| 75 | Search | Search the whole database | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); search box |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 76 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present | Present | Present | Present | Present | Present | Present | Present |  |
| 77 | Actions | Undo (Cmd+Z) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new | Present | Present | Present | Present | Present | Present | Present |  |
| 78 | Actions | Quick date shortcuts in the action menu (defer / due tomorrow, next week) | knowledge-based | Present | OF3-defer pass (tests-r3.js:T['OF3-defer']); OF4-defer-week pass (tests-r4.js:T['OF4-defer-week']); ui-interact.js row menu → Dates |  | new | new | Present | Present | Present | Present | Present | Present |  |
| 79 | Navigation | Quick Open: type to jump to a project, tag or perspective | knowledge-based | Present | OF4-quick-open pass (tests-r4.js:T['OF4-quick-open']); OF5-quick-open pass (tests-r5.js:T['OF5-quick-open']); OF6-quick-open-rank pass (tests-r6.js:T['OF6-quick-open-rank']); Ctrl+K command palette (ui-plane.js openPalette) |  | new | new | new | Present | Present | Present | Present | Present |  |
| 80 | Actions | Default times for due, defer and planned dates (Settings → Dates & Times) | knowledge-based | Present | OF7-default-times pass (tests-r7.js:T['OF7-default-times']); wave9-data.js §2 defaultDueTime / defaultStartTime / defaultPlannedTime (Settings → General → Default times, W9D-02) |  | new | new | new | new | new | Partial | Present | Present |  |
| 81 | Notifications | Complete or snooze an action from its notification | knowledge-based | Present | K8-push-actions pass (tests-r8.js:T['K8-push-actions']); wave10-int.js W10I.swInstall + server/src/w10-int.js push reminders (Complete / Snooze callbacks) | Needs a Trellis Sync server and the installed web app (or the native apps); real browser push services unverified (local fake push service + the app's service-worker code in a VM). | new | new | new | new | new | new | new | Present |  |
| 82 | Customisation | OmniFocus look: perspective tiles in the sidebar, outline rows with status circles, inspector beside the outline | knowledge-based | Present | OF9-look pass (tests-r9.js:T['OF9-look']); G9-look-phone pass (tests-r9.js:T['G9-look-phone']); lookfeel.js mode "OmniFocus-style" (docked panel; sidebar regrouped into perspectives) | Approximation; no columns layout. | new | new | new | new | new | new | new | new |  |

### Test observations (round 9)

| Test | File | Result | Observed |
|---|---|---|---|
| G-inbox | tests-ui.js | pass | status=inbox shown=1 |
| OF-outline | tests-r2b.js | pass | sidebar=true; areas=["Home","Work"]; projects=["Refresh the kitchen2 available · 5 openS","Outline proj2 available · 2 openParallel","Launch the club newsletter2 available · "]; sections=["Plan","Buy"]; nested child row=--depth:1\|row ; rows after collapsing project=0 |
| O-tags-persp | tests-ui2.js | pass | Contexts & Tags page lists @phone=true; Next grouped by context heads=["@computer3","@home2","@phone2"] |
| OF-forecast | tests-r2b.js | pass | cells=15; 11-18 "2026-11-18=1 due · 1 planned · 1 defer"; 11-24 "2026-11-24=1 repeat"; day groups=["Due1 Due 18Wednesday Actions","Planned1 Planned 18Planned Wednesday Act","Becomes available1 Defer 18Starts Wednes"]; Past lists overdue=true |
| O-forecast | tests-ui2.js | pass | day view lists due=true and defer=true |
| G9-ics-reload | tests-r9.js | fail | plain web page: before reload {"today":true,"upcoming":true,"forecast":true}; after reload {"today":false,"upcoming":false,"forecast":false}; still stored {"feeds":1,"cache":1,"overlays":[]} |
| G9-ics-reload-pwa | tests-r9.js | fail | installed web app build served over http: before reload {"today":true,"upcoming":true,"forecast":true}; after reload {"today":false,"upcoming":false,"forecast":false}; still stored {"feeds":1,"cache":1,"overlays":["ics"]} |
| OF-forecast-tag | tests-r3.js | pass | Forecast tag #today: tagged available task shown=true; tagged task deferred to Dec 1 also shown=false; untagged hidden=true |
| OF4-forecast-tag | tests-r4.js | pass | Forecast today with tag #today: available tagged=true; deferred to Dec 1 shown=false; later in a sequential project shown=false; untagged shown=false |
| O-flag | tests-ui2.js | pass | star → listed in Important (Flagged)=1 |
| O-review-persp | tests-ui2.js | pass | review list order due(Refresh the kitchen)@122 before coming-up(Launch the club newsletter)@192: the kitchen Due Nov 10every week5 open Mark reviewedComing up1Launch the club newsletter Review Fridayevery week4 open Mark review |
| G-logbook | tests-ui.js | pass | completed item listed under a date group=true |
| G-saved-filter | tests-ui.js | pass | created via modal; in sidebar=true; matches only p4=true |
| G-filter-logic | tests-r2.js | pass | saved filter "(labels in a \|\| labels in b) && labels not in c" ok=true; search "(#a \| #b) & !#c" ok=true |
| O-filter-rules | tests-ui2.js | pass | search "@phone & time<=15 & 7 days" → only Short phone=true |
| G-sort-group | tests-ui2.js | pass | sorts=["default","due","start","review","priority","estimate","title","created","completed"] groups=["default","none","context","area","project","tag","energy","priority","completed"]; grouped heads=["Refresh the kitchen2","Launch the club newslette","No project2"]; priority order=[3,2,0,0,0,0] |
| O-layouts | tests-ui2.js | pass | filter view kinds=["list","gantt","table","kanban"]; kanban columns rendered=4 |
| G-project-color-icon | tests-ui.js | pass | project icon in sidebar=true; filter icon=true; colour applied=true; icon picker=true |
| OF-persp-order | tests-r3.js | pass | drag Gamma onto Alpha → ["f-c","f-a","f-b"]; after reload ["f-c","f-a","f-b"] |
| OF-avail | tests-r2b.js | pass | outline per mode [seq, parallel]: {"available":["S1","P1,P2"],"remaining":["S1,S2,S3","P1,P2,P-deferred"],"first":["S1","P1"]}; switch on Anytime=["available","remaining","first"] |
| OF-persp-avail | tests-r3.js | pass | Remaining shows deferred=true; Available hides it=true; kept after reload=true |
| G-areas | tests-ui.js | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 226<231; projects page groups by area=true |
| OF7-nested-folders | tests-r7.js | pass | dialogs ok/ok; Clients.parentId=Studio: true; sidebar ["20:Home","38:Refresh the kitchen","20:Work","38:Launch the club newsletter","20:Studio","32:Clients","50:Acme site"]; fold button=1; folded → ["Home","Refresh the kitchen","Work","Launch the club newsletter","Studio"] |
| O-parallel | tests-ui2.js | pass | both available=1 |
| O-sequential | tests-ui2.js | pass | first available=1; second blocked=true; second available after first done=1 |
| OF4-single | tests-r4.js | pass | switch saved=true; completing the last action: single-action list prompt="", normal project prompt="What's the next action for Normal proj? This proje"; "No next action" chip on the list=false; stalled projects=["Normal proj"]; Weekly Review mentions Loose errands=false |
| G-held-project | tests-ui2.js | pass | someday project task in Next=0; on-hold in Next=0; in Focus=0; still in project=true |
| G-project-complete | tests-ui2.js | pass | {"a":"archived","ta":"done","b":"archived","bc":true,"tb":"archived"}; Logbook completed projects lists it=true |
| OF-project-defer | tests-r2b.js | pass | before defer date in Next=0; outline chips="Deferred proj0 available · 1 openParallelDeferred until FridayDue Nov 30"; on 11-20 in Next=1 |
| H-project-when | tests-ui2.js | pass | project start 2026-12-01: task in Anytime/Next=0; in Focus=0 |
| H-project-notes | tests-ui2.js | pass | notes saved=Budget **2k**; shown on project page=true |
| OF-auto-complete | tests-r3.js | pass | setting on → new project autoComplete=true; after 1st of 2 actions=active; after last=archived (a manually completed project also gets archived); per-project switch in the project dialog=1 ("Edit project Name Parent project None (top level) Cmp Launch the club newsletter") |
| O-stalled | tests-ui2.js | pass | Weekly Review projects step: "Empty projectNo next action 0 next actions0 open tasks Save & edit Complete projectReview " \| only-waiting project: "Stuck project 1 next action1 open task Only waiting Complete projectReview Nov 23 · every " |
| G-project-template | tests-ui2.js | pass | UI-built project → {"secs":["Prep","Paint"],"n":2,"srcN":2,"srcSecs":["Prep","Paint"],"heads":["⋮⋮Prep0↑↓","⋮⋮Paint0↑↓","No section2"],"ok":true}; example/imported project (sections stored with "title" only) → {"secs":["Plan","Buy","Paint"],"n":5,"srcN":5,"srcSecs":["Plan","Buy","Paint"],"heads":["⋮⋮Plan2↑↓","⋮⋮Buy2↑↓","⋮⋮Paint1↑↓","No section0"],"ok":true} |
| OF-action-group | tests-r2b.js | pass | parallel group: both available=[1,1]; sequential: [Pack, Load]=[1,0]; after Pack done Load available=1; inside a parallel project: {"G1":1,"G2":0,"sib":1} |
| O-indent | tests-ui2.js | pass | after Tab relations=["parenttask"]; after Shift+Tab=[] |
| O-autocomplete-parent | tests-ui2.js | pass | parent after 1 of 2 kids=next; after both=done |
| O-defer | tests-ui2.js | pass | hidden before defer=true; available after=1 |
| O-due | tests-ui2.js | pass | due set in editor → in Today=1 |
| H-when | tests-ui2.js | pass | planned=2026-11-19; in Upcoming=1; in Today before=0; in Today on the day=1 |
| O-overdue | tests-ui2.js | pass | overdue marker colour=rgb(207, 62, 51) |
| OF-due-soon | tests-r3.js | pass | default 2 days: Due soon has tomorrow=true, +4d=false; set to 7 days → +4d listed=true; row classes: due-soon class present |
| O-estimate | tests-ui2.js | pass | estimate=10; time<=15 filter works=true |
| G-markdown | tests-ui.js | pass | preview html=<h1>Plan</h1><ul><li><strong>window</strong> seat</li><li><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></li></ul> |
| G-attach-local | tests-r2.js | pass | local attachments=receipt.png:image/png,memo.m4a:audio/mp4,plan.pdf:application/pdf; drawer image preview=1, audio player=1; kept after reload=3; in-app voice recording control=true |
| G6-attach-large | tests-r6.js | pass | attachments [{"n":"small.png","local":"","size":70,"data":"data:image"},{"n":"clip.mp4","local":"idb","size":8388731,"data":""}]; drawer note "LARGE FILES clip.mp4 (8.0 MB) is on this device only; it doesn't sync."; after reload the 8 MB file reads back 8388731:HELLO-START; cap input=1; 12 MB with cap 10 MB → attachments 2→2 (msg cap); other device: "LARGE FILES clip.mp4 is stored on Office PC only (over 5 MB, files that size don't sync). Open it on that device." |
| G8-blob | tests-r8.js | pass | A attached via the drawer file input=true; uploaded=true blob=sha256 match local=idb; server HEAD 200 (6292233 bytes), without token 401; B sees metadata=true; B downloaded on opening=true: {"size":6292233,"sha":"614e0f9495c3f3251035f343ea2855c2907ddb28225ec34fd11737d31bdd8bc3","head":"%PDF-1.4 R8-AUDIT"}; B drawer mentions "0 MB) came from your sync server and is kept on this device" |
| G-cancel | tests-ui.js | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-multiselect | tests-ui.js | pass | selected=2; bulk status → ["someday","someday"] |
| G7-select | tests-r7.js | pass | Select button=1; rows 3; two clicks → selected 2, drawer opened=false; bulk bar "2 selected Status…InboxNext actionWaiting forSomeday / MaybeReferenceArchived Move to…No projectRefresh the kitchenLaunch the club newsletterArea: HomeArea: Wor" |
| O-copy-link | tests-ui2.js | pass | clipboard=frozen/app/index.html#task-mwj3e8mc10d8q; opening it opens the task=true |
| G-tags | tests-r2.js | pass | tags=travel,work; default-mode search #travel finds it=true; TickTick-mode search #travel finds it=true (observation) |
| G-nested-tags | tests-r2.js | pass | #work matches child work/meetings=true; parent=true; other excluded=true |
| O-tag-hold | tests-ui2.js | pass | hold button=1; tagHold={"@office":true}; task hidden from Next=true |
| OF-tag-dropped | tests-r3.js | pass | tag dropped=true; task with only #club in Next=false, Anytime=false; task with another active tag still listed=true; #club offered in pickers=false |
| OF-tag-order | tests-r3.js | pass | Tags page order ["alpha","beta","gamma"] → drag gamma onto alpha → ["gamma","alpha","beta"]; sidebar ["gamma","alpha","beta"]; after reload ["gamma","alpha","beta"] |
| O-repeat-modes | tests-ui2.js | pass | completed 11-16 (start 11-08, due 11-10, weekly) → [start,due] {"strict":["2026-11-15","2026-11-17"],"fluid":["2026-11-21","2026-11-23"],"exact":["2026-11-15","2026-11-17"]} |
| OF-defer-another | tests-r2b.js | pass | editor strategy=defer; completed 11-16 (defer 11-08, due 11-10, weekly) → next defer=2026-11-23 due=2026-11-25 (want 11-23 / 11-25) |
| G-repeat-ends | tests-ui.js | pass | {"after1":["2026-12-20"],"after2":0,"until":0} |
| G-repeat-rules | tests-ui.js | pass | drawer repeat control=["rec-preset",["","day","weekday","week","month","year","custom"]]; next dates={"daily":"2026-11-17","weeklyMonWed":"2026-11-18","monthly2ndTue":"2026-12-08","yearly":"2027-11-16","every3days":"2026-11-19"} |
| O-review-interval | tests-ui2.js | pass | editor field=true; reviewEvery={"n":2,"unit":"week"}; Mark reviewed button=1; next review=2026-11-30 |
| OF-focus | tests-r2b.js | pass | focus on one project: {"next":{"n":2,"allIn":true,"banner":true},"today":{"n":0,"allIn":true,"banner":true},"anytime":{"n":2,"allIn":true,"banner":true},"upcoming":{"n":1,"allIn":true,"banner":true}}; after Clear other projects back=true |
| O-focus-area | tests-ui2.js | pass | key 1 → area filter Home {"mwj3e86dgdstb":"in"}; all visible rows in that area=true |
| O-quick-entry | tests-ui2.js | pass | in-app quick entry destination → project match=true |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| O-process | tests-ui2.js | pass | processing dialog: Item 1 of 4 Refine the task Quick-add syntax works here. Contexts and tags you type are added to the ones already picked |
| TH-nl-when | tests-r2b.js | pass | "tomorrow" → planned=2026-11-17; "next fri 3pm" → due=2026-11-20T15:00; "in 3 days" → start=2026-11-19 |
| OF-automation | tests-r3.js | pass | plug-in ran in iframe sandbox="allow-scripts"; command created "Weekly review (19 open)" tags=["review"] |
| OF4-plugins | tests-r4.js | pass | form dialog="New project From the plug-in “Setup” Name Kind home work Cancel Create"; after submit: project true notes="made by plug-in"; tag renamed → ["errands"]; perspective added=true; alert="Done From the plug-in “Setup” tags 6, renamed 1, perspectives 4 OK" |
| OF5-plugins | tests-r5.js | pass | plug-in result {"move":{"id":"mwj3e7sohvlpv","folderId":"mwj3e7snawvho"},"folders":[["Fix roof"]],"dupe":"refused: a folder with that name exists","sp":{"name":"outdoor","parent":"home"},"cycle":"refused: that would put the tag inside itself","tree":[{"name":"home","depth":0,"parent":null},{"name":"outdoor","depth":1,"parent":"home"}],"upd":{"id":"mwj3e7srdpxeq","name":"Home stuff","query":"tag:home OR tag:outdoor","rules":{"match"; state {"area":true,"inArea":true,"parent":"home","q":"tag:home OR tag:outdoor","temp":false}; sidebar shows the folder=true |
| OF5-plugin-share | tests-r5.js | pass | device B before allowing: running=0, ran=0, listed with code=true; after two clicks: running=1, ran=1; its command "Say hello": run buttons=1, in command palette=true; after the code changed on the other device: running=0, new code ran=false |
| OF6-plugin-cmds | tests-r6.js | pass | palette lists it=true ("COMMANDS Say hello Plug-in Hello ↑ ↓ to move · Enter to run · Esc to close") → ran 1; task menu item=1 → "Got task: Water plants" ×1; key button=1, Alt+Shift+Y bound ["plg.plmwj3e8id6ez5g.hello"] → ran 1; Settings Run → 1 |
| OF6-plugin-share-cmds | tests-r6.js | pass | device B: allow buttons=1; Plug-in commands Run button=1 → ran 1; palette "COMMANDS Say hello Plug-in Hello ↑ ↓ to move · Enter to run · Esc to close" → ran 1 |
| OF7-plugin-model | tests-r7.js | pass | read keys ["attachments","completedAt","contexts","createdAt","done","due","estimate","flagged","focused","id","notes","planned","priority","project","projectId","recurrence","reminders","repeat","reviewAt","rrule","starred","start","status","tags","timeSpent","title","updatedAt"]; flag0=true rec0=week att0=["doc.txt:inline"]; update(flag off, RRULE daily/2, 2 reminders, review, rename attachment) → ok; task after: starred=false rec={"f":"day","i":2} reminders=[{"id":"mwj3e81ioxygq","type":"abs","at":"2026-11-20T09:00"},{"id":"mwj3e81imk6ji","type":"rel","anchor":"due","offsetMin":-30}] review |
| G-url-add | tests-ui2.js | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |
| TH-url-update | tests-r3.js | pass | token made in Settings=true; update without token → "URL target"; with token → "Renamed" planned=2026-11-17 tags=["errand"]; show?id=upcoming → upcoming; json → {"secs":["Packing"],"tasks":["Pack charger"]} |
| OF4-paste | tests-r4.js | pass | paste target=Garden → {"a":{"p":"Spring cleanup","due":"2026-11-20","flag":true},"b":{"p":"Spring cleanup","tags":["errand"]},"c":{"p":"Garden","st":"next"}}; paste without target → {"st":"inbox","p":null} |
| OF-taskpaper | tests-r3.js | pass | imported: {"proj":"Garden Plan","due":"2026-11-20","flag":true,"tags":["errand"],"defer":"2026-11-18","sub":true,"ctx":["shop"],"old":"done","books":"sequential","loose":"inbox"}; export file=trellis-2026-11-16.taskpaper; re-import of export finds Order seeds=true (25 tasks) |
| S-sync | tests-server.js | pass | two devices pushed → server has 2 tasks; later edit wins on pull: "From phone edited" |
| S-sync-pwa | tests-server.js | pass | server now has PWA task=true; PWA pulled other device's task=true;  |
| G8-live-sync | tests-r8.js | pass | config via settings UI; stream live A=true B=true; after A's sync the new task was on B 143 ms later (row shown=true); completion reached B 372 ms after A's sync; B polls 0→0, push-triggered syncs 4 |
| G9-live-upload | tests-r9.js | pass | auto-sync off (default)=true; live A=true B=true; a task typed on A (no Sync now) reached the server after 1587 ms and B after 2007 ms; uploads for it 1; five edits 200 ms apart → 1 upload(s), last on B=true; completion clicked on A reached B after 1850 ms; idle 8 s: A uploads 4→4, B 0→0 |
| S-e2e | tests-server.js | pass | server stores trellis-sync-enc (plaintext absent=true); device 2 decrypts+merges t2,t1; wrong passphrase → bad_passphrase |
| O-notify-due | tests-ui2.js | pass | alerts at due and start: 2 remindersHideDue nowDue soon alarmDue Today 10:03 AM Done10 min1 hourTomorrowOpenStartMy DayMove to tomorrowStarts nowDefer alarm Done10 min1 hour |
| G-multi-reminders | tests-ui.js | pass | reminders=2; alert fired at 10:05=true |
| OF-print | tests-r2b.js | pass | Print list button → window.print called 1×; print stylesheet=true; HTML export actions=["io-export-html"] |
| OF-html-export | tests-r3.js | pass | export file=trellis-2026-11-16.html; has project=true; 6122 bytes |
| K6-export | tests-r6.js | pass | downloaded trellis-backup-2026-11-16.json (34724 bytes): keys ["version","exportedAt","tasks","projects","areas","settings"], tasks 19 of 19 |
| TH-badge | tests-r3.js | pass | PWA: badge after a minute=3 (Today rows=3); options=["today","today-inbox","inbox","overdue","duesoon","flagged","off"]; Inbox → 5 (inbox open=5); Off → clear |
| OF4-badge | tests-r4.js | pass | PWA badge options=["today","today-inbox","inbox","overdue","duesoon","flagged","off"]; Flagged → 2 (open flagged=2); Overdue and due soon → 4 (my count, due-soon window 2 days: 4) |
| OF5-badge-soon | tests-r5.js | pass | bsoon selects=1; badge mode=duesoon; selects ["vx-set-sel=today,today-inbox,inbox,overdue,duesoon,flagged,off","w6u-bsoon=,0,1,2,3,5,7,14"]; badge with app window (1 day)=2; badge window 5 days=3; back to "same as app"=2; app due-soon setting unchanged=1 |
| G-dark | tests-ui2.js | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| G-keys | tests-ui2.js | pass | j Enter opened=true; ? help=Keyboard shortcutsQuick tourA short walk through capture, lists, the sidebar, de |
| OF-keys-rebind | tests-r3.js | pass | recorded key for Go to Inbox: keyMap={"goInbox":"F2"}; pressing F2 on Next → inbox; after reload → inbox |
| G-search | tests-ui.js | pass | search="cabinet" rows=4 |
| G-phone | tests-ui2.js | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |
| G-undo | tests-r2b.js | pass | complete → done; Ctrl+Z → next; trash then Ctrl+Z → deletedAt=null |
| OF3-defer | tests-r3.js | pass | row menu → Dates: ["Back","Start today","Start tomorrow","Defer by a week","Due today","Due tomorrow","Due next week","Review next week","Clear start date","Clear due date","More dates…"]; Next week → start=null planned=undefined due=2026-11-23 |
| OF4-defer-week | tests-r4.js | pass | row menu → Dates items=["Back","Start today","Start tomorrow","Defer by a week","Due today","Due tomorrow","Due next week","Review next week","Clear start date","Clear due date","More dates…"]; Defer by a week: no defer → start 2026-11-23; defer Nov 20 → 2026-11-27 |
| OF4-quick-open | tests-r4.js | pass | Ctrl+K "kitchen" → items ["Refresh the kitchen\nProject","Refresh the kitchen\nSetting · Calendar › Two-way calendar sync","Book flights for the March conference\nInbox"] → Enter → project-mwj3e5r448pw2; "forecast" → forecast |
| OF5-quick-open | tests-r5.js | pass | "kitchen" → ["#kitchenware [Tag]","Kitchen focus [Perspective]","Refresh the kitchen [Project]"] (task listed=false); "refresh" Enter → project-mwj3e6aamjwk2; "kitchenw" → tag-kitchenware; "kitchen f" → filter-f-kit; "forec" → forecast; Ctrl+K still opens the command palette=true |
| OF6-quick-open-rank | tests-r6.js | pass | "garden" → ["Garden [Project]","#garden [Tag]","Gardenwork [Perspective]","Gardening course [Project]","Spring garden prep [Project]","#vegetablegarden [Tag]"] (exact 1, first prefix 2, word 4, partial 5); empty query → ["Inbox [Built-in perspective]","Forecast [Built-in perspective]","Gardening course [Project]","Refresh the kitchen [Project]"] |
| OF7-default-times | tests-r7.js | pass | Settings → General time fields ["defaultDueTime","defaultStartTime","defaultPlannedTime"] set ["17:00","08:00","09:30"]; drawer due/start/planned → 2026-11-20T17:00 / 2026-11-18T08:00 / 2026-11-19T09:30; due time cleared → 2026-11-20; "Tomorrow" chip (1) → 2026-11-17T17:00; quick add "tomorrow" → 2026-11-17T17:00; automation update → 2026-11-25 |
| K8-push-actions | tests-r8.js | pass | config via settings UI; Settings "Turn on" button=true → "Done. Reminders now reach this device even when Trellis is c", server subscriptions ["Linux web app@127.0.0.1:41437"]; tick 08:59 pushed 0, 09:00 pushed 1, again 0; fake push service got 2 POST(s): VAPID ok, encoding aes128gcm, decrypted {"title":"Take medicine","body":"Reminder 09:00","tag":"trellis-mwkgc2ov3f8th","taskId":"mwkgc2ov3f8th","at":"2026-11-17T09:00","actionUrl":"http://127.0.0.1:36 ; SW notification "Take medicine" actions ["complete:Complete","snooze:Snooze 10 min"]; Snooze → server reminders ["2026-11-17T09:00","2026-11- |
| OF9-look | tests-r9.js | pass | sidebar perspectives: ["Inbox\n3","Projects\n2","Contexts & Tags","Forecast","Important","Review\ndue","History"], coloured tiles=6; status circle radius 50%; inspector 940–1280 of 1280 beside the list (list right 916), scrim=false |
| G9-look-phone | tests-r9.js | pass | ticktick/inbox:0, ticktick/today:0, ticktick/upcoming:0, ticktick/calendar:0, ticktick/drawer:0, ticktick/bg=rgb(28, 28, 28), things/inbox:0, things/today:0, things/upcoming:0, things/calendar:0, things/drawer:0, things/bg=rgb(30, 31, 33), omnifocus/inbox:0, omnifocus/today:0, omnifocus/upcoming:0, omnifocus/calendar:0, omnifocus/drawer:0, omnifocus/bg=rgb(28, 27, 32) |
| G9-sweep | tests-r9.js | pass | settings/appearance:0, settings/sync:0, settings/integrations:0, settings/data:0, today:0, upcoming:0, calendar:0, inbox:0, forecast:0, review-home:0, contexts:0, habits:0, pomodoro:0, search:0; body rgb(17, 22, 19) / rgb(228, 233, 229) |
| G9-perf | tests-r9.js | pass | 10019 tasks: open a 3,000-task project 631 ms (3000 rows, light rows after 150), inbox 518 ms, search "invoice" 235 ms (31 hits), complete one 691 ms |
| G9-ssrf-literals | tests-r9.js | pass | {"http://[::ffff:127.0.0.1]:9/x":400,"http://2130706433:9/x":400,"http://0x7f.0.0.1:9/x":400,"http://169.254.169.254/latest":400,"http://[::1]:9/x":400,"http://10.1.2.3/x":400} |
| G9-live-switch | tests-r9.js | pass | Settings → Sync control for live upload=false; text mentions "upload"/"live": []; API W11P.setLiveUpload=true |
| G9-native-scan | tests-r9.js | pass | native sources at b99e899 (changes since f8b0fa1: 9 files changed, 1147 insertions(+), 78 deletions(-)): watch=[] siri/intents=[] shortcuts=[] widgets=[] autofill=[] sticky windows=[] |
| G8-ssrf-hooks | tests-r8.js | pass | DNS-rebinding style host intranet.example.com → 127.0.0.1: outgoing webhook PATCH 400 (accepted=false); test delivery undefined; private listener received nothing; Slack https URL → 400; push endpoint https → 400; literal 127.0.0.1 webhook → 400; same host via ICS proxy → 403 that address is on a private network |
| G8-live-upload | tests-r8.js | pass | auto-sync switch on=true (sync consent this session=true); an edit on A (no manual sync) reached the server after 1570 ms and device B after 1897 ms |
| G8-sweep | tests-r8.js | pass | settings/general:0, settings/appearance:0, settings/reminders:0, settings/integrations:0, settings/data:0, settings/sync:0, calendar:0, today:0, inbox:0, settings-search:0, paste-scroll:0; settings search "time format" → Time format / Time format and task rows / Show task age; paste dialog 368px "Add 2 tasks? You pasted 2 line"; body rgb(17, 22, 19) / rgb(228, 233, 229) |
| G8-native-scan | tests-r8.js | pass | native sources at f8b0fa1 (desktop/, mobile/ unchanged since 54a489e): watch=[] siri/intents=[] shortcuts=[] widgets=[] autofill=[] sticky windows=[]; desktop capture window=true |
| G7-sweep | tests-r7.js | pass | settings/general:0, settings/calendar:0, settings/keyboard:0, settings/integrations:0, settings/data:0, inbox:0, today:0, upcoming:0, forecast:0, projects:0, select-mode:0, paste-dialog-w:368, paste-scroll:0; paste dialog "Add 3 tasks? You pasted 3 lines. Each li"; body colours rgb(17, 22, 19) / rgb(228, 233, 229) |
| G6-sweep | tests-r6.js | pass | calendar/month:0, calendar/week:0, calendar/schedule:0, today:0, forecast:0, settings/calendar:0, settings/integrations:0, settings/data:0, settings/general:0, pages:0, inbox:0, drawer:0, quickopen-w:368 |
| G6-notes-editor | tests-r6.js | pass | AFE loaded=true; round trip "# Plan\n\n- [ ] buy paint\n- [x] measure\n\n**bold** and [link](https://example.com)"; drawer shows ["INPUT:false","H1","INPUT:false","INPUT:true","STRONG","A","INPUT:false","INPUT:true"]; notes kept as Markdown=true |
| G-project-archive | tests-ui.js | pass | status=archived; gone from sidebar=true |
| G-export | tests-ui2.js | fail | export JSON length=0 |
| TH5-side-reorder | tests-r5.js | fail | start ["Alpha side","Omega side","Zeta side"]; Zeta dropped on Alpha's top edge → ["Zeta side","Alpha side","Omega side"] (nested=false); Alpha dropped on Omega's bottom edge → ["Zeta side","Omega side","Alpha side"]; after reload ["Zeta side","Omega side","Alpha side"]; Omega dropped on Zeta's middle → sub-project of Zeta=false |
| K6-archive | tests-r6.js | pass | status=archived; in Projects group=false; in Lists group=false; in Recent group=null; sidebar groups naming it: [] |
| G5-ws-leak | tests-r5.js | pass | Work open=true, sees server {}; after setting Work's own: syncServer()={"base":"https://work.example","token":"tok-work"}; back in Personal: {"url":"https://personal.example","token":"tok-personal"} |
| G5-sweep | tests-r5.js | pass | horizontal overflow px ["calendar:0","settings/calendar:0","settings/appearance:0","settings/integrations:0","summary:0","today:0","forecast:0","cal-month:0","cal-week:0","cal-schedule:0"]; Quick Open box {"w":324,"right":362,"vw":400}; dark body=true; holiday label colour none |
| G4-sweep | tests-r4.js | pass | routes with horizontal scroll at 400px dark: []; Add focus record dialog width 400/400; Magic Plus over the quick-add bar on: []; body bg=rgb(17, 22, 19) |
| TH6-cal-choose | tests-r6.js | pass | feeds ok; Today before: Standup=true, Piano=true; Settings rows ["Work Show in Today and Upcoming Imported file 1 event Remove [w9d-cal-show:true,vx-ics-del]","Family Show in Today and Upcoming Imported file 1 event Remove [w9d-cal-show:true,vx-ics-del]"]; per-calendar toggle: clicked w9d-cal-show; Today after: Standup=true, Piano=false; global events toggle in Today: clicked → Standup=false, Piano=false |
| K6-paste-lines | tests-r6.js | fail | paste into quick add → dialog "Add 3 tasks? You pasted 3 lines. Each line can become its own task; quick-add words such as dates and #tags work on ever"; field value ""; tasks created 1 ["Buy milk Call Ana Book dentist@2026-11-17"]; "Paste a list" dialog → 3 tasks ["Buy milk Call Ana Book dentist@2026-11-17","Buy milk","Call Ana@2026-11-17","Book dentist"] |
| OF6-plugin-model | tests-r6.js | fail | plug-in sees task fields ["attachments","completedAt","contexts","createdAt","done","due","estimate","flagged","focused","id","notes","planned","priority","project","projectId","recurrence","reminders","repeat","reviewAt","rrule","starred","start","status","tags","timeSpent","title","updatedAt"]; update(flag off, repeat off, reminder, review) → "err unsupported field: reviewEvery"; task after: starred=true, recurrence=true, reminders=[] |
| OF6-default-times | tests-r6.js | fail | time settings in General: ["defaultDueTime","defaultStartTime","defaultPlannedTime"]; quick add "tomorrow" with default 17:00 → due 2026-11-17T17:00; drawer date → 2026-11-20T17:00; defer/start default-time settings [] |
