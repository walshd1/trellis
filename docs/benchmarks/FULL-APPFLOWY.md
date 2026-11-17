# Full benchmark: Trellis vs AppFlowy, round 4

- **Tool:** AppFlowy (appflowy.com, github.com/AppFlowy-IO/AppFlowy), the open-source Notion alternative with documents, databases and AI, licensed AGPL-3.0. Its docs, shipped strings and source were read for behaviour only. Nothing was copied.
- **Source basis:** docs + code, the same as rounds 1–3: the changelog to 0.11.4, the 0.12–0.14 release notes, `flowy-database2` entities, the docs repo and `en-US.json`. In round 4, `en-US.json` `document.plugins.optionAction.align` added row 170.
- **Date:** 2026-11-17 · **Trellis commit:** `f8b0fa1` (feat/sync-and-native, "Wave 10 complete").
  - Tested from a frozen `git archive f8b0fa1` copy in `fullbench/appflowy/trellis-r8/`. Nothing in /home/user/trellis was written.
  - Earlier reports: round 1 (`e8cf2f7`) is in `round5/`, round 2 (`307fb75`) in `round6/`, and round 3 (`54a489e`) in `round7/FULL-APPFLOWY.md`.
- **Auditor stance:** independent. The builders' wave-10 claims in `docs/benchmarks/FULL-APPFLOWY.md` were treated as unverified. These are the "Present (fixed)" rows 20, 21, 125 and 169, the notes on 16, 40 and 162, and the row-126 restore fix in commits 7ac2196 / 7a58980. Every status below rests on the auditor's own tests.
  - **How the tests run:** Playwright with Chromium, locale en-US, 1280×860, plus 400×860 in light and dark. Tests use a real mouse and keyboard and real downloads.
  - **PDF checks:** files are read with `pdftotext`, `pdffonts`, `pdfimages` and `pdftoppm`.
  - **Server checks:** sync, restore, mention and SSRF tests start real `server/src/server.js` processes.
  - **Errors:** any page error fails a test.
  - **AI:** the host model is mocked with `window.claude.use('sample')`.
  - **PDF font:** the DejaVu font is the real `dejavu-fonts-ttf@2.37.3` npm package, served at its jsDelivr address.
- **Tests:** 177 in total, and 176 pass.
  - **Re-runs:** all 159 round-3 tests were re-run. R7-P11 and R7-P12, which failed in round 3, now pass.
  - **R7-S02 change:** R7-S02 now installs its toast hook on device B before the change. With wave-10 live push (SSE), B syncs by itself before the explicit Sync, so the old hook came too late. The behaviour was confirmed separately in R8-M01.
  - **New tests:** 18 tests are new (`t-r8.js`, ids R8-*). The one failure is R8-A01, which is the evidence for the new row 170.
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` writes `results.json`. `AF_REPO=trellis-r7` re-runs a test against round 3.
  - **Table:** `gen4.py` builds the table and asserts that every Present row's tests pass.

## Score (four rounds)

| Status | Round 1 (e8cf2f7) | Round 2 (307fb75) | Round 3 (54a489e) | Round 4 (f8b0fa1) |
|---|---|---|---|---|
| Present | 72 | 148 | 154 | 156 |
| Partial | 38 | 9 | 4 | 3 |
| Missing | 47 | 0 | 1 | 1 |
| Different by design | 2 | 2 | 2 | 2 |
| N/A (web) | 5 | 5 | 5 | 5 |
| Native — not testable here | 3 | 3 | 3 | 3 |
| **Total rows** | **167** | **167** | **169** | **170** |
| **Coverage** = Present ÷ (all − N/A − Native) | 72 ÷ 159 = **45.3%** | 148 ÷ 159 = **93.1%** | 154 ÷ 161 = **95.7%** | 156 ÷ 162 = **96.3%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (72 + 0.5 × 38) ÷ 159 = **57.2%** | (148 + 0.5 × 9) ÷ 159 = **95.9%** | (154 + 0.5 × 4) ÷ 161 = **96.9%** | (156 + 0.5 × 3) ÷ 162 = **97.2%** |

On the same 169 rows as round 3 (without row 170, added in round 4): 156 Present, 3 Partial, 0 Missing → **96.9%** strict, **97.8%** incl. partial.

## Group breakdown (round 4; round-3 coverage in brackets)

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Documents | 49 | 47 | 1 | 1 | 0 | 0 | 0 | 96% (98%) | 97% (99%) |
| Page tree & sidebar | 14 | 13 | 0 | 0 | 1 | 0 | 0 | 93% (93%) | 93% (93%) |
| Databases — views | 26 | 26 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Databases — rows | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Databases — properties | 22 | 21 | 1 | 0 | 0 | 0 | 0 | 95% (95%) | 98% (98%) |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Import & export | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100% (88%) | 100% (94%) |
| Collaboration | 7 | 2 | 0 | 0 | 0 | 5 | 0 | 100% (100%) | 100% (100%) |
| AI | 12 | 10 | 1 | 0 | 1 | 0 | 0 | 83% (75%) | 88% (79%) |
| Search & shortcuts | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Settings & theming | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Platform | 8 | 5 | 0 | 0 | 0 | 0 | 3 | 100% (100%) | 100% (100%) |

## Full table

Test outcome: ✓ = the test passed, ✗ = it failed (a ✗ on a non-Present row is the evidence for the gap). "R1"–"R3" are the earlier statuses. Every Present row's tests passed.

| # | Group | Feature (reference behaviour) | Source | R1 | R2 | R3 | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Documents | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | docs/knowledge | Partial | Present | Present | **Present** | R6-P01 ✓ (t-r6-pages.js), R6-S01 ✓ (t-r6-pages.js), DOC-01 ✓ (t-docs.js), R7-U03 ✓ (t-r7.js), R7-U08 ✓ (t-r7.js), R7-S02 ✓ (t-r7.js) | Pages are their own synced records (wave 9). Ctrl+K Enter and Quick Open (Ctrl+O) open pages (bug 3 fixed); go() while editing shows the new page (bug 8 fixed). |
| 2 | Documents | Inline formatting: bold, italic, strikethrough, inline code, link (toolbar + Ctrl+B/I) | src en-US.json slashMenu | Present | Present | Present | **Present** | DOC-02 ✓ (t-docs.js) |  |
| 3 | Documents | Underline, text colour and highlight colour | docs/knowledge | Missing | Present | Present | **Present** | R6-E15 ✓ (t-r6-docs.js), R6-E16 ✓ (t-r6-docs.js) | Underline, 9 text and 9 background colours (floating toolbar, block menu), ==highlight==; shown in the preview. |
| 4 | Documents | Headings H1–H3 (and turn back to text) | src en-US.json slashMenu | Present | Present | Present | **Present** | DOC-04 ✓ (t-docs.js), DOC-17 ✓ (t-docs.js) |  |
| 5 | Documents | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | src en-US.json slashMenu | Partial | Present | Present | **Present** | R6-E04 ✓ (t-r6-docs.js) | Tab / Shift+Tab nest bullets and numbers, focus stays in the editor; stored indented; preview nests. |
| 6 | Documents | To-do list block with checkbox; Enter continues the to-do list | src en-US.json slashMenu | Partial | Present | Present | **Present** | R6-E02 ✓ (t-r6-docs.js) | Bug 2 fixed: continued to-dos save as "- [ ]" and keep their checkbox after reload. |
| 7 | Documents | Quote block | src en-US.json slashMenu | Present | Present | Present | **Present** | DOC-07 ✓ (t-docs.js) |  |
| 8 | Documents | Divider block (--- shortcut or menu) | src en-US.json slashMenu | Partial | Present | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | --- + Enter makes a divider; also /divider and a toolbar button. |
| 9 | Documents | Code block with language picker and syntax highlighting (``` shortcut) | CL 0.10.3 | Partial | Present | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), DOC-09 ✓ (t-docs.js) | ``` + Enter, language picker (22 languages), built-in highlighting, Copy button. |
| 10 | Documents | Callout block with emoji icon and colour | src en-US.json slashMenu | Missing | Present | Present | **Present** | R6-E06 ✓ (t-r6-docs.js), R7-U05 ✓ (t-r7.js) | /callout: coloured box, click the icon to change emoji and colour; stored as a GitHub alert. Bug 5 fixed: the icon pop-up opened 60–180 ms after typing stays open. |
| 11 | Documents | Toggle list (collapsible block with children) | src en-US.json slashMenu | Partial | Present | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) | /toggle: title + body, the arrow folds it; stored as <details>. |
| 12 | Documents | Toggle headings H1–H3 | CL 0.7.3 | Missing | Present | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) | Toggle heading 1–3; preview marks the heading level (data-h). |
| 13 | Documents | Math equation block (LaTeX, rendered) | src en-US.json slashMenu | Missing | Present | Present | **Present** | R6-E08 ✓ (t-r6-docs.js), R6-E08b ✓ (t-r6-docs.js) | $$ + Enter opens a LaTeX panel with live preview; KaTeX when the CDN loads, built-in MathML otherwise. |
| 14 | Documents | Inline math formula inside text | docs/knowledge | Missing | Present | Present | **Present** | R6-E08 ✓ (t-r6-docs.js) | $x^2$ + space becomes a formula; "$5 and $10" left alone. |
| 15 | Documents | Simple table: insert, type in cells, add rows | src en-US.json slashMenu | Present | Present | Present | **Present** | DOC-11 ✓ (t-docs.js), R6-E09 ✓ (t-r6-docs.js) | Stored as a Markdown pipe table. |
| 16 | Documents | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | CL 0.7.8 | Missing | Partial | Present | **Present** | R6-E09 ✓ (t-r6-docs.js), R7-E25 ✓ (t-r7.js), R7-E26 ✓ (t-r7.js), R8-T01 ✓ (t-r8.js) | Wave 9: drag a column edge to resize (widths in a `<!-- trellis:table widths=… -->` line, restored after reload), drag rows and columns by hover grips, Alt+Shift+arrows, bullets / to-dos / numbers inside cells (stored with <br>). Cells hold simple list lines only, not arbitrary blocks (images, code). In the narrow task drawer the table toolbar runs 16 px past the screen edge. Round 4: bug 3 fixed — in the task drawer the table toolbar ends at 1251 px (drawer edge 1280) and stays clear of row 2, also after a real-mouse column resize (R8-T01). Cells still hold list lines only, not arbitrary blocks. |
| 17 | Documents | Image block: upload, caption, resize, align | CL 0.10.5 | Partial | Present | Present | **Present** | R6-E10 ✓ (t-r6-docs.js) | /image: upload, URL or attachment; click for align, width and caption; stored ![cap|50%|center](…). |
| 18 | Documents | Photo gallery block | src en-US.json slashMenu | Missing | Present | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) | /photo gallery with add/remove; stored as a :::gallery fence. |
| 19 | Documents | File block (attach a file inside the document) | src en-US.json slashMenu | Partial | Present | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) | /file uploads to the item and places a file block in the text. |
| 20 | Documents | Video, audio and PDF embed blocks | CL 0.10.5/0.10.7 | Partial | Present | Present | **Present** | R6-E11 ✓ (t-r6-docs.js), R7-X01 ✓ (t-r7.js), R8-E01 ✓ (t-r8.js), R8-E02 ✓ (t-r8.js) | Playable video and audio blocks and an embedded PDF (uploaded). A PDF given by web address shows only as a link (by design, artifact CSP). Re-checked: a PDF given by web address is still only a link. Round 4: a PDF given by web address now embeds (`<object type=application/pdf>`, link kept) in the browser build and again after reload (R8-E01); with the claude.ai host present it stays a link (R8-E02). Desktop CSP keeps a link (by the builder's note, not testable here). |
| 21 | Documents | Links: add/edit link; paste a URL as a mention or link preview card | CL 0.8.9 | Partial | Partial | Present | **Present** | R6-E12 ✓ (t-r6-docs.js), R7-S03 ✓ (t-r7.js), R8-L01 ✓ (t-r8.js) | Link preview card with title, description, site name and picture, fetched by the user's Trellis Sync server (Open Graph, SSRF guard refuses private addresses, verified with a real server and a local page); cached per device; the Markdown keeps only the link. Without a sync server (local / claude.ai) the card shows the address only — like AppFlowy Web, which also fetches previews through its server. Round 4: in the desktop/mobile apps cards are filled on the device through the platform HTTP layer. Checked only with a faked `TrellisPlatform` (no native build here): the public card fills (title, description, site name), a 192.168.x card is not fetched, loopback / 10.x / .local / ::1 refused. |
| 22 | Documents | Mermaid diagrams in code blocks | CL 0.10.9 | Missing | Present | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), R6-E05b ✓ (t-r6-docs.js) | ```mermaid renders an SVG diagram (pinned Mermaid served); without the library a note is shown and the source kept. |
| 23 | Documents | Columns block (2/3/4 columns side by side) | src en-US.json slashMenu | Missing | Present | Present | **Present** | R6-E13 ✓ (t-r6-docs.js) | /2–4 columns side by side, each holding blocks. |
| 24 | Documents | Slash (/) menu to insert any block | src en-US.json slashMenu | Missing | Present | Present | **Present** | R6-E14 ✓ (t-r6-docs.js) | / at line start or after a space opens a searchable menu of 36 blocks; arrows, Enter, Escape; + beside a block opens it. |
| 25 | Documents | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | DOCS appflowy-editor | Partial | Present | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | # ## ### - 1. [] > ``` --- all work. |
| 26 | Documents | Inline Markdown shortcuts: **bold** *italic* ~~strike~~ `code` | DOCS appflowy-editor | Present | Present | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | Bug 3 fixed: the space before *italic* is kept. |
| 27 | Documents | Floating toolbar on selection with "Turn into" | CL 0.8.7 | Partial | Present | Present | **Present** | R6-E15 ✓ (t-r6-docs.js) | Floating toolbar on selection with Turn into (9 kinds), marks, link, formula, colours. |
| 28 | Documents | Turn a block into a sub-page | CL 0.7.3 | Missing | Present | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Page → More → Turn a block into a sub-page; a page card replaces it. |
| 29 | Documents | Drag handle to move blocks; + to add a block | CL 0.7.0 | Missing | Present | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) | Hover shows + and a drag handle; dragging moves the block; Alt+Shift+↑/↓. |
| 30 | Documents | Block menu: duplicate, delete, copy link to block, colour | CL 0.7.2 | Missing | Present | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) | Block menu: Turn into, colours, duplicate, delete, copy link to block (opens the item), move, direction. |
| 31 | Documents | Inline page mention / link to page ([[ or @), clickable | src en-US.json slashMenu | Present | Present | Present | **Present** | DOC-19 ✓ (t-docs.js), R6-P02 ✓ (t-r6-pages.js) | [[task:…]] in notes; in pages [[ inserts a clickable page mention. |
| 32 | Documents | @ mention a person (notifies them) | CL 0.9.7 | Partial | Partial | Partial | **Partial** | DOC-20 ✓ (t-docs.js), R6-A06 ✓ (t-r6-ai.js), R7-S02 ✓ (t-r7.js) | @person now also works in the notes body (suggestions, #mentions list). Still nobody is notified (single user). A mention that arrives through sync now raises a notice on that device, but there is still no per-person addressee (single user). |
| 33 | Documents | Inline date / reminder in a document (@date, "Date or Reminder") | src en-US.json slashMenu | Missing | Present | Present | **Present** | R6-E18 ✓ (t-r6-docs.js) | @tomorrow + space inserts a date chip; @ → Remind me writes a real reminder on the item; click to edit. |
| 34 | Documents | "Link to page" block that shows another page as a card | src en-US.json slashMenu | Partial | Present | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Link to page adds a page card; the target lists backlinks. |
| 35 | Documents | Create a sub-page from inside a document (/document, + subpage) | CL 0.7.3 | Missing | Present | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Add a sub-page (toolbar, slash) creates and opens a child; nests in the sidebar (drag to nest). |
| 36 | Documents | Inline database inside a document (new or linked Grid / Board / Calendar) | src en-US.json slashMenu | Missing | Present | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) | Linked view block: a project or saved filter in list/board/table/gantt or month calendar, live and editable. |
| 37 | Documents | Outline / table of contents block (collapsible) | CL 0.10.3/0.10.7 | Missing | Present | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Outline block ([[toc]]) lists the headings, click to scroll. |
| 38 | Documents | Emoji insertion (: shortcut and emoji picker) | CL 0.8.8 | Missing | Present | Present | **Present** | R6-E19 ✓ (t-r6-docs.js) | :smi suggests emoji; /emoji opens a grid of about 190. |
| 39 | Documents | Page icon (emoji / custom image) | docs/knowledge | Partial | Present | Present | **Present** | R6-P05 ✓ (t-r6-pages.js) | Pages take an emoji or an uploaded image / SVG icon (rasterised), shown in the header and sidebar. |
| 40 | Documents | Page cover (image / colour / gradient, reposition) | CL 0.10.9 | Partial | Partial | Present | **Present** | R6-P05 ✓ (t-r6-pages.js), R7-U10 ✓ (t-r7.js), R7-S02 ✓ (t-r7.js), R8-U01 ✓ (t-r8.js) | Pages and now projects: colour, gradient or uploaded image cover, reposition, remove, survives reload and syncs. The project banner sits at the top of the project body (below the header and quick-add bar), not above the title. Round 4: bug 4 fixed — the project banner is drawn above the project title at 1280 px and at 400 px light/dark (R8-U01, `r8-narrow-cover-*.png`). |
| 41 | Documents | Find and replace inside a document | docs/knowledge | Missing | Present | Present | **Present** | R6-E20 ✓ (t-r6-docs.js) | Ctrl+F find bar: count, next/previous, replace, replace all. |
| 42 | Documents | Undo / redo in the editor | docs/knowledge | Missing | Present | Present | **Present** | R6-E01 ✓ (t-r6-docs.js) | Bug 1 fixed: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo and redo typing and block commands. |
| 43 | Documents | Paste Markdown or HTML and keep the structure | CL 0.8.4 | Present | Present | Present | **Present** | DOC-25 ✓ (t-docs.js), R6-E24 ✓ (t-r6-docs.js) | Bug 7 fixed: pasted HTML keeps its structure; inline styles are stripped. |
| 44 | Documents | Document width setting (standard / full width) | CL 0.7.0 | Missing | Present | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Per-page Full width toggle. |
| 45 | Documents | Lock a page (read-only) | CL 0.8.4 | Missing | Present | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Lock page: title and body read-only, block tools hidden. |
| 46 | Documents | Text direction: LTR / RTL / auto per paragraph | src en-US.json settings | Partial | Present | Present | **Present** | R6-E21 ✓ (t-r6-docs.js) | Each paragraph follows its own text direction (Hebrew is RTL in an English UI); block menu forces LTR/RTL (stored as U+200E/U+200F). |
| 47 | Documents | Word and character count | docs/knowledge | Missing | Present | Present | **Present** | R6-E22 ✓ (t-r6-docs.js) | Live word and character count under the editor (Markdown markers not counted). |
| 48 | Page tree & sidebar | Nested pages in the sidebar tree, expand / collapse | docs/knowledge | Present | Present | Present | **Present** | TREE-01 ✓ (t-tree.js) | The tree holds projects (task lists with notes), not documents. |
| 49 | Page tree & sidebar | Create a sub-page from a page | CL 0.7.2 | Present | Present | Present | **Present** | TREE-01 ✓ (t-tree.js) | Project menu → Create sub-project; no + button on hover in the sidebar. |
| 50 | Page tree & sidebar | Rename a page | CL 0.7.1 | Present | Present | Present | **Present** | TREE-02 ✓ (t-tree.js) | Through Edit project; no inline title editing on the page. |
| 51 | Page tree & sidebar | Favourites: add / remove, shown first in the sidebar, reorder | CL 0.8.1 | Present | Present | Present | **Present** | TREE-03 ✓ (t-tree.js) |  |
| 52 | Page tree & sidebar | Recent pages | docs/knowledge | Partial | Present | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) | Recent section in the sidebar (pages, task pages, projects, filters), survives reload (per device). |
| 53 | Page tree & sidebar | Trash: restore, delete permanently | docs/knowledge | Present | Present | Present | **Present** | TREE-05 ✓ (t-tree.js), R6-P01 ✓ (t-r6-pages.js) | Projects and now pages (Trash → Pages tab). |
| 54 | Page tree & sidebar | Duplicate a page with its content | docs/knowledge | Present | Present | Present | **Present** | TREE-06 ✓ (t-tree.js) |  |
| 55 | Page tree & sidebar | Move a page under another parent | CL 0.7.0 | Present | Present | Present | **Present** | TREE-07 ✓ (t-tree.js) |  |
| 56 | Page tree & sidebar | Reorder pages by drag in the sidebar | docs/knowledge | Present | Present | Present | **Present** | TREE-08 ✓ (t-tree.js) |  |
| 57 | Page tree & sidebar | Spaces: named sections of the sidebar that group pages | docs/knowledge | Present | Present | Present | **Present** | TREE-09 ✓ (t-tree.js) | Areas group projects under headings; space permissions (public/private) are multi-user — see 135. |
| 58 | Page tree & sidebar | Several workspaces: create and switch | docs/knowledge | Present | Present | Present | **Present** | TREE-10 ✓ (t-tree.js) |  |
| 59 | Page tree & sidebar | Breadcrumbs for nested pages | CL 0.10.9 | Present | Present | Present | **Present** | TREE-13 ✓ (t-tree.js) |  |
| 60 | Page tree & sidebar | Hide / show the sidebar | docs/knowledge | Present | Present | Present | **Present** | TREE-14 ✓ (t-tree.js) | Ctrl+\ (focus mode); sidebar width cannot be dragged. |
| 61 | Page tree & sidebar | Open pages in tabs | CL 0.12.2 | Different by design | Different by design | Different by design | **Different by design** | TREE-15 ✓ (t-tree.js) | Every page has its own URL, so browser tabs replace AppFlowy's in-app tab strip. |
| 62 | Databases — views | Grid view: rows and property columns | docs/knowledge | Present | Present | Present | **Present** | DB-01 ✓ (t-db.js) | Columns are a fixed set of task fields. |
| 63 | Databases — views | Edit cells directly in the grid | docs/knowledge | Missing | Present | Present | **Present** | R6-D02 ✓ (t-r6-db.js), R7-U01 ✓ (t-r7.js) | In-place cell editing; bug 1 fixed: ← / → move the cell cursor and focus stays in the grid. |
| 64 | Databases — views | Add a row from the bottom of the grid | docs/knowledge | Present | Present | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 65 | Databases — views | Show / hide properties per view | docs/knowledge | Present | Present | Present | **Present** | R6-D03 ✓ (t-r6-db.js) | Columns menu shows/hides built-in and custom properties per view; survives reload. |
| 66 | Databases — views | Reorder and resize columns | docs/knowledge | Missing | Present | Present | **Present** | R6-D03 ✓ (t-r6-db.js) | Drag a header to reorder, drag its edge to resize (width saved per view). |
| 67 | Databases — views | Sort by one or more properties | docs/knowledge | Present | Present | Present | **Present** | DB-04 ✓ (t-db.js) |  |
| 68 | Databases — views | Filters with per-type conditions (text contains, number >, date before, select is, checkbox) | src filter_entities | Present | Present | Present | **Present** | DB-05 ✓ (t-db.js) | Filters are a typed query (validated) instead of per-field menus. |
| 69 | Databases — views | Advanced filters: AND / OR groups | CL 0.11.1 | Present | Present | Present | **Present** | DB-05 ✓ (t-db.js) |  |
| 70 | Databases — views | Group rows by a property in the Grid | CL 0.11.1 | Missing | Present | Present | **Present** | R6-D05 ✓ (t-r6-db.js) | Grid → Group by any property, collapsible group rows with counts. |
| 71 | Databases — views | Board view: cards in columns | docs/knowledge | Present | Present | Present | **Present** | DB-07 ✓ (t-db.js) | Columns are the board's own buckets, not options of a select property. |
| 72 | Databases — views | Drag cards between and within columns | docs/knowledge | Present | Present | Present | **Present** | DB-07 ✓ (t-db.js) |  |
| 73 | Databases — views | Board columns: add, rename, delete, hide, reorder, colours | CL 0.7.0 | Partial | Present | Present | **Present** | R6-D06 ✓ (t-r6-db.js) | Columns grouped by a select take the option colours; manual columns get a colour from the column menu. |
| 74 | Databases — views | Board grouped by a property (select, multi-select, checkbox, date, person…) | docs/knowledge | Partial | Present | Present | **Present** | R6-D06 ✓ (t-r6-db.js), R7-U04 ✓ (t-r7.js) | Board → Group by select / checkbox / … ; dragging or adding a card sets the value; "Board columns" returns to manual buckets. Minor: the Group by change is ignored while the column's add-card box still has focus. Bug 4 fixed: Group by applies at once while an add-card box has focus. |
| 75 | Databases — views | Card properties and card cover image | CL 0.7.0 | Partial | Present | Present | **Present** | R6-D07 ✓ (t-r6-db.js) | Card properties picker (built-in and custom) and a card cover (first image attachment or a Files property). |
| 76 | Databases — views | Calendar view (month / week) of rows by date | docs/knowledge | Present | Present | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 77 | Databases — views | Drag a row to another day to reschedule | docs/knowledge | Present | Present | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 78 | Databases — views | Unscheduled rows panel in the calendar | docs/knowledge | Present | Present | Present | **Present** | DB-11 ✓ (t-db.js) | In the week view. |
| 79 | Databases — views | Create a row on a chosen day | docs/knowledge | Present | Present | Present | **Present** | DB-10 ✓ (t-db.js) | Pick the day, then quick add. |
| 80 | Databases — views | Calendar settings: date property used, first day of week, show weekends | docs/knowledge | Partial | Present | Present | **Present** | R6-D08 ✓ (t-r6-db.js), R7-U06 ✓ (t-r7.js) | Calendar picks its date property, hides weekends, follows the week start. Bug 6 fixed: chips move with a real mouse (Playwright mouse and dragTo) and write the chosen property; a plain click still opens the row. |
| 81 | Databases — views | Gallery view | CL 0.11.1 | Missing | Present | Present | **Present** | R6-D07 ✓ (t-r6-db.js) | Gallery view: responsive card grid with cover and chosen properties. |
| 82 | Databases — views | List view | CL 0.11.1 | Present | Present | Present | **Present** | DB-12 ✓ (t-db.js) |  |
| 83 | Databases — views | Chart view (bar / pie / line from a property) | CL 0.11.1 | Partial | Present | Present | **Present** | R6-D09 ✓ (t-r6-db.js), DB-14 ✓ (t-db.js) | Chart view per project: bar, pie, line by any groupable property; count / sum / average of a number property; legend and table. |
| 84 | Databases — views | Feed view | CL 0.11.2 | Missing | Present | Present | **Present** | R6-D10 ✓ (t-r6-db.js), R7-U02 ✓ (t-r7.js) | Feed view; bug 2 fixed: a new post shows at once and the post box keeps focus. |
| 85 | Databases — views | Form view to collect new rows | RN 0.14.2 | Missing | Present | Present | **Present** | R6-D10 ✓ (t-r6-db.js) | Form view: editable title and questions, submit creates a row with the values, "Submit another response". |
| 86 | Databases — views | Several views per database: add, rename, delete | docs/knowledge | Present | Present | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 87 | Databases — views | Linked view: the same rows shown elsewhere with its own filter/layout | src en-US.json slashMenu | Partial | Present | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) | A project or saved filter shown inside a page with its own layout. |
| 88 | Databases — rows | Row detail page: properties plus a document body | docs/knowledge | Present | Present | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 89 | Databases — rows | Row as a full page (open full page, favourite, mention) | RN 0.13.0 | Partial | Present | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) | Open as full page: task notes in the block editor, can be favourited into the sidebar. |
| 90 | Databases — rows | Duplicate, delete, insert rows | docs/knowledge | Present | Present | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 91 | Databases — rows | Select several rows and act on them together | CL 0.11.1 | Present | Present | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 92 | Databases — rows | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | src CalculationType | Missing | Present | Present | **Present** | R6-D04 ✓ (t-r6-db.js) | Calculation row under every grid column, per view: count, empty, not empty, %, sum/avg/median/min/max, checked, earliest/latest. |
| 93 | Databases — rows | Search inside a database | CL 0.10.9 | Present | Present | Present | **Present** | DB-05 ✓ (t-db.js), R6-D12 ✓ (t-r6-db.js) | View filter, board search, and Search also finds property text. |
| 94 | Databases — rows | Compact mode | CL 0.8.5 | Present | Present | Present | **Present** | DB-19 ✓ (t-db.js) |  |
| 95 | Databases — properties | Text property | src FieldType enum | Partial | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js) | User-defined Text properties per project, edited in the grid and the row detail. |
| 96 | Databases — properties | Number property | src FieldType enum | Partial | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D04 ✓ (t-r6-db.js) | Number properties, sortable, filterable, summable. |
| 97 | Databases — properties | Number formats (currency, percent, thousands separator) | src NumberFormatPB | Missing | Present | Present | **Present** | R6-D04 ✓ (t-r6-db.js) | Plain, thousands, percent, currency (30) and decimals; used in cells and calculations. |
| 98 | Databases — properties | Single select with coloured options | src FieldType enum | Partial | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D06 ✓ (t-r6-db.js) | Select (and multi-select) properties with coloured options. |
| 99 | Databases — properties | Multi-select with coloured options, created inline | src FieldType enum | Present | Present | Present | **Present** | DB-21 ✓ (t-db.js) | Tags (and contexts) are one global multi-select. |
| 100 | Databases — properties | Date property with time and format | src FieldType enum | Present | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 101 | Databases — properties | Date range (start → end) | src FieldType enum | Present | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 102 | Databases — properties | Checkbox property | src FieldType enum | Partial | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D02 ✓ (t-r6-db.js) | Checkbox properties (grid, cards, form, board grouping). |
| 103 | Databases — properties | URL property | src FieldType enum | Present | Present | Present | **Present** | DB-23 ✓ (t-db.js) | Links list on the row. |
| 104 | Databases — properties | Checklist property with progress | src FieldType enum | Present | Present | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 105 | Databases — properties | Relation to rows (two-way) | CL 0.10.7 | Present | Present | Present | **Present** | DB-24 ✓ (t-db.js), R6-D11 ✓ (t-r6-db.js) | Task relations, plus a Relation property to rows of a chosen project. |
| 106 | Databases — properties | Rollup of related rows | CL 0.10.9 | Missing | Present | Present | **Present** | R6-D11 ✓ (t-r6-db.js) | Rollup over a Relation property: count, sum, average, median, min, max, % checked, show values. |
| 107 | Databases — properties | Created time and last modified time | src FieldType enum | Present | Present | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 108 | Databases — properties | Person property | CL 0.10.0 | Partial | Partial | Partial | **Partial** | DB-26 ✓ (t-db.js), R6-D01 ✓ (t-r6-db.js) | A Person property type now exists (names from the people list); still no workspace members. |
| 109 | Databases — properties | Files & media property | src FieldType enum | Present | Present | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 110 | Databases — properties | Time property (duration / time tracking) | src FieldType enum | Present | Present | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 111 | Databases — properties | AI Summary property (auto-filled) | src FieldType enum | Missing | Present | Present | **Present** | R6-A04 ✓ (t-r6-ai.js) | AI summary property, filled on demand through the active model. |
| 112 | Databases — properties | AI Translate property (auto-filled) | src FieldType enum | Missing | Partial | Present | **Present** | R6-A04 ✓ (t-r6-ai.js), R7-A07 ✓ (t-r7.js) | Each AI translation property has its own "Translate into" language in the Properties dialog (stored, survives reload): one project holds German and French columns. |
| 113 | Databases — properties | Add a property of a chosen type; change a property's type keeping data | docs/knowledge | Missing | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D12 ✓ (t-r6-db.js), R6-S01 ✓ (t-r6-pages.js) | Properties dialog adds 15 types (+2 AI); type change converts values; properties work in filters, saved filters, search and CSV export. |
| 114 | Databases — properties | Rename / delete / duplicate a property; property icons | CL 0.7.1 | Missing | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js) | Rename, reorder, duplicate (with values), delete (two-click), emoji icon shown in headers. |
| 115 | Databases — properties | Hide properties in the row detail | docs/knowledge | Present | Present | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 116 | Databases — properties | Reminder on a date property | docs/knowledge | Present | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 117 | Templates | Template gallery: browse and use ready-made templates | docs/knowledge | Present | Present | Present | **Present** | MISC-01 ✓ (t-misc.js), R8-G01 ✓ (t-r8.js) | Bundled only; no online community gallery. Round 4: 45 templates, 11 categories + All, search filters in place, Preview lists the tasks, Use template creates the project (R8-G01). |
| 118 | Templates | Save your own page as a template and reuse it | docs/knowledge | Present | Present | Present | **Present** | MISC-02 ✓ (t-misc.js) |  |
| 119 | Import & export | Import Markdown / text files as pages | docs/knowledge | Partial | Present | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) | Pages → Import: Markdown files become pages; [[Wiki links]] become page links. |
| 120 | Import & export | Import CSV as a database | docs/knowledge | Present | Present | Present | **Present** | MISC-04 ✓ (t-misc.js) |  |
| 121 | Import & export | Import a Notion export | DOCS guides/import-from-notion.md | Missing | Present | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) | Notion "Markdown & CSV" ZIP: page tree, links, CSV databases as projects shown as linked views. |
| 122 | Import & export | Export a page as Markdown | CL 0.8.4 | Partial | Present | Present | **Present** | R6-P08 ✓ (t-r6-pages.js) | Export this page as Markdown, or with sub-pages as a ZIP with relative links. |
| 123 | Import & export | Export a database as CSV | docs/knowledge | Present | Present | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 124 | Import & export | Export as HTML | docs/knowledge | Present | Present | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 125 | Import & export | Export as PDF | CL 0.11.1 | Partial | Partial | Present | **Present** | R6-P08 ✓ (t-r6-pages.js), R7-P10 ✓ (t-r7.js), R8-P01 ✓ (t-r8.js), R8-P02 ✓ (t-r8.js) | Real A4 PDF download. Round 4: Cyrillic, Greek and accented text embed DejaVu Sans (fetched from the jsDelivr address, here served locally), subset with a ToUnicode map — pdftotext reads it and pdffonts shows "emb sub uni = yes"; images are embedded with their caption; tables have grid lines and a shaded header; Latin pages keep the standard fonts with no download (R8-P01). Left: CJK and shaped scripts (Arabic, Hebrew, Indic, Thai) and pages whose font cannot load (offline, claude.ai, desktop CSP) fall back to the print dialog (R8-P02); emoji are left out. |
| 126 | Import & export | Workspace backup and restore | CL 0.9.7 | Present | Present | Partial | **Present** | MISC-09 ✓ (t-misc.js), R7-P14 ✓ (t-r7.js), R7-P11 ✓ (t-r7.js), R7-P12 ✓ (t-r7.js), R8-P15 ✓ (t-r8.js), R8-P16 ✓ (t-r8.js) | Regression fixed (7ac2196, 7a58980). Replace restore puts pages back exactly: an edited page returns to its backed-up text, a purged or trashed page comes back, a page made after the backup is removed, and this survives a reload (R7-P11/P12, R8-P15). With sync on, a page and a task deleted permanently on device B come back on both devices after a Replace restore on A (restore wins over the newer tombstones, real server, R8-P16). Merge restore after a purge still leaves the page gone (R7-P13, unchanged since 307fb75, likely by design). |
| 127 | Collaboration | Real-time co-editing with cursors | docs/knowledge | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 128 | Collaboration | Invite members; roles and guests | CL 0.9.4 | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 129 | Collaboration | Share a page privately; "Shared with me" | CL 0.9.4 | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 130 | Collaboration | Publish a page to the web with a custom URL | CL 0.7.3 | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Public sharing service, out of scope. |
| 131 | Collaboration | Space permissions | RN 0.14.0 | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 132 | Collaboration | Notification centre (mentions, reminders, activity) | CL 0.11.4 | Partial | Partial | Present | **Present** | MISC-10 ✓ (t-misc.js), R6-A06 ✓ (t-r6-ai.js), R7-S02 ✓ (t-r7.js), R8-M01 ✓ (t-r8.js) | Reminder alerts, Activity page and #mentions with an unread state (per device): sidebar count, Unread filter, dot + badge, Mark all as read, opening marks read; a mention arriving from another device raises a notice; one typed locally does not. Round 4: with wave-10 live push (SSE) the mention arrives on B without pressing Sync and still raises the notice and the unread count (R8-M01). R7-S02 now installs its toast hook before the change, because B syncs on its own. |
| 133 | Collaboration | Copy a link to a page | CL 0.7.1 | Present | Present | Present | **Present** | MISC-11 ✓ (t-misc.js) |  |
| 134 | AI | AI writer: continue writing | CL 0.8.5 | Missing | Present | Present | **Present** | R6-A01 ✓ (t-r6-ai.js), MISC-13 ✓ (t-r6-ai.js) | AI button on every note and page: Continue writing → editable result → insert / replace / retry / discard. |
| 135 | AI | AI: improve writing, fix spelling, make shorter / longer | CL 0.8.5 | Missing | Present | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Improve, fix spelling, shorter, longer, change tone. |
| 136 | AI | AI: summarise / explain a selection | docs/knowledge | Missing | Present | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Summarise and Explain on the selection or the whole note. |
| 137 | AI | AI: translate a selection | docs/knowledge | Missing | Present | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Translate the selection; Replace swaps only the selection. |
| 138 | AI | Ask AI anything (slash / space) | src en-US.json slashMenu | Missing | Present | Present | **Present** | R6-A02 ✓ (t-r6-ai.js) | "/ai " at line start, Ctrl+J, slash-menu Ask AI, or the prompt box. |
| 139 | AI | AI chat using workspace pages as sources | CL 0.7.9 | Missing | Present | Present | **Present** | R6-A03 ✓ (t-r6-ai.js) | #ai-chat: sources picked, context retrieved on the device, answers cite items as links. |
| 140 | AI | Choice of model; local AI (Ollama) | CL 0.8.7 | Different by design | Different by design | Different by design | **Different by design** | MISC-14 ✓ (t-misc.js), R6-A05 ✓ (t-r6-ai.js) | Host model on claude.ai; own Anthropic or OpenAI-compatible endpoint + model name in the PWA (any OpenAI-compatible local server); BYO-key providers in the native apps. |
| 141 | AI | AI meeting notes and transcription | CL 0.10.7/0.10.9 | Missing | Present | Present | **Present** | R6-A05 ✓ (t-r6-ai.js), MISC-15 ✓ (t-r6-ai.js) | Meeting notes section: transcript from a recorded audio attachment (OpenAI-compatible speech-to-text, tested against a local fake API), pasted, or dictated (claude.ai); AI writes notes and action items. Unverified against the real service. |
| 142 | AI | AI overview in search | CL 0.9.3 | Missing | Present | Present | **Present** | R6-A03 ✓ (t-r6-ai.js) | Search results offer an AI overview citing matching tasks. |
| 143 | AI | AI turns text into action items | CL 0.11.1 | Partial | Present | Present | **Present** | R6-A02 ✓ (t-r6-ai.js), R6-A05 ✓ (t-r6-ai.js) | Turn into action items reads a note / transcript; items become subtasks, project or Inbox tasks with due dates. |
| 144 | AI | AI image generation | CL 0.8.1 | Missing | Partial | Partial | **Partial** | R6-A05 ✓ (t-r6-ai.js) | Generate image works with an OpenAI-compatible endpoint marked image-capable (tested against a local fake; unverified against the real service); hidden on claude.ai, where the host model has no image output. |
| 145 | Search & shortcuts | Search across page titles and content | CL 0.9.2 | Present | Present | Present | **Present** | MISC-16 ✓ (t-misc.js), R6-P01 ✓ (t-r6-pages.js), R6-P09 ✓ (t-r6-pages.js), R7-U03 ✓ (t-r7.js) | Search finds pages by body text too. |
| 146 | Search & shortcuts | Quick open / command palette by keyboard | docs/knowledge | Present | Present | Present | **Present** | MISC-17 ✓ (t-misc.js), R6-P09 ✓ (t-r6-pages.js), R7-U03 ✓ (t-r7.js) | Ctrl+K palette: ↑ ↓ reach the Pages group, Enter opens the highlighted page; Quick Open (Ctrl+O) lists and opens pages. |
| 147 | Search & shortcuts | Customisable keyboard shortcuts | src en-US.json settings | Present | Present | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 148 | Search & shortcuts | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | docs/knowledge | Partial | Present | Present | **Present** | R6-E16 ✓ (t-r6-docs.js) | Ctrl+B/I/U, Ctrl+E code, Ctrl+Shift+S strike, Ctrl+Shift+H highlight, Ctrl+K link, Ctrl+Alt+0–3. |
| 149 | Search & shortcuts | Shortcut help | src en-US.json settings | Present | Present | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 150 | Settings & theming | Light / dark / system theme | src en-US.json settings | Present | Present | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 151 | Settings & theming | Built-in colour themes | src en-US.json settings | Present | Present | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 152 | Settings & theming | Upload a custom theme | src en-US.json settings | Partial | Present | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Export / import a JSON theme file (colours for light and dark, font); unsafe values dropped; remove restores. |
| 153 | Settings & theming | Font family | src en-US.json settings | Missing | Present | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Font family setting (theme, system, serif, rounded, mono, readable), per device. |
| 154 | Settings & theming | Font size / UI scale | src en-US.json settings | Partial | Present | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Text size 85–135 % scales the interface, per device. |
| 155 | Settings & theming | Date format and time format | src en-US.json settings | Present | Present | Present | **Present** | MISC-22 ✓ (t-misc.js), R8-F01 ✓ (t-r8.js) | 12/24-hour follows the language. Round 4: explicit Time format setting (12 / 24-hour) independent of the language: 14:30 vs 2:30 PM in an English UI (R8-F01). |
| 156 | Settings & theming | First day of the week | CL 0.9.8 | Present | Present | Present | **Present** | MISC-22 ✓ (t-misc.js) |  |
| 157 | Settings & theming | Interface languages and RTL layout | src en-US.json settings | Present | Present | Present | **Present** | MISC-23 ✓ (t-misc.js) |  |
| 158 | Settings & theming | Date, language and week start sync across devices | CL 0.9.8 | Present | Present | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 159 | Settings & theming | Notification settings | CL 0.10.3 | Present | Present | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 160 | Platform | Offline / local-first: works with no network | docs/knowledge | Present | Present | Present | **Present** | MISC-25 ✓ (t-misc.js), R6-E23 ✓ (t-r6-docs.js) | Bug 6 fixed: the offline Markdown preview keeps dividers, nested lists and data: images. |
| 161 | Platform | Self-hosted server (Docker) | docs/knowledge | Present | Present | Present | **Present** | MISC-26 ✓ (t-misc.js) |  |
| 162 | Platform | Sync across devices | docs/knowledge | Present | Present | Present | **Present** | MISC-26 ✓ (t-misc.js), R6-S01 ✓ (t-r6-pages.js), R7-S02 ✓ (t-r7.js), R7-X04 ✓ (t-r7.js), R8-S01 ✓ (t-r8.js), R8-S02 ✓ (t-r8.js) | Also pages and custom property definitions/values sync through the real sync server between two profiles. Wave 9: concurrent edits to different blocks of one page on two devices merge (real server); after the merge the body gained two leading blank lines (cosmetic). Round 4: bug 2 fixed — six rounds of concurrent first-block / last-block edits on two devices over a real server keep both edits, converge, and never add leading or doubled blank lines (R8-S01). Trash and Delete permanently travel between devices (R8-S02). |
| 163 | Platform | Web app (installable) | CL 0.7.9 | Present | Present | Present | **Present** | MISC-27 ✓ (t-misc.js) |  |
| 164 | Platform | Desktop apps (macOS, Windows, Linux) | docs/knowledge | Native — not testable here | Native — not testable here | Native — not testable here | **Native — not testable here** | — | desktop/ (Tauri). |
| 165 | Platform | Mobile apps (iOS, Android) | docs/knowledge | Native — not testable here | Native — not testable here | Native — not testable here | **Native — not testable here** | — | mobile/ (Capacitor). |
| 166 | Platform | Share to the app; home-screen widgets | CL 0.9.9/0.10.0 | Native — not testable here | Native — not testable here | Native — not testable here | **Native — not testable here** | — | Android "Share to Trellis" in mobile/scripts/setup-native.js; no widgets found. |
| 167 | Platform | Phone-width layout (and dark mode) | docs/knowledge | Present | Present | Present | **Present** | MISC-28 ✓ (t-misc.js), R6-L01 ✓ (t-r6-pages.js), R7-U07 ✓ (t-r7.js), R7-L02 ✓ (t-r7.js), R8-U01 ✓ (t-r8.js), R8-L02 ✓ (t-r8.js) | Also the wave-8 surfaces (page, grid with properties, gallery, chart, form, feed, calendar, AI chat, mentions) at 400 px light/dark. Bug 7 fixed: no left gutter on pages at 400 px. Wave-9 surfaces (project cover, wide table, mentions, sync settings, stickies) fine at 400 px light/dark. Round 4: AI chat with saved chats and answer actions, template gallery, settings and the project cover fine at 400 px light/dark, no page errors (R8-L02, R8-U01). |
| 168 | Documents | Quick Notes: a panel of short free-form notes that are not pages or tasks | src en-US.json quickNote | — | — | Present | **Present** | R7-X02 ✓ (t-r7.js) | Stickies page (sidebar): add, title + body, colours, reorder, search; survives reload; not tasks. |
| 169 | AI | AI chat answers: add a message to a page, regenerate, chats kept in the sidebar | src en-US.json chat | — | — | Missing | **Present** | R7-X03 ✓ (t-r7.js), R8-C01 ✓ (t-r8.js) | Wave 10: each answer has Add to page (new page, or appended to an existing page; the cited task becomes a [[task:…]] link), Copy (plain text, citation as the title), Make tasks (action items) and, on the last answer, Regenerate (asks again, replaces the answer). Chats are saved on the device and listed beside the chat: the last chat reopens after reload, others open and continue, rename, two-click delete (R8-C01). Per device, not synced (AppFlowy keeps chats in the cloud workspace). |
| 170 | Documents | Block text alignment: align a paragraph or heading left / centre / right (block menu or toolbar) | src en-US.json document.plugins.optionAction.align | — | — | — | **Present (fixed)** | R8-A01 ✗ (t-r8.js), W11N-09 (test/wave11-notes.smoke.js) | Added in round 4. The block menu offers Turn into, colours, duplicate, delete, copy link, move and text direction; the floating toolbar offers marks, link, formula, highlight and colours. No alignment for paragraphs or headings (images and table columns can be aligned). Wave 11: the block menu of a paragraph or heading has Align left / centre / right, and the floating toolbar has the same three buttons for the selected blocks. Stored as a trailing `<!-- align:center -->` comment before any `^id` (documented in js/appflowy-editor.js; other Markdown tools hide it); left is the default and writes nothing; "Turn into" keeps it. |

## Changed vs round 3 (overall round 7)

| # | Feature | Round 3 | Round 4 | Why |
|---|---|---|---|---|
| 126 | Workspace backup and restore | Partial (regression) | **Present** | R7-P11 and R7-P12 now pass. A Replace restore returns an edited page to its backed-up text and brings back a purged page. R8-P15 adds more: a trashed page comes back, a page made after the backup is removed, and the result survives a reload. R8-P16 uses two profiles over a real server. A page and a task were trashed and then deleted permanently on B, and both disappeared on A. A Replace restore on A brought both back on A, and they reached B after sync, because the restore wins over the newer tombstones. |
| 169 | AI chat answer actions and saved chats | Missing | **Present** | R8-C01 checked each action. **Copy** puts plain text on the clipboard with the citation as the task title. **Add to page** creates a new page with a `[[task:…]]` link, or appends to an existing page. **Regenerate** asks the model again and replaces the answer. **Make tasks** offers 2 action items. The chat reopens after a reload. A second chat is listed, and the first can be reopened and continued, renamed, and deleted with two clicks. Chats are per device, not synced. |
| 170 | *(new)* Block text alignment | — | **Present (fixed)** | R8-A01 found no alignment in the block menu or the floating toolbar. Only images and table columns can be aligned. Wave 11: fixed, W11N-09. |

Rows 16, 20, 21, 40, 125 and 162 were already Present in round 3. Their round-3 caveats or bugs are now fixed or improved, and the new tests were added to their evidence (see "Builder claims").

## Builder claims

**Confirmed:**

| Claim | Evidence |
|---|---|
| **169**: answer actions and saved chats | R8-C01 (above). |
| **125**: Unicode PDF, images, grid lines | R8-P01: a Cyrillic/Greek/accented page downloads as a real PDF. The font is fetched from the jsDelivr address. `pdffonts` shows `DejaVuSans` / `DejaVuSans-Bold`, CID TrueType, emb / sub / uni = yes, and pdftotext reads all the text. `pdfimages` lists the embedded image, and the caption is under it. The rendered page shows table grid lines and a shaded header (`r8-pdf-page-1.png`). A Latin page uses Helvetica with no download. **Left:** CJK opens the print dialog (R8-P01), and so does a page whose font cannot load (R8-P02). |
| **20**: PDF by web address embeds | R8-E01: the browser build shows `<object type="application/pdf" data="https://…/manual.pdf">` plus the link, and again after reload. R8-E02: with the claude.ai host present it stays a link. The desktop CSP case is not testable here. |
| **21**: link previews in the apps without a sync server | Harness only. R8-L01 used a faked `TrellisPlatform` (env + http), because no native build runs here and the plain web build has no `TrellisPlatform` at all. The public card filled with title, description and site name, and a 192.168.x card was not fetched. `hostOk` refuses 127.x, 10.x, `.local` and `::1`. Row 21 was already Present (sync-server previews, R7-S03), so this claim changes no status, but it is **unverified in a real desktop or mobile app**. |
| **16 / bug 3**: table toolbar in the drawer | R8-T01: the toolbar ends at 1251 px, inside the drawer (1280). It does not overlap row 2, including after a real-mouse column resize. |
| **40 / bug 4**: project cover above the title | R8-U01: at 1280 px the cover bottom is at 237 and the title top at 251. At 400 px the cover is at 69–169 and the title at 181, in light and dark. There is no horizontal scroll. |
| **162 / bug 2**: blank lines after a merge | R8-S01: six rounds of concurrent first-block (B) and last-block (A) edits over a real server. Every body stays `Alpha…\n\nBeta line\n\nGamma…` and the two devices converge. |
| **126**: restore fix, including restore vs tombstones | R7-P11/P12, R8-P15, R8-P16. |

**Not confirmed:** no claim was rejected at its claimed status. Two caveats stand:
- **Row 21:** the native fetch path is checked only against a fake platform layer.
- **Row 16:** "blocks inside cells" still means list lines only, not images or code blocks.

**Also seen:** R8-F01 confirms the wave-10 time-format setting for row 155: 14:30 vs 2:30 PM in an English UI. R8-G01 confirms the wave-10 template gallery for row 117: 45 templates, 11 categories, search, preview, and use. R8-M01 confirms live push for row 132: a mention arrives on B without pressing Sync and raises the notice and the unread count.

## Round-3 bugs

| Round-3 bug | Status at f8b0fa1 | Evidence |
|---|---|---|
| 1. Replace restore does not reset pages (regression, data safety) | **Fixed** | R7-P11, R7-P12, R8-P15, R8-P16 |
| 2. Leading blank lines after a page merge | **Fixed** | R8-S01 |
| 3. Table toolbar overflows the task drawer / covers the next row | **Fixed** | R8-T01 |
| 4. Project cover below the header and quick-add | **Fixed** | R8-U01, `r8-narrow-cover-light.png` / `-dark.png` |

## Security check: outgoing webhook / Slack / Web Push targets (requested)

**Bug confirmed (server, SSRF).** The check is `checkTarget()` in `server/src/w10-int.js`. It blocks only `localhost`, `*.localhost` and literal private IPs (`net.isIP(host) && ipBlocked(host)`). It never resolves a host name. Delivery then uses plain global `fetch` on the URL, so nothing pins the connection to a checked address.

R8-SEC1 ran a real server with a test-only resolver preload (`fake-dns.js`, `hooks.example.com → 127.0.0.1`). It also used the container's own `/etc/hosts` name `vm → 127.0.0.1`.

| Target | Result |
|---|---|
| `http://localhost:…` and `http://127.0.0.1:…` | Refused with HTTP 400 (correct). |
| `http://hooks.example.com:…/hook` and `http://vm:…/hook` | **Accepted** (200). `POST /v1/hooks/test` **delivered a signed ping to the private listener** on 127.0.0.1 (status 200, received `ping`). |
| Slack URL `https://hooks.example.com:…/slack` | **Accepted** (200). |
| Web Push endpoint `https://hooks.example.com:…/push` | **Accepted** (201). |
| The same two names through `/v1/link-preview` (built on `fetch-ics.js`) | **Refused** with 403. `fetch-ics.js` resolves every address with `dns.lookup({all:true})`, refuses the request if any address is private, and pins the socket to the checked address (custom `lookup`), so DNS rebinding is also covered. |

Impact: anyone holding a sync token can make the server POST to internal hosts. The request is blind and carries a JSON body: hooks, Slack digests, push. The same holds for any DNS-rebinding name. Fix (S): route webhook, Slack and push delivery through the `createIcsFetcher` resolve-and-pin logic, or resolve and check in `checkTarget` and again at delivery with a pinned `lookup`. Keep `TRELLIS_SYNC_HOOK_ALLOW_HOSTS` as the opt-out. `redirect: "manual"` is already set for hooks.

## Other observations

1. **A permanent delete without the Trash does not travel (low, API-only).** `AppflowyPages.purge(id)` or `purgeTask(id)` on a record that was never trashed disappears on that device. At the next sync the other device keeps its copy, and the record comes back. R8-S02 first variant; the behaviour is the same at 54a489e. The UI flow (Trash, sync, Delete permanently) does travel correctly (R8-S02). This matters only for code or plug-ins that purge directly. Size S. **Fixed in wave 11:** a purge of a never-trashed task or page stamps its tombstone past the merge's 30 s delete window, so it reaches the other devices (W11X-S10, app/test/wave11-sec.smoke.js).
2. **Test-harness note, not a bug.** Wave-10 live push makes a second device sync by itself within about a second. Tests that hook toasts after an upload now miss the notice. R7-S02 was adjusted for this.
3. **No page errors and no layout problems found.** No test threw a page error. At 400 px in light and dark there is no horizontal scroll in any of these: AI chat with saved chats and answer actions, the template gallery, settings, and the project cover (R8-L02, R8-U01, `r8-narrow-chat-*.png`). In dark mode the body is `rgb(17,22,19)`, and the saved-chats panel uses the dark surface.

## Checklist notes

- **Row added:** 170, block text alignment. AppFlowy's block action menu has Align → left / centre / right (`document.plugins.optionAction.align`). Trellis aligns only images and table columns. No rows were removed.
- **Like-for-like:** on round 3's 169 rows, round 4 scores **96.9%** strict and **97.8%** including partial.
- **Not added:** features that are multi-user only stay covered by the N/A rows 127–131.

## Prioritised remaining gaps

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | — (server) | Webhook / Slack / Web Push targets: resolve host names, refuse private addresses and pin the connection, as `fetch-ics.js` does (SSRF, above) | S |
| P2 | 170 | Block text alignment: left / centre / right for paragraphs and headings, in the block menu and the floating toolbar, stored in the Markdown | S |
| P2 | 16 | Arbitrary blocks inside table cells (images, code, nested blocks), not just list lines | M |
| P2 | 125 | PDF export for CJK and shaped scripts (Arabic, Hebrew, Indic, Thai) without the print dialog; emoji | M |
| P3 | 21 | Verify native link previews in a real desktop or mobile build (checked only with a fake platform layer) | S |
| P3 | 169 | Sync saved AI chats across devices (AppFlowy keeps them in the workspace); now per device | M |
| P3 | — | Make `purge` of a live record write a travelling tombstone, as it does after Trash (observation 1) | S |
| P3 | 32 | Notify the mentioned person specifically when sync has several users | M |
| — | 144 | Image generation inside claude.ai: blocked until the host offers image output | — |
| — | 108 | Person property tied to real workspace members: needs multi-user support | L |
