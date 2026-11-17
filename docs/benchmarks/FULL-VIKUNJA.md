# Full benchmark (round 6): Trellis vs Vikunja (single-user features)

| | |
|---|---|
| Tool | Vikunja (AGPL) — single-user features only |
| Source basis | docs |
| Reference | `scratchpad/ref/src/website/src/content/help/*.mdx` and `docs/integrations/filters.mdx` (behaviour only; no code read or copied) |
| Date | 2026-11-17 (browser clock pinned to Mon 2026-11-16 10:00 unless a test says otherwise; locale en-US) |
| Trellis commit | `307fb75` (branch feat/sync-and-native), audited as a frozen `git archive 307fb75` copy (`sp-vikunja/trellis-r6/`; PWA and desktop web builds made from that copy into `trellis-r6/dist/`). Round 5 was `c5b1d82`, round 4 `fa79729`, round 3 `d297ac0`/`124042b`, round 2 `e27fa60`, round 1 `103e6cb`. |
| Auditor | Independent; app code and docs not modified (nothing written to /home/user/trellis) |
| Tests | `fullbench/sp-vikunja/` — runner `run-all.sh` (→ `run.js` over `vk1.js`, `vk2.js`, `vk3.js`, `vk4.js`; round-2/3/4/5/6 tests and status changes in `ovr-vk.js`, `ovr3-vk.js`, `ovr4-vk.js`, `ovr5-vk.js`, `ovr6-vk.js`, applied by `ovr.js`; non-row bug checks in `bugs5.js`; 400 px light/dark sweep `layout6.js` → `layout6.txt`; server runs in `server-run.js`; fakes of outside services in `pwa-fakes.js`, `pwa-fakes4.js`, `pwa-fakes5.js` and the Unsplash fake in `ovr6-vk.js`), results in `results.json`, logs `run6-sp.log` / `run6-vk.log` / `run6-bugs.log` (round-5 suite re-run on 307fb75) and `run6-r6.log` (round-6 tests); report built by `report6.js` |

Scope: personal use. Excluded entirely: sharing, teams, link shares, assignees as users, `@user` quick-add and mentions, subscriptions, webhooks, bot users, Pro features, account/password/2FA/avatar. Vikunja keys use Trellis's **Vikunja key preset**; quick-add tests set `quickAddMode: "vikunja"`.

Server rows ran the real sync server serving the plain web app on the same origin (`TRELLIS_SYNC_WEB_DIR=<copy>/app`), connected through Settings → Sync → "Trellis Sync Server (direct)". E-mail went to the auditor's SMTP sink. Importers used files built by the auditor in each service's published export format; the sign-in imports ran against the auditor's Trello REST and Microsoft Graph To Do fakes (`pwa-fakes4.js`), and in round 5 the full Trello authorize redirect ran against a fake trello.com authorize page (an Allow button that performs Trello's documented fragment redirect), both on the plain web app over http and in the PWA build. Round 6 adds a fake of the Unsplash API (`ovr6-vk.js`, written from Unsplash's API documentation) and runs the local MCP helper against the real sync server.

**Round-6 method.** The audit ran on a frozen `git archive 307fb75` copy (`sp-vikunja/trellis-r6/`); the PWA and desktop web builds were made from that copy into `trellis-r6/dist/` (vendored libraries copied from the round-5 copy, identical versions; the container has no CDN access). Nothing was written to /home/user/trellis. First the complete round-5 suite was re-run unchanged on 307fb75, then every builder claim since round 5, every round-5 Partial/Missing row and every round-5 bug got a round-6 test of ours (`ovr6-*.js`). Two harness-side changes: the presence test aligns the two browser contexts' pinned clocks before cross-device actions (two devices share one wall clock), and it turns idle/break prompts off because it fast-forwards the clock.

## Score

| Status | Round 1 (148 rows) | Round 2 (149 rows) | Round 3 (150 rows) | Round 4 (150 rows) | Round 5 (150 rows) | Round 6 (150 rows) |
|---|---|---|---|---|---|---|
| Present | 112 | 132 | 142 | 143 | 143 | 144 |
| Partial | 21 | 8 | 2 | 1 | 1 | 1 |
| Missing | 10 | 3 | 0 | 0 | 0 | 0 |
| Different by design | 5 | 5 | 5 | 5 | 5 | 4 |
| N/A (web) | 0 | 0 | 0 | 0 | 0 | 0 |
| Native — not testable here | 0 | 1 | 1 | 1 | 1 | 1 |

| | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 | Round 6 |
|---|---|---|---|---|---|---|
| **Coverage = Present ÷ (all − N/A − Native)** | 112 ÷ 148 = **75.7%** | 132 ÷ 148 = **89.2%** | 142 ÷ 149 = **95.3%** | 143 ÷ 149 = **96.0%** | 143 ÷ 149 = **96.0%** | 144 ÷ 149 = **96.6%** |
| **Coverage incl. partial** | **82.8%** | **91.9%** | **96.0%** | **96.3%** | **96.3%** | **97.0%** |

- Tests run in round 6: 145 — every round-5 test was re-run first on 307fb75 (`run6-sp.log`, `run6-vk.log`, `run6-bugs.log`: all 144 passed on 307fb75; VK-S05 no longer records the round-5 Trello new-tab bug), then the round-6 tests. Every Present row has a test; 1 more confirm a Partial/Missing gap or a by-design row. All 145 passed in the final run, with no page errors.
- Builder claims re-tested (rows the builders moved up or extended since our round 5): 3; confirmed 3, not confirmed 0.

## Group breakdown (round 6)

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial | Round 5 coverage |
|---|---|---|---|---|---|---|---|---|---|---|
| Quick Add Magic | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Tasks | 28 | 28 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Dates, reminders & repeat | 11 | 10 | 0 | 0 | 1 | 0 | 0 | 90.9% | 90.9% | 90.9% |
| Projects | 10 | 9 | 0 | 0 | 1 | 0 | 0 | 90.0% | 90.0% | 80.0% |
| Views | 29 | 29 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Filters | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Saved filters | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Home, upcoming & labels | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Search & keyboard | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Trash | 7 | 6 | 0 | 0 | 1 | 0 | 0 | 85.7% | 85.7% | 85.7% |
| Import, export & settings | 17 | 14 | 1 | 0 | 1 | 0 | 1 | 87.5% | 90.6% | 87.5% |

## Full table

Evidence: test id → `file:row-id` (Playwright/Chromium against the frozen copy's `app/index.html` (file://), local mode, 1280×860 unless stated; server rows run the real sync server; any page error fails the test). Quick-add tests set `quickAddMode` explicitly. R1–R5 = earlier statuses.

| # | Group | Feature (reference behaviour) | Source | R1 | R2 | R3 | R4 | R5 | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| VK-Q01 | Quick Add Magic | *label adds a label, created if missing; several allowed | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q01 → `vk1.js:VK-Q01` pass |  |
| VK-Q02 | Quick Add Magic | *"multi word" label in quotes | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q02 → `vk1.js:VK-Q02` pass |  |
| VK-Q03 | Quick Add Magic | +Project / +"Office Move" moves the task into an existing project | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q03 → `vk1.js:VK-Q03` pass |  |
| VK-Q04 | Quick Add Magic | !1 … !5 priority (low to urgent) | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q04 → `vk1.js:VK-Q04` pass |  |
| VK-Q05 | Quick Add Magic | Relative dates: today, tonight, tomorrow, next monday, this weekend, later this week, next week/month, end of month, in 5 days, weekday names | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q05 → `vk1.js:VK-Q05` pass |  |
| VK-Q06 | Quick Add Magic | Amounts in words: in two weeks, in a week, in an hour, in 30 minutes, in a year | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q06 → `vk1.js:VK-Q06` pass |  |
| VK-Q07 | Quick Add Magic | Specific dates: 17/02/2027, Feb 17, 17th (current month) | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q07 → `vk1.js:VK-Q07` pass |  |
| VK-Q08 | Quick Add Magic | Time with 'at': tomorrow at 5pm, next monday at 17:00 | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q08 → `vk1.js:VK-Q08` pass |  |
| VK-Q09 | Quick Add Magic | every day / 3 days / week / 2 weeks / month creates a repeat (default mode: add interval to dates) | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q09 → `vk1.js:VK-Q09` pass |  |
| VK-Q10 | Quick Add Magic | Whole title in quotes skips parsing | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q10 → `vk1.js:VK-Q10` pass |  |
| VK-Q11 | Quick Add Magic | Several lines (Shift+Enter / paste) create several tasks | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q11 → `vk1.js:VK-Q11` pass |  |
| VK-Q12 | Quick Add Magic | Indented lines become subtasks (any depth) | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q12 → `vk1.js:VK-Q12` pass |  |
| VK-Q13 | Quick Add Magic | Todoist-compatible quick-add mode setting | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q13 → `vk1.js:VK-Q13` pass |  |
| VK-Q14 | Quick Add Magic | Syntax help next to the input | `help/quick-add-magic.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q14 → `vk1.js:VK-Q14` pass |  |
| VK-Q15 | Quick Add Magic | Default due time applied to date-only quick-add dates (setting) | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-Q15 → `vk1.js:VK-Q15` pass |  |
| VK-T01 | Tasks | Click a task to open its detail view (Gantt: double-click) | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T01 → `vk1.js:VK-T01` pass |  |
| VK-T02 | Tasks | Edit the title inline in the detail view | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T02 → `vk1.js:VK-T02` pass |  |
| VK-T03 | Tasks | Done button marks done; click again to reopen | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T03 → `vk1.js:VK-T03` pass |  |
| VK-T04 | Tasks | Rich-text description: headings, bold, lists; markdown shortcuts; pasted markdown converted | `help/tasks.mdx` | Partial | Partial | Present | Present | Present | **Present** | VK-T04 → `ovr5-vk.js:VK-T04` pass | Notes → Rich text: WYSIWYG editor with toolbar; Markdown shortcuts while typing; saves back to Markdown; pasted Markdown (now also pipe tables) converted; tables and images from attachments or a new upload (inserted at the cursor). (Round 5) The three round-4 bugs are fixed: Preview mode renders tables and images, a pasted pipe table becomes a table, an uploaded image lands at the cursor. |
| VK-T05 | Tasks | Favorite a task; it appears in a Favorites list | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T05 → `vk1.js:VK-T05` pass | Called Important. |
| VK-T06 | Tasks | Duplicate copies dates, repeat, priority, progress, color, reminders, labels; links 'copied from'; not comments | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T06 → `vk1.js:VK-T06` pass |  |
| VK-T07 | Tasks | Delete moves to trash without confirmation, with Undo | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T07 → `vk1.js:VK-T07` pass |  |
| VK-T08 | Tasks | Labels field: search/add existing labels, create new inline | `help/labels.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T08 → `vk1.js:VK-T08` pass |  |
| VK-T09 | Tasks | Priority Unset … Do Now (five levels) | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T09 → `vk1.js:VK-T09` pass |  |
| VK-T10 | Tasks | Progress percent 0–100 | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T10 → `vk1.js:VK-T10` pass | Slider in steps of 10. |
| VK-T11 | Tasks | Task colour shown in Kanban and Gantt | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T11 → `vk1.js:VK-T11` pass |  |
| VK-T12 | Tasks | Start, end and due dates; typed dates accepted without the picker | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T12 → `vk1.js:VK-T12` pass |  |
| VK-T13 | Tasks | Upload attachments (f key, drag into editor) | `help/tasks.mdx` | Partial | Partial | Present | Present | Present | **Present** | VK-T13 → `ovr3-vk.js:VK-T13` pass | Upload (button / f key, ≤ 5 MB kept in the task in local mode), paste an image into the notes, and now drop files onto the open task to attach them. Not claimed by the builders. |
| VK-T14 | Tasks | Attachment previews: image zoom, PDF, video, audio | `help/tasks.mdx` | Partial | Partial | Present | Present | Present | **Present** | VK-T14 → `ovr3-vk.js:VK-T14` pass | Details panel: image thumbnails with a zoomable view, video player, inline PDF preview (View larger), audio player. |
| VK-T15 | Tasks | Add a relation; the other task shows the inverse automatically | `help/relation_kinds.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T15 → `vk1.js:VK-T15` pass |  |
| VK-T16 | Tasks | All relation kinds: subtask/parent, related, duplicate of/duplicates, blocking/blocked by, precedes/follows, copied from/to | `help/relation_kinds.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T16 → `vk1.js:VK-T16` pass |  |
| VK-T17 | Tasks | Remove a relation | `help/relation_kinds.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T17 → `vk1.js:VK-T17` pass |  |
| VK-T18 | Tasks | Setting: default relation type | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T18 → `vk1.js:VK-T18` pass |  |
| VK-T19 | Tasks | Move a task via the project field or by dragging onto a sidebar project | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T19 → `vk1.js:VK-T19` pass |  |
| VK-T20 | Tasks | Kanban bucket picker in the detail view (done bucket marks done) | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T20 → `vk1.js:VK-T20` pass |  |
| VK-T21 | Tasks | Comments under the description; order toggle | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T21 → `vk1.js:VK-T21` pass |  |
| VK-T22 | Tasks | Checklist with progress shown on the task in the list | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T22 → `vk1.js:VK-T22` pass | Separate checklist field, not checkboxes inside the description. |
| VK-T23 | Tasks | Hover preview card in the list view | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T23 → `vk1.js:VK-T23` pass |  |
| VK-T24 | Tasks | Bookmarklet / ?title=&url=&description= opens a prefilled new-task form, created on Enter | `help/tasks.mdx` | Missing | Present | Present | Present | Present | **Present** | VK-T24 → `ovr-vk.js:VK-T24` pass | Link goes into the notes and the task's links (not 'at the top of the description' rich text); title parsed with quick-add syntax. |
| VK-T25 | Tasks | Share a page from the phone (share target) into a new task | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T25 → `vk1.js:VK-T25` pass | PWA build (tested on dist/web-pwa); task is created immediately in the Inbox and the URL lands in the title, not the description. |
| VK-T26 | Tasks | Task identifier (PROJ-42) shown on the task | `help/tasks.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T26 → `vk1.js:VK-T26` pass |  |
| VK-T27 | Tasks | '.' copies identifier; twice adds the title; three times adds the URL; Ctrl+. copies URL | `help/accessibility.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T27 → `vk1.js:VK-T27` pass | Vikunja key preset. |
| VK-T28 | Tasks | Overdue tasks highlighted in every view | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-T28 → `vk1.js:VK-T28` pass |  |
| VK-D01 | Dates, reminders & repeat | Absolute reminder at a date/time fires an in-app notification | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D01 → `vk2.js:VK-D01` pass |  |
| VK-D02 | Dates, reminders & repeat | Relative reminders to due/start/end (needs that date) | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D02 → `vk2.js:VK-D02` pass |  |
| VK-D03 | Dates, reminders & repeat | Several reminders per task | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D03 → `vk2.js:VK-D03` pass |  |
| VK-D04 | Dates, reminders & repeat | Email reminders and daily overdue digest | `help/settings.mdx` | Partial | Partial | Partial | Present | Present | **Present** | VK-D04 → `ovr5-vk.js:VK-D04` pass | Settings → Reminders → E-mail notifications (self-hosted sync server: address, reminder mails, daily digest; test e-mail / digest now), verified end to end with the real server and the auditor's SMTP sink. (Round 5) The round-4 form bug is fixed: ticked boxes survive the 'Enter the address' error. |
| VK-D05 | Dates, reminders & repeat | Repeat quick buttons (every day / week / 30 days) and custom hours/days/weeks interval | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D05 → `vk2.js:VK-D05` pass |  |
| VK-D06 | Dates, reminders & repeat | Default repeat mode: add the interval to the task's current dates | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D06 → `vk2.js:VK-D06` pass |  |
| VK-D07 | Dates, reminders & repeat | Monthly repeat mode keeps the day, clamping to month end | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D07 → `vk2.js:VK-D07` pass |  |
| VK-D08 | Dates, reminders & repeat | Repeat from completion date | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D08 → `vk2.js:VK-D08` pass |  |
| VK-D09 | Dates, reminders & repeat | Completing a repeating task moves the same task's dates forward | `help/dates-and-reminders.mdx` | Different by design | Different by design | Different by design | Different by design | Different by design | **Different by design** | code review | Trellis keeps a done copy and creates the next instance (history preserved); reminders and checklist advance the same. |
| VK-D10 | Dates, reminders & repeat | Checklist unchecked when the task repeats | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D10 → `vk2.js:VK-D10` pass |  |
| VK-D11 | Dates, reminders & repeat | Reminders move forward with the repeat | `help/dates-and-reminders.mdx` | Present | Present | Present | Present | Present | **Present** | VK-D11 → `vk2.js:VK-D11` pass |  |
| VK-P01 | Projects | Inbox project as the default capture place | `help/projects.mdx` | Different by design | Different by design | Different by design | Different by design | Different by design | **Different by design** | code review | GTD Inbox status; a default project can be set (VK-S13). |
| VK-P02 | Projects | Create a project with title, parent, description, identifier, colour | `help/projects.mdx` | Present | Present | Present | Present | Present | **Present** | VK-P02 → `vk2.js:VK-P02` pass |  |
| VK-P03 | Projects | Sub-projects at any depth | `help/projects.mdx` | Present | Present | Present | Present | Present | **Present** | VK-P03 → `vk2.js:VK-P03` pass |  |
| VK-P04 | Projects | Create a sub-project from the project menu | `help/projects.mdx` | Present | Present | Present | Present | Present | **Present** | VK-P04 → `vk2.js:VK-P04` pass |  |
| VK-P05 | Projects | Projects overview page | `help/projects.mdx` | Present | Present | Present | Present | Present | **Present** | VK-P05 → `vk2.js:VK-P05` pass |  |
| VK-P06 | Projects | Project background image (upload / Unsplash) and background brightness | `help/projects.mdx` | Missing | Missing | Partial | Partial | Partial | **Present** | VK-P06 → `ovr6-vk.js:VK-P06` pass | Project ⋯ → Theme and background image: upload a photo, bundled backgrounds, dimming (brightness); uploaded photos sync to other devices. (Round 6 / wave 7) Unsplash search in the theme dialog with the user's own access key (kept on the device): results from the API, the chosen photo hotlinked from images.unsplash.com, the download endpoint pinged, 'Photo by <name> on Unsplash' credit with UTM links. Tested against the auditor's fake of the Unsplash API (unverified against the real service); on the claude.ai page the search is replaced by a note (Vikunja's server proxies Unsplash with an admin key instead). |
| VK-P07 | Projects | Archive a project: hidden and read-only; unarchive later | `help/projects.mdx` | Present | Present | Present | Present | Present | **Present** | VK-P07 → `vk2.js:VK-P07` pass |  |
| VK-P08 | Projects | Duplicate a project (tasks, views, sub-projects, settings) | `help/projects.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-P08 → `ovr-vk.js:VK-P08` pass |  |
| VK-P09 | Projects | Favorite a project; shown at the top of the sidebar | `help/projects.mdx` | Present | Present | Present | Present | Present | **Present** | VK-P09 → `vk2.js:VK-P09` pass |  |
| VK-P10 | Projects | Delete project to trash: dialog shows sub-project and task counts; Undo | `help/projects.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-P10 → `ovr-vk.js:VK-P10` pass | Inline confirmation in the project menu rather than a modal dialog. |
| VK-V01 | Views | Four default views per project: List, Gantt, Table, Kanban | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V01 → `vk2.js:VK-V01` pass |  |
| VK-V02 | Views | Manage views: create, edit title/type/filter, delete, reorder | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V02 → `vk2.js:VK-V02` pass |  |
| VK-V03 | Views | Per-view filter: only matching tasks show | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V03 → `vk2.js:VK-V03` pass |  |
| VK-V04 | Views | Setting: which view a project opens in | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V04 → `vk2.js:VK-V04` pass |  |
| VK-V05 | Views | Each view remembers its sort/filter/range | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V05 → `vk2.js:VK-V05` pass | Stored in the project data (syncs), not per browser. |
| VK-V06 | Views | List: drag to reorder tasks manually | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V06 → `vk2.js:VK-V06` pass |  |
| VK-V07 | Views | List hides done tasks by default (filter done = false) | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V07 → `vk2.js:VK-V07` pass |  |
| VK-V08 | Views | List sort: manual, title, due/start/end, priority, % done, created, updated; asc/desc | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V08 → `vk2.js:VK-V08` pass |  |
| VK-V09 | Views | Table: choose visible columns | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V09 → `vk2.js:VK-V09` pass |  |
| VK-V10 | Views | Table: filter option | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V10 → `vk2.js:VK-V10` pass | Set as the table view's filter in the Views dialog; no filter button in the table toolbar. |
| VK-V11 | Views | Table: click a header to sort; Ctrl-click sorts by several columns | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V11 → `vk2.js:VK-V11` pass |  |
| VK-V12 | Views | Gantt: date range controls and show tasks without dates | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V12 → `vk2.js:VK-V12` pass |  |
| VK-V13 | Views | Gantt: drag / resize bars to change dates; double-click opens the task | `help/views.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-V13 → `ovr-vk.js:VK-V13` pass |  |
| VK-V14 | Views | Gantt: subtasks grouped under parent with summary bar | `help/views.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-V14 → `ovr-vk.js:VK-V14` pass |  |
| VK-V15 | Views | Gantt: open-ended bars fade (only start or only end) | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V15 → `vk2.js:VK-V15` pass |  |
| VK-V16 | Views | Gantt: add a task from the gantt input | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V16 → `vk2.js:VK-V16` pass |  |
| VK-V17 | Views | Gantt: relation arrows between tasks | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V17 → `vk2.js:VK-V17` pass | Arrows for precedes/blocking relations. |
| VK-V18 | Views | Gantt: keyboard move/resize (Tab to bar, arrows; Shift/Ctrl resize) | `help/accessibility.mdx` | Missing | Present | Present | Present | Present | **Present** | VK-V18 → `ovr3-vk.js:VK-V18` pass | Tab reaches the bar after ~80 stops (the round-2 test's cap of 80 made it flaky at this commit; cap raised to 200). |
| VK-V19 | Views | Kanban: drag cards between buckets | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V19 → `vk2.js:VK-V19` pass |  |
| VK-V20 | Views | Kanban: create buckets and rename inline | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V20 → `vk2.js:VK-V20` pass |  |
| VK-V21 | Views | Kanban: collapse a bucket | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V21 → `vk2.js:VK-V21` pass |  |
| VK-V22 | Views | Kanban: reorder buckets by dragging headers | `help/views.mdx` | Partial | Partial | Present | Present | Present | **Present** | VK-V22 → `ovr3-vk.js:VK-V22` pass | Kanban bucket headers are draggable; dropping one on another column reorders the buckets. |
| VK-V23 | Views | Kanban: WIP limit — count turns red, add disabled, drag-in refused | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V23 → `vk2.js:VK-V23` pass |  |
| VK-V24 | Views | Kanban: default bucket receives new tasks; deleting a bucket moves its tasks there; last bucket can't be deleted | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V24 → `vk2.js:VK-V24` pass |  |
| VK-V25 | Views | Kanban: done bucket — moving in marks done; done elsewhere moves in; reopen moves to default | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V25 → `vk2.js:VK-V25` pass |  |
| VK-V26 | Views | Setting: always show bucket task count | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V26 → `vk2.js:VK-V26` pass |  |
| VK-V27 | Views | Kanban cards show colour, due date, comment count, labels | `help/views.mdx` | Present | Present | Present | Present | Present | **Present** | VK-V27 → `vk2.js:VK-V27` pass |  |
| VK-V28 | Views | Kanban: attachment image as card cover | `help/views.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-V28 → `ovr-vk.js:VK-V28` pass | Cover chosen with the Cover button on an image attachment (local attachments now work without the host asset store). |
| VK-V29 | Views | Kanban: filter-based buckets (filled by queries, no dragging) | `help/views.mdx` | Missing | Present | Present | Present | Present | **Present** | VK-V29 → `ovr-vk.js:VK-V29` pass |  |
| VK-F01 | Filters | Query syntax field operator value (priority >= 3, done = false …) | `help/filters.mdx + docs/integrations/filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-F01 → `vk2.js:VK-F01` pass |  |
| VK-F02 | Filters | Combine with && / \|\| and parentheses | `help/filters.mdx + docs/integrations/filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-F02 → `vk2.js:VK-F02` pass |  |
| VK-F03 | Filters | All single-user fields: done, priority, percentDone, dueDate, startDate, endDate, doneAt, assignees-excluded, labels, project, reminders, created, updated | `help/filters.mdx + docs/integrations/filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-F03 → `vk2.js:VK-F03` pass |  |
| VK-F04 | Filters | Operators: = != > >= < <= like in / not in | `help/filters.mdx + docs/integrations/filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-F04 → `vk2.js:VK-F04` pass |  |
| VK-F05 | Filters | Relative date math now+7d, now/d, units s..y; fixed date anchor 2024-03-11\|\|+1M | `help/filters.mdx + docs/integrations/filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-F05 → `vk2.js:VK-F05` pass |  |
| VK-F06 | Filters | Include tasks without a value (on by default in the UI) | `help/filters.mdx + docs/integrations/filters.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-F06 → `ovr-vk.js:VK-F06` pass |  |
| VK-F07 | Filters | Autocomplete for fields, labels and projects in the filter editor | `help/filters.mdx + docs/integrations/filters.mdx` | Missing | Present | Present | Present | Present | **Present** | VK-F07 → `ovr-vk.js:VK-F07` pass |  |
| VK-SF01 | Saved filters | Create a saved filter (title, description, query) | `help/saved-filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-SF01 → `vk2.js:VK-SF01` pass |  |
| VK-SF02 | Saved filters | New filter starts with done = false | `help/saved-filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-SF02 → `vk2.js:VK-SF02` pass |  |
| VK-SF03 | Saved filters | Edit and delete (with confirmation) | `help/saved-filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-SF03 → `vk2.js:VK-SF03` pass |  |
| VK-SF04 | Saved filters | Listed in the sidebar and in Ctrl+K | `help/saved-filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-SF04 → `vk2.js:VK-SF04` pass |  |
| VK-SF05 | Saved filters | List / Gantt / Table / Kanban views inside saved filters | `help/saved-filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-SF05 → `vk2.js:VK-SF05` pass |  |
| VK-SF06 | Saved filters | Kanban on a saved filter keeps tasks in sync as they enter/leave the filter | `help/saved-filters.mdx` | Present | Present | Present | Present | Present | **Present** | VK-SF06 → `vk2.js:VK-SF06` pass |  |
| VK-SF07 | Saved filters | Favorite a saved filter; use a saved filter as the home screen | `help/saved-filters.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-SF07 → `ovr-vk.js:VK-SF07` pass |  |
| VK-H01 | Home, upcoming & labels | Home quick-add puts tasks in the default project | `help/dashboard.mdx` | Present | Present | Present | Present | Present | **Present** | VK-H01 → `vk3.js:VK-H01` pass |  |
| VK-H02 | Home, upcoming & labels | Home shows upcoming tasks: overdue first, then by due date | `help/dashboard.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-H02 → `ovr-vk.js:VK-H02` pass | Opt-in: Upcoming must be chosen as the start page (default start page is Focus). |
| VK-H03 | Home, upcoming & labels | Time-of-day greeting on the overview | `help/dashboard.mdx` | Missing | Present | Present | Present | Present | **Present** | VK-H03 → `ovr-vk.js:VK-H03` pass | Greeting sits on the Upcoming page (Trellis's equivalent of the Vikunja overview); no daily-rotating phrasing. |
| VK-H04 | Home, upcoming & labels | Recently viewed projects on the overview (can be hidden) | `help/dashboard.mdx` | Missing | Present | Present | Present | Present | **Present** | VK-H04 → `ovr-vk.js:VK-H04` pass | Hide toggle is per device on the page itself (Vikunja: a settings switch). |
| VK-H05 | Home, upcoming & labels | Upcoming view with custom start/end dates | `help/dashboard.mdx` | Present | Present | Present | Present | Present | **Present** | VK-H05 → `vk3.js:VK-H05` pass |  |
| VK-H06 | Home, upcoming & labels | Upcoming: show overdue / show tasks without dates checkboxes | `help/dashboard.mdx` | Present | Present | Present | Present | Present | **Present** | VK-H06 → `vk3.js:VK-H06` pass |  |
| VK-H07 | Home, upcoming & labels | Labels page: create, edit, delete labels with colour and description | `help/labels.mdx` | Partial | Partial | Present | Present | Present | **Present** | VK-H07 → `ovr3-vk.js:VK-H07` pass | Contexts & Tags page: create, rename, colour, delete labels, and a description per label (Details…) shown on the page and at the top of the label's list. |
| VK-H08 | Home, upcoming & labels | Open a label to see its tasks | `help/labels.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-H08 → `ovr-vk.js:VK-H08` pass | Label link opens a tag search result list rather than a dedicated label page. |
| VK-K01 | Search & keyboard | Ctrl+K global search over tasks and projects, grouped | `help/search-and-navigation.mdx` | Present | Present | Present | Present | Present | **Present** | VK-K01 → `vk3.js:VK-K01` pass |  |
| VK-K02 | Search & keyboard | Scoped search prefixes: +Project, *label, !3 | `help/search-and-navigation.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-K02 → `ovr-vk.js:VK-K02` pass |  |
| VK-K03 | Search & keyboard | Quick actions in Ctrl+K: new task, new project | `help/search-and-navigation.mdx` | Present | Present | Present | Present | Present | **Present** | VK-K03 → `vk3.js:VK-K03` pass |  |
| VK-K04 | Search & keyboard | ? opens the shortcut reference | `help/search-and-navigation.mdx` | Present | Present | Present | Present | Present | **Present** | VK-K04 → `vk3.js:VK-K04` pass |  |
| VK-K05 | Search & keyboard | Ctrl+E toggles the menu | `help/search-and-navigation.mdx` | Present | Present | Present | Present | Present | **Present** | VK-K05 → `vk3.js:VK-K05` pass | Vikunja key preset. |
| VK-K06 | Search & keyboard | Chords g o / g u / g p / g a and g l / g t / g k / g g | `help/accessibility.mdx` | Present | Present | Present | Present | Present | **Present** | VK-K06 → `vk3.js:VK-K06` pass | Vikunja key preset. |
| VK-K07 | Search & keyboard | List: j / k highlight, Enter opens | `help/accessibility.mdx` | Present | Present | Present | Present | Present | **Present** | VK-K07 → `vk3.js:VK-K07` pass |  |
| VK-K08 | Search & keyboard | Task keys: t done, Shift+T done & back, l labels, d due, Alt+R reminders, e description, p priority, c colour, r relations, m move, s favorite, u project | `help/accessibility.mdx` | Present | Present | Present | Present | Present | **Present** | VK-K08 → `vk3.js:VK-K08` pass | Vikunja key preset; f focuses the link field when attachments are unavailable. |
| VK-K09 | Search & keyboard | Ctrl+S saves; Delete/Backspace deletes the open task | `help/accessibility.mdx` | Present | Present | Present | Present | Present | **Present** | VK-K09 → `vk3.js:VK-K09` pass | Fields save on change, Ctrl+S is accepted. |
| VK-K10 | Search & keyboard | Notifications list (bell) with triggered reminders | `help/search-and-navigation.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-K10 → `ovr-vk.js:VK-K10` pass | History kept per device (not synced). |
| VK-K11 | Search & keyboard | Accessibility: landmarks, skip link, live regions, works at 200% zoom | `help/accessibility.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-K11 → `ovr-vk.js:VK-K11` pass |  |
| VK-TR01 | Trash | Trash with Tasks and Projects tabs | `help/trash.mdx` | Present | Present | Present | Present | Present | **Present** | VK-TR01 → `vk3.js:VK-TR01` pass |  |
| VK-TR02 | Trash | Restore: task back to its project (kanban default/done bucket); project brings its sub-projects | `help/trash.mdx` | Present | Present | Present | Present | Present | **Present** | VK-TR02 → `vk3.js:VK-TR02` pass |  |
| VK-TR03 | Trash | Delete forever and empty trash, with confirmation | `help/trash.mdx` | Present | Present | Present | Present | Present | **Present** | VK-TR03 → `vk3.js:VK-TR03` pass |  |
| VK-TR04 | Trash | Trashed tasks send no reminders | `help/trash.mdx` | Present | Present | Present | Present | Present | **Present** | VK-TR04 → `vk3.js:VK-TR04` pass |  |
| VK-TR05 | Trash | Automatic purge after 30 days; days left shown | `help/trash.mdx` | Different by design | Different by design | Different by design | Different by design | Different by design | **Different by design** | code review | Retention configurable (default 90 days); days left shown. |
| VK-TR06 | Trash | Opening a deleted task shows an 'in the trash' notice with deletion date, days left, Restore | `help/trash.mdx` | Partial | Present | Present | Present | Present | **Present** | VK-TR06 → `ovr-vk.js:VK-TR06` pass |  |
| VK-TR07 | Trash | A task whose project is in the trash can't be restored on its own (restore the project first) | `help/trash.mdx` | Present | Present | Present | Present | Present | **Present** | VK-TR07 → `vk3.js:VK-TR07` pass |  |
| VK-S01 | Import, export & settings | Export all data as a ZIP | `help/import-and-export.mdx` | Different by design | Different by design | Different by design | Different by design | Different by design | **Different by design** | code review | JSON backup and CSV export (verified SP-D01). |
| VK-S02 | Import, export & settings | Import a Vikunja export | `help/import-and-export.mdx` | Missing | Missing | Present | Present | Present | **Present** | VK-S02 → `ovr4-vk.js:VK-S02` pass | Settings → Data → More importers → Vikunja export (ZIP or data.json): projects with parents, buckets → sections, labels, repeats, reminders, subtasks, and now attachments (files/<id> copied into the tasks) and saved filters (filters.json → Filters, Vikunja filter syntax works); preview, re-import dedupe, undo. Round-3 test (projects/buckets/…) re-run, plus an export ZIP with two attachments and a saved filter. |
| VK-S03 | Import, export & settings | CSV import: delimiter/date-format detection, column mapping, skip rows, preview | `help/import-and-export.mdx` | Present | Present | Present | Present | Present | **Present** | VK-S03 → `vk3.js:VK-S03` pass |  |
| VK-S04 | Import, export & settings | Import from Todoist and TickTick | `help/import-and-export.mdx` | Present | Present | Present | Present | Present | **Present** | VK-S04 → `vk3.js:VK-S04` pass | Same importers as SP-D06 (re-run here). |
| VK-S05 | Import, export & settings | Import from Trello, Microsoft To Do, WeKan, Planka | `help/import-and-export.mdx` | Missing | Missing | Present | Present | Present | **Present** | VK-S05 → `ovr6-vk.js:VK-S05` pass | Trello, WeKan, Planka (board JSON) and Microsoft To Do (Graph JSON) files with preview/undo, plus import by signing in (Trello: API key → Sign in with Trello → token; Microsoft To Do: Microsoft account) in the apps / installed web app. (Round 6) The round-5 bug is fixed: in the installed web app Trello's redirect lands in a new tab, which now accepts the token (pending marker also in localStorage) and hands it to the original tab, which then lists boards without a reload. Unverified against the real services. |
| VK-S06 | Import, export & settings | Colour scheme: System / Light / Dark | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-S06 → `vk3.js:VK-S06` pass |  |
| VK-S07 | Import, export & settings | Week start day | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-S07 → `vk3.js:VK-S07` pass | Verified in SP-D11 (Sunday); re-run with Monday here. |
| VK-S08 | Import, export & settings | Minimum priority shown as a badge | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-S08 → `vk3.js:VK-S08` pass |  |
| VK-S09 | Import, export & settings | Quick Add Magic mode setting (Vikunja / Todoist) | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-S09 → `vk3.js:VK-S09` pass |  |
| VK-S10 | Import, export & settings | Turn the completion sound off | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-S10 → `vk3.js:VK-S10` pass |  |
| VK-S11 | Import, export & settings | Interface language | `help/settings.mdx` | Partial | Partial | Present | Present | Present | **Present** | VK-S11 → `ovr6-vk.js:VK-S11` pass | Settings → Appearance → Language: Automatic + 30 languages (RTL ar/fa/he), live switch; builds fetch a language on demand. Vikunja ships ~30. Checked with the SP-D10 test. |
| VK-S12 | Import, export & settings | Timezone setting | `help/settings.mdx` | Partial | Partial | Present | Present | Present | **Present** | VK-S12 → `ovr3-vk.js:VK-S12` pass | Settings → Appearance → Language and region → Time zone (default: this device). Today/overdue, quick-add dates and reminders follow it; stored wall-clock dates are not rewritten. |
| VK-S13 | Import, export & settings | Date format setting | `help/settings.mdx` | Missing | Present | Present | Present | Present | **Present** | VK-S13 → `ovr-vk.js:VK-S13` pass | Applies to dates beyond the coming week; relative names (Today, Tomorrow, weekday) stay. |
| VK-S14 | Import, export & settings | Default project setting | `help/settings.mdx` | Present | Present | Present | Present | Present | **Present** | VK-S14 → `vk3.js:VK-S14` pass |  |
| VK-S15 | Import, export & settings | MCP server and API tokens | `help/mcp.mdx` | Different by design | Different by design | Different by design | Different by design | Different by design | **Partial** | VK-S15 → `ovr6-vk.js:VK-S15` pass | (Round 6, re-scored from 'Different by design') MCP: a local MCP helper (server/src/mcp-stdio.js) for desktop AI clients over a sync folder, a backup file or the sync server (list/search/get, with --write add/update/complete/delete), and an MCP connector endpoint on the sync server for claude.ai. API tokens: the sync server's REST API takes bearer tokens set in the server configuration, and capture-only tokens (tcap_…, created/revoked through the API, work only on POST /v1/capture). Missing vs Vikunja: no in-app page to create named API tokens with chosen permissions and an expiry date (Vikunja Settings → API tokens), and no read-only/scoped full-API tokens. |
| VK-X01 | Import, export & settings | Desktop app: global-shortcut quick-entry window and system tray | `help/desktop.mdx` | (new) | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | **Native — not testable here** | code review | desktop/src-tauri/src/lib.rs registers a global quick-capture shortcut (default Ctrl/Cmd+Shift+Space), a Quick capture window and a tray menu; Tauri build can't run in this container. |
| VK-X02 | Import, export & settings | CalDAV: sync your tasks with CalDAV to-do apps (Tasks.org, Thunderbird, Apple Reminders) | `help/caldav.mdx` | (new) | (new) | Present | Present | Present | **Present** | VK-X02 → `vk4.js:VK-X02` pass | Round 2 excluded the CalDAV server from scope; personal CalDAV sync is a single-user feature, so it is now scored. Self-hosted sync server: /dav/ VTODO collections per project; verified with a real server run (discovery, calendar-query, PUT create/complete with If-Match, DELETE). |

## Changed vs round 5

**Status changes (2):**

| Row | Feature | Round 5 | Round 6 | Builder claim | Reason / evidence |
|---|---|---|---|---|---|
| VK-P06 | Project background image (upload / Unsplash) and background brightness | Partial | **Present** | Present (fixed) | Own test VK-P06 passed. Project ⋯ → Theme and background image: upload a photo, bundled backgrounds, dimming (brightness); uploaded photos sync to other devices. (Round 6 / wave 7) Unsplash search in the theme dialog with the user's own access key (kept on the device): results from the API, the chosen photo hotlinked from images.unsplash.com, the download endpoint pinged, 'Photo by <name> on Unsplash' credit with UTM links. Tested against the auditor's fake of the Unsplash API (unverified against the real service); on the claude.ai page the search is replaced by a note (Vikunja's server proxies Unsplash with an admin key instead). |
| VK-S15 | MCP server and API tokens | Different by design | **Partial** | — (not claimed) | Own test VK-S15 passed. (Round 6, re-scored from 'Different by design') MCP: a local MCP helper (server/src/mcp-stdio.js) for desktop AI clients over a sync folder, a backup file or the sync server (list/search/get, with --write add/update/complete/delete), and an MCP connector endpoint on the sync server for claude.ai. API tokens: the sync server's REST API takes bearer tokens set in the server configuration, and capture-only tokens (tcap_…, created/revoked through the API, work only on POST /v1/capture). Missing vs Vikunja: no in-app page to create named API tokens with chosen permissions and an expiry date (Vikunja Settings → API tokens), and no read-only/scoped full-API tokens. |

**Re-tested with a new or extended round-6 test, status unchanged (2):** VK-S05 (Present), VK-S11 (Present).

**Rows added in round 6 (0):** none. Checklist re-checked against the round-1–5 notes on the Vikunja help pages (settings, tasks, dashboard, projects, views, search, import/export, CalDAV, MCP, desktop): no rows added or removed. VK-S15 was re-scored from Different by design to Partial after a fresh look: a local MCP helper and an MCP connector exist (so the 'runs inside claude.ai' reason no longer fits), but in-app API tokens do not.

## Builder claims not confirmed

None.

**Confirmed (3):** VK-P06 (Present), VK-S05 (Present), VK-S11 (Present) — each passed our own round-6 test (ids above).

**VK-P06 confirmed** against the auditor's fake of the Unsplash API (search with Client-ID, photo hotlinked from images.unsplash.com, download_location pinged, credit with UTM links; a bad key is reported); unverified against the real service, and the claude.ai page shows a note instead of the search. **VK-S05 confirmed:** both tab flows pass (same tab on the plain web app; new tab in the PWA build hands the token back to the original tab, which lists boards without a reload; the new tab says it can be closed).

## Round-5 bugs re-checked

- **Trello sign-in in the installed web app dropped the token: fixed.** PWA build: the new tab Trello returns to now accepts the token (pending marker also kept in localStorage for 15 minutes) and hands it to the original tab (BroadcastChannel / storage event), which lists boards without a reload; the new tab says it can be closed (`ovr6-vk.js:VK-S05`, strict; the round-5 test no longer records the bug).

## Bugs and regressions found in round 6

- No Vikunja-specific bug found in round 6. The cross-tool findings (hidden project in the sidebar's Recent group; presence updates only with each sync) are in the Super Productivity report.
- The 400 px light/dark sweep (`layout6.js`) — including the project theme dialog with the new Unsplash section — is clean apart from the known false positives. No test hit a page error.

## Prioritised remaining gaps

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week.

| # | Gap | Rows | Effort | What to do |
|---|---|---|---|---|
| 1 | In-app API tokens: create named tokens with chosen permissions and an expiry (Vikunja Settings → API tokens); today only server-config bearer tokens and API-created capture-only tokens | VK-S15 | M | Token list in Settings → Sync for the sync server (POST/DELETE /v1/api-tokens with scopes read/write/capture and expiry). |
| 2 | Repeating task: option to move the same task's dates forward instead of keeping a done copy | VK-D09 | M | A per-task 'reuse this task' repeat mode (dates, reminders and checklist advance in place). |
| 3 | Export everything as one ZIP (data + attachment files) | VK-S01 | S | Bundle the JSON backup and the attachment blobs (IndexedDB/asset store) into a ZIP; js/zip.js already reads ZIPs. |
| 4 | Unsplash backgrounds need the user's own access key and don't work on the claude.ai page (Vikunja's server holds one key for everyone) | VK-P06 | S | Let the sync server proxy Unsplash with an operator key. |
| 5 | Unsplash, Trello and Microsoft To Do only verified against fakes | VK-P06, VK-S05 | S | One manual run against each real service. |
| 6 | Trash purge fixed at 30 days with days-left (Vikunja) vs configurable 90-day default | VK-TR05 | S | Offer a 30-day preset; the days-left display already exists. |
| 7 | Inbox as a real project (Vikunja) vs GTD Inbox status | VK-P01 | S | By design; a default project for quick add already exists (VK-S13). |
| 8 | Desktop quick-entry window and tray untested here | VK-X01 | S | Run the Tauri build on a desktop and check the global shortcut and tray. |
