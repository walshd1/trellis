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
