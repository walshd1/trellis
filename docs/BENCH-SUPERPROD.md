# Trellis vs Super Productivity: feature benchmark

> **Superseded: kept for history only. Don't plan from this file.** This audit is from 2026-11-15. Nearly every Partial / Missing row it lists has been built since. The current status is in [`docs/benchmarks/FULL-SUPERPROD.md`](benchmarks/FULL-SUPERPROD.md) (re-audited over eleven benchmark rounds) and in [`docs/GAP-REAUDIT-2026-12.md`](GAP-REAUDIT-2026-12.md), which checked every open row against the code. As of 2026-12-11 no buildable gap is left; what remains needs native devices, real accounts or human review, or is a won't-fix by design.

Audit date: 2026-11-15 (browser clock pinned to Mon 2026-11-16 10:00). Reference: Super Productivity (MIT) at `scratchpad/ref/src/super-productivity/`: README, `docs/wiki/` (quickstarts, how-to, reference, concepts), `src/app/features/config/default-global-config.const.ts` for defaults, and feature folders under `src/app/features/` to confirm behaviour. Trellis: `app` (mainly `js/tasks/time-tracking.js`, `js/core/parse.js` superprod mode, `js/views/views.js` focus timers, `js/calendar/calendar.js` capacity and flow, `js/tasks/reminders.js`, `js/tasks/interact.js`, `main.js`). I changed no app code. Another agent was editing Trellis at the same time; one run hit a transient error from that churn and was re-run clean.

Scope: everything a single person uses. Desktop-only OS features (tray, global hotkeys, lock screen), plugins and team features are marked Not applicable or Different by design.

## Summary

**166 feature rows.**

| Status | Rows |
|---|---|
| Present | 92 (of which **Verified in browser: 43**) |
| Partial | 40 |
| Missing | 20 |
| Different by design | 11 |
| Not applicable to Trellis | 3 |

Coverage of applicable rows (Present + half of Partial, over rows that are not N/A or Different): **74%**.

| Group | Present (Verified) | Partial | Missing | Different | N/A |
|---|---|---|---|---|---|
| Capture & short syntax | 10 (7) | 5 | 3 | 2 | 0 |
| Today & daily planning | 8 (6) | 2 | 1 | 1 | 0 |
| Planner & schedule | 6 (3) | 4 | 1 | 0 | 0 |
| Task attributes | 10 (1) | 7 | 3 | 2 | 0 |
| Subtasks | 3 (2) | 2 | 2 | 0 | 0 |
| Repeating tasks | 6 (1) | 4 | 2 | 1 | 0 |
| Time tracking | 8 (5) | 1 | 2 | 1 | 0 |
| Idle & breaks | 6 (4) | 1 | 1 | 0 | 1 |
| Focus mode | 7 (3) | 2 | 1 | 0 | 0 |
| Reminders | 3 (2) | 0 | 0 | 0 | 0 |
| Finish day & metrics | 4 (1) | 2 | 1 | 0 | 1 |
| Worklog & history | 5 (2) | 1 | 0 | 1 | 0 |
| Boards & habits | 6 (5) | 2 | 1 | 0 | 0 |
| Selection & keyboard | 5 (1) | 1 | 1 | 1 | 0 |
| Data, sync & settings | 5 (0) | 6 | 1 | 2 | 1 |

## Findings worth reading first

- **Time tracking, idle, breaks, focus timers, Finish Day, Worklog, habits and rule boards are real and work.** every scripted check in these areas passed (Playwright with an installed, advancing clock): tracking accrues per-day seconds, the tab title shows the timer, idle time is detected and can be booked as a break, the break reminder fires after 60 minutes with Snooze / Already did, Pomodoro rolls into a break and logs the session, Flowtime counts up, the countdown banner appears 8 minutes before a timed start, and worklog export rounds and groups like SP.
- **Short syntax is close but has edge-case drift.** `#`, `+`, estimates, `1h/2h`, `p1`, `@every`, `@daily`, email guarding and malformed tokens all match. Four documented cases differ: `@weekly 6am` and `@every weekday 6am` keep a start time that has already passed (SP moves a full period ahead / to Monday); `@2monday` before noon on a Monday skips a week; `@tomorrow @14:00` leaves `@14:00` in the title. `!deadline` is not parsed at all.
- **Subtasks are the biggest structural gap.** Subtask relations exist and time rolls up into the parent, but lists are flat: subtasks are not shown under their parent, cannot be collapsed or reordered, are not duplicated or deleted with the parent, and there is no `A` shortcut.
- **No deadline concept and no project backlog.** SP separates *planned* (`@`) from *deadline* (`!`) and gives projects a backlog list; Trellis has neither.
- **Repeat model differs by design.** SP creates instances by date; Trellis creates the next one on completion. "If you fall behind: latest" works (verified); "keep all missed" cannot create extra instances; Pause and "Separate task for date" are missing.
- **Behaviour difference:** completing the tracked task stops tracking in Trellis; SP keeps the timer running until you stop it.
- **Keyboard:** SP's single-key task shortcuts (D, A, S, Shift+T, E, Q, U, Ctrl+D, Ctrl+Shift+arrows) are not mapped; Trellis uses Mindwtr keys (e, x, #, s-chords). Only `Y` and `T` were added for SP.
- **Calendar flow note:** timed tasks block `estimate || 30` minutes in the flow layout and ignore their `end` time (`ui-calendar.js calItems`). SP itself only reserves time when there is an estimate, so this is not an SP gap, but a task with an explicit end is under-blocked.

## Prioritized fix list

Effort: **S** = under half a day, **M** = one to three days, **L** = more than three days.

| # | Gap | Effort | Why it matters / what to do |
|---|---|---|---|
| 1 | Nest subtasks under the parent in lists, with expand/collapse and "hide done" | M | Most visible SP structure. Render `subtask` relations as indented child rows in `rowHTML`/`listHTML`; hide children at top level. **Done:** ui-outline.js nestedRowsHTML (bench-engine.smoke.js). |
| 2 | Subtask lifecycle: `A` adds a subtask inline, duplicate copies children, delete cascades, optional auto-complete parent | M | Today these leave orphans or need the drawer. **Done except the `A` shortcut:** duplicate copies children, trash asks inline, `autoCompleteParent` setting. |
| 3 | Short-syntax date edge cases (`@weekly 6am` past time, `@every weekday` on Fri/Sat, `@2monday` before noon, `@tomorrow @14:00`) | S | Pure parser fixes in `parse.js spDue`; add cases to `test/parse.test.js`. |
| 4 | Deadline vs planned date, plus `!deadline` syntax (opt-in) | M | Map SP planned date to `start` and deadline to `due` in superprod mode; flag deadlines in calendar/My Day. |
| 5 | Super Productivity key preset (D, A, S, Shift+S, Shift+T, U, E, Q, Ctrl+D, Ctrl+Shift/Alt+arrows, B) | M | Add `keyPreset: "superprod"` next to standard/vim/emacs in `main.js`. |
| 6 | Project backlog list (B to toggle, Shift+B to move) | M | Could be a per-project "Backlog" section that My Day/Today ignore. |
| 7 | Repeat options: Pause, "Separate task for <date>", instance template (tags/priority/estimate), real "keep all missed" | M | Extend `Rule` with `paused`, add a detach action next to `skipOccurrence`. **Pause and detach done** (Rule.paused, Engine.detachOccurrence); instance template and real keep-all still open. |
| 8 | Option "Keep tracking when the task is done" (SP default) | S | Guard the stop in `ui-sp.js COMPLETE_HOOKS` with a setting. |
| 9 | Notes template + checklist parsed from notes with x/y progress, Check all / Clear completed | S | Settings field and a markdown `- [ ]` counter in `ROW_META`. |
| 10 | Add-bar extras: add to top/bottom, note field (Ctrl+Enter), search-and-add existing task | M | Improves capture parity. |
| 11 | Copy task as markdown checklist with subtasks (Ctrl+C) | S | Replace title-only copy in `ui-interact.js`. |
| 12 | Default estimate for new tasks/subtasks; tracking reminder when nothing is tracked | S | Two settings and a tick check in `spTick`. |
| 13 | Metrics charts for impact/energy and a share-able daily summary | M | Data already saved in `S.settings.metrics`. |
| 14 | Dedicated multi-day Planner columns and a "tasks without time" tray | L | Calendar week view covers part of it today. |

## Feature checklist

Status rules: **Present** only when the code does what the tool does for a single user. **Verified** means a Playwright check exercised it in Chromium against `file:///<checkout>/app/index.html` (local mode, `ACT.examples()` data, pinned or installed clock). Bench IDs in the Evidence column point to the verification log below. **Partial** means a user would notice a difference; the Gap column says what.

### Capture & short syntax

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 1 | Open add-task bar from anywhere | Shift+A opens the add bar in any view. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Different by design** | main.js keydown `one.a/o/q` focus #qa | Trellis uses a/o/q; Shift+A is the area-filter chord. |
| 2 | #tag syntax | `#name` adds a tag, creating it if missing; needs a space before #. | `docs/wiki/3.04-Short-Syntax.md` | **Present (Verified)** | parse.js superprod(); bench SP-QA1 |  |
| 3 | +Project syntax | `+Pro` matches an existing project by prefix (>=3 chars, spaces ignored, shortest title wins). | `docs/wiki/3.04-Short-Syntax.md` | **Present (Verified)** | parse.js superprod() project matcher; SP-QA1 |  |
| 4 | Estimate syntax | `10m`, `1h 30m`, `t1.5h` set the estimate. | `docs/wiki/3.04-Short-Syntax.md` | **Present (Verified)** | parse.js SP_TIME_RE; SP-QA1 |  |
| 5 | Spent/estimate split | `1h/2h` logs 1h spent today and sets a 2h estimate; `30m/` logs spent only. | `docs/wiki/3.04-Short-Syntax.md` | **Present (Verified)** | parse.js timeSpentToday + ui-sp.js fieldsFromParsed wrapper; SP-QA1 (tsd 3600s) |  |
| 6 | @due date/time | `@tomorrow 4pm`, `@friday`, `@4pm`, `@2030-10-12T13:37` set the planned date/time. | `docs/wiki/3.04-Short-Syntax.md` | **Present (fixed)** | parse.js superprod: second @time merges into the date ("@tomorrow @14:00"); @date is the planned date; parse.test.js |  |
| 7 | @09h / @14h30 clock forms | An `h` time right after @ is the next occurrence of that time (today or tomorrow). | `docs/wiki/3.04-Short-Syntax.md` | **Present** | parse.js spDue (node: `@2h` at 10:00 -> tomorrow 02:00) |  |
| 8 | Nth weekday @2monday | `@<n><weekday>` = nth occurrence counting from today; same-day rules around noon. | `docs/wiki/3.04-Short-Syntax.md` | **Present (fixed)** | parse.js spDue: today counts as the 1st occurrence until noon; parse.test.js |  |
| 9 | @every / @daily recurrence | `@every friday`, `@daily 6am`, `@every 15th`, `@every weekday`, `@every 2 weeks` create a repeat. | `docs/wiki/3.04-Short-Syntax.md` | **Present (Verified)** | parse.js spDue rule; SP-QA2, SP-QA5 |  |
| 10 | Past time pushes first repeat a period ahead | `@weekly 6am` added Wed 10:00 is due next Wed; `@every weekday` never starts on a weekend. | `docs/wiki/3.04-Short-Syntax.md` | **Present (fixed)** | parse.js spDue: weekly/weekday/monthly rules start a period later when the time passed; parse.test.js |  |
| 11 | !deadline syntax (opt-in) | `!friday` sets a hard deadline separate from the planned date. | `docs/wiki/3.04-Short-Syntax.md` | **Present (fixed)** | parse.js superprod "!friday" → due, the @ date → planned; parse.test.js |  |
| 12 | p1-p3 priority | Lowercase whole-word p1/p2/p3 -> High/Medium/Low; last wins; P1/p4 stay in title. | `docs/wiki/3.04-Short-Syntax.md` | **Present (Verified)** | parse.js superprod(); SP-QA1, SP-QA4 |  |
| 13 | Email addresses not parsed · Malformed tokens left alone | `max@example.com tomorrow` stays in the title. `Task#urgent`, `P1`, `p4` remain in the title. | `docs/wiki/3.04-Short-Syntax.md` | **Present (Verified)** | SP-QA6; SP-QA4 |  |
| 14 | Per-form syntax toggles | Settings switch tag/project/due/deadline/priority parsing on or off individually. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Partial** | ui-flows.js settings: quickAddMode, detectDates, cleanDates | Only a global mode and date detection switch; no per-token toggles. |
| 15 | Inline syntax highlighting | Detected tokens are highlighted inside the input as you type. | `docs/wiki/3.04-Short-Syntax.md` | **Partial** | main.js #qaPreview chips | Shown as chips under the input, not inline. |
| 16 | Add-bar autocomplete | Suggests tags, projects and dates while typing. | `docs/wiki/3.04-Short-Syntax.md` | **Present** | ui-interact.js token suggest (tag/project/date) |  |
| 17 | Add to top / bottom toggle · Add-bar field shortcuts · Add bar note field | Ctrl+3 or a toggle chooses where the new task lands. Ctrl+1..9 open issue search, note, project, schedule, tags, estimate, repeat, deadline pickers. Ctrl+Enter reveals a note field to capture notes with the task. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Missing** | - | New tasks follow default sort only. Notes only in the drawer. |
| 18 | Add existing task / issue (search mode) | The add bar can search existing tasks or integration issues and add them to the context. | `docs/wiki/2.03-Add-Tasks.md` | **Missing** | - |  |
| 19 | Context-aware add | Adding in a project/tag/Today/planner day assigns that context. | `docs/wiki/2.03-Add-Tasks.md` | **Present** | ui-base.js routeMeta().defaults per route (project, myday, upcoming) |  |
| 20 | Literal capture from outside | Share-sheet/URL-scheme titles are stored literally (no syntax). | `docs/wiki/3.04-Short-Syntax.md` | **Different by design** | platform.js handleLaunchParams -> trellis://add (parsed) | Trellis parses shared text. |

### Today & daily planning

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 21 | Today view by logical day | Today lists tasks due within the logical day (boundary configurable). | `docs/wiki/4.01-The-Today-View.md` | **Present** | ui-base.js BODY.today; ui-sp.js spDay/startOfNextDay |  |
| 22 | Start of next day setting | Move the day boundary past midnight. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Present (Verified)** | ui-sp.js SP.logicalDay + setting 'A new day starts at'; SP-SETTINGS |  |
| 23 | Manual order in Today | Order set by drag/keys is saved for Today. | `docs/wiki/4.01-The-Today-View.md` | **Partial** | ui-interact.js drag reorder in lists | No dedicated persistent Today order; lists sort by default rules. |
| 24 | Later-today filtering | Tasks timed later today are separated/hidden until due. | `docs/wiki/4.12-Scheduled-Tasks.md` | **Present (Verified)** | ui-sp.js mydaySections().later; SP-MD |  |
| 25 | From previous days | Unfinished tasks from earlier days are offered for today. | `docs/wiki/4.04-Schedule-View.md` | **Present (Verified)** | ui-sp.js BODY.myday 'From previous days' + Add all; SP-MD |  |
| 26 | Add tasks for tomorrow prompt | Offer to pull tomorrow's planned tasks into today. | `src/app/features/add-tasks-for-tomorrow` | **Present (Verified)** | ui-sp.js sp-md-tomorrow; SP-MD |  |
| 27 | Move to Today shortcut | Shift+T schedules the focused task for today. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Partial** | ui-base.js myday-add button; context menu date | Button/menu only, no Shift+T. |
| 28 | Quick schedule today/tomorrow/next week | One-click Today / Tomorrow / Next week buttons without a dialog. | `docs/wiki/2.05-Manage-Scheduled-Tasks.md` | **Present** | ui-interact.js context menu 'date' panel |  |
| 29 | Auto-add worked-on task to Today | Starting time tracking adds the task to Today. | `src/app/features/config/default-global-config.const.ts (isAutoAddWorkedOnToToday)` | **Present (Verified)** | ui-sp.js spStart autoMyDay; SP-AUTOMYDAY |  |
| 30 | Worked/estimate header strip | Today header shows time worked today and estimate remaining. | `src/app/features/work-view` | **Present (Verified)** | ui-sp.js spStripHTML; visible on focus/myday/today |  |
| 31 | Inbox project | Default project for uncategorised tasks. | `docs/wiki/4.02-Inbox-View.md` | **Different by design** | Trellis Inbox is a GTD status, not a project | Same purpose; tasks may have no project. |
| 32 | Default project setting | Choose which project new tasks go to. | `src/app/features/config/default-global-config.const.ts (defaultProjectId)` | **Present (fixed)** | bench.js Settings → General → Defaults (default project for quick add); bench-features.smoke.js |  |

### Planner & schedule

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 33 | Planner multi-day board | Rolling ~15 days, tasks per day, drag between days. | `docs/wiki/4.03-Planner-View.md` | **Partial** | ui-calendar.js week/agenda views with drag | Calendar week/month views cover it, no dedicated 15-day planner columns. |
| 34 | Planner capacity per day | Planned workload vs available work hours with %. | `docs/wiki/4.03-Planner-View.md` | **Present (Verified)** | ui-calendar.js calCapHTML; SP-SCHED |  |
| 35 | Recurring projections · Multi-day task continuation | Future repeat instances are shown on their days. Tasks past midnight continue on the next day. | `docs/wiki/4.03-Planner-View.md; docs/wiki/4.04-Schedule-View.md` | **Present** | ui-calendar.js calItems ghosts (showFutureRecurrence); ui-sp.js flowLayout spills to next weekday |  |
| 36 | Schedule timeline with flowing tasks | Untimed tasks flow around fixed events inside work hours using estimates. | `docs/wiki/4.04-Schedule-View.md` | **Present (Verified)** | ui-calendar.js calFlowSlices + SP.flowLayout; SP-SCHED | Timed tasks block `estimate\|\|30` min and ignore their end time. |
| 37 | Work hours and lunch break | Work start/end and lunch block the schedule. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Present (Verified)** | ui-sp.js settings Work hours; ui-calendar calShadeHTML; SP-SETTINGS |  |
| 38 | Over-budget indicator | Day header warns when planned work exceeds time. | `docs/wiki/4.04-Schedule-View.md` | **Present** | ui-calendar.js calCapHTML .over |  |
| 39 | Tasks-without-time tray mode | Keep untimed tasks in a tray and drag them onto the timeline. | `docs/wiki/4.04-Schedule-View.md` | **Partial** | ui-calendar.js day list + drag to grid | Flow is a toggle (S.ui.calFlow); no tray with free-time line. |
| 40 | Drag task onto timeline | Drag to give a task a time. | `docs/wiki/2.05-Manage-Scheduled-Tasks.md` | **Present** | ui-calendar.js drag binding |  |
| 41 | Deadline flags on schedule | Warning flag marks tasks whose deadline is on that day. | `docs/wiki/4.04-Schedule-View.md` | **Partial** | ui-calendar.js 'due' items | Due dates shown, but no separate deadline concept. |
| 42 | Calendar events (iCal) | External calendar events appear and block time. | `docs/wiki/4.24-Integrations.md` | **Partial** | platform.js ICS feeds (apps only); gcal settings | Web artifact needs the native app or Google connector. |
| 43 | Planner keyboard nav | Arrows / Ctrl+Shift+Left/Right move a card a day. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Missing** | - |  |

### Task attributes

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 44 | Title inline edit | Enter edits the focused task's title. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Partial** | main.js F2 opens drawer title | F2 instead of Enter (Enter opens drawer). |
| 45 | Notes (markdown) | Task notes with markdown rendering. | `docs/wiki/4.10-Task-Notes.md` | **Present** | ui-detail.js notes + parity.js mdFallback |  |
| 46 | Default note template | New tasks start with a configurable notes template. | `docs/wiki/4.10-Task-Notes.md` | **Missing** | - |  |
| 47 | Notes checklist progress | Markdown checklist in notes shows x/y on the task; check all / clear completed. | `docs/wiki/4.10-Task-Notes.md` | **Partial** | ui-detail.js steps checklist; ROW meta x/y | Separate steps list, not parsed from notes; no check-all/clear-completed. |
| 48 | Priority High/Medium/Low | Priority set from context menu or bulk; shown as icon. | `docs/wiki/4.09-Task-Attributes.md` | **Present (Verified)** | ui-interact.js menu 'prio'; drawer priority; SP-PRIO | Trellis has a 5-level scale. |
| 49 | Priority icon preset | Choose chevrons/other icon style. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Present** | settings priorityStyle |  |
| 50 | Attachments / links | Attach files or links to a task (L). | `docs/wiki/4.09-Task-Attributes.md` | **Partial** | ui-detail.js Links & files (CAP.assets) | Files need the host asset store; no L shortcut. |
| 51 | Project bookmarks | Project-level bookmarks for links, files, commands. | `src/app/features/(README features)` | **Missing** | - |  |
| 52 | Project notes · Project colour/theme | Notes attached to a project. Projects have colours and theme settings. | `docs/wiki/4.06-Project-View.md` | **Present** | ui-project.js project modal 'Support notes'; header shows notes; core.js createProject color |  |
| 53 | Tags with colours · Tag view · Tag filter any/all/no tags | Tags across projects, with colour. Open a tag to see tagged tasks across projects with project badge. Filter by tags with OR/AND and 'no tags'. | `docs/wiki/4.07-Tag-View.md` | **Present** | settings.tagColors; contexts route; contexts route / tag filter; ui-base.js filter popover (fpop) |  |
| 54 | Project folders | Group projects in nested navigation folders. | `docs/wiki/4.06-Project-View.md` | **Different by design** | Areas (flat) group projects | One level of areas; sub-projects exist. |
| 55 | Hide project from sidebar | Eye toggle hides a project without archiving. | `docs/wiki/4.06-Project-View.md` | **Partial** | ui-flows.js sidebar settings (nav entries) | Hides nav sections; per-project hide not found. |
| 56 | Complete project with celebration | Complete asks what to do with open tasks, then shows stats. | `docs/wiki/4.06-Project-View.md` | **Partial** | ui-project.js pj-complete-ask / completeProject | No open-task choice dialog or summary screen. |
| 57 | Project backlog | Separate backlog list per project; B toggles; Shift+B moves. | `docs/wiki/4.06-Project-View.md` | **Present (fixed)** | bench.js toggleBacklog (drawer, SP preset Shift+B), collapsed Backlog section, held from Today/Focus/Next (engine isHeld); bench-features.smoke.js |  |
| 58 | Move task to project (E) · Drag task onto project in sidebar | Menu to move the task to another project. Drop onto a sidebar project to move it. | `docs/wiki/3.03-Keyboard-Shortcuts.md; docs/wiki/4.02-Inbox-View.md` | **Present** | ui-interact.js context menu 'project'; ui-project.js sidebar drag & drop | No E shortcut. |
| 59 | Duplicate task with subtasks | Ctrl+D duplicates a parent and its subtasks. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present (fixed)** | Engine.duplicateTree via core.js duplicateTaskAction → ui-outline.js duplicateWithSubtasks (relations remapped, Undo); bench-engine.smoke.js §2 | No Ctrl+D shortcut (menu / drawer Duplicate). |
| 60 | Delete with undo | Delete shows an Undo snack; bulk delete confirms. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present** | core.js trashTask toast undo |  |
| 61 | Recently deleted (30 days) | Search and History restore tasks deleted in the last 30 days. | `docs/wiki/4.21-Worklog.md` | **Different by design** | Trash route, 90 days default (trashDays) |  |
| 62 | Copy task as markdown | Ctrl+C copies the task and subtasks as a markdown checklist. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Partial** | ui-interact.js Ctrl+C | Copies titles only, no `- [ ]` checklist or subtasks. |
| 63 | Context menu (Q) · Task detail panel (I / ArrowRight) | Task context menu. Toggle the side detail panel. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present** | ui-interact.js runMenu; Shift+F10/ContextMenu; openDrawer via Enter | Key is Shift+F10, not Q. |
| 64 | Due-time reminder options · Default reminder option | Remind never/at start/5/10/15/30 min/1h before when a time is set. Global default remind option. | `docs/wiki/2.05-Manage-Scheduled-Tasks.md; src/app/features/config/default-global-config.const.ts` | **Present** | reminders.js rel reminders; drawer remindMode; settings remindAtStart / remindAtDue |  |
| 65 | Unschedule (U) | Remove the plan date/time. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present** | ui-interact.js menu 'unschedule' | No U key. |

### Subtasks

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 66 | Subtasks as real tasks | Each subtask is a task with its own time and status, one level deep. | `docs/wiki/4.11-Subtasks.md` | **Present (fixed)** | Engine.nestTasks; ui-outline.js nestedRowsHTML in listHTML and project lists; bench-engine.smoke.js §2 | Nests several levels deep. |
| 67 | Add subtask (A) | A adds a subtask to the focused task. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Partial** | drawer Relations add; indented multi-line quick add | No A shortcut or inline add. |
| 68 | Expand/collapse, hide done subtasks · Reorder subtasks | Show all / hide done / hide all subtasks. Ctrl+Shift+Arrows reorder within the parent. | `docs/wiki/2.04-Manage-Subtasks.md` | **Partial** | ui-outline.js sub-twist (per device), list toolbar Hide done subtasks; bench-engine.smoke.js §2 | Expand/collapse and hide done are fixed; reordering within a parent is still missing. |
| 69 | Convert subtask to main task | Drag out or menu to make it top level. | `docs/wiki/2.04-Manage-Subtasks.md` | **Present** | drawer unrelate (unrelateTasks) |  |
| 70 | Parent time roll-up | Parent shows the sum of subtask time; estimates aggregate. | `docs/wiki/4.08-Time-Estimates.md` | **Present (Verified)** | ui-sp.js spTotalSec; SP-ROLLUP (Total 30m) | Estimates not aggregated. |
| 71 | Tracking a parent tracks first open subtask | Starting a parent starts its first open subtask. | `src/app/features/tasks` | **Present (Verified)** | ui-sp.js spStart; SP-ROLLUP |  |
| 72 | Cascade delete · Auto mark parent done · Subtask inherits project on move | Deleting a parent deletes its subtasks. Option to complete the parent when all subtasks are done. Moving under a new parent changes project. | `docs/wiki/4.11-Subtasks.md; src/app/features/config/default-global-config.const.ts` | **Present (fixed)** | ui-outline.js trashSubtasksPrompt (inline Trash subtasks too + Undo), settings.autoCompleteParent (COMPLETE_HOOKS), makeSubtask moves the child into the parent's project/section; bench-engine.smoke.js §2 | Deleting asks inline instead of always cascading. |

### Repeating tasks

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 73 | Repeat cycles daily/weekly/monthly/yearly + interval · Start date and time for instances · Ends on date | Repeat config with cycle and interval. Instances get a default time and reminder. Stop creating after an end date. | `docs/wiki/4.13-Repeating-Tasks.md; docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Present** | recur.js Rule freq/interval; recur.js keeps timed due; reminders shifted; Rule.ends {type:on} |  |
| 74 | Instances created on schedule | Instances are created by date whether or not the previous one is done. | `docs/wiki/4.13-Repeating-Tasks.md` | **Different by design** | core.js completeTask -> Engine.complete next | Trellis makes the next instance on completion. |
| 75 | If you fall behind: latest | Overdue repeats roll to the latest occurrence. | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Present (Verified)** | ui-sp.js SP.behindRoll + spSweep; SP-BEHIND |  |
| 76 | If you fall behind: keep all | Every missed occurrence stays as its own task. | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Partial** | ui-sp.js behind select 'all' | Single-instance model: 'all' only stops rolling; no extra instances are created. |
| 77 | Wait until the current one is done | Gate the next instance on completion. | `docs/wiki/4.13-Repeating-Tasks.md` | **Present** | inherent in completion-driven model; behind 'wait' |  |
| 78 | Skip a single future date | Skip for <date> from a projection. | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Present** | core.js skipOccurrence |  |
| 79 | Separate task for <date> | Detach one occurrence as a normal task. | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Present (fixed)** | Engine.detachOccurrence; ui-outline.js Detach this occurrence (editor + row menu, Undo); bench-engine.smoke.js §5 |  |
| 80 | Pause a repeat | Paused config adds no new copies. | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Present (fixed)** | Rule.paused; Engine.complete adds no successor; Engine.resumeNext (no backfill); editor + row menu; bench-engine.smoke.js §5 |  |
| 81 | Instance defaults: tags, priority, estimate | Config sets tags/priority/estimate of new copies. | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Partial** | next instance copies the task's own fields | No separate template. |
| 82 | Inherit subtasks | Recreate subtasks from the latest instance. | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Partial** | Rule.resetChecklist (steps reset) | Steps checklist only, not subtask tasks. |
| 83 | Remove repeat config | Remove stops future instances. | `docs/wiki/2.06-Manage-Repeating-Tasks.md` | **Present** | core.js cancelSeries / clear recurrence |  |
| 84 | Recurring tasks overview panel | List of all recurring tasks per project. | `docs/wiki/4.03-Planner-View.md` | **Partial** | Filter 'repeat' possible | No dedicated overview. |
| 85 | Reset time on new instance | New instance starts with zero time spent. | `src/app/features/task-repeat-cfg` | **Present** | ui-sp.js COMPLETE_HOOKS next.tsd={} |  |

### Time tracking

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 86 | Start/stop tracking a task · Per-day time spent · Live timer on task row | One active task; play button and Y. Time stored per calendar day. Row shows running time. | `docs/wiki/4.14-How-Time-Is-Logged.md; src/app/features/tasks` | **Present (Verified)** | ui-sp.js spStart/spStop/spToggle; SP-TRACK, SP-YKEY; ui-sp.js t.tsd; SP-TRACK; ui-sp.js ROW_META + spLive; SP-TRACK |  |
| 87 | Tab title shows current task | Window/tab title shows timer and task. | `src/app/features/time-tracking` | **Present (Verified)** | ui-sp.js spTitle; SP-TITLE |  |
| 88 | Completion doesn't stop tracking | Marking the tracked task done keeps the timer running. | `docs/wiki/4.14-How-Time-Is-Logged.md` | **Different by design** | ui-sp.js COMPLETE_HOOKS stops tracking (SP-DONESTOP) | Trellis stops (or auto-starts next if enabled). |
| 89 | Auto-start next task | Optionally start the next task when done. | `src/app/features/config/default-global-config.const.ts` | **Present** | ui-sp.js autoStartNext |  |
| 90 | Edit estimate / time spent (T) | Dialog to edit estimate and today's time. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present (Verified)** | ui-sp.js spDurDialog; SP-DUR |  |
| 91 | Time for other days | Add/edit/delete time on past days. | `src/app/features/tasks/dialog-time-estimate` | **Present** | ui-sp.js sp-dur-add/day/del |  |
| 92 | Duration string parsing | 1h 30m, 90m, 1.5h, 1:30, bare numbers. | `src/app/features/../ui/duration/string-to-ms.pipe.ts` | **Present (Verified)** | SP.strToMs (adapted); SP-DUR |  |
| 93 | Estimate exceeded notification | Alert when time exceeds estimate. | `docs/wiki/4.08-Time-Estimates.md` | **Present (Verified)** | ui-sp.js notifyEstimate; SP-ESTWARN |  |
| 94 | Spent vs estimate display | Task shows `2h / 3h`. | `docs/wiki/4.08-Time-Estimates.md` | **Present** | drawer 'Total x / est' |  |
| 95 | Default estimate for new tasks/subtasks · Tracking reminder | Configured default estimates. Nudge when no task is tracked for N minutes. | `src/app/features/config/default-global-config.const.ts; src/app/features/tracking-reminder` | **Missing** | - |  |
| 96 | Disable time tracking feature | App feature toggle. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Partial** | ui-flows.js sidebar hide | Hides nav, play buttons stay. |
| 97 | Domina mode (spoken reminder) | Periodically speaks current task. | `src/app/features/config/default-global-config.const.ts` | **Missing** | - |  |

### Idle & breaks

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 98 | Idle detection | After N min of no activity while tracking, ask how to count it. | `docs/wiki/4.17-Idle-Time.md` | **Present (Verified)** | ui-sp.js spActivity/spOpenIdle; SP-IDLE | Web: page activity only (SP web needs extension). |
| 99 | Idle choices task/break/skip/split | Assign to task, break, both (split) or drop. | `docs/wiki/4.17-Idle-Time.md` | **Present (Verified)** | ui-sp.js sp-idle-ok + SP.idleSplit; SP-IDLE |  |
| 100 | Idle reassign to another task · Suppress idle during focus · Only when a task is active | Pick a different task for idle time. No idle dialog during focus sessions. Idle only while tracking. | `docs/wiki/4.17-Idle-Time.md; docs/wiki/3.02-Settings-and-Preferences.md` | **Present** | ui-sp.js #spIdleTask; ui-sp.js spFocusing(); ui-sp.js idle requires S.settings.tracking | Always on, not configurable. |
| 101 | Break reminder | After 60 min worked without break, remind. | `docs/wiki/4.16-Break-Reminders.md` | **Present (Verified)** | ui-sp.js spTick breakAlert; SP-BREAK | Default on in Trellis; SP docs say new installs start off (config const says on). |
| 102 | Snooze / Already did | Snooze 15 min; Already did credits 5 min break. | `docs/wiki/4.16-Break-Reminders.md` | **Present (Verified)** | ui-sp.js sp-brk; SP-BREAK |  |
| 103 | Break counter reset when untracked | No task tracked for 10 min resets the counter. | `docs/wiki/4.16-Break-Reminders.md` | **Present** | ui-sp.js breakReset |  |
| 104 | Lock screen / fullscreen blocker | Desktop-only enforcement options. | `docs/wiki/4.16-Break-Reminders.md` | **Not applicable** | - | Desktop OS features. |
| 105 | Custom break message / images | Configurable message and motivational images. | `src/app/features/config/default-global-config.const.ts` | **Missing** | - |  |
| 106 | Break sound | Optional break reminder sound. | `src/app/features/config/default-global-config.const.ts` | **Partial** | chime() used | No sound choice. |

### Focus mode

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 107 | Pomodoro | 25/5/15, 4 cycles, auto breaks. | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | **Present (Verified)** | ui-views.js POMO/pomoRun/pomoFinish; SP-POMO |  |
| 108 | Pomodoro overtime | Keep counting past the session end. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Present** | ui-views.js p.overtime |  |
| 109 | Flowtime | Open-ended sessions counting up; optional ratio break. | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | **Present (Verified)** | ui-views.js flowtime + flowBreakMin; SP-FLOW |  |
| 110 | Countdown mode | User-chosen length; remembers last duration. | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | **Present** | ui-views.js kind countdown, settings.countdownLast |  |
| 111 | Focus tied to tracking | Focus start tracks task; break pauses tracking. | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | **Present** | ui-views.js pomoTrack + pauseOnBreak |  |
| 112 | Start focus when tracking starts · Tick sound / focus sounds | Option to start a session with tracking. Optional ticking and ambient sounds. | `src/app/features/config (autoStartFocusOnPlay); src/app/features/focus-mode` | **Missing** | - |  |
| 113 | Focus sessions logged to metrics | Each completed session is logged per day. | `docs/wiki/4.19-Metrics.md` | **Present (Verified)** | ui-views.js pomoLog -> metrics.focusSessions; SP-POMO |  |
| 114 | Session-done notification | Sound + notification when a session ends. | `docs/wiki/4.15-Timers-and-Focus-Mode.md` | **Present** | ui-views.js chime/sysNotify |  |
| 115 | Notes visible in focus | Task notes editable in focus overlay. | `docs/wiki/4.10-Task-Notes.md` | **Partial** | focus route shows task; drawer for notes |  |
| 116 | F shortcut to focus mode | F enters focus mode. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Partial** | g f goes to Focus; Ctrl+\ zen | Different keys. |

### Reminders

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 117 | Upcoming-task countdown banner | Banner counts down N min before a timed task. | `src/app/features/config (isCountdownBannerEnabled)` | **Present (Verified)** | ui-sp.js spCountdownCheck; SP-COUNTDOWN |  |
| 118 | Reminder actions: start, add to today, tomorrow | Reminder dialog can start, add to today, reschedule. | `src/app/features/reminder` | **Present (Verified)** | ui-sp.js renderAlerts wrapper; SP-REMALERT, SP-REMTOMORROW |  |
| 119 | Snooze reminder · Disable all reminders · Notify on due date at hour · Desktop notifications | Snooze for a chosen time. Global off switch. Daily due notification at 9. OS notifications. | `src/app/features/reminder; docs/wiki/3.02-Settings-and-Preferences.md; src/app/features/config (notifyOnDueDate)` | **Present** | reminders.js alert 10 min / 1 hour / Tomorrow; settings remindAtStart/remindAtDue; settings.digests; sysNotify() |  |

### Finish day & metrics

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 120 | Finish Day summary | Done tasks, time worked, breaks, start/end of work. | `src/app/features/before-finish-day` | **Present (Verified)** | ui-sp.js BODY['finish-day']; SP-FINISH |  |
| 121 | Edit work start/end · Archive done tasks on finish · Plan tomorrow in finish day | Correct start and end times. Finishing archives completed tasks. Add/move tasks to tomorrow while finishing. | `src/app/features/worklog; docs/wiki/4.20-Task-Archiving.md; src/app/features/add-tasks-for-tomorrow` | **Present** | ui-sp.js sp-fd-time; ui-sp.js sp-fd-save; ui-sp.js form:sp-fd-add, sp-fd-move |  |
| 122 | Impact (1-4) and energy (1-3) · Reflection text · Remind tomorrow / startup banner | Daily ratings saved to metrics. Per-day reflection. Reflection shown next day. | `docs/wiki/4.19-Metrics.md; docs/wiki/4.18-Reflection.md` | **Present** | ui-sp.js sp-fd-met; ui-sp.js sp-fd-reflect; ui-sp.js sp-fd-remind |  |
| 123 | Finish week | Friday version with weekly overview. | `src/app/features/before-finish-day` | **Present** | ui-sp.js spIsFriday / spWeekPlanHTML |  |
| 124 | Confirm before exit without finishing | Warn when closing without Finish Day. | `src/app/features/finish-day-before-close` | **Not applicable** | - | Browser page; beforeunload prompts are blocked in artifacts. |
| 125 | Metrics view and charts | Aggregates over range + impact/energy charts. | `docs/wiki/4.19-Metrics.md` | **Partial** | ui-plane.js analytics; ui-sp.js tag/project time tables | No impact/energy line charts. |
| 126 | Share / work summary | Build a text summary to share. | `docs/wiki/4.19-Metrics.md` | **Partial** | Worklog export text | No dedicated share summary. |
| 127 | Celebration | Optional confetti in daily summary. | `src/app/features/config (isDisableCelebration)` | **Missing** | - | Off by default in SP. |

### Worklog & history

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 128 | Year > month > week > day tree | History tree with totals. | `docs/wiki/4.21-Worklog.md` | **Present (Verified)** | ui-sp.js SP.worklogTree + BODY.worklog; SP-WORKLOG |  |
| 129 | No double counting of parent time · Inline time correction | Only leaf tasks count to totals. Edit a leaf row's time. | `docs/wiki/4.21-Worklog.md` | **Present** | SP.worklogTree counts each task's own tsd; ui-sp.js sp-wl-edit/sp-wl-set |  |
| 130 | Restore archived task from history | Restore to active. | `docs/wiki/4.20-Task-Archiving.md` | **Present** | ui-sp.js sp-wl-restore |  |
| 131 | Export worklog CSV/text | Columns, group by, rounding, separator, range, project. | `docs/wiki/4.21-Worklog.md` | **Present (Verified)** | SP.exportRows/formatRows/toCSV; SP-WLEXPORT |  |
| 132 | Export a single month/week | Export from a month/week row. | `docs/wiki/4.21-Worklog.md` | **Partial** | export dialog date range | No per-row export button. |
| 133 | Time per project / tag | Breakdown tables. | `docs/wiki/4.21-Worklog.md` | **Present** | ui-sp.js 'Time per project', 'Time by tag' |  |
| 134 | Archive tiers | Recent/old archive with sync of operations. | `docs/wiki/4.20-Task-Archiving.md` | **Different by design** | status archived + autoArchiveDays | Single store. |

### Boards & habits

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 135 | Rule-based boards | Panels filled by tag/done/scheduled/priority rules. | `docs/wiki/4.05-Board-View.md` | **Present (Verified)** | ui-sp.js SP.matchPanel; boards route; SP-BOARD |  |
| 136 | Eisenhower preset · Kanban preset | Do / Schedule / Delegate / Eliminate. To Do / In Progress / Done. | `docs/wiki/4.05-Board-View.md` | **Present (Verified)** | SP.PRESETS.eisenhower; SP-BOARD; SP.PRESETS.kanban; SP-KANBAN |  |
| 137 | Drop into panel applies rules | Moving a card makes it match the panel. | `docs/wiki/4.05-Board-View.md` | **Present (Verified)** | SP.panelPatch / spApplyPanel; SP-BOARD |  |
| 138 | Board rules: estimate/time spent/deadline | More rule types (effort, when). | `docs/wiki/4.05-Board-View.md` | **Partial** | SP.matchPanel | Only tags, project, done, scheduled, priority. |
| 139 | List layout / save list as view | Views can be list or board; save a list's filter as view. | `docs/wiki/4.05-Board-View.md` | **Partial** | Saved filters cover lists | Boards are board-only. |
| 140 | Board keyboard nav | Arrows / J/K between cards and panels. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Missing** | - |  |
| 141 | Simple counters (click) | Click counters per day. | `src/app/features/simple-counter` | **Present (Verified)** | ui-sp.js sp-c-inc; SP-HABIT |  |
| 142 | Stopwatch / countdown counters · Counters in header | Timed counters. Quick counter buttons in the header. | `src/app/features/simple-counter` | **Present** | ui-sp.js sp-c-toggle, spCounterTick; ui-sp.js spStripHTML counters (focus route) |  |
| 143 | Streaks (days / weekly target) | Streak with chosen weekdays or weekly target. | `src/app/features/simple-counter` | **Present (Verified)** | SP.streak (adapted); SP-HABIT |  |

### Selection & keyboard

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 144 | Multi-select and bulk actions | Ctrl/Shift click, X toggles, Ctrl+A, bulk bar. | `docs/wiki/2.03-Add-Tasks.md` | **Present (Verified)** | ui-interact.js S.sel; main.js x; SP-BULK |  |
| 145 | Bulk tags toggle · J/K navigation | Add tag to all or remove if all have it. Select next/previous task. | `docs/wiki/2.03-Add-Tasks.md; docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present** | ui-interact.js menu 'tag'; main.js kbMove |  |
| 146 | D toggles done | D marks done. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Different by design** | main.js 'e' (standard) / 'x' (vim) |  |
| 147 | Move task up/down/top/bottom keys | Ctrl+Shift/Alt+Arrows reorder. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Missing** | - |  |
| 148 | Configurable shortcuts | Rebind every shortcut. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Partial** | keyPreset standard/vim/emacs | Presets only. |
| 149 | Shortcut cheat sheet (?) · Undo | ? shows current shortcuts. Undo snack for delete/unschedule. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present** | main.js helpModal; S.lastUndo, z/Ctrl+Z |  |
| 150 | Search bar (Shift+F) | Search open tasks; include done/archived option. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present** | #search, / key, palette Ctrl+K |  |
| 151 | Filter/group/sort menu (C) | Per-list task view customizer. | `docs/wiki/3.03-Keyboard-Shortcuts.md` | **Present** | ui-base.js ltb-more toolbar; ui-interact 'c' key |  |

### Data, sync & settings

| # | Feature | Tool behaviour | Source | Trellis status | Evidence | Gap |
|---|---|---|---|---|---|---|
| 152 | Export JSON backup · Import backup | Snapshot export. Replace data from a file. | `docs/wiki/4.23-Managing-Your-Data.md` | **Present** | ui-flows.js backup export; Importers.backup / mergeBackupWithStats |  |
| 153 | Automatic local backups | Periodic local backup files. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Partial** | storage.js snapshots (apps) |  |
| 154 | Sync: WebDAV / Dropbox / SuperSync / local file | Several sync backends. | `docs/wiki/2.08-Choose-Sync-Backend.md` | **Partial** | sync.js providers (self-hosted, WebDAV in apps) | Web artifact depends on host; no Dropbox/OneDrive. |
| 155 | End-to-end encryption | Encrypted sync with your password. | `docs/wiki/2.08-Choose-Sync-Backend.md` | **Present** | sync.js encryption (sync-crypto.test.js) |  |
| 156 | Import Todoist / TickTick | Importers. | `docs/wiki/2.20-Import-from-Todoist.md` | **Present** | Importers.todoist / ticktick |  |
| 157 | Issue integrations (Jira, GitHub, GitLab, ...) | Import assigned issues, sync, worklogs. | `docs/wiki/4.24-Integrations.md` | **Partial** | integrations.js Jira / OpenProject | Other trackers via host connectors. |
| 158 | CalDAV tasks | Basic CalDAV integration. | `docs/wiki/2.24-Set-Up-CalDAV.md` | **Missing** | - |  |
| 159 | Dark mode / themes | Theme and custom themes. | `docs/wiki/3.09-Theming.md` | **Present (fixed)** | bench.js accent colours + list tint (per device); bench-features.smoke.js |  |
| 160 | Localisation | Many app languages. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Partial** | i18n.js, locales/en.json | English only. |
| 161 | First day of week · App feature toggles | Locale first day. Turn Planner/Boards/Habits/etc. on/off. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Present** | settings.weekStart; ui-flows.js sidebar settings (navHidden) |  |
| 162 | Done sound with rising pitch | Completion sound, pitch increases. | `src/app/features/config (sound)` | **Partial** | settings.sound / chime | No rising pitch. |
| 163 | Confirm before delete | Optional confirm dialog. | `src/app/features/config (isConfirmBeforeDelete)` | **Different by design** | Undo toast instead |  |
| 164 | Plugins · Global shortcuts / tray | Plugin API. OS-wide hotkeys and tray timer. | `docs/wiki/2.15-Develop-a-Plugin.md; docs/wiki/3.03-Keyboard-Shortcuts.md` | **Not applicable** | -; desktop/ (native shell) | Out of scope for an artifact. Not in the web page. |
| 165 | Local REST API / MCP | Assistant access. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Different by design** | Claude host + server/ MCP | Different integration path. |
| 166 | Mobile bottom navigation | Phone nav bar. | `docs/wiki/3.02-Settings-and-Preferences.md` | **Present** | ui-layout.js mobile layout |  |

## Verification log

Scripts: `bench-os/sp-verify.js`, `bench-os/sp-extra.js`, `bench-os/sp-cal.js` (shared helpers in `bench-os/lib.js`). Raw results: `scratchpad/bench-os/res-*.json`. Every check passed against the current code unless shown otherwise.

| Check | Result | Observed |
|---|---|---|
| SP-QA1 | Verified | {"title":"Fix login","tags":["urgent","work"],"est":120,"tsd":{"2026-11-16":3600},"due":"2026-11-17T16:00","prio":3,"proj":"Refresh the kitchen"} |
| SP-QA2 | Verified | {"title":"Water plants","due":"2026-11-20","rec":{"freq":"week","interval":1,"byDay":[5],"strategy":"strict","ends":{"type":"never"}}} |
| SP-QA3 | Verified | {"title":"Dentist","due":"2026-11-30"} |
| SP-QA4 | Verified | {"title":"Convert mp3 files p4 Task#nope","prio":0,"tags":[]} |
| SP-QA5 | Verified | {"due":"2026-11-17T06:00","rec":{"freq":"day","interval":1,"strategy":"strict","ends":{"type":"never"}}} |
| SP-QA6 | Verified | {"title":"Mail max@example.com tomorrow reply","due":null} |
| SP-QA7 | Missing (deadline syntax not parsed) | {"title":"Ship it !friday","due":null,"end":null} |
| SP-MD | Verified | You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account.From previous days2Add all to My Day Book a dentist check-upYesterday@phone#example10m My DayActions Leftover yesterday My DayActions Plan |
| SP-BOARD | Verified | panels=Do,Schedule,Delegate,Eliminate; after move tags=example,urgent,important; body=You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your accoun |
| SP-KANBAN | Verified | Kanban preset button present=1 |
| SP-HABIT | Verified | {"c":1,"s":3} You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account.WaWater 1today 1−12026-11-03: 02026-11 |
| SP-WORKLOG | Verified | You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account.20262h 45mNovember 20262h 45mWeek 471h 00mMon, Nov 161h 00mFix login1h 00mWeek 461h 45mTime per projectProjectTimeNo project1h 45mRefresh  |
| SP-WLEXPORT | Verified | "Date";"Start";"End";"Time (clock)";"Titles" ⏎ "2026-11-10";" - ";" - ";"0:30";"Pay the rent" ⏎ "2026-11-12";" - ";" - ";"1:15";"Water the plants \| Pay the rent" ⏎ "2026-11-16";" - ";" - ";"1:00";"Fix login" |
| SP-FINISH | Verified | You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account. Work time– Tasks done0 / 3 Time worked1h 00m / 2h 00m est. Breaks×min Focus sessions0 · 0 min CountersWater: 1 Review tasksEvaluatePlan t |
| SP-SETTINGS | Verified | You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account. Time trackingAdd a task to My Day when you start tracking itWhen the tracked  |
| SP-BEHIND | Verified | overdue daily task rolled to 2026-11-16 |
| SP-DUR | Verified | {"e":90,"tsd":{"2026-11-16":2700}} |
| SP-PRIO | Verified | drawer priority control count=4 |
| SP-TRACK | Verified | {"tsd":{"2026-11-16":120.087},"myDay":"2026-11-16","title":"▶ 0:02 Measure the cabinet doors","spent":2} label=2m |
| SP-AUTOMYDAY | Verified | myDay after start=2026-11-16 |
| SP-TITLE | Verified | document.title=▶ 0:02 Measure the cabinet doors |
| SP-YKEY | Verified | tracking after Y=null |
| SP-IDLE | Verified | You were away for 7mNo activity since 10:02 AM. How should that time count? Working on a taskKeep the time on a taskTaking a breakAdd it to today's breaksA bit {"tsd":{"2026-11-16":0.043000000000006366},"wd":{"s":1794823201225,"e":1794823743312,"b":1,"bt":421} |
| SP-BREAK | Verified | {"alert":true,"txt":"Take a breakYou've been working for 1h 02m without a break.Start breakSnooze 15 minAlready did"} |
| SP-COUNTDOWN | Verified | Starts in 07:48Standup callStart nowOpen |
| SP-POMO | Verified | {"mode":"brk","running":true,"sessions":[{"start":1794827471586,"minutes":25,"mode":"pomodoro","taskId":null}]} |
| SP-FLOW | Verified | {"disp":"03:00","up":true,"running":true} |
| SP-SCHED | Verified | {"flow":["Book a dentist check-up, planned 10:00 AM – 10:10 AM. Open, or pin it to this time.","Water the plants, planned 10:10 AM – 10:20 AM. Open, or pin it to this time.","Measure the cabinet doors, planned 10:20 AM – 10:55 AM. Open, or pin it to this time. |
| SP-ESTWARN | Verified | estWarned=true toasts= |
| SP-DONESTOP | Different | tracking after completing tracked task=null (SP keeps tracking) |
| SP-ROLLUP | Verified | start parent → tracks first subtask=true; drawer: Total 30m Include |
| SP-NEST | Info | list rows after parent: {"ix":8} |
| SP-REMALERT | Verified | Due nowPing AnaDue Today 10:03 AM Done10 min1 hourTomorrowOpenStartMy DayMove to tomorrow |
| SP-REMTOMORROW | Verified | due after Move to tomorrow=2026-11-17T10:03 |
| SP-BULK | Verified | selected=2 bar=2 selected Status…InboxNext actionWaiting forSomeday / MaybeReferenceArchived Move to…No projectRefresh the kitchenLaunch the club newsletterArea: HomeA |

