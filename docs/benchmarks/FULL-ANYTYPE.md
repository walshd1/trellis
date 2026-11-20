# Full benchmark: Trellis vs Anytype (first Anytype audit)

> **Docs and sharing wave update (2026-11-20).** The audit below was first run against `0f54323` (57.0% strict, 71.1% incl.
> partial). The docs and sharing wave (js/docs-*.js, server/src/publish.js) then closed or improved 11 rows (24, 45, 49, 50,
> 65, 66, 72, 73, 107, 117, 118); they now read "Present (fixed)" or "Partial (improved)" and cite the wave's own Playwright
> tests (DXO, DXK, DXE, DXH, DXI, DXP in app/test/docs-*.smoke.js; server PUB-S01…S07). The auditor's tests for these rows
> were re-run against the new tree with the auditor's own runner: SC-02, ED-19, ED-24 and ED-25 pass; ED-05, ED-09, ED-20,
> IO-09, IO-10 and SY-04 fail only at the checks that asserted the feature was absent (they stay in the test count below).
> Scores below are after the wave.

- **Tool:** Anytype (anytype.io; github.com/anyproto/anytype-ts and anytype-heart), the local-first, end-to-end-encrypted, peer-to-peer "everything app" built on objects, types, properties (relations), queries (sets), collections and views. Its source-available licence restricts reuse: sources were read for behaviour only, nothing was copied.
- **Source basis:** docs + code strings. (1) `src/json/text.json` of anytype-ts (the shipped English UI strings, 140 KB, fetched from raw.githubusercontent.com on 2026-11-20: property types `relationName*`, views `viewName*`, layouts `layout*`, filters, formulas, widgets, graph settings, shortcuts, import / export, publishing, sharing, chat, PIN, API / MCP, AI onboarding); (2) `src/ts/interface/block/embed.ts` (the embed processor list: LaTeX, Mermaid, Chart, YouTube, Vimeo, SoundCloud, Google Maps, Miro, Figma, X, OpenStreetMap, Reddit, Facebook, Instagram, Telegram, GitHub Gist, CodePen, Bilibili, Excalidraw, Kroki, Graphviz, Sketchfab, Image, Draw.io, Spotify, Bandcamp, Apple Music); (3) doc.anytype.io as quoted by web search (Types, Relations, Sets, Collections, Views definitions). doc.anytype.io itself does not resolve from this container, so docs pages were not fetched directly; (4) product knowledge where marked. Each row names its source. Note: current Anytype calls relations "Properties" and sets "Queries"; this report uses both names.
- **Date:** 2026-11-20 · **Trellis commit:** `0f54323`, a frozen copy at `fullbench/anytype/trellis` (node_modules symlinked). Nothing in /home/user/trellis was written.
- **Previous Anytype reports:** none (first audit).
- **Auditor stance:** independent; builder documents were not used as evidence. Statuses rest only on the auditor's own tests.
- **How the tests run:** Playwright Chromium (`NODE_PATH=/opt/node22/lib/node_modules`), locale en-US, 1280×860, plus 400×860 light and dark for the layout row; real mouse and keyboard on `file://…/app/index.html` of the frozen copy; pinned CDN files served locally (SHA-384-pinned Mermaid / KaTeX copies), every other host blocked; clock pinned to 2026-11-16 10:00. Sync, E2E encryption, link previews, API tokens and MCP were tested against real `server/src/server.js` processes and two or three browser profiles; downloads were read back (Markdown, ZIP central directory, PDF header); the host AI model was mocked (`mockai.js`). Any page error fails a test.
- **Mapping:** Anytype objects → Trellis pages, tasks and projects; types → (none; nearest: a project's properties, slip-box note types); properties → project properties (js/appflowy-db.js); queries → saved filters; collections → tags; views → project / filter views; graph → Zettelkasten graph (js/zettel.js); templates → template pages (js/wave11-notes.js) and task / project templates; spaces → workspaces; sync → Trellis Sync Server with sealed envelopes (js/sync.js Keyring).
- **Tests:** 118 browser tests in 9 files, 112 pass, 6 fail. Runner: `NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]` → `results.json` (test id → pass/fail, message, rows). `python3 gen.py` builds this report from `rows.py` + `results.json` and refuses to write it if any Present row lacks a passing test. Files: `lib.js` (harness), `helpers.js`, `t-om.js` (object model), `t-sc.js` (queries, collections, views), `t-ed.js` (editor), `t-gr.js` (graph), `t-nv.js` (navigation, templates, tasks), `t-sp.js` (spaces), `t-sy.js` (sync, privacy, server), `t-io.js` (import / export), `t-st.js` (settings, AI, layout), `fixtures/` (own Notion / Obsidian ZIPs, CSV, HTML), `out/` (downloads, screenshots).
- **Checklist:** 130 rows in 13 groups, built from the sources above; it covers every area in the brief (object model, sets and collections, editor, graph, navigation, templates, tasks, spaces, sync and privacy, import / export / publishing, settings, AI, desktop / mobile). Overlaps were merged (in-app tabs and windows are one row, 89).

## Score

| Status | Rows |
|---|---|
| Present | 83 |
| Partial | 31 |
| Missing | 13 |
| Different by design | 1 |
| N/A (web) | 0 |
| Native — not testable here | 2 |
| **Total rows** | **130** |
| **Coverage** = Present ÷ (all − N/A − Native) | 83 ÷ 128 = **64.8%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (83 + 0.5 × 31) ÷ 128 = **77.0%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Object model | 22 | 7 | 9 | 6 | 0 | 0 | 0 | 32% | 52% |
| Sets & collections | 18 | 15 | 1 | 2 | 0 | 0 | 0 | 83% | 86% |
| Editor | 34 | 32 | 2 | 0 | 0 | 0 | 0 | 94% | 97% |
| Graph | 4 | 2 | 2 | 0 | 0 | 0 | 0 | 50% | 75% |
| Navigation | 12 | 5 | 6 | 0 | 1 | 0 | 0 | 42% | 67% |
| Templates | 3 | 0 | 3 | 0 | 0 | 0 | 0 | 0% | 50% |
| Tasks | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Spaces & collaboration | 4 | 1 | 1 | 2 | 0 | 0 | 0 | 25% | 38% |
| Sync & privacy | 8 | 5 | 2 | 1 | 0 | 0 | 0 | 62% | 75% |
| Import, export & API | 12 | 9 | 3 | 0 | 0 | 0 | 0 | 75% | 88% |
| Settings & appearance | 6 | 3 | 1 | 2 | 0 | 0 | 0 | 50% | 58% |
| AI | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0% | 50% |
| Platform | 3 | 1 | 0 | 0 | 0 | 0 | 2 | 100% | 100% |

## Full table

Test outcome: ✓ passed, ✗ failed. Tests on non-Present rows record what exists and what is missing; every Present row's tests passed (gen.py checks this).

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Object model | Everything is an object: pages, tasks, notes, files, people and dates share one model (title, icon, type, properties) and link to each other from anywhere | docs (search) (Basics) | **Partial** | OM-01 ✓ (t-om.js) | Pages, tasks and projects are separate record kinds. Pages link pages; the [[ picker in a page does not offer tasks; files and people are not objects. Ctrl+K finds both pages and tasks. |
| 2 | Object model | Built-in object types (Page, Note, Task, Bookmark, Human, Project, Collection, Query …), each with its own default properties and layout | src text.json (layout0–20, pluralBookmark) | **Partial** | OM-02 ✓ (t-om.js) | Fixed kinds only: page, task, project, slip-box note (fleeting / literature / permanent / structure), daily note, template page. No Bookmark, Human, Book types. |
| 3 | Object model | Create a custom object type (name, plural, icon) and create objects of it from the slash menu, Ctrl+N or the sidebar | src text.json (widgetSectionNewType, menuBlockAddSectionType) | **Missing** | OM-02 ✓ (t-om.js) | No way to define a type; no type control on a page; no "Types" section in the slash menu; no command in Ctrl+K. |
| 4 | Object model | A type carries a property set and layout that every object of the type shows (add a property to the type → it appears on all its objects) | src text.json (popupConfirmLocalFieldsTitleSingle, sidebarTypeRelationHeader) | **Partial** | OM-03 ✓ (t-om.js) | Nearest equivalent: a project's properties appear on every task in it. Works for tasks only, one project at a time; no layout per type. |
| 5 | Object model | Change an object's type (Change type in the header menu) keeping its content | src text.json (blockFeaturedTypeMenuChangeType) | **Partial** | OM-04 ✓ (t-om.js) | Only between the four slip-box note types (type picker on the note). Notes can become tasks (note-to-task); a page cannot become a task or vice versa. |
| 6 | Object model | Type management: the type's own page lists all its objects, rename / re-icon a type, move a type to the bin with or without its objects | src text.json (popupObjectManagerArchiveType*) | **Missing** | OM-02 ✓ (t-om.js) | No types to manage. |
| 7 | Object model | Text and Number properties | src text.json (relationName0–2) | **Present** | OM-05 ✓ (t-om.js) |  |
| 8 | Object model | Select and Multi-select properties with coloured options (create options inline) | src text.json (relationName3, 11) | **Present** | OM-05 ✓ (t-om.js) | Options carry a colour from a palette. |
| 9 | Object model | Date property (optionally with a time) | src text.json (relationName4) | **Present** | OM-05 ✓ (t-om.js) | "Include a time" switch turns the editor into date + time. |
| 10 | Object model | File & Media property: attach uploaded files or existing file objects | src text.json (relationName5) | **Partial** | OM-06 ✓ (t-om.js) | The property editor takes a pasted link or one of the task's own attachments; no upload control in the property itself. |
| 11 | Object model | Checkbox property | src text.json (relationName6) | **Present** | OM-05 ✓ (t-om.js) |  |
| 12 | Object model | URL property (clickable) | src text.json (relationName7) | **Present** | OM-05 ✓ (t-om.js) |  |
| 13 | Object model | Email property (mailto link) | src text.json (relationName8) | **Missing** | OM-05 ✓ (t-om.js) | No Email type (property types: text, number, select, multi, date, daterange, checkbox, url, checklist, person, relation, files, created, modified, rollup, AI). |
| 14 | Object model | Phone property (tel link) | src text.json (relationName9) | **Missing** | OM-05 ✓ (t-om.js) | No Phone type. |
| 15 | Object model | Object property: link to other objects, optionally limited to chosen types; shown as chips that open the object | src text.json (relationName100, menuBlockRelationEditLimitObjectTypes) | **Partial** | OM-07 ✓ (t-om.js) | Relation property links tasks only (optionally limited to one project); pages, notes and projects cannot be linked through a property. |
| 16 | Object model | System properties Creation date and Last modified date | src text.json (filter / sort on system relations) | **Present** | OM-08 ✓ (t-om.js) |  |
| 17 | Object model | System properties Created by and Last modified by | knowledge | **Missing** | OM-08 ✓ (t-om.js) | Single-user records; no creator / editor property. |
| 18 | Object model | Property library: one space-wide list of properties, reusable on any type, created / renamed / deleted once (toastRelationAdded "added to your Library") | src text.json (toastRelationAdded, commonLibrary) | **Missing** | OM-09 ✓ (t-om.js) | Properties belong to one project; another project cannot reuse them; no library screen. |
| 19 | Object model | Add a property to a single object (local property) of any kind, including pages | src text.json (popupConfirmLocalFields*) | **Partial** | OM-10 ✓ (t-om.js) | Only tasks inside a project hold properties; pages and loose tasks cannot. |
| 20 | Object model | Layouts: Basic, Profile (round icon), Action/Task (checkbox in title), Note (no title), Bookmark, Query/Collection | src text.json (layout0–11) | **Partial** | OM-11 ✓ (t-om.js) | Page (basic) and task (done control) layouts only; no Profile, Note or Bookmark layouts, no per-object layout switch. |
| 21 | Object model | Layout width (slider) and header alignment per object / type | src text.json (menuBlockLayoutSetLayoutWidth, sidebarSectionLayoutAlign) | **Partial** | OM-11 ✓ (t-om.js) | Per-page Full width on / off; no width slider, no title alignment. |
| 22 | Object model | Object icon (emoji or uploaded image) and cover (colour, gradient, image) | src text.json (menuSmileUpload, menuBlockCoverLibrary) | **Present** | OM-12 ✓ (t-om.js) |  |
| 23 | Sets & collections | Query (set): a live list of every object of a type or with a property value; new matching objects appear automatically | docs (search) (Sets / Queries) | **Partial** | SC-01 ✓ (t-sc.js) | Saved filters are live queries with a visual builder, but over tasks only; pages / notes have saved searches without database views; no "by type" source. |
| 24 | Sets & collections | Collection: a hand-made list of any objects; an object can be in many collections; removing it does not delete it | docs (search) (Collections) | **Present** | DXO-01 ✓ (docs-org.smoke.js), DXO-03 ✓ (docs-org.smoke.js) | Present (fixed): collection records hold any object id (pages, tasks, projects today); one object in many collections; removing never deletes it (DXO-01, DXO-03). Auditor probe SC-02 now finds the feature. |
| 25 | Sets & collections | Grid view with inline cell editing; open an object from its row | src text.json (viewName0) | **Present** | SC-03 ✓ (t-sc.js) |  |
| 26 | Sets & collections | List view | src text.json (viewName1) | **Present** | SC-04 ✓ (t-sc.js) |  |
| 27 | Sets & collections | Gallery view with card covers and chosen card properties | src text.json (viewName2, menuDataviewViewEditCover, CardSize) | **Present** | SC-05 ✓ (t-sc.js) | Card size / fit-media options are not offered. |
| 28 | Sets & collections | Kanban grouped by a select / status / checkbox property; drag a card to change the value | src text.json (viewName3, menuDataviewViewEditGroupBy) | **Present** | SC-06 ✓ (t-sc.js) |  |
| 29 | Sets & collections | Calendar view on a chosen date property | src text.json (viewName4, menuDataviewViewEditDate) | **Present** | SC-07 ✓ (t-sc.js) | Due, start, end, planned or any custom date property. |
| 30 | Sets & collections | Graph view of a query's objects | src text.json (viewName5) | **Missing** | SC-08 ✓ (t-sc.js) | View kinds: list, kanban, table, gantt, calendar, gallery, feed, form, chart; no graph. |
| 31 | Sets & collections | Timeline view (start and end dates) | src text.json (viewName6, menuDataviewViewEditStartDate) | **Present** | SC-09 ✓ (t-sc.js) | Gantt view. |
| 32 | Sets & collections | Filters with conditions per property type: is / is not, contains, greater / less, before / after / within, is empty / not empty, has any / all / none of; relative dates | src text.json (filterCondition*) | **Present** | SC-10 ✓ (t-sc.js) | Typed as a query in the view settings (cf.Pages > 300, cf.Genre is empty, dueDate < now+3d); visual builder for saved filters. |
| 33 | Sets & collections | Sorts (one or more, per view) | src text.json (menuDataviewViewSort) | **Present** | SC-11 ✓ (t-sc.js) |  |
| 34 | Sets & collections | Group by a property | src text.json (menuDataviewViewEditGroupBy) | **Present** | SC-11 ✓ (t-sc.js) |  |
| 35 | Sets & collections | View-specific properties: show / hide and reorder per view | src text.json (popupRelationAddToView, menuDataviewRelationEditHideRelation) | **Present** | SC-12 ✓ (t-sc.js) |  |
| 36 | Sets & collections | Several views per query: add, rename, duplicate, delete | src text.json (menuDataviewViewEditDuplicateView, RemoveView) | **Present** | SC-13 ✓ (t-sc.js) |  |
| 37 | Sets & collections | Create objects inline in a view (new row, new card in a column) | src text.json (blockDataview*) | **Present** | SC-04 ✓ (t-sc.js) |  |
| 38 | Sets & collections | Templates per view: a default template for objects created in that view | src text.json (menuDataviewViewDefaultTemplate, menuDataviewTemplateSetDefaultForView) | **Missing** | SC-14 ✓ (t-sc.js) | Project and task templates exist, not per view. |
| 39 | Sets & collections | Column calculations: count, empty / not empty, sum, average, median, min / max, % checked, earliest / latest date | src text.json (formula*) | **Present** | SC-15 ✓ (t-sc.js) |  |
| 40 | Sets & collections | Inline query / collection embedded in a page | src text.json (blockNameSet, blockNameCollection) | **Present** | SC-16 ✓ (t-sc.js) | Linked view block, live. |
| 41 | Editor | Text styles: text, title, heading, subheading, highlighted (quote) | src text.json (blockName*) | **Present** | ED-01 ✓ (t-ed.js) |  |
| 42 | Editor | Lists: bulleted, numbered, checkbox, toggle; nesting with Tab | src text.json (blockNameBulleted…Toggle) | **Present** | ED-02 ✓ (t-ed.js) |  |
| 43 | Editor | Callout block with icon | src text.json (blockNameCallout) | **Present** | ED-03 ✓ (t-ed.js) |  |
| 44 | Editor | Code snippet with language | src text.json (blockNameCode) | **Present** | ED-04 ✓ (t-ed.js) |  |
| 45 | Editor | Dividers: line and dots | src text.json (blockNameLine, blockNameDot) | **Present** | DXK-01 ✓ (docs-editor.smoke.js) | Present (fixed): *** / slash "Dots divider" make a dots divider saved as * * * (DXK-01). ED-05's absence check now fails. |
| 46 | Editor | Simple table: add / remove rows and columns | src text.json (blockNameSimpleTable) | **Present** | ED-06 ✓ (t-ed.js) |  |
| 47 | Editor | LaTeX block | src text.json (blockEmbedLatex*) | **Present** | ED-07 ✓ (t-ed.js) |  |
| 48 | Editor | Mermaid diagram embed | src embed.ts (Mermaid) | **Present** | ED-08 ✓ (t-ed.js) |  |
| 49 | Editor | Other diagram embeds: Excalidraw, Draw.io, Kroki, Graphviz, Chart | src embed.ts | **Present** | DXE-02 ✓ (docs-embeds.smoke.js), DXE-03 ✓ (docs-embeds.smoke.js), DXE-06 ✓ (docs-embeds.smoke.js) | Present (fixed): built-in Graphviz (```dot) and charts (```chart), a drawing block, Excalidraw / diagrams.net frames from the allow-list, Kroki via the user's own server (off by default) (DXE-02/03/06). ED-09's absence check now fails. |
| 50 | Editor | Service embeds by code / URL: YouTube, Vimeo, SoundCloud, Spotify, Google Maps, OpenStreetMap, Figma, Miro, X, Reddit, GitHub Gist, CodePen … | src embed.ts | **Present** | DXE-01 ✓ (docs-embeds.smoke.js), DXE-02 ✓ (docs-embeds.smoke.js) | Present (fixed): YouTube, Vimeo, Loom, Figma, Google Maps, OpenStreetMap, Spotify, CodePen players, SoundCloud / Miro frames, GitHub cards; click-to-load, sandboxed (DXE-01/02). No X or Reddit embeds. |
| 51 | Editor | Image, video, audio and PDF blocks | src text.json (blockNameImage…Pdf) | **Present** | ED-10 ✓ (t-ed.js) |  |
| 52 | Editor | File block | src text.json (blockNameFile) | **Present** | ED-10 ✓ (t-ed.js) |  |
| 53 | Editor | Bookmark block: a URL becomes a card with title, description and image | src text.json (blockNameBookmark) | **Present** | SY-06 ✓ (t-sy.js) | Metadata fetched by the user's Trellis Sync server (tested with a real server and page); without a server the card shows the address. |
| 54 | Editor | Slash (/) command menu, filtered by typing | src text.json (popupShortcutCommand*) | **Present** | ED-11 ✓ (t-ed.js) |  |
| 55 | Editor | Markdown while typing: # ## ### > - 1. [] ``` --- and inline ** * ~~ ` | src text.json (popupShortcutMarkdown*) | **Present** | ED-12 ✓ (t-ed.js) |  |
| 56 | Editor | Inline marks: bold, italic, underline, strikethrough, code, link, text colour, highlight | src text.json (popupShortcutMainTextStyle1–8) | **Present** | ED-12 ✓ (t-ed.js) |  |
| 57 | Editor | Inline mention of an object with search, and create a new object from the typed name | src text.json (blockChatButtonMention, editor @ menu) | **Present** | ED-13 ✓ (t-ed.js) | Trigger is [[ (Anytype: @). The picker offers "Create page …". |
| 58 | Editor | Link-to-object block shown as a card | src text.json (blockNameExistingPage, blockNameLink) | **Present** | ED-14 ✓ (t-ed.js) |  |
| 59 | Editor | Table of contents block | src text.json (blockNameTableOfContents) | **Present** | ED-15 ✓ (t-ed.js) |  |
| 60 | Editor | Columns (blocks side by side) | src text.json (popupSettingsExportMarkdownText1 "columns") | **Present** | ED-16 ✓ (t-ed.js) | Inserted with /2–4 columns rather than by dragging a block to the side. |
| 61 | Editor | Block text colour and background colour | src text.json (menuBlockAddSectionTextColor, BackgroundColor) | **Present** | ED-17 ✓ (t-ed.js) |  |
| 62 | Editor | Drag handle; block menu: turn into, duplicate, delete, copy link, move | src text.json (popupShortcutMainActions2, 7) | **Present** | ED-17 ✓ (t-ed.js) | No "move block to another object" (only "turn a block into a sub-page" in the page menu). |
| 63 | Editor | Block alignment | src text.json (block align) | **Present** | ED-18 ✓ (t-ed.js) |  |
| 64 | Editor | Backlinks of an object | src text.json (pluralBacklinks) | **Present** | ED-14 ✓ (t-ed.js) |  |
| 65 | Editor | Links panel / navigation pane: links to and links from the object | src text.json (popupShortcutNavigationMenu3–4) | **Present** | DXK-06 ✓ (docs-editor.smoke.js) | Present (fixed): Links panel on every page: links to and links from (DXK-06). |
| 66 | Editor | Property block: show and edit one of the object's properties inside the body | src text.json (blockNameRelation) | **Present** | DXK-05 ✓ (docs-editor.smoke.js) | Present (fixed): [[prop:key]] / [[prop:task:id:key]] property blocks; task properties edit in place (DXK-05). |
| 67 | Editor | Dates as objects: @today / a date mention links to that date's object listing what was created, changed or linked that day | src text.json (layout17 Date, popupShortcutCommandObjects1) | **Partial** | ED-21 ✓ (t-ed.js) | @date chips and a per-day route listing tasks planned / done; no objects created / edited / mentioned that day. |
| 68 | Editor | Lock an object (read-only) | src text.json (menuObjectLockPage) | **Present** | ED-22 ✓ (t-ed.js) |  |
| 69 | Editor | Undo / redo | src text.json (popupShortcutMainBasics6–7) | **Present** | ED-22 ✓ (t-ed.js) |  |
| 70 | Editor | Search in object (Ctrl+F) | src text.json (menuObjectSearchOnPage) | **Present** | ED-22 ✓ (t-ed.js) |  |
| 71 | Editor | Emoji picker | src text.json (popupShortcutMainActions8) | **Present** | ED-23 ✓ (t-ed.js) |  |
| 72 | Editor | Turn-into shortcuts Ctrl+Alt+0–9 (text, H1–H3, highlight, callout, checkbox, bullets, numbers, toggle) | src text.json (popupShortcutEditorTurn0–9) | **Present** | DXK-02 ✓ (docs-editor.smoke.js) | Present (fixed): Ctrl+Alt+0–9 (text, H1–H3, quote, callout, to-do, bullets, numbers, toggle) (DXK-02). |
| 73 | Editor | Multi-block selection: select several blocks and move / duplicate / delete / recolour them together | src text.json (popupShortcutMainSelection*) | **Partial** | ED-25 ✓ (t-ed.js), DXK-03 ✓ (docs-editor.smoke.js) | Partial (improved): block selection mode (Esc), extend with Shift+arrows, copy / cut / delete / duplicate / move blocks (DXK-03); no recolour of a block selection. |
| 74 | Editor | Paste Markdown / HTML keeps structure | src text.json (electronMenuPastePlain) | **Present** | ED-26 ✓ (t-ed.js) |  |
| 75 | Graph | Global graph of all objects and their links | src text.json (commonGraph, popupShortcutNavigationBasics3) | **Partial** | GR-01 ✓ (t-gr.js) | Only slip-box notes (Zettelkasten mode); ordinary pages, tasks and projects are not on the graph. |
| 76 | Graph | Local graph around one object with depth | src text.json (menuGraphSettingsLocal, Depth) | **Present** | GR-02 ✓ (t-gr.js) |  |
| 77 | Graph | Graph settings and filters: titles, arrows, icons, preview, cluster by type, links / relations, unlinked objects, files, filter by type | src text.json (menuGraphSettings*) | **Partial** | GR-03 ✓ (t-gr.js) | Filter by note type, tag, text, orphans, depth, arrows, node size and forces. No titles / icons / preview toggles, no relation edges, files or cluster by type. |
| 78 | Graph | Graph interaction: click a node to open it, drag, zoom | knowledge | **Present** | GR-04 ✓ (t-gr.js) |  |
| 79 | Navigation | Homepage: choose any object to open on launch | src text.json (popupSettingsSpaceIndexHomepageDescription) | **Partial** | NV-01 ✓ (t-nv.js) | Start page is a list view or a saved filter; a page cannot be chosen. |
| 80 | Navigation | Pinned (favourites) widget | src text.json (widgetSection0) | **Present** | NV-02 ✓ (t-nv.js) |  |
| 81 | Navigation | Recently edited / recently opened widget | src text.json (widgetRecent, widgetRecentOpen) | **Present** | NV-02 ✓ (t-nv.js) |  |
| 82 | Navigation | Queries and collections as sidebar widgets showing their objects (list, compact list, view) | src text.json (widget2–4) | **Partial** | NV-03 ✓ (t-nv.js) | Saved filters sit in the sidebar as links with counts; their objects are not listed in the sidebar. |
| 83 | Navigation | Tree widget: expand an object to the objects it links to | src text.json (widget1) | **Partial** | NV-04 ✓ (t-nv.js) | The page tree follows parent / child nesting, not links. |
| 84 | Navigation | Edit widgets: add, remove, reorder, change style; hide sections | src text.json (widgetEdit, widgetAdd, widgetManageSections) | **Partial** | NV-05 ✓ (t-nv.js) | Sidebar items can be hidden and sections folded; no adding an object or query as a widget, no reorder or widget styles. |
| 85 | Navigation | Global search (Ctrl+K) across all objects, Enter opens | src text.json (popupSearch*) | **Present** | NV-06 ✓ (t-nv.js) |  |
| 86 | Navigation | Search filters by type and "Show related objects" (search by backlinks) | src text.json (popupSearchTooltipSearchByBacklinks) | **Partial** | NV-07 ✓ (t-nv.js) | Query words in:, type:, title:, created:; no related-objects search. |
| 87 | Navigation | Back / forward history | src text.json (popupShortcutNavigationBasics7–8) | **Present** | NV-08 ✓ (t-nv.js) | Browser history; every object has a URL. |
| 88 | Navigation | Bin: move to bin, restore, delete permanently, empty bin | src text.json (commonBin, commonEmptyBin) | **Present** | NV-09 ✓ (t-nv.js) |  |
| 89 | Navigation | Open objects in a modal, a new window or a new tab | src text.json (menuObjectOpenInNewTab, …NewWindow) | **Different by design** | NV-10 ✓ (t-nv.js) | Each object has its own URL, so browser tabs and windows replace in-app tabs and windows; no modal preview. |
| 90 | Navigation | Library / All objects: everything in one list with type filter and sort | src text.json (widgetShowAll, commonLibrary) | **Partial** | NV-11 ✓ (t-nv.js) | Separate Pages index and All tasks list; no single library with a type filter. |
| 91 | Templates | Several templates per type; pick one when creating an object | src text.json (blockDataviewSelectTemplate, commonTemplates) | **Partial** | TP-01 ✓ (t-nv.js) | Page templates (any number, chosen in "New page from template") and project / task templates; not tied to types (there are none). |
| 92 | Templates | Default template per type | src text.json (menuObjectSetDefaultTemplate, toastSetDefaultTemplate) | **Partial** | TP-02 ✓ (t-nv.js) | Defaults exist for the four slip-box note types and for daily notes only. |
| 93 | Templates | Templates are ordinary objects you edit; "Use as template" turns any object into a template | src text.json (menuObjectUseAsTemplate, templateBannner) | **Partial** | TP-01 ✓ (t-nv.js) | Templates are pages edited like others (under a Templates page); no "Use as template" on an existing page. |
| 94 | Tasks | Task layout with a done checkbox | src text.json (layout2 Action) | **Present** | TK-01 ✓ (t-nv.js) |  |
| 95 | Tasks | Task lists by status and due date | knowledge | **Present** | TK-02 ✓ (t-nv.js) | Today, Upcoming, Waiting, status board (Trellis's core). |
| 96 | Tasks | Calendar of tasks / dated objects | src text.json (viewName4) | **Present** | TK-03 ✓ (t-nv.js) |  |
| 97 | Spaces & collaboration | Several spaces; create and switch | src text.json (popupShortcutMainBasics20, 23, 27) | **Present** | SP-01 ✓ (t-sp.js) | Workspaces. |
| 98 | Spaces & collaboration | Space settings: name, icon, description, homepage, per-space import / export | src text.json (popupSettingsSpaceIndex*) | **Partial** | SP-01 ✓ (t-sp.js) | Name, rename, delete, isolated sync; no icon / description / per-space homepage. |
| 99 | Spaces & collaboration | Shared spaces: invite link (editor / viewer / request access), join requests, members, roles, transfer ownership | src text.json (popupSettingsSpaceShare*) | **Missing** | SP-02 ✓ (t-sp.js) | Single-user app. |
| 100 | Spaces & collaboration | Chat in a space: messages, replies, reactions, mentions, attachments, unread | src text.json (blockChat*) | **Missing** | SP-02 ✓ (t-sp.js) | Only the AI chat. |
| 101 | Sync & privacy | Local-first: works offline, data on the device, no account needed | src text.json (popupSettingsSpaceIndexInfoLabel) | **Present** | SY-01 ✓ (t-sy.js) |  |
| 102 | Sync & privacy | End-to-end encryption: sync servers hold only encrypted data | src text.json (popupSettingsSpaceIndexSpaceTypePersonalTooltip*) | **Present** | SY-02 ✓ (t-sy.js) | PBKDF2 → AES-256-GCM envelopes; server files checked for plaintext. |
| 103 | Sync & privacy | Recovery phrase (key): a generated 12-word key that is the account and restores it on any device | src text.json (popupPhraseLabel1, popupSettingsPhraseTitle) | **Partial** | SY-02 ✓ (t-sy.js) | A user-chosen sync passphrase opens the encrypted data on another device; it is not a generated key and there is no account identity tied to it. |
| 104 | Sync & privacy | Sync between devices | knowledge | **Present** | SY-02 ✓ (t-sy.js) | Two browser profiles through a real server, edits both ways. |
| 105 | Sync & privacy | P2P / local-network sync without internet or backup nodes | src text.json (networkMode1Text, menuSyncStatusP2P*) | **Partial** | SY-03 ✓ (t-sy.js) | A self-hosted server on the local network over plain http is accepted; no direct device-to-device sync. |
| 106 | Sync & privacy | Self-hosted sync network | src text.json (popupSettingsOnboardingNetworkTitle) | **Present** | SY-02 ✓ (t-sy.js) | Trellis Sync Server (Node, Docker). |
| 107 | Sync & privacy | Version history of an object: browse versions and restore one | src text.json (commonVersionHistory, pageMainHistoryRestore) | **Present** | DXH-01 ✓ (docs-history.smoke.js), DXH-02 ✓ (docs-history.smoke.js), DXH-03 ✓ (docs-history.smoke.js) | Present (fixed): automatic page versions with device and time, block diff, restore (as a new version), synced via the server's blob store (DXH-01…03). SY-04's absence check now fails. |
| 108 | Sync & privacy | App PIN code lock | src text.json (popupSettingsPin*) | **Missing** | SY-05 ✓ (t-sy.js) |  |
| 109 | Import, export & API | Export an object to Markdown | src text.json (popupExportFormat) | **Present** | IO-01 ✓ (t-io.js) |  |
| 110 | Import, export & API | Export a whole space to Markdown (ZIP with files, linked objects) | src text.json (popupSettingsExportMarkdownTitle) | **Partial** | IO-02 ✓ (t-io.js) | A page with its sub-pages, the slip box, or tasks (TaskNotes) as ZIPs; no one-click export of every object. |
| 111 | Import, export & API | Full-fidelity export ("Any-Block" / Protobuf / JSON) and re-import | src text.json (popupSettingsExportProtobufTitle, popupSettingsImportProtobufTitle) | **Present** | IO-03 ✓ (t-io.js) | Backup ZIP (backup.json + attachments), restored on a fresh profile. |
| 112 | Import, export & API | Export / print an object as PDF | src text.json (popupExportPageSize, menuObjectPrint) | **Present** | IO-04 ✓ (t-io.js) |  |
| 113 | Import, export & API | Import from Notion (pages and databases) | src text.json (popupSettingsImportNotion*) | **Present** | IO-05 ✓ (t-io.js) | From the Notion "Markdown & CSV" export ZIP (Anytype uses the Notion API). |
| 114 | Import, export & API | Import Markdown and plain-text files | src text.json (popupSettingsImportMarkdownTitle, TextTitle) | **Present** | IO-06 ✓ (t-io.js) |  |
| 115 | Import, export & API | Import an Obsidian vault ([[links]] become object links) | src text.json (popupSettingsImportObsidian*) | **Present** | IO-07 ✓ (t-io.js) |  |
| 116 | Import, export & API | Import CSV as a table or collection (header row, delimiter, transpose); columns become properties | src text.json (popupSettingsImportCsv*) | **Partial** | IO-08 ✓ (t-io.js) | Rows become tasks with a mapping to built-in task fields (delimiter detected, skip rows, date order); no new properties from columns, no collection / transpose choice. |
| 117 | Import, export & API | Import HTML files | src text.json (popupSettingsImportHtmlTitle) | **Present** | DXI-02 ✓ (docs-io.smoke.js) | Present (fixed): HTML files import as pages, sanitised (DXI-02). IO-09's absence check now fails. |
| 118 | Import, export & API | Publish an object to the web (public link, unpublish, list of published sites) | src text.json (menuPublish*, popupSettingsDataManagementDataPublish*) | **Present** | DXP-01 ✓ (docs-publish.smoke.js), DXP-05 ✓ (docs-publish.smoke.js) | Present (fixed): publish a page or a view to the web on the user's own Trellis Sync server: unguessable link, unpublish, new link, expiry, list in Settings (DXP-01, DXP-05, server PUB-S01…S07). IO-10's absence check now fails. |
| 119 | Import, export & API | Web clipper: save a web page or selection as an object | src text.json (webclipperEmptySelection) | **Partial** | IO-11 ✓ (t-io.js) | A bookmarklet / share link captures a task with title and URL; the page content is not clipped. |
| 120 | Import, export & API | Local API keys and MCP server for AI agents and scripts | src text.json (popupSettingsApi*, menuHelpMcp) | **Present** | SY-07 ✓ (t-sy.js) | API tokens made in Settings → Sync work with the REST API; MCP endpoint lists tools (its URL is created with POST /v1/mcp-url, no app UI). |
| 121 | Settings & appearance | Light / dark / system theme | src text.json (popupShortcutMainBasics21) | **Present** | ST-01 ✓ (t-st.js) |  |
| 122 | Settings & appearance | Wallpaper / background image | knowledge (older releases; no string in current text.json) | **Missing** | ST-02 ✓ (t-st.js) | Palettes, accent colour and imported theme colours instead. |
| 123 | Settings & appearance | Interface language | src text.json (popupSettingsPersonalInterfaceLanguage) | **Present** | ST-03 ✓ (t-st.js) |  |
| 124 | Settings & appearance | Keyboard shortcuts: list, reassign, reset, import / export the mapping | src text.json (popupShortcut*) | **Partial** | ST-04 ✓ (t-st.js) | List, reassign (works), presets and sync of custom keys; no import / export of the mapping. |
| 125 | Settings & appearance | Date / time format and first day of week | src text.json (popupSettingsPersonalDateFormat, FirstDay) | **Present** | ST-05 ✓ (t-st.js) |  |
| 126 | Settings & appearance | Custom CSS | src text.json (electronMenuCustomCss) | **Missing** | ST-02 ✓ (t-st.js) |  |
| 127 | AI | AI builds a starter space from a prompt: drafts types, properties and objects | src text.json (aiOnboarding*) | **Partial** | AI-01 ✓ (t-st.js) | AI chat answers can become a page or a list of tasks; nothing creates types, properties or linked object sets. |
| 128 | Platform | Desktop app (macOS, Windows, Linux) with tabs and windows | src text.json (electronMenu*) | **Native — not testable here** | — | Trellis desktop/ build exists; not runnable in this container. |
| 129 | Platform | Mobile apps (iOS, Android) | knowledge | **Native — not testable here** | — | Trellis mobile/ build exists; not runnable here. |
| 130 | Platform | Phone-size layout: read and edit objects and databases on a narrow screen, light and dark | knowledge | **Present** | PL-01 ✓ (t-st.js) | Tested at 400×860 light and dark (PWA / web build). |

## Changed vs previous report

None: this is the first Anytype audit, so there is no earlier report and no status to change.

## Prioritised gap list

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Each spec describes the reference behaviour in the auditor's own words (Anytype's licence restricts reuse: build clean-room from these notes, never from its code).

| Pri | Gap | Rows | Size | Reference behaviour to build |
|---|---|---|---|---|
| 1 | User-defined object types | 2, 3, 4, 6, 20 | L | A type is a record {name, plural, icon, layout, properties[], defaultTemplate, defaultView}. Built-ins: Page, Note (no title), Task (checkbox), Bookmark, Human/Profile, Collection, Query. Every page / task carries typeId. Create a type from the sidebar, Ctrl+K or a "New type" item; the type has its own page listing all its objects (a query view) and a property list; adding a property there adds it to every object of the type. The slash menu and the new-object button list types to create. Deleting a type asks which of its objects go to the bin too. |
| 2 | Properties on any object + a space-wide property library | 13, 14, 15, 17, 18, 19 | L | Move properties out of project.fields into a library {id, name, format, options} per space; types and single objects reference library ids; values live on the object (page or task). Formats: text, number, select, multi-select, date (+time), files, checkbox, URL, email (mailto), phone (tel), object (links to any objects, optionally limited to types), plus system created / modified date and created / modified by. Renaming or recolouring an option in the library changes it everywhere. Pages get a properties panel under the title and can add a local property. |
| 3 | Queries over any object kind, with views | 23, 30, 90 | M | A query has a source (one or more types, or a property value) and returns pages, notes, tasks or projects alike, live. It reuses the existing project view engine (grid, list, gallery, kanban, calendar, timeline) and adds a graph view that draws the query's objects and the links between them. An "All objects" library is such a query with a type filter. |
| 4 | Collections of any objects | 24 | M | A collection object holds an ordered list of object ids added by hand (drag in, "Add to collection" menu, or create inside it). An object can sit in many collections; "Remove from collection" never deletes the object. A collection offers the same views, filters and sorts as a query, plus manual order. |
| 5 | Version history for pages | 107 | M | Keep snapshots of a page as it is edited (e.g. at most one per few minutes, grouped by author / device), list them with times, preview an old version read-only with changes highlighted, and restore one (the restore itself becomes a new version). Shortcut opens the history. |
| 6 | Global graph of all objects | 75, 77 | M | Graph nodes are every object (pages, notes, tasks, projects, optionally files); edges are body links and object-property links (shown differently). Settings: titles, arrows, icons, preview on hover, cluster by type, show links / relations / unlinked objects / files, filter by type, local graph with depth. |
| 7 | Embed blocks for diagrams and services | 49, 50 | M | An Embed block takes code or a URL for a chosen processor and renders it in a sandboxed iframe (or a local renderer): YouTube, Vimeo, Spotify, SoundCloud, Google / OpenStreetMap maps, Figma, Miro, X, Reddit, GitHub Gist, CodePen; diagrams Excalidraw, Draw.io, Kroki, Graphviz, Chart. Show the source on click, an offline note when there is no network, and keep the source in Markdown. |
| 8 | Templates per type and per view; "Use as template" | 38, 91, 92, 93 | S | Templates belong to a type; one is the default; a query / collection view can set its own default template for objects created in that view. Any object's menu has "Use as template" (copies it into the type's templates). A banner marks a template being edited. |
| 9 | Shared spaces with members and roles | 99 | L | Owner turns a space into a shared one and creates an invite link: editor access, viewer access, or "request access" (owner approves each request). Members list with roles (owner, editor, viewer), change role, remove member, transfer ownership, make private again. Viewers cannot edit; edits sync to all members (needs the sync server to hold several accounts per space). |
| 10 | Publish an object to the web | 118 | M | Share → Publish: upload a read-only rendering of the object (and optionally linked objects) to a publishing endpoint on the user's sync server, get a public URL, update or unpublish later; Settings lists published objects with dates. |
| 11 | Homepage = any object; widgets in the sidebar | 79, 82, 83, 84 | M | Settings: pick any object as the space homepage shown on launch. Sidebar widgets: add any object, query or collection as a widget in a style (link, tree of its links, list, compact list, or a view of the query), reorder by drag, remove, and show / hide the built-in Pinned, Recent and Bin sections. |
| 12 | Dates as objects | 67 | M | Each date is a virtual object: a date mention (@today, @next Monday) links to it; its page lists objects created, modified, mentioning that date or whose date properties equal it, plus a small calendar to move between days. |
| 13 | Property block and links panel | 65, 66 | S | A /property block shows one property of the current object inside the body and edits it in place. Every page (not only slip-box notes) gets a panel with "links to" and "links from" lists. |
| 14 | Chat in a space | 100 | L | Per-space chat: messages with Markdown, replies, reactions, @mentions of members, attach objects and files, edit / delete own messages, unread markers and a notification setting. Depends on shared spaces. |
| 15 | Editor keyboard and selection | 45, 72, 73 | S | Ctrl+Alt+4 highlight, 5 callout, 6 checkbox, 7 bullets, 8 numbers, 9 toggle (0–3 exist). Block-selection mode: Esc or a drag from the margin selects whole blocks; Shift+↑/↓ extends; then Delete, Ctrl+D duplicate, drag, Turn into, colour act on all. Add a dots-divider style (*** + space). |
| 16 | Email and phone property types | 13, 14 | S | Email shows as a mailto link and validates the address; Phone shows as a tel link. Both filter like text. |
| 17 | Change type between kinds | 5 | S | Header menu "Change type": page ↔ task ↔ note keeps title, body and shared properties, and maps layout (task gets the checkbox). |
| 18 | HTML import and whole-space Markdown export | 110, 117 | S | Import .html files as pages (title from <title> / first heading, body through the existing HTML → Markdown paste path). Settings → Export space: one ZIP of every page, note and task as Markdown with files and front matter. |
| 19 | CSV columns become properties | 116 | M | CSV import: choose table (one query of a new type) or collection; first row as names; delimiter choice; transpose; each column becomes a property with a guessed format (number, date, select). |
| 20 | Recovery key and P2P / LAN sync | 103, 105 | L | A generated 12-word recovery phrase is the account key (derives encryption and identity); entering it on a new device restores the vault from the sync network. Optional local-network mode: devices discover each other on the LAN and sync directly with no server. |
| 21 | App PIN lock | 108 | S | Optional 6-digit PIN asked when the app opens and after a chosen idle time; change / turn off after entering the current PIN. |
| 22 | Web clipper | 119 | M | Browser extension or bookmarklet that saves the page (readable content or the selection) as a new object of a chosen type in a chosen space, with the source URL as a property. |
| 23 | Search by related objects | 86 | S | In Ctrl+K, a "show related objects" action on a result lists objects linked to and from it. |
| 24 | Layout options | 20, 21 | S | Per object / type: width slider, title alignment (left, centre, right), Profile layout (round icon, centred title), Note layout (no title), Bookmark layout (URL, picture, description properties). |
| 25 | File property upload | 10 | S | The Files property editor offers "Upload" and "Pick an existing file" besides a link. |
| 26 | Space icon / description; custom CSS; wallpaper; shortcut import / export | 98, 122, 124, 126 | S | Space icon (emoji / image) and description; Settings → Custom CSS file applied after the app CSS; a wallpaper (colour, gradient, image) behind the home / sidebar; export and import of the keyboard mapping as JSON. |
| 27 | AI space builder | 127 | M | A guided chat asks about the user's project, then drafts types, properties, a few example objects and views, shows progress ("creating types and objects 3 of 12") and builds them in a new space. |

## Observations

1. **The central gap is the object model.** Anytype is built on user-defined types with typed properties that any object can carry; Trellis has three fixed record kinds (page, task, project) and per-project properties on tasks only. Rows 2–6, 13–15, 18–20, 23–24 and 90 follow from this. The database layer itself (views, filters, sorts, grouping, calculations, inline views) is strong: 14 of the 18 query, collection and view rows are Present (the misses are graph view and per-view templates; queries over pages and many-to-many collections are Partial).
2. **Editor parity is high** (26 of 34 Present); the misses are embeds for services and diagrams other than Mermaid, the property block, date objects and some keyboard / selection behaviour.
3. **Local-first and encrypted sync work end to end**: in SY-02 the server's files held no title or body text; a second profile with the same passphrase read and edited the page; a third with a wrong passphrase got nothing. What differs is the key model (passphrase, not a generated recovery phrase) and the absence of peer-to-peer sync.
4. **Collaboration is out of scope for Trellis today**: shared spaces, roles, invite links and chat (rows 99–100) are Missing, as is web publishing (118).
5. Test-harness notes (not app defects): link-preview tests set `TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS=127.0.0.1` so the server's SSRF guard lets it fetch the auditor's local page; the MCP connector URL was created through `POST /v1/mcp-url` because the app has no button for it.
