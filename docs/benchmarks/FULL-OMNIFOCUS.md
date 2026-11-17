# Trellis vs OmniFocus 4 — full benchmark, round 5

- **Tool:** OmniFocus 4
- **Source basis:** knowledge-based (closed-source product; checklist from public documentation and product knowledge as of 2025–2026; rows marked "(uncertain)" are features I am not sure of)
- **Date:** 2026-11-17
- **Trellis commit:** `c5b1d82` (branch feat/sync-and-native)
- **Auditor:** independent, round 5. Previous reports: `fullbench/round1/` … `round4/FULL-OMNIFOCUS.md`. Builder claims new since round 4 (wave 6 "Present (fixed)" / "Partial (improved)" / "Fixed (wave 6)" notes at c5b1d82 in `docs/benchmarks/FULL-OMNIFOCUS.md`) treated as unverified; every status below comes from my own tests.
- **Tests:** `fullbench/ticktick-things-of/` — single runner `run.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00, fresh page with `ACT.examples()` per test unless noted; later files override earlier tests of the same id: tests-ui → tests-ui2 → tests-server → tests-r2 → tests-r2b → tests-r3 → tests-r4 → **tests-r5**). App under test: a frozen `git archive` copy of c5b1d82 (`frozen/`; PWA rebuilt from it with `scripts/build-web.js pwa`). All 234 round-1–4 tests re-run (four chunks, `chunks.js`), plus 15 new round-5 tests (K5-, TH5-, OF5-, G5-). Server tests start the real `server/` (K5-ics-proxy: real sync server + a local feed server without CORS headers; the feed host is allowed through the operator setting `TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS=localhost`, everything else goes through the normal SSRF checks); OF5-badge-soon uses the PWA with `navigator.setAppBadge` captured. Results: `results-r5.json` (full run: 248 pass / 1 fail; the failure backs a Missing row). 91 tests cited here: 91 pass, 0 fail. Any page error fails a test.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 1 (103e6cb) | 76 | 46 | 21 | 3 | 2 | 3 | 1 | 72 | 63.9% | 78.5% |
| Round 2 | 77 | 57 | 11 | 3 | 2 | 3 | 1 | 73 | 78.1% | 85.6% |
| Round 3 (d297ac0) | 78 | 68 | 4 | 0 | 2 | 3 | 1 | 74 | 91.9% | 94.6% |
| Round 4 (d4d5aea) | 79 | 71 | 3 | 0 | 1 | 3 | 1 | 75 | 94.7% | 96.7% |
| **Round 5 (c5b1d82)** | 79 | 71 | 3 | 0 | 1 | 3 | 1 | 75 | **94.7%** | **96.7%** |
| Round 5, round-4 rows only | 79 | 71 | 3 | 0 | 1 | 3 | 1 | 75 | 94.7% | 96.7% |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown (round 5)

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

- **Added in round 5 (0):** none.
- **Added in rounds 2–4:** #77, #78, #79.
- **Removed:** none.

## Changed vs round 4

| # | Feature | Round 4 | Round 5 | Reason (round-5 test) |
|---|---|---|---|---|
| – | none | | | |

0 rows changed status (0 up to Present, 0 up to Partial); 0 rows added. No row went down. Status unchanged but evidence or gap changed: #60 (Folders, tag hierarchy, perspective rules and the sync approval flow confirmed; commands of a shared plug-in cannot be invoked on the second device, and commands are reachable only from Settings.); #72 (Round-4 caveat fixed: the badge has its own due-soon window (1 day → 2, 5 days → 3, back to "same as the app" → 2; the app's due-soon setting unchanged).); #79 (Round-4 caveat fixed: Ctrl/Cmd+O opens Quick Open with projects, tags and perspectives only (no tasks); Enter / arrows open them; Ctrl+K stays the command palette.).

## Builder claims (new since round 4)

3 rows carry a new wave-6 claim in docs/benchmarks/FULL-OMNIFOCUS.md (status claims and "Fixed (wave 6)" notes on Present rows' caveats). Confirmed by my own tests: **2**; not confirmed: **1**.

| # | Feature | Builder claim | My status | Test |
|---|---|---|---|---|
| 60 | Omni Automation: JavaScript plug-ins inside the app | Present (fixed) | Partial | OF-automation, OF4-plugins, OF5-plugins, OF5-plugin-share |
| 72 | App badge count options | Present (fixed) | Present | TH-badge, OF4-badge, OF5-badge-soon |
| 79 | Quick Open: type to jump to a project, tag or perspective | Present (fixed) | Present | OF4-quick-open, OF5-quick-open |

## Builder claims not confirmed

- **#60 Omni Automation: JavaScript plug-ins inside the app** — claimed Present (fixed), I find **Partial**: API now also covers folders (list / add / update / move, duplicate names refused), tag hierarchy (tree / setParent, cycles refused) and perspective rules (rules / update / remove, invalid fields refused) — tested. Sharing through sync asks on the second device (two clicks), then the plug-in runs; changed code stops it until allowed again (tested). Still missing against Omni Automation: plug-in commands can be run only from the plug-in list in Settings → Integrations (no Automation menu, toolbar, command palette or keyboard shortcut), and a plug-in that arrives through sync has no way to run its commands on the receiving device at all (only its top-level code runs); the object model is a checked subset (task fields are title, notes, dates, status, tags, contexts, priority, estimate and project — no repeat rules, flags-as-such, attachments, review dates or notifications; code: org-extra.js pluginFields).

## Prioritised remaining gaps

S ≤ 1 day, M ≤ 1 week, L > 1 week. Rows still Partial / Missing first, then caveats on Present rows.

| Priority | Gap | Current status | Effort |
|---|---|---|---|
| 1 | Plug-ins: run commands from a menu / toolbar / command palette / keyboard shortcut, and from plug-ins shared through sync; wider object model (attachments, repeats, review, notifications) | Partial | M (wave 7: palette, task menu, keys and shared commands fixed, W7D-04; wider object model still open) |
| 2 | Native Shortcuts find / add / edit actions | Partial | L |
| 3 | Watch / Vision apps (widgets N/A on the web) | Partial | L |
| 4 | AppleScript (REST API / MCP instead) | Different by design | L |
| 5 | Location tags and Nearby perspective (need native geofencing) | N/A (web) | L |
| 6 | Global Quick Entry window (desktop shell only, not testable here) | Native — not testable here | S |
| 7 | Quick Open ranking: exact > prefix > word > partial on names whatever the type; recent places first with an empty query — wave 7 (W7U-10) | Present | S |
| 8 | Single-action list is a project switch, not a separate project type in the sidebar | Present | S |
| 9 | Plug-in API limits seen in code (org-extra.js): 60 calls per second and 100 new items per plug-in session, so bulk plug-ins must batch | Present | S |

## Round-4 bugs, regressions and other findings

- **Round-4 bug lists:** my round-4 reports listed no open bugs (both round-3 bugs were fixed then). Re-checked: G4-ics-first and G4-nap still pass.
- **Workspace credential leak (round-4 Mindwtr audit, fix 7d67c22): fixed.** With a second workspace set to its own sync target, it starts with no sync-server address/token, its own server is used by the calendar fetch fallback, and switching back to Personal finds Personal's token untouched (G5-ws-leak).
- **Bug (new, OmniFocus #60):** a plug-in shared through sync runs on the second device once allowed, but the commands it registers cannot be run there: the run buttons are drawn only for the device's own plug-ins (org-extra.js settings list uses `s.list`, not the shared ones) and plug-in commands are not in the command palette (OF5-plugin-share). **Fixed in wave 7** (W7D-04): shared plug-ins' commands are listed and run on the receiving device, and commands are in the command palette.
- Minor: the calendar schedule (agenda) view shows a holiday only on a day that already lists items, so Christmas is missing there when nothing is planned that day (K5-holidays).
- Markdown in task names (wave 6, on by default): `2*3*4`, `file_name_v2 and my_var` stay as typed; `**milk**` renders bold; a `[docs](https://…)` link opens a new tab without opening the row; raw HTML in a title stays text; the detail field keeps the raw Markdown (G5-md-titles). Not a bug; TickTick and Things show task names as plain text.
- **No regressions:** all 234 round-1–4 tests pass on c5b1d82 (round 4: 232 / 2; the two round-4 failures — holidays in the calendar, sidebar reorder — now pass).
- Layout: at 400 px in dark mode, Calendar (month / week / schedule with holidays and lunar dates), Settings → Calendar / Appearance / Integrations, Summary, Today and Forecast have no horizontal page scroll; the Quick Open dialog fits (324 px wide); no page errors (G5-sweep). G4-sweep and G3-sweep also pass.
- Audit note: tests ran against a frozen `git archive` copy of c5b1d82 (`ticktick-things-of/frozen/`, PWA rebuilt from it) so translation-only commits during the audit could not change behaviour.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status (round 5) | Evidence (test id → result; file:test) | Gap note | Round 1 | Round 2 | Round 3 | Round 4 | New builder claim |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Perspectives | Inbox perspective for unprocessed items | knowledge-based | Present | G-inbox pass (tests-ui.js:T['G-inbox']); ui-base.js BODY.inbox |  | Present | Present | Present | Present |  |
| 2 | Perspectives | Projects perspective: one outline of folders, projects and actions | knowledge-based | Present | OF-outline pass (tests-r2b.js:T['OF-outline']); ui-plan.js route outline (areas → projects → sections → action groups → actions) | Listed under the collapsed Extras group of the sidebar by default. | Partial | Present | Present | Present |  |
| 3 | Perspectives | Tags perspective: actions grouped by tag | knowledge-based | Present | O-tags-persp pass (tests-ui2.js:T['O-tags-persp']); ui-flows.js BODY.contexts; Next grouped by context |  | Present | Present | Present | Present |  |
| 4 | Perspectives | Forecast: day strip with due, deferred, planned items and calendar events | knowledge-based | Present | OF-forecast pass (tests-r2b.js:T['OF-forecast']); O-forecast pass (tests-ui2.js:T['O-forecast']); ui-plan.js route forecast (14-day strip + Past) | Calendar events only when a calendar source exists (claude.ai connector or native ICS). | Partial | Present | Present | Present |  |
| 5 | Perspectives | Forecast tag: actions with a chosen tag show in Forecast today | knowledge-based | Present | OF-forecast-tag pass (tests-r3.js:T['OF-forecast-tag']); OF4-forecast-tag pass (tests-r4.js:T['OF4-forecast-tag']); org-extra.js settings.forecastTag (Settings → Calendar, tag Details) |  | Partial | Partial | Present | Present |  |
| 6 | Perspectives | Flagged perspective | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); Important view |  | Present | Present | Present | Present |  |
| 7 | Perspectives | Review perspective | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route; Weekly Review |  | Present | Present | Present | Present |  |
| 8 | Perspectives | Completed perspective | knowledge-based | Present | G-logbook pass (tests-ui.js:T['G-logbook']); ui-views.js history |  | Present | Present | Present | Present |  |
| 9 | Perspectives | Nearby (location) perspective | knowledge-based | N/A (web) | - | Needs location services. | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 10 | Perspectives | Custom perspectives built from rules | knowledge-based | Present | G-saved-filter pass (tests-ui.js:T['G-saved-filter']); saved filters |  | Present | Present | Present | Present |  |
| 11 | Perspectives | Rule groups: availability, status, tags, dates, duration with all/any/none | knowledge-based | Present | G-filter-logic pass (tests-r2.js:T['G-filter-logic']); O-filter-rules pass (tests-ui2.js:T['O-filter-rules']); parse.js compileQuery | Typed query instead of a rule editor. | Present | Present | Present | Present |  |
| 12 | Perspectives | Grouping and sorting in perspectives | knowledge-based | Present | G-sort-group pass (tests-ui2.js:T['G-sort-group']); ltb-group / ltb-sort |  | Present | Present | Present | Present |  |
| 13 | Perspectives | Perspective layouts (outline / columns) | knowledge-based | Present | O-layouts pass (tests-ui2.js:T['O-layouts']); filter views list/kanban/table/gantt |  | Present | Present | Present | Present |  |
| 14 | Perspectives | Perspective icons and sidebar order | knowledge-based | Present | G-project-color-icon pass (tests-ui.js:T['G-project-color-icon']); OF-persp-order pass (tests-r3.js:T['OF-persp-order']); org-extra.js draggable sidebar perspectives (filter.order) |  | Partial | Partial | Present | Present |  |
| 15 | Perspectives | Availability filter: available / remaining / first available / all | knowledge-based | Present | OF-avail pass (tests-r2b.js:T['OF-avail']); OF-persp-avail pass (tests-r3.js:T['OF-persp-avail']); Engine.availabilityFilter in Projects outline / Anytime + per-perspective switch (filter.availability) |  | Partial | Present | Present | Present |  |
| 16 | Projects | Folders nest projects | knowledge-based | Present | G-areas pass (tests-ui.js:T['G-areas']); areas + sub-projects |  | Present | Present | Present | Present |  |
| 17 | Projects | Parallel projects | knowledge-based | Present | O-parallel pass (tests-ui2.js:T['O-parallel']); flow parallel |  | Present | Present | Present | Present |  |
| 18 | Projects | Sequential projects: only the first action is available | knowledge-based | Present | O-sequential pass (tests-ui2.js:T['O-sequential']); engine.js flow seq-all |  | Present | Present | Present | Present |  |
| 19 | Projects | Single-action lists | knowledge-based | Present | OF4-single pass (tests-r4.js:T['OF4-single']); wave5-data.js §5 project.singleActions (Edit project → Single-action list) |  | Different by design | Different by design | Different by design | Present |  |
| 20 | Projects | Project status: active / on hold / completed / dropped | knowledge-based | Present | G-held-project pass (tests-ui2.js:T['G-held-project']); G-project-complete pass (tests-ui2.js:T['G-project-complete']); Engine.isHeld; completeProject / cancelProject |  | Present | Present | Present | Present |  |
| 21 | Projects | Project defer and due dates | knowledge-based | Present | OF-project-defer pass (tests-r2b.js:T['OF-project-defer']); H-project-when pass (tests-ui2.js:T['H-project-when']); project.start (Engine.laterMap .deferred) + project.due |  | Partial | Present | Present | Present |  |
| 22 | Projects | Project notes | knowledge-based | Present | H-project-notes pass (tests-ui2.js:T['H-project-notes']); project.notes |  | Present | Present | Present | Present |  |
| 23 | Projects | Complete project when its last action is done | knowledge-based | Present | OF-auto-complete pass (tests-r3.js:T['OF-auto-complete']); fixes-data.js project.autoComplete (COMPLETE_HOOKS) + Settings default projectAutoComplete | A completed project goes to status "archived", as a manually completed one does. | Partial | Partial | Present | Present |  |
| 24 | Projects | Stalled project detection | knowledge-based | Present | O-stalled pass (tests-ui2.js:T['O-stalled']); Weekly Review project cards | A project whose only task is Waiting For counts as having a next action. | Present | Present | Present | Present |  |
| 25 | Projects | Project templates (via plug-ins) (uncertain) | knowledge-based | Present | G-project-template pass (tests-ui2.js:T['G-project-template']); templates.js fromProject/applyTemplate |  | Partial | Present | Present | Present |  |
| 26 | Actions | Action groups: nested actions, each group sequential or parallel | knowledge-based | Present | OF-action-group pass (tests-r2b.js:T['OF-action-group']); task.sequential (drawer switch) → Engine.laterInGroup |  | Partial | Present | Present | Present |  |
| 27 | Actions | Outline editing: indent / outdent | knowledge-based | Present | O-indent pass (tests-ui2.js:T['O-indent']); ui-outline.js Tab / Shift+Tab |  | Present | Present | Present | Present |  |
| 28 | Actions | Group completes when its last child completes | knowledge-based | Present | O-autocomplete-parent pass (tests-ui2.js:T['O-autocomplete-parent']); settings.autoCompleteParent |  | Present | Present | Present | Present |  |
| 29 | Actions | Defer date hides an action until then | knowledge-based | Present | O-defer pass (tests-ui2.js:T['O-defer']); task.start |  | Present | Present | Present | Present |  |
| 30 | Actions | Due date | knowledge-based | Present | O-due pass (tests-ui2.js:T['O-due']); task.due |  | Present | Present | Present | Present |  |
| 31 | Actions | Planned date: intend to work on it, without hiding or deadline | knowledge-based | Present | H-when pass (tests-ui2.js:T['H-when']); task.planned |  | Present | Present | Present | Present |  |
| 32 | Actions | Due-soon threshold setting and overdue/due-soon styling | knowledge-based | Present | O-overdue pass (tests-ui2.js:T['O-overdue']); OF-due-soon pass (tests-r3.js:T['OF-due-soon']); fixes-data.js settings.dueSoonDays (Due soon view, Forecast, row colour) |  | Partial | Partial | Present | Present |  |
| 33 | Actions | Flags | knowledge-based | Present | O-flag pass (tests-ui2.js:T['O-flag']); starred |  | Present | Present | Present | Present |  |
| 34 | Actions | Estimated duration | knowledge-based | Present | O-estimate pass (tests-ui2.js:T['O-estimate']); task.estimate; time<= filter |  | Present | Present | Present | Present |  |
| 35 | Actions | Rich notes | knowledge-based | Present | G-markdown pass (tests-ui.js:T['G-markdown']); Markdown notes |  | Present | Present | Present | Present |  |
| 36 | Actions | Attachments in notes | knowledge-based | Present | G-attach-local pass (tests-r2.js:T['G-attach-local']); mindwtr-gaps.js localAttach + drawer Attach | Files up to 5 MB each are stored inside the task locally (larger ones need a sync server or claude.ai). (wave 7: files over 5 MB are kept on the device in IndexedDB up to a configurable cap, default 50 MB; W7D-07) | Partial | Present | Present | Present |  |
| 37 | Actions | Complete or drop an action | knowledge-based | Present | G-cancel pass (tests-ui.js:T['G-cancel']); toggleDone / cancelTask |  | Present | Present | Present | Present |  |
| 38 | Actions | Batch editing several actions | knowledge-based | Present | G-multiselect pass (tests-ui.js:T['G-multiselect']); bulk bar |  | Present | Present | Present | Present |  |
| 39 | Actions | Copy a link to an item | knowledge-based | Present | O-copy-link pass (tests-ui2.js:T['O-copy-link']); d-copy-link; #task-<id> |  | Present | Present | Present | Present |  |
| 40 | Tags | Multiple tags per action | knowledge-based | Present | G-tags pass (tests-r2.js:T['G-tags']); contexts[] and tags[] |  | Present | Present | Present | Present |  |
| 41 | Tags | Nested tags | knowledge-based | Present | G-nested-tags pass (tests-r2.js:T['G-nested-tags']); hierarchical contexts/tags |  | Present | Present | Present | Present |  |
| 42 | Tags | Tag status active / on hold / dropped (on hold hides actions) | knowledge-based | Present | O-tag-hold pass (tests-ui2.js:T['O-tag-hold']); OF-tag-dropped pass (tests-r3.js:T['OF-tag-dropped']); fixes-data.js settings.tagDropped (Engine.tagDropped), Tags page Drop |  | Partial | Partial | Present | Present |  |
| 43 | Tags | Location tags | knowledge-based | N/A (web) | - | Needs location services. | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 44 | Tags | Order tags by drag | knowledge-based | Present | OF-tag-order pass (tests-r3.js:T['OF-tag-order']); org-extra.js settings.tagOrder (drag on the Tags page / sidebar, ↑/↓) |  | Missing | Missing | Present | Present |  |
| 45 | Repeat | Repeat on a fixed schedule | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict/exact |  | Present | Present | Present | Present |  |
| 46 | Repeat | Defer another: next defer counted from completion | knowledge-based | Present | OF-defer-another pass (tests-r2b.js:T['OF-defer-another']); recur.js strategy "defer"; repeat editor option |  | Partial | Present | Present | Present |  |
| 47 | Repeat | Due again: next due counted from completion | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy fluid |  | Present | Present | Present | Present |  |
| 48 | Repeat | End a repeat on a date or after N times | knowledge-based | Present | G-repeat-ends pass (tests-ui.js:T['G-repeat-ends']); recur.js ends |  | Present | Present | Present | Present |  |
| 49 | Repeat | Catch up automatically: skip missed occurrences (uncertain) | knowledge-based | Present | O-repeat-modes pass (tests-ui2.js:T['O-repeat-modes']); strategy strict skips missed |  | Present | Present | Present | Present |  |
| 50 | Repeat | Rich repeat rules (weekdays, nth weekday, last day) | knowledge-based | Present | G-repeat-rules pass (tests-ui.js:T['G-repeat-rules']); recur.js byDay / nthWeekday |  | Present | Present | Present | Present |  |
| 51 | Review | Per-project review interval | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); project.reviewEvery |  | Present | Present | Present | Present |  |
| 52 | Review | Mark reviewed schedules the next review date | knowledge-based | Present | O-review-interval pass (tests-ui2.js:T['O-review-interval']); ui-outline.js markProjectReviewed |  | Present | Present | Present | Present |  |
| 53 | Review | Review perspective sorted by next review date | knowledge-based | Present | O-review-persp pass (tests-ui2.js:T['O-review-persp']); review-projects route |  | Present | Present | Present | Present |  |
| 54 | Focus | Focus on chosen folders or projects, hiding everything else | knowledge-based | Present | OF-focus pass (tests-r2b.js:T['OF-focus']); O-focus-area pass (tests-ui2.js:T['O-focus-area']); ui-plan.js Focus picker (projects and/or areas) → focusScoped + banner |  | Partial | Present | Present | Present |  |
| 55 | Capture | Quick Entry window (global on Mac) | knowledge-based | Native — not testable here | O-quick-entry pass (tests-ui2.js:T['O-quick-entry']); desktop global shortcut + capture window (native); in-app destination picker tested |  | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here |  |
| 56 | Capture | Clippings / share extension | knowledge-based | Present | G-share-target pass (tests-ui2.js:T['G-share-target']); PWA share_target; Android share |  | Present | Present | Present | Present |  |
| 57 | Capture | Mail Drop: email to a private address | knowledge-based | Present | S-email-in pass (tests-server.js:T['S-email-in']); server email-in | Needs the self-hosted server. | Present | Present | Present | Present |  |
| 58 | Capture | Inbox processing / clean up | knowledge-based | Present | O-process pass (tests-ui2.js:T['O-process']); ui-flows.js Clarify |  | Present | Present | Present | Present |  |
| 59 | Capture | Natural-language dates typed in date fields | knowledge-based | Present | TH-nl-when pass (tests-r2b.js:T['TH-nl-when']); ui-todo-tt.js "Type a date" field (due, planned or start) | A separate typed field beside the date pickers. | Partial | Present | Present | Present |  |
| 60 | Automation | Omni Automation: JavaScript plug-ins inside the app | knowledge-based | Present (fixed) | OF-automation pass (tests-r3.js:T['OF-automation']); OF4-plugins pass (tests-r4.js:T['OF4-plugins']); OF5-plugins pass (tests-r5.js:T['OF5-plugins']); OF5-plugin-share pass (tests-r5.js:T['OF5-plugin-share']); org-extra.js plug-ins (Settings → Integrations, sandboxed iframe, postMessage API); W7D-04 pass (app/test/wave7-data.smoke.js); wave7-data.js §3 | (wave 7) Plug-in commands are now in the command palette (Ctrl+K, "Commands"), in the task context menu when the plug-in declares `{context: "task"}` (the command gets the task), and bindable to a key through Settings → Keyboard (actions "Plug-in: …", settings.keyMap, synced); Settings → Integrations → Plug-in commands lists every running plug-in's commands with Run and key buttons, including allowed plug-ins shared through sync, whose commands now run on the receiving device (W7D-04). Remaining: the object model stays a checked subset (no repeat rules, attachments, review dates or notifications). API now also covers folders (list / add / update / move, duplicate names refused), tag hierarchy (tree / setParent, cycles refused) and perspective rules (rules / update / remove, invalid fields refused) — tested. Sharing through sync asks on the second device (two clicks), then the plug-in runs; changed code stops it until allowed again (tested). Still missing against Omni Automation: plug-in commands can be run only from the plug-in list in Settings → Integrations (no Automation menu, toolbar, command palette or keyboard shortcut), and a plug-in that arrives through sync has no way to run its commands on the receiving device at all (only its top-level code runs); the object model is a checked subset (task fields are title, notes, dates, status, tags, contexts, priority, estimate and project — no repeat rules, flags-as-such, attachments, review dates or notifications; code: org-extra.js pluginFields). | Missing | Missing | Partial | Partial | Present (fixed) |
| 61 | Automation | AppleScript | knowledge-based | Different by design | server REST API |  | Different by design | Different by design | Different by design | Different by design |  |
| 62 | Automation | Shortcuts actions (find / add / edit) | knowledge-based | Partial | trellis://add only | URL scheme covers add / update / json; no native Shortcuts find / add / edit actions. | Partial | Partial | Partial | Partial |  |
| 63 | Automation | URL scheme (omnifocus:///add, paste) | knowledge-based | Present | G-url-add pass (tests-ui2.js:T['G-url-add']); TH-url-update pass (tests-r3.js:T['TH-url-update']); OF4-paste pass (tests-r4.js:T['OF4-paste']); trellis://add, update (token), show, json, paste (wave5-data.js urlPaste) |  | Partial | Partial | Present | Present |  |
| 64 | Automation | TaskPaper import / export | knowledge-based | Present | OF-taskpaper pass (tests-r3.js:T['OF-taskpaper']); io-extra.js Importers.taskpaper + io-export-taskpaper | @tags map to Trellis contexts and @flagged to the star. | Partial | Partial | Present | Present |  |
| 65 | Sync | Omni Sync Server / WebDAV sync | knowledge-based | Present | S-sync pass (tests-server.js:T['S-sync']); S-sync-pwa pass (tests-server.js:T['S-sync-pwa']); sync.js providers; server |  | Present | Present | Present | Present |  |
| 66 | Sync | End-to-end encrypted sync | knowledge-based | Present | S-e2e pass (tests-server.js:T['S-e2e']); sync.js AES-GCM; server encrypted test |  | Present | Present | Present | Present |  |
| 67 | Notifications | Notifications at due / defer / planned dates | knowledge-based | Present | O-notify-due pass (tests-ui2.js:T['O-notify-due']); reminders.js remindAtDue / remindAtStart |  | Present | Present | Present | Present |  |
| 68 | Notifications | Custom notifications per action | knowledge-based | Present | G-multi-reminders pass (tests-ui.js:T['G-multi-reminders']); multiple reminders |  | Present | Present | Present | Present |  |
| 69 | Platform | Mac, iPhone, iPad, Watch, Vision, Web | knowledge-based | Partial | docs/native.md | No watch / vision. | Partial | Partial | Partial | Partial |  |
| 70 | Platform | Widgets / complications | knowledge-based | N/A (web) | - | Impossible in a web page; native shells have none. | N/A (web) | N/A (web) | N/A (web) | N/A (web) |  |
| 71 | Platform | Print / export (CSV, HTML) | knowledge-based | Present | G-export pass (tests-ui2.js:T['G-export']); OF-print pass (tests-r2b.js:T['OF-print']); OF-html-export pass (tests-r3.js:T['OF-html-export']); io-extra.js io-export-html |  | Partial | Partial | Present | Present |  |
| 72 | Platform | App badge count options | knowledge-based | Present | TH-badge pass (tests-r3.js:T['TH-badge']); OF4-badge pass (tests-r4.js:T['OF4-badge']); OF5-badge-soon pass (tests-r5.js:T['OF5-badge-soon']); views-extra.js badge options incl. "Overdue and due soon" and "Flagged" |  | Missing | Missing | Partial | Present | Present (fixed) |
| 73 | Customisation | Light / dark themes | knowledge-based | Present | G-dark pass (tests-ui2.js:T['G-dark']); theme tokens |  | Present | Present | Present | Present |  |
| 74 | Customisation | Keyboard shortcuts (customisable on Mac) | knowledge-based | Present | G-keys pass (tests-ui2.js:T['G-keys']); OF-keys-rebind pass (tests-r3.js:T['OF-keys-rebind']); ui-extra.js settings.keyMap (Settings → Keyboard → Customise shortcuts) |  | Partial | Partial | Present | Present |  |
| 75 | Search | Search the whole database | knowledge-based | Present | G-search pass (tests-ui.js:T['G-search']); search box |  | Present | Present | Present | Present |  |
| 76 | Platform | Works on a phone-width screen | knowledge-based | Present | G-phone pass (tests-ui2.js:T['G-phone']); ui-layout.js |  | Present | Present | Present | Present |  |
| 77 | Actions | Undo (Cmd+Z) | knowledge-based | Present | G-undo pass (tests-r2b.js:T['G-undo']); main.js Ctrl+Z → S.lastUndo |  | new | Present | Present | Present |  |
| 78 | Actions | Quick date shortcuts in the action menu (defer / due tomorrow, next week) | knowledge-based | Present | OF3-defer pass (tests-r3.js:T['OF3-defer']); OF4-defer-week pass (tests-r4.js:T['OF4-defer-week']); ui-interact.js row menu → Dates |  | new | new | Present | Present |  |
| 79 | Navigation | Quick Open: type to jump to a project, tag or perspective | knowledge-based | Present | OF4-quick-open pass (tests-r4.js:T['OF4-quick-open']); OF5-quick-open pass (tests-r5.js:T['OF5-quick-open']); Ctrl+K command palette (ui-plane.js openPalette) | Wave 7: ranking is by match on the name, whatever the type — exact, then prefix, then a later word, then partial — and an empty query lists the places you opened most recently first (W7U-10, test/wave7-ui.smoke.js). | new | new | new | Present | Present (fixed) |

### Test observations (round 5)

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
| G-sort-group | tests-ui2.js | pass | sorts=["default","due","start","review","priority","estimate","title","created","completed"] groups=["default","none","context","area","project","tag","energy","priority","completed"]; grouped heads=["Refresh the kitchen2","Launch the club newslette","No project2"]; priority order=[3,2,0,0,0,0] |
| O-layouts | tests-ui2.js | pass | filter view kinds=["list","gantt","table","kanban"]; kanban columns rendered=4 |
| G-project-color-icon | tests-ui.js | pass | project icon in sidebar=true; filter icon=true; colour applied=true; icon picker=true |
| OF-persp-order | tests-r3.js | pass | drag Gamma onto Alpha → ["f-c","f-a","f-b"]; after reload ["f-c","f-a","f-b"] |
| OF-avail | tests-r2b.js | pass | outline per mode [seq, parallel]: {"available":["S1","P1,P2"],"remaining":["S1,S2,S3","P1,P2,P-deferred"],"first":["S1","P1"]}; switch on Anytime=["available","remaining","first"] |
| OF-persp-avail | tests-r3.js | pass | Remaining shows deferred=true; Available hides it=true; kept after reload=true |
| G-areas | tests-ui.js | pass | area "Home" holds project "Refresh the kitchen"; sidebar order area<project 226<231; projects page groups by area=true |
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
| O-copy-link | tests-ui2.js | pass | clipboard=frozen/app/index.html#task-mwj3e5rohqdjf; opening it opens the task=true |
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
| O-focus-area | tests-ui2.js | pass | key 1 → area filter Home {"mwj3e4q5miqnq":"in"}; all visible rows in that area=true |
| O-quick-entry | tests-ui2.js | pass | in-app quick entry destination → project match=true |
| G-share-target | tests-ui2.js | pass | PWA share-target launch → inbox task "Shared article https://example.com/a"; manifest share_target=true |
| S-email-in | tests-server.js | pass | address https://sync.example.com/v1/email-in/tmail_…; JSON mail → task "Renew passport" status=inbox; raw RFC822 mail → 201, found=1 |
| O-process | tests-ui2.js | pass | processing dialog: Item 1 of 4 Refine the task Quick-add syntax works here. Contexts and tags you type are added to the ones already picked |
| TH-nl-when | tests-r2b.js | pass | "tomorrow" → planned=2026-11-17; "next fri 3pm" → due=2026-11-20T15:00; "in 3 days" → start=2026-11-19 |
| OF-automation | tests-r3.js | pass | plug-in ran in iframe sandbox="allow-scripts"; command created "Weekly review (19 open)" tags=["review"] |
| OF4-plugins | tests-r4.js | pass | form dialog="New project From the plug-in “Setup” Name Kind home work Cancel Create"; after submit: project true notes="made by plug-in"; tag renamed → ["errands"]; perspective added=true; alert="Done From the plug-in “Setup” tags 6, renamed 1, perspectives 4 OK" |
| OF5-plugins | tests-r5.js | pass | plug-in result {"move":{"id":"mwj3e65nfq8yp","folderId":"mwj3e65mc2kh3"},"folders":[["Fix roof"]],"dupe":"refused: a folder with that name exists","sp":{"name":"outdoor","parent":"home"},"cycle":"refused: that would put the tag inside itself","tree":[{"name":"home","depth":0,"parent":null},{"name":"outdoor","depth":1,"parent":"home"}],"upd":{"id":"mwj3e65rbq9i5","name":"Home stuff","query":"tag:home OR tag:outdoor","rules":{"match"; state {"area":true,"inArea":true,"parent":"home","q":"tag:home OR tag:outdoor","temp":false}; sidebar shows the folder=true |
| OF5-plugin-share | tests-r5.js | pass | device B before allowing: running=0, ran=0, listed with code=true; after two clicks: running=1, ran=1; its command "Say hello": run buttons=0, in command palette=false; after the code changed on the other device: running=0, new code ran=false |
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
| OF5-badge-soon | tests-r5.js | pass | bsoon selects=1; badge mode=duesoon; selects ["vx-set-sel=today,today-inbox,inbox,overdue,duesoon,flagged,off","w6u-bsoon=,0,1,2,3,5,7,14"]; badge with app window (1 day)=2; badge window 5 days=3; back to "same as app"=2; app due-soon setting unchanged=1 |
| G-dark | tests-ui2.js | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| G-keys | tests-ui2.js | pass | j Enter opened=true; ? help=Keyboard shortcutsStandard preset. Change it in Settings./ or Ctrl+K Search? Thi |
| OF-keys-rebind | tests-r3.js | pass | recorded key for Go to Inbox: keyMap={"goInbox":"F2"}; pressing F2 on Next → inbox; after reload → inbox |
| G-search | tests-ui.js | pass | search="cabinet" rows=4 |
| G-phone | tests-ui2.js | pass | scrollWidth at 400px: inbox:400 next:400 calendar:400 today:400; bottom tab bar=true |
| G-undo | tests-r2b.js | pass | complete → done; Ctrl+Z → next; trash then Ctrl+Z → deletedAt=null |
| OF3-defer | tests-r3.js | pass | row menu → Dates: ["Back","Start today","Start tomorrow","Defer by a week","Due today","Due tomorrow","Due next week","Review next week","Clear start date","Clear due date","More dates…"]; Next week → start=null planned=undefined due=2026-11-23 |
| OF4-defer-week | tests-r4.js | pass | row menu → Dates items=["Back","Start today","Start tomorrow","Defer by a week","Due today","Due tomorrow","Due next week","Review next week","Clear start date","Clear due date","More dates…"]; Defer by a week: no defer → start 2026-11-23; defer Nov 20 → 2026-11-27 |
| OF4-quick-open | tests-r4.js | pass | Ctrl+K "kitchen" → items ["Refresh the kitchen\nProject","Book flights for the March conference\nInbox"] → Enter → project-mwj3e4r7ftki0; "forecast" → forecast |
| OF5-quick-open | tests-r5.js | pass | "kitchen" → ["#kitchenware [Tag]","Kitchen focus [Perspective]","Refresh the kitchen [Project]"] (task listed=false); "refresh" Enter → project-mwj3e4ti30c16; "kitchenw" → tag-kitchenware; "kitchen f" → filter-f-kit; "forec" → forecast; Ctrl+K still opens the command palette=true |
| G5-ws-leak | tests-r5.js | pass | Work open=true, sees server {}; after setting Work's own: syncServer()={"base":"https://work.example","token":"tok-work"}; back in Personal: {"url":"https://personal.example","token":"tok-personal"} |
| G5-md-titles | tests-r5.js | pass | rows [{"txt":"Multiply 2*3*4 today Actions","html":""},{"txt":"Rename file_name_v2 and my_var Actions","html":""},{"txt":"Buy milk and eggs Actions","html":"<strong>milk</strong>"},{"txt":"Read docs now Actions","html":"<a href=\"https://example.com/x\" target=\"_blank\" rel=\"noopener noreferrer\" class=\"w6u-tl\" data-act=\"w6u-link\">docs</a>"},{"txt":"Use npm i <b>x</b> Actions","html":"<code>npm i</code>"}]; link count=1, opened new tab=true (url chrome-error://chromewebdata/), drawer opened by link click=false; drawer title raw="Buy **milk** and *eggs*" |
| G5-sweep | tests-r5.js | pass | horizontal overflow px ["calendar:0","settings/calendar:0","settings/appearance:0","settings/integrations:0","summary:0","today:0","forecast:0","cal-month:0","cal-week:0","cal-schedule:0"]; Quick Open box {"w":324,"right":362,"vw":400}; dark body=true; holiday label colour none |
| G4-nap | tests-r4.js | pass | UI completion on the project page → prompt "What's the next action for Prompt proj? This proje"; API completion then switch to Summary → modal after 3 s="" |
| G4-sweep | tests-r4.js | pass | routes with horizontal scroll at 400px dark: []; Add focus record dialog width 400/400; Magic Plus over the quick-add bar on: []; body bg=rgb(17, 22, 19) |
| G3-sweep | tests-r3.js | pass | routes with horizontal page scroll at 400px: []; dark body background=rgb(17, 22, 19) |
