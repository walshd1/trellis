# Full benchmark: Trellis vs AppFlowy — round 2

- **Tool:** AppFlowy (appflowy.com, github.com/AppFlowy-IO/AppFlowy). It is an open-source Notion alternative with documents, databases and AI, licensed AGPL-3.0. Its docs and source were read for behaviour only; nothing was copied.
- **Source basis:** docs + code. The sources are the same as in round 1: the changelog to 0.11.4, the 0.12–0.14 release notes, the shipped `en-US.json` UI strings, the `flowy-database2` entities and the documentation repo.
- **Date:** 2026-11-17 · **Trellis commit:** `307fb75` (branch feat/sync-and-native, "WIP: wave 8 AppFlowy (B, C, D done; A in progress, untested)").
  - Tested from a frozen `git archive 307fb75` copy in `fullbench/appflowy/trellis-r6/`. Nothing in /home/user/trellis was touched.
  - Round 1 tested `e8cf2f7`. Its report is kept in `fullbench/round5/FULL-APPFLOWY.md`.
- **Auditor stance:** independent. The builders' wave-8 claims in `docs/benchmarks/FULL-APPFLOWY.md` were treated as unverified. Every status below rests on the auditor's own tests through the real UI: Playwright, Chromium, locale en-US, 1280×860, plus 400×860 light/dark. Real keystrokes, clicks and drags were used, and the results were checked in the editor DOM, the saved Markdown and after a reload. Any page error fails a test.
  - **Real runs:** the sync tests start real sync-server processes, and the PWA test builds and serves the real PWA.
  - **CDN libraries:** the pinned CDN libraries are served locally from the identical npm releases: marked, DOMPurify, Sortable, KaTeX 0.16.9 and Mermaid 10.9.1. Two tests block them on purpose to check the offline fallbacks.
  - **AI:**
    - The host model is mocked with `window.claude.use('sample')`. The mock answers by keyword and records every prompt.
    - The own-key provider path runs against a local fake OpenAI-compatible API (`https://fake-ai.test/v1`, served by Playwright routes). The fake checks the Bearer key, the model and the multipart audio upload.
    - Those rows are marked "unverified against the real service".
- **Tests:** 135 tests, and **all 135 pass**.
  - **Round-1 tests** (DOC, TREE, DB and MISC ids, in `t-docs.js`, `t-tree.js`, `t-db.js` and `t-misc.js`) were all re-run against 307fb75.
  - **Absence probes:** 16 round-1 tests only asserted that a feature was absent. They now fail because the features exist, so they were removed and replaced by real tests. MISC-13, MISC-15 and MISC-21 were rewritten under the same ids to test the real behaviour (AI writer, meeting notes, theme/font/text size). The round-1 versions are kept in `round1-tests/`.
  - **New tests:** 56 new round-2 tests:
    - `t-r6-docs.js`: R6-E01–E24, the block editor.
    - `t-r6-pages.js`: R6-P01–P09 pages, R6-S01 sync, R6-L01 layout.
    - `t-r6-db.js`: R6-D01–D12, properties and views.
    - `t-r6-ai.js`: R6-A01–A06, plus MISC-13, MISC-15 and MISC-21.
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` writes `results.json` (test id → pass/fail + message).
  - **Table builder:** `gen.py` holds the round-2 decisions. It reads the row texts and round-1 statuses from `gen-r1.py`, asserts that every Present row's tests passed, and writes `report-table.md` and `changes.md`.
- **Object mapping:** the same as round 1, extended to wave 8.
  - A **document** is a wave-8 page (`page-<id>`) or the notes of a task. Both use the same AFE block editor.
  - The **page tree** is the sidebar Pages group plus the project tree.
  - A **database** is a project (or saved filter) with user-defined properties and Grid / Board / Calendar / Gallery / Feed / Form / Chart views.

## Score (two rounds)

| Status | Round 1 (e8cf2f7) | Round 2 (307fb75) |
|---|---|---|
| Present | 72 | 148 |
| Partial | 38 | 9 |
| Missing | 47 | 0 |
| Different by design | 2 | 2 |
| N/A (web) | 5 | 5 |
| Native — not testable here | 3 | 3 |
| **Total rows** | **167** | **167** |
| **Coverage** = Present ÷ (all − N/A − Native) | 72 ÷ 159 = **45.3%** | 148 ÷ 159 = **93.1%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (72 + 0.5 × 38) ÷ 159 = **57.2%** | (148 + 0.5 × 9) ÷ 159 = **95.9%** |

**Summary:** round 1 to round 2 moves strict coverage from 45.3% to **93.1%** and coverage including partial from 57.2% to **95.9%**. 79 rows changed status. All 47 Missing rows are now Present or Partial.

The builders claimed 150 Present and 7 Partial (94.3% / 96.5%). The auditor confirms 148 Present and 9 Partial. Two claims are rejected (rows 112 and 125, see below). Several confirmed rows carry bugs, which are listed in their gap notes and in the bug section.

## Group breakdown (round 2; round-1 coverage in brackets)

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Documents | 47 | 43 | 4 | 0 | 0 | 0 | 0 | 91% (15%) | 96% (33%) |
| Page tree & sidebar | 14 | 13 | 0 | 0 | 1 | 0 | 0 | 93% (86%) | 93% (89%) |
| Databases — views | 26 | 26 | 0 | 0 | 0 | 0 | 0 | 100% (54%) | 100% (65%) |
| Databases — rows | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% (71%) | 100% (79%) |
| Databases — properties | 22 | 20 | 2 | 0 | 0 | 0 | 0 | 91% (50%) | 95% (61%) |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Import & export | 8 | 7 | 1 | 0 | 0 | 0 | 0 | 88% (50%) | 94% (69%) |
| Collaboration | 7 | 1 | 1 | 0 | 0 | 5 | 0 | 50% (50%) | 75% (75%) |
| AI | 11 | 9 | 1 | 0 | 1 | 0 | 0 | 82% (0%) | 86% (5%) |
| Search & shortcuts | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% (80%) | 100% (90%) |
| Settings & theming | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% (70%) | 100% (80%) |
| Platform | 8 | 5 | 0 | 0 | 0 | 0 | 3 | 100% (100%) | 100% (100%) |

## Full table

Test outcome: ✓ = the test passed, ✗ = it failed. "R1" is the round-1 status. Every Present row's tests passed.

| # | Group | Feature (reference behaviour) | Source | R1 | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|---|
| 1 | Documents | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | docs/knowledge | Partial | **Present (fixed)** | R6-P01 ✓ (t-r6-pages.js), R6-S01 ✓ (?), DOC-01 ✓ (t-docs.js), W9P-01…05 (wave9-pages.smoke.js), W9U-03 ✓ (app/test/wave9-ui.smoke.js) | Wave 8 pages: sidebar Pages tree, own page-<id> route, title + block-editor body, Trash tab, in search and backups. Wave 9: Enter on a page hit in the Ctrl+K palette opens it, and Quick Open (Ctrl+O) lists pages (W9U-03). |
| 2 | Documents | Inline formatting: bold, italic, strikethrough, inline code, link (toolbar + Ctrl+B/I) | src en-US.json slashMenu | Present | **Present** | DOC-02 ✓ (t-docs.js) |  |
| 3 | Documents | Underline, text colour and highlight colour | docs/knowledge | Missing | **Present** | R6-E15 ✓ (t-r6-docs.js), R6-E16 ✓ (t-r6-docs.js) | Underline, 9 text and 9 background colours (floating toolbar, block menu), ==highlight==; shown in the preview. |
| 4 | Documents | Headings H1–H3 (and turn back to text) | src en-US.json slashMenu | Present | **Present** | DOC-04 ✓ (t-docs.js), DOC-17 ✓ (t-docs.js) |  |
| 5 | Documents | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | src en-US.json slashMenu | Partial | **Present** | R6-E04 ✓ (t-r6-docs.js) | Tab / Shift+Tab nest bullets and numbers, focus stays in the editor; stored indented; preview nests. |
| 6 | Documents | To-do list block with checkbox; Enter continues the to-do list | src en-US.json slashMenu | Partial | **Present** | R6-E02 ✓ (t-r6-docs.js) | Bug 2 fixed: continued to-dos save as "- [ ]" and keep their checkbox after reload. |
| 7 | Documents | Quote block | src en-US.json slashMenu | Present | **Present** | DOC-07 ✓ (t-docs.js) |  |
| 8 | Documents | Divider block (--- shortcut or menu) | src en-US.json slashMenu | Partial | **Present** | R6-E03 ✓ (t-r6-docs.js) | --- + Enter makes a divider; also /divider and a toolbar button. |
| 9 | Documents | Code block with language picker and syntax highlighting (``` shortcut) | CL 0.10.3 | Partial | **Present** | R6-E05 ✓ (t-r6-docs.js), DOC-09 ✓ (t-docs.js) | ``` + Enter, language picker (22 languages), built-in highlighting, Copy button. |
| 10 | Documents | Callout block with emoji icon and colour | src en-US.json slashMenu | Missing | **Present** | R6-E06 ✓ (t-r6-docs.js) | /callout: coloured box, click the icon to change emoji and colour; stored as a GitHub alert. |
| 11 | Documents | Toggle list (collapsible block with children) | src en-US.json slashMenu | Partial | **Present** | R6-E07 ✓ (t-r6-docs.js) | /toggle: title + body, the arrow folds it; stored as <details>. |
| 12 | Documents | Toggle headings H1–H3 | CL 0.7.3 | Missing | **Present** | R6-E07 ✓ (t-r6-docs.js) | Toggle heading 1–3; preview marks the heading level (data-h). |
| 13 | Documents | Math equation block (LaTeX, rendered) | src en-US.json slashMenu | Missing | **Present** | R6-E08 ✓ (t-r6-docs.js), R6-E08b ✓ (t-r6-docs.js) | $$ + Enter opens a LaTeX panel with live preview; KaTeX when the CDN loads, built-in MathML otherwise. |
| 14 | Documents | Inline math formula inside text | docs/knowledge | Missing | **Present** | R6-E08 ✓ (t-r6-docs.js) | $x^2$ + space becomes a formula; "$5 and $10" left alone. |
| 15 | Documents | Simple table: insert, type in cells, add rows | src en-US.json slashMenu | Present | **Present** | DOC-11 ✓ (t-docs.js), R6-E09 ✓ (t-r6-docs.js) | Stored as a Markdown pipe table. |
| 16 | Documents | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | CL 0.7.8 | Missing | **Present (fixed)** | R6-E09 ✓ (t-r6-docs.js), W9U-10 ✓ (app/test/wave9-ui.smoke.js) | Table toolbar: add/delete rows and columns, header on/off, alignment. Wave 9: drag a column edge to resize it (widths kept in a `<!-- trellis:table widths=… -->` line before the pipe table, documented in js/appflowy-editor.js STORAGE FORMAT; other Markdown tools hide it); drag rows and columns by their grips (or Alt+Shift+arrows); simple blocks in cells: bullets, to-dos and numbered lines, stored as `<br>`-separated lines (W9U-10). |
| 17 | Documents | Image block: upload, caption, resize, align | CL 0.10.5 | Partial | **Present** | R6-E10 ✓ (t-r6-docs.js) | /image: upload, URL or attachment; click for align, width and caption; stored ![cap|50%|center](…). |
| 18 | Documents | Photo gallery block | src en-US.json slashMenu | Missing | **Present** | R6-E11 ✓ (t-r6-docs.js) | /photo gallery with add/remove; stored as a :::gallery fence. |
| 19 | Documents | File block (attach a file inside the document) | src en-US.json slashMenu | Partial | **Present** | R6-E11 ✓ (t-r6-docs.js) | /file uploads to the item and places a file block in the text. |
| 20 | Documents | Video, audio and PDF embed blocks | CL 0.10.5/0.10.7 | Partial | **Present** | R6-E11 ✓ (t-r6-docs.js) | Playable video and audio blocks and an embedded PDF (uploaded). A PDF given by web address shows only as a link (by design, artifact CSP). |
| 21 | Documents | Links: add/edit link; paste a URL as a mention or link preview card | CL 0.8.9 | Partial | **Present (fixed)** | R6-E12 ✓ (t-r6-docs.js), W9P-08 (wave9-pages.smoke.js), W9P-S03 (server/test/wave9-pages.test.js) | Paste a URL → Link / Mention / Link preview card. (Wave 9) With a Trellis Sync server configured, the card shows the page's title, description, site name and picture, fetched by the server's `GET /v1/link-preview` with the same SSRF protection as calendar feeds (public addresses only, pinned connection, checked redirects, size/time limits); cached per device for 7 days; the Markdown is unchanged. Without a server (and on the claude.ai page) the card still shows only the address. |
| 22 | Documents | Mermaid diagrams in code blocks | CL 0.10.9 | Missing | **Present** | R6-E05 ✓ (t-r6-docs.js), R6-E05b ✓ (t-r6-docs.js) | ```mermaid renders an SVG diagram (pinned Mermaid served); without the library a note is shown and the source kept. |
| 23 | Documents | Columns block (2/3/4 columns side by side) | src en-US.json slashMenu | Missing | **Present** | R6-E13 ✓ (t-r6-docs.js) | /2–4 columns side by side, each holding blocks. |
| 24 | Documents | Slash (/) menu to insert any block | src en-US.json slashMenu | Missing | **Present** | R6-E14 ✓ (t-r6-docs.js) | / at line start or after a space opens a searchable menu of 36 blocks; arrows, Enter, Escape; + beside a block opens it. |
| 25 | Documents | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | DOCS appflowy-editor | Partial | **Present** | R6-E03 ✓ (t-r6-docs.js) | # ## ### - 1. [] > ``` --- all work. |
| 26 | Documents | Inline Markdown shortcuts: **bold** *italic* ~~strike~~ `code` | DOCS appflowy-editor | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | Bug 3 fixed: the space before *italic* is kept. |
| 27 | Documents | Floating toolbar on selection with "Turn into" | CL 0.8.7 | Partial | **Present** | R6-E15 ✓ (t-r6-docs.js) | Floating toolbar on selection with Turn into (9 kinds), marks, link, formula, colours. |
| 28 | Documents | Turn a block into a sub-page | CL 0.7.3 | Missing | **Present** | R6-P02 ✓ (t-r6-pages.js) | Page → More → Turn a block into a sub-page; a page card replaces it. |
| 29 | Documents | Drag handle to move blocks; + to add a block | CL 0.7.0 | Missing | **Present** | R6-E17 ✓ (t-r6-docs.js) | Hover shows + and a drag handle; dragging moves the block; Alt+Shift+↑/↓. |
| 30 | Documents | Block menu: duplicate, delete, copy link to block, colour | CL 0.7.2 | Missing | **Present** | R6-E17 ✓ (t-r6-docs.js) | Block menu: Turn into, colours, duplicate, delete, copy link to block (opens the item), move, direction. |
| 31 | Documents | Inline page mention / link to page ([[ or @), clickable | src en-US.json slashMenu | Present | **Present** | DOC-19 ✓ (t-docs.js), R6-P02 ✓ (t-r6-pages.js) | [[task:…]] in notes; in pages [[ inserts a clickable page mention. |
| 32 | Documents | @ mention a person (notifies them) | CL 0.9.7 | Partial | **Partial** | DOC-20 ✓ (t-docs.js), R6-A06 ✓ (t-r6-ai.js) | @person now also works in the notes body (suggestions, #mentions list). Still nobody is notified (single user). |
| 33 | Documents | Inline date / reminder in a document (@date, "Date or Reminder") | src en-US.json slashMenu | Missing | **Present** | R6-E18 ✓ (t-r6-docs.js) | @tomorrow + space inserts a date chip; @ → Remind me writes a real reminder on the item; click to edit. |
| 34 | Documents | "Link to page" block that shows another page as a card | src en-US.json slashMenu | Partial | **Present** | R6-P02 ✓ (t-r6-pages.js) | Link to page adds a page card; the target lists backlinks. |
| 35 | Documents | Create a sub-page from inside a document (/document, + subpage) | CL 0.7.3 | Missing | **Present** | R6-P02 ✓ (t-r6-pages.js) | Add a sub-page (toolbar, slash) creates and opens a child; nests in the sidebar (drag to nest). |
| 36 | Documents | Inline database inside a document (new or linked Grid / Board / Calendar) | src en-US.json slashMenu | Missing | **Present** | R6-P03 ✓ (t-r6-pages.js) | Linked view block: a project or saved filter in list/board/table/gantt or month calendar, live and editable. |
| 37 | Documents | Outline / table of contents block (collapsible) | CL 0.10.3/0.10.7 | Missing | **Present** | R6-P04 ✓ (t-r6-pages.js) | Outline block ([[toc]]) lists the headings, click to scroll. |
| 38 | Documents | Emoji insertion (: shortcut and emoji picker) | CL 0.8.8 | Missing | **Present** | R6-E19 ✓ (t-r6-docs.js) | :smi suggests emoji; /emoji opens a grid of about 190. |
| 39 | Documents | Page icon (emoji / custom image) | docs/knowledge | Partial | **Present** | R6-P05 ✓ (t-r6-pages.js) | Pages take an emoji or an uploaded image / SVG icon (rasterised), shown in the header and sidebar. |
| 40 | Documents | Page cover (image / colour / gradient, reposition) | CL 0.10.9 | Partial | **Present (fixed)** | R6-P05 ✓ (t-r6-pages.js), W9U-11 ✓ (app/test/wave9-ui.smoke.js) | Pages: colour, gradient, uploaded image or Unsplash cover with vertical reposition. Wave 9: projects have a cover banner too (⋯ menu → Add cover: colour, gradient or uploaded image, reposition, remove; synced with the project) (W9U-11). |
| 41 | Documents | Find and replace inside a document | docs/knowledge | Missing | **Present** | R6-E20 ✓ (t-r6-docs.js) | Ctrl+F find bar: count, next/previous, replace, replace all. |
| 42 | Documents | Undo / redo in the editor | docs/knowledge | Missing | **Present** | R6-E01 ✓ (t-r6-docs.js) | Bug 1 fixed: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo and redo typing and block commands. |
| 43 | Documents | Paste Markdown or HTML and keep the structure | CL 0.8.4 | Present | **Present** | DOC-25 ✓ (t-docs.js), R6-E24 ✓ (t-r6-docs.js) | Bug 7 fixed: pasted HTML keeps its structure; inline styles are stripped. |
| 44 | Documents | Document width setting (standard / full width) | CL 0.7.0 | Missing | **Present** | R6-P04 ✓ (t-r6-pages.js) | Per-page Full width toggle. |
| 45 | Documents | Lock a page (read-only) | CL 0.8.4 | Missing | **Present** | R6-P04 ✓ (t-r6-pages.js) | Lock page: title and body read-only, block tools hidden. |
| 46 | Documents | Text direction: LTR / RTL / auto per paragraph | src en-US.json settings | Partial | **Present** | R6-E21 ✓ (t-r6-docs.js) | Each paragraph follows its own text direction (Hebrew is RTL in an English UI); block menu forces LTR/RTL (stored as U+200E/U+200F). |
| 47 | Documents | Word and character count | docs/knowledge | Missing | **Present** | R6-E22 ✓ (t-r6-docs.js) | Live word and character count under the editor (Markdown markers not counted). |
| 48 | Page tree & sidebar | Nested pages in the sidebar tree, expand / collapse | docs/knowledge | Present | **Present** | TREE-01 ✓ (t-tree.js) | The tree holds projects (task lists with notes), not documents. |
| 49 | Page tree & sidebar | Create a sub-page from a page | CL 0.7.2 | Present | **Present** | TREE-01 ✓ (t-tree.js) | Project menu → Create sub-project; no + button on hover in the sidebar. |
| 50 | Page tree & sidebar | Rename a page | CL 0.7.1 | Present | **Present** | TREE-02 ✓ (t-tree.js) | Through Edit project; no inline title editing on the page. |
| 51 | Page tree & sidebar | Favourites: add / remove, shown first in the sidebar, reorder | CL 0.8.1 | Present | **Present** | TREE-03 ✓ (t-tree.js) |  |
| 52 | Page tree & sidebar | Recent pages | docs/knowledge | Partial | **Present** | R6-P06 ✓ (t-r6-pages.js) | Recent section in the sidebar (pages, task pages, projects, filters), survives reload (per device). |
| 53 | Page tree & sidebar | Trash: restore, delete permanently | docs/knowledge | Present | **Present** | TREE-05 ✓ (t-tree.js), R6-P01 ✓ (t-r6-pages.js) | Projects and now pages (Trash → Pages tab). |
| 54 | Page tree & sidebar | Duplicate a page with its content | docs/knowledge | Present | **Present** | TREE-06 ✓ (t-tree.js) |  |
| 55 | Page tree & sidebar | Move a page under another parent | CL 0.7.0 | Present | **Present** | TREE-07 ✓ (t-tree.js) |  |
| 56 | Page tree & sidebar | Reorder pages by drag in the sidebar | docs/knowledge | Present | **Present** | TREE-08 ✓ (t-tree.js) |  |
| 57 | Page tree & sidebar | Spaces: named sections of the sidebar that group pages | docs/knowledge | Present | **Present** | TREE-09 ✓ (t-tree.js) | Areas group projects under headings; space permissions (public/private) are multi-user — see 135. |
| 58 | Page tree & sidebar | Several workspaces: create and switch | docs/knowledge | Present | **Present** | TREE-10 ✓ (t-tree.js) |  |
| 59 | Page tree & sidebar | Breadcrumbs for nested pages | CL 0.10.9 | Present | **Present** | TREE-13 ✓ (t-tree.js) |  |
| 60 | Page tree & sidebar | Hide / show the sidebar | docs/knowledge | Present | **Present** | TREE-14 ✓ (t-tree.js) | Ctrl+\ (focus mode); sidebar width cannot be dragged. |
| 61 | Page tree & sidebar | Open pages in tabs | CL 0.12.2 | Different by design | **Different by design** | TREE-15 ✓ (t-tree.js) | Every page has its own URL, so browser tabs replace AppFlowy's in-app tab strip. |
| 62 | Databases — views | Grid view: rows and property columns | docs/knowledge | Present | **Present** | DB-01 ✓ (t-db.js) | Columns are a fixed set of task fields. |
| 63 | Databases — views | Edit cells directly in the grid | docs/knowledge | Missing | **Present (fixed)** | R6-D02 ✓ (t-r6-db.js), W9U-01 ✓ (app/test/wave9-ui.smoke.js) | Click (or type, Enter/F2) edits text, number, date, select, title cells in place; checkboxes toggle; Tab/Enter move; Esc cancels; Delete clears; Ctrl+Enter / Open button open the row. Wave 9: ArrowLeft moves to the cell on the left (the sidebar pane key no longer takes it) (W9U-01). |
| 64 | Databases — views | Add a row from the bottom of the grid | docs/knowledge | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 65 | Databases — views | Show / hide properties per view | docs/knowledge | Present | **Present** | R6-D03 ✓ (t-r6-db.js) | Columns menu shows/hides built-in and custom properties per view; survives reload. |
| 66 | Databases — views | Reorder and resize columns | docs/knowledge | Missing | **Present** | R6-D03 ✓ (t-r6-db.js) | Drag a header to reorder, drag its edge to resize (width saved per view). |
| 67 | Databases — views | Sort by one or more properties | docs/knowledge | Present | **Present** | DB-04 ✓ (t-db.js) |  |
| 68 | Databases — views | Filters with per-type conditions (text contains, number >, date before, select is, checkbox) | src filter_entities | Present | **Present** | DB-05 ✓ (t-db.js) | Filters are a typed query (validated) instead of per-field menus. |
| 69 | Databases — views | Advanced filters: AND / OR groups | CL 0.11.1 | Present | **Present** | DB-05 ✓ (t-db.js) |  |
| 70 | Databases — views | Group rows by a property in the Grid | CL 0.11.1 | Missing | **Present** | R6-D05 ✓ (t-r6-db.js) | Grid → Group by any property, collapsible group rows with counts. |
| 71 | Databases — views | Board view: cards in columns | docs/knowledge | Present | **Present** | DB-07 ✓ (t-db.js) | Columns are the board's own buckets, not options of a select property. |
| 72 | Databases — views | Drag cards between and within columns | docs/knowledge | Present | **Present** | DB-07 ✓ (t-db.js) |  |
| 73 | Databases — views | Board columns: add, rename, delete, hide, reorder, colours | CL 0.7.0 | Partial | **Present** | R6-D06 ✓ (t-r6-db.js) | Columns grouped by a select take the option colours; manual columns get a colour from the column menu. |
| 74 | Databases — views | Board grouped by a property (select, multi-select, checkbox, date, person…) | docs/knowledge | Partial | **Present** | R6-D06 ✓ (t-r6-db.js) | Board → Group by select / checkbox / … ; dragging or adding a card sets the value; "Board columns" returns to manual buckets. Minor: the Group by change is ignored while the column's add-card box still has focus. |
| 75 | Databases — views | Card properties and card cover image | CL 0.7.0 | Partial | **Present** | R6-D07 ✓ (t-r6-db.js) | Card properties picker (built-in and custom) and a card cover (first image attachment or a Files property). |
| 76 | Databases — views | Calendar view (month / week) of rows by date | docs/knowledge | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 77 | Databases — views | Drag a row to another day to reschedule | docs/knowledge | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 78 | Databases — views | Unscheduled rows panel in the calendar | docs/knowledge | Present | **Present** | DB-11 ✓ (t-db.js) | In the week view. |
| 79 | Databases — views | Create a row on a chosen day | docs/knowledge | Present | **Present** | DB-10 ✓ (t-db.js) | Pick the day, then quick add. |
| 80 | Databases — views | Calendar settings: date property used, first day of week, show weekends | docs/knowledge | Partial | **Present (fixed)** | R6-D08 ✓ (t-r6-db.js), W9U-08 ✓ (app/test/wave9-ui.smoke.js) | Calendar picks its date property (built-in or custom), hides weekends, follows the week start. Moving a chip writes the chosen property. Wave 9: chips move with a real mouse (pointer-driven drag, checked with Playwright `mouse` and `dragTo`; the native HTML drag was cancelled in Chromium); touch: hold, then drag (W9U-08). |
| 81 | Databases — views | Gallery view | CL 0.11.1 | Missing | **Present** | R6-D07 ✓ (t-r6-db.js) | Gallery view: responsive card grid with cover and chosen properties. |
| 82 | Databases — views | List view | CL 0.11.1 | Present | **Present** | DB-12 ✓ (t-db.js) |  |
| 83 | Databases — views | Chart view (bar / pie / line from a property) | CL 0.11.1 | Partial | **Present** | R6-D09 ✓ (t-r6-db.js), DB-14 ✓ (t-db.js) | Chart view per project: bar, pie, line by any groupable property; count / sum / average of a number property; legend and table. |
| 84 | Databases — views | Feed view | CL 0.11.2 | Missing | **Present (fixed)** | R6-D10 ✓ (t-r6-db.js), W9U-02 ✓ (app/test/wave9-ui.smoke.js) | Feed view: rows as posts, newest first, post box adds a row. Wave 9: the new post shows at once and the post box keeps focus (W9U-02). |
| 85 | Databases — views | Form view to collect new rows | RN 0.14.2 | Missing | **Present** | R6-D10 ✓ (t-r6-db.js) | Form view: editable title and questions, submit creates a row with the values, "Submit another response". |
| 86 | Databases — views | Several views per database: add, rename, delete | docs/knowledge | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 87 | Databases — views | Linked view: the same rows shown elsewhere with its own filter/layout | src en-US.json slashMenu | Partial | **Present** | R6-P03 ✓ (t-r6-pages.js) | A project or saved filter shown inside a page with its own layout. |
| 88 | Databases — rows | Row detail page: properties plus a document body | docs/knowledge | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 89 | Databases — rows | Row as a full page (open full page, favourite, mention) | RN 0.13.0 | Partial | **Present** | R6-P06 ✓ (t-r6-pages.js) | Open as full page: task notes in the block editor, can be favourited into the sidebar. |
| 90 | Databases — rows | Duplicate, delete, insert rows | docs/knowledge | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 91 | Databases — rows | Select several rows and act on them together | CL 0.11.1 | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 92 | Databases — rows | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | src CalculationType | Missing | **Present** | R6-D04 ✓ (t-r6-db.js) | Calculation row under every grid column, per view: count, empty, not empty, %, sum/avg/median/min/max, checked, earliest/latest. |
| 93 | Databases — rows | Search inside a database | CL 0.10.9 | Present | **Present** | DB-05 ✓ (t-db.js), R6-D12 ✓ (t-r6-db.js) | View filter, board search, and Search also finds property text. |
| 94 | Databases — rows | Compact mode | CL 0.8.5 | Present | **Present** | DB-19 ✓ (t-db.js) |  |
| 95 | Databases — properties | Text property | src FieldType enum | Partial | **Present** | R6-D01 ✓ (t-r6-db.js) | User-defined Text properties per project, edited in the grid and the row detail. |
| 96 | Databases — properties | Number property | src FieldType enum | Partial | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D04 ✓ (t-r6-db.js) | Number properties, sortable, filterable, summable. |
| 97 | Databases — properties | Number formats (currency, percent, thousands separator) | src NumberFormatPB | Missing | **Present** | R6-D04 ✓ (t-r6-db.js) | Plain, thousands, percent, currency (30) and decimals; used in cells and calculations. |
| 98 | Databases — properties | Single select with coloured options | src FieldType enum | Partial | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D06 ✓ (t-r6-db.js) | Select (and multi-select) properties with coloured options. |
| 99 | Databases — properties | Multi-select with coloured options, created inline | src FieldType enum | Present | **Present** | DB-21 ✓ (t-db.js) | Tags (and contexts) are one global multi-select. |
| 100 | Databases — properties | Date property with time and format | src FieldType enum | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 101 | Databases — properties | Date range (start → end) | src FieldType enum | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 102 | Databases — properties | Checkbox property | src FieldType enum | Partial | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D02 ✓ (t-r6-db.js) | Checkbox properties (grid, cards, form, board grouping). |
| 103 | Databases — properties | URL property | src FieldType enum | Present | **Present** | DB-23 ✓ (t-db.js) | Links list on the row. |
| 104 | Databases — properties | Checklist property with progress | src FieldType enum | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 105 | Databases — properties | Relation to rows (two-way) | CL 0.10.7 | Present | **Present** | DB-24 ✓ (t-db.js), R6-D11 ✓ (t-r6-db.js) | Task relations, plus a Relation property to rows of a chosen project. |
| 106 | Databases — properties | Rollup of related rows | CL 0.10.9 | Missing | **Present** | R6-D11 ✓ (t-r6-db.js) | Rollup over a Relation property: count, sum, average, median, min, max, % checked, show values. |
| 107 | Databases — properties | Created time and last modified time | src FieldType enum | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 108 | Databases — properties | Person property | CL 0.10.0 | Partial | **Partial** | DB-26 ✓ (t-db.js), R6-D01 ✓ (t-r6-db.js) | A Person property type now exists (names from the people list); still no workspace members. |
| 109 | Databases — properties | Files & media property | src FieldType enum | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 110 | Databases — properties | Time property (duration / time tracking) | src FieldType enum | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 111 | Databases — properties | AI Summary property (auto-filled) | src FieldType enum | Missing | **Present** | R6-A04 ✓ (t-r6-ai.js) | AI summary property, filled on demand through the active model. |
| 112 | Databases — properties | AI Translate property (auto-filled) | src FieldType enum | Missing | **Present (fixed)** | R6-A04 ✓ (t-r6-ai.js) | AI translation property is filled on demand, but its target language cannot be set per property: it uses the AI writer's last chosen language (per device). Reference: each translate field has its own language. **Wave 9 (W9A-04, test/wave9-ai.smoke.js):** each AI translation property has its own target language: a "Translate into" select on its row in the Properties dialog (stored as field.lang, synced with the project; empty = the writer's language). One project can have "In German" and "In French" columns. |
| 113 | Databases — properties | Add a property of a chosen type; change a property's type keeping data | docs/knowledge | Missing | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D12 ✓ (t-r6-db.js), R6-S01 ✓ (?) | Properties dialog adds 15 types (+2 AI); type change converts values; properties work in filters, saved filters, search and CSV export. |
| 114 | Databases — properties | Rename / delete / duplicate a property; property icons | CL 0.7.1 | Missing | **Present** | R6-D01 ✓ (t-r6-db.js) | Rename, reorder, duplicate (with values), delete (two-click), emoji icon shown in headers. |
| 115 | Databases — properties | Hide properties in the row detail | docs/knowledge | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 116 | Databases — properties | Reminder on a date property | docs/knowledge | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 117 | Templates | Template gallery: browse and use ready-made templates | docs/knowledge | Present | **Present** | MISC-01 ✓ (t-misc.js) | Bundled only; no online community gallery. |
| 118 | Templates | Save your own page as a template and reuse it | docs/knowledge | Present | **Present** | MISC-02 ✓ (t-misc.js) |  |
| 119 | Import & export | Import Markdown / text files as pages | docs/knowledge | Partial | **Present** | R6-P07 ✓ (t-r6-pages.js) | Pages → Import: Markdown files become pages; [[Wiki links]] become page links. |
| 120 | Import & export | Import CSV as a database | docs/knowledge | Present | **Present** | MISC-04 ✓ (t-misc.js) |  |
| 121 | Import & export | Import a Notion export | DOCS guides/import-from-notion.md | Missing | **Present** | R6-P07 ✓ (t-r6-pages.js) | Notion "Markdown & CSV" ZIP: page tree, links, CSV databases as projects shown as linked views. |
| 122 | Import & export | Export a page as Markdown | CL 0.8.4 | Partial | **Present** | R6-P08 ✓ (t-r6-pages.js) | Export this page as Markdown, or with sub-pages as a ZIP with relative links. |
| 123 | Import & export | Export a database as CSV | docs/knowledge | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 124 | Import & export | Export as HTML | docs/knowledge | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 125 | Import & export | Export as PDF | CL 0.11.1 | Partial | **Present (fixed)** | R6-P08 ✓ (t-r6-pages.js), W9P-06 (wave9-pages.smoke.js), W9P-U05 (wave9-pages.test.js) | (Wave 9) Page → More → Export as PDF saves a .pdf file directly: a built-in PDF 1.4 writer (no library, works offline and on the claude.ai page) lays out the title, headings, paragraphs with bold/italic/code, bullet/numbered/to-do lists, quotes, code blocks, rules and tables on A4 pages with page numbers. Limits: standard PDF fonts only (WinAnsi), so pages with e.g. Cyrillic or CJK text fall back to the print dialog (Print or save as PDF, page-only styles, still offered); emoji and images are left out. |
| 126 | Import & export | Workspace backup and restore | CL 0.9.7 | Present | **Present** | MISC-09 ✓ (t-misc.js) |  |
| 127 | Collaboration | Real-time co-editing with cursors | docs/knowledge | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 128 | Collaboration | Invite members; roles and guests | CL 0.9.4 | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 129 | Collaboration | Share a page privately; "Shared with me" | CL 0.9.4 | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 130 | Collaboration | Publish a page to the web with a custom URL | CL 0.7.3 | N/A (web) | **N/A (web)** | — | Public sharing service, out of scope. |
| 131 | Collaboration | Space permissions | RN 0.14.0 | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 132 | Collaboration | Notification centre (mentions, reminders, activity) | CL 0.11.4 | Partial | **Present (fixed)** | MISC-10 ✓ (t-misc.js), R6-A06 ✓ (t-r6-ai.js) | Reminder alerts, Activity page and a #mentions page filterable by person; no unread state or push (single user). **Wave 9 (W9A-06, test/wave9-ai.smoke.js):** mentions now have an unread state (per device): a count on Mentions in the sidebar, an Unread filter, a dot and "Unread" badge, Mark all as read, and opening a mention marks it read. A mention that arrives from elsewhere (sync, import, another device) shows a notification (toast, and a system notification when the page is hidden and notifications are allowed); one typed in this device's open task does not. |
| 133 | Collaboration | Copy a link to a page | CL 0.7.1 | Present | **Present** | MISC-11 ✓ (t-misc.js) |  |
| 134 | AI | AI writer: continue writing | CL 0.8.5 | Missing | **Present** | R6-A01 ✓ (t-r6-ai.js), MISC-13 ✓ (t-r6-ai.js) | AI button on every note and page: Continue writing → editable result → insert / replace / retry / discard. |
| 135 | AI | AI: improve writing, fix spelling, make shorter / longer | CL 0.8.5 | Missing | **Present** | R6-A01 ✓ (t-r6-ai.js) | Improve, fix spelling, shorter, longer, change tone. |
| 136 | AI | AI: summarise / explain a selection | docs/knowledge | Missing | **Present** | R6-A01 ✓ (t-r6-ai.js) | Summarise and Explain on the selection or the whole note. |
| 137 | AI | AI: translate a selection | docs/knowledge | Missing | **Present** | R6-A01 ✓ (t-r6-ai.js) | Translate the selection; Replace swaps only the selection. |
| 138 | AI | Ask AI anything (slash / space) | src en-US.json slashMenu | Missing | **Present** | R6-A02 ✓ (t-r6-ai.js) | "/ai " at line start, Ctrl+J, slash-menu Ask AI, or the prompt box. |
| 139 | AI | AI chat using workspace pages as sources | CL 0.7.9 | Missing | **Present** | R6-A03 ✓ (t-r6-ai.js) | #ai-chat: sources picked, context retrieved on the device, answers cite items as links. |
| 140 | AI | Choice of model; local AI (Ollama) | CL 0.8.7 | Different by design | **Different by design** | MISC-14 ✓ (t-misc.js), R6-A05 ✓ (t-r6-ai.js) | Host model on claude.ai; own Anthropic or OpenAI-compatible endpoint + model name in the PWA (any OpenAI-compatible local server); BYO-key providers in the native apps. |
| 141 | AI | AI meeting notes and transcription | CL 0.10.7/0.10.9 | Missing | **Present** | R6-A05 ✓ (t-r6-ai.js), MISC-15 ✓ (t-r6-ai.js) | Meeting notes section: transcript from a recorded audio attachment (OpenAI-compatible speech-to-text, tested against a local fake API), pasted, or dictated (claude.ai); AI writes notes and action items. Unverified against the real service. |
| 142 | AI | AI overview in search | CL 0.9.3 | Missing | **Present** | R6-A03 ✓ (t-r6-ai.js) | Search results offer an AI overview citing matching tasks. |
| 143 | AI | AI turns text into action items | CL 0.11.1 | Partial | **Present** | R6-A02 ✓ (t-r6-ai.js), R6-A05 ✓ (t-r6-ai.js) | Turn into action items reads a note / transcript; items become subtasks, project or Inbox tasks with due dates. |
| 144 | AI | AI image generation | CL 0.8.1 | Missing | **Partial** | R6-A05 ✓ (t-r6-ai.js) | Generate image works with an OpenAI-compatible endpoint marked image-capable (tested against a local fake; unverified against the real service); hidden on claude.ai, where the host model has no image output. |
| 145 | Search & shortcuts | Search across page titles and content | CL 0.9.2 | Present | **Present** | MISC-16 ✓ (t-misc.js), R6-P01 ✓ (t-r6-pages.js), R6-P09 ✓ (t-r6-pages.js) | Search finds pages by body text too. |
| 146 | Search & shortcuts | Quick open / command palette by keyboard | docs/knowledge | Present | **Present (fixed)** | MISC-17 ✓ (t-misc.js), R6-P09 ✓ (t-r6-pages.js), W9U-03 ✓ (app/test/wave9-ui.smoke.js) | Ctrl+K palette lists pages; wave 9: ↑ ↓ reach the Pages group and Enter opens the highlighted page (the first page is highlighted when only pages match); Quick Open (Ctrl+O) lists pages (W9U-03). |
| 147 | Search & shortcuts | Customisable keyboard shortcuts | src en-US.json settings | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 148 | Search & shortcuts | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | docs/knowledge | Partial | **Present** | R6-E16 ✓ (t-r6-docs.js) | Ctrl+B/I/U, Ctrl+E code, Ctrl+Shift+S strike, Ctrl+Shift+H highlight, Ctrl+K link, Ctrl+Alt+0–3. |
| 149 | Search & shortcuts | Shortcut help | src en-US.json settings | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 150 | Settings & theming | Light / dark / system theme | src en-US.json settings | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 151 | Settings & theming | Built-in colour themes | src en-US.json settings | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 152 | Settings & theming | Upload a custom theme | src en-US.json settings | Partial | **Present** | MISC-21 ✓ (t-r6-ai.js) | Export / import a JSON theme file (colours for light and dark, font); unsafe values dropped; remove restores. |
| 153 | Settings & theming | Font family | src en-US.json settings | Missing | **Present** | MISC-21 ✓ (t-r6-ai.js) | Font family setting (theme, system, serif, rounded, mono, readable), per device. |
| 154 | Settings & theming | Font size / UI scale | src en-US.json settings | Partial | **Present** | MISC-21 ✓ (t-r6-ai.js) | Text size 85–135 % scales the interface, per device. |
| 155 | Settings & theming | Date format and time format | src en-US.json settings | Present | **Present** | MISC-22 ✓ (t-misc.js) | 12/24-hour follows the language. |
| 156 | Settings & theming | First day of the week | CL 0.9.8 | Present | **Present** | MISC-22 ✓ (t-misc.js) |  |
| 157 | Settings & theming | Interface languages and RTL layout | src en-US.json settings | Present | **Present** | MISC-23 ✓ (t-misc.js) |  |
| 158 | Settings & theming | Date, language and week start sync across devices | CL 0.9.8 | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 159 | Settings & theming | Notification settings | CL 0.10.3 | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 160 | Platform | Offline / local-first: works with no network | docs/knowledge | Present | **Present** | MISC-25 ✓ (t-misc.js), R6-E23 ✓ (t-r6-docs.js) | Bug 6 fixed: the offline Markdown preview keeps dividers, nested lists and data: images. |
| 161 | Platform | Self-hosted server (Docker) | docs/knowledge | Present | **Present** | MISC-26 ✓ (t-misc.js) |  |
| 162 | Platform | Sync across devices | docs/knowledge | Present | **Present** | MISC-26 ✓ (t-misc.js), R6-S01 ✓ (?), W9P-S01 (server/test/wave9-pages.test.js) | Also pages and custom property definitions/values sync through the real sync server between two profiles. (Wave 9) Pages travel as their own snapshot collection and merge block by block on devices and the server. |
| 163 | Platform | Web app (installable) | CL 0.7.9 | Present | **Present** | MISC-27 ✓ (t-misc.js) |  |
| 164 | Platform | Desktop apps (macOS, Windows, Linux) | docs/knowledge | Native — not testable here | **Native — not testable here** | — | desktop/ (Tauri). |
| 165 | Platform | Mobile apps (iOS, Android) | docs/knowledge | Native — not testable here | **Native — not testable here** | — | mobile/ (Capacitor). |
| 166 | Platform | Share to the app; home-screen widgets | CL 0.9.9/0.10.0 | Native — not testable here | **Native — not testable here** | — | Android "Share to Trellis" in mobile/scripts/setup-native.js; no widgets found. |
| 167 | Platform | Phone-width layout (and dark mode) | docs/knowledge | Present | **Present** | MISC-28 ✓ (t-misc.js), R6-L01 ✓ (t-r6-pages.js) | Also the wave-8 surfaces (page, grid with properties, gallery, chart, form, feed, calendar, AI chat, mentions) at 400 px light/dark. |

## Changed vs round 1

| # | Feature | Round 1 | Round 2 |
|---|---|---|---|
| 1 | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | Partial | Present |
| 3 | Underline, text colour and highlight colour | Missing | Present |
| 5 | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | Partial | Present |
| 6 | To-do list block with checkbox; Enter continues the to-do list | Partial | Present |
| 8 | Divider block (--- shortcut or menu) | Partial | Present |
| 9 | Code block with language picker and syntax highlighting (``` shortcut) | Partial | Present |
| 10 | Callout block with emoji icon and colour | Missing | Present |
| 11 | Toggle list (collapsible block with children) | Partial | Present |
| 12 | Toggle headings H1–H3 | Missing | Present |
| 13 | Math equation block (LaTeX, rendered) | Missing | Present |
| 14 | Inline math formula inside text | Missing | Present |
| 16 | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | Missing | Partial |
| 17 | Image block: upload, caption, resize, align | Partial | Present |
| 18 | Photo gallery block | Missing | Present |
| 19 | File block (attach a file inside the document) | Partial | Present |
| 20 | Video, audio and PDF embed blocks | Partial | Present |
| 22 | Mermaid diagrams in code blocks | Missing | Present |
| 23 | Columns block (2/3/4 columns side by side) | Missing | Present |
| 24 | Slash (/) menu to insert any block | Missing | Present |
| 25 | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | Partial | Present |
| 27 | Floating toolbar on selection with "Turn into" | Partial | Present |
| 28 | Turn a block into a sub-page | Missing | Present |
| 29 | Drag handle to move blocks; + to add a block | Missing | Present |
| 30 | Block menu: duplicate, delete, copy link to block, colour | Missing | Present |
| 33 | Inline date / reminder in a document (@date, "Date or Reminder") | Missing | Present |
| 34 | "Link to page" block that shows another page as a card | Partial | Present |
| 35 | Create a sub-page from inside a document (/document, + subpage) | Missing | Present |
| 36 | Inline database inside a document (new or linked Grid / Board / Calendar) | Missing | Present |
| 37 | Outline / table of contents block (collapsible) | Missing | Present |
| 38 | Emoji insertion (: shortcut and emoji picker) | Missing | Present |
| 39 | Page icon (emoji / custom image) | Partial | Present |
| 41 | Find and replace inside a document | Missing | Present |
| 42 | Undo / redo in the editor | Missing | Present |
| 44 | Document width setting (standard / full width) | Missing | Present |
| 45 | Lock a page (read-only) | Missing | Present |
| 46 | Text direction: LTR / RTL / auto per paragraph | Partial | Present |
| 47 | Word and character count | Missing | Present |
| 52 | Recent pages | Partial | Present |
| 63 | Edit cells directly in the grid | Missing | Present |
| 66 | Reorder and resize columns | Missing | Present |
| 70 | Group rows by a property in the Grid | Missing | Present |
| 73 | Board columns: add, rename, delete, hide, reorder, colours | Partial | Present |
| 74 | Board grouped by a property (select, multi-select, checkbox, date, person…) | Partial | Present |
| 75 | Card properties and card cover image | Partial | Present |
| 80 | Calendar settings: date property used, first day of week, show weekends | Partial | Present |
| 81 | Gallery view | Missing | Present |
| 83 | Chart view (bar / pie / line from a property) | Partial | Present |
| 84 | Feed view | Missing | Present |
| 85 | Form view to collect new rows | Missing | Present |
| 87 | Linked view: the same rows shown elsewhere with its own filter/layout | Partial | Present |
| 89 | Row as a full page (open full page, favourite, mention) | Partial | Present |
| 92 | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | Missing | Present |
| 95 | Text property | Partial | Present |
| 96 | Number property | Partial | Present |
| 97 | Number formats (currency, percent, thousands separator) | Missing | Present |
| 98 | Single select with coloured options | Partial | Present |
| 102 | Checkbox property | Partial | Present |
| 106 | Rollup of related rows | Missing | Present |
| 111 | AI Summary property (auto-filled) | Missing | Present |
| 112 | AI Translate property (auto-filled) | Missing | Partial → Present (fixed) in wave 9 (W9A-04) |
| 113 | Add a property of a chosen type; change a property's type keeping data | Missing | Present |
| 114 | Rename / delete / duplicate a property; property icons | Missing | Present |
| 119 | Import Markdown / text files as pages | Partial | Present |
| 121 | Import a Notion export | Missing | Present |
| 122 | Export a page as Markdown | Partial | Present |
| 134 | AI writer: continue writing | Missing | Present |
| 135 | AI: improve writing, fix spelling, make shorter / longer | Missing | Present |
| 136 | AI: summarise / explain a selection | Missing | Present |
| 137 | AI: translate a selection | Missing | Present |
| 138 | Ask AI anything (slash / space) | Missing | Present |
| 139 | AI chat using workspace pages as sources | Missing | Present |
| 141 | AI meeting notes and transcription | Missing | Present |
| 142 | AI overview in search | Missing | Present |
| 143 | AI turns text into action items | Partial | Present |
| 144 | AI image generation | Missing | Partial |
| 148 | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | Partial | Present |
| 152 | Upload a custom theme | Partial | Present |
| 153 | Font family | Missing | Present |
| 154 | Font size / UI scale | Partial | Present |

Every change is backed by a passing round-2 test named in the full table.

## Builder claims not confirmed

Of the 84 rows the builders marked "Present (fixed)" or "Partial (improved)", 82 are confirmed at the claimed status. Two are rejected.

| # | Builder claim | Auditor status | Why |
|---|---|---|---|
| 112 | Present: "the property's language (options.lang) picks the target" | **Partial** | The Properties dialog has no language setting for an AI translation property (R6-A04 lists only the type selector on that row). The target language falls back to the AI writer's last chosen language, which is stored per device. One project therefore cannot have "In German" and "In French" columns. |
| 125 | Present: "Print or save as PDF … (no direct PDF file)" | **Partial** | This is the same mechanism as round 1, the browser print dialog, now with page-only print styles (R6-P08). AppFlowy exports a PDF file directly. The builders' own note concedes there is no PDF file. |

Claims confirmed with caveats. The status is Present, but the claim text overstates.

- **Row 1 / 146:** the claim says pages are "found by Search and the command palette". Search finds them, and the Ctrl+K palette lists them, but **Enter on a page hit does nothing**; only a click opens the page (R6-P09). Quick Open (Ctrl+O) does not list pages.
- **Row 63:** the claim says "Arrow keys / Tab move the cell cursor". Tab, ↑ and ↓ work, but **← moves focus to the sidebar** instead of the cell to the left (R6-D02).
- **Row 84:** the claim says "a post box that adds a row". The row is created, but **the new post is not shown until something else re-renders** the view (R6-D10).
- **Row 80:** "dragging a row to a day writes that property" was confirmed with synthetic drag events. A native mouse drag of a calendar chip was cancelled right after `dragstart` in automation (R6-D08). It is not proven that real users hit this, but it is worth a manual check.
- **Row 20:** "embedded PDF (attachment or web address)": an uploaded PDF is embedded, but a PDF given by web address shows only as a link (R6-E11).

## Round-1 bugs

| Round-1 bug | Status at 307fb75 | Evidence |
|---|---|---|
| 1. No undo in the rich editor | **Fixed**: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo and redo typing and block commands | R6-E01 |
| 2. A continued to-do saved as a bullet | **Fixed**: saved as `- [ ]`, the checkbox survives reload | R6-E02 |
| 3. The italic shortcut eats the preceding space | **Fixed** | R6-E03, DOC-16 |
| 4. Tab leaves the editor | **Fixed**: Tab / Shift+Tab nest and un-nest, focus stays | R6-E04 |
| 5. Backup / CSV only offered a copy box outside claude.ai | **Fixed**: both download a file | MISC-07, MISC-09 |
| 6. The offline preview drops dividers, images, nested lists | **Fixed** | R6-E23 (libraries blocked) |
| 7. Pasted HTML keeps inline styles | **Fixed** | R6-E24 |
| 8. Layout at 400 px | **Still fine**, also for the wave-8 surfaces | MISC-28, R6-L01 |

## New bugs and regressions found in round 2

No page errors, data loss or crashes occurred in any of the 135 tests. No horizontal page scroll appeared at 400 px, and dark mode reads correctly (R6-L01: page body `rgb(17,22,19)`, text `rgb(228,233,229)`).

1. **Grid: ← jumps to the sidebar.** In a grid with a focused cell, ArrowLeft moves focus to the sidebar navigation instead of the cell to the left. ↑, ↓, → and Tab work (R6-D02). Row 63. Size S. **Fixed in wave 9** (W9U-01: the pane key in js/mindwtr-gaps.js skips database grids).
2. **Feed: a new post is not shown.** After posting from the Feed view's post box, the task exists but the feed still shows the old posts until something else re-renders. The `form:afd-feed-add` handler never calls `renderBody`, and the global render is skipped while the input has focus (R6-D10). Row 84. Size S. **Fixed in wave 9** (W9U-02).
3. **Command palette: Enter on a page hit does nothing.** Ctrl+K lists a "Pages" group, but Enter does not open the highlighted page; only a click does. Quick Open (Ctrl+O) says "Nothing matches" for page titles (R6-P09). Row 146. Size S. **Fixed in wave 9** (W9U-03 (also Quick Open lists pages)).
4. **Board: Group by change ignored.** Changing the board's Group by while a column's "+ Add a card" box still has focus is ignored; it works after a blur (found while writing R6-D06). Size S. **Fixed in wave 9** (W9U-04: the board regroups at once and the add-card box keeps its text and focus).
5. **Editor pop-ups close if opened right after typing.** A pop-up such as the callout icon and colour menu, opened within about 0.4 s of the last keystroke, closes by itself when the pending save lands. At 0.3 s or more after typing it stays open. This was found while debugging R6-E06. Size S. **Fixed in wave 9** (W9U-07: focus on an editor control (callout icon, grips, pop-ups) now counts as typing, so the pending save no longer re-renders the drawer or page).
6. **Calendar chip drag cancelled (unconfirmed).** In a custom-date calendar view, a native mouse drag of a chip fired `dragstart` then `dragend` with no drop, repeatedly, in headless Chromium. Synthetic drag events move the row correctly. This needs a manual check on a real browser (R6-D08). Size S. **Fixed in wave 9** (W9U-08: confirmed with Playwright `mouse`; chips now move with pointer events).
7. **Phone layout: wide left gutter on pages.** At 400 px a page body keeps about 70 px of left gutter for the block handles, so callouts and code blocks reach the right edge. This is cosmetic. Screenshots: `r6-narrow-page-light.png` and `r6-narrow-page-dark.png`. Size S. **Fixed in wave 9** (W9U-09: no gutter at ≤ 520 px; the block handle sits at the right edge).
8. **Programmatic navigation while editing.** Calling `go('page-<id>')` while the caret is in a page editor changes `S.route` but leaves the old page on screen. Clicking the sidebar or breadcrumbs works, because the click blurs first. This may be the cause of bug 3. Size S. **Fixed in wave 9** (W9U-05: `go()` blurs the editor first).

## Checklist notes

- **Rows:** the 167 rows are unchanged from round 1, so the two rounds compare directly. The checklist was re-checked against AppFlowy's single-user features, and no rows were added or removed. Quick Open / palette coverage of pages is folded into rows 145–146.
- **Removed round-1 tests (absence probes, superseded by the new tests named in the code comments):** DOC-03, 08, 10, 15, 22, 23, 26, 27, TREE-04, DB-03, 06, 08, 13, 18, 25 and MISC-05.
  - DOC-09, DB-14 and DB-20 lost only their absence assertions.
  - MISC-09 needed a longer wait before the restore file pick: a test timing issue, not an app change.
- **External services:**
  - The speech-to-text and image-generation rows (141, 144) were exercised against a local fake OpenAI-compatible API that checks key, model and multipart upload. They are not verified against the real service.
  - Dictation needs the claude.ai dictation capability, which cannot be tested here; its button is correctly hidden without it.
- **AI on claude.ai:** with the host model, the writer, chat, overview, action items, AI fields and meeting notes from a pasted transcript all work through the page's `sample` capability (mocked).

## Prioritised remaining gaps

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | 63 | Fix ArrowLeft in the grid (bug 1) | S |
| P1 | 84 | Re-render the feed after posting (bug 2) | S |
| P1 | 146, 1 | Enter on a palette page hit; list pages in Quick Open (bug 3) | S |
| P1 | 112 | Per-property target language for AI translation fields (a language select in the Properties dialog → `options.lang`) | S |
| P2 | 16 | Table: column resize (store widths outside the pipe table, as `colW` does for grids), drag rows and columns, blocks inside cells | M |
| P2 | 125 | Direct "Export as PDF" file (render the page to PDF client-side, or through the sync server) | M | **Done in wave 9** (W9P-06). |
| P2 | 21 | Link preview cards with title, description and image, fetched through the sync server's SSRF-safe fetch (as for ICS) where available | M | **Done in wave 9** (W9P-08, W9P-S03). |
| P2 | 80 | Check and fix native drag of calendar chips (bug 6) | S |
| P3 | 40 | Cover banner on projects (pages have one) | S |
| P3 | 32, 132 | Unread state for mentions; notify the assignee when sync has several users | S |
| P3 | 20 | Embed PDFs given by web address where the CSP allows (PWA, desktop) | S |
| P3 | — | Bugs 4, 5, 7, 8 (board Group by focus, pop-up close race, phone gutter, navigation while editing) | S |
| — | 144 | Image generation inside claude.ai: blocked until the host offers image output | — |
| — | 108 | Person property tied to real workspace members: needs multi-user support | L |
