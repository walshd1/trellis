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
