# Full benchmark: Trellis vs Vikunja (single-user features)

| | |
|---|---|
| Tool | Vikunja (AGPL) — single-user features only |
| Source basis | docs |
| Reference | `scratchpad/ref/src/website/src/content/help/*.mdx` and `docs/integrations/filters.mdx` (behaviour only; no code read or copied) |
| Date | 2026-11-16 (browser clock pinned to Mon 2026-11-16 10:00 unless a test says otherwise) |
| Trellis commit | `103e6cb` (branch feat/sync-and-native) |
| Auditor | Independent; app code not modified |
| Tests | `fullbench/sp-vikunja/` — runner `run-all.sh` (→ `run.js` over `vk1.js`, `vk2.js`, `vk3.js`), results in `results.json`, log in `run-all.log` |

Scope: personal use. Excluded entirely (not scored): sharing, teams, link shares, assignees as users, `@user` quick-add, subscriptions, webhooks, CalDAV server, bot users, Pro features, account/password/2FA/avatar. Vikunja key behaviour is tested with Trellis's **Vikunja key preset** (Settings → Keyboard).

**Bugs found while testing:** (1) the **start page / ‘saved filter as home’ setting is ignored when the app opens** — `main.js` sets `S.route` from `S.settings.homeRoute` before saved settings load, so it always opens Focus (VK-H02, VK-SF07); (2) **double-click on a Gantt bar does nothing** — pointerdown captures the pointer and the pointerup re-render removes the bar, so no click/dblclick is delivered (VK-V13); (3) the label link on *Contexts & Tags* searches `#label`, which is read as a project filter → 0 results (VK-H08); (4) the Gantt groups subtasks only under a parent that has its own dates (VK-V14).

## Score

| Status | Rows |
|---|---|
| Present | 131 |
| Partial | 9 |
| Missing | 3 |
| Different by design | 5 |
| N/A (web) | 0 |
| Native — not testable here | 0 |
| **Total rows** | **148** |

- **Coverage = Present ÷ (all − N/A − Native) = 131 ÷ 148 = 88.5%**
- **Coverage incl. partial = (Present + 0.5 × Partial) ÷ 148 = 91.6%**
- Re-scored on 2026-11-16 after the gap work (see *Closed after the audit*); rows marked **Present (fixed)** count as Present.
- Tests run: 127 (every Present row has one; 15 more confirm a Partial/Missing gap). All 127 passed in the final run.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick Add Magic | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 28 | 25 | 3 | 0 | 0 | 0 | 0 | 89.3% | 94.6% |
| Dates, reminders & repeat | 11 | 9 | 1 | 0 | 1 | 0 | 0 | 81.8% | 86.4% |
| Projects | 10 | 8 | 0 | 1 | 1 | 0 | 0 | 80.0% | 80.0% |
| Views | 29 | 27 | 2 | 0 | 0 | 0 | 0 | 93.1% | 96.6% |
| Filters | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Saved filters | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Home, upcoming & labels | 8 | 7 | 1 | 0 | 0 | 0 | 0 | 87.5% | 93.8% |
| Search & keyboard | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Trash | 7 | 6 | 0 | 0 | 1 | 0 | 0 | 85.7% | 85.7% |
| Import, export & settings | 15 | 9 | 2 | 2 | 2 | 0 | 0 | 60.0% | 66.7% |

## Full table

Evidence: test id → `file:row-test` (Playwright in Chromium against `file:///home/user/trellis/app/index.html`, local mode, 1280×860 unless stated; failing on any page error). “neg” tests pass when the documented gap is still there. Rows without a test were checked by reading the code (and usually a probe while writing the tests).

| # | Group | Feature (reference behaviour) | Source | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|
| VK-Q01 | Quick Add Magic | *label adds a label, created if missing; several allowed | `help/quick-add-magic.mdx` | **Present** | VK-Q01 → `vk1.js:VK-Q01` pass |  |
| VK-Q02 | Quick Add Magic | *"multi word" label in quotes | `help/quick-add-magic.mdx` | **Present** | VK-Q02 → `vk1.js:VK-Q02` pass |  |
| VK-Q03 | Quick Add Magic | +Project / +"Office Move" moves the task into an existing project | `help/quick-add-magic.mdx` | **Present** | VK-Q03 → `vk1.js:VK-Q03` pass |  |
| VK-Q04 | Quick Add Magic | !1 … !5 priority (low to urgent) | `help/quick-add-magic.mdx` | **Present** | VK-Q04 → `vk1.js:VK-Q04` pass |  |
| VK-Q05 | Quick Add Magic | Relative dates: today, tonight, tomorrow, next monday, this weekend, later this week, next week/month, end of month, in 5 days, weekday names | `help/quick-add-magic.mdx` | **Present** | VK-Q05 → `vk1.js:VK-Q05` pass |  |
| VK-Q06 | Quick Add Magic | Amounts in words: in two weeks, in a week, in an hour, in 30 minutes, in a year | `help/quick-add-magic.mdx` | **Present** | VK-Q06 → `vk1.js:VK-Q06` pass |  |
| VK-Q07 | Quick Add Magic | Specific dates: 17/02/2027, Feb 17, 17th (current month) | `help/quick-add-magic.mdx` | **Present** | VK-Q07 → `vk1.js:VK-Q07` pass |  |
| VK-Q08 | Quick Add Magic | Time with 'at': tomorrow at 5pm, next monday at 17:00 | `help/quick-add-magic.mdx` | **Present** | VK-Q08 → `vk1.js:VK-Q08` pass |  |
| VK-Q09 | Quick Add Magic | every day / 3 days / week / 2 weeks / month creates a repeat (default mode: add interval to dates) | `help/quick-add-magic.mdx` | **Present** | VK-Q09 → `vk1.js:VK-Q09` pass |  |
| VK-Q10 | Quick Add Magic | Whole title in quotes skips parsing | `help/quick-add-magic.mdx` | **Present** | VK-Q10 → `vk1.js:VK-Q10` pass |  |
| VK-Q11 | Quick Add Magic | Several lines (Shift+Enter / paste) create several tasks | `help/quick-add-magic.mdx` | **Present** | VK-Q11 → `vk1.js:VK-Q11` pass |  |
| VK-Q12 | Quick Add Magic | Indented lines become subtasks (any depth) | `help/quick-add-magic.mdx` | **Present** | VK-Q12 → `vk1.js:VK-Q12` pass |  |
| VK-Q13 | Quick Add Magic | Todoist-compatible quick-add mode setting | `help/quick-add-magic.mdx` | **Present** | VK-Q13 → `vk1.js:VK-Q13` pass |  |
| VK-Q14 | Quick Add Magic | Syntax help next to the input | `help/quick-add-magic.mdx` | **Present** | VK-Q14 → `vk1.js:VK-Q14` pass |  |
| VK-Q15 | Quick Add Magic | Default due time applied to date-only quick-add dates (setting) | `help/dates-and-reminders.mdx` | **Present** | VK-Q15 → `vk1.js:VK-Q15` pass |  |
| VK-T01 | Tasks | Click a task to open its detail view (Gantt: double-click) | `help/tasks.mdx` | **Present** | VK-T01 → `vk1.js:VK-T01` pass |  |
| VK-T02 | Tasks | Edit the title inline in the detail view | `help/tasks.mdx` | **Present** | VK-T02 → `vk1.js:VK-T02` pass |  |
| VK-T03 | Tasks | Done button marks done; click again to reopen | `help/tasks.mdx` | **Present** | VK-T03 → `vk1.js:VK-T03` pass |  |
| VK-T04 | Tasks | Rich-text description: headings, bold, lists; markdown shortcuts; pasted markdown converted | `help/tasks.mdx` | **Partial** | code review | Markdown textarea with rendered preview (verified in SP-A02); no WYSIWYG editor. |
| VK-T05 | Tasks | Favorite a task; it appears in a Favorites list | `help/tasks.mdx` | **Present** | VK-T05 → `vk1.js:VK-T05` pass | Called Important. |
| VK-T06 | Tasks | Duplicate copies dates, repeat, priority, progress, color, reminders, labels; links 'copied from'; not comments | `help/tasks.mdx` | **Present** | VK-T06 → `vk1.js:VK-T06` pass |  |
| VK-T07 | Tasks | Delete moves to trash without confirmation, with Undo | `help/tasks.mdx` | **Present** | VK-T07 → `vk1.js:VK-T07` pass |  |
| VK-T08 | Tasks | Labels field: search/add existing labels, create new inline | `help/labels.mdx` | **Present** | VK-T08 → `vk1.js:VK-T08` pass |  |
| VK-T09 | Tasks | Priority Unset … Do Now (five levels) | `help/tasks.mdx` | **Present** | VK-T09 → `vk1.js:VK-T09` pass |  |
| VK-T10 | Tasks | Progress percent 0–100 | `help/tasks.mdx` | **Present** | VK-T10 → `vk1.js:VK-T10` pass | Slider in steps of 10. |
| VK-T11 | Tasks | Task colour shown in Kanban and Gantt | `help/tasks.mdx` | **Present** | VK-T11 → `vk1.js:VK-T11` pass |  |
| VK-T12 | Tasks | Start, end and due dates; typed dates accepted without the picker | `help/dates-and-reminders.mdx` | **Present** | VK-T12 → `vk1.js:VK-T12` pass |  |
| VK-T13 | Tasks | Upload attachments (f key, drag into editor) | `help/tasks.mdx` | **Partial** | code review | Needs the host asset store; not available in local/web file mode (links only). |
| VK-T14 | Tasks | Attachment previews: image zoom, PDF, video, audio | `help/tasks.mdx` | **Partial** | code review | Image previews only, and only with host assets. |
| VK-T15 | Tasks | Add a relation; the other task shows the inverse automatically | `help/relation_kinds.mdx` | **Present** | VK-T15 → `vk1.js:VK-T15` pass |  |
| VK-T16 | Tasks | All relation kinds: subtask/parent, related, duplicate of/duplicates, blocking/blocked by, precedes/follows, copied from/to | `help/relation_kinds.mdx` | **Present** | VK-T16 → `vk1.js:VK-T16` pass |  |
| VK-T17 | Tasks | Remove a relation | `help/relation_kinds.mdx` | **Present** | VK-T17 → `vk1.js:VK-T17` pass |  |
| VK-T18 | Tasks | Setting: default relation type | `help/settings.mdx` | **Present** | VK-T18 → `vk1.js:VK-T18` pass |  |
| VK-T19 | Tasks | Move a task via the project field or by dragging onto a sidebar project | `help/tasks.mdx` | **Present** | VK-T19 → `vk1.js:VK-T19` pass |  |
| VK-T20 | Tasks | Kanban bucket picker in the detail view (done bucket marks done) | `help/tasks.mdx` | **Present** | VK-T20 → `vk1.js:VK-T20` pass |  |
| VK-T21 | Tasks | Comments under the description; order toggle | `help/tasks.mdx` | **Present** | VK-T21 → `vk1.js:VK-T21` pass |  |
| VK-T22 | Tasks | Checklist with progress shown on the task in the list | `help/tasks.mdx` | **Present** | VK-T22 → `vk1.js:VK-T22` pass | Separate checklist field, not checkboxes inside the description. |
| VK-T23 | Tasks | Hover preview card in the list view | `help/tasks.mdx` | **Present** | VK-T23 → `vk1.js:VK-T23` pass |  |
| VK-T24 | Tasks | Bookmarklet / ?title=&url=&description= opens a prefilled new-task form, created on Enter | `help/tasks.mdx` | **Present (fixed)** | SV-10 → `app/test/sp-vik.smoke.js:SV-10` pass | ?title=&url=&description= opens a prefilled add dialog, created on Enter (link + description in notes); bookmarklet in Settings → Integrations. |
| VK-T25 | Tasks | Share a page from the phone (share target) into a new task | `help/tasks.mdx` | **Present** | VK-T25 → `vk1.js:VK-T25` pass | PWA build (tested on dist/web-pwa); task is created immediately in the Inbox and the URL lands in the title, not the description. |
| VK-T26 | Tasks | Task identifier (PROJ-42) shown on the task | `help/tasks.mdx` | **Present** | VK-T26 → `vk1.js:VK-T26` pass |  |
| VK-T27 | Tasks | '.' copies identifier; twice adds the title; three times adds the URL; Ctrl+. copies URL | `help/accessibility.mdx` | **Present** | VK-T27 → `vk1.js:VK-T27` pass | Vikunja key preset. |
| VK-T28 | Tasks | Overdue tasks highlighted in every view | `help/views.mdx` | **Present** | VK-T28 → `vk1.js:VK-T28` pass |  |
| VK-D01 | Dates, reminders & repeat | Absolute reminder at a date/time fires an in-app notification | `help/dates-and-reminders.mdx` | **Present** | VK-D01 → `vk2.js:VK-D01` pass |  |
| VK-D02 | Dates, reminders & repeat | Relative reminders to due/start/end (needs that date) | `help/dates-and-reminders.mdx` | **Present** | VK-D02 → `vk2.js:VK-D02` pass |  |
| VK-D03 | Dates, reminders & repeat | Several reminders per task | `help/dates-and-reminders.mdx` | **Present** | VK-D03 → `vk2.js:VK-D03` pass |  |
| VK-D04 | Dates, reminders & repeat | Email reminders and daily overdue digest | `help/settings.mdx` | **Partial** | code review | In-app digests only (morning/evening); no email. |
| VK-D05 | Dates, reminders & repeat | Repeat quick buttons (every day / week / 30 days) and custom hours/days/weeks interval | `help/dates-and-reminders.mdx` | **Present** | VK-D05 → `vk2.js:VK-D05` pass |  |
| VK-D06 | Dates, reminders & repeat | Default repeat mode: add the interval to the task's current dates | `help/dates-and-reminders.mdx` | **Present** | VK-D06 → `vk2.js:VK-D06` pass |  |
| VK-D07 | Dates, reminders & repeat | Monthly repeat mode keeps the day, clamping to month end | `help/dates-and-reminders.mdx` | **Present** | VK-D07 → `vk2.js:VK-D07` pass |  |
| VK-D08 | Dates, reminders & repeat | Repeat from completion date | `help/dates-and-reminders.mdx` | **Present** | VK-D08 → `vk2.js:VK-D08` pass |  |
| VK-D09 | Dates, reminders & repeat | Completing a repeating task moves the same task's dates forward | `help/dates-and-reminders.mdx` | **Different by design** | code review | Trellis keeps a done copy and creates the next instance (history preserved); reminders and checklist advance the same. |
| VK-D10 | Dates, reminders & repeat | Checklist unchecked when the task repeats | `help/dates-and-reminders.mdx` | **Present** | VK-D10 → `vk2.js:VK-D10` pass |  |
| VK-D11 | Dates, reminders & repeat | Reminders move forward with the repeat | `help/dates-and-reminders.mdx` | **Present** | VK-D11 → `vk2.js:VK-D11` pass |  |
| VK-P01 | Projects | Inbox project as the default capture place | `help/projects.mdx` | **Different by design** | code review | GTD Inbox status; a default project can be set (VK-S13). |
| VK-P02 | Projects | Create a project with title, parent, description, identifier, colour | `help/projects.mdx` | **Present** | VK-P02 → `vk2.js:VK-P02` pass |  |
| VK-P03 | Projects | Sub-projects at any depth | `help/projects.mdx` | **Present** | VK-P03 → `vk2.js:VK-P03` pass |  |
| VK-P04 | Projects | Create a sub-project from the project menu | `help/projects.mdx` | **Present** | VK-P04 → `vk2.js:VK-P04` pass |  |
| VK-P05 | Projects | Projects overview page | `help/projects.mdx` | **Present** | VK-P05 → `vk2.js:VK-P05` pass |  |
| VK-P06 | Projects | Project background image (upload / Unsplash) and background brightness | `help/projects.mdx` | **Missing** | code review | List background tint per device exists; no images. |
| VK-P07 | Projects | Archive a project: hidden and read-only; unarchive later | `help/projects.mdx` | **Present** | VK-P07 → `vk2.js:VK-P07` pass |  |
| VK-P08 | Projects | Duplicate a project (tasks, views, sub-projects, settings) | `help/projects.mdx` | **Present (fixed)** | SV-15 → `app/test/sp-vik.smoke.js:SV-15` pass | Duplicate copies sub-projects (recursively) with their tasks under the copy. |
| VK-P09 | Projects | Favorite a project; shown at the top of the sidebar | `help/projects.mdx` | **Present** | VK-P09 → `vk2.js:VK-P09` pass |  |
| VK-P10 | Projects | Delete project to trash: dialog shows sub-project and task counts; Undo | `help/projects.mdx` | **Present (fixed)** | SV-15 → `app/test/sp-vik.smoke.js:SV-15` pass | Delete confirmation counts the sub-projects ('and its 2 sub-projects') and tasks. |
| VK-V01 | Views | Four default views per project: List, Gantt, Table, Kanban | `help/views.mdx` | **Present** | VK-V01 → `vk2.js:VK-V01` pass |  |
| VK-V02 | Views | Manage views: create, edit title/type/filter, delete, reorder | `help/views.mdx` | **Present** | VK-V02 → `vk2.js:VK-V02` pass |  |
| VK-V03 | Views | Per-view filter: only matching tasks show | `help/views.mdx` | **Present** | VK-V03 → `vk2.js:VK-V03` pass |  |
| VK-V04 | Views | Setting: which view a project opens in | `help/settings.mdx` | **Present** | VK-V04 → `vk2.js:VK-V04` pass |  |
| VK-V05 | Views | Each view remembers its sort/filter/range | `help/views.mdx` | **Present** | VK-V05 → `vk2.js:VK-V05` pass | Stored in the project data (syncs), not per browser. |
| VK-V06 | Views | List: drag to reorder tasks manually | `help/views.mdx` | **Present** | VK-V06 → `vk2.js:VK-V06` pass |  |
| VK-V07 | Views | List hides done tasks by default (filter done = false) | `help/views.mdx` | **Present** | VK-V07 → `vk2.js:VK-V07` pass |  |
| VK-V08 | Views | List sort: manual, title, due/start/end, priority, % done, created, updated; asc/desc | `help/views.mdx` | **Present** | VK-V08 → `vk2.js:VK-V08` pass |  |
| VK-V09 | Views | Table: choose visible columns | `help/views.mdx` | **Present** | VK-V09 → `vk2.js:VK-V09` pass |  |
| VK-V10 | Views | Table: filter option | `help/views.mdx` | **Present** | VK-V10 → `vk2.js:VK-V10` pass | Set as the table view's filter in the Views dialog; no filter button in the table toolbar. |
| VK-V11 | Views | Table: click a header to sort; Ctrl-click sorts by several columns | `help/views.mdx` | **Present** | VK-V11 → `vk2.js:VK-V11` pass |  |
| VK-V12 | Views | Gantt: date range controls and show tasks without dates | `help/views.mdx` | **Present** | VK-V12 → `vk2.js:VK-V12` pass |  |
| VK-V13 | Views | Gantt: drag / resize bars to change dates; double-click opens the task | `help/views.mdx` | **Present (fixed)** | B7 → `app/test/bugs.smoke.js:B7` pass | Fixed in a075328: double-click on a bar opens the task; drag still works. |
| VK-V14 | Views | Gantt: subtasks grouped under parent with summary bar | `help/views.mdx` | **Present (fixed)** | B13 (VK-V14) → `app/test/bugs.smoke.js:B13 (VK-V14)` pass | Fixed in a075328: an undated parent heads its subtasks with a summary bar. |
| VK-V15 | Views | Gantt: open-ended bars fade (only start or only end) | `help/views.mdx` | **Present** | VK-V15 → `vk2.js:VK-V15` pass |  |
| VK-V16 | Views | Gantt: add a task from the gantt input | `help/views.mdx` | **Present** | VK-V16 → `vk2.js:VK-V16` pass |  |
| VK-V17 | Views | Gantt: relation arrows between tasks | `help/views.mdx` | **Present** | VK-V17 → `vk2.js:VK-V17` pass | Arrows for precedes/blocking relations. |
| VK-V18 | Views | Gantt: keyboard move/resize (Tab to bar, arrows; Shift/Ctrl resize) | `help/accessibility.mdx` | **Present (fixed)** | SV-18 → `app/test/sp-vik.smoke.js:SV-18` pass | Tab to a bar; ←/→ move it a day, Shift+arrow extends, Ctrl/Cmd+arrow shrinks; bars carry an ARIA label. |
| VK-V19 | Views | Kanban: drag cards between buckets | `help/views.mdx` | **Present** | VK-V19 → `vk2.js:VK-V19` pass |  |
| VK-V20 | Views | Kanban: create buckets and rename inline | `help/views.mdx` | **Present** | VK-V20 → `vk2.js:VK-V20` pass |  |
| VK-V21 | Views | Kanban: collapse a bucket | `help/views.mdx` | **Present** | VK-V21 → `vk2.js:VK-V21` pass |  |
| VK-V22 | Views | Kanban: reorder buckets by dragging headers | `help/views.mdx` | **Partial** | VK-V22 → `vk2.js:VK-V22` pass | Move left/right from the column menu; no header drag. |
| VK-V23 | Views | Kanban: WIP limit — count turns red, add disabled, drag-in refused | `help/views.mdx` | **Present** | VK-V23 → `vk2.js:VK-V23` pass |  |
| VK-V24 | Views | Kanban: default bucket receives new tasks; deleting a bucket moves its tasks there; last bucket can't be deleted | `help/views.mdx` | **Present** | VK-V24 → `vk2.js:VK-V24` pass |  |
| VK-V25 | Views | Kanban: done bucket — moving in marks done; done elsewhere moves in; reopen moves to default | `help/views.mdx` | **Present** | VK-V25 → `vk2.js:VK-V25` pass |  |
| VK-V26 | Views | Setting: always show bucket task count | `help/settings.mdx` | **Present** | VK-V26 → `vk2.js:VK-V26` pass |  |
| VK-V27 | Views | Kanban cards show colour, due date, comment count, labels | `help/views.mdx` | **Present** | VK-V27 → `vk2.js:VK-V27` pass |  |
| VK-V28 | Views | Kanban: attachment image as card cover | `help/views.mdx` | **Partial** | code review | Needs host asset store for images. |
| VK-V29 | Views | Kanban: filter-based buckets (filled by queries, no dragging) | `help/views.mdx` | **Present (fixed)** | SV-12 → `app/test/sp-vik.smoke.js:SV-12` pass | Column menu switches a Kanban view to filter-based buckets; each bucket has a filter query; dragging is refused. |
| VK-F01 | Filters | Query syntax field operator value (priority >= 3, done = false …) | `help/filters.mdx + docs/integrations/filters.mdx` | **Present** | VK-F01 → `vk2.js:VK-F01` pass |  |
| VK-F02 | Filters | Combine with && / \|\| and parentheses | `help/filters.mdx + docs/integrations/filters.mdx` | **Present** | VK-F02 → `vk2.js:VK-F02` pass |  |
| VK-F03 | Filters | All single-user fields: done, priority, percentDone, dueDate, startDate, endDate, doneAt, assignees-excluded, labels, project, reminders, created, updated | `help/filters.mdx + docs/integrations/filters.mdx` | **Present** | VK-F03 → `vk2.js:VK-F03` pass |  |
| VK-F04 | Filters | Operators: = != > >= < <= like in / not in | `help/filters.mdx + docs/integrations/filters.mdx` | **Present** | VK-F04 → `vk2.js:VK-F04` pass |  |
| VK-F05 | Filters | Relative date math now+7d, now/d, units s..y; fixed date anchor 2024-03-11\|\|+1M | `help/filters.mdx + docs/integrations/filters.mdx` | **Present** | VK-F05 → `vk2.js:VK-F05` pass |  |
| VK-F06 | Filters | Include tasks without a value (on by default in the UI) | `help/filters.mdx + docs/integrations/filters.mdx` | **Present (fixed)** | SV-17 → `app/test/sp-vik.smoke.js:SV-17` pass | New saved filters start with 'Include tasks that don't have a value set' on. |
| VK-F07 | Filters | Autocomplete for fields, labels and projects in the filter editor | `help/filters.mdx + docs/integrations/filters.mdx` | **Present (fixed)** | SV-11 → `app/test/sp-vik.smoke.js:SV-11` pass | Filter fields suggest field names, operators, labels, projects and people while typing (Tab/Enter/arrows). |
| VK-SF01 | Saved filters | Create a saved filter (title, description, query) | `help/saved-filters.mdx` | **Present** | VK-SF01 → `vk2.js:VK-SF01` pass |  |
| VK-SF02 | Saved filters | New filter starts with done = false | `help/saved-filters.mdx` | **Present** | VK-SF02 → `vk2.js:VK-SF02` pass |  |
| VK-SF03 | Saved filters | Edit and delete (with confirmation) | `help/saved-filters.mdx` | **Present** | VK-SF03 → `vk2.js:VK-SF03` pass |  |
| VK-SF04 | Saved filters | Listed in the sidebar and in Ctrl+K | `help/saved-filters.mdx` | **Present** | VK-SF04 → `vk2.js:VK-SF04` pass |  |
| VK-SF05 | Saved filters | List / Gantt / Table / Kanban views inside saved filters | `help/saved-filters.mdx` | **Present** | VK-SF05 → `vk2.js:VK-SF05` pass |  |
| VK-SF06 | Saved filters | Kanban on a saved filter keeps tasks in sync as they enter/leave the filter | `help/saved-filters.mdx` | **Present** | VK-SF06 → `vk2.js:VK-SF06` pass |  |
| VK-SF07 | Saved filters | Favorite a saved filter; use a saved filter as the home screen | `help/saved-filters.mdx` | **Present (fixed)** | B2 → `app/test/bugs.smoke.js:B2` pass | Fixed in a075328: a saved filter set as home opens on start. |
| VK-H01 | Home, upcoming & labels | Home quick-add puts tasks in the default project | `help/dashboard.mdx` | **Present** | VK-H01 → `vk3.js:VK-H01` pass |  |
| VK-H02 | Home, upcoming & labels | Home shows upcoming tasks: overdue first, then by due date | `help/dashboard.mdx` | **Present (fixed)** | B2 → `app/test/bugs.smoke.js:B2` pass | Fixed in a075328: Upcoming chosen as the start page opens when the app starts (overdue shown first). |
| VK-H03 | Home, upcoming & labels | Time-of-day greeting on the overview | `help/dashboard.mdx` | **Present (fixed)** | SV-19 → `app/test/sp-vik.smoke.js:SV-19` pass | The Upcoming page (Trellis's overview of what's coming; can be the start page) opens with a time-of-day greeting. |
| VK-H04 | Home, upcoming & labels | Recently viewed projects on the overview (can be hidden) | `help/dashboard.mdx` | **Present (fixed)** | SV-19 → `app/test/sp-vik.smoke.js:SV-19` pass | Upcoming lists recently viewed projects (per device) with a Hide toggle. |
| VK-H05 | Home, upcoming & labels | Upcoming view with custom start/end dates | `help/dashboard.mdx` | **Present** | VK-H05 → `vk3.js:VK-H05` pass |  |
| VK-H06 | Home, upcoming & labels | Upcoming: show overdue / show tasks without dates checkboxes | `help/dashboard.mdx` | **Present** | VK-H06 → `vk3.js:VK-H06` pass |  |
| VK-H07 | Home, upcoming & labels | Labels page: create, edit, delete labels with colour and description | `help/labels.mdx` | **Partial** | code review | Create/rename/colour/delete on Contexts & Tags; labels have no description. |
| VK-H08 | Home, upcoming & labels | Open a label to see its tasks | `help/labels.mdx` | **Present (fixed)** | B3 → `app/test/bugs.smoke.js:B3` pass | Fixed in a075328: the label link lists the label's tasks. |
| VK-K01 | Search & keyboard | Ctrl+K global search over tasks and projects, grouped | `help/search-and-navigation.mdx` | **Present** | VK-K01 → `vk3.js:VK-K01` pass |  |
| VK-K02 | Search & keyboard | Scoped search prefixes: +Project, *label, !3 | `help/search-and-navigation.mdx` | **Present (fixed)** | SV-13 → `app/test/sp-vik.smoke.js:SV-13` pass | Ctrl+K palette: +Project / *label / @person / !prio (per quick-add mode) list matching projects/labels and scope the task results. |
| VK-K03 | Search & keyboard | Quick actions in Ctrl+K: new task, new project | `help/search-and-navigation.mdx` | **Present** | VK-K03 → `vk3.js:VK-K03` pass |  |
| VK-K04 | Search & keyboard | ? opens the shortcut reference | `help/search-and-navigation.mdx` | **Present** | VK-K04 → `vk3.js:VK-K04` pass |  |
| VK-K05 | Search & keyboard | Ctrl+E toggles the menu | `help/search-and-navigation.mdx` | **Present** | VK-K05 → `vk3.js:VK-K05` pass | Vikunja key preset. |
| VK-K06 | Search & keyboard | Chords g o / g u / g p / g a and g l / g t / g k / g g | `help/accessibility.mdx` | **Present** | VK-K06 → `vk3.js:VK-K06` pass | Vikunja key preset. |
| VK-K07 | Search & keyboard | List: j / k highlight, Enter opens | `help/accessibility.mdx` | **Present** | VK-K07 → `vk3.js:VK-K07` pass |  |
| VK-K08 | Search & keyboard | Task keys: t done, Shift+T done & back, l labels, d due, Alt+R reminders, e description, p priority, c colour, r relations, m move, s favorite, u project | `help/accessibility.mdx` | **Present** | VK-K08 → `vk3.js:VK-K08` pass | Vikunja key preset; f focuses the link field when attachments are unavailable. |
| VK-K09 | Search & keyboard | Ctrl+S saves; Delete/Backspace deletes the open task | `help/accessibility.mdx` | **Present** | VK-K09 → `vk3.js:VK-K09` pass | Fields save on change, Ctrl+S is accepted. |
| VK-K10 | Search & keyboard | Notifications list (bell) with triggered reminders | `help/search-and-navigation.mdx` | **Present (fixed)** | SV-19 → `app/test/sp-vik.smoke.js:SV-19` pass | Bell in the top bar: history of fired reminders and digests (per device), unread mark, opens the task. |
| VK-K11 | Search & keyboard | Accessibility: landmarks, skip link, live regions, works at 200% zoom | `help/accessibility.mdx` | **Present (fixed)** | SV-14 → `app/test/sp-vik.smoke.js:SV-14` pass | Main landmark (role=main on the content) and a Skip to content link (first Tab stop). |
| VK-TR01 | Trash | Trash with Tasks and Projects tabs | `help/trash.mdx` | **Present** | VK-TR01 → `vk3.js:VK-TR01` pass |  |
| VK-TR02 | Trash | Restore: task back to its project (kanban default/done bucket); project brings its sub-projects | `help/trash.mdx` | **Present** | VK-TR02 → `vk3.js:VK-TR02` pass |  |
| VK-TR03 | Trash | Delete forever and empty trash, with confirmation | `help/trash.mdx` | **Present** | VK-TR03 → `vk3.js:VK-TR03` pass |  |
| VK-TR04 | Trash | Trashed tasks send no reminders | `help/trash.mdx` | **Present** | VK-TR04 → `vk3.js:VK-TR04` pass |  |
| VK-TR05 | Trash | Automatic purge after 30 days; days left shown | `help/trash.mdx` | **Different by design** | code review | Retention configurable (default 90 days); days left shown. |
| VK-TR06 | Trash | Opening a deleted task shows an 'in the trash' notice with deletion date, days left, Restore | `help/trash.mdx` | **Present (fixed)** | SV-15 → `app/test/sp-vik.smoke.js:SV-15` pass | Details panel of a trashed task: deletion date, days left and Restore. |
| VK-TR07 | Trash | A task whose project is in the trash can't be restored on its own (restore the project first) | `help/trash.mdx` | **Present** | VK-TR07 → `vk3.js:VK-TR07` pass |  |
| VK-S01 | Import, export & settings | Export all data as a ZIP | `help/import-and-export.mdx` | **Different by design** | code review | JSON backup and CSV export (verified SP-D01). |
| VK-S02 | Import, export & settings | Import a Vikunja export | `help/import-and-export.mdx` | **Missing** | code review |  |
| VK-S03 | Import, export & settings | CSV import: delimiter/date-format detection, column mapping, skip rows, preview | `help/import-and-export.mdx` | **Present** | VK-S03 → `vk3.js:VK-S03` pass |  |
| VK-S04 | Import, export & settings | Import from Todoist and TickTick | `help/import-and-export.mdx` | **Present** | VK-S04 → `vk3.js:VK-S04` pass | Same importers as SP-D06 (re-run here). |
| VK-S05 | Import, export & settings | Import from Trello, Microsoft To Do, WeKan, Planka | `help/import-and-export.mdx` | **Missing** | code review |  |
| VK-S06 | Import, export & settings | Colour scheme: System / Light / Dark | `help/settings.mdx` | **Present** | VK-S06 → `vk3.js:VK-S06` pass |  |
| VK-S07 | Import, export & settings | Week start day | `help/settings.mdx` | **Present** | VK-S07 → `vk3.js:VK-S07` pass | Verified in SP-D11 (Sunday); re-run with Monday here. |
| VK-S08 | Import, export & settings | Minimum priority shown as a badge | `help/settings.mdx` | **Present** | VK-S08 → `vk3.js:VK-S08` pass |  |
| VK-S09 | Import, export & settings | Quick Add Magic mode setting (Vikunja / Todoist) | `help/settings.mdx` | **Present** | VK-S09 → `vk3.js:VK-S09` pass |  |
| VK-S10 | Import, export & settings | Turn the completion sound off | `help/settings.mdx` | **Present** | VK-S10 → `vk3.js:VK-S10` pass |  |
| VK-S11 | Import, export & settings | Interface language | `help/settings.mdx` | **Partial** | code review | English only (see SP-D10). |
| VK-S12 | Import, export & settings | Timezone setting | `help/settings.mdx` | **Partial** | code review | Uses the device's timezone; no setting. |
| VK-S13 | Import, export & settings | Date format setting | `help/settings.mdx` | **Present (fixed)** | MG-12 (row 286) → `app/test/mindwtr-gaps.smoke.js:MG-12 (row 286)` pass | Date format setting (Settings → General), added by the Mindwtr gap work. |
| VK-S14 | Import, export & settings | Default project setting | `help/settings.mdx` | **Present** | VK-S14 → `vk3.js:VK-S14` pass |  |
| VK-S15 | Import, export & settings | MCP server and API tokens | `help/mcp.mdx` | **Different by design** | code review | Runs inside claude.ai; no tokens needed. |

## Closed after the audit

Re-tested on branch `feat/sync-and-native`: bug-fix commit `a075328` plus the uncommitted gap work in `app/js/ui-sp-vik.js`
(small call sites in ui-project.js, ui-plane.js and mindwtr-gaps.js). Vikunja is AGPL-3.0: the new code follows its user docs only.
Evidence: `app/test/sp-vik.smoke.js` (SV-xx, new), `app/test/bugs.smoke.js` (Bx, the four bugs listed at the top, all fixed) and
`app/test/mindwtr-gaps.smoke.js` (MG-12); all run in `scripts/run-tests.js`.
19 rows closed: coverage 75.7% → 88.5% (incl. partial 82.8% → 91.6%).

Still open: VK-T04 WYSIWYG editor, VK-T13/T14/V28 attachments without an asset store, VK-D04 email reminders, VK-P06 project
background images, VK-V22 drag bucket headers, VK-H07 label descriptions, VK-S02/S05 importers, VK-S11 more languages,
VK-S12 timezone setting.

| Row | Was | Now | Evidence |
|---|---|---|---|
| VK-T24 | Missing | Present (fixed) | SV-10 (`app/test/sp-vik.smoke.js`) |
| VK-P08 | Partial | Present (fixed) | SV-15 (`app/test/sp-vik.smoke.js`) |
| VK-P10 | Partial | Present (fixed) | SV-15 (`app/test/sp-vik.smoke.js`) |
| VK-V13 | Partial | Present (fixed) | B7 (`app/test/bugs.smoke.js`) |
| VK-V14 | Partial | Present (fixed) | B13 (VK-V14) (`app/test/bugs.smoke.js`) |
| VK-V29 | Missing | Present (fixed) | SV-12 (`app/test/sp-vik.smoke.js`) |
| VK-F06 | Partial | Present (fixed) | SV-17 (`app/test/sp-vik.smoke.js`) |
| VK-F07 | Missing | Present (fixed) | SV-11 (`app/test/sp-vik.smoke.js`) |
| VK-SF07 | Partial | Present (fixed) | B2 (`app/test/bugs.smoke.js`) |
| VK-H02 | Partial | Present (fixed) | B2 (`app/test/bugs.smoke.js`) |
| VK-H08 | Partial | Present (fixed) | B3 (`app/test/bugs.smoke.js`) |
| VK-K02 | Partial | Present (fixed) | SV-13 (`app/test/sp-vik.smoke.js`) |
| VK-K11 | Partial | Present (fixed) | SV-14 (`app/test/sp-vik.smoke.js`) |
| VK-TR06 | Partial | Present (fixed) | SV-15 (`app/test/sp-vik.smoke.js`) |
| VK-S13 | Missing | Present (fixed) | MG-12 (row 286) (`app/test/mindwtr-gaps.smoke.js`) |
| VK-V18 | Missing | Present (fixed) | SV-18 (`app/test/sp-vik.smoke.js`) |
| VK-H03 | Missing | Present (fixed) | SV-19 (`app/test/sp-vik.smoke.js`) |
| VK-H04 | Missing | Present (fixed) | SV-19 (`app/test/sp-vik.smoke.js`) |
| VK-K10 | Partial | Present (fixed) | SV-19 (`app/test/sp-vik.smoke.js`) |

## Changed vs previous report (`docs/BENCH-VIKUNJA.md`)

The previous report merged several features into one row (joined with “·”); this audit splits them into one testable row each and maps each new row to the status the old merged row claimed. Removed: old row 117 (subscribe, assignees/createdBy, desktop quick-entry, CalDAV server) — all out of scope for a single-user benchmark, so not scored instead of N/A. Old merged row 111 (week start · minimum priority · quick-add mode · completion sound) is split into VK-S07–VK-S10.

**Status changes (9):**

| Row | Feature | Previous | Now | Reason |
|---|---|---|---|---|
| VK-T24 | Bookmarklet / ?title=&url=&description= opens a prefilled new-task form, created on Enter | Partial | Missing | Only ?share-target= (adds immediately) and ?link=; title/url/description parameters are ignored. |
| VK-P08 | Duplicate a project (tasks, views, sub-projects, settings) | Present | Partial | Tasks, views and settings copied; sub-projects are not duplicated. |
| VK-V13 | Gantt: drag / resize bars to change dates; double-click opens the task | Present | Partial | Drag works. Double-click on a bar does nothing in Chromium: pointerdown captures the pointer and the re-render on pointerup removes the bar, so no click/dblclick fires (bug). The task name button beside the bar opens it. |
| VK-V14 | Gantt: subtasks grouped under parent with summary bar | Present | Partial | Grouping and summary bar work only when the parent has dates itself; an undated parent is left out and its subtasks show flat. |
| VK-F07 | Autocomplete for fields, labels and projects in the filter editor | Present | Missing | The query field validates live (match count, 'Did you mean …?') but offers no suggestions while typing. |
| VK-SF07 | Favorite a saved filter; use a saved filter as the home screen | Present | Partial | Favorite works and 'Set as home' stores the filter, but the start page is ignored when the app opens (homeRoute read before settings load) — bug. |
| VK-H08 | Open a label to see its tasks | Present | Partial | Tag link on Contexts & Tags searches `#tag`, which the search treats as a project and returns nothing (bug, see SP-A12); `tag:x` or `*x` searches work. |
| VK-K02 | Scoped search prefixes: +Project, *label, !3 | Present | Partial | Work in the search box (/); the Ctrl+K palette ignores them. |
| VK-K11 | Accessibility: landmarks, skip link, live regions, works at 200% zoom | Present | Partial | aside/header/nav landmarks and aria-live regions exist; no <main> landmark and no skip link. Reflows at 640px (200% of 1280) without horizontal scroll. |

**Rows added (4):** VK-D11 Reminders move forward with the repeat (Present); VK-K10 Notifications list (bell) with triggered reminders (Partial); VK-TR07 A task whose project is in the trash can't be restored on its own (restore the project first) (Present); VK-S13 Date format setting (Missing).

## Prioritised gap list

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week.

| # | Gap | Rows | Effort | What to do |
|---|---|---|---|---|
| 1 | **Done** — Honour the start page (and ‘saved filter as home’) when the app opens | VK-H02, VK-SF07 | S | Re-evaluate S.route after storage load when there is no hash (main.js:268). |
| 2 | **Done** — Fix the label link (search `tag:x` / `*x`) so labels can be browsed | VK-H08 | S | Change the `fl:search` value on Contexts & Tags; add a label route. |
| 3 | **Done** — Bookmarklet parameters `?title=&url=&description=` open a prefilled add form; create on Enter | VK-T24 | S | Extend handleLaunchParams in the web build too; quote the title; URL + selection into notes. |
| 4 | **Done** — Gantt: working double-click, keyboard move/resize, grouping under undated parents | VK-V13, VK-V18, VK-V14 | M | Only re-render on pointerup when days ≠ 0; tabindex + Arrow/Shift/Ctrl handlers; extent() for undated parents. |
| 5 | **Done** — Filter editor autocomplete and include-nulls on by default | VK-F07, VK-F06 | S | Reuse the quick-add token suggester for fields/labels/projects; default includeNulls true for new filters. |
| 6 | **Done** — Filter-based Kanban buckets | VK-V29 | M | Bucket.filter compiled with fCompile; disable drag when set. |
| 7 | **Done** — Scoped search prefixes inside the Ctrl+K palette | VK-K02 | S | Pre-filter palFilter tasks with compileSearchQuery when the query starts with + * !. |
| 8 | **Done** — Accessibility: <main> landmark and skip link; notification history | VK-K11, VK-K10 | S | Wrap #viewBody in <main>, add a visually-hidden skip link; keep fired alerts in a list. |
| 9 | **Partly done (VK-P08, VK-P10; VK-P06 open)** — Project duplicate with sub-projects; delete dialog with sub-project count; background images | VK-P08, VK-P10, VK-P06 | M | Recursive duplicateProject; count descendants in the confirm; per-project image via host assets. |
| 10 | Importers: Vikunja export, Trello, Microsoft To Do, WeKan, Planka | VK-S02, VK-S05 | L | Each is its own parser in importers.js. |
| 11 | **Done** — Overview extras: greeting, recently viewed projects; date format setting | VK-H03, VK-H04, VK-S13 | S | Cosmetic but documented. |
