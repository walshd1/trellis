Super Productivity: Coverage 97.6% (incl. partial 97.8%), rows 209, Present 202, Partial 1, Missing 1, Different 3, N/A 1, Native 1; bugs 1

# Full benchmark (round 10): Trellis vs Super Productivity

| | |
|---|---|
| Tool | Super Productivity |
| Source basis | docs (public wiki/README notes from earlier rounds) + general knowledge; the reference checkout is gone and outside fetches are blocked in this container, so no new reference reading |
| Date | 2026-12-01 (browser clock pinned to Mon 2026-11-16 10:00 UTC unless a test says otherwise; locale en-US) |
| Trellis commit | `19884b22` (frozen copy `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/superprod-vikunja/trellis`, no .git) |
| Auditor | Independent round-10 auditor; nothing written outside `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/superprod-vikunja` |
| Tests | Single runner `run-all.sh` → `run.js` over the row files (sp1–sp8.js), overrides applied by `ovr.js` (round-2 `ovr-sp.js`, round-10 `ovr10-sp.js`, `ovr10b-sp.js`, `ovr10c-sp.js`, `bsrv.js` (browser + real sync server), `pwa.js`, `ovr10d.js`), server-only blocks `server-run.js` (real server process, SMTP sink, local fakes; `srv.js`), `pwa-check.js`, `firstuse.js`; results `results-superprod.json` (row id → pass/fail + message); logs in `out/`.  |

Scope: everything one person uses. SP keys use Trellis's Super Productivity key preset and quick-add tests set `quickAddMode: "superprod"`.

**Round-10 method.** Every row was tested on the frozen copy. The surviving round-1/2 suites (sp1–sp7, vk1–vk4, ovr-*.js) were re-run unchanged first; every row the builders moved up in rounds 3–9 (whose tests were lost with the round-9 folder) and every round-2 test that checked an older, partial state got a new round-10 test of our own (`ovr10*.js`, `bsrv.js`, `pwa.js`), written against the builders' current claim. Server rows ran the real sync server of the copy (`srv.js`): CalDAV, SMTP reminders/digest into our SMTP sink, the local MCP helper over stdio, the server's GitHub/Jira source runner against our fakes, /v1/fetch-ics, API tokens, presence over SSE, encrypted sync. Outside services were faked locally from their public API docs (Dropbox API v2 and GitHub REST via browser routes, Jira Cloud REST v3 and GitHub in a local HTTP fake for the server, Unsplash API) — **none verified against the real services**. Outside network access is blocked in this container, so no reference documentation was re-read this round. Harness fixes this round: the round-2 harness never actually preloaded lazy groups (`window.Lazy` is not a window property) — `h.js` now loads every group (nested ones too) while the fake clock advances; the round-2 VK-T25 test pointed at the live repo's dist/ and now uses the copy's own PWA build.

## Score

| Status | Rows |
|---|---|
| Present | 202 |
| Partial | 1 |
| Missing | 1 |
| Different by design | 3 |
| N/A (web) | 1 |
| Native — not testable here | 1 |
| **Total** | **209** |

- **Coverage** = Present ÷ (all − N/A − Native) = 202 ÷ 207 = **97.6%**
- **Coverage incl. partial** = (202 + 0.5 × 1) ÷ 207 = **97.8%**

- Row tests run: 206; passed 206. Every Present row has a test that passed in the final run. Tests that confirm a Partial/Missing gap are marked “(confirms the gap)”. Any page error fails a test; the only page errors seen were the repeat-mode bug itself (recorded, see Bugs).

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture & short syntax | 24 | 23 | 0 | 0 | 1 | 0 | 0 | 95.8% | 95.8% |
| Today & daily planning | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Planner & schedule | 13 | 13 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Task attributes | 30 | 29 | 0 | 0 | 1 | 0 | 0 | 96.7% | 96.7% |
| Subtasks | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Repeating tasks | 15 | 14 | 1 | 0 | 0 | 0 | 0 | 93.3% | 96.7% |
| Time tracking | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Idle & breaks | 10 | 9 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Focus mode | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Finish day & metrics | 11 | 10 | 0 | 1 | 0 | 0 | 0 | 90.9% | 90.9% |
| Worklog & history | 8 | 7 | 0 | 0 | 1 | 0 | 0 | 87.5% | 87.5% |
| Boards & habits | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Selection & keyboard | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Data, sync & settings | 20 | 19 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |

## Full table

Evidence: test id → `file:row-id` (Playwright Chromium on the copy's `app/index.html` over file://, local mode, 1280×860 unless stated; `bsrv.js` rows load the web app from the real sync server on http://127.0.0.1 with the real clock; `pwa.js` rows use the copy's PWA build on http://localhost). R9 = previous report's status.

| # | Group | Feature (reference behaviour) | Source | R9 | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|---|
| SP-C01 | Capture & short syntax | Shift+A opens the add-task bar from any view | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-C01 → `sp1.js:SP-C01` pass | Needs Settings → Keyboard → Super Productivity preset (Standard preset uses a/o/q). |
| SP-C02 | Capture & short syntax | #tag adds/creates a tag; space required before # | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C02 → `sp1.js:SP-C02` pass |  |
| SP-C03 | Capture & short syntax | +Project prefix match (>=3 chars, spaces ignored, shortest title wins) | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C03 → `sp1.js:SP-C03` pass |  |
| SP-C04 | Capture & short syntax | Estimate tokens 10m, 1h 30m, t1.5h | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C04 → `sp1.js:SP-C04` pass |  |
| SP-C05 | Capture & short syntax | Spent/estimate split 1h/2h and spent-only 30m/ | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C05 → `sp1.js:SP-C05` pass |  |
| SP-C06 | Capture & short syntax | @date/time (@tomorrow 4pm, @friday, @4pm, @2030-10-12T13:37) sets the planned date | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C06 → `sp1.js:SP-C06` pass |  |
| SP-C07 | Capture & short syntax | @09h / @14h30 clock form = next occurrence of that time; @25h stays in title | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C07 → `sp1.js:SP-C07` pass |  |
| SP-C08 | Capture & short syntax | @<n><weekday> nth occurrence, noon rule on the same weekday | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C08 → `sp1.js:SP-C08` pass |  |
| SP-C09 | Capture & short syntax | @every/@daily recurrence phrases (weekday name, 15th, weekday, 2 weeks, daily 6am) | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C09 → `sp1.js:SP-C09` pass |  |
| SP-C10 | Capture & short syntax | Past time pushes first repeat a full period ahead; @every weekday never starts on a weekend | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C10 → `sp1.js:SP-C10` pass |  |
| SP-C11 | Capture & short syntax | !deadline syntax sets a deadline separate from the @ planned date (opt-in) | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C11 → `sp1.js:SP-C11` pass | Always on in SP mode (SP: off by default, opt-in). |
| SP-C12 | Capture & short syntax | p1/p2/p3 whole-word lowercase priority, last wins; P1/p4/p10 stay | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C12 → `sp1.js:SP-C12` pass |  |
| SP-C13 | Capture & short syntax | Email addresses are not parsed as dates/syntax | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C13 → `sp1.js:SP-C13` pass |  |
| SP-C14 | Capture & short syntax | Malformed tokens (Task#urgent, Task+Project) left alone | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C14 → `sp1.js:SP-C14` pass |  |
| SP-C15 | Capture & short syntax | Settings switch individual syntax forms (tag/project/due/deadline/priority) on or off | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-C15 → `ovr10-sp.js:SP-C15` pass | Settings → Quick add → per-kind short-syntax switches; a switched-off kind stays in the title. |
| SP-C16 | Capture & short syntax | Detected tokens highlighted inline in the input while typing | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C16 → `ovr10-sp.js:SP-C16` pass | Recognised tokens highlighted inside the add bar (overlay marks by kind). |
| SP-C17 | Capture & short syntax | Add-bar autocomplete for tags, projects and dates | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C17 → `sp1.js:SP-C17` pass |  |
| SP-C18 | Capture & short syntax | Toggle adds the new task at the top or bottom of the list | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C18 → `ovr-sp.js:SP-C18` pass | Add-bar toggle (Alt+3 / Ctrl+3) and a setting; 'off' means the list's own order (bottom for default-sorted lists). |
| SP-C19 | Capture & short syntax | Ctrl+1..9 in add bar open project/schedule/tags/estimate/repeat/deadline pickers | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-C19 → `ovr-sp.js:SP-C19` pass | Alt+1…9 (Ctrl+1…9 also bound but browsers may keep Ctrl+digits): search, note, top, project, plan, tags, estimate, repeat, deadline pickers. |
| SP-C20 | Capture & short syntax | Add-bar note field (Ctrl+Enter) to capture notes with the task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-C20 → `ovr-sp.js:SP-C20` pass | Note field via Alt+2/Ctrl+2; Ctrl+Enter in the note adds the task. Ctrl+Enter in the title input does not reveal the note field (SP does). |
| SP-C21 | Capture & short syntax | Add bar search mode adds an existing task/issue to the current context | docs/wiki/2.03-Add-Tasks.md | Present | **Present** | SP-C21 → `ovr-sp.js:SP-C21` pass | Search mode adds an existing task to the current list (project, My Day …); issue-provider search is covered by SP-D07. |
| SP-C22 | Capture & short syntax | Adding inside a project / tag / Today assigns that context | docs/wiki/2.03-Add-Tasks.md | Present | **Present** | SP-C22 → `sp1.js:SP-C22` pass |  |
| SP-C23 | Capture & short syntax | Share-sheet / URL-scheme titles stored literally (no syntax) | docs/wiki/3.04-Short-Syntax.md | Different by design | **Different by design** | SP-C23 → `ovr10d.js:SP-C23` pass | Shared text / URL-scheme titles go through quick-add syntax. |
| SP-C24 | Capture & short syntax | Editing a title re-parses short syntax (priority/tags/date) | docs/wiki/3.04-Short-Syntax.md | Present | **Present** | SP-C24 → `ovr10b-sp.js:SP-C24` pass |  |
| SP-T01 | Today & daily planning | Today lists tasks planned/due today plus tasks added to Today | docs/wiki/4.01-The-Today-View.md | Present | **Present** | SP-T01 → `sp2.js:SP-T01` pass |  |
| SP-T02 | Today & daily planning | Start-of-next-day setting moves the day boundary past midnight (Today and tracking use the logical day) | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-T02 → `ovr-sp.js:SP-T02` pass |  |
| SP-T03 | Today & daily planning | Manual order of Today's list (drag / move keys) is saved | docs/wiki/4.01-The-Today-View.md | Present | **Present** | SP-T03 → `ovr-sp.js:SP-T03` pass | Saved via the move keys (Ctrl+Shift/Alt+↑↓); dragging inside My Day does not reorder. |
| SP-T04 | Today & daily planning | Tasks timed later today are separated into a 'Later today' section | docs/wiki/4.01-The-Today-View.md | Present | **Present** | SP-T04 → `ovr-sp.js:SP-T04` pass |  |
| SP-T05 | Today & daily planning | Unfinished tasks from previous days offered for today (add one / add all) | docs/wiki/4.01-The-Today-View.md | Present | **Present** | SP-T05 → `sp2.js:SP-T05` pass |  |
| SP-T06 | Today & daily planning | Offer to pull tomorrow's planned tasks into today | src/app/features/add-tasks-for-tomorrow | Present | **Present** | SP-T06 → `ovr-sp.js:SP-T06` pass |  |
| SP-T07 | Today & daily planning | Shift+T adds the focused task to Today | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-T07 → `sp2.js:SP-T07` pass | Super Productivity key preset only. |
| SP-T08 | Today & daily planning | One-click Today / Tomorrow / Next week schedule buttons | docs/wiki/2.05-Manage-Scheduled-Tasks.md | Present | **Present** | SP-T08 → `sp2.js:SP-T08` pass |  |
| SP-T09 | Today & daily planning | Starting time tracking adds the task to Today | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-T09 → `sp2.js:SP-T09` pass |  |
| SP-T10 | Today & daily planning | Today header shows time worked today and estimate remaining | docs/wiki/4.01-The-Today-View.md | Present | **Present** | SP-T10 → `sp2.js:SP-T10` pass |  |
| SP-T11 | Today & daily planning | Inbox project is the default home of uncategorised tasks | docs/wiki/4.02-Inbox-View.md | Different by design | **Present** | SP-T11 → `ovr10d.js:SP-T11` pass | Opt-in: Settings → General → Inbox works as: a project (default: GTD status). Then a real synced Inbox project holds uncategorised tasks (SP: always a project). |
| SP-T12 | Today & daily planning | Setting chooses the default project for new tasks | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-T12 → `sp2.js:SP-T12` pass |  |
| SP-P01 | Planner & schedule | Planner board: rolling multi-day columns of planned tasks, drag between days | docs/wiki/4.03-Planner-View.md | Present | **Present** | SP-P01 → `ovr10-sp.js:SP-P01` pass | Planner: Unplanned tray + day columns with paging and per-day capacity; drag between days. |
| SP-P02 | Planner & schedule | Planner capacity: planned workload vs available work hours with % | docs/wiki/4.03-Planner-View.md | Present | **Present** | SP-P02 → `sp2.js:SP-P02` pass |  |
| SP-P03 | Planner & schedule | Future instances of repeating tasks projected on their days | docs/wiki/4.03-Planner-View.md | Present | **Present** | SP-P03 → `sp2.js:SP-P03` pass | Needs the 'show future repeats' setting. |
| SP-P04 | Planner & schedule | Timed task running past midnight continues on the next day | docs/wiki/4.04-Schedule-View.md | Present | **Present** | SP-P04 → `ovr-sp.js:SP-P04` pass |  |
| SP-P05 | Planner & schedule | Schedule flows untimed tasks around fixed events within work hours using estimates | docs/wiki/4.04-Schedule-View.md | Present | **Present** | SP-P05 → `sp2.js:SP-P05` pass |  |
| SP-P06 | Planner & schedule | Work start/end and lunch break block the schedule | docs/wiki/4.04-Schedule-View.md | Present | **Present** | SP-P06 → `sp2.js:SP-P06` pass |  |
| SP-P07 | Planner & schedule | Day header warns when planned work exceeds available time | docs/wiki/4.03-Planner-View.md | Present | **Present** | SP-P07 → `sp2.js:SP-P07` pass |  |
| SP-P08 | Planner & schedule | Tasks-without-time tray with free-time line; drag from tray to timeline | docs/wiki/4.04-Schedule-View.md | Present | **Present** | SP-P08 → `ovr10-sp.js:SP-P08` pass | Planner tray shows 'Free time left today'; Calendar Day Plan panel shows free time; drag onto timeline (SP-P09). |
| SP-P09 | Planner & schedule | Drag a task onto the timeline to give it a time | docs/wiki/4.04-Schedule-View.md | Present | **Present** | SP-P09 → `sp2.js:SP-P09` pass |  |
| SP-P10 | Planner & schedule | Deadline marker flags the day a task's deadline falls on | docs/wiki/4.03-Planner-View.md | Present | **Present** | SP-P10 → `sp2.js:SP-P10` pass |  |
| SP-P11 | Planner & schedule | External calendar (iCal) events shown and block time | docs/wiki/4.03-Planner-View.md | Present | **Present** | SP-P11 → `ovr10b-sp.js:SP-P11` pass; `server-run.js:ICSFETCH` pass | iCal URL feed served by a local fake with CORS (browser); the no-CORS fallback through the sync server is server-run.js:ICSFETCH. |
| SP-P12 | Planner & schedule | Planner keyboard: arrows between cards, Ctrl+Shift+Left/Right moves a card a day | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-P12 → `ovr10-sp.js:SP-P12` pass | Planner keys: J/arrows between cards and columns; Ctrl+Shift+←/→ moves the card a day. |
| SP-A01 | Task attributes | Enter on the focused task edits its title | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A01 → `sp3.js:SP-A01` pass | SP key preset (Standard preset uses F2). |
| SP-A02 | Task attributes | Markdown task notes rendered | docs/wiki/4.10-Task-Notes.md | Present | **Present** | SP-A02 → `sp3.js:SP-A02` pass |  |
| SP-A03 | Task attributes | Configurable default notes template for new tasks | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-A03 → `ovr-sp.js:SP-A03` pass |  |
| SP-A04 | Task attributes | Markdown checklist in notes shows x/y progress; check all / clear completed | src/app/features/markdown-checklist | Present | **Present** | SP-A04 → `ovr-sp.js:SP-A04` pass |  |
| SP-A05 | Task attributes | Priority High/Medium/Low from context menu or bulk; icon on row | docs/wiki/4.09-Task-Attributes.md | Present | **Present** | SP-A05 → `sp3.js:SP-A05` pass |  |
| SP-A06 | Task attributes | Priority icon preset (chevrons / numbers) | default-global-config.const.ts priorityIconPreset | Present | **Present** | SP-A06 → `sp3.js:SP-A06` pass | Label styles (P1–P4 / Low–Urgent / 1–5) rather than icon shapes. |
| SP-A07 | Task attributes | Attach files or links to a task (L) | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A07 → `ovr10b-sp.js:SP-A07` pass |  |
| SP-A08 | Task attributes | Project bookmarks bar (links, files, commands) | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A08 → `ovr10b-sp.js:SP-A08` pass | Links on every build; file/command bookmarks only in the desktop app (checked with a fake Tauri bridge). |
| SP-A09 | Task attributes | Project notes | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A09 → `sp3.js:SP-A09` pass | One notes field per project, not a list of notes. |
| SP-A10 | Task attributes | Project colour / theme | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A10 → `sp3.js:SP-A10` pass |  |
| SP-A11 | Task attributes | Tags with colours | docs/wiki/4.07-Tag-View.md | Present | **Present** | SP-A11 → `sp3.js:SP-A11` pass |  |
| SP-A12 | Task attributes | Open a tag to see its tasks across projects (with project badge) | docs/wiki/4.07-Tag-View.md | Present | **Present** | SP-A12 → `ovr-sp.js:SP-A12` pass | Tag link opens a search result list (tag:x), not a dedicated tag page with its own settings. |
| SP-A13 | Task attributes | Filter by tags: any (OR), all (AND), no tags | docs/wiki/4.07-Tag-View.md | Present | **Present** | SP-A13 → `sp3.js:SP-A13` pass | Through search/saved-filter syntax, not a tag-chip picker. |
| SP-A14 | Task attributes | Project folders in the sidebar | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A14 → `ovr10b-sp.js:SP-A14` pass | Folders are areas (a project belongs to one area via its Area field); drag into folder not tested. |
| SP-A15 | Task attributes | Hide a single project from the sidebar without archiving | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A15 → `ovr10b-sp.js:SP-A15` pass |  |
| SP-A16 | Task attributes | Complete project: choose what happens to open tasks, then summary/celebration | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A16 → `ovr10b-sp.js:SP-A16` pass | SP archives the project; Trellis completes it (archived status) with a summary and Reactivate. |
| SP-A17 | Task attributes | Project backlog: separate list, B toggles view, Shift+B moves task; hidden from Today | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A17 → `sp3.js:SP-A17` pass |  |
| SP-A18 | Task attributes | E opens move-to-project for the focused task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A18 → `sp3.js:SP-A18` pass |  |
| SP-A19 | Task attributes | Drag a task onto a sidebar project to move it | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A19 → `sp3.js:SP-A19` pass |  |
| SP-A20 | Task attributes | Ctrl+D duplicates the task with its subtasks | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A20 → `sp3.js:SP-A20` pass |  |
| SP-A21 | Task attributes | Delete (Backspace) shows an Undo snack | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A21 → `sp3.js:SP-A21` pass |  |
| SP-A22 | Task attributes | Recently deleted tasks (30 days) findable in search and restorable | docs/wiki/3.03-Keyboard-Shortcuts.md | Different by design | **Different by design** | SP-A22 → `ovr10d.js:SP-A22` pass | Trash page with restore (retention 30/90 days) instead of trashed tasks in search results. |
| SP-A23 | Task attributes | Ctrl+C copies the task and subtasks as a markdown checklist | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A23 → `ovr-sp.js:SP-A23` pass | SP preset only. |
| SP-A24 | Task attributes | Q opens the task context menu | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A24 → `sp3.js:SP-A24` pass | SP preset (Standard: Shift+F10). |
| SP-A25 | Task attributes | I / ArrowRight toggles the task detail panel | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A25 → `sp3.js:SP-A25` pass | I in SP preset; ArrowRight not mapped (Enter opens). |
| SP-A26 | Task attributes | Reminder relative to a timed due: at start / 5 / 10 / 15 / 30 min / 1 h before | docs/wiki/2.05-Manage-Scheduled-Tasks.md | Present | **Present** | SP-A26 → `sp3.js:SP-A26` pass | Chips for 5/15/30/60 min; 10 min and 'at start' via custom offset or the default-reminder setting. |
| SP-A27 | Task attributes | Global default reminder for timed tasks | default-global-config.const.ts defaultTaskRemindOption | Present | **Present** | SP-A27 → `sp3.js:SP-A27` pass |  |
| SP-A28 | Task attributes | U unschedules (removes plan date/time) with Undo | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-A28 → `sp3.js:SP-A28` pass |  |
| SP-A29 | Task attributes | Project sections group tasks inside a project | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A29 → `sp3.js:SP-A29` pass |  |
| SP-A30 | Task attributes | Drag several selected tasks together onto a project | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-A30 → `sp3.js:SP-A30` pass |  |
| SP-S01 | Subtasks | Subtasks are real tasks (own status/time) shown nested under the parent | docs/wiki/4.11-Subtasks.md | Present | **Present** | SP-S01 → `sp4.js:SP-S01` pass |  |
| SP-S02 | Subtasks | A adds a subtask to the focused task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-S02 → `sp4.js:SP-S02` pass | SP preset; opens a small dialog rather than an inline row. |
| SP-S03 | Subtasks | Expand/collapse subtasks and hide done subtasks | docs/wiki/2.04-Manage-Subtasks.md | Present | **Present** | SP-S03 → `sp4.js:SP-S03` pass |  |
| SP-S04 | Subtasks | Reorder subtasks within the parent (Ctrl+Shift+Arrows / drag) | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-S04 → `ovr-sp.js:SP-S04` pass | Keys only (no drag reorder inside the parent). |
| SP-S05 | Subtasks | Convert a subtask into a main task | docs/wiki/2.04-Manage-Subtasks.md | Present | **Present** | SP-S05 → `sp4.js:SP-S05` pass |  |
| SP-S06 | Subtasks | Parent shows the sum of its subtasks' time; estimates aggregate | docs/wiki/4.11-Subtasks.md | Present | **Present** | SP-S06 → `ovr-sp.js:SP-S06` pass | Sum shown as a separate Σ chip next to the parent's own estimate. |
| SP-S07 | Subtasks | Starting a parent starts its first open subtask | docs/wiki/4.11-Subtasks.md | Present | **Present** | SP-S07 → `sp4.js:SP-S07` pass |  |
| SP-S08 | Subtasks | Deleting a parent deletes its subtasks | docs/wiki/2.04-Manage-Subtasks.md | Present | **Present** | SP-S08 → `sp4.js:SP-S08` pass | Asks via toast ('Trash subtasks too') instead of always cascading. |
| SP-S09 | Subtasks | Option: mark the parent done when all subtasks are done | docs/wiki/4.11-Subtasks.md | Present | **Present** | SP-S09 → `sp4.js:SP-S09` pass |  |
| SP-S10 | Subtasks | Moving a parent to another project moves its subtasks | docs/wiki/4.06-Project-View.md | Present | **Present** | SP-S10 → `ovr-sp.js:SP-S10` pass |  |
| SP-R01 | Repeating tasks | Repeat config: daily/weekly(weekdays)/monthly/yearly with interval | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R01 → `sp4.js:SP-R01` pass |  |
| SP-R02 | Repeating tasks | Instances get the configured start time and reminder | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R02 → `sp4.js:SP-R02` pass |  |
| SP-R03 | Repeating tasks | Repeat ends on a date | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R03 → `sp4.js:SP-R03` pass |  |
| SP-R04 | Repeating tasks | Instances are created by date whether or not the previous one is done | docs/wiki/4.13-Repeating-Tasks.md | Present | **Partial** | SP-R04 → `ovr10b-sp.js:SP-R04` pass (confirms the gap) | BUG: Task → Repeat mode menu throws (ReferenceError: MODES is not defined in js/tasks/repeat-modes.js) for 'by date' and 'in place', so an existing repeat cannot be switched. Only Settings → Choose how Trellis works → default repeat mode = by date (new repeats) reaches it; that path works. |
| SP-R05 | Repeating tasks | If you fall behind: only keep the latest occurrence | docs/wiki/4.13-Repeating-Tasks.md | Present | **Present** | SP-R05 → `sp4.js:SP-R05` pass |  |
| SP-R06 | Repeating tasks | If you fall behind: keep every missed occurrence as its own task | docs/wiki/4.13-Repeating-Tasks.md | Present | **Present** | SP-R06 → `ovr-sp.js:SP-R06` pass |  |
| SP-R07 | Repeating tasks | Wait until the current one is done before the next appears | docs/wiki/4.13-Repeating-Tasks.md | Present | **Present** | SP-R07 → `sp4.js:SP-R07` pass |  |
| SP-R08 | Repeating tasks | Skip a single (future) date of the series | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R08 → `ovr-sp.js:SP-R08` pass | From the details panel's list of coming dates (not from calendar ghost rows). |
| SP-R09 | Repeating tasks | Make one occurrence a separate (one-off) task | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R09 → `sp4.js:SP-R09` pass |  |
| SP-R10 | Repeating tasks | Pause a repeat (no new copies) and resume | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R10 → `sp4.js:SP-R10` pass |  |
| SP-R11 | Repeating tasks | Repeat config sets tags/priority/estimate of new copies | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R11 → `ovr-sp.js:SP-R11` pass |  |
| SP-R12 | Repeating tasks | New instance recreates subtasks of the latest instance | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R12 → `ovr-sp.js:SP-R12` pass | Opt-in per series ('Recreate subtasks on each new copy'). |
| SP-R13 | Repeating tasks | Remove the repeat config | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R13 → `sp4.js:SP-R13` pass |  |
| SP-R14 | Repeating tasks | Overview panel of all recurring tasks | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | **Present** | SP-R14 → `ovr-sp.js:SP-R14` pass |  |
| SP-R15 | Repeating tasks | New instance starts with zero time spent | docs/wiki/4.13-Repeating-Tasks.md | Present | **Present** | SP-R15 → `sp4.js:SP-R15` pass |  |
| SP-TT01 | Time tracking | Start/stop tracking one task at a time (play button and Y) | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-TT01 → `sp5.js:SP-TT01` pass | Round 2: the row play button now starts a Pomodoro focus session (which also tracks the task) whenever the focus timer is in Pomodoro mode, the default — a Mindwtr behaviour; Y and the details panel's Start tracking start plain tracking. Tracking itself works either way. |
| SP-TT02 | Time tracking | Time stored per calendar day | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-TT02 → `ovr10b-sp.js:SP-TT02` pass |  |
| SP-TT03 | Time tracking | Row shows the running time live | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-TT03 → `sp5.js:SP-TT03` pass |  |
| SP-TT04 | Time tracking | Tab title shows timer and current task | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-TT04 → `sp5.js:SP-TT04` pass |  |
| SP-TT05 | Time tracking | Marking the tracked task done keeps the timer running (option) | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-TT05 → `ovr10b-sp.js:SP-TT05` pass |  |
| SP-TT06 | Time tracking | Optionally start the next task when the current one is done | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-TT06 → `sp5.js:SP-TT06` pass |  |
| SP-TT07 | Time tracking | T opens a dialog to edit estimate and today's time | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-TT07 → `sp5.js:SP-TT07` pass |  |
| SP-TT08 | Time tracking | Add / edit / delete time on other days | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-TT08 → `sp5.js:SP-TT08` pass |  |
| SP-TT09 | Time tracking | Duration strings: 1h 30m, 90m, 1.5h, 1:30, bare numbers | docs/wiki/4.08-Time-Estimates.md | Present | **Present** | SP-TT09 → `sp5.js:SP-TT09` pass |  |
| SP-TT10 | Time tracking | Notification when time spent exceeds the estimate | docs/wiki/4.08-Time-Estimates.md | Present | **Present** | SP-TT10 → `sp5.js:SP-TT10` pass |  |
| SP-TT11 | Time tracking | Task shows spent vs estimate (2h / 3h) | docs/wiki/4.08-Time-Estimates.md | Present | **Present** | SP-TT11 → `sp5.js:SP-TT11` pass |  |
| SP-TT12 | Time tracking | Default estimate for new tasks and subtasks | default-global-config.const.ts | Present | **Present** | SP-TT12 → `ovr-sp.js:SP-TT12` pass |  |
| SP-TT13 | Time tracking | Tracking reminder when no task is tracked for N minutes | src/app/features/tracking-reminder | Present | **Present** | SP-TT13 → `ovr-sp.js:SP-TT13` pass | Toast + system notification; repeats every N minutes while nothing is tracked. |
| SP-TT14 | Time tracking | Turn the time tracking feature off | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-TT14 → `ovr10b-sp.js:SP-TT14` pass |  |
| SP-TT15 | Time tracking | Domina mode: periodically speaks the current task | default-global-config.const.ts dominaMode | Present | **Present** | SP-TT15 → `ovr10-sp.js:SP-TT15` pass | Domina mode: speaks configured text with ${title} every N minutes while tracking. |
| SP-I01 | Idle & breaks | After N minutes without activity while tracking, ask how to count the time | docs/wiki/4.17-Idle-Time.md | Present | **Present** | SP-I01 → `ovr-sp.js:SP-I01` pass | Web: page activity only. Not shown while a Pomodoro runs — and the row play button now starts a Pomodoro by default, so tracking started from a row play gets no idle prompt (see SP-F06). |
| SP-I02 | Idle & breaks | Idle choices: task / break / split / don't track | docs/wiki/4.17-Idle-Time.md | Present | **Present** | SP-I02 → `ovr-sp.js:SP-I02` pass |  |
| SP-I03 | Idle & breaks | Book idle time to a different task | docs/wiki/4.17-Idle-Time.md | Present | **Present** | SP-I03 → `ovr-sp.js:SP-I03` pass |  |
| SP-I04 | Idle & breaks | No idle prompt during focus sessions; idle only while tracking | docs/wiki/4.17-Idle-Time.md | Present | **Present** | SP-I04 → `sp5.js:SP-I04` pass |  |
| SP-I05 | Idle & breaks | Break reminder after N minutes of work without a break | docs/wiki/4.16-Break-Reminders.md | Present | **Present** | SP-I05 → `sp5.js:SP-I05` pass |  |
| SP-I06 | Idle & breaks | Break reminder: Snooze 15 min / Already did (credits a break) | docs/wiki/4.16-Break-Reminders.md | Present | **Present** | SP-I06 → `sp5.js:SP-I06` pass |  |
| SP-I07 | Idle & breaks | Break counter resets after 10 min without tracking | docs/wiki/4.16-Break-Reminders.md | Present | **Present** | SP-I07 → `sp5.js:SP-I07` pass |  |
| SP-I08 | Idle & breaks | Lock screen / fullscreen break enforcement | docs/wiki/4.16-Break-Reminders.md | N/A (web) | **N/A (web)** | no browser test (status by review) |  |
| SP-I09 | Idle & breaks | Custom break message and motivational images | docs/wiki/4.16-Break-Reminders.md | Present | **Present** | SP-I09 → `ovr10b-sp.js:SP-I09` pass |  |
| SP-I10 | Idle & breaks | Optional break reminder sound | docs/wiki/4.16-Break-Reminders.md | Present | **Present** | SP-I10 → `ovr10b-sp.js:SP-I10` pass |  |
| SP-F01 | Focus mode | Pomodoro with work/break/long break cycles and automatic breaks | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F01 → `sp5.js:SP-F01` pass |  |
| SP-F02 | Focus mode | Pomodoro overtime keeps counting past the session end | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F02 → `sp5.js:SP-F02` pass |  |
| SP-F03 | Focus mode | Flowtime counts up; optional ratio break | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F03 → `sp5.js:SP-F03` pass |  |
| SP-F04 | Focus mode | Countdown with a chosen length; remembers the last duration | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F04 → `sp5.js:SP-F04` pass |  |
| SP-F05 | Focus mode | Starting focus tracks the linked task; break pauses tracking | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F05 → `sp5.js:SP-F05` pass |  |
| SP-F06 | Focus mode | Option: start a focus session when tracking starts | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F06 → `ovr10b-sp.js:SP-F06` pass |  |
| SP-F07 | Focus mode | Ticking / ambient focus sounds | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F07 → `ovr10-sp.js:SP-F07` pass | Focus page: ticking / ambient sounds (WebAudio), volume, play during sessions or Play now. |
| SP-F08 | Focus mode | Completed sessions logged per day (metrics) | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F08 → `sp5.js:SP-F08` pass |  |
| SP-F09 | Focus mode | Sound + notification when a session ends | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F09 → `sp5.js:SP-F09` pass |  |
| SP-F10 | Focus mode | Task notes visible/editable in the focus overlay | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | **Present** | SP-F10 → `ovr10-sp.js:SP-F10` pass | Focus page shows linked task notes in an editable box that saves to the task. |
| SP-F11 | Focus mode | F enters focus mode | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-F11 → `sp5.js:SP-F11` pass | SP key preset. |
| SP-F12 | Focus mode | Banner counts down N minutes before a timed task starts | src/app/features/schedule | Present | **Present** | SP-F12 → `sp5.js:SP-F12` pass |  |
| SP-RM01 | Reminders | Reminder card: start tracking, add to Today, move to tomorrow | src/app/features/reminder | Present | **Present** | SP-RM01 → `sp5.js:SP-RM01` pass |  |
| SP-RM02 | Reminders | Snooze a reminder | src/app/features/reminder | Present | **Present** | SP-RM02 → `sp5.js:SP-RM02` pass |  |
| SP-RM03 | Reminders | Global switch disables all reminders | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-RM03 → `ovr-sp.js:SP-RM03` pass |  |
| SP-RM04 | Reminders | Daily notification at a set hour for tasks due that day | default-global-config.const.ts | Present | **Present** | SP-RM04 → `sp5.js:SP-RM04` pass | Morning digest (counts due/overdue). |
| SP-RM05 | Reminders | Desktop/OS notifications for reminders | src/app/features/reminder | Present | **Present** | SP-RM05 → `sp5.js:SP-RM05` pass |  |
| SP-FD01 | Finish day & metrics | Finish Day summary: done tasks, time worked, breaks, start/end of work | docs/wiki/4.18-Reflection.md | Present | **Present** | SP-FD01 → `sp6.js:SP-FD01` pass |  |
| SP-FD02 | Finish day & metrics | Correct work start and end times | docs/wiki/4.18-Reflection.md | Present | **Present** | SP-FD02 → `sp6.js:SP-FD02` pass |  |
| SP-FD03 | Finish day & metrics | Finishing the day archives completed tasks | docs/wiki/4.20-Task-Archiving.md | Present | **Present** | SP-FD03 → `sp6.js:SP-FD03` pass |  |
| SP-FD04 | Finish day & metrics | Plan tomorrow inside Finish Day (add tasks, move unfinished to tomorrow) | docs/wiki/4.18-Reflection.md | Present | **Present** | SP-FD04 → `sp6.js:SP-FD04` pass |  |
| SP-FD05 | Finish day & metrics | Rate the day's impact (1–4) and energy (1–3) | docs/wiki/4.19-Metrics.md | Present | **Present** | SP-FD05 → `sp6.js:SP-FD05` pass |  |
| SP-FD06 | Finish day & metrics | Reflection text saved; can be shown again tomorrow | docs/wiki/4.18-Reflection.md | Present | **Present** | SP-FD06 → `sp6.js:SP-FD06` pass |  |
| SP-FD07 | Finish day & metrics | Finish week: weekly overview on Fridays | docs/wiki/4.18-Reflection.md | Present | **Present** | SP-FD07 → `sp6.js:SP-FD07` pass |  |
| SP-FD08 | Finish day & metrics | Warn before closing the app without finishing the day | src/app/features/finish-day-before-close | N/A (web) | **Missing** | SP-FD08 → `ovr10d.js:SP-FD08` pass (confirms the gap) | Re-scored from N/A: a plain web page / installed PWA can ask before closing (beforeunload) and the desktop app could too; Trellis asks nothing when the day isn't finished (it only flushes writes on unload). Not possible inside the claude.ai artifact. |
| SP-FD09 | Finish day & metrics | Metrics view: aggregates plus impact/energy charts over time | docs/wiki/4.19-Metrics.md | Present | **Present** | SP-FD09 → `ovr10-sp.js:SP-FD09` pass | Progress page: impact and energy trend charts, text summary and table. |
| SP-FD10 | Finish day & metrics | Build a shareable text work summary | docs/wiki/4.19-Metrics.md | Present | **Present** | SP-FD10 → `ovr10-sp.js:SP-FD10` pass | Worklog → Share summary builder (period, group by list/date) with Copy/Share; Finish day has 'Share today's summary'. |
| SP-FD11 | Finish day & metrics | Optional celebration (confetti) in the daily summary | default-global-config.const.ts | Present | **Present** | SP-FD11 → `ovr10-sp.js:SP-FD11` pass | Finish day 'Celebrate with confetti' switch; reduced motion → message. |
| SP-W01 | Worklog & history | Worklog tree year > month > week > day with totals | docs/wiki/4.21-Worklog.md | Present | **Present** | SP-W01 → `sp6.js:SP-W01` pass |  |
| SP-W02 | Worklog & history | Parent time not double counted in totals | docs/wiki/4.21-Worklog.md | Present | **Present** | SP-W02 → `sp6.js:SP-W02` pass |  |
| SP-W03 | Worklog & history | Edit a day's time inline in the worklog | docs/wiki/4.21-Worklog.md | Present | **Present** | SP-W03 → `sp6.js:SP-W03` pass |  |
| SP-W04 | Worklog & history | Restore an archived task from history | docs/wiki/4.21-Worklog.md | Present | **Present** | SP-W04 → `sp6.js:SP-W04` pass |  |
| SP-W05 | Worklog & history | Export worklog CSV/text: columns, group by, rounding, separator, range, project | docs/wiki/4.21-Worklog.md | Present | **Present** | SP-W05 → `sp6.js:SP-W05` pass |  |
| SP-W06 | Worklog & history | Export directly from a month/week row | docs/wiki/4.21-Worklog.md | Present | **Present** | SP-W06 → `ovr10-sp.js:SP-W06` pass | Month and week rows in the Worklog have an Export button for that range. |
| SP-W07 | Worklog & history | Time per project / tag breakdown | docs/wiki/4.21-Worklog.md | Present | **Present** | SP-W07 → `ovr-sp.js:SP-W07` pass |  |
| SP-W08 | Worklog & history | Two-tier archive (recent/old) synced as operations | docs/wiki/4.20-Task-Archiving.md | Different by design | **Different by design** | no browser test (status by review) | Single store; archived tasks kept in the main data. |
| SP-B01 | Boards & habits | Boards with panels filled by rules (tags, done, scheduled, priority, project) | docs/wiki/4.05-Board-View.md | Present | **Present** | SP-B01 → `sp6.js:SP-B01` pass |  |
| SP-B02 | Boards & habits | Eisenhower and Kanban board presets | docs/wiki/4.05-Board-View.md | Present | **Present** | SP-B02 → `sp6.js:SP-B02` pass |  |
| SP-B03 | Boards & habits | Dropping a task into a panel makes it match the panel's rules | docs/wiki/4.05-Board-View.md | Present | **Present** | SP-B03 → `sp6.js:SP-B03` pass |  |
| SP-B04 | Boards & habits | More panel rules: estimate, time spent, deadline/due range, backlog, parent-only | docs/wiki/4.05-Board-View.md | Present | **Present** | SP-B04 → `ovr10-sp.js:SP-B04` pass | Panel 'More rules': estimate above/below, time spent, due range, backlog, parent only. |
| SP-B05 | Boards & habits | Views as list layout (sections) and 'Save as view' from a list | docs/wiki/4.05-Board-View.md | Present | **Present** | SP-B05 → `ovr10-sp.js:SP-B05` pass | Board list layout (panels as sections); Filters → Save as view makes a list-layout board. |
| SP-B06 | Boards & habits | Board keyboard navigation (arrows / J/K between cards and panels) | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-B06 → `ovr10-sp.js:SP-B06` pass | Boards: J/K/arrows move between cards and panels; Space (SP keys) / Enter opens. |
| SP-B07 | Boards & habits | Simple click counters per day | src/app/features/simple-counter | Present | **Present** | SP-B07 → `sp6.js:SP-B07` pass |  |
| SP-B08 | Boards & habits | Stopwatch and countdown counters | src/app/features/simple-counter | Present | **Present** | SP-B08 → `sp6.js:SP-B08` pass |  |
| SP-B09 | Boards & habits | Counter buttons in the header for quick access | src/app/features/simple-counter | Present | **Present** | SP-B09 → `sp6.js:SP-B09` pass |  |
| SP-B10 | Boards & habits | Streaks with chosen weekdays or a weekly target | src/app/features/simple-counter | Present | **Present** | SP-B10 → `sp6.js:SP-B10` pass |  |
| SP-K01 | Selection & keyboard | Ctrl/Shift-click multi-select with a bulk action bar | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K01 → `sp6.js:SP-K01` pass |  |
| SP-K02 | Selection & keyboard | X toggles the focused task in the selection; Ctrl+A selects the list | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K02 → `sp6.js:SP-K02` pass |  |
| SP-K03 | Selection & keyboard | Bulk add/remove a tag on all selected tasks | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K03 → `sp6.js:SP-K03` pass | Separate Add/Remove entries instead of one toggle. |
| SP-K04 | Selection & keyboard | J/K select next/previous task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K04 → `sp6.js:SP-K04` pass |  |
| SP-K05 | Selection & keyboard | D toggles done on the focused task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K05 → `sp6.js:SP-K05` pass | SP key preset (Standard: e). |
| SP-K06 | Selection & keyboard | Move task up/down/top/bottom with Ctrl+Shift/Alt+Arrows | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K06 → `ovr-sp.js:SP-K06` pass | Refuses (with a hint) in lists sorted by something other than the default order. |
| SP-K07 | Selection & keyboard | Rebind every shortcut | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-K07 → `ovr10b-sp.js:SP-K07` pass |  |
| SP-K08 | Selection & keyboard | ? shows a cheat sheet of the current shortcuts | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K08 → `sp6.js:SP-K08` pass |  |
| SP-K09 | Selection & keyboard | Shift+F opens search over open tasks, option to include done/archived | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K09 → `sp6.js:SP-K09` pass |  |
| SP-K10 | Selection & keyboard | C opens the list's filter/group/sort menu | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K10 → `ovr-sp.js:SP-K10` pass |  |
| SP-K11 | Selection & keyboard | Global keys: Shift+P new project, Shift+D focus sidebar, W work view | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | **Present** | SP-K11 → `sp6.js:SP-K11` pass | SP key preset. |
| SP-D01 | Data, sync & settings | Export a full JSON backup | docs/wiki/4.23-Managing-Your-Data.md | Present | **Present** | SP-D01 → `ovr10b-sp.js:SP-D01` pass |  |
| SP-D02 | Data, sync & settings | Import (restore) a backup file | docs/wiki/2.02-Restore-Data-From-Backup.md | Present | **Present** | SP-D02 → `sp6.js:SP-D02` pass |  |
| SP-D03 | Data, sync & settings | Automatic periodic local backups | docs/wiki/4.23-Managing-Your-Data.md | Present | **Present** | SP-D03 → `ovr10-sp.js:SP-D03` pass | Automatic rotating backups in IndexedDB (hourly…weekly, keep N, unchanged skipped), restore, download. |
| SP-D04 | Data, sync & settings | Sync backends: WebDAV, Dropbox, SuperSync, local file | docs/wiki/2.08-Choose-Sync-Backend.md | Present | **Present** | SP-D04 → `bsrv.js:SP-D04` pass | Web page: Trellis Sync server, Dropbox, OneDrive (Dropbox checked against the auditor's fake of the Dropbox API v2, not the real service). WebDAV and local folder are apps-only (desktop/mobile, not run here). |
| SP-D05 | Data, sync & settings | End-to-end encrypted sync with your password | docs/wiki/1.02-Configure-Data-Synchronization.md | Present | **Present** | SP-D05 → `bsrv.js:SP-D05` pass |  |
| SP-D06 | Data, sync & settings | Import from Todoist and TickTick | docs/wiki/2.20-Import-from-Todoist.md | Present | **Present** | SP-D06 → `sp6.js:SP-D06` pass |  |
| SP-D07 | Data, sync & settings | Issue integrations (Jira, GitHub, GitLab, …): import, sync, worklogs | docs/wiki/4.24-Integrations.md | Present | **Present** | SP-D07 → `ovr10b-sp.js:SP-D07` pass; `server-run.js:SOURCES` pass | Issue trackers verified against the auditor's local fakes only (GitHub from the page; GitHub + Jira on the real sync server: server-run.js:SOURCES). Not run this round: GitLab, Gitea, Redmine, OpenProject, Azure DevOps, Linear, ClickUp, Trello, Deck; Jira worklogs. |
| SP-D08 | Data, sync & settings | CalDAV task integration | docs/wiki/2.24-Set-Up-CalDAV.md | Present | **Present** | SP-D08 → `ovr10c-sp.js:SP-D08` pass; `server-run.js:CALDAV` pass | The sync server serves CalDAV (VTODO); real server run. |
| SP-D09 | Data, sync & settings | Dark mode and themes (custom colours) | docs/wiki/3.09-Theming.md | Present | **Present** | SP-D09 → `sp6.js:SP-D09` pass |  |
| SP-D10 | Data, sync & settings | App available in many languages | docs/wiki/2.18-Contribute-Translations.md | Present | **Present** | SP-D10 → `ovr10b-sp.js:SP-D10` pass |  |
| SP-D11 | Data, sync & settings | First day of week setting | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-D11 → `sp6.js:SP-D11` pass |  |
| SP-D12 | Data, sync & settings | Turn app features (Planner, Boards, Habits, …) on/off | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-D12 → `sp6.js:SP-D12` pass |  |
| SP-D13 | Data, sync & settings | Completion sound with rising pitch on consecutive completions | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-D13 → `ovr10b-sp.js:SP-D13` pass |  |
| SP-D14 | Data, sync & settings | Optional confirm dialog before deleting | docs/wiki/3.02-Settings-and-Preferences.md | Present | **Present** | SP-D14 → `ovr10b-sp.js:SP-D14` pass | Inline second click / second key press instead of SP's dialog. |
| SP-D15 | Data, sync & settings | Plugins: install and run third-party plugins | docs/wiki/2.21-Manage-Plugins.md | Present | **Present** | SP-D15 → `ovr10b-sp.js:SP-D15` pass |  |
| SP-D16 | Data, sync & settings | Local REST API / MCP for AI assistants | docs/wiki/2.23-Connect-an-AI-Assistant.md | Present | **Present** | SP-D16 → `ovr10c-sp.js:SP-D16` pass; `server-run.js:MCP` pass | Local MCP helper (stdio) over a backup file / sync folder / server REST; SP: local REST API + MCP plugin. |
| SP-D17 | Data, sync & settings | Phone bottom navigation bar | src/app/features/mobile | Present | **Present** | SP-D17 → `sp6.js:SP-D17` pass |  |
| SP-X01 | Planner & schedule | Scheduled list: one page with every task that has a date/time, past and future | docs/wiki/4.12-Scheduled-Tasks.md | Present | **Present** | SP-X01 → `sp7.js:SP-X01` pass | Trellis 'Planned' lists every dated task (not only timed ones) from Earlier to later. |
| SP-X02 | Selection & keyboard | Touch: swipe a task to reach its actions (menu / done) | docs/wiki/2.03-Add-Tasks.md | Present | **Present** | SP-X02 → `sp7.js:SP-X02` pass | Swipe left → Organize / Dates / Delete; swipe right → Complete / Focus (Mindwtr layout). |
| SP-X03 | Data, sync & settings | Desktop: global OS shortcut for quick add and a tray icon (SP tray shows the running timer) | docs/wiki/3.05-Web-App-vs-Desktop.md | Native — not testable here | **Native — not testable here** | no browser test (status by review) | Split out of SP-D15. desktop/src-tauri/src/lib.rs: global quick-capture shortcut + Quick capture window + tray menu (close-to-tray); the tray shows no timer. Tauri can't run here. |
| SP-X04 | Data, sync & settings | First-run tips and a quick tour of tasks, tracking, projects and Planner; re-openable from Help | docs/wiki/1.01-First-Steps.md | Present | **Present** | SP-X04 → `ovr10b-sp.js:SP-X04` pass | Auto-open on first run is suppressed under WebDriver; the test sets the app's W7U_TOUR_AUTO flag to allow it. |
| SP-X05 | Time tracking | Tracking presence across devices: other devices show 'Tracking on <device>'; starting elsewhere moves tracking there | SP tracking-presence feature (knowledge, round-5 notes) | Present | **Present** | SP-X05 → `bsrv.js:SP-X05` pass |  |
| SP-X06 | Time tracking | Time tracked while sync is on is kept in full and reaches the other devices | docs/wiki/4.14-How-Time-Is-Logged.md | Present | **Present** | SP-X06 → `bsrv.js:SP-X06` pass |  |
| SP-X07 | Data, sync & settings | SP layout: narrow side nav, task rows with a play button, details in a side panel beside the list | SP app layout (knowledge-based) | Present | **Present** | SP-X07 → `ovr10b-sp.js:SP-X07` pass | At 400 px the panel covers the list (as SP mobile). |

## Changed vs previous report

| Row | R9 | Round 10 | Reason |
|---|---|---|---|
| SP-T11 | Different by design | **Present** | The new Inbox mode (Settings → General → Inbox works as: a project) gives a real, synced Inbox project that receives uncategorised quick-add tasks and opens from #inbox — SP's model, opt-in (`ovr10d.js:SP-T11`). |
| SP-R04 | Present | **Partial** | The builders' path (Task → Repeat mode → by date) is broken: the menu throws `MODES is not defined` and nothing changes. The by-date behaviour itself works when reached through Settings → default repeat mode (new repeats only) (`ovr10b-sp.js:SP-R04`). |
| SP-FD08 | N/A (web) | **Missing** | Re-scored from N/A (web): a plain web page or installed PWA can ask before closing (beforeunload), and the desktop app could prompt on close; Trellis does neither (`ovr10d.js:SP-FD08`). It stays impossible only inside the claude.ai artifact. |

Rows added/removed: none. The checklist was re-checked against SP's feature areas (capture/short syntax, Today/Planner/Schedule, tasks/projects/tags, subtasks, repeats, time tracking, idle/breaks, focus, reminders, finish day/metrics, worklog, boards/habits, keys, data/sync/integrations/plug-ins, layout); no personal-use feature was found missing from it.

## N/A and Native rows — PWA possibility

- SP-I08 (N/A (web)): Lock screen / fullscreen break enforcement. PWA: partial (Fullscreen API after a user gesture can cover the screen; no OS lock-screen and no forced window above other apps)
- SP-FD08 (Missing): Warn before closing the app without finishing the day. PWA: partial (beforeunload shows the browser's generic 'Leave site?' prompt in a tab or installed PWA; custom text impossible)
- SP-X03 (Native — not testable here): Desktop: global OS shortcut for quick add and a tray icon (SP tray shows the running timer). PWA: partial (manifest shortcuts and the Badging API, e.g. a badge while tracking; no global hotkey and no tray)

## Other checks

- **First use without `Lazy.loadAll`** (`firstuse.js` → `out/firstuse-layout.json`): 21 lazily loaded pages/dialogs opened cold (Planner, Worklog, Finish day, Boards, Habits, Progress, Summary, Focus, Calendar, Trash, Tags, Settings → Time/Data/Sync/Keyboard/Quick add, project Gantt/Kanban/Table, New saved filter): all rendered, no "didn't load" toast, 0 page errors. The round-2/3 row suites were also first run with no preloading (`out/base-*.log`, an older harness whose preload silently did nothing): everything that failed there was either a deliberate round-2 "gap" check now superseded, or a test that called a lazy global directly (Importers), not a first-use failure.
- **400 px light/dark sweep** in the Trellis, Super Productivity-style and Vikunja-style looks (10 pages + the task panel each): no horizontal overflow, no page errors.
- **PWA build** (`node scripts/build-web.js pwa` in the copy → `trellis/dist/web-pwa`, served on http://localhost; `pwa-check.js` → `out/pwa-check.json`): service worker controls the page: true; reload while offline works: true; manifest has share_target true, protocol_handlers true, file_handlers false, launch_handler false, 2 shortcuts, display_override ["window-controls-overlay","standalone"]; web push lives in js/platform/web-push.js (imported by sw.js). Chromium here exposes Badging, File System Access, launchQueue, Periodic Background Sync and Window Controls Overlay APIs.

## Bugs

1. **High — Task → Repeat mode menu throws; an existing repeat can't be switched to 'in place' (Vikunja) or 'by date' (Super Productivity).** Steps: Open a repeating task's details → Repeat mode → choose 'Move this task's dates forward (Vikunja)' or 'Add each repeat on its date, done or not (Super Productivity)'. Expected: The task's recurrence.mode changes and the new behaviour applies. Actual: Nothing changes; the page throws `ReferenceError: MODES is not defined` (js/tasks/repeat-modes.js, ACT "w9d-rmode" uses an undeclared MODES). Only 'Keep a done copy' works. Workaround: Settings → Choose how Trellis works → default repeat mode, which applies to new repeats only. Rows: SP-R04, VK-D09. Test: `ovr10b-sp.js:SP-R04, ovr10-vk.js:VK-D09`.

## Prioritised gap list

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first.

| # | Gap | Rows | Effort | Build hint |
|---|---|---|---|---|
| 1 | Repeat mode menu crashes (can't switch an existing repeat to 'by date') | SP-R04 | S | Declare the mode list in js/tasks/repeat-modes.js (e.g. `const MODES = ["copy", "inPlace", "byDate"]`) and add a UI test that changes the select. |
| 2 | No warning when closing with the day unfinished | SP-FD08 | S | beforeunload prompt on the web/PWA when today has tracked time and Finish day wasn't saved; a close-requested hook in the Tauri app. |
| 3 | WebDAV and local-folder sync are apps-only; the web page has the Trellis server, Dropbox and OneDrive | SP-D04 | M | Allow WebDAV from the page for servers that send CORS headers (Nextcloud can), or proxy it through the sync server. |
| 4 | Dropbox/OneDrive, issue trackers, Unsplash and plug-in URL install verified only against local fakes | SP-D04, SP-D07, SP-D15 | S | One manual run against each real service. |
| 5 | Focus-sound controls only appear when a task is in focus or a timer runs | SP-F07 | S | Show the sound card on the Focus page always (SP plays sounds in focus mode regardless). |
| 6 | Desktop tray shows no running timer | SP-X03 | S | Tauri: put the tracked task and elapsed time in the tray tooltip/menu. |
| 7 | Inbox-as-project is opt-in (default: GTD status) | SP-T11 | S | Offer the project mode when the SP preset/look is chosen. |
| 8 | Trashed tasks are not findable in search (Trash page instead) | SP-A22 | S | Append trashed matches to search results with a Restore button. |
| 9 | Shared text always parsed with quick-add syntax | SP-C23 | S | Add a 'store shared text literally' switch. |
| 10 | Two-tier archive synced as operations | SP-W08 | L | By design; only matters for very large histories. |
