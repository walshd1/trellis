Vikunja (single-user features): Coverage 97.3% (incl. partial 98.7%), rows 151, Present 146, Partial 4, Missing 0, N/A 0, Native 1; round-10 bugs 3/3 fixed (plus both High repeat bugs from the brief); new bugs 3

# Full benchmark: Trellis vs Vikunja, single-user features (Round 11)

- **Tool:** Vikunja (single-user features). Scope as in round 10: personal use; sharing, teams, link shares, assignees, mentions, webhooks and account settings excluded.
- **Source basis:** docs (Vikunja user help pages, from knowledge) + knowledge; no Vikunja source code opened; outside network blocked.
- **Date:** 2026-12-03. **Round 11.** **Trellis commit:** `e00e7ca3` (branch feat/sync-and-native), tested on a frozen copy (`git archive e00e7ca3` → `a11-d/tree`, vendor copied, node_modules linked); nothing under the repository root was changed.
- **How the tests ran:** Playwright Chromium (`NODE_PATH=/opt/node22/lib/node_modules`), 1280×860, en-US, the copy's `app/index.html` over file:// in local mode, browser clock pinned to Mon 2026-11-16 10:00 (outside hosts blocked). Server rows start the copy's real sync server (`tree/server/src/server.js`, `tests/srv.js`) on 127.0.0.1 with one browser context per person or device and local fakes (SMTP sink, HTTP receiver, Slack / Unsplash fakes); some shift the server clock (`tests/clockshift.js`). PWA rows use `node scripts/build-web.js pwa` → `tree/dist/web-pwa` served over http://127.0.0.1 with the service worker controlling the page. Any page error fails a test. One browser at a time.
- **Runner:** `./run-all.sh` runs every file in `tests/` in turn (results appended to `results.jsonl`), then `node collect.js` writes `results.json` (row id → pass/fail + message, latest run of each test). `python3 gen.py` builds both reports and refuses to write if a Present or Partial row has no passing test.
- **Tests:** all written this round by this auditor (round-10 tests were not available). Evidence names `tests/<file>.js:<test id>`; a test id is the `T("…")` / `S("…")` block in that file.
- **Setup:** every Vikunja test first applies Settings → Presets → Vikunja (look, keys, quick-add syntax, 30-day trash, paste lines directly) through the UI (`tests/vseed.js:VIK`).
- **Checklist:** the same 151 rows as round 10; no rows added or removed.

## Score

| Status | Round 10 | Round 11 (this audit) |
|---|---|---|
| Present | 147 | **146** |
| Partial | 3 | **4** |
| Missing | 0 | **0** |
| Different by design | 0 | **0** |
| N/A (web) | 0 | **0** |
| Native — not testable here | 1 | **1** |
| **Total rows** | 151 | **151** |
| **Coverage** = Present ÷ (all − N/A − Native) | 147 ÷ 150 = 98.0% | 146 ÷ 150 = **97.3%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | 99.0% | (146 + 0.5 × 4) ÷ 150 = **98.7%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick Add Magic | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 28 | 27 | 1 | 0 | 0 | 0 | 0 | 96.4% | 98.2% |
| Dates, reminders & repeat | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Projects | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Views | 30 | 28 | 2 | 0 | 0 | 0 | 0 | 93.3% | 96.7% |
| Filters | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Saved filters | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Home, upcoming & labels | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Search & keyboard | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Trash | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Import, export & settings | 17 | 15 | 1 | 0 | 0 | 0 | 1 | 93.8% | 96.9% |

## Full table

✓ = the test passed in the final run of `run-all.sh` (see `results.json`). Partial rows have a passing test that records the gap (message starts with PARTIAL).

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id + file:function) | Gap note |
|---|---|---|---|---|---|---|
| VK-Q01 | Quick Add Magic | *label adds a label, created if missing; several allowed | help/quick-add-magic.mdx | Present | VK-Q01 ✓ (`tests/vik1.js:VK-Q01`) |  |
| VK-Q02 | Quick Add Magic | *"multi word" label in quotes | help/quick-add-magic.mdx | Present | VK-Q02 ✓ (`tests/vik1.js:VK-Q02`) |  |
| VK-Q03 | Quick Add Magic | +Project / +"Office Move" moves the task into an existing project | help/quick-add-magic.mdx | Present | VK-Q03 ✓ (`tests/vik1.js:VK-Q03`) |  |
| VK-Q04 | Quick Add Magic | !1 … !5 priority (low to urgent) | help/quick-add-magic.mdx | Present | VK-Q04 ✓ (`tests/vik1.js:VK-Q04`) |  |
| VK-Q05 | Quick Add Magic | Relative dates: today, tonight, tomorrow, next monday, this weekend, later this week, next week/month, end of month, in 5 days, weekday names | help/quick-add-magic.mdx | Present | VK-Q05 ✓ (`tests/vik1.js:VK-Q05`) |  |
| VK-Q06 | Quick Add Magic | Amounts in words: in two weeks, in a week, in an hour, in 30 minutes, in a year | help/quick-add-magic.mdx | Present | VK-Q06 ✓ (`tests/vik1.js:VK-Q06`) |  |
| VK-Q07 | Quick Add Magic | Specific dates: 17/02/2027, Feb 17, 17th (current month) | help/quick-add-magic.mdx | Present | VK-Q07 ✓ (`tests/vik1.js:VK-Q07`) |  |
| VK-Q08 | Quick Add Magic | Time with 'at': tomorrow at 5pm, next monday at 17:00 | help/quick-add-magic.mdx | Present | VK-Q08 ✓ (`tests/vik1.js:VK-Q08`) |  |
| VK-Q09 | Quick Add Magic | every day / 3 days / week / 2 weeks / month creates a repeat (default mode: add interval to dates) | help/quick-add-magic.mdx | Present | VK-Q09 ✓ (`tests/vik1.js:VK-Q09`) |  |
| VK-Q10 | Quick Add Magic | Whole title in quotes skips parsing | help/quick-add-magic.mdx | Present | VK-Q10 ✓ (`tests/vik1.js:VK-Q10`) |  |
| VK-Q11 | Quick Add Magic | Several lines (Shift+Enter / paste) create several tasks | help/quick-add-magic.mdx | Present | VK-Q11 ✓ (`tests/vik1.js:VK-Q11`) | With the Vikunja preset pasted lines become tasks at once (round-10 gap 5 closed). |
| VK-Q12 | Quick Add Magic | Indented lines become subtasks (any depth) | help/quick-add-magic.mdx | Present | VK-Q12 ✓ (`tests/vik1.js:VK-Q12`) |  |
| VK-Q13 | Quick Add Magic | Todoist-compatible quick-add mode setting | help/quick-add-magic.mdx | Present | VK-Q13 ✓ (`tests/vik1.js:VK-Q13`) |  |
| VK-Q14 | Quick Add Magic | Syntax help next to the input | help/quick-add-magic.mdx | Present | VK-Q14 ✓ (`tests/vik1.js:VK-Q14`) |  |
| VK-Q15 | Quick Add Magic | Default due time applied to date-only quick-add dates (setting) | help/dates-and-reminders.mdx | Present | VK-Q15 ✓ (`tests/vik1.js:VK-Q15`) |  |
| VK-T01 | Tasks | Click a task to open its detail view (Gantt: double-click) | help/tasks.mdx | Present | VK-T01 ✓ (`tests/vik2.js:VK-T01`) |  |
| VK-T02 | Tasks | Edit the title inline in the detail view | help/tasks.mdx | Present | VK-T02 ✓ (`tests/vik2.js:VK-T02`) |  |
| VK-T03 | Tasks | Done button marks done; click again to reopen | help/tasks.mdx | Present | VK-T03 ✓ (`tests/vik2.js:VK-T03`) |  |
| VK-T04 | Tasks | Rich-text description: headings, bold, lists; markdown shortcuts; pasted markdown converted | help/tasks.mdx | Present | VK-T04 ✓ (`tests/vik2.js:VK-T04`) |  |
| VK-T05 | Tasks | Favorite a task; it appears in a Favorites list | help/tasks.mdx | Present | VK-T05 ✓ (`tests/vik2.js:VK-T05`) | Called Important. |
| VK-T06 | Tasks | Duplicate copies dates, repeat, priority, progress, color, reminders, labels; links 'copied from'; not comments | help/tasks.mdx | Present | VK-T06 ✓ (`tests/vik2.js:VK-T06`) |  |
| VK-T07 | Tasks | Delete moves to trash without confirmation, with Undo | help/tasks.mdx | Present | VK-T07 ✓ (`tests/vik2.js:VK-T07`) |  |
| VK-T08 | Tasks | Labels field: search/add existing labels, create new inline | help/labels.mdx | Present | VK-T08 ✓ (`tests/vik2.js:VK-T08`) |  |
| VK-T09 | Tasks | Priority Unset … Do Now (five levels) | help/tasks.mdx | Present | VK-T09 ✓ (`tests/vik2.js:VK-T09`) |  |
| VK-T10 | Tasks | Progress percent 0–100 | help/tasks.mdx | Present | VK-T10 ✓ (`tests/vik2.js:VK-T10`) | Slider in steps of 10. |
| VK-T11 | Tasks | Task colour shown in Kanban and Gantt | help/tasks.mdx | Present | VK-T11 ✓ (`tests/vik2.js:VK-T11`) |  |
| VK-T12 | Tasks | Start, end and due dates; typed dates accepted without the picker | help/dates-and-reminders.mdx | Present | VK-T12 ✓ (`tests/vik2.js:VK-T12`) |  |
| VK-T13 | Tasks | Upload attachments (f key, drag into editor) | help/tasks.mdx | Present | VK-T13 ✓ (`tests/vik2.js:VK-T13`) | Upload button, drop on the open task, and the Vikunja 'f' key now opens the file picker (round-10 bug 2 fixed). |
| VK-T14 | Tasks | Attachment previews: image zoom, PDF, video, audio | help/tasks.mdx | Present | VK-T14 ✓ (`tests/vik2.js:VK-T14`) |  |
| VK-T15 | Tasks | Add a relation; the other task shows the inverse automatically | help/relation_kinds.mdx | Present | VK-T15 ✓ (`tests/vik2.js:VK-T15`) |  |
| VK-T16 | Tasks | All relation kinds: subtask/parent, related, duplicate of/duplicates, blocking/blocked by, precedes/follows, copied from/to | help/relation_kinds.mdx | Present | VK-T15 ✓ (`tests/vik2.js:VK-T15`) |  |
| VK-T17 | Tasks | Remove a relation | help/relation_kinds.mdx | Present | VK-T15 ✓ (`tests/vik2.js:VK-T15`) |  |
| VK-T18 | Tasks | Setting: default relation type | help/settings.mdx | Partial | VK-T18 ✓ (`tests/vik2.js:VK-T18`) | PARTIAL: the relation picker preselects S.settings.defaultRelation (and remembers the last kind for the session), but no Settings control sets it (drawer.js:132 is the only reader; no writer in any settings page). |
| VK-T19 | Tasks | Move a task via the project field or by dragging onto a sidebar project | help/tasks.mdx | Present | VK-T19 ✓ (`tests/vik2.js:VK-T19`) |  |
| VK-T20 | Tasks | Kanban bucket picker in the detail view (done bucket marks done) | help/tasks.mdx | Present | VK-T20 ✓ (`tests/vik2.js:VK-T20`) |  |
| VK-T21 | Tasks | Comments under the description; order toggle | help/tasks.mdx | Present | VK-T21 ✓ (`tests/vik2.js:VK-T21`) |  |
| VK-T22 | Tasks | Checklist with progress shown on the task in the list | help/tasks.mdx | Present | VK-T22 ✓ (`tests/vik2.js:VK-T22`) | Separate checklist field, not checkboxes inside the description. |
| VK-T23 | Tasks | Hover preview card in the list view | help/tasks.mdx | Present | VK-T23 ✓ (`tests/vik2.js:VK-T23`) |  |
| VK-T24 | Tasks | Bookmarklet / ?title=&url=&description= opens a prefilled new-task form, created on Enter | help/tasks.mdx | Present | VK-T24 ✓ (`tests/vik2.js:VK-T24`) | Link goes into the notes and the task's links (not 'at the top of the description' rich text); title parsed with quick-add syntax. |
| VK-T25 | Tasks | Share a page from the phone (share target) into a new task | help/tasks.mdx | Present | PWA-T25 ✓ (`tests/pwa.js:PWA-T25`) | PWA build over http://127.0.0.1 (service worker controlling): a multipart POST to the manifest's share_target action creates a task with the shared URL. |
| VK-T26 | Tasks | Task identifier (PROJ-42) shown on the task | help/tasks.mdx | Present | VK-T26 ✓ (`tests/vik2.js:VK-T26`) | HOME-n on kanban cards, in the task details (copy chip) and in the optional table # column; not shown on list-view rows. |
| VK-T27 | Tasks | '.' copies identifier; twice adds the title; three times adds the URL; Ctrl+. copies URL | help/accessibility.mdx | Present | VK-T26 ✓ (`tests/vik2.js:VK-T26`) | Vikunja key preset. |
| VK-T28 | Tasks | Overdue tasks highlighted in every view | help/views.mdx | Present | VK-T28 ✓ (`tests/vik2.js:VK-T28`) |  |
| VK-D01 | Dates, reminders & repeat | Absolute reminder at a date/time fires an in-app notification | help/dates-and-reminders.mdx | Present | VK-D01 ✓ (`tests/vik3.js:VK-D01`) |  |
| VK-D02 | Dates, reminders & repeat | Relative reminders to due/start/end (needs that date) | help/dates-and-reminders.mdx | Present | VK-D02 ✓ (`tests/vik3.js:VK-D02`) |  |
| VK-D03 | Dates, reminders & repeat | Several reminders per task | help/dates-and-reminders.mdx | Present | VK-D02 ✓ (`tests/vik3.js:VK-D02`) |  |
| VK-D04 | Dates, reminders & repeat | Email reminders and daily overdue digest | help/settings.mdx | Present | VS-D04 ✓ (`tests/vik-srv.js:VS-D04`) | Real sync server + local SMTP sink: settings saved on the server, 'send digest now' mails the overdue task, a reminder is mailed when it comes due (server clock moved 3 min). |
| VK-D05 | Dates, reminders & repeat | Repeat quick buttons (every day / week / 30 days) and custom hours/days/weeks interval | help/dates-and-reminders.mdx | Present | VK-D05 ✓ (`tests/vik3.js:VK-D05`) |  |
| VK-D06 | Dates, reminders & repeat | Default repeat mode: add the interval to the task's current dates | help/dates-and-reminders.mdx | Present | VK-D06 ✓ (`tests/vik3.js:VK-D06`) |  |
| VK-D07 | Dates, reminders & repeat | Monthly repeat mode keeps the day, clamping to month end | help/dates-and-reminders.mdx | Present | VK-D07 ✓ (`tests/vik3.js:VK-D07`) |  |
| VK-D08 | Dates, reminders & repeat | Repeat from completion date | help/dates-and-reminders.mdx | Present | VK-D08 ✓ (`tests/vik3.js:VK-D08`) |  |
| VK-D09 | Dates, reminders & repeat | Completing a repeating task moves the same task's dates forward | help/dates-and-reminders.mdx | Present | VK-D09 ✓ (`tests/vik3.js:VK-D09`) | Repeat mode select → 'Move this task's dates forward' works on an existing repeat (round-10 High bug fixed); completing keeps the same task open with due, start and planned dates moved one interval (round-10 High bug 'keeps the old planned date' fixed). |
| VK-D10 | Dates, reminders & repeat | Checklist unchecked when the task repeats | help/dates-and-reminders.mdx | Present | VK-D10 ✓ (`tests/vik3.js:VK-D10`) |  |
| VK-D11 | Dates, reminders & repeat | Reminders move forward with the repeat | help/dates-and-reminders.mdx | Present | VK-D10 ✓ (`tests/vik3.js:VK-D10`) |  |
| VK-P01 | Projects | Inbox project as the default capture place | help/projects.mdx | Present | VK-P01 ✓ (`tests/vik3.js:VK-P01`) | The Vikunja preset offers the switch (dialog → Inbox as a project); captured tasks then land in the Inbox project. |
| VK-P02 | Projects | Create a project with title, parent, description, identifier, colour | help/projects.mdx | Present | VK-P02 ✓ (`tests/vik3.js:VK-P02`) |  |
| VK-P03 | Projects | Sub-projects at any depth | help/projects.mdx | Present | VK-P02 ✓ (`tests/vik3.js:VK-P02`) |  |
| VK-P04 | Projects | Create a sub-project from the project menu | help/projects.mdx | Present | VK-P04 ✓ (`tests/vik3.js:VK-P04`) |  |
| VK-P05 | Projects | Projects overview page | help/projects.mdx | Present | VK-P04 ✓ (`tests/vik3.js:VK-P04`) |  |
| VK-P06 | Projects | Project background image (upload / Unsplash) and background brightness | help/projects.mdx | Present | VK-P06 ✓ (`tests/vik3.js:VK-P06`) | Upload and dimming slider; Unsplash search checked only against a local fake of the Unsplash API (browser route). |
| VK-P07 | Projects | Archive a project: hidden and read-only; unarchive later | help/projects.mdx | Present | VK-P07 ✓ (`tests/vik3.js:VK-P07`) |  |
| VK-P08 | Projects | Duplicate a project (tasks, views, sub-projects, settings) | help/projects.mdx | Present | VK-P08 ✓ (`tests/vik3.js:VK-P08`) | Tasks, views, sub-projects and their tasks copied; the copy has no identifier (identifiers must stay unique). |
| VK-P09 | Projects | Favorite a project; shown at the top of the sidebar | help/projects.mdx | Present | VK-P08 ✓ (`tests/vik3.js:VK-P08`) |  |
| VK-P10 | Projects | Delete project to trash: dialog shows sub-project and task counts; Undo | help/projects.mdx | Present | VK-P10 ✓ (`tests/vik3.js:VK-P10`) |  |
| VK-V01 | Views | Four default views per project: List, Gantt, Table, Kanban | help/views.mdx | Present | VK-V01 ✓ (`tests/vik4.js:VK-V01`) |  |
| VK-V02 | Views | Manage views: create, edit title/type/filter, delete, reorder | help/views.mdx | Present | VK-V02 ✓ (`tests/vik4.js:VK-V02`) |  |
| VK-V03 | Views | Per-view filter: only matching tasks show | help/views.mdx | Present | VK-V02 ✓ (`tests/vik4.js:VK-V02`) |  |
| VK-V04 | Views | Setting: which view a project opens in | help/settings.mdx | Present | VK-V01 ✓ (`tests/vik4.js:VK-V01`) |  |
| VK-V05 | Views | Each view remembers its sort/filter/range | help/views.mdx | Present | VK-V05 ✓ (`tests/vik4.js:VK-V05`) | Stored in the project data (syncs), not per browser. |
| VK-V06 | Views | List: drag to reorder tasks manually | help/views.mdx | Present | VK-V06 ✓ (`tests/vik4.js:VK-V06`) |  |
| VK-V07 | Views | List hides done tasks by default (filter done = false) | help/views.mdx | Present | VK-V06 ✓ (`tests/vik4.js:VK-V06`) |  |
| VK-V08 | Views | List sort: manual, title, due/start/end, priority, % done, created, updated; asc/desc | help/views.mdx | Present | VK-V05 ✓ (`tests/vik4.js:VK-V05`) |  |
| VK-V09 | Views | Table: choose visible columns | help/views.mdx | Present | VK-V09 ✓ (`tests/vik4.js:VK-V09`) |  |
| VK-V10 | Views | Table: filter option | help/views.mdx | Present | VK-V09 ✓ (`tests/vik4.js:VK-V09`) | Set as the table view's filter in the Views dialog; no filter button in the table toolbar. |
| VK-V11 | Views | Table: click a header to sort; Ctrl-click sorts by several columns | help/views.mdx | Present | VK-V09 ✓ (`tests/vik4.js:VK-V09`) |  |
| VK-V12 | Views | Gantt: date range controls and show tasks without dates | help/views.mdx | Present | VK-V12 ✓ (`tests/vik4.js:VK-V12`) |  |
| VK-V13 | Views | Gantt: drag / resize bars to change dates; double-click opens the task | help/views.mdx | Present | VK-V12 ✓ (`tests/vik4.js:VK-V12`) |  |
| VK-V14 | Views | Gantt: subtasks grouped under parent with summary bar | help/views.mdx | Present | VK-V14 ✓ (`tests/vik4.js:VK-V14`) |  |
| VK-V15 | Views | Gantt: open-ended bars fade (only start or only end) | help/views.mdx | Present | VK-V12 ✓ (`tests/vik4.js:VK-V12`) |  |
| VK-V16 | Views | Gantt: add a task from the gantt input | help/views.mdx | Present | VK-V12 ✓ (`tests/vik4.js:VK-V12`) |  |
| VK-V17 | Views | Gantt: relation arrows between tasks | help/views.mdx | Present | VK-V14 ✓ (`tests/vik4.js:VK-V14`) | Arrows for precedes/blocking relations. |
| VK-V18 | Views | Gantt: keyboard move/resize (Tab to bar, arrows; Shift/Ctrl resize) | help/accessibility.mdx | Present | VK-V14 ✓ (`tests/vik4.js:VK-V14`) |  |
| VK-V19 | Views | Kanban: drag cards between buckets | help/views.mdx | Present | VK-V19 ✓ (`tests/vik4.js:VK-V19`) |  |
| VK-V20 | Views | Kanban: create buckets and rename inline | help/views.mdx | Present | VK-V19 ✓ (`tests/vik4.js:VK-V19`) |  |
| VK-V21 | Views | Kanban: collapse a bucket | help/views.mdx | Present | VK-V19 ✓ (`tests/vik4.js:VK-V19`) |  |
| VK-V22 | Views | Kanban: reorder buckets by dragging headers | help/views.mdx | Present | VK-V19 ✓ (`tests/vik4.js:VK-V19`) |  |
| VK-V23 | Views | Kanban: WIP limit — count turns red, add disabled, drag-in refused | help/views.mdx | Present | VK-V23 ✓ (`tests/vik4.js:VK-V23`) |  |
| VK-V24 | Views | Kanban: default bucket receives new tasks; deleting a bucket moves its tasks there; last bucket can't be deleted | help/views.mdx | Present | VK-V23 ✓ (`tests/vik4.js:VK-V23`) |  |
| VK-V25 | Views | Kanban: done bucket — moving in marks done; done elsewhere moves in; reopen moves to default | help/views.mdx | Present | VK-V25 ✓ (`tests/vik4.js:VK-V25`) |  |
| VK-V26 | Views | Setting: always show bucket task count | help/settings.mdx | Partial | VK-V23 ✓ (`tests/vik4.js:VK-V23`) | PARTIAL: the display honours alwaysShowBucketCount (every bucket shows its count when it is on), but no Settings control sets it (only a settings-file import can, io/settings-file.js:43). |
| VK-V27 | Views | Kanban cards show colour, due date, comment count, labels | help/views.mdx | Present | VK-V27 ✓ (`tests/vik4.js:VK-V27`) |  |
| VK-V28 | Views | Kanban: attachment image as card cover | help/views.mdx | Partial | VK-V27 ✓ (`tests/vik4.js:VK-V27`) | PARTIAL: the Cover button sets the cover and the card gets an <img>, but its src is /_blob/<id> (project-pages.js:482 ignores attSrc), so the cover is a broken image in the local and installed app; only the claude.ai page serves /_blob/. |
| VK-V29 | Views | Kanban: filter-based buckets (filled by queries, no dragging) | help/views.mdx | Present | VK-V29 ✓ (`tests/vik4.js:VK-V29`) |  |
| VK-F01 | Filters | Query syntax field operator value (priority >= 3, done = false …) | help/filters.mdx + docs/integrations/filters.mdx | Present | VK-F01 ✓ (`tests/vik5.js:VK-F01`) |  |
| VK-F02 | Filters | Combine with && / \|\| and parentheses | help/filters.mdx + docs/integrations/filters.mdx | Present | VK-F01 ✓ (`tests/vik5.js:VK-F01`) |  |
| VK-F03 | Filters | All single-user fields: done, priority, percentDone, dueDate, startDate, endDate, doneAt, assignees-excluded, labels, project, reminders, created, updated | help/filters.mdx + docs/integrations/filters.mdx | Present | VK-F01 ✓ (`tests/vik5.js:VK-F01`) |  |
| VK-F04 | Filters | Operators: = != > >= < <= like in / not in | help/filters.mdx + docs/integrations/filters.mdx | Present | VK-F01 ✓ (`tests/vik5.js:VK-F01`) |  |
| VK-F05 | Filters | Relative date math now+7d, now/d, units s..y; fixed date anchor 2024-03-11\|\|+1M | help/filters.mdx + docs/integrations/filters.mdx | Present | VK-F01 ✓ (`tests/vik5.js:VK-F01`) |  |
| VK-F06 | Filters | Include tasks without a value (on by default in the UI) | help/filters.mdx + docs/integrations/filters.mdx | Present | VK-F06 ✓ (`tests/vik5.js:VK-F06`) | The option works; with the Vikunja preset a new saved filter starts with it ON (round-10 bug 3 fixed; preset choice C45). |
| VK-F07 | Filters | Autocomplete for fields, labels and projects in the filter editor | help/filters.mdx + docs/integrations/filters.mdx | Present | VK-F06 ✓ (`tests/vik5.js:VK-F06`) |  |
| VK-SF01 | Saved filters | Create a saved filter (title, description, query) | help/saved-filters.mdx | Present | VK-F06 ✓ (`tests/vik5.js:VK-F06`) |  |
| VK-SF02 | Saved filters | New filter starts with done = false | help/saved-filters.mdx | Present | VK-F06 ✓ (`tests/vik5.js:VK-F06`) |  |
| VK-SF03 | Saved filters | Edit and delete (with confirmation) | help/saved-filters.mdx | Present | VK-SF03 ✓ (`tests/vik5.js:VK-SF03`) |  |
| VK-SF04 | Saved filters | Listed in the sidebar and in Ctrl+K | help/saved-filters.mdx | Present | VK-SF03 ✓ (`tests/vik5.js:VK-SF03`) |  |
| VK-SF05 | Saved filters | List / Gantt / Table / Kanban views inside saved filters | help/saved-filters.mdx | Present | VK-SF03 ✓ (`tests/vik5.js:VK-SF03`) |  |
| VK-SF06 | Saved filters | Kanban on a saved filter keeps tasks in sync as they enter/leave the filter | help/saved-filters.mdx | Present | VK-SF06 ✓ (`tests/vik5.js:VK-SF06`) |  |
| VK-SF07 | Saved filters | Favorite a saved filter; use a saved filter as the home screen | help/saved-filters.mdx | Present | VK-SF03 ✓ (`tests/vik5.js:VK-SF03`) |  |
| VK-H01 | Home, upcoming & labels | Home quick-add puts tasks in the default project | help/dashboard.mdx | Present | VK-H01 ✓ (`tests/vik5.js:VK-H01`) |  |
| VK-H02 | Home, upcoming & labels | Home shows upcoming tasks: overdue first, then by due date | help/dashboard.mdx | Present | VK-H01 ✓ (`tests/vik5.js:VK-H01`) | Opt-in: Upcoming must be chosen as the start page (default start page is Focus). |
| VK-H03 | Home, upcoming & labels | Time-of-day greeting on the overview | help/dashboard.mdx | Present | VK-H01 ✓ (`tests/vik5.js:VK-H01`) | Greeting sits on the Upcoming page (Trellis's equivalent of the Vikunja overview); no daily-rotating phrasing. |
| VK-H04 | Home, upcoming & labels | Recently viewed projects on the overview (can be hidden) | help/dashboard.mdx | Present | VK-H01 ✓ (`tests/vik5.js:VK-H01`) | Hide toggle is per device on the page itself (Vikunja: a settings switch). |
| VK-H05 | Home, upcoming & labels | Upcoming view with custom start/end dates | help/dashboard.mdx | Present | VK-H01 ✓ (`tests/vik5.js:VK-H01`) |  |
| VK-H06 | Home, upcoming & labels | Upcoming: show overdue / show tasks without dates checkboxes | help/dashboard.mdx | Present | VK-H01 ✓ (`tests/vik5.js:VK-H01`) |  |
| VK-H07 | Home, upcoming & labels | Labels page: create, edit, delete labels with colour and description | help/labels.mdx | Present | VK-H07 ✓ (`tests/vik5.js:VK-H07`) |  |
| VK-H08 | Home, upcoming & labels | Open a label to see its tasks | help/labels.mdx | Present | VK-H07 ✓ (`tests/vik5.js:VK-H07`) | Label link opens a tag search result list rather than a dedicated label page. |
| VK-K01 | Search & keyboard | Ctrl+K global search over tasks and projects, grouped | help/search-and-navigation.mdx | Present | VK-K01 ✓ (`tests/vik5.js:VK-K01`) |  |
| VK-K02 | Search & keyboard | Scoped search prefixes: +Project, *label, !3 | help/search-and-navigation.mdx | Present | VK-K01 ✓ (`tests/vik5.js:VK-K01`) |  |
| VK-K03 | Search & keyboard | Quick actions in Ctrl+K: new task, new project | help/search-and-navigation.mdx | Present | VK-K01 ✓ (`tests/vik5.js:VK-K01`) |  |
| VK-K04 | Search & keyboard | ? opens the shortcut reference | help/search-and-navigation.mdx | Present | VK-K04 ✓ (`tests/vik5.js:VK-K04`) |  |
| VK-K05 | Search & keyboard | Ctrl+E toggles the menu | help/search-and-navigation.mdx | Present | VK-K04 ✓ (`tests/vik5.js:VK-K04`) | Vikunja key preset. |
| VK-K06 | Search & keyboard | Chords g o / g u / g p / g a and g l / g t / g k / g g | help/accessibility.mdx | Present | VK-K04 ✓ (`tests/vik5.js:VK-K04`) | Vikunja key preset. |
| VK-K07 | Search & keyboard | List: j / k highlight, Enter opens | help/accessibility.mdx | Present | VK-K04 ✓ (`tests/vik5.js:VK-K04`) |  |
| VK-K08 | Search & keyboard | Task keys: t done, Shift+T done & back, l labels, d due, Alt+R reminders, e description, p priority, c colour, r relations, m move, s favorite, u project | help/accessibility.mdx | Present | VK-K08 ✓ (`tests/vik5.js:VK-K08`) | Vikunja key preset; f focuses the link field when attachments are unavailable. |
| VK-K09 | Search & keyboard | Ctrl+S saves; Delete/Backspace deletes the open task | help/accessibility.mdx | Present | VK-K08 ✓ (`tests/vik5.js:VK-K08`) | Fields save on change, Ctrl+S is accepted. |
| VK-K10 | Search & keyboard | Notifications list (bell) with triggered reminders | help/search-and-navigation.mdx | Present | VK-K10 ✓ (`tests/vik5.js:VK-K10`) | History kept per device (not synced). |
| VK-K11 | Search & keyboard | Accessibility: landmarks, skip link, live regions, works at 200% zoom | help/accessibility.mdx | Present | VK-K10 ✓ (`tests/vik5.js:VK-K10`) |  |
| VK-TR01 | Trash | Trash with Tasks and Projects tabs | help/trash.mdx | Present | VK-TR01 ✓ (`tests/vik6.js:VK-TR01`) |  |
| VK-TR02 | Trash | Restore: task back to its project (kanban default/done bucket); project brings its sub-projects | help/trash.mdx | Present | VK-TR01 ✓ (`tests/vik6.js:VK-TR01`) |  |
| VK-TR03 | Trash | Delete forever and empty trash, with confirmation | help/trash.mdx | Present | VK-TR01 ✓ (`tests/vik6.js:VK-TR01`) |  |
| VK-TR04 | Trash | Trashed tasks send no reminders | help/trash.mdx | Present | VK-TR04 ✓ (`tests/vik6.js:VK-TR04`) |  |
| VK-TR05 | Trash | Automatic purge after 30 days; days left shown | help/trash.mdx | Present | VK-TR04 ✓ (`tests/vik6.js:VK-TR04`) | With the preset 30 days (round-10 gap 4 closed); days left shown; sweep purges after 30 days. |
| VK-TR06 | Trash | Opening a deleted task shows an 'in the trash' notice with deletion date, days left, Restore | help/trash.mdx | Present | VK-TR01 ✓ (`tests/vik6.js:VK-TR01`) |  |
| VK-TR07 | Trash | A task whose project is in the trash can't be restored on its own (restore the project first) | help/trash.mdx | Present | VK-TR04 ✓ (`tests/vik6.js:VK-TR04`) |  |
| VK-S01 | Import, export & settings | Export all data as a ZIP | help/import-and-export.mdx | Present | VK-S01 ✓ (`tests/vik6.js:VK-S01`) |  |
| VK-S02 | Import, export & settings | Import a Vikunja export | help/import-and-export.mdx | Present | VK-S01 ✓ (`tests/vik6.js:VK-S01`) |  |
| VK-S03 | Import, export & settings | CSV import: delimiter/date-format detection, column mapping, skip rows, preview | help/import-and-export.mdx | Partial | VK-S03 ✓ (`tests/vik6.js:VK-S03`) | PARTIAL: delimiter (;), columns and D/M/Y detected, mapping, preview and import work; but a file with a preamble line before the header stays in one column after 'Skip rows', because the delimiter is detected once on the raw file (review/flows-data.js:273). |
| VK-S04 | Import, export & settings | Import from Todoist and TickTick | help/import-and-export.mdx | Present | VK-S04 ✓ (`tests/vik6.js:VK-S04`) | Same importers as SP-D06 (re-run here). |
| VK-S05 | Import, export & settings | Import from Trello, Microsoft To Do, WeKan, Planka | help/import-and-export.mdx | Present | VK-S04 ✓ (`tests/vik6.js:VK-S04`) | Trello, Microsoft To Do, WeKan and Planka files imported; sign-in imports (Trello / Microsoft) not run (accounts needed). |
| VK-S06 | Import, export & settings | Colour scheme: System / Light / Dark | help/settings.mdx | Present | VK-S06 ✓ (`tests/vik6.js:VK-S06`) |  |
| VK-S07 | Import, export & settings | Week start day | help/settings.mdx | Present | VK-S06 ✓ (`tests/vik6.js:VK-S06`) | Verified in SP-D11 (Sunday); re-run with Monday here. |
| VK-S08 | Import, export & settings | Minimum priority shown as a badge | help/settings.mdx | Present | VK-S06 ✓ (`tests/vik6.js:VK-S06`) |  |
| VK-S09 | Import, export & settings | Quick Add Magic mode setting (Vikunja / Todoist) | help/settings.mdx | Present | VK-Q13 ✓ (`tests/vik1.js:VK-Q13`), VK-S06 ✓ (`tests/vik1.js:VK-S06`) |  |
| VK-S10 | Import, export & settings | Turn the completion sound off | help/settings.mdx | Present | VK-S06 ✓ (`tests/vik6.js:VK-S06`) |  |
| VK-S11 | Import, export & settings | Interface language | help/settings.mdx | Present | VK-S06 ✓ (`tests/vik6.js:VK-S06`) | Same picker as SP-D10. |
| VK-S12 | Import, export & settings | Timezone setting | help/settings.mdx | Present | VK-S06 ✓ (`tests/vik6.js:VK-S06`) |  |
| VK-S13 | Import, export & settings | Date format setting | help/settings.mdx | Present | VK-S06 ✓ (`tests/vik6.js:VK-S06`) | Applies to dates beyond the coming week; relative names (Today, Tomorrow, weekday) stay. |
| VK-S14 | Import, export & settings | Default project setting | help/settings.mdx | Present | VK-S06 ✓ (`tests/vik6.js:VK-S06`) |  |
| VK-S15 | Import, export & settings | MCP server and API tokens | help/mcp.mdx | Present | VS-S15 ✓ (`tests/vik-srv.js:VS-S15`) | Real server: read / write / capture scopes, project-limited token (other project refused), expiry; MCP capture + search reaching the app. |
| VK-X01 | Import, export & settings | Desktop app: global-shortcut quick-entry window and system tray | help/desktop.mdx | Native — not testable here | PWA-X01 ✓ (`tests/pwa.js:PWA-X01`) | PWA re-score: the installed app offers a 'Quick add' shortcut (taskbar / dock jump list) that opens a capture field (PWA-X01), but a global hotkey and a tray icon are impossible for a web app; desktop/src-tauri implements them and can't run here. |
| VK-X02 | Import, export & settings | CalDAV: sync your tasks with CalDAV to-do apps (Tasks.org, Thunderbird, Apple Reminders) | help (CalDAV) / general knowledge | Present | VS-X02 ✓ (`tests/vik-srv.js:VS-X02`) | Real server /dav/: well-known redirect, one VTODO collection per project, REPORT returns SUMMARY/DUE/CATEGORIES, a client PUT creates a task in the app, completion shows as COMPLETED. |
| VK-X03 | Views | Vikunja layout: task details in a modal over the list; labels as coloured pills; priority label only from High up | Vikunja web UI (knowledge-based) | Present | VK-X03 ✓ (`tests/vik4.js:VK-X03`) | Details open centred over the list; labels as coloured pills; priority badge from High up after Settings → 'Show the badge from: High and up' (the preset leaves it at Low and up). |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Reason |
|---|---|---|---|---|
| VK-T13 | Upload attachments (f key, drag into editor) | Partial | **Present** | VK-T13: the Vikunja 'f' key now opens the file picker (round-10 bug 2 fixed). |
| VK-T18 | Setting: default relation type | Present | **Partial** | VK-T18: no Settings page has a control for the default relation type (every settings category searched); only a stored S.settings.defaultRelation is honoured. Round 10 marked it Present. |
| VK-D09 | Completing a repeating task moves the same task's dates forward | Partial | **Present** | VK-D09: the Repeat mode select switches an existing repeat to 'Move this task's dates forward' without error, and completing moves due, start and planned dates of the same task (both round-10 High bugs fixed). |
| VK-V26 | Setting: always show bucket task count | Present | **Partial** | VK-V23: 'Always show bucket task count' has no control in Settings (Choices page and all categories searched); the stored setting works. Round 10 marked it Present. |
| VK-V28 | Kanban: attachment image as card cover | Present | **Partial** | VK-V27: an uploaded image set as cover renders as a broken image on the kanban card in the local app (src /_blob/<id>); see new bug 1. |
| VK-F06 | Include tasks without a value (on by default in the UI) | Partial | **Present** | VK-F06: with the Vikunja preset a new saved filter starts with 'Include tasks that don't have a value' ticked, as in Vikunja (round-10 bug 3 fixed). |
| VK-S03 | CSV import: delimiter/date-format detection, column mapping, skip rows, preview | Present | **Partial** | VK-S03: 'Skip rows before the header' does not re-detect the delimiter, so a CSV with a preamble line can't be mapped; see new bug 2. |

VK-T25 and VK-X01 were re-tested against the PWA build (below); VK-Q11, VK-P01 and VK-TR05 notes changed because the preset now covers round-10 gaps 4, 5 and 8.

## Round-10 bugs

| # | Round-10 bug | Round 11 | Test |
|---|---|---|---|
| 1 | High — Task → Repeat mode menu throws `MODES is not defined` | **Fixed**: the select switches an existing repeat to 'in place'; no page error | `tests/vik3.js:VK-D09` |
| 1b | High (brief) — completing a repeating task keeps the old planned date | **Fixed**: in-place repeat moves planned 11-18 → 11-25 with due and start | `tests/vik3.js:VK-D09` |
| 2 | Low — Vikunja 'f' key does nothing | **Fixed**: 'f' opens the file picker | `tests/vik2.js:VK-T13`, `tests/vik5.js:VK-K08` |
| 3 | Low — saved filters start with 'include tasks without a value' off | **Fixed** with the Vikunja preset (starts on) | `tests/vik5.js:VK-F06` |

## New bugs (round 11)

1. **Medium — Kanban card cover is a broken image outside the claude.ai page.** Steps: open a task, upload an image (attachments), click its Cover button, look at the kanban board. Expected: the image shows on top of the card. Actual: the card's `<img class="kb-cover">` has `src="/_blob/<id>"`, which only the claude.ai host serves; in the local and installed app it is a broken image (the drawer shows the same attachment fine through `attSrc`). Where: `app/js/projects/project-pages.js:482` (cardHTML builds `/_blob/${cover.id}` instead of calling `attSrc`; `database-ui.js:165` does it right). Rows: VK-V28. Test: `tests/vik4.js:VK-V27`.
2. **Medium — CSV import: "Skip rows before the header" can't fix a file with a preamble line.** Steps: Settings → Data → Other CSV…, choose a semicolon CSV whose first line is a title (e.g. "Exported from MyTool on 16.11.2026") and whose second line is the header; set Skip rows = 1. Expected: the columns and date order are detected on the remaining rows (Vikunja's importer detects the delimiter after skipping). Actual: everything stays in one column ("title", date order M/D/Y) because the delimiter was detected once on the raw file; the file can't be mapped without editing it. Where: `app/js/review/flows-data.js:273` (`Importers.csvDetect(f.text)` once) and `csvPlan` (slices `det.allRows`). Rows: VK-S03. Test: `tests/vik6.js:VK-S03`.
3. **Low — the Vikunja preset leaves the priority badge at "Low and up".** Steps: apply the Vikunja preset, give a task priority 2 (Medium). Expected (Vikunja): the priority label shows only from High up. Actual: Medium and Low badges show until Settings → "Show the badge from" is set to High and up. Where: `app/js/settings/presets.js:57-58` (the preset sets no `minPriorityBadge`). Rows: VK-X03 (kept Present via the setting), VK-S08. Test: `tests/vik4.js:VK-X03`.

## N/A and Native rows against the PWA build

- **VK-X01** (desktop global-shortcut quick-entry window and tray): stays **Native — not testable here**. The installed web app has a "Quick add" shortcut in its jump list that opens a capture field (`tests/pwa.js:PWA-X01` passed), but a system-wide hotkey and a tray icon are not available to a web app; the Tauri code in desktop/ can't run here.
- **VK-T25** (share from the phone into a new task): Present, tested on the PWA build: multipart POST to the manifest's share_target, handled by the service worker, creates a task with the URL (`tests/pwa.js:PWA-T25`).
- Manifest checked: share_target with files, file_handlers, shortcuts (Inbox, Focus, Quick add, …), launch_handler, protocol_handlers, widgets, note_taking.

## Prioritised gap list (round 11)

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first.

| # | Gap | Rows | Effort | Build hint |
|---|---|---|---|---|
| 1 | Kanban card cover broken in the local / installed app | VK-V28 | S | Use `attSrc(cover)` in project-pages.js cardHTML (as database-ui.js does); add a smoke test that checks `naturalWidth > 0`. |
| 2 | CSV import can't skip a preamble line | VK-S03 | S | Re-run delimiter / header / date detection on the rows left after "Skip rows" (or detect the delimiter per line and take the most common). |
| 3 | No Settings control for "always show bucket task count" | VK-V26 | S | Add a switch to Settings → Choices (projects area) bound to `alwaysShowBucketCount`; set it with the Vikunja preset. |
| 4 | No Settings control for the default relation type | VK-T18 | S | A select of relation kinds in Settings → General (tasks) writing `S.settings.defaultRelation`. |
| 5 | Vikunja preset: priority badge from High up | VK-X03, VK-S08 | S | Set `minPriorityBadge: 3` in the Vikunja preset. |
| 6 | Task identifier missing on list-view rows | VK-T26 | S | **Done 2026-12-11 (WS1, G1):** the project's own list rows show HOME-n (`js/core/ui-base.js` rowMeta; `app/test/task-list-polish.smoke.js` WS1-G1). |
| 7 | Unsplash and sign-in imports (Trello / Microsoft) checked only against fakes | VK-P06, VK-S05 | S | One manual run against the real services. |
| 8 | Desktop quick-entry window and tray untested here | VK-X01 | S | Run the Tauri build on a desktop once. |
