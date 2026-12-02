Zettelkasten: Coverage 97.8% (incl. partial 98.5%), rows 138, Present 134, Partial 2, Missing 0, Different 1, N/A 0, Native 1; bugs 2

# Full benchmark: Trellis vs Zettelkasten tools (Zettlr, Obsidian as a slip box, The Archive; Luhmann / Ahrens method) — round 10

- **Tools:** Zettlr, Obsidian used as a Zettelkasten (core app and core plug-ins), The Archive; the method as described by Ahrens. Community plug-ins are not counted.
- **Source basis:** knowledge-based plus public user documentation knowledge (Zettlr is GPL: no Zettlr source was opened). Trellis code and CONTRACT.md for how to drive the features.
- **Date:** 2026-12-01. **Trellis commit:** `19884b22` (frozen copy `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/taskwarrior-zettel/trellis`).
- **Previous report:** docs/benchmarks/FULL-ZETTELKASTEN.md, round 9 (b99e899): 77.6% / 83.2% on 135 rows, followed by builder edits ("Present (fixed)", wave 12) and the "Built since round 9" list (rows 3, 45, 81, 82, 95, 101, 102, 111, 124, 126, 128, 129, 133). All treated as claims.
- **How the tests ran:** `zk-browser.js` (Playwright Chromium on file://, en-US, 1280×860, clock pinned to 2026-11-17 10:00, every outside request blocked; phone width 400×860 in light and dark; Arabic for right-to-left), real keyboard / mouse / clipboard / file inputs for pickers, autocompletion, imports, exports, graph, palette and shortcuts. `sync-pwa-test.js` for sync between two browser devices through a real sync server process, and the PWA build over http://localhost. A page error fails every check of its section (none occurred). `gen.py` enforces that each Present row cites a passing test. Runner: `./run-all.sh`.
- **Checklist:** the 135 rows of round 9 plus 3 added rows (136 Mermaid diagrams, 137 Markdown tables, 138 spell check). No rows removed.
- **Lazy loading:** the slip-box extras load on first use. Every test uses normal first use (navigate, then wait for the module), not `Lazy.loadAll`.

## Score

| Status | Count |
|---|---|
| Present | 134 |
| Partial | 2 |
| Missing | 0 |
| Different by design | 1 |
| N/A (web) | 0 |
| Native — not testable here | 1 |
| **Total rows** | **138** |
| **Coverage** = Present ÷ (all − N/A − Native) | 134 ÷ 137 = **97.8%** |
| **Coverage incl. partial** | (134 + 0.5 × 2) ÷ 137 = **98.5%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial |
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
| Editor | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 91% | 95% |
| Rename & history | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Storage & portability | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 91% | 95% |
| Keyboard | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Platform | 15 | 13 | 0 | 0 | 1 | 0 | 1 | 93% | 93% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test ✓/✗) | Gap note |
|---|---|---|---|---|---|---|
| 1 | IDs & naming | A unique timestamp ID (YYYYMMDDHHmm) is made with each note | Archive, Zettlr | **Present** | ZK-001 ✓ |  |
| 2 | IDs & naming | IDs stay unique when several notes are made in one minute | Archive, Zettlr | **Present** | ZK-002 ✓ | Next free minute. |
| 3 | IDs & naming | Configurable ID pattern (with seconds) and ID regex | Zettlr | **Present** | ZK-003 ✓ |  |
| 4 | IDs & naming | File name 'ID Title' | Archive | **Present** | ZK-004 ✓ | In exports and the live folder. |
| 5 | IDs & naming | Copy the note ID or a ready [[link]] in one step | Archive, Zettlr, Obsidian | **Present** | ZK-005 ✓ | Checked on the real clipboard. |
| 6 | IDs & naming | Luhmann Folgezettel IDs (1, 1a, 1a1, 1b) | Luhmann | **Present** | ZK-006 ✓ | The next top-level number follows the highest numeric ID in the box (an imported 123456 makes the next one 123457). |
| 7 | IDs & naming | Renaming a note keeps links by ID working | All | **Present** | ZK-007 ✓ |  |
| 8 | IDs & naming | Change a note's ID and links follow | Archive, Obsidian | **Present** | ZK-008 ✓ |  |
| 9 | Note types & inbox | Fleeting / literature / permanent note types | Ahrens | **Present** | ZK-009 ✓, ZK-012 ✓ | Plus structure notes. |
| 10 | Note types & inbox | Capture a fleeting note from anywhere | Ahrens, Obsidian | **Present** | ZK-010 ✓ | Alt+Shift+Z. |
| 11 | Note types & inbox | Inbox of fleeting notes, oldest first, with age | Ahrens | **Present** | ZK-011 ✓ |  |
| 12 | Note types & inbox | Process each: literature (with source), permanent, structure, or let go | Ahrens | **Present** | ZK-012 ✓ |  |
| 13 | Note types & inbox | Skip a note while processing | Ahrens | **Present** | ZK-013 ✓ |  |
| 14 | Note types & inbox | Structure / hub / MOC notes | Luhmann, Obsidian | **Present** | ZK-014 ✓, ZK-104 ✓ | type: moc imports as structure. |
| 15 | Note types & inbox | Filter the note list by type, with counts | Ahrens | **Present** | ZK-015 ✓ |  |
| 16 | Note types & inbox | Turn an existing document into a slip-box note | Obsidian | **Present** | ZK-016 ✓ |  |
| 17 | Note types & inbox | Make a task from a line of a note, linked back | Ahrens | **Present** | ZK-017 ✓ |  |
| 18 | Linking | [[ID]] links resolve | Archive, Zettlr | **Present** | ZK-018 ✓ |  |
| 19 | Linking | [[ID Title]] links resolve by ID | Archive, Zettlr | **Present** | ZK-019 ✓ |  |
| 20 | Linking | [[Title]] wiki links | Obsidian | **Present** | ZK-020 ✓ |  |
| 21 | Linking | [[target|alias]] shows the alias | Obsidian | **Present** | ZK-021 ✓ |  |
| 22 | Linking | Front-matter aliases work as link targets | Obsidian | **Present** | ZK-022 ✓, ZK-022b ✓, ZK-022c ✓ |  |
| 23 | Linking | [[ autocompletion while typing | All | **Present** | ZK-023 ✓ |  |
| 24 | Linking | A 'link a note' picker that inserts [[ID Title]] | Archive, Zettlr | **Present** | ZK-024 ✓, ZK-023 ✓ |  |
| 25 | Linking | Click a link to open the note | All | **Present** | ZK-025 ✓ |  |
| 26 | Linking | Create a note from an unresolved link | Obsidian, Zettlr | **Present** | ZK-026 ✓ |  |
| 27 | Linking | Hover preview of a linked note | Obsidian | **Present** | ZK-027 ✓ |  |
| 28 | Linking | Backlinks panel | All | **Present** | ZK-028 ✓ |  |
| 29 | Linking | Backlink context line | Obsidian, Archive | **Present** | ZK-029 ✓ |  |
| 30 | Linking | Unlinked mentions with one-click linking (not inside code) | Obsidian | **Present** | ZK-030 ✓ |  |
| 31 | Linking | Outgoing links list | Obsidian | **Present** | ZK-031 ✓ |  |
| 32 | Linking | Links to a heading | Obsidian, Zettlr | **Present** | ZK-032 ✓ |  |
| 33 | Linking | Links to a block (^id) | Obsidian | **Present** | ZK-033 ✓ |  |
| 34 | Linking | Embed another note (![[Note]]), live | Obsidian | **Present** | ZK-034 ✓ |  |
| 35 | Linking | Unresolved links look different | Obsidian | **Present** | ZK-035 ✓ |  |
| 36 | Linking | Find orphan notes | Obsidian, Ahrens | **Present** | ZK-036 ✓ |  |
| 37 | Linking | Find notes without outgoing links | Ahrens | **Present** | ZK-037 ✓ |  |
| 38 | Linking | [[…]] and #… inside code are not links or tags | All | **Present** | ZK-038 ✓ |  |
| 39 | Structure & Folgezettel | New note after this (continue a sequence) | Luhmann | **Present** | ZK-039 ✓ |  |
| 40 | Structure & Folgezettel | New branch from this | Luhmann | **Present** | ZK-040 ✓ |  |
| 41 | Structure & Folgezettel | Insertion rule: branch when the next ID is taken | Luhmann | **Present** | ZK-041 ✓, ZK-039 ✓ |  |
| 42 | Structure & Folgezettel | Sequence tree in natural order | Luhmann | **Present** | ZK-042 ✓ |  |
| 43 | Structure & Folgezettel | Up / next / branches on a note | Luhmann | **Present** | ZK-043 ✓ |  |
| 44 | Structure & Folgezettel | Sequences with timestamp IDs | Archive practice | **Present** | ZK-044 ✓ |  |
| 45 | Structure & Folgezettel | Keyword register pointing to entry notes | Luhmann | **Present** | ZK-045 ✓ |  |
| 46 | Graph | Global graph | Obsidian, Zettlr | **Present** | ZK-046 ✓ |  |
| 47 | Graph | Local graph with depth 1–5 | Obsidian | **Present** | ZK-047 ✓ |  |
| 48 | Graph | Click a node to open the note | Obsidian, Zettlr | **Present** | ZK-048 ✓ |  |
| 49 | Graph | Filter by note type and tag | Obsidian | **Present** | ZK-049 ✓ |  |
| 50 | Graph | Colour groups by type or tag | Obsidian | **Present** | ZK-050 ✓ | No query-defined groups. |
| 51 | Graph | Zoom, pan, fit | Obsidian | **Present** | ZK-051 ✓ |  |
| 52 | Graph | Text filter and orphans toggle | Obsidian | **Present** | ZK-052 ✓ |  |
| 53 | Graph | Display settings and dragging nodes | Obsidian | **Present** | ZK-053 ✓ |  |
| 54 | Graph | Usable with 1,500 notes | Obsidian | **Present** | ZK-054 ✓ |  |
| 55 | Graph | Hovering a node names it | Obsidian | **Present** | ZK-055 ✓ | Hover state checked; the label itself is drawn on the canvas. |
| 56 | Tags | #tags in the body are indexed | All | **Present** | ZK-056 ✓, ZK-038 ✓ |  |
| 57 | Tags | Nested tags with counts on the parent | Obsidian, Zettlr | **Present** | ZK-057 ✓ |  |
| 58 | Tags | Tags from front matter | Obsidian, Zettlr | **Present** | ZK-058 ✓ |  |
| 59 | Tags | Tag pane filters notes on click | Obsidian, Zettlr | **Present** | ZK-059 ✓ |  |
| 60 | Tags | Tag autocompletion while typing # | All | **Present** | ZK-060 ✓ |  |
| 61 | Tags | Search '#tag' | Obsidian, Archive | **Present** | ZK-061 ✓ |  |
| 62 | Search | Full-text search over title, body and ID (slip box only) | All | **Present** | ZK-062 ✓, ZK-062b ✓ |  |
| 63 | Search | Live results as you type | Archive | **Present** | ZK-063 ✓ |  |
| 64 | Search | Snippets with the match highlighted | Obsidian, Zettlr | **Present** | ZK-064 ✓ |  |
| 65 | Search | Exact phrase | All | **Present** | ZK-065 ✓ |  |
| 66 | Search | OR and -exclude | Obsidian, Archive | **Present** | ZK-066 ✓ |  |
| 67 | Search | Regular expressions | Obsidian | **Present** | ZK-067 ✓ |  |
| 68 | Search | Saved searches | Archive, Obsidian | **Present** | ZK-068 ✓ |  |
| 69 | Search | App-wide search / palette finds notes | Obsidian | **Present** | ZK-069 ✓ |  |
| 70 | Search | Create a note titled with the search text (Omnibar) | Archive | **Present** | ZK-070 ✓ |  |
| 71 | Search | Find and replace inside a note | Obsidian, Zettlr | **Present** | ZK-071 ✓ |  |
| 72 | Search | Sort the note list (modified, created, ID, title) | Archive | **Present** | ZK-072 ✓ |  |
| 73 | Review | Random note | Obsidian | **Present** | ZK-073 ✓ |  |
| 74 | Review | Notes not revisited for a long time | Luhmann practice | **Present** | ZK-074 ✓ |  |
| 75 | Review | Bookmarks / starred notes | Obsidian | **Present** | ZK-075 ✓ |  |
| 76 | Atomicity | Live word count | Zettlr, Obsidian | **Present** | ZK-076 ✓ |  |
| 77 | Atomicity | Soft word limit with a warning | Practice | **Present** | ZK-077 ✓ |  |
| 78 | Atomicity | Character count | Zettlr, Obsidian | **Present** | ZK-078 ✓ | Editor footer 'N words · M characters'. |
| 79 | Atomicity | Split a selection into a new note, leaving a link | Obsidian | **Present** | ZK-079 ✓ |  |
| 80 | Atomicity | Merge notes; links redirected | Obsidian | **Present** | ZK-080 ✓ |  |
| 81 | Atomicity | Extract a heading section in one click | Obsidian | **Present** | ZK-081 ✓ |  |
| 82 | Atomicity | Writing statistics | Zettlr | **Present** | ZK-082 ✓ |  |
| 83 | Literature & sources | Literature notes with source fields | Ahrens | **Present** | ZK-083 ✓ |  |
| 84 | Literature & sources | Citation keys with autocomplete | Zettlr | **Present** | ZK-084 ✓ |  |
| 85 | Literature & sources | Import BibTeX / CSL JSON | Zettlr | **Present** | ZK-085 ✓ |  |
| 86 | Literature & sources | Rendered citations and bibliography on export (CSL) | Zettlr | **Present** | ZK-086 ✓ | Four built-in styles, .csl files load; no CSL locales, no year-suffix disambiguation. |
| 87 | Literature & sources | Find literature notes by author or source | Ahrens | **Present** | ZK-087 ✓ |  |
| 88 | Templates & daily notes | Note templates | Obsidian, Zettlr | **Present** | ZK-088 ✓, ZK-088b ✓ |  |
| 89 | Templates & daily notes | Template variables | Obsidian, Zettlr | **Present** | ZK-089 ✓ |  |
| 90 | Templates & daily notes | Daily notes | Obsidian | **Present** | ZK-090 ✓ |  |
| 91 | Editor | Markdown with live preview | Obsidian, Zettlr | **Present** | ZK-091 ✓ |  |
| 92 | Editor | Source mode toggle | Obsidian, Zettlr | **Present** | ZK-092 ✓ |  |
| 93 | Editor | Footnotes | Zettlr, Obsidian | **Present** | ZK-093 ✓ |  |
| 94 | Editor | Outline / table of contents | Obsidian, Zettlr | **Present** | ZK-094 ✓, ZK-134 ✓ |  |
| 95 | Editor | Distraction-free / typewriter mode | Zettlr, Archive | **Present** | ZK-095 ✓ |  |
| 96 | Editor | Images in notes | All | **Present** | ZK-096 ✓ |  |
| 97 | Editor | LaTeX math | Zettlr, Obsidian | **Present** | ZK-097 ✓ | Offline MathML. |
| 98 | Editor | Undo / redo | All | **Present** | ZK-098 ✓ |  |
| 99 | Rename & history | Renaming rewrites [[Title]] links | Obsidian | **Present** | ZK-099 ✓ |  |
| 100 | Rename & history | Trash, restore, and links come back | All | **Present** | ZK-100 ✓ |  |
| 101 | Rename & history | Per-note version history | Obsidian | **Present** | ZK-101 ✓ |  |
| 102 | Storage & portability | Notes are plain Markdown files in a folder you own | All | **Partial** | ZK-102 ✓ | Live folder mirror (File System Access API: Chromium / Edge and the desktop app only; tested with a stand-in directory handle). The notes still live in browser storage; no folder in Firefox / Safari. |
| 103 | Storage & portability | Export the box as 'ID Title.md' with front matter | All | **Present** | ZK-103 ✓ |  |
| 104 | Storage & portability | Import an Obsidian vault | Obsidian | **Present** | ZK-104 ✓ |  |
| 105 | Storage & portability | Import a The Archive folder | Archive | **Present** | ZK-105 ✓ |  |
| 106 | Storage & portability | Import a Zettlr folder (ID in the body) | Zettlr | **Present** | ZK-106 ✓ |  |
| 107 | Storage & portability | Import a zipped vault | All | **Present** | ZK-107 ✓ |  |
| 108 | Storage & portability | Export → import keeps IDs, types, tags, links | All | **Present** | ZK-108 ✓ |  |
| 109 | Storage & portability | Obsidian attachments (> 2 MB too) | Obsidian | **Present** | ZK-109 ✓ |  |
| 110 | Storage & portability | Export one note (Markdown, PDF) | All | **Present** | ZK-110 ✓ |  |
| 111 | Storage & portability | Compile a hub into one manuscript | Zettlr, Ahrens | **Present** | ZK-111 ✓ |  |
| 112 | Storage & portability | Backups include notes and restore them | All | **Present** | ZK-112a ✓, ZK-112 ✓ |  |
| 113 | Keyboard | Shortcut for a new note | All | **Present** | ZK-113 ✓ |  |
| 114 | Keyboard | Shortcuts for random note, graph, inbox | Obsidian | **Present** | ZK-114 ✓ |  |
| 115 | Keyboard | Rebind shortcuts | Obsidian | **Present** | ZK-115 ✓ |  |
| 116 | Keyboard | Command palette with slip-box commands | Obsidian | **Present** | ZK-116 ✓ |  |
| 117 | Keyboard | Quick switcher | Obsidian, Archive | **Present** | ZK-117 ✓ |  |
| 118 | Keyboard | Back / forward through visited notes | Obsidian, Archive | **Present** | ZK-118 ✓ |  |
| 119 | Platform | Sync between devices | Obsidian Sync | **Present** | SYNC-ZK-119 ✓ | Two browser devices through a real sync server. |
| 120 | Platform | Several vaults / workspaces | Obsidian, Zettlr | **Present** | ZK-120 ✓ |  |
| 121 | Platform | Usable at 400 px | Obsidian mobile | **Present** | ZK-121l ✓, ZK-121d ✓ |  |
| 122 | Platform | Native mobile app | Obsidian mobile | **Native — not testable here** |  | Capacitor wrapper in mobile/. PWA: partial (installable PWA with a service worker, offline start, share target and protocol handler, PWA-build ✓; no app-store app, no iOS share target, no widgets). |
| 123 | Platform | Light and dark themes | All | **Present** | ZK-123l ✓, ZK-123d ✓ |  |
| 124 | Platform | Custom themes and CSS snippets | Obsidian | **Present** | ZK-124 ✓ |  |
| 125 | Platform | Right-to-left text and UI | All | **Present** | ZK-125 ✓ |  |
| 126 | Platform | Canvas of note cards | Obsidian | **Present** | ZK-126 ✓ |  |
| 127 | Platform | Notes side by side or in tabs | Obsidian | **Different by design** | ZK-118 ✓ | Each note has its own address: browser tabs / windows instead of in-app panes. |
| 128 | Platform | Typed note properties | Obsidian | **Present** | ZK-128 ✓, ZK-128b ✓ |  |
| 129 | Platform | Export to DOCX / HTML / PDF | Zettlr | **Present** | ZK-129 ✓ |  |
| 130 | Platform | Works offline / local-first | All | **Present** | ZK-130 ✓, PWA-build ✓ |  |
| 131 | Search | Embedded live query block | Obsidian | **Present** | ZK-131 ✓ |  |
| 132 | Atomicity | Per-note word goal | Zettlr | **Present** | ZK-132 ✓ |  |
| 133 | Platform | Bases: table / card views by property | Obsidian | **Present** | ZK-133 ✓ |  |
| 134 | Platform | Obsidian / Zettlr layout: outline, local graph, backlinks on the right | Obsidian, Zettlr | **Present** | ZK-134 ✓ |  |
| 135 | Platform | The Archive layout: Omnibar search-or-create | Archive | **Present** | ZK-135 ✓ |  |
| 136 | Editor | Mermaid diagrams in notes (added) | Obsidian, Zettlr | **Partial** | ZK-136 ✗ | Mermaid loads from a CDN on first use and is not vendored: offline (and in this sandbox) the block stays code. |
| 137 | Editor | Markdown tables rendered and edited in place (added) | Zettlr, Obsidian | **Present** | ZK-137 ✓ |  |
| 138 | Editor | Spell checking while writing (added) | Zettlr, Obsidian | **Present** | ZK-138 ✓ | The browser's spell checker. |

## Changed vs previous report (round 9)

| Rows | Round 9 (audited) | Round 10 | Why |
|---|---|---|---|
| 3, 45, 81, 82, 95, 101, 111, 124, 126, 128, 129, 133 | Partial or Missing | **Present** | "Built since round 9" claims verified by my own tests (ZK-003, -045, -081, -082, -095, -101, -111, -124, -126, -128/128b, -129, -133). |
| 5, 8, 23, 31, 52, 53, 60, 70, 72, 86, 92, 93, 109, 131, 132, 134, 135 | Partial / Missing / Present with caveat (the round-9 table was later edited by the builders to "Present (fixed)") | **Present** | Verified: copy ID / link on the real clipboard, change ID with links following, [[ picker, outgoing links, graph filter / orphans / settings / drag, tag autocompletion, Omnibar create, sort, CSL export to Word, source mode, footnotes, attachments > 2 MB, query blocks, word goals, right-sidebar layout, The Archive look. |
| 102 | Partial | **Partial** | The live folder works (stand-in directory handle), but only through the File System Access API (Chromium / Edge / desktop), and the notes still live in browser storage. |
| 136–138 | — | added | Mermaid Partial (CDN only, not vendored), tables and spell check Present. |

## Bugs

| # | Severity | Steps | Expected | Actual |
|---|---|---|---|---|
| 1 | Low | Offline (or behind a strict firewall), open a note with a ```mermaid block | A diagram (Zettlr / Obsidian bundle Mermaid) | The block stays code: Mermaid is fetched from cdnjs on first use and is not in app/vendor or the PWA precache (ZK-136) |
| 2 | Low | Note B links `[[<A's ID>]]`; A is titled "Zebra stripes"; search `zebra -stripes` | B (its text has no "stripes") | B is excluded too: the search matches the resolved link title, not the raw text (seen while probing ZK-066) |

No page errors in any section. The Taskwarrior part of this audit found one high-severity bug in shared task code (repeating tasks keep an old planned date); it does not affect notes.

## Prioritised gap list

| Rank | Gap (rows) | Size | Build hint |
|---|---|---|---|
| 1 | Notes as files in every browser (102) | L | Keep the File System Access mirror; add an OPFS-backed "folder" plus zip sync for Firefox / Safari, and a desktop-app mode where the folder is the primary store. |
| 2 | Mermaid offline (136, bug 1) | S | Vendor mermaid.min.js in app/vendor and the PWA precache, as marked / DOMPurify are. |
| 3 | CSL locales and disambiguation (86) | M | Load CSL locale files with the style; add year-suffix disambiguation (2020a / 2020b) and name disambiguation. |
| 4 | Graph groups by query (50) | S | Let a colour group be any slip-box search (`tag:x type:literature`), first match wins. |
| 5 | Native mobile app (122) | L | Ship the Capacitor build to the stores; until then the PWA covers offline use and sharing text. |
| 6 | Search on raw text (bug 2) | S | Match exclusions against the raw Markdown (or offer a toggle), as Obsidian does. |

## PWA column (rows scored N/A or Native)

- **Row 122 (native mobile app):** PWA: partial (installable manifest with `display: standalone`, service worker with offline start — verified in PWA-build ✓ —, Web Share Target for text, protocol handler `web+trellis`, Badging API available; no store presence, no iOS share target for files, no home-screen widgets).

## Files

All in `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/taskwarrior-zettel/`: `run-all.sh`, `zk-browser.js`, `sync-pwa-test.js`, `gen.py`, `rows_zk.py`, `results-zettelkasten.json`, `tables-zettelkasten.md`, `out/zk-browser-results.json`, `out/zk-browser.log`.
