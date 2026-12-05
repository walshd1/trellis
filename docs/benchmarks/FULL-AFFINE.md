AFFiNE: Coverage 95.4% (incl. partial 97.4%), rows 174, Present 166, Partial 7, Missing 0, Different 1, N/A 0, Native 0; new bugs 2

# Trellis vs AFFiNE — full benchmark, round 11

- **Tool:** AFFiNE (affine.pro: docs, edgeless whiteboard, databases, AI, collaboration). **Source basis:** docs / knowledge-based (AFFiNE user docs, blog and release notes as I know them; the round-10 checklist). Outside documentation could not be fetched (network blocked).
- **Date:** 2026-12-03 · **Trellis commit:** `e00e7ca3` (round 10 was `19884b22`) · **Auditor:** a11-f, independent.
- **Shared spaces:** real local sync servers with `TRELLIS_SYNC_SPACES=1` (and `TRELLIS_SYNC_LIVE=1` where live presence matters), people in separate browser contexts with their own tokens.
- **Method:** RUBRIC.md and the round-11 brief. Frozen copy of `e00e7ca3` in `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-f/tree` (git archive, app/vendor copied, node_modules linked). Playwright Chromium, en-US, 1280×860; layout rows also at 400×860 and dark mode; clock pinned to 2026-11-16 10:00 except real-time server, sync and OAuth tests. Outside hosts are blocked in every page; integrations run against local fakes I wrote (Google OAuth + Calendar API v3, Slack webhook receiver, an article server, an iCal server, a fake AI endpoint). Real sync servers: `server/src/server.js` from the copy, one per test, own data folder. PWA rows: `node scripts/build-web.js pwa` inside the copy, served over http by the sync server (service worker, share target, file handlers, shortcuts, widgets, notification actions, Picture-in-Picture, OPFS live folder).
- **Tests:** `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-f`: single runner `run.js` (`NODE_PATH=/opt/node22/lib/node_modules JSONL=results.jsonl node run.js [file-substring]`, `ONLY=regex` to pick tests), harness `lib.js`, test files `t-*.js`, fake AI `mock.js`. `results.jsonl` holds the last result of every test id (one consolidated run of all files on 2026-12-03, then TB-01/TB-02 re-run after a harness fix, and TD-04 and TE-01..03 added); `gen.py` turns it into `results-affine.json` / `results-ticktick.json` (row → tests, pass/fail, message). A check fails on any page error. 133 test ids, 132 pass; the failing one (TD-02) is the evidence that a round-10 bug is still there.
- **Clean room:** no code of the reference tools was read; only my own knowledge of their user docs. The previous report was used as the starting checklist only.

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable here | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 174 | 166 | 7 | 0 | 1 | 0 | 0 | 174 | **95.4%** | **97.4%** |

Round 10 (`19884b22`): 174 rows, Present 160, Partial 7, Missing 3, Different 1, N/A 0, Native 3 → **93.6%** (95.6% incl. partial).

Coverage = Present ÷ (rows − N/A − Native). Incl. partial = (Present + 0.5 × Partial) ÷ the same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Pages & editor | 41 | 41 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Edgeless whiteboard | 31 | 31 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Databases | 18 | 17 | 1 | 0 | 0 | 0 | 0 | 94.4% | 97.2% |
| Organisation | 24 | 23 | 0 | 0 | 1 | 0 | 0 | 95.8% | 95.8% |
| AI | 18 | 15 | 3 | 0 | 0 | 0 | 0 | 83.3% | 91.7% |
| Sharing & collaboration | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Apps & local-first | 9 | 6 | 3 | 0 | 0 | 0 | 0 | 66.7% | 83.3% |
| Settings & appearance | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

Re-checked against AFFiNE's personal-use features (editor blocks, edgeless tools, databases and views, organisation, AI, sharing and spaces, apps, settings). No rows added or removed; the round-10 additions 173 (lasso) and 174 (laser pointer) are kept and are now Present.

## Full table

Every Present row's tests ran in the final run and passed. Test files are in the audit folder (`/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-f`).

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → result, file:test) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Pages & editor | Create a doc with a title and block body; rename by editing the title; listed in the sidebar | EN cmdk new-page; K | Present | ED-01 pass (t-aff-ed.js:T['ED-01']) |  |
| 2 | Pages & editor | Headings H1–H6 (markdown # … ######, slash "Other headings") | BS slash "Other Headings"; EN keyboardShortcuts.heading | Present | ED-02 pass (t-aff-ed.js:T['ED-02']) |  |
| 3 | Pages & editor | Bulleted, numbered and to-do lists with Tab / Shift+Tab nesting | BS blocks/list; EN | Present | ED-03 pass (t-aff-ed.js:T['ED-03']) |  |
| 4 | Pages & editor | Toggle (collapsible) list / heading | BS list collapse; K | Present | ED-03 pass (t-aff-ed.js:T['ED-03']) |  |
| 5 | Pages & editor | Quote block | BS paragraph quote | Present | ED-03 pass (t-aff-ed.js:T['ED-03']) |  |
| 6 | Pages & editor | Divider (--- shortcut) | BS blocks/divider | Present | ED-03 pass (t-aff-ed.js:T['ED-03']) |  |
| 7 | Pages & editor | Callout block with emoji and colour | BS blocks/callout; EN enable-callout | Present | ED-03 pass (t-aff-ed.js:T['ED-03']) |  |
| 8 | Pages & editor | Code block with language picker, syntax highlighting, copy | BS blocks/code | Present | ED-04 pass (t-aff-ed.js:T['ED-04']) |  |
| 9 | Pages & editor | Code block extras: line numbers, wrap toggle (and HTML preview) per block | EN default-code-block.line-numbers/wrap, code-block-html-preview | Present | ED-04 pass (t-aff-ed.js:T['ED-04']) |  |
| 10 | Pages & editor | Equation block (LaTeX, rendered) | BS blocks/latex, slash "Equation" | Present | ED-05 pass (t-aff-ed.js:T['ED-05']) |  |
| 11 | Pages & editor | Inline equation | BS inlines/latex, slash "Inline equation" | Present | ED-05 pass (t-aff-ed.js:T['ED-05']) |  |
| 12 | Pages & editor | Inline formatting: bold, italic, underline, strike, inline code, link (toolbar + shortcuts + markdown) | EN keyboardShortcuts | Present | ED-02 pass (t-aff-ed.js:T['ED-02']) |  |
| 13 | Pages & editor | Text colour and highlight | BS toolbar; K | Present | ED-02 pass (t-aff-ed.js:T['ED-02']) |  |
| 14 | Pages & editor | Slash (/) menu to insert any block, filtered by typing | BS widgets/slash-menu | Present | ED-06 pass (t-aff-ed.js:T['ED-06']) |  |
| 15 | Pages & editor | Simple table block: insert, type in cells, add / remove rows and columns | BS blocks/table, slash "Table" | Present | ED-06 pass (t-aff-ed.js:T['ED-06']) |  |
| 16 | Pages & editor | Image block: upload, resize, align, caption | BS blocks/image | Present | ED-07 pass (t-aff-ed.js:T['ED-07']) |  |
| 17 | Pages & editor | Attachment (file) block | BS blocks/attachment, slash "Attachment" | Present | ED-07 pass (t-aff-ed.js:T['ED-07']) |  |
| 18 | Pages & editor | Bookmark / link card with title, description and picture | BS blocks/bookmark, slash "Link" | Present | ED-08 pass (t-aff-ed.js:T['ED-08']) |  |
| 19 | Pages & editor | YouTube embed (playable video in the doc) | BS embed-youtube-block, slash "YouTube" | Present | ED-08 pass (t-aff-ed.js:T['ED-08']) |  |
| 20 | Pages & editor | Figma, GitHub, Loom and generic iframe embed cards | BS embed-figma/github/loom/iframe-block | Present | ED-08 pass (t-aff-ed.js:T['ED-08']) |  |
| 21 | Pages & editor | Linked doc: inline reference to another doc (@ / [[), click opens it | BS inlines/reference, slash "Linked Doc" | Present | ED-09 pass (t-aff-ed.js:T['ED-09']) |  |
| 22 | Pages & editor | Synced / embedded doc block: another doc shown live inside this one | BS blocks/embed-doc; EN enable-synced-doc-block | Present | ED-10 pass (t-aff-ed.js:T['ED-10']) |  |
| 23 | Pages & editor | Backlinks: docs that link here | EN page-properties.backlinks | Present | ED-09 pass (t-aff-ed.js:T['ED-09']) |  |
| 24 | Pages & editor | Outgoing links listed for the doc | EN page-properties.outgoing-links | Present | ED-10 pass (t-aff-ed.js:T['ED-10']) |  |
| 25 | Pages & editor | New doc / sub-doc from inside a doc (slash "New Doc") | BS slash "New Doc" | Present | ED-09 pass (t-aff-ed.js:T['ED-09']) |  |
| 26 | Pages & editor | Outline / table of contents of the doc, click to jump | EN header.menu.toc | Present | ED-11 pass (t-aff-ed.js:T['ED-11']) |  |
| 27 | Pages & editor | Focus on writing: hide the sidebar | EN expandOrCollapseSidebar; K | Present | ED-12 pass (t-aff-ed.js:T['ED-12']) |  |
| 28 | Pages & editor | Drag handle to move blocks; + to add | BS widgets/drag-handle | Present | ED-13 pass (t-aff-ed.js:T['ED-13']) |  |
| 29 | Pages & editor | Block actions: duplicate, delete, copy link, turn into | BS slash "Duplicate/Delete/Copy" | Present | ED-13 pass (t-aff-ed.js:T['ED-13']) |  |
| 30 | Pages & editor | Inline dates (Today / Tomorrow / Yesterday / Now) | BS slash "Today/Tomorrow/Yesterday/Now" | Present | ED-14 pass (t-aff-ed.js:T['ED-14']) |  |
| 31 | Pages & editor | @ mention a workspace member in a doc | BS inlines/mention | Present | SH-07 pass (t-aff-share.js:T['SH-07']) |  |
| 32 | Pages & editor | Undo / redo | EN keyboardShortcuts.undo/redo | Present | ED-02 pass (t-aff-ed.js:T['ED-02']) |  |
| 33 | Pages & editor | Find in the doc | K | Present | ED-15 pass (t-aff-ed.js:T['ED-15']) |  |
| 34 | Pages & editor | Paste Markdown / HTML keeping structure | K | Present | ED-15 pass (t-aff-ed.js:T['ED-15']) |  |
| 35 | Pages & editor | Page width: standard / full width per doc | EN current-page-width-layout | Present | ED-11 pass (t-aff-ed.js:T['ED-11']) |  |
| 36 | Pages & editor | Text alignment left / centre / right | EN keyboardShortcuts.alignCenter | Present | ED-14 pass (t-aff-ed.js:T['ED-14']) |  |
| 37 | Pages & editor | Doc icon (emoji) | EN page-properties.icons | Present | ED-11 pass (t-aff-ed.js:T['ED-11']) |  |
| 38 | Pages & editor | PDF viewer and audio blocks | BS slash "PDF"; EN enable-audio-block | Present | ED-07 pass (t-aff-ed.js:T['ED-07']) |  |
| 39 | Pages & editor | Footnotes | BS inlines/footnote | Present | ED-16 pass (t-aff-ed.js:T['ED-16']) |  |
| 40 | Pages & editor | Peek view: open a linked doc in a centre overlay (editable) without leaving | EN peek-view-controls.* | Present | ED-09 pass (t-aff-ed.js:T['ED-09']) |  |
| 41 | Edgeless whiteboard | Switch the same doc between Page and Edgeless (whiteboard) mode | EN docPrimaryMode, pageMode; BLOG 0.8 | Present | CV-01 pass (t-aff-canvas.js:T['CV-01']) |  |
| 42 | Edgeless whiteboard | Infinite canvas with zoom and pan (zoom in/out, to 100 %, fit, selection) | EN keyboardShortcuts.zoom*; BS edgeless-zoom-toolbar | Present | CV-02 pass (t-aff-canvas.js:T['CV-02']) |  |
| 43 | Edgeless whiteboard | Navigator / frame list to jump around the canvas | BS frame-title; BLOG | Present | CV-02 pass (t-aff-canvas.js:T['CV-02']) |  |
| 44 | Edgeless whiteboard | Shapes (rectangle, ellipse, diamond, triangle, rounded) with fill, border, text | EN editorSettings.edgeless.shape.*; BS gfx/shape | Present | CV-03 pass (t-aff-canvas.js:T['CV-03']) |  |
| 45 | Edgeless whiteboard | Connectors with arrowheads, labels; straight / elbow / curve; attach to shapes | EN edgeless.connecter.*; BS gfx/connector | Present | CV-04 pass (t-aff-canvas.js:T['CV-04']) |  |
| 46 | Edgeless whiteboard | Freehand pen and highlighter | EN edgeless.pen; BS gfx/brush | Present | CV-05 pass (t-aff-canvas.js:T['CV-05']) |  |
| 47 | Edgeless whiteboard | Mind map: insert, add child / sibling nodes, edit nodes on the canvas | BS gfx/mindmap, slash "Mind Map" | Present | CV-06 pass (t-aff-canvas.js:T['CV-06']) |  |
| 48 | Edgeless whiteboard | Mind map layouts (left / right / radial) and styles | EN edgeless.mind-map.layout.* | Present | CV-06 pass (t-aff-canvas.js:T['CV-06']) |  |
| 49 | Edgeless whiteboard | Eraser | BS gfx/brush (eraser tool); K | Present | CV-05 pass (t-aff-canvas.js:T['CV-05']) |  |
| 50 | Edgeless whiteboard | Text element on the canvas | BS blocks/edgeless-text, gfx/text | Present | CV-03 pass (t-aff-canvas.js:T['CV-03']) |  |
| 51 | Edgeless whiteboard | Sticky notes on the canvas | BS gfx/template (sticker set); K | Present | CV-03 pass (t-aff-canvas.js:T['CV-03']) |  |
| 52 | Edgeless whiteboard | Images on the canvas | K | Present | CV-07 pass (t-aff-canvas.js:T['CV-07']) |  |
| 53 | Edgeless whiteboard | Frames (named areas that hold elements) | BS blocks/frame, slash "Frame" | Present | CV-08 pass (t-aff-canvas.js:T['CV-08']) |  |
| 54 | Edgeless whiteboard | Group / ungroup elements | EN keyboardShortcuts.group/unGroup; BS gfx/group | Present | CV-09 pass (t-aff-canvas.js:T['CV-09']) |  |
| 55 | Edgeless whiteboard | Align and distribute selected elements | K (element toolbar) | Present | CV-09 pass (t-aff-canvas.js:T['CV-09']) |  |
| 56 | Edgeless whiteboard | Snapping and alignment guides while moving | K | Present | CV-10 pass (t-aff-canvas.js:T['CV-10']) |  |
| 57 | Edgeless whiteboard | Layer order (bring to front / send to back) | K | Present | CV-09 pass (t-aff-canvas.js:T['CV-09']) |  |
| 58 | Edgeless whiteboard | Lock elements | K | Present | CV-09 pass (t-aff-canvas.js:T['CV-09']) |  |
| 59 | Edgeless whiteboard | Note blocks: doc content placed on the canvas | BS blocks/note, gfx/note; EN edgeless.note.* | Present | CV-13 pass (t-aff-canvas.js:T['CV-13']) |  |
| 60 | Edgeless whiteboard | Template library on the canvas | BS gfx/template | Present | CV-11 pass (t-aff-canvas.js:T['CV-11']) |  |
| 61 | Edgeless whiteboard | Presentation mode from frames (arrow keys, Esc) | EN cmdk presentation-start; BLOG 0.8 / 0.10 | Present | CV-08 pass (t-aff-canvas.js:T['CV-08']) |  |
| 62 | Edgeless whiteboard | Export the canvas or a selection as PNG / SVG / PDF | K | Present | CV-12 pass (t-aff-canvas.js:T['CV-12']) |  |
| 63 | Edgeless whiteboard | Multi-select (marquee), copy / paste / duplicate elements | BS edgeless-dragging-area, edgeless-selected-rect | Present | CV-09 pass (t-aff-canvas.js:T['CV-09']) |  |
| 64 | Edgeless whiteboard | Linked-doc cards and embeds on the canvas | BS embed blocks in edgeless | Present | CV-07 pass (t-aff-canvas.js:T['CV-07']) |  |
| 65 | Edgeless whiteboard | Insert a frame or group of the canvas into a page (surface reference) | BS blocks/surface-ref; slash "Frame: / Group:"; BLOG 0.10 | Present | CV-14 pass (t-aff-canvas.js:T['CV-14']) |  |
| 66 | Edgeless whiteboard | Hand / select tools with single-key tool shortcuts | EN keyboardShortcuts.hand/select/pen/shape/connector/note/text | Present | CV-01 pass (t-aff-canvas.js:T['CV-01']) |  |
| 67 | Edgeless whiteboard | Default style per tool and edgeless theme (light / dark per doc) | EN editorSettings.edgeless.*, page-properties.edgelessTheme | Present | CV-03 pass (t-aff-canvas.js:T['CV-03']); CV-03b pass (t-aff-canvas.js:T['CV-03b']) |  |
| 68 | Edgeless whiteboard | Edgeless docs list; create a new edgeless doc | EN cmdk new-edgeless-page, goto-edgeless-list | Present | CV-01 pass (t-aff-canvas.js:T['CV-01']) |  |
| 69 | Databases | Database block inside a doc | BS blocks/database, slash "Table View / Kanban View" | Present | DB-01 pass (t-aff-db.js:T['DB-01']) |  |
| 70 | Databases | Table view | BS data-view view-presets/table | Present | DB-01 pass (t-aff-db.js:T['DB-01']) |  |
| 71 | Databases | Kanban view grouped by a select property | BS view-presets/kanban | Present | DB-05 pass (t-aff-db.js:T['DB-05']) |  |
| 72 | Databases | Calendar view | BS view-presets/calendar, slash "Calendar View" | Present | DB-06 pass (t-aff-db.js:T['DB-06']) |  |
| 73 | Databases | Several views of one database; switch between them | K | Present | DB-01 pass (t-aff-db.js:T['DB-01']) |  |
| 74 | Databases | Property types: text, number, select, multi-select, date, checkbox, link/URL | BS property-presets | Present | DB-02 pass (t-aff-db.js:T['DB-02']) |  |
| 75 | Databases | More property types: image / attachments, progress, created / updated time, created by | BS property-presets image/progress; database properties created-time | Present | DB-02 pass (t-aff-db.js:T['DB-02']) |  |
| 76 | Databases | Edit cells in place; add rows | K | Present | DB-01 pass (t-aff-db.js:T['DB-01']) |  |
| 77 | Databases | Filters with per-type conditions | EN filter.* | Partial | DB-03 pass (t-aff-db.js:T['DB-03']) | A number condition on a database property filters the view, but only as a typed query; the point-and-click filter builder offers task fields (Completed, Priority, dates, Tags, Project, Assignee, Title), not the database's own property types and their conditions. |
| 78 | Databases | Sorts | K | Present | DB-03 pass (t-aff-db.js:T['DB-03']) |  |
| 79 | Databases | Group by a property (table and kanban) | K | Present | DB-03 pass (t-aff-db.js:T['DB-03']) |  |
| 80 | Databases | Column management: hide, reorder, resize, rename | K | Present | DB-04 pass (t-aff-db.js:T['DB-04']) |  |
| 81 | Databases | Statistics footer (count, empty, sum …) | K | Present | DB-03 pass (t-aff-db.js:T['DB-03']) |  |
| 82 | Databases | Open a row as a full doc with rich content | EN enable-database-attachment-note; K | Present | DB-07 pass (t-aff-db.js:T['DB-07']) |  |
| 83 | Databases | Drag kanban cards between groups to change the value | K | Present | DB-05 pass (t-aff-db.js:T['DB-05']) |  |
| 84 | Databases | Linked view: the same database shown in another doc, live | K | Present | DB-08 pass (t-aff-db.js:T['DB-08']) |  |
| 85 | Databases | Turn a to-do / list selection into a database ("Group as database") | EN keyboardShortcuts.groupDatabase | Present | DB-09 pass (t-aff-db.js:T['DB-09']) |  |
| 86 | Databases | Link property pointing at docs (database ↔ docs) | EN page-properties.property.link.tooltips | Present | DB-10 pass (t-aff-db.js:T['DB-10']) |  |
| 87 | Organisation | Several workspaces: create and switch | EN workspace*, cmdk new-workspace | Present | OR-01 pass (t-aff-org.js:T['OR-01']) |  |
| 88 | Organisation | Sidebar doc tree: nested docs, move / reorder | EN showLinkedDocInSidebar, explorer | Present | OR-02 pass (t-aff-org.js:T['OR-02']) |  |
| 89 | Organisation | Folders ("Organize") holding docs, collections and tags | EN rootAppSidebar, explorer | Present | OR-03 pass (t-aff-org.js:T['OR-03']) |  |
| 90 | Organisation | Favourites | EN cmdk add-to-favourites | Present | OR-03 pass (t-aff-org.js:T['OR-03']) |  |
| 91 | Organisation | Collections: rule-based groups of docs plus docs added by hand | EN editCollection.*, collection.* | Present | OR-03 pass (t-aff-org.js:T['OR-03']) |  |
| 92 | Organisation | Tags on docs: add, colour, tag pages listing docs | EN tags.*, page-properties.property.tags | Present | OR-03 pass (t-aff-org.js:T['OR-03']) |  |
| 93 | Organisation | Trash: restore or delete permanently | EN trashOperation.* | Present | OR-04 pass (t-aff-org.js:T['OR-04']) |  |
| 94 | Organisation | Today's journal (daily note) with one shortcut | EN journal.*, appendDailyNote | Present | OR-05 pass (t-aff-org.js:T['OR-05']) |  |
| 95 | Organisation | Journal calendar: pick a day, previous / next day | EN journal.placeholder | Present | OR-05 pass (t-aff-org.js:T['OR-05']) |  |
| 96 | Organisation | Journal day lists docs created / updated that day | EN journal.created-today / updated-today | Present | OR-05 pass (t-aff-org.js:T['OR-05']) |  |
| 97 | Organisation | All-docs list | EN all-docs.* | Present | OR-06 pass (t-aff-org.js:T['OR-06']) |  |
| 98 | Organisation | All-docs filters (created / updated, tags, favourited), display options, grouping, saved views | EN filter.*, filter.save-view | Present | OR-06 pass (t-aff-org.js:T['OR-06']) |  |
| 99 | Organisation | Quick search (Cmd/Ctrl+K): docs, commands, create | EN cmdk.*, quicksearch | Present | OR-07 pass (t-aff-org.js:T['OR-07']) |  |
| 100 | Organisation | Full-text search with highlighted snippets | K | Present | OR-07 pass (t-aff-org.js:T['OR-07']) |  |
| 101 | Organisation | Doc properties: typed custom properties on any doc | EN page-properties.* | Present | OR-08 pass (t-aff-org.js:T['OR-08']) |  |
| 102 | Organisation | Doc info: created, updated, created by, backlinks / outgoing counts | EN page-properties.page-info | Present | OR-08 pass (t-aff-org.js:T['OR-08']) |  |
| 103 | Organisation | Templates: mark a doc as template, create new docs from it | EN page-properties.property.template, template-list | Present | OR-09 pass (t-aff-org.js:T['OR-09']) |  |
| 104 | Organisation | Template for journals / new docs | EN template settings | Present | OR-05 pass (t-aff-org.js:T['OR-05']) |  |
| 105 | Organisation | Duplicate a doc | K | Present | OR-09 pass (t-aff-org.js:T['OR-09']) |  |
| 106 | Organisation | Move a doc to another workspace | K | Present | OR-01 pass (t-aff-org.js:T['OR-01']) |  |
| 107 | Organisation | Recent docs | EN cmdk category recent | Present | OR-07 pass (t-aff-org.js:T['OR-07']) |  |
| 108 | Organisation | Back / forward navigation | EN keyboardShortcuts.goBack/goForward | Present | OR-10 pass (t-aff-org.js:T['OR-10']) |  |
| 109 | Organisation | Select several docs in the list for bulk actions (delete, move) | K | Present | OR-06 pass (t-aff-org.js:T['OR-06']) |  |
| 110 | Organisation | Tabs and split view inside the app | EN multi-tab, split-view | Different by design | OR-10 pass (t-aff-org.js:T['OR-10']) | Browser tabs (each doc has its own URL, back / forward work) replace AFFiNE's in-app tab strip and split view. |
| 111 | AI | AI: continue writing | AI "Continue writing" | Present | AI-01 pass (t-aff-ai.js:T['AI-01']) |  |
| 112 | AI | AI: improve writing, fix spelling / grammar, shorter, longer, change tone (whole doc or selection) | AI config | Present | AI-01 pass (t-aff-ai.js:T['AI-01']) |  |
| 113 | AI | AI: translate | AI "Translate to" | Present | AI-01 pass (t-aff-ai.js:T['AI-01']) |  |
| 114 | AI | AI: summarise | AI "Summarize" | Present | AI-01 pass (t-aff-ai.js:T['AI-01']) |  |
| 115 | AI | AI: explain the selection | AI "Explain selection" | Present | AI-01 pass (t-aff-ai.js:T['AI-01']) |  |
| 116 | AI | AI: free prompt / generate (outline, headings, article, brainstorm) from the editor | AI "Generate outline/headings", "Write an article…" | Present | AI-02 pass (t-aff-ai.js:T['AI-02']) |  |
| 117 | AI | AI chat panel about the current doc | EN ai.chat-panel.* | Present | AI-03 pass (t-aff-ai.js:T['AI-03']) |  |
| 118 | AI | Chat context: pick docs, tags, collections, attachments, whole workspace | EN ai.chat-panel.scope.* | Present | AI-03 pass (t-aff-ai.js:T['AI-03']) |  |
| 119 | AI | Chat history (saved sessions) | EN chat-panel.session.* | Present | AI-03 pass (t-aff-ai.js:T['AI-03']) |  |
| 120 | AI | Result actions: insert, replace, regenerate, discard | AI answer-renderer | Present | AI-01 pass (t-aff-ai.js:T['AI-01']) |  |
| 121 | AI | AI: generate a mind map from a selection | AI "Brainstorm ideas with mind map" | Present | AI-04 pass (t-aff-ai.js:T['AI-04']) |  |
| 122 | AI | AI: generate a presentation / slides | AI "Generate presentation"; BLOG 0.10 | Present | AI-04 pass (t-aff-ai.js:T['AI-04']) |  |
| 123 | AI | AI: generate an image | AI "Generate an image" | Present | AI-05 pass (t-aff-ai.js:T['AI-05']) |  |
| 124 | AI | AI on images: explain, caption, filters / touch-up | AI "Explain this image", "Generate a caption", "AI image filter" | Partial | AI-06 pass (t-aff-ai.js:T['AI-06']) | Describe image (AI), caption under the image, and on-device Touch up and filters (brightness, contrast, styles such as sepia, pixel). No generative AI image filters (AFFiNE's clay / sketch / anime styles). |
| 125 | AI | AI on code: explain, check errors | AI "Explain this code", "Check code error" | Present | AI-06 pass (t-aff-ai.js:T['AI-06']) |  |
| 126 | AI | AI on the canvas (make it real, expand mind-map node, edgeless actions) | AI edgeless actions-config | Partial | AI-07 pass (t-aff-ai.js:T['AI-07']) | Brainstorm onto the board, summarise to a sticky, expand a mind-map node, Make it real, Turn into tasks. No image generation from the canvas. |
| 127 | AI | Bring your own key / provider | EN settings.workspace.byok.* | Present | AI-05 pass (t-aff-ai.js:T['AI-05']) |  |
| 128 | AI | Meeting recording with AI notes (desktop) | EN settings.meetings.*, recording.* | Partial | AI-05 pass (t-aff-ai.js:T['AI-05']) | Transcribe an attached recording through your AI endpoint, AI meeting notes and action items as tasks. No meeting detection or system-audio recording (desktop app feature). |
| 129 | Sharing & collaboration | Share a doc by public link | EN share-menu.ShareWithLink | Present | SH-01 pass (t-aff-share.js:T['SH-01']) |  |
| 130 | Sharing & collaboration | Read-only public share page (page or edgeless mode) | EN share-page.*, share-menu.ShareMode | Present | SH-01 pass (t-aff-share.js:T['SH-01']) |  |
| 131 | Sharing & collaboration | Copy link to the doc / to a block | EN share-menu.copy, copy.block | Present | SH-01 pass (t-aff-share.js:T['SH-01']) |  |
| 132 | Sharing & collaboration | Export Markdown | EN Export | Present | SH-02 pass (t-aff-share.js:T['SH-02']) |  |
| 133 | Sharing & collaboration | Export HTML | EN Export | Present | SH-02 pass (t-aff-share.js:T['SH-02']) |  |
| 134 | Sharing & collaboration | Export PDF | EN Export | Present | SH-02 pass (t-aff-share.js:T['SH-02']) |  |
| 135 | Sharing & collaboration | Export PNG | EN Export | Present | SH-02 pass (t-aff-share.js:T['SH-02']) |  |
| 136 | Sharing & collaboration | Export a workspace snapshot (zip) | EN Snapshot, enable-snapshot-import-export | Present | SH-03 pass (t-aff-share.js:T['SH-03']) |  |
| 137 | Sharing & collaboration | Print | EN export.print | Present | SH-02 pass (t-aff-share.js:T['SH-02']) |  |
| 138 | Sharing & collaboration | Copy the doc as Markdown | EN export.copy-markdown | Present | SH-02 pass (t-aff-share.js:T['SH-02']) |  |
| 139 | Sharing & collaboration | Import Markdown files | EN import.markdown-files | Present | SH-04 pass (t-aff-share.js:T['SH-04']) |  |
| 140 | Sharing & collaboration | Import a Markdown ZIP with media files | EN import.markdown-with-media-files | Present | SH-04 pass (t-aff-share.js:T['SH-04']) |  |
| 141 | Sharing & collaboration | Import from Notion | EN import.notion | Present | SH-04 pass (t-aff-share.js:T['SH-04']) |  |
| 142 | Sharing & collaboration | Import HTML files | EN import.html-files | Present | SH-04 pass (t-aff-share.js:T['SH-04']) |  |
| 143 | Sharing & collaboration | Import an Obsidian vault (notes, images, wikilinks) | EN import.obsidian | Present | SH-04 pass (t-aff-share.js:T['SH-04']) |  |
| 144 | Sharing & collaboration | Import .docx | EN import.docx | Present | SH-04 pass (t-aff-share.js:T['SH-04']) |  |
| 145 | Sharing & collaboration | Import a snapshot / workspace file | EN import.snapshot, dotaffinefile | Present | SH-03 pass (t-aff-share.js:T['SH-03']) |  |
| 146 | Sharing & collaboration | Import Bear / OneNote | EN import.bear, onenote | Present | SH-04 pass (t-aff-share.js:T['SH-04']) |  |
| 147 | Sharing & collaboration | Real-time multi-user editing with live cursors | BS widgets/remote-selection; EN realtime | Present | SH-08 pass (t-aff-share.js:T['SH-08']) |  |
| 148 | Sharing & collaboration | Invite members, roles and permissions | EN invitation, workspace members | Present | SH-07 pass (t-aff-share.js:T['SH-07']) |  |
| 149 | Sharing & collaboration | Version history of a doc with restore | EN history.* | Present | SH-05 pass (t-aff-share.js:T['SH-05']) |  |
| 150 | Sharing & collaboration | Comments on selected text (threads, resolve) | EN comment.*; BS inlines/comment | Present | SH-06 pass (t-aff-share.js:T['SH-06']) |  |
| 151 | Sharing & collaboration | Notifications for mentions / comments | EN notification.* | Present | SH-07 pass (t-aff-share.js:T['SH-07']) |  |
| 152 | Apps & local-first | Works offline without an account (local-first) | K; README | Present | AP-01 pass (t-aff-app.js:T['AP-01']) |  |
| 153 | Apps & local-first | Data stored locally and kept across reloads | K | Present | AP-01 pass (t-aff-app.js:T['AP-01']) |  |
| 154 | Apps & local-first | Sync between devices | EN enableAffineCloudModal; K | Present | AP-02 pass (t-aff-app.js:T['AP-02']) |  |
| 155 | Apps & local-first | Self-host the server | K (AFFiNE self-host) | Present | AP-02 pass (t-aff-app.js:T['AP-02']) |  |
| 156 | Apps & local-first | Installable web app that works offline | K | Present | PW-01 pass (t-pwa.js:T['PW-01']) |  |
| 157 | Apps & local-first | Desktop apps (macOS / Windows / Linux) | EN appUpdater, menubar | Partial | PW-01 pass (t-pwa.js:T['PW-01']) | PWA: installable window (standalone, window-controls-overlay, 512 px icon), works offline (PW-01). No native menus, tray or updater could be tested (desktop shell is native code). |
| 158 | Apps & local-first | Mobile apps (iOS / Android) | EN mobile.* | Partial | PW-01 pass (t-pwa.js:T['PW-01']) | PWA: the same installable, offline app on phones (manifest, service worker, PW-01). Native mobile shells not testable here. |
| 159 | Apps & local-first | Web clipper (save a web page into a doc) | EN import-clipper.* | Present | AP-03 pass (t-aff-app.js:T['AP-03']) |  |
| 160 | Apps & local-first | Local workspace stored as files / folder on disk (desktop) | EN DB_FILE_*, dotaffinefile | Partial | PW-07 pass (t-pwa.js:T['PW-07']) | PWA / Chromium: Settings → choose a folder keeps notes as Markdown files there and picks up files other apps add (PW-07, OPFS in the test). Not in Safari, Firefox or mobile browsers; the desktop shell's folder workspace is native. |
| 161 | Settings & appearance | Colour mode: light / dark / system | EN appearanceSettings.color | Present | AP-04 pass (t-aff-app.js:T['AP-04']) |  |
| 162 | Settings & appearance | Font style: sans / serif / mono | EN appearanceSettings.fontStyle | Present | AP-04 pass (t-aff-app.js:T['AP-04']) |  |
| 163 | Settings & appearance | Custom theme editor (edit theme variables) | EN customize-theme.* | Present | AP-04 pass (t-aff-app.js:T['AP-04']) |  |
| 164 | Settings & appearance | Default width for new pages | EN default-page-width-layout | Present | AP-05 pass (t-aff-app.js:T['AP-05']); ED-04b pass (t-aff-ed.js:T['ED-04b']) |  |
| 165 | Settings & appearance | Keyboard shortcuts reference | EN keyboardShortcuts.title | Present | AP-06 pass (t-aff-app.js:T['AP-06']) |  |
| 166 | Settings & appearance | Display language | EN appearanceSettings.language | Present | AP-06 pass (t-aff-app.js:T['AP-06']) |  |
| 167 | Settings & appearance | Editor defaults: code-block language, line numbers, wrap | EN default-code-block.* | Present | AP-05 pass (t-aff-app.js:T['AP-05']); ED-04b pass (t-aff-ed.js:T['ED-04b']) |  |
| 168 | Settings & appearance | Sidebar: collapse, show linked (sub) docs in the tree | EN showLinkedDocInSidebar | Present | ED-12 pass (t-aff-ed.js:T['ED-12']) |  |
| 169 | Settings & appearance | Works at phone width and in dark mode (mobile web) | K | Present | AP-07 pass (t-aff-app.js:T['AP-07']) |  |
| 170 | Pages & editor | Switch a linked doc between inline link, card view and embedded view from its toolbar | BS inlines/reference toolbar "Inline view / Card view / Embed view" | Present | ED-09 pass (t-aff-ed.js:T['ED-09']) |  |
| 171 | Edgeless whiteboard | Quick-connect: arrows beside a selected shape add a connected next shape | K (blocksuite edgeless auto-complete) | Present | CV-04 pass (t-aff-canvas.js:T['CV-04']) |  |
| 172 | Sharing & collaboration | Per-doc collaborators: add workspace members to one doc and set their doc role from the share menu | EN com.affine.share-menu.member-management.* | Present | SH-09 pass (t-aff-share.js:T['SH-09']) |  |
| 173 | Edgeless whiteboard | Lasso selection tool (draw a free-form loop to select elements) | K (edgeless toolbar) | Present | CV-15 pass (t-aff-canvas.js:T['CV-15']) |  |
| 174 | Edgeless whiteboard | Laser pointer while presenting (a fading pointer trail) | K (edgeless toolbar) | Present | CV-15 pass (t-aff-canvas.js:T['CV-15']) |  |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Why |
|---|---|---|---|---|
| 9 | Code block extras: line numbers, wrap toggle (and HTML preview) per block | Partial | **Present** | Round-11 gap row built: line numbers and wrap are saved per block, and an html block gets a sandboxed Preview that renders without running scripts (ED-04). |
| 30 | Inline dates (Today / Tomorrow / Yesterday / Now) | Partial | **Present** | “Now” is offered after @ and in the slash menu and inserts date and time (ED-14). |
| 31 | @ mention a workspace member in a doc | Partial | **Present** | @ mention in a space page is a chip, the space before @ is kept (round-10 B2 fixed) and the member gets a notice that opens the page (SH-07). |
| 77 | Filters with per-type conditions | Present | **Partial** | Re-tested strictly: per-type conditions on database properties only through the typed query; the builder lists task fields (DB-03 note). |
| 118 | Chat context: pick docs, tags, collections, attachments, whole workspace | Partial | **Present** | Collections, PDF attachments, files and the whole workspace are now context choices and reach the prompt (AI-03). |
| 157 | Desktop apps (macOS / Windows / Linux) | Native — not testable here | **Partial** | Re-scored against the PWA build as the brief asks (PW-01). |
| 158 | Mobile apps (iOS / Android) | Native — not testable here | **Partial** | Re-scored against the PWA build as the brief asks (PW-01). |
| 160 | Local workspace stored as files / folder on disk (desktop) | Native — not testable here | **Partial** | Re-scored against the PWA build: live Markdown folder (PW-07). |
| 172 | Per-doc collaborators: add workspace members to one doc and set their doc role from the share menu | Missing | **Present** | The page share dialog now has People with access: add a workspace member with a page role; Shared with me lists the page (SH-09). |
| 173 | Lasso selection tool (draw a free-form loop to select elements) | Missing | **Present** | L picks a lasso tool; a free-form loop selects what it encloses (CV-15). |
| 174 | Laser pointer while presenting (a fading pointer trail) | Missing | **Present** | Laser pointer while presenting draws a fading trail (CV-15). |

## Round-10 bugs

| # | Round-10 bug | Round 11 | Test |
|---|---|---|---|
| B1 (Medium) | “linkify is not defined” when leaving a page editor (shared space) | **Fixed.** A nested embed renders and leaving / reopening the editor raises no page error; the shared-space comment, mention and live-editing tests (SH-02..SH-08) ran with no page error. | AP-08 (t-aff-app.js), SH-07, SH-08 (t-aff-share.js) |
| B2 (Low) | The member mention picker ate the space before “@” | **Fixed.** “Ask @Bo Brown about …” keeps the space. | SH-07 (t-aff-share.js) |
| B3 (Low) | An embedded doc was not listed under “Links to” | **Fixed.** The Links panel lists the embedded doc. | ED-10 (t-aff-ed.js) |

The brief's two High bugs (Repeat mode menu throws; completing a repeating task keeps the old planned date) belong to the task side and are confirmed fixed in FULL-TICKTICK.md (TB-09).

## New bugs

| # | Severity | Bug | Steps | Expected | Actual / where |
|---|---|---|---|---|---|
| N1 | Low | Esc does not close the doc peek straight after Ctrl+click | Page with a linked-doc chip; Ctrl+click the chip (peek opens); press Esc without clicking into the peek | The peek closes (as AFFiNE's peek does) | Nothing happens until focus is moved into the peek; the global Escape handler (`js/core/main.js:221`) gets the key only once the modal holds focus (ED-09 clicks the peek title first) |
| N2 | Low | Obsidian front-matter tags become body text, not doc tags | Settings → Data → import a vault ZIP whose note starts with `---\ntags: [home]\n---` | The page is tagged #home (doc tag) | The body starts with a line “Tags: #home”; the page has no doc tag (`js/notes/docs-io-readers.js:102`; SH-04 note) |

## Round-11 claims checked (AFFiNE-relevant)

- PWA wave: install, offline start, share target with files, file handlers (.md opens the importer preview), shortcuts, notification actions, Windows widgets, floating notes / timer (Picture-in-Picture), live Markdown folder: all worked against the PWA build (PW-01..PW-07). Background Sync itself is switched off in headless Chromium; the app's fallback (flush on next start) worked (PW-05).
- Lazy loading / Wave F: the drawing editor's script loads on the first Drawing slash pick and the editor opens; the External calendars settings come from the lazily loaded calendar group (TD-04). First use of slash menu, whiteboard, databases, AI and importers worked without preloading throughout the suite.
- Wave E (AI switch-off): with AI switched off the slash menu offers no AI items (TD-04). The AI group had already loaded at idle (AI is on by default), so “not loaded when off” was not observable in one session.
- Translations: the picker lists 30 languages; German, French, Japanese, Arabic and Polish menus are translated (AP-06, TD-04).

## PWA column (rows that were Native or N/A)

- #157 Desktop apps — now **Partial** via the installed PWA window (PW-01).
- #158 Mobile apps — now **Partial** via the installable PWA (PW-01).
- #160 Local folder of files — now **Partial**: live Markdown folder in Chromium (PW-07).

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week; most user-visible first.

| Priority | Gap (rows) | Effort | Build hint |
|---|---|---|---|
| 1 | Database filter builder with the database's own property types and per-type conditions (77) | M | Feed the database's property schema into the Manage views filter builder (number: =, ≠, <, >; select: is / is not; date: before / after / relative; checkbox) instead of the task-field list |
| 2 | Generative AI on images and canvas (124, 126) | M | Reuse the doc's “Generate an image” endpoint for image-to-image styles in the image menu and a canvas “Generate image” action |
| 3 | Esc on the doc peek right after Ctrl+click (N1) | S | Move focus into the peek when it opens, or let the Escape handler close an open peek regardless of focus |
| 4 | Obsidian front-matter tags as doc tags (N2) | S | In the vault reader set the page's tags from front matter instead of writing a “Tags:” line |
| 5 | Meeting detection / system audio (128) | L | Desktop shell: system-audio capture and meeting-app detection feeding the existing transcription flow |
| 6 | Folder workspace outside Chromium (160) | L | Desktop shell folder sync already planned; nothing more is possible in Safari / Firefox |
