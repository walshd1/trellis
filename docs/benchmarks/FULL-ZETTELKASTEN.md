# Full benchmark: Trellis vs Zettelkasten tools (The Archive, Zettlr, Obsidian as a Zettelkasten, Luhmann / Ahrens method)

- **Tools:** The Archive (macOS), Zettlr, and Obsidian used as a Zettelkasten. For Obsidian this means the core app plus the usual Zettelkasten conventions: unique-note IDs, backlinks, the graph, unlinked mentions, Note composer, Page preview, Random note, Daily notes, Templates, Canvas and File recovery. Community plug-ins are not counted. The method itself is Luhmann's slip box as described in Ahrens, *How to Take Smart Notes*.
- **Source basis:** knowledge-based, plus Trellis code. The tools' doc sites (docs.zettlr.com, help.obsidian.md) could not be reached from this sandbox because DNS is blocked. Reference behaviour is written from product knowledge in the auditor's own words. The Trellis side was read from `app/CONTRACT.md` ("Zettelkasten") and `js/zettel.js`, `js/appflowy-pages.js`, `js/wave9-pages.js` and `js/appflowy-editor.js`.
- **Date:** 2026-11-17 · **Trellis commit:** `f8b0fa1` (feat/sync-and-native, "Wave 10 complete").
  - Tested from a frozen `git archive f8b0fa1` copy in `fullbench/zettel/trellis-copy/`. Nothing in /home/user/trellis was touched.
- **Method:**
  - The auditor wrote every test (80 tests, ids `ZB-*`, in `t-1-ids.js` … `t-5-port.js`). The builders' `test/zettel.smoke.js` was not used as evidence.
  - Tests run in Playwright with Chromium, locale en-US, at 1280×860. Layout tests also run at 400×860 in light and dark, and in Hebrew (RTL).
  - Every http(s) request is blocked (the CDN included), so the app runs on its offline fallbacks. The only exception is the sync test, which starts a real Trellis Sync server process from the copy on 127.0.0.1 and syncs two browser profiles.
  - Tests use a real mouse and keyboard where a user would: the [[ picker, toolbar buttons, the inbox, graph clicks and drags, shortcuts, the palette, and file inputs for import, zip and image.
  - Any page error fails a test.
- **Runner:** `cd fullbench/zettel && NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` writes `results.json` (test id → pass/fail + message). The tables are built from it by `gen.py`, which asserts that every Present row's tests passed.
  - **Result:** 80/80 tests pass. On a non-Present row, a passing test confirms the gap. For example, ZB-HB passes because the check is "the heading link does not resolve".
- **Checklist:** 130 rows, all new; there was no previous Zettelkasten report. The Tool column names the reference tool. "All" means all three tools plus the method.
  - Zettelkasten mode must be switched on in Settings → General (test ZB-MODE). The other tests switch it on through `ZK.setCfg`.

## Score

| Status | Rows |
|---|---|
| Present | 81 |
| Partial | 19 |
| Missing | 28 |
| Different by design | 1 |
| N/A (web) | 0 |
| Native — not testable here | 1 |
| **Total rows** | **130** |
| **Coverage** = Present ÷ (all − N/A − Native) | 81 ÷ 129 = **62.8%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (81 + 0.5 × 19) ÷ 129 = **70.2%** |


## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| IDs & naming | 8 | 5 | 2 | 1 | 0 | 0 | 0 | 62% | 75% |
| Note types & inbox | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Linking | 21 | 12 | 4 | 5 | 0 | 0 | 0 | 57% | 67% |
| Structure & Folgezettel | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 86% | 93% |
| Graph | 10 | 8 | 0 | 2 | 0 | 0 | 0 | 80% | 80% |
| Tags | 6 | 4 | 1 | 1 | 0 | 0 | 0 | 67% | 75% |
| Search | 11 | 4 | 2 | 5 | 0 | 0 | 0 | 36% | 45% |
| Review | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Atomicity | 7 | 5 | 1 | 1 | 0 | 0 | 0 | 71% | 79% |
| Literature & sources | 5 | 2 | 0 | 3 | 0 | 0 | 0 | 40% | 40% |
| Templates & daily notes | 3 | 0 | 0 | 3 | 0 | 0 | 0 | 0% | 0% |
| Editor | 8 | 5 | 1 | 2 | 0 | 0 | 0 | 62% | 69% |
| Rename & history | 3 | 1 | 0 | 2 | 0 | 0 | 0 | 33% | 33% |
| Storage & portability | 11 | 5 | 4 | 2 | 0 | 0 | 0 | 45% | 64% |
| Keyboard | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Platform | 12 | 6 | 3 | 1 | 1 | 0 | 1 | 55% | 68% |

## Full table

✓ = the test passed, ✗ = it failed. Every test passed. On a non-Present row, the passing test confirms the gap.

| # | Group | Feature (reference behaviour) | Tool | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | IDs & naming | Unique timestamp ID (YYYYMMDDHHmm) generated when a note is made | Archive, Zettlr | **Present** | ZB-ID1 ✓ (t-1-ids.js) |  |
| 2 | IDs & naming | IDs stay unique when several notes are made in the same minute | Archive, Zettlr | **Present** | ZB-ID1 ✓ (t-1-ids.js) | Next free minute, like The Archive. |
| 3 | IDs & naming | Configurable ID format (pattern incl. seconds; custom ID regex) | Zettlr | **Partial** | ZB-ID3 ✓ (t-1-ids.js) | Two fixed styles only (timestamp to the minute, Folgezettel). Zettlr lets you set the ID pattern (e.g. %Y%M%D%h%m%s) and the regex used to find IDs. |
| 4 | IDs & naming | File / note name "ID Title" | Archive | **Present** | ZB-ID4 ✓ (t-1-ids.js) | Applies to the exported .md files; inside the app the ID is a separate field. |
| 5 | IDs & naming | One-step copy of the note ID or a ready [[link]] to the clipboard | Archive, Zettlr, Obsidian | **Partial** | ZB-ID5 ✓ (t-1-ids.js) | The ID is shown and selectable, and its tooltip shows the link syntax. There is no copy-ID or copy-link command. |
| 6 | IDs & naming | Luhmann alphanumeric Folgezettel IDs (1, 1a, 1a1, 1b) | Luhmann | **Present** | ZB-ID3 ✓ (t-1-ids.js) |  |
| 7 | IDs & naming | Renaming a note does not break links to it by ID | All | **Present** | ZB-REN ✓ (t-1-ids.js), ZK-12 | [[ID]], [[ID Title]] and [[page:…]] links survive a rename. [[Title]] links are now rewritten too (row 99). |
| 8 | IDs & naming | Change a note's ID or file name and have links follow | Archive, Obsidian | **Missing** | ZB-ID8 ✓ (t-1-ids.js) | The ID cannot be edited anywhere in the UI. |
| 9 | Note types & inbox | Fleeting / literature / permanent note types | Ahrens | **Present** | ZB-TYP ✓ (t-1-ids.js), ZB-INB ✓ (t-1-ids.js) | There is also a fourth type, structure. |
| 10 | Note types & inbox | Capture a fleeting note quickly from anywhere | Ahrens, Obsidian | **Present** | ZB-CAP ✓ (t-1-ids.js) | Alt+Shift+Z from any view. |
| 11 | Note types & inbox | Inbox of unprocessed fleeting notes, oldest first, with their age | Ahrens | **Present** | ZB-INB ✓ (t-1-ids.js) |  |
| 12 | Note types & inbox | Process each one into a literature note (with source), a permanent or structure note, or let it go | Ahrens | **Present** | ZB-INB ✓ (t-1-ids.js) | "Let go" asks for confirmation and moves the note to the Trash with undo. |
| 13 | Note types & inbox | Skip a note while processing | Ahrens | **Present** | ZB-INB ✓ (t-1-ids.js) |  |
| 14 | Note types & inbox | Structure / hub / MOC notes | Luhmann, Obsidian (MOC) | **Present** | ZB-TYP ✓ (t-1-ids.js), ZB-OBS ✓ (t-5-port.js) | A "type: moc" note in an Obsidian import becomes a Structure note. |
| 15 | Note types & inbox | Filter the note list by type, with counts | Trellis framing of Ahrens | **Present** | ZB-TYP ✓ (t-1-ids.js) |  |
| 16 | Note types & inbox | Turn an existing document into a slip-box note | Obsidian (any file) | **Present** | ZB-ADD ✓ (t-1-ids.js) |  |
| 17 | Note types & inbox | Keep project work apart: make a task from a line of a note, linked back to it | Ahrens | **Present** | ZB-TASK ✓ (t-1-ids.js) | The task goes to the GTD Inbox, and the note lists its open tasks. |
| 18 | Linking | [[ID]] links resolve | Archive, Zettlr | **Present** | ZB-LNK ✓ (t-2-links.js) |  |
| 19 | Linking | [[ID Title]] links resolve by ID | Archive, Zettlr | **Present** | ZB-LNK ✓ (t-2-links.js), ZB-REN ✓ (t-1-ids.js) |  |
| 20 | Linking | [[Title]] wiki links by note title | Obsidian | **Present** | ZB-LNK ✓ (t-2-links.js) |  |
| 21 | Linking | [[target\|alias]] shows the alias text | Obsidian | **Present (fixed)** | ZB-ALI (t-2-links.js), ZK-13 | Fixed after f8b0fa1: the chip shows the alias (its tooltip keeps the ID and title); plain links still show the title. |
| 22 | Linking | Note aliases (front-matter "aliases") usable as link targets | Obsidian | **Present (fixed)** | ZB-ALS (t-2-links.js), ZK-13, W11N-08 | Fixed after f8b0fa1: `aliases` / `alias` front matter is kept as `zk.aliases`, [[Alias]] resolves (case-insensitive, after IDs and titles) on import and when typed later, and export writes `aliases:` back. Wave 11: the note panel has an alias editor (Enter adds, × removes; link characters are dropped, duplicates refused) and the [[ picker finds notes by alias. |
| 23 | Linking | Link autocompletion while typing [[ (search by title or ID; keyboard pick) | All | **Present (fixed)** | ZB-AC ✓ (t-2-links.js), W11N-03, AFP-06 | Wave 11: typing [[ opens an inline list at the caret (no modal). It fuzzy-matches titles, note IDs and aliases; arrows + Enter pick, Esc closes, Tab completes to "Title#" for headings. Notes are inserted as [[ID Title]] in Zettelkasten mode (pages as rename-safe [[page:id\|Title]]). The last item, "Create note “…”", makes a slip-box note in Zettelkasten mode (a sub-page otherwise). |
| 24 | Linking | Link-a-note picker that inserts [[ID Title]] at the caret | Archive, Zettlr | **Present** | ZB-LN2 ✓ (t-2-links.js) | "Link a note" toolbar button (searches by ID or title). |
| 25 | Linking | Click a link to open the note | All | **Present** | ZB-LNK ✓ (t-2-links.js) |  |
| 26 | Linking | Create a new note from an unresolved link | Obsidian, Zettlr | **Present (fixed)** | ZB-UNR ✓ (t-2-links.js), W11N-04 | Wave 11: an unresolved [[Title]] is a chip; a click creates the note with that title (a slip-box note in Zettelkasten mode, a sub-page otherwise) and opens it. The link text is unchanged and resolves from then on. |
| 27 | Linking | Hover preview of a linked note | Obsidian (Page preview) | **Present** | ZB-HOV ✓ (t-2-links.js) |  |
| 28 | Linking | Backlinks panel | All | **Present** | ZB-BL ✓ (t-2-links.js) |  |
| 29 | Linking | Backlink context: the line around each link | Obsidian, Archive | **Present (fixed)** | W11S-10 (test/wave11-search.smoke.js); was ZB-BL ✓ (t-2-links.js) | Fixed: the context drops list, quote and task markers ("- ", "> 1. [ ] ") and keeps "#" on tags, for backlinks and unlinked mentions; a [[Title with spaces]] link shows its title instead of its last words. |
| 30 | Linking | Unlinked mentions, with one-click linking | Obsidian | **Present** | ZB-UM ✓ (t-2-links.js) | Text inside code is left alone. |
| 31 | Linking | Outgoing links list for the open note | Obsidian (Outgoing links) | **Partial** | ZB-BL ✓ (t-2-links.js) | Only counts ("1 out · 0 in") in the list. The note panel has no outgoing-links list, and unresolved targets are not shown. |
| 32 | Linking | Links to a heading ([[Note#Heading]]) | Obsidian, Zettlr | **Present (fixed)** | ZB-HB ✓ (t-2-links.js), W11N-05, W11N-07 | Wave 11: [[Note#Heading]] (also [[ID Title#Heading]], [[#Heading]] on the same page) opens the note, scrolls to the heading and highlights it. After # the [[ picker lists the target's headings. Obsidian import keeps the #heading part, and heading links count as backlinks. |
| 33 | Linking | Links to a block ([[Note#^id]]) | Obsidian | **Present (fixed)** | ZB-HB ✓ (t-2-links.js), W11N-05 | Wave 11: [[Note#^id]] scrolls to and highlights the block. After #^ the picker lists the target's blocks; picking one without an id gives it a ^id first. |
| 34 | Linking | Embed / transclude another note (![[Note]]) | Obsidian | **Present (fixed)** | ZB-EMB ✓ (t-2-links.js), W11N-06 | Wave 11: ![[Note]], ![[Note#Heading]] (the section with its sub-headings) and ![[Note#^id]] alone on a line render the content live and read-only with "Open source" (which jumps to the heading / block). Embeds follow source edits, a missing target offers to create it, and cycles (A → B → A, a note embedding itself) and nesting deeper than 4 are guarded. An embed inside a sentence is a link chip. |
| 35 | Linking | Unresolved links look different from working ones | Obsidian | **Present (fixed)** | ZB-UNR ✓ (t-2-links.js), W11N-04 | Wave 11: unresolved links are muted, italic chips with a dotted underline and a "+" (resolved note links stay accent-coloured with a dashed underline), on notes and on ordinary pages. |
| 36 | Linking | Find orphan notes | Obsidian, Ahrens | **Present** | ZB-ORP ✓ (t-2-links.js) | Shown as a notice on the note and listed under Review → Orphan notes. |
| 37 | Linking | Find notes without outgoing links | Ahrens | **Present** | ZB-ORP ✓ (t-2-links.js) |  |
| 38 | Linking | [[…]] and #… inside code are not links or tags | All | **Present** | ZB-CODE ✓ (t-2-links.js) |  |
| 39 | Structure & Folgezettel | "New note after this": continue a sequence | Luhmann | **Present** | ZB-FZ ✓ (t-3-struct.js) |  |
| 40 | Structure & Folgezettel | "New branch from this": branch off a note | Luhmann | **Present** | ZB-FZ ✓ (t-3-struct.js) |  |
| 41 | Structure & Folgezettel | Insertion rule: when the next ID is taken, branch instead | Luhmann | **Present** | ZB-FZ ✓ (t-3-struct.js) |  |
| 42 | Structure & Folgezettel | Sequence tree in natural Folgezettel order | Luhmann | **Present** | ZB-FZ ✓ (t-3-struct.js) | 1, 1a, 1a1, 1b, 2, 10 |
| 43 | Structure & Folgezettel | On a note: up / previous / next / branches | Luhmann | **Present** | ZB-FZ ✓ (t-3-struct.js) |  |
| 44 | Structure & Folgezettel | Sequences also with timestamp IDs | Archive practice | **Present** | ZB-FZT ✓ (t-3-struct.js) | Uses the up/rel origin. |
| 45 | Structure & Folgezettel | Keyword register (index) pointing to entry notes | Luhmann | **Partial** | ZB-REG ✓ (t-3-struct.js) | Tags lead to notes and a Structure note can hold a hand-made register. There is no dedicated register view mapping a keyword to a few entry IDs. |
| 46 | Graph | Global graph of notes and links | Obsidian, Zettlr | **Present** | ZB-GR ✓ (t-3-struct.js) | Canvas with a text summary for screen readers. |
| 47 | Graph | Local graph of the open note with depth | Obsidian | **Present** | ZB-LG ✓ (t-3-struct.js) | Depth 1–2 only (Obsidian allows 1–5). |
| 48 | Graph | Click a node to open the note | Obsidian, Zettlr | **Present** | ZB-GR ✓ (t-3-struct.js) |  |
| 49 | Graph | Filter the graph by note type and tag | Obsidian (filters) | **Present** | ZB-GF ✓ (t-3-struct.js) |  |
| 50 | Graph | Colour groups (by type or tag) | Obsidian (groups) | **Present** | ZB-GR ✓ (t-3-struct.js) | Colours by type or by first tag. Groups cannot be defined by a query. |
| 51 | Graph | Zoom, pan and fit, also with the keyboard | Obsidian | **Present** | ZB-GR ✓ (t-3-struct.js) |  |
| 52 | Graph | Graph text search filter and an orphans toggle | Obsidian | **Missing** | ZB-GX ✓ (t-3-struct.js) |  |
| 53 | Graph | Graph display settings (forces, node size, link thickness, arrows) and dragging nodes | Obsidian | **Missing** | ZB-GX ✓ (t-3-struct.js) | Dragging pans the view; nodes cannot be moved. |
| 54 | Graph | Graph stays usable with large boxes (1,500 notes) | Obsidian | **Present** | ZB-GP ✓ (t-3-struct.js) | 1,500 nodes laid out in about 1.4 s (Barnes–Hut). |
| 55 | Graph | Hovering a node names it | Obsidian | **Present (fixed)** | W11S-11 (test/wave11-search.smoke.js); was ZB-GR ✓ (t-3-struct.js) | Fixed: labels are placed most-important first (hovered, centre, most linked) and a label that would overlap one already drawn is skipped; long titles end in "…" and stay inside the canvas; the hovered note shows its full title (label and tooltip). |
| 56 | Tags | #tags in the body are indexed | All | **Present** | ZB-TAG ✓ (t-3-struct.js), ZB-CODE ✓ (t-2-links.js) |  |
| 57 | Tags | Nested tags (#a/b) with counts on the parent | Obsidian, Zettlr | **Present** | ZB-TAG ✓ (t-3-struct.js) |  |
| 58 | Tags | Tags from front matter | Obsidian, Zettlr | **Present** | ZB-TAG ✓ (t-3-struct.js), ZB-OBS ✓ (t-5-port.js) |  |
| 59 | Tags | Tag pane that filters notes on click | Obsidian, Zettlr | **Present** | ZB-TAG ✓ (t-3-struct.js) |  |
| 60 | Tags | Tag autocompletion while typing # | Obsidian, Zettlr, Archive | **Missing** | ZB-TAC ✓ (t-3-struct.js) |  |
| 61 | Tags | Search for a tag by typing "#tag" in search | Obsidian, Archive | **Present (fixed)** | W11S-02, W11S-03 (test/wave11-search.smoke.js); was ZB-TAG ✓ (t-3-struct.js) | Fixed: "#reading" (and tag:reading) finds notes tagged #reading and #reading/… in the slip box, the app-wide search and the palette. |
| 62 | Search | Full-text search over title, body and ID | All | **Present** | ZB-SR ✓ (t-3-struct.js) |  |
| 63 | Search | Live results as you type | Archive (Omnibar) | **Present** | ZB-SR ✓ (t-3-struct.js) |  |
| 64 | Search | Results show a snippet around the match | Obsidian, Zettlr | **Present (fixed)** | W11S-02, W11S-03, W11S-04 (test/wave11-search.smoke.js); was ZB-SN ✓ (t-3-struct.js) | Fixed: slip-box results, the app-wide search and the Ctrl+K palette show a snippet around the first match with every match highlighted. |
| 65 | Search | Exact phrase search ("…") | All | **Present (fixed)** | W11S-01, W11S-02 (test/wave11-search.smoke.js); was ZB-SR ✓ (t-3-struct.js) | Fixed: "…" is an exact-phrase search (slip box, app-wide search, palette, saved searches). |
| 66 | Search | Boolean operators (OR, -exclude) | Obsidian, Archive | **Present (fixed)** | W11S-01, W11S-02, W11S-03 (test/wave11-search.smoke.js); was ZB-SR ✓ (t-3-struct.js) | Fixed: -word, -"phrase", NOT, OR and ( … ) grouping, plus field filters tag:, type:, title:, in:notes / in:zk / in:tasks, created: / modified: ranges and id:. Task filter syntaxes (Mindwtr, Vikunja, cf.) are unchanged; the syntax help says where each applies. |
| 67 | Search | Regular-expression search | Obsidian | **Present (fixed)** | W11S-01, W11S-02 (test/wave11-search.smoke.js); was ZB-SR ✓ (t-3-struct.js) | Fixed: /regex/ (case-insensitive) in every search box; patterns with nested repeats or back-references are refused, and a 250 ms budget stops a slow search with a notice. |
| 68 | Search | Saved searches | Archive, Obsidian (bookmarked searches) | **Present (fixed)** | W11S-05 (test/wave11-search.smoke.js); was ZB-SAV ✓ (t-3-struct.js) | Fixed: Save search on the search page and in the slip box; saved searches have their own page (editable query, notes and tasks), can be pinned to a sidebar group, appear in the palette and as slip-box chips, and sync (settings.w11sSaved, merged per item). |
| 69 | Search | App-wide search / palette finds notes | Obsidian | **Present** | ZB-PAL ✓ (t-3-struct.js), ZB-SN ✓ (t-3-struct.js) |  |
| 70 | Search | Create a note titled with the search text when nothing matches | Archive (Omnibar) | **Missing** | ZB-OMNI ✓ (t-3-struct.js) |  |
| 71 | Search | Find and replace inside a note | Obsidian, Zettlr | **Present** | ZB-FR ✓ (t-4-write.js) |  |
| 72 | Search | Sort the note list (modified, created, ID, title) | Archive | **Partial** | ZB-REV ✓ (t-3-struct.js) | Sorted by last modified only, with no sort control. |
| 73 | Review | Open a random note | Obsidian (core plugin) | **Present** | ZB-REV ✓ (t-3-struct.js) | Button and Alt+Shift+R. |
| 74 | Review | Notes not revisited for a long time | Luhmann practice | **Present** | ZB-REV ✓ (t-3-struct.js) |  |
| 75 | Review | Bookmarks / starred notes | Obsidian | **Present** | ZB-FAV ✓ (t-3-struct.js) | Favourites are shown in the sidebar. |
| 76 | Atomicity | Live word count | Zettlr, Obsidian | **Present** | ZB-WC ✓ (t-4-write.js) |  |
| 77 | Atomicity | Soft word limit with a warning (configurable) | Atomic-note practice | **Present** | ZB-WC ✓ (t-4-write.js) |  |
| 78 | Atomicity | Character count | Zettlr, Obsidian | **Present** | ZB-WC ✓ (t-4-write.js) |  |
| 79 | Atomicity | Split a selection into a new note and leave a link | Obsidian (Note composer) | **Present** | ZB-SPL ✓ (t-4-write.js) |  |
| 80 | Atomicity | Merge one note into another; links redirected | Obsidian (Note composer) | **Present** | ZB-MRG ✓ (t-4-write.js) |  |
| 81 | Atomicity | Extract a heading section into its own note | Obsidian (Note composer) | **Partial** | ZB-EXT ✓ (t-4-write.js) | Works by selecting the section and splitting it; the note is titled after the heading. There is no one-click command per heading. |
| 82 | Atomicity | Writing statistics (words written, totals) | Zettlr | **Missing** | ZB-STAT ✓ (t-4-write.js) |  |
| 83 | Literature & sources | Literature notes with source fields (author, title, year, URL, page) | Ahrens | **Present** | ZB-LIT ✓ (t-4-write.js), ZB-INB ✓ (t-1-ids.js) |  |
| 84 | Literature & sources | Citation keys (@key) with autocomplete from a library | Zettlr | **Present (fixed)** | W11S-07 (test/wave11-search.smoke.js); was ZB-CITE ✓ (t-4-write.js) | Fixed: typing [@ or @ in a note offers keys from the bibliography (by key, author, title or year; ↑ ↓ Enter/Tab). Citations render as "(Author Year)" chips with hover details and keep their Pandoc Markdown. |
| 85 | Literature & sources | Import a BibTeX / CSL JSON library | Zettlr | **Present (fixed)** | W11S-06 (test/wave11-search.smoke.js); was ZB-CITE ✓ (t-4-write.js) | Fixed: Bibliography page and Settings → Citations import a .bib (BibTeX / biblatex / Zotero Better BibTeX) or CSL JSON file or pasted text; the slip-box import and ZK.importFiles take them too. The library is a synced setting (settings.w11sBib, merged per key). New literature note fills the source fields from an entry (W11S-09). |
| 86 | Literature & sources | Rendered citations and bibliography on export (citeproc) | Zettlr | **Present (fixed)** | W11S-08 (test/wave11-search.smoke.js); was ZB-CITE ✓ (t-4-write.js) | Fixed without a CSL engine: Chicago author-date and APA-like styles. Each note lists its References; Insert into note writes a References section; Export with citations renders the citations as text and appends the bibliography; the slip-box zip export appends References and keeps [@key]. Other CSL styles are not available. |
| 87 | Literature & sources | Find literature notes by author or source | Ahrens | **Present** | ZB-LIT ✓ (t-4-write.js) |  |
| 88 | Templates & daily notes | Note templates | Obsidian, Zettlr (snippets) | **Present (fixed)** | ZB-TPL ✓ (t-4-write.js), W11N-01 | Wave 11: templates are pages under a "Templates" page (they sync and follow workspaces like pages); starter templates for each note type, a daily note and a meeting. New page / new note from a template (palette and modal), the editor's /Template inserts one at the caret, and each note type (fleeting, literature, permanent, structure) can have a default template that new slip-box notes start from (Settings → Templates and daily notes, or the template page itself). |
| 89 | Templates & daily notes | Template variables ({{date}}, {{title}}) | Obsidian, Zettlr | **Present (fixed)** | ZB-TPL ✓ (t-4-write.js), W11N-01, W11N-U02 | Wave 11: {{date}}, {{time}}, {{title}}, {{id}}, {{date:FORMAT}} / {{time:FORMAT}} (Moment-style tokens: YYYY MM DD dddd MMMM HH mm ww …) and {{cursor}}, which puts the caret there when the note opens (after the title is named, Enter jumps to it). |
| 90 | Templates & daily notes | Daily notes | Obsidian (core plugin) | **Present (fixed)** | ZB-DAY ✓ (t-4-write.js), W11N-02 | Wave 11: "Today's note" (palette, Alt+Shift+J, Pages sidebar button) opens or creates the day's note under "Daily notes" from the daily template; the title format is configurable. Each daily note has previous / next day, a month calendar picker that marks days with notes, and lists that day's planned or due tasks and the tasks completed that day (the GTD tie-in). A day without a note still shows its tasks and a "Create the note" button. |
| 91 | Editor | Markdown editing with live preview | Obsidian, Zettlr | **Present** | ZB-ED ✓ (t-4-write.js) |  |
| 92 | Editor | Source mode (raw Markdown) toggle | Obsidian, Zettlr | **Missing** | ZB-SRC ✓ (t-4-write.js) |  |
| 93 | Editor | Footnotes | Zettlr, Obsidian | **Missing** | ZB-SRC ✓ (t-4-write.js) | The text is kept, but [^1] is not rendered. |
| 94 | Editor | Outline / table of contents | Obsidian, Zettlr | **Present** | ZB-ED ✓ (t-4-write.js) |  |
| 95 | Editor | Distraction-free / typewriter mode | Zettlr, Archive | **Partial** | ZB-FOC ✓ (t-4-write.js) | Ctrl+\ hides the sidebar. There is no typewriter scrolling or full-screen editor. |
| 96 | Editor | Images and attachments in notes | All | **Present** | ZB-IMG ✓ (t-4-write.js) |  |
| 97 | Editor | LaTeX math | Zettlr, Obsidian | **Present** | ZB-ED ✓ (t-4-write.js) | Built-in MathML when the CDN is blocked. |
| 98 | Editor | Undo / redo | All | **Present** | ZB-ED ✓ (t-4-write.js) |  |
| 99 | Rename & history | Renaming a note rewrites [[Title]] links to it | Obsidian | **Present (fixed)** | ZB-REN (t-1-ids.js), ZK-12 | Fixed after f8b0fa1: when the title field is left (blur, Enter, leaving the page), [[Old]], [[Old\|alias]] and [[Old#heading]] in every page become the new title, outside code; [[ID]] links are untouched. A toast counts the links and Undo restores title and links. A new title with \| [ ] # becomes [[ID Title]]. While another note still has the old title, links are left alone. Embeds ![[Old]], ![[Old#heading]] and ![[Old#^id]] follow too (W11N-07). |
| 100 | Rename & history | Delete to Trash, restore, and links come back | All | **Present** | ZB-DEL ✓ (t-4-write.js) |  |
| 101 | Rename & history | Per-note version history / file recovery | Obsidian (File recovery) | **Missing** | ZB-HIST ✓ (t-4-write.js) | Only whole-app backups and snapshots exist. |
| 102 | Storage & portability | Notes are plain-text Markdown files in a folder you own | All | **Partial** | ZB-STO ✓ (t-5-port.js), ZB-EXP ✓ (t-5-port.js) | Notes live in browser storage (local-first, works offline). Markdown exists only as an export/import, with no live folder of .md files. |
| 103 | Storage & portability | Export the whole box as "ID Title.md" files with YAML front matter | Archive, Zettlr, Obsidian | **Present** | ZB-EXP ✓ (t-5-port.js) |  |
| 104 | Storage & portability | Import an Obsidian vault (front-matter and nested tags, [[Title]], [[file\|alias]], [text](file.md)) | Obsidian | **Present** | ZB-OBS ✓ (t-5-port.js), ZK-13, ZK-16 | Since wave 11 the #heading part of [[file#heading]] and ![[file#heading]] is kept (W11N-07). Aliases (row 22) and attachments (row 109) are imported since the round-8 fixes. |
| 105 | Storage & portability | Import a The Archive folder ("ID Title.md/.txt", [[ID]]) | Archive | **Present** | ZB-ARC ✓ (t-5-port.js) |  |
| 106 | Storage & portability | Import a Zettlr folder (ID written in the file body) | Zettlr | **Present (fixed)** | ZB-ZTL (t-5-port.js), ZK-14 | Fixed after f8b0fa1: with no front-matter or file-name ID, the first match of Zettlr's default ID regex `(\d{14})` in the body (e.g. a line `20231105143012` or `@ID:…`), outside links and code, becomes the note ID, so [[ID]] links resolve. A custom Zettlr ID pattern is not read (row 3). |
| 107 | Storage & portability | Import a zipped vault | All | **Present** | ZB-ZIP ✓ (t-5-port.js) |  |
| 108 | Storage & portability | Export → import round trip keeps IDs, types, tags, sources and links | All | **Present (fixed)** | ZB-RT (t-5-port.js), ZK-15 | Fixed after f8b0fa1: `branch-of` / `follows` are read back (branch / sequence), and point at the renumbered ID when an import has to give the origin a new one. Aliases round-trip too. |
| 109 | Storage & portability | Obsidian attachment embeds (![[image.png]]) come across | Obsidian | **Present (fixed)** | ZK-16 | Fixed after f8b0fa1: from a vault ZIP, a folder or chosen files, ![[file.png]] (anywhere in the vault, \|width ignored), ![alt](relative/path.png) and [[file.pdf]] become image blocks, PDF/audio/video/file blocks or links with the file stored in the note (data: URL, as the editor stores an uploaded file). Files over 2 MB stay as text and the import toast says how many. |
| 110 | Storage & portability | Export a single note (Markdown, PDF) | All | **Present** | ZB-ONE ✓ (t-5-port.js) | The single-note Markdown has no slip-box front matter (id, type). |
| 111 | Storage & portability | Compile a sequence or hub into one manuscript | Zettlr (projects), Ahrens | **Missing** | ZB-CMP ✓ (t-5-port.js) |  |
| 112 | Storage & portability | Backups include notes and restore them | All | **Present (fixed)** | ZB-BAK (t-5-port.js), RP-04, RP-05, RP-06 (test/restore-pages.smoke.js) | Fixed after f8b0fa1: Merge merges pages and notes per id (newer `updatedAt` wins, missing ones are added, a page purged here after the backup stays purged) and Undo restore takes it back (bug 1). Bug 2 was not reproducible in the app: Replace on the same device does undo a note edit and a purge, also with the note open and after a reload (RP-05 passes at f8b0fa1 too). ZB-BAK2's confirm step clicks the first button matching /Restore/i, which on the result screen is **Undo restore**, so the test undid its own restore. |
| 113 | Keyboard | Shortcut for a new note | All | **Present** | ZB-CAP ✓ (t-1-ids.js) |  |
| 114 | Keyboard | Shortcuts for random note, graph and inbox | Obsidian | **Present** | ZB-KEY ✓ (t-5-port.js), ZB-REV ✓ (t-3-struct.js) |  |
| 115 | Keyboard | Rebind shortcuts | Obsidian | **Present** | ZB-RBD ✓ (t-5-port.js) |  |
| 116 | Keyboard | Command palette with the slip-box commands | Obsidian | **Present** | ZB-KEY ✓ (t-5-port.js) |  |
| 117 | Keyboard | Quick switcher: open a note by title | Obsidian, Archive | **Present** | ZB-PAL ✓ (t-3-struct.js) | Ctrl+K and Ctrl+O. |
| 118 | Keyboard | Back / forward through visited notes | Obsidian, Archive | **Present** | ZB-NAV ✓ (t-5-port.js) |  |
| 119 | Platform | Sync between devices | Obsidian Sync, iCloud | **Present** | ZB-SYNC ✓ (t-5-port.js) | Tested with a real Trellis Sync server and two profiles. |
| 120 | Platform | Several vaults / workspaces | Obsidian, Zettlr | **Present** | ZB-WS ✓ (t-5-port.js) |  |
| 121 | Platform | Usable on a phone-size screen (400 px) | Obsidian mobile | **Present** | ZB-L400l ✓ (t-5-port.js), ZB-L400d ✓ (t-5-port.js) |  |
| 122 | Platform | Native mobile app | Obsidian mobile | **Native — not testable here** | ZB-MISC ✓ (t-5-port.js) | Capacitor wrapper in mobile/. |
| 123 | Platform | Light and dark themes | All | **Present** | ZB-L400l ✓ (t-5-port.js), ZB-L400d ✓ (t-5-port.js) |  |
| 124 | Platform | Custom themes and CSS snippets | Obsidian | **Partial** | ZB-THM ✓ (t-5-port.js) | Theme files cover colour tokens, palette, accent and font. Arbitrary CSS is not supported. |
| 125 | Platform | Right-to-left text and UI | All | **Present** | ZB-RTL ✓ (t-5-port.js) |  |
| 126 | Platform | Canvas: a spatial board of note cards | Obsidian (Canvas) | **Missing** | ZB-MISC ✓ (t-5-port.js) |  |
| 127 | Platform | Open notes side by side or in tabs | Obsidian | **Different by design** | ZB-TAB ✓ (t-5-port.js) | Each note has its own address, so browser tabs and windows take the place of in-app panes. |
| 128 | Platform | Arbitrary note properties (typed front matter) | Obsidian (Properties) | **Partial** | ZB-MISC ✓ (t-5-port.js) | Only id, title, type, tags and source are kept. Other front-matter keys are dropped on import. |
| 129 | Platform | Export to DOCX / HTML / PDF (Pandoc) | Zettlr | **Partial** | ZB-ONE ✓ (t-5-port.js) | PDF and Markdown only. |
| 130 | Platform | Works offline / local-first | All | **Present** | ZB-STO ✓ (t-5-port.js) |  |

## Changed vs previous report

This is the first Zettelkasten audit, so there is no previous report and no status has changed. Checklist notes:
- **Not counted:** community plug-ins such as Dataview, Tag Wrangler, Folgezettel, Zotero Integration, Readwise and Spaced Repetition. Obsidian Publish (a paid hosted service) is also left out.
- **Counted as core:** Note composer, Page preview, Outgoing links, Canvas, File recovery, Templates and Daily notes are Obsidian core plug-ins, so they are counted.

## Prioritised gap list

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. The # column uses the row numbers of the table above.

| Pri | Rows | Gap | Size |
|---|---|---|---|
| P1 | 112 | **Bug 1:** a Merge restore of a backup brings back no notes. See Bugs. | S |
| P1 | 112 | **Bug 2:** a Replace restore on the same device keeps newer local note text and does not bring back purged notes. This was reported for pages in the AppFlowy round 3 and is still present at f8b0fa1. | S |
| P1 | 99 | Rewrite [[Title]] and [[Title\|alias]] links when a note is renamed, or store them by ID. Today they silently stop resolving. | M |
| P1 | 23, 26, 35 | [[ autocomplete. Needed: an inline list rather than a modal, arrow+Enter picking, search by ID as well as title, and the [[ID Title]] form. Also show unresolved links in their own style and let a click create the note. "New page" in the picker should make a slip-box note. | M |
| P1 | 65–68, 61, 64, 70, 72 | Search: phrase, -exclude, OR and /regex/ queries; saved searches; the "#tag" form; snippets in the slip-box list; Enter creates a note from the query; a sort control. | M |
| P2 | 32–34 | Heading links, block links and ![[ ]] transclusion of a note, heading or block. | L |
| P2 | 88–90 | Note templates with variables and daily notes. | M |
| P2 | 84–86 | Citations: BibTeX / CSL JSON import, @key autocomplete, and rendered citations plus bibliography on export. | L |
| P2 | 22, 21 | Front-matter aliases as link targets; show the alias text in chips. | S |
| P2 | 106, 108, 109 | Import: find IDs written in the body (Zettlr); read back `branch-of` / `follows`; import attachment files and rewrite ![[file]]. | S–M |
| P2 | 60 | Tag autocompletion while typing #. | S |
| P2 | 8, 5 | Edit a note ID with links updated; a copy-ID / copy-link command. | S |
| P3 | 101 | Per-note version history. | M |
| P3 | 52, 53 | Graph: text-search filter, orphans toggle, force and size settings, draggable nodes, depth above 2. | M |
| P3 | 92, 93, 95 | Source-mode toggle, footnotes, typewriter / full-screen mode. | M |
| P3 | 111, 129 | Compile a sequence or hub into one manuscript; DOCX / HTML export. | M |
| P3 | 128, 31, 45 | Custom front-matter properties; an outgoing-links list in the note panel; a keyword-register view. | M |
| P3 | 82, 81 | Writing statistics; an "Extract this heading" command. | S |
| P3 | 124, 126 | CSS snippets; Canvas board. | L |
| — | 102 | Live folder of .md files (vault on disk). Not possible in a claude.ai artifact. It could be done in desktop / PWA builds with the File System Access API. | L |

## Bugs found

**Page errors:** none in 80 tests. That includes the sync profiles, the second-profile import and restore tests, and the second tab.

**Data loss and integrity:**
1. **Merge restore of a backup drops every note (data loss).** *Fixed (RP-04, RP-06).*
   - Steps: `W9D.buildZip()` in profile A makes a backup ZIP whose `backup.json` carries the notes as `settings.pages`. In a fresh profile B, restore it and choose **Merge**.
   - Result: 0 notes, and still 0 after a reload. **Replace** in the same fresh profile brings all 4 notes back with IDs, types and links.
   - The restore screen counts only tasks, projects and areas, and never mentions pages or notes (ZB-BAK). Size S. **Fixed in wave 11:** the restore screen also counts pages and slip-box notes (W11X-S11, app/test/wave11-sec.smoke.js).
2. **Replace restore does not undo note edits or purges on the same device.** *Round-8 fix pass: not reproducible; see row 112 (harness clicked "Undo restore").*
   - Steps: back up, edit a note, purge another note, then Replace-restore the backup.
   - Result: the edited text stays and the purged note stays gone. A backup therefore cannot recover a slip-box mistake (ZB-BAK2). This is the AppFlowy round-3 bug 1, still present. Size S.
3. **Renaming a note silently breaks [[Title]] links to it.** *Fixed (ZK-12).*
   - Hand-written or Obsidian-imported [[Title]] links are not rewritten, and the backlink disappears without warning (ZB-REN).
   - [[ID]] links and links inserted through the picker are safe. Size M.
4. **Export → import loses the Folgezettel structure of timestamp-ID notes.** *Fixed (ZK-15).*
   - `branch-of:` / `follows:` are written to the front matter but ignored on import (ZB-RT). Luhmann-style IDs carry the structure themselves and are fine. Size S.
5. **Zettlr folders lose links.** *Fixed (ZK-14).* An ID written only in the file body (Zettlr's default) is not detected. The note gets a new ID and every [[ID]] link to it breaks (ZB-ZTL). Size S.

**Behaviour bugs:**
6. In the [[ picker, ArrowDown+Enter does not pick a result; only a mouse click does. "New page “…”" creates a plain page, not a slip-box note (ZB-AC). *Fixed (W11N-03): an inline list where arrows + Enter pick, and "Create note" makes a slip-box note.*
7. A search for "#reading" returns nothing, although "reading" finds the tagged notes (ZB-TAG).
8. `[[target|alias]]` chips show the target title, not the alias (ZB-ALI). *Fixed (ZK-13).*

**Cosmetic:**
9. Backlink and unlinked-mention context shows raw list markers ("- …") and drops "#" from tags (ZB-BL, screenshot `zk-400-light.png`).
10. At 400 px the graph labels of nearby nodes overlap, and long labels are cut at the canvas edge (`zk-400-graph-dark.png`).

**Layout at 400 px, light and dark (ZB-L400l, ZB-L400d):** no horizontal scroll on any slip-box screen or on a note page (Notes, Inbox, Graph, Sequences, Review, Tags). The note toolbar collapses to icons and fits (right edge at 376 of 400 px).
- Light: body `rgb(243,245,241)`, text `rgb(23,32,27)`.
- Dark: body `rgb(17,22,19)`, text `rgb(228,233,229)`. The ID chip in dark is `rgb(151,163,156)` on `rgb(33,40,35)`.
- Screenshots: `zk-400-light.png`, `zk-400-dark.png`, `zk-400-graph-*.png`.

**RTL (ZB-RTL):** the Hebrew UI sets `dir=rtl`, the sidebar moves to the right and the note types are translated (חולפת / ספרותית / קבועה / מבנית). Hebrew titles, links and the tag `#למידה` are indexed. There is no horizontal overflow on Notes, Inbox, Tags or the note pages (`zk-rtl.png`).
