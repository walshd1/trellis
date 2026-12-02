AppFlowy: Coverage 95.3% (incl. partial 97.1%), rows 175, Present 164, Partial 6, Missing 0, Different 2, N/A 0, Native 3; bugs 2

# Full benchmark: Trellis vs AppFlowy (appflowy.com: documents, databases, AI, collaboration), round 10

- **Tool:** AppFlowy (appflowy.com: documents, databases, AI, collaboration). **Source basis:** docs / knowledge (AppFlowy user docs, release notes and general knowledge; the previous reports' checklist and sources). No AppFlowy source was read this round.
- **Date:** 2026-12-01 · **Trellis commit:** `19884b22` (frozen copy `fullbench/r10/appflowy-affine/trellis`, no .git; app/vendor present). Nothing outside the round-10 folder was written. The PWA build (`node scripts/build-web.js pwa`) was run inside the copy, as the brief allows.
- **Network:** outside fetches were not used. Clean room kept: only user-level knowledge of the tool and the previous reports; no tool source was opened.
- **How the tests ran:** Playwright Chromium (headless shell), en-US, 1280×860 unless stated, 400×860 light and dark for layout rows; real mouse and keyboard on the controls under test, data set up with the app's own functions. The clock is pinned to 2026-11-16 10:00 in local mode. Every outside host is blocked; the pinned CDN files (Sortable, marked, DOMPurify 3.4.18, KaTeX, Mermaid, DejaVu fonts) are served from local copies with CORS headers. Any page error fails a test.
- **Real servers:** `server/src/server.js` from the copy, one per test on a free port with its own data folder, serving the app. Shared-space tests run it with `TRELLIS_SYNC_SPACES=1` and three people (Ada, Bo, Cy) in three separate browser contexts with their own tokens; space creation, invite links and joining go through the UI (Settings → Sync → Shared spaces, the members dialog, the `#join=` link). Publishing and the web clipper also use a real server; a fresh context plays the stranger reading the public link.
- **Lazy loading:** tests use normal first use; only a few set-ups call `Lazy.load(group)` before reaching into a group's globals. R10-LZ01 checks first use of the slash menu, the whiteboard and a chart view with no preloading.
- **Tests:** 245 test ids, 240 pass. The 5 failing ids are evidence for gaps or bugs: AFF-C15, AFF-D05, SPC-03, SPC-05, SPC-08. Final consolidated run: all 245 ids were re-run in one pass at report time (`final.jsonl`, the source of every status); R8-F01 was re-run after its harness fix.
  - **Runner:** `NODE_PATH=/opt/node22/lib/node_modules JSONL=<file> node af/afaf-runner.js [regex]` (or `af/afaf-loop.sh <file>` which resumes after a crash) → JSONL per test; `python3 af/gen.py` merges them into `results-appflowy.json` / `results-affine.json` (row → status, pass, tests with messages) and asserts that every Present row has at least one test and all of its tests passed; `python3 af/mkreport.py` writes the reports.
  - **Harness changes (not app changes):** the round-9 AppFlowy suites were reused from a copy (re-pointed at this frozen copy). Updated where the app changed on purpose: R7-S03 answers the new one-time “Look up page titles?” consent banner and R8-L01 sets the same switch; TREE-05 uses the new delete dialog (“what about the tasks?”); R6-E14 allows 10 heading matches (H4–H6 were added); MISC-23 waits for the lazily loaded locale; MISC-14 reads `app/js/platform/platform.js` (file moved); MISC-27 no longer copies vendor files into the copy; R8-F01 re-queries the Time format select after creating its task (the re-render detached the old handle).
- **Previous report:** round 9 (`b99e899`, 174 rows, 94.0% / 95.5%), plus the builders' wave-12 claims for rows 171–174 and the “collab” round claims for rows 32 and 108. All were treated as unverified and re-tested.

## Score

| Status | Count |
|---|---|
| Present | 164 |
| Partial | 6 |
| Missing | 0 |
| Different by design | 2 |
| N/A (web) | 0 |
| Native — not testable here | 3 |
| **Total rows** | **175** |
| **Coverage** = Present ÷ (all − N/A − Native) | 164 ÷ 172 = **95.3%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (164 + 0.5 × 6) ÷ 172 = **97.1%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Documents | 49 | 48 | 1 | 0 | 0 | 0 | 0 | 98.0% | 99.0% |
| Page tree & sidebar | 15 | 14 | 0 | 0 | 1 | 0 | 0 | 93.3% | 93.3% |
| Databases — views | 28 | 28 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Databases — rows | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Databases — properties | 22 | 22 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Import & export | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Collaboration | 8 | 5 | 3 | 0 | 0 | 0 | 0 | 62.5% | 81.2% |
| AI | 13 | 10 | 2 | 0 | 1 | 0 | 0 | 76.9% | 84.6% |
| Search & shortcuts | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Settings & theming | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 8 | 5 | 0 | 0 | 0 | 0 | 3 | 100.0% | 100.0% |

## Full table

✓ = the test passed in this round, ✗ = it failed (a ✗ on a non-Present row is the evidence for the gap). Every Present row's tests passed. Test files are in `fullbench/r10/appflowy-affine/af/`.

| # | Group | Feature (reference behaviour) | Source | Previous | Status (R10) | Evidence (test ✓/✗ → file) | Gap note |
|---|---|---|---|---|---|---|---|
| 1 | Documents | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | docs/knowledge | Present | **Present** | R6-P01 ✓ (t-r6-pages.js), R6-S01 ✓ (t-r6-pages.js), DOC-01 ✓ (t-docs.js), R7-U03 ✓ (t-r7.js), R7-U08 ✓ (t-r7.js), R7-S02 ✓ (t-r7.js) |  |
| 2 | Documents | Inline formatting: bold, italic, strikethrough, inline code, link (toolbar + Ctrl+B/I) | src en-US.json slashMenu | Present | **Present** | DOC-02 ✓ (t-docs.js) |  |
| 3 | Documents | Underline, text colour and highlight colour | docs/knowledge | Present | **Present** | R6-E15 ✓ (t-r6-docs.js), R6-E16 ✓ (t-r6-docs.js) |  |
| 4 | Documents | Headings H1–H3 (and turn back to text) | src en-US.json slashMenu | Partial | **Present** | R10-H01 ✓ (t-r10-af.js), R9-H01 ✓ (t-r9.js), DOC-04 ✓ (t-docs.js), DOC-17 ✓ (t-docs.js) | Fixed since round 9: H1 > H2 > H3 > body on pages (22.4 / 18.9 / 16.1 / 14 px; AppFlowy look 25.6 / 21.6 / 18.4 / 16), in the rich note editor and in the note preview. |
| 5 | Documents | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | src en-US.json slashMenu | Present | **Present** | R6-E04 ✓ (t-r6-docs.js) |  |
| 6 | Documents | To-do list block with checkbox; Enter continues the to-do list | src en-US.json slashMenu | Present | **Present** | R6-E02 ✓ (t-r6-docs.js) |  |
| 7 | Documents | Quote block | src en-US.json slashMenu | Present | **Present** | DOC-07 ✓ (t-docs.js) |  |
| 8 | Documents | Divider block (--- shortcut or menu) | src en-US.json slashMenu | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) |  |
| 9 | Documents | Code block with language picker and syntax highlighting (``` shortcut) | CL 0.10.3 | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), DOC-09 ✓ (t-docs.js) |  |
| 10 | Documents | Callout block with emoji icon and colour | src en-US.json slashMenu | Present | **Present** | R6-E06 ✓ (t-r6-docs.js), R7-U05 ✓ (t-r7.js) |  |
| 11 | Documents | Toggle list (collapsible block with children) | src en-US.json slashMenu | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) |  |
| 12 | Documents | Toggle headings H1–H3 | CL 0.7.3 | Present | **Present** | R6-E07 ✓ (t-r6-docs.js) |  |
| 13 | Documents | Math equation block (LaTeX, rendered) | src en-US.json slashMenu | Present | **Present** | R6-E08 ✓ (t-r6-docs.js), R6-E08b ✓ (t-r6-docs.js) |  |
| 14 | Documents | Inline math formula inside text | docs/knowledge | Present | **Present** | R6-E08 ✓ (t-r6-docs.js) |  |
| 15 | Documents | Simple table: insert, type in cells, add rows | src en-US.json slashMenu | Present | **Present** | DOC-11 ✓ (t-docs.js), R6-E09 ✓ (t-r6-docs.js) |  |
| 16 | Documents | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | CL 0.7.8 | Present | **Present** | R6-E09 ✓ (t-r6-docs.js), R7-E25 ✓ (t-r7.js), R7-E26 ✓ (t-r7.js), R8-T01 ✓ (t-r8.js) | Re-tested; the wave-12 claim (code blocks and pictures in cells) was not separately verified. |
| 17 | Documents | Image block: upload, caption, resize, align | CL 0.10.5 | Present | **Present** | R6-E10 ✓ (t-r6-docs.js) |  |
| 18 | Documents | Photo gallery block | src en-US.json slashMenu | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) |  |
| 19 | Documents | File block (attach a file inside the document) | src en-US.json slashMenu | Present | **Present** | R6-E11 ✓ (t-r6-docs.js) |  |
| 20 | Documents | Video, audio and PDF embed blocks | CL 0.10.5/0.10.7 | Present | **Present** | R6-E11 ✓ (t-r6-docs.js), R7-X01 ✓ (t-r7.js), R8-E01 ✓ (t-r8.js), R8-E02 ✓ (t-r8.js) |  |
| 21 | Documents | Links: add/edit link; paste a URL as a mention or link preview card | CL 0.8.9 | Present | **Present** | R6-E12 ✓ (t-r6-docs.js), R7-S03 ✓ (t-r7.js), R8-L01 ✓ (t-r8.js) | Link lookups now wait for a one-time consent (“Look up page titles…?” banner / Settings switch); after Yes the server-fetched card fills as before. Harness updated to answer the banner. |
| 22 | Documents | Mermaid diagrams in code blocks | CL 0.10.9 | Present | **Present** | R6-E05 ✓ (t-r6-docs.js), R6-E05b ✓ (t-r6-docs.js) |  |
| 23 | Documents | Columns block (2/3/4 columns side by side) | src en-US.json slashMenu | Present | **Present** | R6-E13 ✓ (t-r6-docs.js) |  |
| 24 | Documents | Slash (/) menu to insert any block | src en-US.json slashMenu | Present | **Present** | R6-E14 ✓ (t-r6-docs.js), R10-LZ01 ✓ (t-r10-af.js) | Slash menu now lists H4-H6 too (harness bound relaxed); works on first use without Lazy.loadAll (R10-LZ01). |
| 25 | Documents | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | DOCS appflowy-editor | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) |  |
| 26 | Documents | Inline Markdown shortcuts: **bold** *italic* ~~strike~~ `code` | DOCS appflowy-editor | Present | **Present** | R6-E03 ✓ (t-r6-docs.js) |  |
| 27 | Documents | Floating toolbar on selection with "Turn into" | CL 0.8.7 | Present | **Present** | R6-E15 ✓ (t-r6-docs.js) |  |
| 28 | Documents | Turn a block into a sub-page | CL 0.7.3 | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) |  |
| 29 | Documents | Drag handle to move blocks; + to add a block | CL 0.7.0 | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) |  |
| 30 | Documents | Block menu: duplicate, delete, copy link to block, colour | CL 0.7.2 | Present | **Present** | R6-E17 ✓ (t-r6-docs.js) |  |
| 31 | Documents | Inline page mention / link to page ([[ or @), clickable | src en-US.json slashMenu | Present | **Present** | DOC-19 ✓ (t-docs.js), R6-P02 ✓ (t-r6-pages.js) |  |
| 32 | Documents | @ mention a person (notifies them) | CL 0.9.7 | Partial | **Partial** | DOC-20 ✓ (t-docs.js), R6-A06 ✓ (t-r6-ai.js), SPC-06 ✓ (t-r10-spaces.js), SPC-03 ✗ (t-r10-spaces.js) | Shared spaces: @ in a space page lists the members and a mention in a task note sends that member alone a notice (SPC-06, ~2 s). Still missing: a mention in a page body sends no notice (SPC-03 ✗), it is plain text “@Name” (no chip), and the space typed before “@” is eaten (bug B2). |
| 33 | Documents | Inline date / reminder in a document (@date, "Date or Reminder") | src en-US.json slashMenu | Present | **Present** | R6-E18 ✓ (t-r6-docs.js) |  |
| 34 | Documents | "Link to page" block that shows another page as a card | src en-US.json slashMenu | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) |  |
| 35 | Documents | Create a sub-page from inside a document (/document, + subpage) | CL 0.7.3 | Present | **Present** | R6-P02 ✓ (t-r6-pages.js) |  |
| 36 | Documents | Inline database inside a document (new or linked Grid / Board / Calendar) | src en-US.json slashMenu | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) |  |
| 37 | Documents | Outline / table of contents block (collapsible) | CL 0.10.3/0.10.7 | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) |  |
| 38 | Documents | Emoji insertion (: shortcut and emoji picker) | CL 0.8.8 | Present | **Present** | R6-E19 ✓ (t-r6-docs.js) |  |
| 39 | Documents | Page icon (emoji / custom image) | docs/knowledge | Present | **Present** | R6-P05 ✓ (t-r6-pages.js) |  |
| 40 | Documents | Page cover (image / colour / gradient, reposition) | CL 0.10.9 | Present | **Present** | R6-P05 ✓ (t-r6-pages.js), R7-U10 ✓ (t-r7.js), R7-S02 ✓ (t-r7.js), R8-U01 ✓ (t-r8.js) |  |
| 41 | Documents | Find and replace inside a document | docs/knowledge | Present | **Present** | R6-E20 ✓ (t-r6-docs.js) |  |
| 42 | Documents | Undo / redo in the editor | docs/knowledge | Present | **Present** | R6-E01 ✓ (t-r6-docs.js) |  |
| 43 | Documents | Paste Markdown or HTML and keep the structure | CL 0.8.4 | Present | **Present** | DOC-25 ✓ (t-docs.js), R6-E24 ✓ (t-r6-docs.js) |  |
| 44 | Documents | Document width setting (standard / full width) | CL 0.7.0 | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) |  |
| 45 | Documents | Lock a page (read-only) | CL 0.8.4 | Present | **Present** | R6-P04 ✓ (t-r6-pages.js) |  |
| 46 | Documents | Text direction: LTR / RTL / auto per paragraph | src en-US.json settings | Present | **Present** | R6-E21 ✓ (t-r6-docs.js) |  |
| 47 | Documents | Word and character count | docs/knowledge | Present | **Present** | R6-E22 ✓ (t-r6-docs.js) |  |
| 48 | Page tree & sidebar | Nested pages in the sidebar tree, expand / collapse | docs/knowledge | Present | **Present** | TREE-01 ✓ (t-tree.js), R9-PF01 ✓ (t-r9.js) |  |
| 49 | Page tree & sidebar | Create a sub-page from a page | CL 0.7.2 | Present | **Present** | TREE-01 ✓ (t-tree.js) |  |
| 50 | Page tree & sidebar | Rename a page | CL 0.7.1 | Present | **Present** | TREE-02 ✓ (t-tree.js) |  |
| 51 | Page tree & sidebar | Favourites: add / remove, shown first in the sidebar, reorder | CL 0.8.1 | Present | **Present** | TREE-03 ✓ (t-tree.js) |  |
| 52 | Page tree & sidebar | Recent pages | docs/knowledge | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) |  |
| 53 | Page tree & sidebar | Trash: restore, delete permanently | docs/knowledge | Present | **Present** | TREE-05 ✓ (t-tree.js), R6-P01 ✓ (t-r6-pages.js) | Project delete now asks what to do with the tasks (harness updated). |
| 54 | Page tree & sidebar | Duplicate a page with its content | docs/knowledge | Present | **Present** | TREE-06 ✓ (t-tree.js) |  |
| 55 | Page tree & sidebar | Move a page under another parent | CL 0.7.0 | Present | **Present** | TREE-07 ✓ (t-tree.js) |  |
| 56 | Page tree & sidebar | Reorder pages by drag in the sidebar | docs/knowledge | Present | **Present** | TREE-08 ✓ (t-tree.js) |  |
| 57 | Page tree & sidebar | Spaces: named sections of the sidebar that group pages | docs/knowledge | Present | **Present** | TREE-09 ✓ (t-tree.js) |  |
| 58 | Page tree & sidebar | Several workspaces: create and switch | docs/knowledge | Present | **Present** | TREE-10 ✓ (t-tree.js) |  |
| 59 | Page tree & sidebar | Breadcrumbs for nested pages | CL 0.10.9 | Present | **Present** | TREE-13 ✓ (t-tree.js) |  |
| 60 | Page tree & sidebar | Hide / show the sidebar | docs/knowledge | Present | **Present** | TREE-14 ✓ (t-tree.js) |  |
| 61 | Page tree & sidebar | Open pages in tabs | CL 0.12.2 | Different by design | **Different by design** | TREE-15 ✓ (t-tree.js) | Every page has its own URL, so browser tabs replace AppFlowy's in-app tab strip. |
| 62 | Databases — views | Grid view: rows and property columns | docs/knowledge | Present | **Present** | DB-01 ✓ (t-db.js), R9-PF01 ✓ (t-r9.js) |  |
| 63 | Databases — views | Edit cells directly in the grid | docs/knowledge | Present | **Present** | R6-D02 ✓ (t-r6-db.js), R7-U01 ✓ (t-r7.js) |  |
| 64 | Databases — views | Add a row from the bottom of the grid | docs/knowledge | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 65 | Databases — views | Show / hide properties per view | docs/knowledge | Present | **Present** | R6-D03 ✓ (t-r6-db.js) |  |
| 66 | Databases — views | Reorder and resize columns | docs/knowledge | Present | **Present** | R6-D03 ✓ (t-r6-db.js) |  |
| 67 | Databases — views | Sort by one or more properties | docs/knowledge | Present | **Present** | DB-04 ✓ (t-db.js) |  |
| 68 | Databases — views | Filters with per-type conditions (text contains, number >, date before, select is, checkbox) | src filter_entities | Present | **Present** | DB-05 ✓ (t-db.js) |  |
| 69 | Databases — views | Advanced filters: AND / OR groups | CL 0.11.1 | Present | **Present** | DB-05 ✓ (t-db.js) |  |
| 70 | Databases — views | Group rows by a property in the Grid | CL 0.11.1 | Present | **Present** | R6-D05 ✓ (t-r6-db.js) |  |
| 71 | Databases — views | Board view: cards in columns | docs/knowledge | Present | **Present** | DB-07 ✓ (t-db.js) |  |
| 72 | Databases — views | Drag cards between and within columns | docs/knowledge | Present | **Present** | DB-07 ✓ (t-db.js) |  |
| 73 | Databases — views | Board columns: add, rename, delete, hide, reorder, colours | CL 0.7.0 | Present | **Present** | R6-D06 ✓ (t-r6-db.js) |  |
| 74 | Databases — views | Board grouped by a property (select, multi-select, checkbox, date, person…) | docs/knowledge | Present | **Present** | R6-D06 ✓ (t-r6-db.js), R7-U04 ✓ (t-r7.js) |  |
| 75 | Databases — views | Card properties and card cover image | CL 0.7.0 | Present | **Present** | R6-D07 ✓ (t-r6-db.js) |  |
| 76 | Databases — views | Calendar view (month / week) of rows by date | docs/knowledge | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 77 | Databases — views | Drag a row to another day to reschedule | docs/knowledge | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 78 | Databases — views | Unscheduled rows panel in the calendar | docs/knowledge | Present | **Present** | DB-11 ✓ (t-db.js) |  |
| 79 | Databases — views | Create a row on a chosen day | docs/knowledge | Present | **Present** | DB-10 ✓ (t-db.js) |  |
| 80 | Databases — views | Calendar settings: date property used, first day of week, show weekends | docs/knowledge | Present | **Present** | R6-D08 ✓ (t-r6-db.js), R7-U06 ✓ (t-r7.js) |  |
| 81 | Databases — views | Gallery view | CL 0.11.1 | Present | **Present** | R6-D07 ✓ (t-r6-db.js) |  |
| 82 | Databases — views | List view | CL 0.11.1 | Present | **Present** | DB-12 ✓ (t-db.js) |  |
| 83 | Databases — views | Chart view (bar / pie / line from a property) | CL 0.11.1 | Present | **Present** | R6-D09 ✓ (t-r6-db.js), DB-14 ✓ (t-db.js), R10-LZ01 ✓ (t-r10-af.js) |  |
| 84 | Databases — views | Feed view | CL 0.11.2 | Present | **Present** | R6-D10 ✓ (t-r6-db.js), R7-U02 ✓ (t-r7.js) |  |
| 85 | Databases — views | Form view to collect new rows | RN 0.14.2 | Present | **Present** | R6-D10 ✓ (t-r6-db.js) |  |
| 86 | Databases — views | Several views per database: add, rename, delete | docs/knowledge | Present | **Present** | DB-01 ✓ (t-db.js) |  |
| 87 | Databases — views | Linked view: the same rows shown elsewhere with its own filter/layout | src en-US.json slashMenu | Present | **Present** | R6-P03 ✓ (t-r6-pages.js) |  |
| 88 | Databases — rows | Row detail page: properties plus a document body | docs/knowledge | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 89 | Databases — rows | Row as a full page (open full page, favourite, mention) | RN 0.13.0 | Present | **Present** | R6-P06 ✓ (t-r6-pages.js) |  |
| 90 | Databases — rows | Duplicate, delete, insert rows | docs/knowledge | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 91 | Databases — rows | Select several rows and act on them together | CL 0.11.1 | Present | **Present** | DB-17 ✓ (t-db.js) |  |
| 92 | Databases — rows | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | src CalculationType | Present | **Present** | R6-D04 ✓ (t-r6-db.js) |  |
| 93 | Databases — rows | Search inside a database | CL 0.10.9 | Present | **Present** | DB-05 ✓ (t-db.js), R6-D12 ✓ (t-r6-db.js) |  |
| 94 | Databases — rows | Compact mode | CL 0.8.5 | Present | **Present** | DB-19 ✓ (t-db.js) |  |
| 95 | Databases — properties | Text property | src FieldType enum | Present | **Present** | R6-D01 ✓ (t-r6-db.js) |  |
| 96 | Databases — properties | Number property | src FieldType enum | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D04 ✓ (t-r6-db.js) |  |
| 97 | Databases — properties | Number formats (currency, percent, thousands separator) | src NumberFormatPB | Present | **Present** | R6-D04 ✓ (t-r6-db.js) |  |
| 98 | Databases — properties | Single select with coloured options | src FieldType enum | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D06 ✓ (t-r6-db.js) |  |
| 99 | Databases — properties | Multi-select with coloured options, created inline | src FieldType enum | Present | **Present** | DB-21 ✓ (t-db.js) |  |
| 100 | Databases — properties | Date property with time and format | src FieldType enum | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 101 | Databases — properties | Date range (start → end) | src FieldType enum | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 102 | Databases — properties | Checkbox property | src FieldType enum | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D02 ✓ (t-r6-db.js) |  |
| 103 | Databases — properties | URL property | src FieldType enum | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 104 | Databases — properties | Checklist property with progress | src FieldType enum | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 105 | Databases — properties | Relation to rows (two-way) | CL 0.10.7 | Present | **Present** | DB-24 ✓ (t-db.js), R6-D11 ✓ (t-r6-db.js) |  |
| 106 | Databases — properties | Rollup of related rows | CL 0.10.9 | Present | **Present** | R6-D11 ✓ (t-r6-db.js) |  |
| 107 | Databases — properties | Created time and last modified time | src FieldType enum | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 108 | Databases — properties | Person property | CL 0.10.0 | Partial | **Present** | DB-26 ✓ (t-db.js), R6-D01 ✓ (t-r6-db.js), SPC-06 ✓ (t-r10-spaces.js) | In a shared space a typed member name is stored as the member id and shown by name; other names stay text (SPC-06, grid cell typed with the keyboard). |
| 109 | Databases — properties | Files & media property | src FieldType enum | Present | **Present** | DB-23 ✓ (t-db.js) |  |
| 110 | Databases — properties | Time property (duration / time tracking) | src FieldType enum | Present | **Present** | DB-20 ✓ (t-db.js) |  |
| 111 | Databases — properties | AI Summary property (auto-filled) | src FieldType enum | Present | **Present** | R6-A04 ✓ (t-r6-ai.js) |  |
| 112 | Databases — properties | AI Translate property (auto-filled) | src FieldType enum | Present | **Present** | R6-A04 ✓ (t-r6-ai.js), R7-A07 ✓ (t-r7.js) |  |
| 113 | Databases — properties | Add a property of a chosen type; change a property's type keeping data | docs/knowledge | Present | **Present** | R6-D01 ✓ (t-r6-db.js), R6-D12 ✓ (t-r6-db.js), R6-S01 ✓ (t-r6-pages.js) |  |
| 114 | Databases — properties | Rename / delete / duplicate a property; property icons | CL 0.7.1 | Present | **Present** | R6-D01 ✓ (t-r6-db.js) |  |
| 115 | Databases — properties | Hide properties in the row detail | docs/knowledge | Present | **Present** | DB-16 ✓ (t-db.js) |  |
| 116 | Databases — properties | Reminder on a date property | docs/knowledge | Present | **Present** | DB-22 ✓ (t-db.js) |  |
| 117 | Templates | Template gallery: browse and use ready-made templates | docs/knowledge | Present | **Present** | MISC-01 ✓ (t-misc.js), R8-G01 ✓ (t-r8.js) |  |
| 118 | Templates | Save your own page as a template and reuse it | docs/knowledge | Present | **Present** | MISC-02 ✓ (t-misc.js) |  |
| 119 | Import & export | Import Markdown / text files as pages | docs/knowledge | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) |  |
| 120 | Import & export | Import CSV as a database | docs/knowledge | Present | **Present** | MISC-04 ✓ (t-misc.js) |  |
| 121 | Import & export | Import a Notion export | DOCS guides/import-from-notion.md | Present | **Present** | R6-P07 ✓ (t-r6-pages.js) |  |
| 122 | Import & export | Export a page as Markdown | CL 0.8.4 | Present | **Present** | R6-P08 ✓ (t-r6-pages.js) |  |
| 123 | Import & export | Export a database as CSV | docs/knowledge | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 124 | Import & export | Export as HTML | docs/knowledge | Present | **Present** | MISC-07 ✓ (t-misc.js) |  |
| 125 | Import & export | Export as PDF | CL 0.11.1 | Present | **Present** | R6-P08 ✓ (t-r6-pages.js), R7-P10 ✓ (t-r7.js), R8-P01 ✓ (t-r8.js), R8-P02 ✓ (t-r8.js) |  |
| 126 | Import & export | Workspace backup and restore | CL 0.9.7 | Present | **Present** | MISC-09 ✓ (t-misc.js), R7-P14 ✓ (t-r7.js), R7-P11 ✓ (t-r7.js), R7-P12 ✓ (t-r7.js), R8-P15 ✓ (t-r8.js), R8-P16 ✓ (t-r8.js) |  |
| 127 | Collaboration | Real-time co-editing with cursors | docs/knowledge | N/A (web) | **Present** | SPC-02 ✓ (t-r10-spaces.js) | Was N/A. Shared spaces with the live channel: avatars of members on the page, the other member's caret drawn inside the right paragraph, typing shows in the other open editor in ~1-2 s with no sync pressed, and two people typing in one paragraph at once keep both words (identical text on both screens and after sync). |
| 128 | Collaboration | Invite members; roles and guests | CL 0.9.4 | N/A (web) | **Partial** | SPC-01 ✓ (t-r10-spaces.js), SPC-07 ✓ (t-r10-spaces.js) | Was N/A. Invite links per role (viewer / commenter / editor / admin), join preview, members table, role change, two-click remove, audit log with names. Missing: guests (access to single pages only); roles are per space. |
| 129 | Collaboration | Share a page privately; "Shared with me" | CL 0.9.4 | N/A (web) | **Partial** | SPC-04 ✓ (t-r10-spaces.js) | Was N/A. A personal project can be shared into a space and the other member gets it with its tasks. Missing: sharing one page privately with chosen people and a “Shared with me” list (no per-page access). |
| 130 | Collaboration | Publish a page to the web with a custom URL | CL 0.7.3 | N/A (web) | **Partial** | AFF-S01 ✓ (t-aff-share.js) | Was N/A. Publish to the web on the own Trellis Sync server: unguessable link, optional expiry, read-only public page without scripts, follows later edits (~9 s), unpublish → 404. Missing: a custom URL / namespace. |
| 131 | Collaboration | Space permissions | RN 0.14.0 | N/A (web) | **Present** | SPC-01 ✓ (t-r10-spaces.js), SPC-07 ✓ (t-r10-spaces.js) | Was N/A. Each shared space has its own members and roles; a viewer cannot edit (enforced), roles can be changed and members removed; personal workspaces stay private. |
| 132 | Collaboration | Notification centre (mentions, reminders, activity) | CL 0.11.4 | Present | **Present** | MISC-10 ✓ (t-misc.js), R6-A06 ✓ (t-r6-ai.js), R7-S02 ✓ (t-r7.js), R8-M01 ✓ (t-r8.js) |  |
| 133 | Collaboration | Copy a link to a page | CL 0.7.1 | Present | **Present** | MISC-11 ✓ (t-misc.js) |  |
| 134 | AI | AI writer: continue writing | CL 0.8.5 | Present | **Present** | R6-A01 ✓ (t-r6-ai.js), MISC-13 ✓ (t-r6-ai.js) |  |
| 135 | AI | AI: improve writing, fix spelling, make shorter / longer | CL 0.8.5 | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) |  |
| 136 | AI | AI: summarise / explain a selection | docs/knowledge | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) |  |
| 137 | AI | AI: translate a selection | docs/knowledge | Present | **Present** | R6-A01 ✓ (t-r6-ai.js) |  |
| 138 | AI | Ask AI anything (slash / space) | src en-US.json slashMenu | Present | **Present** | R6-A02 ✓ (t-r6-ai.js) |  |
| 139 | AI | AI chat using workspace pages as sources | CL 0.7.9 | Present | **Present** | R6-A03 ✓ (t-r6-ai.js) |  |
| 140 | AI | Choice of model; local AI (Ollama) | CL 0.8.7 | Different by design | **Different by design** | MISC-14 ✓ (t-misc.js), R6-A05 ✓ (t-r6-ai.js) | Host model on claude.ai; own Anthropic or OpenAI-compatible endpoint + model name in the PWA (any OpenAI-compatible local server); BYO-key providers in the native apps. |
| 141 | AI | AI meeting notes and transcription | CL 0.10.7/0.10.9 | Present | **Present** | R6-A05 ✓ (t-r6-ai.js), MISC-15 ✓ (t-r6-ai.js) |  |
| 142 | AI | AI overview in search | CL 0.9.3 | Present | **Present** | R6-A03 ✓ (t-r6-ai.js) |  |
| 143 | AI | AI turns text into action items | CL 0.11.1 | Present | **Present** | R6-A02 ✓ (t-r6-ai.js), R6-A05 ✓ (t-r6-ai.js) |  |
| 144 | AI | AI image generation | CL 0.8.1 | Partial | **Partial** | R6-A05 ✓ (t-r6-ai.js) | Generate image works with an OpenAI-compatible endpoint marked image-capable (tested against a local fake; unverified against the real service); hidden on claude.ai, where the host model has no image output. |
| 145 | Search & shortcuts | Search across page titles and content | CL 0.9.2 | Present | **Present** | MISC-16 ✓ (t-misc.js), R6-P01 ✓ (t-r6-pages.js), R6-P09 ✓ (t-r6-pages.js), R7-U03 ✓ (t-r7.js), R9-PF01 ✓ (t-r9.js) |  |
| 146 | Search & shortcuts | Quick open / command palette by keyboard | docs/knowledge | Present | **Present** | MISC-17 ✓ (t-misc.js), R6-P09 ✓ (t-r6-pages.js), R7-U03 ✓ (t-r7.js) |  |
| 147 | Search & shortcuts | Customisable keyboard shortcuts | src en-US.json settings | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 148 | Search & shortcuts | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | docs/knowledge | Present | **Present** | R6-E16 ✓ (t-r6-docs.js) |  |
| 149 | Search & shortcuts | Shortcut help | src en-US.json settings | Present | **Present** | MISC-18 ✓ (t-misc.js) |  |
| 150 | Settings & theming | Light / dark / system theme | src en-US.json settings | Present | **Present** | MISC-20 ✓ (t-misc.js) |  |
| 151 | Settings & theming | Built-in colour themes | src en-US.json settings | Present | **Present** | MISC-20 ✓ (t-misc.js), R9-LF01 ✓ (t-r9.js) |  |
| 152 | Settings & theming | Upload a custom theme | src en-US.json settings | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) |  |
| 153 | Settings & theming | Font family | src en-US.json settings | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) |  |
| 154 | Settings & theming | Font size / UI scale | src en-US.json settings | Present | **Present** | MISC-21 ✓ (t-r6-ai.js) |  |
| 155 | Settings & theming | Date format and time format | src en-US.json settings | Present | **Present** | MISC-22 ✓ (t-misc.js), R8-F01 ✓ (t-r8.js) |  |
| 156 | Settings & theming | First day of the week | CL 0.9.8 | Present | **Present** | MISC-22 ✓ (t-misc.js) |  |
| 157 | Settings & theming | Interface languages and RTL layout | src en-US.json settings | Present | **Present** | MISC-23 ✓ (t-misc.js) |  |
| 158 | Settings & theming | Date, language and week start sync across devices | CL 0.9.8 | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 159 | Settings & theming | Notification settings | CL 0.10.3 | Present | **Present** | MISC-24 ✓ (t-misc.js) |  |
| 160 | Platform | Offline / local-first: works with no network | docs/knowledge | Present | **Present** | MISC-25 ✓ (t-misc.js), R6-E23 ✓ (t-r6-docs.js) |  |
| 161 | Platform | Self-hosted server (Docker) | docs/knowledge | Present | **Present** | MISC-26 ✓ (t-misc.js) |  |
| 162 | Platform | Sync across devices | docs/knowledge | Present | **Present** | MISC-26 ✓ (t-misc.js), R6-S01 ✓ (t-r6-pages.js), R7-S02 ✓ (t-r7.js), R7-X04 ✓ (t-r7.js), R8-S01 ✓ (t-r8.js), R8-S02 ✓ (t-r8.js), R9-S03 ✓ (t-r9.js) |  |
| 163 | Platform | Web app (installable) | CL 0.7.9 | Present | **Present** | MISC-27 ✓ (t-misc.js) |  |
| 164 | Platform | Desktop apps (macOS, Windows, Linux) | docs/knowledge | Native — not testable here | **Native — not testable here** | — | PWA: partial (installed PWA window in Chromium/Edge with window-controls-overlay, Safari macOS “Add to Dock”; no native menus, tray or global shortcuts). desktop/ (Tauri). |
| 165 | Platform | Mobile apps (iOS, Android) | docs/knowledge | Native — not testable here | **Native — not testable here** | — | PWA: partial (installable on Android Chrome and iOS Safari Home Screen; no background sync on iOS, no push on older iOS). mobile/ (Capacitor). |
| 166 | Platform | Share to the app; home-screen widgets | CL 0.9.9/0.10.0 | Native — not testable here | **Native — not testable here** | — | PWA: partial (Web Share Target: the built PWA declares a GET share target for title / text / URL and PWA-01 shows shared text arriving as a capture; sharing files needs a POST multipart target, not declared; home-screen widgets: no). Android "Share to Trellis" in mobile/scripts/setup-native.js; no widgets found. |
| 167 | Platform | Phone-width layout (and dark mode) | docs/knowledge | Present | **Present** | MISC-28 ✓ (t-misc.js), R6-L01 ✓ (t-r6-pages.js), R7-U07 ✓ (t-r7.js), R7-L02 ✓ (t-r7.js), R8-U01 ✓ (t-r8.js), R8-L02 ✓ (t-r8.js), R9-LF01 ✓ (t-r9.js), R9-L03 ✓ (t-r9.js) |  |
| 168 | Documents | Quick Notes: a panel of short free-form notes that are not pages or tasks | src en-US.json quickNote | Present | **Present** | R7-X02 ✓ (t-r7.js) |  |
| 169 | AI | AI chat answers: add a message to a page, regenerate, chats kept in the sidebar | src en-US.json chat | Present | **Present** | R7-X03 ✓ (t-r7.js), R8-C01 ✓ (t-r8.js) |  |
| 170 | Documents | Block text alignment: align a paragraph or heading left / centre / right (block menu or toolbar) | src en-US.json document.plugins.optionAction.align | Present | **Present** | R8-A01 ✓ (t-r8.js), R9-A01 ✓ (t-r9.js) |  |
| 171 | Databases — views | Grid "Wrap text" per column: long cell text wraps onto several lines or stays on one line, switchable per column | src en-US.json grid.field.wrapCellContent | Present (fixed) | **Present** | R10-W01 ✓ (t-r10-af.js), R9-W01 ✓ (t-r9.js) | Builder claim confirmed: Columns popover → Wrap text per column; off = one line with an ellipsis; kept after reload. |
| 172 | Collaboration | Archive notifications: archive / unarchive a notification, Archived tab, archive all | src en-US.json notificationHub.archive* | Present (fixed) | **Present** | R10-N01 ✓ (t-r10-af.js), R9-N01 ✓ (t-r9.js) | Builder claim confirmed: Archive per mention, Archived (n) tab with Unarchive, Archive all; kept after reload. |
| 173 | Databases — views | Duplicate a database view (copy of its layout, filters, sorts and settings) | src en-US.json grid.settings.duplicateView | Present (fixed) | **Present** | R10-V01 ✓ (t-r10-af.js), R9-V01 ✓ (t-r9.js) | Builder claim confirmed: Manage views → Duplicate view keeps layout, filter, sort and columns; the copy shows only the filtered cards. |
| 174 | Page tree & sidebar | Duplicate a space with its pages | src en-US.json space.duplicate | Present (fixed) | **Present** | R10-SP01 ✓ (t-r10-af.js), R9-SP01 ✓ (t-r9.js) | Builder claim confirmed: area page → Duplicate area copies projects (nesting kept), their tasks, pages and sub-pages; the original stays. |
| 175 | AI | AI chat with an attached file (PDF / text) or other pages as context | docs/knowledge (AI chat “add files”) | — | **Partial** | AFF-A01 ✓ (t-aff-ai.js) | Added this round. The chat beside a page takes a text file, a text attachment, other pages, tags or the whole workspace as context (AFF-A01). PDFs are refused (no PDF text extraction), which AppFlowy's chat accepts. |

## Changed vs previous report

Statuses in the “Previous” column are round 9 (builder “Present (fixed)” claims shown as such). Rows 127–131 were N/A because Trellis was single-user; shared spaces now make them testable with several people, so they are scored.

| # | Feature | Previous | Round 10 | Why |
|---|---|---|---|---|
| 4 | Headings H1–H3 (and turn back to text) | Partial | **Present** | Fixed since round 9: H1 > H2 > H3 > body on pages (22.4 / 18.9 / 16.1 / 14 px; AppFlowy look 25.6 / 21.6 / 18.4 / 16), in the rich note editor and in the note preview. |
| 108 | Person property | Partial | **Present** | In a shared space a typed member name is stored as the member id and shown by name; other names stay text (SPC-06, grid cell typed with the keyboard). |
| 127 | Real-time co-editing with cursors | N/A (web) | **Present** | Was N/A. Shared spaces with the live channel: avatars of members on the page, the other member's caret drawn inside the right paragraph, typing shows in the other open editor in ~1-2 s with no sync pressed, and two people typing in one paragraph at once keep both words (identical text on both screens and after sync). |
| 128 | Invite members; roles and guests | N/A (web) | **Partial** | Was N/A. Invite links per role (viewer / commenter / editor / admin), join preview, members table, role change, two-click remove, audit log with names. Missing: guests (access to single pages only); roles are per space. |
| 129 | Share a page privately; "Shared with me" | N/A (web) | **Partial** | Was N/A. A personal project can be shared into a space and the other member gets it with its tasks. Missing: sharing one page privately with chosen people and a “Shared with me” list (no per-page access). |
| 130 | Publish a page to the web with a custom URL | N/A (web) | **Partial** | Was N/A. Publish to the web on the own Trellis Sync server: unguessable link, optional expiry, read-only public page without scripts, follows later edits (~9 s), unpublish → 404. Missing: a custom URL / namespace. |
| 131 | Space permissions | N/A (web) | **Present** | Was N/A. Each shared space has its own members and roles; a viewer cannot edit (enforced), roles can be changed and members removed; personal workspaces stay private. |
| 171 | Grid "Wrap text" per column: long cell text wraps onto several lines or stays on one line, switchable per column | Present (fixed) | **Present** | Builder claim confirmed: Columns popover → Wrap text per column; off = one line with an ellipsis; kept after reload. |
| 172 | Archive notifications: archive / unarchive a notification, Archived tab, archive all | Present (fixed) | **Present** | Builder claim confirmed: Archive per mention, Archived (n) tab with Unarchive, Archive all; kept after reload. |
| 173 | Duplicate a database view (copy of its layout, filters, sorts and settings) | Present (fixed) | **Present** | Builder claim confirmed: Manage views → Duplicate view keeps layout, filter, sort and columns; the copy shows only the filtered cards. |
| 174 | Duplicate a space with its pages | Present (fixed) | **Present** | Builder claim confirmed: area page → Duplicate area copies projects (nesting kept), their tasks, pages and sub-pages; the original stays. |
| 175 | AI chat with an attached file (PDF / text) or other pages as context | — | **Partial** | Added this round. The chat beside a page takes a text file, a text attachment, other pages, tags or the whole workspace as context (AFF-A01). PDFs are refused (no PDF text extraction), which AppFlowy's chat accepts. |

## Checklist changes

- **Added (1):** 175 AI chat with an attached file or other pages as context (AppFlowy AI chat accepts files). **Removed:** none. Rows 127–131 moved from N/A to scored rows (shared spaces).

## Bugs

| # | Severity | Bug | Steps | Expected | Actual / evidence |
|---|---|---|---|---|---|
| B1 | Medium | Leaving a page editor in a shared space throws “ReferenceError: linkify is not defined”. | In a shared space, open a page, double-click a word and click the floating Comment button (or otherwise move focus out of the page editor without a re-render). | No error; wiki links in the editor re-linked on blur. | Uncaught error at `js/notes/templates-and-daily-ui.js:58` (focusout handler calls `linkify`, but the file only takes `linkifyDoc` from W11N). Seen for the owner, an editor and a commenter (SPC-03 first run, SPC-05, SPC-08). Not reproduced in local mode, where the page re-renders first. |
| B2 | Low | The member mention picker in a page eats the space typed before “@”. | Space page: type “Ask @Bo”, press Enter on “@Bo Brown”. | “Ask @Bo Brown”. | “Ask@Bo Brown” (SPC-03, note SPACE_BEFORE_MENTION_KEPT=false). |

## Observations (not scored as bugs)

- Link lookups (row 21) now ask once (“Look up page titles…?”) before anything is fetched; until the user says Yes, cards show the address only. This is a privacy choice, not a regression.
- Under heavy machine load the Arabic locale took longer than 0.5 s to load (MISC-23 first run); it translates the sidebar correctly once loaded.
- In AFF-O01 a mouse drag of a page onto another page in the sidebar did not nest it; Move to… did. Possibly a hit-area issue; listed as a gap, not a bug.
- No data loss was seen in the sync, space, publish and restore tests.

## PWA column (rows scored N/A or Native)

| # | Feature | Status | PWA |
|---|---|---|---|
| 164 | Desktop apps | Native | partial: an installed PWA window in Chromium/Edge (window-controls-overlay declared in the manifest) and Safari macOS “Add to Dock”; no native menus, tray or global shortcuts |
| 165 | Mobile apps | Native | partial: installable on Android Chrome and iOS Safari; iOS lacks background sync |
| 166 | Share to the app; widgets | Native | partial: Web Share Target; the built PWA declares a GET target for title/text/URL and PWA-01 shows shared text arriving as a capture (files would need a POST multipart target, not declared); widgets: no |

The built PWA (dist/web-pwa served over http://localhost) registers its service worker and reloads offline with the data (PWA-01). Its manifest declares share_target, protocol_handlers (web+trellis) and shortcuts; it has no file_handlers and no launch_handler.

## Prioritised gap list

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first.

| Pri | Rows | Gap | Size | Build hint |
|---|---|---|---|---|
| 1 | 32 | Mentions in page bodies: notify the member, render a chip, keep the space before “@” | S | Run the task-note mention diff (collab flushMentions) on page saves too; insert a `[[member:id|Name]]` chip from the picker; fix the range used by the picker so the preceding space stays. |
| 2 | (B1) | `linkify is not defined` in shared-space page editors | S | Destructure `linkify` from W11N in templates-and-daily-ui.js (or call `W.linkify`). |
| 3 | 128, 129 | Guests and per-page sharing (“Shared with me”) | L | Per-record ACL on the server (page id → member ids + role), a Share dialog section to add members to one page, and a “Shared with me” sidebar list for pages shared from other spaces. |
| 4 | 130 | Custom URL for published pages | M | Let the owner pick a slug per publish (unique per server), keep the random link as fallback, and redirect old slugs. |
| 5 | 175 | PDF files as AI chat context | S | Extract text from PDFs on the device (pdf.js text layer, pinned from the CDN) before adding the chip; keep the size cap. |
| — | 144 | AI image generation inside claude.ai | — | Blocked until the host offers image output; keep the own-endpoint path. |
| 6 | 125 | PDF export for CJK / RTL / Indic scripts without the print dialog | M | Ship a fallback font subset per script (Noto) and add shaping for Arabic/Hebrew before writing glyphs. |
| 7 | 169 | AI chats per device only | M | Store chats as synced records (encrypted like pages) with a size cap. |
| 8 | 16 | Arbitrary blocks inside table cells (claimed for code and pictures, not re-verified this round) | S | Add an auditor test for code and image cells; then nested lists / callouts. |
| 9 | 35, 55 | Dragging a page onto another page in the sidebar did not nest it in this run (Move to… works) | S | Check the page-tree drop target hit area for mouse drags; add a drop-inside indicator. |
| 10 | 21 | Native link previews only checked against a fake platform layer | S | Run the desktop build once with a public URL and a LAN URL. |
