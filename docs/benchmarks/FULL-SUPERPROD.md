# Full benchmark (round 2): Trellis vs Super Productivity

| | |
|---|---|
| Tool | Super Productivity (MIT) |
| Source basis | docs+code |
| Reference | `scratchpad/ref/src/super-productivity/`: README, `docs/wiki/*`, `src/assets/i18n/en.json`, `src/app/features/**`, `default-global-config.const.ts` |
| Date | 2026-11-16 (browser clock pinned to Mon 2026-11-16 10:00 unless a test says otherwise) |
| Trellis commit | `e27fa60` (branch feat/sync-and-native) — round 1 was `103e6cb` |
| Auditor | Independent; app code and docs not modified |
| Tests | `fullbench/sp-vikunja/` — runner `run-all.sh` (→ `run.js` over `sp1.js`, `sp2.js`, `sp3.js`, `sp4.js`, `sp5.js`, `sp6.js`, `sp7.js`; round-2 tests and status changes in `ovr-sp.js`, applied by `ovr.js`), results in `results.json`, log in `run-all.log`; report built by `report2.js` |

Scope: everything one person uses. OS-level lock screen and team features are N/A. Many SP keys exist only in Trellis's **Super Productivity key preset** (Settings → Keyboard); rows say so where that matters. Quick-add tests use `quickAddMode: "superprod"` (how an SP user would configure Trellis now that Mindwtr syntax is the default).

**Round-1 bugs:** all five are fixed and verified (tag link SP-A12, subtasks follow parent SP-S10, planned date in Later today / tomorrow SP-T04 / SP-T06, the C key SP-K10, blocks past midnight SP-P04).

**Regression / behaviour change found in round 2:** the round-1 idle tests failed on this commit because the **row play button now starts a Pomodoro focus session** (Mindwtr "row play → Pomodoro" in `js/mindwtr-gaps.js`, active whenever the focus timer is in Pomodoro mode, the default). The task is still tracked, but idle detection is suppressed during focus sessions, so time tracked from a row's play button never gets an idle prompt. Idle works when tracking is started with Y or the details panel (tests updated to do that; SP-I01 notes it). SP's play button is plain tracking, so SP-F06 now reads as an always-on variant of "start focus with tracking" (still Partial: no option).

**Also corrected:** SP-D15 — the desktop build has had a global quick-capture shortcut and a tray since before round 1, so "OS shortcuts and tray" is not N/A; it moved to SP-X03 (Native — not testable here), and plugins are scored Missing (possible in a web app).

## Score

| Status | Round 1 (202 rows) | Round 2 (205 rows) |
|---|---|---|
| Present | 131 | 162 |
| Partial | 39 | 23 |
| Missing | 20 | 8 |
| Different by design | 9 | 9 |
| N/A (web) | 3 | 2 |
| Native — not testable here | 0 | 1 |

| | Round 1 | Round 2 |
|---|---|---|
| **Coverage = Present ÷ (all − N/A − Native)** | 131 ÷ 199 = **65.8%** | 162 ÷ 202 = **80.2%** |
| **Coverage incl. partial = (Present + 0.5 × Partial) ÷ same** | **75.6%** | **85.9%** |

- Tests run in round 2: 194 (every Present row has one; 32 more confirm a Partial/Missing gap — marked “neg”, they pass while the gap is still there and fail when it closes). All 194 passed in the final run, with no page errors.
- Builder claims re-tested: 29 rows marked “Present (fixed)” in `docs/benchmarks/FULL-SUPERPROD.md`; confirmed 28, not confirmed 1.

## Group breakdown (round 2)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial | Round 1 coverage |
|---|---|---|---|---|---|---|---|---|---|---|
| Capture & short syntax | 24 | 20 | 3 | 0 | 1 | 0 | 0 | 83.3% | 89.6% | 66.7% |
| Today & daily planning | 12 | 11 | 0 | 0 | 1 | 0 | 0 | 91.7% | 91.7% | 58.3% |
| Planner & schedule | 13 | 9 | 4 | 0 | 0 | 0 | 0 | 69.2% | 84.6% | 58.3% |
| Task attributes | 30 | 26 | 1 | 1 | 2 | 0 | 0 | 86.7% | 88.3% | 66.7% |
| Subtasks | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 70.0% |
| Repeating tasks | 15 | 14 | 0 | 0 | 1 | 0 | 0 | 93.3% | 93.3% | 60.0% |
| Time tracking | 15 | 12 | 1 | 1 | 1 | 0 | 0 | 80.0% | 83.3% | 66.7% |
| Idle & breaks | 10 | 7 | 1 | 1 | 0 | 1 | 0 | 77.8% | 83.3% | 77.8% |
| Focus mode | 12 | 9 | 2 | 1 | 0 | 0 | 0 | 75.0% | 83.3% | 75.0% |
| Reminders | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 80.0% |
| Finish day & metrics | 11 | 7 | 2 | 1 | 0 | 1 | 0 | 70.0% | 80.0% | 70.0% |
| Worklog & history | 8 | 6 | 1 | 0 | 1 | 0 | 0 | 75.0% | 81.3% | 62.5% |
| Boards & habits | 10 | 7 | 2 | 1 | 0 | 0 | 0 | 70.0% | 80.0% | 70.0% |
| Selection & keyboard | 12 | 11 | 1 | 0 | 0 | 0 | 0 | 91.7% | 95.8% | 72.7% |
| Data, sync & settings | 18 | 8 | 5 | 2 | 2 | 0 | 1 | 47.1% | 61.8% | 50.0% |

## Full table

Evidence: test id → `file:row-test` (Playwright in Chromium against `file:///home/user/trellis/app/index.html`, local mode, 1280×860 unless stated; any page error fails the test). Quick-add tests set `S.settings.quickAddMode` to `superprod` / `vikunja` explicitly (Mindwtr syntax is now the default). “R1” is the round-1 status.

| # | Group | Feature (reference behaviour) | Source | R1 | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|---|
| SP-C01 | Capture & short syntax | Shift+A opens the add-task bar from any view | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-C01 → `sp1.js:SP-C01` pass | Needs Settings → Keyboard → Super Productivity preset (Standard preset uses a/o/q). |
| SP-C02 | Capture & short syntax | #tag adds/creates a tag; space required before # | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C02 → `sp1.js:SP-C02` pass |  |
| SP-C03 | Capture & short syntax | +Project prefix match (>=3 chars, spaces ignored, shortest title wins) | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C03 → `sp1.js:SP-C03` pass |  |
| SP-C04 | Capture & short syntax | Estimate tokens 10m, 1h 30m, t1.5h | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C04 → `sp1.js:SP-C04` pass |  |
| SP-C05 | Capture & short syntax | Spent/estimate split 1h/2h and spent-only 30m/ | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C05 → `sp1.js:SP-C05` pass |  |
| SP-C06 | Capture & short syntax | @date/time (@tomorrow 4pm, @friday, @4pm, @2030-10-12T13:37) sets the planned date | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C06 → `sp1.js:SP-C06` pass |  |
| SP-C07 | Capture & short syntax | @09h / @14h30 clock form = next occurrence of that time; @25h stays in title | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C07 → `sp1.js:SP-C07` pass |  |
| SP-C08 | Capture & short syntax | @<n><weekday> nth occurrence, noon rule on the same weekday | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C08 → `sp1.js:SP-C08` pass |  |
| SP-C09 | Capture & short syntax | @every/@daily recurrence phrases (weekday name, 15th, weekday, 2 weeks, daily 6am) | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C09 → `sp1.js:SP-C09` pass |  |
| SP-C10 | Capture & short syntax | Past time pushes first repeat a full period ahead; @every weekday never starts on a weekend | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C10 → `sp1.js:SP-C10` pass |  |
| SP-C11 | Capture & short syntax | !deadline syntax sets a deadline separate from the @ planned date (opt-in) | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C11 → `sp1.js:SP-C11` pass | Always on in SP mode (SP: off by default, opt-in). |
| SP-C12 | Capture & short syntax | p1/p2/p3 whole-word lowercase priority, last wins; P1/p4/p10 stay | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C12 → `sp1.js:SP-C12` pass |  |
| SP-C13 | Capture & short syntax | Email addresses are not parsed as dates/syntax | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C13 → `sp1.js:SP-C13` pass |  |
| SP-C14 | Capture & short syntax | Malformed tokens (Task#urgent, Task+Project) left alone | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C14 → `sp1.js:SP-C14` pass |  |
| SP-C15 | Capture & short syntax | Settings switch individual syntax forms (tag/project/due/deadline/priority) on or off | `docs/wiki/3.02-Settings-and-Preferences.md` | Partial | Present (fixed) | SP-C15 (neg) → `ovr-sp.js:SP-C15` pass; UX-04 (app/test/ui-extra.smoke.js; js/ui-extra.js) | Settings → Quick add → Short syntax switches: tag, context, project/section, date, deadline, priority, estimate, repeat, reminder, person, area, status, energy. A switched-off kind stays in the title as typed (settings.qaTokens, synced). |
| SP-C16 | Capture & short syntax | Detected tokens highlighted inline in the input while typing | `docs/wiki/3.04-Short-Syntax.md` | Partial | Present (fixed) | SP-C16 → `sp1.js:SP-C16` pass; UX-04 (app/test/ui-extra.smoke.js; js/ui-extra.js) | Detected tokens are highlighted inside the add bar as you type (Super Productivity style included: #tag, 30m, @date), coloured by kind; click one to keep it as plain text. |
| SP-C17 | Capture & short syntax | Add-bar autocomplete for tags, projects and dates | `docs/wiki/3.04-Short-Syntax.md` | Present | **Present** | SP-C17 → `sp1.js:SP-C17` pass |  |
| SP-C18 | Capture & short syntax | Toggle adds the new task at the top or bottom of the list | `docs/wiki/3.04-Short-Syntax.md` | Missing | **Present** | SP-C18 → `ovr-sp.js:SP-C18` pass | Add-bar toggle (Alt+3 / Ctrl+3) and a setting; 'off' means the list's own order (bottom for default-sorted lists). |
| SP-C19 | Capture & short syntax | Ctrl+1..9 in add bar open project/schedule/tags/estimate/repeat/deadline pickers | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Missing | **Present** | SP-C19 → `ovr-sp.js:SP-C19` pass | Alt+1…9 (Ctrl+1…9 also bound but browsers may keep Ctrl+digits): search, note, top, project, plan, tags, estimate, repeat, deadline pickers. |
| SP-C20 | Capture & short syntax | Add-bar note field (Ctrl+Enter) to capture notes with the task | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Missing | **Present** | SP-C20 → `ovr-sp.js:SP-C20` pass | Note field via Alt+2/Ctrl+2; Ctrl+Enter in the note adds the task. Ctrl+Enter in the title input does not reveal the note field (SP does). |
| SP-C21 | Capture & short syntax | Add bar search mode adds an existing task/issue to the current context | `docs/wiki/2.03-Add-Tasks.md` | Missing | **Present** | SP-C21 → `ovr-sp.js:SP-C21` pass | Search mode adds an existing task to the current list (project, My Day …); issue-provider search is covered by SP-D07. |
| SP-C22 | Capture & short syntax | Adding inside a project / tag / Today assigns that context | `docs/wiki/2.03-Add-Tasks.md` | Present | **Present** | SP-C22 → `sp1.js:SP-C22` pass |  |
| SP-C23 | Capture & short syntax | Share-sheet / URL-scheme titles stored literally (no syntax) | `docs/wiki/3.04-Short-Syntax.md` | Different by design | **Different by design** | code review | Trellis parses shared text with quick-add syntax. |
| SP-C24 | Capture & short syntax | Editing a title re-parses short syntax (priority/tags/date) | `docs/wiki/3.04-Short-Syntax.md` | Missing | **Partial** | SP-C24 (neg) → `ovr-sp.js:SP-C24` pass | Tags, project, priority and estimate are re-read from an edited title, but @date tokens are not (SP parses a date in a title edit as the due date); text stays in the title. |
| SP-T01 | Today & daily planning | Today lists tasks planned/due today plus tasks added to Today | `docs/wiki/4.01-The-Today-View.md` | Present | **Present** | SP-T01 → `sp2.js:SP-T01` pass |  |
| SP-T02 | Today & daily planning | Start-of-next-day setting moves the day boundary past midnight (Today and tracking use the logical day) | `docs/wiki/3.02-Settings-and-Preferences.md` | Partial | **Present** | SP-T02 → `ovr-sp.js:SP-T02` pass |  |
| SP-T03 | Today & daily planning | Manual order of Today's list (drag / move keys) is saved | `docs/wiki/4.01-The-Today-View.md` | Partial | **Present** | SP-T03 → `ovr-sp.js:SP-T03` pass | Saved via the move keys (Ctrl+Shift/Alt+↑↓); dragging inside My Day does not reorder. |
| SP-T04 | Today & daily planning | Tasks timed later today are separated into a 'Later today' section | `docs/wiki/4.01-The-Today-View.md` | Partial | **Present** | SP-T04 → `ovr-sp.js:SP-T04` pass |  |
| SP-T05 | Today & daily planning | Unfinished tasks from previous days offered for today (add one / add all) | `docs/wiki/4.01-The-Today-View.md` | Present | **Present** | SP-T05 → `sp2.js:SP-T05` pass |  |
| SP-T06 | Today & daily planning | Offer to pull tomorrow's planned tasks into today | `src/app/features/add-tasks-for-tomorrow` | Partial | **Present** | SP-T06 → `ovr-sp.js:SP-T06` pass |  |
| SP-T07 | Today & daily planning | Shift+T adds the focused task to Today | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-T07 → `sp2.js:SP-T07` pass | Super Productivity key preset only. |
| SP-T08 | Today & daily planning | One-click Today / Tomorrow / Next week schedule buttons | `docs/wiki/2.05-Manage-Scheduled-Tasks.md` | Present | **Present** | SP-T08 → `sp2.js:SP-T08` pass |  |
| SP-T09 | Today & daily planning | Starting time tracking adds the task to Today | `docs/wiki/4.14-How-Time-Is-Logged.md` | Present | **Present** | SP-T09 → `sp2.js:SP-T09` pass |  |
| SP-T10 | Today & daily planning | Today header shows time worked today and estimate remaining | `docs/wiki/4.01-The-Today-View.md` | Present | **Present** | SP-T10 → `sp2.js:SP-T10` pass |  |
| SP-T11 | Today & daily planning | Inbox project is the default home of uncategorised tasks | `docs/wiki/4.02-Inbox-View.md` | Different by design | **Different by design** | code review | Inbox is a GTD status; tasks may have no project. |
| SP-T12 | Today & daily planning | Setting chooses the default project for new tasks | `docs/wiki/3.02-Settings-and-Preferences.md` | Present | **Present** | SP-T12 → `sp2.js:SP-T12` pass |  |
| SP-P01 | Planner & schedule | Planner board: rolling multi-day columns of planned tasks, drag between days | `docs/wiki/4.03-Planner-View.md` | Partial | Present (fixed) | SP-P01 (neg) → `ovr-sp.js:SP-P01` pass; VX-03 views-extra.smoke.js (js/views-extra.js) | Planner route: an Unplanned tray plus 3–14 side-by-side day columns with capacity; drag between days or from the tray; Today/Upcoming also have a board layout. |
| SP-P02 | Planner & schedule | Planner capacity: planned workload vs available work hours with % | `docs/wiki/4.03-Planner-View.md` | Present | **Present** | SP-P02 → `sp2.js:SP-P02` pass |  |
| SP-P03 | Planner & schedule | Future instances of repeating tasks projected on their days | `docs/wiki/4.03-Planner-View.md` | Present | **Present** | SP-P03 → `sp2.js:SP-P03` pass | Needs the 'show future repeats' setting. |
| SP-P04 | Planner & schedule | Timed task running past midnight continues on the next day | `docs/wiki/4.04-Schedule-View.md` | Missing | **Present** | SP-P04 → `ovr-sp.js:SP-P04` pass |  |
| SP-P05 | Planner & schedule | Schedule flows untimed tasks around fixed events within work hours using estimates | `docs/wiki/4.04-Schedule-View.md` | Present | **Present** | SP-P05 → `sp2.js:SP-P05` pass |  |
| SP-P06 | Planner & schedule | Work start/end and lunch break block the schedule | `docs/wiki/4.04-Schedule-View.md` | Present | **Present** | SP-P06 → `sp2.js:SP-P06` pass |  |
| SP-P07 | Planner & schedule | Day header warns when planned work exceeds available time | `docs/wiki/4.03-Planner-View.md` | Present | **Present** | SP-P07 → `sp2.js:SP-P07` pass |  |
| SP-P08 | Planner & schedule | Tasks-without-time tray with free-time line; drag from tray to timeline | `docs/wiki/4.04-Schedule-View.md` | Partial | Present (fixed) | SP-P08 (neg) → `ovr-sp.js:SP-P08` pass; VX-03 views-extra.smoke.js (js/views-extra.js) | Planner tray of unplanned tasks with a "Free time left today" line; Calendar Day/Week Plan panel shows the free time left for the day (work hours minus timed tasks and events). |
| SP-P09 | Planner & schedule | Drag a task onto the timeline to give it a time | `docs/wiki/4.04-Schedule-View.md` | Present | **Present** | SP-P09 → `sp2.js:SP-P09` pass |  |
| SP-P10 | Planner & schedule | Deadline marker flags the day a task's deadline falls on | `docs/wiki/4.03-Planner-View.md` | Present | **Present** | SP-P10 → `sp2.js:SP-P10` pass |  |
| SP-P11 | Planner & schedule | External calendar (iCal) events shown and block time | `docs/wiki/4.03-Planner-View.md` | Partial | Present (fixed) | SP-P11 (neg) → `ovr-sp.js:SP-P11` pass; VX-05 views-extra.smoke.js (js/views-extra.js) | Settings → Calendar → Calendar subscriptions (iCal URL) in every build, or an .ics file import when the host blocks browser requests; events show in Calendar, Today, Upcoming, Planner and count as busy in capacity/free time. |
| SP-P12 | Planner & schedule | Planner keyboard: arrows between cards, Ctrl+Shift+Left/Right moves a card a day | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Partial | Present (fixed) | SP-P12 → `sp2.js:SP-P12` pass; VX-04 views-extra.smoke.js (js/views-extra.js) | Planner / board cards: arrows or J/K move between cards and columns, Ctrl+Shift+←/→ moves a card a day (focus follows), Enter/Space opens. |
| SP-A01 | Task attributes | Enter on the focused task edits its title | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-A01 → `sp3.js:SP-A01` pass | SP key preset (Standard preset uses F2). |
| SP-A02 | Task attributes | Markdown task notes rendered | `docs/wiki/4.10-Task-Notes.md` | Present | **Present** | SP-A02 → `sp3.js:SP-A02` pass |  |
| SP-A03 | Task attributes | Configurable default notes template for new tasks | `docs/wiki/3.02-Settings-and-Preferences.md` | Missing | **Present** | SP-A03 → `ovr-sp.js:SP-A03` pass |  |
| SP-A04 | Task attributes | Markdown checklist in notes shows x/y progress; check all / clear completed | `src/app/features/markdown-checklist` | Partial | **Present** | SP-A04 → `ovr-sp.js:SP-A04` pass |  |
| SP-A05 | Task attributes | Priority High/Medium/Low from context menu or bulk; icon on row | `docs/wiki/4.09-Task-Attributes.md` | Present | **Present** | SP-A05 → `sp3.js:SP-A05` pass |  |
| SP-A06 | Task attributes | Priority icon preset (chevrons / numbers) | `default-global-config.const.ts priorityIconPreset` | Present | **Present** | SP-A06 → `sp3.js:SP-A06` pass | Label styles (P1–P4 / Low–Urgent / 1–5) rather than icon shapes. |
| SP-A07 | Task attributes | Attach files or links to a task (L) | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Partial | **Present** | SP-A07 → `ovr-sp.js:SP-A07` pass | Files up to 5 MB are kept inside the task when there is no host asset store (local/web mode); larger files need the asset store or sync server. |
| SP-A08 | Task attributes | Project bookmarks bar (links, files, commands) | `docs/wiki/4.06-Project-View.md` | Missing | Present (fixed) | SP-A08 (neg) → `ovr-sp.js:SP-A08` pass; OX-S10, OX-S14 (app/test/org-extra.smoke.js) | Project page Bookmarks bar: add (http(s)/mailto only), reorder and remove links that open in a new tab. Files and shell commands are not possible in a web app. |
| SP-A09 | Task attributes | Project notes | `docs/wiki/4.06-Project-View.md` | Present | **Present** | SP-A09 → `sp3.js:SP-A09` pass | One notes field per project, not a list of notes. |
| SP-A10 | Task attributes | Project colour / theme | `docs/wiki/4.06-Project-View.md` | Present | **Present** | SP-A10 → `sp3.js:SP-A10` pass |  |
| SP-A11 | Task attributes | Tags with colours | `docs/wiki/4.07-Tag-View.md` | Present | **Present** | SP-A11 → `sp3.js:SP-A11` pass |  |
| SP-A12 | Task attributes | Open a tag to see its tasks across projects (with project badge) | `docs/wiki/4.07-Tag-View.md` | Partial | **Present** | SP-A12 → `ovr-sp.js:SP-A12` pass | Tag link opens a search result list (tag:x), not a dedicated tag page with its own settings. |
| SP-A13 | Task attributes | Filter by tags: any (OR), all (AND), no tags | `docs/wiki/4.07-Tag-View.md` | Present | **Present** | SP-A13 → `sp3.js:SP-A13` pass | Through search/saved-filter syntax, not a tag-chip picker. |
| SP-A14 | Task attributes | Project folders in the sidebar | `docs/wiki/4.06-Project-View.md` | Different by design | **Different by design** | code review | Areas (one level) plus nested sub-projects serve the same grouping goal. |
| SP-A15 | Task attributes | Hide a single project from the sidebar without archiving | `docs/wiki/4.06-Project-View.md` | Partial | **Present** | SP-A15 → `ovr-sp.js:SP-A15` pass |  |
| SP-A16 | Task attributes | Complete project: choose what happens to open tasks, then summary/celebration | `docs/wiki/4.06-Project-View.md` | Partial | **Partial** | SP-A16 → `sp3.js:SP-A16` pass | Complete asks for confirmation (inline) but offers no open-task choice and shows no stats screen. |
| SP-A17 | Task attributes | Project backlog: separate list, B toggles view, Shift+B moves task; hidden from Today | `docs/wiki/4.06-Project-View.md` | Present | **Present** | SP-A17 → `sp3.js:SP-A17` pass |  |
| SP-A18 | Task attributes | E opens move-to-project for the focused task | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-A18 → `sp3.js:SP-A18` pass |  |
| SP-A19 | Task attributes | Drag a task onto a sidebar project to move it | `docs/wiki/4.06-Project-View.md` | Present | **Present** | SP-A19 → `sp3.js:SP-A19` pass |  |
| SP-A20 | Task attributes | Ctrl+D duplicates the task with its subtasks | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-A20 → `sp3.js:SP-A20` pass |  |
| SP-A21 | Task attributes | Delete (Backspace) shows an Undo snack | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-A21 → `sp3.js:SP-A21` pass |  |
| SP-A22 | Task attributes | Recently deleted tasks (30 days) findable in search and restorable | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Different by design | **Different by design** | code review | Trash page with restore (configurable retention) instead of search results. |
| SP-A23 | Task attributes | Ctrl+C copies the task and subtasks as a markdown checklist | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Partial | **Present** | SP-A23 → `ovr-sp.js:SP-A23` pass | SP preset only. |
| SP-A24 | Task attributes | Q opens the task context menu | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-A24 → `sp3.js:SP-A24` pass | SP preset (Standard: Shift+F10). |
| SP-A25 | Task attributes | I / ArrowRight toggles the task detail panel | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-A25 → `sp3.js:SP-A25` pass | I in SP preset; ArrowRight not mapped (Enter opens). |
| SP-A26 | Task attributes | Reminder relative to a timed due: at start / 5 / 10 / 15 / 30 min / 1 h before | `docs/wiki/2.05-Manage-Scheduled-Tasks.md` | Present | **Present** | SP-A26 → `sp3.js:SP-A26` pass | Chips for 5/15/30/60 min; 10 min and 'at start' via custom offset or the default-reminder setting. |
| SP-A27 | Task attributes | Global default reminder for timed tasks | `default-global-config.const.ts defaultTaskRemindOption` | Present | **Present** | SP-A27 → `sp3.js:SP-A27` pass |  |
| SP-A28 | Task attributes | U unschedules (removes plan date/time) with Undo | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-A28 → `sp3.js:SP-A28` pass |  |
| SP-A29 | Task attributes | Project sections group tasks inside a project | `docs/wiki/4.06-Project-View.md` | Present | **Present** | SP-A29 → `sp3.js:SP-A29` pass |  |
| SP-A30 | Task attributes | Drag several selected tasks together onto a project | `docs/wiki/4.06-Project-View.md` | Present | **Present** | SP-A30 → `sp3.js:SP-A30` pass |  |
| SP-S01 | Subtasks | Subtasks are real tasks (own status/time) shown nested under the parent | `docs/wiki/4.11-Subtasks.md` | Present | **Present** | SP-S01 → `sp4.js:SP-S01` pass |  |
| SP-S02 | Subtasks | A adds a subtask to the focused task | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-S02 → `sp4.js:SP-S02` pass | SP preset; opens a small dialog rather than an inline row. |
| SP-S03 | Subtasks | Expand/collapse subtasks and hide done subtasks | `docs/wiki/2.04-Manage-Subtasks.md` | Present | **Present** | SP-S03 → `sp4.js:SP-S03` pass |  |
| SP-S04 | Subtasks | Reorder subtasks within the parent (Ctrl+Shift+Arrows / drag) | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Missing | **Present** | SP-S04 → `ovr-sp.js:SP-S04` pass | Keys only (no drag reorder inside the parent). |
| SP-S05 | Subtasks | Convert a subtask into a main task | `docs/wiki/2.04-Manage-Subtasks.md` | Present | **Present** | SP-S05 → `sp4.js:SP-S05` pass |  |
| SP-S06 | Subtasks | Parent shows the sum of its subtasks' time; estimates aggregate | `docs/wiki/4.11-Subtasks.md` | Partial | **Present** | SP-S06 → `ovr-sp.js:SP-S06` pass | Sum shown as a separate Σ chip next to the parent's own estimate. |
| SP-S07 | Subtasks | Starting a parent starts its first open subtask | `docs/wiki/4.11-Subtasks.md` | Present | **Present** | SP-S07 → `sp4.js:SP-S07` pass |  |
| SP-S08 | Subtasks | Deleting a parent deletes its subtasks | `docs/wiki/2.04-Manage-Subtasks.md` | Present | **Present** | SP-S08 → `sp4.js:SP-S08` pass | Asks via toast ('Trash subtasks too') instead of always cascading. |
| SP-S09 | Subtasks | Option: mark the parent done when all subtasks are done | `docs/wiki/4.11-Subtasks.md` | Present | **Present** | SP-S09 → `sp4.js:SP-S09` pass |  |
| SP-S10 | Subtasks | Moving a parent to another project moves its subtasks | `docs/wiki/4.06-Project-View.md` | Missing | **Present** | SP-S10 → `ovr-sp.js:SP-S10` pass |  |
| SP-R01 | Repeating tasks | Repeat config: daily/weekly(weekdays)/monthly/yearly with interval | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Present | **Present** | SP-R01 → `sp4.js:SP-R01` pass |  |
| SP-R02 | Repeating tasks | Instances get the configured start time and reminder | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Present | **Present** | SP-R02 → `sp4.js:SP-R02` pass |  |
| SP-R03 | Repeating tasks | Repeat ends on a date | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Present | **Present** | SP-R03 → `sp4.js:SP-R03` pass |  |
| SP-R04 | Repeating tasks | Instances are created by date whether or not the previous one is done | `docs/wiki/4.13-Repeating-Tasks.md` | Different by design | **Different by design** | code review | Trellis creates the next instance on completion (plus 'fall behind' roll-forward). |
| SP-R05 | Repeating tasks | If you fall behind: only keep the latest occurrence | `docs/wiki/4.13-Repeating-Tasks.md` | Present | **Present** | SP-R05 → `sp4.js:SP-R05` pass |  |
| SP-R06 | Repeating tasks | If you fall behind: keep every missed occurrence as its own task | `docs/wiki/4.13-Repeating-Tasks.md` | Partial | **Present** | SP-R06 → `ovr-sp.js:SP-R06` pass |  |
| SP-R07 | Repeating tasks | Wait until the current one is done before the next appears | `docs/wiki/4.13-Repeating-Tasks.md` | Present | **Present** | SP-R07 → `sp4.js:SP-R07` pass |  |
| SP-R08 | Repeating tasks | Skip a single (future) date of the series | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Partial | **Present** | SP-R08 → `ovr-sp.js:SP-R08` pass | From the details panel's list of coming dates (not from calendar ghost rows). |
| SP-R09 | Repeating tasks | Make one occurrence a separate (one-off) task | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Present | **Present** | SP-R09 → `sp4.js:SP-R09` pass |  |
| SP-R10 | Repeating tasks | Pause a repeat (no new copies) and resume | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Present | **Present** | SP-R10 → `sp4.js:SP-R10` pass |  |
| SP-R11 | Repeating tasks | Repeat config sets tags/priority/estimate of new copies | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Partial | **Present** | SP-R11 → `ovr-sp.js:SP-R11` pass |  |
| SP-R12 | Repeating tasks | New instance recreates subtasks of the latest instance | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Partial | **Present** | SP-R12 → `ovr-sp.js:SP-R12` pass | Opt-in per series ('Recreate subtasks on each new copy'). |
| SP-R13 | Repeating tasks | Remove the repeat config | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Present | **Present** | SP-R13 → `sp4.js:SP-R13` pass |  |
| SP-R14 | Repeating tasks | Overview panel of all recurring tasks | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | Partial | **Present** | SP-R14 → `ovr-sp.js:SP-R14` pass |  |
| SP-R15 | Repeating tasks | New instance starts with zero time spent | `docs/wiki/4.13-Repeating-Tasks.md` | Present | **Present** | SP-R15 → `sp4.js:SP-R15` pass |  |
| SP-TT01 | Time tracking | Start/stop tracking one task at a time (play button and Y) | `docs/wiki/4.14-How-Time-Is-Logged.md` | Present | **Present** | SP-TT01 → `ovr-sp.js:SP-TT01` pass | Round 2: the row play button now starts a Pomodoro focus session (which also tracks the task) whenever the focus timer is in Pomodoro mode, the default — a Mindwtr behaviour; Y and the details panel's Start tracking start plain tracking. Tracking itself works either way. |
| SP-TT02 | Time tracking | Time stored per calendar day | `docs/wiki/4.14-How-Time-Is-Logged.md` | Present | **Present** | SP-TT02 → `sp5.js:SP-TT02` pass |  |
| SP-TT03 | Time tracking | Row shows the running time live | `docs/wiki/4.14-How-Time-Is-Logged.md` | Present | **Present** | SP-TT03 → `sp5.js:SP-TT03` pass |  |
| SP-TT04 | Time tracking | Tab title shows timer and current task | `docs/wiki/4.14-How-Time-Is-Logged.md` | Present | **Present** | SP-TT04 → `sp5.js:SP-TT04` pass |  |
| SP-TT05 | Time tracking | Marking the tracked task done keeps the timer running (option) | `docs/wiki/4.14-How-Time-Is-Logged.md` | Different by design | **Different by design** | SP-TT05 → `sp5.js:SP-TT05` pass | Trellis stops tracking on completion (or starts the next My Day task); no option to keep it running. |
| SP-TT06 | Time tracking | Optionally start the next task when the current one is done | `docs/wiki/4.14-How-Time-Is-Logged.md` | Present | **Present** | SP-TT06 → `sp5.js:SP-TT06` pass |  |
| SP-TT07 | Time tracking | T opens a dialog to edit estimate and today's time | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-TT07 → `sp5.js:SP-TT07` pass |  |
| SP-TT08 | Time tracking | Add / edit / delete time on other days | `docs/wiki/4.14-How-Time-Is-Logged.md` | Present | **Present** | SP-TT08 → `sp5.js:SP-TT08` pass |  |
| SP-TT09 | Time tracking | Duration strings: 1h 30m, 90m, 1.5h, 1:30, bare numbers | `docs/wiki/4.08-Time-Estimates.md` | Present | **Present** | SP-TT09 → `sp5.js:SP-TT09` pass |  |
| SP-TT10 | Time tracking | Notification when time spent exceeds the estimate | `docs/wiki/4.08-Time-Estimates.md` | Present | **Present** | SP-TT10 → `sp5.js:SP-TT10` pass |  |
| SP-TT11 | Time tracking | Task shows spent vs estimate (2h / 3h) | `docs/wiki/4.08-Time-Estimates.md` | Present | **Present** | SP-TT11 → `sp5.js:SP-TT11` pass |  |
| SP-TT12 | Time tracking | Default estimate for new tasks and subtasks | `default-global-config.const.ts` | Missing | **Present** | SP-TT12 → `ovr-sp.js:SP-TT12` pass |  |
| SP-TT13 | Time tracking | Tracking reminder when no task is tracked for N minutes | `src/app/features/tracking-reminder` | Missing | **Present** | SP-TT13 → `ovr-sp.js:SP-TT13` pass | Toast + system notification; repeats every N minutes while nothing is tracked. |
| SP-TT14 | Time tracking | Turn the time tracking feature off | `docs/wiki/3.02-Settings-and-Preferences.md` | Partial | Present (fixed) | SP-TT14 (neg) → `ovr-sp.js:SP-TT14` pass; VX-08 views-extra.smoke.js (js/views-extra.js) | Settings → Time tracking switch: off removes play buttons (rows and details panel) and blocks starting tracking. |
| SP-TT15 | Time tracking | Domina mode: periodically speaks the current task | `default-global-config.const.ts dominaMode` | Missing | Present (fixed) | SP-TT15 (neg) → `ovr-sp.js:SP-TT15` pass; VX-08 views-extra.smoke.js (js/views-extra.js) | Domina mode: speaks the tracked task with the browser's speech every N minutes, custom text with ${title}. |
| SP-I01 | Idle & breaks | After N minutes without activity while tracking, ask how to count the time | `docs/wiki/4.17-Idle-Time.md` | Present | **Present** | SP-I01 → `ovr-sp.js:SP-I01` pass | Web: page activity only. Not shown while a Pomodoro runs — and the row play button now starts a Pomodoro by default, so tracking started from a row play gets no idle prompt (see SP-F06). |
| SP-I02 | Idle & breaks | Idle choices: task / break / split / don't track | `docs/wiki/4.17-Idle-Time.md` | Present | **Present** | SP-I02 → `ovr-sp.js:SP-I02` pass |  |
| SP-I03 | Idle & breaks | Book idle time to a different task | `docs/wiki/4.17-Idle-Time.md` | Present | **Present** | SP-I03 → `ovr-sp.js:SP-I03` pass |  |
| SP-I04 | Idle & breaks | No idle prompt during focus sessions; idle only while tracking | `docs/wiki/4.17-Idle-Time.md` | Present | **Present** | SP-I04 → `sp5.js:SP-I04` pass |  |
| SP-I05 | Idle & breaks | Break reminder after N minutes of work without a break | `docs/wiki/4.16-Break-Reminders.md` | Present | **Present** | SP-I05 → `sp5.js:SP-I05` pass |  |
| SP-I06 | Idle & breaks | Break reminder: Snooze 15 min / Already did (credits a break) | `docs/wiki/4.16-Break-Reminders.md` | Present | **Present** | SP-I06 → `sp5.js:SP-I06` pass |  |
| SP-I07 | Idle & breaks | Break counter resets after 10 min without tracking | `docs/wiki/4.16-Break-Reminders.md` | Present | **Present** | SP-I07 → `sp5.js:SP-I07` pass |  |
| SP-I08 | Idle & breaks | Lock screen / fullscreen break enforcement | `docs/wiki/4.16-Break-Reminders.md` | N/A (web) | **N/A (web)** | code review |  |
| SP-I09 | Idle & breaks | Custom break message and motivational images | `docs/wiki/4.16-Break-Reminders.md` | Missing | **Missing** | SP-I09 (neg) → `ovr-sp.js:SP-I09` pass |  |
| SP-I10 | Idle & breaks | Optional break reminder sound | `docs/wiki/4.16-Break-Reminders.md` | Partial | **Partial** | SP-I10 (neg) → `ovr-sp.js:SP-I10` pass | Plays the app chime; no separate break sound choice. |
| SP-F01 | Focus mode | Pomodoro with work/break/long break cycles and automatic breaks | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Present | **Present** | SP-F01 → `sp5.js:SP-F01` pass |  |
| SP-F02 | Focus mode | Pomodoro overtime keeps counting past the session end | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Present | **Present** | SP-F02 → `sp5.js:SP-F02` pass |  |
| SP-F03 | Focus mode | Flowtime counts up; optional ratio break | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Present | **Present** | SP-F03 → `sp5.js:SP-F03` pass |  |
| SP-F04 | Focus mode | Countdown with a chosen length; remembers the last duration | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Present | **Present** | SP-F04 → `sp5.js:SP-F04` pass |  |
| SP-F05 | Focus mode | Starting focus tracks the linked task; break pauses tracking | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Present | **Present** | SP-F05 → `sp5.js:SP-F05` pass |  |
| SP-F06 | Focus mode | Option: start a focus session when tracking starts | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Missing | **Partial** | SP-F06 → `ovr-sp.js:SP-F06` pass | Row play starts a Pomodoro session (which tracks the task) whenever the focus timer is in Pomodoro mode (Mindwtr behaviour, on by default); there is no separate 'start focus on tracking' option and Y / Start tracking never starts one. |
| SP-F07 | Focus mode | Ticking / ambient focus sounds | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Missing | Present (fixed) | SP-F07 (neg) → `ovr-sp.js:SP-F07` pass; VX-08 views-extra.smoke.js (js/views-extra.js) | Focus sounds: ticking clock, white/brown noise, soft rain (WebAudio), volume, auto-play during focus sessions or Play now. |
| SP-F08 | Focus mode | Completed sessions logged per day (metrics) | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Present | **Present** | SP-F08 → `sp5.js:SP-F08` pass |  |
| SP-F09 | Focus mode | Sound + notification when a session ends | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Present | **Present** | SP-F09 → `sp5.js:SP-F09` pass |  |
| SP-F10 | Focus mode | Task notes visible/editable in the focus overlay | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | Partial | Present (fixed) | SP-F10 (neg) → `ovr-sp.js:SP-F10` pass; VX-08 views-extra.smoke.js (js/views-extra.js) | Focus page shows the linked task's notes in an editable box that saves to the task. |
| SP-F11 | Focus mode | F enters focus mode | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-F11 → `sp5.js:SP-F11` pass | SP key preset. |
| SP-F12 | Focus mode | Banner counts down N minutes before a timed task starts | `src/app/features/schedule` | Present | **Present** | SP-F12 → `sp5.js:SP-F12` pass |  |
| SP-RM01 | Reminders | Reminder card: start tracking, add to Today, move to tomorrow | `src/app/features/reminder` | Present | **Present** | SP-RM01 → `sp5.js:SP-RM01` pass |  |
| SP-RM02 | Reminders | Snooze a reminder | `src/app/features/reminder` | Present | **Present** | SP-RM02 → `sp5.js:SP-RM02` pass |  |
| SP-RM03 | Reminders | Global switch disables all reminders | `docs/wiki/3.02-Settings-and-Preferences.md` | Partial | **Present** | SP-RM03 → `ovr-sp.js:SP-RM03` pass |  |
| SP-RM04 | Reminders | Daily notification at a set hour for tasks due that day | `default-global-config.const.ts` | Present | **Present** | SP-RM04 → `sp5.js:SP-RM04` pass | Morning digest (counts due/overdue). |
| SP-RM05 | Reminders | Desktop/OS notifications for reminders | `src/app/features/reminder` | Present | **Present** | SP-RM05 → `sp5.js:SP-RM05` pass |  |
| SP-FD01 | Finish day & metrics | Finish Day summary: done tasks, time worked, breaks, start/end of work | `docs/wiki/4.18-Reflection.md` | Present | **Present** | SP-FD01 → `sp6.js:SP-FD01` pass |  |
| SP-FD02 | Finish day & metrics | Correct work start and end times | `docs/wiki/4.18-Reflection.md` | Present | **Present** | SP-FD02 → `sp6.js:SP-FD02` pass |  |
| SP-FD03 | Finish day & metrics | Finishing the day archives completed tasks | `docs/wiki/4.20-Task-Archiving.md` | Present | **Present** | SP-FD03 → `sp6.js:SP-FD03` pass |  |
| SP-FD04 | Finish day & metrics | Plan tomorrow inside Finish Day (add tasks, move unfinished to tomorrow) | `docs/wiki/4.18-Reflection.md` | Present | **Present** | SP-FD04 → `sp6.js:SP-FD04` pass |  |
| SP-FD05 | Finish day & metrics | Rate the day's impact (1–4) and energy (1–3) | `docs/wiki/4.19-Metrics.md` | Present | **Present** | SP-FD05 → `sp6.js:SP-FD05` pass |  |
| SP-FD06 | Finish day & metrics | Reflection text saved; can be shown again tomorrow | `docs/wiki/4.18-Reflection.md` | Present | **Present** | SP-FD06 → `sp6.js:SP-FD06` pass |  |
| SP-FD07 | Finish day & metrics | Finish week: weekly overview on Fridays | `docs/wiki/4.18-Reflection.md` | Present | **Present** | SP-FD07 → `sp6.js:SP-FD07` pass |  |
| SP-FD08 | Finish day & metrics | Warn before closing the app without finishing the day | `src/app/features/finish-day-before-close` | N/A (web) | **N/A (web)** | code review | beforeunload prompts are blocked in the artifact host. |
| SP-FD09 | Finish day & metrics | Metrics view: aggregates plus impact/energy charts over time | `docs/wiki/4.19-Metrics.md` | Partial | Present (fixed) | SP-FD09 (neg) → `ovr-sp.js:SP-FD09` pass; VX-07 views-extra.smoke.js (js/views-extra.js) | Progress shows impact and energy trend charts (30 days, accessible SVG with text summary and a table view). |
| SP-FD10 | Finish day & metrics | Build a shareable text work summary | `docs/wiki/4.19-Metrics.md` | Partial | Present (fixed) | SP-FD10 (neg) → `ovr-sp.js:SP-FD10` pass; VX-07 views-extra.smoke.js (js/views-extra.js) | Worklog → Share summary opens the Summary builder (period, group by list/date, totals/time/notes) with Copy and Share. |
| SP-FD11 | Finish day & metrics | Optional celebration (confetti) in the daily summary | `default-global-config.const.ts` | Missing | Present (fixed) | SP-FD11 (neg) → `ovr-sp.js:SP-FD11` pass; VX-07 views-extra.smoke.js (js/views-extra.js) | Finish day: "Celebrate with confetti" option (on by default; reduced motion shows a message instead) runs on Save and go home. |
| SP-W01 | Worklog & history | Worklog tree year > month > week > day with totals | `docs/wiki/4.21-Worklog.md` | Present | **Present** | SP-W01 → `sp6.js:SP-W01` pass |  |
| SP-W02 | Worklog & history | Parent time not double counted in totals | `docs/wiki/4.21-Worklog.md` | Present | **Present** | SP-W02 → `sp6.js:SP-W02` pass |  |
| SP-W03 | Worklog & history | Edit a day's time inline in the worklog | `docs/wiki/4.21-Worklog.md` | Present | **Present** | SP-W03 → `sp6.js:SP-W03` pass |  |
| SP-W04 | Worklog & history | Restore an archived task from history | `docs/wiki/4.21-Worklog.md` | Present | **Present** | SP-W04 → `sp6.js:SP-W04` pass |  |
| SP-W05 | Worklog & history | Export worklog CSV/text: columns, group by, rounding, separator, range, project | `docs/wiki/4.21-Worklog.md` | Present | **Present** | SP-W05 → `sp6.js:SP-W05` pass |  |
| SP-W06 | Worklog & history | Export directly from a month/week row | `docs/wiki/4.21-Worklog.md` | Partial | Present (fixed) | SP-W06 (neg) → `ovr-sp.js:SP-W06` pass; VX-07 views-extra.smoke.js (js/views-extra.js) | Each month and week row in the Worklog has an Export button that opens the export for that range. |
| SP-W07 | Worklog & history | Time per project / tag breakdown | `docs/wiki/4.21-Worklog.md` | Partial | **Present** | SP-W07 → `ovr-sp.js:SP-W07` pass |  |
| SP-W08 | Worklog & history | Two-tier archive (recent/old) synced as operations | `docs/wiki/4.20-Task-Archiving.md` | Different by design | **Different by design** | code review | Single store; archived tasks kept in the main data. |
| SP-B01 | Boards & habits | Boards with panels filled by rules (tags, done, scheduled, priority, project) | `docs/wiki/4.05-Board-View.md` | Present | **Present** | SP-B01 → `sp6.js:SP-B01` pass |  |
| SP-B02 | Boards & habits | Eisenhower and Kanban board presets | `docs/wiki/4.05-Board-View.md` | Present | **Present** | SP-B02 → `sp6.js:SP-B02` pass |  |
| SP-B03 | Boards & habits | Dropping a task into a panel makes it match the panel's rules | `docs/wiki/4.05-Board-View.md` | Present | **Present** | SP-B03 → `sp6.js:SP-B03` pass |  |
| SP-B04 | Boards & habits | More panel rules: estimate, time spent, deadline/due range, backlog, parent-only | `docs/wiki/4.05-Board-View.md` | Partial | Present (fixed) | SP-B04 (neg) → `ovr-sp.js:SP-B04` pass; VX-06 views-extra.smoke.js (js/views-extra.js) | Per-panel "More rules": estimate above/below, time spent above/below, due range, backlog only/exclude, parent only. |
| SP-B05 | Boards & habits | Views as list layout (sections) and 'Save as view' from a list | `docs/wiki/4.05-Board-View.md` | Partial | Present (fixed) | SP-B05 (neg) → `ovr-sp.js:SP-B05` pass; VX-06 views-extra.smoke.js (js/views-extra.js) | Boards switch between board layout and list layout (sections); Filters → Save as view in Today/Upcoming/projects makes a list-layout board. |
| SP-B06 | Boards & habits | Board keyboard navigation (arrows / J/K between cards and panels) | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Missing | Present (fixed) | SP-B06 (neg) → `ovr-sp.js:SP-B06` pass; VX-04 views-extra.smoke.js (js/views-extra.js) | Arrow keys / J K move between cards and panels on boards (and project kanban, planner); Enter (Space in the SP preset) opens a card. |
| SP-B07 | Boards & habits | Simple click counters per day | `src/app/features/simple-counter` | Present | **Present** | SP-B07 → `sp6.js:SP-B07` pass |  |
| SP-B08 | Boards & habits | Stopwatch and countdown counters | `src/app/features/simple-counter` | Present | **Present** | SP-B08 → `sp6.js:SP-B08` pass |  |
| SP-B09 | Boards & habits | Counter buttons in the header for quick access | `src/app/features/simple-counter` | Present | **Present** | SP-B09 → `sp6.js:SP-B09` pass |  |
| SP-B10 | Boards & habits | Streaks with chosen weekdays or a weekly target | `src/app/features/simple-counter` | Present | **Present** | SP-B10 → `sp6.js:SP-B10` pass |  |
| SP-K01 | Selection & keyboard | Ctrl/Shift-click multi-select with a bulk action bar | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-K01 → `sp6.js:SP-K01` pass |  |
| SP-K02 | Selection & keyboard | X toggles the focused task in the selection; Ctrl+A selects the list | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-K02 → `sp6.js:SP-K02` pass |  |
| SP-K03 | Selection & keyboard | Bulk add/remove a tag on all selected tasks | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-K03 → `sp6.js:SP-K03` pass | Separate Add/Remove entries instead of one toggle. |
| SP-K04 | Selection & keyboard | J/K select next/previous task | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-K04 → `sp6.js:SP-K04` pass |  |
| SP-K05 | Selection & keyboard | D toggles done on the focused task | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-K05 → `sp6.js:SP-K05` pass | SP key preset (Standard: e). |
| SP-K06 | Selection & keyboard | Move task up/down/top/bottom with Ctrl+Shift/Alt+Arrows | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Missing | **Present** | SP-K06 → `ovr-sp.js:SP-K06` pass | Refuses (with a hint) in lists sorted by something other than the default order. |
| SP-K07 | Selection & keyboard | Rebind every shortcut | `docs/wiki/3.02-Settings-and-Preferences.md` | Partial | Present (fixed) | SP-K07 (neg) → `ovr-sp.js:SP-K07` pass; UX-05 (app/test/ui-extra.smoke.js; js/ui-extra.js) | Settings → Keyboard → Customise shortcuts: 30 actions, each with Change (press the new key), Remove and Reset; conflict and browser-reserved warnings; Reset all; custom keys win over the chosen preset and the old key stops working; listed in the ? sheet; synced (settings.keyMap). Two-key sequences (g i, s n) are not rebindable. |
| SP-K08 | Selection & keyboard | ? shows a cheat sheet of the current shortcuts | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-K08 → `sp6.js:SP-K08` pass |  |
| SP-K09 | Selection & keyboard | Shift+F opens search over open tasks, option to include done/archived | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-K09 → `sp6.js:SP-K09` pass |  |
| SP-K10 | Selection & keyboard | C opens the list's filter/group/sort menu | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Partial | **Present** | SP-K10 → `ovr-sp.js:SP-K10` pass |  |
| SP-K11 | Selection & keyboard | Global keys: Shift+P new project, Shift+D focus sidebar, W work view | `docs/wiki/3.03-Keyboard-Shortcuts.md` | Present | **Present** | SP-K11 → `sp6.js:SP-K11` pass | SP key preset. |
| SP-D01 | Data, sync & settings | Export a full JSON backup | `docs/wiki/4.23-Managing-Your-Data.md` | Present | **Present** | SP-D01 → `sp6.js:SP-D01` pass |  |
| SP-D02 | Data, sync & settings | Import (restore) a backup file | `docs/wiki/2.02-Restore-Data-From-Backup.md` | Present | **Present** | SP-D02 → `sp6.js:SP-D02` pass |  |
| SP-D03 | Data, sync & settings | Automatic periodic local backups | `docs/wiki/4.23-Managing-Your-Data.md` | Partial | **Present (fixed)** | IO-S08 (io-extra.smoke.js); IO-U14 (io-extra.test.js) | Web/PWA/artifact: Settings → Data → Automatic backups — rotating snapshots in IndexedDB (hourly / 6 h / daily (default) / weekly, keep 3–30), identical data skipped, restore (recovery snapshot first), download as a restorable JSON; Chromium/PWA can also copy each backup to a chosen folder (File System Access API). |
| SP-D04 | Data, sync & settings | Sync backends: WebDAV, Dropbox, SuperSync, local file | `docs/wiki/2.08-Choose-Sync-Backend.md` | Partial | Present (fixed) | SP-D04 (neg) → `ovr-sp.js:SP-D04` pass; GX-U03, GX-U04, GX-U05 (app/test/integrations-extra.test.js); GX-S07 (app/test/integrations-extra.smoke.js) | Dropbox and OneDrive sync providers (apps and PWA; the claude.ai page can't reach them) using the same per-device file sync as WebDAV/Drive: Dropbox API v2 (app folder, "Trellis Sync") and OneDrive app folder via Microsoft Graph; sign in with OAuth PKCE (user's own app key / client ID, refresh tokens) or paste an access token. Google Drive, WebDAV, folder and the sync server remain. |
| SP-D05 | Data, sync & settings | End-to-end encrypted sync with your password | `docs/wiki/1.02-Configure-Data-Synchronization.md` | Present | **Present** | SP-D05 → `sp6.js:SP-D05` pass |  |
| SP-D06 | Data, sync & settings | Import from Todoist and TickTick | `docs/wiki/2.20-Import-from-Todoist.md` | Present | **Present** | SP-D06 → `sp6.js:SP-D06` pass |  |
| SP-D07 | Data, sync & settings | Issue integrations (Jira, GitHub, GitLab, …): import, sync, worklogs | `docs/wiki/4.24-Integrations.md` | Partial | Present (fixed) | SP-D07 (neg) → `ovr-sp.js:SP-D07` pass; SRC-01, SRC-02 (server/test/sources.test.js); GX-U06 (app/test/integrations-extra.test.js); GX-S06 (app/test/integrations-extra.smoke.js) | Settings → Integrations → Issues: GitHub and GitLab issues assigned to you (token, Enterprise / self-managed base URL) import as tasks with a link and labels, keep title/due/state in sync (newest change wins) and can close the issue when the task is completed. Apps call the APIs directly; the claude.ai page asks the sync server to fetch them (MCP tool trellis_sync_sources) and syncs the result. Jira via connector as before. No worklogs. |
| SP-D08 | Data, sync & settings | CalDAV task integration | `docs/wiki/2.24-Set-Up-CalDAV.md` | Missing | Present (fixed) | SP-D08 (neg) → `ovr-sp.js:SP-D08` pass; CD-01..CD-11 (server/test/caldav.test.js) | The sync server offers CalDAV (/dav/, /.well-known/caldav): one VTODO calendar per project + Trellis (no project), PROPFIND / REPORT (calendar-query, multiget, sync-collection) / GET / PUT / DELETE with ETags and preconditions, MKCALENDAR / PROPPATCH; Basic auth with the sync token. Tested with Apple Reminders, Thunderbird and DAVx5 / Tasks.org style requests. |
| SP-D09 | Data, sync & settings | Dark mode and themes (custom colours) | `docs/wiki/3.09-Theming.md` | Present | **Present** | SP-D09 → `sp6.js:SP-D09` pass |  |
| SP-D10 | Data, sync & settings | App available in many languages | `docs/wiki/2.18-Contribute-Translations.md` | Partial | **Present (fixed)** | IX-01, IX-09 (app/test/i18n-extra.smoke.js) | Six bundled languages (en, es, de, fr, pt-BR, ar, with RTL) and a live language picker. |
| SP-D11 | Data, sync & settings | First day of week setting | `docs/wiki/3.02-Settings-and-Preferences.md` | Present | **Present** | SP-D11 → `sp6.js:SP-D11` pass |  |
| SP-D12 | Data, sync & settings | Turn app features (Planner, Boards, Habits, …) on/off | `docs/wiki/3.02-Settings-and-Preferences.md` | Present | **Present** | SP-D12 → `sp6.js:SP-D12` pass |  |
| SP-D13 | Data, sync & settings | Completion sound with rising pitch on consecutive completions | `docs/wiki/3.02-Settings-and-Preferences.md` | Partial | **Partial** | SP-D13 (neg) → `ovr-sp.js:SP-D13` pass | Completion sound exists; pitch does not rise on streaks. |
| SP-D14 | Data, sync & settings | Optional confirm dialog before deleting | `docs/wiki/3.02-Settings-and-Preferences.md` | Different by design | **Different by design** | code review | Delete is always undoable; no confirm option. |
| SP-D15 | Data, sync & settings | Plugins: install and run third-party plugins | `docs/wiki/2.21-Manage-Plugins.md` | N/A (web) | Present (fixed) | SP-D15 (neg) → `ovr-sp.js:SP-D15` pass; OX-S13 (app/test/org-extra.smoke.js), OX-U07 (app/test/org-extra.test.js) | Settings → Integrations → Plugins (off by default, with a warning): paste a plugin's JavaScript; it runs in a sandboxed iframe (scripts only, no same-origin: no access to the page, storage or sign-in) and uses a checked postMessage API (list/add/update/complete tasks, list projects, toast, command buttons, taskCompleted event). Per device, never synced. No plugin catalogue. |
| SP-D16 | Data, sync & settings | Local REST API / MCP for AI assistants | `docs/wiki/2.23-Connect-an-AI-Assistant.md` | Different by design | **Different by design** | code review | Runs inside claude.ai; the assistant uses the artifact directly. |
| SP-D17 | Data, sync & settings | Phone bottom navigation bar | `src/app/features/mobile` | Present | **Present** | SP-D17 → `sp6.js:SP-D17` pass |  |
| SP-X01 | Planner & schedule | Scheduled list: one page with every task that has a date/time, past and future | `docs/wiki/4.12-Scheduled-Tasks.md` | (new) | **Present** | SP-X01 → `sp7.js:SP-X01` pass | Trellis 'Planned' lists every dated task (not only timed ones) from Earlier to later. |
| SP-X02 | Selection & keyboard | Touch: swipe a task to reach its actions (menu / done) | `docs/wiki/2.03-Add-Tasks.md` | (new) | **Present** | SP-X02 → `sp7.js:SP-X02` pass | Swipe left → Organize / Dates / Delete; swipe right → Complete / Focus (Mindwtr layout). |
| SP-X03 | Data, sync & settings | Desktop: global OS shortcut for quick add and a tray icon (SP tray shows the running timer) | `docs/wiki/3.05-Web-App-vs-Desktop.md` | (new) | **Native — not testable here** | code review | Split out of SP-D15. desktop/src-tauri/src/lib.rs: global quick-capture shortcut + Quick capture window + tray menu (close-to-tray); the tray shows no timer. Tauri can't run here. |

## Changed vs round 1

Round-1 report: `fullbench/round1/FULL-SUPERPROD.md` (commit 103e6cb). Every row claimed “Present (fixed)” by the builders and every round-1 Partial/Missing row has a new or updated test of our own in `ovr-sp.js`; all other round-1 tests were re-run unchanged.

**Status changes (32):**

| Row | Feature | Round 1 | Round 2 | Builder claim | Reason / evidence |
|---|---|---|---|---|---|
| SP-C18 | Toggle adds the new task at the top or bottom of the list | Missing | **Present** | Present (fixed) | Own test SP-C18 passed. Add-bar toggle (Alt+3 / Ctrl+3) and a setting; 'off' means the list's own order (bottom for default-sorted lists). |
| SP-C19 | Ctrl+1..9 in add bar open project/schedule/tags/estimate/repeat/deadline pickers | Missing | **Present** | Present (fixed) | Own test SP-C19 passed. Alt+1…9 (Ctrl+1…9 also bound but browsers may keep Ctrl+digits): search, note, top, project, plan, tags, estimate, repeat, deadline pickers. |
| SP-C20 | Add-bar note field (Ctrl+Enter) to capture notes with the task | Missing | **Present** | Present (fixed) | Own test SP-C20 passed. Note field via Alt+2/Ctrl+2; Ctrl+Enter in the note adds the task. Ctrl+Enter in the title input does not reveal the note field (SP does). |
| SP-C21 | Add bar search mode adds an existing task/issue to the current context | Missing | **Present** | Present (fixed) | Own test SP-C21 passed. Search mode adds an existing task to the current list (project, My Day …); issue-provider search is covered by SP-D07. |
| SP-C24 | Editing a title re-parses short syntax (priority/tags/date) | Missing | **Partial** | Present (fixed) | Own test SP-C24 passed. Tags, project, priority and estimate are re-read from an edited title, but @date tokens are not (SP parses a date in a title edit as the due date); text stays in the title. |
| SP-T02 | Start-of-next-day setting moves the day boundary past midnight (Today and tracking use the logical day) | Partial | **Present** | Present (fixed) | Own test SP-T02 passed.  |
| SP-T03 | Manual order of Today's list (drag / move keys) is saved | Partial | **Present** | Present (fixed) | Own test SP-T03 passed. Saved via the move keys (Ctrl+Shift/Alt+↑↓); dragging inside My Day does not reorder. |
| SP-T04 | Tasks timed later today are separated into a 'Later today' section | Partial | **Present** | Present (fixed) | Own test SP-T04 passed.  |
| SP-T06 | Offer to pull tomorrow's planned tasks into today | Partial | **Present** | Present (fixed) | Own test SP-T06 passed.  |
| SP-P04 | Timed task running past midnight continues on the next day | Missing | **Present** | Present (fixed) | Own test SP-P04 passed.  |
| SP-A03 | Configurable default notes template for new tasks | Missing | **Present** | Present (fixed) | Own test SP-A03 passed.  |
| SP-A04 | Markdown checklist in notes shows x/y progress; check all / clear completed | Partial | **Present** | Present (fixed) | Own test SP-A04 passed.  |
| SP-A07 | Attach files or links to a task (L) | Partial | **Present** | — | Own test SP-A07 passed. Files up to 5 MB are kept inside the task when there is no host asset store (local/web mode); larger files need the asset store or sync server. |
| SP-A12 | Open a tag to see its tasks across projects (with project badge) | Partial | **Present** | Present (fixed) | Own test SP-A12 passed. Tag link opens a search result list (tag:x), not a dedicated tag page with its own settings. |
| SP-A15 | Hide a single project from the sidebar without archiving | Partial | **Present** | Present (fixed) | Own test SP-A15 passed.  |
| SP-A23 | Ctrl+C copies the task and subtasks as a markdown checklist | Partial | **Present** | Present (fixed) | Own test SP-A23 passed. SP preset only. |
| SP-S04 | Reorder subtasks within the parent (Ctrl+Shift+Arrows / drag) | Missing | **Present** | Present (fixed) | Own test SP-S04 passed. Keys only (no drag reorder inside the parent). |
| SP-S06 | Parent shows the sum of its subtasks' time; estimates aggregate | Partial | **Present** | Present (fixed) | Own test SP-S06 passed. Sum shown as a separate Σ chip next to the parent's own estimate. |
| SP-S10 | Moving a parent to another project moves its subtasks | Missing | **Present** | Present (fixed) | Own test SP-S10 passed.  |
| SP-R06 | If you fall behind: keep every missed occurrence as its own task | Partial | **Present** | Present (fixed) | Own test SP-R06 passed.  |
| SP-R08 | Skip a single (future) date of the series | Partial | **Present** | Present (fixed) | Own test SP-R08 passed. From the details panel's list of coming dates (not from calendar ghost rows). |
| SP-R11 | Repeat config sets tags/priority/estimate of new copies | Partial | **Present** | Present (fixed) | Own test SP-R11 passed.  |
| SP-R12 | New instance recreates subtasks of the latest instance | Partial | **Present** | Present (fixed) | Own test SP-R12 passed. Opt-in per series ('Recreate subtasks on each new copy'). |
| SP-R14 | Overview panel of all recurring tasks | Partial | **Present** | Present (fixed) | Own test SP-R14 passed.  |
| SP-TT12 | Default estimate for new tasks and subtasks | Missing | **Present** | Present (fixed) | Own test SP-TT12 passed.  |
| SP-TT13 | Tracking reminder when no task is tracked for N minutes | Missing | **Present** | Present (fixed) | Own test SP-TT13 passed. Toast + system notification; repeats every N minutes while nothing is tracked. |
| SP-F06 | Option: start a focus session when tracking starts | Missing | **Partial** | — | Own test SP-F06 passed. Row play starts a Pomodoro session (which tracks the task) whenever the focus timer is in Pomodoro mode (Mindwtr behaviour, on by default); there is no separate 'start focus on tracking' option and Y / Start tracking never starts one. |
| SP-RM03 | Global switch disables all reminders | Partial | **Present** | Present (fixed) | Own test SP-RM03 passed.  |
| SP-W07 | Time per project / tag breakdown | Partial | **Present** | Present (fixed) | Own test SP-W07 passed.  |
| SP-K06 | Move task up/down/top/bottom with Ctrl+Shift/Alt+Arrows | Missing | **Present** | Present (fixed) | Own test SP-K06 passed. Refuses (with a hint) in lists sorted by something other than the default order. |
| SP-K10 | C opens the list's filter/group/sort menu | Partial | **Present** | Present (fixed) | Own test SP-K10 passed.  |
| SP-D15 | Plugins: install and run third-party plugins | N/A (web) | **Missing** | — | Own test SP-D15 passed. Round 1 lumped plugins with OS shortcuts/tray as N/A. A plugin system is possible in a web app, so it is scored Missing; the OS shortcut/tray part moved to SP-X03 (native). |

**Rows added (3):** SP-X01 Scheduled list: one page with every task that has a date/time, past and future (Present); SP-X02 Touch: swipe a task to reach its actions (menu / done) (Present); SP-X03 Desktop: global OS shortcut for quick add and a tray icon (SP tray shows the running timer) (Native — not testable here).

**Round-1 Partial/Missing rows re-probed with a new or updated test and unchanged (24):** SP-C15, SP-P01, SP-P08, SP-P11, SP-A08, SP-TT14, SP-TT15, SP-I09, SP-I10, SP-F07, SP-F10, SP-FD09, SP-FD10, SP-FD11, SP-W06, SP-B04, SP-B05, SP-B06, SP-K07, SP-D03, SP-D04, SP-D07, SP-D08, SP-D13.

## Builder claims not confirmed

| Row | Builder's note | Our status | Why |
|---|---|---|---|
| SP-C24 | Editing the title in the details panel re-reads explicit tokens (tags, contexts, project, priority, estimate) in the current syntax; Settings switch. | **Partial** | Tags, project, priority and estimate are re-read from an edited title, but @date tokens are not (SP parses a date in a title edit as the due date); text stays in the title. |

**Confirmed (28):** SP-C18, SP-C19, SP-C20, SP-C21, SP-T02, SP-T03, SP-T04, SP-T06, SP-P04, SP-A03, SP-A04, SP-A12, SP-A15, SP-A23, SP-S04, SP-S06, SP-S10, SP-R06, SP-R08, SP-R11, SP-R12, SP-R14, SP-TT12, SP-TT13, SP-RM03, SP-W07, SP-K06, SP-K10 — each passed our own browser test (ids above); notes in the table where the behaviour differs in detail.

## Prioritised gap list

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week.

| # | Gap | Rows | Effort | What to do |
|---|---|---|---|---|
| 1 | Re-read @date tokens when a title is edited (SP parses them as the due date) | SP-C24 | S | Drop the detectDates:false override in reparseTitle for explicit @ tokens in SP mode. |
| 2 | Row play button: plain tracking in SP use (or a setting), so idle detection works | SP-F06, SP-I01, SP-TT01 | S | Gate the Mindwtr row-play → Pomodoro wrapper behind a setting, or start Pomodoro only when 'start focus on tracking' is on. |
| 3 | Planner: side-by-side day columns of untimed planned tasks with capacity and a free-time line | SP-P01, SP-P08 | L | New route of N day columns reusing Upcoming's moveToDay drag and the calendar capacity. |
| 4 | iCal URL events in the planner/schedule and capacity (web mode) | SP-P11 | M | Fetch + parse ICS via the sync server proxy; feed calItems and availableMinutes. |
| 5 | Board keyboard navigation and more panel rules (estimate, time spent, deadline range, backlog, parent-only) | SP-B06, SP-B04, SP-P12 | M | Arrow/J/K focus across cards; extend matchPanel. |
| 6 | Per-token short-syntax switches and inline highlighting in the add bar | SP-C15, SP-C16 | M | Settings map per token kind consulted by QuickAdd.parse; overlay highlighter. |
| 7 | Metrics: impact/energy trend charts, share summary, celebration | SP-FD09, SP-FD10, SP-FD11 | M | Data already in S.settings.metrics. |
| 8 | Focus overlay: editable task notes; ticking/ambient sounds | SP-F10, SP-F07 | S | Notes textarea in the focus panel; WebAudio loop. |
| 9 | Per-key rebinding; time-tracking off switch that hides play buttons | SP-K07, SP-TT14 | M | Keymap editor over KP; hide sp-play when the module is off. |
| 10 | Project bookmarks bar; worklog per-row export; break message/sound; Domina mode; rising completion pitch | SP-A08, SP-W06, SP-I09, SP-I10, SP-TT15, SP-D13 | M | Small independent features. |
| 11 | Sync/integrations: Dropbox/OneDrive, CalDAV, GitHub/GitLab issues; web auto-backup; plugins | SP-D04, SP-D08, SP-D07, SP-D03, SP-D15 | L | Each is its own adapter. |
