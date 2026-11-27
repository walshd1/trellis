# Full benchmark: Trellis vs Plane (round 3)

- **Tool:** Plane (plane.so, github.com/makeplane/plane), open-source project management: work items, cycles, modules, pages, views, intake, analytics. AGPL-3.0. I studied its behaviour only. I read and copied no Plane code, and the clean-room specs below describe behaviour only.
- **Source basis:** docs and product knowledge, the same as rounds 1 and 2 (docs.plane.so excerpts, the plane.so changelog, developers.plane.so). The source keys are listed under "Sources".
- **Date:** 2026-11-21.
- **Trellis commit:** `8069f81`. I tested a frozen copy at `fullbench/plane/r3/trellis/`, with node_modules symlinked. I wrote nothing in /home/user/trellis.
- **Previous report:** round 2, at `e0a786f` (`fullbench/plane/r2/FULL-PLANE.md`). I reused its checklist of 132 rows and its 116 tests.
- **Builders' claims.** The copy's `docs/benchmarks/FULL-PLANE.md` adds a "Round-2 fixes" table: bugs 1–6, and 14 gap rows marked "Present (fixed)" or "Partial (improved)". I treated every claim as unverified and re-tested every row.
  - The builders' file numbers rows by the round-2 gen.py **keys**, not by the displayed row numbers. As a result, every fix note sits on the wrong displayed row. For example, the published-view fix is under row 50 "Create cycles", and the quick-links fix is under row 93 "Export analytics". Rows 78 "Nested pages" and 94 "Command palette" show "Partial (improved)" although nothing about them changed.
- **How the tests ran:**
  - Playwright Chromium, en-US, 1280×860 (1600 px for boards). The clock was pinned to 2026-11-16 10:00, except in tests that talk to a server. Any page error fails a test.
  - Real mouse and keyboard drive the main action of every new test:
    - board drags;
    - typing in panel fields, forms, comment boxes, page blocks and the members screens;
    - selects in the members table;
    - clicks on Copy, Join, Let in and Remove;
    - Home widget editing;
    - project settings switches.
  - Real `server/src/server.js` processes from the frozen copy served the tests that need a server:
    - **Published view and form.** Each one was opened by a stranger in a fresh browser context.
    - **Follow e-mails.** These went to a fake SMTP server written in the test. A test preload shifted the server's clock past the 15-minute batch window. The app code was not changed.
    - **Shared spaces.** `TRELLIS_SYNC_SPACES=1`, with the server also serving the app. Three browser contexts were used: Alice (owner, with a personal server token), Bob, and Carol.
  - Pull-request polling ran with the page clock advanced. GitHub and GitLab were faked through Playwright routes, reached by the app's real `fetch`.
- **Runner:**
  - `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` writes `results.json`: test id → rows, pass/fail and a message.
  - `python3 gen3.py` builds `tables.md`. It stops if a Present row lacks a passing test.
  - Round-3 test files are `t-r3.js` (every fix-wave claim) and `t-r3s.js` (shared spaces). `clock-offset.js` is the server clock preload, and `run-all.log` / `run-r3.log` are the logs.
- **Old tests changed in round 3:**
  - **R2-FV-03 rewritten to the correct behaviour:** the public page must list exactly the view's filtered items, leave archived items out, and show the app's priority label and the workflow state. It passes.
  - **R2-CO-02:** its "no app code calls /v1/spaces" assertion became a note, because the app now has a client.
  - **WI-06:** only the note text changed.
- **Rows:** none added and none removed. I checked the checklist against Plane's personal-use features again and found no missing row.
  - The collaboration rows are displayed as 121 (project members), 122 (members and invitations), 123 (roles), 124 (real-time editing) and 125 (workspaces). The brief's "rows 115–118 and the project-membership row" match no numbering in either report, so I tested all five collaboration rows with the spaces client.
- **Result:** 130 / 130 tests pass: 116 inherited (one rewritten) and 14 new. The scores below are mine, not the builders'.

## Score: rounds 1, 2 and 3

| | Round 1 (`0f54323`) | Round 2 (`e0a786f`) | Round 3 (`8069f81`) |
|---|---|---|---|
| Rows | 126 | 132 | 132 |
| Present | 82 | 114 | **124** |
| Partial | 31 | 15 | **8** |
| Missing | 13 | 3 | **0** |
| N/A, Native, Different by design | 0 | 0 | 0 |
| **Coverage** (Present ÷ rows) | **65.1%** | **86.4%** | **93.9%** |
| **Coverage incl. partial** | **77.4%** | **92.0%** | **97.0%** |

**Against the builders' round-2 fix claims (14 rows plus 6 bugs):**
- **Confirmed:**
  - Bugs 1, 4, 5 and 6, and both parts (filter and labels) of bugs 2 and 3.
  - Required properties per type.
  - XLSX export.
  - Quick links.
  - Automatic PR/MR sync.
  - Project pages.
  - Status updates.
  - Notification preferences with e-mail.
- **Over-claimed (1):** the publish-a-view row (displayed 48) is claimed Present. It stays **Partial**: the public page is still a static table, and the copy never updates by itself (new bug 3).
- **Under-claimed (1):** public intake forms (displayed 75) are claimed "Partial (improved)", pending reply by e-mail. They are **Present** here, because answers now land in the project's intake with the submitter's e-mail.
- **The dashboard row (displayed 91)** is Partial in both reports.
- **Not claimed by the builders but scored here:** the four shared-space rows.
  - Members and invitations: Present.
  - Project membership: Partial.
  - Roles: Partial.
  - Real-time editing: Partial.

## Score (round 3 detail)

| Status | Count |
|---|---|
| Present | 124 |
| Partial | 8 |
| Missing | 0 |
| Different by design | 0 |
| N/A (web) | 0 |
| Native — not testable here | 0 |
| **Total rows** | **132** |
| **Coverage** = Present ÷ (all − N/A − Native) | 124 ÷ 132 = **93.9%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (124 + 0.5 × 8) ÷ 132 = **97.0%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Work items | 33 | 33 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Layouts | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Filters & views | 5 | 4 | 1 | 0 | 0 | 0 | 0 | 80% | 90% |
| Cycles | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Modules | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Epics & initiatives | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Intake | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Pages | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Analytics | 6 | 5 | 1 | 0 | 0 | 0 | 0 | 83% | 92% |
| Navigation | 8 | 7 | 1 | 0 | 0 | 0 | 0 | 88% | 94% |
| Project settings | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Integrations | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 86% | 93% |
| API & webhooks | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Collaboration | 5 | 2 | 3 | 0 | 0 | 0 | 0 | 40% | 70% |
| AI | 3 | 2 | 1 | 0 | 0 | 0 | 0 | 67% | 83% |
| Appearance | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |

## Full table

Test outcome: ✓ passed, ✗ failed. Every Present row's tests passed (checked by gen.py). Source keys are listed under "Sources".

| # | Group | Feature (reference behaviour) | Source | Round 1 | Round 2 | Round 3 | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|---|---|
| 1 | Work items | Create a work item with a title from anywhere in a project (quick create) | WI | Present | Present | **Present** | WI-01 ✓ (t-wi.js) | Quick add in the project; quick-add syntax (dates, labels, priority) works too. |
| 2 | Work items | Rich-text description (bold, lists, code, images) | WI | Present | Present | **Present** | WI-02 ✓ (t-wi.js) | Rich-text mode of the notes editor (Markdown underneath); headings, lists, code blocks, images. |
| 3 | Work items | Project identifier and sequence IDs (WEB-12) shown on items | WI | Present | Present | **Present** | WI-03 ✓ (t-wi.js) | Identifier set in Edit project (upper-cased, unique); cards and the table # column show KIT-n. |
| 4 | Work items | Workflow states per project, grouped Backlog / Unstarted / Started / Completed / Cancelled | WI | Present | Present | **Present** | WI-04 ✓ (t-wi.js) | Project settings → Use workflow states; state picker in the item panel; state chip on rows. States are opt-in per project (off by default). |
| 5 | Work items | Priority: Urgent, High, Medium, Low, None | WI | Present | Present | **Present** | WI-05 ✓ (t-wi.js) | Exactly these five with the Mindwtr priority style; the default style shows P1–P4. |
| 6 | Work items | Several assignees per item, picked from members | WI | Partial | Present | **Present** | R2-WI-06 ✓ (t-r2w.js), R3-WI-06 ✓ (t-r3.js), WI-06 ✓ (t-wi.js) | Assignees chips in the panel and the spreadsheet cell; Assigned to me matches any assignee. Round-2 bug 4 fixed: typing "Priya, Sam" in the old Person field now gives two assignees (R3-WI-06). Names come from People, or member names in a shared space. |
| 7 | Work items | Labels (several per item, coloured) | WI | Present | Present | **Present** | WI-07 ✓ (t-wi.js) | Tags = labels; colours; managed on Contexts & Tags. |
| 8 | Work items | Start date and due date | WI | Present | Present | **Present** | WI-08 ✓ (t-wi.js) |  |
| 9 | Work items | Estimates per project: points, categories (S/M/L) or time | WI | Present | Present | **Present** | WI-09 ✓ (t-wi.js) | Three systems with templates and validation; the item picker uses the project's values. |
| 10 | Work items | Parent and sub-work items, nested in lists | WI | Present | Present | **Present** | WI-10 ✓ (t-wi.js) | "Subtask" relation; children listed indented under the parent. |
| 11 | Work items | Relations: blocking / blocked by | REL | Present | Present | **Present** | WI-11 ✓ (t-wi.js) | Inverse stored on the other item; Gantt draws blocking arrows. |
| 12 | Work items | Relations: relates to, duplicate of | REL | Present | Present | **Present** | WI-11 ✓ (t-wi.js) | Plus precedes/follows, starts/finishes before/after, implements, copied from/to. |
| 13 | Work items | Attachments on a work item | WI | Present | Present | **Present** | WI-12 ✓ (t-wi.js) |  |
| 14 | Work items | Links (URL with title) on a work item | WI | Present | Present | **Present** | WI-12 ✓ (t-wi.js) |  |
| 15 | Work items | Comments: rich text, edit and delete | WI | Partial | Present | **Present** | R2-WI-15 ✓ (t-r2w.js), WI-13 ✓ (t-wi.js) | Markdown rendered (bold, code), raw HTML not rendered, edit in place with an "edited" mark, delete. |
| 16 | Work items | Emoji reactions on work items and on comments | WI | Partial | Present | **Present** | R2-WI-16 ✓ (t-r2w.js), WI-14 ✓ (t-wi.js) | Reactions on the work item itself (toggle per emoji) and on comments. |
| 17 | Work items | @mention people in comments and descriptions | WI | Present | Present | **Present** | WI-14 ✓ (t-wi.js) | Picker on @, mentions recorded on the comment and listed in Mentions. Nobody else is notified (single user). |
| 18 | Work items | Activity history of field changes on the item | WI | Present | Present | **Present** | WI-15 ✓ (t-wi.js) | Activity (n) section with Updates/Status filter chips; automation changes are attributed. |
| 19 | Work items | Subscribe / unsubscribe to a work item | WI | Missing | Present | **Present** | R2-WI-19 ✓ (t-r2w.js), WI-16 ✓ (t-wi.js) | Subscribe button in the panel; items you create (or are assigned) are subscribed. |
| 20 | Work items | Notification inbox (updates on subscribed items, unread, archive, snooze) | WI | Partial | Present | **Present** | R2-WI-19 ✓ (t-r2w.js), R2-WI-19b ✓ (t-r2w.js), WI-16 ✓ (t-wi.js) | Notifications page: synced changes to subscribed items (two browsers, real server), unread / all / snoozed / archived, survives reload. Round-2 bug 6 fixed: the entry sits in an open sidebar group once a project uses states (R3-PS-03). |
| 21 | Work items | Archive a work item and restore it | WI | Present | Present | **Present** | WI-17 ✓ (t-wi.js) | Item menu → Archive; History → Archived → Restore. Plane only archives completed/cancelled items; Trellis archives any. |
| 22 | Work items | Delete a work item | WI | Present | Present | **Present** | WI-18 ✓ (t-wi.js) | Goes to Trash (restorable), unlike Plane's permanent delete. |
| 23 | Work items | Make a copy of a work item (same or other project) | WI | Present | Present | **Present** | WI-19 ✓ (t-wi.js) | Duplicate, and Copy to another project (dates cleared, "copied from" relation). |
| 24 | Work items | Move a work item to another project | WI | Present | Present | **Present** | WI-19 ✓ (t-wi.js) | Palette "Move to project", project picker, bulk Move to. |
| 25 | Work items | Copy work-item link / ID | WI | Present | Present | **Present** | WI-19 ✓ (t-wi.js) | Palette "Copy task ID" (KEY-n when the project has an identifier) and Copy link in the item menu. |
| 26 | Work items | Drafts: unfinished create dialogs saved as drafts, Drafts list | CL | Partial | Present | **Present** | R2-WI-26 ✓ (t-r2w.js), WI-20 ✓ (t-wi.js) | Save as draft beside quick add; Drafts page (survives reload) publishes into the project with quick-add syntax parsed, or deletes. |
| 27 | Work items | Bulk operations on selected items (state, priority, assignee, labels, dates, cycle, module, archive, delete) | WI | Partial | Present | **Present** | R2-WI-27 ✓ (t-r2w.js), WI-21 ✓ (t-wi.js) | Bulk bar: state, priority, assignee, cycle, module, estimate, labels, dates, archive, delete; works from list and spreadsheet selection. |
| 28 | Work items | Work-item types (Bug, Story, Epic…) each with its own custom properties | TY | Partial | Partial | **Present** | R2-WI-28 ✓ (t-r2w.js), R3-WI-28 ✓ (t-r3.js), WX-01 ✓ (t-misc.js) | Per-project types, each with its own subset of properties; type column, group and filter. New: a Required switch per type and property; the form view refuses to save without it and marks the field; an item missing it is flagged "Missing required: …" in its panel (R3-WI-28). Quick add creates the item and flags it instead of blocking. |
| 29 | Work items | Recurring work items | CL | Present | Present | **Present** | WX-02 ✓ (t-misc.js) | Natural-language recurrence; completing creates the next occurrence. |
| 30 | Work items | Work-item templates | CL | Present | Present | **Present** | WX-02 ✓ (t-misc.js) | Save as template from the item; Templates page. |
| 31 | Work items | Time tracking: log time on an item, worklog totals | WI | Present | Present | **Present** | WX-03 ✓ (t-misc.js) | Timer on the row/panel, worklog page, Jira worklog upload. |
| 32 | Work items | Peek overview beside the list, and open as full page | LY | Present | Present | **Present** | LY-01 ✓ (t-ly.js) | Side panel (also popup / in-row modes) and "Open as full page". |
| 33 | Work items | Notification preferences (which events notify you, e-mail on changes) | K | new row | Missing | **Present** | R2-GAP-01 ✓ (t-r2s.js), R3-WI-33 ✓ (t-r3.js) | Settings → Notifications: per event (state, property, comment, mention, assignment) switches for in-app and e-mail. A switched-off event stays out of the inbox; the E-mail switch turns on follow e-mails on the sync server, which mailed the change after the 15-minute batch window (fake SMTP, shifted server clock; R3-WI-33). The e-mail also lists your own changes. |
| 34 | Layouts | List layout | LY | Present | Present | **Present** | LY-01 ✓ (t-ly.js) |  |
| 35 | Layouts | Kanban layout grouped by state; drag a card to change the state | LY | Partial | Present | **Present** | LY-02 ✓ (t-ly.js), R2-LY-02 ✓ (t-r2l.js), R3-LY-02 ✓ (t-r3.js) | Board columns = workflow states; real drag sets the state. Round-2 bug 1 fixed: a card dropped on Cancelled stays in the Cancelled column (closed, not archived); Archive is a separate menu action (R3-LY-02). The list layout hides cancelled items with completed ones by default. |
| 36 | Layouts | Spreadsheet: inline-editable grid of work items | LY | Partial | Present | **Present** | LY-03 ✓ (t-ly.js), R2-LY-03 ✓ (t-r2l.js) | Grid with State, Assignees, Estimate, Cycle, Module, Parent, Sub-items, Created, Updated; inline editors; Due cell now clickable (round-1 bug fixed); windowed rows. |
| 37 | Layouts | Calendar layout; drag to reschedule | LY | Present | Present | **Present** | LY-04 ✓ (t-ly.js) | Project calendar view (month), real-mouse drag moves the due date. |
| 38 | Layouts | Gantt / timeline with dependencies | LY | Present | Present | **Present** | LY-05 ✓ (t-ly.js) | Bars from start to due, drag and resize, blocking/precedes arrows, project bar. |
| 39 | Layouts | Display properties: choose which properties show in each layout | LY | Partial | Present | **Present** | LY-06 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js) | Display menu on every project / cycle / module view: display properties for cards and list rows. |
| 40 | Layouts | Group by (state, priority, labels, assignees, cycle, module, created by…) | LY | Partial | Present | **Present** | LY-07 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js), R2-LY-07 ✓ (t-r2l.js) | State, state group, priority, labels, assignees, cycle, module, estimate, type, dates; dragging between cycle columns moves the item. Created-by is not offered (single user). |
| 41 | Layouts | Sub-group by (swimlanes) in kanban and list | LY | Missing | Present | **Present** | LY-08 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js) | Swimlanes on boards (a drop sets both values) and nested groups in lists. |
| 42 | Layouts | Order by (manual, created, updated, start, due, priority) | LY | Present | Present | **Present** | LY-09 ✓ (t-ly.js) | Sort menu with ascending/descending. |
| 43 | Layouts | Show / hide empty groups | LY | Partial | Present | **Present** | LY-08 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js) | Show empty groups switch, saved with the view. |
| 44 | Layouts | Show / hide sub-work items toggle | LY | Missing | Present | **Present** | LY-08 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js) | Show sub-work items switch, saved with the view. |
| 45 | Filters & views | Rich filters (state, priority, assignee, labels, dates, cycle, module, created by) with AND/OR | VW | Partial | Present | **Present** | FV-01 ✓ (t-misc.js), R2-FV-01 ✓ (t-r2l.js) | Filters menu (state, state group, priority, assignees, my items, labels, cycle, module, estimate, date ranges): OR within a section, AND across; kept with the view after reload. Typed queries know state, cycle, module, estimate, type, assignee = me; unknown values are errors (round-1 bugs fixed). |
| 46 | Filters & views | Saved views in a project (layout + filters + display) | VW | Present | Present | **Present** | FV-02 ✓ (t-misc.js) | Views per project (list, kanban, table, gantt, calendar, gallery, chart, form) with their own filter; kept after reload. |
| 47 | Filters & views | Workspace views across projects (All, Assigned, custom) | VW | Present | Present | **Present** | FV-02 ✓ (t-misc.js), NV-05 ✓ (t-an.js) | Saved filters span all projects with list/gantt/table/kanban; All and Assigned to me lists. |
| 48 | Filters & views | Publish a view as a public web page | VW | Missing | Partial | **Partial** | FV-03 ✓ (t-misc.js), R2-FV-03 ✓ (t-r2p.js), R3-FV-03 ✓ (t-r3.js) | Round-2 bugs 2 and 3 fixed: the public page lists exactly the view's filtered items, leaves archived items out, and shows the workflow state and the app's priority label (R2-FV-03 rewritten, R3-FV-03). Still missing: list/kanban layouts, comments, reactions and votes on the public page. NEW BUG: the published view never updates by itself (an item rename or a filter change stays unpublished) although the dialog says changes are published automatically. |
| 49 | Filters & views | Export work items (CSV, XLSX, JSON) | VW | Partial | Partial | **Present** | IG-04 ✓ (t-ig.js), R2-IG-04 ✓ (t-r2c.js), R3-IG-04 ✓ (t-r3.js) | View CSV export, bulk CSV, full JSON backup, and now XLSX from a table view with its visible columns and filtered rows (workbook unzipped and checked, R3-IG-04). |
| 50 | Cycles | Create cycles with start/end dates; overlapping dates refused | CY | Present | Present | **Present** | CY-01 ✓ (t-cy.js) | Scoped to one project or all projects; drafts without dates. |
| 51 | Cycles | Current, upcoming, completed (and draft) cycle lists | CY | Present | Present | **Present** | CY-01 ✓ (t-cy.js) |  |
| 52 | Cycles | Add work items to a cycle | CY | Present | Present | **Present** | CY-01 ✓ (t-cy.js) | From the item panel or quick add on the cycle page. |
| 53 | Cycles | Cycle progress by state group and estimate points | CY | Present | Present | **Present** | CY-02 ✓ (t-cy.js) |  |
| 54 | Cycles | Burndown chart (ideal vs actual, count or points) | CY | Present | Present | **Present** | CY-02 ✓ (t-cy.js) |  |
| 55 | Cycles | Transfer incomplete work items when a cycle ends | CY | Present | Present | **Present** | CY-03 ✓ (t-cy.js) | Completed items stay; a snapshot is frozen. |
| 56 | Cycles | Automatic rollover / scheduling of unfinished work | CY | Present | Present | **Present** | CY-03 ✓ (t-cy.js) | Global switch; moves to the next cycle by automation. |
| 57 | Cycles | Cycle analytics: breakdown by assignee, label and state | CY | Partial | Present | **Present** | CY-02 ✓ (t-cy.js), R2-CY-04 ✓ (t-r2l.js) | Breakdown panel by assignee, label and state, by count or estimate points. |
| 58 | Cycles | Archive completed cycles | CY | Present | Present | **Present** | CY-03 ✓ (t-cy.js) |  |
| 59 | Cycles | Cycle work items in every layout, with filters and display options | CY | Partial | Present | **Present** | CY-04 ✓ (t-cy.js), R2-CY-04 ✓ (t-r2l.js) | Cycle page view tabs (list, board, table, Gantt, calendar) with Filters and Display menus. |
| 60 | Cycles | Status updates on cycles / projects (on track, at risk, off track) with a feed | K | new row | Missing | **Present** | R2-GAP-01 ✓ (t-r2s.js), R3-CY-60 ✓ (t-r3.js) | Status updates on cycles and projects: On track / At risk / Off track with text, reactions and comments; the latest status shows on the cycle card and in a Home widget; project updates open from project settings (R3-CY-60). |
| 61 | Modules | Modules with status (backlog, planned, in progress, paused, completed, cancelled) | MD | Present | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 62 | Modules | Module lead and members | MD | Missing | Present | **Present** | MD-02 ✓ (t-cy.js), R2-MD-02 ✓ (t-r2l.js) | Lead and members on each module; shown on the page; modules list filters by person. |
| 63 | Modules | Module start and target dates | MD | Present | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 64 | Modules | Module progress | MD | Present | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 65 | Modules | Module links | MD | Present | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 66 | Modules | Module layouts, analytics, archive | MD | Partial | Present | **Present** | MD-02 ✓ (t-cy.js), R2-MD-02 ✓ (t-r2l.js) | Module pages get every layout, filters and the breakdown panel; archive as before. |
| 67 | Modules | A work item in several modules | MD | Present | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 68 | Epics & initiatives | Epics: large work items grouping sub-items across cycles, with progress | EP | Partial | Present | **Present** | EP-01 ✓ (t-cy.js), R2-EP-01 ✓ (t-r2c.js) | Built-in Epic type; progress rolls up from sub-items at every level; Epics page with progress; its sidebar entry is now visible once a project uses states (R3-PS-03). |
| 69 | Epics & initiatives | Initiatives above projects with roll-up progress | EP | Missing | Present | **Present** | EP-01 ✓ (t-cy.js), R2-EP-02 ✓ (t-r2c.js) | Initiatives with status, lead, dates, linked projects and epics; roll-up progress counts both. |
| 70 | Intake | Intake queue of incoming items awaiting triage | IN | Present | Present | **Present** | IN-01 ✓ (t-in.js) | The Inbox, with an Intake section in the item panel. |
| 71 | Intake | Accept an intake item into the project | IN | Present | Present | **Present** | IN-02 ✓ (t-in.js) | Set status/project in the panel or run Process inbox (step-by-step clarify). |
| 72 | Intake | Decline (moves to cancelled/declined) | IN | Present | Present | **Present** | IN-02 ✓ (t-in.js) | Two-click confirm; archived and marked Declined. |
| 73 | Intake | Snooze an intake item until a date | IN | Present | Present | **Present** | IN-01 ✓ (t-in.js) | Tomorrow / next week / date; snoozed items leave the queue and return on the date. |
| 74 | Intake | Mark as duplicate of an existing item | IN | Present | Present | **Present** | IN-02 ✓ (t-in.js) | Search, link "duplicate of" and archive. |
| 75 | Intake | Public intake forms (no account needed) | IN | Partial | Partial | **Present** | IN-04 ✓ (t-in.js), R2-IN-04 ✓ (t-r2p.js), R3-IN-04 ✓ (t-r3.js) | Share → form publishes a public form (no account; real server; strict CSP, honeypot, optional e-mail field). The answer now arrives as an intake (Inbox) item of that project, with the submitter's e-mail shown in the panel (R3-IN-04). Needs your own sync server. |
| 76 | Intake | Intake by e-mail (project address) | IN | Present | Present | **Present** | IN-03 ✓ (t-in.js) | Sync server e-mail-in URL (Mailgun/Postmark/SendGrid/Cloudflare shapes) → Inbox item; Fwd:/Re: stripped. |
| 77 | Pages | Pages with a rich block editor (slash commands, headings, lists, code) | PG | Present | Present | **Present** | PG-01 ✓ (t-pg.js) | Workspace / area pages, not attached to a project. |
| 78 | Pages | Nested pages | PG | Present | Present | **Present** | PG-02 ✓ (t-pg.js) |  |
| 79 | Pages | Work items embedded or linked in pages (live) | PG | Present | Present | **Present** | PG-03 ✓ (t-pg.js) | Linked project/filter views embedded live; edits show at once. |
| 80 | Pages | Page version history (view, compare, restore) | PG | Missing | Present | **Present** | PG-04 ✓ (t-pg.js), R2-PG-78 ✓ (t-r2p.js) | Automatic versions while typing (IndexedDB, survives reload), list with time and device, block diff, restore as a new version. |
| 81 | Pages | Lock a page (read-only) | PG | Present | Present | **Present** | PG-04 ✓ (t-pg.js) |  |
| 82 | Pages | Publish a page to the web | PG | Missing | Present | **Present** | PG-04 ✓ (t-pg.js), R2-PG-80 ✓ (t-r2p.js) | Page More → Share and publish: unguessable public link, only that page, no scripts, strict CSP; edits re-published automatically; unpublish → 404. Needs your own sync server (standalone HTML export without one). |
| 83 | Pages | Favourite, archive / trash and restore pages | PG | Present | Present | **Present** | PG-02 ✓ (t-pg.js) | Favourite; trash with sub-pages and restore. Public/private access is multi-user. |
| 84 | Pages | Export a page (Markdown / PDF) | PG | Present | Present | **Present** | PG-05 ✓ (t-pg.js) | Markdown, ZIP with sub-pages, PDF, print. |
| 85 | Pages | Inline comments on page text (threads, replies, resolve) | K | new row | Present | **Present** | R2-PG-89 ✓ (t-r2s.js) | Select text → Comment; thread keeps the quote, mentions, replies, resolve. |
| 86 | Pages | Page outline (table of contents of headings) | K | new row | Present | **Present** | R2-PG-90 ✓ (t-r2s.js) | [[toc]] block lists the headings. |
| 87 | Pages | Pages that belong to a project (project pages) | PG | new row | Partial | **Present** | R2-PS-91 ✓ (t-r2s.js), R3-PS-91 ✓ (t-r3.js) | Project settings → "New page in this project" (page gets the projectId), "Pages (n)" opens the project's page list, the project header lists its pages, and a page's More → Move to project… moves it to another project or the workspace (R3-PS-91). |
| 88 | Analytics | Workspace analytics overview (totals by state group) | AN | Present | Present | **Present** | AN-01 ✓ (t-an.js) |  |
| 89 | Analytics | Custom analytics: measure × dimension × segment | AN | Partial | Present | **Present** | AN-02 ✓ (t-an.js), R2-AN-02 ✓ (t-r2c.js) | X axis × segment (stacked bars) × count or estimate points, project scope; table values checked. |
| 90 | Analytics | Project-level analytics | AN | Present | Present | **Present** | AN-01 ✓ (t-an.js) | Project scope selector. |
| 91 | Analytics | Dashboards with configurable widgets | AN | Missing | Partial | **Partial** | AN-03 ✓ (t-an.js), R2-AN-03 ✓ (t-r2c.js), R3-AN-03 ✓ (t-r3.js) | Home widgets, plus a dashboard widget bound to a project or saved filter (number, bar, pie; axis state, priority, assignee, label, project; R3-AN-03). Still no named dashboards and no resizable grid; widgets live on Home only. |
| 92 | Analytics | Home page (widgets: quick links, recents, stickies, your work) | NV | Partial | Partial | **Present** | AN-03 ✓ (t-an.js), R2-AN-03 ✓ (t-r2c.js), R3-AN-03 ✓ (t-r3.js) | Home widgets: assigned to me, created by me, recent, stickies, cycle progress, your work, status updates, and now quick links (add, edit in a dialog, reorder, delete, open in a new tab, kept after reload; R3-AN-03). |
| 93 | Analytics | Export analytics to CSV | AN | Missing | Present | **Present** | AN-02 ✓ (t-an.js), R2-AN-02 ✓ (t-r2c.js) | CSV and XLSX export of the analytics table (XLSX unzipped and checked). |
| 94 | Navigation | Command palette with contextual actions (Power K) | NV | Present | Present | **Present** | NV-01 ✓ (t-an.js) | Ctrl+K: contextual, commands, navigate, create, tasks. |
| 95 | Navigation | Keyboard shortcuts and a shortcut list | NV | Present | Present | **Present** | NV-02 ✓ (t-an.js), R2-NV-02 ✓ (t-r2w.js) | ? and Ctrl+/ open the list; the Plane keyboard preset adds S / P / A property keys on the highlighted item. |
| 96 | Navigation | Search across work items, projects, cycles, modules, pages | NV | Present | Present | **Present** | NV-03 ✓ (t-an.js) |  |
| 97 | Navigation | Stickies (quick notes) | NV | Present | Present | **Present** | NV-04 ✓ (t-an.js) | Colours, search, reorder. |
| 98 | Navigation | Activity feed across projects | NV | Present | Present | **Present** | NV-05 ✓ (t-an.js) |  |
| 99 | Navigation | Your Work: assigned / created / subscribed items and stats | NV | Partial | Partial | **Partial** | NV-05 ✓ (t-an.js), R2-AN-03 ✓ (t-r2c.js) | Assigned to me and created by me widgets with counts by state group; subscribed items only via Notifications; no profile page with stats. |
| 100 | Navigation | Recents | NV | Present | Present | **Present** | NV-05 ✓ (t-an.js) | Recent section in the sidebar. |
| 101 | Navigation | Favourites in the sidebar | NV | Present | Present | **Present** | NV-05 ✓ (t-an.js), PS-02 ✓ (t-ps.js) | Projects (first in the sidebar), pages and saved filters. |
| 102 | Project settings | Create projects (name, identifier, description); projects list | PS | Present | Present | **Present** | PS-01 ✓ (t-ps.js) |  |
| 103 | Project settings | Manage states (add, rename, colour, reorder, default, delete with reassignment) | PS | Present | Present | **Present** | WI-04 ✓ (t-wi.js) |  |
| 104 | Project settings | Manage labels | PS | Present | Present | **Present** | WI-07 ✓ (t-wi.js) | Global (Contexts & Tags page), not per project. |
| 105 | Project settings | Set up estimates | PS | Present | Present | **Present** | WI-09 ✓ (t-wi.js) |  |
| 106 | Project settings | Turn features on/off per project (cycles, modules, pages, intake…) | PS | Partial | Present | **Present** | PS-03 ✓ (t-ps.js), R2-PS-03 ✓ (t-r2c.js), R3-PS-03 ✓ (t-r3.js) | Project settings switches for cycles, modules, intake and pages. Round-2 bug 5 fixed: with Modules or Cycles switched off, the project's modules and cycles are hidden on the global pages too (R3-PS-03). |
| 107 | Project settings | Project templates | PS | Present | Present | **Present** | PS-04 ✓ (t-ps.js) | Save as template; new project from the Templates page. |
| 108 | Project settings | Archives (archived items, cycles, modules, projects) with restore | PS | Present | Present | **Present** | WI-17 ✓ (t-wi.js) | History → Archived, cycle/module archives, Completed projects. |
| 109 | Project settings | Automation: auto-archive closed items after N months | PS | Present | Present | **Present** | PS-05 ✓ (t-ps.js) |  |
| 110 | Project settings | Automation: auto-close stale open items after N months | PS | Present | Present | **Present** | PS-05 ✓ (t-ps.js) | Skips items in a current cycle or an active module. |
| 111 | Integrations | GitHub: issue sync and pull-request links / state automation | IG | Partial | Partial | **Present** | IG-01 ✓ (t-ig.js), R2-IG-01 ✓ (t-r2c.js), R3-IG-01 ✓ (t-r3.js) | Pull requests naming MOB-1 (title, body or branch) are linked and their state moves the item to the mapped state. Now automatic: checked every 15 minutes while the app is open (pages past 100: 105 PRs read), the last check and its error ("GitHub answered 401") shown in project settings (R3-IG-01, page clock advanced, faked GitHub API through a real fetch). Polling, not a webhook. |
| 112 | Integrations | GitLab: issue sync and merge-request automation | IG | Partial | Partial | **Present** | IG-01 ✓ (t-ig.js), R2-IG-01 ✓ (t-r2c.js), R3-IG-01 ✓ (t-r3.js) | Merge requests linked the same way (branch name), merged → Done, by the same automatic 15-minute check (R3-IG-01). |
| 113 | Integrations | Slack: create work items from messages, notifications | IG | Partial | Partial | **Partial** | AP-02 ✓ (t-ig.js), R2-AP-03 ✓ (t-r2c.js) | Daily digest (real server) now lists current cycles and subscribed items updated in the last day; incoming webhook creates items. No Slack app: no message actions, slash command or unfurls. |
| 114 | Integrations | Jira importer (projects, issues, states, users) | IG | Partial | Present | **Present** | IG-02 ✓ (t-ig.js), R2-IG-02 ✓ (t-r2c.js) | Jira CSV / JSON import with status, priority, label and user mapping steps; parents become sub-items; "Won't Do" → cancelled. Comments and attachments are not imported. |
| 115 | Integrations | Linear importer | IG | Partial | Present | **Present** | IG-02 ✓ (t-ig.js), R2-IG-02 ✓ (t-r2c.js) | Linear CSV / JSON team export through the same mapping (states, labels, parents, done / cancelled). The Estimate column is not imported. |
| 116 | Integrations | Asana importer | IG | Partial | Present | **Present** | IG-03 ✓ (t-ig.js), R2-IG-03 ✓ (t-r2c.js) | Asana JSON through the mapping steps (project, due, assignee, tags, completed, subtasks); the CSV wizard now maps Name, Assignee and Completed At (round-1 bug fixed). |
| 117 | Integrations | CSV import with column mapping | IG | Present | Present | **Present** | IG-03 ✓ (t-ig.js) | Wizard with mapping, date order and preview; fields: title, description, dates, priority, labels, project, reminder, done. |
| 118 | API & webhooks | REST API with personal API tokens | API | Present | Present | **Present** | AP-01 ✓ (t-ig.js) | Sync server /v1 API, named tokens with read/write scopes, ETag/If-Match. |
| 119 | API & webhooks | Outgoing webhooks on work-item events | API | Present | Present | **Present** | AP-02 ✓ (t-ig.js) | Created/completed/updated/deleted, HMAC-signed, retries; SSRF-guarded targets. |
| 120 | API & webhooks | MCP server so AI assistants can read and create work items | K | new row | Present | **Present** | R2-AP-04 ✓ (t-r2s.js) | Sync server /mcp/<secret> (Streamable HTTP): get / put data, capture, search; an MCP client created and found an item. No per-field update tool. |
| 121 | Collaboration | Project members and project roles | CO | Missing | Missing | **Partial** | PS-06 ✓ (t-ps.js), R2-CO-02 ✓ (t-r2s.js), R3-CO-01 ✓ (t-r3s.js) | A project created inside a shared space is shared with that space's members and their roles (R3-CO-01). There is no per-project member list inside one shared workspace, and an existing project cannot be moved into a space (refused: "copy them instead"). |
| 122 | Collaboration | Workspace members and invitations | CO | Missing | Partial | **Present** | R2-CO-02 ✓ (t-r2s.js), R3-CO-01 ✓ (t-r3s.js) | Settings → Sync → Shared spaces (Labs): create a space, invite by link (role, expiry, uses, join at once or after approval, Copy), join screen with name and host shown first, "Let in" for pending members, Members table, remove (second click), leave, transfer, audit log; three browsers on a real server (R3-CO-01). Invitations are links, not e-mails. |
| 123 | Collaboration | Roles and permissions (admin, member, guest) | CO | Missing | Partial | **Partial** | R2-CO-02 ✓ (t-r2s.js), R3-CO-01 ✓ (t-r3s.js) | Owner / admin / editor / commenter / viewer, set in the Members table and enforced: viewer banner "View only", quick add disabled, edits put back; commenter banner "Comments only", comments sent through the server; editors get no Invite form (R3-CO-01). BUGS: an editor publishes the space's content from the app through their personal server, bypassing the admins-only publishing rule; in commenter mode the comment box takes no mouse click (keyboard only). |
| 124 | Collaboration | Real-time collaborative editing | CO | Partial | Partial | **Partial** | CO-01 ✓ (t-ig.js), R3-CO-01 ✓ (t-r3s.js), R3-CO-02 ✓ (t-r3s.js) | Shared spaces sync by themselves (an item reached the other person in about 26 s) and different blocks typed by two people merge (R3-CO-02). No presence or live cursors, no character-level merge. BUG: an open page editor does not show merged remote text, and the next keystroke writes the page back without it (Bob's text erased, then Alice's). |
| 125 | Collaboration | Several workspaces, switch between them | CO | Present | Present | **Present** | R3-CO-01 ✓ (t-r3s.js), WS-01 ✓ (t-misc.js) | Workspaces with a switcher; a joined shared space appears there as a workspace of its own (R3-CO-01). |
| 126 | AI | AI chat that answers from workspace data (Ask mode) | AI | Present | Present | **Present** | AI-01 ✓ (t-misc.js) | Host model (claude.ai) or own key; cites items. |
| 127 | AI | AI writing help in the editor | AI | Present | Present | **Present** | AI-01 ✓ (t-misc.js) | Continue, improve, summarise, translate, Ask AI. |
| 128 | AI | AI that creates or changes work items (Build mode) | AI | Partial | Partial | **Partial** | AI-02 ✓ (t-misc.js) | AI proposes action items from text, created after review. The chat itself cannot create or edit items. |
| 129 | Appearance | Light, dark and system themes | TH | Present | Present | **Present** | TH-01 ✓ (t-misc.js) |  |
| 130 | Appearance | Custom theme colours | TH | Present | Present | **Present** | R2-TH-01 ✓ (t-r2c.js), TH-01 ✓ (t-misc.js) | Accent colours, palettes, theme JSON; Plane-style look preset in Settings → Appearance (light and dark). |
| 131 | Appearance | Usable at phone width (responsive web / mobile apps) | TH | Present | Present | **Present** | R2-TH-01 ✓ (t-r2c.js), TH-02 ✓ (t-misc.js) | Every Plane-style page (project, cycle, Home, Epics, Notifications, Drafts, Analytics) fits 400 px in light and dark with the Plane look. |
| 132 | Appearance | Interface languages | TH | Present | Present | **Present** | TH-03 ✓ (t-misc.js) | 30 languages. |

## Changed vs round 2 (table)

| # | Feature | Round 2 | Round 3 | Why |
|---|---|---|---|---|
| 28 | Work-item types (Bug, Story, Epic…) each with its own custom properties | Partial | **Present** | Per-project types, each with its own subset of properties; type column, group and filter. New: a Required switch per type and property; the form view refuses to save without it and marks the field; an item missing it is flagged "Missing required: …" in its panel (R3-WI-28). Quick add creates the item and flags it instead of blocking. |
| 33 | Notification preferences (which events notify you, e-mail on changes) | Missing | **Present** | Settings → Notifications: per event (state, property, comment, mention, assignment) switches for in-app and e-mail. A switched-off event stays out of the inbox; the E-mail switch turns on follow e-mails on the sync server, which mailed the change after the 15-minute batch window (fake SMTP, shifted server clock; R3-WI-33). The e-mail also lists your own changes. |
| 49 | Export work items (CSV, XLSX, JSON) | Partial | **Present** | View CSV export, bulk CSV, full JSON backup, and now XLSX from a table view with its visible columns and filtered rows (workbook unzipped and checked, R3-IG-04). |
| 60 | Status updates on cycles / projects (on track, at risk, off track) with a feed | Missing | **Present** | Status updates on cycles and projects: On track / At risk / Off track with text, reactions and comments; the latest status shows on the cycle card and in a Home widget; project updates open from project settings (R3-CY-60). |
| 75 | Public intake forms (no account needed) | Partial | **Present** | Share → form publishes a public form (no account; real server; strict CSP, honeypot, optional e-mail field). The answer now arrives as an intake (Inbox) item of that project, with the submitter's e-mail shown in the panel (R3-IN-04). Needs your own sync server. |
| 87 | Pages that belong to a project (project pages) | Partial | **Present** | Project settings → "New page in this project" (page gets the projectId), "Pages (n)" opens the project's page list, the project header lists its pages, and a page's More → Move to project… moves it to another project or the workspace (R3-PS-91). |
| 92 | Home page (widgets: quick links, recents, stickies, your work) | Partial | **Present** | Home widgets: assigned to me, created by me, recent, stickies, cycle progress, your work, status updates, and now quick links (add, edit in a dialog, reorder, delete, open in a new tab, kept after reload; R3-AN-03). |
| 111 | GitHub: issue sync and pull-request links / state automation | Partial | **Present** | Pull requests naming MOB-1 (title, body or branch) are linked and their state moves the item to the mapped state. Now automatic: checked every 15 minutes while the app is open (pages past 100: 105 PRs read), the last check and its error ("GitHub answered 401") shown in project settings (R3-IG-01, page clock advanced, faked GitHub API through a real fetch). Polling, not a webhook. |
| 112 | GitLab: issue sync and merge-request automation | Partial | **Present** | Merge requests linked the same way (branch name), merged → Done, by the same automatic 15-minute check (R3-IG-01). |
| 121 | Project members and project roles | Missing | **Partial** | A project created inside a shared space is shared with that space's members and their roles (R3-CO-01). There is no per-project member list inside one shared workspace, and an existing project cannot be moved into a space (refused: "copy them instead"). |
| 122 | Workspace members and invitations | Partial | **Present** | Settings → Sync → Shared spaces (Labs): create a space, invite by link (role, expiry, uses, join at once or after approval, Copy), join screen with name and host shown first, "Let in" for pending members, Members table, remove (second click), leave, transfer, audit log; three browsers on a real server (R3-CO-01). Invitations are links, not e-mails. |

## Changed vs round 2

The table above lists each changed row with its reason. In summary:

- **Partial → Present (8):**
  - work-item types (required properties);
  - export (XLSX);
  - public intake forms;
  - project pages;
  - Home (quick links);
  - GitHub and GitLab (automatic checks);
  - workspace members and invitations (shared spaces client).
- **Missing → Present (2):** status updates, and notification preferences with e-mail.
- **Missing → Partial (1):** project members and roles. A project made inside a shared space is shared with its members, but there is no per-project roster.
- **Status unchanged, note rewritten:**
  - Present: assignees (bug 4 fixed), the notification inbox and Epics (bug 6 fixed), the state board (bug 1 fixed), per-project features (bug 5 fixed), workspaces (a space shows in the switcher).
  - Partial:
    - publish a view: bugs 2 and 3 fixed, but new bug 3 and the static table remain;
    - dashboards: bound widgets now, but no named boards;
    - roles: enforced in the UI now, but with bugs 1 and 4;
    - real-time editing: automatic space sync and block merge, but no presence and bug 2.
- **No row went down.** All 116 inherited tests pass on the new tree. Only R2-FV-03 was rewritten, as asked.

## Bugs found (round 3)

1. **Non-admins can publish a shared space's content (permission bypass). Severity: high.**
   - The server refuses publishing with a member token below admin (403 for Bob's editor token: R3-CO-01).
   - But the app's publish dialog (`js/notes/docs-publish.js` `call()`) always uses the device's *personal* sync server and token (`DX.server()`). It never uses the space's member token or namespace.
   - Editor Bob, with his own personal token configured, published the space project's view from the app. The public URL served the space's items ("Login screen").
   - The owner's publications also land in her personal namespace, not the space's. CONTRACT.md "Publishing (S4)" says published items live in the space's namespace.
   - Evidence: R3-CO-01, note "editor Bob publishing the space view …: {url: true, hasSpaceItems: true}".
2. **An open page editor overwrites other people's merged edits (data loss). Severity: high.**
   - Two people in one space, both with the page open. Alice typed in block 1, Bob in block 3, and the bodies converged on both devices ("Intro (Alice) … End (Bob)").
   - Alice's open editor still showed "End" without Bob's text. Her next keystroke saved "Intro (Alice) more / Middle / End": Bob's text was gone on both devices.
   - In the next round, Bob's stale editor erased Alice's text the same way.
   - When both type in the same paragraph, one person's typing is silently dropped (block-level last writer wins).
   - Evidence: R3-CO-02 notes (trace of both bodies).
3. **Published views never update by themselves. Severity: medium.**
   - The Share dialog for a view says "Changes you make here are published automatically".
   - Renaming an item, or narrowing the view's filter, left the public page unchanged after several seconds, even with the auto-update delay set to 50 ms.
   - Cause: the auto-update hook in `js/notes/docs-publish.js` reacts only to `pages` puts, so views and forms never re-publish.
   - Evidence: R3-FV-03 note.
4. **A commenter cannot click into a work item's comment box. Severity: medium.**
   - In commenter mode, the CSS rule in `js/spaces/spaces.js` sets `pointer-events: none` on drawer inputs that are not inside a `[class*=comment]` or `dxc-` element.
   - The work-item comment box `#d-cmt` sits in a plain `div.stack`, so mouse clicks are swallowed. Only keyboard focus reaches it.
   - Commenting is the one thing this role is for.
   - Evidence: R3-CO-01 note (pointer-events none, ancestors `stack / dsec-b / dsec open`).
5. **Contradictory toast when moving an item into a space. Severity: low.**
   - The drawer's Workspace picker lists the space. Picking it correctly refuses with "Items can't move into or out of a shared space. Copy them instead."
   - It then also toasts "Moved 1 items to …", and the item stays in Personal.
   - Evidence: R3-CO-01 note.
6. **New members show as raw ids for up to 30 seconds. Severity: low.**
   - Right after a sync brings in a new member's item, its creator resolves to `null`, and the property shows a raw id such as `m98fe…`. The name appears only once the member list is re-read, after up to 30 s or on opening Manage.
   - The audit log shows removed members as raw ids too.
   - Evidence: R3-CO-01 notes.
7. **Follow e-mails include your own changes. Severity: low.**
   - The 15-minute e-mail listed the state change made on the same device.
   - Plane mails about other people's changes, and the in-app inbox has an "include my own edits" switch, but the e-mail does not honour it.
   - Evidence: R3-WI-33 (subject "Trellis: Cache layer changed" for the device's own change).
8. **The builders' report attaches fix notes to the wrong rows. Severity: documentation.** See the header above.

**Round-2 bugs:** all six are fixed.
- Bug 1: R3-LY-02.
- Bugs 2 and 3: R2-FV-03 (rewritten) and R3-FV-03.
- Bug 4: R3-WI-06.
- Bugs 5 and 6: R3-PS-03.

## Prioritised gap list (round 3), with clean-room specs

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. The specs describe behaviour only, written from Plane's documented behaviour, not from its code. Row numbers are the displayed numbers.

| Pri | Gap (rows) | Size | Clean-room spec |
|---|---|---|---|
| P1 | Publishing from a shared space follows the space's rules (123, 48; bug 1) | S | When the record (page, project view, form) belongs to a space workspace, every publish, update, list and unpublish call goes to the space's server with the member token, and the copy is stored in the space's namespace. Below admin, the Share dialog shows "Only admins of {space} can publish" and no Publish button. The personal server is never used for space records. When a member is demoted or removed, their published copies remain the space's and admins can unpublish them. |
| P1 | Open editors take remote changes (124, 77; bug 2) | M | When a synced change to an open page arrives, apply it to the editor block by block: replace the blocks whose content changed remotely and the caret is not in, and keep the caret position. A save from the editor writes only the blocks the user changed since the last applied version, never the whole page from the DOM. If the caret's block changed remotely, merge the text: character-level merge as the long-term fix; in the meantime keep both versions and mark the block with "Edited by {name} at the same time" plus a pick button. |
| P1 | Published views stay current (48; bug 3) | S | A published view or form re-publishes about 8 s after any local change that alters its output: an item in the view's owner changes, or the view's filter, sort or columns change. Use the same delay and the "auto" toggle as pages, and keep "Update now" for manual use. |
| P2 | Live collaboration (124) | L | A push channel per space, so changes arrive in under 2 s instead of the 30 s poll. Presence: avatars of the members viewing the same page or project, and the item each one has open. Live cursors and selections in pages, coloured per member. Character-level merge inside a block. Typing indicators in comment threads. |
| P2 | ~~Project membership inside one shared workspace (121)~~ | M/L | A project in a space can be restricted to a subset of members: the project settings Members tab lists members with a project role (admin, member, viewer). A member can be added from the space roster, and the project's records sync only to its members. Non-members do not see the project. Also add "Copy project into space…", which copies a personal project with its items, pages, states and cycles into a space, because moving is refused. **Partly covered, not built (no per-record ACLs, round "collab"):** an existing project can now be shared into a space of its own ("Share this project…"), so its members are that space's members with their roles. |
| P2 | Commenter can click the comment box (123; bug 4) | S | In commenter mode every comment composer and its post, edit and delete controls take pointer and keyboard input: task drawer, page comment panel and project comments. Everything else stays inert. Add a smoke test that clicks `#d-cmt` with the mouse as a commenter. |
| P2 | Public views with layout and interactions (48) | M | A published view keeps the view's layout: list grouped as on screen, or kanban columns. The owner can optionally allow comments, reactions and votes from visitors: name required, rate-limited, stored as intake-like suggestions the owner approves before they show. |
| P3 | Named dashboards (91) | M | Dashboards page: create, rename and delete boards. Each board holds widgets (number, bar, pie, line, table) on a 12-column grid with drag to move and resize. Each widget is bound to a saved filter or project and a property (x axis, segment, measure: count or points). A board can be shared to a space. |
| P3 | Your Work profile (99) | S | A profile page with tabs Assigned, Created and Subscribed, counts by state group and priority, and a 12-week chart of completed items. In a space, it can be opened for any member. |
| P3 | Member names, e-mails and toasts (122; bugs 5, 6, 7) | S | Re-read the member list as soon as a sync brings in a node or member id the device does not know. Show "Former member" instead of the raw id for removed members. Show only the refusal toast when a move into a space is refused. Follow e-mails leave out changes made by the recipient's own devices unless "include my own edits" is on. Optionally, invite by e-mail: send the invite link to an address through the server's SMTP. |
| P3 | Slack app (113) | L | A Slack app installed per workspace or space: a message shortcut "Create work item" (title prefilled from the message, project picker), a `/trellis` slash command, link unfurls (title, state, assignees), and per-project channel notifications for state changes and comments. |
| P3 | AI build mode (128) | M | The AI chat can propose create and update actions on items, with the fields shown as a diff. The user confirms each action, which is applied through the normal store and recorded in the activity log as "by AI, confirmed by you". |
| P3 | Required properties on quick add (28) | S | Quick add of a type with required properties opens a small inline prompt for the missing fields (Enter to skip, which keeps the flag). The item panel shows required fields first, with a red marker until they are filled. |
| P3 | Importer details (114, 115) | S | Linear: import Estimate into the project's point estimates. Jira: import comments (author name and date in the text) and attachment links. |

- **Built since round 3 — row 128 (AI that creates or changes work items):** AI chat → "Make changes (review first)": the model's answer is a list of proposed changes (new tasks, projects and pages; changed tasks, projects and pages; completed tasks), each a checkbox. Nothing is written until Apply; Undo (on the list and in the toast) removes what was created and puts changed fields back. Ids are checked against the open workspace; unknown ones are left out and counted. `js/ai/ai-build.js`; AIB-01, AIB-02, AIB-07 (`app/test/ai-build.smoke.js`).

## Sources (Source column keys)

| Key | Basis |
|---|---|
| WI | docs.plane.so/core-concepts/issues/overview and /properties |
| REL | docs.plane.so/work-items (relations, custom relations); developers.plane.so work-item-relations API |
| LY | docs.plane.so/core-concepts/issues/layouts and /display-options; Plane University "Intro to layouts" |
| VW | docs.plane.so/views (project and workspace views, publish, export) |
| CY | docs.plane.so/core-concepts/cycles; tutorial "Plan and create cycles"; transfer-issues API |
| MD | Module behaviour from the search index (lead, members, links, statuses) and product knowledge; no official module page was readable |
| EP | plane.so/epics-initiatives; docs core-concepts/issues/epics and projects/initiatives |
| IN | docs.plane.so/core-concepts/intake, /intake/intake-email, /intake/intake-forms |
| PG | docs.plane.so/core-concepts/pages/overview and nested-pages; changelog (version diff, nested pages) |
| AN | docs.plane.so/core-concepts/analytics and /dashboards |
| NV | docs.plane.so/power-k and /support/keyboard-shortcuts; changelog (Home, Stickies, Recents) |
| PS | docs project settings (states, labels, estimates, automations) and product knowledge |
| IG | docs.plane.so/importers (Jira, Linear, Asana, CSV); plane.so/integrations (GitHub, GitLab, Slack) |
| API | developers.plane.so; the "guide to integrations in Plane" (REST API, webhooks) |
| CO | docs workspace members and roles; product knowledge |
| AI | docs.plane.so/ai/pi-chat (Ask and Build modes); changelog (AI block in pages) |
| TH | product knowledge (profile → appearance, themes); changelog (custom themes) |
| TY | docs.plane.so/work-item-types and workspace work-item types |
| CL | plane.so changelog (drafts, recurring items, templates) |
| K | product knowledge (rows added in round 2) |

## Appendix: Round-3 fixes (added by the builders)

The report above is the auditor's round-3 text, unedited. These fixes landed afterwards on `feat/sync-and-native`. Each has a
regression test that failed before the fix. Rows are not re-scored here: the next audit decides.

| Bug | Fix | Tests |
|---|---|---|
| 1 Non-admins can publish a space's content (high) | Space records (pages, project views, intake forms) are published, updated, listed and unpublished on the space's server with the space's member token, into the space's namespace; below admin there is no Share / Publish control and the publish call is refused on the device (`js/notes/docs-publish.js`). The server refuses a server-token publish whose copy names a space workspace or whose ref names a record a space on this server holds that the caller's library does not (`403 space_content`). | SE-14 (`server/test/spaces-enforce.test.js`), R3S-01 (`app/test/spaces-r3.smoke.js`: editor Bob tries to publish the space's project view) |
| 2 An open page editor overwrites merged edits (high, data loss) | Open editors register with `js/sync/edit-merge.js`: a synced change is taken in block by block while the editor stays open (the caret stays), and a save is rebased on the stored text with `lib/crdt-fields.js` `rebaseText`, so only the blocks the user changed are written. Covers the page editor, peek and embed editors, edgeless notes, the drawer's rich notes and notes textarea, the project dialog's notes; personal multi-device sync and spaces alike. Concurrent edits of the same paragraph keep the per-block last-writer rule (character-level merge is plan step S7). | R3S-02 (two browsers in a space, the auditor's sequence), R3S-03 (personal sync, two devices), EM-01…03 (`app/test/edit-merge.test.js`) |
| 3 Published views never update by themselves (medium) | Published views, forms and whiteboards re-publish about 8 s after a change that alters their copy (items, the view's filter, columns, the form's fields), debounced, only when the copy changed. | DXP-06 (`app/test/docs-publish.smoke.js`) |
| 4 A commenter cannot click into the comment box (medium) | The comment composers (`#d-cmt`, `#d-cmt-edit`, page and project comment panels) are never made inert; editors keep pointer events (selection works) while key presses and input events that would edit are stopped. | R3S-04 |
| 5 Contradictory toast on a refused move into a space (low) | The move is refused before anything changes: one notice, no "Moved" toast, the task keeps its project. | R3S-05 |
| 6 New members show as raw ids; the audit log shows removed members as ids (low) | A join sends the live `member` event; an unknown member id reads the roster again at once (3 s throttle instead of 30 s); the space view lists removed members as `former` and the audit log comes with their names. | R3S-05, SM-10 (`server/test/spaces-members.test.js`) |
| 7 Follow e-mails include your own changes (low) | Your own edits (activity `by: "you"`) are left out unless `email.followMine` is on. | PRS-03 (`server/test/prsync.test.js`) |
| 8 Fix notes under the wrong rows (documentation) | This file is now the auditor's round-3 report, with fixes listed only in this appendix. | — |

## Built since round 3: pages and objects (parity builders)

Added by the builders after the round-3 audit; rows are not re-scored here. Each has a test that fails without it.

| Row | What was built | Tests |
|---|---|---|
| 48 | Published views keep a layout: table, list or kanban grouped by state (the view's own, or chosen in the Share dialog). The owner can let visitors vote and comment, each switchable per view (off by default; "approve first" holds new comments): plain HTML forms on the page (no account, no script; CSP keeps `default-src 'none'`, adds `form-action 'self'` only while visitor input is on), honeypot, signed time token, per-IP and per-view rate limits, size caps (name 60, comment 1000 characters), escaped plain text, one vote per item per visitor address (an HMAC, never the address), 1000 comments per view. The owner hides, shows or deletes comments from the Share dialog (`/v1/publish/<id>/talk`, write scope, space admins). Layout and switches live on the project / saved filter (`pubView`, synced) and auto-update with the copy. | PUB-S08 (`server/test/publish.test.js`), PGS-48 (`app/test/pages-parity.smoke.js`) |
| 91 | Named dashboards (sidebar → Dashboards): create, rename, delete; a 4-column grid of any Home widget (assigned, created, cycle progress, recent, stickies, your work, quick links, a chart bound to a project or saved filter, status updates); Customize adds, moves and resizes widgets (1–4 columns × 1–4 rows) with buttons, arrow keys on the corner handle or by dragging it (snaps to cells); one column at phone width. Kept in `settings.dashboards`, a synced settings key (merged per dashboard). | PGS-91, PGS-91-narrow |
| 99 | Your work (sidebar): your name, counts (assigned open, created, subscribed, overdue, done in 30 days, by state group) and tabs Assigned / Created / Subscribed / Recent activity. "Me" is read through one helper, so free-text names and shared-space member ids both count (the assignee model is unchanged). | PGS-99 |
