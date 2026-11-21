# Full benchmark: Trellis vs AFFiNE (round 2, independent re-audit)

- **Tool:** AFFiNE (affine.pro, github.com/toeverything/AFFiNE): open-source, local-first docs + edgeless whiteboard + databases + AI. Behaviour only; no code copied.
- **Source basis:** docs + code, unchanged from round 1 (AFFiNE repository at `a2dbbec`: shipped en.json UI strings, the blocksuite tree, the AI action configs; affine.pro blog posts; auditor knowledge). Two rows were added from the same sources (see "Changed vs round 1").
- **Date:** 2026-11-21 · **Trellis commit:** `e0a786f`, a frozen copy in `fullbench/affine/r2/trellis/` (node_modules symlinked to the main checkout). Nothing in /home/user/trellis was written.
- **Previous report:** round 1 (`fullbench/affine/FULL-AFFINE.md`, commit `0f54323`, 169 rows, 53.0% strict / 59.6% incl. partial). Its checklist, harness and tests were reused.
- **Builder claims:** the copy's `docs/benchmarks/FULL-AFFINE.md` marks 29 docs-wave rows "Present (fixed)" / "Partial (improved)" and 28 whiteboard rows with the whiteboard wave's statuses, citing the builders' own smoke tests (EDG-xx, DXx-xx). None of those were taken on trust: every row was re-tested with the auditor's own tests below, and every round-1 test that asserted an absence (GAP-CANVAS, GAP-COLLAB, SH-04, SH-06, SH-08, SH-10, ORG-15, DB-09, DOC-13, DOC-30, GAP-AI) was either replaced by a behaviour test or narrowed to the part that is still absent.
- **How the tests run:**
  - Playwright Chromium, en-US, 1280×860 (phone width 400×860 light and dark in APP-05). Real mouse and keyboard throughout: drags on the canvas, wheel and Ctrl+wheel, single-key tools, double-click text selection, block-handle menus, the system clipboard (Ctrl+C / Ctrl+V), file pickers, downloads read back from disk.
  - Local mode loads `file://…/r2/trellis/app/index.html` with every network host blocked except the pinned CDN files, served from node_modules (their SHA-384 hashes match the SRI hashes). Clock pinned to 2026-11-16 10:00 except in server tests. Any page error fails a test.
  - **Real servers:** `server/src/server.js` from the copy, started per test on a free port with its own data folder, serving the app; browser "devices" are separate contexts that sync through it (`srv.js`). Used for sync (APP-02, CV-15), publishing and the stranger's view of the public page (S2-01), comments + mention notifications across devices (S2-07), the live co-editing check (S2-08), and Open Graph link cards fetched by the server from a local test site (D2-03).
  - **Files read back:** standalone HTML export opened in a browser, PNG / SVG / PDF board exports checked by magic bytes and content, the AI slides deck, Markdown / backup ZIPs, PDFs through `pdftotext`. Import fixtures were built by the auditor: a Word `.docx` written by hand (headings, bold / italic, hyperlink, nested bullets, numbered list, table, picture), an Obsidian vault ZIP (`.obsidian/`, folder, aliased and heading wikilinks, `![[image]]`, front-matter tags), an HTML file with a script and handler, a Markdown ZIP with an image.
  - **AI:** the host model is mocked with `window.claude.use('sample')` and every prompt recorded; own-key calls go to a fake OpenAI-compatible endpoint served by Playwright routes.
- **Tests:** 122 tests, 122 pass.
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` writes `results.json` (test id → pass/fail, message, rows). **Report:** `node gen.js` builds every table below and asserts that each Present row has at least one test and that all of its tests passed.
  - **Files:** `lib.js` (harness), `helpers.js`, `srv.js` (real server + devices), round-1 suites `t-doc.js`, `t-db.js`, `t-org.js`, `t-ai.js`, `t-share.js`, `t-app.js`, `t-set.js` (absence tests removed or narrowed), new suites `t-canvas.js` (CV-01…16, rewritten), `t-docs2.js` (D2), `t-share2.js` (S2), `t-org2.js` (O2), `t-ai2.js` (A2), `rows.js`, `fixtures/`, `out/`.
- **Mapping:** as round 1 (docs → document pages, databases → projects with properties and views, journals → daily notes, AI → AI writer / page chat), plus: AFFiNE's Edgeless mode → the page's Edgeless switch (js/edgeless*.js; a doc is one record with `mode` and `edgeless` elements); AFFiNE sharing → "Share and publish" to the user's own Trellis Sync server (js/docs-publish.js, server/src/publish.js); AFFiNE doc properties → the object model's property panel (js/objects*.js).

## Round 1 vs round 2

| | Round 1 (`0f54323`, 169 rows) | Round 2 (`e0a786f`, 171 rows) |
|---|---|---|
| Present | 88 | 136 |
| Partial | 22 | 20 |
| Missing | 55 | 11 |
| Different by design | 1 | 1 |
| N/A (web) | 0 | 0 |
| Native — not testable here | 3 | 3 |
| Denominator (all − N/A − Native) | 166 | 168 |
| **Coverage** | 88 ÷ 166 = **53.0%** | 136 ÷ 168 = **81.0%** |
| **Coverage incl. partial** | **59.6%** | **86.9%** |
| Without the edgeless rows (strict / incl. partial) | 63.8% / 71.4% | 79.9% / 86.0% |
| Builders' claimed statuses in the copy's report, combined (169 rows; unverified) | — | 137 Present, 16 Partial, 12 Missing → 82.5% / 87.3% (their header still shows 67.5% / 71.7%, written before the two waves were merged) |

## Score (round 2)

| Status | Count |
|---|---|
| Present | 136 |
| Partial | 20 |
| Missing | 11 |
| Different by design | 1 |
| N/A (web) | 0 |
| Native — not testable here | 3 |
| **Total rows** | **171** |
| **Coverage** = Present ÷ (all − N/A − Native) | 136 ÷ 168 = **81.0%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (136 + 0.5 × 20) ÷ 168 = **86.9%** |

Without the 29 edgeless-whiteboard rows: 111 ÷ 139 = **79.9%** strict, **86.0%** incl. partial.

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial | Round 1 coverage (strict / partial) |
|---|---|---|---|---|---|---|---|---|---|---|
| Pages & editor | 41 | 36 | 3 | 2 | 0 | 0 | 0 | 87.8% | 91.5% | 77.5% / 83.8% |
| Edgeless whiteboard | 29 | 25 | 3 | 1 | 0 | 0 | 0 | 86.2% | 91.4% | 0.0% / 1.8% |
| Databases | 18 | 17 | 0 | 1 | 0 | 0 | 0 | 94.4% | 94.4% | 88.9% / 91.7% |
| Organisation | 24 | 18 | 5 | 0 | 1 | 0 | 0 | 75.0% | 85.4% | 62.5% / 72.9% |
| AI | 18 | 12 | 5 | 1 | 0 | 0 | 0 | 66.7% | 80.6% | 44.4% / 58.3% |
| Sharing & collaboration | 23 | 17 | 2 | 4 | 0 | 0 | 0 | 73.9% | 78.3% | 30.4% / 37.0% |
| Apps & local-first | 9 | 5 | 1 | 0 | 0 | 0 | 3 | 83.3% | 91.7% | 83.3% / 91.7% |
| Settings & appearance | 9 | 6 | 1 | 2 | 0 | 0 | 0 | 66.7% | 72.2% | 66.7% / 72.2% |

## Full table

Test outcome: ✓ = passed. Tests named GAP-* (and the absence checks noted in the gap column) pass when they confirm that a feature is absent; they are evidence for Missing / Partial rows. Every Present row's tests passed.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Pages & editor | Create a doc with a title and block body; rename by editing the title; listed in the sidebar | EN cmdk new-page; K | **Present** | DOC-01 ✓ (t-doc.js) |  |
| 2 | Pages & editor | Headings H1–H6 (markdown # … ######, slash "Other headings") | BS slash "Other Headings"; EN keyboardShortcuts.heading | **Present** | DOC-02 ✓ (t-doc.js) | Round 2: H1–H6 by # … ######, slash "Heading 4–6" and Turn into (DOC-02). |
| 3 | Pages & editor | Bulleted, numbered and to-do lists with Tab / Shift+Tab nesting | BS blocks/list; EN | **Present** | DOC-03 ✓ (t-doc.js) |  |
| 4 | Pages & editor | Toggle (collapsible) list / heading | BS list collapse; K | **Present** | DOC-04 ✓ (t-doc.js) |  |
| 5 | Pages & editor | Quote block | BS paragraph quote | **Present** | DOC-04 ✓ (t-doc.js) |  |
| 6 | Pages & editor | Divider (--- shortcut) | BS blocks/divider | **Present** | DOC-04 ✓ (t-doc.js) |  |
| 7 | Pages & editor | Callout block with emoji and colour | BS blocks/callout; EN enable-callout | **Present** | DOC-05 ✓ (t-doc.js) |  |
| 8 | Pages & editor | Code block with language picker, syntax highlighting, copy | BS blocks/code | **Present** | DOC-06 ✓ (t-doc.js) |  |
| 9 | Pages & editor | Code block extras: line numbers, wrap toggle (and HTML preview) per block | EN default-code-block.line-numbers/wrap, code-block-html-preview | **Present (fixed)** | SET-06 ✓ (t-set.js) | Code bar has language + copy only. **Round-2 fix:** Code blocks: line-number and wrap toggles. (R2F-07) |
| 10 | Pages & editor | Equation block (LaTeX, rendered) | BS blocks/latex, slash "Equation" | **Present** | DOC-07 ✓ (t-doc.js) |  |
| 11 | Pages & editor | Inline equation | BS inlines/latex, slash "Inline equation" | **Present** | DOC-07 ✓ (t-doc.js) |  |
| 12 | Pages & editor | Inline formatting: bold, italic, underline, strike, inline code, link (toolbar + shortcuts + markdown) | EN keyboardShortcuts | **Present** | DOC-08 ✓ (t-doc.js) |  |
| 13 | Pages & editor | Text colour and highlight | BS toolbar; K | **Present** | DOC-08 ✓ (t-doc.js) |  |
| 14 | Pages & editor | Slash (/) menu to insert any block, filtered by typing | BS widgets/slash-menu | **Present** | DOC-09 ✓ (t-doc.js) |  |
| 15 | Pages & editor | Simple table block: insert, type in cells, add / remove rows and columns | BS blocks/table, slash "Table" | **Present** | DOC-10 ✓ (t-doc.js) |  |
| 16 | Pages & editor | Image block: upload, resize, align, caption | BS blocks/image | **Present** | DOC-11 ✓ (t-doc.js) |  |
| 17 | Pages & editor | Attachment (file) block | BS blocks/attachment, slash "Attachment" | **Present** | DOC-11 ✓ (t-doc.js) |  |
| 18 | Pages & editor | Bookmark / link card with title, description and picture | BS blocks/bookmark, slash "Link" | **Present** | DOC-12 ✓ (t-doc.js), D2-03 ✓ (t-docs2.js) | With the user's Trellis Sync server the card shows og:title, og:description and the og:image picture (https images only), fetched server-side (D2-03). Without a server it stays a plain address card. |
| 19 | Pages & editor | YouTube embed (playable video in the doc) | BS embed-youtube-block, slash "YouTube" | **Present** | D2-01 ✓ (t-docs2.js) | Slash "Embed" or pasting a YouTube address on an empty line makes a click-to-load, sandboxed youtube-nocookie player (D2-01). |
| 20 | Pages & editor | Figma, GitHub, Loom and generic iframe embed cards | BS embed-figma/github/loom/iframe-block | **Present** | D2-02 ✓ (t-docs2.js) | Pasted Figma and Loom addresses become click-to-load players, GitHub links GitHub cards; generic frames only for an allow-list (D2-02). |
| 21 | Pages & editor | Linked doc: inline reference to another doc (@ / [[), click opens it | BS inlines/reference, slash "Linked Doc" | **Present** | DOC-14 ✓ (t-doc.js) |  |
| 22 | Pages & editor | Synced / embedded doc block: another doc shown live inside this one | BS blocks/embed-doc; EN enable-synced-doc-block | **Present (fixed)** | DOC-15 ✓ (t-doc.js) | ![[Page]] embeds the source live (updates after edits), but read-only in place; AFFiNE lets you edit the synced doc inline. **Round-2 fix:** A whole-page embed has Edit: the source editor mounts in the block and writes to the source. (R2F-06) |
| 23 | Pages & editor | Backlinks: docs that link here | EN page-properties.backlinks | **Present** | DOC-14 ✓ (t-doc.js) |  |
| 24 | Pages & editor | Outgoing links listed for the doc | EN page-properties.outgoing-links | **Present** | D2-04 ✓ (t-docs2.js) | Every page has a Links panel: links to pages and web addresses, and links from other pages (D2-04). |
| 25 | Pages & editor | New doc / sub-doc from inside a doc (slash "New Doc") | BS slash "New Doc" | **Present** | DOC-16 ✓ (t-doc.js) |  |
| 26 | Pages & editor | Outline / table of contents of the doc, click to jump | EN header.menu.toc | **Present** | DOC-17 ✓ (t-doc.js) |  |
| 27 | Pages & editor | Focus on writing: hide the sidebar | EN expandOrCollapseSidebar; K | **Present** | DOC-18 ✓ (t-doc.js) |  |
| 28 | Pages & editor | Drag handle to move blocks; + to add | BS widgets/drag-handle | **Present** | DOC-19 ✓ (t-doc.js) |  |
| 29 | Pages & editor | Block actions: duplicate, delete, copy link, turn into | BS slash "Duplicate/Delete/Copy" | **Present** | DOC-19 ✓ (t-doc.js) |  |
| 30 | Pages & editor | Inline dates (Today / Tomorrow / Yesterday / Now) | BS slash "Today/Tomorrow/Yesterday/Now" | **Present** | DOC-20 ✓ (t-doc.js) |  |
| 31 | Pages & editor | @ mention a workspace member in a doc | BS inlines/mention | **Missing** | DOC-29 ✓ (t-doc.js) | Single-user app: @ on a page offers dates and reminders, no people (DOC-29); task notes support @person (not part of this audit). |
| 32 | Pages & editor | Undo / redo | EN keyboardShortcuts.undo/redo | **Present** | DOC-21 ✓ (t-doc.js) |  |
| 33 | Pages & editor | Find in the doc | K | **Present** | DOC-21 ✓ (t-doc.js) |  |
| 34 | Pages & editor | Paste Markdown / HTML keeping structure | K | **Present** | DOC-22 ✓ (t-doc.js) |  |
| 35 | Pages & editor | Page width: standard / full width per doc | EN current-page-width-layout | **Present** | DOC-23 ✓ (t-doc.js) |  |
| 36 | Pages & editor | Text alignment left / centre / right | EN keyboardShortcuts.alignCenter | **Present** | DOC-24 ✓ (t-doc.js) |  |
| 37 | Pages & editor | Doc icon (emoji) | EN page-properties.icons | **Present** | DOC-25 ✓ (t-doc.js) |  |
| 38 | Pages & editor | PDF viewer and audio blocks | BS slash "PDF"; EN enable-audio-block | **Present** | DOC-26 ✓ (t-doc.js) |  |
| 39 | Pages & editor | Footnotes | BS inlines/footnote | **Present** | DOC-27 ✓ (t-doc.js) |  |
| 40 | Pages & editor | Peek view: open a linked doc in a centre overlay (editable) without leaving | EN peek-view-controls.* | **Present (fixed)** | DOC-28 ✓ (t-doc.js), DOC-31 ✓ (t-doc.js) | Only in Zettelkasten mode: hovering a mention shows a read-only preview (DOC-31); ordinary mode has none (DOC-28); no editable centre peek. **Round-2 fix:** Ctrl/Cmd-click (or Peek) opens a linked doc in a centred overlay editor with Open, Open in new tab, Close. (R2F-06) |
| 41 | Edgeless whiteboard | Switch the same doc between Page and Edgeless (whiteboard) mode | EN docPrimaryMode, pageMode; BLOG 0.8 | **Present** | CV-01 ✓ (t-canvas.js), CV-15 ✓ (t-canvas.js) | Page / Edgeless switch in the page header, same doc; the board syncs to a second device through a real server (CV-01, CV-15). |
| 42 | Edgeless whiteboard | Infinite canvas with zoom and pan (zoom in/out, to 100 %, fit, selection) | EN keyboardShortcuts.zoom*; BS edgeless-zoom-toolbar | **Present** | CV-02 ✓ (t-canvas.js) | Wheel pan, Ctrl+wheel zoom at the cursor, 100 %, zoom out, fit (Shift+1), 10 % floor (CV-02). |
| 43 | Edgeless whiteboard | Navigator / frame list to jump around the canvas | BS frame-title; BLOG | **Present** | CV-07 ✓ (t-canvas.js) | Frame navigator lists frames and centres the view on a click; a minimap too (CV-07). |
| 44 | Edgeless whiteboard | Shapes (rectangle, ellipse, diamond, triangle, rounded) with fill, border, text | EN editorSettings.edgeless.shape.*; BS gfx/shape | **Present** | CV-03 ✓ (t-canvas.js) | Rectangle, rounded, ellipse, diamond, triangle; fill, border width and dash, centred text (CV-03). |
| 45 | Edgeless whiteboard | Connectors with arrowheads, labels; straight / elbow / curve; attach to shapes | EN edgeless.connecter.*; BS gfx/connector | **Present** | CV-04 ✓ (t-canvas.js) | Connectors attach to shapes and re-route when a shape moves; straight / elbow / curve; five arrowheads; labels (CV-04). |
| 46 | Edgeless whiteboard | Freehand pen and highlighter | EN edgeless.pen; BS gfx/brush | **Present** | CV-05 ✓ (t-canvas.js) | Freehand pen and a wider, translucent highlighter (CV-05). |
| 47 | Edgeless whiteboard | Mind map: insert, add child / sibling nodes, edit nodes on the canvas | BS gfx/mindmap, slash "Mind Map" | **Present** | CV-12 ✓ (t-canvas.js) | Mind map element: Tab child, Enter sibling, F2 edit, typed on the canvas (CV-12). |
| 48 | Edgeless whiteboard | Mind map layouts (left / right / radial) and styles | EN edgeless.mind-map.layout.* | **Present** | CV-12 ✓ (t-canvas.js) | Right / left / balanced / radial layouts and several styles (CV-12). |
| 49 | Edgeless whiteboard | Eraser | BS gfx/brush (eraser tool); K | **Present** | CV-05 ✓ (t-canvas.js) | The eraser removes the strokes it crosses, keeps shapes; one undo restores (CV-05). |
| 50 | Edgeless whiteboard | Text element on the canvas | BS blocks/edgeless-text, gfx/text | **Present** | CV-03 ✓ (t-canvas.js) | T + click + type (CV-03). |
| 51 | Edgeless whiteboard | Sticky notes on the canvas | BS gfx/template (sticker set); K | **Present** | CV-03 ✓ (t-canvas.js) | Sticky notes in eight colours (CV-03). |
| 52 | Edgeless whiteboard | Images on the canvas | K | **Present** | CV-06 ✓ (t-canvas.js) | Image tool → file picker; drawn from a page attachment; resizable (CV-06). |
| 53 | Edgeless whiteboard | Frames (named areas that hold elements) | BS blocks/frame, slash "Frame" | **Present** | CV-07 ✓ (t-canvas.js) | Frames carry their contents when moved by the title; rename by double-click (CV-07). |
| 54 | Edgeless whiteboard | Group / ungroup elements | EN keyboardShortcuts.group/unGroup; BS gfx/group | **Present** | CV-08 ✓ (t-canvas.js) | Ctrl+G / Ctrl+Shift+G; dragging one member moves the group (CV-08). |
| 55 | Edgeless whiteboard | Align and distribute selected elements | K (element toolbar) | **Present** | CV-08 ✓ (t-canvas.js) | Align and distribute from the inspector (CV-08). |
| 56 | Edgeless whiteboard | Snapping and alignment guides while moving | K | **Present** | CV-09 ✓ (t-canvas.js) | Guides show and the moved shape snaps to the other shape's edge (CV-09). |
| 57 | Edgeless whiteboard | Layer order (bring to front / send to back) | K | **Present** | CV-08 ✓ (t-canvas.js) | Ctrl+] / Ctrl+[ and the element menu (CV-08). |
| 58 | Edgeless whiteboard | Lock elements | K | **Present** | CV-08 ✓ (t-canvas.js) | Ctrl+Shift+L: no move, no delete (CV-08). |
| 59 | Edgeless whiteboard | Note blocks: doc content placed on the canvas | BS blocks/note, gfx/note; EN edgeless.note.* | **Partial (improved)** | CV-11 ✓ (t-canvas.js) | The page body shows as a note editable in place with the block editor (CV-11); a note cannot be split and notes do not set the Page-mode reading order. **Round-2 fix:** Split note (own-text notes, at a block boundary) and a page order with numbers, reordering and "add the notes to the page in this order". Notes that show a page cannot be split. (R2F-05) |
| 60 | Edgeless whiteboard | Template library on the canvas | BS gfx/template | **Present** | CV-13 ✓ (t-canvas.js) | Kanban, flowchart, mind map, retrospective templates; save a selection as your own template (CV-13). |
| 61 | Edgeless whiteboard | Presentation mode from frames (arrow keys, Esc) | EN cmdk presentation-start; BLOG 0.8 / 0.10 | **Present** | CV-07 ✓ (t-canvas.js) | Present frames in navigator order with ← / →, a counter, Esc to exit (CV-07). |
| 62 | Edgeless whiteboard | Export the canvas or a selection as PNG / SVG / PDF | K | **Present** | CV-14 ✓ (t-canvas.js) | Board / frame / selection as PNG, SVG (no scripts) and PDF, read back from the downloads (CV-14). |
| 63 | Edgeless whiteboard | Multi-select (marquee), copy / paste / duplicate elements | BS edgeless-dragging-area, edgeless-selected-rect | **Present** | CV-10 ✓ (t-canvas.js) | Marquee, Ctrl+C / Ctrl+V, Ctrl+D, Delete (CV-10). |
| 64 | Edgeless whiteboard | Linked-doc cards and embeds on the canvas | BS embed blocks in edgeless | **Present (fixed)** | CV-11 ✓ (t-canvas.js) | Other docs as linked-doc cards or page notes (CV-11); no web embeds (video, Figma) on the canvas. **Round-2 fix:** Web embeds on the canvas with the docs wave's allow-list: load only after a click, in the same sandbox. (R2F-05) |
| 65 | Edgeless whiteboard | Insert a frame or group of the canvas into a page (surface reference) | BS blocks/surface-ref; slash "Frame: / Group:"; BLOG 0.10 | **Present (fixed)** | CV-11 ✓ (t-canvas.js) | Copy link to frame + paste gives a chip in the page that opens the board on the frame (CV-11); no live picture of the frame in the page. Bug: the slash item "Link to whiteboard frame" inserts nothing. **Round-2 fix:** Slash "Link to whiteboard frame" inserts (B1) and a pasted link becomes a chip at once (B2); slash "Frame picture" puts a live, read-only picture of the frame in the page that redraws with the board and opens it at the frame. (R2B-08, R2B-09, R2F-02) |
| 66 | Edgeless whiteboard | Hand / select tools with single-key tool shortcuts | EN keyboardShortcuts.hand/select/pen/shape/connector/note/text | **Present** | CV-01 ✓ (t-canvas.js) | V H S C P E T N F M (and Shift+P) pick tools; the hand tool pans (CV-01). |
| 67 | Edgeless whiteboard | Default style per tool and edgeless theme (light / dark per doc) | EN editorSettings.edgeless.*, page-properties.edgelessTheme | **Present** | CV-03 ✓ (t-canvas.js) | The next shape reuses the last style; each board has its own light / dark theme (CV-03). |
| 68 | Edgeless whiteboard | Edgeless docs list; create a new edgeless doc | EN cmdk new-edgeless-page, goto-edgeless-list | **Present** | CV-01 ✓ (t-canvas.js) | Whiteboards list, "New whiteboard", palette commands (CV-01). |
| 69 | Databases | Database block inside a doc | BS blocks/database, slash "Table View / Kanban View" | **Present** | DB-01 ✓ (t-db.js) | Linked view → "new" makes a project (a database) and embeds it; existing projects embed live. The data lives in the project, not in the page. |
| 70 | Databases | Table view | BS data-view view-presets/table | **Present** | DB-02 ✓ (t-db.js) |  |
| 71 | Databases | Kanban view grouped by a select property | BS view-presets/kanban | **Present** | DB-03 ✓ (t-db.js) |  |
| 72 | Databases | Calendar view | BS view-presets/calendar, slash "Calendar View" | **Present** | DB-04 ✓ (t-db.js) |  |
| 73 | Databases | Several views of one database; switch between them | K | **Present** | DB-02 ✓ (t-db.js) |  |
| 74 | Databases | Property types: text, number, select, multi-select, date, checkbox, link/URL | BS property-presets | **Present** | DB-02 ✓ (t-db.js) |  |
| 75 | Databases | More property types: image / attachments, progress, created / updated time, created by | BS property-presets image/progress; database properties created-time | **Present** | DB-02 ✓ (t-db.js) | Files & media, Created / Last edited time, Person; progress = the built-in percent column. |
| 76 | Databases | Edit cells in place; add rows | K | **Present** | DB-02 ✓ (t-db.js) |  |
| 77 | Databases | Filters with per-type conditions | EN filter.* | **Present** | DB-05 ✓ (t-db.js) | Filters are a typed query in the view settings (validated) rather than per-property menus. |
| 78 | Databases | Sorts | K | **Present** | DB-05 ✓ (t-db.js) |  |
| 79 | Databases | Group by a property (table and kanban) | K | **Present** | DB-03 ✓ (t-db.js) |  |
| 80 | Databases | Column management: hide, reorder, resize, rename | K | **Present** | DB-06 ✓ (t-db.js), DB-10 ✓ (t-db.js) |  |
| 81 | Databases | Statistics footer (count, empty, sum …) | K | **Present** | DB-06 ✓ (t-db.js) |  |
| 82 | Databases | Open a row as a full doc with rich content | EN enable-database-attachment-note; K | **Present** | DB-07 ✓ (t-db.js) |  |
| 83 | Databases | Drag kanban cards between groups to change the value | K | **Present** | DB-03 ✓ (t-db.js) |  |
| 84 | Databases | Linked view: the same database shown in another doc, live | K | **Present** | DB-01 ✓ (t-db.js) |  |
| 85 | Databases | Turn a to-do / list selection into a database ("Group as database") | EN keyboardShortcuts.groupDatabase | **Present (fixed)** | DB-08 ✓ (t-db.js) | Block menu has no "turn into database". **Round-2 fix:** Selected list blocks → "Turn into database": a project with one row per item (done kept), shown in place as a linked view. (R2F-10) |
| 86 | Databases | Link property pointing at docs (database ↔ docs) | EN page-properties.property.link.tooltips | **Present** | O2-08 ✓ (t-org2.js) | An "Object" property on a database links a row to docs from a picker; the cell shows the doc and opens it (O2-08). |
| 87 | Organisation | Several workspaces: create and switch | EN workspace*, cmdk new-workspace | **Present** | ORG-01 ✓ (t-org.js) |  |
| 88 | Organisation | Sidebar doc tree: nested docs, move / reorder | EN showLinkedDocInSidebar, explorer | **Present** | ORG-02 ✓ (t-org.js) |  |
| 89 | Organisation | Folders ("Organize") holding docs, collections and tags | EN rootAppSidebar, explorer | **Present (fixed)** | ORG-02 ✓ (t-org.js), O2-01 ✓ (t-org2.js) | Sidebar "Folders and collections": folders hold docs, collections and sub-folders; Move to folder… in the page menu (O2-01). Folders cannot hold tags (pages have no tags, row 92). **Round-2 fix:** Folders can hold tags. (R2F-01) |
| 90 | Organisation | Favourites | EN cmdk add-to-favourites | **Present** | ORG-03 ✓ (t-org.js) |  |
| 91 | Organisation | Collections: rule-based groups of docs plus docs added by hand | EN editCollection.*, collection.* | **Present (fixed)** | ORG-09 ✓ (t-org.js), O2-02 ✓ (t-org2.js) | Collections with docs added by hand (O2-02) and rule-based saved searches (ORG-09) are two separate things: one collection cannot mix filter rules with hand-picked docs as AFFiNE's does. **Round-2 fix:** Collections mix rules (tag, favourite, edited / created within) with hand-picked docs; a removed rule match stays out. (R2F-01) |
| 92 | Organisation | Tags on docs: add, colour, tag pages listing docs | EN tags.*, page-properties.property.tags | **Present (fixed)** | ORG-10 ✓ (t-org.js), O2-06 ✓ (t-org2.js) | Only Zettelkasten notes have tags (#tags / front matter, tag page); ordinary pages have no tags. **Round-2 fix:** Tags on docs: a Tags row under the title (pick or create), tag pages, sidebar list, tag colours, rename. (R2F-01) |
| 93 | Organisation | Trash: restore or delete permanently | EN trashOperation.* | **Present** | ORG-04 ✓ (t-org.js) |  |
| 94 | Organisation | Today's journal (daily note) with one shortcut | EN journal.*, appendDailyNote | **Present** | ORG-05 ✓ (t-org.js) |  |
| 95 | Organisation | Journal calendar: pick a day, previous / next day | EN journal.placeholder | **Present** | ORG-05 ✓ (t-org.js) |  |
| 96 | Organisation | Journal day lists docs created / updated that day | EN journal.created-today / updated-today | **Present (fixed)** | ORG-06 ✓ (t-org.js), O2-07 ✓ (t-org2.js) | The date page (route date-YYYY-MM-DD) lists docs created and edited that day (O2-07), but the journal page itself still lists only tasks (ORG-06) and does not link to the date page. **Round-2 fix:** The journal page lists docs created and updated that day, with a link to the date page. (R2F-07) |
| 97 | Organisation | All-docs list | EN all-docs.* | **Present** | ORG-07 ✓ (t-org.js), O2-03 ✓ (t-org2.js) |  |
| 98 | Organisation | All-docs filters (created / updated, tags, favourited), display options, grouping, saved views | EN filter.*, filter.save-view | **Present (fixed)** | O2-03 ✓ (t-org2.js) | All docs has a text filter, created / edited within, favourite, collection and folder filters, grouping, sort and list / grid (O2-03); no tag filter and no named saved views. **Round-2 fix:** All docs: Tag filter, group by tag and named saved views (also in the sidebar). (R2F-01) |
| 99 | Organisation | Quick search (Cmd/Ctrl+K): docs, commands, create | EN cmdk.*, quicksearch | **Present** | ORG-08 ✓ (t-org.js) |  |
| 100 | Organisation | Full-text search with highlighted snippets | K | **Present** | ORG-08 ✓ (t-org.js) |  |
| 101 | Organisation | Doc properties: typed custom properties on any doc | EN page-properties.* | **Present** | O2-05 ✓ (t-org2.js) | Add property under any page title: text, number, date, checkbox, select, multi-select, object, files, URL, created / modified (by); a shared library offers them to every doc (O2-05). |
| 102 | Organisation | Doc info: created, updated, created by, backlinks / outgoing counts | EN page-properties.page-info | **Present (fixed)** | ORG-12 ✓ (t-org.js), O2-05 ✓ (t-org2.js) | Created by is recorded and the Links summary shows link counts; the created date appears only if you add a Created property, not in one automatic info panel (O2-05). **Round-2 fix:** Info under the title: created, updated, created by, words, backlinks and outgoing links. (R2F-07) |
| 103 | Organisation | Templates: mark a doc as template, create new docs from it | EN page-properties.property.template, template-list | **Present** | ORG-11 ✓ (t-org.js) |  |
| 104 | Organisation | Template for journals / new docs | EN template settings | **Present** | ORG-11 ✓ (t-org.js) |  |
| 105 | Organisation | Duplicate a doc | K | **Present** | ORG-12 ✓ (t-org.js) |  |
| 106 | Organisation | Move a doc to another workspace | K | **Present** | ORG-01 ✓ (t-org.js) |  |
| 107 | Organisation | Recent docs | EN cmdk category recent | **Present** | ORG-03 ✓ (t-org.js) |  |
| 108 | Organisation | Back / forward navigation | EN keyboardShortcuts.goBack/goForward | **Present** | ORG-13 ✓ (t-org.js) |  |
| 109 | Organisation | Select several docs in the list for bulk actions (delete, move) | K | **Present** | O2-04 ✓ (t-org2.js) | Checkboxes in All docs; bulk favourite, move to folder, export ZIP, move to Trash with confirmation (O2-04). |
| 110 | Organisation | Tabs and split view inside the app | EN multi-tab, split-view | **Different by design** | ORG-14 ✓ (t-org.js) | Every page has its own URL, so browser tabs / windows replace the in-app tab strip (ORG-14). |
| 111 | AI | AI: continue writing | AI "Continue writing" | **Present** | AI-01 ✓ (t-ai.js) |  |
| 112 | AI | AI: improve writing, fix spelling / grammar, shorter, longer, change tone (whole doc or selection) | AI config | **Present** | AI-01 ✓ (t-ai.js), AI-02 ✓ (t-ai.js) |  |
| 113 | AI | AI: translate | AI "Translate to" | **Present** | AI-03 ✓ (t-ai.js) |  |
| 114 | AI | AI: summarise | AI "Summarize" | **Present** | AI-01 ✓ (t-ai.js) |  |
| 115 | AI | AI: explain the selection | AI "Explain selection" | **Present** | AI-01 ✓ (t-ai.js) |  |
| 116 | AI | AI: free prompt / generate (outline, headings, article, brainstorm) from the editor | AI "Generate outline/headings", "Write an article…" | **Present** | AI-04 ✓ (t-ai.js) | Slash "Ask AI" now opens the page writer on document pages (AI-04). |
| 117 | AI | AI chat panel about the current doc | EN ai.chat-panel.* | **Present** | AI-05 ✓ (t-ai.js), A2-01 ✓ (t-ai2.js) | An AI chat panel opens beside the doc, scoped to it, and can insert answers (A2-01). |
| 118 | AI | Chat context: pick docs, tags, collections, attachments, whole workspace | EN ai.chat-panel.scope.* | **Partial** | AI-05 ✓ (t-ai.js), A2-01 ✓ (t-ai2.js) | Context chips: this page, other pages, a tag's tasks (and collections) (A2-01); no attachment / file context and no whole-workspace pick in the page chat. |
| 119 | AI | Chat history (saved sessions) | EN chat-panel.session.* | **Present** | AI-05 ✓ (t-ai.js) |  |
| 120 | AI | Result actions: insert, replace, regenerate, discard | AI answer-renderer | **Present** | AI-01 ✓ (t-ai.js), AI-02 ✓ (t-ai.js) | No "continue in chat" hand-off. |
| 121 | AI | AI: generate a mind map from a selection | AI "Brainstorm ideas with mind map" | **Present (fixed)** | A2-03 ✓ (t-ai2.js) | "Mind map (AI)" writes a Mermaid mindmap block (rendered, static) or an outline (A2-03); it does not create an editable mind map on a whiteboard. **Round-2 fix:** Mind map (AI) → "On a whiteboard" builds a mind-map element on a new board. (R2F-04) |
| 122 | AI | AI: generate a presentation / slides | AI "Generate presentation"; BLOG 0.10 | **Present (fixed)** | A2-04 ✓ (t-ai2.js) | "Slides (AI)" writes a slides sub-page and exports a self-contained HTML deck (A2-04); no in-app presentation of the generated slides (AFFiNE creates frames you present). **Round-2 fix:** "Slides on a whiteboard (AI)": one frame per slide, so presentation mode plays it. (R2F-04) |
| 123 | AI | AI: generate an image | AI "Generate an image" | **Present** | AI-06 ✓ (t-ai.js) | Generate image is offered in the document-page writer too (AI-06). |
| 124 | AI | AI on images: explain, caption, filters / touch-up | AI "Explain this image", "Generate a caption", "AI image filter" | **Partial** | A2-02 ✓ (t-ai2.js) | "Describe image (AI)" sends the picture and inserts a caption (A2-02); no AI image filters / touch-up. |
| 125 | AI | AI on code: explain, check errors | AI "Explain this code", "Check code error" | **Present** | A2-02 ✓ (t-ai2.js) | "Explain code (AI)" and "Find errors (AI)" on code blocks (A2-02). |
| 126 | AI | AI on the canvas (make it real, expand mind-map node, edgeless actions) | AI edgeless actions-config | **Present (fixed)** | CV-16 ✓ (t-canvas.js) | No AI actions on the whiteboard (CV-16). **Round-2 fix:** AI on the canvas: summarise selected text into a sticky, expand a mind-map node, turn stickies into a list. (R2F-04) |
| 127 | AI | Bring your own key / provider | EN settings.workspace.byok.* | **Present** | AI-06 ✓ (t-ai.js) |  |
| 128 | AI | Meeting recording with AI notes (desktop) | EN settings.meetings.*, recording.* | **Partial** | AI-07 ✓ (t-ai.js) | Transcribe an attached recording and write AI meeting notes + action items on a task (AI-07); no automatic meeting detection or system-audio capture. |
| 129 | Sharing & collaboration | Share a doc by public link | EN share-menu.ShareWithLink | **Present** | S2-01 ✓ (t-share2.js) | Share and publish → an unguessable link on the user's own Trellis Sync server; copy; unpublish (404); live updates (S2-01). |
| 130 | Sharing & collaboration | Read-only public share page (page or edgeless mode) | EN share-page.*, share-menu.ShareMode | **Present (fixed)** | S2-01 ✓ (t-share2.js) | The public page is read-only, script-free, strict CSP (S2-01). A whiteboard publishes as its page text only: no edgeless share mode. **Round-2 fix:** A whiteboard has Share on its toolbar; Edgeless mode publishes the board as a sanitised SVG picture (no scripts, data: images only, refused by the server otherwise) under the strict CSP, pannable by scrolling. (R2F-03) |
| 131 | Sharing & collaboration | Copy link to the doc / to a block | EN share-menu.copy, copy.block | **Present** | D2-05 ✓ (t-docs2.js) | Copy link to block gives an app address that opens the doc scrolled to the block in a fresh tab; Copy link to page in More (D2-05). |
| 132 | Sharing & collaboration | Export Markdown | EN Export | **Present** | SH-01 ✓ (t-share.js) |  |
| 133 | Sharing & collaboration | Export HTML | EN Export | **Present** | S2-02 ✓ (t-share2.js) | Export as standalone HTML (inline CSS, no scripts) opens on its own (S2-02). |
| 134 | Sharing & collaboration | Export PDF | EN Export | **Present** | SH-02 ✓ (t-share.js) |  |
| 135 | Sharing & collaboration | Export PNG | EN Export | **Present (fixed)** | SH-04 ✓ (t-share.js) | No PNG / image export of a doc (SH-04); whiteboards export PNG (row 62). **Round-2 fix:** More → Export as PNG: the page drawn at 2× as one PNG, images included. (R2F-09) |
| 136 | Sharing & collaboration | Export a workspace snapshot (zip) | EN Snapshot, enable-snapshot-import-export | **Present** | SH-05 ✓ (t-share.js) | Full backup ZIP (backup.json + files) of every workspace. |
| 137 | Sharing & collaboration | Print | EN export.print | **Present** | SH-03 ✓ (t-share.js) |  |
| 138 | Sharing & collaboration | Copy the doc as Markdown | EN export.copy-markdown | **Present** | S2-02 ✓ (t-share2.js) | More → Copy as Markdown (S2-02). |
| 139 | Sharing & collaboration | Import Markdown files | EN import.markdown-files | **Present** | SH-06 ✓ (t-share.js) |  |
| 140 | Sharing & collaboration | Import a Markdown ZIP with media files | EN import.markdown-with-media-files | **Present** | S2-03 ✓ (t-share2.js) | Images next to the Markdown files become images in the page (S2-03). |
| 141 | Sharing & collaboration | Import from Notion | EN import.notion | **Present** | SH-07 ✓ (t-share.js) | Takes Notion's "Markdown & CSV" export (pages, nesting, CSV databases as projects); AFFiNE takes the HTML export. |
| 142 | Sharing & collaboration | Import HTML files | EN import.html-files | **Present** | S2-03 ✓ (t-share2.js) | HTML files import into pages; scripts, handlers and styles dropped (S2-03). |
| 143 | Sharing & collaboration | Import an Obsidian vault (notes, images, wikilinks) | EN import.obsidian | **Present** | SH-09 ✓ (t-share.js), S2-04 ✓ (t-share2.js) | An Obsidian vault ZIP imports into ordinary pages: folders as parent pages, aliased wikilinks, ![[image]], tags as text (S2-04). |
| 144 | Sharing & collaboration | Import .docx | EN import.docx | **Present** | S2-03 ✓ (t-share2.js) | .docx import keeps headings, bold / italic / links, nested and numbered lists, tables and pictures (S2-03, auditor-built .docx). |
| 145 | Sharing & collaboration | Import a snapshot / workspace file | EN import.snapshot, dotaffinefile | **Present** | SH-05 ✓ (t-share.js) |  |
| 146 | Sharing & collaboration | Import Bear / OneNote | EN import.bear, onenote | **Missing** | GAP-IMPORT ✓ (t-share.js) |  |
| 147 | Sharing & collaboration | Real-time multi-user editing with live cursors | BS widgets/remote-selection; EN realtime | **Missing** | S2-08 ✓ (t-share2.js) | Sync is on demand; a second device on the same doc sees no typing within 8 s and there are no presence cursors (S2-08). |
| 148 | Sharing & collaboration | Invite members, roles and permissions | EN invitation, workspace members | **Missing** | S2-08 ✓ (t-share2.js) | No workspace members, invites or roles (S2-08). |
| 149 | Sharing & collaboration | Version history of a doc with restore | EN history.* | **Present** | S2-05 ✓ (t-share2.js) | Automatic versions, a diff of the newest, restore with confirmation kept as a new version (S2-05). |
| 150 | Sharing & collaboration | Comments on selected text (threads, resolve) | EN comment.*; BS inlines/comment | **Present** | S2-06 ✓ (t-share2.js), S2-07 ✓ (t-share2.js) | Select text → Comment; highlighted anchor; reply; resolve; syncs to another device (S2-06, S2-07). |
| 151 | Sharing & collaboration | Notifications for mentions / comments | EN notification.* | **Partial (improved)** | DOC-29 ✓ (t-doc.js), S2-06 ✓ (t-share2.js), S2-07 ✓ (t-share2.js) | A mention from another device raises a system notification (S2-07) and every comment emits a notify event (S2-06); no notification inbox, and docs have no @member mentions (DOC-29). **Round-2 fix:** Doc comments, replies and mentions arrive in the one Notifications inbox (the Plane inbox) and open the page at the comment. Kept per device, not synced. (R2F-08) |
| 152 | Apps & local-first | Works offline without an account (local-first) | K; README | **Present** | APP-01 ✓ (t-app.js) |  |
| 153 | Apps & local-first | Data stored locally and kept across reloads | K | **Present** | APP-01 ✓ (t-app.js) |  |
| 154 | Apps & local-first | Sync between devices | EN enableAffineCloudModal; K | **Present** | APP-02 ✓ (t-app.js) | Through the user's own Trellis Sync server (tested with two profiles). |
| 155 | Apps & local-first | Self-host the server | K (AFFiNE self-host) | **Present** | APP-02 ✓ (t-app.js) |  |
| 156 | Apps & local-first | Installable web app that works offline | K | **Present** | APP-03 ✓ (t-app.js) |  |
| 157 | Apps & local-first | Desktop apps (macOS / Windows / Linux) | EN appUpdater, menubar | **Native — not testable here** | — | Trellis desktop/ (Tauri) exists; not runnable here. |
| 158 | Apps & local-first | Mobile apps (iOS / Android) | EN mobile.* | **Native — not testable here** | — | Trellis mobile/ (Capacitor) exists; not runnable here. |
| 159 | Apps & local-first | Web clipper (save a web page into a doc) | EN import-clipper.* | **Partial** | APP-04 ✓ (t-app.js) | A bookmarklet opens a prefilled "add" dialog with title + link (a task), not the page content as a doc. |
| 160 | Apps & local-first | Local workspace stored as files / folder on disk (desktop) | EN DB_FILE_*, dotaffinefile | **Native — not testable here** | — | Trellis desktop keeps data in the app data folder and can sync through a chosen folder (desktop/src-tauri lib.rs); not runnable here. |
| 161 | Settings & appearance | Colour mode: light / dark / system | EN appearanceSettings.color | **Present** | SET-01 ✓ (t-set.js) |  |
| 162 | Settings & appearance | Font style: sans / serif / mono | EN appearanceSettings.fontStyle | **Present** | SET-02 ✓ (t-set.js) |  |
| 163 | Settings & appearance | Custom theme editor (edit theme variables) | EN customize-theme.* | **Present (fixed)** | SET-03 ✓ (t-set.js) | A theme file can be imported / exported; no in-app editor for the variables. **Round-2 fix:** Settings → Appearance → Customise theme: a colour picker per token for light and dark, live, with reset. (R2F-07) |
| 164 | Settings & appearance | Default width for new pages | EN default-page-width-layout | **Present (fixed)** | SET-06 ✓ (t-set.js) |  **Round-2 fix:** Settings → Editor: default width of new pages. (R2F-07) |
| 165 | Settings & appearance | Keyboard shortcuts reference | EN keyboardShortcuts.title | **Present** | SET-04 ✓ (t-set.js) | Trellis also lets you rebind them. |
| 166 | Settings & appearance | Display language | EN appearanceSettings.language | **Present** | SET-05 ✓ (t-set.js) |  |
| 167 | Settings & appearance | Editor defaults: code-block language, line numbers, wrap | EN default-code-block.* | **Present (fixed)** | SET-06 ✓ (t-set.js) |  **Round-2 fix:** Settings → Editor: default code language, line numbers, wrap and width of new pages. (R2F-07) |
| 168 | Settings & appearance | Sidebar: collapse, show linked (sub) docs in the tree | EN showLinkedDocInSidebar | **Present** | SET-07 ✓ (t-set.js) |  |
| 169 | Settings & appearance | Works at phone width and in dark mode (mobile web) | K | **Present** | APP-05 ✓ (t-app.js) |  |
| 170 | Pages & editor | Switch a linked doc between inline link, card view and embedded view from its toolbar | BS inlines/reference toolbar "Inline view / Card view / Embed view" | **Present (fixed)** | D2-06 ✓ (t-docs2.js) | Inline mentions, page cards and ![[…]] embeds all exist (DOC-14, DOC-15), but hovering a link offers no view switch: change by re-inserting (D2-06). **Round-2 fix:** Hovering a page mention offers Inline / Card / Embed, rewriting its token. (R2F-06) |
| 171 | Edgeless whiteboard | Quick-connect: arrows beside a selected shape add a connected next shape | K (blocksuite edgeless auto-complete) | **Present (fixed)** | CV-16 ✓ (t-canvas.js) | A selected shape shows resize and rotate handles only (CV-16). **Round-2 fix:** Quick-connect arrows: click adds a connected copy, drag draws a connector to the element released on. (R2F-05) |

## Changed vs round 1

57 rows changed status; 2 rows were added (170, 171). "Builder claim" is the status the builders wrote into the frozen copy's docs/benchmarks/FULL-AFFINE.md; 8 rows end up with a different status from the builders' claim (marked ≠).

| # | Feature | Round 1 | Round 2 | Builder claim | Reason / evidence |
|---|---|---|---|---|---|
| 2 | Headings H1–H6 (markdown # … ######, slash "Other headings") | Partial | **Present** | Present (fixed) | Round 2: H1–H6 by # … ######, slash "Heading 4–6" and Turn into (DOC-02). |
| 18 | Bookmark / link card with title, description and picture | Partial | **Present** | Partial (improved) ≠ | With the user's Trellis Sync server the card shows og:title, og:description and the og:image picture (https images only), fetched server-side (D2-03). Without a server it stays a plain address card. |
| 19 | YouTube embed (playable video in the doc) | Missing | **Present** | Present (fixed) | Slash "Embed" or pasting a YouTube address on an empty line makes a click-to-load, sandboxed youtube-nocookie player (D2-01). |
| 20 | Figma, GitHub, Loom and generic iframe embed cards | Missing | **Present** | Present (fixed) | Pasted Figma and Loom addresses become click-to-load players, GitHub links GitHub cards; generic frames only for an allow-list (D2-02). |
| 24 | Outgoing links listed for the doc | Partial | **Present** | Present (fixed) | Every page has a Links panel: links to pages and web addresses, and links from other pages (D2-04). |
| 41 | Switch the same doc between Page and Edgeless (whiteboard) mode | Missing | **Present** | Present (fixed) | Page / Edgeless switch in the page header, same doc; the board syncs to a second device through a real server (CV-01, CV-15). |
| 42 | Infinite canvas with zoom and pan (zoom in/out, to 100 %, fit, selection) | Missing | **Present** | Present (fixed) | Wheel pan, Ctrl+wheel zoom at the cursor, 100 %, zoom out, fit (Shift+1), 10 % floor (CV-02). |
| 43 | Navigator / frame list to jump around the canvas | Missing | **Present** | Present (fixed) | Frame navigator lists frames and centres the view on a click; a minimap too (CV-07). |
| 44 | Shapes (rectangle, ellipse, diamond, triangle, rounded) with fill, border, text | Missing | **Present** | Present (fixed) | Rectangle, rounded, ellipse, diamond, triangle; fill, border width and dash, centred text (CV-03). |
| 45 | Connectors with arrowheads, labels; straight / elbow / curve; attach to shapes | Missing | **Present** | Present (fixed) | Connectors attach to shapes and re-route when a shape moves; straight / elbow / curve; five arrowheads; labels (CV-04). |
| 46 | Freehand pen and highlighter | Missing | **Present** | Present (fixed) | Freehand pen and a wider, translucent highlighter (CV-05). |
| 47 | Mind map: insert, add child / sibling nodes, edit nodes on the canvas | Partial | **Present** | Present (fixed) | Mind map element: Tab child, Enter sibling, F2 edit, typed on the canvas (CV-12). |
| 48 | Mind map layouts (left / right / radial) and styles | Missing | **Present** | Present (fixed) | Right / left / balanced / radial layouts and several styles (CV-12). |
| 49 | Eraser | Missing | **Present** | Present (fixed) | The eraser removes the strokes it crosses, keeps shapes; one undo restores (CV-05). |
| 50 | Text element on the canvas | Missing | **Present** | Present (fixed) | T + click + type (CV-03). |
| 51 | Sticky notes on the canvas | Missing | **Present** | Present (fixed) | Sticky notes in eight colours (CV-03). |
| 52 | Images on the canvas | Missing | **Present** | Present (fixed) | Image tool → file picker; drawn from a page attachment; resizable (CV-06). |
| 53 | Frames (named areas that hold elements) | Missing | **Present** | Present (fixed) | Frames carry their contents when moved by the title; rename by double-click (CV-07). |
| 54 | Group / ungroup elements | Missing | **Present** | Present (fixed) | Ctrl+G / Ctrl+Shift+G; dragging one member moves the group (CV-08). |
| 55 | Align and distribute selected elements | Missing | **Present** | Present (fixed) | Align and distribute from the inspector (CV-08). |
| 56 | Snapping and alignment guides while moving | Missing | **Present** | Present (fixed) | Guides show and the moved shape snaps to the other shape's edge (CV-09). |
| 57 | Layer order (bring to front / send to back) | Missing | **Present** | Present (fixed) | Ctrl+] / Ctrl+[ and the element menu (CV-08). |
| 58 | Lock elements | Missing | **Present** | Present (fixed) | Ctrl+Shift+L: no move, no delete (CV-08). |
| 59 | Note blocks: doc content placed on the canvas | Missing | **Partial** | Partial (improved) | The page body shows as a note editable in place with the block editor (CV-11); a note cannot be split and notes do not set the Page-mode reading order. |
| 60 | Template library on the canvas | Missing | **Present** | Present (fixed) | Kanban, flowchart, mind map, retrospective templates; save a selection as your own template (CV-13). |
| 61 | Presentation mode from frames (arrow keys, Esc) | Missing | **Present** | Present (fixed) | Present frames in navigator order with ← / →, a counter, Esc to exit (CV-07). |
| 62 | Export the canvas or a selection as PNG / SVG / PDF | Missing | **Present** | Present (fixed) | Board / frame / selection as PNG, SVG (no scripts) and PDF, read back from the downloads (CV-14). |
| 63 | Multi-select (marquee), copy / paste / duplicate elements | Missing | **Present** | Present (fixed) | Marquee, Ctrl+C / Ctrl+V, Ctrl+D, Delete (CV-10). |
| 64 | Linked-doc cards and embeds on the canvas | Missing | **Partial** | Partial (improved) | Other docs as linked-doc cards or page notes (CV-11); no web embeds (video, Figma) on the canvas. |
| 65 | Insert a frame or group of the canvas into a page (surface reference) | Missing | **Partial** | Partial (improved) | Copy link to frame + paste gives a chip in the page that opens the board on the frame (CV-11); no live picture of the frame in the page. Bug: the slash item "Link to whiteboard frame" inserts nothing. |
| 66 | Hand / select tools with single-key tool shortcuts | Missing | **Present** | Present (fixed) | V H S C P E T N F M (and Shift+P) pick tools; the hand tool pans (CV-01). |
| 67 | Default style per tool and edgeless theme (light / dark per doc) | Missing | **Present** | Present (fixed) | The next shape reuses the last style; each board has its own light / dark theme (CV-03). |
| 68 | Edgeless docs list; create a new edgeless doc | Missing | **Present** | Present (fixed) | Whiteboards list, "New whiteboard", palette commands (CV-01). |
| 86 | Link property pointing at docs (database ↔ docs) | Partial | **Present** | Partial ≠ | An "Object" property on a database links a row to docs from a picker; the cell shows the doc and opens it (O2-08). |
| 89 | Folders ("Organize") holding docs, collections and tags | Partial | **Present** | Present (fixed) | Sidebar "Folders and collections": folders hold docs, collections and sub-folders; Move to folder… in the page menu (O2-01). Folders cannot hold tags (pages have no tags, row 92). |
| 96 | Journal day lists docs created / updated that day | Missing | **Partial** | Missing ≠ | The date page (route date-YYYY-MM-DD) lists docs created and edited that day (O2-07), but the journal page itself still lists only tasks (ORG-06) and does not link to the date page. |
| 101 | Doc properties: typed custom properties on any doc | Missing | **Present** | Missing ≠ | Add property under any page title: text, number, date, checkbox, select, multi-select, object, files, URL, created / modified (by); a shared library offers them to every doc (O2-05). |
| 109 | Select several docs in the list for bulk actions (delete, move) | Missing | **Present** | Present (fixed) | Checkboxes in All docs; bulk favourite, move to folder, export ZIP, move to Trash with confirmation (O2-04). |
| 116 | AI: free prompt / generate (outline, headings, article, brainstorm) from the editor | Partial | **Present** | Present (fixed) | Slash "Ask AI" now opens the page writer on document pages (AI-04). |
| 117 | AI chat panel about the current doc | Partial | **Present** | Present (fixed) | An AI chat panel opens beside the doc, scoped to it, and can insert answers (A2-01). |
| 121 | AI: generate a mind map from a selection | Missing | **Partial** | Present (fixed) ≠ | "Mind map (AI)" writes a Mermaid mindmap block (rendered, static) or an outline (A2-03); it does not create an editable mind map on a whiteboard. |
| 122 | AI: generate a presentation / slides | Missing | **Partial** | Present (fixed) ≠ | "Slides (AI)" writes a slides sub-page and exports a self-contained HTML deck (A2-04); no in-app presentation of the generated slides (AFFiNE creates frames you present). |
| 123 | AI: generate an image | Partial | **Present** | Present (fixed) | Generate image is offered in the document-page writer too (AI-06). |
| 124 | AI on images: explain, caption, filters / touch-up | Missing | **Partial** | Partial (improved) | "Describe image (AI)" sends the picture and inserts a caption (A2-02); no AI image filters / touch-up. |
| 125 | AI on code: explain, check errors | Missing | **Present** | Present (fixed) | "Explain code (AI)" and "Find errors (AI)" on code blocks (A2-02). |
| 129 | Share a doc by public link | Missing | **Present** | Present (fixed) | Share and publish → an unguessable link on the user's own Trellis Sync server; copy; unpublish (404); live updates (S2-01). |
| 130 | Read-only public share page (page or edgeless mode) | Missing | **Partial** | Present (fixed) ≠ | The public page is read-only, script-free, strict CSP (S2-01). A whiteboard publishes as its page text only: no edgeless share mode. |
| 131 | Copy link to the doc / to a block | Partial | **Present** | Present (fixed) | Copy link to block gives an app address that opens the doc scrolled to the block in a fresh tab; Copy link to page in More (D2-05). |
| 133 | Export HTML | Missing | **Present** | Present (fixed) | Export as standalone HTML (inline CSS, no scripts) opens on its own (S2-02). |
| 138 | Copy the doc as Markdown | Missing | **Present** | Present (fixed) | More → Copy as Markdown (S2-02). |
| 140 | Import a Markdown ZIP with media files | Partial | **Present** | Present (fixed) | Images next to the Markdown files become images in the page (S2-03). |
| 142 | Import HTML files | Missing | **Present** | Present (fixed) | HTML files import into pages; scripts, handlers and styles dropped (S2-03). |
| 143 | Import an Obsidian vault (notes, images, wikilinks) | Partial | **Present** | Present (fixed) | An Obsidian vault ZIP imports into ordinary pages: folders as parent pages, aliased wikilinks, ![[image]], tags as text (S2-04). |
| 144 | Import .docx | Missing | **Present** | Present (fixed) | .docx import keeps headings, bold / italic / links, nested and numbered lists, tables and pictures (S2-03, auditor-built .docx). |
| 149 | Version history of a doc with restore | Missing | **Present** | Present (fixed) | Automatic versions, a diff of the newest, restore with confirmation kept as a new version (S2-05). |
| 150 | Comments on selected text (threads, resolve) | Missing | **Present** | Present (fixed) | Select text → Comment; highlighted anchor; reply; resolve; syncs to another device (S2-06, S2-07). |
| 151 | Notifications for mentions / comments | Missing | **Partial** | Partial (improved) | A mention from another device raises a system notification (S2-07) and every comment emits a notify event (S2-06); no notification inbox, and docs have no @member mentions (DOC-29). |

Rows whose status did not change but where the builders claimed more:

- **91** Collections: rule-based groups of docs plus docs added by hand: builder claim "Present (fixed)", audited **Partial**. Collections with docs added by hand (O2-02) and rule-based saved searches (ORG-09) are two separate things: one collection cannot mix filter rules with hand-picked docs as AFFiNE's does.

Added rows:

- **170** (Pages & editor) Switch a linked doc between inline link, card view and embedded view from its toolbar — BS inlines/reference toolbar "Inline view / Card view / Embed view" — **Partial**.
- **171** (Edgeless whiteboard) Quick-connect: arrows beside a selected shape add a connected next shape — K (blocksuite edgeless auto-complete) — **Missing**.

## Bugs found

| # | Bug | Where / evidence | Size |
|---|---|---|---|
| B1 | **Slash "Link to whiteboard frame" inserts nothing.** The dialog lists the boards' frames, but clicking one closes it and the page is unchanged (body stays as before). The handler restores a selection range saved when the slash item ran and calls `execCommand("insertText")`; with the modal just closed the text never lands. The working path is frame → element menu → "Copy link to element" → Ctrl+V. | CV-11 (t-canvas.js); js/edgeless-notes.js `edg-slash-pick` | S |
| B2 | **A pasted whiteboard link stays raw text until the page is reopened.** Ctrl+V of `[[edgeless:…|Frame 1]]` writes the token, but the chip only renders after leaving and reopening the page. | CV-11 | S |

Not bugs, for the record: "Copy as Markdown" includes the title as a leading `# Title` (intended); the AI chat's context menu offers collections only when one exists.

Round-1 bugs re-checked: slash "Ask AI" on pages (fixed, AI-04), image generation on pages (fixed, AI-06), Markdown ZIP images (fixed, S2-03), "Copy link to block" giving only `#^id` (fixed: an app address `?docblock=<id>#page-<id>` that opens the doc scrolled to the block, D2-05), H4–H6 (fixed, DOC-02).

## Prioritised gap list (clean-room specs)

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Each spec describes the reference behaviour only.

| Prio | Gap (rows) | Size | Reference behaviour to build |
|---|---|---|---|
| 1 | **Fix B1–B2** (65) | S | Insert the frame link at the caret position recorded when the slash menu opened (re-focus the editor after the modal closes, then insert); render whiteboard chips as soon as a link is pasted. |
| 2 | **Tags on docs** (92, 98, 89) | M | Workspace-wide tags with a name and colour, set from a "Tags" row in the page properties panel (type to pick or create). A tag page lists every doc with the tag; the sidebar lists tags; folders can hold tags; All docs gets a "Tags" filter and "group by tag". Tags sync per item like other set fields. |
| 3 | **Live frame in a page (surface reference)** (65) | M | Slash "Frame: …" / "Group: …" inserts a block that draws the chosen frame or group of a board as a live, read-only picture (reuse the board's SVG renderer, clipped to the frame box), with the frame title as caption; it re-renders when the board changes; click opens the board focused on the frame. |
| 4 | **Share a whiteboard** (130) | M | Today a board in Edgeless mode has no More / Share entry at all, and publishing the same doc from Page mode shows only its page text (S2-01). The share dialog gets "Page / Edgeless" mode. Edgeless mode publishes the board as a sanitised static SVG (the existing export path: no scripts, data: images only) on the same read-only page, pannable with CSS overflow; the public page keeps the strict CSP. |
| 5 | **AI → whiteboard** (121, 122, 126) | M | "Mind map (AI)" gets a third choice "On a whiteboard": the outline answer becomes a mind-map element (the board already turns a pasted bulleted list into one). "Slides (AI)" can create one frame per slide (title text + bullets as a text / note element) on a new board, so the existing presentation mode plays it. On the board, a selection menu "Ask AI" with: summarise selected notes, expand a mind-map node into children, turn stickies into a list. |
| 6 | **Notes on the board** (59, 64, 171) | M | A note can be split at a block boundary into two notes; notes carry an order (shown as numbers in a "Page order" toggle) that defines the Page-mode reading flow. Web embeds (YouTube, Figma, Loom — the page's click-to-load providers) can be dropped on the canvas as cards. Quick-connect: four small arrows around a selected shape; clicking one adds a copy of the shape in that direction, connected by an arrow; dragging one draws a connector to the shape released on. |
| 7 | **Editable synced doc and peek view** (22, 40, 170) | M | The embedded-doc block (`![[Page]]`) gets an Edit toggle: the source page's editor mounts inside the block and writes to the source. Ctrl/Cmd-click (or "Open in peek") on any linked doc opens it in a centred overlay editor with Open, Open in new tab and Close. Hovering a linked doc shows a small toolbar to switch between inline link, card and embed, rewriting the token. |
| 8 | **Collections with rules + saved views** (91, 98) | S–M | A collection holds filter rules (created / updated in a range, tag, favourite, property values) *and* a list of hand-picked and excluded docs; members = rule matches ∪ included − excluded. "Save as view" on All docs stores the current filters, grouping, sort and display as a named view in the sidebar. |
| 9 | **Doc info, journal activity, editor defaults** (102, 96, 9, 167, 164, 163) | S each | An "Info" section under the properties: created, updated, created by, word count, backlink and outgoing counts, without adding properties. The journal page lists "Created today" and "Updated today" docs (or links to the date page). Code blocks get line-number and wrap toggles; Settings → Editor sets the default code language, line numbers, wrap and the default width for new pages. Settings → Appearance → "Customise theme": colour pickers for the theme tokens (light and dark), live preview, reset. |
| 10 | **Notification inbox** (151) | M | A bell in the sidebar with a list of notifications built from the existing `trellis:notify` events (mentions, replies, comments on my docs) with read / unread, "mark all read", and click to open the doc at the comment. Kept per device and synced as a small record per notification. |
| 11 | **Turn a list into a database** (85) | S–M | Block menu on selected to-do / list blocks → "Turn into database": a new database (project) with one row per item (title, done), embedded where the list was as a linked view. |
| 12 | **Doc as PNG** (135) | S–M | More → Export → PNG: render the page (title + blocks) to a canvas at 2× and download one long PNG, images included. |
| 13 | **AI context and image tools** (118, 124) | S / M | Page chat context picker adds "Attachments of this page" and uploaded files (text extracted from PDF / text files), and "Whole workspace" (search-ranked). Image block AI: "Remove background", "Upscale", "Sketch / cartoon style" through an image-capable own endpoint, inserting the result as a new image. |
| 14 | **Real-time collaboration and members** (147, 148, 31) | L | While two devices have the same doc open on the sync server, push block changes over a WebSocket and merge them live (the block CRDT exists), with presence: cursors and selections in the editor and on the board, labelled with the device / person name. Workspace members with roles (owner / editor / reader) and invite links on the self-hosted server; @mention members in docs and comments. |
| 15 | **Importers and capture** (146, 159, 128) | M / L | Bear `.bear2bk` (TextBundle Markdown + assets) and OneNote (HTML export) importers using the existing HTML / Markdown paths. A web clipper (bookmarklet or extension) that sends the readable page content as Markdown to a new doc. Meeting recording stays native (desktop: system + mic capture with consent, then the existing transcription and AI notes). |

## Round-2 fixes (after this audit)

Rows changed by the round-2 fix wave (tests: app/test/r2-bugs.smoke.js R2B-xx, r2-anytype.smoke.js R2A-xx, r2-affine.smoke.js R2F-xx, r2-plane.smoke.js R2P-xx, server/test/prsync.test.js PRS-xx). Statuses are the builders' claims until re-audited.

| Row | Now | Tests | What changed |
|---|---|---|---|
| 9 | Present (fixed) | R2F-07 | Code blocks: line-number and wrap toggles. |
| 22 | Present (fixed) | R2F-06 | A whole-page embed has Edit: the source editor mounts in the block and writes to the source. |
| 40 | Present (fixed) | R2F-06 | Ctrl/Cmd-click (or Peek) opens a linked doc in a centred overlay editor with Open, Open in new tab, Close. |
| 59 | Partial (improved) | R2F-05 | Split note (own-text notes, at a block boundary) and a page order with numbers, reordering and "add the notes to the page in this order". Notes that show a page cannot be split. |
| 64 | Present (fixed) | R2F-05 | Web embeds on the canvas with the docs wave's allow-list: load only after a click, in the same sandbox. |
| 65 | Present (fixed) | R2B-08, R2B-09, R2F-02 | Slash "Link to whiteboard frame" inserts (B1) and a pasted link becomes a chip at once (B2); slash "Frame picture" puts a live, read-only picture of the frame in the page that redraws with the board and opens it at the frame. |
| 85 | Present (fixed) | R2F-10 | Selected list blocks → "Turn into database": a project with one row per item (done kept), shown in place as a linked view. |
| 89 | Present (fixed) | R2F-01 | Folders can hold tags. |
| 91 | Present (fixed) | R2F-01 | Collections mix rules (tag, favourite, edited / created within) with hand-picked docs; a removed rule match stays out. |
| 92 | Present (fixed) | R2F-01 | Tags on docs: a Tags row under the title (pick or create), tag pages, sidebar list, tag colours, rename. |
| 96 | Present (fixed) | R2F-07 | The journal page lists docs created and updated that day, with a link to the date page. |
| 98 | Present (fixed) | R2F-01 | All docs: Tag filter, group by tag and named saved views (also in the sidebar). |
| 102 | Present (fixed) | R2F-07 | Info under the title: created, updated, created by, words, backlinks and outgoing links. |
| 121 | Present (fixed) | R2F-04 | Mind map (AI) → "On a whiteboard" builds a mind-map element on a new board. |
| 122 | Present (fixed) | R2F-04 | "Slides on a whiteboard (AI)": one frame per slide, so presentation mode plays it. |
| 126 | Present (fixed) | R2F-04 | AI on the canvas: summarise selected text into a sticky, expand a mind-map node, turn stickies into a list. |
| 130 | Present (fixed) | R2F-03 | A whiteboard has Share on its toolbar; Edgeless mode publishes the board as a sanitised SVG picture (no scripts, data: images only, refused by the server otherwise) under the strict CSP, pannable by scrolling. |
| 135 | Present (fixed) | R2F-09 | More → Export as PNG: the page drawn at 2× as one PNG, images included. |
| 151 | Partial (improved) | R2F-08 | Doc comments, replies and mentions arrive in the one Notifications inbox (the Plane inbox) and open the page at the comment. Kept per device, not synced. |
| 163 | Present (fixed) | R2F-07 | Settings → Appearance → Customise theme: a colour picker per token for light and dark, live, with reset. |
| 164 | Present (fixed) | R2F-07 | Settings → Editor: default width of new pages. |
| 167 | Present (fixed) | R2F-07 | Settings → Editor: default code language, line numbers, wrap and width of new pages. |
| 170 | Present (fixed) | R2F-06 | Hovering a page mention offers Inline / Card / Embed, rewriting its token. |
| 171 | Present (fixed) | R2F-05 | Quick-connect arrows: click adds a connected copy, drag draws a connector to the element released on. |
