Zettelkasten: Coverage 97.8% (incl. partial 98.6%), rows 138, Present 135, Partial 2, Missing 0, Different 1, N/A 0, Native 0; new bugs 2

# Full benchmark: Trellis vs Zettelkasten tools (Zettlr, Obsidian as a slip box, The Archive; Luhmann / Ahrens method) — Round 11

- **Tools:** Zettlr, Obsidian used as a Zettelkasten (core app and core plug-ins), The Archive; the method as described by Ahrens. Community plug-ins are not counted.
- **Source basis:** knowledge plus public user-documentation knowledge (no Zettlr code read). Trellis code, its smoke tests and CONTRACT.md only for how to drive features.
- **Date:** 2026-12-03. **Trellis commit:** `e00e7ca3` (branch feat/sync-and-native), frozen copy `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/tree` made with `git archive e00e7ca3` plus `app/vendor` (no .git). The live repo was not touched.
- **Auditor:** A11-G, independent. Every row re-tested; earlier reports and the builders' claims treated as unverified.
- **How the tests ran:** Playwright Chromium (`NODE_PATH=/opt/node22/lib/node_modules`), en-US, 1280×860 (400×860 and dark where a row is about layout), real mouse, keyboard, clipboard and file inputs for the action under test (setup through the app's own functions), the copy's pinned CDN files served from `app/vendor` and every other host blocked, clock pinned except in tests that talk to a server. Any page error fails a test. One browser at a time. Servers are the copy's own Trellis Sync Server (`server/src/server.js`) started per test on 127.0.0.1 with throw-away data folders; the PWA is the copy's `node scripts/build-web.js pwa` output (`dist/web-pwa`) served by a small local http server so the service worker runs.
- **Lazy loading:** no `Lazy.loadAll()`; every lazily loaded screen is opened cold, as a user would.
- **Previous report:** round 10 at `19884b22` (97.8% / 98.5% on 138 rows, 2 bugs). Its test files no longer exist, so this round's suite was written from scratch.
- **Checklist:** the same 138 rows; none added or removed.
- **Runner:** `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/zk/run.js [regex]` (single runner; loads `t-a.js`, `t-b.js`, `t-c.js`, `t-sync.js`) → `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/zk/results.json` (test id → rows, pass/fail, message, file) and `progress.jsonl`. `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/gen11.py zk` maps tests to rows and refuses a Present row without a passing test; `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/rep11.py` writes this report and `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/results-zettelkasten.json`.
- **Tests:** 72 tests (several rows per test where one flow covers them); all pass after harness-only fixes (longer waits, the Review check before Random marks notes as seen, the PWA share check waits for the upload, the colour-groups check picks the new "Query groups" colour mode). Clock 2026-11-17 10:00.


## Score

| Status | Round 10 (previous report) | Round 11 (this audit) |
|---|---|---|
| Present | 134 | **135** |
| Partial | 2 | **2** |
| Missing | 0 | **0** |
| Different by design | 1 | **1** |
| N/A (web) | 0 | **0** |
| Native — not testable here | 1 | **0** |
| **Total rows** | 138 | 138 |
| **Coverage** = Present ÷ (all − N/A − Native) | 134 ÷ 137 = 97.8% | 135 ÷ 138 = **97.8%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | 98.5% | (135 + 0.5 × 2) ÷ 138 = **98.6%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| IDs & naming | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Note types & inbox | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Linking | 21 | 21 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Structure & Folgezettel | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Graph | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Tags | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Search | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Review | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Atomicity | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Literature & sources | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Templates & daily notes | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Editor | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Rename & history | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Storage & portability | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 91% | 95% |
| Keyboard | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Platform | 15 | 13 | 1 | 0 | 1 | 0 | 0 | 87% | 90% |

## Full table

Evidence: test id, ✓ passed / ✗ failed in this audit, (file); the function is the `T('<id>', …)` block of that name in the file. Every Present row has at least one passing test.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test ✓/✗, file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | IDs & naming | A unique timestamp ID (YYYYMMDDHHmm) is made with each note | Archive, Zettlr | **Present** | ZK-001 ✓ (zk/t-a.js) |  |
| 2 | IDs & naming | IDs stay unique when several notes are made in one minute | Archive, Zettlr | **Present** | ZK-001 ✓ (zk/t-a.js) | Next free minute. |
| 3 | IDs & naming | Configurable ID pattern (with seconds) and ID regex | Zettlr | **Present** | ZK-003 ✓ (zk/t-a.js) |  |
| 4 | IDs & naming | File name 'ID Title' | Archive | **Present** | ZK-004 ✓ (zk/t-a.js) | In exports and the live folder. |
| 5 | IDs & naming | Copy the note ID or a ready [[link]] in one step | Archive, Zettlr, Obsidian | **Present** | ZK-005 ✓ (zk/t-a.js) | Checked on the real clipboard. |
| 6 | IDs & naming | Luhmann Folgezettel IDs (1, 1a, 1a1, 1b) | Luhmann | **Present** | ZK-006 ✓ (zk/t-a.js) | The next top-level number follows the highest numeric ID in the box (an imported 123456 makes the next one 123457). |
| 7 | IDs & naming | Renaming a note keeps links by ID working | All | **Present** | ZK-007 ✓ (zk/t-a.js) |  |
| 8 | IDs & naming | Change a note's ID and links follow | Archive, Obsidian | **Present** | ZK-007 ✓ (zk/t-a.js) |  |
| 9 | Note types & inbox | Fleeting / literature / permanent note types | Ahrens | **Present** | ZK-009 ✓ (zk/t-a.js) | Plus structure notes. |
| 10 | Note types & inbox | Capture a fleeting note from anywhere | Ahrens, Obsidian | **Present** | ZK-010 ✓ (zk/t-a.js) | Alt+Shift+Z. |
| 11 | Note types & inbox | Inbox of fleeting notes, oldest first, with age | Ahrens | **Present** | ZK-009 ✓ (zk/t-a.js) |  |
| 12 | Note types & inbox | Process each: literature (with source), permanent, structure, or let go | Ahrens | **Present** | ZK-009 ✓ (zk/t-a.js) |  |
| 13 | Note types & inbox | Skip a note while processing | Ahrens | **Present** | ZK-013 ✓ (zk/t-a.js) |  |
| 14 | Note types & inbox | Structure / hub / MOC notes | Luhmann, Obsidian | **Present** | ZK-014 ✓ (zk/t-a.js) | type: moc imports as structure. |
| 15 | Note types & inbox | Filter the note list by type, with counts | Ahrens | **Present** | ZK-009 ✓ (zk/t-a.js) |  |
| 16 | Note types & inbox | Turn an existing document into a slip-box note | Obsidian | **Present** | ZK-014 ✓ (zk/t-a.js) |  |
| 17 | Note types & inbox | Make a task from a line of a note, linked back | Ahrens | **Present** | ZK-017 ✓ (zk/t-a.js) |  |
| 18 | Linking | [[ID]] links resolve | Archive, Zettlr | **Present** | ZK-007 ✓ (zk/t-a.js) |  |
| 19 | Linking | [[ID Title]] links resolve by ID | Archive, Zettlr | **Present** | ZK-007 ✓ (zk/t-a.js) |  |
| 20 | Linking | [[Title]] wiki links | Obsidian | **Present** | ZK-020 ✓ (zk/t-a.js) |  |
| 21 | Linking | [[target\|alias]] shows the alias | Obsidian | **Present** | ZK-020 ✓ (zk/t-a.js) |  |
| 22 | Linking | Front-matter aliases work as link targets | Obsidian | **Present** | ZK-022 ✓ (zk/t-a.js) |  |
| 23 | Linking | [[ autocompletion while typing | All | **Present** | ZK-023 ✓ (zk/t-a.js) |  |
| 24 | Linking | A 'link a note' picker that inserts [[ID Title]] | Archive, Zettlr | **Present** | ZK-023 ✓ (zk/t-a.js) |  |
| 25 | Linking | Click a link to open the note | All | **Present** | ZK-020 ✓ (zk/t-a.js) |  |
| 26 | Linking | Create a note from an unresolved link | Obsidian, Zettlr | **Present** | ZK-026 ✓ (zk/t-a.js) |  |
| 27 | Linking | Hover preview of a linked note | Obsidian | **Present** | ZK-027 ✓ (zk/t-a.js) |  |
| 28 | Linking | Backlinks panel | All | **Present** | ZK-027 ✓ (zk/t-a.js) |  |
| 29 | Linking | Backlink context line | Obsidian, Archive | **Present** | ZK-027 ✓ (zk/t-a.js) |  |
| 30 | Linking | Unlinked mentions with one-click linking (not inside code) | Obsidian | **Present** | ZK-030 ✓ (zk/t-a.js) |  |
| 31 | Linking | Outgoing links list | Obsidian | **Present** | ZK-031 ✓ (zk/t-a.js) |  |
| 32 | Linking | Links to a heading | Obsidian, Zettlr | **Present** | ZK-032 ✓ (zk/t-a.js) |  |
| 33 | Linking | Links to a block (^id) | Obsidian | **Present** | ZK-032 ✓ (zk/t-a.js) |  |
| 34 | Linking | Embed another note (![[Note]]), live | Obsidian | **Present** | ZK-034 ✓ (zk/t-a.js) |  |
| 35 | Linking | Unresolved links look different | Obsidian | **Present** | ZK-020 ✓ (zk/t-a.js) |  |
| 36 | Linking | Find orphan notes | Obsidian, Ahrens | **Present** | ZK-036 ✓ (zk/t-a.js) |  |
| 37 | Linking | Find notes without outgoing links | Ahrens | **Present** | ZK-031 ✓ (zk/t-a.js) |  |
| 38 | Linking | [[…]] and #… inside code are not links or tags | All | **Present** | ZK-030 ✓ (zk/t-a.js) |  |
| 39 | Structure & Folgezettel | New note after this (continue a sequence) | Luhmann | **Present** | ZK-006 ✓ (zk/t-a.js) |  |
| 40 | Structure & Folgezettel | New branch from this | Luhmann | **Present** | ZK-006 ✓ (zk/t-a.js) |  |
| 41 | Structure & Folgezettel | Insertion rule: branch when the next ID is taken | Luhmann | **Present** | ZK-006 ✓ (zk/t-a.js) |  |
| 42 | Structure & Folgezettel | Sequence tree in natural order | Luhmann | **Present** | ZK-006 ✓ (zk/t-a.js) |  |
| 43 | Structure & Folgezettel | Up / next / branches on a note | Luhmann | **Present** | ZK-006 ✓ (zk/t-a.js) |  |
| 44 | Structure & Folgezettel | Sequences with timestamp IDs | Archive practice | **Present** | ZK-044 ✓ (zk/t-a.js) |  |
| 45 | Structure & Folgezettel | Keyword register pointing to entry notes | Luhmann | **Present** | ZK-045 ✓ (zk/t-a.js) |  |
| 46 | Graph | Global graph | Obsidian, Zettlr | **Present** | ZK-046 ✓ (zk/t-b.js) | Wheel zoom, drag to pan, Fit, click a node to open it. New bug 2 (Low): at 1280×860 the canvas (height min(70vh, 640px)) starts about 335 px down, so after Fit the lower nodes sit below the window until the page is scrolled. |
| 47 | Graph | Local graph with depth 1–5 | Obsidian | **Present** | ZK-046 ✓ (zk/t-b.js) |  |
| 48 | Graph | Click a node to open the note | Obsidian, Zettlr | **Present** | ZK-046 ✓ (zk/t-b.js) |  |
| 49 | Graph | Filter by note type and tag | Obsidian | **Present** | ZK-049 ✓ (zk/t-b.js) |  |
| 50 | Graph | Colour groups by type or tag | Obsidian | **Present** | ZK-049 ✓ (zk/t-b.js) | Colour by type or tag, and since round 11 query-defined colour groups (Colour: Query groups → tag:bio colours only matching notes; ZK-049). |
| 51 | Graph | Zoom, pan, fit | Obsidian | **Present** | ZK-046 ✓ (zk/t-b.js) |  |
| 52 | Graph | Text filter and orphans toggle | Obsidian | **Present** | ZK-049 ✓ (zk/t-b.js) |  |
| 53 | Graph | Display settings and dragging nodes | Obsidian | **Present** | ZK-053 ✓ (zk/t-b.js) |  |
| 54 | Graph | Usable with 1,500 notes | Obsidian | **Present** | ZK-054 ✓ (zk/t-b.js) |  |
| 55 | Graph | Hovering a node names it | Obsidian | **Present** | ZK-053 ✓ (zk/t-b.js) | Hover state checked; the label itself is drawn on the canvas. |
| 56 | Tags | #tags in the body are indexed | All | **Present** | ZK-056 ✓ (zk/t-b.js) |  |
| 57 | Tags | Nested tags with counts on the parent | Obsidian, Zettlr | **Present** | ZK-056 ✓ (zk/t-b.js) |  |
| 58 | Tags | Tags from front matter | Obsidian, Zettlr | **Present** | ZK-056 ✓ (zk/t-b.js) |  |
| 59 | Tags | Tag pane filters notes on click | Obsidian, Zettlr | **Present** | ZK-056 ✓ (zk/t-b.js) |  |
| 60 | Tags | Tag autocompletion while typing # | All | **Present** | ZK-060 ✓ (zk/t-b.js) |  |
| 61 | Tags | Search '#tag' | Obsidian, Archive | **Present** | ZK-056 ✓ (zk/t-b.js) |  |
| 62 | Search | Full-text search over title, body and ID (slip box only) | All | **Present** | ZK-062 ✓ (zk/t-b.js) |  |
| 63 | Search | Live results as you type | Archive | **Present** | ZK-062 ✓ (zk/t-b.js) |  |
| 64 | Search | Snippets with the match highlighted | Obsidian, Zettlr | **Present** | ZK-062 ✓ (zk/t-b.js) |  |
| 65 | Search | Exact phrase | All | **Present** | ZK-062 ✓ (zk/t-b.js) |  |
| 66 | Search | OR and -exclude | Obsidian, Archive | **Present** | ZK-062 ✓ (zk/t-b.js) | Round-10 bug 2 fixed: "zebra -stripes" keeps the note whose raw text links [[<ID>]] to "Zebra stripes" (ZK-062). |
| 67 | Search | Regular expressions | Obsidian | **Present** | ZK-062 ✓ (zk/t-b.js) |  |
| 68 | Search | Saved searches | Archive, Obsidian | **Present** | ZK-068 ✓ (zk/t-b.js) |  |
| 69 | Search | App-wide search / palette finds notes | Obsidian | **Present** | ZK-062 ✓ (zk/t-b.js) |  |
| 70 | Search | Create a note titled with the search text (Omnibar) | Archive | **Present** | ZK-070 ✓ (zk/t-b.js) |  |
| 71 | Search | Find and replace inside a note | Obsidian, Zettlr | **Present** | ZK-071 ✓ (zk/t-b.js) |  |
| 72 | Search | Sort the note list (modified, created, ID, title) | Archive | **Present** | ZK-072 ✓ (zk/t-b.js) |  |
| 73 | Review | Random note | Obsidian | **Present** | ZK-073 ✓ (zk/t-b.js) |  |
| 74 | Review | Notes not revisited for a long time | Luhmann practice | **Present** | ZK-073 ✓ (zk/t-b.js) |  |
| 75 | Review | Bookmarks / starred notes | Obsidian | **Present** | ZK-075 ✓ (zk/t-b.js) |  |
| 76 | Atomicity | Live word count | Zettlr, Obsidian | **Present** | ZK-076 ✓ (zk/t-b.js) |  |
| 77 | Atomicity | Soft word limit with a warning | Practice | **Present** | ZK-076 ✓ (zk/t-b.js) |  |
| 78 | Atomicity | Character count | Zettlr, Obsidian | **Present** | ZK-076 ✓ (zk/t-b.js) | Editor footer 'N words · M characters'. |
| 79 | Atomicity | Split a selection into a new note, leaving a link | Obsidian | **Present** | ZK-079 ✓ (zk/t-b.js) |  |
| 80 | Atomicity | Merge notes; links redirected | Obsidian | **Present** | ZK-079 ✓ (zk/t-b.js) |  |
| 81 | Atomicity | Extract a heading section in one click | Obsidian | **Present** | ZK-081 ✓ (zk/t-b.js) |  |
| 82 | Atomicity | Writing statistics | Zettlr | **Present** | ZK-082 ✓ (zk/t-b.js) |  |
| 83 | Literature & sources | Literature notes with source fields | Ahrens | **Present** | ZK-083 ✓ (zk/t-b.js) |  |
| 84 | Literature & sources | Citation keys with autocomplete | Zettlr | **Present** | ZK-084 ✓ (zk/t-b.js) |  |
| 85 | Literature & sources | Import BibTeX / CSL JSON | Zettlr | **Present** | ZK-084 ✓ (zk/t-b.js) |  |
| 86 | Literature & sources | Rendered citations and bibliography on export (CSL) | Zettlr | **Present** | ZK-086 ✓ (zk/t-b.js) | Four built-in styles, .csl files load. CSL locale files and year-suffix disambiguation are now in the code (citation-styles.js:23, csl.js:64) but were not exercised by this audit's tests. |
| 87 | Literature & sources | Find literature notes by author or source | Ahrens | **Present** | ZK-083 ✓ (zk/t-b.js) |  |
| 88 | Templates & daily notes | Note templates | Obsidian, Zettlr | **Present** | ZK-088 ✓ (zk/t-b.js) |  |
| 89 | Templates & daily notes | Template variables | Obsidian, Zettlr | **Present** | ZK-088 ✓ (zk/t-b.js) |  |
| 90 | Templates & daily notes | Daily notes | Obsidian | **Present** | ZK-090 ✓ (zk/t-b.js) |  |
| 91 | Editor | Markdown with live preview | Obsidian, Zettlr | **Present** | ZK-091 ✓ (zk/t-c.js) |  |
| 92 | Editor | Source mode toggle | Obsidian, Zettlr | **Present** | ZK-091 ✓ (zk/t-c.js) |  |
| 93 | Editor | Footnotes | Zettlr, Obsidian | **Present** | ZK-091 ✓ (zk/t-c.js) |  |
| 94 | Editor | Outline / table of contents | Obsidian, Zettlr | **Present** | ZK-091 ✓ (zk/t-c.js) |  |
| 95 | Editor | Distraction-free / typewriter mode | Zettlr, Archive | **Present** | ZK-095 ✓ (zk/t-c.js) |  |
| 96 | Editor | Images in notes | All | **Present** | ZK-096 ✓ (zk/t-c.js) |  |
| 97 | Editor | LaTeX math | Zettlr, Obsidian | **Present** | ZK-096 ✓ (zk/t-c.js) | Offline MathML. |
| 98 | Editor | Undo / redo | All | **Present** | ZK-098 ✓ (zk/t-c.js) |  |
| 99 | Rename & history | Renaming rewrites [[Title]] links | Obsidian | **Present** | ZK-099 ✓ (zk/t-c.js) |  |
| 100 | Rename & history | Trash, restore, and links come back | All | **Present** | ZK-099 ✓ (zk/t-c.js) |  |
| 101 | Rename & history | Per-note version history | Obsidian | **Present** | ZK-081 ✓ (zk/t-b.js) |  |
| 102 | Storage & portability | Notes are plain Markdown files in a folder you own | All | Partial | ZK-102 ✓ (zk/t-c.js) | Live folder mirror (File System Access API: Chromium / Edge and the desktop app only; tested with a stand-in directory handle). The notes still live in browser storage; no folder in Firefox / Safari. |
| 103 | Storage & portability | Export the box as 'ID Title.md' with front matter | All | **Present** | ZK-004 ✓ (zk/t-a.js) |  |
| 104 | Storage & portability | Import an Obsidian vault | Obsidian | **Present** | ZK-104 ✓ (zk/t-c.js) |  |
| 105 | Storage & portability | Import a The Archive folder | Archive | **Present** | ZK-104 ✓ (zk/t-c.js) |  |
| 106 | Storage & portability | Import a Zettlr folder (ID in the body) | Zettlr | **Present** | ZK-104 ✓ (zk/t-c.js) |  |
| 107 | Storage & portability | Import a zipped vault | All | **Present** | ZK-104 ✓ (zk/t-c.js) |  |
| 108 | Storage & portability | Export → import keeps IDs, types, tags, links | All | **Present** | ZK-104 ✓ (zk/t-c.js) |  |
| 109 | Storage & portability | Obsidian attachments (> 2 MB too) | Obsidian | **Present** | ZK-109 ✓ (zk/t-c.js) |  |
| 110 | Storage & portability | Export one note (Markdown, PDF) | All | **Present** | ZK-110 ✓ (zk/t-c.js) |  |
| 111 | Storage & portability | Compile a hub into one manuscript | Zettlr, Ahrens | **Present** | ZK-111 ✓ (zk/t-c.js) |  |
| 112 | Storage & portability | Backups include notes and restore them | All | **Present** | ZK-112 ✓ (zk/t-c.js) |  |
| 113 | Keyboard | Shortcut for a new note | All | **Present** | ZK-010 ✓ (zk/t-a.js) |  |
| 114 | Keyboard | Shortcuts for random note, graph, inbox | Obsidian | **Present** | ZK-073 ✓ (zk/t-b.js) |  |
| 115 | Keyboard | Rebind shortcuts | Obsidian | **Present** | ZK-115 ✓ (zk/t-c.js) |  |
| 116 | Keyboard | Command palette with slip-box commands | Obsidian | **Present** | ZK-115 ✓ (zk/t-c.js) |  |
| 117 | Keyboard | Quick switcher | Obsidian, Archive | **Present** | ZK-115 ✓ (zk/t-c.js) |  |
| 118 | Keyboard | Back / forward through visited notes | Obsidian, Archive | **Present** | ZK-115 ✓ (zk/t-c.js) |  |
| 119 | Platform | Sync between devices | Obsidian Sync | **Present** | SYNC-ZK-119 ✓ (zk/t-sync.js) | Two browser devices through a real sync server. |
| 120 | Platform | Several vaults / workspaces | Obsidian, Zettlr | **Present** | ZK-120 ✓ (zk/t-c.js) |  |
| 121 | Platform | Usable at 400 px | Obsidian mobile | **Present** | ZK-121d ✓ (t-c.js), ZK-121l ✓ (t-c.js) |  |
| 122 | Platform | Native mobile app | Obsidian mobile | Partial | PWA-R11 ✓ (zk/t-sync.js) | Re-scored from Native with the PWA build over http (PWA-R11): installable standalone app, service worker with offline start and slip-box notes, share target that takes files (a shared image becomes an Inbox item with the file attached), file handlers, shortcuts, note_taking entry. No store app (the Capacitor mobile/ wrapper is native and not runnable here), no iOS share target for PWAs, widgets only on Windows. |
| 123 | Platform | Light and dark themes | All | **Present** | ZK-121d ✓ (t-c.js), ZK-121l ✓ (t-c.js) |  |
| 124 | Platform | Custom themes and CSS snippets | Obsidian | **Present** | ZK-124 ✓ (zk/t-c.js) |  |
| 125 | Platform | Right-to-left text and UI | All | **Present** | ZK-125 ✓ (zk/t-c.js) |  |
| 126 | Platform | Canvas of note cards | Obsidian | **Present** | ZK-126 ✓ (zk/t-c.js) |  |
| 127 | Platform | Notes side by side or in tabs | Obsidian | Different by design | ZK-127 ✓ (zk/t-c.js) | Each note has its own address: browser tabs / windows instead of in-app panes. |
| 128 | Platform | Typed note properties | Obsidian | **Present** | ZK-128 ✓ (zk/t-c.js) |  |
| 129 | Platform | Export to DOCX / HTML / PDF | Zettlr | **Present** | ZK-110 ✓ (zk/t-c.js) |  |
| 130 | Platform | Works offline / local-first | All | **Present** | PWA-R11 ✓ (zk/t-sync.js) | Offline start with slip-box notes through the PWA service worker (PWA-R11) and file:// use (all tests run offline). |
| 131 | Search | Embedded live query block | Obsidian | **Present** | ZK-131 ✓ (zk/t-c.js) |  |
| 132 | Atomicity | Per-note word goal | Zettlr | **Present** | ZK-076 ✓ (zk/t-b.js) | Word goal per note with progress in the head. New bug 1 (Low): the goal box has step=50, so a goal such as 20 or 120 is refused by the browser's form check ("nearest valid values are 0 and 50"); only multiples of 50 save. |
| 133 | Platform | Bases: table / card views by property | Obsidian | **Present** | ZK-128 ✓ (zk/t-c.js) |  |
| 134 | Platform | Obsidian / Zettlr layout: outline, local graph, backlinks on the right | Obsidian, Zettlr | **Present** | ZK-134 ✓ (zk/t-c.js) |  |
| 135 | Platform | The Archive layout: Omnibar search-or-create | Archive | **Present** | ZK-070 ✓ (zk/t-b.js) |  |
| 136 | Editor | Mermaid diagrams in notes (added) | Obsidian, Zettlr | **Present** | ZK-136 ✓ (zk/t-c.js) | Fixed since round 10 (bug 1): Mermaid is vendored (app/vendor/mermaid.min.js, also in the PWA build); a ```mermaid block draws an SVG with every outside host blocked (ZK-136). |
| 137 | Editor | Markdown tables rendered and edited in place (added) | Zettlr, Obsidian | **Present** | ZK-137 ✓ (zk/t-c.js) |  |
| 138 | Editor | Spell checking while writing (added) | Zettlr, Obsidian | **Present** | ZK-138 ✓ (zk/t-c.js) | The browser's spell checker. |

## Changed vs previous report (round 10)

| # | Row | Round 10 | Round 11 | Why (test) |
|---|---|---|---|---|
| 122 | Native mobile app | Native — not testable here | **Partial** | Re-scored from Native with the PWA build over http (PWA-R11): installable standalone app, service worker with offline start and slip-box notes, share target that takes files (a shared image becomes an Inbox item with the file attached), file handlers, shortcuts, note_taking entry. No store app (the Capacitor mobile/ wrapper is native and not runnable here), no iOS share target for PWAs, widgets only on Windows. |
| 136 | Mermaid diagrams in notes (added) | Partial | **Present** | Fixed since round 10 (bug 1): Mermaid is vendored (app/vendor/mermaid.min.js, also in the PWA build); a ```mermaid block draws an SVG with every outside host blocked (ZK-136). |

Notes rewritten without a status change: 46 (new Low bug: Fit leaves nodes below the window at 1280×860), 50 (query-defined colour groups now built and tested), 66 (bug 2 fixed), 86 (CSL locales / disambiguation present in code, not tested), 132 (new Low bug: goal box only takes multiples of 50). Nothing went down. The denominator grew from 137 to 138 because row 122 is scored against the PWA build.


## Round-10 bugs

| # | Round-10 bug | Severity then | Round 11 | Test |
|---|---|---|---|---|
| 1 | Mermaid fetched from a CDN, so offline the block stays code | Low | **Fixed** | ZK-136 (t-c.js): a ```mermaid block draws an SVG with every outside host blocked (app/vendor/mermaid.min.js) |
| 2 | `zebra -stripes` also excluded the note linking to "Zebra stripes" (matched the resolved link title) | Low | **Fixed** | ZK-062 (t-b.js): the search keeps the linking note ("Camouflage") |
| — | Shared task code: completing a repeating task keeps the old planned date (High, named in round 10) | High | **Fixed** | R11-REPEAT (anytype/t-r11.js): next instance due 11-24, planned 11-23 |
| — | Shared page editor: "linkify is not defined" on leaving the editor | Medium | **Fixed** | R11-BUG1 (anytype/t-r11.js) |

## New bugs (round 11)

| # | Severity | Bug | Steps | Expected | Actual | Where | Rows |
|---|---|---|---|---|---|---|---|
| 1 | Low | Word goal only accepts multiples of 50 | Open a slip-box note → Word goal → type 20 → Save | Goal 20 saved, head shows "/ 20 words" | The browser blocks the form: "Please enter a valid value. The two nearest valid values are 0 and 50." Nothing is saved (ZK-076) | js/notes/zettel-note-tools.js:174, `<input type="number" … step="50">` (use step="1" or "any") | 132 |
| 2 | Low | After Fit, part of the graph is below the window on a 1280×860 screen | Slip box → Graph → Fit (ZK-046) | The whole graph visible without scrolling | The canvas starts about 335 px down and is min(70vh, 640px) tall, so the lowest nodes are off screen until the page is scrolled | js/notes/zettel.js:1173 (`.zk-canvas` height) | 46 |

## PWA re-scoring (rows that were Native)

The PWA build (`node scripts/build-web.js pwa` → `dist/web-pwa`, served over http://127.0.0.1) passes PWA-R11 (`zk/t-sync.js`): installable manifest (standalone, window-controls-overlay, icons), POST share target with files, file handlers, launch handler, 7 shortcuts, `note_taking`, 2 widgets; the service worker controls the page; after going offline the app reloads with its slip-box notes and the slip box works; a real multipart share-sheet POST with an image makes an Inbox item with the file attached.

| # | Row | Round 10 | Round 11 | Why |
|---|---|---|---|---|
| 122 | Native mobile app | Native | Partial | Home-screen install, offline slip box, share target with files, shortcuts, Web Push. No store app (Capacitor wrapper is native code, not runnable here), no iOS share target for PWAs, widgets only on Windows. |

Row 130 (works offline / local-first) stays Present and now also has PWA-R11 as evidence. Row 127 (notes side by side or in tabs) stays Different by design: each note has an address, and the installed app opens more windows rather than in-app panes.


## Prioritised gap list (round 11)

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first; build hints from public docs and general product knowledge only.

| Pri | Gap (rows) | Size | Build hint |
|---|---|---|---|
| 1 | Notes as files in every browser (102) | L | Keep the File System Access mirror; add an OPFS-backed folder with zip sync for Firefox / Safari, and a desktop-app mode where the folder is the primary store. |
| 2 | Native mobile app (122) | L | Ship the Capacitor build to the stores; the PWA now covers offline use and sharing files on Android. |
| 3 | Word goal box accepts any number (132; new bug 1) | S | Use step="1" (or "any") on the goal input. |
| 4 | Graph fits the window (46; new bug 2) | S | Size the canvas to the space left below its toolbar (e.g. calc(100vh − top)) or scroll it into view on Fit. |
| 5 | Panes or tabs inside the app (127) | M | Optional side-by-side note panes in the standalone window, keeping one URL per note. |

## Files

- Report: `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/FULL-ZETTELKASTEN.md`; row results `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/results-zettelkasten.json` (written as results-zk.json and copied).
- Tests: `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/zk/t-a.js`, `t-b.js`, `t-c.js`, `t-sync.js`; harness `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/zk/lib.js`; runner `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/zk/run.js`; raw results `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/zk/results.json`, `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/zk/progress.jsonl`, log `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/zk/run.log`.
- Builders: `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/gen11.py`, `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/rep11.py`, `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench11/a11-g/overrides-zk.json`.

- Clean-up: the frozen copy `tree/` and its PWA build were deleted after the runs (brief). To re-run, recreate `tree/` with `git -C /home/user/trellis archive e00e7ca3 | tar -x -C tree`, copy `app/vendor`, link `node_modules`, `ln -s ../tree anytype/trellis`, and build the PWA with `node scripts/build-web.js pwa`.
