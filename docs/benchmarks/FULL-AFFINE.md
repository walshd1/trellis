# Full benchmark: Trellis vs AFFiNE (round 3, independent re-audit)

- **Tool:** AFFiNE (affine.pro, github.com/toeverything/AFFiNE): open-source, local-first docs + edgeless whiteboard + databases + AI + workspace collaboration. Behaviour only; no code copied.
- **Source basis:** docs + code, unchanged from rounds 1–2 (AFFiNE repository at `a2dbbec`: shipped en.json UI strings, the blocksuite tree, the AI action configs; affine.pro blog posts; auditor knowledge). One row was added from the same sources (172, per-doc collaborators: `com.affine.share-menu.member-management.*`), because Trellis now has members.
- **Date:** 2026-11-21 · **Trellis commit:** `8069f81`, a frozen copy in `fullbench/affine/r3/trellis/` (node_modules symlinked to the main checkout; `node scripts/build-web.js pwa` run in the copy for APP-03). Nothing in /home/user/trellis was written.
- **Previous report:** round 2 (`fullbench/affine/r2/FULL-AFFINE.md`, commit `e0a786f`, 171 rows, 81.0% strict / 86.9% incl. partial). Its checklist, harness and tests were reused.
- **Builder claims:** the copy's `docs/benchmarks/FULL-AFFINE.md` has a "Round-2 fixes" appendix that marks 24 rows "Present (fixed)" or "Partial (improved)" and cites the builders' own smoke tests (R2F-xx, R2B-xx). Shared spaces (Settings → Sync → Shared spaces, Labs) were announced separately. None of this was taken on trust:
  - every row was re-tested;
  - every round-2 test that asserted an absence was removed or narrowed, and a behaviour test written in its place: DOC-28, D2-06, O2-06, ORG-06, SET-06, DB-08, CV-16, SH-04 and S2-08 were removed, and CV-11, DOC-15, ORG-09, ORG-10, A2-03, S2-01 and O2-03 were narrowed;
  - the new tests drive the UI, not the builders' helper calls. Examples: the real Tags field, the sidebar + buttons, the Esc / Shift+↓ block selection, the hover toolbar, the colour inputs, the element menus and right-click menu on the board, the quick-connect buttons dragged with the mouse, and the shared-space dialogs.
- **How the tests run:**
  - Playwright Chromium, en-US, 1280×860 (phone width 400×860 light and dark in APP-05). Real mouse and keyboard throughout. Any page error fails a test.
  - Local mode loads `file://…/r3/trellis/app/index.html` with every network host blocked except the pinned CDN files, which are served from node_modules. The clock is pinned to 2026-11-16 10:00, except in server tests.
  - **Real servers:** `server/src/server.js` from the copy, started per test on a free port with its own data folder, serving the app (`srv.js`). Used for:
    - sync (APP-02, CV-15);
    - publishing a page (S2-01) and a whiteboard in Edgeless mode, with a stranger's browser reading the public page (R3-S01);
    - comment mentions reaching the other device's notification inbox (S2-07, R3-S02);
    - live typing and concurrent edits between two devices (R3-S03);
    - link cards (D2-03).
  - **Shared spaces (rows 147, 148, 31, 172):** the server ran with `TRELLIS_SYNC_SPACES=1`, and three people used three browser contexts, each with its own storage.
    - **Ada** had the server token. She created the space from Settings → Sync → Shared spaces and made invite links in the members dialog.
    - **Bo and Cy** had no token. Each opened only the copied invite link, saw the join preview and joined.
    - Pages were made in the space workspace, picked in the sidebar.
    - The tests covered roles (viewer, commenter), approve-mode joining, removal and the audit log (SP-01…03).
  - **Files read back:** the PNG page export (size, magic bytes, red pixels of the embedded picture), the public board's SVG picture, and the round-2 exports and imports.
  - **AI:** the host model is mocked with `window.claude.use('sample')`. Every prompt is recorded, and answers are routed by the prompt text.
- **Tests:** 139 tests, 139 pass.
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` loads every `t-*.js` and writes `results.json` (test id → pass/fail, message, rows).
  - **Report:** `node gen.js` builds every table below. It asserts that each Present row has at least one test and that all of that row's tests passed.
  - **Files:**
    - harness: `lib.js`, `helpers.js`, `srv.js`;
    - round-1 and round-2 suites: `t-doc.js`, `t-db.js`, `t-org.js`, `t-ai.js`, `t-share.js`, `t-app.js`, `t-set.js`, `t-canvas.js`, `t-docs2.js`, `t-share2.js`, `t-org2.js`, `t-ai2.js`, with the absence tests removed or narrowed;
    - new suites: `t-r3docs.js` (R3-D01…09), `t-r3org.js` (R3-O01…04), `t-r3canvas.js` (R3-C01…05, R3-A01…02), `t-r3share.js` (R3-S01…03), `t-r3spaces.js` (SP-01…03);
    - `rows.js` (round 3), `r2-rows.js`, `r2-results.json`, `base-results.json` (the unchanged round-2 suite run against this commit first), `fixtures/`, `out/`.
- **Mapping:** as in rounds 1–2, plus AFFiNE workspace members → Trellis shared spaces. A shared space is a workspace of its own that syncs through the owner's Trellis Sync server, with per-space roles: owner, admin, editor, commenter and viewer.

## Round 1 / 2 / 3 scores

| | Round 1 (`0f54323`, 169 rows) | Round 2 (`e0a786f`, 171 rows) | Round 3 (`8069f81`, 172 rows) |
|---|---|---|---|
| Present | 88 | 136 | 157 |
| Partial | 22 | 20 | 8 |
| Missing | 55 | 11 | 3 |
| Different by design | 1 | 1 | 1 |
| N/A (web) | 0 | 0 | 0 |
| Native — not testable here | 3 | 3 | 3 |
| Denominator (all − N/A − Native) | 166 | 168 | 169 |
| **Coverage** | 88 ÷ 166 = **53.0%** | 136 ÷ 168 = **81.0%** | 157 ÷ 169 = **92.9%** |
| **Coverage incl. partial** | **59.6%** | **86.9%** | **95.3%** |
| Without the edgeless rows (strict / incl. partial) | 63.8% / 71.4% | 79.9% / 86.0% | 92.1% / 94.6% |

## Score (round 3)

| Status | Count |
|---|---|
| Present | 157 |
| Partial | 8 |
| Missing | 3 |
| Different by design | 1 |
| N/A (web) | 0 |
| Native — not testable here | 3 |
| **Total rows** | **172** |
| **Coverage** = Present ÷ (all − N/A − Native) | 157 ÷ 169 = **92.9%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (157 + 0.5 × 8) ÷ 169 = **95.3%** |

Without the 29 edgeless-whiteboard rows: **92.1%** strict, **94.6%** incl. partial.

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial | Round 2 (strict / partial) | Round 1 (strict / partial) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Pages & editor | 41 | 39 | 1 | 1 | 0 | 0 | 0 | 95.1% | 96.3% | 87.8% / 91.5% | 77.5% / 83.8% |
| Edgeless whiteboard | 29 | 28 | 1 | 0 | 0 | 0 | 0 | 96.6% | 98.3% | 86.2% / 91.4% | 0.0% / 1.8% |
| Databases | 18 | 18 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 94.4% / 94.4% | 88.9% / 91.7% |
| Organisation | 24 | 23 | 0 | 0 | 1 | 0 | 0 | 95.8% | 95.8% | 75.0% / 85.4% | 62.5% / 72.9% |
| AI | 18 | 14 | 4 | 0 | 0 | 0 | 0 | 77.8% | 88.9% | 66.7% / 80.6% | 44.4% / 58.3% |
| Sharing & collaboration | 24 | 21 | 1 | 2 | 0 | 0 | 0 | 87.5% | 89.6% | 73.9% / 78.3% | 30.4% / 37.0% |
| Apps & local-first | 9 | 5 | 1 | 0 | 0 | 0 | 3 | 83.3% | 91.7% | 83.3% / 91.7% | 83.3% / 91.7% |
| Settings & appearance | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 66.7% / 72.2% | 66.7% / 72.2% |

## Full table

Test outcome: ✓ = passed. Tests named GAP-* and SP-03 (and the absence checks noted in the gap column) pass when they confirm that a feature is absent; they are evidence for Missing / Partial rows. Every Present row's tests passed.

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
| 9 | Pages & editor | Code block extras: line numbers, wrap toggle (and HTML preview) per block | EN default-code-block.line-numbers/wrap, code-block-html-preview | **Present** | R3-D04 ✓ (t-r3docs.js) | Round 3: the code bar has line-number (#) and wrap toggles; numbers are not saved into the code (R3-D04). |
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
| 22 | Pages & editor | Synced / embedded doc block: another doc shown live inside this one | BS blocks/embed-doc; EN enable-synced-doc-block | **Present** | DOC-15 ✓ (t-doc.js), R3-D02 ✓ (t-r3docs.js) | Round 3: a whole-page embed has Edit: the source editor mounts in the block and typing writes the source page; Done returns to the live view (R3-D02). Bug B4: Ctrl+End inside the embedded editor jumps to the host page and the typing lands there. |
| 23 | Pages & editor | Backlinks: docs that link here | EN page-properties.backlinks | **Present** | DOC-14 ✓ (t-doc.js) |  |
| 24 | Pages & editor | Outgoing links listed for the doc | EN page-properties.outgoing-links | **Present** | D2-04 ✓ (t-docs2.js) | Every page has a Links panel: links to pages and web addresses, and links from other pages (D2-04). |
| 25 | Pages & editor | New doc / sub-doc from inside a doc (slash "New Doc") | BS slash "New Doc" | **Present** | DOC-16 ✓ (t-doc.js) |  |
| 26 | Pages & editor | Outline / table of contents of the doc, click to jump | EN header.menu.toc | **Present** | DOC-17 ✓ (t-doc.js) |  |
| 27 | Pages & editor | Focus on writing: hide the sidebar | EN expandOrCollapseSidebar; K | **Present** | DOC-18 ✓ (t-doc.js) |  |
| 28 | Pages & editor | Drag handle to move blocks; + to add | BS widgets/drag-handle | **Present** | DOC-19 ✓ (t-doc.js) |  |
| 29 | Pages & editor | Block actions: duplicate, delete, copy link, turn into | BS slash "Duplicate/Delete/Copy" | **Present** | DOC-19 ✓ (t-doc.js) |  |
| 30 | Pages & editor | Inline dates (Today / Tomorrow / Yesterday / Now) | BS slash "Today/Tomorrow/Yesterday/Now" | **Present** | DOC-20 ✓ (t-doc.js) |  |
| 31 | Pages & editor | @ mention a workspace member in a doc | BS inlines/mention | **Missing** | DOC-29 ✓ (t-doc.js), SP-01 ✓ (t-r3spaces.js) | Shared spaces now have members, but @ in a space page offers no members ("No matches", SP-01); only dates and reminders (DOC-29). Comments can @mention names from the People list (R3-S02). |
| 32 | Pages & editor | Undo / redo | EN keyboardShortcuts.undo/redo | **Present** | DOC-21 ✓ (t-doc.js) |  |
| 33 | Pages & editor | Find in the doc | K | **Present** | DOC-21 ✓ (t-doc.js) |  |
| 34 | Pages & editor | Paste Markdown / HTML keeping structure | K | **Present** | DOC-22 ✓ (t-doc.js) |  |
| 35 | Pages & editor | Page width: standard / full width per doc | EN current-page-width-layout | **Present** | DOC-23 ✓ (t-doc.js) |  |
| 36 | Pages & editor | Text alignment left / centre / right | EN keyboardShortcuts.alignCenter | **Present** | DOC-24 ✓ (t-doc.js) |  |
| 37 | Pages & editor | Doc icon (emoji) | EN page-properties.icons | **Present** | DOC-25 ✓ (t-doc.js) |  |
| 38 | Pages & editor | PDF viewer and audio blocks | BS slash "PDF"; EN enable-audio-block | **Present** | DOC-26 ✓ (t-doc.js) |  |
| 39 | Pages & editor | Footnotes | BS inlines/footnote | **Present** | DOC-27 ✓ (t-doc.js) |  |
| 40 | Pages & editor | Peek view: open a linked doc in a centre overlay (editable) without leaving | EN peek-view-controls.* | **Present** | DOC-31 ✓ (t-doc.js), R3-D01 ✓ (t-r3docs.js) | Round 3: Ctrl+click (or Peek on the hover toolbar) opens the linked doc in a centred overlay editor with Open, Open in new tab, Close; edits write the doc; Esc closes (R3-D01). |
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
| 59 | Edgeless whiteboard | Note blocks: doc content placed on the canvas | BS blocks/note, gfx/note; EN edgeless.note.* | **Partial** | CV-11 ✓ (t-canvas.js), R3-C02 ✓ (t-r3canvas.js) | Round 3: own notes can be split at a block boundary and numbered in a page order (R3-C02). Still partial: the page note (the doc body) cannot be split, and own notes never appear in Page mode; "Add the notes to the page in page order" appends a one-off copy instead of making the order the Page-mode reading flow. |
| 60 | Edgeless whiteboard | Template library on the canvas | BS gfx/template | **Present** | CV-13 ✓ (t-canvas.js) | Kanban, flowchart, mind map, retrospective templates; save a selection as your own template (CV-13). |
| 61 | Edgeless whiteboard | Presentation mode from frames (arrow keys, Esc) | EN cmdk presentation-start; BLOG 0.8 / 0.10 | **Present** | CV-07 ✓ (t-canvas.js) | Present frames in navigator order with ← / →, a counter, Esc to exit (CV-07). |
| 62 | Edgeless whiteboard | Export the canvas or a selection as PNG / SVG / PDF | K | **Present** | CV-14 ✓ (t-canvas.js) | Board / frame / selection as PNG, SVG (no scripts) and PDF, read back from the downloads (CV-14). |
| 63 | Edgeless whiteboard | Multi-select (marquee), copy / paste / duplicate elements | BS edgeless-dragging-area, edgeless-selected-rect | **Present** | CV-10 ✓ (t-canvas.js) | Marquee, Ctrl+C / Ctrl+V, Ctrl+D, Delete (CV-10). |
| 64 | Edgeless whiteboard | Linked-doc cards and embeds on the canvas | BS embed blocks in edgeless | **Present** | CV-11 ✓ (t-canvas.js), R3-C03 ✓ (t-r3canvas.js) | Round 3: web embeds on the canvas (toolbar or Ctrl+V of an allow-listed address), click-to-load, sandboxed youtube-nocookie player; off-list addresses refused; saved with the board (R3-C03); linked-doc cards (CV-11). |
| 65 | Edgeless whiteboard | Insert a frame or group of the canvas into a page (surface reference) | BS blocks/surface-ref; slash "Frame: / Group:"; BLOG 0.10 | **Present** | R3-C01 ✓ (t-r3canvas.js) | Round 3: B1 and B2 fixed (slash "Link to whiteboard frame" inserts; a pasted link is a chip at once). Slash "Frame picture" shows a live, script-free picture of the frame that redraws when the board changes and opens the board at the frame (R3-C01). |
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
| 85 | Databases | Turn a to-do / list selection into a database ("Group as database") | EN keyboardShortcuts.groupDatabase | **Present** | R3-D09 ✓ (t-r3docs.js) | Round 3: Esc + Shift+↓ selects the list blocks; the block bar's "Turn into database" makes a database with one row per item (done kept) shown in place as a linked view (R3-D09). |
| 86 | Databases | Link property pointing at docs (database ↔ docs) | EN page-properties.property.link.tooltips | **Present** | O2-08 ✓ (t-org2.js) | An "Object" property on a database links a row to docs from a picker; the cell shows the doc and opens it (O2-08). |
| 87 | Organisation | Several workspaces: create and switch | EN workspace*, cmdk new-workspace | **Present** | ORG-01 ✓ (t-org.js) |  |
| 88 | Organisation | Sidebar doc tree: nested docs, move / reorder | EN showLinkedDocInSidebar, explorer | **Present** | ORG-02 ✓ (t-org.js) |  |
| 89 | Organisation | Folders ("Organize") holding docs, collections and tags | EN rootAppSidebar, explorer | **Present** | ORG-02 ✓ (t-org.js), O2-01 ✓ (t-org2.js), R3-O03 ✓ (t-r3org.js) | Folders hold docs, collections, sub-folders (O2-01) and, since round 3, tags: the tag shows inside the folder in the sidebar and opens the tag page (R3-O03). |
| 90 | Organisation | Favourites | EN cmdk add-to-favourites | **Present** | ORG-03 ✓ (t-org.js) |  |
| 91 | Organisation | Collections: rule-based groups of docs plus docs added by hand | EN editCollection.*, collection.* | **Present** | ORG-09 ✓ (t-org.js), O2-02 ✓ (t-org2.js), R3-O04 ✓ (t-r3org.js) | Round 3: a collection mixes rules (tag, edited / created within, favourite) with docs added by hand; a removed rule match stays out; later matches join; the All-docs collection filter agrees (R3-O04). |
| 92 | Organisation | Tags on docs: add, colour, tag pages listing docs | EN tags.*, page-properties.property.tags | **Present** | ORG-10 ✓ (t-org.js), R3-O01 ✓ (t-r3org.js) | Round 3: a Tags row under every page title (type to create, pick existing), chips, remove, sidebar tag list, tag page with colour and rename across docs (R3-O01). |
| 93 | Organisation | Trash: restore or delete permanently | EN trashOperation.* | **Present** | ORG-04 ✓ (t-org.js) |  |
| 94 | Organisation | Today's journal (daily note) with one shortcut | EN journal.*, appendDailyNote | **Present** | ORG-05 ✓ (t-org.js) |  |
| 95 | Organisation | Journal calendar: pick a day, previous / next day | EN journal.placeholder | **Present** | ORG-05 ✓ (t-org.js) |  |
| 96 | Organisation | Journal day lists docs created / updated that day | EN journal.created-today / updated-today | **Present** | O2-07 ✓ (t-org2.js), R3-D07 ✓ (t-r3docs.js) | Round 3: today's journal lists docs created and updated that day and links to the date page (R3-D07, O2-07). |
| 97 | Organisation | All-docs list | EN all-docs.* | **Present** | ORG-07 ✓ (t-org.js), O2-03 ✓ (t-org2.js) |  |
| 98 | Organisation | All-docs filters (created / updated, tags, favourited), display options, grouping, saved views | EN filter.*, filter.save-view | **Present** | O2-03 ✓ (t-org2.js), R3-O02 ✓ (t-r3org.js) | Round 3: All docs adds a Tag filter, Group by tag and named saved views (sidebar, kept after reload, deletable) on top of the round-2 filters (R3-O02, O2-03). |
| 99 | Organisation | Quick search (Cmd/Ctrl+K): docs, commands, create | EN cmdk.*, quicksearch | **Present** | ORG-08 ✓ (t-org.js) |  |
| 100 | Organisation | Full-text search with highlighted snippets | K | **Present** | ORG-08 ✓ (t-org.js) |  |
| 101 | Organisation | Doc properties: typed custom properties on any doc | EN page-properties.* | **Present** | O2-05 ✓ (t-org2.js) | Add property under any page title: text, number, date, checkbox, select, multi-select, object, files, URL, created / modified (by); a shared library offers them to every doc (O2-05). |
| 102 | Organisation | Doc info: created, updated, created by, backlinks / outgoing counts | EN page-properties.page-info | **Present** | ORG-12 ✓ (t-org.js), O2-05 ✓ (t-org2.js), R3-D06 ✓ (t-r3docs.js) | Round 3: Info under the title shows created, updated, created by, words, linked-from and links-to counts without adding properties (R3-D06). |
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
| 121 | AI | AI: generate a mind map from a selection | AI "Brainstorm ideas with mind map" | **Present** | A2-03 ✓ (t-ai2.js), R3-A01 ✓ (t-r3canvas.js) | Round 3: Mind map (AI) → "On a whiteboard" builds an editable mind-map element (nesting kept) on a new board (R3-A01); Mermaid and outline forms remain (A2-03). |
| 122 | AI | AI: generate a presentation / slides | AI "Generate presentation"; BLOG 0.10 | **Present** | A2-04 ✓ (t-ai2.js), R3-A02 ✓ (t-r3canvas.js) | Round 3: "Slides on a whiteboard (AI)" makes one frame per slide, and presentation mode plays them (R3-A02); the HTML deck export remains (A2-04). |
| 123 | AI | AI: generate an image | AI "Generate an image" | **Present** | AI-06 ✓ (t-ai.js) | Generate image is offered in the document-page writer too (AI-06). |
| 124 | AI | AI on images: explain, caption, filters / touch-up | AI "Explain this image", "Generate a caption", "AI image filter" | **Partial** | A2-02 ✓ (t-ai2.js) | "Describe image (AI)" sends the picture and inserts a caption (A2-02); no AI image filters / touch-up. |
| 125 | AI | AI on code: explain, check errors | AI "Explain this code", "Check code error" | **Present** | A2-02 ✓ (t-ai2.js) | "Explain code (AI)" and "Find errors (AI)" on code blocks (A2-02). |
| 126 | AI | AI on the canvas (make it real, expand mind-map node, edgeless actions) | AI edgeless actions-config | **Partial** | R3-C05 ✓ (t-r3canvas.js) | Round 3: the element menu has "Ask AI: summarise" (answer on a sticky), "Ask AI: expand this idea" for mind maps and "Turn stickies into a list" (R3-C05). Missing from AFFiNE's edgeless AI: Make it real (sketch → web page), image generation and brainstorm-to-board from the canvas. |
| 127 | AI | Bring your own key / provider | EN settings.workspace.byok.* | **Present** | AI-06 ✓ (t-ai.js) |  |
| 128 | AI | Meeting recording with AI notes (desktop) | EN settings.meetings.*, recording.* | **Partial** | AI-07 ✓ (t-ai.js) | Transcribe an attached recording and write AI meeting notes + action items on a task (AI-07); no automatic meeting detection or system-audio capture. |
| 129 | Sharing & collaboration | Share a doc by public link | EN share-menu.ShareWithLink | **Present** | S2-01 ✓ (t-share2.js) | Share and publish → an unguessable link on the user's own Trellis Sync server; copy; unpublish (404); live updates (S2-01). |
| 130 | Sharing & collaboration | Read-only public share page (page or edgeless mode) | EN share-page.*, share-menu.ShareMode | **Present** | R3-S01 ✓ (t-r3share.js), S2-01 ✓ (t-share2.js) | Round 3: the whiteboard toolbar has Share; Edgeless mode publishes the board as a sanitised SVG picture under the strict CSP (R3-S01). Gap: a published board does not follow later edits until "Update now" (published pages do, S2-01). |
| 131 | Sharing & collaboration | Copy link to the doc / to a block | EN share-menu.copy, copy.block | **Present** | D2-05 ✓ (t-docs2.js) | Copy link to block gives an app address that opens the doc scrolled to the block in a fresh tab; Copy link to page in More (D2-05). |
| 132 | Sharing & collaboration | Export Markdown | EN Export | **Present** | SH-01 ✓ (t-share.js) |  |
| 133 | Sharing & collaboration | Export HTML | EN Export | **Present** | S2-02 ✓ (t-share2.js) | Export as standalone HTML (inline CSS, no scripts) opens on its own (S2-02). |
| 134 | Sharing & collaboration | Export PDF | EN Export | **Present** | SH-02 ✓ (t-share.js) |  |
| 135 | Sharing & collaboration | Export PNG | EN Export | **Present** | R3-D08 ✓ (t-r3docs.js) | Round 3: More → Export as PNG downloads a 2× PNG of the page with its pictures (R3-D08). Bug B5: a picture is drawn over the last line above it. |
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
| 147 | Sharing & collaboration | Real-time multi-user editing with live cursors | BS widgets/remote-selection; EN realtime | **Partial** | R3-S03 ✓ (t-r3share.js), SP-01 ✓ (t-r3spaces.js) | Round 3: two people edit the same doc in a shared space (SP-01; changes arrive by themselves after 9–30 s), and two devices of one person see typing after ~2.5 s once the push channel is up (R3-S03). Missing: live cursors / presence; keystroke-level merge — simultaneous edits to the same paragraph keep only one side (bug B6); an edit made before the push channel connects waits for a later sync. |
| 148 | Sharing & collaboration | Invite members, roles and permissions | EN invitation, workspace members | **Present** | SP-01 ✓ (t-r3spaces.js), SP-02 ✓ (t-r3spaces.js) | Round 3: Settings → Sync → Shared spaces (Labs): create a space on the own server, invite links (role, expiry, uses, join at once or after approval), join preview, members table, role changes (viewer / commenter / editor / admin), approve, remove, audit log, viewer and commenter modes enforced (SP-01, SP-02). Bug B3: a commenter cannot select text with the mouse, so cannot start a comment. |
| 149 | Sharing & collaboration | Version history of a doc with restore | EN history.* | **Present** | S2-05 ✓ (t-share2.js) | Automatic versions, a diff of the newest, restore with confirmation kept as a new version (S2-05). |
| 150 | Sharing & collaboration | Comments on selected text (threads, resolve) | EN comment.*; BS inlines/comment | **Present** | R3-S02 ✓ (t-r3share.js), S2-06 ✓ (t-share2.js), S2-07 ✓ (t-share2.js) | Select text → Comment; highlighted anchor; reply; resolve; syncs to another device (S2-06, S2-07). |
| 151 | Sharing & collaboration | Notifications for mentions / comments | EN notification.* | **Present** | DOC-29 ✓ (t-doc.js), R3-S02 ✓ (t-r3share.js), S2-06 ✓ (t-share2.js), S2-07 ✓ (t-share2.js) | Round 3: the Notifications inbox (sidebar, unread count) lists comment mentions and replies arriving by sync, opens the doc with the thread, Mark all read (R3-S02). Read state is per device. |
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
| 163 | Settings & appearance | Custom theme editor (edit theme variables) | EN customize-theme.* | **Present** | R3-D05 ✓ (t-r3docs.js), SET-03 ✓ (t-set.js) | Round 3: Settings → Appearance → Customise theme: 15 colour pickers each for light and dark, applied at once, kept after reload, Reset (R3-D05); theme files import / export (SET-03). |
| 164 | Settings & appearance | Default width for new pages | EN default-page-width-layout | **Present** | R3-D04 ✓ (t-r3docs.js) | Round 3: Settings → Editor → Width of new pages; a page made with Ctrl+K → New page opens full width (R3-D04). |
| 165 | Settings & appearance | Keyboard shortcuts reference | EN keyboardShortcuts.title | **Present** | SET-04 ✓ (t-set.js) | Trellis also lets you rebind them. |
| 166 | Settings & appearance | Display language | EN appearanceSettings.language | **Present** | SET-05 ✓ (t-set.js) |  |
| 167 | Settings & appearance | Editor defaults: code-block language, line numbers, wrap | EN default-code-block.* | **Present** | R3-D04 ✓ (t-r3docs.js) | Round 3: Settings → Editor: default code language, line numbers and wrap; a new code block starts in Python with numbers and wrapping (R3-D04). |
| 168 | Settings & appearance | Sidebar: collapse, show linked (sub) docs in the tree | EN showLinkedDocInSidebar | **Present** | SET-07 ✓ (t-set.js) |  |
| 169 | Settings & appearance | Works at phone width and in dark mode (mobile web) | K | **Present** | APP-05 ✓ (t-app.js) |  |
| 170 | Pages & editor | Switch a linked doc between inline link, card view and embedded view from its toolbar | BS inlines/reference toolbar "Inline view / Card view / Embed view" | **Partial** | R3-D03 ✓ (t-r3docs.js) | Round 3: hovering an inline page mention offers Inline / Card / Embed and rewrites the token (R3-D03), but the card and embed views have no such toolbar, so the switch only works from the inline form. |
| 171 | Edgeless whiteboard | Quick-connect: arrows beside a selected shape add a connected next shape | K (blocksuite edgeless auto-complete) | **Present** | R3-C04 ✓ (t-r3canvas.js) | Round 3: four quick-connect arrows around a selected shape: click adds a connected copy (selected, ready to type); drag onto another element draws a connector; drag into empty space adds nothing (R3-C04). |
| 172 | Sharing & collaboration | Per-doc collaborators: add workspace members to one doc and set their doc role from the share menu | EN com.affine.share-menu.member-management.* | **Missing** | SP-03 ✓ (t-r3spaces.js) | Added in round 3 (now that Trellis has members). Shared spaces give roles per space only; a page's Share dialog only publishes a public link (SP-03). |

## Changed vs round 2

23 rows changed status since round 2; 1 row added (172). "Builder claim" is the status in the "Round-2 fixes" appendix of the frozen copy's docs/benchmarks/FULL-AFFINE.md (24 rows); 3 of them end with a different status from the claim (marked ≠). Rows 147 and 148 had no claim in that file; the shared-spaces work was announced separately.

| # | Feature | Round 2 | Round 3 | Builder claim | Reason / evidence |
|---|---|---|---|---|---|
| 9 | Code block extras: line numbers, wrap toggle (and HTML preview) per block | Missing | **Present** | Present (fixed) | Round 3: the code bar has line-number (#) and wrap toggles; numbers are not saved into the code (R3-D04). |
| 22 | Synced / embedded doc block: another doc shown live inside this one | Partial | **Present** | Present (fixed) | Round 3: a whole-page embed has Edit: the source editor mounts in the block and typing writes the source page; Done returns to the live view (R3-D02). Bug B4: Ctrl+End inside the embedded editor jumps to the host page and the typing lands there. |
| 40 | Peek view: open a linked doc in a centre overlay (editable) without leaving | Partial | **Present** | Present (fixed) | Round 3: Ctrl+click (or Peek on the hover toolbar) opens the linked doc in a centred overlay editor with Open, Open in new tab, Close; edits write the doc; Esc closes (R3-D01). |
| 64 | Linked-doc cards and embeds on the canvas | Partial | **Present** | Present (fixed) | Round 3: web embeds on the canvas (toolbar or Ctrl+V of an allow-listed address), click-to-load, sandboxed youtube-nocookie player; off-list addresses refused; saved with the board (R3-C03); linked-doc cards (CV-11). |
| 65 | Insert a frame or group of the canvas into a page (surface reference) | Partial | **Present** | Present (fixed) | Round 3: B1 and B2 fixed (slash "Link to whiteboard frame" inserts; a pasted link is a chip at once). Slash "Frame picture" shows a live, script-free picture of the frame that redraws when the board changes and opens the board at the frame (R3-C01). |
| 85 | Turn a to-do / list selection into a database ("Group as database") | Missing | **Present** | Present (fixed) | Round 3: Esc + Shift+↓ selects the list blocks; the block bar's "Turn into database" makes a database with one row per item (done kept) shown in place as a linked view (R3-D09). |
| 91 | Collections: rule-based groups of docs plus docs added by hand | Partial | **Present** | Present (fixed) | Round 3: a collection mixes rules (tag, edited / created within, favourite) with docs added by hand; a removed rule match stays out; later matches join; the All-docs collection filter agrees (R3-O04). |
| 92 | Tags on docs: add, colour, tag pages listing docs | Partial | **Present** | Present (fixed) | Round 3: a Tags row under every page title (type to create, pick existing), chips, remove, sidebar tag list, tag page with colour and rename across docs (R3-O01). |
| 96 | Journal day lists docs created / updated that day | Partial | **Present** | Present (fixed) | Round 3: today's journal lists docs created and updated that day and links to the date page (R3-D07, O2-07). |
| 98 | All-docs filters (created / updated, tags, favourited), display options, grouping, saved views | Partial | **Present** | Present (fixed) | Round 3: All docs adds a Tag filter, Group by tag and named saved views (sidebar, kept after reload, deletable) on top of the round-2 filters (R3-O02, O2-03). |
| 102 | Doc info: created, updated, created by, backlinks / outgoing counts | Partial | **Present** | Present (fixed) | Round 3: Info under the title shows created, updated, created by, words, linked-from and links-to counts without adding properties (R3-D06). |
| 121 | AI: generate a mind map from a selection | Partial | **Present** | Present (fixed) | Round 3: Mind map (AI) → "On a whiteboard" builds an editable mind-map element (nesting kept) on a new board (R3-A01); Mermaid and outline forms remain (A2-03). |
| 122 | AI: generate a presentation / slides | Partial | **Present** | Present (fixed) | Round 3: "Slides on a whiteboard (AI)" makes one frame per slide, and presentation mode plays them (R3-A02); the HTML deck export remains (A2-04). |
| 126 | AI on the canvas (make it real, expand mind-map node, edgeless actions) | Missing | **Partial** | Present (fixed) ≠ | Round 3: the element menu has "Ask AI: summarise" (answer on a sticky), "Ask AI: expand this idea" for mind maps and "Turn stickies into a list" (R3-C05). Missing from AFFiNE's edgeless AI: Make it real (sketch → web page), image generation and brainstorm-to-board from the canvas. |
| 130 | Read-only public share page (page or edgeless mode) | Partial | **Present** | Present (fixed) | Round 3: the whiteboard toolbar has Share; Edgeless mode publishes the board as a sanitised SVG picture under the strict CSP (R3-S01). Gap: a published board does not follow later edits until "Update now" (published pages do, S2-01). |
| 135 | Export PNG | Missing | **Present** | Present (fixed) | Round 3: More → Export as PNG downloads a 2× PNG of the page with its pictures (R3-D08). Bug B5: a picture is drawn over the last line above it. |
| 147 | Real-time multi-user editing with live cursors | Missing | **Partial** | — | Round 3: two people edit the same doc in a shared space (SP-01; changes arrive by themselves after 9–30 s), and two devices of one person see typing after ~2.5 s once the push channel is up (R3-S03). Missing: live cursors / presence; keystroke-level merge — simultaneous edits to the same paragraph keep only one side (bug B6); an edit made before the push channel connects waits for a later sync. |
| 148 | Invite members, roles and permissions | Missing | **Present** | — | Round 3: Settings → Sync → Shared spaces (Labs): create a space on the own server, invite links (role, expiry, uses, join at once or after approval), join preview, members table, role changes (viewer / commenter / editor / admin), approve, remove, audit log, viewer and commenter modes enforced (SP-01, SP-02). Bug B3: a commenter cannot select text with the mouse, so cannot start a comment. |
| 151 | Notifications for mentions / comments | Partial | **Present** | Partial (improved) ≠ | Round 3: the Notifications inbox (sidebar, unread count) lists comment mentions and replies arriving by sync, opens the doc with the thread, Mark all read (R3-S02). Read state is per device. |
| 163 | Custom theme editor (edit theme variables) | Partial | **Present** | Present (fixed) | Round 3: Settings → Appearance → Customise theme: 15 colour pickers each for light and dark, applied at once, kept after reload, Reset (R3-D05); theme files import / export (SET-03). |
| 164 | Default width for new pages | Missing | **Present** | Present (fixed) | Round 3: Settings → Editor → Width of new pages; a page made with Ctrl+K → New page opens full width (R3-D04). |
| 167 | Editor defaults: code-block language, line numbers, wrap | Missing | **Present** | Present (fixed) | Round 3: Settings → Editor: default code language, line numbers and wrap; a new code block starts in Python with numbers and wrapping (R3-D04). |
| 171 | Quick-connect: arrows beside a selected shape add a connected next shape | Missing | **Present** | Present (fixed) | Round 3: four quick-connect arrows around a selected shape: click adds a connected copy (selected, ready to type); drag onto another element draws a connector; drag into empty space adds nothing (R3-C04). |

Claimed rows whose status did not change:

- **59** Note blocks: doc content placed on the canvas: builder claim "Partial (improved)", audited **Partial**. Round 3: own notes can be split at a block boundary and numbered in a page order (R3-C02). Still partial: the page note (the doc body) cannot be split, and own notes never appear in Page mode; "Add the notes to the page in page order" appends a one-off copy instead of making the order the Page-mode reading flow.
- **89** Folders ("Organize") holding docs, collections and tags: builder claim "Present (fixed)", audited **Present**. Folders hold docs, collections, sub-folders (O2-01) and, since round 3, tags: the tag shows inside the folder in the sidebar and opens the tag page (R3-O03).
- **170** Switch a linked doc between inline link, card view and embedded view from its toolbar: builder claim "Present (fixed)", audited **Partial**. Round 3: hovering an inline page mention offers Inline / Card / Embed and rewrites the token (R3-D03), but the card and embed views have no such toolbar, so the switch only works from the inline form.

Added rows:

- **172** (Sharing & collaboration) Per-doc collaborators: add workspace members to one doc and set their doc role from the share menu (EN com.affine.share-menu.member-management.*): **Missing**. Added in round 3 (now that Trellis has members). Shared spaces give roles per space only; a page's Share dialog only publishes a public link (SP-03).

## Bugs found

| # | Bug | Where / evidence | Size |
|---|---|---|---|
| B3 | **A commenter cannot start a comment with the mouse.** In a shared space with the Commenter role, the read-only style sets `pointer-events:none` on the page editor. A double-click or a drag therefore selects nothing (the selection is `"\n"`), and the Comment button never appears. The comment flow itself works: with a programmatic selection, Cy's comment reached Ada. | SP-02 (t-r3spaces.js, note COMMENTER_MOUSE_SELECTION); app/js/spaces/spaces.js style `body.sp-co #viewBody … [contenteditable="true"] {pointer-events:none}` | S |
| B4 | **Ctrl+End in an editable embed escapes to the host page.** With a synced-doc embed in Edit mode, Ctrl+End moves the caret to the end of the host page, and the text typed next is saved into the host page, not the source. End / Enter inside the embed work. | R3-D02 note BUG-CHECK (t-r3docs.js); app/js/notes/docs-views.js `dxr-sync` (nested editor inside the host editor) | S |
| B5 | **PNG export draws a picture over the line above it.** In "Export as PNG", an image block is drawn 12 px above the current line, so it covers the last list item ("two") in the test page. | R3-D08 (out/doc.png); app/js/notes/docs-png-export.js `exportPng` (`y: y - 12`) | S |
| B6 | **Simultaneous edits to the same paragraph lose one side.** Two devices have the same doc open on the server. B types at the start of a paragraph while A types at its end: after sync both devices hold only A's text, and B's words are gone with no conflict notice. Edits to different paragraphs merge correctly. | R3-S03 notes MERGE=false / MERGE_DIFFERENT_PARAS=true (t-r3share.js) | M |
| B7 | **The audit log shows removed members as raw ids.** After Bo was removed, the log reads `member.remove · meecf232e993bbbdb` and `join · meecf232e993bbbdb` instead of his name. | SP-02 (t-r3spaces.js); app/js/spaces/spaces-ui.js audit list (`X.memberName` only knows current members) | S |
| B8 (minor) | The journal's "Created this day" list includes the "Daily notes" container page. | R3-D07 | S |

Round-2 bugs re-checked:
- **B1 fixed:** slash "Link to whiteboard frame" now inserts the link (R3-C01).
- **B2 fixed:** a pasted frame link renders as a chip at once (R3-C01).

Observations that are not bugs:
- A published whiteboard does not follow later edits until "Update now" is pressed. A published page updates by itself.
- Changes in a shared space arrive after 9–30 s, through the 1.5 s debounce and the 30 s poll. Between one person's own devices they arrive after about 2.5 s, through the push channel.
- If a device has just opened and its push channel is not up yet, it does not see an edit until a later sync. In one run that took more than 60 s.

## Prioritised gap list (clean-room specs)

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Each spec describes the reference behaviour only.

| Prio | Gap (rows) | Size | Reference behaviour to build |
|---|---|---|---|
| 1 | **Fix B3 (commenters can't comment) and B6 (same-paragraph loss)** (148, 147) | S + M | Commenter mode keeps the text selectable but not editable: the editor stays focusable with `readonly` semantics, and key input is blocked instead of pointer events. For B6, merge concurrent changes inside one text block by character position, using a sequence CRDT or a three-way text merge against the common base. Neither side's insertions may be dropped. If a merge is impossible, keep both versions and flag a conflict. |
| 2 | **Live co-editing with presence** (147) | L | While two people or devices have a doc open, send each edit within about 200 ms over the existing push channel. Spaces need that channel too; today they poll every 30 s. Apply remote edits to the open editor without moving the local caret. Show each other participant's caret and selection in their colour, with a name label, and an avatar row in the page header. Do the same on the board for pointers and selected elements. Presence expires after about 30 s without a heartbeat. |
| 3 | ~~**@mention members in docs** (31)~~ | S–M | In a shared-space page, typing @ lists the space's members (name, role) above dates and reminders. Picking one inserts a mention chip that stores the member id. The mentioned member gets a "mentioned you in <doc>" entry in their Notifications inbox, which opens the doc scrolled to the chip. **Built since round 3 (round "collab", COLL-04):** @ in a space page lists the members with their role above dates; the mention is the text "@Name" (no chip) and sends that member a notice that opens the doc. |
| 4 | ~~**Per-doc collaborators** (172)~~ | M | The Share dialog of a space doc gets a "Members" section. It lists who can open the doc, lets an admin add space members to this doc only, and sets a doc role (manager / editor / commenter / reader) that overrides the space role for this doc. "Remove" and "Set as owner" are offered. The server enforces doc roles on reads and writes the same way it enforces space roles. **Not built (out of scope, no per-record ACLs):** sharing a project into a space of its own gives one set of people one project (round "collab"). |
| 5 | **Linked-doc view switch from every view** (170) | S | Hovering a page card or an embedded doc shows the same Inline / Card / Embed / Peek toolbar as an inline mention, so any view can switch to any other. The token rewrite already exists. |
| 6 | **Notes define Page mode** (59) | M | Page mode renders the board's notes in their page order: the doc-body note plus own notes, as one flowing document. Editing in Page mode writes back to the note that holds the block. A note's "Hide in Page mode" toggle removes it from the flow. The page note can also be split at a block boundary. This replaces the one-off "Add the notes to the page" copy. |
| 7 | **More AI on the canvas** (126) | M | Add to the selection menu: "Make it real", which sends the selected shapes, text and sketches as an SVG plus their text and inserts the answer as a sandboxed HTML embed card. Also "Generate image", which takes a prompt and the selected text and adds an image element, and "Brainstorm", which turns selected text into a mind map next to it. |
| 8 | **Live published boards** (130) | S | When a published whiteboard changes, re-render and re-publish its sanitised SVG on the same debounce that published pages use, so the public link follows the board without "Update now". |
| 9 | **AI chat context: attachments and whole workspace** (118) | S / M | The page chat's context picker adds "Attachments of this page" (text extracted from PDF / text files) and "Whole workspace" (top search hits as context, cited in the answer). |
| 10 | **Image AI** (124) | M | The image block menu gets "Remove background", "Upscale" and "Style: sketch / cartoon / watercolour", sent through an image-capable own endpoint. Each result is inserted as a new image under the original. |
| 11 | **Bear / OneNote import** (146) | M | Bear `.bear2bk` / TextBundle (Markdown + assets) and OneNote HTML export go through the existing Markdown / HTML importers, keeping tags, images and nesting. |
| 12 | **Web clipper with content** (159) | M | A bookmarklet or extension sends the readable content of the current page (title, URL, main article as Markdown, images as links) to a new doc instead of a task. |
| 13 | **Small fixes B4, B5, B7, B8** (22, 135, 148, 96) | S each | Keep Ctrl+Home / Ctrl+End inside the nested editor. Draw PNG pictures at the current y with spacing before and after. Keep removed members' names for the audit log. Leave container pages out of the journal lists. |
| 14 | **Meeting recording** (128) | L (native) | Desktop: capture system audio and the microphone with consent, then run the existing transcription and AI notes. |

**Built since round 3** (parity round, theme io; scores unchanged until the next audit; tests app/test/io-more.smoke.js):

- **146 Bear / OneNote import:** Settings → Data → "Bear, OneNote, CSV, export and clipper" (and Pages → Import): Bear backups
  (.bear2bk), TextPack, ZIPs of TextBundle / .bearnote folders and plain Markdown become pages (first heading = title; `#tag`,
  `#nested/tag`, `#multi word#` become doc tags and nest the note under its first tag's pages in a "Bear" page; assets and Bear 1
  `[image:…]` images kept; trashed notes skipped). OneNote: a page or section exported as Single File Web Page (.mht, unpacked in the
  browser with its images) or Word (.docx); .onepkg and the Mac app's PDF export are not read. Remote images in these pages stay held
  until clicked. IOP-01, IOP-02, IOP-03.
- **159 Web clipper with content:** a "Clip to Trellis" bookmarklet sends the selection or the page's main article (title, address,
  HTML) to the app by postMessage; it is sanitised, turned into Markdown (links and images made absolute) and saved as a doc (or any
  page-like object type) after a preview, optionally into a collection, with its images held until clicked. IOP-07, IOP-08.
- **Built since round 3 — row 118 (chat context: attachments, whole workspace):** the chat beside a page adds "Attach a file…" (text, Markdown, CSV, JSON, HTML as text; up to 2 MB, first 8,000 characters; PDF refused because the app has no PDF text extraction), "An attachment…" (text attachments of the open workspace) and "Whole workspace…" (a summary of the open workspace only, at most 16,000 characters, shown with its size first; an end-to-end encrypted space needs an extra tick). `js/ai/ai-context.js`; AIB-04.
- **Built since round 3 — row 126 (AI on the canvas):** board menu "Brainstorm onto the board (AI)" (a topic → a mind map or sticky notes), "Turn into tasks (AI)" (selection → tasks in a review list, Apply / Undo) and "Make it real (AI)" (selection → a cleaned HTML mock-up in a sandboxed preview without scripts, Download or Add as a note). Still missing: image generation on the canvas. `js/ai/ai-canvas.js`; AIB-05.
- **Built since round 3 — row 124 (AI image filters / touch-up):** page image block menu "Touch up and filters (AI)": brightness, contrast, saturation, warmth, sharpen and styles (black and white, sepia, vintage, pixel art, pencil sketch, posterise) worked out on the device; "Suggest (AI)" lets a model that can see pictures pick the settings. No picture is generated, so AFFiNE's generative styles (clay, anime and the like) are still missing: they need an image-generation backend. `js/ai/ai-canvas.js`; AIB-06.

## Appendix: Round-3 fixes (added by the builders)

The report above is the auditor's round-3 text, unedited. These fixes landed afterwards on `feat/sync-and-native`. Each has a
regression test that failed before the fix. Rows are not re-scored here: the next audit decides.

| Bug | Fix | Tests |
|---|---|---|
| B3 A commenter cannot start a comment with the mouse | Read-only in a shared space blocks edits, not selection: editors keep pointer events, so text can be selected and the Comment button appears; key presses and input events that would edit are stopped, and the comment composers stay clickable (same root cause as FULL-PLANE bug 4). | R3S-04 (`app/test/spaces-r3.smoke.js`) |
| B4 Ctrl+End in an editable embed escapes to the host page | An editor nested in another handles Ctrl+Home / Ctrl+End itself, and the outer editor ignores the nested editor's events, so typing never lands in the host page. | R3F-04 (`app/test/r3-affine.smoke.js`) |
| B5 PNG export draws a picture over the line above it | The picture starts below the line above it (was `y - 12`). | R3F-05 |
| B6 Simultaneous edits to the same paragraph lose one side | Documented behaviour, not changed: concurrent edits of one block keep the per-block last-writer rule (the higher clock wins); character-level merge inside a block is plan step S7. The round-3 editor fix (FULL-PLANE bug 2) does not make this worse: an open editor now takes in other paragraphs' edits and writes only the blocks its user changed, so a whole remote edit of another paragraph is never dropped; for the same paragraph the later save wins the block, as the sync merge decides (CONTRACT.md "Open editors"). **S7:** in a shared space with the live channel up, people typing in the same paragraph at the same time now merge character by character (a live sequence-CRDT session per block, `app/lib/seq-text.js` and `app/js/spaces/live-edit.js`); every member then saves the identical text, so nothing is lost after persistence and a sync. Offline concurrent edits of one paragraph (and personal multi-device sync) still keep the per-block last-writer rule until plan step S10. | EM-01 (`app/test/edit-merge.test.js`, same-block case), R3S-02, R3S-03; S7: LE-01…04 (`app/test/live-edit.smoke.js`), ST-01…11 (`app/test/seq-text.test.js`), LV-11…13 (`server/test/live.test.js`) |
| B7 The audit log shows removed members as raw ids | Removed members keep their names (`former` in the space view, `names` with the audit log). | SM-10 (`server/test/spaces-members.test.js`), R3S-05 |
| B8 (minor) The journal's "Created this day" list includes the "Daily notes" container | The Daily notes and Templates container pages are left out. | R3F-08 |

Observation "a published whiteboard does not follow later edits until Update now": published whiteboards now re-publish by
themselves like pages, views and forms (FULL-PLANE bug 3 fix; DXP-06 covers views and forms, whiteboards have no separate test).

## Built since round 3: pages and objects (parity builders)

Added by the builders after the round-3 audit; rows are not re-scored here. Each has a test that fails without it.

| Row | What was built | Tests |
|---|---|---|
| 59 | Page mode reading flow: a board's own notes (not notes that show the page, not those hidden with the note menu's "Hide in Page mode") follow the page's text in Page mode in page order, each edited in place; the edit is the note's text, so Edgeless shows it too. | PGS-59 (`app/test/pages-parity.smoke.js`) |
| 170 | The Inline / Card / Embed switch now appears on cards and embedded pages too (current form pressed), so a link can move between the three forms from any of them. | PGS-170 |
