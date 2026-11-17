# Full benchmark: Trellis vs AppFlowy — round 1

- **Tool:** AppFlowy (appflowy.com, github.com/AppFlowy-IO/AppFlowy). It is an open-source Notion alternative with documents, databases and AI, licensed AGPL-3.0. Its docs and source were read for behaviour only, and nothing was copied.
- **Source basis:** docs + code.
  - `CHANGELOG.md` (main, to 0.11.4) and the 0.12–0.14 release notes (2026).
  - The shipped `en-US.json` UI strings: slash menu, settings, shortcuts.
  - The `flowy-database2` entities: FieldType, CalculationType, filter conditions, number and date formats.
  - The AppFlowy documentation repo.
  - docs.appflowy.io and appflowy.com could not be resolved from this sandbox, so the guide pages were not read directly.
- **Date:** 2026-11-17 · **Trellis commit:** `e8cf2f7` (branch feat/sync-and-native). Tested from a frozen `git archive HEAD` copy in `fullbench/appflowy/trellis-copy/`. Nothing in /home/user/trellis was touched.
- **Auditor stance:** independent. These are the auditor's own tests through the real UI (Playwright, Chromium, locale en-US, 1280×860; 400×860 light/dark for layout). The sync-server test runs real server processes, and the PWA test builds and serves the real PWA. Any page error fails a test.
- **Tests:**
  - 96 tests in `fullbench/appflowy/`: `t-docs.js` (27), `t-tree.js` (15), `t-db.js` (26), `t-misc.js` (28).
  - Runner: `node run.js [regex]` with `NODE_PATH=/opt/node22/lib/node_modules`, which writes `results.json` (test id → pass/fail + message).
  - `gen.py` holds the row decisions, checks that every Present row's tests passed, and builds the table.
- **Result:** 93 of 96 tests pass. The 3 that fail record gaps:
  - DOC-06: a continued to-do is saved as a bullet.
  - DOC-24: no undo in the rich editor.
  - MISC-19: Ctrl+E and Ctrl+Shift+S do nothing.
- **What "Trellis's equivalent" means here:** Trellis is a GTD task manager, so AppFlowy's objects were mapped to their closest Trellis analogues.
  - A **document** is the notes of a task or Reference item (Markdown with a rich-text mode).
  - The **page tree** is the sidebar project tree.
  - A **database** is a project or saved filter with list, kanban, table and gantt views over the fixed task fields.

## Score

| Status | Rows |
|---|---|
| Present | 72 |
| Partial | 38 |
| Missing | 47 |
| Different by design | 2 |
| N/A (web) | 5 |
| Native — not testable here | 3 |
| **Total rows** | **167** |

| | |
|---|---|
| **Coverage** = Present ÷ (all − N/A − Native) | 72 ÷ 159 = **45.3%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (72 + 0.5 × 38) ÷ 159 = **57.2%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Documents | 47 | 7 | 17 | 23 | 0 | 0 | 0 | 15% | 33% |
| Page tree & sidebar | 14 | 12 | 1 | 0 | 1 | 0 | 0 | 86% | 89% |
| Databases — views | 26 | 14 | 6 | 6 | 0 | 0 | 0 | 54% | 65% |
| Databases — rows | 7 | 5 | 1 | 1 | 0 | 0 | 0 | 71% | 79% |
| Databases — properties | 22 | 11 | 5 | 6 | 0 | 0 | 0 | 50% | 61% |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Import & export | 8 | 4 | 3 | 1 | 0 | 0 | 0 | 50% | 69% |
| Collaboration | 7 | 1 | 1 | 0 | 0 | 5 | 0 | 50% | 75% |
| AI | 11 | 0 | 1 | 9 | 1 | 0 | 0 | 0% | 5% |
| Search & shortcuts | 5 | 4 | 1 | 0 | 0 | 0 | 0 | 80% | 90% |
| Settings & theming | 10 | 7 | 2 | 1 | 0 | 0 | 0 | 70% | 80% |
| Platform | 8 | 5 | 0 | 0 | 0 | 0 | 3 | 100% | 100% |

## Full table

Test outcome: ✓ = the test passed, ✗ = it failed (a failed assertion is the evidence of the gap). Absence probes (no slash menu, no find bar, script scans) pass when the feature is confirmed absent.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Documents | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | docs/knowledge | **Partial** | DOC-01 ✓ (t-docs.js) | Only a Reference item (or task) carries a rich body; it lives in the Reference list, not as a page in a tree. No page type, no page route. Reference: every page is a document in the sidebar tree. |
| 2 | Documents | Inline formatting: bold, italic, strikethrough, inline code, link (toolbar + Ctrl+B/I) | src en-US.json slashMenu | **Present** | DOC-02 ✓ (t-docs.js) |  |
| 3 | Documents | Underline, text colour and highlight colour | docs/knowledge | **Missing** | DOC-03 ✓ (t-docs.js) | No underline, colour or highlight control; nothing of the kind is stored in the Markdown. Reference: Ctrl+U underline; colour picker for text and background. |
| 4 | Documents | Headings H1–H3 (and turn back to text) | src en-US.json slashMenu | **Present** | DOC-04 ✓ (t-docs.js), DOC-17 ✓ (t-docs.js) |  |
| 5 | Documents | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | src en-US.json slashMenu | **Partial** | DOC-05 ✓ (t-docs.js) | Numbered and bulleted lists work, and indented Markdown source nests in preview, but Tab in the rich editor moves focus out instead of indenting. Reference: Tab nests the block under the one above. |
| 6 | Documents | To-do list block with checkbox; Enter continues the to-do list | src en-US.json slashMenu | **Partial** | DOC-06 ✗ (t-docs.js) | BUG: Enter after a to-do shows another to-do in the editor, but it is saved as a plain bullet ("- drill holes"), so the checkbox disappears on reload. Typing "[] " again works. |
| 7 | Documents | Quote block | src en-US.json slashMenu | **Present** | DOC-07 ✓ (t-docs.js) |  |
| 8 | Documents | Divider block (--- shortcut or menu) | src en-US.json slashMenu | **Partial** | DOC-08 ✓ (t-docs.js) | Markdown "---" renders a divider in preview; the rich editor has no divider (typing --- leaves text, no button). Reference: --- turns into a divider. |
| 9 | Documents | Code block with language picker and syntax highlighting (``` shortcut) | CL 0.10.3 | **Partial** | DOC-09 ✓ (t-docs.js) | Fenced code renders as a block (language class kept) in preview only; no highlighting, no language picker, no copy button; ``` does nothing in the rich editor. |
| 10 | Documents | Callout block with emoji icon and colour | src en-US.json slashMenu | **Missing** | DOC-10 ✓ (t-docs.js) | No callout; "> [!NOTE]" stays a quote. Reference: /callout inserts a coloured box with an emoji icon. |
| 11 | Documents | Toggle list (collapsible block with children) | src en-US.json slashMenu | **Partial** | DOC-10 ✓ (t-docs.js) | Only raw HTML <details><summary> typed in the Markdown source shows as a collapsible in preview; no toggle block in the editor. |
| 12 | Documents | Toggle headings H1–H3 | CL 0.7.3 | **Missing** | DOC-10 ✓ (t-docs.js) | Not available. |
| 13 | Documents | Math equation block (LaTeX, rendered) | src en-US.json slashMenu | **Missing** | DOC-10 ✓ (t-docs.js) | $$…$$ stays literal text. Reference: /math renders a KaTeX block. |
| 14 | Documents | Inline math formula inside text | docs/knowledge | **Missing** | DOC-10 ✓ (t-docs.js) | Not available. |
| 15 | Documents | Simple table: insert, type in cells, add rows | src en-US.json slashMenu | **Present** | DOC-11 ✓ (t-docs.js) | Stored as a Markdown pipe table. |
| 16 | Documents | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | CL 0.7.8 | **Missing** | DOC-11 ✓ (t-docs.js) | The table button only inserts a 2-column table or adds a row; no column add/delete, header toggle, resize or drag. |
| 17 | Documents | Image block: upload, caption, resize, align | CL 0.10.5 | **Partial** | DOC-12 ✓ (t-docs.js) | Inserts an image from the item's attachments and renders it; no caption, resize, alignment or image-from-URL dialog. |
| 18 | Documents | Photo gallery block | src en-US.json slashMenu | **Missing** | DOC-27 ✓ (t-docs.js) | Not available. |
| 19 | Documents | File block (attach a file inside the document) | src en-US.json slashMenu | **Partial** | DOC-13 ✓ (t-docs.js) | Files attach to the item (Links & files section), not as a block placed in the text. |
| 20 | Documents | Video, audio and PDF embed blocks | CL 0.10.5/0.10.7 | **Partial** | DOC-13 ✓ (t-docs.js) | PDF/audio can be attached (audio can be recorded) but are not embedded as playable blocks in the body. |
| 21 | Documents | Links: add/edit link; paste a URL as a mention or link preview card | CL 0.8.9 | **Partial** | DOC-14 ✓ (t-docs.js) | Link button inserts a link; bare URLs autolink in preview. No link preview card, no paste-as-mention choice. |
| 22 | Documents | Mermaid diagrams in code blocks | CL 0.10.9 | **Missing** | DOC-10 ✓ (t-docs.js) | Stays a code block. |
| 23 | Documents | Columns block (2/3/4 columns side by side) | src en-US.json slashMenu | **Missing** | DOC-10 ✓ (t-docs.js), DOC-27 ✓ (t-docs.js) | Not available. |
| 24 | Documents | Slash (/) menu to insert any block | src en-US.json slashMenu | **Missing** | DOC-15 ✓ (t-docs.js) | Typing / opens nothing. Reference: searchable menu of every block type. |
| 25 | Documents | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | DOCS appflowy-editor | **Partial** | DOC-16 ✓ (t-docs.js) | # ## ### - 1. [] > work in the rich editor; ``` and --- do not. |
| 26 | Documents | Inline Markdown shortcuts: **bold** *italic* ~~strike~~ `code` | DOCS appflowy-editor | **Present** | DOC-16 ✓ (t-docs.js), DOC-02 ✓ (t-docs.js) | BUG: the *italic* shortcut eats the space before it ("y *it*" → "yit"). |
| 27 | Documents | Floating toolbar on selection with "Turn into" | CL 0.8.7 | **Partial** | DOC-17 ✓ (t-docs.js) | A fixed toolbar above the editor formats and toggles headings/lists/quote; it does not float at the selection and has no Turn-into list for other block types. |
| 28 | Documents | Turn a block into a sub-page | CL 0.7.3 | **Missing** | DOC-27 ✓ (t-docs.js) | No pages, so no sub-pages. |
| 29 | Documents | Drag handle to move blocks; + to add a block | CL 0.7.0 | **Missing** | DOC-18 ✓ (t-docs.js) | No block handles. |
| 30 | Documents | Block menu: duplicate, delete, copy link to block, colour | CL 0.7.2 | **Missing** | DOC-18 ✓ (t-docs.js) | No block menu. |
| 31 | Documents | Inline page mention / link to page ([[ or @), clickable | src en-US.json slashMenu | **Present** | DOC-19 ✓ (t-docs.js) | "Link a task" inserts [[task:id|title]] that opens the item; works for tasks and projects. |
| 32 | Documents | @ mention a person (notifies them) | CL 0.9.7 | **Partial** | DOC-20 ✓ (t-docs.js) | @person works in comments (stored as mentions), not inside the notes body; there is nobody to notify (single user). |
| 33 | Documents | Inline date / reminder in a document (@date, "Date or Reminder") | src en-US.json slashMenu | **Missing** | DOC-21 ✓ (t-docs.js) | Dates typed in notes stay plain text: no date chip, no reminder. Reference: @date inserts a date chip that can carry a reminder. |
| 34 | Documents | "Link to page" block that shows another page as a card | src en-US.json slashMenu | **Partial** | DOC-19 ✓ (t-docs.js) | The inline token is the only form; no block-level page card. |
| 35 | Documents | Create a sub-page from inside a document (/document, + subpage) | CL 0.7.3 | **Missing** | DOC-27 ✓ (t-docs.js) | No pages. |
| 36 | Documents | Inline database inside a document (new or linked Grid / Board / Calendar) | src en-US.json slashMenu | **Missing** | DOC-27 ✓ (t-docs.js) | Not available; views exist only on project/saved-filter pages. |
| 37 | Documents | Outline / table of contents block (collapsible) | CL 0.10.3/0.10.7 | **Missing** | DOC-27 ✓ (t-docs.js) | Not available. |
| 38 | Documents | Emoji insertion (: shortcut and emoji picker) | CL 0.8.8 | **Missing** | DOC-22 ✓ (t-docs.js) | No emoji picker in notes (comments have reactions). |
| 39 | Documents | Page icon (emoji / custom image) | docs/knowledge | **Partial** | TREE-11 ✓ (t-tree.js) | Projects and saved filters take any emoji icon (sidebar + header); no image/SVG icon upload; Reference items/tasks have no icon. |
| 40 | Documents | Page cover (image / colour / gradient, reposition) | CL 0.10.9 | **Partial** | TREE-12 ✓ (t-tree.js) | Projects can show a background picture/colour behind the list (19 presets, "change daily", own photos) — closest to a cover; no cover banner on top of a document and no reposition. |
| 41 | Documents | Find and replace inside a document | docs/knowledge | **Missing** | DOC-23 ✓ (t-docs.js) | Only the browser's own find. Reference: Ctrl+F find bar with replace / replace all. |
| 42 | Documents | Undo / redo in the editor | docs/knowledge | **Missing** | DOC-24 ✗ (t-docs.js) | BUG: Ctrl+Z in the rich editor does not undo typing (text stays). Reference: full undo/redo history. |
| 43 | Documents | Paste Markdown or HTML and keep the structure | CL 0.8.4 | **Present** | DOC-25 ✓ (t-docs.js) | Pasted HTML keeps inline style attributes (font-size) — minor. |
| 44 | Documents | Document width setting (standard / full width) | CL 0.7.0 | **Missing** | DOC-27 ✓ (t-docs.js) | Not available. |
| 45 | Documents | Lock a page (read-only) | CL 0.8.4 | **Missing** | DOC-27 ✓ (t-docs.js) | Not available (only archived projects are read-only). |
| 46 | Documents | Text direction: LTR / RTL / auto per paragraph | src en-US.json settings | **Partial** | DOC-26 ✓ (t-docs.js) | RTL follows the UI language only; Hebrew text in an English UI stays left-to-right. Reference: Auto / RTL / LTR setting. |
| 47 | Documents | Word and character count | docs/knowledge | **Missing** | DOC-27 ✓ (t-docs.js) | Not available. |
| 48 | Page tree & sidebar | Nested pages in the sidebar tree, expand / collapse | docs/knowledge | **Present** | TREE-01 ✓ (t-tree.js) | The tree holds projects (task lists with notes), not documents. |
| 49 | Page tree & sidebar | Create a sub-page from a page | CL 0.7.2 | **Present** | TREE-01 ✓ (t-tree.js) | Project menu → Create sub-project; no + button on hover in the sidebar. |
| 50 | Page tree & sidebar | Rename a page | CL 0.7.1 | **Present** | TREE-02 ✓ (t-tree.js) | Through Edit project; no inline title editing on the page. |
| 51 | Page tree & sidebar | Favourites: add / remove, shown first in the sidebar, reorder | CL 0.8.1 | **Present** | TREE-03 ✓ (t-tree.js) |  |
| 52 | Page tree & sidebar | Recent pages | docs/knowledge | **Partial** | TREE-04 ✓ (t-tree.js) | Recently visited places appear first in Quick Open (Ctrl+O); no Recent section in the sidebar. |
| 53 | Page tree & sidebar | Trash: restore, delete permanently | docs/knowledge | **Present** | TREE-05 ✓ (t-tree.js) |  |
| 54 | Page tree & sidebar | Duplicate a page with its content | docs/knowledge | **Present** | TREE-06 ✓ (t-tree.js) |  |
| 55 | Page tree & sidebar | Move a page under another parent | CL 0.7.0 | **Present** | TREE-07 ✓ (t-tree.js) |  |
| 56 | Page tree & sidebar | Reorder pages by drag in the sidebar | docs/knowledge | **Present** | TREE-08 ✓ (t-tree.js) |  |
| 57 | Page tree & sidebar | Spaces: named sections of the sidebar that group pages | docs/knowledge | **Present** | TREE-09 ✓ (t-tree.js) | Areas group projects under headings; space permissions (public/private) are multi-user — see 135. |
| 58 | Page tree & sidebar | Several workspaces: create and switch | docs/knowledge | **Present** | TREE-10 ✓ (t-tree.js) |  |
| 59 | Page tree & sidebar | Breadcrumbs for nested pages | CL 0.10.9 | **Present** | TREE-13 ✓ (t-tree.js) |  |
| 60 | Page tree & sidebar | Hide / show the sidebar | docs/knowledge | **Present** | TREE-14 ✓ (t-tree.js) | Ctrl+\ (focus mode); sidebar width cannot be dragged. |
| 61 | Page tree & sidebar | Open pages in tabs | CL 0.12.2 | **Different by design** | TREE-15 ✓ (t-tree.js) | Every page has its own URL, so browser tabs replace AppFlowy's in-app tab strip. |
| 62 | Databases — views | Grid view: rows and property columns | docs/knowledge | **Present** | DB-01 ✓ (t-db.js) | Columns are a fixed set of task fields. |
| 63 | Databases — views | Edit cells directly in the grid | docs/knowledge | **Missing** | DB-02 ✓ (t-db.js) | Clicking a cell opens the row detail; cells are read-only. |
| 64 | Databases — views | Add a row from the bottom of the grid | docs/knowledge | **Present** | DB-01 ✓ (t-db.js) |  |
| 65 | Databases — views | Show / hide properties per view | docs/knowledge | **Present** | DB-03 ✓ (t-db.js) |  |
| 66 | Databases — views | Reorder and resize columns | docs/knowledge | **Missing** | DB-03 ✓ (t-db.js) | No drag or resize handles. |
| 67 | Databases — views | Sort by one or more properties | docs/knowledge | **Present** | DB-04 ✓ (t-db.js) |  |
| 68 | Databases — views | Filters with per-type conditions (text contains, number >, date before, select is, checkbox) | src filter_entities | **Present** | DB-05 ✓ (t-db.js) | Filters are a typed query (validated) instead of per-field menus. |
| 69 | Databases — views | Advanced filters: AND / OR groups | CL 0.11.1 | **Present** | DB-05 ✓ (t-db.js) |  |
| 70 | Databases — views | Group rows by a property in the Grid | CL 0.11.1 | **Missing** | DB-06 ✓ (t-db.js) | Table has no grouping (only Next Actions lists group by context/project/area/energy/priority). |
| 71 | Databases — views | Board view: cards in columns | docs/knowledge | **Present** | DB-07 ✓ (t-db.js) | Columns are the board's own buckets, not options of a select property. |
| 72 | Databases — views | Drag cards between and within columns | docs/knowledge | **Present** | DB-07 ✓ (t-db.js) |  |
| 73 | Databases — views | Board columns: add, rename, delete, hide, reorder, colours | CL 0.7.0 | **Partial** | DB-07 ✓ (t-db.js) | Add/rename/delete/collapse/move work; no column colours. |
| 74 | Databases — views | Board grouped by a property (select, multi-select, checkbox, date, person…) | docs/knowledge | **Partial** | DB-08 ✓ (t-db.js) | Columns can be filters (e.g. due this week), but there is no "group by property". |
| 75 | Databases — views | Card properties and card cover image | CL 0.7.0 | **Partial** | DB-09 ✓ (t-db.js) | Cards show fixed chips (dates, tags, priority); no choice of properties, no cover. |
| 76 | Databases — views | Calendar view (month / week) of rows by date | docs/knowledge | **Present** | DB-10 ✓ (t-db.js) |  |
| 77 | Databases — views | Drag a row to another day to reschedule | docs/knowledge | **Present** | DB-10 ✓ (t-db.js) |  |
| 78 | Databases — views | Unscheduled rows panel in the calendar | docs/knowledge | **Present** | DB-11 ✓ (t-db.js) | In the week view. |
| 79 | Databases — views | Create a row on a chosen day | docs/knowledge | **Present** | DB-10 ✓ (t-db.js) | Pick the day, then quick add. |
| 80 | Databases — views | Calendar settings: date property used, first day of week, show weekends | docs/knowledge | **Partial** | DB-10 ✓ (t-db.js) | Week start only; no choice of date property, no hide-weekends. |
| 81 | Databases — views | Gallery view | CL 0.11.1 | **Missing** | DB-13 ✓ (t-db.js) | Not available. |
| 82 | Databases — views | List view | CL 0.11.1 | **Present** | DB-12 ✓ (t-db.js) |  |
| 83 | Databases — views | Chart view (bar / pie / line from a property) | CL 0.11.1 | **Partial** | DB-14 ✓ (t-db.js) | An Analytics page charts tasks by property, but a project cannot have a Chart view. |
| 84 | Databases — views | Feed view | CL 0.11.2 | **Missing** | DB-13 ✓ (t-db.js) | Not available. |
| 85 | Databases — views | Form view to collect new rows | RN 0.14.2 | **Missing** | DB-13 ✓ (t-db.js) | Not available. |
| 86 | Databases — views | Several views per database: add, rename, delete | docs/knowledge | **Present** | DB-01 ✓ (t-db.js) |  |
| 87 | Databases — views | Linked view: the same rows shown elsewhere with its own filter/layout | src en-US.json slashMenu | **Partial** | DB-15 ✓ (t-db.js) | A saved filter is a live view across projects with its own views; it cannot be placed inside a document. |
| 88 | Databases — rows | Row detail page: properties plus a document body | docs/knowledge | **Present** | DB-16 ✓ (t-db.js) |  |
| 89 | Databases — rows | Row as a full page (open full page, favourite, mention) | RN 0.13.0 | **Partial** | DB-16 ✓ (t-db.js), DOC-19 ✓ (t-docs.js) | Opens as a side panel or popup and can be linked with [[ ]]; not a full page, cannot be favourited in the sidebar. |
| 90 | Databases — rows | Duplicate, delete, insert rows | docs/knowledge | **Present** | DB-17 ✓ (t-db.js) |  |
| 91 | Databases — rows | Select several rows and act on them together | CL 0.11.1 | **Present** | DB-17 ✓ (t-db.js) |  |
| 92 | Databases — rows | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | src CalculationType | **Missing** | DB-18 ✓ (t-db.js) | Not available. |
| 93 | Databases — rows | Search inside a database | CL 0.10.9 | **Present** | DB-05 ✓ (t-db.js) | Through a view filter (title like %…%) or the board search box. |
| 94 | Databases — rows | Compact mode | CL 0.8.5 | **Present** | DB-19 ✓ (t-db.js) |  |
| 95 | Databases — properties | Text property | src FieldType enum | **Partial** | DB-20 ✓ (t-db.js) | Title and notes only; no extra text properties. |
| 96 | Databases — properties | Number property | src FieldType enum | **Partial** | DB-20 ✓ (t-db.js) | Built-in numbers (estimate, % done) only. |
| 97 | Databases — properties | Number formats (currency, percent, thousands separator) | src NumberFormatPB | **Missing** | DB-20 ✓ (t-db.js) | Not available. |
| 98 | Databases — properties | Single select with coloured options | src FieldType enum | **Partial** | DB-21 ✓ (t-db.js) | Status/priority and workflow states (coloured) are fixed fields; no user-defined select. |
| 99 | Databases — properties | Multi-select with coloured options, created inline | src FieldType enum | **Present** | DB-21 ✓ (t-db.js) | Tags (and contexts) are one global multi-select. |
| 100 | Databases — properties | Date property with time and format | src FieldType enum | **Present** | DB-22 ✓ (t-db.js) |  |
| 101 | Databases — properties | Date range (start → end) | src FieldType enum | **Present** | DB-22 ✓ (t-db.js) |  |
| 102 | Databases — properties | Checkbox property | src FieldType enum | **Partial** | DB-20 ✓ (t-db.js) | Only the built-in Done checkbox. |
| 103 | Databases — properties | URL property | src FieldType enum | **Present** | DB-23 ✓ (t-db.js) | Links list on the row. |
| 104 | Databases — properties | Checklist property with progress | src FieldType enum | **Present** | DB-23 ✓ (t-db.js) |  |
| 105 | Databases — properties | Relation to rows (two-way) | CL 0.10.7 | **Present** | DB-24 ✓ (t-db.js) |  |
| 106 | Databases — properties | Rollup of related rows | CL 0.10.9 | **Missing** | DB-25 ✓ (t-db.js) | Not available. |
| 107 | Databases — properties | Created time and last modified time | src FieldType enum | **Present** | DB-20 ✓ (t-db.js) |  |
| 108 | Databases — properties | Person property | CL 0.10.0 | **Partial** | DB-26 ✓ (t-db.js) | One assignee/waiting-for name per row; no workspace members. |
| 109 | Databases — properties | Files & media property | src FieldType enum | **Present** | DB-23 ✓ (t-db.js) |  |
| 110 | Databases — properties | Time property (duration / time tracking) | src FieldType enum | **Present** | DB-20 ✓ (t-db.js) |  |
| 111 | Databases — properties | AI Summary property (auto-filled) | src FieldType enum | **Missing** | DB-25 ✓ (t-db.js) | Not available. |
| 112 | Databases — properties | AI Translate property (auto-filled) | src FieldType enum | **Missing** | DB-25 ✓ (t-db.js) | Not available. |
| 113 | Databases — properties | Add a property of a chosen type; change a property's type keeping data | docs/knowledge | **Missing** | DB-20 ✓ (t-db.js), DB-25 ✓ (t-db.js) | The field set is fixed. |
| 114 | Databases — properties | Rename / delete / duplicate a property; property icons | CL 0.7.1 | **Missing** | DB-25 ✓ (t-db.js) | Not available. |
| 115 | Databases — properties | Hide properties in the row detail | docs/knowledge | **Present** | DB-16 ✓ (t-db.js) |  |
| 116 | Databases — properties | Reminder on a date property | docs/knowledge | **Present** | DB-22 ✓ (t-db.js) |  |
| 117 | Templates | Template gallery: browse and use ready-made templates | docs/knowledge | **Present** | MISC-01 ✓ (t-misc.js) | Bundled only; no online community gallery. |
| 118 | Templates | Save your own page as a template and reuse it | docs/knowledge | **Present** | MISC-02 ✓ (t-misc.js) |  |
| 119 | Import & export | Import Markdown / text files as pages | docs/knowledge | **Partial** | MISC-03 ✓ (t-misc.js) | Markdown checkboxes become tasks (Obsidian importer); the file is not imported as a document. |
| 120 | Import & export | Import CSV as a database | docs/knowledge | **Present** | MISC-04 ✓ (t-misc.js) |  |
| 121 | Import & export | Import a Notion export | DOCS guides/import-from-notion.md | **Missing** | MISC-05 ✓ (t-misc.js) | Not available. |
| 122 | Import & export | Export a page as Markdown | CL 0.8.4 | **Partial** | MISC-06 ✓ (t-misc.js) | TaskNotes ZIP: one Markdown file per task; not "this page". |
| 123 | Import & export | Export a database as CSV | docs/knowledge | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 124 | Import & export | Export as HTML | docs/knowledge | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 125 | Import & export | Export as PDF | CL 0.11.1 | **Partial** | MISC-08 ✓ (t-misc.js) | Project Print → browser print dialog (save as PDF); no direct PDF export. |
| 126 | Import & export | Workspace backup and restore | CL 0.9.7 | **Present** | MISC-09 ✓ (t-misc.js) |  |
| 127 | Collaboration | Real-time co-editing with cursors | docs/knowledge | **N/A (web)** | — | Multi-user, out of scope. |
| 128 | Collaboration | Invite members; roles and guests | CL 0.9.4 | **N/A (web)** | — | Multi-user, out of scope. |
| 129 | Collaboration | Share a page privately; "Shared with me" | CL 0.9.4 | **N/A (web)** | — | Multi-user, out of scope. |
| 130 | Collaboration | Publish a page to the web with a custom URL | CL 0.7.3 | **N/A (web)** | — | Public sharing service, out of scope. |
| 131 | Collaboration | Space permissions | RN 0.14.0 | **N/A (web)** | — | Multi-user, out of scope. |
| 132 | Collaboration | Notification centre (mentions, reminders, activity) | CL 0.11.4 | **Partial** | MISC-10 ✓ (t-misc.js) | Reminder alerts and an Activity page; no mentions inbox (single user). |
| 133 | Collaboration | Copy a link to a page | CL 0.7.1 | **Present** | MISC-11 ✓ (t-misc.js) |  |
| 134 | AI | AI writer: continue writing | CL 0.8.5 | **Missing** | MISC-13 ✓ (t-misc.js) | With the host model available, notes have no AI actions. |
| 135 | AI | AI: improve writing, fix spelling, make shorter / longer | CL 0.8.5 | **Missing** | MISC-13 ✓ (t-misc.js) | Not available. |
| 136 | AI | AI: summarise / explain a selection | docs/knowledge | **Missing** | MISC-13 ✓ (t-misc.js) | Not available. |
| 137 | AI | AI: translate a selection | docs/knowledge | **Missing** | MISC-13 ✓ (t-misc.js) | Not available. |
| 138 | AI | Ask AI anything (slash / space) | src en-US.json slashMenu | **Missing** | MISC-13 ✓ (t-misc.js) | Not available. |
| 139 | AI | AI chat using workspace pages as sources | CL 0.7.9 | **Missing** | MISC-13 ✓ (t-misc.js) | Not available. |
| 140 | AI | Choice of model; local AI (Ollama) | CL 0.8.7 | **Different by design** | MISC-14 ✓ (t-misc.js) | Web: the host's Claude model; native apps: bring-your-own-key providers. |
| 141 | AI | AI meeting notes and transcription | CL 0.10.7/0.10.9 | **Missing** | MISC-15 ✓ (t-misc.js) | Audio can be recorded and attached; no transcript or notes. |
| 142 | AI | AI overview in search | CL 0.9.3 | **Missing** | MISC-13 ✓ (t-misc.js) | Not available. |
| 143 | AI | AI turns text into action items | CL 0.11.1 | **Partial** | MISC-12 ✓ (t-misc.js) | AI "Break down" turns one task into checklist steps; it does not read a document for action items. |
| 144 | AI | AI image generation | CL 0.8.1 | **Missing** | MISC-13 ✓ (t-misc.js) | Not available. |
| 145 | Search & shortcuts | Search across page titles and content | CL 0.9.2 | **Present** | MISC-16 ✓ (t-misc.js) |  |
| 146 | Search & shortcuts | Quick open / command palette by keyboard | docs/knowledge | **Present** | MISC-17 ✓ (t-misc.js) |  |
| 147 | Search & shortcuts | Customisable keyboard shortcuts | src en-US.json settings | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 148 | Search & shortcuts | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | docs/knowledge | **Partial** | MISC-19 ✗ (t-misc.js) | Ctrl+B / Ctrl+I only. |
| 149 | Search & shortcuts | Shortcut help | src en-US.json settings | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 150 | Settings & theming | Light / dark / system theme | src en-US.json settings | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 151 | Settings & theming | Built-in colour themes | src en-US.json settings | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 152 | Settings & theming | Upload a custom theme | src en-US.json settings | **Partial** | MISC-21 ✓ (t-misc.js) | Accent colour picker only. |
| 153 | Settings & theming | Font family | src en-US.json settings | **Missing** | MISC-21 ✓ (t-misc.js) | Not available. |
| 154 | Settings & theming | Font size / UI scale | src en-US.json settings | **Partial** | MISC-21 ✓ (t-misc.js) | List density only. |
| 155 | Settings & theming | Date format and time format | src en-US.json settings | **Present** | MISC-22 ✓ (t-misc.js) | 12/24-hour follows the language. |
| 156 | Settings & theming | First day of the week | CL 0.9.8 | **Present** | MISC-22 ✓ (t-misc.js) |  |
| 157 | Settings & theming | Interface languages and RTL layout | src en-US.json settings | **Present** | MISC-23 ✓ (t-misc.js) |  |
| 158 | Settings & theming | Date, language and week start sync across devices | CL 0.9.8 | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 159 | Settings & theming | Notification settings | CL 0.10.3 | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 160 | Platform | Offline / local-first: works with no network | docs/knowledge | **Present** | MISC-25 ✓ (t-misc.js) | With the CDN blocked (file:// or no network) the Markdown preview falls back to a reduced renderer: no dividers, images or nested lists. The PWA bundles the libraries. |
| 161 | Platform | Self-hosted server (Docker) | docs/knowledge | **Present** | MISC-26 ✓ (t-misc.js) |  |
| 162 | Platform | Sync across devices | docs/knowledge | **Present** | MISC-26 ✓ (t-misc.js) |  |
| 163 | Platform | Web app (installable) | CL 0.7.9 | **Present** | MISC-27 ✓ (t-misc.js) |  |
| 164 | Platform | Desktop apps (macOS, Windows, Linux) | docs/knowledge | **Native — not testable here** | — | desktop/ (Tauri). |
| 165 | Platform | Mobile apps (iOS, Android) | docs/knowledge | **Native — not testable here** | — | mobile/ (Capacitor). |
| 166 | Platform | Share to the app; home-screen widgets | CL 0.9.9/0.10.0 | **Native — not testable here** | — | Android "Share to Trellis" in mobile/scripts/setup-native.js; no widgets found. |
| 167 | Platform | Phone-width layout (and dark mode) | docs/knowledge | **Present** | MISC-28 ✓ (t-misc.js) |  |

## Changed vs previous report

There is no previous AppFlowy report. This is round 1, so every row is new.

## Checklist notes

- **Rows.** The 167 rows cover AppFlowy's single-user features as of 2026 (0.14.x): documents and editor, page tree, databases (views, rows, properties), templates, import/export, collaboration, AI, search and shortcuts, settings, platform.
- **Removed: formula property.** The brief asked for one, but AppFlowy has no formula property: FieldType 0–14 lists none, and no release note mentions one. The row was left out rather than counted as a Trellis gap.
- **Merged rows.**
  - "Toggle sidebar shortcut" is part of row 60.
  - "Turn into" is part of row 27.
  - "Database search" is row 93.
  - AI Summary and Translate fields are rows 111 and 112.
- **How rows were judged on Trellis's objects.** A tree, view or property row is Present only when the behaviour matches on that object. The absence of document pages and of user-defined properties is scored once, in rows 1, 28, 35, 36, 95–98, 102 and 113.
- **CDN libraries.** `index.html` loads marked 12.0.2, DOMPurify 3.1.6 and SortableJS 1.15.2 from cdnjs/jsdelivr, which a claude.ai artifact allows. The runner serves those exact pinned files from `appflowy/vendor/`, the same files the app's build script vendors. Every other host is aborted. See bug 6 for the behaviour without them.
- **Collaboration.** Rows 127–131 are marked N/A because they are multi-user features, out of scope for a single-user benchmark, as the brief instructed.
- **AI.** Rows were judged with a mocked host model (`window.claude.use('sample')`).
  - The mock shows Trellis's AI path works: "Suggest steps" lists suggestions and adds the picked ones as checklist items (MISC-12).
  - The writing features are Missing, not N/A, because the page could offer them through the host model.
  - Model choice is Different by design: on the web the host model is used; the native apps use bring-your-own-key providers (OpenAI, Anthropic, Gemini).

## Bugs found while testing

1. **The rich editor has no undo.** Ctrl+Z in the rich notes editor (`#ux-rich`) does not undo typing (DOC-24). **Row 42.**
2. **A continued to-do loses its checkbox when saved.** After "[] item", Enter shows another to-do row, but it is saved as a plain bullet ("- drill holes"), so the checkbox is gone after reload (DOC-06). **Row 6.**
3. **The italic shortcut eats the space before it.** Typing `y *it* ` gives "yit": the italic rule `(?:^|[^*])\*…\*` in `ui-extra.js` consumes the preceding character (DOC-16). **Row 26.**
4. **Tab leaves the editor.** In a rich-editor list item, Tab moves focus out of the editor instead of nesting the item (DOC-05). **Row 5.**
5. **Backup and CSV cannot be downloaded outside claude.ai.** With no download capability (plain browser or file://), "Export backup (JSON)" and "Export Mindwtr CSV" only open a "Copy your export" text box (`deliver()` in `ui-flows.js`). The TaskNotes ZIP and HTML exports in the same page do download a file (MISC-07, MISC-09).
6. **The offline Markdown preview drops content.** When the CDN copies of marked and DOMPurify cannot load (file:// with no network), the preview drops dividers, images (even `data:` images) and nested lists; "- a\n  - b" renders flat. The PWA bundles the libraries, so the installed app is fine (reproduce with the test option `noVendor: true` in lib.js, which stops serving the vendored libraries).
7. **Pasted HTML keeps inline styles.** Pasted HTML keeps `style="font-size:14px"` and similar attributes inside the notes (DOC-25). This is cosmetic.
8. **Layout at 400 px: no problems found** (MISC-28).
   - Checked in light and dark mode: inbox, calendar, templates, settings/data, analytics, a project in list, table and kanban views, and the drawer holding a 5-column Markdown table.
   - No horizontal page scroll and no page errors. The dark drawer reads `rgb(24,30,26)` on `rgb(228,233,229)`.
   - Screenshots: `appflowy/narrow-light.png`, `appflowy/narrow-dark.png`.

## Prioritised gap list and build packages

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Priority: P1 is core to AppFlowy and of high user value, P2 is valuable, P3 is polish.

Each package adds a new module of its own. It reaches shared code only through the existing hooks: `ROUTES`, `BODY`, `ACT`, `AFTER`, `DRAWER_SECTIONS`, `ROW_META`, `NAV_EXTRA`, the `W5BRich` / `ux-rt` rich-editor hooks, and wrapping `notesMarkdownHTML`. The packages can therefore go to separate builder agents. There is one one-way dependency: package C exposes a property registry (`window.AFDB.registerType`) that package D's AI fields use; D can stub it until C lands. Package B reuses package A's editor for page bodies, and works with the current rich editor until A lands.

### Package A — `appflowy-editor.js`: block editor for notes. Overall L (about 3–4 weeks)

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | 42, 6, 26, 5 | Undo/redo stack; fix to-do continuation and the italic-space bug; Tab / Shift+Tab nesting | S |
| P1 | 24 | Slash menu: searchable block list at the caret, keyboard navigation | M |
| P1 | 8, 9, 25 | Divider and code block (language picker, highlighting, copy) in the rich editor; ``` and --- shortcuts | M |
| P1 | 10, 11, 12 | Callout (emoji, colour), toggle list, toggle headings (stored Markdown-compatibly, e.g. `> [!NOTE]`, `<details>`) | M |
| P2 | 27, 29, 30 | Floating selection toolbar with Turn into; block drag handle and block menu (duplicate, delete, copy link to block) | M |
| P2 | 3, 148 | Underline, text and highlight colours; Ctrl+U / Ctrl+E / Ctrl+Shift+S / Ctrl+K | S |
| P2 | 13, 14, 22 | Math (KaTeX) block and inline formula; Mermaid in code blocks (cdnjs, pinned versions) | M |
| P2 | 16, 17, 18 | Table extras (columns, header toggle, resize); image caption, resize and align; photo gallery | M |
| P2 | 19, 20, 21 | File, video, audio and PDF blocks placed in the text; link preview card and paste-as-mention | M |
| P2 | 33, 38 | Inline @date chip with optional reminder (writes a task reminder); ":" emoji picker | M |
| P3 | 23, 41, 46, 47 | Columns block; find and replace; per-paragraph text direction; word and character count | M |

### Package B — `appflowy-pages.js`: document pages and the page tree. Overall L (about 3 weeks)

Adds a real page record type (synced and backed up like projects) with its own sidebar tree group, a `page-<id>` route, and a Markdown body.

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | 1, 28, 35 | Free-standing pages with title, icon and body; nested sub-pages; create a sub-page from inside a page; turn blocks into a sub-page | L |
| P1 | 34, 36, 87 | Page link card; embed a project or saved-filter view (grid, board, calendar) inside a page as a linked view | M |
| P2 | 39, 40 | Image or SVG page icons; cover banner (image, colour, gradient, reposition) on pages and projects | M |
| P2 | 37, 44, 45 | Outline / table of contents block; page width setting; lock page | S |
| P2 | 52, 89 | Recent section in the sidebar; open a task as a full page that can be favourited | S |
| P2 | 119, 121, 122, 125 | Import Markdown files as pages; Notion ZIP import (pages + CSV databases); export a page as Markdown or PDF | M |

### Package C — `appflowy-db.js`: user-defined properties and database views. Overall L (about 4 weeks)

Adds `project.fields[]` (`{id, name, type, options, format, icon}`) and per-task `task.cf = {fieldId: value}`. It extends the table columns, the kanban grouping and the drawer through `DRAWER_SECTIONS`.

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | 113, 95, 96, 98, 102, 114 | Add, rename, delete and duplicate properties (text, number, select, multi-select, date, checkbox, URL, person, files); change type keeping data; property icons | L |
| P1 | 63, 66 | Edit cells in the grid with keyboard navigation; drag to reorder and resize columns | M |
| P1 | 92 | Calculation row (sum, average, median, min, max, count, empty, not empty) per view | S |
| P1 | 70, 74, 73 | Group by any select, multi-select, checkbox, date or person property in grid and board; board columns coloured from the option colours | M |
| P2 | 97 | Number formats (currency list, percent, thousands separator) | S |
| P2 | 106 | Rollup over relations (count, sum, average, min, max, percent checked, show values) | M |
| P2 | 75, 80 | Choose card properties and a card cover; calendar picks its date property and can hide weekends | S |
| P2 | 81, 84, 85, 83 | Gallery, Feed and Form views (a fill-in form that creates a row); Chart view per project (bar, pie, line from a property) | L |

### Package D — `appflowy-ai.js` (+ small settings extras): AI writer and AI fields through the host model. Overall M (about 1.5–2 weeks)

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | 134–138 | AI writer on notes and pages: continue, improve, fix spelling, shorter/longer, summarise, explain, translate, Ask AI anything; result shown for accept or discard | M |
| P2 | 111, 112 | AI Summary and AI Translate property types (registered into package C), filled on demand | S |
| P2 | 139, 142 | AI chat answering from the user's pages and tasks (local retrieval + host model); AI overview in search | M |
| P3 | 141, 143, 144 | Transcribe a recorded audio attachment into notes with action items that become tasks; image generation, only if the host offers it | M |
| P3 | 152, 153, 154, 132 | Theme file import; font family and font size / UI scale settings; mentions in the notification centre | S |

### Small fixes outside the packages

- Bug 5, export delivery without the downloads capability: S.
- Bug 6, offline preview: S. Ship the three libraries with the artifact, or teach the fallback renderer `---`, images and nested lists.
- Bug 7, strip inline styles on paste: S.
