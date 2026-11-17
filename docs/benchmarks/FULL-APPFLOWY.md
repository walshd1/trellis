# Full benchmark: Trellis vs AppFlowy, round 3

- **Tool:** AppFlowy (appflowy.com, github.com/AppFlowy-IO/AppFlowy). It is an open-source Notion alternative with documents, databases and AI, licensed AGPL-3.0. Its docs, shipped strings and source were read for behaviour only. Nothing was copied.
- **Source basis:** docs + code. The sources are the same as in rounds 1–2: the changelog to 0.11.4, the 0.12–0.14 release notes, `flowy-database2` entities and the docs repo. The current `en-US.json` (main branch) was also checked for checklist completeness; it added rows 168–169.
- **Date:** 2026-11-17 · **Trellis commit:** `54a489e` (feat/sync-and-native, "Wave 9 complete").
  - Tested from a frozen `git archive 54a489e` copy in `fullbench/appflowy/trellis-r7/`. Nothing in /home/user/trellis was touched.
  - Round 1 tested `e8cf2f7` and its report is in `round5/`. Round 2 tested `307fb75` and its report is in `round6/FULL-APPFLOWY.md`.
- **Auditor stance:** independent. The builders' wave-9 claims in `docs/benchmarks/FULL-APPFLOWY.md` ("Present (fixed)") were treated as unverified, and every status rests on the auditor's own tests.
  - **How the tests run:** Playwright with Chromium, locale en-US, 1280×860, plus 400×860 in light and dark. Tests use a real mouse and keyboard and real downloads. PDF files are checked with `pdftotext` / `pdfinfo`. Sync, link-preview and mention tests start real sync-server processes. Any page error fails a test.
  - **AI:** the host model is mocked with `window.claude.use('sample')`, as in round 2.
- **Tests:** 159 tests in total, and 157 pass. The 2 that fail (R7-P11, R7-P12) are the evidence for the row-126 regression. All 133 round-2 tests were re-run and pass, and 26 round-3 tests are new (`t-r7.js`, ids R7-*).
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` writes `results.json`.
  - **Table builder:** `gen3.py` holds the round-3 decisions on top of `gen.py` (round 2) and `gen-r1.py`. It asserts that every Present row's tests pass.
  - **Superseded probes:** three round-2 absence probes are now notes, because the features exist and are covered by R7 tests. They are R6-E09 (table resize), R6-P05 (project cover) and R6-A06 (unread mentions).
  - **R6-P01 fix:** the backup check used `S.settings`, where pages no longer live. It now uses the app's `allWorkspacesData()`, and the real backup file is tested in R7-P11–P14.

## Score (three rounds)

| Status | Round 1 (e8cf2f7) | Round 2 (307fb75) | Round 3 (54a489e) |
|---|---|---|---|
| Present | 72 | 148 | 154 |
| Partial | 38 | 9 | 4 |
| Missing | 47 | 0 | 1 |
| Different by design | 2 | 2 | 2 |
| N/A (web) | 5 | 5 | 5 |
| Native — not testable here | 3 | 3 | 3 |
| **Total rows** | **167** | **167** | **169** |
| **Coverage** = Present ÷ (all − N/A − Native) | 72 ÷ 159 = **45.3%** | 148 ÷ 159 = **93.1%** | 154 ÷ 161 = **95.7%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (72 + 0.5 × 38) ÷ 159 = **57.2%** | (148 + 0.5 × 9) ÷ 159 = **95.9%** | (154 + 0.5 × 4) ÷ 161 = **96.9%** |

On the same 167 rows as rounds 1–2 (without the two rows added in round 3): 153 Present, 4 Partial, 0 Missing → **96.2%** strict, **97.5%** incl. partial.

## Group breakdown (round 3; round-2 coverage in brackets)

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Documents | 48 | 47 | 1 | 0 | 0 | 0 | 0 | 98% (91%) | 99% (96%) |
| Page tree & sidebar | 14 | 13 | 0 | 0 | 1 | 0 | 0 | 93% (93%) | 93% (93%) |
| Databases — views | 26 | 26 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Databases — rows | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Databases — properties | 22 | 21 | 1 | 0 | 0 | 0 | 0 | 95% (91%) | 98% (95%) |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Import & export | 8 | 7 | 1 | 0 | 0 | 0 | 0 | 88% (88%) | 94% (94%) |
| Collaboration | 7 | 2 | 0 | 0 | 0 | 5 | 0 | 100% (50%) | 100% (75%) |
| AI | 12 | 9 | 1 | 1 | 1 | 0 | 0 | 75% (82%) | 79% (86%) |
| Search & shortcuts | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Settings & theming | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Platform | 8 | 5 | 0 | 0 | 0 | 0 | 3 | 100% (100%) | 100% (100%) |

## Full table

Test outcome: ✓ = the test passed, ✗ = it failed (a ✗ on a non-Present row is the evidence for the gap). "R1" / "R2" are the earlier statuses. Every Present row's tests passed.

| # | Group | Feature (reference behaviour) | Source | R1 | R2 | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|---|---|
| 1 | Documents | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | docs/knowledge | Partial | Present | **Present** | R6-P01 ✓ (t-r6-pages.js), R6-S01 ✓ (t-r6-pages.js), DOC-01 ✓ (t-docs.js), R7-U03 ✓ (t-r7.js), R7-U08 ✓ (t-r7.js), R7-S02 ✓ (t-r7.js) | Pages are their own synced records (wave 9). Ctrl+K Enter and Quick Open (Ctrl+O) open pages (bug 3 fixed); go() while editing shows the new page (bug 8 fixed). |
| 2 | Documents | Inline formatting: bold, italic, strikethrough, inline code, link (toolbar + Ctrl+B/I) | src en-US.json slashMenu | Present | Present | **Present** | DOC-02 ✓ (t-docs.js) |  |
| 3 | Documents | Underline, text colour and highlight colour | docs/knowledge | Missing | Present | **Present** | R6-E15 ✓ (t-r6-docs.js), R6-E16 ✓ (t-r6-docs.js) | Underline, 9 text and 9 background colours (floating toolbar, block menu), ==highlight==; shown in the preview. |
| 4 | Documents | Headings H1–H3 (and turn back to text) | src en-US.json slashMenu | Present | Present | **Present** | DOC-04 ✓ (t-docs.js), DOC-17 ✓ (t-docs.js) |  |
| 5 | Documents | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | src en-US.json slashMenu | Partial | Present | **Present** | R6-E04 ✓ (t-r6-docs.js) | Tab / Shift+Tab nest bullets and numbers, focus stays in the editor; stored indented; preview nests. |
| 6 | Documents | To-do list block with checkbox; Enter continues the to-do list | src en-US.json slashMenu | Partial | Present | **Present** | R6-E02 ✓ (t-r6-docs.js) | Bug 2 fixed: continued to-dos save as "- [ ]" and keep their checkbox after reload. |
| 7 | Documents | Quote block | src en-US.json slashMenu | Present | Present | **Present** | DOC-07 ✓ (t-docs.js) |  |
| 8 | Documents | Divider block (--- shortcut or menu) | src en-US.json slashMenu | Partial | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | --- + Enter makes a divider; also /divider and a toolbar button. |
| 9 | Documents | Code block with language picker and syntax highlighting (``` shortcut) | CL 0.10.3 | Partial | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), DOC-09 ✓ (t-docs.js) | ``` + Enter, language picker (22 languages), built-in highlighting, Copy button. |
| 10 | Documents | Callout block with emoji icon and colour | src en-US.json slashMenu | Missing | Present | **Present** | R6-E06 ✓ (t-r6-docs.js), R7-U05 ✓ (t-r7.js) | /callout: coloured box, click the icon to change emoji and colour; stored as a GitHub alert. Bug 5 fixed: the icon pop-up opened 60–180 ms after typing stays open. |
| 11 | Documents | Toggle list (collapsible block with children) | src en-US.json slashMenu | Partial | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) | /toggle: title + body, the arrow folds it; stored as <details>. |
| 12 | Documents | Toggle headings H1–H3 | CL 0.7.3 | Missing | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) | Toggle heading 1–3; preview marks the heading level (data-h). |
| 13 | Documents | Math equation block (LaTeX, rendered) | src en-US.json slashMenu | Missing | Present | **Present** | R6-E08 ✓ (t-r6-docs.js), R6-E08b ✓ (t-r6-docs.js) | $$ + Enter opens a LaTeX panel with live preview; KaTeX when the CDN loads, built-in MathML otherwise. |
| 14 | Documents | Inline math formula inside text | docs/knowledge | Missing | Present | **Present** | R6-E08 ✓ (t-r6-docs.js) | $x^2$ + space becomes a formula; "$5 and $10" left alone. |
| 15 | Documents | Simple table: insert, type in cells, add rows | src en-US.json slashMenu | Present | Present | **Present** | DOC-11 ✓ (t-docs.js), R6-E09 ✓ (t-r6-docs.js) | Stored as a Markdown pipe table. |
| 16 | Documents | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | CL 0.7.8 | Missing | Partial | **Present** | R6-E09 ✓ (t-r6-docs.js), R7-E25 ✓ (t-r7.js), R7-E26 ✓ (t-r7.js) | Wave 9: drag a column edge to resize (widths in a `<!-- trellis:table widths=… -->` line, restored after reload), drag rows and columns by hover grips, Alt+Shift+arrows, bullets / to-dos / numbers inside cells (stored with <br>). Cells hold simple list lines only, not arbitrary blocks (images, code). In the narrow task drawer the table toolbar runs 16 px past the screen edge. Wave 10 (W10U-11): the toolbar is kept inside the editor and the window, and follows the table when it grows or a column is resized, so it never covers the next row. |
| 17 | Documents | Image block: upload, caption, resize, align | CL 0.10.5 | Partial | Present | **Present** | R6-E10 ✓ (t-r6-docs.js) | /image: upload, URL or attachment; click for align, width and caption; stored ![cap|50%|center](…). |
| 18 | Documents | Photo gallery block | src en-US.json slashMenu | Missing | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) | /photo gallery with add/remove; stored as a :::gallery fence. |
| 19 | Documents | File block (attach a file inside the document) | src en-US.json slashMenu | Partial | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) | /file uploads to the item and places a file block in the text. |
| 20 | Documents | Video, audio and PDF embed blocks | CL 0.10.5/0.10.7 | Partial | Present | **Present (fixed)** | R6-E11 ✓ (t-r6-docs.js), R7-X01 ✓ (t-r7.js), W10A-07 ✓ (wave10-ai.smoke.js) | Playable video and audio blocks and an embedded PDF (uploaded). A PDF given by web address shows only as a link (by design, artifact CSP). Re-checked: a PDF given by web address is still only a link. **Wave 10 (W10A-07):** a PDF given by web address now embeds (with the link kept) in the PWA, browser, self-hosted and mobile builds; inside claude.ai, in the desktop app (its CSP is default-src 'self') or under a page CSP without other origins, or after a CSP violation, it stays a link. |
| 21 | Documents | Links: add/edit link; paste a URL as a mention or link preview card | CL 0.8.9 | Partial | Partial | **Present (fixed)** | R6-E12 ✓ (t-r6-docs.js), R7-S03 ✓ (t-r7.js), W10A-08 ✓ (wave10-ai.smoke.js) | Link preview card with title, description, site name and picture, fetched by the user's Trellis Sync server (Open Graph, SSRF guard refuses private addresses, verified with a real server and a local page); cached per device; the Markdown keeps only the link. Without a sync server (local / claude.ai) the card shows the address only — like AppFlowy Web, which also fetches previews through its server. **Wave 10 (W10A-08):** in the desktop and mobile apps the card is filled without a sync server: the page is fetched through the platform HTTP layer (js/platform.js, no CORS), Open Graph / Twitter / title tags are read on the device, relative images resolved, results cached per device for a week; loopback, private, link-local and .local hosts are refused. The claude.ai and plain web builds still need a sync server. |
| 22 | Documents | Mermaid diagrams in code blocks | CL 0.10.9 | Missing | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), R6-E05b ✓ (t-r6-docs.js) | ```mermaid renders an SVG diagram (pinned Mermaid served); without the library a note is shown and the source kept. |
| 23 | Documents | Columns block (2/3/4 columns side by side) | src en-US.json slashMenu | Missing | Present | **Present** | R6-E13 ✓ (t-r6-docs.js) | /2–4 columns side by side, each holding blocks. |
| 24 | Documents | Slash (/) menu to insert any block | src en-US.json slashMenu | Missing | Present | **Present** | R6-E14 ✓ (t-r6-docs.js) | / at line start or after a space opens a searchable menu of 36 blocks; arrows, Enter, Escape; + beside a block opens it. |
| 25 | Documents | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | DOCS appflowy-editor | Partial | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | # ## ### - 1. [] > ``` --- all work. |
| 26 | Documents | Inline Markdown shortcuts: **bold** *italic* ~~strike~~ `code` | DOCS appflowy-editor | Present | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | Bug 3 fixed: the space before *italic* is kept. |
| 27 | Documents | Floating toolbar on selection with "Turn into" | CL 0.8.7 | Partial | Present | **Present** | R6-E15 ✓ (t-r6-docs.js) | Floating toolbar on selection with Turn into (9 kinds), marks, link, formula, colours. |
| 28 | Documents | Turn a block into a sub-page | CL 0.7.3 | Missing | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Page → More → Turn a block into a sub-page; a page card replaces it. |
| 29 | Documents | Drag handle to move blocks; + to add a block | CL 0.7.0 | Missing | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) | Hover shows + and a drag handle; dragging moves the block; Alt+Shift+↑/↓. |
| 30 | Documents | Block menu: duplicate, delete, copy link to block, colour | CL 0.7.2 | Missing | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) | Block menu: Turn into, colours, duplicate, delete, copy link to block (opens the item), move, direction. |
| 31 | Documents | Inline page mention / link to page ([[ or @), clickable | src en-US.json slashMenu | Present | Present | **Present** | DOC-19 ✓ (t-docs.js), R6-P02 ✓ (t-r6-pages.js) | [[task:…]] in notes; in pages [[ inserts a clickable page mention. |
| 32 | Documents | @ mention a person (notifies them) | CL 0.9.7 | Partial | Partial | **Partial** | DOC-20 ✓ (t-docs.js), R6-A06 ✓ (t-r6-ai.js), R7-S02 ✓ (t-r7.js) | @person now also works in the notes body (suggestions, #mentions list). Still nobody is notified (single user). A mention that arrives through sync now raises a notice on that device, but there is still no per-person addressee (single user). |
| 33 | Documents | Inline date / reminder in a document (@date, "Date or Reminder") | src en-US.json slashMenu | Missing | Present | **Present** | R6-E18 ✓ (t-r6-docs.js) | @tomorrow + space inserts a date chip; @ → Remind me writes a real reminder on the item; click to edit. |
| 34 | Documents | "Link to page" block that shows another page as a card | src en-US.json slashMenu | Partial | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Link to page adds a page card; the target lists backlinks. |
| 35 | Documents | Create a sub-page from inside a document (/document, + subpage) | CL 0.7.3 | Missing | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Add a sub-page (toolbar, slash) creates and opens a child; nests in the sidebar (drag to nest). |
| 36 | Documents | Inline database inside a document (new or linked Grid / Board / Calendar) | src en-US.json slashMenu | Missing | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) | Linked view block: a project or saved filter in list/board/table/gantt or month calendar, live and editable. |
| 37 | Documents | Outline / table of contents block (collapsible) | CL 0.10.3/0.10.7 | Missing | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Outline block ([[toc]]) lists the headings, click to scroll. |
| 38 | Documents | Emoji insertion (: shortcut and emoji picker) | CL 0.8.8 | Missing | Present | **Present** | R6-E19 ✓ (t-r6-docs.js) | :smi suggests emoji; /emoji opens a grid of about 190. |
| 39 | Documents | Page icon (emoji / custom image) | docs/knowledge | Partial | Present | **Present** | R6-P05 ✓ (t-r6-pages.js) | Pages take an emoji or an uploaded image / SVG icon (rasterised), shown in the header and sidebar. |
| 40 | Documents | Page cover (image / colour / gradient, reposition) | CL 0.10.9 | Partial | Partial | **Present** | R6-P05 ✓ (t-r6-pages.js), R7-U10 ✓ (t-r7.js), R7-S02 ✓ (t-r7.js) | Pages and now projects: colour, gradient or uploaded image cover, reposition, remove, survives reload and syncs. The project banner sits at the top of the project body (below the header and quick-add bar), not above the title. Wave 10 (W10U-10, W10U-10m): the banner is now drawn above the project title, as on pages (also at 400 px). |
| 41 | Documents | Find and replace inside a document | docs/knowledge | Missing | Present | **Present** | R6-E20 ✓ (t-r6-docs.js) | Ctrl+F find bar: count, next/previous, replace, replace all. |
| 42 | Documents | Undo / redo in the editor | docs/knowledge | Missing | Present | **Present** | R6-E01 ✓ (t-r6-docs.js) | Bug 1 fixed: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo and redo typing and block commands. |
| 43 | Documents | Paste Markdown or HTML and keep the structure | CL 0.8.4 | Present | Present | **Present** | DOC-25 ✓ (t-docs.js), R6-E24 ✓ (t-r6-docs.js) | Bug 7 fixed: pasted HTML keeps its structure; inline styles are stripped. |
| 44 | Documents | Document width setting (standard / full width) | CL 0.7.0 | Missing | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Per-page Full width toggle. |
| 45 | Documents | Lock a page (read-only) | CL 0.8.4 | Missing | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Lock page: title and body read-only, block tools hidden. |
| 46 | Documents | Text direction: LTR / RTL / auto per paragraph | src en-US.json settings | Partial | Present | **Present** | R6-E21 ✓ (t-r6-docs.js) | Each paragraph follows its own text direction (Hebrew is RTL in an English UI); block menu forces LTR/RTL (stored as U+200E/U+200F). |
| 47 | Documents | Word and character count | docs/knowledge | Missing | Present | **Present** | R6-E22 ✓ (t-r6-docs.js) | Live word and character count under the editor (Markdown markers not counted). |
| 48 | Page tree & sidebar | Nested pages in the sidebar tree, expand / collapse | docs/knowledge | Present | Present | **Present** | TREE-01 ✓ (t-tree.js) | The tree holds projects (task lists with notes), not documents. |
| 49 | Page tree & sidebar | Create a sub-page from a page | CL 0.7.2 | Present | Present | **Present** | TREE-01 ✓ (t-tree.js) | Project menu → Create sub-project; no + button on hover in the sidebar. |
| 50 | Page tree & sidebar | Rename a page | CL 0.7.1 | Present | Present | **Present** | TREE-02 ✓ (t-tree.js) | Through Edit project; no inline title editing on the page. |
| 51 | Page tree & sidebar | Favourites: add / remove, shown first in the sidebar, reorder | CL 0.8.1 | Present | Present | **Present** | TREE-03 ✓ (t-tree.js) |  |
| 52 | Page tree & sidebar | Recent pages | docs/knowledge | Partial | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) | Recent section in the sidebar (pages, task pages, projects, filters), survives reload (per device). |
| 53 | Page tree & sidebar | Trash: restore, delete permanently | docs/knowledge | Present | Present | **Present** | TREE-05 ✓ (t-tree.js), R6-P01 ✓ (t-r6-pages.js) | Projects and now pages (Trash → Pages tab). |
| 54 | Page tree & sidebar | Duplicate a page with its content | docs/knowledge | Present | Present | **Present** | TREE-06 ✓ (t-tree.js) |  |
| 55 | Page tree & sidebar | Move a page under another parent | CL 0.7.0 | Present | Present | **Present** | TREE-07 ✓ (t-tree.js) |  |
| 56 | Page tree & sidebar | Reorder pages by drag in the sidebar | docs/knowledge | Present | Present | **Present** | TREE-08 ✓ (t-tree.js) |  |
| 57 | Page tree & sidebar | Spaces: named sections of the sidebar that group pages | docs/knowledge | Present | Present | **Present** | TREE-09 ✓ (t-tree.js) | Areas group projects under headings; space permissions (public/private) are multi-user — see 135. |
| 58 | Page tree & sidebar | Several workspaces: create and switch | docs/knowledge | Present | Present | **Present** | TREE-10 ✓ (t-tree.js) |  |
| 59 | Page tree & sidebar | Breadcrumbs for nested pages | CL 0.10.9 | Present | Present | **Present** | TREE-13 ✓ (t-tree.js) |  |
| 60 | Page tree & sidebar | Hide / show the sidebar | docs/knowledge | Present | Present | **Present** | TREE-14 ✓ (t-tree.js) | Ctrl+\ (focus mode); sidebar width cannot be dragged. |
| 61 | Page tree & sidebar | Open pages in tabs | CL 0.12.2 | Different by design | Different by design | **Different by design** | TREE-15 ✓ (t-tree.js) | Every page has its own URL, so browser tabs replace AppFlowy's in-app tab strip. |
| 62 | Databases — views | Grid view: rows and property columns | docs/knowledge | Present | Present | **Present** | DB-01 ✓ (t-db.js) | Columns are a fixed set of task fields. |
| 63 | Databases — views | Edit cells directly in the grid | docs/knowledge | Missing | Present | **Present** | R6-D02 ✓ (t-r6-db.js), R7-U01 ✓ (t-r7.js) | In-place cell editing; bug 1 fixed: ← / → move the cell cursor and focus stays in the grid. |
| 64 | Databases — views | Add a row from the bottom of the grid | docs/knowledge | Present | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 65 | Databases — views | Show / hide properties per view | docs/knowledge | Present | Present | **Present** | R6-D03 ✓ (t-r6-db.js) | Columns menu shows/hides built-in and custom properties per view; survives reload. |
| 66 | Databases — views | Reorder and resize columns | docs/knowledge | Missing | Present | **Present** | R6-D03 ✓ (t-r6-db.js) | Drag a header to reorder, drag its edge to resize (width saved per view). |
| 67 | Databases — views | Sort by one or more properties | docs/knowledge | Present | Present | **Present** | DB-04 ✓ (t-db.js) |  |
| 68 | Databases — views | Filters with per-type conditions (text contains, number >, date before, select is, checkbox) | src filter_entities | Present | Present | **Present** | DB-05 ✓ (t-db.js) | Filters are a typed query (validated) instead of per-field menus. |
| 69 | Databases — views | Advanced filters: AND / OR groups | CL 0.11.1 | Present | Present | **Present** | DB-05 ✓ (t-db.js) |  |
| 70 | Databases — views | Group rows by a property in the Grid | CL 0.11.1 | Missing | Present | **Present** | R6-D05 ✓ (t-r6-db.js) | Grid → Group by any property, collapsible group rows with counts. |
| 71 | Databases — views | Board view: cards in columns | docs/knowledge | Present | Present | **Present** | DB-07 ✓ (t-db.js) | Columns are the board's own buckets, not options of a select property. |
| 72 | Databases — views | Drag cards between and within columns | docs/knowledge | Present | Present | **Present** | DB-07 ✓ (t-db.js) |  |
| 73 | Databases — views | Board columns: add, rename, delete, hide, reorder, colours | CL 0.7.0 | Partial | Present | **Present** | R6-D06 ✓ (t-r6-db.js) | Columns grouped by a select take the option colours; manual columns get a colour from the column menu. |
| 74 | Databases — views | Board grouped by a property (select, multi-select, checkbox, date, person…) | docs/knowledge | Partial | Present | **Present** | R6-D06 ✓ (t-r6-db.js), R7-U04 ✓ (t-r7.js) | Board → Group by select / checkbox / … ; dragging or adding a card sets the value; "Board columns" returns to manual buckets. Minor: the Group by change is ignored while the column's add-card box still has focus. Bug 4 fixed: Group by applies at once while an add-card box has focus. |
| 75 | Databases — views | Card properties and card cover image | CL 0.7.0 | Partial | Present | **Present** | R6-D07 ✓ (t-r6-db.js) | Card properties picker (built-in and custom) and a card cover (first image attachment or a Files property). |
| 76 | Databases — views | Calendar view (month / week) of rows by date | docs/knowledge | Present | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 77 | Databases — views | Drag a row to another day to reschedule | docs/knowledge | Present | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 78 | Databases — views | Unscheduled rows panel in the calendar | docs/knowledge | Present | Present | **Present** | DB-11 ✓ (t-db.js) | In the week view. |
| 79 | Databases — views | Create a row on a chosen day | docs/knowledge | Present | Present | **Present** | DB-10 ✓ (t-db.js) | Pick the day, then quick add. |
| 80 | Databases — views | Calendar settings: date property used, first day of week, show weekends | docs/knowledge | Partial | Present | **Present** | R6-D08 ✓ (t-r6-db.js), R7-U06 ✓ (t-r7.js) | Calendar picks its date property, hides weekends, follows the week start. Bug 6 fixed: chips move with a real mouse (Playwright mouse and dragTo) and write the chosen property; a plain click still opens the row. |
| 81 | Databases — views | Gallery view | CL 0.11.1 | Missing | Present | **Present** | R6-D07 ✓ (t-r6-db.js) | Gallery view: responsive card grid with cover and chosen properties. |
| 82 | Databases — views | List view | CL 0.11.1 | Present | Present | **Present** | DB-12 ✓ (t-db.js) |  |
| 83 | Databases — views | Chart view (bar / pie / line from a property) | CL 0.11.1 | Partial | Present | **Present** | R6-D09 ✓ (t-r6-db.js), DB-14 ✓ (t-db.js) | Chart view per project: bar, pie, line by any groupable property; count / sum / average of a number property; legend and table. |
| 84 | Databases — views | Feed view | CL 0.11.2 | Missing | Present | **Present** | R6-D10 ✓ (t-r6-db.js), R7-U02 ✓ (t-r7.js) | Feed view; bug 2 fixed: a new post shows at once and the post box keeps focus. |
| 85 | Databases — views | Form view to collect new rows | RN 0.14.2 | Missing | Present | **Present** | R6-D10 ✓ (t-r6-db.js) | Form view: editable title and questions, submit creates a row with the values, "Submit another response". |
| 86 | Databases — views | Several views per database: add, rename, delete | docs/knowledge | Present | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 87 | Databases — views | Linked view: the same rows shown elsewhere with its own filter/layout | src en-US.json slashMenu | Partial | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) | A project or saved filter shown inside a page with its own layout. |
| 88 | Databases — rows | Row detail page: properties plus a document body | docs/knowledge | Present | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 89 | Databases — rows | Row as a full page (open full page, favourite, mention) | RN 0.13.0 | Partial | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) | Open as full page: task notes in the block editor, can be favourited into the sidebar. |
| 90 | Databases — rows | Duplicate, delete, insert rows | docs/knowledge | Present | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 91 | Databases — rows | Select several rows and act on them together | CL 0.11.1 | Present | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 92 | Databases — rows | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | src CalculationType | Missing | Present | **Present** | R6-D04 ✓ (t-r6-db.js) | Calculation row under every grid column, per view: count, empty, not empty, %, sum/avg/median/min/max, checked, earliest/latest. |
| 93 | Databases — rows | Search inside a database | CL 0.10.9 | Present | Present | **Present** | DB-05 ✓ (t-db.js), R6-D12 ✓ (t-r6-db.js) | View filter, board search, and Search also finds property text. |
| 94 | Databases — rows | Compact mode | CL 0.8.5 | Present | Present | **Present** | DB-19 ✓ (t-db.js) |  |
| 95 | Databases — properties | Text property | src FieldType enum | Partial | Present | **Present** | R6-D01 ✓ (t-r6-db.js) | User-defined Text properties per project, edited in the grid and the row detail. |
| 96 | Databases — properties | Number property | src FieldType enum | Partial | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D04 ✓ (t-r6-db.js) | Number properties, sortable, filterable, summable. |
| 97 | Databases — properties | Number formats (currency, percent, thousands separator) | src NumberFormatPB | Missing | Present | **Present** | R6-D04 ✓ (t-r6-db.js) | Plain, thousands, percent, currency (30) and decimals; used in cells and calculations. |
| 98 | Databases — properties | Single select with coloured options | src FieldType enum | Partial | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D06 ✓ (t-r6-db.js) | Select (and multi-select) properties with coloured options. |
| 99 | Databases — properties | Multi-select with coloured options, created inline | src FieldType enum | Present | Present | **Present** | DB-21 ✓ (t-db.js) | Tags (and contexts) are one global multi-select. |
| 100 | Databases — properties | Date property with time and format | src FieldType enum | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 101 | Databases — properties | Date range (start → end) | src FieldType enum | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 102 | Databases — properties | Checkbox property | src FieldType enum | Partial | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D02 ✓ (t-r6-db.js) | Checkbox properties (grid, cards, form, board grouping). |
| 103 | Databases — properties | URL property | src FieldType enum | Present | Present | **Present** | DB-23 ✓ (t-db.js) | Links list on the row. |
| 104 | Databases — properties | Checklist property with progress | src FieldType enum | Present | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 105 | Databases — properties | Relation to rows (two-way) | CL 0.10.7 | Present | Present | **Present** | DB-24 ✓ (t-db.js), R6-D11 ✓ (t-r6-db.js) | Task relations, plus a Relation property to rows of a chosen project. |
| 106 | Databases — properties | Rollup of related rows | CL 0.10.9 | Missing | Present | **Present** | R6-D11 ✓ (t-r6-db.js) | Rollup over a Relation property: count, sum, average, median, min, max, % checked, show values. |
| 107 | Databases — properties | Created time and last modified time | src FieldType enum | Present | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 108 | Databases — properties | Person property | CL 0.10.0 | Partial | Partial | **Partial** | DB-26 ✓ (t-db.js), R6-D01 ✓ (t-r6-db.js) | A Person property type now exists (names from the people list); still no workspace members. |
| 109 | Databases — properties | Files & media property | src FieldType enum | Present | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 110 | Databases — properties | Time property (duration / time tracking) | src FieldType enum | Present | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 111 | Databases — properties | AI Summary property (auto-filled) | src FieldType enum | Missing | Present | **Present** | R6-A04 ✓ (t-r6-ai.js) | AI summary property, filled on demand through the active model. |
| 112 | Databases — properties | AI Translate property (auto-filled) | src FieldType enum | Missing | Partial | **Present** | R6-A04 ✓ (t-r6-ai.js), R7-A07 ✓ (t-r7.js) | Each AI translation property has its own "Translate into" language in the Properties dialog (stored, survives reload): one project holds German and French columns. |
| 113 | Databases — properties | Add a property of a chosen type; change a property's type keeping data | docs/knowledge | Missing | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D12 ✓ (t-r6-db.js), R6-S01 ✓ (t-r6-pages.js) | Properties dialog adds 15 types (+2 AI); type change converts values; properties work in filters, saved filters, search and CSV export. |
| 114 | Databases — properties | Rename / delete / duplicate a property; property icons | CL 0.7.1 | Missing | Present | **Present** | R6-D01 ✓ (t-r6-db.js) | Rename, reorder, duplicate (with values), delete (two-click), emoji icon shown in headers. |
| 115 | Databases — properties | Hide properties in the row detail | docs/knowledge | Present | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 116 | Databases — properties | Reminder on a date property | docs/knowledge | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 117 | Templates | Template gallery: browse and use ready-made templates | docs/knowledge | Present | Present | **Present** | MISC-01 ✓ (t-misc.js) | Bundled only; no online community gallery. |
| 118 | Templates | Save your own page as a template and reuse it | docs/knowledge | Present | Present | **Present** | MISC-02 ✓ (t-misc.js) |  |
| 119 | Import & export | Import Markdown / text files as pages | docs/knowledge | Partial | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) | Pages → Import: Markdown files become pages; [[Wiki links]] become page links. |
| 120 | Import & export | Import CSV as a database | docs/knowledge | Present | Present | **Present** | MISC-04 ✓ (t-misc.js) |  |
| 121 | Import & export | Import a Notion export | DOCS guides/import-from-notion.md | Missing | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) | Notion "Markdown & CSV" ZIP: page tree, links, CSV databases as projects shown as linked views. |
| 122 | Import & export | Export a page as Markdown | CL 0.8.4 | Partial | Present | **Present** | R6-P08 ✓ (t-r6-pages.js) | Export this page as Markdown, or with sub-pages as a ZIP with relative links. |
| 123 | Import & export | Export a database as CSV | docs/knowledge | Present | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 124 | Import & export | Export as HTML | docs/knowledge | Present | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 125 | Import & export | Export as PDF | CL 0.11.1 | Partial | Partial | **Present (fixed)** | R6-P08 ✓ (t-r6-pages.js), R7-P10 ✓ (t-r7.js), W10A-05 ✓, W10A-06 ✓ (wave10-ai.smoke.js) | Export as PDF downloads a real A4 PDF (pdftotext reads title, headings, bold text, lists, tables as text rows, code; long pages paginate). Limits: standard fonts only — Cyrillic / CJK pages fall back to the print dialog; images and emoji are left out. **Wave 10 (W10A-05/06):** non-Latin text (Cyrillic, Greek, accented Latin, symbols) embeds DejaVu Sans from jsDelivr (dejavu-fonts-ttf@2.37.3), subset on the device, with a ToUnicode map (pdftotext reads Cyrillic and Greek). Images (attachments, data:, CORS-readable https) are embedded as JPEG with their caption, and Markdown tables get grid lines and a shaded header. Latin pages still use the standard fonts (no download). Left: scripts that need shaping (Arabic, Hebrew, Indic, Thai) and CJK, and pages whose font can't load (offline, claude.ai, desktop CSP), fall back to the print dialog; emoji are left out. |
| 126 | Import & export | Workspace backup and restore | CL 0.9.7 | Present | Present | **Partial** | MISC-09 ✓ (t-misc.js), R7-P14 ✓ (t-r7.js), R7-P11 ✗ (t-r7.js), R7-P12 ✗ (t-r7.js) | REGRESSION (wave 9): backups carry pages and a fresh device gets them back, but a Replace restore no longer resets pages: a page edited after the backup keeps the newer text and a page deleted permanently after the backup does not come back (both worked at 307fb75). Tasks restore as before. |
| 127 | Collaboration | Real-time co-editing with cursors | docs/knowledge | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 128 | Collaboration | Invite members; roles and guests | CL 0.9.4 | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 129 | Collaboration | Share a page privately; "Shared with me" | CL 0.9.4 | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 130 | Collaboration | Publish a page to the web with a custom URL | CL 0.7.3 | N/A (web) | N/A (web) | **N/A (web)** | — | Public sharing service, out of scope. |
| 131 | Collaboration | Space permissions | RN 0.14.0 | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 132 | Collaboration | Notification centre (mentions, reminders, activity) | CL 0.11.4 | Partial | Partial | **Present** | MISC-10 ✓ (t-misc.js), R6-A06 ✓ (t-r6-ai.js), R7-S02 ✓ (t-r7.js) | Reminder alerts, Activity page and #mentions with an unread state (per device): sidebar count, Unread filter, dot + badge, Mark all as read, opening marks read; a mention arriving from another device raises a notice; one typed locally does not. |
| 133 | Collaboration | Copy a link to a page | CL 0.7.1 | Present | Present | **Present** | MISC-11 ✓ (t-misc.js) |  |
| 134 | AI | AI writer: continue writing | CL 0.8.5 | Missing | Present | **Present** | R6-A01 ✓ (t-r6-ai.js), MISC-13 ✓ (t-r6-ai.js) | AI button on every note and page: Continue writing → editable result → insert / replace / retry / discard. |
| 135 | AI | AI: improve writing, fix spelling, make shorter / longer | CL 0.8.5 | Missing | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Improve, fix spelling, shorter, longer, change tone. |
| 136 | AI | AI: summarise / explain a selection | docs/knowledge | Missing | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Summarise and Explain on the selection or the whole note. |
| 137 | AI | AI: translate a selection | docs/knowledge | Missing | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Translate the selection; Replace swaps only the selection. |
| 138 | AI | Ask AI anything (slash / space) | src en-US.json slashMenu | Missing | Present | **Present** | R6-A02 ✓ (t-r6-ai.js) | "/ai " at line start, Ctrl+J, slash-menu Ask AI, or the prompt box. |
| 139 | AI | AI chat using workspace pages as sources | CL 0.7.9 | Missing | Present | **Present** | R6-A03 ✓ (t-r6-ai.js) | #ai-chat: sources picked, context retrieved on the device, answers cite items as links. |
| 140 | AI | Choice of model; local AI (Ollama) | CL 0.8.7 | Different by design | Different by design | **Different by design** | MISC-14 ✓ (t-misc.js), R6-A05 ✓ (t-r6-ai.js) | Host model on claude.ai; own Anthropic or OpenAI-compatible endpoint + model name in the PWA (any OpenAI-compatible local server); BYO-key providers in the native apps. |
| 141 | AI | AI meeting notes and transcription | CL 0.10.7/0.10.9 | Missing | Present | **Present** | R6-A05 ✓ (t-r6-ai.js), MISC-15 ✓ (t-r6-ai.js) | Meeting notes section: transcript from a recorded audio attachment (OpenAI-compatible speech-to-text, tested against a local fake API), pasted, or dictated (claude.ai); AI writes notes and action items. Unverified against the real service. |
| 142 | AI | AI overview in search | CL 0.9.3 | Missing | Present | **Present** | R6-A03 ✓ (t-r6-ai.js) | Search results offer an AI overview citing matching tasks. |
| 143 | AI | AI turns text into action items | CL 0.11.1 | Partial | Present | **Present** | R6-A02 ✓ (t-r6-ai.js), R6-A05 ✓ (t-r6-ai.js) | Turn into action items reads a note / transcript; items become subtasks, project or Inbox tasks with due dates. |
| 144 | AI | AI image generation | CL 0.8.1 | Missing | Partial | **Partial** | R6-A05 ✓ (t-r6-ai.js) | Generate image works with an OpenAI-compatible endpoint marked image-capable (tested against a local fake; unverified against the real service); hidden on claude.ai, where the host model has no image output. |
| 145 | Search & shortcuts | Search across page titles and content | CL 0.9.2 | Present | Present | **Present** | MISC-16 ✓ (t-misc.js), R6-P01 ✓ (t-r6-pages.js), R6-P09 ✓ (t-r6-pages.js), R7-U03 ✓ (t-r7.js) | Search finds pages by body text too. |
| 146 | Search & shortcuts | Quick open / command palette by keyboard | docs/knowledge | Present | Present | **Present** | MISC-17 ✓ (t-misc.js), R6-P09 ✓ (t-r6-pages.js), R7-U03 ✓ (t-r7.js) | Ctrl+K palette: ↑ ↓ reach the Pages group, Enter opens the highlighted page; Quick Open (Ctrl+O) lists and opens pages. |
| 147 | Search & shortcuts | Customisable keyboard shortcuts | src en-US.json settings | Present | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 148 | Search & shortcuts | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | docs/knowledge | Partial | Present | **Present** | R6-E16 ✓ (t-r6-docs.js) | Ctrl+B/I/U, Ctrl+E code, Ctrl+Shift+S strike, Ctrl+Shift+H highlight, Ctrl+K link, Ctrl+Alt+0–3. |
| 149 | Search & shortcuts | Shortcut help | src en-US.json settings | Present | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 150 | Settings & theming | Light / dark / system theme | src en-US.json settings | Present | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 151 | Settings & theming | Built-in colour themes | src en-US.json settings | Present | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 152 | Settings & theming | Upload a custom theme | src en-US.json settings | Partial | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Export / import a JSON theme file (colours for light and dark, font); unsafe values dropped; remove restores. |
| 153 | Settings & theming | Font family | src en-US.json settings | Missing | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Font family setting (theme, system, serif, rounded, mono, readable), per device. |
| 154 | Settings & theming | Font size / UI scale | src en-US.json settings | Partial | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Text size 85–135 % scales the interface, per device. |
| 155 | Settings & theming | Date format and time format | src en-US.json settings | Present | Present | **Present** | MISC-22 ✓ (t-misc.js) | 12/24-hour follows the language. |
| 156 | Settings & theming | First day of the week | CL 0.9.8 | Present | Present | **Present** | MISC-22 ✓ (t-misc.js) |  |
| 157 | Settings & theming | Interface languages and RTL layout | src en-US.json settings | Present | Present | **Present** | MISC-23 ✓ (t-misc.js) |  |
| 158 | Settings & theming | Date, language and week start sync across devices | CL 0.9.8 | Present | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 159 | Settings & theming | Notification settings | CL 0.10.3 | Present | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 160 | Platform | Offline / local-first: works with no network | docs/knowledge | Present | Present | **Present** | MISC-25 ✓ (t-misc.js), R6-E23 ✓ (t-r6-docs.js) | Bug 6 fixed: the offline Markdown preview keeps dividers, nested lists and data: images. |
| 161 | Platform | Self-hosted server (Docker) | docs/knowledge | Present | Present | **Present** | MISC-26 ✓ (t-misc.js) |  |
| 162 | Platform | Sync across devices | docs/knowledge | Present | Present | **Present** | MISC-26 ✓ (t-misc.js), R6-S01 ✓ (t-r6-pages.js), R7-S02 ✓ (t-r7.js), R7-X04 ✓ (t-r7.js) | Also pages and custom property definitions/values sync through the real sync server between two profiles. Wave 9: concurrent edits to different blocks of one page on two devices merge (real server); after the merge the body gained two leading blank lines (cosmetic). Wave 10, fixed: the merged body no longer starts with the separator of a block that was not first (the first block was edited on the other device); 40 alternating two-device syncs keep the body clean — W10D-02u in app/test/wave10-data.test.js. |
| 163 | Platform | Web app (installable) | CL 0.7.9 | Present | Present | **Present** | MISC-27 ✓ (t-misc.js) |  |
| 164 | Platform | Desktop apps (macOS, Windows, Linux) | docs/knowledge | Native — not testable here | Native — not testable here | **Native — not testable here** | — | desktop/ (Tauri). |
| 165 | Platform | Mobile apps (iOS, Android) | docs/knowledge | Native — not testable here | Native — not testable here | **Native — not testable here** | — | mobile/ (Capacitor). |
| 166 | Platform | Share to the app; home-screen widgets | CL 0.9.9/0.10.0 | Native — not testable here | Native — not testable here | **Native — not testable here** | — | Android "Share to Trellis" in mobile/scripts/setup-native.js; no widgets found. |
| 167 | Platform | Phone-width layout (and dark mode) | docs/knowledge | Present | Present | **Present** | MISC-28 ✓ (t-misc.js), R6-L01 ✓ (t-r6-pages.js), R7-U07 ✓ (t-r7.js), R7-L02 ✓ (t-r7.js) | Also the wave-8 surfaces (page, grid with properties, gallery, chart, form, feed, calendar, AI chat, mentions) at 400 px light/dark. Bug 7 fixed: no left gutter on pages at 400 px. Wave-9 surfaces (project cover, wide table, mentions, sync settings, stickies) fine at 400 px light/dark. |
| 168 | Documents | Quick Notes: a panel of short free-form notes that are not pages or tasks | src en-US.json quickNote | — | — | **Present** | R7-X02 ✓ (t-r7.js) | Stickies page (sidebar): add, title + body, colours, reorder, search; survives reload; not tasks. |
| 169 | AI | AI chat answers: add a message to a page, regenerate, chats kept in the sidebar | src en-US.json chat | — | — | **Present (fixed)** | R7-X03 ✓ (t-r7.js), W10A-01 ✓ (wave10-ai.smoke.js) | The chat answers and cites items, but answers have no actions (add to page, regenerate, copy) and the conversation is gone after a reload. **Wave 10 (W10A-01):** every answer has Add to page (new or existing page; cited items become task/page links), Copy (plain text, citations as titles), Make tasks (action items → Inbox tasks) and, on the last answer, Regenerate. Chats are saved on the device (questions and answers only) and listed beside the chat: the last one reopens after a reload, others can be opened and continued, renamed or deleted (two-click confirm). Per device, not synced. |

## Changed vs round 2

| # | Feature | Round 2 | Round 3 | Why |
|---|---|---|---|---|
| 16 | Table extras | Partial | **Present** | R7-E25 used a real mouse in a page. A column edge drag went from 88 to 180 px, and the width was stored and came back after reload. Grips dragged a row up and a column left. Alt+Shift+↓ moved a row. To-do and bullet lines worked inside cells, were stored with `<br>` and came back after reload. The preview hides the widths line. Cells take simple list lines only, not arbitrary blocks. |
| 21 | Link preview card | Partial | **Present** | R7-S03 started a real sync server and a local Open Graph page. The card showed the title, description, site name and picture, and the Markdown kept only the link. A server without an allow-list refused a loopback address with 403 (SSRF guard). The card needs a sync server; without one it shows only the address. AppFlowy Web works the same way. |
| 40 | Page cover | Partial | **Present** | R7-U10: the project ⋯ menu adds a gradient cover. Upload, reposition, reload and remove all work. R7-S02: the cover syncs to a second profile. |
| 112 | AI Translate property | Partial | **Present** | R7-A07: two properties set to German and French in the Properties dialog fill as German and French, even though the writer's language was Spanish. The setting survives reload. |
| 125 | Export as PDF | Partial | **Present** | R7-P10: the download is a real A4 `.pdf`. pdftotext reads the title, heading, bold text, list, table rows and code, and a 120-paragraph page has 4 pages. Cyrillic text falls back to the print dialog, as documented. |
| 126 | Workspace backup and restore | Present | **Partial (regression)** | R7-P11/P12: a Replace restore no longer resets pages. A page edited after the backup keeps the newer text, and a page purged after the backup stays gone. The same tests pass at 307fb75. The cause is that `W9P.migrate` skips backup copies older than the current copy or its tombstone. Restoring on a fresh device works (R7-P14). |
| 132 | Notification centre | Partial | **Present** | R7-S02 used two profiles over a real server. A mention made on A shows "New mention: @Sam Rivera…" on B and a sidebar count of 1. B also shows the Unread badge and filter, and opening the mention marks it read. A mention typed locally is not announced. |
| 168 | *(new)* Quick Notes | — | **Present** | R7-X02: Stickies can be added and typed into, survive reload and are not tasks. |
| 169 | *(new)* AI chat answer actions and saved chats | — | **Missing** | R7-X03: answers have no add-to-page, regenerate or copy action, and the chat is empty after a reload. |

Rows 1, 63, 80, 84 and 146 stay Present. Their round-2 caveat bugs are now fixed, and the new tests were added to their evidence.

## Builder claims

There are 10 rows marked "Present (fixed)": 1, 16, 21, 40, 63, 80, 84, 112, 125, 132 and 146. Rows 1 and 146 count as one claim, the palette fix. There are also 8 bug fixes.

- **Confirmed:** all the row claims and all 8 bug fixes. The bugs are covered by R7-U01–U08:
  - 1: grid ←
  - 2: feed post
  - 3: palette Enter and Quick Open
  - 4: board Group by
  - 5: pop-up race
  - 6: real mouse drag of calendar chips
  - 7: phone gutter
  - 8: `go()` while editing
- **Rejected:** none at the claimed status. Some claims hold with caveats:
  - **16:** "blocks in cells" means bullet, to-do and numbered lines only. Images and code blocks cannot go in cells, and AppFlowy allows any block.
  - **21:** previews need the user's own Trellis Sync server. Local and claude.ai builds show only the address.
  - **40:** the project banner is drawn at the top of the project body, below the title, toolbar and quick-add bar, not above the title as on pages and in AppFlowy.
  - **125:** standard fonts only. Non-Latin pages fall back to the print dialog. Images, emoji and table grid lines are dropped, and tables print as `a | b` text rows.
- **Not claimed but broken:** row 126, the backup restore regression above.

## Round-2 bugs

| Round-2 bug | Status at 54a489e | Evidence |
|---|---|---|
| 1. Grid ← jumps to the sidebar | **Fixed** | R7-U01 |
| 2. Feed post not shown | **Fixed** (focus kept, box cleared) | R7-U02 |
| 3. Palette Enter on a page does nothing; Quick Open has no pages | **Fixed** | R7-U03 |
| 4. Board Group by ignored while the add box has focus | **Fixed** | R7-U04 |
| 5. Editor pop-up closes right after typing | **Fixed** (3 of 3 tries at 60–180 ms) | R7-U05 |
| 6. Calendar chip native drag cancelled | **Fixed** (pointer drag; a click still opens the row) | R7-U06 |
| 7. 70 px page gutter at 400 px | **Fixed** (callout starts at 26 px) | R7-U07, `r7-narrow-page.png` |
| 8. `go()` while editing leaves the old page | **Fixed** (typed text kept) | R7-U08 |

## New bugs and regressions (round 3)

1. **Backup Replace restore does not reset pages (regression, data-safety).** The backup file contains the pages, but a Replace restore keeps a newer local copy and leaves a purged page purged. Restoring a backup therefore cannot undo an accidental permanent delete or edit of a page. Merge after a purge also leaves the page gone, but that was already true at 307fb75 and may be by design (R7-P11, P12, P13). Size S.
2. **Leading blank lines after a page merge.** After a two-device block merge, the body started with `\n\n`. This is cosmetic, and whether it accumulates was not checked (R7-S02). Size S.
3. **Table toolbar overflows the task drawer.** In the 1280 px task drawer, the table toolbar ends 16 px past the viewport, so its last button is clipped. Right after a resize it also covered the next row's cells, so hovering that row showed no grip until the caret moved (R7-E26, seen while writing R7-E25). Size S. **Fixed in wave 10 (W10U-11).**
4. **Project cover placement.** The banner sits below the project header, toolbar and quick-add box. At 400 px it is far down the screen (`r7-narrow-cover-light.png`). This is cosmetic. Size S. **Fixed in wave 10: above the title (W10U-10, W10U-10m).**

There were no page errors in any test. At 400 px in light and dark there was no horizontal scroll on the project cover, a wide table page, mentions, sync settings or stickies (R7-L02). Dark mode colours are body `rgb(17,22,19)` with text `rgb(228,233,229)`.

## Checklist notes

- **Rows added:** 168 (Quick Notes, from `en-US.json` `quickNote`) and 169 (AI chat "Add message to page" / regenerate / saved chats, from `chat.addToPageButton` and `chat.regenerateAnswer`). No rows were removed.
- **Like-for-like:** on the original 167 rows, round 3 scores **96.2%** strict and **97.5%** including partial.
- **Not added (multi-user):** `globalComment` (comments on published pages) and `requestAccess` / `approveAccess` are multi-user. They are covered by the N/A rows 127–131.

## Prioritised remaining gaps

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | 126 | Make a Replace restore reset pages, using `W9P.replacePages` with the backup's pages instead of `migrate`. This brings back purged pages and backed-up text (bug 1). | S |
| P1 | 169 | ~~AI chat: answer actions (add to page, copy, regenerate) and saved conversations listed in the sidebar~~ — fixed in wave 10 (W10A-01) | M |
| P2 | 16 | Arbitrary blocks inside table cells (images, code, nested blocks); keep the toolbar inside the drawer (bug 3; toolbar fixed in wave 10, W10U-11) | M |
| P2 | 125 | PDF export: embedded Unicode font (Cyrillic / CJK), images, and table grid lines — fixed in wave 10 except CJK and shaped scripts, which use the print dialog (W10A-05/06) | M |
| P2 | 21 | Link previews without a sync server where possible (desktop / native fetch) — fixed in wave 10 (W10A-08) | S |
| P3 | 20 | Embed PDFs given by web address where the CSP allows (PWA, desktop) — fixed in wave 10 for the PWA, browser, self-hosted and mobile builds; the desktop CSP keeps the link (W10A-07) | S |
| P3 | 40 | Show the project cover above the project title, as on pages — fixed in wave 10 (W10U-10) | S |
| P3 | 162 | Stop the merge adding leading blank lines (bug 2) | S — fixed in wave 10 (W10D-02u) |
| P3 | 32 | Notify the mentioned person specifically when sync has several users | M |
| — | 144 | Image generation inside claude.ai: blocked until the host offers image output | — |
| — | 108 | Person property tied to real workspace members: needs multi-user support | L |
