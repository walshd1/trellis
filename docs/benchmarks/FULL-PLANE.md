# Full benchmark: Trellis vs Plane (first audit)

- **Tool:** Plane (plane.so, github.com/makeplane/plane), open-source project management: work items, cycles, modules, pages, views, intake and analytics. AGPL-3.0. Only behaviour was used; no code was read or copied.
- **Source basis:** docs (via search-index excerpts) + product knowledge.
  - Read: excerpts of docs.plane.so (core concepts for work items, properties, layouts, display options, views, cycles, intake, intake email and forms, pages, nested pages, analytics, dashboards, Power K, keyboard shortcuts, work-item types, relations, importers, Pi Chat), plane.so changelog entries (Home, Stickies, recurring items, nested pages, page version diff, Power K 2.0) and developers.plane.so (relations, intake, custom properties, transfer endpoint). Every row's Source column names its basis.
  - Not read: this sandbox's network refused direct fetches of docs.plane.so, plane.so and mintlify mirrors (DNS / proxy 403), and attaching makeplane/docs was denied. Rows for module lead/members and project feature switches therefore rest partly on product knowledge.
- **Date:** 2026-11-20. **Trellis commit:** `0f54323` ("Tested: red team round 6 fixes"), frozen copy at `fullbench/plane/trellis/` (node_modules symlinked). Nothing in /home/user/trellis was written.
- **Previous reports:** there was no Plane audit before this one. Builder statements that mention Plane were treated as unverified and checked:
  - the ui-plane.js header (states, estimates, cycles, modules, stale automations, analytics, palette, stickies, extra relations, copy to project, intake actions);
  - README ("planning from Plane");
  - BENCH-CLOSED / PARITY-REPORT palette rows.
- **How the tests ran:**
  - Playwright Chromium, en-US, 1280×860; also 400×860 in light and dark.
  - Real mouse and keyboard for the main action of every test: drags on the kanban, calendar and Gantt, in-cell grid editing, palette, shortcuts, file inputs.
  - Clock pinned to 2026-11-16 10:00. Any page error fails a test.
  - Real `server/src/server.js` processes for e-mail intake, API tokens, REST, webhooks, the Slack digest, incoming webhooks and two-device sync. Webhook targets were allowed on 127.0.0.1 with `TRELLIS_SYNC_HOOK_ALLOW_HOSTS`.
  - The issue-source code for GitHub, GitLab, Jira and Linear ran in Node (`ig-node.js`) against a fake HTTP layer that answers with API-shaped JSON. The real services cannot be reached here.
  - The host AI was mocked with `window.claude.use('sample')`.
- **Runner:**
  - `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` → `results.json` (test id → rows, pass/fail, message).
  - `python3 gen.py` builds the tables and fails if any Present row lacks a passing test.
  - Files: `t-wi.js` (work items), `t-ly.js` (layouts), `t-cy.js` (cycles, modules, epics), `t-in.js` (intake), `t-pg.js` (pages), `t-an.js` (analytics, navigation), `t-ps.js` (project settings), `t-ig.js` (integrations, API, sync), `t-misc.js` (properties, filters/views, AI, appearance, workspaces). Helpers: `lib.js`, `server-lib.js`, `ig-node.js`, `ai-host.js`.

> **Follow-up (Plane gap pass, branch on `feat/sync-and-native`):** rows marked **Present (fixed)** or **Partial (improved)**
> were built in this pass; their evidence names the new tests (PLA-xx in `app/test/plane-a.smoke.js`, PLB-xx in
> `app/test/plane-b.smoke.js`, `plane-home.test.js`, `plane-import.test.js`, `parse.test.js`, `importers.test.js`,
> `crdt-fields.test.js` and the server's `wave10-int.test.js`). The four bugs under "Bugs found" are fixed (PLA-01..03,
> PLB-02, PLB-04). Rows 47, 73, 78, 80, 115–118 (publishing, page versions, members / roles, real-time editing) are left
> for the combined wave with the AFFiNE and Anytype gaps. The auditor's own runner (`run.js`) on the new tree: 76 of 79
> pass; the three that fail (WI-16, CY-04, MD-02) assert gaps that are now closed (no subscribe control, a fixed cycle
> list, no module lead / members). The statuses above are this pass's own scoring, not the auditor's.

## Score

| Status | Count |
|---|---|
| Present | 112 |
| Partial | 8 |
| Missing | 6 |
| Different by design | 0 |
| N/A (web) | 0 |
| Native — not testable here | 0 |
| **Total rows** | **126** |
| **Coverage** = Present ÷ (all − N/A − Native) | 112 ÷ 126 = **88.9%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (112 + 0.5 × 8) ÷ 126 = **92.1%** |

Before this pass (audit at `0f54323`): Present 82, Partial 31, Missing 13 — coverage 65.1%, incl. partial 77.4%.

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Work items | 32 | 32 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Layouts | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Filters & views | 5 | 3 | 1 | 1 | 0 | 0 | 0 | 60% | 70% |
| Cycles | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Modules | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Epics & initiatives | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Intake | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 86% | 93% |
| Pages | 8 | 6 | 0 | 2 | 0 | 0 | 0 | 75% | 75% |
| Analytics | 6 | 4 | 2 | 0 | 0 | 0 | 0 | 67% | 83% |
| Navigation | 8 | 7 | 1 | 0 | 0 | 0 | 0 | 88% | 94% |
| Project settings | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Integrations | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 86% | 93% |
| API & webhooks | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Collaboration | 5 | 1 | 1 | 3 | 0 | 0 | 0 | 20% | 30% |
| AI | 3 | 2 | 1 | 0 | 0 | 0 | 0 | 67% | 83% |
| Appearance | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |

## Full table

Test outcome: ✓ passed, ✗ failed. Every Present row's tests passed (checked by gen.py). Source keys are listed under "Sources".

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Work items | Create a work item with a title from anywhere in a project (quick create) | WI | **Present** | WI-01 ✓ (t-wi.js) | Quick add in the project; quick-add syntax (dates, labels, priority) works too. |
| 2 | Work items | Rich-text description (bold, lists, code, images) | WI | **Present** | WI-02 ✓ (t-wi.js) | Rich-text mode of the notes editor (Markdown underneath); headings, lists, code blocks, images. |
| 3 | Work items | Project identifier and sequence IDs (WEB-12) shown on items | WI | **Present** | WI-03 ✓ (t-wi.js) | Identifier set in Edit project (upper-cased, unique); cards and the table # column show KIT-n. |
| 4 | Work items | Workflow states per project, grouped Backlog / Unstarted / Started / Completed / Cancelled | WI | **Present** | WI-04 ✓ (t-wi.js) | Project settings → Use workflow states; state picker in the item panel; state chip on rows. States are opt-in per project (off by default). |
| 5 | Work items | Priority: Urgent, High, Medium, Low, None | WI | **Present** | WI-05 ✓ (t-wi.js) | Exactly these five with the Mindwtr priority style; the default style shows P1–P4. |
| 6 | Work items | Several assignees per item, picked from members | WI | **Present (fixed)** | PLB-60 (plane-b), PLB-60 (crdt-fields.test) | task.assignees: a set that syncs per name; the legacy assignee field keeps the first person for older clients. Names come from People (no accounts: single-user). |
| 7 | Work items | Labels (several per item, coloured) | WI | **Present** | WI-07 ✓ (t-wi.js) | Tags = labels; colours; managed on Contexts & Tags. |
| 8 | Work items | Start date and due date | WI | **Present** | WI-08 ✓ (t-wi.js) |  |
| 9 | Work items | Estimates per project: points, categories (S/M/L) or time | WI | **Present** | WI-09 ✓ (t-wi.js) | Three systems with templates and validation; the item picker uses the project's values. |
| 10 | Work items | Parent and sub-work items, nested in lists | WI | **Present** | WI-10 ✓ (t-wi.js) | "Subtask" relation; children listed indented under the parent. |
| 11 | Work items | Relations: blocking / blocked by | REL | **Present** | WI-11 ✓ (t-wi.js) | Inverse stored on the other item; Gantt draws blocking arrows. |
| 12 | Work items | Relations: relates to, duplicate of | REL | **Present** | WI-11 ✓ (t-wi.js) | Plus precedes/follows, starts/finishes before/after, implements, copied from/to. |
| 13 | Work items | Attachments on a work item | WI | **Present** | WI-12 ✓ (t-wi.js) |  |
| 14 | Work items | Links (URL with title) on a work item | WI | **Present** | WI-12 ✓ (t-wi.js) |  |
| 15 | Work items | Comments: rich text, edit and delete | WI | **Present (fixed)** | PLB-61 (plane-b) | Markdown rendering, edit in place with an edited marker, delete. |
| 16 | Work items | Emoji reactions on work items and on comments | WI | **Present (fixed)** | PLB-61 (plane-b) | Reactions on the item itself (panel) and on comments. |
| 17 | Work items | @mention people in comments and descriptions | WI | **Present** | WI-14 ✓ (t-wi.js) | Picker on @, mentions recorded on the comment and listed in Mentions. Nobody else is notified (single user). |
| 18 | Work items | Activity history of field changes on the item | WI | **Present** | WI-15 ✓ (t-wi.js) | Activity (n) section with Updates/Status filter chips; automation changes are attributed. |
| 19 | Work items | Subscribe / unsubscribe to a work item | WI | **Present (fixed)** | PLB-62 (plane-b) | Subscribe button; items you create or are assigned to are subscribed. |
| 20 | Work items | Notification inbox (updates on subscribed items, unread, archive, snooze) | WI | **Present (fixed)** | PLB-62 (plane-b) | Notifications inbox: changes to subscribed items from this device or by sync, unread / all / snoozed / archived, mark all read. Kept per device. |
| 21 | Work items | Archive a work item and restore it | WI | **Present** | WI-17 ✓ (t-wi.js) | Item menu → Archive; History → Archived → Restore. Plane only archives completed/cancelled items; Trellis archives any. |
| 22 | Work items | Delete a work item | WI | **Present** | WI-18 ✓ (t-wi.js) | Goes to Trash (restorable), unlike Plane's permanent delete. |
| 23 | Work items | Make a copy of a work item (same or other project) | WI | **Present** | WI-19 ✓ (t-wi.js) | Duplicate, and Copy to another project (dates cleared, "copied from" relation). |
| 24 | Work items | Move a work item to another project | WI | **Present** | WI-19 ✓ (t-wi.js) | Palette "Move to project", project picker, bulk Move to. |
| 25 | Work items | Copy work-item link / ID | WI | **Present** | WI-19 ✓ (t-wi.js) | Palette "Copy task ID" (KEY-n when the project has an identifier) and Copy link in the item menu. |
| 26 | Work items | Drafts: unfinished create dialogs saved as drafts, Drafts list | CL | **Present (fixed)** | PLB-63 (plane-b) | Save as draft beside quick add; Drafts page edits, publishes into a project or deletes (synced). |
| 27 | Work items | Bulk operations on selected items (state, priority, assignee, labels, dates, cycle, module, archive, delete) | WI | **Present (fixed)** | PLA-31 (plane-a) | Bulk bar: state / state group, priority, assignees, labels, dates, cycle, module, estimate, parent, archive, delete (one Store batch). |
| 28 | Work items | Work-item types (Bug, Story, Epic…) each with its own custom properties | TY | **Present (fixed)** | PLB-70 (plane-b) | Per-project types with an icon and their own subset of the project properties; type column, group-by and filter. No mandatory-field flag. |
| 29 | Work items | Recurring work items | CL | **Present** | WX-02 ✓ (t-misc.js) | Natural-language recurrence; completing creates the next occurrence. |
| 30 | Work items | Work-item templates | CL | **Present** | WX-02 ✓ (t-misc.js) | Save as template from the item; Templates page. |
| 31 | Work items | Time tracking: log time on an item, worklog totals | WI | **Present** | WX-03 ✓ (t-misc.js) | Timer on the row/panel, worklog page, Jira worklog upload. |
| 32 | Work items | Peek overview beside the list, and open as full page | LY | **Present** | LY-01 ✓ (t-ly.js) | Side panel (also popup / in-row modes) and "Open as full page". |
| 33 | Layouts | List layout | LY | **Present** | LY-01 ✓ (t-ly.js) |  |
| 34 | Layouts | Kanban layout grouped by state; drag a card to change the state | LY | **Present (fixed)** | PLA-10, PLA-40 (plane-a) | Default group-by is State when the project uses states; one column per state; dragging sets the state. |
| 35 | Layouts | Spreadsheet: inline-editable grid of work items | LY | **Present (fixed)** | PLA-01, PLA-30, PLA-31, PLA-32 (plane-a); LY-03 | State, assignees, estimate points, cycle, modules, parent, sub-items, created and updated columns, inline editing, selection and bulk edit, windowed at 2,000 rows (perf view.planeSheetMs). The Due-cell bug is fixed. |
| 36 | Layouts | Calendar layout; drag to reschedule | LY | **Present** | LY-04 ✓ (t-ly.js) | Project calendar view (month), real-mouse drag moves the due date. |
| 37 | Layouts | Gantt / timeline with dependencies | LY | **Present** | LY-05 ✓ (t-ly.js) | Bars from start to due, drag and resize, blocking/precedes arrows, project bar. |
| 38 | Layouts | Display properties: choose which properties show in each layout | LY | **Present (fixed)** | PLA-11 (plane-a) | Display menu on every view: display properties for cards and list rows. |
| 39 | Layouts | Group by (state, priority, labels, assignees, cycle, module, created by…) | LY | **Present (fixed)** | PLA-10, PLA-11 (plane-a) | State, state group, priority, labels, assignees, cycle, module, estimate, due and more. Created-by is not offered (single user). |
| 40 | Layouts | Sub-group by (swimlanes) in kanban and list | LY | **Present (fixed)** | PLA-11 (plane-a) | Swimlanes on boards and nested groups in lists; a card dropped in a cell takes both values. |
| 41 | Layouts | Order by (manual, created, updated, start, due, priority) | LY | **Present** | LY-09 ✓ (t-ly.js) | Sort menu with ascending/descending. |
| 42 | Layouts | Show / hide empty groups | LY | **Present (fixed)** | PLA-11 (plane-a) | Show empty groups switch per view. |
| 43 | Layouts | Show / hide sub-work items toggle | LY | **Present (fixed)** | PLA-11 (plane-a) | Show sub-work items switch per view. |
| 44 | Filters & views | Rich filters (state, priority, assignee, labels, dates, cycle, module, created by) with AND/OR | VW | **Present (fixed)** | PLA-02, PLA-20 (plane-a); PLB-02, PLB-3x (parse.test) | Filters menu (state, state group, priority, assignees, my items, labels, cycle, module, estimate, created / updated / start / due ranges) in every layout and saved per view; query fields state, stateGroup, cycle, module, estimate, type, assignee = me. Unknown fields are errors; new saved filters leave out empty values. |
| 45 | Filters & views | Saved views in a project (layout + filters + display) | VW | **Present** | FV-02 ✓ (t-misc.js) | Views per project (list, kanban, table, gantt, calendar, gallery, chart, form) with their own filter; kept after reload. |
| 46 | Filters & views | Workspace views across projects (All, Assigned, custom) | VW | **Present** | FV-02 ✓ (t-misc.js), NV-05 ✓ (t-an.js) | Saved filters span all projects with list/gantt/table/kanban; All and Assigned to me lists. |
| 47 | Filters & views | Publish a view as a public web page | VW | **Missing** | FV-03 ✓ (t-misc.js) | No public links for views. Out of scope for this pass (combined wave with AFFiNE / Anytype). |
| 48 | Filters & views | Export work items (CSV, XLSX, JSON) | VW | **Partial (improved)** | IG-04; PLB-82 (plane-b) | XLSX export of analytics tables (PLB-82); views still export CSV and the full backup JSON. |
| 49 | Cycles | Create cycles with start/end dates; overlapping dates refused | CY | **Present** | CY-01 ✓ (t-cy.js) | Scoped to one project or all projects; drafts without dates. |
| 50 | Cycles | Current, upcoming, completed (and draft) cycle lists | CY | **Present** | CY-01 ✓ (t-cy.js) |  |
| 51 | Cycles | Add work items to a cycle | CY | **Present** | CY-01 ✓ (t-cy.js) | From the item panel or quick add on the cycle page. |
| 52 | Cycles | Cycle progress by state group and estimate points | CY | **Present** | CY-02 ✓ (t-cy.js) |  |
| 53 | Cycles | Burndown chart (ideal vs actual, count or points) | CY | **Present** | CY-02 ✓ (t-cy.js) |  |
| 54 | Cycles | Transfer incomplete work items when a cycle ends | CY | **Present** | CY-03 ✓ (t-cy.js) | Completed items stay; a snapshot is frozen. |
| 55 | Cycles | Automatic rollover / scheduling of unfinished work | CY | **Present** | CY-03 ✓ (t-cy.js) | Global switch; moves to the next cycle by automation. |
| 56 | Cycles | Cycle analytics: breakdown by assignee, label and state | CY | **Present (fixed)** | PLA-40 (plane-a) | Breakdown panel by assignee, label and state, by count or points. |
| 57 | Cycles | Archive completed cycles | CY | **Present** | CY-03 ✓ (t-cy.js) |  |
| 58 | Cycles | Cycle work items in every layout, with filters and display options | CY | **Present (fixed)** | PLA-40 (plane-a) | Cycle pages use the view switcher (list, board, table, Gantt, calendar) with the Filters and Display menus. |
| 59 | Modules | Modules with status (backlog, planned, in progress, paused, completed, cancelled) | MD | **Present** | MD-01 ✓ (t-cy.js) |  |
| 60 | Modules | Module lead and members | MD | **Present (fixed)** | PLA-41 (plane-a) | Lead and members on each module; the modules list filters by lead or member. |
| 61 | Modules | Module start and target dates | MD | **Present** | MD-01 ✓ (t-cy.js) |  |
| 62 | Modules | Module progress | MD | **Present** | MD-01 ✓ (t-cy.js) |  |
| 63 | Modules | Module links | MD | **Present** | MD-01 ✓ (t-cy.js) |  |
| 64 | Modules | Module layouts, analytics, archive | MD | **Present (fixed)** | PLA-40, PLA-41 (plane-a) | Module pages get every layout, filters and the breakdown panel; archive as before. |
| 65 | Modules | A work item in several modules | MD | **Present** | MD-01 ✓ (t-cy.js) |  |
| 66 | Epics & initiatives | Epics: large work items grouping sub-items across cycles, with progress | EP | **Present (fixed)** | PLB-71 (plane-b) | Epic is a built-in type; progress rolls up from its sub-items at every level; Epics page. |
| 67 | Epics & initiatives | Initiatives above projects with roll-up progress | EP | **Present (fixed)** | PLB-71 (plane-b) | Initiatives with status, lead, dates, linked projects and epics, roll-up progress. |
| 68 | Intake | Intake queue of incoming items awaiting triage | IN | **Present** | IN-01 ✓ (t-in.js) | The Inbox, with an Intake section in the item panel. |
| 69 | Intake | Accept an intake item into the project | IN | **Present** | IN-02 ✓ (t-in.js) | Set status/project in the panel or run Process inbox (step-by-step clarify). |
| 70 | Intake | Decline (moves to cancelled/declined) | IN | **Present** | IN-02 ✓ (t-in.js) | Two-click confirm; archived and marked Declined. |
| 71 | Intake | Snooze an intake item until a date | IN | **Present** | IN-01 ✓ (t-in.js) | Tomorrow / next week / date; snoozed items leave the queue and return on the date. |
| 72 | Intake | Mark as duplicate of an existing item | IN | **Present** | IN-02 ✓ (t-in.js) | Search, link "duplicate of" and archive. |
| 73 | Intake | Public intake forms (no account needed) | IN | **Partial** | IN-04 ✓ (t-in.js) | Project Form view creates items, but in-app only (no public link) and straight into the project, not into triage. Out of scope for this pass (combined wave with AFFiNE / Anytype). |
| 74 | Intake | Intake by e-mail (project address) | IN | **Present** | IN-03 ✓ (t-in.js) | Sync server e-mail-in URL (Mailgun/Postmark/SendGrid/Cloudflare shapes) → Inbox item; Fwd:/Re: stripped. |
| 75 | Pages | Pages with a rich block editor (slash commands, headings, lists, code) | PG | **Present** | PG-01 ✓ (t-pg.js) | Workspace / area pages, not attached to a project. |
| 76 | Pages | Nested pages | PG | **Present** | PG-02 ✓ (t-pg.js) |  |
| 77 | Pages | Work items embedded or linked in pages (live) | PG | **Present** | PG-03 ✓ (t-pg.js) | Linked project/filter views embedded live; edits show at once. |
| 78 | Pages | Page version history (view, compare, restore) | PG | **Missing** | PG-04 ✓ (t-pg.js) | No page versions. Out of scope for this pass (combined wave with AFFiNE / Anytype). |
| 79 | Pages | Lock a page (read-only) | PG | **Present** | PG-04 ✓ (t-pg.js) |  |
| 80 | Pages | Publish a page to the web | PG | **Missing** | PG-04 ✓ (t-pg.js) |Out of scope for this pass (combined wave with AFFiNE / Anytype). |
| 81 | Pages | Favourite, archive / trash and restore pages | PG | **Present** | PG-02 ✓ (t-pg.js) | Favourite; trash with sub-pages and restore. Public/private access is multi-user. |
| 82 | Pages | Export a page (Markdown / PDF) | PG | **Present** | PG-05 ✓ (t-pg.js) | Markdown, ZIP with sub-pages, PDF, print. |
| 83 | Analytics | Workspace analytics overview (totals by state group) | AN | **Present** | AN-01 ✓ (t-an.js) |  |
| 84 | Analytics | Custom analytics: measure × dimension × segment | AN | **Present (fixed)** | PLB-80 (plane-home.test), PLB-82 (plane-b) | X axis x segment (stacked bars) x count or points, scoped to a project. |
| 85 | Analytics | Project-level analytics | AN | **Present** | AN-01 ✓ (t-an.js) | Project scope selector. |
| 86 | Analytics | Dashboards with configurable widgets | AN | **Partial (improved)** | PLB-83 (plane-b) | Home is a widget dashboard (hide, reorder); widgets are fixed kinds, not bound to filters, and cannot be resized. |
| 87 | Analytics | Home page (widgets: quick links, recents, stickies, your work) | NV | **Partial (improved)** | PLB-83 (plane-b) | Home widgets: assigned to me, created by me, recent, stickies, cycle progress, your work by state group. No quick links widget. |
| 88 | Analytics | Export analytics to CSV | AN | **Present (fixed)** | PLB-81 (plane-home.test), PLB-82 (plane-b) | CSV and XLSX export of the analytics table. |
| 89 | Navigation | Command palette with contextual actions (Power K) | NV | **Present** | NV-01 ✓ (t-an.js) | Ctrl+K: contextual, commands, navigate, create, tasks. |
| 90 | Navigation | Keyboard shortcuts and a shortcut list | NV | **Present** | NV-02 ✓ (t-an.js); PLB-64 (plane-b) | ? and Ctrl/Cmd+/ open the list; the Plane keyboard preset adds S / P / A / L / D / M / Y / E property keys on the highlighted item. |
| 91 | Navigation | Search across work items, projects, cycles, modules, pages | NV | **Present** | NV-03 ✓ (t-an.js) |  |
| 92 | Navigation | Stickies (quick notes) | NV | **Present** | NV-04 ✓ (t-an.js) | Colours, search, reorder. |
| 93 | Navigation | Activity feed across projects | NV | **Present** | NV-05 ✓ (t-an.js) |  |
| 94 | Navigation | Your Work: assigned / created / subscribed items and stats | NV | **Partial (improved)** | PLB-83, PLB-62 (plane-b) | Assigned to me and created by me widgets with counts by state group; subscribed items show through Notifications. No profile page. |
| 95 | Navigation | Recents | NV | **Present** | NV-05 ✓ (t-an.js) | Recent section in the sidebar. |
| 96 | Navigation | Favourites in the sidebar | NV | **Present** | NV-05 ✓ (t-an.js), PS-02 ✓ (t-ps.js) | Projects (first in the sidebar), pages and saved filters. |
| 97 | Project settings | Create projects (name, identifier, description); projects list | PS | **Present** | PS-01 ✓ (t-ps.js) |  |
| 98 | Project settings | Manage states (add, rename, colour, reorder, default, delete with reassignment) | PS | **Present** | WI-04 ✓ (t-wi.js) |  |
| 99 | Project settings | Manage labels | PS | **Present** | WI-07 ✓ (t-wi.js) | Global (Contexts & Tags page), not per project. |
| 100 | Project settings | Set up estimates | PS | **Present** | WI-09 ✓ (t-wi.js) |  |
| 101 | Project settings | Turn features on/off per project (cycles, modules, pages, intake…) | PS | **Present (fixed)** | PLB-84 (plane-b) | Project settings: cycles, modules, intake and pages switches hide that UI for the project. |
| 102 | Project settings | Project templates | PS | **Present** | PS-04 ✓ (t-ps.js) | Save as template; new project from the Templates page. |
| 103 | Project settings | Archives (archived items, cycles, modules, projects) with restore | PS | **Present** | WI-17 ✓ (t-wi.js) | History → Archived, cycle/module archives, Completed projects. |
| 104 | Project settings | Automation: auto-archive closed items after N months | PS | **Present** | PS-05 ✓ (t-ps.js) |  |
| 105 | Project settings | Automation: auto-close stale open items after N months | PS | **Present** | PS-05 ✓ (t-ps.js) | Skips items in a current cycle or an active module. |
| 106 | Integrations | GitHub: issue sync and pull-request links / state automation | IG | **Present (fixed)** | IG-01; PLB-92 (plane-import.test), PLB-94 (plane-b) | Pull requests naming KEY-n are linked; opened / merged / closed move the item to chosen states. |
| 107 | Integrations | GitLab: issue sync and merge-request automation | IG | **Present (fixed)** | IG-01; PLB-92 (plane-import.test) | Merge requests linked the same way. |
| 108 | Integrations | Slack: create work items from messages, notifications | IG | **Partial (improved)** | AP-02; PLB-95 (server wave10-int.test) | The daily Slack digest also lists current cycles and subscribed items updated in the last day; no Slack app, message actions or unfurls. |
| 109 | Integrations | Jira importer (projects, issues, states, users) | IG | **Present (fixed)** | IG-02; PLB-90 (plane-import.test), PLB-93 (plane-b) | Jira CSV / JSON import with status, priority, label and user mapping steps; parents become sub-items. Comments and attachments are not imported. |
| 110 | Integrations | Linear importer | IG | **Present (fixed)** | IG-02; PLB-91 (plane-import.test) | Linear CSV / JSON import (a whole team export) through the same mapping steps. |
| 111 | Integrations | Asana importer | IG | **Present (fixed)** | IG-03; PLA-03 (plane-a), PLB-04 (importers.test), PLB-91 (plane-import.test) | Asana JSON through the mapping steps; the CSV wizard now maps Name, Assignee and Completed At correctly. |
| 112 | Integrations | CSV import with column mapping | IG | **Present** | IG-03 ✓ (t-ig.js) | Wizard with mapping, date order and preview; fields: title, description, dates, priority, labels, project, reminder, done. |
| 113 | API & webhooks | REST API with personal API tokens | API | **Present** | AP-01 ✓ (t-ig.js) | Sync server /v1 API, named tokens with read/write scopes, ETag/If-Match. |
| 114 | API & webhooks | Outgoing webhooks on work-item events | API | **Present** | AP-02 ✓ (t-ig.js) | Created/completed/updated/deleted, HMAC-signed, retries; SSRF-guarded targets. |
| 115 | Collaboration | Project members and project roles | CO | **Missing** | PS-06 ✓ (t-ps.js) | Single-user app: People are names, not accounts. Out of scope for this pass (combined wave with AFFiNE / Anytype). |
| 116 | Collaboration | Workspace members and invitations | CO | **Missing** | PS-06 ✓ (t-ps.js) |Out of scope for this pass (combined wave with AFFiNE / Anytype). |
| 117 | Collaboration | Roles and permissions (admin, member, guest) | CO | **Missing** | PS-06 ✓ (t-ps.js) |Out of scope for this pass (combined wave with AFFiNE / Anytype). |
| 118 | Collaboration | Real-time collaborative editing | CO | **Partial** | CO-01 ✓ (t-ig.js) | Devices sharing one sync space converge (push channel + per-field/per-block merge, verified with a real server); no presence cursors or multi-user co-editing. Out of scope for this pass (combined wave with AFFiNE / Anytype). |
| 119 | Collaboration | Several workspaces, switch between them | CO | **Present** | WS-01 ✓ (t-misc.js) |  |
| 120 | AI | AI chat that answers from workspace data (Ask mode) | AI | **Present** | AI-01 ✓ (t-misc.js) | Host model (claude.ai) or own key; cites items. |
| 121 | AI | AI writing help in the editor | AI | **Present** | AI-01 ✓ (t-misc.js) | Continue, improve, summarise, translate, Ask AI. |
| 122 | AI | AI that creates or changes work items (Build mode) | AI | **Partial** | AI-02 ✓ (t-misc.js) | AI proposes action items from text, created after review. The chat itself cannot create or edit items. |
| 123 | Appearance | Light, dark and system themes | TH | **Present** | TH-01 ✓ (t-misc.js) |  |
| 124 | Appearance | Custom theme colours | TH | **Present** | TH-01 ✓ (t-misc.js); LF-02-plane, PLB-100 (plane-b) | Accent colours, palettes, theme JSON; a Plane-style look preset (light and dark) since this pass. |
| 125 | Appearance | Usable at phone width (responsive web / mobile apps) | TH | **Present** | TH-02 ✓ (t-misc.js) | All Plane-style pages fit 400 px in light and dark. |
| 126 | Appearance | Interface languages | TH | **Present** | TH-03 ✓ (t-misc.js) | 30 languages. |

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

## Bugs found (outside the scoring)

All four are fixed in the Plane gap pass: 1 → PLA-01 (`div.tc-due`), 2 → PLA-02 / PLB-02 (unknown fields are Vikunja-dialect errors), 3 → PLA-02 (new saved filters start with empty values excluded, explained under the query), 4 → PLA-03 / PLB-04 (pattern-first column matching, Assignee target, a Completed At date completes the row).

1. **The Due cell in project tables can't be clicked (P1, size S).**
   - Where: every project or saved-filter Table view.
   - Cause: `.tc-due{position:absolute;…;pointer-events:none}` in `js/ui-calendar.js:560` is meant for the time-grid "due line". It also matches the table's `td.tc-due`.
   - Effect: a click falls through to the `<table>` (`elementFromPoint` returns the table, computed `pointer-events: none`). The cell still renders and opens with arrow keys + Enter, so only mouse users lose it.
   - Fix: rename one of the two classes. Test LY-03.
2. **Saved-filter queries on unknown fields fail silently.**
   - `Filter.validate('state = "Todo"')`, `cycle = …` and `module = …` all return no errors, and the compiled filter matches nothing.
   - A user who types a Plane-style filter sees an empty view and no message. Test FV-01.
3. **"Include tasks without a value" starts ticked on new saved filters.**
   - This is a Vikunja default. With it on, `priority >= 3` also returns every item with no priority (19 of 19 example items instead of 5).
   - It is surprising for Plane users and is not explained next to the query. Test FV-01.
4. **CSV wizard picks the wrong title column for Asana exports.**
   - It picks "Task ID" as the title and ignores "Name".
   - A "Completed At" date is mapped to Done but does not complete the row.
   - There is no Assignee target. Test IG-03.

No page errors were seen in any test, including the narrow light/dark checks (TH-02).

## Changed vs previous report

This is the first Plane audit, so no Plane statuses existed before. Builder claims checked:

| Claim (where) | Verdict | Evidence |
|---|---|---|
| ui-plane.js header: workflow states, estimates, cycles (burndown, transfer, rollover), modules, stale automations, analytics, command palette, stickies, extra relations, copy to project, intake actions | **Confirmed** as implemented and working | WI-04, WI-09, CY-01…03, MD-01/02, PS-05, AN-01/02, NV-01, NV-04, WI-11, WI-19, IN-01/02 |
| README: "planning from Plane" | **Partly**: the planning objects exist, but the Plane-defining board/grid/filters by **state, cycle and module** do not (rows 34, 35, 39, 44, 58) | LY-02, LY-03, LY-07, FV-01, CY-04 |
| BENCH-CLOSED #46 / PARITY-REPORT #183 "Command menu Present (ui-plane.js)" | **Confirmed** | NV-01 |
| BENCH-CLOSED #93/#94 "ui-plane.js analytics" | Confirmed for Plane's overview and project analytics; custom analytics **Partial** (no segment, no export) | AN-01, AN-02 |
| Task brief: "Trellis has a Plane look mode" | **Not found**: Look and feel offers Trellis, Mindwtr, Todoist, MS To Do, AppFlowy, TickTick, Things, OmniFocus, Super Productivity and Vikunja presets; no Plane preset | TH-01 (`lookfeel.js` ORDER) |

## Checklist notes

- **Rows:** 126 rows in 16 groups, built from the Plane docs areas in the brief. The # column is sequential; test files tag rows by stable keys that `gen.py` maps to the sequential numbers.
- **Folded in:**
  - "favourites" appears once, under Navigation;
  - "export" appears once, under Filters & views;
  - Home quick links are part of the Home row.
- **Excluded:** Plane's paid enterprise and multi-team features, which have no meaning for one user or a small team without accounts:
  - Customers, Releases, Teamspaces, Workflows/approvals, custom relation types, audit logs, SSO/LDAP, wiki-level permissions, project updates/status.
  - Their multi-user core is still covered by the Collaboration rows.
- **Scored by design:** the collaboration rows (members, invites, roles) are scored **Missing**, not Different by design. Trellis is single-user, so nothing reaches the same goal of working with teammates. Sync between one user's devices is credited under real-time editing (Partial).
- **No N/A or Native rows:** every Plane feature here is possible in a web page.

## Prioritised gap list

Status after the Plane gap pass: every P1 and P2 gap is built except **Publish** (P2, rows 47 / 80 / 73) and **Page version history** (P2, row 78), which move to the combined wave with the AFFiNE and Anytype gaps together with multi-user members, invites and roles (rows 115–117). Of the P3 gaps, dashboards are partial (fixed widget kinds), Home has no quick links widget, the Slack app is not built (digest only) and views still export CSV rather than XLSX.

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Each spec describes Plane's behaviour in our own words, for a clean-room build.

| Pri | Rows | Gap | Size | Reference behaviour (spec) |
|---|---|---|---|---|
| P1 | 35 | Due cell not clickable in tables (bug 1) | S | Clicking any date cell opens its date editor, like the other cells. |
| P1 | 34, 39 | Group the board and list by **workflow state** | M | When a project uses states, "State" is the default group-by. There is one column per state, ordered by group (Backlog → Cancelled) then by sequence. Dragging a card sets that state (Completed and Cancelled states complete or cancel the item). Empty states still show as columns. Also offer group by state group, cycle, module and created-by. |
| P1 | 44, 58 | Filters by **state, state group, cycle, module, estimate** | M | Add these to the filter popover and the query language (`state in (…)`, `cycle = current`, `module = …`, `estimate >= 3`). Unknown fields must raise a visible validation error. The same filters apply inside cycle and module pages. |
| P1 | 35, 27 | Spreadsheet and bulk columns for **State, Estimate, Cycle, Modules** | M | Each is an inline dropdown cell. With several rows selected, bulk-set state, priority, assignee, labels, dates, cycle, module and estimate, and bulk archive or delete. |
| P2 | 40 | **Sub-group** (swimlanes) | M | A second grouping key on kanban (and list) gives a grid of rows × columns. Each swimlane has a header with a count and can be collapsed. A card dropped into a cell takes both values. |
| P2 | 42, 43 | Display toggles: **show empty groups**, **show sub-work items** | S | Two switches per view, saved with it. With sub-items off, children are hidden and only top-level items show (Plane's default is on). Hiding empty groups removes 0-count groups and columns. |
| P2 | 58, 56, 64 | Cycle and module pages with **all layouts**, filters and analytics | M | A cycle or module page reuses the project view switcher (list, kanban, spreadsheet, calendar, Gantt), filters and display options, scoped to its items. A side panel shows progress plus breakdowns by assignee, label and state group, by count or points. |
| P2 | 47, 80, 73 | **Publish** views, pages and intake forms (public links) | L | "Publish" creates a public read-only URL served by the sync server. Options: allow comments, reactions, votes. It can be revoked or regenerated, and the original is unchanged. Intake forms get a public submit URL that creates Intake items. |
| P2 | 78 | **Page version history** | M | Snapshots on save (throttled, e.g. every few minutes of editing) and a version list with time and author. Show the diff between any two versions; restore one as the current version (itself versioned). |
| P2 | 15, 16 | Comments: **edit**, **rich text**, **reactions on work items** | S | Edit your own comment ("edited" marker); Markdown or rich rendering; emoji reactions on the work item itself as well as on comments. |
| P2 | 6 | **Multiple assignees** | M | `assignees[]` picked from People; chips in rows, filters and grouping (one group per assignee); "Assigned to me" matches any of them. Migrate the single `assignee` string. |
| P2 | 28, 66 | **Work-item types** (and Epic as a type) | L | Per project, enable types (default Task, plus Epic, Bug, Story…), each with its own set of custom properties (mandatory flag, defaults). Type icon on rows; filter and group by type. Epics list sub-items with roll-up progress and have their own list page. |
| P2 | 19, 20 | **Subscribe** and an **activity notification inbox** | M | Subscribe/unsubscribe on an item (automatic for creator, assignee and mentioned people). The inbox lists changes made by automations, sync from other devices or other people. Each entry can be read/unread, snoozed or archived, and filtered by type. |
| P3 | 60, 64 | Module **lead and members** | S | Lead (one person) and members (people) fields; shown on module cards, usable as filters. |
| P3 | 84, 88, 86 | Analytics **segment** and **CSV export**; **dashboards** | M (L for dashboards) | Custom analytics: a third "segment" dimension draws stacked bars; Export downloads the table as CSV. Dashboards are a grid of widgets (number, bar, line, pie, list) bound to a filter, which can be dragged and resized. |
| P3 | 67 | **Initiatives** | M | A workspace-level object linking projects and epics. Progress rolls up from linked items; it has a status, dates and a lead. |
| P3 | 26 | **Drafts** | S | Closing a half-filled create dialog offers "Save as draft". The Drafts list allows edit, publish to the project, or delete. |
| P3 | 87, 94 | **Home** widgets and **Your Work** | M | Home: quick links, recents, stickies and "your work" (assigned, overdue) as widgets the user can rearrange. Your Work: assigned, created and subscribed tabs plus counts by state group and priority. |
| P3 | 101 | **Per-project feature switches** | S | Project settings switches for cycles, modules, pages, intake, time tracking and estimates. Hiding one removes its UI for that project only. |
| P3 | 106, 107, 108 | GitHub/GitLab **PR/MR linking**; **Slack app** | M | A PR mentioning `KEY-12` links to the item; PR opened/merged/closed maps to chosen states. Slack: create an item from a message, post item updates to a channel. |
| P3 | 109, 110, 111 | **Importers** with state and user mapping; Asana | M | Import a whole Jira project, Linear team or Asana project. Map source statuses to states and users to people, and bring comments and attachments. Fix the CSV auto-mapping (bug 4). |
| P3 | 48 | **XLSX export** | S | Export the current view as .xlsx (same columns as CSV). |
| P3 | 90 | **Ctrl+/** shortcut sheet and single-key property pickers | S | Ctrl/Cmd+/ opens the list. On a focused item: S = state, P = priority, A = assignee, L = labels, D = due date, each opening that picker. |
| P3 | 115, 116, 117 | Multi-user members, invites, roles | L | Out of scope for a single-user app; needs accounts on the sync server first. |
| — | 124 | Plane-style look preset (the brief expected one) | S | A Look-and-feel preset mirroring Plane's sidebar sections (Home, Your work, Projects with cycles/modules/views/pages under each project), compact rows and the side peek. |
