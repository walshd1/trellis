# Full benchmark: Trellis vs AFFiNE (first audit)

> **Docs and sharing wave update (2026-11-20).** The audit below was first run against `0f54323` (53.0% strict, 59.6% incl.
> partial; 63.8% / 71.4% without the whiteboard rows). The docs and sharing wave (js/docs-*.js, server/src/publish.js) then
> closed or improved 29 rows; those rows now read "Present (fixed)" or "Partial (improved)" in the gap-note column, with the
> wave's own Playwright tests as evidence (DXH, DXP, DXC, DXE, DXK, DXA, DXI, DXO in app/test/docs-*.smoke.js; server
> PUB-S01…S07). The auditor's tests for those rows were re-run against the new tree with the auditor's own runner: the
> checks that asserted a feature was absent now fail because the feature exists — GAP-COLLAB (129, 130, 149, 150), SH-04
> (HTML export), SH-06 (images in a Markdown ZIP), SH-08 (HTML / .docx import) — and SH-10 fails because "Copy link to
> block" now copies an app address (`?docblock=<id>#page-<id>`) instead of an in-doc `#^id` reference (row 131). Every
> other re-run check passed. Scores below are after the wave.
- **Tool:** AFFiNE (affine.pro, github.com/toeverything/AFFiNE): an open-source, local-first knowledge base that combines docs, an edgeless whiteboard and databases, with AI. Behaviour was read from public sources only. No code was copied.
- **Source basis:** docs + code (AFFiNE repository at commit `a2dbbec`, 2026-11-20, sparse clone in `affine/src/affine-repo`, used for behaviour only):
  - **EN:** the shipped UI strings in `packages/frontend/i18n/src/resources/en.json` (2,622 keys, flattened in `src/en-flat.txt`).
  - **BS:** the blocksuite source tree (`blocks/`, `gfx/`, `widgets/`, `inlines/`, `data-view/` names and slash-menu item names).
  - **AI:** the AI action configs (`packages/frontend/core/src/blocksuite/ai/_common/config.ts`, `entries/edgeless/actions-config.ts`).
  - **BLOG:** affine.pro blog posts found by web search (0.8 launch week: frames as slides, presentation; 0.10: doc to slides, frames and groups inserted into pages).
  - **K:** the auditor's own knowledge of the product.
  - docs.affine.pro (and its Mintlify mirror) could not be reached: this session's network does not allow those hosts. The repository strings and code cover the same features.
- **Date:** 2026-11-20 · **Trellis commit:** `0f54323` ("Tested: red team round 6 fixes"), a frozen copy in `fullbench/affine/trellis/` (node_modules symlinked). Nothing in /home/user/trellis was written.
- **Earlier AFFiNE reports:** none. This is the first audit, so the checklist was built from scratch (169 rows, see "Changed vs previous report").
- **How the tests run:**
  - Playwright Chromium, en-US, 1280×860; phone width 400×860 in light and dark. Real mouse and keyboard: typing, double-click selection, drag handles, header drags, file pickers, downloads.
  - The page loads from `file://…/trellis/app/index.html`. Every network host is blocked. The four pinned CDN files are served from node_modules, and their SHA-384 hashes match the app's SRI hashes.
  - Clock pinned to 2026-11-16 10:00. Any page error fails a test.
  - **Real runs:** a real `server/src/server.js` process for sync and self-hosting; the PWA build (`node scripts/build-web.js pwa`, served over HTTP with a service worker and an offline reload); PDFs read back with `pdftotext`; backup ZIPs read back with Python `zipfile`.
  - **AI:** the host model is mocked with `window.claude.use('sample')` (`mockai.js` records every prompt). Own-key, image and speech-to-text calls go to a fake OpenAI-compatible endpoint served by Playwright routes.
- **Tests:** 90 tests, 90 pass. Tests named `GAP-*` (and a few others noted in the table) pass when they confirm that a feature is absent. They are the evidence for Missing rows.
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` writes `results.json` (test id → pass/fail, message, rows).
  - **Report:** `node gen.js` builds the tables. It asserts that every Present row has at least one test and that all of that row's tests passed.
  - **Files:** `lib.js` (harness), `helpers.js`, `t-doc.js`, `t-canvas.js`, `t-db.js`, `t-org.js`, `t-ai.js`, `t-share.js`, `t-app.js`, `t-set.js`, `rows.js` (checklist and statuses), `fixtures/` (Markdown ZIP with media, Notion export, HTML file), `out/` (downloads, screenshots).
- **Mapping:** AFFiNE docs map to Trellis document pages (`page-<id>`, the AFE block editor, js/appflowy-pages.js + js/wave9/11/12 modules). AFFiNE databases map to Trellis projects with user-defined properties and views, embedded in pages through "Linked view" (js/appflowy-db.js). AFFiNE journals map to Trellis daily notes (js/wave11-notes.js), and AFFiNE AI maps to the AI writer and AI chat (js/appflowy-ai.js, js/wave10-ai.js). At the audit Trellis had **no whiteboard** (the only related things were Mermaid diagrams in code blocks and the Zettelkasten link graph); see the update note below for the edgeless build since.
> **Update (edgeless whiteboard build, after the audit).** The 28 "Edgeless whiteboard" rows were rebuilt clean-room
> (js/edgeless*.js, lib/edgeless-model.js, lib/edgeless-geom.js; app/CONTRACT.md "Edgeless whiteboards") and re-scored
> with Trellis's own tests: 25 rows are **Present (fixed)** and 3 **Partial (improved)** (59 note blocks, 64 embeds,
> 65 surface references). Evidence: app/test/edgeless.smoke.js (EDG-xx), app/test/edgeless-sync.smoke.js (EDG-S1 two
> browsers through the real sync server, EDG-S2 malicious boards), app/test/edgeless-model.test.js,
> app/test/edgeless-geom.test.js, app/test/crdt-fields.test.js CF-14. The auditor's GAP-CANVAS test (which passed while the
> canvas was absent) now fails, as it should: the page has an Edgeless switch, the whiteboard module and its actions exist.
> All other rows and observations are the auditor's, unchanged. Score: 113 Present, 24 Partial, 28 Missing
> (68.1 % strict, 75.3 % incl. partial; was 53.0 % / 59.6 %).
- **Tests:** 120 tests, 115 pass. Tests named `GAP-*` (and a few others noted in the table) pass when they confirm that a feature is absent. They are the evidence for Missing rows.
- **Mapping:** AFFiNE docs map to Trellis document pages (`page-<id>`, the AFE block editor, js/appflowy-pages.js + js/wave9/11/12 modules). AFFiNE databases map to Trellis projects with user-defined properties and views, embedded in pages through "Linked view" (js/appflowy-db.js). AFFiNE journals map to Trellis daily notes (js/wave11-notes.js), and AFFiNE AI maps to the AI writer and AI chat (js/appflowy-ai.js, js/wave10-ai.js). Trellis has **no whiteboard**. The only related things are Mermaid diagrams in code blocks and the Zettelkasten link graph. Neither is scored as a canvas.

## Score

| Status | Count |
|---|---|
| Present | 113 |
| Partial | 24 |
| Missing | 28 |
| Present | 112 |
| Partial | 14 |
| Missing | 39 |
| Different by design | 1 |
| N/A (web) | 0 |
| Native — not testable here | 3 |
| **Total rows** | **169** |
| **Coverage** = Present ÷ (all − N/A − Native) | 113 ÷ 166 = **68.1%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (113 + 0.5 × 24) ÷ 166 = **75.3%** |
Without the 28 edgeless-whiteboard rows: 88 ÷ 138 = **63.8%** strict, **71.4%** incl. partial (unchanged: only whiteboard rows moved).
| **Coverage** = Present ÷ (all − N/A − Native) | 112 ÷ 166 = **67.5%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (112 + 0.5 × 14) ÷ 166 = **71.7%** |
Without the 28 edgeless-whiteboard rows: 112 ÷ 138 = **81.2%** strict, **85.9%** incl. partial.

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Pages & editor | 40 | 31 | 5 | 4 | 0 | 0 | 0 | 77.5% | 83.8% |
| Edgeless whiteboard | 28 | 25 | 3 | 0 | 0 | 0 | 0 | 89.3% | 94.6% |
| Databases | 18 | 16 | 1 | 1 | 0 | 0 | 0 | 88.9% | 91.7% |
| Organisation | 24 | 15 | 5 | 3 | 1 | 0 | 0 | 62.5% | 72.9% |
| AI | 18 | 8 | 5 | 5 | 0 | 0 | 0 | 44.4% | 58.3% |
| Sharing & collaboration | 23 | 7 | 3 | 13 | 0 | 0 | 0 | 30.4% | 37.0% |
| Pages & editor | 40 | 35 | 3 | 2 | 0 | 0 | 0 | 87.5% | 91.3% |
| Edgeless whiteboard | 28 | 0 | 1 | 27 | 0 | 0 | 0 | 0.0% | 1.8% |
| Organisation | 24 | 18 | 3 | 2 | 1 | 0 | 0 | 75.0% | 81.3% |
| AI | 18 | 14 | 3 | 1 | 0 | 0 | 0 | 77.8% | 86.1% |
| Sharing & collaboration | 23 | 18 | 1 | 4 | 0 | 0 | 0 | 78.3% | 80.4% |
| Apps & local-first | 9 | 5 | 1 | 0 | 0 | 0 | 3 | 83.3% | 91.7% |
| Settings & appearance | 9 | 6 | 1 | 2 | 0 | 0 | 0 | 66.7% | 72.2% |

## Full table

Test outcome: ✓ = passed. Tests named GAP-* pass when they confirm that a feature is absent; they are evidence for Missing rows. Every Present row's tests passed.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Pages & editor | Create a doc with a title and block body; rename by editing the title; listed in the sidebar | EN cmdk new-page; K | **Present** | DOC-01 ✓ (t-doc.js) |  |
| 2 | Pages & editor | Headings H1–H6 (markdown # … ######, slash "Other headings") | BS slash "Other Headings"; EN keyboardShortcuts.heading | **Partial** | DOC-02 ✓ (t-doc.js) | H1–H3 only (# ## ###, toggle headings H1–H3); #### stays text and the slash menu has no H4–H6. |
| 2 | Pages & editor | Headings H1–H6 (markdown # … ######, slash "Other headings") | BS slash "Other Headings"; EN keyboardShortcuts.heading | **Present** | DOC-02 ✓ (t-doc.js), DXK-01 ✓ (t-docswave.js), DXK-02 ✓ (t-docswave.js) | Present (fixed): H1–H6 by # … ######, slash and Turn into; Ctrl+Alt+1–3 (DXK-01). |
| 3 | Pages & editor | Bulleted, numbered and to-do lists with Tab / Shift+Tab nesting | BS blocks/list; EN | **Present** | DOC-03 ✓ (t-doc.js) |  |
| 4 | Pages & editor | Toggle (collapsible) list / heading | BS list collapse; K | **Present** | DOC-04 ✓ (t-doc.js) |  |
| 5 | Pages & editor | Quote block | BS paragraph quote | **Present** | DOC-04 ✓ (t-doc.js) |  |
| 6 | Pages & editor | Divider (--- shortcut) | BS blocks/divider | **Present** | DOC-04 ✓ (t-doc.js) |  |
| 7 | Pages & editor | Callout block with emoji and colour | BS blocks/callout; EN enable-callout | **Present** | DOC-05 ✓ (t-doc.js) |  |
| 8 | Pages & editor | Code block with language picker, syntax highlighting, copy | BS blocks/code | **Present** | DOC-06 ✓ (t-doc.js) |  |
| 9 | Pages & editor | Code block extras: line numbers, wrap toggle (and HTML preview) per block | EN default-code-block.line-numbers/wrap, code-block-html-preview | **Missing** | SET-06 ✓ (t-set.js) | Code bar has language + copy only. |
| 10 | Pages & editor | Equation block (LaTeX, rendered) | BS blocks/latex, slash "Equation" | **Present** | DOC-07 ✓ (t-doc.js) |  |
| 11 | Pages & editor | Inline equation | BS inlines/latex, slash "Inline equation" | **Present** | DOC-07 ✓ (t-doc.js) |  |
| 12 | Pages & editor | Inline formatting: bold, italic, underline, strike, inline code, link (toolbar + shortcuts + markdown) | EN keyboardShortcuts | **Present** | DOC-08 ✓ (t-doc.js) |  |
| 13 | Pages & editor | Text colour and highlight | BS toolbar; K | **Present** | DOC-08 ✓ (t-doc.js) |  |
| 14 | Pages & editor | Slash (/) menu to insert any block, filtered by typing | BS widgets/slash-menu | **Present** | DOC-09 ✓ (t-doc.js) |  |
| 15 | Pages & editor | Simple table block: insert, type in cells, add / remove rows and columns | BS blocks/table, slash "Table" | **Present** | DOC-10 ✓ (t-doc.js) |  |
| 16 | Pages & editor | Image block: upload, resize, align, caption | BS blocks/image | **Present** | DOC-11 ✓ (t-doc.js) |  |
| 17 | Pages & editor | Attachment (file) block | BS blocks/attachment, slash "Attachment" | **Present** | DOC-11 ✓ (t-doc.js) |  |
| 18 | Pages & editor | Bookmark / link card with title, description and picture | BS blocks/bookmark, slash "Link" | **Partial** | DOC-12 ✓ (t-doc.js) | Card block exists; without a Trellis Sync server it shows only the address (DOC-12). The server-side Open Graph fetch was not exercised here. |
| 19 | Pages & editor | YouTube embed (playable video in the doc) | BS embed-youtube-block, slash "YouTube" | **Missing** | DOC-13 ✓ (t-doc.js) | A pasted YouTube URL stays a plain link; the Video block plays files only. |
| 20 | Pages & editor | Figma, GitHub, Loom and generic iframe embed cards | BS embed-figma/github/loom/iframe-block | **Missing** | DOC-13 ✓ (t-doc.js) | No embed providers; URLs stay links or a plain card. |
| 21 | Pages & editor | Linked doc: inline reference to another doc (@ / [[), click opens it | BS inlines/reference, slash "Linked Doc" | **Present** | DOC-14 ✓ (t-doc.js) |  |
| 22 | Pages & editor | Synced / embedded doc block: another doc shown live inside this one | BS blocks/embed-doc; EN enable-synced-doc-block | **Partial** | DOC-15 ✓ (t-doc.js) | ![[Page]] embeds the source live (updates after edits), but read-only in place; AFFiNE lets you edit the synced doc inline. |
| 23 | Pages & editor | Backlinks: docs that link here | EN page-properties.backlinks | **Present** | DOC-14 ✓ (t-doc.js) |  |
| 24 | Pages & editor | Outgoing links listed for the doc | EN page-properties.outgoing-links | **Partial** | DOC-30 ✓ (t-doc.js) | Only Zettelkasten notes have an "Outgoing links" panel; ordinary pages show backlinks only. |
| 18 | Pages & editor | Bookmark / link card with title, description and picture | BS blocks/bookmark, slash "Link" | **Partial** | DOC-12 ✓ (t-doc.js), DXE-05 ✓ (t-docswave.js) | Partial (improved): with a Trellis Sync server the card shows title, description and image (DXE-05); GitHub links get their own card; without a server it stays a plain link card. |
| 19 | Pages & editor | YouTube embed (playable video in the doc) | BS embed-youtube-block, slash "YouTube" | **Present** | DOC-13 ✓ (t-doc.js), DXE-01 ✓ (t-docswave.js) | Present (fixed): slash Embed or pasting a YouTube address makes a click-to-load player (youtube-nocookie, sandboxed frame) (DXE-01). |
| 20 | Pages & editor | Figma, GitHub, Loom and generic iframe embed cards | BS embed-figma/github/loom/iframe-block | **Present** | DOC-13 ✓ (t-doc.js), DXE-01 ✓ (t-docswave.js), DXE-02 ✓ (t-docswave.js) | Present (fixed): Figma, Loom, Vimeo, maps, Spotify, CodePen players; GitHub cards; generic frames for an allow-list only (DXE-01, DXE-02). |
| 24 | Pages & editor | Outgoing links listed for the doc | EN page-properties.outgoing-links | **Present** | DOC-30 ✓ (t-doc.js), DXK-06 ✓ (t-docswave.js) | Present (fixed): every page has a Links panel (links to pages, tasks, projects, web addresses; links from pages and tasks) (DXK-06). |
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
| 40 | Pages & editor | Peek view: open a linked doc in a centre overlay (editable) without leaving | EN peek-view-controls.* | **Partial** | DOC-28 ✓ (t-doc.js), DOC-31 ✓ (t-doc.js) | Only in Zettelkasten mode: hovering a mention shows a read-only preview (DOC-31); ordinary mode has none (DOC-28); no editable centre peek. |
| 41 | Edgeless whiteboard | Switch the same doc between Page and Edgeless (whiteboard) mode | EN docPrimaryMode, pageMode; BLOG 0.8 | **Present (fixed)** | EDG-01 ✓, EDG-30 ✓ (app/test/edgeless.smoke.js) | The page tool row has a Page / Edgeless switch; the board has one back (page.mode). |
| 42 | Edgeless whiteboard | Infinite canvas with zoom and pan (zoom in/out, to 100 %, fit, selection) | EN keyboardShortcuts.zoom*; BS edgeless-zoom-toolbar | **Present (fixed)** | EDG-03 ✓ (app/test/edgeless.smoke.js) | Wheel / trackpad / space / middle-button pan; Ctrl or pinch wheel zoom 10 %–6,400 %; fit (Shift+1), selection (Shift+2), 100 % (Ctrl+0). |
| 43 | Edgeless whiteboard | Navigator / frame list to jump around the canvas | BS frame-title; BLOG | **Present (fixed)** | EDG-20 ✓ (app/test/edgeless.smoke.js) | Frame navigator panel (jump, reorder) and a minimap. |
| 44 | Edgeless whiteboard | Shapes (rectangle, ellipse, diamond, triangle, rounded) with fill, border, text | EN editorSettings.edgeless.shape.*; BS gfx/shape | **Present (fixed)** | EDG-01 ✓, EDG-10 ✓ (app/test/edgeless.smoke.js) | Rectangle, rounded, ellipse, triangle, diamond; fill, stroke colour, width, solid / dash / dot / none, centred text with font, size, alignment. |
| 45 | Edgeless whiteboard | Connectors with arrowheads, labels; straight / elbow / curve; attach to shapes | EN edgeless.connecter.*; BS gfx/connector | **Present (fixed)** | EDG-11 ✓ (app/test/edgeless.smoke.js) | Attach to element anchors (auto or side midpoints) and follow moves; arrowheads none / arrow / triangle / circle / diamond at either end; labels. |
| 46 | Edgeless whiteboard | Freehand pen and highlighter | EN edgeless.pen; BS gfx/brush | **Present (fixed)** | EDG-12 ✓ (app/test/edgeless.smoke.js) | Smoothed and simplified strokes; the highlighter is wide and translucent. |
| 47 | Edgeless whiteboard | Mind map: insert, add child / sibling nodes, edit nodes on the canvas | BS gfx/mindmap, slash "Mind Map" | **Present (fixed)** | EDG-40 ✓ (app/test/edgeless.smoke.js) | Mind map element: Tab child, Enter sibling, F2 edit, collapse, arrows; every node is its own synced element. |
| 48 | Edgeless whiteboard | Mind map layouts (left / right / radial) and styles | EN edgeless.mind-map.layout.* | **Present (fixed)** | EDG-40 ✓ (app/test/edgeless.smoke.js) | Right / left / balanced / radial layouts; four styles. |
| 49 | Edgeless whiteboard | Eraser | BS gfx/brush (eraser tool); K | **Present (fixed)** | EDG-12 ✓ (app/test/edgeless.smoke.js) | Removes the strokes and elements it passes over in one undo step. |
| 50 | Edgeless whiteboard | Text element on the canvas | BS blocks/edgeless-text, gfx/text | **Present (fixed)** | EDG-10 ✓ (app/test/edgeless.smoke.js) | Plain text drawn as escaped SVG text. |
| 51 | Edgeless whiteboard | Sticky notes on the canvas | BS gfx/template (sticker set); K | **Present (fixed)** | EDG-10 ✓ (app/test/edgeless.smoke.js) | Eight colours. |
| 52 | Edgeless whiteboard | Images on the canvas | K | **Present (fixed)** | EDG-12 ✓ (app/test/edgeless.smoke.js) | Upload, paste and drop; stored as page attachments; SVG files refused. |
| 53 | Edgeless whiteboard | Frames (named areas that hold elements) | BS blocks/frame, slash "Frame" | **Present (fixed)** | EDG-20 ✓ (app/test/edgeless.smoke.js) | Moving a frame moves its contents; rename by the title; "Put in a new frame". |
| 54 | Edgeless whiteboard | Group / ungroup elements | EN keyboardShortcuts.group/unGroup; BS gfx/group | **Present (fixed)** | EDG-21 ✓ (app/test/edgeless.smoke.js) | Ctrl+G / Ctrl+Shift+G. |
| 55 | Edgeless whiteboard | Align and distribute selected elements | K (element toolbar) | **Present (fixed)** | EDG-21 ✓ (app/test/edgeless.smoke.js) |  |
| 56 | Edgeless whiteboard | Snapping and alignment guides while moving | K | **Present (fixed)** | EDG-22 ✓ (app/test/edgeless.smoke.js) | Edges and centres of other elements; optional grid snapping. |
| 57 | Edgeless whiteboard | Layer order (bring to front / send to back) | K | **Present (fixed)** | EDG-21 ✓ (app/test/edgeless.smoke.js) | ] [ Ctrl+] Ctrl+[ and menus. |
| 58 | Edgeless whiteboard | Lock elements | K | **Present (fixed)** | EDG-21 ✓ (app/test/edgeless.smoke.js) | Ctrl+Shift+L; no move, resize, erase or delete. |
| 59 | Edgeless whiteboard | Note blocks: doc content placed on the canvas | BS blocks/note, gfx/note; EN edgeless.note.* | **Partial (improved)** | EDG-30 ✓ (app/test/edgeless.smoke.js) | The page body appears as a note editable in place with the block editor, and notes of their own text; a note cannot be split and notes do not order the Page-mode reading flow. |
| 60 | Edgeless whiteboard | Template library on the canvas | BS gfx/template | **Present (fixed)** | EDG-70 ✓ (app/test/edgeless.smoke.js) | Kanban, flowchart, mind map, retrospective, and templates saved from a selection (synced). |
| 61 | Edgeless whiteboard | Presentation mode from frames (arrow keys, Esc) | EN cmdk presentation-start; BLOG 0.8 / 0.10 | **Present (fixed)** | EDG-50 ✓ (app/test/edgeless.smoke.js) | Frames in navigator order, arrows / Space / Home / End, counter, Esc and an exit button; framesToSlides() for a later ODP export. |
| 62 | Edgeless whiteboard | Export the canvas or a selection as PNG / SVG / PDF | K | **Present (fixed)** | EDG-60 ✓ (app/test/edgeless.smoke.js) | Board, selected frame or selection as PNG (2×) / sanitised SVG / PDF (a page per frame). |
| 63 | Edgeless whiteboard | Multi-select (marquee), copy / paste / duplicate elements | BS edgeless-dragging-area, edgeless-selected-rect | **Present (fixed)** | EDG-02 ✓, EDG-04 ✓ (app/test/edgeless.smoke.js) | Marquee, shift-click, Ctrl+A; copy / cut / paste through the system clipboard (also between boards); Ctrl+D. |
| 64 | Edgeless whiteboard | Linked-doc cards and embeds on the canvas | BS embed blocks in edgeless | **Partial (improved)** | EDG-31 ✓ (app/test/edgeless.smoke.js) | Other pages as linked-doc cards or editable page notes; no web embeds (video, Figma) on the canvas. |
| 65 | Edgeless whiteboard | Insert a frame or group of the canvas into a page (surface reference) | BS blocks/surface-ref; slash "Frame: / Group:"; BLOG 0.10 | **Partial (improved)** | EDG-31 ✓ (app/test/edgeless.smoke.js) | A page can link to a frame or element ([[edgeless:…]] chip opens the board focused there); no live image of the frame inside the page. |
| 66 | Edgeless whiteboard | Hand / select tools with single-key tool shortcuts | EN keyboardShortcuts.hand/select/pen/shape/connector/note/text | **Present (fixed)** | EDG-01 ✓ (app/test/edgeless.smoke.js) | V H S C P (Shift+P) E T N F M with ARIA labels. |
| 67 | Edgeless whiteboard | Default style per tool and edgeless theme (light / dark per doc) | EN editorSettings.edgeless.*, page-properties.edgelessTheme | **Present (fixed)** | EDG-10 ✓, EDG-80 ✓ (app/test/edgeless.smoke.js) | The last style per tool is remembered (per device); each board has its own theme (follows the app / light / dark). |
| 68 | Edgeless whiteboard | Edgeless docs list; create a new edgeless doc | EN cmdk new-edgeless-page, goto-edgeless-list | **Present (fixed)** | EDG-70 ✓ (app/test/edgeless.smoke.js) | Route "Whiteboards" (sidebar, palette) and "New whiteboard". |
| 41 | Edgeless whiteboard | Switch the same doc between Page and Edgeless (whiteboard) mode | EN docPrimaryMode, pageMode; BLOG 0.8 | **Missing** | GAP-CANVAS ✓ (t-canvas.js) | No whiteboard / edgeless mode at all (GAP-CANVAS). |
| 42 | Edgeless whiteboard | Infinite canvas with zoom and pan (zoom in/out, to 100 %, fit, selection) | EN keyboardShortcuts.zoom*; BS edgeless-zoom-toolbar | **Missing** | GAP-CANVAS ✓ (t-canvas.js) | The Zettelkasten graph zooms and pans, but it is a link graph, not a canvas you draw on. |
| 43 | Edgeless whiteboard | Navigator / frame list to jump around the canvas | BS frame-title; BLOG | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 44 | Edgeless whiteboard | Shapes (rectangle, ellipse, diamond, triangle, rounded) with fill, border, text | EN editorSettings.edgeless.shape.*; BS gfx/shape | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 45 | Edgeless whiteboard | Connectors with arrowheads, labels; straight / elbow / curve; attach to shapes | EN edgeless.connecter.*; BS gfx/connector | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 46 | Edgeless whiteboard | Freehand pen and highlighter | EN edgeless.pen; BS gfx/brush | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 47 | Edgeless whiteboard | Mind map: insert, add child / sibling nodes, edit nodes on the canvas | BS gfx/mindmap, slash "Mind Map" | **Partial** | CAN-MERMAID ✓ (t-canvas.js) | Only text-defined: a ```mermaid mindmap code block renders a static diagram (CAN-MERMAID); no node editing on the diagram. |
| 48 | Edgeless whiteboard | Mind map layouts (left / right / radial) and styles | EN edgeless.mind-map.layout.* | **Missing** | CAN-MERMAID ✓ (t-canvas.js) | Mermaid gives one layout; no styles or layout switch. |
| 49 | Edgeless whiteboard | Eraser | BS gfx/brush (eraser tool); K | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 50 | Edgeless whiteboard | Text element on the canvas | BS blocks/edgeless-text, gfx/text | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 51 | Edgeless whiteboard | Sticky notes on the canvas | BS gfx/template (sticker set); K | **Missing** | GAP-CANVAS ✓ (t-canvas.js) | Plane-mode "Stickies" is a separate list of coloured notes, not a canvas element. |
| 52 | Edgeless whiteboard | Images on the canvas | K | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 53 | Edgeless whiteboard | Frames (named areas that hold elements) | BS blocks/frame, slash "Frame" | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 54 | Edgeless whiteboard | Group / ungroup elements | EN keyboardShortcuts.group/unGroup; BS gfx/group | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 55 | Edgeless whiteboard | Align and distribute selected elements | K (element toolbar) | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 56 | Edgeless whiteboard | Snapping and alignment guides while moving | K | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 57 | Edgeless whiteboard | Layer order (bring to front / send to back) | K | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 58 | Edgeless whiteboard | Lock elements | K | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 59 | Edgeless whiteboard | Note blocks: doc content placed on the canvas | BS blocks/note, gfx/note; EN edgeless.note.* | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 60 | Edgeless whiteboard | Template library on the canvas | BS gfx/template | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 61 | Edgeless whiteboard | Presentation mode from frames (arrow keys, Esc) | EN cmdk presentation-start; BLOG 0.8 / 0.10 | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 62 | Edgeless whiteboard | Export the canvas or a selection as PNG / SVG / PDF | K | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 63 | Edgeless whiteboard | Multi-select (marquee), copy / paste / duplicate elements | BS edgeless-dragging-area, edgeless-selected-rect | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 64 | Edgeless whiteboard | Linked-doc cards and embeds on the canvas | BS embed blocks in edgeless | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 65 | Edgeless whiteboard | Insert a frame or group of the canvas into a page (surface reference) | BS blocks/surface-ref; slash "Frame: / Group:"; BLOG 0.10 | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 66 | Edgeless whiteboard | Hand / select tools with single-key tool shortcuts | EN keyboardShortcuts.hand/select/pen/shape/connector/note/text | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 67 | Edgeless whiteboard | Default style per tool and edgeless theme (light / dark per doc) | EN editorSettings.edgeless.*, page-properties.edgelessTheme | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
| 68 | Edgeless whiteboard | Edgeless docs list; create a new edgeless doc | EN cmdk new-edgeless-page, goto-edgeless-list | **Missing** | GAP-CANVAS ✓ (t-canvas.js) |  |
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
| 85 | Databases | Turn a to-do / list selection into a database ("Group as database") | EN keyboardShortcuts.groupDatabase | **Missing** | DB-08 ✓ (t-db.js) | Block menu has no "turn into database". |
| 86 | Databases | Link property pointing at docs (database ↔ docs) | EN page-properties.property.link.tooltips | **Partial** | DB-09 ✓ (t-db.js) | Relation (to rows) and URL properties exist; no property that links rows to pages. |
| 87 | Organisation | Several workspaces: create and switch | EN workspace*, cmdk new-workspace | **Present** | ORG-01 ✓ (t-org.js) |  |
| 88 | Organisation | Sidebar doc tree: nested docs, move / reorder | EN showLinkedDocInSidebar, explorer | **Present** | ORG-02 ✓ (t-org.js) |  |
| 89 | Organisation | Folders ("Organize") holding docs, collections and tags | EN rootAppSidebar, explorer | **Partial** | ORG-02 ✓ (t-org.js) | Pages nest under pages (a parent page acts as a folder); no folder object that can also hold collections or tags. |
| 90 | Organisation | Favourites | EN cmdk add-to-favourites | **Present** | ORG-03 ✓ (t-org.js) |  |
| 91 | Organisation | Collections: rule-based groups of docs plus docs added by hand | EN editCollection.*, collection.* | **Partial** | ORG-09 ✓ (t-org.js) | Saved searches (pinned in the sidebar) give rule-based collections of pages; docs cannot be added by hand. |
| 89 | Organisation | Folders ("Organize") holding docs, collections and tags | EN rootAppSidebar, explorer | **Present** | ORG-02 ✓ (t-org.js), DXO-04 ✓ (t-docswave.js) | Present (fixed): folder records in the sidebar hold docs, collections and sub-folders (DXO-04). Tags on ordinary pages remain row 92. |
| 91 | Organisation | Collections: rule-based groups of docs plus docs added by hand | EN editCollection.*, collection.* | **Present** | ORG-09 ✓ (t-org.js), DXO-01 ✓ (t-docswave.js) | Present (fixed): collections with docs (and tasks) added by hand (DXO-01); saved searches stay the rule-based kind. |
| 92 | Organisation | Tags on docs: add, colour, tag pages listing docs | EN tags.*, page-properties.property.tags | **Partial** | ORG-10 ✓ (t-org.js) | Only Zettelkasten notes have tags (#tags / front matter, tag page); ordinary pages have no tags. |
| 93 | Organisation | Trash: restore or delete permanently | EN trashOperation.* | **Present** | ORG-04 ✓ (t-org.js) |  |
| 94 | Organisation | Today's journal (daily note) with one shortcut | EN journal.*, appendDailyNote | **Present** | ORG-05 ✓ (t-org.js) |  |
| 95 | Organisation | Journal calendar: pick a day, previous / next day | EN journal.placeholder | **Present** | ORG-05 ✓ (t-org.js) |  |
| 96 | Organisation | Journal day lists docs created / updated that day | EN journal.created-today / updated-today | **Missing** | ORG-06 ✓ (t-org.js) | Daily pages list tasks planned / completed that day, not docs. |
| 97 | Organisation | All-docs list | EN all-docs.* | **Present** | ORG-07 ✓ (t-org.js) |  |
| 98 | Organisation | All-docs filters (created / updated, tags, favourited), display options, grouping, saved views | EN filter.*, filter.save-view | **Partial** | ORG-07 ✓ (t-org.js) | The list itself has no controls; the search query language (in:pages, title:, created:, modified:) and saved searches filter docs. |
| 98 | Organisation | All-docs filters (created / updated, tags, favourited), display options, grouping, saved views | EN filter.*, filter.save-view | **Partial** | ORG-07 ✓ (t-org.js), DXO-02 ✓ (t-docswave.js) | Partial (improved): All docs has filters (text, created / edited within, favourite, collection, folder), grouping, sort, list / grid (DXO-02); filters persist per device but cannot be saved as named views. |
| 99 | Organisation | Quick search (Cmd/Ctrl+K): docs, commands, create | EN cmdk.*, quicksearch | **Present** | ORG-08 ✓ (t-org.js) |  |
| 100 | Organisation | Full-text search with highlighted snippets | K | **Present** | ORG-08 ✓ (t-org.js) |  |
| 101 | Organisation | Doc properties: typed custom properties on any doc | EN page-properties.* | **Missing** | ORG-15 ✓ (t-org.js) | Pages have icon, cover, favourite, full width and lock only. |
| 102 | Organisation | Doc info: created, updated, created by, backlinks / outgoing counts | EN page-properties.page-info | **Partial** | ORG-12 ✓ (t-org.js) | More shows "Edited … · N words"; no created date or link counts in one panel (backlinks are listed under the page). |
| 103 | Organisation | Templates: mark a doc as template, create new docs from it | EN page-properties.property.template, template-list | **Present** | ORG-11 ✓ (t-org.js) |  |
| 104 | Organisation | Template for journals / new docs | EN template settings | **Present** | ORG-11 ✓ (t-org.js) |  |
| 105 | Organisation | Duplicate a doc | K | **Present** | ORG-12 ✓ (t-org.js) |  |
| 106 | Organisation | Move a doc to another workspace | K | **Present** | ORG-01 ✓ (t-org.js) |  |
| 107 | Organisation | Recent docs | EN cmdk category recent | **Present** | ORG-03 ✓ (t-org.js) |  |
| 108 | Organisation | Back / forward navigation | EN keyboardShortcuts.goBack/goForward | **Present** | ORG-13 ✓ (t-org.js) |  |
| 109 | Organisation | Select several docs in the list for bulk actions (delete, move) | K | **Missing** | ORG-15 ✓ (t-org.js) |  |
| 109 | Organisation | Select several docs in the list for bulk actions (delete, move) | K | **Present** | ORG-15 ✓ (t-org.js), DXO-03 ✓ (t-docswave.js) | Present (fixed): checkboxes in All docs; bulk favourite, add to collection, move to folder, export ZIP, move to Trash (DXO-03). |
| 110 | Organisation | Tabs and split view inside the app | EN multi-tab, split-view | **Different by design** | ORG-14 ✓ (t-org.js) | Every page has its own URL, so browser tabs / windows replace the in-app tab strip (ORG-14). |
| 111 | AI | AI: continue writing | AI "Continue writing" | **Present** | AI-01 ✓ (t-ai.js) |  |
| 112 | AI | AI: improve writing, fix spelling / grammar, shorter, longer, change tone (whole doc or selection) | AI config | **Present** | AI-01 ✓ (t-ai.js), AI-02 ✓ (t-ai.js) |  |
| 113 | AI | AI: translate | AI "Translate to" | **Present** | AI-03 ✓ (t-ai.js) |  |
| 114 | AI | AI: summarise | AI "Summarize" | **Present** | AI-01 ✓ (t-ai.js) |  |
| 115 | AI | AI: explain the selection | AI "Explain selection" | **Present** | AI-01 ✓ (t-ai.js) |  |
| 116 | AI | AI: free prompt / generate (outline, headings, article, brainstorm) from the editor | AI "Generate outline/headings", "Write an article…" | **Partial** | AI-04 ✓ (t-ai.js) | Free prompt works from the page AI writer (Ctrl+J), but the slash item "Ask AI" does nothing on document pages (it only opens the task-drawer writer) — AI-04. |
| 117 | AI | AI chat panel about the current doc | EN ai.chat-panel.* | **Partial** | AI-05 ✓ (t-ai.js) | AI chat route answers over pages / tasks (page text is sent as context), but there is no chat beside the open doc scoped to it. |
| 118 | AI | Chat context: pick docs, tags, collections, attachments, whole workspace | EN ai.chat-panel.scope.* | **Partial** | AI-05 ✓ (t-ai.js) | Sources: Everything, loose tasks, reference notes, pages; no per-doc / tag / collection / attachment picks. |
| 119 | AI | Chat history (saved sessions) | EN chat-panel.session.* | **Present** | AI-05 ✓ (t-ai.js) |  |
| 120 | AI | Result actions: insert, replace, regenerate, discard | AI answer-renderer | **Present** | AI-01 ✓ (t-ai.js), AI-02 ✓ (t-ai.js) | No "continue in chat" hand-off. |
| 121 | AI | AI: generate a mind map from a selection | AI "Brainstorm ideas with mind map" | **Missing** | GAP-AI ✓ (t-ai.js) |  |
| 122 | AI | AI: generate a presentation / slides | AI "Generate presentation"; BLOG 0.10 | **Missing** | GAP-AI ✓ (t-ai.js) |  |
| 123 | AI | AI: generate an image | AI "Generate an image" | **Partial** | AI-06 ✓ (t-ai.js) | Works in the task-notes writer with an image-capable own-key endpoint; not offered on document pages (AI-06). |
| 124 | AI | AI on images: explain, caption, filters / touch-up | AI "Explain this image", "Generate a caption", "AI image filter" | **Missing** | GAP-AI ✓ (t-ai.js) |  |
| 125 | AI | AI on code: explain, check errors | AI "Explain this code", "Check code error" | **Missing** | GAP-AI ✓ (t-ai.js) |  |
| 126 | AI | AI on the canvas (make it real, expand mind-map node, edgeless actions) | AI edgeless actions-config | **Missing** | GAP-AI ✓ (t-ai.js) | No canvas. |
| 127 | AI | Bring your own key / provider | EN settings.workspace.byok.* | **Present** | AI-06 ✓ (t-ai.js) |  |
| 128 | AI | Meeting recording with AI notes (desktop) | EN settings.meetings.*, recording.* | **Partial** | AI-07 ✓ (t-ai.js) | Transcribe an attached recording and write AI meeting notes + action items on a task (AI-07); no automatic meeting detection or system-audio capture. |
| 129 | Sharing & collaboration | Share a doc by public link | EN share-menu.ShareWithLink | **Missing** | GAP-COLLAB ✓ (t-share.js) |  |
| 130 | Sharing & collaboration | Read-only public share page (page or edgeless mode) | EN share-page.*, share-menu.ShareMode | **Missing** | GAP-COLLAB ✓ (t-share.js) |  |
| 131 | Sharing & collaboration | Copy link to the doc / to a block | EN share-menu.copy, copy.block | **Partial** | SH-10 ✓ (t-share.js) | Block menu copies an in-doc reference (#^id); no copyable URL to a page or block. |
| 132 | Sharing & collaboration | Export Markdown | EN Export | **Present** | SH-01 ✓ (t-share.js) |  |
| 133 | Sharing & collaboration | Export HTML | EN Export | **Missing** | SH-04 ✓ (t-share.js) | Pages export Markdown, ZIP (with sub-pages), PDF, print; no HTML. |
| 134 | Sharing & collaboration | Export PDF | EN Export | **Present** | SH-02 ✓ (t-share.js) |  |
| 135 | Sharing & collaboration | Export PNG | EN Export | **Missing** | SH-04 ✓ (t-share.js) |  |
| 136 | Sharing & collaboration | Export a workspace snapshot (zip) | EN Snapshot, enable-snapshot-import-export | **Present** | SH-05 ✓ (t-share.js) | Full backup ZIP (backup.json + files) of every workspace. |
| 137 | Sharing & collaboration | Print | EN export.print | **Present** | SH-03 ✓ (t-share.js) |  |
| 138 | Sharing & collaboration | Copy the doc as Markdown | EN export.copy-markdown | **Missing** | SH-04 ✓ (t-share.js) |  |
| 139 | Sharing & collaboration | Import Markdown files | EN import.markdown-files | **Present** | SH-06 ✓ (t-share.js) |  |
| 140 | Sharing & collaboration | Import a Markdown ZIP with media files | EN import.markdown-with-media-files | **Partial** | SH-06 ✓ (t-share.js) | ZIP pages import, but images inside the ZIP are dropped (link left as a relative path) — SH-06. |
| 141 | Sharing & collaboration | Import from Notion | EN import.notion | **Present** | SH-07 ✓ (t-share.js) | Takes Notion's "Markdown & CSV" export (pages, nesting, CSV databases as projects); AFFiNE takes the HTML export. |
| 142 | Sharing & collaboration | Import HTML files | EN import.html-files | **Missing** | SH-08 ✓ (t-share.js) |  |
| 143 | Sharing & collaboration | Import an Obsidian vault (notes, images, wikilinks) | EN import.obsidian | **Partial** | SH-09 ✓ (t-share.js) | Works only through the Zettelkasten slip-box import (notes + images + wikilinks); not into ordinary pages. |
| 144 | Sharing & collaboration | Import .docx | EN import.docx | **Missing** | SH-08 ✓ (t-share.js) |  |
| 145 | Sharing & collaboration | Import a snapshot / workspace file | EN import.snapshot, dotaffinefile | **Present** | SH-05 ✓ (t-share.js) |  |
| 146 | Sharing & collaboration | Import Bear / OneNote | EN import.bear, onenote | **Missing** | GAP-IMPORT ✓ (t-share.js) |  |
| 147 | Sharing & collaboration | Real-time multi-user editing with live cursors | BS widgets/remote-selection; EN realtime | **Missing** | GAP-COLLAB ✓ (t-share.js) | Sync merges blocks between devices but is not live co-editing; no presence cursors. |
| 148 | Sharing & collaboration | Invite members, roles and permissions | EN invitation, workspace members | **Missing** | GAP-COLLAB ✓ (t-share.js) | Single-user app. |
| 149 | Sharing & collaboration | Version history of a doc with restore | EN history.* | **Missing** | GAP-COLLAB ✓ (t-share.js) | No page versions (only whole-data recovery snapshots before imports). |
| 150 | Sharing & collaboration | Comments on selected text (threads, resolve) | EN comment.*; BS inlines/comment | **Missing** | GAP-COLLAB ✓ (t-share.js) | Tasks have comments; pages do not. |
| 151 | Sharing & collaboration | Notifications for mentions / comments | EN notification.* | **Missing** | DOC-29 ✓ (t-doc.js) |  |
| 116 | AI | AI: free prompt / generate (outline, headings, article, brainstorm) from the editor | AI "Generate outline/headings", "Write an article…" | **Present** | AI-04 ✓ (t-ai.js), DXA-01 ✓ (t-docswave.js) | Present (fixed): slash "Ask AI" opens the page writer on document pages (DXA-01). |
| 117 | AI | AI chat panel about the current doc | EN ai.chat-panel.* | **Present** | AI-05 ✓ (t-ai.js), DXA-02 ✓ (t-docswave.js) | Present (fixed): AI chat panel beside the open page, scoped to it (DXA-02). |
| 118 | AI | Chat context: pick docs, tags, collections, attachments, whole workspace | EN ai.chat-panel.scope.* | **Partial** | AI-05 ✓ (t-ai.js), DXA-02 ✓ (t-docswave.js) | Partial (improved): context chips for this page, other pages, a tag's tasks and a collection (DXA-02); no attachment pick. |
| 121 | AI | AI: generate a mind map from a selection | AI "Brainstorm ideas with mind map" | **Present** | GAP-AI ✓ (t-ai.js), DXA-05 ✓ (t-docswave.js) | Present (fixed): "Mind map (AI)" → Mermaid mindmap block or bulleted outline (DXA-05). |
| 122 | AI | AI: generate a presentation / slides | AI "Generate presentation"; BLOG 0.10 | **Present** | GAP-AI ✓ (t-ai.js), DXA-06 ✓ (t-docswave.js) | Present (fixed): "Slides (AI)" → a slides sub-page exportable as a self-contained HTML deck or Markdown (DXA-06). |
| 123 | AI | AI: generate an image | AI "Generate an image" | **Present** | AI-06 ✓ (t-ai.js), DXA-07 ✓ (t-docswave.js) | Present (fixed): Generate image offered on document pages too (DXA-07). |
| 124 | AI | AI on images: explain, caption, filters / touch-up | AI "Explain this image", "Generate a caption", "AI image filter" | **Partial** | GAP-AI ✓ (t-ai.js), DXA-03 ✓ (t-docswave.js) | Partial (improved): "Describe image (AI)" on image blocks inserts a caption (DXA-03); no AI image filters. |
| 125 | AI | AI on code: explain, check errors | AI "Explain this code", "Check code error" | **Present** | GAP-AI ✓ (t-ai.js), DXA-03 ✓ (t-docswave.js) | Present (fixed): "Explain code (AI)" and "Find errors (AI)" on code blocks (DXA-03/04). |
| 129 | Sharing & collaboration | Share a doc by public link | EN share-menu.ShareWithLink | **Present** | GAP-COLLAB ✗ (t-share.js), DXP-01 ✓ (t-docswave.js) | Present (fixed): Share and publish → unguessable public link on the user's Trellis Sync server; unpublish, new link, expiry (DXP-01, PUB-S01/S03/S04). Without a server: standalone HTML (DXP-04). |
| 130 | Sharing & collaboration | Read-only public share page (page or edgeless mode) | EN share-page.*, share-menu.ShareMode | **Present** | GAP-COLLAB ✗ (t-share.js), DXP-01 ✓ (t-docswave.js) | Present (fixed): read-only public page rendered by the server's strict renderer, no scripts (DXP-01, PUB-S02). Page mode only (no canvas). |
| 131 | Sharing & collaboration | Copy link to the doc / to a block | EN share-menu.copy, copy.block | **Present** | SH-10 ✗ (t-share.js), DXK-04 ✓ (t-docswave.js) | Present (fixed): Copy link to page / to block gives an app address that opens the page and scrolls to the block (DXK-04). |
| 133 | Sharing & collaboration | Export HTML | EN Export | **Present** | SH-04 ✗ (t-share.js), DXP-04 ✓ (t-docswave.js) | Present (fixed): Export as standalone HTML (DXP-04). |
| 135 | Sharing & collaboration | Export PNG | EN Export | **Missing** | SH-04 ✗ (t-share.js) |  |
| 138 | Sharing & collaboration | Copy the doc as Markdown | EN export.copy-markdown | **Present** | SH-04 ✗ (t-share.js), DXI-05 ✓ (t-docswave.js) | Present (fixed): More → Copy as Markdown (DXI-05). |
| 139 | Sharing & collaboration | Import Markdown files | EN import.markdown-files | **Present** | SH-06 ✗ (t-share.js) |  |
| 140 | Sharing & collaboration | Import a Markdown ZIP with media files | EN import.markdown-with-media-files | **Present** | SH-06 ✗ (t-share.js), DXI-01 ✓ (t-docswave.js) | Present (fixed): images inside a Markdown ZIP are kept as images (DXI-01). |
| 142 | Sharing & collaboration | Import HTML files | EN import.html-files | **Present** | SH-08 ✗ (t-share.js), DXI-02 ✓ (t-docswave.js) | Present (fixed): HTML import into pages, sanitised (DXI-02). |
| 143 | Sharing & collaboration | Import an Obsidian vault (notes, images, wikilinks) | EN import.obsidian | **Present** | SH-09 ✓ (t-share.js), DXI-04 ✓ (t-docswave.js) | Present (fixed): Obsidian vaults into ordinary pages (folders, wikilinks, images, tags) (DXI-04). |
| 144 | Sharing & collaboration | Import .docx | EN import.docx | **Present** | SH-08 ✗ (t-share.js), DXI-03 ✓ (t-docswave.js) | Present (fixed): .docx import with a pure-JS reader (DXI-03). |
| 147 | Sharing & collaboration | Real-time multi-user editing with live cursors | BS widgets/remote-selection; EN realtime | **Missing** | GAP-COLLAB ✗ (t-share.js) | Sync merges blocks between devices but is not live co-editing; no presence cursors. |
| 148 | Sharing & collaboration | Invite members, roles and permissions | EN invitation, workspace members | **Missing** | GAP-COLLAB ✗ (t-share.js) | Single-user app. |
| 149 | Sharing & collaboration | Version history of a doc with restore | EN history.* | **Present** | GAP-COLLAB ✗ (t-share.js), DXH-01 ✓ (t-docswave.js), DXH-02 ✓ (t-docswave.js), DXH-03 ✓ (t-docswave.js) | Present (fixed): automatic page versions, block diff, restore as a new version, synced through the server's blob store (DXH-01…03). |
| 150 | Sharing & collaboration | Comments on selected text (threads, resolve) | EN comment.*; BS inlines/comment | **Present** | GAP-COLLAB ✗ (t-share.js), DXC-01 ✓ (t-docswave.js), DXC-02 ✓ (t-docswave.js), DXC-03 ✓ (t-docswave.js) | Present (fixed): comments on selected text with threads, edit, resolve / reopen, anchors that survive edits (DXC-01…03). |
| 151 | Sharing & collaboration | Notifications for mentions / comments | EN notification.* | **Partial** | DOC-29 ✓ (t-doc.js), DXC-01 ✓ (t-docswave.js), DXC-03 ✓ (t-docswave.js) | Partial (improved): every new comment / mention emits a trellis:notify event; a mention arriving from another device raises a system notification (DXC-01, DXC-03); no notification inbox. |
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
| 163 | Settings & appearance | Custom theme editor (edit theme variables) | EN customize-theme.* | **Partial** | SET-03 ✓ (t-set.js) | A theme file can be imported / exported; no in-app editor for the variables. |
| 164 | Settings & appearance | Default width for new pages | EN default-page-width-layout | **Missing** | SET-06 ✓ (t-set.js) |  |
| 165 | Settings & appearance | Keyboard shortcuts reference | EN keyboardShortcuts.title | **Present** | SET-04 ✓ (t-set.js) | Trellis also lets you rebind them. |
| 166 | Settings & appearance | Display language | EN appearanceSettings.language | **Present** | SET-05 ✓ (t-set.js) |  |
| 167 | Settings & appearance | Editor defaults: code-block language, line numbers, wrap | EN default-code-block.* | **Missing** | SET-06 ✓ (t-set.js) |  |
| 168 | Settings & appearance | Sidebar: collapse, show linked (sub) docs in the tree | EN showLinkedDocInSidebar | **Present** | SET-07 ✓ (t-set.js) |  |
| 169 | Settings & appearance | Works at phone width and in dark mode (mobile web) | K | **Present** | APP-05 ✓ (t-app.js) |  |

## Changed vs previous report

There is no previous AFFiNE report, so no status changed. The checklist was built for this audit:
- **Coverage of the brief:** every area the brief lists is covered: pages and blocks, the edgeless canvas, databases, organisation, AI, sharing and collaboration, apps and local-first, settings.
- **Rows added from AFFiNE's own strings and code, beyond the brief:** H4–H6 (2), code-block line numbers and wrap (9), footnotes (39), PDF and audio blocks (38), peek view (40), doc icons (37), the edgeless tool rows (49–68), "Group as database" (85), the doc link property (86), folders (89), journal created/updated lists (96), doc info (102), bulk selection (109), tabs and split view (110), AI on images and code (124–125), BYOK (127), meeting notes (128), Copy as Markdown (138), the docx / Obsidian / Bear / OneNote importers (143–146), notifications (151), web clipper (159), local file storage (160), theme editor (163), default page width (164), editor defaults (167).
- **Rows merged:**
  - Collaboration: invites, members and roles are one row (148).
  - Exports: Markdown, HTML, PDF, PNG and snapshot are one row each.
- **Rows left out:** paid plans, AFFiNE Cloud account, billing, the integration catalogue (calendar subscriptions, Readwise), telemetry, and experimental flags with no user-facing behaviour.

## Observations (bugs and limits found while testing)

1. **Slash "Ask AI" does nothing on document pages** (AI-04). The item is registered in every AFE editor, but its handler only opens the task-drawer writer (`openForDrawer`), so on a page nothing happens. The page AI writer (toolbar button or Ctrl+J) works. Size S.
2. **Image generation only in task notes** (AI-06). The page writer never shows "Generate image", even with an image-capable endpoint, because the button needs `tgt.taskId`. Size S.
3. **Markdown ZIP import drops images** (SH-06). `importFiles` keeps only `.md` and `.csv` entries, so `![bed](images/bed.png)` is left pointing at a missing relative path. Size S.
4. **"Copy link to block" copies only `#^id`** (SH-10). That text works as an in-doc reference but is not a URL that opens the page from elsewhere. There is no "copy link to page". Size S.
5. **Headings H4–H6 are absent:** `####` stays literal text (DOC-02).
6. Not a bug, and outside the score: the Plane-mode "Stickies" page is a list of coloured notes, not canvas stickies. Mermaid `mindmap` code blocks render static mind maps; row 47 is Partial because of that.

## Prioritised gap list

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Each spec describes the reference behaviour so builders can implement it clean-room.

| Prio | Gap (rows) | Size | Reference behaviour to build |
|---|---|---|---|
| 1 | **Done (edgeless build).** **Edgeless canvas core** (41, 42, 66, 63, 52, 50) | L | Each doc has a second mode, Edgeless: an infinite 2-D surface with pan (space-drag, hand tool, trackpad), wheel / pinch zoom (about 10 %–6400 %), and zoom to fit / 100 % / selection. A bottom toolbar holds Select (V), Hand (H), Note (N), Pen (P), Eraser (E), Shape (S), Connector (C), Text (T), Frame (F) and Mind map (M). Elements are stored in the doc (sync like blocks) with x, y, w, h, rotation, z-index. Marquee and shift-click multi-select; copy, paste and duplicate with an offset; Delete; undo/redo. Images are dropped or pasted onto the canvas. |
| 2 | **Done (edgeless build).** **Shapes, connectors, pen, eraser** (44, 45, 46, 49) | L | **Shapes:** rectangle, rounded rectangle, ellipse, diamond, triangle. Each has fill, stroke colour, stroke width and style (solid / dash / none), and centred editable text with font, size and alignment. **Connectors:** straight / elbow / curved lines that attach to shape anchors and follow them when shapes move. They have start and end arrowheads (none / arrow / triangle / circle / diamond) and an editable label at the midpoint. **Pen and highlighter:** freehand strokes with colour and thickness, smoothed; the highlighter is translucent. **Eraser:** removes the strokes or elements it passes over. |
| 3 | **Done (edgeless build).** **Arrange: frames, groups, align, snap, layers, lock** (53, 54, 55, 56, 57, 58, 43) | M | **Frames:** named rectangles that own the elements inside them and move with them. A frame navigator panel lists frames and jumps to each. **Grouping:** Ctrl+G groups, Ctrl+Shift+G ungroups. The selection toolbar aligns (left / centre / right / top / middle / bottom) and distributes evenly. While dragging, guides snap to other elements' edges and centres. Layer order: bring forward / to front, send backward / to back. Lock prevents move, resize and delete until unlocked. |
| 4 | **Partly done (edgeless build): no note split or reading-flow order, no live surface-reference image.** **Note blocks and page ↔ canvas** (59, 64, 65, 68) | L | In Edgeless mode the doc's page content appears as one or more **note** cards (editable rich text, background, border, shadow). A note can be split, and notes order the Page-mode reading flow. Linked docs and embeds drop onto the canvas as cards. A frame or group can be referenced from a page as a live image block (surface reference). Ctrl+K offers "New edgeless" and an edgeless list. |
| 5 | **Done (edgeless build).** **Mind maps** (47, 48) | M | Insert a mind map on the canvas: a root node; Tab adds a child, Enter a sibling; drag to re-parent; collapse branches. Layout left / right / radial; a few colour styles; the map moves as one element. Should reuse the shape/connector renderer from gap 2. |
| 6 | **Done (edgeless build).** **Presentation from frames** (61) | M | "Start presentation" goes full-screen and fits the first frame. Arrow keys / click move frame by frame in navigator order; Esc exits. Frames can be reordered in the navigator. |
| 7 | **Partly done (edgeless build): the canvas exports; a Page-mode doc as one long PNG does not.** **Export canvas and doc as image** (62, 135) | M | Export the whole canvas, a frame or the selection as PNG (scale 1×/2×) or SVG; a frame can also go to PDF. A doc in Page mode exports as one long PNG. |
| 1 | **Edgeless canvas core** (41, 42, 66, 63, 52, 50) | L | Each doc has a second mode, Edgeless: an infinite 2-D surface with pan (space-drag, hand tool, trackpad), wheel / pinch zoom (about 10 %–6400 %), and zoom to fit / 100 % / selection. A bottom toolbar holds Select (V), Hand (H), Note (N), Pen (P), Eraser (E), Shape (S), Connector (C), Text (T), Frame (F) and Mind map (M). Elements are stored in the doc (sync like blocks) with x, y, w, h, rotation, z-index. Marquee and shift-click multi-select; copy, paste and duplicate with an offset; Delete; undo/redo. Images are dropped or pasted onto the canvas. |
| 2 | **Shapes, connectors, pen, eraser** (44, 45, 46, 49) | L | **Shapes:** rectangle, rounded rectangle, ellipse, diamond, triangle. Each has fill, stroke colour, stroke width and style (solid / dash / none), and centred editable text with font, size and alignment. **Connectors:** straight / elbow / curved lines that attach to shape anchors and follow them when shapes move. They have start and end arrowheads (none / arrow / triangle / circle / diamond) and an editable label at the midpoint. **Pen and highlighter:** freehand strokes with colour and thickness, smoothed; the highlighter is translucent. **Eraser:** removes the strokes or elements it passes over. |
| 3 | **Arrange: frames, groups, align, snap, layers, lock** (53, 54, 55, 56, 57, 58, 43) | M | **Frames:** named rectangles that own the elements inside them and move with them. A frame navigator panel lists frames and jumps to each. **Grouping:** Ctrl+G groups, Ctrl+Shift+G ungroups. The selection toolbar aligns (left / centre / right / top / middle / bottom) and distributes evenly. While dragging, guides snap to other elements' edges and centres. Layer order: bring forward / to front, send backward / to back. Lock prevents move, resize and delete until unlocked. |
| 4 | **Note blocks and page ↔ canvas** (59, 64, 65, 68) | L | In Edgeless mode the doc's page content appears as one or more **note** cards (editable rich text, background, border, shadow). A note can be split, and notes order the Page-mode reading flow. Linked docs and embeds drop onto the canvas as cards. A frame or group can be referenced from a page as a live image block (surface reference). Ctrl+K offers "New edgeless" and an edgeless list. |
| 5 | **Mind maps** (47, 48) | M | Insert a mind map on the canvas: a root node; Tab adds a child, Enter a sibling; drag to re-parent; collapse branches. Layout left / right / radial; a few colour styles; the map moves as one element. Should reuse the shape/connector renderer from gap 2. |
| 6 | **Presentation from frames** (61) | M | "Start presentation" goes full-screen and fits the first frame. Arrow keys / click move frame by frame in navigator order; Esc exits. Frames can be reordered in the navigator. |
| 7 | **Export canvas and doc as image** (62, 135) | M | Export the whole canvas, a frame or the selection as PNG (scale 1×/2×) or SVG; a frame can also go to PDF. A doc in Page mode exports as one long PNG. |
| 8 | **Public share link and read-only page** (129, 130, 131) | M | Share menu → "Share with link": the sync server publishes a read-only rendering of the doc at an unguessable URL, in page or edgeless mode, with revoke. Copy link to doc and to block (URL + `#blockId` that scrolls and highlights the block). Needs a server endpoint; local mode shows why it is unavailable. |
| 9 | **Doc version history** (149) | M | Automatic snapshots of each page (on idle after edits, and hourly), listed by time in a "Version history" modal with a read-only preview. "Restore this version" replaces the body; the current body is kept as a new snapshot first. Retention is limited (for example 30 days or 100 versions per page). |
| 10 | **Comments on pages** (150, 151) | M | Select text → Comment. The thread is anchored to the range (survives edits via block id + offsets) and shows in a side panel with replies, edit, delete and resolve / reopen. Commented text is highlighted. A mention in a comment raises a notification on synced devices. |
| 11 | **Doc properties and tags on pages** (101, 92, 102) | M | A collapsible properties table under the page title. Workspace-wide property definitions (text, number, date, checkbox, select / multi-select, tags, link, progress, created / updated, created by) that any page can use, each with show / hide-when-empty. Tags have colours and a tag page listing tagged docs. The info section shows created, updated, backlink and outgoing counts. |
| 12 | **AI fixes and extensions** (116, 123, 117, 118, 124, 125, 121, 122) | S → M | **S:** make slash "Ask AI" open the page writer, and offer "Generate image" on pages. **M:** an AI side panel beside the open doc, scoped to it by default, with pickers for other docs / tags / collections / attachments; actions on images (explain, caption) and code blocks (explain, find errors). **M (after gaps 5 and 6):** "Brainstorm as mind map" and "Generate presentation" from a selection, creating a mind map or frames. |
| 13 | **Embeds and bookmark cards** (19, 20, 18) | S–M | Pasting a YouTube, Figma, Loom or GitHub URL offers "Embed": a sandboxed iframe (YouTube / Loom / Figma), or a card for a GitHub issue / PR / repo (title, state, description). A generic iframe embed is limited to https and an allow-list. A bookmark card shows title, description and image. Without a server, use oEmbed where the CSP allows, else the address. |
| 14 | **Collections, all-docs filters, bulk actions, folders** (91, 98, 109, 89) | M | **Collections:** filter rules (created / updated in a range, tag, favourite, property values) plus docs added and excluded by hand, listed in the sidebar. **All-docs list:** a filter bar using the same rules, sort, group by (tag, date, favourite), list / grid display, saved views, checkboxes for bulk delete / move / favourite. **Folders** in the sidebar can hold docs, collections and tags. |
| 15 | **Importers and exporters** (140, 142, 143, 144, 146, 133, 138) | M | **Markdown ZIP:** store images as attachments and rewrite the links. **HTML import:** sanitise, then turn into blocks. **.docx import:** read the OOXML document.xml (headings, lists, tables, images). **Obsidian vault into ordinary pages:** wikilinks, embeds, attachments, front matter. **Bear (.bear2bk) and OneNote:** optional. **Exports:** HTML of a page (standalone, inline CSS) and "Copy as Markdown". |
| 16 | **Editable synced doc and peek view** (22, 40) | M | The embedded-doc block is editable in place; edits write to the source page. Clicking a linked doc with a modifier (or "Open in centre peek") opens it in an overlay editor with "Open", "Open in new tab" and "Close". |
| 17 | **Small editor items** (2, 9, 167, 164, 24) | S | H4–H6 (`####`, `#####`, `######`, slash "Other headings", block "Turn into"). Code blocks get a line-numbers toggle and a wrap toggle, with defaults in Settings → Editor (default language, line numbers, wrap). A default page width for new pages. An outgoing-links list on every page. |
| 18 | **Databases: list → database, doc link property** (85, 86) | S–M | Block menu on selected to-do / list blocks → "Turn into database": a new database with one row per item (title, done checkbox). A "Link" property whose values are pages (picker), shown as page chips that open the page. |
| 19 | **Journal activity** (96) | S | On a daily page, two collapsible lists: pages created that day and pages edited that day (from `createdAt` / `updatedAt`), each linking to the page. |
| 20 | **Theme editor** (163) | S | Settings → Appearance → "Customise theme": colour pickers for the theme tokens (light and dark), live preview, reset all; export and import already exist. |
| 21 | **Web clipper into a doc** (159) | M | Browser extension or bookmarklet that sends the selected page content (readable HTML → Markdown) and the URL to a new page in a chosen workspace. |
| 22 | **Real-time collaboration and members** (147, 148, 31) | L | Live co-editing of a page over the sync server (CRDT per block, presence cursors and selections with names and colours). Workspace members with roles (owner / admin / editor / reader) and invite links. @mention members in docs. |
| 23 | **Meeting recording** (128) | L (native) | Desktop app detects a meeting and records system + mic audio after consent, then transcribes it and writes AI notes + action items into a new doc. |
