# Trellis vs OmniFocus 4 — full benchmark, round 4

- **Tool:** OmniFocus 4
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-17
- **Trellis commit:** `d4d5aea` (branch feat/sync-and-native)
- **Auditor:** independent, round 4. Previous reports: `fullbench/round1/`, `round2/`, `round3/FULL-OMNIFOCUS.md`. Builder claims new since round 3 ("Present (fixed)" / "Partial (improved)" added at d4d5aea in `docs/benchmarks/FULL-OMNIFOCUS.md`) treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test unless noted; later files override earlier tests of the same id: tests-ui → tests-ui2 → tests-server → tests-r2 → tests-r2b → tests-r3 → **tests-r4**). All round-1–3 tests re-run on this commit (in four chunks), plus 26 new round-4 tests (K4-, TH4-, OF4-, G4-). Server tests start the real `server/`; PWA tests use `dist/web-pwa` (same JS as app/ at this commit); K4-voice injects a fake Web Speech recogniser (headless Chromium has no speech service). Results: `results.json` (full run: 232 pass / 2 fail; both failures back a Partial/Missing row). 87 tests cited here: 87 pass, 0 fail. Any page error fails a test.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 76 | 46 | 21 | 3 | 2 | 3 | 1 | 72 | 63.9% | 78.5% |
| Round 2 | 77 | 57 | 11 | 3 | 2 | 3 | 1 | 73 | 78.1% | 85.6% |
| Round 3 (d297ac0) | 78 | 68 | 4 | 0 | 2 | 3 | 1 | 74 | 91.9% | 94.6% |
| **Round 4 (d4d5aea)** | 79 | 71 | 3 | 0 | 1 | 3 | 1 | 75 | **94.7%** | **96.7%** |
| Round 4, round-3 rows only | 78 | 70 | 3 | 0 | 1 | 3 | 1 | 74 | 94.6% | 96.6% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 4)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Perspectives | 15 | 14 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Projects | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Actions | 16 | 16 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tags | 5 | 4 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Repeat | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Review | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Focus | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Capture | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Automation | 5 | 2 | 2 | 0 | 1 | 0 | 0 | 40.0% | 60.0% |
| Sync | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Notifications | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 5 | 3 | 1 | 0 | 0 | 1 | 0 | 75.0% | 87.5% |
| Customisation | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Search | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Navigation | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

Re-checked against the product's personal-use features.

- **Added in round 4 (1):** #79 Quick Open: type to jump to a project, tag or perspective (Present).
- **Added in rounds 2–3:** #77, #78.
- **Removed:** none.

## Changed vs round 3

| # | Feature | Round 3 | Round 4 | Reason (round-4 test) |
|---|---|---|---|---|
| 19 | Single-action lists | Different by design | Present | Project dialog switch: a single-action list is never stalled (not in the no-next-action set) and gets no next-action prompt; a normal project still does. (OF4-single) |
| 72 | App badge count options | Partial | Present | PWA badge: Flagged gave the open flagged count, Overdue and due soon gave overdue + due-soon count. (TH-badge, OF4-badge) |

2 rows changed status (2 up to Present, 0 up to Partial); 1 rows added. No row went down. Status unchanged but evidence or gap changed: #5 (Forecast tag now lists available actions only: a deferred tagged action and a later action in a sequential project stay out (round-3 caveat fixed).); #60 (Wider API confirmed (form → new project, tag rename, new perspective, alert), still narrower than Omni Automation.); #63 (trellis://paste with TaskPaper text imported a project with due / flag / tags into the target project; without a target into the Inbox.); #78 (Row menu → Dates → "Defer by a week": from today (11-23) or a week after the current defer date (11-20 → 11-27).).

## Builder claims (new since round 3)

6 rows carry a new claim in docs/benchmarks/FULL-OMNIFOCUS.md. Confirmed by my own tests: **6**; not confirmed: **0**.

| # | Feature | Builder claim | My status | Test |
|---|---|---|---|---|
| 5 | Forecast tag: actions with a chosen tag show in Forecast today | Present (fixed) | Present | OF-forecast-tag, OF4-forecast-tag |
| 19 | Single-action lists | Present (fixed) | Present | OF4-single |
| 60 | Omni Automation: JavaScript plug-ins inside the app | Partial (improved) | Partial | OF-automation, OF4-plugins |
| 63 | URL scheme (omnifocus:///add, paste) | Present (fixed) | Present | G-url-add, TH-url-update, OF4-paste |
| 72 | App badge count options | Present (fixed) | Present | TH-badge, OF4-badge |
| 78 | Quick date shortcuts in the action menu (defer / due tomorrow, next week) | Present (fixed) | Present | OF3-defer, OF4-defer-week |

### Builder claims not confirmed

None: every new claim held up in my own tests (Partial (improved) claims stay Partial).

## Prioritised remaining gaps

S ≤ 1 day, M ≤ 1 week, L > 1 week. Rows still Partial / Missing first, then caveats on Present rows.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | ~~Plug-in API: folders, tag hierarchy, perspective rules~~ (wave 6, W6D-08); a wider object model like Omni Automation | Partial | M |
| 2 | Native Shortcuts find / add / edit actions | Partial | L |
| 3 | Watch / Vision apps (widgets N/A on the web) | Partial | L |
| 4 | AppleScript (REST API / MCP instead) | Different by design | L |
| 5 | Location tags and Nearby perspective (need native geofencing) | N/A (web) | L |
| 6 | Global Quick Entry window (desktop shell only, not testable here) | Native — not testable here | S |
| 7 | ~~Plug-ins shared through sync: per-device approval flow not covered by my tests~~ Covered in wave 6 (W6D-08b, second device simulated) | Present | S |
| 8 | Due-soon badge follows the app-wide due-soon window only | Present | S — **Fixed (wave 6):** Settings → Appearance → App icon badge has its own "Due soon for the badge" window (default: same as the app) (W6U-09). |
| 9 | Single-action list is a project switch, not a separate project type in the sidebar | Present | S |
| 10 | Quick Open is the general command palette (projects, tasks, views mixed) | Present | S — **Fixed (wave 6):** Ctrl/Cmd+O opens Quick Open, a jump list of projects, tags and perspectives only (saved filters and built-in perspectives); Ctrl/Cmd+K stays the command palette (W6U-09). |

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
| 1 | Perspectives | Inbox perspective for unprocessed items | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present | Present | Present |  |
| 2 | Perspectives | Projects perspective: one outline of folders, projects and actions | knowledge-based | Present | OF-outline pass (tests-r2b.js:T['OF-outline']); ui-plan.js route outline (areas → projects → sections → action groups → actions) | Listed under the collapsed Extras group of the sidebar by default. | Partial | Present | Present |  |
| 3 | Perspectives | Tags perspective: actions grouped by tag | knowledge-based | Present | O-tags-persp pass (tests-ui2.js:T['O-tags-persp']); ui-flows.js BODY.contexts; Next grouped by context |  | Present | Present | Present |  |
| 4 | Perspectives | Forecast: day strip with due, deferred, planned items and calendar events | knowledge-based | Present | OF-forecast pass (tests-r2b.js:T['OF-forecast']); O-forecast pass (tests-ui2.js:T['O-forecast']); ui-plan.js route forecast (14-day strip + Past) | Calendar events only when a calendar source exists (claude.ai connector or native ICS). | Partial | Present | Present |  |
| 5 | Perspectives | Forecast tag: actions with a chosen tag show in Forecast today | knowledge-based | Present | OF-forecast-tag pass (tests-r3.js:T['OF-forecast-tag']); OF4-forecast-tag pass (tests-r4.js:T['OF4-forecast-tag']); org-extra.js settings.forecastTag (Settings → Calendar, tag Details) |  | Partial | Partial | Present | Present (fixed) |
| 6 | Perspectives | Flagged perspective | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); Important view |  | Present | Present | Present |  |
| 7 | Perspectives | Review perspective | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route; Weekly Review |  | Present | Present | Present |  |
| 8 | Perspectives | Completed perspective | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js history |  | Present | Present | Present |  |
| 9 | Perspectives | Nearby (location) perspective | knowledge-based | N/A (web) | - | Needs location services. | N/A (web) | N/A (web) | N/A (web) |  |
| 10 | Perspectives | Custom perspectives built from rules | knowledge-based | Present | G-saved-filter pass (tests-ui.js:T['G-saved-filter']); saved filters |  | Present | Present | Present |  |
| 11 | Perspectives | Rule groups: availability, status, tags, dates, duration with all/any/none | knowledge-based | Present | G-filter-logic pass (tests-r2.js:T['G-filter-logic']); O-filter-rules pass (tests-ui2.js:T['O-filter-rules']); parse.js compileQuery | Typed query instead of a rule editor. | Present | Present | Present |  |
| 12 | Perspectives | Grouping and sorting in perspectives | knowledge-based | Present | G-sort-group pass (tests-ui2.js:T['G-sort-group']); ltb-group / ltb-sort |  | Present | Present | Present |  |
| 13 | Perspectives | Perspective layouts (outline / columns) | knowledge-based | Present | O-layouts pass (tests-ui2.js:T['O-layouts']); filter views list/kanban/table/gantt |  | Present | Present | Present |  |
| 14 | Perspectives | Perspective icons and sidebar order | knowledge-based | Present | G-project-color-icon pass (tests-ui.js:T['G-project-color-icon']); OF-persp-order pass (tests-r3.js:T['OF-persp-order']); org-extra.js draggable sidebar perspectives (filter.order) |  | Partial | Partial | Present |  |
| 15 | Perspectives | Availability filter: available / remaining / first available / all | knowledge-based | Present | OF-avail pass (tests-r2b.js:T['OF-avail']); OF-persp-avail pass (tests-r3.js:T['OF-persp-avail']); Engine.availabilityFilter in Projects outline / Anytime + per-perspective switch (filter.availability) |  | Partial | Present | Present |  |
| 16 | Projects | Folders nest projects | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + sub-projects |  | Present | Present | Present |  |
| 17 | Projects | Parallel projects | knowledge-based | Present | O-parallel pass (tests-ui2.js:T['O-parallel']); flow parallel |  | Present | Present | Present |  |
| 18 | Projects | Sequential projects: only the first action is available | knowledge-based | Present | O-sequential pass (tests-ui2.js:T['O-sequential']); engine.js flow seq-all |  | Present | Present | Present |  |
| 19 | Projects | Single-action lists | knowledge-based | Present | OF4-single pass (tests-r4.js:T['OF4-single']); wave5-data.js §5 project.singleActions (Edit project → Single-action list) |  | Different by design | Different by design | Different by design | Present (fixed) |
| 20 | Projects | Project status: active / on hold / completed / dropped | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); G-project-complete pass (tests-ui2.js:T['G-project-complete']); Engine.isHeld; completeProject / cancelProject |  | Present | Present | Present |  |
| 21 | Projects | Project defer and due dates | knowledge-based | Present | OF-project-defer pass (tests-r2b.js:T['OF-project-defer']); H-project-when pass (tests-ui2.js:T['H-project-when']); project.start (Engine.laterMap .deferred) + project.due |  | Partial | Present | Present |  |
| 22 | Projects | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present | Present | Present |  |
| 23 | Projects | Complete project when its last action is done | knowledge-based | Present | OF-auto-complete pass (tests-r3.js:T['OF-auto-complete']); fixes-data.js project.autoComplete (COMPLETE_HOOKS) + Settings default projectAutoComplete | A completed project goes to status "archived", as a manually completed one does. | Partial | Partial | Present |  |
| 24 | Projects | Stalled project detection | knowledge-based | Present | O-stalled pass (tests-ui2.js:T['O-stalled']); Weekly Review project cards | A project whose only task is Waiting For counts as having a next action. | Present | Present | Present |  |
| 25 | Projects | Project templates (via plug-ins) (uncertain) | knowledge-based | Present | G-project-template pass (tests-ui2.js:T['G-project-template']); templates.js fromProject/applyTemplate |  | Partial | Present | Present |  |
| 26 | Actions | Action groups: nested actions, each group sequential or parallel | knowledge-based | Present | OF-action-group pass (tests-r2b.js:T['OF-action-group']); task.sequential (drawer switch) → Engine.laterInGroup |  | Partial | Present | Present |  |
| 27 | Actions | Outline editing: indent / outdent | knowledge-based | Present | O-indent pass (tests-ui2.js:T['O-indent']); ui-outline.js Tab / Shift+Tab |  | Present | Present | Present |  |
| 28 | Actions | Group completes when its last child completes | knowledge-based | Present | O-autocomplete-parent pass (tests-ui2.js:T['O-autocomplete-parent']); settings.autoCompleteParent |  | Present | Present | Present |  |
| 29 | Actions | Defer date hides an action until then | knowledge-based | Present | O-defer pass (tests-ui2.js:T['O-defer']); task.start |  | Present | Present | Present |  |
| 30 | Actions | Due date | knowledge-based | Present | O-due pass (tests-ui2.js:T['O-due']); task.due |  | Present | Present | Present |  |
| 31 | Actions | Planned date: intend to work on it, without hiding or deadline | knowledge-based | Present | H-when pass (tests-ui2.js:T['H-when']); task.planned |  | Present | Present | Present |  |
| 32 | Actions | Due-soon threshold setting and overdue/due-soon styling | knowledge-based | Present | O-overdue pass (tests-ui2.js:T['O-overdue']); OF-due-soon pass (tests-r3.js:T['OF-due-soon']); fixes-data.js settings.dueSoonDays (Due soon view, Forecast, row colour) |  | Partial | Partial | Present |  |
| 33 | Actions | Flags | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); starred |  | Present | Present | Present |  |
| 34 | Actions | Estimated duration | knowledge-based | Present | O-estimate pass (tests-ui2.js:T['O-estimate']); task.estimate; time<= filter |  | Present | Present | Present |  |
| 35 | Actions | Rich notes | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); Markdown notes |  | Present | Present | Present |  |
| 36 | Actions | Attachments in notes | knowledge-based | Present | G-attach-local pass (tests-r2.js:T['G-attach-local']); mindwtr-gaps.js localAttach + drawer Attach | Files up to 5 MB each are stored inside the task locally (larger ones need a sync server or claude.ai). | Partial | Present | Present |  |
| 37 | Actions | Complete or drop an action | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); toggleDone / cancelTask |  | Present | Present | Present |  |
| 38 | Actions | Batch editing several actions | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); bulk bar |  | Present | Present | Present |  |
| 39 | Actions | Copy a link to an item | knowledge-based | Present | O-copy-link pass (tests-ui2.js:T['O-copy-link']); d-copy-link; #task-<id> |  | Present | Present | Present |  |
| 40 | Tags | Multiple tags per action | knowledge-based | Present | G-tags pass (tests-r2.js:T['G-tags']); contexts[] and tags[] |  | Present | Present | Present |  |
| 41 | Tags | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); hierarchical contexts/tags |  | Present | Present | Present |  |
| 42 | Tags | Tag status active / on hold / dropped (on hold hides actions) | knowledge-based | Present | O-tag-hold pass (tests-ui2.js:T['O-tag-hold']); OF-tag-dropped pass (tests-r3.js:T['OF-tag-dropped']); fixes-data.js settings.tagDropped (Engine.tagDropped), Tags page Drop |  | Partial | Partial | Present |  |
| 43 | Tags | Location tags | knowledge-based | N/A (web) | - | Needs location services. | N/A (web) | N/A (web) | N/A (web) |  |
| 44 | Tags | Order tags by drag | knowledge-based | Present | OF-tag-order pass (tests-r3.js:T['OF-tag-order']); org-extra.js settings.tagOrder (drag on the Tags page / sidebar, ↑/↓) |  | Missing | Missing | Present |  |
| 45 | Repeat | Repeat on a fixed schedule | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict/exact |  | Present | Present | Present |  |
| 46 | Repeat | Defer another: next defer counted from completion | knowledge-based | Present | OF-defer-another pass (tests-r2b.js:T['OF-defer-another']); recur.js strategy "defer"; repeat editor option |  | Partial | Present | Present |  |
| 47 | Repeat | Due again: next due counted from completion | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy fluid |  | Present | Present | Present |  |
| 48 | Repeat | End a repeat on a date or after N times | knowledge-based | Present | G-repeat-ends pass (tests-ui.js:T['G-repeat-ends']); recur.js ends |  | Present | Present | Present |  |
| 49 | Repeat | Catch up automatically: skip missed occurrences (uncertain) | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict skips missed |  | Present | Present | Present |  |
| 50 | Repeat | Rich repeat rules (weekdays, nth weekday, last day) | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); recur.js byDay / nthWeekday |  | Present | Present | Present |  |
| 51 | Review | Per-project review interval | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); project.reviewEvery |  | Present | Present | Present |  |
| 52 | Review | Mark reviewed schedules the next review date | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); ui-outline.js markProjectReviewed |  | Present | Present | Present |  |
| 53 | Review | Review perspective sorted by next review date | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route |  | Present | Present | Present |  |
| 54 | Focus | Focus on chosen folders or projects, hiding everything else | knowledge-based | Present | OF-focus pass (tests-r2b.js:T['OF-focus']); O-focus-area pass (tests-ui2.js:T['O-focus-area']); ui-plan.js Focus picker (projects and/or areas) → focusScoped + banner |  | Partial | Present | Present |  |
| 55 | Capture | Quick Entry window (global on Mac) | knowledge-based | Native — not testable here | O-quick-entry pass (tests-ui2.js:T['O-quick-entry']); desktop global shortcut + capture window (native); in-app destination picker tested |  | Native — not testable here | Native — not testable here | Native — not testable here |  |
| 56 | Capture | Clippings / share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share |  | Present | Present | Present |  |
| 57 | Capture | Mail Drop: email to a private address | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present | Present | Present |  |
| 58 | Capture | Inbox processing / clean up | knowledge-based | Present | O-process pass (tests-ui2.js:T['O-process']); ui-flows.js Clarify |  | Present | Present | Present |  |
| 59 | Capture | Natural-language dates typed in date fields | knowledge-based | Present | TH-nl-when pass (tests-r2b.js:T['TH-nl-when']); ui-todo-tt.js "Type a date" field (due, planned or start) | A separate typed field beside the date pickers. | Partial | Present | Present |  |
| 60 | Automation | Omni Automation: JavaScript plug-ins inside the app | knowledge-based | Present (fixed) | OF-automation pass (tests-r3.js:T['OF-automation']); OF4-plugins pass (tests-r4.js:T['OF4-plugins']); org-extra.js plug-ins (Settings → Integrations, sandboxed iframe, postMessage API); W6D-08, W6D-08b (wave6-data.smoke.js); wave6-data.js plug-in API | API now covers tasks, projects (add / update / complete), tags (list / rename), perspectives (list / add / open / tasks) and alert / confirm / prompt / form dialogs (tested). Still no folders, tag hierarchy or perspective-rule editing; sharing plug-ins through sync with per-device approval was not tested here. Omni Automation exposes the whole database. Wave 6: folders (trellis.folders.list / add / update / move: areas holding projects), tag hierarchy (trellis.tags.tree / setParent, cycles refused), perspective rules (trellis.perspectives.rules / update with {match: all|any, rules: [{field, op, value, not}]} compiled to the filter query and validated, plus remove), all inside the same sandboxed iframe + checked postMessage calls (W6D-08). A plug-in shared through sync does not run on the second device until allowed there (two clicks), then runs; changed code from the other device stops it until approved again (W6D-08b). Narrower than Omni Automation by design (checked calls, no raw database access). | Missing | Missing | Partial | Present (fixed) |
| 61 | Automation | AppleScript | knowledge-based | Different by design | server REST API |  | Different by design | Different by design | Different by design |  |
| 62 | Automation | Shortcuts actions (find / add / edit) | knowledge-based | Partial | trellis://add only | URL scheme covers add / update / json; no native Shortcuts find / add / edit actions. | Partial | Partial | Partial |  |
| 63 | Automation | URL scheme (omnifocus:///add, paste) | knowledge-based | Present | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update pass (tests-r3.js:T['TH-url-update']); OF4-paste pass (tests-r4.js:T['OF4-paste']); trellis://add, update (token), show, json, paste (wave5-data.js urlPaste) |  | Partial | Partial | Present | Present (fixed) |
| 64 | Automation | TaskPaper import / export | knowledge-based | Present | OF-taskpaper pass (tests-r3.js:T['OF-taskpaper']); io-extra.js Importers.taskpaper + io-export-taskpaper | @tags map to Trellis contexts and @flagged to the star. | Partial | Partial | Present |  |
| 65 | Sync | Omni Sync Server / WebDAV sync | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js providers; server |  | Present | Present | Present |  |
| 66 | Sync | End-to-end encrypted sync | knowledge-based | Present | S-e2e pass (tests-server.js:T['S-e2e']); sync.js AES-GCM; server encrypted test |  | Present | Present | Present |  |
| 67 | Notifications | Notifications at due / defer / planned dates | knowledge-based | Present | O-notify-due pass (tests-ui2.js:T['O-notify-due']); reminders.js remindAtDue / remindAtStart |  | Present | Present | Present |  |
| 68 | Notifications | Custom notifications per action | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); multiple reminders |  | Present | Present | Present |  |
| 69 | Platform | Mac, iPhone, iPad, Watch, Vision, Web | knowledge-based | Partial | docs/native.md | No watch / vision. | Partial | Partial | Partial |  |
| 70 | Platform | Widgets / complications | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) | N/A (web) | N/A (web) |  |
| 71 | Platform | Print / export (CSV, HTML) | knowledge-based | Present | G-export pass (tests-ui2.js:T['G-export']); OF-print pass (tests-r2b.js:T['OF-print']); OF-html-export pass (tests-r3.js:T['OF-html-export']); io-extra.js io-export-html |  | Partial | Partial | Present |  |
| 72 | Platform | App badge count options | knowledge-based | Present | TH-badge pass (tests-r3.js:T['TH-badge']); OF4-badge pass (tests-r4.js:T['OF4-badge']); views-extra.js badge options incl. "Overdue and due soon" and "Flagged" |  | Missing | Missing | Partial | Present (fixed) |
| 73 | Customisation | Light / dark themes | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present | Present | Present |  |
| 74 | Customisation | Keyboard shortcuts (customisable on Mac) | knowledge-based | Present | G-keys pass (tests-ui2.js:T['G-keys']); OF-keys-rebind pass (tests-r3.js:T['OF-keys-rebind']); ui-extra.js settings.keyMap (Settings → Keyboard → Customise shortcuts) |  | Partial | Partial | Present |  |
| 75 | Search | Search the whole database | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); search box |  | Present | Present | Present |  |
| 76 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present | Present | Present |  |
| 77 | Actions | Undo (Cmd+Z) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new | Present | Present |  |
| 78 | Actions | Quick date shortcuts in the action menu (defer / due tomorrow, next week) | knowledge-based | Present | OF3-defer pass (tests-r3.js:T['OF3-defer']); OF4-defer-week pass (tests-r4.js:T['OF4-defer-week']); ui-interact.js row menu → Dates |  | new | new | Present | Present (fixed) |
| 79 | Navigation | Quick Open: type to jump to a project, tag or perspective | knowledge-based | Present | OF4-quick-open pass (tests-r4.js:T['OF4-quick-open']); Ctrl+K command palette (ui-plane.js openPalette) |  | new | new | new |  |

### Test observations (round 4)

| Test | File | Result | Observed |
|---|---|---|---|
| G-inbox | tests-ui.js | pass | status=inbox shown=1 |
| OF-outline | tests-r2b.js | pass | sidebar=true; areas=["Home","Work"]; projects=["Refresh the kitchen2 available · 5 openS","Outline proj2 available · 2 openParallel","Launch the club newsletter2 available · "]; sections=["Plan","Buy"]; nested child row=--depth:1\|row ; rows after collapsing project=0 |
| O-tags-persp | tests-ui2.js | pass | Contexts & Tags page lists @phone=true; Next grouped by context heads=["@computer3","@home2","@phone2"] |
| OF-forecast | tests-r2b.js | pass | cells=15; 11-18 "2026-11-18=1 due · 1 planned · 1 defer"; 11-24 "2026-11-24=1 repeat"; day groups=["Due1 Due 18Wednesday Actions","Planned1 Planned 18Planned Wednesday Act","Becomes available1 Defer 18Starts Wednes"]; Past lists overdue=true |
| O-forecast | tests-ui2.js | pass | day view lists due=true and defer=true |
| OF-forecast-tag | tests-r3.js | pass | Forecast tag #today: tagged available task shown=true; tagged task deferred to Dec 1 also shown=false; untagged hidden=true |
| OF4-forecast-tag | tests-r4.js | pass | Forecast today with tag #today: available tagged=true; deferred to Dec 1 shown=false; later in a sequential project shown=false; untagged shown=false |
| O-flag | tests-ui2.js | pass | star → listed in Important (Flagged)=1 |
| O-review-persp | tests-ui2.js | pass | review list order due(Refresh the kitchen)@122 before coming-up(Launch the club newsletter)@192: the kitchen Due Nov 10every week5 open Mark reviewedComing up1Launch the club newsletter Review Fridayevery week4 open Mark review |
| G-logbook | tests-ui.js | pass | completed item listed under a date group=true |
| G-saved-filter | tests-ui.js | pass | created via modal; in sidebar=true; matches only p4=true |
| G-filter-logic | tests-r2.js | pass | saved filter "(labels in a \|\| labels in b) && labels not in c" ok=true; search "(#a \| #b) & !#c" ok=true |
| O-filter-rules | tests-ui2.js | pass | search "@phone & time<=15 & 7 days" → only Short phone=true |
| G-sort-group | tests-ui2.js | pass | sorts=["default","due","start","review","priority","estimate","title","created","completed"] groups=["default","none","context","area","project","tag","energy","priority","completed"]; grouped heads=["Launch the club newslette","Refresh the kitchen2","No project2"]; priority order=[3,2,0,0,0,0] |
| O-layouts | tests-ui2.js | pass | filter view kinds=["list","gantt","table","kanban"]; kanban columns rendered=4 |
| G-project-color-icon | tests-ui.js | pass | project icon in sidebar=true; filter icon=true; colour applied=true; icon picker=true |
| OF-persp-order | tests-r3.js | pass | drag Gamma onto Alpha → ["f-c","f-a","f-b"]; after reload ["f-c","f-a","f-b"] |
| OF-avail | tests-r2b.js | pass | outline per mode [seq, parallel]: {"available":["S1","P1,P2"],"remaining":["S1,S2,S3","P1,P2,P-deferred"],"first":["S1","P1"]}; switch on Anytime=["available","remaining","first"] |
| OF-persp-avail | tests-r3.js | pass | Remaining shows deferred=true; Available hides it=true; kept after reload=true |
| G-areas | tests-ui.js | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 218<223; projects page groups by area=true |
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
| G-markdown | tests-ui.js | pass | preview html=<h3>Plan</h3><ul><li><strong>window</strong> seat</li><li><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></li></ul> |
| G-attach-local | tests-r2.js | pass | local attachments=receipt.png:image/png,memo.m4a:audio/mp4,plan.pdf:application/pdf; drawer image preview=1, audio player=1; kept after reload=3; in-app voice recording control=true |
| G-cancel | tests-ui.js | pass | cancelled=true status=archived; out of Next=true; History → Archived tab lists it marked Cancelled=true |
| G-multiselect | tests-ui.js | pass | selected=2; bulk status → ["someday","someday"] |
| O-copy-link | tests-ui2.js | pass | clipboard=rellis/app/index.html#task-mwj3e59ke8rp1; opening it opens the task=true |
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
| O-focus-area | tests-ui2.js | pass | key 1 → area filter Home {"mwj3e4rxz5nqz":"in"}; all visible rows in that area=true |
| O-quick-entry | tests-ui2.js | pass | in-app quick entry destination → project match=true |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| O-process | tests-ui2.js | pass | processing dialog: Item 1 of 4 Refine the task Quick-add syntax works here. Contexts and tags you type are added to the ones already picked |
| TH-nl-when | tests-r2b.js | pass | "tomorrow" → planned=2026-11-17; "next fri 3pm" → due=2026-11-20T15:00; "in 3 days" → start=2026-11-19 |
| OF-automation | tests-r3.js | pass | plug-in ran in iframe sandbox="allow-scripts"; command created "Weekly review (19 open)" tags=["review"] |
| OF4-plugins | tests-r4.js | pass | form dialog="New project From the plug-in “Setup” Name Kind home work Cancel Create"; after submit: project true notes="made by plug-in"; tag renamed → ["errands"]; perspective added=true; alert="Done From the plug-in “Setup” tags 6, renamed 1, perspectives 4 OK" |
| G-url-add | tests-ui2.js | pass | trellis://add link → task "Buy milk" due=2026-11-17; other actions parsed=[{"action":"update","params":{"id":"1"}},{"action":"open","params":{"id":"x"}}] |
| TH-url-update | tests-r3.js | pass | token made in Settings=true; update without token → "URL target"; with token → "Renamed" planned=2026-11-17 tags=["errand"]; show?id=upcoming → upcoming; json → {"secs":["Packing"],"tasks":["Pack charger"]} |
| OF4-paste | tests-r4.js | pass | paste target=Garden → {"a":{"p":"Spring cleanup","due":"2026-11-20","flag":true},"b":{"p":"Spring cleanup","tags":["errand"]},"c":{"p":"Garden","st":"next"}}; paste without target → {"st":"inbox","p":null} |
| OF-taskpaper | tests-r3.js | pass | imported: {"proj":"Garden Plan","due":"2026-11-20","flag":true,"tags":["errand"],"defer":"2026-11-18","sub":true,"ctx":["shop"],"old":"done","books":"sequential","loose":"inbox"}; export file=trellis-2026-11-16.taskpaper; re-import of export finds Order seeds=true (25 tasks) |
| S-sync | tests-server.js | pass | two devices pushed → server has 2 tasks; later edit wins on pull: "From phone edited" |
| S-sync-pwa | tests-server.js | pass | server now has PWA task=true; PWA pulled other device's task=true;  |
| S-e2e | tests-server.js | pass | server stores trellis-sync-enc (plaintext absent=true); device 2 decrypts+merges t2,t1; wrong passphrase → bad_passphrase |
| O-notify-due | tests-ui2.js | pass | alerts at due and start: 2 remindersHideDue nowDue soon alarmDue Today 10:03 AM Done10 min1 hourTomorrowOpenStartMy DayMove to tomorrowStarts nowDefer alarm Done10 min1 hour |
| G-multi-reminders | tests-ui.js | pass | reminders=2; alert fired at 10:05=true |
| G-export | tests-ui2.js | pass | export JSON length=34707 |
| OF-print | tests-r2b.js | pass | Print list button → window.print called 1×; print stylesheet=true; HTML export actions=["io-export-html"] |
| OF-html-export | tests-r3.js | pass | export file=trellis-2026-11-16.html; has project=true; 6122 bytes |
| TH-badge | tests-r3.js | pass | PWA: badge after a minute=3 (Today rows=3); options=["today","today-inbox","inbox","overdue","duesoon","flagged","off"]; Inbox → 5 (inbox open=5); Off → clear |
| OF4-badge | tests-r4.js | pass | PWA badge options=["today","today-inbox","inbox","overdue","duesoon","flagged","off"]; Flagged → 2 (open flagged=2); Overdue and due soon → 4 (my count, due-soon window 2 days: 4) |
| G-dark | tests-ui2.js | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| G-keys | tests-ui2.js | pass | j Enter opened=true; ? help=Keyboard shortcutsStandard preset. Change it in Settings./ or Ctrl+K Search? Thi |
| OF-keys-rebind | tests-r3.js | pass | recorded key for Go to Inbox: keyMap={"goInbox":"F2"}; pressing F2 on Next → inbox; after reload → inbox |
| G-search | tests-ui.js | pass | search="cabinet" rows=4 |
| G-phone | tests-ui2.js | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |
| G-undo | tests-r2b.js | pass | complete → done; Ctrl+Z → next; trash then Ctrl+Z → deletedAt=null |
| OF3-defer | tests-r3.js | pass | row menu → Dates: ["Back","Start today","Start tomorrow","Defer by a week","Due today","Due tomorrow","Due next week","Review next week","Clear start date","Clear due date","More dates…"]; Next week → start=null planned=undefined due=2026-11-23 |
| OF4-defer-week | tests-r4.js | pass | row menu → Dates items=["Back","Start today","Start tomorrow","Defer by a week","Due today","Due tomorrow","Due next week","Review next week","Clear start date","Clear due date","More dates…"]; Defer by a week: no defer → start 2026-11-23; defer Nov 20 → 2026-11-27 |
| OF4-quick-open | tests-r4.js | pass | Ctrl+K "kitchen" → items ["Refresh the kitchen\nProject","Book flights for the March conference\nInbox"] → Enter → project-mwj3e4ptke4b9; "forecast" → forecast |
| G4-nap | tests-r4.js | pass | UI completion on the project page → prompt "What's the next action for Prompt proj? This proje"; API completion then switch to Summary → modal after 3 s="" |
| G4-sweep | tests-r4.js | pass | routes with horizontal scroll at 400px dark: []; Add focus record dialog width 400/400; Magic Plus over the quick-add bar on: []; body bg=rgb(17, 22, 19) |
| G3-sweep | tests-r3.js | pass | routes with horizontal page scroll at 400px: []; dark body background=rgb(17, 22, 19) |
