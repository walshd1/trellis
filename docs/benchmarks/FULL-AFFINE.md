AFFiNE: Coverage 93.6% (incl. partial 95.6%), rows 174, Present 160, Partial 7, Missing 3, Different 1, N/A 0, Native 3; bugs 3

# Full benchmark: Trellis vs AFFiNE (affine.pro: docs, edgeless whiteboard, databases, AI, collaboration), round 10

- **Tool:** AFFiNE (affine.pro: docs, edgeless whiteboard, databases, AI, collaboration). **Source basis:** docs / knowledge (AFFiNE user docs, blog and release notes, general knowledge; the previous report's checklist). No AFFiNE source was read this round.
- **Date:** 2026-12-01 · **Trellis commit:** `19884b22` (frozen copy `fullbench/r10/appflowy-affine/trellis`, no .git; app/vendor present). Nothing outside the round-10 folder was written. The PWA build (`node scripts/build-web.js pwa`) was run inside the copy, as the brief allows.
- **Network:** outside fetches were not used. Clean room kept: only user-level knowledge of the tool and the previous reports; no tool source was opened.
- **How the tests ran:** Playwright Chromium (headless shell), en-US, 1280×860 unless stated, 400×860 light and dark for layout rows; real mouse and keyboard on the controls under test, data set up with the app's own functions. The clock is pinned to 2026-11-16 10:00 in local mode. Every outside host is blocked; the pinned CDN files (Sortable, marked, DOMPurify 3.4.18, KaTeX, Mermaid, DejaVu fonts) are served from local copies with CORS headers. Any page error fails a test.
- **Real servers:** `server/src/server.js` from the copy, one per test on a free port with its own data folder, serving the app. Shared-space tests run it with `TRELLIS_SYNC_SPACES=1` and three people (Ada, Bo, Cy) in three separate browser contexts with their own tokens; space creation, invite links and joining go through the UI (Settings → Sync → Shared spaces, the members dialog, the `#join=` link). Publishing and the web clipper also use a real server; a fresh context plays the stranger reading the public link.
- **Lazy loading:** tests use normal first use; only a few set-ups call `Lazy.load(group)` before reaching into a group's globals. R10-LZ01 checks first use of the slash menu, the whiteboard and a chart view with no preloading.
- **Tests:** 245 test ids, 240 pass. The 5 failing ids are evidence for gaps or bugs: AFF-C15, AFF-D05, SPC-03, SPC-05, SPC-08. Final consolidated run: all 245 ids were re-run in one pass at report time (`final.jsonl`, the source of every status); R8-F01 was re-run after its harness fix.
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules JSONL=<file> node af/afaf-runner.js [regex]` (or `af/afaf-loop.sh <file>` which resumes after a crash) → JSONL per test; `python3 af/gen.py` merges them into `results-appflowy.json` / `results-affine.json` (row → status, pass, tests with messages) and asserts that every Present row has at least one test and all of its tests passed; `python3 af/mkreport.py` writes the reports.
  - **Harness changes (not app changes):** the round-9 AppFlowy suites were reused from a copy (re-pointed at this frozen copy). Updated where the app changed on purpose: R7-S03 answers the new one-time “Look up page titles?” consent banner and R8-L01 sets the same switch; TREE-05 uses the new delete dialog (“what about the tasks?”); R6-E14 allows 10 heading matches (H4–H6 were added); MISC-23 waits for the lazily loaded locale; MISC-14 reads `app/js/platform/platform.js` (file moved); MISC-27 no longer copies vendor files into the copy; R8-F01 re-queries the Time format select after creating its task (the re-render detached the old handle).
- **Previous report:** round 3 (`8069f81`, 172 rows, 92.9% / 95.3%), plus the builders' later appendices (round-3 bug fixes B3–B8, rows 59, 118, 124, 126, 146, 159, 170). All were treated as unverified. The round-3 AFFiNE test files were not available, so every AFFiNE row was re-tested with this round's own suites (`t-aff-*.js`, `t-r10-spaces.js`) or with the AppFlowy suites where the behaviour is the same (shown per row).

## Score

| Status | Count |
|---|---|
| Present | 160 |
| Partial | 7 |
| Missing | 3 |
| Different by design | 1 |
| N/A (web) | 0 |
| Native — not testable here | 3 |
| **Total rows** | **174** |
| **Coverage** = Present ÷ (all − N/A − Native) | 160 ÷ 171 = **93.6%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (160 + 0.5 × 7) ÷ 171 = **95.6%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Pages & editor | 41 | 38 | 3 | 0 | 0 | 0 | 0 | 92.7% | 96.3% |
| Edgeless whiteboard | 31 | 29 | 0 | 2 | 0 | 0 | 0 | 93.5% | 93.5% |
| Databases | 18 | 18 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Organisation | 24 | 23 | 0 | 0 | 1 | 0 | 0 | 95.8% | 95.8% |
| AI | 18 | 14 | 4 | 0 | 0 | 0 | 0 | 77.8% | 88.9% |
| Sharing & collaboration | 24 | 23 | 0 | 1 | 0 | 0 | 0 | 95.8% | 95.8% |
| Apps & local-first | 9 | 6 | 0 | 0 | 0 | 0 | 3 | 100.0% | 100.0% |
| Settings & appearance | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Full table

✓ = the test passed in this round, ✗ = it failed (a ✗ on a non-Present row is the evidence for the gap). Every Present row's tests passed. Test files are in `fullbench/r10/appflowy-affine/af/`.

| # | Group | Feature (reference behaviour) | Source | Previous | Status (R10) | Evidence (test ✓/✗ → file) | Gap note |
|---|---|---|---|---|---|---|---|
| 1 | Pages & editor | Create a doc with a title and block body; rename by editing the title; listed in the sidebar | EN cmdk new-page; K | Present | **Present** | R6-P01 ✓ (t-r6-pages.js), DOC-01 ✓ (t-docs.js), R6-S01 ✓ (t-r6-pages.js) |  |
| 2 | Pages & editor | Headings H1–H6 (markdown # … ######, slash "Other headings") | BS slash "Other Headings"; EN keyboardShortcuts.heading | Present | **Present** | AFF-D01 ✓ (t-aff-doc.js) |  |
| 3 | Pages & editor | Bulleted, numbered and to-do lists with Tab / Shift+Tab nesting | BS blocks/list; EN | Present | **Present** | R6-E04 ✓ (t-r6-docs.js), R6-E02 ✓ (t-r6-docs.js) |  |
| 4 | Pages & editor | Toggle (collapsible) list / heading | BS list collapse; K | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) |  |
| 5 | Pages & editor | Quote block | BS paragraph quote | Present | **Present** | DOC-07 ✓ (t-docs.js) |  |
| 6 | Pages & editor | Divider (--- shortcut) | BS blocks/divider | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) |  |
| 7 | Pages & editor | Callout block with emoji and colour | BS blocks/callout; EN enable-callout | Present | **Present** | R6-E06 ✓ (t-r6-docs.js), R7-U05 ✓ (t-r7.js) |  |
| 8 | Pages & editor | Code block with language picker, syntax highlighting, copy | BS blocks/code | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), DOC-09 ✓ (t-docs.js) |  |
| 9 | Pages & editor | Code block extras: line numbers, wrap toggle (and HTML preview) per block | EN default-code-block.line-numbers/wrap, code-block-html-preview | Present | **Partial** | AFF-D02 ✓ (t-aff-doc.js) | Line-number and wrap toggles on the code bar (numbers not saved). No HTML preview of an html code block. |
| 10 | Pages & editor | Equation block (LaTeX, rendered) | BS blocks/latex, slash "Equation" | Present | **Present** | R6-E08 ✓ (t-r6-docs.js), R6-E08b ✓ (t-r6-docs.js) |  |
| 11 | Pages & editor | Inline equation | BS inlines/latex, slash "Inline equation" | Present | **Present** | R6-E08 ✓ (t-r6-docs.js) |  |
| 12 | Pages & editor | Inline formatting: bold, italic, underline, strike, inline code, link (toolbar + shortcuts + markdown) | EN keyboardShortcuts | Present | **Present** | DOC-02 ✓ (t-docs.js), R6-E16 ✓ (t-r6-docs.js) |  |
| 13 | Pages & editor | Text colour and highlight | BS toolbar; K | Present | **Present** | R6-E15 ✓ (t-r6-docs.js), R6-E16 ✓ (t-r6-docs.js) |  |
| 14 | Pages & editor | Slash (/) menu to insert any block, filtered by typing | BS widgets/slash-menu | Present | **Present** | R6-E14 ✓ (t-r6-docs.js), R10-LZ01 ✓ (t-r10-af.js) |  |
| 15 | Pages & editor | Simple table block: insert, type in cells, add / remove rows and columns | BS blocks/table, slash "Table" | Present | **Present** | R6-E09 ✓ (t-r6-docs.js), DOC-11 ✓ (t-docs.js) |  |
| 16 | Pages & editor | Image block: upload, resize, align, caption | BS blocks/image | Present | **Present** | R6-E10 ✓ (t-r6-docs.js) |  |
| 17 | Pages & editor | Attachment (file) block | BS blocks/attachment, slash "Attachment" | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) |  |
| 18 | Pages & editor | Bookmark / link card with title, description and picture | BS blocks/bookmark, slash "Link" | Present | **Present** | R6-E12 ✓ (t-r6-docs.js), R7-S03 ✓ (t-r7.js) | Cards fill after the new one-time consent to look up links. |
| 19 | Pages & editor | YouTube embed (playable video in the doc) | BS embed-youtube-block, slash "YouTube" | Present | **Present** | AFF-D03 ✓ (t-aff-doc.js) | Click-to-load sandboxed youtube-nocookie player. |
| 20 | Pages & editor | Figma, GitHub, Loom and generic iframe embed cards | BS embed-figma/github/loom/iframe-block | Present | **Present** | AFF-D03 ✓ (t-aff-doc.js) | Figma and Loom pastes become click-to-load embeds, GitHub a card; off-list hosts get no frame. |
| 21 | Pages & editor | Linked doc: inline reference to another doc (@ / [[), click opens it | BS inlines/reference, slash "Linked Doc" | Present | **Present** | R6-P02 ✓ (t-r6-pages.js), DOC-19 ✓ (t-docs.js) |  |
| 22 | Pages & editor | Synced / embedded doc block: another doc shown live inside this one | BS blocks/embed-doc; EN enable-synced-doc-block | Present | **Present** | AFF-D04 ✓ (t-aff-doc.js) | Edit inside the embed writes the source, also after Ctrl+End (round-3 B4 fixed); a source change shows in the embed. |
| 23 | Pages & editor | Backlinks: docs that link here | EN page-properties.backlinks | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) |  |
| 24 | Pages & editor | Outgoing links listed for the doc | EN page-properties.outgoing-links | Present | **Present** | AFF-D04 ✓ (t-aff-doc.js) | Links panel: outgoing page and web links, links from other pages. An embedded doc (![[…]]) is not listed as a link (bug B5). |
| 25 | Pages & editor | New doc / sub-doc from inside a doc (slash "New Doc") | BS slash "New Doc" | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) |  |
| 26 | Pages & editor | Outline / table of contents of the doc, click to jump | EN header.menu.toc | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) |  |
| 27 | Pages & editor | Focus on writing: hide the sidebar | EN expandOrCollapseSidebar; K | Present | **Present** | TREE-14 ✓ (t-tree.js), AFF-T02 ✓ (t-aff-app.js) |  |
| 28 | Pages & editor | Drag handle to move blocks; + to add | BS widgets/drag-handle | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) |  |
| 29 | Pages & editor | Block actions: duplicate, delete, copy link, turn into | BS slash "Duplicate/Delete/Copy" | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) |  |
| 30 | Pages & editor | Inline dates (Today / Tomorrow / Yesterday / Now) | BS slash "Today/Tomorrow/Yesterday/Now" | Present | **Partial** | R6-E18 ✓ (t-r6-docs.js), AFF-D05 ✗ (t-aff-doc.js) | @today / @tomorrow / @yesterday and slash Today insert date chips; “Now” (current time) is offered neither in the slash menu nor after @ (AFF-D05 ✗). |
| 31 | Pages & editor | @ mention a workspace member in a doc | BS inlines/mention | Missing | **Partial** | SPC-03 ✗ (t-r10-spaces.js) | @ in a space page lists the members (with role) and inserts “@Name”; it is plain text, no chip, sends no notice (SPC-03 ✗) and eats the space before it (bug B2). |
| 32 | Pages & editor | Undo / redo | EN keyboardShortcuts.undo/redo | Present | **Present** | R6-E01 ✓ (t-r6-docs.js) |  |
| 33 | Pages & editor | Find in the doc | K | Present | **Present** | R6-E20 ✓ (t-r6-docs.js) |  |
| 34 | Pages & editor | Paste Markdown / HTML keeping structure | K | Present | **Present** | R6-E24 ✓ (t-r6-docs.js), DOC-25 ✓ (t-docs.js) |  |
| 35 | Pages & editor | Page width: standard / full width per doc | EN current-page-width-layout | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) |  |
| 36 | Pages & editor | Text alignment left / centre / right | EN keyboardShortcuts.alignCenter | Present | **Present** | R9-A01 ✓ (t-r9.js), R8-A01 ✓ (t-r8.js) |  |
| 37 | Pages & editor | Doc icon (emoji) | EN page-properties.icons | Present | **Present** | R6-P05 ✓ (t-r6-pages.js) |  |
| 38 | Pages & editor | PDF viewer and audio blocks | BS slash "PDF"; EN enable-audio-block | Present | **Present** | R6-E11 ✓ (t-r6-docs.js), R7-X01 ✓ (t-r7.js) |  |
| 39 | Pages & editor | Footnotes | BS inlines/footnote | Present | **Present** | AFF-D05b ✓ (t-aff-doc.js) | Footnotes render; typed [^n] works; no slash item for footnotes. |
| 40 | Pages & editor | Peek view: open a linked doc in a centre overlay (editable) without leaving | EN peek-view-controls.* | Present | **Present** | AFF-D06 ✓ (t-aff-doc.js) | Ctrl+click opens an editable peek editor; Esc closes. |
| 41 | Edgeless whiteboard | Switch the same doc between Page and Edgeless (whiteboard) mode | EN docPrimaryMode, pageMode; BLOG 0.8 | Present | **Present** | AFF-C01 ✓ (t-aff-canvas.js) |  |
| 42 | Edgeless whiteboard | Infinite canvas with zoom and pan (zoom in/out, to 100 %, fit, selection) | EN keyboardShortcuts.zoom*; BS edgeless-zoom-toolbar | Present | **Present** | AFF-C02 ✓ (t-aff-canvas.js) |  |
| 43 | Edgeless whiteboard | Navigator / frame list to jump around the canvas | BS frame-title; BLOG | Present | **Present** | AFF-C02 ✓ (t-aff-canvas.js) |  |
| 44 | Edgeless whiteboard | Shapes (rectangle, ellipse, diamond, triangle, rounded) with fill, border, text | EN editorSettings.edgeless.shape.*; BS gfx/shape | Present | **Present** | AFF-C03 ✓ (t-aff-canvas.js) |  |
| 45 | Edgeless whiteboard | Connectors with arrowheads, labels; straight / elbow / curve; attach to shapes | EN edgeless.connecter.*; BS gfx/connector | Present | **Present** | AFF-C04 ✓ (t-aff-canvas.js) |  |
| 46 | Edgeless whiteboard | Freehand pen and highlighter | EN edgeless.pen; BS gfx/brush | Present | **Present** | AFF-C05 ✓ (t-aff-canvas.js) |  |
| 47 | Edgeless whiteboard | Mind map: insert, add child / sibling nodes, edit nodes on the canvas | BS gfx/mindmap, slash "Mind Map" | Present | **Present** | AFF-C06 ✓ (t-aff-canvas.js) |  |
| 48 | Edgeless whiteboard | Mind map layouts (left / right / radial) and styles | EN edgeless.mind-map.layout.* | Present | **Present** | AFF-C06 ✓ (t-aff-canvas.js) |  |
| 49 | Edgeless whiteboard | Eraser | BS gfx/brush (eraser tool); K | Present | **Present** | AFF-C05 ✓ (t-aff-canvas.js) |  |
| 50 | Edgeless whiteboard | Text element on the canvas | BS blocks/edgeless-text, gfx/text | Present | **Present** | AFF-C03 ✓ (t-aff-canvas.js) |  |
| 51 | Edgeless whiteboard | Sticky notes on the canvas | BS gfx/template (sticker set); K | Present | **Present** | AFF-C03 ✓ (t-aff-canvas.js) |  |
| 52 | Edgeless whiteboard | Images on the canvas | K | Present | **Present** | AFF-C07 ✓ (t-aff-canvas.js) |  |
| 53 | Edgeless whiteboard | Frames (named areas that hold elements) | BS blocks/frame, slash "Frame" | Present | **Present** | AFF-C08 ✓ (t-aff-canvas.js) |  |
| 54 | Edgeless whiteboard | Group / ungroup elements | EN keyboardShortcuts.group/unGroup; BS gfx/group | Present | **Present** | AFF-C09 ✓ (t-aff-canvas.js) |  |
| 55 | Edgeless whiteboard | Align and distribute selected elements | K (element toolbar) | Present | **Present** | AFF-C09 ✓ (t-aff-canvas.js) |  |
| 56 | Edgeless whiteboard | Snapping and alignment guides while moving | K | Present | **Present** | AFF-C10 ✓ (t-aff-canvas.js) |  |
| 57 | Edgeless whiteboard | Layer order (bring to front / send to back) | K | Present | **Present** | AFF-C09 ✓ (t-aff-canvas.js) |  |
| 58 | Edgeless whiteboard | Lock elements | K | Present | **Present** | AFF-C09 ✓ (t-aff-canvas.js) |  |
| 59 | Edgeless whiteboard | Note blocks: doc content placed on the canvas | BS blocks/note, gfx/note; EN edgeless.note.* | Partial | **Present** | AFF-D08 ✓ (t-aff-doc.js) | Builder claim confirmed: board notes follow the page text in Page mode in page order, are edited in place, and “Hide in Page mode” removes one. The doc-body note itself still cannot be split. |
| 60 | Edgeless whiteboard | Template library on the canvas | BS gfx/template | Present | **Present** | AFF-C11 ✓ (t-aff-canvas.js) |  |
| 61 | Edgeless whiteboard | Presentation mode from frames (arrow keys, Esc) | EN cmdk presentation-start; BLOG 0.8 / 0.10 | Present | **Present** | AFF-C08 ✓ (t-aff-canvas.js), AFF-A02 ✓ (t-aff-ai.js) |  |
| 62 | Edgeless whiteboard | Export the canvas or a selection as PNG / SVG / PDF | K | Present | **Present** | AFF-C12 ✓ (t-aff-canvas.js) | PNG, SVG (no scripts) and PDF read back. |
| 63 | Edgeless whiteboard | Multi-select (marquee), copy / paste / duplicate elements | BS edgeless-dragging-area, edgeless-selected-rect | Present | **Present** | AFF-C13 ✓ (t-aff-canvas.js) |  |
| 64 | Edgeless whiteboard | Linked-doc cards and embeds on the canvas | BS embed blocks in edgeless | Present | **Present** | AFF-C07 ✓ (t-aff-canvas.js) |  |
| 65 | Edgeless whiteboard | Insert a frame or group of the canvas into a page (surface reference) | BS blocks/surface-ref; slash "Frame: / Group:"; BLOG 0.10 | Present | **Present** | AFF-C14 ✓ (t-aff-canvas.js) |  |
| 66 | Edgeless whiteboard | Hand / select tools with single-key tool shortcuts | EN keyboardShortcuts.hand/select/pen/shape/connector/note/text | Present | **Present** | AFF-C01 ✓ (t-aff-canvas.js) |  |
| 67 | Edgeless whiteboard | Default style per tool and edgeless theme (light / dark per doc) | EN editorSettings.edgeless.*, page-properties.edgelessTheme | Present | **Present** | AFF-C03 ✓ (t-aff-canvas.js) |  |
| 68 | Edgeless whiteboard | Edgeless docs list; create a new edgeless doc | EN cmdk new-edgeless-page, goto-edgeless-list | Present | **Present** | AFF-C01 ✓ (t-aff-canvas.js) |  |
| 69 | Databases | Database block inside a doc | BS blocks/database, slash "Table View / Kanban View" | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) |  |
| 70 | Databases | Table view | BS data-view view-presets/table | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 71 | Databases | Kanban view grouped by a select property | BS view-presets/kanban | Present | **Present** | R6-D06 ✓ (t-r6-db.js) |  |
| 72 | Databases | Calendar view | BS view-presets/calendar, slash "Calendar View" | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 73 | Databases | Several views of one database; switch between them | K | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 74 | Databases | Property types: text, number, select, multi-select, date, checkbox, link/URL | BS property-presets | Present | **Present** | R6-D01 ✓ (t-r6-db.js) |  |
| 75 | Databases | More property types: image / attachments, progress, created / updated time, created by | BS property-presets image/progress; database properties created-time | Present | **Present** | DB-20 ✓ (t-db.js), DB-23 ✓ (t-db.js), R6-D01 ✓ (t-r6-db.js) |  |
| 76 | Databases | Edit cells in place; add rows | K | Present | **Present** | R6-D02 ✓ (t-r6-db.js), DB-01 ✓ (t-db.js) |  |
| 77 | Databases | Filters with per-type conditions | EN filter.* | Present | **Present** | DB-05 ✓ (t-db.js) |  |
| 78 | Databases | Sorts | K | Present | **Present** | DB-04 ✓ (t-db.js) |  |
| 79 | Databases | Group by a property (table and kanban) | K | Present | **Present** | R6-D05 ✓ (t-r6-db.js), R6-D06 ✓ (t-r6-db.js) |  |
| 80 | Databases | Column management: hide, reorder, resize, rename | K | Present | **Present** | R6-D03 ✓ (t-r6-db.js), R6-D01 ✓ (t-r6-db.js) |  |
| 81 | Databases | Statistics footer (count, empty, sum …) | K | Present | **Present** | R6-D04 ✓ (t-r6-db.js) |  |
| 82 | Databases | Open a row as a full doc with rich content | EN enable-database-attachment-note; K | Present | **Present** | DB-16 ✓ (t-db.js), R6-P06 ✓ (t-r6-pages.js) |  |
| 83 | Databases | Drag kanban cards between groups to change the value | K | Present | **Present** | R6-D06 ✓ (t-r6-db.js) |  |
| 84 | Databases | Linked view: the same database shown in another doc, live | K | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) |  |
| 85 | Databases | Turn a to-do / list selection into a database ("Group as database") | EN keyboardShortcuts.groupDatabase | Present | **Present** | AFF-D07 ✓ (t-aff-doc.js) |  |
| 86 | Databases | Link property pointing at docs (database ↔ docs) | EN page-properties.property.link.tooltips | Present | **Present** | AFF-O03 ✓ (t-aff-org.js) |  |
| 87 | Organisation | Several workspaces: create and switch | EN workspace*, cmdk new-workspace | Present | **Present** | TREE-10 ✓ (t-tree.js) |  |
| 88 | Organisation | Sidebar doc tree: nested docs, move / reorder | EN showLinkedDocInSidebar, explorer | Present | **Present** | AFF-O01 ✓ (t-aff-org.js) | Nesting worked through Move to…; a mouse drag in the sidebar did not nest the page in this run. |
| 89 | Organisation | Folders ("Organize") holding docs, collections and tags | EN rootAppSidebar, explorer | Present | **Present** | AFF-O02 ✓ (t-aff-org.js) |  |
| 90 | Organisation | Favourites | EN cmdk add-to-favourites | Present | **Present** | AFF-O01 ✓ (t-aff-org.js) |  |
| 91 | Organisation | Collections: rule-based groups of docs plus docs added by hand | EN editCollection.*, collection.* | Present | **Present** | AFF-O02 ✓ (t-aff-org.js) |  |
| 92 | Organisation | Tags on docs: add, colour, tag pages listing docs | EN tags.*, page-properties.property.tags | Present | **Present** | AFF-O02 ✓ (t-aff-org.js) |  |
| 93 | Organisation | Trash: restore or delete permanently | EN trashOperation.* | Present | **Present** | R6-P01 ✓ (t-r6-pages.js), TREE-05 ✓ (t-tree.js) |  |
| 94 | Organisation | Today's journal (daily note) with one shortcut | EN journal.*, appendDailyNote | Present | **Present** | AFF-O04 ✓ (t-aff-org.js) | Alt+Shift+J opens today's note (also the sidebar and the palette). |
| 95 | Organisation | Journal calendar: pick a day, previous / next day | EN journal.placeholder | Present | **Present** | AFF-O04 ✓ (t-aff-org.js) |  |
| 96 | Organisation | Journal day lists docs created / updated that day | EN journal.created-today / updated-today | Present | **Present** | AFF-O04 ✓ (t-aff-org.js) | Round-3 B8 fixed: the Daily notes container is no longer listed. |
| 97 | Organisation | All-docs list | EN all-docs.* | Present | **Present** | AFF-O05 ✓ (t-aff-org.js) |  |
| 98 | Organisation | All-docs filters (created / updated, tags, favourited), display options, grouping, saved views | EN filter.*, filter.save-view | Present | **Present** | AFF-O05 ✓ (t-aff-org.js) |  |
| 99 | Organisation | Quick search (Cmd/Ctrl+K): docs, commands, create | EN cmdk.*, quicksearch | Present | **Present** | MISC-17 ✓ (t-misc.js), R6-P09 ✓ (t-r6-pages.js) |  |
| 100 | Organisation | Full-text search with highlighted snippets | K | Present | **Present** | AFF-O05 ✓ (t-aff-org.js) |  |
| 101 | Organisation | Doc properties: typed custom properties on any doc | EN page-properties.* | Present | **Present** | AFF-O03 ✓ (t-aff-org.js) |  |
| 102 | Organisation | Doc info: created, updated, created by, backlinks / outgoing counts | EN page-properties.page-info | Present | **Present** | AFF-O03 ✓ (t-aff-org.js) |  |
| 103 | Organisation | Templates: mark a doc as template, create new docs from it | EN page-properties.property.template, template-list | Present | **Present** | AFF-O06 ✓ (t-aff-org.js) |  |
| 104 | Organisation | Template for journals / new docs | EN template settings | Present | **Present** | AFF-O06 ✓ (t-aff-org.js) |  |
| 105 | Organisation | Duplicate a doc | K | Present | **Present** | AFF-O01 ✓ (t-aff-org.js) |  |
| 106 | Organisation | Move a doc to another workspace | K | Present | **Present** | AFF-O01 ✓ (t-aff-org.js) |  |
| 107 | Organisation | Recent docs | EN cmdk category recent | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) |  |
| 108 | Organisation | Back / forward navigation | EN keyboardShortcuts.goBack/goForward | Present | **Present** | AFF-O01 ✓ (t-aff-org.js) | Browser back / forward (every page has its own address); no in-app back / forward key binding was found. |
| 109 | Organisation | Select several docs in the list for bulk actions (delete, move) | K | Present | **Present** | AFF-O05 ✓ (t-aff-org.js) |  |
| 110 | Organisation | Tabs and split view inside the app | EN multi-tab, split-view | Different by design | **Different by design** | TREE-15 ✓ (t-tree.js) | Browser tabs replace the in-app tab strip. |
| 111 | AI | AI: continue writing | AI "Continue writing" | Present | **Present** | R6-A01 ✓ (t-r6-ai.js), MISC-13 ✓ (t-r6-ai.js) |  |
| 112 | AI | AI: improve writing, fix spelling / grammar, shorter, longer, change tone (whole doc or selection) | AI config | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) |  |
| 113 | AI | AI: translate | AI "Translate to" | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) |  |
| 114 | AI | AI: summarise | AI "Summarize" | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) |  |
| 115 | AI | AI: explain the selection | AI "Explain selection" | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) |  |
| 116 | AI | AI: free prompt / generate (outline, headings, article, brainstorm) from the editor | AI "Generate outline/headings", "Write an article…" | Present | **Present** | R6-A02 ✓ (t-r6-ai.js) |  |
| 117 | AI | AI chat panel about the current doc | EN ai.chat-panel.* | Present | **Present** | AFF-A01 ✓ (t-aff-ai.js) |  |
| 118 | AI | Chat context: pick docs, tags, collections, attachments, whole workspace | EN ai.chat-panel.scope.* | Partial | **Partial** | AFF-A01 ✓ (t-aff-ai.js) | Improved: a text file, other pages, tags and the whole workspace were added as context and reached the prompt (AFF-A01); a text-attachment option is offered (not exercised). Still missing: collections as context and PDF attachments (refused: text only). |
| 119 | AI | Chat history (saved sessions) | EN chat-panel.session.* | Present | **Present** | R8-C01 ✓ (t-r8.js) |  |
| 120 | AI | Result actions: insert, replace, regenerate, discard | AI answer-renderer | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) |  |
| 121 | AI | AI: generate a mind map from a selection | AI "Brainstorm ideas with mind map" | Present | **Present** | AFF-A02 ✓ (t-aff-ai.js) |  |
| 122 | AI | AI: generate a presentation / slides | AI "Generate presentation"; BLOG 0.10 | Present | **Present** | AFF-A02 ✓ (t-aff-ai.js) |  |
| 123 | AI | AI: generate an image | AI "Generate an image" | Present | **Present** | R6-A05 ✓ (t-r6-ai.js) | Through an image-capable own endpoint (local fake API). |
| 124 | AI | AI on images: explain, caption, filters / touch-up | AI "Explain this image", "Generate a caption", "AI image filter" | Partial | **Partial** | AFF-A03 ✓ (t-aff-ai.js) | Describe image (AI) sends the picture and offers the caption; Touch up and filters runs on-device adjustments and styles. No generative image styles. |
| 125 | AI | AI on code: explain, check errors | AI "Explain this code", "Check code error" | Present | **Present** | AFF-A03 ✓ (t-aff-ai.js) |  |
| 126 | AI | AI on the canvas (make it real, expand mind-map node, edgeless actions) | AI edgeless actions-config | Partial | **Partial** | AFF-A04 ✓ (t-aff-ai.js) | Summarise to a sticky, expand a mind-map node, Brainstorm onto the board, Make it real (sandboxed preview), Turn into tasks. Missing: image generation from the canvas. |
| 127 | AI | Bring your own key / provider | EN settings.workspace.byok.* | Present | **Present** | MISC-14 ✓ (t-misc.js), R6-A05 ✓ (t-r6-ai.js) |  |
| 128 | AI | Meeting recording with AI notes (desktop) | EN settings.meetings.*, recording.* | Partial | **Partial** | R6-A05 ✓ (t-r6-ai.js), MISC-15 ✓ (t-r6-ai.js) | Transcribe an attached recording + AI notes; no meeting detection or system-audio capture. |
| 129 | Sharing & collaboration | Share a doc by public link | EN share-menu.ShareWithLink | Present | **Present** | AFF-S01 ✓ (t-aff-share.js) |  |
| 130 | Sharing & collaboration | Read-only public share page (page or edgeless mode) | EN share-page.*, share-menu.ShareMode | Present | **Present** | AFF-S01 ✓ (t-aff-share.js) | A published board now follows edits by itself (~8 s, no Update now). |
| 131 | Sharing & collaboration | Copy link to the doc / to a block | EN share-menu.copy, copy.block | Present | **Present** | AFF-S02 ✓ (t-aff-share.js) |  |
| 132 | Sharing & collaboration | Export Markdown | EN Export | Present | **Present** | R6-P08 ✓ (t-r6-pages.js) |  |
| 133 | Sharing & collaboration | Export HTML | EN Export | Present | **Present** | AFF-S02 ✓ (t-aff-share.js) |  |
| 134 | Sharing & collaboration | Export PDF | EN Export | Present | **Present** | R8-P01 ✓ (t-r8.js), R6-P08 ✓ (t-r6-pages.js) |  |
| 135 | Sharing & collaboration | Export PNG | EN Export | Present | **Present** | AFF-S02 ✓ (t-aff-share.js) |  |
| 136 | Sharing & collaboration | Export a workspace snapshot (zip) | EN Snapshot, enable-snapshot-import-export | Present | **Present** | MISC-09 ✓ (t-misc.js) |  |
| 137 | Sharing & collaboration | Print | EN export.print | Present | **Present** | AFF-S02 ✓ (t-aff-share.js) |  |
| 138 | Sharing & collaboration | Copy the doc as Markdown | EN export.copy-markdown | Present | **Present** | AFF-S02 ✓ (t-aff-share.js) |  |
| 139 | Sharing & collaboration | Import Markdown files | EN import.markdown-files | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) |  |
| 140 | Sharing & collaboration | Import a Markdown ZIP with media files | EN import.markdown-with-media-files | Present | **Present** | AFF-S03 ✓ (t-aff-share.js) |  |
| 141 | Sharing & collaboration | Import from Notion | EN import.notion | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) |  |
| 142 | Sharing & collaboration | Import HTML files | EN import.html-files | Present | **Present** | AFF-S03 ✓ (t-aff-share.js) |  |
| 143 | Sharing & collaboration | Import an Obsidian vault (notes, images, wikilinks) | EN import.obsidian | Present | **Present** | AFF-S03 ✓ (t-aff-share.js) |  |
| 144 | Sharing & collaboration | Import .docx | EN import.docx | Present | **Present** | AFF-S03 ✓ (t-aff-share.js) |  |
| 145 | Sharing & collaboration | Import a snapshot / workspace file | EN import.snapshot, dotaffinefile | Present | **Present** | MISC-09 ✓ (t-misc.js), R7-P11 ✓ (t-r7.js) |  |
| 146 | Sharing & collaboration | Import Bear / OneNote | EN import.bear, onenote | Missing | **Present** | AFF-S03 ✓ (t-aff-share.js) | Builder claim confirmed for Bear (TextBundle ZIP: tags, picture). OneNote is read from its Word (.docx) export through the same .docx importer (AFF-S03); its .mht export was not tested. |
| 147 | Sharing & collaboration | Real-time multi-user editing with live cursors | BS widgets/remote-selection; EN realtime | Partial | **Present** | SPC-02 ✓ (t-r10-spaces.js) | Live cursors and presence avatars, typing arrives in ~1-2 s, same-paragraph concurrent typing merges (round-3 B6 fixed for live sessions). |
| 148 | Sharing & collaboration | Invite members, roles and permissions | EN invitation, workspace members | Present | **Present** | SPC-01 ✓ (t-r10-spaces.js), SPC-07 ✓ (t-r10-spaces.js) | Round-3 B7 fixed (audit log keeps names). B3 (commenter mouse selection) fixed, but commenting in a space throws a page error (bug B1, SPC-05). |
| 149 | Sharing & collaboration | Version history of a doc with restore | EN history.* | Present | **Present** | AFF-S04 ✓ (t-aff-share.js) |  |
| 150 | Sharing & collaboration | Comments on selected text (threads, resolve) | EN comment.*; BS inlines/comment | Present | **Present** | AFF-S04 ✓ (t-aff-share.js) | Local pages. In a shared space the same comment flow throws bug B1 (SPC-05, SPC-08). |
| 151 | Sharing & collaboration | Notifications for mentions / comments | EN notification.* | Present | **Present** | SPC-06 ✓ (t-r10-spaces.js) | Mention notices reach only the mentioned member's Notifications inbox and open the item. Comment-mention notices also arrive (SPC-08), but that test fails on bug B1. |
| 152 | Apps & local-first | Works offline without an account (local-first) | K; README | Present | **Present** | MISC-25 ✓ (t-misc.js) |  |
| 153 | Apps & local-first | Data stored locally and kept across reloads | K | Present | **Present** | MISC-25 ✓ (t-misc.js), AFF-T01 ✓ (t-aff-app.js), AFF-O05 ✓ (t-aff-org.js) |  |
| 154 | Apps & local-first | Sync between devices | EN enableAffineCloudModal; K | Present | **Present** | MISC-26 ✓ (t-misc.js), R8-S01 ✓ (t-r8.js) |  |
| 155 | Apps & local-first | Self-host the server | K (AFFiNE self-host) | Present | **Present** | MISC-26 ✓ (t-misc.js) |  |
| 156 | Apps & local-first | Installable web app that works offline | K | Present | **Present** | PWA-01 ✓ (t-aff-app.js), MISC-27 ✓ (t-misc.js) | The built PWA over http reloads offline from its service-worker cache with the data. |
| 157 | Apps & local-first | Desktop apps (macOS / Windows / Linux) | EN appUpdater, menubar | Native — not testable here | **Native — not testable here** | — | PWA: partial (installed PWA window on Chromium/Edge with window-controls-overlay, Safari macOS Add to Dock; no native menus, tray or app updater). |
| 158 | Apps & local-first | Mobile apps (iOS / Android) | EN mobile.* | Native — not testable here | **Native — not testable here** | — | PWA: partial (installable on Android Chrome and iOS Safari; iOS has no background sync and limited storage). |
| 159 | Apps & local-first | Web clipper (save a web page into a doc) | EN import-clipper.* | Partial | **Present** | AFF-S05 ✓ (t-aff-share.js) | Builder claim confirmed: the bookmarklet on an article page sends the article (not the menu) to a clip dialog; Save makes a doc with absolute links. |
| 160 | Apps & local-first | Local workspace stored as files / folder on disk (desktop) | EN DB_FILE_*, dotaffinefile | Native — not testable here | **Native — not testable here** | — | PWA: partial (File System Access API showDirectoryPicker can keep a folder of files in Chromium/Edge desktop; not in Safari, Firefox or mobile browsers). |
| 161 | Settings & appearance | Colour mode: light / dark / system | EN appearanceSettings.color | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 162 | Settings & appearance | Font style: sans / serif / mono | EN appearanceSettings.fontStyle | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) |  |
| 163 | Settings & appearance | Custom theme editor (edit theme variables) | EN customize-theme.* | Present | **Present** | AFF-T01 ✓ (t-aff-app.js) |  |
| 164 | Settings & appearance | Default width for new pages | EN default-page-width-layout | Present | **Present** | AFF-D02 ✓ (t-aff-doc.js) |  |
| 165 | Settings & appearance | Keyboard shortcuts reference | EN keyboardShortcuts.title | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 166 | Settings & appearance | Display language | EN appearanceSettings.language | Present | **Present** | MISC-23 ✓ (t-misc.js) |  |
| 167 | Settings & appearance | Editor defaults: code-block language, line numbers, wrap | EN default-code-block.* | Present | **Present** | AFF-D02 ✓ (t-aff-doc.js) |  |
| 168 | Settings & appearance | Sidebar: collapse, show linked (sub) docs in the tree | EN showLinkedDocInSidebar | Present | **Present** | AFF-T02 ✓ (t-aff-app.js) |  |
| 169 | Settings & appearance | Works at phone width and in dark mode (mobile web) | K | Present | **Present** | AFF-T03 ✓ (t-aff-app.js), MISC-28 ✓ (t-misc.js) |  |
| 170 | Pages & editor | Switch a linked doc between inline link, card view and embedded view from its toolbar | BS inlines/reference toolbar "Inline view / Card view / Embed view" | Partial | **Present** | AFF-D06 ✓ (t-aff-doc.js) | Builder claim confirmed: Inline → Card → Embed → Inline, switched from each form (card hover bar, embed header). |
| 171 | Edgeless whiteboard | Quick-connect: arrows beside a selected shape add a connected next shape | K (blocksuite edgeless auto-complete) | Present | **Present** | AFF-C04 ✓ (t-aff-canvas.js) |  |
| 172 | Sharing & collaboration | Per-doc collaborators: add workspace members to one doc and set their doc role from the share menu | EN com.affine.share-menu.member-management.* | Missing | **Missing** | SPC-04 ✓ (t-r10-spaces.js) | A space page's Share dialog only publishes to the web; no per-doc members or doc roles (SPC-04 note PER_DOC_MEMBERS=false). |
| 173 | Edgeless whiteboard | Lasso selection tool (draw a free-form loop to select elements) | K (edgeless toolbar) | — | **Missing** | AFF-C15 ✗ (t-aff-canvas.js) | Added this round. The toolbar has Select (marquee) but no lasso tool; L does nothing. |
| 174 | Edgeless whiteboard | Laser pointer while presenting (a fading pointer trail) | K (edgeless toolbar) | — | **Missing** | AFF-C15 ✗ (t-aff-canvas.js) | Added this round. No laser tool on the toolbar or in presentation mode. |

## Changed vs previous report

Statuses in the “Previous” column are round 3.

| # | Feature | Previous | Round 10 | Why |
|---|---|---|---|---|
| 9 | Code block extras: line numbers, wrap toggle (and HTML preview) per block | Present | **Partial** | Line-number and wrap toggles on the code bar (numbers not saved). No HTML preview of an html code block. |
| 30 | Inline dates (Today / Tomorrow / Yesterday / Now) | Present | **Partial** | @today / @tomorrow / @yesterday and slash Today insert date chips; “Now” (current time) is offered neither in the slash menu nor after @ (AFF-D05 ✗). |
| 31 | @ mention a workspace member in a doc | Missing | **Partial** | @ in a space page lists the members (with role) and inserts “@Name”; it is plain text, no chip, sends no notice (SPC-03 ✗) and eats the space before it (bug B2). |
| 59 | Note blocks: doc content placed on the canvas | Partial | **Present** | Builder claim confirmed: board notes follow the page text in Page mode in page order, are edited in place, and “Hide in Page mode” removes one. The doc-body note itself still cannot be split. |
| 146 | Import Bear / OneNote | Missing | **Present** | Builder claim confirmed for Bear (TextBundle ZIP: tags, picture). OneNote is read from its Word (.docx) export through the same .docx importer (AFF-S03); its .mht export was not tested. |
| 147 | Real-time multi-user editing with live cursors | Partial | **Present** | Live cursors and presence avatars, typing arrives in ~1-2 s, same-paragraph concurrent typing merges (round-3 B6 fixed for live sessions). |
| 159 | Web clipper (save a web page into a doc) | Partial | **Present** | Builder claim confirmed: the bookmarklet on an article page sends the article (not the menu) to a clip dialog; Save makes a doc with absolute links. |
| 170 | Switch a linked doc between inline link, card view and embedded view from its toolbar | Partial | **Present** | Builder claim confirmed: Inline → Card → Embed → Inline, switched from each form (card hover bar, embed header). |
| 173 | Lasso selection tool (draw a free-form loop to select elements) | — | **Missing** | Added this round. The toolbar has Select (marquee) but no lasso tool; L does nothing. |
| 174 | Laser pointer while presenting (a fading pointer trail) | — | **Missing** | Added this round. No laser tool on the toolbar or in presentation mode. |

## Checklist changes

- **Added (2):** 173 lasso selection tool, 174 laser pointer while presenting (both Missing). **Removed:** none.

## Bugs

| # | Severity | Bug | Steps | Expected | Actual / evidence |
|---|---|---|---|---|---|
| B1 | Medium | Leaving a page editor in a shared space throws “ReferenceError: linkify is not defined”. | In a shared space, open a page, double-click a word and click the floating Comment button (or otherwise move focus out of the page editor without a re-render). | No error; wiki links in the editor re-linked on blur. | Uncaught error at `js/notes/templates-and-daily-ui.js:58` (focusout handler calls `linkify`, but the file only takes `linkifyDoc` from W11N). Seen for the owner, an editor and a commenter (SPC-03 first run, SPC-05, SPC-08). Not reproduced in local mode, where the page re-renders first. |
| B2 | Low | The member mention picker in a page eats the space typed before “@”. | Space page: type “Ask @Bo”, press Enter on “@Bo Brown”. | “Ask @Bo Brown”. | “Ask@Bo Brown” (SPC-03, note SPACE_BEFORE_MENTION_KEPT=false). |
| B3 | Low | An embedded doc is not listed under “Links to” in the Links panel. | Page with `![[Source doc]]` and a normal `[[page:…]]` link; open the Links panel. | Both docs listed as outgoing links (AFFiNE counts embedded/synced docs as references). | Only the normal link and the web address are listed (AFF-D04, note EMBED_COUNTED_AS_LINK=false). |

## Observations (not scored as bugs)

- Round-3 bugs re-checked: B3 (commenter mouse selection) fixed — a commenter double-clicks a word and gets the Comment button (SPC-05), but see B1; B4 (Ctrl+End in an embed) fixed (AFF-D04); B5 (PNG picture over a line) not re-measured, PNG export works (AFF-S02); B6 (same-paragraph loss) fixed for live sessions (SPC-02); B7 (audit log ids) fixed (SPC-07); B8 (Daily notes container in the journal list) fixed (AFF-O04).
- The eraser removes any element its path crosses; an earlier draft of AFF-C05 crossed a shape and it was erased too (AFFiNE behaves alike). The final test only crosses strokes.
- Figma pastes embed only for real 22-character file keys; short made-up keys stay plain links.
- Changes in a shared space with the live channel arrive in 1–2 s; mention notices in about 2 s.

## PWA column (rows scored N/A or Native)

| # | Feature | Status | PWA |
|---|---|---|---|
| 157 | Desktop apps | Native | partial: an installed PWA window on Chromium/Edge (window-controls-overlay) or Safari macOS; no native menus, tray or updater |
| 158 | Mobile apps | Native | partial: installable on Android Chrome and iOS Safari; iOS lacks background sync |
| 160 | Local workspace as files / folder on disk | Native | partial: File System Access API (showDirectoryPicker) can keep a folder of Markdown files in Chromium/Edge desktop; not Safari, Firefox or mobile |

Row 156 (installable web app that works offline) is Present: the built PWA reloads offline with its data (PWA-01).

## Prioritised gap list

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first.

| Pri | Rows | Gap | Size | Build hint |
|---|---|---|---|---|
| 1 | 150, 151, 148 (B1) | Commenting in a shared space throws `linkify is not defined` | S | Destructure `linkify` from W11N in templates-and-daily-ui.js (or call `W.linkify`). |
| 2 | 31 | Member mentions in docs: a chip, a notice to the member, keep the space before “@” | S–M | Insert `[[member:id|Name]]` from the picker; send the same notice as task-note mentions on page save. |
| 3 | 172 | Per-doc collaborators with doc roles | L | Server-side per-page ACL that overrides the space role; Members section in a space page's Share dialog. |
| 4 | 30 | “Now” (current time) as an inline date | S | Add Now to the @ / slash date menu, stored as `@date(YYYY-MM-DD HH:MM)` and shown in the time format setting. |
| 5 | 9 | HTML preview for html code blocks | S | A Preview toggle on the code bar that renders the block in a sandboxed `srcdoc` iframe with a strict CSP. |
| 6 | 173 | Lasso selection tool on the canvas | M | Tool “lasso” (key L): record a polygon while dragging, select elements whose bounds' centre (or any corner) lies inside it. |
| 7 | 174 | Laser pointer while presenting | S | In presentation mode a Laser toggle draws a fading red trail at the pointer (canvas overlay, not saved). |
| 8 | 126 | Image generation from the canvas | M | “Generate image (AI)” in the element menu using the image-capable own endpoint; insert the result as an image element. |
| 9 | 124 | Generative image styles (clay, anime …) | M | Same image endpoint with style prompts, result inserted under the original picture. |
| 10 | 24 (B3) | Embedded docs in the Links panel | S | Count `![[…]]` as an outgoing link (and a backlink of the source). |
