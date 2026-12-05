Plane: Coverage 100.0% (incl. partial 100.0%), rows 132, Present 132, Partial 0, Missing 0, N/A 0, Native 0; round-10 bugs 5/5 fixed; new bugs 0

# Full benchmark: Trellis vs Plane (Round 11)

- **Tool:** Plane (plane.so), open-source project management: work items, layouts, cycles, modules, pages, views, intake, analytics, AI. Clean room: Plane's public docs and general product knowledge only; no Plane source opened.
- **Source basis:** docs + knowledge (round-10 checklist and source keys, unchanged).
- **Date:** 2026-12-03. **Round 11.** **Trellis commit:** `e00e7ca3` (branch feat/sync-and-native), tested on a frozen copy (`git archive e00e7ca3` → `a11-d/tree`, vendor copied, node_modules linked); nothing under the repository root was changed.
- **How the tests ran:** Playwright Chromium (`NODE_PATH=/opt/node22/lib/node_modules`), 1280×860, en-US, the copy's `app/index.html` over file:// in local mode, browser clock pinned to Mon 2026-11-16 10:00 (outside hosts blocked). Server rows start the copy's real sync server (`tree/server/src/server.js`, `tests/srv.js`) on 127.0.0.1 with one browser context per person or device and local fakes (SMTP sink, HTTP receiver, Slack / Unsplash fakes); some shift the server clock (`tests/clockshift.js`). PWA rows use `node scripts/build-web.js pwa` → `tree/dist/web-pwa` served over http://127.0.0.1 with the service worker controlling the page. Any page error fails a test. One browser at a time.
- **Runner:** `./run-all.sh` runs every file in `tests/` in turn (results appended to `results.jsonl`), then `node collect.js` writes `results.json` (row id → pass/fail + message, latest run of each test). `python3 gen.py` builds both reports and refuses to write if a Present or Partial row has no passing test.
- **Tests:** all written this round by this auditor (round-10 tests were not available). Evidence names `tests/<file>.js:<test id>`; a test id is the `T("…")` / `S("…")` block in that file.
- **Checklist:** the same 132 rows as round 10 (displayed numbering; evidence keys P1–P132). Re-checked against Plane's personal and small-team features; no rows added or removed.

## Score

| Status | Round 10 | Round 11 (this audit) |
|---|---|---|
| Present | 129 | **132** |
| Partial | 3 | **0** |
| Missing | 0 | **0** |
| Different by design | 0 | **0** |
| N/A (web) | 0 | **0** |
| Native — not testable here | 0 | **0** |
| **Total rows** | 132 | **132** |
| **Coverage** = Present ÷ (all − N/A − Native) | 129 ÷ 132 = 97.7% | 132 ÷ 132 = **100.0%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | 98.9% | (132 + 0.5 × 0) ÷ 132 = **100.0%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Work items | 33 | 33 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Layouts | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters & views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Cycles | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Modules | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Epics & initiatives | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Intake | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Pages | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Analytics | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Navigation | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Project settings | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| API & webhooks | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Collaboration | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| AI | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Appearance | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Full table

✓ = the test passed in the final run of `run-all.sh` (see `results.json`).

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id + file:function) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Work items | Create a work item with a title from anywhere in a project (quick create) | WI | Present | PL-01 ✓ (`tests/plane1.js:PL-01`) | Quick add in the project; quick-add syntax (dates, labels, priority) works too. |
| 2 | Work items | Rich-text description (bold, lists, code, images) | WI | Present | PL-02 ✓ (`tests/plane1.js:PL-02`) | Rich-text mode of the notes editor (Markdown underneath); headings, lists, code blocks, images. |
| 3 | Work items | Project identifier and sequence IDs (WEB-12) shown on items | WI | Present | PL-03 ✓ (`tests/plane1.js:PL-03`) | Identifier set in Edit project (upper-cased, unique); cards and the table # column show KIT-n. |
| 4 | Work items | Workflow states per project, grouped Backlog / Unstarted / Started / Completed / Cancelled | WI | Present | PL-04 ✓ (`tests/plane1.js:PL-04`) | Project settings → Use workflow states; state picker in the item panel; state chip on rows. States are opt-in per project (off by default). |
| 5 | Work items | Priority: Urgent, High, Medium, Low, None | WI | Present | PL-05 ✓ (`tests/plane1.js:PL-05`) | Exactly these five with the Mindwtr priority style; the default style shows P1–P4. |
| 6 | Work items | Several assignees per item, picked from members | WI | Present | PL-06 ✓ (`tests/plane1.js:PL-06`) | Assignees chips in the panel and the spreadsheet cell; Assigned to me matches any assignee. Round-2 bug 4 fixed: typing "Priya, Sam" in the old Person field now gives two assignees (R3-WI-06). Names come from People, or member names in a shared space. |
| 7 | Work items | Labels (several per item, coloured) | WI | Present | PL-07 ✓ (`tests/plane1.js:PL-07`) | Tags = labels; colours; managed on Contexts & Tags. |
| 8 | Work items | Start date and due date | WI | Present | PL-08 ✓ (`tests/plane1.js:PL-08`) |  |
| 9 | Work items | Estimates per project: points, categories (S/M/L) or time | WI | Present | PL-09 ✓ (`tests/plane1.js:PL-09`) | Three systems with templates and validation; the item picker uses the project's values. |
| 10 | Work items | Parent and sub-work items, nested in lists | WI | Present | PL-10 ✓ (`tests/plane1.js:PL-10`) | "Subtask" relation; children listed indented under the parent. |
| 11 | Work items | Relations: blocking / blocked by | REL | Present | PL-11 ✓ (`tests/plane1.js:PL-11`) | Inverse stored on the other item; Gantt draws blocking arrows. |
| 12 | Work items | Relations: relates to, duplicate of | REL | Present | PL-11 ✓ (`tests/plane1.js:PL-11`) | Plus precedes/follows, starts/finishes before/after, implements, copied from/to. |
| 13 | Work items | Attachments on a work item | WI | Present | PL-13 ✓ (`tests/plane1.js:PL-13`) |  |
| 14 | Work items | Links (URL with title) on a work item | WI | Present | PL-13 ✓ (`tests/plane1.js:PL-13`) |  |
| 15 | Work items | Comments: rich text, edit and delete | WI | Present | PL-15 ✓ (`tests/plane1.js:PL-15`) | Markdown rendered (bold, code), raw HTML not rendered, edit in place with an "edited" mark, delete. |
| 16 | Work items | Emoji reactions on work items and on comments | WI | Present | PL-16 ✓ (`tests/plane1.js:PL-16`) | Reactions on the work item itself (toggle per emoji) and on comments. |
| 17 | Work items | @mention people in comments and descriptions | WI | Present | PL-17 ✓ (`tests/plane1.js:PL-17`) | Picker on @, mentions recorded on the comment and listed in Mentions. Nobody else is notified (single user). |
| 18 | Work items | Activity history of field changes on the item | WI | Present | PL-18 ✓ (`tests/plane1.js:PL-18`) | Activity (n) section with Updates/Status filter chips; automation changes are attributed. |
| 19 | Work items | Subscribe / unsubscribe to a work item | WI | Present | PL-19 ✓ (`tests/plane1.js:PL-19`) | Subscribe button in the panel; items you create (or are assigned) are subscribed. |
| 20 | Work items | Notification inbox (updates on subscribed items, unread, archive, snooze) | WI | Present | PL-19 ✓ (`tests/plane1.js:PL-19`), PS-20 ✓ (`tests/plane1.js:PS-20`) | Notifications page: synced changes to subscribed items (two browsers, real server), unread / all / snoozed / archived, survives reload. Round-2 bug 6 fixed: the entry sits in an open sidebar group once a project uses states (R3-PS-03). |
| 21 | Work items | Archive a work item and restore it | WI | Present | PL-21 ✓ (`tests/plane1.js:PL-21`) | Item menu → Archive; History → Archived → Restore. Plane only archives completed/cancelled items; Trellis archives any. |
| 22 | Work items | Delete a work item | WI | Present | PL-22 ✓ (`tests/plane1.js:PL-22`) | Goes to Trash (restorable), unlike Plane's permanent delete. |
| 23 | Work items | Make a copy of a work item (same or other project) | WI | Present | PL-23 ✓ (`tests/plane1.js:PL-23`) | Duplicate, and Copy to another project (dates cleared, "copied from" relation). |
| 24 | Work items | Move a work item to another project | WI | Present | PL-23 ✓ (`tests/plane1.js:PL-23`) | Palette "Move to project", project picker, bulk Move to. |
| 25 | Work items | Copy work-item link / ID | WI | Present | PL-25 ✓ (`tests/plane1.js:PL-25`) | Palette "Copy task ID" (KEY-n when the project has an identifier) and Copy link in the item menu. |
| 26 | Work items | Drafts: unfinished create dialogs saved as drafts, Drafts list | CL | Present | PL-26 ✓ (`tests/plane1.js:PL-26`) | Save as draft beside quick add; Drafts page (survives reload) publishes into the project with quick-add syntax parsed, or deletes. |
| 27 | Work items | Bulk operations on selected items (state, priority, assignee, labels, dates, cycle, module, archive, delete) | WI | Present | PL-27 ✓ (`tests/plane1.js:PL-27`) | Bulk bar: state, priority, assignee, cycle, module, estimate, labels, dates, archive, delete; works from list and spreadsheet selection. |
| 28 | Work items | Work-item types (Bug, Story, Epic…) each with its own custom properties | TY | Present | PL-28 ✓ (`tests/plane1.js:PL-28`) | Per-project types, each with its own subset of properties; type column, group and filter. New: a Required switch per type and property; the form view refuses to save without it and marks the field; an item missing it is flagged "Missing required: …" in its panel (R3-WI-28). Quick add creates the item and flags it instead of blocking. |
| 29 | Work items | Recurring work items | CL | Present | PL-29 ✓ (`tests/plane1.js:PL-29`) | Natural-language recurrence; completing creates the next occurrence. |
| 30 | Work items | Work-item templates | CL | Present | PL-30 ✓ (`tests/plane1.js:PL-30`) | Save as template from the item; Templates page. |
| 31 | Work items | Time tracking: log time on an item, worklog totals | WI | Present | PL-31 ✓ (`tests/plane1.js:PL-31`) | Timer on the row/panel, worklog page, Jira worklog upload. |
| 32 | Work items | Peek overview beside the list, and open as full page | LY | Present | PL-32 ✓ (`tests/plane1.js:PL-32`) | Side panel (also popup / in-row modes) and "Open as full page". |
| 33 | Work items | Notification preferences (which events notify you, e-mail on changes) | K | Present | PL-33 ✓ (`tests/plane1.js:PL-33`), PS-33 ✓ (`tests/plane1.js:PS-33`) | Real sync server with a fake SMTP sink, server clock moved 16 min: per-event in-app / e-mail switches; a change from elsewhere is e-mailed after the 15-minute batch; my own change is not. |
| 34 | Layouts | List layout | LY | Present | PL-34 ✓ (`tests/plane2.js:PL-34`) |  |
| 35 | Layouts | Kanban layout grouped by state; drag a card to change the state | LY | Present | PL-35 ✓ (`tests/plane2.js:PL-35`) | Board columns = workflow states; real drag sets the state. Round-2 bug 1 fixed: a card dropped on Cancelled stays in the Cancelled column (closed, not archived); Archive is a separate menu action (R3-LY-02). The list layout hides cancelled items with completed ones by default. |
| 36 | Layouts | Spreadsheet: inline-editable grid of work items | LY | Present | PL-36 ✓ (`tests/plane2.js:PL-36`) | Grid with State, Assignees, Estimate, Cycle, Module, Parent, Sub-items, Created, Updated; inline editors; Due cell now clickable (round-1 bug fixed); windowed rows. |
| 37 | Layouts | Calendar layout; drag to reschedule | LY | Present | PL-37 ✓ (`tests/plane2.js:PL-37`) | Project calendar view (month), real-mouse drag moves the due date. |
| 38 | Layouts | Gantt / timeline with dependencies | LY | Present | PL-38 ✓ (`tests/plane2.js:PL-38`) | Bars from start to due, drag and resize, blocking/precedes arrows, project bar. |
| 39 | Layouts | Display properties: choose which properties show in each layout | LY | Present | PL-39 ✓ (`tests/plane2.js:PL-39`) | Display menu on every project / cycle / module view: display properties for cards and list rows. |
| 40 | Layouts | Group by (state, priority, labels, assignees, cycle, module, created by…) | LY | Present | PL-40 ✓ (`tests/plane2.js:PL-40`) | State, state group, priority, labels, assignees, cycle, module, estimate, type, dates; dragging between cycle columns moves the item. Created-by is not offered (single user). |
| 41 | Layouts | Sub-group by (swimlanes) in kanban and list | LY | Present | PL-41 ✓ (`tests/plane2.js:PL-41`) | Swimlanes on boards (a drop sets both values) and nested groups in lists. |
| 42 | Layouts | Order by (manual, created, updated, start, due, priority) | LY | Present | PL-42 ✓ (`tests/plane2.js:PL-42`) | Sort menu with ascending/descending. |
| 43 | Layouts | Show / hide empty groups | LY | Present | PL-43 ✓ (`tests/plane2.js:PL-43`) | Show empty groups switch, saved with the view. |
| 44 | Layouts | Show / hide sub-work items toggle | LY | Present | PL-43 ✓ (`tests/plane2.js:PL-43`) | Show sub-work items switch, saved with the view. |
| 45 | Filters & views | Rich filters (state, priority, assignee, labels, dates, cycle, module, created by) with AND/OR | VW | Present | PL-45 ✓ (`tests/plane2.js:PL-45`) | Filters menu (state, state group, priority, assignees, my items, labels, cycle, module, estimate, date ranges): OR within a section, AND across; kept with the view after reload. Typed queries know state, cycle, module, estimate, type, assignee = me; unknown values are errors (round-1 bugs fixed). |
| 46 | Filters & views | Saved views in a project (layout + filters + display) | VW | Present | PL-46 ✓ (`tests/plane2.js:PL-46`) | Views per project (list, kanban, table, gantt, calendar, gallery, chart, form) with their own filter; kept after reload. |
| 47 | Filters & views | Workspace views across projects (All, Assigned, custom) | VW | Present | PL-47 ✓ (`tests/plane2.js:PL-47`) | Saved filters span all projects with list/gantt/table/kanban; All and Assigned to me lists. |
| 48 | Filters & views | Publish a view as a public web page | VW | Present | PS-48 ✓ (`tests/plane-srv.js:PS-48`) | Real server: public view (list / kanban / table layouts), visitor votes and comments with approve-first; round-10 bugs 3 (no feedback to the visitor) and 4 ("read-only table" label) re-tested: fixed. |
| 49 | Filters & views | Export work items (CSV, XLSX, JSON) | VW | Present | PL-49 ✓ (`tests/plane2.js:PL-49`) | View CSV export, bulk CSV, full JSON backup, and now XLSX from a table view with its visible columns and filtered rows (workbook unzipped and checked, R3-IG-04). |
| 50 | Cycles | Create cycles with start/end dates; overlapping dates refused | CY | Present | PL-50 ✓ (`tests/plane3.js:PL-50`) | Scoped to one project or all projects; drafts without dates. |
| 51 | Cycles | Current, upcoming, completed (and draft) cycle lists | CY | Present | PL-50 ✓ (`tests/plane3.js:PL-50`) |  |
| 52 | Cycles | Add work items to a cycle | CY | Present | PL-50 ✓ (`tests/plane3.js:PL-50`) | From the item panel or quick add on the cycle page. |
| 53 | Cycles | Cycle progress by state group and estimate points | CY | Present | PL-53 ✓ (`tests/plane3.js:PL-53`) |  |
| 54 | Cycles | Burndown chart (ideal vs actual, count or points) | CY | Present | PL-53 ✓ (`tests/plane3.js:PL-53`) |  |
| 55 | Cycles | Transfer incomplete work items when a cycle ends | CY | Present | PL-55 ✓ (`tests/plane3.js:PL-55`) | Completed items stay; a snapshot is frozen. |
| 56 | Cycles | Automatic rollover / scheduling of unfinished work | CY | Present | PL-56 ✓ (`tests/plane3.js:PL-56`) | Global switch; moves to the next cycle by automation. |
| 57 | Cycles | Cycle analytics: breakdown by assignee, label and state | CY | Present | PL-57 ✓ (`tests/plane3.js:PL-57`) | Breakdown panel by assignee, label and state, by count or estimate points. |
| 58 | Cycles | Archive completed cycles | CY | Present | PL-55 ✓ (`tests/plane3.js:PL-55`) |  |
| 59 | Cycles | Cycle work items in every layout, with filters and display options | CY | Present | PL-57 ✓ (`tests/plane3.js:PL-57`) | Cycle page view tabs (list, board, table, Gantt, calendar) with Filters and Display menus. |
| 60 | Cycles | Status updates on cycles / projects (on track, at risk, off track) with a feed | K | Present | PL-60 ✓ (`tests/plane3.js:PL-60`) | Status updates on cycles and projects: On track / At risk / Off track with text, reactions and comments; the latest status shows on the cycle card and in a Home widget; project updates open from project settings (R3-CY-60). |
| 61 | Modules | Modules with status (backlog, planned, in progress, paused, completed, cancelled) | MD | Present | PL-61 ✓ (`tests/plane3.js:PL-61`) |  |
| 62 | Modules | Module lead and members | MD | Present | PL-62 ✓ (`tests/plane3.js:PL-62`) | Lead and members on each module; shown on the page; modules list filters by person. |
| 63 | Modules | Module start and target dates | MD | Present | PL-61 ✓ (`tests/plane3.js:PL-61`) |  |
| 64 | Modules | Module progress | MD | Present | PL-61 ✓ (`tests/plane3.js:PL-61`) |  |
| 65 | Modules | Module links | MD | Present | PL-61 ✓ (`tests/plane3.js:PL-61`) |  |
| 66 | Modules | Module layouts, analytics, archive | MD | Present | PL-62 ✓ (`tests/plane3.js:PL-62`) | Module pages get every layout, filters and the breakdown panel; archive as before. |
| 67 | Modules | A work item in several modules | MD | Present | PL-61 ✓ (`tests/plane3.js:PL-61`) |  |
| 68 | Epics & initiatives | Epics: large work items grouping sub-items across cycles, with progress | EP | Present | PL-68 ✓ (`tests/plane3.js:PL-68`) | Built-in Epic type; progress rolls up from sub-items at every level; Epics page with progress; its sidebar entry is now visible once a project uses states (R3-PS-03). |
| 69 | Epics & initiatives | Initiatives above projects with roll-up progress | EP | Present | PL-68 ✓ (`tests/plane3.js:PL-68`) | Initiatives with status, lead, dates, linked projects and epics; roll-up progress counts both. |
| 70 | Intake | Intake queue of incoming items awaiting triage | IN | Present | PL-70 ✓ (`tests/plane3.js:PL-70`) | The Inbox, with an Intake section in the item panel. |
| 71 | Intake | Accept an intake item into the project | IN | Present | PL-71 ✓ (`tests/plane3.js:PL-71`) | Set status/project in the panel or run Process inbox (step-by-step clarify). |
| 72 | Intake | Decline (moves to cancelled/declined) | IN | Present | PL-71 ✓ (`tests/plane3.js:PL-71`) | Two-click confirm; archived and marked Declined. |
| 73 | Intake | Snooze an intake item until a date | IN | Present | PL-70 ✓ (`tests/plane3.js:PL-70`) | Tomorrow / next week / date; snoozed items leave the queue and return on the date. |
| 74 | Intake | Mark as duplicate of an existing item | IN | Present | PL-71 ✓ (`tests/plane3.js:PL-71`) | Search, link "duplicate of" and archive. |
| 75 | Intake | Public intake forms (no account needed) | IN | Present | PS-75 ✓ (`tests/plane-srv.js:PS-75`) | Share → form publishes a public form (no account; real server; strict CSP, honeypot, optional e-mail field). The answer now arrives as an intake (Inbox) item of that project, with the submitter's e-mail shown in the panel (R3-IN-04). Needs your own sync server. |
| 76 | Intake | Intake by e-mail (project address) | IN | Present | PS-76 ✓ (`tests/plane-srv.js:PS-76`) | Server API POST /v1/email-in turns an e-mail into a work item (local server; no real mailbox). In the web app the Settings section points to the server address. |
| 77 | Pages | Pages with a rich block editor (slash commands, headings, lists, code) | PG | Present | PL-77 ✓ (`tests/plane4.js:PL-77`) | Wiki links and backlinks; leaving the editor no longer throws (round-10 bug 1 fixed). |
| 78 | Pages | Nested pages | PG | Present | PL-78 ✓ (`tests/plane4.js:PL-78`) |  |
| 79 | Pages | Work items embedded or linked in pages (live) | PG | Present | PL-79 ✓ (`tests/plane4.js:PL-79`) | Linked project/filter views embedded live; edits show at once. |
| 80 | Pages | Page version history (view, compare, restore) | PG | Present | PL-80 ✓ (`tests/plane4.js:PL-80`) | Automatic versions while typing (IndexedDB, survives reload), list with time and device, block diff, restore as a new version. |
| 81 | Pages | Lock a page (read-only) | PG | Present | PL-81 ✓ (`tests/plane4.js:PL-81`) |  |
| 82 | Pages | Publish a page to the web | PG | Present | PS-82 ✓ (`tests/plane-srv.js:PS-82`) | Publish a page through the real server: public link, no token, unpublish → 404; no 'linkify is not defined' page error any more (round-10 bug 1 fixed). |
| 83 | Pages | Favourite, archive / trash and restore pages | PG | Present | PL-83 ✓ (`tests/plane4.js:PL-83`) | Favourite; trash with sub-pages and restore. Public/private access is multi-user. |
| 84 | Pages | Export a page (Markdown / PDF) | PG | Present | PL-84 ✓ (`tests/plane4.js:PL-84`) | Markdown, ZIP with sub-pages, PDF, print. |
| 85 | Pages | Inline comments on page text (threads, replies, resolve) | K | Present | PL-85 ✓ (`tests/plane4.js:PL-85`) | Select text → Comment; thread keeps the quote, mentions, replies, resolve. |
| 86 | Pages | Page outline (table of contents of headings) | K | Present | PL-86 ✓ (`tests/plane4.js:PL-86`) | [[toc]] block lists the headings. |
| 87 | Pages | Pages that belong to a project (project pages) | PG | Present | PL-87 ✓ (`tests/plane4.js:PL-87`) | Project settings → "New page in this project" (page gets the projectId), "Pages (n)" opens the project's page list, the project header lists its pages, and a page's More → Move to project… moves it to another project or the workspace (R3-PS-91). |
| 88 | Analytics | Workspace analytics overview (totals by state group) | AN | Present | PL-88 ✓ (`tests/plane4.js:PL-88`) |  |
| 89 | Analytics | Custom analytics: measure × dimension × segment | AN | Present | PL-89 ✓ (`tests/plane4.js:PL-89`) | X axis × segment (stacked bars) × count or estimate points, project scope; table values checked. |
| 90 | Analytics | Project-level analytics | AN | Present | PL-88 ✓ (`tests/plane4.js:PL-88`) | Project scope selector. |
| 91 | Analytics | Dashboards with configurable widgets | AN | Present | PL-91 ✓ (`tests/plane4.js:PL-91`) | Named dashboards on a 4-column grid with Home widgets and bound charts (bar, pie, number; axis state / priority / assignee / label / project); resize and move; kept after reload (R10-AN-91). No line or table chart widget. |
| 92 | Analytics | Home page (widgets: quick links, recents, stickies, your work) | NV | Present | PL-92 ✓ (`tests/plane4.js:PL-92`) | Home widgets: assigned to me, created by me, recent, stickies, cycle progress, your work, status updates, and now quick links (add, edit in a dialog, reorder, delete, open in a new tab, kept after reload; R3-AN-03). |
| 93 | Analytics | Export analytics to CSV | AN | Present | PL-89 ✓ (`tests/plane4.js:PL-89`) | CSV and XLSX export of the analytics table (XLSX unzipped and checked). |
| 94 | Navigation | Command palette with contextual actions (Power K) | NV | Present | PL-94 ✓ (`tests/plane4.js:PL-94`) | Ctrl+K: contextual, commands, navigate, create, tasks. |
| 95 | Navigation | Keyboard shortcuts and a shortcut list | NV | Present | PL-95 ✓ (`tests/plane4.js:PL-95`) | ? and Ctrl+/ open the list; the Plane keyboard preset adds S / P / A property keys on the highlighted item. |
| 96 | Navigation | Search across work items, projects, cycles, modules, pages | NV | Present | PL-96 ✓ (`tests/plane4.js:PL-96`) |  |
| 97 | Navigation | Stickies (quick notes) | NV | Present | PL-97 ✓ (`tests/plane4.js:PL-97`) | Colours, search, reorder. |
| 98 | Navigation | Activity feed across projects | NV | Present | PL-98 ✓ (`tests/plane4.js:PL-98`) |  |
| 99 | Navigation | Your Work: assigned / created / subscribed items and stats | NV | Present | PL-99 ✓ (`tests/plane4.js:PL-99`) | Your work page: counts and tabs Assigned / Created / Subscribed / Recent activity (R10-NV-99). No priority or state charts and no profile pages of other members. |
| 100 | Navigation | Recents | NV | Present | PL-100 ✓ (`tests/plane4.js:PL-100`) | Recent section in the sidebar. |
| 101 | Navigation | Favourites in the sidebar | NV | Present | PL-100 ✓ (`tests/plane4.js:PL-100`) | Projects (first in the sidebar), pages and saved filters. |
| 102 | Project settings | Create projects (name, identifier, description); projects list | PS | Present | PL-102 ✓ (`tests/plane4.js:PL-102`) |  |
| 103 | Project settings | Manage states (add, rename, colour, reorder, default, delete with reassignment) | PS | Present | PL-04 ✓ (`tests/plane1.js:PL-04`) |  |
| 104 | Project settings | Manage labels | PS | Present | PL-07 ✓ (`tests/plane1.js:PL-07`) | Labels are global (shared by every project), not per project as in Plane; colours and nesting work. |
| 105 | Project settings | Set up estimates | PS | Present | PL-09 ✓ (`tests/plane1.js:PL-09`) |  |
| 106 | Project settings | Turn features on/off per project (cycles, modules, pages, intake…) | PS | Present | PL-106 ✓ (`tests/plane4.js:PL-106`) | Project settings switches for cycles, modules, intake and pages. Round-2 bug 5 fixed: with Modules or Cycles switched off, the project's modules and cycles are hidden on the global pages too (R3-PS-03). |
| 107 | Project settings | Project templates | PS | Present | PL-107 ✓ (`tests/plane4.js:PL-107`) | Save as template; new project from the Templates page. |
| 108 | Project settings | Archives (archived items, cycles, modules, projects) with restore | PS | Present | PL-108 ✓ (`tests/plane4.js:PL-108`) | History → Archived, cycle/module archives, Completed projects. |
| 109 | Project settings | Automation: auto-archive closed items after N months | PS | Present | PL-109 ✓ (`tests/plane4.js:PL-109`) |  |
| 110 | Project settings | Automation: auto-close stale open items after N months | PS | Present | PL-109 ✓ (`tests/plane4.js:PL-109`) | Skips items in a current cycle or an active module. |
| 111 | Integrations | GitHub: issue sync and pull-request links / state automation | IG | Present | PL-111 ✓ (`tests/plane4.js:PL-111`) | Pull requests naming MOB-1 (title, body or branch) are linked and their state moves the item to the mapped state. Now automatic: checked every 15 minutes while the app is open (pages past 100: 105 PRs read), the last check and its error ("GitHub answered 401") shown in project settings (R3-IG-01, page clock advanced, faked GitHub API through a real fetch). Polling, not a webhook. |
| 112 | Integrations | GitLab: issue sync and merge-request automation | IG | Present | PL-111 ✓ (`tests/plane4.js:PL-111`) | Merge requests linked the same way (branch name), merged → Done, by the same automatic 15-minute check (R3-IG-01). |
| 113 | Integrations | Slack: create work items from messages, notifications | IG | Present | PS-113 ✓ (`tests/plane-srv.js:PS-113`) | Slack against a local fake of Slack's webhook and the sync server's capture endpoint: daily reminders posted, task context menu → Send to Slack, capture from Slack creates a task. |
| 114 | Integrations | Jira importer (projects, issues, states, users) | IG | Present | PL-114 ✓ (`tests/plane4.js:PL-114`) | Jira CSV / JSON import with status, priority, label and user mapping steps; parents become sub-items; "Won't Do" → cancelled. Comments and attachments are not imported. |
| 115 | Integrations | Linear importer | IG | Present | PL-114 ✓ (`tests/plane4.js:PL-114`) | Linear CSV / JSON team export through the same mapping (states, labels, parents, done / cancelled). The Estimate column is not imported. |
| 116 | Integrations | Asana importer | IG | Present | PL-114 ✓ (`tests/plane4.js:PL-114`) | Asana JSON through the mapping steps (project, due, assignee, tags, completed, subtasks); the CSV wizard now maps Name, Assignee and Completed At (round-1 bug fixed). |
| 117 | Integrations | CSV import with column mapping | IG | Present | PL-114 ✓ (`tests/plane4.js:PL-114`) | Wizard with mapping, date order and preview; fields: title, description, dates, priority, labels, project, reminder, done. |
| 118 | API & webhooks | REST API with personal API tokens | API | Present | PS-118 ✓ (`tests/plane-srv.js:PS-118`) | API tokens (read / write / capture scopes, project limit, expiry), If-Match 412 on stale writes, revoke. |
| 119 | API & webhooks | Outgoing webhooks on work-item events | API | Present | PS-119 ✓ (`tests/plane-srv.js:PS-119`) | Outgoing webhooks to a local receiver, HMAC-SHA256 over timestamp.body with the shown secret. |
| 120 | API & webhooks | MCP server so AI assistants can read and create work items | K | Present | PS-120 ✓ (`tests/plane-srv.js:PS-120`) | MCP server over HTTP: initialize, tools/list, capture, search; the captured item syncs to the app. |
| 121 | Collaboration | Project members and project roles | CO | Present | PS-121 ✓ (`tests/plane-srv.js:PS-121`) | Project roles inside a shared space (three people, three browser contexts, real server): per-project member and role, a non-member does not get the project. |
| 122 | Collaboration | Workspace members and invitations | CO | Present | PS-121 ✓ (`tests/plane-srv.js:PS-121`) | Settings → Sync → Shared spaces (Labs): create a space, invite by link (role, expiry, uses, join at once or after approval, Copy), join screen with name and host shown first, "Let in" for pending members, Members table, remove (second click), leave, transfer, audit log; three browsers on a real server (R3-CO-01). Invitations are links, not e-mails. |
| 123 | Collaboration | Roles and permissions (admin, member, guest) | CO | Present | PS-121 ✓ (`tests/plane-srv.js:PS-121`) | Owner / admin / editor / commenter / viewer, enforced on the device and the server; editors cannot publish space content; commenters comment with mouse and keyboard (R10-CO-01). No guest role with per-project access. |
| 124 | Collaboration | Real-time collaborative editing | CO | Present | PS-124 ✓ (`tests/plane-srv.js:PS-124`) | Live channel on the real server: presence avatar and caret, typing appears in the other open editor; round-10 bug 2 stress (both carets at one spot, typing at the same moment) repeated: both words kept, no interleaving. |
| 125 | Collaboration | Several workspaces, switch between them | CO | Present | PS-121 ✓ (`tests/plane-srv.js:PS-121`) | Workspaces with a switcher; a joined shared space appears there as a workspace of its own (R3-CO-01). |
| 126 | AI | AI chat that answers from workspace data (Ask mode) | AI | Present | PL-126 ✓ (`tests/plane4.js:PL-126`) | Host model (claude.ai) or own key; cites items. |
| 127 | AI | AI writing help in the editor | AI | Present | PL-127 ✓ (`tests/plane4.js:PL-127`) | Continue, improve, summarise, translate, Ask AI. |
| 128 | AI | AI that creates or changes work items (Build mode) | AI | Present | PL-128 ✓ (`tests/plane4.js:PL-128`) | AI chat → Make changes: review list, Apply, Undo; priority Urgent now accepted (round-10 bug 5 fixed). |
| 129 | Appearance | Light, dark and system themes | TH | Present | PL-129 ✓ (`tests/plane4.js:PL-129`) |  |
| 130 | Appearance | Custom theme colours | TH | Present | PL-129 ✓ (`tests/plane4.js:PL-129`) | Accent colours, palettes, theme JSON; Plane-style look preset in Settings → Appearance (light and dark). |
| 131 | Appearance | Usable at phone width (responsive web / mobile apps) | TH | Present | PL-131 ✓ (`tests/plane4.js:PL-131`) | Every Plane-style page (project, cycle, Home, Epics, Notifications, Drafts, Analytics) fits 400 px in light and dark with the Plane look. |
| 132 | Appearance | Interface languages | TH | Present | PL-132 ✓ (`tests/plane4.js:PL-132`) | 30 languages. |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Reason |
|---|---|---|---|---|
| 82 | Publish a page to the web | Partial | **Present** | PS-82 on the real server: typing in a page, then More → Share no longer throws `linkify is not defined` (round-10 bug 1 fixed); public link, no token, unpublish → 404 all pass. |
| 113 | Slack: create work items from messages, notifications | Partial | **Present** | PS-113: Slack is now built: daily reminders posted to the Slack webhook (local fake), task menu → Send to Slack, and capture from Slack through the sync server's endpoint creates a task. |
| 121 | Project members and project roles | Partial | **Present** | PS-121: per-project members and roles inside one shared space now exist (Share → project roles); with three people on the real server a project limited to one member is not delivered to the other. |

Notes rewritten without a status change: 33, 48, 76, 77, 104, 118–120, 124, 128 (see their gap notes).

## Round-10 bugs

| # | Round-10 bug | Round 11 | Test |
|---|---|---|---|
| 1 | Medium — leaving a page editor throws `linkify is not defined` | **Fixed**: type in a page, click More → Share: no page error | `tests/plane-srv.js:PS-82` (and every page test, since any page error fails it: `plane3.js`, `plane4.js` P77–P83) |
| 2 | Medium (intermittent) — live merge interleaved two people's letters | **Fixed** (not reproduced): both carets at the end of one paragraph, " alpha" / " beta" typed at the same moment, repeated; both words whole on both devices | `tests/plane-srv.js:PS-124` |
| 3 | Low — no feedback to a visitor after an approve-first comment | **Fixed**: the visitor is told the comment waits for approval | `tests/plane-srv.js:PS-48` |
| 4 | Low — share chooser says "read-only table" | **Fixed**: the label no longer says read-only table | `tests/plane-srv.js:PS-48` |
| 5 | Low — AI "Make changes" can't set Urgent | **Fixed**: both changes listed, Apply makes the item Urgent | `tests/plane4.js:PL-128` |

## New bugs (round 11)

None found in the Plane rows. Every Plane test passed with no page error.

## N/A and Native rows against the PWA build

No Plane row is N/A (web) or Native, so there was nothing to re-score. The PWA build itself was built and served (see `tests/pwa.js`, shared with the Vikunja report): manifest with share_target (files), file_handlers, shortcuts, launch_handler, protocol_handlers, widgets; the service worker controls the page.

## Prioritised gap list (round 11)

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. No Plane row is short of Present; these are the thinnest spots seen while testing.

| Pri | Gap (rows) | Size | Build hint |
|---|---|---|---|
| 1 | Labels are global, not per project (104) | M | Optional per-project label sets (a project's label list filters the picker), keeping global labels as the default. |
| 2 | Email to Trellis in the web app relies on the sync server address and an external mail relay (76) | M | A guided setup in Settings → Integrations that shows the personal inbound address and tests it end to end. |
| 3 | Slack integration checked only against local fakes (113) | S | One manual run against a real Slack workspace (webhook, Send to Slack, capture). |
| 4 | Live co-editing robustness (124) | M | Keep the same-position stress test in CI; add an offline-concurrent-edit case for one paragraph. |
| 5 | Guest role with item-level sharing (123) | M | A guest sees only shared projects or items and may comment / create intake items. |
