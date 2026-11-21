# Full benchmark: Trellis vs Plane (round 2)

- **Tool:** Plane (plane.so, github.com/makeplane/plane), open-source project management: work items, cycles, modules, pages, views, intake, analytics. AGPL-3.0. Only its behaviour was studied. No Plane code was read or copied, and the clean-room specs below describe behaviour only.
- **Source basis:** docs + product knowledge, the same as round 1 (docs.plane.so excerpts, the plane.so changelog, developers.plane.so). The sandbox still cannot fetch docs.plane.so. The six rows added in this round rest on product knowledge (source key K) or the pages docs (PG).
- **Date:** 2026-11-21.
- **Trellis commit:** `e0a786f`, a frozen copy at `fullbench/plane/r2/trellis/` (node_modules symlinked). Nothing in /home/user/trellis was written.
- **Previous report:** round 1, at `0f54323` (`fullbench/plane/FULL-PLANE.md`). Its checklist and its 79 tests were reused unchanged, except the three gap tests below.
- **Builder claims.** The copy's `docs/benchmarks/FULL-PLANE.md` claims 112 Present, 8 Partial and 6 Missing (88.9%). The builders also mention publishing and version history (docs wave), shared spaces on the server (S1–S2) and an object model. I treated all of these as unverified claims and re-tested every row with my own tests. The builders' smoke tests were read only to find selectors.
- **How the tests ran:**
  - Playwright Chromium, en-US, 1280×860 (wider where a board needs it), plus 400×860 in light and dark. The clock was pinned to 2026-11-16 10:00, except in tests that talk to a server. Any page error fails a test.
  - Real mouse and keyboard drive the main action of every test: Playwright mouse drags on boards and swimlanes, typing in panel chips, grid cells, comments, page editors and public forms, mouse text selection for page comments, and file inputs for importers.
  - Real `server/src/server.js` processes from the frozen copy served the following:
    - two-browser notification sync;
    - publishing of a page, a view and a form, each opened by a stranger in a fresh browser context;
    - the Slack digest;
    - the MCP endpoint;
    - shared spaces (`TRELLIS_SYNC_SPACES=1`), with invites, joins, roles and removal.
  - GitHub and GitLab pull requests were tested with real `fetch` calls from the page, answered by a Playwright route that fakes the GitHub and GitLab APIs.
- **Runner:**
  - `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` → `results.json`, mapping each test id to its rows, pass/fail and a message.
  - `python3 gen.py` builds the tables and stops if a Present row lacks a passing test.
  - Round-1 test files: `t-wi.js`, `t-ly.js`, `t-cy.js`, `t-in.js`, `t-pg.js`, `t-an.js`, `t-ps.js`, `t-ig.js`, `t-misc.js`.
  - Round-2 test files:
    - `t-r2w.js`: work items;
    - `t-r2l.js`: layouts, filters, cycles and modules;
    - `t-r2c.js`: epics, analytics, Home, importers, pull requests, Slack, look;
    - `t-r2p.js`: publishing and version history;
    - `t-r2s.js`: spaces, MCP and the added rows.
  - Shared seed: `r2-seed.js`.
- **Round-1 gap tests turned into behaviour tests:**
  - WI-16 now checks the subscribe toggle and a synced change reaching Notifications.
  - CY-04 now checks the cycle page's layouts and filters.
  - MD-02 now checks that the module form has lead and members fields.
  - EP-01's "no Epics in navigation" assertion became a note.
- **Rows added in round 2 (6):** MCP server, inline page comments, page outline, project pages, cycle/project status updates, and notification preferences. No rows were removed.
- **Result:** 116 / 116 tests pass: the 79 round-1 tests (three of them converted from gap tests to behaviour tests) and 37 new ones. The scores below are mine, not the builders'.

## Score: round 1 vs round 2

| | Round 1 (`0f54323`) | Round 2 (`e0a786f`) | Builders' claim (`e0a786f`) |
|---|---|---|---|
| Rows | 126 | 132 (+6 added) | 126 |
| Present | 82 | 114 | 112 |
| Partial | 31 | 15 | 8 |
| Missing | 13 | 3 | 6 |
| N/A, Native, Different by design | 0 | 0 | 0 |
| **Coverage** (Present ÷ rows) | **65.1%** | **86.4%** | 88.9% |
| **Coverage incl. partial** | **77.4%** | **92.0%** | 92.1% |

On the 126 round-1 rows alone, round 2 scores 111 Present, 14 Partial and 1 Missing: coverage 88.1%, or 93.7% including partial.

Against the builders' own scoring of the 126 original rows:
- **Over-claimed (scored Present there, Partial here): 3 rows.** Work-item types have no required properties. Both pull-request rows (GitHub and GitLab) run only on a manual click.
- **Under-claimed: 5 rows.** These were built after the builders' FULL-PLANE update, in the docs and spaces waves:
  - Page version history and publish a page are Present here.
  - Publish a view, workspace members and invitations, and roles are Partial here.

## Score (round 2 detail)

| Status | Count |
|---|---|
| Present | 114 |
| Partial | 15 |
| Missing | 3 |
| Different by design | 0 |
| N/A (web) | 0 |
| Native — not testable here | 0 |
| **Total rows** | **132** |
| **Coverage** = Present ÷ (all − N/A − Native) | 114 ÷ 132 = **86.4%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (114 + 0.5 × 15) ÷ 132 = **92.0%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Work items | 33 | 31 | 1 | 1 | 0 | 0 | 0 | 94% | 95% |
| Layouts | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Filters & views | 5 | 3 | 2 | 0 | 0 | 0 | 0 | 60% | 80% |
| Cycles | 11 | 10 | 0 | 1 | 0 | 0 | 0 | 91% | 91% |
| Modules | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Epics & initiatives | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Intake | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 86% | 93% |
| Pages | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 91% | 95% |
| Analytics | 6 | 4 | 2 | 0 | 0 | 0 | 0 | 67% | 83% |
| Navigation | 8 | 7 | 1 | 0 | 0 | 0 | 0 | 88% | 94% |
| Project settings | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Integrations | 7 | 4 | 3 | 0 | 0 | 0 | 0 | 57% | 79% |
| API & webhooks | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Collaboration | 5 | 1 | 3 | 1 | 0 | 0 | 0 | 20% | 50% |
| AI | 3 | 2 | 1 | 0 | 0 | 0 | 0 | 67% | 83% |
| Appearance | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |

## Full table

Test outcome: ✓ passed, ✗ failed. Every Present row's tests passed (checked by gen.py). Source keys are listed under "Sources".

| # | Group | Feature (reference behaviour) | Source | Round 1 | Round 2 | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|---|
| 1 | Work items | Create a work item with a title from anywhere in a project (quick create) | WI | Present | **Present** | WI-01 ✓ (t-wi.js) | Quick add in the project; quick-add syntax (dates, labels, priority) works too. |
| 2 | Work items | Rich-text description (bold, lists, code, images) | WI | Present | **Present** | WI-02 ✓ (t-wi.js) | Rich-text mode of the notes editor (Markdown underneath); headings, lists, code blocks, images. |
| 3 | Work items | Project identifier and sequence IDs (WEB-12) shown on items | WI | Present | **Present** | WI-03 ✓ (t-wi.js) | Identifier set in Edit project (upper-cased, unique); cards and the table # column show KIT-n. |
| 4 | Work items | Workflow states per project, grouped Backlog / Unstarted / Started / Completed / Cancelled | WI | Present | **Present** | WI-04 ✓ (t-wi.js) | Project settings → Use workflow states; state picker in the item panel; state chip on rows. States are opt-in per project (off by default). |
| 5 | Work items | Priority: Urgent, High, Medium, Low, None | WI | Present | **Present** | WI-05 ✓ (t-wi.js) | Exactly these five with the Mindwtr priority style; the default style shows P1–P4. |
| 6 | Work items | Several assignees per item, picked from members | WI | Partial | **Present (fixed)** | R2-WI-06 ✓ (t-r2w.js), WI-06 ✓ (t-wi.js) | Assignees set from the item panel (chips, case-insensitive de-dup) and the spreadsheet cell ("Ben, Dee" → two); Assigned to me matches any assignee. Names come from People (single user, no member accounts). BUG: the old single Person field is still in the panel and stores "Priya, Sam" as one assignee. **Round-2 fix:** Bug 4 fixed: "Priya, Sam" in the Person field gives two assignees. (R2B-13) |
| 7 | Work items | Labels (several per item, coloured) | WI | Present | **Present** | WI-07 ✓ (t-wi.js) | Tags = labels; colours; managed on Contexts & Tags. |
| 8 | Work items | Start date and due date | WI | Present | **Present** | WI-08 ✓ (t-wi.js) |  |
| 9 | Work items | Estimates per project: points, categories (S/M/L) or time | WI | Present | **Present** | WI-09 ✓ (t-wi.js) | Three systems with templates and validation; the item picker uses the project's values. |
| 10 | Work items | Parent and sub-work items, nested in lists | WI | Present | **Present** | WI-10 ✓ (t-wi.js) | "Subtask" relation; children listed indented under the parent. |
| 11 | Work items | Relations: blocking / blocked by | REL | Present | **Present** | WI-11 ✓ (t-wi.js) | Inverse stored on the other item; Gantt draws blocking arrows. |
| 12 | Work items | Relations: relates to, duplicate of | REL | Present | **Present** | WI-11 ✓ (t-wi.js) | Plus precedes/follows, starts/finishes before/after, implements, copied from/to. |
| 13 | Work items | Attachments on a work item | WI | Present | **Present** | WI-12 ✓ (t-wi.js) |  |
| 14 | Work items | Links (URL with title) on a work item | WI | Present | **Present** | WI-12 ✓ (t-wi.js) |  |
| 15 | Work items | Comments: rich text, edit and delete | WI | Partial | **Present** | R2-WI-15 ✓ (t-r2w.js), WI-13 ✓ (t-wi.js) | Markdown rendered (bold, code), raw HTML not rendered, edit in place with an "edited" mark, delete. |
| 16 | Work items | Emoji reactions on work items and on comments | WI | Partial | **Present** | R2-WI-16 ✓ (t-r2w.js), WI-14 ✓ (t-wi.js) | Reactions on the work item itself (toggle per emoji) and on comments. |
| 17 | Work items | @mention people in comments and descriptions | WI | Present | **Present** | WI-14 ✓ (t-wi.js) | Picker on @, mentions recorded on the comment and listed in Mentions. Nobody else is notified (single user). |
| 18 | Work items | Activity history of field changes on the item | WI | Present | **Present** | WI-15 ✓ (t-wi.js) | Activity (n) section with Updates/Status filter chips; automation changes are attributed. |
| 19 | Work items | Subscribe / unsubscribe to a work item | WI | Missing | **Present** | R2-WI-19 ✓ (t-r2w.js), WI-16 ✓ (t-wi.js) | Subscribe button in the panel; items you create (or are assigned) are subscribed. |
| 20 | Work items | Notification inbox (updates on subscribed items, unread, archive, snooze) | WI | Partial | **Present** | R2-WI-19 ✓ (t-r2w.js), R2-WI-19b ✓ (t-r2w.js), WI-16 ✓ (t-wi.js) | Notifications page: changes to subscribed items arriving by sync (checked with two browsers on a real server), unread / all / snoozed / archived, survives reload. Kept per device; the sidebar entry starts inside a collapsed group. |
| 21 | Work items | Archive a work item and restore it | WI | Present | **Present** | WI-17 ✓ (t-wi.js) | Item menu → Archive; History → Archived → Restore. Plane only archives completed/cancelled items; Trellis archives any. |
| 22 | Work items | Delete a work item | WI | Present | **Present** | WI-18 ✓ (t-wi.js) | Goes to Trash (restorable), unlike Plane's permanent delete. |
| 23 | Work items | Make a copy of a work item (same or other project) | WI | Present | **Present** | WI-19 ✓ (t-wi.js) | Duplicate, and Copy to another project (dates cleared, "copied from" relation). |
| 24 | Work items | Move a work item to another project | WI | Present | **Present** | WI-19 ✓ (t-wi.js) | Palette "Move to project", project picker, bulk Move to. |
| 25 | Work items | Copy work-item link / ID | WI | Present | **Present** | WI-19 ✓ (t-wi.js) | Palette "Copy task ID" (KEY-n when the project has an identifier) and Copy link in the item menu. |
| 26 | Work items | Drafts: unfinished create dialogs saved as drafts, Drafts list | CL | Partial | **Present** | R2-WI-26 ✓ (t-r2w.js), WI-20 ✓ (t-wi.js) | Save as draft beside quick add; Drafts page (survives reload) publishes into the project with quick-add syntax parsed, or deletes. |
| 27 | Work items | Bulk operations on selected items (state, priority, assignee, labels, dates, cycle, module, archive, delete) | WI | Partial | **Present** | R2-WI-27 ✓ (t-r2w.js), WI-21 ✓ (t-wi.js) | Bulk bar: state, priority, assignee, cycle, module, estimate, labels, dates, archive, delete; works from list and spreadsheet selection. |
| 28 | Work items | Work-item types (Bug, Story, Epic…) each with its own custom properties | TY | Partial | **Present (fixed)** | R2-WI-28 ✓ (t-r2w.js), WX-01 ✓ (t-misc.js) | Per-project types (default Task, Bug, Story… with icons), each showing only its own subset of the project properties; type column, group by type, filter type = X. Missing: mandatory (required) properties per type. **Round-2 fix:** A Required switch per property and type; the form view refuses to save without it; items missing one are flagged in their panel. (R2P-02) |
| 29 | Work items | Recurring work items | CL | Present | **Present** | WX-02 ✓ (t-misc.js) | Natural-language recurrence; completing creates the next occurrence. |
| 30 | Work items | Work-item templates | CL | Present | **Present** | WX-02 ✓ (t-misc.js) | Save as template from the item; Templates page. |
| 31 | Work items | Time tracking: log time on an item, worklog totals | WI | Present | **Present** | WX-03 ✓ (t-misc.js) | Timer on the row/panel, worklog page, Jira worklog upload. |
| 32 | Work items | Peek overview beside the list, and open as full page | LY | Present | **Present** | LY-01 ✓ (t-ly.js) | Side panel (also popup / in-row modes) and "Open as full page". |
| 33 | Work items | Notification preferences (which events notify you, e-mail on changes) | K | new row | **Missing** | R2-GAP-01 ✓ (t-r2s.js) | Only an "include my own edits" switch on the Notifications page; no per-event settings, no e-mail on item changes (the server digest is daily). |
| 34 | Layouts | List layout | LY | Present | **Present** | LY-01 ✓ (t-ly.js) |  |
| 35 | Layouts | Kanban layout grouped by state; drag a card to change the state | LY | Partial | **Present** | LY-02 ✓ (t-ly.js), R2-LY-02 ✓ (t-r2l.js) | Board columns = workflow states by default; real drag sets the state. BUG: a card dropped on Cancelled is archived and disappears, so the Cancelled column is always empty. |
| 36 | Layouts | Spreadsheet: inline-editable grid of work items | LY | Partial | **Present (fixed)** | LY-03 ✓ (t-ly.js), R2-LY-03 ✓ (t-r2l.js) | Grid with State, Assignees, Estimate, Cycle, Module, Parent, Sub-items, Created, Updated; inline editors; Due cell now clickable (round-1 bug fixed); windowed rows. **Round-2 fix:** Bug 1 fixed: a Cancelled state closes the item without archiving it; it stays in the Cancelled column; Archive is a separate action. (R2B-10) |
| 37 | Layouts | Calendar layout; drag to reschedule | LY | Present | **Present** | LY-04 ✓ (t-ly.js) | Project calendar view (month), real-mouse drag moves the due date. |
| 38 | Layouts | Gantt / timeline with dependencies | LY | Present | **Present** | LY-05 ✓ (t-ly.js) | Bars from start to due, drag and resize, blocking/precedes arrows, project bar. |
| 39 | Layouts | Display properties: choose which properties show in each layout | LY | Partial | **Present** | LY-06 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js) | Display menu on every project / cycle / module view: display properties for cards and list rows. |
| 40 | Layouts | Group by (state, priority, labels, assignees, cycle, module, created by…) | LY | Partial | **Present** | LY-07 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js), R2-LY-07 ✓ (t-r2l.js) | State, state group, priority, labels, assignees, cycle, module, estimate, type, dates; dragging between cycle columns moves the item. Created-by is not offered (single user). |
| 41 | Layouts | Sub-group by (swimlanes) in kanban and list | LY | Missing | **Present** | LY-08 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js) | Swimlanes on boards (a drop sets both values) and nested groups in lists. |
| 42 | Layouts | Order by (manual, created, updated, start, due, priority) | LY | Present | **Present** | LY-09 ✓ (t-ly.js) | Sort menu with ascending/descending. |
| 43 | Layouts | Show / hide empty groups | LY | Partial | **Present** | LY-08 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js) | Show empty groups switch, saved with the view. |
| 44 | Layouts | Show / hide sub-work items toggle | LY | Missing | **Present** | LY-08 ✓ (t-ly.js), R2-LY-06 ✓ (t-r2l.js) | Show sub-work items switch, saved with the view. |
| 45 | Filters & views | Rich filters (state, priority, assignee, labels, dates, cycle, module, created by) with AND/OR | VW | Partial | **Present** | FV-01 ✓ (t-misc.js), R2-FV-01 ✓ (t-r2l.js) | Filters menu (state, state group, priority, assignees, my items, labels, cycle, module, estimate, date ranges): OR within a section, AND across; kept with the view after reload. Typed queries know state, cycle, module, estimate, type, assignee = me; unknown values are errors (round-1 bugs fixed). |
| 46 | Filters & views | Saved views in a project (layout + filters + display) | VW | Present | **Present** | FV-02 ✓ (t-misc.js) | Views per project (list, kanban, table, gantt, calendar, gallery, chart, form) with their own filter; kept after reload. |
| 47 | Filters & views | Workspace views across projects (All, Assigned, custom) | VW | Present | **Present** | FV-02 ✓ (t-misc.js), NV-05 ✓ (t-an.js) | Saved filters span all projects with list/gantt/table/kanban; All and Assigned to me lists. |
| 48 | Filters & views | Publish a view as a public web page | VW | Missing | **Partial** | FV-03 ✓ (t-misc.js), R2-FV-03 ✓ (t-r2p.js) | Share → view publishes a public read-only page (real server, strict CSP). BUGS: it publishes every item of the project (archived ones too) and ignores the view's filter; the Priority column prints the raw number, so an urgent item ("P1" in the app) shows "P4". Static table only: no kanban/list layout, no comments, reactions or votes. |
| 49 | Filters & views | Export work items (CSV, XLSX, JSON) | VW | Partial | **Partial** | IG-04 ✓ (t-ig.js), R2-IG-04 ✓ (t-r2c.js) | View CSV export, bulk CSV, full JSON backup. XLSX only for the analytics table, not for work items. |
| 50 | Cycles | Create cycles with start/end dates; overlapping dates refused | CY | Present | **Present (fixed)** | CY-01 ✓ (t-cy.js) | Scoped to one project or all projects; drafts without dates. **Round-2 fix:** Bugs 2 and 3 fixed: a published view applies the view's filter and Plane filters, leaves archived items out, and shows the workflow state and the app's priority label. (R2B-12) |
| 51 | Cycles | Current, upcoming, completed (and draft) cycle lists | CY | Present | **Present (fixed)** | CY-01 ✓ (t-cy.js) |  **Round-2 fix:** The table view exports XLSX with its visible columns and rows. (R2P-08) |
| 52 | Cycles | Add work items to a cycle | CY | Present | **Present** | CY-01 ✓ (t-cy.js) | From the item panel or quick add on the cycle page. |
| 53 | Cycles | Cycle progress by state group and estimate points | CY | Present | **Present** | CY-02 ✓ (t-cy.js) |  |
| 54 | Cycles | Burndown chart (ideal vs actual, count or points) | CY | Present | **Present** | CY-02 ✓ (t-cy.js) |  |
| 55 | Cycles | Transfer incomplete work items when a cycle ends | CY | Present | **Present** | CY-03 ✓ (t-cy.js) | Completed items stay; a snapshot is frozen. |
| 56 | Cycles | Automatic rollover / scheduling of unfinished work | CY | Present | **Present** | CY-03 ✓ (t-cy.js) | Global switch; moves to the next cycle by automation. |
| 57 | Cycles | Cycle analytics: breakdown by assignee, label and state | CY | Partial | **Present** | CY-02 ✓ (t-cy.js), R2-CY-04 ✓ (t-r2l.js) | Breakdown panel by assignee, label and state, by count or estimate points. |
| 58 | Cycles | Archive completed cycles | CY | Present | **Present** | CY-03 ✓ (t-cy.js) |  |
| 59 | Cycles | Cycle work items in every layout, with filters and display options | CY | Partial | **Present** | CY-04 ✓ (t-cy.js), R2-CY-04 ✓ (t-r2l.js) | Cycle page view tabs (list, board, table, Gantt, calendar) with Filters and Display menus. |
| 60 | Cycles | Status updates on cycles / projects (on track, at risk, off track) with a feed | K | new row | **Missing** | R2-GAP-01 ✓ (t-r2s.js) | No status-update entity or feed. |
| 61 | Modules | Modules with status (backlog, planned, in progress, paused, completed, cancelled) | MD | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 62 | Modules | Module lead and members | MD | Missing | **Present** | MD-02 ✓ (t-cy.js), R2-MD-02 ✓ (t-r2l.js) | Lead and members on each module; shown on the page; modules list filters by person. |
| 63 | Modules | Module start and target dates | MD | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 64 | Modules | Module progress | MD | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 65 | Modules | Module links | MD | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 66 | Modules | Module layouts, analytics, archive | MD | Partial | **Present** | MD-02 ✓ (t-cy.js), R2-MD-02 ✓ (t-r2l.js) | Module pages get every layout, filters and the breakdown panel; archive as before. |
| 67 | Modules | A work item in several modules | MD | Present | **Present** | MD-01 ✓ (t-cy.js) |  |
| 68 | Epics & initiatives | Epics: large work items grouping sub-items across cycles, with progress | EP | Partial | **Present** | EP-01 ✓ (t-cy.js), R2-EP-01 ✓ (t-r2c.js) | Built-in Epic type; progress rolls up from sub-items at every level; Epics page with progress (sidebar entry in a collapsed group). |
| 69 | Epics & initiatives | Initiatives above projects with roll-up progress | EP | Missing | **Present** | EP-01 ✓ (t-cy.js), R2-EP-02 ✓ (t-r2c.js) | Initiatives with status, lead, dates, linked projects and epics; roll-up progress counts both. |
| 70 | Intake | Intake queue of incoming items awaiting triage | IN | Present | **Present** | IN-01 ✓ (t-in.js) | The Inbox, with an Intake section in the item panel. |
| 71 | Intake | Accept an intake item into the project | IN | Present | **Present** | IN-02 ✓ (t-in.js) | Set status/project in the panel or run Process inbox (step-by-step clarify). |
| 72 | Intake | Decline (moves to cancelled/declined) | IN | Present | **Present** | IN-02 ✓ (t-in.js) | Two-click confirm; archived and marked Declined. |
| 73 | Intake | Snooze an intake item until a date | IN | Present | **Present** | IN-01 ✓ (t-in.js) | Tomorrow / next week / date; snoozed items leave the queue and return on the date. |
| 74 | Intake | Mark as duplicate of an existing item | IN | Present | **Present** | IN-02 ✓ (t-in.js) | Search, link "duplicate of" and archive. |
| 75 | Intake | Public intake forms (no account needed) | IN | Partial | **Partial** | IN-04 ✓ (t-in.js), R2-IN-04 ✓ (t-r2p.js) | Share → form publishes a public form (no account; real server; strict CSP, honeypot); the answer arrives as an Inbox (intake) item after sync. Missing: the answer loses its project (lands in the global Inbox with no project), unlike Plane where it enters that project's intake. Needs your own sync server. |
| 76 | Intake | Intake by e-mail (project address) | IN | Present | **Present** | IN-03 ✓ (t-in.js) | Sync server e-mail-in URL (Mailgun/Postmark/SendGrid/Cloudflare shapes) → Inbox item; Fwd:/Re: stripped. |
| 77 | Pages | Pages with a rich block editor (slash commands, headings, lists, code) | PG | Present | **Present** | PG-01 ✓ (t-pg.js) | Workspace / area pages, not attached to a project. |
| 78 | Pages | Nested pages | PG | Present | **Partial (improved)** | PG-02 ✓ (t-pg.js) |  **Round-2 fix:** A project's form answers become intake items of that project with the submitter's e-mail. "Reply by e-mail" is still missing. (R2P-01) |
| 79 | Pages | Work items embedded or linked in pages (live) | PG | Present | **Present** | PG-03 ✓ (t-pg.js) | Linked project/filter views embedded live; edits show at once. |
| 80 | Pages | Page version history (view, compare, restore) | PG | Missing | **Present** | PG-04 ✓ (t-pg.js), R2-PG-78 ✓ (t-r2p.js) | Automatic versions while typing (IndexedDB, survives reload), list with time and device, block diff, restore as a new version. |
| 81 | Pages | Lock a page (read-only) | PG | Present | **Present** | PG-04 ✓ (t-pg.js) |  |
| 82 | Pages | Publish a page to the web | PG | Missing | **Present** | PG-04 ✓ (t-pg.js), R2-PG-80 ✓ (t-r2p.js) | Page More → Share and publish: unguessable public link, only that page, no scripts, strict CSP; edits re-published automatically; unpublish → 404. Needs your own sync server (standalone HTML export without one). |
| 83 | Pages | Favourite, archive / trash and restore pages | PG | Present | **Present** | PG-02 ✓ (t-pg.js) | Favourite; trash with sub-pages and restore. Public/private access is multi-user. |
| 84 | Pages | Export a page (Markdown / PDF) | PG | Present | **Present** | PG-05 ✓ (t-pg.js) | Markdown, ZIP with sub-pages, PDF, print. |
| 85 | Pages | Inline comments on page text (threads, replies, resolve) | K | new row | **Present** | R2-PG-89 ✓ (t-r2s.js) | Select text → Comment; thread keeps the quote, mentions, replies, resolve. |
| 86 | Pages | Page outline (table of contents of headings) | K | new row | **Present** | R2-PG-90 ✓ (t-r2s.js) | [[toc]] block lists the headings. |
| 87 | Pages | Pages that belong to a project (project pages) | PG | new row | **Partial** | R2-PS-91 ✓ (t-r2s.js) | Pages are workspace-level; a project header lists pages that embed one of its views. No "new page in this project" and no project Pages tab. |
| 88 | Analytics | Workspace analytics overview (totals by state group) | AN | Present | **Present** | AN-01 ✓ (t-an.js) |  |
| 89 | Analytics | Custom analytics: measure × dimension × segment | AN | Partial | **Present** | AN-02 ✓ (t-an.js), R2-AN-02 ✓ (t-r2c.js) | X axis × segment (stacked bars) × count or estimate points, project scope; table values checked. |
| 90 | Analytics | Project-level analytics | AN | Present | **Present** | AN-01 ✓ (t-an.js) | Project scope selector. |
| 91 | Analytics | Dashboards with configurable widgets | AN | Missing | **Partial** | AN-03 ✓ (t-an.js), R2-AN-03 ✓ (t-r2c.js) | Home is a widget board (hide, reorder, kept after reload); widget kinds are fixed, not bound to filters, not resizable; no separate dashboards. |
| 92 | Analytics | Home page (widgets: quick links, recents, stickies, your work) | NV | Partial | **Partial** | AN-03 ✓ (t-an.js), R2-AN-03 ✓ (t-r2c.js) | Home widgets: assigned to me, created by me, recent, stickies, cycle progress, your work by state group. No quick-links widget. |
| 93 | Analytics | Export analytics to CSV | AN | Missing | **Present (fixed)** | AN-02 ✓ (t-an.js), R2-AN-02 ✓ (t-r2c.js) | CSV and XLSX export of the analytics table (XLSX unzipped and checked). **Round-2 fix:** Home quick-links widget: add, edit, reorder, delete, open in a new tab. (R2P-06) |
| 94 | Navigation | Command palette with contextual actions (Power K) | NV | Present | **Partial (improved)** | NV-01 ✓ (t-an.js) | Ctrl+K: contextual, commands, navigate, create, tasks. **Round-2 fix:** Dashboard widgets bound to a saved filter or project (number, bar, pie by state, priority, assignee, label, project). Named multi-widget boards on a resizable grid are still missing. (R2P-06) |
| 95 | Navigation | Keyboard shortcuts and a shortcut list | NV | Present | **Present** | NV-02 ✓ (t-an.js), R2-NV-02 ✓ (t-r2w.js) | ? and Ctrl+/ open the list; the Plane keyboard preset adds S / P / A property keys on the highlighted item. |
| 96 | Navigation | Search across work items, projects, cycles, modules, pages | NV | Present | **Present** | NV-03 ✓ (t-an.js) |  |
| 97 | Navigation | Stickies (quick notes) | NV | Present | **Present** | NV-04 ✓ (t-an.js) | Colours, search, reorder. |
| 98 | Navigation | Activity feed across projects | NV | Present | **Present** | NV-05 ✓ (t-an.js) |  |
| 99 | Navigation | Your Work: assigned / created / subscribed items and stats | NV | Partial | **Partial** | NV-05 ✓ (t-an.js), R2-AN-03 ✓ (t-r2c.js) | Assigned to me and created by me widgets with counts by state group; subscribed items only via Notifications; no profile page with stats. |
| 100 | Navigation | Recents | NV | Present | **Present** | NV-05 ✓ (t-an.js) | Recent section in the sidebar. |
| 101 | Navigation | Favourites in the sidebar | NV | Present | **Present** | NV-05 ✓ (t-an.js), PS-02 ✓ (t-ps.js) | Projects (first in the sidebar), pages and saved filters. |
| 102 | Project settings | Create projects (name, identifier, description); projects list | PS | Present | **Present** | PS-01 ✓ (t-ps.js) |  |
| 103 | Project settings | Manage states (add, rename, colour, reorder, default, delete with reassignment) | PS | Present | **Present** | WI-04 ✓ (t-wi.js) |  |
| 104 | Project settings | Manage labels | PS | Present | **Present** | WI-07 ✓ (t-wi.js) | Global (Contexts & Tags page), not per project. |
| 105 | Project settings | Set up estimates | PS | Present | **Present** | WI-09 ✓ (t-wi.js) |  |
| 106 | Project settings | Turn features on/off per project (cycles, modules, pages, intake…) | PS | Partial | **Present** | PS-03 ✓ (t-ps.js), R2-PS-03 ✓ (t-r2c.js) | Project settings: cycles, modules, intake, pages switches hide that UI for that project only (the global Modules page still lists the project's modules). |
| 107 | Project settings | Project templates | PS | Present | **Present** | PS-04 ✓ (t-ps.js) | Save as template; new project from the Templates page. |
| 108 | Project settings | Archives (archived items, cycles, modules, projects) with restore | PS | Present | **Present** | WI-17 ✓ (t-wi.js) | History → Archived, cycle/module archives, Completed projects. |
| 109 | Project settings | Automation: auto-archive closed items after N months | PS | Present | **Present (fixed)** | PS-05 ✓ (t-ps.js) |  **Round-2 fix:** Bug 5 fixed: Modules / Cycles switched off in a project are hidden on the global pages. Bug 6 fixed: Notifications, Epics, Initiatives and Drafts sit in an open Work sidebar group once a project uses states (R2B-11). (R2B-14) |
| 110 | Project settings | Automation: auto-close stale open items after N months | PS | Present | **Present** | PS-05 ✓ (t-ps.js) | Skips items in a current cycle or an active module. |
| 111 | Integrations | GitHub: issue sync and pull-request links / state automation | IG | Partial | **Partial** | IG-01 ✓ (t-ig.js), R2-IG-01 ✓ (t-r2c.js) | Pull requests naming MOB-1 (title, body or branch) are linked and their state (open / merged / closed) moves the item to the mapped state; tested against a faked GitHub API through a real fetch. Runs only when you click "Link pull requests now": no webhook or background sync, first 100 PRs. |
| 112 | Integrations | GitLab: issue sync and merge-request automation | IG | Partial | **Partial** | IG-01 ✓ (t-ig.js), R2-IG-01 ✓ (t-r2c.js) | Merge requests linked the same way (branch name), merged → Done. Same manual trigger. |
| 113 | Integrations | Slack: create work items from messages, notifications | IG | Partial | **Partial** | AP-02 ✓ (t-ig.js), R2-AP-03 ✓ (t-r2c.js) | Daily digest (real server) now lists current cycles and subscribed items updated in the last day; incoming webhook creates items. No Slack app: no message actions, slash command or unfurls. |
| 114 | Integrations | Jira importer (projects, issues, states, users) | IG | Partial | **Present** | IG-02 ✓ (t-ig.js), R2-IG-02 ✓ (t-r2c.js) | Jira CSV / JSON import with status, priority, label and user mapping steps; parents become sub-items; "Won't Do" → cancelled. Comments and attachments are not imported. |
| 115 | Integrations | Linear importer | IG | Partial | **Present** | IG-02 ✓ (t-ig.js), R2-IG-02 ✓ (t-r2c.js) | Linear CSV / JSON team export through the same mapping (states, labels, parents, done / cancelled). The Estimate column is not imported. |
| 116 | Integrations | Asana importer | IG | Partial | **Present (fixed)** | IG-03 ✓ (t-ig.js), R2-IG-03 ✓ (t-r2c.js) | Asana JSON through the mapping steps (project, due, assignee, tags, completed, subtasks); the CSV wizard now maps Name, Assignee and Completed At (round-1 bug fixed). **Round-2 fix:** PRs are checked every 15 minutes while the app is open, through the sync server's SSRF-safe fetch when there is one; the last check and errors show in project settings. (R2P-03, PRS-01) |
| 117 | Integrations | CSV import with column mapping | IG | Present | **Present (fixed)** | IG-03 ✓ (t-ig.js) | Wizard with mapping, date order and preview; fields: title, description, dates, priority, labels, project, reminder, done. **Round-2 fix:** Pull requests page past the first 100 (up to 1,000). (R2P-03, PRS-01) |
| 118 | API & webhooks | REST API with personal API tokens | API | Present | **Present** | AP-01 ✓ (t-ig.js) | Sync server /v1 API, named tokens with read/write scopes, ETag/If-Match. |
| 119 | API & webhooks | Outgoing webhooks on work-item events | API | Present | **Present** | AP-02 ✓ (t-ig.js) | Created/completed/updated/deleted, HMAC-signed, retries; SSRF-guarded targets. |
| 120 | API & webhooks | MCP server so AI assistants can read and create work items | K | new row | **Present** | R2-AP-04 ✓ (t-r2s.js) | Sync server /mcp/<secret> (Streamable HTTP): get / put data, capture, search; an MCP client created and found an item. No per-field update tool. |
| 121 | Collaboration | Project members and project roles | CO | Missing | **Missing** | PS-06 ✓ (t-ps.js), R2-CO-02 ✓ (t-r2s.js) | No per-project membership. Shared spaces (server only) share a whole library, which is closer to a workspace than to project membership. |
| 122 | Collaboration | Workspace members and invitations | CO | Missing | **Partial** | R2-CO-02 ✓ (t-r2s.js) | Server only (TRELLIS_SYNC_SPACES=1, S1–S2): shared spaces with invite links (link / approve mode, single use, expiry), joining without a server token, member list, removal; tested on a real server. No app UI: the app never calls /v1/spaces, so a user cannot invite anyone from Trellis yet. |
| 123 | Collaboration | Roles and permissions (admin, member, guest) | CO | Missing | **Partial** | R2-CO-02 ✓ (t-r2s.js) | Server only: owner / admin / editor / commenter / viewer roles enforced by a default-deny gate; viewer reads but cannot write, commenter cannot create items, promotion applies at once. No app UI. |
| 124 | Collaboration | Real-time collaborative editing | CO | Partial | **Partial** | CO-01 ✓ (t-ig.js) | Devices sharing one sync space converge (push channel + per-field/per-block merge, real server); shared spaces exist on the server but have no client yet; no presence cursors or multi-user co-editing. |
| 125 | Collaboration | Several workspaces, switch between them | CO | Present | **Present** | WS-01 ✓ (t-misc.js) |  |
| 126 | AI | AI chat that answers from workspace data (Ask mode) | AI | Present | **Present** | AI-01 ✓ (t-misc.js) | Host model (claude.ai) or own key; cites items. |
| 127 | AI | AI writing help in the editor | AI | Present | **Present** | AI-01 ✓ (t-misc.js) | Continue, improve, summarise, translate, Ask AI. |
| 128 | AI | AI that creates or changes work items (Build mode) | AI | Partial | **Partial** | AI-02 ✓ (t-misc.js) | AI proposes action items from text, created after review. The chat itself cannot create or edit items. |
| 129 | Appearance | Light, dark and system themes | TH | Present | **Present** | TH-01 ✓ (t-misc.js) |  |
| 130 | Appearance | Custom theme colours | TH | Present | **Present** | R2-TH-01 ✓ (t-r2c.js), TH-01 ✓ (t-misc.js) | Accent colours, palettes, theme JSON; Plane-style look preset in Settings → Appearance (light and dark). |
| 131 | Appearance | Usable at phone width (responsive web / mobile apps) | TH | Present | **Present** | R2-TH-01 ✓ (t-r2c.js), TH-02 ✓ (t-misc.js) | Every Plane-style page (project, cycle, Home, Epics, Notifications, Drafts, Analytics) fits 400 px in light and dark with the Plane look. |
| 132 | Appearance | Interface languages | TH | Present | **Present** | TH-03 ✓ (t-misc.js) | 30 languages. |

## Changed vs round 1 (table)

| # | Feature | Round 1 | Round 2 | Why |
|---|---|---|---|---|
| 6 | Several assignees per item, picked from members | Partial | **Present** | Assignees set from the item panel (chips, case-insensitive de-dup) and the spreadsheet cell ("Ben, Dee" → two); Assigned to me matches any assignee. Names come from People (single user, no member accounts). BUG: the old single Person field is still in the panel and stores "Priya, Sam" as one assignee. |
| 15 | Comments: rich text, edit and delete | Partial | **Present** | Markdown rendered (bold, code), raw HTML not rendered, edit in place with an "edited" mark, delete. |
| 16 | Emoji reactions on work items and on comments | Partial | **Present** | Reactions on the work item itself (toggle per emoji) and on comments. |
| 19 | Subscribe / unsubscribe to a work item | Missing | **Present** | Subscribe button in the panel; items you create (or are assigned) are subscribed. |
| 20 | Notification inbox (updates on subscribed items, unread, archive, snooze) | Partial | **Present** | Notifications page: changes to subscribed items arriving by sync (checked with two browsers on a real server), unread / all / snoozed / archived, survives reload. Kept per device; the sidebar entry starts inside a collapsed group. |
| 26 | Drafts: unfinished create dialogs saved as drafts, Drafts list | Partial | **Present** | Save as draft beside quick add; Drafts page (survives reload) publishes into the project with quick-add syntax parsed, or deletes. |
| 27 | Bulk operations on selected items (state, priority, assignee, labels, dates, cycle, module, archive, delete) | Partial | **Present** | Bulk bar: state, priority, assignee, cycle, module, estimate, labels, dates, archive, delete; works from list and spreadsheet selection. |
| 33 | Notification preferences (which events notify you, e-mail on changes) | new row | **Missing** | Only an "include my own edits" switch on the Notifications page; no per-event settings, no e-mail on item changes (the server digest is daily). |
| 35 | Kanban layout grouped by state; drag a card to change the state | Partial | **Present** | Board columns = workflow states by default; real drag sets the state. BUG: a card dropped on Cancelled is archived and disappears, so the Cancelled column is always empty. |
| 36 | Spreadsheet: inline-editable grid of work items | Partial | **Present** | Grid with State, Assignees, Estimate, Cycle, Module, Parent, Sub-items, Created, Updated; inline editors; Due cell now clickable (round-1 bug fixed); windowed rows. |
| 39 | Display properties: choose which properties show in each layout | Partial | **Present** | Display menu on every project / cycle / module view: display properties for cards and list rows. |
| 40 | Group by (state, priority, labels, assignees, cycle, module, created by…) | Partial | **Present** | State, state group, priority, labels, assignees, cycle, module, estimate, type, dates; dragging between cycle columns moves the item. Created-by is not offered (single user). |
| 41 | Sub-group by (swimlanes) in kanban and list | Missing | **Present** | Swimlanes on boards (a drop sets both values) and nested groups in lists. |
| 43 | Show / hide empty groups | Partial | **Present** | Show empty groups switch, saved with the view. |
| 44 | Show / hide sub-work items toggle | Missing | **Present** | Show sub-work items switch, saved with the view. |
| 45 | Rich filters (state, priority, assignee, labels, dates, cycle, module, created by) with AND/OR | Partial | **Present** | Filters menu (state, state group, priority, assignees, my items, labels, cycle, module, estimate, date ranges): OR within a section, AND across; kept with the view after reload. Typed queries know state, cycle, module, estimate, type, assignee = me; unknown values are errors (round-1 bugs fixed). |
| 48 | Publish a view as a public web page | Missing | **Partial** | Share → view publishes a public read-only page (real server, strict CSP). BUGS: it publishes every item of the project (archived ones too) and ignores the view's filter; the Priority column prints the raw number, so an urgent item ("P1" in the app) shows "P4". Static table only: no kanban/list layout, no comments, reactions or votes. |
| 57 | Cycle analytics: breakdown by assignee, label and state | Partial | **Present** | Breakdown panel by assignee, label and state, by count or estimate points. |
| 59 | Cycle work items in every layout, with filters and display options | Partial | **Present** | Cycle page view tabs (list, board, table, Gantt, calendar) with Filters and Display menus. |
| 60 | Status updates on cycles / projects (on track, at risk, off track) with a feed | new row | **Missing** | No status-update entity or feed. |
| 62 | Module lead and members | Missing | **Present** | Lead and members on each module; shown on the page; modules list filters by person. |
| 66 | Module layouts, analytics, archive | Partial | **Present** | Module pages get every layout, filters and the breakdown panel; archive as before. |
| 68 | Epics: large work items grouping sub-items across cycles, with progress | Partial | **Present** | Built-in Epic type; progress rolls up from sub-items at every level; Epics page with progress (sidebar entry in a collapsed group). |
| 69 | Initiatives above projects with roll-up progress | Missing | **Present** | Initiatives with status, lead, dates, linked projects and epics; roll-up progress counts both. |
| 80 | Page version history (view, compare, restore) | Missing | **Present** | Automatic versions while typing (IndexedDB, survives reload), list with time and device, block diff, restore as a new version. |
| 82 | Publish a page to the web | Missing | **Present** | Page More → Share and publish: unguessable public link, only that page, no scripts, strict CSP; edits re-published automatically; unpublish → 404. Needs your own sync server (standalone HTML export without one). |
| 85 | Inline comments on page text (threads, replies, resolve) | new row | **Present** | Select text → Comment; thread keeps the quote, mentions, replies, resolve. |
| 86 | Page outline (table of contents of headings) | new row | **Present** | [[toc]] block lists the headings. |
| 87 | Pages that belong to a project (project pages) | new row | **Partial** | Pages are workspace-level; a project header lists pages that embed one of its views. No "new page in this project" and no project Pages tab. |
| 89 | Custom analytics: measure × dimension × segment | Partial | **Present** | X axis × segment (stacked bars) × count or estimate points, project scope; table values checked. |
| 91 | Dashboards with configurable widgets | Missing | **Partial** | Home is a widget board (hide, reorder, kept after reload); widget kinds are fixed, not bound to filters, not resizable; no separate dashboards. |
| 93 | Export analytics to CSV | Missing | **Present** | CSV and XLSX export of the analytics table (XLSX unzipped and checked). |
| 106 | Turn features on/off per project (cycles, modules, pages, intake…) | Partial | **Present** | Project settings: cycles, modules, intake, pages switches hide that UI for that project only (the global Modules page still lists the project's modules). |
| 114 | Jira importer (projects, issues, states, users) | Partial | **Present** | Jira CSV / JSON import with status, priority, label and user mapping steps; parents become sub-items; "Won't Do" → cancelled. Comments and attachments are not imported. |
| 115 | Linear importer | Partial | **Present** | Linear CSV / JSON team export through the same mapping (states, labels, parents, done / cancelled). The Estimate column is not imported. |
| 116 | Asana importer | Partial | **Present** | Asana JSON through the mapping steps (project, due, assignee, tags, completed, subtasks); the CSV wizard now maps Name, Assignee and Completed At (round-1 bug fixed). |
| 120 | MCP server so AI assistants can read and create work items | new row | **Present** | Sync server /mcp/<secret> (Streamable HTTP): get / put data, capture, search; an MCP client created and found an item. No per-field update tool. |
| 122 | Workspace members and invitations | Missing | **Partial** | Server only (TRELLIS_SYNC_SPACES=1, S1–S2): shared spaces with invite links (link / approve mode, single use, expiry), joining without a server token, member list, removal; tested on a real server. No app UI: the app never calls /v1/spaces, so a user cannot invite anyone from Trellis yet. |
| 123 | Roles and permissions (admin, member, guest) | Missing | **Partial** | Server only: owner / admin / editor / commenter / viewer roles enforced by a default-deny gate; viewer reads but cannot write, commenter cannot create items, promotion applies at once. No app UI. |

## Changed vs round 1

The full table above has a "Round 1" column, and the section "Changed vs round 1 (table)" lists each of the 39 changed or added rows with its reason. In summary:

- **Missing → Present (8):** subscribe, swimlanes, sub-items switch, module lead and members, initiatives, page version history, publish a page, analytics export.
- **Partial → Present (21):**
  - Work items: assignees, comments, reactions, notifications inbox, drafts, bulk edit.
  - Layouts: state board, spreadsheet, display properties, group by, empty-groups switch.
  - Filters: rich filters.
  - Cycles and modules: cycle analytics, cycle layouts, module layouts.
  - Epics.
  - Analytics: segment.
  - Project settings: per-project features.
  - Importers: Jira, Linear, Asana.
- **Missing → Partial (4):**
  - Publish a view: works, with bugs 2 and 3.
  - Dashboards: Home is a fixed-kind widget board.
  - Workspace members and invitations: server only, no app UI.
  - Roles and permissions: server only, no app UI.
- **Status unchanged, note rewritten:**
  - Partial: work-item types (now built, but no required properties); intake forms (now public, but each answer loses its project); Home (no quick links); Your Work; GitHub and GitLab pull requests (now linked, but manual trigger only); Slack; export; real-time collaboration.
  - Missing: project members and roles.
  - Partial: AI build mode.
- **Added rows (6):**
  - Present: MCP server, inline page comments, page outline.
  - Partial: project pages.
  - Missing: cycle/project status updates, notification preferences.
- **No row went down.** All 79 round-1 tests pass on the new tree, including the three converted gap tests.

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
| K | product knowledge (rows added in round 2: MCP server, page comments, page outline, status updates, notification preferences) |

## Bugs found (round 2)

1. **Dropping a card on Cancelled makes it vanish.**
   - The item is archived (`status: "archived"`), so the board's Cancelled column always shows 0 cards, and the item is gone from list and board views.
   - Plane keeps cancelled items in the Cancelled group.
   - Evidence: R2-LY-02 (t-r2l.js), "Cancelled column shows 0 cards". Cause: `js/ui-plane.js` `setTaskState` calls `cancelTask()` for any state in the Cancelled group, and that archives the item. Imports use the same mapping (`js/plane-import.js`).
2. **A published view ignores the view.**
   - `DocsPublish.viewDoc` (`js/docs-publish.js`) publishes `ProjectUI.ownerTasks` of the whole project.
   - The view's filter is not applied: the app view with `priority >= 4` showed only "Conflict UI", but the public page also listed "Release notes".
   - Archived items are published too ("Crash on start").
   - Evidence: R2-FV-03 (t-r2p.js).
3. **The public view prints priority backwards.**
   - The Priority column is `"P" + t.priority`, so the most urgent item, shown as "P1" in the app, appears as "P4" on the public page.
   - Evidence: R2-FV-03 (the row `Conflict UI | Next action | | P4`).
   - The Status column also shows the GTD status ("Next action"), not the workflow state.
4. **The old Person field makes one assignee from a list.**
   - The item panel shows both the new Assignees chips and the old single Person field.
   - Typing "Priya, Sam" in the old field stores one assignee named "Priya, Sam" (chip "PS Priya, Sam"). The spreadsheet's Assignees cell splits the same text into two people.
   - Evidence: WI-06 (t-wi.js) and R2-WI-06.
5. **(Minor) The Modules switch does not reach the global Modules page.** With Modules switched off in a project's settings, the global Modules page still lists that project's modules. Evidence: R2-PS-03.
6. **(Minor, discoverability) New pages start hidden in the sidebar.** Notifications, Epics, Initiatives and Drafts sit inside a collapsed sidebar group on first run (`hidden` nav group). The Notifications badge is invisible until the group is opened. Evidence: R2-WI-19, R2-EP-01 notes.

All four round-1 bugs are fixed:
- Due-cell click: R2-LY-03, LY-03.
- Unknown filter values are now errors: R2-FV-01, FV-01.
- Saved-filter default: FV-01.
- Asana CSV mapping: R2-IG-03.

## Prioritised gap list (round 2), with clean-room specs

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. The specs describe behaviour only, written from Plane's documented behaviour, not its code.

| Pri | Gap (rows) | Size | Clean-room spec |
|---|---|---|---|
| P1 | Fix the published-view bugs (50; bugs 2 and 3) | S | Publishing a view should publish what that view shows: the same owner, filter (`filter`, `pf`), sort and done/archived visibility as on screen. It should never include archived or deleted items unless the view shows them. Columns: Title, State (the workflow state name if the project uses states, else status), Priority (the same label the app shows: Urgent/High/Medium/Low or P1–P4 in the user's style), Assignees, Due, Labels, plus the view's visible properties. Re-publish when the view's filter changes. |
| P1 | Cancelled stays visible (36; bug 1) | S | Setting a state in the Cancelled group marks the item cancelled (closed, not done) but does **not** archive it. Boards and lists grouped by state show it in the Cancelled column. A display option "Show cancelled / completed" (default on for state-grouped views) hides them. Auto-archive (row 104) may archive cancelled items later, after N months. |
| P1 | Shared spaces client (126, 127, 128, 110) | L | Settings → Sharing: create a space from a project or a workspace, with a name. Invite by link: role (viewer, commenter, editor, admin), expiry, uses, and approval required yes/no. A Members list with role pickers, approve, remove and leave. A join screen for a link (preview: space name and role). The joined space appears as a workspace in the switcher and syncs with its member token. Role limits show in the UI: viewers get read-only views, and commenters can only comment. Per-project membership: a project can be shared alone (a space holding one project). Show who changed what in the activity feed (member names). |
| P1 | Intake form answers keep their project (78) | S | A form published for project X creates the answer as an intake item **of X** (projectId set, status inbox, marked "from form"), so it appears in X's intake queue and in the Inbox. Show the submitter e-mail as a field and offer "reply by e-mail" when the server has e-mail configured. |
| P2 | Automatic PR/MR state sync (116, 117) | M | When a repository is configured, poll it every 15 minutes while the app is open (and on the sync server when the token is stored there), or accept a GitHub/GitLab webhook at a secret server URL. Apply new PR states to linked items with the mapped states. Show the last sync time and errors in project settings. Page past the first 100 PRs. |
| P2 | Mandatory properties per type (28) | S | Each property in a work-item type has a "Required" switch. Creating or editing an item of that type with an empty required property shows the field in error and blocks Save in the create dialog. Quick add creates the item but flags it ("missing required: OS version"), and the property shows a red marker. Changing the type re-checks. |
| P2 | Notification preferences and e-mail (144) | M | Settings → Notifications: per event (state change, property change, new comment, mention, assignment), switches for in-app and e-mail. The sync server sends an e-mail (batched every 15 minutes) for subscribed items that other devices or members changed, using the existing e-mail settings. |
| P2 | Cycle / project status updates (143) | M | On a cycle or project page, an "Updates" tab: post an update with a status (On track, At risk, Off track) and rich text. The newest status shows as a badge on the cycle/project list and on Home. Updates have reactions and comments and are listed newest first. |
| P3 | Home quick links and dashboards (93, 94) | S/M | Quick-links widget: add, edit and delete links (title and URL), open in a new tab, reorder. Dashboards: named boards of widgets (count, bar, pie, line, number), each widget bound to a saved filter and a property (x axis, segment, measure), resizable on a grid. |
| P3 | Project pages (142) | S | A Pages tab on each project lists pages whose projectId is the project. "New page" there creates a page with that projectId. A page's settings can move it to another project or to the workspace. |
| P3 | XLSX export of work items (51) | S | The view's Export menu offers CSV and XLSX with the view's visible columns and rows (reuse the analytics XLSX writer). |
| P3 | Your Work profile (101) | S | A profile page with tabs Assigned, Created, Subscribed, plus counts by state group and priority, and a 12-week completed-items chart. |
| P3 | Slack app (118) | L | A Slack app installed per workspace: a message shortcut "Create work item" (prefilled title from the message, project picker), a `/trellis` slash command, link unfurls for work-item URLs (title, state, assignees), and per-project channel notifications for state changes and comments. |
| P3 | AI build mode (133) | M | The AI chat can propose create/update actions on items (fields shown as a diff). The user confirms each action, which applies it through the normal store, and it is recorded in activity. |
| P3 | Importer details (119, 120) | S | Linear: import Estimate into the project's point estimates. Jira: import comments (author name and date in the text) and attachment links. |
| P3 | Tidy the assignee UI (bug 4) and discoverability (bug 6) | S | Remove the old single Person field from the panel once Assignees exist (keep the data field for old clients), or split it on commas the same way the cell does. Show new Plane pages (Notifications, Epics, Initiatives, Drafts) open in the sidebar once a project uses workflow states, or when the Plane look is chosen. |

## Round-2 fixes (after this audit)

Rows changed by the round-2 fix wave (tests: app/test/r2-bugs.smoke.js R2B-xx, r2-anytype.smoke.js R2A-xx, r2-affine.smoke.js R2F-xx, r2-plane.smoke.js R2P-xx, server/test/prsync.test.js PRS-xx). Statuses are the builders' claims until re-audited.

| Row | Now | Tests | What changed |
|---|---|---|---|
| 6 | Present (fixed) | R2B-13 | Bug 4 fixed: "Priya, Sam" in the Person field gives two assignees. |
| 28 | Present (fixed) | R2P-02 | A Required switch per property and type; the form view refuses to save without it; items missing one are flagged in their panel. |
| 36 | Present (fixed) | R2B-10 | Bug 1 fixed: a Cancelled state closes the item without archiving it; it stays in the Cancelled column; Archive is a separate action. |
| 50 | Present (fixed) | R2B-12 | Bugs 2 and 3 fixed: a published view applies the view's filter and Plane filters, leaves archived items out, and shows the workflow state and the app's priority label. |
| 51 | Present (fixed) | R2P-08 | The table view exports XLSX with its visible columns and rows. |
| 78 | Partial (improved) | R2P-01 | A project's form answers become intake items of that project with the submitter's e-mail. "Reply by e-mail" is still missing. |
| 93 | Present (fixed) | R2P-06 | Home quick-links widget: add, edit, reorder, delete, open in a new tab. |
| 94 | Partial (improved) | R2P-06 | Dashboard widgets bound to a saved filter or project (number, bar, pie by state, priority, assignee, label, project). Named multi-widget boards on a resizable grid are still missing. |
| 109 | Present (fixed) | R2B-14 | Bug 5 fixed: Modules / Cycles switched off in a project are hidden on the global pages. Bug 6 fixed: Notifications, Epics, Initiatives and Drafts sit in an open Work sidebar group once a project uses states (R2B-11). |
| 116 | Present (fixed) | R2P-03, PRS-01 | PRs are checked every 15 minutes while the app is open, through the sync server's SSRF-safe fetch when there is one; the last check and errors show in project settings. |
| 117 | Present (fixed) | R2P-03, PRS-01 | Pull requests page past the first 100 (up to 1,000). |
| 142 | Present (fixed) | R2P-07 | Project pages (projectId): listed in the project's Pages strip and its Pages list; "New page in this project" and status updates open from Project settings; a page's "Move to project…". |
| 143 | Present (fixed) | R2P-05 | Status updates (on track, at risk, off track) on cycles and projects with reactions and comments; badges on cycle cards and a Home widget. |
| 144 | Present (fixed) | R2P-04, PRS-02 | Settings → Notifications: per event in-app and e-mail switches; the sync server e-mails changes to followed items (batched every 15 minutes). |
