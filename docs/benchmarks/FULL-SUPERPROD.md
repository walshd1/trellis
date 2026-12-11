Super Productivity: Coverage 99.5% (incl. partial 99.5%), rows 209, Present 206, Partial 0, Missing 0, Different 1, N/A 1, Native 1; new bugs 0

# Trellis vs Super Productivity: full benchmark, Round 11

| | |
|---|---|
| Tool | Super Productivity |
| Source basis | docs (SP wiki pages as cited per row in the round-10 checklist) + product knowledge; outside network blocked, no live docs read this round |
| Date | 2026-12-03 (browser clock pinned to Mon 2026-11-16 10:00 UTC unless a test needs the real clock; locale en-US, timezone UTC) |
| Trellis commit | **e00e7ca3** (branch feat/sync-and-native), frozen copy `fullbench11/a11-c/tree` (`git archive e00e7ca3` + app/vendor + node_modules link); PWA built from it with `node scripts/build-web.js pwa` |
| Auditor | A11-C, independent; round-10 report used only as the starting checklist |
| Tests | Single runner `run-all.sh` → `tests/h.js` (Playwright Chromium harness) over `tests/sp-*.js`, `tests/of-*.js`, `tests/pwa.js`, plus `tests/srv.js` (node, real `server/src/server.js` child process with local fake APIs). Results: `results.json` (test id → pass/fail + message). |

**Method.** Every row was re-tested on the frozen copy, round-10 Missing and Partial rows first (SP-FD08, SP-R04), then the Different / N/A / Native rows, then all others. Desktop runs are 1280×860; layout rows also run at 400×860 in dark mode (SP-X07b, SP-D17). Any page error fails a test. Sync rows (SP-D04, SP-D05, SP-X05, SP-X06) load the app from the real sync server over http with two browser contexts as two devices. N/A and Native rows were re-checked against the PWA build served over http://localhost with the service worker on (tests/pwa.js). Tests run for this report: 220 (220 pass).

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 10 (19884b22), as reported | 209 | 202 | 1 | 1 | 3 | 1 | 1 | 207 | 97.6% | 97.8% |
| **Round 11 (e00e7ca3)** | 209 | 206 | 0 | 0 | 1 | 1 | 1 | 207 | **99.5%** | **99.5%** |

Coverage = Present ÷ (rows − N/A − Native) = 206 ÷ 207. Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator = (206 + 0.5 × 0) ÷ 207.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture & short syntax | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Today & daily planning | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Planner & schedule | 13 | 13 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Task attributes | 30 | 30 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Subtasks | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Repeating tasks | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Time tracking | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Idle & breaks | 10 | 9 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Focus mode | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Finish day & metrics | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Worklog & history | 8 | 7 | 0 | 0 | 1 | 0 | 0 | 87.5% | 87.5% |
| Boards & habits | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Selection & keyboard | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Data, sync & settings | 20 | 19 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |

## Checklist completeness

Re-checked against SP's personal-use features (capture and short syntax, today / planner, task attributes, subtasks, repeats, time tracking, idle and breaks, focus mode, reminders, finish day and metrics, worklog, boards and habits, keyboard and selection, data / sync / settings, desktop extras). No missing feature found; no rows added or removed (209 rows, same ids as round 10). Helper tests with a suffix (SP-C10b, SP-T02b, SP-X07b, SP-D07b, SP-D17w) are extra evidence for their row, not extra rows.

## Full table

Evidence: test id → `file:test id` result. Unless stated, Chromium on `tree/app/index.html` over file://, local mode, 1280×860.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|
| SP-C01 | Capture & short syntax | Shift+A opens the add-task bar from any view | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-C01 → `tests/sp-c.js:SP-C01` pass | Needs Settings → Keyboard → Super Productivity preset (Standard preset uses a/o/q). |
| SP-C02 | Capture & short syntax | #tag adds/creates a tag; space required before # | docs/wiki/3.04-Short-Syntax.md | Present | SP-C02 → `tests/sp-c.js:SP-C02` pass |  |
| SP-C03 | Capture & short syntax | +Project prefix match (>=3 chars, spaces ignored, shortest title wins) | docs/wiki/3.04-Short-Syntax.md | Present | SP-C03 → `tests/sp-c.js:SP-C03` pass |  |
| SP-C04 | Capture & short syntax | Estimate tokens 10m, 1h 30m, t1.5h | docs/wiki/3.04-Short-Syntax.md | Present | SP-C04 → `tests/sp-c.js:SP-C04` pass |  |
| SP-C05 | Capture & short syntax | Spent/estimate split 1h/2h and spent-only 30m/ | docs/wiki/3.04-Short-Syntax.md | Present | SP-C05 → `tests/sp-c.js:SP-C05` pass |  |
| SP-C06 | Capture & short syntax | @date/time (@tomorrow 4pm, @friday, @4pm, @2030-10-12T13:37) sets the planned date | docs/wiki/3.04-Short-Syntax.md | Present | SP-C06 → `tests/sp-c.js:SP-C06` pass |  |
| SP-C07 | Capture & short syntax | @09h / @14h30 clock form = next occurrence of that time; @25h stays in title | docs/wiki/3.04-Short-Syntax.md | Present | SP-C07 → `tests/sp-c.js:SP-C07` pass |  |
| SP-C08 | Capture & short syntax | @<n><weekday> nth occurrence, noon rule on the same weekday | docs/wiki/3.04-Short-Syntax.md | Present | SP-C08 → `tests/sp-c.js:SP-C08` pass |  |
| SP-C09 | Capture & short syntax | @every/@daily recurrence phrases (weekday name, 15th, weekday, 2 weeks, daily 6am) | docs/wiki/3.04-Short-Syntax.md | Present | SP-C09 → `tests/sp-c.js:SP-C09` pass |  |
| SP-C10 | Capture & short syntax | Past time pushes first repeat a full period ahead; @every weekday never starts on a weekend | docs/wiki/3.04-Short-Syntax.md | Present | SP-C10 → `tests/sp-c.js:SP-C10` pass; SP-C10b → `tests/sp-c.js:SP-C10b` pass |  |
| SP-C11 | Capture & short syntax | !deadline syntax sets a deadline separate from the @ planned date (opt-in) | docs/wiki/3.04-Short-Syntax.md | Present | SP-C11 → `tests/sp-c.js:SP-C11` pass | Always on in SP mode (SP: off by default, opt-in). |
| SP-C12 | Capture & short syntax | p1/p2/p3 whole-word lowercase priority, last wins; P1/p4/p10 stay | docs/wiki/3.04-Short-Syntax.md | Present | SP-C12 → `tests/sp-c.js:SP-C12` pass |  |
| SP-C13 | Capture & short syntax | Email addresses are not parsed as dates/syntax | docs/wiki/3.04-Short-Syntax.md | Present | SP-C13 → `tests/sp-c.js:SP-C13` pass |  |
| SP-C14 | Capture & short syntax | Malformed tokens (Task#urgent, Task+Project) left alone | docs/wiki/3.04-Short-Syntax.md | Present | SP-C14 → `tests/sp-c.js:SP-C14` pass |  |
| SP-C15 | Capture & short syntax | Settings switch individual syntax forms (tag/project/due/deadline/priority) on or off | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-C15 → `tests/sp-c.js:SP-C15` pass | Settings → Quick add → per-kind short-syntax switches; a switched-off kind stays in the title. |
| SP-C16 | Capture & short syntax | Detected tokens highlighted inline in the input while typing | docs/wiki/3.04-Short-Syntax.md | Present | SP-C16 → `tests/sp-c.js:SP-C16` pass | Recognised tokens highlighted inside the add bar (overlay marks by kind). |
| SP-C17 | Capture & short syntax | Add-bar autocomplete for tags, projects and dates | docs/wiki/3.04-Short-Syntax.md | Present | SP-C17 → `tests/sp-c.js:SP-C17` pass |  |
| SP-C18 | Capture & short syntax | Toggle adds the new task at the top or bottom of the list | docs/wiki/3.04-Short-Syntax.md | Present | SP-C18 → `tests/sp-c.js:SP-C18` pass | Add-bar toggle (Alt+3 / Ctrl+3) and a setting; 'off' means the list's own order (bottom for default-sorted lists). |
| SP-C19 | Capture & short syntax | Ctrl+1..9 in add bar open project/schedule/tags/estimate/repeat/deadline pickers | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-C19 → `tests/sp-c.js:SP-C19` pass | Alt+1…9 (Ctrl+1…9 also bound but browsers may keep Ctrl+digits): search, note, top, project, plan, tags, estimate, repeat, deadline pickers. |
| SP-C20 | Capture & short syntax | Add-bar note field (Ctrl+Enter) to capture notes with the task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-C20 → `tests/sp-c.js:SP-C20` pass | Note field via Alt+2/Ctrl+2; Ctrl+Enter in the note adds the task. Ctrl+Enter in the title input does not reveal the note field (SP does). |
| SP-C21 | Capture & short syntax | Add bar search mode adds an existing task/issue to the current context | docs/wiki/2.03-Add-Tasks.md | Present | SP-C21 → `tests/sp-c.js:SP-C21` pass | Search mode adds an existing task to the current list (project, My Day …); issue-provider search is covered by SP-D07. |
| SP-C22 | Capture & short syntax | Adding inside a project / tag / Today assigns that context | docs/wiki/2.03-Add-Tasks.md | Present | SP-C22 → `tests/sp-c.js:SP-C22` pass |  |
| SP-C23 | Capture & short syntax | Share-sheet / URL-scheme titles stored literally (no syntax) | docs/wiki/3.04-Short-Syntax.md | Present | SP-C23 → `tests/sp-c.js:SP-C23` pass | New switch (shareLiteral): shared text / URL-scheme titles stored literally as SP does; the Trellis default still parses them. |
| SP-C24 | Capture & short syntax | Editing a title re-parses short syntax (priority/tags/date) | docs/wiki/3.04-Short-Syntax.md | Present | SP-C24 → `tests/sp-c.js:SP-C24` pass |  |
| SP-T01 | Today & daily planning | Today lists tasks planned/due today plus tasks added to Today | docs/wiki/4.01-The-Today-View.md | Present | SP-T01 → `tests/sp-t.js:SP-T01` pass |  |
| SP-T02 | Today & daily planning | Start-of-next-day setting moves the day boundary past midnight (Today and tracking use the logical day) | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-T02 → `tests/sp-t.js:SP-T02` pass; SP-T02b → `tests/sp-t.js:SP-T02b` pass |  |
| SP-T03 | Today & daily planning | Manual order of Today's list (drag / move keys) is saved | docs/wiki/4.01-The-Today-View.md | Present | SP-T03 → `tests/sp-t.js:SP-T03` pass | Saved via the move keys (Ctrl+Shift/Alt+↑↓); dragging inside My Day does not reorder. |
| SP-T04 | Today & daily planning | Tasks timed later today are separated into a 'Later today' section | docs/wiki/4.01-The-Today-View.md | Present | SP-T04 → `tests/sp-t.js:SP-T04` pass |  |
| SP-T05 | Today & daily planning | Unfinished tasks from previous days offered for today (add one / add all) | docs/wiki/4.01-The-Today-View.md | Present | SP-T05 → `tests/sp-t.js:SP-T05` pass |  |
| SP-T06 | Today & daily planning | Offer to pull tomorrow's planned tasks into today | src/app/features/add-tasks-for-tomorrow | Present | SP-T06 → `tests/sp-t.js:SP-T06` pass |  |
| SP-T07 | Today & daily planning | Shift+T adds the focused task to Today | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-T07 → `tests/sp-t.js:SP-T07` pass | Super Productivity key preset only. |
| SP-T08 | Today & daily planning | One-click Today / Tomorrow / Next week schedule buttons | docs/wiki/2.05-Manage-Scheduled-Tasks.md | Present | SP-T08 → `tests/sp-t.js:SP-T08` pass |  |
| SP-T09 | Today & daily planning | Starting time tracking adds the task to Today | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-T09 → `tests/sp-t.js:SP-T09` pass |  |
| SP-T10 | Today & daily planning | Today header shows time worked today and estimate remaining | docs/wiki/4.01-The-Today-View.md | Present | SP-T10 → `tests/sp-t.js:SP-T10` pass |  |
| SP-T11 | Today & daily planning | Inbox project is the default home of uncategorised tasks | docs/wiki/4.02-Inbox-View.md | Present | SP-T11 → `tests/sp-t.js:SP-T11` pass | Opt-in: Settings → General → Inbox works as: a project (default: GTD status). Then a real synced Inbox project holds uncategorised tasks (SP: always a project). |
| SP-T12 | Today & daily planning | Setting chooses the default project for new tasks | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-T12 → `tests/sp-t.js:SP-T12` pass |  |
| SP-P01 | Planner & schedule | Planner board: rolling multi-day columns of planned tasks, drag between days | docs/wiki/4.03-Planner-View.md | Present | SP-P01 → `tests/sp-p.js:SP-P01` pass | Planner: Unplanned tray + day columns with paging and per-day capacity; drag between days. |
| SP-P02 | Planner & schedule | Planner capacity: planned workload vs available work hours with % | docs/wiki/4.03-Planner-View.md | Present | SP-P02 → `tests/sp-p.js:SP-P02` pass |  |
| SP-P03 | Planner & schedule | Future instances of repeating tasks projected on their days | docs/wiki/4.03-Planner-View.md | Present | SP-P03 → `tests/sp-p.js:SP-P03` pass | Needs the 'show future repeats' setting. |
| SP-P04 | Planner & schedule | Timed task running past midnight continues on the next day | docs/wiki/4.04-Schedule-View.md | Present | SP-P04 → `tests/sp-p.js:SP-P04` pass |  |
| SP-P05 | Planner & schedule | Schedule flows untimed tasks around fixed events within work hours using estimates | docs/wiki/4.04-Schedule-View.md | Present | SP-P05 → `tests/sp-p.js:SP-P05` pass |  |
| SP-P06 | Planner & schedule | Work start/end and lunch break block the schedule | docs/wiki/4.04-Schedule-View.md | Present | SP-P06 → `tests/sp-p.js:SP-P06` pass |  |
| SP-P07 | Planner & schedule | Day header warns when planned work exceeds available time | docs/wiki/4.03-Planner-View.md | Present | SP-P07 → `tests/sp-p.js:SP-P07` pass |  |
| SP-P08 | Planner & schedule | Tasks-without-time tray with free-time line; drag from tray to timeline | docs/wiki/4.04-Schedule-View.md | Present | SP-P08 → `tests/sp-p.js:SP-P08` pass | Planner tray shows 'Free time left today'; Calendar Day Plan panel shows free time; drag onto timeline (SP-P09). |
| SP-P09 | Planner & schedule | Drag a task onto the timeline to give it a time | docs/wiki/4.04-Schedule-View.md | Present | SP-P09 → `tests/sp-p.js:SP-P09` pass |  |
| SP-P10 | Planner & schedule | Deadline marker flags the day a task's deadline falls on | docs/wiki/4.03-Planner-View.md | Present | SP-P10 → `tests/sp-p.js:SP-P10` pass |  |
| SP-P11 | Planner & schedule | External calendar (iCal) events shown and block time | docs/wiki/4.03-Planner-View.md | Present | SP-P11 → `tests/sp-p.js:SP-P11` pass | iCal URL feed served by a local fake with CORS (browser); the no-CORS fallback through the sync server is server-run.js:ICSFETCH. |
| SP-P12 | Planner & schedule | Planner keyboard: arrows between cards, Ctrl+Shift+Left/Right moves a card a day | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-P12 → `tests/sp-p.js:SP-P12` pass | Planner keys: J/arrows between cards and columns; Ctrl+Shift+←/→ moves the card a day. |
| SP-A01 | Task attributes | Enter on the focused task edits its title | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A01 → `tests/sp-a.js:SP-A01` pass | SP key preset (Standard preset uses F2). |
| SP-A02 | Task attributes | Markdown task notes rendered | docs/wiki/4.10-Task-Notes.md | Present | SP-A02 → `tests/sp-a.js:SP-A02` pass |  |
| SP-A03 | Task attributes | Configurable default notes template for new tasks | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-A03 → `tests/sp-a.js:SP-A03` pass |  |
| SP-A04 | Task attributes | Markdown checklist in notes shows x/y progress; check all / clear completed | src/app/features/markdown-checklist | Present | SP-A04 → `tests/sp-a.js:SP-A04` pass |  |
| SP-A05 | Task attributes | Priority High/Medium/Low from context menu or bulk; icon on row | docs/wiki/4.09-Task-Attributes.md | Present | SP-A05 → `tests/sp-a.js:SP-A05` pass |  |
| SP-A06 | Task attributes | Priority icon preset (chevrons / numbers) | default-global-config.const.ts priorityIconPreset | Present | SP-A06 → `tests/sp-a.js:SP-A06` pass | Label styles (P1–P4 / Low–Urgent / 1–5) rather than icon shapes. |
| SP-A07 | Task attributes | Attach files or links to a task (L) | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A07 → `tests/sp-a.js:SP-A07` pass |  |
| SP-A08 | Task attributes | Project bookmarks bar (links, files, commands) | docs/wiki/4.06-Project-View.md | Present | SP-A08 → `tests/sp-a.js:SP-A08` pass | Links on every build; file/command bookmarks only in the desktop app (checked with a fake Tauri bridge). |
| SP-A09 | Task attributes | Project notes | docs/wiki/4.06-Project-View.md | Present | SP-A09 → `tests/sp-a.js:SP-A09` pass | One notes field per project, not a list of notes. |
| SP-A10 | Task attributes | Project colour / theme | docs/wiki/4.06-Project-View.md | Present | SP-A10 → `tests/sp-a.js:SP-A10` pass |  |
| SP-A11 | Task attributes | Tags with colours | docs/wiki/4.07-Tag-View.md | Present | SP-A11 → `tests/sp-a.js:SP-A11` pass |  |
| SP-A12 | Task attributes | Open a tag to see its tasks across projects (with project badge) | docs/wiki/4.07-Tag-View.md | Present | SP-A12 → `tests/sp-a.js:SP-A12` pass | Tag link opens a search result list (tag:x), not a dedicated tag page with its own settings. |
| SP-A13 | Task attributes | Filter by tags: any (OR), all (AND), no tags | docs/wiki/4.07-Tag-View.md | Present | SP-A13 → `tests/sp-a.js:SP-A13` pass | Through search/saved-filter syntax, not a tag-chip picker. |
| SP-A14 | Task attributes | Project folders in the sidebar | docs/wiki/4.06-Project-View.md | Present | SP-A14 → `tests/sp-a.js:SP-A14` pass | Folders are areas (a project belongs to one area via its Area field); drag into folder not tested. |
| SP-A15 | Task attributes | Hide a single project from the sidebar without archiving | docs/wiki/4.06-Project-View.md | Present | SP-A15 → `tests/sp-a.js:SP-A15` pass |  |
| SP-A16 | Task attributes | Complete project: choose what happens to open tasks, then summary/celebration | docs/wiki/4.06-Project-View.md | Present | SP-A16 → `tests/sp-a.js:SP-A16` pass | SP archives the project; Trellis completes it (archived status) with a summary and Reactivate. |
| SP-A17 | Task attributes | Project backlog: separate list, B toggles view, Shift+B moves task; hidden from Today | docs/wiki/4.06-Project-View.md | Present | SP-A17 → `tests/sp-a.js:SP-A17` pass |  |
| SP-A18 | Task attributes | E opens move-to-project for the focused task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A18 → `tests/sp-a.js:SP-A18` pass |  |
| SP-A19 | Task attributes | Drag a task onto a sidebar project to move it | docs/wiki/4.06-Project-View.md | Present | SP-A19 → `tests/sp-a.js:SP-A19` pass |  |
| SP-A20 | Task attributes | Ctrl+D duplicates the task with its subtasks | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A20 → `tests/sp-a.js:SP-A20` pass |  |
| SP-A21 | Task attributes | Delete (Backspace) shows an Undo snack | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A21 → `tests/sp-a.js:SP-A21` pass |  |
| SP-A22 | Task attributes | Recently deleted tasks (30 days) findable in search and restorable | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A22 → `tests/sp-a.js:SP-A22` pass | New switch (searchTrash): trashed matches appear in search with Restore, as in SP; the Trash page remains. |
| SP-A23 | Task attributes | Ctrl+C copies the task and subtasks as a markdown checklist | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A23 → `tests/sp-a.js:SP-A23` pass | SP preset only. |
| SP-A24 | Task attributes | Q opens the task context menu | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A24 → `tests/sp-a.js:SP-A24` pass | SP preset (Standard: Shift+F10). |
| SP-A25 | Task attributes | I / ArrowRight toggles the task detail panel | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A25 → `tests/sp-a.js:SP-A25` pass | I in SP preset; ArrowRight not mapped (Enter opens). |
| SP-A26 | Task attributes | Reminder relative to a timed due: at start / 5 / 10 / 15 / 30 min / 1 h before | docs/wiki/2.05-Manage-Scheduled-Tasks.md | Present | SP-A26 → `tests/sp-a.js:SP-A26` pass | Chips for 5/15/30/60 min; 10 min and 'at start' via custom offset or the default-reminder setting. |
| SP-A27 | Task attributes | Global default reminder for timed tasks | default-global-config.const.ts defaultTaskRemindOption | Present | SP-A27 → `tests/sp-a.js:SP-A27` pass |  |
| SP-A28 | Task attributes | U unschedules (removes plan date/time) with Undo | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-A28 → `tests/sp-a.js:SP-A28` pass |  |
| SP-A29 | Task attributes | Project sections group tasks inside a project | docs/wiki/4.06-Project-View.md | Present | SP-A29 → `tests/sp-a.js:SP-A29` pass |  |
| SP-A30 | Task attributes | Drag several selected tasks together onto a project | docs/wiki/4.06-Project-View.md | Present | SP-A30 → `tests/sp-a.js:SP-A30` pass |  |
| SP-S01 | Subtasks | Subtasks are real tasks (own status/time) shown nested under the parent | docs/wiki/4.11-Subtasks.md | Present | SP-S01 → `tests/sp-s.js:SP-S01` pass |  |
| SP-S02 | Subtasks | A adds a subtask to the focused task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-S02 → `tests/sp-s.js:SP-S02` pass | SP preset; opens a small dialog rather than an inline row. |
| SP-S03 | Subtasks | Expand/collapse subtasks and hide done subtasks | docs/wiki/2.04-Manage-Subtasks.md | Present | SP-S03 → `tests/sp-s.js:SP-S03` pass |  |
| SP-S04 | Subtasks | Reorder subtasks within the parent (Ctrl+Shift+Arrows / drag) | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-S04 → `tests/sp-s.js:SP-S04` pass | Keys only (no drag reorder inside the parent). |
| SP-S05 | Subtasks | Convert a subtask into a main task | docs/wiki/2.04-Manage-Subtasks.md | Present | SP-S05 → `tests/sp-s.js:SP-S05` pass |  |
| SP-S06 | Subtasks | Parent shows the sum of its subtasks' time; estimates aggregate | docs/wiki/4.11-Subtasks.md | Present | SP-S06 → `tests/sp-s.js:SP-S06` pass | Sum shown as a separate Σ chip next to the parent's own estimate. |
| SP-S07 | Subtasks | Starting a parent starts its first open subtask | docs/wiki/4.11-Subtasks.md | Present | SP-S07 → `tests/sp-s.js:SP-S07` pass |  |
| SP-S08 | Subtasks | Deleting a parent deletes its subtasks | docs/wiki/2.04-Manage-Subtasks.md | Present | SP-S08 → `tests/sp-s.js:SP-S08` pass | Asks via toast ('Trash subtasks too') instead of always cascading. |
| SP-S09 | Subtasks | Option: mark the parent done when all subtasks are done | docs/wiki/4.11-Subtasks.md | Present | SP-S09 → `tests/sp-s.js:SP-S09` pass |  |
| SP-S10 | Subtasks | Moving a parent to another project moves its subtasks | docs/wiki/4.06-Project-View.md | Present | SP-S10 → `tests/sp-s.js:SP-S10` pass |  |
| SP-R01 | Repeating tasks | Repeat config: daily/weekly(weekdays)/monthly/yearly with interval | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R01 → `tests/sp-r.js:SP-R01` pass |  |
| SP-R02 | Repeating tasks | Instances get the configured start time and reminder | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R02 → `tests/sp-r.js:SP-R02` pass |  |
| SP-R03 | Repeating tasks | Repeat ends on a date | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R03 → `tests/sp-r.js:SP-R03` pass |  |
| SP-R04 | Repeating tasks | Instances are created by date whether or not the previous one is done | docs/wiki/4.13-Repeating-Tasks.md | Present | SP-R04 → `tests/sp-r.js:SP-R04` pass | Round-10 High bug fixed: Task → Repeat mode → By date / In place now switches an existing series without errors. |
| SP-R05 | Repeating tasks | If you fall behind: only keep the latest occurrence | docs/wiki/4.13-Repeating-Tasks.md | Present | SP-R05 → `tests/sp-r.js:SP-R05` pass |  |
| SP-R06 | Repeating tasks | If you fall behind: keep every missed occurrence as its own task | docs/wiki/4.13-Repeating-Tasks.md | Present | SP-R06 → `tests/sp-r.js:SP-R06` pass |  |
| SP-R07 | Repeating tasks | Wait until the current one is done before the next appears | docs/wiki/4.13-Repeating-Tasks.md | Present | SP-R07 → `tests/sp-r.js:SP-R07` pass |  |
| SP-R08 | Repeating tasks | Skip a single (future) date of the series | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R08 → `tests/sp-r.js:SP-R08` pass | From the details panel's list of coming dates (not from calendar ghost rows). |
| SP-R09 | Repeating tasks | Make one occurrence a separate (one-off) task | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R09 → `tests/sp-r.js:SP-R09` pass |  |
| SP-R10 | Repeating tasks | Pause a repeat (no new copies) and resume | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R10 → `tests/sp-r.js:SP-R10` pass |  |
| SP-R11 | Repeating tasks | Repeat config sets tags/priority/estimate of new copies | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R11 → `tests/sp-r.js:SP-R11` pass |  |
| SP-R12 | Repeating tasks | New instance recreates subtasks of the latest instance | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R12 → `tests/sp-r.js:SP-R12` pass | Opt-in per series ('Recreate subtasks on each new copy'). |
| SP-R13 | Repeating tasks | Remove the repeat config | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R13 → `tests/sp-r.js:SP-R13` pass |  |
| SP-R14 | Repeating tasks | Overview panel of all recurring tasks | docs/wiki/2.06-Manage-Repeating-Tasks.md | Present | SP-R14 → `tests/sp-r.js:SP-R14` pass |  |
| SP-R15 | Repeating tasks | New instance starts with zero time spent | docs/wiki/4.13-Repeating-Tasks.md | Present | SP-R15 → `tests/sp-r.js:SP-R15` pass |  |
| SP-TT01 | Time tracking | Start/stop tracking one task at a time (play button and Y) | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-TT01 → `tests/sp-tt.js:SP-TT01` pass | Row play button and Y start plain tracking; a Pomodoro with tracking is the opt-in 'Start a focus session whenever tracking starts' (SP-F06). |
| SP-TT02 | Time tracking | Time stored per calendar day | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-TT02 → `tests/sp-tt.js:SP-TT02` pass |  |
| SP-TT03 | Time tracking | Row shows the running time live | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-TT03 → `tests/sp-tt.js:SP-TT03` pass |  |
| SP-TT04 | Time tracking | Tab title shows timer and current task | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-TT04 → `tests/sp-tt.js:SP-TT04` pass |  |
| SP-TT05 | Time tracking | Marking the tracked task done keeps the timer running (option) | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-TT05 → `tests/sp-tt.js:SP-TT05` pass |  |
| SP-TT06 | Time tracking | Optionally start the next task when the current one is done | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-TT06 → `tests/sp-tt.js:SP-TT06` pass |  |
| SP-TT07 | Time tracking | T opens a dialog to edit estimate and today's time | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-TT07 → `tests/sp-tt.js:SP-TT07` pass |  |
| SP-TT08 | Time tracking | Add / edit / delete time on other days | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-TT08 → `tests/sp-tt.js:SP-TT08` pass |  |
| SP-TT09 | Time tracking | Duration strings: 1h 30m, 90m, 1.5h, 1:30, bare numbers | docs/wiki/4.08-Time-Estimates.md | Present | SP-TT09 → `tests/sp-tt.js:SP-TT09` pass |  |
| SP-TT10 | Time tracking | Notification when time spent exceeds the estimate | docs/wiki/4.08-Time-Estimates.md | Present | SP-TT10 → `tests/sp-tt.js:SP-TT10` pass |  |
| SP-TT11 | Time tracking | Task shows spent vs estimate (2h / 3h) | docs/wiki/4.08-Time-Estimates.md | Present | SP-TT11 → `tests/sp-tt.js:SP-TT11` pass |  |
| SP-TT12 | Time tracking | Default estimate for new tasks and subtasks | default-global-config.const.ts | Present | SP-TT12 → `tests/sp-tt.js:SP-TT12` pass |  |
| SP-TT13 | Time tracking | Tracking reminder when no task is tracked for N minutes | src/app/features/tracking-reminder | Present | SP-TT13 → `tests/sp-tt.js:SP-TT13` pass | Toast + system notification; repeats every N minutes while nothing is tracked. |
| SP-TT14 | Time tracking | Turn the time tracking feature off | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-TT14 → `tests/sp-tt.js:SP-TT14` pass |  |
| SP-TT15 | Time tracking | Domina mode: periodically speaks the current task | default-global-config.const.ts dominaMode | Present | SP-TT15 → `tests/sp-tt.js:SP-TT15` pass | Domina mode: speaks configured text with ${title} every N minutes while tracking. |
| SP-I01 | Idle & breaks | After N minutes without activity while tracking, ask how to count the time | docs/wiki/4.17-Idle-Time.md | Present | SP-I01 → `tests/sp-tt.js:SP-I01` pass | Web: page activity only (no OS-level idle time). |
| SP-I02 | Idle & breaks | Idle choices: task / break / split / don't track | docs/wiki/4.17-Idle-Time.md | Present | SP-I02 → `tests/sp-tt.js:SP-I02` pass |  |
| SP-I03 | Idle & breaks | Book idle time to a different task | docs/wiki/4.17-Idle-Time.md | Present | SP-I03 → `tests/sp-tt.js:SP-I03` pass |  |
| SP-I04 | Idle & breaks | No idle prompt during focus sessions; idle only while tracking | docs/wiki/4.17-Idle-Time.md | Present | SP-I04 → `tests/sp-tt.js:SP-I04` pass |  |
| SP-I05 | Idle & breaks | Break reminder after N minutes of work without a break | docs/wiki/4.16-Break-Reminders.md | Present | SP-I05 → `tests/sp-tt.js:SP-I05` pass |  |
| SP-I06 | Idle & breaks | Break reminder: Snooze 15 min / Already did (credits a break) | docs/wiki/4.16-Break-Reminders.md | Present | SP-I06 → `tests/sp-tt.js:SP-I06` pass |  |
| SP-I07 | Idle & breaks | Break counter resets after 10 min without tracking | docs/wiki/4.16-Break-Reminders.md | Present | SP-I07 → `tests/sp-tt.js:SP-I07` pass |  |
| SP-I08 | Idle & breaks | Lock screen / fullscreen break enforcement | docs/wiki/4.16-Break-Reminders.md | **N/A (web)** | no browser test (status by review) | A page can't force fullscreen or lock the screen (needs a user gesture); the PWA wave adds nothing here and no native code does it. |
| SP-I09 | Idle & breaks | Custom break message and motivational images | docs/wiki/4.16-Break-Reminders.md | Present | SP-I09 → `tests/sp-tt.js:SP-I09` pass |  |
| SP-I10 | Idle & breaks | Optional break reminder sound | docs/wiki/4.16-Break-Reminders.md | Present | SP-I10 → `tests/sp-tt.js:SP-I10` pass |  |
| SP-F01 | Focus mode | Pomodoro with work/break/long break cycles and automatic breaks | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F01 → `tests/sp-tt.js:SP-F01` pass |  |
| SP-F02 | Focus mode | Pomodoro overtime keeps counting past the session end | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F02 → `tests/sp-tt.js:SP-F02` pass |  |
| SP-F03 | Focus mode | Flowtime counts up; optional ratio break | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F03 → `tests/sp-tt.js:SP-F03` pass |  |
| SP-F04 | Focus mode | Countdown with a chosen length; remembers the last duration | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F04 → `tests/sp-tt.js:SP-F04` pass |  |
| SP-F05 | Focus mode | Starting focus tracks the linked task; break pauses tracking | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F05 → `tests/sp-tt.js:SP-F05` pass |  |
| SP-F06 | Focus mode | Option: start a focus session when tracking starts | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F06 → `tests/sp-tt.js:SP-F06` pass |  |
| SP-F07 | Focus mode | Ticking / ambient focus sounds | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F07 → `tests/sp-tt.js:SP-F07` pass | Focus page: ticking / ambient sounds (WebAudio), volume, play during sessions or Play now. |
| SP-F08 | Focus mode | Completed sessions logged per day (metrics) | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F08 → `tests/sp-tt.js:SP-F08` pass |  |
| SP-F09 | Focus mode | Sound + notification when a session ends | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F09 → `tests/sp-tt.js:SP-F09` pass |  |
| SP-F10 | Focus mode | Task notes visible/editable in the focus overlay | docs/wiki/4.15-Timers-and-Focus-Mode.md | Present | SP-F10 → `tests/sp-tt.js:SP-F10` pass | Focus page shows linked task notes in an editable box that saves to the task. |
| SP-F11 | Focus mode | F enters focus mode | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-F11 → `tests/sp-tt.js:SP-F11` pass | SP key preset. |
| SP-F12 | Focus mode | Banner counts down N minutes before a timed task starts | src/app/features/schedule | Present | SP-F12 → `tests/sp-tt.js:SP-F12` pass |  |
| SP-RM01 | Reminders | Reminder card: start tracking, add to Today, move to tomorrow | src/app/features/reminder | Present | SP-RM01 → `tests/sp-tt.js:SP-RM01` pass |  |
| SP-RM02 | Reminders | Snooze a reminder | src/app/features/reminder | Present | SP-RM02 → `tests/sp-tt.js:SP-RM02` pass |  |
| SP-RM03 | Reminders | Global switch disables all reminders | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-RM03 → `tests/sp-tt.js:SP-RM03` pass |  |
| SP-RM04 | Reminders | Daily notification at a set hour for tasks due that day | default-global-config.const.ts | Present | SP-RM04 → `tests/sp-tt.js:SP-RM04` pass | Morning digest (counts due/overdue). |
| SP-RM05 | Reminders | Desktop/OS notifications for reminders | src/app/features/reminder | Present | SP-RM05 → `tests/sp-tt.js:SP-RM05` pass |  |
| SP-FD01 | Finish day & metrics | Finish Day summary: done tasks, time worked, breaks, start/end of work | docs/wiki/4.18-Reflection.md | Present | SP-FD01 → `tests/sp-fd.js:SP-FD01` pass |  |
| SP-FD02 | Finish day & metrics | Correct work start and end times | docs/wiki/4.18-Reflection.md | Present | SP-FD02 → `tests/sp-fd.js:SP-FD02` pass |  |
| SP-FD03 | Finish day & metrics | Finishing the day archives completed tasks | docs/wiki/4.20-Task-Archiving.md | Present | SP-FD03 → `tests/sp-fd.js:SP-FD03` pass |  |
| SP-FD04 | Finish day & metrics | Plan tomorrow inside Finish Day (add tasks, move unfinished to tomorrow) | docs/wiki/4.18-Reflection.md | Present | SP-FD04 → `tests/sp-fd.js:SP-FD04` pass |  |
| SP-FD05 | Finish day & metrics | Rate the day's impact (1–4) and energy (1–3) | docs/wiki/4.19-Metrics.md | Present | SP-FD05 → `tests/sp-fd.js:SP-FD05` pass |  |
| SP-FD06 | Finish day & metrics | Reflection text saved; can be shown again tomorrow | docs/wiki/4.18-Reflection.md | Present | SP-FD06 → `tests/sp-fd.js:SP-FD06` pass |  |
| SP-FD07 | Finish day & metrics | Finish week: weekly overview on Fridays | docs/wiki/4.18-Reflection.md | Present | SP-FD07 → `tests/sp-fd.js:SP-FD07` pass |  |
| SP-FD08 | Finish day & metrics | Warn before closing the app without finishing the day | src/app/features/finish-day-before-close | Present | SP-FD08 → `tests/sp-fd.js:SP-FD08` pass | New: Settings → Choose how Trellis works → C72 (off by default, on in the SP preset): with time tracked today and Finish day not done, the page asks before closing (beforeunload). The desktop quit guard (native-shell.js createQuitGuard) is native, not run. |
| SP-FD09 | Finish day & metrics | Metrics view: aggregates plus impact/energy charts over time | docs/wiki/4.19-Metrics.md | Present | SP-FD09 → `tests/sp-fd.js:SP-FD09` pass | Progress page: impact and energy trend charts, text summary and table. |
| SP-FD10 | Finish day & metrics | Build a shareable text work summary | docs/wiki/4.19-Metrics.md | Present | SP-FD10 → `tests/sp-fd.js:SP-FD10` pass | Worklog → Share summary builder (period, group by list/date) with Copy/Share; Finish day has 'Share today's summary'. |
| SP-FD11 | Finish day & metrics | Optional celebration (confetti) in the daily summary | default-global-config.const.ts | Present | SP-FD11 → `tests/sp-fd.js:SP-FD11` pass | Finish day 'Celebrate with confetti' switch; reduced motion → message. |
| SP-W01 | Worklog & history | Worklog tree year > month > week > day with totals | docs/wiki/4.21-Worklog.md | Present | SP-W01 → `tests/sp-fd.js:SP-W01` pass |  |
| SP-W02 | Worklog & history | Parent time not double counted in totals | docs/wiki/4.21-Worklog.md | Present | SP-W02 → `tests/sp-fd.js:SP-W02` pass |  |
| SP-W03 | Worklog & history | Edit a day's time inline in the worklog | docs/wiki/4.21-Worklog.md | Present | SP-W03 → `tests/sp-fd.js:SP-W03` pass |  |
| SP-W04 | Worklog & history | Restore an archived task from history | docs/wiki/4.21-Worklog.md | Present | SP-W04 → `tests/sp-fd.js:SP-W04` pass |  |
| SP-W05 | Worklog & history | Export worklog CSV/text: columns, group by, rounding, separator, range, project | docs/wiki/4.21-Worklog.md | Present | SP-W05 → `tests/sp-fd.js:SP-W05` pass |  |
| SP-W06 | Worklog & history | Export directly from a month/week row | docs/wiki/4.21-Worklog.md | Present | SP-W06 → `tests/sp-fd.js:SP-W06` pass | Month and week rows in the Worklog have an Export button for that range. |
| SP-W07 | Worklog & history | Time per project / tag breakdown | docs/wiki/4.21-Worklog.md | Present | SP-W07 → `tests/sp-fd.js:SP-W07` pass |  |
| SP-W08 | Worklog & history | Two-tier archive (recent/old) synced as operations | docs/wiki/4.20-Task-Archiving.md | **Different by design** | SP-W08 → `tests/sp-fd.js:SP-W08` pass | Single store; archived tasks kept in the main data. |
| SP-B01 | Boards & habits | Boards with panels filled by rules (tags, done, scheduled, priority, project) | docs/wiki/4.05-Board-View.md | Present | SP-B01 → `tests/sp-b.js:SP-B01` pass |  |
| SP-B02 | Boards & habits | Eisenhower and Kanban board presets | docs/wiki/4.05-Board-View.md | Present | SP-B02 → `tests/sp-b.js:SP-B02` pass |  |
| SP-B03 | Boards & habits | Dropping a task into a panel makes it match the panel's rules | docs/wiki/4.05-Board-View.md | Present | SP-B03 → `tests/sp-b.js:SP-B03` pass |  |
| SP-B04 | Boards & habits | More panel rules: estimate, time spent, deadline/due range, backlog, parent-only | docs/wiki/4.05-Board-View.md | Present | SP-B04 → `tests/sp-b.js:SP-B04` pass | Panel 'More rules': estimate above/below, time spent, due range, backlog, parent only. |
| SP-B05 | Boards & habits | Views as list layout (sections) and 'Save as view' from a list | docs/wiki/4.05-Board-View.md | Present | SP-B05 → `tests/sp-b.js:SP-B05` pass | Board list layout (panels as sections); Filters → Save as view makes a list-layout board. |
| SP-B06 | Boards & habits | Board keyboard navigation (arrows / J/K between cards and panels) | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-B06 → `tests/sp-b.js:SP-B06` pass | Boards: J/K/arrows move between cards and panels; Space (SP keys) / Enter opens. |
| SP-B07 | Boards & habits | Simple click counters per day | src/app/features/simple-counter | Present | SP-B07 → `tests/sp-b.js:SP-B07` pass |  |
| SP-B08 | Boards & habits | Stopwatch and countdown counters | src/app/features/simple-counter | Present | SP-B08 → `tests/sp-b.js:SP-B08` pass |  |
| SP-B09 | Boards & habits | Counter buttons in the header for quick access | src/app/features/simple-counter | Present | SP-B09 → `tests/sp-b.js:SP-B09` pass |  |
| SP-B10 | Boards & habits | Streaks with chosen weekdays or a weekly target | src/app/features/simple-counter | Present | SP-B10 → `tests/sp-b.js:SP-B10` pass |  |
| SP-K01 | Selection & keyboard | Ctrl/Shift-click multi-select with a bulk action bar | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K01 → `tests/sp-k.js:SP-K01` pass |  |
| SP-K02 | Selection & keyboard | X toggles the focused task in the selection; Ctrl+A selects the list | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K02 → `tests/sp-k.js:SP-K02` pass |  |
| SP-K03 | Selection & keyboard | Bulk add/remove a tag on all selected tasks | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K03 → `tests/sp-k.js:SP-K03` pass | Separate Add/Remove entries instead of one toggle. |
| SP-K04 | Selection & keyboard | J/K select next/previous task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K04 → `tests/sp-k.js:SP-K04` pass |  |
| SP-K05 | Selection & keyboard | D toggles done on the focused task | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K05 → `tests/sp-k.js:SP-K05` pass | SP key preset (Standard: e). |
| SP-K06 | Selection & keyboard | Move task up/down/top/bottom with Ctrl+Shift/Alt+Arrows | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K06 → `tests/sp-k.js:SP-K06` pass | Refuses (with a hint) in lists sorted by something other than the default order. |
| SP-K07 | Selection & keyboard | Rebind every shortcut | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-K07 → `tests/sp-k.js:SP-K07` pass |  |
| SP-K08 | Selection & keyboard | ? shows a cheat sheet of the current shortcuts | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K08 → `tests/sp-k.js:SP-K08` pass |  |
| SP-K09 | Selection & keyboard | Shift+F opens search over open tasks, option to include done/archived | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K09 → `tests/sp-k.js:SP-K09` pass |  |
| SP-K10 | Selection & keyboard | C opens the list's filter/group/sort menu | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K10 → `tests/sp-k.js:SP-K10` pass |  |
| SP-K11 | Selection & keyboard | Global keys: Shift+P new project, Shift+D focus sidebar, W work view | docs/wiki/3.03-Keyboard-Shortcuts.md | Present | SP-K11 → `tests/sp-k.js:SP-K11` pass | SP key preset. |
| SP-D01 | Data, sync & settings | Export a full JSON backup | docs/wiki/4.23-Managing-Your-Data.md | Present | SP-D01 → `tests/sp-d.js:SP-D01` pass |  |
| SP-D02 | Data, sync & settings | Import (restore) a backup file | docs/wiki/2.02-Restore-Data-From-Backup.md | Present | SP-D02 → `tests/sp-d.js:SP-D02` pass |  |
| SP-D03 | Data, sync & settings | Automatic periodic local backups | docs/wiki/4.23-Managing-Your-Data.md | Present | SP-D03 → `tests/sp-d.js:SP-D03` pass | Automatic rotating backups in IndexedDB (hourly…weekly, keep N, unchanged skipped), restore, download. |
| SP-D04 | Data, sync & settings | Sync backends: WebDAV, Dropbox, SuperSync, local file | docs/wiki/2.08-Choose-Sync-Backend.md | Present | SP-D04 → `tests/sp-d.js:SP-D04` pass | Tested: Trellis Sync server between two devices; WebDAV through the sync server's relay against a local WebDAV fake that sends no CORS headers (new since round 10). Dropbox / OneDrive not exercised this round; local-folder sync is apps-only. |
| SP-D05 | Data, sync & settings | End-to-end encrypted sync with your password | docs/wiki/1.02-Configure-Data-Synchronization.md | Present | SP-D05 → `tests/sp-d.js:SP-D05` pass |  |
| SP-D06 | Data, sync & settings | Import from Todoist and TickTick | docs/wiki/2.20-Import-from-Todoist.md | Present | SP-D06 → `tests/sp-d.js:SP-D06` pass |  |
| SP-D07 | Data, sync & settings | Issue integrations (Jira, GitHub, GitLab, …): import, sync, worklogs | docs/wiki/4.24-Integrations.md | Present | SP-D07b → `tests/sp-d.js:SP-D07b` pass; SP-D07 → `tests/srv.js:SP-D07` pass | Real sync server against local fakes: GitHub import, close-on-complete write-back, Jira worklog upload; the trackers are listed in Settings → Integrations. Real services unreachable here. |
| SP-D08 | Data, sync & settings | CalDAV task integration | docs/wiki/2.24-Set-Up-CalDAV.md | Present | SP-D08 → `tests/srv.js:SP-D08` pass | The sync server serves CalDAV (VTODO); real server run. |
| SP-D09 | Data, sync & settings | Dark mode and themes (custom colours) | docs/wiki/3.09-Theming.md | Present | SP-D09 → `tests/sp-d.js:SP-D09` pass |  |
| SP-D10 | Data, sync & settings | App available in many languages | docs/wiki/2.18-Contribute-Translations.md | Present | SP-D10 → `tests/sp-d.js:SP-D10` pass |  |
| SP-D11 | Data, sync & settings | First day of week setting | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-D11 → `tests/sp-d.js:SP-D11` pass |  |
| SP-D12 | Data, sync & settings | Turn app features (Planner, Boards, Habits, …) on/off | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-D12 → `tests/sp-d.js:SP-D12` pass |  |
| SP-D13 | Data, sync & settings | Completion sound with rising pitch on consecutive completions | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-D13 → `tests/sp-d.js:SP-D13` pass |  |
| SP-D14 | Data, sync & settings | Optional confirm dialog before deleting | docs/wiki/3.02-Settings-and-Preferences.md | Present | SP-D14 → `tests/sp-d.js:SP-D14` pass | Inline second click / second key press instead of SP's dialog. |
| SP-D15 | Data, sync & settings | Plugins: install and run third-party plugins | docs/wiki/2.21-Manage-Plugins.md | Present | SP-D15 → `tests/sp-d.js:SP-D15` pass | Off by default; a code plug-in runs in a sandboxed frame (allow-scripts only) and adds tasks through the plug-in API. |
| SP-D16 | Data, sync & settings | Local REST API / MCP for AI assistants | docs/wiki/2.23-Connect-an-AI-Assistant.md | Present | SP-D16 → `tests/srv.js:SP-D16` pass | REST API on the sync server and the local MCP helper (stdio) in server and backup-file modes, real runs. SP: local REST API + MCP plugin. |
| SP-D17 | Data, sync & settings | Phone bottom navigation bar | src/app/features/mobile | Present | SP-D17 → `tests/sp-d.js:SP-D17` pass; SP-D17w → `tests/sp-d.js:SP-D17w` pass |  |
| SP-X01 | Planner & schedule | Scheduled list: one page with every task that has a date/time, past and future | docs/wiki/4.12-Scheduled-Tasks.md | Present | SP-X01 → `tests/sp-p.js:SP-X01` pass | Trellis 'Planned' lists every dated task (not only timed ones) from Earlier to later. |
| SP-X02 | Selection & keyboard | Touch: swipe a task to reach its actions (menu / done) | docs/wiki/2.03-Add-Tasks.md | Present | SP-X02 → `tests/sp-k.js:SP-X02` pass | Swipe left → Organize / Dates / Delete; swipe right → Complete / Focus (Mindwtr layout). |
| SP-X03 | Data, sync & settings | Desktop: global OS shortcut for quick add and a tray icon (SP tray shows the running timer) | docs/wiki/3.05-Web-App-vs-Desktop.md | **Native — not testable here** | PWA-SC → `tests/pwa.js:PWA-SC` pass; PWA-MAN → `tests/pwa.js:PWA-MAN` pass | desktop/src-tauri: global quick-capture shortcut and tray; the tray tooltip now carries the tracked task (tray_set_summary). Native, not run. PWA (tested): manifest shortcuts (Quick add, Weekly review …) and the app-icon badge, but no global hotkey or tray in any browser. |
| SP-X04 | Data, sync & settings | First-run tips and a quick tour of tasks, tracking, projects and Planner; re-openable from Help | docs/wiki/1.01-First-Steps.md | Present | SP-X04 → `tests/sp-d.js:SP-X04` pass | Help → Quick tour: 9 steps incl. Time tracking and Planner; Esc closes. |
| SP-X05 | Time tracking | Tracking presence across devices: other devices show 'Tracking on <device>'; starting elsewhere moves tracking there | SP tracking-presence feature (knowledge, round-5 notes) | Present | SP-X05 → `tests/sp-d.js:SP-X05` pass |  |
| SP-X06 | Time tracking | Time tracked while sync is on is kept in full and reaches the other devices | docs/wiki/4.14-How-Time-Is-Logged.md | Present | SP-X06 → `tests/sp-d.js:SP-X06` pass |  |
| SP-X07 | Data, sync & settings | SP layout: narrow side nav, task rows with a play button, details in a side panel beside the list | SP app layout (knowledge-based) | Present | SP-X07 → `tests/sp-k.js:SP-X07` pass; SP-X07b → `tests/sp-k.js:SP-X07b` pass | At 400 px the panel covers the list (as SP mobile). |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Reason (test) |
|---|---|---|---|---|
| SP-C23 | Share-sheet / URL-scheme titles stored literally (no syntax) | Different by design | **Present** | New switch makes shared / URL-scheme titles literal, matching SP. (tests/sp-c.js:SP-C23) |
| SP-A22 | Recently deleted tasks (30 days) findable in search and restorable | Different by design | **Present** | New switch shows trashed tasks in search with Restore, matching SP. (tests/sp-a.js:SP-A22) |
| SP-R04 | Instances are created by date whether or not the previous one is done | Partial | **Present** | Repeat mode menu fixed (no `MODES is not defined`); by-date and in-place both work on an existing series. (tests/sp-r.js:SP-R04) |
| SP-FD08 | Warn before closing the app without finishing the day | Missing | **Present** | Built: unfinished-day warning on close (setting C72; SP preset turns it on). (tests/sp-fd.js:SP-FD08) |

## N/A and Native rows: re-scored against the installed app (PWA)

The PWA build (`tree/dist/web-pwa`) was served over http://localhost; the service worker registered and controlled the page and the app reloaded offline (PWA-SW). Verified there: POST share target with files → one Inbox task with the file attached (PWA-SHARE), file handlers → import preview (PWA-FILE), shortcuts and the app badge (PWA-SC), notification Done / Snooze through the worker (PWA-NOTIF), Windows-widget data and the Quick add widget capture (PWA-WIDGET), and a real Document Picture-in-Picture Float window opened by a click (PWA-FLOAT).

| # | Round 10 | Round 11 | Why |
|---|---|---|---|
| SP-I08 Fullscreen / lock-screen break enforcement | N/A (web) | N/A (web) | Nothing in the PWA wave can force fullscreen or lock the screen; Fullscreen needs a user gesture and can be left at will. |
| SP-X03 Global quick-add shortcut + tray with timer | Native | Native | The core (global hotkey, tray) still exists only in desktop/src-tauri (tray summary added this round, not runnable here). The PWA supplies manifest shortcuts and an app-icon badge (tested: PWA-SC, PWA-MAN) but no global hotkey or tray. |

## Round-10 bugs

| Round-10 bug | Severity | Round 11 | Test |
|---|---|---|---|
| Task → Repeat mode menu throws `ReferenceError: MODES is not defined` (js/tasks/repeat-modes.js) | High | **Fixed**: By date and In place both apply to an existing series, no page error | `tests/sp-r.js:SP-R04` |

## New bugs

None found. Every SP test passed without page errors.

Observations (not counted as bugs): a saved-filter query that contains a field comparison such as `due <= 2026-11-18` switches the parser to the Vikunja dialect, so it must be joined with `&&` (a single `&` is refused with a clear message, js/core/parse.js:1997), while queries without comparisons accept `&`.

## Prioritised gap list

| # | Gap | Rows | Size | Suggestion |
|---|---|---|---|---|
| 1 | Dropbox / OneDrive sync and every issue tracker are verified only against local fakes (no real service reachable here) | SP-D04, SP-D07 | S | One manual run against each real service before release. |
| 2 | Global quick-add hotkey and tray (with the new tracked-task tooltip) are native-only and unverified | SP-X03 | S | Run the Tauri desktop build once on each OS and check the tray summary while tracking. |
| 3 | The unfinished-day close warning is off by default outside the SP preset | SP-FD08 | S | **Done 2026-12-11 (WS1, G3):** Finish day offers it once per device while the setting is unset (`js/tasks/time-tracking-ui.js` spFdOffer). |
| 4 | Single archive store instead of SP's two-tier recent / old archive | SP-W08 | L | Only if large archives become slow; by design today. |
| 5 | Enforced breaks (fullscreen / lock) | SP-I08 | L | Native desktop only (Tauri window always-on-top fullscreen); impossible on the web. |
