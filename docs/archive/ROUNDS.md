# Round history of the split grab-bag files

Restructure step 3 (docs/RESTRUCTURE-PLAN.md, section 3.1 item 8) splits each round-named grab-bag file into named
feature files. The numbered round history that headed each one is kept here, unchanged, under the file's old name.
scripts/codemap-areas.json notes the source of each new file.

## `app/js/edgeless-r2.js`

```text
/* Edgeless whiteboards, round-2 additions (prefix edg; FULL-AFFINE 65, 59, 64, 126, 171) — js/edgeless-r2.js.
 * Clean-room from the auditor's specs (AFFiNE behaviour only). CONTRACT.md "Edgeless whiteboards".
 *   - Frame pictures in pages: the block [[frame:<pageId>~<frameId>]] (slash "Frame picture") draws that frame of a board as
 *     a live, read-only picture (R.svgOf: the export renderer, sanitised by R.svgSafe, shown as an <img>), captioned with
 *     the frame's title; it redraws when the board changes; a click opens the board focused on the frame.
 *   - Notes: "Split note" (a note's own Markdown, at a block boundary) and a page order (note.po) shown as numbers with
 *     the "Page order" switch; "Move earlier / later in page order"; "Add the notes to the page in this order".
 *   - Web embeds on the canvas: an embed element with {url} (the docs wave's allow-list, js/notes/docs-embeds.js providerOf):
 *     a card that loads the provider's player only after a click, in the same sandboxed iframe.
 *   - AI on the canvas (selection menu): summarise the selected text into a sticky, expand a mind-map node into children,
 *     turn stickies into a list.
 *   - Quick connect: four arrows around one selected shape, sticky or note: a click adds a copy of it on that side joined
 *     by a connector; dragging an arrow draws a connector to the element released on. */
```

## `app/js/docs-r2.js`

```text
/* Docs, round-2 additions (prefix dxr; FULL-AFFINE 40, 22, 170, 102, 96, 9, 167, 164, 135). Clean-room from the auditor's
 * specs (AFFiNE behaviour only). CONTRACT.md "Docs and sharing wave".
 *   - Peek view: Ctrl/Cmd-click a linked doc (mention chip or wiki link) opens it in a centred overlay editor (Open, Open in
 *     a new tab, Close); edits write to that page.
 *   - Synced doc, editable: a whole-page embed (![[Page]]) gets "Edit": the source page's editor mounts inside the block
 *     and writes to the source; "Done" goes back to the live read-only view.
 *   - Linked-doc view switch: hovering a page mention in a page shows Inline / Card / Embed, which rewrite its token
 *     ([[page:id|T]] inside text, alone on its line, or ![[page:id|T]]).
 *   - Info under the title (collapsed): created, updated, created by, words, backlinks and outgoing links.
 *   - The journal page lists the docs created and updated that day, with a link to the date page.
 *   - Code blocks: line-number and wrap toggles in the code bar; Settings → Editor: default code language, line numbers,
 *     wrap and the width of new pages.
 *   - More → Export as PNG: the page (title and blocks, pictures included) drawn on a canvas at 2× as one long PNG. */
```

## `app/js/plane-r2.js`

```text
/* Plane, round-2 additions (prefix plr, strings plx.*; FULL-PLANE 28, 116/117, 144, 143, 93, 94, 142). Plane is AGPL-3.0:
 * behaviour from its documentation only, no code copied. CONTRACT.md "Plane".
 *   - Required properties per work-item type (project.itemTypes[].required = [field ids], set in project settings):
 *     AFDB.requiredMissing(task) lists the empty ones; the form view refuses to save without them; an item missing one
 *     shows "Missing required: …" in its panel.
 *   - Pull requests: the sync server fetches them (POST /v1/integrations/prs, SSRF-safe) when there is one; js/plane/importers.js pages past
 *     100 and checks every 15 minutes while the app is open.
 *   - Settings → Notifications: per event (state change, property change, comment, mention, assignment) in-app and e-mail
 *     switches; e-mail goes through the sync server (follow e-mails, batched every 15 minutes, src/integrations.js).
 *   - Status updates on cycles and projects: on track / at risk / off track with text, reactions and comments, newest
 *     first; the latest status is a badge on cycle cards and project pages, and a Home widget lists them.
 *   - Home: a quick-links widget (add, edit, delete, reorder, open in a new tab) and dashboard widgets bound to a saved filter
 *     or a project (number, bar or pie by state, priority, assignee, label or project).
 *   - Project pages: pages with projectId; a Pages strip and page list on the project, "New page in this project", and a
 *     page's "Move to project…". */
```

## `app/js/wave12-ui.js`

```text
/* Trellis wave 12, builder C: views and integrations (prefix w12u). Tests: test/wave12-ui.smoke.js (W12U-xx),
 * server/test/w12-sources.test.js. Closes round-9 audit rows (docs/benchmarks/FULL-*.md):
 *
 *  1. In-row editor placement (Mindwtr 295 / A37, Things gap 7). The placement fix lives in js/ui-extra.js placeEditor (it
 *     re-measures after later render hooks and when the list or the editor changes size). Here: in the Things look the
 *     in-place editor is a compact card (title, notes, checklist, When, Deadline, tags) with "All fields" for the full editor.
 *  2. AppFlowy: duplicate a database view (js/projects/project-pages.js Manage views), per-column Wrap text in grids (js/projects/database.js
 *     Columns popover; view.nowrap {colKey: true}), archive / unarchive mentions with an Archived tab (js/wave9-ai.js), an area
 *     page ("space": its projects and pages, page.areaId) with Duplicate area (projects with their tasks, pages with their
 *     sub-pages), code blocks and images inside table cells (js/wave9-ui.js W9UTable, js/notes/editor.js table toolbar).
 *  3. Jira: the sync server reads Mindwtr's props.description (server/src/app.js); worklog uploads from a web page go through
 *     the sync server (POST /v1/integrations/sources/worklog, server/src/integrations.js, SSRF-safe fetch) instead of
 *     calling Jira directly. The Trellis apps (native fetch) keep calling Jira directly.
 *  4. Vikunja look: label pills in each label's colour (readable text colour), no Trellis P1–P4 chip next to "! Urgent".
 *  5. Calendar week view: the "Plan next actions" panel shows its first 50 actions (js/calendar/calendar.js), which took the week
 *     view with 10,000 tasks from ~0.85 s to ~0.2 s. Issue providers ClickUp, Trello and Nextcloud Deck on the GX.SOURCES
 *     contract (these hosts answer no browser CORS requests for tokens, so web pages run them on the sync server).
 *  6. Big projects: ticking a task / quick add with 10,000 tasks — the sidebar is drawn right after the view once it is slow
 *     (js/core/ui-base.js renderSideSoon), the phone tab bar no longer builds the whole nav catalogue, and the light-row fill after
 *     a re-render reads boxes by binary search (js/wave11-perf.js).
 * API (tests): W12U {card, areaPage, dupArea, worklogViaServer, providers, test}. */
```

## `app/js/wave13-e.js`

```text
/* Round 10 clean-room wave E (prefix w13e, strings w13e.*), loaded on first use through js/core/ui-base.js lzJS / w13e / w13eh.
 * CONTRACT.md "Wave 13 E".
 *   E2 ctxStep(): the weekly review's optional Contexts step (S.settings.reviewContexts, step id "contexts", between
 *      "waiting" and "projects"; the step list is js/review/flows.js STEPS.weekly). Each context with open next actions, in the
 *      Contexts page order (allContexts), with its next actions; contexts in S.settings.contexts without any are listed
 *      collapsed with 0. Rows: complete / open / ⋯ as everywhere, plus Move to… (another context or a project), Someday,
 *      Trash. "Looks good" collapses a context for the rest of this review (in memory, per review start).
 *   E4 moveGuard(to) → Promise<boolean>: before sync moves to another destination (to = {provider} or {server}), the
 *      attachments whose files are neither on this device nor at the new destination are listed (task or project, file
 *      name) with "Continue without these files" / Cancel. Continue keeps every record and marks those `missing:
 *      "sync-move"` (the drawer line is js/core/ui-base.js); Cancel → false (the caller keeps the old destination). Nothing
 *      missing → true without a dialog. Nothing is ever deleted. */
```

## `app/js/wave11-sec.js`

```text
/* Trellis wave 11 security pass, app side (prefix w11x). Tests: test/wave11-sec.smoke.js (W11X-xx), test/wave11-sec.test.js.
 * Threat model and the list of mitigations: docs/SECURITY-MODEL.md.
 *
 *  1. One HTML sanitiser for everything rendered from Markdown or HTML (window.TrellisSanitize.html): DOMPurify when it
 *     loaded, then an allow-list walker that also works offline (tags, attributes, URL schemes; data-* only where a caller
 *     allows them, so pasted HTML can't carry the app's own data-act="…" buttons); js/notes/pages.js uses it when
 *     DOMPurify is missing. notesMarkdownHTML (notes, comments, AI answers and chat, Markdown previews) gets a final scrub
 *     (scrubHTML) that removes whatever can act on its own and keeps its renderers' rich markup; since red-team round 2 it
 *     also removes <style>, keeps only allow-listed inline CSS (TrellisSafe.css) and quiets remote media (TrellisSafe.quietMedia).
 *  2. A DOM safety net: a MutationObserver strips inline event handlers, javascript:/vbscript:/data:text/html URLs, stray
 *     iframes, <object>/<embed> with unsafe sources, and late <base>/<meta http-equiv> from anything the app renders
 *     (transclusions, link-preview cards, imported Notion / Obsidian pages and plug-in dialogs included). Plug-in frames
 *     in #oxPluginHost (sandbox="allow-scripts", no same origin) are left alone. Inside rendered notes and AI answers it
 *     also removes <style>, unsafe inline CSS and remote media preloads.
 *  3. Secrets never shown or logged: the AI key, the sync passphrase, server and API tokens the app sends (learned from its
 *     own requests, kept in memory only) and well-known key shapes are redacted from toasts, status messages, console
 *     output and the debug log.
 *  4. Sync warnings: files left out because encryption is on and they were plain or rolled back (js/sync/sync.js) show a toast.
 *  5. Settings → Sync: "Change sync passphrase" (key rotation, SyncEnc.rotate in js/sync/sync.js).
 */
```

## `app/js/wave10-ui.js`

```text
/* Trellis wave-10 UI fixes from the round-7 audits (docs/benchmarks/FULL-*.md), prefix w10u. Clean-room: behaviour from the
 * products' public docs and general knowledge (Mindwtr feature map, AppFlowy, TickTick, Things 3); nothing copied from
 * Mindwtr or Vikunja (AGPL). Test ids W10U-xx (test/wave10-ui.smoke.js).
 *   1. Settings search (Mindwtr A24): a search box on the Settings pages, and settings in Ctrl/Cmd+K. Choosing a result
 *      opens its category, scrolls to the setting and highlights it.
 *   2. Time format 12-hour / 24-hour, independent of the language (Mindwtr A27): settings.timeFormat "12" | "24" (unset =
 *      follow the language). Applied to every time Trellis shows through Date#toLocale*String (fmtTime, calendar, rows,
 *      drawer, history…).
 *   3. Show task age in rows (Mindwtr A26): settings.showTaskAge adds "12 days old" to open task rows.
 *   4. Save-failure banner with Try again (Mindwtr A31) instead of a passing toast; it stays until a save works again.
 *   5. Select mode: changing lists clears the selection (Mindwtr A15 note).
 *   6. Export selected as CSV saves a file in a plain browser (Mindwtr A30).
 *   7. Lunar dates in the calendar use the UI language's numbers outside Chinese (TickTick #116 / gap 9).
 *   8. Pasting several lines into an inline new-task field (project sections, list / table / board "add" rows, the
 *      Add-a-subtask box) offers "Add N tasks", like the quick-add box (TickTick gap 8, Things gap 9).
 *   9. Project cover drawn above the project title (AppFlowy row 40).
 *  (The task-drawer table toolbar fix, AppFlowy bug 3, is in js/notes/editor.js tableBar.) */
```

## `app/js/wave9-ui.js`

```text
/* Trellis wave-9 UI fixes from the round-6 audits (docs/benchmarks/FULL-*.md), prefix w9u. Clean-room: behaviour from the
 * products' public docs and general knowledge (AppFlowy, Things 3, TickTick, Super Productivity, Mindwtr docs); nothing copied
 * from AppFlowy, Mindwtr or Vikunja (AGPL). Test ids W9U-xx (test/wave9-ui.smoke.js).
 *   1. Render fixes: the Feed view shows a new post at once; a view setting changed while another field keeps focus (board
 *      Group by while "+ Add a card" is focused) re-renders at once, keeping that field's text and caret; navigating in
 *      code while the caret is in a page editor shows the new page (go() blurs the editor first).
 *   2. Command palette: ↑ ↓ / Enter reach the Pages group (Enter opens the highlighted page); Quick Open (Ctrl/Cmd+O) lists
 *      pages. (The grid ← fix is a one-line exclusion in js/mindwtr-gaps.js pane navigation.)
 *   3. Editor pop-ups (callout icon / colour, link, colour menus) no longer close when a pending save re-renders the drawer
 *      or page right after typing.
 *   4. Phone layout: pages drop the block-handle gutter at ≤ 520 px.
 *   5. Calendar chips (database calendar view): a real mouse drag moves the chip (pointer-driven drag with a native
 *      drag-and-drop fallback).
 *   6. Block-editor tables: drag column edges to resize (widths kept in a `<!-- trellis:table widths=… -->` comment line
 *      right before the pipe table — documented in js/notes/editor.js STORAGE FORMAT), drag rows / columns by their grip to reorder, simple blocks inside
 *      cells (bullets, to-dos, line breaks, stored as `<br>`-separated "- " / "- [ ] " lines inside the cell).
 *   7. Project cover banner (colour, gradient or image, like pages).
 *   8. Quick tour: time tracking and Planner steps (Super Productivity SP-X04).
 *   9. Checklist: Alt+Enter then Esc no longer leaves an empty item (Mindwtr A23).
 *  10. A visible "Select" button in list headers for multi-select / bulk actions (Mindwtr A15).
 *  11. Quick add: pasting several lines offers "Add N tasks", one per line (TickTick #119, Things #69).
 *  12. Things keys: new heading = Alt+Shift+N everywhere and Ctrl/Cmd+Shift+N in the desktop app; Move = Alt+Shift+M
 *      (Ctrl/Cmd+Shift+M kept where the browser lets it through). Documented in Help and Settings → Keyboard. */
```

## `app/js/wave7-ui.js`

```text
/* Trellis wave-7 UI fixes from the round-5 audits (docs/benchmarks/FULL-*.md). Clean-room: behaviour from the products'
 * public docs and general knowledge (TickTick, Todoist, Microsoft To Do, Things 3, OmniFocus, Super Productivity, Mindwtr
 * docs); no code copied from Mindwtr or Vikunja (AGPL). Test ids W7U-xx (test/wave7-ui.smoke.js).
 *   1. Calendar (TickTick): week numbers in the month, week, day and schedule views (ISO 8601 by default, or by language
 *      and region, or off: Settings → Calendar); holidays show in the schedule view on days with nothing planned.
 *   2. Markdown in task names also renders in calendar chips and blocks, Gantt / Timeline bars and the Plan panel, and is
 *      stripped cleanly in notifications, tooltips and the window title.
 *   3. Break message (Super Productivity): ${duration} becomes the time worked since the last break.
 *   4. Checklist items (Mindwtr A23): a menu with Move to top / Move to bottom / Add item below, and the keys
 *      Alt+Shift+↑ / Alt+Shift+↓ / Alt+Enter in an item.
 *   5. Quick tour (Super Productivity SP-X04): points at the real controls; first run, Help, the command palette.
 *   6. Template gallery (Todoist #147): bundled project templates, created through the templates engine (js/tasks/templates.js).
 *   7. Move starred (important) tasks to the top of lists (Microsoft To Do #77), a setting.
 *   8. Quick Open (OmniFocus): exact > prefix > word > partial match whatever the type; recent places first when empty.
 *   9. Things: sidebar nesting needs a short hover on a project's middle (or Alt); the Convert-to-project checklist default
 *      is explained in the dialog, with a link to its setting.
 *  10. 400 px fixes for the wave 5–7 pages (light, dark, RTL). */
```

## `app/js/wave6-ui.js`

```text
/* Trellis wave-6 UI fixes from the round-4 audits (docs/benchmarks/FULL-*.md). Clean-room: behaviour from the products'
 * public docs and general knowledge (Todoist, Microsoft To Do, TickTick, Things 3, OmniFocus, Super Productivity, Mindwtr
 * docs); no code copied from Mindwtr or Vikunja (AGPL). Test ids W6U-xx (test/wave6-ui.smoke.js).
 *   1. Markdown in task names (Todoist): **bold**, *italic*, `code`, ~~strike~~ and [links](https://…) render in rows;
 *      the editor keeps the raw text. Links open in a new tab without opening the task.
 *   2. Reorder checklist steps (Microsoft To Do): drag a step (or its grip) onto another; grip + ↑/↓ or Alt+↑/↓ in a step.
 *   3. Project pickers (Mindwtr): active projects first, Someday / Waiting projects under their own heading.
 *   4. Sandbox samples (Mindwtr A18): localised titles and checklists (hook window.W6U_SB_FILL, js/wave5-big.js).
 *   5. Calendar (TickTick): public holidays from the holiday rules (js/org-extra.js) and optional Chinese lunar dates.
 *   6. Summary (TickTick) is a Smart list (shown by default; Settings → Appearance → Sidebar lists).
 *   7. Sidebar drag (Things): dropping a project on the top or bottom edge of another reorders it; the middle (or holding
 *      Alt) nests it as a sub-project. The drop line / outline says which.
 *   8. Insert a heading from the keyboard (Things Cmd+Shift+N, which browsers reserve): Alt+Shift+N in every preset.
 *   9. OmniFocus: a due-soon window for the app badge of its own; Quick Open (Ctrl/Cmd+O) jumps to projects, tags and
 *      perspectives only (the command palette stays on Ctrl/Cmd+K).
 *  10. Break reminder pictures (Super Productivity): bundled SVG illustrations, or your own pictures from this device.
 *  11. Notes preview: pipe tables and attachment images render (safe HTML built here, after the existing sanitiser).
 *  12. 400 px quick-add bar: the destination picker moves to the second line so the input keeps its width. */
```

## `app/js/wave5-ui.js`

```text
/* Trellis wave-5 UI fixes from the round-3 audits (docs/benchmarks/FULL-*.md). Clean-room: behaviour from the products'
 * public docs and general knowledge (TickTick, Todoist, Microsoft To Do, Things 3, Super Productivity); no code copied
 * from Mindwtr or Vikunja (AGPL). Test ids W5U-xx (test/wave5-ui.smoke.js).
 *   1. Pinned tasks (TickTick #39): in sectioned or grouped lists they gather in a "Pinned" group at the top.
 *   2. Todoist quick add: "#Inbox /Section" files the task in an Inbox section; a title starting with "* " makes an
 *      uncompletable task (no checkbox, can't be completed). Add task above / below keeps its place in any list.
 *   3. Suggested days (Todoist): the task details show how many tasks each of the next 7 days holds and suggest the
 *      lightest days; a click plans the task there.
 *   4. Add-task bar buttons (Microsoft To Do): due date, reminder and repeat, applied to the next task you add.
 *   5. Microsoft To Do key preset: choosing it the first time turns on "Confirm before deleting" (To Do's default).
 *   6. Super Productivity: task keys (Y, T, S, G, E, A, N, B, move combos) are rebindable in Customise shortcuts; custom
 *      break message and break sound; rising pitch for completions in a row; completing a project asks what happens to
 *      its open tasks and ends with a summary.
 *   7. TickTick: archive habits; add, edit and delete focus records by hand; monthly lunar repeat; more ambient sounds.
 *   8. Things: Magic Plus (drag the floating + into a list to insert a to-do or a heading there); type a day into the
 *      When section; Ctrl/Cmd+E (This Evening) and Ctrl/Cmd+Shift+M (Move) in the Things preset; Convert to project turns
 *      checklist items into to-dos by default with the Things keys (Mindwtr keeps it opt-in).
 *   9. Voice dictation outside claude.ai through the Web Speech API (quick add and notes); no button when absent.
 *  10. The "What's the next action?" prompt only appears in context (js/core/core.js afterProjectStepDone asks napInContext).
 * Loaded after every other UI module; plugs in through ACT / AFTER / DRAWER_SECTIONS / SETTINGS_SECTIONS / COMPLETE_HOOKS
 * and wrappers around a few globals. */
```

## `app/js/wave11-notes.js`

```text
/* Trellis wave 11 — notes (builder A, prefix w11n). Tests: test/wave11-notes.smoke.js (W11N-xx), test/wave11-notes.test.js (W11N-Uxx).
 * Reference behaviour from Obsidian (Templates, Daily notes, wikilinks, heading / block links, embeds, aliases), Zettlr and The
 * Archive, written from product knowledge in our own words. No code copied from any of them.
 *
 *   1. Templates and daily notes. A template is an ordinary page under the workspace's "Templates" page (page.tplBox = true);
 *      page.tpl = {types: ["fleeting"|"literature"|"permanent"|"structure"], daily: bool} makes it the default for new slip-box
 *      notes of those types (js/notes/zettel.js createNote calls W11N.typeBody) or for daily notes. Variables: {{date}}, {{time}},
 *      {{title}}, {{id}}, {{date:FORMAT}}, {{time:FORMAT}} (YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm ss A a ww, [literal]),
 *      {{cursor}} (where the caret goes; stored as U+2063 until the page opens). Daily notes are pages under "Daily notes"
 *      (page.dailyBox = {fmt}) with page.daily = "YYYY-MM-DD"; they show previous / next day, a calendar picker and that
 *      day's completed and planned tasks (GTD tie-in). Route w11n-day-<date> shows a day that has no note yet.
 *      Everything lives in pages, so templates, defaults and daily notes sync, back up and follow workspaces like pages.
 *   2. Inline [[ autocomplete in pages (replaces the modal picker of js/notes/pages.js): fuzzy search of titles, note IDs and
 *      aliases; arrows + Enter pick, Tab completes to "Title#" for headings; "Create note" makes a slip-box note in
 *      Zettelkasten mode (a page otherwise). Unresolved [[links]] show as dashed chips; a click creates the note.
 *   3. [[Note#Heading]] / [[Note#^blockid]] links (scroll to and flash the target), # / #^ autocomplete, ![[Note]],
 *      ![[Note#Heading]], ![[Note#^id]] transclusion (live, read-only, "Open source", cycle and depth guard).
 *      Link forms written by the picker: [[ID Title#Heading]] for notes in Zettelkasten mode, [[page:<id>#Heading|Title]] for pages.
 *   4. Alias editor in the note panel (page.zk.aliases).
 *   5. Paragraph / heading alignment lives in js/notes/editor.js (<!-- align:x -->).
 */
```

## `app/js/wave11-search.js`

```text
/* Wave 11, builder B (prefix w11s): the query language of the app-wide search (pure W11Query: words, phrases, NOT / OR,
 * grouping, tag:, type:, title:, in:, created: / modified: ranges, id:, /regex/ with a time budget; task-only terms go to
 * js/core/parse.js), result snippets, saved searches (settings.w11sSaved, route w11s-s-<id>) and citations (W11Bib: BibTeX and
 * CSL JSON import, [@key] clusters, author-date and APA styles, route w11s-bib). Works offline. Details: CONTRACT.md
 * "Wave 11 search and citations". Tests: test/wave11-search.smoke.js (W11S-xx). */
```

## `app/js/wave12-notes.js`

```text
/* Trellis wave 12, builder B — notes / Zettelkasten (prefix w12n). Tests: test/wave12-notes.smoke.js (W12N-xx) and
 * test/wave12-notes.test.js (W12N-Uxx, the pure CSL engine). Round-9 Zettelkasten audit gaps (docs/benchmarks/FULL-ZETTELKASTEN.md).
 * Reference behaviour from The Archive, Zettlr and Obsidian (public documentation / product knowledge only, nothing copied).
 *
 * In js/notes/zettel.js (surgical edits, same prefix for new strings): Omnibar (Enter in the slip-box search opens the note titled
 * with the query or creates it), list sort (modified / created / ID / title / links, reversible, kept in settings.zk.sort /
 * sortRev), paging past 200 rows ("Show more", also on scroll), graph text filter / orphans toggle / display and force settings /
 * draggable notes / local graph depth 1–5, outgoing links in the note panel, vault attachments over 2 MB into the large-file
 * store (js/wave7-data.js) as attachment:<id>, and the plug-in points ZK.headExtra / panelTop / panelEnd used below.
 * In js/wave11-notes.js: no trailing space after a picked [[link]], memoised folding. In js/notes/pages.js: a slip box with
 * more than 150 notes stays folded in the sidebar page tree (a 5,000-row sidebar made every edit and the first [[ slow).
 *
 * This file:
 *   1. W12Csl — a small CSL 1.0 processor (pure; Node-testable): parses a CSL style file (XML) and renders citations and
 *      bibliography entries (text / names / date / number / label / group / choose / macros, sorting, numbering, et-al, initials,
 *      text-case, quotes, affixes). Built-in IEEE and Harvard styles are our own compact CSL; APA and Chicago stay the built-in
 *      formatters of js/wave11-search.js. Loaded styles live in settings.w12nCsl (this device).
 *   2. Copy note ID / copy [[link]] buttons; Change note ID (every [[ID]] / [[ID Title]] / embed link and Folgezettel origin
 *      follows, with Undo).
 *   3. #tag autocompletion in notes.
 *   4. Warm-up of the [[ picker and the note index in idle time after a note opens.
 *   5. Outline and local graph in the right sidebar of the Obsidian- and Zettlr-style looks (js/settings/look-and-feel.js).
 *   6. Export with citations as PDF (js/wave9-pages.js writer) and DOCX (lib/ooxml.js), besides Markdown.
 *   7. Footnotes [^1] (rendered references, hover text, definitions styled), source mode (raw Markdown) toggle,
 *      live ```query blocks, per-note word goal with progress (page.zk.goal). */
"use strict";
```

## `app/js/wave9-ai.js`

```text
/* Wave 9, builder D (prefix w9a): AI and i18n leftovers. Test ids W9A-xx (test/wave9-ai.smoke.js), cited in docs/benchmarks/FULL-*.md.
 *   1. i18n leftovers (FULL-MINDWTR 285): the repeat summary ("Every week on Wed · until …", Recur.describe) in the UI language,
 *      quick-add preview chips ("Launch (new project)", "Planned …", "Deadline …"), the Settings → Quick add example titles
 *      (ui-flows.js reads W9A.qaExample), the repeat-unit select and "· then …" (ui-detail.js), and the activity-feed field
 *      names "state"/"snooze" (ui-plane.js now registers "State"/"Snooze", which have catalogue keys).
 *   2. Copilot in the task editor (FULL-MINDWTR 258): with "Suggest while typing" on and a model available, the task panel
 *      suggests existing contexts and tags plus a time estimate for the title (after a pause in the title, or with Suggest).
 *      Nothing changes until a suggestion is clicked.
 *   3. Ramble (FULL-TODOIST 148): live voice capture outside claude.ai. MediaRecorder records the microphone, the configured
 *      OpenAI-compatible endpoint transcribes it (AFA.transcribe), the model splits the transcript into separate tasks, and
 *      the chosen ones go to the Inbox. Inside claude.ai the existing dictation capability covers voice capture.
 *   4. Mentions (FULL-APPFLOWY 132): unread state per device, a sidebar count, Mark all as read, and a notification (toast and,
 *      when allowed, a system notification) when a mention arrives that was not typed in this device's open task.
 *   AI provider settings (timeout, effort, model list, extra parameters, Gemini; FULL-MINDWTR 259) and the per-property
 *   translation language (FULL-APPFLOWY 112) are small edits in js/ai/ai-writer.js and js/projects/database.js.
 * Every model call goes through the existing provider layer (CAP.sample / AFA); tests mock it. */
```

## `app/js/wave10-ai.js`

```text
/* Wave 10, builder C (prefix w10a): AI chat answers and saved chats, voice capture settings and Gemini speech to text,
 * a larger categorised template gallery, PDF export with Unicode text / images / table grid lines, PDF embeds by web
 * address and link preview cards in the desktop and mobile apps. Test ids W10A-xx (test/wave10-ai.smoke.js), cited in
 * docs/benchmarks/FULL-*.md.
 *   1. AI chat (FULL-APPFLOWY 169): every answer has Add to page, Copy, Make tasks and (the last one) Regenerate. Chats are
 *      saved on this device (localStorage "w10a-chats-v1": questions and answers only, never keys or settings) and listed
 *      beside the chat: open to continue, rename, delete. Per device on purpose: chats can quote private notes and are
 *      not worth a sync conflict. js/ai/ai-writer.js exposes its chat state as AFA.chat for this.
 *   2. Voice capture (FULL-MINDWTR 29): Settings → AI → Voice capture sets the speech-to-text model and the audio
 *      language; Ramble now also works with Gemini (audio sent as inline data to generateContent; recordings in formats
 *      Gemini doesn't list are converted to 16 kHz WAV on the device); "Keep the recording" attaches the audio to every
 *      task Ramble creates. "On this device (offline)" (wave 13 C, row 29) transcribes with a local model: js/wave13-cal.js.
 *   3. Template gallery (FULL-TODOIST 147): 45 templates in 11 categories with search, category filters and a preview.
 *      Names, descriptions and categories are translated; the section and task names inside the 40 new templates are English (the
 *      five original templates keep their translated tasks).
 *   4. PDF export (FULL-APPFLOWY 125): wraps the wave-9 writer. Pages in the standard fonts' range stay small (Helvetica);
 *      other text embeds DejaVu Sans (jsDelivr, dejavu-fonts-ttf@2.37.3), subset on the device to the glyphs used, with a
 *      ToUnicode map so the text can be searched and copied. Images (attachments, data: and CORS-readable https) are
 *      embedded as JPEG; Markdown tables are drawn with grid lines. When the font can't load (offline, claude.ai CSP,
 *      desktop CSP) or the page uses scripts that need shaping (Arabic, Hebrew, Indic, Thai, CJK), the print dialog opens.
 *   5. PDF by web address (FULL-APPFLOWY 20) embeds where the page's Content Security Policy allows frames from other
 *      sites (PWA, browser, self-hosted, mobile); claude.ai and the desktop app keep the link. Link preview cards
 *      (FULL-APPFLOWY 21) in the desktop and mobile apps fetch the page through the platform HTTP layer (js/platform/platform.js)
 *      when there is no sync server; private and loopback addresses are refused. */
```

## `app/js/wave9-pages.js`

```text
/* Trellis wave 9, builder B (prefix w9p): document pages as a record collection (S.pages; W9P.save / remove / flush,
 * per-block merge stamps, migration of the wave-8 settings.pages map), sync-server API tokens, link preview cards, Unsplash
 * through the server, and direct PDF export. Clean room from AppFlowy and Vikunja public docs. Details: CONTRACT.md
 * "Wave 9 pages collection". Tests: test/wave9-pages.smoke.js (W9P-xx), test/wave9-pages.test.js, server/test/wave9-pages.test.js. */
```

## `app/js/wave6-data.js`

```text
/* Trellis wave-6 data, sync and integration fixes from the round-4 audits (docs/benchmarks/FULL-*.md). Clean-room:
 * behaviour from the products' public docs (Mindwtr docs only, AGPL: no code), Todoist, OmniFocus (Omni Automation)
 * and Microsoft Graph public documentation. Test ids W6D-xx (test/wave6-data.smoke.js) and W6S-xx
 * (server/test/wave6-data.test.js).
 *   1. Integration-fed projects (Outlook flagged email, issue sources, Planner/To Do, calendar imports, Obsidian watch,
 *      Jira) never get Mindwtr's "What's the next action?" prompt: their tasks come from elsewhere.
 *   2. Calendar URL subscriptions whose hosts block browser CORS: window.icsFetchText (used by js/views-extra.js) tries
 *      the browser first, then the desktop shell (Tauri command fetch_ics), then the user's Trellis Sync server
 *      (GET /v1/fetch-ics, SSRF-safe, server/src/fetch-ics.js).
 *   3. Microsoft Planner: default plan + bucket per Planner source (Settings → Integrations) so tasks created in Trellis
 *      are created in Planner and deletions go there too (GX.SOURCES.planner.create / remove / pushFor).
 *   4. OmniFocus plug-in API: folders (areas: list / add / update / move projects), tag hierarchy (tree / setParent),
 *      perspective rules (rules / update / remove) — same sandbox and checked-call model as js/org-extra.js.
 *   5. Mindwtr A19: a separate banner while syncing over plain HTTP, dismissible per destination (server address).
 * Elsewhere (targeted fixes where the bugs lived): js/wave5-big.js per-task zone for planned dates (Todoist 20) and
 * Obsidian watch keeps #tags in titles (Mindwtr 247, js/io-extra.js keepTags); js/wave5-data.js karma counts passed
 * planned dates (Todoist 89) and the e-mail form keeps ticked boxes (VK-D04); js/core/parse.js bare weekday abbreviations in
 * the Todoist style (Todoist 2); js/integrations-extra.js OneDrive downloadUrl reads and Planner create;
 * desktop/src-tauri fetch_ics; server /v1/fetch-ics and Planner plan/bucket in server/src/integrations.js. */
```

## `app/js/wave7-data.js`

```text
/* Wave-7 data / sync / integration fixes (prefix w7d). Tests: test/wave7-data.smoke.js (W7D-xx ids cited in
 * docs/benchmarks/FULL-*.md). Targeted fixes live in the earlier modules and point here:
 *   - js/integrations-extra.js  Planner: new tasks are assigned to the signed-in user; the default plan's own tasks are read (MS To Do 48)
 *   - js/wave5-big.js           Trello sign-in: pending marker in localStorage, token handed back to the original tab (VK-S05)
 *   - js/core/engine.js              Duplicate: file attachments stay behind, checklist items get new ids (Mindwtr A21)
 *   - js/plane/plane.js            command palette "Commands" group (plug-in commands)
 *   - js/ui-extra.js            "url:" backgrounds (Unsplash photos, hotlinked as Unsplash requires)
 *   - js/wave6-ui.js, ui-todo-tt.js, wave5-ui.js  lunar dates from js/calendar/lunar.js (embedded table) instead of ICU
 * Sections below:
 *   1. Trello token hand-off between tabs (installed web app opens Trello in a new tab)
 *   2. Tracking presence across devices (SP-X05): settings.trackPresence (synced)
 *   3. Plug-in commands: command palette, task context menu, rebindable keys, commands of shared plug-ins (OmniFocus 60)
 *   4. Plug-in catalogue (SP-D15): bundled, reviewed example plug-ins
 *   5. Unsplash backgrounds (VK-P06)
 *   6. Large local attachments in IndexedDB (TickTick 37)
 *   7. Duplicate button on done rows (Mindwtr A21)
 *   8. Lunar festivals and solar terms in the calendar (TickTick 116 / 57) */
```

## `app/js/wave9-data.js`

```text
/* Wave-9 data / sync / integration gaps (prefix w9d). Tests: test/wave9-data.smoke.js (W9D-xx ids cited in
 * docs/benchmarks/FULL-*.md). Targeted fixes live where the behaviour belongs and point here:
 *   - js/core/engine.js               Engine.complete: repeat modes "byDate" (no successor on completion) and "inPlace"
 *                                (Engine.advanceInPlace: the same task's dates move forward). Vendored into server/.
 *   - js/integrations-extra.js   Planner: plan / bucket names and "assigned to me" on ref; unassigned plan tasks only
 *                                when the source opts in (src.includeUnassigned). Vendored into server/.
 *   - js/tasks/time-tracking.js                completion keeps the timer running when settings.keepTrackingOnDone is on
 *   - server/src/trellis.js      in-place repeats log "repeat" instead of "done"; server/src/integrations.js keeps
 *                                includeUnassigned on a source
 * Sections below:
 *   1. Plug-in object model (OmniFocus 60): flags, repeat rules, reminders, review dates, attachment metadata;
 *      unsupported or read-only fields are errors; per-call and per-item limits, batch calls, paging (OF gap 10)
 *   2. Default due / defer / planned times wherever a date is set (OmniFocus 80)
 *   3. Show or hide one subscribed calendar in Today and Upcoming (Things 68)
 *   4. Export everything as one ZIP with attachment files, including large IndexedDB files (VK-S01)
 *   5. 30-day trash preset (VK-TR05)
 *   6. Keep the timer running when the tracked task is done (SP-TT05)
 *   7. Repeat modes: create repeats by date (SP-R04) and move the same task forward (VK-D09)
 *   8. Nested project folders: areas inside areas (SP-A14)
 *   9. Microsoft Planner: plan / bucket on imported tasks, "Assigned to me" list, unassigned opt-in (MS To Do 48 / 11)
 *  10. Tracking presence sooner: sync on start / stop and poll while another device tracks (SP-X05) */
```

## `app/js/wave10-data.js`

```text
/* Wave-10 data / sync gaps (prefix w10d). Tests: test/wave10-data.smoke.js (W10D-xx), test/wave10-data.test.js,
 * server/test/wave10-data.test.js (W10D-Sx). Targeted fixes live where the behaviour belongs and point here:
 *   - js/sync/sync.js        page block merge no longer adds leading blank lines (FULL-APPFLOWY 162); syncNow runs one
 *                       follow-up sync for a caller whose changes the in-flight run missed, and applying a sync result
 *                       keeps records created or edited while it was in flight (FULL-MINDWTR 223 note: first WebDAV sync
 *                       of a second device lost device A's task). Vendored into server/.
 *   - js/wave9-ai.js    Ramble: a spoken day is the task date (planned) in Todoist style (FULL-TODOIST 148)
 *   - js/wave7-data.js  the large-file drawer note leaves files kept on the sync server to this module
 *   - server/src/merge.js      the fallback merge applies the task.tsdAt tracked-time rule
 *   - server/src/w10-data.js   GET /v1/events (SSE), /v1/presence, PUT /v1/attachments/blobs/<sha256>
 * Sections below:
 *   1. Date-only start / due reminders at a chosen time (Mindwtr A28, #1570)
 *   2. Large attachments through the sync server's blob store (TickTick 37, OmniFocus 36)
 *   3. Live push from the sync server: "data changed" nudges and tracking presence over Server-Sent Events (SP-X05) */
```

## `app/js/wave5-data.js`

```text
/* Trellis wave-5 data, sync and integration fixes from the round-3 audits (docs/benchmarks/FULL-*.md). Clean-room:
 * behaviour from the products' public docs (Mindwtr and Vikunja docs only, AGPL: no code), Super Productivity (MIT,
 * behaviour only here), Todoist, OmniFocus and Microsoft To Do public documentation. Test ids W5D-xx
 * (test/wave5-data.smoke.js) and server tests (server/test/wave5-data.test.js).
 *   1. Super Productivity: with Time tracking off nothing starts tracking (Y key, details panel, focus timer: SP-TT14,
 *      via the spStartGuard hook in js/tasks/time-tracking.js); "Start a focus session whenever tracking starts" (SP-F06).
 *   2. Calendar URL (Mindwtr 195): a freshly opened #calendar-<mode>-<date> bookmark keeps its own view and date.
 *   3. Trellis Sync Server on the plain web page (direct HTTPS, CORS) with Mindwtr's "Allow insecure connections (HTTP)"
 *      override (A19) and a clear warning; the apps' provider gets the same switch (js/platform/platform.js).
 *   4. Settings → Reminders → E-mail notifications (Vikunja VK-D04): reminders and the daily digest on the sync server,
 *      configured over the server's REST API (web page / apps) or the "Trellis Sync" connector (trellis_notifications).
 *   5. OmniFocus: single-action lists (no stalled-project warning, no next-action prompt); URL scheme `paste` command
 *      with TaskPaper text (trellis://paste?content=…&target=Project).
 *   6. Todoist: karma drops for tasks overdue 4+ days (2 points per task per day, recorded per day on this device);
 *      saved filters get colours (Filters page, sidebar, filter header).
 * Elsewhere (targeted fixes in the modules where the bugs lived): js/fixes-data.js quick-add recording, js/sync/sync.js
 * syncs quickAddMode, js/integrations-extra.js planned dates in calendar sync + Microsoft To Do / Planner two-way +
 * Dropbox / OneDrive / Graph on the plain web page, js/io/importers.js + js/io-extra.js Todoist recurring CSV round trip,
 * js/io-extra.js Vikunja attachments and saved filters, js/views-extra.js first .ics import + badge options,
 * js/org-extra.js Forecast tag availability, js/tasks/interact.js "Defer by a week". */
```

## `app/js/fixes-data.js`

```text
/* Trellis data-safety, capture, time-tracking and task fixes from the round-2 audits (docs/benchmarks/FULL-*.md).
 * Clean-room: behaviour from the tools' public docs and general knowledge only, no code copied.
 *   1. Pending writes are flushed when the page is hidden or closed (pagehide / visibilitychange / beforeunload), so a task
 *      captured just before a reload or tab close is kept (local storage; the claude.ai db path keeps a write journal,
 *      see js/core/storage.js).
 *   2. Settings → Time tracking: "Row play button starts" plain time tracking (default, Super Productivity; idle detection
 *      works) or a Pomodoro focus session (Mindwtr). The switch is read by js/mindwtr-gaps.js (rowPlayPomodoro).
 *   3. Past planned dates as overdue (Todoist "date"): on by default in the Todoist quick-add style. Today's Overdue group,
 *      Upcoming's Overdue group, the "overdue" filter word and Reschedule overdue use it (isPlannedOverdue).
 *   4. In-app audio recording (MediaRecorder) kept as a task attachment (≤ 5 MB local store), in the task panel and the
 *      quick-add bar (new Inbox task with the recording); a clear message when recording isn't available.
 *   5. Drop files onto a task row or the task panel to attach them (Vikunja).
 *   6. Confirm before deleting (Microsoft To Do; off by default, deletes keep their Undo): delete buttons ask for a second click, delete keys for a
 *      second press.
 *   7. OmniFocus: dropped tags (hidden from pickers; a task whose tags are all dropped is unavailable — Engine.tagDropped),
 *      a due-soon threshold (row colour, Forecast, Due soon view) and "Complete when completing last action" per project.
 * Loaded after js/tasks/todoist-ticktick-extras.js; plugs in through ACT / AFTER / ROUTES / BODY / NAV_EXTRA / SETTINGS_SECTIONS /
 * COMPLETE_HOOKS and a few wrappers, so the app keeps working without this file. */
```

## `app/js/fixes-ui.js`

```text
/* Trellis UI fixes from the round-2 audits (docs/benchmarks/FULL-*.md). Clean-room: behaviour from the products' public
 * docs and general knowledge (Mindwtr docs, Things 3, Todoist); no code copied from Mindwtr or Vikunja (AGPL).
 *   1. Drawer Project picker: "New project…" creates a project inline (Mindwtr A02; the task menus have it in ui-interact.js).
 *   2. Sidebar drops on Today / Tomorrow (Things: When = that day), Upcoming (date picker) and Calendar (Mindwtr: opens today
 *      with the task "in hand": drag it onto a time, click a time, or take the next free slot).
 *   3. Weekly review reflection card: live preview, three styles (Reflection / Minimal / Ripple), 140-character note,
 *      no task counts on the card (Mindwtr).
 *   4. "Sidebar lists" setting: which smart lists sit in the open Smart lists group (the rest go to Extras).
 *   5. URL scheme (Things-style): trellis://update (needs the URL token), trellis://show, trellis://json, and Things
 *      parameters on trellis://add. Reaches the page through js/platform/platform.js (apps / PWA) or ?link=… (web).
 *   6. Upcoming: dropping an undated task on a day plans it for that day (empty days are drop targets, ui-base.js).
 *   7. Task menu: Add task above / below (Todoist).
 *   8. Headings (project sections): Archive heading (Things: the heading and its completed to-dos go to the Logbook) and
 *      Convert to project (its to-dos move into a new project).
 *   9. Quick Move (Things Shift+Cmd+M): press M (Alt+Shift+M in the Things preset) with a highlighted or selected task,
 *      type a list or project name, Enter.
 * Loaded after js/tasks/todoist-ticktick-extras.js (and js/fixes-data.js); plugs in through ACT / AFTER / SETTINGS_SECTIONS / STATUS_DROP and
 * small wrappers. */
```

## `app/js/io-extra.js`

```text
/* Trellis import / export / backup extras (round-2 audit rows: Vikunja VK-S02/VK-S05, Things "import from Apple Reminders",
 * OmniFocus TaskPaper + HTML export, Todoist CSV/template export and periodic backups, Super Productivity SP-D03 web
 * auto-backup, Mindwtr Obsidian vault import).
 * Clean-room: written from the tools' public documentation and the published file formats; no code copied from Vikunja or
 * Mindwtr (AGPL) or any other app.
 *
 * Pure part (global IOX, also module.exports for Node tests). Every importer returns a plan in the js/io/importers.js shape:
 *   {areas, projects:[{key, name, notes, status, parentKey, sections:[{key,title}]}], tasks:[{key, title, …, projectKey,
 *    sectionKey, parentKey, ext:{system,id}, matchId?}], warnings, mapping:[[from, to]], counts}  or {error}
 *   vikunja(jsonOrFiles)  trello(json)  wekan(json)  planka(json | json[])  msTodo(json)
 *   ics(text, {name})  remindersCSV(text)  taskpaper(text)  obsidian(files, {vault, group, requiredTag})
 *   detectJSON(obj) → "vikunja"|"trello"|"wekan"|"planka"|"mstodo"|null
 * Exporters: toTaskPaper(data, opts)  toHTML(data, opts)  toTodoistCSV(project, tasks, opts)  ruleText(rule)
 * Backups: backupDue(lastAt, every, now)  rotate(list, keep)  EVERY_MS
 * The UI part (Settings → Data: "More importers", "Export formats", "Automatic backups"; preview → import → undo) runs only
 * in the browser and plugs in through SETTINGS_SECTIONS / ACT / SWEEP_HOOKS. */
```

## `app/js/views-extra.js`

```text
/* Trellis planning views, boards and reports (gap closers from docs/benchmarks/FULL-*.md, round 2).
 * Super Productivity is MIT (behaviour only here; no code copied). Vikunja is AGPL-3.0: behaviour from its user docs only.
 * Todoist, TickTick, Things: public documentation / product knowledge only.
 *   1. Filters popover in Today, Upcoming and project pages (Todoist per-view filter), "Save as view" (SP list-layout board).
 *   2. Board layout for Today and Upcoming (Todoist): day columns, drag between days.
 *   3. Planner (SP): side-by-side day columns, an Unplanned tray, capacity and a free-time line; free-time line in the
 *      calendar's Plan panel; keyboard: arrows / J K between cards and columns, Ctrl+Shift+←/→ moves a card a day.
 *   4. Calendar subscriptions by iCal URL (or .ics file) in every build: events show in Calendar, Today, Upcoming,
 *      Planner, and take time out of capacity / free time.
 *   5. Boards (SP): more panel rules (estimate, time spent, due range, backlog, parent only), list layout, keyboard.
 *   6. Metrics: impact/energy trend charts (Progress), a summary report builder with copy/share (TickTick Summary,
 *      SP share), celebration when finishing the day, export buttons on worklog month/week rows.
 *   7. Focus page: editable notes of the linked task, ambient sounds (WebAudio); time tracking off switch; Domina mode.
 *   8. Project pages: calendar layout, note lists and task ↔ note conversion (TickTick).
 *   9. Drag to reorder rows in every list (Todoist), pin a task to the top of its list (TickTick).
 *  10. Kanban: drag bucket headers to reorder (Vikunja). 11. Attachment previews: video, PDF, image zoom (Vikunja).
 *  12. Point-and-click filter builder in the saved filter dialog (TickTick). 13. Logbook timing and app badge (Things).
 * Plugs in through ROUTES / BODY wrappers / ACT / AFTER / NAV_EXTRA / SETTINGS_SECTIONS / DRAWER_SECTIONS / ROW_META /
 * COMPLETE_HOOKS and a few wrapped globals (filterState, activeFilterCount, areaFiltered, routeMeta, openModal,
 * renderDrawer, calCapHTML, taskMenuExtrasHTML, runTaskMenuExtra, spStart). */
```

## `app/js/ui-extra.js`

```text
/* Trellis appearance, editor and keyboard (gap closers from docs/benchmarks/FULL-*.md, round 2) — js/ui-extra.js
 * Microsoft To Do, Todoist, OmniFocus: public documentation / product knowledge only. Vikunja and Mindwtr are AGPL-3.0:
 * behaviour from their user docs only, no code. Super Productivity (MIT): behaviour only, no code copied.
 *   1. List themes (MS To Do 18 / 6, Vikunja VK-P06): a background per project (stored on the project, synced) or per
 *      built-in list (settings.listThemes, synced): bundled CSS / SVG backgrounds, solid colours, "Change daily", or a
 *      photo uploaded on this device (IndexedDB, 5 MB like local attachments, downscaled). Dimming slider (Vikunja
 *      background brightness). My Day defaults to "Change daily". Palette button in each list header, project menu item.
 *   2. Rich-text notes editor (Vikunja VK-T04): a contenteditable editor that round-trips to the Markdown notes, with a
 *      toolbar, Markdown shortcuts while typing (# , - , 1. , > , [ ] , **bold**) and pasted Markdown / HTML converted
 *      (pasted HTML goes through DOMPurify; without it only the plain text is used). Toggle Markdown ↔ Rich text.
 *   3. Task editor layout (Mindwtr 295): Side panel / Pop-up / In-row editor, which fields show (hidden ones still show
 *      when they have a value, or under "Show more fields"), field and section order, notes open in Preview / Markdown /
 *      Rich text. settings.editorLayout (synced).
 *   4. Quick add (Todoist 4 / 16, SP-C16 / SP-C15): recognised tokens highlighted inside the input as you type, in every
 *      quick-add mode; click a highlighted token to keep it as plain text (click again to undo). Per-token short-syntax
 *      switches (settings.qaTokens, synced): a switched-off kind stays in the title as typed.
 *   5. Keyboard (SP-K07, OmniFocus 74, MS To Do 56): per-key rebinding (settings.keyMap, synced) with record, conflict
 *      warnings, browser-reserved key notes and reset; a Microsoft To Do key preset.
 * Plugs in through ACT / AFTER / SETTINGS_SECTIONS and wrapped globals (renderDrawer, openDrawer, parseQuick, helpModal);
 * js/settings/key-presets.js calls window.uxKeyHook first; js/core/ui-base.js typingIn() counts contenteditable as typing. */
```

## `app/js/integrations-extra.js`

```text
/* Trellis integrations and sync extras (round-2 audit rows: Todoist 96/97 and TickTick 68 two-way calendar sync,
 * Super Productivity SP-D04 Dropbox / OneDrive sync and SP-D07 GitHub / GitLab issues, Microsoft To Do 47 / 12 / 48
 * Microsoft Graph tasks, flagged mail and Planner, Mindwtr 128 / 198 / 199 / 200 calendar links, areas, categories and
 * colours, Mindwtr 228 auto-sync on the claude.ai page).
 * Clean-room: written from the services' public API documentation (Google Calendar connector tool schemas, Microsoft
 * Graph, Dropbox API v2, GitHub REST, GitLab REST) and the tools' user docs. No code copied from Mindwtr (AGPL), Super
 * Productivity or any other app.
 *
 * Pure part (global GX, also module.exports; the sync server vendors this file for its server-side task sources):
 *   oauth: pkcePair() authUrl() exchangeCode() refreshToken() makeAuth()      PKCE + token refresh for Dropbox / Microsoft
 *   DropboxTransport(opts)  OneDriveTransport(opts)                            file transports for TrellisSync.runFileSync
 *   SOURCES.{github,gitlab,mstodo,outlookMail,planner}.fetch/close/reopen      issue and Microsoft 365 task sources
 *   planSource(items, tasks, opts) → {ops, unchanged, conflicts}              import / two-way status sync (newest wins)
 *   cal.*: eligible, taskToEvent, eventToPatch, plan, run, gcalAdapter, graphAdapter, MARKER   two-way calendar sync
 *   feeds.*: calendarsOf, keyOf, colorOf, visible                              ICS categories, colours, Show in Areas
 *   backoffMs(failures)                                                         auto-sync retry schedule (1 → 10 min)
 * The UI part (Settings → Integrations and Sync, project calendar link, calendar colours) runs only in the browser and
 * plugs in through SETTINGS_SECTIONS / ACT / AFTER / SWEEP_HOOKS / registerSyncProvider and a few wrapped globals
 * (listCalEvents, pxAllEvents, pxNormEvents, calCapHTML, eventToTask). */
```

## `app/js/wave10-int.js`

```text
/* Trellis wave 10 — integrations (builder D, prefix w10i).
 *   1. Web Push reminders with Trellis closed (Todoist #35, Mindwtr 170): the service-worker side (W10I.swInstall), and
 *      Settings → Reminders → Notifications with Trellis closed (subscribe / unsubscribe this device on the sync server).
 *   2. Issue providers on the GX.SOURCES contract (Super Productivity SP-D07): Jira Cloud (REST v3), OpenProject (API v3),
 *      Azure DevOps (WIQL + work items), Linear (GraphQL); plus Gitea / Redmine for the sync server's own runner.
 *   3. Automation hooks (Todoist #101): Settings → Integrations → Automation (outgoing signed webhooks, incoming
 *      webhook URLs, Slack daily digest) on the user's Trellis Sync server.
 *   4. Plug-in install (SP-D15): from a ZIP file, from a URL (through the sync server or a native build) and from a
 *      curated catalogue (a JSON index file the user can point at a URL); manifest checked, SHA-256 shown before install.
 * Clean-room: written from the services' public API documentation (Atlassian Jira Cloud REST v3, OpenProject API v3,
 * Azure DevOps REST 7.1, Linear GraphQL, Gitea API v1, Redmine REST) and the W3C Push API / Notifications API. No code
 * copied from Super Productivity, Mindwtr, Vikunja or any other app.
 *
 * Pure part (global W10I, also module.exports; the sync server vendors this file):
 *   installSources(GX, W5B)                  adds jira, openproject, azdo, linear (and gitea, redmine when missing)
 *   normalizeJira/normalizeOpenProject/normalizeAzdo/normalizeLinear(list, …) → source items
 *   adfText(doc)                              Atlassian Document Format → plain text
 *   swInstall(self)                           service worker: show pushed reminders with Complete / Snooze actions
 *   checkManifest(m, files) / unzipPlugin(bytes, Zip) / parseIndex(json) / sha256Hex(bytes)   plug-in install
 */
```

## `app/js/mindwtr-gaps.js`

```text
/* Trellis ↔ Mindwtr gap closers (clean-room, from Mindwtr's user docs only; docs/benchmarks/FULL-MINDWTR.md):
 *  1 debug log (opt-in, per device)  2 recovery snapshots before imports, restores and bulk deletes  3 archive retention
 *  asks first; attachment orphan cleanup  4 drag tasks onto sidebar lists to change status  5 sidebar project menu,
 *  project → section, section notes  6 calendar view/date in the URL, task from an external event  7 timeline drag /
 *  resize, status filter, Alt+Up/Down  8 row play → Pomodoro (settings.rowPlay)  9 search Filters extras, Contexts browser
 *  10 smaller rows (complete-as-of, checklist paste, inline project create, bulk moves, folds, local files, palettes …).
 * Plugs in through ACT / AFTER / BODY wrappers, SETTINGS_SECTIONS and `typeof x === "function"` call sites, so other
 * modules work without this file. */
```

## `app/js/parity.js`

```text
/* Trellis ↔ Mindwtr parity features (clean-room, from Mindwtr's user docs only):
 *   Sync settings + runner UI (js/sync/sync.js), markdown notes, list density (Ctrl+Shift+C), speech capture (dictation),
 *   email capture (Gmail connector), Google Calendar overlay (read-only), AI copilot suggestions, language setting.
 * Connector calls happen only from a viewer's click (plus optional auto-sync after a manual sync in this page load).
 */
```

## `app/js/wave11-perf.js`

```text
/* Trellis wave 11: performance at scale (prefix w11p). Benchmark: test/perf-app.js (`npm run perf`, scripts/perf.js) with the
 * dataset of test/perf-data.js (10,000 tasks, 5,000 slip-box notes with ~15,000 links, 500 pages, a year of tracked time);
 * budgets in test/perf-budget.json. Behaviour tests: test/perf-w11p.smoke.js (W11P-xx).
 *
 *  1. Render passes. render() / renderBody() / renderSide() run as one "pass": all() (core.js ALL_MEMO) scans S.tasks once
 *     per pass instead of dozens of times, and the sidebar counts are computed once per pass.
 *  2. Long lists, boards and tables render in windows. A view shows its first rows in full and the rest as light rows
 *     (title, same data-id / data-act, so selection, Select all, keyboard moves, opening and screen readers still see every
 *     task); a light row becomes the full row when it comes near the screen (IntersectionObserver) or the keyboard moves to it.
 *     Rows, cards and list items also get CSS content-visibility so the browser skips layout of rows off screen.
 *  3. The interface language loads on demand (js/i18n/languages.js, scripts/i18n-embed.js): the plain page no longer loads the
 *     7 MB js/i18n/languages.js catalogue block at start; core.js waits for the saved language's catalogue before the first view.
 *  4. Upload at once while live: with the live channel to a Trellis Sync server connected (js/wave10-data.js), a local edit
 *     is uploaded about 1.5 s after the last change (instead of on "Sync now" or 30 s later with auto-sync). Changes that
 *     arrive from the server never trigger an upload, uploads of one device are at least 1.5 s apart, and a device answering
 *     a nudge does not upload again unless something changed locally (no sync storms between devices).
 * API window.W11P: {win, hydrate, hydrateAll, stats, pass, upload: {state, edits, runs, pending}, setLiveUpload(on)}. */
```

## `app/js/wave5-big.js`

```text
/* Trellis wave 5 — larger gap closers from docs/benchmarks/FULL-*.md (round 3) — js/wave5-big.js (prefix w5b)
 * Mindwtr and Vikunja are AGPL-3.0: behaviour from their user docs only, no code. Todoist, OmniFocus, Microsoft To Do,
 * Trello: public documentation / product knowledge only. Super Productivity (MIT): behaviour only, no code copied.
 *   1. Workspace isolation (Mindwtr 241): per device, a workspace can keep its own sync target, credentials and settings
 *      (meta wsConf, js/core/storage.js wsPrefix); only the open workspace syncs when isolated; the window title names it.
 *   2. Sandbox (Mindwtr A18): sample data in memory, never saved or synced, with Reset and Exit.
 *   3. Per-task time zone (Todoist 20): task.tz fixes the task's times to a zone; floating (no tz) is the default.
 *      Reminders, the calendar and the row chip convert to this device's zone.
 *   4. Comments (Todoist 85): emoji reactions, @mentions of known people, voice notes (js/fixes-data.js recorder).
 *   5. Plug-ins (OmniFocus 60): projects, tags, perspectives, alerts / prompts / forms on top of js/org-extra.js's
 *      sandboxed plug-ins; plug-ins can be shared through sync, and each device has to allow a shared plug-in itself.
 *   6. Obsidian vault watching and completion write-back (Mindwtr 247), File System Access API.
 *   7. Rich editor tables and images (Vikunja VK-T04 extras, js/ui-extra.js) and list background photos that sync (VK-P06).
 *   8. Project bookmarks for files and commands in the desktop app (SP-A08); Gitea and Redmine issue sources and worklog
 *      upload to GitHub / GitLab / Gitea comments and Redmine time entries (SP-D07).
 *   9. Trello and Microsoft To Do import by signing in (Vikunja VK-S05).
 * Pure helpers live in the W5B global (Node tests: test/wave5-big.test.js); the browser part plugs in through the
 * registries and wrapped globals. See CONTRACT.md "Wave 5 (js/wave5-big.js)". */
```

## `app/js/org-extra.js`

```text
/* Trellis organisation & data-model extras (round-2 audit rows): Mindwtr 241 workspaces and 230 settings-sync groups,
 * Vikunja VK-H07 label descriptions, Things tags on areas and heading actions, Todoist favourite labels, Inbox sections,
 * archived sections, project comments and the activity log, OmniFocus tag / perspective ordering, Forecast tag and
 * availability in saved perspectives, TickTick tags in the sidebar and holiday-aware workday repeats, Super Productivity
 * project bookmarks (SP-A08) and sandboxed plugins (SP-D15).
 * Clean-room: written from the tools' public documentation and help pages; no code copied from Mindwtr or Vikunja (AGPL)
 * or any other app. Holiday rules are public calendar facts, computed here (fixed dates, Easter offsets, nth weekdays).
 *
 * Pure part (global OrgX, also module.exports for Node tests):
 *   easter(y)  nthWeekday(y, m, wd, n)  holidays(country, year) → Set<"YYYY-MM-DD">  isHoliday(date, cfg)
 *   holidayCountryFor(locale)  isWorkdayRule(rule)  skipHolidays(task, cfg) → {delta, from, to} | null  shiftDates(task, days)
 *   activityFeed(tasks, projects, opts)  tagTree(tags, meta, order)  sortByOrder(list, order)  pluginTask(t, projects)
 *   pluginFields(obj)  wsOf(record)  DEFAULT_WS
 * The UI part runs only in the browser (registries from js/core/ui-base.js); see CONTRACT.md "Workspaces" for the data model. */
```

## `app/js/wave13-cal.js`

```text
/* Wave 13 C (prefix w13c; FULL-MINDWTR N1, N2, N6, 225, 29). The start-up part, kept small: the capture listener for
 * page titles, the title-lookup switch, and entry points that load js/wave13-cal-more.js on first use (title fetch,
 * Outlook Tasks CSV, Dropbox attachments / test / first run, offline speech settings; the model loader is
 * js/ai/stt-local.js and the feed expander lib/ics-expand.js). CONTRACT.md "Wave 13 C".
 * W13C: load() → the lazy module; call(name, ...args); lookupLabel(url) → Promise<title | null> (wave A's editor links);
 * dbxSync / dbxFirstRun / dbxHTML (js/integrations-extra.js); sttHTML / stt(blob) / localStt() (js/wave10-ai.js). */
```

## `app/js/wave13-cal-more.js`

```text
/* Wave 13 C, loaded on first use by js/wave13-cal.js (W13C.load). Global W13CM; in Node, module.exports (the pure parts:
 * outlookTasksCSV, decodeCsv, splitSpoken, the Dropbox helpers). CONTRACT.md "Wave 13 C".
 *   N1  titleFor(id) / lookupLabel(url) / retryTitles(): page titles for web addresses. Fetch path, in order: the desktop or
 *       mobile shell (TrellisPlatform.http through W10A.appPreview), the sync server (GET /v1/link-preview, SSRF-safe
 *       fetch on the server), a direct browser fetch (CORS sites only, credentials omitted, 5 s, 512 KB); none in the
 *       claude.ai artifact. Loopback, private, link-local and .local hosts are refused first (W10A.hostOk).
 *   N6  outlookTasksCSV(text, {fileName, plan, now, legacy}) → an io-extra plan; decodeCsv(bytes) (UTF-8, BOM, UTF-16).
 *   225 dbxSync(local, ctx): the Dropbox provider's sync (folder retry on 409, Retry-After on 429, reconnect message on a
 *       revoked sign-in), then this device's large files to "Trellis Sync/attachments/<id>" (sealed TRB1 with sync
 *       encryption on, upload sessions over 150 MB) and unreferenced ones removed after a day; dbxDrawer(t) downloads
 *       another device's file the first time its task is opened; dbxTest(); dbxFirstRun().
 *   29  sttHTML(), sttTranscribe(blob), splitSpoken(text): offline transcription (js/ai/stt-local.js). */
```
