Plane: Coverage 97.7% (incl. partial 98.9%), rows 132, Present 129, Partial 3, Missing 0, Different 0, N/A 0, Native 0; bugs 5

# Full benchmark: Trellis vs Plane (round 10)

- **Tool:** Plane (plane.so), open-source project management: work items, layouts, cycles, modules, pages, views, intake, analytics, AI. AGPL-3.0. Clean room: only Plane's public docs, changelog and general product knowledge; no Plane source was opened. Feature descriptions are behaviour only.
- **Source basis:** docs + knowledge (the round-3 source keys, unchanged). Outside fetches were not needed; nothing new was looked up on the web this round.
- **Date:** 2026-12-01. **Trellis commit:** `19884b22` (frozen copy `fullbench/r10/plane-anytype/trellis`, no .git).
- **Previous report:** round 3 at `8069f81` (93.9% / 97.0%), plus the builders' appendices ("Round-3 fixes" bugs 1–8; "Built since round 3": rows 48, 91, 99; row 128 AI build mode). Every claim was treated as unverified and re-tested.
- **How the tests ran:** Playwright Chromium (`NODE_PATH=/opt/node22/lib/node_modules`), en-US, 1280×860 (400×860 and dark where the row is about layout), real mouse and keyboard for the action under test, the copy's pinned CDN files served from `trellis/app/vendor` and every other host blocked, clock pinned to 2026-11-16 10:00 except in tests that talk to a server. Any page error fails a test. Servers are real `server/src/server.js` processes from the copy (sync, publishing, follow e-mails with a fake SMTP server and a clock-shift preload, shared spaces with `TRELLIS_SYNC_SPACES=1`). Shared-space rows ran with two or three browser contexts (owner, editor with his own personal server token, commenter or viewer) against one server that also served the app; the live channel was on.
- **Runner:** `./run-all.sh [plane|anytype|both] [regex]` (resumes after a crash) → `<tool>/progress.jsonl` (one line per run, latest wins) → `node collect.js <tool>`; `python3 gen.py` builds both reports and `results-<tool>.json` (row id → status, pass/fail, messages) and refuses to write if a Present row lacks a passing test. `<tool>/one.js` / `one-file.js` run one file. Probes in `probe/` are scratch, not evidence.
- **Inherited tests:** the round-3 suites (auditor-written) were copied and re-run against 19884b22. Harness-only fixes: vendor paths (DOMPurify 3.4.18 from `app/vendor`), `ig-node.js` module paths (the app's js/ is now split into folders), a recursive read in R2-CO-02, and R2-FV-03 / R3-FV-03 now also read the list layout, which is the new default of a public view. Older probe tests whose notes say a feature is absent are kept as regression tests where they still pass; their notes are superseded by the round-10 tests named in the row.
- **Lazy loading:** no `Lazy.loadAll()` in any test. First use of each lazily loaded screen was exercised as a user would (R10-LZ-01 for the Plane screens; every round-10 test opens its screen cold).
- **Checklist:** the same 132 rows (displayed numbering). Re-checked against Plane's personal-use features; nothing missing that a single user or a small group would use, so no rows were added or removed. New tests are tagged `d<n>` = displayed row n.
- **Result:** every inherited test passes except two: R3-WI-33 (retired: it asserted that your own change is e-mailed, which builder fix 7 removed on purpose; replaced by R10-WI-33) and R2-PG-80 (fails on a real page error, bug 1 below). 12 new round-10 tests, all passing.

## Score

| Status | Round 3 (previous report) | Round 10 (this audit) |
|---|---|---|
| Present | 124 | **129** |
| Partial | 8 | **3** |
| Missing | 0 | **0** |
| Different by design | 0 | **0** |
| N/A (web) | 0 | **0** |
| Native — not testable here | 0 | **0** |
| **Total rows** | 132 | **132** |
| **Coverage** = Present ÷ (all − N/A − Native) | 124 ÷ 132 = 93.9% | 129 ÷ 132 = **97.7%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | 97.0% | (**129 + 0.5 × 3) ÷ 132 = 98.9%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Work items | 33 | 33 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Layouts | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Filters & views | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Cycles | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Modules | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Epics & initiatives | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Intake | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Pages | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 91% | 95% |
| Analytics | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Navigation | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Project settings | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Integrations | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 86% | 93% |
| API & webhooks | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Collaboration | 5 | 4 | 1 | 0 | 0 | 0 | 0 | 80% | 90% |
| AI | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Appearance | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |

## Full table

Test outcome: ✓ passed, ✗ failed (latest run). Files are relative to this folder. Every Present row has at least one test and all its tests passed (gen.py refuses otherwise).

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Work items | Create a work item with a title from anywhere in a project (quick create) | WI | Present | WI-01 ✓ (plane/t-wi.js) | Quick add in the project; quick-add syntax (dates, labels, priority) works too. |
| 2 | Work items | Rich-text description (bold, lists, code, images) | WI | Present | WI-02 ✓ (plane/t-wi.js) | Rich-text mode of the notes editor (Markdown underneath); headings, lists, code blocks, images. |
| 3 | Work items | Project identifier and sequence IDs (WEB-12) shown on items | WI | Present | WI-03 ✓ (plane/t-wi.js) | Identifier set in Edit project (upper-cased, unique); cards and the table # column show KIT-n. |
| 4 | Work items | Workflow states per project, grouped Backlog / Unstarted / Started / Completed / Cancelled | WI | Present | WI-04 ✓ (plane/t-wi.js) | Project settings → Use workflow states; state picker in the item panel; state chip on rows. States are opt-in per project (off by default). |
| 5 | Work items | Priority: Urgent, High, Medium, Low, None | WI | Present | WI-05 ✓ (plane/t-wi.js) | Exactly these five with the Mindwtr priority style; the default style shows P1–P4. |
| 6 | Work items | Several assignees per item, picked from members | WI | Present | R2-WI-06 ✓ (plane/t-r2w.js), R3-WI-06 ✓ (plane/t-r3.js), WI-06 ✓ (plane/t-wi.js) | Assignees chips in the panel and the spreadsheet cell; Assigned to me matches any assignee. Round-2 bug 4 fixed: typing "Priya, Sam" in the old Person field now gives two assignees (R3-WI-06). Names come from People, or member names in a shared space. |
| 7 | Work items | Labels (several per item, coloured) | WI | Present | WI-07 ✓ (plane/t-wi.js) | Tags = labels; colours; managed on Contexts & Tags. |
| 8 | Work items | Start date and due date | WI | Present | WI-08 ✓ (plane/t-wi.js) |  |
| 9 | Work items | Estimates per project: points, categories (S/M/L) or time | WI | Present | WI-09 ✓ (plane/t-wi.js) | Three systems with templates and validation; the item picker uses the project's values. |
| 10 | Work items | Parent and sub-work items, nested in lists | WI | Present | WI-10 ✓ (plane/t-wi.js) | "Subtask" relation; children listed indented under the parent. |
| 11 | Work items | Relations: blocking / blocked by | REL | Present | WI-11 ✓ (plane/t-wi.js) | Inverse stored on the other item; Gantt draws blocking arrows. |
| 12 | Work items | Relations: relates to, duplicate of | REL | Present | WI-11 ✓ (plane/t-wi.js) | Plus precedes/follows, starts/finishes before/after, implements, copied from/to. |
| 13 | Work items | Attachments on a work item | WI | Present | WI-12 ✓ (plane/t-wi.js) |  |
| 14 | Work items | Links (URL with title) on a work item | WI | Present | WI-12 ✓ (plane/t-wi.js) |  |
| 15 | Work items | Comments: rich text, edit and delete | WI | Present | R2-WI-15 ✓ (plane/t-r2w.js), WI-13 ✓ (plane/t-wi.js) | Markdown rendered (bold, code), raw HTML not rendered, edit in place with an "edited" mark, delete. |
| 16 | Work items | Emoji reactions on work items and on comments | WI | Present | R2-WI-16 ✓ (plane/t-r2w.js), WI-14 ✓ (plane/t-wi.js) | Reactions on the work item itself (toggle per emoji) and on comments. |
| 17 | Work items | @mention people in comments and descriptions | WI | Present | WI-14 ✓ (plane/t-wi.js) | Picker on @, mentions recorded on the comment and listed in Mentions. Nobody else is notified (single user). |
| 18 | Work items | Activity history of field changes on the item | WI | Present | WI-15 ✓ (plane/t-wi.js) | Activity (n) section with Updates/Status filter chips; automation changes are attributed. |
| 19 | Work items | Subscribe / unsubscribe to a work item | WI | Present | R2-WI-19 ✓ (plane/t-r2w.js), WI-16 ✓ (plane/t-wi.js) | Subscribe button in the panel; items you create (or are assigned) are subscribed. |
| 20 | Work items | Notification inbox (updates on subscribed items, unread, archive, snooze) | WI | Present | R2-WI-19 ✓ (plane/t-r2w.js), R2-WI-19b ✓ (plane/t-r2w.js), WI-16 ✓ (plane/t-wi.js), R10-LZ-01 ✓ (plane/t-r10.js) | Notifications page: synced changes to subscribed items (two browsers, real server), unread / all / snoozed / archived, survives reload. Round-2 bug 6 fixed: the entry sits in an open sidebar group once a project uses states (R3-PS-03). |
| 21 | Work items | Archive a work item and restore it | WI | Present | WI-17 ✓ (plane/t-wi.js) | Item menu → Archive; History → Archived → Restore. Plane only archives completed/cancelled items; Trellis archives any. |
| 22 | Work items | Delete a work item | WI | Present | WI-18 ✓ (plane/t-wi.js) | Goes to Trash (restorable), unlike Plane's permanent delete. |
| 23 | Work items | Make a copy of a work item (same or other project) | WI | Present | WI-19 ✓ (plane/t-wi.js) | Duplicate, and Copy to another project (dates cleared, "copied from" relation). |
| 24 | Work items | Move a work item to another project | WI | Present | WI-19 ✓ (plane/t-wi.js) | Palette "Move to project", project picker, bulk Move to. |
| 25 | Work items | Copy work-item link / ID | WI | Present | WI-19 ✓ (plane/t-wi.js) | Palette "Copy task ID" (KEY-n when the project has an identifier) and Copy link in the item menu. |
| 26 | Work items | Drafts: unfinished create dialogs saved as drafts, Drafts list | CL | Present | R2-WI-26 ✓ (plane/t-r2w.js), WI-20 ✓ (plane/t-wi.js) | Save as draft beside quick add; Drafts page (survives reload) publishes into the project with quick-add syntax parsed, or deletes. |
| 27 | Work items | Bulk operations on selected items (state, priority, assignee, labels, dates, cycle, module, archive, delete) | WI | Present | R2-WI-27 ✓ (plane/t-r2w.js), WI-21 ✓ (plane/t-wi.js) | Bulk bar: state, priority, assignee, cycle, module, estimate, labels, dates, archive, delete; works from list and spreadsheet selection. |
| 28 | Work items | Work-item types (Bug, Story, Epic…) each with its own custom properties | TY | Present | R2-WI-28 ✓ (plane/t-r2w.js), R3-WI-28 ✓ (plane/t-r3.js), WX-01 ✓ (plane/t-misc.js) | Per-project types, each with its own subset of properties; type column, group and filter. New: a Required switch per type and property; the form view refuses to save without it and marks the field; an item missing it is flagged "Missing required: …" in its panel (R3-WI-28). Quick add creates the item and flags it instead of blocking. |
| 29 | Work items | Recurring work items | CL | Present | WX-02 ✓ (plane/t-misc.js) | Natural-language recurrence; completing creates the next occurrence. |
| 30 | Work items | Work-item templates | CL | Present | WX-02 ✓ (plane/t-misc.js) | Save as template from the item; Templates page. |
| 31 | Work items | Time tracking: log time on an item, worklog totals | WI | Present | WX-03 ✓ (plane/t-misc.js) | Timer on the row/panel, worklog page, Jira worklog upload. |
| 32 | Work items | Peek overview beside the list, and open as full page | LY | Present | LY-01 ✓ (plane/t-ly.js) | Side panel (also popup / in-row modes) and "Open as full page". |
| 33 | Work items | Notification preferences (which events notify you, e-mail on changes) | K | Present | R2-GAP-01 ✓ (plane/t-r2s.js), R10-WI-33 ✓ (plane/t-r10.js) | Settings → Notifications: per-event in-app / e-mail switches. Round 10: after the 15-minute batch window the server mailed an automation's state change and left out my own change made on this device (builder fix 7, R10-WI-33; fake SMTP, shifted server clock). |
| 34 | Layouts | List layout | LY | Present | LY-01 ✓ (plane/t-ly.js) |  |
| 35 | Layouts | Kanban layout grouped by state; drag a card to change the state | LY | Present | LY-02 ✓ (plane/t-ly.js), R2-LY-02 ✓ (plane/t-r2l.js), R3-LY-02 ✓ (plane/t-r3.js) | Board columns = workflow states; real drag sets the state. Round-2 bug 1 fixed: a card dropped on Cancelled stays in the Cancelled column (closed, not archived); Archive is a separate menu action (R3-LY-02). The list layout hides cancelled items with completed ones by default. |
| 36 | Layouts | Spreadsheet: inline-editable grid of work items | LY | Present | LY-03 ✓ (plane/t-ly.js), R2-LY-03 ✓ (plane/t-r2l.js) | Grid with State, Assignees, Estimate, Cycle, Module, Parent, Sub-items, Created, Updated; inline editors; Due cell now clickable (round-1 bug fixed); windowed rows. |
| 37 | Layouts | Calendar layout; drag to reschedule | LY | Present | LY-04 ✓ (plane/t-ly.js) | Project calendar view (month), real-mouse drag moves the due date. |
| 38 | Layouts | Gantt / timeline with dependencies | LY | Present | LY-05 ✓ (plane/t-ly.js) | Bars from start to due, drag and resize, blocking/precedes arrows, project bar. |
| 39 | Layouts | Display properties: choose which properties show in each layout | LY | Present | LY-06 ✓ (plane/t-ly.js), R2-LY-06 ✓ (plane/t-r2l.js) | Display menu on every project / cycle / module view: display properties for cards and list rows. |
| 40 | Layouts | Group by (state, priority, labels, assignees, cycle, module, created by…) | LY | Present | LY-07 ✓ (plane/t-ly.js), R2-LY-06 ✓ (plane/t-r2l.js), R2-LY-07 ✓ (plane/t-r2l.js) | State, state group, priority, labels, assignees, cycle, module, estimate, type, dates; dragging between cycle columns moves the item. Created-by is not offered (single user). |
| 41 | Layouts | Sub-group by (swimlanes) in kanban and list | LY | Present | LY-08 ✓ (plane/t-ly.js), R2-LY-06 ✓ (plane/t-r2l.js) | Swimlanes on boards (a drop sets both values) and nested groups in lists. |
| 42 | Layouts | Order by (manual, created, updated, start, due, priority) | LY | Present | LY-09 ✓ (plane/t-ly.js) | Sort menu with ascending/descending. |
| 43 | Layouts | Show / hide empty groups | LY | Present | LY-08 ✓ (plane/t-ly.js), R2-LY-06 ✓ (plane/t-r2l.js) | Show empty groups switch, saved with the view. |
| 44 | Layouts | Show / hide sub-work items toggle | LY | Present | LY-08 ✓ (plane/t-ly.js), R2-LY-06 ✓ (plane/t-r2l.js) | Show sub-work items switch, saved with the view. |
| 45 | Filters & views | Rich filters (state, priority, assignee, labels, dates, cycle, module, created by) with AND/OR | VW | Present | FV-01 ✓ (plane/t-misc.js), R2-FV-01 ✓ (plane/t-r2l.js) | Filters menu (state, state group, priority, assignees, my items, labels, cycle, module, estimate, date ranges): OR within a section, AND across; kept with the view after reload. Typed queries know state, cycle, module, estimate, type, assignee = me; unknown values are errors (round-1 bugs fixed). |
| 46 | Filters & views | Saved views in a project (layout + filters + display) | VW | Present | FV-02 ✓ (plane/t-misc.js) | Views per project (list, kanban, table, gantt, calendar, gallery, chart, form) with their own filter; kept after reload. |
| 47 | Filters & views | Workspace views across projects (All, Assigned, custom) | VW | Present | FV-02 ✓ (plane/t-misc.js), NV-05 ✓ (plane/t-an.js) | Saved filters span all projects with list/gantt/table/kanban; All and Assigned to me lists. |
| 48 | Filters & views | Publish a view as a public web page | VW | **Present** | FV-03 ✓ (plane/t-misc.js), R2-FV-03 ✓ (plane/t-r2p.js), R3-FV-03 ✓ (plane/t-r3.js), R10-FV-48 ✓ (plane/t-r10.js) | Share → view: layout table / list / kanban, visitor votes and comments (optional approve-first, moderation in the Share dialog), auto-update about 8 s after a change (R10-FV-48, stranger in a fresh browser). Needs your own sync server. Bugs 3–4: no confirmation for the visitor after posting; the chooser still says "read-only table". |
| 49 | Filters & views | Export work items (CSV, XLSX, JSON) | VW | Present | IG-04 ✓ (plane/t-ig.js), R2-IG-04 ✓ (plane/t-r2c.js), R3-IG-04 ✓ (plane/t-r3.js) | View CSV export, bulk CSV, full JSON backup, and now XLSX from a table view with its visible columns and filtered rows (workbook unzipped and checked, R3-IG-04). |
| 50 | Cycles | Create cycles with start/end dates; overlapping dates refused | CY | Present | CY-01 ✓ (plane/t-cy.js), R10-LZ-01 ✓ (plane/t-r10.js) | Scoped to one project or all projects; drafts without dates. |
| 51 | Cycles | Current, upcoming, completed (and draft) cycle lists | CY | Present | CY-01 ✓ (plane/t-cy.js) |  |
| 52 | Cycles | Add work items to a cycle | CY | Present | CY-01 ✓ (plane/t-cy.js) | From the item panel or quick add on the cycle page. |
| 53 | Cycles | Cycle progress by state group and estimate points | CY | Present | CY-02 ✓ (plane/t-cy.js) |  |
| 54 | Cycles | Burndown chart (ideal vs actual, count or points) | CY | Present | CY-02 ✓ (plane/t-cy.js) |  |
| 55 | Cycles | Transfer incomplete work items when a cycle ends | CY | Present | CY-03 ✓ (plane/t-cy.js) | Completed items stay; a snapshot is frozen. |
| 56 | Cycles | Automatic rollover / scheduling of unfinished work | CY | Present | CY-03 ✓ (plane/t-cy.js) | Global switch; moves to the next cycle by automation. |
| 57 | Cycles | Cycle analytics: breakdown by assignee, label and state | CY | Present | CY-02 ✓ (plane/t-cy.js), R2-CY-04 ✓ (plane/t-r2l.js) | Breakdown panel by assignee, label and state, by count or estimate points. |
| 58 | Cycles | Archive completed cycles | CY | Present | CY-03 ✓ (plane/t-cy.js) |  |
| 59 | Cycles | Cycle work items in every layout, with filters and display options | CY | Present | CY-04 ✓ (plane/t-cy.js), R2-CY-04 ✓ (plane/t-r2l.js) | Cycle page view tabs (list, board, table, Gantt, calendar) with Filters and Display menus. |
| 60 | Cycles | Status updates on cycles / projects (on track, at risk, off track) with a feed | K | Present | R2-GAP-01 ✓ (plane/t-r2s.js), R3-CY-60 ✓ (plane/t-r3.js) | Status updates on cycles and projects: On track / At risk / Off track with text, reactions and comments; the latest status shows on the cycle card and in a Home widget; project updates open from project settings (R3-CY-60). |
| 61 | Modules | Modules with status (backlog, planned, in progress, paused, completed, cancelled) | MD | Present | MD-01 ✓ (plane/t-cy.js) |  |
| 62 | Modules | Module lead and members | MD | Present | MD-02 ✓ (plane/t-cy.js), R2-MD-02 ✓ (plane/t-r2l.js) | Lead and members on each module; shown on the page; modules list filters by person. |
| 63 | Modules | Module start and target dates | MD | Present | MD-01 ✓ (plane/t-cy.js) |  |
| 64 | Modules | Module progress | MD | Present | MD-01 ✓ (plane/t-cy.js) |  |
| 65 | Modules | Module links | MD | Present | MD-01 ✓ (plane/t-cy.js) |  |
| 66 | Modules | Module layouts, analytics, archive | MD | Present | MD-02 ✓ (plane/t-cy.js), R2-MD-02 ✓ (plane/t-r2l.js) | Module pages get every layout, filters and the breakdown panel; archive as before. |
| 67 | Modules | A work item in several modules | MD | Present | MD-01 ✓ (plane/t-cy.js) |  |
| 68 | Epics & initiatives | Epics: large work items grouping sub-items across cycles, with progress | EP | Present | EP-01 ✓ (plane/t-cy.js), R2-EP-01 ✓ (plane/t-r2c.js), R10-LZ-01 ✓ (plane/t-r10.js) | Built-in Epic type; progress rolls up from sub-items at every level; Epics page with progress; its sidebar entry is now visible once a project uses states (R3-PS-03). |
| 69 | Epics & initiatives | Initiatives above projects with roll-up progress | EP | Present | EP-01 ✓ (plane/t-cy.js), R2-EP-02 ✓ (plane/t-r2c.js) | Initiatives with status, lead, dates, linked projects and epics; roll-up progress counts both. |
| 70 | Intake | Intake queue of incoming items awaiting triage | IN | Present | IN-01 ✓ (plane/t-in.js) | The Inbox, with an Intake section in the item panel. |
| 71 | Intake | Accept an intake item into the project | IN | Present | IN-02 ✓ (plane/t-in.js) | Set status/project in the panel or run Process inbox (step-by-step clarify). |
| 72 | Intake | Decline (moves to cancelled/declined) | IN | Present | IN-02 ✓ (plane/t-in.js) | Two-click confirm; archived and marked Declined. |
| 73 | Intake | Snooze an intake item until a date | IN | Present | IN-01 ✓ (plane/t-in.js) | Tomorrow / next week / date; snoozed items leave the queue and return on the date. |
| 74 | Intake | Mark as duplicate of an existing item | IN | Present | IN-02 ✓ (plane/t-in.js) | Search, link "duplicate of" and archive. |
| 75 | Intake | Public intake forms (no account needed) | IN | Present | IN-04 ✓ (plane/t-in.js), R2-IN-04 ✓ (plane/t-r2p.js), R3-IN-04 ✓ (plane/t-r3.js) | Share → form publishes a public form (no account; real server; strict CSP, honeypot, optional e-mail field). The answer now arrives as an intake (Inbox) item of that project, with the submitter's e-mail shown in the panel (R3-IN-04). Needs your own sync server. |
| 76 | Intake | Intake by e-mail (project address) | IN | Present | IN-03 ✓ (plane/t-in.js) | Sync server e-mail-in URL (Mailgun/Postmark/SendGrid/Cloudflare shapes) → Inbox item; Fwd:/Re: stripped. |
| 77 | Pages | Pages with a rich block editor (slash commands, headings, lists, code) | PG | Present | PG-01 ✓ (plane/t-pg.js), R10-CO-02 ✓ (plane/t-r10s.js) | Workspace / area pages. Bug 1: leaving the editor for another control (e.g. More) throws "linkify is not defined", so a hand-typed [[link]] is not turned into a chip on blur. |
| 78 | Pages | Nested pages | PG | Present | PG-02 ✓ (plane/t-pg.js) |  |
| 79 | Pages | Work items embedded or linked in pages (live) | PG | Present | PG-03 ✓ (plane/t-pg.js) | Linked project/filter views embedded live; edits show at once. |
| 80 | Pages | Page version history (view, compare, restore) | PG | Present | PG-04 ✓ (plane/t-pg.js), R2-PG-78 ✓ (plane/t-r2p.js) | Automatic versions while typing (IndexedDB, survives reload), list with time and device, block diff, restore as a new version. |
| 81 | Pages | Lock a page (read-only) | PG | Present | PG-04 ✓ (plane/t-pg.js) |  |
| 82 | Pages | Publish a page to the web | PG | **Partial** | PG-04 ✓ (plane/t-pg.js), R2-PG-80 ✗ (plane/t-r2p.js) | Publishing itself works (PG-04 and every check of R2-PG-80), but the normal edit → More → Share flow throws a page error (bug 1), which fails the test under the rubric. |
| 83 | Pages | Favourite, archive / trash and restore pages | PG | Present | PG-02 ✓ (plane/t-pg.js) | Favourite; trash with sub-pages and restore. Public/private access is multi-user. |
| 84 | Pages | Export a page (Markdown / PDF) | PG | Present | PG-05 ✓ (plane/t-pg.js) | Markdown, ZIP with sub-pages, PDF, print. |
| 85 | Pages | Inline comments on page text (threads, replies, resolve) | K | Present | R2-PG-89 ✓ (plane/t-r2s.js) | Select text → Comment; thread keeps the quote, mentions, replies, resolve. |
| 86 | Pages | Page outline (table of contents of headings) | K | Present | R2-PG-90 ✓ (plane/t-r2s.js) | [[toc]] block lists the headings. |
| 87 | Pages | Pages that belong to a project (project pages) | PG | Present | R2-PS-91 ✓ (plane/t-r2s.js), R3-PS-91 ✓ (plane/t-r3.js) | Project settings → "New page in this project" (page gets the projectId), "Pages (n)" opens the project's page list, the project header lists its pages, and a page's More → Move to project… moves it to another project or the workspace (R3-PS-91). |
| 88 | Analytics | Workspace analytics overview (totals by state group) | AN | Present | AN-01 ✓ (plane/t-an.js), R10-LZ-01 ✓ (plane/t-r10.js) |  |
| 89 | Analytics | Custom analytics: measure × dimension × segment | AN | Present | AN-02 ✓ (plane/t-an.js), R2-AN-02 ✓ (plane/t-r2c.js) | X axis × segment (stacked bars) × count or estimate points, project scope; table values checked. |
| 90 | Analytics | Project-level analytics | AN | Present | AN-01 ✓ (plane/t-an.js) | Project scope selector. |
| 91 | Analytics | Dashboards with configurable widgets | AN | **Present** | AN-03 ✓ (plane/t-an.js), R2-AN-03 ✓ (plane/t-r2c.js), R3-AN-03 ✓ (plane/t-r3.js), R10-AN-91 ✓ (plane/t-r10.js) | Named dashboards on a 4-column grid with Home widgets and bound charts (bar, pie, number; axis state / priority / assignee / label / project); resize and move; kept after reload (R10-AN-91). No line or table chart widget. |
| 92 | Analytics | Home page (widgets: quick links, recents, stickies, your work) | NV | Present | AN-03 ✓ (plane/t-an.js), R2-AN-03 ✓ (plane/t-r2c.js), R3-AN-03 ✓ (plane/t-r3.js) | Home widgets: assigned to me, created by me, recent, stickies, cycle progress, your work, status updates, and now quick links (add, edit in a dialog, reorder, delete, open in a new tab, kept after reload; R3-AN-03). |
| 93 | Analytics | Export analytics to CSV | AN | Present | AN-02 ✓ (plane/t-an.js), R2-AN-02 ✓ (plane/t-r2c.js) | CSV and XLSX export of the analytics table (XLSX unzipped and checked). |
| 94 | Navigation | Command palette with contextual actions (Power K) | NV | Present | NV-01 ✓ (plane/t-an.js) | Ctrl+K: contextual, commands, navigate, create, tasks. |
| 95 | Navigation | Keyboard shortcuts and a shortcut list | NV | Present | NV-02 ✓ (plane/t-an.js), R2-NV-02 ✓ (plane/t-r2w.js) | ? and Ctrl+/ open the list; the Plane keyboard preset adds S / P / A property keys on the highlighted item. |
| 96 | Navigation | Search across work items, projects, cycles, modules, pages | NV | Present | NV-03 ✓ (plane/t-an.js) |  |
| 97 | Navigation | Stickies (quick notes) | NV | Present | NV-04 ✓ (plane/t-an.js) | Colours, search, reorder. |
| 98 | Navigation | Activity feed across projects | NV | Present | NV-05 ✓ (plane/t-an.js) |  |
| 99 | Navigation | Your Work: assigned / created / subscribed items and stats | NV | **Present** | NV-05 ✓ (plane/t-an.js), R2-AN-03 ✓ (plane/t-r2c.js), R10-NV-99 ✓ (plane/t-r10.js) | Your work page: counts and tabs Assigned / Created / Subscribed / Recent activity (R10-NV-99). No priority or state charts and no profile pages of other members. |
| 100 | Navigation | Recents | NV | Present | NV-05 ✓ (plane/t-an.js) | Recent section in the sidebar. |
| 101 | Navigation | Favourites in the sidebar | NV | Present | NV-05 ✓ (plane/t-an.js), PS-02 ✓ (plane/t-ps.js) | Projects (first in the sidebar), pages and saved filters. |
| 102 | Project settings | Create projects (name, identifier, description); projects list | PS | Present | PS-01 ✓ (plane/t-ps.js) |  |
| 103 | Project settings | Manage states (add, rename, colour, reorder, default, delete with reassignment) | PS | Present | WI-04 ✓ (plane/t-wi.js) |  |
| 104 | Project settings | Manage labels | PS | Present | WI-07 ✓ (plane/t-wi.js) | Global (Contexts & Tags page), not per project. |
| 105 | Project settings | Set up estimates | PS | Present | WI-09 ✓ (plane/t-wi.js) |  |
| 106 | Project settings | Turn features on/off per project (cycles, modules, pages, intake…) | PS | Present | PS-03 ✓ (plane/t-ps.js), R2-PS-03 ✓ (plane/t-r2c.js), R3-PS-03 ✓ (plane/t-r3.js) | Project settings switches for cycles, modules, intake and pages. Round-2 bug 5 fixed: with Modules or Cycles switched off, the project's modules and cycles are hidden on the global pages too (R3-PS-03). |
| 107 | Project settings | Project templates | PS | Present | PS-04 ✓ (plane/t-ps.js) | Save as template; new project from the Templates page. |
| 108 | Project settings | Archives (archived items, cycles, modules, projects) with restore | PS | Present | WI-17 ✓ (plane/t-wi.js) | History → Archived, cycle/module archives, Completed projects. |
| 109 | Project settings | Automation: auto-archive closed items after N months | PS | Present | PS-05 ✓ (plane/t-ps.js) |  |
| 110 | Project settings | Automation: auto-close stale open items after N months | PS | Present | PS-05 ✓ (plane/t-ps.js) | Skips items in a current cycle or an active module. |
| 111 | Integrations | GitHub: issue sync and pull-request links / state automation | IG | Present | IG-01 ✓ (plane/t-ig.js), R2-IG-01 ✓ (plane/t-r2c.js), R3-IG-01 ✓ (plane/t-r3.js) | Pull requests naming MOB-1 (title, body or branch) are linked and their state moves the item to the mapped state. Now automatic: checked every 15 minutes while the app is open (pages past 100: 105 PRs read), the last check and its error ("GitHub answered 401") shown in project settings (R3-IG-01, page clock advanced, faked GitHub API through a real fetch). Polling, not a webhook. |
| 112 | Integrations | GitLab: issue sync and merge-request automation | IG | Present | IG-01 ✓ (plane/t-ig.js), R2-IG-01 ✓ (plane/t-r2c.js), R3-IG-01 ✓ (plane/t-r3.js) | Merge requests linked the same way (branch name), merged → Done, by the same automatic 15-minute check (R3-IG-01). |
| 113 | Integrations | Slack: create work items from messages, notifications | IG | Partial | AP-02 ✓ (plane/t-ig.js), R2-AP-03 ✓ (plane/t-r2c.js) | Daily digest (real server) now lists current cycles and subscribed items updated in the last day; incoming webhook creates items. No Slack app: no message actions, slash command or unfurls. |
| 114 | Integrations | Jira importer (projects, issues, states, users) | IG | Present | IG-02 ✓ (plane/t-ig.js), R2-IG-02 ✓ (plane/t-r2c.js) | Jira CSV / JSON import with status, priority, label and user mapping steps; parents become sub-items; "Won't Do" → cancelled. Comments and attachments are not imported. |
| 115 | Integrations | Linear importer | IG | Present | IG-02 ✓ (plane/t-ig.js), R2-IG-02 ✓ (plane/t-r2c.js) | Linear CSV / JSON team export through the same mapping (states, labels, parents, done / cancelled). The Estimate column is not imported. |
| 116 | Integrations | Asana importer | IG | Present | IG-03 ✓ (plane/t-ig.js), R2-IG-03 ✓ (plane/t-r2c.js) | Asana JSON through the mapping steps (project, due, assignee, tags, completed, subtasks); the CSV wizard now maps Name, Assignee and Completed At (round-1 bug fixed). |
| 117 | Integrations | CSV import with column mapping | IG | Present | IG-03 ✓ (plane/t-ig.js) | Wizard with mapping, date order and preview; fields: title, description, dates, priority, labels, project, reminder, done. |
| 118 | API & webhooks | REST API with personal API tokens | API | Present | AP-01 ✓ (plane/t-ig.js) | Sync server /v1 API, named tokens with read/write scopes, ETag/If-Match. |
| 119 | API & webhooks | Outgoing webhooks on work-item events | API | Present | AP-02 ✓ (plane/t-ig.js) | Created/completed/updated/deleted, HMAC-signed, retries; SSRF-guarded targets. |
| 120 | API & webhooks | MCP server so AI assistants can read and create work items | K | Present | R2-AP-04 ✓ (plane/t-r2s.js) | Sync server /mcp/<secret> (Streamable HTTP): get / put data, capture, search; an MCP client created and found an item. No per-field update tool. |
| 121 | Collaboration | Project members and project roles | CO | Partial | PS-06 ✓ (plane/t-ps.js), R2-CO-02 ✓ (plane/t-r2s.js), R3-CO-01 ✓ (plane/t-r3s.js), R10-CO-01 ✓ (plane/t-r10s.js) | Unchanged: "Share this project…" copies a personal project with its items into a space whose members get their space roles (R10-CO-01); a project created in a space is shared with all members. No per-project member list or project roles inside one space. |
| 122 | Collaboration | Workspace members and invitations | CO | Present | R2-CO-02 ✓ (plane/t-r2s.js), R3-CO-01 ✓ (plane/t-r3s.js), R10-CO-01 ✓ (plane/t-r10s.js) | Settings → Sync → Shared spaces (Labs): create a space, invite by link (role, expiry, uses, join at once or after approval, Copy), join screen with name and host shown first, "Let in" for pending members, Members table, remove (second click), leave, transfer, audit log; three browsers on a real server (R3-CO-01). Invitations are links, not e-mails. |
| 123 | Collaboration | Roles and permissions (admin, member, guest) | CO | **Present** | R2-CO-02 ✓ (plane/t-r2s.js), R3-CO-01 ✓ (plane/t-r3s.js), R10-CO-01 ✓ (plane/t-r10s.js) | Owner / admin / editor / commenter / viewer, enforced on the device and the server; editors cannot publish space content; commenters comment with mouse and keyboard (R10-CO-01). No guest role with per-project access. |
| 124 | Collaboration | Real-time collaborative editing | CO | **Present** | CO-01 ✓ (plane/t-ig.js), R3-CO-01 ✓ (plane/t-r3s.js), R3-CO-02 ✓ (plane/t-r3s.js), R10-CO-02 ✓ (plane/t-r10s.js) | Live channel (SSE): presence avatars, remote carets and selections, open editors take remote edits, same-paragraph live merge (R10-CO-02). Bug 2: once, two people typing at the very same position interleaved their letters and one letter was lost (not reproduced in two reruns). Offline edits of one paragraph are still last-writer-wins. |
| 125 | Collaboration | Several workspaces, switch between them | CO | Present | R3-CO-01 ✓ (plane/t-r3s.js), WS-01 ✓ (plane/t-misc.js), R10-CO-01 ✓ (plane/t-r10s.js) | Workspaces with a switcher; a joined shared space appears there as a workspace of its own (R3-CO-01). |
| 126 | AI | AI chat that answers from workspace data (Ask mode) | AI | Present | AI-01 ✓ (plane/t-misc.js) | Host model (claude.ai) or own key; cites items. |
| 127 | AI | AI writing help in the editor | AI | Present | AI-01 ✓ (plane/t-misc.js) | Continue, improve, summarise, translate, Ask AI. |
| 128 | AI | AI that creates or changes work items (Build mode) | AI | **Present** | AI-02 ✓ (plane/t-misc.js), R10-AI-128 ✓ (plane/t-r10.js) | AI chat "Make changes (review first)": create / update / complete items, projects and pages after review; Undo (R10-AI-128, host model mocked). Bug 5: the change format only takes priority 0–3, so "make it Urgent" is dropped silently. |
| 129 | Appearance | Light, dark and system themes | TH | Present | TH-01 ✓ (plane/t-misc.js) |  |
| 130 | Appearance | Custom theme colours | TH | Present | R2-TH-01 ✓ (plane/t-r2c.js), TH-01 ✓ (plane/t-misc.js) | Accent colours, palettes, theme JSON; Plane-style look preset in Settings → Appearance (light and dark). |
| 131 | Appearance | Usable at phone width (responsive web / mobile apps) | TH | Present | R2-TH-01 ✓ (plane/t-r2c.js), TH-02 ✓ (plane/t-misc.js) | Every Plane-style page (project, cycle, Home, Epics, Notifications, Drafts, Analytics) fits 400 px in light and dark with the Plane look. |
| 132 | Appearance | Interface languages | TH | Present | TH-03 ✓ (plane/t-misc.js) | 30 languages. |

## Changed vs previous report (round 3)

| # | Feature | Round 3 | Round 10 | Reason |
|---|---|---|---|---|
| 48 | Publish a view as a public web page | Partial | **Present** | R10-FV-48: kanban (or list / table) public layout grouped by workflow state; a stranger votes and comments with no account; "approve first" holds the comment until the owner clicks Show in the Share dialog; the text is escaped; a rename in the app reached the public page by itself (auto-update fixed). |
| 82 | Publish a page to the web | Present | **Partial** | R2-PG-80 now fails on a page error: after typing in the page, clicking More → Share throws "linkify is not defined" (bug 1). Every publishing check in it passed (public link, no token, only this page, strict CSP, auto-update, unpublish → 404). |
| 91 | Dashboards with configurable widgets | Partial | **Present** | R10-AN-91: sidebar → Dashboards; several named dashboards, a grid of widgets (assigned, created, cycles, recent, stickies, your work, quick links, a chart bound to a project or saved filter with bar / pie / number, status updates), resize, kept after reload. |
| 99 | Your Work: assigned / created / subscribed items and stats | Partial | **Present** | R10-NV-99: sidebar → Your work: my name, counts (assigned, created, subscribed, overdue, done in 30 days, by state group) and Assigned / Created / Subscribed / Recent activity tabs. |
| 123 | Roles and permissions (admin, member, guest) | Partial | **Present** | R10-CO-01: round-3 bugs 1 and 4 are fixed: an editor gets no Share control on the space view, the device refuses the publish ("Only admins of Mobile team can publish its items.") and nothing lands under his personal account; a commenter clicks into the comment box with the mouse and posts; a commenter's edit is put back; roles admin / editor / commenter / viewer in the members table. |
| 124 | Real-time collaborative editing | Partial | **Present** | R10-CO-02: live channel; Bob's avatar and caret show on Alice's page; his typing appears in her open editor by itself and her next keystroke keeps it (round-3 bug 2 fixed); two people typing in the same paragraph at the same time keep both texts (character-level merge). |
| 128 | AI that creates or changes work items (Build mode) | Partial | **Present** | R10-AI-128: AI chat → "Make changes": the model's changes are a review list (unknown ids left out and counted), nothing is written before Apply, Apply creates and changes items, Undo puts everything back. |

Status unchanged but evidence or note rewritten: 33 (R10-WI-33 replaces the retired R3-WI-33), 77 (bug 1), 121 (project sharing into a space re-tested), 20 / 50 / 68 / 88 (first use without Lazy.loadAll, R10-LZ-01). No row went from Present to Missing.

## Bugs (round 10)

| # | Severity | Bug | Steps | Expected | Actual | Rows |
|---|---|---|---|---|---|---|
| 1 | Medium | Leaving a page editor throws `ReferenceError: linkify is not defined` | Open a page, type a line, click any control outside the text (e.g. More → Share and publish). Test R2-PG-80 (plane/t-r2p.js), stack `js/notes/templates-and-daily-ui.js` focusout handler, which calls `linkify` although only `linkifyDoc` is taken from W11N. | No error; a hand-typed `[[Page]]` becomes a link chip when the editor loses focus | Uncaught page error on every such blur; the chip is not made until the page is re-rendered | 77, 82 |
| 2 | Medium (intermittent) | Live merge interleaved two people's letters and lost one | Shared space, live channel on, Alice and Bob both put the caret at the end of the same paragraph right after an earlier edit and type " alpha" / " beta" at the same moment (first run of R10-CO-02). | "Middle line alpha beta" (or beta alpha) | "Middle line a betlpha" on both devices (one "a" lost). Not reproduced in two reruns, including a run without the 7 s pause | 124 |
| 3 | Low | A visitor gets no feedback after posting a comment on a public view with "approve first" | Publish a view with comments and approve-first on; as a stranger, open the link, post a comment (R10-FV-48 note). | "Thanks, your comment waits for approval" | The page reloads showing "0 comments" and no message | 48 |
| 4 | Low | The share chooser calls a view "This view as a read-only table" | Project → Share. | A label that fits list / kanban layouts and visitor votes and comments | Says read-only table although the next screen offers layouts and visitor input | 48 |
| 5 | Low | AI "Make changes" cannot set Urgent | AI chat → Make changes, ask to make an item Urgent (R10-AI-128 first run). | The change is proposed | The op format allows priority 0–3; priority 4 is dropped and counted as an unknown item | 128 |

Round-3 bugs re-tested: 1 (editor publishes space content) fixed — R10-CO-01; 2 (open editor overwrites merged text) fixed — R10-CO-02, R3-CO-02; 3 (published views never update) fixed — R10-FV-48; 4 (commenter cannot click the comment box) fixed — R10-CO-01; 5 (contradictory toast on a refused move) fixed — R10-CO-01 (one notice "Items can't move into or out of a shared space. Copy them instead."); 6 (new members as raw ids) fixed — R10-CO-01 (name shown within 0.6 s); 7 (follow e-mails include own changes) fixed — R10-WI-33; 8 (documentation) fixed: the builders' notes are now appendices.

## PWA column

No Plane row is scored N/A (web) or Native. The PWA build was built and tested (R10-PWA-01 in anytype/t-r10.js: `node scripts/build-web.js pwa` → dist/web-pwa served over http://127.0.0.1; installable manifest, service worker controls the page, offline reload keeps the data). Rows that a PWA could strengthen: 33 / 20 (Web Push notifications with actions, already in the app), 113 Slack (no — needs a Slack app), 131 phone use (yes: installable, standalone).

## Prioritised gap list (round 10)

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first. Clean-room hints from Plane's documented behaviour only.

| Pri | Gap (rows) | Size | Build hint |
|---|---|---|---|
| 1 | Fix the `linkify` ReferenceError on editor blur (77, 82; bug 1) | S | In the focusout handler of js/notes/templates-and-daily-ui.js take `linkify` from W11N like `linkifyDoc`, and add a smoke test that types, clicks More and expects no page error. |
| 2 | Per-project members and roles inside one shared workspace (121) | L | Project settings → Members: pick members of the space with a project role (admin, member, viewer); the project's records sync only to them; non-members don't see it. Needs per-record access lists on the server. |
| 3 | Robust same-position live typing (124; bug 2) | M | Give each character op a stable tiebreak (site id + counter) and order concurrent inserts at one position as whole runs, so two words never interleave; add a stress test with both carets at one spot. |
| 4 | Slack app (113) | L | Message action "Create work item", a slash command, link unfurls and per-project channel notifications, through a Slack app installed against the user's sync server. |
| 5 | Visitor feedback on public views (48; bugs 3, 4) | S | After a vote or comment, show "Thanks — your comment waits for approval" on the returned page; rename the chooser entry "This view as a public page". |
| 6 | AI build: full priority scale (128; bug 5) | S | Accept the app's priority range (0–4 with the Plane style) in the change format and map words like "urgent". |
| 7 | Your work charts and member profiles (99) | S | Add priority and state distribution bars and a 12-week completed chart; in a space, open the same page for any member. |
| 8 | Dashboard widget types (91) | S | Add line (trend over time) and table widgets bound to a saved filter. |
| 9 | Guest role (123) | M | A guest sees only the projects or items shared with them, can comment and create intake items. |
| 10 | Offline edits of one paragraph (124) | L | Keep a persistent per-block sequence CRDT (plan step S10) so offline concurrent edits merge instead of last-writer-wins. |

