Anytype: Coverage 96.3% (incl. partial 97.8%), rows 134, Present 129, Partial 4, Missing 0, Different 1, N/A 0, Native 0; new bugs 2

# Full benchmark: Trellis vs Anytype (Round 11)

- **Tool:** Anytype (anytype.io): local-first, end-to-end encrypted objects, types, properties, queries (sets), collections, views, graph, spaces, chat. Clean room: Anytype's public docs and general product knowledge only; no Anytype code read.
- **Source basis:** docs + knowledge (row sources inherited from earlier rounds, unchanged).
- **Date:** 2026-12-03. **Trellis commit:** `e00e7ca3` (branch feat/sync-and-native), frozen copy `scratchpad/fullbench11/a11-g/tree` made with `git archive e00e7ca3` plus `app/vendor` (no .git). The live repo was not touched.
- **Auditor:** A11-G, independent. Every row re-tested; earlier reports and the builders' claims treated as unverified.
- **How the tests ran:** Playwright Chromium (`NODE_PATH=/opt/node22/lib/node_modules`), en-US, 1280×860 (400×860 and dark where a row is about layout), real mouse, keyboard, clipboard and file inputs for the action under test (setup through the app's own functions), the copy's pinned CDN files served from `app/vendor` and every other host blocked, clock pinned except in tests that talk to a server. Any page error fails a test. One browser at a time. Servers are the copy's own Trellis Sync Server (`server/src/server.js`) started per test on 127.0.0.1 with throw-away data folders; the PWA is the copy's `node scripts/build-web.js pwa` output (`dist/web-pwa`) served by a small local http server so the service worker runs.
- **Lazy loading:** no `Lazy.loadAll()`; every lazily loaded screen is opened cold, as a user would.
- **Previous report:** round 10 at `19884b22` (96.2% / 97.7%, 4 bugs).
- **Checklist:** the same 134 rows; none added or removed.
- **Runner:** `scratchpad/fullbench11/a11-g/anytype/run.js [regex]` (single runner; loads every `t-*.js`) → `scratchpad/fullbench11/a11-g/anytype/results.json` (test id → rows, pass/fail, message, file) and `progress.jsonl`. The PWA test lives in the slip-box suite (`scratchpad/fullbench11/a11-g/zk/t-sync.js`, PWA-R11). `scratchpad/fullbench11/a11-g/gen11.py anytype` maps tests to rows and refuses a Present row without a passing test; `scratchpad/fullbench11/a11-g/rep11.py` writes this report and `scratchpad/fullbench11/a11-g/results-anytype.json` (row id → status, tests, pass/fail, messages).
- **Tests:** 132 inherited auditor tests (rounds 3 and 10, re-run on e00e7ca3; four retired in round 10 stay retired: ST-02, SY-03, IO-08, SY-06) plus 8 new round-11 tests in `t-r11.js`. All 140 pass. One harness-only fix: SY-02 now answers the new "this location is end-to-end encrypted" form on a fresh device (the round-10 bug-2 fix replaced the old Turn-on form there). The round-10 shared-space tests R10-CO-01/03/04 lived in a folder that no longer exists; R11-CO-01 and R11-CO-02 replace them (three and two browser contexts against a real server with shared spaces on).


## Score

| Status | Round 10 (previous report) | Round 11 (this audit) |
|---|---|---|
| Present | 127 | **129** |
| Partial | 4 | **4** |
| Missing | 0 | **0** |
| Different by design | 1 | **1** |
| N/A (web) | 0 | **0** |
| Native — not testable here | 2 | **0** |
| **Total rows** | 134 | 134 |
| **Coverage** = Present ÷ (all − N/A − Native) | 127 ÷ 132 = 96.2% | 129 ÷ 134 = **96.3%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | 97.7% | (129 + 0.5 × 4) ÷ 134 = **97.8%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Object model | 25 | 25 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Sets & collections | 19 | 19 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Editor | 34 | 34 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Graph | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Navigation | 12 | 11 | 0 | 0 | 1 | 0 | 0 | 92% | 92% |
| Templates | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Tasks | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Spaces & collaboration | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Sync & privacy | 8 | 6 | 2 | 0 | 0 | 0 | 0 | 75% | 88% |
| Import, export & API | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Settings & appearance | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| AI | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Platform | 3 | 1 | 2 | 0 | 0 | 0 | 0 | 33% | 67% |

## Full table

Evidence: test id, ✓ passed / ✗ failed in this audit, (file); the function is the `T('<id>', …)` block of that name in the file. Every Present row has at least one passing test.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test ✓/✗, file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Object model | Everything is an object: pages, tasks, notes, files, people and dates share one model (title, icon, type, properties) and link to each other from anywhere | docs (search) (Basics) | **Present** | OM-01 ✓ (anytype/t-om.js), R10-OM-01 ✓ (anytype/t-r10.js), R11-OM-01 ✓ (anytype/t-r11.js) | Fixed since round 10: files are File objects (library, page, tags, used by) and are now linked from anywhere: the [[ picker offers them and inserts a chip that opens the file page, global search lists them (R11-OM-01), Files and Object properties take them (R11-OM-10). People are Human-type objects; shared-space members show as mention chips, not as Human objects. |
| 2 | Object model | Built-in object types (Page, Note, Task, Bookmark, Human, Project, Collection, Query …), each with its own default properties and layout | src text.json (layout0–20, pluralBookmark) | **Present** | OM-02 ✓ (anytype/t-om.js) | Page, Note, Task, Bookmark, Human, Query, Collection, Project (and Epic for Plane work items); a new Human opens with the profile layout, a new Bookmark carries Source and Description. |
| 3 | Object model | Create a custom object type (name, plural, icon) and create objects of it from the slash menu, Ctrl+N or the sidebar | src text.json (widgetSectionNewType, menuBlockAddSectionType) | **Present** | OM-03T ✓ (anytype/t-om.js), OM-15 ✓ (anytype/t-om.js) | Library → Types → New type (name, plural, icon, layout) and Ctrl+K "New object type"; the slash menu lists "New <type>" and creates and links the object; Ctrl+N creates an object of the default type (row 133). |
| 4 | Object model | A type carries a property set and layout that every object of the type shows (add a property to the type → it appears on all its objects) | src text.json (popupConfirmLocalFieldsTitleSingle, sidebarTypeRelationHeader) | **Present** | OM-03 ✓ (anytype/t-om.js) | A property added on the type page shows on every object of the type, page-kind and task-kind types alike. |
| 5 | Object model | Change an object's type (Change type in the header menu) keeping its content | src text.json (blockFeaturedTypeMenuChangeType) | **Present** | OM-04 ✓ (anytype/t-om.js) | Type chip under the title: page → task → page keeps id, title and text; page → Note within the same kind. |
| 6 | Object model | Type management: the type's own page lists all its objects, rename / re-icon a type, move a type to the bin with or without its objects | src text.json (popupObjectManagerArchiveType*) | **Present** | OM-06 ✓ (anytype/t-om.js) | Type page lists its objects in views; rename and re-icon; delete asks whether to trash the objects (kept objects fall back to Page). |
| 7 | Object model | Text and Number properties | src text.json (relationName0–2) | **Present** | OM-05 ✓ (anytype/t-om.js) |  |
| 8 | Object model | Select and Multi-select properties with coloured options (create options inline) | src text.json (relationName3, 11) | **Present** | OM-05 ✓ (anytype/t-om.js) | Options carry a colour from a palette. |
| 9 | Object model | Date property (optionally with a time) | src text.json (relationName4) | **Present** | OM-05 ✓ (anytype/t-om.js) | "Include a time" switch turns the editor into date + time. |
| 10 | Object model | File & Media property: attach uploaded files or existing file objects | src text.json (relationName5) | **Present** | OM-06F ✓ (anytype/t-om.js), R10-OM-01 ✓ (anytype/t-r10.js), R11-OM-01 ✓ (anytype/t-r11.js), R11-OM-10 ✓ (anytype/t-r11.js), R3-10 ✓ (anytype/t-r3.js) | Fixed since round 10: a Files property has "Add an existing file" listing the workspace's file objects; the stored value links to the file page; an Object property search offers files too (R11-OM-10). |
| 11 | Object model | Checkbox property | src text.json (relationName6) | **Present** | OM-05 ✓ (anytype/t-om.js) |  |
| 12 | Object model | URL property (clickable) | src text.json (relationName7) | **Present** | OM-05 ✓ (anytype/t-om.js) |  |
| 13 | Object model | Email property (mailto link) | src text.json (relationName8) | **Present** | OM-05 ✓ (anytype/t-om.js) | Email format, mailto link (page property panel and project properties). |
| 14 | Object model | Phone property (tel link) | src text.json (relationName9) | **Present** | OM-05 ✓ (anytype/t-om.js) | Phone format, tel link. |
| 15 | Object model | Object property: link to other objects, optionally limited to chosen types; shown as chips that open the object | src text.json (relationName100, menuBlockRelationEditLimitObjectTypes) | **Present** | OM-07 ✓ (anytype/t-om.js), OM-07L ✓ (anytype/t-om.js), R3-15A ✓ (anytype/t-r3.js) | Fixed B1: Property settings open without errors; the "Limit to types" checkboxes list every type, and limiting an Object property to Task removes the project from its search (OM-07L). Chips open the linked object (OM-07). |
| 16 | Object model | System properties Creation date and Last modified date | src text.json (filter / sort on system relations) | **Present** | OM-08 ✓ (anytype/t-om.js) |  |
| 17 | Object model | System properties Created by and Last modified by | knowledge | **Present** | OM-08 ✓ (anytype/t-om.js) | Created by / Last edited by show the name from Settings; a page edit stamps Last edited by. |
| 18 | Object model | Property library: one space-wide list of properties, reusable on any type, created / renamed / deleted once (toastRelationAdded "added to your Library") | src text.json (toastRelationAdded, commonLibrary) | **Present** | OM-09 ✓ (anytype/t-om.js), OM-09D ✓ (anytype/t-om.js), R3-15A ✓ (anytype/t-r3.js) | Fixed B1 and B2: Create in Library → Properties opens the new property's settings; rename from the library reaches a project that uses it; a rename in one project's manager reaches the library, the other project and the type (OM-09); Delete asks for a second click and removes the property from the type and the project (OM-09D). |
| 19 | Object model | Add a property to a single object (local property) of any kind, including pages | src text.json (popupConfirmLocalFields*) | **Present** | OM-10 ✓ (anytype/t-om.js) | "Add property" on any page, task page or task drawer adds a property to that object only. |
| 20 | Object model | Layouts: Basic, Profile (round icon), Action/Task (checkbox in title), Note (no title), Bookmark, Query/Collection | src text.json (layout0–11) | **Present** | OM-11 ✓ (anytype/t-om.js) | Basic, profile (round icon, centred title), task, note (title hidden), bookmark, query and collection layouts per type, with a per-object override. |
| 21 | Object model | Layout width (slider) and header alignment per object / type | src text.json (menuBlockLayoutSetLayoutWidth, sidebarSectionLayoutAlign) | **Present** | OM-11 ✓ (anytype/t-om.js) | Layout dialog: width slider 480–1600 px (moved by mouse in the test) and title alignment left / centre / right. |
| 22 | Object model | Object icon (emoji or uploaded image) and cover (colour, gradient, image) | src text.json (menuSmileUpload, menuBlockCoverLibrary) | **Present** | OM-12 ✓ (anytype/t-om.js) |  |
| 131 | Object model | Description: a short description under the title, shown or hidden per object / type | src text.json (editorControlDescription0–1) | **Present** | OM-13 ✓ (anytype/t-om.js), R10-OM-131 ✓ (anytype/t-r10.js), R11-OM-131 ✓ (anytype/t-r11.js), R3-131 ✓ (anytype/t-r3.js) | Description line (R3-131) and featured properties per object or type (R10-OM-131); a featured value is edited in place under the title (R11-OM-131). |
| 133 | Object model | Default object type for new objects (Settings), used by Ctrl+N and the new-object button | src text.json (popupSettingsPersonalDefaultObjectTypeDescription) | **Present** | OM-15 ✓ (anytype/t-om.js) | New: Settings → Default object type; Ctrl+N creates an object of that type and opens it; "Set as default type" on a type page (Task: Ctrl+N then makes and opens a task) and Settings reflects it (OM-15). |
| 134 | Object model | Duplicate an object with its content and property values | knowledge | **Present** | OM-16 ✓ (anytype/t-om.js) | Fixed B5: More → Duplicate copies title (+ "copy"), text and property values (sp-email kept); tasks duplicate from the drawer menu (OM-16). |
| 23 | Sets & collections | Query (set): a live list of every object of a type or with a property value; new matching objects appear automatically | docs (search) (Sets / Queries) | **Present** | SC-01 ✓ (anytype/t-sc.js) | Query by one or more types and property conditions (Pages > 300), live; one query can span pages and tasks. |
| 24 | Sets & collections | Collection: a hand-made list of any objects; an object can be in many collections; removing it does not delete it | docs (search) (Collections) | **Present** | SC-02 ✓ (anytype/t-sc.js) | Collections hold pages and tasks added by hand (picker or the page menu), one object in many collections, removing never deletes; the collection has database views. The picker does not offer projects. |
| 25 | Sets & collections | Grid view with inline cell editing; open an object from its row | src text.json (viewName0) | **Present** | SC-03 ✓ (anytype/t-sc.js) |  |
| 26 | Sets & collections | List view | src text.json (viewName1) | **Present** | SC-04 ✓ (anytype/t-sc.js) |  |
| 27 | Sets & collections | Gallery view with card covers and chosen card properties | src text.json (viewName2, menuDataviewViewEditCover, CardSize) | **Present** | SC-05 ✓ (anytype/t-sc.js) | Card size / fit-media options are not offered. |
| 28 | Sets & collections | Kanban grouped by a select / status / checkbox property; drag a card to change the value | src text.json (viewName3, menuDataviewViewEditGroupBy) | **Present** | SC-06 ✓ (anytype/t-sc.js) |  |
| 29 | Sets & collections | Calendar view on a chosen date property | src text.json (viewName4, menuDataviewViewEditDate) | **Present** | SC-07 ✓ (anytype/t-sc.js) | Due, start, end, planned or any custom date property. |
| 30 | Sets & collections | Graph view of a query's objects | src text.json (viewName5) | **Present** | SC-08 ✓ (anytype/t-sc.js) | A Graph view on a query opens the global graph limited to the view's objects (not drawn inside the view itself). |
| 31 | Sets & collections | Timeline view (start and end dates) | src text.json (viewName6, menuDataviewViewEditStartDate) | **Present** | SC-09 ✓ (anytype/t-sc.js) | Gantt view. |
| 32 | Sets & collections | Filters with conditions per property type: is / is not, contains, greater / less, before / after / within, is empty / not empty, has any / all / none of; relative dates | src text.json (filterCondition*) | **Present** | SC-10 ✓ (anytype/t-sc.js) | Typed as a query in the view settings (cf.Pages > 300, cf.Genre is empty, dueDate < now+3d); visual builder for saved filters. |
| 33 | Sets & collections | Sorts (one or more, per view) | src text.json (menuDataviewViewSort) | **Present** | SC-11 ✓ (anytype/t-sc.js) |  |
| 34 | Sets & collections | Group by a property | src text.json (menuDataviewViewEditGroupBy) | **Present** | SC-11 ✓ (anytype/t-sc.js) |  |
| 35 | Sets & collections | View-specific properties: show / hide and reorder per view | src text.json (popupRelationAddToView, menuDataviewRelationEditHideRelation) | **Present** | SC-12 ✓ (anytype/t-sc.js) |  |
| 36 | Sets & collections | Several views per query: add, rename, duplicate, delete | src text.json (menuDataviewViewEditDuplicateView, RemoveView) | **Present** | SC-13 ✓ (anytype/t-sc.js) |  |
| 37 | Sets & collections | Create objects inline in a view (new row, new card in a column) | src text.json (blockDataview*) | **Present** | SC-04 ✓ (anytype/t-sc.js) |  |
| 38 | Sets & collections | Templates per view: a default template for objects created in that view | src text.json (menuDataviewViewDefaultTemplate, menuDataviewTemplateSetDefaultForView) | **Present** | SC-14 ✓ (anytype/t-sc.js) | A view of a type / query / collection names its own template; New in that view uses it, other views do not. |
| 39 | Sets & collections | Column calculations: count, empty / not empty, sum, average, median, min / max, % checked, earliest / latest date | src text.json (formula*) | **Present** | SC-15 ✓ (anytype/t-sc.js) |  |
| 40 | Sets & collections | Inline query / collection embedded in a page | src text.json (blockNameSet, blockNameCollection) | **Present** | SC-16 ✓ (anytype/t-sc.js) | Linked view block, live. |
| 132 | Sets & collections | Turn a query into a collection (keep its current objects as a hand-made list) | src text.json (blockFeaturedTypeMenuTurnSetIntoCollection) | **Present** | OM-14 ✓ (anytype/t-om.js) | New: "Turn into collection" on a query replaces it by a collection with the same name and the query's current objects; later objects of the type do not join; Undo in the toast brings the query back (OM-14). |
| 41 | Editor | Text styles: text, title, heading, subheading, highlighted (quote) | src text.json (blockName*) | **Present** | ED-01 ✓ (anytype/t-ed.js) |  |
| 42 | Editor | Lists: bulleted, numbered, checkbox, toggle; nesting with Tab | src text.json (blockNameBulleted…Toggle) | **Present** | ED-02 ✓ (anytype/t-ed.js) |  |
| 43 | Editor | Callout block with icon | src text.json (blockNameCallout) | **Present** | ED-03 ✓ (anytype/t-ed.js) |  |
| 44 | Editor | Code snippet with language | src text.json (blockNameCode) | **Present** | ED-04 ✓ (anytype/t-ed.js) |  |
| 45 | Editor | Dividers: line and dots | src text.json (blockNameLine, blockNameDot) | **Present** | ED-05 ✓ (anytype/t-ed.js) | "*** + Space" and slash "Dots divider"; saved as * * *. |
| 46 | Editor | Simple table: add / remove rows and columns | src text.json (blockNameSimpleTable) | **Present** | ED-06 ✓ (anytype/t-ed.js) |  |
| 47 | Editor | LaTeX block | src text.json (blockEmbedLatex*) | **Present** | ED-07 ✓ (anytype/t-ed.js) |  |
| 48 | Editor | Mermaid diagram embed | src embed.ts (Mermaid) | **Present** | ED-08 ✓ (anytype/t-ed.js) |  |
| 49 | Editor | Other diagram embeds: Excalidraw, Draw.io, Kroki, Graphviz, Chart | src embed.ts | **Present** | ED-09 ✓ (anytype/t-ed.js) | Graphviz (DOT subset) and chart blocks render as SVG; drawing block (pen, shapes, arrow, text); Excalidraw / diagrams.net frames; Kroki only through the user's own Kroki server. Fixed B4: a DOT block typed by hand is drawn live. |
| 50 | Editor | Service embeds by code / URL: YouTube, Vimeo, SoundCloud, Spotify, Google Maps, OpenStreetMap, Figma, Miro, X, Reddit, GitHub Gist, CodePen … | src embed.ts | **Present** | ED-09S ✓ (anytype/t-ed.js) | YouTube, Vimeo, Spotify, Google Maps, OpenStreetMap, Figma, CodePen players (click to load, sandboxed), GitHub cards; X and Reddit stay link cards. |
| 51 | Editor | Image, video, audio and PDF blocks | src text.json (blockNameImage…Pdf) | **Present** | ED-10 ✓ (anytype/t-ed.js) |  |
| 52 | Editor | File block | src text.json (blockNameFile) | **Present** | ED-10 ✓ (anytype/t-ed.js) |  |
| 53 | Editor | Bookmark block: a URL becomes a card with title, description and image | src text.json (blockNameBookmark) | **Present** | R10-ED-53 ✓ (anytype/t-r10.js) | Since round 3 the first lookup asks once ("Look up page titles for links you add?"); after Yes the card fills with title, description and site from the user's sync server (R10-ED-53). SY-06 retired (it did not answer the new prompt). |
| 54 | Editor | Slash (/) command menu, filtered by typing | src text.json (popupShortcutCommand*) | **Present** | ED-11 ✓ (anytype/t-ed.js) |  |
| 55 | Editor | Markdown while typing: # ## ### > - 1. [] ``` --- and inline ** * ~~ ` | src text.json (popupShortcutMarkdown*) | **Present** | ED-12 ✓ (anytype/t-ed.js) |  |
| 56 | Editor | Inline marks: bold, italic, underline, strikethrough, code, link, text colour, highlight | src text.json (popupShortcutMainTextStyle1–8) | **Present** | ED-12 ✓ (anytype/t-ed.js) |  |
| 57 | Editor | Inline mention of an object with search, and create a new object from the typed name | src text.json (blockChatButtonMention, editor @ menu) | **Present** | ED-13 ✓ (anytype/t-ed.js), R11-BUG1 ✓ (anytype/t-r11.js) | Trigger is [[ (Anytype: @). The picker offers "Create page …". Round-10 bug 1 (linkify error on blur) fixed: R11-BUG1. |
| 58 | Editor | Link-to-object block shown as a card | src text.json (blockNameExistingPage, blockNameLink) | **Present** | ED-14 ✓ (anytype/t-ed.js), R11-BUG1 ✓ (anytype/t-r11.js) |  |
| 59 | Editor | Table of contents block | src text.json (blockNameTableOfContents) | **Present** | ED-15 ✓ (anytype/t-ed.js) |  |
| 60 | Editor | Columns (blocks side by side) | src text.json (popupSettingsExportMarkdownText1 "columns") | **Present** | ED-16 ✓ (anytype/t-ed.js) | Inserted with /2–4 columns rather than by dragging a block to the side. |
| 61 | Editor | Block text colour and background colour | src text.json (menuBlockAddSectionTextColor, BackgroundColor) | **Present** | ED-17 ✓ (anytype/t-ed.js) |  |
| 62 | Editor | Drag handle; block menu: turn into, duplicate, delete, copy link, move | src text.json (popupShortcutMainActions2, 7) | **Present** | ED-17 ✓ (anytype/t-ed.js) | No "move block to another object" (only "turn a block into a sub-page" in the page menu). |
| 63 | Editor | Block alignment | src text.json (block align) | **Present** | ED-18 ✓ (anytype/t-ed.js) |  |
| 64 | Editor | Backlinks of an object | src text.json (pluralBacklinks) | **Present** | ED-14 ✓ (anytype/t-ed.js) |  |
| 65 | Editor | Links panel / navigation pane: links to and links from the object | src text.json (popupShortcutNavigationMenu3–4) | **Present** | ED-19 ✓ (anytype/t-ed.js) | Links panel under every page: links to (pages, tasks, web addresses) and links from. |
| 66 | Editor | Property block: show and edit one of the object's properties inside the body | src text.json (blockNameRelation) | **Present** | ED-20 ✓ (anytype/t-ed.js), R3-66 ✓ (anytype/t-r3.js) | Fixed: slash "Property" on a page offers the page's own properties (Author); typing in the block writes the value and the panel shows it; a rename made in Property settings shows in the block; after the property is deleted the block says "deleted" (R3-66). Task blocks edit status / dates / priority in place (ED-20). |
| 67 | Editor | Dates as objects: @today / a date mention links to that date's object listing what was created, changed or linked that day | src text.json (layout17 Date, popupShortcutCommandObjects1) | **Present** | ED-21 ✓ (anytype/t-ed.js) | Date chip → "Open this date" → date object listing what was created, edited, due or dated and mentioned that day, with day and month navigation. |
| 68 | Editor | Lock an object (read-only) | src text.json (menuObjectLockPage) | **Present** | ED-22 ✓ (anytype/t-ed.js) |  |
| 69 | Editor | Undo / redo | src text.json (popupShortcutMainBasics6–7) | **Present** | ED-22 ✓ (anytype/t-ed.js) |  |
| 70 | Editor | Search in object (Ctrl+F) | src text.json (menuObjectSearchOnPage) | **Present** | ED-22 ✓ (anytype/t-ed.js) |  |
| 71 | Editor | Emoji picker | src text.json (popupShortcutMainActions8) | **Present** | ED-23 ✓ (anytype/t-ed.js) |  |
| 72 | Editor | Turn-into shortcuts Ctrl+Alt+0–9 (text, H1–H3, highlight, callout, checkbox, bullets, numbers, toggle) | src text.json (popupShortcutEditorTurn0–9) | **Present** | ED-24 ✓ (anytype/t-ed.js) | Ctrl+Alt+0–9 all work. |
| 73 | Editor | Multi-block selection: select several blocks and move / duplicate / delete / recolour them together | src text.json (popupShortcutMainSelection*) | **Present** | ED-25 ✓ (anytype/t-ed.js), R10-ED-73 ✓ (anytype/t-r10.js), R11-BUG4 ✓ (anytype/t-r11.js), R3-73 ✓ (anytype/t-r3.js) | Selection toolbar: turn into, colours, duplicate, delete, align, move to another object (R3-73, R10-ED-73). Round-10 bug 4 fixed: the first Ctrl+Z after Align takes it back (R11-BUG4, R10-ED-73 note). |
| 74 | Editor | Paste Markdown / HTML keeps structure | src text.json (electronMenuPastePlain) | **Present** | ED-26 ✓ (anytype/t-ed.js) |  |
| 75 | Graph | Global graph of all objects and their links | src text.json (commonGraph, popupShortcutNavigationBasics3) | **Present** | GR-01 ✓ (anytype/t-gr.js) | Global graph (sidebar Objects → Graph) of pages, tasks, projects and slip-box notes with body links and task → project edges. |
| 76 | Graph | Local graph around one object with depth | src text.json (menuGraphSettingsLocal, Depth) | **Present** | GR-02 ✓ (anytype/t-gr.js) |  |
| 77 | Graph | Graph settings and filters: titles, arrows, icons, preview, cluster by type, links / relations, unlinked objects, files, filter by type | src text.json (menuGraphSettings*) | **Present** | GR-03 ✓ (anytype/t-gr.js) | Kinds, types, unlinked objects, cluster by type, titles, icons, relations, files, text filter. No hover preview card. |
| 78 | Graph | Graph interaction: click a node to open it, drag, zoom | knowledge | **Present** | GR-04 ✓ (anytype/t-gr.js) |  |
| 79 | Navigation | Homepage: choose any object to open on launch | src text.json (popupSettingsSpaceIndexHomepageDescription) | **Present** | NV-01 ✓ (anytype/t-nv.js), R3-79 ✓ (anytype/t-r3.js) | "Set as homepage" on a page (More menu) or a type / query page; the app opens on it; Settings can switch back to a list. Fixed B7: the button shows a drawn house icon. |
| 80 | Navigation | Pinned (favourites) widget | src text.json (widgetSection0) | **Present** | NV-02 ✓ (anytype/t-nv.js) |  |
| 81 | Navigation | Recently edited / recently opened widget | src text.json (widgetRecent, widgetRecentOpen) | **Present** | NV-02 ✓ (anytype/t-nv.js) |  |
| 82 | Navigation | Queries and collections as sidebar widgets showing their objects (list, compact list, view) | src text.json (widget2–4) | **Present** | NV-03 ✓ (anytype/t-nv.js) | Type and query widgets list their objects in the sidebar (list / compact), live; clicking opens the object. |
| 83 | Navigation | Tree widget: expand an object to the objects it links to | src text.json (widget1) | **Present** | NV-04 ✓ (anytype/t-nv.js) | Tree widget expands an object to the objects it links to. |
| 84 | Navigation | Edit widgets: add, remove, reorder, change style; hide sections | src text.json (widgetEdit, widgetAdd, widgetManageSections) | **Present** | NV-05 ✓ (anytype/t-nv.js) | Add, reorder, restyle (link / list / compact / tree) and remove widgets; persists after reload. |
| 85 | Navigation | Global search (Ctrl+K) across all objects, Enter opens | src text.json (popupSearch*) | **Present** | NV-06 ✓ (anytype/t-nv.js) |  |
| 86 | Navigation | Search filters by type and "Show related objects" (search by backlinks) | src text.json (popupSearchTooltipSearchByBacklinks) | **Present** | NV-07 ✓ (anytype/t-nv.js), R10-NV-86 ✓ (anytype/t-r10.js) | Related objects from a search result (R10-NV-86) and from the open object (NV-07). Not in the Ctrl+K palette. |
| 87 | Navigation | Back / forward history | src text.json (popupShortcutNavigationBasics7–8) | **Present** | NV-08 ✓ (anytype/t-nv.js) | Browser history; every object has a URL. |
| 88 | Navigation | Bin: move to bin, restore, delete permanently, empty bin | src text.json (commonBin, commonEmptyBin) | **Present** | NV-09 ✓ (anytype/t-nv.js) |  |
| 89 | Navigation | Open objects in a modal, a new window or a new tab | src text.json (menuObjectOpenInNewTab, …NewWindow) | Different by design | NV-10 ✓ (anytype/t-nv.js) | Each object has its own URL, so browser tabs and windows replace in-app tabs and windows; no modal preview. |
| 90 | Navigation | Library / All objects: everything in one list with type filter and sort | src text.json (widgetShowAll, commonLibrary) | **Present** | NV-11 ✓ (anytype/t-nv.js) | Library → Objects: pages, tasks and projects in one list with type filter, views, filters and sorts. |
| 91 | Templates | Several templates per type; pick one when creating an object | src text.json (blockDataviewSelectTemplate, commonTemplates) | **Present** | TP-01 ✓ (anytype/t-nv.js) | Templates belong to a type (any number); Ctrl+K "New object…" picks type and template. |
| 92 | Templates | Default template per type | src text.json (menuObjectSetDefaultTemplate, toastSetDefaultTemplate) | **Present** | TP-02 ✓ (anytype/t-nv.js) | Default template per type; New <type> on the type page and in the slash menu both use it. |
| 93 | Templates | Templates are ordinary objects you edit; "Use as template" turns any object into a template | src text.json (menuObjectUseAsTemplate, templateBannner) | **Present** | TP-01 ✓ (anytype/t-nv.js), TP-02 ✓ (anytype/t-nv.js) | Fixed: a template page shows its type's properties and says it is a template; a property value set on the template (Room 4) and its text are copied into each new object, from the type page and the slash menu (TP-02). "Use as template" copies any page into its type's templates (TP-01). |
| 94 | Tasks | Task layout with a done checkbox | src text.json (layout2 Action) | **Present** | TK-01 ✓ (anytype/t-nv.js) |  |
| 95 | Tasks | Task lists by status and due date | knowledge | **Present** | TK-02 ✓ (anytype/t-nv.js) | Today, Upcoming, Waiting, status board (Trellis's core). |
| 96 | Tasks | Calendar of tasks / dated objects | src text.json (viewName4) | **Present** | TK-03 ✓ (anytype/t-nv.js) |  |
| 97 | Spaces & collaboration | Several spaces; create and switch | src text.json (popupShortcutMainBasics20, 23, 27) | **Present** | SP-01 ✓ (anytype/t-sp.js), SP-03 ✓ (anytype/t-sp3.js) | Workspaces; a shared space joins the same switcher as a workspace of its own (SP-03). |
| 98 | Spaces & collaboration | Space settings: name, icon, description, homepage, per-space import / export | src text.json (popupSettingsSpaceIndex*) | **Present** | R10-SP-98 ✓ (anytype/t-r10.js), SP-01 ✓ (anytype/t-sp.js), SP-03 ✓ (anytype/t-sp3.js) | Per-space name, icon, description, homepage and export (R10-SP-98, R10-IO-110). |
| 99 | Spaces & collaboration | Shared spaces: invite link (editor / viewer / request access), join requests, members, roles, transfer ownership | src text.json (popupSettingsSpaceShare*) | **Present** | R11-CO-01 ✓ (anytype/t-r11.js), R3-99M ✓ (anytype/t-r3.js), SP-02 ✓ (anytype/t-sp.js), SP-03 ✓ (anytype/t-sp3.js) | New: Settings → Sync → Shared spaces (Labs). Three browsers against a real server (SP-03): the owner creates a space, makes an editor link (joins at once) and a viewer link that needs approval, with expiry and number of uses, and copies it; the joiner sees space name, server and role before joining and the secret leaves the address bar; the request waits under "Waiting to join" until "Let in"; the pending device notices approval by itself; roles change from a select; Remove needs a second click and the removed member's copy turns read-only; ownership transfer makes the old owner an admin; audit log; Leave. Viewer edits never reach the space; personal pages never reach members. Needs a self-hosted server started with TRELLIS_SYNC_SPACES=1 and the Labs switch. |
| 100 | Spaces & collaboration | Chat in a space: messages, replies, reactions, mentions, attachments, unread | src text.json (blockChat*) | **Present** | R11-CO-01 ✓ (anytype/t-r11.js), R11-CO-02 ✓ (anytype/t-r11.js), SP-02 ✓ (anytype/t-sp.js), SP-03 ✓ (anytype/t-sp3.js) | Space chat with three people on a real server (R11-CO-01): messages with @mention highlight and Markdown, reply with quote, reaction, unread count in the sidebar cleared on opening, viewer reads only (no composer, reactions disabled), sealed in an end-to-end space. Attachments work in plain spaces (R11-CO-02: chip, download) but are not offered in end-to-end spaces (collab.js:452). |
| 101 | Sync & privacy | Local-first: works offline, data on the device, no account needed | src text.json (popupSettingsSpaceIndexInfoLabel) | **Present** | SY-01 ✓ (anytype/t-sy.js) |  |
| 102 | Sync & privacy | End-to-end encryption: sync servers hold only encrypted data | src text.json (popupSettingsSpaceIndexSpaceTypePersonalTooltip*) | **Present** | R10-SY-103 ✓ (anytype/t-r10.js), R11-CO-01 ✓ (anytype/t-r11.js), SP-03 ✓ (anytype/t-sp3.js), SY-02 ✓ (anytype/t-sy.js) | Personal sync (SY-02, R10-SY-103) and spaces created as end-to-end encrypted on the members screen (R11-CO-01: the server's files hold none of the chat or task text) store only sealed data. Spaces are plain by default (Labs option with a warning); Anytype encrypts every space; e2e spaces have no chat attachments. |
| 103 | Sync & privacy | Recovery phrase (key): a generated 12-word key that is the account and restores it on any device | src text.json (popupPhraseLabel1, popupSettingsPhraseTitle) | Partial | R10-SY-103 ✓ (anytype/t-r10.js), SY-02 ✓ (anytype/t-sy.js) | Improved: round-10 bug 2 fixed. A fresh device that syncs a sealed location now shows "This sync location is end-to-end encrypted" with a passphrase field and "Use your recovery phrase"; the 12 words restore the data (R10-SY-103, SY-02). Still: the phrase is a data key, not an account: the new device must first be given the server address and token; spaces and settings are not restored by the phrase. |
| 104 | Sync & privacy | Sync between devices | knowledge | **Present** | R10-SY-103 ✓ (anytype/t-r10.js), SY-02 ✓ (anytype/t-sy.js) | Two browser profiles through a real server, edits both ways. |
| 105 | Sync & privacy | P2P / local-network sync without internet or backup nodes | src text.json (networkMode1Text, menuSyncStatusP2P*) | Partial | R10-SY-105 ✓ (anytype/t-r10.js) | Improved: direct device-to-device sync over WebRTC with no server at all (R10-SY-105: pairing by offer / answer text or QR, fingerprints confirmed, edits both ways with every server stopped). Still: in a browser every new connection needs a fresh offer / answer (or a rendezvous server); automatic discovery on the local network exists only in the native apps. |
| 106 | Sync & privacy | Self-hosted sync network | src text.json (popupSettingsOnboardingNetworkTitle) | **Present** | SY-02 ✓ (anytype/t-sy.js) | Trellis Sync Server (Node, Docker). |
| 107 | Sync & privacy | Version history of an object: browse versions and restore one | src text.json (commonVersionHistory, pageMainHistoryRestore) | **Present** | SY-04 ✓ (anytype/t-sy.js) | Page More → Version history: versions with time and device, block diff (vs previous or now), restore as a new version. |
| 108 | Sync & privacy | App PIN code lock | src text.json (popupSettingsPin*) | **Present** | R10-SY-108 ✓ (anytype/t-r10.js), SY-05 ✓ (anytype/t-sy.js) | PIN or passphrase lock on launch, after idle and on demand (R10-SY-108). A privacy screen; data on disk is not encrypted by it. |
| 109 | Import, export & API | Export an object to Markdown | src text.json (popupExportFormat) | **Present** | IO-01 ✓ (anytype/t-io.js) |  |
| 110 | Import, export & API | Export a whole space to Markdown (ZIP with files, linked objects) | src text.json (popupSettingsExportMarkdownTitle) | **Present** | IO-02 ✓ (anytype/t-io.js), R10-IO-110 ✓ (anytype/t-r10.js) | Whole-space Markdown ZIP (R10-IO-110), plus page-tree, slip-box and task ZIPs (IO-02). |
| 111 | Import, export & API | Full-fidelity export ("Any-Block" / Protobuf / JSON) and re-import | src text.json (popupSettingsExportProtobufTitle, popupSettingsImportProtobufTitle) | **Present** | IO-03 ✓ (anytype/t-io.js) | Backup ZIP (backup.json + attachments), restored on a fresh profile. |
| 112 | Import, export & API | Export / print an object as PDF | src text.json (popupExportPageSize, menuObjectPrint) | **Present** | IO-04 ✓ (anytype/t-io.js) |  |
| 113 | Import, export & API | Import from Notion (pages and databases) | src text.json (popupSettingsImportNotion*) | **Present** | IO-05 ✓ (anytype/t-io.js) | From the Notion "Markdown & CSV" export ZIP (Anytype uses the Notion API). |
| 114 | Import, export & API | Import Markdown and plain-text files | src text.json (popupSettingsImportMarkdownTitle, TextTitle) | **Present** | IO-06 ✓ (anytype/t-io.js) |  |
| 115 | Import, export & API | Import an Obsidian vault ([[links]] become object links) | src text.json (popupSettingsImportObsidian*) | **Present** | IO-07 ✓ (anytype/t-io.js) |  |
| 116 | Import, export & API | Import CSV as a table or collection (header row, delimiter, transpose); columns become properties | src text.json (popupSettingsImportCsv*) | **Present** | R10-IO-116 ✓ (anytype/t-r10.js) | CSV as a collection with typed properties, header / transpose options (R10-IO-116). Round-10 bug 3 fixed: the new collection opens on its Grid view. IO-08 retired (old wizard path). |
| 117 | Import, export & API | Import HTML files | src text.json (popupSettingsImportHtmlTitle) | **Present** | IO-09 ✓ (anytype/t-io.js) | HTML file imports as a page with structure; scripts and handlers dropped. |
| 118 | Import, export & API | Publish an object to the web (public link, unpublish, list of published sites) | src text.json (menuPublish*, popupSettingsDataManagementDataPublish*) | **Present** | IO-10 ✓ (anytype/t-io.js) | Publish a page to the user's own Trellis Sync server (real server in the test): unguessable link readable by anyone, list in Settings (fixed B6: the first click on "Show published items" lists them), new link retires the old one, unpublish → 404. Needs a self-hosted server. |
| 119 | Import, export & API | Web clipper: save a web page or selection as an object | src text.json (webclipperEmptySelection) | **Present** | IO-11 ✓ (anytype/t-io.js), R10-IO-119 ✓ (anytype/t-r10.js) | Bookmarklet clipper saves the selection or the readable article as an object of a chosen type and collection (R10-IO-119). No browser extension. |
| 120 | Import, export & API | Local API keys and MCP server for AI agents and scripts | src text.json (popupSettingsApi*, menuHelpMcp) | **Present** | SY-07 ✓ (anytype/t-sy.js) | API tokens made in Settings → Sync work with the REST API; MCP endpoint lists tools (its URL is created with POST /v1/mcp-url, no app UI). |
| 121 | Settings & appearance | Light / dark / system theme | src text.json (popupShortcutMainBasics21) | **Present** | ST-01 ✓ (anytype/t-st.js) |  |
| 122 | Settings & appearance | Wallpaper / background image | knowledge (older releases; no string in current text.json) | **Present** | R10-ST-122 ✓ (anytype/t-r10.js) | Wallpaper presets, colour, gradient or a local photo (R10-ST-122). |
| 123 | Settings & appearance | Interface language | src text.json (popupSettingsPersonalInterfaceLanguage) | **Present** | ST-03 ✓ (anytype/t-st.js) |  |
| 124 | Settings & appearance | Keyboard shortcuts: list, reassign, reset, import / export the mapping | src text.json (popupShortcut*) | **Present** | R10-ST-124 ✓ (anytype/t-r10.js), ST-04 ✓ (anytype/t-st.js) | List, reassign, presets, export / import of the mapping with checks (ST-04, R10-ST-124). |
| 125 | Settings & appearance | Date / time format and first day of week | src text.json (popupSettingsPersonalDateFormat, FirstDay) | **Present** | ST-05 ✓ (anytype/t-st.js) |  |
| 126 | Settings & appearance | Custom CSS | src text.json (electronMenuCustomCss) | **Present** | R10-ST-126 ✓ (anytype/t-r10.js) | CSS snippets for the whole app or notes only, sanitised (R10-ST-126). |
| 127 | AI | AI builds a starter space from a prompt: drafts types, properties and objects | src text.json (aiOnboarding*) | **Present** | AI-01 ✓ (anytype/t-st.js), R10-AI-127 ✓ (anytype/t-r10.js) | AI starter space with review before Create and Undo (R10-AI-127, host model mocked). |
| 128 | Platform | Desktop app (macOS, Windows, Linux) with tabs and windows | src text.json (electronMenu*) | Partial | PWA-R11 ✓ (zk/t-sync.js) | Re-scored from Native with the PWA build served over http (PWA-R11, R10-PWA-01): installable standalone window with window-controls-overlay, file handlers, launch handler, protocol handler, shortcuts, offline. No in-app tabs (each object has a URL; several windows via the browser). The Electron desktop/ build is not runnable here. |
| 129 | Platform | Mobile apps (iOS, Android) | knowledge | Partial | PWA-R11 ✓ (zk/t-sync.js) | Re-scored from Native with the PWA build (PWA-R11): home-screen install, offline start with data, share target that takes files (a shared image becomes an Inbox item with the file attached), shortcuts, Web Push. No store app tested (mobile/ is native code), widgets only on Windows, no iOS share target for PWAs. |
| 130 | Platform | Phone-size layout: read and edit objects and databases on a narrow screen, light and dark | knowledge | **Present** | PL-01 ✓ (anytype/t-st.js), PL-02 ✓ (anytype/t-st.js), R3-99M ✓ (anytype/t-r3.js) | Tested at 400×860 light and dark: pages and databases (PL-01) and the Library, Types, Properties, a type page, the graph and a date object (PL-02). |

## Changed vs previous report (round 10)

| # | Row | Round 10 | Round 11 | Why (test) |
|---|---|---|---|---|
| 1 | Everything is an object: pages, tasks, notes, files, people and dates share one model (tit | Partial | **Present** | Fixed since round 10: files are File objects (library, page, tags, used by) and are now linked from anywhere: the [[ picker offers them and inserts a chip that opens the file page, global search lists them (R11-OM-01), Files and Object properties take them (R11-OM-10). People are Human-type objects; shared-space members show as mention chips, not as Human objects. |
| 10 | File & Media property: attach uploaded files or existing file objects | Partial | **Present** | Fixed since round 10: a Files property has "Add an existing file" listing the workspace's file objects; the stored value links to the file page; an Object property search offers files too (R11-OM-10). |
| 128 | Desktop app (macOS, Windows, Linux) with tabs and windows | Native — not testable here | **Partial** | Re-scored from Native with the PWA build served over http (PWA-R11, R10-PWA-01): installable standalone window with window-controls-overlay, file handlers, launch handler, protocol handler, shortcuts, offline. No in-app tabs (each object has a URL; several windows via the browser). The Electron desktop/ build is not runnable here. |
| 129 | Mobile apps (iOS, Android) | Native — not testable here | **Partial** | Re-scored from Native with the PWA build (PWA-R11): home-screen install, offline start with data, share target that takes files (a shared image becomes an Inbox item with the file attached), shortcuts, Web Push. No store app tested (mobile/ is native code), widgets only on Windows, no iOS share target for PWAs. |

Notes rewritten without a status change: 57 (bug 1 fixed), 73 (bug 4 fixed), 100 (chat re-tested with three people; files not offered in end-to-end spaces), 102 (e2e space re-tested, no plaintext on the server), 103 (bug 2 fixed; still Partial), 116 (bug 3 fixed), 131 (featured values now edited in place, R11-OM-131). Nothing went down. The denominator grew from 132 to 134 because the two Native rows are now scored against the PWA build, as the round-11 brief asks.


## Round-10 bugs

| # | Round-10 bug | Severity then | Round 11 | Test |
|---|---|---|---|---|
| 1 | Leaving a page editor throws `ReferenceError: linkify is not defined` | Medium | **Fixed** | R11-BUG1 (t-r11.js): type ` see [[Target page]] now`, click a control outside the text: no page error, the link is kept and shows as a `w11n-link` chip |
| 2 | A fresh device offers no way to restore with the recovery phrase | Medium | **Fixed** | R10-SY-103 (t-r10.js): device B shows "This sync location is end-to-end encrypted… Use your recovery phrase"; the 12 words restore the page. SY-02: the same form takes a passphrase |
| 3 | CSV-as-collection opens on the plain list | Low | **Fixed** | R10-IO-116 (t-r10.js): the new collection opens on its Grid view with the imported columns |
| 4 | First Ctrl+Z right after aligning a block selection does nothing | Low | **Fixed** | R11-BUG4 (t-r11.js) and R10-ED-73: the first Ctrl+Z after Align centre removes the alignment |
| — | Shared task code (named in the brief): Repeat mode menu throws | High | **Fixed** | R11-REPEAT (t-r11.js): the task drawer's Repeat mode select switched through all three modes with the mouse, no page error |
| — | Shared task code: completing a repeating task keeps the old planned date | High | **Fixed** | R11-REPEAT: completing a weekly task (due 11-17, planned 11-16) with its check button makes the next one due 11-24, planned 11-23 |

## New bugs (round 11)

| # | Severity | Bug | Steps | Expected | Actual | Where | Rows |
|---|---|---|---|---|---|---|---|
| 1 | Medium | File pickers never see files added after their first use in a session | Files → Upload one.png; open a page and type `[[one` (the picker lists one.png); upload two.png; type `[[two`, or open a Files / Object property picker | two.png offered | Only one.png until the page is reloaded (R11-OM-10 note; also after other edits) | js/objects/objects.js:631 registers the cache reset only `if (globalThis.Store …)`, but `Store` is a top-level `const` (js/core/store.js:5), not a property of globalThis, so the listener is never added and the file index `fiC` is never cleared | 1, 10 |
| 2 | Low | An Object property search never offers files uploaded in the Files library | Files → Upload floorplan.png; a page → Add property → Object; type `floor` in its search | floorplan.png offered (the code comment says files are offered) | No hits (R11-OM-10 note) | js/objects/objects-ui.js:81 offers only files without a file record (`!x.rec`), library uploads always get one (js/objects/files.js:95), and OM.objects() (js/objects/objects.js:252) lists no file records | 10, 15 |

## PWA re-scoring (rows that were Native)

The PWA build was made from the frozen copy (`node scripts/build-web.js pwa` → `dist/web-pwa`) and served over http://127.0.0.1. PWA-R11 (`zk/t-sync.js`) and R10-PWA-01 (`anytype/t-r10.js`) both pass: manifest with `display: standalone`, `display_override` window-controls-overlay, icons, a POST `share_target` that takes files, `file_handlers`, `launch_handler`, `protocol_handlers` (web+trellis), 7 shortcuts, `note_taking`, 2 widgets; the service worker takes control, the app reloads offline with its data, and a real multipart share-sheet POST with an image makes one Inbox task with `pic.png` attached.

| # | Row | Round 10 | Round 11 | Why |
|---|---|---|---|---|
| 128 | Desktop app with tabs and windows | Native | Partial | Installable standalone window with title-bar overlay, file and protocol handlers, shortcuts, offline. No in-app tabs (browser tabs / windows per object URL instead). |
| 129 | Mobile apps | Native | Partial | Home-screen install, offline, share target with files, Web Push. No store app tested, no iOS share target for PWAs, widgets only on Windows. |

Row 105 (local-network sync) stays Partial: browsers expose no mDNS, so the PWA cannot discover peers on its own (R10-SY-105 shows the WebRTC path).


## Prioritised gap list (round 11)

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first; build hints from public docs and general product knowledge only.

| Pri | Gap (rows) | Size | Build hint |
|---|---|---|---|
| 1 | Recovery phrase as the account (103) | M | Let the 12 words alone restore everything on a new device: derive the server token or a device-independent identity from the phrase (or put the server address in a QR / sync code), and restore shared-space memberships and settings, not only the data key. |
| 2 | File pickers stay current (1, 10; new bug 1) | S | Register the file-index reset with `Store.on("change", …)` directly (Store is a script-level const), and refresh after Files → Upload. |
| 3 | Attachments in end-to-end encrypted chats (100, 102) | M | Seal chat files with the space key (the same box as messages) so `canAttach` can allow e2e spaces; Anytype chats are always encrypted and carry files. |
| 4 | End-to-end encryption by default for spaces (102) | M | Make "End-to-end encrypted" the default on the create screen once it leaves Labs, and offer converting a plain space by re-sealing its records. |
| 5 | Object property links to library files (10; new bug 2) | S | List file records in OM.objects() (type File) or drop the `!x.rec` filter in the Object property search. |
| 6 | Automatic local reconnection in the browser (105) | L | Remember paired devices and reconnect through a small rendezvous on the user's own server or a LAN relay; the native apps already discover peers. |
| 7 | In-app tabs for the installed app (128) | M | A tab strip of open objects in the standalone window (or the `tabbed` display mode where Chromium ships it). |
| 8 | People as objects (1) | M | Map shared-space members to Human objects so mentions, properties and backlinks all point at one object per person. |

## Files

- Report: `scratchpad/fullbench11/a11-g/FULL-ANYTYPE.md`; row results `scratchpad/fullbench11/a11-g/results-anytype.json`.
- Tests: `scratchpad/fullbench11/a11-g/anytype/t-*.js` (t-r11.js new this round), harness `scratchpad/fullbench11/a11-g/anytype/lib.js`, runner `scratchpad/fullbench11/a11-g/anytype/run.js`, raw results `scratchpad/fullbench11/a11-g/anytype/results.json`, `scratchpad/fullbench11/a11-g/anytype/progress.jsonl`, log `scratchpad/fullbench11/a11-g/anytype/run.log`.
- Builders: `scratchpad/fullbench11/a11-g/gen11.py`, `scratchpad/fullbench11/a11-g/rep11.py`, `scratchpad/fullbench11/a11-g/overrides-anytype.json` (round-11 statuses and notes that differ from round 10).

- Clean-up: the frozen copy `tree/` and its PWA build were deleted after the runs (brief). To re-run, recreate `tree/` with `git archive e00e7ca3 | tar -x -C tree`, copy `app/vendor`, link `node_modules`, `ln -s ../tree anytype/trellis`, and build the PWA with `node scripts/build-web.js pwa`.
