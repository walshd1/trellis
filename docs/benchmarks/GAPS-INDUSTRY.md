# Gaps against industry-standard tools (2026-12)

What the widely used commercial tools document that Trellis does not have, or has only in part. It complements the
`FULL-*.md` audits (open-source and personal task tools) and [GAPS-XWIKI.md](GAPS-XWIKI.md).

Compared: **Jira, Linear, GitHub Issues and Projects** (issue trackers); **Asana, Trello, ClickUp, monday.com, Microsoft
Planner / Project for the web** (work management); **Confluence, Notion, Obsidian** core (documents and notes).

## How this list was made

- Clean room: public user documentation and product pages only, described in our own words. No product's source code was
  read. Anything added from this list is written from the behaviour described here, with a test.
- The vendors' documentation sites could not be opened from the session that made this list; web search summaries
  confirmed some rows and the rest rest on the documented behaviour as generally known. Treat a row's "seen in" as a
  pointer, and check the vendor's documentation before copying a detail.
- The Trellis side was checked by searching the code and the English strings, not by running every screen. "Missing" means
  no code or string was found.
- Left out: enterprise administration, billing, marketplaces, single sign-on provisioning, anything that needs the
  vendor's cloud or AI service, and Obsidian community plug-ins.
- Size: S (a day or less), M (a few days), L (a week or more). Rows are grouped by value, smaller first.

The "Added" column names the test of a row once it is built.

## Tasks, projects and cycles

| # | Feature | Seen in | Status | What Trellis has today | Size | Value | Added |
|---|---|---|---|---|---|---|---|
| T1 | Milestones: a dated marker inside a project, with its own progress, drawn on the Gantt and the Timeline | Asana, ClickUp, monday, Linear, GitHub, Planner | Missing | Modules and headings group work; the Timeline draws bars only | S | High | IG-04 |
| T2 | Velocity chart: points or items completed per finished cycle, with an average | Jira, Linear, ClickUp | Missing | Cycle progress, burndown and breakdowns | S | High | IG-01 |
| T3 | Cycles created on a schedule (length, start weekday, how many ahead), with an optional gap between them | Linear, GitHub | Missing | Cycles are made by hand; unfinished items roll over | S | High | IG-03 |
| T4 | Copy a ready-made git branch name from an item (key and title) | Linear, Jira, GitHub | Partial | Pull requests naming an item key are linked and move its state; Copy identifier | S | High | IG-02 |
| T5 | Burndown that shows scope added after the start, and a cycle report (added, finished, carried over) | Jira, Linear | Partial | Burndown uses the cycle's current items, so additions do not show | M | High | IG-05 |
| T6 | An item key typed in a description or comment becomes a link; the target shows "mentioned in" | Jira, Linear, GitHub | Partial | Typed relations, copy link, mentions of people | M | High | IG-06 |
| T7 | Dependency-driven dates: moving a task shifts the tasks that follow it, a date conflict is flagged, optional lag days | Asana, ClickUp, monday, Planner | Partial | Relation kinds and Gantt arrows; a drag moves only the dragged task | M | High | IG-07 |
| T8 | Rule builder: when something happens (or on a schedule), if a filter matches, then set a field, move, assign, comment or create | Jira, GitHub, Linear, Asana, Trello, ClickUp, monday | Partial | Fixed automations (auto-archive, auto-close, roll-over, complete parent), webhooks, plug-in hooks | L | High | IG-27 (in the app, per project; no server-side schedules) |
| T9 | Workload view: each person's assigned hours or points per week against a capacity | Asana, ClickUp, monday, Planner | Partial | The Planner compares your own planned work with your work hours; per-assignee counts on cycles | M | High for teams | IG-14 (a card on Analytics) |
| T10 | Checklist items with their own assignee and due date | Trello, ClickUp | Partial | Steps are text and done; a step can become a task | S | Med | IG-16 |
| T11 | Merge two tasks into one (notes, comments, subtasks, attachments) | ClickUp, Asana | Missing | Mark as duplicate; merge for notes and tags | S | Med | IG-10 |
| T12 | Tell me when a task that blocked mine is completed | Asana, ClickUp | Missing | Blocked list and filters | S | Med | IG-09 |
| T13 | Threaded replies on item comments | Linear | Partial | Flat item comments with edit, reactions and mentions; replies on page comments | S | Med | IG-17 (one level deep) |
| T14 | Similar-item suggestions while typing a new item's title | Linear, GitHub | Partial | Similar tasks in the clarify step only | S | Med | IG-15 |
| T15 | Approvals: an item or step that is approved, sent back or rejected, with the decision recorded | Asana, ClickUp, monday | Missing | A custom state could imitate it | S | Med | IG-13 |
| T16 | Capacity hint for the next cycle from the last few cycles' completed work | Linear, Jira | Missing | Needs T2 | S | Med | IG-08 |
| T17 | Form logic: show or skip a question depending on an earlier answer | Asana, ClickUp, monday | Partial | Form view, public intake form, required properties | S | Med | IG-19 (the project Form view; not the public intake form) |
| T18 | Time in state: how long an item sat in each state; cycle and lead time; days-in-column on a card | Jira, Linear, ClickUp, monday | Missing | The activity history records state changes, so the data exists | M | Med | IG-11 (task panel; days on a board card not built) |
| T19 | Cumulative flow diagram: items per state over time | Jira, Linear, GitHub, ClickUp | Missing | History and burndown per filter; stacked bars by current values | M | Med | IG-12 |
| T20 | Formula property: a column computed from other fields of the same row | Asana, ClickUp, monday, Notion, Obsidian Bases | Missing | Rollups and column calculations | M | Med | IG-20 |
| T21 | Releases / versions: a release page with progress, date, released or not, and generated notes | Jira, GitHub | Partial | Modules with status, dates and progress | M | Med | IG-21 |
| T22 | Workflow rules: which state may follow which; a field or comment required on a move | Jira | Missing | States in five groups; required properties per item type | M | Med | IG-22 |
| T23 | Baselines: snapshot the planned dates and show drift on the Gantt | monday, Planner | Missing | | M | Med | IG-23 |
| T24 | Critical path and slack on the Gantt | ClickUp, monday, Planner | Missing | Needs T7 | M | Med | IG-24 |
| T25 | Gantt handling: drag from bar to bar to link, zoom on a project's Gantt, export as image or PDF | Asana, ClickUp, monday, Planner | Done | Bars move and resize with keyboard support; a link handle on each bar is dragged onto another bar; Day / Week / Month zoom on a project's Gantt as on the Timeline; Save as image (SVG) and Print | M | Med | IG-25 (link by dragging, SVG image, print), IG-67 (zoom) |
| T26 | Goals with a measurable target (number, currency, yes/no, linked work) that rolls up | Asana, ClickUp, Planner | Partial | Initiatives roll up progress; daily and weekly completion goals | M | Med | IG-26 |
| T27 | Billable time: billable flag, hourly rate, weekly timesheet grid | ClickUp | Partial | Timer, worklog with manual edits and export | M | Med | IG-28 |
| T28 | Subscribe to a saved view: notify on a schedule or when an item enters it | Jira, Linear | Partial | Per-item subscribe; daily digest of due items | M | Med | IG-29 (in the app; no e-mail) |
| T29 | Backlog and cycle planning on one screen, with running point totals | Jira | Partial | Backlog group and cycle pages, separately | M | Med | IG-30 |
| T30 | One task shown in several projects at once | Asana, ClickUp, Trello, monday | Partial | One project per task; many modules, boards by rule, relations | L | Med | IG-34 (home project plus an `alsoIn` list; totals count own tasks only) |
| T31 | Quote a comment in a reply; saved replies | GitHub | Missing | | S | Low | IG-31 |
| T32 | Default assignee per project; assign yourself when you start an item | Jira, Linear | Missing | Assign to me in shared spaces | S | Low | IG-32 |
| T33 | Votes on items, sortable | Jira, GitHub, Trello, monday | Partial | Reactions on items | S | Low | IG-33 |
| T34 | Label groups where an item takes one label of the group | Linear | Partial | Nested tags | S | Low | IG-35 |
| T35 | Link commits (not only pull requests) that name an item key | Jira, GitHub, Linear | Partial | Pull and merge requests | S | Low | IG-37 |
| T36 | A completed item shows whether it met its due date | monday | Missing | Completion time is stored | S | Low | IG-36 |
| T37 | Column actions on a board: sort one column, move or archive all its cards, a numeric total in the header | Trello, monday, ClickUp | Partial (not verified) | Rename, collapse, colour, limit | S | Low | IG-38 |
| T38 | Dashboard widgets: line chart, table | monday, ClickUp, Asana | Present (the list was wrong) | Bar, pie, line over time, table and number | S | Low | R10P-13 (existing test) |
| T39 | More property types: rating, progress bar, button, auto-number | ClickUp, monday | Done | About twenty types; rating, progress bar, auto-number and button added. A button property shows a button on every row; the property manager chooses what it does: mark done, due today, start today, assign to me, duplicate or open | S each | Low | IG-39, IG-68 (button) |
| T40 | Importers for ClickUp and monday exports | | Partial | Trello, Asana, Jira, Linear, Vikunja, Planka, Todoist, CSV; ClickUp CSV added (monday is still open: its export is an Excel workbook whose layout must be checked against a real export first) | S | Low | IG-40 |
| T41 | Project-to-project dependencies on the timeline; project fields (lead, health, priority) as a table | Linear, Jira | Partial | Status updates, dates, starred project | M | Low | IG-41 |
| T42 | Custom priority levels; different states per item type | Jira | Present | Each work item type can say which states it uses; Settings → Priorities has "Your own levels" (2 to 5 named levels, one scale for the whole workspace) | M | Low | IG-42, IG-42b |
| T43 | Response-time targets per priority with a countdown | Linear, Jira | Present | Hours per priority on a project, counted from creation (calendar hours; no working-hours calendar and no pausing) | M | Low | IG-43 |
| T44 | Queries over history ("state was X", "changed after") | Jira | Present | `was:<field>=<value>`, `changed:<field>` and `changed:<field>><date>` in filter and search queries, answered from each task's change log (its last 200 changes; joined with "and" at the top level only) | M | Low | IG-44 |
| T45 | Comments pinned to a point on an image or PDF attachment | Asana, ClickUp | Partial | Images: numbered pins with comments, kept on the attachment (PDFs are still open: the app has no PDF page view to pin on) | M | Low | IG-45 |

## Pages, notes and databases

| # | Feature | Seen in | Status | What Trellis has today | Size | Value | Added |
|---|---|---|---|---|---|---|---|
| D1 | A status label on a page (draft, in progress, ready), by the title and in page lists, filterable | Confluence, Notion | Missing | A page can show a property in its text | S | High | WKT-14 |
| D2 | Publish a page with its sub-pages as one small site, optionally behind a password | Notion, Confluence | Partial | One item per public link, with expiry, votes and comments; a page can now be published with its sub-pages as one page with a contents list (a password is still open: it needs a new check on the server's public route, to be designed with the maintainer) | M | High | IG-46 |
| D3 | Mark a page as verified by an owner until a date, then ask for a re-review | Notion, Confluence | Done | More → Verify this page: who checked it and until when; the header shows it, and asks for a review after that day | S | Med | IG-47 |
| D4 | Preview of the linked page on hovering a link | Obsidian, Confluence | Done | Hovering or focusing a page link shows a card: where the page sits, its title and the start of its text. Ctrl+click still opens a side peek | S | Med | IG-48 |
| D5 | Name a saved version or add a note saying what changed | Confluence, Notion | Done | Version history: a name and a note per version, shown in the list; a named version is kept. Kept on the device, not in the synced history | S | Med | IG-49 |
| D6 | Search within a page's subtree or a folder; terms on the same line or in the same section | Obsidian, Confluence, Notion | Done | `under:` (a page and the pages below it, or a folder), `line:"…"` and `section:"…"`, beside `title:`, `type:`, `in:`, `tag:`, dates, regex, AND / OR / NOT | S | Med | IG-50 |
| D7 | Inline coloured status chip in text; a "decision" block that can be listed | Confluence | Done | `/status` puts a coloured chip in the line; `/decision` adds a decision block (open, decided, dropped, with the day); Page More → Decisions lists them for a page and its sub-pages or every page | S | Med | IG-51 |
| D8 | Archive a page: out of the tree and search, kept and restorable, apart from Trash | Confluence | Done | Page More → Archive takes the page and the pages below it out of every list and the search; "Archived pages…" lists them and restores them where they were | S | Med | IG-52 |
| D9 | Page tables: merge and split cells, header column, numbered column, cell colour, sort by a column | Confluence, Notion | Done | Rows, columns, header row, alignment, widths, drag; header column, numbered rows, cell colour and sort by a column (table toolbar); Merge right, Merge down and Split: a merged cell is a comment at the start of its first cell, the covered cells stay in the pipe table | M | Med | IG-53, IG-69 (merge and split), IGU-57 |
| D10 | Import from other note tools: Evernote export files, a Confluence space export, Google Keep | Notion | Done | Settings → Data "Evernote, Google Keep, Confluence" and Pages → Import read an Evernote `.enex` file, the Keep folder of a Google Takeout archive and the HTML export of a Confluence space. Written from the public format descriptions and checked against made-up files, not against real exports; attachments other than pictures, Confluence comments and its XML export are not read | M | Med | IG-54 |
| D11 | Present a page as slides inside the app (split at headings or rules, full screen, arrow keys) | Obsidian, Confluence | Done | Page More → Present: slides cut at rules and top headings, arrow keys, Home and End, full screen, Esc; also slide export and whiteboard frames as slides | M | Med | IG-55 |
| D12 | Button block on a page: one click makes a page from a template, adds a row or sets a property | Notion, Confluence | Done | Slash → Button: a sub-page from a template, a task in a project, or this page's status; one action per button (no chains of steps) | M | Med | IG-56 |
| D13 | Suggested edits: proposed insertions and deletions shown in place, accepted or rejected | Notion, Confluence | Done | Page → More → Suggest edits: the changed text is kept beside the page as a proposal; a chip under the title opens the review, the page's lines with every proposed change in place (removed words struck through, added words marked) and Accept / Reject on each, plus Accept all / Reject all. A proposal is carried over when the page itself changes; changes that no longer fit are left out and counted. One proposal per page; every member who can edit can suggest, accept and reject (no suggest-only role) | L | Med | IG-66 |
| D14 | Import and export whiteboards in the open JSON Canvas format | Obsidian | Done | Export → Board as JSON Canvas; Pages → Import takes a .canvas file as a new whiteboard. Strokes, pictures and free connectors have no form in the format and are left out (counted) | S | Low | IG-57 |
| D15 | Estimated reading time on a page | Confluence | Done | Under the title of a page of 100 words or more, and after the word count of any editor: minutes at 200 words a minute | S | Low | IG-58 |
| D16 | Move a block to another page from the block menu | Notion | Done | Block menu → Move to…: a page or a task picked by name; the block leaves this page and is added at the end of the other's text. The same for several blocks from the selection bar | S | Low | IG-59 |
| D17 | Fold any heading or list item in place; fold all | Obsidian | Done | Block menu → Fold on any heading (hides its section) or list (hides its sub-items, all of that list's at once); Page More → Fold all / Unfold all; kept on this device, the text untouched. Also toggle headings and toggle lists as block types | S | Low | IG-60 |
| D18 | Unlinked mentions, merge two pages and random page on ordinary pages | Obsidian | Done | Under any page: the pages that name it (title or alias) without linking, each with a Link button; Page More → Merge into… (text, sub-pages and links move, the old page goes to the Trash) and Open a random page (also in the command palette). The slip box keeps its own three | S | Low | IG-61 |
| D19 | Bookmark a heading or block; group bookmarks | Obsidian | Done | Block menu → Bookmark on any heading or block of a page; Page More or the command palette → Bookmarks lists them by group and page, opens the page at the block, sets a bookmark's group, removes it. Kept on the page (synced), the text unchanged. Also favourite pages, pinned searches | S | Low | IG-62 |
| D20 | Graph time-lapse: notes appearing in creation order | Obsidian | Done | Time-lapse button on the graph (the slip box's and the graph of every object): nodes appear in the order they were made, links once both ends are there; Play / Pause, a slider, the date and count; opens paused with reduced motion | S | Low | IG-63 |
| D21 | Link to a page of a PDF; highlights on a PDF | Obsidian | Partial | A PDF file's page has "Pages and highlights": go to a page, copy a link to a page (`[[file:<id>#page=<n>|…]]`, a chip that opens the PDF at that page), and highlights kept as quoted passages with their page, each jumping to its page. Open: marks painted on the PDF page itself and a link made from a selection, which need the app to draw PDFs (it shows them in the browser's own viewer) | M | Low | IG-65 |
| D22 | Dated news posts inside a space, newest first | Confluence | Done | Slash → News: a block that lists a page's sub-pages as posts, newest first, with date, title and the start of the text; New post; a post's date can be changed on the post; the block can show another page's news (a home page). Also daily notes and the database Feed view | M | Low | IG-64 |

## Checked and already present

Not gaps, so they need no second look: board card limits, swimlanes and covers; saved views with AND / OR filters; column
calculations; epics, initiatives, modules, cycles with burndown and roll-over; status updates; dashboards and custom
analytics; Gantt with dependency arrows; time tracking with remaining estimate; forms and e-mail intake; templates and
recurring tasks; notification inbox with subscribe and snooze; pull-request linking; importers for Jira, Linear, Asana and
Trello; REST API, webhooks and MCP; live embeds of a page, heading or block; toggle headings, columns, callouts, table of
contents; aliases, nested tags, backlinks, local and global graph; query blocks; daily notes; database rollups, relations
and linked views; public links with expiry, visitor comments and votes; version history with compare.

## Order of work

Small and high value first: D1, T2, T4, T1, T3; then T5, T6, T7; then the Med rows by size. T8 (the rule builder) is the
one large High row. Its design, as decided: rules belong to a project and run in the app only, on the device that made
the change, so they work with end-to-end encrypted libraries and need no server change; a change that arrives by sync
fires nothing; chained rules stop three deep and one rule never fires twice in a chain; daily and due-date rules run
while the app is open (there is no unattended schedule).
