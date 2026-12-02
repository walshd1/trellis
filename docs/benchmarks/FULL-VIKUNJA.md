Vikunja (single-user features): Coverage 98.0% (incl. partial 99.0%), rows 151, Present 147, Partial 3, Missing 0, Different 0, N/A 0, Native 1; bugs 3

# Full benchmark (round 10): Trellis vs Vikunja (single-user features)

| | |
|---|---|
| Tool | Vikunja (single-user features) |
| Source basis | docs (Vikunja user help pages, read in earlier rounds; behaviour only — no Vikunja source code opened) + general knowledge; outside fetches blocked this round |
| Date | 2026-12-01 (browser clock pinned to Mon 2026-11-16 10:00 UTC unless a test says otherwise; locale en-US) |
| Trellis commit | `19884b22` (frozen copy `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/superprod-vikunja/trellis`, no .git) |
| Auditor | Independent round-10 auditor; nothing written outside `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/superprod-vikunja` |
| Tests | Single runner `run-all.sh` → `run.js` over the row files (vk1–vk5.js), overrides applied by `ovr.js` (round-2 `ovr-vk.js`, round-10 `ovr10-vk.js`, `bsrv.js` (browser + real sync server), `pwa.js`, `ovr10d.js`), server-only blocks `server-run.js` (real server process, SMTP sink, local fakes; `srv.js`), `pwa-check.js`, `firstuse.js`; results `results-vikunja.json` (row id → pass/fail + message); logs in `out/`.  |

Scope: personal use. Excluded: sharing, teams, link shares, assignees, `@user` mentions, subscriptions, webhooks, bot users, Pro features, account/password/2FA/avatar. Vikunja keys use Trellis's Vikunja key preset; quick-add tests set `quickAddMode: "vikunja"`.

**Round-10 method.** Every row was tested on the frozen copy. The surviving round-1/2 suites (sp1–sp7, vk1–vk4, ovr-*.js) were re-run unchanged first; every row the builders moved up in rounds 3–9 (whose tests were lost with the round-9 folder) and every round-2 test that checked an older, partial state got a new round-10 test of our own (`ovr10*.js`, `bsrv.js`, `pwa.js`), written against the builders' current claim. Server rows ran the real sync server of the copy (`srv.js`): CalDAV, SMTP reminders/digest into our SMTP sink, the local MCP helper over stdio, the server's GitHub/Jira source runner against our fakes, /v1/fetch-ics, API tokens, presence over SSE, encrypted sync. Outside services were faked locally from their public API docs (Dropbox API v2 and GitHub REST via browser routes, Jira Cloud REST v3 and GitHub in a local HTTP fake for the server, Unsplash API) — **none verified against the real services**. Outside network access is blocked in this container, so no reference documentation was re-read this round. Harness fixes this round: the round-2 harness never actually preloaded lazy groups (`window.Lazy` is not a window property) — `h.js` now loads every group (nested ones too) while the fake clock advances; the round-2 VK-T25 test pointed at the live repo's dist/ and now uses the copy's own PWA build.

## Score

| Status | Rows |
|---|---|
| Present | 147 |
| Partial | 3 |
| Missing | 0 |
| Different by design | 0 |
| N/A (web) | 0 |
| Native — not testable here | 1 |
| **Total** | **151** |

- **Coverage** = Present ÷ (all − N/A − Native) = 147 ÷ 150 = **98.0%**
- **Coverage incl. partial** = (147 + 0.5 × 3) ÷ 150 = **99.0%**

- Row tests run: 150; passed 150. Every Present row has a test that passed in the final run. Tests that confirm a Partial/Missing gap are marked “(confirms the gap)”. Any page error fails a test; the only page errors seen were the repeat-mode bug itself (recorded, see Bugs).

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick Add Magic | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 28 | 27 | 1 | 0 | 0 | 0 | 0 | 96.4% | 98.2% |
| Dates, reminders & repeat | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 90.9% | 95.5% |
| Projects | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Views | 30 | 30 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 85.7% | 92.9% |
| Saved filters | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Home, upcoming & labels | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Search & keyboard | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Trash | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Import, export & settings | 17 | 16 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |

## Full table

Evidence: test id → `file:row-id` (Playwright Chromium on the copy's `app/index.html` over file://, local mode, 1280×860 unless stated; `bsrv.js` rows load the web app from the real sync server on http://127.0.0.1 with the real clock; `pwa.js` rows use the copy's PWA build on http://localhost). R9 = previous report's status.

| # | Group | Feature (reference behaviour) | Source | R9 | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|---|
| VK-Q01 | Quick Add Magic | *label adds a label, created if missing; several allowed | help/quick-add-magic.mdx | Present | **Present** | VK-Q01 → `vk1.js:VK-Q01` pass |  |
| VK-Q02 | Quick Add Magic | *"multi word" label in quotes | help/quick-add-magic.mdx | Present | **Present** | VK-Q02 → `vk1.js:VK-Q02` pass |  |
| VK-Q03 | Quick Add Magic | +Project / +"Office Move" moves the task into an existing project | help/quick-add-magic.mdx | Present | **Present** | VK-Q03 → `vk1.js:VK-Q03` pass |  |
| VK-Q04 | Quick Add Magic | !1 … !5 priority (low to urgent) | help/quick-add-magic.mdx | Present | **Present** | VK-Q04 → `vk1.js:VK-Q04` pass |  |
| VK-Q05 | Quick Add Magic | Relative dates: today, tonight, tomorrow, next monday, this weekend, later this week, next week/month, end of month, in 5 days, weekday names | help/quick-add-magic.mdx | Present | **Present** | VK-Q05 → `vk1.js:VK-Q05` pass |  |
| VK-Q06 | Quick Add Magic | Amounts in words: in two weeks, in a week, in an hour, in 30 minutes, in a year | help/quick-add-magic.mdx | Present | **Present** | VK-Q06 → `vk1.js:VK-Q06` pass |  |
| VK-Q07 | Quick Add Magic | Specific dates: 17/02/2027, Feb 17, 17th (current month) | help/quick-add-magic.mdx | Present | **Present** | VK-Q07 → `vk1.js:VK-Q07` pass |  |
| VK-Q08 | Quick Add Magic | Time with 'at': tomorrow at 5pm, next monday at 17:00 | help/quick-add-magic.mdx | Present | **Present** | VK-Q08 → `vk1.js:VK-Q08` pass |  |
| VK-Q09 | Quick Add Magic | every day / 3 days / week / 2 weeks / month creates a repeat (default mode: add interval to dates) | help/quick-add-magic.mdx | Present | **Present** | VK-Q09 → `vk1.js:VK-Q09` pass |  |
| VK-Q10 | Quick Add Magic | Whole title in quotes skips parsing | help/quick-add-magic.mdx | Present | **Present** | VK-Q10 → `vk1.js:VK-Q10` pass |  |
| VK-Q11 | Quick Add Magic | Several lines (Shift+Enter / paste) create several tasks | help/quick-add-magic.mdx | Present | **Present** | VK-Q11 → `ovr10-vk.js:VK-Q11` pass | Pasting 2+ lines asks first (Add N tasks / Add as one task / Edit in the box); Vikunja adds them directly. Shift+Enter lines create tasks directly. |
| VK-Q12 | Quick Add Magic | Indented lines become subtasks (any depth) | help/quick-add-magic.mdx | Present | **Present** | VK-Q12 → `vk1.js:VK-Q12` pass |  |
| VK-Q13 | Quick Add Magic | Todoist-compatible quick-add mode setting | help/quick-add-magic.mdx | Present | **Present** | VK-Q13 → `vk1.js:VK-Q13` pass |  |
| VK-Q14 | Quick Add Magic | Syntax help next to the input | help/quick-add-magic.mdx | Present | **Present** | VK-Q14 → `vk1.js:VK-Q14` pass |  |
| VK-Q15 | Quick Add Magic | Default due time applied to date-only quick-add dates (setting) | help/dates-and-reminders.mdx | Present | **Present** | VK-Q15 → `vk1.js:VK-Q15` pass |  |
| VK-T01 | Tasks | Click a task to open its detail view (Gantt: double-click) | help/tasks.mdx | Present | **Present** | VK-T01 → `vk1.js:VK-T01` pass |  |
| VK-T02 | Tasks | Edit the title inline in the detail view | help/tasks.mdx | Present | **Present** | VK-T02 → `vk1.js:VK-T02` pass |  |
| VK-T03 | Tasks | Done button marks done; click again to reopen | help/tasks.mdx | Present | **Present** | VK-T03 → `vk1.js:VK-T03` pass |  |
| VK-T04 | Tasks | Rich-text description: headings, bold, lists; markdown shortcuts; pasted markdown converted | help/tasks.mdx | Present | **Present** | VK-T04 → `ovr10-vk.js:VK-T04` pass |  |
| VK-T05 | Tasks | Favorite a task; it appears in a Favorites list | help/tasks.mdx | Present | **Present** | VK-T05 → `vk1.js:VK-T05` pass | Called Important. |
| VK-T06 | Tasks | Duplicate copies dates, repeat, priority, progress, color, reminders, labels; links 'copied from'; not comments | help/tasks.mdx | Present | **Present** | VK-T06 → `vk1.js:VK-T06` pass |  |
| VK-T07 | Tasks | Delete moves to trash without confirmation, with Undo | help/tasks.mdx | Present | **Present** | VK-T07 → `vk1.js:VK-T07` pass |  |
| VK-T08 | Tasks | Labels field: search/add existing labels, create new inline | help/labels.mdx | Present | **Present** | VK-T08 → `vk1.js:VK-T08` pass |  |
| VK-T09 | Tasks | Priority Unset … Do Now (five levels) | help/tasks.mdx | Present | **Present** | VK-T09 → `vk1.js:VK-T09` pass |  |
| VK-T10 | Tasks | Progress percent 0–100 | help/tasks.mdx | Present | **Present** | VK-T10 → `vk1.js:VK-T10` pass | Slider in steps of 10. |
| VK-T11 | Tasks | Task colour shown in Kanban and Gantt | help/tasks.mdx | Present | **Present** | VK-T11 → `vk1.js:VK-T11` pass |  |
| VK-T12 | Tasks | Start, end and due dates; typed dates accepted without the picker | help/dates-and-reminders.mdx | Present | **Present** | VK-T12 → `vk1.js:VK-T12` pass |  |
| VK-T13 | Tasks | Upload attachments (f key, drag into editor) | help/tasks.mdx | Present | **Partial** | VK-T13 → `ovr10-vk.js:VK-T13` pass (confirms the gap) | Upload button and dropping a file on the open task work; the Vikunja 'f' key does nothing (it focuses the non-focusable #d-file-l label text, so no file picker opens). |
| VK-T14 | Tasks | Attachment previews: image zoom, PDF, video, audio | help/tasks.mdx | Present | **Present** | VK-T14 → `ovr10-vk.js:VK-T14` pass |  |
| VK-T15 | Tasks | Add a relation; the other task shows the inverse automatically | help/relation_kinds.mdx | Present | **Present** | VK-T15 → `vk1.js:VK-T15` pass |  |
| VK-T16 | Tasks | All relation kinds: subtask/parent, related, duplicate of/duplicates, blocking/blocked by, precedes/follows, copied from/to | help/relation_kinds.mdx | Present | **Present** | VK-T16 → `vk1.js:VK-T16` pass |  |
| VK-T17 | Tasks | Remove a relation | help/relation_kinds.mdx | Present | **Present** | VK-T17 → `vk1.js:VK-T17` pass |  |
| VK-T18 | Tasks | Setting: default relation type | help/settings.mdx | Present | **Present** | VK-T18 → `vk1.js:VK-T18` pass |  |
| VK-T19 | Tasks | Move a task via the project field or by dragging onto a sidebar project | help/tasks.mdx | Present | **Present** | VK-T19 → `vk1.js:VK-T19` pass |  |
| VK-T20 | Tasks | Kanban bucket picker in the detail view (done bucket marks done) | help/tasks.mdx | Present | **Present** | VK-T20 → `vk1.js:VK-T20` pass |  |
| VK-T21 | Tasks | Comments under the description; order toggle | help/tasks.mdx | Present | **Present** | VK-T21 → `vk1.js:VK-T21` pass |  |
| VK-T22 | Tasks | Checklist with progress shown on the task in the list | help/tasks.mdx | Present | **Present** | VK-T22 → `vk1.js:VK-T22` pass | Separate checklist field, not checkboxes inside the description. |
| VK-T23 | Tasks | Hover preview card in the list view | help/tasks.mdx | Present | **Present** | VK-T23 → `vk1.js:VK-T23` pass |  |
| VK-T24 | Tasks | Bookmarklet / ?title=&url=&description= opens a prefilled new-task form, created on Enter | help/tasks.mdx | Present | **Present** | VK-T24 → `ovr-vk.js:VK-T24` pass | Link goes into the notes and the task's links (not 'at the top of the description' rich text); title parsed with quick-add syntax. |
| VK-T25 | Tasks | Share a page from the phone (share target) into a new task | help/tasks.mdx | Present | **Present** | VK-T25 → `pwa.js:VK-T25` pass | PWA build (dist/web-pwa of the frozen copy, served on http://localhost); task created in the Inbox, the URL lands in the title/links. |
| VK-T26 | Tasks | Task identifier (PROJ-42) shown on the task | help/tasks.mdx | Present | **Present** | VK-T26 → `vk1.js:VK-T26` pass |  |
| VK-T27 | Tasks | '.' copies identifier; twice adds the title; three times adds the URL; Ctrl+. copies URL | help/accessibility.mdx | Present | **Present** | VK-T27 → `vk1.js:VK-T27` pass | Vikunja key preset. |
| VK-T28 | Tasks | Overdue tasks highlighted in every view | help/views.mdx | Present | **Present** | VK-T28 → `vk1.js:VK-T28` pass |  |
| VK-D01 | Dates, reminders & repeat | Absolute reminder at a date/time fires an in-app notification | help/dates-and-reminders.mdx | Present | **Present** | VK-D01 → `vk2.js:VK-D01` pass |  |
| VK-D02 | Dates, reminders & repeat | Relative reminders to due/start/end (needs that date) | help/dates-and-reminders.mdx | Present | **Present** | VK-D02 → `vk2.js:VK-D02` pass |  |
| VK-D03 | Dates, reminders & repeat | Several reminders per task | help/dates-and-reminders.mdx | Present | **Present** | VK-D03 → `vk2.js:VK-D03` pass |  |
| VK-D04 | Dates, reminders & repeat | Email reminders and daily overdue digest | help/settings.mdx | Present | **Present** | VK-D04 → `bsrv.js:VK-D04` pass; `server-run.js:EMAIL` pass |  |
| VK-D05 | Dates, reminders & repeat | Repeat quick buttons (every day / week / 30 days) and custom hours/days/weeks interval | help/dates-and-reminders.mdx | Present | **Present** | VK-D05 → `vk2.js:VK-D05` pass |  |
| VK-D06 | Dates, reminders & repeat | Default repeat mode: add the interval to the task's current dates | help/dates-and-reminders.mdx | Present | **Present** | VK-D06 → `vk2.js:VK-D06` pass |  |
| VK-D07 | Dates, reminders & repeat | Monthly repeat mode keeps the day, clamping to month end | help/dates-and-reminders.mdx | Present | **Present** | VK-D07 → `vk2.js:VK-D07` pass |  |
| VK-D08 | Dates, reminders & repeat | Repeat from completion date | help/dates-and-reminders.mdx | Present | **Present** | VK-D08 → `vk2.js:VK-D08` pass |  |
| VK-D09 | Dates, reminders & repeat | Completing a repeating task moves the same task's dates forward | help/dates-and-reminders.mdx | Present | **Partial** | VK-D09 → `ovr10-vk.js:VK-D09` pass (confirms the gap) | BUG: Task → Repeat mode 'Move this task's dates forward' throws (ReferenceError: MODES is not defined), so an existing repeat can't be switched; reachable only via Settings → default repeat mode = in place (new repeats), where completing moves the same task forward. |
| VK-D10 | Dates, reminders & repeat | Checklist unchecked when the task repeats | help/dates-and-reminders.mdx | Present | **Present** | VK-D10 → `vk2.js:VK-D10` pass |  |
| VK-D11 | Dates, reminders & repeat | Reminders move forward with the repeat | help/dates-and-reminders.mdx | Present | **Present** | VK-D11 → `vk2.js:VK-D11` pass |  |
| VK-P01 | Projects | Inbox project as the default capture place | help/projects.mdx | Different by design | **Present** | VK-P01 → `ovr10d.js:VK-P01` pass | Opt-in project mode (Settings → General → Inbox works as: a project); default stays the GTD Inbox status. |
| VK-P02 | Projects | Create a project with title, parent, description, identifier, colour | help/projects.mdx | Present | **Present** | VK-P02 → `vk2.js:VK-P02` pass |  |
| VK-P03 | Projects | Sub-projects at any depth | help/projects.mdx | Present | **Present** | VK-P03 → `vk2.js:VK-P03` pass |  |
| VK-P04 | Projects | Create a sub-project from the project menu | help/projects.mdx | Present | **Present** | VK-P04 → `vk2.js:VK-P04` pass |  |
| VK-P05 | Projects | Projects overview page | help/projects.mdx | Present | **Present** | VK-P05 → `vk2.js:VK-P05` pass |  |
| VK-P06 | Projects | Project background image (upload / Unsplash) and background brightness | help/projects.mdx | Present | **Present** | VK-P06 → `ovr10-vk.js:VK-P06` pass | Unsplash checked only against the auditor's fake of the Unsplash API (browser route), not the real service; server proxy path not re-run. |
| VK-P07 | Projects | Archive a project: hidden and read-only; unarchive later | help/projects.mdx | Present | **Present** | VK-P07 → `vk2.js:VK-P07` pass |  |
| VK-P08 | Projects | Duplicate a project (tasks, views, sub-projects, settings) | help/projects.mdx | Present | **Present** | VK-P08 → `ovr-vk.js:VK-P08` pass |  |
| VK-P09 | Projects | Favorite a project; shown at the top of the sidebar | help/projects.mdx | Present | **Present** | VK-P09 → `vk2.js:VK-P09` pass |  |
| VK-P10 | Projects | Delete project to trash: dialog shows sub-project and task counts; Undo | help/projects.mdx | Present | **Present** | VK-P10 → `ovr10-vk.js:VK-P10` pass |  |
| VK-V01 | Views | Four default views per project: List, Gantt, Table, Kanban | help/views.mdx | Present | **Present** | VK-V01 → `vk2.js:VK-V01` pass |  |
| VK-V02 | Views | Manage views: create, edit title/type/filter, delete, reorder | help/views.mdx | Present | **Present** | VK-V02 → `vk2.js:VK-V02` pass |  |
| VK-V03 | Views | Per-view filter: only matching tasks show | help/views.mdx | Present | **Present** | VK-V03 → `vk2.js:VK-V03` pass |  |
| VK-V04 | Views | Setting: which view a project opens in | help/settings.mdx | Present | **Present** | VK-V04 → `vk2.js:VK-V04` pass |  |
| VK-V05 | Views | Each view remembers its sort/filter/range | help/views.mdx | Present | **Present** | VK-V05 → `vk2.js:VK-V05` pass | Stored in the project data (syncs), not per browser. |
| VK-V06 | Views | List: drag to reorder tasks manually | help/views.mdx | Present | **Present** | VK-V06 → `vk2.js:VK-V06` pass |  |
| VK-V07 | Views | List hides done tasks by default (filter done = false) | help/views.mdx | Present | **Present** | VK-V07 → `vk2.js:VK-V07` pass |  |
| VK-V08 | Views | List sort: manual, title, due/start/end, priority, % done, created, updated; asc/desc | help/views.mdx | Present | **Present** | VK-V08 → `vk2.js:VK-V08` pass |  |
| VK-V09 | Views | Table: choose visible columns | help/views.mdx | Present | **Present** | VK-V09 → `vk2.js:VK-V09` pass |  |
| VK-V10 | Views | Table: filter option | help/views.mdx | Present | **Present** | VK-V10 → `vk2.js:VK-V10` pass | Set as the table view's filter in the Views dialog; no filter button in the table toolbar. |
| VK-V11 | Views | Table: click a header to sort; Ctrl-click sorts by several columns | help/views.mdx | Present | **Present** | VK-V11 → `vk2.js:VK-V11` pass |  |
| VK-V12 | Views | Gantt: date range controls and show tasks without dates | help/views.mdx | Present | **Present** | VK-V12 → `vk2.js:VK-V12` pass |  |
| VK-V13 | Views | Gantt: drag / resize bars to change dates; double-click opens the task | help/views.mdx | Present | **Present** | VK-V13 → `ovr-vk.js:VK-V13` pass |  |
| VK-V14 | Views | Gantt: subtasks grouped under parent with summary bar | help/views.mdx | Present | **Present** | VK-V14 → `ovr-vk.js:VK-V14` pass |  |
| VK-V15 | Views | Gantt: open-ended bars fade (only start or only end) | help/views.mdx | Present | **Present** | VK-V15 → `vk2.js:VK-V15` pass |  |
| VK-V16 | Views | Gantt: add a task from the gantt input | help/views.mdx | Present | **Present** | VK-V16 → `vk2.js:VK-V16` pass |  |
| VK-V17 | Views | Gantt: relation arrows between tasks | help/views.mdx | Present | **Present** | VK-V17 → `vk2.js:VK-V17` pass | Arrows for precedes/blocking relations. |
| VK-V18 | Views | Gantt: keyboard move/resize (Tab to bar, arrows; Shift/Ctrl resize) | help/accessibility.mdx | Present | **Present** | VK-V18 → `ovr-vk.js:VK-V18` pass |  |
| VK-V19 | Views | Kanban: drag cards between buckets | help/views.mdx | Present | **Present** | VK-V19 → `vk2.js:VK-V19` pass |  |
| VK-V20 | Views | Kanban: create buckets and rename inline | help/views.mdx | Present | **Present** | VK-V20 → `vk2.js:VK-V20` pass |  |
| VK-V21 | Views | Kanban: collapse a bucket | help/views.mdx | Present | **Present** | VK-V21 → `vk2.js:VK-V21` pass |  |
| VK-V22 | Views | Kanban: reorder buckets by dragging headers | help/views.mdx | Present | **Present** | VK-V22 → `ovr10-vk.js:VK-V22` pass |  |
| VK-V23 | Views | Kanban: WIP limit — count turns red, add disabled, drag-in refused | help/views.mdx | Present | **Present** | VK-V23 → `vk2.js:VK-V23` pass |  |
| VK-V24 | Views | Kanban: default bucket receives new tasks; deleting a bucket moves its tasks there; last bucket can't be deleted | help/views.mdx | Present | **Present** | VK-V24 → `vk2.js:VK-V24` pass |  |
| VK-V25 | Views | Kanban: done bucket — moving in marks done; done elsewhere moves in; reopen moves to default | help/views.mdx | Present | **Present** | VK-V25 → `vk2.js:VK-V25` pass |  |
| VK-V26 | Views | Setting: always show bucket task count | help/settings.mdx | Present | **Present** | VK-V26 → `vk2.js:VK-V26` pass |  |
| VK-V27 | Views | Kanban cards show colour, due date, comment count, labels | help/views.mdx | Present | **Present** | VK-V27 → `vk2.js:VK-V27` pass |  |
| VK-V28 | Views | Kanban: attachment image as card cover | help/views.mdx | Present | **Present** | VK-V28 → `ovr-vk.js:VK-V28` pass | Cover chosen with the Cover button on an image attachment (local attachments now work without the host asset store). |
| VK-V29 | Views | Kanban: filter-based buckets (filled by queries, no dragging) | help/views.mdx | Present | **Present** | VK-V29 → `ovr-vk.js:VK-V29` pass |  |
| VK-F01 | Filters | Query syntax field operator value (priority >= 3, done = false …) | help/filters.mdx + docs/integrations/filters.mdx | Present | **Present** | VK-F01 → `vk2.js:VK-F01` pass |  |
| VK-F02 | Filters | Combine with && / \|\| and parentheses | help/filters.mdx + docs/integrations/filters.mdx | Present | **Present** | VK-F02 → `vk2.js:VK-F02` pass |  |
| VK-F03 | Filters | All single-user fields: done, priority, percentDone, dueDate, startDate, endDate, doneAt, assignees-excluded, labels, project, reminders, created, updated | help/filters.mdx + docs/integrations/filters.mdx | Present | **Present** | VK-F03 → `vk2.js:VK-F03` pass |  |
| VK-F04 | Filters | Operators: = != > >= < <= like in / not in | help/filters.mdx + docs/integrations/filters.mdx | Present | **Present** | VK-F04 → `vk2.js:VK-F04` pass |  |
| VK-F05 | Filters | Relative date math now+7d, now/d, units s..y; fixed date anchor 2024-03-11\|\|+1M | help/filters.mdx + docs/integrations/filters.mdx | Present | **Present** | VK-F05 → `vk2.js:VK-F05` pass |  |
| VK-F06 | Filters | Include tasks without a value (on by default in the UI) | help/filters.mdx + docs/integrations/filters.mdx | Present | **Partial** | VK-F06 → `ovr10-vk.js:VK-F06` pass (confirms the gap) | The option exists and works, but a new saved filter starts with it OFF (deliberate change for Plane parity; js/projects/project-pages.js comment). Vikunja starts it ON. |
| VK-F07 | Filters | Autocomplete for fields, labels and projects in the filter editor | help/filters.mdx + docs/integrations/filters.mdx | Present | **Present** | VK-F07 → `ovr-vk.js:VK-F07` pass |  |
| VK-SF01 | Saved filters | Create a saved filter (title, description, query) | help/saved-filters.mdx | Present | **Present** | VK-SF01 → `vk2.js:VK-SF01` pass |  |
| VK-SF02 | Saved filters | New filter starts with done = false | help/saved-filters.mdx | Present | **Present** | VK-SF02 → `vk2.js:VK-SF02` pass |  |
| VK-SF03 | Saved filters | Edit and delete (with confirmation) | help/saved-filters.mdx | Present | **Present** | VK-SF03 → `vk2.js:VK-SF03` pass |  |
| VK-SF04 | Saved filters | Listed in the sidebar and in Ctrl+K | help/saved-filters.mdx | Present | **Present** | VK-SF04 → `vk2.js:VK-SF04` pass |  |
| VK-SF05 | Saved filters | List / Gantt / Table / Kanban views inside saved filters | help/saved-filters.mdx | Present | **Present** | VK-SF05 → `vk2.js:VK-SF05` pass |  |
| VK-SF06 | Saved filters | Kanban on a saved filter keeps tasks in sync as they enter/leave the filter | help/saved-filters.mdx | Present | **Present** | VK-SF06 → `vk2.js:VK-SF06` pass |  |
| VK-SF07 | Saved filters | Favorite a saved filter; use a saved filter as the home screen | help/saved-filters.mdx | Present | **Present** | VK-SF07 → `ovr-vk.js:VK-SF07` pass |  |
| VK-H01 | Home, upcoming & labels | Home quick-add puts tasks in the default project | help/dashboard.mdx | Present | **Present** | VK-H01 → `vk3.js:VK-H01` pass |  |
| VK-H02 | Home, upcoming & labels | Home shows upcoming tasks: overdue first, then by due date | help/dashboard.mdx | Present | **Present** | VK-H02 → `ovr-vk.js:VK-H02` pass | Opt-in: Upcoming must be chosen as the start page (default start page is Focus). |
| VK-H03 | Home, upcoming & labels | Time-of-day greeting on the overview | help/dashboard.mdx | Present | **Present** | VK-H03 → `ovr-vk.js:VK-H03` pass | Greeting sits on the Upcoming page (Trellis's equivalent of the Vikunja overview); no daily-rotating phrasing. |
| VK-H04 | Home, upcoming & labels | Recently viewed projects on the overview (can be hidden) | help/dashboard.mdx | Present | **Present** | VK-H04 → `ovr-vk.js:VK-H04` pass | Hide toggle is per device on the page itself (Vikunja: a settings switch). |
| VK-H05 | Home, upcoming & labels | Upcoming view with custom start/end dates | help/dashboard.mdx | Present | **Present** | VK-H05 → `vk3.js:VK-H05` pass |  |
| VK-H06 | Home, upcoming & labels | Upcoming: show overdue / show tasks without dates checkboxes | help/dashboard.mdx | Present | **Present** | VK-H06 → `vk3.js:VK-H06` pass |  |
| VK-H07 | Home, upcoming & labels | Labels page: create, edit, delete labels with colour and description | help/labels.mdx | Present | **Present** | VK-H07 → `ovr10-vk.js:VK-H07` pass |  |
| VK-H08 | Home, upcoming & labels | Open a label to see its tasks | help/labels.mdx | Present | **Present** | VK-H08 → `ovr-vk.js:VK-H08` pass | Label link opens a tag search result list rather than a dedicated label page. |
| VK-K01 | Search & keyboard | Ctrl+K global search over tasks and projects, grouped | help/search-and-navigation.mdx | Present | **Present** | VK-K01 → `vk3.js:VK-K01` pass |  |
| VK-K02 | Search & keyboard | Scoped search prefixes: +Project, *label, !3 | help/search-and-navigation.mdx | Present | **Present** | VK-K02 → `ovr-vk.js:VK-K02` pass |  |
| VK-K03 | Search & keyboard | Quick actions in Ctrl+K: new task, new project | help/search-and-navigation.mdx | Present | **Present** | VK-K03 → `ovr10-vk.js:VK-K03` pass |  |
| VK-K04 | Search & keyboard | ? opens the shortcut reference | help/search-and-navigation.mdx | Present | **Present** | VK-K04 → `vk3.js:VK-K04` pass |  |
| VK-K05 | Search & keyboard | Ctrl+E toggles the menu | help/search-and-navigation.mdx | Present | **Present** | VK-K05 → `vk3.js:VK-K05` pass | Vikunja key preset. |
| VK-K06 | Search & keyboard | Chords g o / g u / g p / g a and g l / g t / g k / g g | help/accessibility.mdx | Present | **Present** | VK-K06 → `vk3.js:VK-K06` pass | Vikunja key preset. |
| VK-K07 | Search & keyboard | List: j / k highlight, Enter opens | help/accessibility.mdx | Present | **Present** | VK-K07 → `vk3.js:VK-K07` pass |  |
| VK-K08 | Search & keyboard | Task keys: t done, Shift+T done & back, l labels, d due, Alt+R reminders, e description, p priority, c colour, r relations, m move, s favorite, u project | help/accessibility.mdx | Present | **Present** | VK-K08 → `vk3.js:VK-K08` pass | Vikunja key preset; f focuses the link field when attachments are unavailable. |
| VK-K09 | Search & keyboard | Ctrl+S saves; Delete/Backspace deletes the open task | help/accessibility.mdx | Present | **Present** | VK-K09 → `vk3.js:VK-K09` pass | Fields save on change, Ctrl+S is accepted. |
| VK-K10 | Search & keyboard | Notifications list (bell) with triggered reminders | help/search-and-navigation.mdx | Present | **Present** | VK-K10 → `ovr-vk.js:VK-K10` pass | History kept per device (not synced). |
| VK-K11 | Search & keyboard | Accessibility: landmarks, skip link, live regions, works at 200% zoom | help/accessibility.mdx | Present | **Present** | VK-K11 → `ovr-vk.js:VK-K11` pass |  |
| VK-TR01 | Trash | Trash with Tasks and Projects tabs | help/trash.mdx | Present | **Present** | VK-TR01 → `vk3.js:VK-TR01` pass |  |
| VK-TR02 | Trash | Restore: task back to its project (kanban default/done bucket); project brings its sub-projects | help/trash.mdx | Present | **Present** | VK-TR02 → `vk3.js:VK-TR02` pass |  |
| VK-TR03 | Trash | Delete forever and empty trash, with confirmation | help/trash.mdx | Present | **Present** | VK-TR03 → `vk3.js:VK-TR03` pass |  |
| VK-TR04 | Trash | Trashed tasks send no reminders | help/trash.mdx | Present | **Present** | VK-TR04 → `vk3.js:VK-TR04` pass |  |
| VK-TR05 | Trash | Automatic purge after 30 days; days left shown | help/trash.mdx | Present | **Present** | VK-TR05 → `ovr10-vk.js:VK-TR05` pass | Default 90 days; 30-day preset (Vikunja always 30). |
| VK-TR06 | Trash | Opening a deleted task shows an 'in the trash' notice with deletion date, days left, Restore | help/trash.mdx | Present | **Present** | VK-TR06 → `ovr-vk.js:VK-TR06` pass |  |
| VK-TR07 | Trash | A task whose project is in the trash can't be restored on its own (restore the project first) | help/trash.mdx | Present | **Present** | VK-TR07 → `vk3.js:VK-TR07` pass |  |
| VK-S01 | Import, export & settings | Export all data as a ZIP | help/import-and-export.mdx | Present | **Present** | VK-S01 → `ovr10-vk.js:VK-S01` pass |  |
| VK-S02 | Import, export & settings | Import a Vikunja export | help/import-and-export.mdx | Present | **Present** | VK-S02 → `ovr10-vk.js:VK-S02` pass |  |
| VK-S03 | Import, export & settings | CSV import: delimiter/date-format detection, column mapping, skip rows, preview | help/import-and-export.mdx | Present | **Present** | VK-S03 → `vk3.js:VK-S03` pass |  |
| VK-S04 | Import, export & settings | Import from Todoist and TickTick | help/import-and-export.mdx | Present | **Present** | VK-S04 → `vk3.js:VK-S04` pass | Same importers as SP-D06 (re-run here). |
| VK-S05 | Import, export & settings | Import from Trello, Microsoft To Do, WeKan, Planka | help/import-and-export.mdx | Present | **Present** | VK-S05 → `ovr10-vk.js:VK-S05` pass | Sign-in imports (Trello / Microsoft) not re-run this round; files only. |
| VK-S06 | Import, export & settings | Colour scheme: System / Light / Dark | help/settings.mdx | Present | **Present** | VK-S06 → `vk3.js:VK-S06` pass |  |
| VK-S07 | Import, export & settings | Week start day | help/settings.mdx | Present | **Present** | VK-S07 → `vk3.js:VK-S07` pass | Verified in SP-D11 (Sunday); re-run with Monday here. |
| VK-S08 | Import, export & settings | Minimum priority shown as a badge | help/settings.mdx | Present | **Present** | VK-S08 → `vk3.js:VK-S08` pass |  |
| VK-S09 | Import, export & settings | Quick Add Magic mode setting (Vikunja / Todoist) | help/settings.mdx | Present | **Present** | VK-S09 → `vk3.js:VK-S09` pass |  |
| VK-S10 | Import, export & settings | Turn the completion sound off | help/settings.mdx | Present | **Present** | VK-S10 → `vk3.js:VK-S10` pass |  |
| VK-S11 | Import, export & settings | Interface language | help/settings.mdx | Present | **Present** | VK-S11 → `ovr10-vk.js:VK-S11` pass | Same picker as SP-D10. |
| VK-S12 | Import, export & settings | Timezone setting | help/settings.mdx | Present | **Present** | VK-S12 → `ovr10-vk.js:VK-S12` pass |  |
| VK-S13 | Import, export & settings | Date format setting | help/settings.mdx | Present | **Present** | VK-S13 → `ovr-vk.js:VK-S13` pass | Applies to dates beyond the coming week; relative names (Today, Tomorrow, weekday) stay. |
| VK-S14 | Import, export & settings | Default project setting | help/settings.mdx | Present | **Present** | VK-S14 → `vk3.js:VK-S14` pass |  |
| VK-S15 | Import, export & settings | MCP server and API tokens | help/mcp.mdx | Partial | **Present** | VK-S15 → `bsrv.js:VK-S15` pass | Three scopes (read/write/capture) + project limit + expiry vs Vikunja's per-route permissions. |
| VK-X01 | Import, export & settings | Desktop app: global-shortcut quick-entry window and system tray | help/desktop.mdx | Native — not testable here | **Native — not testable here** | no browser test (status by review) | desktop/src-tauri/src/lib.rs registers a global quick-capture shortcut (default Ctrl/Cmd+Shift+Space), a Quick capture window and a tray menu; Tauri build can't run in this container. |
| VK-X02 | Import, export & settings | CalDAV: sync your tasks with CalDAV to-do apps (Tasks.org, Thunderbird, Apple Reminders) | help (CalDAV) / general knowledge | Present | **Present** | VK-X02 → `ovr10c-sp.js:VK-X02` pass; `server-run.js:CALDAV` pass | Self-hosted sync server /dav/ VTODO collections per project; real server run. |
| VK-X03 | Views | Vikunja layout: task details in a modal over the list; labels as coloured pills; priority label only from High up | Vikunja web UI (knowledge-based) | Partial | **Present** | VK-X03 → `ovr10-vk.js:VK-X03` pass |  |

## Changed vs previous report

| Row | R9 | Round 10 | Reason |
|---|---|---|---|
| VK-T13 | Present | **Partial** | Upload and drop-to-attach work, but the Vikunja 'f' key doesn't open the upload (it focuses a non-focusable label) (`ovr10-vk.js:VK-T13`). |
| VK-D09 | Present | **Partial** | Same broken Repeat mode menu as SP-R04 (`MODES is not defined`); in-place repeats work only via the default-repeat-mode setting for new repeats (`ovr10-vk.js:VK-D09`). |
| VK-P01 | Different by design | **Present** | Inbox mode 'a project' (opt-in) makes the Inbox a real, renamable project that receives quick-add tasks (`ovr10d.js:VK-P01`). |
| VK-F06 | Present | **Partial** | New saved filters now start with 'Include tasks without a value' OFF (deliberate change for Plane); Vikunja starts it ON. The option works (`ovr10-vk.js:VK-F06`). |
| VK-S15 | Partial | **Present** | Round 9 scored Partial (token shown as “[redacted]”). Confirmed fixed: the one-time token sits in a read-only field, Copy copies the real token, read scope reads but can't write, revoke → 401 (`bsrv.js:VK-S15`, real server). |
| VK-X03 | Partial | **Present** | Round 9 scored Partial (label pill colours / P-chip). Confirmed fixed: pills in the label colour, '! Urgent' only from High up, no Trellis P-chip, ~300 px sidebar, details centred over the list (`ovr10-vk.js:VK-X03`). |

Rows added/removed: none. The checklist was re-checked against Vikunja's single-user help topics (quick add magic, tasks, dates/reminders/repeats, projects, views, filters, saved filters, home/upcoming/labels, search/keys, trash, import/export/settings, CalDAV, layout); no personal-use feature was found missing from it.

## N/A and Native rows — PWA possibility

- VK-X01 (Native — not testable here): Desktop app: global-shortcut quick-entry window and system tray. PWA: partial (manifest shortcuts, launch_handler/protocol handler for a quick-entry URL; no global hotkey, no tray)

## Other checks

- **First use without `Lazy.loadAll`** (`firstuse.js` → `out/firstuse-layout.json`): 21 lazily loaded pages/dialogs opened cold (Planner, Worklog, Finish day, Boards, Habits, Progress, Summary, Focus, Calendar, Trash, Tags, Settings → Time/Data/Sync/Keyboard/Quick add, project Gantt/Kanban/Table, New saved filter): all rendered, no "didn't load" toast, 0 page errors. The round-2/3 row suites were also first run with no preloading (`out/base-*.log`, an older harness whose preload silently did nothing): everything that failed there was either a deliberate round-2 "gap" check now superseded, or a test that called a lazy global directly (Importers), not a first-use failure.
- **400 px light/dark sweep** in the Trellis, Super Productivity-style and Vikunja-style looks (10 pages + the task panel each): no horizontal overflow, no page errors.
- **PWA build** (`node scripts/build-web.js pwa` in the copy → `trellis/dist/web-pwa`, served on http://localhost; `pwa-check.js` → `out/pwa-check.json`): service worker controls the page: true; reload while offline works: true; manifest has share_target true, protocol_handlers true, file_handlers false, launch_handler false, 2 shortcuts, display_override ["window-controls-overlay","standalone"]; web push lives in js/platform/web-push.js (imported by sw.js). Chromium here exposes Badging, File System Access, launchQueue, Periodic Background Sync and Window Controls Overlay APIs.

## Bugs

1. **High — Task → Repeat mode menu throws; an existing repeat can't be switched to 'in place' (Vikunja) or 'by date' (Super Productivity).** Steps: Open a repeating task's details → Repeat mode → choose 'Move this task's dates forward (Vikunja)' or 'Add each repeat on its date, done or not (Super Productivity)'. Expected: The task's recurrence.mode changes and the new behaviour applies. Actual: Nothing changes; the page throws `ReferenceError: MODES is not defined` (js/tasks/repeat-modes.js, ACT "w9d-rmode" uses an undeclared MODES). Only 'Keep a done copy' works. Workaround: Settings → Choose how Trellis works → default repeat mode, which applies to new repeats only. Rows: SP-R04, VK-D09. Test: `ovr10b-sp.js:SP-R04, ovr10-vk.js:VK-D09`.
2. **Low — Vikunja key preset: 'f' (upload attachment) does nothing.** Steps: Keys: Vikunja preset; open a task; press f. Expected: The file picker opens (Vikunja) or the upload control gets focus. Actual: No picker and no focus change: the key handler focuses #d-file-l, the text span inside the upload label, which can't take focus. Rows: VK-T13. Test: `ovr10-vk.js:VK-T13`.
3. **Low — Saved filters start with 'Include tasks without a value' off (behaviour change since round 9).** Steps: New saved filter. Expected: Vikunja: the box starts ticked. Actual: It starts unticked (deliberate change for Plane parity, comment in js/projects/project-pages.js filterModalHTML); no Vikunja-preset default. Ticking it works. Rows: VK-F06. Test: `ovr10-vk.js:VK-F06`.

## Prioritised gap list

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first.

| # | Gap | Rows | Effort | Build hint |
|---|---|---|---|---|
| 1 | Repeat mode menu crashes (can't switch an existing repeat to 'in place') | VK-D09 | S | Declare MODES in js/tasks/repeat-modes.js; test the drawer select. |
| 2 | Saved filters start with 'include tasks without a value' off | VK-F06 | S | Default it on when the Vikunja preset/look/syntax is chosen (keep off for Plane). |
| 3 | Vikunja 'f' key doesn't open the upload | VK-T13 | S | Make the key click the file input (or focus the label element, not its inner span). |
| 4 | Trash purge default 90 days (Vikunja 30) | VK-TR05 | S | Pick 30 days automatically with the Vikunja preset. |
| 5 | Multi-line paste asks before adding tasks | VK-Q11 | S | Optional 'add pasted lines directly' switch for the Vikunja preset. |
| 6 | API tokens: 3 scopes vs Vikunja's per-route permissions | VK-S15 | M | Finer scopes (projects/labels/filters read/write) if needed. |
| 7 | Unsplash, Trello / Microsoft To Do (sign-in) verified only against fakes; sign-in imports not re-run this round | VK-P06, VK-S05 | S | One manual run against the real services. |
| 8 | Inbox-as-project is opt-in | VK-P01 | S | Offer project mode with the Vikunja preset. |
| 9 | Desktop quick-entry window and tray untested here | VK-X01 | S | Run the Tauri build on a desktop once. |
| 10 | Unsplash on the claude.ai page still unavailable | VK-P06 | M | Route it through the Trellis Sync connector. |
