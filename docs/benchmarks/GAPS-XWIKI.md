# Trellis vs XWiki: page features (gap list, 2026-12-22)

- **Source basis:** XWiki's public user documentation only (the Features overview at
  `xwiki.org/xwiki/bin/view/Documentation/UserGuide/Features/` and its Page Lifecycle, Page Editing, Version Control,
  Attachments, Exports, Imports, Forms and Keyboard Shortcuts pages), read on 2026-12-22.
- **Clean room:** no XWiki code was read. Each row describes the behaviour in our own words; Trellis builds its own version.
- **Scope:** what a user does with wiki pages. Server operation (database choice, LDAP, distribution wizard, Solr,
  logging levels, scheduler, CAPTCHA, wiki farms as server installs) is left out: Trellis is local-first and its sync server
  has its own operator guide (docs/OPERATIONS.md).
- **Status:** Present, Partial (what is missing is named), Missing. "Added" names the commit series and the test that covers a
  row once it is built. Tests: `app/test/wiki-tools.smoke.js` (WKT-xx).

## Rows

| # | Feature | Status before | Trellis today | Added |
|---|---|---|---|---|
| 1 | Who changed each line of a page (blame) | Missing | Versions are whole snapshots with time and device | WKT-16 (Version history → Line by line: each line with the day and device, or name, of the version that first had it, from the snapshots on this device; js/notes/docs-history-ui.js) |
| 2 | Minor edits; delete versions by hand | Missing | Versions are thinned automatically (DXH cfg) | WKT-06 (Keep a version past retention; delete one by hand) |
| 3 | Compare any two versions, raw or rendered, next / previous change | Partial | Diff against the version before or against now; Restore | WKT-03 |
| 4 | Edit one heading's section | Missing | The block editor edits in place; Extract heading exists | WKT-22 (a heading's block menu → Edit section as Markdown: the heading and its text up to the next heading of the same or a higher level, in a text area; nothing is saved when the page changed in between; js/notes/wiki-extras.js) |
| 5 | Language versions of one page | Missing | The interface is translated, pages are not | WKT-18 (More → Language versions…: linked pages per language, language buttons under the title, the page's `lang`; the reader picks the version, it is not chosen for them; js/notes/page-langs.js) |
| 6 | Hidden pages | Present | More → Hide from lists; Show hidden pages on the Pages index | WKT-13 |
| 7 | "Someone is editing" lock; edit-conflict screen | Partial | Read-only lock; edits merge (EditMerge); shared edits get the newer copy | Not built, by design: two people's edits merge (EditMerge) and Version history shows what changed, so there is no lock and no conflict screen to answer |
| 8 | Pages that cannot have sub-pages | Missing |  | WKT-21 (More → Do not allow sub-pages: a new page lands beside it, a move into it is refused; js/notes/wiki-extras.js, js/notes/pages.js) |
| 9 | Copy with sub-pages; rename rewrites links; delete wizard; restore | Partial | Duplicate copied only the page; page links are by id; Trash restores | WKT-01 (copy), WKT-04 (Move to Trash lists the sub-pages) |
| 10 | Comments on a text selection (annotations) | Present | js/notes/docs-comments.js | |
| 11 | Threaded page comments | Present | Replies, resolve, side panel | |
| 12 | Attachment versions, move to another page, lightbox, image styles | Partial | Files library, rename, users list; image width presets and captions | WKT-09 (image viewer) |
| 13 | Export PDF, ODT, RTF, HTML of a subtree, native package | Partial | PDF, ODT / DOCX / ODP, Markdown, ZIP with sub-pages, HTML of one page, PNG | WKT-23 (More → Export with sub-pages as HTML (.zip): one standalone HTML file per page with links up and down. RTF and a native package are not built) |
| 14 | Import Office files, other wikis, CSV | Partial | .md, .txt, .html, .docx, Notion, Obsidian; CSV for tasks only | WKT-10 (.odt), WKT-24 (a .csv file on its own becomes a page with a sub-page per row). Other wikis' formats are not built |
| 15 | Page templates; templates offered only under a part of the tree | Partial | Templates with variables, defaults per note type | WKT-11 (a template for a page's new sub-pages) |
| 16 | User-defined record types with forms (an app builder) | Present | Object types, properties, Sets | |
| 17 | Sortable, filterable live tables | Present | Database views, Sets, All docs | |
| 18 | Tags and a tag cloud | Partial | Page tags and tag lists; no cloud | WKT-15 (All docs → Tag cloud: every tag sized by the number of docs that carry it; js/notes/docs-org-ui.js) |
| 19 | Likes on pages | Missing | Reactions on comments only | WKT-20 (a heart in the page header adds or removes your name; page.likes; js/notes/wiki-extras.js) |
| 20 | @mentions with a notification | Present | js/notes/mentions-page.js | |
| 21 | Watch a page or subtree; follow a user; feeds | Missing | E-mail follow for tasks only | WKT-05 (a page or a subtree, in Notifications, per device) |
| 22 | Send a page by e-mail | Missing | Publish links and Share | WKT-19 (More → Send by e-mail: your mail program opens with the title, the public link when there is one and the text; a long page is cut; js/notes/page-mail.js) |
| 23 | Guided tours | Present | The main screen's tour | |
| 24 | Link checker for external links | Partial | A page's web links are asked whether they answer (a browser cannot read the status code, so a 404 page counts as answering) | WKT-12 |
| 25 | Index of orphan pages, deleted attachments | Partial | All pages, Files, Trash; orphans in the slip box only | WKT-07 (All docs → Not linked) |
| 26 | Dashboards | Present | js/plane/dashboards.js | |
| 27 | User directory | Present | The People page: each person with a note, a link and their open and waiting tasks; the command palette finds a person by name (js/review/flows.js, js/views/palette-scopes.js). Listed as Partial at first by mistake | |
| 28 | Colour and icon themes | Partial | Colour themes; per-item icons | WKT-25 (Settings → Appearance → Theme → Icon weight: thin, regular, thick, per device). One icon set; no icon set picker |
| 29 | Configurable keyboard shortcuts | Present | js/settings/key-rebinding.js | |
| 30 | Print | Present | More → Print | |
| 31 | Real-time co-editing | Present | Shared spaces (js/spaces/live-edit.js) | |
| 32 | Syntax highlighting | Present | Code blocks | |
| 33 | Breadcrumbs, jump to page, page tree | Present | | |
| 34 | Rights per page and subtree | Present | Sharing levels inherited by sub-pages | |
| 35 | Several wikis | Present | Workspaces and shared spaces | |
| 36 | Content macros (TOC, include, boxes, code, gallery, chart, footnotes, anchors) | Present | A placeable list of sub-pages is the one gap | |
| 37 | What's new | Partial | Settings → About checks for a newer version on request and links to the release notes; no news feed inside the app (it would mean a network call the user did not ask for). Listed as Missing at first by mistake | not planned |
| 38 | Sandbox with sample content | Partial | Sample tasks; no sample pages | WKT-17 (three sample pages in the interface language: a table and a checklist, a draft with headings, a linked sub-page; never saved; js/notes/sandbox-pages.js) |
| 39 | Invite by e-mail | Partial | Invite links | COLL-10 in app/test/collab.smoke.js (an invite link that waits for approval has Send by e-mail, which opens your mail program; a link that carries the space's key is not offered by e-mail) |
| 40 | Page information: authors, backlinks, included pages | Partial | Created / updated, word count, link counts | WKT-08 (last editor, the linking pages listed, embedded pages) |
| 41 | Edit a page as raw source | Partial | Source mode for slip-box notes only | WKT-02 |
| 42 | Link to a heading; send by mail | Partial | Copy link to a page or block | WKT-19 (send by e-mail, row 22) |

## Order of work

**State on 2026-12-25:** every row is built, or its "Added" cell says what was left out and why (7: no conflict
screen by design; 13: no RTF or native package; 14: no other wikis' formats; 28: one icon set).

The rows are built in this order, most useful first for a local-first notes and tasks app, each with its WKT test: 9 (copy
with sub-pages, a delete dialog listing the sub-pages), 41, 3 and 2, 21 (watch a page or subtree, in-app), 25, 40, 12
(lightbox first), 14 (.odt, CSV to pages), 15, 24, 6, 18, 38 and 37, 7, 22 / 42 / 39, 28 / 27. Rows marked "low value"
(4, 8, 19) and 1 and 5 come last, if at all. Every new screen loads through a Lazy group (the start-up budget,
AGENTS.md).
