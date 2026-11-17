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
| 1 | Documents | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | docs/knowledge | **Present (fixed)** | AFP-01–05 (app/test/appflowy-pages.smoke.js); was: DOC-01 ✓ (t-docs.js) | Wave 8 (js/appflowy-pages.js): free-standing pages (`settings.pages`, synced per page like any settings map, purged pages travel as tombstones; in JSON backups) with title, icon, cover and a Markdown body edited in builder A's block editor; own `page-<id>` route; Pages tree in the sidebar; Trash tab with restore and retention purge; pages belong to a workspace; found by Search and the command palette. |
| 2 | Documents | Inline formatting: bold, italic, strikethrough, inline code, link (toolbar + Ctrl+B/I) | src en-US.json slashMenu | **Present** | DOC-02 ✓ (t-docs.js) |  |
| 3 | Documents | Underline, text colour and highlight colour | docs/knowledge | **Present (fixed)** | AFE-10 (app/test/appflowy-editor.smoke.js); was: DOC-03 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Underline (Ctrl+U, toolbar), nine text colours and nine background colours from the floating toolbar, the block menu and the fixed toolbar; ==highlight== (Ctrl+Shift+H). Stored as `<u>…</u>`, `<span class="afe-c-red">…</span>`, `<mark class="afe-bg-blue">…</mark>` and `==…==`; shown in the preview. |
| 4 | Documents | Headings H1–H3 (and turn back to text) | src en-US.json slashMenu | **Present** | DOC-04 ✓ (t-docs.js), DOC-17 ✓ (t-docs.js) |  |
| 5 | Documents | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | src en-US.json slashMenu | **Present (fixed)** | AFE-04, AFE-05 (app/test/appflowy-editor.smoke.js); was: DOC-05 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Tab / Shift+Tab nest and un-nest bulleted, numbered and to-do items (any depth, focus stays in the editor); Tab on a paragraph under a list nests it as an item. Stored as indented Markdown; the offline preview keeps the nesting. |
| 6 | Documents | To-do list block with checkbox; Enter continues the to-do list | src en-US.json slashMenu | **Present (fixed)** | AFE-02 (app/test/appflowy-editor.smoke.js); was: DOC-06 ✗ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Bug fixed: Enter after a to-do creates a real to-do (checkbox) that is saved as `- [ ]`; Enter on an empty to-do leaves the list; checkboxes survive reload. |
| 7 | Documents | Quote block | src en-US.json slashMenu | **Present** | DOC-07 ✓ (t-docs.js) |  |
| 8 | Documents | Divider block (--- shortcut or menu) | src en-US.json slashMenu | **Present (fixed)** | AFE-07, AFE-08 (app/test/appflowy-editor.smoke.js); was: DOC-08 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): `---` + Enter (or space), /divider, the fixed toolbar's — button. |
| 9 | Documents | Code block with language picker and syntax highlighting (``` shortcut) | CL 0.10.3 | **Present (fixed)** | AFE-08 (app/test/appflowy-editor.smoke.js); was: DOC-09 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): ``` + Enter/space or /code starts a code block; language picker (22 languages, ```lang stored), built-in syntax highlighting (editor and preview), Copy button; Enter twice on an empty last line leaves the block. Highlighting adds token spans inside `<code>`. |
| 10 | Documents | Callout block with emoji icon and colour | src en-US.json slashMenu | **Present (fixed)** | AFE-09 (app/test/appflowy-editor.smoke.js); was: DOC-10 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /callout: coloured box with an emoji icon; click the icon to change the emoji and the colour (Note, Tip, Important, Warning, Caution). Stored as a GitHub alert `> [!WARNING] 🔥`; rendered as a callout in the preview. |
| 11 | Documents | Toggle list (collapsible block with children) | src en-US.json slashMenu | **Present (fixed)** | AFE-09 (app/test/appflowy-editor.smoke.js); was: DOC-10 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /toggle (or `>> `): collapsible block with a title and Markdown body; Enter in the title goes into the body; the arrow folds it. Stored as `<details>`/`<summary>` with the open state. |
| 12 | Documents | Toggle headings H1–H3 | CL 0.7.3 | **Present (fixed)** | AFE-09 (app/test/appflowy-editor.smoke.js); was: DOC-10 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /toggle heading 1–3; stored as `<summary><h2>…</h2></summary>`. |
| 13 | Documents | Math equation block (LaTeX, rendered) | src en-US.json slashMenu | **Present (fixed)** | AFE-12 (app/test/appflowy-editor.smoke.js); was: DOC-10 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /math or `$$` + Enter: LaTeX block edited in a small panel with live preview. Renders with KaTeX 0.16.9 from cdnjs when it loads; otherwise (artifact offline, tests) a built-in TeX → MathML renderer (fractions, roots, scripts, Greek, operators). Stored as `$$ … $$`. |
| 14 | Documents | Inline math formula inside text | docs/knowledge | **Present (fixed)** | AFE-12 (app/test/appflowy-editor.smoke.js); was: DOC-10 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): `$x^2$` + space, the floating toolbar's ∑ or /inline formula; click to edit. Prices like "$5 and $10" are not treated as formulas. |
| 15 | Documents | Simple table: insert, type in cells, add rows | src en-US.json slashMenu | **Present** | DOC-11 ✓ (t-docs.js) | Stored as a Markdown pipe table. |
| 16 | Documents | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | CL 0.7.8 | **Partial (improved)** | AFE-13 (app/test/appflowy-editor.smoke.js); was: DOC-11 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Table toolbar inside a table: add row above/below, add column left/right, delete row/column, header row on/off, column alignment, delete table (stored in the pipe table: alignment row; no header = empty header row). Left: column resize (Markdown cannot store widths), dragging rows/columns, blocks inside cells. |
| 17 | Documents | Image block: upload, caption, resize, align | CL 0.10.5 | **Present (fixed)** | AFE-14 (app/test/appflowy-editor.smoke.js); was: DOC-12 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /image: from the item's attachments, an upload, or a web address. Click an image for alignment (left/centre/right), width (25/50/75/100 %) and a caption; stored Obsidian-style `![caption\|50%\|center](src)`. Resize is by preset widths, not a drag handle. |
| 18 | Documents | Photo gallery block | src en-US.json slashMenu | **Present (fixed)** | AFE-14 (app/test/appflowy-editor.smoke.js); was: DOC-27 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /photo gallery: image grid with add and remove; stored as a `:::gallery` fence of image lines. |
| 19 | Documents | File block (attach a file inside the document) | src en-US.json slashMenu | **Present (fixed)** | AFE-15 (app/test/appflowy-editor.smoke.js); was: DOC-13 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /file: uploads to the item's attachments and places a file block in the text; stored as `[name](attachment:id "file")`. In pages without a task, small files (≤ 2 MB) are kept inline as data URLs. |
| 20 | Documents | Video, audio and PDF embed blocks | CL 0.10.5/0.10.7 | **Present (fixed)** | AFE-15 (app/test/appflowy-editor.smoke.js); was: DOC-13 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /video, /audio, /pdf: playable video and audio players and an embedded PDF (attachment or web address); stored as `[name](src "video")` (or `"audio"`, `"pdf"`). Where the browser or the artifact's CSP cannot load the source, the block degrades to a download link. |
| 21 | Documents | Links: add/edit link; paste a URL as a mention or link preview card | CL 0.8.9 | **Partial (improved)** | AFE-15 (app/test/appflowy-editor.smoke.js); was: DOC-14 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Pasting a URL offers Link / Mention / Link preview card (AppFlowy's paste menu); /link preview inserts a card; Ctrl+K edits links. Stored as `[label](url "mention")` / `[title](url "card")`. Left: the card shows the page's address and title text only — page metadata (title, description, image) is not fetched, by design, because the artifact cannot reach other hosts. |
| 22 | Documents | Mermaid diagrams in code blocks | CL 0.10.9 | **Present (fixed)** | AFE-12 (app/test/appflowy-editor.smoke.js); was: DOC-10 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): ```mermaid code blocks render a diagram under the code (editor and preview) with Mermaid 10.9.1 from cdnjs; when the library cannot load, a note says so and the source is kept. |
| 23 | Documents | Columns block (2/3/4 columns side by side) | src en-US.json slashMenu | **Present (fixed)** | AFE-18 (app/test/appflowy-editor.smoke.js); was: DOC-10 ✓ (t-docs.js), DOC-27 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): /2 columns, /3 columns, /4 columns: side-by-side columns that hold any blocks (two columns under 520 px). Stored as remark-directive fences `:::: columns` / `::: column`. |
| 24 | Documents | Slash (/) menu to insert any block | src en-US.json slashMenu | **Present (fixed)** | AFE-07 (app/test/appflowy-editor.smoke.js); was: DOC-15 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Typing / at the start of a block or after a space opens a searchable menu of 31 block types (plus items other modules register through `AFE.registerSlash`); arrow keys, Enter, Escape; the + beside each block opens it too. |
| 25 | Documents | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | DOCS appflowy-editor | **Present (fixed)** | AFE-03, AFE-08 (app/test/appflowy-editor.smoke.js); was: DOC-16 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Adds ``` and --- (plus `>> ` toggle, `" ` quote, `$$` math) to # ## ### - 1. [] [x] >. |
| 26 | Documents | Inline Markdown shortcuts: **bold** *italic* ~~strike~~ `code` | DOCS appflowy-editor | **Present (fixed)** | AFE-03 (app/test/appflowy-editor.smoke.js); was: DOC-16 ✓ (t-docs.js), DOC-02 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Bug fixed: the space before *italic* is kept (also in js/ui-extra.js's fallback path); adds ==highlight== and $math$. |
| 27 | Documents | Floating toolbar on selection with "Turn into" | CL 0.8.7 | **Present (fixed)** | AFE-10 (app/test/appflowy-editor.smoke.js); was: DOC-17 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Selecting text shows a floating toolbar: Turn into (text, H1–H3, lists, to-do, toggle, quote, callout, code), bold, italic, underline, strikethrough, code, link, inline formula, highlight, colours. |
| 28 | Documents | Turn a block into a sub-page | CL 0.7.3 | **Present (fixed)** | AFP-02, AFP-15 (appflowy-pages.smoke.js); was: DOC-27 ✓ (t-docs.js) | Page → More → Turn a block into a sub-page: the block becomes a sub-page (first line = title) and a page card takes its place. |
| 29 | Documents | Drag handle to move blocks; + to add a block | CL 0.7.0 | **Present (fixed)** | AFE-11 (app/test/appflowy-editor.smoke.js); was: DOC-18 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Hovering a block shows + (add a block below via the slash menu) and a drag handle; drag to move the block; Alt+Shift+↑/↓ moves it from the keyboard. |
| 30 | Documents | Block menu: duplicate, delete, copy link to block, colour | CL 0.7.2 | **Present (fixed)** | AFE-11 (app/test/appflowy-editor.smoke.js); was: DOC-18 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Clicking the handle opens the block menu: Turn into…, colours, duplicate, delete, copy link to block (`…?afeblock=<id>#task-<id>` opens the item and scrolls to the block; the id is stored as ` ^id`), move up/down, text direction. |
| 31 | Documents | Inline page mention / link to page ([[ or @), clickable | src en-US.json slashMenu | **Present** | DOC-19 ✓ (t-docs.js) | "Link a task" inserts [[task:id|title]] that opens the item; works for tasks and projects. |
| 32 | Documents | @ mention a person (notifies them) | CL 0.9.7 | **Partial** | DOC-20 ✓ (t-docs.js) | @person works in comments (stored as mentions), not inside the notes body; there is nobody to notify (single user). |
| 33 | Documents | Inline date / reminder in a document (@date, "Date or Reminder") | src en-US.json slashMenu | **Present (fixed)** | AFE-16 (app/test/appflowy-editor.smoke.js); was: DOC-21 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): `@` opens Date / Remind me (today, tomorrow, next week, weekdays, in N days, a date, a picker with time); `@tomorrow` + space inserts the chip directly. A reminder chip writes a real reminder (`{type:"abs"}`) on the task, or creates an Inbox task with that reminder from a page. Stored as `@date(2026-11-18)` / `@remind(2026-11-18 09:00)`; click a chip to edit it. |
| 34 | Documents | "Link to page" block that shows another page as a card | src en-US.json slashMenu | **Present (fixed)** | AFP-06 (appflowy-pages.smoke.js); was: DOC-19 ✓ (t-docs.js) | "Link to page" (toolbar or slash menu) adds a page card block; typing [[ inserts an inline mention chip; the target page lists backlinks (Linked from), task notes included. |
| 35 | Documents | Create a sub-page from inside a document (/document, + subpage) | CL 0.7.3 | **Present (fixed)** | AFP-02, AFP-15 (appflowy-pages.smoke.js); was: DOC-27 ✓ (t-docs.js) | "Add a sub-page" in the page toolbar and "Sub-page" in the slash menu create a child page linked from the parent and open it; sub-pages nest in the sidebar tree (drag to nest / reorder). |
| 36 | Documents | Inline database inside a document (new or linked Grid / Board / Calendar) | src en-US.json slashMenu | **Present (fixed)** | AFP-07 (appflowy-pages.smoke.js); was: DOC-27 ✓ (t-docs.js) | Linked view block: any project or saved filter shown inside a page in any of its views (list, board, table, gantt, plus a month calendar), live and editable; "New project for this page" creates and embeds a new one. |
| 37 | Documents | Outline / table of contents block (collapsible) | CL 0.10.3/0.10.7 | **Present (fixed)** | AFP-09, AFP-15 (appflowy-pages.smoke.js); was: DOC-27 ✓ (t-docs.js) | Outline block (`[[toc]]`, collapsible, headings by level, click to scroll). |
| 38 | Documents | Emoji insertion (: shortcut and emoji picker) | CL 0.8.8 | **Present (fixed)** | AFE-17 (app/test/appflowy-editor.smoke.js); was: DOC-22 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): `:` + letters suggests emoji (keyboard or click); /emoji opens a grid of about 190 emoji. |
| 39 | Documents | Page icon (emoji / custom image) | docs/knowledge | **Present (fixed)** | AFP-08 (appflowy-pages.smoke.js); was: TREE-11 ✓ (t-tree.js) | Pages take an emoji (picker or any emoji) or an uploaded image / SVG icon (rasterised to a small PNG), shown in the page header and the sidebar tree. |
| 40 | Documents | Page cover (image / colour / gradient, reposition) | CL 0.10.9 | **Partial (improved)** | AFP-08 (appflowy-pages.smoke.js); was: TREE-12 ✓ (t-tree.js) | Pages have a cover banner: colour, gradient, uploaded image or an Unsplash photo (wave-7 helper, credited), with vertical reposition. Projects still use the list background (no banner). |
| 41 | Documents | Find and replace inside a document | docs/knowledge | **Present (fixed)** | AFE-18 (app/test/appflowy-editor.smoke.js); was: DOC-23 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Ctrl+F (Ctrl+H for replace) opens a find bar in the note: match count, next/previous, Replace, Replace all; matches highlighted with the CSS Highlight API. |
| 42 | Documents | Undo / redo in the editor | docs/knowledge | **Present (fixed)** | AFE-01 (app/test/appflowy-editor.smoke.js); was: DOC-24 ✗ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Bug fixed: editor-level history — Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y undo/redo typing (grouped by pauses) and every block command; the history survives the drawer re-rendering. |
| 43 | Documents | Paste Markdown or HTML and keep the structure | CL 0.8.4 | **Present** | DOC-25 ✓ (t-docs.js) | Pasted HTML keeps inline style attributes (font-size) — minor. |
| 44 | Documents | Document width setting (standard / full width) | CL 0.7.0 | **Present (fixed)** | AFP-09 (appflowy-pages.smoke.js); was: DOC-27 ✓ (t-docs.js) | Per-page Full width toggle (standard width otherwise). |
| 45 | Documents | Lock a page (read-only) | CL 0.8.4 | **Present (fixed)** | AFP-09 (appflowy-pages.smoke.js); was: DOC-27 ✓ (t-docs.js) | Lock page: title, body and block tools become read-only until unlocked. |
| 46 | Documents | Text direction: LTR / RTL / auto per paragraph | src en-US.json settings | **Present (fixed)** | AFE-18 (app/test/appflowy-editor.smoke.js); was: DOC-26 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Every paragraph takes its direction from its own text (Hebrew in an English UI is right-to-left); the block menu sets Automatic / Left to right / Right to left per paragraph, stored as an invisible U+200E/U+200F mark. |
| 47 | Documents | Word and character count | docs/knowledge | **Present (fixed)** | AFE-18 (app/test/appflowy-editor.smoke.js); was: DOC-27 ✓ (t-docs.js) | Wave 8 (js/appflowy-editor.js): Live word and character count under the editor (Intl.Segmenter, so CJK text counts too); Markdown markers are not counted. |
| 48 | Page tree & sidebar | Nested pages in the sidebar tree, expand / collapse | docs/knowledge | **Present** | TREE-01 ✓ (t-tree.js) | The tree holds projects (task lists with notes), not documents. |
| 49 | Page tree & sidebar | Create a sub-page from a page | CL 0.7.2 | **Present** | TREE-01 ✓ (t-tree.js) | Project menu → Create sub-project; no + button on hover in the sidebar. |
| 50 | Page tree & sidebar | Rename a page | CL 0.7.1 | **Present** | TREE-02 ✓ (t-tree.js) | Through Edit project; no inline title editing on the page. |
| 51 | Page tree & sidebar | Favourites: add / remove, shown first in the sidebar, reorder | CL 0.8.1 | **Present** | TREE-03 ✓ (t-tree.js) |  |
| 52 | Page tree & sidebar | Recent pages | docs/knowledge | **Present (fixed)** | AFP-10 (appflowy-pages.smoke.js); was: TREE-04 ✓ (t-tree.js) | Recent section in the sidebar (last visited pages, task pages, projects and filters; per device). |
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
| 63 | Databases — views | Edit cells directly in the grid | docs/knowledge | **Present (fixed)** | AFD-03 (appflowy-db.smoke.js); was: DB-02 ✓ (t-db.js) | Wave 8 (js/appflowy-db.js): grid cells edit in place — click (or Enter/F2, or just type) to edit text, number, date, select, person, URL, tags; checkboxes toggle on click/Space; multi-select, checklist, files, relation and date range open a pop-up editor. Arrow keys / Tab move the cell cursor, Enter commits and moves down, Esc cancels, Delete clears, Ctrl+Enter opens the row; the title cell has an Open button for the row detail. |
| 64 | Databases — views | Add a row from the bottom of the grid | docs/knowledge | **Present** | DB-01 ✓ (t-db.js) |  |
| 65 | Databases — views | Show / hide properties per view | docs/knowledge | **Present** | DB-03 ✓ (t-db.js) |  |
| 66 | Databases — views | Reorder and resize columns | docs/knowledge | **Present (fixed)** | AFD-03 (appflowy-db.smoke.js); was: DB-03 ✓ (t-db.js) | Drag a header to reorder, drag its right edge to resize (widths stored per view in `colW`), ←/→ buttons in the Columns menu as a keyboard alternative; hide/show per view (properties hidden per view stay hidden, new ones appear). |
| 67 | Databases — views | Sort by one or more properties | docs/knowledge | **Present** | DB-04 ✓ (t-db.js) |  |
| 68 | Databases — views | Filters with per-type conditions (text contains, number >, date before, select is, checkbox) | src filter_entities | **Present** | DB-05 ✓ (t-db.js) | Filters are a typed query (validated) instead of per-field menus. |
| 69 | Databases — views | Advanced filters: AND / OR groups | CL 0.11.1 | **Present** | DB-05 ✓ (t-db.js) |  |
| 70 | Databases — views | Group rows by a property in the Grid | CL 0.11.1 | **Present (fixed)** | AFD-05 (appflowy-db.smoke.js); was: DB-06 ✓ (t-db.js) | Grid → Group by any property (select, multi-select, checkbox, person, text, number, date by month, plus status, priority, tags, contexts, assignee, done, due/start), collapsible group rows with counts. |
| 71 | Databases — views | Board view: cards in columns | docs/knowledge | **Present** | DB-07 ✓ (t-db.js) | Columns are the board's own buckets, not options of a select property. |
| 72 | Databases — views | Drag cards between and within columns | docs/knowledge | **Present** | DB-07 ✓ (t-db.js) |  |
| 73 | Databases — views | Board columns: add, rename, delete, hide, reorder, colours | CL 0.7.0 | **Present (fixed)** | AFD-05 (appflowy-db.smoke.js); was: DB-07 ✓ (t-db.js) | Columns grouped by a select/multi-select take the option colours; manual board columns get a colour from the column menu (Column colour). |
| 74 | Databases — views | Board grouped by a property (select, multi-select, checkbox, date, person…) | docs/knowledge | **Present (fixed)** | AFD-05 (appflowy-db.smoke.js); was: DB-08 ✓ (t-db.js) | Board → Group by: select, multi-select (a card sits in each of its options), checkbox, person, date (by month), text/number values or built-in status/priority/tags/assignee/done; dragging a card or adding a card in a column sets the value. "Board columns" returns to the manual buckets. |
| 75 | Databases — views | Card properties and card cover image | CL 0.7.0 | **Present (fixed)** | AFD-07 (appflowy-db.smoke.js); was: DB-09 ✓ (t-db.js) | Board/Gallery → Card properties: choose built-in and custom properties shown on cards (or keep the standard chips) and a card cover (first image attachment or a Files property). |
| 76 | Databases — views | Calendar view (month / week) of rows by date | docs/knowledge | **Present** | DB-10 ✓ (t-db.js) |  |
| 77 | Databases — views | Drag a row to another day to reschedule | docs/knowledge | **Present** | DB-10 ✓ (t-db.js) |  |
| 78 | Databases — views | Unscheduled rows panel in the calendar | docs/knowledge | **Present** | DB-11 ✓ (t-db.js) | In the week view. |
| 79 | Databases — views | Create a row on a chosen day | docs/knowledge | **Present** | DB-10 ✓ (t-db.js) | Pick the day, then quick add. |
| 80 | Databases — views | Calendar settings: date property used, first day of week, show weekends | docs/knowledge | **Present (fixed)** | AFD-07 (appflowy-db.smoke.js); was: DB-10 ✓ (t-db.js) | Calendar views pick their date property (due, start, end, planned, or any Date / Date range property) and can hide weekends; week start follows the setting; dragging a row to a day writes that property. |
| 81 | Databases — views | Gallery view | CL 0.11.1 | **Present (fixed)** | AFD-08 (appflowy-db.smoke.js); was: DB-13 ✓ (t-db.js) | Gallery view: responsive card grid with cover and chosen properties. |
| 82 | Databases — views | List view | CL 0.11.1 | **Present** | DB-12 ✓ (t-db.js) |  |
| 83 | Databases — views | Chart view (bar / pie / line from a property) | CL 0.11.1 | **Present (fixed)** | AFD-08 (appflowy-db.smoke.js); was: DB-14 ✓ (t-db.js) | Chart view per project or saved filter: bar, pie (donut with legend) or line by any groupable property; value = count, sum or average of a number column; hover titles and a table view; no external library. |
| 84 | Databases — views | Feed view | CL 0.11.2 | **Present (fixed)** | AFD-08 (appflowy-db.smoke.js); was: DB-13 ✓ (t-db.js) | Feed view: newest rows first as posts (author, time, notes excerpt, property chips, comment count), with a post box that adds a row. |
| 85 | Databases — views | Form view to collect new rows | RN 0.14.2 | **Present (fixed)** | AFD-08 (appflowy-db.smoke.js); was: DB-13 ✓ (t-db.js) | Form view: a fill-in form (task name + chosen questions: notes, due, priority, tags, assignee and any property) that creates a row with the values; editable title, description and question list; confirmation with "Submit another response". |
| 86 | Databases — views | Several views per database: add, rename, delete | docs/knowledge | **Present** | DB-01 ✓ (t-db.js) |  |
| 87 | Databases — views | Linked view: the same rows shown elsewhere with its own filter/layout | src en-US.json slashMenu | **Present (fixed)** | AFP-07 (appflowy-pages.smoke.js); was: DB-15 ✓ (t-db.js) | A project or saved filter can be placed inside a page as a linked view with its own layout. |
| 88 | Databases — rows | Row detail page: properties plus a document body | docs/knowledge | **Present** | DB-16 ✓ (t-db.js) |  |
| 89 | Databases — rows | Row as a full page (open full page, favourite, mention) | RN 0.13.0 | **Present (fixed)** | AFP-11 (appflowy-pages.smoke.js); was: DB-16 ✓ (t-db.js), DOC-19 ✓ (t-docs.js) | Drawer → Open as full page shows the task as a document page (notes in the block editor); it can be favourited into the sidebar; [[task:…]] mentions as before. |
| 90 | Databases — rows | Duplicate, delete, insert rows | docs/knowledge | **Present** | DB-17 ✓ (t-db.js) |  |
| 91 | Databases — rows | Select several rows and act on them together | CL 0.11.1 | **Present** | DB-17 ✓ (t-db.js) |  |
| 92 | Databases — rows | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | src CalculationType | **Present (fixed)** | AFD-04 (appflowy-db.smoke.js); was: DB-18 ✓ (t-db.js) | Calculation row under every grid column, chosen per view: count, empty, not empty, percent empty/not empty; sum, average, median, min, max for numbers; checked, unchecked, percent checked; earliest/latest for dates. |
| 93 | Databases — rows | Search inside a database | CL 0.10.9 | **Present** | DB-05 ✓ (t-db.js) | Through a view filter (title like %…%) or the board search box. |
| 94 | Databases — rows | Compact mode | CL 0.8.5 | **Present** | DB-19 ✓ (t-db.js) |  |
| 95 | Databases — properties | Text property | src FieldType enum | **Present (fixed)** | AFD-01, AFD-03 (appflowy-db.smoke.js); was: DB-20 ✓ (t-db.js) | User-defined Text properties per project (`project.fields`, values in `task.cf`), edited in the grid and the row detail; synced and merged with the project/task records. |
| 96 | Databases — properties | Number property | src FieldType enum | **Present (fixed)** | AFD-01, AFD-03 (appflowy-db.smoke.js); was: DB-20 ✓ (t-db.js) | Number properties with formats (see 97), sortable, filterable (`cf.Budget > 100`) and summable. |
| 97 | Databases — properties | Number formats (currency, percent, thousands separator) | src NumberFormatPB | **Present (fixed)** | AFD-06 (appflowy-db.smoke.js); was: DB-20 ✓ (t-db.js) | Number format per property: plain, thousands separator, percent, currency (30 currencies) and decimal places, used in cells, cards, calculations and rollups. |
| 98 | Databases — properties | Single select with coloured options | src FieldType enum | **Present (fixed)** | AFD-01, AFD-05 (appflowy-db.smoke.js); was: DB-21 ✓ (t-db.js) | Select and multi-select properties with coloured options (add, rename, recolour, reorder, delete; options can also be created while editing a value). |
| 99 | Databases — properties | Multi-select with coloured options, created inline | src FieldType enum | **Present** | DB-21 ✓ (t-db.js) | Tags (and contexts) are one global multi-select. |
| 100 | Databases — properties | Date property with time and format | src FieldType enum | **Present** | DB-22 ✓ (t-db.js) |  |
| 101 | Databases — properties | Date range (start → end) | src FieldType enum | **Present** | DB-22 ✓ (t-db.js) |  |
| 102 | Databases — properties | Checkbox property | src FieldType enum | **Present (fixed)** | AFD-01, AFD-03 (appflowy-db.smoke.js); was: DB-20 ✓ (t-db.js) | Checkbox properties (toggle in grid, cards, detail, form; group a board by checked/unchecked). |
| 103 | Databases — properties | URL property | src FieldType enum | **Present** | DB-23 ✓ (t-db.js) | Links list on the row. |
| 104 | Databases — properties | Checklist property with progress | src FieldType enum | **Present** | DB-23 ✓ (t-db.js) |  |
| 105 | Databases — properties | Relation to rows (two-way) | CL 0.10.7 | **Present** | DB-24 ✓ (t-db.js) |  |
| 106 | Databases — properties | Rollup of related rows | CL 0.10.9 | **Present (fixed)** | AFD-06 (appflowy-db.smoke.js); was: DB-25 ✓ (t-db.js) | Relation property (to tasks in any or one chosen project) and Rollup property over it: count rows, count values, sum, average, median, min, max, percent checked, show values; with number formats. |
| 107 | Databases — properties | Created time and last modified time | src FieldType enum | **Present** | DB-20 ✓ (t-db.js) |  |
| 108 | Databases — properties | Person property | CL 0.10.0 | **Partial** | DB-26 ✓ (t-db.js) | One assignee/waiting-for name per row; no workspace members. |
| 109 | Databases — properties | Files & media property | src FieldType enum | **Present** | DB-23 ✓ (t-db.js) |  |
| 110 | Databases — properties | Time property (duration / time tracking) | src FieldType enum | **Present** | DB-20 ✓ (t-db.js) |  |
| 111 | Databases — properties | AI Summary property (auto-filled) | src FieldType enum | **Present (fixed)** | AFA-04 ✓ (test/appflowy-ai.smoke.js); was DB-25 ✓ (t-db.js) | AI summary property type registered into PROP_TYPES (js/appflowy-ai.js); Generate fills the cell on demand through the active model; value in task.cf. |
| 112 | Databases — properties | AI Translate property (auto-filled) | src FieldType enum | **Present (fixed)** | AFA-04 ✓ (test/appflowy-ai.smoke.js); was DB-25 ✓ (t-db.js) | AI translation property type in PROP_TYPES; the property's language (options.lang) picks the target; filled on demand. |
| 113 | Databases — properties | Add a property of a chosen type; change a property's type keeping data | docs/knowledge | **Present (fixed)** | AFD-01, AFD-02 (appflowy-db.smoke.js); was: DB-20 ✓ (t-db.js), DB-25 ✓ (t-db.js) | Properties dialog (grid "+" header, Properties button, row detail): add any of text, number, select, multi-select, date (optionally with time), date range, checkbox, URL, checklist, person, relation, files & media, created time, last edited time, rollup (+ AI types registered by js/appflowy-ai.js). Changing a type converts values (number↔text, select↔multi-select↔text creating options, checkbox↔text/number, date↔text, text→checklist…). Properties work in view and saved filters (`cf.Budget > 100 && cf.Room = Kitchen`, `cf.Notes like %tile%`, `cf.Due <= now+7d`, `= empty`), grid sort, Search (property text) and the grid's Export CSV; saved-filter grids match each task's property by name (AFD-09, AFD-10). |
| 114 | Databases — properties | Rename / delete / duplicate a property; property icons | CL 0.7.1 | **Present (fixed)** | AFD-01 (appflowy-db.smoke.js); was: DB-25 ✓ (t-db.js) | Rename, reorder, duplicate (with values), delete (two-click confirm, values removed) and set an emoji icon shown in grid headers and the detail. |
| 115 | Databases — properties | Hide properties in the row detail | docs/knowledge | **Present** | DB-16 ✓ (t-db.js) |  |
| 116 | Databases — properties | Reminder on a date property | docs/knowledge | **Present** | DB-22 ✓ (t-db.js) |  |
| 117 | Templates | Template gallery: browse and use ready-made templates | docs/knowledge | **Present** | MISC-01 ✓ (t-misc.js) | Bundled only; no online community gallery. |
| 118 | Templates | Save your own page as a template and reuse it | docs/knowledge | **Present** | MISC-02 ✓ (t-misc.js) |  |
| 119 | Import & export | Import Markdown / text files as pages | docs/knowledge | **Present (fixed)** | AFP-12 (appflowy-pages.smoke.js); was: MISC-03 ✓ (t-misc.js) | Pages → Import: Markdown / text files become pages (leading # heading = title, [[Wiki links]] between the files become page links). |
| 120 | Import & export | Import CSV as a database | docs/knowledge | **Present** | MISC-04 ✓ (t-misc.js) |  |
| 121 | Import & export | Import a Notion export | DOCS guides/import-from-notion.md | **Present (fixed)** | AFP-12 (appflowy-pages.smoke.js); was: MISC-05 ✓ (t-misc.js) | Notion "Markdown & CSV" ZIP: page tree, links between pages, CSV databases as projects (rows → tasks, Done column → done, other columns and row pages into the notes) shown as linked views; local images drop to their caption. |
| 122 | Import & export | Export a page as Markdown | CL 0.8.4 | **Present (fixed)** | AFP-13 (appflowy-pages.smoke.js); was: MISC-06 ✓ (t-misc.js) | Page → More → Export as Markdown (this page) or Export with sub-pages (.zip with relative links). |
| 123 | Import & export | Export a database as CSV | docs/knowledge | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 124 | Import & export | Export as HTML | docs/knowledge | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 125 | Import & export | Export as PDF | CL 0.11.1 | **Present (fixed)** | AFP-13 (appflowy-pages.smoke.js); was: MISC-08 ✓ (t-misc.js) | Page → More → Print or save as PDF: page-only print styles through the browser print dialog (no direct PDF file). |
| 126 | Import & export | Workspace backup and restore | CL 0.9.7 | **Present** | MISC-09 ✓ (t-misc.js) |  |
| 127 | Collaboration | Real-time co-editing with cursors | docs/knowledge | **N/A (web)** | — | Multi-user, out of scope. |
| 128 | Collaboration | Invite members; roles and guests | CL 0.9.4 | **N/A (web)** | — | Multi-user, out of scope. |
| 129 | Collaboration | Share a page privately; "Shared with me" | CL 0.9.4 | **N/A (web)** | — | Multi-user, out of scope. |
| 130 | Collaboration | Publish a page to the web with a custom URL | CL 0.7.3 | **N/A (web)** | — | Public sharing service, out of scope. |
| 131 | Collaboration | Space permissions | RN 0.14.0 | **N/A (web)** | — | Multi-user, out of scope. |
| 132 | Collaboration | Notification centre (mentions, reminders, activity) | CL 0.11.4 | **Partial (improved)** | AFA-11 ✓ (test/appflowy-ai.smoke.js); was MISC-10 ✓ (t-misc.js) | "@" in notes suggests known people; #mentions lists every task whose notes or comments mention someone, filterable by person. Still no unread state or push (single user). |
| 133 | Collaboration | Copy a link to a page | CL 0.7.1 | **Present** | MISC-11 ✓ (t-misc.js) |  |
| 134 | AI | AI writer: continue writing | CL 0.8.5 | **Present (fixed)** | AFA-01, AFA-14 ✓ (test/appflowy-ai.smoke.js); was MISC-13 ✓ (t-misc.js) | AI button on every note (Markdown, rich text, block editor) and on document pages: Continue writing inserts after the text; insert / discard. |
| 135 | AI | AI: improve writing, fix spelling, make shorter / longer | CL 0.8.5 | **Present (fixed)** | AFA-01 ✓ (test/appflowy-ai.smoke.js); was MISC-13 ✓ (t-misc.js) | Improve writing, fix spelling and grammar, make shorter / longer, change tone; the result is editable, then insert below / replace / try again / discard. |
| 136 | AI | AI: summarise / explain a selection | docs/knowledge | **Present (fixed)** | AFA-01 ✓ (test/appflowy-ai.smoke.js); was MISC-13 ✓ (t-misc.js) | Summarise and Explain on the selection (Markdown or rich text) or the whole note. |
| 137 | AI | AI: translate a selection | docs/knowledge | **Present (fixed)** | AFA-01 ✓ (test/appflowy-ai.smoke.js); was MISC-13 ✓ (t-misc.js) | Translate the selection into a chosen language; replace swaps only the selection. |
| 138 | AI | Ask AI anything (slash / space) | src en-US.json slashMenu | **Present (fixed)** | AFA-02 ✓ (test/appflowy-ai.smoke.js); was MISC-13 ✓ (t-misc.js) | Ask AI anything: "/ai " at the start of a line, Ctrl+J in the notes, an "Ask AI" item in the block editor's slash menu, or the writer's prompt box. |
| 139 | AI | AI chat using workspace pages as sources | CL 0.7.9 | **Present (fixed)** | AFA-05, AFA-14 ✓ (test/appflowy-ai.smoke.js); was MISC-13 ✓ (t-misc.js) | #ai-chat answers from tasks, notes, projects and document pages; you pick the sources; context is retrieved on this device and answers cite items as links. |
| 140 | AI | Choice of model; local AI (Ollama) | CL 0.8.7 | **Different by design** | MISC-14 ✓ (t-misc.js) | Web: the host's Claude model; native apps: bring-your-own-key providers. |
| 141 | AI | AI meeting notes and transcription | CL 0.10.7/0.10.9 | **Present (fixed)** | AFA-07 ✓ (test/appflowy-ai.smoke.js); was MISC-15 ✓ (t-misc.js) | Meeting notes section: transcript from dictation (claude.ai) or a recorded audio attachment (OpenAI-compatible speech to text); AI writes meeting notes into the item and offers action items that become subtasks. |
| 142 | AI | AI overview in search | CL 0.9.3 | **Present (fixed)** | AFA-06 ✓ (test/appflowy-ai.smoke.js); was MISC-13 ✓ (t-misc.js) | Search results offer an AI overview that cites matching tasks. |
| 143 | AI | AI turns text into action items | CL 0.11.1 | **Present (fixed)** | AFA-03, AFA-07 ✓ (test/appflowy-ai.smoke.js); was MISC-12 ✓ (t-misc.js) | "Turn into action items" reads a note, selection or transcript; picked items become real subtasks, project tasks or Inbox tasks with due dates. |
| 144 | AI | AI image generation | CL 0.8.1 | **Partial (improved)** | AFA-08 ✓ (test/appflowy-ai.smoke.js); was MISC-13 ✓ (t-misc.js) | Generate image in the AI writer when an OpenAI-compatible endpoint is set as supporting images (PWA / desktop / self-hosted); the image is attached and inserted. Hidden in the claude.ai artifact, whose host model has no image output. |
| 145 | Search & shortcuts | Search across page titles and content | CL 0.9.2 | **Present** | MISC-16 ✓ (t-misc.js) |  |
| 146 | Search & shortcuts | Quick open / command palette by keyboard | docs/knowledge | **Present** | MISC-17 ✓ (t-misc.js) |  |
| 147 | Search & shortcuts | Customisable keyboard shortcuts | src en-US.json settings | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 148 | Search & shortcuts | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | docs/knowledge | **Present (fixed)** | AFE-10 (app/test/appflowy-editor.smoke.js); was: MISC-19 ✗ (t-misc.js) | Wave 8 (js/appflowy-editor.js): Ctrl+U underline, Ctrl+E inline code, Ctrl+Shift+S strikethrough, Ctrl+Shift+H highlight, Ctrl+K link (inside the editor; the palette keeps Ctrl+K elsewhere), Ctrl+Alt+0–3 text/headings, Ctrl+F find. |
| 149 | Search & shortcuts | Shortcut help | src en-US.json settings | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 150 | Settings & theming | Light / dark / system theme | src en-US.json settings | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 151 | Settings & theming | Built-in colour themes | src en-US.json settings | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 152 | Settings & theming | Upload a custom theme | src en-US.json settings | **Present (fixed)** | AFA-10 ✓ (test/appflowy-ai.smoke.js); was MISC-21 ✓ (t-misc.js) | Export / import a JSON theme file (mode, palette, accent, colours for light and dark, font); unsafe values are dropped; remove to restore. |
| 153 | Settings & theming | Font family | src en-US.json settings | **Present (fixed)** | AFA-10 ✓ (test/appflowy-ai.smoke.js); was MISC-21 ✓ (t-misc.js) | Font family setting (theme default, system, serif, rounded, monospace, extra readable), per device. |
| 154 | Settings & theming | Font size / UI scale | src en-US.json settings | **Present (fixed)** | AFA-10 ✓ (test/appflowy-ai.smoke.js); was MISC-21 ✓ (t-misc.js) | Text size 85–135 % scales the whole interface, per device (plus list density). |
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

1. **The rich editor has no undo.** Ctrl+Z in the rich notes editor (`#ux-rich`) does not undo typing (DOC-24). **Row 42.** **Fixed in wave 8** (js/appflowy-editor.js, AFE-01).
2. **A continued to-do loses its checkbox when saved.** After "[] item", Enter shows another to-do row, but it is saved as a plain bullet ("- drill holes"), so the checkbox is gone after reload (DOC-06). **Row 6.** **Fixed in wave 8** (js/appflowy-editor.js, AFE-02).
3. **The italic shortcut eats the space before it.** Typing `y *it* ` gives "yit": the italic rule `(?:^|[^*])\*…\*` in `ui-extra.js` consumes the preceding character (DOC-16). **Row 26.** **Fixed in wave 8** (js/appflowy-editor.js, AFE-03).
4. **Tab leaves the editor.** In a rich-editor list item, Tab moves focus out of the editor instead of nesting the item (DOC-05). **Row 5.** **Fixed in wave 8** (js/appflowy-editor.js, AFE-04).
5. **Backup and CSV cannot be downloaded outside claude.ai.** With no download capability (plain browser or file://), "Export backup (JSON)" and "Export Mindwtr CSV" only open a "Copy your export" text box (`deliver()` in `ui-flows.js`). The TaskNotes ZIP and HTML exports in the same page do download a file (MISC-07, MISC-09). **Fixed:** outside claude.ai `deliver()` now downloads the file like the other exports; the copy box remains only inside claude.ai without the downloads capability (AFA-12, test/appflowy-ai.smoke.js).
6. **The offline Markdown preview drops content.** When the CDN copies of marked and DOMPurify cannot load (file:// with no network), the preview drops dividers, images (even `data:` images) and nested lists; "- a\n  - b" renders flat. The PWA bundles the libraries, so the installed app is fine (reproduce with the test option `noVendor: true` in lib.js, which stops serving the vendored libraries). **Fixed in wave 8** (js/appflowy-editor.js, AFE-05).
7. **Pasted HTML keeps inline styles.** Pasted HTML keeps `style="font-size:14px"` and similar attributes inside the notes (DOC-25). This is cosmetic. **Fixed in wave 8** (js/appflowy-editor.js, AFE-06).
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
