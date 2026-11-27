# Full benchmark: Trellis vs AppFlowy, round 9 (fifth AppFlowy audit)

- **Tool:** AppFlowy (appflowy.com, github.com/AppFlowy-IO/AppFlowy), the open-source Notion alternative with documents, databases and AI, AGPL-3.0. Docs, shipped strings and source were read for behaviour only; nothing was copied.
- **Source basis:** docs + code, as in earlier rounds (changelog to 0.11.4, 0.12–0.14 release notes, `flowy-database2` entities, docs repo, `en-US.json`). Round 9 re-read `en-US.json` for completeness and added rows 171–174 (`grid.field.wrapCellContent`, `notificationHub.archive*`, `grid.settings.duplicateView`, `space.duplicate`).
- **Date:** 2026-11-18 · **Trellis commit:** `b99e899` (feat/sync-and-native, "Tested: red-team rounds 2-3 fixes"), frozen with `git archive b99e899` into `fullbench/appflowy/trellis-r9/` (+ `app/vendor`). Nothing in /home/user/trellis was written.
- **Earlier AppFlowy reports:** overall round 5 (`e8cf2f7`, `round5/`), 6 (`307fb75`, `round6/`), 7 (`54a489e`, `round7/`), 8 (`f8b0fa1`, `round8/FULL-APPFLOWY.md`). AppFlowy was not audited in rounds 1–4.
- **Auditor stance:** independent. Builder claims in `docs/benchmarks/FULL-APPFLOWY.md` at b99e899 (row 170 "Present (fixed)", round-8 observation 1 "Fixed in wave 11", the round-8 SSRF fix in commits 886f93e…885cd07) were treated as unverified; every status rests on the auditor's own tests.
- **How the tests run:** Playwright Chromium, locale en-US, 1280×860, plus 400×860 light and dark; real mouse/keyboard; real `server/src/server.js` processes for sync, restore, mention, SSRF and purge tests; PDFs checked with poppler tools; host AI mocked with `window.claude.use('sample')`. Any page error fails a test.
  - **Harness changes this round (not app changes):** the CDN stub now sends `Access-Control-Allow-Origin: *` like cdnjs does — Mermaid/KaTeX are now loaded with SRI + `crossorigin`, which needs CORS (the vendored files' SHA-384 match the app's pinned hashes); R6-E05 scrolls the Mermaid block into view (diagrams now render lazily); R6-P02 accepts the new inline wave-11 `[[` picker as well as the old modal. The runner relaunches Chromium once if it crashes (a shared-container crash killed the first run).
- **Tests:** 188 in total; 183 pass. All 177 round-8 tests were re-run against b99e899: 175 passed first time, the 2 failures were the harness issues above and pass after the fix. 11 tests are new (`t-r9.js`, R9-*); the 5 failures (R9-H01, W01, N01, V01, SP01) are the evidence for the gaps in rows 4 and 171–174.
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules AF_REPO=trellis-r9 node run.js [regex]` → `results.json` (row-tagged id → pass/fail + message). `gen5.py` builds the tables and asserts that every Present row's tests pass.
  - **Performance:** R9-PF01 (own test, 10,000 tasks / 50 projects incl. one with 2,000 tasks / 500 pages from `app/test/perf-data.js`, IndexedDB) and the builders' `npm run perf:quick` run in the frozen copy (`perf-quick-r9.log`).

## Score (rounds 1–9)

| Status | Rounds 1–4 | Round 5 / AF 1 (e8cf2f7) | Round 6 / AF 2 (307fb75) | Round 7 / AF 3 (54a489e) | Round 8 / AF 4 (f8b0fa1) | Round 9 / AF 5 (b99e899) |
|---|---|---|---|---|---|---|
| Present | — | 72 | 148 | 154 | 156 | 156 |
| Partial | — | 38 | 9 | 4 | 3 | 5 |
| Missing | — | 47 | 0 | 1 | 1 | 3 |
| Different by design | — | 2 | 2 | 2 | 2 | 2 |
| N/A (web) | — | 5 | 5 | 5 | 5 | 5 |
| Native — not testable here | — | 3 | 3 | 3 | 3 | 3 |
| **Total rows** | not audited | **167** | **167** | **169** | **170** | **174** |
| **Coverage** = Present ÷ (all − N/A − Native) | — | 72 ÷ 159 = **45.3%** | 148 ÷ 159 = **93.1%** | 154 ÷ 161 = **95.7%** | 156 ÷ 162 = **96.3%** | 156 ÷ 166 = **94.0%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | — | (72 + 0.5 × 38) ÷ 159 = **57.2%** | (148 + 0.5 × 9) ÷ 159 = **95.9%** | (154 + 0.5 × 4) ÷ 161 = **96.9%** | (156 + 0.5 × 3) ÷ 162 = **97.2%** | (156 + 0.5 × 5) ÷ 166 = **95.5%** |

On the same 170 rows as round 8 (without rows 171–174, added in round 9): 156 Present, 4 Partial, 0 Missing → **96.3%** strict, **97.5%** incl. partial (round 8: 96.3% / 97.2%).

## Group breakdown (round 9; round-8 coverage in brackets)

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Documents | 49 | 47 | 2 | 0 | 0 | 0 | 0 | 96% (96%) | 98% (97%) |
| Page tree & sidebar | 15 | 13 | 0 | 1 | 1 | 0 | 0 | 87% (93%) | 87% (93%) |
| Databases — views | 28 | 26 | 1 | 1 | 0 | 0 | 0 | 93% (100%) | 95% (100%) |
| Databases — rows | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Databases — properties | 22 | 21 | 1 | 0 | 0 | 0 | 0 | 95% (95%) | 98% (98%) |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Import & export | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Collaboration | 8 | 2 | 0 | 1 | 0 | 5 | 0 | 67% (100%) | 67% (100%) |
| AI | 12 | 10 | 1 | 0 | 1 | 0 | 0 | 83% (83%) | 88% (88%) |
| Search & shortcuts | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Settings & theming | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% (100%) | 100% (100%) |
| Platform | 8 | 5 | 0 | 0 | 0 | 0 | 3 | 100% (100%) | 100% (100%) |

## Full table

Test outcome: ✓ = passed, ✗ = failed (a ✗ on a non-Present row is the evidence for the gap). R5–R8 = statuses in overall rounds 5–8. Every Present row's tests passed.

| # | Group | Feature (reference behaviour) | Source | R5 | R6 | R7 | R8 | Status (R9) | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Documents | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | docs/knowledge | Partial | Present | Present | Present | **Present** | R6-P01 ✓ (t-r6-pages.js), R6-S01 ✓ (t-r6-pages.js), DOC-01 ✓ (t-docs.js), R7-U03 ✓ (t-r7.js), R7-U08 ✓ (t-r7.js), R7-S02 ✓ (t-r7.js) | Pages are their own synced records (wave 9). Ctrl+K Enter and Quick Open (Ctrl+O) open pages (bug 3 fixed); go() while editing shows the new page (bug 8 fixed). |
| 2 | Documents | Inline formatting: bold, italic, strikethrough, inline code, link (toolbar + Ctrl+B/I) | src en-US.json slashMenu | Present | Present | Present | Present | **Present** | DOC-02 ✓ (t-docs.js) |  |
| 3 | Documents | Underline, text colour and highlight colour | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-E15 ✓ (t-r6-docs.js), R6-E16 ✓ (t-r6-docs.js) | Underline, 9 text and 9 background colours (floating toolbar, block menu), ==highlight==; shown in the preview. |
| 4 | Documents | Headings H1–H3 (and turn back to text) | src en-US.json slashMenu | Present | Present | Present | Present | **Partial** | DOC-04 ✓ (t-docs.js), DOC-17 ✓ (t-docs.js), R9-H01 ✗ (t-r9.js) | H1–H3 exist, are typed with # ## ### and turn back to text. Round 9: on document pages (default and AppFlowy-style look) and in the task-note preview, H1, H2 and H3 all render at 15 px bold — no size hierarchy, and in the AppFlowy look smaller than the 16 px body text (R9-H01). Only the task drawer's rich editor sizes them 20 / 17 / 15 px. Not a regression (same at f8b0fa1), first measured this round. |
| 5 | Documents | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | src en-US.json slashMenu | Partial | Present | Present | Present | **Present** | R6-E04 ✓ (t-r6-docs.js) | Tab / Shift+Tab nest bullets and numbers, focus stays in the editor; stored indented; preview nests. |
| 6 | Documents | To-do list block with checkbox; Enter continues the to-do list | src en-US.json slashMenu | Partial | Present | Present | Present | **Present** | R6-E02 ✓ (t-r6-docs.js) | Bug 2 fixed: continued to-dos save as "- [ ]" and keep their checkbox after reload. |
| 7 | Documents | Quote block | src en-US.json slashMenu | Present | Present | Present | Present | **Present** | DOC-07 ✓ (t-docs.js) |  |
| 8 | Documents | Divider block (--- shortcut or menu) | src en-US.json slashMenu | Partial | Present | Present | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | --- + Enter makes a divider; also /divider and a toolbar button. |
| 9 | Documents | Code block with language picker and syntax highlighting (``` shortcut) | CL 0.10.3 | Partial | Present | Present | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), DOC-09 ✓ (t-docs.js) | ``` + Enter, language picker (22 languages), built-in highlighting, Copy button. |
| 10 | Documents | Callout block with emoji icon and colour | src en-US.json slashMenu | Missing | Present | Present | Present | **Present** | R6-E06 ✓ (t-r6-docs.js), R7-U05 ✓ (t-r7.js) | /callout: coloured box, click the icon to change emoji and colour; stored as a GitHub alert. Bug 5 fixed: the icon pop-up opened 60–180 ms after typing stays open. |
| 11 | Documents | Toggle list (collapsible block with children) | src en-US.json slashMenu | Partial | Present | Present | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) | /toggle: title + body, the arrow folds it; stored as <details>. |
| 12 | Documents | Toggle headings H1–H3 | CL 0.7.3 | Missing | Present | Present | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) | Toggle heading 1–3; preview marks the heading level (data-h). |
| 13 | Documents | Math equation block (LaTeX, rendered) | src en-US.json slashMenu | Missing | Present | Present | Present | **Present** | R6-E08 ✓ (t-r6-docs.js), R6-E08b ✓ (t-r6-docs.js) | $$ + Enter opens a LaTeX panel with live preview; KaTeX when the CDN loads, built-in MathML otherwise. |
| 14 | Documents | Inline math formula inside text | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-E08 ✓ (t-r6-docs.js) | $x^2$ + space becomes a formula; "$5 and $10" left alone. |
| 15 | Documents | Simple table: insert, type in cells, add rows | src en-US.json slashMenu | Present | Present | Present | Present | **Present** | DOC-11 ✓ (t-docs.js), R6-E09 ✓ (t-r6-docs.js) | Stored as a Markdown pipe table. |
| 16 | Documents | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | CL 0.7.8 | Missing | Partial | Present | Present | **Present** | R6-E09 ✓ (t-r6-docs.js), R7-E25 ✓ (t-r7.js), R7-E26 ✓ (t-r7.js), R8-T01 ✓ (t-r8.js), W12U-06 (wave12-ui.smoke.js) | Wave 9: drag a column edge to resize (widths in a `<!-- trellis:table widths=… -->` line, restored after reload), drag rows and columns by hover grips, Alt+Shift+arrows, bullets / to-dos / numbers inside cells (stored with <br>). Cells hold simple list lines only, not arbitrary blocks (images, code). In the narrow task drawer the table toolbar runs 16 px past the screen edge. Round 4: bug 3 fixed — in the task drawer the table toolbar ends at 1251 px (drawer edge 1280) and stays clear of row 2, also after a real-mouse column resize (R8-T01). Cells still hold list lines only, not arbitrary blocks. (Wave 12, builder: cells now also hold code blocks (cell lines from ```lang to ```, pipes escaped) and images, added from the table toolbar's Code block / Image buttons, kept in Markdown; W12U-06.) |
| 17 | Documents | Image block: upload, caption, resize, align | CL 0.10.5 | Partial | Present | Present | Present | **Present** | R6-E10 ✓ (t-r6-docs.js) | /image: upload, URL or attachment; click for align, width and caption; stored ![cap|50%|center](…). |
| 18 | Documents | Photo gallery block | src en-US.json slashMenu | Missing | Present | Present | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) | /photo gallery with add/remove; stored as a :::gallery fence. |
| 19 | Documents | File block (attach a file inside the document) | src en-US.json slashMenu | Partial | Present | Present | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) | /file uploads to the item and places a file block in the text. |
| 20 | Documents | Video, audio and PDF embed blocks | CL 0.10.5/0.10.7 | Partial | Present | Present | Present | **Present** | R6-E11 ✓ (t-r6-docs.js), R7-X01 ✓ (t-r7.js), R8-E01 ✓ (t-r8.js), R8-E02 ✓ (t-r8.js) | Playable video and audio blocks and an embedded PDF (uploaded). A PDF given by web address shows only as a link (by design, artifact CSP). Re-checked: a PDF given by web address is still only a link. Round 4: a PDF given by web address now embeds (`<object type=application/pdf>`, link kept) in the browser build and again after reload (R8-E01); with the claude.ai host present it stays a link (R8-E02). Desktop CSP keeps a link (by the builder's note, not testable here). |
| 21 | Documents | Links: add/edit link; paste a URL as a mention or link preview card | CL 0.8.9 | Partial | Partial | Present | Present | **Present** | R6-E12 ✓ (t-r6-docs.js), R7-S03 ✓ (t-r7.js), R8-L01 ✓ (t-r8.js) | Link preview card with title, description, site name and picture, fetched by the user's Trellis Sync server (Open Graph, SSRF guard refuses private addresses, verified with a real server and a local page); cached per device; the Markdown keeps only the link. Without a sync server (local / claude.ai) the card shows the address only — like AppFlowy Web, which also fetches previews through its server. Round 4: in the desktop/mobile apps cards are filled on the device through the platform HTTP layer. Checked only with a faked `TrellisPlatform` (no native build here): the public card fills (title, description, site name), a 192.168.x card is not fetched, loopback / 10.x / .local / ::1 refused. |
| 22 | Documents | Mermaid diagrams in code blocks | CL 0.10.9 | Missing | Present | Present | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), R6-E05b ✓ (t-r6-docs.js) | ```mermaid renders an SVG diagram (pinned Mermaid served); without the library a note is shown and the source kept. Round 9: diagrams now render lazily when scrolled near the view (IntersectionObserver; SRI-pinned Mermaid needs CORS); R6-E05 scrolls the block into view first. |
| 23 | Documents | Columns block (2/3/4 columns side by side) | src en-US.json slashMenu | Missing | Present | Present | Present | **Present** | R6-E13 ✓ (t-r6-docs.js) | /2–4 columns side by side, each holding blocks. |
| 24 | Documents | Slash (/) menu to insert any block | src en-US.json slashMenu | Missing | Present | Present | Present | **Present** | R6-E14 ✓ (t-r6-docs.js) | / at line start or after a space opens a searchable menu of 36 blocks; arrows, Enter, Escape; + beside a block opens it. |
| 25 | Documents | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | DOCS appflowy-editor | Partial | Present | Present | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | # ## ### - 1. [] > ``` --- all work. |
| 26 | Documents | Inline Markdown shortcuts: **bold** *italic* ~~strike~~ `code` | DOCS appflowy-editor | Present | Present | Present | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) | Bug 3 fixed: the space before *italic* is kept. |
| 27 | Documents | Floating toolbar on selection with "Turn into" | CL 0.8.7 | Partial | Present | Present | Present | **Present** | R6-E15 ✓ (t-r6-docs.js) | Floating toolbar on selection with Turn into (9 kinds), marks, link, formula, colours. |
| 28 | Documents | Turn a block into a sub-page | CL 0.7.3 | Missing | Present | Present | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Page → More → Turn a block into a sub-page; a page card replaces it. |
| 29 | Documents | Drag handle to move blocks; + to add a block | CL 0.7.0 | Missing | Present | Present | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) | Hover shows + and a drag handle; dragging moves the block; Alt+Shift+↑/↓. |
| 30 | Documents | Block menu: duplicate, delete, copy link to block, colour | CL 0.7.2 | Missing | Present | Present | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) | Block menu: Turn into, colours, duplicate, delete, copy link to block (opens the item), move, direction. |
| 31 | Documents | Inline page mention / link to page ([[ or @), clickable | src en-US.json slashMenu | Present | Present | Present | Present | **Present** | DOC-19 ✓ (t-docs.js), R6-P02 ✓ (t-r6-pages.js) | [[task:…]] in notes; in pages [[ inserts a clickable page mention. Round 9: in pages [[ now opens an inline wave-11 picker list (type, Enter) instead of the modal; stored as [[page:id|Title]] as before (R6-P02 updated). |
| 32 | Documents | @ mention a person (notifies them) | CL 0.9.7 | Partial | Partial | Partial | Partial | **Partial** | DOC-20 ✓ (t-docs.js), R6-A06 ✓ (t-r6-ai.js), R7-S02 ✓ (t-r7.js) | @person now also works in the notes body (suggestions, #mentions list). Still nobody is notified (single user). A mention that arrives through sync now raises a notice on that device, but there is still no per-person addressee (single user). |
| 33 | Documents | Inline date / reminder in a document (@date, "Date or Reminder") | src en-US.json slashMenu | Missing | Present | Present | Present | **Present** | R6-E18 ✓ (t-r6-docs.js) | @tomorrow + space inserts a date chip; @ → Remind me writes a real reminder on the item; click to edit. |
| 34 | Documents | "Link to page" block that shows another page as a card | src en-US.json slashMenu | Partial | Present | Present | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Link to page adds a page card; the target lists backlinks. |
| 35 | Documents | Create a sub-page from inside a document (/document, + subpage) | CL 0.7.3 | Missing | Present | Present | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) | Add a sub-page (toolbar, slash) creates and opens a child; nests in the sidebar (drag to nest). |
| 36 | Documents | Inline database inside a document (new or linked Grid / Board / Calendar) | src en-US.json slashMenu | Missing | Present | Present | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) | Linked view block: a project or saved filter in list/board/table/gantt or month calendar, live and editable. |
| 37 | Documents | Outline / table of contents block (collapsible) | CL 0.10.3/0.10.7 | Missing | Present | Present | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Outline block ([[toc]]) lists the headings, click to scroll. |
| 38 | Documents | Emoji insertion (: shortcut and emoji picker) | CL 0.8.8 | Missing | Present | Present | Present | **Present** | R6-E19 ✓ (t-r6-docs.js) | :smi suggests emoji; /emoji opens a grid of about 190. |
| 39 | Documents | Page icon (emoji / custom image) | docs/knowledge | Partial | Present | Present | Present | **Present** | R6-P05 ✓ (t-r6-pages.js) | Pages take an emoji or an uploaded image / SVG icon (rasterised), shown in the header and sidebar. |
| 40 | Documents | Page cover (image / colour / gradient, reposition) | CL 0.10.9 | Partial | Partial | Present | Present | **Present** | R6-P05 ✓ (t-r6-pages.js), R7-U10 ✓ (t-r7.js), R7-S02 ✓ (t-r7.js), R8-U01 ✓ (t-r8.js) | Pages and now projects: colour, gradient or uploaded image cover, reposition, remove, survives reload and syncs. The project banner sits at the top of the project body (below the header and quick-add bar), not above the title. Round 4: bug 4 fixed — the project banner is drawn above the project title at 1280 px and at 400 px light/dark (R8-U01, `r8-narrow-cover-*.png`). |
| 41 | Documents | Find and replace inside a document | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-E20 ✓ (t-r6-docs.js) | Ctrl+F find bar: count, next/previous, replace, replace all. |
| 42 | Documents | Undo / redo in the editor | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-E01 ✓ (t-r6-docs.js) | Bug 1 fixed: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo and redo typing and block commands. |
| 43 | Documents | Paste Markdown or HTML and keep the structure | CL 0.8.4 | Present | Present | Present | Present | **Present** | DOC-25 ✓ (t-docs.js), R6-E24 ✓ (t-r6-docs.js) | Bug 7 fixed: pasted HTML keeps its structure; inline styles are stripped. |
| 44 | Documents | Document width setting (standard / full width) | CL 0.7.0 | Missing | Present | Present | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Per-page Full width toggle. |
| 45 | Documents | Lock a page (read-only) | CL 0.8.4 | Missing | Present | Present | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) | Lock page: title and body read-only, block tools hidden. |
| 46 | Documents | Text direction: LTR / RTL / auto per paragraph | src en-US.json settings | Partial | Present | Present | Present | **Present** | R6-E21 ✓ (t-r6-docs.js) | Each paragraph follows its own text direction (Hebrew is RTL in an English UI); block menu forces LTR/RTL (stored as U+200E/U+200F). |
| 47 | Documents | Word and character count | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-E22 ✓ (t-r6-docs.js) | Live word and character count under the editor (Markdown markers not counted). |
| 48 | Page tree & sidebar | Nested pages in the sidebar tree, expand / collapse | docs/knowledge | Present | Present | Present | Present | **Present** | TREE-01 ✓ (t-tree.js), R9-PF01 ✓ (t-r9.js) | The tree holds projects (task lists with notes), not documents. Round 9: with 500 pages and 10,000 tasks the tree and pages stay responsive (page open ≈ 0.2 s, R9-PF01). |
| 49 | Page tree & sidebar | Create a sub-page from a page | CL 0.7.2 | Present | Present | Present | Present | **Present** | TREE-01 ✓ (t-tree.js) | Project menu → Create sub-project; no + button on hover in the sidebar. |
| 50 | Page tree & sidebar | Rename a page | CL 0.7.1 | Present | Present | Present | Present | **Present** | TREE-02 ✓ (t-tree.js) | Through Edit project; no inline title editing on the page. |
| 51 | Page tree & sidebar | Favourites: add / remove, shown first in the sidebar, reorder | CL 0.8.1 | Present | Present | Present | Present | **Present** | TREE-03 ✓ (t-tree.js) |  |
| 52 | Page tree & sidebar | Recent pages | docs/knowledge | Partial | Present | Present | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) | Recent section in the sidebar (pages, task pages, projects, filters), survives reload (per device). |
| 53 | Page tree & sidebar | Trash: restore, delete permanently | docs/knowledge | Present | Present | Present | Present | **Present** | TREE-05 ✓ (t-tree.js), R6-P01 ✓ (t-r6-pages.js) | Projects and now pages (Trash → Pages tab). |
| 54 | Page tree & sidebar | Duplicate a page with its content | docs/knowledge | Present | Present | Present | Present | **Present** | TREE-06 ✓ (t-tree.js) |  |
| 55 | Page tree & sidebar | Move a page under another parent | CL 0.7.0 | Present | Present | Present | Present | **Present** | TREE-07 ✓ (t-tree.js) |  |
| 56 | Page tree & sidebar | Reorder pages by drag in the sidebar | docs/knowledge | Present | Present | Present | Present | **Present** | TREE-08 ✓ (t-tree.js) |  |
| 57 | Page tree & sidebar | Spaces: named sections of the sidebar that group pages | docs/knowledge | Present | Present | Present | Present | **Present** | TREE-09 ✓ (t-tree.js) | Areas group projects under headings; space permissions (public/private) are multi-user — see 135. |
| 58 | Page tree & sidebar | Several workspaces: create and switch | docs/knowledge | Present | Present | Present | Present | **Present** | TREE-10 ✓ (t-tree.js) |  |
| 59 | Page tree & sidebar | Breadcrumbs for nested pages | CL 0.10.9 | Present | Present | Present | Present | **Present** | TREE-13 ✓ (t-tree.js) |  |
| 60 | Page tree & sidebar | Hide / show the sidebar | docs/knowledge | Present | Present | Present | Present | **Present** | TREE-14 ✓ (t-tree.js) | Ctrl+\ (focus mode); sidebar width cannot be dragged. |
| 61 | Page tree & sidebar | Open pages in tabs | CL 0.12.2 | Different by design | Different by design | Different by design | Different by design | **Different by design** | TREE-15 ✓ (t-tree.js) | Every page has its own URL, so browser tabs replace AppFlowy's in-app tab strip. |
| 62 | Databases — views | Grid view: rows and property columns | docs/knowledge | Present | Present | Present | Present | **Present** | DB-01 ✓ (t-db.js), R9-PF01 ✓ (t-r9.js) | Columns are a fixed set of task fields. Round 9: a 2,000-row grid opens in ≈ 0.4 s (light rows after the first 150), board ≈ 0.4 s (R9-PF01, shared container). |
| 63 | Databases — views | Edit cells directly in the grid | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-D02 ✓ (t-r6-db.js), R7-U01 ✓ (t-r7.js) | In-place cell editing; bug 1 fixed: ← / → move the cell cursor and focus stays in the grid. |
| 64 | Databases — views | Add a row from the bottom of the grid | docs/knowledge | Present | Present | Present | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 65 | Databases — views | Show / hide properties per view | docs/knowledge | Present | Present | Present | Present | **Present** | R6-D03 ✓ (t-r6-db.js) | Columns menu shows/hides built-in and custom properties per view; survives reload. |
| 66 | Databases — views | Reorder and resize columns | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-D03 ✓ (t-r6-db.js) | Drag a header to reorder, drag its edge to resize (width saved per view). |
| 67 | Databases — views | Sort by one or more properties | docs/knowledge | Present | Present | Present | Present | **Present** | DB-04 ✓ (t-db.js) |  |
| 68 | Databases — views | Filters with per-type conditions (text contains, number >, date before, select is, checkbox) | src filter_entities | Present | Present | Present | Present | **Present** | DB-05 ✓ (t-db.js) | Filters are a typed query (validated) instead of per-field menus. |
| 69 | Databases — views | Advanced filters: AND / OR groups | CL 0.11.1 | Present | Present | Present | Present | **Present** | DB-05 ✓ (t-db.js) |  |
| 70 | Databases — views | Group rows by a property in the Grid | CL 0.11.1 | Missing | Present | Present | Present | **Present** | R6-D05 ✓ (t-r6-db.js) | Grid → Group by any property, collapsible group rows with counts. |
| 71 | Databases — views | Board view: cards in columns | docs/knowledge | Present | Present | Present | Present | **Present** | DB-07 ✓ (t-db.js) | Columns are the board's own buckets, not options of a select property. |
| 72 | Databases — views | Drag cards between and within columns | docs/knowledge | Present | Present | Present | Present | **Present** | DB-07 ✓ (t-db.js) |  |
| 73 | Databases — views | Board columns: add, rename, delete, hide, reorder, colours | CL 0.7.0 | Partial | Present | Present | Present | **Present** | R6-D06 ✓ (t-r6-db.js) | Columns grouped by a select take the option colours; manual columns get a colour from the column menu. |
| 74 | Databases — views | Board grouped by a property (select, multi-select, checkbox, date, person…) | docs/knowledge | Partial | Present | Present | Present | **Present** | R6-D06 ✓ (t-r6-db.js), R7-U04 ✓ (t-r7.js) | Board → Group by select / checkbox / … ; dragging or adding a card sets the value; "Board columns" returns to manual buckets. Minor: the Group by change is ignored while the column's add-card box still has focus. Bug 4 fixed: Group by applies at once while an add-card box has focus. |
| 75 | Databases — views | Card properties and card cover image | CL 0.7.0 | Partial | Present | Present | Present | **Present** | R6-D07 ✓ (t-r6-db.js) | Card properties picker (built-in and custom) and a card cover (first image attachment or a Files property). |
| 76 | Databases — views | Calendar view (month / week) of rows by date | docs/knowledge | Present | Present | Present | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 77 | Databases — views | Drag a row to another day to reschedule | docs/knowledge | Present | Present | Present | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 78 | Databases — views | Unscheduled rows panel in the calendar | docs/knowledge | Present | Present | Present | Present | **Present** | DB-11 ✓ (t-db.js) | In the week view. |
| 79 | Databases — views | Create a row on a chosen day | docs/knowledge | Present | Present | Present | Present | **Present** | DB-10 ✓ (t-db.js) | Pick the day, then quick add. |
| 80 | Databases — views | Calendar settings: date property used, first day of week, show weekends | docs/knowledge | Partial | Present | Present | Present | **Present** | R6-D08 ✓ (t-r6-db.js), R7-U06 ✓ (t-r7.js) | Calendar picks its date property, hides weekends, follows the week start. Bug 6 fixed: chips move with a real mouse (Playwright mouse and dragTo) and write the chosen property; a plain click still opens the row. |
| 81 | Databases — views | Gallery view | CL 0.11.1 | Missing | Present | Present | Present | **Present** | R6-D07 ✓ (t-r6-db.js) | Gallery view: responsive card grid with cover and chosen properties. |
| 82 | Databases — views | List view | CL 0.11.1 | Present | Present | Present | Present | **Present** | DB-12 ✓ (t-db.js) |  |
| 83 | Databases — views | Chart view (bar / pie / line from a property) | CL 0.11.1 | Partial | Present | Present | Present | **Present** | R6-D09 ✓ (t-r6-db.js), DB-14 ✓ (t-db.js) | Chart view per project: bar, pie, line by any groupable property; count / sum / average of a number property; legend and table. |
| 84 | Databases — views | Feed view | CL 0.11.2 | Missing | Present | Present | Present | **Present** | R6-D10 ✓ (t-r6-db.js), R7-U02 ✓ (t-r7.js) | Feed view; bug 2 fixed: a new post shows at once and the post box keeps focus. |
| 85 | Databases — views | Form view to collect new rows | RN 0.14.2 | Missing | Present | Present | Present | **Present** | R6-D10 ✓ (t-r6-db.js) | Form view: editable title and questions, submit creates a row with the values, "Submit another response". |
| 86 | Databases — views | Several views per database: add, rename, delete | docs/knowledge | Present | Present | Present | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 87 | Databases — views | Linked view: the same rows shown elsewhere with its own filter/layout | src en-US.json slashMenu | Partial | Present | Present | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) | A project or saved filter shown inside a page with its own layout. |
| 88 | Databases — rows | Row detail page: properties plus a document body | docs/knowledge | Present | Present | Present | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 89 | Databases — rows | Row as a full page (open full page, favourite, mention) | RN 0.13.0 | Partial | Present | Present | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) | Open as full page: task notes in the block editor, can be favourited into the sidebar. |
| 90 | Databases — rows | Duplicate, delete, insert rows | docs/knowledge | Present | Present | Present | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 91 | Databases — rows | Select several rows and act on them together | CL 0.11.1 | Present | Present | Present | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 92 | Databases — rows | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | src CalculationType | Missing | Present | Present | Present | **Present** | R6-D04 ✓ (t-r6-db.js) | Calculation row under every grid column, per view: count, empty, not empty, %, sum/avg/median/min/max, checked, earliest/latest. |
| 93 | Databases — rows | Search inside a database | CL 0.10.9 | Present | Present | Present | Present | **Present** | DB-05 ✓ (t-db.js), R6-D12 ✓ (t-r6-db.js) | View filter, board search, and Search also finds property text. |
| 94 | Databases — rows | Compact mode | CL 0.8.5 | Present | Present | Present | Present | **Present** | DB-19 ✓ (t-db.js) |  |
| 95 | Databases — properties | Text property | src FieldType enum | Partial | Present | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js) | User-defined Text properties per project, edited in the grid and the row detail. |
| 96 | Databases — properties | Number property | src FieldType enum | Partial | Present | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D04 ✓ (t-r6-db.js) | Number properties, sortable, filterable, summable. |
| 97 | Databases — properties | Number formats (currency, percent, thousands separator) | src NumberFormatPB | Missing | Present | Present | Present | **Present** | R6-D04 ✓ (t-r6-db.js) | Plain, thousands, percent, currency (30) and decimals; used in cells and calculations. |
| 98 | Databases — properties | Single select with coloured options | src FieldType enum | Partial | Present | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D06 ✓ (t-r6-db.js) | Select (and multi-select) properties with coloured options. |
| 99 | Databases — properties | Multi-select with coloured options, created inline | src FieldType enum | Present | Present | Present | Present | **Present** | DB-21 ✓ (t-db.js) | Tags (and contexts) are one global multi-select. |
| 100 | Databases — properties | Date property with time and format | src FieldType enum | Present | Present | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 101 | Databases — properties | Date range (start → end) | src FieldType enum | Present | Present | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 102 | Databases — properties | Checkbox property | src FieldType enum | Partial | Present | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D02 ✓ (t-r6-db.js) | Checkbox properties (grid, cards, form, board grouping). |
| 103 | Databases — properties | URL property | src FieldType enum | Present | Present | Present | Present | **Present** | DB-23 ✓ (t-db.js) | Links list on the row. |
| 104 | Databases — properties | Checklist property with progress | src FieldType enum | Present | Present | Present | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 105 | Databases — properties | Relation to rows (two-way) | CL 0.10.7 | Present | Present | Present | Present | **Present** | DB-24 ✓ (t-db.js), R6-D11 ✓ (t-r6-db.js) | Task relations, plus a Relation property to rows of a chosen project. |
| 106 | Databases — properties | Rollup of related rows | CL 0.10.9 | Missing | Present | Present | Present | **Present** | R6-D11 ✓ (t-r6-db.js) | Rollup over a Relation property: count, sum, average, median, min, max, % checked, show values. |
| 107 | Databases — properties | Created time and last modified time | src FieldType enum | Present | Present | Present | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 108 | Databases — properties | Person property | CL 0.10.0 | Partial | Partial | Partial | Partial | **Partial** | DB-26 ✓ (t-db.js), R6-D01 ✓ (t-r6-db.js) | A Person property type now exists (names from the people list); still no workspace members. |
| 109 | Databases — properties | Files & media property | src FieldType enum | Present | Present | Present | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 110 | Databases — properties | Time property (duration / time tracking) | src FieldType enum | Present | Present | Present | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 111 | Databases — properties | AI Summary property (auto-filled) | src FieldType enum | Missing | Present | Present | Present | **Present** | R6-A04 ✓ (t-r6-ai.js) | AI summary property, filled on demand through the active model. |
| 112 | Databases — properties | AI Translate property (auto-filled) | src FieldType enum | Missing | Partial | Present | Present | **Present** | R6-A04 ✓ (t-r6-ai.js), R7-A07 ✓ (t-r7.js) | Each AI translation property has its own "Translate into" language in the Properties dialog (stored, survives reload): one project holds German and French columns. |
| 113 | Databases — properties | Add a property of a chosen type; change a property's type keeping data | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D12 ✓ (t-r6-db.js), R6-S01 ✓ (t-r6-pages.js) | Properties dialog adds 15 types (+2 AI); type change converts values; properties work in filters, saved filters, search and CSV export. |
| 114 | Databases — properties | Rename / delete / duplicate a property; property icons | CL 0.7.1 | Missing | Present | Present | Present | **Present** | R6-D01 ✓ (t-r6-db.js) | Rename, reorder, duplicate (with values), delete (two-click), emoji icon shown in headers. |
| 115 | Databases — properties | Hide properties in the row detail | docs/knowledge | Present | Present | Present | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 116 | Databases — properties | Reminder on a date property | docs/knowledge | Present | Present | Present | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 117 | Templates | Template gallery: browse and use ready-made templates | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-01 ✓ (t-misc.js), R8-G01 ✓ (t-r8.js) | Bundled only; no online community gallery. Round 4: 45 templates, 11 categories + All, search filters in place, Preview lists the tasks, Use template creates the project (R8-G01). |
| 118 | Templates | Save your own page as a template and reuse it | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-02 ✓ (t-misc.js) |  |
| 119 | Import & export | Import Markdown / text files as pages | docs/knowledge | Partial | Present | Present | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) | Pages → Import: Markdown files become pages; [[Wiki links]] become page links. |
| 120 | Import & export | Import CSV as a database | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-04 ✓ (t-misc.js) |  |
| 121 | Import & export | Import a Notion export | DOCS guides/import-from-notion.md | Missing | Present | Present | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) | Notion "Markdown & CSV" ZIP: page tree, links, CSV databases as projects shown as linked views. |
| 122 | Import & export | Export a page as Markdown | CL 0.8.4 | Partial | Present | Present | Present | **Present** | R6-P08 ✓ (t-r6-pages.js) | Export this page as Markdown, or with sub-pages as a ZIP with relative links. |
| 123 | Import & export | Export a database as CSV | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 124 | Import & export | Export as HTML | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 125 | Import & export | Export as PDF | CL 0.11.1 | Partial | Partial | Present | Present | **Present** | R6-P08 ✓ (t-r6-pages.js), R7-P10 ✓ (t-r7.js), R8-P01 ✓ (t-r8.js), R8-P02 ✓ (t-r8.js) | Real A4 PDF download. Round 4: Cyrillic, Greek and accented text embed DejaVu Sans (fetched from the jsDelivr address, here served locally), subset with a ToUnicode map — pdftotext reads it and pdffonts shows "emb sub uni = yes"; images are embedded with their caption; tables have grid lines and a shaded header; Latin pages keep the standard fonts with no download (R8-P01). Left: CJK and shaped scripts (Arabic, Hebrew, Indic, Thai) and pages whose font cannot load (offline, claude.ai, desktop CSP) fall back to the print dialog (R8-P02); emoji are left out. |
| 126 | Import & export | Workspace backup and restore | CL 0.9.7 | Present | Present | Partial | Present | **Present** | MISC-09 ✓ (t-misc.js), R7-P14 ✓ (t-r7.js), R7-P11 ✓ (t-r7.js), R7-P12 ✓ (t-r7.js), R8-P15 ✓ (t-r8.js), R8-P16 ✓ (t-r8.js) | Regression fixed (7ac2196, 7a58980). Replace restore puts pages back exactly: an edited page returns to its backed-up text, a purged or trashed page comes back, a page made after the backup is removed, and this survives a reload (R7-P11/P12, R8-P15). With sync on, a page and a task deleted permanently on device B come back on both devices after a Replace restore on A (restore wins over the newer tombstones, real server, R8-P16). Merge restore after a purge still leaves the page gone (R7-P13, unchanged since 307fb75, likely by design). |
| 127 | Collaboration | Real-time co-editing with cursors | docs/knowledge | N/A (web) | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 128 | Collaboration | Invite members; roles and guests | CL 0.9.4 | N/A (web) | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 129 | Collaboration | Share a page privately; "Shared with me" | CL 0.9.4 | N/A (web) | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 130 | Collaboration | Publish a page to the web with a custom URL | CL 0.7.3 | N/A (web) | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Public sharing service, out of scope. |
| 131 | Collaboration | Space permissions | RN 0.14.0 | N/A (web) | N/A (web) | N/A (web) | N/A (web) | **N/A (web)** | — | Multi-user, out of scope. |
| 132 | Collaboration | Notification centre (mentions, reminders, activity) | CL 0.11.4 | Partial | Partial | Present | Present | **Present** | MISC-10 ✓ (t-misc.js), R6-A06 ✓ (t-r6-ai.js), R7-S02 ✓ (t-r7.js), R8-M01 ✓ (t-r8.js) | Reminder alerts, Activity page and #mentions with an unread state (per device): sidebar count, Unread filter, dot + badge, Mark all as read, opening marks read; a mention arriving from another device raises a notice; one typed locally does not. Round 4: with wave-10 live push (SSE) the mention arrives on B without pressing Sync and still raises the notice and the unread count (R8-M01). R7-S02 now installs its toast hook before the change, because B syncs on its own. |
| 133 | Collaboration | Copy a link to a page | CL 0.7.1 | Present | Present | Present | Present | **Present** | MISC-11 ✓ (t-misc.js) |  |
| 134 | AI | AI writer: continue writing | CL 0.8.5 | Missing | Present | Present | Present | **Present** | R6-A01 ✓ (t-r6-ai.js), MISC-13 ✓ (t-r6-ai.js) | AI button on every note and page: Continue writing → editable result → insert / replace / retry / discard. |
| 135 | AI | AI: improve writing, fix spelling, make shorter / longer | CL 0.8.5 | Missing | Present | Present | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Improve, fix spelling, shorter, longer, change tone. |
| 136 | AI | AI: summarise / explain a selection | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Summarise and Explain on the selection or the whole note. |
| 137 | AI | AI: translate a selection | docs/knowledge | Missing | Present | Present | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) | Translate the selection; Replace swaps only the selection. |
| 138 | AI | Ask AI anything (slash / space) | src en-US.json slashMenu | Missing | Present | Present | Present | **Present** | R6-A02 ✓ (t-r6-ai.js) | "/ai " at line start, Ctrl+J, slash-menu Ask AI, or the prompt box. |
| 139 | AI | AI chat using workspace pages as sources | CL 0.7.9 | Missing | Present | Present | Present | **Present** | R6-A03 ✓ (t-r6-ai.js) | #ai-chat: sources picked, context retrieved on the device, answers cite items as links. |
| 140 | AI | Choice of model; local AI (Ollama) | CL 0.8.7 | Different by design | Different by design | Different by design | Different by design | **Different by design** | MISC-14 ✓ (t-misc.js), R6-A05 ✓ (t-r6-ai.js) | Host model on claude.ai; own Anthropic or OpenAI-compatible endpoint + model name in the PWA (any OpenAI-compatible local server); BYO-key providers in the native apps. |
| 141 | AI | AI meeting notes and transcription | CL 0.10.7/0.10.9 | Missing | Present | Present | Present | **Present** | R6-A05 ✓ (t-r6-ai.js), MISC-15 ✓ (t-r6-ai.js) | Meeting notes section: transcript from a recorded audio attachment (OpenAI-compatible speech-to-text, tested against a local fake API), pasted, or dictated (claude.ai); AI writes notes and action items. Unverified against the real service. |
| 142 | AI | AI overview in search | CL 0.9.3 | Missing | Present | Present | Present | **Present** | R6-A03 ✓ (t-r6-ai.js) | Search results offer an AI overview citing matching tasks. |
| 143 | AI | AI turns text into action items | CL 0.11.1 | Partial | Present | Present | Present | **Present** | R6-A02 ✓ (t-r6-ai.js), R6-A05 ✓ (t-r6-ai.js) | Turn into action items reads a note / transcript; items become subtasks, project or Inbox tasks with due dates. |
| 144 | AI | AI image generation | CL 0.8.1 | Missing | Partial | Partial | Partial | **Partial** | R6-A05 ✓ (t-r6-ai.js) | Generate image works with an OpenAI-compatible endpoint marked image-capable (tested against a local fake; unverified against the real service); hidden on claude.ai, where the host model has no image output. |
| 145 | Search & shortcuts | Search across page titles and content | CL 0.9.2 | Present | Present | Present | Present | **Present** | MISC-16 ✓ (t-misc.js), R6-P01 ✓ (t-r6-pages.js), R6-P09 ✓ (t-r6-pages.js), R7-U03 ✓ (t-r7.js), R9-PF01 ✓ (t-r9.js) | Search finds pages by body text too. Round 9: Ctrl+K search over 10,000 tasks + 500 pages answers in ≈ 0.5 s (R9-PF01). |
| 146 | Search & shortcuts | Quick open / command palette by keyboard | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-17 ✓ (t-misc.js), R6-P09 ✓ (t-r6-pages.js), R7-U03 ✓ (t-r7.js) | Ctrl+K palette: ↑ ↓ reach the Pages group, Enter opens the highlighted page; Quick Open (Ctrl+O) lists and opens pages. |
| 147 | Search & shortcuts | Customisable keyboard shortcuts | src en-US.json settings | Present | Present | Present | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 148 | Search & shortcuts | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | docs/knowledge | Partial | Present | Present | Present | **Present** | R6-E16 ✓ (t-r6-docs.js) | Ctrl+B/I/U, Ctrl+E code, Ctrl+Shift+S strike, Ctrl+Shift+H highlight, Ctrl+K link, Ctrl+Alt+0–3. |
| 149 | Search & shortcuts | Shortcut help | src en-US.json settings | Present | Present | Present | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 150 | Settings & theming | Light / dark / system theme | src en-US.json settings | Present | Present | Present | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 151 | Settings & theming | Built-in colour themes | src en-US.json settings | Present | Present | Present | Present | **Present** | MISC-20 ✓ (t-misc.js), R9-LF01 ✓ (t-r9.js) |  Round 9: Settings → Appearance → Look and feel → "AppFlowy-style": Pages group first in the sidebar, 250 px sidebar, 40 px page titles, Inter, kept after reload, fine at 400 px light/dark (R9-LF01). |
| 152 | Settings & theming | Upload a custom theme | src en-US.json settings | Partial | Present | Present | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Export / import a JSON theme file (colours for light and dark, font); unsafe values dropped; remove restores. |
| 153 | Settings & theming | Font family | src en-US.json settings | Missing | Present | Present | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Font family setting (theme, system, serif, rounded, mono, readable), per device. |
| 154 | Settings & theming | Font size / UI scale | src en-US.json settings | Partial | Present | Present | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) | Text size 85–135 % scales the interface, per device. |
| 155 | Settings & theming | Date format and time format | src en-US.json settings | Present | Present | Present | Present | **Present** | MISC-22 ✓ (t-misc.js), R8-F01 ✓ (t-r8.js) | 12/24-hour follows the language. Round 4: explicit Time format setting (12 / 24-hour) independent of the language: 14:30 vs 2:30 PM in an English UI (R8-F01). |
| 156 | Settings & theming | First day of the week | CL 0.9.8 | Present | Present | Present | Present | **Present** | MISC-22 ✓ (t-misc.js) |  |
| 157 | Settings & theming | Interface languages and RTL layout | src en-US.json settings | Present | Present | Present | Present | **Present** | MISC-23 ✓ (t-misc.js) |  |
| 158 | Settings & theming | Date, language and week start sync across devices | CL 0.9.8 | Present | Present | Present | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 159 | Settings & theming | Notification settings | CL 0.10.3 | Present | Present | Present | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 160 | Platform | Offline / local-first: works with no network | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-25 ✓ (t-misc.js), R6-E23 ✓ (t-r6-docs.js) | Bug 6 fixed: the offline Markdown preview keeps dividers, nested lists and data: images. |
| 161 | Platform | Self-hosted server (Docker) | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-26 ✓ (t-misc.js) |  |
| 162 | Platform | Sync across devices | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-26 ✓ (t-misc.js), R6-S01 ✓ (t-r6-pages.js), R7-S02 ✓ (t-r7.js), R7-X04 ✓ (t-r7.js), R8-S01 ✓ (t-r8.js), R8-S02 ✓ (t-r8.js), R9-S03 ✓ (t-r9.js) | Also pages and custom property definitions/values sync through the real sync server between two profiles. Wave 9: concurrent edits to different blocks of one page on two devices merge (real server); after the merge the body gained two leading blank lines (cosmetic). Round 4: bug 2 fixed — six rounds of concurrent first-block / last-block edits on two devices over a real server keep both edits, converge, and never add leading or doubled blank lines (R8-S01). Trash and Delete permanently travel between devices (R8-S02). Round 9: round-8 observation 1 fixed — a page and a task purged directly (never trashed) on B are gone on A and stay gone on B after repeated syncs (real server, R9-S03). |
| 163 | Platform | Web app (installable) | CL 0.7.9 | Present | Present | Present | Present | **Present** | MISC-27 ✓ (t-misc.js) |  |
| 164 | Platform | Desktop apps (macOS, Windows, Linux) | docs/knowledge | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | **Native — not testable here** | — | desktop/ (Tauri). |
| 165 | Platform | Mobile apps (iOS, Android) | docs/knowledge | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | **Native — not testable here** | — | mobile/ (Capacitor). |
| 166 | Platform | Share to the app; home-screen widgets | CL 0.9.9/0.10.0 | Native — not testable here | Native — not testable here | Native — not testable here | Native — not testable here | **Native — not testable here** | — | Android "Share to Trellis" in mobile/scripts/setup-native.js; no widgets found. |
| 167 | Platform | Phone-width layout (and dark mode) | docs/knowledge | Present | Present | Present | Present | **Present** | MISC-28 ✓ (t-misc.js), R6-L01 ✓ (t-r6-pages.js), R7-U07 ✓ (t-r7.js), R7-L02 ✓ (t-r7.js), R8-U01 ✓ (t-r8.js), R8-L02 ✓ (t-r8.js), R9-LF01 ✓ (t-r9.js), R9-L03 ✓ (t-r9.js) | Also the wave-8 surfaces (page, grid with properties, gallery, chart, form, feed, calendar, AI chat, mentions) at 400 px light/dark. Bug 7 fixed: no left gutter on pages at 400 px. Wave-9 surfaces (project cover, wide table, mentions, sync settings, stickies) fine at 400 px light/dark. Round 4: AI chat with saved chats and answer actions, template gallery, settings and the project cover fine at 400 px light/dark, no page errors (R8-L02, R8-U01). Round 9: AppFlowy-style look, Look-and-feel settings, citations, daily note, aligned page and search at 400 px light/dark: no horizontal scroll, dark body, no page errors (R9-LF01, R9-L03). |
| 168 | Documents | Quick Notes: a panel of short free-form notes that are not pages or tasks | src en-US.json quickNote | — | — | Present | Present | **Present** | R7-X02 ✓ (t-r7.js) | Stickies page (sidebar): add, title + body, colours, reorder, search; survives reload; not tasks. |
| 169 | AI | AI chat answers: add a message to a page, regenerate, chats kept in the sidebar | src en-US.json chat | — | — | Missing | Present | **Present** | R7-X03 ✓ (t-r7.js), R8-C01 ✓ (t-r8.js) | Wave 10: each answer has Add to page (new page, or appended to an existing page; the cited task becomes a [[task:…]] link), Copy (plain text, citation as the title), Make tasks (action items) and, on the last answer, Regenerate (asks again, replaces the answer). Chats are saved on the device and listed beside the chat: the last chat reopens after reload, others open and continue, rename, two-click delete (R8-C01). Per device, not synced (AppFlowy keeps chats in the cloud workspace). |
| 170 | Documents | Block text alignment: align a paragraph or heading left / centre / right (block menu or toolbar) | src en-US.json document.plugins.optionAction.align | — | — | — | Missing | **Present** | R8-A01 ✓ (t-r8.js), R9-A01 ✓ (t-r9.js) | Wave 11: the block menu of a paragraph or heading has Align left / centre / right and the floating toolbar has the same three buttons; centre / right show on screen, are saved as a trailing `<!-- align:x -->` (left writes nothing), survive reload, are kept by Turn into, and Align left clears them; the same storage works in task notes (R9-A01, real mouse). Builder claim confirmed. |
| 171 | Databases — views | Grid "Wrap text" per column: long cell text wraps onto several lines or stays on one line, switchable per column | src en-US.json grid.field.wrapCellContent | — | — | — | — | **Present (fixed)** | R9-W01 ✗ (t-r9.js), W12U-03 (wave12-ui.smoke.js) | Added in round 9. Grid cells always wrap long text (a 110-character memo takes 5 lines in a 145 px column); there is no per-column Wrap text switch in the column header, Columns popover or Properties dialog. (Wave 12, builder: each column in the grid's Columns popover has a Wrap text switch, on by default; off keeps the cells on one line with an ellipsis; stored on the view, kept after reload; W12U-03.) |
| 172 | Collaboration | Archive notifications: archive / unarchive a notification, Archived tab, archive all | src en-US.json notificationHub.archive* | — | — | — | — | **Present (fixed)** | R9-N01 ✗ (t-r9.js), W12U-04 (wave12-ui.smoke.js) | Added in round 9. The mentions view has Unread / per-person filters and Mark all as read (row 132), but no archive, unarchive or Archived tab. (Wave 12, builder: each mention has Archive; an Archived (n) tab lists archived ones with Unarchive; Archive all; archived mentions count as read; per device, kept after reload; W12U-04.) |
| 173 | Databases — views | Duplicate a database view (copy of its layout, filters, sorts and settings) | src en-US.json grid.settings.duplicateView | — | — | — | — | **Present (fixed)** | R9-V01 ✗ (t-r9.js), W12U-02 (wave12-ui.smoke.js) | Added in round 9. Manage views offers Move up / Move down / Delete and adding a new view; no Duplicate view (also not on the view tab). (Wave 12, builder: Manage views has Duplicate view on each view: a copy right after it with the same layout, filter, sort, columns and settings; kanban cards keep their columns and manual order; W12U-02.) |
| 174 | Page tree & sidebar | Duplicate a space with its pages | src en-US.json space.duplicate | — | — | — | — | **Present (fixed)** | R9-SP01 ✗ (t-r9.js), W12U-05 (wave12-ui.smoke.js) | Added in round 9. Areas (the space-like sections) can be created and filtered, but there is no Duplicate area/space; projects and pages can only be duplicated one at a time (row 54). (Wave 12, builder: areas have their own page (the sidebar area name opens it: its projects and pages, New page here) with Duplicate area, which copies the area, its projects with their sub-projects, sections and tasks, its loose tasks and its pages with their sub-pages; W12U-05.) |

## Changed vs round 8

| # | Feature | Round 8 | Round 9 | Why |
|---|---|---|---|---|
| 170 | Block text alignment | Missing | **Present** | R9-A01 (real mouse): block menu has Align left / centre / right for paragraphs and headings; the floating toolbar has the same three buttons for a selection. Centre / right show on screen, are stored as a trailing `<!-- align:center -->` (left writes nothing), survive reload, are kept by Turn into Heading 1, and Align left removes the comment. The same storage aligns text in task notes. R8-A01 now passes too. |
| 4 | Headings H1–H3 | Present | **Partial** | R9-H01 (new measurement, not a regression — same at f8b0fa1): on document pages and in the task-note preview, H1, H2 and H3 all render at 15 px bold. In the AppFlowy-style look the body is 16 px, so headings are smaller than the text. Only the task drawer's rich editor sizes them (20 / 17 / 15 px). AppFlowy's headings have a clear size hierarchy. |
| 171 | *(new)* Grid Wrap text per column | — | **Present (fixed)** | Cells always wrap (R9-W01: 110 characters take 5 lines in a 145 px column). There is no per-column switch. (Wave 12, builder: each column in the grid's Columns popover has a Wrap text switch, on by default; off keeps the cells on one line with an ellipsis; stored on the view, kept after reload; W12U-03.) |
| 172 | *(new)* Archive notifications | — | **Present (fixed)** | R9-N01: the mentions view has Unread and per-person filters and Mark all as read, but no archive, unarchive or Archived tab. (Wave 12, builder: each mention has Archive; an Archived (n) tab lists archived ones with Unarchive; Archive all; archived mentions count as read; per device, kept after reload; W12U-04.) |
| 173 | *(new)* Duplicate a database view | — | **Present (fixed)** | R9-V01: Manage views has Move up / Move down / Delete only, and the view tab has no menu. (Wave 12, builder: Manage views has Duplicate view on each view: a copy right after it with the same layout, filter, sort, columns and settings; kanban cards keep their columns and manual order; W12U-02.) |
| 174 | *(new)* Duplicate a space | — | **Present (fixed)** | R9-SP01: areas cannot be duplicated. Projects and pages can only be duplicated one at a time. (Wave 12, builder: areas have their own page (the sidebar area name opens it: its projects and pages, New page here) with Duplicate area, which copies the area, its projects with their sub-projects, sections and tasks, its loose tasks and its pages with their sub-pages; W12U-05.) |

Evidence was added, with no status change, to rows 22, 31, 48, 62, 145, 151, 162 and 167. On the 170 round-8 rows the score is 156 Present, 4 Partial and 0 Missing: **96.3%** strict and **97.5%** incl. partial. In round 8 it was 96.3% / 97.2%: row 170 went up, row 4 went down.

## Builder claims

**Confirmed (3 of 3):**

| Claim | Evidence |
|---|---|
| **Row 170**: paragraph and heading alignment (W11N-09) | R9-A01 and R8-A01. See above. |
| **Round-8 observation 1**: a purge of a never-trashed page or task now travels (W11X-S10) | R9-S03 uses a real server and two profiles. A page and a task purged directly on B (`AppflowyPages.purge`, `purgeTask`) are gone on A after sync. They do not come back on B after four more syncs, and later edits still sync. |
| **Round-8 P1 SSRF**: webhook, Slack and Web Push targets (commits 886f93e…885cd07) | R9-SEC1 runs a real server with a test resolver preload, where `hooks.example.com` resolves to 127.0.0.1, plus the container's `/etc/hosts` name `vm`. |

R9-SEC1 details:
- **Refused (400):** webhook config for localhost, 127.0.0.1, `vm` and `hooks.example.com`; the Slack URL; the Web Push endpoint. Nothing reached the private listener.
- **Not over-blocking:** a name that resolves to a public address is still accepted (200).
- **Code:** delivery now goes through `server/src/safe-fetch.js`. It resolves the name, checks every address, pins the socket to the checked address and never follows redirects. R8-SEC1 also shows the bug gone: `accepted: false`.

**Not confirmed / rejected:** none. Two caveats from round 8 remain:
- **Row 21:** native link previews were checked only against a fake platform layer.
- **Row 16:** table cells hold list lines only.

## Round-8 bugs and observations

| Round-8 item | Status at b99e899 | Evidence |
|---|---|---|
| P1 SSRF: webhook / Slack / push targets not resolved or pinned | **Fixed** | R9-SEC1, R8-SEC1 |
| Observation 1: direct `purge` of a live record does not travel | **Fixed** | R9-S03 |
| Observation 3: no page errors or layout problems | **Still clean** | No test threw a page error. Rows 167 / 151: R9-LF01 and R9-L03 found no horizontal scroll at 400 px in light or dark, and a dark body everywhere. |

## Security hardening vs reference behaviour

The wave-11 hardening did not take away any AppFlowy row's core value:

| Area | What was checked | Result |
|---|---|---|
| Pasted HTML (row 43) | Structure kept, inline styles stripped (R6-E24) | Pass |
| Text and highlight colours (row 3) | Colours still apply (R6-E15/E16) | Pass |
| Remote video (row 20) | Still a `<video>` element, with preload quieted (R6-E11) | Pass |
| PDF by web address (row 20) | Embeds (R8-E01, R7-X01) | Pass |
| Generated AI images (row 144) | Still attach (R6-A05) | Pass |
| ZIP imports and backups (rows 121, 126) | Pass under the new caps | Pass |
| Mermaid and KaTeX (rows 13, 22) | Render with the SRI-pinned files (R6-E05/E05b/E08/E08b) | Pass |

No row needed "Different by design" for security reasons.

## Performance at scale

**R9-PF01** used 10,000 tasks, a 2,000-task project and 500 pages. The container is a shared 4-core machine with other audits running, so the times are rough.

| Measure | Result |
|---|---|
| Cold reload | 2.7 s |
| 2,000-row grid view | 0.37 s (light rows after the first 150) |
| Board view | 0.36 s |
| Open a page out of 500 | 0.19 s |
| Ctrl+K search to first results | 0.5 s |
| Typing in a 400-paragraph page | 17 ms per key |

The builders' `perf:quick` run in the frozen copy reports "all metrics within budget". One metric was a warn, not over budget: startup.coldEnMs 878 ms against an 850 ms budget.
- Large dataset: 2.0 s cold start, project table 245 ms, board 259 ms.
- Typing: editor p95 15 ms.
- Search: p95 356 ms.
- Memory: 47 MB after the soak.

## Other observations (outside the checklist)

1. **Heading sizes on pages (row 4, size S).** `.md-notes h1…h6 { font-size: 15px }` flattens all heading levels on document pages and in note previews. The AppFlowy-style look makes it worse: body text is 16 px, so the 15 px headings are smaller than the text. This is the only defect that lowered a row this round.
2. **Mermaid lazy render inside the task drawer (cosmetic).** The IntersectionObserver uses `rootMargin: 300px`. That margin does not extend through the drawer's own scroll container, so a diagram just below the drawer's fold keeps showing "Loading diagram preview…" until it is scrolled into view. It then renders correctly.
3. **Quirks mode on file://.** The local `index.html` has no doctype, by design for artifacts. KaTeX logs "doesn't work in quirks mode" on a file:// page. Formulas still render in tests, and the published artifact gets a doctype from the wrapper. Info only.
4. **No data loss, crashes or page errors** were seen in 188 tests, including the purge, restore and merge tests against real servers.

## Checklist notes

- **Added (4 rows):** 171 Wrap text per grid column, 172 archive notifications, 173 duplicate view, 174 duplicate space. All are from AppFlowy's shipped `en-US.json`.
- **Removed:** none. Multi-user features stay covered by the N/A rows 127–131.
- **Look rows** (151 colour themes, 167 layout and dark mode) were judged with the new AppFlowy-style look mode on (R9-LF01). It puts the Pages group first and uses a 250 px sidebar, 40 px page titles and Inter. It survives reload, and at 400 px in light and dark there is no horizontal scroll and no page error.

## Prioritised remaining gaps

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | 4 | Heading size hierarchy (H1 > H2 > H3 > body) on document pages and in previews, in every look mode | S |
| P2 | 173 | Duplicate a database view (layout, filters, sorts, grouping, hidden columns) | S |
| P2 | 171 | Per-column Wrap text switch in grids (wrap vs single line with ellipsis) | S |
| P2 | 172 | Archive / unarchive notifications with an Archived tab and Archive all | S |
| P2 | 174 | Duplicate a space (area) with its projects and pages | S |
| P2 | 16 | Arbitrary blocks inside table cells (images, code, nested blocks), not just list lines | M |
| P2 | 125 | PDF export for CJK and shaped scripts (Arabic, Hebrew, Indic, Thai) and emoji without the print dialog | M |
| P3 | 169 | Sync saved AI chats across devices (now per device) | M |
| P3 | 21 | Verify native link previews in a real desktop or mobile build | S |
| P3 | ~~32~~ | Notify the mentioned person specifically when sync has several users | M **Built since round 9 (round "collab", COLL-04):** @ in a shared space offers its members; a new mention sends that member alone a notice (Notifications inbox, a system notification when hidden, Web Push with private previews under the app lock; sealed in end-to-end spaces). |
| — | 144 | Image generation inside claude.ai: blocked until the host offers image output | — |
| — | ~~108~~ | Person property tied to real workspace members: needs multi-user support | L **Built since round 9 (round "collab", COLL-03):** in a shared space the Person property stores the member id and shows the member's current name; other names stay text. |
