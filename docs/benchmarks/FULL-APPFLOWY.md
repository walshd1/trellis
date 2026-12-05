# AppFlowy — full benchmark, Round 11

| | |
|---|---|
| Tool | AppFlowy |
| Source basis | docs/knowledge (AppFlowy user docs and changelog from memory; network blocked; no AppFlowy code read) + Trellis code at e00e7ca3 |
| Date | 2026-12-03 |
| Trellis commit | e00e7ca3 (branch feat/sync-and-native), frozen copy |
| Round | Round 11 (auditor a11-e) |
| Previous report | docs/benchmarks/FULL-APPFLOWY.md (round 10: 175 rows, Present 164, Partial 6, Different 2, Native 3 → 95.3% (97.1% incl. partial), 2 bugs) |

Auditor a11-e re-tested every row on a frozen copy of e00e7ca3 (`git archive`, app/vendor copied, node_modules linked), Missing/Partial rows first, then the rest. Nothing under the repository root was changed.

- Browser: Playwright Chromium, one browser at a time, a fresh context per test, 1280×860 (phone rows also at 400×860, dark where relevant), clock pinned to 2026-11-16 10:00 unless the test needs real time. Any page error fails the test.
- The page's three CDN libraries (Sortable, marked, DOMPurify) are answered from the app's own vendored copies (tree/app/vendor) and KaTeX 0.16.9 from the npm package copy whose SRI hash matches; every other outside request is aborted.
- Server rows ran against the copy's real Trellis Sync server (server/src/server.js) as a child process. Accounts are local fakes written for this audit (t/fakes.js): an SMTP sink, a webhook receiver, a Google OAuth + Calendar v3 fake (PKCE, token refresh, events), a Microsoft Graph fake, a Web Push service that decrypts RFC 8291 payloads with the server's own key, and an OpenAI-compatible AI endpoint (chat + transcription).
- Installed-app rows ran against the PWA build dist/web-pwa served over http by the frozen copy's sync server with the service worker on (offline reload, share target, file handler via launchQueue, shortcuts, notification actions, Background Sync, Document Picture-in-Picture).
- Single runner: `NODE_PATH=/opt/node22/lib/node_modules node t/run.js [id-regex]` → t/results.json (test id → rows, pass, message); `node t/gen.js` writes this report and t/results-rows.json (row id → status, pass/fail, messages).

The earlier AppFlowy audit scripts (round 6-9 tests t-docs … t-r9) were copied into t/legacy/ and run inside this harness through t/legacy/lib.js; each is scored against the rows whose round-10 evidence cites it. They were run unchanged except where the app legitimately changed since they were written (each edit is marked `a11-e:` in the file: the moved platform.js path, the new project-delete dialog, the one-time "Look up page titles?" prompt, a re-query after a re-render, a larger slash-menu count, the PDF font copy). Round-10's own files (t-r10-*.js, t-aff-*.js) were not available, so rows 24, 32, 127-131, 171-175 got new tests (t/af-c.js, t/af-d.js) besides the legacy ones. Document rows 1-38 and 48-50, 59, 87 have my own tests (t/af-a.js, t/af-b.js).

## Score

| Status | Rows |
|---|---|
| Present | 170 |
| Partial | 4 |
| Missing | 0 |
| Different by design | 1 |
| N/A (web) | 0 |
| Native — not testable here | 0 |
| **Total rows** | **175** |

**Coverage = Present ÷ (rows − N/A − Native) = 170 ÷ 175 = 97.1%**  
**Coverage incl. partial = (Present + 0.5 × Partial) ÷ 175 = (170 + 0.5 × 4) ÷ 175 = 98.3%**  
Round 10: 175 rows, Present 164, Partial 6, Different 2, Native 3 → 95.3% (97.1% incl. partial), 2 bugs.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Diff. by design | N/A (web) | Native | Coverage | incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Documents | 49 | 49 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Page tree & sidebar | 15 | 14 | 0 | 0 | 1 | 0 | 0 | 93.3% | 93.3% |
| Databases — views | 28 | 28 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Databases — rows | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Databases — properties | 22 | 22 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Templates | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Import & export | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Collaboration | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| AI | 13 | 12 | 1 | 0 | 0 | 0 | 0 | 92.3% | 96.2% |
| Search & shortcuts | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Settings & theming | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 8 | 5 | 3 | 0 | 0 | 0 | 0 | 62.5% | 81.3% |

## Full table

Evidence: test id, ✓ passed / ✗ failed in the final run, and where it lives (file:test). All scripts are in this folder's t/ (runner t/run.js, results t/results.json, per row t/results-rows.json).

| # | Group | Feature | Source | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|
| 1 | Documents | Free-standing document pages: create a page with a title and a block body, listed in the sidebar | docs/knowledge | Present | AFA-01 ✓ (t/af-a.js:T("AFA-01")), L-DOC-01 ✓ (t/legacy/t-docs.js:T("DOC-01")), L-R6-P01 ✓ (t/legacy/t-r6-pages.js:T("R6-P01")), L-R6-S01 ✓ (t/legacy/t-r6-pages.js:T("R6-S01")), L-R7-U03 ✓ (t/legacy/t-r7.js:T("R7-U03")), L-R7-U08 ✓ (t/legacy/t-r7.js:T("R7-U08")), L-R7-S02 ✓ (t/legacy/t-r7.js:T("R7-S02")) |  |
| 2 | Documents | Inline formatting: bold, italic, strikethrough, inline code, link (toolbar + Ctrl+B/I) | src en-US.json slashMenu | Present | AFA-02 ✓ (t/af-a.js:T("AFA-02")), L-DOC-02 ✓ (t/legacy/t-docs.js:T("DOC-02")) |  |
| 3 | Documents | Underline, text colour and highlight colour | docs/knowledge | Present | AFA-02 ✓ (t/af-a.js:T("AFA-02")), L-R6-E15 ✓ (t/legacy/t-r6-docs.js:T("R6-E15")), L-R6-E16 ✓ (t/legacy/t-r6-docs.js:T("R6-E16")) |  |
| 4 | Documents | Headings H1–H3 (and turn back to text) | src en-US.json slashMenu | Present | AFA-03 ✓ (t/af-a.js:T("AFA-03")), L-DOC-04 ✓ (t/legacy/t-docs.js:T("DOC-04")), L-DOC-17 ✓ (t/legacy/t-docs.js:T("DOC-17")), L-R9-H01 ✓ (t/legacy/t-r9.js:T("R9-H01")) |  |
| 5 | Documents | Bulleted / numbered lists with nesting (Tab / Shift+Tab indents any block) | src en-US.json slashMenu | Present | AFA-03 ✓ (t/af-a.js:T("AFA-03")), L-R6-E04 ✓ (t/legacy/t-r6-docs.js:T("R6-E04")) |  |
| 6 | Documents | To-do list block with checkbox; Enter continues the to-do list | src en-US.json slashMenu | Present | AFA-03 ✓ (t/af-a.js:T("AFA-03")), L-R6-E02 ✓ (t/legacy/t-r6-docs.js:T("R6-E02")) |  |
| 7 | Documents | Quote block | src en-US.json slashMenu | Present | AFA-03 ✓ (t/af-a.js:T("AFA-03")), L-DOC-07 ✓ (t/legacy/t-docs.js:T("DOC-07")) |  |
| 8 | Documents | Divider block (--- shortcut or menu) | src en-US.json slashMenu | Present | AFA-03 ✓ (t/af-a.js:T("AFA-03")), L-R6-E03 ✓ (t/legacy/t-r6-docs.js:T("R6-E03")) |  |
| 9 | Documents | Code block with language picker and syntax highlighting (``` shortcut) | CL 0.10.3 | Present | AFA-04 ✓ (t/af-a.js:T("AFA-04")), L-DOC-09 ✓ (t/legacy/t-docs.js:T("DOC-09")), L-R6-E05 ✓ (t/legacy/t-r6-docs.js:T("R6-E05")) |  |
| 10 | Documents | Callout block with emoji icon and colour | src en-US.json slashMenu | Present | AFA-04 ✓ (t/af-a.js:T("AFA-04")), L-R6-E06 ✓ (t/legacy/t-r6-docs.js:T("R6-E06")), L-R7-U05 ✓ (t/legacy/t-r7.js:T("R7-U05")) |  |
| 11 | Documents | Toggle list (collapsible block with children) | src en-US.json slashMenu | Present | AFA-04 ✓ (t/af-a.js:T("AFA-04")), L-R6-E07 ✓ (t/legacy/t-r6-docs.js:T("R6-E07")) |  |
| 12 | Documents | Toggle headings H1–H3 | CL 0.7.3 | Present | AFA-04 ✓ (t/af-a.js:T("AFA-04")), L-R6-E07 ✓ (t/legacy/t-r6-docs.js:T("R6-E07")) |  |
| 13 | Documents | Math equation block (LaTeX, rendered) | src en-US.json slashMenu | Present | AFA-05 ✓ (t/af-a.js:T("AFA-05")), L-R6-E08 ✓ (t/legacy/t-r6-docs.js:T("R6-E08")) |  |
| 14 | Documents | Inline math formula inside text | docs/knowledge | Present | AFA-05 ✓ (t/af-a.js:T("AFA-05")), L-R6-E08 ✓ (t/legacy/t-r6-docs.js:T("R6-E08")) |  |
| 15 | Documents | Simple table: insert, type in cells, add rows | src en-US.json slashMenu | Present | AFA-05 ✓ (t/af-a.js:T("AFA-05")), L-DOC-11 ✓ (t/legacy/t-docs.js:T("DOC-11")), L-R6-E09 ✓ (t/legacy/t-r6-docs.js:T("R6-E09")) |  |
| 16 | Documents | Table extras: add/delete columns, header toggle, resize, drag rows/columns, blocks inside cells | CL 0.7.8 | Present | AFA-05 ✓ (t/af-a.js:T("AFA-05")), L-R6-E09 ✓ (t/legacy/t-r6-docs.js:T("R6-E09")), L-R7-E25 ✓ (t/legacy/t-r7.js:T("R7-E25")), L-R7-E26 ✓ (t/legacy/t-r7.js:T("R7-E26")), L-R8-T01 ✓ (t/legacy/t-r8.js:T("R8-T01")) | Add / delete rows and columns, header row, resize, toolbar and cells work (AFA-05, legacy). Bug N1: Tab does not move to the next cell in a page table. |
| 17 | Documents | Image block: upload, caption, resize, align | CL 0.10.5 | Present | AFB-01 ✓ (t/af-b.js:T("AFB-01")), L-R6-E10 ✓ (t/legacy/t-r6-docs.js:T("R6-E10")) |  |
| 18 | Documents | Photo gallery block | src en-US.json slashMenu | Present | AFB-01 ✓ (t/af-b.js:T("AFB-01")), L-R6-E11 ✓ (t/legacy/t-r6-docs.js:T("R6-E11")) |  |
| 19 | Documents | File block (attach a file inside the document) | src en-US.json slashMenu | Present | AFB-01 ✓ (t/af-b.js:T("AFB-01")), L-R6-E11 ✓ (t/legacy/t-r6-docs.js:T("R6-E11")) |  |
| 20 | Documents | Video, audio and PDF embed blocks | CL 0.10.5/0.10.7 | Present | AFB-01 ✓ (t/af-b.js:T("AFB-01")), L-R6-E11 ✓ (t/legacy/t-r6-docs.js:T("R6-E11")), L-R7-X01 ✓ (t/legacy/t-r7.js:T("R7-X01")), L-R8-E01 ✓ (t/legacy/t-r8.js:T("R8-E01")), L-R8-E02 ✓ (t/legacy/t-r8.js:T("R8-E02")) |  |
| 21 | Documents | Links: add/edit link; paste a URL as a mention or link preview card | CL 0.8.9 | Present | AFB-02 ✓ (t/af-b.js:T("AFB-02")), L-R6-E12 ✓ (t/legacy/t-r6-docs.js:T("R6-E12")), L-R7-S03 ✓ (t/legacy/t-r7.js:T("R7-S03")), L-R8-L01 ✓ (t/legacy/t-r8.js:T("R8-L01")) |  |
| 22 | Documents | Mermaid diagrams in code blocks | CL 0.10.9 | Present | AFA-04 ✓ (t/af-a.js:T("AFA-04")), L-R6-E05 ✓ (t/legacy/t-r6-docs.js:T("R6-E05")) |  |
| 23 | Documents | Columns block (2/3/4 columns side by side) | src en-US.json slashMenu | Present | AFB-02 ✓ (t/af-b.js:T("AFB-02")), L-R6-E13 ✓ (t/legacy/t-r6-docs.js:T("R6-E13")) |  |
| 24 | Documents | Slash (/) menu to insert any block | src en-US.json slashMenu | Present | AFD-04 ✓ (t/af-d.js:T("AFD-04")), L-R6-E14 ✓ (t/legacy/t-r6-docs.js:T("R6-E14")) |  |
| 25 | Documents | Markdown block shortcuts: # ## ### - 1. [] > ``` --- | DOCS appflowy-editor | Present | AFA-03 ✓ (t/af-a.js:T("AFA-03")), L-R6-E03 ✓ (t/legacy/t-r6-docs.js:T("R6-E03")) |  |
| 26 | Documents | Inline Markdown shortcuts: **bold** *italic* ~~strike~~ `code` | DOCS appflowy-editor | Present | AFA-02 ✓ (t/af-a.js:T("AFA-02")), L-R6-E03 ✓ (t/legacy/t-r6-docs.js:T("R6-E03")) |  |
| 27 | Documents | Floating toolbar on selection with "Turn into" | CL 0.8.7 | Present | L-R6-E15 ✓ (t/legacy/t-r6-docs.js:T("R6-E15")) |  |
| 28 | Documents | Turn a block into a sub-page | CL 0.7.3 | Present | AFB-03 ✓ (t/af-b.js:T("AFB-03")), L-R6-P02 ✓ (t/legacy/t-r6-pages.js:T("R6-P02")) |  |
| 29 | Documents | Drag handle to move blocks; + to add a block | CL 0.7.0 | Present | L-R6-E17 ✓ (t/legacy/t-r6-docs.js:T("R6-E17")) |  |
| 30 | Documents | Block menu: duplicate, delete, copy link to block, colour | CL 0.7.2 | Present | L-R6-E17 ✓ (t/legacy/t-r6-docs.js:T("R6-E17")) |  |
| 31 | Documents | Inline page mention / link to page ([[ or @), clickable | src en-US.json slashMenu | Present | AFB-03 ✓ (t/af-b.js:T("AFB-03")), L-DOC-19 ✓ (t/legacy/t-docs.js:T("DOC-19")), L-R6-P02 ✓ (t/legacy/t-r6-pages.js:T("R6-P02")) |  |
| 32 | Documents | @ mention a person (notifies them) | CL 0.9.7 | Present | AFC-01 ✓ (t/af-c.js:T("AFC-01")), L-DOC-20 ✓ (t/legacy/t-docs.js:T("DOC-20")), L-R6-A06 ✓ (t/legacy/t-r6-ai.js:T("R6-A06")) |  |
| 33 | Documents | Inline date / reminder in a document (@date, "Date or Reminder") | src en-US.json slashMenu | Present | AFB-02 ✓ (t/af-b.js:T("AFB-02")), L-R6-E18 ✓ (t/legacy/t-r6-docs.js:T("R6-E18")) |  |
| 34 | Documents | "Link to page" block that shows another page as a card | src en-US.json slashMenu | Present | AFB-03 ✓ (t/af-b.js:T("AFB-03")), L-R6-P02 ✓ (t/legacy/t-r6-pages.js:T("R6-P02")) |  |
| 35 | Documents | Create a sub-page from inside a document (/document, + subpage) | CL 0.7.3 | Present | AFB-03 ✓ (t/af-b.js:T("AFB-03")), L-R6-P02 ✓ (t/legacy/t-r6-pages.js:T("R6-P02")) |  |
| 36 | Documents | Inline database inside a document (new or linked Grid / Board / Calendar) | src en-US.json slashMenu | Present | AFB-04 ✓ (t/af-b.js:T("AFB-04")), L-R6-P03 ✓ (t/legacy/t-r6-pages.js:T("R6-P03")) |  |
| 37 | Documents | Outline / table of contents block (collapsible) | CL 0.10.3/0.10.7 | Present | AFB-04 ✓ (t/af-b.js:T("AFB-04")), L-R6-P04 ✓ (t/legacy/t-r6-pages.js:T("R6-P04")) |  |
| 38 | Documents | Emoji insertion (: shortcut and emoji picker) | CL 0.8.8 | Present | AFB-02 ✓ (t/af-b.js:T("AFB-02")), L-R6-E19 ✓ (t/legacy/t-r6-docs.js:T("R6-E19")) |  |
| 39 | Documents | Page icon (emoji / custom image) | docs/knowledge | Present | L-R6-P05 ✓ (t/legacy/t-r6-pages.js:T("R6-P05")) |  |
| 40 | Documents | Page cover (image / colour / gradient, reposition) | CL 0.10.9 | Present | L-R6-P05 ✓ (t/legacy/t-r6-pages.js:T("R6-P05")), L-R7-U10 ✓ (t/legacy/t-r7.js:T("R7-U10")), L-R7-S02 ✓ (t/legacy/t-r7.js:T("R7-S02")), L-R8-U01 ✓ (t/legacy/t-r8.js:T("R8-U01")) |  |
| 41 | Documents | Find and replace inside a document | docs/knowledge | Present | L-R6-E20 ✓ (t/legacy/t-r6-docs.js:T("R6-E20")) |  |
| 42 | Documents | Undo / redo in the editor | docs/knowledge | Present | L-R6-E01 ✓ (t/legacy/t-r6-docs.js:T("R6-E01")) |  |
| 43 | Documents | Paste Markdown or HTML and keep the structure | CL 0.8.4 | Present | L-DOC-25 ✓ (t/legacy/t-docs.js:T("DOC-25")), L-R6-E24 ✓ (t/legacy/t-r6-docs.js:T("R6-E24")) |  |
| 44 | Documents | Document width setting (standard / full width) | CL 0.7.0 | Present | L-R6-P04 ✓ (t/legacy/t-r6-pages.js:T("R6-P04")) |  |
| 45 | Documents | Lock a page (read-only) | CL 0.8.4 | Present | L-R6-P04 ✓ (t/legacy/t-r6-pages.js:T("R6-P04")) |  |
| 46 | Documents | Text direction: LTR / RTL / auto per paragraph | src en-US.json settings | Present | L-R6-E21 ✓ (t/legacy/t-r6-docs.js:T("R6-E21")) |  |
| 47 | Documents | Word and character count | docs/knowledge | Present | L-R6-E22 ✓ (t/legacy/t-r6-docs.js:T("R6-E22")) |  |
| 48 | Page tree & sidebar | Nested pages in the sidebar tree, expand / collapse | docs/knowledge | Present | AFA-01 ✓ (t/af-a.js:T("AFA-01")), L-TREE-01 ✓ (t/legacy/t-tree.js:T("TREE-01")), L-R9-PF01 ✓ (t/legacy/t-r9.js:T("R9-PF01")) |  |
| 49 | Page tree & sidebar | Create a sub-page from a page | CL 0.7.2 | Present | AFB-03 ✓ (t/af-b.js:T("AFB-03")), L-TREE-01 ✓ (t/legacy/t-tree.js:T("TREE-01")) |  |
| 50 | Page tree & sidebar | Rename a page | CL 0.7.1 | Present | AFA-01 ✓ (t/af-a.js:T("AFA-01")), L-TREE-02 ✓ (t/legacy/t-tree.js:T("TREE-02")) |  |
| 51 | Page tree & sidebar | Favourites: add / remove, shown first in the sidebar, reorder | CL 0.8.1 | Present | L-TREE-03 ✓ (t/legacy/t-tree.js:T("TREE-03")) |  |
| 52 | Page tree & sidebar | Recent pages | docs/knowledge | Present | L-R6-P06 ✓ (t/legacy/t-r6-pages.js:T("R6-P06")) |  |
| 53 | Page tree & sidebar | Trash: restore, delete permanently | docs/knowledge | Present | L-TREE-05 ✓ (t/legacy/t-tree.js:T("TREE-05")), L-R6-P01 ✓ (t/legacy/t-r6-pages.js:T("R6-P01")) |  |
| 54 | Page tree & sidebar | Duplicate a page with its content | docs/knowledge | Present | L-TREE-06 ✓ (t/legacy/t-tree.js:T("TREE-06")) |  |
| 55 | Page tree & sidebar | Move a page under another parent | CL 0.7.0 | Present | L-TREE-07 ✓ (t/legacy/t-tree.js:T("TREE-07")) |  |
| 56 | Page tree & sidebar | Reorder pages by drag in the sidebar | docs/knowledge | Present | L-TREE-08 ✓ (t/legacy/t-tree.js:T("TREE-08")) |  |
| 57 | Page tree & sidebar | Spaces: named sections of the sidebar that group pages | docs/knowledge | Present | L-TREE-09 ✓ (t/legacy/t-tree.js:T("TREE-09")) |  |
| 58 | Page tree & sidebar | Several workspaces: create and switch | docs/knowledge | Present | L-TREE-10 ✓ (t/legacy/t-tree.js:T("TREE-10")) |  |
| 59 | Page tree & sidebar | Breadcrumbs for nested pages | CL 0.10.9 | Present | AFB-03 ✓ (t/af-b.js:T("AFB-03")), L-TREE-13 ✓ (t/legacy/t-tree.js:T("TREE-13")) |  |
| 60 | Page tree & sidebar | Hide / show the sidebar | docs/knowledge | Present | L-TREE-14 ✓ (t/legacy/t-tree.js:T("TREE-14")) |  |
| 61 | Page tree & sidebar | Open pages in tabs | CL 0.12.2 | Different by design | L-TREE-15 ✓ (t/legacy/t-tree.js:T("TREE-15")) | Every page has its own address, so browser tabs and windows replace an in-app tab strip (L-TREE-15). |
| 62 | Databases — views | Grid view: rows and property columns | docs/knowledge | Present | L-DB-01 ✓ (t/legacy/t-db.js:T("DB-01")), L-R9-PF01 ✓ (t/legacy/t-r9.js:T("R9-PF01")) |  |
| 63 | Databases — views | Edit cells directly in the grid | docs/knowledge | Present | L-R6-D02 ✓ (t/legacy/t-r6-db.js:T("R6-D02")), L-R7-U01 ✓ (t/legacy/t-r7.js:T("R7-U01")) |  |
| 64 | Databases — views | Add a row from the bottom of the grid | docs/knowledge | Present | L-DB-01 ✓ (t/legacy/t-db.js:T("DB-01")) |  |
| 65 | Databases — views | Show / hide properties per view | docs/knowledge | Present | L-R6-D03 ✓ (t/legacy/t-r6-db.js:T("R6-D03")) |  |
| 66 | Databases — views | Reorder and resize columns | docs/knowledge | Present | L-R6-D03 ✓ (t/legacy/t-r6-db.js:T("R6-D03")) |  |
| 67 | Databases — views | Sort by one or more properties | docs/knowledge | Present | L-DB-04 ✓ (t/legacy/t-db.js:T("DB-04")) |  |
| 68 | Databases — views | Filters with per-type conditions (text contains, number >, date before, select is, checkbox) | src filter_entities | Present | L-DB-05 ✓ (t/legacy/t-db.js:T("DB-05")) |  |
| 69 | Databases — views | Advanced filters: AND / OR groups | CL 0.11.1 | Present | L-DB-05 ✓ (t/legacy/t-db.js:T("DB-05")) |  |
| 70 | Databases — views | Group rows by a property in the Grid | CL 0.11.1 | Present | L-R6-D05 ✓ (t/legacy/t-r6-db.js:T("R6-D05")) |  |
| 71 | Databases — views | Board view: cards in columns | docs/knowledge | Present | L-DB-07 ✓ (t/legacy/t-db.js:T("DB-07")) |  |
| 72 | Databases — views | Drag cards between and within columns | docs/knowledge | Present | L-DB-07 ✓ (t/legacy/t-db.js:T("DB-07")) |  |
| 73 | Databases — views | Board columns: add, rename, delete, hide, reorder, colours | CL 0.7.0 | Present | L-R6-D06 ✓ (t/legacy/t-r6-db.js:T("R6-D06")) |  |
| 74 | Databases — views | Board grouped by a property (select, multi-select, checkbox, date, person…) | docs/knowledge | Present | L-R6-D06 ✓ (t/legacy/t-r6-db.js:T("R6-D06")), L-R7-U04 ✓ (t/legacy/t-r7.js:T("R7-U04")) |  |
| 75 | Databases — views | Card properties and card cover image | CL 0.7.0 | Present | L-R6-D07 ✓ (t/legacy/t-r6-db.js:T("R6-D07")) |  |
| 76 | Databases — views | Calendar view (month / week) of rows by date | docs/knowledge | Present | L-DB-10 ✓ (t/legacy/t-db.js:T("DB-10")) |  |
| 77 | Databases — views | Drag a row to another day to reschedule | docs/knowledge | Present | L-DB-10 ✓ (t/legacy/t-db.js:T("DB-10")) |  |
| 78 | Databases — views | Unscheduled rows panel in the calendar | docs/knowledge | Present | L-DB-11 ✓ (t/legacy/t-db.js:T("DB-11")) |  |
| 79 | Databases — views | Create a row on a chosen day | docs/knowledge | Present | L-DB-10 ✓ (t/legacy/t-db.js:T("DB-10")) |  |
| 80 | Databases — views | Calendar settings: date property used, first day of week, show weekends | docs/knowledge | Present | L-R6-D08 ✓ (t/legacy/t-r6-db.js:T("R6-D08")), L-R7-U06 ✓ (t/legacy/t-r7.js:T("R7-U06")) |  |
| 81 | Databases — views | Gallery view | CL 0.11.1 | Present | L-R6-D07 ✓ (t/legacy/t-r6-db.js:T("R6-D07")) |  |
| 82 | Databases — views | List view | CL 0.11.1 | Present | L-DB-12 ✓ (t/legacy/t-db.js:T("DB-12")) |  |
| 83 | Databases — views | Chart view (bar / pie / line from a property) | CL 0.11.1 | Present | L-DB-14 ✓ (t/legacy/t-db.js:T("DB-14")), L-R6-D09 ✓ (t/legacy/t-r6-db.js:T("R6-D09")) |  |
| 84 | Databases — views | Feed view | CL 0.11.2 | Present | L-R6-D10 ✓ (t/legacy/t-r6-db.js:T("R6-D10")), L-R7-U02 ✓ (t/legacy/t-r7.js:T("R7-U02")) |  |
| 85 | Databases — views | Form view to collect new rows | RN 0.14.2 | Present | L-R6-D10 ✓ (t/legacy/t-r6-db.js:T("R6-D10")) |  |
| 86 | Databases — views | Several views per database: add, rename, delete | docs/knowledge | Present | L-DB-01 ✓ (t/legacy/t-db.js:T("DB-01")) |  |
| 87 | Databases — views | Linked view: the same rows shown elsewhere with its own filter/layout | src en-US.json slashMenu | Present | AFB-04 ✓ (t/af-b.js:T("AFB-04")), L-R6-P03 ✓ (t/legacy/t-r6-pages.js:T("R6-P03")) |  |
| 88 | Databases — rows | Row detail page: properties plus a document body | docs/knowledge | Present | L-DB-16 ✓ (t/legacy/t-db.js:T("DB-16")) |  |
| 89 | Databases — rows | Row as a full page (open full page, favourite, mention) | RN 0.13.0 | Present | L-R6-P06 ✓ (t/legacy/t-r6-pages.js:T("R6-P06")) |  |
| 90 | Databases — rows | Duplicate, delete, insert rows | docs/knowledge | Present | L-DB-17 ✓ (t/legacy/t-db.js:T("DB-17")) |  |
| 91 | Databases — rows | Select several rows and act on them together | CL 0.11.1 | Present | L-DB-17 ✓ (t/legacy/t-db.js:T("DB-17")) |  |
| 92 | Databases — rows | Calculations under a column (sum, average, median, min, max, count, empty, not empty) | src CalculationType | Present | L-R6-D04 ✓ (t/legacy/t-r6-db.js:T("R6-D04")) |  |
| 93 | Databases — rows | Search inside a database | CL 0.10.9 | Present | L-DB-05 ✓ (t/legacy/t-db.js:T("DB-05")), L-R6-D12 ✓ (t/legacy/t-r6-db.js:T("R6-D12")) |  |
| 94 | Databases — rows | Compact mode | CL 0.8.5 | Present | L-DB-19 ✓ (t/legacy/t-db.js:T("DB-19")) |  |
| 95 | Databases — properties | Text property | src FieldType enum | Present | L-R6-D01 ✓ (t/legacy/t-r6-db.js:T("R6-D01")) |  |
| 96 | Databases — properties | Number property | src FieldType enum | Present | L-R6-D01 ✓ (t/legacy/t-r6-db.js:T("R6-D01")), L-R6-D04 ✓ (t/legacy/t-r6-db.js:T("R6-D04")) |  |
| 97 | Databases — properties | Number formats (currency, percent, thousands separator) | src NumberFormatPB | Present | L-R6-D04 ✓ (t/legacy/t-r6-db.js:T("R6-D04")) |  |
| 98 | Databases — properties | Single select with coloured options | src FieldType enum | Present | L-R6-D01 ✓ (t/legacy/t-r6-db.js:T("R6-D01")), L-R6-D06 ✓ (t/legacy/t-r6-db.js:T("R6-D06")) |  |
| 99 | Databases — properties | Multi-select with coloured options, created inline | src FieldType enum | Present | L-DB-21 ✓ (t/legacy/t-db.js:T("DB-21")) |  |
| 100 | Databases — properties | Date property with time and format | src FieldType enum | Present | L-DB-22 ✓ (t/legacy/t-db.js:T("DB-22")) |  |
| 101 | Databases — properties | Date range (start → end) | src FieldType enum | Present | L-DB-22 ✓ (t/legacy/t-db.js:T("DB-22")) |  |
| 102 | Databases — properties | Checkbox property | src FieldType enum | Present | L-R6-D01 ✓ (t/legacy/t-r6-db.js:T("R6-D01")), L-R6-D02 ✓ (t/legacy/t-r6-db.js:T("R6-D02")) |  |
| 103 | Databases — properties | URL property | src FieldType enum | Present | L-DB-23 ✓ (t/legacy/t-db.js:T("DB-23")) |  |
| 104 | Databases — properties | Checklist property with progress | src FieldType enum | Present | L-DB-23 ✓ (t/legacy/t-db.js:T("DB-23")) |  |
| 105 | Databases — properties | Relation to rows (two-way) | CL 0.10.7 | Present | L-DB-24 ✓ (t/legacy/t-db.js:T("DB-24")), L-R6-D11 ✓ (t/legacy/t-r6-db.js:T("R6-D11")) |  |
| 106 | Databases — properties | Rollup of related rows | CL 0.10.9 | Present | L-R6-D11 ✓ (t/legacy/t-r6-db.js:T("R6-D11")) |  |
| 107 | Databases — properties | Created time and last modified time | src FieldType enum | Present | L-DB-20 ✓ (t/legacy/t-db.js:T("DB-20")) |  |
| 108 | Databases — properties | Person property | CL 0.10.0 | Present | L-DB-26 ✓ (t/legacy/t-db.js:T("DB-26")), L-R6-D01 ✓ (t/legacy/t-r6-db.js:T("R6-D01")) |  |
| 109 | Databases — properties | Files & media property | src FieldType enum | Present | L-DB-23 ✓ (t/legacy/t-db.js:T("DB-23")) |  |
| 110 | Databases — properties | Time property (duration / time tracking) | src FieldType enum | Present | L-DB-20 ✓ (t/legacy/t-db.js:T("DB-20")) |  |
| 111 | Databases — properties | AI Summary property (auto-filled) | src FieldType enum | Present | L-R6-A04 ✓ (t/legacy/t-r6-ai.js:T("R6-A04")) |  |
| 112 | Databases — properties | AI Translate property (auto-filled) | src FieldType enum | Present | L-R6-A04 ✓ (t/legacy/t-r6-ai.js:T("R6-A04")), L-R7-A07 ✓ (t/legacy/t-r7.js:T("R7-A07")) |  |
| 113 | Databases — properties | Add a property of a chosen type; change a property's type keeping data | docs/knowledge | Present | L-R6-S01 ✓ (t/legacy/t-r6-pages.js:T("R6-S01")), L-R6-D01 ✓ (t/legacy/t-r6-db.js:T("R6-D01")), L-R6-D12 ✓ (t/legacy/t-r6-db.js:T("R6-D12")) |  |
| 114 | Databases — properties | Rename / delete / duplicate a property; property icons | CL 0.7.1 | Present | L-R6-D01 ✓ (t/legacy/t-r6-db.js:T("R6-D01")) |  |
| 115 | Databases — properties | Hide properties in the row detail | docs/knowledge | Present | L-DB-16 ✓ (t/legacy/t-db.js:T("DB-16")) |  |
| 116 | Databases — properties | Reminder on a date property | docs/knowledge | Present | L-DB-22 ✓ (t/legacy/t-db.js:T("DB-22")) |  |
| 117 | Templates | Template gallery: browse and use ready-made templates | docs/knowledge | Present | L-MISC-01 ✓ (t/legacy/t-misc.js:T("MISC-01")), L-R8-G01 ✓ (t/legacy/t-r8.js:T("R8-G01")) |  |
| 118 | Templates | Save your own page as a template and reuse it | docs/knowledge | Present | L-MISC-02 ✓ (t/legacy/t-misc.js:T("MISC-02")) |  |
| 119 | Import & export | Import Markdown / text files as pages | docs/knowledge | Present | L-R6-P07 ✓ (t/legacy/t-r6-pages.js:T("R6-P07")) |  |
| 120 | Import & export | Import CSV as a database | docs/knowledge | Present | L-MISC-04 ✓ (t/legacy/t-misc.js:T("MISC-04")) |  |
| 121 | Import & export | Import a Notion export | DOCS guides/import-from-notion.md | Present | L-R6-P07 ✓ (t/legacy/t-r6-pages.js:T("R6-P07")) |  |
| 122 | Import & export | Export a page as Markdown | CL 0.8.4 | Present | L-R6-P08 ✓ (t/legacy/t-r6-pages.js:T("R6-P08")) |  |
| 123 | Import & export | Export a database as CSV | docs/knowledge | Present | L-MISC-07 ✓ (t/legacy/t-misc.js:T("MISC-07")) |  |
| 124 | Import & export | Export as HTML | docs/knowledge | Present | L-MISC-07 ✓ (t/legacy/t-misc.js:T("MISC-07")) |  |
| 125 | Import & export | Export as PDF | CL 0.11.1 | Present | L-R6-P08 ✓ (t/legacy/t-r6-pages.js:T("R6-P08")), L-R7-P10 ✓ (t/legacy/t-r7.js:T("R7-P10")), L-R8-P01 ✓ (t/legacy/t-r8.js:T("R8-P01")), L-R8-P02 ✓ (t/legacy/t-r8.js:T("R8-P02")) |  |
| 126 | Import & export | Workspace backup and restore | CL 0.9.7 | Present | L-MISC-09 ✓ (t/legacy/t-misc.js:T("MISC-09")), L-R7-P11 ✓ (t/legacy/t-r7.js:T("R7-P11")), L-R7-P12 ✓ (t/legacy/t-r7.js:T("R7-P12")), L-R7-P14 ✓ (t/legacy/t-r7.js:T("R7-P14")), L-R8-P15 ✓ (t/legacy/t-r8.js:T("R8-P15")), L-R8-P16 ✓ (t/legacy/t-r8.js:T("R8-P16")) |  |
| 127 | Collaboration | Real-time co-editing with cursors | docs/knowledge | Present | AFC-02 ✓ (t/af-c.js:T("AFC-02")) |  |
| 128 | Collaboration | Invite members; roles and guests | CL 0.9.4 | Present | AFC-03 ✓ (t/af-c.js:T("AFC-03")), AFC-05 ✓ (t/af-c.js:T("AFC-05")) |  |
| 129 | Collaboration | Share a page privately; "Shared with me" | CL 0.9.4 | Present | AFC-03 ✓ (t/af-c.js:T("AFC-03")) |  |
| 130 | Collaboration | Publish a page to the web with a custom URL | CL 0.7.3 | Present | AFC-04 ✓ (t/af-c.js:T("AFC-04")) |  |
| 131 | Collaboration | Space permissions | RN 0.14.0 | Present | AFC-05 ✓ (t/af-c.js:T("AFC-05")) |  |
| 132 | Collaboration | Notification centre (mentions, reminders, activity) | CL 0.11.4 | Present | L-MISC-10 ✓ (t/legacy/t-misc.js:T("MISC-10")), L-R6-A06 ✓ (t/legacy/t-r6-ai.js:T("R6-A06")), L-R7-S02 ✓ (t/legacy/t-r7.js:T("R7-S02")), L-R8-M01 ✓ (t/legacy/t-r8.js:T("R8-M01")) |  |
| 133 | Collaboration | Copy a link to a page | CL 0.7.1 | Present | L-MISC-11 ✓ (t/legacy/t-misc.js:T("MISC-11")) |  |
| 134 | AI | AI writer: continue writing | CL 0.8.5 | Present | L-R6-A01 ✓ (t/legacy/t-r6-ai.js:T("R6-A01")), L-MISC-13 ✓ (t/legacy/t-r6-ai.js:T("MISC-13")) |  |
| 135 | AI | AI: improve writing, fix spelling, make shorter / longer | CL 0.8.5 | Present | L-R6-A01 ✓ (t/legacy/t-r6-ai.js:T("R6-A01")) |  |
| 136 | AI | AI: summarise / explain a selection | docs/knowledge | Present | L-R6-A01 ✓ (t/legacy/t-r6-ai.js:T("R6-A01")) |  |
| 137 | AI | AI: translate a selection | docs/knowledge | Present | L-R6-A01 ✓ (t/legacy/t-r6-ai.js:T("R6-A01")) |  |
| 138 | AI | Ask AI anything (slash / space) | src en-US.json slashMenu | Present | L-R6-A02 ✓ (t/legacy/t-r6-ai.js:T("R6-A02")) |  |
| 139 | AI | AI chat using workspace pages as sources | CL 0.7.9 | Present | L-R6-A03 ✓ (t/legacy/t-r6-ai.js:T("R6-A03")) |  |
| 140 | AI | Choice of model; local AI (Ollama) | CL 0.8.7 | Present | AFD-01 ✓ (t/af-d.js:T("AFD-01")), L-MISC-14 ✓ (t/legacy/t-misc.js:T("MISC-14")), L-R6-A05 ✓ (t/legacy/t-r6-ai.js:T("R6-A05")) | Model choice is your own OpenAI-compatible (or Anthropic) endpoint plus a model name; a local server such as Ollama's OpenAI-compatible /v1 fits that field (tested against a local fake, AFD-01). Inside claude.ai the host model is used. |
| 141 | AI | AI meeting notes and transcription | CL 0.10.7/0.10.9 | Present | L-R6-A05 ✓ (t/legacy/t-r6-ai.js:T("R6-A05")), L-MISC-15 ✓ (t/legacy/t-r6-ai.js:T("MISC-15")) |  |
| 142 | AI | AI overview in search | CL 0.9.3 | Present | L-R6-A03 ✓ (t/legacy/t-r6-ai.js:T("R6-A03")) |  |
| 143 | AI | AI turns text into action items | CL 0.11.1 | Present | L-R6-A02 ✓ (t/legacy/t-r6-ai.js:T("R6-A02")), L-R6-A05 ✓ (t/legacy/t-r6-ai.js:T("R6-A05")) |  |
| 144 | AI | AI image generation | CL 0.8.1 | Partial | L-R6-A05 ✓ (t/legacy/t-r6-ai.js:T("R6-A05")) | Generate image works with your own image-capable OpenAI-compatible endpoint (L-R6-A05, local fake); hidden inside claude.ai, where the host model has no image output. |
| 145 | Search & shortcuts | Search across page titles and content | CL 0.9.2 | Present | L-MISC-16 ✓ (t/legacy/t-misc.js:T("MISC-16")), L-R6-P01 ✓ (t/legacy/t-r6-pages.js:T("R6-P01")), L-R6-P09 ✓ (t/legacy/t-r6-pages.js:T("R6-P09")), L-R7-U03 ✓ (t/legacy/t-r7.js:T("R7-U03")), L-R9-PF01 ✓ (t/legacy/t-r9.js:T("R9-PF01")) |  |
| 146 | Search & shortcuts | Quick open / command palette by keyboard | docs/knowledge | Present | L-MISC-17 ✓ (t/legacy/t-misc.js:T("MISC-17")), L-R6-P09 ✓ (t/legacy/t-r6-pages.js:T("R6-P09")), L-R7-U03 ✓ (t/legacy/t-r7.js:T("R7-U03")) |  |
| 147 | Search & shortcuts | Customisable keyboard shortcuts | src en-US.json settings | Present | L-MISC-18 ✓ (t/legacy/t-misc.js:T("MISC-18")) |  |
| 148 | Search & shortcuts | Editor shortcuts: Ctrl+B/I, Ctrl+E code, Ctrl+Shift+S strike | docs/knowledge | Present | AFA-02 ✓ (t/af-a.js:T("AFA-02")), L-R6-E16 ✓ (t/legacy/t-r6-docs.js:T("R6-E16")) |  |
| 149 | Search & shortcuts | Shortcut help | src en-US.json settings | Present | L-MISC-18 ✓ (t/legacy/t-misc.js:T("MISC-18")) |  |
| 150 | Settings & theming | Light / dark / system theme | src en-US.json settings | Present | L-MISC-20 ✓ (t/legacy/t-misc.js:T("MISC-20")) |  |
| 151 | Settings & theming | Built-in colour themes | src en-US.json settings | Present | L-MISC-20 ✓ (t/legacy/t-misc.js:T("MISC-20")), L-R9-LF01 ✓ (t/legacy/t-r9.js:T("R9-LF01")) |  |
| 152 | Settings & theming | Upload a custom theme | src en-US.json settings | Present | L-MISC-21 ✓ (t/legacy/t-r6-ai.js:T("MISC-21")) |  |
| 153 | Settings & theming | Font family | src en-US.json settings | Present | L-MISC-21 ✓ (t/legacy/t-r6-ai.js:T("MISC-21")) |  |
| 154 | Settings & theming | Font size / UI scale | src en-US.json settings | Present | L-MISC-21 ✓ (t/legacy/t-r6-ai.js:T("MISC-21")) |  |
| 155 | Settings & theming | Date format and time format | src en-US.json settings | Present | L-MISC-22 ✓ (t/legacy/t-misc.js:T("MISC-22")), L-R8-F01 ✓ (t/legacy/t-r8.js:T("R8-F01")) |  |
| 156 | Settings & theming | First day of the week | CL 0.9.8 | Present | L-MISC-22 ✓ (t/legacy/t-misc.js:T("MISC-22")) |  |
| 157 | Settings & theming | Interface languages and RTL layout | src en-US.json settings | Present | AFD-05 ✓ (t/af-d.js:T("AFD-05")), L-MISC-23 ✓ (t/legacy/t-misc.js:T("MISC-23")) |  |
| 158 | Settings & theming | Date, language and week start sync across devices | CL 0.9.8 | Present | L-MISC-24 ✓ (t/legacy/t-misc.js:T("MISC-24")) |  |
| 159 | Settings & theming | Notification settings | CL 0.10.3 | Present | L-MISC-24 ✓ (t/legacy/t-misc.js:T("MISC-24")) |  |
| 160 | Platform | Offline / local-first: works with no network | docs/knowledge | Present | L-MISC-25 ✓ (t/legacy/t-misc.js:T("MISC-25")), L-R6-E23 ✓ (t/legacy/t-r6-docs.js:T("R6-E23")) |  |
| 161 | Platform | Self-hosted server (Docker) | docs/knowledge | Present | L-MISC-26 ✓ (t/legacy/t-misc.js:T("MISC-26")) |  |
| 162 | Platform | Sync across devices | docs/knowledge | Present | L-MISC-26 ✓ (t/legacy/t-misc.js:T("MISC-26")), L-R6-S01 ✓ (t/legacy/t-r6-pages.js:T("R6-S01")), L-R7-S02 ✓ (t/legacy/t-r7.js:T("R7-S02")), L-R7-X04 ✓ (t/legacy/t-r7.js:T("R7-X04")), L-R8-S01 ✓ (t/legacy/t-r8.js:T("R8-S01")), L-R8-S02 ✓ (t/legacy/t-r8.js:T("R8-S02")), L-R9-S03 ✓ (t/legacy/t-r9.js:T("R9-S03")) |  |
| 163 | Platform | Web app (installable) | CL 0.7.9 | Present | L-MISC-27 ✓ (t/legacy/t-misc.js:T("MISC-27")), TDP-01 ✓ (t/td-p.js:T("TDP-01")) |  |
| 164 | Platform | Desktop apps (macOS, Windows, Linux) | docs/knowledge | Partial | TDP-01 ✓ (t/td-p.js:T("TDP-01")), TDP-03 ✓ (t/td-p.js:T("TDP-03")), TDP-04 ✓ (t/td-p.js:T("TDP-04")), TDP-07 ✓ (t/td-p.js:T("TDP-07")) | Re-scored with the PWA: installable desktop window (standalone), file handlers (.md / .ics open into Trellis), app shortcuts, web+trellis links, Float notes in an always-on-top Document PiP window (TDP-01, 03, 04, 07). No native menus, tray or global shortcuts; the Tauri shell (desktop/) cannot run here. |
| 165 | Platform | Mobile apps (iOS, Android) | docs/knowledge | Partial | TDP-01 ✓ (t/td-p.js:T("TDP-01")), TDP-02 ✓ (t/td-p.js:T("TDP-02")), TDP-05 ✓ (t/td-p.js:T("TDP-05")) | Re-scored with the PWA: installable on phones, offline, share target, notification actions (TDP-01, 02, 05). Background Sync does not run a sync round (new bug N3, TDP-06 ✗); iOS has no background sync anyway; the Capacitor shell (mobile/) cannot run here. |
| 166 | Platform | Share to the app; home-screen widgets | CL 0.9.9/0.10.0 | Partial | TDP-01 ✓ (t/td-p.js:T("TDP-01")), TDP-02 ✓ (t/td-p.js:T("TDP-02")) | Share to the app now works with files (POST multipart share target: text, link and 2 files became one Inbox item with attachments, TDP-02). Widgets: Windows 11 widgets (Today, Quick add) with live data (TDP-01); no iOS / Android home-screen widgets. |
| 167 | Platform | Phone-width layout (and dark mode) | docs/knowledge | Present | L-MISC-28 ✓ (t/legacy/t-misc.js:T("MISC-28")), L-R6-L01 ✓ (t/legacy/t-r6-pages.js:T("R6-L01")), L-R7-U07 ✓ (t/legacy/t-r7.js:T("R7-U07")), L-R7-L02 ✓ (t/legacy/t-r7.js:T("R7-L02")), L-R8-U01 ✓ (t/legacy/t-r8.js:T("R8-U01")), L-R8-L02 ✓ (t/legacy/t-r8.js:T("R8-L02")), L-R9-LF01 ✓ (t/legacy/t-r9.js:T("R9-LF01")), L-R9-L03 ✓ (t/legacy/t-r9.js:T("R9-L03")) |  |
| 168 | Documents | Quick Notes: a panel of short free-form notes that are not pages or tasks | src en-US.json quickNote | Present | L-R7-X02 ✓ (t/legacy/t-r7.js:T("R7-X02")) |  |
| 169 | AI | AI chat answers: add a message to a page, regenerate, chats kept in the sidebar | src en-US.json chat | Present | L-R7-X03 ✓ (t/legacy/t-r7.js:T("R7-X03")), L-R8-C01 ✓ (t/legacy/t-r8.js:T("R8-C01")) |  |
| 170 | Documents | Block text alignment: align a paragraph or heading left / centre / right (block menu or toolbar) | src en-US.json document.plugins.optionAction.align | Present | L-R8-A01 ✓ (t/legacy/t-r8.js:T("R8-A01")), L-R9-A01 ✓ (t/legacy/t-r9.js:T("R9-A01")) |  |
| 171 | Databases — views | Grid "Wrap text" per column: long cell text wraps onto several lines or stays on one line, switchable per column | src en-US.json grid.field.wrapCellContent | Present | L-R9-W01 ✓ (t/legacy/t-r9.js:T("R9-W01")) |  |
| 172 | Collaboration | Archive notifications: archive / unarchive a notification, Archived tab, archive all | src en-US.json notificationHub.archive* | Present | L-R9-N01 ✓ (t/legacy/t-r9.js:T("R9-N01")) |  |
| 173 | Databases — views | Duplicate a database view (copy of its layout, filters, sorts and settings) | src en-US.json grid.settings.duplicateView | Present | L-R9-V01 ✓ (t/legacy/t-r9.js:T("R9-V01")) |  |
| 174 | Page tree & sidebar | Duplicate a space with its pages | src en-US.json space.duplicate | Present | L-R9-SP01 ✓ (t/legacy/t-r9.js:T("R9-SP01")) |  |
| 175 | AI | AI chat with an attached file (PDF / text) or other pages as context | docs/knowledge (AI chat “add files”) | Present | AFD-01 ✓ (t/af-d.js:T("AFD-01")) |  |

## Changed vs previous report

9 rows changed status.

| # | Feature | Round 10 | Round 11 | Reason |
|---|---|---|---|---|
| 32 | @ mention a person (notifies them) | Partial | **Present** | Round-10 gap closed: in a shared-space page, @Bo offers the member, the space before @ stays (bug B2 fixed), the mention is a chip, Bo gets a notice for the page body and finds it in Notifications; the author gets none (AFC-01). |
| 128 | Invite members; roles and guests | Partial | **Present** | Guests now exist: a page's Share dialog makes a guest invite for one page (Can view / comment / edit); roles per member can be changed in the members table (AFC-03, AFC-05). |
| 129 | Share a page privately; "Shared with me" | Partial | **Present** | Per-page sharing and "Shared with me" now exist: the guest sees only the shared page, read-only at Can comment, can comment, edits once raised to Can edit; the other page stays hidden (404) (AFC-03). |
| 130 | Publish a page to the web with a custom URL | Partial | **Present** | Custom address added: the page opens at /p/<address>, a taken address is refused, unpublish → 404 (AFC-04). |
| 140 | Choice of model; local AI (Ollama) | Different by design | **Present** | Was Different by design. Any endpoint and model name can be set and is used (AFD-01, L-MISC-14); that is AppFlowy's choice of model / local AI. |
| 164 | Desktop apps (macOS, Windows, Linux) | Native — not testable here | **Partial** | Was Native. The installed web app now covers the desktop app's core (TDP-01/03/04/07). |
| 165 | Mobile apps (iOS, Android) | Native — not testable here | **Partial** | Was Native. The installed web app covers the phone app's core; background sync is broken (TDP-06). |
| 166 | Share to the app; home-screen widgets | Native — not testable here | **Partial** | Was Native. Share target with files works and Windows widgets exist (TDP-01/02); no phone widgets. |
| 175 | AI chat with an attached file (PDF / text) or other pages as context | Partial | **Present** | Round-10 gap closed: a PDF attached to the page's AI chat becomes a context chip and its text is sent to the model with the question (AFD-01, own PDF built in the test). |

## Prioritised gap list

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first.

| Pri | Rows | Gap | Size | Build hint |
|---|---|---|---|---|
| 1 | 165 (PWA) | Background Sync, periodic sync and back-online flush never start a sync round (new bug N3) | S | js/platform/pwa-plus.js:182 reads G.TrellisPlatform but platform.js:18 declares a lexical const: use the lexical binding or put it on window. |
| 2 | 16 | Tab inside a page table cell does not move to the next cell (new bug N1) | S | js/notes/editor.js:195-198 only defers to cell navigation when another handler already prevented the key (js/tasks/rich-notes.js does that for task notes); add the same cell move for page tables. |
| 3 | 32 | A page-mention notice reads "A deleted item" until the page has synced (new bug N2) | S | Send the page title with the notice in plain spaces (collab notify ttl), and say "Not synced yet" instead of "deleted" in js/plane/work-items.js:124. |
| 4 | 164 | Native desktop features (menus, tray, global hotkey) | L | Ship the Tauri shell (desktop/) builds; the PWA cannot offer them. |
| 5 | 165, 166 | Phone home-screen widgets and native background sync | L | WidgetKit / Glance widgets and background fetch in the Capacitor shell (mobile/). |
| 6 | 131 | A task hidden by a newly restricted project stays drawn until the next render on the member's device (observation) | S | Call render() (not only scheduleRender) after hideRecords in js/spaces/spaces.js:301, or drop the rows from the open list. |
| 7 | 144 | AI image generation inside claude.ai | — | Blocked until the host offers image output; the own-endpoint path works. |
| 8 | 61 | In-app page tabs (Different by design) | M | Optional tab strip over the router for users who keep one window. |

## Checklist completeness

No rows added or removed (175 rows, as in round 10). I checked AppFlowy's personal-use areas (documents and blocks, page tree, databases with views / rows / properties, templates, import and export, collaboration, AI, search, settings, platform) against the list; round 11's additions (guests, per-page sharing, publish address, PDF context, PWA wave) map onto existing rows 128-130, 175 and 164-166.

## Round-10 bugs

| Bug | Round 10 | Now | My test |
|---|---|---|---|
| B1 (Medium) "linkify is not defined" when leaving a page editor in a shared space | uncaught error at js/notes/templates-and-daily-ui.js:58 | **Fixed** | AFC-01 (t/af-c.js): typed in a space page, moved focus to a control that does not re-render; no page error (any page error fails the test) |
| B2 (Low) The member mention picker eats the space before "@" | "Ask@Bo Brown" | **Fixed** | AFC-01: body "Ask @Bo Brown …" |

## New bugs

| # | Severity | Bug | Steps | Expected / actual | Where |
|---|---|---|---|---|---|
| N1 | Low | Tab in a page table cell does not move to the next cell | Page → /Table → type in the first cell → Tab. | Expected the caret in the next cell (AppFlowy, and Trellis's own task-notes tables). Nothing moves; the next cell stays empty and the typed text continues in the first (AFA-05). | js/notes/editor.js:195-198 |
| N2 | Low | Page-mention notice says "A deleted item" until the member's device has synced the page | Shared space: Alice mentions @Bo in a new page; Bo opens Notifications before his next space sync. | Expected the page title (or "not synced yet"). The notice carries no title (ttl "") and reads "A deleted item — Alice Archer mentioned you: …"; after a sync it shows "Meeting" (AFC-01 log). | js/plane/work-items.js:124; notice sent without a title by js/spaces/collab.js |
| N3 | Medium | Installed app: Background Sync / periodic sync / back-online flush never run a sync round | PWA over http with the sync server; fire the service worker's sync event. | Expected a sync round; PWAX.ran shows "flush" but runSync() returns null (TDP-06 ✗). | js/platform/pwa-plus.js:182 (window.TrellisPlatform is undefined; platform.js:18 is a lexical const); also pwa-plus.js:95 |

## Round-11 claims checked

| Claim (brief) | Result | Tests |
|---|---|---|
| Wave E: hidden-record leaks | A viewer's edit is put back and never reaches the owner; after Project roles → Restricted, the project and its tasks leave the viewer's device and storage, and the server's data for the viewer's token no longer contains them. Observation: the hidden task stayed drawn in the open list until the next navigation. | AFC-05 |
| Wave E: AI switch-off | Features → AI off: after a reload no js/ai/ file is requested, no AI entry in sidebar, page tools or slash menu, and 0 requests reach the configured provider; on again loads it without a reload. | AFD-02 |
| Wave E: plug-in switch-off | A running sandboxed plug-in stops the moment Features → Plug-ins is unticked; after a reload no plug-in file loads although plug-ins are allowed on the device. | AFD-03 |
| Parallel lazy loading; AI / calendar sync / drawing editor on demand | 30 lazy groups, none loaded at ready; the whiteboard group's 12 files requested together (spread 0 ms); the drawing editor loads when a drawing is inserted; calendar sync stays unloaded. | AFD-04 |
| Translations: every UI string in 29 languages | All 29 locale files have all 8,702 English keys (1 pending exception); German sweep of 10 pages found no common English words; Hebrew is right-to-left. Per language some values equal the English text (e.g. fr 231, nl 241: mostly names and loan words). | AFD-05 |
| Round-10 gaps built (32, 128, 129, 130, 175) | All five now pass. | AFC-01, AFC-03, AFC-04, AFD-01 |
| PWA wave | See rows 163-166 and FULL-TODOIST (TDP-01…07). | TDP-01…07 |

## PWA column (rows scored Native in round 10)

| # | Feature | Round 10 | Round 11 | PWA evidence |
|---|---|---|---|---|
| 164 | Desktop apps | Native | Partial | Installed window, file handlers, shortcuts, protocol links, Document PiP float (TDP-01/03/04/07); no native menus / tray / global keys. |
| 165 | Mobile apps | Native | Partial | Installable, offline, share target, notification actions (TDP-01/02/05); background sync broken (TDP-06). |
| 166 | Share to the app; widgets | Native | Partial | POST share target with files (TDP-02); Windows 11 widgets (TDP-01); no phone widgets. |

## Observations (not scored as bugs)

- Link lookups still ask once ("Look up page titles…?"); after Yes the card fills (L-R7-S03, L-R8-L01).
- PDF export of non-Latin text needs the DejaVu font from jsDelivr (SRI-pinned); without it the print dialog opens with a message (L-R8-P02).
- Space members see a space's records after switching to that workspace; Notifications and Assigned to me work across workspaces.
- Cleanup: after the final run the PWA build and the frozen copy (tree/, 86 MB) were deleted to save disk space; to re-run, recreate tree/ as the brief describes and run `node scripts/build-web.js pwa` in it.
